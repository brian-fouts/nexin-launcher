"""Big Shroom World levels, generated from a seed (owner, 2026-12-08):

- "this isn't a 1-screen map. its a 20-screen size map that must scroll. same guidance as before. 3 minute minimum per
  level, 7 minute maximum"
- "the checkpoints are safe areas with bricks that no monsters can attack you on, just like area of ice escape"
- "the monsters need to have a much bigger path for level 1. they must walk clear off the path and give the player a
  long window to walk by. on later levels, it will be shorter in places"

The route is a self-avoiding walk on a coarse grid (icegen.py's cells: a 3-tile path and a 1-tile gap of void between
neighbours), all walking path. Every ~50 s of walking there's a 3 x 3 checkpoint pad (C: safe). Hazards sit on the
straights: mutants that walk across the path and far out into the void on both sides (on level 1 seven tiles past
each edge, slowly: a long window), archers volleying a marked spot, and on later levels troll flails, a necromancer's
haunt and a fire dragon. One magic shroom per level, always inside a hazard's reach.
"""
import random

from .icegen import CS, SCREEN_TILES, UNITS, _carve, _carve_link, _centre, _segments

WALK = 75.0  # Shroom World walks at half escape.WALK (owner: "half it")
MIN_TIME, MAX_TIME = 180.0, 420.0  # owner: 3 to 7 minutes
MIN_SCREENS = 20
CHECKPOINT_EVERY = 50.0  # seconds of walking between safe pads


