# Technical requirements: feedback 2026-12-19, games (cto mode=plan)

Plan: [docs/feedback-2026-12-19-games.md#Steps](../feedback-2026-12-19-games.md) (origin/main ddd1adc6, 18 steps:
Castle 1-4, Fang 5-14, Chonk 15-18). Applies on top of castle-squabble.md (P1, M5, U2), of-fire-and-fang.md (T1-T3,
K1-K5, I1-I4, R1-R4, M1-M5, S1-S5, SH*, FO1-FO4, RO4) and chonk-sticks.md (C3, C36, C40, C47). Where this doc and an
older line disagree, this doc wins. Pods: arcade-backend 250m / 128 Mi req, 384 Mi limit, live 69-91 Mi idle
(2026-12-19): no resource change; nothing here adds an endpoint, DB table, Ingress route or dependency (S5 holds).

Shared checkout warning: work from origin/main (worktree). The shared tree has another session's staged deletions
(castleLevel.ts, castleGold.ts, test_castle_gold.py, ...): never commit them, never stash or reset them.

## Castle (steps 1-4), ids CQ

CQ1 One pace, server: `MARCH`, `MAX_MARCH`, `brake()` and every branch using them are deleted (grep shows 0 hits in
    castle.py and castle tests). Pytest over a seeded 5v5 bot match, 3 min of sim: for every unit every tick, the
    displacement (march, push, escort, recall, retarget, spawn exit; everything but the spawn tick itself) is
    `<= speed * dt + 1e-6`. Shriek stays attack-only (test: a shrieked unit's step == an unshrieked one's).
CQ2 One pace, client: march gait/pitch tables and the `march` static field go. Interpolation never shows a unit
    moving faster than 1.05x its `speed` (vitest on the interpolation function with a late, an early and a dropped
    snapshot): a late snapshot snaps or waits, it never catches up by sprinting. A missing `march` key in an old
    static is ignored (no crash).
CQ3 Longer transit = more units alive at once: the bench (P1 / PERF-1) is re-run at W 5050 with both teams at
    `UNIT_CAP` 200: Castle `step()` median <= 10 ms Mac printed, CI assert <= 20 ms; one Pi number in the Built note.
    Client at 4x throttle, 1280x720, the busiest screen: >= 30 fps, draw calls not above the step-5 review's figure.
CQ4 Build area 13 x 14 per team: `slot_at`/`in_zone` tests for all four corners and both castle-adjacent columns;
    the U2 slot index is sized from `COLS*ROWS` (no literal 156); bots' `_free_slot` lattice reads the same constants.
CQ5 Bot seats: catalog lobby = `_grid(("West","East"), 5, fill_button=True, watch_bots=True)`; the `seats` setting
    and `fill_on_start` code are removed. Compatibility test: `castle.py` starts from (a) a new grid lineup,
    (b) a lineup whose settings still carry `seats` (room created before the deploy) and (c) an all-bot watch; none
    crash, bots sit only where the lineup put them. Bot ids/teams come from the lineup, never from the client.
CQ6 Sell: server-side checks, each a pytest: building exists and is on the seller's team, not a Bank, not already
    sold (two sells in one tick refund once), refund `paid // 2` (buy then sell never raises gold), counts against
    the existing InputLimiter. A refused sell's reason goes to that player only (fx `to`), into the HUD hint slot.
CQ7 Popover "Sell" and "Upgrade all": DOM built when the popover opens, text updated on change only (F2 rule); the
    guard test asserts the "all" entry exists for every upgradable kind (1c56ae03).
CQ8 Red circles: the monster ground ellipse and its geometry/material are deleted (not hidden); nothing added in
    its place; draw calls drop or stay the same.

## Fang map (step 5), ids FM

FM1 Size: play rectangle <= 92 x 92 m reachable. The world shrinks with it: `world` = play + 2 x buffer, buffer =
    the farthest ground point the game camera (CAM up/back/fov, widest supported aspect 21:9) can show from a hero
    standing on the play edge + 10 m, computed in a test from `CAM`, not hard-coded (camera rule: edge never
    shows). `world_min_m` 640 is retired. Heightfield <= 256^2 over the new world (<= 1 m spacing in play).
