"""Shroom World levels, generated from a seed: one linear road per level, race-checkpoint bands across it.

Owner, 2026-12-08: "Maps should be linear and checkpoints should be a point towards progressing towards the end. they
shouldn't be a platform you go to if you want, they are like the checkpoint on a racing game - it goes all the way
across the road". Earlier: 20-screen scrolling maps, 3-7 minutes a level, safe brick checkpoints, mutants that walk far
off the path on level 1 and shorter later, the path narrow far more often. Brief (numbers, words, Done means):
docs/arcade/escape-games.md "Shroom World brief: linear maps + race checkpoints".

How a level is made (build):
1. A self-avoiding walk over coarse 4x4 cells (icegen._segments): a 3-tile corridor plus a 1-tile void bank, so two
   lanes never touch and the road has exactly one way through.
2. Legs planned in cells (start, bands, exit), each about LEG_AIM seconds: warm-up, the level's new hazard, normal,
   breather, last (hardest). One hazard spot every 2+ straight cells, a band at a straight cell when the leg is done.
3. The route line holds one lateral offset per piece (cell to cell) and jogs sideways at cell centres (never at a
   hazard or a band); each route tile gets a road width 1-3 that stays within 1 tile of the line.
4. Hazards from the level's table, each checked on the real tiles (its reach overlaps no other reach, touches no other
   stretch of road and keeps clear of the bands), then the one magic shroom inside a hazard's reach.
5. survey() measures the finished level (the tests use the same numbers); generate() keeps the first attempt that
   passes every check. Runs once per level at import of levels.py, never in a tick.
"""
import math
import random
import statistics
from collections import deque

from .escape import ENEMY_R, R, TURN_PAUSE, T
from .icegen import CS, DIRS, SCREEN_TILES

WALK = 75.0  # Shroom World walks at half escape.WALK (owner: "half it")
TPS = WALK / T  # tiles per second on foot (2.34)
MIN_TIME, MAX_TIME = 180.0, 420.0  # owner: 3 to 7 minutes
TARGET_TIME = (210.0, 360.0)  # what generate() aims for inside that
MIN_SCREENS = 20
HIT = (R + ENEMY_R) / T  # a monster's body kills within this many tiles of its centre (0.625)
BODY = R / T  # a blast ring kills a player whose body overlaps it (0.28)
BLAST = 0.35  # escape.py boom default blast time
HARD = 1.25  # enemy_mult on hard
AFTER, BEFORE = 6, 2  # N: no hazard reach within 6 route tiles after a band or 2 before it
LEG_TIME = (40.0, 70.0)  # seconds of estimated time between gates
LEG_AIM = {"warm-up": 50.0, "new": 55.0, "normal": 58.0, "breather": 48.0, "last": 50.0}  # planning, seconds
READ = 1.0  # seconds to read a hazard before going (estimate)
TURN_COST = 0.15  # seconds per change of direction along the route (estimate)
CELL_TIME = CS / TPS + 0.35  # planning: one coarse cell of route, walk + its share of turns
ROLE_W1 = {"warm-up": -0.1, "last": 0.15}  # each leg's share of 1-wide road over the rest (the breather leg is all wide)

# Per level (brief tables). legs = hazard spots per leg (warm-up, new, normal, breather, last). p1 = chance a free run of
# road is 1 wide (the last leg a bit more), calibrated so the measured width-1 share lands inside w1.
LEVELS = {
    1: {"new": "cross", "types": ["cross"], "w1": (0.35, 0.50), "w1c": 0.425, "count": (18, 26), "min_margin": 4.0,
        "clear": 3, "w1_haz": 0.0, "legs": [0, 7, 7, 2, 9],
        "cross": {"speed": 0.6, "off": (5, 6)}},
    2: {"new": "volley", "types": ["cross", "volley"], "w1": (0.45, 0.55), "w1c": 0.5, "count": (22, 30),
        "min_margin": 3.0, "clear": 3, "w1_haz": 0.0, "legs": [4, 7, 7, 2, 9],
        "cross": {"speed": 0.75, "off": (4, 5)}, "volley": {"every": (4.4, 5.4), "fuse": 1.8}},
    3: {"new": "flail", "types": ["cross", "volley", "flail"], "w1": (0.55, 0.65), "w1c": 0.6, "count": (26, 36),
        "min_margin": 2.2, "clear": 2, "w1_haz": 0.40, "haz_w1": 0.35, "legs": [5, 7, 7, 3, 9],
        "cross": {"speed": 0.9, "off": (4, 5)}, "volley": {"every": (3.6, 4.4), "fuse": 1.6},
        "flail": {"speed": (0.8, 0.9)}},
    4: {"new": "haunt", "types": ["cross", "volley", "flail", "haunt"], "w1": (0.60, 0.70), "w1c": 0.65,
        "count": (28, 40), "min_margin": 1.6, "clear": 2, "w1_haz": 0.55, "haz_w1": 0.5, "legs": [4, 6, 6, 6, 2, 8],
        "cross": {"speed": 0.9, "off": (3, 4)}, "volley": {"every": (3.0, 3.8), "fuse": 1.4},
        "flail": {"speed": (0.95, 1.1)}, "haunt": {"speed": 0.8, "len": (7, 9), "max_s": 4.0}},
    5: {"new": "dragon", "types": ["cross", "volley", "flail", "haunt", "dragon"], "w1": (0.65, 0.75), "w1c": 0.7,
        "count": (30, 45), "min_margin": 1.1, "clear": 1, "w1_haz": 1.0, "haz_w1": 0.9, "legs": [5, 7, 7, 7, 3, 9],
        "cross": {"speed": 1.0, "off": (3, 3)}, "volley": {"every": (2.6, 3.2), "fuse": 1.2},
        "flail": {"speed": (1.1, 1.3)}, "haunt": {"speed": 0.8, "len": (5, 7), "max_s": 3.0},
        "dragon": {"every": (3.0, 3.8), "fuse": 1.2}},
}
WHAT = {"cross": "a mutant", "volley": "an archer's arrow", "flail": "a troll's flail", "haunt": "a necromancer",
        "dragon": "a dragon's fire"}


