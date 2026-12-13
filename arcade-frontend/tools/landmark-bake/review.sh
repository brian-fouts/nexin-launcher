#!/usr/bin/env bash
# Review shots of the landmarks (review.py) from a queued arcade-frontend dev server in Docker. Usage: review.sh <out dir>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; FE="$(cd "$HERE/../.." && pwd)"; ROOT="$(cd "$FE/.." && pwd)"
OUT="$1"; PY="${PY:-$HOME/nexin-art-work/motion-venv/bin/python}"; NAME="landmark-review-dev-$$"
exec "$ROOT/scripts/queue.sh" run --name "landmark review shots" -- bash -c "
  docker run -d --rm --name $NAME -p 5311:5173 -v '$FE:/app' -v nexin-nm-arcade-frontend:/app/node_modules -w /app node:22-alpine \
    sh -c 'npx vite --host 0.0.0.0 --port 5173' > /dev/null
  trap 'docker stop $NAME > /dev/null 2>&1 || true' EXIT
  for i in \$(seq 1 120); do curl -sf http://localhost:5311/ > /dev/null && break; sleep 1; done
  '$PY' '$HERE/review.py' http://localhost:5311 '$OUT'
"
