#!/usr/bin/env python3
"""Of Fire and Fang (cto N2 + the owner's sun rule 2026-12-17): writes the client's copy of the static map and the sun
samples from the server's sources, so the two never drift.

  arcade-frontend/src/games/fangMap.json         fang_maps.export_json(MAPS[DEFAULT_MAP]), byte for byte (the view's
                                                 map_hash is the first 16 hex of its sha256: vitest fangMap.test.ts)
  arcade-frontend/src/games/fangSunSamples.json  fang_sun.samples() + fang.clock_at at the
                                                 same times (vitest fangSun.test.ts checks fangSun.ts)
  arcade-frontend/src/games/fangCrownSamples.json  fang_crowns.samples(): crown-proxy ray hits, misses and grazes
                                                 (vitest fangCrowns.test.ts checks fangCrowns.ts)
  arcade-frontend/src/games/fangShadeSamples.json  step 6a (cto SH7 + CL1): the server's shade depth and light level at
                                                 points drawn by a shared PRNG (mulberry32, also in fangShade.ts), so
                                                 only the answers are stored (vitest fangShade.test.ts)
  arcade-frontend/src/games/fangShadeMask.json   the server's shade_layer at the SH7 shares (one with 20 walls /
                                                 towers built by place_building) for the harness shadow-mask render
                                                 (scripts/fang-shade-mask.mjs; the page loads it on demand)
  arcade-frontend/src/games/fangSceneryKinds.json  fang_scenery.export_json(): the scenery kit table (cto FM5, art
                                                 brief 13.1) the client draws the map's `scenery` rows by

Usage: scripts/fang-map-export.py [--check]   (--check: exit 1 if either file is out of date; test_shared_art.sh)"""
import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "arcade-backend"))
sys.path.insert(0, str(ROOT / "sdk" / "python"))
from arcade.games import fang, fang_crowns, fang_maps, fang_scenery, fang_shade, fang_sun  # noqa: E402

OUT = ROOT / "arcade-frontend" / "src" / "games"


def mulberry32(seed):
    """The shared point PRNG (fangShade.ts `mulberry32`): floats in [0, 1), identical in both languages."""
    a = seed & 0xFFFFFFFF

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = a
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt


SH7_SHARES = (0.05, 0.25, 0.5, 0.75, 0.95)  # cto SH7: 5 day shares + one with 20 built walls / towers
MASK_SHARES = (0.01,) + SH7_SHARES + (0.99,)  # the harness adds dawn's and dusk's first/last bucket (verifier 6a)
CL1_SHARES = ((False, 0.05), (False, 0.5), (False, 0.95), (True, 0.1), (True, 0.5), (True, 0.9))  # 3 day + 3 night


def points(seed, n, play):
    r = mulberry32(seed)
    x0, y0, x1, y1 = play
    return [(x0 + (x1 - x0) * r(), y0 + (y1 - y0) * r()) for _ in range(n)]


def seeded_match():
    """A seeded 1v1 match, as arcade/tests/test_fang.game() but without pytest (deploy.sh runs --check on the host)."""
    g = fang.Game({}, random.Random(1))
    assert g.seat("h0", "Hero 0", fang.HUMANS) and g.seat("v0", "Vamp 0", fang.VAMPIRES)
    g.begin()
    return g


