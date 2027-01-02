#!/usr/bin/env bash
# The ice landscape (iceLand.ts with terrainLogic.ts + terrainPines.ts) and its CC0 textures are built for the
# matchmaker's Terrain page and copied into arcade-frontend for the ice games (each Docker build sees only its own
# folder): the copies must stay identical. Edit the matchmaker originals, then copy. Tower Defense's buildings go
# the other way: tower-defense-frontend is the original, matchmaker-frontend/src/stronghold/td the copy.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; fails=$((fails+1)); fi; }
for f in iceLand.ts terrainLogic.ts terrainPines.ts iceProps.ts iceRipples.ts sceneryBatch.ts longGuns.ts; do
  cmp -s "$ROOT/matchmaker-frontend/src/pages/$f" "$ROOT/arcade-frontend/src/art/$f"; check "arcade-frontend/src/art/$f is the shared copy" 0 $?
done
# Of Fire and Fang's terrain pieces (step 4a, the Terrain page) are the game's scene pieces (step 4b), copied the same way
for f in fangLogic.ts fangBurn.ts fangBodyShader.ts fangBodies.ts fangMaterials.ts fangTrees.ts fangCutaway.ts fangLand.ts fangBuildings.ts fangJoins.ts fangGhosts.ts fangBeasts.ts fangBeastClips.ts characterDye.ts fangDragMath.ts; do
  cmp -s "$ROOT/matchmaker-frontend/src/pages/$f" "$ROOT/arcade-frontend/src/art/$f"; check "arcade-frontend/src/art/$f is the shared copy" 0 $?
done
diff -rq "$ROOT/matchmaker-frontend/public/art-textures/fang" "$ROOT/arcade-frontend/public/art-textures/fang" > /dev/null
check "arcade-frontend fang textures match (CREDITS.txt included)" 0 $?
# ... and its bear, boar and wolf bakes (scripts/fang-beasts-bake.mjs writes both)
diff -rq "$ROOT/matchmaker-frontend/public/models/fang" "$ROOT/arcade-frontend/public/models/fang" > /dev/null
check "arcade-frontend fang creature bakes match" 0 $?
# ... and the client's map + sun samples are the server's (cto N2, the owner's moving sun 2026-12-17)
python3 "$ROOT/scripts/fang-map-export.py" --check > /dev/null; check "arcade-frontend fangMap.json + fangSunSamples.json + fangCrownSamples.json are current (scripts/fang-map-export.py)" 0 $?
# ... and no client file holds a town plan's layout (docs/tech TP-R1): a vampire's browser would
python3 "$ROOT/scripts/tests/test_fang_plans_private.py" --self-test > /dev/null && python3 "$ROOT/scripts/tests/test_fang_plans_private.py" > /dev/null
check "no frontend holds a Fang town plan (scripts/tests/test_fang_plans_private.py)" 0 $?
# ... and the torch light the page draws is the server's (LS-R4): the backend's own tests run without the frontend's folder
python3 "$ROOT/scripts/tests/test_fang_light_fixture.py" --self-test > /dev/null && python3 "$ROOT/scripts/tests/test_fang_light_fixture.py" > /dev/null
check "arcade-frontend fangLight.fixture.json is the server's light (scripts/tests/test_fang_light_fixture.py)" 0 $?
# the arcade's vampire and red deer are the Menagerie's files (same sha256 in both art.locks)
lock_sha() { grep -E "^#   [0-9a-f]{64}  $2\$" "$ROOT/$1/art.lock" | awk '{print $2}'; }
for f in characters/game/fang-hero.glb characters/game/fang-vampire.glb characters/game/red-deer.glb characters/game/red-deer-hind.glb \
         characters/game/fang-worker.glb characters/game/fang-worker-girl.glb characters/game/fang-soldier.glb; do
  a=$(lock_sha arcade-frontend "$f"); m=$(lock_sha matchmaker-frontend "$f")
  [[ -n "$a" && "$a" == "$m" ]]; check "arcade-frontend art.lock $f is the matchmaker's file" 0 $?
