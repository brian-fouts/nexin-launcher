#!/usr/bin/env bash
# The ice landscape (iceLand.ts with terrainLogic.ts + terrainPines.ts) and its CC0 textures are built for the
# matchmaker's Terrain page and copied into arcade-frontend for the ice games (each Docker build sees only its own
# folder): the copies must stay identical. Edit the matchmaker originals, then copy.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; fails=$((fails+1)); fi; }
for f in iceLand.ts terrainLogic.ts terrainPines.ts; do
  cmp -s "$ROOT/matchmaker-frontend/src/pages/$f" "$ROOT/arcade-frontend/src/art/$f"; check "arcade-frontend/src/art/$f is the shared copy" 0 $?
done
diff -rq "$ROOT/matchmaker-frontend/public/art-textures/ice" "$ROOT/arcade-frontend/public/art-textures/ice" > /dev/null
check "arcade-frontend ice textures match" 0 $?
[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
