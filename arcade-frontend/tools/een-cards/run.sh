#!/usr/bin/env bash
# Bakes Een's card atlas, table tile and launcher picture (bake.mjs; docs/art/een.md). Native Node, no Docker.
# Usage: tools/een-cards/run.sh [review dir]
# Env:
#   EEN_ENV   folder for the bake's pinned canvas package (@napi-rs/canvas 0.1.65); made on first run. Outside the repo.
#   EEN_FONT  folder holding Cinzel-Black.ttf + Cinzel-Bold.ttf (SIL OFL 1.1, github.com/NDISCOVER/Cinzel); not shipped
#   EEN_WOOD  Poly Haven "Dark Wooden Planks" diffuse 1k JPG (CC0, polyhaven.com/a/dark_wooden_planks)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
: "${EEN_ENV:?set EEN_ENV (a folder outside the repo)}" "${EEN_FONT:?set EEN_FONT}" "${EEN_WOOD:?set EEN_WOOD}"
if [[ ! -d "$EEN_ENV/node_modules/@napi-rs/canvas" ]]; then
  mkdir -p "$EEN_ENV"
  [[ -f "$EEN_ENV/package.json" ]] || echo '{"name":"een-bake-env","private":true,"type":"module"}' > "$EEN_ENV/package.json"
  (cd "$EEN_ENV" && npm install --no-audit --no-fund --loglevel=error @napi-rs/canvas@0.1.65)
fi
cp "$HERE/bake.mjs" "$EEN_ENV/bake.mjs"
node "$EEN_ENV/bake.mjs" --root "$(cd "$HERE/../../.." && pwd)" --font "$EEN_FONT" --wood "$EEN_WOOD" ${1:+--review "$1"}
