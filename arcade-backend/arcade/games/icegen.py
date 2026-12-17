"""Big Ice Shenanigans levels, generated from a seed (docs/arcade/ice-escape-design.md).

Owner: a map takes 3 to 5 minutes and has 30 to 100 twists and turns; the camera scrolls. Some parts are just walking
paths (bricks, grass, a festive snowy path); teleporters carry you to other parts of the map as part of the route;
milestones (brick pads) regroup the team.

The route is a self-avoiding walk on a coarse grid of cells, CS tiles each (a corridor 3 tiles wide and a snow bank 1
tile wide between neighbours). It comes in sections: each ends on a teleporter that sends you to the next section's
start pad. `generate` retries seeds until the estimated time and the turn count are inside the owner's limits.
"""
import math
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

# Per-level knobs (plan 2026-12-11 step 4, docs/arcade/ice-shenanigans.md "Brief: step 1"). The defaults are the
# generator every level used before; GENTLE is level 1 (Bunny Slope): owner "level 1 needs to be significantly easier..
# wider lanes, fewer obstacles, NO SPECIAL ICE!!! monsters should patrol slower on a much bigger range".
# Brief 2026-12-17 (plan docs/feedback-2026-12-17.md steps 10/15; tps 446dbf94 "when you introduce something new, it
# should be easy at first (eg. big lake ...) and then over time it calls for more precision"): one new thing a level.
#   surfaces  special ice the level may use (any of "fmu"); "" = plain ice only. `special` False is the same as "".
#   lanes     lane width in tiles per surface (".", "f", "m", "u"; walks and pads use "."), each <= cs - 1. None: all
#             cs - 1. A narrower lane leaves a wider snow bank (the cell grid stays cs tiles).
#   lake      the level's new surface: its first appearance is a lake (m/f: an open area >= LAKE_TILES, no monsters,
#             after >= LAKE_PLAIN plain cells; u: a straight of >= BLACK_CELLS cells entered from LAKE_PLAIN plain cells
#             lined up with it, plain ice straight ahead at its end), in section 1, >= `lake_at` route cells in.
#   kinds     monster kinds the level may roll (KINDS); trolls only ever stand on walking paths.
#   cap       at most this many monsters (an evenly spread subset of the roll), None: no cap.
#   ease      {"kind", "n", "speed"}: the first n monsters of `kind` move at `speed` x their roll (the new kind's
#             gentle first meetings), None: off.
#   w_hard    (first, all): the safe window W (s) on hard by the 2026-12-11 box formula (`window`) every monster
#             leaves, and the first two of the level's `new` kind; None: off. Wolves then pace the whole lane, and a
#             wolf's or goblin file's speed is capped at the speed that leaves W (`solve`, a formula); a centaur's
#             too; a troll's wind-up (its window, the tell) is raised to W.
#   new       the level's new monster kind (for w_hard's first two), None: none.
#   ripples   rippled ice (owner: frozen rings, same steering, harder to read); None: only with special ice.
#   special_max  most of the route (tiles S -> E) that may be special ice (f + m + u), None: no limit.
#   need      {kind: n}: the level has at least n monsters of each kind (its new monster is met there), None: no need.
KINDS = ("wolf", "pack", "centaur", "troll")
LAKE_TILES = (9, 12)  # brief: a lake is at least 9 x 12 tiles (either way round)
LAKE_PLAIN = 2  # route cells of plain ice straight before a lake
BLACK_CELLS = 4  # black ice's "lake": a straight of at least this many cells
DEFAULT = {"cs": CS, "special": True, "gw": 36, "gh": 24, "sections": 3, "cells": (200, 330),
           "time": (MIN_TIME, MAX_TIME), "turns": (MIN_TURNS, MAX_TURNS), "wolves": None,
           "surfaces": "fmu", "lanes": None, "lake": None, "lake_at": 8, "kinds": KINDS, "cap": None, "ease": None,
           "w_hard": None, "new": None,
           "ripples": None, "special_max": None, "need": None}
GENTLE = {**DEFAULT, "cs": 6, "special": False, "gw": 24, "gh": 16, "sections": 5, "cells": (150, 230),
          "time": (180.0, 220.0), "turns": (30, 45), "surfaces": "", "kinds": ("wolf",),
          # wolves only: 3-5, speed field 0.5-0.6, pacing across the whole lane at the middle cell of a straight of
          # >= 4 cells, >= 10 route cells apart, none in the first 8 (learn to steer first)
          "wolves": {"count": (3, 5), "speed": (0.5, 0.6), "straight": 4, "apart": 10, "skip": 8}}
