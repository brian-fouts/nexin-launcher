"""The Interceptor: a round body with two long prongs and a deep gap between them; the beam's lens stands at the gap's root.
Its outline is in outlines.py, the places of its engines, studs and bot in src/art/nebulaFittings.json; see fleet.py."""
import math
from kit import *
from outlines import closed
from dreadnought import poly, ribs as _ribs

line = lambda v: smooth(-0.13, 0.13, v)
# where each team's paint ends, as signed distances (inside > 0): the prongs, the flanks, the round body, the tail
EDGE = [lambda x, a: x - 0.9,
        lambda x, a: np.minimum(a - 8.4, 0.9 - x),
        lambda x, a: np.minimum(8.4 - a, 0.9 - x),
        lambda x, a: -5.4 - x]
TEARS = [(-7.6, 9.6, 4.2), (10.4, -8.2, 3.3), (-10.6, -7.4, 3.2)]
TEAR_Z = 5.0

def masks(x, y, part):
    a = np.abs(y); return tuple(np.broadcast_to(line(e(x, a)), x.shape) for e in EDGE)

def shade(x, y, part):
    a = np.abs(y); return 0.95 * (1 - 0.72 * smooth(0.75, 0.4, np.minimum.reduce([np.abs(e(x, a)) for e in EDGE])))

def scorch(x, y, n, part):
    a = np.abs(y)
    if part.startswith("ribs"): return 0.05 + 0.5 * smooth(0.5, 0.8, n), 0 * x
    b = 0.9 * smooth(-14.5, -19, x + (n - 0.5) * 5) * (a < 8)                                       # soot of the engines
    b = np.maximum(b, 0.42 * smooth(6.4, 4.6, a + (n - 0.5) * 2.4) * smooth(-1, 4, x))               # and of the beam, along the gap
    if part != "hull": return 0 * x, 0 * x
    o = 0 * x
    for hx, hy, r in [(hx, hy, r + 1.7) for hx, hy, r in TEARS] + [(13.0, 7.8, 2.6), (-1.0, -11.0, 3.0), (-3.4, 4.0, 2.2)]:
        o = np.maximum(o, smooth(1.35, 0.7, np.hypot(x - hx, y - hy) / r + (n - 0.5) * 1.3))
    crack = smooth(0.6, 0.2, np.abs(x + 4.4 + 0.35 * y + (n - 0.5) * 5)) * (a < 12)
    return np.minimum(b, 0.8), np.clip(np.maximum(o * 0.94, crack), 0, 1)

