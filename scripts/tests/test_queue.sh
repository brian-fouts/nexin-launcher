#!/usr/bin/env bash
# Tests for scripts/queue.sh (one Docker job at a time, FIFO). Run: scripts/tests/test_queue.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
unset NEXIN_QUEUE NEXIN_QUEUE_HELD
export NEXIN_QUEUE_DIR="$T/q" NEXIN_QUEUE_POLL=0.2
Q="$DIR/queue.sh"
fresh() { rm -rf "$T/q"; : > "$T/log"; }
# a ticket held by a live process of ours (pid + start time), optionally already running since $2
fake_ticket() { # name pid [started]
  mkdir -p "$T/q"
  { echo "pid=$2"; echo "pstart=$(ps -o lstart= -p "$2" | sed 's/^ *//')"; echo "enqueued=$(date +%s)"; echo "name=$1"; echo "cwd=$T"
    [[ -n "${3:-}" ]] && echo "started=$3"; } > "$T/q/00000000000000001.$2.ticket"
}

# FIFO and one at a time
fresh
"$Q" run --name A -- bash -c "echo start A >> $T/log; sleep 0.8; echo end A >> $T/log" & sleep 0.3
"$Q" run --name B -- bash -c "echo start B >> $T/log; sleep 0.3; echo end B >> $T/log" 2> /dev/null & sleep 0.3
"$Q" run --name C -- bash -c "echo start C >> $T/log; sleep 0.3; echo end C >> $T/log" 2> /dev/null &
wait
check "jobs run one at a time, in the order they queued" "start A end A start B end B start C end C" "$(tr '\n' ' ' < "$T/log" | sed 's/ $//')"
check "tickets removed when jobs finish" "" "$(ls "$T/q")"

# exit status passes through
fresh; "$Q" run -- bash -c 'exit 7'; check "job's exit status is the queue's" 7 $?

# nested: a job's own child runs at once (deploy -> tests -> build-push must not wait on itself)
fresh
out=$(NEXIN_QUEUE_WAIT=2 "$Q" run --name outer -- "$Q" run --name inner -- echo inner-ran 2>&1); rc=$?
check "nested job runs inside its parent's turn" "0 inner-ran" "$rc $out"

# NEXIN_QUEUE=off: no queue
fresh; sleep 300 & holder=$!; fake_ticket holder "$holder"
out=$(NEXIN_QUEUE=off NEXIN_QUEUE_WAIT=1 "$Q" run -- echo direct 2>&1); check "NEXIN_QUEUE=off runs at once" direct "$out"

# a live job ahead: we wait; NEXIN_QUEUE_WAIT gives up with 75 and leaves no ticket
out=$(NEXIN_QUEUE_WAIT=1 "$Q" run --name late -- echo should-not-run 2>&1); rc=$?
check "waits behind a live job, gives up after NEXIN_QUEUE_WAIT" 75 "$rc"
[[ "$out" == *"waiting (1 ahead)"*"holder"* ]]; check "says what it waits on" 0 $?
check "gave-up ticket removed" 1 "$(ls "$T/q" | wc -l | tr -d ' ')"
check "status lists the holder" 1 "$("$Q" status | grep -c "holder")"

# the job ahead dies: its ticket is dropped and we run
kill "$holder"; wait "$holder" 2> /dev/null
out=$(NEXIN_QUEUE_WAIT=2 "$Q" run -- echo ran-after-dead 2> "$T/err"); check "dead job's ticket dropped, we run" ran-after-dead "$out"
grep -q "dropping dead job: holder" "$T/err"; check "says it dropped the dead job" 0 $?

# a reused pid (same pid, other start time) counts as dead
fresh; fake_ticket ghost $$; sed -i '' 's/^pstart=.*/pstart=Mon Jan  1 00:00:00 2001/' "$T/q/"*.ticket
out=$(NEXIN_QUEUE_WAIT=2 "$Q" run -- echo ran 2> /dev/null); check "reused pid is not a live job" ran "$out"

# a hung job (running past NEXIN_QUEUE_TTL) is skipped, not killed
fresh; sleep 300 & holder=$!; fake_ticket stuck "$holder" $(( $(date +%s) - 100 ))
out=$(NEXIN_QUEUE_TTL=50 NEXIN_QUEUE_WAIT=2 "$Q" run -- echo ran-past-hung 2> "$T/err"); check "hung job skipped" ran-past-hung "$out"
grep -q "skipping job running over 50s" "$T/err"; check "warns about the hung job" 0 $?
kill -0 "$holder" 2> /dev/null; check "hung job not killed" 0 $?
kill "$holder"; wait "$holder" 2> /dev/null

# the Docker scripts queue themselves
for s in build-push.sh test-backend.sh test-frontend.sh art-image.sh; do
  grep -q 'NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run' "$DIR/$s"
  check "$s queues itself" 0 $?
done
# ...but deploy.sh doesn't: waiting for the deploy lock inside a slot deadlocked the lock holder (2026-12-12)
grep -q 'exec "$ROOT/scripts/queue.sh" run' "$DIR/deploy.sh"; check "deploy.sh does not queue itself (its Docker steps do)" 1 $?
# ...for real: test-backend.sh with a fake docker waits behind a live job, and runs inside a held turn
cat > "$T/docker" <<'SH'
#!/usr/bin/env bash
case "$1" in images) echo "x/loadstone-gaming/arcade-backend:t" ;; exec) exit 0 ;; esac
echo "docker $*" >> "$FAKE_LOG"; exit 0
SH
chmod +x "$T/docker"
fresh; sleep 300 & holder=$!; fake_ticket holder "$holder"
FAKE_LOG="$T/log" PATH="$T:$PATH" NEXIN_QUEUE_WAIT=1 "$DIR/test-backend.sh" arcade-backend > /dev/null 2>&1
check "test-backend.sh waits its turn" 75 $?
check "...and ran no docker meanwhile" "" "$(cat "$T/log")"
FAKE_LOG="$T/log" PATH="$T:$PATH" NEXIN_QUEUE_HELD=x "$DIR/test-backend.sh" arcade-backend > /dev/null 2>&1
check "test-backend.sh inside a held turn runs at once" 0 $?
kill "$holder"; wait "$holder" 2> /dev/null

[[ $fails -eq 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
