"""The 11 items, the turrets, the walls and what lies on the ground: our own designs. See city_bake.sh.
blender ... -P city_items.py -- [draft] roof bay ground feet heads barrels off walls"""
import os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from citykit import *

ITEMS = ["laser", "medkit", "dfg", "bomb", "orb", "rocket", "turret-base", "turret-plasma", "turret-sleeper", "wall", "mine"]
ring8 = lambda r, n=8, a0=0.0: [(r * math.cos(a0 + 2 * math.pi * k / n), r * math.sin(a0 + 2 * math.pi * k / n)) for k in range(n)]
cut4 = lambda a, c: [(-a, -a + c), (-a + c, -a), (a - c, -a), (a, -a + c), (a, a - c), (a - c, a), (-a + c, a), (-a, a - c)]

# ------------------------------------------------------------------------------------------------------------- turrets
def three(a, b):
    """A three-cornered plate with its corners cut: its sides lie at `a` from the middle, the cuts at `b`."""
    out = []
    for k in range(6):
        t, d, e = math.pi / 6 + k * math.pi / 3, (a, b)[k % 2], (b, a)[k % 2]
        side = (e - d * 0.5) / math.sin(math.pi / 3); out.append((d * math.cos(t) - side * math.sin(t), d * math.sin(t) + side * math.cos(t)))
    return out

def foot(m, t):
    """2 x 2 tiles of concrete with the turret's ring. The paint is on the foot, so it keeps its team when switched off."""
    if t == 0:  # square
        m.add(prism(cut4(0.94, 0.16), 0, 0.16, inset=0.02), "concrete", 0.02); m.add(prism(cut4(0.80, 0.14), 0.15, 0.24, inset=0.02), "concrete", 0.015)
        for k in range(4):
            a = k * math.pi / 2
            with m.at(turn=a): m.add(prism([(0.40, -0.775), (0.655, -0.775), (0.775, -0.655), (0.775, -0.40), (0.60, -0.40), (0.40, -0.60)], 0.23, 0.275), "paint", 0.01); m.add(rect(-0.34, -0.775, 0.34, -0.60, 0.23, 0.04), "paint", 0.01); m.bolts([(0.64, -0.64), (-0.26, -0.69), (0.26, -0.69)], 0.27, 0.022)
    if t == 1:  # round and heavy
        m.add(disc(0, 0, 0, 0.96, 0.20, 48, r2=0.94), "concrete", 0.02); m.add(disc(0, 0, 0.19, 0.86, 0.10, 48, r2=0.84), "concrete", 0.015)
        for k in range(8): a = k * math.pi / 4; m.add(sector(0.60, 0.83, a + 0.05, a + math.pi / 4 - 0.05, 0.28, 0.33), "paint", 0.01); m.bolts([(0.715 * math.cos(a + d), 0.715 * math.sin(a + d)) for d in (0.16, 0.62)], 0.325, 0.022)
        for k in range(4): a = k * math.pi / 2 + 0.785; m.add(box(0.90 * math.cos(a), 0.90 * math.sin(a), 0.02, 0.16, 0.30, 0.24, rot=a), "gun", 0.015)
    if t == 2:  # low and flat
        # three corners: no other foot has them
        m.add(prism(three(0.60, 0.92), 0, 0.07, inset=0.05), "concrete", 0.012); m.add(prism(three(0.53, 0.83), 0.06, 0.095), "dark", 0.008)
        for k in range(3):
            with m.at(turn=math.pi / 2 + k * 2 * math.pi / 3): m.add(prism([(0.56, -0.20), (0.79, -0.33), (0.79, 0.33), (0.56, 0.20)], 0.09, 0.125), "paint", 0.008); m.bolts([(0.73, -0.20), (0.73, 0.20)], 0.12, 0.020)
    r = (0.47, 0.54, 0.46)[t]; z = (0.23, 0.28, 0.09)[t]
    m.add(tube((0, 0, z), (0, 0, z + 0.05), r + 0.03, r - 0.07, 44), "steel", 0.006); m.add(disc(0, 0, z, r - 0.06, 0.03, 40), "grille")

