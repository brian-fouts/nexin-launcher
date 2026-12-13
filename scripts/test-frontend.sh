#!/usr/bin/env bash
# Typecheck, build and unit-test a frontend in Node 22 (the Mac's Node is too old for vitest).
# Usage: scripts/test-frontend.sh <game-frontend|matchmaker-frontend>
# node_modules live in a Docker volume per frontend, so the host's node_modules are never touched.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run --name "test-frontend $*" -- "$0" "$@"  # one Docker job at a time (scripts/queue.sh)
svc=${1:?frontend}
case "$svc" in  # owner rule: no share/invite in any game (spec §13 step 8, launcher-lobby.md G1)
  arcade-frontend|game-frontend|holdem-frontend|tower-defense-frontend)
    "$ROOT/scripts/tests/test_no_share_in_games.sh" --self-test "$svc" ;;
esac
docker run --rm -v "$ROOT/$svc:/app" -v "nexin-nm-$svc:/app/node_modules" -w /app node:22-alpine \
  sh -c 'npm install --no-audit --no-fund --loglevel=error && npx tsc -b && npx vitest run && npx vite build --outDir /tmp/dist > /dev/null && echo BUILD OK'
