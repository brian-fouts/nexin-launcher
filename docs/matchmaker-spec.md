# Matchmaker spec (v2)

> Status: **design, not built.** Derived from the owner's answers in [matchmaker-vision.md](matchmaker-vision.md)
> (2026-11-28). Owner rules are stated plainly; choices Claude made to fill gaps are marked *(design choice)*.
> Build order: [build-plan.md](build-plan.md).

## 1. Rules (owner decisions)

**Games**
- A game is listed **only while its server is registered and heartbeating**. A stopped game falls off the list; the
  matchmaker keeps **no long-term memory** of games or closed sessions.
- Each game is exactly one **mode**: `creatable` (users create sessions) or `singleton` (one persistent open world).
  The two never mix in one game.
- A game's **app id + secret** exist only between the matchmaker and that game's server. **No user ever sees them.**

**Identity**
- Identity = **Discord sign-in** or an **alias**. **No passwords.**
- Alias: a name, no password, stored in a cookie, reused on every visit; no cookie → the landing page asks for one.
  **No renaming. Names need not be unique** (aliases and Discord names may collide).
- **Without an identity you can browse and watch, nothing else** (no playing; chat doesn't exist yet).

**Sessions (creatable games)**
- Anyone with an identity can **create** a session: game settings + **[x] Allow watchers** (default on). The
  creator never sets the watcher count; the game does.
- **Join** (play) only while a seat is free. **Watch** only while watchers are allowed and below the game's limit.
  **A watcher never becomes a player.**
- The game declares whether its **roster is locked** (same players throughout, e.g. checkers) or **unlocked**
  (players rotate, e.g. soccer), and **decides when seats lock**. Games **report the roster** to the matchmaker.
- Buttons per viewer: rostered player who left → **Resume**; free seat → **Join**; no free seat → **(full)**;
  plus **Watch** when allowed.
- A session is **complete** when (a) the game announces it, with a **reason** string ("Brian won", "stalemate",
  "game abandoned"), or (b) **no players** have been connected for **15 minutes** (watchers don't count). During
  the grace period the session is still **active** and listed. Complete is final.
- **Rematch** (multiplayer): a player opens the create dialog; the new session is offered to the other players for
  **60 s**; the first acceptance creates it (no session with fewer than 2 people), the old one closes for good,
  **watchers move along**. More than 2 players: the rematch roster is **locked for 60 s** for the previous players.
  Single-player: **Play again**, immediate. The new session's creator (the game's host) is the old session's creator
  if they had already accepted when it is created, else the proposer (a creator who never connects gets the session
  closed by the SDK's 60 s creator timeout). The old host is read only from the server's closed-session record. An
  old host who accepts after the session exists gets a seat but does not become its creator.

**Singleton games (open worlds)**
- One world per game, one global server. No creating. **Never ends**, no 15-minute rule. Full → **"server is full"**.
- The server declares its player capacity and watcher limit at registration (no "Allow watchers" checkbox).

**Landing page**
- Lists playable games with **active sessions** (not complete; grace period included) and **active users**
  (players with recent activity on their session WebSocket; watchers don't count).

**Out of scope now:** chat, LFG (existing code stays but isn't part of this), automatic matchmaking, unique names,
history/leaderboards, multiple worlds per singleton game.

## 2. Technical decisions

| # | Decision |
|---|---|
| D1 (Q3) | **Settings format: a small custom field list**, not JSON Schema. Types: `choice`, `boolean`, `number`. Easy to render and validate; extend when a game needs more. *(design choice)* |
| D2 (Q8) | **New API `/api/v2/` uses "game" and "session".** Only our own games call it, so v1 is removed once checkers moves over. The `App` table stays as the credential store (renaming the table isn't worth a migration now). *(design choice)* |
| D3 | **The game server is the source of truth for live sessions.** Every heartbeat carries a full snapshot of its sessions; the matchmaker's in-memory registry is rebuilt from it. A matchmaker restart loses nothing that matters: servers get `404` on their next heartbeat, re-register, and their next snapshot restores every session. *(design choice)* |
| D4 | **The matchmaker calls the game server to create a session** (owner, 2026-11-28). The game creates it and answers with what's needed to connect; the matchmaker then hands the user those **connection instructions** (game URL + ticket). Each game server registers an internal **`control_url`** (in-cluster, e.g. `http://game-backend.checkers:8001/internal/`), never exposed through the Ingress. Calls carry a **control token**: a random value the game server generates and sends with each registration (registration itself is authenticated with the app secret); the game accepts control calls only with that token *(design choice; the matchmaker stores app secrets only as hashes, so it can't sign with them)*. Closing sessions (15-min rule) still rides on heartbeat responses *(design choice)*. |
| D5 | **Tickets carry everything the game needs** (identity, session, role, settings) and are **validated when the WebSocket connects**. The browser never sends its own user id (fixes G10). *(design choice)* |
| D6 | **Aliases need no database.** The cookie is signed by the matchmaker and holds `{identity_id, name, kind}`; Discord sign-ins produce the same cookie, with `identity_id` = the `User` row's id. *(design choice)* |
| D7 | **Game credentials are provisioned by deployment.** `infra/k8s/apply.sh` generates each game's app id/secret into the matchmaker's and that game's Kubernetes Secrets; a management command makes sure the matching `App` row exists. No UI for apps. *(design choice)* |
| D8 | **Single matchmaker replica** (state in memory, as today). *(design choice)* |

## 3. Data

### In memory (matchmaker)

```
GameServer  game_id, server_id, name, frontend_url, control_url, mode (creatable|singleton), roster (locked|unlocked),
            players {min, max}, watchers {max}, settings_schema [Field], last_heartbeat
Session     session_id, game_id, state (waiting|in_progress|complete), settings {}, watchers_allowed,
            roster [identity_id], roster_locked, connected_players [identity_id], active_players [identity_id],
            watchers (count), empty_since, created_by, created_at, complete_reason
RematchOffer old_session_id, new_session_id, proposer, old_host (closed session's created_by), settings,
             watchers_allowed, expires_at (60 s), accepted_by
```

- A new session starts in `waiting` as soon as the game server confirms its creation (D4). If its creator never
  connects within 60 s, the game closes it as "game abandoned" (empty before start) *(design choice)*.
- A GameServer whose last heartbeat is older than **3 intervals** (15 s) is removed, with its sessions; the game
  drops off the list *(design choice)*.

### In Postgres (unchanged tables)

- `App`: game credentials only (`app_id`, hashed `app_secret`, `name`). Seeded by deployment (D7).
- `User`: Discord identities (`discord_id`, `discord_username`). Password fields unused.
- `OneTimeToken`: replaced by signed tickets (section 5) once v1 is gone.

### Settings schema (D1)

```json
[
  {"key": "mode",  "label": "Mode",        "type": "choice",  "choices": ["casual", "ranked"], "default": "casual"},
  {"key": "timer", "label": "Turn timer",  "type": "boolean", "default": false},
  {"key": "turns", "label": "Turn limit",  "type": "number",  "min": 10, "max": 200, "default": 50}
]
```
The matchmaker validates submitted settings against it (unknown keys, wrong types, out of range → `400`).

## 4. Game server API (app-authenticated)

Auth: as today, `POST /api/v1/auth/app-token/ {app_id, app_secret}` → JWT; moves to `/api/v2/auth/app-token/`.

| Call | Body → Response |
|---|---|
| `POST /api/v2/server/register` | `{name, frontend_url, control_url, control_token, mode, roster, players: {min, max}, watchers: {max}, settings_schema}` → `{server_id, heartbeat_seconds: 5}`. Singleton: the same game registering again **replaces** its previous server. |
| `POST /api/v2/server/heartbeat` | `{server_id, sessions: [SessionSnapshot]}` → `{close: [{session_id, reason}]}`; `404` = unknown server → re-register. |
| `POST /api/v2/server/sessions/<id>/complete` | `{reason}` → `204`. Final. |
| `POST /api/v2/server/sessions/<id>/rematch` | `{proposer, settings, watchers_allowed}` → `{offer_id, expires_at}` (multiplayer offer; single-player Play again creates at once) |
| `POST /api/v2/server/rematch/<offer_id>/accept` | `{identity_id}` → once ≥ 2 people accepted, the matchmaker **creates the new session through the same control call** and returns `{session_id, tickets: {identity_id: url}, watcher_urls: [...]}` for the game to hand out |
| `POST /api/v2/tickets/validate` | `{ticket}` → `{identity_id, name, kind, session_id, role, settings, watchers_allowed}`; single use; `401` otherwise |

**Game server's control API** (called by the matchmaker, D4):

| Call | Body → Response |
|---|---|
| `POST <control_url>sessions` | `{settings, watchers_allowed, creator: {identity_id, name}}` → `201 {session_id, connect: {path, params}}` (how a client reaches this session, e.g. path `/checkers`), or `409 {reason}` if the game can't create one now (e.g. at its own limit). Creatable games only. |

The matchmaker builds the user's connection instructions from it: `frontend_url + connect.path` with
`ticket` (and `connect.params`) in the query string.

`SessionSnapshot` = `{session_id, state, settings, watchers_allowed, roster, roster_locked, connected_players,
active_players, watchers}`. The game sends it for **every** live session on every heartbeat (D3).

**Who enforces what**
- The matchmaker checks capacity, roster lock, watchers allowed and the watcher limit **when it issues a ticket**.
- The game server checks them again **when the ticket connects** (race for the last seat: second one is refused
  with a "session is full" message).
- The **15-minute grace timer** runs in the matchmaker, from `connected_players` in the snapshots: when
  `connected_players == []` for 15 min, the next heartbeat response tells the game to close the session with reason
  `"game abandoned"` *(design choice: one timer implementation for all games)*. Singleton sessions are exempt.
- Game-specific endings (win, stalemate, "empty before start") are the game's call via `…/complete`.

## 5. Launcher API (browser, identity cookie)

| Call | Notes |
|---|---|
| `POST /api/v2/identity/alias {name}` | Sets the signed identity cookie (HttpOnly, Secure, SameSite=Lax, 1 year). Name: 1–24 chars, trimmed. |
| `GET /api/v2/identity/me` | `{identity_id, name, kind}` or `204` (no identity). |
| Discord sign-in | Existing OAuth flow, now ending in the same cookie. |
| `POST /api/v2/identity/logout` | Clears the cookie. |
| `GET /api/v2/games` | `[{game_id, name, mode, players, watchers: {max}, active_sessions, active_users}]`, live games only. |
| `GET /api/v2/games/<id>` | Game + sessions (creatable) or the world (singleton), each with `players: n/max`, `watchers: n/max`, `state`, `settings`, and **`actions` for this viewer**: subset of `resume`, `join`, `watch` (and `full`). |
| `POST /api/v2/games/<id>/sessions {settings, watchers_allowed}` | Creatable only (singleton → `409`). Identity required. Validates the settings, **calls the game server to create the session** (D4), then returns the **connection instructions**: `{session_id, url}` where `url` carries the creator's player ticket. Game unreachable → `503`, game refuses → its `409` reason. |
| `POST /api/v2/sessions/<id>/tickets {role}` | `player` (identity required; join or resume) or `watcher` (identity optional; anonymous watchers get a throwaway id). Re-checks all rules. Returns `{url}` = `frontend_url?ticket=…`. |
| `WS /ws/launcher/` | Pushes list changes (games, counts, session states) so pages update live. Replaces `/ws/matchmaker/`. |

**Ticket** *(design choice)*: signed JWT, 60 s lifetime, single use:
`{jti, identity_id, name, kind, game_id, session_id, role, settings, watchers_allowed, exp}`.

## 6. Game frontend contract

1. The launcher sends the browser to `frontend_url?ticket=…`.
2. The game page opens its WebSocket with the ticket (`/ws/<game>/?ticket=…`); the game server validates it
   (section 4) and seats the identity in the session (already created by the control call) as player or watcher. No separate login call, no `identify` message.
3. Watchers get read-only state; the game decides what they see.
4. On completion the game shows the reason and, for creatable games, **Rematch** (multiplayer) or **Play again**
   (single-player); the rematch dialog renders the game's own settings schema.
5. "Back to games" links to `https://matchmaker.loki-console.com/games/<game_id>`.

## 7. Game-server SDK *(design choice)*

A small Python package in the repo (`sdk/python/nexin_game/`), copied into each game image:
registration + heartbeat loop with re-register on `404`; ticket validation; a session registry the game updates
(`seat`, `leave`, `lock_roster`, `start`, `complete(reason)`); rematch calls. Checkers and Tower Defense both use
it, so the rules above are implemented once on the game side.

## 8. Network privacy: players never learn home addresses

**Already true (infrastructure, CLAUDE.md):** players only ever reach `*.loki-console.com`, which resolves to
CloudFront. CloudFront talks to the AWS proxy (`origin.loki-console.com`, an AWS IPv6 address, which only accepts
CloudFront's address ranges); the proxy reaches the Pis over WireGuard, dialled **out** from home. No DNS record holds a
home address, the home router forwards no ports, and HAProxy strips `Server`, `X-Powered-By` and `Via`.

**Rules for the software (v2):**

1. **Players only get public URLs.** Everything the launcher API returns about a game is its `frontend_url`
   (must be `https://<name>.loki-console.com/…`; the matchmaker refuses any other value at registration). Never
   `control_url`, pod or node IPs, ports, server ids from the network, or `X-Forwarded-For` values.
2. **`control_url` is internal only:** an in-cluster Service name, never in any API response, log line shown to
   users, or error message.
3. **All game traffic goes through CloudFront** (HTTPS + WSS on the game's public host). **No peer-to-peer**
   (WebRTC, direct sockets): that would hand players each other's and the servers' real addresses.
4. **Game servers never fetch player-supplied URLs** (avatars, links, …): an outbound request from home would reveal
   the home IP to whoever runs that URL. Only fixed, known destinations (the matchmaker, Discord's API).
5. **Errors stay generic:** `DEBUG=false` everywhere (already), so no stack traces with internal hostnames.
6. **The matchmaker doesn't record or show client IPs** (v1's `ip_address` + `_get_client_ip` go away, G7).

**Tests (part of build steps 1 and 7):** a launcher-API test walks every response (games, game detail, session
create, tickets) and fails if it finds an IP address, a port, a `.svc` / `.cluster.local` name or a `control_url`;
registration tests reject non-`loki-console.com` `frontend_url`s; `infra/k8s` tests check that no Ingress routes
`/internal/`.

**Today (v1, live):** the server list shows every signed-in user each game server's **internal pod IP and port**
(e.g. `10.42.3.10:8001`). Not your home's public IP, but internal detail that shouldn't leak. It also still lists a
stale second Checkers server from before a restart (G5). **Owner (2026-11-28): fix as part of this build, not
urgent**, so no interim patch; v2 never exposes it and step 7 removes v1.

## 9. Per-game settings (first two games)

| | Checkers | Tower Defense |
|---|---|---|
| Mode | creatable | creatable |
| Players | min 2, max 2 | min 1, max 1 |
| Watchers max | 10 *(design choice)* | 10 *(design choice)* |
| Roster | locked, immediately | locked (single seat) |
| Starts | when the 2nd player joins | immediately |
| Settings schema | none for now | none for now |
| Ends | win → "<name> won"; side to move has no legal move → "stalemate"; empty before start → "game abandoned" (immediately); after start: matchmaker's 15-min rule | game over → reason from the game (e.g. "Brian reached wave 12"); 15-min rule |
| End button | Rematch | Play again |
