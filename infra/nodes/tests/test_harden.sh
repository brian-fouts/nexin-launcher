#!/usr/bin/env bash
# Tests for infra/nodes/checks/harden.sh with fake system tools. Run: infra/nodes/tests/test_harden.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: expected [$2] got [$3]"; fails=$((fails+1)); fi; }
mkdir -p "$TMP/bin" "$TMP/home/.ssh"; export LOG="$TMP/log" OUT="$TMP" HOME="$TMP/home" USER=pi
fake() { printf '#!/bin/bash\n%s\n' "$2" > "$TMP/bin/$1"; chmod +x "$TMP/bin/$1"; }
fake sudo 'echo "$*" >> "$LOG"
case "$*" in
  "tee "*) cat > "$OUT/$(basename "$2")" ;;
  "sshd -t") exit "${SSHD_RC:-0}" ;;
  "sshd -T") printf "passwordauthentication no\npermitrootlogin no\n" ;;
esac'
fake systemctl 'echo enabled'
run() { : > "$LOG"; rm -f "$TMP/10-nexin.conf"; PATH="$TMP/bin:$PATH" bash "$DIR/checks/harden.sh" > "$TMP/o" 2>&1; }
run; check "no key: password logins stay, and it says so" "1 no 1" "$? $([[ -e "$TMP/10-nexin.conf" ]] && echo yes || echo no) $(grep -c 'no key for pi' "$TMP/o")"
check "pods lose IPv6 before k3s starts" "1 1" "$(grep -c 'PREROUTING -i cni0 -j DROP' "$TMP/nexin-pod-ipv6.service") $(grep -c '^Before=k3s.service k3s-agent.service' "$TMP/nexin-pod-ipv6.service")"
echo "ssh-ed25519 AAAA me" > "$HOME/.ssh/authorized_keys"
run; check "with a key: keys only, no root" "0 1 1" "$? $(grep -c '^PasswordAuthentication no' "$TMP/10-nexin.conf") $(grep -c '^PermitRootLogin no' "$TMP/10-nexin.conf")"
check "sshd reloads after its settings were tested" "sshd -t|systemctl reload ssh" "$(grep -E '^(sshd -t|systemctl reload)' "$LOG" | paste -sd'|' -)"
SSHD_RC=1 run; check "bad settings are taken away again, no reload" "1 0" "$(grep -c '^rm /etc/ssh/sshd_config.d/10-nexin.conf' "$LOG") $(grep -c 'reload ssh' "$LOG")"
(( fails == 0 )) && echo "all passed" || { echo "$fails failed"; exit 1; }
