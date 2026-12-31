# Technical plan: Of Fire and Fang (DRAFT)

Design: [docs/arcade/of-fire-and-fang.md](../arcade/of-fire-and-fang.md). Status 2026-12-16: all 12 design questions answered, Plan v1
written; cto requirements below ("Requirements (cto)"), cited by id in every step review.

## Where it lives (follows the arcade architecture, docs/arcade/README.md)

- **Backend:** `arcade-backend/arcade/games/fang.py` (+ `fang_maps.py` if maps are data), a plain Python
  `Game` class (`add_player`, `command`, `step`, `view`), never awaits. One entry in `arcade/catalog.py`
  (slug `of-fire-and-fang`, players, settings schema). Server-authoritative: browsers send inputs only.
- **Frontend:** `arcade-frontend/src/games/fang.ts` + DOM-free `fangLogic.ts` (tested with vitest). Shared
  `hud.ts` / `commandBar.ts`. **three.js 3D** (owner Q10), reusing Flintlock Flags' scene, height and line-of-sight
  code where it fits (`flintlock*.ts`, heights in `flintlock.py`).
- **Infra:** none new. Same arcade-backend/arcade-frontend pods, host `arcade.loki-console.com/<slug>`. Launcher
  listing + credentials through `nexin.py` / `ensure_game_app` in `infra/k8s/apply.sh`.
- **Deploy:** `scripts/deploy.sh arcade-backend arcade-frontend`. Tests: `scripts/test-backend.sh arcade-backend`,
  `scripts/test-frontend.sh arcade-frontend`.

## Systems the design needs (whatever the answers)

| System | Notes |
|---|---|
| Day/night clock | Server-owned phase + time-to-next-phase in every view; HUD top bar shows it (not over the play area). Lighting on the client follows it. |
| Fog of war + light | Per-player views. Vision radius depends on phase and light sources (torches, fires, buildings). No shared perception helper exists in arcade-backend yet: build one here (`arcade/games/perception.py`: `can_see(viewer, target)` + last-seen memory) so bots and views use the same rule, and later games can reuse it. |
| Per-player knowledge (owner Q8) | Human players do NOT share team vision. Each player's view = their hero's sight + manned watchtowers + reports that arrived (units reaching the hero/bell, bells heard, signal fires seen). Server keeps a per-player "known" map with timestamps; the view sends live entities in sight and last-known markers otherwise. Bots use the same knowledge store. |
| Asymmetric sides | Separate unit tables and command sets per side; per-side views (humans never receive hidden vampire positions). |
| Economy + building | Gather/deliver, build grid or free placement, walls with HP and gates that own units pass. Reuse Castle Squabble's slot index pattern (tech U2) if grid-based. |
| Unit conversion | Capture/possess moves a unit between sides (owner and team change, stats change). One code path, tested both ways. |
| Pathing around walls | Walls make pathfinding matter (attackers path to the weakest point / gates). Grid A* over a coarse nav grid, recomputed only when buildings change. |
| Bots, both sides | Day bots: gather/build by a simple plan. Night bots: vampire picks a target it can see or remembers; humans hold inside walls. Fair perception rule applies. |
| Win check | Each tick: a side with no live units loses (which units count is design question 7). |

## Scale (owner 2026-12-16)

Up to 6 v 6 = 12 players (catalog `players` (1, 12), seats per side like Castle Squabble). Size the tick and snapshot
budgets for 12 players + a full village (villagers count still to set) + 6 vampires + their enchanted creatures.

## Map data (owner Q11)

One fixed map in v1, as data (`fang_maps.py`: heightfield, terrain zones, resource nodes, nest spots, spawn
points, shade/occluder boxes), with a validator test (reachability, water within reach of the village, every nest spot
in shade; owner 2026-12-19 small dense map rule, replacing Q11's 10-30% share: reachable area ~90 x 90 m, edge-to-edge
walk <= 30 s at Normal (3 m/s), every walkable cell <= 15 s (45 m path) from a verb, no bare open ground, landscape
buffer kept). The speed setting scales day/night and timers together with unit speeds so walk times in seconds hold. A future generator emits the same format and must pass the same validator.

## 3D in the simulation (owner Q10)

Server positions carry height: ground units on a heightfield, buildings/walls/towers as boxes with heights, fliers at
a flight height that ignores walls. Line of sight is 3D (towers see over walls; walls block ground units). Few
entities on screen by design, so the client budget is dominated by lighting (night, torches, shadows): cap dynamic
lights (nearest N torches cast light, the rest are baked glow) and test the frame time on the owner's Mac.

## Budgets

Superseded by "Requirements (cto)" at the end of this doc (T, N, K, H, I, F, R, L, A, M, S, P, B, SH, NV, CL ids).

## First iteration (scope confirmed by owner 2026-12-16)

Goal: a playable 1 v bots to 6v6 match on the live launcher that already has the core tension: humans must go out by
day, vampires must feed by night, and evidence links the two. Everything else is layered on after playtests.

**In v1**
- Fixed map at the Q11 walk times: village clearing, forest, river, herds, quarry, 3 vampire nest areas (A Hollow
  30-40 s, B Crypt 50-60 s, C Deep Wood 75-90 s; 3 spots each, in shade; numbers brief "Map brief"). 3D (three.js) terrain, trees, walls and towers with heights; shade zones.
- Day/night clock + Slow/Normal/Fast setting; night lighting with torches; HUD clock (top bar).
- Humans: hero per player (WASD, command bar: follow, gather, build, hold), shared workers and soldiers; resources
  food, water, wood, stone; upkeep (eat/drink); buildings: wall, gate, watchtower, torch/brazier, alarm bell,
  storehouse.
- Vampires: one vampire per player; night: move, attack, feed (human = heal + level, animal = heal), hide the kill,
  blood meter, levels 1-8, start at 3; sun damage formula + no sun pathing at level 1-2; nest. Day: enchant and
  control big creatures (bear, boar, wolf) with the blood + 3 s channel ritual.
- Evidence: unhidden human bodies and drained carcasses stay on the map; humans who see one learn the vampire's
  direction. Nest raids by day.
- Per-player knowledge: hero sight + manned watchtowers + alarm bell; last-known markers.
- Win: all vampires dead / all humans dead. Bots on both sides with fair perception.

Owner on possession in v1: "lets say that isn't essential for the first version".

**Later (after playtests)**: possession + sickness (natural and vampire), banish/execute, turning humans and
inhabiting hosts, tracking dogs + kennel + blood trails, small creatures (crow, owl, rat, bat), iron + mine, traps,
chapel, well, signal fires, quests, capture (parked), map generator.

## Build steps (v1)

