# Ice Shenanigans

Co-op sliding maze (genre: "Area of Ice Escape"). Preset of the [escape engine](escape-games.md); 6 original levels:
Bunny Slope, Zig and Zag, Roundabout, Yeti Gauntlet, Mirror Mirror, Final Freeze.

## What makes it fun

- **You can't stop.** Steering a slider that only turns is easy to learn and hard to master; threading a gap at
  speed feels great.
- **Heroic revives.** Slide over a fallen teammate to bring them back. One survivor weaving through yetis to revive
  the whole squad is the moment everyone remembers.
- **Mirror ice chaos.** Purple ice reverses steering; watching the whole team steer into the snow together is
  hilarious.
- **One more try.** Levels are short (30-90 s), continues are shared and checkpoints cut the pain, so failure is funny
  instead of punishing.

## Rules

Revive by touch (slide over the ✖). Touching a snow bank kills at once: any contact of the body (radius 9 u) with a
snow tile, on every surface and difficulty, walking or sliding, swept along each tick's move (no depth, no time grace,
no push back; owner 1189e772, plan 2026-12-17 D10, step 8). The body lies where it touched. A bank death after mirror
ice (with skates) says so. Easy: ice speed x 0.85 on every ice surface and the boost, same turn rate (one map serves
every difficulty). New things are explained in the bottom-panel log: the level name and hint at level start, one teach
line the first time you touch mirror, fast or black ice, a portal, a milestone, skates, and ice (boost).
Goblin packs turn as a group: the file ping-pongs over its path shortened by its own length, all stop and face
back at each end, and the last goblin leads the way back (a path shorter than the file + 2 tiles gets fewer goblins). Enemies: grumpy yetis (patrols), snowball spinners.

## Audit: almost all ice (plan step 11, game-designer 2026-12-10)

Owner, 2026-12-08: "polar pickup is about half land-based mazing and ice shenanigans is almost entirely ice with a few
breaks." Target: ground share along the BFS shortest path S -> E (teleports as edges; ground = `_ S E K M T b g j`)
<= 15%, with at least 2 walking breaks a level (so "a few breaks" stays true). Same measure as Polar Pickup.

Measured 2026-12-10 on the current ICE levels (icegen seeds in levels.py):

| Level | Path tiles | Ground share | Verdict |
|---|---|---|---|
| Bunny Slope | 823 | 27% | FAIL |
| Zig and Zag | 819 | 15% | PASS (at the limit) |
| Frostbite Run | 745 | 16% | FAIL |
| Glacier Maze | 711 | 30% | FAIL |
| Teleport Tundra | 773 | 21% | FAIL |
| The Long Freeze | 687 | 20% | FAIL |

Cause: `icegen._pick_surfaces` gives walking paths (`b g j`) weight 15 of ~76 (about 1 segment in 5), plus milestone,
teleporter and start pads. Fix (level-designer, icegen.py): cut walking weights (about 2 each), at most one walking
segment per section, each <= 4 cells; re-check the time/turns/screens limits still pass. Test in
`arcade-backend/arcade/tests/test_icegen.py`: every ICE level ground share <= 15% and >= 2 walking breaks.

Fixed 2026-12-11 (level-designer): walking weights 5 -> 2 each, at most one walking segment per section (<= 4 cells),
and `icegen.generate` only accepts a level with <= 15% ground, >= 2 breaks and some walking path. Now: Bunny Slope 5.8%
(6 breaks), Zig and Zag 6.5% (6), Frostbite Run 5.6% (6), Glacier Maze 8.2% (7), Teleport Tundra 6.1% (4), The Long
Freeze 6.8% (7). Bunny Slope and Zig and Zag no longer roll a troll.

Load time, 2026-12-11 (tech S6a, CTO review FAIL: Frostbite Run took 284 ms to generate, limit 200 ms): the ground
check rejects most attempts, so `levels.ICE_LEVELS` now records the attempt each seed is accepted on (`first`: 17, 6,
35, 3, 0, 12) and `generate(..., first=k)` starts there. Maps are byte-identical (hash pinned in test_icegen.py) and
each level takes one attempt (~10-25 ms). `tries` defaults to 25 (was 400). A new seed: search with a large `tries`,
then record its `first`.

Follow-up (not step 11, for the next Ice pass): the L2 hint introduces mirror ice, fast ice and portals at once, and
walking paths are first named in L5's hint although they appear from L1. One new thing per level applies here too.

