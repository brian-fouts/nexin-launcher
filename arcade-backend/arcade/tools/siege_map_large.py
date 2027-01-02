"""Makes the large Cinder Basin, 200 x 200 m (docs/arcade/nexin-siege.md "The larger map", step 7c):
`python -m arcade.tools.siege_map_large`. No player is offered it before 7c (siege_map.COMING).

The owner: "there shouldn't be any symetry in the map design". Nothing here is laid down twice, turned or mirrored, and inside Keystone every side
is another kind of place. The letters are those of siege_map_basin.py; the rocks are placed by its rule, each landscape with its own stones.

For steps 7b and 7c the file carries `minerals`, cells where a mineral place has its middle, and `starts`, the landing points under the
dropship's pit (`safe_areas` is false); each base with a `workshop` has one. test_siege_large.py holds the map to the designer's numbers."""
import json
import math

from arcade.games.siege_map import COMING, FOLDER, KERB, LOW, OPEN, WALL, SiegeMap, file_hash, pack, problems
from arcade.tools import siege_map_basin as basin
from arcade.tools.siege_map_basin import PAGE, Sheet, dice, gaps, to_line
from arcade.tools.siege_map_check import Check

ID, N = "cinder-basin-200", 200
OLD = {b["id"]: b for b in basin.BASES}


def grown(id_: str, at: tuple, plan: list, **more) -> dict:
    """One of the five bases of the small map, in its new place and with this plan."""
    return {**OLD[id_], "at": at, "plan": plan, **more}


CISTERN = OLD["west"]["plan"]
CISTERN = ["##########" + CISTERN[0][10:], *CISTERN[1:], *["#...............#       "] * 5, *["#...............=       "] * 4, "#...............k       ",
           *["#...............#       "] * 3, "####......#######       "]  # with a yard in front of its bay
