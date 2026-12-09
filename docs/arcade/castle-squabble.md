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
- Castles have 4000 HP and a defensive gun. Win: destroy the enemy castle; after 25 minutes, more castle HP wins.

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