def sentry(m, t, off=False):
    """The head without its barrel, facing +x."""
    L = "paneoff" if off else "lamp"
    if t == 0:  # an upright box with a slanted front, ammunition on one side
        P = mirror([(0.46, 0.20), (0.34, 0.33), (-0.36, 0.33), (-0.48, 0.24)])
        m.add(prism(P, 0.30, 0.56), "paint", 0.012); m.add(prism(offset(P, -0.015), 0.56, 0.68, top=offset(P, -0.075)), "paint", 0.012)
        m.add(box(-0.08, -0.45, 0.36, 0.40, 0.20, 0.24), "khaki", 0.015); m.add(box(-0.08, -0.45, 0.60, 0.02, 0.21, 0.01), "strap"); m.add(box(0.17, -0.40, 0.42, 0.14, 0.09, 0.10), "gun", 0.01)
        m.add(box(-0.20, 0.0, 0.675, 0.26, 0.34, 0.04), "dark", 0.008); [m.add(box(-0.29 + k * 0.06, 0, 0.71, 0.025, 0.30, 0.02), "slat", 0.003) for k in range(4)]
        m.add(box(0.16, 0.13, 0.675, 0.16, 0.12, 0.07), "gun", 0.01); m.add(box(0.245, 0.13, 0.69, 0.012, 0.09, 0.045), "scope")
        m.add(disc(0.10, -0.14, 0.675, 0.075, 0.04, 18), "dark", 0.006); m.add(disc(0.10, -0.14, 0.712, 0.050, 0.012, 16), L)
        m.add(box(0.42, 0, 0.34, 0.12, 0.26, 0.26), "steel", 0.015); m.bolts([(x, y) for x in (-0.36, 0.0) for y in (-0.22, 0.22)], 0.675, 0.018)
    if t == 1:  # a large round head, three power cells behind, coils round the throat
        P = mirror([(0.60, 0.20), (0.46, 0.42), (0.16, 0.58), (-0.22, 0.60), (-0.50, 0.46), (-0.64, 0.24)])
        m.add(prism(P, 0.36, 0.66), "paint", 0.015); m.add(prism(offset(P, -0.015), 0.66, 0.84, top=offset(P, -0.13)), "paint", 0.015)
        m.add(tube((-0.06, 0, 0.83), (-0.06, 0, 0.90), 0.37, 0.29, 36), "soot", 0.008); m.add(dome(-0.06, 0, 0.84, 0.29, 0.13, 28, 6), "soot" if off else "plasma", smooth=True)
        for k in range(3): m.add(box(-0.06, 0, 0.95, 0.60, 0.035, 0.04, rot=k * math.pi / 3), "soot", 0.006)
        for y in (-0.26, 0, 0.26): m.add(rod((-0.72, y, 0.60), (-0.44, y, 0.66), 0.105, 18), "gun", 0.01); m.add(rod((-0.62, y, 0.62), (-0.54, y, 0.64), 0.115, 18), "soot" if off else "plasma")
        for s in (1, -1): pipe(m, [(-0.46, s * 0.36, 0.74), (0.10, s * 0.42, 0.78), (0.44, s * 0.18, 0.74)], 0.035, "copper", flanges=False)
        m.add(disc(0.24, -0.20, 0.83, 0.075, 0.04, 18), "dark", 0.006); m.add(disc(0.24, -0.20, 0.867, 0.050, 0.012, 16), L); m.add(box(0.26, 0.20, 0.83, 0.15, 0.12, 0.06), "gun", 0.01); m.add(box(0.34, 0.20, 0.84, 0.012, 0.09, 0.04), "scope")
        m.add(tube((0.52, 0, 0.62), (0.68, 0, 0.62), 0.20, 0.13, 24), "steel", 0.01)
    if t == 2:  # a low lid, hardly above the ground
        P = mirror([(0.60, 0.10), (-0.42, 0.56), (-0.56, 0.44), (-0.34, 0.12)])
        m.add(prism(P, 0.13, 0.20, inset=0.01), "slate", 0.010); m.add(rect(0.10, -0.15, 0.60, 0.15, 0.16, 0.10), "dark", 0.01)
        for s in (1, -1): m.add(prism([(0.36, s * 0.16), (-0.36, s * 0.48), (-0.47, s * 0.40), (-0.27, s * 0.16)][::s], 0.20, 0.25), "paint", 0.010)
        m.add(prism(mirror([(0.44, 0.07), (-0.20, 0.13), (-0.30, 0.09)]), 0.20, 0.29, inset=0.02), "slate", 0.012); m.add(disc(-0.14, 0, 0.285, 0.055, 0.03, 16), "dark"); m.add(disc(-0.14, 0, 0.312, 0.038, 0.012, 14), L)
        m.bolts([(x, s * y) for x, y in ((0.18, 0.24), (-0.30, 0.42), (-0.24, 0.21)) for s in (1, -1)], 0.245, 0.016)

