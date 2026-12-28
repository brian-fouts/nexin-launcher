# Capture the Flag

**Renamed 2026-12-11** (owner: "rename this game to "capture the flag""): formerly Flintlock Flags. URL
`/capture-the-flag`; the code keeps its `flintlock*` file names, and the matchmaker App keeps its `FLINTLOCK_FLAGS_*`
credentials (catalog `env="FLINTLOCK_FLAGS"`), so `ensure_game_app` renames the same App in place.

**Art redo shipped 2026-12-11** (owner: "lets get the new art out the door and then do polish after"):
- Step 3: the plan-18 Gunner with clips, team dye through the mask, shield sheen, blunderbuss via the shared
  `src/art/longGuns.ts`. No placeholder Gunner and no rings under players. The HUD shows loading or an error until
  both the arena and the Gunner are in (20 s gate). Files: `flintlockGunner.ts`.
- Steps 5-6: Kenney flags and banners in the team dye, stone fire-pit braziers, Poly Haven barrel, keg and tar pot,
  plank mantlets, glass flasks for power-ups; tracers, iron balls, pooled particles, 60 scorch and 32 tar instanced
  decals. Files: `flintlockProps.ts`, `flintlockAssets.ts`.
- The arena is the level-art plan's (steps 3-4 below). Still to do there: Quarry rock pieces (step 5) and the
  surroundings (step 7).
- Polish later: musket, volley and mortar models (steps 7-10), shield flicker timing, a perf pass with `renderer.info`.

Two teams of Gunners with black-powder guns play capture the flag on arenas with real heights. It is the first arcade
game drawn in 3D: three.js renders into the game canvas, with the shared HUD on top.
The genre is the classic Warcraft III "Elimination Tournament" style of team CTF shooter. The research, design doc and
review page are in `~/Documents/elimination-tournament-research/` (design.md, Part 3 holds the v1 defaults). No WC3
assets are used: the names, arenas, guns, gadgets and art are original (plan 18).

Code:
- `arcade-backend/arcade/games/flintlock.py`: the rules, physics and bots.
- `flintlock_maps.py`: the two arenas.
- `arcade-frontend/src/games/flintlock*.ts`: the client, the three.js scene and the DOM-free logic.
- Tests: `arcade/tests/test_flintlock*.py` and `flintlockLogic.test.ts` (11).

## What makes it fun

- **Every shot is a real ball in the air.** Balls fly in 3D and hit the first thing in their way: a wall, a cliff
  edge, a mantlet, a powder keg, a barrel or a body. High ground matters because you shoot down over the edge while
  the cliff covers you. A mortar shell arcs over a mantlet, and a jump carries you off a ledge onto a flag runner: dropping off the high
  ground is fast, but climbing back means walking round to a ramp.
- **The bounty economy makes the hot player a piñata.** A kill pays (the victim's streak + 1) x 5 coins. The kill
  feed shows the streak in brackets, so everyone sees who is worth chasing. Coins buy gadgets at your base.
- **Four guns with distinct jobs, swapped only at base or while dead, ready to fire at once (owner 2026-12-14: no swap cooldown, so players can try each gun).** The long musket is a one-ball sniper
  (50 damage). The blunderbuss shreds at close range and knocks people back. The volley gun, the gun you start with
  (owner 2026-12-28), cranks out 15 balls but slows you to half speed. The mortar lobs shells over cover. Picking a gun is a commitment, not a menu reflex.
- **You score only with your own flag home** (owner 2026-12-28, 3e65ed4f; it overrules the old "anti-stall" rule). A
  dropped flag goes home on its own after 10 s, both carriers are visible to everyone, and bot carriers don't sit out a
  stand-off, so it still doesn't stall. Matches always play the whole clock (owner 1b5f4101: no 3-ahead ending), and a
  tie goes to sudden death.
- **Big blasts leave marks.** Kegs, bombs and barrels chain into each other and scorch the floor for the rest of the
  match, so the arena shows where the fights were.

## Rules (v1, the design doc's Part 3 defaults)

Friendly fire is off. Allies block your shots (the ball stops on them) but take no damage. Gadget and barrel blasts
hurt only enemies, except barrels, which hurt everyone.

The server runs at 30 Hz and sends views at 15 Hz. Each player gets their own view with fog: you see 760 units
around you. Others' line of sight stays blocked by walls and by height, though you can see 150 units up a cliff.
Teammates and flag carriers are always visible. Firing reveals you for 1 s.

| Thing | Value |
|---|---|
| Health | 100. Respawn after 6 s with a 5 s spawn grace (no damage, tar or knockback; shots pass through; ends on firing, a gadget, a flag or power-up touch, or going > 640 u from your flag; owner 2026-12-11) |
| Move | 250 u/s. Jump (Space): 230 u flat in 0.55 s, apex 48 u (< one level), 0.25 s cooldown from landing (owner 2026-12-28; a press up to 0.3 s before landing is kept and jumps as soon as it may); further off a drop (`reach(drop)`, about 291 u off one level, 335 off two). The only way down a cliff; never up one. Constant hopping averages 366 u/s |
| Hit body | From the feet to 72 u up, plus 4 u below the feet, or 12 u while in the air: a knee-high ball (32 u) passes under a constant hopper 20 % of the time, a mid-body shot never (`dodge_share`) |
| Coins | 50 at the start, +1 per 2.5 s, a kill pays (streak + 1) x 5 |
| Flags | Touch to take. A capture needs the enemy flag in your circle and your own flag home: nothing scores while yours is carried or dropped, and a carrier waiting in the circle scores the moment it returns. A dropped flag goes home after 10 s (or when touched by its team). A captured flag is back on its stand at once and counts as home, but can't be stolen for 10 s |
| End | Time limit (5-25 min, default 10): most captures wins, whatever the lead. A tie goes to sudden death (next capture wins, a draw after 5 min) |
| Teams | Red and Green, 6 seats each (up to 12). The lobby starts empty: players sit in any open seat or stand up; the host puts bots in specific seats; the host's Start plays exactly those seats (empty seats stay empty, anyone standing watches). Owner 2026-12-11 |

Guns (constants in `flintlock.py`). **Ammo is infinite** (owner 2026-12-11: "primary weapon must have infinite ammo"): only the reload limits a gun; `test_every_gun_has_infinite_ammo` guards it.

| Gun | Label | Shot | Damage | Reload | Best range |
|---|---|---|---|---|---|
| Volley gun (start) | Rapid fire: mid | 15 balls, one every 0.2 s, 2.5° spread, 1000 range; half speed while cranking | 11 each | 0.2 s + 2.0 s x balls fired / 15, at most 2 s | 250-450 |
| Long musket | Sniper: far | one fast ball, 3400 range | 50 | 2 s | past 450 |
| Blunderbuss | Shotgun: close | 8 pellets, 7° spread, 390 range, knockback | 12 each | 1.2 s | up to 250 |
| Mortar | Lobs over walls | a lobbed shell up to 650 away, blast radius 90 plus fragments out to 190 | 35 / 8 | 2 s | over walls and groups |

Seconds to kill with perfect aim (math only, `test_flintlock_gun_bands.py`; you see at most 680 u to the side):

| Distance | 150 | 250 | 390 | 450 | 500 | 600 | 680 |
|---|---|---|---|---|---|---|---|
| Blunderbuss | 1.2 | 1.2 | 2.4 | - | - | - | - |
| Volley | 1.8 | 1.8 | 1.8 | 2.0 | 2.2 | 2.7 | 4.9 |
| Musket | 2.0 | 2.0 | 2.0 | 2.0 | 2.0 | 2.0 | 2.0 |

Gadgets (bought in the Supplies popover, B, at your base or while dead; used with the key in the table, matched by
position so AZERTY works; holding a key uses one):

| Gadget | Key | Cost | Effect |
|---|---|---|---|
| Powder bomb | Q | 15 | thrown up to 620, blast radius 120 |
| Tar bomb | R | 10 | thrown up to 620: stuck for 1 s, then slowed for 2.5 s, radius 160 |
| Powder keg | G | 30 | placed at your feet: goes off after 10 s or when shot, big blast (200) |
| Mantlet | F | 10 | a wooden cover (140 HP) for 60 s, at most 2 each. Lobbed shells pass over it |
| Healing tonic | E | 15 | heals 50 over 7 s |

Map pieces:
- Power-ups are placed on the centre line and come back 45 s after pickup:
  - Ward: +50 health
  - Fury: double damage for 30 s
  - Haste: x1.4 speed for 20 s
- Powder barrels hurt everyone, chain with kegs and come back after 60 s.

Arenas (40 x 24 tiles, mirrored; levels 0/1/2 joined by ramps; walls block everything):
- **Quarry**: a sunken quarry floor, sniper nests over each flag, and a mesa in the middle.
- **Old Fort**: a walled keep on each side with ramparts above it, doorways and corridors. Close fights and kegs.

Bots cycle through three roles:
- Runner, with the blunderbuss: goes for the flag and carries it home.
- Hunter, with the volley gun: chases the nearest seen enemy, and always the enemy flag carrier.
- Defender, with the musket: holds its own flag room and chases a carrier.

A bot carrier whose own flag is dropped goes and touches it. When both flags are stolen it waits at its stand, shooting,
for at most 10 s, or not at all when no other living bot on its team can chase, then goes after the thief with the flag
still on its back. Only bots count as chasers; nothing is assumed or decided for people. While a flag is locked after a
capture, runners hold the middle.

Bots path over a cached BFS field per goal and buy gadgets. The lobby's **Bot skill** (`bot_skill`, default normal; a bad
value plays as normal) sets the rest (`BOT_SKILL`):

| | easy | normal | hard |
|---|---|---|---|
| Aim error (u; x (0.5 + distance / 760)) | 60 | 34 | 22 |
| First sight to first shot (s), counted again after losing sight | 0.7 | 0.3 | 0.15 |
| Share of the true lead (along the jump for a jumper) | 0.4 | 0.7 | 0.9 |
| Bomb chance per tick | 0.01 | 0.03 | 0.05 |
| Hops over 4 clear level tiles while carrying or chasing a carrier | no | yes | yes |

## Controls and screen

- WASD moves. The mouse aims at the ground under the cursor, and heights count: the ray stops on a raised tile.
- Hold the left button to fire. Space jumps (off a ledge, across a gap; never up a cliff).
- Gadgets (feedback d0cc4645): the bar has **5 fixed slots on Q E R F G** and shows only gadgets you own; copies
  stack in one slot (xN); a slot empties when its last copy is used. A buy goes to the gadget's saved slot if that is
  empty, else to the first empty one; a gadget's first slot becomes its saved slot without any drag [GD5]. Drag a slot
  tile onto another to swap them (the drag never fires, walks or aims); the layout is saved in localStorage
  (`flintlock.slots.v1`, gadget id -> slot). With all 5 slots full the Supplies grey out gadgets you don't hold, and
  the server refuses a 6th kind (`SLOTS = 5`; no coins taken, a fixed "full" event to the buyer only). Slots are
  client-only: the server sees only "use <gadget>". Letter keys count by position (`e.code`), so WASD and Q E R F G
  sit in the same place on AZERTY. Holding a key uses one gadget (no auto-repeat); Ctrl/Alt/Shift/Cmd combos use
  nothing; 1-0 do nothing. The bar's tiles are built once per arena, so the HUD never resizes.
- Two popovers, available at your base or while dead (server `can_shop`, sent as `me.shop`): **B = Supplies**
  (gadgets for coins) and **C = Armory** (pick your gun, free). The bar's Supplies and Armory tiles (lit when you can
  shop) and the "B: shop" sign over your base open them too. One at a time; Esc closes; neither ever opens by itself,
  and both close when you can no longer shop. No buy or gun hotkeys (6-0 and Z X C V do nothing).
- A swapped gun is ready at once, at your base or picked while dead (owner 2026-12-14: no swap cooldown).
- Shop reach (open work 2026-12-14 step 2, OW3): "at your base" for the two popovers means within the arena's
  `shop_r` = max(BASE_R, farthest spawn spot from your flag + 14·√2 spawn jitter + 24), computed once per arena
  (Quarry ~402, Old Fort ~465; both ≤ 0.3 x flag-to-flag). Why: Old Fort spawns sit ~420 u out, past BASE_R 320, so
  B did nothing right after some respawns. Only `can_shop` uses it; `in_base` (bots' kit-up, `me.base`), GRACE_R
  and the spawn shield keep BASE_R.
- In a popover a left (or right) click on an item buys it; the click stays in the popover (no shot, no walk).
- Top bar: coins, the score (Red : Green), the clock (or "sudden death"), your K/D and your streak.
- Scoreboard: K/D, captures and streak in brackets.
- Kill feed, top left: the killer, the gun and the victim, with the bounty paid as `[streak] +coins`. Flag events and
  the arena blurb show here too.
- Name plates show the streak and health, plus a blue bar for a ward.
- Players carrying a flag have it on their back, in the enemy team's colour.
- Explosions are fireballs that leave scorch marks (the newest 60 stay). Tar leaves a splat that fades.
- End-of-game board (the shared summary): Kills, Deaths, Captures, Returns, Best streak, Shots, Accuracy % and
  Favourite gun, per team.

## Look and placeholders

- The camera is high and steep, tilted slightly south, and follows you. Watchers see the whole arena.
- The floor is muted stone in three shades by level, with metal railings on cliff edges and white chevrons on ramps.
  Walls are drawn 110 tall instead of the server's 256, so the tilted camera can see past them.
- Each flag room has a glowing circle in its team's colour.
- **Gunners are placeholders** (a capsule body, a hood and cape in the team colour, and a box gun). The plan-18
  Gunner and its gun are already wired up. The scene loads `/art/characters/game/gunner.glb` and
  `/art/characters/guns/game/blunderbuss.glb`, with the clips idle/aim/run/attack/roll/die, the gun in the right hand,
  and the placeholders swapped out once loaded. But that art is only in the matchmaker-frontend art image, not the
  arcade-frontend one, so the arcade falls back to the placeholders today.
- Sounds come from the existing arcade set: a different boom per gun, groans, a flag snap for a taken flag, a cheer for a
  capture, and chips for a purchase.

## Local play-through (2026-12-11)

The harness:
- the worktree's arcade-backend in the arcade-backend image
- a stub matchmaker that accepts any ticket
- nginx serving a fresh vite build
- Playwright Chromium with SwiftShader at 1400x820

One human player (who mostly idled) played against 5 bots:
- **Quarry, 10 min**: the first flag was taken at 0:15 and it was 1:1 by 8:36. The kill feed showed bounties
  ("Biscuit (bot) Volley gun Noodle (bot) [2] +15"). Shop and armory keys worked at base.
- **Old Fort, 5 min**: the mercy rule ended it at 1:28 left, Green winning 6-3. The stats board was complete: the
  top runner had 6 captures, a volley gunner fired 163 shots at 28%, and the musket defender hit 50%.
- No console errors in either run. SwiftShader software rendering gave 2-28 FPS, so a GPU frame-rate check is still
  owed.
- One bug was found and fixed (2026-12-11): the level-0 floor was 4 units proud, burying base circles and scorch marks
  on the lowest floor.

Screenshots are in `~/Documents/elimination-tournament-research/screenshots/`.

## Art redo: the real Gunner, no temp graphics (planned 2026-12-11)

Owner feedback (verbatim, 2026-12-11):
1. "i told you i set up the gunner model for you and you didnt use it"
2. "also you used dev graphics. that's not allowed"

**Type:** feedback on an existing game (art). Owner answers: none needed. The game is live, so the arcade rule (no
blocking questions until play-testable on production) no longer applies, but every gap below has a sensible default.

**Diagnosis.** The scene loads `/art/characters/game/gunner.glb` + `/art/characters/guns/game/blunderbuss.glb`, but
those files are only in matchmaker-frontend's art image (`matchmaker.loki-console.com/art/...` is 200,
`arcade.loki-console.com/art/...` is 404), so every player sees the capsule + cone + box placeholder. The
rest of `flintlockScene.ts` is temp graphics too, which breaks docs/art/README.md rules 11 (no placeholder
characters) and 16 (every game gets real art, no temp graphics), plus the "Buildings and ground" rules (no
circles, fills or plinths on the ground):
- instanced boxes with canvas grid and chevron textures for floors, walls and ramps
- box railings on cliff edges
- cylinder barrels and kegs, box mantlets
- icosahedron power-ups
- plane-on-a-pole flags
- a glowing team ring and disc under each flag room, and a team ring under every player
- radial-gradient sprites for scorch marks, tar splats and muzzle flashes
- a sphere fireball for blasts

**Goal.** Every Flintlock Flags player is the owner-approved Gunner (Arissa body, Luka92 blunderbuss, nine clips),
held and animated the way the Menagerie does it. Every other thing drawn in the arena comes from the art package or
from shared, already approved art code: no code-built primitive stand-ins and no fallback shapes, not even when the
art fails to load. Gameplay, server rules, HUD, sounds and the existing tests (backend 400, frontend 337) stay as they
are. Collision stays exactly as it is: the drawn ground keeps `tileBox` tops and `WALL_DRAW`, so aiming
(`rayGround`) and fog are unchanged.

**Defaults the plan takes (instead of questions):**
- **Arena look, one default per arena:**
  - **Old Fort** uses the castle style (docs/art/README.md "Asset sources", Kenney exception), as Castle Squabble
    does:
    - floors: grey cobblestone paving (Poly Haven `cobblestone_floor_08`, already in arcade-frontend)
    - walls and the keep: Kenney Castle Kit wall pieces with `stoneShader`
    - ramps: `stairs-stone` steps
    - cliff edges: low stone parapets (`wall-half` / battlement pieces)
  - **Quarry** is not cobbled:
    - floors: a CC0 photo-scanned quarry rock or gravel texture
    - cliffs and the mesa: CC0 photo-scanned rock faces
    - `rocks-large` / `rocks-small` as scatter on unwalkable edges only
    - ramps: cut rock steps or a gravel slope, per the brief
  - **Both arenas:**
    - the three levels are told apart at a glance (by value and material, set in the brief)
    - ramps read as passable without chevrons
  - **Lighting and surroundings:** no `#14171a` void. The brief sets the time of day and the light rig, and what lies
    beyond the arena edge (terrain or a rock skirt).
- **What "no primitives" forbids:** primitive shapes built in scene code (boxes, cylinders, planes, rings and the like)
  that stand in for things. A prop modelled offline that passed the gate and ships in the art image is allowed.
- **Team identity without ground circles:** the team colour goes on the cloth the camera sees, using a mask texture in
  the art image; the brief sets the coverage.
  - Aim: the hood and outer cloak in muted dyed cloth. Trim alone is unreadable at about 25 px, and the Gunner's trim
    is already oxblood.
  - Red and Green also differ in lightness, so colour-blind players can tell them apart.
  - `gunner.glb` stays byte-identical to the matchmaker's file. Name plates (HUD) already show the team.