## Plan 2026-12-11: owner feedback (easier level 1, purple ice, stacked monsters)

Owner, 2026-12-11 (verbatim): "level 1 needs to be significantly easier.. wider lanes, fewer obstacles, NO SPECIAL
ICE!!! monsters should patrol slower on a much bigger range so its easier to get the timing right. the purple ice
throws people into the bank but doesn't kil the,. there is no reason for 3 monsters to be pacing on top of each other"

Goal: Bunny Slope (L1) becomes a gentle first map: wide lanes, plain ice only, few slow monsters with long, readable
patrols. Banks always kill when you visibly go into them, and no monsters walk through each other on any level.

Findings from the code (planner, 2026-12-11):
- **Purple ice = mirror ice `m`.** Mirrored steering sends people toward the bank (a click-to-steer target makes you
  turn away from it). Death in the snow is time-based only (`escape._deaths`: centre over `#` for more than 0.1 s, 0.15 s
  on easy). At 210 u/s that lets a body dip ~21 units (2/3 of the 1-tile bank) into the drift, which rises from the
  path edge (`terrainLogic.heightAt`), and slide back out alive. Wobbling along the edge on mirror ice does exactly that.
  Decision (no question asked; owner may override): what you see is what kills. Die once the centre is more than a
  few units into the snow (`bank_depth`, Ice preset), keeping the 0.1 s grace only for grazes shallower than that.
- **"3 monsters pacing on top of each other" = the goblin pack** (`icegen._monsters`, type `pack`, n=3, gap 0.9 tiles on
  a ping-pong path, `escape._enemy_pos`): at each end the leader turns and walks back through its own followers.
- Level 1 today: corridor 3 tiles (`icegen.CS = 4`), fast/mirror/black ice by weight, 1 ripple, wolves patrol across the
  corridor (2 tiles, speed ~0.85-1.15), goblin packs and centaurs possible; skates `K` on its start pad.
- Owner limits that stay: 3-5 min, 30-100 turns, >= 20 screens, <= 15% ground with >= 2 walking breaks.

Steps:
1. **game-designer (brief)**, no deploy. Numbers for L1 in this section: lane width (proposal 5 tiles, bank 1-2),
   monster cap per level and kinds (proposal: wolves only, about half today's count), patrol speed and range
   (proposal: speed <= 0.6, range = full lane width or a long run along it) with the safe-window math per patrol
   (time the line is clear >= 2x the time to cross it); `bank_depth` value; pack spacing rule. L2-L6 unchanged except
   for the pack fix. Ripples and teleporters on L1: ripples off (they hide the ice), teleporters stay (route structure).
2. **game-dev, arcade-backend**: bank kill by depth. `Preset.bank_depth` (Ice only; Polar/Shroom unchanged), checked
   in `_deaths` from the centre's distance into the nearest `#` tile. Tests (new `tests/test_escape_bank.py`): sliding
   straight into a bank kills at plain, fast and boosted speed on normal and easy; a shallow graze (< bank_depth) does
   not; nobody crosses a 1-tile bank alive; Polar's grace behaviour unchanged. Deploy `scripts/deploy.sh arcade-backend`.
   CTO (docs/tech/ice-shenanigans.md I1-I3): sweep the tick's movement segment in sub-steps of <= 8 u (max 624 u/s =
   20.8 u a tick could tunnel past the depth); depth = distance to the nearest non-`#` tile in the 3x3 neighbourhood,
   never a full-map scan. Tests: 624 u/s at 0/45/90 deg into a 1-tile bank dies; a convex-corner graze survives; perf:
   8 players hugging a bank for 300 ticks, mean tick < 1.5 ms on the Mac.
3. **game-dev, arcade-backend (+arcade-frontend only if the goblin drawing assumes the old file)**: packs never overlap.
   The file walks a loop (out on one side lane, back on the other) or turns as a group, per the brief. Test: for every
   level of every escape game, sample positions over one full patrol cycle (formula, `_along`; no game loop): any two
   monster bodies stay >= 1.5 * ENEMY_R apart. Deploy arcade-backend (and arcade-frontend if touched).
   CTO (I4-I6): positions stay a pure formula of `self.t` (no per-tick state, no pairwise avoidance); the spacing test
   samples every <= 4 u of travel, excludes guards (trolls lunge by design; say so in a comment) and runs < 2 s;
   frontend changes reuse existing objects: no per-frame allocation, no extra draw calls.
