"""Of Fire and Fang, the town plans' layouts and their validator (docs/arcade/of-fire-and-fang.md "Numbers (TP)", docs/tech
TP-R1 to TP-R4 and TP-R24; build plan step 24).

SERVER DATA ONLY (TP-R1): nothing in here may reach `fang_maps.export_json`, the map hash, `_static_all`, the client
bundle or any vampire or watcher. The vampires' side never imports this module.

A piece is `(kind, i, j, f)`: (i, j) its low (south-west) nav cell, counted in whole 2 m cells from the cell the village
centre stands in; f the facing (fang_village.DOOR_DIR). A wall's or gate's f is the side its braces and its builders are
on: inside the town. A piece's identity is `ident(piece)`, never its place in a list.

- `LINES[size][line id]`: the outline, all in wood and as walls, in wall order round the town from the first gate's spot.
- `PLANS[plan][size]`: {"line", "gates": the spots on that line that are gates (the first one is where building starts),
  "towers": {tower_count(): towers inside}, "inside", "outside": {group: pieces}, "order": groups in build order,
  "stone": the line is turned to stone at the end}. Today the three plans share one line a size; each plan names its own,
  so they could differ (TP-R24): read the line through the plan, never from LINES directly.
- `layout(plan, s0, towers)` puts it together: all pieces in build order.
- `check(layout, g)` returns what is wrong with a layout on a started match's map, [] when nothing is."""
import math

from . import fang_crowns, fang_maps
from .fang_village import BOX, DOOR_DIR, FOOT, NAV_FREE, TOWER_R, forge_stand, trunk_radius

STONE_RING, FIRELIGHT, WATCHPOSTS = PLAN_IDS = ("stone_ring", "firelight", "watchposts")
WALLS = ("wall", "gate")

# size (the smallest S0 that uses it) -> the S0 it serves, columns x rows, the south-west corner cell, the first gate (a
# spot on the south side, toward the water) and the second (on the east side, toward the trees and the quarry)
SIZES = {
    8: {"s0": (8,), "cells": (12, 14), "at": (-5, -8), "gates": ((1, -8), (6, -1))},
    12: {"s0": (12, 16, 20), "cells": (14, 16), "at": (-7, -8), "gates": ((1, -8), (6, -1))},
    24: {"s0": (24,), "cells": (16, 16), "at": (-8, -8), "gates": ((2, -8), (7, -1))},
    28: {"s0": (28, 32), "cells": (16, 18), "at": (-8, -9), "gates": ((-2, -9), (7, 0))},
    36: {"s0": (36,), "cells": (18, 18), "at": (-8, -9), "gates": ((-2, -9), (9, 0))},
    40: {"s0": (40, 44), "cells": (18, 20), "at": (-8, -10), "gates": ((-2, -10), (9, -1))},
    48: {"s0": (48,), "cells": (20, 20), "at": (-10, -10), "gates": ((0, -10), (9, -1))},
}
SIZE_OF = {s0: size for size, d in SIZES.items() for s0 in d["s0"]}

# size -> tower_count() -> the towers' cells, in build order: the first stands nearest the first gate, then each time the
# one farthest from those before it. Whoever strikes the line anywhere has 2 in reach, 3 where one vampire faces 4 to 6
# people (T 4 at S0 20, 24, 28). A cell is left free between a tower and the wall, so masons and menders get to every piece.
TOWERS = {
    8: {2: ((-3, -5), (3, 1))},
    12: {2: ((1, -2), (-3, -2)),
         3: ((3, -5), (-1, 4), (-5, -2)),
         4: ((3, -5), (-5, 3), (3, 3), (-5, -5))},
    24: {3: ((-6, -4), (4, -3), (-1, 4)),
         4: ((-6, -5), (4, 3), (4, -5), (-6, 3))},
    28: {3: ((-6, -6), (-1, 5), (4, -4)),
         4: ((4, -5), (-5, 3), (4, 2), (-5, -2)),
         5: ((-4, -7), (4, 3), (-4, 5), (4, -5), (-6, -1))},
    36: {3: ((3, -5), (-6, -1), (3, 3)),
         4: ((3, -7), (-3, 5), (6, 2), (-6, -4)),
         5: ((-6, -6), (4, 5), (4, -7), (-6, 4), (4, -1))},
    40: {4: ((4, -8), (-4, 6), (6, 2), (-6, -4)),
         5: ((-3, -8), (6, 5), (6, -6), (-3, 6), (-6, -2))},
    48: {5: ((5, -8), (-8, 3), (6, 3), (-7, -8), (-1, 6))},
}
BELL = (3, -3)  # just east of the storehouse, off its door and the heroes' spots
BELL_PIECE = ("bell", *BELL, 0)  # the one inside, in every plan
FORGE = ("forge", -4, -5, 2)  # west of the storehouse, its smith to the north, toward the hearth
FORGE_S0 = 24

