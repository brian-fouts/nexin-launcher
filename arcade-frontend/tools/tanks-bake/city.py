"""The buildings: python-in-Blender models, our own designs. See city_bake.sh.
blender -b --factory-startup -P city.py -- [draft] command house research factory hospital rubble bits"""
import os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from citykit import *
from cell import crack, wall

def base(m, bottom=-1.0):
    """The foot under the solid part: a kerb to the edge of its tiles."""
    m.add(rect(-2.99, bottom + 0.01, 2.99, 2.99, -0.02, 0.14), "concrete", 0.02)

def tank(m, x, y, z, r=0.42):
    """A water tank of staves with hoops and a low lid."""
    for a in range(4): m.add(rod((x + r * 0.7 * math.cos(a * 1.57 + 0.78), y + r * 0.7 * math.sin(a * 1.57 + 0.78), z), (x + r * 0.7 * math.cos(a * 1.57 + 0.78), y + r * 0.7 * math.sin(a * 1.57 + 0.78), z + 0.2), 0.03, 8), "dark")
    m.add(disc(x, y, z + 0.15, r, 0.40, 28), "wood"); m.add(tube((x, y, z + 0.50), (x, y, z + 0.54), r + 0.02, r - 0.03, 28), "gun")
    m.add(disc(x, y, z + 0.55, r * 1.04, 0.16, 14, r2=0.07), "tin", 0.004); m.add(disc(x, y, z + 0.70, 0.07, 0.04, 12), "gun")
    for a in range(14): t = a * 2 * math.pi / 14; m.add(rod((x + r * 1.04 * math.cos(t), y + r * 1.04 * math.sin(t), z + 0.555), (x + 0.07 * math.cos(t), y + 0.07 * math.sin(t), z + 0.715), 0.010, 5), "tin")

def stairhead(m, x0, y0, x1, y1, z):
    m.add(rect(x0, y0, x1, y1, z, 0.42), "brick"); m.add(rect(x0 - 0.05, y0 - 0.05, x1 + 0.05, y1 + 0.05, z + 0.42, 0.05), "tin", 0.012)
    n = max(2, round((x1 - x0) / 0.12))
    for k in range(1, n): X = x0 + (x1 - x0) * k / n; m.add(rod((X, y0 - 0.05, z + 0.475), (X, y1 + 0.05, z + 0.475), 0.014, 6), "tin")

def house(v):
    m = City(f"house{v}"); base(m, -3)
    if v == 0:
        gable(m, -2.86, 0.55, 0.15, 2.86, 1.25, 0.42, "x"); gable(m, 0.55, -0.80, 2.80, 2.86, 1.05, 0.40, "y")
        block(m, -2.86, -2.86, 0.15, 0.25, 1.45); panels(m, -2.70, -2.70, 0.0, -1.45, 1.45, 4, 2); X = (-1.35, -2.08)
        tank(m, -2.18, -0.55, 1.46, 0.46); stairhead(m, -0.85, -0.55, -0.15, 0.02, 1.46); aircon(m, -1.30, -0.25, 1.46, 0, 0.9, 1); cowl(m, -0.35, -1.10, 1.46); cowl(m, -1.45, -1.10, 1.46, 0.08)
        block(m, 0.55, -2.86, 2.80, -1.15, 0.85, edge="tin"); aircon(m, 1.10, -1.60, 0.86, 1.57, 1.0, 1); aircon(m, 1.95, -1.62, 0.86, 0, 1.0, 2); panels(m, 0.72, -2.70, 2.63, -2.10, 0.86, 3, 1)
        for x, y in ((-2.35, 2.2), (-0.5, 1.2)): m.add(rect(x - 0.13, y - 0.16, x + 0.13, y + 0.16, 1.2, 0.72), "brick", 0.01); m.add(rect(x - 0.16, y - 0.19, x + 0.16, y + 0.19, 1.88, 0.06), "concrete", 0.008); m.both(lambda s: disc(x, y + s * 0.08, 1.94, 0.055, 0.08, 12), "burnt")
        for x, y, z in ((-2.55, 0.05, 1.57), (0.0, -2.70, 1.60), (2.55, -2.62, 1.0), (0.35, 2.70, 0.95)): lamp(m, x, y, z, 0.09)
        dam = [(-0.3, 1.7), (1.7, -1.8)]; bits = [(-2.32, -2.08), (1.35, -2.40)]
    else:
        block(m, -2.86, -0.55, -0.35, 2.86, 1.55); panels(m, -2.70, 0.75, -0.50, 2.70, 1.55, 3, 3); X = (-1.60, 1.72)
        stairhead(m, -2.60, -0.30, -1.80, 0.45, 1.56); aircon(m, -1.05, 0.10, 1.56, 0, 1.0, 2)
        gable(m, 0.05, 0.35, 2.82, 2.86, 1.15, 0.42, "y"); gable(m, -2.86, -2.82, 0.70, -0.95, 1.00, 0.36, "x")
        block(m, 1.10, -2.86, 2.82, -0.05, 1.30); panels(m, 1.26, -2.70, 2.66, -1.55, 1.31, 2, 2); tank(m, 1.72, -0.72, 1.31, 0.44); cowl(m, 2.45, -0.35, 1.31); cowl(m, 2.45, -1.10, 1.31, 0.08); aircon(m, 2.45, -0.72, 1.31, 1.57, 0.7, 1)
        for x, y in ((0.75, 2.2), (-2.2, -1.55)): m.add(rect(x - 0.16, y - 0.13, x + 0.16, y + 0.13, 0.9, 0.80), "brick", 0.01); m.add(rect(x - 0.19, y - 0.16, x + 0.19, y + 0.16, 1.68, 0.06), "concrete", 0.008); m.both(lambda s: disc(x + s * 0.08, y, 1.74, 0.055, 0.08, 12), "burnt")
        m.add(rect(-0.25, -0.75, 0.95, 0.15, 0, 0.60), "ballast"); [crate(m, *c) for c in ((0.0, -0.3, 0.6, 0.34, 0.3), (0.42, -0.1, 0.6, 0.28, -0.2))]
        for x, y, z in ((-2.72, 0.62, 1.65), (-0.48, 2.72, 1.69), (1.24, -1.40, 1.42), (0.88, -2.7, 0.7)): lamp(m, x, y, z, 0.09)
        dam = [(-1.6, -1.7), (1.5, 1.5)]; bits = [(1.95, -2.12), (-1.10, 2.3)]
    return m, dict(emblem=X, damage=dam, bits=bits)

