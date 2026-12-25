"""The Gunship: a beetle. One thick snout, two round shoulders with a glowing plasma chamber in each, a broad flat stern with
three engines in a row. Its outline is in outlines.py, the places of its engines, studs and bot in src/art/nebulaFittings.json."""
import math
from kit import *
from outlines import closed
from dreadnought import poly, ribs as _ribs

line = lambda v: smooth(-0.14, 0.14, v)
moon = lambda x: 12.6 + 0.016 * (x + 3.0) ** 2
# where each team's paint ends: the front, the two half-moons, the band, the rear
EDGE = [lambda x, a: x - 6.4,
        lambda x, a: a - moon(x),
        lambda x, a: 8.6 - a,
        lambda x, a: -4.6 - x]
TEARS = [(-9.8, 13.4, 5.8), (6.6, -14.0, 4.4), (-13.6, -10.8, 4.4)]
TEAR_Z = 6.0
CHAMBER = (3.4, 10.8, 3.9)

def masks(x, y, part):
    a = np.abs(y); return tuple(np.broadcast_to(line(e(x, a)), x.shape) for e in EDGE)

def shade(x, y, part):
    a = np.abs(y); return 0.95 * (1 - 0.72 * smooth(0.85, 0.5, np.minimum.reduce([np.abs(e(x, a)) for e in EDGE])))

def scorch(x, y, n, part):
    a = np.abs(y)
    if part.startswith("ribs"): return 0.05 + 0.5 * smooth(0.5, 0.8, n), 0 * x
    b = 0.9 * smooth(-16.5, -21, x + (n - 0.5) * 6) * (a < 17)
    b = np.maximum(b, 0.85 * smooth(21, 29, x + (n - 0.5) * 6) * (a < 8))
    if part != "hull": return np.minimum(b, 0.72) * (part in ("plasma", "charged")), 0 * x
    o = 0 * x
    for hx, hy, r in [(hx, hy, r + 2.1) for hx, hy, r in TEARS] + [(-1.6, 17.4, 4.0), (-4.6, -17.6, 3.6), (0.6, 3.4, 2.8)]:
        o = np.maximum(o, smooth(1.35, 0.7, np.hypot(x - hx, y - hy) / r + (n - 0.5) * 1.3))
    crack = np.maximum(smooth(0.7, 0.2, np.abs(x + 5.0 - 0.3 * y + (n - 0.5) * 6)) * (a < 15), smooth(0.6, 0.2, np.abs(y + 9.0 + 0.4 * x + (n - 0.5) * 5)) * (x > 0))
    return np.minimum(b, 0.8), np.clip(np.maximum(o * 0.94, crack), 0, 1)

