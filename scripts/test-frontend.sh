#!/usr/bin/env bash
# Typecheck, build and unit-test a frontend in Node 26 (the Mac's Node is too old for vitest).
# Usage: scripts/test-frontend.sh <game-frontend|matchmaker-frontend>
# node_modules live in a Docker volume per frontend, so the host's node_modules are never touched.
# NEXIN_NM_DIR: a host folder for node_modules instead (CI on the Pis: kept between builds).
# NEXIN_TEST_NO_BUILD=1: skip the vite build check (CI: the image build right after does it).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run --name "test-frontend $*" -- "$0" "$@"  # one Docker job at a time (scripts/queue.sh)
svc=${1:?frontend}
case "$svc" in  # owner rule: no share/invite in any game (spec §13 step 8, launcher-lobby.md G1)
  arcade-frontend|game-frontend|holdem-frontend|tower-defense-frontend)
    "$ROOT/scripts/tests/test_no_share_in_games.sh" --self-test "$svc" ;;
esac
[[ "$svc" != arcade-frontend && "$svc" != matchmaker-frontend ]] || "$ROOT/scripts/tests/test_rejoin_games.sh" --self-test
nm="nexin-nm-$svc"; [[ -z "${NEXIN_NM_DIR:-}" ]] || { mkdir -p "$NEXIN_NM_DIR"; nm=$NEXIN_NM_DIR; }
build='npx vite build --outDir /tmp/dist > /dev/null && echo BUILD OK'
[[ "${NEXIN_TEST_NO_BUILD:-0}" != 1 ]] || build='echo TESTS OK'
# NEXIN_PERF_SCALE: CI on the Pis stretches the clock frame-budget tests read (src/perfScale.ts)
# NEXIN_TESTS: fast (CI) skips the heavy tests in src/sim-tests.txt, sims runs only them (src/simTests.ts)
# Time limit per test and hook: 15 s on the Mac, times the same factor on the Pis. Vitest 5 also fails a test that ran
# past the limit without ever waiting (2.x let it pass), and whole-surface checks take over 5 s on a Pi (2026-12-26).
limit=$(( 15000 * ${NEXIN_PERF_SCALE:-1} ))
docker run --rm -e NEXIN_PERF_SCALE="${NEXIN_PERF_SCALE:-1}" -e NEXIN_TESTS="${NEXIN_TESTS:-}" -v "$ROOT/$svc:/app" -v "$nm:/app/node_modules" -w /app node:26-alpine \
  sh -c "npm install --no-audit --no-fund --loglevel=error && npx tsc -b && npx vitest run --testTimeout=$limit --hookTimeout=$limit && $build"
