"""Makes Nexin Siege's second map, The Diggings (Bug Hunt): `python -m arcade.tools.siege_map_diggings`. What each place is for: "The map" in
docs/arcade/nexin-siege-bug-hunt.md, section 9; its numbers: `python -m arcade.tools.siege_map_check the-diggings`.

Drawn in the letters of siege_map_basin.py. A causeway is a strip of grey floor over open ground; all open ground that is not near a doorway is
soft earth, so the rule to read is: on metal nothing comes up under you."""
import json
import math

from arcade.games.siege_map import FOLDER, file_hash, KERB, OPEN, PROPS, SILL, WAITING, WALL, SiegeMap, pack, problems
from arcade.tools.siege_map_basin import N, PAGE, Sheet

ID = "the-diggings"
# `doors`: the ways in from outside, x, y, w, h within the plan
BASES = [
    {"id": "camp", "name": "The Camp", "landmark": "the generator's stack", "mark": (9, 11, 4, 3), "at": (39, 72), "middle": (11, 4), "shop": (26.5, 6.5),
     "doors": [(8, 0, 6, 1), (0, 9, 1, 4), (24, 0, 6, 1)], "plan": [
        "########......########" "##......####",
        "#....................#" ";;;;;;;;;;;#",
        "#....................#" ";;;;;;;;;;;#",
        "#....................#" ";;;;;;;;;;;#",
        "#...##...............#" ";;;;;;;;;;;#",
        "#...##...............#" ";;;;;;;;;;;#",
        "#....................=" ";;;;;;;;;;;#",
        "#....................=" ";;;;;;;;;;;#",
        "#....................=" ";;;;;;;;;;;#",
        "=....................=" ";;;;;;;;;;;#",
        "=....................k" ";;;;;;;;;;;#",
        "=........####........#" ";;;;;;;;;;;#",
        "=........####...##...#" ";;;;;;;;;;;#",
        "k........####...##...#" "############",
        "#....................#" "            ",
        "#....................#" "            ",
        "#....................#" "            ",
        "###====########====###" "            "], "props": [
        ("crates", 6, 5), ("crates", 14, 3), ("barricrate", 1, 6), ("barricrate", 20, 2), ("crates", 15, 8), ("crates", 5, 9), ("crate", 4, 13), ("crates", 10, 15),
        ("rack", 23, 12), ("rack", 27, 12), ("console", 22, 1), ("tanks", 31, 3), ("generator", 30, 8)]},
    {"id": "west-nest", "name": "Fallen Crane", "landmark": "the crane that lies across the yard", "mark": (14, 10, 6, 2), "at": (2, 38), "middle": (12, 12),
     "core": (4, 7), "mouths": [(17, 5), (16, 17), (5, 18)], "doors": [(24, 8, 1, 6), (15, 23, 4, 1), (3, 23, 4, 1), (15, 0, 4, 1)], "plan": [
        "###############====######",
        "#.........#,,,,,,,,,,,,,#",
        "#.........#,,,,,,,,,,,,,#",
        "#.........=,,,,,,,,,,,,,#",
        "#.........=,,,,,,,,,,,,,#",
        "#.........=,,,,,,,,,,,,,#",
        "#.........=,,,,,,,,,,,,,#",
        "#.........k,,,,,,,,,,,,,#",
        "#.........#,,,,,,,,,,,,,,",
        "#.........#,,,,,,,,,,,,,,",
        "#.........#,,,######,,,,,",
        "#.........#,,,######,,,,,",
        "####......#,,,,,,,,,,,,,,",
        "####......#,,,,,,,,,,,,,,",
        "#.........#,,,,,,,,,,,,,#",
        "#.........#,,,,,,,,,,,,,#",
        "#.........=,,,,,,,,,,,,,#",
        "#.........=,,,,,,,,,,,,,#",
        "#.........=,,,,,,,,,,,,,#",
        "#.........=,,,,,,,,,,,,,#",
        "#.........k,,,,,,,,,,,,,#",
        "#.........#,,,,,,,,,,,,,#",
        "#.........#,,,,,,,,,,,,,#",
        "###====########====######"], "props": [
        ("crates", 14, 9), ("barricrate", 21, 3), ("crates", 14, 12), ("crates", 20, 16), ("barricrate", 12, 20), ("crates", 20, 20), ("crate", 13, 2),
        ("tanks", 1, 1), ("crates", 5, 3), ("crates", 7, 9), ("barricrate", 1, 15), ("crates", 7, 14), ("crate", 8, 21)]},
    {"id": "east-nest", "name": "Split Silo", "landmark": "the ore silo in two halves", "mark": (8, 15, 12, 4), "at": (73, 26), "middle": (13, 12),
     "core": (20, 4), "mouths": [(4, 20), (21, 20), (8, 5)], "doors": [(0, 13, 1, 6), (10, 23, 4, 1), (0, 3, 1, 4), (12, 0, 4, 1)], "plan": [
        "############====#########",
        "#;;;;;;;;;;;;;;;;;;;;;;;#",
        "#;;;;;;;;;;;;;;;;;;;;;;;#",
        "=;;;;;;;;;;;;;;;;;;;;;;;#",
        "=;;;;;;;;;;;;;;;;;;;;;;;#",
        "=;;;;;;;;;;;;;;;;;;;;;;;#",
        "=;;;;;;;;;;;;;;;;;;;;;;;#",
        "k;;;;;;;;;;;;;##;;;;;;;;#",
        "#;;;;;;;;;;;;;##;;;;;;;;#",
        "#;;;;;;;;;;;;;##;;;;;;;;#",
        "###====###########====###",
        "#......                 #",
        "#......                 #",
        ".......                 #",
        ".......                 #",
        "....... ####    ####    #",
        "....... ####    ####    #",
        "....... ####    ####    #",
        "....... ####    ####    #",
        "#                       #",
        "#                       #",
        "#                       #",
        "#                       #",
        "##########====###########"], "props": [
        ("crates", 8, 11), ("crates", 15, 11), ("barricrate", 7, 16), ("crates", 8, 22), ("crates", 16, 22), ("crates", 22, 11), ("crate", 1, 11),
        ("crates", 4, 2), ("crates", 10, 9), ("barricrate", 12, 5), ("tanks", 17, 1), ("crates", 22, 7), ("barricrate", 23, 1)]},
    {"id": "north-nest", "name": "Leaning Drill", "landmark": "the drill tower", "mark": (17, 16, 4, 4), "at": (31, 2), "middle": (13, 14),
     "core": (15, 3), "mouths": [(4, 5), (22, 5), (10, 9)], "doors": [(10, 23, 6, 1), (0, 13, 1, 6), (26, 14, 1, 4)], "plan": [
        "###########################",
        "#......#,,,,,,,,,,,#......#",
        "#......#,,,,,,,,,,,#......#",
        "#......=,,,,,,,,,,,#......#",
        "#......=,,,,,,,,,,,#......#",
        "#......=,,,,,,,,,,,#......#",
        "#......=,,,,,,,,,,,=......#",
        "#......k,,,,,,,,,,,=......#",
        "#......#,,,,,,,,,,,=......#",
        "#......#,,,,,,,,,,,=......#",
        "#......#,,,,,,,,,,,k......#",
        "#......#,,,,,,,,,,,#......#",
        "#......####====#####......#",
        "..........................#",
        "..........................=",
        "..........................=",
        ".................####.....=",
        ".................####.....=",
        ".................####.....k",
        "#................####.....#",
        "#.........................#",
        "#.........................#",
        "#.........................#",
        "##########......###########"], "props": [
        ("crates", 1, 10), ("barricrate", 6, 1), ("crates", 24, 10), ("barricrate", 20, 2), ("crates", 6, 15), ("crates", 4, 20), ("crates", 9, 19),
        ("crates", 17, 20), ("barricrate", 25, 20), ("crates", 8, 1), ("barricrate", 12, 5), ("crates", 15, 8), ("crate", 17, 5), ("crate", 16, 22)]},
    {"id": "wheelhouse", "name": "The Wheelhouse", "landmark": "the conveyor wheel", "mark": (8, 5, 6, 6), "at": (39, 38), "middle": (11, 12),
     "doors": [(4, 0, 4, 1), (14, 15, 4, 1), (0, 4, 1, 4), (21, 4, 1, 4)], "plan": [
        "####====##############",
        "#;;;;;;;;;;;;;;;;;;;;#",
        "#;;;;;;;;;;;;;;;;;;;;#",
        "#;;;;;;;;;;;;;;;;;;;;#",
        "=;;;;;;;;;;;;;;;;;;;;=",
        "=;;;;;;;;####;;;;;;;;=",
        "=;;;;;;;######;;;;;;;=",
        "=;;;;;;;######;;;;;;;=",
        "k;;;;;;;######;;;;;;;k",
        "#;;;;;;;######;;;;;;;#",
        "#;;;;;;;;####;;;;;;;;#",
        "#;;;;;;;;;;;;;;;;;;;;#",
        "#;;;;;;;;;;;;;;;;;;;;#",
        "#;;;;;;;;;;;;;;;;;;;;#",
        "#;;;;;;;;;;;;;;;;;;;;#",
        "##############====####"], "props": [
        ("crates", 11, 2), ("barricrate", 4, 5), ("tanks", 17, 9), ("crates", 2, 11), ("crates", 9, 13), ("rack", 16, 1), ("barricrate", 16, 6)]},
]
PAD = (42, 90, 16, 10)
EXITS = [(42, 94, 1, 4), (57, 94, 1, 4)]  # besides the two doorways into the yard
EDGE = [(k, x, y) for x in (42, 57) for k, y in (("barricrate", 90), ("barricrate", 92), ("barricrate", 98))]
# metal over the earth, x, y, w, h: the trunk, then to the west nest and on to the north nest, to the east nest, and into the workshop
CAUSEWAY = [(48, 62, 5, 10), (30, 62, 18, 5), (30, 29, 5, 33), (24, 29, 6, 5), (24, 15, 5, 14), (29, 15, 2, 5), (27, 47, 3, 5),
            (53, 62, 18, 5), (66, 39, 5, 23), (71, 39, 2, 5), (64, 67, 5, 5)]
