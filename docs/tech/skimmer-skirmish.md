# Technical requirements: Skimmer Skirmish (v1 build)

Plan: [docs/arcade/skimmer-skirmish.md, "Plan: v1 build"](../arcade/skimmer-skirmish.md#plan-v1-build-planned-2026-12-12),
steps 1-16. Owner: cto. Written 2026-12-12 (mode=plan). Each item is numbered and checkable; every build-candidate
review marks the items its step touches PASS/FAIL with evidence.

Context read from the code and cluster (2026-12-12): the game runs as rooms inside the shared `arcade-backend` pod
(one asyncio loop, `room._run`, game `TICK` 30 Hz, views every `SEND_EVERY`), requests 250m / 128Mi, limit 384Mi,
idle 67-68 Mi per release pod, up to 3 live releases (tech R2 in castle-squabble.md). Castle Squabble at max is
6.4-8.7 ms a tick on a Pi 5: Skimmer rooms share that CPU. Flintlock's `sees()` samples a line every 24 px; its
`field()` caches BFS fields per goal. `room.command` forwards every `input` message to `game.command` with no rate
limit. Frontend is 2D canvas (no three.js) until the art steps (5, 8, 10, 14) say otherwise. No new endpoint, DB, AWS or DNS change.

## Frame budget (browser, 30 fps = 33 ms; Chrome 4x CPU throttle; 12 ships + bots, heaviest fight, 1920x1080)

| Part | Limit |
|---|---|
| Net, interpolation, prediction/reconcile | ≤ 2 ms |
| Ship/projectile drawing (sprites or vector) | ≤ 4 ms |
| Particles / FX | ≤ 3 ms |
| Arena (canvas submit; fog dropped, owner 2026-12-12) | ≤ 8 ms |
| HUD / DOM | ≤ 2 ms |

## T: server tick (per room, Python, Pi 5)

T1 Tick cost: 12 ships (bots), every special firing, projectile cap full, CTF + conveyors + teleporters: median
   ≤ 3 ms, max ≤ 10 ms on a Pi 5; ≤ 1 ms median on the dev Mac. Pytest `test_tick_budget` runs ≤ 300 ticks, asserts
   median ≤ 5 ms (CI ceiling) and prints it; the step commit records the Mac and one Pi number
   (`kubectl exec` into arcade-backend). After step 15 the same at 24 ships (4 teams x 6 seats): median ≤ 6 ms Pi.
T2 Changed by owner decision 2026-12-12 ("no fog of war in this game"): no sight table. Bots perceive a screen-sized box around
   them (BOT_SCREEN, the same 42 x 24 tiles a player sees), computed once per view tick and shared by the bots; the DDA
   stays for line of fire, bot aim and (step 7) the seeker. Original text, superseded:
   Sight is computed once per view tick (15 Hz), not per (viewer, target) per send: one symmetric pair table for all
   ships, reused by `view()`, the bot perception and the seeker. Line test is a tile-grid DDA (Amanatides-Woo) over
   the wall grid, early-out on distance > fog radius; no per-pixel or 24-px sampling. 12 ships = ≤ 66 pair tests.
T3 Bots are incremental: paths from BFS distance fields cached per goal tile (flags, bases, switches) and per rule set
   (normal; carrier = no teleporters, no up-conveyor), built lazily with ≤ 1 new field per tick or all at map load
   (≤ 50 ms total, measured in the step 11 test). Each bot re-decides at most every 0.25 s, staggered (bot i thinks on
   ticks where tick % k == i % k); between decisions it follows the field (O(1) per tick). No all-pairs targeting:
   target pick reads the T2 table only.
T3b (cto review step 9, 2026-12-12) Fields only for a fixed goal set: the stands, the neutral stand, obelisks and
   a coarse waypoint set chosen at map load, ≤ 64 fields per arena per rule set, built at map load or resumably
   (≤ 300 heap pops per tick). Moving goals (enemies, carriers, dropped banners, random spots) never key a field:
   steer straight when the DDA line is clear within 8 tiles, else follow the field of the anchor nearest the target.
   Measured at 28f3a05b (Mac, 6v6 bots, 1800 ticks): 288-356 fields built, 12-20 ms each, tick p95 31-48 ms,
   max 318-350 ms, ~300 ticks > 15 ms, cache unbounded (~45 KB a field). Gate: pytest 600-tick 6v6 bot match on
   each arena: fields ≤ 64 per rule set, Mac tick p99 ≤ 5 ms, max ≤ 15 ms (Pi ≈ 2.5x).
T4 Caps: live projectiles per room ≤ 200 (oldest laser bolt dropped), mines ≤ 3 per ship (oldest removed), grenades
   ≤ 2 per ship, seekers ≤ 2 per ship. Projectile-vs-ship uses a coarse bucket grid (cell = 4 tiles) or N x M only if
   T1 still passes at the cap; record which.
T5 No tunnelling: ship max speed x dt ≤ tile/2, else sub-step collision; ricochet/laser use the DDA raycast for the
   segment travelled this tick. Corner hit (both axes at once) reflects both components; test it.
T6 Ricochet ≤ 3 bounces, max total length bounded (≤ 2 x fog radius); cost per beam ≤ 4 DDA segments.
T7 Determinism for prediction: movement integrates with fixed dt = 1/TICK, no wall-clock reads, constants in one
   place (`SKIMMER_PHYS` dict) exported to a JSON fixture the frontend test reads (plan step 6).

## N: network / view

N1 Map tiles are sent once at match start (or with a version key), never in the per-tick view.
N2 Per-player view ≤ 4 KB JSON median, ≤ 8 KB at the projectile cap (coords rounded to int px, angles to 2 dp).
   Pytest prints the size at the T1 scenario and asserts ≤ 8 KB.
N3 Changed by owner decision 2026-12-12 ("no fog of war in this game"): dropped. Every player sees the whole arena within their
   screen; walls hide nothing. Only personal events (carrier hints) go to one player, and `summary()` only after the
   end (both tested). Original text, superseded: Fog never leaks: the view for a player contains no enemy ship, projectile, mine, or fx event whose position is
   outside that player's sight (T2), except flag carriers (rule) and own-team-owned objects. Enemy mines are never
   sent unless in sight. Pytest per entity kind, incl. fx/sound events and the end-board `summary()` (only after end).
N4 Prediction support: client inputs carry an int `seq` (clamped 0..2^31); the view echoes the last processed `seq`
   and own ship `vx, vy`. This is a backend change: it belongs in step 3 (or step 6 also deploys arcade-backend).

## S: security / input

S1 `command()` validates every field like Flintlock's `num()`: finite floats only (NaN/inf rejected), thrust axes
   clamped -1..1, aim inside arena ± margin, `special` in a whitelist of 4 keys, booleans coerced. Loadout change only
   when `can_shop` (base or dead, no `result`), same helper used by the view's `me.shop`.
S2 Spam safe: fire is a held state with a server-side cooldown and energy check, so N messages per tick fire at most
   once; the game keeps only the latest input per ship per tick. Pytest: 100 `fire` messages in one tick = 1 shot.
S3 Settings validated server side against the catalog schema (arena enum or random, mode enum, bool, time limit int
   5-25); bad values fall back to defaults.
S4 Player names rendered with `textContent`/canvas `fillText` only, never `innerHTML`. No IPs, hostnames, ports or
   tracebacks in any view, error or end board.
S5 Credentials: `SKIMMER_SKIRMISH_*` only via `ARCADE_GAMES` + `ensure_game_app`; nothing in git
   (`git grep -i skimmer.*secret` empty apart from names). No new npm/pip dependency; if one is added, pinned and
   `npm audit --omit=dev` / `pip-audit` clean.

## C: client rendering (canvas2d)

C1 Static arena drawn once into offscreen chunk canvases (≤ 1024 px each); per frame only blit visible chunks.
   Animated tiles (conveyors, teleporters, switches) redraw only on-screen ones, ≤ 150 drawImage for them per frame.
C2 Offscreen canvases total ≤ 48 MB (w x h x 4 x DPR²). Arena size ≤ 64 x 64 tiles; backing store DPR capped at 2.
C3 Changed by owner decision 2026-12-12 ("no fog of war in this game"): dropped, no fog layer in the client. Original text,
   superseded: Fog: one composite per frame (cached visibility polygon or a low-res fog canvas updated ≤ 15 Hz), not per-tile
   fills. ≤ 1.5 ms of the 8 ms arena line.
C4 Zero per-frame allocation in the draw/predict path: pooled particles (≤ 300 live), reused interpolation buffers,
   no array spread/map/filter per frame over entities. Heap flat over 2 min (no sawtooth > 2 MB).
C5 Team colours: pre-tinted sprites or vector paths per team built once; no per-frame `filter`, `globalCompositeOperation`
   tinting or `getImageData`.
C6 Prediction (step 6): reconcile replays every tick newer than the echoed input, ≤ 30 ticks (was 10 and capped at
  the usual round trip: a network hiccup undid your turn, feedback bb7292bd); error < 20 px is smoothed over ≤ 100 ms, ≥ 64 px snaps.
   Reconcile ≤ 0.3 ms per snapshot.
C7 HUD fixed (owner rule): shared `hud.ts`, canvas fills the viewport, no letterbox; vitest the canvas size at
   1280x720 / 1920x1080 equals the viewport.

## A: art (steps 5, 8, 10, 14)

A1 Ships: one sprite atlas ≤ 2048² (all teams, all frames), drawn rotated with `setTransform`; FX atlas ≤ 1024².
A2 First-visit art download ≤ 3 MB; arcade image growth ≤ +5 MB; CC0/compatible, credits file updated before deploy.
A3 Pod resources unchanged (static nginx); new art in the Menagerie with review flag.

## R: resources

R1 Per room memory ≤ 10 MB at T1 load (tracemalloc in the T1 test, printed). With one Castle max room + two Skimmer
   rooms in one pod, peak RSS ≤ 256 Mi (1.5x headroom under the 384Mi limit); check `kubectl top` after step 3's live
   bot match and record it. No request/limit change expected; if T1 Pi median > 5 ms, say so in review.

## B: benchmarks (≤ 1 min each, numbers in the step commit message)

B1 Steps 3, 7, 9, 15: T1 Mac + Pi numbers, N2 view size, R1 memory.
B2 Steps 3, 5, 8 and 10, live: 10 s of a 12-ship fight at 4x throttle: ≥ 30 fps median, p95 ≤ 33 ms, split per the frame
   budget table (`performance.now()` marks); record in docs/arcade/skimmer-skirmish.md "Built".

## Plan coverage, round 2 (2026-12-12, against origin/main after steps 1, 3, 6)

Steps 3 and 6 already carry tests for T1-T3, T5, T7, N1, N2, N4, S1-S3 (base fields), S4, S5, C1, C2, C4 (draw path),
C6, C7, R1 (test_skimmer.py, skimmerLogic/skimmerClient tests). Remaining gaps, all in steps not yet built; a
build-candidate review FAILs the step if still missing:

G1 Step 7, wisp target rule (fog dropped): "never turns toward a fogged target" is stale. Rule: the wisp homes only on
   an enemy inside the shooter's screen box (BOT_SCREEN, 42 x 24 tiles) with a clear DDA line at launch; it re-checks
   the line at ≤ 15 Hz, not per tick per wisp. Pytest: no turn toward an enemy behind a rampart or off-screen.
G2 Step 7, server-side loadout (S1): pytest that an unknown/non-string `special` is refused and a loadout change is
   refused when `can_shop` is false (alive outside base, after the end). The vitest popover gating alone is not enough.
G3 Step 7, rune trap visibility: if enemy traps are meant to be hidden, the view must not send enemy traps (pytest per
   viewer); if they are visible to all, say so in "Rules". Either way traps count in T4 caps and the N2 size test.
G4 Step 8 (C4): vitest the particle pool (≤ 300 live, objects reused, no array growth) and B2 records heap flat over
   the 10 s fight (no sawtooth > 2 MB) at full effects.
G5 Steps 12 and 15 (S3): extend `test_settings_fall_back_to_defaults` with bad `mode` values and, at step 15, the team
   count; step 15 reruns `test_view_size` and `test_room_memory` at 24 skiffs.
G6 Step 11: "sightline lengths vs fog radius" is stale; measure sightlines vs the screen half-width (21 tiles).

## V2 rework (owner corrections 2026-12-13; cto mode=plan 2026-12-13)

Plan: [skimmer-skirmish.md, "Plan: v2 rework"](../arcade/skimmer-skirmish.md#plan-v2-rework-owner-corrections-2026-12-13).
Everything above still applies unless changed here. Owner: a Pi is plenty fast, so tick cost is checked once at the
step 8 deploy (T1 Pi), not fussed over per step. Superseded: drift/drag/ward-bounce parts of T7 and C6, every
fall/chasm item, `clampCamera` (C7's "arena covers the canvas" zoom), the Loadout popover gating (S1 stays as a rule).

V1 Movement (step 2): position += (input unit vector x speed x carrier factor + conveyor carry) x dt, wall slide,
   no velocity state. speed x dt ≤ tile/2 (≤ 16 px a tick at TILE 32, i.e. speed + carry ≤ 480 px/s) so T5 holds
   without sub-steps. `SKIMMER_PHYS` = {tile, tick, speed, carrier, carry}; server, bots and `OwnPredictor` use one
   formula; JSON fixture + trace replay < 1e-6 px (T7).
V2 Prediction: C6 limits stay (≤ 30 replayed ticks, < 20 px smoothed, ≥ 64 px snaps). A teleporter jump snaps (never
   smoothed across). On release the drawn own ship stops the same frame (test: no residual motion after key up).
V3 Two tile masks: `blocks_ship` (walls, low walls, platform edge, pen walls) and `blocks_shot` (walls only; bounce
   walls reflect). Every raycast (line of fire, ricochet, seeker line, bot aim, trap sight) reads `blocks_shot`; every
   movement, field (T3/T3b) and spawn check reads `blocks_ship`. Tests: each raycast user crosses a low wall; no
   field or spawn lands on a low wall, pen or edge tile.
V4 Laser origin (step 7): the server bolt carries the firing input's `seq`; the client draws its own predicted bolt at
   once from the drawn muzzle and adopts the server bolt with that `seq` (no second bolt, no jump > 2 px; converge
   onto the server path within 100 ms). Remote bolts are drawn from the remote ship's drawn (interpolated) muzzle and
   converge the same way. Tests: first drawn point within 1 px of the drawn muzzle, with and without prediction, at
   200 ms RTT; exactly one bolt drawn per shot.
V5 Holding pen (step 3): server-enforced, not client: a pen ship can't fire or use a special, takes no damage, is not
   in the bot sight table, can't leave the pen (pen walls are `blocks_ship` for everyone; no one else can enter).
   `respawn_wait` int 0-30, anything else -> 5 (S3). Pen ships stay in the view (N2 unchanged).
V6 Camera + galaxy (step 5), inside the frame budget's arena line (≤ 8 ms incl. platform):
   - ≤ 3 parallax layers, each a pre-rendered canvas ≤ 1024² tiled with `createPattern` or ≤ 4 drawImage per
     layer per frame; layers rendered once at load (procedural with a fixed seed, or CC0 art credited).
   - The platform edge and drop shadow are baked into the arena chunks once; no per-frame `shadowBlur`, `filter`
     or gradient creation.
   - All offscreen canvases (chunks + layers) ≤ 64 MB (C2 raised from 48 for the layers); none created per frame.
   - Camera centred on the own ship always (vitest at each arena corner); space beyond the edge, no black bars.
V7 No popups (step 6): a vitest scan of `skimmer*.ts` forbids `toast(`, `showTip(`, `Loadout`, `popover` and DOM
   nodes appended over the canvas; HUD canvas/DOM size identical before/after (C7). Message-line text (killer
   names, captures) set with `textContent` only (S4). Special change by Q/click is still gated server-side by
   `can_shop` (base or pen); Q is not a WASD key.
V8 Deploy (step 8): before `scripts/deploy.sh`, the full arcade-backend and arcade-frontend suites pass in the queue
   (not only test_skimmer), and matchmaker-frontend's suite passes after the rune-skiff removal (step 7 touches
   `matchmaker-frontend/src/skimmer` and `test_shared_art.sh`). Live: B2 at 4x throttle with the galaxy on, T1 on a
   Pi (median ≤ 3 ms, max ≤ 10 ms), N2, R1 recorded in "Built".

V6b (cto 2026-12-13, replaces V6's 64 MB line) Offscreen canvas budget, by `navigator.deviceMemory` (undefined = 8):
   - ≥ 4 GB: total ≤ 96 MB = arena chunks ≤ 56 MB (bake scale min(3, zoom x DPR); 1536x960 at 3x = 53 MB) +
     everything else (galaxy layers, atlases, ship art) ≤ 40 MB (today ~37 MB).
   - < 4 GB: total ≤ 64 MB; `chunkScale` gets a 28 MB chunk budget (≈ 2x on the 1536x960 arena), the rest ≤ 36 MB.
   - The chunk budget is passed to `chunkScale`, so a bigger arena lowers its own scale instead of breaking the total.
     vitest: both tiers' totals for every arena; B2 records the measured total.

## Feedback batch 1 (owner 2026-12-16; cto mode=plan 2026-12-16)

Plan: [skimmer-skirmish.md, "Plan: player feedback batch 1"](../arcade/skimmer-skirmish.md#plan-player-feedback-batch-1-owner-2026-12-16-highest-priority)
(6c4762ea). Everything above still applies. No new endpoint, DB, dependency, pod resource or AWS change.
Read from origin/main 6c4762ea: `OwnPredictor.replayCount` takes n from the round trip (≤ 10) and replays the last n
history slots without checking `hseq > ack`; `ticks`/history are not reset by `stop()` (skimmer.ts:918 stops it
whenever `!me.alive`), so the first reconcile after a spawn replays up to 10 pre-death held ticks (≤ 80 px jump at
240 px/s). `_bot_steer` runs every tick for every bot (decisions every BOT_THINK = 8 ticks); `clear_line` = one
`ray` + half-tile `low_at` samples.

FB1 Grenade direct hit (step 2): `_burst` direct hit goes through `damage()` (so the spawn shield and `alive`
   checks stay in one place) with `amount = e.hp`; the ship is added to the per-burst set so shrapnel can't hit it
   again; one kill event, weapon "grenade". `grenade_damage`/`shrapnel` stay closed form (no simulation); the DPM
   spread test runs ≤ 5 s. Shrapnel alone ≤ 30 per ship per burst (pytest).
FB2 Death pause (step 3): server-side state, not client. During `down` (2 s, counted inside `respawn`): `command()`
   inputs are stored but `_tick_skiff` neither moves, fires, casts nor drops; not hittable (`damage` early-out), not
   in `_sight`/bot foes, not in other players' ship list, not a capture/return/obelisk toucher; the carried flag
   dropped at the death spot at kill time (unchanged). `down` and the wreck spot go to the own view only (N2 size
   unchanged ± 16 B). `respawn_wait` < 2: spawn at the wait, no pen. A match ending during `down` and a player
   rejoining during `down` both work (pytest each). Moving to the pen and to the spawn is a snap on the client
   (never smoothed, V2), and the predictor stays stopped during `down`.
FB3 First-move burst (step 6): (a) replay only inputs not yet acked: n = min(rtt ticks, count of history slots with
   `hseq > ack`, maxReplay); (b) `stop()` and the first reconcile after inactive clear the history (ticks or a
   generation counter) so no pre-stop slot can replay. vitest: hold W, die, stop, spawn, first reconcile:
   `replayed` = 0, drawn speed over 0.5 s ≤ 240 px/s (+ carry on a conveyor), `gap` < 8 px; C6 limits unchanged.
   pytest: first tick after `_spawn` moves ≤ (speed + carry) x dt.
FB4 Bots on walls (step 7), T3/T3b hold: (a) the hull-width check (3 parallel lines at 0 and ±R) runs at most once
   per bot per BOT_THINK decision or when the bot's tile or goal tile changes, cached in `s.ai`, never 3 rays per bot
   per tick; (b) the watchdog is O(1) per tick (last position + timer in `s.ai`), and when it fires it uses the
   existing anchor field (`nearest_goal`), never keys a new field (fields ≤ 64 per rule set); (c) the step 7 corner
   test < 20 s total; (d) the T3b gate reruns: 600-tick 6v6 bot match per arena, Mac tick p99 ≤ 5 ms, max ≤ 15 ms,
   numbers in the commit message.
FB5 Flag drop (step 8): S1/S2 apply: `drop` coerced with `bool()`, latched in `command()` and consumed by the next
   `_tick_skiff` (deterministic per tick; 100 `drop` messages in one tick = at most one drop; a latch is cleared at
   death and when not carrying, so an early F can't fire later). Only alive, not `down`, not pen, carrying, CTF
   modes. Shares the `_kill` drop code (one helper). Message line text via `textContent` (S4).
FB6 Kill feed (step 5): built from `kill` events, deduplicated by event id (a kill seen in two views = one row;
   pytest/vitest that an event id reaches a socket once, and the feed ignores a repeat). 6 row nodes created once;
   per snapshot only rows whose text/kind changed are written (`textContent`, class swap), write counter 0 on 100
   steady snapshots; names never via `innerHTML` (S4 injection test). HUD/DOM line ≤ 2 ms per frame at 4x throttle.
FB7 HUD (step 5): C7/H1 unchanged: canvas top/height and BAR_H 194 / TOP_H 40 identical at 1280x720 and 1920x1080
   (vitest), no node over the canvas (V7 scan still passes), bar centres ±8 px of the panel centre.
FB8 Deploy gate (step 9, V8): full arcade-backend, arcade-frontend and matchmaker-frontend suites pass in the queue
   before `scripts/deploy.sh`; live: B2 10 s 6v6 fight at 4x throttle with the kill feed filling (≥ 30 fps median,
   p95 ≤ 33 ms, HUD ≤ 2 ms), `pred.gap` after 5 spawns < 8 px, `kubectl top` arcade-backend ≤ 256 Mi (R1); in "Built".

Review 2026-12-16 (6a44ded6..311d9d08): FB1-FB7 PASS; FB8 checked live after deploy. Accepted departures:
FB3 replays slots with `hseq >= ack` (still capped by RTT ticks and 10) and keeps recording while off, with `stop()`
moving a `from` mark so no pre-stop tick replays (tests: 0 replayed after stop; held W through the pen at SPEED;
pred.gap ≤ 3.2 px). FB4's watchdog skips within R + 4 px of the target or when a ship touches the hull, checked only
when the 0.5 s timer runs out, anchor steer ≤ 1 s (T3b gate: Mac p99 0.51-0.79 ms, max ≤ 0.89 ms).
