#!/usr/bin/env bash
# Runs a march-review Node tool in the arcade-frontend container (node 22 + the frontend's node_modules volume), queued.
# Usage: tools/march-review/run-node.sh <script.ts> [args...]
set -euo pipefail
FE="$(cd "$(dirname "$0")/../.." && pwd)"
ROOT="$(cd "$FE/.." && pwd)"
exec "$ROOT/scripts/queue.sh" run --name "march-review $1" -- docker run --rm -e ART_DIR -e STEP -e FULL -e TRAIL -v "$FE:/app" -v nexin-nm-arcade-frontend:/app/node_modules -w /app node:22-alpine \
  sh -c "npx vite-node $*"
