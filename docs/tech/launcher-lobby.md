# Launcher lobby: rosters fill before launch (CTO requirements)

Plan: `docs/matchmaker-spec.md` §13 (owner 2026-12-13). Scope: matchmaker-backend lobby model/API + launch with a
lineup, SDK `nexin_game/server.py`, launcher `LobbyPage`, in-game lobby/Invite removal in arcade, Checkers, Hold'em,
TD registration, share guard test, deploy. Builds on `docs/tech/sharing-links.md` (S1-S10, P1-P4 still apply).
Supersedes `docs/tech/checkers-lobby.md` lobby items once step 5 lands.

Facts checked (2026-12-13, origin/main f410d808 / live cluster): matchmaker-backend is 1 replica, daphne (ASGI; sync
views run in a thread pool), registry is in memory behind one `threading.RLock`. Live use: 74m CPU, 85 Mi
(request 100m/192Mi, limit 512Mi). Identity = signed cookie, no DB row (polls need no DB). Tickets: HS256 JWT,
60 s, single use (jti in memory). Throttles exist (`api/v2/throttles.py`, per-IP and per-identity). Cookie
SameSite=Lax; `game.`, `arcade.`... are **same-site** with `matchmaker.loki-console.com`, so Lax alone does not stop
a same-site POST. matchmaker-backend restarts on every deploy of it (pod age 14 min today): lobbies die on each
matchmaker deploy. arcade-backend runs several releases at once (old ones draining).

## State and concurrency

- **L1 One lock, no I/O under it.** All lobby reads/mutations go through `Registry` under its existing lock. The
  control call to the game (Start) happens **outside** the lock: lobby goes `open -> starting` (under lock, records
  a start token), control call, then `starting -> launched` or back to `open` with an error (under lock, only if the
  token still matches). Test: two concurrent Starts (host click + auto-start when full) create exactly one session
  (control stub called once); sit/stand during `starting` -> 409.
- **L2 Atomic seats.** Sit checks free seat + not already seated + layout rules in one locked step; last-seat race
  (two threads) -> one wins, other 409. Even-teams / min-humans / bots_max validated on Start under the lock.
- **L3 Bounded memory.** Cap open lobbies (500 total, 3 open per creator identity; 429/409 beyond), max lifetime 30
  min from creation (then closed "game abandoned"), names <= existing `clean_name` length, settings validated by the
  existing per-game settings schema. Expiry runs in the existing prune path, not a scan per poll (sharing P1).
- **L4 Lobby ids** = `uuid4()` from the matchmaker, S1 format check on every `/lobbies/<id>` route; unknown, closed
  and malformed ids give the same 404 body. A lobby id is not a session id (session is created at Start). The poll of
  a live or recently ended match's id (an invite link `/join/<session_id>`) answers 200 `{"not_lobby": true}`, so
  opening an invite link makes no failing request (2026-12-14); writes still 404.
- **L5 Presence vs hidden tabs.** The plan's "poll paused when hidden + 10 s no poll = left" drops the host the moment
  they switch tabs to paste the invite link. Required: visible poll 1.5 s, hidden poll every 5 s (do not stop);
  presence timeout 30 s; host handover after the same 30 s. Stop polling only on closed/404/redirect. Test both
  timers with a fake clock.

## Restart loses lobbies

- **R1** Accept in-memory (single replica, lobbies last minutes). The lobby page on 404 shows "This lobby closed"
  plus **Create again** with the same game + settings (one click, goes through normal create + throttles). Test.
- **R2** `deploy.sh matchmaker-backend` is the only thing that wipes lobbies; deploy it once per batch (step 9),
  never in the middle of a verifier two-browser run. Running games are unaffected: game servers re-register on 404
  (existing), sessions come back from heartbeats with `roster_locked` (test: registry rebuilt from a heartbeat keeps
  the lineup roster and refuses a 3rd player).

## Ticket security for the lineup handoff

- **T1 Lineup only server-to-server.** `lineup` travels only in the control call (in-cluster `control_url`, Bearer
  `control_token`, `hmac.compare_digest`, never routed by Ingress). Lineup entries carry identity ids and server-side
  names (from the identity cookie), bots carry no user text (`bot: true`, game names the bot).
- **T2 Game re-validates the lineup.** SDK `handle_control` rejects (400, no session created) a lineup with: seats
  out of the registered layout, duplicate identity, more entries than seat cap, more bots than `bots_max`, unknown
  keys. Session is born `in_progress` + `roster_locked`, roster = lineup humans. Test each rejection.
- **T3 `go` tickets per viewer, minted lazily.** A rostered human's player ticket is minted on **their own** poll
  (identity from cookie only), not all at Start, so the 60 s TTL starts at delivery; if unused and expired, the next
  poll mints a fresh one until they connect or the session is abandoned. A poll never contains another viewer's
  ticket/go URL; non-rostered viewers get Watch only (if `watchers_allowed`). Response `Cache-Control: no-store`.
  Ticket keeps existing claims (single use, 60 s, game_id, session_id, role=player); seat/team in the ticket is
  informational: the game seats by the **lineup**, and `join` refuses any identity not in the lineup for locked
  sessions (existing refusal; test with a valid ticket of a non-rostered identity).
