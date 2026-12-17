"""Of Fire and Fang tree crown proxies (cto SH2 + d1670d5f, art brief 1.4c): what a tree casts shade from, the same on
the server and the client. Trunks are ignored. One proxy per tree, from a per-kind table x the tree's instance scale:

  oak    ellipsoid  centre 0.70 h, horizontal r 0.39 h, vertical r 0.21 h          (h = 14 m x scale)
  birch  ellipsoid  centre 0.67 h, horizontal r 0.21 h, vertical r 0.30 h          (h = 12 m x scale), + its lean
  spruce cone       base 0.20 h, apex 0.99 h, base radius 0.20 h + 0.35 m          (h = 17 m x scale)

A sphere (r_h == r_v) is the third shape the client draws (cto: <= 3 proxy draw calls); no tree kind uses it yet.

Per tree the map carries `crowns[i] = [kind, shape, ox, oy, z, r_h, r_v]` next to `trees[i] = [x, y, scale]`:
kind (KINDS index), shape (SPHERE / ELLIPSOID / CONE), the crown's offset from the trunk on the map (ox, oy: the
birch lean, turned with the instance's rotation), z = the ellipsoid's centre or the cone's base above the ground at the
trunk, r_h = horizontal radius (cone: base radius), r_v = vertical radius (cone: base-to-apex height). Metres.

`ray_hits` is the one geometric test (ray from a ground point toward the sun vs one proxy). Its TS mirror is
arcade-frontend/src/games/fangCrowns.ts; scripts/fang-map-export.py writes `samples()` (hit, miss and grazing cases
for all three shapes) to fangCrownSamples.json and vitest asserts the same answers."""
import math
import random

KINDS = ("spruce", "oak", "birch")
SPHERE, ELLIPSOID, CONE = 0, 1, 2
BOULDER = 3  # a rock occluder's fitted ellipsoid (rock_proxy): smooth, three radii (live 6a: faceted proxies cast corners)

# art brief 1.4c (fractions of h = base x scale); the kit heights are fangTrees' kits (buildSpruce(7, 17) etc.)
TABLE = {
    "spruce": {"base_h": 17.0, "shape": CONE, "z": 0.20, "r_h": 0.20, "r_h_add": 0.35, "r_v": 0.79},
    "oak": {"base_h": 14.0, "shape": ELLIPSOID, "z": 0.70, "r_h": 0.39, "r_h_add": 0.0, "r_v": 0.21},
    "birch": {"base_h": 12.0, "shape": ELLIPSOID, "z": 0.67, "r_h": 0.21, "r_h_add": 0.0, "r_v": 0.30},
}
# The birch kit's lean (fangTrees buildBirch(5, 12): crown centre += lean x 1.6), scene axes (x east, z south), at
# scale 1; > 0.3 m, so it moves the proxy (1.4c). vitest fangCrowns.test.ts recomputes it from the kit's seed.
BIRCH_LEAN = (-0.2131, 0.3637)
SINK = 0.2  # the client sets every tree 0.2 m into the ground (fangScene)


