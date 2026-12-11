#!/usr/bin/env bash
# Tests for scripts/test-backend.sh's Postgres wait (fails fast, no leaked volumes). Run: scripts/tests/test_test_backend.sh
set -u
export NEXIN_QUEUE=off  # unit tests with fake tools never wait behind real Docker jobs
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
# Fake docker: logs every call; pg_isready never succeeds; container state from $FAKE_RUNNING.
cat > "$T/docker" <<'SH'
#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$1" in
  images) echo "x/loadstone-gaming/arcade-backend:t" ;;
  exec) exit 1 ;;
  inspect) echo "$FAKE_RUNNING" ;;
  run) [[ "$*" == *" -d "* ]] && echo id; exit 0 ;;
esac
exit 0
SH
chmod +x "$T/docker"
run() { FAKE_LOG="$T/log" FAKE_RUNNING="$1" TEST_DB_WAIT=2 PATH="$T:$PATH" "$DIR/test-backend.sh" arcade-backend > /dev/null 2> "$T/err"; echo $?; }

: > "$T/log"; check "dead Postgres: exits 1 at once" 1 "$(run false)"
grep -q "exited" "$T/err"; check "dead Postgres: says it exited" 0 $?
: > "$T/log"; check "Postgres never ready: exits 1 after TEST_DB_WAIT" 1 "$(run true)"
grep -q "not ready after 2s" "$T/err"; check "never ready: says so" 0 $?
grep -q -- "--tmpfs /var/lib/postgresql/data" "$T/log"; check "db data on tmpfs (no anonymous volume)" 0 $?
grep -q -- "rm -f -v nexin-test-db-" "$T/log"; check "cleanup removes the container's volumes" 0 $?
[[ $fails -eq 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