def research(v):
    m = City(f"research{v}"); base(m, -3); z = 1.45
    block(m, -2.90, -2.90, 2.90, 2.90, z, "ballast", "paint", "white", 0.13, 0.17); pad(m, z)
    if v == 0:
        panels(m, -2.70, -0.30, -1.42, 1.35, z, 2, 2); panels(m, 1.42, 1.0, 2.70, 2.70, z, 2, 2); panels(m, -1.30, 2.40, 1.30, 2.72, z, 4, 1); panels(m, -2.70, -2.72, 2.70, -2.40, z, 8, 1); panels(m, -2.70, -0.78, 1.30, -0.42, z, 6, 1); X = (-2.06, 0.52)
        for k in range(3): x = -2.60 + k * 1.42; skylight(m, x, -2.28, x + 1.18, -0.92, z, 3, 2)
        dish(m, -2.08, 2.05, z, 0.62, 2.3, 0.45)
        with m.at(2.16, -1.55, z): m.add(rect(-0.50, -0.62, 0.50, 0.50, 0, 0.42), "white", 0.02); m.add(disc(0, -0.06, 0.42, 0.36, 0.05, 28), "tin", 0.01); m.add(disc(0, -0.06, 0.46, 0.31, 0.015, 28), "grille"); [m.add(box(0.15, 0, 0, 0.27, 0.10, 0.008), "slat", xf=Matrix.Translation((0, -0.06, 0.485)) @ Matrix.Rotation(a * 1.0472, 4, "Z") @ Matrix.Rotation(0.3, 4, "X")) for a in range(6)]
        duct(m, [(2.16, -0.95), (2.16, 0.10), (1.55, 0.10), (1.55, 0.62)], z, 0.30, 0.24); duct(m, [(2.52, -0.95), (2.52, 0.72)], z, 0.20, 0.18)
        for x, y in ((-2.74, 1.5), (2.74, 2.74), (-2.74, -2.74), (2.74, -2.74), (1.45, 0.86)): lamp(m, x, y, z + 0.10, 0.10)
        dam = [(2.1, -1.6), (-1.0, -1.6)]; bits = [(2.08, 2.05)]
    else:
        panels(m, 1.42, -0.55, 2.70, 1.50, z, 2, 2); panels(m, -2.70, 1.35, -1.42, 2.70, z, 2, 2); panels(m, -1.30, 2.40, 1.30, 2.72, z, 4, 1); panels(m, -2.70, -2.72, 2.70, -2.35, z, 8, 1); panels(m, 1.42, -2.25, 2.70, -0.65, z, 2, 2); X = (2.06, 0.48)
        # a round glass hall and one long roof light
        cx, cy, R = -0.25, -1.38, 0.86
        m.add(disc(cx, cy, z, R + 0.09, 0.14, 40), "white", 0.02); n = 12
        for k in range(n):
            a, b = 2 * math.pi * (k + 0.06) / n, 2 * math.pi * (k + 0.94) / n
            for r0, r1, h0, h1 in ((R * 0.98, R * 0.60, 0.15, 0.36), (R * 0.57, R * 0.16, 0.37, 0.46)): m.add(sheet([(cx + r0 * math.cos(a), cy + r0 * math.sin(a), z + h0), (cx + r0 * math.cos(b), cy + r0 * math.sin(b), z + h0), (cx + r1 * math.cos(b), cy + r1 * math.sin(b), z + h1), (cx + r1 * math.cos(a), cy + r1 * math.sin(a), z + h1)], 0.01), "pane")
            t = 2 * math.pi * k / n; m.add(rod((cx + R * math.cos(t), cy + R * math.sin(t), z + 0.15), (cx + R * 0.58 * math.cos(t), cy + R * 0.58 * math.sin(t), z + 0.38), 0.022, 6), "white"); m.add(rod((cx + R * 0.58 * math.cos(t), cy + R * 0.58 * math.sin(t), z + 0.38), (cx, cy, z + 0.48), 0.018, 6), "white")
        m.add(tube((cx, cy, z + 0.355), (cx, cy, z + 0.40), R * 0.60, R * 0.55, 36), "white"); m.add(disc(cx, cy, z + 0.44, R * 0.17, 0.05, 18), "white", 0.01)
        with m.at(-2.10, 0.35, 0, math.pi / 2): skylight(m, -2.55, -0.42, 0.80, 0.42, z, 8, 1)
        dish(m, 2.10, 2.12, z, 0.56, 0.9, 0.42)
        duct(m, [(-1.45, -0.60), (-1.45, -2.05)], z, 0.24, 0.22); duct(m, [(1.02, -0.58), (1.02, -2.10)], z, 0.24, 0.22); cowl(m, 1.02, -2.10, z + 0.26, 0.12)
        aircon(m, 2.06, -1.95, z + 0.03, 0, 0.95, 2); aircon(m, 2.06, -1.25, z + 0.03, 0, 0.95, 2)
        for x, y in ((-2.74, 2.74), (1.46, 1.66), (-2.74, -2.74), (2.74, -2.74), (-1.42, 1.22)): lamp(m, x, y, z + 0.10, 0.10)
        dam = [(-0.2, -1.4), (2.1, -1.3)]; bits = [(-2.08, 2.02)]
    return m, dict(emblem=X, item=(0, 1), damage=dam, bits=bits)

