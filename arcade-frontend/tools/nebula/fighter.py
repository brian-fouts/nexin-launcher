"""The Fighter: a cross. A slim body with one gun for a nose, and two thin straight wings of bare steel (or, for Orange, the
only thing that is painted). Its outline is in outlines.py, the places of its engines, studs and bot in
src/art/nebulaFittings.json; see fleet.py."""
import math
from kit import *
from outlines import closed
from dreadnought import poly, ribs as _ribs

line = lambda v: smooth(-0.13, 0.13, v)
# where each team's paint ends, as signed distances (inside > 0): nose and cockpit between the wings, the wings, the body, the rear
EDGE = [lambda x, a: np.minimum(x + 0.6, 6.7 - a),
        lambda x, a: np.minimum(a - 7.2, x + 6.9),
        lambda x, a: 6.7 - a,
        lambda x, a: -2.9 - x]
TEARS = [(-1.2, 13.6, 4.4), (-10.4, -3.4, 3.9), (-0.6, -10.6, 3.1)]
TEAR_Z = 5.4

def masks(x, y, part):
    a = np.abs(y); return tuple(np.broadcast_to(line(e(x, a)), x.shape) for e in EDGE)

def shade(x, y, part):
    a = np.abs(y); return 0.95 * (1 - 0.72 * smooth(0.75, 0.4, np.minimum.reduce([np.abs(e(x, a)) for e in EDGE])))

def scorch(x, y, n, part):
    a = np.abs(y)
    if part.startswith("ribs"): return 0.05 + 0.5 * smooth(0.5, 0.8, n), 0 * x
    b = 0.9 * smooth(-16.8, -21.4, x + (n - 0.5) * 5) * (a < 9)                                     # soot of the engines
    b = np.maximum(b, 0.85 * smooth(17.0, 24.5, x + (n - 0.5) * 6) * (a < 5))                         # and of the gun
    if part != "hull": return np.minimum(b, 0.72) * (part in ("cannon", "rail")), 0 * x
    o = 0 * x
    for hx, hy, r in [(hx, hy, r + 1.7) for hx, hy, r in TEARS] + [(11.6, -2.6, 2.6), (-14.0, 4.0, 2.6), (1.0, 3.6, 2.0)]:
        o = np.maximum(o, smooth(1.35, 0.7, np.hypot(x - hx, y - hy) / r + (n - 0.5) * 1.3))
    crack = np.maximum(smooth(0.6, 0.2, np.abs(x + 6.8 + 0.4 * y + (n - 0.5) * 5)) * (a < 7), smooth(0.5, 0.2, np.abs(x - 0.6 + 0.10 * (y + 12) + (n - 0.5) * 5)) * (y < -7))
    return np.minimum(b, 0.8), np.clip(np.maximum(o * 0.94, crack), 0, 1)

