"""The Dreadnought: a hammer. A head with one round bore through its middle, a waist half as wide, and two broad shoulders
round a block of four engines. fleet.py lays it on the big hulls' shared sheet and exports it; its outline is in outlines.py,
the places of its engines, studs and repair bot in src/art/nebulaFittings.json."""
import math
import bpy
from kit import *
from outlines import HULLS, closed

R = 32
line = lambda v: smooth(-0.15, 0.15, v)
# where each team's paint ends, as signed distances (inside > 0); the hull has a dark trench along every one of them
EDGE = [lambda x, a: x - 9.0,
        lambda x, a: np.where(x > 4, a - 11.0, a - 15.4 - 0.10 * (x + 14)),
        lambda x, a: np.where(x < -1, 9.6, 9.0) - a,
        lambda x, a: -3.6 - x]
# the holes shot into it: x, y, radius. The hull's shader leaves the plates out there (nebulaHulls.ts reads the same numbers from the model)
TEARS = [(-14.0, 14.6, 7.4), (21.4, -13.6, 5.6), (-22.5, -17.0, 5.4)]
TEAR_Z = 6.0  # everything above this is missing in a hole; the ribs lie below it

def masks(x, y, part):
    a = np.abs(y); return tuple(line(e(x, a)) for e in EDGE)

def shade(x, y, part):
    """Bare steel is dark (brief, C); along the paint's edges runs a trench 1.5 px wide."""
    a = np.abs(y); d = np.minimum.reduce([np.abs(EDGE[0](x, a)) + 40 * (x < 0), np.abs(EDGE[1](x, a)) + 40 * ((x > 1) & (x < 9)), np.abs(EDGE[2](x, a)) + 40 * (x > 34), np.abs(EDGE[3](x, a))])
    return 0.95 * (1 - 0.72 * smooth(0.85, 0.5, d))

def scorch(x, y, n, part):
    a = np.abs(y)
    if part.startswith("ribs"): return 0.05 + 0.5 * smooth(0.5, 0.8, n), 0 * x
    b = 0.9 * smooth(-30.5, -37, x + (n - 0.5) * 7) * (a < 21)                                      # soot of the engines
    b = np.maximum(b, 0.88 * smooth(29, 39, x + (n - 0.5) * 8) * (a < 9)); b = np.maximum(b, 0.45 * smooth(9.5, 5.5, a + (n - 0.5) * 5) * smooth(24, 32, x))  # and of the gun
    if part != "hull": return np.minimum(b, 0.8) * (part in ("siege", "shock")), 0 * x
    o = 0 * x
    for hx, hy, r in [(hx, hy, r + 2.6) for hx, hy, r in TEARS] + [(17.5, 14.5, 5.4), (-7.0, -14.0, 5.2), (3.6, 7.6, 3.6)]:
        o = np.maximum(o, smooth(1.35, 0.7, np.hypot(x - hx, y - hy) / r + (n - 0.5) * 1.3))
    crack = np.maximum(smooth(0.8, 0.25, np.abs(x + 3.2 + 0.25 * y + (n - 0.5) * 6)) * (a < 17), smooth(0.7, 0.2, np.abs(y - 13 + 0.5 * (x - 20) + (n - 0.5) * 6)) * (x > 11))
    return np.minimum(b, 0.8), np.clip(np.maximum(o * 0.94, crack), 0, 1)

def poly(p, half, z0, z1, mat, s=None, **k):
    """A plate: symmetric about the axis from its left half, or (s = +1 / -1) one of a pair from its own closed outline."""
    P = mirror(half) if s is None else [(x, y * s) for x, y in half]
    if sum(P[i - 1][0] * P[i][1] - P[i][0] * P[i - 1][1] for i in range(len(P))) < 0: P = P[::-1]
    inset, bevel = k.pop("inset", 0.6), k.pop("bevel", 0.35); p.add(prism(P, z0, z1, inset), mat, bevel, **k)

