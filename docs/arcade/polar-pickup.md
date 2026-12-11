# Polar Pickup

Co-op sliding maze, about half of it on foot (genre: "Polar Escape"). Preset of the [escape engine](escape-games.md);
5 original levels: Boot Camp, Bootless, Rock Garden, Seal Patrol, The Big Thaw.

Owner, 2026-12-08: "there is no penguin. im not sure where you got the penguin thing from. maybe the original had like a
small penguin quest. its not a main feature and you shouldnt use it. the main difference between polar pickup and ice
shenanigs is that polar pickup is about half land-based mazing and ice shenanigans is almost entirely ice with a few
breaks."

## What makes it fun

- **Half on foot, half on ice.** You pick your way through a maze of rocks on packed snow, then commit to a slide.
  On foot you can stop and think; on ice you can't. Switching between the two is the game.
- **Boots turn sliding into aiming.** Without boots you can't steer on ice: you line up on the snow and launch
  yourself across. Some levels put the boots far ahead, so the first stretch is a pure aiming puzzle.
- **Checkpoint comebacks.** Fallen teammates come back when anyone reaches a checkpoint, so one runner can save
  everybody.

## Rules

Steering on ice only with boots (B, lasts the level). Revive by touch, and reaching a checkpoint revives everyone there.
Goal: get anyone to the exit (clears the level for the team). Score: clear +100, +2 per second under par (cap +100),
+50 per continue left at the end. Enemies: seals (patrols). Rocks (`r`) block walking; snowdrift (`#`) kills as
everywhere in the engine.

## Design brief: no penguins, half land (plan step 11, game-designer 2026-12-10)

Plan: [docs/feedback-2026-12-08.md](../feedback-2026-12-08.md) step 11, tech check S6 (generation, if any, <= 200 ms,
once per session). Game-dev removes the `p` tile, the rescue code (`_penguins`, `pg` snapshot field, +50 a rescue),
the info.ts text and this doc's old wording; the level-designer rebuilds the 5 levels in `arcade-backend/arcade/games/levels.py`
(`POLAR`) with tests in `arcade-backend/arcade/tests/test_polar_levels.py`.

### Baseline (measured 2026-12-10, BFS shortest path S -> E, tiles)

| Level | Path tiles | Ground share | Screens | New things |
|---|---|---|---|---|
| Boot Camp | 47 | 13% | 1.1 | boots, checkpoint, penguin |
| Bootless | 43 | 19% | 0.9 | bootless aiming, polar bear patrol, penguin |
| Penguin Parade | 53 | 9% | 1.0 | (penguins only) |
| Seal Patrol | 56 | 18% | 0.9 | orca spinner, checkpoint revive |
| The Big Thaw | 58 | 10% | 1.1 | fast ice + mirror ice at once |

Today Polar is an ice game (9-19% ground), shorter than one screen per level, and L2 and L5 add two things at once.

### Goal and score (replaces the rescue)

- Goal: clear the level (anyone on `E`), as in every escape game. Nothing optional to collect.
- Score (team): level clear +100; time bonus +2 per second under par, capped at +100 (par = 1.5 x the level's
  estimated time, below); at the end of the game +50 per continue left. A clean fast run scores about 200 a level,
  a scrappy one 100: you can see how well you did without a side quest.
- The level-clear toast shows it: "Level clear +100, time +N (par Xs)"; the game-over / victory line shows continues
  bonus. (Game-dev, with the penguin removal.)

### Words

- **Path**: the BFS shortest tile path S -> E over non-deadly, non-rock tiles (4-neighbour). **Ground share** = path
  tiles in GROUND (`_ S C E B` and walking pieces) / path tiles. Ice = `. f`.
- **Estimated time** (as icegen): sum over path tiles of 32 / speed (ice 210, fast 346.5, walk 150 u/s) + 0.6 s a turn
  + 2.0 s a seal. One function, shared by tests and the par.
- **Launch tolerance** of a bootless straight (ice run you enter without boots, corridor width w tiles, length L
  tiles): `atan((w*32/2 - 9) / (32*L))` in degrees. Bigger = easier to aim.