def hull(p):
    O = closed("fighter"); hi = dict(lod="hi")
    p.add(prism(O, 0, 3.0, 0.35), PAINT, 0.3, cuts=[((-0.6, 0), (1, 0)), ((0, 7.0), (0, 1)), ((0, -7.0), (0, 1))], gap=0.4, tint=0.05)
    for s in (1, -1):
        # a wing: a spar in the middle under two rows of plates, a flap behind, a hard leading edge
        poly(p, [(3.6, 6.9), (2.9, 19.7), (0.6, 19.7), (0.6, 6.9)], 2.9, 6.1, PAINT, s, inset=0.4, cuts=[((0, 13.0 * s), (0, 1))], gap=0.4, tint=0.09)
        poly(p, [(0.1, 6.9), (0.1, 19.6), (-2.7, 19.6), (-2.7, 6.9)], 2.9, 6.7, PAINT, s, inset=0.4, cuts=[((0, 10.6 * s), (0, 1)), ((0, 15.2 * s), (0, 1))], gap=0.4, tint=0.11)
        poly(p, [(-3.2, 7.4), (-3.2, 19.4), (-5.5, 19.4), (-5.9, 7.4)], 2.9, 5.9, PAINT, s, inset=0.4, cuts=[((0, 12.2 * s), (0, 1)), ((0, 16.6 * s), (0, 1))], gap=0.45, tint=0.1)
        p.add(rod((-0.9, 7.0 * s, 6.8), (-1.1, 18.6 * s, 6.8), 0.34, 10), DARK, 0, **hi)
        for y in (9.0, 11.6, 14.2, 16.8): p.add(box(-1.0, y * s, 6.6, 1.5, 0.55, 0.55, inset=0.08), STEEL, 0.06, **hi)
        for y in (9.8, 14.4, 18.2): p.add(box(-3.0, y * s, 5.6, 1.5, 0.6, 1.0, inset=0.1), DARK, 0.08, **hi)            # the flap's hinges
        for i in range(5): p.add(box(1.9, (8.3 + i * 0.66) * s, 6.0, 1.5, 0.3, 0.4), DARK, 0.04, **hi)                 # louvres
        p.add(disc(1.8, 16.4 * s, 6.0, 0.8, 0.35, 18), DARK, 0.06, **hi); p.add(disc(1.8, 16.4 * s, 6.3, 0.45, 0.25, 6), STEEL, 0.06, **hi)
        p.add(box(-1.2, 19.5 * s, 2.9, 6.6, 0.9, 3.0, inset=0.15), STEEL, 0.15); p.add(tube((-1.2, 18.9 * s, 5.2), (-1.2, 20.5 * s, 5.2), 0.95, 0.6, 14), DARK, 0)   # end plate with the turning jet
        p.rivets([(2.9, 7.6 * s), (2.7, 12.3 * s), (2.6, 13.7 * s), (2.4, 18.9 * s), (1.0, 12.3 * s), (1.0, 13.7 * s), (-0.3, 10.0 * s), (-0.3, 11.2 * s), (-0.3, 14.6 * s), (-0.3, 15.8 * s), (-0.3, 18.9 * s), (-2.2, 10.0 * s), (-2.2, 11.2 * s), (-2.2, 14.6 * s), (-2.2, 15.8 * s), (-2.2, 18.9 * s)], 6.4, 0.19)
        p.rivets([(-5.2, 8.0 * s), (-5.2, 11.6 * s), (-5.0, 12.8 * s), (-5.0, 16.0 * s), (-5.0, 17.2 * s), (-5.0, 18.9 * s)], 5.85, 0.18)
        # the root: a fairing that carries the wing into the body, an air scoop ahead of it
        poly(p, [(4.4, 4.6), (3.4, 7.6), (-6.4, 7.6), (-6.4, 4.6)], 2.9, 7.2, PAINT, s, inset=0.6, cuts=[((-0.6, 0), (1, 0))], gap=0.4, tint=0.08)
        p.add(box(5.0, 4.6 * s, 2.9, 1.8, 2.2, 2.6, inset=0.2), DARK, 0.15); p.add(box(5.9, 4.6 * s, 3.4, 0.5, 1.5, 1.6), HOLE, 0, **hi)
        p.add(rod((3.2, 6.0 * s, 7.2), (-5.8, 6.0 * s, 7.2), 0.36, 10), DARK, 0, **hi)
        for x in (1.6, -2.4, -5.0): p.add(box(x, 6.0 * s, 7.1, 0.6, 1.3, 0.55), STEEL, 0.06, **hi)
        # the nose: two slim cheeks beside the gun
        poly(p, [(16.2, 1.9), (14.8, 2.5), (10.0, 5.0), (6.2, 5.6), (6.2, 1.9)], 2.9, 6.0, PAINT, s, inset=0.4, cuts=[((11.0, 0), (1, 0))], gap=0.4, tint=0.09)
        p.add(rod((13.6, 2.9 * s, 5.4), (7.0, 4.6 * s, 6.1), 0.26, 8), DARK, 0, **hi); p.rivets([(12.0, 3.4 * s), (10.2, 4.3 * s), (8.4, 4.8 * s), (6.8, 5.0 * s)], 5.95, 0.18)
        p.add(tube((9.6, 4.4 * s, 4.2), (10.6, 5.5 * s, 4.2), 0.85, 0.55, 14), DARK, 0)
    poly(p, [(23.0, 0), (23.0, 1.5), (14.6, 2.2), (14.6, 0)], 2.9, 3.4, HOLE, bevel=0, inset=0, **hi)                      # the trough under the barrel
    # the body behind the cockpit, in three plates, and the tail
    poly(p, [(8.4, 0), (8.4, 2.6), (6.0, 4.7), (-0.2, 5.2), (-13.6, 6.6), (-13.6, 0)], 2.9, 7.6, PAINT, inset=0.8, cuts=[((-0.6, 0), (1, 0)), ((-7.2, 0), (1, 0))], gap=0.4, tint=0.08)
    poly(p, [(0.4, 0), (0.4, 2.8), (-1.2, 3.6), (-6.6, 3.8), (-6.6, 0)], 7.5, 8.8, PAINT, inset=0.5, cuts=[((-2.9, 0), (1, 0))], gap=0.35, tint=0.1)
    poly(p, [(-7.8, 0), (-7.8, 4.6), (-13.0, 4.9), (-13.0, 0)], 7.5, 8.2, PAINT, inset=0.35, tint=0.08)
    p.add(prism([(-13.6, -7.0), (-13.6, 7.0), (-17.8, 6.1), (-17.8, -6.1)][::-1], 2.9, 6.4, 0.5), PAINT, 0.3, tint=0.1)
    for i in range(5): p.add(box(-3.6 - i * 0.56, 0, 8.7, 0.26, 4.4, 0.35), DARK, 0.04, **hi)
    for s in (1, -1):
        p.add(box(-1.6, 1.7 * s, 8.7, 1.6, 1.3, 0.4, inset=0.12), STEEL, 0.08, **hi)
        p.rivets([(-0.2, 2.6 * s), (-2.3, 3.2 * s), (-3.5, 3.3 * s), (-6.1, 3.3 * s)], 8.75, 0.18); p.rivets([(-8.4, 4.0 * s), (-10.4, 4.2 * s), (-12.5, 4.3 * s), (-14.4, 5.8 * s), (-17.0, 5.3 * s)], 8.0, 0.18)
        p.add(rod((-7.4, 5.4 * s, 6.8), (-16.8, 4.9 * s, 6.6), 0.32, 8), STEEL, 0, **hi)
    # the cockpit stands ahead of the wings, right behind the gun
    poly(p, [(8.0, 0), (7.4, 1.9), (5.6, 2.8), (2.2, 2.5), (1.4, 0)], 7.5, 8.4, STEEL, inset=0.3, bevel=0.2, tint=0.05)
    p.add(dome(4.7, 0, 7.9, 1.85, 2.1, 26, 8, (1.5, 1.0)), GLASS, 0); p.add(box(4.0, 0, 9.4, 0.36, 3.6, 0.8), STEEL, 0.06, **hi); p.add(rod((7.0, 0, 9.0), (2.4, 0, 9.3), 0.17, 6), STEEL, 0, **hi)
    # two nozzles side by side under the tail's lip
    poly(p, [(-16.8, 0), (-16.8, 5.4), (-19.6, 5.0), (-19.6, 0)], 6.2, 6.6, HOLE, bevel=0, inset=0, **hi); p.add(box(-18.4, 0, 6.3, 3.4, 0.9, 1.0, inset=0.12), STEEL, 0.12)
    for s in (1, -1):
        p.add(rod((-14.8, 2.75 * s, 5.4), (-17.4, 2.75 * s, 5.4), 1.7, 18, 2.1), DARK, 0); p.add(tube((-17.2, 2.75 * s, 5.4), (-21.2, 2.75 * s, 5.4), 2.1, 1.6, 26, 2.0), STEEL, 0); p.add(rod((-19.6, 2.75 * s, 5.4), (-20.7, 2.75 * s, 5.4), 1.65, 14), HOLE, 0)
        for x in (-17.8, -19.4): p.add(tube((x, 2.75 * s, 5.4), (x - 0.5, 2.75 * s, 5.4), 2.35, 1.6, 26), DARK, 0, **hi)