BASES = [
    # west a long hall, north a gallery, north-east a store, east a hall with the gate, south a gallery and the annex; the vault is an L
    grown("centre", (89, 82), [
        "##########====###########====#####",
        "#;;;;;;;;=,,,,,,,,,#,,,,,,,,,,,,,#",
        "#;;;;;;;;=,,,,,,,,,=,,,,,,,,,,,,,#",
        "#;;;;;;;;=,,,,,,,,,=,,,,,,,,,,,,,#",
        "#;;;;;;;;=,,,,,,,,,=,,,,,,,,,,,,,#",
        "#;;;;;;;;k,,,,,,,,,=,,,,,,,,,,,,,#",
        "#;;;;;;;;#,,,,,,,,,k,,,,,,,,,,,,,#",
        "#;;;;;;;;#####====##,,,,,,,,,,,,,#",
        "#;;;;;;;;#.........#,,,,,,,,,,,,,#",
        "#;;;;;;;;=.........#,,,,,,,,,,,,,#",
        "=;;;;;;;;=...##....#,,,,,,,,,,,,,#",
        "=;;;;;;;;=...##....#,,,,,,,,,,,,,#",
        "=;;;;;;;;=...##....#====####====##",
        "=;;;;;;;;k...##.........#;;;;;;;;#",
        "k;;;;;;;;#...##....##...=;;;;;;;;#",
        "#;;;;;;;;#.........##...=;;;;;;;;=",
        "#;;;;;;;;#.........##...=;;;;;;;;=",
        "###====###.........##...=;;;;;;;;=",
        "#;;;;;;;;#..............k;;;;;;;;=",
        "#;;;;;;;;#..............#;;;;;;;;k",
        "#;;;;;;;;#====###########;;;;;;;;#",
        "#;;;;;;;;=,,,,,,,,,,,,,,=;;;;;;;;#",
        "#;;;;;;;;=,,,,,,,,,,,,,,=;;;;;;;;#",
        "#;;;;;;;;=,,,,,,,,,,,,,,=;;;;;;;;#",
        "#;;;;;;;;=,,,,,,,,,,,,,,=;;;;;;;;#",
        "#;;;;;;;;k,,,,,,,,,,,,,,k;;;;;;;;#",
        "###############====#######====####",
        "                     #;;;;;;;;;;;#",
        "                     #;;;;;;;;;;;#",
        "                     =;;;;;;;;;;;#",
        "                     =;;;;;;;;;;;#",
        "                     =;;;;;;;;;;;#",
        "                     =;;;;;;;;;;;#",
        "                     k;;;;;;;;;;;#",
        "                     #############",
    ], mark=(13, 10, 8, 8), props=[
        ("tanks", 6, 6), ("barricrate", 1, 8), ("crates", 4, 12), ("crate", 2, 3), ("rack", 2, 24), ("crates", 6, 20), ("console", 15, 1), ("crates", 11, 4),
        ("generator", 28, 9), ("crates", 22, 3), ("barricrate", 25, 6), ("crate", 30, 2), ("tanks", 21, 9), ("generator", 29, 21), ("barricrate", 28, 15),
        ("crates", 30, 18), ("crates", 12, 23), ("rack", 20, 24), ("crates", 10, 16), ("crate", 17, 10), ("crates", 16, 18), ("crate", 23, 19), ("crates", 24, 29),
        ("tanks", 30, 31), ("crate", 28, 28)]),
    grown("west", (43, 10), CISTERN, props=[*OLD["west"]["props"], ("crates", 6, 25), ("barricrate", 11, 28)]),
    grown("east", (170, 148), OLD["east"]["plan"]),
    # its west wing begins further south than the east one and ends sooner
    grown("north", (105, 13), [
        "                 ##====###",
        "                 #,,,,,,,#",
        "###====##        #,,,,,,,#",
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
        "###====##        #,,,,,,,#",
        "                 #,,,,,,,#",
        "                 #,,,,,,,#",
        "                 #,,,,,,,#",
        "                 #,,,,,,,#",
        "                 #,,,,,,,#",
        "                 #,,,,,,,#",
        "                 #,,,,,,,#",
        "                 ##====###",
    ]),
    grown("south", (126, 140), OLD["south"]["plan"]),
    {"id": "warren", "name": "The Warren", "at": (11, 94), "flag": (21, 21), "doors": [[18, 94, 5, 1], [47, 101, 1, 4], [47, 113, 1, 4], [30, 130, 5, 1], [11, 119, 1, 4]], "plan": [
        "      #=====#########################",
        "      #,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#",
        "      #,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#",
        "      #,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#",
        "      #,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#",
        "      #,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#",
        "#######,,,,,#######,,,,,#,,,,,,,,,,,#",
        "#,,,,,,,,,,,#,,,,,,,,,,,#,,,,,,,,,,,=",
        "#,,,,,,,,,,,#,,,,,,,,,,,#,,,,,,,,,,,=",
        "#,,,,,,,,,,,#,,,,,,,,,,,#,,,,,,,,,,,=",
        "#,,,,,,,,,,,#,,,,,,,,,,,#,,,,,,,,,,,=",
        "#,,,,,,,,,,,#,,,,,,,,,,,#,,,,,,,,,,,k",
        "#,,,,,,,,,,,#,,,,,#############,,,,,#",
        "#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#,,,,,#",
        "#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#,,,,,#",
        "#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#,,,,,#",
        "#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#,,,,,#",
        "#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#,,,,,#",
        "#,,,,,#############,,,,,,,,,,,#,,,,,#",
        "#,,,,,#,,,,,,,,,,,#,,,,,,,,,,,,,,,,,=",
        "#,,,,,#,,,,,,,,,,,#,,,,,,,,,,,,,,,,,=",
        "#,,,,,#,,,,,,,,,,,#,,,,,,,,,,,,,,,,,=",
        "#,,,,,#,,,,,,,,,,,#,,,,,,,,,,,,,,,,,=",
        "#,,,,,#,,,,,,,,,,,#,,,,,,,,,,,,,,,,,k",
        "#,,,,,#,,,,,#,,,,,#######,,,,,#######",
        "=,,,,,,,,,,,#,,,,,,,,,,,,,,,,,#      ",
        "=,,,,,,,,,,,#,,,,,,,,,,,,,,,,,#      ",
        "=,,,,,,,,,,,#,,,,,,,,,,,,,,,,,#      ",
        "=,,,,,,,,,,,#,,,,,,,,,,,,,,,,,#      ",
        "k,,,,,,,,,,,#,,,,,,,,,,,,,,,,,#      ",
        "#######,,,,,#,,,,,,,,,,,#######      ",
        "      #,,,,,,,,,,,,,,,,,#            ",
        "      #,,,,,,,,,,,,,,,,,#            ",
        "      #,,,,,,,,,,,,,,,,,#            ",
        "      #,,,,,,,,,,,,,,,,,#            ",
        "      #,,,,,,,,,,,,,,,,,#            ",
        "      #############=====#            ",
    ], "props": [("crates", 20, 2), ("barricrate", 2, 20), ("crate", 14, 14), ("crates", 32, 9), ("crate", 27, 26), ("crates", 8, 33)]},
    {"id": "toll", "name": "Toll Gate", "at": (154, 92), "flag": (7, 4), "doors": [[154, 93, 1, 6], [167, 93, 1, 6], [156, 100, 4, 1]], "plan": [
        "##############",
        "..............",
        "..............",
        "..............",
        "..............",
        "..............",
        "..............",
        "#............#",
        "##====########",
    ], "props": [("console", 1, 7), ("crates", 10, 7)]},
    {"id": "pump", "name": "Pump House", "at": (54, 78), "flag": (3, 7), "plan": [
        "####====#",
        "#;;;;;;;#",
        "#;;;;;;;#",
        "#;;##;;;=",
        "#;;##;;;=",
        "#;;##;;;=",
        "#;;;;;;;=",
        "#;;;;;;;k",
        "#;;;;####",
        "#;;;;#   ",
        "=;;;;#   ",
        "=;;;;#   ",
        "=;;;;#   ",
        "=;;;;#   ",
        "k;;;;#   ",
        "######   ",
    ], "props": [("tanks", 5, 1), ("crate", 1, 7)]},
    {"id": "store", "name": "Long Store", "at": (12, 58), "flag": (10, 2), "plan": [
        "#####====#############",
        "#....................=",
        "#....................=",
        "#....................=",
        "#....................=",
        "#....................k",
        "#....................#",
        "##====##########====##",
    ], "props": [("rack", 3, 3), ("rack", 8, 3), ("crates", 17, 5)]},
    {"id": "weigh", "name": "Weighbridge", "at": (40, 150), "flag": (9, 4), "doors": [[46, 150, 4, 1], [52, 152, 1, 4], [40, 158, 4, 1]], "plan": [
        "######====###",
        "#;;;;;;;;;;;#",
        "#;;;;;;;;;;;=",
        "#;;;####;;;;=",
        "#;;;;;;#;;;;=",
        "#;;;;;;#;;;;=",
        ";;;;;;;;;;;;k",
        ";;;;;;;;;;;;#",
        ";;;;#########",
    ], "props": [("crates", 2, 2), ("crate", 9, 6)]},
    {"id": "cable", "name": "Cable House", "at": (170, 8), "flag": (9, 5), "plan": [
        "#########====##",
        "#.............#",
        "#...####......=",
        "#.............=",
        "#.............=",
        "=.............=",
        "=.............k",
        "=.............#",
        "=.............#",
        "k.............#",
        "###############",
    ], "props": [("generator", 5, 6), ("crates", 11, 8)]},
    {"id": "drill", "name": "Drill Shed", "at": (44, 172), "flag": (7, 2), "plan": [
        "##====#########",
        "#;;;;;;;;;;;;;#",
        "#;;;;;;;;;;;;;=",
        "#;;;;;;;;;;;;;=",
        "#;;;;#####;;;;=",
        "#;;;;#   #;;;;=",
        "#;;;;#   #;;;;k",
        "#;;;;#   #;;;;#",
        "#====#   #;;;;#",
        "         #;;;;#",
        "         #====#",
    ], "props": [("barricrate", 1, 2), ("crates", 8, 1), ("crate", 10, 8)]},
    {"id": "mess", "name": "Mess Hall", "at": (104, 170), "flag": (4, 4), "plan": [
        "####====########",
        "#,,,,,,,#,,,,,,#",
        "#,,,,,,,#,,,,,,#",
        "=,,,,,,,=,,,,,,#",
        "=,,,,,,,=,,,,,,#",
        "=,,,,,,,=,,,,,,=",
        "=,,,,,,,=,,,,,,=",
        "k,,,,,,,k,,,,,,=",
        "#,,,,,,,#,,,,,,=",
        "#,,,,,,,#,,,,,,k",
        "################",
    ], "props": [("console", 3, 8), ("crates", 5, 3)]},
    {"id": "quarters", "name": "Quarters", "at": (14, 172), "flag": (7, 5), "plan": [
        "#====#######",
        "#..........#",
        "#..........#",
        "#...##.....=",
        "#...##.....=",
        "#...#......=",
        "#..........=",
        "#..........k",
        "#####......#",
        "    #......#",
        "    #......#",
        "    ##====##",
    ], "props": [("barricrate", 1, 5)]},
    {"id": "hide", "name": "The Hide", "at": (186, 76), "flag": (3, 4), "plan": [
        "#====###",
        "#,,,,,,#",
        "=,,,,,,#",
        "=,,,,,,#",
        "=,,,,,,#",
        "=,,,,,,#",
        "k,,,,,,#",
        "###====#",
    ], "props": [("crates", 4, 2)]},
]
# what is left of other buildings: a few walls to throw a grenade off, each once
RUINS = [
    ((16, 10), ["##   ", "#.   ", "#.   ", "#####", "   .."]),
    ((138, 70), ["#######", "#...   ", "#...   ", "#      ", "#      "]),
    ((70, 50), ["    ##########", "          ...#", "          ...#"]),
    ((188, 122), ["#####    ", "...#.    ", "   #.....", "   ######"]),
    ((180, 52), ["    #", "  ..#", "  ..#", "#####", "#....", "#...."]),
    ((134, 90), ["#     ", "#..   ", "####  ", "  .#  ", "  .#  "]),
    ((4, 42), ["########", "    ...#", "       #", "       #", "       #", "       #"]),
    ((144, 104), ["#   ", "#.. ", "#.. ", "####", "  ..", "  .."]),
    ((150, 6), ["#         ", "#..       ", "##########"]),
    ((76, 94), ["######", "#..   ", "#..   "]),
    ((98, 138), ["       #", "     ..#", "     ..#", "########"]),
    ((6, 142), ["####   ", "...#   ", "...####", "   ...."]),
    ((148, 186), ["  #", " .#", " .#", "###"]),
]
MINERALS = [(154, 52), (83, 56), (35, 112), (144, 119), (89, 164)]  # the third is inside the Warren
# two low rocks beside each of those outside, on two sides: (mineral place, where four cells meet)
LOW_ROCKS = [(149, 53), (158, 49), (78, 55), (86, 60), (149, 119), (139, 117), (85, 161), (94, 165)]
ROADS = [[(50, 44), (55, 57), (70, 68), (85.5, 77.5), (126, 78), (127, 100), (126, 123.5), (113, 127), (112, 146), (121, 167), (152, 173), (178, 178), (187.5, 168),
          (187.5, 148), (186, 130), (181, 108), (168, 96), (154, 96), (142, 88), (126, 80)],
         [(106, 77.5), (98, 58), (97, 40), (84, 28), (83, 4)], [(85.5, 77.5), (84, 112), (75, 134), (70, 160), (66, 190)]]
