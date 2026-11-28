# Matchmaker: vision and plan

> Status: **planning, documentation only. All owner questions answered 2026-11-28.** This doc is the record of the
> owner's answers; the consolidated design is [matchmaker-spec.md](matchmaker-spec.md), the order of work [build-plan.md](build-plan.md).
> Last updated 2026-11-28.

## 1. Purpose (owner's words, 2026-11-28)

The matchmaker solves **"how do users find my game?"**

- Many different games are hosted (today: Checkers; Tower Defense exists but isn't connected).
- The matchmaker knows:
  1. **which games are available,**
  2. **which sessions are in progress,**
  3. **what parameters a session needs in order to start.**
- Sessions can be **single-player or multiplayer**.
- **Game servers register themselves** with the matchmaker and **announce the settings they need to start** a session.

### Launcher flow (owner, 2026-11-28)

1. **Landing page:** the first thing a user sees is the **list of available games**, each with **how many sessions are
   active** and **how many users are active**.
2. **Game page:** after picking a game, the user can **create a session** or **join a session**.
3. **Join rule:** joining is possible **only while the session is below its capacity**. A full session can't be joined.

### Identity: aliases (owner, 2026-11-28)

- A **new visitor** reaching the landing page is **prompted to create an alias**.
- An alias is **ephemeral**: just a name, **no password**, linked to the person's **session cookie**.
- **Without an alias** you can browse and **watch**, but you **can't play** and **can't chat**: the experience is
  **completely passive** until you have an identity.
- With an alias you can create, join and resume sessions (chat: **not now**; a future feature, only rough concepts so far. Aliases are the identity it will use).
- The alias **lives in the cookie** and is **reused every time the user comes back**. **No cookie → the user is asked
  to set an alias** again. **Changing an alias is not supported** for now (owner: it would go stale too easily).
- *Draft:* the cookie holds a server-issued random identity id plus the name, so rosters, Resume and tickets key
  on the id, not the name (two people can't hijack each other by picking the same name).
- **Two ways to get an identity:** **sign in with Discord**, or **just create an alias**. **No passwords at all**
  (owner: "i don't really want to deal with passwords"). Username/password signup and login go away.
- *Consequence:* the Checkers game is owned today by the password account `nexin-admin`; game ownership needs a
  new home (Discord account or a non-user credential; see Q1).

### Game credentials (owner, 2026-11-28)

- A game's **app id and secret are shared only between the matchmaker and the game server.** **No user ever sees
  them**: no "create app" or "show secret" in the launcher.
- A game server comes online and announces itself in one of the two modes:
  - **singleton:** "there's just one game and it's already going; just join to play";
  - **creatable:** "if you want to play, tell me to make a session, then join it".
- *Draft:* credentials are provisioned by the deployment (e.g. `infra/k8s/apply.sh` generates them into the
  matchmaker's and the game's Kubernetes Secrets), so games are added by deploying them, not through the UI. The
  launcher's Create App / regenerate-secret pages and `nexin-admin` ownership go away.

### Session modes (owner, 2026-11-28)

When a game registers it declares one of two modes:

| Mode | Meaning |
|---|---|
| **creatable** | Users create sessions (choosing the declared settings). Others join them while below capacity. |
| **singleton** | The game server **starts its session on its own, right away**. **Creating is disabled**; users can only join it (below capacity). It's like an **open world**: exactly **one instance of the game**, never several sessions. |

### Session completion (owner, 2026-11-28)

A session is **complete** when either happens first:

1. **No players are currently logged into the session** (the last player left or disconnected) **for 15 minutes**
   (grace period; a returning player cancels it). **Watchers don't count**: a session with only watchers left is
   in its grace period too. Or
2. **The game announces the session complete**: e.g. checkers when a player wins, or a stalemate where no moves are
   possible.

A complete session no longer counts as active and can't be joined.

**Completion reason (owner, 2026-11-28):** when a session ends itself it gives a **reason**: for now a plain text
string, e.g. `"Brian won"`, `"game abandoned"`, `"stalemate"`. (*Draft:* shown to its players and watchers; like
the game list, the matchmaker keeps no long-term history of closed sessions.)

**One world per singleton game (owner, 2026-11-28):** a singleton game has exactly **one world**, run by **one global
server**. If more worlds are needed, each is registered as its **own game**. Later there may be a fixed number of
eternal instances per game; for now it's one. (*Draft:* the matchmaker accepts only one live server per singleton
game; a new registration from the same game replaces the old one, which covers a server restart.)

**Rematch (owner, 2026-11-28):** a finished creatable session can offer a rematch. A rematch **creates a new
session with the same players**; the previous session is **permanently closed**; its **watchers move to the new
session automatically**. Flow (owner, 2026-11-28):

1. Any player of the finished session presses **Rematch** → the usual **create-session dialog** opens
   (settings / game modes, Allow watchers).
2. On submit, the new session with those settings is **offered to the other players** of the previous session.
3. As soon as **one other player accepts**, the new session is **created** and the **watchers move over**.
4. **2-player games** (e.g. checkers): it **starts immediately**, as normal.
5. **Games needing more than 2 players:** the rematch session is **roster-locked for 60 seconds** so the previous
   players can decide; after that its free seats follow the game's normal rules (*interpretation*).
6. The offer lasts **60 seconds**; if nobody accepts it is **declined**. **No rematch session exists until at least
   2 people are in it.** (*Interpretation:* meanwhile watchers stay on the old session's end screen.)
7. **Single-player games:** instead of Rematch the button is **Play again**, needs only the one player, and creates
   the new session right away.

**Singleton exception (owner, 2026-11-28):** singleton sessions (open worlds) are **persistent** and don't tend to
complete. The "no players for 15 minutes" rule does **not** apply to them; an empty world keeps running.
**Open worlds never end.** When a world is at capacity the launcher just says **"server is full"**. (Later: spin up
another world when one fills up; not now.)

### Roster (owner, 2026-11-28)

At registration a game declares whether its **roster is locked**:

| Roster | Meaning | Example |
|---|---|---|
| **locked** | The players of a session are always the same people. Someone who leaves can come back; nobody new takes their seat. | Checkers: the same two people play the whole game. |
| **unlocked** | Players can rotate: a freed seat can be taken by someone new. | Soccer: two teams rotate who is on the field. |

**The game decides when a seat or roster locks** (owner, 2026-11-28); the matchmaker only follows what the game
reports. Checkers: the roster **locks immediately** (each seat belongs to whoever took it), the game **starts as soon
as the second player joins**. If the session becomes **empty before the game has started**, checkers **ends it
immediately** (no grace period). **After the game has started**, the normal 15-minute grace period applies.

**Games report the roster** (owner, 2026-11-28): each game tells the matchmaker which players are on a session's
roster (not only how many are connected). The launcher uses it per viewer:

| Viewer | Button |
|---|---|
| A rostered player who left (e.g. during the grace period) | **Resume** |
| Anyone else, session has a free seat (per the game's lock rules) | **Join** |
| Anyone else, no free seat | **(full)** |

A session in its grace period **counts as active** and stays listed.

### Watchers (owner, 2026-11-28)

- Games should **in general support watchers**: people who purely observe a session.
- **Each game decides** how many watchers a session allows at once and how watching works (what they see, delays,
  etc.). A game may allow none.
- The **launcher distinguishes "Join" (play) from "Watch" (observe)** as separate actions.
- There is **no built-in way for a watcher to become a player.** Becoming a player means joining as a player.
- **When creating a session, the creator chooses whether watchers are allowed**: a checkbox, **checked by default**.
  The creator **can't** set how many; the number always comes from the game.

### Scope (owner, 2026-11-28)

**Get something working first.** Prefer the simplest version that meets the rules above; defer polish (unique
names, renaming, chat, a real user database) until later.

## 2. Concepts

| Concept | Meaning | Today's name in the code |
|---|---|---|
| **Game** | A title players can pick: Checkers, Tower Defense. Has an owner and credentials its servers use. | `App` (DB model, `app_id` + hashed `app_secret`) |
| **Game server** | A running backend of one game that hosts sessions. Registers itself at startup. | in-memory entry in `api/server_store.py` (created via `POST /api/v1/app/server/`) |
| **Session** | One instance of play on a game server: a checkers match, a tower defense run. Has players and a state (waiting, in progress, finished). | "room": `api/room_store.py` (created by the launcher) plus the room status each game server reports (`POST /api/v1/app/status/`) |
| **Session mode** | Declared at registration: `creatable` (users create sessions) or `singleton` (the server runs one session it started itself; no creating). | none (closest: `room_config.max_rooms` present or not) |
| **Session settings** | What a game server needs to start a session: number of players, mode, map, difficulty, … Declared by the server, filled in by the player who creates the session. | partly: free-form `game_modes` dict and `room_config` (`max_rooms`, `capacity_per_room`) on the server |
| **Alias** | Ephemeral identity: a name with no password, tied to the browser's session cookie. Needed to play or chat; not needed to watch. | none (today every user is a `User` with username + password, or Discord) |
| **Player** | A matchmaker account in a session's player seat. Gets a one-time ticket to enter a game. | `User`; ticket = `OneTimeToken` |
| **Watcher** | A matchmaker account observing a session without playing. Limit set by the game (may be 0). | none (checkers: any connection after the first two, unlimited, unlabelled) |
| **Roster lock** | Declared at registration: `locked` (players never change) or `unlocked` (players can rotate). | none (checkers: seats go to whoever connects first) |
| **Role** | `player` or `watcher`, fixed when the ticket is issued and carried in it. Never changes inside a session. | none |

*Draft:* rename in the UI/docs to Game / Game server / Session; keep or migrate code names (`App`, room) as a later
decision (see open questions).

## 3. How it works today

```
game-backend start ──register (app_id/secret)──▶ matchmaker: in-memory server list
launcher (browser) ──list apps → servers → rooms──▶ matchmaker
player clicks "Create room" ──▶ matchmaker creates room (in memory), returns room_id
launcher ──one-time ticket──▶ browser goes to game_frontend_url?ticket=…&server_id=…&room_id=…
game-frontend ──ticket──▶ game-backend /api/v1/login/ ──validate──▶ matchmaker
game-backend ──every 5 s: room status, online users──▶ matchmaker
```

- **Games (`App`)** are in Postgres. Anyone signed in can create one; only the creator can edit it. `supported_modes`
  holds hosting modes: `official_host`, `community_host`, `self_hosted` (stored, not enforced anywhere yet).
- **Game servers** live only in matchmaker memory. A matchmaker restart forgets them; the game server registers once
  at startup, so it stays invisible until it restarts too. A `Server` DB model exists but the list doesn't use it.
- **Sessions (rooms)** also live only in memory, in two places that can disagree: rooms the launcher created
  (`room_store`) and rooms the game server reports (`app/status`, which drops rooms with no players).
  Limits come from the server's `room_config` (`max_rooms`, `capacity_per_room`).
- **Settings:** `game_modes` is a free-form dict shown as-is. There is no way for a server to say "to start a
  session I need X, Y, Z" and no form for a player to fill them in.
- **Joining:** the launcher passes `room_id` when you create or join a room; the plain "play" link (servers without
  `room_config.max_rooms`) has none, and the game uses its `default` room.
- **Checkers** (`game-backend`) implements all of this by hand in `games/matchmaker_client.py` and
  `register_with_matchmaker`. Game state is in process memory (single replica).
- **Tower Defense** (`tower-defense-backend`/`-frontend`) is **not connected**: it doesn't register, doesn't accept
  tickets, uses query parameter `room` (not `room_id`), and isn't deployed to the cluster.
- **LFG** (looking-for-group, also via a Discord `/lfg` command) exists in the matchmaker as a separate feature.

## 4. Launcher UX (*Draft* screens for the owner's flow)

**Landing page** (`/`):

```
Nexin                                                      [Sign in]
──────────────────────────────────────────────────────────────────
Checkers            2 players        3 sessions active · 5 users active   [Play]
Tower Defense       1 player         1 session active  · 1 user active    [Play]
```
- **Only games that can be played right now.** If a game's server is down, the game **falls off the list**
  (owner, 2026-11-28). The list has **no long-term memory** of games that used to be there: a game exists in the
  matchmaker while its server is registered and heartbeating, and disappears when it stops.
- Counts are totals across that game's servers.
- **Active users** (owner, 2026-11-28) are determined by **WebSocket activity**. A user is **active in a game** when
  their WebSocket for one of that game's sessions has recent activity. (Games report this activity to the
  matchmaker; the idle window, e.g. 60 s, is to be decided.)

**Game page** (`/games/<game>`):

```
Checkers · 2 players                                   [Create session]
──────────────────────────────────────────────────────────────────
Session        Settings          Players   Watchers   Status
a1b2…          casual            1/2       0/10       waiting       [Join] [Watch]
c3d4…          ranked            2/2       4/10       in progress   (full) [Watch]
e5f6…          ranked            2/2       10/10      in progress   (full) (watchers full)
```
- **Join** while `players < player capacity`; **Watch** while `watchers < watcher capacity` (games with watcher
  capacity 0 show no Watch button). Both are re-checked when the ticket is issued and by the game server.
- **Singleton games** (open world): no "Create session" button and no session list; the game page shows the one
  world with its player/watcher counts and **Join** / **Watch** while below capacity.
- **Create session** (creatable games only): the form always ends with **[x] Allow watchers** (checked by default;
  shown only if the game allows watchers at all). Unchecked: the session gets no Watch button and watcher tickets
  are refused. Above it, the settings form the game declared; submitting creates the session, the creator joins
  it and is sent to the game.
- **Join:** button only when `players < capacity` (and the session accepts joins in its state). The matchmaker
  **re-checks capacity when it issues the join**, and the game server **rejects** a player over capacity, so two
  people racing for the last seat can't both get in.
- Single-player creatable games (`players.max == 1`): "Create session" is effectively "Play"; there's nothing to join.

## 5. Gaps against the purpose

| # | Purpose | Gap today |
|---|---|---|
| G1 | Know which games are available | Games are listed, but a game with no live server looks the same as a playable one. Server list is lost on matchmaker restart. |
| G2 | Know which sessions are in progress | Sessions are in memory, have no explicit state (waiting / in progress / finished), and come from two sources that can disagree. |
| G3 | Know what a session needs to start | No declared settings; `game_modes` is free-form text, not a form. |
| G4 | Single-player and multiplayer | Only "capacity per room" exists. No min players, no "start when full", no instant single-player start. |
| G5 | Servers register themselves | Registration happens once; nothing re-registers or expires dead servers (no heartbeat or TTL). |
| G6 | Many games | Every game re-implements the matchmaker client (checkers has its own); Tower Defense has none. |
| G7 | Safety | Server list exposes `ip_address` to all users; `_get_client_ip` trusts the first X-Forwarded-For entry. |
| G8 | Landing page with games, active sessions, active users | `/` is a generic home page; games are under `/apps` with servers and rooms nested. No per-game totals. "Online users" exists only per server (activity in the last 15 s). |
| G9 | Join only below capacity | **Not enforced anywhere.** The launcher shows `2/2` but still offers "Join room"; the matchmaker issues join tickets regardless; checkers' room registry keeps adding players past capacity. |
| G10 | Trust | After the ticket login, checkers takes the player's `user_id` from a WebSocket `identify` message sent by the browser, so a client can claim any user id. The WebSocket should be bound to the validated ticket instead. |
| G11 | Sessions end | **Nothing ever completes a session.** Matchmaker rooms are never removed; checkers keeps empty rooms ("so matchmaker sees 0/2"); the matchmaker hides rooms that report no players but forgets nothing. A won checkers game stays in its room, and a `reset` message restarts it there. |
| G12 | Checkers end detection | `check_winner` declares a loss for a side with no legal moves **regardless of whose turn it is**, so it can end a game early (standard rule: you lose only when you can't move on your turn). No draw detection (e.g. repeated positions or no captures in N moves). **Target (owner):** no legal moves for the side to move = stalemate, not a loss; no other draw rules for now. |
| G13 | Watchers | Checkers has **implicit, unlimited, unlabelled** watchers: seats go to the first two WebSocket connections, later ones can only look. A watcher that sends `identify` is counted as a player in the status sent to the matchmaker, and whoever connects next after a player leaves gets that seat (a watcher-to-player path the design forbids). No watcher limit, no role in the ticket, no Watch button. |

## 6. Direction (early draft; **superseded by [matchmaker-spec.md](matchmaker-spec.md)**)

1. **A registration contract** that every game server speaks, versioned and documented here:
   - register: game credentials, server name, `game_frontend_url`, **`session_mode`** (`creatable` | `singleton`),
     capacity limits (**players** and **watchers** per session; watchers 0 = no watching), and (creatable) a **settings schema** or (singleton) the **settings it started with**;
   - singleton: the server reports its own session right after registering; the matchmaker refuses create requests
     for that game server (API-level, not only a hidden button);
   - heartbeat every N seconds with its sessions; the matchmaker marks a server offline after missed heartbeats
     and the server re-registers if the matchmaker doesn't know it (fixes the restart problem).
2. **Settings schema:** a small, declarative list of fields the launcher can render as a form, e.g.
   ```json
   {
     "players": {"min": 1, "max": 2},
     "settings": [
       {"key": "mode", "label": "Mode", "type": "choice", "choices": ["casual", "ranked"], "default": "casual"},
       {"key": "difficulty", "label": "Difficulty", "type": "choice", "choices": ["easy", "normal", "hard"], "default": "normal", "when": {"players": 1}},
       {"key": "map", "label": "Map", "type": "choice", "choices": ["meadow"], "default": "meadow"}
     ]
   }
   ```
   (A subset of JSON Schema is the alternative; open question Q3.)
3. **Sessions as first-class records** with a lifecycle, created by the matchmaker (creatable) or announced by the
   server (singleton), then updated by the game server. One source of truth:
   ```
   open ──(players join/leave; joinable while players < capacity)──▶ complete
     │                                                                  ▲
     ├── players == 0 for 15 min (watchers ignored; a player back = cancel) ┤
     └── game reports "complete" (+ optional result: winner / draw) ────┘
   ```
   - "Logged into the session" = has a live connection to the game server for that session, bound to a validated
     ticket (see G10). The game server reports joins and leaves; the matchmaker counts them. Watchers never count.
   - **Grace period:** when the player count reaches 0 the matchmaker records `empty_since`; at
     `empty_since + 15 min` the session becomes complete. Any player reconnecting before then clears it.
     The game's own "complete" announcement takes effect immediately (no grace).
   - Each session stores `watchers_allowed` (creator's checkbox; default true) next to the game's watcher limit.
     Watch tickets need `watchers_allowed` and `watchers < limit`.
   - **Tickets carry the role** (`player` | `watcher`) and the session id. The game server must give a watcher
     read-only access and must never seat a watcher as a player; a seat that frees up goes only to a new
     **player** ticket.
   - The game reports completion with `POST …/sessions/<id>/complete {result}`, or the matchmaker marks it
     complete when the player count drops to 0.
   - Complete is final: the session leaves the lists, its seats close, and tickets for it are refused.
4. **Single-player** = `players.max == 1`: create and start immediately, no lobby.
   **Multiplayer** = lobby until `players.min` joined (or the creator starts), listed so others can join.
5. **A shared game-server SDK** (Python first, since both games are Django/Channels): register, heartbeat, ticket
   login, session updates. Checkers moves onto it; Tower Defense gets connected with it.
6. **Durable state where it matters:** games and (maybe) session history in Postgres; live server/session state can
   stay in memory if servers re-announce themselves after a restart.

## 7. Open questions for the owner

| # | Question |
|---|---|
| Q1 | ~~Who registers games?~~ **Answered:** no user. App id/secret are machine-to-machine between matchmaker and game server, never shown to users; the server announces singleton or creatable when it comes online. (`supported_modes` hosting modes become obsolete.) |
| Q2 | ~~Join in-progress sessions?~~ *Answered by the roster rules:* anyone can watch (if allowed); joining as a player follows the game's roster lock and capacity. |
| Q3 | Settings format: a small custom field list or a JSON Schema subset? *Technical; Claude proposes in the API spec.* |
| Q4 | ~~Fixed preset sessions?~~ **Answered:** yes, via `singleton` mode (server starts its own session; creating disabled). |
| Q5 | ~~Keep finished sessions?~~ *Interpretation (from Q10/Q19):* no long-term history for now; the reason is shown when the session ends. Confirm if leaderboards are wanted later. |
| Q6 | ~~Quick-match?~~ **Answered:** no automatic matchmaking yet; players browse the list. |
| Q7 | ~~LFG?~~ **Answered:** left out for now; not part of the platform's first games. (The existing LFG code and Discord `/lfg` stay untouched but out of scope.) |
| Q8 | Rename `App`/room to Game/Session in code and API? *Technical; Claude proposes in the API spec (only our own games use the API, so breaking it is cheap).* |
| Q9 | ~~Tower Defense?~~ **Answered:** single-player for now, supports watchers. *Interpretation:* creatable with 1 player seat ("Play" creates and starts it; "Play again" at the end), and connected in the first round as the second game. |
| Q10 | ~~Offline games?~~ **Answered:** they fall off the list; the matchmaker keeps no long-term memory of games, only what's live. |
| Q11 | ~~Landing counts?~~ **Answered:** active session = not complete (grace period included); active user = recent activity on their WebSocket; active in a game = activity on that game's session WebSocket. |
| Q12 | ~~Signed-out visitors?~~ **Answered:** anyone can browse and watch without a name; new visitors are prompted to create an ephemeral alias (cookie, no password) to play or chat. |
| Q13 | ~~Can others watch a full session?~~ **Answered:** watching is a separate action with its own game-defined limit, independent of player seats. |
| Q14 | ~~Session end, seats, rematch?~~ **Answered:** closes on completion; seats follow the roster lock; rematch = new session with the same players, old one closed for good, watchers move along. |
| Q15 | ~~One session or several per singleton?~~ **Answered:** one world per game, one global server. More worlds = more registered games. Maybe a fixed number of eternal instances later; not now. |
| Q16 | ~~Do singletons complete?~~ **Answered:** open worlds never end; a full world shows "server is full". Spinning up extra worlds when full is a later idea. |
| Q17 | ~~Mixed modes in one game?~~ **Answered:** no, for now singleton and creatable are completely different concepts; each game is exactly one mode. |
| Q18 | ~~Grace period: who may join, is it active?~~ **Answered:** 15 minutes; it counts as active; the rostered player who left sees **Resume**, others see Join only if a seat is free, else full. |
| Q19 | ~~Results?~~ **Answered:** a self-terminating session reports a reason as plain text ("Brian won", "game abandoned", "stalemate"). |
| Q20 | ~~Checkers draws?~~ **Answered:** no repetition or move-count rules for now. **Stalemate = the side to move has no legal moves**; the session completes with reason "stalemate" (owner's rule; standard checkers would score that as a loss). |
| Q21 | ~~Do watchers count for completion?~~ **Answered:** no. Watchers stay connected through the grace period and are told when the session completes. |
| Q22 | ~~Do watchers count as active?~~ **Answered (owner):** watchers don't keep a game open; only players do. *Interpretation:* the landing page's "users active" counts **players** only; a watcher count may be shown separately. |
| Q23 | ~~Can a session be made players-only?~~ **Answered:** creatable: the creator unchecks "Allow watchers" (default on); the count is the game's. Singleton: the server declares its watcher limit at registration (0 = no watchers); there is no checkbox. |
| Q24 | ~~When does a roster lock?~~ **Answered:** the game decides and reports it. Checkers locks immediately, starts when the second player joins, and is deleted if the first player leaves. |
| Q25 | ~~Checkers: when does leaving end the session?~~ **Answered:** empty before the game starts → ended immediately; after it starts → 15-minute grace period. (A game can end a session early by announcing it complete.) |
| Q26 | ~~Rematch details?~~ **Answered:** any player opens the create dialog; offer goes to the other players; first acceptance creates it and moves watchers; 2 players start at once; >2 players: 60-second roster lock for previous players. |
| Q27 | ~~Aliases vs. accounts?~~ **Answered:** identity = Discord sign-in or an alias; no passwords. Aliases and Discord names may collide; no linking between them for now. |
| Q28 | ~~Chat?~~ **Answered:** out of scope for now; a future feature. Only rule so far: no identity (alias/Discord) = no chat. |
| Q29 | ~~Alias rules?~~ **Answered:** stored in the cookie, reused on return; missing cookie → asked again; no renaming; **names need not be unique** for now (uniqueness comes with a real user database later). |
| Q30 | ~~Rematch with no acceptance?~~ **Answered:** offer lasts 60 s, then declined; no session until 2+ people; single-player = "Play again" with 1 person. |

## 8. Next steps

1. ~~Owner adds the rest of the picture; open questions get answers.~~ Done 2026-11-28.
2. ~~Write the API spec, session lifecycle, launcher flow and build plan.~~ Done: [matchmaker-spec.md](matchmaker-spec.md),
   [build-plan.md](build-plan.md).
3. Implementation only after the owner says to start.
