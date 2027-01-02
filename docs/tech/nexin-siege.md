# Technical requirements: Nexin Siege (version 1)

Rules: [docs/arcade/nexin-siege.md](../arcade/nexin-siege.md), which win over this file. Owner: cto. Written 2027-01-02 against
`a4d4b532`. **Steps 1 and 2 are built.** Every item is numbered and testable; each build review marks the items its step touches
PASS or FAIL. Numbers are labelled **[M]** measured, **[D]** documented, **[E]** estimated.

## Verdict on 50 players

**Measured 2027-01-02 (gate G1, step 2), no longer estimated: one Raspberry Pi 5 carries 32 people with every limit met and room for what is
still to be built, and 50 with almost none. What runs out first is the one Python thread that builds and sends the views.**

| | Promise |
|---|---|
| **Version 1** | **32 people**, 48 soldiers with bots: 39% of a core in the worst case, sending at 55% of its limit. Needs the launcher's limit of 24 raised; until then 24 |
| **Next** | **50.** The engine holds it today (53% of a core), but turrets, vehicles, grenades and the shop aren't in it yet. Decide at step 7, when G1 is run again with them |
| **Beyond** | 55 is the most that stays under the sending limit. 75 still plays at full rate at 80% of a core. 100 doesn't work |

### Server time, all in one base [M]

`scripts/siege-load.sh` on Cinder Basin with 16 bots: the real engine, room, daphne and WebSockets, Python 3.15.3, server on lab-node-1, scripted clients
on another Pi, 60 s after warming up, no CI build on either of the two and no arcade, hold'em or tower defense match live. Three runs each: median and p95 are the middle
run's, max is the worst of the three. ms; limits are T2's.

| People | Step, bots included | Views and sending a step | Loop delay p95 | Core | Update, bytes (median / p95 / max) | Mbit/s |
|---|---|---|---|---|---|---|
| *Limit* | *6 / 12 / 25* | *7 / 10 / 15* | *10* | | *2 / 4 / 8 KB* | |
| 24 | 1.6 / 2.0 / 3.3 | 2.8 / 3.3 / 5.5 | 1.0 | 31% | 744 / 1058 / 2920 | 2.2 |
| **32** | 1.8 / 2.2 / 4.6 | 3.9 / 4.7 / 10.3 | 1.0 | 39% | 821 / 1179 / 3274 | 3.2 |
| **50** | 2.0 / 2.4 / 5.7 | 5.9 / 7.0 / **15.7** | 1.0 | 53% | 1017 / 1457 / 3748 | 6.1 |
| 55 | 2.1 / 2.5 / 5.4 | 6.7 / 7.7 / **17.8** | 1.0 | 58% | 1084 / 1550 / 3726 | 7.2 |
| 60 | 2.2 / 2.5 / 5.5 | **7.7** / 8.7 / **17.7** | 1.1 | 64% | 1150 / 1642 / 4180 | 8.3 |
| 65 | 2.4 / 2.7 / 5.8 | **8.6** / **10.2** / **20.5** | 1.0 | 70% | 1207 / 1745 / 4052 | 9.5 |
| 75 | 2.6 / 3.0 / 5.7 | **10.6** / **12.0** / **22.5** | 1.0 | 80% | 1322 / 1871 / 4201 | 11.9 |
| 100 | 3.5 / 3.9 / 6.7 | **14.9** / **17.7** / **30.6** | **15.0** | **100%** | 1691 / 2875 / 6305 | 16.5 |

**The same with step 4** (shop, grenades, rockets, heavy, medic; 7d887c40, 2027-01-02, busier than real play: about 820 explosions a minute at 32):

| People | Step | Views and sending | Core | Update, bytes |
|---|---|---|---|---|
| 24 | 3.2 / 4.1 / 7.2 | 2.6 / 3.2 / 8.4 | 37% | 683 / 1151 / 2462 |
| **32** | 3.0 / 4.1 / 6.4 | 3.2 / 4.2 / **15.2** | 42% | 770 / 1331 / 3029 |
| **50** | 3.6 / 4.6 / 8.6 | 5.9 / 7.0 / 12.5 | 60% | 1012 / 1809 / 3936 |

- Step 4: one send of 15.2 ms in one run of three at 32, all else within the limits. The step costs 1.2 to 1.6 ms more, a quarter of it the
  bots' ways (`siege_map.work`); explosions are 2%. Not in it: turrets, vehicles, real internet delay, browsers.
- At 50 and at 55 a single send went over the 15 ms maximum in one run of the three (15.7 and 17.8 ms of 1,800 steps each); nothing else missed.
- Up to 75 everybody got 30 steps and 15 updates a second. At 100 the core is full: 11.2-12.4 updates a second, and an answer took 0.7 s instead of 2 ms.
- Memory: 76 MB for the empty server, and 6 MB more at 24 people, 10 at 50, 20 at 100 (T8: 40). Flat over 20 minutes isn't shown by 60 s runs.
- The pod was never held back by its CPU limit, and the clients kept time (p95 at most 2.8 ms late), so the numbers are the server's.

**The same with step 5** (engineers, turrets, barricades; ebeac66a, 2027-01-02, 3 runs of 60 s, none void; step 4 in brackets; ms are median / 95% / worst):

| People | Step | Sending | Core | Update bytes | Mbit/s |
|---|---|---|---|---|---|
| 24 | 3.4 / 4.7 / 10.4 (3.2 / 4.1 / 7.2) | 3.3 / 4.1 / 8.8 (2.6 / 3.2 / 8.4) | 40% (37) | 751 / 1212 / 2951 | 2.3 |
| 32 | 3.5 / 4.7 / 8.0 (3.0 / 4.1 / 6.4) | 4.0 / 4.9 / 12.1 (3.2 / 4.2 / 15.2) | 45% (42) | 830 / 1371 / 3175 | 3.3 |
| 50 | 4.1 / 5.4 / 9.2 (3.6 / 4.6 / 8.6) | **7.0** / 8.4 / **15.2** (5.9 / 7.0 / 12.5) | 65% (60) | 1072 / 1825 / 3788 | 6.8 |
| 2 matches of 24, each | 3.1 / 4.1 / 9.8 | 2.9 / 3.6 / 7.9 | 67% both | 728 / 1186 / 2792 | 4.4 both |

- **32 passes every limit with room.** 50 just misses on sending (7.00, 7.03 and 7.09 ms against 7; one worst of 15.15 against 15), still 30 steps a second.
- **Two matches of 24 fit in one pod, a third doesn't** (estimate: about a full core).
- About 30 to 35 turrets and 33 to 46 barricades stood: near the most the rules allow at 24 people, not at 32 (40 and 60) or 50.
- Measured before the review's fixes (repair limit, bot engineers, rocket turret damage), which change no message and hardly any work.

| Other scenes (+ 16 bots unless noted) | Step | Views and sending | Core | Update, bytes | Mbit/s |
|---|---|---|---|---|---|
| Spread over the map, 24 / 32 / 50 people, one run each, medians | 0.9 / 0.9 / 1.1 | 1.6 / 2.0 / 3.0 | 26 / 31 / 44% | 432 / 464 / 536 | 1.3 / 1.8 / 3.2 |
| 50 in a base without inner walls, three runs: an upper bound | 1.9 / 2.2 / 3.4 | 6.3 / 7.4 / 14.7 | 55% | **2060** / 2919 / 7678 | 12.1 |
| 24 people and 40 walking, chasing bodies without guns (Bug Hunt), no bots, one run | 1.2 / 1.6 / 2.3 | 2.2 / 2.8 / 4.0 | 27% | 969 / 1468 / 1984 | 2.9 |

**What the scripted load doesn't cover:** turrets being built, grenades, rockets, vehicles, medics, invisibility, sniper scopes, money and the shop (not built);
players who do what real ones do (the scripts all run at the middle and fire); internet delay and loss, the proxy and CloudFront; the browser (G4); two matches in one
process; a second busy pod on the same worker. Half of the soldiers are heavies, which fire most. Each new thing costs more, so the spare half at 32 is meant to be used up.

### Traffic (15 updates a second; +15% for packet and tunnel headers [E])