def bed(p, big):
    """What the gun lies in: a clamp round the barrel; the railgun's is a coil housing as wide as the cockpit, fed from both roots."""
    w = 3.9 if big else 2.9
    poly(p, [(11.6 if big else 11.2, 0), (11.6 if big else 11.2, w - 0.8), (10.8, w), (8.6, w), (8.0, w - 0.7), (8.0, 0)], 5.4, 9.4, PAINT, inset=0.6, bevel=0.25, cuts=[((0, 1.5), (0, 1)), ((0, -1.5), (0, 1))], gap=0.35, tint=0.06)
    p.add(box(9.7, 0, 9.2, 1.7, 1.9, 0.5, inset=0.12), DARK, 0.08)
    for s in (1, -1):
        p.rivets([(10.8, (w - 0.8) * s), (8.7, (w - 0.8) * s), (10.8, 1.9 * s), (8.7, 1.9 * s)], 9.3, 0.18)
        if big:
            p.add(rod((8.8, (w - 0.5) * s, 7.4), (3.0, 4.5 * s, 7.4), 0.72, 14), DARK, 0)
            for u in (0.25, 0.6): p.add(tube((8.8 - 5.8 * u, (w - 0.5 + 1.1 * u) * s, 7.4), (8.3 - 5.8 * u, (w - 0.4 + 1.1 * u) * s, 7.4), 1.0, 0.6, 16), STEEL, 0, lod="hi")
            for i in range(3): p.add(box(10.6 - i * 0.8, 3.0 * s, 9.2, 0.36, 1.1, 0.4), WINDOW, 0.03, lod="hi")

