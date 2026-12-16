# HUD message slots: technical requirements (CTO, 2026-12-13)

Plan: `docs/arcade/README.md` "Play area stays clear: HUD message slots (owner 2026-12-13)" (origin/main 380c5e83).
Scope: arcade-frontend shared HUD (`hud.ts`, `hudLogic.ts`, `commandBar.ts`, `hud.css`, `main.ts`), every arcade game
that moves text into the HUD, tower-defense-frontend `App.tsx`/`index.css`. Frontend only: no pods, APIs or DB change.

Starting point (read on origin/main): `Hud` already has an opt-in message line (`opts.messages`, `MessageLog`,
`paintMessages` writes only on key change, `writes.msg` counter), a ping badge with a write gate, key-diffed
`resources`/`scoreboard`/`select`. Weak spots: `main.ts` toasts are faded by `paintToast` every frame (style writes per
toast per frame); `CommandBar.update` calls `style.setProperty("--cool"/"--fill")` and `classList.toggle` on every call
(a style invalidation per tile per frame when called from the frame loop); `pulse()` forces a reflow (`offsetWidth`, OK
only because it runs per event); TD `App` re-renders the whole 800-line tree on every snapshot (`setSnap`).

## Requirements

**Geometry (HUD never resizes)**
- H1. `TOP_H` 40 and `BAR_H` 194 unchanged; canvas `top`/`height` identical before and after: 50 queued messages, a
  200-char message, a goal string of 80 chars, a board with more rows than free cells, every cooldown tile cooling.
- H2. Every new slot (message, goal, status, hint, board) has a fixed CSS box: explicit width/height or grid cell,
  `overflow: hidden`, `white-space: nowrap; text-overflow: ellipsis` (full text in `title`), `contain: layout size`
  (or `contain: strict`). Content never sets the size of a bar.
- H3. Board overflow rule (the "can't fit" case): rows beyond the free cells collapse into a last "+N more" row; your own
  row is always shown. Never grows the panel, never falls back to an overlay.

**UI/DOM frame budget (≤ 2 ms per frame of the 33 ms, at 4x CPU throttle)**
- D1. No layout reads (`getBoundingClientRect`, `offset*`, `client*`, `getComputedStyle`) in any per-frame or
  per-snapshot path. Geometry is from constants (`TOP_H`, `BAR_H`) or measured once on resize.
- D2. DOM writes only on change, gated by a key, for `message`, `goal`, `board`, status, hint and tiles. Each has a
  test counter like `writes.msg`: steady state (same inputs for 100 frames) = 0 writes.
- D3. Cooldown tiles: `cool` quantized to 1/20 (5 %) or 10 Hz, whichever is coarser; `CommandBar.update` touches
  `classList`/`style` only when the quantized value or the class actually changes. A 10 s cooldown at 60 FPS = ≤ 21
  style writes per tile, not 600.
- D4. Message fade/slide is a CSS transition or animation started by one class change, not a per-frame style write.
  The `ToastClock` "only count visible frames" behaviour may stay as a timer check (≤ 1 compare per frame), not a paint.
- D5. Message queue: one visible line, ~4 s each, max 8 pending; same `key` replaces in place; identical text within
  the TTL is coalesced (x2 counter) instead of queued. `post` and the per-frame check are O(queue), no allocation per
  frame when nothing changes.
  **Bottom-panel log (feedback 2026-12-17, CTO G1/G2; replaces this single line for "what happened" lines in the
  games that opt in with `Hud` `log: true`: Chonk Sticks, the escape games, later Capture the Flag):** a fixed 92 px
  box at the top of the bottom panel's left column (`.hud-log`, `contain: strict`; the column is 340 px, 400 px from
  1500 px: `commandBarLogic.leftWidth`, CSS `--hud-left-w`), 5 rows, newest at the bottom. Exactly 5 row nodes, made
  once and reused (`LogRing` in hudLogic.ts is a ring of 5 slots; text via `textContent`, S1); a new line rewrites one
  row's text and each row's single age class (place by transform, opacity, 150 ms fade-in on the newest: D4).
  Identical text within 4 s merges (x2). At most 4 new lines per second; the rest wait (at most 5, the oldest waiting
  dropped first). `Hud.log` writes only on change (`writes.log`; 100 steady frames = 0) and reads no layout. Tests
  (hudSlots.test.ts): 50 posts in one frame leave 5 row nodes, 0 layout reads, the canvas unmoved. The top message
  line keeps "now" notices only. Games without the log: `Hud.log` falls back to the top line.
