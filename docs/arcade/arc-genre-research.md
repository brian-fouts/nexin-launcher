# Research: a top-down ship capture-the-flag game in the style of ARC (1995)

Owner, 2026-12-12: "a new version of a 1990s game called ARC (Attack Retrieve Capture)". The owner will send design
insights and art-style screenshots in a new chat. This doc collects the research and the build approach, so that chat
can start straight from `/pipeline`.

**Originality rule.** Like Flintlock Flags (which follows the Warcraft III Elimination Tournament genre), this is an
original game in ARC's genre with similar mechanics. Its name, ships, maps, art, sounds and UI are our own. We do not
copy ARC's name, sprites, maps or look. Screenshots from ARC can set the mood (palette, camera, readability), but the
art brief describes our own style. The working name in this doc is **Skimmer Skirmish**. The owner may rename it.

## What ARC was (sources at the bottom)

Confirmed:
- A free 2D top-down multiplayer game by John Vechey and Brian Fiete, released in 1995 by Hoopy Entertainment.
  Its multiplayer ran until Sierra ended support in 2007. Community rebuilds came later ("Spark", then "Armor Critical",
  up to 64 players).
- **Teams:** 2 to 4 teams (green, red, blue, yellow). Each player flies a small ship in their team colour.
- **Weapons:** a laser that every ship has, plus one special. The laser drains a power meter that refills at a steady
  rate. Four weapon types: laser, missiles, bouncy lasers and grenades.
- **Map:** walls and holes with no floor, which ships cannot cross. Also conveyor belts, teleporters and flagposts.
- **CTF:** a team scores by bringing enemy flags to its own flagpost. A team can hold several flags, and neutral white
  flags exist too. A carrier is slower, can't use teleporters and can't move against a conveyor. A dropped flag can be
  picked up by anyone after a few seconds. Touching your own dropped flag sends it home at once, and an untouched one
  also goes home after a while. Neutral flags never go home on their own.
- **Switches mode:** touching a switch claims it for your team. A team wins by holding every switch at the same time.
- **Deathmatch:** a free-for-all for kills. Armor Critical adds Domination and Assassin.
- People remember it as "simple to learn but offers years of depth".

Not documented anywhere I could read: the movement model, weapon numbers (bounces, homing, splash, damage), how health
works, and pickups. We tune these ourselves, so the defaults below are our own design.

## Owner's screenshots (2026-12-12)

The owner put 9 reference screenshots from ARC and its fan rebuild (OpenARC) in `artstyle/arc/` on the Mac. They are
not in git because they are copyrighted reference material. The file names say what each one shows. Below is what
we take from them: mechanics and general mood, redrawn in our own art.

**Mechanics they show**

