# Ice Shenanigans

Co-op sliding maze (genre: "Area of Ice Escape"). Preset of the [escape engine](escape-games.md); 6 original levels:
Bunny Slope, Zig and Zag, Roundabout, Yeti Gauntlet, Mirror Mirror, Final Freeze.

## What makes it fun

- **You can't stop.** Steering a slider that only turns is easy to learn and hard to master; threading a gap at
  speed feels great.
- **Heroic revives.** Slide over a fallen teammate to bring them back. One survivor weaving through yetis to revive
  the whole squad is the moment everyone remembers.
- **Mirror ice chaos.** Purple ice reverses steering; watching the whole team steer into the snow together is
  hilarious.
- **One more try.** Levels are short (30-90 s), continues are shared and checkpoints cut the pain, so failure is funny
  instead of punishing.

## Rules

Revive by touch (slide over the ✖). Snow kills after 0.1 s. Enemies: grumpy yetis (patrols), snowball spinners.

## Audit: almost all ice (plan step 11, game-designer 2026-12-10)

Owner, 2026-12-08: "polar pickup is about half land-based mazing and ice shenanigans is almost entirely ice with a few
breaks." Target: ground share along the BFS shortest path S -> E (teleports as edges; ground = `_ S E K M T b g j`)
<= 15%, with at least 2 walking breaks a level (so "a few breaks" stays true). Same measure as Polar Pickup.

Measured 2026-12-10 on the current ICE levels (icegen seeds in levels.py):

| Level | Path tiles | Ground share | Verdict |
|---|---|---|---|
| Bunny Slope | 823 | 27% | FAIL |
| Zig and Zag | 819 | 15% | PASS (at the limit) |
| Frostbite Run | 745 | 16% | FAIL |
| Glacier Maze | 711 | 30% | FAIL |
| Teleport Tundra | 773 | 21% | FAIL |
| The Long Freeze | 687 | 20% | FAIL |

Cause: `icegen._pick_surfaces` gives walking paths (`b g j`) weight 15 of ~76 (about 1 segment in 5), plus milestone,
teleporter and start pads. Fix (level-designer, icegen.py): cut walking weights (about 2 each), at most one walking
segment per section, each <= 4 cells; re-check the time/turns/screens limits still pass. Test in
`arcade-backend/arcade/tests/test_icegen.py`: every ICE level ground share <= 15% and >= 2 walking breaks.

Fixed 2026-12-11 (level-designer): walking weights 5 -> 2 each, at most one walking segment per section (<= 4 cells),
and `icegen.generate` only accepts a level with <= 15% ground, >= 2 breaks and some walking path. Now: Bunny Slope 5.8%
(6 breaks), Zig and Zag 6.5% (6), Frostbite Run 5.6% (6), Glacier Maze 8.2% (7), Teleport Tundra 6.1% (4), The Long
Freeze 6.8% (7). Bunny Slope and Zig and Zag no longer roll a troll.

Load time, 2026-12-11 (tech S6a, CTO review FAIL: Frostbite Run took 284 ms to generate, limit 200 ms): the ground
check rejects most attempts, so `levels.ICE_LEVELS` now records the attempt each seed is accepted on (`first`: 17, 6,
35, 3, 0, 12) and `generate(..., first=k)` starts there. Maps are byte-identical (hash pinned in test_icegen.py) and
each level takes one attempt (~10-25 ms). `tries` defaults to 25 (was 400). A new seed: search with a large `tries`,
then record its `first`.

Follow-up (not step 11, for the next Ice pass): the L2 hint introduces mirror ice, fast ice and portals at once, and
walking paths are first named in L5's hint although they appear from L1. One new thing per level applies here too.
