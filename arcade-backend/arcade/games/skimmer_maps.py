"""Skimmer Skirmish arenas (docs/arcade/skimmer-skirmish.md). Our own layouts, written as the left half and mirrored
left-right, so both teams get the same ground. One character per 32 px tile:

  .  flagstones (open)
  #  stone rampart: stops skiffs, bolts and sight
  o  low wall (v2, was a chasm): blocks ships; shots and sight pass over it (no holes, no falling)
  1  the left team's banner stand (open ground; mirrored it becomes 2, the right team's)
  s  a spawn spot of the left team (open ground; mirrored: t)
  %  bounce wall (v2): stops ships like any wall; lasers and seekers reflect off it
  > < ^ v  conveyor: open ground that carries a ship along the arrow at SKIMMER_PHYS carry; mirrored > <-> <
  p q r w  a portal stone: each letter appears exactly twice (mirroring makes the pair); a skiff that drives onto
     one comes out of the other, then can't use a stone for PORTAL_CD s; a banner carrier can't use them
  n  the neutral banner stand (open ground; the stand is the middle of its n tiles, so one on the mirror line)
  [  the left team's holding pen (v2 step 3, Rules v2 / tech V5; mirrored it becomes ], the right team's): the dead
     wait there for the Respawn wait. Ships mask for everyone alive (nobody drives in); a pen ship moves only on its
     own pen's tiles (nobody drives out). Shots fly over it. Placeholder pens until the v2 step-4 arenas, walled
     off in a back corner (dev arenas) or carved into the solid block behind the spawns (v1 arenas)
  *  a rune obelisk spot (Switches mode; open ground). One in the last column of the left half becomes, with its
     mirror, a single obelisk on the mirror line (like the neutral stand)

Step 11 (arena brief, docs/arcade/skimmer-skirmish.md): the two v1 arenas, Rift Bastions (the default) and Moonstone
Gates, max 64 x 64 tiles (tech C2); `ARENA_NAMES` lists only these (the launcher's choice). The step 3 and step 9 dev
arenas stay in `ARENAS` for the physics and piece tests (DEV_ARENAS), never offered to players. Every number the
brief gates on comes from `skimmer_metrics.metrics()` (BFS and formulas; the tests print a table per arena)."""

TILE = 32
WALL = "#"
WARD = "%"
LOW_WALL = "o"  # a low wall (v2: the old chasm): ships can't cross it, shots and sight pass over it
CURRENTS = {">": (1, 0), "<": (-1, 0), "^": (0, -1), "v": (0, 1)}
PORTALS = "pqrw"
NEUTRAL = "n"
OBELISK = "*"
SOLID = WALL + WARD
PENS = "[]"  # the holding pen of team 0 / team 1
MIRROR = str.maketrans({"1": "2", "s": "t", ">": "<", "<": ">", "[": "]"})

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
        "blurb": "A ruined sky-citadel courtyard: ramparts to drift around, two chasm pairs in mid-field.",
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
    "blurb": "A dev arena with every map piece: ley currents, portal stones, warded ramparts, a neutral banner stand.",
}

# ------------------------------------------------------------------------------------------------ v1 arenas (step 11)
# Both share the bastion: the banner stand sits behind a 3-tile parapet inside a round walled yard (every yard tile
# within the 6-tile base zone), the spawns in two roofed alcoves at the back that look only into the yard, and one
# 3-wide gate east with a baffle in front of it. So nobody outside the base zone sees a spawn from more than 8 tiles
# (the 3 s shield wins that duel), and an attacker has cover on the approach.
#
# Arena 1 teaches drift, chasms, currents and the warded rampart: a sunken rift (6 x 5 chasm) in mid-field with a
# lane round it either side; a ley current along the north lane speeds you out of your half, and a carrier coming
# home must go round it (with it 440 px/s, against it a carrier is pushed back); one warded rampart a side on the
# south lane throws back a careless skid at 0.8 of its speed and gives the bouncing beam a bank-shot face.
RIFT_LEFT = [
    "########################",
    "#.......................",
    "#.......................",
    "#.....................##",
    "#........##.>>>>>>>...##",
    "#........##.>>>>>>>...##",
    "#.....................##",
    "#.......................",
    "#......................*",
    "#############......##...",
    "##[[[[#######......##...",
    "#############......##..#",
    "##ss.....####..........#",
    "#####.....###....##.....",
    "#..........##....##.....",
    "#..........##.##.....ooo",
    "#......#......##.....ooo",
    "#....1.#......##.....ooo",
    "#......#......##.....ooo",
    "#..........##.##.....ooo",
    "#..........##....##.....",
    "#####.....###....##.....",
    "##ss.....####..........#",
    "#############......##..#",
    "#############......##...",
    "#############......##...",
    "#.......................",
    "#................%%.....",
    "#................%%...##",
    "#........##......%%...##",
    "#........##...........##",
    "#............*........##",
    "#.......................",
    "#.......................",
    "########################",
]

# Arena 2 adds portal stones and the neutral banner stand. Two stone pairs (north, south) jump from just outside your
# gate to just outside the enemy's: the fast way out, but a carrier can't use them, so the way home is the long way
# (the brief bounds it: carrier route <= 1.5 x the portal route). Ley currents fill the strip in front of each gate,
# pushing out: they speed attackers away from their own gate and push them back at the enemy's, so a carrier
# escapes the enemy base fast and must go round its own team's current to get in. The neutral banner sits on a
# plaza on the mirror line between the two lanes, with a 6 x 3 chasm across the mirror line north and south of it.
# No stone has a chasm within 3 tiles (a skiff keeps its velocity through a stone).
MOONSTONE_LEFT = [
    "########################",
    "#.......................",
    "#.......................",
    "#.....................%%",
    "#........##...........%%",
    "#........##.............",
    "#........##............*",
    "#.......................",
    "#.................p.....",
    "#############........ooo",
    "##[[[[#######........ooo",
    "#############........ooo",
    "##ss.....####...........",
    "#####.....###...>>>.....",
    "#..........##...>>>.##..",
    "#..........##.##>>>.....",
    "#......#......##>>>.....",
    "#....1.#......##>>>....n",
    "#......#......##>>>.....",
    "#..........##.##>>>.....",
    "#..........##...>>>.##..",
    "#####.....###...>>>.....",
    "##ss.....####...........",
    "#############........ooo",
    "#############........ooo",
    "#############........ooo",
    "#.................q.....",
    "#.......................",
    "#........##.............",
    "#........##.............",
    "#........##...........##",
    "#...........*.........##",
    "#.......................",
    "#.......................",
    "########################",
]

V1_ARENAS = {
    "Rift Bastions": {
        "grid": mirrored(RIFT_LEFT),
        "blurb": "Two bastions over a sunken rift: brake before the chasm edge, ride the ley current out (a banner "
                 "carrier must go round it) and bank shots off the warded rampart.",
    },
    "Moonstone Gates": {
        "grid": mirrored(MOONSTONE_LEFT),
        "blurb": "Portal stones are the fast way out but never the way home (a carrier can't use them); fight over "
                 "the neutral banner mid-field, which never goes home on its own.",
    },
}
DEV_ARENAS = list(ARENAS)  # the step 3 / step 9 dev arenas: tests only, not in the launcher
ARENAS = {**V1_ARENAS, **ARENAS}
ARENA_NAMES = list(V1_ARENAS)