# the coarse grid per cell size: a map of about the same size and 3-5 minutes of route whatever the lane width
GRID = {4: {"gw": 36, "gh": 24, "cells": (200, 330), "sections": 3},
        5: {"gw": 30, "gh": 20, "cells": (170, 280), "sections": 4},
        6: {"gw": 24, "gh": 16, "cells": (150, 240), "sections": 5}}


def knobs(lane=3, **kw):
    """DEFAULT knobs for a level whose ordinary lane is `lane` tiles wide (the cell grid fits the widest lane in
    `lanes`), with any knob overridden. Ripples are off unless asked for (brief 2026-12-17: they arrive on their own
    level)."""
    lanes = {".": lane, "f": lane, "m": lane, "u": lane, **(kw.pop("lanes", None) or {})}
    cs = max(lanes.values()) + 1
    return {**DEFAULT, **GRID[cs], "cs": cs, "lanes": lanes, "ripples": False, **kw}


def lane_margin(width, surface=".", speed=1.0):
    """The brief's U-turn margin (units) in a lane `width` tiles wide: width - (turn diameter + 2 x player radius). The
    turn diameter is 2v / TURN (48 u on plain and mirror ice, 79 u on fast ice); `speed` scales v (easy: 0.85)."""
    from .escape import R, TURN
    v = SPEED.get(surface, 210.0) * speed
    return width * UNITS - (2 * v / TURN + 2 * R)


def _segments(free, used, start, want, rng, gw, gh, last=None):
    """A self-avoiding walk from `start` of about `want` cells: a list of (cells, direction). `last`: the direction
    the route arrived in (the walk turns off it)."""
    pos, segs, n = start, [], 0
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


def _pick_surfaces(segs, rng, hard, special=True, walked=False):
    """A surface for each segment: mostly plain ice, some fast, mirror and black ice (only plain ice if not `special`;
    a string: only those special surfaces), and now and then a short walking path (at most one per section, at most
    MAX_WALK_CELLS cells; `walked`: the section already has one)."""
    weights = [(".", 40), ("f", 8 + 6 * hard), ("m", 8 + 6 * hard), ("u", 5 + 4 * hard), ("b", 2), ("g", 2), ("j", 2)]
    allowed = ("fmu" if special else "") if isinstance(special, bool) else special
    weights = [(k, w) for k, w in weights if k not in "fmu" or k in allowed]
    kinds, total = [k for k, _ in weights], sum(w for _, w in weights)
    out, prev = [], None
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


HARD_MULT = 1.25  # escape.py enemy_mult on hard
HIT = 9 + 11  # escape.R + escape.ENEMY_R: a monster's body touches you within this many units


def window(e, mult=HARD_MULT):
    """The 2026-12-11 box formula (safe window, s) at the worst line across a mover's path, on hard by default:
    (span - 2 hit - file) / v + pause - 2 hit / ice speed. Wolves and goblin files pace at 70 u/s x speed with
    TURN_PAUSE (0.25 s); centaurs gallop at 200 u/s x speed and rest `rest` s; a troll's window is its wind-up."""
    if e["type"] == "guard":
        return e.get("windup", 0.0)
    sp = e.get("speed", 1.0) * mult
    (ac, ar), (bc, br) = e["path"] if e["type"] in ("patrol", "pack") else (e["a"], e["b"])
    span = (abs(bc - ac) + abs(br - ar)) * UNITS
    if e["type"] == "charge":
        return (span - 2 * HIT) / (200 * sp) + e.get("rest", 1.0) - 2 * HIT / SPEED["."]
    file = (e.get("n", 1) - 1) * e.get("gap", 0.9) * UNITS if e["type"] == "pack" else 0.0
    return (span - 2 * HIT - file) / (70 * sp) + 0.25 - 2 * HIT / SPEED["."]


