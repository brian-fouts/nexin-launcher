# Technical requirements: Castle Squabble

The perf baseline P1-P9 lives in docs/arcade/castle-squabble.md "Performance (cto, 2026-12-11)" and still holds.
This file adds the requirements for later plans. Numbers here override P1-P9 only where they say so.

## Feedback 2026-12-11: upgrades, grid, bigger area, forward only, harpies, arrows, centaurs (mode=plan, 2026-12-11)

Plan: docs/arcade/castle-squabble.md "Feedback 2026-12-11", steps 1-7.

### What I measured (read code at de773f5, one short run, live pod)

- Tick at 400 units + 120 buildings (test_castle_bigmap setup, units at full hp, retargets staggered): median
  **0.75 ms**, max 3.6 ms on an M2 (Python 3.11). A Pi 5 runs about 3-4x slower: ~3 ms. P9's 10 ms Pi budget has room
  today, but three new costs grow with buildings or radius (see U3).
- Snapshot size (`view(pid)`, compact JSON) at 120 buildings + 400 units: **12.1 KB** (buildings 4.8 KB = 40 B each,
  units 6.3 KB). At 312 buildings + `lvl` fields: ~20 KB x 10 Hz x 10 players = **~2 MB/s (16 Mbit/s)** home
  upload over WireGuard to the t4g.nano (baseline ~32 Mbit/s). Daphne sends it uncompressed. That is the biggest risk
  in this plan (U5).
- `_find_target` scans every building twice (tower `covering` + nearest structure) per retarget (~30 retargets a
  tick at 400 units): about 18k distance checks a tick at 312 buildings. `occupied()`, `price("tower")`, `income()`
  are linear in buildings. The bot `lattice` (LATTICE 15) at 12 x 13 would be 56 x 61 = 3416 spots, each with
  `occupied()` over 312 buildings: ~1M ops per bot decision.
- Client: bench canvas2d is 4.06 ms at 120 buildings (P2 limit 5 ms). The draw loop calls `drawImage` per building
  per frame (castle.ts ~375), so 312 buildings would pass the 5 ms line.
- arcade-backend pod: 26m CPU, 69 Mi live; requests 50m/128Mi, limit 384Mi memory, no CPU limit.

### Requirements (each numbered and checkable)

**U1. Server tick at the new maximum.** 400 units + **312 buildings** (156 a team, every slot, every kind incl.
level-3 spawners) + 40 Harpies at aggro 450 + shrieks active: median tick **≤ 10 ms on a Pi 5** (P9 stands; the plan's
"≤ 20 ms" in step 1 is the CI ceiling, not the target) and **≤ 3 ms median on the dev Mac**. Test:
`test_tick_at_max_units_is_fast` grows to 312 buildings + Harpies and asserts median of 20 ticks ≤ 20 ms (CI) and
prints the number; the game-dev records the Mac number and one Pi number (`kubectl exec` into arcade-backend) in "Built".

**U2. Slots are an index, not a scan.** Grid snap makes a building's slot `(team, col, row)` its identity: keep
`self.slots: dict[(team, col, row)] -> bid`, updated on build, sell and raze. `occupied()` is one dict lookup;
`build` snaps to the slot centre, then rejects an occupied slot. Bot `lattice` = the 156 slot centres (LATTICE = CELL),
`bot_spot` O(slots) at most. Per-player tower count and income are kept as running counters (or computed once a tick),
not summed per call (`price`, `income`, `view`'s board call `income()` per player per viewer today: O(P² x B) per
broadcast). Test: pytest that slots stay in sync through build / sell / raze / upgrade (dict size == buildings),
build at (x+20, y-30) lands on the slot centre, a second build in the same slot fails and costs nothing.

**U3. Target search stays local.** (a) Buildings: a per-team building index by slot column (or the GRID) so
`_find_target` only checks enemy buildings within its aggro (and towers within TOWER range + NOTICE); the full-scan
fallback for "nothing near" is the enemy castle, which needs no scan. (b) Forward-only (step 2): the "in front or
within own reach behind" filter is applied inside the existing `_near` loop, no second pass; RECALL_R's per-unit
`threats` list goes away with recall (drop `threats` from `_index` if nothing else uses it). (c) Harpy aggro 450:
`_near(…, 450)` walks 23 x 23 = 529 GRID cells. Instead keep a per-team list of live fliers in `_index` (fliers are a
small share) and let air-only units scan that list; cost per Harpy retarget ≤ number of enemy fliers. (d) Shriek: one
`_near` per shriek (cooldown ≥ 2 s), radius ≤ 200, slow stored as an expiry time on the unit (`slow_until`), no
per-tick list of effects. Test: pytest counting calls (monkeypatch `_near` / a counter) that a Harpy retarget with no
enemy fliers touches 0 ground units, and that `_find_target` checks ≤ 30 buildings at 312 on the map.

**U4. Forward-only clamp is O(1) per unit.** `x` never decreases (West) / increases (East) after the separation push:
one `max`/`min` against the unit's previous x at the end of the move. No history kept. Test is the plan's monotone-x
check (60 s seeded match); add the 312-building tick (U1) after step 2 too.

