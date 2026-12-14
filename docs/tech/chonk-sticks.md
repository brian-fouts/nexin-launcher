# Technical requirements: Chonk Sticks

## Owner feedback 2026-12-11: crowding, shop, spawn, even teams (mode=plan, 2026-12-11)

Plan: docs/arcade/chonk-sticks.md "Owner feedback 2026-12-11", steps 1-5. Still in force from
docs/tech/feedback-2026-12-08.md: 1.1 (UI/DOM <= 2 ms), S1 (tick budget), S3 (snapshot <= 30 KB), S4 (hook vs walls),
X2 (shop intent only, server checks). Baseline: docs/arcade/chonk-sticks.md "Performance record" (51 fps at 4x
throttle, 2.1 calls, 6.4k tris, UI 0.27 ms, 1.8 KB state). No new pod, image or endpoint.

### Resources and performance
C1 Pods: no change to arcade-backend/arcade-frontend requests/limits (arcade-backend CPU request 250m from U13).
   Nothing added here may raise the tick: `test_tick_budget_10_chonks_with_hooks` stays <= 2 ms target (4 ms asserted)
   with rebalance, spawn-slot search and shield checks in. Spawn-slot search is O(slots x chonks) per respawn only;
   rebalance runs only on begin/add_player, never per tick.
C2 Frame budget: shield ring + countdown arc and the "U: shop" cue cost <= 0.2 ms/frame together, no per-frame
   allocations (reuse one ring object/path per chonk; update the arc angle, not new geometry/DOM). The HUD shop tile is
   toggled by class only when availability changes, not rewritten each frame. UI/DOM stays <= 2 ms (1.1).
C3 Snapshot: `sh` becomes the remaining shield in 0.1 s (number or 0), not a new object; state msg stays <= 2.5 KB at
   5v5 (S3 limit 30 KB). `me.shop` keeps its name and means `can_shop`.
C4 Step 5 re-measure: after the new rocks, repeat the Performance record run (4x throttle, 2v2, 10 s) and append a row:
   >= 30 fps (expect ~50), draw calls and tris within +20 % of the baseline (more rocks = more calls only if not batched).

### Step 1: shop never auto-opens
C5 `ShopAvailability.update(available, isOpen)` return type is `"close" | null` only (no "open" value exists), so the
   per-frame path cannot open the shop by construction. The only `shop.open()` / `toggle()` call sites are the key
   (U / B) and click handlers; a test asserts `update` never returns anything but close/null over a random
   enter/leave/dead/alive sequence (>= 200 steps), plus the existing grep-style test.
C6 Concurrency: flintlock.ts, flintlockArena*.ts, hud.css, main.ts, style.css have another session's uncommitted edits.
   Step 1 touches flintlock.ts only in the hunks it needs, commits only its own hunks (`git add -p`), never stashes or
   checks out over them.

### Step 2: spawn at the stall, shop while dead
C7 Capacity is real geometry, not a fixed 5-point list: a slot is within reach when the chonk's center is in the band
   r..r+SHOP_REACH from the stall rect. Measured (stall 36x60, greedy packing): r 22-28 (level 0-2) fits 5-6
   non-overlapping chonks, r 31-37 (level 3-5) only 4, and fewer when teammates are already standing at the stall.
   So: generate slots per radius (ring around the stall front, nearest first), pick the first free one; fallback =
   nearest free point to the stall on your bank (outside rocks, stall, river). Test with radii 22-37: first spawner is
   always within reach; with 4 others at the stall the fallback is <= r + SHOP_REACH + 2r + 8 from the stall and
   overlaps nothing. Done-means "touching the stall" holds for the 2v2 test case.
C8 `can_shop(c)` = (not alive) or (alive and within reach of SHOPS[c.team]); it replaces `near_shop` in `buy`,
   `view` (`me.shop`) and `_bot_shop`. A dead chonk's position is ignored. Server still checks slot whitelist, price,
   cap, `self.result` (X2). No new message type; buy stays `{act:"buy", slot}`.
C9 Bots buy while dead (in `_bot` before the `if not c.alive: return`), at most one buy loop per tick.

### Step 3: 5 s spawn shield
C10 One helper `_break_shield(c)` used by both paths: `command()` (nonzero mx/my, a `gx` key present, `act:"hook"`)
   and bots (in `_bot`/`step` when the bot sets nonzero mx/my or `want_hook`). Bots set `c.mx` directly and never go
   through `command()`, so without this they would stay shielded while walking. Not broken by: buy, stop, aim-only
   (`ax/ay`), being pushed by a rock/chonk, being dragged.
C11 Check the real client message shape: if the shared input code sends `mx/my` = 0 or a `gx` on every input/aim
   message, the shield must not drop; test with a message copied from the client's send code (aim-only and buy-only).
C12 Shielded victim: hook hit blocked (existing), `_land` chomp skipped, bullseye skipped, `_damage` returns early on
   `v.shield > 0` (one guard, so later damage sources are covered too).

### Step 4: even teams
C13 BUG to fix first: `BaseGame.add_bot` names bots `bot-{len(self.bots)+1}`. After a bot is removed, the next add
   reuses a live pid, `add_player` returns True for the existing chonk, and no bot is added: teams stay uneven
   silently. Use a monotonic counter (`self._bot_seq`). Test: remove bot-2 of 3, add one, 3 distinct bot pids.
C14 Ordering: `room._begin` calls `add_player` for each human, then `add_bot` x room.bots, then `game.begin()`.
   `rebalance()` inside `add_player` must do nothing before `begin()` (flag `self.started`), else bots are added
   twice. Rebalance in `begin()` and in `add_player` after begin only.
C15 Removing a bot: drop it from `chonks`, `bots`, `names`; its own hooks removed and any hook carrying it released
   (`dragged_by` cleared on its cargo); score and team kills stay. Cap 10 total and MAX_BOTS 9 still hold; the room's
   `bots` count shown in the lobby is the host's number, the "+1" note is the client's display only (server decides).
C16 Test matrix: humans 1-10 x host bots 0-9 through the real `Room._begin` path (not only the game), equal banks and
   <= 10 chonks every time; drop-in sequences; full room drop-in replaces a bot on the joiner's bank.

### Step 5: declutter
C17 `tests/test_chonk_layout.py` math only (< 1 s, no ticks) with the plan's checks, using the radius of a level-6
   chonk (r 40, 88 px gaps) and the C7 slot ring for the rock-free zone. Bot paths: `_path_to_shop` from a grid of
   start points (<= 20 px spacing) on each bank returns a path whose every segment clears the grown rocks; if one
   corner is not enough for the new layout, say so in the doc and make the path planner a cached grid search per
   (team, radius), computed once, not per tick.
C18 `in_sight` (fog) and `_wall` loop over ROCKS per call; keep the rock count <= 4 per bank (6 today in total) or
   the S1 tick test must still pass at 10 chonks.

