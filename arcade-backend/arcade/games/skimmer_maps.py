"""Skimmer Skirmish arenas (docs/arcade/skimmer-skirmish.md). Our own layouts, written as the left half and mirrored
left-right, so both teams get the same ground. One character per 32 px tile (shown names per Rules v2):

  .  platform floor (open)
  ~  space (v2 step 4): beyond the platform and windows inside it. The low-wall masks: ships can't cross it, shots
     and sight pass over it; nothing falls. The client draws it as open space over the galaxy
  #  wall: stops ships, shots and sight
  o  low wall (v2, was a chasm): blocks ships; shots and sight pass over it (no holes, no falling)
  1  the left team's flag stand (open ground; mirrored it becomes 2, the right team's)
  s  a spawn spot of the left team (open ground; mirrored: t)
  %  bounce wall (v2): stops ships like any wall; lasers and seekers reflect off it
  > < ^ v  conveyor: open ground that carries a ship along the arrow at SKIMMER_PHYS carry; mirrored > <-> <
  p q r w  a teleporter: each letter appears exactly twice (mirroring makes the pair); a ship that drives onto one
     comes out of the other, then can't use one for PORTAL_CD s; a flag carrier can't use them
  n  the neutral flag stand (open ground; the stand is the middle of its n tiles, so one on the mirror line)
  [  the left team's holding pen (v2 step 3, Rules v2 / tech V5; mirrored it becomes ], the right team's): the dead
     wait there for the Respawn wait. Ships mask for everyone alive (nobody drives in); a pen ship moves only on its
     own pen's tiles (nobody drives out). Shots fly over it. In the v2 arenas a walled 4 x 4 island in space behind
     the base; in the dev arenas a walled bay in a back corner
  *  a switch spot (Switches mode; open ground). One in the last column of the left half becomes, with its mirror,
     a single switch on the mirror line (like the neutral stand)

v2 step 4 (arena brief v2): Orbital Yards (the default) and Relay Station, max 64 x 64 tiles (tech C2);
`ARENA_NAMES` lists only these (the launcher's choice). The step 3 and step 9 dev arenas stay in `ARENAS` for the
physics and piece tests (DEV_ARENAS), never offered to players. Every number the brief gates on comes from
`skimmer_metrics.metrics()` (BFS, raycasts and formulas; the tests print a table per arena)."""

TILE = 32
WALL = "#"
WARD = "%"
LOW_WALL = "o"  # a low wall (v2: the old chasm): ships can't cross it, shots and sight pass over it
SPACE = "~"  # v2 step 4: space, beyond and inside the platform: the low-wall masks (ships no, shots and sight yes)
CURRENTS = {">": (1, 0), "<": (-1, 0), "^": (0, -1), "v": (0, 1)}
PORTALS = "pqrw"
NEUTRAL = "n"
OBELISK = "*"
SOLID = WALL + WARD
PENS = "[]"  # the holding pen of team 0 / team 1
# one-way walls (owner What's next, 2026-12-13; the "1-way-wall" reference): a thin bar across the tile that ships
# and shots cross only the way its letter points (East, West, North, South); sight and blasts stop at it (a rail)
GATES = {"E": (1, 0), "W": (-1, 0), "N": (0, -1), "S": (0, 1)}
MIRROR = str.maketrans({"1": "2", "s": "t", ">": "<", "<": ">", "[": "]", "E": "W", "W": "E"})

COURTYARD_LEFT = [
    "########################",
    "#.......................",
    "#.......................",
    "#.....#####........oo...",
    "#.........#........oo...",
    "#.........#.............",
    "#.........#......#......",
    "#................#......",
    "#................#####..",
    "#.......................",
    "#...........ooo.........",
    "#.s...s.....ooo...#.....",
    "#.................#.....",
    "#.........#.......#.....",
    "#...1.....#.............",
    "#.........#.............",
    "#.................#.....",
    "#.s...s.....ooo...#.....",
    "#...........ooo...#.....",
    "#.......................",
    "#................#####..",
    "#................#......",
    "#.........#......#......",
    "#.........#.............",
    "#.........#........oo...",
    "#.....#####........oo...",
    "######..................",
    "#[[[[#..................",
    "#[[[[#..................",
    "########################",
]


def mirrored(left: list) -> list:
    """The full arena: each row is its left half plus that half reversed, with the left team's marks swapped for the
    right team's."""
    return [row + row[::-1].translate(MIRROR) for row in left]