def gun(m, t, z=None, start=0.0):
    """The barrel from the turret's middle along +x."""
    z = (0.47, 0.62, 0.235)[t] if z is None else z
    if t == 0:
        m.add(rod((start, 0, z), (0.90, 0, z), 0.060, 20), "gun", smooth=True); m.add(rod((0.45, 0, z), (0.70, 0, z), 0.090, 20), "steel", 0.008)
        for x in (0.54, 0.60, 0.66): m.add(rod((x - 0.012, 0, z), (x + 0.012, 0, z), 0.103, 20), "dark")
        m.add(tube((0.83, 0, z), (0.99, 0, z), 0.090, 0.048, 20), "dark", 0.006)
    if t == 1:
        m.add(rod((start, 0, z), (0.90, 0, z), 0.095, 24), "gun", smooth=True)
        for k in range(3): x = 0.635 + k * 0.070; m.add(tube((x, 0, z), (x + 0.042, 0, z), 0.165, 0.09, 24), "plasma", 0.008)
        m.add(tube((0.86, 0, z), (0.99, 0, z), 0.150, 0.085, 24, r2=0.172), "steel", 0.008); m.both(lambda s: rod((0.60, s * 0.135, z + 0.08), (0.90, s * 0.135, z + 0.08), 0.016, 8), "steel")
    if t == 2:
        for s in (1, -1): m.add(rod((max(start, 0.1), s * 0.095, z), (0.93, s * 0.095, z), 0.045, 16), "gun", smooth=True); m.add(tube((0.88, s * 0.095, z), (0.99, s * 0.095, z), 0.062, 0.032, 16), "dark", 0.005)
        m.add(box(0.60, 0, z - 0.03, 0.06, 0.26, 0.07), "steel", 0.008)

# --------------------------------------------------------------------------------------------------------------- items
def laser(m):
    """A gun-laser: long body with cooling ribs, a glass tube along its back, a lens in front."""
    m.add(rect(-0.98, -0.31, 0.16, 0.31, 0.10, 0.34), "tin", 0.03); m.add(rect(-0.86, -0.13, 0.04, 0.13, 0.43, 0.03), "dark", 0.008); m.add(rod((-0.80, 0, 0.47), (-0.02, 0, 0.47), 0.085, 16), "lens", smooth=True)
    for x in (-0.82, -0.41, 0.0): m.add(rod((x - 0.03, 0, 0.47), (x + 0.03, 0, 0.47), 0.110, 16), "steel", 0.005)
    m.add(rod((0.14, 0, 0.29), (0.92, 0, 0.29), 0.105, 24), "gun", smooth=True)
    for k in range(7): x = 0.21 + k * 0.080; m.add(rod((x, 0, 0.29), (x + 0.032, 0, 0.29), 0.215, 24), "tin", 0.006)
    m.add(tube((0.84, 0, 0.29), (1.03, 0, 0.29), 0.175, 0.12, 24, r2=0.20), "dark", 0.008); m.add(rod((0.94, 0, 0.29), (1.00, 0, 0.29), 0.125, 20), "lens")
    m.both(lambda s: box(-0.52, s * 0.35, 0.16, 0.34, 0.10, 0.18), "gun", 0.015); m.add(rect(-1.06, -0.19, -0.97, 0.19, 0.14, 0.24), "dark", 0.01)
    m.bolts([(x, y) for x in (-0.92, 0.10) for y in (-0.21, 0.21)], 0.44, 0.020)