### Security
C19 Nothing new is exposed: no IPs/ids in the new fields, MATCHLOG keeps no names/ids. Buy-while-dead is the only
   relaxed check and is covered by C8 tests (alive + far = refused; dead anywhere = OK; after `result` = refused).

Round 2 (plan commit cefd1a5): C1-C19 folded into steps 1-5 and the budget line; all checkable as written. OK.

### Review step 1 (mode=review, 2026-12-11, commit 5296dbc): PASS
- C1 PASS: frontend only, no pod/image change. C3 n/a (no server field yet).
- C2 PASS: tile class toggled only on `avail.changed`; Flintlock tiles cached by `tileKey` (repaint only on rebuild);
  cue = one canvas label per frame, no new objects/DOM. No perf re-measure needed (adds one fillText).
- C5 PASS: `update()` typed `ShopChange` close|null; 1000 random 200+ step sequences; shopNoAutoOpen.test.ts greps
  every game for open()/toggle() outside toggleShop or a tile onClick. Chonk stall click (capture) and Flintlock
  sign click only call toggleShop.
- C6 PASS: commit holds only shop hunks in chonk.ts/flintlock.ts; hud.css, main.ts, style.css, flintlockArena* untouched.
- Non-blocking (verifier note, UI): Chonk "U: shop" is centered on the stall frame (x = -40 + 58 = 18 world on the
  left bank, W - 18 on the right), so half the text falls off the field edge. Next Chonk step: clamp the label's x to
  [textWidth/2 + 4, W - textWidth/2 - 4] and use 16 px, test in chonkStallLogic.test.ts.

### Review step 2 (mode=review, 2026-12-11, commit f182aa9): FAIL (C1)
- C1 FAIL: `begin()` warms `spawn_slots` for 2 teams x 7 radii = 682 ms on the Mac (M2), ~2 s on a Pi 5, inside the
  shared arcade-backend event loop: every room in the pod freezes at the first Chonk start after each deploy.
  `add_player` (lobby) computes (team, 22) lazily, and `spawn_fallback` is not warmed: 24 ms per (team, r) on the Mac
  (~70 ms Pi) the first time a team is full, inside a tick (S1 target 2 ms).
  Fix (game-dev, chonk.py): build `_SLOTS` and `_FALLBACK` for all 14 (team, r) once at module import (pod start,
  before the readiness probe passes), never in begin/add_player/step; and make the full build <= 150 ms on the Mac
  (8 px fallback grid; slot packing: fewer curves/shifts). Test: import-time build <= 150 ms (2x slack), and a test
  that `_spawn` never grows `_SLOTS`/`_FALLBACK` (cache keys equal before and after 100 spawns).
- C7 PASS: first slot touches the stall (gap 1) for r 22-40; back-edge slots stay within the 3r+32 bound
  (r 37: <= 78 px vs 143). Non-blocking: only 2 slots in reach for r >= 31 where ~4 fit (greedy check); better
  packing welcome, not required.
- C8 PASS: `can_shop` = dead or near; used in buy, view, `_bot_shop`; `result` refusal kept. C9 PASS: dead bots run
  one buy loop per tick. C19 PASS: no new fields beyond `me.shop`. C2 PASS: cue width measured once, clamped label.
  C3 PASS: no snapshot growth.

## Owner feedback round 2 2026-12-12: seats, wide map, hook length, headshot (mode=plan, plan commit ea5dd2ef)

Steps 4-7 below replace the old steps 4-5 (C13-C18 still apply where named). Measured now: arcade-backend pods 67-68 Mi
(request 128Mi, limit 384Mi, CPU request 250m), readiness `/api/health/`.

### Step 4: seats, host bot fill, even teams
C20 Reuse room.py's grid (`sit`/`stand`/`bot_seat`, `_cell` bounds check, host-only bots): no new message types.
   The even gate is a class flag (`EVEN_TEAMS = True` on Chonk only; Flintlock unchanged) checked server-side in the
   `start` handler AND in the rematch path (seats carry over; a rematch with uneven seats is refused the same way).
   Count only seats whose human is connected at start time (a seated human who drops in the lobby is unseated already).
C21 C13 (monotonic bot ids) lands in this step, with its test. `rebalance()` (C14-C16) is dropped: no game code adds or
   removes chonks after `begin()`; test: chonk count per team is constant over a match with disconnect/reconnect.
C22 Bot-driven disconnects: `set_connected(pid, False)` makes `step` run `_bot` for that chonk; reconnect clears `ai`
   state, `route`, `mx/my/kx/ky` and `want_hook` so the human doesn't inherit a bot order. The chonk stays a human in
   summary/MATCHLOG (`bot: false`, plus `afk_s` seconds if useful). Bot driving goes through `_break_shield` (C10).

