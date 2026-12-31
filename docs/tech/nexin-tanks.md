# Architecture: Nexin Tanks

Game rules: [docs/arcade/nexin-tanks.md](../arcade/nexin-tanks.md). They win over this file. Written 2026-12-31 against
`origin/main` 26e8dcf2 and the fleet branch (`claude/recursing-nash-d2ae7c`, `docs/game-servers.md`). Nothing is built yet.
Reviewed by the cto agent 2026-12-31: 12 findings, all worked in below.

## Decisions

| # | Decision | Why |
|---|---|---|
| A1 | **One server per game**, on the autoscaled fleet being built for Checkers | The owner's choice for all games (2026-12-31). A busy or crashed game can't touch another |
| A2 | **Updates never end a game.** The old server keeps its game until the last person leaves; new games start on new code. Limit: 30 days per game until step 6 | "the game should never terminate while 1 human remains alive on the map" |
| A3 | **A crash or power loss ends that one game until step 6**, which adds saving and resuming. Scores survive from the start | Resuming on another server is real work, and with A2 it is no longer needed for updates |
| A4 | **Same image as the arcade, its own Deployment and namespace** (`tanks`) | Reuses the room, sockets, tests and tools, without waiting for the arcade itself to move to the fleet |
| A5 | **Python, one process, one loop per game** | Measured: the largest map used 8% of a Pi core in a prototype |
| A6 | **Scores live in the launcher's database**, sent through its server API | Accounts are there. Game servers that come and go get no database password and run no migrations |
| A7 | **2D canvas**, Skimmer's approach | Overhead view, sprites, known to be fast enough |
| A8 | **Fixed maps, one per size**, made by a script and committed with their route data | Balanced and tested once, nothing to compute when a game starts |
| A9 | **No new AWS cost, no new library** | Runs on the Pis; the only traffic added is the games' own |

## How the parts connect

```
browser ── CloudFront ── AWS proxy ── Traefik ─┬─ arcade-frontend        page, art, maps
                                               └─ /p/<pod>/ws ─ game-router ─ tanks pod (one game)
                                                                                 │ register, heartbeat, tickets, scores
launcher ─────────────────────────────────────────── matchmaker-backend ─────────┴─ Postgres
```

1. Someone creates a game in the launcher and picks 4, 6 or 8 cities. The matchmaker places it on a spare tanks server.
2. The link carries `?p=<pod address>`; the browser opens `/p/<address>/ws/arcade/nexin-tanks/` and lands on that pod.
3. The pod checks the one-time ticket with the matchmaker, and shows the main menu: start a city or ask to join one.
4. When the last person leaves, the pod sends the final scores, tells the matchmaker the game is over, and is removed.

## Server

**Deployment** (`infra/k8s/tanks/`, copied from `infra/k8s/checkers`):
- `ARCADE_GAMES=nexin-tanks`: this pod registers only that game. The arcade's own pods leave it out. Both lists come from one
  place, and a test checks that every game in the catalog is served by exactly one Deployment.
- `NEXIN_CAPACITY=1`, one spare, at most 6 servers. Request 500m CPU / 192 Mi, limit 384 Mi; measured again in step 2.
- A quota on the namespace: 8 game servers in all, old ones finishing their games included. `test_k8s.sh` checks that they fit on
  2 Pis with everything else. When it is full, new games wait with "servers are busy". Running games are never ended for room.
- `NEXIN_RELEASE` stays unset: that is the arcade's own way of updating, which this replaces.
- `terminationGracePeriodSeconds`: 30 days instead of the fleet's week, because this game has no end.
- Every arcade-backend release pins both Deployments. `deploy.sh` waits for a ready new spare, never
  for old games. If the quota is full it warns and goes on, so a long tanks game can't fail an arcade deploy.

**Changes to shared code**, each with tests for the other games:

| Where | Change |
|---|---|
| SDK and matchmaker: seat hold | `seat_hold_seconds` (0 = today). With an unlocked roster a seat is free the instant its player drops, on both sides, so on a full game a stranger could get it within the owner's 60 s. The SDK holds it and reports held people in its heartbeat; the matchmaker counts them in `seats_taken` and lets them back in. Leaving and being kicked release it at once |
| SDK and matchmaker: seat count | `seat_cap` on both sides follows the lobby layout for the chosen settings, so 4 cities take 16 people. `MAX_SEATS` is 24 on both sides: raised to 32 only when 8 cities go live, because a larger layout makes the whole registration fail |
| Heartbeat and matchmaker: restart | A session's connect path (with `?p=`) and who has played go into the heartbeat and are restored from it. Today a matchmaker restart loses both: links would reach the wrong server and coming back would be refused. Every fleet game needs this |
| Matchmaker `_joinable_session` | Drop-in games stay under "Join a game" while their server is draining. Otherwise every update would hide the running games |
| `room.py`: ending | The game ends when no person is connected **and no seat is held**. So it ends at once after a leave, unless someone else dropped less than 60 s ago. Others keep their 90 s |
| `room.py`: leave and kick | `leave` message (on purpose) and `game.kick` (away 10 minutes); both release the seat |
| `room.py`: loading | People who arrive after the start are never held behind the loading screen, nor hold others there |
| `nexin.py` | `ARCADE_GAMES`; the fleet settings, which replace the arcade's own `draining`; the status file must say what `is_draining()` says, or a stopped server never goes away; `/internal/load`; watchers allowed per game |
| Page: `util.ts`, `rejoin.ts`, `main.ts` | The `?p=` route; Nexin Tanks in the rejoin list; the `leave` message, today only for Nexin Nebula |

**Game code** (`arcade/games/`), plain Python without I/O:

| Module | Holds |
|---|---|
| `tanks_data.py` | Every number, including houses per building and the map sizes |
| `tanks.py` | The `Game` class: players, main menu, seats, away timer, step order |
| `tanks_drive.py` | Driving, collisions, bullets, turret aim |
| `tanks_city.py` | Buildings, coins, research, housing, items, the one orb, who is mayor |
| `tanks_view.py` | What each player is sent |
| `tanks_bots.py`, `tanks_nav.py`, `tanks_plans.py` | Bot decisions; routes; city plans |
| `tanks_map.py` | Loads the map and its route data |

- **Players, tanks and cities are separate records** that refer to each other by id. A player in the cell has no tank; a tank
  has a list of seats. That is what the later gunner needs.
- **State is plain data** (numbers, strings, lists, dicts), with one version number. A test turns a running game into JSON and
  back, and both copies must play on identically. This keeps step 6 small.
- **Step order**, 30 times a second: inputs, tanks, turrets, bullets, bombs and mines, deaths, city rules, mayor check, bots.
  Deaths in one step are handled together, then the mayor is settled once, so two deaths at once can't leave a dead mayor.
- **Housing** is recomputed only when a building appears or disappears, never every step.
- **Turrets** look for a target 5 times a second, spread over the steps, among tanks in the map squares around them. They fire
  every 0.5 s with an exact lead. Bullets check their whole path, so they can't skip a tank.

## Bots

- A bot is a player of its own and sends the same commands a person does, through the same checks.
- It decides 5 times a second, spread over the steps, from what is on its own screen plus what it remembers seeing.
- **Long routes** come from the map file: for each city site, the way there from everywhere, on a 4-tile grid. No search.
- **Inside a city** buildings change, so bots search there, at most 150 squares per step for all bots together.
- Bot mayors follow drawn city plans: data in `tanks_plans.py`, one numbered place per building. Choosing the next one is a
  walk down that list, so it costs next to nothing. In a city people have built in, the bot instead scores a few dozen free
  places by formula (damage along each way in, housing, corridors left open). That runs only when it can afford something, in
  slices of the same route-search budget. The rules every plan must satisfy are a test, by formula, without playing
  matches. While a person is on the team, a bot mayor only holds the post.

## What goes over the wire

- JSON at 15 updates a second, as in every arcade game. Sending happens per player, after the step.
- **Only what is on that player's screen**, decided on the server: tanks, shots, effects and sounds. Rivals' exact health, coins,
  items and city details are never sent. **Hidden mines, DFGs and sleeper turrets that aren't firing are left out
  entirely**, and so are their sounds and effects. Hitting something hidden shows only the shot ending. Shared code sends every effect to everyone unless a game says otherwise, so this game filters each one by place. Orb-able cities are sent as a direction only, not a position.