def hull(p):
    O = closed("gunship"); hi = dict(lod="hi"); cx, cy, cr = CHAMBER
    p.add(prism(O, 0, 3.6, 0.5), PAINT, 0.35, cuts=[((6.4, 0), (1, 0)), ((-4.6, 0), (1, 0))], gap=0.5, tint=0.05)
    # two domed shells over the shoulders, each in three steps like a beetle's back, split by the spine
    poly(p, [(13.2, 0), (13.2, 11.9), (6.7, 18.2), (-1.2, 22.2), (-8.8, 22.5), (-16.6, 18.4), (-19.6, 16.0), (-19.6, 0)], 3.5, 7.2, PAINT, inset=1.1, cuts=[((6.4, 0), (1, 0)), ((-4.6, 0), (1, 0))], gap=0.5, tint=0.06)
    for s in (1, -1):
        poly(p, [(-1.8, 9.4), (-1.2, 16.4), (-1.6, 20.4), (-8.4, 20.7), (-15.4, 17.0), (-16.4, 14.8), (-16.4, 9.4)], 7.1, 9.0, PAINT, s, inset=0.9, cuts=[((-7.6, 0), (1, 0)), ((-12.2, 0), (1, 0))], gap=0.5, tint=0.1)
        poly(p, [(-3.4, 10.6), (-3.2, 17.4), (-6.8, 17.8), (-6.8, 10.6)], 8.9, 10.4, PAINT, s, inset=0.7, tint=0.08)
        poly(p, [(-8.4, 10.6), (-8.4, 17.6), (-11.4, 16.6), (-11.4, 10.6)], 8.9, 10.2, PAINT, s, inset=0.6, tint=0.1)
        poly(p, [(12.0, 8.0), (12.0, 11.2), (8.8, 14.2), (8.8, 8.0)], 7.1, 8.6, PAINT, s, inset=0.5, tint=0.08)
        poly(p, [(7.6, 15.6), (4.6, 17.6), (0.2, 19.8), (0.2, 16.0), (4.6, 15.6)], 7.1, 8.5, PAINT, s, inset=0.5, tint=0.1)
        for i in range(6): p.add(box(-4.0 - i * 0.44, 14.6 * s, 10.3, 0.2, 3.4, 0.3), DARK, 0.03, **hi)
        for i in range(4): p.add(box(-9.0 - i * 0.66, 13.6 * s, 10.1, 0.32, 3.8, 0.4), DARK, 0.05, **hi)
        p.add(disc(-14.2, 13.0 * s, 8.9, 1.35, 0.5, 20), DARK, 0.1, **hi); p.add(disc(-14.2, 13.0 * s, 9.3, 0.8, 0.4, 6), STEEL, 0.1, **hi)
        # the plasma chamber: a well with a lit dome under a cage, pipes to the gun and back to the engines
        p.add(tube((cx, cy * s, 6.8), (cx, cy * s, 9.4), cr + 1.0, cr, 40), STEEL, 0); p.add(disc(cx, cy * s, 7.0, cr, 0.5, 30), HOLE, 0, **hi); p.add(dome(cx, cy * s, 7.4, cr * 0.86, 2.0, 30, 8), WINDOW, 0)
        for k in range(3):
            a = k * math.pi / 3 + 0.26; c, v = math.cos(a) * (cr + 0.4), math.sin(a) * (cr + 0.4); p.add(rod((cx - c, cy * s - v, 9.8), (cx + c, cy * s + v, 9.8), 0.34, 10), DARK, 0, **hi)
        p.add(disc(cx, cy * s, 9.6, 1.05, 0.7, 20), STEEL, 0.1, **hi)
        for k in range(6): a = k * math.pi / 3 + 0.26; p.add(box(cx + (cr + 0.6) * math.cos(a), cy * s + (cr + 0.6) * math.sin(a), 9.2, 1.0, 0.9, 0.5, rot=a), DARK, 0.08, **hi)
        p.add(rod((cx - 4.4, cy * s, 8.0), (-1.8, 9.0 * s, 8.4), 0.75, 12), DARK, 0, **hi); p.add(rod((-1.8, 9.0 * s, 8.4), (-15.6, 9.0 * s, 8.4), 0.6, 12), DARK, 0, **hi)
        for x in (-4.0, -8.0, -12.0): p.add(box(x, 9.0 * s, 8.6, 0.7, 1.7, 0.7), STEEL, 0.08, **hi)
        for x in (-6.0, -11.0): p.add(tube((x, 20.6 * s, 5.4), (x, 22.8 * s, 5.4), 1.45, 0.95, 18), DARK, 0)
        p.rivets([(12.4, 11.2 * s), (9.6, 14.4 * s), (5.6, 18.2 * s), (0.6, 20.8 * s), (-2.6, 21.4 * s), (-9.0, 21.7 * s), (-13.0, 19.4 * s), (-17.4, 16.8 * s), (-18.8, 12.6 * s), (-18.8, 4.2 * s)], 7.0, 0.3)
        p.rivets([(-2.4, 10.4 * s), (-2.6, 19.4 * s), (-7.2, 19.8 * s), (-8.2, 19.6 * s), (-11.6, 18.0 * s), (-15.2, 15.6 * s), (-15.4, 10.4 * s), (-12.8, 10.4 * s)], 8.95, 0.26); p.rivets([(11.4, 8.7 * s), (11.4, 10.8 * s), (9.5, 12.8 * s), (0.9, 18.6 * s), (4.4, 16.8 * s)], 8.45, 0.24)
        p.add(box(17.0, 6.0 * s, 3.5, 7.0, 0.9, 1.7, inset=0.12), PAINT, 0.12); p.add(rod((12.4, 7.0 * s, 7.6), (6.8, 7.0 * s, 8.0), 0.5, 10), DARK, 0, **hi)
    # the spine: bridge, bot's floor
    poly(p, [(12.6, 0), (12.6, 5.6), (7.4, 6.6), (-14.8, 6.8), (-14.8, 0)], 7.1, 8.7, PAINT, inset=0.5, cuts=[((6.4, 0), (1, 0)), ((-0.4, 0), (1, 0)), ((-4.6, 0), (1, 0)), ((-10.6, 0), (1, 0))], gap=0.45, tint=0.1)
    poly(p, [(12.0, 0), (11.2, 2.4), (9.0, 3.2), (4.6, 2.8), (4.0, 0)], 8.6, 9.6, STEEL, inset=0.3, bevel=0.25, tint=0.05)
    p.add(dome(8.1, 0, 9.0, 2.35, 2.4, 26, 8, (1.32, 1.0)), GLASS, 0); p.add(box(7.4, 0, 10.7, 0.4, 4.4, 0.9), STEEL, 0.08, **hi); p.add(rod((10.8, 0, 10.2), (5.2, 0, 10.8), 0.2, 6), STEEL, 0, **hi)
    for s in (1, -1):
        p.add(box(1.9, 4.6 * s, 8.6, 2.6, 2.4, 0.5, inset=0.2), DARK, 0.1, **hi); p.add(box(-2.6, 5.0 * s, 8.6, 2.2, 2.0, 0.5, inset=0.2), STEEL, 0.1, **hi); p.add(box(-12.8, 4.2 * s, 8.6, 2.4, 3.2, 0.5, inset=0.2), STEEL, 0.1, **hi)
        for i in range(3): p.add(box(2.7 - i * 0.8, 4.6 * s, 9.0, 0.3, 1.7, 0.3), STEEL, 0.04, **hi)
        p.rivets([(12.0, 5.0 * s), (7.0, 6.0 * s), (5.8, 6.1 * s), (0.2, 6.2 * s), (-1.0, 6.2 * s), (-4.0, 6.2 * s), (-5.2, 6.2 * s), (-10.0, 6.2 * s), (-11.2, 6.2 * s), (-14.2, 6.2 * s)], 8.65, 0.22)
    # the snout's lower lip and the trough the barrel lies in
    poly(p, [(28.0, 0), (28.0, 5.0), (12.8, 5.0), (12.8, 0)], 3.5, 3.9, HOLE, bevel=0, inset=0, **hi)
    # the stern: a long bay with three plain nozzles
    poly(p, [(-15.4, 0), (-15.4, 14.8), (-20.2, 14.8), (-20.2, 0)], 7.1, 7.5, HOLE, bevel=0, inset=0, **hi)
    p.add(box(-15.6, 0, 7.2, 1.0, 29.6, 1.3, inset=0.15), STEEL, 0.15)
    for y in (-5.0, 5.0): p.add(box(-18.0, y, 7.2, 5.4, 1.0, 1.4, inset=0.15), STEEL, 0.15)
    for y in (0, 10.0, -10.0):
        p.add(rod((-13.4, y, 6.2), (-15.8, y, 6.2), 2.8, 20, 3.3), DARK, 0); p.add(tube((-15.8, y, 6.2), (-20.9, y, 6.2), 3.2, 2.6, 28, 3.4), STEEL, 0); p.add(rod((-19.2, y, 6.2), (-20.4, y, 6.2), 2.7, 16), HOLE, 0)
        for x in (-16.4, -18.2): p.add(tube((x, y, 6.2), (x - 0.6, y, 6.2), 3.6, 2.6, 28), DARK, 0, **hi)