ARENAS = {
    "Sunken Courtyard": {
        "grid": mirrored(COURTYARD_LEFT),
        "blurb": "A dev arena: walls to slide along, two low-wall pairs in mid-field.",
    },
}

# Step 9 dev arena: every map piece once, as placeholders until step 11's briefed arenas. Currents push toward the
# middle across the top and bottom lanes (a carrier heading home meets them head on and must go round), the portal
# stones in the far corners jump to the enemy's corner (attackers only: a carrier can't use them), the warded
# ramparts guard the corner lanes, the neutral stand sits on the mirror line, two obelisk spots flank it.
CROSSING_LEFT = [
    "########################",
    "#.......................",
    "#.......................",
    "#...p.....%%%%..........",
    "#.....................^.",
    "#.....................^.",
    "#......#..........#...^.",
    "#......#..........#...^.",
    "#......#....>>>>>>#.....",
    "#.......................",
    "#...........ooo.........",
    "#.s...s.....ooo.......*.",
    "#.................#.....",
    "#.........#.......#.....",
    "#...1.....#............n",
    "#.........#.......#.....",
    "#.................#.....",
    "#.s...s.....ooo.........",
    "#...........ooo.........",
    "#.......................",
    "#......#....>>>>>>#.....",
    "#......#..........#...v.",
    "#......#..........#...v.",
    "#.....................v.",
    "#.....................v.",
    "#...q.....%%%%..........",
    "######..................",
    "#[[[[#..................",
    "#[[[[#..................",
    "########################",
]

ARENAS["Ley Crossing"] = {
    "grid": mirrored(CROSSING_LEFT),
    "blurb": "A dev arena with every map piece: conveyors, teleporters, bounce walls, a neutral flag stand.",
}

# ------------------------------------------------------------------------------------------------ v2 arenas (step 4)
# Arena brief v2 (docs/arcade/skimmer-skirmish.md, 2026-12-13): both arenas are platforms floating in space. `~` is
# space: round an irregular outline (bays and spurs, >= 3 a half, each >= 2 x 2) and as windows inside the platform
# (the owner's reference: you shoot across them, nobody drives over them). Each team's holding pen is a walled 4 x 4
# island floating apart behind its own base (off every route; only death puts you in, only the timer takes you out).
# Both keep the v1 bastion: the flag stand behind a 3-tile parapet in a walled yard, the spawns in two roofed alcoves
# at the back that look only into the yard, two gates (north and south of the parapet).
#
# Arena 1 (the default) teaches low walls and bounce walls. A 6 x 5 low-wall block sits on the mirror line: the route
# goes round it, fire crosses it. A bounce wall a side on the south lane gives a bank shot round the corner of the mid
# wall. No conveyors (owner, feedback edfd9d5d: "no one uses them ... i don't think the default map needs belts").
ORBITAL_LEFT = [
    "~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~",
    "~~~~~~~~~~~~...~~~~.........~~~~",
    "~~~~~~~~~~~~...~~~~.........~~~~",
    "~~~~~~~~~~~~....................",
    "~~~~~~~~.........~~.............",
    "~~~~~~~~.........~~.............",
    "~~~~~~~~......................##",
    "~~~~~~~~........................",
    "~~~~~~~~.......................*",
    "~~~~~~~~~~~~~~~~~~~~~......#....",
    "~~~~~~~~~~~~~~~~~~~~~......#....",
    "~~~~~~~~#############......#....",
    "~~~~~~~~#.ss.....E.......#.....#",
    "~~~~~~~~######...#.......#......",
    "######~~#........#.......#......",
    "#[[[[#~~#........####.#.....#ooo",
    "#[[[[#~~#......#......#......ooo",
    "#[[[[#~~#....1.#......#......ooo",
    "#[[[[#~~#......#......#......ooo",
    "######~~#........####.#.....#ooo",
    "~~~~~~~~#........#.......#......",
    "~~~~~~~~######...#.......#......",
    "~~~~~~~~#.ss.....E.......#.....#",
    "~~~~~~~~#############......#....",
    "~~~~~~~~~~~~~~~~~~~~~......#....",
    "~~~~~~~~~~~~~~~~~~~~~......#....",
    "~~~~~~~~........................",
    "~~~~~~~~..................%.....",
    "~~~~~~~~..................%...##",
    "~~~~~~~~.........~~.......%.....",
    "~~~~~~~~.........~~.............",
    "~~~~~~~~~~~~.........*..........",
    "~~~~~~~~~~~~...~~~~.........~~~~",
    "~~~~~~~~~~~~...~~~~.........~~~~",
    "~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~",
]