**U5. Snapshot size (new; the bandwidth risk).** Buildings change rarely: send the building list only when it
changed (build / sell / raze / upgrade / hp change), keyed by a `bv` version, and otherwise omit `b` (the client keeps
the last list). Building hp goes in only for damaged buildings, or as a separate small `bh` list of `[id, hp]`.
Unit rows add `lvl` only when > 1. Limits at the bench state (400 units, 312 buildings, 10 players): steady-state
snapshot **≤ 10 KB** per player, a snapshot with a building change ≤ 24 KB; total ≤ 1 MB/s for a 10-player match.
Test: pytest building the U1 state and asserting `len(json.dumps(view, separators=(",", ":")))` ≤ 10 240 when no
building changed since the viewer's last snapshot and that the client-side merge (vitest) rebuilds the same list.
(Built 2026-12-11, step 1b: unit rows were 15 KB at 400 units, so units also go as a flat int list; see the plan's "Built".)

**U6. Upgrade action security.** `act: "upgrade"` with `id`: (a) `id` parsed with `int(num(...))`, unknown id → no-op;
(b) building must be owned by the sender (`b["owner"] == pid`, not just same team), be a spawner, below the level cap,
and the game not ended; (c) price comes from the server table and the building's level only (never from the message);
gold checked and debited in the same call; `paid` grows by the price so sell refunds half of the total (plan test);
(d) no new fields trusted from the client (`lvl`, `kind` ignored); (e) it goes through the existing InputLimiter (30/s,
4 KB) like every act, so no new rate limit is needed; a spammed upgrade at cap or without gold is a cheap no-op
(no emit, no MATCHLOG line). (f) `view` exposes only `lvl` per building and unit; no owner ids beyond the existing
`mine` flag. Tests: pytest upgrade of another player's (same-team) building fails; at cap fails; without gold fails
and gold unchanged; a non-spawner fails; a float/str/negative id is a no-op; after the result is set it's a no-op.
`build` keeps its clamp of x/y to the map and now also snaps; a slot outside the zone is rejected (existing in_zone).

**U7. Client: 312 buildings on the 2D layer.** Buildings are static between building snapshots: draw them into a
cached layer canvas per team area (at the current zoom step) and re-draw it only when the building list, a level,
damage state or the zoom step changes; per frame it is ≤ 2 `drawImage` calls for all buildings. HP bars only for
damaged buildings (overlay). Limit at the bench scene (P1 bench raised to 312 buildings, all three levels present):
**canvas2d ≤ 5 ms** at 4x throttle, whole map; layer canvases count in `spriteMB`, still **≤ 48 MB total** (two
area layers at dpr 2 ≈ 900 x 975 x s² x 4 B each; cap the layer at the composite step, not dpr 3). Test: vitest pure
`layerNeedsRedraw(prev, next)` (same list → false; level/hp/zoom step change → true); headless bench.

**U8. Upgrade look within the sprite budget.** Building level trim is a small separate overlay (one image per level,
3 total, or a few 2D strokes), **not** a new composite per (kind, colour, level): composites stay ≤ 13 x 10. Unit rank
pips: an instance attribute in the VAT shader (or one pip sprite atlas drawn in the existing overlay pass), never a
per-unit DOM element or per-unit draw call: units group calls unchanged (≤ P5 limit), pip cost ≤ 0.3 ms at 400 units.
Test: headless bench `spritesLive` and `calls(units)` unchanged vs before step 7.

**U9. Arrows: one instanced draw, pooled.** All pierce projectiles (Archer, Centaur, Arrow Tower) are one
`InstancedMesh` (or one Points/line batch) with a fixed pool: **cap 512 live arrows**, oldest recycled past the cap,
**≤ 1 draw call** for all arrows, arrow mesh **≤ 24 triangles**, no `new` per shot (vector math into preallocated
arrays). Flight time = dist / 700 capped at 0.6 s; arcs computed analytically per frame (no physics). Removing the
pierce "line" fx is required (no double draw). Limits: arrows ms ≤ 0.5 ms at 4x throttle with 300 live; fx group still
≤ 10 calls (P2). Test: vitest pool (fire 1000 → live ≤ 512, no allocation after warm-up: pool array identity),
`arrowPos(t)` apex/flight; bench scene adds ~60 pierce shots/s (40 archers + 40 centaurs + towers) and reports calls.

**U10. Shriek fx and grid overlay.** Shriek ring: pooled (cap 32 live), drawn in the existing 2D overlay pass, ≤ 0.2
ms. Slot grid overlay: drawn only while a building is picked, from one cached path/canvas per zoom step (not 156
`strokeRect` per frame recomputed). Test: vitest the overlay cache key; manual: canvas2d with grid shown ≤ 5 ms.

**U11. Zoom-out (H 1050, W 5050).** The view shows 1.25x more world, so more of the 400 units are on screen at game
zoom: P2's whole-map limits (≤ 150 calls, units ms ≤ 4) already cover it; tris stay under the P2/P6 caps.
Ground: paving/grass stay patterns (no full-map bitmap of 5050 x 1050 x dpr²). Test: bench at `zoom=game` and map
after step 1, numbers in "Built".
Grass tile seam (fixed 2026-12-13): the 128 px grass tile drew its blades upward with no wrap, so its bottom ~4 rows
held half the blade cover of the rest and the repeat showed as a faint line across the grass every tile (~135 px at
game zoom; art-director review). `grassBlades()` now draws every blade that crosses an edge again one tile over, so
the tile is seamless; `castleGround.test.ts` checks edge-row cover against the mean and the twin of each crossing blade.

**U12. Centaur model and clip (artist, step 7).** The draw-and-loose clip is one more VAT clip row: VAT stays within
P5/P6 limits (≤ 2 MB per kind after battle LOD; it adds rows, not instances). Bow merged into the body draw (P6:
1 primitive). Test: check-models / `__castleUnits.vatMB` per kind.

**U13. Pod resources.** No new pods. arcade-backend today 26m / 69 Mi; state grows by ~200 buildings (< 1 MB). Keep
requests 50m/128Mi, limit 384Mi. If U1's Pi tick is > 5 ms median, raise the CPU request to 250m (a 5v5 match then
uses ~10-20% of a core) so the scheduler accounts for it; report the number either way.

**U14. Bench and tests updated.** castleBench.ts BUILDINGS 120 → 312 (12 x 13 per side, levels 1-3 mixed), the
H/W/area constants from step 1, Harpies shrieking, ~60 pierce shots/s. Re-report the P1 table row (total, p95, units,
castles, canvas2d, gl, calls, tris, spriteMB, heap slope) after steps 1, 4, 6 and 7. P2 limits stay the gate.

### Review: step 1 (551c2d9, cto mode=review, 2026-12-11): PASS

- U1 PASS: Pi 5 6.4 / 8.7 ms median (≤ 10). Mac 3.1-4.2 ms is above 3 ms but measured at load avg 6-10 (old code at 120
  buildings read 4.0-6.2 ms in the same run): re-measure the Mac number on an idle box at step 2's re-run of U1.
- U2 PASS: `slots` dict, `occupied` one lookup, `binc`/`towers` counters, snap + free fail, sync test (build/sell/raze).
- U3a PASS: CELL-bucket ring search, ≤ 23 buildings checked (test ≤ 30); index rebuilt only when `bver` changes.
- U7 PASS: 2 drawImage a frame, layer dpr capped at 2, signature rebuilt per snapshot only; canvas2d 1.61 ms (≤ 5),
  spriteMB 15.1 (≤ 48). U10 grid: one cached Path2D per zoom key, only while picking. U11/U14: bench at 312 reported.
- U13 PASS: request 250m (Pi tick > 5 ms); live pod 4m / 65Mi; workers request 160-320m of 4 cores, fits with a node down.
- Open (pre-existing, P6): triangles 1.24-1.65M and units' calls 51; p95 25-27 ms (≤ 50).

## Feedback 2026-12-12: level 10 everywhere, upgrades that show, forward only (mode=plan, 2026-12-12)

Plan: docs/arcade/castle-squabble.md "Feedback 2026-12-12", steps 1-5. Read at HEAD 95397fd3 (code only, no run).
Today: building bakes are per (kind, level) (`lk` "barracks@3", BAKES_PER_FRAME 3, stand-in one level down); composites
are per (kind, colour, level) under SPRITE_MB 48 LRU; units scale by `unitScale` (L10 1.63x) with instance attributes
`aAnim` (4) + `aPaint` (3); the client heading is `atan2` of the frame delta. **castleBench.ts has no levels at all**, so
no number so far covers levelled sprites. The 10-player wire is 0.97 MB/s against U5's 1 MB/s cap. U8 ("levels 1-3,
3 overlays, composites ≤ 13 x 10") is superseded by L1-L4 below.

**L1. Heading is O(1), pure, forward-clamped, no jitter.** `headingFrom(prev, x, y, team, target?)` returns an angle
within ±60° of `fwd(team)` for every input (incl. dx < 0, dy only, |d| < 0.05, NaN-free); turn rate capped (≤ 360°/s,
eased per frame from `prev.heading`) so a clamp edge or a target switch never snaps. No allocation per call (numbers
in, number out). Fighting: face the target if ahead and within the cone, else the cone edge nearest it. Test (vitest):
grid sweep of dx in [-5, 5], dy in [-5, 5], both teams, 1 000 random steps: |heading − forward| ≤ 60° and per-frame
change ≤ 360°/s x dt.