def tree_kind(x: float, y: float) -> str:
    """The kind at a tree's spot: the brief's mix (spruce half, oak 0.3, birch 0.2), deterministic. The export carries
    the result, so the client draws what the server casts from."""
    h = abs(math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1
    return "spruce" if h < 0.5 else "oak" if h < 0.8 else "birch"


def tree_rot(x: float, y: float) -> float:
    """The instance's rotation about the vertical (radians, three.js convention), as fangScene places it."""
    return (x * 7.3 + y * 3.1) % 6.28


def crown(x: float, y: float, s: float) -> list:
    kind = tree_kind(x, y)
    t = TABLE[kind]
    h = t["base_h"] * s
    ox = oy = 0.0
    if kind == "birch":
        lx, lz = BIRCH_LEAN[0] * s, BIRCH_LEAN[1] * s
        r = tree_rot(x, y)
        sx, sz = lx * math.cos(r) + lz * math.sin(r), -lx * math.sin(r) + lz * math.cos(r)
        ox, oy = sx, -sz  # scene z is -map y
    r_h = t["r_h"] * h + t["r_h_add"] * s
    return [KINDS.index(kind), t["shape"], round(ox, 2), round(oy, 2), round(t["z"] * h - SINK, 2), round(r_h, 2),
            round(t["r_v"] * h, 2)]


def crowns(trees) -> list:
    return [crown(x, y, s) for x, y, s in trees]


def table_json() -> dict:
    """The table as exported with the map (the art guide copies it; vitest checks the client's proxies against it)."""
    return {"kinds": list(KINDS), "shapes": ["sphere", "ellipsoid", "cone"], "sink": SINK,
            "birch_lean": list(BIRCH_LEAN), **{k: dict(v) for k, v in TABLE.items()}}


def _ellipsoid_hits(cx, cy, cz, rh, rv, px, py, pz, dx, dy, dz) -> bool:
    ox, oy, oz = (px - cx) / rh, (py - cy) / rh, (pz - cz) / rv
    ux, uy, uz = dx / rh, dy / rh, dz / rv
    a = ux * ux + uy * uy + uz * uz
    b = ox * ux + oy * uy + oz * uz
    c = ox * ox + oy * oy + oz * oz - 1.0
    disc = b * b - a * c
    if disc < 0 or a == 0:
        return False
    return (-b + math.sqrt(disc)) / a >= 0  # the far root ahead of the point (or the point is inside)


def _ellipsoid3_hits(cx, cy, cz, rx, ry, rz, px, py, pz, dx, dy, dz) -> bool:
    """Ray from p along d (t >= 0) against the solid ellipsoid with radii (rx, ry, rz), axis aligned."""
    ox, oy, oz = (px - cx) / rx, (py - cy) / ry, (pz - cz) / rz
    ux, uy, uz = dx / rx, dy / ry, dz / rz
    a = ux * ux + uy * uy + uz * uz
    b = ox * ux + oy * uy + oz * uz
    c = ox * ox + oy * oy + oz * oz - 1.0
    disc = b * b - a * c
    if disc < 0 or a == 0:
        return False
    return (-b + math.sqrt(disc)) / a >= 0


def _cone_hits(cx, cy, z0, rb, hh, px, py, pz, dx, dy, dz) -> bool:
    """Upright solid cone (base at z0, radius rb, apex hh above). Between the base and apex heights a point is inside
    iff k (apex_z - z) >= its distance from the axis (k = rb / hh), i.e. f(t) = k^2 (apex_z - z)^2 - r^2 >= 0: a
    quadratic in the ray's t. The ray meets the cone iff f's maximum on that stretch is >= 0 (ends, and the vertex
    when f opens downward). Exact and closed-form (cto SH7: cheap enough to ask per vampire per tick)."""
    if dz <= 0:
        return False  # the sun is above the horizon whenever shade is asked
    lo, hi = max(0.0, (z0 - pz) / dz), (z0 + hh - pz) / dz
    if hi < lo:
        return False
    k2 = (rb / hh) ** 2
    ex, ey, ez = px - cx, py - cy, z0 + hh - pz
    a = k2 * dz * dz - dx * dx - dy * dy
    b = -2.0 * (k2 * ez * dz + ex * dx + ey * dy)
    c = k2 * ez * ez - ex * ex - ey * ey

    def f(t):
        return (a * t + b) * t + c

    if f(lo) >= 0 or f(hi) >= 0:
        return True
    if a < 0:
        t = -b / (2.0 * a)
        return lo < t < hi and f(t) >= 0
    return False


# --- the drawn proxies, exactly (cto SH7, verifier 6a: a smooth ellipsoid on the server and a 20-face polyhedron on the
# client disagree by up to 6% of a radius, which at a 2 m cell left hiding spots nobody could see). The server tests the
# very polyhedra the client instances (fangCrowns.ts proxyGeometries): three.js's detail-0 icosahedron of radius
# ICO_SCALE, and its 12-segment cone with base radius 1 / sqrt(cos 15 deg), base at 0 and apex at 1; both scaled by
# (r_h, r_h, r_v) and never rotated. Scene axes (x, y up, z south) map to (x, -z, y).
ICO_SCALE = 1.18
CONE_SEGMENTS = 12
CONE_R = 1.0 / math.sqrt(math.cos(math.pi / CONE_SEGMENTS))


def _planes(verts, faces):
    """Outward face planes (n, d) of a convex polyhedron round the origin: inside iff n . p <= d for every plane."""
    out = []
    for a, b, c in faces:
        pa, pb, pc = verts[a], verts[b], verts[c]
        u = [pb[i] - pa[i] for i in range(3)]
        v = [pc[i] - pa[i] for i in range(3)]
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        ln = math.sqrt(sum(x * x for x in n))
        n = [x / ln for x in n]
        d = sum(n[i] * pa[i] for i in range(3))
        if d < 0:
            n, d = [-x for x in n], -d
        out.append((n[0], n[1], n[2], d))
    return out


def _ico_planes():
    t = (1 + math.sqrt(5)) / 2
    raw = [-1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, 0, 0, -1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, t, 0, -1, t, 0, 1, -t, 0, -1,
           -t, 0, 1]  # three.js IcosahedronGeometry
    idx = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3,
           4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1]
    verts = []
    for k in range(12):
        x, y, z = raw[3 * k:3 * k + 3]
        ln = math.sqrt(x * x + y * y + z * z)
        verts.append((x / ln * ICO_SCALE, -z / ln * ICO_SCALE, y / ln * ICO_SCALE))
    return _planes(verts, [idx[3 * f:3 * f + 3] for f in range(20)])