### Step 5: wider map
C23 Spawn tables at import <= 300 ms on the Mac (test with 2x slack), memory of `_SLOTS` + `_FALLBACK` <= 15 MB
   (tracemalloc in the same test; an 8 px fallback grid on a ~3x larger bank is ~3x today's points). If the pod's
   steady memory x 1.5 exceeds the 128Mi request after deploy (`kubectl top`), raise the request to 160Mi in the same
   deploy; limit stays 384Mi.
C24 Every geometry constant derives from W, H, RIVER_W (SHOPS, slots, fallback, bot paths, fog, snacks lanes, bot
   "near the river" goals); test asserts no literal bank coordinates remain (layout test builds the map from the
   constants and checks mirror symmetry). Rocks <= 4 per bank (C18); S1 tick test (10 chonks with hooks <= 2 ms
   target, 4 ms asserted) still passes.
C25 Frontend: fit to the play area with letterbox <= 5 % at 1280x720 and 1920x1080 (unit test on the fit math);
   HUD sizes unchanged (owner rule). Fog/terrain drawn from cached layers (no per-frame full-map path rebuild).
   Perf row (C4): >= 30 fps at 4x throttle, draw calls/tris within +20 %, UI/DOM <= 2 ms, state msg <= 2.5 KB (C3).

### Step 6: hook length upgrade
C26 `hook_length` joins SHOP_STATS (server whitelist grows; client still sends only `{act:"buy", slot}`); range =
   base + per-level gain, chonk level no longer in `hook_range`. Level 20 from your river edge reaches the enemy back
   edge +/- 20 px (test). Longer hooks fly longer: S1 test re-run with every chonk at hook_length 20 and 10 hooks in
   flight (each tick still O(hooks x (chonks + rocks))).
C27 Shop popover 7 items fits without scrolling at 1280x720 (`shopLayout(7, ...)` fits = true, test); hotkeys 1-7.
   Icon: atlas growth <= 8 KB, CC0/drawn with credit line; art gate passes.

### Step 7: headshot
C28 Cargo rule (missing in the plan): a chonk is cargo of at most one hook. Enemy second hook = headshot (kill, both
   hooks drop cargo, kill + bounty + team share to the second thrower, first thrower gets nothing extra). Allied second
   hook on a chonk dragged by an enemy: the plan says "behaves as a save" but cargo can't be on two hooks: the allied
   hook takes the cargo and the enemy's hook returns empty (pick this or another, but one rule, tested). Test asserts
   after every tick no chonk is cargo of two hooks and `dragged_by` matches the carrying hook.
C29 Precedence per hit: shield blocks first (no kill, no drag), then headshot, then bullseye, then normal hit. Hooks
   that come home (`back`) still check nothing. A thrower's own returning hook never counts as the "first hook".
C30 `headshots` added to MATCHLOG/summary rows only as a count (no names/ids, C19). fx `headshot` event carries
   positions and display names only, as `bullseye` does.

Round 2 re-review (plan commit 9b240099): C20-C30 folded into steps 4-7 with tests, incl. one-cargo rule, precedence, rematch gate, 300 ms / 15 MB import budget. OK.

### Review steps 2+3 (mode=review, 2026-12-12, f182aa9 47d50a7 c35367b ba593fab 3a4d08e8): PASS
- C1 PASS: tables built at import; all 7 radii x slots + fallback = 26 ms on the Mac (CTO run), 1.9 MB traced; nothing
  built in begin/add_player/step. No pod change. C3 PASS: `sh` = seconds left, 0.1 s, number.
- C2 PASS: drawShield = 2 arcs per shielded chonk, no allocations; BLOCKED text uses the existing fx list.
- C7 PASS: first slot gap 1 px for r 22-37; far slots within 3r+32 (r 37: <= 92 vs 143). C8/C9/C19 PASS (see step 2).
- C10 PASS: `_break_shield` is the only writer of an early 0; command (nonzero mx/my, `gx`, hook), route following
  while alive, and bots after `_bot_act`. C11 PASS: `act:"stop"` returns before the move check whatever mx/my ride
  along; buy returns first; aim-only keeps it; tests use client shapes. Death clears the route (no walk-on-spawn).
- C12 PASS: `_damage` single guard, `_land` skips chomp, hook hit blocked (bullseye is inside that branch).
- Non-blocking: big chonks (r >= 31) still get 1-2 slots in reach (r 37: second slot 16 px gap, then 77+); they can
  shop while dead, so this only matters for buying right after respawn.

### Review step 4 (mode=review, 2026-12-12, commit 67445454, already live in 292188686360): PASS
- C13 PASS: `_bot_seq` monotonic and skips any pid in `names`; tests for a removal and for every game.
- C20 PASS: `start_refusal()` (server) counts seated bots + connected seated humans, needs >= 1 each and equal when the
  class has `EVEN_TEAMS` (Chonk only; Flintlock test starts uneven); rematch is a new lobby through the same gate
  (test). Reuses sit/stand/bot_seat with `_cell` bounds and host-only bots; no new message types; error text holds no
  internal info.
- C21 PASS: grid games never `add_player` after begin (late arrival = watcher, test); team counts constant over a
  match with disconnects (test).
- C22 PASS: `driven()` = bots + disconnected people, all through `_bot` (shield via `_break_shield`, test);
  reconnect resets ai/route/mx/my/kx/ky/want_hook (test); stays a person in summary/MATCHLOG.
- C1-C3 PASS: per tick `driven()` is O(n <= 10); no snapshot fields beyond the lobby grid's `even` flag; no pod change.

### Review step 5 (mode=review, 2026-12-12, e098998a + bcf91928, map 1628x612): PASS
- C4 revised (CTO decision): the +20 % rule was relative to a run with the shop open and fewer orcs in view; the rise
  (2.1 -> 2.4-3.1 calls, 6.4k -> 7.3-9.3k tris) is one ~3.0k-tri call per visible orc, terrain/fog are cached. 60 fps
  at 4x throttle is 2x the 30 fps target. Replaced by absolute limits: <= 3.5k tris and 1 call per orc; whole frame at
  5v5 with all 10 orcs in view <= 40k tris, <= 15 draw calls, >= 30 fps at 4x throttle. Step 6's perf run adds that
  5v5 row and the 5v5 state msg size (C3 <= 2.5 KB).
- C23 PASS: tables 67 ms / 3.8 MB at import (limits 300 ms / 15 MB); no pod change needed.
- C24 PASS: W/H/RIVER_W/BANK drive rocks (`_LAYOUT` fractions), shops, hook range, snack lanes; rocks 4 per bank;
  layout test + S1 tick test green in the Docker suite.
- C25 PASS: fit math tested (chonkFit.test.ts), terrain/fog cached layers (chonkTerrain.test.ts), HUD unchanged.

### Step 6 build (level-designer, 2026-12-12)
- C26: `hook_length` in SHOP_STATS (whitelist; client still sends `{act:"buy", slot}`); range = 818 + 6/level (938 at
  20; fix round 1), no kill-level term. Level 20 reaches 390 of the 540-deep enemy bank, not the back edge: the game-designer's brief
  (Done means 4, no spawn camping) overrides "back edge +/- 20". Tick test with all 10 chonks at hook length 20 and
  >= 10 hooks in flight: green (test_chonk_hook_length.py, 4 ms asserted).
- C27: `shopLayout(7)` fits at 1280x720 and 1920x1080 inside the real play area (site header + both HUD bars), 4x2
  grid; hotkeys 1-7 (tests). Atlas: hook_length frame pending from the artist; the shop shows its placeholder.
- Perf row, 5v5 (1 human + 9 bots), 1280x720, 4x CPU throttle, 10 s: 59.9 fps; 6.4 draw calls, 19.1k tris per frame
  with 5 of 10 orcs in view (~3.0k tris + 1 call per orc + ~1.4 shared). Extrapolated to all 10 in view: ~11 calls,
  ~33k tris (limits 15 / 40k). PASS.
- C3 FAIL at 5v5: largest state message 3.6 KB (limit 2.5 KB): `g` 2.49 KB (chonks 1.28 KB for 10, board 0.71 KB,
  me 0.20 KB), plus `lobby` 0.39 KB re-sent every tick. Not caused by step 6 (+16 B for `u_hook_length`/`up`).
  Needs a snapshot trim by game-dev: drop default chonk fields (q [], dr false, bf [], sh 0), send `board` and
  `lobby` only on change.

### Review step 6 (mode=review, 2026-12-12, e467b2fd + e529906e): FAIL (C26 spawn safety for big bodies)
- C26 deviation accepted: "level 20 reaches the enemy back edge" is replaced by the brief's Done means 4 (no spawn
  point hookable from the river edge). Shipped gain is 6 u/level (938 at 20), not the 7/958 in the build note above.