# the watchposts: tower, torch and (first post only) bell; `at` the tower's cell. East: between the trees and the quarry,
# north of the worn road; north: the north woods and both northern herds; the third one is by size (see the doc)
POST_EAST = {"at": (12, -1), "torch": (12, 1), "bell": (14, -1)}
POST_NORTH = {"at": (0, 12), "torch": (2, 13)}
POST_WEST = {"at": (-11, -6), "torch": (-12, -5)}
POST_NORTHWEST = {"at": (-13, 7), "torch": (-11, 7)}
POSTS = {8: (POST_EAST,), 12: (POST_EAST,), 24: (POST_EAST, POST_NORTH), 28: (POST_EAST, POST_NORTH),
         36: (POST_EAST, POST_NORTH), 40: (POST_EAST, POST_NORTH, POST_WEST),
         48: (POST_EAST, POST_NORTH, POST_NORTHWEST)}

ORDER = {  # "wall": the line from the first gate on, both ways in turn, the second gate at its place in the row
    STONE_RING: ("wall", "tower1", "towers", "bell", "lights", "forge"),
    FIRELIGHT: ("tower1", "lights", "bell", "wall", "towers", "forge"),
    WATCHPOSTS: ("posts", "bell", "tower1", "wall", "towers", "lights", "forge"),
}


def rect_line(cols, rows, at, first):
    """A rectangle of cols x rows cells (both even) with its south-west corner cell at `at`, as walls in order round the
    town (counter-clockwise) from the piece on `first`. South and north run the full width, east and west between them."""
    i0, j0 = at
    i1, j1 = i0 + cols - 1, j0 + rows - 1
    ring = [("wall", i, j0, 2) for i in range(i0, i1, 2)]
    ring += [("wall", i1, j, 3) for j in range(j0 + 1, j1, 2)]
    ring += [("wall", i, j1, 0) for i in range(i1 - 1, i0 - 1, -2)]
    ring += [("wall", i0, j, 1) for j in range(j1 - 2, j0, -2)]
    k = next(n for n, p in enumerate(ring) if p[1:3] == tuple(first))
    return tuple(ring[k:] + ring[:k])


def _inward(i, j):
    """The facing of a tower on cell i, j: its ladder toward the village centre."""
    x, y = i + 0.5, j + 0.5
    return (1 if x < 0 else 3) if abs(x) > abs(y) else (2 if y < 0 else 0)


def _tower(at):
    return ("tower", *at, _inward(*at))


CORNER_MOVED = {(36, 1): (8, -7)}  # (size, corner) -> its torch's cell: an oak stands in the south-east corner


def _corners(size, braziers):
    """The four corner lights, south-west first and round: a torch in the very corner, a brazier on the next cell toward
    the middle, so a town that changes its plan can have both."""
    (w, h), (i0, j0) = SIZES[size]["cells"], SIZES[size]["at"]
    kind, d = ("brazier", 2) if braziers else ("torch", 1)
    at = (i0 + d, j0 + d), (i0 + w - 1 - d, j0 + d), (i0 + w - 1 - d, j0 + h - 1 - d), (i0 + d, j0 + h - 1 - d)
    return tuple((kind, *(at[k] if braziers else CORNER_MOVED.get((size, k), at[k])), 0) for k in range(4))