FM2 Edge walk (validator, Normal, hero walk speed, start-of-match nav incl. village): for every row/column cell
    pair on opposite play edges that are both walkable, the shortest path; median <= 30 s, max <= 36 s (detours),
    W-E and S-N. Also run at Slow and Fast (same seconds, M3).
FM3 Verb reach: one multi-source Dijkstra from every verb cell over the nav grid; max over walkable cells <= 15 s
    (owner hard rule); the 90th percentile is printed and must be <= the brief's target (suggest <= 6 s). A verb
    counts only if it is available all match: a depleting node counts only if the brief's respawn/regrow keeps it
    (or a neighbour of its kind within 15 m) available; the validator also runs with every depleting node removed
    and must still pass the 15 s max.
FM4 Density: no walkable 6 x 6 m block outside village ground and paths without a scenery or verb object (sliding
    window over the 2 m cells). The client places scenery from the map JSON only (no client-side random scatter), so
    server, validator and renderer see the same objects.
FM5 One scenery table: each kind declares `blocks_walk`, `blocks_sight`, `casts_shade`, `tris_game_lod`. Nav,
    sight (K5), shade bake (SH*) and the client read that table. A kind that casts a drawn shadow either is in the
    server shade bake or has `castShadow = false` (vampire sun damage must match what is drawn; test per kind).
FM6 Validator cost: `test_fang_maps.py` whole file <= 2 s Mac (at ~2 025 cells it should be well under). Re-baked
    shade `.bin` and client copies (`fangMap.json`, `fangShadeMask.json`, crown samples) regenerated by the tool in
    the same commit; a test checks client copies match the server map hash.
FM7 Rescaled numbers come by formula from the brief (no sim loops): COMMAND_R (30 m is a third of the map),
    sight radii and their K5 cost, torch radius, clearing/enclosure, tower ring, `herd_to_nest_m`, nest bands, gather
    rates (more income is fine), bot plan radii. T1 grid cell = largest sight radius / 2 follows automatically.
FM8 T1 re-run after the map change: `test_fang_tick_at_max_load` median printed, assert <= 20 ms; Pi number in Built.

## Fang scenery (step 6), ids FS

FS1 Draw calls (R1 re-split for the small world): terrain <= 8 chunks (was 16); trees + rocks + props <= 18
    InstancedMeshes (one per kind x LOD); rest of R1 unchanged; total <= 120 at night in the village with 12 actors.
FS2 Triangles: each new prop <= 400 tris at game LOD (grass tuft / fern <= 120); scenery on screen <= 140k;
    total <= 400k (R2). Texture: props share one <= 1024 atlas or reuse kit textures; R3 96 MB holds.
FS3 Shadows: props under 0.8 m (grass, ferns, stumps, small rocks) `castShadow = false`; shadow-pass draw calls
    <= 40.
FS4 Measurement (B1, <= 1 min): one `renderer.info` read at the densest spot by day and at night, 4x throttle,
    numbers in the Built note; FPS >= 30.
FS5 CC0 + CREDITS + /credits before deploy (S6); never touches `fang-soldier*`, `fang-vampire*`, `fang-worker`.

## Fang commands (steps 7-9, 12), ids FC

FC1 Protocol (S1 allowlist): `{t:"follow", v:[ids]}`, `{t:"unfollow", v:[ids]}`, `{t:"cmd", v:[ids], c, tgt}`.
    `v` is a list of 1-20 ints (dedup, bools rejected); `c` in {gather, hunt, build, guard, teardown}; `tgt` is
    `{id:int}` for nodes/herds/sites/buildings or `{x,y}` finite numbers clamped to play bounds for guard. Anything
    else: no-op. One act per click covers the whole selection (no per-villager acts from a box select).
FC2 Checks per villager (S2/S3, same no-op as a missing id): human side, alive, worker/soldier, in this player's K1
    live view, and either this player's follower or a free villager within COMMAND_R (rescaled) of their hero.
    Another hero's follower: refused (test). `tgt` must be known to the player (K1 live or last-seen) and of a kind
    valid for `c` (gather -> node, hunt -> herd/den beast, build -> unbuilt site, teardown -> FT1). Unknown and
    missing ids give identical replies.