- D6. Arcade measurement: 10 s of the heaviest scene (Castle Squabble late game; Flintlock 8 players with kill feed),
  4x throttle: HUD update (all `hud.*` calls in the frame) p95 ≤ 1 ms, Recalculate Style + Layout attributable to the HUD
  p95 ≤ 1 ms per frame, no forced reflow warnings in the console/Performance panel.

**Tower Defense (React)**
- T1. The top/bottom bars, wave banner, countdown, message line and help legend are `React.memo` components with
  primitive props; a snapshot that doesn't change their props doesn't re-render them (React Profiler / render-counter
  test).
- T2. The 3-2-1 countdown re-renders once per integer change, not per snapshot; toasts expire with one `setTimeout`
  per message (cleared on unmount), not a per-frame interval.
- T3. Measurement: wave 40, 10 s, 4x throttle: React commit time per snapshot p95 ≤ 2 ms (Profiler `onRender`
  actualDuration), bars' sizes unchanged (H1 for `.topbar`/`.bottombar`).

**Security**
- S1. All message, goal, status, hint and board text goes in with `textContent` or through `esc()`; player names and
  server `m.message` strings are untrusted. Test: a name `<img src=x onerror=alert(1)>` renders as text in board and
  message.
- S2. Colours put into `style` (board swatch, message colour) are validated against `^#[0-9a-fA-F]{3,8}$` or a named
  palette; anything else falls back to the default. `esc()` does not stop CSS injection inside `style="..."`.
- S3. No internal info in messages (no IPs, hostnames, stack traces, raw close codes beyond the existing wording).

**Tests (native, before the batched deploy)**
- V1. DOM test per slot: element is inside `.hud-top` / `.hud-bottom` (TD: the bar element), canvas rect unchanged (H1).
- V2. Write-counter tests for D2/D3 (steady state 0; cooldown ≤ 21 writes per 10 s).
- V3. Grep test (per game, step 2/3): no screen-space `label(` calls except the allow-listed world labels; no element
  appended to `.stage`/`c.hud` outside the HUD bars except minimap, edge arrow, modals, shop.

## Step 6 measurement (CTO review, 2026-12-13)

Headless Chrome (--mute-audio), 4x CPU throttle, local production builds, ~10 s each. Synthetic inputs (no local
backend): the arcade `Hud` driven per frame with Castle late-game / Flintlock 8-player call patterns; TD `App`
(Profiler build) fed a wave-40 snapshot stream from `tower/sim.py` (30 towers, ~170 monsters) at 20 Hz.
Style+layout = a forced `offsetHeight` right after the frame's HUD calls (floor with no HUD calls: p95 0.4 ms).

| Scene | HUD update p95 | HUD style+layout p95 | Notes |
|---|---|---|---|
| Castle late game | 0.9 ms | 2.8-3.0 ms (FAIL D6) | without tile cooldowns 1.2 ms, also without status 0.9 ms |
| Flintlock 8 players | 0.7 ms | 2.3 ms (FAIL D6) | fire/jump cooldown sweeps |
| TD wave 40, React update | 1.3 / 1.5 / 2.7 ms (3 runs) | bars 52/36 px unchanged | first snapshot after hello 50-80 ms (first full render) |

Cause: `.cmdtile.cooling::after { height: var(--cool) }` (hud.css): each 5 % step changes an inherited custom
property (style recalc of the tile's subtree) and a height (layout). Limit added: D7. A cooldown step costs no
layout: the sweep is `transform: scaleY()` on a full-height layer, `--cool`/`--fill` registered with `@property ...
inherits: false`, `.cmdtile` and `.cmdbar-status` `contain: strict` (fixed boxes); castle bench style+layout p95 ≤ 1 ms.

Re-run after f40edb41 (same benches, 2 runs each): Castle HUD update p95 0.8 ms, style+layout 2.3-2.6 ms; Flintlock 0.8 /
2.1-2.2 ms; TD React update p95 2.8 / 1.3 / 1.1 ms (median 1.3). Still FAIL D6/D7: the coin pulse (box-shadow keyframes,
main-thread for 0.6 s) and the tile writes each add ~1 ms p95 (Castle without both: 1.2 ms). And the sweep is invisible:
`@property --cool { inherits: false }` set on the button never reaches its `::after` (computed transform
`matrix(1,0,0,0,0,0)` with `--cool: 0.15`). D7 revised: the sweep/fill is a real child element whose own
`style.transform = scaleY(x)` is written (no custom property); the coin pulse animates only opacity/transform and restarts
without a forced reflow (`el.animate(...)` or `getAnimations()`), not `void el.offsetWidth`.
