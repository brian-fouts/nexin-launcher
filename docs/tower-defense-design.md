# Tower Defense: design

> Status: **built and deployed 2026-11-29** (see "As built" at the end).

## Before this design

- Single player plus up to 10 read-only watchers; the simulation ran in the player's browser, so watchers didn't
  see enemies. Replaced by the server-run game below.

## Owner answers

### Core loop (2026-11-28)

- Monsters try to reach **your castle**.
- Monsters walk a **pre-programmed path**. The only collision detection they need is against each other.
  On contact they **overtake**: slide around each other (staying within the path width) and keep walking.
- Towers **cannot be placed on the path**, on the **castle**, on **trees**, or on any other **permanent fixture**
  (rocks, water, if the map has them), and towers **may not overlap** each other.
- Neither monsters nor towers can attack the player.
- The **castle sits at the end of the path** and **looks more busted up as lives drop** (e.g. damage stages at
  75% / 50% / 25% lives: cracks, fallen battlements, smoke and fire; watchers see the same).
- The path to the castle stays about the same as today's path between the trees
  (`enemyPath` in `tower-defense-backend/tower/data/map_definition.yaml`).

### The player (2026-11-28)

- The player is a **character that walks around the map**.
- The character **can't interact with monsters** (no attacking, no blocking); it only walks and builds.
- Look and speed: owner said "pick something, easy to change". Default: a simple low-poly figure in a bright player
  color with the player's name above it; speed **1.5× the monster speed**, so it can outrun a wave to reach a spot.
  Both live in the config file (speed, radius, color, model).
- To place a tower, the player walks **close to the spot** and places it there.
- The player can **walk anywhere**: nothing blocks the character, including the path and the monsters.
- Controls: **WASD** moves the character; **right click** opens a context menu to place a tower; **left click**
  selects a tower or a unit.
- Camera: **arrow keys** move it (separately from the character). For now the **whole map fits on screen**, so the
  camera rarely needs to move.
- Selecting a **monster** shows its **health** and its **gold value**.
- Selecting a **tower** shows its **upgrade level**, an **Upgrade** button (with its cost; hidden at max level, if a
  max is configured) and a **Sell** button showing the gold you get back.
- **Placing** needs the character at the spot: the player's bounding circle must **touch or lie inside** the new
  tower's bounding circle (distance between centers ≤ player radius + tower radius); **upgrading (and selling) works from anywhere** on the map.

### Losing (2026-11-29)

- A monster that reaches the castle **disappears** and the player **loses a life**.
- At **0 lives** the game is lost.
- **No win condition: arcade style.** Waves keep getting harder until it's impossible; the score is the wave reached
  ("<name> reached wave N", as today).