4. **level-designer, arcade-backend**: icegen per-level knobs (lane width, `special=False` -> only `.` ice and no
   ripples, monster cap/kinds, patrol speed/range); L1 uses them; skates `K` move from L1 to L2's start pad; L1 hint
   names only what L1 has. Search a new L1 seed/`first`, re-pin the map hash. Tests in `test_icegen.py`: L1 has no
   `f m u` tiles and no ripples, every lane >= the brief's width, monsters within cap/speed/range, the safe-window
   formula holds, owner limits still pass, L1 generates in one attempt under 200 ms. Deploy arcade-backend.
   CTO (I7-I8): test that L1's grid size and wall/bank tile count are <= the max of L2-L6; the seed search runs
   offline only (never at import); the shipped L1 is one pinned attempt < 200 ms and all Ice levels build < 1 s at
   import.
5. **game-designer (review)** of step 4 against the brief (map stats + safe windows); fixes loop back to step 4.

Done means (verifier, live at arcade on loki-console.com, Ice Shenanigans): L1 Bunny Slope shows only plain ice
(no purple, blue-streak or black ice, no ripples), lanes visibly wider than L2, few wolves pacing slowly across long
spans, no skates on L1 (they are on L2's pad); on L2, sliding into a bank on mirror ice kills you (body in the drift =
death toast); on any level no group of goblins walks through each other at the ends of their path.

### Brief: step 1 (game-designer, 2026-12-11)

Plan review: OK. Notes folded in here: the plan's "clear >= 2x crossing time" test also passes today's wolves
(0.59 s clear vs 0.19 s), so it can't show "easier"; this brief uses an absolute launch window instead. Steered grazes
already die at ~2-6 u of depth (turn radius 24 u, 0.1/0.15 s grace), so `bank_depth` must be small to match what the
owner sees. Feasibility (map generation only, 300 attempts each, no game sim): 5-tile lanes fit the owner limits and
I7 with `gw=24, gh=16, sections=4-5`: 7-14% of attempts pass (time >= 180 s is what fails most), so search offline.

**Mechanic order.** L1 Bunny Slope: steering on plain ice, wolves (timing: wait, then go), portals, walking breaks,
milestones. L2 Zig and Zag: skates `K` on its pad + mirror and fast ice. L3-L6 unchanged. Watch: L2 is now a big step
up from L1 (3-tile lanes, 12 monsters, two special ices at once); next Ice pass: L2 teaches mirror only, fast ice on L3.

**L1 layout.** Lanes 5 tiles wide, bank 1 tile between neighbouring lanes (`CS = 6`, `_centre` = the middle tile).
A full waiting loop (48 u across) fits 3x across a lane. Only `.` ice: no `f m u`, no ripples, no `K`. Walking breaks,
milestones and portals stay (owner limits). Fewer obstacles: 30-45 turns (today 50), time 180-220 s.

**L1 monsters.** Arctic wolves (`patrol`) only: 3-5 (today 10: 6 wolves, 2 goblin packs, 2 centaurs); no trolls on the
walking breaks. Each wolf paces across the lane at the middle cell of a straight >= 4 cells long, path between the two
outer lane tile centres (4 tiles = 128 u, today 64 u). Speed field 0.5-0.6 (35-42 u/s, a fifth of plain ice; today
0.93-1.15). At least 12 tiles (2 cells) of straight before each wolf's line, >= 10 route cells between wolves, none in
the first 8 route cells (learn to steer first).

**Safe window** per wolf, at its worst lateral line (mid-lane, two equal gaps per cycle), box approximation:
`W = (L - 2(R + ENEMY_R)) / v + TURN_PAUSE - 2(R + ENEMY_R) / 210`, `v = 70 * speed * enemy_mult`, L in units.
Target W >= 1.5 s on hard (two 0.72 s waiting loops, so circling once always lands in a window).

| Wolf | v (u/s) | W normal | W hard | W easy |
|---|---|---|---|---|
| Today L1 (64 u, 1.15) | 80.5 | 0.36 s | 0.30 s | 0.49 s |
| New L1 (128 u, 0.6) | 42.0 | 2.15 s | 1.74 s | 3.05 s |
| New L1 (128 u, 0.5) | 35.0 | 2.57 s | 2.08 s | 3.65 s |

