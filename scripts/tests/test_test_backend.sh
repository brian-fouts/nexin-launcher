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

# No local image (pruned): used to exit 1 with no output (pipefail on the empty grep). Now it builds the image once,
# in the same queue turn, then runs; if the build leaves no image it says so.
cat > "$T/docker" <<'SH'
#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$1" in
  images) [[ -f "$FAKE_BUILT" ]] && echo "x/loadstone-gaming/holdem-backend:t"; exit 0 ;;
  buildx) [[ -n "$FAKE_BUILDS" ]] && touch "$FAKE_BUILT"; exit 0 ;;
  exec) exit 0 ;;
  run) [[ "$*" == *" -d "* ]] && echo id; exit 0 ;;
esac
exit 0
SH
noimg() { rm -f "$T/built"; : > "$T/log"; FAKE_LOG="$T/log" FAKE_BUILT="$T/built" FAKE_BUILDS="$1" PATH="$T:$PATH" \
  "$DIR/test-backend.sh" holdem-backend > /dev/null 2> "$T/err"; echo $?; }
check "no image, build fails: exits 1" 1 "$(noimg '')"
grep -q "no local image for holdem-backend" "$T/err"; check "no image: says so (not silent)" 0 $?
grep -q "buildx build .*loadstone-gaming/holdem-backend" "$T/log"; check "no image: builds it" 0 $?
check "no image, build works: runs the suite" 0 "$(noimg 1)"
grep -q "pytest" "$T/log"; check "built image runs pytest" 0 $?
# A few failed tests get one rerun alone (load-sensitive budget tests); a real failure fails the rerun too; many
# failures are never retried. The fake pytest fails each test listed in $FAKE_FAIL, once if $FAKE_ONCE is set.
cat > "$T/docker" <<'SH'
#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$1" in
  images) echo "x/loadstone-gaming/arcade-backend:t" ;;
  exec) exit 0 ;;
  run) [[ "$*" == *" -d "* ]] && { echo id; exit 0; }
       if [[ "$*" == *"pytest"* ]]; then
         if [[ -n "$FAKE_ONCE" && -f "$FAKE_RAN" ]]; then echo "3 passed"; exit 0; fi
         touch "$FAKE_RAN"; [[ -z "$FAKE_FAIL" ]] && { echo "9 passed"; exit 0; }
         for t in $FAKE_FAIL; do echo "FAILED $t - assert 46.9 <= 40"; done; exit 1
       fi ;;
esac
exit 0
SH
rr() { rm -f "$T/ran"; : > "$T/log"; FAKE_LOG="$T/log" FAKE_RAN="$T/ran" FAKE_FAIL="$1" FAKE_ONCE="$2" PATH="$T:$PATH" \
  "$DIR/test-backend.sh" arcade-backend -q > "$T/out" 2> "$T/err"; echo $?; }
check "all pass: exits 0" 0 "$(rr '' '')"
check "all pass: pytest runs once" 1 "$(grep -c pytest "$T/log")"
check "2 flaky budget tests: pass on the rerun" 0 "$(rr 'arcade/tests/a.py::t_budget[deathmatch] arcade/tests/b.py::t2' 1)"
grep -q "pytest -p no:cacheprovider -q arcade/tests/a.py::t_budget\[deathmatch\] arcade/tests/b.py::t2$" "$T/log"
check "rerun names just the failed tests" 0 $?
grep -q "rerunning them alone once" "$T/err"; check "rerun says so" 0 $?
check "a real failure fails the rerun too" 1 "$(rr 'arcade/tests/a.py::t' '')"
check "real failure: pytest runs twice, no more" 2 "$(grep -c pytest "$T/log")"
check "6 failures: never retried" 1 "$(rr 'a::1 a::2 a::3 a::4 a::5 a::6' 1)"
check "6 failures: pytest runs once" 1 "$(grep -c pytest "$T/log")"
[[ $fails -eq 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
