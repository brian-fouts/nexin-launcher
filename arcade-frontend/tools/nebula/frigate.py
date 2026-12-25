"""The Missile frigate: a ladder. A long tapered bow, two side beams that each carry a row of three open tubes, two slots you
see space through with a bridge between them, a square stern with an open notch. Its outline is in outlines.py, the places of
its engines, studs and bot in src/art/nebulaFittings.json; see fleet.py. One row of tubes and one missile are drawn on the
sheet; the game sets the row down on both beams and a missile into every tube (nebulaHulls.ts, `tubes`)."""
import math
from kit import *
from outlines import closed
from dreadnought import poly, ribs as _ribs

line = lambda v: smooth(-0.14, 0.14, v)
# where each team's paint ends, as signed distances (inside > 0): the bow up to the bridge, the side beams, the frame, the stern
EDGE = [lambda x, a: x - 5.6,
        lambda x, a: np.minimum(np.minimum(a - 8.2, 20.5 - x), x + 22.2),
        lambda x, a: np.minimum(np.minimum(8.2 - a, 25.4 - x), x + 19.4),
        lambda x, a: -6.5 - x]
TEARS = [(-19.4, -13.4, 5.2), (23.0, 9.4, 3.9), (2.6, 13.6, 4.6)]
TEAR_Z = 5.2
ROW = {False: 13.6, True: 14.6}  # how far out the middle of a row of tubes stands: base, heavy
PITCH = {False: 3.45, True: 4.0}
W = 5.3                          # the slots, a shade wider than the outline's

def masks(x, y, part):
    if part in ("missile", "remote"):  # a missile wears one band of its team's colour (a warhead two), wherever it lies
        m = line(np.where((x > 2.0) & (x < 5.4), 1.0, -1.0)) if part == "missile" else line(np.where((x > 1.6) & (x < 5.0) | (x > 7.4) & (x < 9.4), 1.0, -1.0)); return m, m, m, m
    if part in ("missile_bed", "remote_bed"): a = np.abs(y) + 13.6; return line(EDGE[0](x, a)), line(np.minimum(EDGE[1](x, a), 1.0)), 0 * x, line(EDGE[3](x, a))
    a = np.abs(y); return tuple(np.broadcast_to(line(e(x, a)), x.shape) for e in EDGE)

def shade(x, y, part):
    a = np.abs(y); return 0.95 * (1 - 0.72 * smooth(0.8, 0.45, np.minimum.reduce([np.abs(e(x, a)) for e in EDGE])))

def scorch(x, y, n, part):
    a = np.abs(y)
    if part.startswith("ribs"): return 0.05 + 0.5 * smooth(0.5, 0.8, n), 0 * x
    if part in ("missile_bed", "remote_bed"): return 0.75 * smooth(-6.5, -13, x + (n - 0.5) * 6), 0 * x                # what the motors blow out behind the tubes
    if part != "hull": return 0 * x, 0 * x
    b = 0.9 * smooth(-22.5, -27.6, x + (n - 0.5) * 6) * (a > 5)
    b = np.maximum(b, 0.6 * smooth(8.5, 14, x + (n - 0.5) * 5) * smooth(21, 16, x) * (a > 8.4) * (a < 18))                # and ahead of them
    o = 0 * x
    for hx, hy, r in [(hx, hy, r + 2.0) for hx, hy, r in TEARS] + [(14.0, -9.0, 3.4), (-17.0, 12.0, 3.6), (3.0, -1.6, 2.4)]:
        o = np.maximum(o, smooth(1.35, 0.7, np.hypot(x - hx, y - hy) / r + (n - 0.5) * 1.3))
    crack = np.maximum(smooth(0.7, 0.2, np.abs(x + 16.2 - 0.3 * y + (n - 0.5) * 6)), smooth(0.7, 0.2, np.abs(y + 6.5 + 0.25 * (x - 20) + (n - 0.5) * 6)) * (x > 14))
    return np.minimum(b, 0.8), np.clip(np.maximum(o * 0.94, crack), 0, 1)