**Bank depth** (superseded 2026-12-17 by D10: touch kills, see Rules) (Ice only): `bank_depth = 4` u on normal/hard, `6` u on easy (centre that deep in the snow = dead at
once; ~72% of the body past the edge). Shallower dips keep today's time grace (0.1 / 0.15 s). Max depth inside a 1-tile
bank is 16 u, so 4 u leaves 12 u of margin against tunnelling (with the CTO's I1 sweep). Death text on `m`: "steered into
the bank on mirror ice (purple flips your steering)", so the failure is readable.

**Pack spacing** (all levels): the file turns as a group. The rear goblin ping-pongs over the path shortened by the
file length `(n-1) * gap * T`; members stay `gap * T` apart along the path; at each end all stop `TURN_PAUSE`, face
back, and the last goblin leads the way back. `gap` stays 0.9 tiles (28.8 u >= 2 * ENEMY_R = 22: bodies never touch).
Same lane, same sweep as today, so L2-L6 difficulty is unchanged. A path shorter than the file + 2 tiles gets fewer goblins.

**Feedback.** L1 hint names only L1: "On ice you never stop: click (or WASD) to choose where you face. Wolves pace
across the lane: circle to wait, then slide behind them. Violet portals carry you on." L2 hint adds skates on its pad.

**Done means** (level-designer measures, game-designer re-checks with these numbers):
1. L1 map: 0 tiles of `f m u K`, 0 ripples; every route cell carved 5x5 (lane 5 tiles), banks 1 tile.
2. L1 enemies: only `patrol`, count 3-5, speed field 0.5-0.6, path 4 tiles across the lane, mid cell of a straight >= 4
   cells, >= 12 tiles of straight before it, >= 10 route cells apart, none in the first 8.
3. Every L1 wolf: W >= 1.5 s at enemy_mult 1.25 (formula above, asserted in `test_icegen.py`).
4. L1 owner limits: time 180-220 s, turns 30-45, screens >= 20, ground <= 15%, >= 2 breaks; one pinned attempt < 200 ms.
5. I7: L1 w x h <= 14065 and bank/wall tiles <= 11626 (the max of L2-L6 today).
6. Skates `K` on L2's start pad; L1/L2 hints as above.
7. All levels, all escape games: goblins of one pack >= 22 u apart at every sample; any two monster bodies >= 16.5 u
   (guards excluded); L2-L6 maps byte-identical apart from the pack motion.
8. `bank_depth` 4 u (6 u easy) on Ice; Polar and Shroom unchanged.

### Step 4 result (level-designer, 2026-12-11)

`icegen` takes per-level knobs (`DEFAULT`, `GENTLE`); `levels.ICE_LEVELS` rows carry them. L1 Bunny Slope = `GENTLE`
(`cs=6`, plain ice + walking paths only, no ripples/skates, `gw=24 gh=16 sections=5 cells 150-229`), seed 7, pinned
`first=4` (offline: `python -m arcade.games.icegen <seed>`). L2-L6 byte-identical (own hash pin in `test_icegen.py`).
- L1 map: 0 `f m u K`, 0 ripples, every open tile in an open 5x5 square; time 186.7 s, 33 turns, 21.3 screens,
  ground 11.8% with 8 breaks, 4 portals, 2 milestones. Size 135x97 = 13095 tiles (max L2-L6 14065), banks 8410 (max 11626).
- Wolves (5, only `patrol`): route cells 9, 33, 77, 115, 144; each mid cell of a plain-ice straight >= 4 cells, path
  4 tiles wall to wall. Speed / W easy, normal, hard (s): 0.56 / 3.27 2.30 1.86; 0.53 / 3.45 2.43 1.96;
  0.57 / 3.21 2.27 1.82; 0.55 / 3.32 2.35 1.89; 0.51 / 3.58 2.52 2.03. All >= 1.5 s on hard (old L1: 0.30 s).
- Skates `K` on L2's pad (L2-L6 all keep theirs); L1/L2 hints per the brief.

### Step 5 review (game-designer, 2026-12-11): PASS

Re-computed from `icegen.generate(7, ..., first=4, GENTLE)` (5 ms, one attempt), no sim. 1 PASS: 0 `f m u K`, 0 ripples,
every open tile in an open 5x5, cs=6 (1-tile banks). 2 PASS: 5 patrol wolves, speed 0.51-0.57, paths 128 u bank to
bank, route cells 9/33/77/115/144 (gaps >= 24, first > 8). 3 PASS: W hard 1.82-2.03 s (normal 2.27-2.52, easy
3.21-3.58). 4 PASS: 186.7 s, 33 turns, 21.3 screens, ground 11.8%, 8 breaks. 5 PASS: 13095 <= 14065 tiles, 8410 <= 11626
banks. 6 PASS: `K` on L2-L6 pads, hints as briefed. 7 PASS: L2-L6 maps JSON-identical to the pre-step-4 generator;
pack test in place (7 Shroom mutant meetings are Shroom's own follow-up). 8 PASS: `bank_depth=4.0`, x1.5 on easy.
Next Ice pass (carried): L1 -> L2 is now a big step (3-tile lanes, 12 monsters, skates + mirror + fast at once).

## Brief: tps feedback 2026-12-17 (plan docs/feedback-2026-12-17.md step 10, game-designer)

tps (446dbf94): "when you introduce something new, it should be easy at first (eg. big lake to skate in with
infrequent obstacles) and then over time it calls for more precision. reverse ice this thin where you can't really
turn around is like final level hard". 1189e772: a snow bank kills on contact, with no exceptions.

**Level count: 6 -> 9.**
- Today L2 brings skates, mirror and fast ice at once. Black ice, goblin packs, centaurs, trolls and ripples arrive
  unannounced in L2-L6.
- That is 7 new things after L1, so each gets its own level. L1 keeps the core set (steering, wolves, portals,
  walking paths, milestones, boost), which is fine for a first level.
- The owner limit stays at 3-5 min a level, so the campaign grows from about 25 to about 36 min. Continues and
  milestones keep failure cheap.
- Skates are not a separate thing: they are how you steer special ice, so they arrive with mirror ice.

**Margin math.**
- Turn diameter D = 2v / TURN: 48 u on plain and mirror ice (210 u/s), 79 u on fast ice (346.5 u/s). R = 9.
- U-turn margin m = lane width - (D + 2R).
- 5-tile lane (160 u): plain/mirror 94, fast 63.
- 4-tile lane (128 u): plain/mirror 62, fast 31.
- 3-tile lane (96 u): plain/mirror 30, fast -1 (no U-turn).
- Mirror ice also costs a wrong-way correction. At 210 u/s, 0.3 s of steering the wrong way puts the body about 30 u
  sideways. So mirror lanes need m >= 60 (4+ tiles) everywhere except the last level.

**Lake.** The first appearance of a new surface is a lake:
- an open area of that surface at least 9 x 12 tiles (288 x 384 u, m >= 220);
- 0 monsters in it, and at least 2 route cells of plain ice before it;
- in section 1, 8 or more route cells after the start.
Black ice can't be steered, so its "lake" is instead one straight of 4 cells or more in a 5-tile lane, entered from
2+ cells of plain ice lined up with it, with the exit straight ahead.

**Easy mode.**
- Banks now kill on contact on every difficulty (D10), so easy loses its bank depth and grace.
- Easy gets **ice speed x 0.85** on every ice surface and boost. D shrinks to 41 u (fast 67), so every margin above
  gains 7-12 u, and you get 18% more time to react.
- Enemies stay x 0.7 and continues stay 5.
- One map serves every difficulty, so this is a speed change (game-dev, escape.py, in step 8 with D10), not a width
  change. That replaces the plan's "easy widths".

**Mechanic order and curve.**
- Lane = the level's ordinary lane width in tiles.
- Mirror lane = the narrowest mirror stretch allowed.
- `hard` = the generator's difficulty field.
- W = the safe window by the 2026-12-11 box formula on hard mode, for the first two of each new monster kind / for
  all monsters.

| L | Name | New (taught by its lake / first meeting) | Lane | Mirror lane | Monsters (cap; kinds) | W hard first two / all | hard |
|---|---|---|---|---|---|---|---|
| 1 | Bunny Slope | steering, wolves, portals, walking paths, milestones, boost | 5 | - | 5; wolves | >= 1.5 / 1.5 | 0.0 |
| 2 | Mirror Lake | skates + mirror ice (purple, reversed) | 5 | 5 | 5; wolves | - / 1.5 | 0.05 |
| 3 | Zig and Zag | fast ice (blue) | 5 | 5 | 6; wolves | - / 1.5 | 0.1 |
| 4 | Frostbite Run | goblin packs | 4 | 4 | 8; + packs | 1.5 / 1.2 | 0.2 |
| 5 | Black Ice Bend | black ice (no steering) | 4 | 4 | 9 | - / 1.2 | 0.3 |
| 6 | Glacier Maze | centaurs | 4 | 4 | 10; + centaurs | 1.5 / 1.0 | 0.4 |
| 7 | Teleport Tundra | trolls on walking paths | 3 | 4 | 11; + trolls | 1.5 / 0.8 | 0.55 |
| 8 | Ripple Rink | ripples (ice rings, harder to read) | 3 | 4 | 12 | - / 0.8 | 0.7 |
| 9 | The Long Freeze | nothing: everything at once | 3 | 3 | today's L6 | - / 0.6 | 0.85 |

Surfaces by level:
- L2 has mirror only; fast ice starts on L3 and black ice on L5.
- Special ice share (f+m+u tiles on the route) climbs: L2 <= 25%, L3 <= 30%, then about +5% a level to today's weights
  on L9.
- Ripples appear from L8 only.
- Trolls only appear where walking paths are (they now arrive on L7; L1-L6 walking paths are troll-free).

Breathers:
- each new-thing level opens with its lake, which is easier than the end of the previous level;
- L5's new thing is a surface, not a monster, so the monster cap grows by 1 only.

Hints (and step 8's log "New:" line) name only the level's new thing. Proposals:
- L2: "New: grab the skates on the pad. Purple MIRROR ice flips your steering: try it on the lake."
- L3: "New: blue FAST ice. Same steering, much faster: turn early."
- L4: "New: goblin packs trot in single file. Wait for the whole file to pass."
- L5: "New: black ice can't be steered, even on skates. Line up before you reach it."
- L6: "New: centaurs gallop down long straights. Cross behind them."
- L7: "New: trolls guard the walking paths. They wind up, then lunge where you were."
- L8: "New: rippled ice. It steers the same, it just looks wild."
- L9: "Everything at once. Revive each other and don't give up."

First-touch log lines (D10) cover the surfaces, skates, portals, milestones and boost.

**Feedback.**
- Death lines name what killed you: "Touched the snow bank", "...on mirror ice (purple flips your steering)",
  "...on black ice (line up first)", or the monster.
- The game-over coach names the surface or monster that killed you most.

**Done means (step 17 checks the printed tables):**
6. `ICE_LEVELS` has 9 rows in the order above, and each row's hint names only its new thing. Every seed generates on
   its first try, and all levels build in <= 1.0 s at import.
7. Per level, printed:
   - the first route cell of each surface and monster kind, matching the "New" column (nothing appears before its
     level);
   - the lake (or black-ice straight) at the first appearance of m, f and u, with the sizes above;
   - min lane width (tiles) on plain, fast and mirror ice, with m per surface, matching the Lane and Mirror lane
     columns (mirror m >= 60 on L2-L8);
   - monster count <= cap, and W hard per monster meeting its column;
   - special-ice share and the owner limits (3-5 min, 30-100 turns, >= 20 screens, ground <= 15%, >= 2 breaks).
8. Easy: ice speed x 0.85 (test). Bank contact kills on every surface and difficulty (step 8 tests).

**Step 8 shipped (game-dev, 2026-12-17).** `escape.py`: `Preset.bank_touch` (Ice) kills on any body contact with a
snow tile (sweep in <= 8 u sub-steps, then 5 halvings for the contact point); `bank_depth`, the Ice time grace and
`depth()` are gone; Polar and Shroom World keep their time grace. `Preset.easy_ice = 0.85` (Ice): easy slides at x 0.85
with the full-speed turn rate, so D shrinks to 41 u (fast 67). Client: `iceTeach.ts` (level lines + first-touch teach
lines in the HUD log; the level toast is gone). Art (AD7, shared ice art): boulders and rock props keep snow only on
their flattest top (`ROCK_SNOW` 0.84-0.98) in darker grey granite, and the bank's foot is shaded cold blue, so a bank
reads as soft snow and rock as rock at the game camera. Review shots: `arcade-frontend/tools/ice-review`.

**Step 8 fix round 1 (art-director, 2026-12-17).** Rocks: mid-grey granite (`ROCK_COLOR`, `ROCK_FILL` lifts the shadow
side, ~45-50% value at the game camera, never below ~40%), stronger grain, snow only as one soft cap on the top of the
rock (`rockSnow`: height past `ROCK_SNOW` 0.91-0.97 and facing up; <= 35% from above, none down the sides). Bank lip
(`iceBankLip.ts`): on the exact collision edge, a 2.5 px bright line inside the snow and a 2 px cold shade on the path,
Ice only (Polar unchanged). Teach rows <= 46 characters; level hints are word-wrapped into rows of <= 46 (`wrapLog`).

### Generator knobs (plan step 15, game-dev, 2026-12-17)

`icegen.knobs(lane, **kw)` builds a level's knobs; `levels.ICE_LEVELS` has the 9 rows (placeholder seeds, each
accepted on its first try; step 16 picks the final knobs and seeds).
- `lanes`: lane width per surface (`.`, `f`, `m`, `u`); the cell grid is the widest + 1, narrower lanes get wider banks.
  L7/L8 use 3-tile lanes with 4-tile mirror lanes this way; L5 a 5-tile black-ice lane in 4-tile lanes.
- `surfaces`, `kinds`, `ripples`: what the level may have. `need` ({kind: n}): its new monster is met there.
- `lake`: the new surface's first appearance, in section 1 after `lake_at` (8) cells: 2 plain cells, then a block of
  cells carved as one open area >= 9 x 12 tiles with no monsters (m, f), or a 4-cell black-ice straight with plain
  ice straight ahead (u).
- `cap` (evenly spread subset), `ease` (first n of a kind slower), `special_max` (route share of f + m + u).
- `icegen.survey(level, lake)` measures all of this from the map; `test_ice_levels_brief.py` checks the brief's table
  and prints it (`-s`) for step 17. Bunny Slope is byte-identical. All 9 Ice + 5 Shroom levels build in ~0.2 s.

### Step 16 result (level-designer, 2026-12-17)

Seeds/first from a <= 1 min offline search per level (each found in < 3 s); `first` is each seed's first accepted
attempt, so every level builds on its first try (ICE_MAPS_SHA256 updated). Table:
`pytest -s arcade/tests/test_ice_levels_brief.py`. W = the brief's box formula on hard (wolves/goblins 70 u/s x speed +
TURN_PAUSE, centaurs 200 u/s + rest, troll = wind-up).