| People in one base | Measured | With headers | Per hour | CloudFront beyond the free 1 TB |
|---|---|---|---|---|
| 24 | 2.2 Mbit/s | 2.5 | 1.1 GB | $0.12 an hour |
| 32 | 3.2 | 3.7 | 1.7 GB | $0.17 |
| 50 | 6.1 | 7.0 | 3.2 GB | $0.32 |
| 50, no inner walls | 12.1 | 13.9 | 6.3 GB | $0.64 |

- **Home uplink (G2) [M]:** 30.0 Mbit/s held for 60 s from home, through a wired worker and WireGuard to the proxy, slowest second 29.9. That is 4.2 times what 50 people in a base need.
  Capped at 30 on purpose, under the proxy's baseline, so what the line can really do isn't known. One run, at 04:40.
- **Proxy (t4g.nano):** 32 Mbit/s baseline, bursts to 5 Gbit/s on credits, best effort [D, AWS instance tables]. Everything crosses it once in and once out. 50 people in
  one fight use 22% of the baseline, 43% without walls. Still to be read over a real evening: G3.
- **CloudFront:** 1 TB out and 10 million requests a month free, then $0.085 per GB (US, Europe); AWS origin to CloudFront is free; browser to origin $0.02 per GB [D, AWS pricing]. Prices above include 21% VAT. The free TB is shared with everything else we serve: it
  was half used by 16 December (`docs/status.md:419`). 400 GB a month for this game is about 240 full hours at 32 people, 126 at 50, if they never left the base.

### What would raise it, in this order

Where a busy second goes at 50 people (profile on the Pi): about a fifth each on building view text and on sending it through the WebSocket library, a tenth on reading input,
under a tenth on simulation and bots, the rest on the event loop and the profiler itself. The gains below are estimates from that profile.
1. **Skip channels' database housekeeping per message** (`aclose_old_connections`, on every message in and out): about a tenth of all work, for a game that uses no database during a match.
   Worth roughly 5 more people. Smallest change; it touches the shared consumer, so the other games' tests decide.
2. **10 updates a second instead of 15 above 50 people:** a third less sending, so roughly 70 people; other players look a little less smooth.
3. **Views outside the simulation's Python thread** (2 worker processes, or the row code compiled): about half of the sending time, so roughly 75 people.
4. Binary or compressed updates only help traffic, which isn't what runs out. A larger proxy isn't needed.

### Gates, measured locally before any number is raised
- **G1 (step 2: done 2027-01-02, above)** 24, 32 and 50 scripted clients on real WebSockets through daphne on one Pi 5, no CloudFront, 60 s, everyone in one base: step, send, loop delay, bytes, memory. At step 2 with stand-in soldiers, again at step 6 with the real game. On a worker with no match running and outside CI builds.
- **G2 (done 2027-01-02)** Home uplink, sustained for 60 s, off-peak, by wire. Pass: at least 3 times the match's measured traffic in one base, headers included. Passed for 50 (4.2 times).
- **G3** Proxy: read its allowance counters and CPU credits over one real evening. It may not fall below half of its network credits.
- **G4** Browser: the frame budget below with 50 soldiers on screen, local page with made-up states.

## T: server step

T1 `TICK = 30`, `SEND_EVERY = 2` (`arcade/games/base.py`). Fixed time step, no wall clock in the simulation.
T2 Limits on a Pi 5, 24 people + 16 bots in one base, every weapon firing:

   | | Median | p95 | Max |
   |---|---|---|---|
   | Step, bots included | 6 ms | 12 ms | 25 ms |
   | Views and sending, per step after T3 | 7 ms | 10 ms | 15 ms |
   | Loop delay (`arcade_loop_lag_seconds`) | - | 10 ms | - |

   A pytest asserts the step limits divided by 2.5 on the Mac with `tests/timing.py`; one Pi number in each step's commit.
T3 Half of the viewers are sent each step, so a send never lands whole in one step. Today `Room.broadcast` (`room.py:432`) sends to everyone in one go and clears the shared effects list: effects need a number per viewer, as Skimmer's events have
   (`skimmer.py:_event`, `_events_for`). Opt-in per game; the other games' tests stay unchanged.
T4 Cost grows with things nearby, never with pairs: one spatial grid (4 m cells) rebuilt each step serves shots, splash, turrets, sensors, shimmer, views and bots. Test: a soldier alone on the map causes 0 pair checks.
T5 Sight is worked out on wall cells of 1 m and cached by (viewer cell, target cell), cleared around a wall, door, barricade or vehicle that changes. Views, bots and turrets read the same table. Miss budget: 2 ms per step; the rest waits a step, hidden until known.
T6 Shots: at most 300 live in a room. A test computes the peak from the weapon table and 40 soldiers and fails above 300, so none is ever dropped. At most 12 pieces of flying shrapnel that hurt per blast; the rest is decoration in the browser.
T7 A shot's whole path in a step is swept against walls and bodies; each bounce splits the step, at most 3 per step. An exact corner hit turns both directions round. Each weapon states its bounces (0-3) and its range over all bounces.
T8 Memory: at most 40 MB a match, flat over 20 minutes.
T9 A slow connection never piles up: a viewer with more than 8 unconfirmed updates (0.53 s) gets none until it confirms, then a fresh one. It was 2, but at 200 ms round trip 3 are always under way, so everybody far off would have been cut to half rate.

## N: what goes over the wire

N1 One person's update: median 2 KB, p95 4 KB, at most 8 KB, with 40 soldiers and 300 shots in one base. Joining: at most 48 KB.
N2 The map file is a page asset fetched once; the game sends only its id and hash. The page asks for `/siege/<id>.<hash>.json`, and `siege_map_basin.py` writes that file beside the one without a hash. **No map that was live is ever deleted from `public/siege`:** during a rollout a server of the release before still plays on its own map, and its people must see that one. nginx gives pages of before (`?v=<hash>`) the same file.
N3 **A shot is sent once**, when it first becomes visible to that viewer: id, place, velocity, weapon, bounces left, time. The browser flies it with the server's formula. It is sent again only when it ends, or when something not in the browser's map changes its path.
N4 Walls, turrets, sensors, vehicles on blocks and dropped gear are sent when they come into sight or change, not every update.
N5 From the browser: one message per 2 steps with held keys, aim and a running number, plus single actions. At most 20 a second; the shared limiter allows 30 (`ratelimit.py`). Test: 100 fire messages in one step fire one shot.
N6 The server counts bytes sent per game in Prometheus. A note at 200 GB in a month, and 400 GB is this game's share; running matches are never cut off.

## V: who may know what (decided on the server, never by the page)

