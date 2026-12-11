# Technical requirements: Ice Shenanigans

## Plan 2026-12-11: easier L1, bank kill by depth, non-overlapping packs (mode=plan, 2026-12-11)

Plan: `docs/arcade/ice-shenanigans.md#plan-2026-12-11-owner-feedback-easier-level-1-purple-ice-stacked-monsters`.
Server sim: `escape.py`, TICK = 30 Hz, T = 32 u, R = 9, ENEMY_R = 11. Fastest body on ice:
210 x 1.65 (fast) x 1.8 (boost) = 624 u/s = **20.8 u per tick**.

Resources and security: no new pods, endpoints, messages or stored data. arcade-backend stays at its current
requests/limits (`infra/k8s/arcade/backend.yaml`: 250m / 128Mi, limit 384Mi). Death reasons sent to clients stay
plain words (no coordinates, tile codes or stack traces).

**I1 Bank depth is swept, not sampled.** A 1-tile bank has at most 16 u of depth, and a 20.8 u step can jump over
the part deeper than `bank_depth` (any `bank_depth` > 5.6 u lets a sampled check miss it). `_deaths` (or the move
step) must take the maximum depth along the tick's segment from the previous to the new centre, sub-stepped at
<= 8 u (<= 3 sub-steps per tick at 624 u/s). Depth = distance from the centre to the nearest non-`#` tile, looked
up in the 3x3 cells around it (no flood fill, no scan of the map).
**I2 Cost.** The depth check costs <= 0.05 ms per player per tick on the Mac (<= 0.2 ms on a Pi); a full 8-player
tick stays < 5 ms on a Pi (budget is 33 ms at 30 Hz). Add a timing assertion to `tests/test_escape_bank.py`
(8 players hugging a bank for 300 ticks, mean tick < 1.5 ms on the Mac).
**I3 Bank tests at the extremes.** `test_escape_bank.py` covers 624 u/s (fast + boost) at 0, 45 and 90 degrees into
a 1-tile bank between two lanes: dies every time, never comes out the far side alive. A convex-corner graze at
45 degrees with depth < `bank_depth` survives. Polar and Shroom presets: their existing death tests unchanged.
**I4 Packs stay formula-only.** The pack fix keeps `_enemy_pos` a closed-form function of `self.t` (no per-tick state,
no pairwise avoidance at runtime). Per tick cost per pack <= n calls of `_along`, as today.
**I5 Spacing test resolution.** The step 3 test samples each patrol cycle at <= 4 u of travel per sample
(not per second), checks all pairs within each level (levels have < 50 bodies: all-pairs is fine in a test), and
excludes only `guard` trolls (state-driven) with a comment saying so. Runs in < 2 s for all levels of all escape games.
**I6 Client unchanged in cost.** If goblin drawing changes (group turn or loop), it reuses the existing per-goblin
objects; no new allocation per frame, no extra draw calls per goblin.
**I7 L1 map size bounded.** Wider lanes must not make L1 the heaviest map: L1's grid (w x h) and wall/bank tile count
<= the largest of L2-L6, so terrain triangles and draw calls stay within what already ships. Test in `test_icegen.py`.
**I8 Generation.** The shipped L1 takes one attempt (pinned `first`) and < 200 ms on the Mac (tech S6a); the seed
search runs offline, never at server start. All ICE levels together still build in < 1 s at import on the Mac.