- **No watching from the launcher** (watchers 0): a second tab could scout for a player. Someone waiting in the main menu
  sees which cities have a free seat and nothing of the map while the game is on.
- **Buildings, turrets and walls** are sent when they come on screen or change, not every update. The server remembers per
  player what it sent. The page forgets them when they leave the screen.
- **From the browser:** held keys with a running number, and single actions (fire, use, grab, build, answer, name successor,
  fire someone, leave). Shared limit: 30 messages a second, 4 KB each.
- **Away check:** the page reports key, click or mouse activity at most every 20 s. A held key reports once. Faking it only
  keeps your own seat, so it isn't policed.
- **Your own tank** moves at once in the browser and is corrected by the server. The driving code exists twice, in Python and
  TypeScript; a shared file of recorded drives must give the same result in both, as Skimmer does.

## Page

`arcade-frontend/src/games/`: `tanks.ts` (loop, drawing), `tanksLogic.ts`, `tanksDrive.ts` (prediction), `tanksInput.ts`,
`tanksHud.ts`, `tanksMenu.ts` (main menu), `tanksArt/` (sprites). HUD, command bar, shop, messages and rejoin are the shared ones.

- Terrain is drawn in pieces as you approach, off the main thread, and dropped behind you.
- The map file is downloaded once with the page's assets, not over the game connection.
- Closing the tab counts as a disconnect (60 s to return); the Leave button counts as leaving.

## Scores

- New table in the launcher's database, **one row per game session and account**: score, orbs, buildings, kills, deaths,
  seconds played. A player's total is the sum of their rows.
- `POST /api/v2/server/scores`, only for a game's own server and its own session. It carries each account's **total for this
  session so far**, not an increase, so a repeated or late message can't count twice. The row keeps the
  highest of each number. The game keeps a person's session totals after they leave, so coming back continues them.
- Sent every 30 s if something changed and when someone leaves. If the launcher is down, the next one catches up.
- **At the end the scores go first:** sent and confirmed, retried for up to 2 minutes, and only then is the game reported as
  over. The other way round the server would be removed before they arrive.
- `GET` of a player's total and the top 10, read by the game server when someone opens the main menu.
- Someone who signs in during a visit keeps that visit's score: the launcher ties the guest to the account at sign-in and the
  game sends the session total under the account.
- Guests are never sent. Sending runs in a thread, never in the game step.

## Limits

| What | Limit | Prototype on a Pi 5 |
|---|---|---|
| Step, 4 cities | median 3 ms, 95% under 6 ms, max 15 ms | 0.7 / 0.8 / 3.2 ms |
| Step, 8 cities | median 5 ms, 95% under 10 ms, max 20 ms | 1.1 / 1.4 / 3.9 ms |
| Sending, everyone on one spot | 95% under 8 ms (4 cities), 15 ms (8) | 1.1 / 3.9 ms |
| One update | median 2 KB, 95% under 4 KB, max 8 KB | 0.4 / 1.2 KB |
| Server memory | 200 MB, flat over 24 hours | not measured |
| Page at 4x slowdown | 30 fps, HUD 2 ms | not measured |

The prototype (2026-12-31) had driving, collisions, turrets with exact lead, bullets, simple bots, a route search and updates to
every tank, 12 s per case. It left out cities, items, housing and real bot decisions, so expect the real game to cost
several times more. Even at five times the prototype, the largest map takes under half a core. So 6 and 8 cities look possible,
and step 6 still measures them before they go live.

Traffic: a person at 2 KB x 15 is about 110 MB an hour. Test and film locally, not on the live site.

## Safety of the game

- The server decides everything: speed, turning, fire rate, coins, place, range, who is mayor. Input is checked for type and range.
- Mayor actions are checked against the mayor at that step, so a late click by a former mayor does nothing.
- Names are drawn as text only. No address, identity or session of another player is ever sent.
- The namespace gets the same network rules as Checkers: in from the router and matchmaker, out to the matchmaker and DNS only.

## Order of work

