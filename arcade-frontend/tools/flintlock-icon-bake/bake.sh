#!/usr/bin/env bash
# Bakes Capture the Flag's weapon and gadget pictures. No browser and no WebGL: Blender 5 in the background.
#   CTF_SRC=<folder with the Poly Haven downloads, 1k: wine_barrel_01 and ceramic_pot (glTF); brown_leather, rough_linen,
#            weathered_planks, rusty_metal_02 as <name>/{Diffuse,Rough}.jpg> \
#   CTF_GUN=<the approved full blunderbuss.glb, private art> PYTHON=<python with Pillow + numpy> bake.sh <review folder>
# Models of the three new guns: blender -b --factory-startup -P models.py -- <out folder> (not used by the game yet).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
[[ -n "${NEXIN_HARNESS:-}" ]] || exec "$HERE/../../../scripts/harness.sh" --max 30m -- "$0" "$@"
: "${CTF_SRC:?}" "${CTF_GUN:?}"
raw="${RAW:-$TMPDIR/raw}"
PYTHONDONTWRITEBYTECODE=1 blender -b --factory-startup --python-exit-code 1 -P "$HERE/bake.py" -- "$raw" | grep -E "BAKED|Error" || exit 1
"${PYTHON:-python3}" "$HERE/atlas.py" "$raw" "$HERE/../../public/sprites/capture-the-flag" "${1:?review folder}"