**L2. Server forward check stays cheap and the test fast.** No new per-unit history on the server (U4 stands: one
clamp). Spawn at the building's front edge = `b.x + fwd(team) x (FOOT − unit radius)`, still in own zone, not inside
another building's slot (pytest). Engage tolerance 0 for units only. The two-seeded-match pytest runs ≤ 30 s total in
CI (fast-forward the tick, sample `wire_units` every 2nd tick = what the client gets); median tick from U1 re-printed
at 312 buildings, still ≤ 3 ms Mac / ≤ 10 ms Pi.

**L3. Building tiers: bakes and memory.** (a) Tier pieces are kit pieces merged into the per-(kind, level) bake
geometry: each level adds ≤ 550 tris over the kind's L1 geometry and a baked L10 building is ≤ 3 200 tris (restated
2026-12-12: bake-time only, never drawn per frame; was ≤ 1 500 absolute); bake work ≤ 8 ms per frame at 4x throttle:
at most 1 bake a frame, and none in the frame after a bake that took > 8 ms (time-boxed, stand-in shown meanwhile);
no re-bake in a steady 10 s bench (the base LRU must not thrash: cap ≥ distinct (kind, level) on screen, or keep bases
whose composites are live).
(b) `bounds().half` unchanged at every level for every kind (pieces sit inside the footprint). (c) The 2D layer (U7)
redraws only when a level or the baked image arrives; per frame still ≤ 2 `drawImage` for all buildings.
(d) **spriteMB ≤ 48** and canvas2d ≤ 5 ms at the bench with levels mixed (L3). New CC0 kit pieces: ≤ 300 KB extra
download total, credited in CREDITS.

**L4. Unit tiers: no extra draws, no extra material.** Tier (0-3) and scale go into the existing instance data (widen
`aPaint` to vec4 or one new 1-float `InstancedBufferAttribute`, written only when a slot is (re)assigned, not per
frame). Armour tint per tier in the VAT shader from a per-vertex armour mask (vertex attribute or the atlas alpha), not
emissive, no cloned materials, no extra texture > 256 KB per kind. Limits unchanged: units calls ≤ 12, units ms ≤ 4,
VAT ≤ 2 MB per kind. Size curve: if retuned, server unit radius unchanged unless the plan says so with a balance test;
L10 drawn scale ≤ 1.63x (more fill, same tris). Level-up dust: pooled Points in the existing fx system, counts toward
P7's 1 200 particle cap, ≤ 40 particles a puff, ≤ 0.2 ms, fx calls ≤ 10. Tests: vitest tier attribute per level
(1→0, 4→1, 7→2, 10→3), slot write count = 0 for an unchanged unit, dust pool identity after 100 puffs.

**L5. Bench covers levels (gate for steps 3-4).** castleBench.ts: buildings at levels 1-10 spread over every kind
(at least each kind at L1, L4, L7, L10), units at L1/L4/L7/L10 per kind, 2 level-up puffs/s. Re-report the P1 row
(total, p95, units, canvas2d, gl, calls, tris, spriteMB, spritesLive, heap slope) before step 3, after step 3 and
after step 4. Gate: P2 limits, and calls / spriteMB no worse than the "before" row by more than 5%.

P1 rows (game-dev 2026-12-12, plan step 3; M2 headless Chrome, 4x throttle, dpr 2, prod build served locally;
castle-bench.mjs). "origin/main" = the bench before levels (all L1); "levels" = castleBench.ts with every building kind
at L1-L10, units at L1/L4/L7/L10 per kind, 2 level-up events/s (the puff: today the ring at castle.ts `upgrade`). The
"levels" rows are the gate for steps 4-5 (calls, spriteMB <= 5% worse; spriteMB <= 48).

| row | zoom | total | p95 | units | canvas2d | gl | calls (units) | tris | spriteMB | spritesLive | heap MB/s |
|---|---|---|---|---|---|---|---|---|---|---|---|
| origin/main | map | 4.73 | 19.0 | 0.95 | 2.25 | 0.52 | 16 (13.3) | 58.9k | 7.0 | 156 | 0.88 |
| origin/main | game | 4.13 | 18.3 | 0.84 | 2.01 | 0.40 | 16 (13.3) | 59.0k | 15.2 | 156 | 0.10 |
| levels | map | 4.74 | 18.8 | 0.92 | 2.29 | 0.49 | 16 (13.3) | 58.9k | 33.8 | 547 | -0.38 |
| levels | game | 4.37 | 18.4 | 0.80 | 2.20 | 0.43 | 16 (13.3) | 58.9k | **48.1** | 566 | 0.44 |
| step 4 sprites fix | map | — | — | — | — | — | 16 (13.3) | 58.9k | 10.9 | 296 | — |
| step 4 sprites fix | game | — | — | — | — | — | 16 (13.3) | 58.9k | 24.0 | 296 | — |
| step 4 tiers | map | 4.81 | 19.1 | 0.94 | 2.29 | 0.49 | 16 (13.3) | 58.9k | 12.0 | 296 | -0.65 |
| step 4 tiers | game | 4.63 | 19.5 | 0.94 | 2.19 | 0.47 | 16 (13.3) | 58.8k | 25.1 | 296 | -0.04 |
| bake budget | map | 5.23 | 19.4 | 0.99 | 2.58 | 0.60 | 16 (13.4) | 55.6k | 9.7 | 296 | 0.21 |
| bake budget | game | 5.55 | 18.5 | 1.00 | 2.58 | 0.63 | 16 (13.3) | 55.3k | 24.7 | 296 | n/r |
| zoom derive | map | 5.77 | 20.4 | 1.25 | 2.59 | 0.74 | 16 (13.3) | 55.4k | 9.7 | 296 | 0.07 |
| zoom derive | game | 5.23 | 18.9 | 1.00 | 2.25 | 0.59 | 16 (13.3) | 54.2k | 24.5 | 296 | 0.20 |
| zoom derive, --switch game->map->game | game | 6.65 | 24.0 | 1.11 | 3.71 | 0.53 | 16 (13.1) | 61.7k | 24.4 | 296 | 0.43 |
| step 5 units | map | 5.84 | 18.9 | 1.09 | 2.77 | 0.60 | 16 (13.3) | 58.3k | 11.7 | 296 | -0.03 |
| step 5 units | game | 5.82-6.70 | 18.5 | 1.12-1.51 | 2.63 | 0.99 | 16 (13.3) | 58.6k | 24.9 | 296 | -0.18..1.5 |

Finding: levels cost no frame time or draws, but the building sprites are baked per (kind, colour, level) today, so
mixed levels take spriteMB from 7 to 34 (map) and 15 to 48.1 (game: just over the 48 limit) and fail P4's
"sprites live <= 13 x 2 + composites in use" (287 / 306 over). Step 4 must bring this back under 48 (e.g. level-keyed
bases shared across colours, or LRU on level composites) before adding tier pieces.