# lines of sight for a sniper, each in its own corner and its own direction; nothing tall stands in them
LANES = {"the Long Glass": ((136, 8), (196, 62)), "the western slope": ((8, 88), (66, 64)), "the Flats": ((164, 110), (156, 180))}
GEAR = [("tanks", 38, 66), ("barricrate", 140, 80), ("crates", 92, 188)]
LANDINGS, APART = 150, 4.0  # so many at most, m from each other


def chain(*points) -> list:
    """Boulders shoulder to shoulder along this line."""
    out = []
    for a, b in zip(points, points[1:]):
        k = max(1, round(math.dist(a, b) / 3.6))
        out += [(round(a[0] + (b[0] - a[0]) * i / k), round(a[1] + (b[1] - a[1]) * i / k)) for i in range(k + 1)]
    return out


ROWS = [chain((2, 32), (18, 28), (32, 35)), chain((140, 58), (132, 50), (135, 44)), chain((188, 112), (198, 104)), chain((6, 146), (18, 152), (28, 145)),
        chain((134, 178), (140, 184), (137, 194)), chain((98, 130), (91, 138)), chain((178, 64), (171, 72), (174, 82)), chain((114, 48), (118, 55)),
        chain((60, 104), (66, 112))]
SCREENS = [(75, 61), (73, 57), (83, 67), (99, 166), (97, 158), (80, 160), (80, 170), (147, 128)]  # tall stones that hide the mineral places from far off


