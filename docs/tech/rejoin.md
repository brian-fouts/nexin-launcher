# Rejoin a fixed-roster game (CTO requirements)

Plan: `docs/matchmaker-spec.md` §15 (owner 2026-12-15). Scope: matchmaker-backend (`actions.rejoin`, `you_are_in`,
`GET /api/v2/me/sessions`), launcher (`/rejoin/:sessionId`, "Your games", chip), reload/rejoin in arcade, Hold'em,
Checkers and Tower Defense (frontend + backend).

Facts checked (2026-12-15):
- Tickets (`api/v2/tickets.py`): HS256 JWT, 60 s, single use (jti kept in memory until exp). Identity cookie
  `nexin_identity` is Django-signed, HttpOnly, Secure, SameSite=Lax; `identity_id` inside a ticket is not a credential.
- `REGISTRY.check_player_ticket` returns early for any rostered identity (no full/reserved check), and
  `POST sessions/<id>/tickets` hands a **join** ticket to any non-member while seats are free. So "no ticket for
  non-members" is today only enforced by the client choosing not to POST.
- Rate limits and write-Origin checks already exist on origin (corrected in round 2): `api/v2/throttles.py`
  (per-IP / per-identity DRF throttles, LocMem), `NUM_PROXIES=2`, 30/min per IP on tickets (S4, landed with §12),
  `NEXIN_WRITE_ORIGINS`. Missing for this plan: per-identity limits on tickets and `me/sessions`, and the Origin check
  on ticket/create/`identity/*` POSTs.
- Scope: 10 roster-locked games (Castle Squabble, Chonk Sticks, Capture the Flag, Skimmer Skirmish, Bling My Grunt,
  Of Fire and Fang, Een, Checkers, Hold'em, Tower Defense). The arcade page's list (`rejoin.ts`) is checked against
  `catalog.py` by `scripts/tests/test_rejoin_games.sh`, run with both arcade test suites (Een was missing until 2026-12-26).
  When the page may not go back by itself, its notice links to `/rejoin/<id>`: only a click follows it. Every page you can go back into
  closes its line as it goes (`freeSeatOnLeave`), or Chrome keeps it open and no Rejoin is offered. Browser check:
  `arcade-frontend/scripts/een-rejoin.mjs`. Bounty Hunters, Ice Shenanigans, Polar Pickup and Shroom World are not
  roster-locked and are out of scope.
- Heartbeat load, live (60 s of logs): 252 `POST server/heartbeat`/min (21 game servers x 5 s), 9 app-token/min,
  ~19 `GET games`/min. `kubectl top`: **matchmaker-backend 258m CPU** (request 100m, no CPU limit), **db 126m**.
  Each heartbeat authenticates with `App.objects.get(...)` (`api/authentication.py`) and Django's default
  `CONN_MAX_AGE=0` opens a new Postgres connection per request: ~60 ms CPU per heartbeat across the two pods.
- Launcher polls `GET games` / `GET games/<id>` every 3 s (`REFRESH_MS`), not paused when the tab is hidden.
- Workers: lab-node-1/2/4 up, 7-8% memory used; all game pods 67-87 Mi, 0 restarts, no OOMKills.

## Security

- **R1 Roster check is server-side.** `POST sessions/<id>/tickets` accepts `{"role": "player", "intent": "rejoin"}`.
  With `intent=rejoin` the server mints a ticket only if `identity_id in session.roster` and the session is live;
  otherwise `409 {"error": "You're not in this game."}` and no ticket, even when seats are free. `/rejoin/:id` always
  sends `intent=rejoin`, so a client bug can never auto-join a stranger. `actions.rejoin`, `you_are_in`,
  `me/sessions` and this check use one predicate (`REGISTRY.is_rostered_live(session, identity_id, now)`).
  Tests: rostered connected + disconnected -> 200; non-member with free seats + intent=rejoin -> 409; no identity ->
  401; complete/unknown -> 404 `ENDED`; unlocked-roster lobby leaver -> 409.
  **Added 2026-12-25 (Nexin Nebula, unlocked roster):** its leaver's seat frees at once, so a reload would find nobody "in".
  `REGISTRY.may_return` lets an identity whose last ticket for this live session was a player's use `intent=rejoin` too,
  through the normal seat count (full -> 409). A watcher, or someone with only the link, still gets 409. It adds no chip, no
  "Your games" row and changes no fixed-roster game. `GET sessions/<id>` says `may_return` so `/rejoin/<id>` knows.
- **R2 Nothing new leaks.** `me/sessions` returns exactly `game_id, game_name, session_id, state` per row (plus the
  row's `you_are_in`), only for the caller's identity, `Cache-Control: no-store`, `401` without identity. Never
  identity ids, server ids, frontend/control URLs, IPs, ports or tickets. Session ids stay uuid4; they are not
  credentials (rejoin needs the cookie + roster), already public on the game page; still never logged with identity.
  Test: exact key sets; identity B never sees A's sessions.
- **R3 Ticket replay and leakage.** Tickets stay 60 s, single use, bound to `game_id` (no change). Game pages remove
  `ticket` with `history.replaceState` as soon as the server says hello (before any other fetch, image or link
  click), keep `session_id`. The four game frontends' nginx send `Referrer-Policy: strict-origin-when-cross-origin`
  (or stricter) so a ticket never leaves in a Referer. Replaying a used ticket still fails server-side; the page
  then takes the rejoin hop (R5), never retries the ticket.
- **R4 CSRF.** Tickets are minted only by `POST` (never on `GET /rejoin` or any GET). Keep SameSite=Lax (cross-site
  POSTs carry no cookie). Add an `Origin` check on `POST sessions/<id>/tickets`, `games/<id>/sessions` and
  `identity/*`: Origin must be the launcher origin (absent Origin from same-origin fetch allowed only if
  `Sec-Fetch-Site` is `same-origin` or missing); otherwise 403. A forged link to `/rejoin/<id>` can at most put the
  victim back into their own game. Tests: foreign Origin -> 403; launcher Origin -> 200.
- **R5 Redirects are allowlisted; no loops.** `/rejoin/:id` accepts only a canonical UUID (`UUID_RE`, else the ended
  page, id not echoed). It `location.replace`s only to the `url` from the ticket response and only if its origin is in
  the launcher's fixed list of game origins (`https://game.`, `arcade.`, `holdem.`, `towerdefense.loki-console.com`
  or whatever the build constant lists); anything else -> show the row. Game pages build the hop URL from their
  compile-time launcher origin + `/rejoin/` + UUID-checked `session_id`, never from a query parameter. Loop guard:
  sessionStorage key `rejoin:<session_id>` with a timestamp; at most one hop per 30 s per session per tab; a second
  failure shows the notice in the HUD status slot with a link to the launcher. Tests on both sides, incl. a
  non-UUID `session_id` and a ticket response pointing at `https://evil.com`.
  **A person's click is not an automatic hop (2026-12-26).** The links "Go back to your game" (after the notice, and on
  "Connection lost.") go to `/rejoin/<id>#click`. The launcher takes the mark off its address before anything else
  (`history.replaceState`, so it also works with storage blocked) and lets that one load pass the 30 s guard, which it still
  records; while the server can't give the seat back yet it tries again for up to 8 s, at least 1.5 s apart. No page ever moves
  by itself to an address with the mark, so each round needs another click: Back, a reload and the plain address count as
  automatic. A crafted link with the mark does what R4 allows: it puts you back into your own game, once per click on it.
