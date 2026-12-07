#!/usr/bin/env bash
# The ice landscape (iceLand.ts with terrainLogic.ts + terrainPines.ts) and its CC0 textures are built for the
# matchmaker's Terrain page and copied into arcade-frontend for the ice games (each Docker build sees only its own
# folder): the copies must stay identical. Edit the matchmaker originals, then copy. Tower Defense's buildings go
# the other way: tower-defense-frontend is the original, matchmaker-frontend/src/stronghold/td the copy.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; fails=$((fails+1)); fi; }
for f in iceLand.ts terrainLogic.ts terrainPines.ts iceProps.ts iceRipples.ts; do
  cmp -s "$ROOT/matchmaker-frontend/src/pages/$f" "$ROOT/arcade-frontend/src/art/$f"; check "arcade-frontend/src/art/$f is the shared copy" 0 $?
done
diff -rq "$ROOT/matchmaker-frontend/public/art-textures/ice" "$ROOT/arcade-frontend/public/art-textures/ice" > /dev/null
check "arcade-frontend ice textures match" 0 $?
# Tower Defense's towers and castle, shown on the matchmaker's Stronghold page (copies under src/stronghold/td)
for f in game/geometry.ts game/protocol.ts game/summary.ts render/art.ts render/castle.ts render/effects.ts render/flame.ts render/models.ts render/splat.ts \
         render/particles.ts render/rat.ts render/themes.ts render/tiers.ts; do
  cmp -s "$ROOT/tower-defense-frontend/src/$f" "$ROOT/matchmaker-frontend/src/stronghold/td/$f"; check "matchmaker-frontend/src/stronghold/td/$f is the shared copy" 0 $?
done
diff -rq "$ROOT/tower-defense-frontend/public/models" "$ROOT/matchmaker-frontend/public/models" > /dev/null
check "matchmaker-frontend models (Kenney castle, trees) match Tower Defense's" 0 $?
# the centaur's made-in-code clips and the gait measure, shared by the Menagerie and Tower Defense's monsters
for f in centaurClips.ts menagerieGait.ts handWeapon.ts; do
  cmp -s "$ROOT/matchmaker-frontend/src/pages/$f" "$ROOT/tower-defense-frontend/src/art/$f"; check "tower-defense-frontend/src/art/$f is the shared copy" 0 $?
done
# the polar bear coat (build plugin), shared by the Menagerie and the arcade's ice monsters
for f in polarCoat.ts polarCoat.test.ts; do
  cmp -s "$ROOT/matchmaker-frontend/src/build/$f" "$ROOT/arcade-frontend/src/build/$f"; check "arcade-frontend/src/build/$f is the shared copy" 0 $?
done
# ... and its castle and monsters (Horde) in Castle Squabble (arcade-frontend/src/td)
for f in game/geometry.ts game/protocol.ts game/summary.ts render/art.ts render/castle.ts render/flame.ts render/particles.ts render/horde.ts art/centaurClips.ts art/menagerieGait.ts art/handWeapon.ts; do
  cmp -s "$ROOT/tower-defense-frontend/src/$f" "$ROOT/arcade-frontend/src/td/$f"; check "arcade-frontend/src/td/$f is the shared copy" 0 $?
done
diff -rq "$ROOT/tower-defense-frontend/public/models" "$ROOT/arcade-frontend/public/models" > /dev/null
check "arcade-frontend models match Tower Defense's" 0 $?
# the framerate badge every game shows (owner: "all games must show the framerate at all times")
for d in tower-defense-frontend game-frontend holdem-frontend; do for f in fpsMeter.ts fpsMeter.test.ts; do
  cmp -s "$ROOT/arcade-frontend/src/$f" "$ROOT/$d/src/$f"; check "$d/src/$f is the shared copy" 0 $?
done; done
[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
