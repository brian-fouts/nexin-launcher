#!/usr/bin/env bash
# CircleCI setup job (docs/deploys.md): which services did this push to main change? Prints the pipeline to continue
# with: one build job per changed service (pods on the Pis, side by side in one job group: test, build, push), then
# one deploy job in the cluster that ships what built. Every job but the plan runs on the home cluster's runner. A change under infra/k8s alone is deployed as an apply. Nothing deployable: a no-op.
# Usage: scripts/ci/plan.sh <base-sha> [head]     base empty, all zeros or unknown: the parent commit
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
SERVICES="matchmaker-backend matchmaker-frontend game-backend game-frontend tower-defense-backend tower-defense-frontend holdem-backend holdem-frontend arcade-backend arcade-frontend"
SDK_USERS="game-backend tower-defense-backend holdem-backend arcade-backend"   # COPY --from=sdk (sdk/python)
SFX_USERS="arcade-frontend tower-defense-frontend holdem-frontend"             # private-sfx.ref (Epidemic files)
DEPLOY_CLASS="${DEPLOY_CLASS:-brian-fouts/nexin-deploy}"
# Build jobs run on the Pis too (owner 2026-12-19: free CircleCI tier, no cloud build minutes), same runner
RUNNER_CLASS="${RUNNER_CLASS:-$DEPLOY_CLASS}"
BUILD_IMAGE="${BUILD_IMAGE:-docker:29.10.2-cli}"
BUILD_TOOLS="bash git openssh-client python3 aws-cli jq nodejs coreutils findutils grep sed diffutils file perl-utils curl"
# plain Alpine, tools installed fresh (5 s): alpine/k8s 1.37.4 sits on an unreleased Alpine whose aws-cli is broken (2026-12-26)
DEPLOY_IMAGE="${DEPLOY_IMAGE:-alpine:3.25.1}"
DEPLOY_TOOLS="bash git openssh-client jq ruby perl curl coreutils aws-cli kubectl"
# Two serial groups (one key per workflow; CircleCI skips an older pipeline's waiting job once a newer one joins, so
# only the newest waiting pipeline builds next, and a pipeline's deploy starts as soon as its build is done)
BUILD_GROUP="<< pipeline.project.slug >>/build"
DEPLOY_GROUP="<< pipeline.project.slug >>/deploy"

changed_files() { # base head
  local base=$1 head=$2
  if [[ -z "$base" || "$base" =~ ^0+$ ]] || ! git cat-file -e "$base^{commit}" 2> /dev/null; then
    base=$(git rev-parse -q --verify "$head^" || true)
  fi
  if [[ -z "$base" ]]; then git ls-tree -r --name-only "$head"; else git diff --name-only "$base" "$head"; fi
}

pinned_tag() { # service head -> the image tag (a commit, 12 hex) the cluster runs for it, from the kustomization at head
  git grep -h -A2 -e "^  - name: $1\$" "$2" -- 'infra/k8s/*/kustomization.yaml' 2> /dev/null |
    awk '$1 == "newTag:" { gsub(/"/, "", $2); print $2; exit }'
}

pinned_image() { # service head -> the full image (newName:newTag) pinned for it
  git grep -h -A2 -e "^  - name: $1\$" "$2" -- 'infra/k8s/*/kustomization.yaml' 2> /dev/null |
    awk '$1 == "newName:" { n = $2 } $1 == "newTag:" { gsub(/"/, "", $2); print n ":" $2; exit }'
}

pin_commit() { # service head -> the full commit of its pinned image; nothing when the pin isn't a commit on head
  local t
  t=$(pinned_tag "$1" "$2")
  [[ "$t" =~ ^[0-9a-f]{7,40}$ ]] && t=$(git rev-parse -q --verify "$t^{commit}" 2> /dev/null) &&
    git merge-base --is-ancestor "$t" "$2" 2> /dev/null && echo "$t"
}

