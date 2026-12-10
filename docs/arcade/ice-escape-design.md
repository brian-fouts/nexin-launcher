# Ice Shenanigans ("ice escape"): redesign

Owner's requirements, 2026-12-07, collected in the order they were given. The engine is shared with Polar Pickup and
Sugar Rush Funhouse (docs/arcade/escape-games.md); everything below is switched on by Ice Shenanigans' preset
(`arcade-backend/arcade/games/ice.py`) unless it says otherwise.

## Requirements

1. **Ice skates** (done, deployed 3c04b8c78b50). Pick-up `K`. Once picked up you own them for the rest of the game:
   dying and new levels keep them. They let you steer on mirror and fast ice.
2. **Kinds of ice** (done): normal `.` (always steerable), fast `f` and reverse/mirror `m` (steerable with skates),
   black ice `u` (never steerable, even with skates).
3. **Ripples.** Any kind of ice can ripple. The ice itself is shaped in frozen rings round an epicenter, with an
   amplitude and an intensity (owner 2026-12-10: "make the shape of the ground different, not an animation on top").
   They make the ice harder to see but do not affect steering. They shape the ice only, never the ground or the snow.
   Players and monsters ride on top of the bumps and never clip through.
4. **Teleporters** take you to another part of the level, as part of the level's route. A teleporter is not a
   milestone.
5. **Milestones** are ground tiles paved with bricks. Reaching one brings all your allies to it and makes it your
   team's respawn point.
6. **Modes:**
   - **1 team**: the whole game is co-op.
   - **2-4 teams**: a race between teams, who don't help each other.
   - **Free for all**: teammates don't revive you; you start back at the beginning. No perma-death.
7. **Revives and elimination.** If a teammate walks or skates over you, you revive at your team's milestone. If a
   whole team is dead, that team is out. Free for all: no perma-death.
8. **Big maps.** The camera scrolls left, right, up and down. Two camera modes: **follow** (follows the player) and
   **free** (moved with the arrow keys, so steering is WASD or the mouse only). A map takes at least 3 and at most 5
   minutes to complete, with 30 to 100 twists and turns.
9. **Monsters:** trolls, goblins, centaurs (as well as the Arctic wolves, polar bears and snowballs).
11. **Walking paths:** some parts of the maze are just walking paths: tiled bricks, grass, or a snowy, festive path.
12. **Snowmen on the banks of the ice:** infrequent, about 5 per level.
10. **Speed boost.** Usable every 10 seconds, only on ice. It lasts 2 seconds, and you can't steer while boosted.

## Decisions taken without asking (owner may change them)

- **Boost:** the Space key (or the on-screen button) triggers it. While boosted you slide 1.8x faster in a straight
  line. The 10 s cooldown starts when the boost is triggered. Off the ice the key does nothing, and its cooldown is
  not spent.
- **Milestones** replace the old checkpoint `C` in Ice Shenanigans (tile `M`, drawn as brick paving). Reaching a
  milestone teleports every living teammate onto it. Dead teammates stay dead until someone touches their body; they
  then come back at the milestone.
- **Teleporters** come in pairs, listed in the level as `"teleports": [[[c, r], [c, r]], ...]`, from the first tile
  to the second (one way). The tile letter is `T`. You arrive facing the direction you were moving.
- **The co-op team wipe** costs a continue, as before. With no continues left the team is out, so in co-op the game
  is over. In a team race a team with every member dead is out at once (continues are for co-op only).
- **Free for all:** a death sends you to the level's start after the usual 1.5 s freeze. Bodies don't block anyone.
- **Race win (owner, 2026-12-07):** a create-form setting, "Race won by":
  - **finish order** (default): all teams play each level at once. A team finishes when its first player reaches the
    exit, then watches. Once the first team finishes, the rest have 60 s. Places score points (1st of n teams gets n,
    2nd n-1, ...; a wiped or too-slow team 0). Most points after the last level wins. In free for all a death sends
    you back to the start, so you are never out.
  - **last standing**: a wiped team (free for all: a player who dies once) is out of the whole race; so is a team
    still on the ice 60 s after the first team finished. The last team left wins at once. If several survive the
    final level, the first of them to finish it wins.
- **Big maps are generated** from a seed by a level generator. The generator checks each map against the owner's
  limits: route length divided by the ice speed is 3 to 5 minutes, and the route has 30 to 100 turns. Tests enforce
  both limits. **Every maze is big (owner: "these are mazes that will take up 20 screens")**: at least 20 screens
  of map at play zoom (32 x 19.2 tiles a screen), including the first two gentle levels; the camera follows you across it.
- **Trolls, goblins and centaurs** need models from the art package: no primitive shapes (owner). Mixamo or
  Sketchfab downloads need the owner's tokens. Their behaviour ships first, drawn as the nearest existing art (the
  Menagerie's beasts) until the models arrive:
  - **Goblin**: small, quick patroller in packs.
  - **Troll**: slow, big (a wider hit), guards a spot and lunges at whoever comes close.
  - **Centaur**: charges in a straight line across the ice, then turns.

## Status

- Done: skates, kinds of ice, boost (8d90f6dd1081), milestones + revives + modes (co-op / 2-4 teams / free for all;
  launcher setting "Mode").
- Done: teleporters (`T`, violet portal), big generated maps (arcade-backend/arcade/games/icegen.py: levels 3-6, fixed
  seeds; three sections joined by teleporters, milestones every ~50 s of route, wolves on some straights, walking
  paths `b` bricks / `g` grass / `j` festive snow), scrolling camera (escapeCamera.ts; C toggles follow/free, arrows
  pan in free; WASD/mouse steer), maps sent once per level (room static_version), ~5 snowmen on the banks a level.
- Done: ripples (level `"ripples": [{x, z (tiles), amp (m), freq (rings per tile), reach (tiles)}]`, up to 4; generated maps get
  1-4 by difficulty). The ice mesh itself is bent into still rings (iceLand.ts setRipples, heights from
  iceRipples.ts; no animation); players and monsters ride the height under them (bigger on a crest). Steering is
  untouched. The Terrain page's Rippling ice piece has Amplitude and Intensity sliders that reshape it live.
- Done (behaviour): goblins (`pack`: n in single file along a side lane), trolls (`guard`: lunge within `reach` tiles,
  1.6x hit size, then lumber back; on walking paths), centaurs (`charge`: gallop a long straight, rest, turn). Drawn
  for now as a brown rat (x1.6), a grizzly (x1.35) and a black wolf (x1.2); real models wait for the owner's tokens.
- Milestones vs brick walking paths: a milestone has a carved stone post on its brick pad; a brick path has none.

## Order of work

Boost, then milestones with revives and modes, then teleporters, then the generator with the scrolling camera,
then ripples, then the new monsters (behaviour first, art when the tokens arrive).