Step 5 round 2 (artist 2026-12-12, art-director FAIL round 1): units grow again (brief "Size" restated: S10 =
clamp(140 / L1 height, 1.35, 1.63), linear in level), so L10 fill is up to 1.63^2 = 2.7x the L1 pixels (same tris and
calls). The wagon's frame plates and arm finial are drawn from the fragment's position in its part (two new static
vertex attributes on the wagon geometries: vec4 + float, ~20 B a vertex, no per-frame cost).

Step 5 (artist 2026-12-12, unit tiers + level-up dust): calls, tris and spriteMB unchanged; fx 0.24-0.35 ms with 2
puffs/s; units 1.1-1.5 ms (<= 4). Total ms rows ran on a busy machine (5.8-6.7, no A/B in the same session). Heap slope
at game zoom is GC noise: 1.5, 0.88, -0.18 MB/s on three runs (the dust pool is fixed, no per-puff allocation). The tier
rides in aPaint.w, but VatHorde rewrites the compacted instance buffer every frame, so "written only on slot assign"
is not literally met: the tier adds 1 float per unit to that existing upload. Bandwidth: no wire change (tier derives
from the `lvl` the wire already carries), so U5 stands as measured after step 4.

Step 4 (artist 2026-12-12): P4 passes (296 live, 270 in use; P4 counts composites drawn in the last 250 ms, unused
ones drop after 2 s), uncoloured bases LRU'd to 13, sprites requested grouped by (kind, level). spriteMB 25.1 game /
12.0 map (gate 48.1 / 33.8), calls unchanged. Same-session A/B vs origin/main at game zoom: total 4.53-4.62 vs
4.66-4.70 ms (machine shared with other jobs: ms rows are noisy, read them as parity). Tier pieces add 374-534 tris
per kind at L10; the L1 kit buildings are already 930-2598, so "<= 1500 at L10" holds only for range, the rest
are over by their L1 count (L10 bake 4.7-9.6 ms unthrottled, once per kind x level).

Bake budget (CTO review of step 4, 2026-12-12): BAKES_PER_FRAME 3 -> 1, and a bake over 8 ms (timed with
performance.now()) skips baking in the next frame; the level-below stand-in covers the wait (castleSpriteLogic
BakeBudget, vitest: 5 requests in a frame run 1, a stubbed 30 ms bake skips the next frame). __castlePerf gets bakes,
rebakes (a level baked before, evicted, baked again) and levelsInUse; the bench fails P4 on any re-bake in the measured
window. Rows above ("bake budget"): 0 bakes, 0 re-bakes in the 10 s window at both zooms, 130 (kind, level) in use.
The fill is slower now: each team layer asks for all 130 levels, so the 13-bake LRU bakes ~260 at one per 100 ms layer
retry (~30 s); with the old 15 s warm-up the bench still caught it (31-38 re-bakes), so its default warm-up is 45 s.
Steady play re-bakes nothing; a fresh 4-player map with every level on it fills over ~30 s behind stand-ins.

Zoom re-bake fix (CTO L3 FAIL on 646a7c55, option b): a zoom step change scales the live composite (castleSpriteLogic
zoomPlan, castleBuildings derive, <= 24 drawImage a frame). Zooming out derives every building (final). Zooming in
composites cached bakes, re-bakes at most ZOOM_REBAKES = 13 a step change, and upscales the rest (final: slightly
soft at 1.5x, sharp again after a new level or colour bakes it). The bench gets --switch, which switches the zoom to
the other one and back inside the measured window, 5 s each (castleBenchPage setZoom). Game -> map: 0 re-bakes, p95
20.0 ms. Map -> game: 13 re-bakes, p95 26.5 ms (gates: <= 13, <= 50). Vitest: the zoomPlan rule, and 130 levels with
13 cached re-bake <= 13 a switch.

