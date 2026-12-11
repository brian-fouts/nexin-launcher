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
