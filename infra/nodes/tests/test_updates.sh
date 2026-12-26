#!/usr/bin/env bash
# Tests for infra/nodes/checks/updates.sh with fake system tools. Run: infra/nodes/tests/test_updates.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: expected [$2] got [$3]"; fails=$((fails+1)); fi; }
mkdir "$TMP/bin"; export LOG="$TMP/log" OUT="$TMP"
fake() { printf '#!/bin/bash\n%s\n' "$2" > "$TMP/bin/$1"; chmod +x "$TMP/bin/$1"; }
fake sudo 'echo "$*" >> "$LOG"
case "$*" in
  "tee "*) cat > "$OUT/$(basename "$2")" ;;
  *" update") exit "${UPDATE_RC:-0}" ;;
  *dist-upgrade) echo "3 upgraded, 0 newly installed" ;;
esac'
fake systemctl 'echo enabled'
fake apt 'echo Listing...'
fake uname 'echo 6.18.50+rpt-rpi-2712'
fake ls 'printf "6.18.50+rpt-rpi-2712\n6.18.65+rpt-rpi-2712\n"'
out=$(PATH="$TMP/bin:$PATH" bash "$DIR/checks/updates.sh")
check "installs what is waiting" 1 "$(grep -c '^3 upgraded' <<< "$out")"
check "automatic updates switched on" 1 "$(grep -c 'Unattended-Upgrade "1"' "$TMP/20auto-upgrades")"
check "never restarts by itself" 1 "$(grep -c 'Automatic-Reboot "false"' "$TMP/52nexin")"
check "says a restart is needed for a newer kernel" 1 "$(grep -c 'reboot needed: runs 6.18.50.*newest 6.18.65' <<< "$out")"
check "no reboot or shutdown command" 0 "$(grep -ciE '(^| )(reboot|shutdown)( |$)' "$LOG")"
fake uname 'echo 6.1.172-vendor-rk35xx'; fake ls 'echo 6.1.172-vendor-rk35xx'
check "Orange Pi, nothing new: no restart asked" 0 "$(PATH="$TMP/bin:$PATH" bash "$DIR/checks/updates.sh" | grep -c 'reboot needed')"
UPDATE_RC=100 PATH="$TMP/bin:$PATH" bash "$DIR/checks/updates.sh" > /dev/null; check "a failed package list is a failure" 1 $?
(( fails == 0 )) && echo "all passed" || { echo "$fails failed"; exit 1; }