| L | seed/first | lanes . / m / f (m u) | monsters | share | lake | W hard first-two / all (brief) |
|---|---|---|---|---|---|---|
| 1 | 7/4 | 5 / - / - (94) | 5 wolf | 0.00 | - | - / 1.82 (1.5) |
| 2 | 1/3 | 5 / 5 / - (94) | 5 wolf | 0.15 | m 18x11, 0 monsters | - / 1.76 (1.5) |
| 3 | 1/0 | 5 / 5 / 5 (94, f 63) | 5 wolf | 0.21 | f 17x11, 0 monsters | - / 1.79 (1.5) |
| 4 | 15/30 | 4 / 4 / 4 (62, f 31) | 8 wolf+pack | 0.25 | - | pack 1.68 (1.5) / 1.20 (1.2) |
| 5 | 3/13 | 4 / 4 / 4, u 5 (62) | 9 wolf+pack | 0.29 | u 5 wide x 22 | - / 1.20 (1.2) |
| 6 | 4/13 | 4 / 4 / 4 (62) | 10 +centaur | 0.33 | - | centaur 2.44 (1.5) / 1.00 (1.0) |
| 7 | 1/13 | 3 / 4 / 3 (m 62) | 11 all 4 | 0.37 | - | troll 1.50 (1.5) / 0.60 (0.6) |
| 8 | 8/5 | 3 / 4 / 3 (m 62) | 12 all 4 | 0.42 | - | - / 0.60 (0.6) |
| 9 | 12/16 | 3 / 3 / 3 (m 30) | 17 all 4 | 0.43 | - | - / 0.60 (0.6) |