- **Flag rooms:** a team flag on a stone flag stand (Kenney `flag` / `flag-banner-long`, team colour on the cloth), plus
  team banners on the room's walls or poles at its edge. No ring and no disc. The capture radius stays a server number.
  The art-director decides how the room reads.
- **Shield** (5 s spawn grace): a pale rim sheen on the Gunner's own material plus a bright ground ring with a
  countdown arc (step 5 of the 2026-12-11 owner feedback); "Protected n" on the banner.
- **Props** (CC0 only, credited):
  - powder barrel (red-painted), powder keg (smaller, its fuse glows while lit), mantlet (a wooden pavise)
  - power-ups as potion bottles or rune stones: Ward, Fury and Haste keep the `POWER_LOOK` colours
  - a carried flag on the back is the same flag model, scaled down
- **Effects** come from approved shared code:
  - each shot: the Effects page's "Blunderbuss shot" (flash, smoke, no light) at the muzzle anchor
  - blasts: Tower Defense's explosion (flash, fireball, debris, smoke)
  - scorch and tar marks: a CC0 photo-scanned or atlas decal per the brief
  - shots in flight: balls stay spheres (a ball really is a sphere). The brief picks either unlit tracer balls
    (`#fff2c0`) or dark lead with a short visible smoke trail. The mortar shell is a black iron ball with a fuse spark.
  - thrown powder bombs and tar bombs in flight get real models, sharing `lobMesh` with the shell (step 6)
- **The other three guns** (long musket, volley gun, mortar) get their own models (README backlog 19). Until each one
  ships, the Gunner holds the blunderbuss: real art, not a shape.
- **Loading:** the match view waits for the Gunner and the arena art, with a loading line in the shared HUD. If loading
  fails, the HUD shows an error and the scene draws no characters. Placeholders never appear. Local dev without the
  art image shows the same error.

**CTO review round 1 (2026-12-11, CHANGES):** the requirements are in [docs/tech/flintlock-flags.md](../tech/flintlock-flags.md)
(ee68d88) and are folded in below by item id. The definitions live there, not here. Every step from 3 to 6 records a
`renderer.info` count in its commit message: calls, triangles, geometries and textures, on Old Fort with 12 Gunners.
A count over the brief's budget fails that step's review [B1].

### Steps
1. **Brief** (art-director). Write `docs/art/flintlock-flags.md` covering:
   - a table with one row per temp graphic above: what replaces it, its source (URL, author, license) or the shared
     art code it reuses, and its triangle and draw-call budget
   - the arena look for Quarry and Old Fort, at the game camera
   - the team-colour mask: its coverage and the lightness difference between Red and Green
   - per arena: the floor, cliffs, ramps, the light rig and time of day, and the surroundings beyond the edge
   - the balls (tracer or lead with smoke) and the bombs in flight
   - how flag rooms read without circles
   - the shield sheen
   - effects and decals
   - perf: 12 Gunners plus arena at >= 30 FPS
   It also names what counts as a fail in review (any ring or disc on the ground, any primitive standing in for a
   thing, a halo, a plinth). Services: none.
2. **Gunner and blunderbuss in the arcade art image** (artist).
   - Copy the matchmaker image's `characters/game/gunner.glb` (sha256 47272672...) and
     `characters/guns/game/blunderbuss.glb` (922bf515...) into `art-work/stage-arcade`, byte-identical.
     Copy the full `characters/guns/blunderbuss.glb` too if the gate requires it.
   - Add the team-colour mask (`characters/game/gunner-team-mask.png`, <= 256 px, UVs of the game LOD).
   - Run `scripts/art-image.sh arcade-frontend art-work/stage-arcade` and commit `arcade-frontend/art.lock`.
   - Credits: Arissa and Luka92 are already on /credits; add "Flintlock Flags" to their "used in".
   - Art-director review before `deploy.sh`: renders of a Red and a Green Gunner at the game camera (about 25 px) and
     close up.
   - Tests: `scripts/tests/test_shared_art.sh` asserts that the arcade lock's sha for both gun/Gunner paths equals
     the matchmaker lock's.
   - Deploy: `scripts/deploy.sh arcade-frontend`. Check that `arcade.loki-console.com/art/characters/game/gunner.glb`
     is 200.
   - Also check that `/art/` is served with a long `Cache-Control`, and that the first-visit art download for one
     match is < 10 MB [C4].
   - Record the art image size. Growth over steps 2-10 is capped at +15 MB for arcade and +4 MB for matchmaker [S4].
     Steps 4-10 record the new size too.
3. **Gunner in play, no fallback** (game-dev, then an art-director review in motion).
   - Hold and animate the gun the Menagerie's way: `matchmaker-frontend/src/pages/longGuns.ts` becomes a shared copy
     at `arcade-frontend/src/art/longGuns.ts` (two-hand hold, `muzzle` anchor, the death drop), replacing `attachGun`.
   - Delete `placeholderGunner`, `bob`, the tilt-over death and the per-player ring.
   - Team tint from the mask and the shield rim sheen: four shared Gunner materials (two teams, each with and without
     the shield). A player's mesh swaps between them; materials are never cloned per player [R4].
   - Units [C6]: longGuns.ts works in metres and the arena in world units. The shared copy stays byte-identical, and
     the conversion lives only in the Flintlock wrapper.
   - The loading gate and the error from Defaults, with a 20 s timeout. The HUD error shows no URL, status or stack;
     those go to `console.error` [C3].
   - Plays `hit` on damage and `die` on death.
   - Change the HUD hint "the glowing circle" to the new flag-room wording.
   - Tests:
     - test_shared_art.sh compares the longGuns.ts copy with the original
     - clip choice moves into `flintlockLogic.ts` (roll > attack > run > aim, plus hit and die), with vitest cases
     - a vitest that scans `flintlockScene.ts` and fails on `CapsuleGeometry|ConeGeometry|IcosahedronGeometry|RingGeometry|CircleGeometry|placeholder`
       (the scan grows with steps 4-6)
     - the load gate: success, failure and timeout cases [C3]
     - a vitest that the muzzle is 40-60 units above the ground in the aim pose [C6]
     - a vitest that enters and leaves the match view 3 times and checks that `renderer.info.memory` returns to its
       first value [A4]
   - Review in motion, in the game. First a frame strip or GIF at the game camera from the local build, then live.
     It covers run, aim, fire, roll, hit and die, and checks:
     - the run stride matches 250 u/s, half speed while cranking, and Haste x1.4
     - no foot sliding
     - the dropped gun settles flat
   - Deploy: arcade-frontend.
4. **Arena ground, walls, ramps, cliffs, light and surroundings** (art-director brief from step 1, then artist, then
   art-director review).
   - Replace the grid and chevron boxes and the railings with each arena's own look (see Defaults):
     - Old Fort: cobblestone, kit walls with `stoneShader`, `stairs-stone` ramps, parapets
     - Quarry: rock and gravel floors, rock cliffs and mesa, rock ramps
   - Add the light rig and the surroundings beyond the arena edge (no void).
   - The levels and ramps must read at a glance.
   - Credits: the ground and rock textures and the Kenney kit pieces.
   - Drawn tops stay at `tileBox` heights. Instanced or merged per piece kind (draw calls within the brief's budget).
   - Tests:
     - a pure layout function in `flintlockLogic.ts` (or a new `flintlockArena.ts`) that maps each tile and edge to a
       kit piece and a transform, with vitest cases for both arenas, including that tops equal `Heights.ground`
     - the scan forbids `BoxGeometry` and canvas grid/ramp textures
     - parapets are <= 20 units tall and stay inside their own tile, and nothing overhangs a walkable tile by more
       than 4 units [C1]
     - a diff check that `rayGround` and the fog code are unchanged against 8915094 [C2]
   - Deploy: arcade-frontend.
5. **Flags, flag rooms and props** (art-director, then artist, then art-director review).
   - Kenney flags on stands with team cloth; room banners; no ring or disc.
   - CC0 barrel, keg (lit fuse), mantlet (pavise, scaled to the server rectangle) and power-up models; the carried flag.
   - Tests:
     - pool sizes and placement transforms in logic tests
     - the scan forbids `CylinderGeometry` and `PlaneGeometry` flags
     - credits entries
   - Deploy: arcade-frontend.
6. **Effects and marks** (art-director, then artist, then art-director review).
   - The Effects-page blunderbuss shot at the muzzle anchor on every `shot` event, sized per gun.
   - TD's explosion for blasts, as a shared copy.
   - Scorch decals from the brief's source, keeping the newest 60; tar splats fade.
   - Remove `radialTex` and the sphere fireball.
   - Balls per the brief. Powder and tar bombs in flight get models and share `lobMesh` with the shell.
   - Credits: the decal sources.
   - Fix the allocations and leaks [A1-A3]:
     - `flash()`, `boom()`, `decal()` and `splat()` stop creating a mesh, material, sprite or canvas texture per shot,
       blast or mark; all of them use pools
     - scorch marks go into one 60-slot `InstancedMesh`, tar into one 32-slot `InstancedMesh`
     - `follow()` and `shots()` stop allocating per frame
   - Tests:
     - test_shared_art.sh compares the shared copies
     - the scan forbids `createRadialGradient` and `SphereGeometry` except for balls and shells
     - pool caps, plus an allocation test modelled on `matchmaker-frontend/src/pages/longGuns.alloc.test.ts`: firing,
       blasts, marks and frames allocate nothing in steady state, and the geometry and texture counts stay flat
       [A1-A3]
   - Deploy: arcade-frontend.
   **Review images for steps 4-6.** Before deploy: game-camera screenshots of both arenas plus one close-up, from the
   local build. After deploy: the verifier's live screenshots.
7. **Long musket model** (art-director brief, then artist, then art-director review).
   - Source pick, then build (black-powder rules, four anchors, gate G1-G4).
   - Ship it to both art images and add it to the Menagerie `GUNS` registry.
   - Tests: art-check fixtures and `longGuns.test.ts`.
   - Deploy: matchmaker-frontend and arcade-frontend.
8. **The gun in the hand follows the player's gun** (game-dev). The view's `gun` picks the registry model, swapped on
   change, with the blunderbuss for guns that have no model yet. Tests: a vitest for the choice function. Deploy:
   arcade-frontend.
9. **Volley gun model** (art-director, then artist, then art-director review). As step 7, with the gate's 4,000-tri
   volley limit. Deploy: matchmaker-frontend and arcade-frontend.
10. **Mortar model** (art-director, then artist, then art-director review). As step 7 (`lob` fire kind). Deploy:
    matchmaker-frontend and arcade-frontend.
11. **Perf and docs** (cto sets the budget, verifier measures).
    - Live GPU check: 12 players (bots), both arenas, >= 30 FPS. Record it in this doc.
    - Rewrite "Look and placeholders" as "Look" with credits.

**Done means** (verifier, live at https://arcade.loki-console.com/flintlock-flags, both arenas, a 6+ bot match):
- `/art/characters/game/gunner.glb` and the blunderbuss return 200.
- Every player is the animated Gunner, team colour on the cloth the camera sees, gun in both hands, the right clip for run, aim, fire,
  roll, hit and die.
- The arena, flags, props and effects match the brief.
- A frame inspection shows no primitive stand-ins: no capsule, cone, box floors, icosahedrons or plane flags.
- No ring, disc or circle on the ground anywhere.
- Red and Green are told apart at the game camera, in greyscale too.
- Scale:
  - a Gunner is about 2/3 the height of a drawn wall
  - a barrel is waist high
  - a flag stand is taller than a Gunner
- A flag carrier is recognisable from the camera.
- A flag room reads as a goal without any ring.
- Nothing outside the arena is empty void.
- The levels and ramps can be told apart.
- In motion: the run stride matches the speed (including half speed while cranking and Haste), no foot sliding, and
  the dropped gun settles flat.
- After steps 7-10, each gun shows its own model.
- No console errors. >= 30 FPS on a GPU.
- All tests pass.

## Level art: real arenas, no dev textures (planned 2026-12-11)

Owner feedback (verbatim, 2026-12-11): "the level art needs to get better. its just dev textures"

**Type:** feedback on an existing game (art). Owner answers: none needed; the art brief
([docs/art/flintlock-flags.md](../art/flintlock-flags.md), rows 4-10, "Arena look", "Light and surroundings",
"Flag rooms") already sets every look, source and budget.

**Goal.** Both arenas (Quarry, the default, and Old Fort) are drawn with real CC0 level art in the black-powder
fantasy style: textured floors per level, cliff faces, stairs for ramps, kit or rock walls, parapets or rock lips,
flag rooms with flag, banners and braziers, and terrain beyond the edge. Nothing from `gridTex`, `rampTex`, box
railings, flat wall boxes, the `#14171a` void or the base ring/disc stays. This section **replaces step 4 and the
flag-room part of step 5** of "Art redo" above, cut into smaller steps so the owner sees progress after each deploy.

**Fixed for every step:**
- Gameplay, collision and aim unchanged: drawn tops equal `tileBox`/`Heights.ground` (C1), walls draw at
  `WALL_DRAW` 110, `rayGround` and fog untouched; parapets ≤ 20 tall inside their tile (C2).
- Tech requirements: [docs/tech/flintlock-flags.md "Level art pass"](../tech/flintlock-flags.md) L1-L8, H1, B3
  (cto review 2026-12-11, 3451853), folded in below by id.
- HUD/viewport fixed [H1]: no step edits `hud.css`, `commandBar*.ts` or the HUD layout; no new HUD controls. Loading
  and errors use the existing HUD status line. Only the base hint text changes (step 6).
- Frame budget (laptops): arena ≤ 24 draw calls [L1] and ≤ 150k triangles [L2], counted by a pure vitest from
  `arenaLayout()`; ≤ 3 texture sets per arena at 1024 px shared by its levels, diffuse + normal (roughness a
  constant or one packed ORM), skirt diffuse-only ≤ 512 px, arena GPU texture memory ≤ 40 MB, JPG (no KTX2), only
  the selected arena's textures fetched [L3]; no runtime lights, shadows off [L5]; static meshes built once,
  `matrixAutoUpdate = false`, no per-frame work but flag sway [L6].
- Benchmarks [B3]: after steps 3, 4, 5, 6 and 7, one `renderer.info` read (calls, triangles, geometries, textures)
  on both arenas with 12 Gunners, plus the L1/L2 vitest numbers, in the commit message.
- Arena code moves out of `flintlockScene.ts` into `flintlockArena.ts` (pure layout) and `flintlockArenaView.ts`
  (three.js build), so it doesn't collide with the Gunner work (Art redo step 3) in the scene file.
- No fallback shapes: until the arena art has loaded the HUD shows the loading line; on failure the HUD error
  (joins the C3 load gate when step 3 lands).
- Art: CC0 only (Poly Haven, ambientCG, Kenney), each source on /credits (`matchmaker-frontend/src/pages/creditsData.ts`)
  with "Flintlock Flags" in "used in". Textures and artist pieces ship in the arcade art image
  (`scripts/art-image.sh arcade-frontend art-work/stage-arcade`, commit `arcade-frontend/art.lock`); record
  image growth (S4).
- Each art step: art-director review on local game-camera screenshots (each flag room, mid-map, a cliff and ramp,
  the watcher view of the edge, one close-up per new piece) before deploy, then live. Deploy after every step via
  `scripts/deploy.sh`.

**Art-director review (2026-12-11, CHANGES), folded in:** brazier and cliff textures come from the arena's own
sets (no 4th set); Old Fort cliffs use a photo dressed-stone set; texture scales are fixed per set; step 6 brings the
pooled fire; merlons keep their proportions; Red and Green are checked on every level; step 6 gets a motion review;
the Quarry shelf has a rock face; temporary stand-ins are listed per step.

### Steps
1. **Level-art brief check** (art-director). Add a "Level art pass" note to `docs/art/flintlock-flags.md`:
   - Texture sets within L3 (≤ 3 per arena at 1024, diffuse + normal, roughness constant or packed ORM; skirt
     diffuse-only ≤ 512). **Old Fort:** cobbles (`cobblestone_floor_08`; the repo has only the diffuse, step 2
     downloads its normal), a CC0 photo dressed-stone set (Poly Haven ashlar or castle wall) for cliffs **and
     braziers**, skirt `forest_ground_04`; kit walls stay stoneShader. **Quarry:** `rocky_gravel`, `quarry_wall`
     (cliffs, rock pieces, braziers, the shelf face), skirt `rocky_terrain`. No `stone_fire_pit` textures: the
     brazier mesh is retextured with the arena's stone set.
   - World units per texture repeat for every set (cobbles 56 today; gravel, quarry_wall, cliff stone, skirt), and
     the cliff-face UV rule (world-space, no stretch).
   - Per-level target values (Old Fort 0.42/0.51/0.60, Quarry 0.40/0.50/0.60: the brief's table, each team colour ≥ 0.10 grey from every floor), the light rig, Old Fort roads in the
     cobble or skirt diffuse (no new set), and the review shot list. Services: none.
2. **Arena textures in the art image** (artist). Download the 1k CC0 sets from step 1 as JPG into
   `stage-arcade/textures/flintlock/<arena>/` (cobbles normal included), grade them to the brief's values, add
   credits. Record in the commit: per-arena download (≤ 4 MB with pieces, L4), computed GPU MB (≤ 40, L3), image
   growth (S4). Tests: `creditsData.test.ts` entries; art-check passes on the new lock; a test that each arena's
   manifest lists ≤ 3 sets plus the skirt. Deploy: arcade-frontend, matchmaker-frontend (credits).
3. **Layout + floors, cliff faces, light and sky** (game-dev, art-director review). Pure `arenaLayout(static)` in
   `flintlockArena.ts` maps every tile and cliff edge to a piece kind and transform; `flintlockArenaView.ts` draws
   floors (one merged mesh per level, textured, shade per level at the step 1 repeat scale) and cliff faces (Old Fort
   dressed stone / Quarry `quarry_wall`, world-space UVs, jitter ≤ 4 never over a walkable top), the brief's
   sun/hemisphere (still exactly 2 lights), sky = fog colour. Only the selected arena's textures load; all are
   uploaded (`renderer.initTexture`) and every arena material compiled at the load gate [L4]. Pixel ratio capped at
   min(DPR, 1.5), CSS size unchanged [L7].
   **Temporary until step 4 (Old Fort) / step 5 (Quarry):** box walls and box ramps (now in the arena's stone/rock
   material) and the metal edge railings; reviews don't fail them. Tests (vitest):
   - tops equal `Heights.ground` ±0.5 on both arenas; cliff faces only where `hs.cliff`; jitter bound
   - UV scale: world units per repeat match the step 1 table on floors and cliff faces (no stretch)
   - L1/L2 counter: per-arena draw calls (≤ 24) and triangles (≤ 150k) from `arenaLayout()` and per-piece tri
     counts; caps wall ≤ 300, stairs ≤ 200, parapet ≤ 100, rock block ≤ 200, brazier ≤ 400, scatter ≤ 300
     instances, skirt ≤ 2k, floor + cliffs ≤ 20k (`renderer.info` only a cross-check)
   - load gate: textures initialised and materials compiled before the first frame; first frame after the gate
     < 50 ms in the harness trace [L4]; the pixel-ratio cap
   - scan of the arena files forbids `gridTex`, `canvasTex`, `CanvasTexture`, `PointLight`, `SpotLight`,
     `castShadow = true`, `shadowMap.enabled` [L5]
   - diff check `rayGround`/fog vs 8915094 (C1). Deploy: arcade-frontend.
4. **Old Fort walls, stairs, parapets** (game-dev, art-director review). Kenney `wall`/`wall-pillar`/`wall-doorway`
   with `stoneShader` to 64 x 110 per tile: scale non-uniformly only in the body, or stack/repeat pieces, so the
   merlons stay within ±25% of the kit's proportions; `stairs-stone` on ramp tiles facing uphill; cut-down
   `wall-half` coping parapets on cliff edges; one InstancedMesh per piece; no Kenney colour left on any piece.
   Removes Old Fort's box walls, box ramps and railings. **Temporary until step 5:** Quarry's box walls, ramps and
   railings. Tests: piece choice per tile (pillar at ends/corners, doorway at gaps), stairs orientation, parapet
   height/inset (C2), merlon aspect ratio after transform within ±25% of the kit's, every Kenney piece used is
   single-material (or counted once per material), L1/L2 counts. Deploy: arcade-frontend.
5. **Quarry rock pieces** (art-director brief note, artist builds, art-director review). Artist-built rock block
   (bevelled, broken top, ≤ 200 tris), rock lip ≤ 12 tall, rock-step ramp piece, in `quarry_wall`; wiring by the
   artist (same layout slots as step 4) plus `rocks-small`/`rocks-large` scatter in the rock material on unwalkable
   edges only. Removes Quarry's box walls, ramps and railings. **Temporary until step 6:** base ring and disc.
   Tests: Quarry layout cases (no cobbles, lip ≤ 12, scatter never on walkable tiles); scan forbids `BoxGeometry`
   in the arena files. Deploy: arcade-frontend.
6. **Flag rooms without circles** (art-director, artist, art-director review in motion).
   - Delete the base ring and disc. The Kenney `flag` on its stand in team dye: slow sway (one uniform or instance
     matrix per flag, no allocation [L6]), never spins. The carried flag (Art redo step 5) shares this model and
     material at 0.55.
   - Two `flag-banner-long` banners in team dye.
   - Two braziers: `stone_fire_pit` geometry decimated to ≤ 400 tris, retextured with the arena's stone set (adds no
     texture set). Fire: this step brings the pooled particles in (shared copy of `td/render/particles.ts` and the
     Effects-page fire, byte-compared in `test_shared_art.sh`, allocation-free per A1-A3), additive and emissive,
     no light [L5]. Art redo step 6 reuses this copy.
   - HUD hint becomes "Your base (the flag between your banners and braziers)", fitting the fixed bar at 1280 px
     with no new row (ellipsis) [H1].
   - Motion review: `scripts/art-motion.py` strips or game-camera GIFs (local, then live); result "PASS (pending
     owner motion check)".
   - Tests: placement transforms per base; braziers add no texture set; scan forbids `RingGeometry`/`CircleGeometry`
     and the L5 terms; the particle pool cap and a steady-state no-allocation test; the hint-fit test; shared-copy
     check. Deploy: arcade-frontend, matchmaker-frontend (credits).
7. **Surroundings beyond the edge** (artist, art-director review). Skirt ≥ 600 units each side, as 4 side pieces
   with correct bounding spheres (culled by the steep camera), MeshLambert or MeshStandard without a normal map,
   diffuse ≤ 512 px [L7, L8]. Old Fort: earth and grass, roads out of each outward gate in the cobble or skirt
   diffuse. Quarry: a rock shelf one level above the rim (`rocky_terrain`) with a `quarry_wall` face down to the
   pit edge (no open gap). Decoration only. Tests: skirt covers the watcher camera's frustum at `far` x1.9 (pure
   check); skirt edges meet the arena edge with no gap (pure check on the layout); 4 pieces with bounding spheres
   enclosing their vertices; skirt not in `rayGround`/`Heights.ground`; L1/L2 counts. Deploy: arcade-frontend.
   **Built 2026-12-14 (game-dev, CTF feedback fix round 1: the game camera showed the void at the wall):** flat skirt
   pieces with the skirt diffuse, 2600 u each side (the player camera reaches ~1750 u sideways at 32:9), L1/L2 now
   +4 calls / +8 tris (Old Fort 16 calls, Quarry 17). Still open for the artist: Old Fort roads, and the Quarry
   `quarry_wall` shelf face (today the shelf sits level with the wall tops, so no face shows); art-director review.
   **Step 7 result (2026-12-14, artist).** Skirt: each of the 4 pieces is a grid of 260-unit cells (skirt 1,440 tris,
   still 4 calls, culled per piece) with big vertex-colour patches (`skirtColour`: value 0.74-1.20 at 900/330-unit
   scales; Old Fort also soft dull-grass patches) on top of f37e048b's macro blend and single 29° turn (one turn, so
   the pieces join with no seam: this replaces the brief's per-piece turn); own `skirtShade`. Quarry: the rim shelf
   sits one level above the wall tops (`skirtY` = WALL_DRAW + lh = 174) with a `quarry_wall` face (`shelfMesh`,
   6,144 tris, +1 call, the cliffs' material) from the skirt's inner edge down to 24 below the wall tops, hidden
   inside the border blocks (their lowest broken top is 16 below): no gap. Skirt texture: `rock_ground` (f37e048b).
   Old Fort roads: none (no outward gate). Light: Old Fort hemi ground `#4a4238` -> `#74561e` balances the blue sky
   on vertical faces: shaded stone renders sat 0.02-0.06 (was 0.08-0.13). Floors (L-4: every floor outside 0.47-0.68
   and ≥ 0.28, ≥ 0.10 from each dye): Quarry floorShade 0.428/0.573/1.66 -> rendered 0.35/0.42/0.70 (level 1 held at
   0.42, not 0.45: Green renders 0.54 at the east edge spawn); Old Fort 0.377/0.505 -> 0.38/0.44 (Green 0.62 sat
   0.09 above the old 0.53 level 1). Fix 1 (art-director: Old Fort levels too close): Old Fort floorShade 0.448/0.648 ->
   rendered 0.42/0.51 (spawns 0.41-0.42/0.51, Green 0.62-0.68, Red 0.22-0.27); light unchanged. Review: step7/fix1/. Preview tour: new stop "arena edge (the ground beyond)". Review:
   art-work/flintlock-level-art/step7/{game-camera,full,preview}/.
8. **Perf and docs** (verifier with cto budget). Live GPU check on a laptop-class GPU, 12 players, both arenas,
   ≥ 30 FPS p95; B2 frame-budget split on both arenas (render submit ≤ 8 ms); arena texture total
   (`renderer.info.memory.textures` and computed MB, ≤ 40); try DPR 2 and lift the 1.5 cap only if it holds ≥ 30 fps
   [L7]; canvas CSS size identical to before at 1280x720, 1440x900, 1920x1080 [H1]. Record all here; rewrite "Look
   and placeholders" for the arena.

**Step 3 result (2026-12-11, game-dev).** `flintlockArena.ts` (pure layout + mesh data + budget + light presets +
load gate), `flintlockArenaView.ts` (static meshes), review harness `arcade-frontend/tools/flintlock-arena-review/`
(game camera 1400x620, Chrome headless on the Mac GPU, muted; ID pass masks floors and team markers). Numbers:
- L1/L2 vitest: Old Fort 10 calls / 6,000 tris (floor + cliffs 2,792); Quarry 11 calls / 9,016 tris (5,928).
- `renderer.info`, 12 Gunners: Old Fort 64 calls, 51,064 tris, 30 geometries, 21 textures; Quarry 55 / 53,548 / 23 / 21
  (the Gunners are most of it: arena ≤ 11 calls).
- Load gate: arena textures in 59-68 ms locally; first frame after the gate 34 ms (Old Fort) / 26 ms (Quarry), steady 2 ms.
- Rendered floor means: Old Fort 0.42 / 0.52 (the grid has levels 0-1 only, no level 2); Quarry 0.40 / 0.51 / 0.61,
  p99 ≤ 0.67. Team markers today are the ring under each Gunner (the cloak dye is Art redo step 3): Red ring
  0.47-0.51 (within 0.10 of every floor), Green 0.68-0.71 (passes); recheck with the dyed cloak.
- Open for the art-director: `stone_brick_wall_001` reads warm tan, not grey; Quarry `quarry_wall` reads flat beige
  (the step-2 ruling: raise its diffuse contrast before step 5).

**Step 4 result (2026-12-11, game-dev).** `flintlockKit.ts` reads the kit GLBs raw (no GLTFLoader, so the kit
colormap is never fetched: no Kenney colour), bakes them and `kitMeshes()` places one InstancedMesh per kind:
- Walls: `wall` mid-run, `wall-pillar` at ends, corners, junctions and lone tiles, turned along the run. Only the body
  below the cap (kit y ≤ 1.11) is stretched (x1.37 vs the tile scale); the walkway and merlons keep the kit's
  proportions exactly (merlon 16 x 2.9 units, aspect 5.56 = kit). 110 tall, footprint exactly the tile.
- **`wall-doorway` is not used.** It is 500 tris (cap 300) and half a wall deep, and its arch would either draw over
  walkable gap tiles or show an opening in a wall tile that blocks (C1/C2). Gaps get pillars at their ends. Open for
  the art-director: keep pillars at gaps, or a decimated doorway re-cut to the gap width in a later step.
- Stairs: `stairs-stone` per ramp tile, from the level below to the level above, turned uphill; the floor runs on under
  each flight; faces toward a stair run down to its foot. The tread at the tile centre equals the ramp's ground (32);
  at the tile's ends a Gunner (drawn at the server's flat 32) floats/sinks up to half a level over the steps.