**L6. Wire and security unchanged.** No new snapshot fields: tier and look are derived client-side from the level the
wire already carries; 10-player bandwidth re-measured once after step 4 stays ≤ 1 MB/s (U5). U6 still applies with
(b) widened to every kind now (owner's level 10 everywhere): pytest that a tower, shrine and income building upgrade
1→10, L10 → 11 is a no-op, and server price is the only price. Menagerie (matchmaker-frontend) is static: no API.

**L7. Pods.** No new pods; arcade-backend 250m/128Mi request, 384Mi limit stays (state unchanged).

### Review: step 1 forward only (4d4be68f, d2d423ae, 2628f9ea, f7d7aa50; cto mode=review, 2026-12-12): PASS

- L1 PASS: `headingFrom` O(1), no allocation, NaN-safe, cone ±60° (`intoCone`), eased at TURN = 360°/s x dt; vitest
  dx/dy grid incl. dx < 0, 1 000 random steps with target switches, no-snap test. `Aims` (no new wire fields) sorts the
  rows once per snapshot (10 Hz, 400 rows) and scans x-neighbours within AIM_NEAR 80: negligible; reuses its arrays.
- L2 PASS with notes: server change is O(1) per unit (cone clamp, push normalised, Y_HELD 37.5 u/s cap), no history;
  `spawn_x` = front edge minus UNIT_R, test inside own slot; two-match pytest 10-17 s (≤ 30). Tick: Mac 3.6-3.95 ms vs
  HEAD 3.8-3.9 on the same loaded box = no regression; **Pi number still owed** (verifier: `kubectl exec` the U1 test
  after deploy, ≤ 10 ms median). Deviation: units still target enemies up to their own `range` behind (plan revised to
  keep design call 3), not tolerance 0. For ranged units (Archer 170, Shaman 150, Drake 120, Catapult 220) that means
  shots flying backwards while the body faces forward: game-designer to rule; a cap of `min(range, 32)` behind would fix
  the look without perf cost. Pass-through 4.5% (seeds 1-6) is a design metric, not a CTO item.
- L6 PASS: no snapshot fields added; test_castle_level10.py covers tower, shrine, Bank 1 -> 10 and 10 -> 11 no-op.
- L7 PASS: no manifest or pod changes. f7d7aa50 (wagon shader varyings) is a fix with tests, no budget impact.

## Feedback 2026-12-12: a map five screens long, crossed in ~10 s (mode=plan, 2026-12-12)

Plan: docs/arcade/castle-squabble.md "Feedback 2026-12-12: a map five screens long", steps 1-6. Read at 2af9ac6f
(code only, no run). Today: TICK 20; a unit calls `_find_target` only every 0.5-0.8 s (`retarget`) unless its target is
gone; `not_behind` means a unit never turns back for an enemy it has passed by more than its own range; LANE 90, min
aggro 200; `_bot_choice` reads every enemy unit and building on the map; the client culls unit instances to the view
(P5) but paints the ground with `createPattern` + a shadowBlur round-rect over the whole lane every frame.

**The main risk is not the 1740 cap, it is the retarget timer.** At ~1000 u/s a marcher moves 500-800 u between
retargets, i.e. 2.5-4x the 200 aggro: two marching streams pass through each other, a marcher runs past a tower's
range + NOTICE, and once past an enemy by more than its range `not_behind` forbids turning back. The plan's
"closing step < 174" math only holds if contact is checked every tick (M1).

**M1. Contact check every tick for marchers, O(1) when nothing is near.** A unit with no target (marching) checks for
contact every tick, not on the 0.5-0.8 s timer. Gate it per team once a tick (in `_index`): the enemy's nearest unit x
toward it (ground and air kept apart), the nearest enemy tower's x and the nearest enemy building's x along the lane.
A marcher runs `_find_target` only when one of those is within `aggro + 2 x march x dt` (towers: TOWER range +
TOWER_NOTICE + march x dt) ahead of it; otherwise zero lookups. Once it has a target the existing 0.5-0.8 s timer
stands. Max march speed: **≤ 1740 u/s at TICK 20** (plan call 3) and also **march x dt ≤ 87** (half the aggro window
at LANE 90) for a marcher meeting a standing unit. Do not raise TICK (bandwidth and Pi cost); sub-stepping is not needed
under this cap. Tests (pytest, single interaction): (a) two opposing marchers of the fastest kind on +LANE/-LANE meet
and both get a target before either passes the other, for 20 seeds; (b) a marcher vs one enemy Grunt standing in the
lane stops within aggro; (c) a marcher stops for a tower at range + NOTICE (no overshoot past range); (d) counter:
a marcher with no enemy within the gate makes 0 `_find_target` calls in 20 ticks.

**M2. Braking is one rule, no per-unit history.** Speed = `spec.speed x MARCH_SCALE` (or the brief's per-unit march
speed, a table in castle.py, not computed per tick) while `tgt is None`, unit speed otherwise. The step is clamped so
a braking unit never ends a tick past its target's melee range or the HOLD_BACK line (`min(step, d - range)`), and the
forward clamp (U4) and separation push run unchanged. Test: a marcher that acquires a target ends no tick closer than
its range minus 1 u; never-backwards test still passes.

**M3. Server tick at the long map.** U1 re-run at W 12010 with the 400 units spread over the whole lane (not bunched):
median **≤ 10 ms on a Pi 5, ≤ 20 ms CI ceiling**; record the Mac and one Pi number in "Built". The GRID dict grows
with occupied cells only (fine); `self.front`/gate values computed in the existing `_index` pass, no extra pass over
units. Rescue Strike, castle gun and tower shots against ~1000 u/s marchers: hit sets are computed at impact from the
grid (as today), no per-tick lists; the game-designer settles whether STRIKE_DELAY 0.8 s still lands (not a perf item).

**M4. Snapshot size holds at W 12010.** No new wire fields beyond `vw` = SCREEN_W. x up to 12010 adds 1 B to far-side
units (≤ +400 B). Limits U5 stand: **≤ 10 KB** steady per player at the bench state, ≤ 24 KB with a building change,
≤ 1 MB/s for a 10-player match. No fog in this game: every player gets every unit (players can pan anywhere; no
server-side view culling). Test: the existing U5 pytest with units spread x 10..12000. The bot look (M5) sends
nothing to clients.

**M5. Bot perception is cheap and bounded.** (a) A bot's look rect (SCREEN_W x H, at its castle or its army's front)
is updated at most **2 Hz per bot**, staggered, by one pass over `self.units` (≤ 400) + the enemy building index
column range, i.e. ≤ 10 bots x 2 Hz x ~560 checks ≈ 11k checks/s; never per tick. (b) `Sightings` = dict id ->
(kind, last_seen_t), pruned when faded or when the unit/building is gone; size ≤ enemy UNIT_CAP 200 + 156 buildings.
(c) `_bot_choice` and the enemy-tower count read only Sightings (no `self.units` / `self.buildings` reads of the enemy
team): test with a monkeypatched/wrapped units dict that a bot decision touches no enemy unit outside Sightings.
(d) Own-team state (own units, own front, gold, scoreboard) is public to it. (e) Seeded rng only, so matches replay.
Tick with 10 bots ≤ M3 numbers + 0.3 ms median (Mac).

**M6. Client: ground cost independent of map length.** The ground pass draws only the visible rect (already clipped,
but fill/stroke only `visible(f, v)`, not 0..W), the grass/paving/tone patterns are created once per zoom step (no
`createPattern` per frame), and the battlefield's shadowBlur round-rect is not blurred per frame over 10 340 u: bake
the edge shadow into a cached strip or drop the blur. Limit: ground ≤ **1.5 ms** at 4x throttle at the bench scene;
canvas2d total ≤ 5 ms (P2/U7). No full-map bitmap (12010 x 1050 at dpr 2 = 200 MB).

**M7. Landmarks (step 6) within budget.** Instanced or baked: **≤ 6 draw calls** for all landmarks (one per kind),
**≤ 40k triangles** on screen for landmarks, ≤ 8 MB texture memory for them (inside SPRITE_MB 48 if 2D sprites),
culled to the view + CULL_PAD; placed from a fixed table (no per-frame placement or rng). Bench: P1 row re-reported
with landmarks at the middle screen; P2 gates (calls ≤ 150, p95 ≤ 50 ms at 4x) still pass.

**M8. Client motion at march speed.** Units move ~100 u per 10 Hz snapshot: interpolation must not treat that as a
teleport (any snap/teleport threshold ≥ 2 x max march / 10 Hz, or keyed to the unit's flags), heading (L1) still
eased, no per-frame allocation. Gait (step 5): playback rate from the unit's speed, clips switched by state (march /
unit speed / fight), within VAT limits P5/P6 (adds clip rows, not instances). Off-screen fx (shots, breath, arrows)
are not spawned outside view + pad. Test: vitest interpolation at 1740 u/s (no snap, position error ≤ 1 step);
headless bench with marchers at march speed, units ms ≤ 4 (P2).

**M9. Camera.** H/M/E ease and arrow/edge pan are pure functions of (view, target, dt) with no allocation per frame;
the window math stays in castleCamera.ts with the 8-window vitest. Panning across 5 screens does not rebuild the
building layers (U7 signature unchanged by the camera). HUD fixed size.

**M10. Security and pods.** No new actions or fields from the client (camera jumps are client-only). The bot look is
server-only state, never sent. arcade-backend stays 250m/128Mi request, 384Mi limit; if M3's Pi median > 8 ms,
report it and raise the request to 400m (still fits with a worker down).

**Order:** M1 + M2 + M3 + M4 belong to step 2 (they are the step; deploying the speed without M1 breaks the game).
M5 with step 4, M6 + M9 with step 3 (or 2), M7 with step 6, M8 with step 5 (the interpolation part with step 2).

### Decision + review: step 4 building tiers (394e2701..7c0184a1; cto, 2026-12-12): FAIL (bake hitch)

- L3a tris restated (above): pieces add 374-534 tris; L1 kinds are already 930-2 598, all bake-time only. PASS.
- L3d PASS: spriteMB 48.1 -> 25.1, live sprites 566 -> 296, calls 16 (units 13.3), frame time level with origin/main.
- Bake time FAIL: L10 bake 4.7-9.6 ms unthrottled = ~19-38 ms at 4x, and `BAKES_PER_FRAME = 3` (castleBuildings.ts
  l.19, `spend`) lets 3 run in one frame: up to ~115 ms hitch on a level-up burst or zoom step change (p95 ≤ 50 ms).
  Fix (game-dev, castleBuildings.ts): BAKES_PER_FRAME 1; time each bake with performance.now() and skip the next frame
  when it took > 8 ms; the stand-in (level below) covers the gap. The 13-entry base LRU must not re-bake in steady play
  (bench: bakes in the last 10 s == 0; expose `__castlePerf.bakes`). Test: vitest that 5 bake requests in one frame
  run 1, and that a slow bake (stubbed clock 30 ms) skips the next frame.