def _cone_planes():
    ring = []
    for i in range(CONE_SEGMENTS):
        th = 2 * math.pi * i / CONE_SEGMENTS  # three.js CylinderGeometry: x = r sin, z = r cos
        ring.append((CONE_R * math.sin(th), -CONE_R * math.cos(th), 0.0))
    apex = (0.0, 0.0, 1.0)
    verts = ring + [apex, (0.0, 0.0, 0.0)]
    faces = [(CONE_SEGMENTS, i, (i + 1) % CONE_SEGMENTS) for i in range(CONE_SEGMENTS)]
    planes = _planes(verts, faces)
    return planes + [(0.0, 0.0, -1.0, 0.0)]  # the base (z >= 0); the side planes pass through the apex, not the origin


ICO_PLANES = _ico_planes()


def _cone_side_planes():
    # the cone's origin (base centre) lies on the base plane, so orient each side plane away from the axis instead
    out = []
    for nx, ny, nz, d in _cone_planes()[:-1]:
        cx, cy, cz = 0.0, 0.0, 0.5  # a point on the axis, inside
        if nx * cx + ny * cy + nz * cz > d:
            nx, ny, nz, d = -nx, -ny, -nz, -d
        out.append((nx, ny, nz, d))
    return out + [(0.0, 0.0, -1.0, 0.0)]


CONE_PLANES = _cone_side_planes()


# A ray counts as hitting a proxy only if it passes at least SHADE_MARGIN metres inside every face (half a texel of
# the 80 m / 2048 shadow map): a centimetre graze is a coin toss in the drawn shadow (verifier 6a: a 4 mm chord at a
# cell centre counted as shade the screen showed as sun). Never more shade than is drawn.
SHADE_MARGIN = 0.02


def _convex_hits(planes, ox, oy, oz, ux, uy, uz, sx=1.0, sy=1.0, sz=1.0) -> bool:
    """Ray o + t u (t >= 0) against a convex polyhedron given by its face planes (unit space; the proxy is the unit
    one scaled by (sx, sy, sz) metres, each face pulled in by SHADE_MARGIN)."""
    lo, hi = 0.0, math.inf
    for nx, ny, nz, d in planes:
        d -= SHADE_MARGIN * math.sqrt((nx / sx) ** 2 + (ny / sy) ** 2 + (nz / sz) ** 2)
        den = nx * ux + ny * uy + nz * uz
        num = d - (nx * ox + ny * oy + nz * oz)
        if abs(den) < 1e-15:
            if num < 0:
                return False
            continue
        t = num / den
        if den > 0:
            hi = min(hi, t)
        else:
            lo = max(lo, t)
        if lo > hi:
            return False
    return True


def extent(shape, rh, rv):
    """The drawn proxy's outer horizontal radius and its height range about cz: (r_out, z_lo, z_hi) offsets."""
    if shape == BOULDER:
        return rh * BOULDER_SCALE, -rv * BOULDER_SCALE, rv * BOULDER_SCALE
    if shape == CONE:
        return rh * CONE_R, 0.0, rv
    r = rh if shape == SPHERE else rv
    return rh * ICO_SCALE, -r * ICO_SCALE, r * ICO_SCALE