def _fit_window(e, w):
    """Make monster e leave at least W = w s on hard (the box formula solved for its speed, or a troll's wind-up);
    never faster than it rolled. False if no speed can (the path is too short for its body)."""
    if e["type"] == "guard":
        e["windup"] = round(max(e.get("windup", 0.0), w), 2)
        return True
    if window(e) >= w:
        return True
    (ac, ar), (bc, br) = e["path"] if e["type"] in ("patrol", "pack") else (e["a"], e["b"])
    span = (abs(bc - ac) + abs(br - ar)) * UNITS
    if e["type"] == "charge":
        room, v, rest = span - 2 * HIT, 200, e.get("rest", 1.0) - 2 * HIT / SPEED["."]
    else:
        room = span - 2 * HIT - (e.get("n", 1) - 1) * e.get("gap", 0.9) * UNITS * (e["type"] == "pack")
        v, rest = 70, 0.25 - 2 * HIT / SPEED["."]
    if room <= 0 or w <= rest:
        return w <= rest
    e["speed"] = math.floor(room / (v * HARD_MULT * (w - rest)) * 100) / 100  # rounded down: W stays >= w
    return e["speed"] > 0


def _monsters(cs, d, k, rng, hard, kinds=KINDS, cen=None, lane=None):
    """Monsters for one straight segment `cs` heading `d` on surface `k` (owner: wolves, goblins, trolls, centaurs);
    only `kinds` (KINDS names). `cen`: a cell's middle lane tile (default: a 3-tile lane in CS cells). `lane`:
    (cell size, lane width) to have wolves pace the whole lane (brief 2026-12-17 W column)."""
    cen = cen or _centre
    roll = rng.random()
    if roll > 0.25 + 0.35 * hard or len(cs) < 3:
        return []
    side = (0, 1) if d[0] else (1, 0)  # across the corridor
    mid = cen(cs[len(cs) // 2])
    speed = lambda base: round(base * (0.85 + 0.3 * rng.random() + 0.3 * hard), 2)
    if k in WALKS:  # a troll guards the walking path; it winds up, then lunges at where you were
        if "troll" not in kinds:
            return []  # brief 2026-12-17: walking paths stay troll-free until trolls are the level's new thing
        # owner: "the troll on the grass in ice shenanigans is impossible. dial down the difficulty. its level 1 man":
        # on the gentle levels it stands to one side (the far lane is safe), reaches less, lunges slower, warns longer
        sp = speed(1.0)  # (the same draw as before, so the maps don't change)
        c = mid if hard >= 0.4 else (mid[0] - side[0], mid[1] - side[1])
        return [{"type": "guard", "c": list(c), "reach": round(1.4 + 1.1 * hard, 2), "size": 1.6,
                 "speed": round(sp * (0.6 + 0.4 * hard), 2), "windup": round(0.6 - 0.35 * hard, 2), "what": "a troll"}]
    if len(cs) >= 6 and k in ".fu" and rng.random() < 0.5 and "centaur" in kinds:  # a centaur gallops up and down the middle of a long straight
        a, b = cen(cs[1]), cen(cs[-2])
        return [{"type": "charge", "a": list(a), "b": list(b), "rest": 1.0, "speed": speed(1.0), "what": "a centaur"}]
    if len(cs) >= 4 and rng.random() < 0.5 and "pack" in kinds:  # a goblin pack trots in single file along one side lane
        lane = rng.choice([-1, 1])
        a, b = cen(cs[1]), cen(cs[-2])
        path = [[a[0] + side[0] * lane, a[1] + side[1] * lane], [b[0] + side[0] * lane, b[1] + side[1] * lane]]
        return [{"type": "pack", "path": path, "n": 3, "gap": 0.9, "speed": speed(1.4), "what": "a goblin"}]
    if "wolf" not in kinds:
        return []
    cx, cy = mid  # an arctic wolf patrols across the corridor
    path = [[cx - side[0], cy - side[1]], [cx + side[0], cy + side[1]]]
    if lane:  # wall to wall: from the lane's first tile to its last
        size, w = lane
        c = cs[len(cs) // 2]
        lo = 1 + (c[0] if side[0] else c[1]) * size
        path = [[lo, cy], [lo + w - 1, cy]] if side[0] else [[cx, lo], [cx, lo + w - 1]]
    return [{"type": "patrol", "path": path, "speed": speed(1.0), "what": "an arctic wolf"}]


def _carve(grid, cell, ch, cs=CS, w=None):
    """A route cell's lane: w x w tiles (default cs - 1, the whole cell but its bank)."""
    w = w or cs - 1
    x0, y0 = 1 + cell[0] * cs, 1 + cell[1] * cs
    for y in range(y0, y0 + w):
        for x in range(x0, x0 + w):
            grid[y][x] = ch


def _carve_link(grid, a, b, ch, cs=CS, w=None):
    """The lane between two neighbouring cells of the route: w tiles wide, from the end of one cell's lane to the
    start of the next (just the bank when the lane fills the cell)."""
    w = w or cs - 1
    if a[0] != b[0]:
        lo = min(a[0], b[0])
        for x in range(1 + lo * cs + w, (lo + 1) * cs + 1):
            for y in range(1 + a[1] * cs, 1 + a[1] * cs + w):
                grid[y][x] = ch
    else:
        lo = min(a[1], b[1])
        for y in range(1 + lo * cs + w, (lo + 1) * cs + 1):
            for x in range(1 + a[0] * cs, 1 + a[0] * cs + w):
                grid[y][x] = ch


def _centre(cell, cs=CS, w=None):
    """The middle tile of a cell's lane (w tiles wide, default cs - 1; lanes start at the cell's first tile)."""
    w = w or cs - 1
    return 1 + cell[0] * cs + (w - 1) // 2, 1 + cell[1] * cs + (w - 1) // 2


def _lake(free, used, pos, last, k, rng, cs, gw, gh):
    """The new surface's first appearance, from route cell `pos` (arrived heading `last`): LAKE_PLAIN plain cells
    straight on, then (m, f) a block of cells all carved as one open area of at least LAKE_TILES with the route
    straight through it, or (u) a straight of BLACK_CELLS black-ice cells plus a plain cell straight ahead.
    Returns ([(cells, direction, surface)], block cells off the route) and marks them used, or None if nothing fits."""
    if k == "u":
        along, across = BLACK_CELLS + 1, 1
    else:  # the fewest cells whose open area (n x cs - 1 tiles) is at least 9 across and 12 along
        need = lambda t: -(-(t + 1) // cs)
        along, across = need(max(LAKE_TILES)), need(min(LAKE_TILES))
    dirs = [d for d in DIRS if last is None or d != (-last[0], -last[1])]
    rng.shuffle(dirs)
    for d in dirs:
        p = (0, 1) if d[0] else (1, 0)
        line = [(pos[0] + d[0] * j, pos[1] + d[1] * j) for j in range(1, LAKE_PLAIN + along + 1)]
        shifts = list(range(across))
        rng.shuffle(shifts)
        for sh in shifts:  # the block's lateral placement: the route runs down one of its columns
            block = {(c[0] + p[0] * (q - sh), c[1] + p[1] * (q - sh)) for c in line[LAKE_PLAIN:] for q in range(across)}
            cells = set(line[:LAKE_PLAIN]) | block
            if all(0 <= x < gw and 0 <= y < gh and (x, y) in free and (x, y) not in used for x, y in cells):
                used.update(cells)
                segs = [(line[:LAKE_PLAIN], d, "."), (line[LAKE_PLAIN:], d, k)]
                return segs, block - set(line)
    return None


def _block_box(cells, cs):
    """Tile rectangle (x0, y0, x1, y1) of a block of cells carved as one open area."""
    xs, ys = [c[0] for c in cells], [c[1] for c in cells]
    return 1 + min(xs) * cs, 1 + min(ys) * cs, max(xs) * cs + cs - 1, max(ys) * cs + cs - 1


def _gentle_wolves(route_segs, grid, rng, cs, spec):
    """(enemies, route index of each) for level 1's wolves (brief step 1): each paces across the whole lane (outer lane tile to outer lane tile) at the
    middle cell of a plain-ice straight of >= spec["straight"] cells, so >= 2 cells of straight lead up to it; >= `apart`
    route cells between wolves, none in the first `skip`; 3-5 of them, spread evenly; None if fewer fit."""
    cands = []
    for i0, cells, d, k in route_segs:  # i0: route index of the segment's first cell
        if k != "." or len(cells) < spec["straight"]:
            continue
        j = len(cells) // 2
        cx, cy = _centre(cells[j], cs)
        if grid[cy][cx] != "." or i0 + j < spec["skip"]:
            continue  # not on a milestone pad
        if cands and i0 + j - cands[-1][0] < spec["apart"]:
            continue
        cands.append((i0 + j, cells[j], d))
    lo, hi = spec["count"]
    if len(cands) < lo:
        return None
    if len(cands) > hi:  # an evenly spread subset keeps the spacing
        cands = [cands[round(i * (len(cands) - 1) / (hi - 1))] for i in range(hi)]
    half = (cs - 1) // 2
    out = []
    for _, cell, d in cands:
        side = (0, 1) if d[0] else (1, 0)
        cx, cy = _centre(cell, cs)
        path = [[cx - side[0] * half, cy - side[1] * half], [cx + side[0] * half, cy + side[1] * half]]
        sp = round(spec["speed"][0] + (spec["speed"][1] - spec["speed"][0]) * rng.random(), 2)
        out.append({"type": "patrol", "path": path, "speed": sp, "what": "an arctic wolf"})
    return out, [i for i, _, _ in cands]


KIND_OF = {"patrol": "wolf", "pack": "pack", "charge": "centaur", "guard": "troll"}  # enemy type -> KINDS name


def build(seed, name, hint, hard=0.0, gw=36, gh=24, sections=3, cells=270, knobs=None):
    """One attempt: a level dict, plus its stats {time, turns, cells, screens, lake}. `knobs` (DEFAULT, GENTLE,
    knobs()): lane width `cs` and per-surface `lanes`, the special `surfaces`, the new surface's `lake`, monster
    `kinds`/`cap`/`ease`, ripples, and level-1 `wolves` instead of the usual monster roll."""
    kn = {**DEFAULT, **(knobs or {})}
    cs, wolves = kn["cs"], kn["wolves"]
    surfaces = kn["surfaces"] if kn["special"] else ""
    lanes = kn["lanes"] or {}
    width = lambda ch: lanes.get(ch if ch in ICE_KINDS else ".", cs - 1)
    wmin = min([width(ch) for ch in ICE_KINDS])
    cen = lambda c: _centre(c, cs, wmin)  # every lane holds this tile, whatever its width
    lake_k = kn["lake"] if kn["lake"] and kn["lake"] in surfaces else None
    rng = random.Random(seed)
    free = {(x, y) for x in range(gw) for y in range(gh)}
    used: set = set()
    grid = [["#"] * (gw * cs + 1) for _ in range(gh * cs + 1)]
    route_segs = []  # (route index of the first cell, cells, direction, surface)
    route = []  # per section: list of (cell, surface) in order
    turns, teleports, enemies = 0, [], []
    lake_cells, lake_block, lake_st, quiet = set(), set(), None, set()
    start = (rng.randrange(1, 4), rng.randrange(1, gh - 1))
    per = cells // sections
    for s in range(sections):
        if s == 0 and lake_k:  # brief 2026-12-17: the new surface first appears as a lake, >= lake_at cells in
            head = _segments(free, used, start, kn["lake_at"], rng, gw, gh)
            if not head:
                return None
            pos, last = head[-1][0][-1], head[-1][1]
            got = _lake(free, used, pos, last, lake_k, rng, cs, gw, gh)
            if got is None:
                return None
            lake_segs, lake_block = got
            n0 = sum(len(c) for c, _ in head) + sum(len(c) for c, _, _ in lake_segs)
            tail = _segments(free, used, lake_segs[-1][0][-1], per - n0, rng, gw, gh, last=lake_segs[-1][1])
            hs = _pick_surfaces(head, rng, hard, surfaces.replace(lake_k, ""))
            walked = any(k in WALKS for k in hs)
            ts = _pick_surfaces(tail, rng, hard, surfaces, walked)
            plan = [(c, d, k, False) for (c, d), k in zip(head, hs)] + [(c, d, k, True) for c, d, k in lake_segs] + \
                [(c, d, k, False) for (c, d), k in zip(tail, ts)]
            lake_st = {"surface": lake_k, "cell": sum(len(c) for c, _ in head) + LAKE_PLAIN + 1, "section": 1}
        else:
            segs = _segments(free, used, start, per, rng, gw, gh)
            if not segs:
                return None
            plan = [(c, d, k, False) for (c, d), k in zip(segs, _pick_surfaces(segs, rng, hard, surfaces))]
        turns += sum(a[1] != b[1] for a, b in zip(plan, plan[1:]))
        sec = [(start, "_")]
        base = sum(len(r) for r in route)
        for seg, d, k, lake in plan:
            route_segs.append((base + len(sec), seg, d, k))
            for i, c in enumerate(seg):
                corner = i == len(seg) - 1 and not (lake and k in "mf")  # a lake is open all the way
                ch = "." if corner and k in "fu" else k
                sec.append((c, ch))
                if lake and k in "mf":
                    lake_cells.add(c)
                if lake:
                    quiet.add(c)
            if wolves is None and not lake:  # no monsters in a lake or on the plain ice lined up with it
                lane = (cs, width(k)) if kn["w_hard"] else None
                enemies.extend(_monsters(seg, d, k, rng, hard, kn["kinds"], cen, lane))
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
            teleports.append([list(cen(end)), list(cen(start))])
    if lake_k and lake_k in "mf" and route[0][-1][0] in lake_cells:
        return None  # the lake's last cell became the section's pad
    # paint: cells, the lanes between consecutive cells, then pads and markers
    t = 0.0
    since = 0.0
    milestones = []
    for si, sec in enumerate(route):
        for i, (c, ch) in enumerate(sec):
            _carve(grid, c, ch, cs, width(ch))
            if i:
                pc, pch = sec[i - 1]
                wa, wb = width(pch), width(ch)
                if wa != wb:  # different lane widths: the link is the narrower lane's
                    link = pch if wa < wb else ch
                else:
                    link = ch if ch == pch else (ch if ch not in "fu" else ".")
                _carve_link(grid, pc, c, link, cs, min(wa, wb))
            dt = cs * UNITS / SPEED.get(ch, 210.0)
            t += dt
            since += dt
            if since >= MILESTONE_EVERY and 0 < i < len(sec) - 1 and ch not in "u" and c not in quiet:
                _carve(grid, c, "_", cs, width(ch))
                milestones.append(c)
                since = 0.0
    if lake_cells:  # the lake: its whole block of cells one open area of its surface
        x0, y0, x1, y1 = _block_box(lake_cells | lake_block, cs)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                grid[y][x] = lake_k
        lake_st["box"] = [x0, y0, x1, y1]
    sx, sy = cen(route[0][0][0])
    grid[sy][sx] = "S"
    if surfaces:  # spare skates on the start pad (only where there is mirror or fast ice to steer on)
        grid[sy][sx + 1 if grid[sy][sx + 1] != "#" else sx - 1] = "K"
    ex, ey = cen(route[-1][-1][0])
    grid[ey][ex] = "E"
    for (fx, fy), _ in teleports:
        grid[fy][fx] = "T"
    for c in milestones:
        mx, my = cen(c)
        grid[my][mx] = "M"
    wolf_cells = None
    if wolves is not None:
        got = _gentle_wolves(route_segs, grid, rng, cs, wolves)
        if got is None:
            return None
        enemies, wolf_cells = got
    # ripples (owner: the ice itself shaped in frozen rings round an epicenter, ice only; harder to read, same steering):
    # more on harder maps; freq is rings per tile
    ice_cells = [c for sec in route for c, _ in sec if grid[cen(c)[1]][cen(c)[0]] in ICE_KINDS]
    ripples = []  # none on plain-ice levels: they hide the ice (brief step 1); brief 2026-12-17: from their own level
    rip = kn["ripples"] if kn["ripples"] is not None else bool(surfaces)
    for _ in range(min(4, 1 + round(hard * 3)) if ice_cells and rip else 0):
        c = rng.choice(ice_cells)
        x, z = cen(c)
        ripples.append({"x": x + .5, "z": z + .5, "amp": round(0.25 + 0.25 * rng.random(), 2),
                        "freq": round(0.4 + 0.5 * rng.random(), 2), "reach": round(5 + 4 * rng.random(), 1)})
    cap = kn["cap"]
    if cap is not None and len(enemies) > cap:  # an evenly spread subset keeps them through the whole map
        enemies = [enemies[round(i * (len(enemies) - 1) / max(1, cap - 1))] for i in range(cap)] if cap else []
    if kn["ease"]:  # the new kind's first meetings are gentler (route order)
        ez, n_ = kn["ease"], 0
        for e in enemies:
            if KIND_OF[e["type"]] == ez["kind"] and n_ < ez["n"]:
                e["speed"] = round(e["speed"] * ez["speed"], 2)
                n_ += 1
    if kn["w_hard"]:  # brief 2026-12-17: every monster leaves W on hard; the new kind's first two the first W
        w_first, w_all = kn["w_hard"]
        n_ = 0
        for e in enemies:
            first = w_first is not None and KIND_OF[e["type"]] == kn["new"] and n_ < 2
            n_ += first
            if not _fit_window(e, max(w_all, w_first) if first else w_all):
                return None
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
    st = {"time": round(t, 1), "turns": turns, "cells": sum(len(s) for s in route), "screens": round(screens, 1)}
    if lake_st:
        if "box" in lake_st:
            bx = lake_st["box"]
            lake_st["box"] = [bx[0] - c0, bx[1] - r0, bx[2] - c0, bx[3] - r0]
        st["lake"] = lake_st
    if wolf_cells is not None:
        st["wolf_cells"] = wolf_cells  # route index of each wolf's cell (counted over all sections, pads included)
    return level, st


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


def generate(seed, name, hint, hard=0.0, tries=25, first=0, knobs=None):
    """The first attempt from `seed` on (attempt `first`, `first + 1`, ...) that meets the owner's limits (3-5 minutes,
    30-100 turns, >= 20 screens, almost all ice: <= 15% ground along the route with >= 2 walking breaks) and the
    level's knobs (special ice share <= `special_max`).
    An attempt costs ~8 ms on the Mac, so 25 tries stay under 200 ms (tech S6a); levels.py passes each level's accepted
    attempt as `first`, so the shipped maps take one attempt."""
    kn = {**DEFAULT, **(knobs or {})}
    for k in range(first, first + tries):
        rng = random.Random(seed * 7919 + k)
        got = build(seed * 7919 + k, name, hint, hard, kn["gw"], kn["gh"], kn["sections"],
                    cells=rng.randrange(*kn["cells"]), knobs=kn)
        if got is None:
            continue
        level, st = got
        (t0, t1), (n0, n1) = kn["time"], kn["turns"]
        if t0 <= st["time"] <= t1 and n0 <= st["turns"] <= n1 and st["screens"] >= MIN_SCREENS:
            share, breaks = ground_survey(level)
            walks = any(ch in row for row in level["map"] for ch in WALKS)  # "some parts are just walking paths"
            if share <= MAX_GROUND_SHARE and breaks >= MIN_BREAKS and walks:
                if kn["special_max"] is not None and special_share(level) > kn["special_max"]:
                    continue
                kinds = [KIND_OF[e["type"]] for e in level["enemies"]]
                if any(kinds.count(kd) < n_ for kd, n_ in (kn["need"] or {}).items()):
                    continue
                st.update(ground=round(share, 3), breaks=breaks)
                return level, st
    raise RuntimeError(f"icegen: no level for seed {seed} within the limits")


def special_share(level):
    """Share of the route's tiles (S -> E) on special ice (fast, mirror, black)."""
    m = level["map"]
    tiles = route_tiles(level)
    return sum(m[r][c] in "fmu" for c, r in tiles) / len(tiles)


def _points(e):
    """Every tile position an enemy dict names (path points, post, charge ends)."""
    out = [tuple(p) for p in e.get("path", [])]
    out += [tuple(e[k]) for k in ("c", "a", "b") if k in e]
    return out


def survey(level, lake=None):
    """A finished level measured from its map (the brief's Done means 7; step 16 prints it): special-ice `share` of the
    route, the `first` route tile of each surface, the narrowest lane (`lanes`, tiles across on straight route tiles)
    and its U-turn `margin` (units) per surface, the `monsters` and their `kinds`, and for `lake` (the level's new
    surface) the lake measured where that surface first meets the route."""
    m = level["map"]
    route = route_tiles(level)
    ch = [m[r][c] for c, r in route]
    first = {k: ch.index(k) for k in "fmu" if k in ch}
    lanes = {}
    adj = lambda a, b: abs(a[0] - b[0]) + abs(a[1] - b[1]) == 1
    for i in range(1, len(route) - 1):
        a, t, b = route[i - 1], route[i], route[i + 1]
        if not (adj(a, t) and adj(t, b)) or (t[0] - a[0], t[1] - a[1]) != (b[0] - t[0], b[1] - t[1]):
            continue
        k = ch[i] if ch[i] in "fmu" else "." if ch[i] == "." else None
        if k is None:
            continue
        p = (0, 1) if t[0] != a[0] else (1, 0)
        w = 1
        for sg in (1, -1):
            q = (t[0] + p[0] * sg, t[1] + p[1] * sg)
            while 0 <= q[1] < len(m) and 0 <= q[0] < len(m[q[1]]) and m[q[1]][q[0]] != "#":
                w += 1
                q = (q[0] + p[0] * sg, q[1] + p[1] * sg)
        lanes[k] = min(lanes.get(k, w), w)
    kinds = sorted({KIND_OF[e["type"]] for e in level["enemies"]})
    out = {"share": round(sum(c in "fmu" for c in ch) / len(ch), 3), "first": first, "lanes": lanes,
           "margin": {k: round(lane_margin(w, k), 1) for k, w in lanes.items()},
           "monsters": len(level["enemies"]), "kinds": kinds, "route": len(route)}
    if lake and lake in first:
        out["lake"] = _survey_lake(level, route, ch, lake)
    return out


def _survey_lake(level, route, ch, k):
    m = level["map"]
    i0 = ch.index(k)
    tps = [i for i in range(1, len(route)) if abs(route[i][0] - route[i - 1][0]) + abs(route[i][1] - route[i - 1][1]) > 1]
    res = {"surface": k, "at": i0, "section": 1 + sum(i <= i0 for i in tps)}
    before = 0
    while i0 - before - 1 >= 0 and ch[i0 - before - 1] == ".":
        before += 1
    res["plain_before"] = before
    if k == "u":  # a straight of black ice, lined up with the plain ice before it, plain ice straight ahead after it
        d = (route[i0 + 1][0] - route[i0][0], route[i0 + 1][1] - route[i0][1])
        line = lambda i: 0 < i < len(route) and (route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]) == d
        j = i0
        while j + 1 < len(route) and ch[j + 1] == "u" and line(j + 1):
            j += 1
        res["run"] = j - i0 + 1
        lb = 0
        while lb < before and line(i0 - lb):
            lb += 1
        res["lined_up"] = lb
        ahead = 0
        while j + ahead + 1 < len(route) and ch[j + ahead + 1] == "." and line(j + ahead + 1):
            ahead += 1
        res["ahead"] = ahead
        t = route[i0 + 1]
        p = (0, 1) if d[0] else (1, 0)
        w = 1
        for sg in (1, -1):
            q = (t[0] + p[0] * sg, t[1] + p[1] * sg)
            while m[q[1]][q[0]] == "u":
                w += 1
                q = (q[0] + p[0] * sg, q[1] + p[1] * sg)
        res["width"] = w
        res["monsters"] = sum(1 for e in level["enemies"] for x, y in _points(e)
                              if any(route[q] == (x, y) for q in range(i0, j + 1)))
        return res
    # m, f: the open area of that surface the route enters, and the biggest LAKE_TILES rectangle in it
    seen, stack = {route[i0]}, [route[i0]]
    while stack:
        x, y = stack.pop()
        for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if q not in seen and 0 <= q[1] < len(m) and 0 <= q[0] < len(m[q[1]]) and m[q[1]][q[0]] == k:
                seen.add(q)
                stack.append(q)
    xs, ys = [x for x, _ in seen], [y for _, y in seen]
    fits = False
    for a, b in (LAKE_TILES, LAKE_TILES[::-1]):
        for x0 in range(min(xs), max(xs) - a + 2):
            for y0 in range(min(ys), max(ys) - b + 2):
                if all((x, y) in seen for x in range(x0, x0 + a) for y in range(y0, y0 + b)):
                    fits = True
                    break
            if fits:
                break
    res.update(size=[max(xs) - min(xs) + 1, max(ys) - min(ys) + 1], fits=fits, tiles=len(seen),
               monsters=sum(1 for e in level["enemies"] for p in _points(e) if p in seen))
    return res


def search(seed, name, hint, hard=0.0, knobs=None, tries=2000):
    """Offline only (tech I8): the first attempt from `seed` that meets the limits, to pin as `first` in levels.py.
    python -m arcade.games.icegen <seed>  (searches GENTLE)."""
    for k in range(tries):
        try:
            level, st = generate(seed, name, hint, hard, tries=1, first=k, knobs=knobs)
        except RuntimeError:
            continue
        return k, level, st
    return None


if __name__ == "__main__":  # pragma: no cover
    import sys
    for sd in [int(a) for a in sys.argv[1:]] or range(1, 11):
        got = search(sd, "Bunny Slope", "", 0.0, GENTLE)
        print(sd, got and (got[0], got[2]))