- L2/L3 use the `wolves` knob (Bunny Slope's whole-lane wolves, speed 0.5-0.6), so every monster's W hard is >= 1.5 s.
- Special share climbs L2 -> L9; from L7 on, every kind met so far is present.
- GAP, needs the generator (game-dev): from L4 on, rolled wolves pace only the middle 3 tiles (64 u) at speed ~1.0, so
  W hard at mid-lane is ~0.3 s. No knob reaches the "all" column. `ease` covers only one kind, and the speed field the
  column would need (0.24 on L4, 0.5 on L9) means crawling wolves. The fix: whole-lane wolf paths in 4/3-tile lanes,
  with the speed solved from the column's W (as shroomgen does for its hazards). Same for short goblin files.
  Trolls: the wind-up is 0.6 - 0.35 x hard (0.41 s on L7), against 1.5 for the first two. That needs a wind-up knob
  or a troll W the game-designer defines.

### W window fix (game-dev, 2026-12-17, after step 16)

Step 16's GAP rows came from the generator: rolled wolves paced only the middle 3 tiles at speed ~1.0 (W hard ~0.3 s),
and a troll's wind-up was fixed at 0.6 - 0.35 x hard. New icegen knobs, set on L4-L9 in levels.py:
- `w_hard=(first, all)` and `new`: wolves pace wall to wall (a 4-tile lane is 3 tiles centre to centre, a 3-tile
  lane 2). Every wolf's, goblin file's and centaur's speed is capped at the speed the box formula gives for the
  level's W (`icegen.window` solved for speed, `_fit_window`: a formula, no search; rounded down so W >= target;
  never faster than the roll). A troll's wind-up is raised to W. The first two of the level's `new` kind get the
  first column (L7 trolls: wind-up 1.5 s).