- **Seal margin** (normal, speed mult 1.0): half-cycle (path length / (70*speed/32) + 0.25) minus road-blocked time
  ((w + 1.25) / (70*speed/32)) minus crossing time at ice speed ((1.25 + w) / 6.56). Hard = speed x 1.25.

### Terrain: land is Terrain-page pieces

- Walking parts use the Terrain page's pieces (matchmaker-frontend terrainLogic.ts): **packed snow** (`_`) for the
  floor and **rocks** (`r`, the Rock shapes / Snow-capped boulder pieces) as the maze walls. No flat brick/grass tiles
  in Polar.
- `r` is new in the engine (game-dev): solid, blocks walking (push out like a wall), never kills, never on or next to
  ice (at least 1 tile of packed snow between any `r` and any ice tile, so a slide never meets a rock). Snowdrift
  `#` still borders everything and still kills; a land maze's inner walls are rocks, so a mis-click on foot bumps
  instead of killing (readable, not punishing).

### Mechanic order (one new thing per level after L1)

| Level | New | Teaches | Allowed |
|---|---|---|---|
| 1 Boot Camp | core: walk on packed snow, slide on ice, boots (B on the start pad), checkpoint, exit | ice never stops; boots let you steer; snow is safe | `_ . B C S E` |
| 2 Bootless | bootless aiming (first ice on the path comes before B) | line up on the snow, walk off aimed, slide straight | + bootless start |
| 3 Rock Garden (new, replaces Penguin Parade) | land maze: rock walls `r` on packed snow | plan a route on foot, shift+click queues, short dead ends | + `r` |
| 4 Seal Patrol | seals (patrol) | wait on the snow for the gap, then commit; checkpoint revive saves the team | + patrol |
| 5 The Big Thaw | fast ice `f` | it turns wider: steer early; combine everything | + `f` |

- Removed from Polar: mirror ice `m`, orca spinners, black ice, teleporters (Ice Shenanigans owns those). The Big Thaw
  no longer introduces two ices at once.
- The new thing's first appearance is alone: no seal within 6 path tiles of the first `r`, first bootless straight
  or first `f` tile; the first seal sits on width >= 3 ice with a ground tile within 4 path tiles before it.
- L1 is the warm-up (wipes free, as today): no enemies, no bootless ice.

### Shape and difficulty curve

1. Ground share along the path, every level: 40-60%. L3 at the top (50-60%), the others 40-55%.
2. Land stretches are real mazing, not padding: L3 land maze >= 3 junctions and 2-4 dead ends, each <= 6 tiles deep
   (a wrong turn is cheap and visible); L4-L5 each keep >= 1 rock-maze stretch with >= 1 junction.
3. Estimated time (normal): L1 40-80 s, L2 50-90 s, L3 70-120 s, L4 80-140 s, L5 90-160 s; rises level to level.
   Each level >= 2 screens (32 x 19.2 tiles), so the camera follows you (owner size rule for Polar: open question).
4. Ice corridors >= 3 tiles wide everywhere (turn circle 1.5 tiles); fast ice only on straights, every corner plain
   ice, fast stretches >= 4 wide where they end in a turn.
5. Launch tolerance (bootless straights): L2 >= 8 deg on every one, L3-L5 >= 5 deg. L2 has >= 3 bootless straights,
   the first one the easiest.
6. Seals: L4 3-5 seals, minimum margin >= 1.5 s; L5 4-7 seals, minimum >= 1.0 s; every seal on hard >= 0.4 s.
   Every L4 seal has ground within 4 path tiles before it (a place to stand and time it); L5 >= half do.
7. Checkpoints: L1-L3 >= 1, L4-L5 >= 2, spaced so no stretch between checkpoints (or start/exit) is > 60 s estimated.
   No seal's path within 2 tiles of a checkpoint tile.
8. The hardest stretch of each level is its second half; L5's last third holds fast ice + seals together (the
   combination is the finale).

### Choice viability

