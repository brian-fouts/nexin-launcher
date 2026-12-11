#!/usr/bin/env bash
# Deploy services to the home cluster, the same way every time (owner: production never runs code that isn't on
# GitHub, and deploys are a script, not hand-run steps). For each run:
#   0. take the deploy lock (only one deploy at a time, across every session and worktree; see "Lock" below) and
#      check out origin/main in a fresh temporary worktree: deploys ship exactly what is on GitHub, and other sessions'
#      uncommitted edits in the shared checkout never block a deploy (and are never touched)
#   1. refuse if the checkout you run it from has commits that aren't on origin/main (push them first)
#   2. run the service's tests (scripts/test-backend.sh / scripts/test-frontend.sh)
#   3. build + push the arm64 images (scripts/build-push.sh; tag = the commit's 12-char SHA)
#   4. move the worktree to the newest origin/main (fetched now, after the build) and pin the new tags there in
#      infra/k8s/<namespace>/kustomization.yaml; a service whose tag on origin/main is already newer (our commit is
#      its ancestor) is skipped, never downgraded
#   5. commit "Deploy <services> <tag>" and push it to main on GitHub (rebasing over commits pushed meanwhile)
#   6. apply exactly what was pushed (infra/k8s/apply.sh, fast-forwarded to origin/main again) and wait for each rollout
#   7. move the ECR tag `stable` to the deployed images (the lifecycle policy never expires `stable`)
# Why 4-6 in this order: apply.sh applies every namespace, so the tree it applies must carry every other deploy's
# tags. A tree snapshot from before the build rolled back a concurrent deploy (feedback 2026-12-08 step 11).
#
# Usage: scripts/deploy.sh <service>...     e.g. scripts/deploy.sh tower-defense-backend tower-defense-frontend
#        DRY_RUN=1 scripts/deploy.sh ...     print the steps, change nothing
#        SKIP_TESTS=1 ...                    only when the tests were just run on this exact commit
#
# Lock: <main checkout>/.git/deploy.lock (a directory: pid, started, info). A second deploy waits for it, printing who
# holds it, up to DEPLOY_LOCK_WAIT seconds (default 2700), then gives up. A lock whose process is gone, or older than
# DEPLOY_LOCK_TTL seconds (default 3600: a hung deploy), is stale and taken over. Released when the deploy exits.
# Secrets and terraform state are gitignored, so they are read from the main checkout (SECRETS_DIR, TF_DIR).
# Env: NEXIN_AWS_PROFILE (default `nexin-terraform`, managed policy nexin-pipeline: ECR repos, push + stable tag), SERVER (k3s server ssh).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER="${SERVER:-orangepi@192.168.2.40}"
REGION="${REGION:-us-east-1}"
export AWS_PROFILE="${NEXIN_AWS_PROFILE:-nexin-terraform}"  # ignores your shell's AWS_PROFILE on purpose
LOCK_TTL="${DEPLOY_LOCK_TTL:-3600}"
LOCK_WAIT="${DEPLOY_LOCK_WAIT:-2700}"
LOCK_POLL="${DEPLOY_LOCK_POLL:-15}"
LOCK_DIR="" LOCK_HELD=0 SRC_ROOT="" DEPLOY_WT="" DEPLOY_TAGS=""

namespace_for() {
  case "$1" in
    matchmaker-backend | matchmaker-frontend) echo matchmaker ;;
    game-backend | game-frontend) echo checkers ;;
    tower-defense-backend | tower-defense-frontend) echo towerdefense ;;
    holdem-backend | holdem-frontend) echo holdem ;;
    arcade-backend | arcade-frontend) echo arcade ;;
    *) echo "unknown service: $1" >&2; return 1 ;;
  esac
}

tests_for() { # the command that tests a service
  case "$1" in
    *-frontend) echo "scripts/test-frontend.sh $1" ;;
    *) echo "scripts/test-backend.sh $1 -q" ;;
  esac
}

pin_tag() { # kustomization service tag: set newTag of the image named <service>
  local file=$1 svc=$2 tag=$3 tmp
  grep -q "^  - name: $svc$" "$file" || { echo "$file has no image $svc" >&2; return 1; }
  tmp=$(mktemp)
  awk -v svc="$svc" -v tag="$tag" '
    $0 == "  - name: " svc { hit = 1 }
    hit && $1 == "newTag:" { sub(/newTag: .*/, "newTag: \"" tag "\""); hit = 0 }
    { print }' "$file" > "$tmp" && mv "$tmp" "$file"
}

run() { if [[ "${DRY_RUN:-0}" == 1 ]]; then echo "+ $*"; else "$@"; fi; }

git_common_dir() { (cd "$1" && cd "$(git rev-parse --git-common-dir)" && pwd -P); }  # shared by all worktrees
main_checkout() { dirname "$(git_common_dir "$1")"; }