def teeth(m, x0, x1, y0, y1, n, z, rise=0.42):
    """Sawtooth roof: long painted slopes that face up the screen, short glass ones that face the bay."""
    d = (y1 - y0) / n; k2 = max(1, round((x1 - x0) / 0.5)); w = (x1 - x0) / k2
    for i in range(n):
        a = y0 + i * d; g = a + d * 0.30  # glass from a (low) up to g (high), then the slope down to the next
        for k in range(k2):
            p, q = x0 + k * w + 0.012, x0 + (k + 1) * w - 0.012
            m.add(sheet([(p, g + 0.02, z + rise), (q, g + 0.02, z + rise), (q, a + d - 0.01, z + 0.04), (p, a + d - 0.01, z + 0.04)]), "paint", 0.007)
            m.add(sheet([(p + 0.02, a + 0.02, z + 0.06), (q - 0.02, a + 0.02, z + 0.06), (q - 0.02, g - 0.015, z + rise - 0.03), (p + 0.02, g - 0.015, z + rise - 0.03)], 0.01), "pane")
            m.add(rod((p - 0.012, a, z + 0.04), (p - 0.012, g, z + rise), 0.018, 6), "gun")
        m.add(rod((x0, g, z + rise + 0.01), (x1, g, z + rise + 0.01), 0.030, 8), "tin"); m.add(rect(x0, a - 0.015, x1, a + 0.03, z, 0.05), "dark")
        for x in (x0, x1): m.add(sheet([(x - 0.02, a, z + 0.04), (x + 0.02, a, z + 0.04), (x + 0.02, g, z + rise + 0.02), (x - 0.02, g, z + rise + 0.02)], 0.03), "tin"); m.add(sheet([(x - 0.02, g, z + rise + 0.02), (x + 0.02, g, z + rise + 0.02), (x + 0.02, a + d, z + 0.05), (x - 0.02, a + d, z + 0.05)], 0.03), "tin")

