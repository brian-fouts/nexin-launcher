"""Build tower/data/map.json: the winding path, the river with bridges, lakes, trees, rocks, castle and spawn.

Run from tower-defense-backend/:  python -m tower.tools.make_map
Deterministic (fixed seed). Edit the control points below and re-run to reshape the map.
Coordinates: x east, z south; the map spans -HALF_X..HALF_X by -HALF_Z..HALF_Z: wide, to fill a 16:9 screen
(owner, 2026-11-29: the road should fill ~90% of the view). The camera looks from the south (castle side).
The control points below were drawn on a 320 x 320 square; STRETCH widens and flattens them, keeping the road's
length (45 s at monster speed) about the same.
"""
from __future__ import annotations

import json
import math
import random
from pathlib import Path as FsPath

from tower.geometry import catmull_rom, dist, dist_to_polyline, segment_intersection

OUT = FsPath(__file__).resolve().parent.parent / "data" / "map.json"
HALF_X, HALF_Z = 172.0, 118.0
STRETCH = (1.07, 0.68)
PATH_HALF_WIDTH = 7.0
RIVER_HALF_WIDTH = 8.0

# Serpentine like the old map (east, west, east, west, east, then home), with twists on every leg.
PATH_CONTROL = [
    (0, -150), (22, -134), (58, -122), (92, -132), (120, -122),
    (140, -108), (136, -90), (116, -80),
    (80, -73), (45, -88), (10, -78), (-25, -69), (-60, -85), (-95, -77), (-120, -82),
    (-140, -68), (-137, -47), (-117, -36),
    (-80, -29), (-45, -43), (-10, -33), (25, -24), (60, -41), (95, -33), (120, -37),
    (140, -23), (137, -2), (117, 10),
    (80, 17), (45, 1), (10, 12), (-25, 21), (-60, 5), (-95, 13), (-120, 9),
    (-140, 23), (-137, 44), (-117, 56),
    (-80, 63), (-45, 49), (-10, 58), (25, 67), (60, 51), (95, 58), (120, 63),
    (140, 78), (134, 98), (108, 106),
    (76, 101), (46, 112), (20, 108), (0, 116),
]
RIVER_CONTROL = [
    (-36, -168), (-52, -132), (-40, -102), (-58, -60), (-44, -18), (-63, 22), (-47, 52), (-70, 84), (-100, 108),
    (-116, 120),
]
LAKES = [(-120, 126, 26.0), (-138, 104, 14.0), (126, 136, 13.0)]
CASTLE = {"x": 0.0, "z": 136.0, "r": 17.0}
SPAWN = {"x": 0.0, "z": -150.0}


def _s(p):
    return (round(p[0] * STRETCH[0], 2), round(p[1] * STRETCH[1], 2))


PATH_CONTROL = [_s(p) for p in PATH_CONTROL]
RIVER_CONTROL = [_s(p) for p in RIVER_CONTROL[:-1]] + [_s((-150, 124))]
LAKES = [(*_s((x, z)), round(r * 0.8, 1)) for x, z, r in LAKES]
CASTLE = {"x": 0.0, "z": _s((0, 136))[1], "r": 17.0}
SPAWN = {"x": 0.0, "z": _s((0, -150))[1]}


def _water_dist(p, river):
    d = dist_to_polyline(p, river) - RIVER_HALF_WIDTH
    for lx, lz, lr in LAKES:
        d = min(d, dist(p, (lx, lz)) - lr)
    return d


def _bridges(path, river):
    out = []
    for i in range(len(path) - 1):
        for j in range(len(river) - 1):
            hit = segment_intersection(path[i], path[i + 1], river[j], river[j + 1])
            if not hit:
                continue
            pa = math.atan2(path[i + 1][1] - path[i][1], path[i + 1][0] - path[i][0])
            ra = math.atan2(river[j + 1][1] - river[j][1], river[j + 1][0] - river[j][0])
            cross = abs(math.sin(pa - ra)) or 0.3
            out.append({"x": round(hit[0], 2), "z": round(hit[1], 2), "angle": round(pa, 4),
                        "length": round(2 * RIVER_HALF_WIDTH / cross + 9, 2), "width": PATH_HALF_WIDTH * 2 + 3})
    return out


