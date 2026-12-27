"""Of Fire and Fang shade (cto SH2-SH4, SH7, CL1; owner: "what looks shaded is shaded").

One caster model (SH2), the only thing shade comes from, the same casters the client's shadow map draws:
  - tree crown proxies (fang_crowns.ray_hits, mirrored by fangCrowns.ts); trunks, units and foliage cards cast nothing
  - the map's occluder boxes and the placed buildings / palisade runs (boxes standing on the ground at their centre,
    as fangScene places them)
  - roofed nest covers (cave, crypt, cellar, hollow-tree spots): a disk of COVER_R round the spot, shaded (deep) at
    every sun position; and each Hollow's doorway (owner 2026-12-18, "roofed doorway"): the lane-wide strip from the
    capstone's lip DOOR_DEPTH m in (DOOR_LIP .. DOOR_LIP - DOOR_DEPTH m south of the spot), roofed the same way, so the
    artist paints that floor dark and it is shade at every sun
  - terrain casts nothing on either side in v1 (the client's ground only receives; hills rise <= 4.4 m in the village
    and slopes stay under the walk limit): noted in the plan's step 6a Built note

Two queries on it (SH3), nothing else decides shade:
  - `in_shade(x, y, sun)` / `depth(x, y, sun)`: the exact ray from the ground point toward the sun, walked over a 16 m
    caster grid (Amanatides-Woo) for at most (highest caster top - ground) / tan(elevation) metres. Sun damage, the HUD
    status and the light level ask it, per vampire per tick (continuous: matches the rendered shadow).
  - `cell_shaded(b, k)` / `layer(b)`: a bitmap on the I1 2 m nav cells for bucket b (72 a day, fang_sun.BUCKETS), a
    cell = shaded at its centre under the bucket's sun (fang_sun.bucket_sun). Nav, the L1-2 window (SH5), bots and the
    validator (SH10) read it. It equals `in_shade` at every cell centre (the raster runs the same per-caster test).

The layer (SH4): the static part (trees, occluders, covers) per bucket is precomputed offline
(`python -m arcade.tools.fang_shade_layers`) into fang_shade_<map>.bin, bit-packed + zlib, with a source hash (map
hash + sun constants) that a pytest checks (stale file = fail); loaded once per process and shared by matches. The
dynamic part (buildings) is a per-cell count array per live bucket: a build adds / a destroy subtracts only that
building's shadow cells and bumps `version`; buckets coming up are built time-sliced (<= SLICE buildings a tick) during
the current one, so a bucket switch is a lookup."""
import hashlib
import json
import math
import time
import zlib
from array import array
from pathlib import Path

from . import fang_crowns, fang_maps, fang_sun

CELL = 16.0
LIFT = 0.05  # the ground point sits this far above the ground (no self-hit on the terrain)
# Re-ask gate (the client's shadow map gate, cto SH9): a unit that has not moved GATE_M and a sun that has not turned
# GATE_DEG since its last answer, with no caster added or removed, keeps that answer.
GATE_M = 0.05
GATE_DEG = 0.1
ROOFED = ("cave", "crypt", "cellar", "hollow-tree")  # nest spot kinds with a roof (SH2): shaded at every sun
COVER_R = 2.0  # a roofed cover's radius round its spot (one nav cell + a body)
# The Hollow's roofed doorway (owner 2026-12-18): from the lip (local z 0 in fangLand's frame, 5.4 m south of the spot,
# where the sleeper lies at local z -5.4) DOOR_DEPTH m in, lane-wide (fang_maps.LANE_W): it ends where the spot's
# COVER_R disk begins, so lip to sleeper is roofed shade without a gap. Shared with the client (fangShade.ts DOOR_*).
DOOR_MODELS = ("hollow",)
DOOR_LIP = 5.4
DOOR_DEPTH = 3.4
SLICE = 4  # buildings a tick into a coming bucket's dynamic layer (SH4 cap 25; step 5: 10 -> 4, the low sun's long
# shadows on the denser map cost ~0.1 ms a building; 200 buildings still take 50 ticks < a bucket's 83)
TILE = 16.0  # ground min/max tiles: bound a caster's shadow reach by the ground near it
LAYER_VERSION = 4  # 2: drawn polyhedra + rock ellipsoids (6a); 3: root-hollow ellipsoids (6b); 4: roofed Hollow doorways; bump when the layer's maths change (the offline file goes stale)
HERE = Path(__file__).resolve().parent