def lane(x: float, y: float) -> float:
    """Metres to the nearest lane."""
    return min(to_line(x, y, *ends) for ends in LANES.values())


def style(x: int, y: int) -> tuple:
    """What the ground is like here: (cover no further than, room between two things, boulders)."""
    if lane(x + 0.5, y + 0.5) < 4.5:
        return 4.2, 3.0, [(1.1, 0), (0.75, 0)]  # only low stones
    if x > 136 and y < 62:
        return 4.6, 3.0, [(1.5, 1), (2.1, 1), (1.5, 1), (1.1, 0)]
    if to_line(x, y, (178, 106), (186, 134)) < 13 or to_line(x, y, (150, 180), (178, 186)) < 11:
        return 4.3, 4.0, [(2.1, 1), (2.1, 1), (0.75, 0)]  # the Flats: wide, for cars
    if x > 120 and y > 124:
        return 4.4, 3.0, [(1.5, 1), (1.5, 1), (1.5, 1), (2.1, 1), (0.75, 0)]  # the Needles
    if x < 100 and y > 136:
        return 4.8, 3.5, [(2.1, 1), (2.5, 1), (2.1, 1), (1.1, 0)]
    if x < 50 and y < 94:
        return 4.5, 3.0, [(1.5, 1), (2.1, 1), (2.1, 1), (0.75, 0)]
    return 4.5, 3.0, [(2.1, 1), (1.5, 1), (2.1, 1), (1.5, 1), (1.1, 0)]


