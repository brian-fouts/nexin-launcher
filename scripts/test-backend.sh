#!/usr/bin/env bash
# Run a Django backend's pytest suite in its production image (linux/arm64) against a throwaway Postgres.
# Usage: scripts/test-backend.sh <matchmaker-backend|game-backend|tower-defense-backend|holdem-backend|arcade-backend|sdk> [pytest args...]
# The game-server SDK (sdk/python) is mounted at /sdk and on PYTHONPATH; `sdk` runs the SDK's own tests.
# The source folder is mounted over /app, so the current working tree is tested without rebuilding.
# The image is nexin-test/<service>:<key>; the key changes with the Dockerfile, requirements.txt and the ISO week, so the
# suite never runs on an older Python or older packages than live has (2026-12-27: 3.12 here, 3.15 live). A missing one
# is built once, in the same queue turn. TEST_IMAGE=<image>: test in that image instead (CI: the one it just built).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run --name "test-backend $*" -- "$0" "$@"  # one Docker job at a time (scripts/queue.sh)
svc=${1:?service}; shift
[[ "$svc" != arcade-backend ]] || "$ROOT/scripts/tests/test_rejoin_games.sh" --self-test
case "$svc" in
  matchmaker-backend | game-backend | tower-defense-backend | holdem-backend | arcade-backend) image_of=$svc ;;
  sdk) image_of=matchmaker-backend ;;
  *) echo "unknown service $svc" >&2; exit 1 ;;
esac
test_image() { # service -> its test image's name now
  local key
  key=$({ cat "$ROOT/$1/Dockerfile" "$ROOT/$1/requirements.txt"; date +%G-%V; } | shasum -a 256 | cut -c1-16)
  echo "nexin-test/$1:$key"
}
build_test_image() { # service, image: builds the service, names the result, drops that service's older test images
  local tags built old creds failed=0
  tags=$(mktemp)
  # Without the user's login helper: it can wait for the macOS keychain forever, on a public base image too (2026-12-27).
  creds=$(. "$ROOT/scripts/ecr-login.sh"; ecr_docker_config "${DOCKER_CONFIG:-$HOME/.docker}") || return 1
  DOCKER_CONFIG="$creds" TAGS_FILE="$tags" NEXIN_QUEUE_HELD=${NEXIN_QUEUE_HELD:-test-backend} "$ROOT/scripts/build-push.sh" --no-push "$1" >&2 || failed=1
  rm -rf "$creds"
  if (( failed )); then
    rm -f "$tags"; echo "building the test image for $1 failed: no tests run (an older image is never used)" >&2; return 1
  fi
  built=$(awk -v s="$1" '$1 == s { print $2 }' "$tags" | tail -1); rm -f "$tags"
  [[ -n "$built" ]] || { echo "build-push.sh named no image for $1: no tests run" >&2; return 1; }
  docker tag "$built" "$2" || { echo "could not name $built $2: no tests run" >&2; return 1; }
  for old in $(docker images --format '{{.Repository}}:{{.Tag}}' "nexin-test/$1"); do
    [[ "$old" != "nexin-test/$1:"* || "$old" == "$2" ]] || docker rmi "$old" > /dev/null 2>&1 || true
  done
}
image=${TEST_IMAGE:-}
if [[ -z "$image" ]]; then
  image=$(test_image "$image_of")
  if ! docker image inspect "$image" > /dev/null 2>&1; then
    echo "no test image $image: building it (scripts/build-push.sh --no-push $image_of)" >&2
    build_test_image "$image_of" "$image" || exit 1
  fi
fi
echo "== $svc in $image: $(docker run --rm --entrypoint python "$image" -c \
  'import platform, django; print("Python", platform.python_version() + ", Django", django.get_version())')"
if [[ "$svc" == sdk ]]; then
  exec docker run --rm -v "$ROOT/sdk/python:/sdk:ro" -w /sdk -e PYTHONDONTWRITEBYTECODE=1 --entrypoint python "$image" \
    -m pytest -p no:cacheprovider -p no:django -q tests "$@"
fi
id=$$-$RANDOM$RANDOM  # two CI jobs on one Pi are separate containers and can have the same $$ (2026-12-26)
net=nexin-test-$id; db=nexin-test-db-$id
cleanup() { docker rm -f -v "$db" > /dev/null 2>&1 || true; docker network rm "$net" > /dev/null 2>&1 || true; }
trap cleanup EXIT
docker network create "$net" > /dev/null
# tmpfs data dir: no anonymous volume is left behind per run (they filled the Docker disk).
docker run -d --name "$db" --network "$net" --tmpfs /var/lib/postgresql -e POSTGRES_USER=nexin -e POSTGRES_PASSWORD=nexin -e POSTGRES_DB=nexin postgres:19-alpine > /dev/null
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
# With the run's own -m (the last one counts, as in pytest): pytest.ini's `-m "not slow"` would leave a failed slow test out.
marks=() prev=""
for a in "$@"; do [[ "$prev" != -m ]] || marks=(-m "$a"); prev=$a; done
# shellcheck disable=SC2086
suite ${marks[@]+"${marks[@]}"} $failed