def bed(p, big):
    """The collar at the snout's root with the pipes from both chambers; the heavy gun's are thick and meet in a block."""
    w = 6.9 if big else 5.9; cx, cy, cr = CHAMBER
    poly(p, [(18.6, 0), (18.6, w - 1.5), (17.4, w), (14.2, w), (13.0, w - 1.2), (13.0, 0)], 8.0, 13.2, PAINT, inset=0.9, bevel=0.35, cuts=[((0, 2.6), (0, 1)), ((0, -2.6), (0, 1))], gap=0.4, tint=0.06)
    p.add(box(15.8, 0, 13.0, 2.6, 3.4, 0.7, inset=0.2), DARK, 0.12)
    for s in (1, -1):
        r = 1.65 if big else 0.95
        p.add(rod((cx + 3.4, (cy - 1.0) * s, 9.4), (14.6, (w - 1.9) * s, 11.4), r, 18), STEEL, 0)
        for u in (0.25, 0.5, 0.75):
            q = Vector((cx + 3.4 + (11.2 - cx) * u, (cy - 1.0 + (w - 0.9 - cy) * u) * s, 9.4 + 2.0 * u)); v = Vector((11.2 - cx, (w - 0.9 - cy) * s, 2.0)).normalized() * 0.4
            p.add(tube(tuple(q - v), tuple(q + v), r + 0.35, r - 0.2, 20), DARK, 0, lod="hi")
        p.rivets([(18.0, (w - 2.2) * s), (17.2, (w - 1.1) * s), (14.4, (w - 1.1) * s), (13.5, (w - 1.8) * s)], 13.0, 0.24)
        if big:
            p.add(box(16.0, 3.9 * s, 13.0, 2.4, 1.5, 0.9, inset=0.2), WINDOW, 0.15)
            p.add(rod((19.8, (w - 0.8) * s, 9.0), (13.6, (w + 0.4) * s, 9.0), 0.8, 14), STEEL, 0, lod="hi")