def _plan(plan, size):
    gates = SIZES[size]["gates"]
    inside = {"bell": (BELL_PIECE,), "lights": _corners(size, plan == FIRELIGHT)}
    if size >= FORGE_S0:
        inside["forge"] = (FORGE,)
    outside = {}
    if plan == WATCHPOSTS:
        outside["posts"] = tuple(p for post in POSTS[size] for p in (_tower(post["at"]), ("torch", *post["torch"], 0)))
        outside["bell"] = tuple(("bell", *post["bell"], 0) for post in POSTS[size] if "bell" in post)
    return {"line": "square", "gates": gates[:1] if plan == STONE_RING else gates,
            "towers": {n: tuple(map(_tower, at)) for n, at in TOWERS[size].items()},
            "inside": inside, "outside": outside, "order": ORDER[plan], "stone": plan == STONE_RING}


LINES = {size: {"square": rect_line(*d["cells"], d["at"], d["gates"][0])} for size, d in SIZES.items()}
PLANS = {plan: {size: _plan(plan, size) for size in SIZES} for plan in PLAN_IDS}


# --- reading a layout -------------------------------------------------------------------------------------------------
def cells(piece):
    """(i0, j0, i1, j1), half open: the cells a piece stands on."""
    kind, i, j, f = piece
    w, d = FOOT[kind] if f % 2 == 0 else FOOT[kind][::-1]
    return i, j, i + w, j + d


def ident(piece):
    """What makes two pieces the same one, whatever plan names them: a gate where a wall is planned counts, and so does
    either way round (brief item 1)."""
    return ("line" if piece[0] in WALLS else piece[0], *cells(piece))


def origin(g):
    """(x, y): the south-west corner of the cell the village centre stands in; cell i, j starts 2 i, 2 j from it."""
    nav, v = g.nav, g.m["village"]
    return nav.x0 + (v["x"] - nav.x0) // nav.cell * nav.cell, nav.y0 + (v["y"] - nav.y0) // nav.cell * nav.cell


def spot(g, piece):
    """(x, y): the piece's middle on the map, as `can_place` and `place_building` take it (with f)."""
    (x, y), c = origin(g), g.nav.cell
    i0, j0, i1, j1 = cells(piece)
    return x + (i0 + i1) / 2 * c, y + (j0 + j1) / 2 * c


