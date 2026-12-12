"""Skimmer Skirmish arenas (docs/arcade/skimmer-skirmish.md). Our own layouts, written as the left half and mirrored
left-right, so both teams get the same ground. One character per 32 px tile:

  .  flagstones (open)
  #  stone rampart: stops skiffs, bolts and sight
  o  chasm: shots and sight pass over it; a skiff whose centre is over it falls (0.6 s) and dies
  1  the left team's banner stand (open ground; mirrored it becomes 2, the right team's)
  s  a spawn spot of the left team (open ground; mirrored: t)
  %  warded rampart: a rampart that bounces a skiff back (SKIMMER_PHYS ward_bounce) instead of letting it slide
  > < ^ v  ley current: open ground that pushes a skiff along the arrow (SKIMMER_PHYS current); mirrored > <-> <
  p q r w  a portal stone: each letter appears exactly twice (mirroring makes the pair); a skiff that drives onto
     one comes out of the other, then can't use a stone for PORTAL_CD s; a banner carrier can't use them
  n  the neutral banner stand (open ground; the stand is the middle of its n tiles, so one on the mirror line)
  *  a rune obelisk spot (Switches mode; open ground)

Step 3 ships one dev arena; step 9 adds a second dev arena with every map piece; step 11 replaces both with the two
briefed v1 arenas (max 64 x 64 tiles, tech C2)."""

TILE = 32
WALL = "#"
WARD = "%"
CHASM = "o"
CURRENTS = {">": (1, 0), "<": (-1, 0), "^": (0, -1), "v": (0, 1)}
PORTALS = "pqrw"
NEUTRAL = "n"
OBELISK = "*"
SOLID = WALL + WARD
MIRROR = str.maketrans({"1": "2", "s": "t", ">": "<", "<": ">"})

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
    "#.......................",
    "#.......................",
    "#.......................",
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
    "#.......................",
    "#.......................",
    "#.......................",
    "########################",
]

ARENAS["Ley Crossing"] = {
    "grid": mirrored(CROSSING_LEFT),
    "blurb": "A dev arena with every map piece: ley currents, portal stones, warded ramparts, a neutral banner stand.",
}
ARENA_NAMES = list(ARENAS)