HOLES = {"west": (21, 72), "north": (63, 57), "east": (77, 62)}
CRATES = {"west": (28.5, 47.65), "east": (71.5, 40.65), "north": (39.9, 27.5)}  # ammo: the middles, as the artist set them, just outside each nest's car gate
GENERATOR = (50, 81)  # the middle of its 4 x 3 m, in front of its stack
PILLARS = [(44, 68), (57, 68), (60, 60), (43, 58), (34, 70), (32, 80), (25, 76), (74, 68), (82, 66), (26, 66)]


def chain(*points) -> list:
    """Boulders shoulder to shoulder along this line."""
    out = []
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        k = max(1, round(math.dist((x0, y0), (x1, y1)) / 3.6))
        out += [(round(x0 + (x1 - x0) * i / k), round(y0 + (y1 - y0) * i / k)) for i in range(k + 1)]
    return list(dict.fromkeys(out))


# rows of boulders, every corner its own: a short hook in the north-west, loose boulders only in the north-east, a bent row further in in the
# south-west that one can walk behind, a flat one in the south-east. Nobody is shut out of a corner
ROWS = [chain((8, 16), (14, 11), (16, 2)), chain((9, 82), (16, 83), (21, 89)), chain((83, 88), (90, 91), (97, 90))]
RIDGE = [c for row in ROWS for c in row]
GEAR = [("crates", 37, 57), ("barricrate", 28, 54), ("crates", 72, 57), ("barricrate", 37, 33), ("barricrate", 37, 79), ("crates", 62, 88), ("tanks", 66, 89)]
NO_TWIN = [(65, 44), (65, 45), (92, 2), (91, 1), (91, 0), (90, 0), (94, 77), (93, 76), (95, 7), (94, 6), (98, 1), (99, 1), (81, 78), (90, 80), (98, 75),
           (0, 9), (1, 9), (0, 10), *((x, y) for x in range(4) for y in range(3, 8))]  # where a boulder would stand just as its twin does across the map, or shut a corner