def doors(b: dict) -> list:
    return b.get("doors") or gaps(b)


def ruin(s: Sheet, at: tuple, plan: list) -> None:
    for y, row in enumerate(plan):
        for x, ch in enumerate(row):
            i = (at[1] + y) * s.n + at[0] + x
            if s.c[i] != OPEN or s.floor[i]:
                raise SystemExit(f"no room for the ruin at {at}")
            if ch != " ":
                s.floor[i] = 1
                s.c[i] = WALL if ch == "#" else OPEN


def low_rock(s: Sheet, x: int, y: int) -> None:
    for j in range(y - 2, y + 2):
        for i in range(x - 2, x + 2):
            if math.hypot(i + 0.5 - x, j + 0.5 - y) <= 1.1:
                if s.c[j * s.n + i] != OPEN:
                    raise SystemExit(f"no room for the low rock at {x}, {y}")
                s.c[j * s.n + i] = LOW
    s.rocks.append([float(x), float(y), 1.1, 0])


def landings(m: SiegeMap) -> list:
    """Where the dropship's pit leads to: 30 to 75 m from the flag in the centre, in the open, near cover, near something to do, and never on a road,
    in a sniper's lane or at a mineral place. Spread as evenly as the ground allows."""
    c, (kx, ky) = Check(m), m.places[0]
    roads = [ends for r in ROADS for ends in zip(r, r[1:])]
    to_mineral = [c.spread(p) for p in MINERALS]
    near = [(b["x"] - 1, b["y"] - 1, b["x"] + b["w"] + 1, b["y"] + b["h"] + 1) for b in m.bases]
    ok = []
    for x, y in c.free:
        if (30 <= math.hypot(x + 0.5 - kx, y + 0.5 - ky) <= 75 and not m.floor_at(x, y) and c.cover[y * N + x] <= 6
                and not any(x0 <= x < x1 and y0 <= y < y1 for x0, y0, x1, y1 in near) and min(math.dist((x, y), p) for p in MINERALS) >= 20
                and min(d[y * N + x] for d in to_mineral) <= 50 and lane(x + 0.5, y + 0.5) >= 7 and min(to_line(x + 0.5, y + 0.5, *r) for r in roads) >= 4
                and all(m.at(x + i, y + j) == OPEN for i in (-1, 0, 1) for j in (-1, 0, 1))):
            ok.append((x, y))
    ok.sort(key=lambda p: dice(*p))
    out = [ok[0]]
    far = {p: math.dist(p, ok[0]) for p in ok}
    while len(out) < LANDINGS:
        p = max(far, key=far.get)
        if far[p] < APART:
            break
        out.append(p)
        for q in far:
            far[q] = min(far[q], math.dist(p, q))
    return [[x + 0.5, y + 0.5] for x, y in out]