def _hazard(cs, d, rng, hard):
    """The hazard for straight `cs` (heading `d`), and roughly how long it holds you up (s)."""
    side = (0, 1) if d[0] else (1, 0)  # across the path
    mid = _centre(cs[len(cs) // 2])
    kinds = ["cross", "volley"] + (["flail"] if hard >= 0.2 else []) + (["haunt"] if hard >= 0.45 else []) \
        + (["dragon"] if hard >= 0.65 else [])
    kind = kinds[int(rng.random() * len(kinds)) % len(kinds)]
    if kind == "cross":
        # owner: on level 1 they "walk clear off the path and give the player a long window"; shorter later
        off = round(7 - 5 * hard + rng.random())  # tiles past each edge of the path
        a = (mid[0] - side[0] * (1 + off), mid[1] - side[1] * (1 + off))
        b = (mid[0] + side[0] * (1 + off), mid[1] + side[1] * (1 + off))
        sp = round(0.7 + 0.6 * hard + 0.1 * rng.random(), 2)
        return {"type": "patrol", "path": [list(a), list(b)], "speed": sp, "off": off, "what": "a mutant"}, 2.0 + 2 * hard
    if kind == "volley":
        every = round(5.0 - 1.8 * hard + rng.random(), 1)
        return {"type": "boom", "c": list(mid), "radius": 1.2, "every": every, "fuse": round(2.0 - 0.8 * hard, 1),
                "what": "a volley of arrows"}, every / 2
    if kind == "flail":
        return {"type": "spin", "c": list(mid), "radius": 1.8, "arms": 1 + int(hard * 2.5), "balls": 2,
                "speed": round(0.45 + 0.5 * hard, 2), "dir": rng.choice((-1, 1)), "what": "a troll's flail"}, 3.0
    if kind == "haunt":
        c0 = (min(c[0] for c in cs) * CS + 1, min(c[1] for c in cs) * CS + 1)
        c1 = (max(c[0] for c in cs) * CS + 3, max(c[1] for c in cs) * CS + 3)
        return {"type": "chase", "zone": [c0[0], c0[1], c1[0], c1[1]], "speed": round(0.6 + 0.4 * hard, 2),
                "what": "a necromancer"}, 4.0
    every = round(4.5 - 1.2 * hard + rng.random(), 1)
    return {"type": "boom", "c": list(mid), "radius": 1.4, "every": every, "fuse": 1.4, "by": "fire-dragon",
            "what": "a dragon's fire"}, every / 2


WIDTHS = [(1, 0.6), (2, 0.28), (3, 0.12)]  # owner: "the path needs to narrow sometimes. it needs to be narrow far more often"


def _width(rng):
    x = rng.random()
    for w, p in WIDTHS:
        x -= p
        if x <= 0:
            return w
    return 1


def _brush(grid, x, y, w, ch="_"):
    """A w x w dab of path centred on tile (x, y) (w = 1, 2 or 3)."""
    lo = -(w // 2) if w != 2 else 0
    for dy in range(lo, lo + w):
        for dx in range(lo, lo + w):
            if 0 <= y + dy < len(grid) and 0 <= x + dx < len(grid[0]):
                grid[y + dy][x + dx] = ch


def _line(grid, a, b, w):
    """Paint a straight run of width w from tile a to tile b (same row or column)."""
    (ax, ay), (bx, by) = a, b
    sx, sy = (bx > ax) - (bx < ax), (by > ay) - (by < ay)
    x, y = ax, ay
    while True:
        _brush(grid, x, y, w)
        if (x, y) == (bx, by):
            break
        x, y = x + sx, y + sy


def build(seed, name, hint, hard=0.0, gw=48, gh=32, cells=260):
    """One attempt: a level dict plus its stats {time, cells, screens}."""
    rng = random.Random(seed)
    free = {(x, y) for x in range(gw) for y in range(gh)}
    used: set = set()
    grid = [["#"] * (gw * CS + 1) for _ in range(gh * CS + 1)]
    start = (rng.randrange(1, 4), rng.randrange(2, gh - 2))
    segs = _segments(free, used, start, cells, rng, gw, gh)
    if not segs:
        return None
    route = [start] + [c for cs, _ in segs for c in cs]
    hazards, wait = [], 0.0  # owner: "more obstacles": most straights get one, long ones two (never the first or last)
    chance = 0.8 + 0.2 * hard
    for i, (cs, d) in enumerate(segs):
        if not (0 < i < len(segs) - 1) or len(cs) < 2:
            continue
        parts = [cs[: len(cs) // 2], cs[len(cs) // 2:]] if len(cs) >= 6 else [cs]
        for part in parts:
            if len(part) >= 2 and rng.random() < chance:
                e, w = _hazard(part if len(part) >= 3 else cs, d, rng, hard)
                hazards.append((i, e))
                wait += w
    # paint the path (owner: "too regular ... just regular rectangles with a consistent predictable path"): mostly 1
    # tile wide, sometimes 2 or 3; the line wanders inside its lane, jogging sideways between cells; wide runs fray
    t, since, pads = 0.0, 0.0, []
    hazard_cells = {c for i, _ in hazards for c in segs[i][0]}
    hazard_mid = {tuple(e["c"]) for _, e in hazards if "c" in e}
    spots = [tuple(e["c"]) if "c" in e else tuple((a + b) // 2 for a, b in zip(*e["path"])) if "path" in e
             else ((e["zone"][0] + e["zone"][2]) // 2, (e["zone"][1] + e["zone"][3]) // 2) for _, e in hazards]
    near_hazard = lambda c: any(abs(_centre(c)[0] - x) + abs(_centre(c)[1] - y) < 6 for x, y in spots)  # pads keep clear
    offs = {}
    for i, c in enumerate(route):
        mx, my = _centre(c)
        hz = any((mx + dx, my + dy) in hazard_mid for dx in (-1, 0, 1) for dy in (-1, 0, 1))
        offs[c] = (0, 0) if i in (0, len(route) - 1) or hz else (rng.choice((-1, 0, 0, 1)), rng.choice((-1, 0, 0, 1)))
    run_w = 1
    for i, c in enumerate(route):
        if i % 3 == 0:
            run_w = _width(rng)
        mx, my = _centre(c)
        ox, oy = offs[c]
        p = (mx + ox, my + oy)
        _brush(grid, p[0], p[1], run_w)
        if i:
            q0 = _centre(route[i - 1])
            qx, qy = offs[route[i - 1]]
            q = (q0[0] + qx, q0[1] + qy)
            # from the last cell's point, along the way to the midpoint, across to this cell's line, then on to it
            if q[0] != p[0] and q[1] != p[1]:
                if abs(p[0] - q[0]) >= abs(p[1] - q[1]):  # mostly horizontal: jog in y halfway along
                    mid = (q[0] + p[0]) // 2
                    _line(grid, q, (mid, q[1]), run_w); _line(grid, (mid, q[1]), (mid, p[1]), run_w); _line(grid, (mid, p[1]), p, run_w)
                else:
                    mid = (q[1] + p[1]) // 2
                    _line(grid, q, (q[0], mid), run_w); _line(grid, (q[0], mid), (p[0], mid), run_w); _line(grid, (p[0], mid), p, run_w)
            else:
                _line(grid, q, p, run_w)
        if run_w == 3 and rng.random() < 0.5:  # a frayed edge on a wide run
            ex, ey = p[0] + rng.choice((-1, 1)), p[1] + rng.choice((-1, 1))
            if 0 <= ey < len(grid) and 0 <= ex < len(grid[0]):
                grid[ey][ex] = "#"
                _brush(grid, p[0], p[1], 1)
        for e_ in [e for _, e in hazards if "c" in e and tuple(e["c"]) == (mx, my)]:
            _brush(grid, mx, my, 1)  # a hazard's spot is always on the path
        dt = CS * UNITS / WALK
        t += dt
        since += dt
        if since >= CHECKPOINT_EVERY and 0 < i < len(route) - 2:
            pads.append(c)  # a safe pad is due: it wins, any hazard right next to it goes
            since = 0.0
            if near_hazard(c):
                keep = [(j, e) for (j, e), sp in zip(hazards, spots) if abs(_centre(c)[0] - sp[0]) + abs(_centre(c)[1] - sp[1]) >= 6]
                spots[:] = [sp for sp in spots if abs(_centre(c)[0] - sp[0]) + abs(_centre(c)[1] - sp[1]) >= 6]
                hazards[:] = keep
    if len(pads) < 2:
        return None  # at least two safe pads a level
    for c in pads:
        mx, my = _centre(c)
        ox, oy = offs[c]
        _brush(grid, mx + ox, my + oy, 3, "C")
    for c in (route[0], route[-1]):  # roomy start and exit pads
        _carve(grid, c, "_")
    sx, sy = _centre(route[0])
    grid[sy][sx] = "S"
    ex, ey = _centre(route[-1])
    grid[ey][ex] = "E"
    enemies = [e for _, e in hazards]
    void = lambda x, y: 0 <= y < len(grid) and 0 <= x < len(grid[0]) and grid[y][x] == "#"
    for e in enemies:  # a mutant's round ends out in the void on both sides, stopping short of any other stretch of path
        if e["type"] != "patrol":
            continue
        (ax, ay), (bx, by) = e["path"]
        mx, my = (ax + bx) // 2, (ay + by) // 2
        sx, sy = (1 if bx > ax else -1 if bx < ax else 0), (1 if by > ay else -1 if by < ay else 0)
        ends = []
        for d in (-1, 1):
            k = 1  # out from the path's middle to the first void tile (the path wanders and widens, so search)
            while k < 6 and not void(mx + d * sx * k, my + d * sy * k):
                k += 1
            if not void(mx + d * sx * k, my + d * sy * k):
                ends = None  # boxed in by other path: this mutant can't fit here
                break
            edge = k  # then on through the void, short of any other path
            while k < edge + e["off"] and void(mx + d * sx * (k + 1), my + d * sy * (k + 1)) and void(mx + d * sx * (k + 2), my + d * sy * (k + 2)):
                k += 1
            ends.append([mx + d * sx * k, my + d * sy * k])
        if ends is None:
            e["drop"] = True
            continue
        e["path"] = ends
        e["off"] = min(abs(ends[0][0] - mx) + abs(ends[0][1] - my), abs(ends[1][0] - mx) + abs(ends[1][1] - my)) - 1
        if e["off"] < round(4 - 2 * hard):  # it must walk clear off the path (level 1: at least 4 tiles out), or it goes
            e["drop"] = True
    enemies = [e for e in enemies if not e.get("drop")]
    hazards = [(i, e) for i, e in hazards if not e.get("drop")]
    # the one magic shroom: inside a hazard's reach, about two thirds of the way along
    risky = [(i, e) for i, e in hazards if e["type"] in ("boom", "patrol", "spin") and e.get("by") != "fire-dragon"]
    if not risky:
        return None
    i, e = min(risky, key=lambda ie: abs(ie[0] - len(segs) * 0.66))
    sc, sr = e["c"] if "c" in e else _centre(segs[i][0][len(segs[i][0]) // 2])
    if e["type"] == "spin":
        sc += 1  # under the swinging balls, not on the troll
    if grid[sr][sc] != "_":
        return None
    grid[sr][sc] = "o"
    t += wait + len(segs) * 0.3
    # crop to the route plus a 9-tile margin (mutants walk out into the void, archers stand there)
    rows_used = [r for r, row in enumerate(grid) if any(ch != "#" for ch in row)]
    cols_used = [c for c in range(len(grid[0])) if any(row[c] != "#" for row in grid)]
    r0, c0 = max(0, rows_used[0] - 9), max(0, cols_used[0] - 9)
    grid = [row[c0:cols_used[-1] + 10] for row in grid[r0:rows_used[-1] + 10]]
    for e in enemies:
        if "path" in e:
            e["path"] = [[x - c0, y - r0] for x, y in e["path"]]
        if "c" in e:
            e["c"] = [e["c"][0] - c0, e["c"][1] - r0]
        if "zone" in e:
            z = e["zone"]
            e["zone"] = [z[0] - c0, z[1] - r0, z[2] - c0, z[3] - r0]
    level = {"name": name, "hint": hint, "death": "fell off the path", "map": ["".join(r) for r in grid],
             "enemies": enemies, "seed": seed}
    screens = len(grid[0]) * len(grid) / (SCREEN_TILES[0] * SCREEN_TILES[1])
    return level, {"time": round(t, 1), "cells": len(route), "screens": screens}


def generate(seed, name, hint, hard=0.0, tries=1500):
    """The first attempt from `seed` on that meets the owner's limits (3-7 minutes, >= 20 screens)."""
    for k in range(tries):
        rng = random.Random(seed * 104729 + k)
        got = build(seed * 104729 + k, name, hint, hard, cells=rng.randrange(170, 300))
        if got is None:
            continue
        level, st = got
        if MIN_TIME + 30 <= st["time"] <= MAX_TIME - 60 and st["screens"] >= MIN_SCREENS:  # a margin inside 3-7 min
            return level, st
    raise RuntimeError(f"shroomgen: no level for seed {seed} within the limits")
