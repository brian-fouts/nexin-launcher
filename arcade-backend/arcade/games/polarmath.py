"""Polar Pickup level math (docs/arcade/polar-pickup.md, plan step 11 design brief, "Words").

One place for the measures the brief defines, used by levels.py (each level's par) and by the tests:
the solution path, ground share, estimated time, launch tolerance of bootless straights and seal margins.
Pure functions over a level dict (map rows + enemies); no simulation.

- Path: the shortest tile path S -> E over non-deadly, non-rock tiles (4-neighbour). Of the shortest paths, the one with
  the fewest turns (what a player walks). Boots (B) lie in a row right across the way, so every path picks them up.
- Ground share: path tiles on ground (packed snow, pads) / path tiles. Ice = `.` and `f`.
- Estimated time: sum over path tiles of 32 / speed (ice 210, fast 346.5, walk 150 u/s) + 0.6 s a turn + 2.0 s a seal.
- Launch tolerance of a bootless straight (width w, length L tiles): atan((w*32/2 - 9) / (32*L)) in degrees.
- Seal margin: half-cycle (patrol length / v + 0.25) - road blocked ((w + 1.25) / v) - crossing ((1.25 + w) / 6.56),
  v = 70 * speed * difficulty / 32 tiles/s.
"""
import heapq
import math

UNITS = 32
SPEED = {".": 210.0, "f": 346.5}
WALK = 150.0
TURN_COST, SEAL_COST = 0.6, 2.0
GROUND = set("_SCEB")
ICE = set(".f")
BLOCKED = set("#r")
SCREEN = (32, 19.2)  # one screen at play zoom (escapeCamera VIEW_TILES), as icegen.SCREEN_TILES
DIRS = [(1, 0), (0, 1), (-1, 0), (0, -1)]


def find(L, ch):
    return [(c, r) for r, row in enumerate(L["map"]) for c, x in enumerate(row) if x == ch]


def at(L, c, r):
    m = L["map"]
    return m[r][c] if 0 <= r < len(m) and 0 <= c < len(m[r]) else "#"


def _leg(L, a, b, blocked=frozenset()):
    """Fewest-tiles, then fewest-turns path from a to b (list of (c, r)), or None."""
    best = {}
    heap = [(0, 0, a, None, (a,))]
    while heap:
        n, turns, cell, d, path = heapq.heappop(heap)
        if cell == b:
            return list(path)
        if best.get((cell, d), (1 << 30, 0)) <= (n, turns):
            continue
        best[(cell, d)] = (n, turns)
        for nd in DIRS:
            nxt = (cell[0] + nd[0], cell[1] + nd[1])
            if at(L, *nxt) in BLOCKED or nxt in blocked:
                continue
            t = turns + (d is not None and nd != d)
            if best.get((nxt, nd), (1 << 30, 0)) <= (n + 1, t):
                continue
            heapq.heappush(heap, (n + 1, t, nxt, nd, path + (nxt,)))
    return None


def path(L, blocked=frozenset()):
    """The solution path S -> E, or None when the exit can't be reached."""
    return _leg(L, find(L, "S")[0], find(L, "E")[0], blocked)


def turns(p):
    out, d = 0, None
    for a, b in zip(p, p[1:]):
        nd = (b[0] - a[0], b[1] - a[1])
        out += d is not None and nd != d
        d = nd
    return out


def turn_tiles(p):
    """Tiles where the path changes direction."""
    return [p[i] for i in range(1, len(p) - 1)
            if (p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) != (p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1])]


def tile_time(ch):
    return UNITS / SPEED.get(ch, WALK)


def seals(L):
    return [e for e in L.get("enemies", []) if e["type"] == "patrol"]


def est_time(L, p=None):
    p = p or path(L)
    return sum(tile_time(at(L, *t)) for t in p) + TURN_COST * turns(p) + SEAL_COST * len(seals(L))


def stretch_time(L, p, i, j):
    """Estimated time of the path from index i to j (turns inside it, no seal waits)."""
    seg = p[i:j + 1]
    return sum(tile_time(at(L, *t)) for t in seg) + TURN_COST * turns(seg)


def par(L):
    """1.5 x the estimated time, whole seconds (the time bonus counts seconds under it)."""
    return round(1.5 * est_time(L))


def ground_share(L, p=None):
    p = p or path(L)
    return sum(at(L, *t) in GROUND for t in p) / len(p)


def screens(L):
    m = L["map"]
    return len(m[0]) * len(m) / (SCREEN[0] * SCREEN[1])


def tolerance(w, length):
    return math.degrees(math.atan((w * UNITS / 2 - 9) / (UNITS * length)))


def ice_component(L, cell):
    """Every ice tile 4-connected to `cell`."""
    seen, todo = {cell}, [cell]
    while todo:
        c, r = todo.pop()
        for dc, dr in DIRS:
            n = (c + dc, r + dr)
            if n not in seen and at(L, *n) in ICE:
                seen.add(n)
                todo.append(n)
    return seen


