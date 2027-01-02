"""Makes Nexin Siege's first map, Cinder Basin: `python -m arcade.tools.siege_map_basin`. What each base is for: "First map" in
docs/arcade/nexin-siege.md; its numbers: `python -m arcade.tools.siege_map_check`.

The bases are drawn below in the art kit's letters (siegeKitGeometry.ts): '#' wall, '=' doorstep, '.' ',' ';' grey, olive and rust floor,
' ' open ground, and 'k' for a kerb: where a wall that runs north to south goes on past a doorway, its first cell south of the doorstep is only
0.3 m high, or the wall would hide whoever stands in the doorway. Furniture is listed beside each. The rocks between them are placed by rule: wherever cover is too far away, and never on
a road, in front of a doorway or so close to something that a car can't pass."""
import heapq
import json
import math
import random
from pathlib import Path

from arcade.games.siege_map import FLOORS, FOLDER, KERB, LOW, MAPS, OPEN, PROPS, SILL, WALL, SiegeMap, file_hash, pack, problems

ID = "cinder-basin"
PAGE = Path(__file__).resolve().parents[3] / "arcade-frontend/public/siege"
N = 100

BASES = [
    {"id": "centre", "name": "Keystone", "landmark": "the two slabs of the vault, the flag between them", "mark": (13, 7, 8, 10), "at": (33, 36), "flag": (17, 14), "plan": [
        "###############====###############",
        "#;;;;;;;=,,,,,,,,,,,,,,,,=;;;;;;;#",
        "#;;;;;;;=,,,,,,,,,,,,,,,,=;;;;;;;#",
        "#;;;;;;;=,,,,,,,,,,,,,,,,=;;;;;;;#",
        "#;;;;;;;=,,,,,,,,,,,,,,,,=;;;;;;;#",
        "#;;;;;;;k,,,,,,,,,,,,,,,,k;;;;;;;#",
        "#;;;;;;;####====##====####;;;;;;;#",
        "#;;;;;;;#.......##.......#;;;;;;;#",
        "#;;;;;;;#.......##.......#;;;;;;;#",
        "#;;;;;;;#.......##.......#;;;;;;;#",
        "=;;;;;;;#................=;;;;;;;#",
        "=;;;;;;;#................=;;;;;;;#",
        "=;;;;;;;#....##....##....=;;;;;;;#",
        "=;;;;;;;#....##....##....=;;;;;;;#",
        "k;;;;;;;=....##....##....k;;;;;;;=",
        "#;;;;;;;=....##....##....#;;;;;;;=",
        "#;;;;;;;=....##....##....#;;;;;;;=",
        "#;;;;;;;=................#;;;;;;;=",
        "#;;;;;;;k................#;;;;;;;k",
        "#;;;;;;;#................#;;;;;;;#",
        "#;;;;;;;#................#;;;;;;;#",
        "#;;;;;;;#######====#######;;;;;;;#",
        "#;;;;;;;=,,,,,,,,,,,,,,,,=;;;;;;;#",
        "#;;;;;;;=,,,,,,,,,,,,,,,,=;;;;;;;#",
        "#;;;;;;;=,,,,,,,,,,,,,,,,=;;;;;;;#",
        "#;;;;;;;=,,,,,,,,,,,,,,,,=;;;;;;;#",
        "#;;;;;;;k,,,,,,,,,,,,,,,,k;;;;;;;#",
        "###############====###############",
    ], "props": [
        ("tanks", 6, 7), ("tanks", 6, 10), ("tanks", 1, 19), ("tanks", 3, 19), ("barricrate", 4, 15), ("crate", 3, 5), ("crates", 5, 23),
        ("generator", 30, 8), ("generator", 30, 20), ("barricrate", 29, 12), ("crates", 27, 17), ("crates", 27, 6), ("crate", 29, 23),
        ("console", 11, 1), ("console", 20, 1), ("crates", 15, 3), ("crates", 17, 3), ("rack", 10, 26), ("rack", 21, 26), ("crates", 15, 24), ("crates", 17, 24), ("crate", 12, 23), ("crate", 21, 23),
        ("crates", 10, 11), ("crates", 22, 17), ("crates", 16, 18), ("crate", 11, 19), ("crate", 22, 8)]},
    {"id": "west", "name": "The Cistern", "landmark": "the tank block", "mark": (14, 6, 5, 9), "at": (2, 40), "flag": (12, 10), "shop": (4.5, 10.5), "plan": [
        "##      ##====##########",
        "#,,,,,,,,#,,,,,,,,,#,,,=",
        "#,,,,,,,,=,,,,,,,,,#,,,=",
        "#,,,,,,,,=,,,,,,,,,#,,,=",
        "#,,,,,,,,=,,,,,,,,,#,,,=",
        "#,,,,,,,,=,,,,,,,,,,,,,k",
        "#,,,,,,,,k,,,,#####,,,,#",
        "#,,,,,,,,#,,,,#####,,,,#",
        "#,,,,,,,,#,,,,#####,,,,#",
        "#,,,,,,,,#,,,,#####,,,,=",
        "#,,,,,,,,#,,,,#####,,,,=",
        "#,,,,,,,,#,,,,#####,,,,=",
        "#,,,,,,,,=,,,,,,,,,,,,,=",
        "#,,,,,,,,=,,,,,,,,,,,,,k",
        "#,,,,,,,,=,,,,,,,,,,,,,#",
        "#,,,,,,,,=,,,,,,,,,,,,,#",
        "#,,,,,,,,k,,,,,,,,,,,,,#",
        "#,,,,,,,,#,,,,,,,,,,,,,#",
        "#,,,,,,,,#,,,,,,,,,,,,,#",
        "##      ###########====#",
    ], "props": [
        ("barricrate", 1, 7), ("barricrate", 1, 9), ("tanks", 7, 8), ("crates", 7, 10), ("crate", 1, 14),
        ("tanks", 14, 13), ("tanks", 16, 13), ("crates", 11, 7), ("crate", 15, 3), ("crate", 21, 7), ("crates", 20, 15), ("barricrate", 12, 16)]},
    {"id": "east", "name": "The Dynamo", "landmark": "the generator wall", "mark": (5, 1, 3, 13), "at": (75, 40), "flag": (3, 11), "shop": (15.5, 10.5), "plan": [
        "########====##      ##",
        "#;;;;;#;;;;;#;;;;;;;;#",
        "=;;;;;#;;;;;#;;;;;;;;#",
        "=;;;;;#;;;;;#;;;;;;;;#",
        "=;;;;;##;;;;=;;;;;;;;#",
        "=;;;;;##;;;;=;;;;;;;;#",
        "k;;;;;##;;;;=;;;;;;;;#",
        "#;;;;;##;;;;=;;;;;;;;#",
        "#;;;;;##;;;;k;;;;;;;;#",
        "#;;;;;##;;;;#;;;;;;;;#",
        "#;;;;;##;;;;#;;;;;;;;#",
        "#;;;;;##;;;;#;;;;;;;;#",
        "#;;;;;;;;;;;#;;;;;;;;#",
        "#;;;;;;;;;;;=;;;;;;;;#",
        "#;;;;;;;;;;;=;;;;;;;;#",
        "#;;;;;;;;;;;=;;;;;;;;#",
        "#;;;;;;;;;;;=;;;;;;;;#",
        "#;;;;;;;;;;;k;;;;;;;;#",
        "#;;;;;;;;;;;#;;;;;;;;#",
        "#####====#####      ##",
    ], "props": [
        ("generator", 18, 2), ("generator", 18, 8), ("generator", 18, 15), ("generator", 5, 12),
        ("crates", 3, 7), ("barricrate", 1, 14), ("crate", 3, 17), ("crates", 9, 10), ("crate", 9, 3), ("crates", 9, 17)]},
    {"id": "north", "name": "Signal House", "landmark": "the H of its two wings", "mark": (8, 6, 10, 8), "at": (37, 4), "flag": (13, 10), "plan": [
        "###====##        ##====###",
        "#,,,,,,,#        #,,,,,,,#",
        "#,,,,,,,#        #,,,,,,,#",
        "#,,,,,,,#        #,,,,,,,#",
        "#,,,,,,,#        #,,,,,,,#",
        "#,,,,,,,#        #,,,,,,,#",
        "#,,,,,,,###====###,,,,,,,#",
        "#,,,,,,,..........,,,,,,,#",
        "#,,,,,,,..........,,,,,,,#",
        "#,,,,,,,..........,,,,,,,#",
        "#,,,,,,,..........,,,,,,,#",
        "#,,,,,,,..........,,,,,,,#",
        "#,,,,,,,..........,,,,,,,#",
        "#,,,,,,,###====###,,,,,,,#",
        "#,,,,,,,#        #,,,,,,,#",
        "#,,,,,,,#        #,,,,,,,#",
        "#,,,,,,,#        #,,,,,,,#",
        "#,,,,,,,#        #,,,,,,,#",
        "#,,,,,,,#        #,,,,,,,#",
        "###====##        ##====###",
    ], "props": [
        ("console", 1, 7), ("console", 1, 12), ("console", 22, 7), ("console", 22, 12), ("crates", 9, 8), ("crates", 15, 11), ("crates", 1, 4),
        ("barricrate", 5, 15), ("crates", 20, 15), ("barricrate", 24, 3), ("crate", 5, 10), ("crate", 20, 9)]},
    {"id": "south", "name": "The Stacks", "landmark": "three long stacks", "mark": (6, 4, 12, 13), "at": (38, 76), "flag": (10, 11), "plan": [
        "##====##########====####",
        "#......................#",
        "#......................#",
        "#......................#",
        "=.....##.....;;;;;;;;;;#",
        "=.....##.....;;;##;;;;;#",
        "=.....##.....;;;##;;;;;#",
        "=.....##.....;;;##;;;;;#",
        "k.....##.....;;;##;;;;;#",
        "#............;;;##;;;;;#",
        "#............;;;##;;;;;#",
        "#............;;;##;;;;;#",
        "#.....##.....;;;##;;;;;=",
        "#.....##.....;;;;;;;;;;=",
        "#.....##.....;;;;;;;;;;=",
        "#.....##...............=",
        "#.....##...............k",
        "#......................#",
        "#......................#",
        "#########====###########",
    ], "props": [
        ("rack", 11, 5), ("rack", 11, 14), ("rack", 19, 8), ("rack", 1, 11), ("crates", 3, 16), ("barricrate", 20, 12), ("crates", 15, 16),
        ("crate", 13, 9), ("crates", 10, 2), ("crates", 20, 3)]},
]
PADS = [(13, 14), (75, 14), (13, 76), (75, 76)]
# a safe area's low edge, for the one at the top left; the others are its mirror images. Its ways out: right and left at the top end, and
# down at the right end: so far apart, and each round a corner from the next, that one enemy never covers two
EDGE = [("crate", 0, 0), *(("crates", x, 0) for x in (1, 3, 5, 7, 9)), ("crate", 11, 0), ("barricrate", 11, 5), ("barricrate", 11, 7), ("crate", 11, 9),
        ("crates", 1, 9), ("crates", 3, 9), ("crates", 5, 9), ("crate", 0, 9), ("barricrate", 0, 5), ("barricrate", 0, 7)]