def hull(p):
    O = closed("dreadnought"); hi = dict(lod="hi")
    # the belly: the whole outline, the widest step. The snout is only the lower lip of the gun's trough
    p.add(prism(O, 0, 3.6, 0.5), PAINT, 0.35, cuts=[((9, 0), (1, 0)), ((-3.6, 0), (1, 0))], gap=0.5, tint=0.05)
    # the head: two cheeks either side of the trough the barrel lies in, each in two steps
    for s in (1, -1):
        poly(p, [(29.4, 6.3), (28.9, 12.7), (25.8, 19.6), (15.4, 21.6), (11.8, 12.6), (11.0, 6.3)], 3.4, 8.2, PAINT, s, cuts=[((0, 11.0 * s), (0, 1)), ((23.6, 0), (1, 0)), ((17.4, 0), (1, 0))], gap=0.6, tint=0.09)
        poly(p, [(27.6, 12.2), (24.8, 18.4), (19.0, 19.6), (19.0, 12.2)], 8.1, 9.8, PAINT, s, inset=0.7, tint=0.08)       # brow plate
        poly(p, [(17.0, 12.4), (17.0, 20.0), (15.9, 20.2), (13.4, 13.6), (13.4, 12.4)], 8.1, 9.4, PAINT, s, tint=0.08)
        poly(p, [(27.8, 6.9), (27.8, 10.2), (12.4, 10.2), (12.4, 6.9)], 8.1, 9.2, STEEL, s, inset=0.4, cuts=[((22.6, 0), (1, 0)), ((17.4, 0), (1, 0))], gap=0.4, tint=0.12)
        for i in range(6): p.add(box(26.4 - i * 0.95, 15.4 * s, 9.7, 0.45, 4.2, 0.5), DARK, 0.06, **hi)                  # louvres
        for i in range(3): p.add(box(14.6, (14.2 + i * 1.9) * s, 9.3, 1.7, 0.8, 0.45), STEEL, 0.08, **hi)
        p.add(disc(20.6, 16.4 * s, 9.7, 1.35, 0.5, 20), DARK, 0.1, **hi); p.add(disc(20.6, 16.4 * s, 10.1, 0.85, 0.4, 20), STEEL, 0.1, **hi)
        p.add(rod((28.4, 12.8 * s, 6), (30.1, 13.6 * s, 6), 1.15, 14), DARK, 0); p.add(tube((26.4, 19.0 * s, 5.6), (27.6, 21.2 * s, 5.6), 1.35, 0.9, 16), DARK, 0)  # turning jets in the cheeks
        for x0 in (25.2, 20.0, 14.9): p.add(box(x0, 8.5 * s, 9.1, 2.6, 1.5, 0.45, inset=0.15), DARK, 0.1, **hi)
        p.add(rod((28.0, 11.1 * s, 8.6), (12.2, 11.1 * s, 8.6), 0.3, 8), DARK, 0, **hi)
        p.rivets([(28.0, 13.6 * s), (26.6, 18.0 * s), (23.0, 19.6 * s), (18.2, 20.6 * s), (16.3, 20.9 * s), (13.0, 15.0 * s), (12.4, 12.8 * s)], 8.2, 0.34); p.rivets([(27.0 - i * 2.4, q * s) for i in range(7) for q in (7.3, 9.8)], 9.15, 0.22)
        p.rivets([(26.9, 13.0 * s), (24.6, 17.6 * s), (19.6, 18.8 * s), (19.6, 12.8 * s), (23.4, 12.8 * s)], 9.75, 0.28)
    poly(p, [(39.6, 0), (39.6, 4.6), (11, 4.6), (11, 0)], 3.5, 3.9, HOLE, bevel=0, inset=0, **hi)                       # the trough
    # the waist: a girder under plates, the rails the breech slides on, cables and pipes
    poly(p, [(11.6, 0), (11.6, 11.0), (0.6, 11.0), (-1.6, 13.4), (-1.6, 0)], 3.4, 7.0, PAINT, cuts=[((9, 0), (1, 0)), ((4.6, 0), (1, 0)), ((0.4, 0), (1, 0))], gap=0.5, tint=0.08)
    for s in (1, -1):
        p.add(box(3.6, 5.6 * s, 6.9, 15.0, 1.1, 1.3, inset=0.15), STEEL, 0.12); p.add(rod((12, 8.1 * s, 7.4), (-3, 8.1 * s, 7.4), 0.62, 10), DARK, 0, **hi); p.add(rod((12, 9.9 * s, 7.2), (-2.4, 9.9 * s, 7.2), 0.42, 10), STEEL, 0, **hi)
        for x in (9.8, 6.6, 3.0, -0.6): p.add(box(x, 9.0 * s, 7.0, 0.8, 3.6, 1.2, inset=0.1), DARK, 0.1, **hi)
        for i in range(7): p.add(box(10.0 - i * 1.7, 5.6 * s, 8.1, 0.4, 0.9, 0.35), DARK, 0.04, **hi)                      # teeth of the rail
        p.rivets([(10.6 - i * 2.0, 10.6 * s) for i in range(6)], 6.9, 0.24)
    for i in range(6): p.add(box(8.0 - i * 1.7, 0, 6.9, 0.7, 8.6, 0.8), DARK, 0.08, **hi)                                # the ammunition hoist's slats
    # the shoulders: a deep slab, armour over it in real plates, a raised outer block with its own cap
    sh = [(-4.6, 0), (-4.6, 17.0), (-8.0, 27.8), (-20.6, 27.8), (-25.2, 22.2), (-31.0, 19.2), (-31.0, 0)]
    poly(p, sh, 3.4, 8.4, PAINT, inset=0.8, cuts=[((-12.4, 0), (1, 0)), ((-20.8, 0), (1, 0))], gap=0.5, tint=0.07)
    for s in (1, -1):
        poly(p, [(-6.4, 10.4), (-6.4, 14.6), (-11.8, 14.6), (-11.8, 10.4)], 8.3, 10.0, PAINT, s, tint=0.1); poly(p, [(-12.9, 10.4), (-12.9, 14.0), (-20.4, 13.2), (-20.4, 10.4)], 8.3, 10.0, PAINT, s, tint=0.1)
        poly(p, [(-7.4, 17.2), (-9.4, 26.6), (-19.8, 26.6), (-23.4, 22.0), (-23.4, 16.0), (-13.0, 17.0)], 8.3, 10.4, PAINT, s, inset=0.8, cuts=[((-13.4, 0), (1, 0)), ((-19.0, 0), (1, 0))], gap=0.5, tint=0.1)
        poly(p, [(-10.8, 21.0), (-11.6, 25.0), (-18.6, 25.0), (-18.6, 21.0)], 10.3, 11.6, STEEL, s, inset=0.5, tint=0.1)    # the cap
        for i in range(7): p.add(box(-12.2 - i * 0.92, 23.0 * s, 11.5, 0.42, 2.8, 0.45), DARK, 0.06, **hi)
        poly(p, [(-24.4, 11.0), (-24.4, 19.4), (-30.0, 17.4), (-30.0, 11.0)], 8.3, 9.6, PAINT, s, tint=0.08)
        for i in range(5): p.add(box(-25.4 - i * 0.95, 14.4 * s, 9.5, 0.42, 4.4, 0.45), DARK, 0.06, **hi)
        p.add(disc(-9.2, 12.5 * s, 9.9, 1.4, 0.5, 20), DARK, 0.1, **hi); p.add(disc(-9.2, 12.5 * s, 10.3, 0.8, 0.45, 6), STEEL, 0.1, **hi)
        p.add(box(-16.6, 11.9 * s, 9.9, 4.2, 1.6, 0.5, inset=0.15), DARK, 0.12, **hi)
        for i in range(4): p.add(box(-15.0 - i * 1.05, 11.9 * s, 10.3, 0.35, 1.3, 0.35), STEEL, 0.04, **hi)
        p.add(rod((-5.6, 15.9 * s, 8.8), (-24.0, 14.9 * s, 8.8), 0.42, 10), DARK, 0, **hi); p.add(rod((-6.8, 19.6 * s, 9.6), (-8.4, 26.0 * s, 9.2), 0.5, 10), STEEL, 0, **hi)
        for x in (-10.4, -17.6): p.add(tube((x, 26.6 * s, 6.0), (x, 28.8 * s, 6.0), 1.7, 1.1, 18), DARK, 0)                  # side jets
        p.rivets([(-6.0, 17.4 * s), (-7.6, 22.4 * s), (-21.6, 25.6 * s), (-24.6, 21.2 * s), (-30.4, 18.4 * s), (-12.4, 27.0 * s), (-16.0, 27.0 * s), (-20.0, 27.0 * s)], 8.35, 0.34)
        p.rivets([(-8.8, 19.0 * s), (-10.0, 25.6 * s), (-12.6, 25.9 * s), (-14.2, 25.9 * s), (-18.4, 25.9 * s), (-22.4, 21.8 * s), (-22.6, 17.0 * s), (-19.8, 17.4 * s), (-18.2, 17.6 * s), (-14.2, 17.9 * s), (-12.6, 17.9 * s)], 10.3, 0.3)
        p.rivets([(-7.0, 11.0 * s), (-7.0, 14.0 * s), (-11.2, 14.0 * s), (-13.6, 13.4 * s), (-19.8, 12.8 * s), (-24.9, 11.6 * s), (-24.9, 18.6 * s), (-29.4, 11.6 * s), (-29.4, 16.8 * s)], 9.95, 0.26)
    # the back between them: the repair bot's floor, hatches, then the engine bay with its four plain nozzles
    poly(p, [(-5.4, 0), (-5.4, 8.9), (-20.4, 8.9), (-20.4, 0)], 8.3, 9.4, PAINT, inset=0.5, cuts=[((-10.8, 0), (1, 0)), ((-15.8, 0), (1, 0))], gap=0.4, tint=0.1)
    for s in (1, -1):
        p.add(box(-8.0, 5.4 * s, 9.3, 3.4, 4.0, 0.5, inset=0.2), STEEL, 0.12, **hi); p.add(box(-13.3, 6.6 * s, 9.3, 3.2, 2.2, 0.5, inset=0.2), DARK, 0.12, **hi); p.add(box(-18.1, 6.2 * s, 9.3, 2.8, 3.6, 0.5, inset=0.2), STEEL, 0.12, **hi)
        for i in range(3): p.add(box(-12.3 - i * 1.0, 6.6 * s, 9.75, 0.35, 1.7, 0.3), STEEL, 0.04, **hi)
        p.rivets([(-6.0, 8.2 * s), (-10.2, 8.2 * s), (-11.4, 8.2 * s), (-15.2, 8.2 * s), (-16.4, 8.2 * s), (-19.8, 8.2 * s)], 9.35, 0.24)
    poly(p, [(-21.4, 0), (-21.4, 9.8), (-33.8, 9.8), (-33.8, 0)], 8.3, 8.7, HOLE, bevel=0, inset=0)
    for x in (-22.2, -26.0): p.add(box(x, 0, 8.6, 1.1, 19.4, 1.4, inset=0.15), STEEL, 0.15)
    for y in (-9.9, 0, 9.9): p.add(box(-27.4, y, 8.6, 12.4, 1.0, 1.6, inset=0.15), PAINT if y else STEEL, 0.15)
    for y, x1, r in ((4.9, -36.9, 3.9), (-4.9, -36.9, 3.9), (14.6, -34.0, 3.5), (-14.6, -34.0, 3.5)):
        x0 = -27.2 if abs(y) < 9 else -30.4
        p.add(rod((x0 + 3.4, y, 7.0), (x0, y, 7.0), r * 0.86, 20, r), DARK, 0); p.add(tube((x0, y, 7.0), (x1, y, 7.0), r, r * 0.8, 26, r * 1.08), STEEL, 0); p.add(rod((x1 + 1.6, y, 7.0), (x1 + 0.4, y, 7.0), r * 0.84, 16), HOLE, 0)
        n = 3 if abs(y) < 9 else 1
        for i in range(n + 1): u = x0 - 0.4 - i * (x0 - x1 - 1.6) / max(1, n); p.add(tube((u, y, 7.0), (u - 0.6, y, 7.0), r + 0.45, r * 0.8, 26), DARK if i % 2 else STEEL, 0)
        for k in (-1, 1): p.add(rod((x0 + 3.2, y + 2.4 * k, 9.2), (x0 - 1.0, y + 2.9 * k, 9.0), 0.36, 8), DARK, 0, **hi)

