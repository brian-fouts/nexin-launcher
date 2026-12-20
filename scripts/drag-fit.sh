#!/usr/bin/env bash
# Bakes the Menagerie drag victims' skeleton fits (matchmaker-frontend/src/pages/menagerieDragFit.json): each lying
# body's skeleton fitted to its dragged pose, so the game never runs the fit (0.5-4 s on a real body). Numbers only,
# never the models. Re-run after a victim or its dragged pose is re-baked (the bake test fails on a changed sha256):
#   scripts/drag-fit.sh <art dir: characters/<lying>.glb and characters/bodies/<body>.glb>
# Then check it: ART_DIR=<art dir> npx vitest run src/pages/menagerieDragFitBake.test.ts (in matchmaker-frontend).
set -euo pipefail
[ $# -eq 1 ] || { echo "usage: scripts/drag-fit.sh <art dir>" >&2; exit 2; }
ART="$(cd "$1" && pwd)"
cd "$(dirname "$0")/../matchmaker-frontend"
ART_DIR="$ART" BAKE_FIT=1 npx vitest run src/pages/menagerieDragFitBake.test.ts