def barrel(p, big):
    """The snout itself, which recoils. The heavy one flares into a wide nozzle with a ring of claws at its lip."""
    z = 8.0
    if p.only == "lo":
        L = [(30.2, 0), (30.2, 7.2), (29.2, 7.6), (26.6, 7.2), (23.6, 5.7), (13.4, 5.4), (13.4, 0)] if big else [(28.4, 0), (28.4, 5.6), (27.6, 5.8), (25.6, 5.8), (25.2, 5.0), (13.4, 5.0), (13.4, 0)]
        return poly(p, L, 7.5, 13.0, STEEL, bevel=0, inset=0)
    r = 5.4 if big else 5.0
    p.add(rod((13.4, 0, z), (24.2, 0, z), r, 48), STEEL, 0)
    for x in ((19.4, 21.4, 23.4) if big else (19.6, 21.2, 22.8, 24.4)):                                              # lit coils under dark hoops
        p.add(tube((x, 0, z), (x - 0.7, 0, z), r + 0.18, r - 0.4, 48), WINDOW, 0); p.add(tube((x - 0.7, 0, z), (x - 1.3, 0, z), r + 0.42, r - 0.4, 48), DARK, 0)
    for a in (-0.95, 0, 0.95): p.add(rod((24.0, r * 0.98 * math.sin(a), z + r * 0.98 * math.cos(a)), (14.4, r * 0.98 * math.sin(a), z + r * 0.98 * math.cos(a)), 0.42, 10), DARK, 0)
    if big:
        p.add(tube((23.6, 0, z), (28.8, 0, z), 5.6, 4.6, 56, 7.3), STEEL, 0); cut = lambda b: clip(b, (27.9, 0, z), (13.0, 0, 4.6), False)
        p.add(cut(tube((26.0, 0, z), (30.4, 0, z), 7.55, 6.1, 56)), PAINT, 0); p.add(cut(rod((25.2, 0, z), (30.0, 0, z), 6.2, 48)), HOLE, 0); p.add(tube((26.2, 0, z), (25.6, 0, z), 7.0, 5.0, 56), DARK, 0)
        for k in range(7): a = -1.35 + k * 0.45; p.add(box(27.6, 7.0 * math.sin(a), z + 6.9 * math.cos(a), 2.6, 1.1, 0.8), DARK, 0.1)
    else:
        cut = lambda b: clip(b, (26.4, 0, z), (10.0, 0, 4.4), False)
        p.add(cut(tube((24.8, 0, z), (28.4, 0, z), 5.75, 4.3, 52)), STEEL, 0); p.add(cut(rod((24.4, 0, z), (28.0, 0, z), 4.4, 44)), HOLE, 0); p.add(tube((25.4, 0, z), (24.8, 0, z), 5.4, 4.0, 52), DARK, 0)

ribs = lambda p, k: _ribs(p, k, TEARS, "gunship")
GUNS = {"plasma": lambda p: barrel(p, False), "charged": lambda p: barrel(p, True), "plasma_bed": lambda p: bed(p, False), "charged_bed": lambda p: bed(p, True)}
MOUNTS = {"muzzle": (28.0, 0, 8, 0), "muzzle_big": (29.6, 0, 8, 0), "breech": (13, 0, 9, 0), **{f"jet_main_{i}": (-20.6, y, 6.2, math.pi) for i, y in enumerate((0, 10.0, -10.0))},
    "jet_left": (-8.5, 23.2, 5.4, math.pi / 2), "jet_right": (-8.5, -23.2, 5.4, -math.pi / 2), "jet_nose_l": (10.6, 16.0, 5, 0.85), "jet_nose_r": (10.6, -16.0, 5, -0.85),
    **{f"tear_{i}": (x, y, r, 0) for i, (x, y, r) in enumerate(TEARS)}}
