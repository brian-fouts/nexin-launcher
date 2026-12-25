#!/usr/bin/env bash
# Run a tools/sfx command in the sfx tools image, through the shared Docker queue (scripts/queue.sh).
# Usage (paths relative to arcade-frontend/, VCSL_DIR = downloaded VCSL files, mounted read-only at /vcsl):
#   tools/sfx/run.sh check [DIR]           # check_soft.py DIR (default public/sfx): the per-clip table
#   tools/sfx/run.sh test                  # pytest tools/sfx
#   VCSL_DIR=... tools/sfx/run.sh build OUT_DIR [clip...]   # soft_set.py /vcsl OUT_DIR
#   tools/sfx/run.sh ff-check [DIR]        # check_ff.py DIR (default public/sfx): Of Fire and Fang ff_* table
#   RAW_DIR=... tools/sfx/run.sh ff-build OUT_DIR [clip...] # ff_set.py /raw OUT_DIR (RAW_DIR = Freesound HQ previews,
#                                          # <id>.mp3, list: python3 tools/sfx/ff_set.py --sources), mounted read-only
#   RAW_DIR=... tools/sfx/run.sh een-build OUT_DIR [clip...]  # een_set.py /raw OUT_DIR (RAW_DIR = the raw downloads)
#   RAW_DIR=... tools/sfx/run.sh chonk-build OUT_DIR     # chonk_set.py /raw OUT_DIR (RAW_DIR = the Epidemic WAVs)
set -euo pipefail
FE="$(cd "$(dirname "$0")/../.." && pwd)"
ROOT="$(cd "$FE/.." && pwd)"
[[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run --name "sfx $*" -- "$0" "$@"
docker build -q -t nexin-sfx-tools "$FE/tools/sfx" > /dev/null
cmd=${1:?check|test|build|ff-check|ff-build}; shift
vol=(); [[ -n "${VCSL_DIR:-}" ]] && vol=(-v "$VCSL_DIR:/vcsl:ro")
[[ -n "${RAW_DIR:-}" ]] && vol+=(-v "$RAW_DIR:/raw:ro")
case "$cmd" in
  check) docker run --rm -v "$FE:/work" ${vol[@]+"${vol[@]}"} nexin-sfx-tools python3 tools/sfx/check_soft.py "${1:-public/sfx}" ;;
  test)  docker run --rm -v "$FE:/work" nexin-sfx-tools python3 -m pytest -q -p no:cacheprovider tools/sfx ;;
  build) docker run --rm -v "$FE:/work" ${vol[@]+"${vol[@]}"} nexin-sfx-tools python3 tools/sfx/soft_set.py /vcsl "$@" ;;
  ff-check) docker run --rm -v "$FE:/work" nexin-sfx-tools python3 tools/sfx/check_ff.py "${1:-public/sfx}" ;;
  een-build) docker run --rm -v "$FE:/work" ${vol[@]+"${vol[@]}"} nexin-sfx-tools python3 tools/sfx/een_set.py /raw "$@" ;;
  chonk-build) docker run --rm -v "$FE:/work" ${vol[@]+"${vol[@]}"} nexin-sfx-tools python3 tools/sfx/chonk_set.py /raw "$@" ;;
  ff-build) docker run --rm -v "$FE:/work" ${vol[@]+"${vol[@]}"} nexin-sfx-tools python3 tools/sfx/ff_set.py /raw "$@" ;;
  *) echo "unknown command $cmd" >&2; exit 2 ;;
esac