def hull(p):
    hi = dict(lod="hi"); w = 5.2
    # the belly in six pieces, so both slots stay open right through it
    cut = dict(gap=0.5, tint=0.05)
    poly(p, [(32.5, 0), (32.5, 4.4), (26.5, 6), (23.5, 12.5), (21, 13.9), (21, 0)], 0, 3.6, PAINT, inset=0.0, **cut)
    for s in (1, -1): poly(p, [(21, w), (21, 13.9), (13, 19), (-14, 19), (-14, w)], 0, 3.6, PAINT, s, inset=0.0, cuts=[((5.6, 0), (1, 0)), ((-6.5, 0), (1, 0))], **cut)
    poly(p, [(6, 0), (6, w), (1, w), (1, 0)], 0, 3.6, PAINT, inset=0.0, **cut)
    poly(p, [(-14, 0), (-14, 19), (-24, 19), (-28, 13.5), (-28, 5), (-22, 5), (-22, 0)], 0, 3.6, PAINT, inset=0.0, **cut)
    # the bow: a long tapered deck in three steps with the bridge's glass
    poly(p, [(31.4, 0), (31.4, 3.5), (26.0, 5.1), (23.0, 11.6), (21.6, 12.6), (21.6, 0)], 3.5, 6.2, PAINT, inset=0.7, cuts=[((25.4, 0), (1, 0))], gap=0.5, tint=0.08)
    poly(p, [(30.2, 0), (30.2, 2.2), (25.8, 3.6), (22.4, 6.6), (22.4, 0)], 6.1, 7.8, PAINT, inset=0.6, cuts=[((25.4, 0), (1, 0))], gap=0.45, tint=0.1)
    poly(p, [(28.2, 0), (27.6, 1.7), (24.4, 2.9), (22.9, 2.5), (22.9, 0)], 7.7, 8.7, STEEL, inset=0.3, bevel=0.22, tint=0.05)
    p.add(dome(25.6, 0, 8.2, 1.95, 2.0, 26, 8, (1.25, 1.05)), GLASS, 0); p.add(box(25.2, 0, 9.6, 0.36, 3.9, 0.8), STEEL, 0.06, **hi); p.add(box(23.5, 0, 8.6, 0.7, 3.0, 0.6), DARK, 0.08, **hi)
    for y in (-1.6, 0, 1.6): p.add(box(29.4, y, 7.7, 0.7, 0.9, 0.4), DARK, 0.06, **hi)
    p.add(box(31.7, 0, 3.5, 1.2, 7.4, 1.9, inset=0.2), STEEL, 0.15)
    for s in (1, -1):
        poly(p, [(24.6, 7.4), (22.6, 11.0), (22.2, 7.8)], 6.1, 7.2, PAINT, s, inset=0.3, tint=0.1); p.add(rod((30.6, 3.2 * s, 6.6), (25.4, 4.8 * s, 6.8), 0.3, 8), DARK, 0, **hi)
        p.add(tube((22.6, 12.0 * s, 4.8), (23.6, 13.0 * s, 4.8), 1.3, 0.85, 16), DARK, 0)
        p.rivets([(30.4, 2.9 * s), (27.6, 3.9 * s), (26.0, 4.5 * s), (24.8, 5.9 * s), (22.6, 11.2 * s)], 6.2, 0.26); p.rivets([(29.6, 1.7 * s), (26.4, 2.9 * s), (24.6, 4.0 * s), (22.9, 5.6 * s)], 7.75, 0.22)
        # the frame round the slots: a rail with cross ties, cables along it
        poly(p, [(21.4, W + 0.2), (21.4, 7.9), (-14.2, 7.9), (-14.2, W + 0.2)], 3.5, 6.0, PAINT, s, inset=0.35, cuts=[((x, 0), (1, 0)) for x in (12.6, 5.6, -0.8, -6.5)], gap=0.45, tint=0.1)
        for x in (18.4, 15.4, 9.6, 2.6, -3.6, -9.8, -12.6): p.add(box(x, 6.7 * s, 5.9, 0.9, 2.2, 0.8, inset=0.1), STEEL, 0.08, **hi)
        p.add(rod((20.6, 7.1 * s, 6.3), (-13.4, 7.1 * s, 6.3), 0.34, 8), DARK, 0, **hi)
        # the side beam: a deck the tubes stand on, a hard outer edge
        poly(p, [(20.8, 8.5), (20.8, 12.6), (12.4, 17.9), (-14.2, 17.9), (-14.2, 8.5)], 3.5, 6.2, PAINT, s, inset=0.6, cuts=[((13.0, 0), (1, 0)), ((5.6, 0), (1, 0)), ((-6.5, 0), (1, 0))], gap=0.5, tint=0.08)
        poly(p, [(20.0, 8.9), (20.0, 12.0), (15.2, 14.9), (15.2, 8.9)], 6.1, 7.4, PAINT, s, inset=0.5, tint=0.1)
        for i in range(5): p.add(box(19.0 - i * 0.7, 10.6 * s, 7.3, 0.3, 2.3, 0.35), DARK, 0.04, **hi)
        p.rivets([(19.4, 9.4 * s), (19.4, 11.9 * s), (15.8, 9.4 * s), (15.8, 14.0 * s), (12.0, 17.3 * s), (9.0, 17.3 * s), (6.2, 17.3 * s), (5.0, 17.3 * s), (1.0, 17.3 * s), (-3.0, 17.3 * s), (-6.0, 17.3 * s), (-7.1, 17.3 * s), (-10.6, 17.3 * s), (-13.6, 17.3 * s)], 6.25, 0.27)
        p.add(tube((-9.4, 17.4 * s, 4.8), (-9.4, 18.9 * s, 4.8), 1.45, 0.95, 18), DARK, 0); p.add(tube((8.4, 17.4 * s, 4.8), (8.4, 18.9 * s, 4.8), 1.45, 0.95, 18), DARK, 0)
        # the stern's corners: an engine block each, the notch between them left open
        poly(p, [(-14.8, 5.4), (-14.8, 18.0), (-23.4, 18.0), (-26.8, 13.4), (-26.8, 5.9), (-21.6, 5.9)], 3.5, 7.0, PAINT, s, inset=0.7, cuts=[((-19.2, 0), (1, 0))], gap=0.5, tint=0.08)
        poly(p, [(-15.8, 8.4), (-15.8, 16.8), (-19.0, 16.8), (-19.0, 8.4)], 6.9, 8.4, PAINT, s, inset=0.5, tint=0.1); poly(p, [(-19.8, 7.4), (-19.8, 16.8), (-22.8, 16.8), (-24.6, 14.4), (-24.6, 7.4)], 6.9, 7.8, PAINT, s, inset=0.4, tint=0.1)
        for i in range(6): p.add(box(-17.4, (10.0 + i * 1.0) * s, 8.3, 2.0, 0.42, 0.4), DARK, 0.05, **hi)
        p.add(rod((-23.0, 10.4 * s, 6.0), (-25.6, 10.4 * s, 6.0), 2.5, 20, 3.0), DARK, 0); p.add(tube((-25.0, 10.4 * s, 6.0), (-29.0, 10.4 * s, 6.0), 3.0, 2.4, 28, 3.1), STEEL, 0); p.add(rod((-27.6, 10.4 * s, 6.0), (-28.5, 10.4 * s, 6.0), 2.45, 16), HOLE, 0)
        for x in (-25.6, -27.2): p.add(tube((x, 10.4 * s, 6.0), (x - 0.6, 10.4 * s, 6.0), 3.4, 2.4, 28), DARK, 0, **hi)
        p.rivets([(-15.4, 17.4 * s), (-18.6, 17.4 * s), (-19.9, 17.4 * s), (-23.0, 17.0 * s), (-26.0, 13.2 * s), (-26.0, 6.6 * s), (-22.4, 6.5 * s)], 7.0, 0.27); p.rivets([(-16.3, 8.9 * s), (-16.3, 16.3 * s), (-18.5, 16.3 * s), (-20.4, 16.2 * s), (-22.5, 16.2 * s), (-24.0, 8.0 * s), (-20.4, 8.0 * s)], 8.0, 0.22)
    # the crossbeam behind the second slot, and the bridge between the two with the repair bot's floor
    poly(p, [(-14.8, 0), (-14.8, 5.2), (-21.4, 5.2), (-21.4, 0)], 3.5, 6.4, PAINT, inset=0.5, cuts=[((-18.2, 0), (1, 0))], gap=0.4, tint=0.1)
    p.add(box(-16.6, 0, 6.3, 2.2, 7.6, 0.8, inset=0.2), STEEL, 0.12); p.add(box(-19.8, 0, 6.3, 1.8, 6.4, 0.6, inset=0.2), DARK, 0.12)
    for y in (-2.4, -0.8, 0.8, 2.4): p.add(box(-16.6, y, 7.0, 1.6, 0.5, 0.35), DARK, 0.05, **hi)
    poly(p, [(5.8, 0), (5.8, 5.6), (1.2, 5.6), (1.2, 0)], 3.5, 6.6, PAINT, inset=0.35, cuts=[((0, 2.7), (0, 1)), ((0, -2.7), (0, 1))], gap=0.4, tint=0.1)
    for s in (1, -1): p.add(box(3.5, 4.0 * s, 6.5, 2.4, 1.4, 0.4, inset=0.12), DARK, 0.08, **hi); p.rivets([(5.1, 0.6 * s), (5.1, 3.2 * s), (5.1, 4.9 * s), (1.9, 0.6 * s), (1.9, 3.2 * s), (1.9, 4.9 * s)], 6.55, 0.2)
    p.add(box(3.5, 0, 6.5, 2.6, 3.4, 0.4, inset=0.15), STEEL, 0.1, **hi)