def medkit(m):
    """A white field case with a large green H (the hospital's letter; never a red cross, a protected sign)."""
    m.add(rect(-0.92, -0.66, 0.92, 0.66, 0, 0.42), "bright", 0.09, 3); m.add(rect(-0.94, -0.68, 0.94, 0.68, 0.19, 0.035), "forest", 0.01)
    H = [(-0.50, -0.50), (-0.20, -0.50), (-0.20, -0.14), (0.20, -0.14), (0.20, -0.50), (0.50, -0.50), (0.50, 0.50), (0.20, 0.50), (0.20, 0.14), (-0.20, 0.14), (-0.20, 0.50), (-0.50, 0.50)]
    m.add(prism(H, 0.415, 0.445), "forest", 0.004)
    for s in (-1, 1): m.add(rect(s * 0.52 - 0.08, -0.74, s * 0.52 + 0.08, -0.60, 0.12, 0.20), "steel", 0.012)
    for a, b in (((-0.28, 0.64), (-0.28, 0.88)), ((-0.28, 0.88), (0.28, 0.88)), ((0.28, 0.88), (0.28, 0.64))): m.add(rod((*a, 0.26), (*b, 0.26), 0.055, 12), "dark")

def dfg(m, off=False):
    """The disabling field generator: three arms with a bulb of cold blue at each end, round one copper coil."""
    glow = "paneoff" if off else "arc"
    for k in range(3):
        with m.at(turn=math.pi / 2 + k * 2 * math.pi / 3):
            m.add(rect(0.10, -0.17, 0.72, 0.17, 0, 0.16), "soot", 0.025); m.add(rod((0.30, 0, 0.20), (0.62, 0, 0.20), 0.065, 14), "copper")
            m.add(disc(0.74, 0, 0, 0.27, 0.17, 30, r2=0.25), "soot", 0.02); m.add(tube((0.74, 0, 0.16), (0.74, 0, 0.23), 0.235, 0.18, 28), "bright", 0.008); m.add(dome(0.74, 0, 0.17, 0.185, 0.19, 22, 7), glow, smooth=True)
    m.add(disc(0, 0, 0, 0.44, 0.22, 40, r2=0.42), "soot", 0.02)
    for k in range(3): m.add(tube((0, 0, 0.22 + k * 0.055), (0, 0, 0.262 + k * 0.055), 0.40 - k * 0.045, 0.20, 40), "copper", 0.012)
    m.add(disc(0, 0, 0.22, 0.20, 0.10, 28), "dark", 0.01); m.add(dome(0, 0, 0.31, 0.135, 0.13, 20, 6), glow, smooth=True)

def bomb(m, on=False, left=5):
    """Time bomb: a bundle of red sticks under two black bands, with a clock and a lamp on top."""
    for k in range(5): x = -0.58 + k * 0.29; m.add(rod((x, -0.80, 0.17), (x, 0.66, 0.17), 0.150, 20), "scarlet", 0.02, smooth=True); m.add(rod((x, 0.66, 0.17), (x, 0.70, 0.17), 0.10, 14), "bright")
    for k in range(4): x = -0.435 + k * 0.29; m.add(rod((x, -0.72, 0.40), (x, 0.58, 0.40), 0.145, 20), "scarlet", 0.02, smooth=True); m.add(rod((x, 0.58, 0.40), (x, 0.62, 0.40), 0.10, 14), "bright")
    for y in (-0.50, 0.38): m.add(rect(-0.76, y - 0.07, 0.76, y + 0.07, 0.10, 0.455), "soot", 0.03, 3)
    m.add(rect(-0.40, -0.34, 0.40, 0.24, 0.50, 0.12), "ochre", 0.03); m.add(disc(0, 0.02, 0.62, 0.20, 0.03, 26), "soot", 0.006); m.add(disc(0, 0.02, 0.646, 0.155, 0.02, 24), "alarm" if on else "paneoff")
    for k in range(5): m.add(rect(-0.34 + k * 0.14, -0.30, -0.34 + k * 0.14 + 0.10, -0.20, 0.62, 0.008), "lens" if k < left else "scope")
    for s in (-1, 1):
        P = [Vector((0.34 * s, 0.10, 0.58)), Vector((0.58 * s, 0.22, 0.56)), Vector((0.56 * s, 0.62, 0.50)), Vector((0.29 * s, 0.70, 0.30))]
        for a, b in zip(P, P[1:]): m.add(rod(a, b, 0.024, 8), "copper")