def ray_hits(shape, cx, cy, cz, rh, rv, px, py, pz, dx, dy, dz, ry=None) -> bool:
    """Does the ray from (px, py, pz) along (dx, dy, dz) (toward the sun; any length) meet the drawn proxy? Map axes
    (x east, y north, z up). (cx, cy, cz) = the ellipsoid's centre / the cone's base centre, absolute. `ry`: a
    different north-south radius (the boulders' fitted ellipsoids, `rock_proxy`); r_h is then the east-west one."""
    sy = rh if ry is None else ry
    if shape == BOULDER:  # the smooth ellipsoid, each radius pulled in by the margin (the drawn one is within 1.7 cm)
        m = SHADE_MARGIN
        return _ellipsoid3_hits(cx, cy, cz, rh - m, sy - m, rv - m, px, py, pz, dx, dy, dz)
    sv = rv if shape != SPHERE else rh
    planes = CONE_PLANES if shape == CONE else ICO_PLANES
    return _convex_hits(planes, (px - cx) / rh, (py - cy) / sy, (pz - cz) / sv, dx / rh, dy / sy, dz / sv, rh, sy, sv)


def inside(shape, cx, cy, cz, rh, rv, px, py, pz, ry=None) -> bool:
    """Is the point inside the drawn proxy (the shade mask leaves a solid's inside out of its check)?"""
    sv = rv if shape != SPHERE else rh
    sy = rh if ry is None else ry
    q = ((px - cx) / rh, (py - cy) / sy, (pz - cz) / sv)
    if shape == BOULDER:
        return q[0] * q[0] + q[1] * q[1] + q[2] * q[2] <= 1.0
    return all(nx * q[0] + ny * q[1] + nz * q[2] <= d for nx, ny, nz, d in (CONE_PLANES if shape == CONE else ICO_PLANES))


# Boulders cast from an ellipsoid fitted to the drawn rock (art 1.4c, SH2; art-director 6a: a box cast a sharp
# rectangle under a round rock, one off its base). fangScene draws occluder i of kind "rock" as rockGeometry(31 + i)
# (a lumpy unit icosahedron with a flattened underside) scaled (w/2, h/1.1, d/2), its origin ROCK_LIFT x h above the
# ground at the footprint's centre. ROCK_FIT[i] is that unit rock's bounding box, map axes: centre (x, y, z) and half
# extents; vitest fangCrowns.test.ts recomputes it from rockGeometry and fails when a rock is added or reseeded. The
# proxy is a smooth ellipsoid (shape BOULDER) centred on the box, its radii the box's half extents; the client draws it
# as IcosahedronGeometry(BOULDER_SCALE, BOULDER_DETAIL), 1280 faces straddling the surface within +-0.23% (1.7 cm on
# the biggest rock, under SHADE_MARGIN). Live check 6a: the 20-face crown polyhedron cast parallelograms with sharp
# corners and cut the rock tops with straight terminators. The same ellipse (rock_footprint) blocks walking, not the
# box, so nobody wedges in a box corner the rock doesn't fill. Ruins (boxy) keep their box.
ROCK_LIFT = 0.12
ROCK_RV = 1.0 / 1.1
ROCK_SEED = 31
BOULDER_DETAIL = 7
BOULDER_SCALE = 1.00227  # 2 / (1 + the detail-7 polyhedron's smallest face distance 0.99547): vertices out, faces in
ICO_AXIS = ICO_SCALE * (1 + math.sqrt(5)) / 2 / math.sqrt(1 + ((1 + math.sqrt(5)) / 2) ** 2)  # the polyhedron's x/y/z extent
ROCK_FIT = (
    (0.028, 0.068, 0.206, 1.019, 1.031, 0.761),
    (0.054, -0.004, 0.220, 1.086, 1.057, 0.773),
    (0.110, -0.007, 0.208, 1.054, 0.983, 0.745),
    (-0.010, -0.058, 0.252, 1.004, 1.051, 0.763),
    (-0.075, 0.084, 0.237, 1.072, 0.999, 0.816),
    (0.009, 0.048, 0.253, 1.094, 1.012, 0.724),
    (0.107, -0.086, 0.194, 0.967, 0.977, 0.666),
    (0.008, 0.009, 0.206, 1.012, 1.105, 0.768),
    (-0.045, -0.017, 0.256, 1.038, 1.024, 0.765),
    (-0.013, 0.025, 0.257, 1.136, 1.059, 0.804),
    (-0.085, 0.079, 0.282, 1.006, 1.051, 0.778),
    (0.052, -0.089, 0.298, 0.926, 0.957, 0.821),
)