### Review: step 3b + 3 (87144108, 81af784d, dc0216f0; cto mode=review, 2026-12-12): PASS (backend deploy)

- L2 PASS: `behind_reach` = min(range, 32) (closes my step-1 note: no more shots backwards); slipped-target retarget is
  one `_find_target` only when the target falls behind reach, retarget timer re-armed; `_find_target` calls -7%. Shrine
  non-stacking uses one dict per tick (size ≤ healed units): O(units in shrine range), fine. Pass-through 0.9%.
  Follow-up (game-dev, not blocking): test_castle_forward.py `matches()` asserts wall time `took <= 30` (l.76); 20 s
  nominal but 34.7 s on a loaded Mac = flaky. Keep the number printed, assert `took <= 90` (3x host factor, as P9).
- L6 PASS: `view()` keys unchanged; `static.upgrade.steps` is one-off, public game data only. Upgrade price still from
  the server table; MATCHLOG adds counters only (no player data beyond existing pid lines).
- L7 PASS: no manifest or pod changes; state adds two ints per player.
- Bench levels (dc0216f0) satisfy L5's bench part; the before/after-step-4 rows still owed with step 4's frontend.

### Review: long map step 2 (d1b02755, ae68a2c4, fd7fc653; cto mode=review, 2026-12-12): PASS

- M1 PASS: `_contact` = a few bisects on per-team/domain sorted x lists + tower xs + building x range, built in the
  existing `_index` pass; marchers check every tick, targeted units keep the 0.5-0.8 s timer. Tests: 20-seed outer-lane
  meet, standing Grunt, tower without overshoot, 0 lookups when nothing near, gate opens for every target type.
  Max march 1650 u/s (82.5 u a tick): both caps hold, no sub-stepping (my round-2 note).
- M2 PASS: `_step_len` O(1) (one bisect + a tower search only near towers); step capped at `tgt_g - range + 1`;
  HOLD_BACK and never-backwards tests pass. No new random draws (seeded `self.rng` only).
- M3 PASS, Pi measured by me (candidate code copied into the arcade-backend pod on lab-node-2, pytest there):
  spread on W 12010 **5.44 ms** median (max 6.2); bunched U1 (312 buildings, 400 units) **9.68 ms** (max 13.1; was
  8.7 at step 1). Both ≤ 10 ms, but U1 has < 0.5 ms left: steps 4 (bot look) and 6 must not add to the tick.
- M4 PASS: 8110 B a player with units spread to x 12000 (≤ 10 KB); `vw` = SCREEN_W, `march` only in `static`.
- M6 PASS on code: grass/paving filled over `visible()` x range only, grass pattern cached per context, blur replaced by
  two baked rings. The ground-ms bench number (≤ 1.5 ms at 4x) is owed with step 3's bench row.
- M8 PASS: RowBlender vitest at 1740 u/s (no pop, ≤ 1 step error). Follow-up for step 5 (game-dev, not blocking):
  `gaitSpeeds()` returns a new object per call and runs per walking unit per frame (strideAt) -> read
  `GAIT.march[kind]` / `GAIT.speed[kind]` directly (no allocation per frame).
- M10 PASS: no manifest change for arcade-backend; M3 spread 5.44 ms ≤ 8, so the request stays 250m.

### Review: bake budget fix (6d7a4a97, 1cd9bbdf, 5d229889; cto mode=review, 2026-12-12): FAIL (zoom re-bake burst)

- PASS: BAKES_PER_FRAME 1 + BakeBudget (slow > 8 ms skips the next frame), vitest; counters bakes/bakes10s/rebakes/
  levelsInUse; L5 rows map 5.23 ms p95 19.4 / 9.7 MB, game 5.55 ms p95 18.5 / 24.7 MB, 296 live, 0 re-bakes in the
  window at each fixed zoom. A fresh all-levels map fills over ~30 s behind level-below stand-ins: accepted (real
  matches level up one building at a time). test_castle_forward `took <= 90`: closes my step-3b follow-up.
- FAIL L3 (LRU thrash): BASE_CAP 13 against **130** (kind, level) in use. A composite at a new zoom step needs its base
  (castleBuildings.ts `sprite`, l.104-112), so one zoom step change re-bakes ~117 bases: at 1 a frame and 19-38 ms each
  at 4x that is ~4-8 s of 20-40 ms frames after every zoom. The bench warms each zoom separately and never sees it.
  Fix (game-dev, castleBuildings.ts / castleSpriteLogic.ts), either: (a) keep the base of every (kind, level) in use
  (raise the cap to levelsInUse, evict only pairs off the map) if spriteMB incl. bases stays ≤ 48 at the bench; or
  (b) on a step change, make the new composite from the live composite (scale down; scale up only as a stand-in) and
  re-bake only on zoom-in, ≤ 13 bases per step change. Test: castle-bench.mjs switches zoom game -> map -> game once
  inside the measured window: rebakes ≤ 13 per switch, p95 ≤ 50 ms over the 5 s after it; vitest for the chosen rule.

### Review: zoom re-bake fix (5dfaf179; cto mode=review, 2026-12-12): PASS

- L3 PASS: `zoomPlan` (pure, vitest incl. 130 in use / 13 cached): zoom-out derives from the live composite (no bake),
  zoom-in re-bakes ≤ ZOOM_REBAKES 13 per step change (counter reset on change), the rest upscaled; derives ≤ 24 a frame.
  Bench `--switch` inside the window: game -> map 0 re-bakes, p95 20.0 ms; map -> game 13 re-bakes, p95 26.5 ms (≤ 50);
  game zoom 24.4 MB (≤ 48); steady 0 bakes / 0 re-bakes at both zooms. L5 rows recorded.
- Note (art-director, not blocking): after a zoom-in, up to 117 (kind, level) composites stay upscaled (soft, ≤ 1.5x)
  until their next level/colour bake. If the look review flags it, allow a slow background re-bake (1 every ~0.5 s
  while no other bake runs) rather than raising ZOOM_REBAKES.

### Review: step 5 unit level look (a69fdfbd, 07dfd8ef; cto mode=review, 2026-12-12): PASS (46 calls pre-existing)

- L4 PASS: tier is one float in the existing instance data, armour tint by shader mask, no cloned materials; the diff
  adds no Mesh/InstancedMesh/Points/material (castleVat.ts, catapultWagon.ts, castleDust.ts). Dust: fixed pool 420,
  40 a puff (≤ 40), fx 0.24-0.35 ms; units 1.1-1.5 ms (≤ 4). No wire change (L6).
