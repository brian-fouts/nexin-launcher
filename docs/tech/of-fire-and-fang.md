# Technical plan: Of Fire and Fang (DRAFT)

Design: [docs/arcade/of-fire-and-fang.md](../arcade/of-fire-and-fang.md). Status 2026-12-16: skeleton. Numbers and steps get
firmed up once the design's open questions 1-4 and 8 are answered; the cto reviews the plan before any build.

## Where it lives (follows the arcade architecture, docs/arcade/README.md)

- **Backend:** `arcade-backend/arcade/games/fang.py` (+ `fang_maps.py` if maps are data), a plain Python
  `Game` class (`add_player`, `command`, `step`, `view`), never awaits. One entry in `arcade/catalog.py`
  (slug `of-fire-and-fang`, players, settings schema). Server-authoritative: browsers send inputs only.
- **Frontend:** `arcade-frontend/src/games/fang.ts` + DOM-free `fangLogic.ts` (tested with vitest). Shared
  `hud.ts` / `commandBar.ts`. **three.js 3D** (owner Q10), reusing Flintlock Flags' scene, height and line-of-sight
  code where it fits (`flintlock*.ts`, heights in `flintlock.py`).
- **Infra:** none new. Same arcade-backend/arcade-frontend pods, host `arcade.loki-console.com/<slug>`. Launcher
  listing + credentials through `nexin.py` / `ensure_game_app` in `infra/k8s/apply.sh`.
- **Deploy:** `scripts/deploy.sh arcade-backend arcade-frontend`. Tests: `scripts/test-backend.sh arcade-backend`,
  `scripts/test-frontend.sh arcade-frontend`.

## Systems the design needs (whatever the answers)

| System | Notes |
|---|---|
| Day/night clock | Server-owned phase + time-to-next-phase in every view; HUD top bar shows it (not over the play area). Lighting on the client follows it. |
| Fog of war + light | Per-player views. Vision radius depends on phase and light sources (torches, fires, buildings). No shared perception helper exists in arcade-backend yet: build one here (`arcade/games/perception.py`: `can_see(viewer, target)` + last-seen memory) so bots and views use the same rule, and later games can reuse it. |
| Per-player knowledge (owner Q8) | Human players do NOT share team vision. Each player's view = their hero's sight + manned watchtowers + reports that arrived (units reaching the hero/bell, bells heard, signal fires seen). Server keeps a per-player "known" map with timestamps; the view sends live entities in sight and last-known markers otherwise. Bots use the same knowledge store. |
| Asymmetric sides | Separate unit tables and command sets per side; per-side views (humans never receive hidden vampire positions). |
| Economy + building | Gather/deliver, build grid or free placement, walls with HP and gates that own units pass. Reuse Castle Squabble's slot index pattern (tech U2) if grid-based. |
| Unit conversion | Capture/possess moves a unit between sides (owner and team change, stats change). One code path, tested both ways. |
| Pathing around walls | Walls make pathfinding matter (attackers path to the weakest point / gates). Grid A* over a coarse nav grid, recomputed only when buildings change. |
| Bots, both sides | Day bots: gather/build by a simple plan. Night bots: vampire picks a target it can see or remembers; humans hold inside walls. Fair perception rule applies. |
| Win check | Each tick: a side with no live units loses (which units count is design question 7). |

## Scale (owner 2026-12-16)

Up to 6 v 6 = 12 players (catalog `players` (1, 12), seats per side like Castle Squabble). Size the tick and snapshot
budgets for 12 players + a full village (villagers count still to set) + 6 vampires + their enchanted creatures.

## Map data (owner Q11)

One fixed map in v1, as data (`fang_maps.py`: heightfield, terrain zones, resource nodes, nest spots, spawn
points, shade/occluder boxes), with a validator test (reachability, water within reach of the village, every nest spot
in shade, village-to-vampire-settlement walk = 10-30% of a day at walk speed, owner Q11). The speed setting scales
day/night and timers together with unit speeds so those shares hold. A future generator emits the same format and must pass the same validator.

## 3D in the simulation (owner Q10)

Server positions carry height: ground units on a heightfield, buildings/walls/towers as boxes with heights, fliers at
a flight height that ignores walls. Line of sight is 3D (towers see over walls; walls block ground units). Few
entities on screen by design, so the client budget is dominated by lighting (night, torches, shadows): cap dynamic
lights (nearest N torches cast light, the rest are baked glow) and test the frame time on the owner's Mac.

