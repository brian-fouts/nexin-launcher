#!/usr/bin/env bash
# Records the march-gait review (review.ts) for the given kinds: one queued job (scripts/queue.sh) that starts the
# arcade-frontend dev server in Docker, runs save.py with the Mac's headless Chrome (muted), then stops the server.
# Usage: tools/march-review/record.sh <out dir> [kinds, default all]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; FE="$(cd "$HERE/../.." && pwd)"; ROOT="$(cd "$FE/.." && pwd)"
OUT="$1"; KINDS="${2:-footman,raider,knight,archer,troll,bowman,wizard,wyrm,drake,catapult}"
PY="${PY:-$HOME/nexin-art-work/motion-venv/bin/python}"
NAME="march-review-dev-$$"
exec "$ROOT/scripts/queue.sh" run --name "march-review record" -- bash -c "
  docker run -d --rm --name $NAME -p 5310:5173 -v '$FE:/app' -v nexin-nm-arcade-frontend:/app/node_modules -w /app node:22-alpine \
    sh -c 'npx vite --host 0.0.0.0 --port 5173' > /dev/null
  trap 'docker stop $NAME > /dev/null 2>&1 || true' EXIT
  for i in \$(seq 1 120); do curl -sf http://localhost:5310/tools/march-review/index.html > /dev/null && break; sleep 1; done
  '$PY' '$HERE/save.py' http://localhost:5310 '$OUT' '$KINDS'
"