def bed(p, big):
    """One row of three open tubes: painted walls and straps, the missiles lie bare between them. The base row's mouths are closed
    rims; the heavy one is longer, its walls taller, its mouths open cradles."""
    x0, x1, h, q = (-13.6, 13.8, 6.0, PITCH[True]) if big else (-10.6, 9.4, 5.1, PITCH[False]); r = q / 2
    if p.only == "lo": return p.add(box((x0 + x1) / 2, 0, 5.8, x1 - x0, 2 * h, 2.4), PAINT, 0)
    p.add(box((x0 + x1) / 2, 0, 5.8, x1 - x0, 2 * h, 1.2, inset=0.15), PAINT, 0.2)
    for k in (-1, 0, 1):
        p.add(box((x0 + x1) / 2, k * q, 6.9, x1 - x0 - 0.8, q - 0.9, 0.3), HOLE, 0)
        p.add(box(x0 + 1.0, k * q, 7.0, 1.4, q - 1.0, 1.6, inset=0.1), DARK, 0.1)                                      # the plate behind the motor
    for k in (-1.5, -0.5, 0.5, 1.5): p.add(box((x0 + x1) / 2, k * q, 6.9, x1 - x0, 0.9 if abs(k) < 1 else 1.05, 2.6 if big else 2.2, inset=0.12), PAINT, 0.15, cuts=[((5.6, 0), (1, 0)), ((-6.5, 0), (1, 0))], gap=0.35, tint=0.1)
    for x, w, m in (((10.8, 2.0, PAINT), (0.0, 1.5, DARK), (-8.6, 3.4, PAINT)) if big else ((8.2, 1.9, PAINT), (0.2, 1.3, DARK), (-7.0, 3.0, PAINT))):
        p.add(box(x, 0, 10.0 if big else 9.3, w, 2 * h, 0.9, inset=0.12), m, 0.18, tint=0.06)
        for k in (-1.5, -0.5, 0.5, 1.5): p.rivets([(x, k * q)], 10.9 if big else 10.2, 0.26)
    if not big:
        for k in (-1, 0, 1): p.add(tube((x1 + 0.2, k * q, 8.2), (x1 - 1.4, k * q, 8.2), r - 0.05, r - 0.5, 30), STEEL, 0)     # closed rims
    else:
        for k in (-1.5, -0.5, 0.5, 1.5): p.add(box(x1 - 0.5, k * q, 9.3, 1.5, 1.3, 0.7, inset=0.1), DARK, 0.1)
        for s in (1, -1): p.add(rod((x1 - 3.4, (h - 0.1) * s, 8.2), (x0 + 1.6, (h - 0.1) * s, 8.2), 0.4, 10), DARK, 0)

