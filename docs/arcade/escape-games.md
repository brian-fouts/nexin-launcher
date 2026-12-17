# Escape engine (Ice Shenanigans, Polar Pickup, Sugar Rush Funhouse)

One engine, three presets (`arcade-backend/arcade/games/escape.py`, levels in `levels.py`, presets in
`ice.py`, `polar.py`, `sugar.py`; client `arcade-frontend/src/games/escape.ts`).

- Tile grid, 32 u tiles: `#` deadly, `.` ice, `m` mirror ice, `f` fast ice, `_` ground, `S` start, `C` checkpoint,
  `E` exit, `B` boots, `r` rock (Polar land mazes: solid, bumps, never kills), `o` candy, `*` golden candy.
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
- Shroom World shrooms (feedback 2026-12-13, f32e2493 / dc3167f4 / 3fa457e3; replaced "the 5th shroom eaten is a bad
  trip", which ate on pickup and never wore off): walking over a shroom puts it in your 6-slot inventory (a full one
  leaves it lying there). Keys 1-6 (or a click on the tile) eat one: +10 points, and it stays active for 60 s of game
  time, swaying the world (sway strength from the active count). Three active at once kills ("bad trip: 3 shrooms
  active"). Tripping gives no perk: the fun is the reward. Death and a new level clear the active ones; the inventory
  is kept. No health or trip bars. Every text (the tiles, the "Tripping: 42s · 13s" timers in the status box, the
  "a 3rd shroom is a bad trip" warning and the L1 tips in the hint row, the death line in the message line) lives in
  the HUD, never over the play view. Server: escape.py `_eat` (only an int slot 0-5 holding a shroom, from a living
  player); your inventory and timers go only in your own snapshot entry (others see the active count).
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

## Shroom World brief: linear maps + race checkpoints (plan step 7, game-designer 2026-12-10)

Owner, 2026-12-08: "Maps should be linear and checkpoints should be a point towards progressing towards the end. they
shouldn't be a platform you go to if you want, they are like the checkpoint on a racing game - it goes all the way
across the road". Level-designer builds this in `arcade-backend/arcade/games/shroomgen.py` (+ hints in `levels.py`),
tests in `arcade-backend/arcade/tests/`. Tech check S6 (generation <= 200 ms, once per session, never in a tick).
Today (baseline, measured): 5-111 ms per level, 22-33 hazards, 278-343 s, 20.7-29 screens; pads are 3x3 squares
stamped on the path (they bulge out of a 1-wide road: a platform), and L1 already mixes mutants and archers.

### Words (all distances in tiles, 1 tile = 32 u; walking = 75 u/s = 2.34 tiles/s)

- **Road**: every walkable tile (not `#`). **Route**: the ordered centre line S -> E. **Leg**: the route between two
  consecutive gates (start, bands, exit). **Width** at a route tile: walkable tiles across the travel direction.
- **Reach** of a hazard: every tile it can kill on: patrol = its path swept by (R + ENEMY_R)/T = 0.63; spin = circle of
  radius + 0.63 round its centre; boom (archer, dragon) = circle radius + R/T (0.28); chase = its zone + 0.63.
- **Margin** of a hazard (normal difficulty, enemy_mult 1.0): the clear window per cycle on the road minus the time to
  walk through its reach. Patrol: half-cycle (path length / (70*speed/32) + 0.25) minus road-blocked time
  ((width + 1.25) / (70*speed/32)), minus crossing (1.25 / 2.34). Boom: every - blast - (2*radius + 0.56) / 2.34.
  Spin: 2*pi / (arms * 1.6 * speed) minus ball-pass time minus crossing. Chase: chase speed 60*speed u/s must be <
  75 u/s and the zone's length along the route / 2.34 <= 4 s on L4, 3 s on L5. One function in shroomgen
  (`margin(hazard, width)`), unit-tested on one hand-computed case per type.

### Linear route (no side pads)

1. One road, one way through: BFS from S to E over road tiles has length >= 0.95 x the route's length (no shortcut
   where two lanes touch: the 1-tile void bank between lanes survives every wander/jog/fray). Step 6: the same holds
   with every branch tile removed (the main route alone reaches E), and with branches in, BFS(S->E) is unchanged.