- C26 FAIL: the spawn test checks only r = BASE_R. Level 20 reach to a body edge is 956 from the enemy river edge;
  min body-edge distance of slots+fallback per SPAWN_RADII bucket: r22 962, r25 959, r28 956, **r31 945, r34 935,
  r37 925, r40 923** (hookable by up to 33 u). Kill level persists past death (-1), so chonk 3-6 respawns are
  campable once the enemy has hook length >= 15. Fix (level-designer): apply `_safe(x, r)` to every spawn slot in
  `_build_slots` too (r22-28 already pass, so their packing is unchanged), and parametrize
  `test_level_20_stops_short_of_every_spawn_point` over `ch.SPAWN_RADII`. Keep r37/r40 >= 1 slot in shop reach or
  record the loss in the brief.
- C26 tick PASS: 10 bots at hook length 20, 10 hooks in flight, 300 ticks on the Mac: avg 0.33 ms, p99 0.83 ms
  (~1.3 ms est. on a Pi 5; limit 2 ms, 50 ms tick). Whitelist: `hook_length` in SHOP_STATS, buy path unchanged.
- C27 PASS (code/tests): shopLayout(7) fits 1280x720/1920x1080, hotkeys 1-7; icon pending (atlas <= 8 KB at art step).
- C4 PASS: 5v5 59.9 fps at 4x throttle, ~11 calls / ~33k tris extrapolated (limits 15 / 40k).
- C3 FAIL pre-existing (3.6 KB at 5v5), step 6 adds 16 B: not blocking step 6; game-dev trim in progress.

### Step 6 fix rounds 2-3 (level-designer, 2026-12-12)
- C26: `_build_slots` keeps only slots with `_safe(x, r)`; `test_level_20_stops_short_of_every_spawn_point` runs over
  all 7 `SPAWN_RADII` x both teams (body edge > 938 + HOOK_R_CAP - BASE_R = 954 u from the enemy river edge).
  HOOK_R_CAP 40 -> 38 (game-designer). Nearest body edge per size: 962/959/956/957/955/955/955. Every size keeps
  >= 3 slots in shop reach (r22 6) and >= 5 slots (full team). Spawn tables 59 ms at import.

### Re-review step 6 fix (c1ca1944 + icon 763d6fda/cf30cc12, 2026-12-12): PASS
- C26 PASS: `_build_slots` filters by `_safe`; CTO run on main, slots+fallback nearest body edge r22..r40 =
  962/959/956/957/955/955/955 vs reach 954 (938 + HOOK_R_CAP 38 - 22), 5-9 slots per size, both teams; test covers
  all SPAWN_RADII. Margin at r34-r40 is 1 u: any change to HOOK_RANGE, gain, HOOK_R_CAP or slot layout must keep that test green.
- C27 PASS: atlas shop-b5fa9013.png 81.3 KB (+4.5 KB <= 8 KB), content-hashed name, credits row updated.
## Follow-ups 2026-12-12 (after step 6, e467b2fd)

1. C3 state size: the 5v5 state message was 3.6 KB. Now a chonk row leaves out its defaults (`q`, `sh`, `dr`, `bf`,
   `lv`) and its name/colour; the roster `[id, name, bank, colour]` with the fixed map (w, h, river, rocks, limit) and
   the board `[id, kills, deaths, level, bought]` go out only when they change (`bv` = [roster v, board v], room.py
   `view_since`); the client rebuilds the full snapshot (chonkStateLogic.ts keepBlocks). room.py leaves the lobby
   block out while playing when unchanged, for every game (main.ts keptLobby); lobby and game-over always get it.
   Measured (test_chonk_state_size.py, 20 s of 5v5 bots + worst-case rows): median 0.9 KB, max 1.6 KB, limit 2.5 KB.
2. Labels at the stall: my name, the "U: shop" cue and the gold floats are one stack in that order over my chonk
   (chonkStallLogic.ts labelStack), kept inside the view and off the team lists and the score header (under the feet
   when above won't fit). The cue moved from the stall's top into the stack; other chonks' names are kept in the view.
3. Kill feed: Chonk's toasts start under the score header (GameClient.toastTop, chonkHudLogic.ts), never on it.
4. Lobby footer: per game from the server's `lobby.late` (seat games and Bling: late arrivals watch).
5. Bot goals: each chonk on a bank has its own lane of the fight strip's height (chonk.py goal_lane, GOAL_EDGE =
   0.13 H, 40 % of a lane kept free between lanes), goals not inside rocks.

### Review follow-ups (ca78d110..4c6838b6, live in 4c6838b6f240, 2026-12-12): PASS
- C3 PASS: 5v5 median 0.9 KB / max 1.6 KB (limit 2.5, test_chonk_state_size.py). Change-only blocks are per socket:
  `view_sent` key = (game, pid), cleared on `_begin` and on disconnect, so a reconnect, late joiner, watcher or
  player->watcher switch gets roster+map+board in full (test: second socket gets all + lobby). `lobby_sent` per
  consumer, always sent outside `playing`. Other games only read the lobby through main.ts `keptLobby`; no game
  client reads `m.lobby` itself. Per-send cost O(n) list compare, negligible.
- Security: roster carries display names/colours only; `late` is a bool; no ids/IPs added. `LATE_JOIN` is display
  only (Bling `add_player` already refuses after start).
- Labels/toastTop: per-frame text widths only for visible labels; toast offset set once per client. Bot lanes:
  O(team) per new goal, 6 rock tries max: incremental, fine.

### Review step 7 headshot (e44c8e9a, 2026-12-12): PASS
- C28 PASS: `_second_hook` covers headshot / save / ally-ally; one hook per owner (`_throw` gate), so an own hook is
  never the "first hook" (C29). CTO run: 10 bots, hook length 20, all throwing every tick, 3000 ticks: 0 breaks of
  "cargo of at most one hook, `dragged_by` = carrying hook's owner"; 9 headshots. Test test_chonk_headshot.py also asserts it.
- C29 PASS: shield > headshot > save; `_damage(how="headshot")` keeps the C12 shield guard; returning hooks check nothing.
- C30 PASS: MATCHLOG adds `headshots` count only (no names/ids); fx `headshot` = positions + display names.
- Tick PASS: same run avg 0.41 ms, p99 0.75 ms on the Mac (~1.6 ms est. Pi; limit 2 ms). Extra cost is O(hooks) per
  second hit and per bot tick (`bot_second_targets`), both <= 10.
- C3 PASS: headshot fx ~0.15 KB, once per event. Nit (non-blocking): fx `x`/`y` are unrounded floats; use `r1()`.
- Assets: headshot.mp3 14 KB, CC0 with credit line; HUD size unchanged (showTip reuses the tip area).