def hull(p):
    O = closed("interceptor"); hi = dict(lod="hi")
    p.add(prism(O, 0, 3.2, 0.4), PAINT, 0.3, cuts=[((0.9, 0), (1, 0)), ((-5.4, 0), (1, 0))], gap=0.4, tint=0.05)
    # the round body: a deck, armour over the flanks, a spine down the middle
    poly(p, [(-1.8, 0), (-1.8, 4.8), (0.9, 5.8), (0.9, 14.7), (-5.6, 14.8), (-10.2, 11.2), (-13.8, 9.7), (-15.2, 5.6), (-15.2, 0)], 3.1, 6.0, PAINT, inset=0.7, cuts=[((-5.4, 0), (1, 0))], gap=0.4, tint=0.07)
    poly(p, [(-2.6, 0), (-2.6, 4.2), (-4.4, 6.9), (-11.6, 6.9), (-14.0, 4.8), (-14.0, 0)], 5.9, 7.4, PAINT, inset=0.6, cuts=[((-9.4, 0), (1, 0))], gap=0.4, tint=0.08)
    for s in (1, -1):
        poly(p, [(0.3, 9.2), (0.3, 13.2), (-5.2, 13.6), (-9.3, 10.5), (-9.3, 9.2)], 5.9, 7.5, PAINT, s, inset=0.5, cuts=[((-4.6, 0), (1, 0))], gap=0.45, tint=0.1)
        for i in range(5): p.add(box(-1.0 - i * 0.68, 11.4 * s, 7.4, 0.32, 2.4, 0.4), DARK, 0.05, **hi)               # louvres
        p.add(disc(-6.8, 10.6 * s, 7.4, 0.95, 0.4, 18), DARK, 0.08, **hi); p.add(disc(-6.8, 10.6 * s, 7.7, 0.55, 0.3, 6), STEEL, 0.08, **hi)
        p.add(rod((-3.0, 7.9 * s, 6.4), (-12.4, 7.6 * s, 6.4), 0.42, 10), DARK, 0, **hi); p.add(rod((-3.4, 8.7 * s, 6.2), (-10.6, 8.5 * s, 6.2), 0.24, 8), STEEL, 0, **hi)
        p.add(box(-12.0, 8.0 * s, 5.9, 2.0, 1.8, 0.7, inset=0.2), STEEL, 0.12, **hi)
        for i in range(3): p.add(box(-11.4 - i * 0.62, 5.5 * s, 7.3, 0.28, 1.7, 0.35), DARK, 0.04, **hi)
        p.add(tube((-3.6, 14.4 * s, 4.6), (-3.6, 16.1 * s, 4.6), 1.15, 0.75, 16), DARK, 0)                            # side jet
        # a prong: an armoured finger in two steps, its inner side a bar of cooling teeth, a pipe along the outside
        poly(p, [(19.9, 5.4), (18.9, 7.8), (9.8, 11.7), (2.3, 15.2), (2.3, 5.4), (4.4, 5.6)], 3.1, 5.6, PAINT, s, inset=0.45, cuts=[((13.6, 0), (1, 0)), ((7.6, 0), (1, 0))], gap=0.45, tint=0.09)
        poly(p, [(17.4, 6.4), (16.6, 7.6), (9.6, 10.4), (3.6, 13.1), (3.6, 6.9), (8.0, 6.7)], 5.5, 6.9, PAINT, s, inset=0.45, cuts=[((10.6, 0), (1, 0))], gap=0.4, tint=0.1)
        poly(p, [(9.4, 7.4), (9.0, 9.6), (4.8, 11.4), (4.8, 7.6)], 6.8, 7.7, STEEL, s, inset=0.35, tint=0.1)
        for i in range(4): p.add(box(8.2 - i * 0.78, 9.0 * s, 7.6, 0.34, 1.9, 0.35), DARK, 0.05, **hi)
        for i in range(11): p.add(box(17.4 - i * 1.3, 5.5 * s, 5.4, 0.6, 0.9, 0.55), DARK, 0.06, **hi)
        p.add(rod((18.2, 7.6 * s, 5.4), (10.0, 11.1 * s, 5.4), 0.3, 8), DARK, 0, **hi); p.add(box(18.7, 6.5 * s, 5.4, 1.3, 1.5, 0.7, inset=0.15), DARK, 0.12)
        p.add(rod((2.6, 6.2 * s, 6.0), (-3.6, 5.0 * s, 7.6), 0.55, 12), DARK, 0, **hi)                                 # the cable that feeds it
        p.rivets([(16.4, 6.7 * s), (14.4, 7.8 * s), (12.4, 8.8 * s), (11.6, 7.1 * s), (14.6, 6.8 * s), (4.2, 12.4 * s), (6.8, 11.2 * s)], 6.85, 0.2)
        p.rivets([(0.0, 5.9 * s), (0.2, 14.2 * s), (-5.4, 14.2 * s), (-9.6, 11.0 * s), (-13.2, 9.2 * s), (-14.6, 5.8 * s)], 5.95, 0.22); p.rivets([(-0.2, 9.6 * s), (-0.2, 12.7 * s), (-4.0, 13.0 * s), (-5.4, 12.8 * s), (-8.8, 10.4 * s), (-8.8, 9.6 * s)], 7.45, 0.19)
        p.rivets([(-4.8, 6.4 * s), (-8.8, 6.4 * s), (-10.0, 6.4 * s), (-13.4, 4.5 * s)], 7.35, 0.19)
    # the pilot sits right behind the lens
    poly(p, [(-3.6, 0), (-4.2, 2.0), (-6.0, 2.7), (-9.0, 2.1), (-9.6, 0)], 7.3, 8.1, STEEL, inset=0.25, bevel=0.2, tint=0.05)
    p.add(dome(-6.5, 0, 7.7, 1.75, 2.0, 24, 8, (1.42, 1.0)), GLASS, 0); p.add(box(-6.9, 0, 9.1, 0.34, 3.4, 0.7), STEEL, 0.06, **hi); p.add(rod((-4.4, 0, 8.7), (-8.8, 0, 8.9), 0.16, 6), STEEL, 0, **hi)
    # two short nozzles side by side
    poly(p, [(-13.6, 0), (-13.6, 5.2), (-16.4, 5.2), (-16.4, 0)], 5.9, 6.3, HOLE, bevel=0, inset=0, **hi)
    for s in (1, -1):
        p.add(rod((-11.8, 2.85 * s, 5.0), (-14.6, 2.85 * s, 5.0), 1.6, 18, 2.0), DARK, 0); p.add(tube((-14.4, 2.85 * s, 5.0), (-19.1, 2.85 * s, 5.0), 1.9, 1.45, 24, 1.85), STEEL, 0); p.add(rod((-17.6, 2.85 * s, 5.0), (-18.6, 2.85 * s, 5.0), 1.5, 14), HOLE, 0)
        for x in (-15.0, -16.8): p.add(tube((x, 2.85 * s, 5.0), (x - 0.5, 2.85 * s, 5.0), 2.15, 1.5, 24), DARK, 0, **hi)