def build() -> dict:
    s = Sheet(N)
    for b in BASES:
        s.base(b)
    for at, plan in RUINS:
        ruin(s, at, plan)
    for x, y in LOW_ROCKS:
        low_rock(s, x, y)
    clear = [(i, j) for k, (x, y) in enumerate(MINERALS) for i in range(x - 4, x + 5) for j in range(y - 4, y + 5) if math.hypot(i - x, j - y) <= (2 if k == 2 else 3)]
    clear += [(b["at"][0] + x, b["at"][1] + y) for b in BASES for y, row in enumerate(b["plan"]) for x, ch in enumerate(row) if ch != " "]
    ridge = [p for p in [*(p for row in ROWS for p in row), *SCREENS] if lane(p[0] + 0.5, p[1] + 0.5) >= 6]
    s.rocks_between([d for b in BASES for d in doors(b)], roads=ROADS, gear=GEAR, shoulders=[], ridge=ridge, clear=clear, twin=False, style=style)

    def on(b, p):
        return [b["at"][0] + p[0], b["at"][1] + p[1]]
    d = {
        "id": ID, "name": "Cinder Basin", "size": N, "landscape": 28, "safe_areas": False, "cells": pack(WALL if c == KERB else c for c in s.c),
        "kerbs": [[i % N, i // N] for i, c in enumerate(s.c) if c == KERB], "floors": pack(s.floor), "props": s.props, "rocks": s.rocks,
        "roads": [[list(p) for p in r] for r in ROADS],  # where people find their way and cars drive: drawn, no rule of it
        "bases": [{"id": b["id"], "name": b["name"], **({"landmark": b["landmark"], "mark": [*on(b, b["mark"]), *b["mark"][2:]]} if "mark" in b else {}),
                   "x": b["at"][0], "y": b["at"][1], "w": len(b["plan"][0]), "h": len(b["plan"]), "middle": on(b, b["flag"]), "doors": doors(b),
                   **({"workshop": on(b, b["shop"])} if "shop" in b else {})} for b in BASES],
        "safe": [], "starts": [], "places": [on(b, b["flag"]) for b in BASES[:5]], "minerals": [list(p) for p in MINERALS],
        "mode": json.loads(json.dumps(basin.build()["mode"]))}
    d["starts"] = landings(SiegeMap(d))
    return d


def text() -> str:
    d = build()
    bad = problems(SiegeMap(d))
    if bad:
        raise SystemExit("\n".join(bad))
    return json.dumps(d, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    made = text()
    for old in PAGE.glob(f"{ID}.*.json"):  # nobody has been sent these yet; from 7c on they stay (tech N2)
        old.unlink()
    for file in (FOLDER / COMING[ID], PAGE / f"{ID}.json", PAGE / f"{ID}.{file_hash(made.encode())}.json"):
        file.write_text(made)