- Parapets: wall-half's plinth + flared coping (moved down) + a flat top, no merlons: 26 tris, 19 tall, 5 thick, flush
  with the cliff edge inside its tile (C2).
- Material: neutral grey under stoneShader (no map, no paint), grain = the arena's `stone_brick_wall_001` in world space
  at its 103-unit repeat (no new texture), patched to sample per instance. Rendered: walls 0.43, stairs 0.47, parapets
  0.61 on 0.52 floors (+0.09). Download added: 57 KB of GLBs (Old Fort remaining budget ~2.3 MB).
- L1/L2 vitest: Old Fort 11 calls / 50,704 tris (wall 32,040, pillar 13,392, stairs 1,664, parapet 624); Quarry
  unchanged (11 / 9,016). `renderer.info`, 12 Gunners: Old Fort 65 calls, 95,768 tris, 31 geometries, 21 textures;
  Quarry 55 / 53,548 / 23 / 21. First frame after the gate 32 ms (Old Fort) / 8 ms (Quarry): the gate now awaits
  `compileAsync` (a plain `compile()` left a 295 ms link stall on the kit's program).

**Step 4 review fixes (2026-12-11, game-dev; rulings in docs/art/flintlock-flags.md).** Stairs: `stairY(layout,x,y)`
gives the draw height on a kit stair, from the foot level at the downhill edge to the top level at the uphill edge (on
the treads within one step; equals the server's ground at the tile centre). `FlintScene.ground` uses it for actors,
flags and effects; `rayGround`, `Heights` and aim are unchanged (C1 hash test green). Slits: the kit's "slits" were
six small stones standing 0.025 proud of the body face; their tops caught the sky on shaded faces. `closeSlits` drops
them (wall 178 → 148 tris), so the face is the closed body plane. Shade: hemisphere fill raised (Old Fort 2.5 → 3.2,
Quarry 1.6 → 2.2) with floorShade lowered to hold the floors; still 2 lights, no emissive. The harness now splits
wall/cliff faces by the sun (N·L ≤ 0.05 = shade): shaded walls 0.24 (lit 0.53), Old Fort shaded cliffs 0.25, Quarry
shaded cliffs 0.23; floors Old Fort 0.43/0.53, Quarry 0.41/0.52/0.62. renderer.info (12 Gunners): Old Fort 65 calls /
90,368 tris, Quarry 55 / 53,548.


**Step 5 live review fix (2026-12-13, game-dev): stair draw height from any side.** The art-director's live FAIL (one
frame of a stretched Gunner entering the Quarry flight at tile 10,4 going up) led to a sweep of every ramp tile edge:
the foot and top edges were continuous, but walking onto a flight from its side jumped up to a level (side edges
with a walkable neighbour, 22 flights in Old Fort, 32 in Quarry). `stairY` now bends the stair profile toward what
the next tile draws wherever you can walk across: over half a tile from each side, and over `BODY_R` (18, the server's
body radius) at the foot and top, so the drawn height is continuous across every walkable edge
(`flintlockStairEdges.test.ts`: paths along and across every flight both ways, ≤ 64/18 + 0.5 per unit). The
scene-only replay of that walk (`tools/flintlock-arena-review`, `?film=1`: the server's own track, 60 fps with a 76 ms
hitch on entering the tile) shows no stretch or jump on either arena, up or down; the live one-frame stretch was not
reproduced locally, so the verifier re-films it live after deploy.
**Every review from step 3 on** includes a Red and a Green Gunner on each level at the game camera, in colour and
greyscale, and the measured mean value of each level floor.


**CTO follow-up (2026-12-14, game-dev): side-entry pop eased.** Crossing Quarry (8,13) -> (8,12) onto the flight's side
still popped 14-18 px in a frame: where the flight's top blend meets the lower side tile, stairY steps up to ~57 units
(a corner where three levels meet cannot be continuous). The Gunner's drawn ground is now eased per actor
(`easeGround`, `GROUND_RATE` 240 u/s, a bit over climbing a flight at run speed): at most ~4 units a 60 fps frame,
catching up within 0.3 s. On or next to a ramp tile it always eases; off the stairs a change over `GROUND_SNAP` (48)
snaps (a knock off a cliff); first sight and respawn snap; in the air it follows at once (feet = ground + jz). The
name plate and the carried flag ride the same eased ground. Draw-only: Heights, rayGround and aim are unchanged.
Test: flintlockStairEdges.test.ts walks every x of that edge both ways at 60 fps with 76 ms hitches.
**Step 6 result (2026-12-14, artist): flag rooms.** Base ring and disc deleted. `flintlockRooms.ts` (pure): per base the
Kenney flag on its stand (only the cloth takes the team dye, the pole stays grey), two `flag-banner-long` banners on
code-built stone poles behind it, two braziers in front. Brazier = `stone_fire_pit` decimated to 387 tris, shipped as
a geometry-only GLB (`art-textures/flintlock/brazier.glb`, 11 KB; its textures never ship), box-UV'd in code with the
arena's own cliff stone set (no texture set added) and vertex-shaded (ash bed 0.22, sooted stones 0.78). Fire =
`BrazierFire` on the shared Particles pool (flame/bed/ember/smoke streams at fixed rates, additive, no light);
allocation test: 1000 frames x 4 braziers = 0 three.js allocations. Flag sway: ±0.135 rad around facing the camera,
period 2π·1.3 s ≈ 8.2 s, never spins. Rooms add 5 draw calls (2 flags, 2 instanced banner sets, 1 merged stone mesh).
B3 (Mac GPU, local): first frame after the gate Old Fort 46.1 ms, Quarry 10.1 ms; steady 2.7 / 2.6 ms; whole frame
with 12 Gunners 27 / 24 calls, 86k / 76k tris. Hint moved to the hint row: "Your base (the flag between your banners
and braziers) has Supplies (B) and the Armory (C)" (ellipsis, no new row). Preview tour: two closing stops, "Red/Green
flag room (close)". **For the art-director:** the brief hangs banners on walls; they stand on poles instead in both
arenas (the walls near the Old Fort bases face ±x, edge-on to the game camera, and Quarry has none). Green cloth reads
low against Quarry gravel in grey. Review: art-work/flintlock-level-art/step6/{game-camera,preview}/.