def build(seed: int = 7) -> dict:
    rng = random.Random(seed)
    path = catmull_rom(PATH_CONTROL, step=3.0)
    river = catmull_rom(RIVER_CONTROL, step=3.0)

    def clear(p, r, margin):
        return (abs(p[0]) < HALF_X - r and abs(p[1]) < HALF_Z - r
                and dist_to_polyline(p, path) > PATH_HALF_WIDTH + r + margin
                and _water_dist(p, river) > r + margin
                and dist(p, (CASTLE["x"], CASTLE["z"])) > CASTLE["r"] + r + 10
                and dist(p, (SPAWN["x"], SPAWN["z"])) > r + 16)

    trees: list = []

    def add_tree(p, r):
        if clear(p, r, 2.5) and all(dist(p, (t[0], t[1])) > r + t[2] + 0.6 for t in trees):
            kind = 0 if rng.random() < 0.55 else 1
            trees.append([round(p[0], 2), round(p[1], 2), round(r, 2), kind, round(rng.uniform(0.85, 1.25), 2)])

    # Forest band around the edges.
    for _ in range(2600):
        side = int(rng.random() * 4)
        t = rng.uniform(-HALF_X, HALF_X) if side < 2 else rng.uniform(-HALF_Z, HALF_Z)
        depth = rng.uniform(3, 14) ** 1.1
        p = [(t, -HALF_Z + depth), (t, HALF_Z - depth), (-HALF_X + depth, t), (HALF_X - depth, t)][side]
        add_tree(p, rng.uniform(2.4, 3.6))
    # Groves inside, leaving open meadows to build on.
    for _ in range(16):
        cx, cz = rng.uniform(-HALF_X + 25, HALF_X - 25), rng.uniform(-HALF_Z + 15, HALF_Z - 30)
        for _ in range(26):
            a, d = rng.uniform(0, math.tau), abs(rng.gauss(0, 7.5))
            add_tree((cx + math.cos(a) * d, cz + math.sin(a) * d), rng.uniform(2.2, 3.2))
    # Trees along the river banks.
    for _ in range(400):
        i = rng.randrange(len(river))
        n = rng.choice((-1, 1)) * rng.uniform(RIVER_HALF_WIDTH + 4, RIVER_HALF_WIDTH + 11)
        j = min(i + 1, len(river) - 1)
        tx, tz = river[j][0] - river[max(0, j - 1)][0], river[j][1] - river[max(0, j - 1)][1]
        tl = math.hypot(tx, tz) or 1
        add_tree((river[i][0] - tz / tl * n, river[i][1] + tx / tl * n), rng.uniform(2.2, 3.0))

    rocks: list = []
    for _ in range(900):
        if len(rocks) >= 70:
            break
        if rng.random() < 0.45:  # near water
            i = rng.randrange(len(river))
            p = (river[i][0] + rng.uniform(-16, 16), river[i][1] + rng.uniform(-16, 16))
        else:
            p = (rng.uniform(-HALF_X + 10, HALF_X - 10), rng.uniform(-HALF_Z + 10, HALF_Z - 10))
        r = rng.uniform(1.2, 3.2)
        if clear(p, r, 1.5) and all(dist(p, (t[0], t[1])) > r + t[2] + 0.5 for t in trees + rocks):
            rocks.append([round(p[0], 2), round(p[1], 2), round(r, 2)])

    return {
        "seed": seed,
        "bounds": {"minX": -HALF_X, "maxX": HALF_X, "minZ": -HALF_Z, "maxZ": HALF_Z},
        "path": {"halfWidth": PATH_HALF_WIDTH, "points": [list(p) for p in path]},
        "river": {"halfWidth": RIVER_HALF_WIDTH, "points": [list(p) for p in river]},
        "lakes": [list(l) for l in LAKES],
        "bridges": _bridges(path, river),
        "trees": trees,
        "rocks": rocks,
        "castle": CASTLE,
        "spawn": SPAWN,
    }


if __name__ == "__main__":
    data = build()
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(f"{OUT}: {len(data['path']['points'])} path points, {len(data['bridges'])} bridges, "
          f"{len(data['trees'])} trees, {len(data['rocks'])} rocks")