def bed(p, big):
    """What the gun lies in, bolted to the head: the mantlet across the barrel with the bridge's glass on it. The heavy one is
    broader and carries the cylinders of three recoil braces."""
    w = 9.4 if big else 7.4
    poly(p, [(23.4, 0), (23.4, w - 1.6), (21.6, w), (13.8, w), (12.4, w - 1.8), (12.4, 0)], 9.0, 14.6, PAINT, inset=1.0, bevel=0.4, cuts=[((0, 3.6), (0, 1)), ((0, -3.6), (0, 1))], gap=0.4, tint=0.06)
    poly(p, [(20.9, 0), (20.2, 2.5), (18.2, 3.1), (14.4, 2.7), (14.4, 0)], 14.5, 15.8, STEEL, inset=0.35, bevel=0.25, tint=0.05)
    p.add(dome(18.0, 0, 15.0, 2.3, 2.5, 24, 8, (1.05, 1.02)), GLASS, 0)
    for y in (-1.0, 1.0): p.add(rod((20.4, y * 0.8, 16.4), (15.8, y, 17.0), 0.2, 6), STEEL, 0, lod="hi")
    p.add(box(17.6, 0, 16.3, 0.4, 4.6, 1.3), STEEL, 0.08, lod="hi"); p.add(box(14.9, 0, 15.7, 0.8, 3.0, 0.5), DARK, 0.08, lod="hi")
    for s in (1, -1):
        p.rivets([(22.4, (w - 2.4) * s), (21.0, (w - 1.3) * s), (18.4, (w - 1.3) * s), (15.8, (w - 1.3) * s), (13.6, (w - 1.9) * s)], 14.55, 0.28)
        p.add(box(16.6, (w - 3.0) * s, 14.5, 3.4, 1.0, 0.5, inset=0.1), DARK, 0.1, lod="hi")
        if big: p.add(tube((25.0, 7.9 * s, 11.4), (16.4, 7.9 * s, 11.4), 1.55, 1.0, 18), STEEL, 0); p.add(tube((25.2, 7.9 * s, 11.4), (24.2, 7.9 * s, 11.4), 1.9, 1.2, 18), DARK, 0); p.add(tube((18.0, 7.9 * s, 11.4), (17.2, 7.9 * s, 11.4), 1.85, 1.2, 18), DARK, 0)
    if big: p.add(tube((25.6, 0, 15.4), (21.4, 0, 15.4), 1.5, 1.0, 18), STEEL, 0); p.add(tube((25.8, 0, 15.4), (24.8, 0, 15.4), 1.85, 1.2, 18), DARK, 0)

