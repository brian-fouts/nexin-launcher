#!/usr/bin/env bash
# Bakes the Castle Squabble landmark sprites (bake.ts): one queued job (scripts/queue.sh) that starts the arcade-frontend
# dev server in Docker, runs save.py with the Mac's headless Chrome (muted), then stops the server. Then pack.py.
# Usage: tools/landmark-bake/bake.sh <out dir> [only ids]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; FE="$(cd "$HERE/../.." && pwd)"; ROOT="$(cd "$FE/.." && pwd)"
OUT="$1"; ONLY="${2:-}"
PY="${PY:-$HOME/nexin-art-work/motion-venv/bin/python}"
NAME="landmark-bake-dev-$$"
exec "$ROOT/scripts/queue.sh" run --name "landmark bake" -- bash -c "
  docker run -d --rm --name $NAME -p 5311:5173 -v '$FE:/app' -v nexin-nm-arcade-frontend:/app/node_modules -w /app node:22-alpine \
    sh -c 'npx vite --host 0.0.0.0 --port 5173' > /dev/null
  trap 'docker stop $NAME > /dev/null 2>&1 || true' EXIT
  for i in \$(seq 1 120); do curl -sf http://localhost:5311/tools/landmark-bake/index.html > /dev/null && break; sleep 1; done
  '$PY' '$HERE/save.py' http://localhost:5311 '$OUT' '$ONLY'
"