def missile(p, big):
    """One missile, nose forward, as it lies in a tube (the flying one is drawn on the effects sheet, tools/nebula/fxbig.py)."""
    z, r, x0, x1 = (8.3, 1.62, -12.2, 13.6) if big else (8.0, 1.12, -9.4, 10.4); nose = 4.4 if big else 3.6; w = 3.0 if big else 2.2
    if p.only == "lo": return p.add(prism([(x1, 0), (x1 - nose * 0.45, r * 0.8), (x1 - nose, r), (x0 + 4.2, r), (x0 + 1.6, w * 0.62), (x0, w * 0.62), (x0, -w * 0.62), (x0 + 1.6, -w * 0.62), (x0 + 4.2, -r), (x1 - nose, -r), (x1 - nose * 0.45, -r * 0.8)][::-1], 7.4, 9.2), STEEL, 0)
    p.add(rod((x0 + 0.6, 0, z), (x1 - nose, 0, z), r, 32), PAINT, 0)
    for k in range(5): u, v = k / 5, (k + 1) / 5; g = lambda t: r * math.sqrt(max(0.004, 1 - t ** 1.9)); p.add(rod((x1 - nose + nose * u, 0, z), (x1 - nose + nose * v, 0, z), g(u), 28, g(v)), DARK if big or k > 1 else STEEL, 0)
    if big: p.add(rod((x1 - 1.5, 0, z), (x1 - 0.2, 0, z), 0.95, 22, 0.5), GLASS, 0); p.add(tube((x1 - 1.7, 0, z), (x1 - 2.2, 0, z), 1.25, 0.7, 24), STEEL, 0)
    for x in ((x1 - nose - 0.2, 0.2, x0 + 4.6) if not big else (x1 - nose - 0.2, 6.4, 0.6, x0 + 5.4)): p.add(tube((x, 0, z), (x - 0.45, 0, z), r + 0.13, r - 0.3, 32), DARK, 0)
    p.add(tube((x0 + 1.0, 0, z), (x0, 0, z), r * 0.92, r * 0.6, 24), DARK, 0)
    for s in (1, -1): p.add(prism([(x0 + 4.0, r * 0.7 * s), (x0 + 1.8, w * 0.62 * s), (x0 + 0.2, w * 0.62 * s), (x0 + 0.6, r * 0.7 * s)][::s], z - 0.15, z + 0.3), STEEL, 0.06)
    p.add(box(x0 + 2.0, 0, z + r - 0.2, 3.2, 0.32, 0.8), STEEL, 0.05)