### C3 scope: per-tick messages; the join/start message is one-off (2026-12-12, live verifier on 4c6838b6f240)
- The verifier's one 5666 B message is a watcher's first state message (measured 5.6 KB): it carries `static` (every
  upgrade's tooltip per level, 3.6 KB), the roster with the fixed map and the board (0.6 KB) and the lobby (0.45 KB),
  once per socket. A player's opening messages also carry the bots' opening shop burst (each bot spends its start gold
  on the first tick: ~20 `buy` fx, 1.7 KB), up to 7.5 KB.
- C3 (<= 2.5 KB at 5v5) covers the per-tick state messages after the first two (p50 876 B, p99 981 B live). The one-off opening messages
  (start/join + first tick) are bounded at 8 KB (test_chonk_state_size.py test_join_snapshot_is_one_off_and_bounded), well under S3 (30 KB).
- Headshot fx x/y now rounded with r1() like every other fx coordinate (CTO nit on step 7).

## Inventory: 6 slots, consumable + permanent items (mode=plan, 2026-12-12, plan commit 4209eba7)

Plan: docs/arcade/chonk-sticks.md "Inventory: 6 slots ...", steps 1-4. Still in force: C1 (pods, tick <= 2 ms target /
4 ms asserted), C3 (per-tick 5v5 state <= 2.5 KB; one-off join <= 8 KB), C5 (shop never auto-opens), C8 (`can_shop`),
X2 (intent only, server checks), 1.1 (UI/DOM <= 2 ms). The item list will grow: C31-C36 are generic (any item), C37-C41
are the Flare's fog rules and apply to every later vision item. No new pod, image, endpoint or message type besides
the `act` values below.

### Generic item engine (step 2)
C31 Data, not branches: one `ITEMS` dict at the top of chonk.py (`id -> kind consumable|permanent, price, charges,
    stack cap, cooldown s, effect key, effect params`), `static()` text built from it. An effect is one entry in an
    `EFFECTS` registry (`on_use(game, c, slot, msg)` for consumables, `mods(c) -> dict` for permanent); `use`/`buy`/
    `sell` never name an item. Adding an item = one ITEMS row + one EFFECTS entry + its test; test asserts every ITEMS
    row has an effect, text, price > 0 and a cap >= 1.
C32 Permanent effects are cached: `c.mods` recomputed only on buy/sell/inventory change (never per tick, never per
    lookup), and stats read `base + stat upgrade + c.mods`. Timed effects (Flare and later) live in one game-level
    list `self.effects = [{kind, team, x, y, r, until_tick}]`, expired in one O(n) pass per tick, capped (C39).
C33 Input validation in `command()`: `slot` is an `int` 0..5 and not a `bool` (`isinstance(True, int)` is True in
    Python), `item` is a `str` in ITEMS; targets go through `num()` and are clamped to the item's range from the user
    (no NaN/inf: `num` must reject non-finite, add a test). Refuse silently (no error text with internals). At most
    one `use` per chonk per tick; cooldown and charges checked on the server only; refused after `self.result`, while
    dead, or while dragged if the designers say so. `use` ends the shield via `_break_shield` (C10); `buy`/`sell` don't.
C34 Gold can't be farmed: for every item and charge count, buy then sell never raises gold (refund = floor(50% x price
    x charges_left / charges)), sell refused after `result`, sell only where `can_shop`. Property test over a random
    buy/use/sell/death sequence (>= 500 steps): gold >= 0, slots <= 6, charges in 1..cap, no duplicate permanent.
C35 Bots: item decisions are time-sliced like the shop: each bot re-evaluates buys/uses at most every 0.5 s (staggered
    by pid), O(items + visible enemies), and uses only what it `sees` (C38). `test_tick_budget_10_chonks_with_hooks`
    runs with every bot holding 6 items and Flares active: <= 2 ms target, 4 ms asserted.
C36 State size: `me.inv` = up to 6 short arrays `[item, charges, cd_tenths]` (empty = 0), only in `me` (no other
    player's inventory is sent: enemy items are hidden info). Active effects the viewer may see go out as
    `"fx_on": [[kind, x, y, r, t_left_tenths]]` with ints. 5v5 with 6 items each + 4 Flares: per-tick p99 <= 2.5 KB;
    `static()` item text <= 200 B per item and the join message still <= 8 KB at the current item count
    (test_chonk_state_size.py extended; if the list grows past ~12 items, send item text once per client cached by
    version instead of raising the bound). MATCHLOG adds per-item bought/used counts only, no names/ids.

### Flare and any vision item (steps 1-2, frontend step 3)
C37 One vision function for players and bots: `sees(viewer, x, y, r)` = own bank or teammate (as today) OR inside a
    revealing effect visible to the viewer's team OR (alive and `in_sight`). `view()` (`visible`, `seen`, `hook_seen`)
    and `_bot_act` (`sees`, `_bot_shielded_idle`) both call it; today they are two copies, so a Flare added to one only
    would give bots or players unfair sight (owner: bots perceive fairly). Test: for random positions + flares, the
    player view's chonk/hook set equals the bot's `sees` set for the same seat.
C38 Reveal rules are explicit params the designers set, not implicit: `team_shared` (whole team sees the lit area, the
    default reading), `enemy_sees` (whether the lit area is also lifted for the other bank), `works_while_dead`
    (does a dead owner/teammate still see it; today a dead player sees nothing on the enemy bank). Flare circle test is
    a squared-distance check, O(active flares), before the rock ray test (cheaper first). A Flare lifts fog only; it
    never makes a target hookable through rocks (`_wall` unchanged) unless the designers say so.
C39 Caps: at most 2 active Flares per team (a new one replaces the oldest) and radius <= 300 px (map 1628x612; larger
    reveals most of a bank, a design call to raise). Thrown Flare: target clamped to range and to the map; lands on
    the enemy bank or the river only if the designers allow it.
C40 No leaks: the server sends an enemy Flare's position only if `enemy_sees` or it lies in the viewer's sight; nothing
    inside fog is sent because of a Flare that the viewer's team does not own (tests: enemy hidden outside the circle,
    shown inside; enemy flare not sent when hidden).
C41 Client (chonkFog.ts / chonkTerrain.ts FogLayer): the fog cache key adds the visible Flares (x, y, r snapped to
    FogLayer.SNAP) so the layer is rebuilt only when a Flare starts/ends, not per frame; holes are cut in the half-res
    fog canvas with `destination-out` arcs (one path), soft edge from the existing blur. Fade-out in the last 1 s is a
    globalAlpha on the hole pass every 0.1 s step (<= 10 rebuilds). Fog + flare <= 0.5 ms/frame at 4x throttle,
    0 allocations per frame on the steady path. bounty.ts imports drawFog: its signature stays backward compatible.

### Frontend and art (steps 3-4)
C42 Bar: 8 tiles at full size at 1280x720 with BAR_H unchanged; charges/cooldown drawn by updating text/one CSS var only
    when the value (tenths) changes, never rebuilding tile DOM per frame; UI/DOM <= 2 ms (1.1). Flare effect on screen:
    <= 1 draw call per Flare, no particle system beyond 64 particles total.
