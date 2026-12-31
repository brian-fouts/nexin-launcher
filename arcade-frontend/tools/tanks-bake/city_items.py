"""The 11 items, the turrets, the walls and what lies on the ground: our own designs. See city_bake.sh.
blender ... -P city_items.py -- [draft] roof bay ground feet heads barrels off walls"""
import os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from citykit import *

ITEMS = ["laser", "medkit", "dfg", "bomb", "orb", "rocket", "turret-base", "turret-plasma", "turret-sleeper", "wall", "mine"]
ring8 = lambda r, n=8, a0=0.0: [(r * math.cos(a0 + 2 * math.pi * k / n), r * math.sin(a0 + 2 * math.pi * k / n)) for k in range(n)]
cut4 = lambda a, c: [(-a, -a + c), (-a + c, -a), (a - c, -a), (a, -a + c), (a, a - c), (a - c, a), (-a + c, a), (-a, a - c)]

# ------------------------------------------------------------------------------------------------------------- turrets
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
        m.add(disc(0, 0, 0, 0.88, 0.07, 48, r2=0.80), "concrete", 0.012); m.add(disc(0, 0, 0.06, 0.74, 0.035, 48), "dark", 0.008)
        for k in range(6): a = k * math.pi / 3; m.add(sector(0.50, 0.73, a + 0.06, a + math.pi / 3 - 0.06, 0.09, 0.12), "paint", 0.008)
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
        m.add(tube((-0.06, 0, 0.83), (-0.06, 0, 0.88), 0.29, 0.20, 36), "copper", 0.008); m.add(disc(-0.06, 0, 0.83, 0.19, 0.03, 28), "grille"); m.add(dome(-0.06, 0, 0.85, 0.12, 0.07, 18, 5), "steel", smooth=True)
        for y in (-0.26, 0, 0.26): m.add(rod((-0.72, y, 0.60), (-0.44, y, 0.66), 0.105, 18), "gun", 0.01); m.add(rod((-0.60, y, 0.625), (-0.56, y, 0.635), 0.115, 18), "copper")
        for s in (1, -1): pipe(m, [(-0.46, s * 0.36, 0.74), (0.10, s * 0.42, 0.78), (0.44, s * 0.18, 0.74)], 0.035, "copper", flanges=False)
        m.add(disc(0.24, -0.20, 0.83, 0.075, 0.04, 18), "dark", 0.006); m.add(disc(0.24, -0.20, 0.867, 0.050, 0.012, 16), L); m.add(box(0.26, 0.20, 0.83, 0.15, 0.12, 0.06), "gun", 0.01); m.add(box(0.34, 0.20, 0.84, 0.012, 0.09, 0.04), "scope")
        m.add(tube((0.52, 0, 0.62), (0.68, 0, 0.62), 0.20, 0.13, 24), "steel", 0.01)
    if t == 2:  # a low lid, hardly above the ground
        m.add(disc(0, 0, 0.13, 0.52, 0.07, 48, r2=0.50), "paint", 0.010); m.add(disc(0, 0, 0.20, 0.49, 0.07, 48, r2=0.36), "paint", 0.010)
        m.add(rect(0.10, -0.20, 0.52, 0.20, 0.16, 0.10), "dark", 0.01); m.add(rect(0.02, -0.24, 0.16, 0.24, 0.20, 0.09), "steel", 0.012)
        m.add(disc(-0.15, 0, 0.265, 0.15, 0.02, 28), "gun", 0.006); m.add(rod((-0.21, 0, 0.29), (-0.09, 0, 0.29), 0.014, 6), "steel"); m.add(disc(-0.02, -0.30, 0.225, 0.055, 0.03, 16), "dark"); m.add(disc(-0.02, -0.30, 0.252, 0.038, 0.012, 14), L)
        m.bolts([(0.43 * math.cos(a), 0.43 * math.sin(a)) for a in (1.0, 1.7, 2.4, 3.14, -2.4, -1.7, -1.0)], 0.235, 0.018)

