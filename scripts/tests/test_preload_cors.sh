#!/usr/bin/env bash
# Every file a game's preload.json lists must answer the matchmaker origin with CORS, or the launcher's preloader
# logs a CORS error per file (feedback 2026-12-08, step 15 follow-up: holdem's /cards, /chips, /sfx were shadowed
# by an earlier regex location without the header). Runs each game's real nginx.conf in nginx:alpine against a
# fixture tree shaped like its build (one file per public/ entry, a bundle, the manifest) and checks the headers.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
GAMES="${GAMES:-tower-defense-frontend arcade-frontend holdem-frontend game-frontend}"
ORIGIN="https://matchmaker.loki-console.com"
command -v docker >/dev/null && docker info >/dev/null 2>&1 || { echo "FAIL docker is needed for this test"; exit 1; }
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
tmp="$(mktemp -d)"; cids=()
cleanup() { for c in "${cids[@]:-}"; do [[ -n "$c" ]] && docker rm -f "$c" >/dev/null 2>&1; done; rm -rf "$tmp"; }
trap cleanup EXIT
for g in $GAMES; do
  html="$tmp/$g"; mkdir -p "$html/assets"
  echo '<html></html>' > "$html/index.html"; echo '{}' > "$html/preload.json"; echo 'x' > "$html/assets/index-abc.js"
  paths="/preload.json /assets/index-abc.js"
  if [[ -d "$ROOT/$g/public" ]]; then
    for e in "$ROOT/$g/public"/*; do
      n="$(basename "$e")"
      if [[ -d "$e" ]]; then mkdir -p "$html/$n"; echo x > "$html/$n/probe.bin"; paths="$paths /$n/probe.bin"
      else echo x > "$html/$n"; paths="$paths /$n"; fi
    done
  fi
  echo x > "$html/favicon.svg"; paths="$paths /favicon.svg"
  cid="$(docker run -d --rm -P -v "$ROOT/$g/nginx.conf:/etc/nginx/conf.d/default.conf:ro" -v "$html:/usr/share/nginx/html:ro" nginx:alpine)"
  cids+=("$cid")
  port=""; for _ in $(seq 1 50); do port="$(docker port "$cid" 80/tcp 2>/dev/null | head -1 | sed 's/.*://')"; [[ -n "$port" ]] && curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.1; done
  for p in $paths; do
    hdrs="$(curl -s -D - -o /dev/null -H "Origin: $ORIGIN" "http://127.0.0.1:$port$p" | tr -d '\r')"
    check "$g $p: 200" "200" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
    check "$g $p: allows the matchmaker" "$ORIGIN" "$(grep -i '^access-control-allow-origin:' <<< "$hdrs" | sed 's/^[^:]*: //')"
  done
done
[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
