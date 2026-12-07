#!/usr/bin/env bash
# The preload manifest module is copied into the older game frontends and shared/web (the gamekit games use that
# one): the copies must stay identical, and every game's vite build must write preload.json and serve it with CORS.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
. "$ROOT/scripts/games.sh"
GAMES="tower-defense-frontend holdem-frontend game-frontend"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
ref="$ROOT/tower-defense-frontend/src/preloadManifest.ts"
for g in $GAMES; do
  for f in preloadManifest.ts preloadManifest.test.ts; do
    cmp -s "$ROOT/tower-defense-frontend/src/$f" "$ROOT/$g/src/$f"; check "$g: $f is the shared copy" 0 $?
  done
  grep -q "preloadManifestPlugin()" "$ROOT/$g/vite.config.ts"; check "$g: vite writes preload.json" 0 $?
  grep -A3 "location = /preload.json" "$ROOT/$g/nginx.conf" | grep -q "Access-Control-Allow-Origin"; check "$g: preload.json readable by the matchmaker" 0 $?
  grep -c 'Access-Control-Allow-Origin "https://matchmaker.loki-console.com"' "$ROOT/$g/nginx.conf" | grep -qx 3; check "$g: preload.json, bundles and art allow the matchmaker" 0 $?
  grep -q '\*' <<< "$(grep Access-Control-Allow-Origin "$ROOT/$g/nginx.conf")"; check "$g: no wildcard origin (credentialed requests)" 1 $?
done
for f in preloadManifest.ts preloadManifest.test.ts; do
  cmp -s "$ROOT/tower-defense-frontend/src/$f" "$ROOT/shared/web/src/$f"; check "shared/web: $f is the shared copy" 0 $?
done
grep -q "manifest(files)" "$ROOT/shared/web/vite.game.ts"; check "shared/web: gameConfig writes preload.json" 0 $?
for s in $(gamekit_slugs); do
  g=$s-frontend
  grep -q "gameConfig(__dirname" "$ROOT/$g/vite.config.ts"; check "$g: vite writes preload.json (gameConfig)" 0 $?
  grep -A3 "location = /preload.json" "$ROOT/$g/nginx.conf" | grep -q "Access-Control-Allow-Origin"; check "$g: preload.json readable by the matchmaker" 0 $?
  grep -c 'Access-Control-Allow-Origin "https://matchmaker.loki-console.com"' "$ROOT/$g/nginx.conf" | grep -qx 3; check "$g: preload.json, bundles and art allow the matchmaker" 0 $?
  grep -q '\*' <<< "$(grep Access-Control-Allow-Origin "$ROOT/$g/nginx.conf")"; check "$g: no wildcard origin (credentialed requests)" 1 $?
done
[[ -f "$ref" ]]; check "reference copy exists" 0 $?
[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
