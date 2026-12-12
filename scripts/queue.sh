#!/usr/bin/env bash
# One-at-a-time FIFO queue for Docker-heavy work (image builds, test containers, deploys, docker prune), shared by
# every session and worktree on this machine. Parallel builds/tests/prunes fought over Docker and broke deploys.
#
# Usage:
#   scripts/queue.sh run [--priority] [--name LABEL] -- <command> [args...]   wait for our turn, run it, exit with its status
#   scripts/queue.sh status                                       the running job and the waiting ones, in order
#
# build-push.sh, test-backend.sh, test-frontend.sh and art-image.sh queue themselves; anything else that uses Docker
# (docker build/run/compose, docker system prune) goes through `scripts/queue.sh run -- ...`. deploy.sh is NOT queued
# as a whole (its Docker steps queue one by one): a deploy waiting for the deploy lock inside a slot deadlocked the
# lock holder, whose own steps queued behind it (2026-12-12). Never wrap deploy.sh in `queue.sh run`.
#
# Order: each job writes a ticket <enqueue time in µs>.<pid>. The running job always finishes (never preempted);
#   then the oldest waiting PRIORITY job goes next, else the oldest ordinary one (FIFO within each lane).
# Priority lane: `run --priority` or NEXIN_QUEUE_PRIORITY=1 in the environment (so a script that queues itself, like
#   build-push.sh, inherits it). deploy.sh uses it for its short build/push jobs inside the deploy lock, so a deploy
#   holds the lock for minutes, not behind every waiting test. Don't use it for tests or ad-hoc work.
# Turns are claimed under a short mutex (<queue dir>/.claim), so two waiters never both start.
# Nested: the job's command sees NEXIN_QUEUE_HELD, so the scripts it calls (e.g. art-image -> build) run
#   directly instead of queueing behind their own parent.
# Dead jobs: a ticket whose process is gone (killed, crashed, machine slept and it died) is dropped.
# Hung jobs: a job running longer than NEXIN_QUEUE_TTL seconds (default 7200) is skipped with a warning (not killed).
# NEXIN_QUEUE_WAIT: give up after this many seconds of waiting (default 0: wait as long as it takes) -> exit 75.
# NEXIN_QUEUE_WAIT_LOG: if set, the seconds this job waited for its turn are appended to that file (deploy.sh timing).
# NEXIN_QUEUE=off: no queue at all (script unit tests with a fake docker). NEXIN_QUEUE_DIR: where tickets live
#   (default <git common dir>/nexin-queue, which every worktree of this repo shares).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
QUEUE_TTL="${NEXIN_QUEUE_TTL:-7200}"
QUEUE_WAIT="${NEXIN_QUEUE_WAIT:-0}"
QUEUE_POLL="${NEXIN_QUEUE_POLL:-2}"

queue_dir() {
  if [[ -n "${NEXIN_QUEUE_DIR:-}" ]]; then echo "$NEXIN_QUEUE_DIR"; return; fi
  local common
  if common=$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir 2> /dev/null); then
    echo "$common/nexin-queue"
  else
    echo "$HOME/.nexin-queue"
  fi
}

now_us() { perl -MTime::HiRes=time -e 'printf "%017d", time * 1e6'; }
proc_start() { ps -o lstart= -p "$1" 2> /dev/null | sed 's/^ *//'; }  # with the pid, tells a reused pid apart
field() { sed -n "s/^$2=//p" "$1" 2> /dev/null | head -1; }

ticket_alive() { # ticket -> 0 if its process still runs (same pid and same start time)
  local pid start
  pid=$(field "$1" pid); start=$(field "$1" pstart)
  [[ -n "$pid" ]] || { (( $(date +%s) - $(stat -f %m "$1" 2> /dev/null || echo 0) < 60 )); return; }  # being written
  [[ -n "$(proc_start "$pid")" && "$(proc_start "$pid")" == "$start" ]]
}

ticket_hung() { # ticket -> 0 if it has been running longer than QUEUE_TTL
  local started; started=$(field "$1" started)
  [[ -n "$started" ]] && (( $(date +%s) - started >= QUEUE_TTL ))
}

live_tickets() { # prints live tickets oldest first; drops dead ones
  local t
  for t in $(ls "$QDIR" 2> /dev/null | grep '\.ticket$' | LC_ALL=C sort); do
    if ticket_alive "$QDIR/$t"; then echo "$QDIR/$t"
    else echo "queue: dropping dead job: $(field "$QDIR/$t" name)" >&2; rm -f "$QDIR/$t"; fi
  done
}

head_ticket() { # the ticket whose turn it is: the running one, else the oldest priority one, else the oldest one
  local t running="" prio="" first=""
  for t in $(live_tickets); do
    if ticket_hung "$t"; then
      echo "queue: skipping job running over ${QUEUE_TTL}s (hung?): $(field "$t" name) (pid $(field "$t" pid))" >&2
      continue
    fi
    if [[ -n "$(field "$t" started)" ]]; then running=$t; break; fi
    [[ -n "$prio" || "$(field "$t" lane)" != priority ]] || prio=$t
    [[ -n "$first" ]] || first=$t
  done
  if [[ -n "$running" ]]; then echo "$running"; elif [[ -n "$prio" ]]; then echo "$prio"; else echo "$first"; fi
}