def _box_hits(x0, y0, z0, x1, y1, z1, px, py, pz, dx, dy, dz) -> bool:
    """Slab test: does the ray from p along d (t >= 0) meet the axis-aligned box?"""
    lo, hi = 0.0, math.inf
    for p, d, a, b in ((px, dx, x0, x1), (py, dy, y0, y1), (pz, dz, z0, z1)):
        if abs(d) < 1e-12:
            if p < a or p > b:
                return False
            continue
        t0, t1 = (a - p) / d, (b - p) / d
        if t0 > t1:
            t0, t1 = t1, t0
        lo, hi = max(lo, t0), min(hi, t1)
        if lo > hi:
            return False
    return True


def outer(k) -> float:
    """A crown/rock proxy caster's outer horizontal radius (the drawn polyhedron pokes out of r_h)."""
    f = {fang_crowns.CONE: fang_crowns.CONE_R, fang_crowns.BOULDER: fang_crowns.BOULDER_SCALE}.get(k[1], fang_crowns.ICO_SCALE)
    return max(k[5], k[9]) * f


def _hits(k, x, y, pz, ux, uy, rise, dx, dy, dz) -> bool:
    """One caster against the ray from (x, y, pz) along d (ground track u, `rise` metres up per metre along it)."""
    if k[0] == "crown":
        _, shape, cx, cy, cz, rh, rv, lo, hi, ry = k
        # cheap reject (a vertical cylinder around the drawn proxy, radius ro): the track's stretch within ro of its
        # axis, and the ray's height over that stretch against the proxy's height range
        ro = outer(k)
        ax, ay = cx - x, cy - y
        s = ax * ux + ay * uy
        off2 = ax * ax + ay * ay - s * s
        if off2 > ro * ro:
            return False
        half = math.sqrt(ro * ro - off2)
        if s + half < 0 or pz + (s - half) * rise > hi or pz + (s + half) * rise < lo:
            return False
        return fang_crowns.ray_hits(shape, cx, cy, cz, rh, rv, x, y, pz, dx, dy, dz, ry)
    return _box_hits(*k[1:], x, y, pz, dx, dy, dz)


