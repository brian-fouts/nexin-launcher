"""Makes the yard, the layout Nexin Siege's engine is built and tested on (plan step 2): `python -m arcade.tools.siege_map_make`. Never
offered to players; the map they play is made by siege_map_basin.py. Five bases, four safe areas and rocks between them, the same for every quarter."""
import json
import random
from pathlib import Path

from arcade.games.siege_map import FOLDER, LOW, OPEN, SILL, WALL, YARDS, SiegeMap, pack, problems

PAGE = Path(__file__).resolve().parents[3] / "arcade-frontend/public/siege"
N = 100
SEED = 5


class Sheet:
    def __init__(self):
        self.c = bytearray(N * N)

    def rect(self, x, y, w, h, v):
        """In all four quarters at once."""
        for j in range(y, y + h):
            for i in range(x, x + w):
                for a, b in ((i, j), (N - 1 - i, j), (i, N - 1 - j), (N - 1 - i, N - 1 - j)):
                    self.c[b * N + a] = v

    def box(self, x, y, w, h):
        self.rect(x, y, w, 1, WALL)
        self.rect(x, y + h - 1, w, 1, WALL)
        self.rect(x, y, 1, h, WALL)
        self.rect(x + w - 1, y, 1, h, WALL)

    def empty(self, x, y, w, h):
        return all(0 <= i < N and 0 <= j < N and not self.c[j * N + i] for j in range(y, y + h) for i in range(x, x + w))


def build() -> dict:
    s = Sheet()
    # the central base: one large hall, a room at each side, doorways between them
    s.box(35, 39, 30, 22)
    s.rect(41, 40, 1, 20, WALL)
    s.rect(41, 48, 1, 4, OPEN)
    s.rect(48, 39, 4, 1, SILL)
    s.rect(35, 48, 1, 4, SILL)
    s.rect(45, 44, 1, 2, WALL)  # pillars
    s.rect(47, 47, 2, 1, LOW)  # crates
    s.rect(43, 49, 1, 2, LOW)
    s.rect(37, 43, 2, 1, LOW)
    # left and right: a hall, and a workshop whose gate has no sill
    s.box(3, 41, 22, 18)
    s.rect(11, 42, 1, 16, WALL)
    s.rect(11, 48, 1, 4, SILL)
    s.rect(24, 48, 1, 4, SILL)
    s.rect(16, 41, 4, 1, SILL)
    s.rect(5, 41, 6, 1, OPEN)
    s.rect(17, 46, 2, 1, LOW)
    s.rect(20, 49, 1, 2, LOW)
    # top and bottom: a hall with a room at each side
    s.box(39, 5, 22, 18)
    s.rect(45, 6, 1, 16, WALL)
    s.rect(45, 12, 1, 4, OPEN)
    s.rect(48, 5, 4, 1, SILL)
    s.rect(48, 22, 4, 1, SILL)
    s.rect(39, 12, 1, 4, SILL)
    s.rect(48, 17, 1, 1, LOW)
    s.rect(48, 9, 1, 1, LOW)
    # the safe areas: three exits each
    s.box(13, 14, 12, 10)
    s.rect(24, 17, 1, 4, OPEN)
    s.rect(17, 23, 4, 1, OPEN)
    s.rect(17, 14, 4, 1, OPEN)
    rng, rocks = random.Random(SEED), 0
    while rocks < 26:
        w, h, v = rng.randint(1, 3), rng.randint(1, 3), rng.choice((WALL, WALL, LOW))
        x, y = rng.randint(1, 48 - w), rng.randint(1, 48 - h)
        if s.empty(x - 2, y - 2, w + 4, h + 4) and not (x < 27 and y < 27 and x > 9 and y > 10):
            s.rect(x, y, w, h, v)
            rocks += 1

    def base(id_, x, y, w, h, doors, **more):
        return {"id": id_, "x": x, "y": y, "w": w, "h": h, "middle": [x + w / 2, y + h / 2], "doors": doors, **more}
    far = lambda x, w: N - x - w  # noqa: E731  the same in the opposite half
    return {
        "id": "twin-ridge", "name": "Twin Ridge", "size": N, "landscape": 24, "cells": pack(s.c),
        "bases": [
            base("centre", 35, 39, 30, 22, [[48, 39, 4, 1], [48, 60, 4, 1], [35, 48, 1, 4], [64, 48, 1, 4]]),
            base("west", 3, 41, 22, 18, [[24, 48, 1, 4], [16, 41, 4, 1], [16, 58, 4, 1], [5, 41, 6, 1], [5, 58, 6, 1]], workshop=[7.5, 50.5]),
            base("east", far(3, 22), 41, 22, 18, [[75, 48, 1, 4], [80, 41, 4, 1], [80, 58, 4, 1], [89, 41, 6, 1], [89, 58, 6, 1]], workshop=[92.5, 50.5]),
            base("north", 39, 5, 22, 18, [[48, 5, 4, 1], [48, 22, 4, 1], [39, 12, 1, 4], [60, 12, 1, 4]]),
            base("south", 39, far(5, 18), 22, 18, [[48, 77, 4, 1], [48, 94, 4, 1], [39, 84, 1, 4], [60, 84, 1, 4]])],
        "safe": [[x, y, 12, 10] for y in (14, far(14, 10)) for x in (13, far(13, 12))],
        "starts": [[x + 2.5 + 2 * i, y + 3.5 + 3 * j] for y in (14, far(14, 10)) for x in (13, far(13, 12)) for j in (0, 1) for i in range(4)],
        "places": [[50, 50], [18, 50.5], [82, 50.5], [50, 14], [50, 86]],
        # the map's own mode (siege_modes.py). teams.count 0: any number of them
        "mode": {"kind": "flags", "teams": {"max_size": 10, "count": 0}, "flags": 1, "hold_s": 60, "time_s": 1200,
                 "win": "hold all", "tiebreaks": ["flags", "longest"], "settings": {"unlock_s": 90, "late_s": 10, "carrier_top": 5.5}}}


def text() -> str:
    d = build()
    bad = problems(SiegeMap(d))
    if bad:
        raise SystemExit("\n".join(bad))
    return json.dumps(d, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    PAGE.mkdir(parents=True, exist_ok=True)
    for file in (FOLDER / YARDS["twin-ridge"], PAGE / "twin-ridge.json"):  # the page fetches its own copy (tech N2)
        file.write_text(text())
