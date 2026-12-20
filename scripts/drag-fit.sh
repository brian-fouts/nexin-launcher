#!/usr/bin/env bash
# Bakes the Menagerie drag victims' skeleton fits (matchmaker-frontend/src/pages/menagerieDragFit.json): each lying
# body's skeleton fitted to its dragged pose, so the game never runs the fit (0.5-4 s on a real body). Numbers only,
# never the models. The bake must come from the art matchmaker-frontend/art.lock pins (menagerieDragFitBake.test.ts
# checks every baked sha256 against art.lock in CI): re-run it after any re-pin of a victim or its dragged pose.
#
#   scripts/drag-fit.sh            the art of the image art.lock pins: pulled from ECR (scripts/ecr-login.sh, Docker
#                                  through scripts/queue.sh), copied out to a temp dir, baked, removed. The usual way.
#   scripts/drag-fit.sh <art dir>  an art folder already holding characters/<lying>.glb and
#                                  characters/bodies/<body>.glb (e.g. fetched from the live site after a deploy);
#                                  the CI test still fails if it is not the pinned art.
# Then check it: ART_DIR=<art dir> npx vitest run src/pages/menagerieDragFitBake.test.ts (in matchmaker-frontend).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REGISTRY="${REGISTRY:-698077201572.dkr.ecr.us-east-1.amazonaws.com}"
REGION="${AWS_REGION:-us-east-1}"
bake() { (cd "$ROOT/matchmaker-frontend" && ART_DIR="$1" BAKE_FIT=1 npx vitest run src/pages/menagerieDragFitBake.test.ts) }

if [[ $# -ge 1 ]]; then bake "$(cd "$1" && pwd)"; exit; fi

# the image art.lock pins (its first non-comment line)
ref=$(grep -v '^#' "$ROOT/matchmaker-frontend/art.lock" | grep -m1 .)
[[ "$ref" == *@sha256:* ]] || { echo "no image@sha256 reference in matchmaker-frontend/art.lock" >&2; exit 1; }
tmp=$(mktemp -d "${TMPDIR:-/tmp}/drag-fit.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
extract() { # pull the pinned image, copy its /art out (a FROM-scratch image: created, never run)
  set -euo pipefail
  . "$ROOT/scripts/ecr-login.sh"
  ecr_login "$REGISTRY" "$REGION" "${NEXIN_AWS_PROFILE:-nexin-terraform}"
  docker pull -q "$ref" > /dev/null
  local id; id=$(docker create "$ref" /none)
  local rc=0; docker cp "$id:/art/characters" "$tmp/characters" > /dev/null || rc=$?
  docker rm "$id" > /dev/null
  return $rc
}
export -f extract; export ROOT REGISTRY REGION ref tmp
"$ROOT/scripts/queue.sh" run --name "drag-fit: art of $ref" -- bash -c extract
echo "baking from $ref"
bake "$tmp"
