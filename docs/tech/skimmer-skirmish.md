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

## Power-ups mode (feedback 140fa5ba; cto mode=plan 2026-12-29)

Plan: [skimmer-skirmish.md, "power-ups mode"](../arcade/skimmer-skirmish.md#owner-feedback-140fa5ba-planned-2026-12-29-power-ups-mode)
(d7063525; revised with the game-designer's numbers, which PW1, PW3, PW7, PW8, PW9, PW11, PW12 and PW17 now carry). Everything above still applies. No new endpoint, DB, dependency, pod resource or AWS change.
Measured at d7063525 (Mac, bots only): tick median 0.18 ms / max 0.68 at 12 ships, 0.47 / 1.33 at 24; one `los` of 78 px
1.8 µs. Path-goal use: Orbital 58, Relay 60, Spoke 63 (3 teams) and **64 of 64** (4 teams). Recorded worst views are
already 7.8-8.1 KB of the 8 KB limit (N2). The spots are open and reachable; the plan's route lengths check out.

**Movement and prediction**

PW1 One formula, server (`Game.move`) and client (`moveSkiff`), per ship per tick, in this order: (a) v = speed x carrier x
   boost x input + the conveyor's carry; (b) unless its spawn shield is up, the pull of **one** well: the nearest to the ship's
   position at the start of the tick, among other sides' wells that pull now (PW3, PW5) with r < 160; equally near: the oldest.
   Toward the centre at 200 - r px/s (`pull_centre` 200 in the middle, `pull_rim` 40 at `pull_radius` 160), at most r px in the
   tick, so it never overshoots; r < 1e-9 gives none. That is added to v, so input, conveyor and pull act at once; (c) the sum is
   capped at 480 px/s, then `_slide` (sub-steps of at most 8 px). Wells never add up. No line-of-sight test: the pull presses
   you against a wall and the slide holds you there. Tests: 2 coincident wells = the same path as one; an idle ship from 159 px
   is within 0.01 px of the centre after 60 ticks and stays there.
PW2 Well centres (and cloud centres) are rounded to whole px when created, and the server simulates with the rounded values,
   so the wire carries exactly what it uses. Time is counted in integer ticks, never float seconds.
PW3 A well is announced before it pulls: `arm` = 8 ticks (0.27 s) with no pull, then 90 ticks of pull. The view carries both,
   so at ≤ 180 ms the client starts the pull on the right tick instead of being corrected by up to 36 px. A well in
   its warning is never "the nearest". "Ticks left" = `move` calls still affected after this view. Replay tick i (0 = first after the snapshot) is pulled
   iff arm <= i < arm + left; boosted iff i < boost ticks left.
PW4 `OwnPredictor` keeps an age = ticks replayed in the last reconcile + ticks advanced since; `advance` and the replay both
   evaluate PW3 at that age (today one scalar `speed` serves every tick). A late view doesn't stretch an effect.
PW5 Who is pulled: alive, not `down`, not in the pen, shield 0, other side than the thrower's. The shield is lowered before
   `move`, as today: the own view carries its ticks left in this mode so the client starts the pull on the same tick. The
   early end on leaving the base zone may cost one correction.
PW6 While any well acts on the drawn ship, or the arm has run out this frame: `input()` skips its release branch (no `rest`,
   `soft`, no px = x jump), `hold()` returns not held, and an already set `rest`/`soft` is cleared with the offset fading normally.
   V2's "stops the same frame" doesn't apply inside a well; it applies again on the first tick after it.
PW7 Tests: server trace cases replayed by vitest to 1e-6 px: boosted; boosted diagonal into a wall, an inside corner and
   along a one-way bar; boosted carrier with and against a belt; boost ending mid-run; idle, thrusting out from 100 and 110 px;
   two wells (coincident = one; 50 px apart, flying from one to the other, so the
   nearest switches; the nearer one ending first; the nearer one still arming); a well behind a wall bar, a low wall and a corner; well on a belt. Predictor at
   40 / 100 / 180 ms with 15 Hz views: `gap` ≤ 6 px at a well's start and end, ≤ 12 px at a pick-up, < 1 px otherwise. Reconcile
   ≤ 0.3 ms with 30 ticks and 8 wells; no allocation. Bounds: ≤ 16 px a tick, centre never past a bar.

**Server cost, caps and state**

PW8 Room caps: ≤ 8 clouds and ≤ 8 wells (oldest dropped), ≤ 2 of each per ship. Two spots at 20 s, or one at 10 s, and 30 s of life mean ≤ 4
   holders, so play never reaches 8. EMP shots and canisters count in `projectiles()`; clouds and wells do **not** (they
   would push lasers out of the 200).
PW9 Gas, once a tick after all ships moved, before the clouds age: a living, unshielded ship of another side whose centre is
   within 80 px of a cloud's, with a clear line, takes 4 damage, then nothing from any cloud for 6 ticks (one timer per ship,
   `gas_at`, which runs on outside: stepping out and in, or a second cloud, gives nothing extra). A cloud lasts 150 ticks: 25 hits
   = 100; crossing 160 px at 3.2 px a tick = at most 9 hits = 36. Distance first, then `los`; the oldest cloud that reaches it
   gets the hit and the kill credit. Armor takes gas like any damage. Gas, EMP and the drawn cloud use the same line rule (`los`:
   a one-way bar blocks both ways). Health goes back in whole points (1 every 3 ticks while the hull isn't full, 50 in all, for
   30 s at most), so it never makes `hp` a fraction.
PW10 Tick at 24 bots, 200 projectiles, 8 + 8 zones, everyone in a zone and boosted: T1's 24-ship limits (≤ 6 / 20 ms, printed) and
   ≤ 0.5 ms median (Mac) above the same run with the option off.
PW11 The pick-up is resolved once per tick after all ships moved (nearest wins; tie: lower pid order), not inside `_tick_skiff`,
   where dict order would decide. Pen, down and dead ships can't pick up.
   Touch radius 24 px; 36 px at Spoke's spot, which lies inside the hub's post (a hull stops 15-16 px from its centre). Each
   weapon is one shot, no refill, no gap to keep (owner feedback 4832b484; it was 240 ticks between EMP shots).
PW12 Bots: no new path goals (Spoke is full, and a new goal changes how bots drive with the option off). Pads use
   `nearest_goal` + the straight line within 8 tiles; fields stay ≤ 64. Spoke's pad is inside a wall, so no line to it is ever clear: the
   bot heads for its nearest hub corner (an open tile, 45 px from the post) and from there straight at the post until it touches. Leaving gas or a well is a steer decided at most every
   BOT_THINK ticks, no rays per tick.
PW13 `SPECIALS`, `SPECIAL_IDS`, `WEAPONS`, `CAUSES` are not extended (they go out in `static`, size `ch`/`rf` and the DPM math). Timed
   weapons live in their own table and per-ship dict. `s.charges[s.special]`, `s.gap[...]`, `SPECIALS[...]["regen"]` and
   `["cd"]`, `_empty`, `_regen`, `_bot_pick` are each checked for a timed id: a KeyError in `step` ends the match for everyone.
   Test: expiry in the same tick as a queued press, a held button, a selection and a death.

**Input**

PW14 `powerups`: only a real `True` turns it on (as `neutral`); "true", 1, None, [] are off. `settings_ok` returns the key only
   when on, as `mode`. Selecting a timed weapon is accepted only while you hold it.
PW15 A press belongs to the weapon it was made with: `_presses` tags it with `s.special`, and after an expiry the server has already
   put back the old special, so a press in flight would throw a grenade nobody asked for. For 0.5 s after an expiry while
   selected, presses are forgotten unless a new `special` arrived. Client: `picked` clears when that weapon is gone from the
   view, else a refused selection stays highlighted for ever (`held()` waits for `me.sp` to match).
PW16 Disabled: every tick clears `taps`, `marks` and `click` (`_unmark`) before `_laser`; `fire`/`fire2` stay held states and work again at
   the end. Test: 100 presses while disabled = 0 shots then and after; the laser count after it equals a fresh hold.

**View, hidden information, bots**

PW17 New data only under new keys, present only in this mode; no existing row or dot changes shape: `static.pw` (spots, ids, numbers);
   `pw` waiting power-ups; `em` EMP shots; `cn` canisters; `gz` clouds; `gw` wells; flags `ar`, `ds` on ships; `me.pw`. The one
   addition inside an existing object: your own `me.cause` may carry `gv: 1` (killed by a grenade while a well held you), as `sl` does.
   All shots and zones pass `_remap`.
PW18 Allow list. Another ship's row gets only `ar: 1` (armor up) and `ds: 1` (disabled). Never sent about others, team mates
   included: armor left, timers, timed weapons held or selected, charges, health boost, speed boost as a flag. `me.pw` (exact
   values) goes to the owner only.
PW19 A waiting power-up's kind is sent only when its pad is in the viewer's full-data box; within the influence box only "something
   is there"; beyond it nothing. The refill timer is never sent. A pick-up event is positional, box-culled, and isn't news.
   Off-screen canisters are plain grenade dots (the kind isn't told), EMP shots plain missile dots.
PW20 Clouds and wells are culled by their edge, not their centre: sent when |dx| ≤ screen half + max(VIEW_MARGIN, radius),
   same for dy. With today's margin a 160 px well 250-310 px above you would be visible ground with nothing drawn.
PW21 Size: at most 600 B added to any player's view with all that play can put on one screen: 4 holders' 4 clouds, 4 wells, 4
   canisters and 2 EMP shots (measured 546-575 B). Median <= 4096 B, and the worst view of 24 bots on 4 teams stays within the
   normal game's 8192 B (measured 4.7 KB). There is no separate total for this mode. No event per gas hit (24 ships x 4 a
   second): the client plays gas from `gz` and your own `hp`.
PW22 Bots read the same facts PW18-PW19 give a player in their seat: pad kind only inside BOT_SCREEN; "taken at" only if it saw
   the pad change; `disabled` and `armor` as yes/no on screen; never armor left, timers, or an enemy's timed weapon. Test with
   the state changed off screen: the bot's decision inputs are identical.

**Off means off, deploy**

PW23 Option off: view JSON has today's keys and `static` differs only by the added `phys` numbers. No `self.rng` draw, arena goal, event or
   list pass is added (the bag has its own `Random`, made only when on). Seeded 6v6, 1800 ticks, PYTHONHASHSEED=0, one hash of
   every view on this branch and on origin/main: equal, for CTF, switches and deathmatch; hashes in the commit message.
PW24 Exactly one existing assertion may change: `test_settings_fall_back_to_defaults` pops `powerups` from the catalog defaults and
   checks it is False. `SCHEMA_DEFAULTS` keeps its literal (test_skimmer_switches).
PW25 Mixed versions during a deploy: new page + old room (draining releases, no `pw` keys) plays as today; old page + new room
   doesn't throw and stays playable. vitest: a view and `static` without any PW17 key and with the option on both render; unknown
   event kinds are ignored. Rooms never move between releases; a rematch from an old room has the option off.

**Frontend**

PW26 Frame (4x throttle, 1920x1080, 24 ships, 4 clouds + 4 wells on screen, B2 ≤ 1 min): all power-up drawing ≤ 1.5 ms, inside
   the FX line's 3 ms; ≥ 30 fps median, p95 ≤ 33 ms. ≤ 6 drawImage per zone, ≤ 60 for the mode. No per-frame gradient, `filter`,
   `shadowBlur`, `getImageData`, composite tint or raycast; particles from the existing pool of 300.
PW27 A cloud's wall-cut shape is made once when its id appears: ≤ 96 rays with `TileGrid.trace` in the `los` rule, ≤ 1 ms at 4x,
   baked into one of 8 pooled canvases (allocated once, only in this mode, ≤ 2 px per world px: 320² = 0.41 MB each, 3.3 MB in
   all). Test: 200 random points per cloud: drawn inside iff the server's rule hits a ship centred there, ± 3 px at the edge.
PW28 Offscreen memory is V6b (≥ 4 GB: 96 MB, chunks 56 + rest 40; < 4 GB: 64 MB, 28 + 36); the pool and new art count in
   `perf.offscreenMB`. FX atlas ≤ 1024². First-visit art and sound stays ≤ 3 MB (A2); the mode's sounds ≤ 400 KB.
PW29 Clouds and wells are drawn from the newest view, not the interpolated pair (110 ms late): what pulls you is on screen when it
   does. HUD: DOM writes only when a text changes, ≤ 2 ms; names and texts by `textContent` (S4).