- Units+fx calls 46 with full art: **pre-existing, not this step.** Not re-measured on the pre-step commit (a dev
  server with full art on an old worktree is beyond the review budget); evidence: step 5 adds no draw objects, and the
  earlier full-art row already read units calls 51 (review of step 1, 2026-12-11, "Open (pre-existing, P6)"). Cause:
  castleVat.ts builds `new THREE.InstancedMesh(geometry, mats, cap)` with one group per source material, so calls =
  sum of material groups per kind (live models: centaur 21 primitives, archer 6, fire-dragon 5, harpy 5, goblin 2).
  Open fix (artist, P6, own step): battle LOD `*-battle.glb` per kind with 1 primitive, 1 material, one ≤ 1024² atlas
  (weapon merged); then units calls ≤ 12. Test: check-models asserts primitives == 1 for every CASTLE_ROSTER battle
  model; the bench with full art reports units calls ≤ 12.
- Notes (game-dev, not blocking): the tier attribute re-uploads n floats every frame (~1.6 KB at 400): set
  `needsUpdate` only when a slot's tier changed (dirty flag). Heap slope 1.5 MB/s in one run, 0.88 / -0.18 on reruns:
  within P8 on 2 of 3; re-check in the next bench row.

### Review: long map step 3, march gait (b8bc1735, 61828ce8, c8b15fed; cto mode=review, 2026-12-12): PASS

- M8 PASS: stride/cadence read `GAIT.march[kind]` / `GAIT.speed[kind]` directly (my step-2 follow-up closed); the new
  `new`s in castleVat.ts / catapultWagon.ts are bake/setup only, per-frame code uses preallocated vectors.
- Frame delta PASS: units 4.21-4.46 ms game zoom (was 4.11-4.30), +1 draw call (wagon blur InstancedMesh); total
  frame 12.6-14.4 of 33 ms at 4x throttle. Step 3's own cost is small and inside headroom.
- P5/P6 overages are pre-existing, not step 3's: unit calls 47 vs 26, units ms 4.2-4.8 vs 4, VAT > 2 MB on every kind
  (Harpy 13.2 MB; march row adds 0.6-1.1 MB a kind). Tracked as **PERF-1 (game-dev + artist, before step 6 landmarks
  add draw/texture load)**: (a) total VAT texture memory across kinds reported and ≤ 48 MB (half-float or lower fps rows,
  battle LOD on the march row); (b) unit draw calls ≤ 30 at the bench (merge per-kind pieces: weapon, ring, tier into
  the body batch); (c) units ms ≤ 4 at game zoom. No further unit-art additions until (a)-(c) are reported.

### PERF-1 result (game-dev, 2026-12-13): (a)-(c) met, looks unchanged

Bench: castle-bench.mjs, game zoom, 4x CPU throttle, M2 GPU, unit art loaded.

| | before | after |
|---|---|---|
| (a) VAT, all 9 kinds | 59.14 MB (Harpy 13.18, Orc Grunt 6.61, Centaur 3.34) | **25.32 MB** (Harpy 5.69, Orc Grunt 2.54, Centaur 1.62) |
| (b) units-group calls | 47.1-47.3 | **28.1-28.2** (kind draws 33 → 14) |
| (c) units ms | 4.90-4.96 | **2.03-2.83** (map zoom 3.49) |

- VAT: one RGBA16UI texture a kind, packed with no row padding: xyz as half floats, the normal octahedral in 16 bits
  (round trip < 1°; was 3 x 8-bit in a second texture). Vertices split only at uv seams (same mesh, position, normal,
  skin) share one column. Frame rates and rows unchanged: no motion change.