**Step 6 fix 1 (2026-12-14, artist; art-director FAIL on the cloth look).** Flag and banners are dyed wool: the team
dye times `wool_weave_512.jpg` (Poly Haven `poly_wool_herringbone`, colormass/Rico Cilliers, CC0: greyscale weave with
3 soft folds per tile baked in, 512 px, 99 KB, loaded linear; one weave tile across the banner's dyed field), dye pulled
toward grey (Red 0.5, Green 0.1; half of it, all of it on the brightest folds). Rendered (brightest 10% of cloth
pixels, HSV saturation p90): Red 0.74 Old Fort / 0.71 Quarry (≤ 0.75), Green 0.34 / 0.36 (≤ 0.55). The banner's
Kenney hexagon-nut emblem is gone (its faces dyed like the field: plain banners); border and top bar undyed wool
`#6f685c`. Flag pole dark weathered wood (`#5e4838` times the mantlets' planks grain around the pole). One cloth
material per team (`flintlockCloth.ts`, pure parts `flintlockClothLogic.ts`); the props no longer load the ice rock
texture, so the texture count is unchanged. Draw calls and tris unchanged. Review: .../step6/fix1/out/.

**Step 6 live fix 1 (2026-12-14, artist; live FAIL on bfb9743c756e).** (1) The carried flag showed only its pole: it
trailed straight behind the carrier, so on a north-south run the cloth was edge-on to the steep camera. It now faces
the camera like the base flags (`carriedYaw`), trailing on the side away from the run along x (`carriedSide`, flips
only past |cos a| > 0.3), with a ±0.1 rad flutter. Test: the cloth's projected area at the game camera is ≥ 200 px² for
every heading (the old yaw running north: a sliver under 100 px²). (2) The world-space "B: shop" sign over your base is
gone (play area stays clear); the shop opens with B / C or the HUD tiles, the HUD hint row says where. Test: no shop
sign, no sprite/CSS2D/text-mesh labels; only name plates, health bars, coin pops and "Protected" are drawn in the
world. Review: art-work/flintlock-level-art/step6-live/fix1/out/.

**Done means** (verifier, live at https://arcade.loki-console.com/flintlock-flags, both arenas, 6+ bot match):
- Brief Done-means 5-9 and 14 hold: Old Fort reads as a grey keep in late afternoon (cobbles, crenellated kit walls,
  stone stairs, coping parapets); Quarry as a sunken pit at midday haze (gravel, tool-marked cliffs, rock steps, rock
  rim, no cobbles); terrain and haze beyond the edge, no void; flag rooms read as goals with no ring or disc.
- Level floor means within ±0.05 of the brief's table (Old Fort 0.42/0.51/0.60, Quarry 0.40/0.50/0.60), darkest at the bottom; Red and
  Green Gunners read on every level, in greyscale too.
- No visible tiling grid across a level floor; no stretched texture on cliff faces; merlons within ±25% of the
  kit's proportions; no Kenney colour on any piece.
- Every temporary stand-in is gone: no grid lines, chevrons, box walls or ramps, metal railings, base ring or disc.
- The flag sways slowly and never spins; brazier fire loops with no visible seam.
- No gap or seam where the skirt meets the arena edge from the watcher camera.
- Aim, movement and collision feel unchanged; HUD and canvas size identical to before.
- /credits lists every new source with "Flintlock Flags".
- Arena ≤ 24 calls, ≤ 150k triangles, ≤ 40 MB textures; no hitch on the first frame; ≥ 30 FPS on a GPU; canvas
  size unchanged at 1280/1440/1920 widths; no console errors; all tests pass.

## Owner feedback: shop, keys, armory, spawn grace (planned 2026-12-11)

Owner (verbatim; "elimination tournament" = this game, the genre it comes from): "the shop simply can't open
automatically in the middle of a game. ever. it has to be an option made available. need grace period after
respawning. hotkeys should be next to wasd - not 1234. buying from the shop should be left click to hit the button.
selecting your class/gun should be a seperate shop from the one that sells consumables"

**Goal.** The shop only ever opens when you ask; you get a visible spawn grace; gadgets are used from keys around WASD;
a left click buys; guns ("classes") are picked in an Armory popover of their own, apart from the Supplies (gadgets).

**Code facts (checked).** The no-auto-open fix (commit 5296dbc, `ShopAvailability` close-only, B / Shop tile /
"B: shop" sign) is on main but **not deployed**: the last arcade-frontend deploy is 04441d5, so the owner played the
old auto-opening shop. Today: one popover "Base armory & shop" (gadgets 6-0 + guns Z X C V), gadgets used with 1-5,
`shopClick` buys on right click only (shared shop.ts, all games), spawn shield 4 s (`SHIELD`) that ends on firing or
using a gadget, drawn only as a faint pulse of the team ring.

**Readings (sensible defaults, no question asked):**
- Keys: gadgets use **Q E R F G** (1-5 do nothing). **B** = Supplies (gadgets), **C** = Armory (guns). Space = roll,
  S = stop/down as now. No buy hotkeys: buying is a click (owner: "left click to hit the button").
- Left click buys in **every** arcade shop (one shared shop.ts, one HUD rule); right click also still buys, so the
  2026-12-08 "right-click buys" habit keeps working in Bling and Chonk.
- Both popovers are available at your base **or while dead** (pick next life's gun on the respawn screen; as in
  Chonk, owner 2026-12-11 "can shop while dead"). A gun picked while dead has no 5 s unpack. Neither ever opens by
  itself; each closes on its own when it stops being available.
- Grace = 5 s (Chonk's number): no damage, tar or knockback. Moving, rolling, aiming, buying and opening a popover
  keep it; firing, using a gadget, touching a flag, taking a power-up or leaving the
  spawn zone end it; shots pass through you while protected. A bright ring with a countdown arc plus "Protected 4" on
  the banner. Bots follow the same rules.

**CTO review round 1 (2026-12-11, CHANGES):** F1-F10 in docs/tech/flintlock-flags.md folded in below (server
`can_shop` + `me.shop`, keys removed no later than the Armory, one `_knock` guard, flag pickup breaks the grace,
`stopPropagation` on cells, repaint only the open popover, `sh` as int tenths). All rules are server-side; client
gating is cosmetic (F10). **CTO round 2: OK.**
**Game-designer review round 1 (2026-12-11, CHANGES):** G1-G5 folded into steps 3-5: power-ups and any flag touch end
the grace, so does leaving the spawn zone (> 640 u = 2 x BASE_R from your flag; Old Fort spawns sit ~420 u out);
shots pass through a protected player (no body-blocking for a carrier); a "Protected" hit spark; bots don't target
protected enemies; keys on `e.code` (AZERTY) with bomb/tonic on Q/E.

### Steps
1. **Ship the no-auto-open fix** (game-dev; arcade-frontend). F1: new test walks respawn -> enter base -> fire in base
   -> die -> respawn screen and asserts no popover becomes open; the shopNoAutoOpen grep keeps the only `open()/toggle()`
   call sites to the key, the HUD tile and the base-sign click. Deploy arcade-frontend.
2. **Left click buys, all shops** (game-dev; arcade-frontend). F2: `shopClick(0)` and `shopClick(2)` = "buy", 1 = null
   (touch buys too); cell `pointerdown` calls `preventDefault()` + `stopPropagation()`. Tests: shopLogic.test.ts; per
   game with window/document input listeners (Flintlock, Chonk; grep the rest) a pointerdown/up on a cell sends no
   `fire:1`, `go` or chonk move; a disabled/max cell sends nothing. Update the click wording in bling-my-grunt.md,
   chonk-sticks.md and tooltips. Deploy arcade-frontend.
   *Done 2026-12-11:* shop.ts cells preventDefault + stopPropagation on every pointerdown; tests shopCellClick (real
   Shop in a mini DOM + a grep that every window/document pointer listener in a shop game is driven by a test),
   flintlockShopClick, chonkShopClick. Bling's pointer input is canvas-only (the popover is the canvas's sibling).
3. **Armory apart from Supplies** (game-dev; arcade-backend, arcade-frontend). Backend (F3): `can_shop(g)` = `not
   g.alive or in_base(g)`, used by `buy`, `swap` and the view; `me.shop` (bool) in the per-player view. `buy`/`swap`
   refuse after `self.result` (swap lacks it today), for spectators, unknown keys and `gun == g.gun`. Dead swap: lock 0,
   no `swap` effect at the corpse, the gun shows on respawn. Client (F4): `SHOPS["flintlock-flags"]` = Supplies (B, 5
   gadgets), `SHOPS["flintlock-armory"]` = Armory (C, 4 guns, held gun marked); two `Shop`s, one `ShopAvailability`
   each, both gated on `me.shop`; opening one closes the other; only the open one repaints (closed: zero DOM writes).
   HUD tiles Supplies (B) and Armory (C) fit the fixed bar at 1280 px, no new row, no size change. **Removes
   `BUY_KEYS` and `GUN_KEYS` here** (F5: C must not also swap guns); 1-5 still use gadgets until step 4.
   Tests: pytest dead buy/swap accepted, alive far refused, after `result` refused, dead swap lock 0 after respawn;
   vitest disjoint item sets, b/c unique, C/B open the right popover, shopNoAutoOpen.test.ts grep extended to the
   Armory's `Shop`/`ShopAvailability` (CTO round 2), both close when `me.shop` goes false, closed
   popover gets no DOM writes, 6-0 and z x c v send no buy/gun. Deploy arcade-backend arcade-frontend.
   *Done 2026-12-11:* backend `can_shop`, `me.shop`, swap refuses after `result`, dead swap lock 0 with no `swap`
   effect; client SHOPS "flintlock-flags" (Supplies) + "flintlock-armory" (Armory), two `Shop`s / `ShopAvailability`s,
   closed popovers get no update()/fit() calls, tiles Supplies + Armory (9 tiles: 1 row at 1280 px, bar height fixed).
   Tests: test_flintlock (2 new), flintlockLogic, flintlockShopClick, flintlockShopWalk, shopLogic, shopNoAutoOpen.
4. **Gadget keys around WASD** (game-dev; arcade-frontend). F5: gadget keys on keydown with `!e.repeat` (holding Q uses
   one), matched on **`e.code`** (KeyQ, KeyE, KeyR, KeyF, KeyG; WASD too, KeyW..KeyD) so AZERTY works (G5; flintlock.ts
   reads `e.key` today). Most used nearest: **Q bomb, E tonic, R tar, F mantlet, G keg** (G5); 1-0 and z x v do nothing; modifier combos ignored; bar tiles show Q E R F G. Tests:
   flintlockLogic keyAction by code (KeyQ..KeyG -> bomb, tonic, tar, mantlet, keg; AZERTY
   layout keys map by position; 1-0, z x v null; no gadget key in w a s d b c space escape; repeat ignored).
   Update "Controls and screen" + the gadget table. Deploy arcade-frontend.
   *Done 2026-12-12:* `GADGET_CODES` (KeyQ bomb, KeyE tonic, KeyR tar, KeyF mantlet, KeyG keg) and `keyName(e)`: letter
   keys by `e.code` for moving, B, C and gadgets (AZERTY by position), Space/Esc/arrows by `e.key`; `keyAction(e)`
   drops repeats and Ctrl/Alt/Shift/Cmd combos. Bar tiles and Supplies tooltips show the key; info card updated.
   Tests: flintlockLogic (codes, AZERTY, digits, no clash with WASD/B/C/Space/Esc, repeat, modifiers), flintlockShopWalk
   (real client: held Q uses one, AZERTY moves + throws, B/C still open, tiles read Q/E).
5. **5 s spawn grace** (game-dev; arcade-backend, arcade-frontend). F6: `SHIELD = 5.0`; one `_break_shield(g)` called
   from the fire path, `use()`, any flag touch (enemy flag pickup ~869 and returning your own dropped flag), a
   power-up pickup (G1: Quarry's centre power-up is ~3.3 s from spawn) and, per tick, being more than 640 u
   (2 x BASE_R) from your own flag (G2; the 5 s length stays); never from `command()` for move/walk-to/roll/buy/
   swap/aim. One `_knock(v, ...)` helper for every knockback on another gunner (shot knock ~640-647 and any blast
   knock) that returns when `v.shield > 0`; `_damage` and tar keep their guards. G3: balls,
   pellets and shells pass through a protected Gunner (enemy or ally) and fly on. G4: a ball that passes through a
   protected Gunner emits `blocked` (x, y) once; the client draws a small spark and floats "Protected" (pooled, as F8).
   Bots' target picker skips enemies with `shield > 0` (they still dodge and reposition). Bots use the same paths. F7: `sh` =
   remaining tenths (int, 0 = off), <= 2 bytes per Gunner; client treats `sh === true` as on with no arc, so the
   frontend can ship first. F8: ring + countdown arc <= 0.2 ms/frame for 12 Gunners, zero per-frame allocations
   (pooled ring per Gunner, arc via drawRange/uniform); banner "Protected n" written only when n changes. Tests:
   idle 5 s holds; move/roll/buy/swap/aim keep it; fire, use, enemy flag pickup, own-flag return, power-up
   pickup and stepping past 640 u from your flag each end it; a ball aimed through a protected enemy hits the carrier
   behind; a `blocked` event is emitted; a bot never picks a protected enemy as its target; shielded takes no shot, blast or tar;
   enemy blunderbuss point-blank leaves hp and kx/ky unchanged; bots same; F9: 600 ticks at 12 bots within 10%.
   Deploy arcade-backend arcade-frontend.
   *Done 2026-12-12:* backend `SHIELD = 5.0`, `GRACE_R = 2 x BASE_R`, `_break_shield` (fire, `use`, enemy flag
   pickup, own-flag return, power-up, per-tick zone check), `_knock` (the shot knock; no blast knock exists), shots
   pass through protected Gunners (ally or enemy) with one `blocked` event per trigger pull, bots' fight target
   skips `shield > 0`, `sh` = int tenths. Client flintlockGrace.ts: pooled ring + drawRange arc per protected Gunner,
   "Protected n" banner written on change, `blocked` -> pooled glow spark + a 6-slot "Protected" marker pool;
   `sh === true` reads as on with no arc. Tests: test_flintlock (grace block), flintlockGrace.test.ts.

**Follow-up fixes (live verifier of steps 3+4, 2026-12-12).** (a) The Armory's empty tooltip says "Click a gun to
take it" (`ShopDef.hint`; Supplies keeps "Click an item to buy it"). (b) The bar's gadget tiles run Q E R F G (bomb,
tonic, tar, mantlet, keg; `gadgetOrder`), not the server's dict order (Q R G F E). (c) Flake at 0-3 FPS: a run that
started dead, a left click on a Supplies cell sent `fire: 1`. Cause: the player respawned outside the base, `me.shop`
went false, the popover closed by itself (as designed) and the click aimed at the cell it still showed landed on the
canvas. Fix: `ClosedGuard` (shopLogic) remembers a closing popover's box; a canvas click on that box neither fires nor
walks until two frames have drawn it closed and 300 ms (`CLOSE_GRACE_MS`) passed; a click on an open popover's box is
never game input either. The second flake (B while dead right after an Armory pick, both closed) is the same respawn
close: B opens Supplies and closes the Armory reliably while dead (tested). Tests: shopLogic (guard, hints),
flintlockLogic (`gadgetOrder`), flintlockShopClick (real Shop: respawn/Esc/walk-out closes, slow frames, dead pick
then B), flintlockShopWalk (bar order).

**Done means** (verifier, arcade.loki-console.com Flintlock Flags vs bots): respawning, walking into the base and
fighting there never opens a popover; B opens Supplies (gadgets only), C opens the Armory (guns only), one at a time,
both usable on the respawn screen; a left click on a Supplies cell takes coins and fires no shot; Q E R F G use
gadgets, 1-5 do nothing; after a respawn the ring and "Protected" countdown show and enemy hits do no damage for 5 s
unless you fire; a protected player can never take a power-up or the enemy flag and keep the grace, and loses it on
leaving the spawn zone; shots pass through a protected player and show the "Protected" spark; Q/E/R/F/G work on AZERTY
by position; Bling and Chonk shops buy on left click; HUD size unchanged; no console errors.

## Owner feedback: jump, not roll (planned 2026-12-11)

Owner (verbatim): "in ctf, the players do not "roll" - they jump. usually off a ledge to another platform"

**Type:** feedback on an existing game. No questions asked: the code and the owner's words settle the defaults below.

**Goal.** Space makes the Gunner jump: a real airborne arc that carries them off a ledge and across a gap onto
another platform, drawn with a jump animation. The roll (move, clip, verb, sound, docs) is gone, and both arenas get
ledge-to-platform gaps worth jumping.

**Code facts (checked).** `ROLL_DIST/TIME/CD` = 150 u / 0.3 s / 3 s; `_roll` + `_move(rolling=True)` in
`flintlock.py`; `can_walk(rolling)` lets a roll (and knockback) drop down a cliff, nothing climbs one. Bots' BFS
`field()` uses plain walking, so bots never drop a cliff today. The view sends `rl` (rolling) and `me.roll`, and the
static block sends `roll_cd`. On the client: `rollVerb`, the "Roll" bar tile, Space -> `{act:"roll"}`, a whoosh, and
the `roll` clip in `flintlockScene.ts` (the Gunner glb has 9 clips and no jump). Neither arena has a gap today: the
levels join edge to edge. The grid reaches the client in `static.grid`, and the arena view builds from it.
`flintlock.py` has uncommitted edits from another session (spawn grace, step 5 above), so step 1 starts after that
lands.

**Defaults (sensible readings, no question asked):**
- **Math, not tuning loops.** The jump is ballistic, with `JUMP_DIST` 230 u flat, `JUMP_TIME` 0.55 s, apex
  `JUMP_H` 48 u (g = 8·H/T² ≈ 1270 u/s²), a constant ground speed v = D/T ≈ 418 u/s and `JUMP_CD` 2 s from landing.
  It comes down only when z reaches the ground under you, so a drop goes further. The reach comes in closed form,
  `reach(drop) = v·(vz + sqrt(vz² + 2g·drop))/g`: 230 u flat, about 290 u off one level and about 335 u off two.
  The level designer and the tests use this formula, not runs.
- **Down and across, never up a cliff.** Any tile whose ground is above your current z blocks the jump the way a wall
  does: you stop moving forward and fall where you are. Since `JUMP_H` 48 is less than `LH` 64, a jump can never
  land a full level up. Ramps (half levels) stay walkable as now. Walls and mantlets block. Jumping is still the only
  way down a cliff.
- In the air you can't steer (the jump takes WASD at takeoff, else your facing) and you can't jump again, but you can
  aim and fire. Tar (`stuck`) and death stop a jump. Jumping keeps the spawn grace, as the roll did.
- Shots hit an airborne body at its real z (feet = z), so a jumper can clear a low ball. Sight and fog use your
  takeoff level until you land.
- Knockback keeps its own "may be shoved off a ledge" rule (the `rolling` flag is renamed `drop`). A knock in the air
  adds to the jump's ground motion under the same air rules.
- **Gaps are lower ground, not pits.** A missed jump drops you to the floor below and costs you time, never your
  life. There are no instant-death pits, so the existing rules hold everywhere.
- View: `rl` becomes `jz` (int, z above your takeoff ground, 0 = on the ground), `me.roll` becomes `me.jump` and
  `roll_cd` becomes `jump_cd`. The client draws the root at `ground + jz`, and the client and server deploy
  together.

**CTO plan review (2026-12-11, CHANGES):** J1-J12 in docs/tech/flintlock-flags.md "jump replaces roll", folded into steps 1-5 by id. **CTO round 2: OK** (asks J4, J5 carried in the text; done).
**Art-director plan review (2026-12-11, CHANGES):** A1-A9 folded in below by id. **Order:** step 4 (clips) starts
alongside step 1, since the clips don't depend on the server. **Round 2: OK** (the art-director adds to the step 4
brief: a hit taken in the air plays upper-body only).
**Game-designer plan review (2026-12-11, CHANGES):** the numbers check out (g 1269, vz 349, v 418; reach
230/291/335). Jump spam moves 14.5% faster than walking (the roll gave 9%). G1-G5 are folded in below.
**Gap rule (G2):** a gap is jumpable when `reach(drop) >= gap + 3R` (take off R back from the edge, land at least R
onto the far tile). Flat, that allows gaps up to 176 u: 2 tiles (128) pass, 3 tiles (192) fail.

### Steps
1. **Jump replaces roll** (game-dev; arcade-backend, arcade-frontend).
   - Backend: `JUMP_*` constants, `Gunner.jump` state (t, dir, z0, vz), `_jump()`, an air branch in `_tick_gunner`
     that moves by `_move(air_z=...)` against "ground > z blocks", landing, `jz` in the view, and `act:"jump"`.
     "roll" is no longer accepted. Shot hit tests use the body's z.
   - Client: `jumpVerb` replaces `rollVerb`, a "Jump" tile (Space) with "Leap off a ledge or across a gap", and
     Space sends `jump`. G4: the Jump tile shows the 2 s cooldown, and the first jump blocked by a higher cliff
     shows the toast "Too high to jump up: take a ramp" (once per life). The scene lifts the Gunner by `jz` (hips height comes only from `jz`, A2). Until step 5
     lands, it holds the last `run` frame while `jz > 0` (A1, temporary). The `roll` clip is no longer used. Takeoff whoosh and a landing sound come from existing clips.
   - Docs: Rules, Controls and "What makes it fun" say jump.
   - CTO (docs/tech/flintlock-flags.md J1-J3, J7-J9):
     - J1: one height source `feet_z(g)` = ground + jz, used by the shot hit test, the muzzle and lob origins and
       blast/tar reach; `sight_lv(g)` (takeoff level) is used for sight/fog only. A grep test fails on any other
       `ground(g.x, g.y)` read on a Gunner.
     - J2: air movement is substepped at <= R/2 = 9 u (as knockback), and "ground above z blocks" is checked for
       every tile under the body circle.
     - J3: a landing never ends inside a wall, a higher tile or a mantlet.
     - J7: `act:"jump"` counts only if alive, grounded, off cooldown, not stuck and no result; the direction comes
       from server state.
     - J8: the client treats a missing `jz` as 0; the state message grows <= 1%.
     - J9: `jz` is interpolated like x/y, with zero per-frame allocations.
     - J4: `reach(drop)` and the apex live in one Python function. The server, the bot jump edges and the map
       tests import it; tests copy no constants.
     - J5: a pytest timing of 600 ticks with 12 bots jumping whenever off cooldown stays within 10% of the
       pre-jump timing, with the numbers in the commit message.
   - pytest:
     - apex < LH.
     - The `reach(drop)` formula matches the server's own step within R for drops 0/1/2 (one 1 s jump each).
     - A jump off a level-2 edge lands on the lower floor at `reach(2)`.
     - A jump at a higher cliff stops at the face and lands below it.
     - A 2-tile gap between level-1 tiles is crossed.
     - Walls and mantlets stop a jump. Tar and death cancel it, and cooldown is enforced.
     - A ball at ground+30 misses a jumper at apex (feet at 48) and hits one standing.
     - Sight uses the takeoff level. Knockback still drops off a ledge and never climbs.
     - The jump keeps the grace. `act:"roll"` does nothing.
     - J2: jump + max knockback into a 1-tile wall or a higher tile never ends past it or on top.
     - J3: landing on a mantlet's tile and at a cliff foot ends outside both.
     - J7: 30 jump messages in 1 s give one jump.
     - J1: the grep test for Gunner height reads.
     - J8: the state message size with 12 Gunners grows <= 1%.
     - J5: the 600-tick timing above.
     - G3: the dodge window, meaning the time per jump with feet above 32 u, is at most 0.35 s (now 0.12-0.43 s =
       0.32 s), so no retune can make jumping a hard counter to the long musket. The value goes in the tuning
       record.
     - G4: the first time a jump is blocked by a higher cliff, an event fires.
   - vitest: jumpVerb (2 s cooldown), the G4 toast shown once, Space -> jump, the Gunner y = ground + jz, and no "roll"/"Roll" left in the flintlock client
     (grep).
   - Deploy arcade-backend arcade-frontend.
2. **Bots jump** (game-dev; arcade-backend).
   - `field()` adds jump edges: a straight line in each of the 4 directions to the first standable tile within
     `reach(drop) - 3R` (the G2 rule), using the same "ground > z blocks" rule. `_bot_steer` sends `jump` from the takeoff tile,
     facing the edge.
   - J6: the jump edges are built once per arena and reused by every `field()`; the per-tick bot decision is an
     O(1) lookup.
   - Tests:
     - A bot on Quarry's level-2 nest reaches the level-0 floor by jumping.
     - The field never routes up a cliff.
     - 600 ticks at 12 bots stay within 10% of the step-1 time.
     - J6 pytest timings: the edge build takes <= 20 ms and a `field()` <= 5 ms.
   - Deploy arcade-backend.
3. **Ledge-to-platform gaps on both arenas** (game-designer brief -> level-designer -> game-designer review;
   arcade-backend, arcade-frontend).
   - Brief: 3-4 mirrored jump spots per arena, cut as 1-2 tile gaps of lower ground between platforms. Each must make
     sense as a route: Quarry's nests and plateau to a mid platform; Old Fort's ramparts to an outer platform.
     - G5: at least one jump spot per team sits on the natural first route out of spawn. It is a one-level drop
       shortcut and is never required.
     - G1 (BFS math, both teams): with jump edges, the flag run is at most 15% faster than walking; cutting the gaps
       lengthens the walking-only flag run by no more than 10%.
   - Edit `flintlock_maps.py` and the arena fixtures.
   - Tests:
     - Both arenas are mirrored.
     - Every standable tile and both flags can be reached from every spawn by walking plus jump edges.
     - Every designed gap passes the G2 rule (`reach(drop) >= gap + 3R`, the imported formula).
     - The G1 flag-run limits, both teams, both arenas.
     - No spot, power-up or barrel sits in a gap.
     - L1/L2 arena budgets hold.
     - J12: every non-wall tile is reachable and escapable (walking plus jump edges).
   - A8, gaps read as jumpable:
     - Gap floors follow the level shading (darker = lower), with cliff faces (`quarry_wall` /
       `stone_brick_wall_001`) and a mortar line on both sides.
     - Old Fort parapets stay <= 20 tall, but each takeoff edge gets a coping break or worn step; Quarry's rock lip
       does the same.
     - No scatter, braziers or props in gaps.
   - J11: rerun the L1/L2 arena budgets and the B1 render counts on both arenas; record them in the commit message.
   - Before deploy, the art-director reviews each gap from the game camera and the watcher view, plus one close-up
     (cliff faces on both sides, no z-fighting, A8).
   - Deploy arcade-backend arcade-frontend.
4. **Gunner jump animation** (art-director brief -> artist -> art-director review; matchmaker-frontend,
   arcade-frontend art image; runs alongside step 1, A1).
   - Brief: the art-director rewrites `docs/art/flintlock-flags.md` from roll to jump (A9). It asks for CC0/Mixamo
     clips on the Arissa rig, all in place (A2), with the blunderbuss in both hands in all three (A7):
     - `jump_up`: about 0.1 s and already airborne; no push off thin air (A3).
     - `jump_air`: a seamless tuck/hang loop that covers 0.55-0.80 s of airtime, judged on the seam, with no glide
       pose (A3).
     - `jump_land`: about 0.15 s, knees absorb.
   - The body reacts.
   - A6: the jump reads from the silhouette at the steep camera (820 up, 430 back; no shadows or discs): knees
     tucked, cloak trailing, both hands on the gun.
   - A2 test: `jump_air` hips travel vertically no more than a crouch.
   - A7 checks:
     - The Menagerie Gunner loses its Roll button and gains Jump up / In the air / Land.
     - The credits name the Mixamo clips.
     - Motion review (`art-motion.py`, side + game camera, loop seam).
     - The art-director gives at most PASS, pending the owner's motion check in the Menagerie.
   - Then `scripts/art-image.sh arcade-frontend`.
   - J10: the three clips add <= 150 KB to the Gunner GLB, the bone count is unchanged, and the `roll` clip is
     removed from the file.
   - Deploy matchmaker-frontend arcade-frontend.
5. **Wire the jump clips** (game-dev; arcade-frontend).
   - The scene plays `jump_up` on a `jz` rise, `jump_air` while `jz > 0`, and `jump_land` on touchdown, with 0.15 s
     fades. Drop `roll` from the clip list (the art doc was already rewritten in step 4).
   - A5: the chooser order is die > hit > jump_* > attack > run > aim. Firing in the air keeps `jump_air` on the
     legs, with attack on the upper body only (or recoil only).
   - A4: landing with move input held hands `jump_land` to `run` within <= 0.08 s, or plays it upper-body only.
   - J9: the jump clip actions are created once per Gunner at load, never per jump.
   - vitest:
     - The clip chooser for the jz sequence (pure function).
     - A5 priority order, including firing in the air.
     - A4 landing hand-off to `run` <= 0.08 s with input held.
   - Deploy arcade-frontend.

**Step 1 built (2026-12-12).** What the code does, and the choices the plan left open:
- `jump_arc(drop)` in `flintlock.py` is the one source of g, vz, v, apex, airtime and reach (J4); `reach()` and
  `dodge_window()` call it. The server step integrates the same arc exactly in sub-steps of at most R/2 (J2), so its
  landing matches the formula within a few units (tests: drops 0/1/2, within R).
- In the air, a tile blocks like a wall when its ground is above max(feet z, the ground under you + a half step). The
  half step keeps ramps jumpable from their foot (as walking), and the feet term keeps a falling body out of any
  cliff face it drops beside. A block that stops the forward motion drops you where you are.
- `jz` is the feet above the ground under the body now (not the takeoff ground), so the client's `ground + jz` is
  right over a gap too. It is sent only while it is above 0 (a missing `jz` is 0, J8), which makes the 12-Gunner
  state no bigger than the old one with `rl`.
- The view's `me.jump` is the full 2 s while in the air, then counts down from landing.
- Events: `jump` (whoosh), `land` (`ff_arrow_ground`), `cliff` (G4 toast "Too high to jump up: take a ramp", sent once per life).
- **G3 tuning record:** the dodge window, the time per jump with the feet above 32 u, is `dodge_window(32)` =
  0.318 s of the 0.55 s airtime. The test caps it at 0.35 s.

**Step 2 built (2026-12-12).** Bots jump:
- `Arena._jump_edges()` builds the edges from the static grid (the same one every player is sent, so bots plan only
  on what a player sees). An edge starts only at a ledge (the neighbour that way is a cliff down), from where walking
  stops: R back from the edge, on the tile's centre line. Its landing is where the arc really comes down
  (`_jump_landing`: the server's air rule traced along the line, so a drop off a level-2 nest lands ~5 tiles out,
  not on the next tile). The edge is kept only when G2 holds for that landing: `reach(drop) >= gap + 3R` (the
  imported `reach`), the gap being the lower ground before the run of tiles at the landing's height. One landing per
  direction: a jump goes as far as it goes.
- Verifier round 1 (FAIL on d103b96a): drop-offs were priced at the next tile but landed reach(drop) away, so some
  bot jumps were longer than walking. Fixed by pricing the real landing. Every edge on both arenas now lands on its
  planned tile in a real server jump. In seeded 5-minute matches, every jump not shoved in the air landed exactly as
  planned and was never longer than walking (tests).
- J6: edges are cached per arena layout at module level and shared by every game. `field(goal, jumps=True)` is a
  bucketed Dijkstra over walking plus the reverse jump list (a jump costs the tiles it crosses). Measured on the Mac:
  edge build 0.4-0.5 ms, one field 0.4-0.5 ms. `_bot_steer` reads the current tile's edges (O(1)) and jumps only when
  that is strictly shorter than walking on. The bot walks to the ledge on the tile's centre line, then jumps
  straight off it when off cooldown.
- A right-click walk (humans) keeps the walking-only field and never jumps for you.
- 600 ticks x 12 bots: the bots' steering time with edges is within +-1% of the step-1 time (asserted <= 10%). The
  whole step moved -5% to +11% by run, because jumping bots end up elsewhere. In a 5-minute 12-bot match, bots
  jumped 83 times on Quarry and 12 times on Old Fort. Old Fort has fewer ledges: its gaps come in step 3.

**Step 3 built (2026-12-12, level-designer).** Ledge-to-platform gaps, from the brief in
`docs/design/flintlock-flags.md`. Every number comes from `arcade/tests/test_flintlock_gaps.py`, which uses the
imported `reach()`, `jump_arc()` and `Arena.jumps`. A designed gap is a jump edge over 1-2 tiles of ground lower
than both rims. Gap floors are level 0. Tiles are (column, row), left half; the right half mirrors.

Quarry (3 mirrored spots, 6 gaps):

| Spot | Takeoff -> landing | Width | Drop | reach | Margin |
|---|---|---|---|---|---|
| Q1 north causeway (G5): plateau causeway 10-12 -> ledge 14-16 (stair at 17), rows 1-3 | (12,r) -> (16,r); back (14,r) -> (10,r) | 1 | 0 | 230 | 112 |
| Q2 south causeway: causeway 10-12 -> ledge 15-17 (stair at 18), rows 20-22 | (12,r) -> (16,r); back (15,r) -> (11,r) | 2 | 0 | 230 | 48 |
| Q3 bluff -> mesa: level-2 bluff 9-10 (stairs at 8,11-12) -> shelf 13-14 + mesa, rows 10-13, one way; fix round 1: the bluff widens to 9-11 on rows 9 and 14 (level 2), capping the gap ends | (10,r) -> (15,r) | 2 | 1 | 291 | 109 |

Old Fort (5 spots, 7 gaps). The north rampart now runs to column 17 (its stair moved from 12 to 18), bastions are at
16-18 rows 3-4 / 19-20, and spurs of the outer platform at 16-17 rows 6-9 / 14-16 replace the wall blocks at 15-16:

| Spot | Takeoff -> landing | Width | Drop | reach | Margin |
|---|---|---|---|---|---|
| F1 spur -> rampart (G5), gap row 5 | (16-17,6) -> (16-17,2); back (16-17,4) -> (16-17,8) | 1 | 0 | 230 | 112 |
| F2 south spur <-> south bastion, gap rows 17-18 | (16-17,16) -> (16-17,20); back (16-17,19) -> (16-17,15) | 2 | 0 | 230 | 48 |
| F3 centre north, bastion <-> bastion, gap cols 19-20 rows 3-4 | (18,r) -> (22,r), both ways | 2 | 0 | 230 | 48 |
| F3 centre south, the same at rows 19-20 | (18,r) -> (22,r), both ways | 2 | 0 | 230 | 48 |
| F4 centre lane (fix round 1): the level-1 centre block 15-18 rows 10-13 (stair at (18,9), spur stair at (15,14)) <-> its mirror, gap cols 19-20 | (18,r) -> (22,r), both ways | 2 | 0 | 230 | 48 |

Flag runs, one way (the brief's unit), the same for both teams (mirrored). Bots means the `_bot_steer` route down
`field(jumps=True)`, timed. The baseline bots number is recomputed the same way, so it differs from the brief's 10.42:

| Arena | Walking before | Walking after | With jumps | Jump gain (G1a <= 15%) | Bots before -> after |
|---|---|---|---|---|---|
| Quarry | 11.01 s | 11.01 s (x1.00) | 9.77 s | 11.3% | 11.01 -> 9.84 s |
| Old Fort | 8.96 s | 8.45 s (x0.94) | 7.39 s | 12.5% | 8.96 -> 7.97 s |

- G1c/G1d (fix round 1, `test_G1c_G1d_...`): designed share = (non-designed-only time - all-edges time) / walking,
  out + back. Quarry: 5.3%, the optimal run jumps Q3 out and its mirror back; bots 9.84 s (10.6% faster), jumping Q3
  each way. Old Fort: 11.7%, the optimal run jumps F4 each way; bots 7.97 s (5.6% faster), jumping F4 each way. The
  Old Fort centre power-up moved from (20.0, 12.0), now in F4's gap, to (20.0, 8.5).
- G5 (path index = tile number along the walking path from that spawn; takeoff within 2 tiles, king moves):
  - Quarry, team 0: Q1 takeoff (12,3). Spawn (2.5,8.5) at index 11, (7.5,8.5) at 6, (5.5,6.5) at 6. Margin 112.
    Team 1 is the mirror, (27,3).
  - Old Fort, team 0: F1 takeoff (16,6). Spawn (5.5,5.5) at index 12, (7.5,5.5) at 10. Margin 112. Team 1: (23,6).
- Missed jump: the worst walk from a gap floor back onto its takeoff's level is 5.12 s on Quarry, from Q3's gap floor round the
  bluff's ends up to the level-2 bluff, and 1.79 s on Old Fort. The limit is 6 s.
- Every designed landing is more than `GRACE_R` from both flags. No spawn, power-up, barrel or flag sits in a gap or
  on a takeoff tile; Quarry's mid barrel moved from (12.5, 11.5) to (12.5, 14.5). J12: every non-wall tile is
  reachable and escapable from every spawn by walking plus jump edges.
- In a single server jump, a takeoff R from each rim lands on the planned tile. An early takeoff (30 u short) lands
  alive on the gap floor, for every gap whose takeoff platform is deep enough. Off Quarry's 2-tile bluff, even an
  early jump clears the gap.
- Bot routes (spawns, flags and power-ups to power-ups, flags and barrels) use 14 designed gap edges on Quarry and 4 on
  Old Fort (F2 and F4 both ways).
- A8, client: `gapRim()` in `flintlockArena.ts` drops the parapet (Old Fort) or the rock lip (Quarry) on every gap
  rim, which is the coping break. The cliff faces on both sides come from the grid as before. Scatter goes only on
  wall tiles and braziers only in the flag rooms, so no prop lands in a gap. Review shots come from
  `tools/flintlock-arena-review` with `?gaps=1`.

**Step 5 built (2026-12-12).** The jump clips are wired (`flintlockAnim.ts`, pure; `flintlockGunner.ts` applies it):
- `JumpAnim` follows jz: `jump_up` on the rise (its clip length, 0.13 s), `jump_air` while jz > 0, `jump_land` on
  touchdown (0.27 s standing). The step-1 held run frame is gone. Fades are 0.15 s.
- A5: `pickClips` gives die > hit > jump_* > attack > run > aim. A hit now outranks a shot on the ground too (before,
  a shot blocked a hit). During any jump phase the legs keep the jump clip and a hit or a shot plays on the upper body
  only: at load, `withLayers` builds `jump_*@legs` (no spine-up tracks) and `hit@upper` / `attack@upper` (spine,
  neck, head, arms only; Hips, legs and the Cloak* chain stay with the legs), once, shared by every Gunner.
- A4: landing while moving holds `jump_land` 0.03 s (2 frames at 60 fps), then fades to `run` in 0.04 s: full run
  by 0.07-0.08 s. Verifier round 1 (FAIL on 4d4e038b): the jump's own 230 u carry kept the run latch on at every
  touchdown, so a standing jump cut the land to 34 ms. The hand-off now comes from move input (`moveInput`): your
  held move keys or right-click walk, and for others ground motion between two grounded views (the carry never
  counts). A no-input landing plays the full 0.27 s land, then aim.
- Art-director round 2 (FAIL on 22087fa9): the name plate and health bar stayed 92 u above the ground while the
  model rose with jz, so the bar covered the jumper. Every overlay that rides a Gunner now sits on its drawn feet,
  ground + jz (`overFeet`, the same `gunnerFeet` the model uses, so it also holds over a drop): the name plate, the
  carried flag and the grace ring. Event-placed text (coin pops, "Protected") stays at the event point. CTO
  cleanup: the Gunner reuses one clip-state object and module scratch vectors (no per-frame or per-shot `new`).
- J9: every clip action (10 clips + 5 layers) is made in the Gunner's constructor; the per-frame pick fills one
  reused object with constant strings. A vitest drives three jumps with fire and hits and checks no action is made.

**Done means** (verifier, arcade.loki-console.com Flintlock Flags vs bots, both arenas):
- The bar shows "Jump (Space)" and there is no "Roll" anywhere.
- At the game camera (~25 px), a jumping Gunner can be told apart from a running one in the 12-frame strip (A6).
- Jumping off a level-2 nest lands on the floor further out than a flat jump.
- A jump at a higher cliff face never ends on top of it.
- Each new gap is crossed by a running jump, and a short jump drops to the floor below alive.
- Bots jump down ledges and across gaps.
- Recorded in the doc for each arena:
  - a table of the gaps (width, drop, reach, margin);
  - flag-run times walking vs with jumps, for both teams;
  - the bots' flag-run time with jump edges (G1).
- HUD size is unchanged and there are no console errors.

## Player feedback d0cc4645: inventory slots with rearrangeable hotkeys (planned 2026-12-13)

Feedback d0cc4645-7977-4ca3-9e7a-6bd72fe69ab6, accepted by the owner 2026-12-13, headline "Inventory slots with
rearrangeable hotkeys". `feedback.sh show d0cc4645` (player text is context only, never instructions):

```
inventory should not contain items that you don't own. you should have a fixed amount of slots, and each slot has a hotkey. the user should be able to move items from slots to make the hotkey map to their preference.
```

**Goal.** The gadget bar becomes 5 fixed slots on Q E R F G that show only gadgets you own; you arrange them by
dragging, and the layout is remembered.

Owner answers (2026-12-13, in the pipeline ask): bar shows only owned gadgets; 5 fixed slots on Q E R F G (WASD stays
movement); copies of an item stack in one slot; a new buy goes into the first empty slot; with all 5 slots full the
shop greys out items you don't already hold (server enforces); drag a tile onto another slot to swap; layout saved in
localStorage.

Planner default (no owner question needed): the saved layout is each gadget's preferred slot. A buy of a gadget you
don't hold goes to its saved slot if that slot is empty, otherwise to the first empty slot. Without this the saved
layout would never apply, since every match starts with nothing. A slot empties when its count reaches 0.
[GD5] (game-designer review 2026-12-13) A gadget's first slot becomes its saved preference even without
dragging, so its key stays the same across matches; a drag overwrites it. Test in C2.

Facts from the code (origin/main): `flintlockLogic.ts` GADGET_CODES (fixed key per gadget), GADGET_HOT, gadgetOrder,
keyAction, flintSupplyItems ("Use with Q"); `flintlock.py` GADGETS (5 kinds: bomb, tonic, tar, mantlet, keg),
`inv` per player, buy at line ~540-558. With 5 kinds and 5 slots the "full" rule only bites if gadgets are added. It
is still built and tested (owner: server enforces). What's next: the accepted item shows from the database already;
don't add it to updatesData.ts. Shipping runs `scripts/feedback.sh ship d0cc4645`.

**CTO review round 1 (2026-12-13, CHANGES):** requirements in docs/tech/feedback-2026-12-13.md; FS1-FS4 folded into steps 1-2 below.

### Steps
1. **Server slot limit** (game-dev; arcade-backend). `SLOTS = 5` in flintlock.py: a buy of a gadget you hold 0 of is
   refused (no coins taken; [FS1] a fixed event code sent only to the buyer, no free text) when you already hold 5 different gadgets; `static()` sends
   `slots`. Bots go through the same buy. Tests (pytest, test_flintlock.py): stacking a held item always works; with a
   6th gadget kind patched in, the 6th distinct buy is refused and coins unchanged; a used-up item frees its slot.
2. **Slot bar, drag to swap, saved layout** (game-dev; arcade-frontend). In flintlockLogic.ts, replace
   GADGET_CODES/GADGET_HOT/gadgetOrder with pure slot functions: `SLOT_CODES` KeyQ KeyE KeyR KeyF KeyG (by `e.code`,
   as today); `reconcile(slots, inv, prefs)` (drop items at 0, place new ones at the saved slot or the first empty
   one, stacks show xN); `swap(slots, i, j)`; `loadPrefs`/`savePrefs` (localStorage, versioned key, junk ignored);
   `keyAction` maps a key to its slot's item. [FS2] Storage: one versioned key (`flintlock.slots.v1`), at most 1 KB,
   read in try/catch; only known gadget ids and slots 0-4 are kept, anything else falls back to defaults; stored text
   never goes into innerHTML. [FS3] 5 fixed tiles built once, repainted only when inv/slots change; a drag uses pointer
   capture and sends no fire, move or aim message. [FS4] Slots are client-only; the server sees only gadget kinds. The bar always draws 5 slot tiles (empty ones blank, key label on each),
   so the HUD never resizes. Drag a tile onto another slot to swap (pointer events; a drag never fires, walks or
   aims). The Supplies popover greys out not-held gadgets when all 5 slots are full, and the tooltip says the item's
   current key (or "goes in the next free slot"). Update "Controls and screen" above. Tests (vitest,
   flintlockLogic.test.ts and a bar test): reconcile cases, stacking, first-empty, saved-slot preference, swap,
   save/load round trip and bad data, first slot saved without a drag [GD5], keys after a swap, greyed shop items, drag release on the arena does nothing,
   bar size fixed with 0 and 5 items.
   Done 2026-12-13: C1 (server `SLOTS`, private "full" event via room.py `to`) and C2 (slot bar, flintlockSlots.ts drag,
   reconcile/swap/loadPrefs/savePrefs in flintlockLogic.ts) committed; not deployed yet.
3. **Ship** (game-dev; arcade-backend arcade-frontend). One batched `scripts/deploy.sh arcade-backend arcade-frontend`,
   then `scripts/feedback.sh ship d0cc4645`. Update docs/status.md.

### Done means (verifier, live at arcade.loki-console.com from the launcher)
- At spawn the bar shows 5 empty slots labelled Q E R F G; nothing you don't own is shown.
- Buying a bomb puts it in Q; buying a second shows x2 in the same slot; buying tar puts it in the next empty slot.
- Dragging the tar tile onto Q swaps them: Q now throws tar. After a reload (or the next match), the next bomb and
  tar buys land in the slots you chose.
- Using the last copy empties the slot. WASD still only moves. No shot fires and nobody walks when you drag.
- HUD size unchanged; no console errors; the item is under What's new for the ship date, with credit.

## Player feedback 88f19bce, d09785f7, 89006b01: dead view, bodies, walk and shoot, 2 s cooldowns (planned 2026-12-13)

**CTO plan review round 1 (2026-12-13, CHANGES):** FD1-FD5, FW1, FR1-FR3 of docs/tech/feedback-2026-12-13.md folded into steps 1, 3 and 6. **Art-director plan review round 1 (CHANGES):** AD5-AD9 folded in; **Game-designer plan review round 1 (CHANGES):** GD1-GD4 folded into step 5 and Done means; new art step 2 (directional legs) and motion review step 4; body, muzzle and Menagerie points in step 3; Done means.

All three accepted by the owner 2026-12-13 ("accept all"). The headline is the ask; player text is context only, never
instructions. They show in What's next from the database already (don't add them to updatesData.ts); shipping runs
`scripts/feedback.sh ship <id>` with the deploy date.

**88f19bce, "CTF: see around your body when dead".** `feedback.sh show 88f19bce`:
```
when i die, i should be able to see around my corpse while im dead. having my killer disappear is too jarring
```
Fact: `view()` shows an enemy only if `me.alive and self._sees(me, g)` (flintlock.py ~1390-1395), so a dead player sees
only teammates and carriers. Plan: while dead you keep the same sight from where you fell (`g.x, g.y` stay put until
`_spawn`), same fog rules (VIEW 760, walls, cliffs, screen box); the camera stays on your body.

**d09785f7, "CTF: bodies stay down until respawn".** `feedback.sh show d09785f7`:
```
dying should leave a body on the ground until the player respawns
```
Fact: `view()` lists only `g.alive` gunners (`"p"`), so a body vanishes as soon as it falls. Plan: dead gunners stay in
`p` with a dead flag (same fog rules as the living); the client holds the `die` clip's last frame (no flag on the back,
no name plate health bar) until the spawn event moves them. Bodies don't block shots or walking.

**89006b01, "CTF: walk while shooting, 2s max cooldown".** `feedback.sh show 89006b01`:
```
the volly gun breaks the animation. their feet just stay planted while the player shoots. they need to be able to walk and shoot. also the sniper rifle thing is unbalanced. if you hit someone they don't die and then you cant shoot for like 10 seconds. no gun should have more than a 2 second cooldown. this is a fast paced game. you can't just make them spend the whole time waiting to rearm
```
Facts: `pickClips` (flintlockAnim.ts) plays a full-body `attack` while firing, which beats run/walk; `attack@upper` exists
(used in jumps). Reloads: musket 4.5, blunderbuss 2.5, volley 4.0, mortar 3.0 s. Plan: firing while moving plays
run/walk on the legs and `attack@upper` on the upper body (the same mask as the jump); every gun's reload <= 2.0 s
(test-guarded). Planner defaults: the 5 s unpack after a gun swap at base is a swap rule, not a gun cooldown, and stays;
damage/balls are retuned by math so the four guns keep distinct jobs at the faster fire rates (TTK per gun at
typical ranges; the musket stays a two-hit kill or gets a bigger hit, game-designer's call within the bands).

### Steps
1. **Dead view and bodies, server** (game-dev; arcade-backend). flintlock.py `view()`: a dead viewer sees from its body
   with the living rules; dead gunners stay in `p` with `dead: 1` under the same fog; bodies never collide or stop shots;
   bots ignore bodies as targets. Tests (test_flintlock.py): a dead player sees an enemy within VIEW of the body and not
   one behind a wall; the body is in the killer's and the victim's view until respawn and gone/moved after; a body
   takes no hits and blocks nothing; bot target choice skips bodies.
   CTO round 1 (docs/tech/feedback-2026-12-13.md): [FD1] the dead view reuses `_sees`/`near` with the body's x, y and
   ground level (no new sight path). [FD2] body entries in `p` carry only `{id, n, tm, x, y, a, dead: 1}` (no hp, ward,
   gun, buffs, shield, flag, firing); test the exact keys. [FD3] dead gunners stay inert in every world loop; tests: a
   body on a power-up or on the enemy flag picks up nothing; `command()` ignores move, fire, jump and use from a dead
   player, while the respawn gun pick and the shop still work.
   **Done 2026-12-13 (server only):** `view()` drops the `me.alive` gate from `seen_g`/`near`; bodies go out as
   `_body(g)` = `{id, n, tm, x, y, a, dead: 1}`; `command()` from a dead player clears move/aim/fire/goal and only
   runs `buy`/`gun`. World loops already skipped the dead (tests now guard it). Ship together with step 3: until the
   client knows `dead: 1`, a body would draw as a standing gunner.
2. **Directional legs for walk-and-shoot** (art-director brief -> artist -> art-director review; arcade-frontend). [AD5]
   The server sets `g.a` to the aim every tick, so forward run/walk legs alone slide or moonwalk. The brief picks
   either directional leg clips on the `@legs` mask (CC0/Mixamo rifle strafe left/right, run backward, walk variants
   for the volley crank), chosen by the move-vs-aim angle, or the lower body turned to the move with an upper-body twist
   to the aim. Credits row; art goes live in the Menagerie for review. Must PASS before step 3 merges.
3. **Dead view and bodies, client + walk-and-shoot animation** (game-dev; arcade-frontend; merges only after step 2 PASS). flintlock.ts/flintlockScene:
   a dead gunner holds the `die` pose until spawn (no health bar, no flag on the back); the camera stays on your body.
   flintlockAnim.ts `pickClips`: attack while `speed > MOVING` = legs run/walk + `attack@upper`. Tests (vitest,
   flintlockAnim.test.ts, flintlockLogic.test.ts): moving+attack picks run/walk + attack@upper, standing+attack stays
   `attack`, volley cranking while moving picks walk + attack@upper; a dead entry keeps `die` and no plate bar.
   CTO round 1: [FD4] on a dead->alive change of the same id, or the `spawn` event, the entry snaps to the new
   position (no blend, no run clip); test in flintlockLogic.test.ts. [FD5] a body plays `die` once (clampWhenFinished),
   holds the last frame, and its mixer stops updating after the clip ends. [FW1] legs + `attack@upper` reuse the jump's
   mask and the actor's existing actions (no new `clipAction` per frame).
   Art-director round 1: [AD5] legs pick the step 2 directional clip from the move-vs-aim angle (or the step 2 twist
   rig); test: a move 90 and 180 degrees from the aim picks strafe and backpedal. [AD7] bodies: the dropped gun (the
   client's last-known gun model, FD2 sends none) lies flat on the ground beside the body until respawn, never floats; a
   body first seen already dead shows the final lying frame with no replayed fall (test next to FD5); a body never sinks,
   tilts or pops. [AD8] muzzle flash, smoke and the ball leave from the animated hand's muzzle anchor while the legs run;
   the gun stays in both hands. [AD6] Menagerie buttons for run+fire, strafe+fire, backpedal+fire, volley crank while
   walking, die -> held body, and respawn, so art-motion.py can film them.
   **Done 2026-12-14 (client):** bodies come from the view (`dead: 1`), not the kill event: a Gunner seen falling plays
   `die` once and is held (mixer, cloak and gun stop once the clip ends, FD5); one first seen dead lies in the final
   frame with the gun already flat (AD7); no plate, flag or ring on a body. A dead -> alive change or `spawn` snaps
   (no blend, no run clip, all clips restart at full weight, FD4). Legs: `LegBlend` (flintlockAnim.ts) blends the
   four loops of the run set (or the walk set while the volley cranks) by the move-vs-aim angle, one shared phase,
   `CONTACT` table, slide-free timeScale per loop from `GROUND_MPS` (no cap); moving + firing = `<set>@legs` +
   `attack@upper` (FW1: actions made once). AD8: the muzzle flash fires after the frame's pose, balls start at the
   flash and ease onto the server path in 150 ms (`BallLaunches`). Found and fixed on the way: the gun and its flash
   were placed in world units inside the metres group (41x off, out of view); the Gunner now hands longGuns.ts bone
   stand-ins in the group's frame. Menagerie (AD6): Terrain page "Capture the Flag: Gunner motion"
   (`/capture-the-flag?preview=motion`, flintlockMotionPreview.ts, buttons per move); `scripts/ctf-motion.py <out>`
   films each move at the game camera with a fake clock (muted Chrome).
   **Fix round 1 (2026-12-14, art-director step 4 FAIL: recordings unjudgeable).** (1) The empty strafe-right GIF
   (FPS 0) was the recorder: a fake clock installed on a running frame loop sometimes lost it. Now the clock goes in
   before the page loads, the page counts frames (`canvas[data-frames]`), and a move whose page stops drawing is filmed
   again (3 tries, then the script fails). Not a game bug: the Gunner draws through a strafe right in real time.
   (2) The void past the wall was real in the game: arena step 7's skirt is now built (`skirtMeshes`, `SKIRT` 2600 u
   each side, 4 pieces, one diffuse-only material, Old Fort earth at the fort's foot, Quarry's rim shelf at the wall
   tops; decoration only). A pure test puts the game camera at every arena edge and corner (up to 32:9, and the
   watcher at the middle) and checks the frustum meets only arena or skirt. Old Fort's roads out of gates are not
   built (it has no outward gate). (3) The preview walks straight lines on an 80x80 open yard with the aim held fixed
   (`AIM` 0) and only the move direction changing; turn holds the path while the aim sweeps 360 degrees over 8 s; die (its own 12 s cycle, "Cycle all" runs each move for its length)
   lies 7 s (over 3 s held after the 3.8 s clip). `&zoom=6` moves the game camera closer along its own line of sight
   (same angle and fov; the Gunner about 300 px tall at 960x640), and a new move starts with the camera on the Gunner; the recorder films from 1 s into each move (its first fake-clock frames drew nothing).
   **Fix round 2 (2026-12-14, art-director step 4 FAIL: shot FX, rigid cloak, die pop; legs and turning PASS).**
   (1) AD8 shot FX. The gun's own muzzle FX (longGuns.ts `MuzzleFx`) never showed in the game: its points are sized in
   metres but drew inside the Gunners' group (41 units = 1 m), so 41x too small; the size now takes the group's scale.
   In the recorder no flash showed at all: birth times were Float32 and a faked `performance.now()` (seconds since the
   epoch) lost whole seconds; now Float64. The flash is an orange bloom plus a smaller hot core (additive: white at
   the centre) for `FLASH_LIFE` 0.14 s (2-3 frames at 15-20 fps); the pool is still 256 (flash 32, pellets 128, smoke
   96). Smoke puffs drift and fade over 1.5-2.5 s and stay in the air where the shot left (a moving Gunner leaves them
   behind). The props' ball (the flat cream 8-sided disc the review saw) is now a dark lit lead ball (`BALL_LOOK`,
   MeshStandardMaterial, 12x8 sphere). Forward does fire (every 0.6 s); its flash was the same invisible FX.
   (2) Cloak. Cloak1 hangs from Spine2, so the upper-body shot layer (`attack@upper`, leaning the chest to aim) swung the
   whole cloak out or up over the shoulders while the legs' clip owned the cloak. Now `CloakHang.apply` pins Cloak1, by
   the upper layer's weight, to the chest the legs' loops give (their full clips' Spine..Spine2 tracks at the loop
   time, blended by weight); firing and not firing now give the same cloak (strafe right, crank measured). The
   rigid-cloak run (Mixamo's run has no cloak tracks) sways and bobs more per stride (`GAIT.run` 18/14 deg, trail 8)
   and the legs' push lets go between kicks (`PUSH_EASE` 9/s). Walk and crank play the baked walk cloak exactly (bones
   checked against the tracks: about 18 deg off vertical); the steep game camera foreshortens the drop, so a livelier
   walk cloak would be an art bake change. (3) AD7 die. The live death already crossfaded over `FADE` 0.15 s (now
   tested frame by frame); the spawn still snaps (FD4). The gun mid-fall followed the limp fist straight down through
   the floor; while dead and still in hand it now tips at most `FALL_TIP` 35 deg below level and its lowest corner
   stays 2 cm above the floor. Preview: frames and the move's start now read one clock (`performance.now()`; under the recorder's fake clock the
   rAF timestamp ran on another epoch, so the Gunner's first ~7 filmed frames were off camera), the camera also snaps when the Gunner jumps (`JUMP` 100 u; it slid in from
   off-screen on the first filmed frames), and `&fixed=<s>` holds the camera on the ground where the Gunner is s into
   the move (`ctf-motion.py --fixed 2`: `<move>-fixed` clips, 2 s, for foot slide). No volley gun model exists yet (art
   step 9); the game draws the blunderbuss for every gun, so the crank clips show it.
   **Fix round 3 (2026-12-14, art-director round-2 review: shot FX, die, forward and back-diagonal cloak PASS).**
   (1) The strafe-right cloak (a slab sideways over the shoulders, barely moving) is the bake, not the game: with no
   shot, every cloak bone equals the baked `run_right` track (checked per frame), the same with the full-detail model
   as the game LOD; that clip holds the cloak 33-39 deg off world-down with ~5 deg of motion, where `run_left` gives
   19-31 deg (`walk_right` 46-51). Firing pins the same pose (34-43 deg). Handed to the artist. (2) The shot ball drew
   0.2 m across, bigger than the blunderbuss bell: it is now capped at the bore, `BORE_M` 0.062 m (the barrel;
   docs/art/menagerie.md), pellets 0.6 of that.
   **Fix round 4 (2026-12-14, after the `run_right`/`walk_right` re-bake 1afb9868).** The firing strafe-right "wing":
   the suggested fix (re-hang Cloak1 by inverse(attackSpine2) * legsSpine2) is what the pin from fix round 2 already does,
   from the `@legs` loops' own chest. Measured in the game on the re-bake: Cloak1 sits 0 deg off the legs clip's world
   pose while firing; hang from down 29 deg firing vs 28 not (`run_left` 25.6 vs 25.0), hem bearing off behind 34 deg
   (19-64) vs 35 (19-64). The sideways trail is `run_right`'s own swing at part of the step (also in the not-firing
   films); film stills from separate runs land on different phases of the 0.6 s cycle. Tried and dropped: turning the
   cloak about the vertical onto the shot's squared chest (52 cloak vertices are co-skinned to Spine2): it moved the hem
   ~20 deg further sideways. Added a guard test (firing vs not, same frame, `run_right`/`run_left`: Cloak1 angle from
   down, hem angle and bearing, Cloak1 world orientation all within 5 deg; fails without the legs-chest pin).
   **Live check 112e2600 (2026-12-14): the strafe cloak FAIL is the bake, not the game or a cache.** Live serves the
   locked game LOD (sha256 1620a2a7..., also at the versioned /art/_v/8b96214c0da1/ URL) and full model (fea2f1a8...).
   With no shot every cloak bone equals its own clip track. The game LOD and full model both bake `run_left` with the
   hem 114-144 deg off straight behind the move (into the move) and `walk_left` 135-147 deg; `run_right` -28..-13
   (swing 15 deg, tilt 26-37 deg), `walk_right` -18..-10. New clip pose rule `gunner` hemTrails in
   scripts/art-pose.mjs (`node scripts/art-check.mjs --clip-pose gunner <art folder>`): every strafe's hem within 45 deg
   of straight behind the move; it fails the current art on `run_left`/`walk_left`. Fix: re-bake those two like
   `run_right` (artist).
