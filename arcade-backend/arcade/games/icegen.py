"""Big Ice Shenanigans levels, generated from a seed (docs/arcade/ice-escape-design.md).

Owner: a map takes 3 to 5 minutes and has 30 to 100 twists and turns; the camera scrolls. Some parts are just walking
paths (bricks, grass, a festive snowy path); teleporters carry you to other parts of the map as part of the route;
milestones (brick pads) regroup the team.

The route is a self-avoiding walk on a coarse grid of cells, CS tiles each (a corridor 3 tiles wide and a snow bank 1
tile wide between neighbours). It comes in sections: each ends on a teleporter that sends you to the next section's
start pad. `generate` retries seeds until the estimated time and the turn count are inside the owner's limits.
"""
import random
from collections import deque

CS = 4  # tiles per coarse cell: a 3-tile corridor plus a 1-tile bank
UNITS = 32  # world units per tile (escape.T)
DIRS = [(1, 0), (0, 1), (-1, 0), (0, -1)]
# how fast you cross each surface (units/s; escape.py ICE_SPEED, FAST, WALK)
SPEED = {".": 210.0, "f": 346.5, "m": 210.0, "u": 210.0, "_": 150.0, "b": 150.0, "g": 150.0, "j": 150.0}
TURN_COST = 0.6  # seconds a turn costs (lining up, slowing for the corner)
MONSTER_COST = 2.0  # seconds waiting for a gap
TELEPORT_COST = 1.5  # re-aiming on the arrival pad
MIN_TIME, MAX_TIME = 180.0, 300.0  # owner: 3 to 5 minutes
MIN_TURNS, MAX_TURNS = 30, 100  # owner: 30 to 100 twists and turns
MIN_SCREENS = 20  # owner: a maze takes up about 20 screens; the camera follows you across it
SCREEN_TILES = (32, 19.2)  # one screen at play zoom (arcade-frontend escapeCamera.ts VIEW_TILES; 0.6 as tall as wide)
MILESTONE_EVERY = 50.0  # seconds of route between milestones
ICE_KINDS = ".fmu"
WALKS = "bgj"  # brick path, grass path, festive snowy path
# owner 2026-12-08: "ice shenanigans is almost entirely ice with a few breaks" (docs/arcade/ice-shenanigans.md "Audit"):
# along the shortest route S -> E at most 15% of the tiles are ground, with at least 2 walking breaks
GROUND = set("_SEKMTbgj")
MAX_GROUND_SHARE, MIN_BREAKS = 0.15, 2
MAX_WALK_CELLS = 4  # a walking path segment is at most this many cells, and a section has at most one


def _segments(free, used, start, want, rng, gw, gh):
    """A self-avoiding walk from `start` of about `want` cells: a list of (cells, direction)."""
    pos, segs, n, last = start, [], 0, None
    used.add(start)
    while n < want:
        options = [d for d in DIRS if last is None or (d[0] != -last[0] or d[1] != -last[1]) and d != last]
        rng.shuffle(options)
        moved = False
        for d in options:
            for length in sorted(range(2, 8), key=lambda k: (rng.random(), k))[:6]:
                cells = [(pos[0] + d[0] * k, pos[1] + d[1] * k) for k in range(1, length + 1)]
                if all(0 <= x < gw and 0 <= y < gh and (x, y) in free and (x, y) not in used for x, y in cells):
                    used.update(cells)
                    segs.append((cells, d))
                    pos, last, n, moved = cells[-1], d, n + length, True
                    break
            if moved:
                break
        if not moved:
            break  # boxed in: the section ends here (a teleporter takes over)
    return segs


