#!/usr/bin/env bash
# Build linux/arm64 images (the cluster is all arm64) and push them to ECR, tagged with the git SHA.
#
# Usage: scripts/build-push.sh [--no-push] [service...]
#   services: matchmaker-backend matchmaker-frontend game-backend game-frontend (default: these four)
#             also discord-bot tower-defense-backend tower-defense-frontend holdem-backend holdem-frontend
#             arcade-backend arcade-frontend
#   NEXIN_AWS_PROFILE (not AWS_PROFILE, so your shell default never leaks in): a profile that can push to loadstone-gaming/* and nexin/* (IAM user nexin-terraform, managed policy
#                nexin-pipeline). Default: nexin-terraform.
#   DRY_RUN=1: print the commands instead of running them.
#
# Tag: <12-char git SHA>, or <SHA>-dirty-<8-char hash of the uncommitted changes in that service's folder>, so the
# same tag never names two different builds. Manifests reference these tags, never :latest.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REGISTRY="${REGISTRY:-698077201572.dkr.ecr.us-east-1.amazonaws.com}"
REGION="${AWS_REGION:-us-east-1}"
PLATFORM=linux/arm64
DEFAULT_SERVICES=(matchmaker-backend matchmaker-frontend game-backend game-frontend)
SDK_SERVICES=" game-backend tower-defense-backend holdem-backend arcade-backend "  # images that COPY --from=sdk (sdk/python)

. "$(dirname "${BASH_SOURCE[0]}")/ecr-login.sh"

uses_sdk() { [[ "$SDK_SERVICES" == *" $1 "* ]]; }

# Private art (docs/art/README.md): <service>/art.lock pins a private ECR image (FROM scratch, files under /art)
# whose files the Dockerfile copies with COPY --from=art. Lines starting with # are comments (the file list).
art_ref() { [[ -f "$ROOT/$1/art.lock" ]] && grep -v '^#' "$ROOT/$1/art.lock" | grep -m1 . ; }

repo_for() {
  case "$1" in
    matchmaker-backend | matchmaker-frontend | discord-bot | tower-defense-backend | tower-defense-frontend | holdem-backend | holdem-frontend | arcade-backend | arcade-frontend) echo "loadstone-gaming/$1" ;;
    game-backend) echo "loadstone-gaming/checkers-backend" ;;
    game-frontend) echo "loadstone-gaming/checkers-frontend" ;;
    *) echo "unknown service: $1" >&2; return 1 ;;
  esac
}

image_tag() { # service dir(s) (relative to ROOT)
  local dir=("$@") sha changes
  sha=$(git -C "$ROOT" rev-parse --short=12 HEAD)
  changes=$(git -C "$ROOT" status --porcelain --untracked-files=all -- "${dir[@]}")
  if [[ -z "$changes" ]]; then
    echo "$sha"
  else
    { git -C "$ROOT" diff HEAD -- "${dir[@]}"
      git -C "$ROOT" ls-files --others --exclude-standard -z -- "${dir[@]}" | sort -z | while IFS= read -r -d '' f; do
        echo "== $f"; cat "$ROOT/$f"; done
    } | shasum -a 256 | cut -c1-8 | sed "s/^/$sha-dirty-/"
  fi
}

run() { if [[ "${DRY_RUN:-0}" == 1 ]]; then echo "+ $*"; else "$@"; fi; }

base_images() { # Dockerfile -> the outside images it builds on (not its own stages)
  awk 'toupper($1) == "FROM" { if (!($2 in stage) && $2 ~ /:/) print $2; if (toupper($3) == "AS") stage[$4] = 1 }' "$1" | sort -u
}

main() {
  local push=1 services=() s repo tag art base
  for a in "$@"; do [[ "$a" == --no-push ]] && push=0 || services+=("$a"); done
  (( ${#services[@]} )) || services=("${DEFAULT_SERVICES[@]}")
  for s in "${services[@]}"; do repo_for "$s" > /dev/null; [[ -f "$ROOT/$s/Dockerfile" ]] || { echo "no $s/Dockerfile" >&2; exit 1; }; done

  if (( push )) && [[ "${DRY_RUN:-0}" != 1 ]]; then
    ecr_login "$REGISTRY" "$REGION" "${NEXIN_AWS_PROFILE:-nexin-terraform}"  # private DOCKER_CONFIG (scripts/ecr-login.sh)
  fi
  for s in "${services[@]}"; do
    repo=$(repo_for "$s")
    if uses_sdk "$s"; then tag=$(image_tag "$s" sdk/python); else tag=$(image_tag "$s"); fi
    echo "== $s -> $REGISTRY/$repo:$tag"
    # Newest patched base images every time: a floating tag such as python:3.15-slim otherwise stays at whatever this
    # machine pulled first (docs/vulnerabilities.md). Docker Hub down: build on the copy we have.
    for base in $(base_images "$ROOT/$s/Dockerfile"); do
      run docker pull -q --platform "$PLATFORM" "$base" || echo "could not refresh $base: building on the local copy" >&2
    done
    local ctx=()
    if uses_sdk "$s"; then ctx+=(--build-context "sdk=$ROOT/sdk/python"); fi
    if art=$(art_ref "$s"); then ctx+=(--build-context "art=docker-image://$art"); fi
    if (( ${#ctx[@]} )); then
      run docker buildx build --load --platform "$PLATFORM" --build-arg PKG_WEEK="$(date +%G-%V)" "${ctx[@]}" \
        -f "$ROOT/$s/Dockerfile" -t "$REGISTRY/$repo:$tag" "$ROOT/$s"
    else
      run docker build --platform "$PLATFORM" --build-arg PKG_WEEK="$(date +%G-%V)" -f "$ROOT/$s/Dockerfile" -t "$REGISTRY/$repo:$tag" "$ROOT/$s"
    fi
    if (( push )); then run docker push "$REGISTRY/$repo:$tag"; fi
    echo "$s $REGISTRY/$repo:$tag" >> "${TAGS_FILE:-/dev/null}"
  done
}

if [[ "${BUILD_PUSH_LIB_ONLY:-0}" != 1 ]]; then
  [[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run --name "build-push $*" -- "$0" "$@"  # one Docker job at a time (scripts/queue.sh)
  main "$@"
fi