- Two ways through, both fine: a careful player walks every land stretch and slides only with boots; a bold player
  takes the bootless launch shortcut where one exists. L3-L5 each have >= 1 optional bootless shortcut that saves
  >= 15% of that stretch's estimated time at launch tolerance <= 6 deg (riskier, faster: earns the time bonus). No
  shortcut is required, none bypasses a checkpoint.
- Solo and team both work: every level is clearable by 1 player (no co-op-only switch).

### Hints (levels.py, each names only that level's new thing)

1. "Packed snow is solid ground: walk on it. Grab the BOOTS (B) to steer on ice, then reach the exit."
2. "No boots yet: on ice you slide straight. Line up on the snow and walk off aimed where you want to go."
3. "A maze on foot: rocks block the way. Shift+click queues your steps; dead ends are short."
4. "Seals patrol the ice. Wait on the snow for a gap. Reach a checkpoint and fallen teammates come back."
5. "Blue streaks are FAST ice: you turn wider. Steer early."

### Feedback

- Death text names the cause: "slid into a snowdrift" on ice with boots, "slid into a snowdrift (no boots: aim from
  the snow)" on ice without boots (game-dev), "caught by a hungry seal" for seals.
- Level-clear toast with the score breakdown and par (above); "Checkpoint k/n" toast as in Shroom World.

### Done means (pytest `arcade-backend/arcade/tests/test_polar_levels.py`, plus the step's shot)