FOOT = {"generator": (4, 3), "mouth": (2, 2), "core": (3, 3), "crate": (1, 1)}  # metres they will fill once the mode stands them there
HEAR = 4  # m from a doorway without soft earth (section 4)


def around(c, r):
    return [(x, y) for y in range(c[1] - r, c[1] + r + 1) for x in range(c[0] - r, c[0] + r + 1) if math.hypot(x - c[0], y - c[1]) <= r]


def earth(s, doors) -> bytes:
    """Open ground without a floor that can be reached and is no nearer than 4 m to a doorway or a way out of the camp's safe area."""
    steps = [(i, j) for x, y, w, h in doors for j in range(y, y + h) for i in range(x, x + w)] + [(i % N, i // N) for i, c in enumerate(s.c) if c == SILL]
    near = bytearray(N * N)
    for x, y in steps:
        for j in range(max(0, y - HEAR), min(N, y + HEAR + 1)):
            for i in range(max(0, x - HEAR), min(N, x + HEAR + 1)):
                near[j * N + i] |= math.hypot(i - x, j - y) < HEAR
    seen, q = {GENERATOR}, [GENERATOR]
    while q:
        x, y = q.pop()
        for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if c not in seen and 0 <= c[0] < N and 0 <= c[1] < N and s.c[c[1] * N + c[0]] in (OPEN, SILL):
                seen.add(c)
                q.append(c)
    return bytes((i % N, i // N) in seen and s.c[i] == OPEN and not s.floor[i] and not near[i] for i in range(N * N))


def build() -> dict:
    s, names, doors, clear = Sheet(), {"generator": GENERATOR}, [], []
    on = lambda b, p: [b["at"][0] + p[0], b["at"][1] + p[1]]  # noqa: E731
    for x, y, w, h in CAUSEWAY + [PAD]:
        for j in range(y, y + h):
            s.floor[j * N + x:j * N + x + w] = b"\1" * w
    for b in BASES:
        s.base(b)
        b_doors = [[*on(b, d), *d[2:]] for d in b["doors"]]
        doors += b_doors
        h, w = len(b["plan"]), len(b["plan"][0])
        if b["id"] != "camp":
            clear += [(x, y) for y in range(b["at"][1], b["at"][1] + h) for x in range(b["at"][0], b["at"][0] + w)]
            short = b["id"].split("-")[0]
            names.update({f"{short} mouth {i + 1}": on(b, p) for i, p in enumerate(b.get("mouths", ()))})
            if "core" in b:
                names[f"{short} core"] = on(b, b["core"])
    for kind, x, y in EDGE:
        s.prop(kind, x, y)
    for k, c in HOLES.items():
        names[f"{k} hole"] = c
        clear += around(c, 3)
    for k, c in CRATES.items():
        names[f"{k} crate"] = c
        clear += around([int(v) for v in c], 2)
    clear += NO_TWIN
    s.rocks_between(doors + [list(e) for e in EXITS], roads=[], gear=GEAR, shoulders=[], ridge=RIDGE, pillars=PILLARS, clear=clear, twin=False)
    return {
        "id": ID, "name": "The Diggings", "size": N, "landscape": 28, "cells": pack(WALL if c == KERB else c for c in s.c),
        "kerbs": [[i % N, i // N] for i, c in enumerate(s.c) if c == KERB], "floors": pack(s.floor), "earth": pack(earth(s, doors + [list(e) for e in EXITS])),
        "props": s.props, "rocks": s.rocks,
        "bases": [{"id": b["id"], "name": b["name"], "landmark": b["landmark"], "mark": [*on(b, b["mark"]), *b["mark"][2:]], "x": b["at"][0], "y": b["at"][1],
                   "w": len(b["plan"][0]), "h": len(b["plan"]), "middle": on(b, b["middle"]), "doors": [[*on(b, d), *d[2:]] for d in b["doors"]],
                   **({"workshop": on(b, b["shop"])} if "shop" in b else {})} for b in BASES],
        "safe": [list(PAD)], "starts": [[round(44.4 + 1.6 * i, 1), round(91.6 + 1.9 * j, 1)] for j in range(4) for i in range(8)],
        "places": [on(b, b["middle"]) for b in BASES], "names": {k: list(v) for k, v in names.items()},
        # read by the mode once it exists (step H1); `names` says where each thing is, `foot` how much room is kept for it
        "mode": {"kind": "hunt", "soldiers": 24, "nests": ["west", "east", "north"], "holes": list(HOLES), "pillars": [list(p) for p in PILLARS],
                 "foot": FOOT, "ready_s": 25, "time_s": 1200, "settings": {"threat": {"easy": 0.8, "normal": 1, "hard": 1.2}, "bots": "auto"}}}


def text() -> str:
    d = build()
    bad = problems(SiegeMap(d))
    if bad:
        raise SystemExit("\n".join(bad))
    return json.dumps(d, separators=(",", ":")) + "\n"


if __name__ == "__main__":
    made = text()
    for file in (FOLDER / WAITING[ID], PAGE / f"{ID}.json", PAGE / f"{ID}.{file_hash(made.encode())}.json"):
        file.write_text(made)