def orb(m):
    """A heavy ball of steel plates in a cradle; cold light in its seams."""
    m.add(tube((0, 0, 0), (0, 0, 0.22), 0.74, 0.50, 40), "gun", 0.02)
    R, c = 0.62, Vector((0, 0, 0.60)); m.add(dome(0, 0, 0.60, R * 0.965, R * 0.965, 40, 12), "cold", smooth=True); m.add(rod((0, 0, 0.3), (0, 0, 0.60), R * 0.965, 40), "cold")
    lat = [math.radians(a) for a in (2, 34, 62, 78)]  # plates between seams
    for i, n in ((0, 8), (1, 8), (2, 4)):
        for k in range(n):
            a0, a1 = 2 * math.pi * k / n + i * 0.39 + 0.048 / math.cos(lat[i]), 2 * math.pi * (k + 1) / n + i * 0.39 - 0.048 / math.cos(lat[i]); t0, t1 = lat[i] + 0.048, lat[i + 1] - 0.048
            bm = bmesh.new(); N = 6; g = [[bm.verts.new(c + R * Vector((math.cos(t) * math.cos(a), math.cos(t) * math.sin(a), math.sin(t)))) for a in [a0 + (a1 - a0) * j / N for j in range(N + 1)]] for t in [t0 + (t1 - t0) * j / N for j in range(N + 1)]]
            for u in range(N):
                for v in range(N): bm.faces.new((g[u][v], g[u][v + 1], g[u + 1][v + 1], g[u + 1][v]))
            m.add(bm, "tin", smooth=True)
    m.add(disc(0, 0, 0.60 + R * 0.985, 0.095, 0.02, 24), "gun", 0.004)
    for k in range(4):
        with m.at(turn=k * math.pi / 2 + math.pi / 4): m.add(box(0.74, 0, 0.08, 0.26, 0.20, 0.50), "ochre", 0.02); m.add(box(0.62, 0, 0.54, 0.16, 0.13, 0.09), "gun", 0.015); m.bolts([(0.78, -0.05), (0.78, 0.05)], 0.58, 0.02)

def rocket(m):
    """The bazooka (its name in the code is "rocket"): a fat green tube to fire from, open and flared at the back, the orange
    warhead looking out in front. It is a gun, so it has a grip, a shoulder rest and a sight, and no fins."""
    z = 0.34
    m.add(rod((-0.72, 0, z), (0.50, 0, z), 0.215, 32), "forest", smooth=True); m.add(tube((-1.02, 0, z), (-0.68, 0, z), 0.215, 0.15, 32, r2=0.34), "soot", 0.008)
    m.add(tube((0.40, 0, z), (0.56, 0, z), 0.265, 0.17, 32), "soot", 0.01)
    m.add(rod((0.50, 0, z), (0.72, 0, z), 0.165, 28, r2=0.25), "orange", smooth=True); m.add(rod((0.72, 0, z), (1.08, 0, z), 0.25, 32, r2=0.05), "orange", smooth=True); m.add(rod((0.69, 0, z), (0.75, 0, z), 0.258, 32), "bright", 0.006)
    for x in (-0.55, -0.02): m.add(rod((x - 0.05, 0, z), (x + 0.05, 0, z), 0.235, 32), "ochre", 0.006)
    m.add(rect(0.06, -0.50, 0.20, -0.14, 0.10, 0.22), "soot", 0.03); m.add(rect(-0.16, -0.44, -0.05, -0.14, 0.10, 0.20), "soot", 0.03)  # two grips
    m.add(rect(-0.52, -0.46, -0.24, -0.16, 0.12, 0.16), "strap", 0.05, 3)  # the shoulder rest
    m.add(rect(0.02, 0.16, 0.34, 0.36, 0.34, 0.18), "gun", 0.02); m.add(rect(0.34, 0.19, 0.37, 0.33, 0.38, 0.11), "arc"); m.add(rect(-0.34, -0.03, 0.02, 0.03, z + 0.20, 0.03), "soot", 0.006)

