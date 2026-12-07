#!/usr/bin/env bash
# Run a Django backend's pytest suite in its production image (linux/arm64) against a throwaway Postgres.
# Usage: scripts/test-backend.sh <service|sdk|shared> [pytest args...]
#   services: matchmaker-backend game-backend tower-defense-backend holdem-backend, and <slug>-backend for every
#             game in scripts/games.sh (e.g. bounty-hunters-backend)
# The game-server SDK (sdk/python) is mounted at /sdk and the shared game kit (shared/python) at /shared, both on
# PYTHONPATH; `sdk` runs the SDK's own tests, `shared` the game kit's (gamekit/tests).
# The source folder is mounted over /app, so the current working tree is tested without rebuilding
# (rebuild only when requirements.txt changes: scripts/build-push.sh --no-push <service>).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
. "$ROOT/scripts/games.sh"
svc=${1:?service}; shift
local_image() { docker images --format '{{.Repository}}:{{.Tag}}' | grep "/loadstone-gaming/$1:" | head -1; }
case "$svc" in
  matchmaker-backend) image_repo=matchmaker-backend ;;
  game-backend) image_repo=checkers-backend ;;
  tower-defense-backend) image_repo=tower-defense-backend ;;
  holdem-backend) image_repo=holdem-backend ;;
  sdk) image=${TEST_IMAGE:-$(local_image matchmaker-backend)}
       exec docker run --rm -v "$ROOT/sdk/python:/sdk:ro" -w /sdk -e PYTHONDONTWRITEBYTECODE=1 --entrypoint python "$image" \
         -m pytest -p no:cacheprovider -p no:django -q tests "$@" ;;
  shared) # any gamekit backend image has the kit's requirements (Django, channels, pytest-asyncio)
       image=${TEST_IMAGE:-}
       for s in $(gamekit_slugs); do [[ -n "$image" ]] || image=$(local_image "$s-backend"); done
       [[ -n "$image" ]] || { echo "no local gamekit backend image: run scripts/build-push.sh --no-push bounty-hunters-backend" >&2; exit 1; }
       exec docker run --rm -v "$ROOT/sdk/python:/sdk:ro" -v "$ROOT/shared/python:/shared:ro" -w /shared -e PYTHONPATH=/sdk:/shared \
         -e PYTHONDONTWRITEBYTECODE=1 --entrypoint python "$image" -m pytest -p no:cacheprovider -p no:django -q gamekit/tests "$@" ;;
  *) is_gamekit_service "$svc" && [[ "$svc" == *-backend ]] || { echo "unknown service $svc" >&2; exit 1; }
     image_repo=$svc ;;
esac
image=${TEST_IMAGE:-$(local_image "$image_repo")}
[[ -n "$image" ]] || { echo "no local image for $svc: run scripts/build-push.sh --no-push $svc" >&2; exit 1; }
net=nexin-test-$$; db=nexin-test-db-$$
cleanup() { docker rm -f "$db" > /dev/null 2>&1 || true; docker network rm "$net" > /dev/null 2>&1 || true; }
trap cleanup EXIT
docker network create "$net" > /dev/null
docker run -d --name "$db" --network "$net" -e POSTGRES_USER=nexin -e POSTGRES_PASSWORD=nexin -e POSTGRES_DB=nexin postgres:17-alpine > /dev/null
until docker exec "$db" pg_isready -U nexin -q 2> /dev/null; do sleep 1; done
docker run --rm --network "$net" -v "$ROOT/$svc:/app:ro" -v "$ROOT/sdk/python:/sdk:ro" -v "$ROOT/shared/python:/shared:ro" -e PYTHONPATH=/sdk:/shared \
  -e POSTGRES_HOST="$db" -e POSTGRES_USER=nexin -e POSTGRES_PASSWORD=nexin -e POSTGRES_DB=nexin -e PYTHONDONTWRITEBYTECODE=1 \
  -e DJANGO_SECRET_KEY=test-only-secret-key-0123456789abcdef0123 --entrypoint python "$image" -m pytest -p no:cacheprovider -q "$@"
