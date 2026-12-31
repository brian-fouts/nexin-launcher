#!/usr/bin/env bash
# Bakes Nexin Tanks' city art (buildings, items, turrets, walls). No browser: Blender 5 in the background, 4 threads.
#   TANKS_SRC=<folder with the ambientCG textures, see CREDITS-city.txt> city_bake.sh <raw folder, kept> "<script.py> <args>" ...
#   e.g. city_bake.sh art-work/tanks/work/city "city.py command house research factory hospital"
# Then: $PYTHON city_pack.py <raw folder> [names]      ($PYTHON has Pillow and numpy)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
[[ -n "${NEXIN_HARNESS:-}" ]] || exec "$HERE/../../../scripts/harness.sh" --max 60m -- "$0" "$@"
: "${TANKS_SRC:?}"
export TANKS_RAW="${1:?raw folder}"; shift; mkdir -p "$TANKS_RAW"
for job in "$@"; do
  read -r script args <<< "$job"
  # shellcheck disable=SC2086
  PYTHONDONTWRITEBYTECODE=1 nice blender -t 4 -b --factory-startup --python-exit-code 1 -P "$HERE/$script" -- $args 2>&1 | grep -E "BAKED|Error|File|line" || exit 1
done