def chimney(m, x, y, z, h=0.95, r=0.30):
    m.add(box(x, y, z, r * 2.9, r * 2.9, 0.16), "concrete", 0.02); m.add(rod((x, y, z), (x, y, z + h), r, 28, r2=r * 0.86), "brick")
    for q in (0.35, 0.7): m.add(rod((x, y, z + h * q - 0.02), (x, y, z + h * q + 0.02), r * (1.03 - 0.14 * q), 28), "gun")
    m.add(tube((x, y, z + h - 0.06), (x, y, z + h + 0.05), r * 1.0, r * 0.62, 28), "concrete", 0.01); m.add(disc(x, y, z + h - 0.05, r * 0.7, 0.03, 24), "burnt")

def door(m, z, w=2.4):
    """The roller door onto the bay, from above: its hood, the drum's box, guide rails and a worn steel sill."""
    m.add(rect(-w / 2 - 0.12, -0.99, w / 2 + 0.12, -0.55, z - 0.30, 0.32), "tin", 0.02)
    for k in range(int(w / 0.12)): m.add(rod((-w / 2 + 0.06 + k * 0.12, -0.985, z + 0.02), (-w / 2 + 0.06 + k * 0.12, -0.56, z + 0.02), 0.022, 6), "tin")
    m.both(lambda s: rect(s * (w / 2 + 0.15) - 0.09, -1.0, s * (w / 2 + 0.15) + 0.09, -0.50, 0, z + 0.17), "paint", 0.02)
    m.add(rect(-w / 2, -1.30, w / 2, -1.0, 0, 0.035, inset=0.0), "steel", 0.008)
    for k in range(9): m.add(rect(-w / 2 + 0.06 + k * w / 9, -1.27, -w / 2 + 0.06 + (k + 0.55) * w / 9, -1.03, 0.033, 0.008), "gun", 0.002)
    m.both(lambda s: rect(s * w * 0.34 - 0.10, -2.70, s * w * 0.34 + 0.10, -1.32, 0.0205, 0.001), "grille")  # tyre marks

def factory(v):
    m = City(f"factory{v}"); base(m); bay(m); z = 1.30
    block(m, -2.88, -0.92, 2.88, 2.88, z, "roof", "paint", "brick", 0.12, 0.13); pad(m, z); door(m, z + 0.02)
    if v == 0:
        teeth(m, -2.72, -1.45, 0.42, 2.74, 4, z); panels(m, -2.74, -0.80, -1.45, 0.34, z, 2, 2, h=0.05); X = (-2.10, -0.23)
        chimney(m, 2.28, 2.28, z, 1.05, 0.33); teeth(m, 1.45, 2.72, -0.80, 1.55, 4, z); S = (2.28, 2.28, z + 1.05)
        pipe(m, [(1.95, 2.5, z + 0.14), (0.9, 2.55, z + 0.14), (-1.2, 2.55, z + 0.14)], 0.07, "copper"); pipe(m, [(1.60, 2.10, z + 0.12), (1.60, 1.70, z + 0.12)], 0.055, "steel")
        for x, y in ((-2.72, 2.72), (1.42, 2.72), (2.72, -0.80), (-1.38, -0.62)): lamp(m, x, y, z + 0.10, 0.10)
        dam = [(-2.1, 1.6), (2.0, 0.2)]
    else:
        chimney(m, -2.30, 0.10, z, 1.05, 0.33); S = (-2.30, 0.10, z + 1.05)
        teeth(m, -2.72, -1.45, 0.80, 2.74, 3, z, 0.46); panels(m, 1.45, 1.55, 2.74, 2.74, z, 2, 2, h=0.05); X = (2.10, 2.14); teeth(m, 1.45, 2.72, -0.80, 1.45, 4, z)
        pipe(m, [(-1.95, 0.0, z + 0.14), (-1.55, 0.0, z + 0.14), (-1.55, -0.72, z + 0.14), (-2.65, -0.72, z + 0.14)], 0.07, "copper"); drum(m, -2.05, -0.45, z, 0.13); 
        for k in range(3): cowl(m, -0.9 + k * 0.9, 2.56, z, 0.11, 0.14)
        for x, y in ((-2.72, 2.72), (1.40, 2.70), (2.72, -0.80), (-1.42, 0.62)): lamp(m, x, y, z + 0.10, 0.10)
        dam = [(2.0, 0.3), (-2.0, 1.8)]
    return m, dict(emblem=X, item=(0, 1), smoke=S, damage=dam, out=(0, -2))