FC3 Rate: follow/unfollow/cmd share the InputLimiter <= 4 acts/s per player; refused acts count. Followers per
    hero <= 20 (FO1).
FC4 Repeat-until-told jobs are incremental: "next node of the same kind" and "next unfinished site" use the T2
    grid / a per-kind resource index (no scan of all nodes or buildings per villager), run on the villager's job
    timer (I3), path requests go through PathQueue (I2b). When a node empties, its workers re-target staggered over
    >= 3 ticks. Test: 40 workers on 4 nodes that empty together, expansions within budget every tick, T1 median
    within +0.3 ms Mac.
FC5 Refusals (step 7): every server refusal sends a reason code to that player only (fx `to`), and the client maps
    every code to text in the HUD hint slot; a vitest iterates over the server's code list (exported constant, one
    source) and fails on any code without text. Reason text never depends on unseen enemy state (FO2, CL6).
FC6 Client selection (Bling reuse): pick by raycast on click only; box select projects villager positions once on
    mouseup (not per frame); selection marker = one InstancedMesh (pulse in the shader or a uniform), <= 2 draw calls
    total in R1's markers <= 6; zero per-frame allocation (vitest counts with a reused-array check).
FC7 Ready tiles: fixed grid in the bottom panel, DOM built once, tiles reused, text/class updated on change only;
    portraits from the existing icon atlas (no per-frame render-to-texture); overflow "+N"; panel size never changes
    (test with 0, 1, 20 followers). UI/DOM <= 2 ms a frame at 4x throttle.
FC8 Bots and human-hero bots use the same three acts through the same checks (no bot-only shortcut).

## Fang night, vampire bots, tear down (steps 10-12), ids FN / FV / FT

FN1 Dusk return: lit target spots come from one list of lit village cells, recomputed only when a light is built,
    lit or put out (not per villager). Villagers are re-routed staggered through PathQueue. Test: 60 unordered
    villagers at dusk, expansions <= budget every tick, all inside a lit pool within the brief's time, T1 unchanged.
FN2 "Ordered after dusk" is a per-villager timestamp compared with the dusk time; dawn restores the saved job after
    re-validating it (RO4 last bullet).
FV1 Light seen from afar is one explicit K1 rule (`light_visible(observer, light)`, distance from the brief) used
    by vampire players and vampire bots alike; the K2 leak test gains a case: a bot's target list holds only lights
    and units it saw. Bot think stays in its I3 slot; the seeded night test runs <= 5 s wall time.
FT1 Tear down: the building must be one this player placed (owner's words "my own walls and buildings"), or a
    side building whose placer has left; never the last storehouse; not while under attack is up to the brief.
    Refund = floor(half of the materials paid), paid only when teardown completes; cancelled teardown refunds nothing
    extra; build-then-teardown never raises stock (test per kind). Nav update touches footprint cells only, with
    RO4's coalesced `nav_version` bump.

## Fang cave roofs and edge arrows (steps 13-14), ids FR / FE

FR1 Inside test: the local hero's position against the nest footprints, one box test per nest per frame, only for
    nests within 20 m (or on hero move only).
FR2 No shader compile at runtime (R4): the faded roof uses a second material compiled at the load gate
    (`renderer.compile` with it attached once); fading swaps the material and drives one uniform/opacity, it never
    flips `transparent` on the shared material. The faded material keeps `castShadow` on the mesh, `depthWrite`
    false. Other players' views and server shade are untouched (test: material swap only on the local scene).
FE1 Arrows: <= 1 + 5 elements, created once and pooled; position computed per frame with no allocation; hidden
    when the target is on screen; none for vampire players.
FE2 Data: ally hero positions are a new view field sent only to human viewers on the same side, ids + x,y only
    (owner-sanctioned exception), at the existing 10 Hz. K2 leak test updated: vampire views never carry it; human
    views carry only own-side heroes and no other field from it. Village centre is static map data (no new field).

## Chonk (steps 15-18), ids CK

CK1 Bullseye: grep shows 0 `bullseye` hits in chonk.py, shop text, client and tests; static/config without the key
    doesn't break an open client (missing key ignored).
CK2 Mine placement: `x, y` via `num()` finite, in bounds; out of range or on a refused spot -> no mine, no cost.
    Refusal reasons consider only own-team mines and mines the player can see: an enemy mine in fog must not give
    a distinct "too close" refusal (oracle, C40/C47). Test: same reply with and without a fogged enemy mine there.
CK3 Dragged-enemy trigger uses the existing mine proximity check (no new all-pairs loop); test at 10 chonks + max
    mines, `step()` median unchanged within +0.2 ms Mac.
CK4 Chain: loop cut + spline run only when the path changes (not every frame), path <= 64 points, O(n^2) cut is
    fine at that size; draw <= 0.3 ms a frame for 10 chains at 4x throttle, zero per-frame allocation (reused
    buffers, `setDrawRange`). The drawn spline stays within one hook radius of the server's cut polyline (Wall cuts
    fair); the server and client loop cut share a JSON fixture and give identical points. Self-intersection test
    on >= 500 random bent paths; if the spline crosses, fall back to the cut polyline for that segment.