done
# the drag's travel speed and turn cap (feedback 2026-12-19 step 3, cto FB9): the client's constants are the server's
drag_py() { python3 - "$ROOT" <<'PY'
import re, sys
root = sys.argv[1]
py = open(f"{root}/arcade-backend/arcade/games/fang_vampire.py").read()
ts = open(f"{root}/matchmaker-frontend/src/pages/fangDragMath.ts").read()
def pyval(name):
    for line in py.splitlines():
        m = re.match(r"^([A-Z_][A-Z_0-9, ]*)=\s*([^#]+)", line)
        if m and name in [n.strip() for n in m.group(1).split(",")]:
            names = [n.strip() for n in m.group(1).split(",")]; vals = [v.strip() for v in m.group(2).split(",")]
            return float(vals[names.index(name)])
    return None
ok = all((v := pyval(n)) is not None and (t := re.search(rf"export const {n} = ([0-9.]+)", ts)) and float(t.group(1)) == v for n in ("DRAG_SPEED", "DRAG_TURN_DPS"))
sys.exit(0 if ok else 1)
PY
}
drag_py; check "fangDragMath.ts DRAG_SPEED / DRAG_TURN_DPS equal fang_vampire.py's" 0 $?
# the animation state graphs (plan "Animation state graphs", cto AG5): the Menagerie's original, the games' copy
cmp -s "$ROOT/matchmaker-frontend/src/pages/animGraph.ts" "$ROOT/arcade-frontend/src/art/animGraph.ts"; check "arcade-frontend/src/art/animGraph.ts is the shared copy" 0 $?
# Nexin Siege's soldier, base kit and shots (docs/art/nexin-siege.md step 1): the Menagerie's original, the game's copy
for f in siegeSoldier.ts siegeSoldierGraph.ts siegeSoldierMotion.ts siegeSoldierClips.json siegeKit.ts siegeKitFlag.ts siegeKitGeometry.ts siegeArtShots.ts siegeArtGuns.ts siegeArtBlasts.ts siegeKitBuilt.ts siegeArtCar.ts siegeKitShimmer.ts siegeArtScope.ts siegeStickMan.fixture.ts \
         siegeCreatureGraph.ts siegeCreatureMotion.ts siegeScuttler.ts siegeSlinger.ts siegeCreaturePack.ts siegeScuttlerClips.json siegeSlingerClips.json siegeLumps.ts siegeMoundjaw.ts siegeMoundjawClips.json siegeMounds.ts siegeTender.ts siegeTenderClips.json siegePlateback.ts siegePlatebackClips.json siegeDelver.ts siegeDelverClips.json siegePlateHits.ts siegeGrit.ts siegeKitNest.ts siegeLand.ts siegeLandParts.ts siegeLandWorks.ts \
         siegeKitEarth.ts siegeKitPlant.ts siegeEarth.ts siegeNestWorks.ts; do # the second line: Bug Hunt's creatures (steps A1, A5 to A9) and landmarks (A3), the third its ground, nests and generator (A2)
  cmp -s "$ROOT/matchmaker-frontend/src/pages/$f" "$ROOT/arcade-frontend/src/art/$f"; check "arcade-frontend/src/art/$f is the shared copy" 0 $?
done
# (the arcade leaves these out of /preload.json: arcade-frontend/src/art/siegeFiles.ts)
for d in art-textures/siege models/siege; do
  diff -rq "$ROOT/matchmaker-frontend/public/$d" "$ROOT/arcade-frontend/public/$d" > /dev/null; check "arcade-frontend/public/$d is the shared copy" 0 $?