def slant(p, x, r, ri, z, back):
    """The mouth: the bar ends on a slope, so from above you look into the bore."""
    a = tube((x - back - 0.1, 0, z), (x, 0, z), r, ri, 40); c = clip(a, (x - back / 2 + 0.2, 0, z), (back, 0, 2 * r), False); return c

def barrel(p, big):
    """The part that recoils. Its mouth is at 40 (42.2 for the heavy one)."""
    z, r, end = 8.0, (6.3 if big else 5.0), (42.2 if big else 40.0)
    if p.only == "lo":
        L = [(end, 0), (end, 4.4), (end - 0.5, r + 0.5 if big else r + 0.2)] + ([(39.4, 7.2), (39.2, 7.7), (35.6, 7.7), (35.4, 6.3)] if big else [(34.4, 5.2), (34.2, 5.0)]) + [(10.4, r), (10.4, 4.6), (7.0, 4.6), (7.0, 0)]
        poly(p, L, 7.5, 13.0, STEEL, bevel=0, inset=0.0)
        if big:
            for s in (1, -1): p.add(rod((37.4, 7.9 * s, 11.4), (22.0, 7.9 * s, 11.4), 0.85, 10), STEEL, 0)
            p.add(rod((37.0, 0, 14.4), (23.0, 0, 15.4), 0.85, 10), STEEL, 0)
        return
    p.add(rod((10.4, 0, z), (end - 6.0, 0, z), r, 48), STEEL, 0)
    for x, w in ((29.8, 1.0), (26.6, 0.7), (33.0, 0.7)) + (((35.4, 0.7),) if big else ()): p.add(tube((x, 0, z), (x - w, 0, z), r + 0.22, r - 0.3, 48), DARK, 0)
    for x in (24.6, 28.2, 31.4): 
        for a in (-0.9, -0.3, 0.3, 0.9): p.add(box(x, (r + 0.05) * math.sin(a), z + r * math.cos(a) - 0.2, 1.6, 0.42, 0.4), DARK, 0.04)     # sunk grooves along it
    # the mouth, sloped so you look into it
    back = 5.0 if not big else 5.4; R1 = r + (0.5 if big else 0.2)
    p.add(rod((end - back - 1.2, 0, z), (end - 0.4, 0, z), R1 - 1.5, 40), HOLE, 0)
    m = clip(tube((end - 7.6, 0, z), (end, 0, z), R1, R1 - 1.5, 56), (end - back / 2, 0, z), (2 * R1, 0, back), False); p.add(m, STEEL, 0)
    h = clip(rod((end - 7.4, 0, z), (end - 0.2, 0, z), R1 - 1.45, 48), (end - back / 2 - 0.5, 0, z - 0.3), (2 * R1, 0, back), False); p.add(h, HOLE, 0)
    if big:  # the heavy ring and the three rods that take the kick
        p.add(tube((39.0, 0, z), (36.0, 0, z), 7.7, 5.4, 56), PAINT, 0); p.add(tube((35.8, 0, z), (34.6, 0, z), 7.0, 5.4, 56), STEEL, 0); p.add(tube((39.5, 0, z), (39.0, 0, z), 7.3, 5.4, 56), DARK, 0)
        for k in range(9): a = -1.3 + k * 0.325; p.add(box(37.5, 7.55 * math.sin(a), z + 7.5 * math.cos(a), 1.5, 0.8, 0.4), DARK, 0.06)
        for s in (1, -1): p.add(rod((37.0, 7.9 * s, 11.4), (22.0, 7.9 * s, 11.4), 0.85, 16), STEEL, 0); p.add(box(35.6, 7.6 * s, 10.4, 1.9, 2.2, 2.0, inset=0.2), DARK, 0.2)
        p.add(rod((37.0, 0, 14.6), (23.0, 0, 15.4), 0.85, 16), STEEL, 0); p.add(box(35.4, 0, 14.6, 1.9, 2.2, 1.6, inset=0.2), DARK, 0.2)
    # the breech behind the mantlet: a block with its wedge and two grips, riding the rails
    p.add(rod((12.6, 0, z), (10.2, 0, z), r + 0.1, 40), DARK, 0); poly(p, [(11.0, 0), (11.0, 4.5), (7.2, 4.5), (7.2, 0)], 7.4, 12.6, STEEL, inset=0.5, bevel=0.3)
    p.add(box(9.1, 0, 12.5, 1.5, 6.4, 0.8, inset=0.12), DARK, 0.12)
    for s in (1, -1): p.add(box(8.0, 3.2 * s, 12.5, 1.0, 1.0, 1.0), STEEL, 0.1); p.add(box(9.4, 5.2 * s, 7.8, 2.6, 1.4, 1.0), DARK, 0.12)

