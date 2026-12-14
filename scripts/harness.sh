#!/usr/bin/env bash
# Runs a test harness (headless Chrome, a dev server, a browser review script, anything that starts processes or
# writes temp files) so that it CANNOT leave junk behind on the owner's Mac.
#
# Usage: scripts/harness.sh [--max 30m] -- <command> [args...]
#
# - The command runs in its own process group with a private temp folder: TMPDIR points into it, so Chrome profiles
#   (mkdtemp/tempfile/os.tmpdir), Playwright/Puppeteer profiles and scratch files all land there.
# - When the command ends (success, error, Ctrl-C, killed), or when --max runs out (default 30m; s/m/h), every
#   process in its group is killed (TERM, then KILL), so is any process that escaped the group but still names the
#   temp folder on its command line (a detached Chrome), and the temp folder is deleted.
# - A detached watchdog does the same if this script itself is killed with SIGKILL (Claude Code's Bash timeout).
# - Exit status: the command's, or 124 when --max ran out.
# - Nested calls (a harness script that runs another) just run the command: the outer harness owns the cleanup.
# Keep files you need (screenshots, reports) by writing them OUTSIDE $TMPDIR, e.g. to an --out folder.
# scripts/reap.sh (launchd, every 15 min) is the net under this: it catches harnesses that didn't use this script.
set -uo pipefail

SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"
HARNESS_ROOT="${NEXIN_HARNESS_ROOT:-${TMPDIR:-/tmp}}"
HARNESS_ROOT="${HARNESS_ROOT%/}/nexin-harness"

seconds() { # 30m -> 1800, 2h -> 7200, 45s / 45 -> 45; anything else -> empty
  local v="$1"
  [[ "$v" =~ ^([0-9]+)([smh]?)$ ]] || return 1
  local n="${BASH_REMATCH[1]}"
  case "${BASH_REMATCH[2]}" in m) n=$((n * 60)) ;; h) n=$((n * 3600)) ;; esac
  echo "$n"
}

# kill_tree <pgid> <dir> <spare pid...>: the group, then stragglers naming <dir>, TERM first, KILL after 3 s
kill_tree() {
  local pgid="$1" dir="$2"; shift 2
  local spare=" $* " pids p i
  stragglers() { pgrep -f -- "$dir" 2> /dev/null | while read -r p; do [[ "$spare" == *" $p "* ]] || echo "$p"; done; }
  kill -TERM -- "-$pgid" 2> /dev/null
  pids=$(stragglers); [[ -n "$pids" ]] && kill -TERM $pids 2> /dev/null
  for i in 1 2 3 4 5 6; do
    kill -0 -- "-$pgid" 2> /dev/null || [[ -n "$(stragglers)" ]] || break
    sleep 0.5
  done
  kill -KILL -- "-$pgid" 2> /dev/null
  pids=$(stragglers); [[ -n "$pids" ]] && kill -KILL $pids 2> /dev/null
  return 0
}

# watchdog <wrapper pid> <pgid> <dir> <deadline epoch>: runs detached; cleans up when the wrapper dies or time is up
watchdog() {
  local wrapper="$1" pgid="$2" dir="$3" deadline="$4"
  while [[ -d "$dir" ]]; do
    if ! kill -0 "$wrapper" 2> /dev/null; then kill_tree "$pgid" "$dir" "$$"; rm -rf "$dir"; return 0; fi
    if (( $(date +%s) >= deadline )); then
      : > "$dir/.timeout"
      echo "harness: --max reached, stopping the command" >&2
      kill_tree "$pgid" "$dir" "$$" "$wrapper"  # the wrapper sees the command end and cleans up
      local i; for i in $(seq 1 20); do kill -0 "$wrapper" 2> /dev/null || break; sleep 0.5; done
      kill -0 "$wrapper" 2> /dev/null || { rm -rf "$dir"; return 0; }
      deadline=$(( $(date +%s) + 3600 ))  # wrapper still alive (hung?): keep watching until it goes
    fi
    sleep 1
  done
}

main() {
  if [[ "${1:-}" == "--watchdog" ]]; then shift; watchdog "$@"; exit 0; fi
  local max=30m
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --max) max="${2:-}"; shift 2 ;;
      --) shift; break ;;
      *) break ;;
    esac
  done
  if [[ $# -eq 0 ]]; then echo "usage: scripts/harness.sh [--max 30m] -- <command> [args...]" >&2; exit 2; fi
  local limit; limit=$(seconds "$max") || { echo "harness: bad --max '$max' (use e.g. 90s, 30m, 2h)" >&2; exit 2; }

  if [[ -n "${NEXIN_HARNESS:-}" && -d "${NEXIN_HARNESS}" ]]; then exec "$@"; fi  # nested: the outer one cleans up

  mkdir -p "$HARNESS_ROOT"
  local dir; dir=$(mktemp -d "$HARNESS_ROOT/h.XXXXXX") || exit 1
  mkdir -p "$dir/tmp"
  echo "$$" > "$dir/.owner"

  set -m  # the command gets its own process group (pgid = its pid)
  NEXIN_HARNESS="$dir" TMPDIR="$dir/tmp" TEMP="$dir/tmp" TMP="$dir/tmp" "$@" &
  local pid=$!
  set +m
  # detached watchdog in its own session: survives SIGKILL of this script and of its process group
  perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' bash "$SELF" --watchdog "$$" "$pid" "$dir" $(( $(date +%s) + limit )) \
    < /dev/null > /dev/null 2>&1 &
  local wd=$!

  local rc=0 done=0
  cleanup() {
    (( done )) && return; done=1
    kill_tree "$pid" "$dir" "$$" "$wd"
    [[ -f "$dir/.timeout" ]] && rc=124
    rm -rf "$dir"
  }
  trap 'rc=130; cleanup; exit $rc' INT
  trap 'rc=143; cleanup; exit $rc' TERM HUP
  wait "$pid"; rc=$?
  cleanup
  exit "$rc"
}

[[ "${HARNESS_LIB_ONLY:-0}" == 1 ]] || main "$@"