def hospital(v):
    m = City("hospital"); base(m); bay(m); z = 1.40
    block(m, -2.88, -0.92, 2.88, 2.88, z, "white", "bright", "white", 0.13, 0.12)
    # the big panel: a white H, set off by a dark gap so it also shows on white
    m.add(rect(-1.42, -0.42, 1.42, 2.42, z + 0.01, 0.10), "dark", 0.012); panels(m, -1.36, -0.36, 1.36, 2.36, z + 0.05, 4, 4, h=0.08, gap=0.014)
    for a in ((-0.84, 0.10, -0.34, 1.90), (0.34, 0.10, 0.84, 1.90), (-0.40, 0.76, 0.40, 1.24)): m.add(rect(a[0] - 0.055, a[1] - 0.055, a[2] + 0.055, a[3] + 0.055, z + 0.11, 0.035), "dark")
    H = [(-0.84, 0.10), (-0.34, 0.10), (-0.34, 0.76), (0.34, 0.76), (0.34, 0.10), (0.84, 0.10), (0.84, 1.90), (0.34, 1.90), (0.34, 1.24), (-0.34, 1.24), (-0.34, 1.90), (-0.84, 1.90)]
    m.add(prism(H, z + 0.10, z + 0.17), "bright", 0.01)
    panels(m, -2.74, 1.60, -1.55, 2.74, z, 2, 2, h=0.05); X = (-2.14, 2.17); panels(m, 1.55, -0.78, 2.74, 0.10, z, 2, 1, h=0.05)
    panels(m, -2.74, 0.02, -1.55, 1.48, z, 2, 2, h=0.05);
    aircon(m, 2.14, 2.30, z, 0, 1.15, 2); aircon(m, 2.14, 1.62, z, 0, 1.15, 2); duct(m, [(1.75, 1.18), (1.75, 0.38), (2.55, 0.38)], z, 0.22, 0.18, "bright"); hatch(m, 2.35, 0.90, z, 0.36)
    cowl(m, -2.40, 0.40, z, 0.12); cowl(m, -1.90, 0.40, z, 0.12); m.add(rect(-2.66, -0.74, -1.62, -0.12, z, 0.38), "white", 0.02); m.add(rect(-2.70, -0.78, -1.58, -0.08, z + 0.38, 0.05), "tin", 0.012); 
    # porch over the entrance, painted edge
    m.add(rect(-1.25, -1.0, 1.25, -0.52, z - 0.35, 0.38), "bright", 0.02); m.add(rect(-1.32, -1.0, 1.32, -0.88, z - 0.20, 0.26), "paint", 0.015)
    m.add(rect(-1.1, -1.22, 1.1, -1.0, 0, 0.03), "concrete", 0.008)
    for s in (-1, 1):  # two places to stop, in worn white lines
        for a in ((s * 1.2 - 0.9, -2.55, s * 1.2 - 0.83, -1.5), (s * 1.2 + 0.83, -2.55, s * 1.2 + 0.9, -1.5), (s * 1.2 - 0.9, -2.55, s * 1.2 + 0.9, -2.48)): m.add(rect(*a, 0.0205, 0.001), "line")
    for x, y in ((-2.74, -0.80), (2.74, 2.74), (-1.46, 2.72), (1.46, 2.72), (2.74, 0.25)): lamp(m, x, y, z + 0.10, 0.10)
    return m, dict(emblem=X, damage=[(2.1, 1.8), (-2.1, 0.7)], bits=[(-2.14, 1.0), (2.14, -0.34)])

