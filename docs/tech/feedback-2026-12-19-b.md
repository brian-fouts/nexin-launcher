# Feedback batch 2026-12-19 (b): CTO requirements (mode=plan, 2026-12-20)

Plan: [docs/feedback-2026-12-19-b.md](../feedback-2026-12-19-b.md#steps) (44068cef, branch work/fb-1219). Existing
docs still apply: `sharing-links.md` (S1-S10, S7 amended for step 5), `launcher-lobby.md`, `skimmer-skirmish.md`
(T1-T7, T3b, R1), `chonk-sticks.md`, `of-fire-and-fang.md`. Each item is checkable in review.

## Facts measured 2026-12-20 (read before steps 6-8)

- `kubectl top`: arcade-backend releases 5-13m CPU, 68-70 Mi; lab-node-2 3.93 cores (98 %) busy with CircleCI
  `build-docker-*` pods (request 100m, **limit 3 CPU**, one on each of lab-node-1/2/4) next to matchmaker-backend,
  Traefik and frontends. arcade-backend runs on lab-node-1 and lab-node-4, the same nodes as two build pods.
- Prometheus (`arcade/metrics.py`, live since 2026-12-19): only Een has played since; tick p95 0.48 ms, loop lag p95
  1.9 ms / p99 3.7 ms. **No Skimmer bot match has been recorded yet.**
- Code: Skimmer T3b gate (6v6 bots, 600 ticks) measured Mac p99 0.51-0.79 ms, max <= 0.89 ms (review 2026-12-16);
  Pi ~2.5x = ~2 ms p99 = 6 % of a 33 ms tick. Bots alone at one 6v6 room are not near one core. Suspects for the
  felt lag, in order: (1) CPU contention from 3-core CI builds on the same Pi (Pi 5s also clock down when all 4 cores
  run hot); (2) several bot rooms at once in one Python thread (loop lag adds up across rooms); (3) a regression since
  2026-12-16 (Skimmer `view()`/broadcast is not in the T3b gate).

## Step 7 decision (Skimmer bot load)

- **D1 Rejected: separate bot pod.** Bots live inside the sim (perception, steering, aim on the same state each
  tick); splitting means per-tick RPC and a duplicated sim. Not worth it at ~2 ms.
- **D2 Not now: process per room.** Only if, after D3, `sum(rate(arcade_tick_seconds_sum[5m])) +
  sum(rate(arcade_broadcast_seconds_sum[5m]))` for one release exceeds 0.5 (half a core) at the busiest hour, or
  loop lag p95 > 10 ms with CI idle. Record the query result in `skimmer-skirmish.md` either way.
- **D3 Do now (step 8 builds it):**
  a. arcade-backend (both release templates in `infra/k8s/arcade/arcade-backend-releases.yaml` and `backend.yaml`):
     `requests.cpu` 250m -> **1000m** for the newest release only if the release controller can tell; otherwise
     **500m** for all (4 releases x 500m = 2 cores, fits: workers have 12 cores allocatable). Still **no CPU limit**
     (a single GIL thread must never be CFS-throttled). Memory unchanged (128Mi / 384Mi; peak 70 Mi live).
  b. CircleCI `build-docker` (a DaemonSet, one docker daemon per worker, so no anti-affinity possible):
     `limits.cpu` "3" -> **"2"**, request stays 100m, so a build always leaves 2 cores and loses CPU-weight
     contention to arcade-backend's >= 500m request. File: `infra/k8s/circleci/build-docker.yaml`, with a
     `test_k8s.sh` assertion.
  c. One live 60 s Skimmer 6v6 bot match (verifier, one pass) reading from Prometheus: tick p95, bot p95, broadcast
     p95, loop lag p95/p99 for `game="skimmer-skirmish"`, once with CI idle and once during a build. Numbers into
     `skimmer-skirmish.md` "Feedback 2026-12-19" section.
- **D4 Budget (step 8 done means):** Pi, 6v6 bots, live: Skimmer tick p95 <= 5 ms, broadcast p95 <= 5 ms, loop lag
  p95 <= 10 ms and p99 <= 33 ms (one tick) **including while a CI build runs**. Two 6v6 bot rooms at once: loop lag
  p95 <= 15 ms. If a number fails, the fix is cheaper bot thinking in the hot function the profile names
  (`cProfile` of the T3b test, <= 1 min), not more CPU.
- **D5 Tests (step 8):** T3b gate stays (Mac p99 <= 5 ms, CI asserts <= 10); add the broadcast/view cost of 12
  sockets to it (view build p99 <= 3 ms Mac); `test_k8s.sh` asserts arcade-backend cpu request >= 500m and no cpu
  limit, build-docker cpu limit <= 2. "One heavy room doesn't raise another room's p95" is
  not a unit test (one thread by design); replace it with the two-room live number in D4.

## L: launcher and game frontends (steps 1-5)

- **L1 Gestures (steps 1-2).** `overscroll-behavior: none` on html/body; `touch-action: none` only on the play
  view/canvas (not on menus, text inputs or the HUD chat). Right-button `mousedown` and `contextmenu` prevented only
  on the play view. Listeners registered once per page and removed on teardown (vitest: after 3 match start/stop
  cycles the listener count is unchanged). No per-frame cost.
- **L2 No navigation trap.** `beforeunload` only while `inMatch`; off on game over, Leave and redirect. Back guard:
  at most one `history.pushState` per match, the second Back leaves; never a loop of re-pushes (vitest: 5 Backs ->
  left after the 2nd). `navGuard.ts` identical in the 4 frontends (a test diffs them, or one shared copy as the
  shared-art check does). Hint text via `textContent`, in the HUD hint slot.
- **L3 Games grid (step 3).** Pure CSS grid; no JS resize listener. Card images keep `loading="lazy"`, fixed aspect
  box (no layout shift). Games page first render <= 2 ms UI work per frame at 4x throttle.
- **L4 Open sessions endpoint (step 4).** `GET /api/v2/sessions/open`, AllowAny:
  a. Rows from `_session_row` / `REGISTRY.lobby_row` with exactly S2's keys + `game_id, game_name, slug, kind`
     (`lobby`|`live`); never server_id, URLs, hosts, IPs, `created_by`, identity ids. Key-set test anonymous and
     signed-in.
  b. Only joinable: lobby with a free seat, live session in a game that takes joiners with a free seat; complete,
     full, draining-server and roster-locked-live rows excluded (tests each).
  c. Capped: newest first, at most **20** rows, `?limit` not accepted (no unbounded list); O(sessions) from the
     in-memory registry, <= 5 ms at 200 sessions (pytest).
  d. `Cache-Control: no-store` (per-viewer `actions`); per-IP throttle scope `sessions_open` **30/min** (a tab polls
     12/min; shared NAT). 429 test; spoofed leading XFF doesn't reset it (S4).
  e. Frontend polls >= 5 s, stops when `document.hidden`, one request in flight at most, backs off to 30 s on 429.
  f. Host/game names rendered as text (S8 injection test on the strip).
- **L5 Per-game link previews (step 5; S7 as amended).**
  a. Build script reads the committed catalog (no network at build), writes `dist/g/<slug>/index.html`; slug regex
     `^[a-z0-9-]{1,64}$`, else the build fails. Attribute values escaped (`&<>"'`).
  b. nginx: `location ~ "^/g/([a-z0-9-]{1,64})(/.*)?$"` -> `try_files /g/$1/index.html /index.html`,
     `Cache-Control: no-cache` like `/`; `/assets/` rules unchanged (still no SPA fallback). nginx config test for a
     known slug, unknown slug (generic page, 200) and `/g/../etc` (no traversal).
  c. The app treats the path slug as cosmetic: the session id decides the game; a link with the wrong slug opens the
     session's real game (vitest). Old `/join/<uuid>` and `/games/<slug>` keep working.
  d. S6 return-to allowlist extended with exactly `^/g/[a-z0-9-]{1,64}(/join/<uuid>)?$`; the S6 reject list gains
     `/g//evil.com` and `/g/x/join/not-a-uuid`.
  e. og:image per game 1200x630, <= 300 KB, from the listing picture (no new art pipeline); test checks size and
     dimensions.

## G: game steps (6, 9-15)

- **G6 Grenade reach (step 6).** The server must not trust a client-reported size: area stays VIEW_AREA (owner
  rule 17); the box is the latched, clamped aspect the server already uses for the view. Clamp target = the view
  box **plus VIEW_MARGIN (96 px)**, centred on the server ship, which covers the predicted-vs-server ship offset
  (240 px/s x <= 250 ms RTT = 60 px). The client must never draw more map than that box: if the canvas aspect is
  outside ASPECT_MIN/MAX, the camera shows the clamped box (fill rule stays: zoom on the clamped aspect), so every
  visible point is reachable and nothing past it is. Tests: clicks on a grid across the visible box at 3 canvas sizes
  (1280x720, 1920x1080, 2560x1080) with the ship moving at full speed and 200 ms lag: burst == click; a click past
  box+margin is clamped (no throw past the screen); bots keep BOT_SCREEN. Wall face nearer the click (rule 33) test.
  No tick cost change (O(1) per throw).
- **G9 e_gasp ban (step 9).** Guard tests in each frontend scan built `public/`/`dist` audio names and source string
  literals; `sounds.json` rows removed. No dangling clip id (test that every played id resolves).
- **G10 Chonk sounds (step 10).** Each new file mono, <= 128 kbps, <= 120 KB, <= 2.5 s; total Chonk SFX <= 1.5 MB;
  decoded once and cached, no decode on play; at most 8 Chonk SFX voices at once (oldest dropped). Credits per file.
- **G11-G13 Chonk rules (steps 11-13).** Server-authoritative only; the deny reads server HP/shield at the catch,
  no new client input. Tick cost unchanged (bleed at catch = one multiply from the path length already computed).
  The team-kill path keeps `_credit` single-sourced (no second kill/death code).
- **G14 Chain smoothing (step 14).** Smoothing runs once per throw/path change, never per tick per link; smoothed
  path <= 64 points (cap tested); server tick with 12 hooks out p99 <= 3 ms Mac (CK4 unchanged); view payload per
  chain <= today + 10 % (points quantised as today); client draws from the shared points, 0 allocations per frame in
  the chain draw (vitest counter), chain draw <= 1 ms/frame at 4x throttle with 12 chains.
- **G15 Fang grips (step 15).** Pose/attachment changes only: no new bones, no new meshes; fang-worker tris and
  texture memory unchanged (+- 2 %); grip check in tests, not per frame.

## Resources and security summary

No new pod, DB table, dependency or AWS cost. Resource changes: D3 only (arcade-backend cpu request, CI build cpu
limit). Sum of worker requests stays well under allocatable (12 cores; arcade +1 core worst case).
New public endpoint: L4 only (throttled, capped, no-store). New public static files: L5 only (catalog text, escaped).