service_base() { # service head fallback -> the commit to diff this service from: what the cluster runs, when known
  pin_commit "$1" "$2" || echo "$3"
}

uses() { # service file -> 0 if the file is an input of that service's image (tests and docs change no image's behaviour)
  case "$2" in */tests/*|*.test.ts|*.test.tsx|*.md) return 1 ;; esac
  [[ "$2" == "$1/"* ]] && return 0
  [[ "$2" == sdk/python/* && " $SDK_USERS " == *" $1 "* ]] && return 0
  [[ "$2" == private-sfx.ref && " $SFX_USERS " == *" $1 "* ]] && return 0
  return 1
}

changes() { # service base head -> 0 if an input of the service differs between the two commits
  local f
  while IFS= read -r f; do uses "$1" "$f" && return 0; done < <(changed_files "$2" "$3")
  return 1
}

has_changes_of() { # service image-commit commit -> 0 if that image has every change to the service that commit has
  git merge-base --is-ancestor "$3" "$2" 2> /dev/null && return 0
  git merge-base --is-ancestor "$2" "$3" 2> /dev/null && ! changes "$1" "$2" "$3"
}

# base head -> "apply" and/or service names, one per line, services in SERVICES order.
# Each service is diffed from the commit its running image was built from (its pinned newTag; owner 2026-12-19:
# "only rebuild services that actually change"), so a service rebuilds only when its own inputs changed since.
# A service whose pin is unknown falls back to base. infra/k8s changes (an apply) are diffed from base.
plan() {
  local s
  for s in $SERVICES; do
    if changes "$s" "$(service_base "$s" "$2" "$1")" "$2"; then echo "$s"; fi
  done
  changed_files "$1" "$2" | grep -q '^infra/k8s/' && echo apply
  return 0
}

deploy_steps() { # number of services -> the deploy job's last steps
  # A deploy never skips as superseded: its images are built, and deploy.sh never moves a pin back. (Skipping it
  # starved deploys while pushes kept coming.) CircleCI itself skips it if a newer deploy is already waiting.
  if (( $1 == 0 )); then
    printf '          command: scripts/ci/deploy.sh\n'
    return
  fi
  cat <<'STEPS'
          command: |
            built=$(cat /tmp/ws/built-* 2> /dev/null | xargs)
            echo "== this pipeline's builds (a skipped build job shows green in CircleCI)"; cat /tmp/ws/outcome-* 2> /dev/null || true
            if [ -z "$built" ]; then echo "nothing was built (failed or skipped, see above); nothing to deploy"; exit 0; fi
            scripts/ci/deploy.sh $built
STEPS
}

build_job() { # service -> its build job: a pod on a Pi (container runner) using that Pi's Docker engine
  # (infra/k8s/circleci/build-docker.yaml). The checkout lives under /var/lib/nexin-build/work, a host path the
  # engine sees at the same place, so the tests' `docker run -v <checkout>/...` mounts work.
  local s=$1 dir="/var/lib/nexin-build/work/<< pipeline.number >>-$1"
  cat <<YAML
  build-$s:
    docker:
      - image: $BUILD_IMAGE
    resource_class: $RUNNER_CLASS
    working_directory: $dir
    steps:
      - run:
          name: tools
          command: apk add --no-cache $BUILD_TOOLS
      - checkout
      - run:
          name: test, build and push $s
          command: |
            mkdir -p /tmp/ws && : > /tmp/ws/built-$s
            echo "FAILED $s: see its build job" > /tmp/ws/outcome-$s
            if why=\$(scripts/ci/superseded.sh $s); then echo "\$why" | tee /tmp/ws/outcome-$s; exit 0; fi
            NEXIN_NM_DIR=/var/lib/nexin-build/nm/$s scripts/ci/build.sh $s
            echo $s > /tmp/ws/built-$s
            echo "built $s" > /tmp/ws/outcome-$s
      - run:
          name: clean up
          when: always
          command: cd / && rm -rf "$dir"
      - persist_to_workspace:
          when: always
          root: /tmp/ws
          paths:
            - built-$s
            - outcome-$s
YAML
}

emit() { # plan lines on stdin -> config on stdout
  local line svcs=() apply=0 s
  while IFS= read -r line; do [[ "$line" == apply ]] && apply=1 || svcs+=("$line"); done
  cat <<YAML
version: 2.1
# Generated by scripts/ci/plan.sh for $(git rev-parse --short=12 "${HEAD_REV}") from ${BASE:0:12}: services ${svcs[*]:-none}, apply $apply
jobs:
  noop:
    docker:
      - image: $DEPLOY_IMAGE
    resource_class: $RUNNER_CLASS
    steps:
      - run: echo "nothing to deploy in this push"
  builds-done:
    # the build group's last job: runs when every service build passed or failed, so the deploy ships what built
    docker:
      - image: $DEPLOY_IMAGE
    resource_class: $RUNNER_CLASS
    steps:
      - run: echo "service builds finished"
YAML
  for s in ${svcs[@]+"${svcs[@]}"}; do build_job "$s"; done
  cat <<YAML
  deploy:
    parameters:
      services:
        type: string
        default: ""
    docker:
      - image: $DEPLOY_IMAGE
    resource_class: $DEPLOY_CLASS
    steps:
      - run:
          name: tools
          command: apk add --no-cache $DEPLOY_TOOLS && aws --version && kubectl version --client
      - checkout
$( (( ${#svcs[@]} )) && printf '      - attach_workspace:\n          at: /tmp/ws\n')
      - run:
          name: deploy << parameters.services >> (what built)
$(deploy_steps "${#svcs[@]}")
YAML
  if (( ${#svcs[@]} )); then
    # One pipeline builds at a time (owner 2026-12-19), its services side by side: a job group holds the build
    # serial group until all of its jobs are done.
    printf 'job-groups:\n  builds:\n    jobs:\n'
    for s in "${svcs[@]}"; do printf '      - build-%s\n' "$s"; done
    printf '      - builds-done:\n          requires:\n'
    for s in "${svcs[@]}"; do printf '            - build-%s:\n                - success\n                - failed\n' "$s"; done
  fi
  printf 'workflows:\n  deploy:\n    jobs:\n'
  if (( ${#svcs[@]} == 0 && apply == 0 )); then echo "      - noop"; return 0; fi
  # One build and one deploy at a time across pipelines (owner 2026-12-19); a build that a newer push replaces skips (superseded.sh).
  if (( ${#svcs[@]} )); then
    printf '      - builds:\n          serial-group: %s\n' "$BUILD_GROUP"
  fi
  printf '      - deploy:\n          serial-group: %s\n          services: "%s"\n' "$DEPLOY_GROUP" "${svcs[*]-}"
  # the group ends with builds-done, which runs after failed builds too: the deploy ships the services that built
  (( ${#svcs[@]} == 0 )) || printf '          requires:\n            - builds\n'
}

# Diff from the last full deploy (tag ci-deployed, moved by scripts/deploy.sh) when it is behind head, so a failed
# pipeline's services ship with the next push; else from the pipeline's base revision.
deployed_base() { # head
  local t
  [[ -n "${PLAN_NO_FETCH:-}" ]] || git fetch -q origin "+refs/tags/ci-deployed:refs/tags/ci-deployed" 2> /dev/null || true
  t=$(git rev-parse -q --verify "refs/tags/ci-deployed^{commit}") || return 1
  git merge-base --is-ancestor "$t" "$1" && echo "$t"
}

[[ "${PLAN_LIB_ONLY:-0}" == 1 ]] && return 0
HEAD_REV=${2:-HEAD}
BASE=$(deployed_base "$HEAD_REV") || BASE=${1:-}
plan "$BASE" "$HEAD_REV" | emit
