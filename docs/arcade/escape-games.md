# Escape engine (Ice Shenanigans, Polar Pickup, Sugar Rush Funhouse)

One engine, three presets (`arcade-backend/arcade/games/escape.py`, levels in `levels.py`, presets in
`ice.py`, `polar.py`, `sugar.py`; client `arcade-frontend/src/games/escape.ts`).

- Tile grid, 32 u tiles: `#` deadly, `.` ice, `m` mirror ice, `f` fast ice, `_` ground, `S` start, `C` checkpoint,
  `E` exit, `B` boots, `p` penguin, `o` candy, `*` golden candy.
- On ice you never stop (210 u/s, fast ice x1.65); input only turns you (5.5 rad/s). Mirror ice reverses the turn.
  On ground you walk (150 u/s) toward the click or with WASD.
- Deadly tiles kill after a grace time (0.1 s on ice maps, 0 in the funhouse). Enemies: patrols (back and forth),
  spinners (rotating arms of balls), chasers (follow the nearest player inside their zone).
- Level 1 of each game is a warm-up: wipes there are free. After a respawn you are frozen and safe for 1.5 s.
- All three are multiplayer. A teammate walking (or sliding) over your body revives you (owner, 2026-12-07). Shroom
  World revives you in place, where you fell; Ice Shenanigans brings you back at your team's milestone; Polar Pickup
  also revives everyone at a checkpoint.
- No grid (owner: "none of the games should be on a grid system"): positions are continuous, and the exit, checkpoints,
  milestones, teleporters and items react to your body (radius 9) touching them, from any side, not to the tile under
  your centre. Shroom World puffballs swell for a fuse, then blast their (always drawn) ring.
- Team continues (easy 5 / normal 3 / hard 2, +1 every 2 levels): everyone down = −1 continue, all respawn at the
  last checkpoint. Out of continues = game over. Any living player on the exit clears the level for the team.
- Difficulty also scales enemy speed (0.7 / 1.0 / 1.25). Starting level is a launcher setting.
- Server runs at 30 Hz with authoritative physics; levels are validated by tests (one start, one exit, everything
  reachable).

## Shroom World levels (owner, 2026-12-08)

"in shroom world, the checkpoints are safe areas with bricks that no monsters can attack you on, just like area of ice
escape. also, the monsters need to have a much bigger path for level 1. they must walk clear off the path and give the
player a long window to walk by. on later levels, it will be shorter in places. also, just like ice escape.. this isn't
a 1-screen map. its a 20-screen size map that must scroll. same guidance as before. 3 minute minimum per level, 7
minute maximum"

- Levels are generated (arcade-backend shroomgen.py, on icegen's self-avoiding walk): a 3-tile walking path over
  20-30 screens, retried until the estimated time is 3½-6 minutes (inside the owner's 3-7).
- Checkpoints are 3x3 brick pads (C), at least two a level, about every 50 s of walking: nothing can hurt you on them.
- Mutants cross the path and walk far out into the void on both sides (level 1: about 6 tiles past each edge on
  average, slowly); later levels shorten the walk and speed them up. Archer volleys (slow fuses on level 1), troll
  flails from level 2, necromancers from level 3, a fire dragon from level 4. One magic shroom, inside a hazard.
- Owner, 2026-12-08: "the shroom world map is too regular ... the path needs to narrow sometimes. it needs to be narrow
  far more often. and more obstacles". The path is now mostly 1 tile wide (60%), sometimes 2 or 3; it wanders inside
  its lane, jogging sideways between cells, and wide runs fray; most straights carry a hazard and long ones two (about
  30-50 hazards a level, up from ~18). Checkpoint pads, the start and the exit stay 3 x 3.