def gun(m, t, z=None, start=0.0):
    """The barrel from the turret's middle along +x."""
    z = (0.47, 0.62, 0.235)[t] if z is None else z
    if t == 0:
        m.add(rod((start, 0, z), (0.90, 0, z), 0.060, 20), "gun", smooth=True); m.add(rod((0.45, 0, z), (0.70, 0, z), 0.090, 20), "steel", 0.008)
        for x in (0.54, 0.60, 0.66): m.add(rod((x - 0.012, 0, z), (x + 0.012, 0, z), 0.103, 20), "dark")
        m.add(tube((0.83, 0, z), (0.99, 0, z), 0.090, 0.048, 20), "dark", 0.006)
    if t == 1:
        m.add(rod((start, 0, z), (0.90, 0, z), 0.095, 24), "gun", smooth=True)
        for k in range(3): x = 0.635 + k * 0.070; m.add(tube((x, 0, z), (x + 0.042, 0, z), 0.165, 0.09, 24), "copper", 0.008)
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
    """A field case with a white H, as on the hospital."""
    m.add(rect(-0.92, -0.66, 0.92, 0.66, 0, 0.42), "khaki", 0.07, 3); m.add(rect(-0.94, -0.68, 0.94, 0.68, 0.19, 0.035), "dark", 0.01)
    m.add(rect(-0.72, -0.54, 0.72, 0.54, 0.415, 0.02), "strap", 0.006); H = [(-0.46, -0.46), (-0.19, -0.46), (-0.19, -0.13), (0.19, -0.13), (0.19, -0.46), (0.46, -0.46), (0.46, 0.46), (0.19, 0.46), (0.19, 0.13), (-0.19, 0.13), (-0.19, 0.46), (-0.46, 0.46)]
    m.add(prism(H, 0.43, 0.455), "bright", 0.004)
    for s in (-1, 1): m.add(rect(s * 0.52 - 0.08, -0.74, s * 0.52 + 0.08, -0.60, 0.12, 0.20), "steel", 0.012); m.add(rect(s * 0.83 - 0.05, -0.5, s * 0.83 + 0.05, 0.5, 0.41, 0.018), "strap")
    for a, b in (((-0.26, 0.66), (-0.26, 0.84)), ((-0.26, 0.84), (0.26, 0.84)), ((0.26, 0.84), (0.26, 0.66))): m.add(rod((*a, 0.26), (*b, 0.26), 0.045, 12), "dark")

def dfg(m, off=False):
    """The disabling field generator: a squat box, one great copper coil, four insulators."""
    m.add(prism(cut4(0.86, 0.22), 0, 0.26, inset=0.02), "gun", 0.025); m.add(prism(cut4(0.74, 0.18), 0.25, 0.30), "dark", 0.01)
    for k in range(3): m.add(tube((0, 0, 0.30 + k * 0.055), (0, 0, 0.345 + k * 0.055), 0.56 - k * 0.055, 0.30, 44), "copper", 0.012)
    for k in range(16): a = k * math.pi / 8; m.add(box(0.42 * math.cos(a), 0.42 * math.sin(a), 0.45, 0.24, 0.022, 0.014, rot=a), "strap")
    m.add(disc(0, 0, 0.29, 0.27, 0.10, 32), "dark", 0.01); m.add(dome(0, 0, 0.38, 0.17, 0.13, 22, 6), "steel", smooth=True)
    for x, y in ((0.63, 0.63), (-0.63, 0.63), (-0.63, -0.63), (0.63, -0.63)):
        for q in range(3): m.add(disc(x, y, 0.26 + q * 0.07, 0.115 - q * 0.015, 0.045, 18), "bright", 0.008)
        m.add(dome(x, y, 0.46, 0.05, 0.05, 12, 4), "steel")
    m.add(disc(0.0, -0.78, 0.25, 0.075, 0.035, 16), "dark", 0.005); m.add(disc(0.0, -0.78, 0.28, 0.050, 0.012, 14), "paneoff" if off else "lamp")

def bomb(m, on=False, left=5):
    """A satchel charge: canvas bag, straps and buckles, three sticks under the flap, a timer with a lamp."""
    bm = box(0, 0.02, 0, 1.36, 1.06, 0.42, inset=0.09); m.add(bm, "cloth", 0.10, 4, smooth=True)
    for k, x in enumerate((-0.42, -0.14, 0.14, 0.42)): m.add(rod((x, 0.30, 0.30), (x, 0.74, 0.27), 0.115, 18), "warn", 0.012); m.add(rod((x, 0.74, 0.27), (x, 0.78, 0.268), 0.06, 12), "bright")
    m.add(rect(-0.66, -0.44, 0.66, 0.42, 0.395, 0.05), "cloth", 0.03, 3)
    for x in (-0.42, 0.42): m.add(rect(x - 0.055, -0.56, x + 0.055, 0.44, 0.44, 0.022), "strap", 0.004); m.add(rect(x - 0.10, -0.38, x + 0.10, -0.22, 0.45, 0.035), "steel", 0.01); m.add(rect(x - 0.055, -0.345, x + 0.055, -0.255, 0.465, 0.03), "dark")
    m.add(rect(-0.25, -0.20, 0.25, 0.28, 0.44, 0.09), "gun", 0.02); m.add(disc(0, 0.12, 0.53, 0.155, 0.03, 24), "dark", 0.006); m.add(disc(0, 0.12, 0.556, 0.125, 0.02, 22), "alarm" if on else "paneoff")
    for k in range(5): m.add(rect(-0.20 + k * 0.082, -0.12, -0.20 + k * 0.082 + 0.058, -0.03, 0.53, 0.008), "lens" if k < left else "scope")
    for s, y in ((-1, 0.1), (1, 0.02)):
        P = [Vector((0.24 * s, y, 0.50)), Vector((0.42 * s, y + 0.12, 0.52)), Vector((0.42 * s, y + 0.38, 0.50)), Vector((0.28 * s, 0.74, 0.40))]
        for a, b in zip(P, P[1:]): m.add(rod(a, b, 0.018, 8), "copper")