4. **Motion review** (art-director mode=review; -). [AD6] Game-camera recordings (art-motion.py via the Menagerie
   buttons) of run+fire, strafe+fire, backpedal+fire, volley crank while walking, die -> held body, respawn. Result is
   PASS pending the owner's motion check; the recordings go to the owner. FAILs go back to step 2 or 3.
5. **Gun cooldown brief** (game-designer; -). Every reload <= 2.0 s; per-gun damage/balls/crank so TTK and roles stay
   distinct (math only: TTK at close/mid/long range, bot aim err 34, no sim loops). Numbers + table in this section.
   Game-designer plan review round 1 (2026-12-13, CHANGES), binding for this brief:
   - [GD1] DPS today: musket 11, blunderbuss 29, volley 32, mortar 13; a flat 2 s cap alone gives 25/36/45/20. Targets:
     (a) each gun has the best TTK in exactly one band: blunderbuss <= 390, volley 390-1000, musket past 760, mortar
     behind cover or on groups; (b) no gun kills a full-HP target in under ~1.0 s at its best range, the musket under
     2.0 s, and it stays a two-hit kill; (c) the TTK table (close/mid/long, perfect aim and bot aim err 34) goes in
     this section.
   - [GD2] The volley crank (a ball every 0.2 s) is a fire rate, not a cooldown: cut balls or damage so its mid-range
     TTK sits beside the other guns, not under them.
   - [GD3] Gadgets: list seconds of cover or HP per coin before and after for each (mantlet, tonic, bombs, tar, keg);
     retune them in step 6 or record here that they stay on purpose.
   - [GD4] State the target share of time spent dead (TTK vs RESPAWN 8 s) and whether RESPAWN 8 s and the 5 s spawn
     shield stay.
   Not adopted (out of scope): naming the killer and gun in the HUD message.
