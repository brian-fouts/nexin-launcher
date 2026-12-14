#!/usr/bin/env bash
# Tests for scripts/harness.sh: a harness run leaves no process and no temp folder behind. Run: scripts/tests/test_harness.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
H="$DIR/harness.sh"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
alive() { kill -0 "$1" 2> /dev/null && echo alive || echo dead; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export NEXIN_HARNESS_ROOT="$T/root"; unset NEXIN_HARNESS
left() { find "$T/root/nexin-harness" -mindepth 1 -maxdepth 1 2> /dev/null | wc -l | tr -d ' '; }

HARNESS_LIB_ONLY=1 . "$H"
check "seconds: 30m" 1800 "$(seconds 30m)"
check "seconds: 2h" 7200 "$(seconds 2h)"
check "seconds: 45" 45 "$(seconds 45)"
check "seconds: junk is refused" 1 "$(seconds 5x > /dev/null; echo $?)"

"$H" -- sh -c 'exit 3'; check "exit status is the command's" 3 $?
"$H" --max 5x -- true 2> /dev/null; check "bad --max: usage error" 2 $?
"$H" 2> /dev/null; check "no command: usage error" 2 $?

"$H" -- sh -c 'echo "$TMPDIR" > "$0"; mkdir -p "$TMPDIR/prof/Default"; echo x > "$TMPDIR/prof/Local State"' "$T/tmpdir"
td=$(cat "$T/tmpdir")
check "TMPDIR is private to the run" yes "$([[ "$td" == "$T/root/nexin-harness/"* ]] && echo yes || echo no)"
check "temp folder deleted after the run" no "$([[ -e "$td" ]] && echo yes || echo no)"
check "nothing left in the harness root" 0 "$(left)"

"$H" -- sh -c 'sleep 300 & echo $! > "$0"' "$T/bg"
check "background child killed when the command exits" dead "$(alive "$(cat "$T/bg")")"

"$H" -- sh -c 'perl -MPOSIX -e "POSIX::setsid(); sleep 300" "$TMPDIR/chrome-profile" & echo $! > "$0"; sleep 1' "$T/esc"
sleep 0.5
check "escaped process naming the temp folder killed" dead "$(alive "$(cat "$T/esc")")"

s=$(date +%s); "$H" --max 2s -- sleep 60 2> /dev/null; rc=$?
check "--max: stops the command with 124" 124 "$rc"
check "--max: within seconds, not 60" yes "$( (( $(date +%s) - s < 20 )) && echo yes || echo no)"
check "--max: temp folder deleted" 0 "$(left)"

"$H" -- sh -c 'echo $$ > "$0"; sleep 300 & echo $! > "$0.bg"; wait' "$T/k9" & w=$!
for i in $(seq 1 20); do [[ -s "$T/k9.bg" ]] && break; sleep 0.2; done
kill -KILL "$w"; wait "$w" 2> /dev/null
for i in $(seq 1 30); do [[ "$(alive "$(cat "$T/k9.bg")")" == dead && "$(left)" == 0 ]] && break; sleep 0.5; done
check "SIGKILL of the wrapper: watchdog kills the command" dead "$(alive "$(cat "$T/k9.bg")")"
check "SIGKILL of the wrapper: watchdog deletes the temp folder" 0 "$(left)"

"$H" -- sh -c 'sleep 300 & echo $! > "$0"; kill -INT $PPID; wait' "$T/int" 2> /dev/null; rc=$?
sleep 0.5
check "Ctrl-C: exits 130" 130 "$rc"
check "Ctrl-C: pid recorded" yes "$([[ -s "$T/int" ]] && echo yes || echo no)"
check "Ctrl-C: command killed" dead "$(alive "$(cat "$T/int")")"
check "Ctrl-C: temp folder deleted" 0 "$(left)"

mkdir -p "$T/outer"; out=$(NEXIN_HARNESS="$T/outer" "$H" -- sh -c 'echo "$TMPDIR"')
check "nested: runs directly inside the outer harness" "${TMPDIR:-}" "$out"

# ---- every tracked script that starts a browser runs itself under harness.sh (the 2026-12-14 disk-full junk came
#      from review/bench tools that left Chrome running and its profile behind)
ROOT="$(cd "$DIR/.." && pwd)"
missing=$(cd "$ROOT" && git ls-files | xargs grep -lE -- "--user-data-dir|chromium\.launch|Contents/MacOS/Google Chrome|puppeteer\.launch" 2> /dev/null \
  | grep -vE '^scripts/(harness|reap)\.sh$|^scripts/tests/' | xargs grep -L NEXIN_HARNESS 2> /dev/null)
check "every browser-launching script wraps itself in harness.sh" "" "$missing"

# the two preambles, copied from real tools, re-run the script inside a harness and keep its exit status
mkdir -p "$T/tool/a/b/c" "$T/tool/scripts"; cp "$H" "$T/tool/scripts/harness.sh"
{ sed -n '/^import { spawnSync as harnessSpawn/,/^}/p' "$ROOT/arcade-frontend/tools/wall-review/save.mjs"
  echo 'console.log(process.env.NEXIN_HARNESS ? "inside" : "outside"); process.exit(Number(process.argv[2] || 0));'; } > "$T/tool/a/b/c/t.mjs"
{ sed -n '/^import os as _hos/,/_hos.execv/p' "$ROOT/matchmaker-frontend/tools/listing-bake/save.py"
  echo 'print("inside" if _hos.environ.get("NEXIN_HARNESS") else "outside"); _hsys.exit(int(_hsys.argv[1]) if len(_hsys.argv) > 1 else 0)'; } > "$T/tool/a/b/c/t.py"
check "node preamble: runs inside a harness" inside "$(env -u NEXIN_HARNESS node "$T/tool/a/b/c/t.mjs")"
env -u NEXIN_HARNESS node "$T/tool/a/b/c/t.mjs" 4 > /dev/null; check "node preamble: keeps the exit status" 4 $?
check "python preamble: runs inside a harness" inside "$(env -u NEXIN_HARNESS python3 "$T/tool/a/b/c/t.py")"
env -u NEXIN_HARNESS python3 "$T/tool/a/b/c/t.py" 5 > /dev/null; check "python preamble: keeps the exit status" 5 $?
check "python preamble: not when imported" outside "$(cd "$T/tool/a/b/c" && env -u NEXIN_HARNESS python3 -c 'import t' 2>&1 | head -1)"

sleep 1
check "no watchdog left running" 0 "$(pgrep -f "harness.sh --watchdog .*$T/root" | wc -l | tr -d ' ')"

echo; if [[ $fails -eq 0 ]]; then echo "all passed"; else echo "$fails failed"; exit 1; fi