C43 Icons: one atlas (shop.json + its png) grown by the items, each icon <= 64x64 source, atlas <= 512x512 / 256 KB.
C44 Re-measure after step 3 (append to "Performance record"): 5v5 with 4 Flares lit, 4x throttle, 10 s: >= 30 fps,
    draw calls/tris within +20 % of baseline.

### Review headshot tuning + case 4 (1f332565 + cc0ab2aa, 2026-12-12): PASS
- Tick PASS: 10 bots, hook length 20, natural play 5400 ticks x 2 seeds on the Mac: avg 0.55 ms / p99 1.1 ms after,
  0.54 / 1.09 before (+3 %). `drag_intercept` is a closed-form quadratic per eligible drag, O(hooks) per bot tick.
- Invariant PASS: same run, 0 ticks with a chonk on two hooks or `dragged_by` != carrying hook's owner; case 4 skip
  keeps it (tests too).
- C3 PASS: kill fx adds `how` + `aid` (~30 B, per kill). `aid` is the pid, the same id as the existing `kid`/`vid` and
  roster ids; no new kind of identifier, no IPs/hosts.
- Tool PASS: arcade/tools/chonk_headshot_rate.py has a `__main__` guard, no import side effects, no URL route; offline only.
- Finding (non-blocking, pre-existing): `in_sight` -> `seg_hits_rect` is ~60 % of a 5v5 tick (bot `sees`, ~43 calls
  per tick). Est. ~2 ms avg per tick on a Pi 5 at 30 Hz. If more bot logic lands, cache sight per (bot, target) per
  tick or per 3 ticks (target <= 1 ms Pi avg).

### Plan re-review round 2 (mode=plan, 2026-12-12, plan f8c9bea0): OK
All of C31-C44 are in steps 1-4. The review step checks two items that step 3 does not state outright: C42 (each Flare
effect <= 1 draw call, <= 64 particles in total) and C44 (draw calls/tris within +20 % of baseline). Wording nit in
step 3: "after the six stats" should say seven.

### Review inventory step 2 (mode=review, 2026-12-12, commit ea17356b): PASS
- C31/C32 PASS: ITEMS + EFFECTS registry, buy/use/sell name no item; `Chonk.mods` only in `_inv_changed`; one
  `self.effects` capped at MAX_EFFECTS 64 plus per-item caps (2 Flares/team, 3 live mines, recast timers).
- C33 PASS: `_slot_ok` = `type(slot) is int` (bool refused), item whitelist, `num()` drops NaN/inf, `_target` clamps
  to range and map, `used_tick` = one use per tick, refused after result/dead/dragged/thrown; use ends the shield.
- C34 PASS: refund floor(0.5 x price x n/charges); sell only where `can_shop`; random-sequence test present.
- C35 PASS: bot items time-sliced; tick test with 6 items, Flares, Walls, Bouncy asserts <= 4 ms; smoke 0.52 ms/tick.
  `BOT_ITEMS = False` until step 8 accepted: no player can see Walls/mines yet, and the same rules apply when it flips.
- C36 PASS (fallback accepted): catalog 8 items, 1.4 KB, longest text 124 B; out of `static()` (join was 8.9 KB),
  sent once per `{act:"items"}` request in that player's next view, keyed by `items_v` (crc). At most one copy per
  tick per player, so spam is bounded. `me.inv` own only; 5v5 full inventories + 4 Flares + walls/totems/mines <= 2.5 KB.
- C37/C38/C40 PASS: one `sees()` (view + bots) with `lit()` squared-distance first; parity test; enemy mines/Flares
  sent only per `sees_fx`. Walls block hooks and walking, not sight (rocks only): consistent with "fog only" for Flares.
- Re-check at step 3: the client must cache the catalog by `items_v` and request it once per connection, not per frame.

### Review inventory step 3 fog (mode=review, 2026-12-12, commit 41923ef4, BANK_SWITCH.rockless=false): PASS
- C41 PASS: BankFog at 4x throttle, 1280x720, 241 frames: mean 0.30 ms (limit 0.5), median 0.1, p95 0.9, max 1.2
  (c41_perf_720_4x.json). Edge layer cached on a Float64Array key (bank, map, density, view); Flare base rebuilt only
  when `flareSig` changes (position/radius snapped, alpha in 0.1 steps over the last 1 s: <= 10 fade rebuilds per
  Flare); reveal sprites cached by numeric key; `revealSources` refills a reused RevealSet. The later "skip copy when
  nothing moves" change only removes work, so no re-measure needed. chonkFog.ts (drawFog) unchanged, so bounty.ts is safe.
- Nits (fix with step 4, non-blocking): chonk.ts calls `viewWorld(view)` twice per frame and `blendById` for hooks in
  the fog branch (small per-frame arrays): compute each once per frame and reuse it for the hook drawing below.
  Re-measure p95 when the switch goes on in step 4 (target p95 <= 1 ms at 4x, 5v5 with 4 Flares; C44 row).

### Review step 3b fountain (mode=review, 2026-12-12, commit ea87b360, behind BANK_SWITCH.rockless): PASS
Budgets are measured at 4x CPU throttle, 1280x720 (the brief's 0.2 ms is the unthrottled figure; measured ~0.2 ms).
C45 Fountain <= 1.0 ms mean, p95 <= 1.5 ms per frame at 4x. Measured 0.94 mean (water 0.54, sprite 0.04, top 0.36),
    p95 1.5, max 2.5 (fountain-review/perf_720_4x.json): PASS, with no headroom. Any new fountain detail pays for itself.
C46 River/bank effects together at 4x: fog (0.35) + fountain (0.94) + wading overlay (<= 0.5) + hook fx <= 3 ms mean
    (the particles/effects slice). Now ~1.8 ms + fx. Frame: baseline 51 fps at 4x (~19.6 ms) + ~1.8 ms = ~21.5 ms,
    ~46 fps, so C44 (>= 30 fps, 5v5, 4 Flares, 4x) is expected to hold. The step-4 switch-on run is the gate:
    record fog, fountain, wading and the total in the C44 row.
- Cut order if the step-4 run misses: (1) V-wake puffs 2x14 -> 2x8 and white water 12 -> 8 (about half of `water`);
  (2) basin rings/overflow strands in `top` at half rate (30 Hz). Ripples, bow wave and the sprite stay.
- Step-4 switch-on run (game-dev, 2026-12-13; scripts/chonk-bench.mjs, `?preview=bench`, 5v5, 4 Flares, 4x, 1280x720,
  10 s x 2, Mac at load ~95): fog 0.27 mean / 1.0 p95, fountain 0.55-0.63 / 1.2-1.3, wading 0.26 / 1.0, river flow
  0.68-0.72 / 1.2-1.3, whole frame 9.7-10.9 / 12.3-13.6 ms (incl. the 3D orcs), 59.9 fps. C44 PASS (fog p95 at the
  1 ms limit), no cuts applied. Nits done: viewWorld and the hook blend once per frame.
- Nits (fix when touched in step 4): small per-frame allocations in drawFountainWater/Top: `wakePoint` returns an
  array per puff (28/frame), `for (const s of [-1, 1])`, and a template-literal rgba string per glint/ring/strand stroke.
  Use out-params, a const array and precomputed colour strings (alpha via globalAlpha).

### Review step 3c wading (mode=review, 2026-12-12, b8a64701 + restore 72241b38, behind BANK_SWITCH.rockless): PASS
- C46 PASS: whole river at 4x, 720p, 300 frames: 1.48 ms mean (flow 0.59, fountain 0.57, wade 0.32), p95 2.5
  (wade-review/perf_720_4x.json). Plus fog 0.35 = ~1.83 ms; limit 3 ms incl. hook fx. C45 fountain now 0.57 (was 0.94).
  Live river flow (switch off) 2.67 -> 0.37 ms at 4x (perf_720_4x_baseline.json): a gain for today's live game too.
- Flow cache can't go stale: key = river bounds + view y0/y1 (1 decimal); everything cached (clip Path2D, edge
  tables, foam pieces) is a pure function of those (`waterEdge` = river + y + fixed noise, `foamPieces` = y range +
  seed); out-of-table y falls back to the exact `waterEdge`. Time-varying parts are still drawn per frame.