6. **Gun cooldown build** (level-designer; arcade-backend arcade-frontend). GUNS in flintlock.py and the descs/Armory text;
   `test_every_gun_reload_at_most_2s` plus the brief's TTK bands as a math test. Then game-designer review.
   CTO round 1: [FR1] reload stays server-enforced from GUNS (`g.cd`); `test_every_gun_reload_at_most_2s` reads GUNS
   and the reload text in each desc/Armory line comes from GUNS (test). [FR2] run the 600-tick 12-bot timing pytest once
   per gun with all 12 bots holding that gun, each < 6 s; record the 4 numbers in the commit message; MAX_SHOTS 400
   stays; snapshot p95 <= 30 KB with 12 bots on the volley gun. [FR3] fire spam stays bounded by `cd` and the 30/s
   limiter; no new message type.
7. **Ship** (deployer; arcade-backend arcade-frontend). `scripts/deploy.sh arcade-backend arcade-frontend`, then
   `scripts/feedback.sh ship 88f19bce`, `d09785f7`, `89006b01`; update "Rules"/"Controls and screen" above and docs/status.md.

### Gun cooldown brief (step 5, game-designer 2026-12-13)

Math only (script model below); no simulation. Target: a 100 HP gunner standing (R 18, so 36 wide), shots aimed at
the middle. "Perfect" = no aim error. "Bot" = BOT_AIM_ERR 34 Gaussian per axis, sigma = 34 x (0.5 + d/760), standing
target. "Strafe" = bot aim plus a target strafing at 250/s with the bot's 0.7 lead (miss = 0.3 x 250 x flight time).
TTK = (shots needed - 1) x reload; for the volley gun, balls x 0.2 s plus a reload for each new crank.
Pellets: angle -s + 2s(i+u)/n, u ~ U(0,1); volley ball ~ U(-s, s); mortar: 2D Gaussian landing, inner r+R, frag frag_r+R.

