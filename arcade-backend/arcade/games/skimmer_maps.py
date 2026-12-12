"""Skimmer Skirmish arenas (docs/arcade/skimmer-skirmish.md). Our own layouts, written as the left half and mirrored
left-right, so both teams get the same ground. One character per 32 px tile:

  .  flagstones (open)
  #  stone rampart: stops skiffs, bolts and sight
  o  chasm: shots and sight pass over it; a skiff whose centre is over it falls (0.6 s) and dies
  1  the left team's banner stand (open ground; mirrored it becomes 2, the right team's)
  s  a spawn spot of the left team (open ground; mirrored: t)

Step 3 ships one dev arena; step 11 replaces it with two briefed v1 arenas (max 64 x 64 tiles, tech C2). The tile
legend grows with the map pieces of step 9 (currents, portal stones, warded ramparts, obelisks)."""

TILE = 32
OPEN = ".1s2t"  # characters a skiff can stand on
WALL = "#"
CHASM = "o"
MIRROR = str.maketrans({"1": "2", "s": "t"})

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
ARENA_NAMES = list(ARENAS)