def yard(m):
    """The holding cell: an open yard of 3 x 3 tiles in the left of the command centre, its gate (cell.py) at the bay."""
    rng = random.Random(12)
    with m.at(-1, 1, 0.18):
        m.add(rect(-1.9, -1.9, 1.9, 1.9, -0.10, 0.06), "grille"); e = (-1.5, -0.5, 0.5, 1.5)
        for x0, x1 in zip(e, e[1:]):
            for y0, y1 in zip(e, e[1:]): m.add(rect(x0 + 0.012, y0 + 0.012, x1 - 0.012, y1 - 0.012, -0.05, 0.05), "yard", 0.006)
        m.add(rect(-1.0, -2.0, 1.0, -1.5, -0.05, 0.045), "yard", 0.006)
        for x, y, a, n, w in ((-1.3, 0.9, -0.5, 11, 0.016), (1.2, -0.9, 2.3, 9, 0.014)): crack(m, rng, x, y, a, n, w)
        for a in ((-1.25, 1.20, 1.25, 1.27), (-1.27, -1.25, -1.20, 1.27), (1.20, -1.25, 1.27, 1.27)): m.add(rect(*a, -0.02, 0.0215), "line")  # a worn line along the walls
        m.add(rect(0.28, -0.72, 0.62, -0.38, -0.02, 0.022), "steel", 0.004)  # a drain
        for k in range(5): m.add(rect(0.32, -0.69 + k * 0.064, 0.58, -0.66 + k * 0.064, -0.01, 0.0135), "grille")
        wall(m, -1.96, 1.75, 1.5, 1.75, rng, 0.40); wall(m, -1.75, -1.96, -1.75, 1.5, rng, 0.40); wall(m, 1.75, -1.5, 1.75, 1.96, rng, 0.40)
        wall(m, -1.5, -1.75, -1.10, -1.75, rng, 0.40); wall(m, 1.10, -1.75, 1.96, -1.75, rng, 0.40)
        for k in range(2): m.add(rect(0.98 + k * 0.13, -0.55, 1.09 + k * 0.13, 0.95, 0.20, 0.03), "wood", 0.008)  # a bench
        for y in (-0.45, 0.2, 0.85): m.add(box(1.10, y, 0, 0.22, 0.06, 0.20), "steel", 0.006)
        for s in (1, -1): m.add(box(s * 1.05, -1.75, 0, 0.10, 0.5, 0.82), "steel", 0.012)  # gate posts
        m.add(rect(-1.0, -1.80, 1.0, -1.70, -0.02, 0.022), "dark")  # the gate's rail in the ground
        for x, y in ((-1.75, 1.75), (1.75, 1.75), (-1.75, -1.75)): lamp(m, x, y, 0.80, 0.09)

def command(v):
    m = City("command"); base(m); bay(m); z = 1.45; yard(m); cx, cy = 1.95, 1.72
    block(m, 1.02, -0.94, 2.90, 2.90, z, "roof", "concrete", "concrete", 0.16, 0.12)
    # the raised command deck in the right half: eight-sided, painted, stepped
    o = lambda r, c: [(x + cx, y + cy) for x, y in [(-r, -r + c), (-r + c, -r), (r - c, -r), (r, -r + c), (r, r - c), (r - c, r), (-r + c, r), (-r, r - c)]]
    m.add(prism(o(0.86, 0.34), z - 0.05, z + 0.30), "concrete", 0.03); m.add(prism(o(0.81, 0.32), z + 0.10, z + 0.42), "paneoff"); m.add(prism(o(0.85, 0.335), z + 0.40, z + 0.50), "dark", 0.015)
    q = 2 * math.pi / 8
    for k in range(8):
        a, b = q * (k + 0.5) + 0.015, q * (k + 1.5) - 0.015; R0, R1 = 0.76, 0.91
        m.add(prism([(cx + R * math.cos(t), cy + R * math.sin(t)) for R, t in ((R1, a), (R1, b), (R0, b), (R0, a))], z + 0.49, z + 0.54), "paint", 0.012)
    m.add(prism([(cx + 0.745 * math.cos(q * (k + 0.5)), cy + 0.745 * math.sin(q * (k + 0.5))) for k in range(8)], z + 0.49, z + 0.56), "paint", 0.014)
    for k in range(8): t = q * k; m.add(box(0, 0, 0, 0.05, 0.36, 0.05), "lamp", xf=Matrix.Translation((cx + 0.825 * math.cos(t), cy + 0.825 * math.sin(t), z + 0.30)) @ Matrix.Rotation(t, 4, "Z"))
    # mast, dish and generators in front of it, painted plates between
    m.add(box(1.42, 0.42, z, 0.50, 0.50, 0.08), "concrete", 0.02); mast(m, 1.42, 0.42, z + 0.05, 1.45, 0.18)
    dish(m, 2.38, 0.28, z, 0.42, 2.2, 0.5); aircon(m, 2.34, -0.48, z, 0, 0.95, 2)
    panels(m, 1.16, -0.80, 1.84, 0.12, z, 2, 2, h=0.05); panels(m, 1.16, 2.62, 2.74, 2.76, z, 4, 1, h=0.05)
    # armoured front with the crew's door onto the bay
    m.add(rect(1.10, -1.0, 2.90, -0.86, 0, z + 0.26), "concrete", 0.03); panels(m, 1.16, -0.985, 2.84, -0.875, z + 0.25, 4, 1, h=0.04)
    # the plate an orb is dropped on: a heavy steel square, bolted down, with a round seat
    m.add(rect(-0.86, -2.82, 0.86, -1.30, 0.015, 0.03), "grille"); m.add(prism(offset([(-0.82, -2.60), (-0.64, -2.78), (0.64, -2.78), (0.82, -2.60), (0.82, -1.52), (0.64, -1.34), (-0.64, -1.34), (-0.82, -1.52)], 0), 0.02, 0.07), "steel", 0.015)
    m.add(tube((0, -2.06, 0.06), (0, -2.06, 0.085), 0.50, 0.40, 36), "gun", 0.006); m.add(tube((0, -2.06, 0.06), (0, -2.06, 0.078), 0.24, 0.17, 28), "gun", 0.005)
    for a in range(4): m.add(box(0.60 * math.cos(a * 1.5708 + 0.7854), -2.06 + 0.60 * math.sin(a * 1.5708 + 0.7854), 0.065, 0.22, 0.05, 0.012, rot=a * 1.5708 + 0.7854), "gun", 0.003)
    m.bolts([(x, y) for x in (-0.70, -0.25, 0.25, 0.70) for y in (-2.66, -1.46)] + [(x, y) for x in (-0.72, 0.72) for y in (-2.3, -1.85)], 0.068, 0.030, "dark")
    for x, y in ((2.74, -0.72), (1.18, 2.74), (2.74, 2.74)): lamp(m, x, y, z + 0.10, 0.09)
    return m, dict(emblem=(cx, cy), damage=[(2.3, 0.1), (1.5, -0.3)], out=(0, -2.06), mast=1)