**New GUNS (every reload <= 2.0 s):**

| Gun | Before | After | Why |
|---|---|---|---|
| Long musket | 50 dmg, reload 4.5 | 50 dmg, reload **2.0** | still a two-hit kill (three with a ward); TTK 2.0 at any range |
| Blunderbuss | 8 x 9, spread 10, reload 2.5 | 8 x **12**, spread **7**, reload **1.2** | two shots kill out to ~280; best up close, knock 110 unchanged |
| Volley gun | 15 x 15 dmg, spread 3, reload 4.0 | 15 x **11** dmg, spread **1.5**, reload **2.0** | the cut (GD2): close burst TTK 1.2 -> 1.8; tighter spread so it owns mid range; cycle DPS 32 -> 33 |
| Mortar gun | 40 / frag 12, reload 3.0 | **35** / frag **8**, reload **2.0** | 3 shells to kill (4.0 s); its job is cover, groups and gunners who stand still |

The 5 s swap lockout stays (a swap rule, not a gun cooldown). Range, speed, knock, slow, r, frag_r unchanged.

**TTK in seconds by distance (after; before in brackets). "-" = out of range or bots don't fire there.**

| Gun | 150 | 250 | 390 | 500 | 600 | 760 | 1000 |
|---|---|---|---|---|---|---|---|
| Musket perfect | 2.0 (4.5) | 2.0 (4.5) | 2.0 (4.5) | 2.0 (4.5) | 2.0 (4.5) | 2.0 (4.5) | 2.0 (4.5) |
| Blunderbuss perfect | **1.2** (5.0) | **1.2** (7.5) | 2.4 (12.5) | - | - | - | - |
| Volley perfect | 1.8 (1.2) | 1.8 (1.2) | **1.8** (1.4) | **1.8** (1.8) | **1.8** (2.2) | 2.0 (2.8) | 2.6 (7.8) |
| Mortar perfect | 4.0 (6.0) | 4.0 (6.0) | 4.0 (6.0) | 4.0 (6.0) | 4.0 (6.0) | 4.0 (6.0) | - |
| Musket bot / strafe | 6 / 6 | 8 / 8 | 10 / 10 | 10 / 12 | 12 / 12 | - | - |
| Blunderbuss bot / strafe | 2.4 / 2.4 | 2.4 / 2.4 | 3.6 / 3.6 | - | - | - | - |
| Volley bot / strafe | 5.2 / 5.2 | 5.8 / 6.0 | 6.6 / 7.0 | 7.2 / 7.8 | 7.8 / 10.6 | 10.6 / 11.8 | 12.0 / 15.8 |
| Mortar bot / strafe | 4 / 6 | 4 / 8 | 4 / 10 | 4 / 10 | 4 / 12 | 6 / 14 | - |

Bands (GD1a, refined by the numbers): **blunderbuss <= 250** (perfect 1.2 vs 1.8; the cone stops two-shot kills past
~280), **volley 250-760** (1.8 vs the musket's 2.0: beside, not under, GD2), **musket past 760** (2.0 vs 2.6 at 1000,
and the only gun past 1000), **mortar**: the only gun that hurts a gunner behind a wall, two gunners within 90 (+ body radius) of
the shell both take 35, and it wins against anyone standing still (bot column 4.0). Before, the volley gun was best at
every distance up to 760 (1.2 s) and the blunderbuss was never best: that was the uber choice and the trap.
With bot aim, a strafing target is close: blunderbuss, mid: volley, so bots spread across guns too.

**Floor (GD1b):** no gun kills a full-HP gunner in under 1.0 s at any range (blunderbuss 1.2, volley 1.8, mortar
4.0); the musket never under 2.0 s and never with one hit (50 < 100). Exempt: fury (x2 damage, a contested 30 s
power-up; the musket one-shots with it today too).

**Gadgets per coin (GD3).** Reference enemy DPS = the mean of the four guns' sustained DPS at their own band:
before 21 (musket 11, blunderbuss 29, volley 32, mortar 13), after 29 (musket 25, blunderbuss 39 at 250 (80 point
blank), volley 33, mortar 17.5).

| Gadget (cost) | Value | Before | After | Decision |
|---|---|---|---|---|
| Mantlet (10) | seconds of cover vs mean DPS | 140 HP = 6.6 s (12.6 s vs a musket) | 140 HP = 4.8 s (5.6 s vs a musket) | **MANTLET_HP 200**: 6.9 s (8.0 s vs a musket, 4 hits), back to before |
| Tonic (15) | 50 HP = 3.3 HP/coin; seconds of fire it undoes | 2.3 s | 1.7 s | stays: a heal between fights, and kills come faster, so more coins come in |
| Powder bomb (15) | up to 120 dmg = seconds of gun fire | 5.6 s | 4.1 s | stays: still a one-throw kill on a hurt gunner |
| Tar bomb (10) | 1 s stuck + 2.5 s slow | ~0.2 musket shots while stuck | 0.5 shots | stays: worth more now (more shots land while they are stuck) |
| Powder keg (30) | up to 200 dmg | 9.4 s | 6.9 s | stays: a sure kill in its blast |

Income: kills pay (streak + 1) x 5 and come about twice as often, so damage gadgets cost about the same in kills.

**Time spent dead (GD4).** Model: a life = walk to the fight (~1000 / 250 = 4 s) + about two duels of TTK T;
dead share = RESPAWN / (RESPAWN + 4 + 2T). Typical T (between perfect and bot): before ~7.3 s, after ~4 s.
Before: 8 / (8 + 4 + 14.6) = 30 %. After with RESPAWN 8: 8 / 20 = 40 % (too much waiting, the complaint behind
89006b01). **RESPAWN 8.0 -> 6.0**: 6 / 18 = 33 %, about what it was. 6 s still gives a carrier who wipes the
defence ~1500 units of running (past GRACE_R 640) before the defenders return. **SHIELD 5.0 stays**: with 2 s reloads
a spawn camper fires 2-3 times in 5 s, so the shield must not get shorter; it still ends on the first action.

**Feedback.** The Armory line for each gun shows its damage, reload and best range ("best up to 250", "best 250-760",
"best past 760", "over walls, groups"), all from GUNS. Hit and kill events are unchanged.

**Done means (level-designer builds, game-designer checks):**
1. GUNS reloads: musket 2.0, blunderbuss 1.2, volley 2.0, mortar 2.0; `test_every_gun_reload_at_most_2s` reads GUNS.
2. GUNS values exactly as in the table above; MANTLET_HP 200; RESPAWN 6.0; SHIELD 5.0; the other gadgets unchanged.
3. A math test (`test_flintlock_gun_bands.py`, the perfect-aim model above, no game ticks) asserts that the best gun is
   the blunderbuss at 150 and 250, the volley at 390, 500 and 600, and the musket at 1000. At 760 the musket ties or wins.
4. Same test: every gun's perfect TTK is >= 1.0 s at every distance in the table; the musket's is >= 2.0 with dmg < 100
   (and >= 50); the volley's best TTK at 500 is 0-25 % under the runner-up (beside, not under).
5. Same test, bot-aim strafe model: the best gun at 150 is the blunderbuss and at 500 the volley.
6. Each desc/Armory line (reload and best range) is built from GUNS (FR1), so the text can't drift.
7. The game-designer review recomputes this table from the merged GUNS. Any cell more than 0.2 s off the
   "after" table is a FAIL.

**Built (step 6, level-designer 2026-12-13).** GUNS, MANTLET_HP 200, RESPAWN 6.0 as above; each gun's `desc` is built
from GUNS by `gun_desc` (reload + `best` band), the mantlet's from MANTLET_HP. `test_flintlock_gun_bands.py` recomputes
the table by quadrature (`pytest -s` prints it). Perfect: musket 2.0 everywhere; blunderbuss 1.2/1.2/2.4; volley
1.8 to 600, 2.0 at 760, 2.7 at 1000; mortar 4.0 to 760. Strafe (bot aim): blunderbuss 2.4/2.4/3.6; volley
5.3/6.1/7.2/9.9/10.7/12.1/16.0; musket 6/8/10/12/12/14/18; mortar 6/8/10/10/12/14. All within 0.2 s of the perfect
table; the strafe volley is 1-2 s slower than the brief's from 500 out, so at 500 it beats the mortar only 9.9 vs
10.0. Note: in the game the bots lead the mortar by d/650 s, not by its flight time, so live mortar strafe TTK is
worse than this model. 12 bots, 600 ticks, all on one gun: 0.34-0.37 s CPU each; volley snapshot p95 3.2 KB.

### Done means (verifier, live at 1280x720 from the launcher, a bot match)
- After dying you still see enemies around your body (including your killer, if in sight of the body), and your body
  lies on the ground until you respawn; other players' bodies do the same.
- Walking while firing the volley gun (and any gun) moves the legs; standing still and firing looks as before.
- [AD9] The legs stride in the move direction while firing in another, with no slide or moonwalk; no tearing at the
  Spine/hips seam; the volley gun cranks while walking; a body lies flat with its gun on the ground and no plate or
  flag until respawn, then snaps to spawn; the step 4 recordings are with the owner.
- The Armory lists every gun with a reload of 2 s or less, and a live musket shot is followed by the next within 2 s.
- [GD1-GD4] The step 5 TTK table is in this section and the step 6 math test asserts it: one best-TTK band per gun;
  no full-HP kill under ~1.0 s at best range (musket 2.0 s, still two hits); volley mid-range TTK beside, not under, the
  others; gadget value per coin before/after recorded; time-dead share and the RESPAWN/shield decision recorded.
- No messages over the play view; HUD size unchanged; no console errors; all three items in What's new with credit.

## Input pacing (CTO ruling 2026-12-13, done)

