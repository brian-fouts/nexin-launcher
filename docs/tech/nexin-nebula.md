# Technical requirements: Nexin Nebula (v1 build)

Plan: [docs/arcade/nexin-nebula.md, "Plan v1"](../arcade/nexin-nebula.md#plan-v1-planned-2026-12-25), steps 1-8.
Owner: cto. Written 2026-12-25 (mode=plan). Every item is numbered and checkable; each build-candidate review marks the
items its step touches PASS/FAIL with evidence. Balance v1 stays the only source of game numbers.

**Read from the code at 7c73925c; nothing was benchmarked for this doc.** Baselines:
- All rooms of an arcade release share one asyncio thread. Pod: request 500m / 128Mi, limit 384Mi, no CPU limit,
  up to 3 live releases.
- Skimmer on a Pi 5: 12 ships + 200 bolts, tick median 1.13 ms, max 12.5 ms; 24 ships 2.45 / 11.1 ms (Mac 1.78 / 6.9).
  View 2.26 KB median. Round trip to the live site about 185 ms.
- Castle Squabble at maximum: 6.4-8.7 ms per 50 ms tick on a Pi 5.

**No new** endpoint, pod, image, database, DNS record, AWS resource, npm or pip dependency. Pod resources stay as they are.

## T: server tick (one room, always 12 ships)

T1 `TICK = 30`, `SEND_EVERY = 2` (views at 15 Hz). Fixed `dt`; no wall-clock reads in the simulation.
T2 `game.step`, 11-12 bots, every weapon in use, station under attack:

   | | Median | p95 | p99 | Max |
   |---|---|---|---|---|
   | Pi 5 (the gate) | ≤ 2.5 ms | ≤ 5 ms | ≤ 10 ms | ≤ 20 ms |
   | Dev Mac | ≤ 1.2 ms | ≤ 2.5 ms | ≤ 4 ms | ≤ 10 ms |

   These replace the plan's 2 ms average / 5 ms p95 on the Mac, which could take half of every tick on a Pi.
   - `test_nebula_tick_budget`: a seeded ≤ 600-tick fight, measured with `tests/timing.py`, asserts the Mac column times
     `perf_scale()` and prints it.
   - One Pi number at steps 3 and 5, before any deploy: run the pure-Python sim on a worker over ssh, ≤ 1 min, in a temp
     folder that is removed afterwards. Record both numbers in the commit message.
T3 Sending to 12 sockets: ≤ 8 ms p95 on a Pi; one `view()` plus its JSON ≤ 0.3 ms median on the Mac.
T4 Capacity these give: a full 12-person match uses about 0.17 of a core, so three of them plus a maximum Castle stay near
   0.7 of the one core. Live gate (step 8): `arcade_loop_lag_seconds` p95 < 10 ms with a Nebula match running.
T5 Bots are incremental:
   - each bot decides every 6 ticks (5 Hz), staggered by ship slot, with ≤ 2 decisions per tick; between decisions it only
     steers and aims (O(1));
   - open space needs no path search: none is added;
   - who-sees-whom is one shared pair table per view tick (≤ 66 pairs), reused by the bots and by `view()`;
   - shop choices run only while docked, at most once a second per bot.
T6 Bot brains run through a method called `_bot` on the game object. `metrics.BotTimer` wraps only `_bot`, `_brain` and
   `creature_ai`; code in `nebula_bots.py` called any other way would not show in `arcade_bot_seconds`.
T7 Live shots ≤ 96 per room. By Balance v1 the real peak is about 55 (12 needle guns at 4.1 shots each, plus arm guns). A
   test computes the peak from `nebula_data.py` and fails above 96, so no shot is ever dropped in play.
T8 Shot collision is a swept segment in the target's frame (relative velocity over the tick), after a cheap distance reject.
   A railgun shot covers 80 px a tick, so a point test would miss. A beam is one ray per tick.
T9 Room memory ≤ 10 MB (tracemalloc). At most 64 saved ships of people who left, oldest dropped first.

## N: network and views

N1 View size, compact JSON per person: median ≤ 2 KB, p95 ≤ 4 KB, ≤ 6 KB with 12 ships and 96 shots in one box. Average
   ≤ 40 KB/s per person. Unchanging data (weapons, prices, map) goes once in `static`.
N2 Client messages: ≤ 20 per second while aiming, ≤ 25 per second in total, changes merged. The socket limiter allows 30
   per second and closes a connection that keeps exceeding it. At least 2 messages per second while playing.
N3 Input is `{seq, mx, my, aim, dist, fire, press, aspect}`:
   - the server keeps the newest `seq` and echoes it with `at`, the number of ticks it has applied it;
   - `press` counts fire presses, so a click that starts and ends between two ticks still fires or sets off a missile;
   - with no message for 1.5 s, thrust and fire go to zero.
N4 Positions and velocities of your own ship: 2 decimals. Others: whole px and px/s. Round first, then normalize:
   `round(5999.97, 1)` is 6000.0, which is not a valid position.
N5 Ship rows carry a `life` number that changes at every launch, and the thrust direction (visible as the engine flame).
N7 **Names of the hulls, guns and blasts** (Release 3). Ids are the keys of `CLASSES` and `WEAPONS` in `nebula_data.py`, the same everywhere:
   `scout interceptor fighter gunship frigate dreadnought` and `light needle laser focus cannon rail plasma charged missile remote siege shock`,
   plus `arm` for the station's guns.
   - *Once, in `stat`* (`front()`): `classes[id] = {name, hull, armor, thrust, top, r, guns: [base, upgraded], price}` and `weapons[id] = {name, kind, dmg, rate,
     speed, range, r, price}` plus, where it applies, `blast, charge, accel, top, remote, station, shove, heat, heat_max, streak, through`. `kind`: bolt, beam, shell,
     missile. With the hulls off neither holds a new id. The page's copies: `nebulaGarageRules.json` = live, `nebulaFullRules.json` = all hulls and guns.
   - *Ship row* (`ships`): `[id, x, y, vx, vy, thrust direction in degrees or null, hull level 0-6, life, flags, class, engine, shield, repair bot, upgraded gun 0/1,
     charge 0-4]`. `class` is the place in `Object.keys(stat.classes)`; its gun is `guns[upgraded]`. `charge` is the railgun's or charged plasma's charge, and for the
     focusing beam its heat. `me` has `cls` and `gun` as ids and `ch`, the exact charge 0..1.
   - *Shot row* (`shots`): `[id, gun, team, x, y, direction in radians, speed]`, for `charged` then its hit radius (it grows with the charge), and for your own the `seq`
     that fired it. The aimed distance is not sent. A missile's `speed` is its speed now; it speeds up by `accel` to `top`.
   - *Beam* (`beams`): `[shooter or -1 when off the view, x, y, x2, y2, gun, team, 1 = something stopped it there]`. 0: it ended at its range or the view's edge.
   - *Events* (`fx`): `{k: "blast", x, y, w, r, tm}`: the middle, the gun, the true radius (smaller for a small charge) and the shooter's team. It comes for every burst: on a ship,
     on the station, at the aimed distance of a shell without a hit, and when a click sets off the warhead. A missile that reaches its range without a hit ends without
     one, and so does a shot a dock's ring stops (`ward`). `{k: "hit", x, y, w, sh?}` is for shots without a blast only. No time: it happened in the view it comes with.
   - *Which hulls are on*: `SWITCHES["hulls"]` is False, True (all five, from Release 3) or a list such as `("dreadnought",)`. The server sells, sends and gives bots only those;
     the `class` in a ship's row counts the classes in this match's `stat`, not all six.
   - *Testing with hulls on*: `arcade-frontend/scripts/nebula-hulls.mjs`, on this machine only. Its server (`arcade/tools/nebula_rehearsal.py`, which nothing live
     loads) turns the hulls on, pays more gold a second and keeps a ledger of what each person's ship should hold; `nebula-garage.mjs` checks the gold against it.
   - *Paying in*: `{act: "pay", item}` puts all whole gold you carry towards a hull or its better gun (parts can't be paid in parts), only where you may shop and
     only with the hulls on. `me.paid = {id: gold}` when there is any; what is left to pay is `price - paid`. Enough gold buys the item. `{act: "buy", item}` stays all
     or nothing, and takes the paid gold into account. News to you: `{k: "bought", item, paid}`; without `paid` the item is yours. It is part of the ship's saved record.
   - *Shove*: no event of its own. Pushed ships show it in their next `vx, vy`; draw the wave from the blast (`weapons.shock.shove`).

## V: what a client may know (server side, never hidden by the client)

V1 Enemy ships, shots, blasts and sounds go to a viewer only inside their own view box: 800,000 px² at their aspect
   (clamped 0.5 to 3.0, changed at most once every 5 s, as in Skimmer), centred on their ship, plus a 128 px margin that
   covers prediction (442 px/s x 250 ms). All tests measure the shortest way round.
V2 Enemy rows never hold: exact health, gold, bounty, aim angle, cooldown, repair timers or anything about a ship outside the
   box. Health is a 0-6 level (0-4 in release 1; the page scales by `hpLevels`). Bots still judge it in four steps. Charge shows only as the visible effect. Also visible, once gold is on: the parts on the hull, a working
   repair bot (flag 4) and that a shield took a shot (`sh` on its spark). Bounties in the scoreboard are read once a second.
V3 Teammates and your team's docks: always. No minimap entry for an enemy that is not on screen.
V4 The station is sent from a per-viewer last-seen copy (owner, arms, orb, health level, capture progress), never from live
   state. Exceptions: the gaining and losing team's news, and what your own team earns.
V5 Kill and score lines carry names and ship ids only, no position. A message meant for one player uses `to`.
V6 `summary()` only after the end. Watchers get the view box around the station and no off-screen ships: a second browser
   tab watching the match must not show a player where enemies are.
V7 Tests: one per kind (ship, shot, blast, sound, station change, kill line, minimap, watcher), each also across a seam and
   a corner. Moving an unseen enemy changes no byte of the viewer's view, and no bot decision.

## S: server authority and input

S1 Everything in N3 is checked with `num()` style helpers: finite numbers only, thrust clamped to -1..1, `dist` clamped to
   the weapon's range, `seq` and `press` whole numbers in 0..2^31. Junk never raises.
S2 **Buying:** the message holds an item id only. The server checks: known id, alive, docked (own dock ring, or own station
   deck when quiet), no result yet, earlier step owned, enough gold. Price and new gold are the server's. The check and the
   payment are one step; 100 buys in one tick can't overspend. One helper decides "can shop" for the rule and for the view.
S3 **Gold** exists only on the server and is sent only to its owner. No message can set it.
S4 **Class:** a swap needs an owned hull and S2's docked check, at most one per 0.5 s. It keeps the health share, the
   remaining cooldown, and the shield and repair timers; it clears a charge. Swapping can't reload a gun or heal.
S5 **Fire rate and charge:** cooldowns and charge time count server ticks from the tick the button was accepted. The client
   never sends a charge level. Release fires with what the server counted. 100 fire messages in one tick = one shot.
S6 **Aim:** one aim is applied per tick, the newest. There is no turn-rate cap: a flick followed by a click must go where it
   was aimed (owner). A streak or beam bonus resets when the target changes, so sweeping gains nothing.
S7 A shot's origin and direction come from the server's ship position and the accepted aim, never from the client.
S8 Settings are validated on the server against the schema and fall back to the defaults: teams 2/3/4, kill limit 20-300 and
   minutes 5-60, any whole number, kept as typed, bot skill.
S9 Names are drawn with `textContent` or canvas text only. No IPs, ports, hostnames, identity ids or tracebacks in any
   message.

## J: joining, seats and the lobby

**Verdict on the plan's change: right idea, not complete.** `roster="unlocked"` in the arcade is safe and the SDK already
supports it. Three things are missing: a lobby player who never shows up holds a seat for the whole match, a leaver is
offered "Join" on a full match, and the room's player list grows forever.

J1 `GameSpec.roster` defaults to `"locked"`; only Nebula sets `"unlocked"` (with `roster_locked=False`). `nexin.build` passes
   it on. A test asserts every other game still registers `"locked"`.
J2 **No change in `sdk/python`.** With `"unlocked"`, `disconnect` already drops the leaver from the roster and `join` already
   counts connected people. An SDK change would rebuild and restart Checkers, Tower Defense and Hold'em; Checkers has no
   draining release, so its running games would end.
J3 Matchmaker, `registry.seats_taken`: for a server registered `"unlocked"`, a lineup person holds a seat only while they are
   on the reported roster **and** the session is under 60 s old (`LINEUP_HOLD_SECONDS`). Connected people and unused
   tickets count as today. For `"locked"` servers the line stays exactly as it is.
J4 Matchmaker, `actions_for`: for `"unlocked"` servers `drop_in_leaver` also needs a free seat; otherwise a no-show or a
   leaver sees "Join" on a full match and gets an error.
J5 Matchmaker, `check_player_ticket`: for `"unlocked"` servers the "already on the roster" shortcut applies only to someone
   connected. Others go through the seat count and get the 60 s ticket hold.
J6 The final check stays in the SDK's `join` (connected people < 12), so two people racing for the last seat can't both get it.
J7 `room.py`, unlocked games only, while loading or playing: when a person's last socket closes, remove them from
   `Room.order`; add them back on return. `room_view()["players"]` never has more than 12 names. After the end the list
   stays, for results and rematch.
J7a Leaving the page by any way (another address, the Launcher link, the back button, a closed tab) closes the socket on
   `pagehide`; Chrome would keep it open for a page it may show again. The Launcher link first sends `{"act": "leave"}`: then the
   seat is free at once, otherwise after `D.RELOAD` (10 s; the server can't tell a closed tab from a reload). Shown again by the
   back button, the page loads anew. A load without a ticket goes through the launcher's `/rejoin/<id>` like a fixed-roster game
   (rejoin.md R1, `may_return`) and gets the same ship back, or its saved one.
J8 Lobby layout: `{"teams": ["Players"], "seats": 12, "bots": "none"}`. The lineup then holds people only, and `begin()` fills
   the ships with bots.
J9 Ships are 12 fixed slots, separate from player ids. A slot is a seat: `Ship.pid` is its person, None = a bot. **No bot code
   ever runs for a seat with a person in it or for a person's record** (owner, a hard rule; `test_nebula_people.py`). A joiner
   takes a bot's seat and never its ship. Only when no bot has a seat, that of whoever's line broke longest ago (the SDK hands
   that seat out at once, J2), whose ship then leaves with them. The team comes only from the owner's rule (fewest people, then
   fewest kills, then random). `_leave` saves a person's record, `_sit` puts the next pilot with a ship of their own in the dock.
J10 Lobby people who haven't arrived are bots for every rule ("fewest players" counts connected people only).
J11 Whoever is idle or loading has a ship nobody flies: no thrust, aim, shot, purchase or launch. Leaving clears held thrust, fire
   and charge; what was already done (a shell in the air, gold paid in) just finishes. A record saved within `KILL_CREDIT` of a hit
   counts as a death (gold, streak, deaths; no kill, score or bounty for anyone). `Ship.wait` keeps what is left of a respawn, or 5 s for whoever left in
   flight; `_sit` starts them `dead` for that long, so the page counts down as after a death.
J11a **The start** (`_shut` in `nebula.py`): while the docks are shut `Game.t` stays 0 and only people are stepped (input age,
   reloads, swaps, view shape), so an all-bot match is the same to the last digit as before. The view's `t` is the page's clock and does run
   (`t` + `held`); `held` is how much of it wasn't the match, `docks` = [seconds left, pilots not ready, are you ready]. `me.wait`
   is 1 unless your own press would open the docks, so no page, a release 3 one included, shows a launch that isn't
   allowed; such an older page counts a held key as let go and must press again once they are open. Browser check:
   `scripts/nebula-start.mjs`.
J11b **No press is lost.** Every input says `go`: how often thrust was pressed for this ship (`life`), 0 on a new page and a new
   ship. A higher `go` than the last one heard is a fresh press, whichever message brings it and also when the key is up again: it
   makes you ready and launches within `PRESS_BUFFER`. So lost, late and swapped messages don't matter. A new page starts `loose`
   (it only holds keys pressed on it); only a key held on from the last ship has to come up first. The room lets keys (no
   acts) through while loading for a game with `LOADING_KEYS`, only Nebula; `earlyKeys.ts` plays back keys pressed before the
   game's page listens. A key held since before the page (a rematch) counts through its repeats, only while the docks are shut.
   What went wrong before: a ship had to hear "no key" first, and that first message was dropped because the room was still
   loading. Checks: `test_nebula_press.py`, `scripts/nebula-press.mjs` (54 starts at a 190 ms ping).
J11c **Storage a browser blocks** (every arcade game): only `arcade-frontend/src/storage.ts` touches it, and it never throws; the game
   starts with default settings. Without it a reload doesn't go back in by itself (nothing would stop a loop of hops) but says so.
   Check: `scripts/nebula-storage.mjs`, all twelve games under Chrome's own block.
J12 **During the deploy:** running matches and locked games are safe.

   | Matchmaker | Arcade release | Result |
   |---|---|---|
   | new | old, draining | registers `"locked"`: same code path as today |
   | old | new | Nebula's lobby seats stay held: fewer free seats, no error |
   | restarted | any | sessions come back with the next heartbeat; the 60 s hold starts again |

   As with every matchmaker deploy, open lobbies that haven't started are lost.
J13 Tests: registry tests for J3-J5 for both roster kinds; the existing `test_v2_lobby_dropin.py`, `test_v2_lobby_launch.py`,
   `test_rejoin.py` and `test_sdk.py` pass unchanged; 30 people in turn through one real `GameServer` + `Room`; a no-show's
   seat is free after 60 s; two people race for the last seat.

## P: wrapping and prediction (client)

**Verdict: wrapping by the shortest difference is right. "Others are blended" is the flaw.** Blending draws enemies about
110 ms plus half a round trip in the past, while your own ship is drawn ahead. At 185 ms round trip a Scout is then drawn
50 to 100 px from where the server tests the hit, with a hull radius of 12. People would miss with beams and railguns
where bots hit. Momentum makes the fix cheap.

P1 **One timeline.** Other ships are drawn at the same moment as your predicted ship: from the newest view, run the shared
   flight step forward with their velocity and thrust direction, at most 250 ms, then hold. Corrections fade over 100 ms.
   Expected error after a full reversal in a base Scout: ≤ 17 px at 200 ms, 0 while its thrust is unchanged. Shots use the
   same timeline.
P2 Test: with 200 ms round trip, a ship thrusting steadily is drawn ≤ 3 px from the server's position at hit time.
P3 Your own ship: server position and velocity, then replay of exactly the ticks not yet applied, from `seq` and `at` (N3),
   at most 10. Thrust, top speed and friction for the replay come from the view, so a purchase can't desync it.
P4 Don't reuse Skimmer's `OwnPredictor` as it is: its stop-on-release and settle rules (`rest`, `soft`, `SETTLE_PXS`) are
   wrong with momentum. Take only the history and round-trip parts.
P5 Shoves reach 320 px/s, which is 64 px at 200 ms: exactly Skimmer's snap limit. Here gaps up to 160 px fade over 150 ms.
   Only a new `life` number or a gap above 160 px snaps.
P6 A changed `life` is never blended or faded: a ship that dies and launches must not slide 1,500 px across the map. The
   same holds for a hull that enters the view box.
P7 Wrap helper, same results in Python and TypeScript from one shared fixture:
   - positions in [0, 6000); differences in [-3000, 3000), so the exact tie between two docks has one answer;
   - Python's `-1e-17 % 6000` gives 6000.0 and JavaScript's `%` keeps the sign: both must return 0 or a valid position;
   - the fixture holds both seams, all four corners, the ±3000 ties, tiny negatives and multi-lap values;
   - `nebula*` code never calls `lerp`, `blendById`, `dist`, `seg_circle_hit` or `Sightings.guess` on raw positions. A
     source scan enforces it.
P8 Draw everything at `camera + shortest difference`. Background tile sizes divide `6000 x parallax`. Test: crossing a seam
   moves no drawn object or background pixel more than one frame of flight.
P9 Your own shot appears at once at the predicted muzzle and adopts the server's shot with the same `seq`: one shot drawn,
   no jump above 4 px.
P11 **The big hulls' guns** (Release 3; `nebulaPredict.ts`, `nebulaGuns.ts`). Your own shots follow the server's rules without waiting
   for it: a shell bursts at the distance you aimed, a missile speeds up, a charge fires what it has when you let go (a railgun
   only full), a click sets off a warhead under way, a beam burns while you hold. Beams, yours and others', are cut on this
   screen by what they meet on it. A blast shown early is moved to the server's place and radius when its `blast` event comes;
   the event never starts a second one. The aim's distance is sent when only that changes, for shells alone.
P12 **No art, no hull.** `HULL_ART` (nebulaModels.ts) lists the finished hulls. Another hull is never drawn, nor its shots, blasts,
   beams or wreck. The shop's row offers a hull only when `NEBULA_SHOP_KEYS` also holds its picture and its better gun's.
   The server doesn't read this list: a server that sells or flies an unfinished hull has invisible ships, so `SWITCHES["hulls"]`
   may name finished hulls only (N7).
   All five hulls are finished, so release 3 switches them all on.
P13 **Sounds that last** (Release 3; `nebula.ts`). Each kind of beam has one running sound (`NEBULA_LOOPS`), as loud as the loudest beam of
   that kind on your screen: yours in full, another's softer the further off it is; the focusing one goes from half to all of its level with its heat.
   A charge (plasma gun or railgun) is one sound of the group `neb_charge`, cut (`stopGroup` in `audio.ts`) when the charge ends early. All of them are quiet within a second of
   the results or a lost connection, and at once in a hidden tab; yours also when your ship dies. A charge held while the tab is hidden is dropped on the page:
   the server fires or loses it by its own rules.
P15 **Hits and the gun tile.** `Spark.w` is the gun: a cannon shell knocks chips off, a rail shot leaves its hole in each ship it went through. A hit
   the page only hears of from the server has no direction, so a rail shot's is then an ordinary spark. While your warhead can be set off the gun tile
   shows the blast (`burst`).
P16 **The shop at every window size.** From 1024 x 600 to 1920 x 1080 every tile is in sight without scrolling: where a row a group has no room
   (windows up to about 700 px high) the groups stand beside each other (`besideWhenLow`, `shopDefLayout`). Any game's popover that still finds no room
   scrolls inside; none ever has no width (`shopSizes.test.ts`). In a browser: `node scripts/nebula-shop-sizes.mjs <out>`, about 20 s.
P14 **Both steerings are one thrust.** `point()` turns the held keys into the thrust on the map for this moment's aim before it is sent, predicted or
   drawn, so hulls, guns, charges and beams know nothing of the option. Tested for all hulls, bare and with the best engine.
P10 Prediction and drawing positions: ≤ 1 ms per frame at 4x CPU slowdown, no per-frame allocation.

## F: frame budget and art limits

Gate: Chrome, 1920x1080, CPU slowed 4x, 10 s of the heaviest 12-ship fight at the station: median ≥ 30 fps, p95 ≤ 33 ms.
On an unthrottled laptop: 60 fps.

| Part of a frame (at 4x) | Limit |
|---|---|
| Network, prediction, game logic | ≤ 4 ms |
| Ship poses, damage and upgrade looks | ≤ 3 ms |
| Particles, blasts, trails | ≤ 3 ms |
| Render submit | ≤ 8 ms |
| HUD, minimap, DOM | ≤ 2 ms |

F1 Draw calls ≤ 120 in that fight (plan: 150): ships ≤ 4 each, station ≤ 16, docks ≤ 4 each, background ≤ 4, all shots and
   particles instanced in ≤ 12.
   Release 3: all new shots, beams and blasts add ≤ 4 calls, the second effects atlas included (Release 2's maximum: 64).
F2 Triangles on screen ≤ 150k (Release 2's artificial maximum: 145.8k), station ≤ 40k in any state, dock ≤ 12k. Release 3:
   - every hull ≤ 6.3k with everything on: damaged, gun, engine, shield and bots at step 3 (the Scout today: about 6.3k);
   - the engine, shield and bot parts are reused (3.4k), which leaves for the hull with its damage and guns: Interceptor and
     Fighter ≤ 2.5k, Gunship, Missile frigate and Dreadnought ≤ 2.9k. Every copy drawn counts (the Dreadnought's four engines
     and twelve shield studs: about 3.1k once slimmed, so about 6.0k in all);
   - break-up pieces ≤ 4k per ship, all together;
   - no far version: the zoom is fixed. For more detail, cut the station deck from 20.8k to 14k: about 550 more per ship.
F3 Textures: Scout and parts ≤ 512² each, the five other hulls together one shared 1024² set of 5 maps (≤ 700 KB), station
   ≤ 2048², dock ≤ 1024², effects atlas ≤ 1024² plus, in Release 3, a second of ≤ 1024 x 1024, background ≤ 3 layers of
   ≤ 2048². GPU texture memory ≤ 128 MiB with mipmaps (counted from the file sizes in pixels: about 94 in Release 2, about 82
   with the lighter art, about 114 with the shared set and the second effects atlas at full size). Team colour is a material tint or one mask, not four texture sets.
F4 Lights: one directional and one ambient. No shadow maps, no point lights; blasts and engines are emissive or additive.
F5 Particles pooled: at most 600 quads in play; at most 900 per batch in the artificial maximum. Heap growth ≤ 2 MB over the 10 s fight.
F6 Pixel ratio capped at 2. All materials and blast effects are warmed up before "loaded" is sent: no hitch at the first
   siege blast.
F7 First visit ≤ 6 MB, sounds included; the five other hulls count. Arcade image growth ≤ 12 MB.
   - Models and textures together ≤ 4.4 MB from Release 3 (3 MB before). The limit in `nebulaArt.test.ts` moves when the first
     hull needs it.
   - New in Release 3: model ≤ 100 KB per hull, all effects ≤ 250 KB (second atlas included), all sounds ≤ 300 KB, and pictures
     ≤ 150 KB. That counts only what Release 3 adds to what one player loads: the shared pictures plus their own team's sheet,
     not all four teams' and not what Release 2 already had.
   - The 4.4 MB test counts every file in `art-textures/nebula` and `models/nebula`, so shared pictures there count. The team
     sheets in `sprites/nexin-nebula-<team>` don't: all four count towards the 12 MB image growth.
   - The page loads the big hulls' models, textures and effects (366 KB with the Dreadnought) even with `hulls` off. That is fine
     while this art first ships as Release 3; an earlier release must load it only when the server's `classes` include a big hull.
   - First place to save: the station deck's textures (634 KB).
F8 The HUD writes to the DOM only when a value changes: 0 writes over 100 steady views. The minimap redraws at ≤ 15 Hz.

## L: life records

L1 One record per launch-to-death, from the same timer as the kill reward. If the pilot changed (person and bot), the life
   isn't in the histogram; it is counted apart.
L2 Prometheus:
   - `arcade_life_seconds{game, ship_class, pilot}`: bounds 10, 20, 30, 45, 60, 90, 120, 180, 300, 600;
   - `arcade_life_cut_total{game, reason}`: reason is `match_end` or `pilot_change`;
   - `ship_class` (6 values) and `pilot` (`person`, `bot`) come from server constants. Never a name, id, team, session or
     client text. That is 12 label sets, about 170 series per release and 500 with three live: fine.
   - `ship_class` is the class at death.
L3 `MATCHLOG`: one line ≤ 4 KB, however long the match (a 60-minute match can have over 1,000 lives, and the container log
   splits lines at 16 KB). Per class and pilot: count, median, share between 30 s and 3 min, bucket counts. No raw list, no
   names, no ids.
L4 The histogram is the lasting record (15 days). Log lines go when a drained release is removed, so the check after 10 real
   matches reads Prometheus.
L5 Logging on abandon is opt-in per game (`LOG_ABANDONED = True`, Nebula only) and marked `"end": "abandoned"`; Castle and Chonk
   records stay as they are. It runs on the room's loop, once per match, never from `closed_by_matchmaker` (another thread).

## C: credentials and release (step 8)

**Verdict: the route is right, and merging first does break the deploy for every service.** `ensure_arcade_env` runs before
anything is applied, and with `NEXIN_SECRETS_FIXED=1` a missing name stops `apply.sh`. By then `deploy.sh` has already
pushed the commit with the new image tags. Nothing rolls out, the old versions keep serving, and every later pipeline
fails the same way until `apply.sh` has run from the Mac.

C1 Before the run: the branch contains the newest origin/main (including its last "Deploy" commit), no pipeline is building or
   deploying, and `git diff origin/main -- infra/k8s` shows only the `ARCADE_GAMES` line and its tests. Otherwise the run
   would apply older images or unreviewed manifests. Check origin/main again right before the real run.
C2 `DRY_RUN=1` is not read-only: it already writes the new id and secret into the main checkout's `arcade.env`. That is
   harmless (a later run keeps them), but expect it.
C3 "configured" proves nothing (2026-12-31): every Secret, `game-backend` and `build-docker` always say it. Gate on `kubectl diff` of
   `render_secrets` (print object and key names only) and of `kubectl kustomize infra/k8s`: no difference in the second, and in the
   first only `arcade-backend-secret` (the two new names) and `nexin-deploy` (`arcade.env`). Any other Secret or a
   Deployment means the Mac's files or the branch differ from the cluster: stop and report.
C4 `nexin-deploy` holds whole files. The names to look for are inside its `arcade.env` entry: decode it on the server and print
   the part before `=` only. If `circleci.env` is missing on the Mac, `apply.sh` silently skips this Secret, so this check
   decides.
C5 `arcade-backend-secret` may lose the two names again if any other deploy from main runs before the merge (it renders the
   old game list). That is fine: `nexin-deploy` keeps them and the merge's own deploy writes them back. Check C4 again
   right before merging.
C6 No value in any output, commit or report. The project's build logs are public.
C7 The game stays invisible until its server registers, so an early App in the matchmaker shows nothing to players.
C8 If the run is refused, stop before the merge and report. Don't merge and don't look for another way.
C9 The merge must rebuild exactly four services: arcade and matchmaker, backend and frontend. Check with `scripts/ci/plan.sh`; a
   fifth means J2 was broken.

## B: checks per step (each ≤ 1 minute)

| Step | Record |
|---|---|
| 1 | T7, T9, N1, V7, S tests, J13, P7, L tests; T2 on the Mac with scripted ships |
| 2, 4 | F2, F3, F7 as file tests; draw calls of each piece on the art page |
| 3 | T2 on Mac and Pi, T3, N1; P1-P6 and P8-P9; the frame gate with Scouts |
| 5 | the same with all classes and weapons, plus S2-S5 |
| 7 | the frame gate again; arcade, matchmaker and frontend suites on the merged tree |
| 8 | C1-C9; live: loop lag p95, tick p95, `kubectl top` ≤ 256Mi for arcade-backend |

The 10-minute bot match for the life check takes 20 s or more: it is a script run by hand, never a pytest that CI runs.
