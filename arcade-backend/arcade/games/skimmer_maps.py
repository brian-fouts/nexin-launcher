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
# Arena 1 teaches low walls, conveyors and bounce walls. A 6 x 5 low-wall block sits on the mirror line: the route
# goes round it, fire crosses it. A one-tile conveyor strip (arrows pointing away from your base) crosses the north
# and south mid lanes at the mirror line, and a conveyor lane runs east along the far north: attackers ride out
# fast; a carrier coming home can't climb its own strip, so it goes round by the openings in the far north or south
# (the way home is longer than the way out). A bounce wall a side on the south lane gives a bank shot round the
# corner of the mid wall.
ORBITAL_LEFT = [
    "~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~",
    "~~~~~~~~~~~~...~~~~.........~~~~",
    "~~~~~~~~~~~~...~~~~.........~~~~",
    "~~~~~~~~~~~~....................",
    "~~~~~~~~.........~~.>>>>>>>.....",
    "~~~~~~~~.........~~.>>>>>>>.....",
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

# Arena 2 adds teleporters and the neutral flag stand. Two teleporter pairs (north, south) jump from just outside your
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
        "blurb": "Shoot over the low walls you can't cross, ride the conveyor belt out of your base and bank shots "
                 "off the bounce walls.",
    },
    "Relay Station": {
        "grid": mirrored(forted(RELAY_LEFT, FORT)),
        "blurb": "Teleporters are the fast way out but never the way home (a flag carrier can't use them); fight "
                 "over the neutral flag mid-field, which never goes home on its own.",
    },
}
DEV_ARENAS = list(ARENAS)  # the step 3 / step 9 dev arenas: tests only, not in the launcher
ARENAS = {**ARENAS_V2, **ARENAS}
ARENA_NAMES = list(ARENAS_V2)