# Arena 2 adds conveyors, teleporters and the neutral flag stand. Two teleporter pairs (north, south) jump from just outside your
# gate to just outside the enemy's: the fast way out, but a carrier can't use them, so the way home is the long way.
# Conveyor strips (3 wide, pointing out) run the length of the ground in front of each gate: they carry attackers out
# and push enemy attackers back, and a carrier must go round its own team's strip to get in. The neutral flag stand
# sits on the mirror line between them, which never goes home on its own.
RELAY_LEFT = [
    "~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~",
    "~~~~~~~~~~~~..~~~~...~~~~~......",
    "~~~~~~~~~~~~..~~~~...~~~~~......",
    "~~~~~~~~~~~~..................%%",
    "~~~~~~~~.........~~.............",
    "~~~~~~~~.........~~.............",
    "~~~~~~~~.........##............*",
    "~~~~~~~~..>>>>>>>>>>>>>>>>......",
    "~~~~~~~~..................p.....",
    "~~~~~~~~~~~~~~~~~~~~~........ooo",
    "~~~~~~~~~~~~~~~~~~~~~........ooo",
    "~~~~~~~~#############........ooo",
    "~~~~~~~~#.ss.....E..........#...",
    "~~~~~~~~######...#..........#...",
    "######~~#........#..........#...",
    "#[[[[#~~#........####.#.....#...",
    "#[[[[#~~#......#......#.........",
    "#[[[[#~~#....1.#......#........n",
    "#[[[[#~~#......#......#.........",
    "######~~#........####.#.....#...",
    "~~~~~~~~#........#..........#...",
    "~~~~~~~~######...#..........#...",
    "~~~~~~~~#.ss.....E..........#...",
    "~~~~~~~~#############........ooo",
    "~~~~~~~~~~~~~~~~~~~~~........ooo",
    "~~~~~~~~~~~~~~~~~~~~~........ooo",
    "~~~~~~~~..................q.....",
    "~~~~~~~~..>>>>>>>>>>>>>>>>......",
    "~~~~~~~~.........~~.............",
    "~~~~~~~~.........~~.............",
    "~~~~~~~~.........##...........##",
    "~~~~~~~~~~~~........*...........",
    "~~~~~~~~~~~~..~~~~...~~~~~......",
    "~~~~~~~~~~~~..~~~~...~~~~~......",
    "~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~",
]

# ------------------------------------------------------------------------------------------------ flag forts (step 8)
# Rule 41 (step 8 brief "Flag forts", gates F1-F6): firing slits round each flag stand, one-way walls that replace
# existing `#` tiles of straight wall runs (art brief: never a corner, T, end or double wall), so no floor tile changes
# and every route, field and capture number stays as it was. Team 0's slits (team 1 is the mirror, E <-> W); the same
# fort on both player arenas: two slits in the yard's east wall beside the rule-40 back doors (way E, the front: they
# cover the north and south yards the runner crosses) and two in the gate-house roof and floor (way N / S, the flanks:
# a defender in the gate house lasers the yards past the gates). Every nest is grenade-able from cover (F3) and one
# grenade deep (F4); the fort covers 8 of the runner's last 15 route tiles (F5: 53%; the back doors alone 5).
FORT = {(17, 13): "E", (17, 21): "E", (19, 15): "N", (19, 19): "S"}


def forted(left: list, slits: dict) -> list:
    """The left half with its fort's slits set into the wall: each must replace a `#` (no floor tile changes)."""
    rows = [list(r) for r in left]
    for (x, y), ch in slits.items():
        assert rows[y][x] == WALL and ch in GATES, (x, y, rows[y][x], ch)
        rows[y][x] = ch
    return ["".join(r) for r in rows]


FORTS = {"Orbital Yards": FORT, "Relay Station": FORT}  # team 0's fort slits per player arena (the dev arenas: none)

