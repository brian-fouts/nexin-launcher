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


def _cone_slack(cx, cy, z0, rb, hh, px, py, pz, dx, dy, dz, t):
    """How far inside the cone's side the ray's point at t is (m, >= 0 inside)."""
    qx, qy, z = px + t * dx - cx, py + t * dy - cy, pz + t * dz
    return rb * (1.0 - (z - z0) / hh) - math.sqrt(qx * qx + qy * qy)


def _cone_hits(cx, cy, z0, rb, hh, px, py, pz, dx, dy, dz) -> bool:
    """Upright solid cone (base at z0, radius rb, apex hh above). The ray meets it iff the concave slack has a
    non-negative maximum on the stretch of the ray between the base and apex heights (ternary search)."""
    if dz <= 0:
        return False  # the sun is above the horizon whenever shade is asked
    lo, hi = max(0.0, (z0 - pz) / dz), (z0 + hh - pz) / dz
    if hi < lo:
        return False
    for _ in range(100):
        m1, m2 = lo + (hi - lo) / 3.0, hi - (hi - lo) / 3.0
        if _cone_slack(cx, cy, z0, rb, hh, px, py, pz, dx, dy, dz, m1) < _cone_slack(cx, cy, z0, rb, hh, px, py, pz, dx, dy, dz, m2):
            lo = m1
        else:
            hi = m2
    return _cone_slack(cx, cy, z0, rb, hh, px, py, pz, dx, dy, dz, (lo + hi) / 2.0) >= 0


def ray_hits(shape, cx, cy, cz, rh, rv, px, py, pz, dx, dy, dz) -> bool:
    """Does the ray from (px, py, pz) along (dx, dy, dz) (toward the sun; any length) meet the proxy? Map axes (x east,
    y north, z up). (cx, cy, cz) = the ellipsoid's centre / the cone's base centre, absolute."""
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
        for _ in range(n // 4):
            rh = rng.uniform(1.5, 6.0)
            c = (rng.uniform(-5, 5), rng.uniform(-5, 5), rng.uniform(2, 10))
            if shape == CONE:
                hh = rng.uniform(4.0, 14.0)
                a = rng.uniform(0, 2 * math.pi)
                ex, ey = math.cos(a), math.sin(a)
                b = (c[0] + rh * ex, c[1] + rh * ey, c[2])  # a base rim point
                g = (-rh * ex, -rh * ey, hh)  # along the side to the apex
                nn = math.sqrt(hh * hh + rh * rh)
                nrm = (hh * ex / nn, hh * ey / nn, rh / nn)  # outward normal of the side
                for sgn, kind in ((1, "graze-out"), (-1, "graze-in")):
                    p = tuple(b[i] - 0.5 * g[i] + sgn * 0.01 * nrm[i] for i in range(3))
                    add(shape, c + (rh, hh), p, g, kind)
                continue
            rv = rh if shape == SPHERE else rng.uniform(1.5, 4.5)
            az, el = rng.uniform(0, 2 * math.pi), math.radians(rng.uniform(8, 60))
            dn = (math.cos(el) * math.sin(az), math.cos(el) * math.cos(az), math.sin(el))  # in the unit-sphere space
            e = (math.cos(az), -math.sin(az), 0.0)  # perpendicular to dn
            for sgn, kind in ((1, "graze-out"), (-1, "graze-in")):
                k = 1.0 + sgn * 0.01 / max(rh, rv)
                pu = tuple(e[i] * k - 3.0 * dn[i] for i in range(3))
                p = (c[0] + pu[0] * rh, c[1] + pu[1] * rh, c[2] + pu[2] * rv)
                add(shape, c + (rh, rv), p, (dn[0] * rh, dn[1] * rh, dn[2] * rv), kind)
    return out
