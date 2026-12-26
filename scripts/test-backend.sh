#!/usr/bin/env bash
# Run a Django backend's pytest suite in its production image (linux/arm64) against a throwaway Postgres.
# Usage: scripts/test-backend.sh <matchmaker-backend|game-backend|tower-defense-backend|holdem-backend|arcade-backend|sdk> [pytest args...]
# The game-server SDK (sdk/python) is mounted at /sdk and on PYTHONPATH; `sdk` runs the SDK's own tests.
# The source folder is mounted over /app, so the current working tree is tested without rebuilding
# (rebuild only when requirements.txt changes: scripts/build-push.sh --no-push <service>).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run --name "test-backend $*" -- "$0" "$@"  # one Docker job at a time (scripts/queue.sh)
svc=${1:?service}; shift
[[ "$svc" != arcade-backend ]] || "$ROOT/scripts/tests/test_rejoin_games.sh" --self-test
case "$svc" in
  matchmaker-backend) image_repo=matchmaker-backend ;;
  game-backend) image_repo=checkers-backend ;;
  tower-defense-backend) image_repo=tower-defense-backend ;;
  holdem-backend) image_repo=holdem-backend ;;
  arcade-backend) image_repo=arcade-backend ;;
  sdk) image=${TEST_IMAGE:-$(docker images --format '{{.Repository}}:{{.Tag}}' | grep "/loadstone-gaming/matchmaker-backend:" | head -1 || true)}
       [[ -n "$image" ]] || { echo "no local matchmaker-backend image: run scripts/build-push.sh --no-push matchmaker-backend" >&2; exit 1; }
       exec docker run --rm -v "$ROOT/sdk/python:/sdk:ro" -w /sdk -e PYTHONDONTWRITEBYTECODE=1 --entrypoint python "$image" \
         -m pytest -p no:cacheprovider -p no:django -q tests "$@" ;;
  *) echo "unknown service $svc" >&2; exit 1 ;;
esac
# `|| true`: with pipefail, grep finding no image used to kill the script silently (exit 1, no output) before the
# message below. A pruned image is rebuilt once (same queue turn), so the suite never fails just for a missing image.
local_image() { docker images --format '{{.Repository}}:{{.Tag}}' | grep "/loadstone-gaming/$image_repo:" | head -1 || true; }
image=${TEST_IMAGE:-$(local_image)}
if [[ -z "$image" ]]; then
  echo "no local image for $svc: building it (scripts/build-push.sh --no-push $svc)" >&2
  NEXIN_QUEUE_HELD=${NEXIN_QUEUE_HELD:-test-backend} "$ROOT/scripts/build-push.sh" --no-push "$svc" >&2 || true
  image=$(local_image)
fi
[[ -n "$image" ]] || { echo "no local image for $svc: run scripts/build-push.sh --no-push $svc" >&2; exit 1; }
id=$$-$RANDOM$RANDOM  # two CI jobs on one Pi are separate containers and can have the same $$ (2026-12-26)
net=nexin-test-$id; db=nexin-test-db-$id
cleanup() { docker rm -f -v "$db" > /dev/null 2>&1 || true; docker network rm "$net" > /dev/null 2>&1 || true; }
trap cleanup EXIT
docker network create "$net" > /dev/null
# tmpfs data dir: no anonymous volume is left behind per run (they filled the Docker disk).
docker run -d --name "$db" --network "$net" --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=nexin -e POSTGRES_PASSWORD=nexin -e POSTGRES_DB=nexin postgres:17-alpine > /dev/null
# Fail fast if Postgres dies or never comes up: a hung wait held the deploy lock for half an hour.
waited=0
until docker exec "$db" pg_isready -U nexin -q 2> /dev/null; do
  if [[ "$(docker inspect -f '{{.State.Running}}' "$db" 2> /dev/null)" != true ]]; then
    echo "test Postgres container exited:" >&2; docker logs --tail 20 "$db" >&2 2> /dev/null; exit 1
  fi
  (( waited++ >= ${TEST_DB_WAIT:-60} )) && { echo "test Postgres not ready after ${TEST_DB_WAIT:-60}s" >&2; exit 1; }
  sleep 1
done
suite() {
  docker run --rm --network "$net" -v "$ROOT/$svc:/app:ro" -v "$ROOT/sdk/python:/sdk:ro" -e PYTHONPATH=/sdk -e NEXIN_PERF_SCALE="${NEXIN_PERF_SCALE:-1}" -e POSTGRES_HOST="$db" -e POSTGRES_USER=nexin -e POSTGRES_PASSWORD=nexin -e POSTGRES_DB=nexin -e PYTHONDONTWRITEBYTECODE=1 \
    -e DJANGO_SECRET_KEY=test-only-secret-key-0123456789abcdef0123 --entrypoint python "$image" -m pytest -p no:cacheprovider -q "$@"
}
# A few failures get one rerun on their own: the tick/time budget tests fail when other sessions' Docker jobs load the
# Mac (deploys blocked twice on 2026-12-19, load 18-28), and pass alone. A real bug fails the rerun too; more than
# TEST_RERUN_MAX failures (default 5) is never retried.
out=$(mktemp); trap 'cleanup; rm -f "$out"' EXIT
set +e; suite "$@" | tee "$out"; rc=${PIPESTATUS[0]}; set -e
(( rc == 0 )) && exit 0
failed=$(sed -n 's/^FAILED \([^ ]*\).*/\1/p' "$out" | sort -u)
n=$(grep -c . <<< "$failed" || true)
if (( rc != 1 || n == 0 || n > ${TEST_RERUN_MAX:-5} )); then exit "$rc"; fi
echo "== $n failed: rerunning them alone once (load-sensitive budget tests pass on a quieter run)" >&2
# shellcheck disable=SC2086
suite $failed
