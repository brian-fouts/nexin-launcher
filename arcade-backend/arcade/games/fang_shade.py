"""Of Fire and Fang exact shade (cto SH7 / CL1, owner: "what looks shaded is shaded"): is the ground at x, y out of the
sun right now? A ray from the ground point toward the sun (fang_sun.sun_vector) is tested against what the client draws
shadows from: the tree crown proxies (fang_crowns.ray_hits, the same proxies fangCrowns.ts instances as casters), the
map's occluder boxes and the placed buildings / palisade runs (boxes standing on the ground at their centre, as
fangScene places them). Trunks, units and foliage cards cast nothing here, as on the client.

Cost: casters sit in a 16 m cell grid (each in every cell its footprint touches); the ray's ground track is walked cell
by cell (Amanatides-Woo) for at most H_MAX / tan(elevation) metres (no caster stands taller than H_MAX above the
ground, so nothing further away can reach the point), and each caster is tested once. The game asks only for vampires
(the one side whose hiding depends on it); everything else uses the sun value.

The static bitmap (fang_maps.NavGrid.shade) stays for map planning (sun gaps, spawn checks): it is not the game's
answer any more."""
import math

from . import fang_crowns, fang_maps, fang_sun

CELL = 16.0
H_MAX = 24.0  # the client's shadow box reach (fangLogic.H_MAX): the tallest caster above its ground
LIFT = 0.05  # the ground point sits this far above the ground (no self-hit on the terrain)
# Re-ask gate (the client's shadow map gate, cto SH9): a unit that has not moved GATE_M and a sun that has not turned
# GATE_DEG since its last answer, with no caster added or removed, keeps that answer.
GATE_M = 0.05
GATE_DEG = 0.1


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


class Shade:
    """The casters of one map (+ the buildings placed during the match) and the exact shade query."""

    def __init__(self, m):
        self.m = m
        self.x0, self.y0 = 0.0, 0.0
        self.nx = int(math.ceil(m["world"][0] / CELL)) + 1
        self.ny = int(math.ceil(m["world"][1] / CELL)) + 1
        self.cells: dict = {}
        self.casters: dict = {}
        self.top: dict = {}  # per cell: the highest caster top in it (absolute m); never lowered (a cheap upper bound)
        self.version = 0  # bumps when a caster is added or removed (the gate's memo goes stale)
        self.memo: dict = {}
        self.asked = 0  # full ray queries run (tests and the tick budget read it)
        for i, ((tx, ty, _s), c) in enumerate(zip(m["trees"], m["crowns"])):
            _kind, shape, ox, oy, z, rh, rv = c
            cx, cy = tx + ox, ty + oy
            g = fang_maps.ground(m, tx, ty)
            lo, hi = (g + z, g + z + rv) if shape == fang_crowns.CONE else (g + z - rv, g + z + rv)
            self._add(("t", i), ("crown", shape, cx, cy, g + z, rh, rv, lo, hi), cx - rh, cy - rh, cx + rh, cy + rh)
        for i, o in enumerate(m["occluders"]):
            self.add_box(("o", i), o["x0"], o["y0"], o["x1"], o["y1"], o["h"])

    # --- casters
    def _span(self, x0, y0, x1, y1):
        i0, i1 = max(0, int(x0 // CELL)), min(self.nx - 1, int(x1 // CELL))
        j0, j1 = max(0, int(y0 // CELL)), min(self.ny - 1, int(y1 // CELL))
        return [(i, j) for i in range(i0, i1 + 1) for j in range(j0, j1 + 1)]

    def _add(self, key, caster, x0, y0, x1, y1):
        cells = self._span(x0, y0, x1, y1)
        self.casters[key] = (caster, cells)
        self.version += 1
        top = caster[-1] if caster[0] == "crown" else caster[6]
        for c in cells:
            self.cells.setdefault(c, []).append(key)
            self.top[c] = max(self.top.get(c, -math.inf), top)

    def add_box(self, key, x0, y0, x1, y1, h):
        """A box standing on the ground at its centre (occluders, buildings, palisade runs), h metres tall."""
        g = fang_maps.ground(self.m, (x0 + x1) / 2, (y0 + y1) / 2)
        self._add(key, ("box", x0, y0, g, x1, y1, g + h), x0, y0, x1, y1)

    def remove(self, key):
        caster = self.casters.pop(key, None)
        if caster:
            for c in caster[1]:
                self.cells[c].remove(key)
            self.version += 1

    # --- the query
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

    def gated(self, who, x: float, y: float, sun) -> bool:
        """in_shade for a unit `who`, re-asked only past the gate (GATE_M, GATE_DEG, a caster change)."""
        m = self.memo.get(who)
        if (m and m[0] == self.version and abs(m[1] - x) < GATE_M and abs(m[2] - y) < GATE_M
                and abs(m[3] - sun[0]) < GATE_DEG and abs(m[4] - sun[1]) < GATE_DEG):
            return m[5]
        out = self.in_shade(x, y, sun)
        self.memo[who] = (self.version, x, y, sun[0], sun[1], out)
        return out

    def in_shade(self, x: float, y: float, sun) -> bool:
        az, el = sun
        if el <= 0:
            return True  # night: the sun is down
        self.asked += 1
        dx, dy, dz = fang_sun.sun_vector(az, el)
        pz = fang_maps.ground(self.m, x, y) + LIFT
        flat = math.hypot(dx, dy)
        ux, uy, rise = dx / flat, dy / flat, dz / flat  # ground track direction; height gained per metre along it
        length = H_MAX / rise  # H_MAX cot(el)
        done = set()
        top = self.top
        for i, j, enter in self._track(x, y, ux, uy, length):
            c = (i, j)
            if pz + enter * rise > top.get(c, -math.inf):
                continue  # the ray is above everything in this cell when it enters it (it only climbs)
            for key in self.cells[c]:
                if key in done:
                    continue
                done.add(key)
                k = self.casters[key][0]
                if k[0] == "crown":
                    _, shape, cx, cy, cz, rh, rv, lo, hi = k
                    # cheap reject (a vertical cylinder around the proxy): the track's stretch within rh of its axis,
                    # and the ray's height over that stretch against the proxy's height range
                    ax, ay = cx - x, cy - y
                    s = ax * ux + ay * uy
                    off2 = ax * ax + ay * ay - s * s
                    if off2 > rh * rh:
                        continue
                    half = math.sqrt(rh * rh - off2)
                    if s + half < 0 or pz + (s - half) * rise > hi or pz + (s + half) * rise < lo:
                        continue
                    if fang_crowns.ray_hits(shape, cx, cy, cz, rh, rv, x, y, pz, dx, dy, dz):
                        return True
                elif _box_hits(*k[1:], x, y, pz, dx, dy, dz):
                    return True
        return False