done
# Of Fire and Fang's titles over the villagers: the Menagerie's choice and the game's labels
diff -rq "$ROOT/matchmaker-frontend/src/pages/fangPlans" "$ROOT/arcade-frontend/public/sprites/of-fire-and-fang-plans" > /dev/null
check "matchmaker-frontend/src/pages/fangPlans (plan pictures) is the arcade's" 0 $?
cmp -s "$ROOT/matchmaker-frontend/src/pages/fangTitles.ts" "$ROOT/arcade-frontend/src/art/fangTitles.ts"; check "arcade-frontend/src/art/fangTitles.ts is the shared copy" 0 $?
# the Effects-page arrow, stuck in Shroom World's ground (docs/art/shroom-world.md step 10)
cmp -s "$ROOT/matchmaker-frontend/src/pages/arrowProp.ts" "$ROOT/arcade-frontend/src/art/arrowProp.ts"; check "arcade-frontend/src/art/arrowProp.ts is the shared copy" 0 $?
diff -rq "$ROOT/matchmaker-frontend/public/art-textures/ice" "$ROOT/arcade-frontend/public/art-textures/ice" > /dev/null
check "arcade-frontend ice textures match" 0 $?
# Tower Defense's towers and castle, shown on the matchmaker's Stronghold page (copies under src/stronghold/td)
for f in game/geometry.ts game/protocol.ts game/summary.ts render/art.ts render/castle.ts render/effects.ts render/flame.ts render/models.ts render/splat.ts \
         render/particles.ts render/rat.ts render/themes.ts render/tiers.ts; do
  cmp -s "$ROOT/tower-defense-frontend/src/$f" "$ROOT/matchmaker-frontend/src/stronghold/td/$f"; check "matchmaker-frontend/src/stronghold/td/$f is the shared copy" 0 $?
done
# every Tower Defense model is in $1 unchanged ($1 may hold more Kit pieces, e.g. Castle Squabble's; LICENSE.md lists them)
td_models_in() { local f bad=0
  while IFS= read -r f; do cmp -s "$ROOT/tower-defense-frontend/public/models/$f" "$1/$f" || bad=1
  done < <(cd "$ROOT/tower-defense-frontend/public/models" && find . -type f ! -name LICENSE.md ! -name .DS_Store | sed 's#^\./##')
  return $bad; }
td_models_in "$ROOT/matchmaker-frontend/public/models"
check "matchmaker-frontend models (Kenney castle, trees) include Tower Defense's" 0 $?
# the Catapult Wagon in the Menagerie (owner 2026-12-10): Castle Squabble's code-animated wagon, copied from arcade-frontend
# and the shared shop building (merchant bazaar stall, docs/art/shop-stall.md), and the units' level looks (castleUnitTier.ts) and the march clips (marchClips.ts)
# Skimmer Skirmish's generated art (docs/art/skimmer-skirmish.md step 9): the Menagerie draws it with the game's own code
for f in px.ts ships.ts fx.ts power.ts powerDraw.ts platform.ts galaxy.ts atlas.ts jobs.ts worker.ts; do
  cmp -s "$ROOT/arcade-frontend/src/games/skimmerArt/$f" "$ROOT/matchmaker-frontend/src/skimmer/art/$f"; check "matchmaker-frontend/src/skimmer/art/$f is the shared copy" 0 $?
done
for f in catapultWagon.ts catapultWagonLogic.ts stoneShader.ts castleBuildingsLogic.ts castleKitGeometry.ts merchantStall.ts castleUnitTier.ts marchClips.ts; do
  cmp -s "$ROOT/arcade-frontend/src/games/$f" "$ROOT/matchmaker-frontend/src/castle/$f"; check "matchmaker-frontend/src/castle/$f is the shared copy" 0 $?
