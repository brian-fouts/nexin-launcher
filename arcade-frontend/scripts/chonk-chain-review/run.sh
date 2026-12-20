#!/usr/bin/env bash
# Step 14 art review: record a throw-and-drag on the server (record.py, native python), bundle page.ts with esbuild
# (Docker, through the queue) and capture it at 1280x720 every 1/15 s in the Mac's muted headless Chrome (run.mjs,
# under scripts/harness.sh), one folder per scenario (record.py SCEN). Usage: run.sh <out folder> [scenario...]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; FE="$(cd "$HERE/../.." && pwd)"; ROOT="$(cd "$FE/.." && pwd)"
DEST="$(mkdir -p "$1" && cd "$1" && pwd)"; shift
SCENS=("$@"); [[ ${#SCENS[@]} -gt 0 ]] || SCENS=(wall cut down left pair pair2x bleed)
PAGE="$(mktemp -d "${TMPDIR:-/tmp}/chain-review-page.XXXXXX")"
trap 'rm -rf "$PAGE"' EXIT
"$ROOT/scripts/queue.sh" run --name "chonk chain review bundle" -- docker run --rm -v "$FE:/app" -v nexin-nm-arcade-frontend:/app/node_modules \
  -v "$PAGE:/out" -w /app node:22-alpine npx esbuild scripts/chonk-chain-review/page.ts --bundle --format=iife --outfile=/out/page.js
for sc in "${SCENS[@]}"; do
  (cd "$ROOT/arcade-backend" && PYTHONPATH=. python3 "$HERE/record.py" "$sc" "$PAGE/frames.json")
  { printf '<!doctype html><meta charset="utf-8"><body><script>window.__frames='; cat "$PAGE/frames.json"; printf '</script><script src="page.js"></script>'; } > "$PAGE/$sc.html"
  node "$HERE/run.mjs" --page "file://$PAGE/$sc.html" --out "$DEST/$sc"
done