def mine(m, off=False, buried=False):
    """A black disc with eight horns and a red plate in the middle."""
    if buried:
        rng = random.Random(3); m.add(disc(0, 0, -0.02, 0.92, 0.10, 40, r2=0.66), "earth", 0.02)
        for k in range(46): a = rng.uniform(0, 6.3); r = rng.uniform(0.66, 0.98); m.add(dome(r * math.cos(a), r * math.sin(a), 0.0, rng.uniform(0.03, 0.10), rng.uniform(0.03, 0.08), 6, 2, stretch=(1, 0.7), rot=a * 3), "earth")
    m.add(disc(0, 0, 0, 0.64, 0.17, 44, r2=0.58), "soot", 0.03); m.add(tube((0, 0, 0.16), (0, 0, 0.20), 0.50, 0.43, 40), "steel", 0.008)
    for k in range(8):
        a = k * math.pi / 4; c, s = math.cos(a), math.sin(a); m.add(rod((0.50 * c, 0.50 * s, 0.13), (0.98 * c, 0.98 * s, 0.17), 0.110, 14, r2=0.030), "soot", smooth=True); m.add(rod((0.86 * c, 0.86 * s, 0.16), (0.99 * c, 0.99 * s, 0.172), 0.060, 12, r2=0.028), "bright", smooth=True)
    m.add(disc(0, 0, 0.17, 0.37, 0.10, 36, r2=0.33), "strap" if off else "scarlet", 0.015); m.add(disc(0, 0, 0.265, 0.13, 0.03, 24), "soot", 0.008); m.add(disc(0, 0, 0.292, 0.085, 0.015, 18), "paneoff" if off else "lamp")

def turret(t):
    """A turret as its factory shows it: in a colour of its own, its barrel longer than in the field."""
    def make(m):
        m.swap = {"paint": ("sand", "bright", "azure")[t]}
        with m.at(scale=(0.86, 0.90, 0.95)[t]): foot(m, t)
        with m.at(turn=math.radians(45), scale=1.05):
            sentry(m, t)
            with m.at(x=(0.26, 0.10, 0.10)[t]): gun(m, t)
        m.swap = {}
    return make

def wall(m):
    """Three pale concrete blocks, one on top of the other two."""
    for x, y, z, a in ((-0.47, -0.36, 0, 0.0), (0.47, -0.36, 0, 0.0), (0.0, 0.06, 0.46, 0.0), (-0.47, 0.44, 0, 0.0), (0.47, 0.44, 0, 0.0)):
        m.add(rect(x - 0.45, y - 0.37, x + 0.45, y + 0.37, z, 0.45), "pale", 0.035, 2)
        for s in (-1, 1): m.add(rect(x + s * 0.20 - 0.10, y - 0.17, x + s * 0.20 + 0.10, y + 0.17, z + 0.447, 0.008), "dark", 0.002)

# --------------------------------------------------------------------------------------------------------------- walls
def shatter(bm, rng, cuts, gap):
    """Cuts a block into crooked pieces along random upright planes."""
    out = [bm]
    for _ in range(cuts):
        a = rng.uniform(0, math.pi); p = Vector((rng.uniform(-0.38, 0.38), rng.uniform(-0.3, 0.3), 0.25)); n = Vector((math.cos(a), math.sin(a), rng.uniform(-0.25, 0.25))).normalized(); new = []
        for b in out:
            for s in (1, -1):
                q = clip(b, p + n * gap * s, n, s > 0)
                if q and len(q.verts) >= 4: new.append(q)
            b.free()
        out = new
    return out

