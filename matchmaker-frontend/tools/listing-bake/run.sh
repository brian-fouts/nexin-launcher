#!/usr/bin/env bash
# Bakes game listing pictures (docs/art/game-listing.md) into matchmaker-frontend/src/v2/listing/<slug>.webp.
# Runs natively (no Docker, tech P3): a Vite dev server for bake.ts, headless Chrome (muted) via save.py.
#
# Usage: tools/listing-bake/run.sh <slug> [<slug> ...]        (slugs: specs/pictures.json; none = all)
# Env:
#   LISTING_ENV   folder for the bake's own pinned node deps (vite, three); made on first run (default ~/.cache/listing-bake)
#   LISTING_ART   private art root served at /art/ (default matchmaker-frontend/public/art; TD's creeps need
#                 characters/game/{warrok,goblin,minotaur}.glb): read in place, never copied
#   LISTING_HDRI  folder holding the Poly Haven HDRI named in specs/pictures.json (CC0, polyhaven.com/a/studio_small_09)
#   LISTING_FONT  folder holding Cinzel-Black.ttf (SIL OFL 1.1, github.com/NDISCOVER/Cinzel) for the captions
#   LISTING_RAW   where the 1024 px renders go for review (default /tmp/listing-bake-raw; never the repo)
#   PYTHON        a Python with playwright + Pillow (default python3); NODE: Node >= 18 (default node)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
MM="$(cd "$HERE/../.." && pwd)"
export LISTING_ENV="${LISTING_ENV:-$HOME/.cache/listing-bake}"
export LISTING_PORT="${LISTING_PORT:-5471}"
: "${LISTING_HDRI:?set LISTING_HDRI to the folder with the HDRI}"
export LISTING_HDRI
NODE="${NODE:-node}"
PY="${PYTHON:-python3}"
RAW="${LISTING_RAW:-/tmp/listing-bake-raw}"

if [[ ! -x "$LISTING_ENV/node_modules/.bin/vite" ]]; then
  mkdir -p "$LISTING_ENV"
  [[ -f "$LISTING_ENV/package.json" ]] || echo '{"name":"listing-bake-env","private":true,"type":"module"}' > "$LISTING_ENV/package.json"
  (cd "$LISTING_ENV" && PATH="$(dirname "$(command -v "$NODE")"):$PATH" npm install --no-audit --no-fund --loglevel=error vite@5.4.21 three@0.186.1)
fi

slugs=("$@")
if [[ ${#slugs[@]} -eq 0 ]]; then
  while IFS= read -r s; do slugs+=("$s"); done < <("$PY" -c 'import json,sys; print("\n".join(json.load(open(sys.argv[1]))["pictures"]))' "$HERE/specs/pictures.json")
fi

"$NODE" "$LISTING_ENV/node_modules/vite/bin/vite.js" --config "$HERE/vite.config.ts" > /tmp/listing-bake-vite.log 2>&1 &
VITE=$!
trap 'kill $VITE 2>/dev/null || true' EXIT
for _ in $(seq 60); do
  kill -0 $VITE 2>/dev/null || { cat /tmp/listing-bake-vite.log; exit 1; } # ours died (port taken?): never bake from another server
  curl -sf "http://127.0.0.1:$LISTING_PORT/index.html" > /dev/null && break; sleep 0.5
done
"$PY" -I "$HERE/save.py" "http://127.0.0.1:$LISTING_PORT" "$RAW" "$MM/src/v2/listing" "${slugs[@]}"