## Budgets (carried over from the arcade baseline, cto confirms)

- Server tick ≤ 10 ms median on a Pi 5 at the design's max units; CI test asserts the ceiling and prints the number.
- Snapshot ≤ 10 KB per player steady state; static things (buildings, walls) sent only when they change (Castle U5).
- Client frame budget as in Castle P2 (2D) or Flintlock (3D).
- Input through the existing InputLimiter; every `act` validates ownership, side, phase and cost on the server.

## First iteration (scope confirmed by owner 2026-12-16)

Goal: a playable 1 v bots to 6v6 match on the live launcher that already has the core tension: humans must go out by
day, vampires must feed by night, and evidence links the two. Everything else is layered on after playtests.

**In v1**
- Fixed map at the Q11 walk times: village clearing, forest, river, herds, quarry, one vampire settlement with nest
  spots (cave, crypt) in shade. 3D (three.js) terrain, trees, walls and towers with heights; shade zones.
- Day/night clock + Slow/Normal/Fast setting; night lighting with torches; HUD clock (top bar).
- Humans: hero per player (WASD, command bar: follow, gather, build, hold), shared workers and soldiers; resources
  food, water, wood, stone; upkeep (eat/drink); buildings: wall, gate, watchtower, torch/brazier, alarm bell,
  storehouse.
- Vampires: one vampire per player; night: move, attack, feed (human = heal + level, animal = heal), hide the kill,
  blood meter, levels 1-8, start at 3; sun damage formula + no sun pathing at level 1-2; nest. Day: enchant and
  control big creatures (bear, boar, wolf) with the blood + 3 s channel ritual.
- Evidence: unhidden human bodies and drained carcasses stay on the map; humans who see one learn the vampire's
  direction. Nest raids by day.
- Per-player knowledge: hero sight + manned watchtowers + alarm bell; last-known markers.
- Win: all vampires dead / all humans dead. Bots on both sides with fair perception.

Owner on possession in v1: "lets say that isn't essential for the first version".

**Later (after playtests)**: possession + sickness (natural and vampire), banish/execute, turning humans and
inhabiting hosts, tracking dogs + kennel + blood trails, small creatures (crow, owl, rat, bat), iron + mine, traps,
chapel, well, signal fires, quests, capture (parked), map generator.

## Build steps (v1)

**Art from the start (owner 2026-12-16):** "you have to make somewhat interesting graphics. they don't need to be
perfect, but if you use dev graphics i won't learn what it feels like to play". No grey boxes in any deployed step:
step 0 sets the look, and every step ships real (CC0) models, animation, lighting and sound for what it adds.

0. art-director: style guide `docs/art/of-fire-and-fang.md` (dark folk-horror, low-poly, moody night light, torch
   glow, readable silhouettes) + CC0 asset list (terrain, trees, village buildings, walls/towers, villagers, vampire,
   bear/boar/wolf, herds) and the day/night lighting look. Reuse the repo's three.js/procedural-animals setup.

1. game-builder + artist: skeleton on the SDK: catalog entry, fang.py + fang.ts, fixed map data + validator, 3D scene
   in the style-guide look (terrain, forest, river, village, settlement, day/night light), clock + speed, animated
   hero and vampire moving, win check, HUD clock. Deploy (a world that already feels like the game).
2. game-dev: human economy: workers/soldiers, gather + deliver, upkeep, build wall/gate/tower/torch/bell/storehouse.
3. game-dev: vampire core: feed, blood, levels, sun damage + shade pathing, nest, hide the kill, combat both ways.
4. game-dev: per-player knowledge (perception.py: sight, towers, bell, last-known) used by views and bots.
5. game-dev: daytime creatures: enchant ritual (blood + channel) and control of bear/boar/wolf; evidence + nest raids.
6. game-dev: bots for both sides.
   Steps 2-6 each pair game-dev with the artist for what the step adds (buildings, villagers, feeding, creatures),
   art-director reviews renders before deploy.
7. game-designer brief -> level-designer: tune map + numbers (math); art-director: polish pass from playtest notes.

Each step: cto requirements first, tests, "next"/"new" entries in updatesData.ts, deploy, verifier on the live site.