def bed(p, big):
    """What the lens stands in at the gap's root. The focusing one brings a cooling fin outside each prong."""
    if not big:
        poly(p, [(-1.0, 0), (-1.0, 2.6), (-2.4, 3.6), (-4.2, 3.0), (-4.2, 0)], 7.2, 8.6, STEEL, inset=0.35, bevel=0.2, tint=0.05)
        for s in (1, -1): p.add(box(-2.6, 2.9 * s, 8.4, 1.7, 0.6, 0.45), DARK, 0.06, lod="hi")
        return
    poly(p, [(-0.9, 0), (-0.9, 3.5), (-2.6, 5.2), (-4.4, 4.4), (-4.4, 0)], 7.2, 8.9, STEEL, inset=0.35, bevel=0.22, tint=0.05)
    for s in (1, -1):
        for a in (0.7, 1.35): p.add(box(-2.3 - 3.7 * math.cos(a) * 0.6, 3.9 * math.sin(a) * s, 8.7, 1.0, 0.8, 0.8, rot=-a * s), DARK, 0.1, lod="hi")
        poly(p, [(14.4, 10.0), (12.0, 13.9), (4.6, 17.2), (3.6, 14.8), (9.8, 11.9)], 3.4, 5.2, PAINT, s, inset=0.4, bevel=0.25, tint=0.06)        # the fin, ribbed
        for i in range(8): u = i / 7; p.add(box(12.3 - 7.6 * u, (12.4 + 3.1 * u) * s, 5.0, 0.42, 2.5, 0.75, rot=-0.42 * s), DARK, 0.06, lod="hi")
        p.add(rod((3.0, 13.2 * s, 6.6), (6.4, 14.6 * s, 5.4), 0.55, 12), DARK, 0, lod="hi"); p.add(rod((1.0, 11.8 * s, 7.4), (3.4, 13.4 * s, 6.6), 0.55, 12), DARK, 0, lod="hi")

def barrel(p, big):
    """The lens in its ring: it runs forward while the beam burns."""
    x, r = (-1.9, 2.55) if big else (-1.5, 1.6)
    if p.only == "lo": p.add(disc(x, 0, 8.4, r + 0.75, 2.4, 14), STEEL, 0); return
    p.add(tube((x, 0, 8.4), (x, 0, 10.0), r + 0.75, r, 36), STEEL, 0)
    if big:  # faceted: six panes round a table, bright seams between them
        p.add(disc(x, 0, 8.4, r, 0.9, 24), HOLE, 0)
        for k in range(6):
            a0, a1 = k * math.pi / 3 + 0.07, (k + 1) * math.pi / 3 - 0.07; q = lambda R, a: (x + R * math.cos(a), R * math.sin(a))
            p.add(prism([q(r * 0.50, a0), q(r * 0.94, a0), q(r * 0.94, a1), q(r * 0.50, a1)], 9.2, 10.2 - 0.2 * (k % 2)), WINDOW if k % 2 else GLASS, 0.12)
        p.add(disc(x, 0, 9.6, r * 0.46, 1.0, 6, r * 0.32), WINDOW, 0.08)
        for k in range(6): a = k * math.pi / 3; p.add(box(x + (r + 0.6) * math.cos(a), (r + 0.6) * math.sin(a), 9.6, 0.8, 0.7, 0.6, rot=a), DARK, 0.08)
    else:
        p.add(disc(x, 0, 8.4, r, 0.7, 24), GLASS, 0); p.add(dome(x, 0, 9.0, r * 0.62, 0.9, 20, 5), WINDOW, 0)
        for k in range(3): a = k * 2 * math.pi / 3; p.add(box(x + (r + 0.5) * math.cos(a), (r + 0.5) * math.sin(a), 9.7, 0.7, 0.6, 0.45, rot=a), DARK, 0.06)

ribs = lambda p, k: _ribs(p, k, TEARS, "interceptor")
GUNS = {"laser": lambda p: barrel(p, False), "focus": lambda p: barrel(p, True), "laser_bed": lambda p: bed(p, False), "focus_bed": lambda p: bed(p, True)}
MOUNTS = {"muzzle": (-0.4, 0, 8, 0), "muzzle_big": (0.2, 0, 8, 0), "breech": (-3, 0, 8, 0), "jet_main_0": (-18.9, 2.85, 5, math.pi), "jet_main_1": (-18.9, -2.85, 5, math.pi),
    "jet_left": (-3.6, 15.8, 4.6, math.pi / 2), "jet_right": (-3.6, -15.8, 4.6, -math.pi / 2), "jet_nose_l": (11.0, 11.6, 4.6, 1.15), "jet_nose_r": (11.0, -11.6, 4.6, -1.15),
    **{f"tear_{i}": (x, y, r, 0) for i, (x, y, r) in enumerate(TEARS)}}
