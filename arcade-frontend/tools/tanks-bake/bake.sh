#!/usr/bin/env bash
# Bakes Nexin Tanks' own art (tank, shot, effects, driver, cell). No browser: Blender 5 in the background, half the CPU.
#   TANKS_SRC=<folder with the downloads, see CREDITS.txt> PYTHON=<python with Pillow + numpy> \
#   bake.sh <raw folder, kept> "<script.py> <args>" ...     e.g. bake.sh art-work/tanks/raw "tank.py hull turret barrel track"
# Then: $PYTHON pack.py <raw folder> <review folder> [names]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
[[ -n "${NEXIN_HARNESS:-}" ]] || exec "$HERE/../../../scripts/harness.sh" --max 60m -- "$0" "$@"
: "${TANKS_SRC:?}"
export TANKS_RAW="${1:?raw folder}"; shift; mkdir -p "$TANKS_RAW"
for job in "$@"; do
  read -r script args <<< "$job"
  # shellcheck disable=SC2086
  PYTHONDONTWRITEBYTECODE=1 nice blender -b --factory-startup --python-exit-code 1 -P "$HERE/$script" -- $args 2>&1 | grep -E "BAKED|Error|File|line|INFO:" || exit 1
done
