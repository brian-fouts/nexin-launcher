# Castle Squabble

Lane auto-battler (genre: "Castle Fight"). Code: `arcade-backend/arcade/games/castle.py`,
`arcade-frontend/src/games/castle.ts`.

## What makes it fun

- **You're the general, not the soldier.** You never micro units: you pick buildings and they spawn armies that
  march and fight on their own. That leaves your head free to read the battle.
- **Counter-building.** A visible rock-paper-scissors table (magic shreds heavy armor, arrows shred light units,
  normal attacks beat medium armor, siege eats buildings). Seeing the enemy mass knights and answering with
  barracks and raiders is the core loop.
- **Economy vs army.** Every building raises your income; banks raise it a lot but fight nobody. Greed early,
  survive the push, out-scale late.
- **The clutch button.** One Rescue Strike per game, near your castle only. Firing it as their big push hits your
  gate swings games, and wasting it hurts.
- **Watching the clash.** Two blobs of little units meeting in the middle is satisfying even when you're losing.

## Rules (v1 defaults)

- 1-8 humans + bots, West vs East, auto-balanced; teammates share a build grid (5x12 behind each castle).
- Starting gold 300 (setting); income every 10 s = 20 + each building's income.
- Buildings: Orc War Camp (Orc Grunt), Centaur Grove (Centaur: melee, gallops in and kicks), Goblin Den (Goblin Raider), Minotaur Pen
  (Minotaur), Shaman Hut (Dark Shaman: the Menagerie's Nightshade, splash), Troll Quarry (Troll Boulder-Hurler, splash, prefers buildings), Arrow
  Tower, Healing Shrine, Bank. Sell for half. (2026-12-07, owner: "real towers and real monsters": the units are the
  art package's monsters, 3D and animated; the code keeps the old keys footman/archer/raider/knight/wizard/catapult.)
- Kill bounty goes to the owner of the killing unit's building; destroying a building pays a quarter of its cost.
  Feedback (owner 2026-12-11: "when you kill an enemy ... you should get gold. please create a feedback mechanism"):
  each kill that pays you floats a gold "+N" up from the body (razed building: a bigger one), plays a coin clink and
  makes the coin counter glow (`die`/`rubble` events carry `by` + `g`; `castleGold.ts`, `Hud.pulse`).
- Castles have 4000 HP and a defensive gun. Win: destroy the enemy castle; after 25 minutes, more castle HP wins.

## Units never go backwards (owner, 2026-12-11)

"Under no circumstances can monsters in castle fight go backwards. ever. they move towards the enemy castle, and engage
in combat with obstacles between them and the castle." Overrides every older rule that turned a unit around:

- Targets: a unit only picks an enemy unit, building, tower or castle that is ahead of it (or level, within the target's
  radius: 10 for a unit, half a cell for a building, CASTLE_R for the castle). An enemy that slips past is ignored.
- Defending home (RECALL_R): only units that still have the raider ahead of them (fresh spawns behind their castle)
  go for it; units out in the field march on.
- Movement: each tick a unit's x never moves toward its own side, whatever the goal (archer HOLD_BACK line, Harpy
  escort spot) or the push from crowded friends. An archer past its front line waits; a Harpy whose front fell back
  holds where it is.
- Tests: `arcade-backend/arcade/tests/test_castle_forward.py` (every unit, every tick, of two 6-minute bot matches).

## Fliers (owner, 2026-12-07)

"castle fight needs 2 types of flying characters with different kinds of attacks. one will be optimized to kill ground
(splash), one will be optimized to kill air. melee ground units cant attack air units but ranged ground units can"

- Dragon Roost (260 g) spawns a Fire Dragon (Menagerie fire dragon): flies, breathes fire with a 70-unit splash, full
  damage to ground units, x0.35 to fliers.
- Frost Aerie (220 g) spawns a Frost Dragon (Menagerie ice dragon): flies, long frost bolts, x2.5 to fliers, x0.3 to
  ground; it goes for fliers first.
- Melee ground units (reach 60 or less) can't target or hit fliers. Ranged ground units, towers, the castle gun and
  fliers can.


## Team size (owner, 2026-12-07)

"castle fight has 2 teams, but should support up to 10 players (5 per team). it should also be possible for it to be a
team of players vs a team of bots the same size"

- Up to 10 players, 5 a side (up to 9 bots). Each team shares its build area.
- Seats (owner: "a 4 player game will have either 1 player and 3 bots, 2 players and 2 bots, 3 players and 1 bot, or
  4 players and 0 bots. players may choose what side they are on ... if the host starts before the seats are full, just
  fill in the unfilled seats with bots"): launcher setting "Players" (2/4/6/8/10), two even sides. The session takes at
  most that many players (matchmaker + SDK read `seats`); each player picks West or East in the lobby (a side with a
  free seat); at the start every empty seat is a bot.

## Lobby: the host starts, deliberately (owner, 2026-12-09)

"there is supposed to be a lobby where people have an opportunity to join the game and pick a team. i selected 4 player
game and it just started immediately without giving anyone a chance to start. the host should start the game AFTER
they have decided the correct people are in the correct seats"

- What happened: nothing starts a room on its own (only the host's `start` message); prod logs showed each of the
  owner's three games starting ~1.3 s after the page connected, i.e. a click landing on the red Start button as the
  lobby appeared (the launcher's create button was also labelled "Start", which reads as "start the game").
- Fix: the server refuses `start` for `START_GRACE_SECONDS` (3 s) after someone becomes host (lobby `start_in`); the
  lobby greys Start out with a countdown for that time; with empty seats the first click only asks "Yes, start with
  N bots" (plus "Wait for players"); only a real mouse/touch click counts (Enter/Space on a focused button doesn't,
  and Start is not in the Tab order). The launcher's create button now says "Create" (it opens the lobby).

## Rematch alone vs bots (owner, 2026-12-10)

"the rematch button doesn't seem to work": the matchmaker treated Castle Squabble (1-10 players) as multiplayer and
made a rematch offer that waited for a second human to accept; with one human and bots nobody else could. A finished
session with one player now gets Play again straight away (new session, you land in its lobby).

## Big map (owner, 2026-12-08)

"The map should be about 4 times as big, so that the screen can only really show 1 castle or the middle of the map
(no castles) at all. you should be surprised when enemies show up at your castle when you arent paying attention."
Plus: "shared build area" (teammates keep sharing one build area). Plan: docs/feedback-2026-12-08.md step 6; tech
S1, S5, D2 in docs/tech/feedback-2026-12-08.md.

**What's new and what it teaches.** Nothing changes in the rules; the map does. New skill: *attention*. You can watch
the front (read their mix, counter-build) or your gate (Rescue Strike, which needs you home: reach 420), not both.
Home defense (Arrow Tower, Shrine, a spawner or two whose units are still near home) now matters because your army is
far away. Counters take longer to land (build -> first unit at the middle: footman 7 + 26 = 33 s, was 17 s), so
reading the enemy early is rewarded. No minimap in this step (it would kill the surprise).

**Bigger buildings, bigger area (owner, 2026-12-09).** "the buildings should be about 25% larger"; then "60 buildings
sounds good. extend the buildable area behind the castles a bit. when scrolled all the way to the left, the castle should
still be fully visible". So CELL 60 -> 75, still 5 x 12 = 60 slots per team (375 x 900, behind each castle), and the
castles moved in 100 (CASTLE_X 480 / 3520) to make room. The table below has the new numbers.

### Constants (castle.py; game-dev types these in)

| Constant | Now | New | Why |
|---|---|---|---|
| `W, H` | 2000, 800 | **4000, 1600** | 2x per axis = 4x area |
| `CASTLE_X` | (380, W-380) | **(480, W-480) = (480, 3520)** (2026-12-09: was 380, moved in 100 for the bigger build area) | gap 1240 -> **3040** |
| `CASTLE_Y` | H/2 = 400 | **H/2 = 800** | formula stays |
| `ZONE_Y` | 40 | **CASTLE_Y - ROWS*CELL/2 = 350** (2026-12-09; was 440) | build area stays centred on its castle (write it as the formula) |
| `zone_x0` | 30 / W-330 | **30 / W-30-COLS*CELL = 3595** (West x 30-405) | area behind the castle |
| `CELL, COLS, ROWS` | 60, 5, 12 | **75, 5, 12** (2026-12-09; area 375 x 900, shared per team, 60 slots) | owner: buildings 25% larger, "60 buildings sounds good"; same slot count keeps the economy |
| `CASTLE_HP, CASTLE_R` | 4000, 60 | **stay** | siege phase unchanged |
| `DEFEND_R` | 520 | **stays 520** | "near my castle" is a local idea, not a map fraction |
| home-half test `abs(u.x-home) < W/2` | 1000 | **new `RECALL_R = 1000`** (absolute, replaces `W/2`) | must NOT scale to 2000: units at the middle (1620 out) stay committed; a footman 1000 out is home in 16 s, further out it's too late anyway |
| `STRIKE_REACH, STRIKE_R, STRIKE_DMG, STRIKE_DELAY` | 420, 170, 450, 0.8 | **stay** | strike is a gate tool: you must be looking home |
| `TOWER` range 230, `SHRINE` 150, `CASTLE_GUN` 270 | | **stay** | |
| unit speeds, hp, dmg, cd, range, splash, bounties | | **stay** | per-unit feel unchanged; only march times grow |
| lane spread `uniform(-90, 90)` | 90 | **stays; name it `LANE = 90`** | 2*LANE = 180 < min aggro 200: opposing streams always see each other (no ghosting past) |
| aggro `max(200, range+60)` | | **stays** | |
| `INCOME_EVERY, BASE_INCOME`, building costs/`every`/income | 10 s, 20 | **stay** | economy is map-independent |
| `TIME_LIMIT` | 25 min | **stays** | math below |
| bots: strike when >= 6 enemies within 330 of home; build timer 2-4 s; placement in `zone_x0`/`ZONE_Y` | | **stay** (placement follows the constants) | bots don't look at a screen |
| new `UNIT_CAP` | none | **200 per team** (a spawner skips its spawn while its team has 200 units) | longer marches put more units in transit; bounds tick cost (S1/S5) |
| new `CAM_VIEW_W` (sent in `view()` as `vw`) | fit whole map | **1800 world units** visible width at every canvas size | single source for the client camera |

Camera (castle.ts): scale `s = (canvas width - side panel) / vw`, so every screen shows exactly 1800 units across
(1280x720 with the 260 side panel: s = 0.567, units ~11% larger than today's 0.51; wide screens zoom in, never see
more). Clamp the view inside [0, W] x [0, H]. Follow (default) = centred on your castle, clamped (West shows x 0..1800:
your build area, castle and DEFEND_R ring out to 900); Manual = arrows / edge pan / drag; panning by hand switches to
Manual; C toggles and recentres (shared HUD rule, docs/arcade/README.md). No zoom-out past `vw`.
Superseded 2026-12-14 (owner: the follow camera never clamps, the world edge never shows): Follow centres your castle
exactly; Manual stops only where the map would leave the screen (or the end castle would, owner 2026-12-09); a 2 700 u
landscape border (grass, dead trees, boulders, stones; off the map, unwalkable) fills past both ends
(docs/tech/feedback-2026-12-13.md, "Castle Squabble follow-up").

Geometry checks (castle drawn with its paving pad, half-width 170):
- Two castles never on one screen: gap 3040 > vw + 2*170 = 2140 (margin 900).
- Middle shows no castle: view centred at 2000 spans 1100..2900; nearest castle pad edge 650 / 3350 (margin 450).
- Middle to the enemy DEFEND_R edge: 2000 - (480+520) = **1000** units of no man's land (old map: 1000 - 900 = 100).
- Scrolled fully left (or right), the whole castle sprite (CASTLE_X ± spriteSize/2 = ±120, towers included) is inside
  the play view, below the top resource bar and above the bottom panel (vitest castleCamera.test.ts).

### March time per speed band (castle to castle, `gap / speed`, no fights)

| Band | Units (speed) | Now | Big map | Target |
|---|---|---|---|---|
| Fast (>= 90) | Goblin Raider 115, Minotaur 92 | 10.8, 13.5 s | **26.4, 33.0 s** | 25-40 s |
| Medium (70-89) | Frost Dragon 85, Centaur 80, Fire Dragon 70 | 14.6, 15.5, 17.7 s | **35.8, 38.0, 43.4 s** | 35-50 s |
| Slow (55-69) | Orc Grunt 62, Dark Shaman 58 | 20.0, 21.4 s | **49.0, 52.4 s** | 48-60 s |
| Siege (< 55) | Troll 45 | 27.6 s | **67.6 s** | 65-80 s |

Warning time ("surprise" but fair): Follow shows your side out to x 1800, i.e. 1420 from your castle; the fastest
unit (raider) crosses that in 12 s, a grunt in 23 s. Looking at the middle, your gate is off-screen: you learn about a
raid from the alert below.

### A typical match still ends before TIME_LIMIT (math)

Match = economy race (map-independent) + crossing + siege. The map adds only travel:
1. **Latency per counter-swing:** extra gap 2000 / speed = 17 s (raider) to 44 s (troll), ~30 s for a typical mix.
   A decided match has about 4 swings (opening, first counter, mid push, final push): +2.0 min.
2. **Crossing the no man's land:** with a flow edge r = 1.3 (one good counter: MATRIX gives 1.25-2.0), Lanchester
   survivors per clash sqrt(1 - 1/r^2) = 0.64; survivors march at full speed about half the time, so the front moves
   ~0.32 x 62 = 20 u/s: 1100 / 20 = **55 s** (old map: 100 u, ~5 s). +0.9 min.
3. **Opening:** first contact 7 + 1620/62 = 33 s (was 17 s). +0.3 min.
4. **Siege unchanged:** a 10-unit mid-game push at the gate (4 grunts 9.6 dps vs fort, 2 trolls 46.7, 2 minotaurs
   14.2, 2 raiders 9.0) = 178 dps -> 4000 HP in **22 s**; the castle gun (<= 37.5 dps) kills one grunt per ~10 s and
   can't hold it. Same as today.
5. In-transit units are a pipeline: flows (units/s) at the front don't depend on distance, so the stronger economy
   still wins; distance adds delay, not a defender bonus (and RECALL_R keeps it so).
Total added: **~3.2 min**. TIME_LIMIT 25 min therefore holds if today's decided matches run <= ~18 min; the target on
the big map is a **median of 12-20 min and <= 20% of matches ending on time**. Today no castle match log exists, so
the step adds one (as Chonk does): the review checks the numbers from real matches (step-6 live review), and if the
median is > 20 min the fix is CASTLE_HP 4000 -> 3200 (siege 22 s -> 18 s and fewer swings needed), not a longer limit.

Balance risks to watch (review, no new mechanic): bigger in-transit blobs favour splash (Shaman, Troll, Fire Dragon)
and the Rescue Strike (170 radius); later first contact (+16 s) makes an opening Bank slightly safer; Arrow Tower and
Shrine gain value as home defense. All stay within "viable, not required".

### Feedback (why you lost the gate)

Surprise is intended, unreadable loss is not: on `castle_hit` for your castle while it's off-screen, after >= 10 s
without one, show "Your castle is under attack!" plus an arrow at the screen edge pointing at it; click it (or C) to
jump home in Follow. No warning before the first hit (the owner wants the surprise).

### Done means

1. castle.py has the table's values: W, H = 4000, 1600; gap 3040; ZONE_Y = CASTLE_Y - ROWS*CELL/2 = 350; RECALL_R
   = 1000; LANE = 90; UNIT_CAP = 200; CAM_VIEW_W = 1800 sent as `vw`; every "stays" constant unchanged.
2. pytest geometry: gap > CAM_VIEW_W + 340; W/2 - CAM_VIEW_W/2 > CASTLE_X[0] + 170; build area inside the map,
   centred on CASTLE_Y, 5x12 of 75, shared by the team (teammate A builds, teammate B can't overlap it).
3. pytest march time: for every unit, `(CASTLE_X[1]-CASTLE_X[0]) / speed` is inside its band's target (table above);
   none < 25 s or > 80 s.
4. pytest `2 * LANE < 200` (min aggro); pytest STRIKE_REACH: strike at CASTLE_X[0]+420 accepted, +421 refused
   (fix the old test's hard-coded 1900/400 to use the constants).
5. pytest recall (single interaction, like the existing defend test): an enemy within DEFEND_R of home; own unit
   900 from home turns back, one 1100 from home does not.
6. pytest UNIT_CAP: with 200 team units a spawner's timer fires but no unit appears.
7. pytest tick <= 10 ms at 2 x UNIT_CAP units + 120 buildings (assert 20 ms, one timed tick, S1/S5).
8. Castle logs one match summary at the end (duration, win type castle/time, castle HP, per-player spent/built), so
   item 10 is measurable.
9. vitest: visible width == `vw` at 1280x720 and 1920x1080; view clamped to the map; Follow centres own castle
   (clamped); at 1280x720 no view position shows both castles' pads; off-screen castle-hit arrow appears and clears.
10. Live (after deploy, first 10+ real or bot-filled matches): median length 12-20 min, <= 20% end on time.

**Built (2026-12-09, game-dev).** castle.py has the constants above; unit lookups (aggro, separation, towers, shrines,
splash, castle guns, strikes, bot gate check) go through a per-tick spatial grid (`GRID = 40`) and each castle's
threat list is built once a tick: 400 units in one clash + 120 buildings tick in ~6.7 ms on the Mac (pytest
`test_castle_bigmap.py`). `MATCHLOG {"game":"castle-squabble",...}` lines carry duration, win (castle/time), castle HP
and per-player spent/built for item 10. Client: `castleCamera.ts` (pure, vitest); edge pan works in Manual only (in
Follow a pointer resting at the edge, e.g. on its way to the command bar, must not drop you out of Follow); a left
drag with nothing picked (or a middle drag) pans; the 3D monster layer renders only the visible part of the field.

## HUD panel (owner, 2026-12-09)

"the hud cuts off text on the left side below the tower name ... i dont need that to say click to build or spawns every.
i need you to tell me what it is." The bottom-left panel shows the building's name and what it is (what it trains,
melee/ranged, armor, what it's strong against; or what a tower/shrine/bank does) with its cost, at most 3 lines so it
never overflows (castleInfo.ts, test castleInfo.test.ts). Hovering a tile shows the same text in that panel.

## Scoreboard, no side column (owner, 2026-12-09)

"you moved the menu from the left to the bottom, but now theres a big blank space on the left side": the 260 px column
the old menu left on your side is gone (castleCamera.ts SIDE = 0); the map fills the width. "there should be a compact
scoreboard on the upper left or upper right of the screen. it should map player name to color. eventually we might want
to add a score. this should be collapsable by clicking on an expand/contract button (lightweight. just a triangle that
points up or down)": shared HUD `hud.scoreboard(rows)` (hud.ts, hudLogic.ts scoreboardHtml), top right under the
resource bar, colour swatch + name (you in bold), optional score column, ▲/▼ collapses it (remembered per browser).

Owner, 2026-12-09: "the tower descriptions need to say: melee or ranged, ground or flying, whether it can attack land,
air, or both". Each building's text (castleInfo.ts combatLine) now reads e.g. "Orc Grunts: melee, ground, hits land
only. Heavy armor. Strong vs medium armor (minotaurs, trolls)."; the cost moved into the title ("Orc War Camp · 100 gold").

## No vertical scroll, Gargoyle replaces the Frost Dragon (owner, 2026-12-09)

Owner, verbatim: (1) "the map should not be vertically scrollable". (2) "i think maybe the air units that attack air
units shouldn't be frost dragons. it's going to make color coding them complicated and the particle effects are aimed
at the ground. they are supposed to be melee air units like a hawk or something that attacks things in the air. i don't
actually want a hawk. hawks are not more powerful than dragons. something else that fits the theme". Still true: one
screen shows one castle or the middle, the castle fully visible scrolled to an edge, 60 build cells of 75 per team.
Supersedes the "Big map" camera rule (fixed `vw` across) and the Frost Dragon lines of "Fliers".

### 1. Camera: the full map height, always

**Rule.** `s = view.h / H` (px per world unit): the view always shows exactly the map height, at every window size, so
y never scrolls (camera y pinned at H/2; Up/Down arrows, vertical edge pan and vertical drag do nothing). The visible
width follows: `V = view.w / s`. Cap: if `V > CAM_VIEW_MAX = 2600`, the view rect narrows to `2600 * s` px, centred,
with dark bars left and right (pillarbox; only very wide/short windows). Horizontal pan, Follow and Manual unchanged.

The play view is short: the canvas sits between the 40 px top bar and the command bar (12 tiles: 2 rows = 194 px below
1366 px width, 1 row = 104 px from 1366 up), less TOP 60 + BOTTOM 10. View aspects (w x h px -> w/h):

| Window | View px | Aspect | V (H = 840) | s (now) |
|---|---|---|---|---|
| 1280x720 | 1280 x 416 | 3.08 | **2585** | 0.495 (0.711) |
| 1366x768 | 1366 x 554 | 2.47 | 2071 | 0.660 (0.759) |
| 1512x860 (MacBook, browser) | 1512 x 646 | 2.34 | 1966 | 0.769 (0.840) |
| 1920x1080 | 1920 x 866 | 2.22 | **1862** | 1.031 (1.067) |
| 1024x768 (4:3) | 1024 x 464 | 2.21 | **1853** | 0.552 |
| 1600x1200 (4:3) | 1600 x 986 | 1.62 | **1363** | 1.174 |
| 2560x1080 (21:9) | 2560 x 866 | 2.96 | 2483 | 1.031 |
| 1280x600 | 1280 x 296 | 4.32 | 3632 -> **cap 2600** | 0.352 |

**Picking H.** Never both castles needs `V < gap - 2*170` (pads 170 half-wide) = 3040 - 340 = 2700; the widest common
view (1280x720, aspect 3.08) gives H < 2700 / 3.08 = 877. The 60-cell area needs >= 750 + 2 x 40 margin = 830. So
**H = 840**: the owner's MacBook and 1920x1080 keep today's unit size (within 4-8%); 1280x720 shrinks ~30% (its
two-row command bar leaves a 416 px tall view).

| Constant | Now | New | Why |
|---|---|---|---|
| `W, H` | 4000, 1600 | **4150, 840** | gap kept at 3040 (march times unchanged), full height fits a 3.08 view |
| `COLS, ROWS` (CELL 75) | 5, 12 (375 x 900) | **6, 10 (450 wide x 750 tall)**, 60 slots | 900 tall no longer fits; 10 rows fill the height, 6 cols stay "behind the castle" |
| `zone_x0` | 30 / W-30-COLS*CELL | **same formula: 30 / 3670** (West x 30-480, East 3670-4120) | |
| `CASTLE_Y` | H/2 = 800 | **H/2 = 420** | |
| `ZONE_Y` | 350 | **CASTLE_Y - ROWS*CELL/2 = 45** (y 45-795) | centred on the castle, 45 margin |
| `CASTLE_X` | (480, W-480) | **(555, W-555) = (555, 3595)** = zone edge + 75, as today | gap 3595 - 555 = **3040** |
| `CAM_VIEW_W` 1800 | fixed width | **`CAM_VIEW_MAX = 2600`**, sent as `vw` (now a cap) | 2700 - 100 margin |
| `LANE` 90, `DEFEND_R` 520, `RECALL_R` 1000, `STRIKE_*`, `UNIT_CAP`, aggro, economy | | **stay** | lane y 330-510; strike reach 420 covers the whole height at home |

**Proof by numbers** (gap 3040, pad edges at 725 / 3425, castle sprite 555 +- 120 = 435-675, `spriteSize(60)/2 = 120`):
- Full height: `s = view.h / H` -> visible y0 = 0, y1 = 840 at every window, every camera y. Castle 420 +- 120 inside.
- Never both castles: max V = 2600 (cap) < 2700; 1280x720 2585 (margin 115), 1920x1080 1862 (838), 4:3 1853 / 1363.
- Middle shows no castle: centred at W/2 = 2075, the widest view (2600) spans 775-3375, pads end 725 / 3425 (margin 50);
  1280x720 782-3368 (margin 57); 1920x1080 1144-3006 (419).
- Castle fully visible scrolled to the edge: left edge shows 0..V; needs V >= 675; smallest above is 1363 (4:3
  1600x1200) -> castle, the whole build area and the DEFEND_R ring (to 1075) on screen. Holds down to aspect 0.8.
- Follow warning distance (V - 555 in front of your castle): 1307 (1920x1080) to 2030 (1280x720); a raider (115)
  crosses it in 11-18 s (today 12 s).
- March-time bands: gap unchanged (3040), so the "Big map" table stands; the Gargoyle (95) is 32.0 s, fast band.
- Crowding: map area 3.49 M vs 6.4 M units^2, but fights happen in the lane (y 330-510) as before; UNIT_CAP stays.

**Tests.** pytest (test_castle_bigmap.py): W, H = 4150, 840; COLS*ROWS == 60, CELL 75; build area inside the map with
>= 40 margin and centred on CASTLE_Y; CASTLE_X[0] == 30 + COLS*CELL + 75; gap == 3040; `CAM_VIEW_MAX + 340 < gap`;
`W/2 - CAM_VIEW_MAX/2 > CASTLE_X[0] + 170`; view() sends h = 840 and vw = 2600; march bands (existing test, new unit).
vitest (castleCamera.test.ts, use the real canvas height = window - TOP_H - barLayout(12, w).height): for each window
in the table, (a) visible y0 == 0 and y1 == H for camera y in {-1e6, 0, H/2, 1e6}; (b) visible width ==
min(view.w*H/view.h, vw), and the 1280x600 view is pillarboxed (width 2600*s, centred); (c) no camera x shows any part
of both pads; (d) centred on W/2 shows no pad; (e) West scrolled fully left / East fully right shows the whole castle
sprite (and clear of the scoreboard, as today); (f) ArrowUp/ArrowDown and vertical edge pan leave cam.y == H/2.

### 2. Gargoyle replaces the Frost Dragon

Options (melee, flying, hits fliers only, fits orcs/minotaurs/trolls/goblins/centaurs/dragons, not dragon-kin):
- **Gargoyle (pick).** Castle statuary come alive: it belongs on a castle map, its stone hide explains shrugging off
  dragon fire, bat wings and a squat grey silhouette read nothing like a dragon. Claws = melee. Believably a dragon's
  match (a living stone beast), unlike a bird.
- Manticore: lion, bat wings, scorpion tail; strong enough, but reads as a ground beast and its tail sting begs a
  ranged/poison effect.
- Harpy Queen: thematic, but a bird-woman is the "hawk" problem again (light, fragile; not a dragon's equal).
(Wyvern rejected: dragon-kin, the colour-coding problem the owner named.)

**Stats** (keys stay: unit `wyrm`, building `aerie`, as `footman` = Orc Grunt; client "frost" shot removed, it swings):

| | hp | dmg | cd | range | speed | atk | armor | vs_air | vs_ground | splash | bounty |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Gargoyle (`wyrm`) | 420 | 20 | 1.2 | 30 (<= MELEE) | 95 | normal | medium | 1.3 | **0: never targets ground units, buildings or the castle** (`air_only=True`) | 0 | 10 |
| Fire Dragon (`drake`, stays) | 520 | 26 | 2.2 | 120 | 70 | magic | medium | 0.35 | 1.0 | 70 | 14 |

Building: **Gargoyle Spire** (`aerie`): cost **200**, every **20 s**, hp 500, income 3.
New rule (game-dev): `air_only` -> `can_hit` is False for every ground unit; `_find_target` skips buildings and the
castle. With no flier in aggro it **escorts**: it flies to 60 units behind its team's frontmost ground unit (x
furthest toward the enemy, lane y), never closer to the enemy castle than DEFEND_R + 100 = 620; with no ground units it
hovers 150 in front of its own castle. (Without this it flies to the enemy gate and dies doing nothing: a trap.)

**Counter math** (per hit = dmg x MATRIX x vs_air):
- Gargoyle -> dragon: 20 x 1.5 (normal vs medium) x 1.3 = 39 per 1.2 s = **32.5 dps**; dragon 520 hp in 14 hits = 15.6 s
  (+1 s to close 90 units at 95). Dragon -> gargoyle: 26 x 0.75 x 0.35 = 6.8 per 2.2 s = 3.1 dps (x2 when its splash
  catches two): 1v1 the gargoyle wins with 365/420 (87%). Two gargoyles kill a dragon in 8 s.
- Per gold (Lanchester, strength dps x hp / cost^2, dragon splash x2): gargoyle 32.5 x 420 / 200^2 = 0.341, dragon
  6.2 x 520 / 260^2 = 0.048: edge **7x** (Frost Dragon was 28x). A hard counter, as a dedicated anti-air must be, but
  slow enough that a dragon gets ~16 s of splash on the ground (~380 damage to grunts) before one gargoyle kills it.
- Ground anti-air vs dragon (they also hit ground): Dark Shaman 30 x 0.75 / 1.6 = 14 dps (37 s), Arrow Tower 22 x 0.75
  = 16.5 dps (32 s), castle gun 45 / 1.2 = 37.5 dps (14 s). Gargoyle kills a dragon 2.0-2.3x faster per unit at
  similar cost (200 vs 150-180), but does nothing else: **shaman/tower = flexible answer, Spire = efficient answer**.
  Neither required.
- Ground anti-air vs gargoyle (it can't hit back): shaman 14 dps (30 s), tower 16.5 dps (25 s), castle gun 37.5 (11 s).
  Escorting behind its army, it is rarely the nearest target; sent alone at the gate it dies. Fine.
- Gargoyle mirror: 39 per 1.2 s vs 420 hp = 13 s each.
- No fliers on the enemy side: a Spire is 200 g of income 3 and nothing else. The info text must say so (below), so
  building one blind is a readable mistake, not a trap.

**HUD text** (castleInfo.ts): "Gargoyle Spire · 200 gold" / "Gargoyles: melee, flying, hits air only. Medium armor." /
"Strong vs dragons; useless if the enemy has no fliers." Fire Dragon text unchanged.

**Art (artist, art-director brief).** Owner's hard rule: a CC0 or CC-BY model with fly/move, attack, hit and die
animations (credited). Melee claw/bite swipe: no projectile, no ground-aimed particle effects. Colour-coded by player
like buildings: grey stone never tinted, player colour on wing membranes/eyes via the shared paint mask, plus the
player-coloured unit ring. If no CC0/CC-BY gargoyle with all four animations exists, fall back to the manticore, then
report; never hand-make animations.

### Done means

1. castle.py: W, H = 4150, 840; COLS, ROWS = 6, 10; CELL 75; CASTLE_X (555, 3595); CASTLE_Y 420; ZONE_Y 45;
   CAM_VIEW_MAX 2600 sent as `vw`; every "stays" constant unchanged; pytest items of section 1 pass.
2. castleCamera.ts: `s = view.h / H`, width capped at `vw` with pillarbox; vitest (a)-(f) pass at all 8 windows.
3. UNITS `wyrm` = Gargoyle with the table's numbers; BUILDINGS `aerie` = Gargoyle Spire 200 / 20 / 500 / 3.
4. pytest (single interactions, < 10): gargoyle never targets a ground unit, building or castle (aggro full of them,
   target stays None); 1v1 vs a Fire Dragon it wins with 300-400 hp left in 15-19 s; with no fliers it escorts
   (x within 60-120 behind its front ground unit) and never passes CASTLE_X[enemy] -+ 620.
5. pytest march band: 3040 / 95 = 32.0 s in the fast band (25-40 s).
6. vitest castleInfo: the Spire's text says "hits air only" and "useless if the enemy has no fliers"; <= 3 lines.
7. Art: the Gargoyle model is CC0/CC-BY with move, attack, hit and die clips, credited; no "frost" shot effect remains.
8. Live (first 10+ matches, MATCHLOG): of matches where a side fields >= 3 dragons, the other side's Spires win the air
   (dragons dead within 20 s of meeting gargoyles) >= 70%; Spires built by bots or players vs no fliers <= 1 per match.

**Built (game-dev, 2026-12-10).** Done means 1-6 in code and tests (test_castle_bigmap.py, castleCamera.test.ts,
castleInfo.test.ts); the 1v1 measures 16.8 s with 365 hp left. One wording change: the Spire text says "Beats dragons;"
instead of "Strong vs dragons;" so it fits the 3-line panel test. Escort: target x = front - 60 (team direction),
clamped at the 620 keep-out, y = castle line + the unit's lane; it hovers on arrival. The ice-dragon model stands in,
untinted, until the artist's gargoyle (Done means 7); Done means 8 is the live review.

## Roster: ground/air, melee/ranged, weapons (owner, 2026-12-10)

Owner, verbatim: "there are 2 types of units: ground, air. there are the following attack classes: melee (can only
attack the same type), ranged (which may or may not include the opposite type). so there should be foot soldiers that
make a front line, archers that attack from the back, air units that attack ground units to counter players who
haven't built ranged units, melee air units that counter when the opponent has built air. the game designer should
make some choices about how to balance all of this, but that is the expectation. there may also be ground units that
only attack air. im on the fence on this one, but it might make sense from a balancing perspective. we should have
standard weapons (ex. arrows) as well as magic, area of effect, etc". Addition: "i would like a catapult wagon, which
would be ranged aoe that only attacks ground". Supersedes the "Fliers" section and the unit lines of "Rules".

### Taxonomy (every unit states all four)

1. **Domain**: `ground` or `air` (UNITS `fly`).
2. **Attack class**: `melee` (range <= MELEE 60) hits **its own domain only**; `ranged` states its domains per unit.
   New field `hits`: `("ground",)`, `("air",)` or `("ground", "air")`; `can_hit` reads it (replaces the MELEE
   inference and `air_only`). Buildings and the castle count as ground.
3. **Weapon** (damage type, the MATRIX row; unchanged numbers): standard **blades/claws** = `normal`, standard
   **arrows/hooves** = `pierce`, **magic** (incl. dragon fire), **siege**. **Area** (splash radius) is a modifier on top.
4. **Armor**: light / medium / heavy (units), fort (buildings, castle).

| MATRIX | light | medium | heavy | fort |
|---|---|---|---|---|
| blades `normal` | 1.0 | **1.5** | 1.0 | 0.6 |
| arrows `pierce` | **1.5** | 0.75 | 1.0 | 0.35 |
| magic | 1.25 | 0.75 | **2.0** | 0.35 |
| siege | 0.5 | 0.6 | 1.0 | **2.0** |

### Roles -> building -> creature (12 buildings = the 12-tile command bar)

| Role | Building (key) | Unit (key) | Domain / class / hits | Weapon | Armor | Model |
|---|---|---|---|---|---|---|
| Front line, tank | Orc War Camp (`barracks`) | Orc Grunt (`footman`) | ground melee, land | blades | heavy | warrok (have) |
| Front line, cheap swarm | Goblin Den (`kennel`) | Goblin Raider (`raider`) | ground melee, land | blades | light | goblin (have) |
| Front line, bruiser | Minotaur Pen (`stable`) | Minotaur (`knight`) | ground melee, land | blades | medium | minotaur (have) |
| Flanker, hunts light units | Centaur Grove (`range`) | Centaur (`archer`) | ground melee, land | hooves (pierce) | light | centaur (have) |
| **Archers, from the back (new)** | **Archery Range (`archery`)** | **Archer (`bowman`)** | ground ranged, **land & air** | arrows (pierce), x1.25 vs air | light | **Erika the archer** (Mixamo, bow + arrows prop, shoot clip: have) |
| Caster, anti-heavy | Shaman Hut (`mage`) | Dark Shaman (`wizard`) | ground ranged, land & air | magic, area 50 | light | nightshade (have) |
| **Siege (replaces the Troll)** | **Siege Workshop (`workshop`)** | **Catapult Wagon (`catapult`)** | ground ranged, **land only** (units, buildings, castle) | siege, area 60 | medium | **new: catapult wagon** |
| Air -> ground (punishes no ranged) | Dragon Roost (`roost`) | Fire Dragon (`drake`) | air ranged, **land only** (was land & air x0.35) | fire (magic), area 70 | medium | fire-dragon (have) |
| Melee air (counters air) | Harpy Eyrie (`aerie`) | Harpy (`wyrm`) | air melee, air | claws (blades), x1.3 vs air | medium | harpy (Weekly 37 Harpy, Mixamo-rigged) |
| Home defense | Arrow Tower, Healing Shrine, Bank | | tower: land & air, pierce 22/1.0 s | | fort | unchanged |

**Catapult Wagon vs the Troll Boulder-Hurler: replace.** Both would be "slow ground ranged siege area, land only":
two buildings for one decision (no new choice, a wasted tile). The wagon takes the key (`catapult` was always a
catapult), the Troll Quarry becomes the Siege Workshop. The troll model stays in the package (it fits a later heavy
melee or the wagon's crew); it leaves this roster. Distinct identity of the wagon: it **outranges the Arrow Tower**
(stands 220 + 37.5 = 257.5 from a tower's centre > 230) but not the castle gun (raise `CASTLE_GUN` range 270 -> **300**:
it stands 220 + 60 = 280 from the castle centre), so it cracks home defenses and needs an escort at the gate.

**Ground anti-air-only unit: NO (for now).** With only two fliers, the dragon already has four answers: Archers (edge
1.84 per gold), Dark Shaman (1.32), Gargoyle (it can't hit back), Arrow Tower + castle gun at home. An anti-air-only
ground unit (e.g. a harpoon crew, ranged pierce, air only) only earns its tile if it beats the dragon clearly better than
archers at similar cost (edge >= 3.5); then the Roost faces a hard counter from 3 buildings and becomes a trap, and the
new unit is itself a trap vs any side with no fliers (a second Spire problem, worse for bots and new players). It adds a
counter, not a decision. Revisit if a third flier is added, or if live MATCHLOG shows a side with >= 3 dragons wins
>= 60% of matches vs sides with >= 2 Archery Ranges.

### Stats (castle.py UNITS / BUILDINGS; **bold** = changed)

| Unit | hp | dmg | cd | range | speed | atk | armor | splash | hits | vs_air | bounty |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Orc Grunt | **300** | 16 | 1.0 | 28 | 62 | normal | heavy | 0 | ground | - | 6 |
| Goblin Raider | 160 | 12 | 0.8 | 26 | 115 | normal | light | 0 | ground | - | 4 |
| Minotaur | **560** | **28** | 1.1 | 30 | 92 | normal | medium | 0 | ground | - | **11** |
| Centaur | **240** | **20** | **1.0** | 30 | **85** | pierce | light | 0 | ground | - | 6 |
| **Archer** | 150 | 18 | 1.0 | 170 | 60 | pierce | light | 0 | ground, air | 1.25 | 6 |
| Dark Shaman | **160** | **34** | **1.5** | 150 | 58 | magic | light | 50 | ground, air | 1.0 | **8** |
| **Catapult Wagon** | 320 | 80 | 3.5 | 220 | 45 | siege | medium | 60 | ground (prefers buildings) | - | 12 |
| Fire Dragon | **560** | 26 -> **28** | **2.0** | 120 | 70 | magic | medium | 70 | **ground** | **-** | 14 |
| Gargoyle | 420 | 20 | 1.2 | 30 | 95 | normal | medium | 0 | air | 1.3 | 10 |

| Building | cost | every | hp | income |
|---|---|---|---|---|
| Orc War Camp | 100 | 14 | 500 | 2 |
| Goblin Den | 90 | **12** (was 9) | 400 | 2 |
| Minotaur Pen | **160** (200) | **16** (22) | 600 | **3** |
| Centaur Grove | 110 | 14 | 450 | 2 |
| **Archery Range** | 100 | 14 | 450 | 2 |
| Shaman Hut | **140** (180) | **15** (20) | 450 | 3 |
| **Siege Workshop** | 200 (Troll Quarry 220) | 24 (26) | 550 | 4 |
| Dragon Roost | **240** (260) | **22** (26) | 550 | 4 |
| Gargoyle Spire | **160** (200) | **18** (20) | 500 | 3 |
| Arrow Tower / Shrine / Bank | 150 / 160 / 150 | - | 700 / 450 / 400 | 1 / 1 / 10 |

Why costs moved: a building buys a **stream**, so the price of one unit is `p = cost x every / 14` (gold per unit at a
14 s spawn). The old Minotaur (p 314) and Dragon (p 483) lost every even fight per gold; they are now p 183 and 377.

### Counter math (Lanchester square law per gold, no simulation)

Edge(A vs B) = (dps_AB x hp_A / p_A^2) / (dps_BA x hp_B / p_B^2); dps includes MATRIX, vs_air and splash (x2 vs a
ground blob, x1.5 vs fliers). > 1 = A wins with equal gold; inf = B can't hit A; 0 = A can't hit B. Row vs column:

| A \ B | Grunt | Goblin | Mino | Centaur | Archer | Shaman | Wagon | Dragon | Gargoyle |
|---|---|---|---|---|---|---|---|---|---|
| Grunt | 1 | 1.19 | 1.69 | 1.21 | 1.78 | 0.74 | 5.8 | 0 | - |
| Goblin | 0.84 | 1 | 1.42 | 0.68 | 1.00 | 1.00 | 9.7 | 0 | - |
| Minotaur | 0.59 | 0.70 | 1 | 1.43 | 2.11 | 1.76 | 8.6 | 0 | - |
| Centaur | 0.83 | 1.48 | 0.70 | 1 | 1.47 | 1.48 | 4.8 | 0 | - |
| Archer | 0.56 | 1.00 | 0.48 | 0.68 | 1 | 1.01 | 3.3 | **1.84** | inf |
| Shaman | **1.34** | 1.00 | 0.57 | 0.68 | 0.99 | 1 | 3.9 | **1.32** | inf |
| Wagon | 0.17 | 0.10 | 0.12 | 0.21 | 0.31 | 0.26 | 1 | 0 | - |
| Dragon | **inf** | **inf** | **inf** | **inf** | 0.54 | 0.76 | inf | - | 0 |
| Gargoyle | - | - | - | - | 0 | 0 | - | **inf** | 1 |

- **Every unit is beaten per gold by >= 1 other** (edge >= 1.25): Grunt by Shaman, Dragon; Goblin by Centaur, Dragon;
  Minotaur by Grunt, Goblin, Dragon; Centaur by Minotaur, Dragon; Archer by Grunt, Minotaur, Centaur; Shaman by
  Minotaur, Centaur; Wagon by all units (it is a building killer, below); Dragon by Archer, Shaman, Gargoyle;
  Gargoyle by Archer, Shaman.
- **Nothing dominant**: no unit wins more than 5 of 8 matchups; the best "generalists" (Grunt, Archer, Dragon: 5/8) each
  have a hard counter.
- The table understates ranged units: they take no damage until the front line in front of them falls (next section).
  **Combined arms is the point**: Archers alone lose to Grunts 0.56, Archers behind Grunts don't get hit at all.
- **Wagon's job is buildings**: hit 80 x 2.0 = 160 vs fort. Arrow Tower 700 hp in 5 hits = **14 s**, from outside its
  range; a 500-hp spawner in 4 hits = 10.5 s; the castle 4000 in 25 hits = 84 s but inside the gun's 300 (gun: 30 x 1.5
  = 45 a shot, 8 shots = **8.4 s**): alone it dies, escorted it breaks a turtle. Vs a ground blob it still
  splashes (45.7 dps vs heavy with 2 caught). Text says "needs an escort", so building only wagons is a readable mistake.

**TTK 1v1** (s, row kills column; `ceil(hp / hit) x cd`, '-' = can't hit):

| | Grunt | Goblin | Mino | Centaur | Archer | Shaman | Wagon | Dragon | Gargoyle |
|---|---|---|---|---|---|---|---|---|---|
| Grunt | 19 | 10 | 24 | 15 | 10 | 10 | 14 | - | - |
| Goblin | 20 | 11.2 | 25.6 | 16 | 10.4 | 11.2 | 14.4 | - | - |
| Minotaur | 12.1 | 6.6 | 15.4 | 9.9 | 6.6 | 6.6 | 8.8 | - | - |
| Centaur | 15 | 6 | 38 | 8 | 5 | 6 | 22 | - | - |
| Archer | 17 | 6 | 42 | 9 | 6 | 6 | 24 | 34 | 25 |
| Shaman | 7.5 | 6 | 33 | 9 | 6 | 6 | 19.5 | 33 | 25.5 |
| Wagon | 14 | 14 | 42 | 21 | 14 | 14 | 24.5 | - | - |
| Dragon | 12 | 10 | 54 | 14 | 10 | 10 | 32 | - | - |
| Gargoyle | - | - | - | - | - | - | - | 18 | 13.2 |

(Splash units kill a blob ~2x faster than the single-target TTK shows.)

### The two loops (owner's expectations)

- **No ranged -> air punishes you.** Melee ground can't hit a dragon (edge inf). One dragon kills a Grunt in 12 s
  (two per breath with splash: ~6 s per grunt); a Roost (240 g) erases a War Camp's stream (one grunt / 14 s) and
  then some. Outside the Arrow Tower / castle gun at home, a melee-only army has no answer. Fix the player can read:
  build Archers (edge 1.84), Shamans (1.32) or a Spire.
- **Air -> melee air counters.** Gargoyle kills a Fire Dragon in 18 s (+1 s to close) and **takes no damage** (the
  dragon now hits land only). A Spire (160) emits one gargoyle / 18 s; a Roost (240) one dragon / 22 s: **one Spire
  holds one Roost** for 2/3 the gold, but each dragon still breathes ~9 times on the ground before it dies, so the
  Roost isn't a dead loss. Gargoyles vs anything on the ground: nothing (Spire vs no fliers = income 3; text says so).
- **Gargoyle mass** is answered by Archers (25 s per gargoyle per archer; gargoyles can't hit back) and by simply
  building ground (gargoyles never touch it).

### Front line forms in front of the archers (speeds, ranges, one rule)

1. **Speeds**: every ranged ground unit is slower than every melee ground unit: max ranged 60 (Archer) < min melee 62
   (Grunt). Spawned together, the melee pull ahead.
2. **New rule `HOLD_BACK = 80`** (castle.py; like the Gargoyle escort): a ranged ground unit never moves past
   `front_melee[team] - ahead x HOLD_BACK`, where `front_melee` is the frontmost **melee ground** unit (computed in
   `_index` with `front`). It stops there and shoots whatever is in range. No friendly melee ground unit on the field
   -> no limit (it marches as today). Moving back (recall, chasing behind) is never limited.
3. **Ranges fit the gap**: an enemy in melee with our front stands ~30 in front of it, so `HOLD_BACK + 30 = 110` from
   our ranged units; every ranged ground range (Shaman 150, Archer 170, Wagon 220) > 110 (Shaman margin 40). Test it.
4. **Aggro keeps enemies on the front**: enemy melee aggro (200) finds our front first (80 nearer than our archers),
   so the archers are hit only after the front falls; enemy Centaurs/Goblins (fast) get to them when it does.

### Bots

Counter choice extends: enemy fliers >= 2 -> Archery Range / Shaman Hut / Gargoyle Spire (Spire only then: never vs
no fliers); enemy heavy -> Shaman; light -> Archery Range / Centaur Grove; medium -> War Camp / Goblin Den; enemy
melee-only (no ranged and no air) >= 4 units -> Dragon Roost; enemy has >= 2 Arrow Towers -> Siege Workshop. A bot
that has spawners but no melee spawner builds one before a second ranged spawner (keeps the front line).

### HUD info text (castleInfo.ts; 3 lines, title carries the cost)

Fields, in this order: `<Units>: <ground|flying> <melee|ranged>, <weapon>[, area]. Hits <land only|air only|land &
air>. <Armor> armor. <Strong vs ...>.` Weapon words: normal "blades" (Gargoyle "claws"), pierce "arrows (pierce)" /
Centaur "hooves (pierce)", magic "magic" (Dragon "fire (magic)"), siege "siege". Generated from UNITS
(`hits`, `fly`, `range`, `atk`, `splash`, a new display-only `weapon` field), never hand-written per unit. Examples:
- "Archers: ground ranged, arrows (pierce). Hits land & air. Light armor. Strong vs light, fliers."
- "Catapult Wagons: ground ranged, siege, area. Hits land only. Medium armor. Strong vs buildings; needs an escort."
- "Fire Dragons: flying ranged, fire (magic), area. Hits land only. Medium armor. Punishes armies with no ranged."
- "Gargoyles: flying melee, claws. Hits air only. Medium armor. Beats dragons; useless if no enemy fliers."
If a line runs over 3 lines at 240 px, shorten the "Strong vs" clause, never drop domain/class/hits/weapon.

### Art needs

1. **Archer**: Erika the archer (Mixamo, in the Menagerie with bow/arrows prop and shoot clip). Artist confirms
   walk, shoot, hit, die clips and a game LOD; player colour via ring + paint mask (art-director brief).
2. **Catapult Wagon (new model)**: a vehicle in the castle style (Kenney Castle Kit / siege parts + stoneShader wood
   and iron; CC0) or a CC0/CC-BY Sketchfab catapult. Four "clips" for a vehicle: **move** = wheels roll at the speed
   (rolling/towed), **attack** = throwing arm swings and releases a boulder (shared projectile), **hit** = shake +
   splinters, **destroyed** = breaks into parts + dust. Procedural animation of a rigid kit model counts for a vehicle
   (it has no skeleton to animate; the "never hand-make animations" rule is about creature rigs): art-director confirms.
3. **Gargoyle**: still pending (previous section).
4. Troll model leaves Castle Squabble (kept in the Menagerie).

### Tests (game-dev)

pytest (math and single interactions, < 10 matches, each < 1 s):
1. UNITS/BUILDINGS equal the tables above; `catapult` is "Catapult Wagon", `workshop` "Siege Workshop"; `bowman` /
   `archery` exist; 12 buildings; CASTLE_GUN range 300.
2. Taxonomy invariant for every unit: melee (range <= MELEE) => `hits == (own domain,)`; every unit has `hits`,
   `weapon`; `can_hit` follows `hits` (Grunt can't target a dragon; Dragon can't target a gargoyle or dragon; Wagon
   can't target a flier; Gargoyle can't target ground, buildings or castle; Archer/Shaman/Tower hit both).
3. Counter table: recompute Edge from UNITS/BUILDINGS/MATRIX in the test (the formula above); assert every unit has
   >= 1 counter with edge >= 1.25 and no unit has edge >= 1 vs all 8 others.
4. Front line: `max(speed of ranged ground) < min(speed of melee ground)`; `HOLD_BACK + 30 < min(range of ranged
   ground)`; interaction: Grunt at x=1500 + Archer at x=1600 (West, marching) -> after 2 s the Archer's x <= Grunt x -
   80 + 1; with no melee friend it marches freely.
5. Wagon: stands outside an Arrow Tower's range while hitting it (tower deals 0 damage, tower dies in 14 +- 1 s);
   at the castle the gun hits it (dies in <= 10 s alone).
6. Gargoyle vs Fire Dragon 1v1: dragon dead in 17-21 s, gargoyle at full hp (replaces the 300-400 hp test).
7. March bands: Archer 50.7 s, Wagon 67.6 s, Centaur 35.8 s inside their bands.
8. Bots: with no enemy fliers a bot never builds `aerie` (100 decisions); vs >= 2 enemy fliers it picks one of
   archery/mage/aerie >= 70%.
vitest castleInfo.test.ts: every building's text contains its domain, melee/ranged, a "Hits ..." clause and a weapon
word, is <= 3 lines (`textLines`), and Archer/Shaman say "land & air", Wagon/Dragon "land only", Gargoyle "air only".

### Done means

1. Tests 1-8 and the vitest pass; castle.py has the stat tables and HOLD_BACK; info texts generated from UNITS.
2. Archer (Erika) and Catapult Wagon render with move/attack/hit/die (or the vehicle equivalents) and credits.
3. Live (10+ MATCHLOG matches): no single building > 35% of all spawner gold across matches; every spawner built in
   >= 30% of matches; a side with no ranged and no Spire facing >= 3 dragons loses the field (bounty ratio) >= 70%;
   Spires built vs no enemy fliers <= 1 per match. A failure on these is a fix=game-dev retune (numbers above).

## Towers: a short-term defense, not a strategy (owner, 2026-12-10)

Owner, verbatim: "towers should be a viable way to defend the castle in the short term, but it shouldn't be a viable
long term strategy. towers should be ok at defending against cheap units but more expensive ones should overpower the
tower easily. towers should generally be prioritized to be killed before the castle is attacked, but units attacking
the castle should continue to do so even when a new tower is built. you can't just kite the units around by building
towers". Applies to the Arrow Tower of the roster above.

### Stats (**bold** = changed)

| Arrow Tower | Now | New | Why |
|---|---|---|---|
| cost | 150 | **150 + 50 x towers you already own** (150, 200, 250, ...); title shows the current price | rising price: the 5th tower costs 350 |
| hp / armor | 700 / fort | **800** / fort | survives a small cheap wave |
| attack | pierce 22 / 1.0 s, range 230 | pierce **24** / 1.0 s, range 230 | pierce = x1.5 vs light (cheap units), x0.75 vs medium (expensive units) |
| vs air | x1.0 | **x0.5** | "Hits land & air (weak vs air)": home AA stays Archers/Shamans/Spire/castle gun |
| income | 1 | **0** | a tower is a pure cost; spawners pay 2-4 |
| Fire Dragon vs buildings | magic x0.35 vs fort | **`vs_fort` 2.0 on the dragon** (fire burns roofs): 28 x 0.35 x 2 = 19.6 a breath | dragons are expensive: they must beat a tower too |

Sell refunds half of what that tower cost. The MATRIX already does the cheap/expensive split: the cheap units are light
(Goblin, Centaur, Archer, Shaman) or heavy (Grunt); the expensive ones are medium (Minotaur, Wagon, Dragon) or out-range it.

### TTK both ways (one tower, 800 hp; tower hit = 24 x MATRIX pierce x vs_air)

| Unit (p) | Tower kills one | One unit kills the tower | Units needed to kill it, units lost | Lost value vs tower 150 |
|---|---|---|---|---|
| Goblin (77) | 5 s | 89.6 s | 6, lose 4 (21 s) | 308 g: **tower wins** |
| Grunt (100) | 13 s | 84 s | 4, lose 2 (24 s) | 200 g: **tower wins** |
| Centaur (110) | 7 s | 115 s | 6, lose 3 (25 s) | 330 g: **tower wins** |
| Archer (100) | 5 s | 127 s | 7, lose 5 (26 s) | 500 g: **tower wins** |
| Dark Shaman (150) | 5 s | 102 s | 6, lose 5 (25 s) | 750 g: **tower wins** |
| Minotaur (183) | 32 s | 52.8 s | **2, lose 0** (26 s) | 0: **overpowers** |
| Catapult Wagon (343) | can't reach (it stands 257.5 out) | **14 s** (5 hits of 160) | **1, lose 0** | 0: **overpowers** |
| Fire Dragon (377) | 63 s (x0.5 air) | 82 s | **2, lose 0** (41 s) | 0: **overpowers** |
| Gargoyle | 47 s | can't hit buildings | - | ignores it |

(Units needed: N attackers hit together while the tower kills one every "tower kills one" seconds; approach shots from
230 down to the unit's reach included.) So a tower is the best gold you can spend against a stream of cheap units, and
2 expensive units (or one wagon) delete it for free.

### Why turtling loses long-term (math)

1. **It can't win.** Towers never damage the enemy castle; a match is won by destroying it or by more castle HP at 25
   min. A turtle can at best keep its castle at 4000 and hope the other castle is lower: it never is (the turtle
   deals 0). One wagon shot at the turtle's castle and it loses on time.
2. **It falls behind on income.** 10 min = 300 start + 60 incomes x 20 = 1500 g base. Turtle: 5 towers (150 + 200 +
   250 + 300 + 350 = 1250 g), income stays 20. Builder: 1250 g of spawners = ~8 buildings at +2.5 = **+20 per income,
   2x the turtle's income** from then on (and it keeps compounding: income is spent on more spawners).
3. **Price outruns power.** Tower n costs 100 + 50n; its dps is fixed, so dps per gold falls to 24/350 at the 5th
   (vs 24/150 for the 1st): the 5th tower is **43%** as efficient as the first.
4. **The counters are cheap and loss-free.** 5 towers (1250 g) die to escorted wagons at 14 s each (one Siege
   Workshop 200 g, one wagon / 24 s) or to Minotaur pairs that lose nothing. Each dead tower refunds the attacker a
   quarter of 150 (bounty rule), the turtle nothing.
5. **Short term it works.** Minute 1-4 the enemy has cheap units (Goblins/Grunts/Archers: one per 12-14 s per
   spawner); one 150 g tower kills a Goblin every 5 s, more than one Goblin Den's stream (one per 12 s): it holds 2
   dens' trickle. That's the owner's "viable in the short term".

### Targeting rule (game-dev)

1. **Towers first.** A unit that can hit buildings and is not locked targets, before any other building or the
   castle, the nearest enemy Arrow Tower whose range covers it (`dist <= TOWER range + 40`). Enemy units in its aggro
   still come first (unchanged).
2. **Structure lock.** The first time a unit hits a structure (tower, building or castle) it stores it as `lock`; until
   that structure is destroyed the unit never switches to another structure. It may still turn to fight an enemy unit
   in its aggro, and returns to its lock afterwards. So towers built during a siege never pull units off the castle,
   and alternating new towers can't kite units around.
3. Siege `prefer_buildings` (Wagon) and the Gargoyle's "never structures" stay.

### HUD text

"Arrow Tower · 200 gold": "Ranged, ground, arrows (pierce). Hits land & air (weak vs air). Strong vs cheap light units;
no income; each costs 50 more." (<= 3 lines; test with `textLines`.)

### Tests (game-dev, pytest single interactions)

1. Tower price: 150, 200, 250 for a player's 1st-3rd tower; sell refunds half the price paid; income 0.
2. Lock: a Grunt hitting the castle, then an enemy tower built 100 away: after 10 s its target is still the castle.
3. Approach: a Grunt marching at the castle with an existing enemy tower within 270 of it attacks the tower first
   and only then the castle.
4. Kiting: a Grunt hitting tower A; tower B built nearer: it keeps hitting A until A dies.
5. Outcomes match the table (+-15%): 4 Goblins die without killing the tower; 6 Goblins kill it losing 3-5; 2
   Minotaurs kill it losing 0 in 24-30 s; one Wagon kills it in 14 +- 1 s taking 0 damage; 2 Dragons kill it losing 0.
6. vitest castleInfo: the tower title shows the current price; text <= 3 lines and says "no income".

### Done means

1. Tests 1-6 pass; BUILDINGS/TOWER have the numbers above; Dragon `vs_fort` 2.0.
2. Live (10+ MATCHLOG matches): sides with >= 50% of their gold in towers win <= 20%; matches where a side built >= 1
   tower in the first 4 min: that side's castle HP at min 5 >= the other side's in >= 50% (short-term defense works).

### Built (game-dev, 2026-12-10): "Roster" and "Towers"

castle.py has the tables, `hits`/`weapon`, HOLD_BACK, tower lock / towers first (`TOWER_NOTICE` 40), `Game.price`
(view `me.prices.tower`) and `_bot_choice`; tests in `arcade/tests/test_castle_roster.py`. Deviations: three HUD clauses
ran to 4 lines and were shortened (brief's rule): Wagon "Razes buildings; escort it.", Dragon "Beats melee-only foes.",
Tower "Vs cheap units. No income; +50 each.". "Strong vs" uses MATRIX >= 1.5 (the Shaman's 1.25 vs light is not
listed). Art: Archer = Erika (`archer` GLB: walk, shoot, hit, die); Catapult Wagon = the artist's
code-animated siege-catapult (already on main); Archery Range recipe is a placeholder (two roofed square towers + half
wall), Siege Workshop keeps the Troll Quarry recipe, both pending the art-director.

## The Harpy replaces the Gargoyle (owner, 2026-12-10)

Owner: "no paid. no permission. no cartoons. you picked a gargoyle. but if we can't find something open source that will
need a different species we can find" and then "harpy would be my preference, but im not opposed to any of those others".
No CC0/CC-BY gargoyle with move, attack, hit and die clips exists (the animated ones are rips or miss clips), so unit
`wyrm` is now the **Harpy**, building `aerie` the **Harpy Eyrie**; stats, targeting (air only) and costs unchanged.

- Model: "Weekly 37 Harpy cleanup" by caffeinepainter (CC-BY 4.0, Sketchfab 756739260dc04c4b89bc38f31683eb27), auto-rigged
  on Mixamo (25 bones), clips from Mixamo: Flying (hover: `fly`/`walk`/`idle`), Mutant Swiping (claw swipe: `attack`),
  Hit Reaction (`hit`), Flying Back Death (`die`). 18.4k triangles full (Menagerie), 6.4k game LOD, no textures.
- Colour: body, crest, talons and eyes untinted; material `paint_feathers` (the wing feathers) takes the owner's colour
  (RosterEntry `paint`, horde.ts). Melee claw swipe only: no projectile, no particles.
- Size: height 76 (orc grunt 80, fire dragon 60), altitude 80.

## Every match ends: damage ranges, time limit = draw (owner, 2026-12-10)

Owner, verbatim: "yeah we should not have never ending games. i get that if both teams pick the exact same towers
then it might be a stalemate. but i think having ranges for attack damage instead of fixed values will help randomness
encourage a swing one way or another. castle fight should also have a max play time (configurable in the launch
screen). probably like 20 minutes, and after that the game ends in a draw". Supersedes "won on time" (more castle HP
at 25 min) everywhere above.

1. **Damage ranges**: every unit, Arrow Tower and castle-gun hit rolls `uniform(1 - DMG_SPREAD, 1 + DMG_SPREAD)` x its
   table damage, `DMG_SPREAD = 0.2` (one roll per attack: a splash hits everyone in it for the same roll). Mean
   unchanged, so every per-gold, TTK and tower table above still holds on average. Drawn from the game's seeded rng
   (games stay reproducible from the seed). The Rescue Strike stays a fixed 450.
2. **Time limit** (`time_limit` setting, minutes, launch screen, default 20, 5-60; same style as Bling's): at the limit
   the match ends **"Draw (time limit)"**. The end screen shows both teams as "Draw" (no winners), MATCHLOG `win` is
   `"draw"` (and `limit` is the match's own). The matchmaker only stores the result text: nothing counts it as a loss.
   The brief's live target becomes: median 12-20 min, <= 20% of matches drawn.
3. **Reproducible**: the bots ran in `set` order, which Python's per-process string hashing reshuffles, so a seed
   played a different game in each process (the flaky `test_castle_bots_destroy_a_castle`). They now run in seat order.
4. **The stalemate bug (HOLD_BACK)**: "Front line" rule 2 held archers behind the team's frontmost melee unit wherever
   it was. With an army of archers in the middle and its melee dead, the next Goblin spawned at home became the "front"
   and pulled the whole army back to the castle, every spawn; the army walked to and fro without a fight until the time
   limit (seen in a seeded 1 human + 3 bot game: 200 West archers/shamans, castles 3967/4000 at 15 min). New
   `HOLD_REACH = 300`: the line only holds a ranged unit that is at most 300 ahead of that melee unit (a front that is
   with it); further ahead it marches on, as with no melee friend. Rule 2's test (Grunt 100 behind the Archer) is
   unchanged.

Bot-only 2v2 games (8 seeds, 600 gold) after the fix: 7 end by a castle in 3-14 min, 1 is an even ranged-vs-ranged
trench that the limit draws. Known, not changed here: bots stop building once their random spot sampling finds no free
place (~36 buildings) and bank gold (10k+ late); that's balance, for the game-designer.

Tests (`test_castle_end.py`): rolls stay in range and average to the base; unit/tower/gun hits vary; the setting is in
the schema and reaches `time_limit`/`view.tl`; a draw at exactly the configured limit (summary, MATCHLOG); bots act in
seat order; 4 seeded 4-player games each end with a result (5-min limit) and a seed replays identically; a lone
Goblin at home doesn't pull an archer back. Exact-hit tests in `test_castle_roster.py` pin `DMG_SPREAD = 0`.

## The Troll returns: ground melee area (owner, 2026-12-10)

Owner, verbatim: "ill leave your judgement. the troll seems like it would be melee aoe and the catapult would be ranged
aoe". The Troll comes back as the **crowd smasher**: a ground melee unit whose club sweep hits every enemy ground unit
within `splash` of its target. Distinct from the Catapult Wagon (ranged siege area, buildings) and from the Grunt
(cheap single-target tank). All other stats, MATRIX and counters above are unchanged.

### Stats (castle.py)

| Unit (key) | hp | dmg | cd | range | speed | atk / weapon | armor | splash | hits | vs_fort | bounty |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Troll (`troll`) | 650 | 28 | 1.6 | 32 | 62 | normal / **"club"** | heavy | 40 | ground | 2.0 | 10 |

| Building (key) | cost | every | hp | income | unit price p = cost x every / 14 |
|---|---|---|---|---|---|
| Troll Quarry (`quarry`) | 160 | 18 | 600 | 3 | 206 |

- Speed 62 = the slowest melee (still > Archer 60: front-line rule 1 holds). Splash uses the existing code path
  (`spec["splash"] and kind == "u"`: one roll, every ground enemy within 40 of the target; never buildings). Land only.
- `vs_fort 2.0` (a club smashes walls, like the dragon's fire): 28 x 0.6 x 2 / 1.6 = 21 dps vs structures, so two trolls
  overpower an Arrow Tower (owner's tower rule: expensive units beat towers) without making it a siege unit (Wagon 45.7).
- **Building**: no troll building exists in BUILDINGS today. The rock-heap recipe that the Siege Workshop borrowed
  (castleBuildingsLogic `workshop`, "Troll Quarry" comment) goes back to `quarry`; the Siege Workshop gets its own
  recipe from the art-director (it was already "pending"). Troll model: the Menagerie `troll` (attack "Smash"); artist
  confirms walk, smash, hit, die clips and a game LOD; player colour per the art brief.
- **Command bar: a 13th building tile** (14 with the Rescue Strike), not a replacement: no slot is weak enough to cut
  (every spawner has a job in the counter table; Shrine and Bank are the only non-army choices). `barLayout` already
  wraps: it only adds a row at window widths 1530-1619 px (13 columns). ORDER inserts `quarry` after `stable` (melee
  group); existing hotkeys keep their keys, the Troll Quarry is **T** (unused: arrows, R, C, Esc are taken); the
  "Pick a building (1-9, 0, -)" hint adds T.

### Counter math (same formula as "Counter math"; melee splash factor)

A melee splash lands on the enemy's front edge: half its circle is our own side. So the troll counts **x1.5** vs ground
(the ranged splash units count x2), except **x2 vs Goblins**: the fastest, most numerous unit per gold surrounds it.

| Edge | Grunt | Goblin | Mino | Centaur | Archer | Shaman | Wagon | Dragon | Harpy |
|---|---|---|---|---|---|---|---|---|---|
| Troll vs | 0.84 | **1.33** | **1.42** | 1.02 | 1.49 | 0.63 | 4.9 | 0 | - |
| vs Troll | 1.19 | 0.75 | 0.70 | 0.98 | 0.67 | **1.60** | 0.21 | **inf** | - |

Equal-gold fights (1000 g each, Lanchester ODE on the table dps, ranged fire 2.2 s before contact = (170 - 32) / 62):
trolls vs Goblins: trolls win, **50% left**; vs Grunts: lose (Grunts 40% left); vs Shamans: lose in 5 s (89% left);
vs Archers alone: trolls win (31% left), like Grunts beat lone Archers (1.78, accepted above); **vs Grunts + Archers
(500 + 500): trolls lose, enemy 15% left**: Archers beat trolls behind a front, which is how they are meant to play.

- **Counters swarms**: best edge of any ground unit vs Goblins after the Centaur (1.48); 1000 g of trolls keep half.
- **Loses to** Shaman (magic x2.0 vs heavy: 1.60), Dragon (can't hit it), Grunt (1.19, the cheap tank soaks the club),
  Archers behind a front line. Harpy: neither can hit the other.
- **Doesn't dominate**: wins 5 of 9 (Goblin, Mino, Centaur ~even, lone Archer, Wagon), same as Grunt/Archer; two hard
  counters. **Counters intact**: no existing number changes, so every unit keeps its counters (Goblin, Mino and Archer
  gain one); the invariants still hold: every unit has a counter >= 1.25, none has edge >= 1 vs all 9 others.
- **Towers**: tower kills a troll in 650 / 24 = 27 s; one troll kills a tower in 38 s (tower wins vs one); two trolls
  42 dps: 3.2 s walk-in + 19 s = **22 s, lose 0** (overpowers, like 2 Minotaurs). Castle gun: 25 dps, 26 s per troll.

### HUD text (castleInfo.ts, generated)

New `strongVs` rule, before the MATRIX clause: ground melee with splash -> "Smashes crowds; weak to magic." (weakness
= the attack type dealing >= 2.0 to its armor). Weapon word "club" (`weapon` field, atk normal). Result, <= 3 lines:
"Trolls: ground melee, club, area. Hits land only. Heavy armor. Smashes crowds; weak to magic."

### Bots: placement and spending (fixes "bots stop at ~36 buildings, bank 10k+")

Cause: `_bot` samples 60 random points; random packing of 75-wide squares jams at ~55% of the 60 slots, then almost no
sample is free and the bot returns without spending, every decision, forever.

1. **Placement: any free spot, packed.** Candidates are the build area on a 15-unit lattice (x0 + FOOT + 15i,
   ZONE_Y + FOOT + 15j: 26 x 46 points; 15 divides 75, so lattice spots line up with the 6 x 10 slots). Spawners and
   the Bank take the **first free point scanning from the back edge** (far from the enemy), row by row; towers and
   shrines the first free point **from the front edge**. First-fit from both ends packs all 60 slots when only bots
   build, and still finds any lattice gap a human leaves. Cost: <= 1196 x 60 overlap checks per bot decision (2-4 s).
2. **Keep spending when full.** No free point and gold >= price(choice) + 100: sell the bot's own cheapest spawner of a
   kind it owns >= 2 of (never a Bank, a tower, or the choice's kind; ties: oldest) and build the choice in its place.
   One swap per decision. Refund is half, so each swap nets >= 95 g spent.
3. **Spend cap sanity**: a bot's max income is 20 + 30 buildings x ~2.5 = 95 g / 10 s (2 bots share 60 slots); one
   swap per 3 s spends >= 95 g, ~3x income: banked gold stays bounded. Rule to test: after minute 2, a bot's gold is
   <= 1000 at >= 90% of its decisions and never > 2000 (the price of the dearest building x 8).
4. **Choice**: `quarry` joins MELEE_SPAWNERS and ANY; enemy Goblins >= 4 -> Troll Quarry (r < 0.6), checked before
   the armor counter. Enemy trolls count as heavy (-> Shaman Hut, existing rule).

### Tests (game-dev)

pytest (single interactions, < 10 matches, each < 1 s; DMG_SPREAD = 0 where exact):
1. UNITS["troll"] / BUILDINGS["quarry"] equal the tables; 13 buildings; troll is melee (range <= MELEE), hits ("ground",),
   weapon "club"; can't target a dragon or harpy.
2. Splash: a troll hitting a Goblin with 2 more Goblins within 40 and one at 60 damages exactly 3; a nearby enemy
   dragon and enemy buildings take 0.
3. The roster test's counter-table check (recomputed in the test, troll factor x1.5 / x2 vs Goblin) passes with 10 units.
4. Tower: one troll vs a tower: troll dies, tower lives; two trolls kill it losing 0 in 22 +- 3 s.
5. Front line: `min(speed of melee ground) = 62 > max(speed of ranged ground) = 60`.
6. Bot placement: one bot, 100 000 gold, no enemy, 300 decisions: it owns 60 buildings (all slots), none overlapping.
   With 5 human buildings at off-lattice points: the bot still fills every remaining lattice gap (no free 15-lattice
   point left).
7. Bot spending: a full area and 5000 gold: within 10 decisions the bot swaps (sells one cheapest duplicate, builds the
   choice); never sells a Bank or tower. Seeded bot-only 2v2 (600 gold, 15 min): every bot's gold obeys rule 3.
8. Bot choice: vs 5 enemy Goblins, `quarry` >= 40% of 100 decisions; vs no Goblins and no heavy, `quarry` <= 15%.
vitest: castleInfo troll text equals the line above and is <= 3 lines; castle.ts ORDER has 13 buildings with `quarry`
after `stable`, hotkey T selects it, existing hotkeys unchanged; `barLayout(14, 1920).rows === 1`.

### Done means

1. Tests 1-8 and the vitest pass; the Troll renders with walk/smash/hit/die and the Troll Quarry has the rock heap.
2. Live (10+ MATCHLOG matches): bots reach >= 55 team buildings in matches longer than 15 min and no bot banks > 2000;
   the Troll Quarry is built in >= 30% of matches and holds <= 35% of spawner gold; sides with >= 3 Goblin Dens facing
   >= 1 Troll Quarry lose the field (bounty ratio) >= 60%. Failures here are a fix=game-dev retune of the numbers above.

### Built (game-dev, 2026-12-10)

- castle.py: `troll` / `quarry` as tabled; the melee splash `swing` event carries `x2, y2, r` so the client draws the
  club's sweep (an arc of the splash round the target, `sweepArc` in castleUnitsLogic.ts) over the Menagerie troll's
  own smash clip, played at `2.67 / 1.6` so one smash = one hit. No new art.
- Bots: `lattice` / `bot_spot` / `swap_out` (rules 1-2). The seeded bot-only 2v2 test runs to its end (~6 min game, ~4 s);
  the brief's "< 1 s each" can't hold for a whole match.
- Command bar: castleBar.ts holds ORDER and the keys (T = Troll Quarry); hint "1-9, 0, -, =, T".
- Buildings: `quarry` has the rock heap again. **The Siege Workshop still uses the same rock heap as a placeholder**
  (castleBuildingsLogic `ROCK_HEAP`, excluded from the "every spawner unique" test) until the art-director briefs its look.

## Performance (cto, 2026-12-11)

Target: 30 FPS (33 ms/frame) on a mid-range laptop, Chrome CPU throttled 4x, at the heaviest scene: 10 players (5v5),
both sides at UNIT_CAP 200 = **400 units** (all 10 creature kinds + Catapult Wagons, corpses lying), **120 buildings**
(60 per side, 13 kinds, 10 player colours), both castles burning, breath/boulder/sweep effects on screen.

### What the code does today (measured from code and the live models, 716355e)

| Layer | Today | Why |
|---|---|---|
| Main castles (castleSprite.ts) | ~162 draw calls per castle, x2 castles, **every frame**, + shadow pass (1024² map) + 2 GL->2D `drawImage` copies | one Mesh per kit piece (td/render/castle.ts); re-rendered each frame for smoke/fire; `preserveDrawingBuffer` |
| Building sprites (castleBuildings.ts) | ~110 live (art-director), up to **130** (13 kinds x 10 colours) + bar icons, 512² RGBA = 1 MB each | `SPRITE_CAP` only switches spawners to 384²; nothing is ever evicted |
| Units (castleUnits.ts, td/render/horde.ts) | 1 SkinnedMesh clone + own cloned materials + 1 AnimationMixer **per unit**, `frustumCulled=false`, all units passed (no culling) | Horde cap 150 per kind |
| Unit models (live /art/characters/game) | tris / draw primitives / bones: warrok 2990/1/81 (+axe), centaur 4828/**21**/79, minotaur 3000/1/59, nightshade 2996/1/68, archer 3031/6/70, troll 2997/1/64, goblin 3005/2/69 (+dagger), fire-dragon 6152/5/**169**, harpy 6416/5/22 | full-detail models on ~90 px tall units |
| Per frame on 400 units | worst ~400-2100 draw calls, ~1.4M triangles, 400 mixer updates (~25k bone matrices), per-unit `color.set(cssString)` and emissive copies, fresh `UnitDraw`/`HordeDraw` objects and arrays | |
| Compositing | 3 WebGL contexts; the units' full-viewport canvas (`preserveDrawingBuffer`) is `drawImage`d into the 2D canvas every frame (1920x1080 @ dpr 2 = 33 MB/frame) | |

No headless late-game run was made: there is no way yet to stage a 400-unit scene without a 20-minute bot match. P1
below builds it; every later number is checked with it.

### Requirements (each numbered, each with its test)

**P1. Bench scene + counters (first; everything else is checked with it).** `castle.ts` with `?bench=1` (dev and prod
build) skips the server and plays a fixed, seeded state (castleBench.ts, pure): 400 units (40 of each creature kind +
wagons, half fighting, 30 corpses), 120 buildings (13 kinds, 10 colours), both castles at 20% hp (burning), 5 breaths,
4 boulders in flight, camera at the full map. It exposes `window.__castlePerf = { calls, tris, ms: {logic, units, castles,
fx, canvas2d, gl, total}, spritesLive, spriteMB, glContexts }` averaged over the last 60 frames (calls/tris summed over
every renderer that drew this frame; `renderer.info.autoReset=false`, reset once per frame).
Test: vitest `castleBench.test.ts` (state has 400 units, 120 buildings, every kind and colour, deterministic per seed);
`arcade-frontend/scripts/castle-bench.mjs` (headless Chrome, **--mute-audio**, CDP `Emulation.setCPUThrottlingRate 4`,
1280x800, 10 s) prints `__castlePerf` and exits non-zero when any P2-P8 limit fails. The verifier runs it on every
Castle Squabble build candidate; the numbers go into the "Built" note.

**P2. Frame budget at the bench scene, 4x throttle (avg over 10 s; p95 frame ≤ 50 ms).**
logic+interp ≤ 3 ms, unit animation ≤ 4 ms, castles ≤ 1 ms avg, effects ≤ 3 ms, 2D canvas (ground, buildings, rings,
bars) ≤ 5 ms, GL submit ≤ 8 ms, UI/DOM ≤ 2 ms; total ≤ 33 ms. **Whole map: ≤ 150 draw calls and ≤ 300k triangles
per frame** (castles ≤ 10 avg, units ≤ 60, wagons ≤ 8, effects ≤ 10, the rest headroom). Test: castle-bench.mjs.

**P3. Main castles: cached, merged, no per-frame shadow.** In castleSprite.ts / td/render/castle.ts:
(a) merge each castle stage's static kit pieces into one geometry per material (`BufferGeometryUtils.mergeGeometries`,
team colour via the `aPaint`/`uPlayer` path the buildings already use): **≤ 8 draw calls per castle render** incl.
fire/smoke points; (b) re-render a castle only when its stage, burning flag, colour or pixel size changes, or at
**≤ 10 Hz** while burning (smoke/fire); otherwise return the cached canvas; (c) `shadowMap.autoUpdate = false`,
`needsUpdate = true` only on stage change; (d) one shared renderer for both castles stays, no new context.
Test: vitest `castleLook.test.ts`: pure `castleNeedsRender(prev, next, now)` returns false for an unchanged intact
castle over 60 frames and true ≤ 10 times/s burning; headless: castle calls per frame ≤ 10 avg (P1 counter).

**P4. Building sprites: a real cap by memory, bake once per kind.** In castleBuildings.ts / castleBuildingsLogic.ts:
(a) bake each kind **once** as two images: stone/shading (paint areas neutral) + paint mask (alpha where `aPaint`=1);
the per-player image is a 2D composite (mask tinted with `source-in`, multiplied over the base), no GL render per
colour; (b) composite size = on-screen need, not 512: `px = clamp(step(bakedAt * f.s * dpr), 256, 512)` with steps
256/384/512, re-composited only when the step changes; (c) **≤ 48 MB** of live building canvases in total
(`spriteMB`, base+mask+composites), LRU-evicting composites whose (kind, colour) is not on the map or in my bar;
(d) the sort in the draw loop is done once per snapshot, not per frame (`[...g.b].sort` today).
Test: vitest on pure `spriteBudget(entries, need)` (eviction order, MB sum ≤ 48 for 13 kinds x 10 colours at dpr 2)
and `bakeStep(px)`; headless: `spriteMB ≤ 48`, `spritesLive ≤ 13 x 2 + composites in use`.

**P5. Units: instanced, GPU-animated, one draw per kind.** Replace per-unit SkinnedMesh clones in castleUnits.ts with
an `InstancedMesh` per creature kind using a **vertex animation texture** (VAT) baked at load from the model's clips
(walk/run/fly, attack/shoot, die; 15 fps; RGBA16F positions + normals; per-instance attributes: clip, phase, rate,
side colour, fade). No AnimationMixer per unit; side colour is an instance attribute (no cloned materials; no
`color.set(string)` per frame). Corpses are instances on the die clip's last frame with a fade attribute.
Limits: **≤ 1 draw call per creature kind** (≤ 12 incl. weapons merged into the body), VAT memory ≤ 2 MB per kind,
≤ 20 MB total; animation CPU ≤ 4 ms at 400 units (only instance-attribute writes). Frustum: cull per instance on the
CPU against the visible rect + MONSTER_PAD (castle.ts `visible()`), so off-screen units cost no vertices.
Test: vitest `castleUnitsLogic.test.ts`: pure `vatFrame(clip, phase, t, fps)` and `instanceSlots` (stable slot per
unit id, freed on fade-out, cap per kind = UNIT_CAP x 2); headless: units calls ≤ 12, units ms ≤ 4.
(If VAT slips, interim fix with the same tests' limits relaxed to ≤ 60 calls: one shared material per (kind, side),
mixer updates time-sliced to every 2nd frame beyond 100 units, frustum culling on with a fixed bounding sphere.)

**P6. Unit model detail (artist).** Battle LOD per creature: **≤ 750 triangles, 1 primitive, 1 material, one
≤ 1024² texture atlas, ≤ 70 bones** (fire-dragon 169 and centaur 21 primitives are the outliers), weapon merged in.
At the full-map camera a unit is ~90 px tall at dpr 2; 750 tris is the most that reads at that size. 400 x 750 =
300k tris = the whole-map cap, so P5's frustum culling and ≤ 260k units tris on screen hold the cap.
Test: `arcade-frontend/scripts/check-models.mjs` (or vitest reading the .glb headers) asserts tris/primitives/
bones/texture size for every CASTLE_ROSTER model; the Menagerie/TD keep the full models.

**P7. Catapult Wagons and effects.** WagonFleet: one `InstancedMesh` per wagon part (body, wheel, arm, boulder):
**≤ 6 draw calls for all wagons**; boulders pooled (no `new Mesh` per shot). BreathFx and castle particles: ≤ 1200
live particles total, one Points draw per system, buffers preallocated. Test: vitest that `fire()` 50 times allocates
no new Mesh after warm-up (pool size); headless wagons+fx calls ≤ 14.

**P8. One composite, no per-frame GPU->2D copy, no GC spikes.** Stack the units' WebGL canvas as a DOM layer between
the 2D ground/buildings canvas and a 2D overlay canvas (rings under, hp bars/strikes/HUD over), `preserveDrawingBuffer:
false`, so the full-viewport `drawImage(img)` per frame goes away; castle canvases are only copied when P3 re-renders.
Per-frame allocations: reuse `UnitDraw`/`HordeDraw` arrays and the `byKind` map; no `filter/map/sort` copies of the
unit list per frame. Limits: ≤ 3 WebGL contexts (castles, bakes, units; bakes may share the castles' renderer),
**no GC pause > 5 ms** and heap growth ≤ 1 MB/s in the 10 s bench (Performance trace / `performance.memory`).
Test: vitest that `CastleUnits.render` called twice returns the same internal arrays (identity); headless bench
prints `glContexts ≤ 3` and the heap slope.

**P9. Server tick (already incremental, keep it so).** castle.py uses the per-tick spatial GRID and UNIT_CAP 200 per
team. Requirement: the 400-unit tick ≤ 10 ms on a Pi 5 (≤ 20% of the 50 ms tick). Test: pytest
`test_tick_cost_400_units` (seeded 5v5 at UNIT_CAP, median of 50 ticks, budget scaled 3x for CI hosts slower than a
Pi; record the Pi number once with `kubectl exec`).

### Order for the game-dev

P1 (bench) -> P3 (castles, small) -> P4 (sprites) -> P8 (compositing, allocations) -> P5 (VAT units) + P7; the artist
does P6 in parallel (battle LODs as separate `*-battle.glb`, so TD/Menagerie keep their models). Report the P1
numbers before and after each step in "Built".

### Built (game-dev, 2026-12-11): P1 bench

`/castle-squabble?bench=1` (dev and prod; `&zoom=game` = the server's 2600 view on the West castle, `&seed=N`) runs
the real client on castleBench.ts's seeded scene at 10 Hz: 400 units (40 per kind incl. wagons, half fighting), 6
deaths/s (~30 corpses), 120 buildings (13 kinds, 10 colours), castles at 20% (stage 4, burning), a breath every
0.2 s and a boulder every 0.25 s. Counters: castlePerf.ts (`window.__castlePerf`: 60-frame means; `ms.ui` added for
P2's UI/DOM line; `groupCalls` per renderer: castles / units / bakes). Bench: `node arcade-frontend/scripts/castle-bench.mjs
--url http://localhost:5300/castle-squabble?bench=1 [--shot x.png] [--only P3,P4]` (Node 16 ok: CDP over
`--remote-debugging-pipe`; 15 s unthrottled warm-up, then 4x, 10 s; `--swiftshader` for a GPU-less host). Not
measured yet: P8's GC-pause trace (the bench prints the heap slope only).

Bench numbers (M2 Mac, headless Chrome, Metal, 1280x800 at dpr 2, 4x throttle, whole map):

| Step | total ms | p95 ms | units | castles | canvas2d | gl | calls (castles) | tris | sprite MB (live) | GL ctx |
|---|---|---|---|---|---|---|---|---|---|---|
| before (P1 only) | 199 | 321 | 27.2 | 4.87 | 2.51 | 163.6 | 2721 (280) | 1.57M | 102.2 (121) | 3 |
| P3 castles | 191 | 343 | 28.3 | 1.47 | 3.02 | 157.0 | 2433 (8) | 1.55M | 102.2 (121) | 3 |
| P4 sprites | 182 | 319 | 26.3 | 1.27 | 2.12 | 151.7 | 2433 (8) | n/m | 4.9 (147: 26 bakes + 121 in use) | 3 |
| P8 layers | 168 | 255 | 25.4 | 1.22 | 2.10 | 138.6 | 2463 (8) | 1.56M | 4.9 (147) | 3 |

P3 (castleSprite.ts + castleMerge.ts; td/render/castle.ts untouched, so Tower Defense and the Stronghold copy are
unchanged): the castle's own static meshes move to layer 1 and merged copies per look draw instead (the kit's 7
colour-map copies count as one look): stage 4 burning = 8 draws (kit, plinth, 2 rubble, cracks, fire, smoke, embers);
re-merged + shadow redrawn (`shadowMap.autoUpdate = false`) only on a stage change. Re-render by `castleNeedsRender`:
on stage / fire / colour / px change, else ≤ 10 Hz while smoking (stage ≥ 2) or burning, and when both castles only
need an animation frame the staler one renders (one castle render a frame). At the bench's 3 fps that is 8 calls a
frame; at 30 fps it is ≤ 5.3. Look: game-zoom shots at 100%, 50% and 20% castle health match before/after (flags'
slow sway is now frozen between stage changes: invisible at game zoom).

P4 (castleSpriteLogic.ts, castleBuildings.ts `sprite()`, castleKitGeometry.ts `bakeLinear`): each kind is baked
twice in GL at 512 (paint black, paint white; tone mapping off, lights / 3, so the linear lit colour fits 8 bits),
cropped to its content; a player's sprite is a 2D per-pixel composite `black + c x (white - black)` then three.js's
ACES filmic curve and sRGB encoding, i.e. the same pixels as the old GL bake per colour (lighting is linear in the
painted albedo), not the brief's `source-in` multiply (that would lose the paint's lighting and tone curve). Size =
`bakeStep(bakedAt x f.s x dpr)` (256/384/512: map 256, game zoom 384), re-composited on a step change; LRU under
48 MB (`spriteBudget`: never in use, never a kind's bakes); the buildings sorted once a snapshot. Bench: 102.2 MB ->
4.9 MB (map), 8.1 MB at game zoom (bakes 2.2 MB). Game-zoom shot of the building grid matches P3 by eye. The old
`get(kind, player)` (one GL bake per colour) stays for bling.ts and the review tools.

P8 (castle.ts, castleUnits.ts, castleUnitLists.ts): the units' WebGL canvas (`preserveDrawingBuffer: false`) is a DOM
layer, clipped to the view and moved by a CSS transform, between the 2D ground/buildings canvas (rings drawn there,
under the units) and a new 2D overlay canvas (HP bars, strikes, ghost, breath, sweeps, effects, HUD text); the layers
follow the canvas when the HUD moves it. No per-frame `drawImage` of the GL image. The unit lists (per-kind Horde
draws, wagons, last positions) and castle.ts's draw list are pooled: no per-frame Map / filter / map / objects. 3 WebGL
contexts. Heap slope on the bench: 1.5 MB/s (limit 1): what is left is outside P8's lists (`blendRows`' 400 rows a
frame in util.ts, Horde internals): deferred, with the GC-pause trace. Look: game-zoom shots match P3 (units on their
rings, bars and text on top).

### Built (game-dev, 2026-12-11): P5 VAT units, P7 wagons, heap, map-zoom castle fix

Bench, same Mac and settings (local prod build + private art, whole map, 4x; "before" = live 4f679fa code run here):

| Step | total ms | p95 ms | units | castles | canvas2d | gl | calls (units group) | tris | heap MB/s | GL ctx |
|---|---|---|---|---|---|---|---|---|---|---|
| before | 206 | 406 | 30.2 | 1.29 | 2.72 | 170.6 | 2426 (2418) | 1.54M | 0.35 | 3 |
| P5 VAT units | 11.7 | 21.9 | 3.04 | 0.75 | 4.22 | 2.29 | 56 (53) | 1.65M | 1.07 | 3 |
| + P7 wagons, heap, castle fix | 8.4-10.7 | 23-24 | 2.4-2.7 | 0.67 | 4.06 | 1.4-2.1 | 54 (51) | 1.66M | 0.4-0.87 | 3 |

Game zoom, unthrottled: 14 -> 60 fps (total 73 -> 3.3 ms). P2 passes except triangles (1.66M; P6's battle LODs) and
P5's call line (51: the full models' materials, centaur 12, archer 5, harpy 5, fire-dragon 4, warrok/goblin 2 with
their weapon; becomes 1 a kind with P6).

P5 (castleVat.ts, castleVatLogic.ts; td horde.ts gains the shared `loadCharacter`, TD unchanged): at load each kind's
character (same model, clips, hand weapon, centaur/flier clips as the Horde) is posed through its gait, attack and die
clips at 15 fps; every vertex (skinned on the CPU once) goes into a VAT (RGBA16F position, RGBA8 normal, one extra row
per clip so frame f+1 never reads the next clip). One InstancedMesh per kind, one draw per model material; per unit only
instance data is written (matrix, the two clip frames being cross-faded with their weight, fade, side colour). The
Horde's behaviour is kept: 0.15 s cross-fades, gait rate from ground speed, attackRate/attackStart, fliers' altitude and
death fall, corpse lie 4 s + fade 1 s (now a dissolve: instances stay opaque). Paint materials (Harpy wings) take the
side colour per instance. Units outside the rendered rect + 3 x PAD are not written (game zoom: ~34 of ~45 a kind).
Slots: stable per unit id, freed on fade-out, cap UNIT_CAP x 2 = 400 a kind. VAT memory with the full models: 52 MB
(harpy 11.2, dragon 8.8, troll 6.2, rest 2.9-5.6; limit 20 MB / 2 MB a kind needs P6's LODs: ~0.6 MB a kind). Swapping a
model for its battle LOD is a file change (modelUrl). Bench probe: `window.__castleUnits.vatMB` / `.drawn`.

P7 (catapultWagon.ts, shared with the Menagerie): each wagon keeps its node tree (all the pose code unchanged), its
meshes are never drawn; every kit mesh is one InstancedMesh (frame, arm, near wheel, far wheel (the kit's two wheel
shapes), rock, flag: 6 draws for all wagons and flying boulders), written from the posed world matrices; side colour
(banner) and wreck fade per instance; stone grain through the instance matrix. Boulders from a fixed pool (2 a wagon),
wrecked wagons' trees reused. Breath fx unchanged (TD's shared flame: one draw per jet + one for the ground fires).

Heap (util.ts RowBlender): the blended unit rows and the id map are reused (the map only rebuilt per snapshot); team
colours, scoreboard and castle health built once a snapshot. Slope now 0.4-0.87 MB/s (noisy; limit 1).

Map-zoom castle bug: the castle's smoke/fire particles had a fixed point scale tuned for the game zoom's 283 px sprite;
at the map's 148 px they drew twice as big and the smoke, clipped by the sprite's edges, hid the castle (dark square).
`fxPointScale(px)` (castleLook.ts) scales them with the sprite: same at game zoom, the ruin shows at map zoom.
Look: game-zoom shots before/after match by eye (units, Harpy colour wings and hover, dragons, centaurs, wagons with
side banners, burning castle).

## Feedback 2026-12-11: upgrades, grid, bigger build area, forward only, harpies, arrows, centaurs (owner)

Owner, verbatim: "castle fight feedback: units must be upgradable, snap all towers to a grid so they are easier to place
efficiently, buildable area needs to be considerably bigger. add 2x as much space behind the castle, zoom out by 20% and
then expand the buildable area vertically. units can never ever go backwards. they will go forwards to the castle if
there is nothing to fight in front of them. harpy range detection is bad. it needs to be way bigger. harpies need more
stuff to do. archers are firing lasers instead of arrows. centaurs have bows but are melee"

**Goal.** A bigger, grid-snapped build area seen from 20% further out; spawner buildings upgrade their units; armies
only ever march forward; harpies find fliers from far away and have a job when there are none; every arrow is a
visible arrow; the bow-carrying centaur becomes a mounted archer.

**Design calls (planner, no owner question needed; the owner can overrule any):**
1. "Snap all towers to a grid" = every building snaps to the CELL 75 slot grid (supersedes the 2026-12 "no grid" rule
   for Castle Squabble only). Server snaps `build` x/y to the nearest slot centre; the client ghost snaps and draws the
   slot grid of your area while a building is picked.
2. Geometry (math, not simulation): "2x space behind the castle" = COLS 6 -> **12** (900 wide). "Zoom out 20%" = the
   view shows 1.25x the height: H 840 -> **1050** (`s = view.h / H` stays). "Expand vertically" = ROWS 10 -> **13**
   (975 tall, ZONE_Y = CASTLE_Y - 487.5 = 37.5). 156 slots a team (was 60). CASTLE_X = 30 + 900 + 75 = **(1005,
   W-1005)**; gap stays **3040** (castle-to-castle march times unchanged; a back-column spawner adds up to 900 / speed s, see step 3) so **W = 5050**. CAM_VIEW_MAX stays 2600: MacBook 1512x860
   sees 2457 (castles-apart margin 243), 1920x1080 2328, 1366x768 2589; 1280x720 (3231) is pillarboxed to 2600.
   Middle shows no castle (2525 +- 1300 vs pads 1175 / 3875: margin 50). Scrolled to an edge the whole castle
   (to 1125) shows at every listed window (min V 1704). Units and buildings draw 20% smaller on screen (the zoom-out).
3. "Never go backwards": a unit's x never moves toward its own castle (West: x never decreases; y free). It only
   targets enemies in front of it or within its own reach behind it (hit without stepping back); RECALL_R / home
   recall is removed (supersedes "walk to defend your castle", 2026-12-07). HOLD_BACK and the Harpy escort stop a
   unit, never pull it back. Home defense = fresh spawns (they appear behind the castle, so threats are in front),
   towers, castle gun, Rescue Strike.
4. Upgrades: each spawner building has levels 1-3, bought in a popover (memory "shop is a popover": click your own
   building -> popover with Upgrade · N gold and Sell; shift-click sell stays). Units spawned after an upgrade carry
   that level (hp/dmg multipliers, rank pips); existing units keep theirs. Numbers from the game-designer (step 3).
5. Harpy: aggro **450** for fliers (game-designer may tune) so it finds dragons/harpies across the lane height. New job
   that keeps the owner's taxonomy (melee air hits air only): with no flier to fight it **shrieks** over the front,
   rattling enemy ground units in a radius (slower attacks for a few seconds; no damage). HUD drops "useless if no
   enemy fliers".
6. Centaur = mounted archer (reverses 2026-12-10 "supposed to kick": the model carries a bow): ranged, arrows (pierce),
   hits land only, fast skirmisher; still the light-unit hunter. Archer keeps its niche (game-designer): Centaur range ~120-130
   (> HOLD_BACK + 30 = 110) vs the Archer's 170 and air, lower dps per gold, more hp. HOLD_BACK keeps it behind the front, so front-line
   rule 1 (ranged slower than melee) exempts it. Needs a draw-and-loose clip made in code like its other clips.
7. "Lasers": pierce shots (Archer, Centaur, Arrow Tower) fly as arrows on a short arc (flight = dist / ~700 u/s),
   pooled instances; the server's damage stays instant. Magic, siege and the castle gun keep their effects.

**Steps** (each built, tested, deployed on its own via `scripts/deploy.sh`; tech requirements U1-U14 in
docs/tech/castle-squabble.md, cto review 2026-12-11 folded in; art-director reviews 2026-12-11 folded in; the art brief
docs/art/castle-squabble.md is written by the art-director in mode=brief before step 1):
1. **Bigger area + grid snap** (game-dev; arcade-backend, arcade-frontend). castle.py constants (call 2); `build`
   snaps to the slot centre; slot index `self.slots[(team, col, row)] -> bid` updated on build/sell/raze (U2),
   `occupied` = one lookup; bot lattice = the 156 slot centres (LATTICE = CELL); running counters for income and tower
   count (no per-call sums in `price`/`income`/`view`). Local building search: per-team building index so
   `_find_target` checks only buildings in aggro / towers in range + NOTICE (U3a). Client: castlePlace.ts snaps; slot
   grid overlay cached per zoom step and drawn only while placing (U10); buildings drawn into a cached layer canvas per
   build area, <= 2 drawImage/frame, redrawn only on list/level/damage/zoom-step change (U7). Ground stays patterns (U11).
   Tests: test_castle_bigmap.py geometry with the new numbers (gap, middle, edge, area inside map, 156 slots); build at
   (x+20, y-30) lands on the slot centre, a second build in that slot fails and costs nothing; slots dict stays in sync
   through build/sell/raze (U2); call-count test: `_find_target` checks <= 30 buildings with 312 on the map (U3);
   bot fills all 156 slots; tick test at 400 units + 312 buildings + 40 Harpies at aggro 450: CI asserts median of 20
   ticks <= 20 ms, target **<= 3 ms Mac / <= 10 ms Pi 5** (U1), both numbers recorded in "Built" (Pi via `kubectl exec`);
   if the Pi median is > 5 ms raise the arcade-backend CPU request 50m -> 250m (U13), report either way; vitest
   castleCamera windows recomputed for H 1050, castlePlace snap, `layerNeedsRedraw`, overlay cache key. castleBench.ts
   raised to 312 buildings (12 x 13 a side, levels 1-3 mixed once step 4 lands), new H/W/area; re-report the P1 row
   (U14): canvas2d <= 5 ms at 4x, sprite memory incl. layers <= 48 MB (U7). Look (art brief): grid = thin low-alpha
   stone-grey or player-colour lines, ghost translucent and snapped, no neon; paving covers the whole 12 x 13 area and
   the extra space behind the castle, no seams/stretch, no blank ground at map edges, no paving moire. Then
   **art-director review** (game zoom + map): squint test at the new zoom (silhouettes; all 13 spawners distinguishable).
1b. **Snapshot size** (game-dev; arcade-backend, arcade-frontend). Send `b` only when the building list changed
   (`bv` version: build/sell/raze/upgrade), damaged-building hp as a small `bh` list `[id, hp]`; unit rows add `lvl`
   only when > 1 (U5). Tests: pytest at the U1 state, steady snapshot <= 10 240 bytes compact JSON per player, with a
   building change <= 24 KB, 10-player match <= 1 MB/s; vitest client merge rebuilds the same building list.
2. **Forward only** (game-dev; arcade-backend, arcade-frontend). End of each move: one `max`/`min` against the unit's previous x, after
   the separation push (U4); "in front or within own reach behind" filter inside the existing `_near` loop; recall
   removed and `threats` dropped from `_index` (U3b); HOLD_BACK/escort stand instead of retreat. Tests: 60 s seeded
   bot match, every unit's x monotone per tick; enemy passing behind a Grunt is ignored; a unit with nothing ahead walks
   to the castle; a unit whose lock/target falls behind its reach retargets ahead or walks on, never stands still;
   replace test_recall_radius; front-line tests still pass; U1 tick test re-run. Client (castleVat gait):
   a unit held (HOLD_BACK/escort) or pushed only in y plays idle, never the walk clip sideways/backwards (no foot
   sliding); it faces its move direction, or the enemy it is hitting (incl. one in reach behind it). vitest: gait/facing
   from x/y velocity and target (held + y drift -> idle; target behind -> faces it).
3. **Balance brief** (game-designer brief -> level-designer -> game-designer review; -). Upgrade levels (costs,
   hp/dmg multipliers, income, per-gold math), Centaur ranged stats, Harpy aggro and shriek numbers (shriek cooldown
   >= 2 s, radius <= 200 per U3d), recomputed counter table (every unit has a counter >= 1.25, none dominant), bot
   upgrade rule. Math only. Game-designer review points (2026-12-11):
   a. Shriek: hits at most ~5 enemy units, slow 15-25%, non-stacking; Harpy value per gold stated; Eyrie vs no enemy
      fliers edge per gold < 1.0 but > 0. Restate the roster rules: Eyries vs no enemy fliers <= 1 per match; bots never
      build `aerie` vs no fliers (roster test 8 stays).
   b. Centaur vs Archer: Centaur range ~120-130 (> 110), lower dps/gold, more hp; Archer keeps 170 + air. Test: no unit
      weakly dominates another across every opponent.
   c. March time per build column (col 1 at the back adds up to 900 px): front = fast, back = safe is a real choice;
      check the bot back-edge fill still makes sense.
   d. Castle gun 300 now covers ~11% of the build area (was 29%): check Fire Dragon raids on back rows and the Arrow
      Tower's x0.5 vs air as home AA.
   e. Upgrades: break-even vs building another copy (hp x dps x1.56 vs 2x stream + income); upgrades are the late sink
      once slots / UNIT_CAP 200 bind; recheck the bot bank rule (gold <= 2000) with upgrades.
   f. Counter edges >= 1.25 hold at equal levels; state the level gap at which a counter fails per gold.
4. **Upgrades** (game-dev; arcade-backend, arcade-frontend). `act: "upgrade"`, building `lvl`, unit `lvl` (view only
   exposes `lvl`, U6f), popover via shop.ts (Upgrade, "Upgrade all <kind> · N gold", Sell; states what it gives, e.g.
   "+25% hp/dmg, new units"), HUD text, bots per brief, MATCHLOG upgrades; building layer redraws on a
   level change (U7). Security tests (U6): another player's (same-team) building fails; at level cap fails; without gold
   fails and gold unchanged; non-spawner fails; float/str/negative/unknown id is a no-op; after the match ends a no-op;
   price from the server table only (message `lvl`/`kind`/price ignored); sell refunds half of everything paid
   (build + upgrades); slots stay in sync through upgrade. Also: new spawns carry the level, old units don't; bot
   upgrades; vitest popover + info text <= 3 lines. Level shown by a plain placeholder until step 7's art. Re-report
   the P1 row (U14).
5. **Art: Centaur draw-and-loose clip** (art-director brief -> artist -> art-director motion review; arcade-frontend).
   Runs before step 6 so the ranged Centaur ships with its bow clip: never deploy a kicking centaur that emits
   arrows. Code-made like its gallop, one more VAT clip row, bow merged into the body draw, VAT within P5/P6 limits (U12); loose
   frame marked for step 8's arrow release. Review via scripts/art-motion.py (side/front/game) ending "PASS (pending
   owner motion check)"; GIF listed for the owner. Credits note the code-made clip. Deploy.
6. **Centaur ranged + Harpy aggro/shriek** (game-dev; arcade-backend, arcade-frontend). Stats from step 3, Centaur on step 5's bow clip; air-only
   units scan a per-team flier list built in `_index`, not `_near(450)` (U3c); shriek = one `_near` per shriek, slow
   stored as `slow_until` on the unit (U3d); `shriek` event -> ring fx pooled (cap 32) in the existing overlay pass,
   <= 0.2 ms (U10), muted fast-fading ripple (not a shield bubble, no neon; art brief); the Harpy's shriek clip from
   step 9 (until then its attack clip); a visible slowed cue on rattled enemy units (overlay pass);
   castleInfo/info.ts texts ("centaur javelins" gone). Tests: taxonomy; centaur shoots from range and
   is held behind the front; harpy acquires a dragon at 440 / not 460; call-count: a Harpy retarget with no enemy
   fliers touches 0 ground units; shriek slows only enemy ground units and expires.
7. **Art: arrow mesh + upgrade look, stills** (art-director brief -> artist -> art-director review; arcade-frontend).
   Arrow ~1.5x real scale, pale fletching, <= 24 tris, consistent with the Effects page arrows (CC0 source or Erika's
   arrow prop, credited). Upgrade look: each level adds stone, player-colour banners, iron/brass; no glow, stars or
   cartoon; levels 1-3 distinct at the game camera; a small overlay (3 images or 2D strokes, not a composite per kind x
   colour x level); rank pips = small metal chevrons readable at ~72 px, as an instance attribute or in the existing
   overlay pass, no extra draw calls, <= 0.3 ms at 400 units (U8). Shown first on the buildings review page with a
   level toggle, then in game. Bench `spritesLive` and `calls(units)` unchanged; re-report P1 (U14). Deploy.
8. **Arrows, not lasers** (game-dev; arcade-frontend). Pool/arc code only, using step 7's mesh: pierce `shot` (Archer,
   Centaur, Arrow Tower) -> one instanced arrow draw, pool cap 512 (oldest recycled), no allocation per shot, flight =
   dist / 700 capped at 0.6 s, analytic arc, nose-first and pitching down along the arc; spawned at the bow (Archer,
   Centaur) or the ballista top (Arrow Tower), released on the clip's loose frame; the Archer shows a drawn arrow;
   vanishes on hit; pierce "line" fx removed; magic/siege/castle gun unchanged (U9). vitest: fire 1000 -> live <= 512,
   pool array identity unchanged after warm-up, `arrowPos(t)` apex/flight/pitch, spawn offset per shooter; bench adds
   ~60 pierce shots/s and reports calls (arrows <= 1 call, <= 0.5 ms at 300 live, fx group <= 10 calls). Then
   **art-director motion review** of arrows in flight. Re-report P1 (U14).
9. **Art: Harpy shriek clip** (art-director brief -> artist -> art-director motion review; arcade-frontend). Head
   back, wings flared, continuous wingbeat throughout (fliers always flap); body reacts (secondary motion). Same motion
   review and owner GIF as step 5; credits note the clip source. Deploy.

**Done means** (verifier, live castle-squabble at 1512x860, 1v1 vs bots):
1. The view shows the full 1050 height (units visibly ~20% smaller than before); your area is 12 x 13 slots with the
   castle in front of it; with a building picked the grid shows and the ghost snaps; buildings land on slot centres.
2. Over 3 minutes of watching, no unit ever steps back toward its own castle; units with nothing in front walk on to
   the enemy castle.
3. Clicking your spawner opens a popover; Upgrade spends gold, the building shows its level and new units show rank.
   Levels 1-3 are visibly distinct at the game camera; rank chevrons are readable.
4. Harpies engage enemy dragons from far across the lane; with no enemy fliers they visibly shriek over the front
   (shriek pose with wingbeat, muted ripple).
5. Archers, centaurs and towers shoot visible arrows (no lines) that leave the bow / ballista, fly nose-first pitching
   down along the arc and vanish on hit; magic and siege effects unchanged; centaurs shoot from range with bows.
   Held or y-pushed units don't moonwalk or foot-slide.
6. All pytest/vitest pass; "Built" records the tick at the max state (Mac <= 3 ms, Pi <= 10 ms), the snapshot size
   (<= 10 KB steady) and the P1 bench rows after steps 1, 4, 7, 8 within the P2 limits.
7. GIFs of the Centaur loose and the Harpy shriek are listed for the owner's motion check; credits list the arrow
   source and the code-made Centaur and Harpy clips.
8. Live, over 10+ MATCHLOG matches: median match 12-20 min, <= 20% draws; upgrades bought in >= 50% of matches
   longer than 8 min; no unit kind/level > 35% of spawner gold; every spawner (incl. Archery Range, Harpy Eyrie) built
   in >= 30% of matches; sides with 3+ Eyries vs no enemy fliers win <= 50%. Failures: a game-designer retune.

### Built (game-dev, 2026-12-11): step 1, bigger area + grid snap

Server (castle.py): W 5050, H 1050, 12 x 13 slots a team (156), CASTLE_X (1005, 4045), ZONE_Y 37.5, gap 3040.
`build` snaps to the slot under (x, y) (`slot_at`), rejects a taken slot or one outside the area at no cost;
`self.slots[(team, col, row)] -> bid` kept on build / sell / raze (`_drop`), `occupied` = one lookup; LATTICE = CELL
(the bot lattice is the 156 slot centres); per-player running `binc` / `towers` counters feed `income` / `price` / `view`.
U3a: buildings by CELL bucket per team (rebuilt only when a building comes or goes), `_find_target` ring-searches round
the unit and stops once a ring can't be nearer: at most **23** buildings checked with 312 on the map (test: <= 30, and
the same target as the old full scan). The nearest-enemy-unit loop in `_find_target` walks the grid cells inline (no
list, no per-unit calls; same result). `aggro(spec)` reads an optional `aggro` key (step 6's Harpy 450 plugs in there).

Tick at 400 units (40 Harpies at aggro 450) + 312 buildings, median of 20-200 ticks:
- dev Mac (M2, Python 3.11, machine under load avg 6-10 from other sessions): **3.1-4.2 ms** (old code at 120
  buildings on the same box at the same time: 4.0-6.2 ms). The <= 3 ms target is not met under that load; CI ceiling 20 ms passes.
- **Pi 5** (lab-node-1, `kubectl exec` into arcade-backend, Python 3.12): **6.4 ms** (a quarter of the units raiding
  build areas) / **8.7 ms** (all 400 in one mid-map clash). <= 10 ms holds; > 5 ms, so per U13 the arcade-backend CPU
  request goes 50m -> **250m** (infra/k8s/arcade/backend.yaml, checked in test_k8s.sh).

Client: castlePlace.ts snaps (`slotAt`, `placeAt` -> slot centre, `gridLines`, `gridKey`); the slot grid (bone grey
hairlines, 1 css px, one cached Path2D per area) shows only while a building is picked; the ghost is the real sprite in
your colour at alpha 0.55 with the slot outlined at 0.45, invalid = desaturated at 0.35 with a muted brick-red outline
(art brief step 1). castleLayer.ts + castle.ts: each team's buildings are drawn into one cached canvas at the zoom step
(px per unit, dpr <= 2, 1/20 steps), redrawn on a list / damage / level / zoom step change (incomplete while sprites
are still being made: retried every 100 ms): **2 drawImage a frame** for all buildings; HP bars (damaged only) and the
shift-sell outlines moved to the overlay. Layers count in `spriteMB`. Ground: grass fills the whole map, paving still
gate to gate (unchanged patterns, U11). Camera tests recomputed for H 1050: 1280x720, 1366x768, **1512x860** and
2560x1080 now show the full 2600 cap and are pillarboxed (the plan's "1512x860 sees 2457" assumed a taller view than the
fixed two-row command bar leaves: 556 px tall -> 2855 wide uncapped); 1920x1080 2598, 1024x768 2317, 1600x1200 1875.

P1 bench (castleBench.ts: 312 buildings, 12 x 13 a side; M2 headless, 4x, dpr 2, local prod image):

| zoom | total ms | p95 ms | units | castles | canvas2d | gl | calls (units) | tris | sprite MB (incl. layers) |
|---|---|---|---|---|---|---|---|---|---|
| map | 7.08 | 26.9 | 2.47 | 0.49 | **1.61** (was 4.06 at 120) | 1.64 | 54 (51) | 1.65M | 6.9 |
| game | 6.02 | 25.1 | 1.84 | 0.48 | 1.41 | 1.45 | 54 (51) | 1.24M | 15.1 |

Same P2 fails as before (triangles and the units' calls wait for P6's battle LODs). Art-director review (squint test
at the new zoom) still to do.

Live fix (2026-12-11, missing units): a killed unit still listed by a later snapshot re-took its corpse's slot (one
instance in both the live and the dead list); when the corpse faded its slot was freed under the live unit and a
newcomer took it, so one of the two vanished (empty rings, 30+ by minute 5). `UnitRoster` (castleVatLogic.ts) now owns
the bookkeeping: a corpse's id can't re-enter live until the corpse is gone (then it gets a fresh slot), and only a
slot's owner frees it. Tests: killed-id-still-listed, fade-end-after-reuse, revival, 20000-step seeded fuzz.
Wagon "grey, half-faded" check: same frame, the batched wagons and an in-page rebuild of the pre-P7 per-mesh stone
material look the same; live instances have fade 1, opaque, same colour/roughness. No material regression found.

### Built (game-dev, 2026-12-11): step 1b, snapshot size (U5)

Server (castle.py `view(pid, since)`): every snapshot carries `bv` (the building-list version, bumped on build / sell /
raze; step 4's upgrade must bump it too). The list `b` goes only when the socket's held version differs: room.py keeps
`view_sent[consumer] = ((game, viewer), bv)` for games with `view_since`, cleared on disconnect and on a new game, so a
join, late join or reconnect (a new socket) gets the full list. Damaged buildings' hp go every snapshot as `bh` =
`[[id, hp 0..1]]` (absent = all whole). Units: the row format was 15 KB at 400 units (the cto's 6.3 KB was measured
below the cap), so the steady limit needed a smaller unit encoding too: `u` is one flat int list, 5 a unit (id minus
the previous id; code = ((kind index x 3 + lvl - 1) x 2 + team) x 2 + fighting; x; y; hp %), kind order in static
`ukinds`. The level rides in the code ("lvl only when > 1" costs 0 bytes at any level). Client: castleSnap.ts
`BuildingList.merge` (same array back while nothing changed, so sorting/layer signatures run only on a change) and
`decodeUnits` turn it back into the old rows in `state()`; nothing else in the client changed.

Measured (test_castle_snapshot.py, U1 state: 312 buildings, every 5th damaged, 400 units with 6-digit ids, mixed hp,
80% fighting, 10 players): steady **8.5 KB** per player (limit 10 240), with a building change **21.3 KB** (limit 24 KB),
10 players at 10 Hz with one building change in the second **0.98 MB/s** (limit 1 MB/s). Was 28.7 KB a snapshot.

## Feedback 2026-12-11: fill the screen (owner)

"there is a lot of unused screen real estate in castle fight. expand the view port horizontally to fill the screen.
in general, we should not have unused space."

Supersedes the `CAM_VIEW_MAX` pillarbox of "1. Camera: the full map height, always". The view is now the whole canvas
at every window size: `s = max(view.h / H, view.w / W)`, so it shows the full map height and as much width as the
window's aspect gives (1280x720: 3231 units, 1920x1080: 2598, 2560x1080: 3464). Only a window wider than the whole map
(aspect > W/H, about 4.8:1) zooms in to the map width, cropping top and bottom equally, so there are never bars.
The server still sends `vw`, but the client no longer uses it as a cap. Trade-off: on windows wider than 2600 units
(e.g. 1280x720, 2560x1080) one screen can show both castles' pads, so "one castle or the middle per screen" now
holds only up to 2600 units. Tests: castleCamera.test.ts (b) the view equals the canvas rect at all 8 windows, plus
the ultra-wide case; (c)/(d) run for windows up to 2600 units.

### Re-scope (orchestrator, 2026-12-11 evening, owner: "re-scope to what remains and hasn't been queued elsewhere")
- Steps 1 and 1b: done and live.
- Step 2 (forward only): taken by the "castle fight monster pathing" session. Not done here.
- Step 4 + upgrade look in step 7 (upgrades): taken by the "castle fight building upgrades" session (levels up to 10, bigger units). Not done here.
- Steps 7 (arrow mesh) and 8 (arrows): taken by the "castle archer projectile renderer" session (6ff1142, flying arrows). Not done here.
- Steps 5 and 6 (Centaur part): **dropped**. The "centaur bow melee attack" session settled it the other way: the bow, quiver and arrows were removed and Centaurs stay melee kickers (arcade-frontend 061d40ccd5cd).
- **Still open here: Harpy only.** Step 3a (shriek caps, value per gold, Eyrie rules) -> step 6 Harpy part (aggro 450 vs fliers via per-team flier lists, shriek, slowed cue, pooled ripple) -> step 9 (Harpy shriek clip, motion review).

### Step 3a brief: Harpy aggro + shriek (game-designer, 2026-12-11; math only)

Owner: "harpy range detection is bad. it needs to be way bigger. harpies need more stuff to do." Scope: the Harpy only.
Independent of the concurrent castle.py work (forward-only movement, building levels to 10, kill bounty): every number
below is flat (no level scaling), the shriek deals no damage (no bounty), and nothing here moves a unit.

**1. Aggro vs fliers 200 -> 450 (confirmed).** `UNITS["wyrm"]["aggro"] = 450` (the `aggro(spec)` hook from step 1;
every other unit keeps `max(200, range + 60)`). Why 200 misses: the Harpy escorts 60 behind its front; an enemy Dragon
breathes on that front from 120 ahead; lanes put them up to 2 x LANE = 180 apart in y -> sqrt(180^2 + 180^2) = **255**
> 200. At 450 the same dragon is seen with 195 to spare, i.e. (450 - 255) / 70 = ~2.8 s before it reaches breath range.
450 < half the lane height + the 1050 map, so it is "sees the dragons over our army", not "sees the whole map".
The aggro applies to air targets only (the Harpy hits air only); per-team flier lists (U3c) keep the cost flat.

**2. Shriek (new job when no flier is near).** A Harpy with **no enemy flier within 450** and at least one enemy ground
unit within the radius shrieks from where it stands (escort spot or home spot; no move):
| constant | value | why |
|---|---|---|
| `SHRIEK_R` | **180** (<= 200, U3d) | escort spot is 60 behind our front, the enemy front ~30 ahead of it: dx ~90, dy <= 150 -> ~175 |
| `SHRIEK_N` | **5** enemy ground units, nearest **not already slowed** first | so 2 Harpies cover 10 units, not the same 5 |
| `SHRIEK_SLOW` | **0.20**: a slowed unit's next attack interval = cd x 1.25 (dps x 0.8); move speed unchanged | middle of 15-25% |
| `SHRIEK_DUR` | **3.0 s**; re-shriek sets `slow_until = max(slow_until, now + 3)`: refresh, **never stacks** | |
| `SHRIEK_CD` | **4.0 s** (>= 2 s, U3d); first shriek at a random phase 0-4 s after spawn | uptime 3/4 |
Hits enemy **ground units** only: never fliers, buildings, towers, the castle, own units. A Harpy with an enemy flier
within 450 fights it and never shrieks (no double value).

**3. Harpy value per gold.** Unit price p = cost x every / 14 = 160 x 18 / 14 = **205.7 g**. Square-law value of a
unit ~ sqrt(dps x hp); a slow s at uptime D/C costs each target `1 - sqrt(1 - s x D/C)`. Reference enemy = mean p of the
8 ground units (Grunt 100, Goblin 77.1, Minotaur 182.9, Troll 205.7, Centaur 110, Archer 100, Shaman 150, Wagon 342.9)
= **158.6 g**. Per Harpy: 5 x (1 - sqrt(0.85)) = 0.390 unit-equivalents x 158.6 = **61.9 g of enemy strength
suppressed = 0.30 per gold** (a ground unit fighting = 1.0). Band over 15-25%: 0.22-0.38. Linear in Harpies while
there are unslowed enemies in range, so massing never passes 1.0. Vs fliers unchanged: Harpy vs Dragon edge inf,
one Eyrie holds one Roost; aggro 450 makes that happen live.

**4. Eyrie vs no enemy fliers: edge per gold 0.30 (> 0, < 1.0).** A useful side job, never a substitute for a ground
spawner (a War Camp's stream is worth 1.0 per gold + it holds ground). Counter-play stays readable: the shrieking Harpy
hovers ~170 from enemy Archers (range 170) and takes 18 x 0.75 x 1.25 = 16.9 dps: dead in ~25 s; melee can't touch it.

**5. Roster / bot rules (restated, unchanged).** Bots never build `aerie` vs no enemy fliers (roster test 8 stays, 100
decisions); vs >= 2 enemy fliers they pick archery/mage/aerie >= 70%. Live: Eyries vs no enemy fliers <= 1 per match
(median); sides with 3+ Eyries vs no enemy fliers win <= 50% (Done means 8).

**6. Feedback (both sides must read it).** Shrieking Harpy: `shriek` event -> muted pooled ripple (cap 32) + shriek clip
(step 9; attack clip until then). Every slowed enemy unit shows a **slowed cue** for exactly its slow time (e.g. a small
grey ruffled-feather mote / dim ring over the head, in the overlay pass, no neon); the snapshot carries it (1 bit in the
unit code or a small `sl` id list; steady snapshot stays <= 10 240 B). HUD text (<= 3 lines): "Harpies: flying melee,
claws. Hits air only. Medium armor. Beats dragons; shrieks slow nearby foes' attacks." ("useless if no enemy fliers" gone).

**7. Tests (game-dev, pytest single interactions, each < 1 s; vitest).**
a. Aggro: West Harpy, East Dragon at dx +440 (same y) is locked on one retarget; at +460 it is not; a Grunt's aggro is still 200.
b. Call-count: a Harpy retarget with no enemy fliers touches 0 ground units (U3c).
c. Shriek: with 7 enemy ground units within 180 it slows exactly 5 (nearest first), none of own units, fliers, buildings
   or castle; no hp change, no bounty; one `shriek` event per 4.0 s per Harpy.
d. Slow: a slowed Grunt's hits in 10 s vs a 1000-hp dummy = 8 (unslowed 10); expires 3.0 s after the last shriek;
   a second Harpy's shriek on it refreshes, never stacks (interval stays cd x 1.25).
e. Two Harpies, 10 enemies in range: 10 distinct units slowed.
f. A Harpy with an enemy flier within 450 never shrieks.
g. Math: value = SHRIEK_N x (1 - sqrt(1 - SHRIEK_SLOW x SHRIEK_DUR / SHRIEK_CD)) x mean ground p / Harpy p, computed
   from UNITS/BUILDINGS: 0.15 <= value <= 0.5; SHRIEK_CD >= 2, SHRIEK_R <= 200, 0.15 <= SHRIEK_SLOW <= 0.25.
h. Roster test 8 unchanged and passing. vitest: Harpy info text <= 3 lines and mentions "shriek"; slowed cue shown iff
   the unit's slowed flag is set; ripple pool never > 32.

**Done means** (game-designer checks with numbers; verifier live):
1. castle.py: `wyrm` aggro 450; SHRIEK_R 180, N 5, SLOW 0.20, DUR 3.0, CD 4.0 (or within the bands above, test g passing).
2. Tests a-h pass; U1 tick at 400 units / 40 Harpies still <= 10 ms on the Pi.
3. Live: Harpies engage enemy dragons from across the lane; with no enemy fliers they visibly shriek and enemy units
   near our front show the slowed cue.
4. MATCHLOG (10+ matches): Eyries vs no enemy fliers <= 1 per match (median); 3+ Eyries vs no fliers win <= 50%;
   Harpy Eyrie built in >= 30% of matches. A failure is a fix=game-dev retune of SHRIEK_SLOW / SHRIEK_N.
### Built (2026-12-11): step 4, upgrades to level 10 (owner's new ask)

Owner, verbatim: "in castle fight, all placed buildings should be upgradable. lets say up to level 10. the same amount
of gold should produce a more useful army with upgraded buildings compared to un-upgraded buildings. every time we
upgrade a building, the monsters it produces should show that they are upgraded somehow. the easy solution is probably
to just make them bigger. we can start with that. the towers should also look upgraded. you need to figure out how to
do that. they must still sit in the same square without bleeding into neighboring squares". Supersedes design call 4's
"levels 1-3" and "rank pips" (bigger instead) and covers every building, not only spawners.

Numbers (castle.py, math only): a level costs **40%** of the building's base cost (`upgrade_cost`; the Arrow Tower from
150, never its risen price) and adds **50%** of its level-1 hp and damage (`level_mult`): to the building, to every unit
it spawns from then on (old units keep theirs), the Arrow Tower's arrows, the Healing Shrine's heal. Income grows with
the gold in it (`level_income` = base x (1 + 0.4 (L-1)), rounded: income per gold as a new building). Spawn timer,
speed and range unchanged. Per gold by the brief's square-law edge (dps x hp / price^2): (mult / invested)^2 =
((1 + 0.5k) / (1 + 0.4k))^2 > 1 at every level and rising, 1.15 at L2, **1.43** at L10 (linear law: 1.6 to 6.6). Test:
equal gold, 9 L1 Grunts lose to 5 L3, 23 L1 lose to 5 L10. Bounty x level_mult; razing pays a quarter of all paid; sell
refunds half of all paid. Bots: with >= 4 buildings, 35% of decisions upgrade their lowest-level spawner, a full area
upgrades before it swaps, and a bot over 800 gold decides every 0.25 s (levelled bounties made bots bank 2 300 gold;
the 2v2 gold-bound test holds). Seeded 2v2 bot matches still end by castle in 6-8 min, as before.

Wire: unit code = (((lvl - 1) x 10 + kind) x 2 + team) x 2 + fight (a level-1 unit's code < 40: the 10-player second
went 0.98 -> **0.97 MB/s**); a building row gets its level as `r[8]` only past 1; static `upgrade` {max, frac, step,
cost}. `act: "upgrade", id` (yours only, gold checked, server prices only), `upgrade` event.

Client: click your building (or U over it) opens the upgrade popover (shop.ts, memory "shop is a popover"): "this
building" (level, cost, now -> next) and "every <kind> (n)" (lowest first, as many as your gold pays); the panel shows
its level, strength, income and next cost; the picked building is outlined gold; shift-click still sells.
Look (castleLevel.ts, castleBuildingsLogic.ts `levelRecipe`): monsters **+7% size a level** (L10 1.63x), on the 3D
horde, the Catapult Wagon, the team ring and the hp bar. Buildings: **+3% height a level** (every piece's height and
the height it stands at; flags keep their size and ride up), footprint never wider (test: `bounds().half` unchanged at
every level, <= the 75 cell), and the stone tint by tier: L1-3 plain grey, **L4-6 pale limestone, L7-9 honey
sandstone, L10 gold**; roofs, flags and doors keep the owner's colour. One bake per (kind, level) on demand; while a
level bakes, the level below stands in and the layer redraws when the real one is ready. Art-director review of the
tiers on the live game is still to do.

**Built (step 6, Harpy part; game-dev, 2026-12-11).** castle.py: `UNITS["wyrm"]` gets `aggro=450` and `shriek=True`;
`_index` builds per-team flier lists and an air-only unit's `_find_target` scans only the enemy's list
(`_nearest_flier`, no grid walk: a retarget with no enemy fliers looks at no unit). Note: the old grid scan halved an
anti-air unit's distance to fliers, so the Harpy really saw fliers at ~400, not 200; now it is exactly 450.
`SHRIEK_R, N, SLOW, DUR, CD = 180, 5, 0.20, 3.0, 4.0` (+ `SHRIEK_RETRY` 0.25 s when there is nothing to shriek at or a
flier is within 450). A spawned Harpy gets `shriek` = uniform(0, 4) (its phase); `_shriek` does one `_near`, sorts
(already slowed, distance), sets `slow = max(slow, now + 3)` on the first 5 and emits `shriek` (id, x, y, r). A slowed
unit's attack interval is cd / 0.8 = cd x 1.25; move speed unchanged. Wire: the unit code gets a low slowed bit
(`((((lvl - 1) x 10 + kind) x 2 + team) x 2 + fight) x 2 + slowed`), no new field. Client (castleShriek.ts): `ShriekRipples`
(fixed pool of 32, oldest reused; two 1.5 css px rings, 0.12 s apart, 10 -> 180 in 0.4 s, alpha 0.30 -> 0, 1 : 0.6,
bone `rgb(225,220,205)`, from 60 units up: the head), `ShriekClips` (the Harpy plays its attack clip 0.8 s after a
shriek, until step 9's clip), and the slowed cue (two bone-grey arcs bracketing the head, 12 css px, alpha 0.4,
+-1 px at 6 Hz) on every row with the slowed flag. Not done: playing a slowed unit's own clips slower (the VAT layer
has no per-instance time scale); the cue is the tell. HUD text: "Harpies: flying melee, claws. Hits air only. Medium
armor. Beats dragons; shrieks slow foes' attacks." (brief text ran to 4 lines: "nearby" dropped). Tests: test_castle_shriek.py (a-g), roster test 8,
test_castle_snapshot.py (slowed bit round trip, half the 400 units slowed), castleShriek.test.ts, castleSnap/castleInfo tests.

## Feedback 2026-12-12: a map five screens long, crossed in ~10 s (owner)

Owner, verbatim: "we need to make the castle fight map bigger. we see too much at a time. you should be able to see
either: your castle, the middle of the map, the enemy castle. it should be about 5 screens long, and it should take
about 10 seconds for most monsters to walk all the way across"

**Goal.** The map becomes ~5 screens long, so one screen shows your castle, the middle or the enemy castle (never two
of them), with one-key jumps between those three; monsters march castle to castle in ~10 s.

**Planner calls (no owner question needed; owner can overrule):**
1. Zoom stays (full height H 1050 on screen, view fills the canvas edge to edge: "No vertical scroll", "fill the
   screen", owner 2026-12-11 "zoom out 20%"). Only the length grows. A "screen" = the visible width
   V = view.w x H / view.h: 1280x720 3231, 1366x768 2589, MacBook 1512x860 **2457** (reference), 1920x1080 2328.
2. **W 5050 -> 12010**: build areas and castles unchanged (CASTLE_X = (1005, W-1005) by the existing formula), castle
   gap 3040 -> **10000**, middle x 6005. Screens per map: 4.9 (MacBook), 5.2 (1920x1080), 4.6 (1366x768), 3.7
   (1280x720). Never two castles: V + 340 < 10000 for every aspect under 9:1. `CAM_VIEW_MAX` is retired; the server
   sends `vw = SCREEN_W = 2457` as the reference screen (bots' view width, geometry tests).
3. **March speed vs fight speed.** Owner's numbers mean ~2 s to cross one screen (~15x today's walk). Default (the
   game-designer settles it in step 1): a unit with no target in aggro marches at `speed x MARCH_SCALE` (~15); with a
   target it moves at its unit speed (fights, towers, HOLD_BACK, escort, separation push keep today's feel and math).
   Bands, castle to castle: most units 8-12 s, every unit 6-15 s. Hard limit at TICK 20: two opposing ground
   marchers on lanes +-LANE must land within the 200 min aggro on some tick, so the closing step
   2 x max march x 0.05 < 2 x sqrt(200^2 - 180^2) = 174 -> **max march speed <= 1740 u/s** (or sub-step the move).
4. Bots perceive fairly (memory "bots perceive fairly"): `_bot_choice` today counts every enemy unit and tower on the
   map. On a 5-screen map that is omniscient. A bot gets a player's screen: it looks at its castle or at its army's
   front (SCREEN_W wide, full height), switching like a player would, and counts enemy units/towers it saw within a
   memory window (shared `Sightings` helper, base.py). Strike check (330 around its own castle) stays: only while
   looking home. Public info (scoreboard) stays fair game.
5. No minimap (the 2026-12-08 surprise rule holds); the off-screen "castle under attack" alert and arrow stay.

**Steps** (each built, tested and deployed on its own via `scripts/deploy.sh`; What's next/new in
matchmaker-frontend/src/updates/updatesData.ts: move a line to `new` under the deploy date when its step ships and
deploy matchmaker-frontend):
CTO review 2026-12-12 (docs/tech/castle-squabble.md M1-M10) folded in below; TICK stays 20, no new pods (M10).
Game-designer plan review 2026-12-12 (G1-G7) and art-director plan review 2026-12-12 (A1-A7) folded in below.
Orchestrator: the owner's "~10 s for most monsters" is fixed (owner words win). Art limits shape stride, clip and gait
choices; a creature that can't read well at its table speed is flagged in the brief and solved with longer strides,
gallops or bounds, never by slowing the march below the owner's target.
1. **Numbers brief** (game-designer brief -> level-designer -> game-designer review; -). Math only, no simulation:
   per-unit march speeds as a table (M2) inside the bands and the caps **march <= 1740 u/s and march x dt <= 87 u**
   at TICK 20; when marching ends (target in aggro, tower in range + TOWER_NOTICE) and how a unit brakes; first
   contact time; per-swing latency and match-length math (median 12-20 min, <= 20% draws at TIME_LIMIT 20; if short,
   CASTLE_HP or income, not speed); towers, castle gun, Rescue Strike and the alert vs ~1 s warning at home (Follow
   shows ~1450 in front of your castle); Harpy escort; bot look rule (switch period, memory fade, what a bot looks at
   first; view update <= 2 Hz per M5); camera pan speed. Written into this section. Also (game-designer review):
   - G1 home advantage: today an attacker's reinforcements reach the enemy gate ~49 s after spawn vs ~5 s for the
     defender; at ~15x that becomes ~9 s vs ~1 s, both below every spawn interval (12-24 s), so the defender's edge
     nearly vanishes. Compute the reinforcement-latency margin (attacker minus defender latency, in spawn intervals)
     and pick numbers (march table, CASTLE_HP, castle gun, or tower values) that keep a real home edge. Targets: draws
     <= 20% and the team behind on castle HP at 10 min still wins >= 20% (comebacks stay possible).
   - G2 march table: keeps today's speed order (Raider fastest ... Catapult slowest) with fastest/slowest >= 2; a flat
     x15 puts the Raider at 1725 u/s (5.8 s, 1% under the cap) and the Catapult at 14.8 s; note that slow units gain
     the most absolute time.
   - G3 own front: a marcher slows to its unit speed within its aggro of its team's front_melee (no ramming its own
     fighting front at march speed).
   - G4 bot look cycle: home / front / enemy castle (a player can press E to see enemy buildings and the tower count).
   - G5 readable front: in Follow your front is ~4 screens away; say what tells a player their front is losing.
     Default (owner can overrule): an edge marker pointing to your own front (own-unit info, not a minimap), tinted
     by whether it is advancing or falling back.
   - G6 tower free shots unchanged: the walk from the notice ring (range + TOWER_NOTICE = 270) to attack range is at
     unit speed (Grunt ~3.9 s / ~4 shots, Raider ~2.1 s), not march speed.
   - A1 art input (art-director): per creature, max readable cycles/s (~4-5) x longest believable stride (bipeds ~2
     heights a step in a bounding sprint; wolves, centaur, horses 3-4 body lengths a gallop cycle) = its planted-feet
     march speed. The brief lists it next to each table speed and flags any table speed above it, with the fix
     (longer stride, gallop, bound), not a slower march.
2. **Long map + march speed** (game-dev; arcade-backend, arcade-frontend). castle.py W 12010, SCREEN_W sent as `vw`,
   march speed from the brief's table; castleBench.ts constants. M1 + M2 + M3 + M4 are this step (never ship the
   speed without M1).
   - M1 contact check: a marcher (no target) checks contact every tick, but runs `_find_target` only when the enemy's
     nearest unit/tower/building to it (computed once a tick in `_index`) is within aggro + 2 x march x dt; otherwise
     no lookups.
   - M2 braking: a unit that gets a target ends no tick closer than its own range to it, nor past the HOLD_BACK line.
   - G3: a marcher within its aggro of its team's front_melee moves at unit speed. G6: inside a tower's notice ring
     units move at unit speed.
   - M8 (client part): ~100 u per 10 Hz snapshot is a step, not a teleport (RowBlender blends it; no pop/fade).
   - A2 stride rule (client): the walk cadence = speed / stride (stride per creature from the brief; gaitRate's 3x
     cap lifted to the brief's max cycles/s), so feet plant at march speed from day one; new clips wait for step 3.
     vitest: cadence x stride == blended speed within 5% for each kind, up to its max cycles/s.
   - M6 ground: draw only the visible area; patterns created once per zoom step; drop the per-frame shadow blur on
     the paving; ground <= 1.5 ms at 4x CPU throttle.
   Tests (pytest): geometry (gap 10000, middle shows no castle at V up to 3231, build areas/castles unchanged); march
   bands from the brief (no unit < 6 s or > 15 s, most 8-12) and both caps; opposing marchers on +LANE/-LANE always
   meet (20 seeds); a marcher stops for a standing Grunt; a marcher stops for a tower without overshooting; a marcher
   with nothing near makes 0 `_find_target` calls in 20 ticks; braking (never inside its own range, never past
   HOLD_BACK); G2 march order (pytest: the march table sorted by speed equals today's speed order; fastest/slowest
   >= 2); G3 no step faster than unit speed within 200 of a friendly unit that is fighting; G6 tower shots on a
   Grunt's and a Raider's approach are equal at W 5050 and W 12010; never-backwards still passes; M3: U1 tick test at W 12010 with units spread along the lane, median
   <= 20 ms in CI, <= 10 ms on the Pi (kubectl exec; raise the arcade-backend CPU request to 400m only if the Pi
   median > 8 ms, M10); M4: U5 snapshot test with units at x 10-12000, <= 10 KB per player (no fog, so no server
   culling). vitest: castleCamera windows recomputed (view fills the canvas, no bars, never two castles' pads); a
   100 u snapshot step blends (no teleport); ground draws only the visible rect, pattern cache keyed by zoom step.
   Bench re-report (P1 row incl. ground ms). Ship: "Map five screens long" to `new`. Deploy arcade-backend,
   arcade-frontend, matchmaker-frontend.
3. **Art: march gait** (art-director brief -> artist -> art-director motion review; arcade-frontend). Right after
   step 2 (A2) so feet never slide during the later steps. Run/gallop/bound clips per the brief's flags, feet planted,
   body reacts to steps; CC0/compatible only, credited; within the VAT limits (P5/P6). Scope (A4): march -> fight
   crossfade ~0.2 s, no pop; Catapult Wagon wheels turn at speed / circumference, no skid, no backwards strobe at
   60 fps; the Harpy at march flaps faster and pitches forward, never glides. M8: the gait follows the blended speed,
   no effects spawned off screen; vitest for both plus wheel angle per distance. Review (A5) in motion: Menagerie
   clips (scripts/art-motion.py) and real in-game march -> contact -> fight filmed at the game camera; verdict
   "PASS (pending owner motion check)", GIFs listed for the owner. Deploy arcade-frontend.
4. **Camera jumps + front marker** (art-director brief -> game-dev -> art-director review; arcade-frontend).
   A3 brief first: update docs/art/arcade-hud.md: the three jump buttons in the HUD's stone + iron, no glow, fixed
   size, one icon per button; the front edge marker's shape; advancing / falling-back tints muted, not neon, not a
   player colour. Then game-dev: keys H = your castle, M = middle, E = enemy castle (not WASD, no clash with 1-0 - = T
   R C U Esc) plus the three buttons next to the camera toggle; H = Follow, M/E switch to Manual centred there; the
   camera eases there (follow(), < 1 s); manual pan speed per brief (~1 screen/s); hint line and How to Play (info.ts)
   list the keys. HUD fixed size. G5 (per brief): an edge marker pointing to your own front while it is off screen
   (client-side from your team's units). M9: jumps and panning allocate nothing per frame and never rebuild the
   building layers. vitest at the 8 windows: H shows your whole castle, M no castle, E the whole enemy castle (clamped
   to map edges), each fills the canvas, panning from E back to H by arrows takes the brief's time; a jump does not
   trigger `layerNeedsRedraw`; the marker shows when the front is off screen, hides when on screen, tint follows
   advancing/falling back. Art-director reviews screenshots at 1512x860 and 1920x1080 before deploy. Ship: "Jump to
   castle, middle or enemy". Deploy arcade-frontend, matchmaker-frontend.
5. **Bots see one screen** (game-dev; arcade-backend). Bot look cycles home / front / enemy castle (G4) per brief,
   `Sightings` memory, `_bot_choice` and the enemy-tower count use only remembered sightings. M5: a bot's view
   updates <= 2 Hz, staggered across bots; the memory is a pruned dict, <= 356 entries (UNIT_CAP + 156 buildings).
   Tests (test_bot_perception.py style): an enemy unit 3 screens from the bot's look is not counted; once seen it
   counts until the memory fades; `_bot_choice` reads no unseen enemy unit or building (instrumented); memory stays
   <= 356 after a full match; view updates per bot <= 2 per second; the bot still counters a seen mix (existing
   roster bot tests pass); a bot looking at its front does not fire the strike. Ship: "Bots only see one screen"
   straight to `new` (`next` holds 5 at most). Deploy arcade-backend, matchmaker-frontend.
6. **Art: the long lane** (art-director brief -> artist -> art-director review; arcade-frontend). 10000 units of
   plain paving read as nothing while you pan: landmarks so each screen is recognisable and the middle is obvious.
   A6: on the grass beside the paving, never on the lanes; nothing in the foreground that hides lane units at the
   camera tilt; scale: roadside stones knee to waist of a Grunt, ruins no bigger than a 1-cell building, middle
   banners ~1.5x a Grunt and lower than an Arrow Tower; the middle marker a neutral colour, the same from both sides;
   stone matches the castle buildings' grey; CC0 from Poly Haven / ambientCG, credited. No seams, no moire. M7:
   placed from a fixed table, culled, <= 6 draw calls and <= 40k tris on screen, <= 8 MB textures; vitest for the
   table (no landmark overlaps the lane band y CASTLE_Y +- LANE + unit radius) and culling; re-report the bench row.
   Deploy arcade-frontend.

**Done means** (verifier, live arcade, MacBook-size and 1920x1080 windows):
1. A screen shows your castle, the middle, or the enemy castle, never two castles; the view fills the window, no bars;
   the HUD is the same size as before.
2. H / M / E (and the three buttons) jump there in under a second; arrows/edge/drag pan still work.
3. A fresh Orc Grunt walks from its castle to the enemy castle in 8-12 s with nothing in the way (watch the clock);
   a Raider and a Catapult Wagon each arrive within +-1 s of their march-table time; opposing armies still meet and
   fight at normal speed in the middle; towers still stop raiders; your front's edge marker shows while it is off
   screen.
4. From the live MATCHLOG (no headless or sped-up simulation runs; first 10+ real or bot-filled matches after step 5
   ships): median 12-20 min, <= 20% draws, and the team behind on castle HP at 10 min wins >= 20%.
5. Art (A7): (a) feet planted at contact at march speed (frames 1/15 s apart) and the body bobs; (b) no pop from
   march to fight; (c) Harpies flap throughout; (d) wagon wheels roll without skid; (e) panning end to end, each of
   the ~5 screens is recognisable and the middle obvious at a glance; (f) no landmark hides a lane unit; (g) no seams
   or moire along the 12010 u ground; (h) jump buttons and the edge marker match the stone + iron HUD, HUD fixed size.
6. What's new for Castle Squabble lists the shipped lines under their deploy dates.

### Step 1 brief: march numbers (game-designer, 2026-12-12; math only)

Sources: castle.py and castleUnitsLogic.ts at origin/main 8e2813af; tech limits M1-M10. Live data: one castle
MATCHLOG so far (6.3 min, castle win, 1 human + 1 bot vs 2 bots): too few to tune from, so every live number below
is checked once after step 5 ships (Done means 7), with one fixed fallback each, no loop.

**1. The march rule (one rule, replaces "march while tgt is None").** Every unit, every tick, moves at
`MARCH[kind]` (table 2) unless one of these holds, then at its unit speed (`spec["speed"]`, today's feel and math):
- (a) **brake**: it has a goal within `BRAKE(kind) = max(200, range + 60)` (today's aggro without the Harpy's 450
  override: Harpy 200). Goal distance g = distance to the target's edge (unit 10, building CELL/2, castle CASTLE_R),
  or to its HOLD_BACK line / escort spot. **A unit with a far target marches**: a recalled defender 800 u from the
  threat runs at march speed until g <= BRAKE (this is what keeps the home edge, item 4).
- (b) **own front (G3)**: it is behind, and within BRAKE along x of, its team's **engaged front** = the frontmost own
  unit that has a target (computed in `_index`, one value per team). Not "front_melee": a stream behind a *marching*
  leader must not slow down.
- (c) **tower ring (G6)**: it is inside an enemy Arrow Tower's notice ring (TOWER range + TOWER_NOTICE = 270).
- Step clamp (M2): a march step ends at the brake line (g = BRAKE), the ring edge, or the HOLD_BACK line if it would
  cross it; never closer than its range to its target. Since march x dt <= 82.5 < BRAKE - range for every melee unit
  (>= 140), no marcher overshoots into contact; ranged units (BRAKE - range = 60) rely on the clamp.
- The step from march to unit speed is instant on the server; the client crossfades (~0.2 s, step 3).

**2. March table** (W 12010, castle gap 10000; `MARCH` dict in castle.py; crossing T = own castle centre to its first
hit on the enemy castle with nothing in the way = (9940 - BRAKE)/march + (BRAKE - range)/speed):

| Unit | speed | march u/s | x dt | T s | today T (W 5050) | height / body | cycle length at march | cadence c/s | planted-feet max (5 c/s) | flag + fix |
|---|---|---|---|---|---|---|---|---|---|---|
| Goblin Raider | 115 | **1650** | 82.5 | 7.4 | 26 | h 62 | 4 h = 248 | 6.7 | 1240 | **FLAG**: bounding run, 3 h a step (cycle 372) -> 4.4 c/s |
| Harpy | 95 | **1450** | 72.5 | 8.5 | 32 | h 76, flier | 290 u a wingbeat | 5.0 beats | n/a (no feet) | flier: flap 4.5-5 beats/s, pitch forward, never glide |
| Minotaur | 92 | **1400** | 70 | 8.8 | 33 | h 92 | 368 | 3.8 | 1840 | ok (run clip) |
| Centaur | 85 | **1350** | 67.5 | 9.2 | 36 | body ~55 (est.) | 4 BL = 220 | 6.1 | 1100 | **FLAG**: above the 3-4 BL rule: bounding gallop with long suspension, 5 BL a cycle (275) -> 4.9 c/s; art-director measures BL from the model |
| Fire Dragon | 70 | **1300** | 65 | 8.6 | 43 | h 60, flier | 260 u a wingbeat | 5.0 beats | n/a | flier: as Harpy |
| Orc Grunt | 62 | **1250** | 62.5 | 10.6 | 49 | h 80 | 320 | 3.9 | 1600 | ok (run, 2 h a step) |
| Troll | 62 | **1250** | 62.5 | 10.5 | 49 | h 100 | 400 | 3.1 | 2000 | ok (heavy run; reads as lumbering) |
| Archer | 60 | **1200** | 60 | 9.1 | 51 | h 72 | 288 | 4.2 | 1440 | ok (sprint, near the top: long strides) |
| Dark Shaman | 58 | **1150** | 57.5 | 9.5 | 52 | h 84 | 336 | 3.4 | 1680 | ok (run) |
| Catapult Wagon | 45 | **800** | 40 | 13.4 | 67 | wheel r 6.65, circ 41.8 | 41.8 a turn | 19.1 rev/s | n/a | **FLAG**: 115 deg a frame at 60 fps strobes for any spoke count: above 150 u/s draw a spin-blur wheel (spokeless disc + blur), spokes at unit speed |

Checks: every T in 6-15 s, 8 of 10 in 8-12 (Raider 7.4 and Catapult 13.4 are the ends), median 9.2 s; order = today's
order (ties: Grunt = Troll as today); fastest/slowest 1650/800 = 2.06 >= 2 (G2); max march 1650 <= 1740 and
82.5 <= 87 (M1). Art convention used: a cycle = one left + one right step (bipeds 2 heights a step -> 4 h a cycle), or
one gallop / one wingbeat; readable max 5 cycles/s, comfortable <= 4.5. Slow units gain the most: the Catapult's
crossing falls 67 -> 13 s, the Raider's 26 -> 7 s (its edge as the fast raider shrinks from 41 s to 6 s).

**3. First contact and swing latency.** First units of two buildings placed at the same time meet at the middle:
5400 u each at march, then both brake and walk ~170 u together (closing 124 u/s for two Grunts): **~5.7 s after
spawn** (today 26 s). Counter-swing latency (spawn to the far gate) = L_att below: 8-14 s (today 26-67 s).

**4. Home advantage (G1).** Latency from spawn (mean x 508) to the fight: attacker to the enemy gate (10409 u),
defender to a threat in DEFEND_R (~790 u):

| | L_def | L_att | margin | in spawn intervals |
|---|---|---|---|---|
| Grunt (every 14) | 590/1250 + 172/62 = 3.2 s | 10237/1250 + 2.8 = 11.0 s | 7.8 s | 0.56 |
| Raider (every 12) | 1.9 s | 7.7 s | 5.8 s | 0.48 |
| Catapult (every 24) | 2.0 s | 14.1 s | 12.1 s | 0.50 |
| Today, Grunt (W 5050, unit speed) | 12.7 s | 55.6 s | 42.9 s | 3.1 |
| Planner default (defenders with a target walk) | 12.7 s | 11.0 s | **-1.7 s** | **-0.1: attacker edge** |

What the edge buys is the defender's extra arrivals during one gate siege of S s: rate x (min(S, L_att) -
min(S, L_def)), rate = spawners / interval (~1.07 units/s for a 16-spawner team). Today S = 22 s (10-unit push,
178 dps vs fort, CASTLE_HP 4000): 9.3 rate-s + castle gun 22 x 25 = 550 dmg ~ **4030 hp of defence**. New, rule 1(a)
plus **CASTLE_HP 4000 -> 6000** (S = 34 s): 7.8 rate-s + gun 842 dmg ~ **3760 hp (93% of today)**; at 4000 it would be
84%. The planner's default gives the attacker the edge, so rule 1(a) is required, not optional. A stalled siege no
longer grows the edge (today it grows to 43 s of arrivals: a trench), which is what keeps draws down.

**5. Match length.** Travel in a decided match (opening + 4 swings + no-man's-land crossings) drops from ~4.6 min to
~1.1 min. CASTLE_HP 6000 makes each gate push 12 s longer and needs ~1.5x the pushes (~2 more push cycles of
~60-90 s): +2-3 min. Expected: ~1-2 min shorter than today. Live check after step 5 (Done means 7): median < 12 min ->
CASTLE_HP 8000; median > 20 min or draws > 20% -> 5000. Comebacks (team behind on castle HP at 10 min wins) < 20% ->
CASTLE_GUN dmg 30 -> 40. One change, re-check once, then report. Step 2 adds `castle10` (both castles' HP at 600 s) to
MATCHLOG so this is measurable.

**6. Home warning, towers, strike.** Follow shows ~1450 u in front of your castle: enemies appear there and hit the
castle 2.5 s (Raider: 0.8 s march + 1.5 s walk), 2.9 s (Catapult) or 4.4 s (Grunt) later. Enough for a Rescue Strike
(STRIKE_DELAY 0.8 s): units at the gate move at unit speed (<= 92 u in 0.8 s < STRIKE_R 170), so the strike lands on
a gate fight; it misses marchers crossing the 420 reach (they cross it in ~0.3 s): unchanged rule "strike the fight".
Off-screen castle-hit alert unchanged (owner's surprise rule). Towers (G6, rule 1c): from the ring (270) to range at
unit speed, Grunt ~3.9 s / ~4 shots, Raider ~2.1 s / 2 shots, identical to W 5050. Castle gun unchanged (30/1.2 s,
range 300 < BRAKE + CASTLE_R + range, so it fires only on braking or fighting units, as today).

**7. Harpy escort.** Its goal is the escort spot (ESCORT_BEHIND behind its front): marches until within 200 of it, then
95 u/s; KEEP_OUT unchanged. Against an enemy flier it brakes at 200 (not 450): it closes 450 -> 200 at 1450 u/s
(0.2 s), so its long sight still means "it gets there first".

**8. Front readability (G5).** Edge marker for your team's front = frontmost own ground unit x (`front[t]`, client
side), shown while that x is outside the view, hidden when inside. Tint from its x over the last 3 s: moved >= 150 u
toward the enemy = advancing; moved >= 150 u toward home = falling back (units never step back: the front died);
else holding. Hysteresis: a state holds >= 1.5 s. Falling back + castle alert is how a player reads "I'm losing the
lane"; advancing is the "it's working" feedback.

**9. Bot look (G4, M5).** A bot's view = SCREEN_W 2457 x H, centred on: home (its castle + 900 u toward the enemy, so
its gate shows), front (`front[t]`, or the middle 6005 if it has no units), enemy castle (enemy castle - 900 u toward
it). Cycle: **enemy castle 2 s -> home 3 s -> front 4 s** (9 s), first look at match start = enemy castle (scouting),
bot i offset by i x 0.9 s. Own castle hit (the alert a player gets) -> jump to home now, restart the cycle there.
Sightings scanned at 2 Hz while looking. Memory: an enemy unit counts for **30 s** after last seen (~2 spawn
intervals), a building for **120 s** or until seen gone. Strike check only while looking home. No sightings ->
the bot builds its default (no counter); the scoreboard stays public.

**10. Camera.** Arrow/edge pan **1.0 screen/s** (V u/s: 2457 on a MacBook), 0.15 s ease-in: outruns every marcher
(fastest 1650 = 0.67 screen/s), so a player can follow a Raider. E -> H by arrows ~4.1 s; H/M/E jumps ease in
<= 0.6 s.

**Who does what.** Level-designer (this step, data + pure tests, no behaviour change yet): `MARCH` table and
`brake(spec)` in castle.py (unused until step 2), `MARCH_STRIDE` (cycle length per kind, column "cycle length at
march" with the flag fixes: Raider 372, Centaur 275) and `MAX_CADENCE = 5` in castleUnitsLogic.ts. Game-dev step 2
wires rule 1, CASTLE_HP 6000 and `castle10` with W 12010 (never before). Art step 3 takes the three flags.

**Done means (step 1, checkable with numbers):**
1. castle.py `MARCH` equals table 2; pytest: max <= 1740 and max x (1/TICK) <= 87; sorted by march = sorted by speed
   (ties allowed); max/min >= 2.
2. pytest (formula, gap 10000): T = (9940 - brake)/march + (brake - range)/speed is 6-15 s for every unit and 8-12 s
   for >= 7 of 10; `brake(spec) = max(200, range + 60)` (Harpy 200).
3. pytest: march x dt < brake - range for every melee unit (no overshoot into contact).
4. vitest: march / MARCH_STRIDE <= MAX_CADENCE (5) for every walking kind; Raider and Centaur strides are the flag
   values; fliers and the wagon are excluded (wingbeat / wheel rules in step 3).
5. Game-designer review recomputes items 2-4 of this brief from the committed constants (margins within 0.1 s).
6. After step 2: L_def < L_att for the Grunt in a single-interaction pytest (defender reaches a gate threat before an
   attacker spawned at the same time reaches that gate), i.e. rule 1(a) is live.
7. Live, after step 5 (10+ MATCHLOG matches): median 12-20 min, draws <= 20%, behind-at-10-min wins >= 20%; misses
   take the one fallback in item 5.

### Built (game-dev, 2026-12-12): step 2, long map + march + stride rule

- Server (castle.py): W 12010, CASTLE_X (1005, 11005), `vw = SCREEN_W 2457`, CASTLE_HP 6000, `castle10` in MATCHLOG.
  March rule 1: a unit moves `min(MARCH, max(speed, room))` a tick, where room = goal distance - brake(spec), cut by
  (a) the goal (target, HOLD_BACK spot, escort spot, enemy castle edge), (b) its own team's engaged front (per domain),
  (c) an enemy tower's notice ring (230 + 40). It never steps inside own range (step <= d - range + 1).
  No sub-stepping (CTO): the 174-u closing limit holds at max march 1740.
- M1: a sorted-x contact gate per team/domain (built in `_index`) runs every tick; `_find_target` only runs when
  something is in reach (test: a lone marcher makes 0 lookups). Static sends `march` (the client reads it, so the TS copy can't drift).
- M3: spread-battle tick at W 12010: median **2.10 ms** (Mac; Pi not measured), limit 20 ms. M4: snapshot with units
  spread 8110 B a player (limit 10 KB).
- Client: stride rule A2 (cadence = speed / stride up to MAX_CADENCE 5, stride grows from the clip's to MARCH_STRIDE);
  M6 ground: grass and paving drawn over the visible x range only, patterns cached, the paving's blur shadow replaced
  by two baked rings; M8: vitest that 174 u a snapshot blends with no pop; camera/bench tests at W 12010.
- G1 single-interaction test: L_def 3.35 s < L_att 8.2 s (to the threat's x).
- Signal for step 5 (not tuned, math-only rule): bot-only 2v2 matches got shorter, seeds 1-5 end at
  238/220/97/143/198 s (before: 238/378/269/385/433 s). The brief's fallback (CASTLE_HP 8000) waits for the live check.

### Built (game-dev, 2026-12-13): step 4, camera jumps + own-front edge marker

- Keys H / M / E (not WASD; no clash with 1-0 - = T R C U B Esc) and three HUD buttons (Home - Middle - Enemy) on one
  carved plate right of the camera toggle (hud.ts `jumps`, hud.css `.hud-camplate` / `.hud-jump`, 32 x 28 fixed, inline
  SVG icons in castleJumpIcons.ts). H = Follow, M / E = Manual centred there; every jump eases (smoothstep, 0.5 s) to the
  clamped target, so it ends with no stall. Arrows / C / a drag cancel a jump. The castle-alert arrow click also jumps home.
- Pan (arrows, screen edge): 1 screen/s (view width / scale) with a 0.15 s linear ease-in (was a flat 900 u/s).
- Pressed state: Home with Follow, Middle / Enemy within 0.25 screen of the spot, none mid-pan; the DOM is touched only
  when it changes. A spectator gets the same buttons (Home = left castle, in Manual).
- G5 front marker (castleFront.ts): frontmost own ground unit; state from x over the last 3 s (+-150 u), held >= 1.5 s;
  iron pennant plaque 30 x 36 on the side the front is, 12 px in, at the lane's y, 56 px below the alert arrow on the
  same edge; fades 0.15 s, tint cross-fade 0.3 s, emblem swaps at the midpoint. History is a fixed Float64Array ring.
- M9: jump / pan / pressed / placement write into reused state and return numbers; the layer scale never depends on the
  camera x, so a jump never triggers `layerNeedsRedraw` (vitest at the 8 windows). M10: nothing new is sent.
- Hint line and How to Play list H / M / E. Review hooks: the bench page (`?bench=1&zoom=game`) exposes
  `window.__castleCam` (jump, forced front state, forced alert) for screenshots only.

### Built (game-dev, 2026-12-13): step 5, bots see one screen

- castle.py `BotEye` per bot (server-only, never sent): the look cycles enemy castle 2 s -> home 3 s -> front 4 s
  (`BOT_LOOKS`), first look the enemy castle, bot i's first look i x 0.9 s longer; its castle losing hp sends it home
  at once (cycle restarts there). Screen = SCREEN_W 2457 centred on home (castle + 900 toward the enemy), front
  (`front[t]`, else the middle) or the enemy castle with its whole build area (clamped to the map, as the E jump).
- Scan at 2 Hz (`BOT_SCAN_EVERY`), bot i's turn i ticks later (10 bots never scan on the same tick): one pass over
  units + one over buildings. Memory = two shared `Sightings` (base.py): units 30 s, buildings 120 s or until seen gone;
  `Sightings.prune` drops faded memories and ids that no longer exist (M5b bound <= 356).
- `_bot_choice` counts the enemy mix, Goblins and Arrow Towers from memory only; its own buildings via its team's slots
  (pytest with spy dicts: zero reads of enemy units/buildings). The Rescue Strike check runs only while looking home.
- Look + scan cost, 10 bots, 400 units: median **0.030 ms** a tick (limit 0.3 ms). Tests: test_castle_bot_look.py;
  the roster/troll counter tests now make the bot look home first (it counters only a seen mix).

### Balance fix brief, round 1: match length (game-designer, 2026-12-13; math only)

Step-5 live check: 7 MATCHLOG matches, median 2.9 min (1.3-5.6), 0 draws, none reached 10 min (`castle10` null).

**1. The sample cannot judge the 12-20 min target.** (a) In 6 of 7 matches the human seat was idle or scripted and
spent 310-420 gold all match (only once 910), against a bot team that spent 1-4k. That measures how fast a bot
razes an empty base, not a contested match. (b) Bot spending is above what default settings allow. A player's
income is 20 + binc per 10 s, and binc is about 0.022 per gold invested, so spent S(t) <= (20/0.022)(e^(0.0022 t) - 1)
+ start x e^(0.0022 t) + bounties (about 8 a kill). With start 300 that gives about 800 by 77-105 s. The logs show
2.7-3.1k at 77 s and 105 s and 1.4k at 89 s, so those launches ran with more starting gold: the launch form keeps the
last value, and earlier verifier scripts set 2000. The 337 s match (3.5-4.0k a bot) and the 6.3 min pre-change
baseline do fit default settings. The best estimate of contested length today is therefore **~6 min, 2-3x short**,
not 4x short.

**2. What sets match length now.** A match is a build-up (middle fights) until one side's surplus breaks a front, then
a siege. Once a front breaks, the winner's stream reaches the gate in about 11 s (step 1, item 4). Units pile up at the
gate at net rate a_net = surplus - kill rate of the gun and defenders. Castle damage grows as f x a_net x t^2 / 2,
where f is about 10 fort dps per level-1 unit. So the siege lasts **t_s = sqrt(2 HP / (f a_net))**. HP and fort
damage enter only as square roots: CASTLE_HP 8000 adds 15%, and doubling the match through HP would need about 16x
HP. Only the castle's **kill capacity C** (hp/s it removes at the gate) stops the pile-up. Today C = 25 dps (castle
gun 30/1.2 s, single target): 0.08 Grunts/s. That is nothing next to the stream, so the first broken front ends the
match within ~45-60 s. In a contested match that happens at 4-6 min.

**3. The fix: the castle holds small surpluses, and the growing economy outgrows it at 12-15 min.**
- **CASTLE_GUN: dmg 30 -> 120, cd 1.2 -> 1.0, new splash 60** (enemy units of the target's domain within 60 of the
  impact, like the catapult), atk normal, range 300 unchanged. Single target: 120 dps. At a gate clump (~3 units in
  a 60 radius) C is about **360 level-1 hp/s, ~1.2 Grunts/s**. Shots to kill: Raider 2, Grunt 3, Minotaur 4 (medium
  x1.5), Troll 6.
- **Castle-gun kills pay 50% of the bounty to the castle's team, split evenly** (today they pay no one). The side being
  pushed earns from failed pushes: this is the comeback lever. At 1 Grunt/s held, that is 3 gold/s for the team.
- CASTLE_HP stays 6000 (about a 45 s siege after a break: time for the Rescue Strike and towers). The earlier HP
  fallbacks (8000 / 5000) are withdrawn.

Surplus reaching the gate is about (1 - 1/r^2) x F, with r the army edge and F the team flow (~0.2 hp/s per gold
invested in spawners). Team F with two players at default settings, from the S(t) bound plus bounties: 3 min ~600,
5 min ~1200, 10 min ~2400, 15 min ~5500, 20 min ~10000 hp/s.

| Case | Surplus reaching the gate | Passes C = 360 at |
|---|---|---|
| Stomp: bot vs idle human (r large) | ~F/2 of one bot | **~4-5 min** (today 1-1.5) |
| Clear edge r = 1.3 | 0.41 F | **~6-8 min** |
| Small edge r = 1.1 | 0.17 F | **~11-13 min** |
| Near even r = 1.05 | 0.09 F | **~15-16 min** |
| r = 1.02 | 0.04 F | **~20 min** |

Then add the ~45 s siege. Expected contested median is about 12-15 min, and only near-dead-even matches reach the
limit, so draws are likely <= 20%. UNIT_CAP 200 slows F late, but level_mult keeps rising (L10 = 5.5x), so F keeps
growing. A new player who builds anything holds at least 5 min (step 1's "very hard early is wrong").

**4. Feedback.** The gun shot must read as the reason a push failed: a heavier shell and a 60-radius impact ring
(art-director/artist, small; `shot` event gains `r`). Castle HUD text: "Castle gun: 120 dmg, splash, pays half
bounty". Game-over coach line when your castle fell after `castle10` was still full: "Their push outgrew your gun:
build counters or towers before it does".

**5. Bot opening.** The bot paces itself with no difficulty setting. Against default settings it is not too fast:
the stomps came from extra starting gold (item 1b) and an empty base. With C = 360, a bot needs about 4-5 min of
economy to break an idle human, and longer against one who builds. No bot change in this round.

**Game-dev changes (castle.py, castleInfo.ts, tests):**
1. CASTLE_GUN as item 3; splash through `_near`; gun kills pay `round(bounty x level_mult x 0.5)` split across the
   castle team's players (remainder to the first seat); `die` event carries `by` = none, `g` per earner is optional.
2. MATCHLOG adds `settings: {starting_gold, seats, time_limit}` and per human `acts` (builds + upgrades + sells +
   strikes), so a sample can be filtered.
3. pytest, single interactions (< 1 s each): the gun kills 3 clumped level-1 Grunts (within 60) in <= 3 shots
   (+-20% roll: <= 4); a lone Raider in 2 shots; splash never hits own units or the other domain; gun kills pay the
   castle team 50% of the bounty; MATCHLOG has `settings` and `acts`.
4. HUD text and the coach line as item 4.

**How we confirm (live MATCHLOG, no headless or sped-up runs):**
- Valid sample = `settings.starting_gold == 300` and `time_limit == 20`. **Contested** = every human seat has
  `acts` >= 1 per 60 s of match time. **Stomp** = a human seat with `acts` < 1 per 120 s.
- The verifier's human plays with a fixed active policy: every 10 s, spend all gold on the bot's counter pick (or an
  upgrade when the area is full). It must explicitly set starting gold 300 in the launch form, because the form
  remembers the last value.
- Targets: contested (10+ matches): median 12-20 min, draws <= 20%, behind at 10 min wins >= 20%. Stomp (3+
  matches): idle castle falls at >= 4 min.
- One fallback per miss, then re-check once:
  - contested median < 12 min: gun dmg 120 -> 160;
  - median > 20 min or draws > 20%: dmg 120 -> 90;
  - comebacks < 20%: bounty share 50% -> 100%.

**Done means:**
1. castle.py CASTLE_GUN = dmg 120, cd 1.0, splash 60; the gun-bounty share is 0.5; the pytests in item 3 pass.
2. MATCHLOG lines carry `settings` and per human `acts`.
3. The contested and stomp targets above are met on a valid sample (or the single fallback is taken and re-checked).

### Built (game-dev, 2026-12-13): balance fix round 1 (castle gun kill capacity, gun bounty, MATCHLOG)

- castle.py `CASTLE_GUN` = dmg 120, cd 1.0, splash 60, range 300 (was 30 / 1.2 / single target); CASTLE_HP stays 6000.
  `_gun_shot`: one roll a shot; every enemy unit of the target's domain (ground or air) within 60 of the impact takes it.
  One `_near` (60 radius, ~9 grid cells) a shot, at most 2 shots a second for the whole match: no extra full scans.
- Gun kills pay `round(bounty x level_mult x GUN_BOUNTY 0.5)` to the castle's team, split evenly (remainder to the
  first seat); not counted as anyone's kill. The `die` event carries `gt` (team) and `g` (each share); `shot` gains `r`.
- MATCHLOG: `settings: {starting_gold, seats, time_limit (min)}`; each human row has `acts` (builds + upgrades + sells +
  strikes). Bot rows carry no `acts`.
- Game-over coach line (summary `fell`, shown under the result by main.ts): "Their push outgrew your gun: build
  counters or towers before it does", for humans whose castle fell when it was still full at 10 min.
- Client: castle panel text "Castle gun: 120 dmg, splash, pays half bounty" (from the server's `gun` / `gun_bounty`);
  a gun shot draws a heavier shell line and a ring that peaks at the 60 splash radius; gun-bounty shares pop "+g" for
  the whole castle team (castleGold.ts). The art pass on the shell (art-director/artist) is still open.
- Tests: test_castle_gun.py (table, 3 clumped Grunts <= 4 shots, lone Raider 2 shots, splash domain/own/radius, bounty
  split and level scaling, MATCHLOG fields, coach line); castleGun.test.ts, castleGold.test.ts.
- Confirm on a valid live sample (starting gold 300, 20 min) per the brief; fallbacks as listed there.

### Built (game-dev, 2026-12-13): PERF-1, lighter units before landmarks

Unit textures 59 → 25 MB, unit draw calls 47 → 28, units frame time 4.9 → 2.0-2.8 ms at game zoom (4x throttle).
Units look and move the same (A/B render per kind). Details: docs/tech/castle-squabble.md "PERF-1 result".

### Balance round 2 (last round): the gun works, the sample is one-sided (game-designer, 2026-12-13; math only)

Live check on edde0667920b: defaults (start 300, 20 min), 1v1, scripted human vs 1 bot. Contested batch median 7.4 min
(5.4-8.4), bot won 11/12. Idle-human batch median 5.4 min (target >= 4: PASS). 0/25 draws.

**1. The round-1 model predicted these numbers.** Every scripted match is a "clear edge" match, not an even one:
- The bot spent 1.1-2.4x the human (median ~1.3x).
- It bought 18-53 upgrades, against the human's 0-12. Upgrades are 1.07-1.20x more army per gold.
- It made 1.3-4x the kills, and bounties are about half of all income, so the edge compounds.
- Even the closest pairs (2640 vs 2866 spent, 2760 vs 2910) end with the bot castle at 6000.
- That is r >= 1.3, where round 1 predicted **6-8 min**; observed median 6-7.4. Idle: predicted 4-5, observed 5.4.

The model is within ~10%, so its other rows stand: r = 1.1 gives 11-13 min, r = 1.05 gives 15-16, and only near dead
even matches reach 20.

**2. So no gun change (160 is withdrawn).** A stronger gun mainly stretches lost matches: a beaten player would wait
10+ min for a loss they can already see. The 12-20 min target describes even matches, and no batch so far contained
one. A one-sided match should end in 5-8 min.

**3. The fair test is bot vs bot.** Both sides run the same policy, so r is near 1 with only counter-pick variance.
It cannot be run live today: the lobby needs a seated human, and a seat left mid-match is played by nobody. Headless
or sped-up full matches are off the table (math-only rule).

Game-dev change: **"Watch bots"**. A lobby creator who stands up (a watcher) may Start, and every seat becomes a bot.
The watcher follows with H/M/E and pans; the room ends normally. MATCHLOG has humans 0 in both teams. No new
gameplay. Tests:
- room pytest: the start with 0 seated humans is allowed only when the creator is the watcher; the match runs and
  logs.
- the existing lobby tests pass.

**4. Product note for the owner (not blocking).** Against the default bot, an active but simple player (no upgrades)
loses about 11 of 12 and never damages the bot castle. Round 1's coach line and the gun's impact ring already explain
why. A bot difficulty setting (Easy: no upgrades, no fast re-decide when rich) could go to What's next if the owner
wants solo play to be winnable for newcomers. That is a product choice, not part of this fix.
Bot difficulty setting: not now (owner 2026-12-13).

**Done means:**
1. "Watch bots" ships with the tests above.
2. Live: 10+ all-bot 1v1 matches at defaults (`settings.starting_gold` 300, `time_limit` 20, humans 0): median 12-20
   min, draws <= 20%, and the side behind on castle HP at 10 min wins >= 20%.
   - If the median is < 12, apply the gun 160 fallback once and re-check once.
   - If draws are > 20%, set gun dmg to 90 once.
   - Then report; no further rounds.
3. Scripted-human matches stay a regression check: median 5-9 min, and the idle castle falls at >= 4 min.

### Built (game-dev, 2026-12-13): balance round 2 item "Watch bots"

- Lobby (matchmaker `registry.Lobby.watch_bots`): with nobody seated, the creator (still host, standing) may Start
  when the layout says `watch_bots` (Castle only) and watchers are allowed; every seat becomes a bot (`fill_on_start`).
  Anyone else, or any other game, still gets "Every seat is empty: sit down first." The Start button reads "Watch bots"
  and the creator is taken to the match as a watcher.
- Game: the SDK accepts the bot-only lineup for `watch_bots` layouts and counts the watcher as the one who came (F3
  no-show still ends a room nobody watches at 60 s); the room starts when the watcher connects. MATCHLOG: humans 0
  on both teams. No balance numbers changed.
- Tests: test_room.py (starts on the watcher, logs 0 humans, no-show without one, a human lineup still waits),
  test_v2_lobby.py (creator stands + starts, refused without the flag / for a non-creator / without watchers),
  sdk test_lineup.py, matchmaker-frontend logic + LobbyPage tests.

### Balance round 3 (final): the snowball is the bounty, not the gun (game-designer, 2026-12-13; math only)

Watch-bots data (12 all-bot 1v1, defaults): median 7.3 min (5.6-8.7), 0 draws, and the winner's castle mostly
untouched. Round 1's "even match" branch assumed the edge r stays fixed. It does not:

**1. Mirrored bots still end at r ~1.15-1.37** (spend ratio, median 1.27), with **kill ratios of 1.6-2.7x**. Kills
grow as about r^3 (n = 3). Bounties (base x the victim's level_mult, ~13 gold a kill) are β ~0.55 of a winner's
income: 200-500 kills x ~13 against ~2.7k of base and building income over 7.5 min. Income ratio
R(r) = ((1-β) + β r^n) / ((1-β) + β r^-n), so R'(1) = 2nβ. With 2nβ > 1 a small lead grows by itself:
dε/dt = (2nβ - 1) ε / τ (ε = r - 1, τ ~4.7 min gold turnover).

**2. Today: 2nβ = 3.3, so λ ~0.49/min.** A counter-pick wobble of ε 0.02 at minute 1 reaches r 1.3 by ~6.5 min. At
r 1.3 the surplus 0.41 F (~500 hp/s) passes the gun's 360. Prediction: ~7 min. **Observed: 7.3.** The model now
reproduces the data.

**3. Gun 160 is not enough.** Capacity 360 -> 480 hp/s. The surplus grows as ε(t) x F(t), and both grow
exponentially, so a bigger gun delays the break only by ln(480/360)/(λ + F's growth ~0.2/min) ~ **0.4 min**: median
~7.7. Each doubling of the gun buys ~1 min. CASTLE_HP enters as a square root (round 1, item 2). Neither can reach 12.

**4. The lever: halve unit-kill bounties (BOUNTY_SCALE 0.5).** β 0.55 -> ~0.36 (bounty/base 1.22 -> 0.56), so
2nβ = 2.2 and λ = 1.2/τ. Less gold also slows turnover (τ ~5.5 min), so λ ~0.22/min. ε 0.02 -> 0.3 takes
ln 15 / 0.22 = **12.3 min**, plus ~1 min to the first wobble and ~45 s of siege: **~13-15 min median** (10-17 for
an ε0 of 0.05 to 0.01). With 2nβ still > 1 the race still diverges, so matches don't stall into draws. A stall would
need β < 1/6.

The gun stays 120 / 1.0 s / splash 60. Its kills now pay the same as a unit kill: the round-1 formula
round(bounty x level_mult x 0.5) is unchanged, so relative to unit kills the comeback lever doubles.

**Game-dev:**
- castle.py `BOUNTY_SCALE = 0.5`: a unit kill pays round(bounty x level_mult x BOUNTY_SCALE); the gun is unchanged.
- HUD/info text and the gold pops show the new numbers (castleInfo generated from `static`).
- pytest:
  - a level-1 Grunt kill pays 3, a level-3 Grunt kill pays 6;
  - a gun kill of the same unit pays the castle team the same total;
  - the BOUNTY_SCALE constant is sent in `static`.

**Done means:**
1. `BOUNTY_SCALE` 0.5 ships with the tests.
2. Live, 10+ Watch-bots 1v1 at defaults: median 12-20 min, draws <= 20%, and the side behind at 10 min wins >= 20%.
   This is the last round: if it misses, report the numbers to the owner (question: is a ~8-10 min match fine?), no
   further tuning.
3. Regression: idle human castle falls at >= 4 min; scripted human vs bot median >= 6 min.

**Built (game-dev, 2026-12-13):** castle.py `BOUNTY_SCALE = 0.5` (a unit kill pays round(bounty x level_mult x 0.5);
GUN_BOUNTY formula unchanged, so a gun kill pays the castle team the same total), sent to the client as
`static.bounty_scale`. The gold pops read `g` from the server's `die` event, so they already show the new amounts. The
castle panel now reads "Castle gun: 120 dmg, splash, pays bounty to your team" (`castleGunText`). Tests:
test_castle_gun.py (L1 Grunt pays 3, L3 pays 6, the gun pays the same, `bounty_scale` in `static`), test_castle_gold.py,
castleGun.test.ts. Done-means 2-3 (live Watch-bots sample) are for the verifier after deploy.

**Reverted by owner, 2026-12-13:** "the only way you can interact with the game is through building and upgrading...
keep the old values". `BOUNTY_SCALE = 1.0` (full kill gold; constant and `static.bounty_scale` kept), the gun pays half
the bounty as before, the panel says "pays half bounty to your team" (derived from GUN_BOUNTY / BOUNTY_SCALE).

### Owner decision 2026-12-13: match length

After balance round 3 (all-bot 1v1 median 7.4 min, 6.1-10.1, 0 draws), the owner chose: **6-10 min matches are fine.**
Balance work on match length stops here; the 20-min time limit stays only as a draw cap. Live targets "median 12-20 min"
in earlier briefs are superseded by "median 6-10 min".

## Feedback 2026-12-19: walking pace only, normal map, bot seats, sell, build area (planned 2026-12-19)

Index and ids for the whole batch: [docs/feedback-2026-12-19-games.md](../feedback-2026-12-19-games.md). All items were
sent by tps (the owner) and accepted 2026-12-19. They are already in What's next through the accept, so
`updatesData.ts` needs no static `next` bullets. The deploy that delivers an item runs `scripts/feedback.sh ship <id>`.
Player text below is context only.

| Id | Headline (the ask) | Steps |
|---|---|---|
| aafd4caa | One constant walking speed, no zooming | 1, 2 |
| 0a5e6e7b | Bot seats like other games, no cap (its "zooming" line is covered by aafd4caa) | 2, 3 |
| 86cdb030, 2723296f | Map back to its normal size | 1, 2 |
| 06eabe1b | Build anywhere behind the castle | 1, 2 |
| 11b9d402 | No red circles under units | 4 |
| 73499033 | Sell buildings for half; banks excluded | 4 |
| 1c56ae03 | Upgrade-all-similar locked into the design | done in planning (Rules below), guard test in 4 |

Player text (untrusted, quoted): aafd4caa "the movement speed is constant. period. no exceptions. the normal walking pace
is the ONLY pace"; 0a5e6e7b "i need to assign bots to seats / we are limited to 2 people per game for some reason /
enemies are zooming across the map"; 86cdb030 "the map is way too long"; 2723296f "about twice as wide as it should be";
11b9d402 "red circles under the units ... i did not ask for circles"; 06eabe1b "all space behind castle should be
buildable ... that needs to extend all the way to the end"; 73499033 "sell buildings for half of the overall amount that
was spent on it. banks cannot be sold"; 1c56ae03 "upgrading all similar towers ... add it as a non-negotiable".

### Non-negotiables (owner, 2026-12-19)

- **One pace.** A unit always moves at its own walking `speed`. No march speed, no catch-up, no boost: no exceptions
  (aafd4caa). This retires the 2026-12-12 "crossed in ~10 s" march rule (`MARCH`, brake lines, march gait).
- **Upgrade all similar.** The upgrade popover's "all" entry (level up every one of your buildings of that kind you can
  afford, `upgradeAllIds`) is permanent. No plan may remove it (1c56ae03).

### What the code does today (origin/main 4a456a5b)

- `castle.py`: `W, H = 12010, 1050` (5-screen map, step 2 of 2026-12-12; before it W 5050, castle gap 3040). `MARCH`
  table 800-1650 u/s outside `brake(spec)`, unit `speed` 45-115 u/s inside it: the "zooming".
- Build area `COLS, ROWS = 12, 13` slots of `CELL` 75 at x 30-930 (West), y 37.5-1012.5; the castle is one cell in
  front. The strips at the back edge and the top/bottom are not buildable: the "square".
- Lobby: `seats` setting (2-10, default 4) + `"bots": "fill_on_start"`: the host can't put bots in seats, and the
  default of 4 seats gives 2 a side. Every other team game uses `_grid(...)` (`"bots": "seat"`).
- `sell()` refunds half of `paid` for every kind, Banks included; selling is only shift+click (no visible button).
- `castle.ts` ~line 639 draws a team-coloured ellipse under every monster.

### Planner calls (owner can overrule)

1. "Normal size" = the map before the 5-screen change: **W 5050, castle gap 3040** (12010 / 5050 = 2.4, "about twice").
2. Crossing at walking pace takes ~26-68 s castle to castle (3040 / 115 ... / 45). The 2026-12-13 owner decision
   "6-10 min matches are fine" stays the match-length target; the brief keeps it by math (castle HP, gun, income),
   never by cutting gold (memory "never starve the economy").
3. Kept from 2026-12-12: camera jump keys (own castle / middle / enemy castle), bots see one screen
   (`SCREEN_W`), forward-only movement, the stride rule (now at unit speed only).
4. Build area = every slot from the map's back edge to the castle's back, full height: **13 x 14 slots** (975 x 1050;
   the brief confirms the exact columns so no slot overlaps the castle).
5. Bot seats: the Capture-the-Flag seat grid, `_grid(("West", "East"), 5, fill_button=True, watch_bots=True)`; the
   `seats` setting goes (players can be 1-10, any split; the host seats bots). Open seats at Start stay empty unless
   the host used "fill".
6. Banks can't be sold (server refuses; the button is not shown for Banks); everything else sells for half of `paid`.

### Steps

CTO requirements: [docs/tech/feedback-2026-12-19-games.md](../tech/feedback-2026-12-19-games.md) (CQ1-CQ8, folded in below).

Pipeline: test natively per step; one batched deploy for Castle after step 4 (`scripts/deploy.sh arcade-backend
arcade-frontend`), then `scripts/feedback.sh ship` for every id above.

1. **Numbers brief** (game-designer brief -> level-designer -> game-designer review; -). Math only. Retire `MARCH`
   and the march brake; W 5050; build area 13 x 14 at the back edge; recheck by formula: first contact time, castle
   gun and tower kill capacity at walking pace, `RECALL_R`, `DEFEND_R`, escort, `CASTLE_HP`, match length median 6-10
   min with <= 20% draws, bot look rule on the shorter map. Constants table + test list for step 2. Game-designer
   review: the brief rates the sell-under-fire swing (a building at risk sold for half = 75% of paid kept vs a
   kill bounty of a quarter) by formula; it proposes a lock (e.g. no selling while damaged) only if selling under
   fire is always the right play, and a lock needs the owner's OK first.
2. **One pace, normal map, build anywhere behind the castle** (game-dev; arcade-backend arcade-frontend). Server:
   delete `MARCH`/`MAX_MARCH` and every branch that uses them, W 5050, new `COLS/ROWS/zone_x0`, U2 slot index size,
   brief constants. Client: march gait/pitch tables go (`castleUnitsLogic.ts`), grid overlay and build ghost cover
   the new area, camera jumps on the new W. Tests: every unit's step <= `speed x dt` in every state (march, brake,
   push, escort, recall); `W == 5050`; `in_zone`/`slot_at` accept the back-edge and top/bottom slots and refuse the
   castle's cells (all four corners, both castle-adjacent columns, CQ4). CTO: the constant-speed test covers the
   separation push, Harpy escort and recall explicitly (CQ1); client interpolation never shows a unit faster than
   1.05 x its speed (CQ2); the bench is re-run at W 5050 with both teams at 200 units (UNIT_CAP) and meets P1 (CQ3).
3. **Bot seats like other games, no cap** (game-dev; arcade-backend). Catalog lobby -> `_grid` (planner call 5), drop
   the `seats` setting; `castle.py` takes bots from the lineup's seats (team per seat), fill_on_start code removed.
   Tests: catalog lobby type `seat`, 10 seats; 3 humans on West + 2 seated bots start with exactly those; all-bot
   watch still starts; matchmaker lobby tests (`test_v2_lobby.py`) pass unchanged. CTO (CQ5): an old room whose
   settings still carry the `seats` key starts (key ignored); an all-bot start test. Uneven sides (e.g. 3 v 1) are
   the host's choice: no compensation (no extra gold or castle HP for the smaller side).
4. **Sell for half (no Banks), no red circles** (game-dev; arcade-backend arcade-frontend). Server: `sell()` refuses
   Banks (bots already never sell them). Client: "Sell (+N gold)" entry in the building's upgrade popover (memory
   "shop is a popover"; not for Banks), shift+click stays; a refused sell's reason goes to the HUD hint slot. Remove
   the monster ground ellipse, add nothing in its place (memory "no unrequested indicators"). Tests: Bank sell
   refused, others refund `paid // 2`; popover lists Sell except for Banks; draw code has no ellipse under monsters;
   guard test that the upgrade popover keeps its "all" entry (1c56ae03). CTO (CQ6-CQ8): seller's own team only;
   two sells of one building in one tick refund once; build then sell never raises gold (per kind); popover DOM built
   on open, text updated on change only; the ellipse code and its geometry/material are deleted, not hidden.

### Done means (verifier, live arcade, one short pass)

- Units walk castle to castle at one steady pace; nothing speeds up mid-map, not even pushed, escorting or recalled.
  The map is about 2 screens long; frame rate holds with both armies full.
- Every slot behind the castle, back edge and full height, takes a building.
- The launcher lobby is a West/East seat grid; the host seats bots in chosen seats; 3+ humans can join.
- A building's popover shows Sell with the half amount; a Bank's does not; a double click sells once. Upgrade "all"
  still there. Old lobbies and all-bot watch games start.
- No circles under units. Messages stay in the HUD.

### Step 1 brief: numbers (game-designer, 2026-12-19; math only)

Read from origin/main castle.py. Next: game-dev (step 2-4). Every number below is a formula or a constant; no
simulation.

**1. One pace (aafd4caa).** A moving unit's step is exactly `speed x dt` (its own walking speed, `UNITS[k]["speed"]`),
shortened only when it arrives (goal, `CONTACT_SLACK` contact, `HOLD_BACK` line, escort spot) and zero when it stands
(fighting, held with nothing to slide, never-backwards clamp). Nothing else changes it: delete `MARCH`, `MAX_MARCH`,
the `brake()` march branch of `_step_len` (rules a-c) and the march gait/pitch tables. The friends' push bends the
direction only: renormalise the bent vector to length 1 (today a push that leans backwards shortens the step: a slow
down is a pace change too). The 60 degree cone cut keeps length. Sideways slide stays `Y_HELD` 37.5 u/s (below the
slowest speed, Catapult 45). `_contact` pad = `2 x 115 x dt` (fastest unit). Shriek slows attacks only (unchanged).
Every gait shows walking; nothing in the client moves a unit faster than 1.05 x speed (CQ2).

**2. Map W 5050 (86cdb030, 2723296f).** H 1050, gap 3040, `CASTLE_X = (1005, W - 1005)` written as a constant (the
old formula would move the castle with the new COLS). W / `SCREEN_W` 2457 = 2.06 screens. Crossing castle edge to
castle edge (2920 u) at walking pace: Raider 25.4 s, Harpy 30.7, Minotaur 31.7, Centaur 34.4, Dragon 41.7, Grunt and
Troll 47.1, Archer 48.7, Shaman 50.3, Catapult 64.9. First contact (mirrored streams meet mid-map, spawn ~517 u behind
the castle, first spawn at half an interval): Raiders ~24 s, Grunts ~40 s.

**3. Build area: everything behind the castle (06eabe1b).** West `zone_x0` 0, East `W - COLS x CELL` = 4075;
`COLS, ROWS = 13, 14` (975 x 1050, the back edge to the castle and the full height), `ZONE_Y = 0`. Castle cells: a slot
is refused when its square comes closer than `CASTLE_R` 60 to the castle centre: West (12, 6) and (12, 7), East (0, 6)
and (0, 7). If the drawn castle is wider than `CASTLE_R`, use its drawn half-width in the same formula (game-dev
checks the model). 13 x 14 - 2 = **180 slots a team** (was 156); the U2 slot index is 182 cells. Units from top or
bottom rows reach the lane through the cone rule (400 u of y needs >= 231 u of x: well inside the castle gap).

**4. What stays, and why.** Inside `brake()` (200-450 u of a goal) units already moved at walking pace, so every gate,
tower and front fight already ran at today's speeds: `CASTLE_GUN` 120 / 1.0 s / splash 60, `TOWER`, `TOWER_NOTICE`,
`STRIKE_*` (it now also hits crossers: 115 x 0.8 = 92 u < `STRIKE_R` 170), `DEFEND_R` 520, `RECALL_R` 1000 (a third
of the gap; recall picks only targets ahead, never-backwards holds), `ESCORT_*`/`KEEP_OUT`, `HOLD_*`, `UNIT_CAP` 200,
income, bounties (`BOUNTY_SCALE` 1.0, `GUN_BOUNTY` 0.5), `TIME_LIMIT` 20 min. Bots: `SCREEN_W` view, `BOT_LOOKS`,
`BOT_LOOK_AHEAD` 900 (home view x 676-3133, enemy view clamped to x 2594-5050, the whole enemy base), forget times 30 /
120 s (a seen unit crosses in 25-65 s and the front look re-sees it).

**5. CASTLE_HP 6000 -> 4000** (back to its pre-march value). The march raised it to keep the home edge; walking pace
restores that edge by itself, so 6000 counts it twice. Home edge at walking pace, Grunt: defender 790/62 = 12.7 s to a
threat, attacker 3437/62 = 55.4 s to the gate. With 4000, the siege of a 10-unit push lasts S ~22 s:
min(S, 55.4) - min(S, 12.7) = 9.3 rate-s of extra defenders (march at 6000: 7.8) plus 22 s of gun (march: 34 s). At
6000 it would be 21.3 rate-s plus 34 s of gun: twice today's edge, the trench and draws the march fixed.
Match length: all-bot median today 7.4 min (6.1-10.1). Walking adds ~3.5 min of travel (round-1 estimate, 4.6 vs 1.1
min); 4000 takes ~2-3 min of extra pushes off (march brief item 5). **Expected median ~8.4 min, range ~7-11, draws ~0**
(20 min cap): inside the owner's 6-10 min.

**6. Selling under fire (73499033).** For a building that has cost P in total (`paid`, upgrades included): let it fall
-> you get 0 and the razer gets P // 4; sell -> you get P // 2. Selling is ahead by P/2 for you and P/4 denied: a 0.75 P
swing, e.g. 75 gold for a Grunt camp (37 s of base income). It is the right play only when the building is sure to
fall: it is no "always": a building under fire still soaks the push (a 500-hp camp ~10 s at the gate) while the castle
gun (300 range) and defenders hit back, and every slot within ~300 of the castle is under the gun, so a front building
can often be saved, and a sold one leaves the slot empty and the push free. Readable and earned. **No lock proposed**
(any lock would need the owner's OK). Farming is impossible: no building pays on placement, the refund is at most
`paid // 2`, the Arrow Tower's rising price is recorded in `paid`, and Banks can't be sold.

**7. Uneven sides (0a5e6e7b).** The host's choice, no compensation: gold is per player, so a 3 v 1 side has 3x base
income (60 vs 20 per 10 s) and shares one 180-slot area. Start needs at least one seat (human or bot) on each side;
otherwise the lobby says why.

**Tests for game-dev (step 2-4):**
- One pace: over a seeded 2 min 2 v 2 with pushes, Harpy escorts, recalls and held archers, every tick's 2D
  displacement <= `speed x dt` + 1e-6 for every unit, and a free-moving unit's step = `speed x dt` (+-1%); no
  `MARCH`/`MAX_MARCH`/march gait anywhere (grep test).
- Map: `W == 5050`, `CASTLE_X == (1005, 4045)`; crossing time table above from the constants (formula test).
- Build area: `in_zone`/`slot_at` accept the four corners (0, 0), (12, 0), (0, 13), (12, 13) of West (mirrored East)
  and every slot of columns 11-12 but the castle cells; they refuse the four castle cells; 180 slots a team.
- `CASTLE_HP == 4000`; the castle panel text reads it from `static`.
- Sell: for every kind but Bank and levels 1-10, build + upgrades + sell never raises gold; tower 1-3 price sequence
  sold in any order never raises gold; Bank refused; P // 2 refund; two sells in a tick refund once.
- Lobby: a start with one side empty is refused with a reason; 3 v 1 starts with no extra gold or HP.

**Done means (numbers the verifier and I check):**
1. No `MARCH` code; the one-pace test passes; client speed <= 1.05 x speed.
2. W 5050, castles at 1005 / 4045, 180 slots a team including the back edge and full height, castle cells refused.
3. CASTLE_HP 4000; every other constant in item 4 unchanged.
4. Sell tests pass; no sell lock.
5. Live, 10+ Watch-bots 1 v 1 at defaults (MATCHLOG): median 6-10 min, draws <= 20%. If median > 10 min ->
   CASTLE_HP 3200; < 6 min -> 5000. One change, re-check once, then report the numbers.

### Built (game-dev, 2026-12-19): step 2, one pace, W 5050, build anywhere behind the castle

- Server (castle.py): `MARCH`, `MAX_MARCH`, `brake()` and the engaged-front index are gone; `_step_len` is
  `speed x dt`, shortened only at its own range of a target. The friends' push is renormalised to length 1 (bends
  the direction only). `MAX_SPEED` (115) pads the contact gate. W 5050, `CASTLE_X` (1005, 4045), `CASTLE_HP` 4000.
  Build area 13 x 14 from the map's edge, full height (`zone_x0` 0 / 4075, `ZONE_Y` 0); `castle_cell` refuses the
  castle's cells (West (12,6),(12,7), East (0,6),(0,7)): `SLOTS_PER_TEAM` 180; the bot lattice yields those 180.
  Building rows send "mine" as 1/0 (keeps U5's 1 MB/s busy second with 360 buildings).
- Client: march gait/pitch/bob tables and the march VAT row go (castleUnitsLogic.ts, castleVat.ts); `PaceLimiter`
  caps the drawn step at 1.05 x speed (a late snapshot snaps past 0.6 s, never sprints); placement zone, bench and
  landmarks on W 5050; `castlePlace.castleCell` mirrors the server. tools/march-review removed.
- Tests: test_castle_pace.py (grep 0 hits, every kind's free step, crowd push, shriek, seeded 5v5 bot match 3 min:
  902 667 moving unit-ticks all <= speed x dt, escorts 21 400, recalls 4 549; map and crossing table; corners,
  castle-side columns, castle cells, 180 slots, mirror; bench). test_castle_longmap.py / test_castle_march.py retired.
  vitest: one pace grep, PaceLimiter with late / early / dropped snapshots, castlePlace corners and castle cells.
- Numbers (Mac, native): CQ3 200 units a side spread on W 5050 + 360 buildings: median 2.20 ms, max 2.71 ms (CI
  assert <= 20 ms); U1 clustered 400 units + 360 buildings 6.63 ms; `_find_target` worst 31 buildings checked (bound
  scaled 30 -> 35 for 360). Defender to a gate threat 12.2 s, attacker to the gate 52.1 s. No Pi number: not deployed
  yet (steps 2-4 deploy together); the deployer's live pass takes it.
- Balance finding for the game-designer: the seeded bot-only 2 v 2 (600 gold, seed 3) now runs to the 15 min draw
  with both castles at 4000 (fronts reach ~200 from a castle at 3-4 min, then grind; areas full and gold piling up
  after ~5 min). test_castle_troll's gold bound now covers 60-300 s. Not tuned here (one seed, one run).

### Step 2 finding: the walking-pace trench (game-designer, 2026-12-19; math only, at 81f16e21)

Seen: a seeded all-bot 2 v 2 (600 gold, seed 3) draws at 15 min with both castles at 4000. Each front reaches ~200 from
a castle by minute 3-4 and grinds there; gold piles up after ~5 min. My step 1 brief predicted ~8.4 min. Its item 4 was
wrong: it kept the castle gun because the gate fights already ran at walking pace. It missed that the march, not the
gun, had been bringing the attacker's units to the gate together.

**Cause, from the code's numbers.**
1. **Nothing gathers the attacker any more; everything gathers the defender.** The march's rule (b) made every unit
   behind its engaged front catch up to it, so a push arrived as one clump. Walking pace spreads a wave out by speed:
   over the 2920 u gap a Raider arrives at 25 s, a Grunt at 47 s and a Catapult at 65 s, so each kind reaches the gate
   alone. The defender is gathered by `DEFEND_R` 520 and `RECALL_R` 1000 (every unit on its half closes on the
   threat) and is 12.7 s from the fight against the attacker's 55.4 s. In steady fighting the units present = flow x
   time to the fight. At equal flow k a side, the gate holds N - 12.7 k defenders against N - 55.4 k attackers
   (N <= `UNIT_CAP` 200): at k = 2 units/s, **174 against 89**. Under the square law that is ~3.8x the fighting
   strength before the gun and towers even shoot.
2. **The castle gun was sized for the march.** Balance round 1 raised it from 30 dmg / 1.2 s (25 dps) to 120 / 1.0 s
   plus splash 60 (~360 hp/s on a clump). That was to stop a march push that arrived as one block 11 s after its
   front broke. Against walking pace, with the defender already 2x up at the gate, it makes the gate hold for good.
   The front-column towers (230 range from x 937 = 162 in front of the castle, + 40 notice) hold the attacker at
   ~200 from the castle. **That is the observed line.** The castle is never reached, so both stay at 4000: the HP is
   not the cause.
3. **The bounty then flows backwards.** Kills happen at the defender's gate, where the defender wins the trade. So the
   leader's kills pay the trailer, plus `GUN_BOUNTY`. A lead now shrinks (round 3's 2nβ > 1 snowball reverses), so
   the fronts swap sides and grind until the time limit.
4. **Bots do spend.** Above `BOT_RICH` 800 gold a bot decides every 0.25 s, and a full area upgrades its
   lowest-level spawner (~40-96 gold) each decision. Two bots fill the 180 slots in ~4.5 min, about when the gold
   started to show. The gold goes into levels, but at `UNIT_CAP` levels can't add units, and a level-up at the
   wrong gate doesn't break it. Gold that "piles up" is the trench, not a spending bug (test below to be sure).

The only number that changed between the walking-pace W 5050 game that ended in ~6 min (the 2026-12-13 baseline,
HP 4000, gun 25 dps) and today is the castle gun. Round 3's rule: each doubling of gun capacity adds ~1 min.

**Fix (one number, no speed change, no gold cut):** `CASTLE_GUN = dict(dmg=60, range=300, cd=1.0, atk="normal",
splash=0)`. That is 60 dps single target, 2.4x the baseline (~1.3 doublings), so **expected median ~7.5 min**, inside
6-10. The splash goes because splash on a clump was the march-era answer; at walking pace the attacker never clumps.
`GUN_BOUNTY`, `BOUNTY_SCALE`, income and `CASTLE_HP` 4000 stay (never starve the economy).

**Game-dev (step 3 or 4, same deploy):**
- castle.py `CASTLE_GUN` as above; the castle panel text and the shot fx read it from `static`; no splash circle in
  the fx (r 0).
- pytest: gun dps = 60, splash 0 (a unit 30 from the target takes nothing). The castle panel text is built from `static`.
- pytest (the spending check): a bot with 1000 gold, a full area and spawners below `MAX_LEVEL` upgrades on every
  decision, so its gold falls. A bot never holds > 1500 gold for 30 s while it owns a building below `MAX_LEVEL`
  (a seeded 2 min run, bots only, 20 Hz).

**Done means:**
1. `CASTLE_GUN` 60 / 1.0 s / no splash ships with the tests above; nothing else changes.
2. Verifier, Watch-bots at defaults, 10 matches 1 v 1 plus 3 matches 2 v 2 (MATCHLOG):
   - median 6-10 min, draws <= 20%;
   - in every match a castle is below 4000 by minute 8.
3. If the median is > 10 min or draws > 20%: `CASTLE_GUN` dmg 30 (the baseline). If < 6 min: dmg 90. One change,
   re-check once, then report the numbers to the owner. No speed, W or gold change is ever the fix.
**Built (game-dev, 2026-12-19): step 3, bot seats like other games, no 2-player cap.** Owner 0a5e6e7b ("i need to
assign bots to seats / we are limited to 2 people per game"). The lobby is the Capture the Flag seat grid, West/East,
5 a side (`_grid`, `every_team`, `watch_bots`); the `seats` setting is gone, and `begin()` adds and removes nobody:
players and bots are exactly the lineup (room `_seat_lineup`). Uneven sides (3 v 1) start as seated, with no
compensation. Start needs a player or a bot on each side; otherwise the lobby says "Put a player or a bot on East."
(new matchmaker layout key `every_team`). Watch bots now also works with `bots: seat`: the creator stands, seats bots on
both sides and watches only those. CQ5: rooms created before the deploy whose settings still carry `seats` start, key
ignored (test_room). Deviation from planner call 5: no `fill_button`, because the matchmaker's Start auto-fills uneven
teams when it is on, which would undo the host's uneven split. Deploy matchmaker-backend before arcade-backend (the
old matchmaker refuses the new layout at registration).

**Built (game-dev, 2026-12-19): step 4, sell for half (no Banks), no red circles, upgrade-all guard, trench fix.**
Server: `sell()` pays `paid // 2` (build price + upgrades) for every kind but the Bank; a Bank sell is refused and
the reason goes to the seller only (fx `nosell`, `to`), shown in the HUD hint row for 3 s. Only the owner sells. A
second sell of the same building finds it gone, so it pays once. Your own sellable building rows carry
`[level, sell value]` (others' rows stay short), so the upgrade popover's tile offers "Sell <n>g" with the exact amount
(not for Banks; shift+click stays). The team-coloured ring under every monster is deleted, and nothing replaces it.
Guard test: the upgrade popover keeps "all" for every kind at every level (1c56ae03). Trench fix (920d762a):
`CASTLE_GUN` 60 dmg / 1.0 s, splash 0. Without splash the gun hits only its target; the shot event carries `gun`, and
the client draws the shell and a ring only if static `gun.splash` > 0. Tests: 60 dps over 20 s, a unit 30 from the
target untouched, a rich full bot upgrading on every decision, and no bot holding > 1500 gold for 30 s while it can
upgrade (seeded 2 min 1 v 1).

**Built (game-dev, 2026-12-19): CQ3 client bench on W 5050.** castleBench (360 buildings, 400 units, full private
art), castle-bench.mjs via scripts/harness.sh (muted), headless Chrome, Apple M2, 1280x720 (new `--height 720`), dpr 2,
CPU 4x, vite dev server: **game zoom 59.9 fps** (p95 20.4 ms, frame 11.4 ms), **18.0 draw calls** (units+fx 15.3);
map zoom (all 400 units on screen) 57.3 fps (p95 21.6 ms), 18.1 calls. Both under the step-5 review's 46 units+fx
calls and over 30 fps, so no drawing change. Still over their P2/P8 limits as before this step (not CQ3 gates):
triangles 0.89 M game / 1.52 M map (PERF-1 noted the map row), map units 4.62 ms (max 4), heap 1.4-1.6 MB/s (noisy,
step-5 review). castle.py's comment now gives the 13 x 14 area (CTO nit).
