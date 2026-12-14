#!/usr/bin/env bash
# Every file a game's preload.json lists must answer the matchmaker origin with CORS, or the launcher's preloader
# logs a CORS error per file (feedback 2026-12-08, step 15 follow-up: holdem's /cards, /chips, /sfx were shadowed
# by an earlier regex location without the header). Runs each game's real nginx.conf in nginx:alpine against a
# fixture tree shaped like its build (one file per public/ entry, a bundle, the manifest) and checks the headers.
# Also checks cache headers: a missing /assets or art file must never get a long-lived Cache-Control.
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
  # this build's versions (arcade-frontend: vite writes them, the Dockerfile installs them; only these hashes serve)
  printf 'set $art_ver "0123abcdef45";\nset $sprite_ver "0123abcdef45";\n' > "$tmp/versions-$g.conf"
  cid="$(docker run -d --rm -P -v "$ROOT/$g/nginx.conf:/etc/nginx/conf.d/default.conf:ro" -v "$tmp/versions-$g.conf:/etc/nginx/nexin-versions.conf:ro" -v "$html:/usr/share/nginx/html:ro" nginx:alpine)"
  cids+=("$cid")
  port=""; for _ in $(seq 1 50); do port="$(docker port "$cid" 80/tcp 2>/dev/null | head -1 | sed 's/.*://')"; [[ -n "$port" ]] && curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.1; done
  for p in $paths; do
    hdrs="$(curl -s -D - -o /dev/null -H "Origin: $ORIGIN" "http://127.0.0.1:$port$p" | tr -d '\r')"
    check "$g $p: 200" "200" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
    check "$g $p: allows the matchmaker" "$ORIGIN" "$(grep -i '^access-control-allow-origin:' <<< "$hdrs" | sed 's/^[^:]*: //')"
  done
  # Cache headers (feedback 2026-12-08 step 11): a bundle that exists is kept a year; a missing one (mid-rollout)
  # must answer 404 with no-store, never the year header, or CloudFront and browsers keep the 404 for a year.
  cc() { grep -i '^cache-control:' <<< "$1" | sed 's/^[^:]*: //'; }
  hdrs="$(curl -s -D - -o /dev/null -H "Origin: $ORIGIN" "http://127.0.0.1:$port/assets/index-abc.js" | tr -d '\r')"
  check "$g existing /assets file: year cache" "public, max-age=31536000, immutable" "$(cc "$hdrs")"
  hdrs="$(curl -s -D - -o /dev/null -H "Origin: $ORIGIN" "http://127.0.0.1:$port/assets/missing-XYZ.js" | tr -d '\r')"
  check "$g missing /assets file: 404" "404" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
  check "$g missing /assets file: no-store" "no-store" "$(cc "$hdrs")"
  check "$g missing /assets file: still allows the matchmaker" "$ORIGIN" "$(grep -i '^access-control-allow-origin:' <<< "$hdrs" | sed 's/^[^:]*: //')"
  # unversioned art revalidates every time (live check 90d32450: an hour's cache served the old model after an
  # art.lock bump); sounds keep the hour
  if [[ -d "$ROOT/$g/public/art-textures" || $g == arcade-frontend || $g == tower-defense-frontend ]]; then
    mkdir -p "$html/art/characters"; echo model > "$html/art/characters/probe.glb"
    hdrs="$(curl -s -D - -o /dev/null -H "Origin: $ORIGIN" "http://127.0.0.1:$port/art/characters/probe.glb" | tr -d '\r')"
    check "$g /art/ file: 200" "200" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
    check "$g /art/ file: revalidated every time (no-cache)" "no-cache" "$(cc "$hdrs")"
    etag="$(grep -i '^etag:' <<< "$hdrs" | sed 's/^[^:]*: //')"
    check "$g /art/ file: unchanged -> 304 on If-None-Match" 304 \
      "$(curl -s -o /dev/null -w '%{http_code}' -H "If-None-Match: $etag" "http://127.0.0.1:$port/art/characters/probe.glb")"
    check "$g /art/ file: allows the matchmaker" "$ORIGIN" "$(grep -i '^access-control-allow-origin:' <<< "$hdrs" | sed 's/^[^:]*: //')"
  fi
  if [[ -d "$html/sfx" ]]; then
    check "$g /sfx/ file: hour cache (unchanged)" "public, max-age=3600" "$(cc "$(curl -s -D - -o /dev/null "http://127.0.0.1:$port/sfx/probe.bin" | tr -d '\r')")"
  fi
  hdrs="$(curl -s -D - -o /dev/null "http://127.0.0.1:$port/sfx/missing-XYZ.mp3" | tr -d '\r')"
  check "$g missing art file: 404" "404" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
  check "$g missing art file: not cached for an hour" "" "$(cc "$hdrs" | grep max-age)"
  if [[ $g == arcade-frontend ]]; then  # docs/tech/flintlock-flags.md C4: a missing /art/ file answers no-store
    hdrs="$(curl -s -D - -o /dev/null -H "Origin: $ORIGIN" "http://127.0.0.1:$port/art/characters/game/missing-XYZ.glb" | tr -d '\r')"
    check "$g missing /art/ file: 404" "404" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
    check "$g missing /art/ file: no-store" "no-store" "$(cc "$hdrs")"
    check "$g missing /art/ file: still allows the matchmaker" "$ORIGIN" "$(grep -i '^access-control-allow-origin:' <<< "$hdrs" | sed 's/^[^:]*: //')"
    # art-versioned URLs (src/artVersion.ts) serve the same file, with the art headers
    for d in art art-textures; do
      mkdir -p "$html/$d/sub"; echo "v-$d" > "$html/$d/sub/ver-probe.bin"
      body="$(curl -s -D "$tmp/h" -H "Origin: $ORIGIN" "http://127.0.0.1:$port/$d/_v/0123abcdef45/sub/ver-probe.bin")"
      hdrs="$(tr -d '\r' < "$tmp/h")"
      check "$g /$d/_v/<hash>/ file: 200" "200" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
      check "$g /$d/_v/<hash>/ file: same file" "v-$d" "$body"
      check "$g /$d/_v/<hash>/ file: year cache (the hash changes with the art)" "public, max-age=31536000, immutable" "$(cc "$hdrs")"
      check "$g /$d/_v/<hash>/ file: allows the matchmaker" "$ORIGIN" "$(grep -i '^access-control-allow-origin:' <<< "$hdrs" | sed 's/^[^:]*: //')"
      hdrs="$(curl -s -D - -o /dev/null "http://127.0.0.1:$port/$d/_v/0123abcdef45/sub/missing-XYZ.bin" | tr -d '\r')"
      check "$g missing /$d/_v/<hash>/ file: no-store" "no-store" "$(cc "$hdrs")"
      # CTO step-12 fix: only this build's hash serves; any other (old, made up) is 404 no-store, never a year's cache
      hdrs="$(curl -s -D - -o /dev/null -H "Origin: $ORIGIN" "http://127.0.0.1:$port/$d/_v/deadbeef0000/sub/ver-probe.bin" | tr -d '\r')"
      check "$g /$d/_v/<wrong hash>/ file: 404" "404" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
      check "$g /$d/_v/<wrong hash>/ file: no-store" "no-store" "$(cc "$hdrs")"
      check "$g /$d/_v/<wrong hash>/ file: still allows the matchmaker" "$ORIGIN" "$(grep -i '^access-control-allow-origin:' <<< "$hdrs" | sed 's/^[^:]*: //')"
    done
    # sprite atlas JSONs (src/spriteVersion.ts): this build's hash serves the file a year; any other is 404 no-store
    mkdir -p "$html/sprites/chonk-sticks"; echo '{"v":1}' > "$html/sprites/chonk-sticks/items.json"
    body="$(curl -s -D "$tmp/h" "http://127.0.0.1:$port/sprites/_v/0123abcdef45/chonk-sticks/items.json")"; hdrs="$(tr -d '\r' < "$tmp/h")"
    check "$g /sprites/_v/<hash>/items.json: 200, the file" '200 {"v":1}' "$(head -1 <<< "$hdrs" | awk '{print $2}') $body"
    check "$g /sprites/_v/<hash>/items.json: year cache" "public, max-age=31536000, immutable" "$(cc "$hdrs")"
    hdrs="$(curl -s -D - -o /dev/null "http://127.0.0.1:$port/sprites/_v/deadbeef0000/chonk-sticks/items.json" | tr -d '\r')"
    check "$g /sprites/_v/<wrong hash>/items.json: 404 no-store" "404 no-store" "$(head -1 <<< "$hdrs" | awk '{print $2}') $(cc "$hdrs")"
  fi