def rock_proxy(i, o, ground):
    """(cx, cy, cz, rx, ry, rz) of the fitted ellipsoid of rock occluder i; `ground` = the ground at its centre."""
    fx, fy, fz, hx, hy, hz = ROCK_FIT[i]
    sx, sy, sz = (o["x1"] - o["x0"]) / 2, (o["y1"] - o["y0"]) / 2, o["h"] * ROCK_RV
    return ((o["x0"] + o["x1"]) / 2 + fx * sx, (o["y0"] + o["y1"]) / 2 + fy * sy, ground + ROCK_LIFT * o["h"] + fz * sz,
            hx * sx, hy * sy, hz * sz)


def rock_footprint(i, o):
    """(cx, cy, rx, ry): the plan ellipse of rock occluder i's fitted ellipsoid (its widest section): walk blocking."""
    cx, cy, _cz, rx, ry, _rz = rock_proxy(i, o, 0.0)
    return cx, cy, rx, ry


def smooth_hits(shape, cx, cy, cz, rh, rv, px, py, pz, dx, dy, dz) -> bool:
    """The smooth shapes the table describes (ellipsoid, cone): the proxies' design; `ray_hits` tests what is drawn."""
    if shape == CONE:
        return _cone_hits(cx, cy, cz, rh, rv, px, py, pz, dx, dy, dz)
    return _ellipsoid_hits(cx, cy, cz, rh, rh if shape == SPHERE else rv, px, py, pz, dx, dy, dz)


def samples(n: int = 120, seed: int = 4242) -> list:
    """Cases for the TS mirror: random rays near each shape plus grazing pairs 1 cm either side of the surface."""
    rng = random.Random(seed)
    out = []

    def add(shape, c, p, d, kind):
        out.append({"shape": shape, "c": [round(v, 6) for v in c], "p": [round(v, 6) for v in p],
                    "d": [round(v, 6) for v in d], "kind": kind,
                    "hit": ray_hits(shape, *[round(v, 6) for v in c], *[round(v, 6) for v in p], *[round(v, 6) for v in d])})

    for shape in (SPHERE, ELLIPSOID, CONE):
        for _ in range(n):
            rh = rng.uniform(1.5, 6.0)
            rv = rh if shape == SPHERE else rng.uniform(2.0, 14.0) if shape == CONE else rng.uniform(1.5, 4.5)
            c = (rng.uniform(-5, 5), rng.uniform(-5, 5), rng.uniform(2, 10))
            az, el = math.radians(rng.uniform(0, 360)), math.radians(rng.uniform(8, 60))
            d = (math.cos(el) * math.sin(az), math.cos(el) * math.cos(az), math.sin(el))
            mid = c[2] + (rv / 2 if shape == CONE else 0.0)  # aim around the shadow of the shape's middle
            p = (c[0] - d[0] * mid / d[2] + rng.uniform(-2, 2) * rh, c[1] - d[1] * mid / d[2] + rng.uniform(-2, 2) * rh, 0.0)
            add(shape, c + (rh, rv), p, d, "random")
        for _ in range(n // 4):  # grazing pairs: 1 cm either side of the drawn polyhedron's silhouette edge
            rh = rng.uniform(1.5, 6.0)
            c = (rng.uniform(-5, 5), rng.uniform(-5, 5), rng.uniform(2, 10))
            rv = rh if shape == SPHERE else rng.uniform(4.0, 14.0) if shape == CONE else rng.uniform(1.5, 4.5)
            az, el = rng.uniform(0, 2 * math.pi), math.radians(rng.uniform(8, 60))
            d = (math.cos(el) * math.sin(az), math.cos(el) * math.cos(az), math.sin(el))
            e = (math.cos(az), -math.sin(az), 0.0)  # horizontal, perpendicular to d
            mid = (c[0], c[1], c[2] + (rv / 2 if shape == CONE else 0.0))

            def at(k):
                return tuple(mid[i] + e[i] * k - 30.0 * d[i] for i in range(3))

            lo_k, hi_k = 0.0, 3.0 * rh
            for _ in range(60):
                k = (lo_k + hi_k) / 2
                if ray_hits(shape, *c, rh, rv, *at(k), *d):
                    lo_k = k
                else:
                    hi_k = k
            for kk, kind in ((hi_k + 0.01, "graze-out"), (lo_k - 0.01, "graze-in")):
                add(shape, c + (rh, rv), at(kk), d, kind)
    return out
