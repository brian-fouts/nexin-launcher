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
- Team continues (easy 5 / normal 3 / hard 2, +1 every 2 levels): everyone down = −1 continue, all respawn at the
  last checkpoint. Out of continues = game over. Any living player on the exit clears the level for the team.
- Difficulty also scales enemy speed (0.7 / 1.0 / 1.25). Starting level is a launcher setting.
- Server runs at 30 Hz with authoritative physics; levels are validated by tests (one start, one exit, everything
  reachable).