def both_ways(line):
    """The line's build order: its first piece, then the next one on either side in turn (always beside one that stands)."""
    n = len(line)
    return [line[k // 2 + 1 if k % 2 else -(k // 2)] for k in range(n)]


def layout(plan, s0, towers, lines=LINES, plans=PLANS):
    """{"plan", "size", "s0", "towers", "stone", "line": pieces in wall order, "pieces": all in build order, "gates",
    "inner": towers inside, "posts": towers outside} for a village of s0 starting villagers and `towers` = tower_count()."""
    size = SIZE_OF[s0]
    d = plans[plan][size]
    gates = tuple(map(tuple, d["gates"]))
    line = [("gate" if p[1:3] in gates else p[0], *p[1:]) for p in lines[size][d["line"]]]
    have = d["towers"]
    inner = have.get(towers) or have[min(have, key=lambda n: (abs(n - towers), -n))]
    group = {"wall": both_ways(line), "tower1": inner[:1], "towers": inner[1:]}
    pieces = [p for name in d["order"] for part in (group, d["inside"], d["outside"]) for p in part.get(name, ())]
    return {"plan": plan, "size": size, "s0": s0, "towers": towers, "stone": d["stone"], "line": line, "gates": gates,
            "inner": list(inner), "posts": [p for p in d["outside"].get("posts", ()) if p[0] == "tower"],
            "pieces": pieces}


# --- validator (TP-R3, TP-R4) -----------------------------------------------------------------------------------------
CORNER_GAP = 0.70  # m between two pieces that meet at a corner, as drawn; the corner look of step 25 closes just this
GAP_EPS = 0.01
MAX_PIECES = 120  # a plan (the static's size, TP-R5)
MAX_LIGHTS = 20  # with all three plans' lights standing
MAX_LIT = 0.47
POST_R = (23.0, 30.0)  # m from the village centre
POST_APART = 60.0  # degrees between two posts
FACE_OUT = 2.2  # m outside the wall's middle: where a batterer stands
FACE_N = 16  # looked at so many times along a piece
MAX_DARK = 0.5  # m in a row (S0 36 to 44, Stone Ring: 0.5 m, 10.1 m from two torches that reach 10)
SPOTS = 3  # villagers who still find room at a gathering spot
MIN_TOWERS = 2


def drawn(piece, c=2.0):
    """(x0, y0, x1, y1) of a wall or gate as drawn: 4.0 x 0.6 m on the middle of its cells."""
    i0, j0, i1, j1 = cells(piece)
    w, d, _h = BOX[piece[0]]
    if piece[3] % 2:
        w, d = d, w
    x, y = (i0 + i1) / 2 * c, (j0 + j1) / 2 * c
    return x - w / 2, y - d / 2, x + w / 2, y + d / 2


def gap(a, b):
    """Metres between two boxes, 0 when they touch."""
    return math.hypot(max(b[0] - a[2], a[0] - b[2], 0.0), max(b[1] - a[3], a[1] - b[3], 0.0))


def overlap(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def _name(p):
    return f"{p[0]} at {p[1]}, {p[2]}"


def meets(a, b):
    """"straight", "corner" or None: how two pieces of a line join. Straight: one middle line, end to end, no gap as drawn.
    Corner: at a right angle, one ends on the other's side by its end cell, exactly CORNER_GAP open as drawn."""
    ba, bb = drawn(a), drawn(b)
    if a[3] % 2 == b[3] % 2:
        same = a[2] == b[2] if a[3] % 2 == 0 else a[1] == b[1]
        return "straight" if same and gap(ba, bb) <= 1e-9 and not overlap(cells(a), cells(b)) else None
    ca, cb = cells(a), cells(b)
    touch = not overlap(ca, cb) and max(cb[0] - ca[2], ca[0] - cb[2]) <= 0 and max(cb[1] - ca[3], ca[1] - cb[3]) <= 0
    dx, dy = max(bb[0] - ba[2], ba[0] - bb[2], 0.0), max(bb[1] - ba[3], ba[1] - bb[3], 0.0)
    return "corner" if touch and min(dx, dy) == 0 and abs(max(dx, dy) - CORNER_GAP) <= GAP_EPS else None


def check_line(lay):
    """The outline alone: one closed line without a gap, straight runs, four corners, no gate in one, no piece beside
    another, nearly as many pieces as its size asks for, built so that it is one line at every moment."""
    err, line = [], lay["line"]
    n = len(line)
    w, h = SIZES[lay["size"]]["cells"]
    if w % 2 or h % 2 or abs(n - (w + h - 2)) > 2:
        err.append(f"line: {n} pieces, not {w + h - 2} (+-2)")
    joins = [meets(line[k], line[(k + 1) % n]) for k in range(n)]
    for k, m in enumerate(joins):
        if m is None:
            a, b = line[k], line[(k + 1) % n]
            err.append(f"gap: {_name(a)} and {_name(b)} are {gap(drawn(a), drawn(b)):.2f} m apart as drawn")
    if joins.count("corner") != 4:
        err.append(f"corners: {joins.count('corner')}, not 4")
    if "corner" in joins:
        s = joins.index("corner") + 1  # start past a corner, so no run is cut in two
        runs, run = [], [line[s % n]]
        for k in range(s, s + n - 1):
            if joins[k % n] == "straight":
                run.append(line[(k + 1) % n])
            else:
                runs.append(run)
                run = [line[(k + 1) % n]]
        for r in runs + [run]:
            if any(p[0] == "gate" for p in (r[0], r[-1])):
                err.append(f"gate in a corner: {_name(next(p for p in (r[0], r[-1]) if p[0] == 'gate'))}")
    for a in range(n):
        for b in range(a + 1, n):
            p, q = line[a], line[b]
            if p[3] % 2 != q[3] % 2:
                continue
            u, v = (1, 2) if p[3] % 2 == 0 else (2, 1)  # along, across
            if abs(p[u] - q[u]) < 2 and abs(p[v] - q[v]) <= 1:
                err.append(f"side by side: {_name(p)} and {_name(q)}")
    walls = [p for p in lay["pieces"] if p[0] in WALLS]
    if sorted(walls) != sorted(line):
        err.append("order: the walls built aren't the line")
    for k in range(1, len(walls)):
        if not any(meets(walls[k], q) for q in walls[:k]):
            err.append(f"order: {_name(walls[k])} is built away from the wall that stands")
    if not walls or walls[0][0] != "gate":
        err.append("order: the wall doesn't start at the first gate")
    if sum(p[0] == "gate" for p in line) != len(lay["gates"]):
        err.append("gates: one isn't on the line")
    for p in line:
        i0, j0, i1, j1 = cells(p)
        dx, dy = DOOR_DIR[p[3]]
        if dx * ((i0 + i1) / 2 - _mid(line, 0)) + dy * ((j0 + j1) / 2 - _mid(line, 1)) >= 0:
            err.append(f"facing: {_name(p)} has its braces outside")
    return err


def _mid(line, k):
    return (min(cells(p)[k] for p in line) + max(cells(p)[k + 2] for p in line)) / 2


def reach_m(tower, piece):
    """Metres from a tower's middle to the farthest thing its bowman must hit at a piece of the line: the piece's own far
    corner, or an attacker FACE_OUT m outside it, anywhere along it."""
    a, b = cells(tower), cells(piece)
    x, y = a[0] + a[2], a[1] + a[3]  # the middle in metres (2 m cells)
    x0, y0, x1, y1 = drawn(piece)
    dx, dy = DOOR_DIR[piece[3]]
    ends = ((x0, (y0 + y1) / 2), (x1, (y0 + y1) / 2)) if piece[3] % 2 == 0 else (((x0 + x1) / 2, y0), ((x0 + x1) / 2, y1))
    spots = [(2 * i, 2 * j) for i in (b[0], b[2]) for j in (b[1], b[3])]
    spots += [(px - dx * FACE_OUT, py - dy * FACE_OUT) for px, py in ends]  # the farthest point of a stretch is an end
    return max(math.hypot(px - x, py - y) for px, py in spots)


def check_towers(lay, need=MIN_TOWERS):
    """Every piece of the line, and whoever strikes it from outside, within bow reach of `need` towers inside; each post's
    bowman covers at least half of the nearest side."""
    err = []
    if len(lay["inner"]) != lay["towers"]:
        err.append(f"towers: {len(lay['inner'])} inside, not {lay['towers']}")
    for p in lay["line"]:
        n = sum(reach_m(t, p) <= TOWER_R for t in lay["inner"])
        if n < need:
            err.append(f"towers: {_name(p)} has {n} in reach, not {need}")
    for t in lay["posts"]:
        near = min(lay["line"], key=lambda p: gap([2 * v for v in cells(t)], drawn(p)))
        side = [p for p in lay["line"] if p[3] == near[3]]
        if 2 * sum(reach_m(t, p) <= TOWER_R for p in side) < len(side):
            err.append(f"post: {_name(t)} can't cover the wall nearest to it")
    return err


def check_posts(lay):
    err = []
    want = (0 if lay["plan"] != WATCHPOSTS else 1 if lay["s0"] < 24 else 2 if lay["s0"] < 40 else 3)
    if len(lay["posts"]) != want:
        err.append(f"posts: {len(lay['posts'])}, not {want}")
    at = []
    for t in lay["posts"]:
        i0, j0, i1, j1 = cells(t)
        x, y = i0 + i1 - 1.0, j0 + j1 - 1.0  # m from the middle of the centre's cell
        at.append((t, math.hypot(x, y), math.degrees(math.atan2(y, x))))
        near = [p[0] for p in lay["pieces"] if p != t and gap(cells(t), cells(p)) < 1.0]
        if "torch" not in near:
            err.append(f"post: {_name(t)} has no torch beside it")
        if t == lay["posts"][0] and "bell" not in near:
            err.append(f"post: {_name(t)} has no bell")
        if any(k in WALLS for k in near):
            err.append(f"post: {_name(t)} stands against the wall")
    for k, (t, r, a) in enumerate(at):
        if not POST_R[0] <= r <= POST_R[1]:
            err.append(f"post: {_name(t)} is {r:.0f} m out")
        for _t, _r, b in at[:k]:
            if fang_maps._ang(a, b) < POST_APART:
                err.append(f"post: {_name(t)} is only {fang_maps._ang(a, b):.0f} degrees from another")
    return err


def _home(g, layer_walk):
    """The set of nav cells a villager can walk to from the storehouse's door."""
    nav = g.nav
    start = nav.cell_of(*g.storehouses()[0].door)
    seen, stack, w, size = {start}, [start], nav.w, nav.w * nav.h
    while stack:
        k = stack.pop()
        for q in (k - w, k + w, k - 1 if k % w else -1, k + 1 if (k + 1) % w else -1):
            if 0 <= q < size and layer_walk[q] and q not in seen:
                seen.add(q)
                stack.append(q)
    return seen


def _rel(g, k):
    """Cell k of the nav grid, counted from the village centre's."""
    nav = g.nav
    v = nav.cell_of(g.m["village"]["x"], g.m["village"]["y"])
    return k % nav.w - v % nav.w, k // nav.w - v // nav.w


def _cells_of(p):
    i0, j0, i1, j1 = cells(p)
    return [(i, j) for i in range(i0, i1) for j in range(j0, j1)]


def _standing(g):
    """The identities (`ident`) of what stands in the village."""
    (ox, oy), c = origin(g), g.nav.cell
    return {("line" if b.kind in WALLS else b.kind, *(round(v / c) for v in (b.x0 - ox, b.y0 - oy, b.x1 - ox, b.y1 - oy)))
            for b in g.buildings.values()}


def _shut(nav):
    """Walkable to somebody no gate opens for."""
    return bytes(a and not b for a, b in zip(nav.walk, nav.gate))


class _Trial:
    """A started match's village to put pieces up in and take them away again. The match is only good for checks."""

    def __init__(self, g):
        self.g = g
        g.units = {}  # who stands where at the start says nothing about a layout ("Someone is standing there")
        g.shade.add_box = lambda *a, **k: None
        nav = g.nav
        self.was = (dict(g.buildings), list(g.lights), dict(g.posts), dict(nav.buildings), bytes(nav.walk),
                    bytes(nav.gate), bytes(nav.barred), bytes(nav.vgate))
        self.home = _home(g, nav.walk)

    def reset(self):
        g, nav = self.g, self.g.nav
        b, lights, posts, nb, walk, gate, barred, vgate = self.was
        g.buildings, g.lights[:], g.posts = dict(b), lights, dict(posts)
        nav.buildings, nav.walk[:], nav.gate[:], nav.barred[:], nav.vgate[:] = dict(nb), walk, gate, barred, vgate
        nav.nav_version += 1
        g._bidx = {}
        for x in b.values():
            g.bucket_add(x)
        g._slot_cache = {}
        g.res.update(wood=10 ** 6, stone=10 ** 6)


def dark_face(g, line):
    """The longest dark stretch (m) of the wall's outer face, FACE_OUT m outside its middle line, and its piece."""
    ox, oy = origin(g)
    worst, run, at = 0.0, 0, None
    for p in line:
        x0, y0, x1, y1 = drawn(p)
        dx, dy = DOOR_DIR[p[3]]
        for k in range(FACE_N):
            a = 4.0 * (k + 0.5) / FACE_N
            x, y = (x0 + a, (y0 + y1) / 2) if p[3] % 2 == 0 else ((x0 + x1) / 2, y0 + a)
            x, y = ox + x - dx * FACE_OUT, oy + y - dy * FACE_OUT
            run = 0 if any((x - lx) ** 2 + (y - ly) ** 2 <= r * r for lx, ly, r, _lit in g.lights) else run + 1
            if run * 4.0 / FACE_N > worst:
                worst, at = run * 4.0 / FACE_N, p
    return worst, at


def check_map(lay, trial):
    """On a started match's map, with ample stock: every piece goes up at its turn, its builder can walk to it then and
    later, both sides of a gate are open ground, nobody is shut in, the closed gates close the town, the smith has his
    spot, every gathering spot has room, and light reaches the wall's whole outer face."""
    g, err = trial.g, []
    trial.reset()
    nav = g.nav
    built, doors = [], []
    taken = {q for p in lay["pieces"] if p[0] not in NAV_FREE for q in _cells_of(p)}
    stands = _standing(g)
    for p in lay["pieces"]:
        if ident(p) in stands:  # a starter torch in a corner counts, as any piece that stands on its spot
            continue
        x, y = spot(g, p)
        why = g.can_place(p[0], x, y, f=p[3])
        if why is not None:
            err.append(f"can_place: {_name(p)}: {why}")
            continue
        b = g.place_building(p[0], x, y, f=p[3], done=True)
        if b is None:
            err.append(f"can_place: {_name(p)}: refused")
            continue
        dx, dy = DOOR_DIR[p[3]]
        out = (b.door[0] - b.cx) * dx + (b.door[1] - b.cy) * dy
        built.append((p, b))
        if p[0] in WALLS and out <= 0:
            err.append(f"builder: {_name(p)} can't be built from inside")
        door = nav.cell_of(*b.door)
        if _rel(g, door) in taken:  # a later piece covers it, so it is looked at now
            if door not in _home(g, nav.walk):
                err.append(f"builder: nobody can walk to {_name(p)} at its turn")
        else:
            doors.append((p, door))
    home = _home(g, nav.walk)
    for p, door in doors:
        if door not in home:  # what blocks only ever grows, so reachable in the finished town = reachable at its turn
            err.append(f"builder: nobody can walk to {_name(p)}")
    for p, b in built:
        dx, dy = DOOR_DIR[p[3]] if p[0] in WALLS else (0, 0)  # a wall is mended and turned to stone from inside
        near = nav._cells_in_rect(b.x0 - 2, b.y0 - 2, b.x1 + 2, b.y1 + 2)
        if not any(k in home and (nav.center(k)[0] - b.cx) * dx + (nav.center(k)[1] - b.cy) * dy >= abs(dx + dy)
                   for k in near):
            err.append(f"mender: nobody can stand at {_name(p)} in the finished town")
    shut_in = [k for k in trial.home if nav.walk[k] and k not in home]
    if shut_in:
        err.append(f"trap: {len(shut_in)} cells are cut off, one at {nav.center(shut_in[0])}")
    for p, b in built:
        if p[0] == "gate":
            dx, dy = DOOR_DIR[p[3]]
            for side in (1, -1):
                for a in (-1, 1):
                    q = nav.cell_of(b.cx + side * dx * 2 + a * dy, b.cy + side * dy * 2 + a * dx)
                    if q not in home or nav.gate[q] or any(nav.cell_of(*post) == q for post in g.posts.values()):
                        err.append(f"gate: {_name(p)} opens on something {'inside' if side > 0 else 'outside'}")
                        break
        if p[0] == "forge" and nav.cell_of(*forge_stand(b.cx, b.cy, b.f)[:2]) not in home:
            err.append(f"smith: no room at the {_name(p)}")
    ox, oy = origin(g)
    i0, j0, i1, j1 = (f(cells(p)[k] for p in lay["line"]) for k, f in enumerate((min, min, max, max)))
    shut = _home(g, _shut(nav))
    if any(not (ox + 2 * i0 < x < ox + 2 * i1 and oy + 2 * j0 < y < oy + 2 * j1) for x, y in map(nav.center, shut)):
        err.append("open: there is a way in past the closed gates")
    for n in g.nodes:
        room = len(g.wood_stands(n)) if n["kind"] == "wood" else sum(
            nav.cell_of(*s) in home for s in g._slots(n["sx"], n["sy"], SPOTS))
        if room < SPOTS:
            err.append(f"gathering: room for {room} at the {n['kind']} at {n['x']:.0f}, {n['y']:.0f}")
    for x, y in [(s["x"], s["y"]) for a in g.m["nest_areas"] for s in a["spots"]]:
        k = nav.cell_of(x, y)
        if k in trial.home and k not in home:
            err.append(f"trap: the way to the nest spot at {x}, {y} is blocked")
    for x, y in g.m["spawns"]["heroes"]:
        for p, b in built:
            if b.x0 - 0.5 < x < b.x1 + 0.5 and b.y0 - 0.5 < y < b.y1 + 0.5:
                err.append(f"start: {_name(p)} stands on a hero's spot")
    trees = [(x, y, trunk_radius(fang_crowns.tree_kind(x, y), s, 1.0)) for x, y, s in g.m["trees"]]
    bushes = [(n["x"], n["y"], 0.0) for n in g.nodes if n["kind"] == "berries"]
    for p, b in built:
        if p[0] in WALLS:
            continue  # a big town's line can't pass every tree and bush (the doc names them)
        w, d = (v / 2 for v in (BOX[p[0]] or (1.0, 1.0))[:2])
        if any(gap((x, y, x, y), (b.cx - w, b.cy - d, b.cx + w, b.cy + d)) < r + 1e-9 for x, y, r in trees + bushes):
            err.append(f"tree: {_name(p)} stands in a trunk or a bush")
    dark, at = dark_face(g, lay["line"])
    if dark > MAX_DARK:
        err.append(f"dark: {dark:.1f} m of the outer face at {_name(at)}")
    return err


def check(lay, trial, need=MIN_TOWERS):
    """Everything wrong with one layout: [] or lines that name the plan, the size and the piece."""
    err = check_line(lay) + check_towers(lay, need) + check_posts(lay)
    if len(lay["pieces"]) > MAX_PIECES:
        err.append(f"size: {len(lay['pieces'])} pieces, more than {MAX_PIECES}")
    if len({ident(p) for p in lay["pieces"]}) != len(lay["pieces"]):
        err.append("size: a piece is in the plan twice")
    err += check_map(lay, trial)
    return [f"{lay['plan']} S0 {lay['s0']} T {lay['towers']}: {e}" for e in err]


def check_together(lays, trial):
    """The plans of one village on top of each other, as after switches: each piece stands already or still fits, and all
    their lights stay within the light budget."""
    g, err = trial.g, []
    trial.reset()
    have = _standing(g)
    for lay in lays:
        for p in lay["pieces"]:
            if ident(p) in have:
                continue
            x, y = spot(g, p)
            why = g.can_place(p[0], x, y, f=p[3])
            if why is not None or g.place_building(p[0], x, y, f=p[3], done=True) is None:
                err.append(f"switch to {lay['plan']}: {_name(p)}: {why}")
            have.add(ident(p))
    lit = g.lit_share()
    if len(g.lights) > MAX_LIGHTS:
        err.append(f"lights: {len(g.lights)}, more than {MAX_LIGHTS}")
    if lit > MAX_LIT:
        err.append(f"lights: {lit:.1%} of the land lit, more than {MAX_LIT:.0%}")
    return [f"S0 {lays[0]['s0']} T {lays[0]['towers']}: {e}" for e in err]
