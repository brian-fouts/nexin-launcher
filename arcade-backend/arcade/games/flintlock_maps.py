"""Flintlock Flags arenas (docs/arcade/flintlock-flags.md "Arenas"). Our own layouts, written as the left half and
mirrored, so both teams get the same ground. One character per 64-unit tile:

  0 1 2  ground level (each level is LH units higher)
  a      ramp between level 0 and 1 (walkable from both)
  b      ramp between level 1 and 2
  #      wall: blocks walking, shots and sight

Spots are in tiles (column, row) on the left half; the right team's are mirrored. Spots may sit on tile edges
(x.5 = a tile's centre)."""

TILE = 64

QUARRY_LEFT = [
    "####################",
    "#1111111111110111a00",
    "#1222211111110111a00",
    "#1222211111110111a00",
    "#1222b1111a000##0000",
    "#111111111a000000000",
    "#1111111110000000000",
    "#11111111100##000000",
    "#11111111100##0000a0",
    "#1111111110000001111",
    "#1111111122001111111",
    "#1111111b22001111111",
    "#1111111b22001111111",
    "#1111111122001111111",
    "#1111111110000001111",
    "#11111111100##0000a0",
    "#11111111100##000000",
    "#1111111110000000000",
    "#111111111a000000000",
    "#1222b1111a000##0000",
    "#12222111111100111a0",
    "#12222111111100111a0",
    "#11111111111100111a0",
    "####################",
]

FORT_LEFT = [
    "####################",
    "#11111111111111111a0",
    "#11111111111111111a0",
    "#11#######0000001110",
    "#11#00000#0000001110",
    "#11#00000#0000000000",
    "#11#00000#0000001100",
    "#11#00000#0000001100",
    "#11#0000000000001100",
    "#11#0000000000001100",
    "#11#00000#0000011111",
    "#11a00000#0000a11111",
    "#11a00000#0000a11111",
    "#11#00000#0000011111",
    "#11#0000000000001100",
    "#11#0000000000001100",
    "#11#00000#0000001100",
    "#11#00000#0000000000",
    "#11#00000#0000000000",
    "#11#00000#0000001110",
    "#11#######0000001110",
    "#11111111111111111a0",
    "#11111111111111111a0",
    "####################",
]


def mirror(left):
    return [row + row[::-1] for row in left]


# name -> grid, flag base, spawns, power-up spots (on the centre line), barrels (left half; mirrored)
ARENAS = {
    "Quarry": {
        "grid": mirror(QUARRY_LEFT),
        "flag": (4.5, 12.0),
        "spawns": [(2.5, 8.5), (2.5, 15.5), (7.5, 8.5), (7.5, 15.5), (5.5, 6.5), (5.5, 17.5)],
        "powerups": [(20.0, 12.0), (20.0, 2.5), (20.0, 21.5)],
        "barrels": [(12.5, 14.5), (12.5, 5.5)],
        "blurb": "Cliffs and ramps around a sunken quarry floor; sniper nests over each flag and a mesa in the middle.",
    },
    "Old Fort": {
        "grid": mirror(FORT_LEFT),
        "flag": (6.5, 12.0),
        "spawns": [(5.5, 5.5), (7.5, 5.5), (5.5, 18.5), (7.5, 18.5), (1.5, 8.5), (1.5, 15.5)],
        "powerups": [(20.0, 12.0), (20.0, 1.5), (20.0, 22.5)],
        "barrels": [(12.5, 5.5), (12.5, 18.5)],
        "blurb": "A walled keep per side with ramparts above it, doorways and corridors: close fights and powder kegs.",
    },
}
ARENA_NAMES = list(ARENAS)