SHOULDERS = [(12, 8, 5, 5), (-5, 8, 5, 5)]  # a boulder at each lower corner
WAYS = [(11, 1, 1, 4), (0, 1, 1, 4), (7, 9, 4, 1)]
RIDGE = [(2, 11), (5, 8), (8, 5), (11, 2)]  # boulders that close each corner of the map: nothing is to be found there
ROAD = 2.0  # metres to each side
ROADS = [[(7, 40), (7, 35), (29.5, 30), (70.5, 30), (93, 35), (93, 40)], [(7, 60), (7, 65), (29.5, 70), (70.5, 70), (93, 65), (93, 60)],
         [(29.5, 30), (29.5, 70)], [(70.5, 30), (70.5, 70)]]
# supplies left outside, mostly against the bases' walls; each once more in the opposite corner of
# the map, unless a base is there
GEAR = [("crates", 38, 35), ("barricrate", 32, 41), ("crates", 62, 35), ("tanks", 31, 57), ("crate", 32, 59), ("crates", 46, 5), ("barricrate", 53, 8),
        ("crates", 46, 18), ("barricrate", 53, 22), ("crates", 35, 28), ("crate", 46, 26), ("crate", 57, 33), ("barricrate", 26, 46)]
COVER = 4.0  # nowhere further than this from something to stand behind
PASS = 3.0  # and between two things there is room for a car
BOULDERS = [(2.5, 1), (2.1, 1), (1.5, 1), (1.1, 0), (0.75, 0)]  # radius, tall


