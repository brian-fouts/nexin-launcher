#!/usr/bin/env bash
# Simulation tests (owner 2026-12-19: "lets do the simulations before we merge"): whole matches, bot nights, balance
# and load runs, tagged "sim" (arcade-backend/arcade/tests/sim_tests.txt). CI never runs them: it can't tell which
# change could affect balance. The session that changed game logic or balance runs this before merging to main;
# art, sound, matchmaker and other changes skip it.
# It also runs the tests marked "slow" (pytest.ini leaves them out everywhere else, so one was red unseen, 2026-12-27).
# Frontends (owner 2026-12-20) have the same split: heavy sweeps and many-frame renders in <frontend>/src/sim-tests.txt.
# Usage: scripts/test-sims.sh [arcade-backend|holdem-backend] [pytest args...]   e.g. scripts/test-sims.sh arcade-backend -k fang
#        scripts/test-sims.sh arcade-frontend|matchmaker-frontend
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
svc=${1:-arcade-backend}; shift || true
case "$svc" in
  *-frontend) NEXIN_TESTS=sims NEXIN_TEST_NO_BUILD=1 exec "$ROOT/scripts/test-frontend.sh" "$svc" ;;
  *) exec "$ROOT/scripts/test-backend.sh" "$svc" -q -m "sim or slow" "$@" ;;
esac
