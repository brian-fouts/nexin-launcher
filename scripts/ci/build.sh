#!/usr/bin/env bash
# CircleCI build job for one service (docs/deploys.md), in a pod on a Pi using that Pi's Docker engine: the content gates deploy.sh had,
# the service's tests, then the linux/arm64 image pushed to ECR as <12-char SHA>. The deploy job pins that tag.
# Backends are tested in the image just built (scripts/test-backend.sh), so it is built before the tests, pushed after.
# Env (CircleCI project settings): AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY of IAM user nexin-ecr-ci.
# Usage: scripts/ci/build.sh <service>
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
svc=${1:?service}
started=$(date +%s)
# NEXIN_TEST_NO_BUILD: the image build right after the frontend tests is the vite build check
export NEXIN_QUEUE=off NEXIN_TEST_NO_BUILD=1 AWS_REGION="${AWS_REGION:-us-east-1}" AWS_DEFAULT_REGION="${AWS_REGION:-us-east-1}"
# Pis are ~3x slower per core than the Mac the frame budgets were set on, and shared: see <frontend>/src/perfScale.ts
export NEXIN_PERF_SCALE=4
# heavy frontend tests (src/sim-tests.txt) run before merge, like the backend sims (scripts/test-sims.sh)
export NEXIN_TESTS=fast
[[ -n "${AWS_ACCESS_KEY_ID:-}" ]] || { echo "no AWS_ACCESS_KEY_ID: set nexin-ecr-ci's key in the CircleCI project" >&2; exit 1; }
DEPLOY_LIB_ONLY=1 . scripts/deploy.sh
namespace_for "$svc" > /dev/null
REGISTRY="${REGISTRY:-698077201572.dkr.ecr.us-east-1.amazonaws.com}"
. scripts/ecr-login.sh
ecr_login "$REGISTRY" "$AWS_REGION" unused  # private art (art.lock) and the private sfx image are pulled from ECR

# Node 22 for the catalogue check (the machine image's node may be older)
export SOUNDS_CATALOG_TEST="${SOUNDS_CATALOG_TEST:-docker run --rm -v $ROOT:/w -w /w node:26-alpine node scripts/tests/test_sounds_catalog.mjs}"
shared_art_gate "$svc"
if [[ -f private-sfx.ref ]]; then
  case "$svc" in *-frontend) scripts/private-sfx.sh pull "$ROOT/private-sfx" ;; esac
fi
private_sfx_copy "$ROOT/private-sfx" "$svc"  # into <frontend>/public/sfx, kept out of git status (image tag stays clean)
sounds_catalog_gate "$svc"

# arcade-backend's 6500 tests took 21 min one after another (2026-12-29): on 3 cores, what the engine may use of the Pi's 4.
# A failure is rerun alone, one at a time (test-backend.sh), so a time budget missed under this load gets a quiet second try.
par=(); [[ "$svc" != arcade-backend ]] || par=(-n 3 --dist worksteal)
tags=$(mktemp)
case "$svc" in
  *-frontend)
    scripts/test-frontend.sh "$svc"
    TAGS_FILE="$tags" scripts/build-push.sh --no-push "$svc" ;;
  *)
    TAGS_FILE="$tags" scripts/build-push.sh --no-push "$svc"
    TEST_IMAGE=$(awk '{ print $2 }' "$tags") scripts/test-backend.sh "$svc" -q -m "not slow and not sim" ${par[@]+"${par[@]}"} ;;  # sims run before merge (scripts/test-sims.sh)
esac
image=$(awk '{ print $2 }' "$tags")
[[ "${image##*:}" == "$(git rev-parse --short=12 HEAD)" ]] || { echo "built $image, not this commit's clean tag: refusing" >&2; exit 1; }
docker push "$image"
echo "pushed $image"
docker rmi "$image" > /dev/null || true  # the Pi keeps the build cache, not every pushed image
# capacity record (docs/deploys.md "Build capacity"): which engine, how long, how busy the Pi was
echo "== build stats: $svc on $(docker info --format '{{.Name}}' 2> /dev/null || echo ?), $(( $(date +%s) - started ))s, load $(cut -d' ' -f1-3 /proc/loadavg)"