def roles(n):
    """The part each of n legs plays: warm-up, the new hazard, normal ..., a breather, the last (hardest)."""
    return ["warm-up", "new"] + ["normal"] * (n - 4) + ["breather", "last"]


def kind(e):
    """The brief's name for an enemy dict."""
    if e["type"] == "patrol":
        return "cross"
    if e["type"] == "boom":
        return "dragon" if e.get("by") == "fire-dragon" else "volley"
    return {"spin": "flail", "chase": "haunt"}[e["type"]]


# ------------------------------------------------------------------------------------------------ hazard math
def margin(e, width=1, mult=1.0):
    """The brief's margin (s): the clear window per cycle on the road minus the time to walk through its reach."""
    if e["type"] == "patrol":
        (ax, ay), (bx, by) = e["path"]
        v = 70 * e.get("speed", 1.0) * mult / T  # tiles/s
        return math.hypot(bx - ax, by - ay) / v + TURN_PAUSE - (width + 2 * HIT) / v - 2 * HIT / TPS
    if e["type"] == "boom":
        return e["every"] - e.get("blast", BLAST) - (2 * e["radius"] + 2 * BODY) / TPS
    if e["type"] == "spin":
        w = 1.6 * e.get("speed", 1.0) * mult  # rad/s
        inner = e["radius"] / e.get("balls", 1)  # the slowest ball takes longest to pass
        return 2 * math.pi / (e.get("arms", 1) * w) - 2 * HIT / (w * inner) - (e["radius"] + HIT) / TPS
    # chase: the head start you keep walking through its zone (the time it needs for the zone minus yours)
    c0, r0, c1, r1 = e["zone"]
    zl = max(c1 - c0, r1 - r0) + 1
    return zl / (60 * e.get("speed", 1.0) * mult / T) - zl / TPS


def wait(e, width=1):
    """Expected seconds waiting for a window when you arrive at a random moment (for the time estimate)."""
    if e["type"] == "patrol":
        (ax, ay), (bx, by) = e["path"]
        v = 70 * e.get("speed", 1.0) / T
        cycle = 2 * (math.hypot(bx - ax, by - ay) / v + TURN_PAUSE)
        u = (width + 2 * HIT) / v + 2 * HIT / TPS
        return u * u / cycle  # it crosses the road twice a cycle
    if e["type"] == "boom":
        u = e.get("blast", BLAST) + (2 * e["radius"] + 2 * BODY) / TPS
        return u * u / (2 * e["every"])
    if e["type"] == "spin":
        w = 1.6 * e.get("speed", 1.0)
        rev = 2 * math.pi / w
        u = 2 * HIT / (w * e["radius"] / e.get("balls", 1)) + (e["radius"] + HIT) / TPS
        return e.get("arms", 1) * u * u / rev  # one wait each side of the troll
    return 0.0


def _box_gap(lo, hi, t):
    return max(0.0, lo - (t + 0.5), (t - 0.5) - hi)


def reach(e):
    """Every tile the hazard can kill on (a tile counts when any point of it is in range)."""
    out = set()
    if e["type"] == "patrol":
        (ax, ay), (bx, by) = e["path"]
        x0, x1, y0, y1 = min(ax, bx), max(ax, bx), min(ay, by), max(ay, by)
        for x in range(x0 - 1, x1 + 2):
            for y in range(y0 - 1, y1 + 2):
                if math.hypot(_box_gap(x0, x1, x), _box_gap(y0, y1, y)) < HIT:
                    out.add((x, y))
        return out
    if e["type"] == "chase":
        c0, r0, c1, r1 = e["zone"]
        return {(x, y) for x in range(c0 - 1, c1 + 2) for y in range(r0 - 1, r1 + 2)}  # zone + 0.63 (a 1-tile ring)
    cx, cy = e["c"]
    rad = e["radius"] + (BODY if e["type"] == "boom" else HIT)
    k = int(rad) + 1
    for x in range(cx - k, cx + k + 1):
        for y in range(cy - k, cy + k + 1):
            if math.hypot(_box_gap(cx, cx, x), _box_gap(cy, cy, y)) < rad:
                out.add((x, y))
    return out


# ------------------------------------------------------------------------------------------------ geometry
PAD = 10  # void round the coarse grid, so a mutant's round never runs off the map


def _centre(cell):
    return PAD + cell[0] * CS + 2, PAD + cell[1] * CS + 2