def block(m, state):
    """One square of wall, 2 x 2 tiles: four concrete blocks under a painted steel brace from corner to corner. Never an
    upright cross: in red that is a protected sign. In a row, round a corner or in a patch the concrete closes up and the braces meet."""
    rng = random.Random(21); h = 0.55; J = 0.010
    for ix in (-1, 1):
        for iy in (-1, 1):
            a = [min(0, ix) + (J if ix > 0 else 0), min(0, iy) + (J if iy > 0 else 0)]; b = [a[0] + 1 - J, a[1] + 1 - J]; cx, cy = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            for q in shatter(rect(a[0] - cx, a[1] - cy, b[0] - cx, b[1] - cy, 0, h), rng, (0, 2, 4)[state], (0, 0.013, 0.022)[state]):
                c = sum((v.co for v in q.verts), Vector()) / len(q.verts); X = Matrix.Translation((cx, cy, 0))
                if state == 2:
                    if rng.random() < 0.22: q.free(); continue
                    X = X @ Matrix.Translation(c + Vector((-0.03 * ix, -0.03 * iy, -rng.uniform(0, 0.18)))) @ Matrix.Rotation(rng.uniform(-0.15, 0.15), 4, "X") @ Matrix.Rotation(rng.uniform(-0.15, 0.15), 4, "Y") @ Matrix.Rotation(rng.uniform(-0.10, 0.10), 4, "Z") @ Matrix.Translation(-c)
                m.add(q, "concrete", 0.010, 1, xf=X)
            if state < 2: x, y = (ix * 0.80, iy * 0.14) if ix == iy else (ix * 0.14, iy * 0.80); m.add(tube((x, y, h - 0.02), (x, y, h + 0.012), 0.070, 0.042, 18), "steel"); m.add(disc(x, y, h, 0.041, 0.004, 14), "grille")
    if state: m.add(rect(-0.97, -0.97, 0.97, 0.97, 0, 0.12 if state == 2 else 0.42), "burnt")  # dark behind the cracks
    W = 0.42; arm = offset([(W, 0), (1.0, 1.0 - W), (1.0, 1.0), (1.0 - W, 1.0), (0, W)], -0.006)  # one arm, from the middle plate into its corner
    for k in range(5):  # the middle plate, then the four arms: upper right, upper left, lower left, lower right
        if state == 2 and k in (0, 2): continue
        T = Matrix.Rotation(max(0, k - 1) * math.pi / 2, 4, "Z")
        if state and k: T = T @ Matrix.Translation((0.66, 0.66, 0)) @ Matrix.Rotation(((0, 0.05, -0.04, 0.03, -0.06), (0, 0.20, 0, -0.16, 0.12))[state - 1][k], 4, "Z") @ Matrix.Rotation((0.0, -0.10)[state - 1], 4, "Y") @ Matrix.Translation((-0.69, -0.69, (0.004, 0.02)[state - 1]))
        m.add(prism(offset([(W, 0), (0, W), (-W, 0), (0, -W)], -0.006) if k == 0 else arm, h - 0.01, h + 0.045), "paint", 0.009, xf=T)
        for x, y in ([(0.27, 0), (-0.27, 0), (0, 0.27), (0, -0.27)] if k == 0 else [(0.46, 0.14), (0.14, 0.46), (0.69, 0.37), (0.37, 0.69), (0.91, 0.62), (0.62, 0.91)]): m.add(dome(x, y, h + 0.043, 0.028, 0.018, 10, 3), "steel", xf=T)
    if state == 2:
        with m.at(-0.12, 0.08, 0.42, 0.7, 1.0, (0.30, 0.22)): m.add(prism([(W, 0), (0, W), (-W, 0), (0, -W)], 0, 0.05), "paint", 0.01)
    for _ in range((0, 8, 22)[state]):
        x, y = rng.uniform(-0.85, 0.85), rng.uniform(-0.85, 0.85); p = Vector((x, y, h * (0.95 if state == 1 else 0.7))); a = rng.uniform(0, 6.3)
        if state == 2:
            for _ in range(3): a += rng.uniform(-0.6, 0.6); q = p + Vector((0.10 * math.cos(a), 0.10 * math.sin(a), rng.uniform(0, 0.05))); m.add(rod(p, q, 0.014, 6), "rust"); p = q
        m.add(dome(x, y, h * (0.97 if state == 1 else 0.8), rng.uniform(0.03, 0.07), 0.05, 6, 2, rot=a), "concrete")

MAKE = {"laser": laser, "medkit": medkit, "dfg": dfg, "bomb": bomb, "orb": orb, "rocket": rocket, "turret-base": turret(0), "turret-plasma": turret(1), "turret-sleeper": turret(2), "wall": wall, "mine": mine}
TURN = {"laser": 45, "rocket": 45, "mine": 45}  # long things lie across the frame, so they are as large as possible

BIG = {"laser": 1.14, "rocket": 1.12, "orb": 1.12}
def item(name, n, scale=1.0, stand=False):
    m = City(n)
    if stand: m.add(prism(cut4(1.10, 0.22), 0, 0.06, inset=0.01), "pale", 0.02)  # a pale plate: what stands on it shows against any roof
    k = scale * (0.96 if name.startswith("turret") else 1.0)
    k *= BIG.get(name, 1.0)
    with m.at(z=0.08 if stand else 0, turn=math.radians(TURN.get(name, 0)), scale=k): MAKE[name](m)
    return m.done()