1. `test_no_penguin`: no `p` tile in any POLAR map; "penguin" appears nowhere in arcade-backend/arcade/games/*.py or
   arcade-frontend/src (case-insensitive); snapshot has no `pg` key.
2. `test_five_levels_names`: names are Boot Camp, Bootless, Rock Garden, Seal Patrol, The Big Thaw; one S, one E each.
3. `test_ground_share`: per level 40-60% (L3 50-60%, others 40-55%) along the BFS path.
4. `test_one_new_mechanic`: features per level (bootless start, `r`, patrol, `f`) match the table; each level adds
   <= 1 feature over all earlier levels; no `m`, `u`, `T`, spin anywhere.
5. `test_rocks`: `r` only on land, >= 1 tile from any ice; no `b g j` tiles.
6. `test_land_maze`: L3 >= 3 junctions, 2-4 dead ends <= 6 tiles; L4-L5 a rock stretch with >= 1 junction.
7. `test_time_and_size`: estimated time inside the per-level band and rising; >= 2 screens each.
8. `test_ice_width`: ice corridors >= 3 wide; `f` only on straights, corners plain ice.
9. `test_launch_tolerance`: L2 >= 8 deg (>= 3 straights), L3-L5 >= 5 deg; optional shortcuts (L3-L5) save >= 15%.
10. `test_seals`: counts and minimum margins per level (normal and hard); ground within 4 tiles before each L4 seal;
    first new thing alone (no seal within 6 path tiles); no seal within 2 tiles of a checkpoint.
11. `test_checkpoints`: counts per level; no stretch > 60 s between checkpoints/start/exit.
12. `test_hints`: each hint names its level's new thing and no later one (e.g. "seal" only from L4, "fast" only L5).
13. `test_score`: clearing gives +100 + time bonus (2/s under par, cap 100); +50 per continue left at the end.
14. If levels are generated: generation <= 200 ms each, once per session (S6).
15. Shot (verifier): one game-camera shot per game; Polar land reads as packed snow with rocks, ice as ice.

### Built (level-designer, 2026-12-11)

Levels painted in `arcade-backend/arcade/games/polarmaps.py` (built once at import, 110 ms for all 5), measured by
`polarmath.py` (the Words above; one function for tests and par), checked by `tests/test_polar_levels.py` (40 checks).

| Level | Path | Ground | Est. time | Par | Screens | Bootless straights (deg, w x L) | Seals: margin normal / hard |
|---|---|---|---|---|---|---|---|
| Boot Camp | 253 | 47.8% | 51.9 s | 78 s | 2.0 | none | none |
| Bootless | 244 | 44.3% | 54.0 s | 81 s | 2.8 | 15.5 (5x8), 9.8 (4x10), 8.7 (3x8) | none |
| Rock Garden | 297 | 52.9% | 79.4 s | 119 s | 4.6 | 5.8 (3x12), optional, saves 22% | none |
| Seal Patrol | 341 | 44.9% | 84.5 s | 127 s | 8.5 | 5.8 (3x12), optional, saves 16% | 5 seals, 1.62 / 1.22 s each |
| The Big Thaw | 393 | 49.4% | 109.6 s | 164 s | 10.9 | 5.4 (3x13), optional, saves 16% | 6 seals, min 1.09 / 0.79 s |

First appearances: boots L1 (row across the start pad), bootless L2, `r` L3 (two rock mazes: 5 junctions, 4 dead ends
<= 6 tiles; rock slalom to the exit), seals L4 (3-wide road with 4-deep ice bays; seal crosses, 8 tiles), `f` L5
(finale: fast straights with 3 seals in the last third, one seal per ice run, each launched from snow). Checkpoints are bands right across the way
("Checkpoint k/n"); L4-L5 have 2. Seals still use the polar-bear model on the 3D board (art follow-up).

### Review (game-designer, 2026-12-11): FAIL, fix=level-designer (one item: the L5 finale)

Checked by math on the built maps (polarmath.survey, own recount): items 1-9, 11-14 PASS (ground 44-53%, times
51.9/54.0/79.4/84.5/108.7 s rising and in band, launch tolerances 15.5/9.8/8.7 and 5.4-5.8 deg, shortcuts save
22/16/16%, rocks never touch ice, L3 5 junctions / 4 dead ends, checkpoint stretches <= 43.9 s, one new thing per
level). Item 15 is the verifier's shot. The flagged edges are fine: L2 54.0 s vs L1 51.9 s still rises (L2's
difficulty is the aiming); L4 seal margin 1.62 s >= 1.5; Ice L1-L2 losing the troll is welcome (owner called the L1
troll impossible; trolls now start at Frostbite Run, the fair-troll test still guards them).

**FAIL, item 10 (spirit): the Big Thaw finale chains three seals on one ice run.** Seals at (76,50), (68,50) and
(80,58) sit on a single uninterrupted slide from the snow at (92,48) to (87,58): no ground between them, so you can't
wait for each gap. Seal phases are random per session (`escape.py` `ph=rng.random()`), and seal 3 has a different
speed, so the three windows only line up by chance. Per seal the margin is 1.09-1.16 s, but together (same blocking
rule as the margin, launch from (92,48)): median 1.9% of launch moments pass all three (1.3% on hard); in ~50% of
sessions no launch in 30 s passes cleanly. One seal alone passes 40% of moments; two in a row already leave 22% of
sessions with no clean launch. That's a lottery, not timing, and the failure isn't readable.

Fix (level-designer, polarmaps.py `big_thaw` + test):
1. **New rule, all levels: at most one seal per ice run** (a run = path stretch between two ground tiles), and that
   seal has ground within 4 path tiles before it. L5's "only half need ground" is replaced by this rule.
2. Keep the finale's idea (fast ice + seals in the last third): e.g. a 3x3 packed-snow pad between the two seals on
   the row-50 straight and another before the row-58 seal, so each fast straight is launched from snow with one seal on it.
3. `test_seals`: assert the rule (count seal crossings per ice run <= 1); keep L5 4-7 seals, margin >= 1.0 / 0.4 hard.

### Fix (level-designer, 2026-12-11): one seal per ice run

`big_thaw` finale rebuilt: seal A (87,50) is launched from the snow connector (cols 91-93, extended to row 51); a 3x3
packed-snow pad at cols 71-73 row 50 comes before seal B (68,50); a pad at cols 73-75 row 58 before seal C (78,58).
Fast ice stays on the straights (74-80 and 61-66 on row 50, 63-72 and 80-85 on row 58; first `f` 7 tiles after seal
A). Every seal in every level now has ground 1-2 path tiles before it and sits alone on its ice run; `test_seals`
asserts both for all levels (replaces L5's "half need ground"). L5 still has 6 seals, margins unchanged (min 1.09 s
normal / 0.79 s hard); ground 49.4%, est. time 109.6 s (par 164 s).

### Review round 2 (game-designer, 2026-12-11): PASS

Item 10 re-checked on 4ca432f (path recount plus the same launch-window estimate). The Big Thaw finale seals sit at
(87,50), (68,50) and (78,58), each alone on its ice run. On every level, every run has at most 1 seal, with snow 3-4
path tiles before it. Launch from that snow: each finale seal passes about 32% of launch moments (29% on hard), and
every session has clean launches (worst phase 27%), down from 1.9% for the chained version. Margins are unchanged
(L4 1.62/1.22 s, L5 min 1.09/0.79 s). Ground is 49.4% and the time 109.6 s, both in band and still rising. All 15
items pass; item 15 (the screenshot) is the verifier's.

### Verifier, step 11 local (2026-12-11): FAIL (clear toast never seen; frame budget)

Build 4ca432f. Local harness (arcade-backend natively under daphne + fake matchmaker, vite dev, /art proxied to the live
matchmaker), Chrome headless (--mute-audio), Apple M2, ANGLE Metal, 1280x720. Tests: arcade-backend 362 passed + the
known flaky `test_tick_at_max_units_is_fast` (26 ms, passes alone); arcade-frontend 259 passed.

Play: no penguins (code and screen); Rock Garden is a walking maze of snow-capped boulders on packed snow, cleared by a
scripted walker in 66-73 s; bootless death reads "slid into a snowdrift (no boots: aim from the snow)"; Ice Shenanigans
Bunny Slope is ice apart from the start pad. Level clear sends "Level clear +100, time +92 (par 119s) · 72.7s" and the
score adds up, but **nobody sees it**: building the next board blocks the main thread 3.4 s (long task right after the
toast, unthrottled), and the 3.3 s toast timer removes it before the next frame paints.

Performance (~10 s at 4x CPU throttle, walking the route from the start; same counters as escape-games.md):

| Build / scene | FPS (rAF avg / badge) | Draw calls/frame | Triangles/frame |
|---|---|---|---|
| 4ca432f L5 The Big Thaw, 2 runs | 21.8 / 19-25; 29.9 / 21-41 | 1700-1730 | 4.3M |
| 4ca432f L3 Rock Garden | 24.5 / 21-27 | 2290 | 1.6M |
| ae6df27^ (before) L5 The Big Thaw, start view | 60.0 / 60 | 384 | 0.57M |
| 4ca432f Ice L6 The Long Freeze (not changed by step 11) | 12.1 / 9-15 | 2020 | 17.9M |
| ae6df27^ Ice L6 The Long Freeze | 18.9 / 15-23 | 1340 | 17.9M |

Below the 30 FPS budget (tech "Frame budget"): the bigger Polar maps (rocks, trees, ~11 screens) cost ~4.5x the draw
calls. Ice Shenanigans was already over budget before this step.

### Fix (game-dev, 2026-12-11): toast held while loading; scenery batched

**Toast.** Toasts now age in visible frame time (`arcade-frontend/src/toastClock.ts`). Each frame ages them by at most
100 ms, and not at all while the game shows its loading screen (`GameClient.busy()`, set by escape.ts). A 3.4 s
board build can no longer use up a 3.3 s toast. The build itself is also much shorter (below). Checked on the harness:
cleared Rock Garden with the scripted walker. "Level clear +100, time +100 (par 119s) · 59.4s" stayed on screen 3.7 s
after the next board drew; the longest task at the clear was 0.33-0.37 s, down from 3.4 s.

**Frame budget.** All of this is in the shared art (matchmaker-frontend/src/pages, copied to arcade-frontend/src/art):
- **Batching** (`sceneryBatch.ts`): static scenery is merged into one mesh per 12-tile chunk and material, so frustum
  culling still skips chunks out of view. This covers boulders, pines, logs, snowmen, rocks and puddles.
- **Boulders** are 8 shared low-poly shapes (icosahedron detail 3), down from a fresh shape per boulder. Their snow
  caps cast no shadow.
- **Props:** a big map builds each prop kind in 6 shapes and places copies of them.
- **Terrain layers** are cut into chunks along the same grid, so the normals still meet without seams. A layer's chunk
  is only built where that layer's mask is non-zero.
- **Faster sampling:** `heightSampler` gives heightAt's heights from a precomputed walk grid, and surfaceMask blurs
  with running sums.

In arcade-frontend/src/games:
- The shadow camera box fits the view (`iceBoardShadow.ts`).
- Animals, snowballs and horde characters out of view are not drawn.

**Measurements.** Same harness as the verifier, 4x CPU throttle, ~10 s walking from the start, heroes loading
(/art proxy). Board build time is unthrottled.

| Scene | Before (HEAD 4bb0173): fps / calls / tris | After: fps / calls / tris | Board build before -> after |
|---|---|---|---|
| Polar L5 The Big Thaw | 39.6 / 1472 / 4.21M | 59.9 / 244 / 1.27M | 3.8 s -> 0.35 s |
| Polar L3 Rock Garden | 44.8 / 2266 / 1.63M | 60.0 / 217 / 1.01M | -> 0.19 s |
| Ice L6 The Long Freeze | 16.2 / 2023 / 17.86M | 60.0 / 363 / 2.61M | 6.7 s -> 1.28 s |

Before-change fps on this machine/load was higher than the verifier's run (21.8 on L5), so compare within a row.
Targets met: >= 30 fps and <= 400 draw calls everywhere, ~1M triangles on Polar. Ice L6 stays at 2.6M triangles: about
1M is the rippled terrain grid (7 cells per tile on a big map), the rest is fur-shell monsters (~0.4M per wolf
pack in view). With 8-tile chunks it drops to 2.3M but costs 537 draw calls, so the chunk size stays 12. Looks
unchanged in the L3/L5/Ice L6 shots.

Tests (vitest):
- `toastClock.test.ts`: a toast survives a 3.4 s frame and the loading hold.
- `iceBoardPerf.test.ts`:
  - draw calls per chunk and piece type are bounded, and triangles per boulder too
  - build time stays under a bound with slack, on a 150x80 map
  - merges are correct and grid chunks have no seams
  - heightSampler equals heightAt
- matchmaker `sceneryBatch.test.ts` and the `heightSampler` test in terrainLogic.test.ts cover the shared originals.

### Verifier, step 11 local round 2 (2026-12-11): PASS

Build 352b036 (fixes cb168f9, a456158, ff7362a, plus a6bc22d for the tsc break below). Same harness as round 1, run
natively (Docker hung): arcade-backend under daphne + fake matchmaker, vite dev with /art proxied to the live matchmaker,
Chrome headless --mute-audio, M2, 1280x720.

- Tests: arcade-backend 370 passed, 1 failed = the known `test_no_penguin` hit on escapeRace.test.ts ("no penguins" in
  a test name); arcade-frontend vitest 289 passed, tsc clean; matchmaker sceneryBatch + terrainLogic 23 passed, tsc
  clean; test_shared_art.sh all ok. At ff7362a both frontends failed `tsc -b` (TS6133 unused `dy` in terrainLogic.ts
  blur, from cb168f9): fixed by a6bc22d before this record.
- Toast: Rock Garden cleared by the scripted walker; "Level clear +100, time +100 (par 119s) · 59.9s" visible over the
  Seal Patrol board for 3.7 s (sampled every 0.5 s); longest task at the clear 0.36 s.
- Look: unchanged from round 1. Rock Garden reads as packed snow with snow-capped boulder walls; ice reads as ice.

| Scene (4x CPU throttle, ~10 s walking, 2 runs) | FPS (rAF avg / badge) | Draw calls/frame | Triangles/frame |
|---|---|---|---|
| Polar L3 Rock Garden | 60.0, 59.9 / 59-60 | 217 | 1.01M |
| Polar L5 The Big Thaw | 60.0, 60.0 / 60 | 244 | 1.27M |
| Ice L6 The Long Freeze | 60.0, 58.8 / 57-60 | 363 | 2.61M |

All >= 30 fps, <= 400 draw calls, Ice under the 3M-triangle limit (D6).
