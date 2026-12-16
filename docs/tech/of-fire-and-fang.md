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
in shade, village-to-vampire-settlement walk = 10-30% of a day at walk speed, owner Q11). The speed setting scales
day/night and timers together with unit speeds so those shares hold. A future generator emits the same format and must pass the same validator.

## 3D in the simulation (owner Q10)

Server positions carry height: ground units on a heightfield, buildings/walls/towers as boxes with heights, fliers at
a flight height that ignores walls. Line of sight is 3D (towers see over walls; walls block ground units). Few
entities on screen by design, so the client budget is dominated by lighting (night, torches, shadows): cap dynamic
lights (nearest N torches cast light, the rest are baked glow) and test the frame time on the owner's Mac.

## Budgets

Superseded by "Requirements (cto)" at the end of this doc (T, N, K, H, I, F, R, L, A, M, S, P, B ids).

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
N3 Clock: the view carries `phase`, `t_phase_left` and `speed`. The client interpolates between views and never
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
     source's radius and LOS holds
   - lights come from the server's light list (`radius` per kind); rendering never decides visibility
H4 Sun and shade (step 6):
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
M3 Walk times (path length / walk speed, owner Q11):
   - village → each vampire settlement takes 30-90 s at Normal (10-30% of the day)
   - water ≤ 10 s ± 3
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