- Draws: a kind's materials that differ only in colour, roughness, metalness, emissive, normal scale, paint or which
  texture share one draw (castleVatMerge.ts; flat `aMat` index into uniform arrays, every texture sampled and the
  member's picked). Untextured members stay apart from textured ones (and from normal-mapped untextured ones): merged,
  the Orc Grunt's axe and the Centaur's hooves rendered up to 47/255 off on 1-1.5 % of pixels (cause not found), so not
  shipped. Old-vs-new A/B render of each kind, same 150 steps, levels 1 and 10: ≤ 0.07 % of lit pixels differ by more
  than 8/255 (the normal encoding), means 0-0.38/255. stretch-check, hold-check, vat-check, nan-check pass.
- Units ms: off-screen Catapult Wagons are no longer posed into the batches (state and wreck falls still advance).
- Bench P5 limit (26) still fails at 28.1: the PERF-1 target was ≤ 30. Map zoom fails P2 triangles (1.54 M), which
  this change does not touch (same geometry).

### Review: long map step 4, camera jumps + front marker (20938924, febf914c; cto mode=review, 2026-12-13): PASS

- M9 PASS: jump/pan state (`newJump`, `pan`, `newPlace`) made once and mutated; `FrontTracker` uses fixed
  Float64Array rings; `placeMarker` writes into `out`; `hud.pressJump` touches the DOM only on change; jump buttons
  built once. Jumps move `cam.x` only, so no building-layer rebuild (the U7 signature does not include the camera).
- M10 PASS: no new socket message or field; jumps and the marker are client-only, and the marker reads own-team units
  from the snapshot the client already has (no minimap, no extra info).
- `window.__castleCam`: set only when `opts.hooks`, which only castleBenchPage.ts passes; the game page never sets it.
  It exposes camera and cosmetic marker controls only (no game actions, no server access), so it is harmless even on
  the bench URL.
- Keys H/M/E: not WASD, no clash with the existing bindings; ignored with Ctrl/Meta/Alt and on key repeat.

### Review: long map step 5, bots see one screen (161760d3, 5eff7ffa; cto mode=review, 2026-12-13): PASS

- M5a PASS: look switch is O(1) per bot per tick; the scan (one pass over units + buildings, ≤ ~712 checks) runs at
  2 Hz per bot, staggered a tick apart (`scan_t` offset i/TICK), no catch-up double scans.
- M5b PASS: `Sightings` per bot for units (30 s) and buildings (120 s or seen gone), pruned every scan against live
  dicts: ≤ 356. `Sightings.prune` in base.py is a new method only; no existing call site changes (other games safe).
- M5c PASS: `_bot_choice` reads enemy kinds only via `bot_seen` (memory), own buildings via own-team slots;
  instrumented test in test_castle_bot_look.py. Strike only while looking home.
- M5e PASS: no new rng draws; stagger from seat order, set used for membership only: matches replay.
- M3/M5 tick, Pi 5 (candidate code in the live arcade-backend pod, pytest there): bot look 10 bots x 400 units median
  **0.071 ms** (≤ 0.3); spread tick 5.11 ms; bunched U1 8.94 ms (≤ 10; run-to-run noise vs 9.68 at step 2).
- M10 PASS: BotEye is server state, never in `view()`.

### Review: balance fix round 1 (1c068568; cto mode=review, 2026-12-13): PASS

- Tick: `_gun_shot` = one `_near(60)` on the tick's grid (≤ 4x4 cells) per gun shot, ≤ 1 shot/s per castle (cd 1.0):
  < 0.01 ms a tick; the Pi bunched U1 (8.94 ms ≤ 10) is unaffected. Gun bounty split is O(players) per gun kill.
- Wire: `shot` gains `r` (+6 B), gun `die` gains `gt`/`g` (+12 B), events only; `static` gains `gun`/`gun_bounty` once.
  U5/M4 snapshot limits unaffected.
- Seeded rng: one `self.roll` per shot as before (splash reuses it); no new draws.
- MATCHLOG: `settings` and per-human `acts` counters only, no names or ids beyond the existing pid lines; `fell` coach
  map holds a fixed string. Fine.
- Flaky, unrelated (game-dev, Gunner): matchmaker-frontend/src/pages/longGuns.test.ts:301 uses `Math.random` (MuzzleFx
  default `rand`) and asserts pellets within 6 deg while the cone is 5 deg + drop after 0.1 s, so it fails sometimes
  (0.10500 vs 0.10472 rad). deploy.sh runs test-frontend.sh, so it can block any matchmaker-frontend deploy. Fix: pass a
  seeded `rand` to `new MuzzleFx(scene, rand)` in that test and assert the angle at emit (now = 0) or allow cone + drop.

### Review: PERF-1 (9cdea8eb, 5d93a393; cto mode=review, 2026-12-13): PASS, step 6 may proceed

- (a) PASS: VAT 25.3 MB total (≤ 48). One RGBA16UI texture a kind, NearestFilter, half-float xyz + 16-bit octahedral
  normal (< 1 deg); WebGL2-only formats, which three.js already requires. A/B render ≤ 0.07 % pixels > 8/255.
- (b) PASS: units-group calls 28.1 (PERF-1 target ≤ 30). The bench's P5 line of 26 is superseded by 30 for this game
  (update castle-bench.mjs's limit to 30 so the bench reports PASS on the agreed number).
- (c) PASS: units 2.03-2.83 ms game zoom, 3.49 ms map zoom (≤ 4). Off-screen wagons skipped in both copies.
- Map-zoom triangles 1.54 M over P2: pre-existing (geometry unchanged), tracked as **PERF-2 (artist + game-dev, not
  blocking step 6)**: a far LOD for units when the view is zoomed out (map zoom draws every unit at ~1/4 the on-screen
  size), target map zoom ≤ P2's triangle limit. Step 6 condition: landmarks stay within M7 (≤ 6 calls, ≤ 40k tris on
  screen, ≤ 8 MB) at both zooms and are reported in the same bench row, so PERF-2 does not grow.
  PERF-2 (map-zoom triangles): skipped by owner 2026-12-13 while FPS holds.

### Review: Watch bots (2c89cb24; cto mode=review, 2026-12-13): PASS, deploy order required

- Authz PASS: matchmaker `Lobby.watch_bots()` needs the layout flag, watchers allowed, nobody seated, host == creator
  and creator present; a non-creator host or a lobby without watchers gets 409 (tests). The layout flag is validated
  (bool, and only with `bots: fill_on_start`); only castle-squabble sets it.
- CPU PASS: a bot-only room starts only when a watcher socket connects; nobody comes -> abandoned at NO_SHOW 60 s;
  once playing, the last socket leaving -> abandoned after ABANDON_SECONDS 90 s (sockets include watchers). So an
  unwatched bot room lives ≤ 90 s, the same exposure as today's 1 human + 9 bots room; the match is capped by the
  20-min time limit. 10-bot match tick ≤ ~9 ms on a Pi (U1/M3), ≤ 20 % of a core.
- SDK change is gated on `watch_bots()` (bot-only lineup); lineups with humans unchanged (test).
- Deploy order (deployer): matchmaker-backend first, wait for rollout Ready, then arcade-backend. The other order gets
  castle's registration a 400 ("unknown key watch_bots") and Castle drops out of the launcher until the next
  registration. Rolling matchmaker-backend back past 2c89cb24 needs arcade-backend rolled back first.
- Advisory (pre-existing, not this change): no per-identity cap on concurrently launched rooms; one account with many
  tabs can run many 10-bot rooms. Suggest ≤ 2 live launched lobbies per identity in registry.py (planner backlog).

### Review: long map step 6, landmarks (565cd2bf, 541c659e; cto mode=review, 2026-12-13): PASS

- M7 draws/tris PASS: 2D sprites on the ground layer, 0 WebGL draws and 0 triangles (PERF-2 unchanged). 2D cost:
  one `drawImage` per visible landmark from a fixed, x-sorted table of ~46 (~17 at the middle screen, all ~46 at map
  zoom from the 1/4 mip); cull breaks early on x; `vis` array and insertion sort reuse storage (no per-frame alloc).
- M7 memory PASS: atlas 2048 x 398 decoded RGBA = 3.26 MB, + 1/2 and 1/4 mip canvases ≈ 4.3 MB total (≤ 8 MB).
  Loaded once via artUrl (cache-busted), lazily imported; failure leaves bare grass.
- Bench: clean run on vs off 3.76 / 3.65 ms (game), 3.91 / 4.02 ms (map): within noise. The 7.52 / 9.12 ms rows
  were taken during a concurrent build and inflate both on and off rows; round 2 adds sprites, not a new mechanism.
  No clean re-bench needed before deploy; record canvas2d (map zoom, landmarks on) in the next clean bench row.
- Placement is a fixed table (no runtime rng). The bench hooks (`goto`, `world`, `landmarks`) are on `__castleCam`,
  bench page only (step 4 review).

### Review: balance round 3 (23261957; cto mode=review, 2026-12-13): PASS

- Payout: round(bounty x level_mult x 0.5); the cheapest unit (Goblin, bounty 4) pays 2 at L1, never 0. Gun share
  formula unchanged (split remainder to the first seat as before).
- Client/server: `bounty_scale` added to `static` only; `castleGunText` defaults mirror the server (0.5), so an old
  client ignores the key and a new client on an old server shows the right line. Gold floats use the server's `g`.
  No wire or protocol change; tick and snapshot unaffected.
- Unrelated failure (game-dev, Bling): test_bling_orders.py:214 asserts the mean tick of a wall-clock loop ≤ 10 ms
  (11.6 ms on the loaded test host). deploy.sh runs test-backend.sh, so it blocks every arcade-backend deploy while it
  fails. Fix: assert the median of the ticks, print it, and use a CI ceiling of 20 ms (the castle U1 pattern; the
  Pi target stays in the plan's "Built"). Re-run once before deploy; it passed before under lower load.
  Done (game-dev, 2026-12-13): the test asserts the median of 20 ticks <= 20 ms and prints it; the 10 ms Pi target
  stays in its docstring. Bling game code unchanged.

### Review: launched-games cap + bounty revert (6f97059a, f1e71f16; cto mode=review, 2026-12-14): PASS

- Race PASS: the cap check and `_begin_start` (open -> starting) run in one `with self._lock` (RLock) section, and
  `_launched_by` counts "starting" lobbies of the host too, so two Starts at once give 2 then 409. matchmaker-backend
  is one daphne process, single replica (in-memory registry): the lock covers every writer.
- No stale lockout PASS: sessions on a server that stopped heartbeating are not counted (`_alive`); ended/abandoned
  sessions are closed out of `sessions`; heartbeats are full session snapshots, so a lost end report heals on the
  next heartbeat.
- Bypass: rematch replaces an ended game (net 0); Hold'em full-lobby auto-start needs every seat filled by present
  humans, so it can't spin up bot-only rooms. Watch bots needs the host's Start, which is capped. Good enough.
- f1e71f16: BOUNTY_SCALE 1.0 on both sides, panel text derived (gun "pays half bounty"); `static` key unchanged.
- Deploy order matchmaker-backend before arcade-backend is fine (the cap is matchmaker-only; arcade has no new keys).
