#!/usr/bin/env bash
# CTO HL5 bench: bundle entry.ts with esbuild (Docker, through the queue) into a temp page, then measure chains + meat
# hooks at 1280x720 and 1920x1080, 4x CPU throttle, in the Mac's headless Chrome. Usage: run.sh [secs]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; FE="$(cd "$HERE/../.." && pwd)"; ROOT="$(cd "$FE/.." && pwd)"
OUT="$(mktemp -d /tmp/hook-bench-page.XXXXXX)"
"$ROOT/scripts/queue.sh" run --name "chonk hook bench bundle" -- docker run --rm -v "$FE:/app" -v nexin-nm-arcade-frontend:/app/node_modules \
  -v "$OUT:/out" -w /app node:22-alpine npx esbuild scripts/chonk-hook-bench/entry.ts --bundle --format=iife --outfile=/out/bench.js
printf '<!doctype html><meta charset="utf-8"><body><script src="bench.js"></script>' > "$OUT/index.html"
for size in "1280 720" "1920 1080"; do set -- $size; node "$HERE/run.mjs" --page "file://$OUT/index.html" --w "$1" --h "$2" --secs "${SECS:-5}"; done
rm -rf "$OUT"