- Seeds/first unchanged (each still accepted on its first try); ICE_MAPS_SHA256 re-pinned (monster speeds changed).

| L | W hard first-two / all (brief) | wolf speed | goblin speed | troll wind-up |
|---|---|---|---|---|
| 4 | 1.68 / 1.20 (1.5 / 1.2) | 0.56 | 1.33-1.57 | - |
| 5 | - / 1.20 (1.2) | 0.56 | 0.94-1.33 | - |
| 6 | 2.44 / 1.00 (1.5 / 1.0) | 0.68 | 0.75 | - |
| 7 | 1.50 / 0.80 (1.5 / 0.8) | 0.37-0.86 | 1.55-1.68 | 1.5 first two, 0.8 |
| 8 | - / 0.80 (0.8) | 0.37 | 1.56-1.6 | 0.8 |
| 9 | - / 0.60 (0.6) | 0.50 | 0.64-1.96 | 0.6 |

Note for the game-designer: in 3-tile lanes a wolf's whole crossing is 64 u, so W 0.8 needs speed 0.37 (wolves look
slow on L7/L8). Lower W on 3-tile lanes, or 4-tile lanes, would let them move faster.

### Wolf speed decision (game-designer, step 17 re-check, 2026-12-17)

The W rows now meet the brief on every level (a41dfd97). In 3-tile lanes a wolf crosses only 64 u, so on hard
W = 24 / v + 0.06 (v = 87.5 x speed). A target of 0.8 forces speed 0.37, which is slower than L1's wolves on the
hardest levels.