done
cmp -s "$ROOT/arcade-frontend/public/models/castle/siege-catapult.glb" "$ROOT/matchmaker-frontend/public/models/castle/siege-catapult.glb"
check "matchmaker-frontend siege-catapult.glb is the arcade's" 0 $?
# the Menagerie's Buildings group builds every Castle Squabble building from the arcade's kit pieces (same files)
bad=0; for f in "$ROOT"/arcade-frontend/public/models/castle/*.glb "$ROOT"/arcade-frontend/public/models/castle/Textures/colormap.png; do
  cmp -s "$f" "$ROOT/matchmaker-frontend/public/models/castle/${f#"$ROOT"/arcade-frontend/public/models/castle/}" || bad=1; done
check "matchmaker-frontend castle kit pieces are the arcade's" 0 $bad
# the centaur's made-in-code clips and the gait measure, shared by the Menagerie and Tower Defense's monsters
for f in centaurClips.ts menagerieGait.ts handWeapon.ts; do
  cmp -s "$ROOT/matchmaker-frontend/src/pages/$f" "$ROOT/tower-defense-frontend/src/art/$f"; check "tower-defense-frontend/src/art/$f is the shared copy" 0 $?
done
# the polar bear coat (build plugin), shared by the Menagerie and the arcade's ice monsters
for f in polarCoat.ts polarCoat.test.ts; do
  cmp -s "$ROOT/matchmaker-frontend/src/build/$f" "$ROOT/arcade-frontend/src/build/$f"; check "arcade-frontend/src/build/$f is the shared copy" 0 $?
done
# ... and its castle and monsters (Horde) in Castle Squabble (arcade-frontend/src/td)
for f in game/geometry.ts game/protocol.ts game/summary.ts render/art.ts render/castle.ts render/flame.ts render/particles.ts render/horde.ts render/airborne.ts art/centaurClips.ts art/menagerieGait.ts art/handWeapon.ts; do
  cmp -s "$ROOT/tower-defense-frontend/src/$f" "$ROOT/arcade-frontend/src/td/$f"; check "arcade-frontend/src/td/$f is the shared copy" 0 $?
done
td_models_in "$ROOT/arcade-frontend/public/models"
check "arcade-frontend models include Tower Defense's" 0 $?
# the framerate badge every game shows (owner: "all games must show the framerate at all times")
for d in tower-defense-frontend game-frontend holdem-frontend; do for f in fpsMeter.ts fpsMeter.test.ts; do
  cmp -s "$ROOT/arcade-frontend/src/$f" "$ROOT/$d/src/$f"; check "$d/src/$f is the shared copy" 0 $?
done; done
# Flintlock Flags' Gunner and blunderbuss are the matchmaker's files, byte for byte (art redo step 2, CTO S3): the
# arcade art image must list them with the same sha256 as matchmaker-frontend/art.lock
lock_sha() { grep -E "^#   [0-9a-f]{64}  $2\$" "$ROOT/$1/art.lock" | awk '{print $2}'; }
for f in characters/game/gunner.glb characters/guns/game/blunderbuss.glb; do
  a=$(lock_sha arcade-frontend "$f"); m=$(lock_sha matchmaker-frontend "$f")
  [[ -n "$a" && "$a" == "$m" ]]; check "arcade-frontend art.lock $f is the matchmaker's file" 0 $?
done
# ... and the arcade image carries the team-colour mask for the Gunner's game LOD
[[ -n "$(lock_sha arcade-frontend characters/game/gunner-team-mask.png)" ]]; check "arcade-frontend art.lock has characters/game/gunner-team-mask.png" 0 $?
# the Menagerie's role labels (gameRoles.json) match the games' unit tables (plan feedback-2026-12-08 item 19)
node "$ROOT/scripts/tests/test_game_roles.mjs" > /dev/null; check "matchmaker-frontend gameRoles.json matches the games' unit tables" 0 $?
# no gesture kicks (feedback ec8f6c14, CTO L2): navGuard.ts and its test are one module copied into every game frontend
for g in arcade-frontend game-frontend holdem-frontend; do
  for f in navGuard.ts navGuard.test.ts; do
    cmp -s "$ROOT/tower-defense-frontend/src/$f" "$ROOT/$g/src/$f"; check "$g/src/$f is the shared copy" 0 $?
  done
done
# ... and gestures.ts (Opera detection, the right button's defaults) is one module in all five frontends
for g in game-frontend holdem-frontend tower-defense-frontend matchmaker-frontend; do
  for f in gestures.ts gestures.test.ts; do
    cmp -s "$ROOT/arcade-frontend/src/$f" "$ROOT/$g/src/$f"; check "$g/src/$f is the shared copy" 0 $?
  done
done
[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
