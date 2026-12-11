# Flintlock Flags

Two teams of Gunners with black-powder guns play capture the flag on arenas with real heights. It is the first arcade
game drawn in 3D: three.js renders into the game canvas, with the shared HUD on top.
The genre is the classic Warcraft III "Elimination Tournament" style of team CTF shooter. The research, design doc and
review page are in `~/Documents/elimination-tournament-research/` (design.md, Part 3 holds the v1 defaults). No WC3
assets are used: the names, arenas, guns, gadgets and art are original (plan 18).

Code:
- `arcade-backend/arcade/games/flintlock.py`: the rules, physics and bots.
- `flintlock_maps.py`: the two arenas.
- `arcade-frontend/src/games/flintlock*.ts`: the client, the three.js scene and the DOM-free logic.
- Tests: `arcade/tests/test_flintlock.py` (27) and `flintlockLogic.test.ts` (11).

## What makes it fun

- **Every shot is a real ball in the air.** Balls fly in 3D and hit the first thing in their way: a wall, a cliff
  edge, a mantlet, a powder keg, a barrel or a body. High ground matters because you shoot down over the edge while
  the cliff covers you. A mortar shell arcs over a mantlet, and rolling drops you off a ledge onto a flag runner.
- **The bounty economy makes the hot player a piñata.** A kill pays (the victim's streak + 1) x 5 coins. The kill
  feed shows the streak in brackets, so everyone sees who is worth chasing. Coins buy gadgets at your base.
- **Four guns with distinct jobs, swapped only at base and with a 5 s unpack.** The long musket is a one-ball sniper
  (50 damage). The blunderbuss shreds at close range and knocks people back. The volley gun cranks out 15 balls but
  slows you to a crawl. The mortar lobs shells over cover. Picking a gun is a commitment, not a menu reflex.
- **CTF pacing that doesn't stall.** You can score without your own flag at home. A dropped flag goes home on its own
  after 10 s. Being 3 captures ahead ends the match early (mercy), and a tie at the time limit goes to sudden death.
  Matches end with a story, not a 0:0.
- **Big blasts leave marks.** Kegs, bombs and barrels chain into each other and scorch the floor for the rest of the
  match, so the arena shows where the fights were.

## Rules (v1, the design doc's Part 3 defaults)

Friendly fire is off. Allies block your shots (the ball stops on them) but take no damage. Gadget and barrel blasts
hurt only enemies, except barrels, which hurt everyone.

The server runs at 30 Hz and sends views at 15 Hz. Each player gets their own view with fog: you see 760 units
around you. Others' line of sight stays blocked by walls and by height, though you can see 150 units up a cliff.
Teammates and flag carriers are always visible. Firing reveals you for 1 s.

| Thing | Value |
|---|---|
| Health | 100. Respawn after 8 s with a 4 s shield (design doc Part 3; the brief said 10/5) |
| Move | 250 u/s. Roll: 150 u in 0.3 s, 3 s cooldown, and the only way down a cliff |
| Coins | 50 at the start, +1 per 2.5 s, a kill pays (streak + 1) x 5 |
| Flags | Touch to take. A capture needs only the enemy flag in your circle. A dropped flag goes home after 10 s (or when touched by its team). A new flag appears 10 s after a capture |
| End | Time limit (5-25 min, default 10): most captures wins. 3 ahead ends it early. A tie goes to sudden death (next capture wins, a draw after 5 min) |
| Teams | Red and Green, balanced on join, up to 12 players. Bots fill (5-11, host's choice) |

Guns (constants in `flintlock.py`):

| Gun | Shot | Damage | Reload |
|---|---|---|---|
| Long musket (start) | one fast ball, 3400 range | 50 | 4.5 s |
| Blunderbuss | 8 pellets, 10° spread, 390 range, knockback | 9 each | 2.5 s |
| Volley gun | 15 balls, one every 0.2 s, you move at half speed while cranking | 15 each | 4 s |
| Mortar | a lobbed shell up to 900 away, blast radius 90 plus fragments out to 190 | 40 / 12 | 3 s |

Gadgets (bought at base with keys 6-0, used with 1-5):

| Gadget | Cost | Effect |
|---|---|---|
| Powder bomb | 15 | thrown up to 620, blast radius 120 |
| Tar bomb | 10 | thrown up to 620: stuck for 1 s, then slowed for 2.5 s, radius 160 |
| Powder keg | 30 | placed at your feet: goes off after 10 s or when shot, big blast (200) |
| Mantlet | 10 | a wooden cover (140 HP) for 60 s, at most 2 each. Lobbed shells pass over it |
| Healing tonic | 15 | heals 50 over 7 s |

Map pieces:
- Power-ups are placed on the centre line and come back 45 s after pickup:
  - Ward: +50 health
  - Fury: double damage for 30 s
  - Haste: x1.4 speed for 20 s
- Powder barrels hurt everyone, chain with kegs and come back after 60 s.

Arenas (40 x 24 tiles, mirrored; levels 0/1/2 joined by ramps; walls block everything):
- **Quarry**: a sunken quarry floor, sniper nests over each flag, and a mesa in the middle.
- **Old Fort**: a walled keep on each side with ramparts above it, doorways and corridors. Close fights and kegs.

Bots cycle through three roles:
- Runner, with the blunderbuss: goes for the flag and carries it home.
- Hunter, with the volley gun: chases the nearest seen enemy, and always the enemy flag carrier.
- Defender, with the musket: holds its own flag room and chases a carrier.

Bots path over a cached BFS field per goal, aim with a 34-unit error and buy gadgets. A 6-bot match on either arena
reaches captures within the first minute.

## Controls and screen

- WASD moves. The mouse aims at the ground under the cursor, and heights count: the ray stops on a raised tile.
- Hold the left button to fire. Space rolls. 1-5 use gadgets.
- At your base, the bottom bar adds the shop (6-0) and the armory (Z X C V). Every tile is clickable too.
- Top bar: coins, the score (Red : Green), the clock (or "sudden death"), your K/D and your streak.
- Scoreboard: K/D, captures and streak in brackets.
- Kill feed, top left: the killer, the gun and the victim, with the bounty paid as `[streak] +coins`. Flag events and
  the arena blurb show here too.
- Name plates show the streak and health, plus a blue bar for a ward.
- Players carrying a flag have it on their back, in the enemy team's colour.
- Explosions are fireballs that leave scorch marks (the newest 60 stay). Tar leaves a splat that fades.
- End-of-game board (the shared summary): Kills, Deaths, Captures, Returns, Best streak, Shots, Accuracy % and
  Favourite gun, per team.

## Look and placeholders

- The camera is high and steep, tilted slightly south, and follows you. Watchers see the whole arena.
- The floor is muted stone in three shades by level, with metal railings on cliff edges and white chevrons on ramps.
  Walls are drawn 110 tall instead of the server's 256, so the tilted camera can see past them.
- Each flag room has a glowing circle in its team's colour.
- **Gunners are placeholders** (a capsule body, a hood and cape in the team colour, and a box gun). The plan-18
  Gunner and its gun are already wired up. The scene loads `/art/characters/game/gunner.glb` and
  `/art/characters/guns/game/blunderbuss.glb`, with the clips idle/aim/run/attack/roll/die, the gun in the right hand,
  and the placeholders swapped out once loaded. But that art is only in the matchmaker-frontend art image, not the
  arcade-frontend one, so the arcade falls back to the placeholders today.
- Sounds come from the existing arcade set: a different boom per gun, groans, a gong for a taken flag, a cheer for a
  capture, and chips for a purchase.

## Local play-through (2026-12-11)

The harness:
- the worktree's arcade-backend in the arcade-backend image
- a stub matchmaker that accepts any ticket
- nginx serving a fresh vite build
- Playwright Chromium with SwiftShader at 1400x820

One human player (who mostly idled) played against 5 bots:
- **Quarry, 10 min**: the first flag was taken at 0:15 and it was 1:1 by 8:36. The kill feed showed bounties
  ("Biscuit (bot) Volley gun Noodle (bot) [2] +15"). Shop and armory keys worked at base.
- **Old Fort, 5 min**: the mercy rule ended it at 1:28 left, Green winning 6-3. The stats board was complete: the
  top runner had 6 captures, a volley gunner fired 163 shots at 28%, and the musket defender hit 50%.
- No console errors in either run. SwiftShader software rendering gave 2-28 FPS, so a GPU frame-rate check is still
  owed.
- One bug was found and fixed (2026-12-11): the level-0 floor was 4 units proud, burying base circles and scorch marks
  on the lowest floor.

Screenshots are in `~/Documents/elimination-tournament-research/screenshots/`.

## Next steps

1. **Gunner art in the arcade.** Add `characters/game/gunner.glb` and `characters/guns/game/blunderbuss.glb` (plus
   musket, volley gun and mortar models when they exist) to the arcade-frontend art image:
   `scripts/art-image.sh arcade-frontend <folder>`, a private ECR push. The scene picks them up with no code change.
   Per-gun models in the hand are not wired yet. The Gunner always holds the blunderbuss.
2. Frame budget on a real GPU (target 30 FPS at 12 players; the arena is 6 instanced meshes, so it should be cheap).
3. Play-test the numbers with people:
   - musket 50 damage (two hits kill)
   - volley gun slow
   - mortar flight time
   - bot aim error 34
4. Optional: a top-down minimap with flag positions. Spectator follow-cam on the flag carriers.