def orb(m):
    """A heavy ball of steel plates in a cradle; cold light in its seams."""
    m.add(prism(cut4(0.84, 0.30), 0, 0.10), "dark", 0.02); m.add(tube((0, 0, 0.08), (0, 0, 0.24), 0.70, 0.50, 40), "gun", 0.02)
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
    """A finned rocket on two wooden blocks."""
    z = 0.30; m.both(lambda s: box(-0.14 + s * 0.42, 0, 0, 0.14, 0.56, 0.16), "wood", 0.01)
    m.add(rod((-0.78, 0, z), (0.42, 0, z), 0.19, 32), "white", smooth=True); m.add(rod((0.42, 0, z), (0.72, 0, z), 0.19, 32, r2=0.13), "warn", smooth=True); m.add(rod((0.72, 0, z), (0.98, 0, z), 0.13, 32, r2=0.03), "warn", smooth=True); m.add(dome(0.98, 0, z, 0.032, 0.032, 12, 4), "steel")
    for x in (0.40, -0.20, -0.66): m.add(rod((x - 0.025, 0, z), (x + 0.025, 0, z), 0.200, 32), "gun")
    m.add(rod((-0.12, 0, z), (0.02, 0, z), 0.195, 32), "warn")
    for a in (0, 1, 2, 3): m.add(sheet([(-0.92, 0.16, 0.012), (-0.92, 0.50, 0.012), (-0.74, 0.50, 0.012), (-0.36, 0.16, 0.012)][::-1], 0.03), "gun", 0.005, xf=Matrix.Translation((0, 0, z)) @ Matrix.Rotation(a * math.pi / 2 + 0.0, 4, "X"))
    m.add(tube((-0.96, 0, z), (-0.78, 0, z), 0.165, 0.11, 24, r2=0.13), "burnt"); m.add(rect(-0.62, -0.03, -0.30, 0.03, z + 0.187, 0.012), "dark")

def mine(m, off=False, buried=False):
    """A flat steel disc with four prongs."""
    if buried:
        rng = random.Random(3); m.add(disc(0, 0, -0.02, 0.92, 0.10, 40, r2=0.66), "earth", 0.02)
        for k in range(46): a = rng.uniform(0, 6.3); r = rng.uniform(0.66, 0.98); m.add(dome(r * math.cos(a), r * math.sin(a), 0.0, rng.uniform(0.03, 0.10), rng.uniform(0.03, 0.08), 6, 2, stretch=(1, 0.7), rot=a * 3), "earth")
    m.add(disc(0, 0, 0, 0.66, 0.15, 44, r2=0.62), "khaki", 0.02); m.add(disc(0, 0, 0.14, 0.50, 0.06, 40, r2=0.46), "khaki", 0.015); m.add(tube((0, 0, 0.19), (0, 0, 0.22), 0.34, 0.29, 36), "gun", 0.005)
    for k in range(8): a = k * math.pi / 4 + 0.39; m.add(box(0.56 * math.cos(a), 0.56 * math.sin(a), 0.145, 0.14, 0.05, 0.03, rot=a), "gun", 0.008)
    for k in range(4):
        a = k * math.pi / 2; c, s = math.cos(a), math.sin(a); m.add(rod((0.42 * c, 0.42 * s, 0.16), (0.90 * c, 0.90 * s, 0.26), 0.055, 12, r2=0.040), "steel", smooth=True); m.add(dome(0.90 * c, 0.90 * s, 0.25, 0.085, 0.085, 14, 5), "warn" if not off else "dark", smooth=True)
    m.add(disc(0, 0, 0.19, 0.17, 0.07, 26, r2=0.15), "dark", 0.01); m.add(disc(0, 0, 0.255, 0.085, 0.02, 18), "paneoff" if off else "lamp")

def turret(t):
    def make(m):
        m.swap = {"paint": "khaki"}; foot(m, t)
        with m.at(turn=math.radians(45)): sentry(m, t); gun(m, t)
        m.swap = {}
    return make

def wall(m):
    with m.at(scale=0.82): m.swap = {"paint": "khaki"}; block(m, 0); m.swap = {}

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

BIG = {"laser": 1.14, "rocket": 1.06}
def item(name, n, scale=1.0, stand=False):
    m = City(n); k = scale * (0.96 if name.startswith("turret") else 1.0)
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