def shade_samples():
    """SH7: 500 points x 6 cases, the exact `shaded()` depth (0 sun, 1 shade, 2 deep); CL1: 2 000 points x 6 shares,
    the server's light level (x 1000) with the lit pools of a 1v1 match's starter torches."""
    g = seeded_match()
    m, s = g.m, g.shade
    play = m["play"]
    vx, vy = m["village"]["x"], m["village"]["y"]
    rng = mulberry32(99)
    built = []
    for i in range(20):  # 20 walls / towers round the village
        x, y = vx - 35 + 70 * rng(), vy - 35 + 70 * rng()
        w, d, h = (4.0, 0.6, 2.8) if i % 3 else (3.0, 3.0, 8.2)
        built.append([round(x, 2), round(y, 2), round(x + w, 2), round(y + d, 2), h])
    cases = []
    for c, u in enumerate(SH7_SHARES + (0.3,)):
        sun = fang_sun.sun_of(u)
        boxes = built if c == len(SH7_SHARES) else []
        keys = [g.add_building(*b) for b in boxes]
        pts = points(1000 + c, 500, play) if not boxes else points(1000 + c, 500, (vx - 45, vy - 45, vx + 45, vy + 45))
        cases.append({"u": u, "sun": [round(sun[0], 6), round(sun[1], 6)], "boxes": boxes,
                      "depth": "".join(str(s.depth(x, y, sun, 2)) for x, y in pts)})
        for bid in keys:
            g.nav.remove_building(bid)
            s.remove(("b", bid))
            del g.buildings[bid]
    lights = [lt[:3] for lt in g.lights if lt[3]]
    light = []
    for c, (night, u) in enumerate(CL1_SHARES):
        t = fang_maps.DAY_S + u * fang_maps.NIGHT_S if night else u * fang_maps.DAY_S  # Normal speed
        on = fang.clock_at(t, "normal")[0] != "day"  # torches burn from dusk to dawn (fang.lights_on)
        sun = fang_sun.sun_of(u)
        pts = points(2000 + c, 2000, (vx - 60, vy - 60, vx + 60, vy + 60) if night or on else play)
        vals = []
        for x, y in pts:
            torch = max([fang_sun.pool(math.hypot(lx - x, ly - y), r) for lx, ly, r in lights] if on else [0.0])
            depth = 0 if night else s.depth(x, y, sun, 2)
            vals.append(round(1000 * fang_sun.light(night, depth, (torch,))))
        light.append({"night": night, "u": u, "t": t, "torches": on, "v": vals})
    return {"lift": fang_shade_mod().LIFT, "cover_r": fang_shade_mod().COVER_R, "roofed": list(fang_shade_mod().ROOFED),
            "door": {"models": list(fang_shade.DOOR_MODELS), "lip": fang_shade.DOOR_LIP, "depth": fang_shade.DOOR_DEPTH,
                     "lane_w": fang_maps.LANE_W, "rects": [list(d) for d in fang_shade.doors(m)]},
            "pool_edge": fang_sun.POOL_EDGE, "light": {k: getattr(fang_sun, k) for k in (
                "SUN_LIGHT", "SHADE_LIGHT", "DEEP_LIGHT", "MOON_LIGHT", "MOON_SHADE_LIGHT", "T_DETECT")},
            "buckets": fang_sun.BUCKETS, "lights": lights, "sh7": cases, "cl1": light,
            "rock_fit": [list(f) for f in fang_crowns.ROCK_FIT], "ico_axis": fang_crowns.ICO_AXIS,
            "boulder_detail": fang_crowns.BOULDER_DETAIL, "boulder_scale": fang_crowns.BOULDER_SCALE, "boulder_hits": boulder_hits()}


def boulder_hits(n=120, seed=77):
    """BOULDER ray answers (the smooth ellipsoid with the margin) for vitest: random rays at the map's rocks, half of
    them aimed within a few centimetres of the edge (the grazes the margin decides)."""
    m = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
    rng = random.Random(seed)
    rocks = [(i, o) for i, o in enumerate(m["occluders"]) if o["kind"] == "rock"]
    out = []
    while len(out) < n:
        i, o = rocks[len(out) % len(rocks)]
        cx, cy, cz, rx, ry, rz = fang_crowns.rock_proxy(i, o, fang_maps.ground(m, (o["x0"] + o["x1"]) / 2, (o["y0"] + o["y1"]) / 2))
        az, el = rng.uniform(0, 2 * math.pi), rng.uniform(0.1, 1.4)
        d = (math.cos(el) * math.sin(az), math.cos(el) * math.cos(az), math.sin(el))
        a = rng.uniform(0, 2 * math.pi)
        k = rng.uniform(0.98, 1.02) if len(out) % 2 else rng.uniform(0.0, 1.5)
        q = (cx + rx * k * math.cos(a), cy + ry * k * math.sin(a), cz + rng.uniform(-0.5, 0.5) * rz)  # a point the ray passes
        t = rng.uniform(5, 15)
        p = (q[0] - d[0] * t, q[1] - d[1] * t, q[2] - d[2] * t)
        row = [round(v, 6) for v in (cx, cy, cz, rx, ry, rz, *p, *d)]
        c0, c1, c2, r0, r1, r2 = row[:6]
        hit = fang_crowns.ray_hits(fang_crowns.BOULDER, c0, c1, c2, r0, r2, *row[6:12], r1)  # on the rounded numbers
        out.append(row + [1 if hit else 0])
    return out


