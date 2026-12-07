#!/usr/bin/env bash
# Deploy services to the home cluster, the same way every time (owner: production never runs code that isn't on
# GitHub, and deploys are a script, not hand-run steps). For each run:
#   1. refuse unless on main, with no uncommitted changes to tracked files, and not behind origin/main
#   2. run the service's tests (scripts/test-backend.sh / scripts/test-frontend.sh)
#   3. build + push the arm64 images (scripts/build-push.sh; tag = the commit's 12-char SHA)
#   4. pin the new tags in infra/k8s/<namespace>/kustomization.yaml
#   5. apply (infra/k8s/apply.sh) and wait for each rollout
#   6. commit "Deploy <services> <tag>" and push main to GitHub
#   7. move the ECR tag `stable` to the deployed images (the lifecycle policy never expires `stable`)
#
# Usage: scripts/deploy.sh <service>...     e.g. scripts/deploy.sh tower-defense-backend tower-defense-frontend
#        scripts/deploy.sh --game <slug>...  both services of gamekit games, e.g. --game bounty-hunters; --game all
#        DRY_RUN=1 scripts/deploy.sh ...     print the steps, change nothing
#        SKIP_TESTS=1 ...                    only when the tests were just run on this exact commit
# Env: NEXIN_AWS_PROFILE (default `nexin-terraform`, managed policy nexin-pipeline: ECR repos, push + stable tag), SERVER (k3s server ssh).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER="${SERVER:-orangepi@192.168.2.40}"
REGION="${REGION:-us-east-1}"
export AWS_PROFILE="${NEXIN_AWS_PROFILE:-nexin-terraform}"  # ignores your shell's AWS_PROFILE on purpose
. "$(dirname "${BASH_SOURCE[0]}")/games.sh"

namespace_for() {
  case "$1" in
    matchmaker-backend | matchmaker-frontend) echo matchmaker ;;
    game-backend | game-frontend) echo checkers ;;
    tower-defense-backend | tower-defense-frontend) echo towerdefense ;;
    holdem-backend | holdem-frontend) echo holdem ;;
    *) is_gamekit_service "$1" && echo "${1%-*end}" && return 0  # a gamekit game: namespace = its slug
       echo "unknown service: $1" >&2; return 1 ;;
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

check_tree() {
  local branch
  branch=$(git -C "$ROOT" rev-parse --abbrev-ref HEAD)
  [[ "$branch" == main ]] || { echo "deploy from main (on $branch): merge first" >&2; return 1; }
  git -C "$ROOT" diff --quiet HEAD -- || { echo "uncommitted changes: commit them first" >&2; return 1; }
  git -C "$ROOT" fetch -q origin main
  [[ -z "$(git -C "$ROOT" rev-list HEAD..origin/main)" ]] || { echo "behind origin/main: pull first" >&2; return 1; }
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

expand_games() { # args -> services: --game <slug>... means <slug>-backend <slug>-frontend; --game all = every game
  local games=0 a s
  for a in "$@"; do
    if [[ "$a" == --game ]]; then games=1
    elif (( games )) && [[ "$a" == all ]]; then for s in $(gamekit_slugs); do echo "$s-backend"; echo "$s-frontend"; done
    elif (( games )); then echo "$a-backend"; echo "$a-frontend"
    else echo "$a"; fi
  done
}

main() {
  local expanded=()
  while IFS= read -r s; do expanded+=("$s"); done < <(expand_games "$@")
  set -- ${expanded[@]+"${expanded[@]}"}
  (( $# )) || { echo "usage: $0 <service>... | --game <slug>..." >&2; exit 2; }
  local s ns tags_file line repo tag namespaces=() files=()
  for s in "$@"; do namespace_for "$s" > /dev/null; done
  cd "$ROOT"
  check_tree
  if [[ "${SKIP_TESTS:-0}" != 1 ]]; then
    for s in "$@"; do echo "== test $s"; run $(tests_for "$s"); done
  fi
  tags_file=$(mktemp); trap "rm -f '$tags_file'" EXIT
  TAGS_FILE="$tags_file" run scripts/build-push.sh "$@"
  [[ "${DRY_RUN:-0}" == 1 ]] && for s in "$@"; do
    echo "$s x/$(BUILD_PUSH_LIB_ONLY=1 . scripts/build-push.sh; repo_for "$s"):$(git rev-parse --short=12 HEAD)" >> "$tags_file"
  done
  while read -r s line; do
    tag=${line##*:}
    [[ "$tag" != *dirty* ]] || { echo "$s built from a dirty tree ($tag): refusing" >&2; exit 1; }
    ns=$(namespace_for "$s")
    run pin_tag "infra/k8s/$ns/kustomization.yaml" "$s" "$tag"
    files+=("infra/k8s/$ns/kustomization.yaml"); namespaces+=("$ns")
  done < "$tags_file"
  run infra/k8s/apply.sh
  for s in "$@"; do
    run ssh "$SERVER" "sudo k3s kubectl -n $(namespace_for "$s") rollout status deploy/$s --timeout=300s"
  done
  tag=$(git rev-parse --short=12 HEAD)
  if ! git diff --quiet -- "${files[@]}"; then
    run git add -- "${files[@]}"
    run git commit -q -m "Deploy $* $tag"
  fi
  run git push -q origin main
  while read -r s line; do
    repo=${line#*/}; repo=${repo%:*}; tag=${line##*:}
    run move_stable "$repo" "$tag"
  done < "$tags_file"
  echo "deployed: $* ($tag), pushed to GitHub"
}

[[ "${DEPLOY_LIB_ONLY:-0}" == 1 ]] || main "$@"