def boots_index(L, p):
    """Index on the path where boots are picked up (the first B tile; len(p) when it has none)."""
    return next((i for i, t in enumerate(p) if at(L, *t) == "B"), len(p))


def bootless_straights(L, p=None):
    """Ice stretches entered before the boots: [{tiles, dir, w, len, tol, start, end}] (start/end: path indices)."""
    p = p or path(L)
    bi = boots_index(L, p)
    out, done = [], set()
    for i in range(1, bi):
        if at(L, *p[i]) in ICE and p[i] not in done:
            comp = ice_component(L, p[i])
            done |= comp
            d = (p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])
            cs, rs = [c for c, _ in comp], [r for _, r in comp]
            along, across = (max(cs) - min(cs) + 1, max(rs) - min(rs) + 1) if d[0] else (max(rs) - min(rs) + 1, max(cs) - min(cs) + 1)
            j = i
            while j + 1 < len(p) and p[j + 1] in comp:
                j += 1
            out.append({"tiles": comp, "dir": d, "w": across, "len": along, "tol": tolerance(across, along),
                        "start": i, "end": j, "rect": len(comp) == along * across})
    return out


def shortcut_saving(L, s, p=None):
    """For a bootless straight `s`: (saving as a share of the safe route's stretch time, safe path) when the level can
    be finished without it; None when it is required."""
    p = p or path(L)
    safe = path(L, blocked=frozenset(s["tiles"]))
    if safe is None:
        return None
    # the stretch: from where the two routes part to where they meet again
    i = 0
    while i < min(len(p), len(safe)) and p[i] == safe[i]:
        i += 1
    j, k = len(p) - 1, len(safe) - 1
    while j > 0 and k > 0 and p[j] == safe[k]:
        j, k = j - 1, k - 1
    fast = stretch_time(L, p, i - 1, j + 1)
    slow = stretch_time(L, safe, i - 1, k + 1)
    return (slow - fast) / slow, safe


def seal_margin(e, w=3, mult=1.0):
    pts = e["path"]
    length = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:]))
    v = 70 * e.get("speed", 1.0) * mult / UNITS
    return length / v + 0.25 - (w + 1.25) / v - (1.25 + w) / (SPEED["."] / UNITS)


def seal_crossing(L, e, p):
    """Index of the path tile nearest the seal's patrol (where you cross it)."""
    pts = e["path"]
    (a, b) = pts[0], pts[-1]

    def d(t):
        # distance from tile t to the segment a-b (patrols are straight)
        ax, ay, bx, by = a[0], a[1], b[0], b[1]
        L2 = (bx - ax) ** 2 + (by - ay) ** 2 or 1
        u = max(0.0, min(1.0, ((t[0] - ax) * (bx - ax) + (t[1] - ay) * (by - ay)) / L2))
        return math.hypot(t[0] - ax - u * (bx - ax), t[1] - ay - u * (by - ay))
    return min(range(len(p)), key=lambda i: (d(p[i]), i))


def seal_patrol_tiles(e):
    a, b = e["path"][0], e["path"][-1]
    n = int(max(abs(b[0] - a[0]), abs(b[1] - a[1])))
    return [(round(a[0] + (b[0] - a[0]) * k / n), round(a[1] + (b[1] - a[1]) * k / n)) for k in range(n + 1)]


def road_width(L, e, p):
    """Width of the ice road where the seal crosses it: ice tiles across the path's heading two tiles before and after
    the crossing (the crossing itself is a plus: the patrol's arm runs across there), the wider of the two."""
    i = seal_crossing(L, e, p)
    best = 0
    for j in (i - 2, i + 2):
        if not (1 <= j < len(p) - 1) or at(L, *p[j]) not in ICE:
            continue
        a, b = p[j - 1], p[j + 1]
        d = (b[0] - a[0], b[1] - a[1])
        side = (0, 1) if d[0] else (1, 0)
        c, r = p[j]
        w = 1
        for s in (1, -1):
            k = 1
            while at(L, c + side[0] * s * k, r + side[1] * s * k) in ICE:
                w, k = w + 1, k + 1
        best = max(best, w)
    return best or 3


def checkpoints(L):
    """Checkpoint tiles in band order (levels list them in `bands`)."""
    return [tuple(t) for b in L.get("bands", []) for t in b]


def survey(L):
    """The numbers the game-designer reviews, per level."""
    p = path(L)
    t = est_time(L, p)
    st = bootless_straights(L, p)
    return {"path": len(p), "ground": round(ground_share(L, p), 3), "time": round(t, 1), "par": par(L),
            "turns": turns(p), "screens": round(screens(L), 2), "seals": len(seals(L)),
            "margins": [round(seal_margin(e), 2) for e in seals(L)],
            "margins_hard": [round(seal_margin(e, mult=1.25), 2) for e in seals(L)],
            "bootless": [(round(s["tol"], 1), s["w"], s["len"]) for s in st]}
