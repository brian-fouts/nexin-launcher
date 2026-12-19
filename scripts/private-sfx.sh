#!/usr/bin/env bash
# Epidemic Sound files (docs/art/README.md "Epidemic files: private-sfx") never go in git: the repo is public. CircleCI
# builds need them, so they travel as a private FROM-scratch image in ECR (nexin/private-sfx, files under /sfx/<host>/),
# tagged by content hash; private-sfx.lock (in git) names the image the builds pull.
#   scripts/private-sfx.sh push          on the Mac, after adding/changing a file in private-sfx/<host>/: build, push,
#                                        rewrite private-sfx.lock (commit it: the next push to main redeploys the frontends)
#   scripts/private-sfx.sh pull <dir>    in CI: unpack the locked image into <dir>/<host>/
#   scripts/private-sfx.sh hash [dir]    the content hash of <dir> (default private-sfx/)
# Only the host folders are packed (arcade towerdefense holdem); private-sfx/_staging stays local.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REGISTRY="${REGISTRY:-698077201572.dkr.ecr.us-east-1.amazonaws.com}"
REPO="${PRIVATE_SFX_REPO:-nexin/private-sfx}"
HOSTS="arcade towerdefense holdem"
LOCK="$ROOT/private-sfx.lock"

sfx_hash() { # dir: hash of every packed file's path + bytes
  local d=$1 h f
  (cd "$d" && for h in $HOSTS; do if [[ -d "$h" ]]; then find "$h" -type f -name '*.mp3'; fi; done | LC_ALL=C sort |
    while IFS= read -r f; do shasum -a 256 "$f"; done) | shasum -a 256 | cut -c1-16
}

push() {
  local src="${PRIVATE_SFX_SRC:-$ROOT/private-sfx}" ctx tag ref h  # PRIVATE_SFX_SRC: from a worktree, the main checkout's copy
  ctx=$(mktemp -d); SFX_CTX=$ctx; trap 'rm -rf "$SFX_CTX"' EXIT  # not RETURN: that fires when sfx_hash returns
  for h in $HOSTS; do
    [[ -d "$src/$h" ]] || continue
    mkdir -p "$ctx/$h"; find "$src/$h" -maxdepth 1 -type f -name '*.mp3' -exec cp {} "$ctx/$h/" \;
  done
  tag=$(sfx_hash "$ctx"); ref="$REGISTRY/$REPO:$tag"
  printf 'FROM scratch\nCOPY . /sfx/\n' > "$ctx/Dockerfile"
  [[ -n "${SFX_NO_LOGIN:-}" ]] || { . "$ROOT/scripts/ecr-login.sh"; ecr_login "$REGISTRY" "${AWS_REGION:-us-east-1}" "${NEXIN_AWS_PROFILE:-nexin-terraform}"; }
  docker build -q --platform linux/arm64 -t "$ref" "$ctx" > /dev/null
  docker push -q "$ref" > /dev/null
  { echo "# Epidemic sfx image (scripts/private-sfx.sh push); files: $(cd "$ctx" && find . -name '*.mp3' | wc -l | tr -d ' ')"
    echo "$ref"; } > "$LOCK"
  echo "pushed $ref; commit private-sfx.lock"
}

pull() { # dir
  local dest=${1:?dir} ref c
  ref=$(grep -v '^#' "$LOCK" | grep -m1 .)
  [[ "$ref" == "$REGISTRY/$REPO:"* ]] || { echo "private-sfx.lock names an unexpected image: $ref" >&2; return 1; }
  docker pull -q --platform linux/arm64 "$ref" > /dev/null
  c=$(docker create --platform linux/arm64 "$ref" /none)
  mkdir -p "$dest"
  docker cp "$c:/sfx/." "$dest/"; docker rm "$c" > /dev/null
  [[ "$(sfx_hash "$dest")" == "${ref##*:}" ]] || { echo "unpacked sfx don't match $ref" >&2; return 1; }
  echo "private sfx: $(find "$dest" -name '*.mp3' | wc -l | tr -d ' ') file(s) from $ref"
}

[[ "${PRIVATE_SFX_LIB_ONLY:-0}" == 1 ]] && return 0
case "${1:-}" in
  push) [[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run --name "private-sfx push" -- "$0" "$@"
        push ;;
  pull) pull "${2:-}" ;;
  hash) sfx_hash "${2:-$ROOT/private-sfx}" ;;
  *) echo "usage: $0 push | pull <dir> | hash [dir]" >&2; exit 2 ;;
esac