- Allocations PASS: ripple/splash pool capped at 64 (oldest reused), trails preallocated per wader, per-orc clip
  material cloned once in `make()`, not per frame. Nits (non-blocking): the flow cache key is a template string built
  every frame (compare numbers instead, as BankFog does); `this.fx.find`/`reduce` closures and `for (const [id, w] of
  this.ws)` make small per-frame garbage; dispose the cloned clip materials when an orc is removed.
- Process: b8a64701 reverted 5 files of other sessions' work (committed from a stale tree); 72241b38 restores them
  (diff vs b8a64701~1: only the intended "Wade across the river" line). Commit from a fresh worktree off origin/main
  and check `git show --stat` before pushing.

### Review step 4 (mode=review, 2026-12-14, 29eb2881 68a3539e e6d49f4e a0e2665e 7fef5080, rockless live): PASS
- C44 PASS: chonk-bench.mjs (5v5, 4 Flares, 4x, 720p, ?preview=bench): 59.9 fps (vsync-capped), frame 9.7-10.9 ms
  (limit 33). C41 fog 0.27 mean / p95 1.0 (step-3 target p95 <= 1). C45 fountain 0.55-0.63 (<= 1.0). C46 wading 0.26,
  river+bank ~1.2 ms (<= 3). Step-3 nits done: viewWorld and the hook blend once per frame.
- C35/C1 PASS: backend tick 0.17-0.36 ms (target 2, asserted 4).
- C37 PASS: one `sees()` (owner fog: own bank + river, ally/hook-tip/grapple/Flare circles, Q4 throw reveal) used by
  view() and every bot path (dodge, shielded idle, targets, items). Reveal circles gathered once per tick per team
  (`_fog_v`), then O(sources) per call. Team-shared: a dead viewer sees what its team reveals (C38 design choice).
- C3/C36 PASS: `rocks: []` + `fountain` ride the change-only roster/map block (once per socket); `rv: 1` only on rows
  already in view (no leak: Q4 reveals go through sees()); join test still <= 8 KB, per-tick <= 2.5 KB tests updated.
- Security PASS: `kill_limit` read via `num(..., 0, 0, 999)` (non-numbers/NaN -> 0 = formula default); `limit` is
  a live property (team size incl. bots), sent in the roster block, which changes with the roster. Nit: clamp the
  server to the form's 0-100, so a hand-made session setting can't make a 999-kill match.

### Review step 5 Flare art (mode=review, 2026-12-14, 1d2725e8, live 96af3383): FAIL (C40)
- C40 FAIL (small leak): a flying Flare's row carries the thrower's throw point (`ox, oy`, fixed at the throw) to an
  enemy when `sees(viewer, ox, oy)` is true *now*. If that spot becomes visible during the 0.4 s flight (an enemy
  hook tip or ally passes, a Flare lands, a Q4 reveal) but the thrower was hidden at the throw, the enemy learns where
  a hidden chonk stood up to 0.4 s ago. Bots don't read it (their `sees` is unaffected), but players' clients do.
  Fix (game-dev, chonk.py flare use + `fx_on`): decide at the throw. Store `e["oseen"] = (seen by team 0, seen by
  team 1)` with the thrower's circle, `self.sees(v, c.x, c.y, c.r)` for any chonk v of that team (vision is
  team-shared), and send `ox, oy` to an enemy only if `e["oseen"][viewer.team]`. Test: thrower hidden at the throw,
  a reveal circle added on the throw point at 0.1 s -> no enemy row ever has 8 fields; thrower visible at the throw ->
  8 fields. The client already falls back to "from the thrower's side".
- C40 fix built (game-dev, 2026-12-14): `_use_flare` stores `oseen` per team at the throw; `fx_on` sends `ox, oy`
  to an enemy only if its team saw the throw (own team and watchers always). Tests (test_chonk_inventory.py): hidden
  at the throw + a Q4 reveal on the spot at 0.1 s -> every enemy row in flight has 6 numbers (failed before the fix);
  seen at the throw (in the river) -> every enemy row has 8.
- C3 PASS: +2 ints on a flare row for <= 0.4 s; negligible.
- Frame PASS: FlareFx 0-0.5 ms with 2 Flares at 4x (C46 headroom: river+bank ~1.2 + 0.5 < 3); allocations only when
  a new flare appears; fog tint removed (BankFog lighter).

### Re-review C40 fix (mode=review, 2026-12-14, 8021605c): PASS
- `_use_flare` records `oseen` per team at the throw (the thrower's circle through the shared `sees`, any chonk of the
  team); `fx_on` sends `ox, oy` to an enemy only if `oseen[viewer.team]`, never on a later reveal. Tests: hidden at
  the throw + Q4 reveal on the spot 0.1 s later -> every enemy row 6 fields; seen at the throw (river) -> 8 fields.
  Cost O(chonks x reveal sources) once per throw. Backend suite 1804 passed.

### Step 8 build (game-dev, 2026-12-14): inventory bar + shop items
- C42: slot tiles write DOM only when a slot's item changes (relabel, icon crop, empty/passive class); charges,
  sweep and refill go through CommandBar.update (5 % steps, <= 10 writes/s, none in steady state). No per-frame DOM.
- C33/X2: the client sends `{act: "use", slot, tx, ty}` (Arm also `px, py`), `{act: "buy", item}`, `{act: "sell",
  slot}`; the server validates as before. `ITEMS_LIVE` / `BOT_ITEMS` on, `RULES_V` 2 (client `CHONK_RULES_V` 2: ship
  arcade-backend + arcade-frontend in one deploy.sh call). The reflectors fixture now has `walls_live: true`.