def chunk(rng, r, h):
    """A broken piece of slab: a crooked outline with a crumbled top."""
    n = rng.randint(4, 7); P = [(r * rng.uniform(0.6, 1.1) * math.cos(a), r * rng.uniform(0.6, 1.1) * math.sin(a)) for a in [2 * math.pi * (k + rng.uniform(-0.3, 0.3)) / n for k in range(n)]]
    return prism(P, 0, h, top=[(x * rng.uniform(0.75, 0.95), y * rng.uniform(0.75, 0.95)) for x, y in P])

def rubble(v):
    """What is left of a building: v 0 = all six rows (house, research), 1 = the upper four, and a few bits on the bay."""
    rng = random.Random(11 + v); m = City(f"rubble{v}"); y0 = -2.8 if v == 0 else -0.85; cy, hy = (2.8 + y0) / 2, (2.8 - y0) / 2
    def spot(out=1.0):
        """Somewhere in the heap: a square with worn-off corners and a ragged edge."""
        while True:
            x, y = rng.uniform(-1, 1), rng.uniform(-1, 1); d = (abs(x) ** 3.2 + abs(y) ** 3.2) ** (1 / 3.2)
            if d < out * rng.uniform(0.80, 1.0): return 2.85 * x, cy + hy * y, 1 - d
    def lay(bm, mat, x, y, z, tilt=0.35, bevel=0.0): m.add(bm, mat, bevel, xf=Matrix.Translation((x, y, z)) @ Matrix.Rotation(rng.uniform(0, 6.3), 4, "Z") @ Matrix.Rotation(rng.uniform(-tilt, tilt), 4, "X") @ Matrix.Rotation(rng.uniform(-tilt, tilt), 4, "Y"))
    k = 1 if v == 0 else 0.66
    def many(n, make, mats, z0, z1, tilt, out=1.0, bevel=0.0):
        for _ in range(int(n * k)): x, y, c = spot(out); lay(make(), rng.choice(mats), x, y, rng.uniform(z0, z1) + 0.30 * min(1, c * 1.6), tilt, bevel)
    many(230, lambda: chunk(rng, rng.uniform(0.14, 0.34), 0.05), ("burnt", "burnt", "ash"), -0.02, 0.02, 0.05)
    many(420, lambda: chunk(rng, rng.uniform(0.06, 0.16), 0.08), ("concrete", "brick", "ash", "burnt", "ballast"), 0.0, 0.10, 0.6)
    many(46, lambda: chunk(rng, rng.uniform(0.16, 0.36), rng.uniform(0.07, 0.12)), ("concrete", "concrete", "roof", "burnt", "brick"), 0.04, 0.12, 0.5, 0.9, 0.008)
    many(520, lambda: chunk(rng, rng.uniform(0.03, 0.10), 0.06), ("concrete", "brick", "ballast", "burnt", "ash"), 0.06, 0.18, 0.7)
    many(18, lambda: box(0, 0, 0, rng.uniform(0.4, 1.0), 0.07, 0.05), ("rust", "rust", "gun"), 0.12, 0.22, 0.3, 0.9)
    many(9, lambda: rect(-0.28, -0.18, 0.28, 0.18, 0, 0.02), ("burnt", "gun", "rust"), 0.14, 0.24, 0.6, 0.85, 0.004)
    for _ in range(int(34 * k)):
        x, y, c = spot(0.95); a = rng.uniform(0, 6.3); p = Vector((x, y, 0.16 + 0.3 * min(1, c * 1.6)))
        for _ in range(4): a += rng.uniform(-0.7, 0.7); q = p + Vector((0.13 * math.cos(a), 0.13 * math.sin(a), rng.uniform(-0.03, 0.07))); m.add(rod(p, q, 0.012, 5), "rust"); p = q
    if v:
        for _ in range(34): lay(chunk(rng, rng.uniform(0.04, 0.12), 0.05), rng.choice(("concrete", "brick", "burnt")), rng.uniform(-2.6, 2.6), -1.0 - abs(rng.gauss(0, 0.8)) % 1.8, 0.0, 0.3)
    return m, {}

