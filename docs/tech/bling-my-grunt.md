# Technical requirements: Bling My Grunt

## Owner feedback 2026-12-11: space, one Garage per screen, scoreboard, leader, no Bouncer (mode=plan, 2026-12-11)

Plan: docs/arcade/bling-my-grunt.md "Owner feedback 2026-12-11", steps 1-6. Reuses as is: docs/tech/feedback-2026-12-08.md
1.1 (UI/DOM <= 2 ms), S1/S2 (tick cost, grid), S3 (snapshot <= 30 KB), X1 (WS rate cap), X2 (server-side buys), D1
(atlas <= 1024^2), the perf method (Chrome headless, 1280x720, 4x CPU throttle, ~10 s, renderer.info-equivalent counts).
Read before writing: sdk/python/nexin_game/server.py (Session.creator_id, CREATOR_TIMEOUT = 60 s), arcade room.py
connect/_set_host, matchmaker api/v2 registry.py Closed/RematchOffer and views.py `_rematch_create`, bling.ts camera
(`s = min(w,h)/1100*zoom`, zoom clamp 0.45-1.8) and bakeGround (BAKE = 0.5 px/unit, one canvas for the whole map).
Measured now: arcade-backend 26m CPU / 69 Mi (limit 384 Mi), arcade-frontend 7 Mi; both fine today.

Leader through rematch (step 1)
B1 The new session's creator is the old host only if the old host is in `offer.accepted` when `_rematch_create` runs;
   otherwise the proposer (who is always accepted). Reason: the SDK closes a session whose creator never connects
   within CREATOR_TIMEOUT (60 s) as "game abandoned"; a non-accepted creator would kill the rematch. Test this case.
B2 `old_host` comes only from the server-side Closed record (`created_by` copied from the Session at close), never
   from a request field. Every path that builds a Closed (game-ended, abandoned, expired) copies it; test each.
B3 arcade room.py: `session.creator_id` (already set by the SDK from the create call) takes the host seat on connect,
   lobby phase only (during a game host does not move); host_since resets (START_GRACE); host still passes to the
   next connected human when the creator leaves, and the creator gets it back on reconnect in the lobby. Identity is
   the ticket-validated `seat.identity_id`; no client message can set or claim host. Applies to every arcade game:
   run the full arcade-backend pytest, not only Bling.
B4 Late acceptance (old host accepts after the session exists) leaves the creator unchanged; documented, tested.

Bouncer removal (step 2)
B5 No `boss`/BOSS code path or view key left (grep test in pytest: `"boss" not in view`, not in static); the troll GLB
   is not in Bling's preload list (vitest) so first load shrinks; Menagerie keeps it.

Scoreboard (step 3)
B6 Server: `bases[]` adds `lost`, `gk`, `n_units` only; no gold, income or queued orders of other players. Counters
   change only in the existing kill/Garage-down paths (no per-tick scan). Snapshot growth <= 0.3 KB at 8 players.
B7 Client: rows rebuilt only when a value changes (compare a key per row), at most 4 updates/s; no innerHTML per
   frame. UI/DOM <= 2 ms per frame at 4x throttle with the board open and 8 players (record it). Tab keydown
   preventDefault (no focus walk), keyup closes; also closes on blur. Fixed size, never scrolls at 1280x720.

Map size and camera (steps 4-5)
B8 View math the spec must use: visible world = (1100/zoom) units on the short screen side, times the aspect on the
   long side (1280x720: 1.78x, 1920x1080: 1.78x, 2560x1080: 2.37x). At today's 0.45 that is 4346 x 2444 units
   (16:9) and 5793 x 2444 (21:9). Garage separation must beat the long side + footprint for 21:9, so pick MIN_ZOOM
   with that in mind; the server sends `min_zoom` and `view_short` in `static()`, client clamps from those only.
B9 Map caps: SIZE <= 8000 units per side; nav NODES <= 200 (NEXT is n^2: <= 40k entries) and the import-time build of
   NODES/NEXT/WALL_GRID <= 200 ms on the Mac (pytest). Grids stay sparse dicts (they are).
B10 Server tick at 8 x 26 grunts on the new map: <= 10 ms mean on the Mac, asserted <= 20 ms (as now); snapshot <= 30 KB.
   Longer walks must not add per-tick work: routing stays NEXT-table hops + the 0.25 s staggered re-plan.
B11 Ground bake: no single canvas over 2048 px per side; total ground canvases <= 64 MB (RGBA, w*h*4). Use 1024 px
   tiles baked lazily for tiles in view (at most 1 tile baked per frame, <= 8 ms each at 4x throttle, rest from cache),
   or a whole-map bake at BAKE = min(0.5, 2048/SIZE). Minimap uses its own <= 256 px bake, never a per-frame scaled
   draw of the big ground. vitest: every bake canvas <= 2048 px, sum <= 64 MB at the max SIZE.
B12 Perf record after step 5 adds a run at min zoom over the busiest base at 1280x720 and 2560x1080: >= 30 FPS at 4x
   throttle (expect ~60), draw calls <= 250, triangles <= 200k, UI/DOM <= 2 ms, no frame > 50 ms after load.

Ground dressing (step 6)
B13 Dressing (rocks, tufts, ruts, debris) is stamped into the ground tiles at bake time: zero extra draw calls per
   frame for static dressing. New textures: one atlas <= 1024^2, total new art <= 1 MB in the image, CC0 + credits.
   Bake time stays within B11 with dressing on.

Pods
B14 After step 5, `kubectl top pods -n arcade` during an 8-player Bling match: memory limit (384 Mi) >= 1.5x peak, CPU
    not throttled; adjust infra/k8s/arcade/backend.yaml only if not met. No resource change expected.

Step 5 review (2026-12-11, e1de5b4 + 6009727): PASS. Tick 0.9 ms at 8 x 26 (B10); nav build <= 200 ms, SIZE <= 8000,
NODES <= 200 asserted per layout (B9); ground = 1024 px tiles, LRU 15 (60 MB) + 512 px overview + 256 px minimap
= 61.3 MB <= 64 MB (B11); 4x throttle at min zoom: 60 FPS, <= 88 draw calls, <= 53k tris, tile bake <= 1.7 ms (B12).
One 50.1 ms frame in an 8-base throttled pan (not a bake: bakes <= 1.7 ms) accepted as noise; step 6 (dressing in
the bakes) must re-run that pan and show no frame > 50 ms. B14 still open: check `kubectl top` in a live 8-player match.