- **R6 Rate limits.** Reuse `api/v2/throttles.py` and the existing S4 per-IP rates / `NUM_PROXIES` (client IP never
  the first XFF entry). Add: `POST sessions/<id>/tickets` 30/min per identity and 60/min per IP; `GET me/sessions`
  60/min per identity. 429 with `Retry-After`. Tests: 429 after the limit; spoofed leading XFF entry does not reset
  the bucket.
- **R7 Session end.** On `complete`, abandon (arcade 90 s / lobby 120 s, Checkers lobby 120 s) or the 15-minute
  grace: the session drops out of `me/sessions` and `actions` on the next request (no stale chip longer than one
  poll), `POST tickets` -> 404 `ENDED`, and a ticket minted just before the end is refused by the game server
  ("This game has ended." in the HUD slot, no hop). After a rematch, `/rejoin/<old id>` shows "This game has ended"
  plus the game's link; it never auto-joins the rematch. Games must not re-create a closed session id on a late
  ticket. Tests per family (S-standard item 7).
- **R8 Identity scope.** The identity cookie stays on the launcher's host; game frontends never receive or store it.
  Rejoin restores the seat by `identity_id` from the ticket only, never by name or a client-sent seat/entity id.

## Performance

- **P1 Heartbeat cost (fix in this plan).** Each heartbeat <= 5 ms CPU on a Pi. Do both: `CONN_MAX_AGE=60` +
  `CONN_HEALTH_CHECKS=True` in `config/settings.py`, and cache the `App` lookup in `AppJWTAuthentication` in-process
  for 60 s (keyed by app_id; invalidated on app secret change/delete). Targets at 21 servers, idle play:
  matchmaker-backend <= 80m, db <= 30m in `kubectl top` (today 258m / 126m). Test: N authenticated heartbeats do
  <= 1 `App` query (`django_assert_max_num_queries`). Heartbeat interval stays 5 s; rejoin must not shorten it.
  *Done 2026-12-15 (step 3): App cache only; `CONN_MAX_AGE` stays 0. Under daphne each request's sync code runs in
  its own thread (Django 5.2 `ThreadSensitiveContext`), so persistent connections would leak one per request (Django
  ticket #33497). With the cache a heartbeat makes no query and opens no connection. Pooling (`OPTIONS.pool`, needs
  `psycopg[pool]`) is the option if other endpoints still cost too much.*
  *Measured 2026-12-15 (step 9, 5 readings 1 min apart, ~20 min after rollout, 21 servers idle): matchmaker-backend
  49/42/33/36/51m (target met), db 77/32/32/32/35m (77m = residue of a pg_stat_activity sampling loop; steady ~32m,
  just over 30m). Cause, from `pg_stat_database` deltas over 60 s (pg_stat_statements is not installed): nexin 31 new
  connections/min, 46 transactions/min; heartbeats are 252/min but only the App cache refresh reaches the DB, at most
  12/min (12 Apps, one lookup per App per 60 s), so heartbeats are under 40% of the connection churn. The rest is the
  launcher/API traffic outside heartbeats and Postgres's own background work over 6 databases (autovacuum visits each
  of nexin, checkers, holdem, towerdefense, postgres, template1 every minute: ~2 transactions and ~900 tuples read per
  database per minute even when idle). Heartbeat DB work is not the cause, so the pooling fallback was not applied;
  db at ~32m vs 126m before is accepted. Next lever if needed: `autovacuum_naptime` 5min on the db pod, or pooling
  for the non-heartbeat endpoints.*