def dice(*n) -> float:
    """0 to 1, always the same for the same numbers."""
    return random.Random(",".join(map(str, n))).random()


def to_line(x, y, a, b) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    k = min(1, max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)))
    return math.hypot(x - a[0] - k * dx, y - a[1] - k * dy)


def mirrored(pad, a, b, w, h) -> list:
    """Something in the safe area at the top left, where it is in this one."""
    x, y = pad
    return [x + (12 - w - a if x > N / 2 else a), y + (10 - h - b if y > N / 2 else b), w, h]


class Sheet:
    """An empty map of `n` x `n` cells, to put things on."""
    def __init__(self, n: int = N):
        self.n = n
        self.c, self.floor = bytearray(self.n * self.n), bytearray(self.n * self.n)
        self.props, self.rocks, self.keep = [], [], set()  # keep: nothing is put there

    def prop(self, kind, x, y):
        w, h = PROPS[kind]
        for j in range(y, y + h):
            for i in range(x, x + w):
                if self.c[j * self.n + i] != OPEN:
                    raise SystemExit(f"the {kind} at {x}, {y} doesn't fit")
                self.c[j * self.n + i] = LOW
        self.props.append([kind, x, y])

    def base(self, b):
        ox, oy = b["at"]
        plan = b["plan"]
        for y, row in enumerate(plan):
            if len(row) != len(plan[0]):
                raise SystemExit(f"{b['id']}: row {y} is {len(row)} long, not {len(plan[0])}")
            for x, ch in enumerate(row):
                i = (oy + y) * self.n + ox + x
                self.c[i] = {"#": WALL, "=": SILL, "k": KERB}.get(ch, OPEN)
                if ch in "#=k":  # what stands on a border takes the floor beside it
                    near = [plan[y + q][x + p] for q, p in ((1, 0), (0, 1), (0, -1), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1))
                            if 0 <= y + q < len(plan) and 0 <= x + p < len(row)]
                    ch = next((k for k in near if k in ".,;"), ".")
                self.floor[i] = FLOORS.index(ch.strip())
        for kind, x, y in b["props"]:
            self.prop(kind, ox + x, oy + y)


    def pad(self, x, y):
        for j in range(y, y + 10):
            for i in range(x, x + 12):
                self.floor[j * self.n + i] = 1
        for kind, a, b in EDGE:
            self.prop(kind, *mirrored((x, y), a, b, *PROPS[kind])[:2])

    def rocks_between(self, doors, roads=ROADS, gear=GEAR, shoulders=None, ridge=None, clear=(), twin=True, style=None):
        """Fills the open ground, always where cover is furthest away; and, if `twin`, the same in the opposite corner where it fits.
        `clear`: cells that stay open. `style(x, y)`: what the ground round there looks like, as (cover no further than, room between two
        things, boulders from the first choice to the last)."""
        n = self.n
        style = style or (lambda x, y: (COVER, PASS, BOULDERS))
        if shoulders is None:
            shoulders = [mirrored(pad, *rock)[:2] for pad in PADS for rock in SHOULDERS]
        if ridge is None:
            ridge = [c for x, y in RIDGE for c in ((x, y), (n - 1 - x, y), (x, n - 1 - y), (n - 1 - x, n - 1 - y))]
        keep = {(x, y) for y in range(n) for x in range(n) if self.floor[y * n + x]
                or any(to_line(x + 0.5, y + 0.5, a, b) < ROAD for r in roads for a, b in zip(r, r[1:]))} | set(clear)
        for x, y, w, h in doors:
            d = 5 if max(w, h) > 4 else 3
            keep |= {(i, j) for i in range(x - (d if w == 1 else 0), x + w + (d if w == 1 else 0))
                     for j in range(y - (d if h == 1 else 0), y + h + (d if h == 1 else 0))}
        far = [99.0] * (n * n)

        def solid(cells):
            for x, y in cells:
                for j in range(max(0, y - 12), min(n, y + 13)):
                    for i in range(max(0, x - 12), min(n, x + 13)):
                        far[j * n + i] = min(far[j * n + i], math.hypot(i - x, j - y))
        solid((i % n, i // n) for i, c in enumerate(self.c) if c in (WALL, LOW))

        def lay(kind, x, y):
            self.prop(kind, x, y)
            w, h = PROPS[kind]
            solid((i, j) for i in range(x, x + w) for j in range(y, y + h))
        for kind, x, y in gear:
            lay(kind, x, y)
            x, y = n - PROPS[kind][0] - x, n - PROPS[kind][1] - y
            if twin and not self.floor[y * n + x]:  # no base there
                lay(kind, x, y)

        def put(x, y, r, tall, room=PASS + 1) -> bool:
            k = 0.5 if r in (2.5, 1.5, 0.75) else 1.0  # on the middle of a cell, or where four meet
            cells = [(i, j) for j in range(y - 3, y + 5) for i in range(x - 3, x + 5) if math.hypot(i + 0.5 - x - k, j + 0.5 - y - k) <= r]
            if any(not (0 <= i < n and 0 <= j < n) or (i, j) in keep or far[j * n + i] < room for i, j in cells):
                return False
            for i, j in cells:
                self.c[j * n + i] = WALL if tall else LOW
            self.rocks.append([x + k, y + k, r, tall])
            solid(cells)
            return True
        for x, y in shoulders:
            if not put(x + 2, y + 2, 2.5, 1, 1):
                raise SystemExit(f"no room for the boulder at {x}, {y}")
        for x, y in ridge:
            put(x, y, 2.5, 1, 0)
        spots = sorted(((x, y) for y in range(n) for x in range(n) if (x, y) not in keep), key=lambda c: dice(*c))
        # the emptiest first; things only ever come closer, so what the heap says of a spot is out of date in one direction only
        empty = [(style(x, y)[0] - 9.0, i) for i, (x, y) in enumerate(spots)]
        heapq.heapify(empty)
        while empty:
            was, i = heapq.heappop(empty)
            x, y = spots[i]
            (cover, room, boulders), d = style(x, y), far[y * n + x]
            if cover - min(d, 9.0) > was:
                heapq.heappush(empty, (cover - min(d, 9.0), i))
                continue
            if d - 0.5 <= cover:
                break
            first = 0 if d > 7 else int(dice(x, y, 1) * min(3, len(boulders)))
            for r, tall in boulders[first:]:
                if put(x, y, r, tall, room + 1):
                    if twin:
                        k = 1 if r in (2.5, 1.5, 0.75) else 2
                        put(n - k - x, n - k - y, r, tall)
                    heapq.heappush(empty, (cover - min(far[y * n + x], 9.0), i))
                    break


def gaps(b) -> list:
    """The ways into a base: every gap in its outer wall, as [x, y, w, h] on the map."""
    plan, (ox, oy), out, seen = b["plan"], b["at"], [], set()
    h, w = len(plan), len(plan[0])

    def outside(x, y):
        return not (0 <= x < w and 0 <= y < h) or plan[y][x] == " " and (x, y) not in gate
    gate = {(x, y) for y in (0, h - 1) for x in range(w) if plan[y][x] == " " and "shop" in b}
    for y in range(h):
        for x in range(w):
            if (x, y) in seen or not (plan[y][x] == "=" or (x, y) in gate):
                continue
            for i, j, out_x, out_y in ((1, 0, 0, 1), (0, 1, 1, 0)):
                k = 0
                while x + i * k < w and y + j * k < h and (plan[y + j * k][x + i * k] == "=" or (x + i * k, y + j * k) in gate):
                    k += 1
                if k >= 4:
                    seen |= {(x + i * q, y + j * q) for q in range(k)}
                    if outside(x + out_x, y + out_y) or outside(x - out_x, y - out_y):
                        out.append([ox + x, oy + y, k if i else 1, k if j else 1])
    return out


def build() -> dict:
    s = Sheet()
    for b in BASES:
        s.base(b)
    for x, y in PADS:
        s.pad(x, y)
    s.rocks_between([d for b in BASES for d in gaps(b)] + [mirrored(pad, *way) for pad in PADS for way in WAYS])
    return {
        "id": ID, "name": "Cinder Basin", "size": N, "landscape": 28, "cells": pack(WALL if c == KERB else c for c in s.c),
        "kerbs": [[i % N, i // N] for i, c in enumerate(s.c) if c == KERB], "floors": pack(s.floor), "props": s.props,
        "rocks": s.rocks,
        "bases": [{"id": b["id"], "name": b["name"], "landmark": b["landmark"],
                   "mark": [b["at"][0] + b["mark"][0], b["at"][1] + b["mark"][1], *b["mark"][2:]], "x": b["at"][0], "y": b["at"][1], "w": len(b["plan"][0]),
                   "h": len(b["plan"]), "middle": [b["at"][0] + b["flag"][0], b["at"][1] + b["flag"][1]], "doors": gaps(b),
                   **({"workshop": [b["at"][0] + b["shop"][0], b["at"][1] + b["shop"][1]]} if "shop" in b else {})} for b in BASES],
        "safe": [[x, y, 12, 10] for x, y in PADS],
        "starts": [[x + 3 + 2 * i, y + 3.5 + 3 * j] for x, y in PADS for j in (0, 1) for i in range(4)],
        "places": [[b["at"][0] + b["flag"][0], b["at"][1] + b["flag"][1]] for b in BASES],
        # the map's own mode (siege_modes.py). teams.count 0: any number of them
        "mode": {"kind": "flags", "teams": {"max_size": 10, "count": 0}, "flags": 1, "hold_s": 60, "time_s": 1200,
                 "win": "hold all", "tiebreaks": ["flags", "longest"], "settings": {"unlock_s": 20, "late_s": 10, "carrier_top": 4.1}}}


def text() -> str:
    d = build()
    bad = problems(SiegeMap(d))
    if bad:
        raise SystemExit("\n".join(bad))
    return json.dumps(d, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    PAGE.mkdir(parents=True, exist_ok=True)
    made = text()
    # The page fetches its own copy, by its hash: a server of the release before sends its own map, so no file with a hash is ever deleted (tech N2).
    # The one without a hash is for pages of before 2027-01-03.
    for file in (FOLDER / MAPS[ID], PAGE / f"{ID}.json", PAGE / f"{ID}.{file_hash(made.encode())}.json"):
        file.write_text(made)