**Decision:** the L7 and L8 "all" W target drops from 0.8 to **0.6** (the same as L9). That gives speed 0.51 in
3-tile lanes and matches L9's 0.50. L7's trolls keep their first-two W of 1.5.
- Late precision still rises through lane width, fast-ice share, ripples (L8+) and 3-tile mirror lanes (L9 only).
- The late levels don't need sluggish monsters to be fair.

Set in `ICE_LEVELS`: `w_hard` L7 = (1.5, 0.6), L8 = (None, 0.6). L1-L6 and L9 are unchanged.

Done-means 7 then reads:
- W hard "all" >= 0.6 on L7-L9;
- wolf speed in 3-tile lanes is 0.45-0.55.

**Step 17 fix (level-designer, 2026-12-17):** `w_hard` L7 = (1.5, 0.6) and L8 = (None, 0.6), per the wolf speed decision.
The Step 16 table above now shows the numbers after a41dfd97 and this fix: every row meets its W column, with no GAPs left.
Wolves in 3-tile lanes move at 0.50 on L7-L9. L7's two wolves in 4-tile mirror lanes move at 1.16-1.18, which still
gives W 0.6. The L7 troll's first-two W is 1.50. ICE_MAPS_SHA256 is re-pinned, and every seed still builds on its
first try.
