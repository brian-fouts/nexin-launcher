#!/usr/bin/env bash
# Tests for scripts/test-backend.sh: the Postgres wait (fails fast, no leaked volumes), the test image, the rerun. Run: scripts/tests/test_test_backend.sh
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
grep -q -- "--tmpfs /var/lib/postgresql" "$T/log"; check "db data on tmpfs (no anonymous volume)" 0 $?
grep -q -- "rm -f -v nexin-test-db-" "$T/log"; check "cleanup removes the container's volumes" 0 $?

# The test image: nexin-test/<service>:<key of Dockerfile, requirements.txt and week>. In a copy of the repo with the real
# scripts; the fake docker keeps its image names in $FAKE_IMAGES and a build fails when $FAKE_BAD is set.
cat > "$T/docker" <<'SH'
#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$1" in
  image) grep -qxF -- "$3" "$FAKE_IMAGES"; exit $? ;;
  images) grep -- "${4:-.}" "$FAKE_IMAGES"; exit 0 ;;
  tag) grep -qxF -- "$2" "$FAKE_IMAGES" && echo "$3" >> "$FAKE_IMAGES"; exit $? ;;
  rmi) grep -vxF -- "$2" "$FAKE_IMAGES" > "$FAKE_IMAGES.new"; mv "$FAKE_IMAGES.new" "$FAKE_IMAGES"; exit 0 ;;
  build | buildx) grep -qs credsStore "$DOCKER_CONFIG/config.json" && echo "login helper used" >> "$FAKE_LOG"
    echo "$DOCKER_CONFIG" > "$FAKE_IMAGES.config"; [[ -z "$FAKE_BAD" ]] || exit 1
    while (( $# )); do [[ "$1" == -t ]] && echo "$2" >> "$FAKE_IMAGES"; shift; done; exit 0 ;;
  run) [[ "$*" == *" -d "* ]] && { echo id; exit 0; }
       [[ "$*" == *platform* ]] && echo "Python 3.15.0, Django 6.1"; exit 0 ;;
esac
exit 0
SH
cat > "$T/date" <<'SH'
#!/usr/bin/env bash
echo "${FAKE_WEEK:-2026-52}"
SH
chmod +x "$T/date"
R="$T/repo"; mkdir -p "$R/sdk/python" "$R/arcade-backend" "$R/matchmaker-backend"
cp -R "$DIR" "$R/scripts"; printf '#!/bin/sh\n' > "$R/scripts/tests/test_rejoin_games.sh"
for s in arcade-backend matchmaker-backend; do echo "FROM python:3.15-slim" > "$R/$s/Dockerfile"; echo "Django>=6.1" > "$R/$s/requirements.txt"; done
git -C "$R" init -q; git -C "$R" add -A; git -C "$R" -c user.name=t -c user.email=t@t commit -qm t
OLD=x/loadstone-gaming/arcade-backend:old OTHER=nexin-test/holdem-backend:k VENUE=y/venue-backend:v
printf '%s\n' "$OLD" "$OTHER" "$VENUE" > "$T/images"
mkdir "$T/cfg"; echo '{"credsStore":"desktop"}' > "$T/cfg/config.json"
tb() { : > "$T/log"; DOCKER_CONFIG="$T/cfg" FAKE_LOG="$T/log" FAKE_IMAGES="$T/images" FAKE_BAD="${FAKE_BAD:-}" PATH="$T:$PATH" "$R/scripts/test-backend.sh" "$@" > "$T/out" 2> "$T/err"; echo $?; }
builds() { grep -cE '^(build|buildx build) ' "$T/log"; }
img() { grep "^nexin-test/$1:" "$T/images"; }
ran() { grep pytest "$T/log" | grep -oE '(nexin-test|x)/[^ ]+' | sort -u; }
check "only an old image there, the build fails: exits 1" 1 "$(FAKE_BAD=1 tb arcade-backend)"
grep -q "failed: no tests run" "$T/err"; check "a failed build says so" 0 $?
check "a failed build: no test ran, in no image" 0 "$(grep -c pytest "$T/log")"
check "no test image: builds it and runs the suite" 0 "$(tb arcade-backend)"
check "no test image: builds once" 1 "$(builds)"
grep -q "login helper used" "$T/log"; check "the build never uses the user's login helper (it can wait for the keychain)" 1 $?
check "the build's own Docker config is gone after it" "" "$(ls -d "$(cat "$T/images.config")" 2> /dev/null)"
check "the suite runs in the new image, not the old one" "$(img arcade-backend)" "$(ran)"
check "the run starts with the versions" "== arcade-backend in $(img arcade-backend): Python 3.15.0, Django 6.1" "$(head -1 "$T/out")"
first=$(img arcade-backend)
check "second run: passes" 0 "$(tb arcade-backend)"; check "second run: builds nothing" 0 "$(builds)"
echo "pytest>=9" >> "$R/arcade-backend/requirements.txt"
check "requirements.txt changed: passes" 0 "$(tb arcade-backend)"; check "requirements.txt changed: builds once" 1 "$(builds)"
second=$(img arcade-backend)
check "requirements.txt changed: another image, the older test image is gone" "1 1" "$(wc -l <<< "$second" | tr -d ' ') $([[ "$first" != "$second" ]] && echo 1)"
echo "# x" >> "$R/arcade-backend/Dockerfile"; tb arcade-backend > /dev/null; check "Dockerfile changed: builds once" 1 "$(builds)"
FAKE_WEEK=2026-53 tb arcade-backend > /dev/null; check "a new week: builds once" 1 "$(builds)"
check "images of others are left alone" "$OLD $OTHER $VENUE" "$(grep -xE "$OLD|$OTHER|$VENUE" "$T/images" | xargs)"
check "TEST_IMAGE wins: no build" "0 0" "$(TEST_IMAGE=x/ci:1 tb arcade-backend) $(builds)"; check "TEST_IMAGE: the suite runs in it" x/ci:1 "$(ran)"
check "sdk: builds matchmaker-backend's test image" "0 1" "$(tb sdk) $(builds)"; check "sdk: runs in it" "$(img matchmaker-backend)" "$(ran)"
check "sdk: a second run builds nothing" "0 0" "$(tb sdk) $(builds)"
check "sdk: TEST_IMAGE wins" "0 x/ci:2" "$(TEST_IMAGE=x/ci:2 tb sdk) $(ran)"
# A few failed tests get one rerun alone (load-sensitive budget tests); a real failure fails the rerun too; many
# failures are never retried. The fake pytest fails each test listed in $FAKE_FAIL, once if $FAKE_ONCE is set.
cat > "$T/docker" <<'SH'
#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$1" in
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
ms() { rm -f "$T/ran"; : > "$T/log"; FAKE_LOG="$T/log" FAKE_RAN="$T/ran" FAKE_FAIL="a.py::t" FAKE_ONCE=1 PATH="$T:$PATH" "$DIR/test-backend.sh" arcade-backend "$@" > /dev/null 2>&1; grep pytest "$T/log" | tail -1 | sed 's/.*no:cacheprovider //'; }
check "the rerun keeps the run's own -m (a slow test runs again)" "-q -m sim or slow a.py::t" "$(ms -q -m "sim or slow" --durations=6 b.py)"
check "two -m: the last counts, as in pytest" "-q -m slow a.py::t" "$(ms -m sim -m slow)"
check "a real failure fails the rerun too" 1 "$(rr 'arcade/tests/a.py::t' '')"
check "real failure: pytest runs twice, no more" 2 "$(grep -c pytest "$T/log")"
check "6 failures: never retried" 1 "$(rr 'a::1 a::2 a::3 a::4 a::5 a::6' 1)"
check "6 failures: pytest runs once" 1 "$(grep -c pytest "$T/log")"
[[ $fails -eq 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