- **P2 Endpoint cost.** `me/sessions` walks the live sessions once (no DB, no per-server prune of everything):
  <= 5 ms p95 at 200 sessions on a Pi. `actions.rejoin` adds O(1) per row.
- **P3 Polling.** "Your games" uses `me/sessions` at 10 s (not 3 s), only when an identity exists, paused while
  `document.hidden`, refetched on window focus and on landing-page mount. Existing 3 s `games`/`game` polls also
  pause while hidden (`refetchIntervalInBackground: false`). `/rejoin/:id` makes 1 GET + 1 POST when it goes
  straight on. **Sooner after coming back (2026-12-26):** while a match of yours still says Playing, "Your games" and the
  match shown on `/rejoin/:id` are asked for every 1.5 s, for 12 s after the page opened or was shown again
  (`cameBack.ts`), then every 10 s; never while hidden, idle or ended. That is at most 40/min, under the 60/min per identity
  and 120/min per IP. The rest of the wait is the game's own 5 s heartbeat: Rejoin shows up to about 6.5 s after leaving.
- **P4 Reconnect cost in games.** A rejoining socket gets one full-state snapshot: <= 64 KB JSON for arcade games,
  <= 16 KB for Hold'em/Checkers/TD, built in <= 2 ms on a Pi and sent outside the tick loop's hot path (no per-tick
  full snapshots to everyone). No game tick exceeds its existing budget during a reconnect.
- **P5 Frontend.** Rejoin/strip/hop code runs once at load, outside the render loop; no new npm/pip dependencies;
  <= 2 KB gzip per frontend.
- **P6 Pods.** No new pods. After the P1 fix, set matchmaker-backend `requests.cpu` to the measured p95 x 1.2
  (expect 100m holds; raise if not) and keep `limits.memory` 512Mi (87Mi used). Game backends unchanged (67-84Mi
  used, limits hold 1.5x). Sum of requests on the 3 workers stays below allocatable with any one worker down.
  *Done 2026-12-15: p95 51m x 1.2 = `requests.cpu: 62m` in `infra/k8s/matchmaker/backend.yaml` (checked by
  `infra/k8s/tests/test_k8s.sh`).*

## State-restore test standard (every roster game, backend)

One test module per game family (`arcade/tests/test_rejoin.py` parametrized over the roster-locked arcade games, Hold'em, Checkers,
TD), using the real room/session code with a fake clock, no sleeps, < 2 s per game:

1. Two identities A, B (TD: A only) join with tickets and start; advance to a non-trivial state (A has score/kills,
   gold/items or chips/hole cards, B has moved/acted; Checkers several moves; TD wave >= 2 with towers).
2. Snapshot A's per-player state from the game's own state object (seat/entity id, team/colour, host flag, score,
   inventory/gold/chips, position, cooldowns).
3. Close all of A's sockets; advance time below the abandon window (arcade 60 s of ticks; TD paused).
4. Redeem a **new** ticket for the same `identity_id`, connect.
5. Assert: same seat/entity id, team/colour, host flag (if no one else took it); per-player state equals the snapshot
   or evolved only by the rules for the disconnected period (Hold'em: check-fold, chips as rules dictate); no
   duplicate entity; first message to A is a full state; B's state unchanged except A's connected flag.
6. Privacy: A's private state (hole cards, fog-hidden info) goes only to A's sockets; B and watchers never get it.
7. A different identity C with a valid player ticket cannot take A's seat; after the abandon window/complete, A's new
   ticket is refused and no session is re-created.
8. Two sockets for A: both receive updates; closing one leaves A connected.
9. Frontend (per family, its own test file, e.g. `arcade-frontend/src/rejoin.test.ts`): reload with used ticket ->
   exactly one hop; URL has no `ticket` after hello but keeps `session_id`; guard blocks a second hop within 30 s;
   notice renders in the HUD status slot, nothing over the play area; nginx config sets `Referrer-Policy`.

A game that cannot pass 5 without code changes gets them in its step; no game is skipped.