- **T4 No leak in the lobby payload.** Same rule as sharing S2: per seat only `{team, seat, name, host, bot, you}`;
  never identity ids of others, server_id, control/frontend URLs, IPs, the start token. Test exact key sets.
- **T5 Writes are same-origin.** Lobby POSTs (`sit|stand|bot|bots|start`, rematch-to-lobby) require the identity
  cookie, JSON body, and `Origin == https://matchmaker.loki-console.com` (dev origin in settings); else 403. Reason:
  SameSite=Lax does not block same-site POSTs from the game hosts. Host-only actions check host from the cookie.
- **T6 Rate limits.** `GET lobbies/<id>` throttled **per identity** (fallback IP) 120/min, plus per IP 600/min (two or
  more browsers behind one home NAT must not trip it; the sharing S4 120/min per IP on `sessions/<id>` would be hit by
  3 lobby tabs, so do not reuse that bucket). Lobby POSTs 60/min per identity. Create keeps 10/min per IP. Tests: 429
  + `Retry-After`; 3 identities on one IP polling at 1.5 s are not throttled.

## Start timeout and launch failures

- **F1** Control call timeout 5 s, no retry inside the request. Failure/timeout/non-2xx -> lobby back to `open`,
  message "Couldn't start, try again" (no upstream text, host, port or status passed through). Test with a stub
  that times out.
- **F2** Start picks only a live, non-draining server whose registration has `lobby` (see D2). None -> 503 "No game
  server available, try again" and the lobby stays open.
- **F3** Game side: "Starting..." waits <= 10 s for rostered humans, then plays. No rostered human connected within
  60 s -> session completed `abandoned`, sim loop stopped, bots freed (no bot-only session keeps ticking). Test with a
  fake clock in SDK and in `room.py`.
- **F4** Lobby keeps `launched` state (and the `go` per human) for 60 s after launch, then it is removed; the launcher
  game page's Resume covers later returns.

## Polling vs WebSocket cost

- **C1** Polling is fine; no WebSocket for the lobby. Budget: poll handler <= 5 ms p95 on a Pi worker, 0 DB queries,
  response <= 2 KB. At 30 concurrent lobby viewers (~20 req/s) that is < 10% of one core.
- **C2 AWS.** Each poll is a CloudFront request ($0.01 per 10k HTTPS). Polls stop on closed/launched/404 and the 30
  min lobby lifetime (L3) bounds a forgotten tab to ~1,200 hidden + visible polls. Expected < $0.10/month.

## Deploy order and old/new compatibility

- **D1** Order (step 9): `matchmaker-backend` alone first, confirm Ready + an old-style registration still works,
  then `matchmaker-frontend` and the games. New matchmaker serves both: servers without `lobby` keep the old create
  path (session URL at Create). New game servers must never be deployed before the new matchmaker.
- **D2** Lobby flow is chosen per server capability, not per game id: Create returns `{lobby_id}` only if every
  live, non-draining server for that game registered `lobby`; Start only targets such a server. Old arcade releases
  that are draining keep their running sessions and heartbeats.
- **D3 Step 8 guard.** "Refuse registrations without `lobby`" must not cut off draining old releases: deploy step 8's
  refusal only after `kubectl get pods -n arcade` shows no pre-lobby release (or exempt re-registration of a server
  id with live sessions). Refusal is a 400 with a plain message; SDK logs it and keeps its existing retry backoff (no
  hot loop). Test both.
- **D4** SDK old create body (no `lineup`) keeps working until step 8 (plan's test). `lobby` and `roster_locked` are
  validated at registration (types, ranges, teams <= 4, seats <= 16, names <= 16 chars), bad -> 400.

## Guard test

- **G1** `scripts/tests/test_no_share_in_games.sh` also fails on: `navigator.clipboard` writing a link, `aria-label`
  or `title` containing Share/Invite, any import of a `share` module, and a `/join/` URL built in a game `src/`.
  Must run in the normal test entry points (exit non-zero) and have a self-test: a temp fixture file with
  `navigator.share` makes it fail.

## Pod resources

- **P1** No new pods. matchmaker-backend stays 100m/192Mi request, 512Mi limit; after deploy `kubectl top` <= 130 Mi
  with 5 open lobbies (1.5x headroom over today's 85 Mi stays under the request). Game backends unchanged: launch with
  a lineup must not raise arcade-backend over its 128Mi request at play load (check `top` after the CTF 2x6 bots
  run).
- **P2** No frame-budget impact: in-game "Starting..." is static DOM, no render-loop work while waiting.

Security review a5dc4fd2 (`not_lobby` on GET lobbies/<id>, 2026-12-14): PASS, no new oracle. Session ids are canonical
UUIDs (122 random bits: not enumerable). `GET /api/v2/sessions/<id>` (AllowAny, SessionInfoThrottle) already tells a
live match (200 + game, roster row) from an unknown one, and for recently ended ones returns game_id/slug: a superset of
the 1 bit `not_lobby` adds. lobby_detail keeps AllowAny + LobbyIdentityThrottle + LobbyIPThrottle, no-store, the path id
is not echoed, writes still 404 for a match id, and closed-memory expiry matches CLOSED_MEMORY_SECONDS (test).