V1 Your **view** is a box of constant area around your soldier (width follows the window's shape, clamped as in `skimmer.view_boxes`) plus a margin for prediction. Enemies, shots, effects and sounds outside it, or behind a wall, are not sent.
V2 Walls block sight; light and dark never do. Your team is always sent. Something you saw stays as you last saw it, from a copy kept per viewer, never from live state.
V3 Enemy rows hold: a row id, place, facing, class look, weapon, team, name. Never health, energy, money, weight or ammo.
V4 **Flags** are public: where each is, and which team has it, to everyone, whole metres, twice a second. The carrier's own row still follows V1-V2.
V5 **An invisible infiltrator** isn't in an enemy's update at all: no row, name, map dot, sound, footprint, or hint in the roster. Two exceptions:
   - **Sensor:** that team gets the normal row, and its turrets may aim, while the sensor stands and reaches.
   - **Shimmer:** a viewer within the shimmer distance, with the infiltrator **in front** and in sight, gets a shimmer row: place rounded
     to 0.5 m and strength in 3 steps. No id, name, class, team, health or facing; its number is new each time it appears.
V6 "In front" uses the facing the **server** holds, and the infiltrator must have been inside that cone for 0.2 s. The server limits how fast that facing turns **for shimmer only**; shooting stays instant. Otherwise a page could look all round itself 15 times a second.
V7 Nothing else gives an invisible one away: soldiers of different teams don't block each other's way; a shot that hits one shows them (design rule), and only to those who can see the spot. Building, doors, shop, chat and kill lines carry no place.
V8 Bots, turrets and effects go through the same test as people's views. `fx_visible` and `fx_strip` default to "everyone gets everything" (`base.py`): this game must override both.
V9 No watchers (as in Nexin Tanks): a second window could scout.
V10 **Sniper's scope** (owner): while it is on, the server **moves** the view box toward the aim, up to 25 m, and back after. Moved, never enlarged, so an update
   costs the same; what is around the sniper's own soldier isn't sent, his own row still is. Sight lines start at the soldier, never at the box. The
   box follows the aim at a limited speed (*start: 40 m/s*), so sweeping it round can't show everything at once. It reaches no further than the map's edge scenery.
V11 Tests, one per kind (soldier, shot, blast, sound, turret, vehicle, drop, flag, kill line, map dot, join state): changing something a viewer can't see changes **no byte** of their update. For shimmer: in front, behind, just outside, behind a wall, spinning round. For the scope: an enemy behind a wall, one beside the sniper's own soldier, switching on and off.

## A: server authority

A1 The server decides speed, weight, energy, ammo, money, fire rate, range, hits, building, seats and score. The browser sends wishes.
A2 All input is checked for type, range and finite numbers; junk never raises. Shop and build messages hold an id and a place only. 100 purchases in one step can't overspend.
A3 Weight is recomputed when the load changes. Full, slowed and stuck speeds come from one function, in Python and TypeScript.
A4 Names are drawn as text only. No address, account id or session id of another person is ever sent.

## P: movement, shots and delay

Round trip to the live site: about 185 ms [M, `docs/arcade/skimmer-skirmish.md:1184`]. Design for 200, stay playable at 300.

P1 Your soldier moves at once and is corrected from the last input the server used, at most 15 steps back. Momentum, weight and walls are in the shared step. A file of recorded runs must give the same result in Python and TypeScript (as Tanks and Skimmer do).
P2 **One timeline** (Nebula P1, `docs/tech/nexin-nebula.md`): other soldiers and all shots are drawn at the moment your own soldier is at, moved on by
   at most 250 ms. Without it a shot you dodge on screen still hits you. A strafing enemy who reverses will be drawn wrongly for a moment: limit 0.5 m at 200 ms.
P3 Your own shot leaves the muzzle at once and takes over the server's shot by number. The server alone decides hits.
P3a **Others move smoothly (2027-01-02; replaces carrying them on, P2).** The owner saw enemies skip. Carried on by 7 steps, a guess was up to
3 m wrong at every turn: 16 skips a second for each visible enemy at 190 ms, and the aim hardly gained (1.0 m off instead of 1.26 m). Now the
page shows others where they really were, 3 steps behind the newest update (`Others.clock`): 0.04 skips a second. It sends that step as `v`
with its inputs, and the server checks that person's shots against where the others stood then: at most 15 steps back for bots and creatures,
4 (0.13 s) for people, so that a sidestep still saves them. At a high ping a shot at a moving person can therefore look like a hit and miss. Turrets' and
other people's shots aren't looked back for. Nothing about whom you may see changed.
P4 **Dodging, for the balance numbers:** flight time at normal fighting range must be at least `0.25 s reaction + 0.2 s round trip + 0.07 s update gap + time to strafe one body width`. With 0.2 s for the last: **0.72 s**, so at 12 m a bullet may fly at most about 17 m/s.
   Up and down the screen shots come from 8 m at most, so the balance numbers set every bullet to **11 m/s**.
P5 Bounces are worked out the same way on both sides; the shared fixture covers corners, doorways, glancing hits and 3 bounces. An unpredicted barricade or vehicle ends the drawn shot by the server's word.
P6 Explosions, hits, deaths, picking up a flag and entering a seat always wait for the server.

## M: maps that carry their mode

M1 One file per map: size, wall cells, heights of cover, bases, workshops, safe areas, starting places, flag places in order, and a `mode` block: `{kind, teams: {max_size, count}, flags, hold_s, time_s, win, tiebreaks, settings}`.
M2 Soldier, weapon, building and vehicle code never reads `mode` or mentions flags. The mode is an object with hooks: start, step, death, touch, leave, view, result. A source scan enforces it, and a test plays a second dummy mode (most kills) with no flags.
M3 "May not ride" or "may not turn invisible" is a tag the mode puts on a soldier (`no_ride`, `no_cloak`), not a flag check.
M4 The selector lists maps that pass the map test: every base reachable on foot and by vehicle, safe areas closed to shots, every doorway wide enough, edge never shown.
M5 Lobby settings: map, flags 1-5 (default 1), bots, bot skill. Checked on the server; bad values fall back. Made by a script and committed, like `tanks_map.json`. At most 400 KB compressed.

## B: building, vehicles and collision

B1 A building job is state on the server: kind, place, work done, who works on it. It moves on only while an engineer is in reach. Placing checks money, weight, free ground, and that no way into a base or safe area is closed (a bounded search, 400 cells a step).
B2 Hard limits for the server (the balance numbers allow far fewer, and those are the rules of play): 8 turrets, sensors and barricades per team member, 24 per team, 120 per room; 6 vehicles per room. Turrets look for a target 5 times a second, spread over the steps.
B3 A vehicle is its own record with a list of seats, each with its person and controls. Driver steers; gunner aims and fires. One person per seat, one seat
   per person; two people pressing at once: the first wins. Driver movement is predicted (P1); the gunner's aim is predicted, the ride is not (he is shown where the car is shown: in the past with the others). Leaving, disconnecting or dying empties the seat; a bot never takes controls a person holds.
B4 Everything that moves steps at most half a cell, else the step is split. Soldiers are circles, vehicles a row of three circles against walls and a turned box for shots and people. Nobody is ever left inside a wall, a finished building or a vehicle (test: build, drive and leave seats against walls).

## C: bots

C1 A bot is a player of its own, sends the same commands through the same checks and sees only its own view box, sight and shimmer (V1-V6) plus its memory (`Sightings`, `base.py`).
C2 It decides 5 times a second, spread out, at most 4 decisions a step; between them it only steers and aims. All bots: 2 ms median, 5 ms p95 a step on a Pi.
C3 Ways are looked for while the match runs, at most 400 cells a step for all bots together (`siege_ways.py`): the far part on a coarse map of 4 m squares, the next 16 to 28 m cell by cell. Whoever goes to the same place shares the search.
C4 The brain runs through `_bot`, or `arcade_bot_seconds` misses it (`metrics.py`).
C5 At most 16 bots, 40 soldiers in all. One goes home when a person needs the place, never the flag carrier while another bot can go. An idle, late or gone person's soldier stands still.

## L: lobby, joining and teams

What exists, and what it means here:

| Need | Today | Gap |
|---|---|---|
| About 50 seats | `MAX_SEATS = 24` in the matchmaker (`api/v2/layouts.py:12`) and SDK (`sdk/python/nexin_game/server.py:23`); a larger layout is refused | Fine for version 1. Raise both, matchmaker first, after G1 |
| Any number of teams | `MAX_TEAMS = 4` lobby columns (same lines) | None: teams live in the match |
| Friends on one team | A lineup keeps each person's column and the room seats them in it (`room.py:136`) | **None for version 1**, see L1 |
| Friends who come later | A ticket doesn't say who you came with | They ask to join inside the match (L3) |
| Drop in, leave, come back | `roster="unlocked"`, `roster_locked=False` (Nebula, Tanks in `catalog.py`; `registry.py:554`) | A dropped person's seat is free at once, so a full match can lose you your place |

L1 Lobby: 4 squads of 6, seats empty by choice, `bots: none` (the setting fills them in `begin()`). A squad with people becomes a team; someone alone in one plays alone. No matchmaker change. Inside the match a team can grow to 10.
L2 `seat(pid, name, team)` must exist, as in Skimmer (`skimmer.py:1218`), or the room ignores the columns.
L3 In the match: start a team, ask, accept (any member), leave. At most 10, checked at the moment of accepting. Asks expire after 30 s, one open per person.
   Changing teams drops a carried flag and takes 60 s before the next change, so nobody hops to the winning side. Buildings stay with the old team.
L4 **Seat hold of 60 s** after a dropped connection, in SDK, heartbeat and matchmaker: planned in `docs/tech/nexin-tanks.md` ("seat hold"), not built. Build it once for both. Off by default; leaving on purpose frees the seat at once.

## S: score kept for good

S1 **Nothing exists yet:** no score table and no score address in the matchmaker (`api/v2/urls.py`); Tanks keeps scores only inside a match.
S2 Use the Tanks plan unchanged (`docs/tech/nexin-tanks.md`, Scores): one row per session and account, totals not increases, sent every 30 s in a thread and at the end before the game is reported over. Add the game's id to the row. Whichever game comes first builds it, for both.
S3 Only the game's own server, for its own session, may write; values are checked and capped per match. Reads are paged and give name and totals only.
S4 Only signed-in accounts keep a score. An alias lives in a cookie, and Discord sign-in is switched off on the live site (`infra/k8s/network-policies.yaml:5`); it needs a Discord application from the owner. Until then the page says the score lasts one visit.

## F: browser

Gate: Chrome, 1920 x 1080, CPU slowed 4 times, 10 s of 50 soldiers in one base: median 30 fps, p95 33 ms. No slowdown: 60 fps.

| Part of a frame (slowed 4x) | Limit |
|---|---|
| Network, prediction, shots | 4 ms |
| Soldiers: poses, lists | 4 ms |
| Blasts, smoke, shrapnel, marks | 3 ms |
| Render submit | 8 ms |
| HUD, names, map | 2 ms |

F1 At most 150 draw calls and 300k triangles on screen: ground and bases 120k, soldiers 90k, vehicles and turrets 50k, effects 20k, spare 20k. Capture the Flag runs 12 soldiers at 45 calls and 79k triangles [M, `docs/tech/flintlock-flags.md:193`].
F2 Soldiers: at most 3.5k triangles near, 900 far; at most 12 near at once, the rest far, drawn in batches by class with the team colour as a per-soldier value (`fangCrowd.ts` does 12 near and 900 far today). One skeleton for all classes, at most 40 bones.
F3 At most 400 particles, 60 decals, 4 moving lights, 1 shadow light with a 1024 map that only soldiers, vehicles and walls cast into.
F4 Shimmer: one shared material, no copy of the screen, at most 4 at once. It must be visible with effects set low, or that setting decides fights.
F5 Names are one drawn layer, rebuilt only on change, not 50 page elements. No allocation per frame in prediction and drawing.
F6 First visit at most 8 MB (models 3, textures 3, sounds 1.5, map and code 0.5); graphics memory at most 96 MB. Files carry a version so they are cached.
F7 Everything is compiled behind the loading screen: no frame over 100 ms in the first 3 s, first blast included.

## D: servers, updates and coming back

D1 **A server of its own per match**, as decided for Nexin Tanks (A1, A4 there): arcade image, own Deployment and namespace on the fleet (`docs/game-servers.md`). One full match takes more than a third of a core, and arcade rooms share one thread. The fleet runs Checkers only
   today, so the arcade's move to it comes first. Early tests up to 12 people may run on the ordinary arcade servers.
D2 Request 1 CPU and 192 Mi, memory limit 384 Mi, no CPU limit; 1 spare, at most 3 servers, set again after G1. The three workers have 3.5 of 12 cores requested [M, 2027-01-02],
   so 3 more fit with one worker down. CI builds filled two workers during this check [M: 87% and 99%]: builds need a lower priority than a match.
D3 An update never ends a match: old servers take no new match and stop when empty. The ordinary arcade keeps at most 3 releases and a 4th deploy can end a running game (`docs/deploys.md:103`), one more reason for D1.
D4 A reload or dropped line: back in the same match, same soldier, team, money and gear. Add the game to `REJOINS` (`arcade-frontend/src/rejoin.ts`). A dropped person's soldier stands still and can be shot; after 10 s it leaves, a flag drops, and the record is kept until the match ends.
D5 A crash ends that one match in version 1; scores already sent survive. Nobody there for 90 s ends it too (`room.py:36`).

## Steps and their tests

Step numbers are those of Plan v1 in the design doc.

| Step | Adds | Must pass |
|---|---|---|
| 1 | Soldier and one room, shown on the Menagerie page | F2 |
| 2 | Map file with its mode, movement in both languages, sight, scripted clients | M1-M5, P1, T1-T5, N1, V1, V2, V11, **G1, G2** |
| 3 | First playable: rifleman, flag, winning, bots | T6, T7, N2, N3, N5, P2-P6, V3, V4, V8, V9, C1-C5, L1, L2; hold, drop, tie and time-out rules |
| 4 | Money, weight, heavy, medic | A1-A4 |
| 5 | Turrets, barricades, repairing | B1, B2, B4, N4 |
| 6 | Infiltrator, sensor | V5-V7, V10 with every V11 shimmer case |
| 7 | Workshop, armoured car | B3, B4, **G1 again, G4** |
| 8 | Teams in the match, own servers, seat hold, coming back | L3, L4, D1-D5; update a server during a match, a match with a lost line |
| 9 | Lasting score | S1-S4; repeated, late and foreign messages |
| 10 | Version 1 | T8, T9, F1-F7, N6, **G3**; one short live pass |

**Chosen in step 2, for step 3 to know:** walking back and sideways at once is 75% speed like walking back; sprint and energy aren't in the shared step yet; the view box is the
balance doc's (at least 19.5 x 10 m), not V1's constant area. A shot that ends in a body its viewer can't see flies on, in the fog, on that page: step 3 must end it if
it comes back into view. Shots in the air peaked at about 210 with 50 people, 297 with 100 (T6: 300); none was dropped.

Every step: the other arcade games' tests stay green, no new library or AWS resource, and loads are only ever run locally, never on the live site.

## Bug Hunt H1 as built: the server (2027-01-02)
Rules and numbers: [nexin-siege-bug-hunt.md](../arcade/nexin-siege-bug-hunt.md). **Nobody can pick it yet:** the launcher's form offers "The Diggings" and its "bots" (auto, 0 to 12) only if the server has `SIEGE_HUNT=1`
in its environment (`siege_map.HUNT`). The page is there ("The page, as built" below); take the switch out when the reviews have passed.
  **How it is switched on: in two deploys.** First page and server with the switch off; `SIEGE_HUNT=1` in `infra/k8s/arcade/arcade-backend.title.yaml` only in a later one, when nobody has an old page open any more: an old page can't
  read this mode. Creatures are `n` in an update, flung shots `z` (step 6c); no key may stand in an update twice (`once` in test_siege_hunt.py).
- **Files:** `siege_hunt_data.py` numbers; `siege_hunt.py` the mode (stages, nests, packs, strength, pay); `siege_creatures.py` creatures. The engine only got hooks in `siege_modes.Mode`, which the flag mode leaves empty, and no soldier rule knows
  what a creature is. Another stage is another line in `siege_hunt_data.MATCH`, another creature another `Kind`.
- **Ways:** to the generator and back home creatures walk down a table made once per map. Anything else, and ways round something built, is searched for a bit at a time: 200 cells a step for all of them together (C3 allows 400). A built cell
  counts as 15 steps, so they go round if that is no more than 15 m longer, and else bite through. They don't use `siege_ways.py`, which bots do: there a goal is one cell and what is built is either closed or not,
  while they go to the nearest of many cells, keep out of safe areas and weigh what is built. The tables cost nothing while a match runs.
- **What they know** (V, C2): only what they see or hear themselves, or one within 10 m calls out. They know a turret or barricade once they saw it.

### What the page is told
All of it in the same updates, `static` and events as the flag mode; `siege_view.py` has the whole list.
| Where | What |
|---|---|
| `static.rules` | `{"mode":"hunt","time":1200,"stages":[[kind,name,nest (-1: none)],...]}` |
| `m` | `[stage (index into stages), kind, step it ends (-1: when it is done), nest (0 west, -1 none), what is shut, holes, what is left of the surge (%, in fives; -1 none), 10 x strength]`. Kind: 0 ready, 1 push, 2 digging, 3 surge, 4 quiet. Shut, bits: 1, 2, 4 the mouths, 8 the core can be hurt, 16 the core is broken. Holes, bits: 1 west, 2 north, 4 east |
| `z` | creatures in view, each update: `[number, x, y (cm), facing (1/100 rad), 8 x kind + state]`. Kind 1: Scuttler. State: 0 on its feet, 1 climbing out (1 s), 2 standing still before a bite (0.4 s: the warning; it still turns with you), 3 leaping and biting (it lands and bites after 4 steps, 0.13 s, up to 1.5 m on; clip `hop_bite`), 4 getting its feet back, 5 gnawing at something built. Numbers are 1000 to 9999 at random. Who is no longer listed is out of sight or dead; no health |
| `q` | the match's own things, as rows like turrets: kind 20 generator, 21 mouth, 22 core, at their middles. "Built" is 0 while a core is closed, else 100. Health in % for the generator, which you are told of wherever it is; in quarters for the nest, when seen; 0: broken, and it stays there |
| `f` | `"hit"` and `"dead"` with a creature's number as body; `["kill", 0, you, 32]`: a Scuttler killed somebody. No news when a creature dies |
| `p` | money: `"bug"` a creature (your share), `"nest"` and `"surge"` 50 each |
| page to server | nothing new: `{"act":"fill"}` within 2 m of an ammo crate fills up too |

**What the page must do:** draw the generator, mouths, cores, holes, crates, creatures (with the 0.4 s warning), the stage with its clock, the generator's health and what is left of the surge, all in the HUD's slots; the result text comes with the end as always.
For its own prediction the cells under the generator, mouths, cores and crates are **kerbs** (stop feet, not shots or sight): the map file's `mode.foot` gives each width and depth, `names` the place: the cells from `floor(x) - width // 2` and `floor(y) - depth // 2` on.
Shots at creatures look back like those at bots (up to 15 steps), so creatures are drawn like bots.

### The page, as built
- **Files:** `games/siegeHunt.ts` reads the stages, places and creatures and has all words (tested without a screen, against updates recorded from the server: `python -m arcade.tools.siege_hunt_record`); `art/siegeDig.ts` draws them as one `ScenePart` of `siegeScene.ts`;
  `art/siegeHuntSounds.ts` lets them be heard. The last two are a file of their own, `siegeDig-*.js`, fetched only when `static.rules.mode` is `hunt`. Everything is drawn once behind the loading card (`SiegeDig.warm`).
- **Creatures run through a second `Others`** (siegeWorld.ts), the class that people run through: 3 steps behind, along their real way. Their state comes from the same moment, and a warning or a leap is begun once.
- **Camp, crates, coming back:** the words are `CAMP` in `siegeHudLogic.ts`, the place is `Places.crate`, the key is where siegeHud.ts asks `this.crate`. The dropship takes over from these.
- **The end:** `GameClient.ended` says how long the game-over card waits on a page that saw the match end: 2 s here, 0 in every other game. The room has ended by then: no step, no input, no pay.
- **Measured** (Chrome without a window, 1920x1080, 24 soldiers and 40 tough Scuttlers in the picture): 60 frames a second, no frame later than 17 ms; page work 3.9 ms a frame (95%: 4.6), at most 90 draw calls and 158k triangles. Two people
  at 180 ms: corrections of your own place 0.001 m (95%) while the server keeps its pace.
- **Play test:** `scripts/siege-play.mjs --hunt` (`--two`, `--lose`, `--stage 2`, `--swarm`, with `--ping 180` and `--w`, `--h` as ever). `local_game.py` reads `SIEGE_STAGE` and `SIEGE_SWARM`.

### Cost
Processor time on this Mac, median / 95% / most, in the worst that H1 allows (`test_the_largest_swarm_fits_the_step_and_the_wire`): 24 people shooting and moving, 40 Scuttlers leaping and biting, and two turrets in the yard, 24 pages:
| | Measured | Limit T2 and N1 (a Pi) | That limit here (/ 2.5) |
|---|---|---|---|
| Step | 1.1 / 1.8 / 2.5 ms | 6 / 12 / 25 ms | 2.4 / 4.8 / 10 ms |
| All views, a step | 1.2 / 1.6 / 1.8 ms | 7 / 10 / 15 ms | 2.8 / 4 / 6 ms |
| An update | 1.8 / 2.5 / 2.8 KB | 2 / 4 / 8 KB | the same |

Before surges stopped growing at S 12.7: a real surge 1 at S 23.8 (23 bots, 556 Scuttlers in 146 s, 37 alive at most, 23 pages): step 1.3 / 1.9 / 4.8 ms, views 0.6 / 0.9 / 1.8 ms, update 0.9 / 1.3 / 1.9 KB. Whole matches with 4 bots: step 0.2 / 0.5 / 3.2 ms, with 12 bots 0.6 / 1.2 / 4.0. The first match on the map works its tables out once: 0.36 s before it starts. **Not measured on a Pi.**
The first map costs and does what it did: 80 s of a match with 16 bots give the same soldiers and the same updates, byte for byte, as before, on Cinder Basin and Twin Ridge.

### With one server per match (docs/game-servers.md)
- **The switch** goes into `env` of `infra/k8s/arcade/arcade-backend.title.yaml`: the announcement and every match are made from that one template, so the launcher's form and the servers always agree. Not set there yet.
- **At most 12 people through the launcher**, like the flag map: `players` and the lobby hold for the whole title, whatever the map. Bots make it 24 soldiers. So the form says "1 to 12"; 24 people need a lobby by map, a part of H2.
- **Tried on this Mac as the cluster does it** (`NEXIN_GAME`, `NEXIN_CAPACITY=1`, a stand-in for the launcher, real sockets, a load of 20 from other work): registers 1.2 to 2.5 s after its start, takes one match, and ends by itself 90 s after the last page has gone.

| Surge 2 at S 23.8 (389 Scuttlers, the largest there is) | Processor, of one core | Highest 5 s | Memory |
|---|---|---|---|
| 24 people with a page each | 20% | 23% | 90 MB |
| 12 people and 12 bots | 13% | 14% | 89 MB |
| 1 person, nothing attacks yet | 3% | 3% | 87 MB (78 before the match) |

  A Pi takes about 2.5 times as long: some 50 to 60% of a core with 24 people, 35% with 12 and 12 bots. The title reserves 200m for a Siege match and 160 MB: enough memory; of the processor it is less than a large surge uses. It is a reservation, not a limit. Measure on a Pi first.

## Step 6 as built (2027-01-02)
- **Who is hidden** is asked in one place, `Field.hides(body, teams)`: rows, shimmer, turrets, bots, and what may be put down where he stands. `Field._veils` works out once a step who is found by a sensor and who could notice a
  shimmer; it does nothing in a match without infiltrators. The way a soldier looks for a shimmer turns 8 rad/s at most (V6).
- **Invisible, scope and aiming are part of the shared step** (`siege_move.py`, `siegeMoveLogic.ts`, same fixture), so his own page shows them at once.
- **On the wire:** `h` is shimmers, `[number, x, y, strength]`, a new number each time one appears. `me` has four more numbers after the top speed (scope, invisible, still shown, aimed, in steps), `w` one more count (sensors), `doing` three more bits (16
  turning invisible, 32 scope up, 64 an enemy only a sensor finds). An enemy medic's healing bit is left out while his patient is invisible. Event `stab` has the place and who did it. From the page: bits 2048 (wants to be invisible) and 4096 (wants the scope), and `o`,
  the metres the view should go out.
- **The scope (V10):** the box stays as large and moves; `siege_sight.Far` works out each line of sight when it is first asked for and keeps 40 places, 10 KB each. A hit on himself is always told.
- **Look-back.** The blade and the plasma bolt meet others where the attacker's page showed them (`Field.ago`, `Body.was`), as every shot does: 4 steps for people. Nothing of it is told to a page; the leak tests send `v` throughout.
- **Vanishing (page).** Others are shown 3 steps late and walk on a little when updates miss. Not one who was turning invisible (16) or whom only a sensor found (64): when a message leaves him out he is gone at once, where the last one had him.
- **The live release's updates:** `siegeLive.fixture.json` holds 9 s of main's server at 7593d2ee (slower running, `v`), an engineer with a turret. **Record it again before the next change.**

## Step 6e as built: bounties (2027-01-02)

- **One table,** `siege_data.BOUNTIES`. `Soldier.streak` is the set of the numbers he killed in this life, `price` reads the table: nothing else holds the amount, so none can be paid twice. `Game._bounties` runs once for each death, whatever killed
  (shot, blast, turret, car, the crew of a car): it ends the victim's streak, pays the killing blow, then counts for the killer if he is alive and in the match. The streak lives in the Soldier, so it stays over a change of class, and for who
  comes back to his place. Somebody new in that place starts at none.
- `Mode.bounties` turns it on: the flag mode has it, Bug Hunt will not.
- **On the wire:** a row of `k` has a fourth number while there is a bounty on him; the news of a kill a fifth, what was paid; new news `["streak", who, kills, bounty]` each time one rises; `p` tells the killer `["bounty", amount]`. All of it is public, none has a place.
- **Older page, new server:** it reads the first three of a row, leaves out `streak`, and its log says "Well done: +400" for the bounty. **New page, older server:** no fourth number, no column, no line.
- **Shown:** a column in the score table and in "Your team", only while somebody has one (a team's row shows its most wanted); it is part of the numbers, so a long name never hides it. At an enemy you see: behind his name there ("Mara: 400"), and in the status box, which says what it is, while the cursor is on him. Nothing new over the play view.
- **Bots** weigh a hunted man as if he were 16% nearer, among those they see.
- **Counted** in 24 matches of 16 bots (the most there can be) with 1, 3 and 5 flags, 262 minutes: see "Step 6e as built" in the design.
- Browser check: `scripts/siege-play.mjs --bounty` (`SIEGE_STREAK=5` starts everybody with five kills).

## Ways and the check for walling in, for 200 x 200 m (ahead of step 7c, 2027-01-02)
- **`Floor`** (`siege_ways.py`), one for all matches on a map: a byte a cell with the ways out of it, and squares of 4 m split into the parts of their floor that hang together, with how far it is from part to part. `Floor.turned` gives one with a few cells
  closed or opened, working out only the squares around them. Any set of cells can have one: `SiegeMap.feet(ok, wide)` gives a vehicle's, feet without the safe areas a creature's.
- **`Ways`** is one match's, `Walker` somebody on his way. Both searches (A*) start at the goal's end and go on from where they stopped when somebody else asks. Who stands and waits comes first. Lengths are in fifths of a metre, 5 straight and 7 across a
  corner; before, a step across a corner counted as one, so ways were longer than they needed to be.
- **What is built:** bots still learn of it only by seeing it. New: where its own team has closed a passage and there is no way round near by, a bot looks for another way altogether (`Ways.shut`); an enemy's it shoots down, as before.
  `SiegeMap.turn` changes the ground itself for everybody in a match (a gate, a tunnel); no map uses it yet.
- **`cuts`** first looks at the 9 rows each way around the new thing, which nearly always settles it. Else it answers None, and `spread` goes on over the whole map, a bit a step. `Works.place` then says `wait`: the thing is put down when the answer
  is there, or its owner hears why not, after 2 s at the latest. Whatever changes the floor meanwhile starts the question anew.
- `SiegeMap.way` and `toward` (the whole map's distances) are left for tools, tests and the load script.
- **Measured** by `python -m arcade.tools.siege_ways_check`, Cinder Basin laid 2x2, processor time on this Mac (a Pi takes about 2.5 times as long [E]; **not measured on a Pi**):

| | limit | before, 200 m | now, 200 m | now, 100 m |
|---|---|---|---|---|
| first direction, one bot | 0.5 s | 3.6 s | 0.03 s, worst of 150 0.10 | 0.03 / 0.07 |
| 16 at once, 16 goals: the last one | 1 s | 58 s | 0.33 s, worst of 25 0.50 | 0.13 / 0.20 |
| neighbour table (with the coarse map) | 3 MB | 10.8 MB | 2.0 MB | 0.6 |
| kept ways, a match | 4 MB | 12.8 MB | 2.9 MB | 2.1 |
| `cuts`, worst in a step | 1 ms | 5.6 ms | 0.73 ms | 0.33 |
| all bots a step, 16 of them in real matches, median / 95% | 2 / 5 ms on a Pi | 0.47 / 1.04 ms | 0.36 / 1.07 | 0.25 to 0.5 / 0.75 to 1.3 |
| `match()` | | 7.1 ms | 0.03 ms | 0.02 |
| working out a map's floor, once in a process | | | 100 ms | 24 |

  Ways in metres: 6% shorter than before, 1.7% longer than the shortest there is. The worst of 200 was 8.6 m (17%) longer than before. A press of the key may ask `cuts` for up to 12 places.
  Bot matches, 16 bots, 2 or 3 minutes, before and now with the same seeds: standing 3 s or more with somewhere to go, 23 times in ten matches on today's two maps, now never; on the stand-in 10 times in two matches, now never.
  With 8 cars parked about the map (ten matches, step 7 merged) it happened 9 times: beside a wall the straight line to the car's corner led into that wall, or the car filled the passage. Bots now go round a car they see as round
  something built, by the cells near by and only to where the way on doesn't lead into it again, and look for another way altogether when it fills a passage. Now never; all bots a step 0.28 to 0.49 ms, 95% 0.87 to 1.35.

## Step 7 as built (2027-01-02)
- **Files:** `siege_cars.py` (building, seats, driving, damage), the shared driving step `roll`, `gap`, `shove` in `siege_move.py` and `siegeMoveLogic.ts` (same fixture), `siegeCars.ts` (others' cars, what V does), `Me.ride` in `siegeWorld.ts` (the one you drive).
- **On the wire:** `c` is the cars in sight and your team's: `[id, kind, x, y (cm), facing (1/1000), gun (1/100), your side's, built %, paid, health %, driver, gunner]`; of an enemy's health only 100, 50, 25 or 15. `r` is your seat, exactly:
  `[car, seat, x, y (mm), facing (1/10000), speed (mm/s)]`, and is left out on foot. Events `dent` (place, direction, hard or not) and `wreck` (place). The match tells `cars` (how many bays) and `sells` (what its shop has). From the page: `{act: "car"}` is V,
  `{act: "seat"}` is Q; the walking keys drive.
- **Shots at cars** look back as far as for people (4 steps) along the car's own trail. Nothing new may be known: who sits in a car in sight is in sight.
- **Older page, new server:** it doesn't know `c`, `r` and the two events and ignores them; a car's shot looks like a rifle's, riders walk along. It can't get in, since it has no V. **New page, older server:** no `cars` in the match: V does nothing and
  the status box doesn't offer it. No `sells`: the shop leaves out the plasma rifle and carbine when that server has no energy core.
- **Walls:** a car that touches one slides along it at the part of its top speed that the wall leaves (20 degrees: 88%), and stops head on. Without that a corner held it at 0.2 m/s.
- **Cost on the Mac, 32 people shooting, median/95%:** step 0.8/1.4 ms, with 4 cars that drive and shoot 2.7/3.6; with 16 bots as well 2.9/3.7 and 4.5/5.6. All updates of one round 2.7/4.8 ms, with cars 4.7/7.5; one update 1.1/2.4 KB, with cars 1.4/2.3. Not measured on a Pi.
- **Maps by hash (N2):** both geometries are served, so a page and a server of different releases agree.
- **The live release's updates:** `siegeLive.fixture.json` holds 9 s of main's server at 97540896 (step 6b). Record it again before the next change.

## Step 6b as built (2027-01-02)
- **On the wire:** `w` has four more entries at its end: ammo is bought by itself (1 or 0), what that cost the last time, the guns he had and hasn't on him `[gun, rounds, spare]`, and for which guns he wants fewer magazines. An energy gun is a
  gun with spare -1, as the pistol, so an older page shows its charge and recharges it. `doing` has bit 128: an energy core on him, for the model on his belt. From the page: `{act: "fill"}`, `{act: "auto", what: true or false}`, and `-smg` in a `buy` list: that
  stays behind, if the money is enough for all of it.
- **Older page, new server:** it shows old prices and its set button sends what it knows; the server charges the real ones. **New page, older server:** `w` ends after the builds, so the page hides the ammo buttons and counts no core.
- **Same answers on both sides:** `siegeMove.fixture.json` has 80 packs with what the server would offer, its price and weight; `siegeGear.test.ts` must get the same.
- `siegeLive.fixture.json` is main's server at d7719a78 (step 6 as released).
- **Cost.** Step 5's table below says 32 people, but a match seats 24: it was 24 soldiers and 8 pages without one. Measured anew with a real 32 (the cap lifted in the measuring script only), processor time, median / 95%, main at 7593d2ee to step 6:
  a step 0.33 / 0.45 to 0.35 / 0.47 ms, all views 1.13 / 1.50 to 1.15 / 1.56 ms, an update 727 / 1428 to 736 / 1437 bytes. With 16 bots besides: 0.65 / 0.80 to 0.66 / 0.81, 1.40 / 1.83 to 1.39 / 1.76, 906 / 1632 to 915 / 1641. Ten of the 32
  invisible, six sensors and eight scopes up cost no more: 0.34 / 0.44, 0.83 / 1.06, 478 / 846. All on this Mac. **Not measured on a Pi.**

## Step 5 as built (2027-01-02)
- **Each match has its own copy of the map's cells** (`SiegeMap.match`): a turret takes one cell that stops feet only, a barricade two that stop feet, and end shots that low cover would stop. Whatever sees, walks or shoots asks that copy.
  Nothing built hides anybody, so the sight tables stay shared.
  The copy also has its own queue of bots' ways. Until step 5 all matches in a process shared one, first come first served: five ways asked for by one match were enough to leave another's medic standing for 6 s.
- **B1, no way closed:** `SiegeMap.cuts` keeps the floor as one large number, a bit a cell, and spreads from one neighbour of the new thing until it has met the others. That is exact and bounded, so it needs no search over several steps. (Since then spread over steps when need be: see "Ways".)
- **Bots' ways** are still worked out on the bare map (how, see "Ways"). A bot looks 5 steps ahead for something built that it can see, and searches 9 cells each way for a way round, 5 times a second at most.
- **On the wire:** `q` is what is built, when it came into view or changed: `[id, kind, x, y, facing, your side's, built %, health %]`; of an enemy's only 100, 50 or 20 health. `y` is what is gone, as soon as you see the place. `w` has the
  turrets and barricades on you, `me` one more number (the wait of the guns put away), `p` can say `["no", why]`. From the page: `{act: "place", what, x, y}`, checked again on the server.
- **The live release's updates:** `siegeLive.fixture.json` holds what step 4's server told a player for 9 s, recorded from its own code, and `siegeLive.test.ts` plays it with the new page. **Record it again before changing updates in the next step**
  (`arcade/tools/siege_live_record.py` says how).
- **Cost,** the same scene as before, step 4 to step 5, median / 95%: a step with 32 people 0.22 / 0.30 ms to 0.25 / 0.34; with 16 bots besides 0.50 / 0.78 to 0.53 / 0.61. Building all views once 0.68 / 0.92 to 0.72 / 1.00 (with bots
  0.87 / 1.13 to 0.86 / 1.11). An update 573 / 1235 bytes to 575 / 1237. With 24 turrets and 24 barricades in that one hall: step 0.35 / 0.47, views 1.00 / 1.26, update 814 / 1558 bytes; with 16 bots besides 0.85 / 1.39, 1.27 / 1.55 and 1042 / 1774.
  Real matches with 24 bots and 3 flags, processor time a step: median 0.68 to 0.31 ms, 99% 1.47 to 0.67 ms.
  One whole way for a bot 8.8 ms to 1.6 ms. All on this Mac. **Not measured on a Pi.**

## Step 4 as built (2027-01-02)
- **Who decides:** the server, as before. `siege_gear.py` holds what somebody has, `siege_field.py` blasts and healing. The page predicts its own shots, changes of gun and throws with the same
  step (`siege_move.py` and `siegeMoveLogic.ts`, kept alike by `siegeMove.fixture.json`); spread comes from the input's number, so both know where each pellet goes.
- **On the wire:** `me` has ten more numbers, `w` (what you have) goes out only when it changed, `p` is money for deeds. An enemy's row tells class, gun in hand and armour, all of which you can see, and never
  health, money, ammo or weight. Grenades are rows of `b`. The page sends buying, wearing, leaving behind and class as messages of their own.
- **Cost,** same scripted scene on this Mac before and after step 4, median / 95%: a step with 32 people 0.22 / 0.28 ms to 0.22 / 0.30; with 16 bots besides 0.47 / 0.57 to 0.50 / 0.78. Building all
  views once 0.67 / 0.94 to 0.68 / 0.92 (with bots 0.86 / 1.11 to 0.87 / 1.13). An update 520 / 1177 bytes to 573 / 1235 (with bots 662 / 1337 to 721 / 1400). **Not measured on a Pi:** G1 is still to be run.
- **Errors are counted:** `arcade_crashed_rooms_total` and `arcade_dropped_messages_total` per game, both on the "Nexin load" dashboard.

## Step 3 as built: the page (2027-01-02)

- **Download:** `main.ts` takes `games/siege.ts` through `lazyGame.ts`; its code (`assets/siege-*.js`, 45 KB packed), art, map and sounds are out of
  `/preload.json` (`siegeFiles.ts`). Updates that come before the code and the map are kept and played after; the server waits after 8.
- **Time:** fixed steps of 1/30 s. Your soldier (`siegeWorld.ts` `Me`) uses the shared step at once; an update puts him where the server had him
  after input `a` and walks the later inputs again. A difference fades in 0.1 s; over 3 m he jumps.
- **The others** are carried on along their way for at most 7 steps (233 ms, P2), since a shot you fire now meets them where the server has them by then. Others'
  shots fly double speed until they have caught up with your time. How far ahead that is, is averaged, so messages that come in fits and starts move
  nobody. Against bots, which turn and dodge all the time, an update moves an enemy by 0.3 m (100 ms of ping) to 0.4 m (190 ms) in the middle and 0.6
  to 1.4 m at worst (95%), spread over 0.1 s.
- **Hits** are the server's word. A shot that touches somebody on the page is hidden for up to 0.4 s until it says what came of it.
- **Last seen:** who isn't told of any more stays where he was, in the shade, until that place is seen to be empty or he dies. The shade is the
  server's own line of sight, worked out on the page (`siegeSight.ts`, fixture `sights`).
- **Measured** (Mac, Chrome without a window, 12 soldiers): 60 frames a second at 1280x720 and 1920x1080, page work 0.5 ms a frame (95%: 1.0),
  75 draw calls, 200k triangles at most; corrections of your own place at 100 ms of ping under 1 mm (95%), 0.27 m at worst. Server step 0.3 to 0.6 ms (95%:
  1.1) with 11 bots, 1.3 ms (95%: 2.9) with 12 people and 12 bots while 12 pages were drawn on the same machine; an update 0.04 ms.
- **What step 3 adds to the load test's engine** (same scripted scene on this Mac, `2a44632c` against step 3, median / 95%): building all views once takes 0.63 / 0.88 ms at 32 people
  (was 0.63 / 0.83) and 0.19 / 0.28 at 12 (0.19 / 0.27); an update is 2% smaller in the middle and 10 to 14% larger at the 95%; a step 0.20 / 0.26 ms (0.18 / 0.23), with 16 bots
  0.45 / 0.55 (0.38 / 0.45). Writing to sockets isn't in it, and G1 wasn't run again on a Pi.
- **A page that is away** (hidden, or a hiccup) gets no updates after 8 without an answer, but always the start, the end and what follows it (`room.py _send_text`:
  only updates during play may be left out). Kills are kept for the whole match, so its next update has all it missed.
- **One page a player** (`ONE_PAGE`): a new one ends the older (`{"type": "replaced"}`), which never asks its way back in by itself.
- **Hits** name who was hit only to those who can see them.
- **Reload and restart** (`--again`): a reload goes to the launcher's `/rejoin`, and a new ticket gives the same soldier in the same match. An update leaves running matches on
  the old version (`docs/deploys.md`); a server that dies takes its match with it: the page stops, says "Connection lost" in the top bar and links back.
- **Play tests:** `scripts/siege-play.mjs --look | --win | --limit | --again | --tabs | --full`, local only: its browser can't reach any other machine. Not tested: a weak graphics chip, real distance and loss.
- **Watchers** get no soldiers, as V9 asks: only the map, the flags and the scores.

## Requirements for the dropship (7b) and the larger map with minerals (7c), cto 2027-01-02

Measured on the Mac on step 7's code, with Cinder Basin laid 2x2 as a stand-in for 200 x 200 m. A Pi takes about 2.5 times as long (estimate).
From 100 to 200 m: one full way 27 -> 108 steps (3.6 s), one after the other, so 16 bots at once would wait up to 58 s; kept ways 3.2 -> 12.8 MB; neighbour table 2.6 -> 10.8 MB;
map load 25 -> 103 ms; `match()` 1.6 -> 6.6 ms; `cuts` 0.06 -> 3.3 ms; map file 13.1 -> 49.5 KB (gzip 3.5 -> 8.4). A sight field stays at 0.26 ms and 1.6 KB.

**7b, on today's map**
1. The ship is its own small map with its own `Field`, not a far-off place on the battle map. A soldier is in exactly one field; moving is remove and add in one step.
2. Aboard, the page gets only ship rows, its own state, the public flags and scores; battle pages get "aboard" for a teammate, never a position. Test: two different battles with the same public state give byte-identical updates aboard, and the reverse.
3. Updates and inputs carry an area number; inputs from the other area are dropped, and the page clears its prediction and battle picture on a change. Built things are told after landing, within 8 KB an update.
4. 48 aboard: update p95 4 KB, most 8; step p95 12 ms on a Pi.
5. Landing point: 1 ms at most on the Mac. Look up enemies in the 4 m grid, draw a point by weight, then test sight for that one only and redraw if it fails. At most 4 choices a step.
6. You land exactly 30 steps after entering the pit; the point is chosen in the last 12 and sent only with the landing. The same message in every case: no reason, count or wait. The page never gets the list of points.
7. Shop: only aboard and alive. Orders carry a rising number; the server handles only numbers above the last, keeps it over a reconnect and tells it on joining. Selling removes the piece and pays in one call, only for paid pieces. Test: 10,000 random orders with repeats, old numbers, leaving and dying; money plus half the value never exceeds what was earned.

**Only in 7c**

8. Ways: a coarse graph of 4 m squares (each split into its connected floor parts) for the far part, the fine flood within 24 m. First direction within 0.5 s, 16 asked at once within 1 s; 400 cells a step; kept ways 4 MB a match; bots 2 ms median, 5 p95. Built and measured first.
9. Neighbour table 3 MB at most. `cuts` 1 ms at most on the Mac, spread over steps; the build waits for the answer.
10. 40 MB a match, flat over 20 min; no copy above 5 ms on a Pi in one step. Before release on a Pi with 32 people and 16 bots: step 6/12/25 ms, sending 7/10/15, loop delay p95 10. If it fails, one match a pod.
11. Map file 60 KB raw, 16 gzip; new hash, old files stay. Page: pieces of about 25 m, skipped out of view; 60,000 map triangles drawn, 150 draw calls, 1.5 s to build at 4x slowdown, no task over 200 ms.
12. Devices, piles and half-built things go like built things: only when in sight or changed. Own devices out of sight: place and fill in quarters, once a second. Enemies see that a device or pile is there, never an amount, its owner's load or carried weight. 1 device a place, 40 piles (near ones merge), 24 half-built. Update stays 2/4/8 KB, joining 48.
13. Minerals: whole units on the server, each in exactly one of place, device, pile, soldier, building or spent; the sum is checked in every test step. Pick up, drop and build are numbered orders as in 7. Two people after the last unit: one gets it. The full cost is taken once at the start; breaking or leaving never returns more than was paid. 10,000 random orders from 4 soldiers, with death, leaving and landing.
14. Bots know a mineral place from the map, but a device, pile or amount only from sight.

## Requirements for sight to the front, shared in a team (6c2), cto 2027-01-02

Measured on work/siege-6c a8efab23 with a prototype: 32 people in teams of 10/10/10/2, 16 bots, a loaded Mac. Not run in a browser or on a Pi (estimate: 2.5 times as long).
1. **Facing:** the newest one received (end of `s.queue`), not the one the step uses. In front: `dx*cos + dy*sin >= 0` is 180 degrees; the designer sets the angle. At 180 ms a turn shows about 250 ms later. The page shades the ground by the facing the server confirmed (`a`), so a place never looks empty before the server has looked there.
2. **Spinning:** a page that flips its facing every update would see all round. A separate sight facing, as `gaze` does: 180 degrees at once, refilled at 360 a second (design: eyes turn at most 460 a second; build that, if the spinning test holds). Aim and shots stay instant.
3. **Coming into view:** the first row carries the real places of the last 3 steps, only those in which he could be seen and was not invisible. In within 0.1 s, out within 0.2, then last seen. The server sends 10 degrees more on each side than the page shows.
4. **Shared sight:** once a step and team, a list of eyes (place, facing, box, field) and a memo of places asked. Sent if any eye sees it and it lies inside the viewer's own screen. Eyes: living members in the same field, bots, crews, the team's finished turrets. Dead, aboard or gone: no eyes from that very step. Shimmer stays personal; an invisible enemy comes through an ally only if a sensor finds him.
5. **Cost of all views in a step, median/p95 in a crowded base:** today 1.6/2.4 ms, front only 1.7/2.4, team 2.4/3.3; with 4 clouds 3.0/5.5, 2.5/3.8, 3.9/6.7. Required: at most 2.8/4.0 on the Mac with 4 clouds. Order: box, angle, wall table, smoke last; eyes with no cloud near the line first. Confirm on a Pi.
6. **Update:** crowded median 880 bytes, p95 1.6 KB, most 2.7 KB. The limits of 2/4/8 KB stay.
7. **Shots, built things:** the same test. Your own and your team's are always told. A hit on you keeps its direction, nothing more. Sounds of unseen enemies are not sent unless the design says which, then the direction in steps of 45 degrees and no number.
8. **Last seen:** the server says when the place is seen empty; the page can't work out its allies' boxes.
9. **Bots** use their team's eyes within their own screen, with the same turning limit, and look round now and then. Automatic turrets and sensors see all round; creatures get an angle of their own.
10. **One place:** `siege_sight.py` gets `Eyes.sees(x, y)` with walls, angle, box, scope and smoke; views, bots, turrets, sensors and creatures ask only that. A test fails if another file reads `field(...)` or `hidden(...)`.
11. **Tests:** changing an enemy behind everybody changes no byte; the same with an ally who just died, went aboard or left, and for an enemy an ally sees outside your screen; spinning, flipping every update, a flick of 180 degrees at 180 ms, smoke between one of two allies and the enemy.

## Requirements for the scope of 3 screens, 117 m (with 6f), cto 2027-01-02

Measured on work/siege-6c a8efab23 on a loaded Mac; the 200 m map is today's laid 2x2. 117 m is the far edge of the picture: the view's middle goes out up to 98 m (`SCOPE_M` 25 -> 98), and stays inside the map.
1. **Free lines** between two random places: 10-35 m 26-28%, 35-60 m 6-7%, 60-90 m 2%, 90-117 m about 1%. The far part is worth something only with long lanes in the map (7c).
2. **Lines of sight:** fields stay as they are; `siege_sight.Far` covers the whole map (10 KB a place, 40 at 200 m, 40 kept). One open line of 110 m takes 26 us.
3. **Cost:** at most 40 new lines a sniper and update: people, then built things, then shots; the rest waits for the next update and counts as not seen. 6 snipers add at most 1.5 ms (p95) to a step on the Mac. Never fill a whole window on the server.
4. **Moving the window:** by the server, never enlarged, 40 m/s (60 at most). Everything in it needs its own free line, smoke and the front angle too. The page shades what isn't confirmed. The blind 10 m stay.
5. **Page:** `SCOPE_M` in `siegeArtScope.ts` also sets `FAR`, the land beyond the edge: separate them, `FAR` stays 25. Shading at most 300 cells a frame, from the middle outward.
6. **Fairness:** looking back stays at 4 steps at any distance. Whoever is hit learns the direction, not the distance.
7. **Tests:** sweep at 40 m/s past walls with a hidden enemy behind each, no byte changes; 6 snipers within the limit, again on a Pi; scope at the edge and in a corner; a wall built on his line while he watches.

**Decided (2027-01-02, reversible):** the shot reaches as far as the scope sees, at the design's 26 m/s, although an enemy then sees it for less than the 0.72 s that every other shot gives him: it never kills anybody at full health, comes every 2.5 s, and misses whoever moves sideways. To be watched in matches.
It comes with 6f on today's map, since the owner wants snipers to see far off their screen; if point 3 isn't met by then, 6f ships with 35 m and this follows by itself.