def ribs(p, k, tears=None, name="dreadnought"):
    """What shows through hole number k: a dark floor, the hull's frames bent and broken, a pipe, torn cables."""
    x, y, r = (tears or TEARS)[k]; w = r + 3.2
    if p.only == "lo":  # one flat plate, kept inside the hull's own outline: what is on it is in the picture
        O = offset(closed(name), -1.2); inside = lambda u, v: sum(((a[1] > v) != (b[1] > v)) and u < (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]) + a[0] for a, b in zip(O, O[1:] + O[:1])) % 2 == 1 and not any(min(q[0] for q in H) - 0.4 < u < max(q[0] for q in H) + 0.4 and abs(v) < max(q[1] for q in H) + 0.4 for H in HULLS[name]["holes"])
        P = []
        for i in range(14):
            a = i / 14 * 2 * math.pi; d = w
            while d > 0.5 and not inside(x + d * math.cos(a), y + d * math.sin(a)): d -= 0.2
            P.append((x + d * math.cos(a), y + d * math.sin(a)))
        return p.add(prism(P, 3.7, 5.2), STEEL, 0)
    rng = random.Random(k + 3)
    p.add(box(x, y, 3.7, 2 * w, 2 * w, 0.4), HOLE, 0)
    n = int(2 * w / 2.7)
    for i in range(n):
        u = x - w + 1.2 + i * 2.7; cut = y + (rng.random() - 0.5) * r * 1.1; gap = 0.7 + 1.5 * rng.random()
        for lo, hi, bend in ((y - w, cut - gap, 0.7), (cut + gap, y + w, -0.8)):
            p.add(rod((u, lo, 5.0), (u + 0.2 * bend, hi, 4.7 + 0.3 * bend), 0.52, 8), STEEL, 0)
        p.add(box(u, y - w + 0.8, 4.0, 1.4, 1.6, 1.7), STEEL, 0.15, lod="hi"); p.add(box(u, y + w - 0.8, 4.0, 1.4, 1.6, 1.7), STEEL, 0.15, lod="hi")
    p.add(rod((x - w, y + r * 0.42, 5.2), (x + w, y + r * 0.30, 5.2), 0.75, 12), DARK, 0); p.add(rod((x - w, y - r * 0.5, 5.0), (x - 0.6, y - r * 0.36, 5.4), 0.55, 10), BURNT, 0)
    for i in range(4): a = rng.random() * 6.3; q = r * 0.5 * rng.random(); p.add(rod((x + q, y - q, 5.1), (x + q + 2.4 * math.cos(a), y - q + 2.4 * math.sin(a), 5.6), 0.2, 6), DARK, 0, lod="hi")

MOUNTS = {"muzzle": (39.6, 0, 8.0, 0), "muzzle_big": (41.8, 0, 8.0, 0), "breech": (8.6, 0, 9, 0),
    "jet_main_0": (-36.6, 4.9, 7, math.pi), "jet_main_1": (-36.6, -4.9, 7, math.pi), "jet_main_2": (-33.6, 14.6, 7, math.pi), "jet_main_3": (-33.6, -14.6, 7, math.pi),
    "jet_left": (-14.0, 28.4, 6, math.pi / 2), "jet_right": (-14.0, -28.4, 6, -math.pi / 2), "jet_nose_l": (27.4, 20.8, 5.6, 0.95), "jet_nose_r": (27.4, -20.8, 5.6, -0.95),
    **{f"tear_{i}": (x, y, r, 0) for i, (x, y, r) in enumerate(TEARS)}}