CK5 Return speed <= outgoing speed for every hook-speed level and catch distance (pytest table); bot drag
    reference recomputed by formula.

## Plan re-review round 2 (cto mode=plan, 2026-12-19, plan e4b0ed75): OK

All 12 changes landed in the step texts and Done means (CQ1-CQ8, FM1-FM8, FS1-FS5, FC1-FC8, FN1-FN2, FV1, FT1,
FR1-FR2, FE1-FE2, CK1-CK5). Where a step text is shorter than a line here (FC2 COMMAND_R, FN1 staggered dusk
re-route), this doc is the bar the review checks.

## Review: Castle steps 2-4 (cto mode=review, 2026-12-19; 77399463, 81f16e21, c9fe9fe8, 3255bb12, 9f758448): FAIL (CQ3 client number missing)

- CQ1 PASS: `MARCH`/`brake` gone (test_castle_pace grep test); seeded 5v5 3 min: 902 667 moving unit-ticks <= speed x
  dt + 1e-6, escorts 21 400, recalls 4 549; crowd push and shriek tests.
- CQ2 PASS: `PaceLimiter` (PACE_SLACK 1.05) with late / early / dropped snapshot vitests; march gait and VAT row removed.
- CQ3 server PASS: 200 units a side + 360 buildings, median 2.20 ms Mac (assert <= 20 ms); Pi number at deploy
  (deployer, from the live pod). CQ3 client FAIL: no 4x-throttle fps / draw-call number for the updated bench scene.
  With W 5050 one screen shows about half the map, so more of the 400 units are on screen than on the 5-screen map.
  Fix (game-dev, <= 1 min): run the P1 bench page (castleBench, 360 buildings, 400 units) with the M2 harness, 4x
  throttle, 1280x720, dpr 2: >= 30 fps, draw calls <= the step-5 review figure; record both in the Built note. Only
  if under 30 fps: cap the units drawn per frame (frustum + LOD per PERF-1), not the sim.
- CQ4 PASS: 13 x 14 from the edge, castle cells refused, corners and castle-side columns tested, 180 slots, bot
  lattice = slots, bench 360 buildings.
- CQ5 PASS: `_grid` seat lineup; test_room starts with settings {}, seats 2/10/"junk"; all-bot watch test;
  test_v2_lobby extended. No `fill_button` (documented: Start's auto-fill would undo an uneven split): accepted.
  Deploy order: matchmaker-backend before arcade-backend (old matchmaker refuses the `every_team` layout).
- CQ6 PASS: test_castle_sell: Bank refused with `nosell` to the seller only, half of paid per kind and level, three
  sells never raise gold, double sell pays once, owner only, sell values only in own rows.
- CQ7 PASS: guard vitest "popover keeps 'Upgrade all' for every kind, at every level"; Sell chip via the popover.
- CQ8 PASS: the team ring ellipse deleted from castle.ts (vitest asserts absent); the remaining `drawUnit` ellipse
  is the grey drop shadow of the pre-sprite fallback, not a team circle.
- Gun 90 dmg (9f758448): balance, no perf impact (single target, splash 0). Nit: castle.py line 18 comment still says
  "12 x 13". Unrelated: test_fang_botplan timing 5.29 ms is a Fang item, not a Castle gate.