def _pick_surfaces(segs, rng, hard):
    """A surface for each segment: mostly plain ice, some fast, mirror and black ice, and now and then a short walking
    path (at most one per section, at most MAX_WALK_CELLS cells)."""
    weights = [(".", 40), ("f", 8 + 6 * hard), ("m", 8 + 6 * hard), ("u", 5 + 4 * hard), ("b", 2), ("g", 2), ("j", 2)]
    kinds, total = [k for k, _ in weights], sum(w for _, w in weights)
    out, prev, walked = [], None, False
    for cells, _ in segs:
        while True:
            x, k = rng.random() * total, None
            for kind, w in weights:
                x -= w
                if x <= 0:
                    k = kind
                    break
            k = k or kinds[0]
            if k == "u" and len(cells) < 4:
                continue  # black ice only on long straights: nobody can turn on it
            if k in WALKS and (walked or len(cells) > MAX_WALK_CELLS):
                continue  # a few short breaks, not long walks
            if k == prev and k != ".":
                continue
            break
        walked = walked or k in WALKS
        out.append(k)
        prev = k
    return out


def _monsters(cs, d, k, rng, hard):
    """Monsters for one straight segment `cs` heading `d` on surface `k` (owner: wolves, goblins, trolls, centaurs)."""
    roll = rng.random()
    if roll > 0.25 + 0.35 * hard or len(cs) < 3:
        return []
    side = (0, 1) if d[0] else (1, 0)  # across the corridor
    mid = _centre(cs[len(cs) // 2])
    speed = lambda base: round(base * (0.85 + 0.3 * rng.random() + 0.3 * hard), 2)
    if k in WALKS:  # a troll guards the walking path; it winds up, then lunges at where you were
        # owner: "the troll on the grass in ice shenanigans is impossible. dial down the difficulty. its level 1 man":
        # on the gentle levels it stands to one side (the far lane is safe), reaches less, lunges slower, warns longer
        sp = speed(1.0)  # (the same draw as before, so the maps don't change)
        c = mid if hard >= 0.4 else (mid[0] - side[0], mid[1] - side[1])
        return [{"type": "guard", "c": list(c), "reach": round(1.4 + 1.1 * hard, 2), "size": 1.6,
                 "speed": round(sp * (0.6 + 0.4 * hard), 2), "windup": round(0.6 - 0.35 * hard, 2), "what": "a troll"}]
    if len(cs) >= 6 and k in ".fu" and rng.random() < 0.5:  # a centaur gallops up and down the middle of a long straight
        a, b = _centre(cs[1]), _centre(cs[-2])
        return [{"type": "charge", "a": list(a), "b": list(b), "rest": 1.0, "speed": speed(1.0), "what": "a centaur"}]
    if len(cs) >= 4 and rng.random() < 0.5:  # a goblin pack trots in single file along one side lane
        lane = rng.choice([-1, 1])
        a, b = _centre(cs[1]), _centre(cs[-2])
        path = [[a[0] + side[0] * lane, a[1] + side[1] * lane], [b[0] + side[0] * lane, b[1] + side[1] * lane]]
        return [{"type": "pack", "path": path, "n": 3, "gap": 0.9, "speed": speed(1.4), "what": "a goblin"}]
    cx, cy = mid  # an arctic wolf patrols across the corridor
    path = [[cx - side[0], cy - side[1]], [cx + side[0], cy + side[1]]]
    return [{"type": "patrol", "path": path, "speed": speed(1.0), "what": "an arctic wolf"}]


def _carve(grid, cell, ch):
    x0, y0 = 1 + cell[0] * CS, 1 + cell[1] * CS
    for y in range(y0, y0 + CS - 1):
        for x in range(x0, x0 + CS - 1):
            grid[y][x] = ch


def _carve_link(grid, a, b, ch):
    """The bank between two neighbouring cells of the route."""
    if a[0] != b[0]:
        x = max(a[0], b[0]) * CS
        for y in range(1 + a[1] * CS, a[1] * CS + CS):
            grid[y][x] = ch
    else:
        y = max(a[1], b[1]) * CS
        for x in range(1 + a[0] * CS, a[0] * CS + CS):
            grid[y][x] = ch


def _centre(cell):
    return 1 + cell[0] * CS + 1, 1 + cell[1] * CS + 1


def build(seed, name, hint, hard=0.0, gw=36, gh=24, sections=3, cells=270):
    """One attempt: a level dict, plus its stats {time, turns, cells}."""
    rng = random.Random(seed)
    free = {(x, y) for x in range(gw) for y in range(gh)}
    used: set = set()
    grid = [["#"] * (gw * CS + 1) for _ in range(gh * CS + 1)]
    route = []  # per section: list of (cell, surface) in order
    turns, teleports, enemies = 0, [], []
    start = (rng.randrange(1, 4), rng.randrange(1, gh - 1))
    per = cells // sections
    for s in range(sections):
        segs = _segments(free, used, start, per, rng, gw, gh)
        if not segs:
            return None
        surfs = _pick_surfaces(segs, rng, hard)
        turns += len(segs) - 1
        sec = [(start, "_")]
        for (cs, d), k in zip(segs, surfs):
            for i, c in enumerate(cs):
                corner = i == len(cs) - 1
                ch = "." if corner and k in "fu" else k
                sec.append((c, ch))
            enemies.extend(_monsters(cs, d, k, rng, hard))
        sec[-1] = (sec[-1][0], "_")  # the section ends on a pad (a teleporter, or the exit)
        route.append(sec)
        if s + 1 < sections:  # the next section starts far away, on a fresh pad
            spots = [c for c in free - used
                     if all((c[0] + dx, c[1] + dy) in free and (c[0] + dx, c[1] + dy) not in used for dx, dy in DIRS)]
            if not spots:
                return None
            end = sec[-1][0]
            spots.sort(key=lambda c: -(abs(c[0] - end[0]) + abs(c[1] - end[1])))
            start = rng.choice(spots[:max(1, len(spots) // 4)])
            teleports.append([list(_centre(end)), list(_centre(start))])
    # paint: cells, the banks between consecutive cells, then pads and markers
    t = 0.0
    since = 0.0
    milestones = []
    for si, sec in enumerate(route):
        for i, (c, ch) in enumerate(sec):
            _carve(grid, c, ch)
            if i:
                prev = sec[i - 1]
                _carve_link(grid, prev[0], c, ch if ch == prev[1] else (ch if ch not in "fu" else "."))
            dt = CS * UNITS / SPEED.get(ch, 210.0)
            t += dt
            since += dt
            if since >= MILESTONE_EVERY and 0 < i < len(sec) - 1 and ch not in "u":
                _carve(grid, c, "_")
                milestones.append(c)
                since = 0.0
    sx, sy = _centre(route[0][0][0])
    grid[sy][sx] = "S"
    grid[sy][sx + 1 if grid[sy][sx + 1] != "#" else sx - 1] = "K"  # spare skates on the start pad
    ex, ey = _centre(route[-1][-1][0])
    grid[ey][ex] = "E"
    for (fx, fy), _ in teleports:
        grid[fy][fx] = "T"
    for c in milestones:
        mx, my = _centre(c)
        grid[my][mx] = "M"
    # ripples (owner: the ice itself shaped in frozen rings round an epicenter, ice only; harder to read, same steering):
    # more on harder maps; freq is rings per tile
    ice_cells = [c for sec in route for c, _ in sec if grid[_centre(c)[1]][_centre(c)[0]] in ICE_KINDS]
    ripples = []
    for _ in range(min(4, 1 + round(hard * 3)) if ice_cells else 0):
        c = rng.choice(ice_cells)
        x, z = _centre(c)
        ripples.append({"x": x + .5, "z": z + .5, "amp": round(0.25 + 0.25 * rng.random(), 2),
                        "freq": round(0.4 + 0.5 * rng.random(), 2), "reach": round(5 + 4 * rng.random(), 1)})
    t += turns * TURN_COST + len(enemies) * MONSTER_COST + len(teleports) * TELEPORT_COST
    # crop to the route plus a 2-tile snow border (the walk rarely fills the whole grid; a smaller map scrolls less)
    rows_used = [r for r, row in enumerate(grid) if any(ch != "#" for ch in row)]
    cols_used = [c for c in range(len(grid[0])) if any(row[c] != "#" for row in grid)]
    r0, c0 = max(0, rows_used[0] - 2), max(0, cols_used[0] - 2)
    grid = [row[c0:cols_used[-1] + 3] for row in grid[r0:rows_used[-1] + 3]]
    teleports = [[[a[0] - c0, a[1] - r0], [b[0] - c0, b[1] - r0]] for a, b in teleports]
    for rp in ripples:
        rp["x"], rp["z"] = rp["x"] - c0, rp["z"] - r0
    for e in enemies:  # every tile position an enemy has, moved with the crop
        for key in ("path",):
            if key in e:
                e[key] = [[x - c0, y - r0] for x, y in e[key]]
        for key in ("c", "a", "b"):
            if key in e:
                e[key] = [e[key][0] - c0, e[key][1] - r0]
    level = {"name": name, "hint": hint, "death": "faceplanted in the snow", "map": ["".join(r) for r in grid],
             "enemies": enemies, "teleports": teleports, "ripples": ripples, "seed": seed}
    screens = len(grid[0]) * len(grid) / (SCREEN_TILES[0] * SCREEN_TILES[1])
    return level, {"time": round(t, 1), "turns": turns, "cells": sum(len(s) for s in route), "screens": round(screens, 1)}


def route_tiles(level):
    """The shortest tile route S -> E (4-neighbour, teleporters as edges), as a list of (col, row)."""
    m = level["map"]
    tp = {tuple(a): tuple(b) for a, b in level.get("teleports", [])}
    start = next((c, r) for r, row in enumerate(m) for c, ch in enumerate(row) if ch == "S")
    end = next((c, r) for r, row in enumerate(m) for c, ch in enumerate(row) if ch == "E")
    prev, q = {start: None}, deque([start])
    while q:
        c, r = q.popleft()
        if (c, r) == end:
            break
        for n in [(c + 1, r), (c - 1, r), (c, r + 1), (c, r - 1)] + ([tp[(c, r)]] if (c, r) in tp else []):
            if n not in prev and 0 <= n[1] < len(m) and 0 <= n[0] < len(m[n[1]]) and m[n[1]][n[0]] != "#":
                prev[n] = (c, r)
                q.append(n)
    out, at = [], end
    while at is not None:
        out.append(at)
        at = prev[at]
    return out[::-1]


def ground_survey(level):
    """(ground share along the route, walking breaks): breaks are runs of ground between ice, start and exit pads not
    counted."""
    m = level["map"]
    on = [m[r][c] in GROUND for c, r in route_tiles(level)]
    runs, inside = 0, False
    for i, g in enumerate(on):
        if g and not inside and 0 < i and not all(on[:i]):
            runs += 1
        inside = g
    if on and on[-1]:
        runs -= 1  # the run that ends on the exit pad
    return sum(on) / len(on), runs


def generate(seed, name, hint, hard=0.0, tries=25, first=0):
    """The first attempt from `seed` on (attempt `first`, `first + 1`, ...) that meets the owner's limits (3-5 minutes,
    30-100 turns, >= 20 screens, almost all ice: <= 15% ground along the route with >= 2 walking breaks).
    An attempt costs ~8 ms on the Mac, so 25 tries stay under 200 ms (tech S6a); levels.py passes each level's accepted
    attempt as `first`, so the shipped maps take one attempt."""
    for k in range(first, first + tries):
        rng = random.Random(seed * 7919 + k)
        got = build(seed * 7919 + k, name, hint, hard, cells=rng.randrange(200, 330))
        if got is None:
            continue
        level, st = got
        if MIN_TIME <= st["time"] <= MAX_TIME and MIN_TURNS <= st["turns"] <= MAX_TURNS \
                and st["screens"] >= MIN_SCREENS:
            share, breaks = ground_survey(level)
            walks = any(ch in row for row in level["map"] for ch in WALKS)  # "some parts are just walking paths"
            if share <= MAX_GROUND_SHARE and breaks >= MIN_BREAKS and walks:
                st.update(ground=round(share, 3), breaks=breaks)
                return level, st
    raise RuntimeError(f"icegen: no level for seed {seed} within the limits")