def mast(p):
    """The heavy fit's antenna, lying flat along the frame: a lattice with its dish at the bow."""
    y = 0
    if p.only == "lo": return p.add(prism([(29.8, -0.6), (29.8, 0.6), (28.0, 1.9), (25.8, 1.7), (25.2, 0.9), (-12.6, 1.2), (-12.6, -1.2), (25.2, -0.9), (25.8, -1.7), (28.0, -1.9)][::-1], 6.4, 8.6), STEEL, 0)
    for s in (1, -1): p.add(rod((-12.4, 0.95 * s, 7.4), (25.6, 0.6 * s, 7.4), 0.27, 10), STEEL, 0)
    p.add(rod((-12.4, 0, 8.2), (25.6, 0, 8.0), 0.27, 10), STEEL, 0)
    for i in range(18): u = -11.6 + i * 2.05; s = 1 if i % 2 else -1; p.add(rod((u, 0.9 * s, 7.4), (u + 2.05, -0.86 * s, 7.4), 0.16, 6), DARK, 0)
    p.add(box(-11.6, 0, 6.6, 2.2, 2.4, 2.0, inset=0.2), DARK, 0.12); p.add(box(6.6, 0, 6.6, 1.0, 2.5, 1.9, inset=0.15), PAINT, 0.1)
    p.add(clip(tube((25.4, 0, 7.6), (28.4, 0, 7.6), 0.7, 0.4, 28, 1.95), (0, 0, 7.6), (0, 0, 1), True), STEEL, 0); p.add(rod((26.0, 0, 7.8), (29.6, 0, 7.8), 0.28, 10), DARK, 0); p.add(disc(29.4, 0, 7.4, 0.5, 0.7, 14), STEEL, 0)

ribs = lambda p, k: _ribs(p, k, TEARS, "frigate")
GUNS = {"missile": lambda p: missile(p, False), "remote": lambda p: missile(p, True), "missile_bed": lambda p: bed(p, False), "remote_bed": lambda p: bed(p, True), "mast": mast}
MOUNTS = {"muzzle": (10.4, 0, 8, 0), "muzzle_big": (14.0, 0, 8, 0), "breech": (0, 13.6, 8, 0), "jet_main_0": (-28.8, 10.4, 6, math.pi), "jet_main_1": (-28.8, -10.4, 6, math.pi),
    "jet_left": (-9.4, 18.7, 4.8, math.pi / 2), "jet_right": (-9.4, -18.7, 4.8, -math.pi / 2), "jet_nose_l": (23.4, 12.8, 4.8, 0.95), "jet_nose_r": (23.4, -12.8, 4.8, -0.95),
    **{f"tear_{i}": (x, y, r, 0) for i, (x, y, r) in enumerate(TEARS)}}