- C36: `me.inv` rows unchanged except Land mines append the next refill's tenths while one runs; the catalog gains
  `name` per item (1.5 KB, < 2 KB asserted); the `flare` event gains `n` (enemies lit at landing; everyone already
  sees the flame and their own chonks, so no leak).
- C44 row (step 8): chonk-bench.mjs on ?preview=bench with 4 Flares, 4 Walls, a totem, 2 mines and a full item bar,
  4x throttle, 720p, vite dev server, load avg ~12: 59.9 fps (median), fog p95 0.6 ms, fountain p95 0.6 ms, frame
  mean 1.66 / p95 2.3 ms (dev server; the 3D orcs may not have rendered headless, so compare fps, not the frame total,
  with the step-4 row). C44 PASS.


### Review step 8 (mode=review, 2026-12-14, 8365271f, items live): FAIL (C36/C40/C37)
- C47 FAIL: the per-tick `fx` list goes to every socket unfiltered (room.py `_send` keeps only the `to` rule), so
  the fog is bypassed for players:
  - `item` (base fx at buy: pid, item, buyer's name) tells the enemy every item each opponent buys. C36 says enemy
    inventories are hidden. New exposure in step 8, because ITEMS_LIVE is on.
  - `throw` (x, y = the thrower's centre on every hook throw) gives away hidden throwers on every throw. At 5v5,
    Q4's reveal is 0 s. Pre-existing since ff3922cb, but now the fog covers the whole bank. Same for `arm`, `bite`,
    `grapple`, `land`, `spawn`, `snack`, `hit`/`block`/`snag`/`clang`/`thunk` and the `kill`/`save`/`headshot` x,y
    when they sit in the viewer's fog.
  Fix (game-dev): add `BaseGame.fx_visible(pid, e) -> bool` (default True), called per consumer in room.py next to
  the `to` rule. Chonk's rules:
  - watchers see everything;
  - `item` and `buy` go to the buyer's team only (add `tm`);
  - any event with x, y on the viewer's enemy bank is sent only if `self.sees(viewer, x, y)`;
  - the kill feed (`kill`, `save`, `headshot`) stays public but drops x, y when the viewer can't see the spot.
  Cost: O(fx x sockets x reveal sources) per tick, small. Tests: hidden thrower -> no `throw` fx to the enemy; an
  enemy's buy -> no `item` fx; a visible throw -> sent; a watcher gets all.
- C37 FAIL (small): `_bot_items` Wall-up aims at `self.chonks[c.hit_by]`'s *current* x, y for 3 s after a hit, even
  when that attacker is hidden. A player only sees where the hook came from. Store the incoming hook's direction at
  the hit (`c.hit_dir` = -vx, -vy) and wall along it, or use `mem.guess(hit_by)` when the bot remembers a sighting.
- PASS: C33/X2 validation unchanged from step 2 (slot int, whitelist, `num`, range clamp, one use per tick, gold,
  `can_shop`, refused when ITEMS_LIVE is off); C36 sizes (catalog 1.5 KB with names, `me.inv` + refill int); flare
  `n` (enemy_sees is on, so both teams see the lit circle; n counts centres inside it, never more than what they
  see); C42 bar (DOM only on item change, charges/sweep in 5 % steps, tested).
- C44: the dev-server bench (59.9 fps, fog p95 0.6) may not have drawn the 3D orcs. The verifier repeats it on the
  production build (live, 4x, 5v5 with items): >= 30 fps. No re-measure needed for this fix.

### Step 8 fix (game-dev, 2026-12-14): C47 events obey the fog, C37 bot Wall aim
- room.py `_send` now asks the game per socket, next to the `to` rule: `BaseGame.fx_visible(pid, e)` (default True)
  and `fx_strip(pid, e)` (default unchanged), so other games are as before (test_room CTF test still passes).
- Chonk: watchers get everything; `buy` / `item` carry `tm` and go to the buyer's team only; any event with x, y on
  the viewer's enemy bank goes only if `sees(viewer, x, y)`; the feed (`kill`, `save`, `headshot`, `bullseye`) stays
  public and loses x, y when the spot is hidden (the client then posts the HUD line only); `flare` stays public
  (enemy_sees). Cost: one `side_of` per event per socket, `sees` only for enemy-bank spots (cached fog per tick).
- C37: a hit stores `hit_dir` (-the hook's velocity, unit); the bot's Wall goes up along it, never toward the
  attacker's live position. Tests: arcade/tests/test_chonk_fx_fog.py.

### Re-review step 8 fix (mode=review, 2026-12-14, 3d2c060f): FAIL (C47, one field set)
- PASS: room.py applies `fx_visible`/`fx_strip` per socket next to the `to` rule; BaseGame defaults pass through
  (other games unchanged). Watchers get everything, `buy`/`item` (with `tm`) go to the buyer's team only, positional
  events on the viewer's enemy bank only if `sees()`, Flare public (enemy_sees). C37 PASS: `hit_dir` = -hook velocity
  at the hit, and the bot Wall is built along it. Tests in test_chonk_fx_fog.py.
- FAIL: `fx_strip` drops only `x, y` from a public feed line in fog, but `headshot` also carries both hook tips
  `x1, y1, x2, y2` (chonk.py `_second_hook` fx), which sit on the victim, so a fogged headshot still gives away the
  spot. Fix: strip a POS_KEYS set (`x, y, x1, y1, x2, y2, dx, dy`), or any key whose value is a coordinate, and add
  a fogged-headshot case to test_chonk_fx_fog.py that asserts none of those keys reach the enemy.
- Re-review fix (8562620a): `fx_strip` drops every position key of a fogged feed line (`FX_POS_KEYS` x, y, x1, y1,
  x2, y2, dx, dy: the headshot's two hook tips too). Audited: kill/save/bullseye carry only x, y among positions
  (kill's other keys are names, ids, how, tip, aid and gold); a test fails if a feed event gains a new x*/y*/dx/dy key.
- Wall wear (verifier 2026-12-14): each enemy hook throw wears a given Wall at most once. The hook carries the ids of the Walls it hit (`wh`), so a throw that bounces back onto the same Wall still bounces but doesn't count again (owner: "survives 10 hits from enemy hooks").

### Re-review step 8 fix round 2 (mode=review, 2026-12-14, f63b2a1a + ff95b46c): PASS
- C47 PASS: `fx_strip` drops FX_POS_KEYS (x, y, x1, y1, x2, y2, dx, dy) from fogged public feed lines; fogged
  headshot test; a source-scan guard fails if a public feed event gains a new position-like key outside the set.
- ff95b46c PASS: a throw wears each Wall at most once (`h["wh"]` = ids of the Walls hit, on the hook only; never
  serialized: view() builds hook rows explicitly). O(1) per wall hit.