def barrel(p, big):
    """The part that recoils: one round barrel with a sleeve and a brake at its mouth, or two square rails with an open slot."""
    z = 6.6
    if p.only == "lo":
        if not big: return poly(p, [(24.4, 0), (24.4, 1.95), (21.6, 1.95), (21.4, 1.5), (15.6, 1.5), (15.4, 2.0), (6.8, 2.0), (6.8, 0)], 6.0, 9.0, STEEL, bevel=0, inset=0)
        for s in (1, -1): poly(p, [(25.3, 0.95), (25.3, 3.0), (24.5, 3.45), (12.0, 3.45), (11.0, 2.9), (11.0, 0.95)], 6.0, 9.0, STEEL, s, bevel=0, inset=0)
        poly(p, [(24.6, 0), (24.6, 1.0), (8.6, 1.0), (8.6, 0)], 6.0, 7.0, STEEL, bevel=0, inset=0); return
    if not big:
        p.add(rod((6.8, 0, z), (23.4, 0, z), 1.45, 36), STEEL, 0); p.add(tube((15.2, 0, z), (9.0, 0, z), 2.0, 1.3, 36), STEEL, 0)
        for x in (14.6, 13.2, 11.8): p.add(tube((x, 0, z), (x - 0.5, 0, z), 2.15, 1.3, 36), DARK, 0)
        p.add(tube((17.4, 0, z), (16.8, 0, z), 1.75, 1.2, 36), DARK, 0); p.add(tube((21.4, 0, z), (20.9, 0, z), 1.75, 1.2, 36), DARK, 0)
        cut = lambda b: clip(b, (23.2, 0, z), (4.2, 0, 2.4), False)
        p.add(cut(tube((21.6, 0, z), (24.4, 0, z), 1.95, 1.3, 40)), STEEL, 0); p.add(cut(rod((21.0, 0, z), (24.2, 0, z), 1.32, 30)), HOLE, 0)
        for s in (1, -1): p.add(box(22.4, 1.55 * s, z + 0.6, 1.1, 0.5, 1.0), HOLE, 0)                                   # vents of the brake
        return
    p.add(box(16.6, 0, 5.6, 16.0, 2.0, 1.1), HOLE, 0); p.add(box(16.4, 0, 6.4, 15.6, 1.15, 0.5), WINDOW, 0)               # the slot, with the heat at its bottom
    for s in (1, -1):
        p.add(prism([(25.3, 0.95 * s), (25.3, 3.0 * s), (24.5, 3.45 * s), (12.0, 3.45 * s), (11.0, 2.9 * s), (11.0, 0.95 * s)][::-s], 5.4, 8.8, 0.25), STEEL, 0.22, tint=0.05)
        for x in (13.4, 16.4, 19.4, 22.4): p.add(box(x, 2.25 * s, 8.5, 1.1, 2.75, 0.75, inset=0.1), DARK, 0.1)              # the clamps that hold the rails apart
        for x in (14.9, 17.9, 20.9): p.add(box(x, 2.3 * s, 8.6, 1.3, 1.0, 0.35, inset=0.1), DARK, 0.06)
        p.add(box(24.5, 2.0 * s, 8.6, 1.0, 1.7, 0.4, inset=0.08), PAINT, 0.08)
        p.add(rod((12.4, 3.35 * s, 7.8), (23.6, 3.35 * s, 7.8), 0.28, 8), DARK, 0)

ribs = lambda p, k: _ribs(p, k, TEARS, "fighter")
GUNS = {"cannon": lambda p: barrel(p, False), "rail": lambda p: barrel(p, True), "cannon_bed": lambda p: bed(p, False), "rail_bed": lambda p: bed(p, True)}
MOUNTS = {"muzzle": (24.0, 0, 6.6, 0), "muzzle_big": (25.2, 0, 6.6, 0), "breech": (8, 0, 7, 0), "jet_main_0": (-21.0, 2.75, 5.4, math.pi), "jet_main_1": (-21.0, -2.75, 5.4, math.pi),
    "jet_left": (-1.2, 20.3, 3.9, math.pi / 2), "jet_right": (-1.2, -20.3, 3.9, -math.pi / 2), "jet_nose_l": (10.4, 5.3, 4.2, 0.95), "jet_nose_r": (10.4, -5.3, 4.2, -0.95),
    **{f"tear_{i}": (x, y, r, 0) for i, (x, y, r) in enumerate(TEARS)}}