def _perp(d):
    return (0, 1) if d[0] else (1, 0)


def _add(a, b, k=1):
    return (a[0] + b[0] * k, a[1] + b[1] * k)


def _route(cells, dirs, o):
    """The route line: tiles in order, and per tile the frames (lateral axis, line offset) its road is measured in."""
    tiles, frames, index = [], [], {}

    def emit(t, fr):
        if tiles and tiles[-1] == t:
            frames[-1] = frames[-1] + fr
            return
        if t in index:
            raise ValueError("route crosses itself")
        index[t] = len(tiles)
        tiles.append(t)
        frames.append(list(fr))

    a = _add(_centre(cells[0]), _perp(dirs[0]), o[0])
    for k, d in enumerate(dirs):
        p = _perp(d)
        cc = _centre(cells[k + 1])
        b = _add(cc, p, o[k])
        if k + 1 < len(dirs) and dirs[k + 1] != d:  # a turn in cell k+1: run on to the next piece's lane
            b = _add(b, _perp(dirs[k + 1]), o[k + 1])
        t = a
        emit(t, [(p, o[k])])
        while t != b:
            t = _add(t, d)
            emit(t, [(p, o[k])])
        if k + 1 < len(dirs):
            if dirs[k + 1] == d and o[k + 1] != o[k]:  # a jog sideways at the centre of cell k+1
                s = 1 if o[k + 1] > o[k] else -1
                for lat in range(o[k] + s, o[k + 1] + s, s):  # (a 2-tile jog's middle tile runs sideways)
                    emit(_add(cc, p, lat), [] if lat == o[k + 1] else [(_perp(p), 0)])
                a = _add(cc, p, o[k + 1])
            else:
                a = b
    return tiles, frames, index


def _span(w, o, side):
    """Lateral range (lo, hi) of a road w wide round a line at offset o, inside the corridor (-1..1), within 1 of o."""
    if w >= 3 and o == 0:
        return -1, 1
    if w >= 2:
        if o == 0:
            return (0, 1) if side > 0 else (-1, 0)
        return (0, 1) if o > 0 else (-1, 0)
    return o, o


def _bfs(roads, s, blocked=()):
    dist, q = {s: 0}, deque([s])
    while q:
        x, y = q.popleft()
        for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if n in roads and n not in dist and n not in blocked:
                dist[n] = dist[(x, y)] + 1
                q.append(n)
    return dist


# ------------------------------------------------------------------------------------------------ build
def _room(used, head, gw, gh, enough):
    """How many free cells the walk can still reach from `head` (stops counting at `enough`)."""
    seen, q = {head}, [head]
    while q and len(seen) < enough:
        x, y = q.pop()
        for dx, dy in DIRS:
            c = (x + dx, y + dy)
            if 0 <= c[0] < gw and 0 <= c[1] < gh and c not in used and c not in seen:
                seen.add(c)
                q.append(c)
    return len(seen)


def _walk(rng, start, want, gw, gh):
    """A self-avoiding walk of straights (1-7 cells, mostly turning at each end) that never boxes itself in (each
    straight must leave room for the rest of the walk) and keeps away from its own earlier lanes where it can, so the
    mutants have void to walk out into. Cells in order, from `start`."""
    cells, used, last = [start], {start}, None
    while len(cells) < want:
        options = [d for d in DIRS if last is None or (d != last and d != (-last[0], -last[1]))]
        options += [last] if last else []  # boxed in on both sides: carry straight on
        recent = set(cells[-3:])
        cands = []
        for d in options:
            for length in range(1, 8):
                cs = [(cells[-1][0] + d[0] * k, cells[-1][1] + d[1] * k) for k in range(1, length + 1)]
                if not all(0 <= x < gw and 0 <= y < gh and (x, y) not in used for x, y in cs):
                    break
                crowd = sum((x + dx, y + dy) in used and (x + dx, y + dy) not in recent
                            for x, y in cs for dx in (-2, -1, 0, 1, 2) for dy in (-2, -1, 0, 1, 2))
                cands.append((2 * crowd / length + (length == 1) * 2 + (d == last) * 3 + rng.random() * 1.5, d, cs))
        cands.sort(key=lambda c: c[0])
        best = None
        for score, d, cs in cands:  # the best-scoring straight that leaves room for the rest of the walk
            left = want - len(cells) - len(cs)
            if left <= 0 or _room(used | set(cs), cs[-1], gw, gh, left + 1) > left:
                best = (score, d, cs)
                break
        if best is None:
            return cells
        _, last, cs = best
        cells += cs
        used.update(cs)
    return cells