if __name__ == "__main__":
    want = sys.argv[sys.argv.index("--") + 1:]; spp = 12 if "draft" in want else 64; one = ("base",)
    for w in want:
        if w == "draft": continue
        w, _, only = w.partition(":")  # e.g. roof:wall
        if w == "roof":
            for i, n in enumerate(ITEMS):
                if only and n != only: continue
                setup(spp); item(n, n, 1.0, True); shoot(f"items-roof.{i:02d}", 160, 160, centre=(0.12, -0.12), passes=one); extra(f"items-roof.{i:02d}", 160, 160, centre=(0.12, -0.12), lit=False)
        if w == "bay":
            for i, n in enumerate(ITEMS):
                if only and n != only: continue
                setup(spp * 2); item(n, n, 0.42); shoot(f"items-bay.{i:02d}", 64, 64, centre=(0.05, -0.05), passes=one); extra(f"items-bay.{i:02d}", 64, 64, centre=(0.05, -0.05), lit=False)
        if w == "ground":
            small = 0.44
            def one_of(name, make, **k): setup(spp * 2); m = City("g"); s = m.at(scale=small); s.__enter__(); make(m, **k); s.__exit__(); m.done(); shoot(name, 64, 64, centre=(0.04, -0.04), passes=one); extra(name, 64, 64, centre=(0.04, -0.04), lit=False)
            for i in range(2): one_of(f"mine.{i:02d}", mine, off=i == 1, buried=True); one_of(f"dfg.{i:02d}", dfg, off=i == 1)
            for i in range(10): one_of(f"bomb.{i:02d}", bomb, on=i % 2 == 1, left=5 - i // 2)
        if w == "feet":
            for t in range(3): setup(spp); m = City("f"); foot(m, t); m.done(); shoot(f"turret-base.{t:02d}", 144, 144, centre=(6 / 64, -6 / 64)); extra(f"turret-base.{t:02d}", 144, 144, centre=(6 / 64, -6 / 64), lit=False)
        if w == "heads":
            for t in range(3): setup(spp); m = City("h"); sentry(m, t); headings(f"turret-head.{t}", m.done(), 16, 112, 112)
        if w == "barrels":
            for t in range(3): setup(spp); m = City("b"); gun(m, t); m.done(); shoot(f"turret-barrel.{t:02d}", 80, 24, centre=(40 / 64, 0), top=True, passes=one)
        if w == "off":
            for t in range(3):
                setup(spp); m = City("o"); a = math.radians((-62, -118, -40)[t])
                if t == 2:  # its lid stands open and leaves a black hole; the two barrels have sunk into it
                    m.add(disc(0, 0, 0.115, 0.50, 0.02, 48), "scope"); m.add(tube((0, 0, 0.11), (0, 0, 0.17), 0.54, 0.47, 48), "steel", 0.006)
                    with m.at(turn=a):
                        with m.at(-0.04, 0.02, 0.20, 0.30, 1.0, (0, 0.13)): gun(m, 2, z=0.0, start=0.0)
                        for k in range(3): m.add(rod((-0.10, -0.16 + 0.16 * k, 0.14), (0.10, -0.20 + 0.16 * k, 0.16), 0.018, 8), "copper")
                        with m.at(-0.42, 0, 0.17, 0, 1.0, (0, -0.95)):  # on its hinge at the back
                            with m.at(0.52, 0, -0.13): sentry(m, 2, off=True)
                else:
                    with m.at(turn=a):
                        with m.at(turn=math.radians(38)):
                            z = (0.47, 0.62)[t]
                            with m.at(0.30, 0, z - 0.02, 0.0, 1.0, (0, (0.42, 0.40)[t])):
                                with m.at(-0.30, 0, -z): gun(m, t, start=0.30)
                        with m.at(tilt=(0.05, 0.05)): sentry(m, t, off=True)
                m.done(); shoot(f"turret-off.{t:02d}", 160, 160); extra(f"turret-off.{t:02d}", 160, 160, lit=False)
        if w == "walls":
            for s in range(3): setup(spp); m = City("w"); block(m, s); m.done(); c = (12 / 64, -12 / 64); shoot(f"wall.{s:02d}", 160, 160, centre=c); extra(f"wall.{s:02d}", 160, 160, centre=c, lit=False)