| File | What it shows | Our rule |
|---|---|---|
| `missile-and-laser.jpg` | Lasers are short glowing bolts in the shooter's team colour. A missile is a white streak with a smoke trail | Laser = fast short bolt, team colour. Missile = slower, with a fading smoke trail |
| `bouncy.jpg` | A bouncing laser drawn as a thin line that reflects off a wall in a V | Ricochet beam: a near-instant line that reflects off walls (angle in = angle out), with up to 3 bounces |
| `grenade.jpg`, `grenade-and-missile.jpg` | A grenade flies with a ring trail, explodes in a fireball, and sends out a **ring of shrapnel pellets** (also visible in `map-layout.png`) | Grenade: thrown to a point, explodes there, then fires 16-20 pellets outwards in a circle. The pellets hurt anyone they hit, around corners too |
| `flag.jpg` | Flagposts are square pads with a ringed target in the team colour. Some walls carry red team trim. Cross-shaped arrow marks on the floor are spawn points | Flagpost pad per team and a spawn pad per team. Team-coloured walls guard each base |
| `holding-area.jpg` | "Holding Time Left: 7". Dead players wait in a small **holding pen** with a grid floor, floating over space, then get released | Respawn = sit in your team's pen for the timer (you can steer but not shoot), then the gate opens. The pen is part of the map near your base |
| `1-way-wall.jpg` | A corridor marked with chevrons that you can pass in one direction only | **One-way gates**: a wall tile that ships and shots pass in the arrow direction only |
| `moving-floor.png` | Striped track tiles that push ships along. Also fan tiles and rows of small round pickups | **Conveyors** push you along the arrows: much faster with the belt, about standing still against it (see Movement). Fans and pickups wait for v2 |
| `map-layout.png` | Arena layout: a big central room, square pits with brick rims, thin pipe walls you can hide behind, a barrier made of light segments, and a mid-map flag room | Maps mix pits (shots fly over them, ships can't cross), thin cover walls, and a contested middle. A **light barrier** is a door that switches open and closed |

**HUD (common to every screenshot)**
- The minimap is top right, showing team dots and flags.
- Health (red) and energy (blue) bars sit stacked next to it.
- A column of 3 special-weapon slots (missile, grenade, ricochet), each with an ammo or ready light.
- Team scores sit in a column of 4 coloured counters (green, red, blue, yellow), with the match clock.
- The kill feed and chat run top left ("X destroyed Y", "X grabs the red team's flag").
- Every ship has a name tag with its score in brackets, and a crosshair marks the mouse.
- Our version: the HUD has a fixed size and sits over a game view that fills the screen. No side panel takes space away from the map.

**Art direction for our version (the brief for the art-director, in our own style)**
- Space-station floor: dark grey metal plate with a subtle texture, plus grid-tile sections.
- Pits open onto deep space: a purple and blue starfield void with a soft swirl. This sells "falling off the station".
- Walls are thin pipe rails with rivet joints at the ends. Base walls get team-colour trim.
- Ships are small round hover discs, about 28 px, with a glowing core in the team colour (green, red, blue, yellow).
  **Owner 2026-12-12:** the hull is symmetric on both axes. Draw one quadrant and mirror it 3 times to make the circle.
  There is no front or facing notch. The **core leans toward the direction of motion** (shifted a few px off centre,
  easing back to the centre when the ship stops); that lean is the only cue for which way the ship is moving. We draw
  our own hull, so no life-ring or spiked-star copies.
- Effects: glowing additive laser bolts, smoke-puff missile trails, an orange fireball with a pellet ring for grenades,
  and a white shockwave ring on ship death.
- It all draws well on the 2D canvas: tiles, sprites drawn by code, and additive glow. No three.js needed.

## Proposed v1 design (defaults, to be replaced by the owner's insights)

- **View:** top-down 2D on the arcade canvas, with a camera that follows your ship. The view fills the screen and the
  HUD never resizes. Fog of war: you see what is near you and in line of sight. Teammates and flag carriers are always
  visible.
- **Movement (owner 2026-12-12):** WASD moves the ship in 8 directions: the 4 cardinals and the 4 diagonals at 45°.
  It moves at a fixed speed, a few pixels per tick. There is no momentum or drift: it starts and stops instantly.
  Diagonals are normalised, so they're no faster. The mouse aims (crosshair). WASD is used only for movement.
- **Conveyors (owner 2026-12-12):** a conveyor adds its own push equal to ship speed (push = 1.0 × ship speed):
  - with the belt: about double speed;
  - against the belt: you basically stand still;
  - across the belt: a diagonal drift;
  - an idle ship gets carried along.

  Because a flag carrier is slower, a carrier moving against a belt gets pushed back.
- **Primary weapon:** a laser with infinite ammo. Each shot uses energy, which refills at a steady rate.
- **Special weapon** (chosen at respawn or base, keys 1-4; one at a time):
  - Ricochet beam: bounces off walls up to 3 times, for bank shots around corners.
  - Seeker missile: slow and lightly homing, with big damage.
  - Grenade: rolls and bounces, explodes on a fuse, and does splash damage.
  - A fourth special to be decided with the game-designer (for example a mine or a short dash).
- **Health:** 100 HP. After death you wait in the team holding pen (5 s), then the gate opens. Short spawn shield. There is no shop at first. If upgrades come
  later, they go in a shop popover.
- **Map pieces:** walls, holes (shots fly over them, ships can't), conveyors, one-way gates, light barriers that
  switches open and close, teleporter pairs, flagposts, spawn pads, holding pens, neutral flag stands and switches.
- **Modes in v1:** 2-team CTF (with an optional neutral flag) and Switches. Then 3-4 teams, then Deathmatch.
- **Players:** up to 12 plus bots in v1 (the lobby uses the Flintlock seat model). Bots see only what a player would see.
- **Match end:** a time limit with the most captures winning, an early end at 3 captures ahead, and sudden death on a
  tie (the Flintlock pacing, which works).

## How to build it

It fits the arcade stack, and Flintlock Flags already solved most of the hard parts:
- **Backend:** a new `arcade-backend/arcade/games/skimmer.py` (plain game class: `add_player`, `command`, `step`,
  `view`), plus maps in `skimmer_maps.py` and a catalog entry with its own matchmaker app credentials. It runs at 30 Hz
  with views at 15 Hz. It reuses the room and lobby, fog and bot perception, and the CTF flag rules from `flintlock.py`.
  New code: 8-direction movement, ricochet raycasts against tile walls, conveyors, teleporters and switches.
- **Frontend:** `arcade-frontend/src/games/skimmer*.ts`, drawn on the 2D canvas, with the game logic kept separate from
  the drawing so it can be tested. Client-side smoothing between 15 Hz snapshots.
- **Process:** `/pipeline` with this doc and the owner's notes and screenshots. The planner writes the plan; the cto,
  art-director and game-designer review it; the game-builder builds; the verifier checks it; the deployer ships it;
  the verifier checks it again live. Per the arcade rule, a playable version goes live from the launcher before any
  blocking questions.
- **Tests:** movement (8 directions, diagonal normalised, conveyor with/against/across, collisions with walls and holes), ricochet bounce angles, flag rules (carrier slow, no
  teleport, conveyor push), switch win, bot fair-perception, plus frontend logic tests.

## Sources

- https://en.wikipedia.org/wiki/Attack_Retrieve_Capture
- https://gamesdb.launchbox-app.com/games/details/130960-armor-critical