def build(seed, name, hint, level, gw=44, gh=30):
    """One attempt: a level dict plus its survey, or None."""
    cfg = LEVELS[level]
    rng = random.Random(seed)
    start = (rng.randrange(1, 4), rng.randrange(2, gh - 2))
    cells = _walk(rng, start, 200, gw, gh)
    dirs = [(b[0] - a[0], b[1] - a[1]) for a, b in zip(cells, cells[1:])]
    straight = lambda k: 0 < k < len(dirs) and dirs[k - 1] == dirs[k]

    # legs, in cells: hazard spots spread through each leg, a band at a straight cell once the leg's time is used
    legs = cfg["legs"]
    bands, spots = [], []  # band cells; (cell, leg, kind)
    k = 0
    new, known = cfg["new"], [t for t in cfg["types"] if t != cfg["new"]]
    for j, n in enumerate(legs):
        aim = LEG_AIM[roles(len(legs))[j]]
        want = max(int((aim - n * (READ + 0.6)) / CELL_TIME), 2 * n + (3 if j == len(legs) - 1 else 4))
        lo, hi = k + (2 if j == 0 else 3), k + want - 3
        prev = -99
        for s in range(n):
            target = lo + (hi - lo) * s / max(1, n - 1) if n > 1 else (lo + hi) / 2
            first = j == 1 and s == 0
            kinds = [new] if first else (known if j == 0 else cfg["types"])
            if not kinds:
                continue
            weights = [3 if t == new else 2 if t == "cross" and level <= 2 else 1 for t in kinds]
            kd = rng.choices(kinds, weights)[0]
            gap = 3 if kd == "haunt" or (spots and spots[-1][2] == "haunt") else 2
            c = max(int(target), prev + gap)
            if kd == "haunt":  # a necromancer's room needs three straight cells in a row; none close by: another kind
                h = next((q for q in range(c, min(c + (12 if first else 4), len(dirs) - 1))
                          if straight(q - 1) and straight(q) and straight(q + 1)), None)
                if h is None and first:
                    return None
                if h is None:
                    kd = rng.choice([t for t in kinds if t != "haunt"])
                    c = max(int(target), prev + 2)
                else:
                    c = h
            while c < len(dirs) and not straight(c):
                c += 1
            if c >= len(dirs) - 1:
                return None
            spots.append((c, j, kd))
            prev = c
        if j < len(legs) - 1:
            c = max(k + want, prev + 3)
            while c < len(dirs) and not straight(c):
                c += 1
            if c >= len(dirs) - 1:
                return None
            bands.append(c)
            k = c
        else:
            k = max(k + want, prev + 2)
    if k >= len(cells):
        return None
    cells, dirs = cells[:k + 1], dirs[:k]

    # the line's lateral offset per piece: locked (no jog) round bands and hazards, wandering elsewhere
    o = [None] * len(dirs)

    def lock(ps, val):
        got = {o[q] for q in ps if o[q] is not None}
        if len(got) > 1 or (got and val is not None and got != {val}):
            return False
        v = got.pop() if got else (val if val is not None else rng.choice((-1, 0, 1)))
        for q in ps:
            o[q] = v
        return True

    # hazards on 1-wide road: none on levels 1-2, else up to the level's share, the last leg's first (the narrowest)
    first_new = min(s[0] for s in spots if s[1] == 1)
    can = [c for c, j, kd in spots if kd != "haunt" and c != first_new]
    rng.shuffle(can)
    can.sort(key=lambda c: -max(s[1] for s in spots if s[0] == c))
    narrow_set = set(can[:int(cfg.get("haz_w1", 0.0) * len(spots))])
    wide_spot = {}  # cell -> 2: needs width >= 2, 1: 1 wide
    for c, j, kd in spots:
        need = 1 if c in narrow_set else 2
        wide_spot[c] = need
        ps = [c - 2, c - 1, c, c + 1] if kd == "haunt" else [c - 1, c]
        if not lock(ps, 0 if need >= 2 else None):
            return None
    for c in bands:
        if not lock([c - 1, c], 0):
            return None
    lock([0], 0)
    lock([len(dirs) - 1], 0)
    for q in range(len(dirs)):
        if o[q] is None:
            o[q] = o[q - 1] if q and rng.random() < 0.45 else rng.choice((-1, 0, 1))
    try:
        route, frames, index = _route(cells, dirs, o)
    except ValueError:
        return None
    n = len(route)
    centre_i = lambda c, q: index[_add(_centre(cells[c]), _perp(dirs[q]), o[q])]
    band_i = [centre_i(c, c) for c in bands]
    gates = [-1] + band_i + [n]
    leg_of = [0] * n
    for j in range(len(gates) - 1):
        for i in range(max(0, gates[j]), min(n, gates[j + 1] + 1)):
            leg_of[i] = j

    ROLE = roles(len(legs))
    # road width per route tile: the forced stretches first (start, exit, bands, hazards, the breather leg), then the
    # rest in runs of 2-5 tiles, narrow or wide so each leg lands on its share of 1-wide road (error diffusion)
    forced = {}
    for q in (0, 1, n - 2, n - 1):  # roomy start and exit
        forced[q] = (3, 1)
    for bi in band_i:
        w, sd = rng.choice((2, 3)), rng.choice((-1, 1))
        for q in range(bi - 2, bi + 3):
            forced[q] = (w, sd)
    spot_i = {}
    for c, j, kd in spots:
        ci = centre_i(c, c)
        spot_i[c] = ci
        need = wide_spot[c]
        if kd == "haunt":
            rows, w, sd = range(ci - 2, ci + 3), rng.choice((2, 3)), rng.choice((-1, 1))
        elif need == 1:  # may stand on 1-wide road: the free runs decide
            continue
        else:  # wide where it stands (level 1: a tile either way too, so it can slide)
            rows, w, sd = range(ci - 1, ci + 2) if level == 1 else (ci,), rng.choice((2, 3)), rng.choice((-1, 1))
        for q in rows:
            if 0 <= q < n:
                forced[q] = (w, sd)
    for i in range(n):
        if ROLE[leg_of[i]] == "breather" and forced.get(i, (1,))[0] < 2:
            forced[i] = (rng.choice((2, 2, 3)), rng.choice((-1, 1)))
    # 1-wide road on the free tiles: each leg lands on its share (counted on straight tiles, as survey() measures it),
    # the warm-up a bit under the level's centre, the last leg the most, the whole level on its centre
    flat = [i in (0, n - 1) or route[i][0] - route[i - 1][0] == route[i + 1][0] - route[i][0]
            and route[i][1] - route[i - 1][1] == route[i + 1][1] - route[i][1] for i in range(n)]
    nl = len(ROLE)
    per, per_free, per_fn = [0] * nl, [0] * nl, [0] * nl
    for i in range(n):
        if flat[i]:
            per[leg_of[i]] += 1
            if i in forced:
                per_fn[leg_of[i]] += forced[i][0] == 1
            else:
                per_free[leg_of[i]] += 1
    nb = [j for j, r in enumerate(ROLE) if r != "breather"]
    x = (cfg["w1c"] * sum(per) - sum(ROLE_W1.get(ROLE[j], 0.0) * per[j] for j in nb)) / sum(per[j] for j in nb)
    goal = [0.0] * nl
    for j in nb:
        goal[j] = min(0.98, max(0.0, ((x + ROLE_W1.get(ROLE[j], 0.0)) * per[j] - per_fn[j]) / max(1, per_free[j])))
    width, side = [1] * n, [1] * n
    for i in forced:
        width[i], side[i] = forced[i]
    done, narrow, leg_now = 0, 0.0, -1
    i = 0
    while i < n:
        if i in forced:
            i += 1
            continue
        if leg_of[i] != leg_now:
            leg_now, done, narrow = leg_of[i], 0, 0.0
        run = rng.randint(2, 5)
        k = i
        while k < min(n, i + run) and k not in forced and leg_of[k] == leg_now:
            k += 1
        f = sum(flat[i:k])
        go_narrow = narrow + f / 2 <= goal[leg_now] * (done + f) + rng.uniform(-1.0, 1.0)
        w, sd = (1 if go_narrow else rng.choice((2, 2, 3))), rng.choice((-1, 1))
        for q in range(i, k):
            width[q], side[q] = w, sd
        done += f
        narrow += f * (w == 1)
        i = k

    # paint
    grid = [["#"] * (gw * CS + 1 + 2 * PAD) for _ in range(gh * CS + 1 + 2 * PAD)]
    cross = []
    for i, t in enumerate(route):
        tiles = {t}
        for p, off in frames[i]:
            lo, hi = _span(width[i], off, side[i])
            tiles.update(_add(t, p, lat - off) for lat in range(lo, hi + 1))
        cross.append(tiles)
        for x, y in tiles:
            grid[y][x] = "_"
    band_tiles = []
    for bi in band_i:
        tiles = [t for q in (bi - 1, bi, bi + 1) for t in sorted(cross[q])]
        for x, y in tiles:
            grid[y][x] = "C"
        band_tiles.append(tiles)
    roads = {(x, y) for y, row in enumerate(grid) for x, ch in enumerate(row) if ch != "#"}
    owner = _owners(roads, route, index)
    if owner is None:
        return None
    near_band = {(x + dx, y + dy) for b in band_tiles for x, y in b for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    quiet = [(bi - 1 - BEFORE, bi + 1 + AFTER) for bi in band_i]  # covered route indices may not touch these

    # hazards, in route order
    enemies, taken, last_cov = [], set(), None
    gh_, gw_ = len(grid), len(grid[0])
    new_seen = False
    for c, j, kd in spots:
        ci = spot_i[c]
        if j == 1 and not new_seen:
            tries = [new]  # leg 2 opens with the new hazard, alone
        else:
            others = [t for t in (known if j == 0 else cfg["types"]) if t != kd and t != "haunt"]
            rng.shuffle(others)
            tries = [kd] + ([] if kd == "haunt" else others)
        slide = [ci + s_ for s_ in (0, 1, -1) if frames[ci + s_] == frames[ci]
                 and abs(route[ci + s_][0] - route[ci][0]) + abs(route[ci + s_][1] - route[ci][1]) == abs(s_)
                 and (wide_spot[c] == 1 or width[ci + s_] >= 2)]
        for kd2, e in [(k_, e_) for k_ in tries for at in slide for e_ in _hazard(k_, at, route, frames, width, side, cfg, rng)]:
            rch = reach(e)
            if any(not (0 <= x < gw_ and 0 <= y < gh_) for x, y in rch):
                continue
            if rch & taken & roads:  # reaches never share a road tile (crossing in the void is harmless: it kills first)
                continue
            if rch & near_band:
                continue
            cov = sorted({owner[t] for t in rch if t in roads})
            if not cov or cov[-1] - cov[0] + 1 != len(cov) or cov[0] <= 2 or cov[-1] >= n - 3:
                continue
            if any(cov[0] <= b and cov[-1] >= a for a, b in quiet):
                continue
            if last_cov is not None and cov[0] - last_cov - 1 < cfg["clear"]:
                continue
            if kd2 == "haunt" and (cov[-1] - cov[0] - 1) / TPS > cfg["haunt"]["max_s"]:
                continue
            enemies.append(e)
            taken |= rch
            last_cov = cov[-1]
            if j == 1:
                new_seen = True
            break

    # the one magic shroom: inside a hazard's reach, about two thirds of the way along, never near a band
    cands = []
    for e in enemies:
        if kind(e) in ("cross", "volley", "flail"):
            t = tuple(e["c"]) if "c" in e else None
            if e["type"] == "patrol":
                rch = reach(e)
                t = next(q for q in route if q in rch and _on_path(e, q))
            elif e["type"] == "spin":
                t = route[index[t] + 1]
            cands.append((abs(index[t] - 0.66 * n), t))
    for _, (x, y) in sorted(cands):
        if grid[y][x] == "_" and all(max(abs(x - bx), abs(y - by)) >= AFTER for b in band_tiles for bx, by in b):
            grid[y][x] = "o"
            break
    else:
        return None
    (sx, sy), (ex, ey) = route[0], route[-1]
    grid[sy][sx], grid[ey][ex] = "S", "E"

    # crop to the road plus a 9-tile margin (mutants walk out into the void, archers stand there)
    rows_used = [r for r, row in enumerate(grid) if any(ch != "#" for ch in row)]
    cols_used = [c for c in range(len(grid[0])) if any(row[c] != "#" for row in grid)]
    r0, c0 = max(0, rows_used[0] - 9), max(0, cols_used[0] - 9)
    grid = [row[c0:cols_used[-1] + 10] for row in grid[r0:rows_used[-1] + 10]]
    mv = lambda t: [t[0] - c0, t[1] - r0]
    for e in enemies:
        if "path" in e:
            e["path"] = [mv(t) for t in e["path"]]
        if "c" in e:
            e["c"] = mv(e["c"])
        if "zone" in e:
            z = e["zone"]
            e["zone"] = mv(z[:2]) + mv(z[2:])
    level_d = {"name": name, "hint": hint, "death": "fell off the path", "map": ["".join(r) for r in grid],
               "enemies": enemies, "seed": seed, "route": [mv(t) for t in route],
               "bands": [[mv(t) for t in b] for b in band_tiles]}
    return level_d, survey(level_d, level)


def _on_path(e, q):
    (ax, ay), (bx, by) = e["path"]
    return min(ax, bx) <= q[0] <= max(ax, bx) and min(ay, by) <= q[1] <= max(ay, by)


def _owners(roads, route, index):
    """Each road tile's route tile: the nearest one (ties: the earlier). None when a tile is more than 1 tile away."""
    owner = {}
    for x, y in roads:
        best = None
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                i = index.get((x + dx, y + dy))
                if i is not None and (best is None or (dx * dx + dy * dy, i) < best):
                    best = (dx * dx + dy * dy, i)
        if best is None:
            return None
        owner[(x, y)] = best[1]
    return owner


def _hazard(kd, ci, route, frames, width, side, cfg, rng):
    """Enemy dicts for kind kd standing on route tile ci (a straight tile at a cell centre), best first."""
    t = route[ci]
    p, off = frames[ci][0]
    d = (route[ci + 1][0] - t[0], route[ci + 1][1] - t[1])
    p_ = cfg.get(kd, {})
    if kd == "cross":
        lo, hi = _span(width[ci], off, side[ci])
        return [{"type": "patrol", "path": [list(_add(t, p, lo - off - out)), list(_add(t, p, hi - off + out))],
                 "speed": p_["speed"], "off": out, "what": WHAT[kd]}  # off: tiles past each edge, out into the void
                for out in range(p_["off"][1], p_["off"][0] - 1, -1)]
    if kd in ("volley", "dragon"):
        every = round(rng.uniform(*p_["every"]), 1)
        e = {"type": "boom", "c": list(t), "radius": 0.7 if kd == "volley" else 1.4, "every": every,
             "fuse": p_["fuse"], "what": WHAT[kd]}
        if kd == "dragon":
            e["by"] = "fire-dragon"
        return [e]
    if kd == "flail":
        return [{"type": "spin", "c": list(t), "radius": 1.8, "arms": 1, "balls": 2,
                 "speed": round(rng.uniform(*p_["speed"]), 2), "dir": rng.choice((-1, 1)), "what": WHAT[kd]}]
    # haunt: the corridor's full width (lateral -1..1) for len tiles along the road
    zl = rng.randint(*p_["len"])
    mid = _add(t, p, -off)
    h0 = (zl - 1) // 2
    a, b = _add(_add(mid, p, -1), d, -h0), _add(_add(mid, p, 1), d, zl - 1 - h0)
    return [{"type": "chase", "zone": [min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1])],
             "speed": p_["speed"], "what": WHAT[kd]}]