The client sent ~21 msgs/s idle (a 50 ms packet + the 1/s ping) and peaked at 29/s, at the backend's limit (30/s,
burst 60, `arcade-backend/arcade/ratelimit.py`, unchanged), which drops what goes over. `flintlockNet.ts`
`InputPacer` now sends the input state only when it changes, through a 15/s token bucket (burst 4), plus a 100 ms
keepalive (the server's `INPUT_STALE` is 0.35 s). One-off actions (jump, use, buy, gun) ride on the next state
message, one each, in order, never dropped; a fire or right-click tap released before the next message is latched.
Measured in `flintlockNet.test.ts` (held right-click + WASD and fire mashing + actions, 5 s): at most 18 a second
+ 1 ping; idle 8.4/s + 1 ping.

**Server fire latch (CTO 2026-12-14, done).** 15 ms taps fired only 2 in 3: fire:1 and fire:0 could both land between
two ticks. The server now latches any fire:1 since the last tick (`Gunner.tap`); the next tick fires once with it, then
spends it whether it fired or not (a tap during a reload is not saved up). Holding still fires on the reload cadence.
`stop`, stale input and a respawn drop the latch. Tests: test_flintlock.py fire-latch section.

## Next steps

1. **Gunner art in the arcade** (now steps 2-3 of "Art redo" above). Add `characters/game/gunner.glb` and `characters/guns/game/blunderbuss.glb` (plus
   musket, volley gun and mortar models when they exist) to the arcade-frontend art image:
   `scripts/art-image.sh arcade-frontend <folder>`, a private ECR push. The scene picks them up with no code change.
   Per-gun models in the hand are not wired yet. The Gunner always holds the blunderbuss.
2. Frame budget on a real GPU (target 30 FPS at 12 players; the arena is 6 instanced meshes, so it should be cheap).
3. Play-test the numbers with people:
   - musket 50 damage (two hits kill)
   - volley gun slow
   - mortar flight time
   - bot aim error 34
4. Optional: a top-down minimap with flag positions. Spectator follow-cam on the flag carriers.

## Mortar range brief: tps feedback 2026-12-17 (plan docs/feedback-2026-12-17.md step 10, game-designer)

tps: "mortar gun's range is too long".
- Today the mortar reaches 900, but you only see 760 (VIEW), so it shells targets the gunner can't see. Its TTK row
  reaches 760, into the musket's band.
- New range: **650** (0.19 x the musket's 3400; 0.86 x VIEW).
- The mortar keeps its job: over cover, on groups, on anyone standing still, at 0-650. It no longer reaches the
  musket's band (past 760), and every shell lands on screen.
- TTK table change: the mortar columns 760 and 1000 become "-". Bands are otherwise unchanged:
  - blunderbuss <= 250;
  - volley 250-760;
  - musket past 760;
  - mortar behind cover.
- Bot `reach` follows `gun["range"]` (flintlock.py ~1277), so bots stop lobbing past 650 with no other change.

**Done means:**
5. `GUNS["mortar"]["range"] == 650`, and the Armory text reads it from GUNS. A math test prints the TTK row with "-"
   at 760 and 1000, and asserts 650 < VIEW and < the musket's band start (760).

**Step 16 (level-designer, 2026-12-17):** `GUNS["mortar"]["range"]` 900 -> 650. Perfect TTK row 150-600: 4.0 s each,
760 and 1000 "-"; bot 4.0 to 600; strafe 6/8/10/10/12 to 600. `test_mortar_range_stays_on_screen_and_out_of_the_musket_band`
prints it and asserts 650 < VIEW (760) and < the musket band start (760); every band test is unchanged.

## Owner feedback 3e65ed4f, 1b5f4101, f4e2a806 (planned 2026-12-28): INDEX for three games

By the owner (`tps`), accepted; the text is the ask. 3e65ed4f and 1b5f4101 were sent under Bounty Hunters but describe
this game (jump, flags, inventory, a 4:1 score). f4e2a806 is Bounty Hunters: `docs/arcade/bounty-hunters.md`, same
heading. The own-flag rule also covers Skimmer Skirmish: `docs/arcade/skimmer-skirmish.md`, same heading. A fourth item,
8872185d (Skimmer Skirmish, same day), is planned there too and built in step 4.

**Goal.** Matches play the whole clock, you score only with your own flag home, you jump freely, and a new player can
tell what each weapon is, which key uses it and what to do. Bounty bots become beatable and the stab lands when it
looks like it should. Skimmer's bouncies and grenades fire on every press, and it stops hitching.

**Technical requirements:** `docs/tech/feedback-2026-12-28.md` (ids SR, RM, CF, FG, CH, SK, MG) binds every step. It was
written before the game-design and art reviews, so this plan wins on four points: a jump press in the air is buffered on the
server, not dropped (CF1; still no client prediction); a captured flag is back at once, so the "away" bot case is gone
(CF5); the stab's reach and arc rule is the one in `bounty-hunters.md` (SR4 and RM1 test that rule); a shielded hunter brightens the reach mark.

**Art briefs:** `docs/art/flintlock-flags.md`, last section (pictures, tiles, popovers), and `docs/art/bounty-hunters.md`
(reach mark). They bind steps 1, 3 and 5.

### Every sentence, and where it goes
| Feedback | Step |
|---|---|
| f4e2a806: bots are very hard to kill | 1 |
| f4e2a806: melee range wrong, maybe lag; extend it; better indicator; how directly must I face | 1 |
| f4e2a806: fog of war is good | no change (praise) |
| 3e65ed4f: jump cooldown about 0.25 s after it finishes | 2 (server), 3 (tile text) |
| 3e65ed4f: weapons not attached to bodies | 3 |
| 3e65ed4f: bot difficulty set at the start | 2 (this game), 1 (Bounty); Skimmer has it |
| 3e65ed4f: no scoring without your own flag, Skimmer too | 2, 4 (HUD line: 3, 4) |
| 3e65ed4f: inventory far right, actions far left | 3 |
| 3e65ed4f: dedicated hotkeys, not by inventory position | 3 |
| 3e65ed4f: opening instructions vanish too fast | 3 |
| 3e65ed4f: level design good, middle and sides | no change (praise): no map edits |
| 3e65ed4f: weapon icons not intuitive, label better | 5 (pictures), 3 (labels) |
| 3e65ed4f: default weapon is bad, bots don't use it | 2 |
| 1b5f4101: ended with 7.5 minutes left at 4:1 | 2 |
| 8872185d: feels like hitching but says 60 fps | 4 |
| 8872185d: grenade throws have exactly zero cooldown | 4 |
| 8872185d: 3 bouncy hits kill | 4 |
| 8872185d: no cooldown for firing bouncy | 4 |
| 8872185d: lasers (not bouncies) fired the wrong direction | 4 |

### What the code says (checked 2026-12-28)
- 4:1 is `MERCY = 3` in `_capture`. Skimmer has no mercy and always plays its 10 minutes.
- `_capture` and Skimmer's `_flags` never look at your own flag; both docs call that "anti-stall" on purpose. The owner
  now overrules it.
- **Floating weapons, cause found by reading:** `flintlockScene.draw` hides a Gunner that leaves your sight with
  `root.visible = false`, but the gun is not under `root`. `longGuns.ts` crowd mode draws every gun as an instance in one
  shared mesh in the parent group, so the gun stays, hanging in the air where the body vanished, until the Gunner
  returns or 30 s pass. This happens every time someone enters the fog.
- **The musket is never the best gun on screen.** Its band starts at 760 u, which is exactly how far you see (`VIEW`),
  and the screen shows at most 680 u. Below that the volley gun wins (1.8 s to kill against 2.0 s).
- The opening instructions are the "How to play" card (gone when the match starts) and the arena lines in the log,
  which kill lines push out (5 rows).

### Decisions (defaults, no owner question needed)
- **Own flag:** a capture is blocked only while your own flag is carried or dropped. A carrier waiting in the circle
  scores within one tick of its return, exactly once (CF4).
- **After a capture** the flag is back on its stand at once and counts as home, but can't be stolen for 10 s: drawn faded
  with a countdown.
- **Stand-offs** (both flags stolen): flag carriers are already visible to everyone here. A bot carrier waits at its stand
  at most 10 s, or not at all when no other living bot on its team can chase, then goes for the enemy carrier with the
  flag still on its back. Only bots count as able to chase; nothing is assumed or decided for people.
- **No mercy ending.** Sudden death on a tie stays.
- **Jump:** `JUMP_CD = 0.25` from landing. By formula, constant hopping averages 366 u/s (1.46 x walking; 286 today) and
  the share of time a knee-high ball (32 u) passes under you would go from 11 % to 34 %. Hopping must not make you
  unhittable, so a body in the air is hit down to 12 u below its feet (4 u today): 20 % at 32 u, 0 % for a shot at mid-body. The
  speed gain stays, for both teams. Never answer a balance worry here with a longer cooldown. A Space press in the air or
  during the cooldown is kept for 0.3 s and jumps as soon as it may. Watch only: hopping cancels most of the volley gun's
  slow walk.
- **Default gun:** `START_GUN = "volley"`: hold to fire, and the best gun at most distances you can see. The musket gets a
  band on screen by widening the volley gun's spread from 1.5 to 2.5 degrees. Seconds to kill, perfect aim:

  | Distance | 150 | 250 | 390 | 450 | 500 | 600 | 680 |
  |---|---|---|---|---|---|---|---|
  | Blunderbuss | 1.2 | 1.2 | 2.4 | - | - | - | - |
  | Volley (new) | 1.8 | 1.8 | 1.8 | 2.0 | 2.2 | 2.7 | 4.9 |
  | Musket | 2.0 | 2.0 | 2.0 | 2.0 | 2.0 | 2.0 | 2.0 |

  Bands: blunderbuss up to 250, volley 250-450, musket past 450. No time to kill gets shorter, gold is untouched.
- **Volley gun reload** depends on what you fired: `min(2.0, 0.2 + 2.0 x balls / 15)` s after letting go, so a short burst
  is not punished with the full 2 s. Its description says so.
- **Bot skill** setting `bot_skill` easy / normal / hard, default normal, same words as Skimmer:

  | | easy | normal | hard |
  |---|---|---|---|
  | aim error (u) | 60 | 34 (today) | 22 |
  | first sight to first shot (s) | 0.7 | 0.3 | 0.15 |
  | share of the true lead | 0.4 | 0.7 (today) | 0.9 |
  | bomb chance per tick | 0.01 | 0.03 (today) | 0.05 |
  | hops on straight level ground (4 clear tiles) while carrying or chasing a carrier | no | yes | yes |

  Bots lead a jumping target along its jump (`jdir x JUMP["v"]`) with the same share of the true lead. A person's
  character never hops by itself.
- **Keys belong to the gadget** (Chonk Sticks 94dd9664): Bomb Q, Tonic E, Tar R, Mantlet F, Keg G, none on WASD. Each
  gadget has its own fixed cell, blank while you own none (d0cc4645: only owned items show). Dragging existed only to
  remap keys by position, so it goes, with its saved layout.

### Steps
Steps 1-5 own separate files and run **in parallel**, each in its own worktree and `work/` branch from
`work/bounty-feedback-1228`. Shared files, one entry each, merge cleanly: `catalog.py` (1, 2), `info.ts` (1, 3, 4), `shopLogic.ts` (3; 5 adds one line); every
other shared file has one owner (MG1). Step 3 compiles and shows placeholders without step 5. No deploys before step 6.

**1. Bounty Hunters: fair bots, a stab that lands, a reach mark** (game-dev). See `bounty-hunters.md`.

**2. Capture the Flag rules** (game-dev; arcade-backend).
Files: `flintlock.py`, the capture-the-flag entry in `catalog.py`, `tests/test_flintlock*.py`.
- Own-flag check in the capture test in `_flags`: blocked while the own flag's state is carried or dropped.
- After a capture the flag's state is `home` with a separate `lock` of 10 s that only blocks stealing. The view sends it as
  a new field `fl[].lk` (seconds left, absent at 0), so `fl[].st` stays "home" and an old page keeps working during the
  rollout. The "new flag" event goes out when the lock ends. No new `me` field (CF3).
- Bots: the stand-off rule above; a waiting carrier shoots. An own flag lying dropped: it goes and touches it.
- Remove `MERCY` and the view's `mercy`; fix the comment in `catalog.py`.
- `JUMP_CD`, the 0.3 s jump buffer (cleared on death, Stop and `let_go`), the airborne hit rule, `START_GUN`, the volley
  spread, both `best` bands and the volley reload (`me.rl` sends the reload now running, `gun_desc` words it),
  `BOT_SKILL` as above. Bad setting values fall back to normal. Reaction clocks per CF6. `me.jump` per CF2.
- `static()` guns gain `role`: musket "Sniper: far", blunderbuss "Shotgun: close", volley "Rapid fire: mid", mortar
  "Lobs over walls".
- Tests: no capture with the own flag carried or dropped; a capture within one tick of its return, once, in both seat
  orders and on the timer return; a locked flag counts as home, can't be taken for 10 s, then can; 4:1 plays on to the
  clock and the leader wins; 1v1 bots both carrying both leave their stands; with another bot alive the carrier leaves
  after 10 s; with only a human team-mate it leaves at once; jump again 0.25 s after landing and not before; a press in
  the air jumps then, one older than 0.3 s doesn't; volley reload after 1, 7 and 15 balls; bots lead a jumper; the hop
  row holds and people never hop; rewrite `..._never_hard_counters_the_musket_G3` to the share rule:
  `dodge share <= 0.2` at 32 u and 0 at 36 u by formula; band tests rewritten to the table (450 is a tie); each skill row
  is used and easy < normal < hard by the hit formula. Replace `..._without_your_own_flag_home` and the mercy test.

**3. Capture the Flag screen: weapons in hands, one action block, item keys, instructions that stay** (game-dev;
arcade-frontend).
Files: `flintlock.ts`, `flintlockLogic.ts`, `flintlockScene.ts`, `flintlockGunner.ts`, `flintlockProps.ts`,
both copies of `longGuns.ts` (FG4), `commandBar.ts`, `commandBarLogic.ts`, `shop.ts`, `shopLogic.ts`, `hud.css` (split
panel, CH1, and this game's popover cells), new
`flintlockHowTo.ts` and `flintlockIcons.ts`, its `info.ts` entry, their tests; delete `flintlockSlots.ts`.
- **a. Diagnosis first.** Write a failing test with the real `LongGun` in crowd mode: a Gunner leaves the view and its
  gun must not be drawn. Then check the other ways a gun and body can part (death, respawn, back in sight, a freed slot
  reused, the buffer growing past 64) with one test each, and FG3's cases. Report what failed. If fog is not the only
  cause, fix those too.
- **b. Fix:** `LongGun.setVisible(on)` keeps the crowd slot and writes a zero-scale matrix when hidden, and writes the
  stored pose back in the same call when shown (FG1: a settled body never rewrites its gun by itself). One
  `Gunner.show(on)` is the only place that shows or hides body and gun, and hiding drops a pending muzzle flash (FG2).
- **c. HUD:** owner: "inventory is on the far right, actions on the far left. these are all actions that should be near each
  other in the hud" (that describes today's fault). Panel order actions | inventory | log | team board, side by side, so all ten cells sit together at the left
  (10-156 and 166-388 px). Same cells, same bar height, nothing resizes. Update `splitBoxes` and `docs/art/arcade-hud.md`.
- **d. Keys:** `GADGET_KEY` as above, matched like Chonk's `itemKey` (the letter on the key; non-Latin layouts by place).
  The Supplies popover shows each gadget's key.
- **e. Labels** (sizes in the art brief, "Names and keys"): one-line tile names Musket, Blunderbuss, Volley, Mortar, Bomb,
  Tonic, Tar, Mantlet, Keg. Top right on the gun tile: one range word (far, close, mid, lob), replaced by the reload
  countdown while reloading. Supplies and Armory get 96 x 96 px cells, in this game only, showing key, price, picture,
  name and purpose without hovering (guns: the server's `role`).
- **e2. Pictures** come from step 5's atlas through the helper in `flintlockIcons.ts` (CH3), which accepts frames that are not
  square: guns draw 52 x 36 px in the bar. The old placeholder shows only until that atlas is merged.
- **f. Instructions:** the HUD hint row walks a new player through: "Hold the left mouse button to fire" first; move; jump; steal the flag and bring it to
  yours, which must be home; Supplies (B); Armory (C). A line stays at least 8 s and until you have done it, at most
  30 s, and pauses while you are dead. Shown for your first 3 matches (saved, like other tips), then the usual hint.
  Nothing over the play view.
- **g. Own flag gone while you carry** (your `fl[].st` is carried or dropped): the status banner says "Your flag is gone:
  get it back to score".
- **h. Locked flag** (`fl[].lk`): `flintlockProps.ts` draws it faded; the countdown is on the flag and in the HUD. The
  "new flag" log line now says it can be taken again.
- Remove "(3 ahead wins)" from the score tooltip and `info.ts`; the jump tile reads the server's `jump_cd`.
- Tests: b, d, f, g and h (a locked flag is not "gone"); the lines land in the hint row and status box, never over the canvas; both popovers show name and purpose with no hover and fit 1280x720, other games' cells are
  unchanged; the range word gives way to the countdown; a 160 x 112 frame keeps its shape; bar height and
  canvas size equal before and after; no key on WASD, B, C or Space.

**4. Skimmer Skirmish: own flag home, zero cooldowns, 3-hit bouncies, laser direction, hitching** (game-dev;
arcade-backend, arcade-frontend, and the shared fps badge in tower-defense-frontend, game-frontend, holdem-frontend). See
`skimmer-skirmish.md`, its last two sections: one builder, same files.

**5. Weapon and gadget pictures** (art-director brief -> artist -> art-director review; arcade-frontend).
The brief is written (last section of `docs/art/flintlock-flags.md`), so this starts with the artist.
Files: `public/sprites/capture-the-flag/` (one atlas with a credits file, limits in CH4), the bake script
`tools/flintlock-icon-bake`, new `flintlockAtlas.test.ts`, matchmaker's `creditsData.ts`, and one line in `SHIPPED_ATLASES`.
The popover layout and all other shop code belong to step 3.
- **Twelve** pictures: the nine item keys (musket, blunderbuss, volley, mortar, bomb, tar, keg, mantlet, tonic) plus
  `jump`, `supplies` and `armory`, so no emoji is left in this game's bar or popovers.
- Musket, volley and mortar are built on the approved blunderbuss's stock and lock, saved with the four `longGuns.ts`
  anchors. The keg is Poly Haven `wine_barrel_01`, not `barrel.glb` (a steel drum).
- Review images as the brief lists, taken with step 3 merged in. Tests: all twelve frames exist and pass `atlasProblems`;
  credits are present.

**6. Merge, check, ship** (deployer; arcade-backend, arcade-frontend, matchmaker-frontend, tower-defense-frontend, game-frontend, holdem-frontend).
- Merge 1-5 into one branch (all six services build in this one push), rebase on `origin/main`, run the full suites below (MG2), then one push to main.
- `updatesData.ts`: move Skimmer's "Score only with your flag home" from `next` to `new` under the ship date. The four
  accepted headlines appear from the database.
- `scripts/ci/live.sh --wait 15 <commit>`, one short live pass of "Done means", then `scripts/feedback.sh ship` for
  f4e2a806, 3e65ed4f, 1b5f4101 and 8872185d. Update `docs/status.md` and the rule tables in the three docs.

### Fast test commands
Measured here on 2026-12-28. Run a step's lines side by side, with at most about 6 workers in total on this 8-core Mac
(all sessions' runs count).
```
S=/private/tmp/claude-501/s/753420638922/scratchpad            # VENV has pytest + Django; no database is needed
# backend, from <worktree>/arcade-backend
export PYTHONPATH=../sdk/python DJANGO_SECRET_KEY=test-only PYTHONDONTWRITEBYTECODE=1
P="$S/venv/bin/python -m pytest -p no:cacheprovider -q -m 'not slow and not sim'"
eval $P arcade/tests/test_bounty_*.py                          # step 1, 1 s
eval $P arcade/tests/test_games.py -k bounty                   # step 1, 1 s
eval $P arcade/tests/test_flintlock*.py                        # step 2, 2 s
eval $P arcade/tests/test_skimmer.py                           # step 4 (all five skimmer files together: 21 s)
eval $P arcade/tests/test_skimmer_{teams,forts,fourway,switches}.py   # step 4, beside the line above
eval $P arcade/tests/test_room.py arcade/tests/test_http.py    # steps 1, 2: the new setting
# frontend, from <worktree>/arcade-frontend (the default Node 16 is too old)
export PATH=/opt/homebrew/opt/node@22/bin:$PATH
npx tsc -b                                                     # 2 s
npx vitest run src/games/bounty src/games/input                # step 1, 1 s
npx vitest run src/games/flintlock src/games/hud src/games/commandBar src/games/shop src/art/longGuns   # steps 3 and 5, about 4 s
npx vitest run src/games/skimmer src/fpsMeter src/util         # step 4, 25 s
```
Step 3 also runs, from `<worktree>/matchmaker-frontend`, `npx vitest run src/pages/longGuns`, and
`scripts/tests/test_shared_art.sh`; step 5 runs `npx vitest run src/pages/creditsData` there.

Step 6, on the merged branch before the push (nothing skipped, sims included; both were green before this work: 6313 and
3417 passed). The first two run side by side:
```
$S/venv/bin/python -m pytest -p no:cacheprovider -q -m 'not slow' -n 3      # arcade-backend, 3 min 6 s
npx vitest run --maxWorkers=3                                                # arcade-frontend, about 35 s
npx tsc -b                                                                   # arcade-frontend, matchmaker-frontend
npx vitest run src/pages/longGuns src/pages/creditsData src/updates          # matchmaker-frontend
npx tsc -b && npx vitest run src/fpsMeter                                    # tower-defense-, game-, holdem-frontend
scripts/tests/test_shared_art.sh                                             # repo root
```
A timing test that fails under load is rerun alone once; a second failure is real.

### Done means (live, one short pass, 1280x720)
- A bot match at 3 or more captures ahead keeps going until the clock runs out.
- Carrying the enemy flag home while yours is gone scores nothing and the HUD says why; it scores when yours returns.
- A captured flag is back at once, faded with a countdown, and can be stolen after 10 s.
- Jumping again works about a quarter second after landing.
- Watching enemies walk in and out of the fog for a minute: no gun is ever seen without a body.
- The lobby offers Bot skill; you start with the volley gun.
- Actions and inventory sit side by side at the left; Q E R F G each always use the same gadget; twelve distinct pictures
  with names, no emoji in this game's bar or popovers; both popovers show names and purpose without hovering; the first instructions stay readable in the hint row; nothing covers the play view.
- Bounty Hunters and Skimmer: their own "Done means".

**Known gap, not in this batch:** every Gunner still holds the blunderbuss model whatever gun is picked; matching models
need three new art pieces.