check_source() { # refuse if this checkout has commits that aren't on origin/main: they would silently not ship
  local ahead
  git -C "$ROOT" fetch -q origin main
  # --cherry-pick: a commit already pushed as a cherry-pick (same patch, other SHA) is on origin/main
  ahead=$(git -C "$ROOT" rev-list --count --cherry-pick --right-only origin/main...HEAD)
  (( ahead == 0 )) || { echo "$ahead commit(s) here are not on origin/main: push them first (deploys ship origin/main)" >&2; return 1; }
  git -C "$ROOT" diff --quiet HEAD -- || echo "note: uncommitted changes here are not deployed (deploys ship origin/main)" >&2
}

path_age() { perl -e 'my $m = (stat $ARGV[0])[9]; print defined $m ? time - $m : 1e9' "$1"; }

pid_alive() { # kill -0 fails with EPERM in some sandboxes even for a live process; ps needs no signal permission
  kill -0 "$1" 2> /dev/null || ps -p "$1" > /dev/null 2>&1
}

lock_stale() { # 0 if the lock's process is gone, or the lock is older than LOCK_TTL
  local pid started
  pid=$(cat "$LOCK_DIR/pid" 2> /dev/null || true); started=$(cat "$LOCK_DIR/started" 2> /dev/null || true)
  if [[ -z "$pid" || -z "$started" ]]; then (( $(path_age "$LOCK_DIR") >= 60 )); return; fi  # half-written: being taken now
  pid_alive "$pid" || return 0
  (( $(date +%s) - started >= LOCK_TTL ))
}

acquire_lock() { # description...
  local waited=0 info
  until mkdir "$LOCK_DIR" 2> /dev/null; do
    info=$(cat "$LOCK_DIR/info" 2> /dev/null || echo "?")
    if lock_stale; then
      echo "deploy lock is stale ($info): taking it over" >&2
      mv "$LOCK_DIR" "$LOCK_DIR.stale.$$" 2> /dev/null && rm -rf "$LOCK_DIR.stale.$$"  # mv: only one waiter wins
      continue
    fi
    (( waited < LOCK_WAIT )) || { echo "another deploy holds the lock ($info); gave up after ${LOCK_WAIT}s" >&2; return 1; }
    if (( waited % 60 < LOCK_POLL )); then echo "waiting for the deploy lock: $info" >&2; fi
    sleep "$LOCK_POLL"; waited=$((waited + LOCK_POLL))
  done
  echo "$$" > "$LOCK_DIR/pid"; date +%s > "$LOCK_DIR/started"
  echo "$* (pid $$, $(whoami)@$(hostname -s), since $(date '+%F %T'))" > "$LOCK_DIR/info"
  LOCK_HELD=1
}

release_lock() { # only our own lock, never one a later deploy took over
  if [[ "$LOCK_HELD" == 1 && "$(cat "$LOCK_DIR/pid" 2> /dev/null)" == "$$" ]]; then rm -rf "$LOCK_DIR"; fi
  LOCK_HELD=0
}

make_worktree() { # source checkout -> path of a new detached worktree at origin/main
  local wt
  git -C "$1" fetch -q origin main
  wt=$(mktemp -d "${TMPDIR:-/tmp}/nexin-deploy.XXXXXX")
  git -C "$1" worktree add -q --detach "$wt" origin/main
  echo "$wt"
}

sync_to_origin() { # move this worktree to the newest origin/main (images are built; only manifests matter now)
  git fetch -q origin main
  git checkout -q --force --detach origin/main
}