ahead_of() { # ticket -> how many live jobs go before it (the running one + those its lane order puts first)
  local me=$1 mine t n=0; mine=$(field "$me" lane)
  for t in $(live_tickets 2> /dev/null); do
    [[ "$t" == "$me" ]] && continue
    if [[ -n "$(field "$t" started)" ]]; then n=$((n + 1))
    elif [[ "$(field "$t" lane)" == priority ]]; then [[ "$mine" == priority && "$t" > "$me" ]] || n=$((n + 1))
    elif [[ "$mine" != priority && "$t" < "$me" ]]; then n=$((n + 1)); fi
  done
  echo "$n"
}

claim_turn() { # 0 (and the ticket marked started) if it's our turn; under a mutex so two waiters never both start
  local m="$QDIR/.claim" rc=1
  if ! mkdir "$m" 2> /dev/null; then  # another waiter is deciding right now (milliseconds); a leftover is stale
    (( $(date +%s) - $(stat -f %m "$m" 2> /dev/null || date +%s) < 10 )) || rmdir "$m" 2> /dev/null
    return 1
  fi
  if [[ "$(head_ticket)" == "$TICKET" ]]; then echo "started=$(date +%s)" >> "$TICKET"; rc=0; fi
  rmdir "$m" 2> /dev/null
  return "$rc"
}

describe() { # ticket -> one line
  local t=$1 state age since
  if [[ -n "$(field "$t" started)" ]]; then state=RUNNING; since=$(field "$t" started); else state=waiting; since=$(field "$t" enqueued); fi
  [[ "$(field "$t" lane)" != priority ]] || state="$state*"
  age=$(( $(date +%s) - ${since:-$(date +%s)} ))
  printf '%-7s %5dm%02ds  pid %-6s %s  (%s)\n' "$state" $((age / 60)) $((age % 60)) "$(field "$t" pid)" "$(field "$t" name)" "$(field "$t" cwd)"
}

status() {
  local t n=0
  for t in $(live_tickets); do describe "$t"; n=$((n + 1)); done
  (( n )) || echo "queue empty"
  (( n == 0 )) || echo "(* = priority lane: deploy build/push inside the deploy lock; goes before waiting jobs, never preempts)"
}

run_job() {
  local name="" lane=normal
  [[ "${NEXIN_QUEUE_PRIORITY:-0}" != 1 ]] || lane=priority
  while (( $# )); do
    case "$1" in
      --priority) lane=priority; shift ;;
      --name) name=${2:?--name needs a label}; shift 2 ;;
      --) shift; break ;;
      *) break ;;
    esac
  done
  (( $# )) || { echo "usage: $0 run [--priority] [--name LABEL] -- <command> [args...]" >&2; exit 2; }
  [[ -n "$name" ]] || name="$*"
  if [[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]]; then exec "$@"; fi

  mkdir -p "$QDIR"
  TICKET="$QDIR/$(now_us).$$.ticket"
  { echo "pid=$$"; echo "pstart=$(proc_start $$)"; echo "enqueued=$(date +%s)"
    echo "name=$name"; echo "cwd=$PWD"; echo "lane=$lane"; } > "$TICKET.tmp"
  mv "$TICKET.tmp" "$TICKET"
  trap 'rm -f "$TICKET"' EXIT
  trap 'exit 130' INT; trap 'exit 143' TERM

  local waited=0 head last_note=-60 t0; t0=$(date +%s)
  until claim_turn; do
    if (( QUEUE_WAIT > 0 && waited >= QUEUE_WAIT )); then
      echo "queue: gave up after ${QUEUE_WAIT}s waiting: $name" >&2; exit 75
    fi
    if (( waited - last_note >= 60 )); then
      head=$(head_ticket 2> /dev/null)
      echo "queue: waiting ($(ahead_of "$TICKET") ahead); now: $( [[ -n "$head" ]] && describe "$head" || echo '?')" >&2
      last_note=$waited
    fi
    sleep "$QUEUE_POLL"; waited=$(( $(date +%s) - t0 ))
  done
  (( waited == 0 )) || echo "queue: our turn after ${waited}s: $name" >&2
  [[ -z "${NEXIN_QUEUE_WAIT_LOG:-}" ]] || echo "$waited" >> "$NEXIN_QUEUE_WAIT_LOG"
  local rc=0
  NEXIN_QUEUE_HELD="$TICKET" "$@" || rc=$?
  exit "$rc"
}

QDIR=$(queue_dir)
case "${1:-}" in
  run) shift; run_job "$@" ;;
  status) status ;;
  *) echo "usage: $0 run [--priority] [--name LABEL] -- <command> [args...] | $0 status" >&2; exit 2 ;;
esac