- The player starts with **20 lives**. (Later idea, not now: extra lives at some level.)
- Every monster costs **1 life** (for now).
- Towers **can be upgraded**; each upgrade costs **exponentially more gold**. Owner: "make something reasonable",
  but it must be **configurable per tower and per level** (and monsters per level). Default chosen (modeled on common
  tower defense games, e.g. Kingdom Rush's 3–4 levels at roughly ×1.5 per step):
  - Levels start at 1 (as built); **no maximum level** for now (owner). A max per tower can be set in the config.
  - Upgrade to level L costs **build cost × 1.5^(L − 1)**, rounded to 5 gold. Machine gun: 150, 225, 340, 505, …
  - Each level: **+30% damage, +5% range**; fire rate unchanged.
  - All of it lives in one config file (tower → list of levels with cost, damage, range, fire interval;
    monster → health and gold per level), so any number can be changed without code.
- Towers can be **sold for 50%** of the gold spent on them (build + upgrades), rounded down. Configurable.
- **Today's tower effects stay** (owner): flamethrower 3 s on / 2 s off, slime corrosion + 50% slow, oil puddles
  (oil-saturated monsters), cannon and rocket blast areas, laser beam.
- **New towers: all five approved (owner), plus oil + fire ignite.** Default prices (configurable): Ice 400,
  Plague 700, Tesla 800, Marker 900, Beacon 1200. Sources (from common tower defense mechanics: Kingdom Rush,
  Infinitode 2, Element TD 2, Path of Exile's Blight):
  | Tower | Effect | Combo |
  |---|---|---|
  | Ice | Chills (slow) on hit; repeated hits freeze the monster solid for ~1 s. Freezes don't stack. | Frozen monsters take extra cannon/rocket damage (shatter). |
  | Plague | Toxin damage over time that **spreads** to monsters within a short radius; the spread copy is weaker. | Dense waves (late levels) let it chain far. |
  | Tesla | Lightning **chains** from monster to monster, ~15% less damage per jump, up to N jumps. | Oil-soaked monsters conduct: extra jumps. |
  | Beacon (support) | Doesn't attack: towers in its radius get +damage / +range. | Rewards clustering towers. |
  | Marker | Marks monsters in range: they take +X% damage from everything. | Helps against late-game health. |
  Also suggested: **oil + fire ignites** (flamethrower on an oil-soaked monster sets it burning), if not already so.

### Levels (2026-11-29)

- A **level is a single wave** of monsters.
- The next wave starts **10 seconds after the previous wave ends** (every monster killed or at the castle),
  with a **countdown** on screen.
- **Wave 1 starts 30 seconds** after the game starts (same countdown), so the player can place a first tower.
- Monsters per wave: **10 for waves 1–5**, then **doubling every 5 waves** (compounding): waves 6–10 have 20,
  11–15 have 40, 16–20 have 80, … Wave N has `10 × 2^floor((N − 1) / 5)`.
- Monster health grows **10% per level, compounding**: level N health = base × `1.1^(N − 1)`.
- Base (level 1) health: enough to **survive 2 hits from the machine gun** (4 per hit): **12 health**, so the
  3rd hit kills it.
- **One monster kind** for now, getting harder every level.
- **Every level has a monster configuration**: an **array of monster entries**, each a **monster id** plus a
  **modification config** (e.g. `{"monster": "grunt", "mods": {"health": 1.21, "speed": 1.0, "gold": 14}}`).
  The wave size, health and gold rules above are the default that generates these entries for **levels 1–60**.
- **After level 60: one wave that never ends.** It starts with what the formulas give level 60. Whenever a monster
  **dies**, a new one spawns **immediately** with **twice the health of the one that died** (only health doubles;
  a monster that reaches the castle is not replaced).
- Spawn pace: **about 2 monsters per second** by default (configurable per level). So at most ~2 × (seconds to walk
  the path) monsters are alive at once, whatever the wave size; wave 60's 20480 take ~2.8 h to enter.
- Gold per kill **stops increasing at level 60**: it stays at level 60's value, `10 + 2 × 59` = **128 gold**.
- What the formulas give (monsters per wave / health): wave 1: 10 / 12, wave 20: 80 / 73, wave 30: 320 / 190,
  wave 40: 1280 / 494, wave 50: 5120 / 1281, **wave 60: 20480 / 3322**.
- Monster **speed is the same on every level** (today's speed), but configurable per level in the same config file.
- The player **can pause**. If the player **disconnects, the game pauses** until they come back (Resume in the
  launcher). Watchers see "Paused". The matchmaker's 15-minute no-player grace still ends an abandoned session.

### Gold (2026-11-29)

- The player gets gold when a monster dies: **10 gold per monster at level 1**, **+20% each level** after that.
  Flat, not compounding: +2 gold per level (10, 12, 14, 16, …), so level N gives `10 + 2 × (N − 1)`.
- The player starts with **100 gold**: enough for **one weak tower**. (First said 1000; changed to 100 so it fits
  today's tower prices.)
- Today's tower types and prices stay: **machine gun 100; laser 200; flamethrower 300** (laser and flamethrower were 100); cannon 300; rocket 500;
  **slime 500; oil 1000** (changed from today's 600 / 700 in `tower-defense-frontend/src/towerTypes.ts`).

### Watchers (2026-11-29)

- Watchers see **everything of consequence exactly as it happens** for the player: the character's position, every
  tower (where, which level), every monster's position, every bullet / laser / area effect, lives, gold, wave and
  countdown. The core game mechanics must match exactly.
- Watchers do **not** see the player's menus or clicks (context menu, buy/upgrade/select panels).
- Each watcher has **their own camera** (arrow keys).
- Consequence (technical): the game state must have **one source of truth** that both the player and watchers are
  shown from; today's browser-only simulation can't meet this.
- **Decision (owner): the server is the authority** and shares state. The backend runs the simulation (fixed tick,
  ~20 Hz); the player's browser sends only inputs (WASD, place, upgrade, sell); player and watchers render the state
  the server sends. The player's own character is predicted locally and corrected to the server's position.

### Screen (HUD) (2026-11-29)

- Lives, gold, wave number, countdown to the next wave, size of the next wave.
- **Pause** button (player only).
- **Who is spectating** (watcher names).
- **Time survived** in minutes, counting only time the game was running (not paused, not disconnected).

## Open questions

None. All answered 2026-11-29.

## Difficulty v2 (owner, 2026-11-29)

Replaces the earlier gold and health formulas ("10 + 2 per level", "+10% health a level"). The wave sizes (10, then
doubling every 5 levels) stay.

- **Goal:** after almost every wave the player must place another tower to survive, and which tower matters.
- **Gold:** each wave pays about the next tower on the price list (100 × wave number up to wave 12, then +12% a
  wave), split over its monsters (a Runner is worth 2 grunts, a Brute 12, a Swarmling ½).
- **Health:** measured, not guessed. `python -m tower.tools.calibrate` plays the game with a bot that buys one
  sensible tower per wave (machine gun, laser, cannon, ice, …) at the spot covering the most road. Each wave's
  health is the most the bot survives without losing a life, × 0.8 (people place worse than the bot); bosses × 0.9.
  Past the measured waves, total wave health keeps the last measured growth rate. The curve is in
  `tower/data/curve.json`; `python -m tower.tools.make_levels` rewrites the levels from it.
- **Monster kinds** (`tower/data/game.json`, each with its own model):
  - **Grunt** (purple): the plain one.
  - **Runner** (blue and green): ~3× grunt speed. At full speed 80% of bullets miss and a laser beam does 30%.
  - **Brute** (brown and red): big, ~½ grunt speed, armor 8 (each hit loses 8 damage, at least 15% gets through,
    so bullets barely scratch it), costs **5 lives** if it reaches the castle.
  - **Swarmling** (tiny, magenta with yellow wings): very fast, low health, 45% of bullets miss.
- **Evasion (owner):** only precise single-target hits can be dodged: bullets (and laser beams lose damage). Area
  effects never miss: cannon and rocket blasts, lightning chains, fire, oil, slime, plague, damage over time. Ice and
  slime bolts always land (slowing is the answer to fast monsters). Any slow, chill, freeze or oil cancels evasion.
  Misses show a small "miss".
- **Boss waves every 5 levels** (title and hint in the wave banner, and named in the countdown before it):
  - 5: **3 Runners**: they get through unless you slow them.
  - 10: **1 Brute**: a ton of health, very slow; needs big hits (laser, cannon, rocket, fire, marker), not bullets.
  - 15/25/35/45/55: more Runners (5, 8, 12, 16, 24). 20/30/50: more Brutes (2, 3, 6).
  - 40: **The Swarm**: 150 Swarmlings at 10 a second. Bullets are close to useless; oil + fire, slows and blasts
    win. Its total health is 60% of a normal wave-40 wave (not measured by the bot).
- **Mixing:** from wave 11 normal waves include Runners (and from 20 Brutes), growing until wave 50, where they are
  ordinary monsters that show up regularly (~15% Runners, ~2% Brutes).
- All of it is data: monster stats, dodges, lives, boss list, income and mixing are constants in `game.json` and
  `tower/tools/make_levels.py`.

## Changes from playtesting (owner, 2026-11-29)

- **Building:** right-click anywhere, or **B** at the pointer (2026-12-28: Opera's mouse gestures take the right button), opens the tower picker; pick one and it follows the cursor, tinted **green**
  (with its range circle) where it can go and **red** where it can't, with the reason next to the cursor.
  Left-click builds it: the character walks there first if it's too far (WASD cancels the walk). Esc
  cancels; right-click again to pick a different one. Replaces "right-click a spot, then pick".
- **Ice:** big frost balls that burst (splash 10), chilling everything in the burst. The slow lasts 2 s at level 1,
  growing evenly to 5 s at level 7; ice towers max out at level 7 (`chillSeconds`, `chillSecondsMax`,
  `upgrade.maxLevel` in game.json).
- **Camera:** by default the road area (gate to castle) fills ~90% of the screen; the wheel zooms out to see the
  forest. The map was made wide (344 × 236) to fit a 16:9 screen; the road keeps its length (45 s).
- **Sizes:** models are drawn bigger than their rule footprints: monsters 1.5×, towers 1.35×, the character and
  projectiles bigger. Rules (collision, placement) are unchanged.
- **Play again:** never fails silently: the page pings every 20 s so the connection stays open after game over,
  the server answers every Play again, finished games are kept an hour (was 10 min), and if a new game can't be
  started the player is sent to the launcher.

## More playtest changes (owner, 2026-11-29)

- **Evasion scales with speed:** a monster at half speed dodges half as often; frozen ones never dodge.
- **Ice burst grows with level:** radius 20 at level 1 (reaches the neighbours), 45 at level 7 (`splash`, `splashMax`).
- **Flamethrower reach** 28 → 42.
- **Oil (1000 gold) is a big deal, oil + fire a bigger one:** big slicks (radius 14, +2/level, every 3 s, last 10 s);
  oily monsters walk 10% slower and conduct lightning. Fire on an oily monster: its burn is 8× the flame's burn
  (+2× per oil level) for 6 s (+1.5 s per level), direct flame does double, and the slick itself catches fire,
  igniting everything that walks through it. One flamethrower does ~4.8× its damage on oil (tested).
- **Upgrades beat more towers (owner):** level 1→2 costs one more tower; each upgrade ×1.5 the last. Damage =
  (gold in the tower ÷ its price) × (1 + 15% per level): level 2 = 2.3×, level 3 = 4.55×, level 5 ≈ 14.6×. Range +6%/level.
- **Brute armor** = 1% of its max health per hit (min 15% through), so it stays relevant as towers grow; beams and fire ignore it.
- **Calibration bot** upgrades whenever that's cheaper than its next tower and buys a boss's counter before it
  (Ice before Runners, Rocket before the Brute). Level 10 check (9,101 gold, one or two towers fully upgraded):
  Rocket, Laser, Oil + Flamethrower kill the Brute; Machine gun and Cannon don't.
- **Summary screen** at game over: per tower type (built, best level, gold, damage, damage per 100 gold, lost to
  armor/dodges), per monster (killed, got through, lives), the waves that cost lives, and tips. Oil and Marker are
  credited with the extra damage they cause.
- **Look:** flamethrower = shader jet (blue core → yellow → orange edges, wisps, smoke); oil slicks are messy splats
  (ragged blob, drips, droplets) inside their real radius.
- **Sound is recorded, not synthesized (owner):** CC0 recordings (BigSoundBank, OpenGameArt firearm library and
  "150 Combat Sound Effects") cut into ~40 short clips by tower-defense-frontend/tools/sfx/cut.py (public/sfx, ~0.6 MB).
  src/audio/recipes.ts layers them per sound with random pitch and filters: e.g. the cannon is a shotgun at 0.6x
  speed over a low boom, the rocket a slowed whoosh over a blowtorch, the scream the classic movie scream.
  Lasers hum and flamethrowers roar with looping clips. (Replaces the C-major synth.)
  Monsters die with a last gasp (a dying groan or an exhale, no thud under it (owner 9826b80d), not a squelch); the laser loop is
  a flying-saucer warble with a thin, high energy-beam shimmer (the transformer hum sounded like hair clippers, a
  drone + noisy beam like a vacuum cleaner). A wave starts with
  one war drum hit (a recorded bass tom; the bugle call was too busy, the gong is banned, owner 2026-12-19).
- **Upgrades look upgraded:** towers grow 6% per level (max +60%) and every level adds a piece: 2 glow ring,
  3 studded base, 4 pillars with glowing caps, 5 gold crown + energy ring, 6 orbiting crystals, 7 iron base + glowing
  seams, 8 tall pillars, 9 halo + light beam (render/tiers.ts).
- **Doubling (owner):** level 5 doubles a tower and level 10 doubles it again (`upgrade.doubleAt`). Guns, cannons,
  rockets, ice, slime, tesla and oil get two/four weapons (fire 2×/4× as often); flamethrower and plague put out 2×/4×
  the stream (two/four flame jets); marker marks 2×/4× as many; beacon's boost doubles. The laser pierces instead:
  through 1 enemy at level 5, through every enemy out to its range at level 10.
- **Independent weapons (owner):** a tower's 2 (level 5) or 4 (level 10) weapons each pick their own target and fire on
  their own clock: 1st = closest to the castle, 2nd = closest to the tower, 3rd = strongest, 4th = weakest. Applies to
  guns, cannons, rockets, ice, slime, plague, tesla, oil (2/4 slicks per cycle) and flamethrower jets.
- **Tesla buff:** damage 80, every 0.9 s, 5 jumps, 10% falloff (was ~¼ of a cannon's damage per gold; now about even).
- **Monsters walk** on legs that swing from the hips (trot for four-legged ones) instead of waddling.
- **Ice shatter:** no level cap on ice any more (splash/chill still peak at `growthLevel` 7). From level 10 a monster it
  froze explodes when it dies, hurting everything within 18 for 25% of its max health, +5% per level above 10.
- **Machine gun sound** is a bang (crack + thump + tail), not a tick.
- **Quit** button (player only, one confirm click) ends the game at once: "<name> gave up at wave N", summary shown.
- **Start now** button on the wave countdown (player only) skips the rest of it.
- **Info panels:** a tower boosted by a Beacon shows the boost (+damage/+range, included in its stats). Watchers see the
  same tower panel as the player (upgrade cost, sell value; buttons disabled). A monster's panel lists what it's doing
  (speed now, how far along the road) and every effect on it (frozen, chilled, slimed, oily, burning, plague, marked,
  damage over time, dodging, armor).
- **Play again keeps watchers' names** (the game sends its watchers to the matchmaker with the rematch).
- **Clear bonus:** surviving a level pays `clearBonus` gold, set per level in game.json (generated as 100 × level).
- **Deaths:** monsters squash flat, darken and sink into the ground over 5 s.
- **Water** is one surface: the river widens smoothly into the lakes (one depth field, smooth union), one colour rule, irregular lake shores inside their rule circles.
- **Sound** (synthesized in the browser, mute button top right, remembered): one distinct sound per attack (gun tick,
  cannon thump, explosion, rocket whoosh, ice chime + frost burst, slime bloop, plague bubbles, oil glug, tesla zap,
  laser hum and flame roar as loops), a machinery sound when a tower is built (motor, ratchet clanks, clunk), a death splat, a loud silly scream when a monster reaches the castle, ticks
  for the last 3 s of the countdown and a trumpet when the wave starts. Each sound has a rate and voice limit and
  everything runs through a compressor, so a busy wave stays readable.

## As built (2026-11-29)

- **Server:** `tower-defense-backend/tower/sim.py` (pure Python, 20 ticks/s), one asyncio loop per session in
  `tower/consumers.py`, snapshots to the player and watchers every 2 ticks (~10/s). The player sends only inputs
  (move direction, place, upgrade, sell, pause). The browser renders the server's state and predicts only the
  player's own character.
- **Config (no code needed to change numbers):** `tower/data/game.json` (rules, character, monsters, towers,
  upgrade curve, the 60 levels) and `tower/data/map.json`. Regenerate with `python -m tower.tools.make_levels`
  (levels from the formulas) and `python -m tower.tools.make_map` (path / river / trees; edit its control points).
  A tower can override any level in `"levels": {"3": {"damage": …, "cost": …}}`; `"upgrade": {"maxLevel": N}` caps it.
- **Map:** 320 × 320, serpentine road with twists along the old route, a river crossed by 4 wooden bridges, 3
  lakes, groves, rocks, the monster gate in the north and the castle in the south. Path length 1596 at monster
  speed 35.5 = **45 s** to the castle (tested).
- **Interpretations:** level 60 *is* the endless wave (it starts with level 60's numbers); a monster that reaches
  the castle in the endless wave is not replaced; selling refunds 50% of build + upgrades and works from anywhere,
  like upgrading; "+30% damage per level" is linear in the level (level L = 1 + 0.3 × (L − 1)).
- **Walk to build (owner report 2026-11-29: "cannot build the 100 gold tower"):** the touching rule made the build
  menu refuse any spot more than ~7 units from the character, which from the full-map view looked like a broken button.
  Now picking a tower for a far, valid spot makes the character walk there in a straight line and build on arrival
  (the touching rule still holds at the moment of building). WASD cancels the walk; if the spot or gold is no longer
  good on arrival, the player gets "Couldn't build: …". Watchers see the walk and the planned tower.
- **Extras:** mouse-wheel zoom towards the cursor (arrows pan); `?q=low` for slow machines (the view also lowers its
  own quality when frames are slow); wave banners and the last 3 seconds counted down in the middle of the screen.
- **Tests:** `tower/tests/test_sim.py` (rules, map, every tower effect), `tower/tests/test_consumer_v2.py`
  (sockets: watchers read-only, disconnect pauses, game over, Play again), frontend `src/game/*.test.ts`.

## Difficulty v3: a strategy search instead of one bot (2026-11-29)

Owner: the old bot (one fixed build, ice bought before wave 5) didn't play like a person; wave 5 was only beatable
with that exact build. `python -m tower.tools.strategies [coarse|fine] [levels]` (tower-defense-backend) now plays
every way to spend the gold, level by level, starting only from builds that won the level before:
- between waves: nothing, or up to 3 towers/upgrades affordable right now (no selling); level 1 can only buy a gun
- support towers only where they help (oil needs a flamethrower to light it, beacon/marker need damage towers,
  slows go where damage towers reach)
- each level's strength = what about 7.5% of all builds tried survive without losing a life (owner: 5-10%)
- coarse pass (1 seed, rough steps) sets the curve; fine passes search +-35% around it (2 seeds) after changes
- report: docs/tower-defense-strategies.md (winning builds per level, last level each main tower can win)
- goal (owner): no damage tower impossible to win with; monster mix per level and new monster types are open to change

Deployed 2026-11-29: levels 1-11 from the coarse pass (wave 5 Runners 0.83x grunt health, was 3.28x); levels 12+
keep the old shape scaled x3.23 to meet level 11. Findings: from level 12 only flamethrower (+ oil) builds win and
their strength roughly doubles per level; cannon, rocket and tesla never win as the main tower; plague stops at 9.
Next: nerf fire + oil, buff cannon/rocket/tesla, fine pass on levels 1-20.

## Play analytics (2026-11-29)

Owner: record how real people play so we know what play we're balancing for (not to make every strategy win).

**What's recorded** (Postgres database `towerdefense`, tower/models.py `Play`, one row per game):
- a salted hash of the player (no names; the result text is stored without the name)
- the **tuning signature** (below), level reached, lives left, outcome: `playing` / `lost` / `conceded`
  (`playing` with no save for over an hour = the player walked away)
- the play log: each build / upgrade / sell / start_now (tower, where, level, between waves or mid-wave, gold left);
  each wave start (every tower's type, level, position and gold in it; gold; lives); each wave end (lives, leaks per
  monster type, **damage per tower type during that wave**)
- the game's full stats (damage, gold, kills, armor blocked, dodges per tower and monster type)

The row is saved after every cleared wave, when the player disconnects and at game over, so tab-closers and games
cut off by a deploy count too. Saving is best effort, off the game loop.

**Tuning signatures** (owner): signature = sha256 of the whole game.json + map.json (16 hex). Every tuning pass writes
`tower/data/tunings/<signature>.json` (pass, levels, git commit, curve, the exact config; maps stored by content in
`tunings/maps/`); hand edits run `python -m tower.tuning record "what changed"`. A test fails if the current
game.json/map.json has no record. Production also stores the exact config in table `tower_tuning` the first time a
game is saved with it. Reports never mix tunings.

**Reading it:** `kubectl -n towerdefense exec deploy/tower-defense-backend -- python manage.py play_report` (per tuning:
endings, openings, and per level: games, % survived, lives lost, main tower survived/played, damage share);
`export_plays [--config SIG] [--tunings]` for JSON lines.

Next: the strategy search reads the export to weight which bundles it tries toward what players actually buy.

## Placement (2026-11-29)

Owner: a good spot maximizes the time a monster spends in the weapon's range; overlap is good (a slowed monster gives
every tower on that road more time); placement shouldn't need simulations during the search.
`tower/tools/spot_ratings.py` rates every buildable spot (492) for every damage tower once per tower config: one tower
alone vs 20 unkillable grunts, at level 1 and 5, damage dealt. That catches what pure geometry missed (the laser heats
up only on one target and loses it where the road passes twice; splash on bunched corners; range growth; extra
weapons). Stored in `tower/data/spot_ratings.json` (signature = config without levels + map; a test fails when stale;
the strategy search recomputes it). `strategies.best_spot` = rating x slow gain (ice/slime slows incl. their linger
after leaving range) x (1 + 0.3 x share of road other damage towers cover); ice/slime/oil/marker go where they add
the most damage-tower time. Check against the owner's first recorded game: their level-7 build on their spots lost 8
lives; the old heuristic's spots lost 12; the rated spots pick the same stretch of road and lose 8 (level 8: 10 vs 11).
The levels deployed in tuning a63ac649ae93d8e8 were calibrated with the old placement.

## Game-over coach (2026-11-29)

Owner: analyze a match in under a second from learned expertise and show real feedback on the game-over screen
instead of pre-programmed tips. `tower/tools/expertise.py` learns offline per tuning (~3 min, run by the strategy
search; `python -m tower.tools.expertise`) and writes `tower/data/expertise.json`: each tower's damage potential at its
best spot per level and monster type, how much a level-1 Ice adds per tower, and per level how build strength maps to
lives lost (fit on ~1,300 simulated builds; held out: survived-or-not right ~96%, mean error ~1 life).
`tower/coach.py` needs no simulation: per losing wave it computes the build's strength (potential x spot rating x slow
gain), then what focusing the same gold, buying before the wave, and better spots would have changed, in lives, and
only claims a change that beats both the real and the predicted loss. At game over the server runs it on the game's
play log (14-80 ms on the owner's games) and the summary's "What would have changed this game" shows the top 3;
without expertise for the tuning it falls back to the old tips. A test fails when expertise.json is stale.

## Damage per second from the rules (2026-11-30)

Owner: answer mathematically, for every tower, level and monster, the expected damage per second; then estimate a
wave's damage from that, the number of monsters and the tower's placement. `tower/dps.py`:
- `dps()`: per hit x hits per second (reloads counted in game ticks, as the game does) x share that lands (dodges) x
  share through armor, laser heat, flame duty cycle, oil and burns, poison and corrosion (and what ticks on after the
  monster leaves). Matches the simulator within ~1-2% for one monster in range (tests/test_dps.py).
- `wave_damage()`: time engaged = union of every monster's time in range over all the road passes a spot covers;
  monsters in range at once; reach per attack in whole neighbours (grunts walk ~18 apart, so a 12-wide splash or a
  15-range Tesla jump usually reaches nobody else). Against 20-monster streams at each tower's best spot: median error
  15%; damage towers mostly within 20%; poison (Plague, Slime) and Ice's own tiny damage still rough.
- `slow_use()`: for Ice/Slime/Oil, the road it slows (range plus the linger after), the share of it some damage tower
  reaches, the wasted seconds and the extra damage it buys per monster (each tower's dps x its extra seconds). The
  game-over coach says when under 60% of a slow is used. The owner's games: 74-91% used.

### Poison and the coach on the formulas (2026-11-30)

- Poison (Plague, Slime) is worked out shot by shot: the tower shoots the monster furthest along in range every
  reload; a hit restarts that monster's poison clock (no stacking); poison stops when the monster dies or reaches the
  castle. Ice and Slime slow what they hit, so it stays in their range longer. Wave estimate vs measured streams:
  median error 10%; Plague mostly within 20%.
- The coach's strength now comes from `tower/dps.py` at each tower's real spot against the real wave (count,
  health, armor, spawn interval), slowed where Ice/Slime/Oil reach, oil on fire included. The measured potentials and
  ice_gain are gone; expertise.json only holds the strength -> lives lost curve. Held-out: mean error 1.49 lives (was
  1.65), survived-or-not right 89.5% (was 92.6%).
- "Wrong tool" advice gives the rules' numbers ("your Cannon does 231 damage a second to a Brute vs 1,537 to a Grunt
  (armor 5,368 per hit lets 15% of a 2,190 hit through)") and is only given when the alternative is >1.15x stronger.

## Level tuning from expertise (2026-11-30)

Owner's rules: tune every level from expertise, simulate only to verify a tuned level; each level must be winnable
from what survived the previous one (towers + gold since); towers sit on perfect spots; no tower is required, none
guarantees a win, every tower can win if developed; about 90% of play styles don't win. And: retuning must take
seconds per level, not half an hour.

`python -m tower.tools.tune_levels [last=59] [workers] [report.json]` (all 59 levels in about 4 minutes, of which
tuning is at most 10 s per level; the rest is the verification sims):
- **Styles:** 420 = each damage tower alone, 70/30 and 50/50 pairs, thirds, each with no slow or Ice/Slime/Oil (15%
  of the gold). Every tower is the main tower (≥ half the gold) of 52 styles. Each style carries its towers, lives
  and gold from level to level and spends by its shares (upgrades beat new towers; no level cap: an old cap at 15
  froze cheap towers and made the Machine Gun look weak late).
- **Profiles, not search:** per alive style and level the formulas (dps.py) give its damage to each monster group
  once (Brutes: a table over health, since armor is a share of health). Then every style has one health multiplier
  it can just clear; the target share is a quantile of those numbers, "every tower keeps a winning main style" is a
  max per tower. A level eases for a struggling tower only up to 1.5x its target share (one weak tower must not
  hold the game back). Runner/Brute ratios balance the towers but are kept steady between levels.
- **Learned damage factors** (`tower/tools/damage_factors.py`, `tower/data/damage_factors.json`, 14 s): sim damage /
  formula damage per tower × slow × monster × level, from unkillable streams. The formulas miss interactions
  (shells and rockets do double damage to frozen monsters; Rocket+Ice 2.5-3.7x, Tesla+Slime 0.3x on grunts).
  With them the per-level correction stays near 1 (0.6 from level 27).
- **Floors:** every normal level has ≥ 1.05x the previous normal level's total health, and a level leaves room for
  that (level 1, where every style is the same Machine Gun, is a cliff otherwise). The endless wave (60) starts from
  level 59 grown like the curve.
- **Verify:** 16 surviving builds per level simulated (waves cut to 240 monsters); agreement ≥ 75% on every level.

Result (tuning 6496d98225c396bb): 10% of styles beat level 59. Winning main styles per tower (of 52): Machine Gun 1,
Laser 1, Flamethrower 7, Cannon 4, Rocket 6, Plague 18, Tesla 4. Winners without a given tower: 10 (Plague) to 38.
Changes: **Plague dps 250 -> 150** (it cleared 2-4x the median tower's health at every stage and was in all but
1 of 42 winners). The Machine Gun needed no buff once the level cap was gone (damage stays 4).
Known gaps: Machine Gun and Laser have one winning main style each (thin); levels 11-26 are 2-3% easier than the
target (headroom rule). Bug found on the way: the tuner capped Brute damage at their health before corrections, so
weak Brutes looked unkillable.

## Spawn offsets (owner, 2026-11-30)

Every monster in a wave has an **offset**: seconds after the wave starts until it spawns (`Game.wave_queue` returns
`[offset, wait, monster, mods]`, earliest first; `wait` is the gap after the monster before it, which the sim counts
down tick by tick). Purpose: waves where monsters shouldn't come together, e.g. a wave of only big bosses spread out
(level 10 is a candidate).

- **Default (all levels today):** groups without offsets keep the old schedule: the first group is the main body, the
  others are spread evenly through it, one monster every `spawnInterval` seconds. **No timing changed:** every monster
  of every level spawns on the same tick as before (checked at 0.05, 0.033 and 0.1 s ticks; the spot ratings, which
  simulate waves, came out identical).
- **Own offsets:** a group in game.json may set `"offsets": [s, ...]`, one value ≥ 0 per monster. It is then left out
  of the default schedule; the other groups keep their pace. Explicit offsets land within one tick (0.05 s) of the
  value (float rounding of the countdown).
- The dps formulas, the level tuner and the coach still model a wave as an even stream at `spawnInterval`: when a level
  gets its own offsets, those models need to learn the spread before that level is retuned.

## Math-only tuning (owner, 2026-11-30)

Owner: tuning and coaching come from math; simulate only tower interactions, from fewer than 10 matches; never more
than 1 minute of simulation without asking. A retune pass must take minutes, not an hour.

- **Interaction factors** (tools/damage_factors.py): 8 matches (no slow / Ice / Slime / Oil x tower levels 4 and 20).
  All 7 damage towers on the road at once, each with its slow; unkillable Grunts, then Runners, then Swarmlings (spawn
  offsets keep the types apart). factor = sim damage / formula damage per (tower, slow, monster, level). ~10 s.
  Solo towers come out within ~10% of the formulas; interactions are large (Rocket + Ice ~4.6x on Grunts,
  Flamethrower + Oil 2.5-5x, Tesla + Slime ~0.55x).
- **Spot ratings** (tools/spot_ratings.py): the dps formula per spot (no simulation), ~30 s when towers/map/rules change.
  The formula's best spots reach 87-100% of the old simulated best.
- **Coach**: lives lost by arithmetic (coach.lives_lost, as tune_levels.settle) with the interaction factors; nothing
  is learned per level (tools/expertise.py and expertise.json removed).
- **Tuner**: no verification simulations. Level 1 is capped so a level-1 Machine Gun on a typical spot (top quarter)
  clears it with 1.5x health to spare (a lone Machine Gun leaked on the old level 1). Ratio search stays within two
  steps of the last level's ratios; breaking points per style are solved per monster group (closed form for Grunts and
  Runners, one search for Brutes); the poison model finds monsters in range by arithmetic. A pass: ~1 min
  (`python -m tower.tools.tune_levels 59` then `python -m tower.tools.make_levels`).
- **Spacing** (curve.json "spacing": {level: {monster: seconds}}): level 30's Brutes come 5 s apart; the formulas use
  each group's own spacing (dps.group_interval).
- Result: 10% of styles win; winning mains MG 1, Laser 2, Flamethrower 15, Cannon 2, Rocket 8, Plague 6, Tesla 2 of 52.
  Oil is in 31 of 42 winners: Oil + fire looks too strong in the game itself (owner to decide).

## Boss gold, lit oil, fast forward, debug start (2026-11-30)

- **Boss levels pay the same gold as before**, but a boss is worth what that monster is worth in a normal wave of the
  same level (Brute = 12 Grunts, Runner = 2, Swarmling = 0.5). Grunts at the normal pace (0.5 s) make up the rest of
  the level's kill gold; the bosses keep their own pace via spawn offsets. Level 10: 1 Brute (600) + 8 Grunts (50).
- **Lit oil** (owner: "OP"): a burning slick lights whoever walks through it with the flamethrower's *normal* burn;
  the oil-boosted burn is only for monsters the flame hits. Oil's burn growth per level: multiplier +0.25 (was 0.5),
  seconds +0.5 (was 1.5). Measured Flamethrower+Oil factor at level 4 fell from 2.5x to 1.7x the formula; Oil is in
  20 of 42 winning styles (was 31).
- **Fast forward** 1x/2x/4x: the loop runs 2 or 4 ordinary 50 ms steps per tick; a test plays 150 s at 1x and 4x
  and gets the identical game.
- **Debug start**: starting wave + gold before the first wave; such games are never saved for analytics.

### Debug start as launcher options, oil rig per level, burning monsters, sassy coach (2026-11-30)

- **Debug start** is no longer a menu in the game (owner: "should be in the parameters for starting the game").
  Tower Defense registers a settings schema: `start_wave` (1..endlessLevel, default 1) and `start_gold` (default
  the normal starting gold). The launcher's create form shows them. Anything other than the defaults is a debug start
  (`Game.debug_start`; not saved for analytics). Play again keeps the same settings.
- **Coach after a debug start:** the normal lessons make no sense, so it gives one sassy line instead, rotating
  per session (`coach.CHEAT_LINES`; the "extra gold" lines only when gold was added).
- **Oil rig** gains a piece every level: storage tank (2), separator (3), flare stack (4), refinery (5),
  gas sphere (6), cooling tower (7), pipe bridge (8), second flare (9), more columns (10).
- **Burning monsters** carry 3 small, slightly see-through flame tongues (the slick fire shader), plus thin smoke.
- Tower panel: "Weapons" shows only the count (the aiming text overflowed the cell); long values wrap inside the cell.

### Open-source trees and castle, tower looks (2026-12-01)

- Trees and castle use Kenney's **Nature Kit** and **Castle Kit** (CC0; `tower-defense-frontend/public/models`,
  credits in its LICENSE.md). `src/render/art.ts` loads them after the world is up; the hand-built shapes stay until
  then or if loading fails. Trees are instanced and tinted to the map's greens; the castle keeps the old footprint,
  damage stages, fire spots and gate direction.
- Tower looks: each type has its own upgrade theme (src/render/themes.ts); cannon keeps the stone fort, beacon the
  glowing temple. Machine gun single/twin/quad mount with one shared target (`sharedTarget`, levels retuned by math);
  laser = particle accelerator; Tesla keeps one ball; rocket = one aiming launcher box, rockets veer in flight
  (visual only); slime = a giant snail (+ baby snails); plague = a rotten barn whose shots are rats; marker = a radar
  tower that pings on every mark (`mark` event); oil turns into a refinery gradually.

## HUD bars: the map stays clear (owner, 2026-12-13)

Owner: "nothing will obscure the play area unless it can't fit on the hud". The floating glass pills are gone. A fixed
stone/iron **top bar** (52 px) holds the lives, gold and wave counters, the wave box (the next wave's countdown, its size
and its boss title, plus Start), one **message line** and the controls (clock, spectators, speed, sound, Quit/Leave,
Pause). The message line shows a toast first, then the 3-2-1 before a wave, then the wave banner ("Wave 4: Ogres · ...";
boss in rust, "cleared" in brass). A fixed **bottom bar** (36 px) holds the help legend, the place hint (it used to
follow the cursor over the map), the watch badge and the spectator names. The 3D view fills exactly the space between
the bars, and the camera frames the play area symmetrically in it (`FIT_X`/`FIT_Y`). The forest fills the rest, so
there is no blank band. Still over the map: the pause and game-over screens, the build menu and the
selection panel (actions that can't fit in a bar). Tech: every bar part is `React.memo` with primitive props, the wave
box changes once a second, and toasts use one timer each (`src/ui/bars.tsx`, tests in `bars.test.tsx`).

## Rejoin after a reload or a closed tab (owner, 2026-12-15)

Owner: "every game with a fixed roster should be re-joinable as the same person" (`docs/matchmaker-spec.md` §15,
requirements `docs/tech/rejoin.md`). Tower Defense always pauses when its player leaves; now the way back works:
- The page drops only `ticket` from its URL on hello (it used to drop `session_id` too, so a reload had nothing to
  rejoin with) and keeps `session_id` and `?q=low`. A reload, or a refused ticket, hops once to the launcher's
  `/rejoin/<session_id>`, which hands out a fresh ticket for the same game (at most one hop per 30 s per tab;
  `src/game/rejoin.ts`). An ended game says "This game has ended." and never hops.
- Coming back unpauses the game, with the same wave, gold, lives, towers and position. The server sends the full
  snapshot right after hello (`consumers.full_snapshot`, without taking the pending one-shot events from the next
  broadcast), so the map is there at once instead of on the next tick; it is <= 16 KB and built in <= 2 ms.
- The connection-lost screen over the map is gone (it said "Resume it from the launcher"): a lost connection is the
  message line's first entry, "Connection lost." with an "Open the launcher" link. Rejoin itself lives in the launcher.
- Tests: `tower/tests/test_rejoin.py` (state restore, unpause, stranger refused, ended session never revived, two
  tabs, snapshot size/time), `src/game/rejoin.test.tsx`. nginx sends `Referrer-Policy: strict-origin-when-cross-origin`.