done
# matchmaker-frontend (feedback 2026-12-08 step 14): a missing /assets chunk must be 404 no-store, never the SPA
# fallback (200 + index.html, which CloudFront could cache as the chunk); app routes keep the SPA fallback.
if [[ "${MATCHMAKER:-1}" == 1 ]]; then
  g=matchmaker-frontend; html="$tmp/$g"; mkdir -p "$html/assets"
  echo '<html>spa</html>' > "$html/index.html"; echo 'x' > "$html/assets/index-abc.js"
  cid="$(docker run -d --rm -P -v "$ROOT/$g/nginx.conf:/etc/nginx/conf.d/default.conf:ro" -v "$html:/usr/share/nginx/html:ro" nginx:alpine)"
  cids+=("$cid")
  port=""; for _ in $(seq 1 50); do port="$(docker port "$cid" 80/tcp 2>/dev/null | head -1 | sed 's/.*://')"; [[ -n "$port" ]] && curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.1; done
  cc() { grep -i '^cache-control:' <<< "$1" | sed 's/^[^:]*: //'; }
  hdrs="$(curl -s -D - -o /dev/null "http://127.0.0.1:$port/assets/index-abc.js" | tr -d '\r')"
  check "$g existing /assets file: 200" "200" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
  check "$g existing /assets file: year cache" "public, max-age=31536000, immutable" "$(cc "$hdrs")"
  body="$(curl -s -D "$tmp/h" "http://127.0.0.1:$port/assets/missing-XYZ.js")"; hdrs="$(tr -d '\r' < "$tmp/h")"
  check "$g missing /assets file: 404" "404" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
  check "$g missing /assets file: no-store" "no-store" "$(cc "$hdrs")"
  check "$g missing /assets file: not index.html" "" "$(grep -o spa <<< "$body")"
  body="$(curl -s -D "$tmp/h" "http://127.0.0.1:$port/rooms/42")"; hdrs="$(tr -d '\r' < "$tmp/h")"
  check "$g app route: 200" "200" "$(head -1 <<< "$hdrs" | awk '{print $2}')"
  check "$g app route: SPA fallback" "spa" "$(grep -o spa <<< "$body")"
  check "$g app route: no cache header (unchanged)" "" "$(cc "$hdrs")"
  hdrs="$(curl -s -D - -o /dev/null "http://127.0.0.1:$port/index.html" | tr -d '\r')"
  check "$g index.html: no cache header (unchanged)" "" "$(cc "$hdrs")"
  # the Menagerie's private art revalidates every time (live check 90d32450); a missing model is a 404, not the SPA
  mkdir -p "$html/art/characters"; echo model > "$html/art/characters/probe.glb"
  body="$(curl -s -D "$tmp/h" "http://127.0.0.1:$port/art/characters/probe.glb")"; hdrs="$(tr -d '\r' < "$tmp/h")"
  check "$g /art/ file: 200, the file" "200 model" "$(head -1 <<< "$hdrs" | awk '{print $2}') $body"
  check "$g /art/ file: revalidated every time (no-cache)" "no-cache" "$(cc "$hdrs")"
  etag="$(grep -i '^etag:' <<< "$hdrs" | sed 's/^[^:]*: //')"
  check "$g /art/ file: unchanged -> 304 on If-None-Match" 304 \
    "$(curl -s -o /dev/null -w '%{http_code}' -H "If-None-Match: $etag" "http://127.0.0.1:$port/art/characters/probe.glb")"
  body="$(curl -s -D "$tmp/h" "http://127.0.0.1:$port/art/characters/missing-XYZ.glb")"; hdrs="$(tr -d '\r' < "$tmp/h")"
  check "$g missing /art/ file: 404 no-store, not index.html" "404 no-store " "$(head -1 <<< "$hdrs" | awk '{print $2}') $(cc "$hdrs") $(grep -o spa <<< "$body")"
fi
[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
