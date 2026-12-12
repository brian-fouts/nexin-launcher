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

## Proposed v1 design (defaults, to be replaced by the owner's insights)

- **View:** top-down 2D on the arcade canvas, with a camera that follows your ship. The view fills the screen and the
  HUD never resizes. Fog of war: you see what is near you and in line of sight. Teammates and flag carriers are always
  visible.
- **Movement:** WASD steers with a little inertia, so ships drift and skid (that drift is where the skill comes from).
  The mouse aims. WASD is used only for movement.
- **Primary weapon:** a laser with infinite ammo. Each shot uses energy, which refills at a steady rate.
- **Special weapon** (chosen at respawn or base, keys 1-4; one at a time):
  - Ricochet beam: bounces off walls up to 3 times, for bank shots around corners.
  - Seeker missile: slow and lightly homing, with big damage.
  - Grenade: rolls and bounces, explodes on a fuse, and does splash damage.
  - A fourth special to be decided with the game-designer (for example a mine or a short dash).
- **Health:** 100 HP, respawn at base after 5 s with a short shield. There is no shop at first. If upgrades come
  later, they go in a shop popover.
- **Map pieces:** walls, holes (shots fly over them, ships can't), conveyors, teleporter pairs, bounce walls, flagposts,
  neutral flag stands and switches.
- **Modes in v1:** 2-team CTF (with an optional neutral flag) and Switches. Then 3-4 teams, then Deathmatch.
- **Players:** up to 12 plus bots in v1 (the lobby uses the Flintlock seat model). Bots see only what a player would see.
- **Match end:** a time limit with the most captures winning, an early end at 3 captures ahead, and sudden death on a
  tie (the Flintlock pacing, which works).

## How to build it

It fits the arcade stack, and Flintlock Flags already solved most of the hard parts:
- **Backend:** a new `arcade-backend/arcade/games/skimmer.py` (plain game class: `add_player`, `command`, `step`,
  `view`), plus maps in `skimmer_maps.py` and a catalog entry with its own matchmaker app credentials. It runs at 30 Hz
  with views at 15 Hz. It reuses the room and lobby, fog and bot perception, and the CTF flag rules from `flintlock.py`.
  New code: ship inertia, ricochet raycasts against tile walls, conveyors, teleporters and switches.
- **Frontend:** `arcade-frontend/src/games/skimmer*.ts`, drawn on the 2D canvas, with the game logic kept separate from
  the drawing so it can be tested. Client-side smoothing between 15 Hz snapshots.
- **Process:** `/pipeline` with this doc and the owner's notes and screenshots. The planner writes the plan; the cto,
  art-director and game-designer review it; the game-builder builds; the verifier checks it; the deployer ships it;
  the verifier checks it again live. Per the arcade rule, a playable version goes live from the launcher before any
  blocking questions.
- **Tests:** physics (inertia, collisions with walls and holes), ricochet bounce angles, flag rules (carrier slow, no
  teleport, conveyor push), switch win, bot fair-perception, plus frontend logic tests.

## Sources

- https://en.wikipedia.org/wiki/Attack_Retrieve_Capture
- https://gamesdb.launchbox-app.com/games/details/130960-armor-critical
