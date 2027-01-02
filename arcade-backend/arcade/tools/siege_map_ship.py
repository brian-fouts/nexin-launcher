"""Makes the dropship's small map: `python -m arcade.tools.siege_map_ship`. The plan is the artist's (arcade-frontend/src/art/siegeKitShip.ts
SHIP_PLAN, DECK, PIT and ARRIVE): '#' wall, 'o' fitted things and crates, all low cover, ' ' the collar round the pit, '.' ',' ';' grey, olive and rust
deck. Past its walls nobody can stand. When the artist moves something, the rows and numbers here follow."""
import json
from pathlib import Path

from arcade.games.siege_map import FLOORS, FOLDER, LOW, OPEN, SHIP, SHIPS, WALL, file_hash, pack

PAGE = Path(__file__).resolve().parents[3] / "arcade-frontend/public/siege"
N = 60
DECK = (12, 21, 36, 18)  # the deck inside the walls: x, y, width, depth. The plan's corner is one cell outside it
PIT = (30, 30, 3)  # its middle, and the radius at which the light takes you
ARRIVE = [(x, y) for x in (15.5, 17.5, 19.5, 40.5, 42.5, 44.5) for y in (25.5, 27.5, 33, 35)]
PLAN = [
    "######################################",
    "#oo,oooooo.ooooo......ooooo.oooooooo;#",
    "#oo,,,,,,,..................;;;;;;;;;#",
    "#,,,,,,,,,..................;;;;;;;;;#",
    "#,,,,,,,,,..................;;;;;;;;;#",
    "#,,,,,,,,,..................;;;;;;;;o#",
    "#oo,,,,,,,.....        .....;;;;;;;;o#",
    "#oo,,,,,,,.....        .....;;;;;;;;;#",
    "#,,,,,,,,,.....        .....;;;;;;;;o#",
    "#,,,,ooo,,.....        .....;;ooo;;;o#",
    "#,,,,,,,,,.....        .....;;;;;;;;;#",
    "#,,,,,,,,,.....        .....;;;;;;;;;#",
    "#oo,,,,,,,.....        .....;;;;;;;oo#",
    "#oo,,,,,,,.....        .....;;;;;;;oo#",
    "#,,,,,,,,,..................;;;;;;;;;#",
    "#,,,,,,,,,..................;;;;;;;;;#",
    "#,,,,,,,,,..................;;;;;;;;;#",
    "#,,,,,,,,,..................;;;;oo;;;#",
    "#ooo,oo,oooooo.o.....oo.oooooo;;oo;;o#",
    "######################################",
]


def text() -> str:
    cells, floors = [WALL] * (N * N), [0] * (N * N)
    for j, row in enumerate(PLAN):
        for i, c in enumerate(row):
            k = (DECK[1] - 1 + j) * N + DECK[0] - 1 + i
            cells[k] = WALL if c == "#" else LOW if c == "o" else OPEN
            floors[k] = FLOORS.index(c.strip()) if c in ".,; " else 1
    d = {"id": SHIP, "name": "The dropship", "size": N, "landscape": 28, "cells": pack(cells), "floors": pack(floors), "bases": [], "safe": [DECK],
         "starts": ARRIVE, "places": [PIT[:2]], "pit": PIT, "mode": {"kind": "ship"}}
    return json.dumps(d, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    made = text()
    for file in (FOLDER / SHIPS[SHIP], PAGE / f"{SHIP}.{file_hash(made.encode())}.json"):  # the page's own copy, by its hash
        file.write_text(made)
