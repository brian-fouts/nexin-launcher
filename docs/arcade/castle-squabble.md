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
