#!/usr/bin/env bash
# Typecheck, build and unit-test a frontend in Node 22 (the Mac's Node is too old for vitest).
# Usage: scripts/test-frontend.sh <game-frontend|matchmaker-frontend|<slug>-frontend|shared/web>
# node_modules live in a Docker volume per frontend, so the host's node_modules are never touched.
# shared/ is mounted at /shared (next to /app), as in the Docker build, so the game frontends' `@shared/...` imports
# (../shared/web/src) resolve; `shared/web` tests the shared frontend code on its own (typecheck + tests, no build).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
svc=${1:?frontend}
vol="nexin-nm-${svc//\//-}"
if [[ "$svc" == shared/web ]]; then
  exec docker run --rm -v "$ROOT/shared/web:/app" -v "$vol:/app/node_modules" -w /app node:22-alpine \
    sh -c 'npm install --no-audit --no-fund --loglevel=error && npx tsc -p tsconfig.json && npx vitest run && echo SHARED OK'
fi
docker run --rm -v "$ROOT/$svc:/app" -v "$vol:/app/node_modules" -v "$ROOT/shared:/shared:ro" -w /app node:22-alpine \
  sh -c 'npm install --no-audit --no-fund --loglevel=error && npx tsc -b && npx vitest run && npx vite build --outDir /tmp/dist > /dev/null && echo BUILD OK'