ARENAS_V2 = {
    "Orbital Yards": {
        "grid": mirrored(forted(ORBITAL_LEFT, FORT)),
        "blurb": "Shoot over the low walls you can't cross and bank shots off the bounce walls.",
    },
    "Relay Station": {
        "grid": mirrored(forted(RELAY_LEFT, FORT)),
        "blurb": "Conveyors and teleporters are the fast way out but never the way home (a flag carrier can't use "
                 "teleporters); fight over the neutral flag mid-field.",
    },
}
DEV_ARENAS = list(ARENAS)  # the step 3 / step 9 dev arenas: tests only, not in the launcher
ARENAS = {**ARENAS_V2, **ARENAS}
ARENA_NAMES = list(ARENAS_V2)

# ------------------------------------------------------------------------------------------------ 4-way arena (step 9)
# Step 9 brief "3-4 teams on a 4-way arena" (docs/arcade/skimmer-skirmish.md). One square arena for 3-4 teams, never
# in the 2-team pick (ARENA_NAMES stays the 2-team list). Odd size, so the centre is a tile: the spines lie on the
# two middle lines (one tile thick) and the hub is a single wall post with a 1-tile gap on each side.
# Symmetry D4: drawn as the north-west quadrant (with the north spine and the centre), symmetric across its own
# diagonal (transpose, letters E<->S, W<->N, > <-> v, < <-> ^), then rotated 90 degrees three times (letters
# E->S->W->N, > -> v -> < -> ^; team marks Red -> Green -> Blue -> Yellow). Quadrants clockwise from NW: team 0
# Red, 1 Green, 2 Blue, 3 Yellow. Team marks: stands 1-4, spawns s t u y, pens [ ] { }.
TEAM_STANDS = "1234"
TEAM_SPAWNS = "stuy"
TEAM_PENS = "[]{}"
ROT90 = str.maketrans({"E": "S", "S": "W", "W": "N", "N": "E", ">": "v", "v": "<", "<": "^", "^": ">",
                       **{a: b for a, b in zip(TEAM_STANDS, TEAM_STANDS[1:] + TEAM_STANDS[0])},
                       **{a: b for a, b in zip(TEAM_SPAWNS, TEAM_SPAWNS[1:] + TEAM_SPAWNS[0])},
                       **{a: b for a, b in zip(TEAM_PENS, TEAM_PENS[1:] + TEAM_PENS[0])}})
TRANSPOSE = str.maketrans({"E": "S", "S": "E", "W": "N", "N": "W", ">": "v", "v": ">", "<": "^", "^": "<",
                           "2": "4", "4": "2", "t": "y", "y": "t", "]": "}", "}": "]"})


def rot90(grid: list) -> list:
    """The grid turned 90 degrees clockwise about its centre: tile (x, y) goes to (n - 1 - y, x), letters turned
    with it and team marks moved to the next team."""
    n = len(grid)
    return ["".join(grid[n - 1 - x][y] for x in range(n)).translate(ROT90) for y in range(n)]


def transposed(grid: list) -> list:
    """The grid mirrored across its NW-SE diagonal: (x, y) goes to (y, x); Red and Blue keep their quadrants, Green
    and Yellow swap."""
    n = len(grid)
    return ["".join(grid[x][y] for x in range(n)).translate(TRANSPOSE) for y in range(n)]


def four_way(nw: list) -> list:
    """The full D4 arena from its NW quadrant `nw` (h = n // 2 + 1 rows of h tiles: the quadrant, the north spine in
    the last column and the centre at the corner). Asserts `nw` is symmetric across its own diagonal."""
    h = len(nw)
    n = 2 * h - 1
    assert all(len(r) == h for r in nw)
    assert transposed(nw) == nw, "the NW quadrant must mirror itself across its diagonal"
    g = [[None] * n for _ in range(n)]
    for y in range(h):
        for x in range(h):
            g[y][x] = nw[y][x]
    for _ in range(3):
        cur = ["".join(c or "?" for c in r) for r in g]
        r = rot90(cur)
        for y in range(n):
            for x in range(n):
                if g[y][x] is None and r[y][x] != "?":
                    g[y][x] = r[y][x]
    return ["".join(r) for r in g]


