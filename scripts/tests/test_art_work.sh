#!/usr/bin/env bash
# scripts/art-work.mjs: art work files are art-work/ in the main checkout (worktrees share it), NEXIN_ART_WORK overrides,
# and no art script falls back to a folder under the home directory (Claude stays inside the repo).
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1 (want '$2', got '$3')"; fails=$((fails+1)); fi; }
check "main checkout -> art-work/" "$ROOT/art-work" "$(node "$ROOT/scripts/art-work.mjs")"
check "NEXIN_ART_WORK overrides" "/x/y" "$(NEXIN_ART_WORK=/x/y node "$ROOT/scripts/art-work.mjs")"
T="$(mktemp -d "$ROOT/scripts/tests/.tmp-art-work.XXXX")"; trap 'rm -rf "$T"' EXIT
git -C "$T" init -q main && git -C "$T/main" -c user.name=t -c user.email=t@t commit -q --allow-empty -m init
git -C "$T/main" worktree add -q "$T/wt" 2>/dev/null
M="$(cd "$T/main" && pwd -P)"
got="$(cd "$T/wt" && node --input-type=module -e "import { artWork } from '$ROOT/scripts/art-work.mjs'; console.log(artWork({}, process.cwd()))")"
check "worktree -> main checkout's art-work/" "$M/art-work" "$got"
hits="$(grep -lE "homedir\(\)|~/nexin-art-work|HOME/nexin-art-work" "$ROOT"/scripts/art-*.mjs "$ROOT"/scripts/art-*.py "$ROOT"/scripts/art-*.sh "$ROOT"/scripts/ctf-motion.py 2>/dev/null)"
check "no art script uses a home-directory folder" "" "$hits"
[[ $fails -eq 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