# ------------------------------------------------------------------------------------------------ survey
def survey(L, level):
    """Measure a finished level against the brief. Returns the numbers plus `fails` (empty when it meets it)."""
    cfg = LEVELS[level]
    m = L["map"]
    fails = []

    def need(ok, msg):
        if not ok:
            fails.append(msg)
        return ok

    roads = {(x, y) for y, row in enumerate(m) for x, ch in enumerate(row) if ch != "#"}
    find = lambda ch: [(x, y) for y, row in enumerate(m) for x, c in enumerate(row) if c == ch]
    route = [tuple(t) for t in L["route"]]
    n = len(route)
    index = {t: i for i, t in enumerate(route)}
    S, E = find("S"), find("E")
    need(S == [route[0]] and E == [route[-1]], "route runs from S to E")
    need(len(index) == n and all(t in roads for t in route), "route is on the road and never crosses itself")
    need(all(abs(a[0] - b[0]) + abs(a[1] - b[1]) == 1 for a, b in zip(route, route[1:])), "route steps tile to tile")
    if fails:
        return {"fails": fails}
    # 1. one road, one way through; no pockets; S and E at the ends
    dS, dE = _bfs(roads, route[0]), _bfs(roads, route[-1])
    bfs = dS.get(route[-1], 0)
    need(bfs >= 0.95 * (n - 1), f"BFS {bfs} < 0.95 x route {n - 1}")
    need(dE[route[0]] >= max(dE.values()) - 1 and dS[route[-1]] >= max(dS.values()) - 1, "S and E at the road's ends")
    owner = _owners(roads, route, index)
    need(owner is not None, "a road tile more than 1 tile from the route (a pocket or spur)")
    if owner is None:
        return {"fails": fails}
    # directions and widths (straight tiles: the road across the travel direction)
    step = [(b[0] - a[0], b[1] - a[1]) for a, b in zip(route, route[1:])]
    d_in = [step[0]] + step
    d_out = step + [step[-1]]
    straight = [a == b for a, b in zip(d_in, d_out)]
    width = [None] * n
    for i, t in enumerate(route):
        if straight[i]:
            p = _perp(d_out[i])
            k = 1
            for s in (1, -1):
                q = _add(t, p, s)
                while q in roads:
                    k += 1
                    q = _add(q, p, s)
            width[i] = k
    st = [w for w in width if w is not None]
    w1_share = sum(w == 1 for w in st) / len(st)
    need(cfg["w1"][0] <= w1_share <= cfg["w1"][1], f"width-1 share {w1_share:.2f} outside {cfg['w1']}")
    # 2-4. bands
    bands = [[tuple(t) for t in b] for b in L.get("bands", [])]
    need(set(find("C")) == {t for b in bands for t in b}, "every C tile is in a band")
    spans = []
    for k, b in enumerate(bands):
        rid = sorted(index[t] for t in b if t in index)
        if not need(rid and rid[-1] - rid[0] + 1 == len(rid), f"band {k + 1} crosses the route in one piece"):
            continue
        bs, be = rid[0], rid[-1]
        spans.append((bs, be))
        need(2 <= len(rid) <= 3, f"band {k + 1} depth {len(rid)}")
        around = range(max(0, bs - 1), min(n, be + 2))
        need(all(straight[i] and d_out[i] == d_out[bs] for i in around), f"band {k + 1} not on a straight")
        ws = {width[i] for i in around}
        need(len(ws) == 1 and ws <= {2, 3}, f"band {k + 1} road widths {ws} (2-3, same 1 tile either side)")
        need(len(b) == len(rid) * width[bs], f"band {k + 1} is not the road's full width")
        p = _perp(d_out[bs])
        need(all(m[y][x] in "C#" for t in b for x, y in (_add(t, p), _add(t, p, -1))), f"band {k + 1} has road beside it")
        need(route[-1] not in _bfs(roads, route[0], set(b)), f"band {k + 1} doesn't cut S from E")
    need(spans == sorted(spans), "bands crossed in order")
    need(3 <= len(bands) <= 6, f"{len(bands)} bands")
    band_near = {(x + dx, y + dy) for b in bands for x, y in b for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    # hazards
    hz = []
    for e in L["enemies"]:
        rch = reach(e)
        cov = sorted({owner[t] for t in rch if t in roads})
        if not need(cov and cov[-1] - cov[0] + 1 == len(cov), f"{e['what']} reaches the road in two places"):
            continue
        pos = (cov[0] + cov[-1]) // 2
        w = width[pos] or 1
        legi = sum(be < pos for _, be in spans)
        hz.append({"e": e, "kind": kind(e), "reach": rch, "cov": cov, "pos": pos, "w": w, "leg": legi,
                   "margin": margin(e, w), "hard": margin(e, w, HARD), "wait": wait(e, w) + READ})
    hz.sort(key=lambda h: h["cov"][0])
    for a, b in zip(hz, hz[1:]):
        need(b["cov"][0] - a["cov"][-1] - 1 >= cfg["clear"], f"only {b['cov'][0] - a['cov'][-1] - 1} clear tiles "
             f"between hazards at {a['pos']} and {b['pos']}")
    for i, a in enumerate(hz):
        for b in hz[i + 1:]:
            need(not a["reach"] & b["reach"] & roads, f"reaches overlap at {a['pos']} and {b['pos']}")
        need(not a["reach"] & band_near, f"{a['e']['what']} at {a['pos']} within 1 tile of a band")
        need(all(a["cov"][-1] < bs - BEFORE or a["cov"][0] > be + AFTER for bs, be in spans),
             f"{a['e']['what']} at {a['pos']} within {AFTER} after / {BEFORE} before a band")
        need(a["kind"] in cfg["types"], f"{a['kind']} not allowed on level {level}")
        need(a["margin"] >= cfg["min_margin"], f"{a['kind']} margin {a['margin']:.2f} < {cfg['min_margin']}")
        need(a["hard"] >= 0.5, f"{a['kind']} hard margin {a['hard']:.2f} < 0.5")
        if a["kind"] == "haunt":
            z = a["e"]["zone"]
            inside = sum(z[0] <= x <= z[2] and z[1] <= y <= z[3] for x, y in route)
            need(60 * a["e"]["speed"] < WALK, "necromancer as fast as you")
            need(inside / TPS <= cfg["haunt"]["max_s"], f"haunt zone {inside} tiles along the route")
    # legs
    nl = len(bands) + 1
    gates = [-1] + [bs for bs, _ in spans] + [n]
    ends = [0] + [be + 1 for _, be in spans]
    legs = []
    for j in range(nl):
        a, b = ends[j], gates[j + 1]
        hs = [h for h in hz if h["leg"] == j]
        turns = sum(not straight[i] for i in range(a, b))
        ws = [width[i] for i in range(a, b) if width[i] is not None]
        legs.append({"tiles": b - a, "hazards": len(hs), "w1": sum(w == 1 for w in ws) / max(1, len(ws)),
                     "min_w": min(ws) if ws else 0, "density": len(hs) / max(1, b - a),
                     "time": (b - a) / TPS + sum(h["wait"] for h in hs) + TURN_COST * turns})
    for j, lg in enumerate(legs):
        need(LEG_TIME[0] <= lg["time"] <= LEG_TIME[1], f"leg {j + 1} takes {lg['time']:.0f} s")
    counts = [lg["hazards"] for lg in legs]
    med = statistics.median(counts)
    new = cfg["new"]
    need(all(h["kind"] != new for h in hz if h["leg"] == 0), "new hazard in leg 1")
    if level > 1:
        need(counts[0] <= med and all(h["kind"] != new for h in hz if h["leg"] == 0), "leg 1 isn't a warm-up")
    leg2 = [h for h in hz if h["leg"] == 1]
    need(leg2 and leg2[0]["kind"] == new and leg2[0]["w"] >= 2, f"leg 2 doesn't open with the {new} on a wide road")
    need(sum(h["kind"] == new for h in hz) >= 3, f"fewer than 3 {new}")
    breathers = [j for j in range(nl // 2, nl - 1) if counts[j] <= med / 2 and legs[j]["min_w"] >= 2]
    need(breathers, "no breather leg in the second half")
    need(legs[-1]["density"] >= max(lg["density"] for lg in legs) and legs[-1]["w1"] >= max(lg["w1"] for lg in legs),
         "the last leg isn't the hardest")
    need(cfg["count"][0] <= len(hz) <= cfg["count"][1], f"{len(hz)} hazards (want {cfg['count']})")
    hw1 = sum(h["w"] == 1 for h in hz) / max(1, len(hz))
    need(hw1 <= cfg["w1_haz"], f"{hw1:.2f} of hazards on 1-wide road (max {cfg['w1_haz']})")
    # shroom
    shroom = find("o")
    need(len(shroom) == 1 and any(shroom[0] in h["reach"] for h in hz), "one magic shroom, inside a hazard's reach")
    need(all(max(abs(x - bx), abs(y - by)) >= AFTER for x, y in shroom for b in bands for bx, by in b),
         "magic shroom near a band")
    # time and size
    total = sum(lg["time"] for lg in legs) + sum(be - bs + 1 for bs, be in spans) / TPS
    screens = len(m[0]) * len(m) / (SCREEN_TILES[0] * SCREEN_TILES[1])
    need(MIN_TIME <= total <= MAX_TIME, f"time {total:.0f} s")
    need(screens >= MIN_SCREENS, f"{screens:.1f} screens")
    margins = [h["margin"] for h in hz]
    by_kind = {}
    for h in hz:
        by_kind[h["kind"]] = by_kind.get(h["kind"], 0) + 1
    return {"fails": fails, "time": round(total, 1), "screens": round(screens, 1), "bands": len(bands),
            "hazards": len(hz), "by_kind": by_kind, "w1_share": round(w1_share, 3), "w1_hazards": round(hw1, 3),
            "min_margin": round(min(margins), 2) if margins else None,
            "median_margin": round(statistics.median(margins), 2) if margins else None,
            "min_hard": round(min(h["hard"] for h in hz), 2) if hz else None,
            "legs": legs, "leg_counts": counts, "bfs": bfs, "route": n,
            "first": {k: min(h["pos"] for h in hz if h["kind"] == k) for k in by_kind},
            "first_leg": {k: min(h["leg"] for h in hz if h["kind"] == k) for k in by_kind}}


def generate(seed, name, hint, level, tries=400):
    """The first attempt from `seed` on that meets the brief (survey() has no fails, time inside TARGET_TIME)."""
    for k in range(tries):
        got = build(seed * 104729 + k, name, hint, level)
        if got is None:
            continue
        lvl, st = got
        if not st["fails"] and TARGET_TIME[0] <= st["time"] <= TARGET_TIME[1]:
            return lvl, st
    raise RuntimeError(f"shroomgen: no level {level} from seed {seed} meets the brief")