2. No pockets, no stubs (step 6, f87a6e1c): every road tile is either within 1 tile of the route's painted line
   (the road's cross-section) or a tile of a shroom branch (items B1-B10). Zero stubs: every road tile with exactly
   one road neighbour (4-neighbour) is S, E or a branch's end tile; jogs and frays leave no nub of any depth.
   Start and exit sit at the two ends of the road (not beside it).

### Checkpoint = a band across the road

3. A band is `C` tiles that fill the road's whole cross-section: removing them disconnects S from E, and no `_`
   tile lies beside a band tile across the travel direction. Band width = road width there (never wider: no bulge).
4. Depth 2-3 tiles along travel; on a straight (no jog or turn within the band or 1 tile either side); the road is
   2 or 3 wide through the band and 1 tile each side (room for a team of 4 to respawn on it).
5. Safe: no hazard's reach comes within 1 tile of any band tile (arrow/dragon blasts, flail balls, mutant rounds,
   necromancer zones). The server's `C` immunity stays as the second guarantee.
6. **N = 6**: no hazard reach on the route within 6 tiles after a band (2.6 s walking: READY 1.5 s plus a look at
   what comes next), and none within 2 tiles before it (the last step onto safety isn't a coin flip).
7. Spacing: a band every 40-70 s of estimated time (walk + hazard waits); 3-6 bands a level; the route crosses
   them in order (test walks the route and checks the order). Shrooms sit only at branch ends (B6), never on the
   route's cross-section, and no branch tile is within N tiles of a band.
8. **One way** (plan feedback-2026-12-13 step 10, b68f28d6, owner answer A, 2026-12-14). At level load each band gets
   a forward normal along the route and near/far edge lines (escape.py `Band`, sent to the client as static `bd`).
   A player has crossed band k once their centre passes its far edge (`crossed`, an int per player); after that the
   near edge (+ body radius) is a wall for them: it pushes, never kills. Players who haven't crossed it walk through
   both ways. Exact segment-against-line tests on each tick's move (no speed skips an edge), only the last crossed and
   the next band per player: O(1). A click or waypoint behind the crossed band is moved to its far side. Monsters
   ignore it (their safe-band rule stays). Crossing band k (not touching it) moves the team's checkpoint and revives
   every dead teammate (same team only) whose body is behind it (`crossed < k`), on band k, facing forward; touch
   revive stays, so nobody walks back and the longest bench is one leg. Respawns put you on the furthest band with
   `crossed` = that band. L1's hint row says "Checkpoint k/n: no way back" once; revives go to the message line.

### Shroom branches (plan step 6, game-designer 2026-12-14; f87a6e1c, 4839bf62, G2/G6/G7, SW12, SW13, SW16)

Shrooms are a deliberate detour, never in the way: skipping every branch must cost nothing but points, and taking
one must cost a few seconds and, on later levels, one fair, already-known hazard. Owner: tripping has no perk; the
+10 on eating and the trip itself are the reward. Words: a **branch** is a road off the route's cross-section that
leaves it at one **junction** tile and ends at the shroom (`o`); its **length** = tiles from the junction (exclusive)
to the shroom (inclusive).

B1. **Count per level**: L1 2, L2 2, L3 3, L4 3, L5 4. Exactly one shroom per branch; shrooms on the route = 0 (the
    old single shroom inside a hazard's reach on the route goes; its `need(...)` check in shroomgen is replaced).
B2. **Length 4-10 tiles**, width 1 (L1-L2 may use 2); a dead end at the shroom (the branch end is the only allowed
    degree-1 tile besides S and E). Junction and shroom fit on one screen (32 x 19.2 tiles).
B3. **Clearly a turn-off**: the junction is on a straight route tile (no jog or turn within 2 tiles either side), the
    branch leaves at a right angle to travel, and is never wider than the route there.
B4. **Never a shortcut**: a 1-tile void bank separates every branch tile from all other road except at its own
    junction (no touching another lane, another branch or a band).
B5. **Never near a band**: every branch tile >= N = 6 tiles (Chebyshev) from every band tile, and the junction >= 6
    route tiles from a band either side; so no branch crosses a band, forwards or backwards (SW13). Teleporters: none
    in Shroom maps today; if one is ever added, its exit is never in an earlier leg than its entry (SW16, assert).
B6. **Placement**: at most one branch per leg; never in leg 2 (the new hazard's teaching leg); on L1 the first
    branch is in leg 1 (warm-up, so the step 5 "a side path: a shroom" / "press 1 to eat" tips land early).
B7. **Hazards on branches**: at most 1 per branch; L1's first branch has none. The type must already have appeared on
    the route before the junction (so L1's second may be a mutant, never anything new); never the level's new type
    on L2-L5 before its 3rd route appearance. Its reach covers branch tiles (and void) only, never a route or band
    tile; it starts >= the level's `clear` tiles from the junction (read it from the junction). Branch hazards are
    counted separately from item 9's per-level hazard counts and from the leg rules.
B8. **Fair margin**: each branch hazard's `margin(hazard, width)` >= the level's minimum from item 11 (L1 4.0, L2
    3.0, L3 2.2, L4 1.6, L5 1.1 s) and >= 0.5 s on hard; you pass it twice (in and out), so no tighter than the route.
B9. **Cost in time**: extra(branch) = 2 x length / 2.34 + 2 x TURN_COST + (hazard: READ + 2 x `wait(hazard, width)`).
    Sum over a level's branches <= 25 s; route time (item 12) + that sum <= 420 s.
B10. **Generation**: still <= 200 ms per level, at import only; the shipped seeds may change if a level can't fit its
    branches (keep item 12's time and screens).

Feedback: the shroom is drawn at the branch end (in-world art, as today), visible from the junction; dying on a
branch names the hazard as today; HUD teaching tips are step 5's (G5), HUD only.

### Mechanic order: one new thing per level (was two on L1)

| Level (hard) | New | Teaches | Hazards allowed |
|---|---|---|---|
| 1 The Come-Up (0.0) | path, bands, mutants; narrow road | wait for the window; bands are safe and save progress | mutant |
| 2 Jester Alley (0.2) | archers (volley) | read the aim tell, time a fixed rhythm | + archer |
| 3 Spiral Garden (0.45) | troll flail; hazards on 1-wide road | rotating timing with no room to dodge | + flail |
| 4 The Melting Room (0.65) | necromancer | a hazard that comes to you: keep moving | + haunt |
| 5 Peak Experience (0.85) | fire dragon | big fast blasts mixed with everything | + dragon |

The new hazard's first appearance is alone in leg 2 (no other hazard in that leg before it, on width >= 2), and it
appears at least 3 times that level. Hints in levels.py say what's new on that level only.

### Path narrowing + hazard order (per level sequence)

8. Width-1 share of route tiles: L1 35-50%, L2 45-55%, L3 55-65%, L4 60-70%, L5 65-75%.
   Hazards placed on width-1 road: L1-L2 none, L3 <= 40%, L4 <= 55%, L5 any.
9. Legs inside a level: leg 1 warm-up (known hazards only, <= median count), leg 2 the new hazard, one breather leg in
   the second half (<= half the median hazard count, width >= 2), last leg the hardest (most hazards per tile and
   narrowest). Hazards per level: L1 18-26, L2 22-30, L3 26-36, L4 28-40, L5 30-45.
10. Hazard order: no two hazards' reaches overlap; between two consecutive hazards >= 3 tiles of clear road on L1-L2,
    >= 2 on L3-L4, >= 1 on L5 (a place to stand and read the next one).

### Difficulty curve (margins, normal difficulty)

11. Minimum margin per level: L1 >= 4.0 s, L2 >= 3.0 s, L3 >= 2.2 s, L4 >= 1.6 s, L5 >= 1.1 s; median margin falls
    level to level. On hard (enemy_mult 1.25) every hazard keeps margin >= 0.5 s (never impossible).
12. Time 3-7 min per level (keep the 3.5-6 target), >= 20 screens (bounding box incl. margin, as today).

### Feedback

- Crossing a band: the existing "Checkpoint!" toast says "Checkpoint k/n" (n = bands this level), so a band reads as
  progress in a race; the band art runs edge to edge across the road (art: step 10 style, no flat ring).
- Death text names the hazard (`what`); the hint for each level names only its new hazard.

### Done means (pytest, numbers in the review)

1. Per level: BFS(S->E) >= 0.95 x route length, also with all branch tiles removed; S and E at the road's ends.
   Graph test (SW12), every level x >= 20 seeds, whole suite <= 10 s: every degree-1 road tile is S, E or a branch
   end; every other road tile is route cross-section or branch.
2. Every band is a cut of S->E, spans the full width, is 2-3 deep, on a straight, road 2-3 wide there.
3. No hazard reach within 1 tile of a band; none within 6 tiles after or 2 tiles before along the route.
4. Bands crossed in order; 3-6 per level; 40-70 s apart (estimated); every branch tile >= 6 tiles from any band.
5. Each level's hazard types match the table; the new type appears first, alone, in leg 2, and >= 3 times.
6. Width-1 share, width-1 hazard share and hazard count per level inside the bands of items 8-9; breather and
   last-leg rules hold.
7. Min margin per level meets item 11 and median margin falls L1 -> L5; hard-mode margin >= 0.5 s everywhere.
8. 180-420 s (target 210-360 s) and >= 20 screens per level; `generate` <= 200 ms per level (timing assert, 2x slack
   allowed on CI), called only at import of levels.py (once per session), never from a tick.
9. The review gets a table per level: time, screens, bands, hazards by type, width-1 share, min/median margin.
10. Branches (same >= 20 seeds per level): B1 count and 0 route shrooms; B2 length 4-10 and dead end at the shroom;
    B3 right-angle junction on a straight; B4 void bank; B5 band distance (and the teleporter assert); B6 one per leg,
    none in leg 2, L1's first in leg 1; B7 <= 1 hazard, known type, reach off the route; B8 margin >= level minimum
    and hard >= 0.5 s; B9 sum of extra <= 25 s. The review adds a branch table for the shipped seeds: per branch
    leg, length, width, hazard type, its margin vs the level minimum, extra s; per level the total extra s.

### Shroom World review table (level-designer, 2026-12-10)

Numbers from `shroomgen.survey()` on the shipped levels (`levels.SHROOM_LEVELS`); pinned by
`arcade-backend/arcade/tests/test_shroom_levels.py`. Margins in seconds (min / median / hard-mode min).

| Level | Time s | Screens | Bands | Hazards by type | w1 share / w1 hazards | Margin | Hazards per leg | Leg times s |
|---|---|---|---|---|---|---|---|---|
| 1 The Come-Up | 254 | 23.1 | 4 | 23 (mutant 23) | 0.40 / 0.00 | 5.62 / 7.15 / 4.44 | 0-6-7-1-9 | 44 49 57 42 58 |
| 2 Jester Alley | 251 | 26.8 | 4 | 29 (mutant 16, archer 13) | 0.48 / 0.00 | 3.31 / 4.44 / 3.31 | 4-7-7-2-9 | 50 50 50 43 53 |
| 3 Spiral Garden | 254 | 33.7 | 4 | 31 (mutant 8, archer 7, flail 16) | 0.59 / 0.26 | 2.36 / 2.71 / 1.68 | 5-7-7-3-9 | 47 55 51 43 53 |
| 4 The Melting Room | 300 | 27.4 | 5 | 31 (mutant 12, archer 11, flail 5, necro 3) | 0.63 / 0.45 | 1.68 / 2.31 / 0.75 | 4-6-6-6-2-7 | 50 49 48 49 45 53 |
| 5 Peak Experience | 304 | 21.3 | 5 | 38 (mutant 5, archer 8, flail 7, necro 1, dragon 17) | 0.67 / 0.74 | 1.32 / 1.52 / 0.75 | 5-7-7-7-3-9 | 45 54 50 50 42 56 |

Step 6 (2026-12-14) re-rolled the maps (seeds L2 8->9, L3 13->7, L5 34->10; route hazards now counted without the
branch hazards): hazards widen the road over 2 tiles (L1 3) and the breather leg widens in 3-5 tile runs, so pruning
the stubs never narrows a hazard tile. Route times exclude the branches (their extra s is in the branch table).

Interpretations: "no two reaches overlap" counts road tiles only (a crossing path overlapping another in the void is
harmless); necromancer margin = zone length / chase speed - zone length / walk speed (the brief gives none).
Known gap (game-dev): the necromancer's wander isn't clamped to its zone, so its real reach can exceed zone + 1 tile.

### Shroom branch review table (level-designer, step 6, 2026-12-14)

Shipped levels (`shroomgen.survey()["branches"]`; pinned by `arcade-backend/arcade/tests/test_shroom_branches.py`,
which also checks B1-B9 and the graph rules on 20 more seeds per level). Every branch is 1 wide; margin = the brief's
`margin(hazard, 1)` with the hard-mode value after it; extra = 2 x length / 2.34 + 2 x 0.15 + (READ + 2 x wait).

| Level | Branch | Leg | Length | Width | Hazard | Margin s (level min) | Extra s |
|---|---|---|---|---|---|---|---|
| 1 The Come-Up | 1 | 1 | 4 | 1 | none | - (4.0) | 3.7 |
| | 2 | 3 | 10 | 1 | mutant | 7.15, hard 5.66 (4.0) | 10.4 |
| 2 Jester Alley | 1 | 3 | 6 | 1 | archer | 3.81, hard 3.81 (3.0) | 6.7 |
| | 2 | 4 | 6 | 1 | archer | 4.01, hard 4.01 (3.0) | 6.7 |
| 3 Spiral Garden | 1 | 3 | 5 | 1 | archer | 3.11, hard 3.11 (2.2) | 5.9 |
| | 2 | 4 | 7 | 1 | flail | 2.70, hard 1.95 (2.2) | 9.1 |
| | 3 | 5 | 6 | 1 | archer | 3.11, hard 3.11 (2.2) | 6.8 |
| 4 The Melting Room | 1 | 3 | 8 | 1 | flail | 2.09, hard 1.46 (1.6) | 10.0 |
| | 2 | 4 | 6 | 1 | archer | 2.01, hard 2.01 (1.6) | 6.9 |
| | 3 | 5 | 6 | 1 | archer | 2.31, hard 2.31 (1.6) | 6.8 |
| 5 Peak Experience | 1 | 1 | 5 | 1 | archer | 1.51, hard 1.51 (1.1) | 6.1 |
| | 2 | 3 | 6 | 1 | dragon | 1.32, hard 1.32 (1.1) | 7.5 |
| | 3 | 4 | 4 | 1 | archer | 1.81, hard 1.81 (1.1) | 5.2 |
| | 4 | 6 | 4 | 1 | archer | 1.61, hard 1.61 (1.1) | 5.2 |

Per level total extra s (<= 25) and route + extra s (<= 420): L1 14.1 / 268, L2 13.4 / 264, L3 21.7 / 276,
L4 23.7 / 324, L5 23.9 / 328. Shrooms on the route: 0 on every level; dead-end stubs: 0 (S, E and the 2-4 shrooms are
the only degree-1 tiles). Generation: 20-30 ms CPU per shipped level; the 100-map sweep averages ~45 ms CPU per level
(attempts that can't reach 20 screens stop before the costly part). L5's dragon branch sits after its 3rd route dragon.

Interpretations: a branch hazard's reach "starts >= clear tiles from the junction" = its first branch tile is at index
>= clear + 1 (clear free tiles first); a branch hazard's reach never meets any other hazard's, even in the void; haunts never go on branches (a 3-wide zone doesn't fit a 1-wide dead end);
when no known hazard fits a branch, it stays free (the sweep keeps >= 75% of L2-L5 branches guarded; all shipped are).
The L1 tip "a side path: a shroom" fires within 4 tiles of a junction (the level sends `br`, the junction tiles).

### Game-designer review of step 6 (2026-12-14, 747aec9e): PASS

B1-B10 and Done means 1-10 PASS. Independent check on the shipped maps (regenerated natively): 0 stubs (degree-1
tiles are only S, E and branch ends), S->E connected with all branch tiles removed, 0 route shrooms (2/2/3/3/4, all
at branch ends), 0 road tiles touching a branch except at its junction, nearest branch tile to a band 6-27 tiles,
legs 1,3 / 3,4 / 3,4,5 / 3,4,5 / 1,3,4,6, lengths 4-10. Margins >= level minimum on every branch (closest: L4 archer
2.01 vs 1.6, L5 dragon 1.32 vs 1.1; hard min 1.32 / flail 1.46); extra 14.1/13.4/21.7/23.7/23.9 s <= 25 (sums
match the per-branch rows). Route curve holds: min margins 5.62/3.31/2.36/1.68/1.32 above item 11, medians fall
7.15 > 4.44 > 2.71 > 2.31 > 1.52, w1 shares and hazard counts inside items 8-9, legs 42-58 s. Interpretations 1-3
accepted (clear free tiles first; no haunts on 1-wide dead ends; free branch when none fits, >= 75% guarded L2-L5).
Watch (no fix now): L4's new necromancer drops to 3 route appearances (the item 5 floor; was 7), and L1 has 6
listed mutant meetings (was 4), the open SHROOM_MEETINGS follow-up.

### Game-designer review of step 7 (2026-12-10): FAIL fix=game-dev (levels pass)

Done means 1-9 all PASS on the shipped maps (45/45 in `test_shroom_levels.py`; margins match the brief's formulas;
mechanic order one per level; medians 7.15 > 4.11 > 2.70 > 2.15 > 1.52; hard min 0.53 s). Both level-designer
interpretations accepted: overlap on road tiles only (the contiguous-coverage check already stops a reach touching two
lanes); chase margin = zone length / chase speed - zone length / walk speed. Blocking: the necromancer's wander is
not clamped to its zone. Measured (90 s, player held at start): L4 necromancers drift up to 37.9 tiles outside their
zones, L5 29.8. At runtime that breaks items 3 and 10 (bands' 6-tile safe run-out, no overlapping reaches, 2-3 clear
tiles between hazards) on L4-L5. Fix (escape.py, game-dev): clamp wander targets and chase steps to the zone box
(`zone` minus the body radius), so its reach stays zone + 0.63; add a test that a chaser stays in its zone for 120 s.

Fix (game-dev, 2026-12-10): `escape.py` now keeps a chaser's centre inside its zone box minus its body radius
(`_in_zone`): wander hops are clamped to the box (a hop the edge cuts to under half a tile is rejected, so it turns
inward) and every chase/wander step is clamped too. Reach is therefore at most zone + 0.63 tiles.
`test_a_chaser_stays_inside_its_zone_for_120_s` (L4, L5: 120 s with the player at the start, then 10 s with a player
at each zone's far corner) measures 0 tiles outside; without the clamp it measures 36.7 (L4) and 33.7 (L5).

### Game-designer review of step 7, round 2 (2026-12-10): PASS

- Item 11 (necromancer stays in its zone): PASS. `test_shroom_levels.py` 48/48; an independent probe (L4 7 chasers,
  L5 5; seeds 1, 2, 3, 11, 42; 60 s wander, then a player swept through every zone's corners, centre and just
  outside each edge) measures 0.000 tiles of body outside the zone (round 1: 37.9 / 29.8).
- Item 3 (bands safe, 6-tile run-out, 2 before): PASS at runtime. The body stays in the zone box, so its kill reach
  stays inside shroomgen's static chase reach (zone + a 1-tile ring), which the band tests already clear.
- Item 10 (no overlapping reaches, clear tiles between hazards): PASS at runtime for the same reason; the static
  checks now describe what the player meets.
- Margins unchanged (clamp never speeds a chaser); the chase-margin formula (leave the zone and it can't follow) is
  now exact. Done means 1-9 still hold.

### Verifier, step 7 local (2026-12-10): performance record + play check

Local harness (arcade-backend at d757db0 run natively under daphne + fake matchmaker, vite dev, /art proxied to the
live matchmaker so the 3D cast loads), Chrome headless on the Mac (Apple M2, ANGLE Metal), 1280x720, CPU throttled
4x, one player walking the route from the level start (normal difficulty), ~11 s per run. FPS from fpsMeter.ts (badge
sampled each second) and rAF frame count; draw calls/triangles counted per frame by wrapping the WebGL draw calls
(renderer.info summed over every renderer on the page).

| Level (start view) | FPS (avg / badge) | Draw calls/frame | Triangles/frame |
|---|---|---|---|
| 5 Peak Experience (heaviest) | 57.6 / 50-60 (50 only in the first second, while the cast loads) | 123 | 158k |
| 3 Spiral Garden | 59.7 / 56-60 | 55 | 96k |
| 1 The Come-Up | 60.0 / 60 | 25 | 66k |

Play check (L1, easy, 240 s): road is one linear route; each band is a brick strip edge to edge across the road,
3 deep; crossing them toasted "Checkpoint 1/4! (alice)" through "Checkpoint 4/4! (alice)" in order (48 s, 121 s,
164 s, 202 s). Generation of all 5 levels at import: 0.37 s total. Console: only a dev-server favicon 404.

### Verifier, step 10 local (2026-12-10): ground marks, performance record

Build 9b6143f, same local harness as step 7 (arcade-backend natively under daphne + fake matchmaker, vite dev, /art
proxied to the live matchmaker), Chrome headless (--mute-audio), Apple M2, ANGLE Metal, 1280x720. Heaviest scene:
L5 Peak Experience, easy, after 35 s of walking the route (marks at the 150 cap: 8 fading, ~42 holes, ~15 arrows,
~93 craters), then ~12 s at 4x CPU throttle. Baseline = parent 510d6f1 (no marks), same scene and method.

| Build | FPS (rAF avg / badge) | Draw calls/frame | Triangles/frame | Live marks |
|---|---|---|---|---|
| 9b6143f (step 10), 2 runs | 40.0 / 36-49; 43.3 / 37-53 | 128 | 159k | 150 (cap) |
| 510d6f1 (before), 2 runs | 46.6 / 40-55; 58.5 / 55-60 | 123 | 158k | - |

Above the 30 FPS budget; marks add 5 draw calls (instanced arrow parts) and cost roughly 5-15 FPS at 4x throttle.
Play check, 62 s each: L2 (normal) marks 65 at 10 s, 150 from 30 s on, never above 150; L5 (normal, game over at
46 s; easy, full 62 s) 150 cap held, 8 oldest fading. No archer/puffball reach rings, aim lines, boom rings or red
ellipses on screen; holes, stuck arrows and craters with scorch visible. Ice Shenanigans L1 and Polar Pickup L4
still draw their red danger rings. Console: only a dev-server favicon 404.

### Shroom branch brief v2: one risky side path (tps feedback 2026-12-17, plan step 10, game-designer)

tps:
- c6a3f48d: "it should be risky. it should be harder than the main path. and it should take about a minute off of
  the main path to get to. ... somewhere between the middle and the end".
- e3f64fa9: "precisely 1 shroom per level".

"Take about a minute off of the main path" means the detour *costs* about a minute; it is not a shortcut. This
replaces B1, B2, B6, B7, B8 and B9 of the 2026-12-14 branch brief. B3 (a clear turn-off), B4 (never a shortcut) and
B5 (never near a band) stay as written. B10's 200 ms becomes the plan's R2 (every seed on its first try, all levels
<= 1.0 s at import).

- **S1 Count:** exactly 1 branch and 1 shroom per level (`BRANCHES` -> 1), with 0 shrooms on the route. It is one
  shroom for the whole room: the first eater's team gets the +10.
- **S2 Where:** the junction's route time from S is 50-90% of the level's route time (item 12's estimate). It is not
  in the level's last leg if that leg starts after 90%.
- **S3 Length and shape:** 35-55 tiles from the junction (exclusive) to the shroom, width 1, dead end at the shroom. It
  may turn (B3 only fixes the junction), with a 1-tile void bank against all other road (B4).
  - Visible: the first 6 branch tiles fit on the screen centred on the junction.
  - Each stretch of the branch shows the next turn or the shroom (no blind dead ends).
- **S4 Harder than the road:**
  - width 1 where the road is 3;
  - 2-4 hazards on the branch;
  - hazards per tile >= 1.5x the route's average over the 20 route tiles either side of the junction;
  - the branch's minimum `margin(hazard, 1)` is 0.75-1.0x the level's route minimum (item 11: L1 4.0, L2 3.0, L3 2.2,
    L4 1.6, L5 1.1 s, so the branch floor is 3.0 / 2.25 / 1.65 / 1.2 / 0.83 s), never under 0.5 s on hard.
  - Hazard kinds: only kinds met on the route before the junction. The level's new kind is allowed after its 3rd
    route appearance (B7's rule).
  - Reach covers branch tiles and void only, never a route or band tile.
- **S5 Cost:** extra = 2 x length / 2.34 + 2 x TURN_COST + sum over hazards (READ + 2 x wait(hazard, 1)), in
  **50-70 s**. Route time + extra <= 420 s (today's routes are 254-304 s, so <= 374 s).
- **S6 Why take it (choice viability):**
  - Skipping costs exactly 10 points, nothing else.
  - Taking it costs about a minute, a real death risk (a death spends a shared continue) and a 60 s trip that sways the
    camera.
  - The win is the level's only bonus (+10), and in race mode it is contested: one shroom, so a team that goes for it
    races the other team for it and gives up about a minute on the finish order.
  - Both choices are right sometimes: take it with a continue to spare or a lead in the race; skip it when continues
    are low.
  - The "3 active = bad trip" rule stays, but with one shroom a level it only bites hoarders, so the L1 hint drops it.
    Step 5's 2-active warning stays in the HUD.
- **S7 L1 hint ("The Come-Up"):** "Stay on the road. Mutants cross it: wait for your window. Bands across the road are
  checkpoints: safe, no way back, and crossing one brings fallen friends back. Past the middle, a risky side path
  hides this level's one shroom: 1-6 eats it (+10)." The "a side path: a shroom" tip fires within 4 tiles of the
  junction, as today.
- **Feedback:**
  - a death on the branch names the hazard, as today;
  - the kill line says "on the shroom path";
  - eating says "+10: the world starts to trip" in the HUD log.

**Done means (step 17 checks `shroomgen.survey()["branches"]`, printed by `test_shroom_branches.py`):**
9. Every level: 1 branch, 1 shroom, 0 route shrooms, junction at 50-90% of route time, and B3, B4 and B5 hold (also on
   20 more seeds per level).
10. Per level, printed:
    - branch length 35-55, width 1, hazards 2-4, hazard density >= 1.5x the route's;
    - min margin 0.75-1.0x the level minimum (>= 0.5 s on hard);
    - extra 50-70 s, and route + extra <= 420 s;
    - first 6 branch tiles on the junction's screen.
11. The L1 hint is as S7, and the level builds on its first try.

### Branch v2 generator (plan step 15, game-dev, 2026-12-17)

`shroomgen.py` builds S1-S5 with knobs `BRANCHES` (1), `BRANCH_AT` (0.5-0.9 of route time, `_clock`), `BRANCH_LEN`
(35-55), `STRETCH` (3-9 tiles a stretch, so each shows its turn), `BRANCH_HAZARDS` (2-4), `BRANCH_DENSITY` (1.5 x the
route's +-20 tiles), `BRANCH_MARGIN` (0.75-1.0 x `min_margin`), `DETOUR` (50-70 s) and `DETOUR_AIM` (52 s). The path
is a 1-wide walk of stretches through the void (B4 bank, B5 band distance); each branch hazard's speed or period is
solved from the margin formula for a target margin in the band (no simulation). `SHROOM_LEVELS` rows carry `first`
(R2: one attempt each); the L1 hint is S7's. `test_shroom_branches.py -s` prints the step-17 table.
Note for step 16: with 2.34 tiles/s, 2 x 55 / 2.34 = 47 s, so S5's 50 s floor needs a 50-55 tile branch plus 3-4
hazards; 35-45 tile branches can't reach 50 s with the S5 formula.

### Branch v2 numbers (plan step 16, level-designer, 2026-12-17)

`DETOUR_AIM` 52 -> 60 s ("about a minute"): the length pick now takes the longest branch inside S5. Seeds unchanged,
every level still builds on its first try. `pytest -s arcade/tests/test_shroom_branches.py`:

| L | junction | len | hazards | density (route) | min margin (x level) / hard | extra | route + extra |
|---|---|---|---|---|---|---|---|
| 1 | 67% | 55 | 3: 3 cross | 0.055 (0) | 3.31 (x0.83) / 2.59 | 51.6 s | 305 s |
| 2 | 75% | 55 | 4: 3 volley, cross | 0.073 (0.024) | 2.61 (x0.87) / 2.22 | 52.8 s | 304 s |
| 3 | 70% | 55 | 4: 3 volley, flail | 0.073 (0.024) | 1.81 (x0.82) / 1.41 | 54.4 s | 307 s |
| 4 | 73% | 55 | 3: 2 volley, flail | 0.055 (0) | 1.28 (x0.80) / 0.82 | 53.2 s | 353 s |
| 5 | 76% | 55 | 4: cross, 2 dragon, flail | 0.073 (0.024) | 0.92 (x0.84) / 0.63 | 56.3 s | 386 s |

All 20 sweep seeds per level hold S1-S5 and B3-B5. First 6 branch tiles are on the junction's screen on every level.
The L1 hint is S7's.