# Spoke Station (team 0's corner; 24 x 24 incl. the north spine column and the centre tile). Per base: the flag stand
# in the inner corner of a 4 x 4 stand room; its two doors (east and south, beside the stand) face the hub; the room's
# corner post plus a lone post outside each door hide the stand from the approach (gate Q7: <= 60% of the route sees
# it). The spawns sit in an L-shaped alcove behind the room (out of every sight line from outside the base) that
# opens into the room's back corner. The fort (rule 41): one slit in the room's east wall and one at the alcove's east
# end (and their mirrors facing south), isolated slits on straight runs, so every nest is one grenade deep (F4). The
# holding pen is a walled 4 x 4 island in the arena corner. A spine wall on each middle line (one tile thick) splits
# the bases; each arm has a lane gap for its pair of neighbours (SPOKE_LANES), and the diagonal pair meets at the hub,
# a 1-tile gap on each side of the centre post (the post stops the straight diagonal view).
SPOKE_NW = [
    "######~~~~~~~~~~~~~~~~~~",
    "#[[[[#~...~~~..........#",
    "#[[[[#~...~~~..........#",
    "#[[[[#~................#",
    "#[[[[#~......oo........#",
    "######~......oo........#",
    "~~~~~~~................#",
    "~......................#",
    "~......................#",
    "~........#########.....#",
    "~~~......#....ss.E......",
    "~~~......#...#####.....#",
    "~~~......#......E......#",
    "~...oo...#.#....#......#",
    "~...oo...#s#....###....#",
    "~........#s#...1.......#",
    "~........#.#S##.#......#",
    "~........#S#..#....#...#",
    "~.............#........#",
    "~................#.....#",
    "~......................#",
    "~......................#",
    "~.......................",
    "~#########.###########.#",
]
# neighbour lanes (Q8 decision, game-designer 2026-12-14): one gap in each spine arm, between the two bases and short
# of the edge (team 0's corner: the north arm at row 10; turned, one per arm), so a pair of neighbours trades flags
# through its own lane and never through the hub (lane 22.49 tiles, hub 24.14); the diagonal pair still meets at the
# hub. A 2-tile baffle off each door's outer side keeps the stand out of sight of the lane approach (Q7 <= 60%).
SPOKE_LANES = [(23, 10)]
SPOKE_FORT = {(16, 12): "E", (17, 10): "E", (12, 16): "S", (10, 17): "S"}
# the CLOSED overlay (3 teams): team 0's corner tiles that seal a base (its two doors become wall, its slits plain
# wall, its stand and spawns plain floor), applied to Yellow's corner (turned 3 x 90 degrees). The sealed stand room
# and alcove stay as floor nobody can reach; the pen island stays, drawn untinted (no team).
SPOKE_SEAL = {(16, 15): WALL, (15, 16): WALL, **{p: WALL for p in SPOKE_FORT}, (15, 15): ".",
              (14, 10): ".", (15, 10): ".", (10, 14): ".", (10, 15): "."}


def _turn(p, n, k):
    """Tile p after k clockwise quarter turns of an n x n grid."""
    x, y = p
    for _ in range(k):
        x, y = n - 1 - y, x
    return x, y


SPOKE = four_way(SPOKE_NW)
N4 = len(SPOKE)
CLOSED = {_turn(p, N4, 3): ch for p, ch in SPOKE_SEAL.items()}  # Yellow's (team 3's) corner


def closed(grid: list, overlay: dict) -> list:
    rows = [list(r) for r in grid]
    for (x, y), ch in overlay.items():
        rows[y][x] = ch
    return ["".join(r) for r in rows]


FOUR_WAY = "Spoke Station"  # 4 teams
FOUR_WAY_3 = "Spoke Station (3 teams)"  # the same arena with Yellow's base sealed (CLOSED)
ARENAS[FOUR_WAY] = {
    "grid": SPOKE,
    "blurb": "Four bases round one hub: every route meets in the middle, so watch for a third team joining your "
             "fight, and fort up behind your firing slits.",
}
ARENAS[FOUR_WAY_3] = {"grid": closed(SPOKE, CLOSED), "blurb": ARENAS[FOUR_WAY]["blurb"]}
FOUR_WAY_ARENAS = {4: FOUR_WAY, 3: FOUR_WAY_3}  # team count -> arena (teams >= 3 force the 4-way arena)

# Power-ups mode (feedback 140fa5ba): where they appear, px of the centre, equally far from every team's stand. On the
# 2-team arenas on the mirror line, between tile columns 31 and 32; on Spoke Station on the hub's wall post.
POWER_SPOTS = {"Orbital Yards": [(1024, 336), (1024, 784)], "Relay Station": [(1024, 272), (1024, 848)],
               FOUR_WAY: [(752, 752)], FOUR_WAY_3: [(752, 752)]}
