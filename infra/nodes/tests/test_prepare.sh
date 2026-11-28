#!/usr/bin/env bash
# Tests for infra/nodes/checks/prepare.sh. Run: infra/nodes/tests/test_prepare.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PREPARE_LIB_ONLY=1 . "$DIR/checks/prepare.sh"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
fails=0
check() { # name expected actual
  if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: expected [$2] got [$3]"; fails=$((fails+1)); fi
}

BASE='console=tty1 root=PARTUUID=abc-02 rootwait ds=nocloud;i=rpi-imager-1'
f="$TMP/cmdline.txt"

printf '%s\n' "$BASE" > "$f"
check "adds args"        changed "$(add_cgroup_args "$f")"
check "args appended"    "$BASE cgroup_memory=1 cgroup_enable=memory" "$(cat "$f")"
check "stays one line"   1 "$(wc -l < "$f" | tr -d ' ')"
check "backup kept"      "$BASE" "$(cat "$f.bak-k3s")"
check "second run no-op" unchanged "$(add_cgroup_args "$f")"
check "no duplicates"    "$BASE cgroup_memory=1 cgroup_enable=memory" "$(cat "$f")"

rm -f "$f.bak-k3s"
printf '%s\n' "$BASE cgroup_enable=memory" > "$f"
check "partial: adds missing only" changed "$(add_cgroup_args "$f")"
check "partial: result" "$BASE cgroup_enable=memory cgroup_memory=1" "$(cat "$f")"

printf 'cpuset cpu io memory pids\n' > "$TMP/ctl"
CGROUP_CONTROLLERS="$TMP/ctl" memory_cgroup_active; check "detects memory cgroup" 0 $?
printf 'cpuset cpu io pids\n' > "$TMP/ctl"
CGROUP_CONTROLLERS="$TMP/ctl" memory_cgroup_active; check "detects missing memory cgroup" 1 $?

for s in "$DIR"/checks/*.sh "$DIR"/run.sh; do
  bash -n "$s"; check "syntax $(basename "$s")" 0 $?
done

[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