def bits(v):
    """Small things for a roof, 1 x 1 tile, so no two roofs are the same."""
    m = City(f"bit{v}")
    if v == 0: crate(m, -0.12, 0.10, 0, 0.32, 0.25); crate(m, 0.18, -0.12, 0, 0.26, -0.5); crate(m, -0.08, 0.12, 0.26, 0.22, 0.7)
    if v == 1: drum(m, -0.12, 0.12, 0, 0.14); drum(m, 0.15, 0.06, 0, 0.14, "rust"); drum(m, 0.0, -0.17, 0, 0.14)
    if v == 2: m.add(box(0, 0.02, 0, 0.62, 0.40, 0.12), "cloth", 0.05, 3); [m.add(box(x, 0.02, 0.11, 0.025, 0.42, 0.015), "strap") for x in (-0.16, 0.17)]
    if v == 3: m.add(tube((0, 0, 0.0), (0, 0, 0.30), 0.30, 0.10, 28), "wood", 0.006); m.add(tube((0, 0, 0.30), (0, 0, 0.32), 0.27, 0.13, 28), "strap"); [m.add(box(0.2 * math.cos(a), 0.2 * math.sin(a), 0.30, 0.18, 0.03, 0.03, rot=a), "wood") for a in (0.3, 2.4, 4.5)]
    if v == 4: hatch(m, 0, 0, 0, 0.46)
    if v == 5: cowl(m, -0.14, 0.12, 0, 0.11); cowl(m, 0.16, 0.08, 0, 0.09); cowl(m, 0.02, -0.17, 0, 0.13)
    if v == 6: [m.add(rod((-0.34, y, 0.04 + z), (0.34, y + 0.03, 0.04 + z), 0.045, 12), "steel") for y, z in ((-0.15, 0), (-0.05, 0), (0.05, 0), (0.15, 0), (-0.1, 0.08), (0.0, 0.08))]
    if v == 7: aircon(m, 0, 0, 0, 0.0, 0.85, 1)
    return m, {}

HEAD = {"command": (command, 1), "house": (house, 2), "research": (research, 2), "factory": (factory, 2), "hospital": (hospital, 1), "rubble": (rubble, 2), "bits": (bits, 8)}
C = (24 / 64, -24 / 64)  # the frame's middle: the building sits up and to the left, its shadow has the rest

if __name__ == "__main__":
    want = sys.argv[sys.argv.index("--") + 1:]; draft = "draft" in want; want = [w for w in want if w != "draft"]
    for w in want:
        w, _, only = w.partition(":"); fn, n = HEAD[w]
        for v in ([int(only)] if only else range(n)):
            setup(12 if draft else 48); m, info = fn(v); m.done(); name = f"b-{w}.{v:02d}"; tell(name, **info)
            if w == "bits": shoot(name, 64, 64, centre=(0.06, -0.06), passes=("base",)); extra(name, 64, 64, centre=(0.06, -0.06), lit=False); continue
            shoot(name, 448, 448, centre=C, passes=("base",) if w == "rubble" else ("base", "paint", "mask")); extra(name, 448, 448, centre=C, lit=w != "rubble")