Moved to one source of truth: [docs/arcade/of-fire-and-fang.md#plan-v1-planned-2026-12-16](../arcade/of-fire-and-fang.md#plan-v1-planned-2026-12-16)
(12 steps: numbers brief, art style guide, fixed map, skeleton, economy, vampire core, knowledge, creatures +
evidence, bots, balance, art polish, ship). Owner on art (2026-12-16): "you have to make somewhat interesting
graphics. they don't need to be perfect, but if you use dev graphics i won't learn what it feels like to play".
The cto writes technical requirements (ids) here before step 4; the plan's steps cite them.

## Requirements (cto, mode=plan 2026-12-16)

Plan: [Plan v1](../arcade/of-fire-and-fang.md#plan-v1-planned-2026-12-16), steps 1-12. Every item is numbered and
checkable; each build-candidate review marks the items its step touches PASS/FAIL with evidence. No benchmark this
pass: numbers come from the code and the live baseline:
- `BaseGame.TICK` 30 default, `room.py` sends a view every `SEND_EVERY` steps, delta views `view(pid, prev)`
- `Sightings` in `games/base.py`; Flintlock's `Heights.ground` and `_sees`
- Castle Squabble at 400 units + 312 buildings: 6.4-8.7 ms a tick on a Pi 5
- live arcade-backend pods: 5m CPU / 73-75 Mi; requests 250m / 128 Mi, limit 384 Mi

**Max load** (what "at 6v6" means in every test below): 12 players (6 heroes + 6 vampires, bots or people). The
step 1 numbers table may lower these caps, never raise them without a cto re-review:
- ≤ 60 villagers
- ≤ 18 enchanted creatures (≤ 3 per vampire) + ≤ 30 wild creatures and herd animals
- ≤ 200 buildings (wall segments count one each)
- ≤ 40 evidence items
- ≤ 32 light sources

The caps are module constants in `fang.py`, enforced on spawn/build. Test: an act past a cap is a no-op.

### T: server tick (Pi 5, one match at max load)

T1 `FangGame.TICK = 20` (50 ms step), `SEND_EVERY = 2` (10 Hz views).
   - Median `step()` ≤ 10 ms on a Pi 5 at max load, p99 ≤ 25 ms, Mac ≤ 3 ms.
   - Test `test_fang_tick_at_max_load`: seeded max-load state with night, 32 lights and 12 bots thinking. It prints
     the median of 40 ticks and asserts ≤ 20 ms (CI ceiling).
   - Added in step 4 with synthetic entities, re-run at steps 5-9 as real systems land.
   - One Pi number is recorded in the plan's "Built" at steps 4, 7 and 9.
T2 Per-tick cost is O(entities), never O(entities²):
   - one uniform spatial grid (cell = the largest sight radius / 2), rebuilt once a tick
   - every near / sight / target / feed / hide / evidence query goes through it
   - test: a counting monkeypatch shows a lone unit with nothing within its radius costs 0 pair checks
T3 Views are built once per player per send (12 × 10 Hz), from that player's knowledge store (K1), never by
   re-running sight inside `view()`. `view()` for one player ≤ 0.5 ms Mac at max load (pytest timing, printed).

### N: snapshot and network

N1 Steady-state view ≤ 6 KB per player at max load, measured as compact JSON in a pytest.
   - A view with a building change ≤ 16 KB; the first full view on join/rejoin ≤ 48 KB.
   - Totals: ≤ 0.6 MB/s for a 12-player match through the proxy.
   - Statics (buildings, walls, resource nodes) are sent only when they change; units go as flat int lists
     (Castle U5 pattern).
N2 The static map (heightfield, zones, shade, nest spots, trees) is never in a snapshot.
   - `fang_maps.py` is the source; a script writes `arcade-frontend/src/games/fangMap.json`.
   - The view carries only `map_id` + `map_hash`.
   - A pytest + vitest pair checks the hashes match.
   - Gzipped JSON ≤ 150 KB (heightfield ≤ 256 × 256, 1 byte per height step).
N3 Clock: the view carries `phase` and `clock`, the static `speed` (step 28; before, the view also had `t_phase_left` and `speed`). The client interpolates between views and never
   runs its own day/night timer (no drift; vitest: client clock follows server values).

### K: per-player knowledge (step 7; simple radius from step 4)

K1 One knowledge store per player (`perception.py`, built on `Sightings`), which bots use too:
   - entries are `{id, kind, x, y, z, t_seen, source}`, where source is one of sight, tower, report or bell
   - `view(pid)` contains live data only for entities that player sees this tick
   - everything else is a last-known entry with its timestamp, or nothing
K2 Leak test, property-style, in `test_fang_perception.py`, added in step 4 and extended in step 7. Run 300 seeded
   ticks with random moves. For every player and every send, the serialized view, including `fx` events, sounds,
   counts and HUD fields, never holds:
   - the id, position, level, blood or nest of an enemy unit not in that player's known set
   - an enchanted flag on a creature not seen up close
   - evidence the player has not found
   Same for vampires viewing humans (vampires also see by rule, not omnisciently).
   **Buildings remember (step 6b round 3, owner fog rule 2026-12-18):** each side's static holds every building as
   that side last saw it (`Game.vrows` / `hrows`: row + light snapshots taken in the sight pass, every 5th pass,
   refreshed on each re-sight; the vampire rows carry owner uid 0). Unseen stage, HP %, solid, stone, build and
   destruction never show and never trigger a resend (`static_key` hashes the side's payload); a gone building is
   dropped only when that side sees its spot. A placer's own new site is in sight at once. A remembered standing
   building's light stays live. Tests: `test_fang_perception.py` (vampire removal, humans both ways, placer ghost).
K3 No global tallies to the other side:
   - no enemy counts, "vampires alive" or enemy blood/level in the HUD unless seen
   - the win/lose result is the only global
   - the end screen may reveal everything
K4 Information delay:
   - a report reaches a player only when the reporting unit is within the report radius of that player's hero or a bell
   - the bell gives a direction (8 sectors) + time, never a position or picture
   - tests: report delay equals walk time; the bell payload has no x/y
K5 Sight cost:
   - sight is recomputed ≤ 5 Hz per viewer, time-sliced: 12 viewers spread over 4 ticks
   - LOS results are cached per (viewer cell, target cell, nav_version) for 0.2 s
   - ≤ 1 500 LOS rays per tick at max load, as a counter asserted in T1

### H: 3D heights and line of sight

H1 One height model shared by sim, LOS and client:
   - ground = bilinear heightfield
   - buildings/walls/towers = boxes with a top height
   - eye heights are constants: villager 1.6, hero 1.7, vampire 1.8, bear 1.2, tower platform = box top + 1.6
   - a vitest checks that every drawn walkable surface matches `ground()` within 0.1 m at 200 sampled points
H2 LOS = a segment from eye to target centre, sampled along a grid DDA (step ≤ half a heightfield cell). It is
   blocked by terrain above the segment, by a wall/building box whose top is above the segment at that point, and by
   forest canopy (a forest cell cuts sight to ≤ the forest radius from the step 1 table).
   Tests:
   - a wall blocks ground-to-ground
   - a tower sees over the wall
   - a hill blocks
   - a target at the edge of light is seen only inside the light radius at night
H3 Light gates human sight at night:
   - a human sees a target at night only within their own night radius, or when the target stands inside a light
     source's radius and LOS holds (per-side rules: NV1-NV3 below; vampires have night vision)
   - lights come from the server's light list (`radius` per kind); rendering never decides visibility
H4 Sun and shade (step 6; **superseded by SH below** from step 6a on: the static bitmap stays only as the
   fixed-sun fallback that steps 3-5 validate on):
   - shade is a static bitmap grid from `fang_maps.py` + building footprints, updated on build/destroy
   - the in-sun check is O(1) per vampire per tick
   - L1-2 day pathing uses the same bitmap as walls
   - test: an L2 path never crosses a sunlit cell; an L5 sun burn follows the formula within 1%

### I: incremental AI and pathing

I1 Nav grid:
   - cells ≤ 2 m, ≤ 40 000 cells
   - a build/destroy updates only the footprint cells and bumps `nav_version`
   - no full rebuild per build: test that the number of cells touched equals the footprint
I2 A* is time-sliced:
   - a request queue with ≤ 3 000 node expansions per tick in total; a request that runs out resumes next tick
   - paths are cached by (start cell, goal cell, layer day/night/sun, nav_version)
   - a stale path is repaired lazily when the next waypoint becomes blocked, not on every version bump
   - tests: 60 simultaneous requests finish within 10 ticks with ≤ 3 000 expansions each tick, and a cache hit costs
     0 expansions
I2b (cto step 5 review 2026-12-17, measured on the Mac at 23347d72): a saturated `PathQueue.run()` (3 000
   expansions) costs 50-70 ms Mac (17-23 µs an expansion), so the 3 000 count above is not affordable in Python. From
   now on the budget is time, checked in pytest:
   - a saturated `run()` ≤ 1.5 ms Mac (≈ 4 ms Pi); `BUDGET` is whatever count meets that after the inner loop is made
     cheap (target ≤ 5 µs an expansion Mac: flat index deltas, one passability bytearray per layer, inline corner check)
   - CI ceiling (cto 2026-12-18, flaky deploy gate): the pytest asserts the median (min of 5 runs per tick) ≤ 3.0 ms
     and prints a warning above 1.5 ms. 1.5 ms stays the budget; a printed overrun on a quiet Mac is a fix for the
     next step, not a deploy block. The same rule applies to every Mac timing gate: assert ~2x the budget, print the budget
   - a request to an unreachable goal fails fast: per-request cap ≈ 8 × octile cell distance + 400 expansions (or
     component labels); a walled-off goal finishes (path None) within 2 ticks
   - requests share the budget round-robin (≤ 300 a request a tick), so one long search never blocks the rest
   - an in-flight request is not restarted on a `nav_version` bump (lazy repair covers it)
   - lazy repair checks the cells along the segment to the next waypoint once per `nav_version` (not only the
     waypoint cell), plus a stuck check (no progress for 1 s → new request)
I1b Building rebuild on the client: a static change re-merges only what changed (per-chunk merge or InstancedMesh per
   kind × material × stage), ≤ 4 ms at 200 buildings; gate leaves and bells are instanced, so buildings stay ≤ 30 draw
   calls (R1) with 20 gates. The artist's kit (`src/art/fangBuildings.ts`) must keep: geometry built once per
   kind × stone (kit cache), the shared material set, the placement origin/yaw and stage scaling of `placeOf`/`STAGE_H`,
   the fit inside shade box + 0.3 m, and R2 caps per kit (wall/gate ≤ 300 tris, tower/storehouse ≤ 2.5k, torch ≤ 200;
   a vitest counts them). Gate (frame + both leaves) ≤ 600 tris (cto round 2: wood 352, stone 516); brazier and bell
   ≤ 2.5k as buildings, in the same vitest.
I3 Bots and units think ≤ 4 Hz:
   - each bot gets a tick offset (`tick % 5 == slot`), so 12 bots spread over 5 ticks
   - villager job choice runs on a timer, not per tick
   - a bot works only from its knowledge store (K1); `test_bot_perception.py` adds a fang case per bot behaviour
     (plan rule)
I4 Combat and targeting:
   - target search goes through the T2 grid within weapon/aggro radius
   - re-target ≤ 2 Hz, unless the target dies

### F: client frame budget (30 fps = 33 ms; Chrome, 4x CPU throttle; night, village under attack, 6v6 bots)

| Part | Limit |
|---|---|
| Game logic, net, interpolation, knowledge markers | ≤ 4 ms |
| Animation mixers + skinning (only visible actors) | ≤ 4 ms |
| Particles / torches / blood / sun burn | ≤ 3 ms |
| Render submit | ≤ 8 ms |
| HUD / command bar / popover DOM | ≤ 2 ms |

F1 Mixers update only for actors inside the frustum + 10% margin. Off-screen actors are frozen and resync on entry.
   Actors > 60 m from the camera update their mixer at 15 Hz.
F2 HUD DOM is written only when a value changes (cached last string per slot):
   - the clock text updates ≤ 1 Hz, not per frame
   - no layout reads (`getBoundingClientRect`) per frame

### R: render limits (heaviest frame, `renderer.info`)

R1 Draw calls ≤ 120:
   - terrain ≤ 16 chunks, frustum culled
   - trees and rocks ≤ 10: InstancedMesh per kind × LOD
   - buildings/walls ≤ 30: instanced per kind
   - actors ≤ 40
   - effects ≤ 8
   - markers/UI-in-world ≤ 6
R2 Triangles on screen ≤ 400k:
   - terrain ≤ 80k
   - tree near LOD ≤ 1.5k, far LOD/impostor ≤ 100 (switch at 60 m)
   - villager/hero ≤ 4k, vampire ≤ 5k, bear/boar/wolf ≤ 3k, herd animal ≤ 1.5k
   - building ≤ 2.5k, wall segment ≤ 300, torch ≤ 200
   - the art guide (step 2) copies these lines
R3 Textures:
   - GPU memory ≤ 96 MB, mips included
   - terrain ≤ 3 sets at 1024; characters ≤ 1024 atlas each; props ≤ 512
   - first-visit download for a match ≤ 15 MB (record it at step 4 and step 11)
R4 Materials are compiled at the load gate (`renderer.compile`), so nightfall, the first torch, burn or blood causes
   no hitch. No `material.clone()` per actor; team/enchanted looks swap shared material references.
R5 Full-match limits (cto, 2026-12-25, RP review). Scene: `fang-bench.mjs` with `&hurt=1` at night (40 damaged, 10
   sabotaged, 10 repairers, 7 vampires). Spots: the 6 / 16 / 24 m rings plus the wall spots (0,28), (-18,-16), (8,14),
   (-7,14), (24,24) (worst, 79 calls), both sides. The worst spot counts. A spot found over the limit later joins the list. Always report main at the
   same spots.
   - Frame at 1280x800: until step 28 <= 82 draw calls / 300k triangles; with ghosts <= 84 / 310k. Shadow pass <= 26 calls /
     125k. The freed calls are kept for torch shadows: any other step that needs more asks first.
   - These include everything still to come (forge, town plan ghosts, light shadows).
   - The standard bench view keeps FB's limits: 85 calls / 300k, shadow 35 / 110k. R2 (400k) and SH9 (60 calls / 150k)
     stay the hard limits.
   - Measured at step 13: north 81-83 calls / 304-310k, shadow 118-122k; other sides 69-80 calls / 252-271k.
     Damage itself adds 0 calls and 3-4k triangles.
   - Measured with the ghosts (2026-12-26, release candidate, `&hurt=1&vamps=7&plan=1&keep=1`, every spot, both sides): worst 80 calls at (24,24), 291k at (0,16), shadow 23 / 118k; 844x390: 99 calls at (0,28), 369k at (0,24). All inside
     84 / 310k, 26 / 125k and 103 / 385k. The ghosts: 1 call, 534 triangles for that plan; at most 4k for the largest (vitest).
   - Measured with torch shadows on a finished Watchposts town with its closed line (2026-12-27; the server's own 1v1, 2v2 and 6v6 towns, all lights
     lit, 40 damaged, 10 menders at the wall, 7 vampires, a forge; 25 to 30 spots, both sides): worst 69 calls / 307k, shadow 22 / 117k; 844x390: 82 calls / 361k, all at 6v6. Torch
     shadows add 0 calls and 0 triangles. Not in that scene: a crowd. With 12 people and 6 vampires within 8 m of you it is 84 calls / 348k, 24 / 121k (phone 97 / 401k), and in the middle of a 6v6
     village with all 48 people about 107 / 401k (phone 110 / 442k); the same without the torch shadows, about 100k of it the people.
R5a Phone limits (cto, 2026-12-26). 844x390, `&hurt=1` at night, both sides, the worst of the measured spots, with titles
   and a staffed forge: until step 28 <= 101 draw calls / 380k triangles; with ghosts <= 103 / 385k. Shadow pass: SH9 (60
   calls / 150k). The freed calls are kept for torch shadows here too. Measured: main 106 / 389k, skills and forge 108 / 394k. Comparing a candidate with main
   uses the same crowd for both; a candidate's own crowd counts against the absolute limits.
R6 Cuts that make room (ghosts may take 10k triangles and 2 calls, the forge 2.5k):
   - Before the forge or the town plan ghosts ship, whichever is first (game-dev): `CAST_MAX` 16 -> 12 in
     `fangShadowCast.ts`. Expected 14-18k triangles less in frame and shadow pass when all 16 slots are in use (north
     about 295k / 106k; an estimate, confirm with one R5 run per side). The art-director checks one night view.
   - Tighter tree test, before step 28 (game-dev): `treeInView` tests the tree's trunk and crown shape (a few points up
     the trunk with the crown's radius there) with `VIEW_PAD_M` 1.5, not one ball round the whole tree. Same near and far
     looks, `NEAR_M` stays 60. Test: no tree with any part inside the view is left out, at 1280x800 and 844x390, 200
     spots, also after 200 ms of walking; near trees at the village's north corners at least 20% fewer at 844x390; the
     test itself <= 0.5 ms each time it runs. If the phone is still over 385k: `CAST_MAX` 8 where width / height > 2,
     after the art-director has seen it.
     **Built 2026-12-26** (`treeShape`: 8 slices up the tree, each as wide as its widest part there). Near trees at the north
     corners on a phone (play view 844x156) 192 -> 131 and 193 -> 137; a run 0.2 ms for all 1129 trees. `&hurt=1`, worst of
     the measured spots, both sides: 844x390 396k -> 369k triangles (109 calls, as before); 1280x800 312k -> 283k, 90 -> 89 calls.
     That spot is the village's north-east corner (24,24), since added to R5's spots: it was over 85 calls before this change. Shadow pass unchanged: the trees never cast, all crown proxies always do. Where the trees cast themselves (the
     Terrain page) the view is padded by 12 m (`VIEW_PAD_CAST_M`), never less than before.
   - One shadow batch for buildings (game-dev). In `fangBuildings.ts` every visible part goes in one non-casting batch per
     material (`${k}:0`; no `${k}:1`). Every casting building's parts, moving parts and proxy boxes go in one `shadowOnly`
     batch with one plain material. Joins, ghost sites and flames still cast nothing. Shadow side and any alpha cut-out stay
     as they are now; a part that needs its own keeps its own batch. Tests: at most one visible batch per material; one
     building shadow batch; the same casting triangles as before for every kind, tier and state; gate leaves and sabotaged
     parts move in both batches; a faded building still casts in full. Done when: <= 86 calls (R5 now says 82) at every
     R5 spot without ghosts, shadow triangles no higher than before, and the art-director sees no change in one day and one night view.
     **Built 2026-12-26** (`SHADOW_BATCH`): 10-13 calls fewer at every R5 spot, both sides, triangles as before. Worst R5 spot
     1280x800: main 90 calls / 314k, with the tree test 89 / 290k, now 79 / 290k. 844x390: main 109 /
     396k, tree test 109 / 369k, now 98 / 369k. Shadow pass 30 -> 23 calls, 118k as before. Frozen day and night views with a
     half-open gate and a faded wall: 0 pixels differ.
   - The forge adds 0 draw calls where other proxied buildings use its materials; alone it adds up to 3 (its iron, roof and
     pitch parts, drawn without casting). Measured 2026-12-26 with joined walls, `&hurt=1`, both sides: 1280x800 85 calls /
     304k, shadow 30 / 115k; 844x390 109 / 396k. Of the calls: forge 3, the smith's body 2 (one in the shadow pass; the
     hammer 0), titles 1 (human side only), joins 0.

### L: night lighting

L1 A fixed light rig, created once at load: 1 directional (sun → moon, colour/intensity lerped), 1 hemisphere and
   exactly **4 pooled PointLights**.
   - The pool goes to the 4 light sources nearest the camera focus; the rest render as emissive + one instanced
     additive glow.
   - Never add or remove lights at runtime: unused pool lights get intensity 0, so shaders never recompile.
   - Vitest: the scene light count is constant across day → night → 32 torches.
L2 Shadows:
   - at most the one directional shadow map, ≤ 2048², with the camera fitted to ≤ 80 m around the player
   - casters are buildings, walls, trees near LOD and actors
   - no point-light shadows
   - at night the moon shadow may be off; if it stays on, it counts in render submit (F)
   - from step 6a, SH7-SH9 refine this (shadow casters, fitted camera, match test)
L3 Day/night transition only lerps uniforms and fog, at ≤ 10 Hz: no material or texture swaps.
   Night fog/darkness is a scene look; it never hides or reveals gameplay info (H3 decides).
L4 The fog-of-war / last-known overlay:
   - one ≤ 128² DataTexture updated ≤ 5 Hz, or instanced ghost markers (≤ 64)
   - never per-entity materials

### A: allocation and memory (client)

A1 Zero `new THREE.*` / `.clone()` / `new CanvasTexture` per frame, hit, feed, burn or evidence:
   - effects use pools (particles ≤ 512 live, oldest recycled)
   - scratch vectors live at module scope
   - an alloc vitest covers the per-frame path (Flintlock A1 pattern)
A2 `destroy()` disposes everything it made. Enter/leave the match view 3×: `renderer.info.memory` returns to the
   first value. Heap flat over 2 min of play (no sawtooth > 2 MB).
A3 Each GLB/texture loads once per page (shared cache). Actors clone the node tree with SkeletonUtils, and props share
   geometry.

### M: map validator (step 3, `test_fang_maps.py`, runs ≤ 2 s)

M1 Format: `fang_maps.py` exposes one map dict in the generator format.
   - schema check: keys, types, bounds; heightfield ≤ 256² with values in range
   - every zone/spot is inside the map
   - nothing spawns inside a building or water
M2 Reachability on the I1 nav grid: every spawn, resource node, herd area, nest spot and settlement is reachable from
   the village, and the vampire settlement from every nest.
M3 Walk times (path length / walk speed; owner 2026-12-19 small dense map, replacing Q11's 10-30% share):
   - edge to edge (W-E and S-N, shortest open path between opposite edges of the play area) ≤ 30 s at Normal,
     so the play area is ~90 x 90 m (was 400 x 400, ~133 s); nav cells stay ≤ 2 m (≤ 2 025 cells at 2 m)
   - every walkable cell is ≤ 15 s (45 m path) from a verb; no walkable block (6 x 6 m default) outside the village
     ground and paths without scenery or a verb object (density)
   - nest areas, water, wood, berries, quarry, herds and dens in the bands of the step 5 brief (plan "Feedback
     2026-12-19"), all inside the play area; `settlement_share` is retired
   - the share is the same at Slow and Fast: the speed factor scales clock, timers and unit speed together
   - test all three speeds
M4 Every nest spot is in shade on the H4 bitmap all day. A level 1-2 vampire has a shade-only path from each nest to
   the settlement's cover, or the brief marks that nest as "night exit only".
M5 Static budgets: tree count ≤ R1/R2 instancing; occluder boxes ≤ 300; N2 JSON size passes. The validator is the
   one a future generator must pass (owner Q11): no map-specific constants inside it.

### S: security of every act

S1 Every `command(pid, msg)` uses an allowlist of `t` values; anything else is a no-op. Each field is typed and
   clamped with `num()`, ids must be ints/strings of bounded length, and WASD input is a direction normalized to
   ≤ 1. Messages stay within the existing InputLimiter and size cap.
S2 Per-act checks run on the server before any effect. Each act gets a pytest that shows the bad case is a no-op:

| Act | Checks |
|---|---|
| move | own hero/vampire/creature only |
| order (follow/gather/build/hold) | human side only; villager on the human side; target known to the player |
| build | human side; cost paid; cap; in bounds; on free nav cells; not on a nest spot, water or unit; within the hero's command radius |
| gate | passes own side only |
| settler | human side; living hero; under the cap (living + coming); price computed by the server, client price ignored (SD-R3) |
| attack | in range; target visible to the attacker |
| feed / hide | vampire; night (or nest raid); body within reach; not already drained/hidden |
| ritual | vampire; night; creature tier ≤ level; blood ≥ cost; creature in reach; cooldown |
| creature control | owner vampire only; day; creature alive and enchanted |
| nest pick | vampire; shade spot; one per vampire |
| bell ring | unit in earshot of the bell |
| lobby settings | host only; enums (speed, bot skill) |

S3 No oracle by id:
   - an act naming an id the player does not know gets the same no-op and the same (empty) reply as a non-existent id
   - no error text, timing branch or HUD message tells them apart
   - test: unknown-vs-missing ids give identical replies
S4 Responses and the HUD never carry tracebacks, hostnames or other players' connection data. Errors go to the server
   log only.
S5 No new endpoint, DB table or dependency. If one is added: pinned, plus `pip-audit` / `npm audit --omit=dev` clean
   in the build image. Credentials only via `ensure_game_app` (`ARCADE_GAMES` entry); nothing secret in git.
S6 Assets: CC0 (or credited compatible) only, listed in CREDITS + /credits before deploy. Same-origin files only.

### P: pod resources

P1 Requests stay 250m / 128 Mi with limit 384 Mi, unless one of these holds:
   - T1's Pi median > 8 ms: raise the CPU request to 400m and re-check that the workers fit with one node down
   - a max-load match's RSS growth > 100 Mi (pytest `tracemalloc` peak at max load, printed at step 9): raise the
     memory limit to 512 Mi
   Record `kubectl top` for the pod during the step 12 live pass.
P2 One match's game memory ≤ 60 MB at max load, knowledge stores included: 12 players × ≤ 400 entries each, pruned by
   `Sightings.prune`.

### B: benchmarks (short, recorded in the step's "Built" note)

B1 Steps 4-9: one `renderer.info` read (calls, triangles, textures) at night in the village with 12 actors, from the
   local harness (`scripts/harness.sh`, muted). A count over R1-R3 fails that step's review. Perf is not left to
   step 11.
B2 Steps 4, 7 and 9: the T1 pytest median on the Mac and one Pi number (kubectl exec on the live pod, or ssh to a
   worker with the image).
B3 Step 11, live, real GPU: 10 s at night with the village under attack, 6v6 bots, 4x throttle.
   - ≥ 30 fps median, p95 ≤ 33 ms
   - the F split from a `performance.now()` breakdown
   - R1-R3 counts, the A2 heap check and the N1 bytes/s from the WebSocket frames

### SH: sun, shade and shadows (cto, mode=plan 2026-12-17, owner rule "shadows are incredibly important")

Owner (2026-12-17): good shadows from trees and buildings that the player can hide in, angle moving dawn → noon →
dusk; not required in the first deliverable, but everything must be built so it is possible. Today: fixed sun (south,
45°), static canopy disks + box strips (`NavGrid.shade`, H4). SH replaces that with one time-aware model. Proposed
numbers are cto defaults; the game-designer confirms their gameplay effect (shade gaps, L3 hop) in step 6a.

SH1 One sun function, `sun(s)` with s = elapsed share of the day phase (0 = dawn, 1 = dusk), in `fang_sun.py` and a
   mirrored `fangSun.ts`. Because it takes the day share, Slow/Normal/Fast give the same sun at the same share
   (speed only stretches time; M3 shares hold).
   - azimuth = 90° + 180° s (east at dawn, south at noon, west at dusk; x east, y north)
   - elevation = E_min + (E_max − E_min) sin(π s); defaults E_min = 10°, E_max = 50°; constants in one place, exported
     in `fangMap.json` with the map hash (N2)
   - night: `moon(s_night)` with the same shape, E_max 35°, light only (SH6)
   - test pair: pytest writes 60 samples (3 speeds × 20 shares) to a fixture; vitest asserts the TS function agrees
     within 1e-6 rad. The renderer's directional light and the server's shade read only these functions.
SH2 One caster model, server data in `fang_maps.py` (+ the N2 export), the only thing either side casts shade from:
   - tree = crown proxy, one of three primitives (trunk ignored), from a per-kind × scale table that the art guide
     copies (docs/art 1.4c; the visible crown stays within the proxy ± 0.5 m, art-director checks):
     - sphere {z_c, r_c} or 2-radius ellipsoid {z_c, r_h, r_v} (broadleaf)
     - upright cone {z_base, z_apex, r_base} (spruce: 0.20h-0.99h, r_base = 0.20h + 0.35 m; decided 2026-12-17:
       the best ellipsoid misses the spruce crown by 1.8 m, two stacked spheres leave notches at the cone's sides)
     - cost: ray-vs-cone is analytic (one quadratic + a base-cap test), the same order as ray-vs-ellipsoid, so the
       per-vampire `shaded()` ray stays inside SH4's ≤ 1 ms; the static layer is offline, so cones add no Pi
       precompute; client proxy = one instanced ConeGeometry (12 segments, 24 tris, inside SH7's ≤ 30)
     - pytest + vitest: the same ray-vs-primitive cases (hit/miss/grazing, all three kinds) agree on both sides
   - occluders and buildings/walls/gates/towers (player-built included) = boxes with a top height (H1)
   - nest covers (cave, crypt, cellar, hollow-tree) = roofed cover: shaded at every sun position
   - terrain casts (hills, cliffs) from the heightfield; actors never count as casters (SH8)
   - the canopy disks become scatter areas only; shade comes from the trees in them
SH3 Two server queries on the SH2 casters, nothing else decides shade:
   - `shaded(x, y, s)`: exact ray from the ground point toward `sun(s)`, DDA over the T2 grid, length capped at
     L_max = h_max · cot(E_min). Used for sun damage and the HUD status, per vampire per tick (continuous, matches
     the rendered shadow).
   - `shade_layer(bucket)`: a bitmap on the I1 2 m cells, cell = shaded at its centre, for nav, bots and the
     validator. 72 buckets per day (2.5° of azimuth; 4.2 s at Normal).
   - test: at 2 000 random (x, y, s) the layer equals `shaded()` at cell centres (100%), and `shaded()` on a single
     box gives a shadow pointing west at dawn, north at noon, east at dusk, length h · cot(E) ± 1 cell.
   - **A burnt nest has no shade (2026-12-27):** `burnt_at(x, y, t)` alone says where (2 m round the spot and its doorway) and how long (until dusk). `shade_depth`, `shaded` and `shaded_at` answer 0 there,
     so sight, the burn, the vampire's own `hidden` / `seen_by` / `shade`, its warning and the bots' feeding, fleeing and way checks agree; the cell searches and the young vampires' path layer leave the same cells out.
     **Nor is it a nest until dusk** (`nest_burnt`): whole damage in it and in the 8 m round it, no sleep (whoever sleeps in it wakes and is told), and N there answers with `feedno` and the page's own words (`NEST_BURNT`). The page works out no shade itself. Tests: `test_fang_burnt_sight.py`.
     **What the bots know of it** (cto, 2026-12-27; bots know only what a player could): each vampire keeps the nest fires it knows (`Unit.fires`, `known_fires`). It learns of one when it or a creature of its own has the spot or its doorway in range and line of sight while it burns or is burnt (`_see_fires`, with the K1 eyes), stands in it, is kept out of it as a young one, is refused there with N, or is woken there. Every choice goes by those alone (`_burnt_cells(u)`, `shaded_known`, `nest_burnt(u, known=True)`, `young_layer(u)`: one path layer for each set of known fires, 0.3 ms on the Mac to make); sight, burn, damage and sleep go by the truth. A bot that learns of one on its way drops a path that leads through it.
     **The village's bots the same** (cto, 2026-12-27): a hero bot leaves out as a raid's goal only the nests its village's bots burnt themselves (`bot_fires`, known to all of them) and those a person burnt that it saw burning or burnt itself (`Unit.fires`, `fire_known`); the news of a fire names no place. One it saw burning it believes in until the fire's time is through, also if it was broken off since. A raid whose nest turns out to be a person's fire goes home at once (no search, no storm); that nest is done for that day, its traces keep their worth, and the raid counts for the day. Tests: `test_no_takeover.py`.
SH4 Layer cost on a Pi 5 (inside T1's 10 ms median):
   - static part (trees, occluders, terrain, covers) per bucket is precomputed offline by a script into
     `fang_shade_<map>.bin` (bit-packed, ≤ 400 KB raw for 72 × 40 000 cells), loaded once per process, shared by
     matches; its hash is checked against the map hash by a pytest (stale file = fail). No per-match precompute; match
     start adds ≤ 200 ms.
   - dynamic part (≤ 200 buildings) is a per-cell count array for the current and the next bucket: build/destroy
     adds/subtracts only that building's shadow polygon (box swept along the sun, ≤ ~60 cells) and bumps
     `shade_version`; the next bucket's dynamic layer is built time-sliced (≤ 25 buildings per tick) during the
     current bucket, so a bucket switch is a pointer swap.
   - per-tick shade work (exact queries for ≤ 6 vampires + slicing) ≤ 1 ms median, ≤ 3 ms p99 on a Pi; a counter in T1.
   - test: after 100 random builds/destroys across 10 buckets the incremental layer equals a full recompute;
     cells touched per build = that building's shadow polygon.
   - built (step 6a, game-dev 2026-12-17): as above, terrain not a caster (neither side draws it, see the plan's 6a
     Built note), slice 10 buildings a tick; Mac at 6v6 max load: median 0.03-0.07 ms, p99 <= 0.3 ms (`shade_ms`).
SH5 Moving shade and level 1-2 vampires (owner Q6: "the game won't even let them path to the daylight"):
   - L1-2 day pathing treats as walls the cells not shaded for the next window W = 3 buckets (≈ 12 s at Normal,
     scaled by speed); path cache key adds the shade bucket (I2), repaired lazily when the next waypoint loses shade
   - movement (WASD and path steps) of an L1-2 vampire into a point where `shaded()` is false is refused at the
     shade edge, like a wall
   - shade vanishing under it: the server warns (`shade_ends_in` seconds, own vampire only, HUD status slot) when its
     cell leaves the window. A vampire **bot** still caught in sun auto-retreats (never a person's vampire: owner's hard
     rule 2026-12-25; it is only warned and keeps its keys) to the nearest cell shaded for W (BFS on the
     layer inside the I2 expansion budget) and takes sun damage per the
     formula meanwhile (game-designer may set a grace time; number goes in N-table)
   - L3+ move freely; sun damage uses `shaded()` only
   - bots plan on the static layer + buildings in their K1 store; they sense the sun on their own position
   - tests: an L2 path never crosses a cell sunlit within W; an L2 caught by moving shade reaches shade and is
     never steered through sun; an L2 cannot WASD into sun; L5 burn follows the formula within 1%
SH6 (**deferred at step 6a**, game-dev 2026-12-17: every night light value outside a pool, moon 0.15 or moon shade
   0.05, is below T_detect 0.4, so moon shade changes the look and never the detection; the server uses moon 0.15 by
   night until a step makes moon shade matter) Night: sun damage is off, but moon shade counts for concealment (CL1): `moon(s)` uses the same casters and
   queries (SH3, own 48-bucket offline layer). The moon shadow is rendered from the same function and passes the same
   SH7 match tests (night shares), at ≤ the SH9 cost (same single shadow map, the light switches sun → moon).
SH7 Rendering matches the server: "it looks shaded" == "it is shaded".
   - the directional light direction is `sun(s)` from the interpolated server clock (N3), never a client timer
   - tree shadows come from instanced crown proxies (castShadow on, colorWrite off; one draw call per primitive kind, ≤ 3, ≤ 30 tris per
     proxy); the visible foliage does not cast. Buildings cast with their model only if its silhouette stays within
     the server box + 0.3 m, else with a proxy box. Terrain chunks cast.
   - match test (vitest, CI): from the server fixture (6 shares: 0.05, 0.25, 0.5, 0.75, 0.95 + one with 20 built
     walls/towers, 500 points each, `shaded()` truth), raycast the client's caster proxies toward `fangSun.ts`:
     ≥ 99% agreement
   - match test (harness, the step that lands it): a top-down shadow-mask render (ShadowMaterial on a flat white
     ground) at the same shares vs `shade_layer`: ≥ 95% of cells agree and every mismatch is within 1 cell of a
     shadow edge
   - the vampire's HUD shows in-sun/in-shade from the server value, so a player can always check
   - ruling (cto 6a round 2, 2026-12-17): at sun elevation < 20° the harness mask may have mismatches > 1 cell from an
     edge only as isolated specks (connected group ≤ 2 cells, far tree tips grazed by a low ray), ≤ 20 cells per
     share, overall agreement ≥ 98.5%; at ≥ 20° the 1-cell rule stands. No finer proxy (would push the SH9 shadow
     pass for ~0.03% of cells). Specks are too small to plan around and the HUD status (server truth) settles any
     doubt. Any larger group fails. The crown scale (1.18) must keep the visible crown within the proxy ± 0.5 m (SH2;
     art-director checks); if it doesn't, scale the server crown table to match rather than the proxy alone.
     Measured 6a: 98.94-99.32%, 0-10 far cells per share.
   - ruling 2 (cto, 6a at 261c3983): below 12° elevation (shares ≈ 0-0.03 and 0.97-1) a grazing ray stretches any
     crown error by cot(E) ≥ 4.7, so groups ≤ 3 cells, ≤ 40 off-edge cells per share, agreement ≥ 98.5%. 12-20° keeps
     ruling 1 (groups ≤ 2, ≤ 20), ≥ 20° the 1-cell rule. No code change: a larger shadow bias would detach shadows at
     every share (SH9 ≤ 0.2 m), and scaling the server crown table would move gameplay shade and re-open SH10. Measured:
     0.01 98.77% / 29 / group 3, 0.99 98.82% / 34 / group 3.
SH8 Actors cast small shadows for grounding (cosmetic); they shade nothing on the server and are left out of SH7.
SH9 Shadow quality inside F/R (one directional shadow map, L2):
   - 2048², PCF soft (no VSM), one fitted ortho camera, ≤ 80 m around the player, snapped to texels (no shimmer),
     extended toward the sun by L_max so long dawn/dusk shadows from casters outside the view still land
   - no cascades (CSM multiplies the shadow pass); revisit only if B3 shows blurry near shadows
   - shadow pass ≤ 60 draw calls, ≤ 150k triangles, ≤ 2.5 ms of the 8 ms render submit at 4x throttle
   - the shadow map re-renders only when the camera moved ≥ 1 texel or the sun ≥ 0.1°, or casters changed
   - bias tuned so acne/peter-panning stays ≤ 0.2 m (the mask test catches it)
SH10 Validator (M4, M5) runs on all 72 buckets: every nest spot shaded all day (roofed covers pass by rule), sunlit
   gaps per nest area measured at the worst bucket against the tiers (A ≤ 13 m, B ≤ 10 m, C ≤ 5 m), shade-only
   L1-2 paths (or "night exit only") at every bucket; still ≤ 2 s (it reads the offline layers).
SH11 Shade is not fog of war (fog = what a viewer knows; shade/light = a property of the spot), but it IS
   concealment against humans (owner 2026-12-17, see CL). Shade and darkness never hide humans from vampires.
SH13 (cto step 6a review 2026-12-17) Deferral rulings:
   - SH6 moon layer deferred: accepted while every night value outside a pool stays < T_detect (a pytest pins it);
     it comes back with any step that lets moon shade change detection.
   - Terrain casting deferred: accepted because neither side draws it (SH7 still holds). Fang Vale has up to ~4.3 m
     rise over 20 m (≈ 12°, steeper than E_min 10°), so dawn/dusk terrain self-shade is missing on both sides (it only
     removes shade for vampires: the conservative side). It must land before the map generator or any map whose
     validator finds a slope steeper than E_min over ≥ 10 m; the validator prints that slope from now on.
   - Not deferrable in 6a: the SH7 harness shadow-mask render (≥ 95%, mismatches within 1 cell of an edge, at the 6
     shares) and the SH9 shadow-pass numbers (draw calls ≤ 60, tris ≤ 150k, ms at 4x throttle) in the Built note.
     The ms are a **processor** limit (2026-12-27): Chrome's `gl.finish` doesn't wait for the graphics card; reading one pixel back does.
SH12 What lands when:
   - **4b (now):** `sun(s)` + `fangSun.ts` with the SH1 test pair; the directional light driven by it and `moon(s)` at night (the sun moves
     on screen; nothing in 4b depends on shade, so the static H4 bitmap is not contradicted); crown-proxy data in the
     map schema + N2 export (z_c, r_c per tree, can be table-derived); caster proxies instanced and the SH9 fitted
     camera; tree foliage set to not cast. No server shade change.
   - **6a (new step, before vampire core):** SH2-SH5, SH7 match tests, SH10 validator + map re-check, H4 retired.
     Sun damage never ships on a fixed server sun under a moving rendered sun.
   - CL6 missing-person notice lands with step 7 (knowledge).
   - **6a** also lands CL1 (`light()` + test pair); **6:** sun damage, L1-2 rules and minimal bots on SH3/SH5, human
     bots already use CL2 `detects()`; **7:** CL2-CL4 in `perception.py` with the leak tests. **9:** bots use the layer (SH5). **11:** B3 records the
     shadow pass ms and draw calls.

### NV: night vision (owner rule 2026-12-17, "vampires have night vision ... humans must create light sources")

NV1 Per-side night sight in the K1 store (server decides; rendering never does):
   - vampire side: at night sees about as far as by day (game-designer sets it: N11 night 30 m → ≈ the human day
     40 m); LOS (H2) still applies; forest canopy limits as by day
   - human side: at night sees a target only inside a lit area (torch, brazier, fire, carried torch, signal fire)
     with LOS, or within the short unlit range (N11: 8 m); moonlight adds no sight in v1 unless the game-designer
     sets a moon factor
   - light sources are visible from far: a lit pool and anyone standing in it is visible to both sides within its
     visibility range (N11: 30 m humans, 50 m vampires) along LOS; a human carrying a torch is easy to spot
   - lights come from the server light list only (H3), ≤ 32 (cap); carried torches count
NV2 Leak test per side (K2 extended): at night a human client's view never holds a vampire/creature outside lit areas
   + unlit range; a vampire client sees humans at the night-vision range; dark areas never leak via fx, sounds or HUD.
   Tests also: a human standing in light is seen by a vampire at 50 m, not at 51 m; torch carried vs dropped.
NV3 Rendering per side (one client build, the look picked by the player's side from the view):
   - human view: the existing night look (moonlit, torches as warm pools, darkness outside lights), L1 rig
   - vampire view: a stylised night-vision look at near-day readability (art-director defines it in the style guide:
     palette/tint, contrast, how light pools look to a vampire); done as uniform/fog/tone-map changes and one
     post-pass at most (≤ 1 ms at 4x throttle), no extra lights, no material swaps (L3, R4)
   - both views are in the same F/R budgets; the vitest light-count test (L1) covers both looks
   - the human view must not render what the human cannot know: unknown units are not in the scene at all (K1), so
     darkness is never the only thing hiding them
NV4 Shade and light together give one light level per point (CL1): by day shade decides sun damage and concealment,
   at night light pools and moon shade decide concealment. Light pools never hurt vampires unless the design adds it.
NV5 When: 4b uses the per-side sight radius with the NV1 numbers (vampire near-day at night, human 8 m unlit +
   light pools from the static/torch list) and the two looks (art-director brief for the vampire look);
   step 7 does the full NV1/NV2 in `perception.py`.

### CL: concealment in shadow and darkness (owner rule 2026-12-17, "hide in a shadow and go undetected")

Replaces the earlier "a unit in shade is still visible in LOS" default. A vampire whose spot is dark enough is not
known to human players or human bots, even in LOS. Shade and darkness never hide humans from vampires (night vision).
CL1 One server light level per point, `light(x, y, t)` in [0, 1], the same model the client renders:
   - day: sun if `shaded()` is false (SH3), else a shade level (default 0.3; deep shade under ≥ 2 overlapping
     casters or roofed cover 0.15)
   - night: moon level (default 0.15 in moonlight, 0.05 in moon shade) + light pools from the H3 light list
     (falloff curve shared with the renderer's point-light/glow falloff; carried torches included)
   - constants in `fang_sun.py` + `fangSun.ts`, exported with the map hash; vitest/pytest pair agree within 0.02 at
     2 000 sampled points × 6 day/night shares; the harness mask test (SH7) extends to a light-level render
CL2 Detection rule in the K1 store, one function `detects(observer, vampire)`, used by human players' views AND
   human bots (fair perception, same call): a human observer character sees a vampire only if LOS (H2) holds, it is
   within range, and `light(vampire) ≥ T_detect` (default 0.4). Exceptions (owner 2026-12-17: "touching distance
   should reveal it, attacking too. but only for the character involved"):
   - touch range (game-designer sets it; cto placeholder 1.5 m) and the vampire attacking/feeding that character
     reveal it for a reveal duration (game-designer sets it)
   - the reveal is per observer character only: never shared with the team, the player's other units or the
     knowledge store of anyone else. It spreads only via the normal channels (K4: a report reaching a hero/bell,
     the bell, the character surviving to tell)
   - no scent detection: dogs do not smell vampires (owner); dogs/kennel stay out of v1 until the owner decides
   - sight cost stays inside K5 (light is an O(1) layer lookup + ≤ 32 light terms via the T2 grid)
   - leak test: a vampire revealed to one character (touch or attack) gives nothing to a teammate standing beside it
     (that teammate's player view and bot inputs are identical to the no-vampire run) until a K4 report arrives
CL6 Missing-person notice (owner 2026-12-17): an AI townsperson who doesn't come back (killed, hidden, enchanted away)
   is noticed as knowledge, not as a global alarm:
   - a villager is "missing" when it is unseen by any human for the game-designer's time (e.g. past its job's
     expected return, or at a roll call at dusk/dawn) and not known dead
   - the notice enters the K1 store of the human who would notice (the storehouse/bell area, its job giver) and
     spreads like any other info (K4 reports, bell); it holds the last-known position and time, never the cause or
     the vampire
   - tests: a notice never carries the killer, cause or current body position; it reaches a far hero only after the
     K4 walk delay; a villager hidden-killed produces exactly one notice
CL3 A concealed vampire is absent from the human view (K2/NV2 leak test extended, per side, day and night):
   - no id, position, level, footstep/sound/fx event, minimap/marker, last-known update, HUD count or bell
   - no bot reaction that reveals it: human bots act only on `detects()`; test that a bot's behaviour with a
     concealed vampire in LOS equals its behaviour with no vampire (same seeded actions)
   - the last-known marker from earlier sightings stays where it was last detected, never updated while concealed
   - timing: no branch that makes the view size or send time depend on a concealed unit (fixed-shape view)
   - bodies (cto step 6 review): a body that a vampire undetected by humans feeds on, drags or covers keeps, in every
     human view, the position and state it had when last seen untouched (not drained, not sinking, no jump when the
     drag ends); a body hidden while unseen leaves a human view only once no human sees its spot. Leak test: a
     concealed vampire feeding on, then hiding, a body a human watches gives that human the same view as a run with
     no vampire.
   - ruling (cto step 6 round 2): a human within 2 m of a masked body nobody is working on sees its real state
     (drained, moved, gone). That is evidence of a past visit (owner: evidence links the sides), not current presence,
     so it is allowed. While a vampire works the body it stays masked even at 2 m (only touch/attack reveal the vampire).
CL4 Rendering: the human client draws only what its view holds, so a concealed vampire is not in the scene (not just
   dark). The vampire player gets an in-shadow/visible indicator from the server value (HUD status slot) so "I look
   hidden" == "I am hidden".
CL5 Design hooks for the game-designer (numbers + rules, not built until a step names them): vampires putting out
   torches/braziers (act with S2 checks; light list update ≤ 1 tick), nests in deep shade as defence, humans
   lighting the nest area, flares/thrown torches revealing a radius. Each added verb gets an S2 row and a leak case.


### RO / FO: rotate while placing (step 6b) and followers (step 6c) (cto, mode=plan 2026-12-18)

Keys today (fang.ts): humans have B build, 1-9 picks (popover open), F follow, G gather, E build sites, T hunt, H hold,
Q ring, X strike, R turn (picked piece only); F/H/N as vampire acts never fire for humans (the order branch returns
first). So 6c reuses F/H/E with no clash. Shift is free on keys (it is only read on the mouse, as the wall run).

RO1 Facing `f` in 0-3 on the place act (S1: an int in 0..3, else a no-op; the old `r` field is dropped, not aliased).
   Server: `along_x = f % 2 == 0`; the nav footprint, the SH2 shade box and the occluder all come from the swapped
   (w, d), so every box stays axis-aligned (SH7, no rotated boxes). `f` only picks the door/ladder side (`_door` uses
   it, no longer "the side facing the village") and the model's yaw.
RO2 Tests: for every kind and f 0-3, nav cells touched == footprint (I1), the shade box sits on the footprint, and
   `shade_layer` incremental == full recompute after building one of each facing (SH4). Vitest: each kit model at
   yaw f·90° fits inside the swapped box + 0.3 m (asymmetric models: storehouse door, gate, tower ladder).
RO3 Wheel: listened to only while a piece is picked, `passive: false` + preventDefault then (no page scroll), and one
   step per wheel notch (accumulate deltaY to ±100, so trackpads don't spin it). No camera zoom on the wheel.
FO1 S2 follow (the `follow` act carries a villager id or none):
   - the id is an int, a living human-side worker/soldier, within COMMAND_R of the player's living hero, and in that
     player's current view (today: own-side rows; from step 7 the K1 rule) — else the same no-op as a missing id (S3)
   - a villager follows at most one hero; the plan states whether F takes another hero's follower (shared control) and
     a test pins it
   - Shift+F = the step 5 crew rule; H unfollows only this player's followers
   - per player ≤ 4 follow/hold acts a second (InputLimiter); followers per hero capped (≤ 20, module constant)
FO2 Actions through a follower: the follower is chosen and the cost paid in the same server call; no follower = no
   cost, no site, and `noorder` goes to that player only (fx `to`). Its text never depends on enemy units (no
   "your follower was killed" from an unseen kill: CL6 decides when a loss becomes known).
FO3 Leaks: the follower count and list cover own units only. From step 7, a follower that dies out of every human's
   sight stays counted until the CL6 notice reaches this player (test then).
   - (cto 6c review) the same holds for the upgrade refund: from step 7 a refund for a follower that died out of every
     human's sight lands only when the CL6 notice reaches that player (stock is shared, so a refund is a signal)
FO4 Tick cost: following must not turn into one A* per follower per think:
   - a follower re-requests a path only when the hero moved ≥ 3 m since its last request AND the straight line to its
     slot is blocked on the nav grid (DDA, ≤ 30 cells); else it steers straight to a formation slot around the hero
   - ≤ 1 follow path request per hero per think (the group shares the leader's path, each with its slot offset)
   - test: 6 heroes × 10 followers walking for 20 s at max load: path expansions ≤ BUDGET every tick, T1 median
     unchanged within +0.3 ms Mac, every follower within 8 m of its hero after the hero stops for 3 s
RO4 (cto, sticky placement 2026-12-18) Placement bursts (6 players × 4 place acts/s, ≤ 24 unbuilt sites each):
   - static: room.py resends the whole static at every 10 Hz send whose version changed (~10-16 KB at 200 buildings,
     ≈ 1 MB/s for 6 humans in a burst, over N1's 0.6 MB/s). Cap static resends at ≤ 2 Hz per viewer (latest wins),
     or send building rows as a delta; a pytest bursts 24 places/s for 10 s and asserts ≤ 0.6 MB/s for 12 viewers
   - nav: coalesce `nav_version` bumps and the region-label rebuild to ≤ 1 per tick, however many places land in it
   - the InputLimiter counts refused place acts too; the 24-site cap and the 200-building cap are both checked before
     paying (S2), and a refused click pays nothing (test)
   - unbuilt paid sites block nav like buildings (step 5); the game-designer confirms a field of 10-wood sites isn't an
     instant wall (else a site blocks nav only from its first build stage)
   - H back to remembered jobs re-validates the job (node exists, herd alive, site not done) before assigning

### CA: character art fixes, feedback 2026-12-18 (steps F1-F6) (cto, mode=plan 2026-12-18)

Plan: [Player feedback 2026-12-18](../arcade/of-fire-and-fang.md#player-feedback-2026-12-18-character-art-fixes-planned-2026-12-18).
Art and one client placement change only; server, snapshot, pods and tick (T, N, P) are untouched. R2/R3/F/A apply
unchanged; these items make them checkable per step. Every F-step's build candidate is reviewed against CA1-CA9.

CA1 Triangles at game LOD (the game's own LOD, not the Menagerie hero LOD if one exists), per R2:
   - `fang-hero`, `fang-soldier`, `fang-worker`, `fang-worker-girl` ≤ 4k each, carried props (spear, bow, quiver,
     axe, bucket) included; vampire ≤ 5k; a drag-pose body ≤ its creature's budget (human ≤ 4k, deer ≤ 1.5k)
   - a Mixamo/CC-BY source above budget is decimated (gltf-transform / Blender decimate, UV seams kept) before it
     ships; the artist's report lists tris per asset before/after
   - an art test (vitest or `verify-art.sh`) reads each changed GLB and asserts the cap, so a later swap can't creep
CA2 One skinned primitive, one material per character at game LOD (art brief 6.x, R1 actors ≤ 40 calls):
   - F2's kettle helmet is **merged into the soldier mesh, skinned 100% to the head bone** (same atlas), not a
     separate Object3D parented to the bone (that is +1 draw call and +1 material per soldier on screen)
   - F5's skirt fix lives in the same mesh (weights or helper bones), no second skirt mesh
CA3 Textures (R3): one ≤ 1024² atlas per body, sRGB albedo + at most one packed ORM/normal at ≤ 1024; the new soldier
   replaces Peasant Man's soldier atlas, it does not add one. GPU texture memory after F1-F6 ≤ 96 MB (renderer.info
   once at the B1 scene, F2 and F6 Built notes).
CA4 Skeleton and skinning (F: animation/skinning ≤ 4 ms at 4x throttle, 12 actors):
   - ≤ 4 influences per vertex; bones ≤ 70 per skeleton (Mixamo 65 + ≤ 5 skirt helper bones for F5)
   - **no runtime cloth, spring-bone or physics** for the skirt, and no per-frame CPU vertex or IK work for arms,
     helmet or grip: all fixes are baked into weights, bones and clips
CA5 Clips (F1, F3, F4, F6):
   - resampled to ≤ 30 keys/s and redundant keys dropped (gltf-transform `resample` + `dedup`), root motion stripped
     to in-place as today; total animation data per body ≤ the size it replaces + 25%
   - each GLB (mesh + atlas + clips) ≤ 1.5x its current file size; first-visit match download ≤ 15 MB (R3), number
     in the F6 Built note
   - clip names stay the ones the game maps (`idle walk run chop fill hide-drag ...`); a renamed or added clip updates
     `menagerieModelClips.json` and its test in the same commit
   - every changed clip is in the shared GLB cache (A3): no second load of the same body for a new clip set
CA6 Timing constants follow the clips: if F2's shoot or F4's chop contact frame moves, `SOLDIER_LOOSE` / `SOLDIER_NOCK`
   / the chop stand-off in `fangLogic.ts` are re-measured from the clip (frame / 30 fps) and their vitest updated;
   the server is not touched (its timings are its own).
CA7 F6 drag placement (game-dev, `fangScene.ts`, `menagerieLogic.ts`):
   - the dragged body is the kind's **baked drag pose, instanced like the 6.3 bodies** (one InstancedMesh per kind and
     pose, shared material incl. the drained swap): no SkeletonUtils clone, no mixer for the victim
   - placement per frame from a constant grip offset (vitest: body origin behind the vampire at arm's reach, gap at
     the hands ≤ 5 cm) or from one hand bone's `matrixWorld` read into module-scope scratch vectors; zero allocations
     on that path (A1 alloc vitest extended to a dragging vampire)
   - the body follows the ground height (no float, sink ≤ 3 cm as 6.3) using the existing heightfield sampler, ≤ 1
     sample per dragged body per frame
CA8 Measurement (B1, ≤ 1 min each): after F2 and after F6, one `renderer.info` read (calls, triangles, textures) and
   a 10 s `performance.now()` mixer/skinning number at the B1 scene (night village, 12 actors, 4x throttle) with one
   vampire dragging; limits: calls ≤ 120, tris ≤ 400k, mixer+skinning ≤ 4 ms. Recorded in the step's Built note.
CA9 Sources and secrets: Mixamo FBX/GLB come from the private S3 art bucket via the existing pipeline; nothing
   Mixamo-raw is committed or served unprocessed; tokens stay in `art-work/tokens.env` (never in git);
   every new body/clip has its /credits line (CC-BY/CC0/Mixamo) in the same deploy. No new npm/pip dependency.

### Review: steps 8 + 9 (cto, mode=review 2026-12-18, at 36752bcc)

Measured (lab-node-1, Python 3.13, same code): max-load night tick median 4.86 / p99 7.19 ms, day (L5 vampires)
6.65 / 10.62 ms; tracemalloc peak 4.7 MiB; flee search 1.0 ms a call, 12 at once 11.7 ms in one tick. P1 triggers not
hit: requests stay 250m / 128 Mi / 384 Mi. Rulings:
- RV1 (K2) A fx event carries only what its receiver may know: `bhit` goes as `{k, b}`; the attacker id stays on the
  server. Test: the serialized fx a human gets from a concealed or unseen attacker has no `a`.
- RV2 (SH4, I2b) A bot's shade-window check costs O(1) a cell: non-live dynamic buckets are built once per
  (bucket, shade_version) or kept live time-sliced, never rebuilt per `cell_shaded` call (measured 2.2 ms Mac each at
  190 buildings). `pick_hide` worst case over the 9 nest spots at max load ≤ 1.5 ms Mac (was 30 ms).
- RV3 One-off bot plans (`bot_ring`, 12-13 ms Mac / ~29 ms Pi) run at match start (inside SH4's ≤ 200 ms start), not
  in a play tick.
- RV4 (A1, A3, F1) Creatures: no `new THREE.*` per frame (scratch vectors, scratch Matrix4 for the wall shake), one
  `.animal` fetch per kind per page (memoized promise), mixer/animal update only in frustum + 10%, 15 Hz past 60 m.
- RV2b (cto re-review at ec492344): the memo must survive building changes. `Dyn.add/remove` clear it, so the first
  search after any build rebuilds 4-5 window buckets in one tick (2.2 ms Mac each at 190 buildings): pick_hide cold
  11.6 ms Mac / 22.5 ms Pi, warm 0.4-1.9 ms. Fix: rasterize the changed building into every memo array (±1, as for
  `cnt`/`todo`) instead of clearing, and fill a missing window bucket time-sliced (`todo`, ≤ 25 buildings a tick), never
  whole inside a bot think. Test: after a build, the next pick_hide at max load ≤ 1.5 ms Mac, and memo == `full(b)`
  after 100 random builds/destroys.
- RV2c (cto ruling at f787ef9e): accepted. Measured worst case over the 9 nest spots at max load with all 66 humans seen,
  buckets ready (19 ticks to fill the 6-bucket window): Pi 1.1 ms median / 4.0 ms max, unchanged after builds (memo
  updated in place); Mac 0.6-0.7 / 2.2 ms. Day tick on the Pi: median 7.9, p99 15.5 ms. ≤ 4 ms Pi for one search a tick
  in the whole match is the budget; HIDE_EXPANSIONS stays 1500. The pytest ceiling (4.5 ms) guards it.

### Review: N16 steerable drag + F4 wood stands (cto, mode=review 2026-12-18, at f5e4f871)

Measured (Mac, native Python 3.11, max load): night tick median 2.5-3.3 ms (noise; no change from N16 vs bf78ac1f).
- RV5 (T1, I3) N16 accepted: `_drag_tick` is ≤ 6 `_free_nav` calls a dragging vampire a tick; `bot_drag_spot`
  (64 samples, torch_light, seen humans only) 0.9-1.1 ms Mac / ~3.5 ms Pi, once per hide start in the bot's think
  slot: inside RV2c's "≤ 4 ms Pi for one search a tick". `drag_rows` 0.005 ms a view. N1: `dr` ≤ 6 triples, `me.drag`
  2 ints. K1: `dr` only when vampire and true body row are both in the view; the 2 m check is at the last-seen spot;
  `hrow == []` never re-captures. S1: `drop` is on the allowlist and vampire-only; steer reuses the clamped move.
- RV6 (T1 p99) F4 wood stands: the nav-bump re-pick is 0.25 ms Mac a node (0.73 ms for all 3), fine. The cold
  `_wood_sides` build is ~2 ms Mac a node and runs lazily in the first woodcutter's tick: 3 nodes in one tick =
  10.6-12.6 ms Mac (~35-40 ms Pi) > p99 25 ms. Fix: `_wood_sides` depends on the map only, so build it for every wood
  node in `_village_init` (or a module cache keyed by map_hash), never in a play tick. Test: after `begin()`,
  `_wood_geo` holds every wood node, and a tick right after a nav bump with 48 woodcutters ≤ 2x the steady median.
  Also `wood_stands` re-picks each time a group grows by one: pick WOOD_STANDS (or the node's group cap) once per
  nav_version instead.
- RV7 f5e4f871 breaks `test_all_bot_6v6_night_1_loses_at_most_one_vampire_...` (2 vampires die; passes at 30679348):
  a deploy blocker. game-dev finds why the new stands change the night-1 fight and fixes code or (with game-designer)
  the expectation.
  - Ruled (game-designer 2026-12-19, design doc N12 "Round 3 ruling"): a code fix, not an expectation change. The
    bot's L3 day hide walked through 1 sun cell in a hunter's sight. Hide ways cross 0 m of sun. The test becomes a
    seeded rate: no deaths on day 1 in the default suite, and ≤ 1/6 of vampires dead over seeds 1-30 (slow).
- I2b applied to three more Mac timing gates (assert ~2x, print the budget): skimmer Q7 fields 50 → 100 ms,
  fangBuildings 200-changed 4 → 8 ms and one-changed 2 → 4 ms, T1 Darwin 3 → 6 ms.
- RV5-RV7 re-review (cto 2026-12-19, at b6c1f65b): PASS. Mac native: max-load tick median 2.4-2.7 ms; wood re-pick
  0.17 ms for all 3 nodes, sides from the process cache (0.01 ms); a nav-bump tick 4.5-4.9 ms with or without the
  re-pick (the rest is the pre-existing nav caches, ~16 ms Pi < p99 25). RV2c holds: pick_hide warm 1.36 / after a
  build 1.41 ms, one exact way check a tick (shared `_hide_tick` gate) worst 0.70 ms Mac (~2.4 ms Pi ≤ 4). bot_drag_spot
  0.66-0.86 ms. All 480 fang tests pass; the 30-seed rate test is @slow.
- RV8 Default-suite cost: a single test ≤ ~15 s Mac native is fine (deploy tests run before the lock). The N16
  bot-hide test is 15 s native (~35 s under Docker load) and the three 6v6 seeds 12-13 s each. Next time those files
  are touched: default = seeds 1-4 of the N16 test (≥ 4 hides, same 80% / 8 m rules), seeds 1-8 under @slow.

### WP: soldier weapons, N17 / WP1-WP7 (cto, mode=plan 2026-12-19)

Plan: [Soldier weapons](../arcade/of-fire-and-fang.md#soldier-weapons-one-weapon-each-four-roles-planned-2026-12-18),
numbers N17. **Ownership:** this session (game-dev) does WP2 server + game rules and the WP3 HUD/loader code; the
soldier art, the four props and their clips (F2b, WP4) belong to the other session ("New feedback"): WP3 only reads
its GLBs and never edits `src/art/` soldier files or `docs/art/`. Until F2b lands every soldier shows the bow model.
Evidence read: `fang_vampire.reach_blocked` scans every building (bbox first) and `_strike` calls it **every tick**
for every unit in reach, not only on the blow tick; a synthetic copy of the scan costs ~9 µs Mac a call at 200
buildings (~27 µs Pi). With 3 m pikes more pairs are in reach, so this is the item to fix.

WT1 (T1, T2) Reach checks cost:
   - `reach_blocked(u, t)` runs only when a blow is due (`t >= next_strike`) and in `engage()`'s candidate list; a
     unit standing in reach between blows does no wall scan. Bots that lose a target to a wall find out on the blow tick.
   - the building lookup goes through the nav grid (the ≤ 3 m segment crosses ≤ 3 cells of 2 m: DDA over the cells, a
     cell→building id map maintained by the I1 footprint update) or a building bucket grid; never all buildings
   - pytest timing: `reach_blocked` ≤ 3 µs Mac a call at 200 buildings (assert 6 µs, print 3, I2b rule); a counting
     monkeypatch: 40 soldiers standing in reach of a vampire for 20 ticks at STRIKE 1 s make ≤ 40 x 2 scans, not 40 x 20
   - pike reach is per-weapon data (`WEAPONS[w].reach`), not a wider MELEE_R: the vampire's, creatures' and other
     weapons' 2.0 m stay; every near query keeps its radius ≤ LEASH_R 8 m (no new radius, no new grid pass)
WT2 (T1) Strike timers: one `next_strike` per unit as today; interval, first blow and the ATTACKING window
   (`strike_end`) come from `WEAPONS[w]` (dict lookup, no new per-tick list or timer object). Axe: first blow 2.0 s x f
   after engaging, re-target does not reset an axe already mid wind-up on the same target. Pike AI stops at 2.8 m and
   strikes ≤ 3.0 m with no stop/go oscillation (pytest: pike vs still bear, 10 s, mx/my stay 0 after first contact).
WT3 (T1) Max-load tick: `test_fang_tick_at_max_load` with the start kit (bows + swords) plus 12 pikes and 12 axes in
   melee at night: Mac median within +0.3 ms of the pre-WP2 run on the same machine; the Pi day median is recorded in
   WP2's Built note. No per-tick loop over all soldiers to find "who is armed with what".
WN1 (N1) Snapshot bytes: the weapon rides in row[1] (6 bow, 10 sword, 11 axe, 12 pike); the row stays 7 ints, no
   `w` key in any row, static or `me`. pytest: max-load steady view size is the same as before ± 2% (only digit width).
   A re-arm changes one row once (the delta sends that row, nothing else). The arm info/hint lines are fx events
   `to=pid`; any "arming" state for own followers in `me` is ≤ 1 small int per follower, own followers only (FO3).
   Client constants (prices, tooltips) are never sent.
WK1 (K1, K2) Weapon masking:
   - the vampire side gets the code only in rows of units it sees this send; a ghost/body keeps the code from its
     last sighting (re-armed out of sight shows the old weapon); K2 leak test extended: re-arm a soldier while no
     vampire sees him, assert every vampire view keeps the old code until a sighting, then the new one
   - arm fx, "walks to the storehouse" lines and refunds go to the human player (`to=pid`) or human side only, never
     to vampires; a refund for a follower that died unseen lands only with the CL6 notice (FO3)
   - vampire bots' threat weights (bow 4 / sword 6 / axe 7 / pike 5) read the weapon from the bot's knowledge store
     (last-seen code), never `unit.w` (`bot_threat` today keys on `x.kind` of the live unit: change it); test in
     `test_bot_perception.py` style: re-arm unseen does not change the bot's threat sum
WS1 (S1, S2, S3) The `arm` act:
   - `t == "arm"` on the allowlist; `w` must be a `str` in {"bow","sword","axe","pike"} (exact, no coercion), else no-op
   - **no unit id from the client**: the server arms the hero's newest living follower (`followers(hero)`, own side).
     If the plan keeps an id, it is an int, own-side, following this hero, else the S3 no-op (same reply as missing)
   - order of checks, all before paying: rate (shares `_follow_rate_ok`, ≤ 4 acts/s; refused acts count) → hero alive
     and human → follower exists, worker or soldier with another weapon, not already arming → a done storehouse exists
     → stock ≥ cost → pay and assign the errand in the same call (FO2). Any refusal pays nothing; the hint goes `to=pid`
   - one pending arm per unit: a second arm on it while walking is a no-op (or replaces it with the first price refunded
     exactly once; the plan picks one and a test pins it); death/release before arming refunds once; re-arm refunds the
     old weapon once. pytest: 20 rapid arm/re-arm/release cycles leave stock ≥ start and never above start + refunds due
   - planner check (economy, game-designer): the start-kit swords refund 10 W + 5 St on a swap though nobody paid
     for them; confirm that is intended (no repeatable loop exists since there is no disarm)
WB1 (I3) Bot planning cost: arming decisions run in the bot's think slot (tick % 5), never per tick:
   - Normal: per think, one pass over own done ring towers (≤ 12) and own soldiers to find an unmanned tower; pick the
     unposted sword by straight-line distance, then one arm errand = one path request on the existing PathQueue
     (the upgrade errand route, I2b budget unchanged); dusk-60 s and SPARE checks first (cheap exits)
   - Hard: the 2 axes are planned once per raid decision, the 2 pikes once per `bhit`/bell event (event flag, no polling)
   - storm rule: best soldier's 15 s total is a table lookup
   - pytest: one bot think with arming ≤ 0.3 ms Mac at 6v6 (assert 0.6); `test_fang_bots` 6v6 night: path
     expansions ≤ BUDGET every tick while bots re-arm
WC1 (R1, R2, R3, R4, A1, A3, F) Client cost of the four F2b variants (artist's deliverable; WP3 loader must keep it):
   - triangles: a soldier with its weapon ≤ 4k at game LOD (R2 villager cap includes the prop); each prop ≤ 400
     tris (pike shaft can be 6-sided)
   - draw calls: the weapon adds no per-soldier draw call: either merged into the soldier's skinned mesh per variant
     (same skeleton, same material/atlas) or one InstancedMesh per weapon kind (≤ 4 calls total); actors stay ≤ 40
   - textures: props live in the soldier atlas or one shared ≤ 512 props texture; no new texture per variant;
     first-visit download grows ≤ 0.5 MB for all four (skeleton and shared clips not duplicated per variant: one GLB
     with four props toggled, or prop-only GLBs + the shared rig)
   - new attack clips (sword 1.0 s, axe 2.0 s, pike 1.0 s): shared AnimationClips, one mixer per soldier as today;
     animation budget F ≤ 4 ms with 40 soldiers on screen at 4x throttle unchanged
   - all four variants loaded and `renderer.compile`d at the load gate (R4): the first pike seen causes no hitch
   - a re-arm swaps the variant only when row[1] changes (prop visibility toggle or pooled clone), no `clone()` per
     frame (A1 vitest covers a code change 6→12→10)
   - WP3 timing constants (interval, first blow, contact frame) equal the server's (vitest against a shared table)
WC2 (F2) Arm row in the Build popover: DOM built once when the popover opens; price strips and greyed state update
   only on stock change (cached strings); click only, no key binding (WASD untouched; vitest asserts no keydown handler
   maps to arm).
WR1 WP6 review checks WT1-WT3, WN1, WK1, WS1, WB1 against the build candidate; WC1 is checked against F2b when its
   GLBs land (other session's art review carries the numbers; this session's review only the loader/A1/R4 side).
- WR1 (cto review 2026-12-19, WP2 + WP3 client at 9ce2eb94, local candidate): PASS. Mac: WT1 40 soldiers x 20
  ticks = 40 reach scans, `reach_blocked` 1.32 µs at 200 buildings (4 m bucket grid, kept on place/destroy); WT3
  max-load tick 15eff42b 3.08-3.34 vs 9ce2eb94 3.07-3.11 ms median (no change), 12 pikes + 12 axes 2.89 vs 24 swords
  2.87; WB1 bot_arm think 0.021 ms. WS1: allowlist + exact str, no unit id, checks before paying, replace refunds
  once, 20-cycle and conservation tests pass. WK1: codes only in live rows, markers carry the plain kind (6), bot
  threat from its own memory's `c`. WC1: the actor is re-made only on a code change that changes the model
  (`blendUnits` keeps code/w). Ruling: the static's `arms` prices follow the existing `cost`/`upgrade` pattern
  (one source of truth, ~100 B per static): accepted, WN1's "never sent" means per-view. The L7 and bear-at-breach
  balance numbers are the game-designer's call, not a cto item.

### AG: animation state graphs (cto plan review 2026-12-19, plan "Animation state graphs" at 4eef9108)

Plan accepted with these requirements (AS7 checks them):
AG1 (F) `AnimFsm.step` + `request`: ≤ 0.05 ms a frame for 60 actors. Vitest: 100k steps of a mixed route set, best of
   5; prints the budget (20 ms) and asserts 40 ms (I2b). Only on-screen actors are stepped (F1); off-screen and fogged
   actors are not stepped and `snap` on re-entry.
AG2 (A1) Zero allocation in `request` / `step` / `snap`: no arrays, objects, closures or strings made per call; clip
   ids are small ints resolved per model at load. The alloc vitest (source check + heap delta over 10k steps) covers
   vampire sleep -> run, bear standup -> gallop and a dead row.
AG3 (load) `compile()` runs once per graph at module load: ≤ 64 states a graph (Int8Array next-hop), all graphs
   together ≤ 2 ms Mac (vitest, I2b ceiling 4 ms). Clip-name -> id maps are built once per model on load, never per
   actor or per frame.
AG4 (K1) The FSM reads only this viewer's rows. "Re-sight" = a uid absent from at least one received view (or a
   ghost/last-seen row replaced by a live one); first sight and re-sight `snap` with no transition, so nothing shows
   a turn the viewer did not see. A masked or ghost row (CL3, last-seen) freezes its FSM; a dead -> alive row is a new
   actor (`snap`). Test: a unit first seen moving draws `run` on its first frame; one that slept behind fog and walks
   out draws `walk`, never get-up.
AG5 (shared copy) The copy pattern stays (each Docker build sees only its own folder; a workspace package would change
   both images' build contexts for one ~300-line file). `animGraph.ts` goes into `test_shared_art.sh` (byte-identical
   `cmp`). Gap found: `deploy.sh` does not run `test_shared_art.sh`, so a drifted copy ships. Fix in AS1: deploy.sh runs
   `scripts/tests/test_shared_art.sh` before the lock whenever it deploys matchmaker-frontend or arcade-frontend
   (no Docker, < 2 s); a FAIL stops the deploy.
AG6 (R2/R3/CA5) Transition clips: GLB clip data ≤ +25% per body, each file ≤ 1.5x its current size, first-visit match
   download ≤ 15 MB; the clip-list test asserts the sizes. Procedural beast transitions are code-made curves (no file).
AG7 (server) No server change: no new field, state or rule. The cut rule (compressed ≤ 2.5x, cut by a 0.15 s fade past
   0.4 s x time factor; a death never waits) keeps the drawn position on the server's; vitest pins both numbers.

### AS7 review: animation graph in the game client (CTO, 2026-12-19, AS4 e84b4b5b + Menagerie 8389d535): PASS
- AG1 PASS: animStep is observe + step + at most 4 gap hops, numbers only; bench 60 units x 1000 frames 4.99 ms (CTO rerun, Node 22 Docker: 7.25 ms;
  0.007 ms a frame, budget 0.05). Vitest: fangAnim/fangBeastView/fangLogic 78/78, menagerieGraph 14/14. Beasts are stepped only inside the frustum (`forget()` off screen, snap on return).
  Advisory: human/deer actors are stepped for every row in view, not only on screen; cost is well under budget, so not
  a gate. Gate it with the same frustum test if the actor count grows past 60.
- AG2 PASS: fangAnim.ts frame functions and the scene's per-frame block (source scan) make nothing; the shared module's
  heap test covers sleep -> run, standup -> gallop, dead row. `play()` builds its `has` closure only on a clip change.
  Advisory (from before AS4, not this step): `toScene` returns a new `[x, y]` per actor per frame in `draw`; give it a scratch out-param.
- AG3 PASS: the four graphs are compiled once at module load (GRAPHS); viaGaps runs once per actor at spawn.
- AG4/K1 PASS: `seq` = the draw frame number. A uid missing from one frame's rows (fog, held in a drag), a new actor, or
  dead -> alive snaps with fade 0 (`prev.stop()`); a body first seen is set to its end pose (`atEnd`, beast `die-now`).
  Last-seen markers are not actor rows, so no hidden state animates. Beasts: unseen -> dropped -> re-made -> snap.
- Death never waits PASS: a terminal target leaves any state, mid-via and mid-once, with fade <= CUT_FADE; a terminal state
  ignores requests; 8389d535 makes Die from a dead body a no-op, and tests cover Die from every state for every body.
- sleepTurn retirement PASS: no references left; lie-down/get-up are graph edges (tests ported); moving out of sleep
  plays get-up compressed 2.5x, cut at 0.4 s x tf (AG7, same rule as before); lie-down now also faces the nest.
- AG5 PASS: the two animGraph.ts copies are byte-identical (cmp); test_shared_art.sh lists them and reports "all passed";
  deploy.sh runs it before the lock for both frontends.
- AG7 PASS: client-only; no server file changed.

### W4 review: wings gameplay, flagged off (CTO, 2026-12-19, 5c89d66e + d44c2c47; AS6 851acb10): PASS, 3 conditions for the flag
Read only (the Docker test queue was 7 jobs deep); the verifier's suite run is the test evidence.
- Flag PASS: `self.wings = WINGS_LIVE or scenario == "wings"`; the scenario passes `fang_dev.allowed()` only with
  DEBUG or FANG_DEV_SCENARIOS=1. Both release manifests set DEBUG=false and neither sets FANG_DEV_SCENARIOS, so a lobby
  `scenario` field is ignored live. Off: stage 1 (row code 1), no `wings` in static / me, hurt() short-circuits before the
  guard, Q / G return before any work. test_fang_wings covers it with a production monkeypatch.
- Input / rate PASS: `wing` / `sweep` are in ACTS (allowlist); `tg` must be a non-bool int that is in the wing foes, else
  silent (unknown == missing, S3); cooldown is checked before any scan; `wing_due` grows only on a good press (<= 2 a
  vampire); refusal hints go to the presser only and are bounded by the InputLimiter.
- Tick PASS (by reading): per tick only `stage` + `_wing_tick` (O(1) without hits due); `wing_foes` goes through `_foes` ->
  `near()` (the grid) and runs only on a press or a landing hit; the guard check is O(1) plus one RNG draw.
- K1 PASS: code 13 is only in rows of a seen vampire, and last-seen markers keep kind 1 (test_fang_knowledge). States
  40-43 ride the same rows. `parried` goes to the hitter's player only while the human side sees the vampire.
  Wing targets are `_foes` (seen / revealed only).
- hurt() single path PASS: wing hits, claw blows and arrows (`ranged=True`, never turned) all go through hurt(). The
  only other `hp -=` are sun / starve / ritual cost / buildings. A parry logs 0 and does nothing else (block only).
- Client per-frame PASS: the S3 swap re-makes the actor once on a code change; wing tiles update per view (10 Hz),
  not per frame; wing clips are graph states with CLIP_FALLBACK. AS6 `isUrgent` is two compares (no allocation),
  and death still never waits (the terminal path ignores urgency).
Conditions before `WINGS_LIVE = True` (game-dev, W3b / W6):
- WC1: preload `fang-vampire-s3` only when `static.wings` (fangScene loads MODELS at line ~343). Today every match
  requests a file that does not exist; once it exists, flagged-off matches would download it for nothing (AG6 15 MB).
- WC2: one Pi tick median at max load with the `wings` scenario (3 L7 vampires, presses every cooldown), in Built; T1 bound.
- WC3: `renderer.info` with 3 S3 vampires once the S3 file lands (calls <= 120, tris <= 400k, shadow <= 60 / 150k / 2.5 ms).

### FB: day-scene frame-budget regression, per commit (CTO, 2026-12-20, step 11 bench at ae2eda79): FAIL R2 + SH9 calls
Method: `fang-bench.mjs` (day, side 0, 1x throttle: calls and tris only) on each main commit and on the step 5 branch,
plus a per-group split at 73e27893 / 9a95644f / ae2eda79 (hide each scene child, render with and without the shadow
update). "calls/tris" = the frame's renderer.info, main + shadow pass. Main = main pass only.

| Commit | calls / tris | shadow calls / tris | Δ |
|---|---|---|---|
| 73e27893 (main before step 5) | 62 / 287k | 20 / 91k | baseline (= cdcde3fb) |
| 9a95644f (WIP step 5 map, the 90 m small dense map) | 105 / 416k | 57 / 139k | **+43 / +129k, all of the shadow growth** |
| 87def2b3 + c5964991 (step 6 scenery kit + scenery rows) | 108 / 440k | 57 / 139k | +3 / +24k (3 merged non-casting meshes: in FS limits) |
| 25fde766, 3fb715f3 (canopy cut) | 109 / 440k | 58 / 140k | +1 / 0 (+3 programs; trees stay instanced) |
| 7fd75620, 5afa0f69 (cave roofs) | 108 / 439k | 57 / 139k | 0 |
| ae2eda79 (bench) | 108 / 439k | 57 / 139k | the 111 / 440k in p_day* is animation noise |

Where the growth is (73e27893 -> ae2eda79):
- Trees: main 55k -> **141k tris** (9 instanced calls, unchanged). `Forest.relayout` makes every tree within FAR_LOD_M = 60 m
  of the camera near LOD (~1.5k), with no frustum test. On a 90 m map that is nearly the whole forest, mostly off screen.
- Shadow: deer **0 -> 28 calls / 35k tris**. All 28 are outside the camera view (0 main-pass calls) but inside the 80 m
  shadow box now that the herds are near the village. Nests 0 -> 9 calls / 12k (35 meshes, 18 casters, 9 materials).
- Shadow-only proxies are also drawn in the main pass: crown proxies 2 calls / 25k, occluder proxy 1 call / 23k.
- Scenery kit, canopy cut and cave roofs: nothing to fix.

Fixes (numbered, checkable with the same bench, day side 0; target **≤ 85 calls / ≤ 300k tris; shadow ≤ 35 calls /
≤ 110k**):
FB1 (game-dev, `art/fangTrees.ts` relayout): near LOD only for trees inside the camera frustum (+3 m margin) and within
   NEAR_M = 35 m (new constant; FAR_LOD_M stays the far-quad limit). Far quads only in the frustum. Compact the instance
   `count`s so off-screen trees are not drawn. Keep the 200 ms / 0.75 m retest. Trees ≤ 60k tris on screen
   (R2 gets a "trees ≤ 60k" line). Test: at the bench camera, near instances ≤ 40 and every near instance is in the frustum.
FB2 (game-dev, `fangScene.ts`): shadow-only meshes (crown proxies, occluder proxy, nest/rock hidden casters) go on layer 1
   only, with `sun.shadow.camera.layers.enable(1)`: 0 main-pass calls (-3 calls, -48k tris). Test: the main-pass
   renderer.info drops by these, and the shadow-mask test is unchanged.
FB3 (game-dev, `fangScene.ts` actors, SH8): an actor casts only while it is inside the camera frustum + 5 m. Cap at
   16 casting actors, nearest first, rechecked at 5 Hz (no per-frame allocation). Deer shadow calls 28 -> ≤ 6.
   Test: a herd outside the view adds 0 shadow calls.
FB4 (whoever owns `fangNestModels.ts`): merge each nest's casting parts into one shadow-only mesh (FB2 layer). Make the
   visible parts non-casting and merge them per material. Nests ≤ 2 shadow calls, ≤ 5 main calls.
FB5 (bench): the step 11 bench JSON records main and shadow split (calls/tris each). B1 asserts the targets above. CI
   runs it at 1x for calls/tris only (ms stays a Mac-quiet measure).
Done (game-dev, work/fang-frame-budget, 2026-12-20). Bench, day side 0, 1x: before 109 calls / 439k (shadow 58 / 139k),
after 72 / 239k (main 47 / 135k, shadow 25 / 104k); night 72 / 233k. FB5 asserts the targets.
- FB1: `Forest` hides every tree outside the view (+3 m round its bounds); far quads only in view. NEAR_M stays 60 m
  (= FAR_LOD_M), not 35: at 35 m the trees at the top of the view turned into far quads (a bright unshaded birch trunk
  on the bench shot). The view test alone takes the bench camera's trees to ~70 near (~33k kit triangles, budget 60k);
  35 m would save ~14k more. The Terrain page keeps FAR_LOD_M.
- FB2: `CASTER_LAYER` (fangShadowCast): `scene.onBeforeRender` takes the layer off the viewing camera, the sun's
  `shadow.updateMatrices` (start of three's shadow pass) puts it back: three's shadow pass draws what the viewing camera's
  layers hold (as shadowMask notes), so only enabling the layer on the shadow camera is not enough. Crown proxies, occluder proxy, scenery casters, village shadow boxes, nest casters.
- FB3: `CasterPick` at 5 Hz: an actor casts while it, or its shadow (3 m tall, up to 30 m along the sun), is within 5 m of
  the view; at most 16, nearest your hero first. Shadows that fall into view from off-screen actors stay.
- FB4: `mergeNest`: drawn parts merged per material (roof spans move with them, so each nest still fades as one), one
  hidden caster per shadow side; parts of a `fangShadowWhite` material cast only their white triangles.
- FB6 (done): `fang-bench.mjs --day` fails under 60k shadow-pass triangles (SHADOW_FLOOR; 104k now); arcade-frontend pins
  `three` to exactly 0.186.1. matchmaker-frontend keeps `^0.186.1`: the shared art files don't use castOnLayer.
Camera at 18 m (work/fang-camera-close) does not fix this alone: it shrinks the view, but FB1's frustum test is what
lets a smaller view cut tris, and the shadow box (80 m round the player) does not move.

### FB review (CTO, 2026-12-20, work/fang-frame-budget 8840bb6d + 5dd4f2b1): PASS
Read against FB1-FB5. Bench by the game-dev, day side 0, 1x: 109 / 439k -> 72 / 239k (main 47 / 135k, shadow 25 / 104k),
night 72 / 233k. Every target met (≤ 85 / 300k, shadow ≤ 35 / 110k).
- FB1 PASS, with a deviation accepted: NEAR_M stays 60 m (35 m turned the top-of-view trees into flat, unshaded far
  quads). The requirement that counts is the triangle cap, and the test asserts it: trees ≤ 60k tris at the bench
  camera (~33k), every drawn tree inside the view (+3 m), ≤ 80 near trees. Off-screen trees lose no shadow (the
  crown proxies cast). FB1's "≤ 40 near" is replaced by "trees ≤ 60k tris".
- FB2 PASS: in three 0.186 the shadow pass tests `object.layers` against the viewing camera's layers, not the shadow
  camera's, so enabling the layer on the shadow camera alone would not work. `castOnLayer` takes the layer off the
  viewing camera in `scene.onBeforeRender` (before the main pass lists objects) and puts it back in the sun's
  `shadow.updateMatrices` (start of the shadow pass). The vitest covers both states, and the bench shows it works:
  main tris fell by the proxies' ~48k, and shadow tris still include them.
  Risk: this hooks three internals. A three upgrade that changes the order would quietly drop the shadows (fewer
  shadow calls still passes FB5). FB6 below closes that.
- FB3 PASS: casters are picked at 5 Hz: in view + 5 m, or the shadow (3 m tall, along the sun up to 30 m) falls into
  the view; ≤ 16, nearest first; scratch arrays, no per-frame allocation. Tests cover an off-view herd (0 casters),
  the edge, a long shadow into view, the cap and the 5 Hz recheck.
- FB4 PASS: each nest ≤ 2 shadow calls and ≤ 5 main calls (test per kind); drawn parts never cast; casters are on
  the shadow layer.
- FB5 PASS: JSON has the main / shadow split; B1 asserts the four FB targets.
FB6 (game-dev, small, next touch of fang-bench.mjs; not a gate): add a floor, shadow pass triangles ≥ 60k at the day
   bench (proxies alone are ~48k + casters), so a three change that drops the shadow-layer meshes fails the bench.
   Also pin `three` to exactly 0.186.1 in arcade-frontend/package.json (no caret) while castOnLayer depends on render order.

### Step 11 task 3 sound wiring review (CTO, 2026-12-19, commits 80b4d42d + 5546d4a1): FAIL (tests only)
- SW1 K1 PASS: sounds come only from live `u` rows (last-known markers are `k`, separate), fx the server sent, and
  on-canvas spots (`FangScene.onScreen`); a loose needs the archer in the rows; row sounds need the unit in two views
  in a row. Nest-fire heuristic leaks nothing (public map spots + own unit / own-side units in view), but may light the
  wrong nest. Advisory, not a gate: the server adds the burned spot index to `nestburn`/`raid` for those it already tells.
- SW2 per-frame PASS: `frame` = ≤ ~10 projections + Map gets, scratch only, static no-alloc vitest. `rows()` (10 Hz)
  allocates an entry array per `seen` iteration; acceptable, not the frame path.
- SW3 lazy load PASS: FILES has no ff_*; the loader test covers it. SW4 mute PASS: `play` returns when muted, loops
  connect to `master` (gain 0 when muted). SW5 voice cap PASS by reading (loops take 1 of 8; `stop` gives it back).
- SW6 other games PASS by reading: `play` unchanged without `pan` and with no loop on; `unlock` loads FILES as before.
- SW7 harness PASS: muted log, 9/9 checks, nothing in the first 2 s, off-screen and hidden-archer events skipped.
- SW8 FAIL (CLAUDE.md tests rule): `audio.ts` `loopVoice`, the loop voice slot and `pan` have no test (fangSound tests
  stub the loop). Fix (game-dev), `arcade-frontend/src/audio.test.ts`: (a) with one audible loop, 7 one-shots play and
  the 8th is dropped; after `loop.set(0)` or `stop()`, 8 play again; (b) a loop and a panned play connect to `master`
  (gain 0 after `setMuted(true)`), pan clamped to +-1; (c) `stop()` twice leaves the slot count at 0.

### Step 10 night + art 15/20 + audit 7/10 review (CTO, 2026-12-20, work/fang-night-step10 a6e2880a): PASS
- Draw calls / lights PASS (code): the hearth torch joins the per-material BatchedMesh; point lights stay the fixed
  `aimPool` pool; building pools and the ground shade floor are shader terms on existing materials (no new mesh).
- Shader cost PASS (read, not benched): buildings now run the 24-pool `fangPoolLight` loop (pools off by day skip at
  `pp.w <= 0`); the shade floor is ~10 ALU on the ground. Program variants: one per fade key, compiled at load.
- Textures PASS: `TexCache` disposes the 1x1 stand-in before the new `Source`, so the GPU copy is freed and remade
  once at full size; no extra texture objects, memory as before.
- Server tick PASS: 6v6 normal, 3 seeds, nightfall - 45 s to + 20 s, Mac: median 1.15 ms, p99 3.6, max 7.8 (main:
  1.20 / 2.76 / 7.39). Walk-home re-routes go through the PathQueue budget (test asserts spent <= BUDGET).
  One `lit_spots` recompute (spot scan + whole-grid Dijkstra, 45x45 nav) costs 7-9 ms Mac at 8 lights, 9-11 ms at 32
  (~30-40 ms on a Pi at NEXIN_PERF_SCALE 3.5): a one-tick spike per light change, under the 50 ms step, rare enough
  not to move T1's p99.
- Security PASS: no new client message fields; the static `quarry` ([side text, walk s]) is derived from map nodes
  already in the static for every side; refusal text is server-built.
FN-T (game-dev, next touch of fang_night.py, not a gate): a timing test (`arcade/tests/timing.py` scale) that one
`lit_spots()` recompute at 6v6 with 32 lights is <= 5 ms Mac; skip pool-cell pairs beyond the pool radius and use
integer 10/14 costs in `_lit_field` if it misses. Done (game-dev, 2026-12-20, step 11 branch): it missed (6-8 ms), so both
were applied, plus a walkable-adjacency cache per `nav_version`: ~3 ms; `test_fang_night11.py` times it (x perf_scale)
and checks the same spots against the old cell-major scan and the field within 1% of the float Dijkstra. CTO fix
round 1: that timed a warm cache (any placed / broken building rebuilt the per-`nav_version` adjacency: 4.65 ms cold).
The per-version cache is gone: `_lit_field` reads walkability live off a neighbour table that depends on the grid
size only (built once per map size, ~3 ms, at the first recompute). Mac, idle: warm 2.1-2.4 ms, after a nav change
2.3 ms (was 4.65); the test times both (cold <= 3 ms x perf_scale, warm <= 5). 2026-12-26: the scan leaves out
what a pool lights below LIT_SPOT: in Docker on a quiet Mac the cold recompute takes 1.8 ms, 2.2 before and on main (median of 5 runs; a loaded Mac
doubles or triples all three, which is why the 3 ms was missed). Same spots, order and distances to the last bit: 736 town states, and 4 of the 44 matches. FB-10 (next bench run): record day/shadow calls and tris with the
building pools on in the Built note.

### WB: workshop build, SD / VB / RP / VS / TP / ST / LS (cto, mode=plan 2026-12-25, plan at a1042042)

Plan: [Workshop build plan](../arcade/of-fire-and-fang.md#workshop-build-plan-planned-2026-12-25). SD and VB are full
requirements; the rest are the constraints that shape the plan, detailed at the cto steps 9, 16, 23, 31, 36. T, N, K,
S, F, R above still hold. "Mac ms" = a quiet Mac; tests assert 2x (I2b rule) through `tests/timing.py`.

Baseline at a1042042 (`max_load()`, 80 ticks, Mac busy with other jobs at load 5, so read it as an upper bound):
tick median 3.7 ms, p99 5.5 (budget 3.0). Views: human 2.1 KB, vampire 1.8 KB, 0.16 ms each. Statics: vampire 10.9 KB,
human 2.5 KB (that test state puts buildings where no human looks; a real human static is the larger one). Whole bot
matches at Fast: 3 day/night cycles take about 5 s (1v1), 13 s (3v3), 28 s (6v6).

#### WB-A: all slices
WB1 Tick: all seven slices together add ≤ 0.5 ms Mac to the max-load median. `max_load()` gains each slice's worst
    state as it lands (12 repairers and 40 damaged buildings, 60 skilled villagers, a full plan with 10 builders, all
    targets short, 32 occluded lights). Every ship note prints the median next to the baseline from the same machine.
WB2 Human-only data has three allowed channels: `village_view` / the human branch of `view`, the HUMANS payload of
    `_side_static`, and fx with `side=HUMANS` (or `to`). **Never `_static_all`**: it is the base of both sides' statics
    and all a watcher (no seat) gets. Never `fangMap.json`, `map_hash` or a frontend constant either, if it is match state.
WB3 One leak helper, `assert_vampire_blind(setup_a, setup_b)`, built in step 2 and reused by every slice: two games with
    the same seed that differ only in hidden human state must give every vampire player, and a watcher, byte-equal
    `view`, `static`, `static_key` and filtered fx (`fx_visible` + `fx_strip`). Cases: price / head count (SD), skills,
    titles and forge stock (VS), plan, votes, ghosts, claims (TP), targets (ST).
WB4 New client acts go in `Game.ACTS` / `CMDS` and get an S2 row. The check order is fixed: type and enum, side, alive,
    rate limit (`_follow_rate_ok`), phase, ownership / reach, cap, cost; then pay and act in the same call. bool is not
    int, NaN / list / huge / missing fields are silent no-ops, every other refusal goes to that player's hint slot only.
    One parametrised test per act: wrong side, dead hero, bot seat, wrong phase, unaffordable, malformed; state unchanged.
WB5 Wire changes are additive (backend and frontend roll out separately, open tabs keep old code): append to lists and
    rows, client falls back when a field is missing, unknown kinds / states never throw. New `KINDS` last.
WB6 Player names in messages are drawn with `textContent`, never HTML.
WB7 From RP on, every ship step also runs the VB sims: each later slice (repairs, faster soldiers, plan towns, targets,
    shadows) can silently break "contact every night". CI never runs sims, so each rule also has a non-sim unit test.

#### WB-SD: settler price (steps 1-3)
SD-R1 One pure function `settler_price(strength, s0)` in `fang_village.py` returning ints: food 1-20, water 1-10, rounded
    up, never above `SETTLER`, monotone in strength, s0 = 0 safe. O(1). Constants next to `SETTLER`.
SD-R2 Strength = the head count the act already uses for the cap: living villagers + soldiers + `self.settlers`. The
    human view already sends both (`r[4]`, `r[6]`), so the price tells humans nothing new. One helper gives it to the cap
    check, the price, the view and the bot. Counted at most once per call; no per-tick work.
SD-R3 The act computes the price once, checks and pays that same dict, and names the shortfall from it. The client sends no
    price; a `price`, `n` or any extra field in the message is ignored. The charge equals the price of the state at the
    act: a teammate's purchase in the same 100 ms may raise it (accepted, no reservation). Test: two buys in one tick
    pay the first and then the second price; the second is refused if the stock no longer covers it.
SD-R4 Wire: append price food, price water to `village_view()["r"]` (indices 9, 10). The static `settler` stays the constant
    base price for both sides (a rule, not state) and is the client's fallback. `villageOf` accepts 9 or 11 entries.
    `buildItems`, the shortfall strip, `tileRefusal` and the tooltip read one client helper.
SD-R5 Leak test (WB3): the same match with 0 and with 5 villagers killed out of vampire sight, plus 2 settlers bought.
SD-R6 Bot purchase: only in `bot_village()` (a bot seat beside a human never spends on settlers), in the hero bot's think
    slot, at most one a second per village, through the same function that serves the act (cap, price, pay).
    **`_spare_ok` does not protect food or water** (`SPARE` holds wood and stone only): the bot also keeps
    `upkeep_need(people)` for the next dawn after paying, by day and by night. Test: stock = upkeep + price - 1 buys
    nothing; + price buys one; a village at the cap or at full strength with thin stock buys none.
SD-R7 Tests run in under 5 s, no sims. `settlers_a_day` in `test_fang_balance.py` states which price it uses.
SD-R8 Frontend: the tile's DOM changes only when price or stock changes (F2).

#### WB-VB: nightly visit (steps 4-7)
VB-R1 Fair perception. Four bot helpers read the real `self.lights` today, not what the vampires remember: `_dark_way`,
    `village_lit_r` (bot callers), `_flee_spot`, `bot_drag_spot`. VB rewrites how the bot weighs light, so step 5 first
    moves them to `bn_lights()` (`_contact_r`, a server metric, keeps the real ones). Its own unit's `u.light` / `u.lit`
    stays true. Targets come from its own store (`_mem`, `bot_live`), with `lit` as last seen; the huddle's place, head
    count, stock and jobs are never read. Test: one unseen torch and one unseen villager added inside the village leave
    the bot's decisions byte-equal for 200 ticks; `bn_targets` also lists the visit's prey and entry point.
VB-R2 The visit is one state in `bn(u)`: approach -> contact -> (drag -> feed) -> out -> done | skipped(reason). Every stage
    has a time limit x f and a next stage, so a blocked path, a dead or vanished prey, dawn, or a lost drag never leaves
    the bot standing. The walk-home rule (`home_need_s`) beats every stage. Test: each stage's timeout.
VB-R3 The numbers live in one table `VISIT[skill][night]` (aim, light seconds allowed, blood limits, tools); nights past the
    last row use the last row. "Harder every night" is asserted on the table and on the aim function, not on simulated
    kill counts (noise). `sabotage` is a tool name the table carries and nothing executes until RP.
VB-R4 The brief says whether an aim is per bot or for the coven. At 6v6 Easy, one kill per bot is six on night 1. "Exactly
    one kill" is tested at the level the brief picks, and the counter is server state, not a count of bodies.
VB-R5 Drag geometry: a drag is ≤ 10 m (`BOT_DRAG_MAX`) at 1 m/s and stops after 10 s x f; when no dark spot lies in reach
    `bot_drag_spot` falls back to 6 m toward the nest, which can be lit, and a human within 8 m makes the bot drop the
    body. A brazier's pool is 18 m. So either prey is picked only with a known dark spot within drag reach of it, or the
    brief sets a longer drag for this case. The bot checks this before the kill. Ends in the dark = `torch_light` under
    `T_DETECT` at the body when it is dropped or covered.
VB-R6 An undrained body dragged by a concealed vampire is a new case for CL3 / `_mask`: extend the concealed-body leak test
    (kill, drag undrained, feed in the dark) so a human watching the spot gets the same view as in the no-vampire run.
VB-R7 Cost: `vampire_bot` stays on its think slot (4 Hz). A think ≤ 1.0 ms Mac worst case at max load (non-sim timing test).
    `_flee_spot` and the visit's entry search run at most once a second per bot (retry timer as `wait_next`), never every
    think while `u.lit`. Paths only through `PathQueue`. Max-load median ≤ baseline + 0.2 ms.
VB-R8 No wire change: no new act, view field, fx or tile; `ACTS` pin unchanged. The skip or contact reason goes to
    `match_log` / test state only, and reaches players at most after the result.
VB-R9 Player vampires: a player's vampire keeps every rule it has (light never blocks it), and no bot ever plays it
    (owner's hard rule 2026-12-25). The feed-or-enchant function uses `self.rng` only and returns "feed".
VB-R10 Old pins are changed, not deleted: each edited assertion in `test_fang_night11.py`, `test_fang_bots.py`,
    `test_fang_siege_pacing.py` names the VB1 line that replaces it. `test_a_bot_vampire_never_stands_2_s_in_the_light...`
    becomes the VB1 light-seconds bound, still per night and per skill.
VB-R11 Sims: the full 3 sizes x 3 skills x 3 nights is ~140 s a seed. Use 1v1 at all three skills, 3v3 Normal, 6v6 Easy, one
    seed each, Fast, one run per config that asserts everything (contact, aim, retreat, skips, no wipe): ~55 s. Each prints
    its contact time, blood lost and kills per night.

#### WB-RP: repairs and sabotage (constraints; the full requirements RP-R1.. below win where they differ)
RP-C1 A village-level list of damaged buildings, updated by events only (a blow, sabotage, repair done, build, destroy), sorted
    worst first on change. A repairer picks in its think slot, O(list), and claims through one `uid -> bid` map (cleared by
    death, a new order, recall). No scan of 200 buildings per worker per think.
RP-C2 HP already sits in `Building.row`, so a repair in progress changes the static each sight pass and resends the whole
    side static (≤ 16 KB) twice a second. Rows carry HP in 5% steps (0 and 100 exact) and repair adds ≤ 1 static/s a player.
RP-C3 Sabotage state is appended to `Building.row` (index 12) and so follows the remembered rows of both sides. `_vrow` still
    blanks the owner.
RP-C4 A broken gate clears only its footprint's `nav.gate` cells with one `nav_version` bump, and reverses on repair; `_free`,
    `_gate_open`, `reach_blocked` and both path layers read that one state. A bot uses it only once its side has seen it.
RP-C5 Sabotage acts are vampire acts: side, night, in reach, building known to that player (S3: unknown and missing ids look the
    same), channel, broken by a hit. Payment as work goes uses whole units from an accumulator: never negative stock, never
    more than half in total across interruptions.

#### RP requirements (cto, step 9, mode=plan 2026-12-25; code read at fe88493b)

For steps 10, 11 and 13. The numbers are the brief's ("Numbers (RP)" in the plan doc); where a line here differs, this wins
until the game-designer changes it. Every R names a check without a sim. Times are x f.

**Known damage and the list**
RP-R1 **One source: what the humans last saw.** The repair list is built from `hrows`, never from `self.buildings`, for HP damage
    **as well as** sabotage (the brief says so only for bar and brazier; a villager walking off to a wall nobody saw struck tells the
    player the same thing). It is rebuilt only when `_side_sees_buildings(HUMANS)` changes a row (replaces RP-C1's "a blow,
    sabotage"), O(remembered rows), with `mend_rev += 1` when its content changed. Tests: a wall struck out of human sight isn't
    listed until a human sees it; 100 ticks without a change = 0 rebuilds.
RP-R2 **HP on the wire:** `row[8]` = 100 only at full HP, else `min(95, 5 * ceil(pct / 5))`, never 0. Listed = `row[8] <= 90`, which is exactly
    "HP <= 90%" (91% shows 95). A drop shows at the next sight pass, as built. A **rise** from repair is published on one
    village-wide 1 s beat, so any number of repairs together causes at most 1 static resend a second per player. Test: 12
    repairs at different phases for 10 s: `static_key` changes at most 10 times for a human, and 0 times for a vampire who sees none of them.
RP-R3 **Sabotage flag** `row[12]` (0 / 1; the kind says bar or brazier), appended (WB5), in the remembered rows of both sides. The breaker's
    act calls `_side_sees_buildings(side, only=[b])` for both sides at once. Shade box, `static` shade buckets and line of
    sight don't change with it (no shade rebuild).
RP-R4 **Lights are live in the static today** (`_side_static`: a remembered building shows its light as it is now). A torn brazier would go
    dark on every human's screen at once, seen or not, and an unseen repair would light up for vampires. When the live
    sabotage flag differs from the remembered row's, the static uses the remembered light; else live, as built (dusk burn). The bots'
    `known_pools` read the same payload, so they follow. The server's own light tests (`u.light`, the status slot) keep the truth.
    Test: brazier torn with every human out of sight: human static byte-equal until one sees it; and the mirror for vampires.

**The job**
RP-R5 **State:** `Unit.mend` (bool, the standing order) and `Unit.mend_base` (the job before it). `job = ("repair", bid)` exists only while there is a
    building to mend, so gather, hunt and hold code is untouched. Set by `cmd` with `c: "repair"` (`CMDS`, workers only, existing id,
    reach and rate checks; `tgt` optional: a building id, any finished one whose remembered row is under 100% or sabotaged,
    mended first). Cleared by any other order, follow, arming, death. `_job_ok(("repair", bid))` = still remembered as damaged.
    Tests: WB4 table for the act; each clearing event.
RP-R5b **Never for a person (owner, 2026-12-26).** `order_mend` and `start_sabotage` run only from a person's own message or for a bot's pid;
    `bot_mend` runs only while every human seat is a bot (an idle or away person's seat is not). Tests: `test_no_takeover.py`.
RP-R6 **`by_hand` stays in VS (VS-C4).** RP needs only that nobody takes a repairer away, and `mend` says that: `bot_build`, `_arm_workers`, `_bot_man_towers`
    and `raid_axes` skip units with `mend` set by a player. Landing `by_hand` now, without the "Free" command that clears it, would leave bots
    beside a player without workers. In step 17a a player's `mend` also counts as `by_hand`. Test: a mixed team, each of the four, the
    repairer is never picked.
    **Settled (game-designer, 2026-12-25; for good since 2026-12-26, VS-R13):** bot heroes send no repairers in a village with a player (`bot_village()` false); all-bot
    villages repair by the brief's numbers. The player gets four repeating notices instead ("Numbers (RP)" item 7), built from `hrows`
    only (RP-R1, R18); add them to `assert_human_blind`. Test: mixed team, damaged wall, 60 s of bot thinks: no `mend` set by a bot.
RP-R7 **One dispatcher, no picking per villager.** One pass per village, run when `mend_rev` changed or 1 s after the last pass, never
    more than 4 a second: walks the list in order, gives each unclaimed, workable building to the nearest free `mend`
    villager with empty hands, at most 8 a pass. ≤ 0.3 ms Mac with 40 listed and 54 repairers. A claim is
    valid only while its unit lives with that very `job`, so nothing needs to clear it. Tests: two repairers and two walls: one each; killed
    or re-ordered repairer: the building is free at the next pass; pass count over 100 quiet ticks <= 5.
RP-R8 **No flapping.** A repairer changes job only at: (a) a dispatcher pass, hands empty; (b) its building whole, gone or no longer
    workable, then straight to the next one, else back to `mend_base` (validated by `_job_ok`; none: stand by the storehouse).
    A building it left unfinished (short, dark, no path) isn't workable again for 10 s, **and** short stock must cover
    min(the rest of the bill, 5 units) above the reserve before anybody is sent. While short, the villager **works its old job**, it
    doesn't stand at the wall (the brief's "work pauses" would take a woodcutter off wood because wood is short). Test: wood arriving 1 at
    a time for 60 s: at most 2 job changes a repairer in any 10 s.
RP-R9 **Stand point:** not `b.door` (the model's +z side, which may face out). Of the walkable cells touching the footprint, for a wall or gate
    only those nearer the village centre than the building, the one with the most light; found once when the building is listed and again when a
    light or `nav_version` changes, at most 2 buildings a tick. The light test and the walk use this point. I computed the ring from the
    starter lights: 24, 31 and 38 pieces at 1v1, 3v3 and 6v6, all >= 0.55 there even with the brazier down. Tests: that
    computation; a gate with its door outward is mended from inside.
RP-R10 **Light, dusk, dawn:** at night (`self.night()`) `spot_light(stand) >= LIT_SPOT` at the pass and once a second while working. `_dusk_candidate`
    skips a repairer holding a workable claim; one without a claim is always a candidate, also when ordered after the recall
    window opened. `dusk_jobs` saves `mend_base`, not `repair`. In a bot village `_recall` takes repairers too, except Normal and Hard's one at
    night. Fleeing and fighting keep `mend`. Tests: 0.54 and 0.56; light lost mid-work: leaves for a lit spot within 1 s x f.
RP-R11 **Struck:** `b.struck_t` is set by every blow **and by the sabotage itself**; no work before `struck_t` + 10 s. The bar also needs 10 s since a
    vampire was last in `seen[HUMANS]` within 8 m of it (the brief says two different things: item 1 "while", item 4 "10 s
    without"; item 4 is the one that gives 22 s). No refusal text names the reason: it would report an unseen blow. Test: each beast's time to break a wall equal
    with and without a repairer; the bar never whole before 22 s at night.

**Payment**
RP-R12 Per building a carried fraction per good. Each work step adds 0.5 x paid cost x share mended (a sabotage: its fee x share of the
    work); a whole unit is paid when due and the step doesn't count when it can't be. Paid this episode (since the
    building was last whole and unsabotaged) never exceeds floor(0.5 x paid cost); past that the work is free. The fraction is kept over
    interruptions and an upgrade, and dies with the building. A teardown refund stays as built. Tests: every kind and tier, in one go and in 10 stops: total <= half; stock never < 0;
    two repairers and one last wood: paid once.
RP-R13 Lamp reserve: the sum of `BURN` over finished lights, fallen ones included, held until **tonight's `_burn` has run** (a flag with
    the day, not the phase name). At `_burn` a brazier the humans know is fallen costs nothing and doesn't count in `dark`; one that fell unseen is charged as if it stood (else the
    count and the stock tell them). `burn_day` on the light says whether a repaired brazier burns at once. Test: 5 torches, 10 wood; torn before and after `_burn`.

**Sabotage and the gate**
RP-R14 **Act** `{t: "sabotage", b}`, one act, the kind decides. Checks: int id (no bool), vampire, alive, not gripped or in another act, rate limit, night,
    building in `vrows` and there finished, gate or brazier, unsabotaged; within `MELEE_R` of the footprint. Unknown, missing and wrong-kind ids get the
    same answer. A channel in `u.act`; the server ends it on: any `hurt` with damage > 0 after `on_hurt` (today only `burn` breaks there), a
    move, a grip, not night, the building gone or already broken. Bots use the same function. Tests: WB4; 2.9 / 3.0 s; two
    vampires at one gate: one success counted.
RP-R15 **Gate, two readings of one flag.** Movement is the truth: `_free` and `reach_blocked` / `_gate_open` read `b.broken`. Planning for vampires and
    beasts is what their side remembers: a second mask, `nav.vgate`, set from `vrows`, read by `PathQueue.ok` / `passable` for every layer but "h", by
    `fang_botday._open_cells`, `fang_sunrules` and the flight search in `fang_creatures`. Else a player's own path runs through a gate nobody on
    their side saw broken. `nav.gate` changes only when the flag does, `nav.vgate` only when `vrows` does; one `nav_version` bump a tick for all of them. No bump when nothing in either mask changed.
    `lit_spots` and human layers are unchanged. Tests: broken unseen: vampire path goes round, a step through it works;
    seen: path goes through; mended unseen: the unit reaches it, sees it, re-plans within 2 s; every layer.
RP-R16 `_legs_clear` tests only `nav.walk`: a vampire's old path through a mended gate is never re-checked. It must use the walker's layer. When the bar is mended, vampires and beasts in the
    footprint are put out on the side **away from the village** (`_push_out` takes the nearest free cell, which can be inside). Test: both.
RP-R17 `_known_free` (fang_visit.py) asks the real grid first, so it knows a remembered building is gone. With RP it reads footprints from
    `vrows` (gate: `row[12]`), and the ground alone from nav. Test: a remembered wall destroyed unseen still blocks the bot's entry line; a gate mended unseen still counts as open.
RP-R18 **fx:** a new event for the break goes only to who sees the building now (`bhit_seen`'s rule) and is stripped to kind + building id. No fx for the start of a channel.
    `nightsum` and the tip lines read `hrows` and human sight only. Test: with R4's set-ups.
RP-R19 **Bots:** successes and tries are per coven and night, in server state; a try is counted when the channel starts, and a slot is held while one
    runs, so two bots in one tick can't pass the limit. Conditions read `vrows`, `bows_near`, `bot_threat`. The test for a way in is part of the visit's one look a second (VB-R7: still
    <= 1.0 ms). The new stage has a time limit (walk in + 3 s + 2 s) and next stage `out` (VB-R2). After a brazier falls: `no_entry_until = t + 10 s` for all bots of the coven.
RP-R20 **Huddle:** moves once, in the tick the starter brazier falls, for units in `night_jobs`, only if the huddle was in its light: **Easy never moves** (it waits in the dark
    by the storehouse). `_slots` round the hearth, each checked >= `LIT_SPOT`; ≤ 1 ms, paths through `PathQueue`. Test: all three skills.

**Leaks and budget**
RP-R21 `assert_vampire_blind` cases: repairers, claims, list, lamp reserve and "Repairs wait" (stock 0 / 100); a wall mended out of vampire sight; the huddle's move out of sight. Add its mirror
    `assert_human_blind` (same helper, side as a parameter): a channel, a broken bar, a torn brazier, out of every human's sight; view, static,
    `static_key`, fx, hint lines and dawn lines byte-equal. Who has the standing order goes in `village_view` (humans only), as a list of ids sent on change.
RP-R22 **Tick.** SD: O(1), about 0. VB: not measured on a quiet Mac; from CPU instructions about +0.04 ms before visits start and **+0.24 ms** while six
    bots look for prey (3.7 ms baseline). That leaves **0.26 of 0.5 ms** for five slices: **RP ≤ 0.08**, VS 0.04, TP 0.03, ST 0.03, LS 0.08.
    `max_load()` gains 40 damaged buildings (10 sabotaged), 12 repairers at work and 42 idle ones. Test: `mend` work in one tick at max load ≤ 0.08 ms Mac median (its own functions timed, `perf_scale`),
    dispatcher ≤ 0.3 ms, tick of a gate change or a brazier's fall ≤ 5 ms over the median (path tables; `lit_spots`). Step 14 also times
    the max-load median, base against candidate, at night second 55 on a quiet Mac; if VB alone is over 0.2 ms, its looks move to separate ticks before VS starts.

#### WB-VS: skills and forge (constraints; the full requirements VS-R1.. below win where they differ)
VS-C1 60 x (id + 10 values) is 2.1 KB, half of today's human view, 10 times a second. Send skills as 0-100 ints at most once a
    second (or on change), titles as `[uid, code]` on change. The view stays ≤ 6 KB at max load. Never in `Unit.row`.
VS-C2 Growth is a closed-form update while working, O(1) per working villager. Weapon skill never shows to vampires as a
    number, label, code or event; a faster blow is visible by watching, which the owner allows.
VS-C3 Title labels: one texture atlas and one instanced draw call, only for own-side villagers, no DOM per villager.
VS-C4 `by_hand` (a job the player gave) is a field on `Unit`, set by `_command`, `_assign` and arming, and kept through recall,
    fleeing, a fight and dawn. It lands **here, not in ST**: on a mixed team `bot_build`, `_arm_workers` and
    `_bot_man_towers` pull any leaderless worker today, which breaks "the villager the player picked keeps the job".
VS-C5 Weapon stock: counts are clamped ints ≥ 0; reserve at the click, one refund path (weapon or price, never both).

#### VS requirements (cto, step 16, mode=plan 2026-12-25; code read at c698dfb3)

For steps 17a, 17b, 18, 19, 20, 21. The numbers are the brief's ("Numbers (VS)" in the plan doc) and the size note's
([art](../art/of-fire-and-fang-skills.md)); where a line here differs, this wins until the game-designer changes it. Every R names a
unit test: CI never runs the sims (VS-R22). Times are x f. WB1 to WB7 hold.

**Skill data and growth (17a, 17b)**
VS-R1 **State on `Unit`:** `sk_w` (base work W, floats) and `sk` (values 0..1), **nine** each, in this fixed order: lumberjack, mason, hunter (berries
    and meat), carpenter, blacksmith, bow, sword, axe, pike. The brief says "ten", but its table lists these nine. One constant `SKILLS`,
    mirrored by a fixture the vitest reads. Only `W` is written; `sk[i] = 1 - exp(-W / T)` is
    recomputed there and nowhere else, in one function `credit(u, i, w)`. Heroes, creatures, vampires: `sk` is None.
VS-R2 **Credited on work done, never per tick for everyone.** A load: once, when it is picked up (5 s, whatever the skill or hunger).
    Building, repair, forging: the step adds the **progress made** to one float on the worker: own time `dt / f x hungry x (1 + s)`, and x 0.5
    for a repair at night (brief item 1; corrected 2026-12-26). Credited once for each second of its own time (the float reaches 1 + s) and
    when it leaves the job. A stone upgrade takes no time once the worker is there (as built), so it counts nothing. An arrow: as it is loosed; a blow: as it lands, with the
    **base** interval. Tests: 100 ticks of 60 idle or walking villagers = 0 `credit` calls; one second of work = at most 1 a worker;
    the brief's item 1 tests.
VS-R3 **No skill out of nothing.** Work that costs nothing trains nothing: no credit for a teardown, for a repair step the stock couldn't pay (RP-R12), for a smith
    waiting, for arrows and blows at anything but a vampire or beast. Tests: place, work and cancel a wall 20 times, and build and tear down a torch
    20 times: wood falls every round by at least the share of the price worked; 20 x teardown alone: skills unchanged.
VS-R4 **Where speed enters**, each a read of `u.sk` at one place, no second copy of the formula:
    - load time in `_gather` and in `_hunt`'s butchering: `LOAD_S x f / (1 + s)`;
    - `u.mult` in `_villager`: carrying is `0.7 + 0.3 s` of the skill of the **load carried**, water 0.7. The same helper serves `fang_night.py`
      ("home by dusk") and `gather_trip_s`; `_hunt_home` (a default hunter turning back before dusk) takes only the butchering time from the skill: it reckons the way home at the unladen pace, so there is no laden walk in it to speed up. A hunter who carries meat home is faster by the helper, as any carrier. It never passes the normal walk;
    - `b.work`: rate x (1 + s), each builder by its own s (the upgrade happens on arrival: nothing to speed up). Repair: `Repairs.carpenter(u)` returns it (the hook is there);
    - `strike_every(u)` x (1 - 0.2 s) for sword, axe, pike. `strike_first` stays.
VS-R5 **Bow.** `WEAPONS["bow"]["every"]` and `BOW_CD` stay 2.0 (tests, sums and bots read them). Per archer: foe uid, arrows at it, time of the
    last. The wait after arrow n is 2.0 for n <= 4 and `2.0 - 0.4 s` from n = 5; another foe or 6 s without an arrow at this one starts at 0.
    **Trap: archers shoot only in their think slot (every 5th tick, 0.25 s), so 1.6 s would become 1.75 s.** Once five arrows have gone at a foe, the archer is also
    looked at on the tick its wait ends; at most one extra target scan an arrow. A new target is still picked in the think slot only.
    Second trap: the draw is 1.43 s and `SHOOT_S` 2.07 s, so at 1.6 s the state never ends between arrows (it already doesn't at 2.0): nothing may wait for it to end.
    Test on the real tick, not on the formula: arrows loosed at 0, 2, 4, 6, 8, 9.6, 11.2 s (+-0.05) at Normal. At Fast and Slow the first five
    arrows at one foe leave as they do today (at Fast the 0.25 s look makes 1.2 s into 1.25 s; at Normal the clock's last digit sometimes made 2.0 s into 2.25 s, fixed in 17b), the later ones 1.6 s x f (+-0.05) apart: only there the extra look on the tick the wait ends.
VS-R6 **Titles** are computed only in `credit`: the code changes there or not at all (0 none; 1-9 title, 11-19 Master). The 0.05 lead rule needs
    the title held now: one int on the unit. Shown percent = `floor(100 s + 1e-9)`, so 30 and 80 on the bar are exactly the thresholds.

**Who gets to know (17a, 17b, 18, 20)**
VS-R7 **Wire, humans only, all in `village_view`** (WB2). Nothing in `Unit.row`, `Building.row`, a static, `_static_all`, `map_hash` or a global fx.
    - `ti`: flat `[uid, code, ...]`, titled villagers only, on change (0.5 s) and once every 4 s (17b: every 2 s put the average 8 B over the limit below);
    - `sk`: once a second, flat `[uid, mask, percent, ...]`: bit i of `mask` = skill i above 0, then their percents in that order; units with none are left out;
    - `bh`: the uids given by hand, on change and once every 2 s;
    - `me.fr`: who Free (Z) would set free for this player now, on change and twice a second (the Free tile's number, 2026-12-26: a bot's follower is freed too);
    - `fo`: `[choice, bow, sword, axe, pike, cap, begun weapon or -1, begun percent in steps of 10, smith uid or 0]`, once a second and on change (0.2 s; the percent alone is no change), only once a forge was ever finished. Several forges: the last three are of the first that has a smith.
    The client keeps the last one of each; a missing field changes nothing (WB5). Only uids whose row is in that same view: no list may tell of a death before the rows do.
    Size: human view <= 6 KB in the second that carries all of them at max load, <= 1.5 KB a second more on average.
VS-R8 **A vampire must not get, in any form:** a skill, title or W, `by_hand`, the choice, the stock, a begun weapon, who the smith is, who is a Master. Also:
    - **Building row:** the forge's row is any building's row. No field, no `sab`, no new state for "working", "full" or "idle";
    - **Arrow event:** `lo` stays 1430 x f ms and `fl` depends on distance alone; no arrow count, no interval. No event for a blow's interval, a finished or begun weapon, or a title;
    - **Unit row:** the weapon code as today (the weapon is in the hand). A new state for the smith at the anvil only says what is seen;
    - **HUD of a vampire:** no title label, bar, tooltip, name with a title, forge tile or refusal text. The client never draws them from missing data: no "0%" either;
    - **After the match:** story, scoreboard and coach lines name no skill or title (both sides read them);
    - **Watchers** of a running match: as a vampire (they get the clock alone today: keep it).
VS-R9 **Unavoidable, accepted** (owner: a faster blow may be seen): the time between two visible blows or arrows, a worker's walking speed with a load, how fast
    a site rises or a wall is mended, a villager standing at the anvil, and the weapon in a soldier's hand. A client could time these; they are what
    a player sees. Nothing beyond them. Only to who sees that unit now (`live_ids`), as built.
VS-R10 **Bots are fair:** no code of the vampire side reads `sk`, `title`, `by_hand` or the rack. Their sums keep 2.0 s and the base intervals.
    Test: a `sk` that raises when read, on every human, for 200 ticks of the vampire bots' own think and visit functions.
    `strike_every` of the soldier itself is the only reader in `fang_vampire.py`.
VS-R11 **Missing notices** ("Anna the carpenter hasn't come back"): the title is the one held when the player last saw it in `ti`; who gets the event, when and with which
    direction stays as built (K). `taken` and `missing` carry the code as a new last field, `to=pid`.

**`by_hand` (17a)**
VS-R12 One bool on `Unit`.
    - **Set** by an act of a **player** (`pid not in self.bots`): `_command`, `_assign`, G / T / E (`order`), Arm, Repair, forge order, and guard. Setting it from inside `_command` alone would mark the hero bots' own orders.
    - **Kept** through recall, night, fleeing, a fight, dawn, hunger, becoming a soldier, a finished job (site done, bush bare), Follow and Unfollow, and the player's disconnect.
    - **Cleared** only by Free and by death. Free: `cmd` with `c: "free"`, no target, up to `MAX_PICK` ids, `_pickable`; clears the mark, `mend`, the forge
      order and queued errands; an arm order under way ends and its goods come back once. The villager takes the same default work a settler gets at dawn (one function for both, `default_job`; until 17a a settler got none and stood idle). Free on an unmarked one: a no-op.
VS-R13 **Bots ask one function**, `bot_may(v)`: alive, own side, no leader, no errand, not arming, not `by_hand`, not `player_mender`. It replaces the
    conditions in `bot_build`, `_arm_workers`, `_bot_man_towers` (`mine`: soldiers too), `raid_axes` and the raid's `free`, `bot_mend`, the forge's staffing, and
    `_clear_spot` / `_aside_spot` (a marked guard isn't shifted off its post: the plan takes another spot). `_recall` runs in all-bot villages only, where nobody is marked.
    **Not built (2026-12-26): bots that repair beside a player.** The owner's rule of 2026-12-25 (a bot never takes over a person's decisions, also of who is idle or gone) came after this
    plan, and its guard `test_nobody_orders_a_repair_for_a_person` says that order is the person's to give. So `bot_mend` still works in all-bot villages only, and `_mend_pass`'s
    "a player is here: the bots' repairers go back" stays, with both RP tests. Only the owner can change that.
    Test: all of these with one marked villager as the only candidate: 100 looks each, its job object unchanged.

**The forge (18)**
VS-R14 `KINDS` gets `forge` **last**. The client live today drops rows of a kind it doesn't know, so an old tab draws nothing there; it doesn't break. `COST`, `HP`, `BUILD_S`, `FOOT` (2, 2), `BOX`
    (3.5, 3.5, 2.5), `REFUSALS` and `FANG_BOXES` / `SHADOW_MODE "proxy"` are one change with the parity tests. Not in `LIGHT_R`, `UPGRADE`, `SABOTAGE_KINDS`.
VS-R15 **The stand cell.** One function `forge_stand(x, y, f)` -> the point (the size note's table) and its nav cell; server and client share a fixture of all four facings.
    - `can_place` takes only `along_x` today. **It needs the facing** (`f`) for a forge; all callers pass it or default to 0, and a bot tries all four.
    - At placement: the cell is inside the play area, walkable, no gate, no water, and under no building, site (also a ghost site) or post. Else `forge_front`.
    - Later (but see "The gap a forge site left in the wall": a bot's wall may take it from a person's forge): nothing may be placed on it: `can_place` refuses any footprint that covers the stand cell of a forge or forge site, posts included. Else `forge_yard`. Another forge's smith may not get the same cell either (`forge_front`). The bots' plan, `_plan_spot` and town plans (TP) go through `can_place`, so they obey it. O(forges) a call.
    - Texts, at most 40 characters: `forge_front` "No room to work there: turn the forge", `forge_yard` "The forge needs this spot: build elsewhere". A blocked cell a vampire or an unseen beast stands in answers as free ground (CL3).
    - The stand is a fixed point, not `b.door`, not a slot: `_door` may fall back to another side. Reaching it is `_arrive(..., near=0.2)`. No way there (walled in): the smith goes back to its old job and tries again after 10 s; no work from anywhere else.
    Tests: four facings x blocked by a rock, wall, ghost site, torch, the map's edge; then each of these placed after the forge; a wall ring around it: the smith is at its old job, not standing.
VS-R16 **When the forge breaks or is torn down.** `destroy_building` frees its cells (one `nav_version` bump, as any building). The smith stands outside the footprint, so nobody is inside and
    nobody is pushed. The begun weapon and its material are gone; the rack stays the village's. The smith goes back to its old job.
    - **What nobody saw isn't told:** a forge broken out of every human's sight stays in `hrows`; until a human sees the spot, the smith walks there at dawn, `fo` keeps its last begun weapon, and the choice still answers as usual (RP-R1's rule). Case in `assert_human_blind`.
    - The first finished forge sets `rack_on` for the match; breaking it never clears it.
VS-R17 **The job.** `cmd` with `c: "forge"`, `tgt: {id}`: a finished forge the humans remember; workers only; the nearest of the picked gets it, the rest keep their
    jobs. An earlier smith of that forge goes back to its old job: the last order wins. It is a standing order like Repair: use the same base-job code, not a copy (`mend_base` becomes the base of whichever order stands; Repair and Forge clear each other).
    `job = ("forge", bid)` exists only while there is something to do: by day, stock for the next weapon above the lamp reserve (`_mend_stock`), fewer than the cap ready of the chosen kind, or a begun weapon. It is looked at once a second a forge, never per tick.
    No flapping: once sent home for stock or a full rack, not again for 10 s, and at least one whole weapon's material must be there.
VS-R18 **Begun weapon:** on the building, `begun = [kind, worker-seconds]`. Material is paid in whole units at that moment, once. Kept through night, death and a change of choice or smith.
    Choice act `{t: "forge", w}`: WB4 order; before the first forge, and for an order on anything but a finished forge: `no_forge` "There is no finished forge". The smith at the anvil is unit state 25; `w` a str in `WEAPONS`; any living player hero of the village; a forge ever finished; the same choice again changes nothing.

**Arming: nothing out of nothing (18)**
VS-R19 `_arming[uid]` gets a fourth value, the **source**: `"rack"` or `"paid"`. Everything given back goes by it, through **one** function `_arm_back(entry)`, called from exactly three places (replaced
    order, let go, fallen), each of which removes the entry first. `arm_unit` (bots) and `arm_act` share the taking: rack first, else the price.
    - **Replaced order:** put the old one back, then take the new one, in one call; if the new one can't be paid even then, the old order stands with the same source and nothing moved.
    - **A re-armed soldier's old weapon** (in `_arm_step`): `rack_on` **at the moment it takes up the new one**: to the rack, no price. Else its price, as built.
    - Fallen walkers: back once the player learns of it (`_refund_known`), as built; the rack count must not tell it earlier.
    - A dead soldier's weapon is lost. There is no disarming.
    - Torn-down forge: half its price as any building; nothing for the begun weapon; the rack untouched.
    - Counts are ints >= 0; `take` and `put` are the only writers.
    **Invariant, one test:** value = stock + rack and begun weapons at the forge price + paid orders at their price + weapons in soldiers' hands (the instant price before `rack_on`, the forge price after). 300 random acts (arm, switch, let go, kill, choose, build, finish, tear down and rebuild the forge, Free; fixed seed, no tick sim): value never rises except by a gather load.
    Also: re-arming in a circle 10 times; an order paid before the first forge is finished and carried out after it (old weapon to the rack, its price not back).
VS-R20 **Rates:** Free, Repair, forge order and choice share `_follow_rate_ok`; Arm as built. Refused ones count. Every act gets its WB4 row (wrong side, dead hero, bot seat, malformed, unknown id, too far), state unchanged.

**Cost**
VS-R21 **Tick <= 0.04 ms** Mac at max load (60 villagers skilled, 12 repairing, 20 gathering, 6 soldiers striking, 1 smith): own functions timed as RP's (`perf_scale`).
    Allowed per tick: one lookup in `u.mult` for whoever carries, one float a worker at work. `village_view` <= 0.05 ms more in the second that carries `sk`. The forge box is one more caster: no shade work beyond any building's. `max_load()` gains the state above.

**Tests (all steps)**
VS-R22 **What each step brings** (unit tests on set-up states; none runs a match):
    - **17a:** R1-R4 rows of the brief at 0, 0.3, 1; R3; R12 each keep and clear event; R13; `assert_vampire_blind` with every skill 1 against 0 and with / without marks **out of their sight** (in sight speed differs, R9), and with everybody standing still **in** sight: byte-equal; view size; R21.
    - **17b:** R5 on the real tick; the window table; R6; the three notices; R10; `VISIT` equal to a frozen copy; `assert_vampire_blind` on arrow and `missing` events with a master and a beginner archer on the same first five arrows: byte-equal; balance tables of item 4 at skill 1.
    - **18:** R14-R20; `assert_vampire_blind` with rack, choice and begun weapon full against empty, **with a vampire in sight of the forge**, by day and night; `assert_human_blind` with a forge broken unseen; bots' forge rule at S0 23 / 24.
    - **20:** a vampire viewer and a watcher get no label, bar, tile or text even when a human view's fields are fed to them; fixtures for `SKILLS`, `forge_stand`, refusals; R23-R25; the tests of R28-R35.
    - Sims by hand at step 21 only (WB7 and item 4's 20 matches).

**Client (18-20)**
VS-R23 **Title labels:** one instanced mesh, **1 draw call**, <= 60 quads, one atlas <= 512 x 256 made once at load (18 texts, no names in it), no shadow, no DOM per villager. Billboard in the shader; per frame only positions of
    labels in view are written into a fixed array: no allocation, <= 0.2 ms at 4x throttle for 48. The huddle rule is a pure function run at <= 5 Hz. The label sits where the body is **drawn** (`drawnOffset`).
VS-R24 **Panel:** five fixed bar rows and one text line in the bottom panel, written only when a value changes (once a second). No tooltip or bar over the play view.
VS-R25 **Draw budget (R5, R6):** the forge adds **up to 3 calls** (its iron, roof and pitch parts, where no other proxied building shares them; existing materials and proxy boxes) and <= 2.5k triangles a look; labels add 1 call. Today's worst view is 83 of 85 calls, so **`CAST_MAX` 12 ships with or before step 19** and one `&hurt=1` run per side shows this release inside R5. Before the ghosts ship: <= 82 calls at the worst R5 spot.
VS-R26 **Clip room:** caps stay 680,000 B. Man 55,052 B free. Girl 10,104 B free: **first** drop her other ~308 still tracks (constant and within 0.001 of rest: about 35 KB) with the pose test of repairs brief 13.4, then add `smith`. A loop costs 15-20 KB.
    Other clips stay as they are. The smith's blow is on the clip's own time, no server contact frame.

**Left over from RP (do them here)**
VS-R27 In **step 17**: (a) the "from afar" test of `sabotage_no` also for a brazier (parametrise kind).
    In **step 18's** frontend part or, if that has none, at the start of **step 20**: (b) `fangScene.draw`: where `drag.holds(uid)` skips a body, clear its rest state (`rest.on = false`, `ox = oy = 0`); test: killed at its work, dragged, let go: heading constant after the let-go;
    (c) at a brazier with a tilted bowl (battered, wrecked) the worker's free hand rests on the coals: move the stand 0.10-0.15 m out in `brazierR` (raised and low side both), the mallet still meeting the rim within 3 cm; art-director looks.
    **Before step 19 deploys:** (d) `CAST_MAX` 16 -> 12 (R6).

**Buildings in the cutaway (step 20, ships with step 21)**

Why: a vampire at the north side of a gate, or a human behind their own wall, is hidden from their own player (live review of effeac57).

VS-R28 **Mechanism:** the cut is one value per building instance, in the alpha of the BatchedMesh colour texture. +0 calls, +0 triangles, shadow pass unchanged (R5).
    - `Batch` makes the texture in its constructor (not the shadow batch): no program is compiled at the first cut.
    - rgb stays 1. Alpha = keep + 4 k: keep 1 solid .. 0 gone; k = round((cut height in scene y + 20) x 50). Untouched alpha 1 = solid. Decoded in the vertex shader.
    - `batchCutMaterial` in `art/fangCutaway.ts`, the vertex part under `#ifdef USE_BATCHING_COLOR` (found in play: three sets that define for the vertex shader only, so the fragment part goes by the varying); height = `(modelMatrix * batchingMatrix * position).y`; same Bayer fade and discard as `cutawayMaterial`.
      The game adds it to every kit material but the flame, after `roofMaterial` (which overwrites the shader hook and its key) and `buildingPools`.
    - Not `aCut` (per vertex, and all buildings of one look share the vertices) and not a uniform by building (materials are shared by two batches, with other instance ids in each).
    Tests: alpha round trip for heights -10..60 m (<= 2 cm) and keep 0, 0.5, 1; the texture is there before the first building; roof, triplanar and pool code still in the shader
    with the cut; `VillageView.calls()` the same with 0 and 5 buildings cut.
VS-R29 **Every instance of a building has the same value:** parts, leaves, bar, bar halves. `Batch.set` writes it (as a Vector4) for every new instance: three resets only rgb when it
    reuses a slot, so a new building would inherit an old cut. A look swap keeps the running fade; a gone building's fade is dropped.
    Tests: remove a cut building, add another in its slot: solid; cut gate -> damaged -> sabotaged -> mended: value kept on all parts; swinging, falling and shaking keep it; the batch
    growing past 8 instances keeps it.
    Joins (TP-R4): a corner or a gate's return has its owner's value. A step's cross piece stands between two walls, so it takes the more faded of the two, whichever owns it,
    and is whole again only when both are: no lone pillar before the hero. A faded wall takes the pieces at both its ends, nothing beyond them (fix round 2, 2026-12-26).
VS-R30 **Which buildings:** kinds with a server box (wall, gate, tower, storehouse, forge) whose drawn top is over 1.4 m above their ground (`BUILD_KEEP_M`); not rubble, footings, torch,
    brazier or bell. What is below 1.4 m stays. A tower with a unit drawn on its platform is not cut (nobody stands on air).
    Test: a table of kind x state; a tower manned, then empty.
VS-R31 **In the way = a box test, not `capsuleHits`** (its cylinder is far too fat for a 4 m wall, and it cuts a wall the hero stands in front of): the turned footprint and drawn height
    against the sight lines from the hero's body (0.5 m each side, feet to head) to the camera.
    - A building on the camera's side is cut when it crosses those lines; one behind the hero never is.
    - It comes back only when a test grown by `CUT_HOLD_M` misses. Retest every 200 ms or 0.75 m; `Fades` runs the 0.25 s; at rest every pixel is whole or gone.
    - The hero's spot is the drawn body (`drawnOffset` included), not `look`, which lags.
    Tests: hero 0.7 m north of a gate: cut; 0.7 m south: not; 4 m north of a wall: not; a row of 5 wall pieces: only the 1-2 in the way; a wall turned 90 degrees with the hero 1 m
    beside it: not; +-10 cm jitter at the edge for 5 s: at most one change; after 0.3 s every keep is 0 or 1; hero 0.7 m north of a cut gate: body above 1.0 m clear of the 1.4 m stump.
VS-R32 **Own hero only:** on while `viewer.uid` has a drawn, living hero and the camera follows it. Steering a creature, dead, spectating or no hero: all buildings fade back to solid.
    Client only: no wire field, no server change; sight, Seen / Hidden, clicks and placement unchanged. No outline or marker. Test: each case; no message sent.
VS-R33 **Reveals nothing:** the inputs are the own hero's drawn spot, the camera, the building rows held, and for VS-R30's tower the units already drawn. Never a flag for live or
    remembered (a remembered building cuts exactly like a live one), and no enemy uid.
    Tests: the same row live and remembered gives the same cut; adding or removing an enemy behind a wall changes no value; a building not in the rows gets none.
VS-R34 **Shadows whole:** no `customDepthMaterial`, no `alphaTest`, and a cut never bumps `casters`.
    Test: `casters` unchanged through a full fade; no kit material has `alphaTest`; the shadow batch has no colour texture.
VS-R35 **Others:** the placement ghost and step 25's plan ghosts use their own material and are never cut. The copies in `matchmaker-frontend/src/pages/` stay identical
    (`scripts/tests/test_shared_art.sh`); the Menagerie looks the same.
VS-R36 **Cost:** cut update <= 0.1 ms a frame (Mac) at 60 buildings, no allocation at rest, colour texture uploaded only while a fade runs. On the `&hurt=1` view: same calls, triangles
    and `renderer.info.programs` before, during and after a cut; frame time within 0.5 ms.
    Shots, both sides: vampire at the north side of a gate, human behind their own wall, hero behind a storehouse; each at rest and one mid-fade. The art-director judges the open tops of
    cut logs (hollow shells) on them; closing them needs double-sided materials and a new cost check.

#### WB-TP: town plans (constraints; the full requirements TP-R1.. below win where they differ)
TP-C1 Plan layouts never enter `fang_maps.export_json`, `map_hash` or the client bundle. The chosen plan's ghosts go in the
    HUMANS payload of `_side_static` only: ≤ 120 pieces, `[piece, kind, x, y, f]`, ≤ 3 KB. Offers and votes in the human view.
TP-C2 `ring_n` sits in `_static_all` today, so every vampire and watcher gets it. Harmless while it is a formula of S0; once it
    reads the chosen plan it leaks the plan. Move it to the HUMANS payload in step 26, before plans exist.
TP-C3 "Next missing piece" is computed once per change of the building set, damage list or plan, plus a 1 s retry for blocked or
    unaffordable pieces; builders only take from it and claim. A counter test: 10 builders, no change, 0 recomputes in 100
    ticks. ≤ 1 ms Mac per recompute (`can_place` runs per candidate, stop at the first that fits).
TP-C4 Vote act: `{t, p}` with p an int index into the current offer and a vote id (a late vote for an old round is a no-op); one
    vote per living human seat, changeable; proposals limited to one open at a time with a cooldown.
TP-C5 Ghosts on the client: ≤ 2 draw calls, ≤ 10k triangles, no shadow casting, rebuilt only when the list changes, ≤ 2 ms.

#### TP requirements (cto, step 23, mode=plan 2026-12-26; code read at 9e259421)
For steps 24 to 29. The numbers are the brief's ("Numbers (TP)"). Where these and TP-C1 to C5 differ, these win. "Person" = a human-side seat not in `self.bots`, idle or gone included;
"present" = that seat is connected. WB1 to WB7 hold.

**Layout data (24)**
TP-R1 **Server data only:** one module, `fang_plans.py`. Never in `fang_maps.export_json`, `map_hash`, `fangMap.json`, `_static_all` or the client bundle: no outline, size, piece list or order there.
    The three names, lines and pictures are public. Test: map export and hash equal to frozen values; no frontend source outside `*.test.ts` and fixtures holds a layout.
TP-R2 **Format, open to one outline or several:**
    - `LINES[size][line_id]` = pieces in wall order from the first gate, each `(kind, i, j, f)` in whole nav cells from the village centre, `f` 0-3;
    - `PLANS[plan][size]` = `{"line": line_id, "gates": [...], "inside": [...], "outside": [...], "order": [...]}`; `stone: true` = then the line in stone;
    - today every plan names the same `line_id`. No code may assume that: it reads the line through the plan.
    - A piece's identity is `(kind, footprint)`, never its index, so it survives a switch. A gate standing on a wall's spot or the other way round counts as that piece (brief item 1).
    Test: the whole suite of TP-R3 also runs on a made-up second outline used by one plan.
TP-R3 **Validator** (pure, in CI, <= 2 s for all): 3 plans x 7 sizes x 11 values of S0 x 36 seat mixes where towers differ:
    - straight runs, even sides, W + H - 2 pieces (+-2), 4 corners, no gate in a corner, no two parallel pieces one cell apart; every prefix of the wall order is one connected line;
    - `can_place` is None for each piece in build order on a started match with ample stock; gates lead to open ground on both sides; the smith's cell stays free;
    - every line piece within 30 m of >= 2 towers (3 at k_V 2); lit share <= 47% and <= 20 lights with all three plans' lights; <= 120 pieces a plan;
    - starter torches, storehouse and brazier are not under a piece. Fails with the plan, size and piece named.
TP-R4 **Walls join, as drawn: corners and steps.** A corner leaves 0.70 m between the server's boxes. A step (two parallel pieces one row apart, overlapping by exactly one cell; today's bot rings and hand-placed walls, never a plan) leaves 1.40 m.
    - **Looks only.** The server already stops walking, sight, arrows and blows there (whole 2 m cells). It gets no join box. Sun still falls through the gap, and the drawn shade shows that; looked at again in step 36.
    - **Where:** only between two walls or gates that are both `solid` in the viewer's static and share a cell edge. None to rubble, a footing, a piece not remembered, or one touching only at a cell's tip. None between two gates. Inside a gate's cells a join stays within 0.45 m of the gate's end and never touches a shut leaf.
    - **What it knows:** presence, tier and state come from the viewer's **own** static (as that side last saw both pieces), never the truth. No new field on the wire.
    - **Drawing:** in the not-casting batches (`:0`) under the owning building's id. No shadow, no new material. Shapes cached per look, at most 4 log orders. Worked out only when the rows change, through a cell map and not all pairs: <= 1 ms at 120 pieces, 0 a frame.
    - **Cutaway (VS-R28 to R36):** a join has its owner's cut value from its first frame, and its own box in the "in the way" test: the owner and its joins fade together when any of their boxes is in the way. Still <= 0.1 ms a frame.
    - **Budget:** corner <= 70 triangles, step <= 110, all joins <= 3k at 6v6. On `&hurt=1`: +0 calls, +0 in the shadow pass. In a small village at most 1 call more per material that has no `:0` batch yet. R5 holds.
    - Client tests, on generic fixtures: (a) largest gap <= 0.02 m for corner and step, wall-wall and wall-gate, wood and stone, four turns and mirrored, every state; (b) every join of the three bot rings lies in cells the server blocks, or within 0.45 m of a gate's end; (c) a neighbour destroyed unseen keeps the join, seen as rubble drops it, an unknown site gives none; (d) hero behind a join only: owner and join fade, and a join that appears on a cut wall is cut; (e) casters and shadow triangles are the same with and without joins.
    - **Gates (art brief):** no slanting join. Only a short return, which turns inside the wall's own cell and enters the gate's cell within 0.45 m of the gate's end.
    - **Cutaway code** (exists only on work/fang-vs for now): `cutBoxes()` in fangBuildings.ts also returns one box per join with the owner's `bid`; `BuildingCut.update` in fangBuildingCut.ts fades a building when ANY of its boxes is in the way (today the last box would win); `slots()` lists the join parts so `setCut` reaches them.

**Who gets to know (26, 27)**
TP-R5 **Static, humans only.** `_side_static(HUMANS)` gets `plan: [index, version, [[kind, x, y, f], ...]]`: the **whole** chosen plan in build order, removed pieces left out. Not only the missing ones:
    the client takes off what its own static shows standing, and counts "k of n" from the same. So a wall that breaks unseen does not come back as a ghost and give the news away.
    - <= 3 KB (120 pieces), about 1 KB expected; before the vote ends the field is absent.
    - `ring_n` moves there too in step 26, before any plan exists (the plan's walls + gates; absent before the vote ends). An old tab without it shows no ring tip (H8 allows that).
TP-R6 **A plan change must not touch `static_version`:** a watcher's `static_key` is that number, so a bump would tell it the moment. A `plan_ver` of its own goes into the HUMANS key only.
    Test: `static_key` of every vampire and of a watcher unchanged over vote, default, switch, removal and order; humans get exactly one resend each.
N1a **View budget** (cto, 2026-12-26; replaces "1536 B/s more" in VS-R7 and TP-R7 from step 28 on). At max load the whole view, as compact JSON averaged over 4 s, is <= 21,000 B/s for any viewer; one message <= 6 KB.
    The test prints B/s by field and covers a human, and a vampire that sees the whole village. Measured at 27a: human 22,495 B/s. A step that adds a field names its share here first. The limit goes up only for a measured reason,
    never because it is full. Shares: ST 150 (humans). LS 50 (humans), 100 (vampire).
    *Built (step 28a, `test_fang_view.py`):* a person with a vote open, 10 builders, 12 repairers and all evidence found: **19,991 B/s**, 4.5 KB with every list in one message. `t_phase_left` and `speed` left every view too: nobody read them.
    **Limits (cto, 2026-12-26):** at max load, compact JSON over 4 s: a person or watcher <= **21,000 B/s**; a vampire <= **24,500 B/s** with all 66 people forced into view (measured about 24,300; LS's 100 fits). One message <= 6 KB.
    The vampire limit doesn't go up again: whatever needs more first takes `en` on a change and every 2 s (-720), then the slow half of a vampire's `me` (-1,200).
    **Older servers:** a match runs on under the release it began with, so a freshly loaded page also meets an OLDER server. Every wire change needs a client that still reads the old form. `fangOldForm.fixture.json` is a recorded view and static from before
    step 28 (`map_hash`, `map_id`, `speed` in the view, `ev` and `bush` in every view, no `pb` / `pv` / plan); `fangOldForm.test.ts` runs the real page on it. It is never regenerated.
N1b **Compact JSON** (step 27b, built): `ArcadeConsumer.encode_json` in consumers.py uses `separators=(",", ":")`, for every arcade game. Test: a sent state message has no space after `,` or `:` outside strings.
N1c **Slow fields (step 28):** `ev` and `bush` on a change (at once) and every 2 s; `map_id` and `map_hash` only in the static, where the client checks the hash. The client keeps the last `ev` and `bush`; an empty `ev` is sent as `[]`.
    Tests: evidence found or expired shows in the next view; a reconnected client has both within 2 s; no `ev` for a vampire or a watcher.
N1d **Partial static:** a static with `kinds` is complete and replaces the client's; one without it is merged over it (step 28, client). From ST's server step (32) the server leaves out fixed data and `plan`, `offer`, `ring_n` if that connection
    already has the same version. The first static of a connection is always complete. Test: full plus partials equals the full one, per side; nothing of the humans' reaches a vampire or a watcher.
TP-R7 **View, humans only** (`village_view`), <= **50 B a second** on average at max load:
    - `pv`, only while a vote is open: `[round, end clock x 10, the plan that stands if nobody votes (at the start: the default), proposer uid or 0, plan proposed or -1, my pick or -1, [plan, votes, 0 / 1 resource gone / 2 short of wood], ...]`, on change and every 2 s. The client counts down itself.
      The mark for "first pick" isn't sent: the server decides ties;
    - `pb`: uids with the "Build the plan" order, on change and every 4 s. The reason it waits is an fx to the one who gave the order.
      `pb` is sent every 4 s also when empty, once a plan is in force (step 28).
    VS leaves 56 B a second (1480 of 1536), so nothing else fits, and **the limit isn't raised.** If the max-load test shows more than 1536: `mend` goes from every 1 s to every 2 s (about 25 B a second back). ST must find its own room the same way.
    Test: VS's size test with a vote open, 10 builders and 12 repairers; no message over 6 KB.
TP-R8 **A vampire or watcher must not get, in any form:** the plan, the offer, a vote, a proposal, who builds the plan, n of the ring, a waiting reason. What could tell, and the answer:

| Way | Answer |
|---|---|
| `_static_all`, `ring_n`, static resend timing | TP-R5, TP-R6 |
| Building rows | no new field or state; a plan site is any site; `_vrow` already zeroes the owner; vampires get it when seen |
| Match's random numbers | plan picks use their own `random.Random`, seeded from a hash of the match's random state at the start, **drawing nothing** (as built: one draw would have moved every seeded match); else every later roll seen by a vampire would move with the vote |
| fx, notices, dawn lines, coach, results | `side=HUMANS` or `to=pid` only; results name no plan |
| Refusals, acts | an act from a vampire, watcher or bot seat: silent no-op, same as an unknown one |
| Bundle and map | TP-R1. Pictures are the same files for everybody; a person's panel loads **all three at once**, never the chosen one alone |
| Remembered buildings | the vampires' static holds only what they saw. Walls and braziers in sight do show the plan: accepted (brief item 9) |
| Building ids | count up over all buildings, so a vampire can guess how much was built. Old, tells no plan: accepted |
| Vampire bots | no code of the vampire side reads the plan, `bot_items` or votes (source test as VS-R10) |

    Test: `assert_vampire_blind` for each pair: plan A / B, vote open / none, proposal / none, order / none, a piece removed / not, all with nothing built in sight: `view`, `static`, `static_key`, fx byte-equal over 100 ticks.
    `assert_human_blind`: a plan wall broken unseen: same view, static, next piece and k of n as one that stands.

**Offer, vote, switch (26)**
TP-R9 **One act** `{t: "plan", a: "vote" | "propose", p: int, r: int}` in `ACTS`; the order is `cmd` with `c: "plan"`. Checks in WB4's order: type and enum (bool is no int), side, alive, not a bot seat, `_follow_rate_ok` (refused ones count),
    phase, `r` = the open round (else no-op: a late vote never counts for the next round), `p` in this round's offer and not greyed. Propose also: no vote open, 60 s since the last one ended, by day until 60 s x f before
    nightfall, hero within 8 m of a standing storehouse. Parametrised WB4 test for each, state unchanged.
TP-R10 **The vote's clock is real time:** 30 s and the 60 s pause are **not** x f, on every speed (people read, not villagers). It starts at match start.
TP-R11 **Counting:** per person one pick with its time; the same pick again keeps the time, another one takes a new time. At the end only **present** persons' picks count. Most votes; tie: the plan whose earliest counted pick is oldest
    (two in one tick: the order they arrived); no votes: at the start the default, later the current plan stays.
    - **Leaves mid-vote:** the pick is kept, not counted; back before the end: counted again with its old time. A hero that dies: its pick stands.
    - **Comes back or joins mid-vote:** gets `pv` in its first view and may vote. (The roster is locked: a new person joins only a match started without a lobby.) One who comes after the end votes at the next proposal.
    - **Everybody gone:** the vote ends by its clock like any other.
    - **Alone** = the only present, living person: a proposal switches at once. An idle teammate is present, so there it takes the 30 s.
    Tests: each line; the vote ends at 30.0 s +-1 tick on Slow, Normal and Fast; ties both ways.
TP-R12 **Default and offer:** worked out once at match start and once a proposal (path length from the storehouse, <= 5 ms, at start in the load phase); the default from the plan's own random numbers, drawn at the start also if votes come.
    Test: 300 seeds: each offered plan 25-42%; fewer than two fit: the nearest miss added; greyed plans can't be picked; the current one always can.
TP-R13 **Switch** (brief item 8) is one assignment: new plan, `plan_ver` + 1, removed marks cleared, next piece recomputed. No building, site, stock, order or villager job is touched. Orders under way finish their piece.
    Test: all 6 switches at 0, half and full build: buildings, stock and jobs equal before and after; total value (stock + paid) equal; k of n right.

**"Build the plan" (27a)**
TP-R14 **A standing order like Repair and the forge:** same base-job code and one flag on the unit; sets `by_hand`; ends by any other order, Free, Follow, arming and death. Kept over night, a fight, a switch and the player's leaving.
    `player_mender` / `bot_may` treat it as Repair's. Soldiers: refused with `workers_only`. Test: each keep and clear event, as VS-R12's.
TP-R15 **The next piece is worked out from what the humans remember** (`hrows`), never from the truth: first known damage by the Repair rules, then the first piece in order that isn't remembered standing, isn't removed, can be placed and can be paid
    above the reserve (item 6). A piece blocked or refused is skipped and tried again.
    **The wall line** (2026-12-26): once a piece of it stands, sites included, its turn in the order means its open ends: a free builder takes the nearest end that can be paid, first one nobody works beside. The pass lists one end
    more than there are free builders, inside the same 8 `can_place` looks. An end that is blocked or too dear is closed from the other side, never jumped, unless every end stays blocked for 4 s. Who is much nearer to an end
    somebody stands on than to any other piece waits up to 4 s for it. The ends come from `hrows` too, and the page works out the same ones from its static.
    - Recomputed only when buildings, known damage, stock crossing its price, or the plan changed: at most twice a second, plus once a second while something is blocked or too dear **and** somebody has the order. Nobody has the order: never.
    - Cheap tests first (remembered, removed, price), `can_place` for at most 8 candidates a pass.
    - Builders only take from it and claim, as the repairers: one a piece, two on a tower or forge.
    Tests: 10 builders, no change, 100 ticks: 0 recomputes; no two claims on one piece; reserve never broken in 300 random acts.
TP-R16 **Plan sites:** paid once when the builder starts, through `place_building` and the usual checks; owner = the person who gave the order; a flag on the building (not on the wire) leaves them out of the owner's `MAX_SITES` count, else ten builders
    would block the person's own clicks. Refund rules as built; value never rises.
TP-R17 **A person can undo it.** Today only the one who placed a building, or anybody once that person left, may take it down, so nobody could ever remove what a **bot** put up. From 27a any person may cancel or take down a bot's site or building and any plan piece.
    The piece then stays out until a plan is chosen again: for persons' builders and bots alike. Test: bot's wall: another person tears it down; 60 s of bots: not rebuilt.

**Bots (27b)**
TP-R18 **Does the owner's rule allow bots to build beside a person? Yes, as item 7 limits it.** They do so today, and main's guard passes with it. The guard forbids three things: an act in a person's name, taking a villager a person gave a job, giving an
    order that is the person's (repair, forge). A bot's own site, led by itself, with an unmarked villager, is none of them. Item 7 makes it **narrower** than now: today a Hard bot also turns a person's walls to stone, and the only stock left over is `SPARE`.
    It stays allowed only with all of: after the vote and no vote open; wood tier, on a spot of the plan in force; stock left >= item 6's reserve + 40 wood + 10 stone; one own site at a time, on Normal and Hard up to two within the village's cap (item 12); TP-R17.
    A village whose persons have all left is **not** an all-bot village: the bots go on inside these limits, the plan can't change any more.
TP-R19 **Guard cases in `test_no_takeover.py`,** each with the person idle and gone, by day and night, 60 s, Hard bots, ample stock unless said:
    1. vote open: no pick for the person, no pick or proposal by a bot; no site before the vote ends; without votes the default comes, not a bot's wish;
    2. later, plan greyed out at dawn: no proposal, no switch;
    3. nobody gets the "Build the plan" order; an order given before goes on with exactly those villagers;
    4. no stone upgrade (also of a bot's own wall), no forge, smith, repair, arming of a marked villager, teardown or cancel;
    5. every new site is a piece of the plan in force, wood, owned by a bot, at most one unfinished a bot (Normal and Hard two, item 12), never above the difficulty's share;
    6. stock at reserve + 40 / 10 + the price - 1: nothing is built; at the price: one piece;
    7. a piece the person removed is not put back; the person's unfinished site isn't touched, finished or cancelled;
    8. counter-check: with ample stock and unmarked villagers the bots do build, so the cases look at something.
    `ACTIONS` gets `plan_act|order_plan|vote|propose|switch_plan`, so nothing of it can run in a person's name unseen.
    The all-bot village: takes the default at once, no vote round; changes only at a dawn when its plan is off the offer.
TP-R20 **`bot_ring` goes in one change:** `_plan_ring`, `_plan_towers`, `_plan_torches`, `_plan_brazier`, `_plan_bell`, `_aside_spot`, `ring_n` and about 55 uses in 9 test files (`rp.build`, balance, forge) read the plan's line through one helper. N8, N10, `VISIT` tables unchanged.

TP-R20a **Two hands a bot (item 12, 2026-12-27; `fang_walls.py`).** Only where `hands_on()`; an all-bot village and Easy never enter the file. A bot's look gives one order and either takes a worker or pays, never both; what is missing is worked out once a change of
    `hrows` or the plan. A look at 6v6 with five bots, both hands: 0.03 ms on average, at most 0.22 (a bot's think has 0.3), without the hero's own walk.

**Budgets**
TP-R21 **Server:** <= **0.03 ms a tick** on average (Mac, `perf_scale`) at max load with 10 builders, 40 damaged buildings, a full plan. A recompute <= 0.3 ms typical, <= 1 ms at worst (at 2 a second 0.3 ms is the whole budget). Plan set-up <= 20 ms, only at match start,
    in place of `bot_ring`'s 13 ms. Never a layout search in a tick.
TP-R22 **Draw calls: the ghosts get 1, not 2.** All missing pieces are one mesh: thin low outlines merged into one geometry, one unlit material, the stronger next piece by vertex colour; <= 4k triangles, no shadow, no depth write, built only when the list changes (<= 2 ms),
    compiled at the load gate. R5's sum: <= 82 (VS-R25, after `CAST_MAX` 12) + labels 1 + ghosts 1 = **84 of 85**. The placement ghost is the 85th while placing.
    - Joins: 0 calls (existing batches; test on the `&hurt=1` view that no not-casting batch is new), <= 150 triangles each, <= 3k in all; ghosts and joins together <= 7k of R5's 320k.
    - `CAST_MAX` 12 is built (step 19), but no `&hurt=1` count with it is written down. Joined walls may deploy when the `&hurt=1` calls are the same with and without joins, and R5 and R5a hold. The shadow-shape lever (one kind of shadow shape for all buildings, art-director looks first) is due before step 28 if the count without ghosts is over 84. Ghosts: 1 call, at most 4k triangles.
    - **Lever if it doesn't fit:** walls, storehouses, torches, braziers and bells cast with their own model, gates, towers and the forge by a hidden box, so a material both groups use is drawn as two batches (`plank:0` and `plank:1`). Casting all of them by hidden
      shapes merges those pairs: a few calls less (count them first). It changes the shadow between the palisade's logs, so the art-director looks first.
TP-R23 **Client:** the ghost list is a pure function of the static (plan minus remembered pieces), tested without WebGL; the vote panel writes the DOM on change and once a second; names by `textContent`; missing `plan` / `pv` / `pb` = no panel, no ghosts, no tip.
    Fed to a vampire viewer or watcher they draw nothing. Pictures: 3 files, <= 60 KB each, loaded only when a person's panel opens.

**If the owner wants a different outline for each plan** (the shared line is the brief's default)
TP-R24 *Stays:* TP-R1, the format (TP-R2), wire, votes, order, bots, budgets, leak rules. *Changes:*
    - TP-R3: 3 lines a size instead of 1: coverage, lights, posts and `can_place` for each; validator <= 6 s;
    - TP-R13: walls off the new line no longer count, k of n falls at a switch, and a new piece can be blocked by, or run beside, an old wall. A new rule is needed first: *default* blocked pieces are skipped and the ring may stay open there until a person
      takes the old wall down (a bot never does). The brief's "no wall beside a wall" and "switching wastes nothing" no longer hold, and its cost table needs a switch column;
    - TP-R15: `can_place` refuses more often, so the 8 candidates a pass matter; time it on a half-switched town;
    - TP-R8: a wall seen by a vampire names the plan at once (accepted, it is in sight); `ring_n` would differ by plan, so TP-R5's move is then a must, not a precaution;
    - N8, N10 and `VISIT` are checked for three outlines, not one (game-designer).

#### TP wire (steps 26 and 27a, as built): what step 28 reads and sends
Humans only: a vampire or a watcher gets none of these fields, events or texts. Fixtures: `fangTown.fixture.json`, `fangRefusals.fixture.json`.

**Sends** (all share the orders' limit of 4 a second; a malformed or foreign act is a silent no-op)

| Message | When |
|---|---|
| `{t:"plan", a:"vote", p, r}` | a pick in the open round `r` (`pv[0]`); p 0 Stone Ring, 1 Firelight, 2 Watchposts. An old round: nothing happens |
| `{t:"plan", a:"propose", p}` | hero within 8 m of a standing storehouse's middle, by day until 60 s x f before nightfall, 60 real seconds after the last vote. Alone it switches at once |
| `{t:"plan", a:"ask", k, f, x, y}` | what the wall does round a building held there (`wallask`, "The gap a forge site left in the wall") |
| `{t:"cmd", c:"plan", v:[uids]}` | "Build the plan": 1-20 picked workers, no target. Ends by any other order, Free, Follow, arming. Also taken before the first vote is over: they start with the plan |
| `{t:"cancel", b}`, `{t:"cmd", c:"teardown", v, tgt:{id}}` | as before, now also for any piece of the plan and anything a bot put up, by any person. The piece then leaves `plan` until a plan is chosen again |

**Static** (absent until the first vote is over; resent on a change)
- `plan`: `[plan, version, [[kind number, x, y, f], ...]]`, the whole plan in build order without what was taken out. **Ghosts and "k of n" = this list against the building rows of the same static** (a gate where a wall is planned counts, and the other way round):
  standing = stage 3. Never ask the server for a count. Stone Ring's line in stone isn't in the list: `row[6]` says stone.
- `offer`: `[[plan, 0 ok / 1 its resource is gone / 2 short of wood], ...]` for "Change plan"; `ring_n`: walls and gates of the plan in force.
- A plan builder's site is an ordinary row; `row[10]` is the hero of whoever gave the order. It doesn't count toward the 24 sites of that person.

**View**
- `pv`, only while a vote is open, on a change and every 2 s: `[round, end on the clock x 10, plan that stands if nobody votes, proposer's uid or 0, plan proposed or -1, my pick or -1, [plan, votes, 0 / 1 / 2 as in offer], ...]`. The client counts down itself in real seconds;
  it closes at the end time or on the event `plan`.
- `pb`: uids with the "Build the plan" order, on a change and every 4 s; `[]` once when the last one lost it; absent if nobody has it. Keep the last one.
  `bb` 1 beside it while bots beside the people build the plan (`bots_at_plan`, from what the village remembers alone); left out: no.
- `mend` (repairers) now every 2 s instead of every 1 s, a change at once. Keep the last one.
- Unit states are the old ones: 7 building (also at a plan piece), 5 repairing. Between two pieces a builder stands (0) for up to half a second. Turning a wall to stone takes no time at the wall.

**Events**
- `plan` `{p, h}`: a round is over; h 0 voted, 1 the default, 2 the plan stays, 3 switched at once.
- `noorder` `{c, why}` to one person (hint slot, never over the play view):

| Code | Text |
|---|---|
| `plan_off` | That plan is not on offer now |
| `plan_open` | A vote is open: pick a plan there |
| `plan_far` | Stand by a storehouse to change the plan |
| `plan_night` | Plans change by day, not near nightfall |
| `plan_wait` | The next vote can start in {s} s |
| `plan_wood` | The plan waits: {n} wood stay for lights, repairs. Nearest trees: {side} |
| `plan_stone` | The plan waits: {n} stone stay for repairs. Quarry: {side} |
| `workers_only` | (soldiers picked for the job; as for the other jobs) |
| `not_yours` | Only your own, a bot's, the plan's or a gone player's pieces come down |

  `plan_wood` and `plan_stone` go to who gave the order, once a day each, when a builder has nothing it can pay for; giving the order again says it again. {n}: the reserve now (item 6), a next weapon's share included. {place}: "east of the village".

*Client (step 28, built):* `fangPlan.ts` holds it all as pure functions of the static and `pv`; the panel is made in the page the first time a person's vote opens, so a vampire's or watcher's page never holds a plan's name; `PlanGhosts` is one mesh, compiled with the load.
A round that is over (end time or event) never opens again from a late `pv`. With no `plan`, `pv` or `pb` (an older server) the page is as before.

**Left to the client:** "Plan: Firelight. Pick a villager, then Build the plan (P)." on the event `plan`; "Firelight 12 of 34" and, as the last ghost goes, "Firelight stands." from the static; the tips of item 10.

#### WB-ST: standing targets (constraints; the full requirements ST-R1.. below win where they differ)
ST-C1 One fill pass per village on a change, at most once a second, ≤ 0.5 ms Mac; it assigns ≤ 4 villagers a pass and only
    through the existing arm, settler, gather and repair paths. No per-villager target logic.
ST-C2 A target edit is an absolute int, clamped to the kind's cap; 6 editors cannot spam the message column (one line per
    player and target per 2 s, latest value).
ST-C3 Wire: one humans-only view field `tg`: `[kind, target, reason code]` flat, targets that are set only, on a change (at most once a second) and every 4 s. "3 of 4" is worked out by the client from unit rows, stock and building rows; never sent.
    An edit's "who set what" is an event.

#### ST requirements (cto, step 31, mode=plan 2026-12-26; brief "Numbers (ST)", code read at bd8bd1de)
ST-C1 to C3 stay except where these say otherwise.

**Who may set, and what bots do**
ST-R1 **One act** `{t: "target", k: int, n: int}`: `k` 0-9 in the brief's row order (lights, bow, sword, axe, pike, food, water, wood, stone, village size), `n` the wanted number (0 = off; lights 0 / 1).
    Checks in order: both plain ints (a bool is none) and `k` known, a person's seat on the human side, `_follow_rate_ok` (4 a second, shared with orders; refused ones count). Anything else: a silent no-op. Then clamp to 0..cap and round down to the kind's step.
    `command()` drops every act of a fallen hero today. Only this act passes for a fallen person, checked before the alive test; nothing else does. Test: each bad case leaves the state unchanged; a fallen person's edit counts and its move, place and order don't.
ST-R2 **A bot decides nothing here** (hard rule). A target exists only because a person sent the act. A bot seat's act is refused, also with every person idle, disconnected, gone or fallen. Targets a person set go on filling when that person is gone: a standing order, as Repair is.
    `bot_village()` is right as it is: seats never leave `by_pid`, so it stays False once a person had one. Checked by run: two people disconnect and fall, a day and a night later still False. Lock it with a test at noon, night and the next dawn.
    `test_no_takeover.py`: `ACTIONS` gets `target_act|set_target`; people idle and gone, Hard bots, day and night, 60 s: no target set or changed by a bot, and no villager holding a target's job is taken by a bot.
ST-R3 **All-bot village:** the fill pass returns before it reads anything, draws no random number and stores nothing. The code that ships must give the same 44 rows: `fang_nights run` before and after, both sorted by `cell` (the pool writes them in any order), `diff` empty.
    So `bot_may`, `default_job`, `bot_keep` and the repair order may change only behind "a person has a seat" or "this target is set".

**The fill pass**
ST-R4 **One pass a second** at `tick_no % 20 == 13` (7 is the herds'), or none: with no target set the tick costs one test. An edit waits for the next pass. In a tick where the plan or the repairs did their own pass, it moves to the next tick, three ticks late at most.
ST-R5 **Cost:** <= 0.5 ms a pass at worst (Mac, `perf_scale`), <= 0.03 ms a tick on average, no tick of the match longer than before by more than that 0.5 ms. Load: 6v6, 60 people, ten targets all short, 40 damaged buildings, 32 lights, ten builders, twelve repairers.
    One walk over the units builds every count (known people, gatherers a good, free ones, those a target holds); all ten rows read from it. No path search in the pass: nearest is a straight line, the walk itself is asked for as today (budgeted). At most 4 villagers sent a pass.
    Villagers let go when a stock is full share one count of who does what: never one `default_job` scan each.
ST-R6 **What a target holds** is one field on the villager (kind and since when), cleared wherever `by_hand` is set and by death, Follow, Free and arming done. Two questions, two functions: `bot_may` says no while a target holds it; the pass itself may take only who `bot_may` would allow without that field.
    Never through `give_by_hand`: a target marks nobody. Test: every order of a person, one by one, takes a held villager at once and leaves it hand-given.
ST-R7 **Existing paths only:** `_arm_take` / `_start_arm`, `buy_settler`, the gather and hunt jobs, `place_building`, the repair list. No second price, refund or cap anywhere.
    - Arming has no payer: a fallen recruit's price or weapon comes back only when the death is known (ST-R9), as `_refund_known` does for a person. Test it with no `pid`.
    - A light built again: `can_place` at the moment of paying, one site a place, owner as before (none for a starter light), outside the owner's 24 sites. Not if the spot is taken, in `town_out`, or already a plan site. Builders of the plan and lights never both pay for one place.
    - The list of fallen places: at most 32, filled only when a light leaves `hrows` while the place isn't in a person's teardown or cancel.
ST-R8 **Lights first** changes the repair list's order only while the lights target is on (the brief's decision, kept).

**After the live match of 2026-12-27 (brief, "Numbers (ST)" item 10), as built** in `fang_targets.py`:
- What was wrong: size at 23 of 24 said "food and water come first" all evening, though no more could come that day; wood held all four villagers the
  stocks may have, so stone, 23 short, got nobody all day; "Free villagers: 7" were all needed where they were.
- `_store_short` answers for size when only the store is short: `_comes_today` against the gap; `STORE_SENT` a day a good (`_store_sent`), none in the last
  `STORE_LAST_S` x f before the recall; else 16, 17 or 18, all calm. Size never gives 5.
- `_first_at` runs over all short stocks before `_fill_stock` fills up any; the stocks' most is never under the number of short ones. `_given`: a stock
  without anybody, or size for food and water, takes one from the target that holds the most (two at least), one a pass, who has an empty back and 30 s there.
- **Day 2 with Hard bots beside you** (seeds 2 to 29, the browser check stood at 23 of 24 twice). Two causes, neither in the rule's numbers:
  `_comes_today` took 60 a day a gatherer; a bush bears 5, so a picker brings about 30, and one a bot has brings nothing. It now counts trips by the walk
  (`gather_trip_s`), bush by bush. And meat was lost: a hunter armed with his load on (`_arm_step` threw it away), or taken off an animal he had just killed.
  Beside a person the load now goes into the store at the door (`_put_down`), a led hunter goes back to his animal (`prev` keeps it), and bots arm who is
  over one last (`_arm_workers`). A village only bots run is untouched.
- What stays: the land gives 66 food a day here (30 berries, 36 meat). Who falls in the first night is replaced from the store, which then holds 0 at dawn:
  66 of the 74 the next settler needs, so the 24th waits for day 3.
- `_town_count` counts who builds for a bot at `Unit.prev` for K, U and D (`p.lent`), but not as somebody who gathers now (`_on_good`).
- `p.game` with no herds left: the meat home since dawn and what is on its way (carried, or an animal picked). Without the second part one hunter who found
  nothing gave a passing 14, line and all, while another still carried 12 (seed 11, second 374).
- `spare_count` is `vc`'s first number: worked out on `_town_count`, so by the roster of ST-R9, once a second at most and only when a person's view asks.
- Cost, Mac: a tick 0.010 ms on average, a pass at most 0.25 ms, 0.41 ms when every target looks through 40.
- Live set-up (4v1, seeds 11 to 13): stone never without somebody from second 60 to dusk, 24 people at second 446, 440 and 426, on day 2.

**What it may know**
ST-R9 **Memory only.** Buildings and lights: `hrows`, never `buildings` or `lights` for a count or a choice. People: a roster of uid -> (kind, weapon, last job, hand mark). Someone who died unseen stays in it, also after the body is gone, until the village knows (UD-R5: `dead_known`, or one living hero was told). It is the roster UD1 builds.
    Everything counts from the roster: soldiers, gatherers of K and U, villagers on a good, half of the free ones, the reason code. A dead one is never picked; if it was the only one free, the code stays what it was.
    Stock is the real stock (the page shows it). Village size uses `r[4] + r[6]`, which the page has too.
    Test, `assert_human_blind` over 60 s, target set, against the same without the loss: a light broken unseen; a bowman, a wood gatherer, an arming recruit killed unseen: same `tg`, events, stock and orders. Compare the fields this step adds and who was sent; the rows are UD-R7's.
ST-R10 **Nothing for vampires and watchers:** no `tg`, no edit line, no reason line, in no static or key, also bots-only and after the end (tested in `fx_visible` before the watcher's branch, as `plan` and `title`). `assert_vampire_blind`: target / none, edit / none, met / short, all out of sight, 100 ticks, byte-equal.
    The source test of the vampires' files gets the new names. What a vampire sees people do in its sight is accepted.

**Wire and lines**
ST-R11 **`tg`** (humans only): flat `[k, n, code, ...]`, only the targets that are on; `[]` when none is.
    - **Sent, also when empty:** in the first view of every human connection (each `set_connected(pid, True)`, a second tab and a rejoin included, and the start of the match), in one view on a change (at most once a second), and every 4 s for the whole match. The client hides the popover until one has arrived.
    - **Size:** <= **150 B a second**, all of ST's share, with all ten rows changing every second. By count, with `vc` (UD-R8): ten full rows about 90 B and `vc` 25 B a view, so 115 a second plus 29 for the 4 s repeat = 144.
    - Test: first view at the start, on a rejoin and for a second tab has `tg: []` with nothing set; so has a view every 4 s; the last target switched off sends `[]` in the next view; still none for a vampire or a watcher.
    The numbers now come from `vc` (UD-R8: villagers to spare, soldiers by weapon, lights) and from `r` (stock, village size), sent whether a target is on or not. No static field, no version.
ST-R12 **Lines.** Edit: event `tgset` `{n, i, a, b}` (`i` the kind), side humans, one a player and target per 2 s, first old and last new value. **New cap for the whole team: 2 lines a second**, the rest wait merged in order and the last value always comes. 6 people x 10 targets could send 30 a second otherwise.
    Reason: event `tgwait` to the setter alone, once a target a day. Names go in by `textContent`.
ST-R13 **Several people:** last one the server gets wins, whole number, no version to match. Two edits in one tick: the order they came in. Same number again: no line, no change of setter.

**Popover (step 33)**
ST-R14 Key **U** is free on both sides (used: humans B C E F G H I K P Q R T V X Y Z and 0-9, vampires B C E F G H N Q V X; movement WASD and arrows). It opens for a fallen person too: `human()` in the key handler asks for a living hero, so U is tested before it. Not while typing, not for a vampire or a watcher.
    A test lists every key of the game and fails on a double one or one of W A S D.
ST-R15 DOM written only on a change; closed it costs nothing a frame; open <= 0.5 ms a view at 4x slowdown. No new draw call, no frame-loop work. One press sends once, 0.4 s after the last; closing sends what waits.
ST-R16 **From step 28 and UD1:** `vc` and `fl`'s third number; a static without `kinds` is merged (N1d); fields that are left out keep their last value (`bh`, `mend`, `pb`), and one helper does it, so `tg` uses the same; the event channel for lines in the message column with its 94 px; the popover host where opening one closes the others, the vote panel included; key P taken.
    **Step 32 builds N1d's server half** first: ST adds no static bytes, but the lights it rebuilds resend the static. `tg` lands in the size test in the same commit: person <= 21,000 B/s with it.

**Older than ST, in the live game:** a person's page learns of an unseen death at once. Own step before step 32: UD-R1 to R10 below.

#### UD requirements: unseen deaths (cto, mode=plan 2026-12-26; brief "Unseen deaths" as of 25035d94)
The rule stays the brief's: the page shows what the village knows.

**What is sent**
UD-R1 **No row for a townsperson out of earshot (UD-R2) of the player's own hero,** living or fallen, followers too. No frozen row exists anywhere: nothing has to be faked, so nothing can be read out of the data. Heroes are always sent (as today), animals and vampires by K1 as today.
    A bots-only watcher and everybody after the end still get all; a watcher of a running match gets no rows, as today.
UD-R2 **One function, `in_earshot(cx, cy, x, y)`** (changed 2026-12-26: replaces 37 m all round, which gave every hero 40% more ground to hear a kill in). It alone decides who hears a death and whose row is sent, on the positions of the same tick.
    - True within `SCREAM_R` = 30 m, **or** inside the widest play view + 2 m: aspect 3.1 (`PLAY_VIEW_ASPECT`), from `CAM`. **Up the screen is map +y (north)**, right is +x (`toScene`: z = -y; the camera stands south and never turns). Day and night the same camera; no clamping at the field's edge.
    - On the ground of the hero: ahead 13.9 m with half width 32.4 m, behind 6.9 m with 16.0 m; the 2 m are added square to each side. Outside the circle only the two upper corners are left.
    - **Heights count.** The ground runs from 2 to 8.5 m. From a tower hill the camera sees up to 8 m past the flat shape (0.5% of what is on screen). Before the test, with h = ground there minus ground at the hero:
      k = 13.5 / (13.5 - h); dx' = dx k; ahead' = (ahead + 11.9) k - 11.9. With that nothing visible lies outside (0.00 m, every hero spot and every unit spot on a 2-4 m grid, at 3.1). h >= 13 can't happen; answer False.
      Ground heard, mean of the field: circle 25.2%, flat shape 25.7%, with heights 25.9%, 37 m 35.7%. Farthest corner from a hilltop: 52 m.
    - **Centre:** the hero; for a fallen one the last spot of its body **sent to that player** (`hrow` if masked, the last one if hidden), where its camera stands. Never the body's true place: rows coming and going would tell where a vampire drags it.
    - **Client: windows wider than 3.1.** The HUD is 234 px high at any size, so an ordinary 1366 x 768 laptop with a browser's own bars has a play view of about 1366 x 398 = 3.43, a short 1280 window 3.65, a 32:9 screen 4.5: villagers would vanish in the corners there.
      In `resize`: vertical fov = 2 atan(tan(21 deg) min(1, 3.1 / aspect)), **never under 36 deg** (aspect 3.66). The view stays full, HUD unchanged, up to 3.66 nothing beyond the 3.1 width shows; the picture is a little nearer (that laptop: a hero 38 px instead of 34). Up to 3.1 nothing changes.
      **Wider than 3.66** (corrected 2026-12-26: a phone's play view is 844 x 156 = 5.4, a 32:9 screen 4.5): without the floor a phone would see 6.5 m ahead instead of 13.9. There the far sides show ground without townspeople, living or fallen alike,
      so it tells nothing; a figure whose row goes fades out in 0.2 s. The art-director looks at 844x390 too. The map's border stays checked at 3.1 only: a wider view may show the world's edge, as today.
      Whatever reads `CAM.fov` for a projection reads the camera's instead.
    - **The 2 m are enough.** Views go out 10 times a second, not 4. Worst at Fast: hero and villager 5 m/s each, apart: 1.0 m in one view, camera lag 0.7 m at 30 frames a second (1.0 m at 20) = 1.7 to 2.0 m. Heads at the lower edge (0.7 m) don't add: that edge lies inside the circle. At 1280 x 720 the corner has 4.9 m to spare on top.
    - Tests: (server) projection from `CAM` with the map's heights: every spot on screen at 16:9, 2.63, 3.03 and 3.1, from the village, both tower hills, the river bed and all four corners of the field, is in earshot; 31 m south is not, (29 east, 13 north) on level ground is, (29 east, 13 south) is not.
      (client) at 3.43 and 3.65 the four corner rays stay inside the 3.1 view; at 4.54 and 5.41 the fov is 36 deg. Two-hero walk at Fast along the edge, 30 fps: no villager on screen without a row.
UD-R3 **A fallen one's row** goes to a player only when it is in earshot and (that player heard it fall or was told it was found, or a human sees the spot now: `seen[HUMANS]`). `hrow` and `ghosts` as today. Never for "missing" alone. `dr` and `ghosts` follow the rows that are sent.
UD-R4 **What the client loses with the far rows, and what replaces it**
    - Selection: `prune` keeps an id that has a row **or is in `fl`**. A free villager leaves the selection when out of earshot, living or fallen; orders reach only 25 m anyway. The line "3 villagers, 1 soldier" (`sel.line`) counts a follower without a row by its code from `fl`.
    - Ready tiles: a follower without a row carries its kind code as third number in `fl` (`[uid, busy, code]`); health on the tile is the last one seen, full if never. An older server sends rows and two numbers: still read.
    - Popover counts (ST): new field, see UD-R8.
    - No change: names, labels, box and click selection, HUD hints, edge arrows (`al`, `k`), and the watcher. Work sounds between 30 and 45 m end where out of earshot (they are at -11 dB and less); accepted.
    - A row that comes back starts where it is: no glide from the old place. Test it.

**Who counts**
UD-R5 **One roster** (ST-R9's): the living units plus `fell`, a small dict uid -> facts frozen at death (name, kind, weapon, job kind, hungry, title, skills, hand mark, leader, post, repair / plan / forge order). In at death unless known at once; out when the village knows. It outlives the body and the unit.
    "The village knows" = `dead_known`, or one living hero, a person's or a bot's, was told. ST-R9 reads the same.
    From the roster: `r[4]`, `r[7]`, `r[8]`, price and what is paid, cap, `sk`, `ti`, `bh`, `mend`, `pb`, `fo`, tower manned, `tg`. `*_changed` stamps move when the village knows, never at death (a resend tells as much as a number).
    From `death_known_to(pid)`: `fol`, `fw`, `fl`, refunds, dawn lines.
UD-R6 **Answers don't tell either.** Every act that takes a unit's id or "my followers" (`cmd`, `follow`, `unfollow`, `hold`, `arm`, `order`, `free`, the forge) treats an unknown fallen follower as a living one: same refusal or none, same event, same price taken, same limits (20 followers).
    `_pickable` and `followers()` are the two places. Distance is taken from where it fell, never from where its body was dragged; a free one is then out of reach (25 m) or simply not there, as one that walked off. What it paid comes back when that player knows, once.

**Tests**
UD-R7 **Nothing may differ until the village knows.** `assert_human_blind`: the same seed, a villager standing idle 45 m south of the nearest human; in one game it is killed unseen, in the other not. Vampires and animals held still, nobody walks past, stock equal.
    For every tick of 59 s x f, byte-equal **view, static, `static_key` and events**, for: its leader, a teammate, a fallen teammate, a watcher. Repeat with: a follower, a repairer, a plan builder, a smith, a bowman on a tower, a titled one, one on the way to arm; the body covered after 10 s, and not.
    Then the same acts sent in both games (UD-R6's list, with its id): byte-equal answers.
    Second test, hero walks to the spot in the dark: no row, no event, the same as with the villager led away alive. Third: at 29.9 m south, and at (29 east, 13 north), it is heard and falls on the page in that view; at 30.1 m south nothing.
    Fourth: a fallen hero whose body an unseen vampire drags 20 m away: that player's rows are byte-equal to those with the body left.
    At the news: `r`, lists and line change in the same view for all. In the game where work goes on, only loads and stock may differ (brief item 6).
    Vampires and watchers: byte-equal to before the change (`assert_vampire_blind`, and a recorded view).
    What only he saw is no longer seen; that is accepted.

**Cost and wire**
UD-R8 **Wire.** The shape saves up to 10% of a person's view by day and 2% at night (measured with 30 m, one 6v6 bot match, mean of six heroes), and nothing when all are home. **N1a stays 21,000 B/s**, its worst case is the village at night.
    New: `fl`'s third number, <= 80 B a view with 20 followers all far (their rows cost far more). `vc` `[villagers to spare, bows, swords, axes, pikes, lights]` from the roster, in the first view of a connection, on a change (at most once a second) and every 4 s, <= 35 B/s, inside ST's 150.
    **`vc` replaces `now` in `tg`** (ST-R11): the rows alone can't give the count of what is off, nor the free ones, once far rows are gone.
UD-R9 **Server time:** <= 0.01 ms a tick more on average at max load with 10 in `fell`; `in_earshot`: the circle first, then the flat box |dx| <= 53, ahead -10 to 53, and only then the heights. Heights from the nav-cell grid perception.py already keeps (`_hgrid`), never `fang_maps.ground` (18 us a call on the Mac: 60 far people would cost a Pi milliseconds). Building six views gets no slower than today (measure before and after). `fell` <= 60, never swept a tick: it changes at a death and at news.

**Order**
UD-R10
    1. **UD0, now, alone:** a covered or cleared body is reported missing. `_notices` (perception.py) walks `_townsfolk()` only, and `_remove_body` (fang_vampire.py) has already popped the unit; then `vseen` and `vseen_at` are deleted too.
       Checked by run: body left: missing after 60 s; covered: never. In the code since step 7 (90900e75, 2026-12-18), in main and so live; the follower count `fol` stays wrong for the whole match since then.
       Fix: when `_remove_body` pops a townsperson that is neither in `dead_known` nor in `missing`, keep the unit in a dict `gone`; `_notices` ages those too, without the "body found" test, and drops each after its notice. `vseen` and `vseen_at` stay until then (the search of a hero bot reads `vseen_at` after the notice).
       About ten lines in two files, from origin/main, own branch, own deploy. `perception.py` is the same on main and here, so it merges cleanly. The 44 matches run before and after: inside their limits, not equal.
    2. **UD1, after town plans ship (step 29), before step 32:** UD-R1 to R9 on top of 28a's views, server and client in one deploy, one review. Step 32 then builds on this roster and `vc`; it writes none of its own. `gone` from UD0 becomes part of `fell`.
       Not into step 28: it would touch the same lines of `view()`, `village_view()` and `fang.ts` while they are being changed. Not with 32 either: a leak fix and a new feature in one diff can't be reviewed apart.
    3. Commits of UD1: (a) views, roster and answers for people, 44 matches equal row by row; in (a) hero bots still hear by the plain 30 m; (b) hero bots hear by `in_earshot` too, and `bot_settle` by the roster, judged by the limits. `SCREAM_R` stays 30. (c) the client: fov cap, `fl`, `prune`, `sel.line`, tiles. All three in one deploy.

**For the planner: final changes in one place**

UD1 (new step after 29, before 32; UD0 shipped before it)
1. Three commits as in UD-R10.3, one deploy, UD-R1 to R9; Done means = the brief's twelve + UD-R7's cases (leader, teammate, fallen teammate, watcher; the list of trades; body covered or not).
2. `in_earshot` with heights and the +2 m, one function for hearing and rows; the fallen hero's centre (UD-R2).
3. The fov cap for play views wider than 3.1: same deploy, a look by the art-director at 1366 x 398 and on a phone (844 x 156).
4. Client: `fl` with the kind code, selection and tiles kept for followers without a row; an older server still read.
5. Server sends `vc` from here on, so step 32 finds it.
6. Measured: person's view <= 21,000 B/s (N1a, unchanged), views no slower, 44 matches equal after (a), inside the limits after (b).

Step 32
1. Uses UD1's roster (`fell` + living) for ST-R9; writes none of its own.
2. `tg` is `[k, n, code, ...]` without `now`; counts come from `vc` and `r`.
3. "110 B/s" becomes 150, `tg` and `vc` together.
4. Its unseen-loss test uses UD-R7's harness and spots.

#### WB-LS: torch shadows and lurking (cto, step 36, 2026-12-26; brief "Numbers (LS)" at fd392cc6)
Replaces LS-C1 to C7 (C1 = R2, C2 = R5, C3 = R7, C4 and C5 = R10, C6 = R4, C7 = R14). Numbers marked (p) are from a Python prototype on the Mac: 32 lights, 15 blocking buildings, no match run. A Pi takes 2-3 times as long.

**One rule, one source**
LS-R1 **The light at a spot.** Each lit light in reach gives p = 1 - 0.6 (d / R)^2 (`fang_sun.pool`) and is *clear* or *cut* there. C = the strongest clear one, X = the strongest cut one (0 if none).
    **Light = C if C >= X or C >= 0.7, else 0** (then the moon's 0.15 counts). That is the brief's rule in one line; a tie is lit, and the order of the lights never matters. Flicker, colour and a brazier's dimmer foot play no part in it.
LS-R2 **Clear or cut:** per light a table of 512 angle bins, each `near` (where the ray enters the first blocking box) and `exit` (where it leaves that box). Nearest bin, no interpolation.
    Clear if d <= near + 0.05, **or d < exit - 0.3**. The second part leaves a building's own inside and roof as today: without it a bowman on a tower would stand in the tower's own shadow, and every roof would turn dark. Its back wall is dark.
    Against exact geometry 0.1% of points differ, none farther than 0.08 m from the true edge (p).
LS-R3 **What blocks:** one set, `LIGHT_BLOCKERS = {storehouse, forge, tower}`, solid ones (stage from 1 worker-second, not rubble), box as in the static row (both sides use the row's rounded numbers). A faded building blocks; a ghost site doesn't. A light inside a box ignores that box.
LS-R4 **Agreement.** `fang_light.py` holds rule, table and constants (512, 0.05, 0.3, 0.7, 0.6, radii, blockers). pytest writes `fangLight.fixture.json`: the constants, and lit / unlit and light on a 1 m grid over the town in **all nine plan layouts**, plus 2 000 points within 1 m of an edge in three of them.
    vitest: constants equal; lit / unlit equal at every point more than 0.05 m from an edge and at 99.9% of all; light within 0.02. The shader's numbers come from the same TS constants (template strings).
    One GPU check in the bench (as the shade mask does): the drawn ground against the fixture in three layouts, the edge within 0.25 m.

**Server**
LS-R5 **Tables** are kept by content: (light x, y, R, blocking boxes in reach). The truth, the humans' memory and the vampires' memory share one store (<= 128 tables, 4 KB each, oldest out), so three points of view cost little more than one.
    - Built again only when a blocking building in a light's reach appears or goes, or a light is new. Never for lit / unlit, HP, stone, gates, walls, units. Two versions: `block_ver` (tables) and `light_ver` (answers; also lit / unlit). Caches don't compare them: LS-R6.
    - One table: torch 0.14 ms, worst 0.35 (p). **At most 4 a tick**, a new light's first; the old table serves until the new one is whole. So a building is right within 3 ticks, a light that goes out on the next one. All are built by day: nothing extra at dusk.
LS-R6 **Queries:** one function for every caller of 37a. The sight pass keeps its `LCELL` grid. <= **0.08 ms a tick on average at 6v6 with 32 lights on the Pi**, no tick more than 5 ms above today's. A point against all 32 lights: 5.4 us, today 7.8 (p): the squares first, the angle only for lights in reach.
    `_vlit_key`, the stand points and `lit_spots` key on `Field.state`: the lights and their tables **by content**, not on `light_ver`. A light that goes out and is lit again before anybody looks is no change; a counter would make `lit_spots` again over other ground, for nothing. `light_ver` stays for tests and the bench.
    - 37b: a table still waiting to be built keeps the old one in `state`; the new one changes `state`, so every cache follows by itself. Test: a storehouse finished between a brazier and a lit spot, `lit_spots` and the stand points are right within 1 s.
    - `village_lit_r` follows a light at once. It is a measure for the test matches only; no bot reads it.
    - **`dark_rays` (37b: shadows don't count).** It then takes for lit what a shadow darkens, never the other way round, so a bot stays careful and no way out leads into a light it knows. Bots learn to use shadows in 38, from the list of LS-R9.
    - **The torch warning (`fang_teach`):** the rule is "Numbers (LS)" item 4: one spot, 0.5 m inside the pool's edge on the straight way to the lamp, warns from 0.4 up; asked before `_warned` is set, so a silence starts no 30 s.
      It asks `light_known().at`, over the pools its side remembers, **not `light_real`**: a silence for a building nobody of its side has seen would tell that one stands there, and a warning at a pool it hasn't seen would tell of a lamp. Its page draws the same.
    `lit_spots` (spots, then the way field in a later tick): both steps together <= 1.5x of 37a, neither step above 37a's whole, at most twice a second; a spot counts only if the four points `SPOT_SLACK_M` round it are lit too.
LS-R7 **Whose knowledge**
    | Who | Buildings and lights |
    |---|---|
    | sight, `me.hidden`, `me.light`, `me.seen_by`, arrows | the truth |
    | recall, waiting spots, repair stands, person or bot villagers | **the humans' memory** (`hrows`), lights included. Today they read the real lights: a light gone unseen moves people at once |
    | vampire bots | the vampire side's memory (`_side_static`). Two values use the real light (`u.lit`), because they ask whether the bot itself stood in light: `light_clock` and `visit_blow`'s "shown" |
    | a page's picture | that page's own static |
    **As built (37b, 2026-12-27):** three `Field`s over one `Tables`: `light_real()`, `light_home()` (`hrows`: `spot_light`, `lit_spots`, stand points, targets, the "dark" counts of dusk), `light_known()` (`vrows`).
    - `Field.at` counts shadows, `Field.pool` takes them for lit. Until step 38 every choice of a vampire bot goes by `pool` (`bot_light`, `pool_light`, `u.in_pool`): "Numbers (LS)" item 6. Step 38 moves lurks to `light_known().at`.
    - Losses ("outside the light", "unlit") go by `pool_light`: item 7, a shadow changes no count or notice.
    - A light that goes out moves people when somebody of the village sees it, not at once.
    - `lit_spots`: `Field.fill` adds the lamps up as if nothing stood in the way, except the cells a building may shade from a lamp (`doubtful`, kept per lamp and boxes, made with its table); only those ask the rule at five points. Its way field is worked out in a later tick than the spots; until then the last one serves.
    - Which cells can be stood on (`nav.walk`) is the real ground still, as before.
    - Measured on the Mac: spots and way field together 1.2-1.4x with a busy Mac (32 lights, a finished plan), now in two ticks, each cheaper than the one before; a tick of a 6v6 night with 32 lights within the noise of before.
    - 44 matches (today / 37b): deaths 48 / 51, skips 29 / 33, contact 91% (306 of 338) / **89% (302), limit 90%**, killed before first contact 4 / 5, people killed 286 / 277. The memory alone changes nothing; the shadows change the counts of 8 matches, 7 of them with Watchposts.
      32 more at 3v3 (seeds 21-36): deaths 50 / 48, skips 27 / 29, contact 87 / 87%, people killed 245 / 247. The game-designer judges.
    - Shadow inside the line, 0.5 m grid (table 5 in brackets), Stone Ring and Watchposts / Firelight: 1v1 8.5 (8) / 7 (5), 3v3 28 (26) / 25 (22), 6v6 48.5 (42) / 89 (85) m2. A 1 m grid moves these by a third with where it starts.
    - Tests: `test_fang_shadow.py`; without buildings `test_fang_onelight.py`.
LS-R8 **37a changes nothing** (2 000 points, a seeded night, 44 matches equal row by row), except that it leaves the real lights where LS-R7 says memory: that change goes into 37b.
    **As built (37a, 2026-12-26):** `fang_light.light` answers everybody, through two views: `Game.light_real()` (the truth: `torch_light`, `spot_light`, `_sight`, `lit_spots`, stand points, `village_lit_r`, light targets) and
    `light_known()` (the vampire side's memory: `bot_light`, `_dark_way`, siege, feint, `night_follow_dark`; `_known_light` is gone). `_in_for_night` (ST) asks the function with the lights of the humans' memory. `lit_spots`' scan is `fang_light.fill`.
    - Both views got no buildings yet (`set(lights, ())`); 37b gives them `boxes(...)`, adds the humans' memory as a third, and calls `Tables.tick` and `Field.step` once a tick. `fill` doesn't look at tables yet.
    - The 5 m grid of the sight pass now belongs to `Field`, made only when a light changes: every caller uses it.
    - **Caches key on `Field.state`, not `light_ver`:** the lights and tables by content, the same object while nothing changes. A light out and lit again between two looks moves `light_ver`; `lit_spots` would then be worked out again over other ground, and that changes a match.
    - `village_lit_r` follows a change at once (it was once a tick). Values may differ in the last bit (d * d / R^2 for all; it was (d / R)^2 for some).
    - Measured on the Mac: 44 matches 0 rows different, and 18 with a person in the village (recall, targets) the same in every unit every 10th tick. 6v6 night with 32 lights: a tick 3.70 -> 3.56 ms, its sight pass 1.00 -> 0.77; a point against 32 lights 9.6 -> 2.9 us.
    - **Not asked about light, so not moved:** `dark_rays` and the telegraph in `fang_teach` measure the way to a pool's edge, `known_lit_r` and `village_lit_r` a radius, `lit_share` an area, `fang_plans.dark_face` a layout. 37b: `dark_rays` doesn't count shadows, the telegraph does (LS-R6).
LS-R9 **Bots.** The shadows a bot can use are worked out once per side and memory version, <= 200 points a tick, and kept; a lurk is chosen from that list. (A 1 m raster of the town at once would be about 10 ms.) The human bot's torch likewise, by day.
    One lurk think <= 0.2 ms. VB-R1's leak test covers buildings and lights unseen by its side.
    **As built (step 38):** `fang_lurk.Survey`, one per side, over `light_known()` (vampires) and, for the human bots' torch, a field of the lamps they remember, all of them burning: <= 200 points a tick, a town in about 11 ticks (0.3 ms at most), kept until its memory changes. The vampires' starts only from the first night with lurks, the torch's only after a known death.
    A lurk look 0.04 ms, a think in the shadow 0.01 ms. `u.lit` (did it stand in light) also runs a lurk's light clock; all else of a bot goes by `pool` as before. Tests: `test_fang_lurk.py`.
    **Tuning round 1, as built:**
    - *Lurks* (`fang_lurk.py`): `LURK_RUN_M` 27, `LURK_PASS_S` 60, `LURK_BY_M` 8, gaps of fallen or never built wall pieces 1.5 to 13 m wide (`GAP_M`). The passers come from each bot's own trail of its last 150 sightings (`LURK_TRAIL`). One look 0.01 ms.
    - *Last blow* (`fang_visit.py`): a bot whose search found no spot looks again every 5 s (`SENT_EVERY`) while there is time. Its night ends `skipped(blood)` when no search found one or its blood is under the sum for 0 bows.
    - *Under half blood* (`fang_dim.py`): the ways go through a layer of `PathQueue` with its own mask (known pools + 2 m), not through points round a pool: such points can lie across a rock, and the path round the rock then runs through the light. A way 0.005 ms; 0.2 to 0.3 ms when a known lamp changes.
    - *The human bots' torch:* the box round the plan's line is worked out once per `town_plan` (`_line_box`); it is asked for every known death at every think.
    - All of LS together about 0.03 ms a tick (6v6 Hard). Tests: `test_fang_dim.py`, `test_fang_visit.py`, `test_fang_lurk.py`, `test_fang_night11.py`.

**Picture**
LS-R10 **Technique:** no shadow maps, no new light, no geometry. `fangPoolLight` reads two textures with `texelFetch`, NEAREST: RGBA16F 512 x 32 (`near`, `exit` of a ray and of the next one; 128 KB) and RGBA32UI 128 x 128, one texel a 1 m square (256 KB): the lights that can matter there, those that may be cut there, the building whose middle it is, the light to begin with. One look a square, and at most one for each light that may be cut. **LS's share: 0 draw calls, 0 triangles, 0 in the shadow pass**, at every size. Freed calls (82 / 84 and 101 / 103) stay free.
    - **All 32 lights:** `GROUND_POOLS` 32, limited by the squares, not by a count uniform: a spot costs the lights of its square, not 32.
    - **When a light is left out of a square:** only when another is clear over the whole square, at least as strong there and has at least its gain. A pixel may skip a light that is weaker than a clear one and no brighter. Never a "nearest N" or a cap: those can disagree with the server. A square not yet worked out holds every light that reaches it.
    - **A building in shadow** keeps a minimum brightness (`CUT_FILL`). Drawing only, never on ground or people.
    - **Under a watchtower** the ground is drawn dark from 1.0 m in. Drawing only: nobody can stand there, and the server's answer is unchanged. Units keep the 0.3 m of LS-R2.
    - CPU: a table <= 0.1 ms, 2 a frame, 96 squares a frame, together <= 2 ms a frame at 4x throttle and only after a change; all at once at the load gate.
    - GPU, the frame against the same one without shadows (cto, 2026-12-27; it was 10% at both sizes, then 10% / 16%, and 12% / 16% since no light drops out any more):
      - `heavy` (32 lights, 20 of them braziers, 5 to 6 m apart: more than normal play builds), both views: <= 12% longer at 1280x800, <= 16% at 844x390. Measured 10.5 to 11.3 and 13.7 to 15.9: the phone's size has no room left, so **the next addition to this shader saves something first**.
      - `full-town` and `village-centre`: not slower, at both sizes.
      - `braziers-1v1` and `braziers-6v6`: over 12% at 1280x800 or 16% at 844x390 goes back to the cto. Measured: 4 to 14% faster than without shadows, but for `braziers-6v6` at 844x390, 1 to 3% longer. Real plans with torches only (Stone Ring): 12 to 25% faster, the same as before the arc's fix.
      - The bench runs on the Mac at pixel ratio 1, a phone draws at up to 1.5: these shares don't give a phone's ms.
      - If a phone proves too slow: first the pixel ratio on small screens from 1.5 to 1.25, then the soft edge where two lights meet; never a cap on lights or a cheaper rule.
    - Samplers: 14 of 16 are used with these two; <= 16 on every material (test). **Any later step that wants one asks the cto first.** Compiled at the load gate (R4), so the first shadow causes no hitch.
    - Softening <= 0.25 m across, from geometry, never from the flame. The **seams** need it too: where C passes X and where C passes 0.7 the ground goes from lit to dark in the open.
    - **Required in step 39** (cto, passing 36b at 92cb0525). Why: if `set()` in `fangLight.ts` is called every frame, no shadow table is ever made, because `busy` puts them off each time (tested over 400 frames; every second frame works).
      a. Call `set()` only when the lit lights or the light-blocking buildings changed, not on every static.
      b. In `step()`, let `busy` skip at most one frame in a row.
      c. Test: `set()` every frame with 32 lights, all tables made within 40 frames.
      d. Keep a light's gain constant; a fade would reopen its squares every frame.
      Built: `lightsKey` (a), `skipped` in `step()` (b), the test in `fangLight.test.ts` (c); the gains don't change over a match (d).
    - **Accepted behaviour:** a light put out is gone in the same frame. A lit light shows at once and its shadow follows in 2 frames, or 17 when all 32 are lit at dusk. A building that comes or goes keeps its old shadow for at most those 17 frames.
    - The 0.5 ms test can go red on a busy Mac: run it again alone, never raise the limit.
LS-R11 **Changes:** a building placed (solid), fallen or first seen, or a light seen going out: that light's row of the ray texture and the squares it reaches, from the frame its static arrives, at the pace of LS-R10. No fade needed. Several in one static: one upload.
LS-R12 **Vampires see it and see through it.** The cut changes the pool's part only. Night vision's floor (`addNvFloor`), names, health, rows and what is drawn at all stay. Test: the ground in a gap has at least the brightness of unlit ground outside. Humans: as dark as moonlit ground, not darker.
LS-R13 Everything that stands inside the town's line takes its torchlight from the pools (`addPools`), else it glows in a shadow: the yard props, whoever works at the forge and the hammer are checked. Trees and rocks keep the 4 point lights as today.
    - Built in step 39: also arrows, dragged bodies, the bite and neck stains.
    - The coats of bears, boars and wolves are a library's shader, shared with the Menagerie, that takes the 4 point lights as they are; close behind a building they shone in the vampire's view. In a match each animal now gets its own copy of the lights' values just before it is drawn, the ones `LightShadows.cuts` calls cut at its middle dark, eased over 0.15 s (`src/games/fangOwnLights.ts`). No extra draw call; the shared `fangBeasts.ts` is untouched, so the Menagerie looks as before.
    - A weaker cut light keeps its own soft edge (`also` in `fangPoolLight`): where the edges of two lights' shadows meet there is no hard step.
    - **No step in the open either** (2026-12-27, a hard arc beside a tower on Firelight). The shader skipped every light under 0.67 beside a cut one, because it can't close that shadow, and lost its brightness with it: a brazier went out along a circle of 13.3 m. Drawing only; the ground was seen on both sides. Now:
      - What a light adds and what it decides are two things: it adds `pass * v` wherever the rule says seen, and is skipped only if it is weaker *and* no brighter than a clear one.
      - Each light is capped (`POOL_CAP`) before its edge. A brazier's foot is 2.4 times a torch's, so half of it still looked whole and its edge was thin.
      - A cut light counts until it is `LIGHT_EVEN` (0.03) under the clear one, in the shader and in `cull`: before, half of the border where two lights are even was a step.
      - Left: where two soft edges cross there can be a step a few cm long (10 of 2,000 random towns, in a window of 1 m). Taking those out too cost 13% of a frame in `heavy`.
      - Check: `node scripts/fang-light-bench.mjs --steps` (the arc and 300 towns by the dice, both views); `--check` holds the server's rule as before.
    - **The rehearsal (2026-12-31, feedback 6660c761; owner: "all shaders are compiled before the game starts"):** the owner's Firefox on Windows stood still for 3.1 s on one lit program built in the middle of a match. Measured before the fix: 48 programs built after the load on a human's page, 91 on a vampire's. Now `fangRehearsal.ts` draws one of everything a match can show, in the picture and in the shadow pass, behind the loading screen; `scene.status` is "loading" until it is through, and the scene draws nothing before. Where the browser has `KHR_parallel_shader_compile` all programs are asked for first; elsewhere (Firefox, as far as we know) they are built one at a time, so the loading screen goes on. After: 0 late on both pages.
        - **Few programs:** a figure's looks (dye, way in and out, scorch, night floor, own floor, hidden, drained) are one shader with other values (`art/fangBodyShader.ts`: `addBody`, `withLook`). A new look for figures goes into `LOOKS` in `fangScene.ts`, with values that change nothing by default, never onto a material of its own. A vampire's page draws into night vision's target by day too, so it needs one set, not two. 57 programs on either page (they were 82 and 134).
        - **Cheaper programs:** in a match the point lights' part is left out of every material with the pools (it was multiplied by 0); on Windows the loop over the lights has no fixed length, because Microsoft's compiler may write a fixed one out pass by pass. That last one is reasoned, not measured: we have no Windows machine.
        - **The check:** `node scripts/fang-firsts.mjs --side 0|1 [--firefox]` against a dev server with the art in it: everything comes into view once, day and night, and it fails when a program is built or first used after the load. Run it after any change to a material, a light or how something is drawn. Anything new that a match can show must be in the scene, or in `castFigures`, when the rehearsal starts.
    - **First sight of a vampire (2026-12-27, cto):** it built 9 programs on the frame and cost 40 to 60 ms on a Mac. Now every page builds them while it loads (`warmVampires` in `fangScene.ts`), near a vampire or not: its look (scorch and night floor are in it, so burning needs no other), on a vampire's page also its own floor and hidden look and the night-vision target, and the winged model where the wings are on. The first draw and the shadow pass happen once 50 m under the ground. The drag poses (0.5 MB) load right after the trees on every page. Measured on a Mac: 0 programs at first sight, longest frame 19 to 28 ms in nine tries (one over 25; the quiet page has 18 to 21). (Replaced 2026-12-31 by the rehearsal, above.)
    - **The tables' frame, cheaper (2026-12-27):** the 0.5 ms check stood at 0.50 to 0.58. Most of it was `mark` (which squares may a light be cut in): two angles and a `Math.hypot` a square, then every ray between them. Now the squares of a row share their corners' angles, eight rays are looked at as one, and a light that comes doesn't send its squares back a second time. Same tables, squares and textures over 150 made-up towns (18,000 frames); 0.27 ms at most in the test, on a busy Mac.
    - **First sight of a cave (2026-12-27):** the nests' rock, crypt and soil built 6 programs (4 at one nest, 2 at the crypt), 27 to 65 ms a frame on the way through town, on both pages, day and night. Now `warmNests` builds them through `prebuild` at the second frame (at the first the lights aren't set yet: programs built then are built again) and draws every nest in one picture while loading. Measured: 0 programs over a walk of 25 stops round town, both sides, night and day; longest frame 18 to 22 ms (was 37 to 65); load and draw calls as before. (Replaced 2026-12-31 by the rehearsal, above.)

**Who learns what**
LS-R14 **No new wire field** (only the constant of LS-R19.5 in the static), no table, no shape, no "this spot is dark". A shadow on a page follows the building and the light as that side last saw them, both ways: a tower fallen unseen keeps its shadow.
    - The vampire's slot tells the truth, so it can hint at a building it hasn't seen. Accepted by the brief.
    - A person never learns that a shadow is occupied: `assert_human_blind`, a vampire in a town shadow against none: standing, feeding, dragging, 100 ticks, byte-equal view, static and events, for a person at 2 m, a teammate, a watcher.
    - `assert_vampire_blind`: a tower or torch built or lost unseen: same static, same bot choices. `me.light` and `me.hidden` may differ only where the vampire itself stands.
LS-R15 **Dawn line:** the shadow is judged at the moment of death by the truth, but sent only if this player's side remembers that building, and only for a death it knows (taken or found, never missing: "Ada is missing" must not turn into "Ada was killed"). Else nothing goes out, not even "in a shadow": that would tell that a building stands there. It rides on the dawn event of that person; none for vampires and watchers.
    - As built (step 39): fx `inshadow` `{n: name, b: index in KINDS}`, sent right after `nightsum`, the first death of the night that may be told. The page (`fangTeach.ShadowNews`) says it once the summary, a danger line and a vote are over, counts its 8 s only while it is on screen, and drops it at dusk. The vampire's tip asks `LightShadows.hides`: this page's own lights, buildings and tables.
LS-R16 **Forge near the centre:** own commit in 37, factor in the rules, measured to the forge's middle. The page's time left comes from the server.
    **As built (2026-12-27):** `FORGE_NEAR` = (12 m, x 1.25), kept as `Smithy.pace`. It speeds up the work, not the credit: a weapon is still `FORGE_S` = 15 s of work and teaches that, near the centre too. The page shows a percent, which stays right.
    Tooltip: "Within 12 m of the centre: weapons 25% faster." On a phone, where the tooltip is one line of 292 px (upright) or 570 px (sideways): "Weapons cost less; 25% faster near the centre." Tests: `test_fang_forge.py`, `fangSkills.test.ts` (the server's numbers by fixture).

**Joined corners**
LS-R17 Torchlight: no longer an issue, walls don't block it. Sunlight: a corner still lets sun through its 0.70 m gap, server and drawn shade alike (TP-R4), so nothing is unfair. **Leave it.** LS doesn't touch it.
LS-R18 **If the owner wants the town wall to throw torch shadows later:** no rewrite.
    - Add `wall` and `gate` to `LIGHT_BLOCKERS`. The picture costs nothing more: same textures, same fetches. Tables take twice as long: torch 0.27 ms, worst 0.63; all 32: 10 ms instead of 5 (p), still 4 a tick.
    - Then also: a gate's state (bar broken) joins the key, and each join's box blocks light on both sides, or a beam shines through every corner.
    - The real cost is the game: the brief's 72-100% dark outer face, 7-10 more torches a plan, N8, N13, siege and bots again. That is a design step, not a switch.

**Order**
LS-R19
    1. **Now, on `work/fang-ls` from main (36b, new):** new files only, and `fangMaterials.ts`, which neither step 28 nor UD1 changes.
       `fang_light.py` (rule, tables, fixture, tests), its TS twin, the shader part. Without a texture the shader draws as today. Then **a look first**: the bench in three layouts, both views; the art-director judges the seams of LS-R10. 37a and 37b may start once 36b's code is in; 39 waits for the final PASS.
       If a seam across open ground looks wrong, the brief's 0.7 rule comes back to the game-designer, while it is still cheap.
    2. **37a, 37b** after UD1 and the ST steps are merged: they touch `fang.py`, `fang_night.py`, `fang_vampire.py`, `fang_repair.py`, which step 28, UD1 and ST change. 37a small, 37b middle, the forge a third commit.
    3. **39** (small after 36b): filling the texture from the static, 32 lights, tips, dawn line. **Before 38**, so bots are judged with the picture on.
    4. **38** (the largest): bots, ramp, 44 matches.
    5. One deploy (step 40) for all: never server without picture, or a vampire would be hidden in ground drawn lit. A page newer than its server draws none: the static names `torch_shadows: 1`, a constant of the rules.
LS-R20 The broken-gate-bar tests of 37b and the wall tests ("dark behind a wall", "a destroyed wall reopens the light") are dropped. Instead: walls and gates in every state let light through, and none of their changes touches `block_ver`.

## Two beasts at one wall ("Numbers (VB4)", 2026-12-27)
`fang_pair.py` (`BotPair`), only where `pairs()` holds: a person among the humans and a first night for the skill in `PAIR_NIGHT` (Easy `None`; its small version later sets a number there).
- **Keeping:** `missing_batterers` is 2 instead of 1 there; the ritual's order, the hunger line and the den walks go by it. A wolf only gets a slot beyond those (`wolf_room`), and none before second 150 while one is missing. By day every held bear or boar rests (`rest_lone_batterer`). `bot_siege` and `DAY_BATTER_MIN` are for all-bot villages.
- **One state for the coven,** `self.pair`, stages for each beast: gather -> wait -> (near ->) wall -> in -> back. Until the bear leaves the dark a loss, no way or lateness calls it off (tried again after 30 s x f); after that whoever is left goes on. At the wall arrows and blows never turn a beast away. Every stage has a time limit or ends by a death; dawn ends all of it (`pair_over`).
- **Inside:** nearest person by the beast's own eyes (4 looks a second), at any distance; with nobody in sight `_inside_goal`, on a path round the houses, straight for the last 3 m. `aim_stops_blow` holds back the blow that would go past the aim. It isn't called with the aim already met.
- **Gaps:** when the vampires' side sees that a wall or gate of its memory is gone, `vgaps` keeps the middle; `_gate_entry` takes it like a broken gate until its side sees something built there.
- **Cost** (Mac, Python 3.12): the call is spread over the thinks (8 buildings, one ring of spots or one way each), typically 0.03 to 0.13 ms each, single outliers up to 0.4; a beast's tick 0.003 ms on average, 0.2 at most where it plans a path. `pair_log` keeps every pair for tests and counts. Tests: `test_fang_pair.py`.
- **What they live on** (`fang_nightgame.py`, `NightGame`; switch: `beside_person()`, a person has a seat with the humans). `night_game` at nightfall (`on_phase`), the wild cap less the dens' room; `_unseen_ground` keeps new deer out of every human's sight. `bot_seek` holds one herd or den at a time in `bn(u)["seek"]`, `_seek_next` works out one way a think. `round_way` is `_dark_route` that says None when neither way round is dark; `deer_way` keeps it for a deer it saw.
- **Beasts before the blow:** `lunge_waits` (second 150 less its walk and the search; never so long that no night is left: `blow_home_s` reckons the real way home, since 2026-12-31 also after its first blow), `pair_holds`, `may_feint`, `shot_waiting`.
- **An open gap goes before herds and dens** (`gap_waits`, `gap_stand`): from 60% blood, with room in the aim, no hunger and no den while its side knows of a gap. It stands as close to the gap as the dark goes: from 6 m out it saw through 2 m of missing wall only a strip, and missed a worker 3 m behind it. An arrow there sends it further off. With a gap open its visits neither wait for second 40 nor end by the longest way home reckoned (`blow_home_s`: the real one).
- **The vampire claws with them** (`fang_assault.py`, `Assault`; points 12 to 15): `_pair_piece` takes the piece by the calling bot's own K1 memory of people; `_pair_far_ring` the gathering spot (30.5 m from every known tower, else the spot furthest from them); `pair_hunger` keeps it eating, `lead_wait` brings it there, `pair_start` decides. The beasts' new stage `near` is the dark's edge before the piece. The visit's kind `claw` (stage `claw`): clawing, and after the fall `_follow_tick`, which becomes an ordinary `deep` contact once it has somebody. `_inside_goal` is the search inside, for beasts and vampire. `pair_hurt` is the night on which hurt ones waited first.
- **Two faults of the first version, put right here:** a beast that had stood 20 s at the wall turned back in the tick the piece fell, because its side only learns of the fall a moment later (`_pair_wall`); and the longest way home ended the vampire's visit in the middle of the clawing (`blow_home_s`).
- **Two rules by day** (beside a person, `beside_person()`): `day_prey_full` (`fang_botday`): one worker a day for the coven's bots from their hides, two from 4 vampire seats up (`DAY_PREY_TWO`), and none before day 4 (`HIDE_STRIKE_DAY`); `hide_prey` marks a strike from a hide, under way it holds the place, the kill goes into `day_prey`. `leaves_beast` (`fang_vampire`): a worker starts no fight with a bear or boar without a target; soldiers do, and so does whoever follows a person's hero (there is no order to attack for workers). Tests: `test_fang_daydeaths.py`.
- **Which face** (with the wall that goes round a building): `_piece_face` takes the face away from the village's middle, else the other, if the claw spot and both beasts' spots before it are reached from outside by what the vampires' side remembers (`_known_outside`, a flood round the known line, once a change of `vknown_ver`, 0.1 ms). Neither: `_pair_piece` passes the piece over, as at the sides of a bend. `known_gaps` drops a gap that can't be reached from outside any more: a wall goes round it. Tests: the last three in `test_fang_assault.py`.
- **Night thinks, timed 2026-12-27** (`thread_time`, quiet Mac, Hard beside an idle person, mean of three nights): 3v3 0.08 to 0.10 ms (d07a55fe 0.07 to 0.08), 6v6 nights 2 and 3 0.08 to 0.15 (0.14 to 0.25), the 99.9th hundredth 0.5 to 1.2 (1.5 to 3.9). Limit 0.3.
- **No standing about** (2026-12-27, found by the verifier; all beside a person only). Four causes: (1) under half blood `dim_way` found no way out of a pocket of dark ground (a nest between rocks, the strip between the light and the map's edge); now `_dim_out` walks to the nearest ground of the right region over a straight dark way, else the first leg of `round_way`. (2) `_home_way` was worked out anew at each think and flipped between the two ways round, so a bot went to and fro until dawn and walked home in the sun; now `home_keep` keeps the way it set out on until its side knows other lights (`home_kept`: no 1 m further in 5 s, it goes on to the next point, or drops the way). (3) Between two thinks a bot ran on past the point it walked to (a feint's stand) and back; now it stops there. (4) Driven out of the light it took the same way through it again, to a herd or on the run; driven out six times within 5 s it drops that goal (at the first time it would lose the dens it walks to: half the pairs), and on the run it runs on. (5) The first leg of `round_way` may end in the same pocket; `bot_walk` took it for the far side already, asked for a path there, got none and stood (24 s in an approach, 24 s before dawn): it now compares the region of the point itself. (6) An approach without a path is given up at once, and entries within `NO_WAY_M` of it are left alone for `NO_WAY_S` (`_visit_no_way`). (7) The kept way home may bend round rocks into the light: where the straight way to its next point is dark no more it is worked out anew, if another one is dark all along (`round_way`), `HOME_NEW` times a night at most (at every think it flipped again; without a dark one it turned back a few steps from the Hollow, 29 of 442 vampire-nights not home at dawn, now 2 of 439). `test_fang_stands.py` names the reason of every stand of 10 s or more over twelve matches (two with a gap in the ring; a Hard match to day 8 in the slow ones): feeds, lurks, its beasts at the wall, a hole in the wall, a den, its nest at dusk or dawn. Stands at a hole in the wall reach 72 s.
- **One blow:** `edge_blow` sorts the sides of the known walls, gates, towers and storehouses by how deep they lie in a known pool and searches one side a think, until no other can be nearer to the dark. `edge_blood` is the line of point 10. Tests: `test_fang_nightgame.py`.

### CR: the crowd made cheaper, part A (2026-12-27, asked by the cto with the torch-shadows release; branch `work/fang-crowd`)
**Why:** a full village (6 heroes, 48 people) at the finished Watchposts, 53 figures in view, went over the 400k triangles. Each figure is one draw call with the whole model, tools and all.

Worst spot of three, main + shadow pass, counted in the browser (load on the Mac doesn't change these):

| | 1280x800 | 844x390 | shadow pass |
|---|---|---|---|
| before (8bf0200d) | 119 calls, 454k | 130 calls, 499k | 24 calls, 120k |
| CR1 alone | 119, 414k | 130, 459k | 24, 117k |
| CR1 to CR6 | 119, **339k** | 130, **388k** | 24, 95k |
| the same without people | 56, 249k | 69, 301k | 13, 80k |

CR1 **What is hidden isn't drawn.** Every tool, load and weapon sits in the villager's or soldier's one mesh on its own `prop_` bone; a clip or `setWeapon` hides it by scale 0 (or 0.0001). It still cost its triangles: 658 a man, 1,154 a woman, up to 474 a soldier. `fangCrowd.BodyLists` splits the triangles by prop; `dress` reads the bones after the mixers each frame and picks the list. Only triangles hanging on a prop with all their weight go, so nothing with any size is lost. Checked over 3,160 picture pairs (every clip, weapon, cross-fade and rearm in mid-pose, near and at the game's distance): 3,152 equal, 8 with 2 to 4 colour values off by at most 9 of 255 (the drawing order of edges).
CR2 **A far body** is a shorter triangle list over the same points: 900 triangles (the man has 2,839, the woman 1,264, the soldier 3,309), a hero 1,500 of 2,720 (his sash carries the player's colour). No point is moved or made, so pose, clothes, dye and light come from the same data and no shader program is added. What somebody holds stays whole.
CR3 **`fangShrink`** makes the lists: edges collapse onto one of their own ends, cheapest first (quadric error). Texture seams and open sides move along themselves only; joints cost extra; a head counts 16 times (by area alone the hat's brim and the beard went first); no corner may end up lit from behind. 17 to 40 ms a model on the busy Mac, so a worker does it, once a model; it ends after the last one, or with the scene. Until a list is in, or where there is no worker, everybody keeps the full body: loading and the first picture don't wait.
CR4 **The 12 nearest are full**, asked 5 times a second, at once for somebody new; whoever is full counts 0.6 m nearer, so nobody flips to and fro. Your own hero and everybody lying are full always, on top of the 12.
CR5 **By distance alone** to the point the camera follows (your hero; for a watcher or a fallen player the middle of the view). Never by state, light or shadow: the shape tells nothing about a figure.
CR6 **Shadows** are the far body's, also for the 12: a full body's index holds the far list behind the full one, and `onBeforeShadow` / `onAfterShadow` move the draw range.
CR7 Vampires and creatures are left as they are.
CR8 **Geometries of one model share their vertex data.** `dispose()` on one takes the others' data off the GPU with it, so they go only when the scene ends.
CR9 **Limits:** 125 calls / 370k, phone 135 / 400k, for this scene only; the normal view keeps its own. **Part B (far people drawn together): not built, decided by the cto** (2026-12-27). With the processor slowed 4x, all 119 / 130 calls cost 4.8 / 4.5 ms and the far people's share is 1.2 / 0.9 ms, so B would win about 1 ms for a shader variant of its own.
   - Drawing one frame, graphics card included (load 2.4 to 2.7, 41 far figures), before -> now: 1280x800 10.9 -> 9.9 ms, slowed 4x 14.5 -> 13.7; 844x390 7.4 -> 6.9, slowed 10.8 -> 10.4. 60 fps everywhere.
   - 844x390 on this Mac says nothing about a real phone's graphics card. If a real phone is too slow in a full village: first a lower `FULL_MAX` or `FAR_BODY`, or no people's shadows there; part B only after that.
CR10 **Bench:** `node scripts/fang-bench.mjs --crowd` (`&crowd=48`: 32 villagers, 16 soldiers with the four weapons round you, in the bench's own made-up town) holds the frame to the limits, with `--size 844x390` to the phone's. `fangCrowd.test.ts` and `fangShrink.test.ts` cover the choice, the lists and the worker.
   - Its first run (load 2 to 4): 105 to 107 calls / 249k to 259k at 1280x800, 111 / 293k at 844x390, no page errors. Shadow pass 1.2 ms of processor time at 4x (limit 2.5); the normal view 0.7, as before. Wait for a load under 4: at 7 to 13 the same pass showed 5 ms.
   - Loading a town is as long as before at both sizes: ready after about 0.8 s, 4 loads a side, the difference under 0.03 s (limit 0.1).

## The gap a forge site left in the wall (live check of 50d88759, 2026-12-27)
- **Cause:** nothing may stand on the cell a forge's smith works in (`forge_yard`), a site's included. A person's unfinished forge just inside the line, front outwards, had that cell on the wall piece at (84, 57): refused at every try, all day and every day. Not the clock, the wood or a builder: 7 of 8 seeds with such a site left the gap, none without it.
- **Fix** ("Numbers (TP)" item 13 a): a bot's wall or gate may take that ground before a person's forge, a site or finished (`_yard_gives`). The forge doesn't change: place, front, owner, work done. Only the side it is worked from does (`Building.at`, its front at first): left or right of the front, the nearer to the village's middle, then the back; it stays there also when that wall falls. Whoever works there walks over and goes on with the same weapon, and is no obstacle to the wall. The new side is kept free as the front was. With no free side, for a bot's own forge or a wall a person places, it stays refused.
- **Told** in the message column, by the private fx `word` (`line`: the text), only to the owner: once a forge that work goes on at its side; for a building right in the line's place (13 c), or a forge with no free side, the gap: once all other pieces stand, and again 60 s x f before each nightfall (`_gap_tick`, from what the humans remember). Bots leave such a building alone.
- **The page still needs:** the anvil is part of the forge's model, at its front, so who works from the side hammers there with no anvil under the hammer (looking toward the real one, 2.5 to 3.5 m off). An art step of its own (looked at 2026-12-27, not in this release): the anvil and its block are merged into the forge's one geometry. It takes a forge look without them, the anvil placed by the work's side (that side on the wire and in the last-seen row), its shadow, and `smithStand`, which knows only the front today.
- **The bend** (item 13 d, `fang_bend.py`): once every other piece stands and a person's building has been in the line's place for 60 s x f, the bots' line goes round it, on the outside, with at most 8 walls. From then on those walls ARE the plan's line there: `town_lay()` is the plan's layout with `town_bends` in it, and the queue, "k of n", repairs, stone, `may_undo` and the humans' static all read that. The all-bot village gets the plan's own object back.
  - Search: the fewest new walls joined as `fang_plans.meets` wants it, bounded by the pieces left; free cells by the humans' memory and the land; clear of gates (2 cells), planned pieces, forge fronts, nests, what a person took down. Four tries at most; each must leave a way out through a gate and nobody walled in.
  - Cost: the town is laid out once a change of what the humans remember (`_bend_ground`). A look a second searches at most 2 new gaps, whoever waited longest first; a gap not searched yet is neither begun nor told. Buildings only: somebody who stands in a gap never begins a bend, and while they do, no other begins either.
  - The town's only gate is never replaced; a second one that stands makes a bend of walls possible. Nothing fits, Easy bots or no bot: the gap and its line stay.
  - The building goes: a bend closed once stays, the straight piece isn't built; before that, the line with fewer pieces left holds (walls already up stay where they are). Something new in an unfinished bend's way: looked at again.
- **Before the click** (13 b): `{t: "plan", a: "ask", k, f, x, y}` from a person with a building over a missing piece; answer to them alone, fx `wallask` {kd, f, x, y (its low corner), r: 0 nothing, 1 a gap, 2 the wall goes round}. One answer in 0.3 s of game time each, with a clock of its own; it changes nothing. A question that comes sooner waits for that: dropped, as at first, the page asked again only after 2 s (probably the 2.6 s one hint took when three rooms started together: a game that runs behind the page's clock drops such a question; not measured in a browser). The latest ask of each person waits for `asks_tick`: one new search a tick for everybody, answers kept until the town changes. Only the gap that building covers is searched, with the blocked places right beside it; other gaps don't count. The hint slot says it. The page asks because only the server knows whether a bend fits.
- **Who stands on a piece that is due** (2026-12-27, live: whoever built the forge stayed at (83.4, 57.0), on the line, all day): beside people `_clear_spot` asks everybody off it who only came there through a job, also one with the player's mark (`steps_aside`): a few metres inside the line (`_spot_inside`), hold stays hold, a job stays the job. Whoever finishes a site or a teardown there goes inside at once (`off_the_line`). Not moved: whoever a person placed there, by Guard, a walk order or led there and let go (H), a person's hero, their followers. `Unit.stand` keeps how somebody came to hold a spot (a person's order, or a job that ended there) for as long as they hold just that spot; when it can't be told, whoever has the player's mark stays and the person who ordered them last is told (`posted_by`). This holds for clearing a spot only: whom bots and targets may take for work is unchanged (`may_aim`), so who was let go with H without a mark still can be. Once they have stood there for 5 s x f (`_stand_look`, once a second over all missing pieces; more than 2 s away starts it anew) and all other pieces stand, that person is told: "Gap in the south wall: somebody you posted / you / somebody who follows you ...", once and again 60 s before nightfall.
- **A storehouse on the line** (2026-12-27, live check of the bend: finished, its door outward, one or two pieces of the bend missing at dusk and nobody told). Beside people only:
  - Cause: a hunter without game waited where it had delivered, at the door, on the missing piece. It was sent aside, but `_hunt` halts whoever waits, every tick. The same on the straight line: a hunter without game, a load with no storehouse.
  - **Who is sent aside goes, whatever the job** (`_villager_beside`): it walks to its spot and looks 4 times a second whether its job has work again; then it works. Attacked, it strikes back first. No way there: it stays as it was.
  - **Nobody waits by day on a piece still to come** (`due_feet`, worked out once a change of what the humans remember): whoever idles there goes inside; the waiting spots at a storehouse go through `off_the_line`. A person's order still holds.
  - **The door** (`doors_look`): the point goods go to, and that a building on the line is built from, moves to a side toward the town while its own is outside or on a piece of the line. The building and its front stay. `wall_inside` starts from the storehouse nearest the village's middle, and a bend must leave each storehouse beside it one side toward the town with the gates shut.
  - **A gap that stays is always told** (`_held_look`): one of the last 8 pieces that `can_place` refuses for 20 s x f, because of the same somebody they can see (as in `can_place`: a hidden vampire doesn't count) or of a thing (never the stock), no longer counts as being built: "Gap in the south wall: somebody keeps standing in its place." or "... something keeps it from being built.", to the owner of the building the wall goes round there, else to every person of the village. In the last 60 s x f before nightfall it is told also while other pieces are still being built, and when many walk through one after the other.
- **The last pieces and the bows** (item 10e): a bot pays a wall only with its floor (reserve + 40) left, a soldier target stopped at the reserve + the missing pieces' price. With one to four pieces missing the target got there first, and the wall waited until all bows were bought (seen: two pieces, two nights). The target now leaves at least what a bot needs for one piece. Pieces that a person's building or somebody they posted keeps out hold back nothing: no bot can spend that wood.
  - Working that price out asks every missing piece whether a person's building is in its place. It asks with people's buildings only (`_people_rows`): with all of them, most of which are the wall itself, the pass after a building changed took 0.58 ms instead of 0.33 (2026-12-27).
- Fang's event list is `story_log`: the room calls a game's `match_log()`, and the list by that name logged a warning at every match's end.

## Matches that ended with "the game crashed" (2026-12-27)
- **Cause:** `kill` took the oldest body out of `units` as soon as more than 40 lay about, also when a hunter's kill came in the middle of `villagers_step`'s loop over `units`: "dictionary changed size during iteration". Long matches reached it, sooner with vampires that kill more.
- **Fix:** bodies past the cap go once a tick, in `_trim_bodies`: after everything that kills, before the sight pass, so nobody sees, strikes or counts one that is gone. A body somebody feeds on, drags, hides or butchers stays, the next oldest goes. Whose body is gone all the same leaves that pose.
- **Rule:** nothing takes a unit or a building out, or adds one, inside a loop over that table. `test_fang_bodies.py` plays with tables that fail at the change itself (`Watched`), also where the loop would happen to end there.

## Follow-ups for another session
- **For the owner's game design:** should H (let go) mean more than "stay here until somebody needs you"? Today bots and the Village targets may take whoever was let go for work; only when a wall or another piece of the plan is to be built on the spot do they stay put.
- **A bot stands at the map's edge until dawn, all-bot matches** (`_home_way`, switch `beside_person()`): where the ring round the light is cut by the play's edge it counts as "inside" for good and goes "out" to where it stands. Put right beside a person; taking the switch away changes the 44 and the 32, so a step of its own with a new count.
- **A roaming animal stands at a rock for the whole match, all-bot matches** (`wander_stuck`, switch `beside_person()`): the same.
- **Bots by day and at dawn** (cto's review of step 38): at dawn `_home_way` picks another way at each think; by day `bot_day_feed` and the walk to the nest take turns. Both make a bot turn to and fro: keep a choice until it fails. Seen again on 2026-12-27 (VB4, Hard seed 1, night 2 to 3): for the last 20 s of the night it went to and fro at the light's edge, 34 m from its nest, then through the light at dawn: 120 blood lost to arrows by morning, dead by day.
- **A vampire bot waits long for its beasts** (verifier, 2026-12-27, VB4): in the dark some metres outside the wall, up to 100 s (Hard, night 2: seed 36 for 100 s with the gap after it, seed 16 for 84 s) until bear and boar are there and at the piece. Allowed, but odd for whoever plays beside it. Not capped: over 39 Hard matches 10 of the 17 waits of 10 s or more were longer than 30 s, so "on alone after 30 s" (`_lead_waits`, `pair_holds`, `pair_start`) would take the vampire off more than half the pairs and needs a new count. Cheaper first: let it prowl near the spot while it waits.
- **Path layers of the young vampires** (cto, 2026-12-27): six of them with six different sets of known nest fires, all asking in the tick the shade moves on, cost 7.2 ms on the Mac. If it ever shows in the tick times: allow one new layer a tick (`young_layer`).

**Leaves beside a torch burn out to white in the vampire's view** (found 2026-12-27, step 39): the crown of a tree a few metres from a post, under its 4 point lights. The same with torch shadows on and off, so it is older than step 39.

**The shadow of a spear comes and goes by day** (art-director, 2026-12-27): the spearman stands still, only breathing. The shaft is about as thin as one dot of the sun's shadow map (80 m over 2048 = 3.9 cm), so part of it falls between two dots. Older than the crowd work: in 64 pictures of the same spearmen, 9e575c4e broke up 38 of 144 shadows and the crowd branch 47 of 144, which is within chance, and near people are drawn from the same triangles in both. If it is taken up: a thicker shaft in the shadow pass only, or a smaller box round the camera.


**Why a Fang tick got slower between 67e3de66 and e28c6a63 (not urgent, noted 2026-12-26)**
- **What:** live, the average tick went from 1.52 ms (one human bot fewer) to 2.23 ms; 2e0c3c33 has 2.09. The slowest 1% barely moved (4.8 to 5.0 ms). On the Mac an extra bot costs about 17% and Python 3.15 3-5%, which makes about 1.85 ms, so roughly 0.25-0.4 ms is unexplained. The town plans' own code measured 0.01-0.02 ms a tick there.
- **Measured later (2026-12-27):** 65c6c8eb 2.04 ms on average, 4.9 ms for the slowest 1%; 2e0c3c33 had 2.09 and 4.9.
- **Why a Pi:** that range holds both the town plans (steps 24-28a) and the version update e19fc5f7 (Python 3.15 and packages); a Pi may take the new Python differently from the Mac.
- **How:** both images on the same idle Pi worker, one after the other; same seed and line-up, 3 matches each, CPU time per tick; then the old game code on the new image, which separates code from Python. About half an hour. Not on a worker with live matches.
- **Where to look:** if it's the code, profile `fang_build.py`, `fang_night.py`, `fang_botplan.py` and `fang_village.py`; if it's Python, compare the pinned packages and the image's build of Python.
- **When:** when the live average passes 4 ms or the slowest 1% passes 10 ms, before more matches share a worker, or before the next Python update. Otherwise leave it.

**When a bot leading a raid falls, his two soldiers stay where they stood (noted 2026-12-27, older than the raid rule)**
- **What:** 21 and 23 m from the village centre in the cto's try; one was still outside at nightfall.
- **Where to look:** `_raid_step` / `_raid_end` in `fang_botplan.py` only run on the leader's own turn. They should walk home by what they saw themselves, never at a death nobody saw (ST-R9).

**A villager coming back into earshot (art):** on sideways phones and 32:9 screens he appears in one frame inside the picture; the art-director suggests the same 0.2 s fade backwards.

**Time-limit tests (not urgent; from the cto, 2026-12-27)**
- Tests that time themselves with `cpu_ms` and then call `perf_scale()` are only probed afterwards, so if the Mac gets busy just then the limit can be up to 2.5x too wide. Seen in parts of `test_fang_sabotage`, `test_skimmer` and `test_nebula_tick`. Move them to `best_of` or `tickwise_min`.
- Ten files have limits without `perf_scale()`: bling_orders, castle_bigmap, castle_pace, fang, fang_followers, fang_maps, fang_village, fang_weapons, fang_wings, shroom_levels. The Fang ones have about 2x room or are only printed.
- CI keeps `NEXIN_PERF_SCALE=4` (Pis measured 2.36). Look again once about ten CI builds have printed their slowness.

**The shadow of a figure that fades (art, after step 39):** when a figure fades in or out, its shadow still comes and goes in one frame; fading it needs a shadow material of its own. Look again after step 39 (torch shadows), which touches the same materials.

**The slow first tick of a match (found and fixed 2026-12-27)**
- **What:** one tick of 100 to 250 ms a match, live and on the Mac, and every other room of that pod waited for it. Always the very first tick, in 1v1 as in 6v6, with or without a person.
- **Cause:** not the shade itself. The first shadow asked for the lowest and highest ground of each 16 m tile, and `_ground_range` worked that out sample by sample from the whole height field (about 0.12 s on the Mac), again for each match.
- **Fix:** `ground_tiles` takes whole rows at a time (3 to 7 ms, the same numbers) and runs when the room is made. The first tick is left with 13 to 21 ms of CPU on a busy Mac: the first sight lines and the young vampires' first look at the sun.
- **Also done** (`arcade/warm.py`, docs/monitoring.md): every game and one throwaway Fang match load at the pod's start (they loaded on the event loop with their first room, Fang in 1.0 s), what is loaded is frozen (a full garbage collection took 25 ms on the Mac, now 3.6 ms with a match running), and a room is made in 17 ms (was 42 to 77): the real maps' hash and ground are kept.

**Backend images don't pick up newer packages weekly (from the cto, 2026-12-27)**
- **What:** `build-push.sh` passes `PKG_WEEK`, but only the frontends use it; pip's layer stays cached while the base and `requirements.txt` are unchanged.
- **Fix:** in all five backend Dockerfiles put `ARG PKG_WEEK=` before the pip line and `echo "packages of week $PKG_WEEK"` in the same `RUN`; in matchmaker-backend and game-backend before `apt-get` too. It rebuilds all five backends, so give it its own release.

**The test Postgres can hang on the keychain (from the cto, 2026-12-27)**
- **What:** `postgres:19-alpine` is started with the user's own Docker config; if the image is missing, its download can wait for a keychain prompt. Other `build-push.sh --no-push` runs on the Mac have the same risk.
- **Fix:** when the image is missing, fetch it with the temporary config from `work/test-image`.