def pack_bits(cells) -> str:
    """Cell k in byte k >> 3, bit k & 7, base64 (fangShade.unpackBits)."""
    import base64

    out = bytearray((len(cells) + 7) // 8)
    for k, v in enumerate(cells):
        if v:
            out[k >> 3] |= 1 << (k & 7)
    return base64.b64encode(bytes(out)).decode()


def shade_mask():
    """SH7 harness: shade_layer (static + buildings) at the 5 shares, dawn's/dusk's edge (0.01, 0.99) and one with 20
    real walls / towers."""
    g = seeded_match()
    s = g.shade
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    rng = mulberry32(7)
    built = []
    while len(built) < 20:
        kind = "tower" if len(built) % 3 == 0 else "wall"
        x, y, ax = vx - 40 + 80 * rng(), vy - 40 + 80 * rng(), rng() < 0.5
        b = g.place_building(kind, x, y, along_x=ax, done=True) if g.can_place(kind, x, y, ax) is None else None
        if b is not None and not isinstance(b, str):
            built.append(b)
    allb = list(g.buildings.values())  # the starter village (storehouse, torches) + the 20
    rows = [b.row() for b in allb]
    cases = []
    for c, u in enumerate(MASK_SHARES + (0.3,)):
        b = fang_sun.bucket_of(u)
        st = s.static.get(b)
        dyn = s.dyn.full(b) if c == len(MASK_SHARES) else None
        cells = [1 if st[k] or (dyn is not None and dyn[k]) else 0 for k in range(s.w * s.h)]
        az, el = fang_sun.bucket_sun(b)
        # cells whose centre is inside a caster's own box or a boulder's ellipsoid: nobody stands there, and the drawn solid (a rock sunk in
        # the ground, a wall) shades its inside only by its back faces, so the inside is left out of the check
        boxes = [(o["x0"], o["y0"], o["x1"], o["y1"]) for o in g.m["occluders"] if o["kind"] not in ("rock", "root")]  # ruins, nest walls
        rocks = [k for key, (k, _) in s.casters.items() if key[0] == "o" and k[0] == "crown"]  # fitted ellipsoids (rocks, roots)
        if dyn is not None:
            boxes += [bb.box[:4] for bb in allb if bb.box]
        solid = [0] * (s.w * s.h)
        for k in range(s.w * s.h):
            x, y = s.cell_center(k)
            pz = fang_maps.ground(g.m, x, y) + fang_shade.LIFT
            if any(x0 <= x <= x1 and y0 <= y <= y1 for x0, y0, x1, y1 in boxes) or any(
                    fang_crowns.inside(k[1], *k[2:7], x, y, pz, k[9]) for k in rocks):
                solid[k] = 1
        cases.append({"u": u, "bucket": b, "sun": [round(az, 6), round(el, 6)],
                      "buildings": rows if dyn is not None else [], "layer": pack_bits(cells), "solid": pack_bits(solid)})
    skip = [0] * (s.w * s.h)
    for k in s.cover_cells():
        skip[k] = 1
    return {"grid": {"x0": s.gx0, "y0": s.gy0, "w": s.w, "h": s.h, "c": s.c}, "covers": pack_bits(skip), "cases": cases}


def fang_shade_mod():
    from arcade.games import fang_shade
    return fang_shade


def files():
    m = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
    sun = {"el_min": fang_sun.EL_MIN, "el_max": fang_sun.EL_MAX, "night_el": fang_sun.NIGHT_EL, "moon_el_max": fang_sun.MOON_EL_MAX,
           "samples": fang_sun.samples(), "edge_s": fang.EDGE_S,
           "clock": [{"t": s["t"], "speed": s["speed"], "phase": c[0], "left": round(c[1], 6), "day": c[2]}
                     for s in fang_sun.samples() for c in [fang.clock_at(s["t"], s["speed"])]]}
    return {OUT / "fangMap.json": fang_maps.export_json(m),
            OUT / "fangSunSamples.json": (json.dumps(sun, indent=1) + "\n").encode(),
            OUT / "fangCrownSamples.json": (json.dumps(fang_crowns.samples(), separators=(",", ":")) + "\n").encode(),
            OUT / "fangShadeSamples.json": (json.dumps(shade_samples(), separators=(",", ":")) + "\n").encode(),
            OUT / "fangShadeMask.json": (json.dumps(shade_mask(), separators=(",", ":")) + "\n").encode(),
            OUT / "fangSceneryKinds.json": fang_scenery.export_json() + b"\n"}


def main(argv):
    stale = []
    for path, data in files().items():
        if "--check" in argv:
            if not path.exists() or path.read_bytes() != data:
                stale.append(path.name)
        else:
            path.write_bytes(data)
            print(f"wrote {path.relative_to(ROOT)} ({len(data)} bytes)")
    if stale:
        print("out of date (run scripts/fang-map-export.py): " + ", ".join(stale))
        return 1
    print(f"map hash {fang_maps.map_hash(fang_maps.MAPS[fang_maps.DEFAULT_MAP])}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