def ground_tiles(m):
    """(tiles a side, lowest, highest ground per TILE square). A height sample bounds the bilinear surface of the cells
    touching it, so it counts for every tile they reach. Whole rows at a time: sample by sample it took 0.12 s, in the first
    tick of every match."""
    hf, world = m["height"], m["world"][0]
    n, step, data = hf["n"], hf["step"], hf["data"]
    sp, nt = world / (n - 1), int(math.ceil(world / TILE)) + 1
    of = [[] for _ in range(nt)]  # tile -> the samples along one axis that count for it, all in a row
    for i in range(n):
        for t in {int(max(0.0, (i - 1) * sp) // TILE), int(min((i + 1) * sp, (n - 1) * sp) // TILE)}:
            of[t].append(i)
    spans = [(v[0], v[-1] + 1) if v else (0, 0) for v in of]
    low, high = [], []  # per tile column: each row's
    for a, b in spans:
        low.append([min(data[k + a:k + b], default=math.inf) for k in range(0, n * n, n)])
        high.append([max(data[k + a:k + b], default=-math.inf) for k in range(0, n * n, n)])
    return (nt, tuple(min(col[a:b], default=math.inf) * step for a, b in spans for col in low),
            tuple(max(col[a:b], default=-math.inf) * step for a, b in spans for col in high))


_GROUND: dict = {}  # map id -> `ground_bounds` of a real map, shared by all its matches (tuples: nobody changes them)


def ground_bounds(m):
    """(lowest, highest ground of map m, its `ground_tiles`)."""
    known = _GROUND.get(m.get("id")) if fang_maps.is_real(m) else None
    if known is None:
        hf = m["height"]
        known = min(hf["data"]) * hf["step"], max(hf["data"]) * hf["step"], ground_tiles(m)
        if fang_maps.is_real(m):
            _GROUND[m["id"]] = known
    return known


def covers(m):
    """The roofed nest covers of a map: (x, y, r) per spot whose kind has a roof."""
    return [(s["x"], s["y"], COVER_R) for a in m.get("nest_areas", ()) for s in a["spots"] if s["kind"] in ROOFED]


def doors(m):
    """The roofed Hollow doorways of a map: (x0, y0, x1, y1) per spot whose nest model has one (the mouths face due
    south: the lip is DOOR_LIP m south of the spot, the strip runs DOOR_DEPTH m north from it, lane-wide)."""
    out = []
    for a in m.get("nest_areas", ()):
        for s in a["spots"]:
            if fang_maps.NEST_MODEL.get(s["kind"]) in DOOR_MODELS:
                y0 = s["y"] - DOOR_LIP
                out.append((s["x"] - fang_maps.LANE_W / 2, y0, s["x"] + fang_maps.LANE_W / 2, y0 + DOOR_DEPTH))
    return out


def source_hash(m) -> str:
    """What the static layer depends on: the map and the sun / layer constants (a change makes the file stale)."""
    key = json.dumps([fang_maps.map_hash(m), fang_sun.EL_MIN, fang_sun.EL_MAX, fang_sun.BUCKETS, COVER_R, LIFT,
                      LAYER_VERSION, list(ROOFED), list(DOOR_MODELS), DOOR_LIP, DOOR_DEPTH, fang_maps.LANE_W])
    return hashlib.sha256(key.encode()).hexdigest()[:16]


def layer_path(map_id: str) -> Path:
    return HERE / f"fang_shade_{map_id}.bin"


class Shade:
    """The casters of one map (+ the buildings placed during the match), the exact query and the bucket layers."""

    def __init__(self, m, static=None):
        self.m = m
        self.nx = int(math.ceil(m["world"][0] / CELL)) + 1
        self.ny = int(math.ceil(m["world"][1] / CELL)) + 1
        self.cells: dict = {}
        self.casters: dict = {}
        self.top: dict = {}  # per cell: the highest caster top in it (absolute m); never lowered (a cheap upper bound)
        self.max_top = -math.inf  # the highest caster top anywhere: bounds the ray's walk (exact, never lowered)
        self.version = 0  # bumps when a caster is added or removed (the gate's memo goes stale)
        self.memo: dict = {}
        self.asked = 0  # full ray queries run (tests and the tick budget read it)
        self.spent = 0.0  # seconds in ray queries and dynamic-layer rasters (the game's per-tick shade counter, T1)
        # layer geometry: the nav grid's cells (I1)
        x0, y0, x1, y1 = m["play"]
        self.c = float(m["cell"])
        self.gx0, self.gy0 = float(x0), float(y0)
        self.w, self.h = int(round((x1 - x0) / self.c)), int(round((y1 - y0) / self.c))
        self.gmin, self.gmax, self._tiles = ground_bounds(m)  # with the room, not in the first tick
        self._pz = array("d", [math.nan]) * (self.w * self.h)  # ground + LIFT at each cell centre, filled lazily
        self.covers = covers(m)
        self.cover_at: dict = {}
        for cx, cy, r in self.covers:
            for c in self._span(cx - r, cy - r, cx + r, cy + r):
                self.cover_at.setdefault(c, []).append((cx, cy, r))
        self.doors = doors(m)
        for x0, y0, x1, y1 in self.doors:
            for c in self._span(x0, y0, x1, y1):
                self.cover_at.setdefault(c, []).append((x0, y0, x1, y1))
        for i, ((tx, ty, _s), c) in enumerate(zip(m["trees"], m["crowns"])):
            _kind, shape, ox, oy, z, rh, rv = c
            cx, cy = tx + ox, ty + oy
            g = fang_maps.ground(m, tx, ty)
            ro, zlo, zhi = fang_crowns.extent(shape, rh, rv)  # the drawn polyhedron's bounds (it pokes out of r_h)
            lo, hi = g + z + zlo, g + z + zhi
            self._add(("t", i), ("crown", shape, cx, cy, g + z, rh, rv, lo, hi, rh), cx - ro, cy - ro, cx + ro, cy + ro)
        for i, o in enumerate(m["occluders"]):
            if o["kind"] == "root":  # a root hollow's fitted ellipsoid (step 6b), z from the ground at its spot
                cx, cy, z, rx, ry, rz = fang_maps.root_ellipsoid(o)
                cz = fang_maps.ground(m, *o["at"]) + z
                bs = fang_crowns.BOULDER_SCALE
                self._add(("o", i), ("crown", fang_crowns.BOULDER, cx, cy, cz, rx, rz, cz - rz * bs, cz + rz * bs, ry),
                          cx - rx * bs, cy - ry * bs, cx + rx * bs, cy + ry * bs)
            elif o["kind"] == "rock":  # a round boulder casts from its fitted ellipsoid (art 1.4c); ruins stay boxes
                cx, cy, cz, rx, ry, rz = fang_crowns.rock_proxy(i, o, fang_maps.ground(m, (o["x0"] + o["x1"]) / 2, (o["y0"] + o["y1"]) / 2))
                bs = fang_crowns.BOULDER_SCALE
                k = ("crown", fang_crowns.BOULDER, cx, cy, cz, rx, rz, cz - rz * bs, cz + rz * bs, ry)
                ox, oy = rx * bs, ry * bs
                self._add(("o", i), k, cx - ox, cy - oy, cx + ox, cy + oy)
            else:
                self.add_box(("o", i), o["x0"], o["y0"], o["x1"], o["y1"], o["h"])
        # static=False: compute every bucket here (the offline script); None: the shared file-backed layers
        self.static = StaticLayers(self) if static is False else static if static is not None else StaticLayers.for_map(m, self)
        self.dyn = DynLayer(self)

    # --- casters
    def _span(self, x0, y0, x1, y1):
        i0, i1 = max(0, int(x0 // CELL)), min(self.nx - 1, int(x1 // CELL))
        j0, j1 = max(0, int(y0 // CELL)), min(self.ny - 1, int(y1 // CELL))
        return [(i, j) for i in range(i0, i1 + 1) for j in range(j0, j1 + 1)]

    def _add(self, key, caster, x0, y0, x1, y1):
        cells = self._span(x0, y0, x1, y1)
        self.casters[key] = (caster, cells)
        self.version += 1
        top = caster[8] if caster[0] == "crown" else caster[6]
        self.max_top = max(self.max_top, top)
        for c in cells:
            self.cells.setdefault(c, []).append(key)
            self.top[c] = max(self.top.get(c, -math.inf), top)

    def add_box(self, key, x0, y0, x1, y1, h):
        """A box standing on the ground at its centre (occluders, buildings, palisade runs), h metres tall. Buildings
        (keys ("b", id)) also go into the live buckets' dynamic layers (SH4)."""
        g = fang_maps.ground(self.m, (x0 + x1) / 2, (y0 + y1) / 2)
        self._add(key, ("box", x0, y0, g, x1, y1, g + h), x0, y0, x1, y1)
        if key[0] == "b" and hasattr(self, "dyn"):
            self.dyn.add(key)

    def remove(self, key):
        if key not in self.casters:
            return
        if key[0] == "b":
            self.dyn.remove(key)
        caster = self.casters.pop(key)
        for c in caster[1]:
            self.cells[c].remove(key)
        self.version += 1

    # --- the exact query (SH3)
    def _track(self, x, y, ux, uy, length):
        """Grid cells the ground track from (x, y) along unit (ux, uy) passes, for `length` metres (Amanatides-Woo)."""
        i, j = int(x // CELL), int(y // CELL)
        si, sj = (1 if ux > 0 else -1), (1 if uy > 0 else -1)
        big = math.inf
        tdx = CELL / abs(ux) if ux else big
        tdy = CELL / abs(uy) if uy else big
        tx = (((i + (ux > 0)) * CELL - x) / ux) if ux else big
        ty = (((j + (uy > 0)) * CELL - y) / uy) if uy else big
        enter = 0.0
        while True:
            yield i, j, enter
            enter = min(tx, ty)
            if enter > length:
                return
            if tx < ty:
                i, tx = i + si, tx + tdx
            else:
                j, ty = j + sj, ty + tdy
            if not (0 <= i < self.nx and 0 <= j < self.ny):
                return

    def covered(self, x, y) -> bool:
        """Under a roofed nest cover (shaded at every sun)."""
        for c in self.cover_at.get((int(x // CELL), int(y // CELL)), ()):
            if len(c) == 3:
                if (x - c[0]) ** 2 + (y - c[1]) ** 2 <= c[2] * c[2]:
                    return True
            elif c[0] <= x <= c[2] and c[1] <= y <= c[3]:  # a roofed doorway
                return True
        return False

    def gated(self, who, x: float, y: float, sun, need=1) -> int:
        """depth for a unit `who`, re-asked only past the gate (GATE_M, GATE_DEG, a caster change)."""
        m = self.memo.get(who)
        if (m and m[0] == self.version and m[6] >= need and abs(m[1] - x) < GATE_M and abs(m[2] - y) < GATE_M
                and abs(m[3] - sun[0]) < GATE_DEG and abs(m[4] - sun[1]) < GATE_DEG):
            return min(m[5], need)
        out = self.depth(x, y, sun, need)
        self.memo[who] = (self.version, x, y, sun[0], sun[1], out, need)
        return out

    def in_shade(self, x: float, y: float, sun) -> bool:
        return self.depth(x, y, sun, 1) > 0

    def depth(self, x: float, y: float, sun, need: int = 2) -> int:
        t0 = time.perf_counter()
        try:
            return self._depth(x, y, sun, need)
        finally:
            self.spent += time.perf_counter() - t0

    def _depth(self, x: float, y: float, sun, need: int = 2) -> int:
        """How many casters stand between the ground at x, y and the sun, counted up to `need` (CL1: 0 sun, 1 shade,
        2 deep shade). A roofed cover is deep. Night (sun down) is shade."""
        az, el = sun
        if el <= 0:
            return need
        if self.cover_at and self.covered(x, y):
            return need
        self.asked += 1
        dx, dy, dz = fang_sun.sun_vector(az, el)
        pz = fang_maps.ground(self.m, x, y) + LIFT
        flat = math.hypot(dx, dy)
        ux, uy, rise = dx / flat, dy / flat, dz / flat  # ground track direction; height gained per metre along it
        length = (self.max_top - pz) / rise  # past this the ray is above every caster (exact)
        if length < 0:
            return 0
        done = set()
        top = self.top
        n = 0
        for i, j, enter in self._track(x, y, ux, uy, length):
            c = (i, j)
            if pz + enter * rise > top.get(c, -math.inf):
                continue  # the ray is above everything in this cell when it enters it (it only climbs)
            for key in self.cells[c]:
                if key in done:
                    continue
                done.add(key)
                if _hits(self.casters[key][0], x, y, pz, ux, uy, rise, dx, dy, dz):
                    n += 1
                    if n >= need:
                        return n
        return n

    # --- the layer (SH3/SH4)
    def cell_center(self, k):
        j, i = divmod(k, self.w)
        return self.gx0 + (i + 0.5) * self.c, self.gy0 + (j + 0.5) * self.c

    def cell_of(self, x, y):
        i, j = int((x - self.gx0) // self.c), int((y - self.gy0) // self.c)
        return j * self.w + i if 0 <= i < self.w and 0 <= j < self.h else -1

    def caster_cells(self, key, sun) -> list:
        """The nav cells whose centre this one caster shades under `sun`: its swept shadow's bounding cells, each
        tested with the same per-caster ray test as `depth` (so the layer equals the exact query at cell centres)."""
        az, el = sun
        if el <= 0:
            return []
        k = self.casters[key][0]
        dx, dy, dz = fang_sun.sun_vector(az, el)
        flat = math.hypot(dx, dy)
        ux, uy, rise = dx / flat, dy / flat, dz / flat
        if k[0] == "crown":
            cx, cy, lo, hi = k[2], k[3], k[7], k[8]
            rh = outer(k)
            bx0, by0, bx1, by1 = cx - rh, cy - rh, cx + rh, cy + rh
        else:
            bx0, by0, lo, bx1, by1, hi = k[1:]
        # a ground point p is shaded only if the caster lies between s0 and s1 metres from it along the track; the
        # ground bounds are first the map's, then those of the tiles under that first reach (a second, tighter pass)
        gmin, gmax = self.gmin, self.gmax
        for _ in range(2):
            s0 = max(0.0, (lo - gmax - LIFT) / rise)
            s1 = max(0.0, (hi - gmin - LIFT) / rise)
            xs = (bx0 - ux * s1, bx1 - ux * s1, bx0 - ux * s0, bx1 - ux * s0)
            ys = (by0 - uy * s1, by1 - uy * s1, by0 - uy * s0, by1 - uy * s0)
            gmin, gmax = self._ground_range(min(xs), min(ys), max(xs), max(ys))
        c = self.c
        i0 = max(0, math.floor((min(xs) - self.gx0) / c - 0.5))
        i1 = min(self.w - 1, math.ceil((max(xs) - self.gx0) / c - 0.5))
        j0 = max(0, math.floor((min(ys) - self.gy0) / c - 0.5))
        j1 = min(self.h - 1, math.ceil((max(ys) - self.gy0) / c - 0.5))
        out = []
        m, w, gx0, gy0, pzs = self.m, self.w, self.gx0, self.gy0, self._pz
        crown = k[0] == "crown"
        if crown:
            r2 = (rh + 0.75 * c) ** 2  # the cell centre's track must pass within rh of the axis (+ slack)
        for j in range(j0, j1 + 1):
            y = gy0 + (j + 0.5) * c
            for i in range(i0, i1 + 1):
                x = gx0 + (i + 0.5) * c
                if crown:
                    ax, ay = cx - x, cy - y
                    s = ax * ux + ay * uy
                    if s < -rh or ax * ax + ay * ay - s * s > r2:
                        continue
                kk = j * w + i
                pz = pzs[kk]
                if pz != pz:  # NaN: not filled yet
                    pz = pzs[kk] = fang_maps.ground(m, x, y) + LIFT
                if _hits(k, x, y, pz, ux, uy, rise, dx, dy, dz):
                    out.append(kk)
        return out

    def _ground_range(self, x0, y0, x1, y1):
        """(min, max) ground height over the rectangle (by TILE squares, conservative)."""
        nt, lo, hi = self._tiles
        i0, i1 = max(0, int(x0 // TILE)), min(nt - 1, int(x1 // TILE))
        j0, j1 = max(0, int(y0 // TILE)), min(nt - 1, int(y1 // TILE))
        if i0 > i1 or j0 > j1:
            return self.gmin, self.gmax
        mn, mx = math.inf, -math.inf
        for j in range(j0, j1 + 1):
            row = j * nt
            for i in range(i0, i1 + 1):
                mn, mx = min(mn, lo[row + i]), max(mx, hi[row + i])
        return mn, mx

    def cover_cells(self) -> list:
        out = [k for cx, cy, r in self.covers for k in self._cells_near(cx, cy, r)]
        for x0, y0, x1, y1 in self.doors:  # a cell is roofed when its centre is in the doorway (as `covered`)
            c = self.c
            for j in range(max(0, int((y0 - self.gy0) // c)), min(self.h - 1, int((y1 - self.gy0) // c)) + 1):
                for i in range(max(0, int((x0 - self.gx0) // c)), min(self.w - 1, int((x1 - self.gx0) // c)) + 1):
                    k = j * self.w + i
                    px, py = self.cell_center(k)
                    if x0 <= px <= x1 and y0 <= py <= y1:
                        out.append(k)
        return out

    def _cells_near(self, x, y, r):
        c = self.c
        i0, i1 = max(0, int((x - r - self.gx0) // c)), min(self.w - 1, int((x + r - self.gx0) // c))
        j0, j1 = max(0, int((y - r - self.gy0) // c)), min(self.h - 1, int((y + r - self.gy0) // c))
        out = []
        for j in range(j0, j1 + 1):
            for i in range(i0, i1 + 1):
                k = j * self.w + i
                px, py = self.cell_center(k)
                if (px - x) ** 2 + (py - y) ** 2 <= r * r:
                    out.append(k)
        return out

    def static_layer(self, b: int) -> bytearray:
        """Bucket b's static layer computed here (trees, occluders, covers): the offline script and the fallback."""
        sun = fang_sun.bucket_sun(b)
        out = bytearray(self.w * self.h)
        for key in self.casters:
            if key[0] != "b":
                for k in self.caster_cells(key, sun):
                    out[k] = 1
        for k in self.cover_cells():
            out[k] = 1
        return out

    def cell_shaded(self, b: int, k: int) -> bool:
        """Is nav cell k shaded in bucket b (static OR a building)? b outside 0..BUCKETS-1 = night: shaded."""
        if not 0 <= b < fang_sun.BUCKETS:
            return True
        return bool(self.static.get(b)[k]) or self.dyn.get(b)[k] > 0

    def layer(self, b: int) -> bytearray:
        """Bucket b's whole layer as bytes (1 = shaded): static OR dynamic (tests, the validator, bots' snapshots)."""
        if not 0 <= b < fang_sun.BUCKETS:
            return bytearray(b"\x01") * (self.w * self.h)
        s, d = self.static.get(b), self.dyn.get(b)
        out = bytearray(s)
        if self.dyn.n:
            for k, v in enumerate(d):
                if v:
                    out[k] = 1
        return out


class StaticLayers:
    """The 72 static bucket layers of one map: from the offline file when its source hash matches, else computed per
    bucket on first use (bare test maps; a stale file logs and falls back, pytest fails on it). Shared per process."""
    _cache: dict = {}

    def __init__(self, shade, packed=None):
        self.shade = shade
        self.packed = packed  # BUCKETS bit-packed layers from the file, or None
        self.layers: dict = {}

    @classmethod
    def for_map(cls, m, shade):
        key = source_hash(m)
        hit = cls._cache.get(key)
        if hit is not None:
            return hit
        out = cls(shade, load_file(m, key))
        if fang_maps.is_real(m):
            cls._cache[key] = out  # only the real maps are shared; a test's modified copy keeps its own
        return out

    def get(self, b: int) -> bytearray:
        lay = self.layers.get(b)
        if lay is None:
            n = self.shade.w * self.shade.h
            lay = unpack(self.packed[b], n) if self.packed is not None else self.shade.static_layer(b)
            self.layers[b] = lay
        return lay


_EXPAND = [bytes((v >> i) & 1 for i in range(8)) for v in range(256)]


def pack(layer) -> bytes:
    out = bytearray((len(layer) + 7) // 8)
    for k, v in enumerate(layer):
        if v:
            out[k >> 3] |= 1 << (k & 7)
    return bytes(out)


def unpack(packed: bytes, n: int) -> bytearray:
    return bytearray(b"".join(_EXPAND[v] for v in packed)[:n])


MAGIC = b"FANGSHADE1\n"


def write_file(m, layers, path=None):
    """Bit-pack + zlib the BUCKETS static layers of map m with its source hash (the offline script)."""
    path = Path(path or layer_path(m["id"]))
    head = json.dumps({"src": source_hash(m), "map": m["id"], "buckets": len(layers), "n": len(layers[0])}).encode()
    body = zlib.compress(b"".join(pack(lay) for lay in layers), 9)
    path.write_bytes(MAGIC + head + b"\n" + body)
    return path


def read_header(path):
    raw = Path(path).read_bytes()
    if not raw.startswith(MAGIC):
        return None, None
    head, body = raw[len(MAGIC):].split(b"\n", 1)
    return json.loads(head), body


def load_file(m, src=None):
    """The packed layers of map m from its file, or None when missing or stale."""
    path = layer_path(m.get("id", ""))
    if not path.exists():
        return None
    head, body = read_header(path)
    if head is None or head["src"] != (src or source_hash(m)) or head["buckets"] != fang_sun.BUCKETS:
        return None
    raw = zlib.decompress(body)
    size = (head["n"] + 7) // 8
    return [raw[b * size:(b + 1) * size] for b in range(head["buckets"])]


MEMO_BUCKETS = 12  # RV2: non-live dynamic bucket arrays kept (a bot's 6-bucket window and the next ones)


class DynLayer:
    """The buildings' part of the bucket layers (SH4): a per-cell count array per live bucket. `add` / `remove` touch
    only that building's shadow cells in each live array; `advance` keeps the current bucket and the next ones live,
    building a new one time-sliced (`step`, <= SLICE buildings a tick) from a snapshot of the buildings."""

    def __init__(self, shade):
        self.s = shade
        self.cnt: dict = {}  # bucket -> array('H') (complete)
        self.todo: dict = {}  # bucket -> [array, keys still to add]
        self.n = 0  # buildings registered
        self.touched = 0  # cells written by the last add/remove (tests: = the building's shadow cells)
        self.work = 0  # buildings rastered (the per-tick counter in T1)
        self.memo: dict = {}  # RV2: non-live bucket -> its count array, built once until a building changes

    def _keys(self):
        return [k for k in self.s.casters if k[0] == "b"]

    def _raster(self, arr, key, b, sign):
        t0 = time.perf_counter()
        cells = self.s.caster_cells(key, fang_sun.bucket_sun(b))
        self.s.spent += time.perf_counter() - t0
        for k in cells:
            arr[k] += sign
        self.work += 1
        return len(cells)

    def add(self, key):
        self.n += 1
        self.touched = 0
        for b, arr in self.cnt.items():
            self.touched += self._raster(arr, key, b, 1)
        for b, (arr, keys) in self.todo.items():
            self.touched += self._raster(arr, key, b, 1)
        for b, arr in self.memo.items():  # RV2b: the memo follows the change (never cleared: no rebuild spike)
            self._raster(arr, key, b, 1)

    def remove(self, key):
        self.n -= 1
        self.touched = 0
        for b, arr in self.memo.items():  # RV2b
            self._raster(arr, key, b, -1)
        for b, arr in self.cnt.items():
            self.touched += self._raster(arr, key, b, -1)
        for b, (arr, keys) in self.todo.items():
            if key in keys:
                keys.remove(key)  # never added to this one
            else:
                self.touched += self._raster(arr, key, b, -1)

    def _fresh(self):
        return array("H", bytes(2 * self.s.w * self.s.h))

    def advance(self, live):
        """Keep the buckets in `live` (the current one first), drop the rest; start the missing ones time-sliced."""
        live = [b for b in live if 0 <= b < fang_sun.BUCKETS]
        for b in [b for b in self.cnt if b not in live]:
            del self.cnt[b]
        for b in [b for b in self.todo if b not in live]:
            del self.todo[b]
        for b in live:
            if b not in self.cnt and b not in self.todo:
                keys = self._keys()
                if keys:
                    self.todo[b] = [self._fresh(), keys]
                else:
                    self.cnt[b] = self._fresh()
        if live and live[0] in self.todo:
            self._finish(live[0])  # the current bucket is never half built

    def step(self, budget=SLICE):
        """Add up to `budget` buildings to the coming buckets' arrays (the time slice)."""
        for b in list(self.todo):
            arr, keys = self.todo[b]
            while keys and budget > 0:
                self._raster(arr, keys.pop(), b, 1)
                budget -= 1
            if not keys:
                self.cnt[b] = arr
                del self.todo[b]
            if budget <= 0:
                return

    def _finish(self, b):
        arr, keys = self.todo.pop(b)
        for key in keys:
            self._raster(arr, key, b, 1)
        self.cnt[b] = arr

    def ready(self, b) -> bool:
        """Bucket b's array is complete now (live or memoized): reading it costs nothing (RV2b)."""
        return b in self.cnt or b in self.memo or not 0 <= b < fang_sun.BUCKETS

    def want(self, b):
        """Start bucket b time-sliced (`step`, SLICE buildings a tick), never whole now (RV2b: bots' searches)."""
        if 0 <= b < fang_sun.BUCKETS and not self.ready(b) and b not in self.todo:
            keys = self._keys()
            if keys:
                self.todo[b] = [self._fresh(), keys]
            else:
                self.cnt[b] = self._fresh()

    def get(self, b):
        """Bucket b's count array (built now, whole, if it is not live: tests and the validator)."""
        if b in self.cnt:
            return self.cnt[b]
        if b in self.todo:
            self._finish(b)
            return self.cnt[b]
        arr = self.memo.get(b)
        if arr is not None:
            return arr  # RV2: O(1) a cell for bots' window checks (was a whole rebuild per cell_shaded call)
        arr = self._fresh()
        if self.n:
            for key in self._keys():
                for k in self.s.caster_cells(key, fang_sun.bucket_sun(b)):
                    arr[k] += 1
        if len(self.memo) >= MEMO_BUCKETS:
            self.memo.pop(next(iter(self.memo)))  # the oldest
        self.memo[b] = arr
        return arr

    def full(self, b):
        """A from-scratch count array for bucket b (the incremental test's reference)."""
        arr = self._fresh()
        for key in self._keys():
            for k in self.s.caster_cells(key, fang_sun.bucket_sun(b)):
                arr[k] += 1
        return arr