current_tag() { # kustomization service -> its newTag, unquoted
  awk -v svc="$2" '$0 == "  - name: " svc { hit = 1 }
    hit && $1 == "newTag:" { gsub(/"/, "", $2); print $2; exit }' "$1"
}

tag_is_older() { # ours theirs: 0 if theirs is a strictly newer commit (ours is its ancestor): never downgrade to ours
  [[ -n "$2" && "$1" != "$2" ]] && git merge-base --is-ancestor "$1" "$2" 2> /dev/null || return 1
}

push_main() { # push HEAD to main, rebasing over commits other sessions pushed meanwhile
  local i
  for i in 1 2 3 4 5; do
    git push -q origin HEAD:main 2> /dev/null && return 0
    git fetch -q origin main
    git rebase -q origin/main || { git rebase --abort 2> /dev/null; echo "rebase onto origin/main failed" >&2; return 1; }
  done
  echo "push to main failed 5 times" >&2; return 1
}

cleanup() { # EXIT trap: runs after main returns, so only globals (set -u)
  if [[ -n "$DEPLOY_TAGS" ]]; then rm -f "$DEPLOY_TAGS"; fi
  if [[ -n "$DEPLOY_WT" ]]; then git -C "$SRC_ROOT" worktree remove --force "$DEPLOY_WT" 2> /dev/null || true; fi
  release_lock
}

move_stable() { # repo tag
  local manifest media
  manifest=$(aws ecr batch-get-image --region "$REGION" --repository-name "$1" --image-ids "imageTag=$2" \
    --query 'images[0].imageManifest' --output text)
  media=$(aws ecr batch-get-image --region "$REGION" --repository-name "$1" --image-ids "imageTag=$2" \
    --query 'images[0].imageManifestMediaType' --output text)
  [[ -n "$manifest" && "$manifest" != None ]] || { echo "no image $1:$2" >&2; return 1; }
  if ! out=$(aws ecr put-image --region "$REGION" --repository-name "$1" --image-tag stable \
      --image-manifest "$manifest" --image-manifest-media-type "$media" 2>&1); then
    [[ "$out" == *ImageAlreadyExistsException* ]] || { echo "$out" >&2; return 1; }  # already stable
  fi
  echo "stable -> $1:$2"
}

main() {
  (( $# )) || { echo "usage: $0 <service>..." >&2; exit 2; }
  local s ns line repo tag cur built files=() main_co
  for s in "$@"; do namespace_for "$s" > /dev/null; done
  SRC_ROOT=$ROOT
  check_source
  main_co=$(main_checkout "$SRC_ROOT")
  LOCK_DIR="$(git_common_dir "$SRC_ROOT")/deploy.lock"
  trap cleanup EXIT
  acquire_lock "deploy $*"
  DEPLOY_WT=$(make_worktree "$SRC_ROOT"); ROOT=$DEPLOY_WT
  export SECRETS_DIR="${SECRETS_DIR:-$main_co/infra/secrets}" TF_DIR="${TF_DIR:-$main_co/infra/terraform/proxy}"
  cd "$ROOT"
  echo "== deploying origin/main $(git rev-parse --short=12 HEAD) from a clean worktree ($ROOT)"
  if [[ "${SKIP_TESTS:-0}" != 1 ]]; then
    for s in "$@"; do echo "== test $s"; run $(tests_for "$s"); done
  fi
  built=$(git rev-parse --short=12 HEAD)
  DEPLOY_TAGS=$(mktemp)
  TAGS_FILE="$DEPLOY_TAGS" run scripts/build-push.sh "$@"
  [[ "${DRY_RUN:-0}" == 1 ]] && for s in "$@"; do
    echo "$s x/$(BUILD_PUSH_LIB_ONLY=1 . scripts/build-push.sh; repo_for "$s"):$built" >> "$DEPLOY_TAGS"
  done
  # The build took minutes: other deploys may have pushed tags meanwhile. Pin on top of the newest origin/main.
  sync_to_origin
  echo "== pinning on origin/main $(git rev-parse --short=12 HEAD)"
  local pinned; pinned=$(mktemp)
  while read -r s line; do
    tag=${line##*:}
    [[ "$tag" != *dirty* ]] || { echo "$s built from a dirty tree ($tag): refusing" >&2; rm -f "$pinned"; exit 1; }
    ns=$(namespace_for "$s")
    cur=$(current_tag "infra/k8s/$ns/kustomization.yaml" "$s")
    if tag_is_older "$tag" "$cur"; then
      echo "skip $s: origin/main already pins a newer build ($cur, ours $tag)" >&2; continue
    fi
    run pin_tag "infra/k8s/$ns/kustomization.yaml" "$s" "$tag"
    files+=("infra/k8s/$ns/kustomization.yaml"); echo "$s $line" >> "$pinned"
  done < "$DEPLOY_TAGS"
  mv "$pinned" "$DEPLOY_TAGS"
  if (( ${#files[@]} )) && ! git diff --quiet -- "${files[@]}"; then
    run git add -- "${files[@]}"
    run git commit -q -m "Deploy $* $built"
  fi
  run push_main
  # Apply the tree that is on GitHub (fast-forward if a commit landed since the push), never an older snapshot.
  if [[ "${DRY_RUN:-0}" != 1 ]]; then git fetch -q origin main && git merge -q --ff-only origin/main; fi
  run infra/k8s/apply.sh
  for s in "$@"; do
    run ssh "$SERVER" "sudo k3s kubectl -n $(namespace_for "$s") rollout status deploy/$s --timeout=300s"
  done
  while read -r s line; do
    repo=${line#*/}; repo=${repo%:*}; tag=${line##*:}
    run move_stable "$repo" "$tag"
  done < "$DEPLOY_TAGS"
  echo "deployed: $* ($built), pushed to GitHub"
}

[[ "${DEPLOY_LIB_ONLY:-0}" == 1 ]] || main "$@"