| Step | Adds | Needs |
|---|---|---|
| 0 | Fleet live for Checkers | The other session |
| 0b | Discord sign-in switched on, unique names, guest to account at sign-in. Without it nobody has an account to keep a score | A Discord app of the owner's; needed for scores in step 3, not for playing |
| 1 | Numbers check, look guide | - |
| 2 | Shared-code changes, tanks Deployment, map, driving, cannon, holding cell, main menu | 0, 1 |
| 3 | Cities, first items, orb, mayor rules, bots, scores. First playable version | 2 |
| 4 | Playtest the first 10 minutes | 3 |
| 5 | Remaining items | 4 |
| 6 | Saving and resuming after a crash, 24-hour run, then 6 and 8 cities | 4 |
| 7 | Better bots | 4 |
| 8 | Finish | 5-7 |

**Saving and resuming (step 6):** every 30 s the server sends its state, compressed, to the launcher's database. If a server
is gone, a spare one loads the last save under the same game id. This also moves a game off a Pi that must restart.
Until then a long game can hold up a Pi's restart, and a crash ends that game.

## Main risks

| Risk | Answer |
|---|---|
| The fleet isn't finished | Step 1 and the game rules don't need it. Nothing goes live before it |
| Discord sign-in looks off on the live site (its network rule and settings are missing) | Step 0b. Until then everyone is a guest: the game works, scores last one visit |
| Endless games on old versions pile up | The 10-minute away kick, the quota, and step 6, which can move them |
| Shared-code changes break another game | Every change is off by default; the other games' tests run with each |
| Python and TypeScript driving drift apart | The shared recorded drives fail the build |
| Real bots cost far more than the prototype's | Their time is measured separately, with a limit per step |

## As built

- **Build 1 runs on the ordinary arcade servers**, not on its own Deployment (step 2 above): the owner wanted something to play early,
  and moving the arcade to one server per game is its own job. An arcade update drains as for every other game.
- Code: `arcade-backend/arcade/games/tanks*.py`, `arcade-frontend/src/games/tanks*.ts`, `src/art/tanks*.ts`. The map comes from
  `arcade.tools.tanks_map_make`; after a change to it or to the driving, run `arcade.tools.tanks_drive_record` as well.
- The page sends its keys for each of 30 steps a second, 15 messages a second; the server uses one step per step and says which it
  used last. So sending more never drives faster, and the page can drive the unused steps again from the server's word.
- Your own shot flies at once and ends where it touches a tank on your screen; the server alone decides hits. Everybody else, and what
  happens to them, is shown 4 steps (0.13 s) late.
- Play it here without the launcher: `node scripts/tanks-play.mjs --out DIR --python PATH` (five pages, pictures and frame times).
- **Build 2.** Server: `tanks_city.py` (buildings, housing, coins, research), `tanks_field.py` (solids, turrets, walls, traps),
  `tanks_teams.py` (mayor, successor, requests), `tanks_data.py` (every number). Page: `tanksCity.ts` (what stands, housing and room worked
  out like the server does), `tanksPanels.ts` (main menu, build, people), `src/art/tanksArt.ts` (one sheet per team made on first sight).
- `Things.around` hands out solids in the server's order (cell walls first, then by number): driving gives the same result in both only then.
- **Play it here:** `scripts/tanks-play.mjs` starts with a complete demo town (`arcade/tools/tanks_demo.py`, never loaded by the live
  game). Without `--raid`: menu, joining, building, cell. With `--raid`: trap, turrets, a city's end, tearing down.
- **Build 3.** `tanks_bots.py` (bots: coming, choosing, looking, jobs, fighting, driving), `tanks_nav.py` (a chart per site, made in slices
  when the first bot wakes; near ways by search, 150 squares a step for all bots), `tanks_mayor.py` (what to build next, where defences
  go), `tanks_plans.py` and `.json` (the drawn cities; formulas for what a raid costs), `arcade.tools.tanks_plan_make` (draws them: 1 to 3
  minutes; `test_tanks_plans.py` holds the seven checks). Eleven bots take about 1 ms of a step on the Mac, 2 to 3 ms at worst.
- `tanks-play.mjs --orb`: bots have built for 8 minutes, then a city is orbed.
- A bot puts a turret or wall exactly on its drawn place when it would land within 0.45 tiles of it; a page can't ask for that.
- To settle after playing: a turret's range of 10 tiles reaches just past the top and bottom of a 1280 x 720 screen (9.3 tiles). The
  look guide proposes 9. Placed turrets are 2 x 2 tiles.
