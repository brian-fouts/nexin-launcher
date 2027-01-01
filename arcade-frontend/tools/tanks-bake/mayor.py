"""The mayor's tank: another machine, not another colour. Armoured skirts hide its tracks, a pointed bow, brass edges, a wide
eight-sided turret and two guns. It drives, turns and is hit like any other tank, so it is no larger (2 x 2 tiles).
blender -b --factory-startup -P mayor.py [-- test hull turret barrel]   (see bake.sh)"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bakekit
from bakekit import *

MATS.update({"brass": ("#d09a35", "PaintedMetal006", 0.10, 0.35, 0.6)})

def strip(m, pts, z, w=0.022, close=True):
    """A brass bar along corner points."""
    for a, b in zip(pts, pts[1:] + (pts[:1] if close else [])): m.add(rod((*a, z), (*b, z), w, 8), "brass")
    for p in pts: m.add(dome(*p, z, w * 1.25, w * 1.1, 10, 4), "brass")

def hull():
    m = Model("mayor-hull"); g = 0.012
    m.add(prism(mirror([(0.50, 0.80), (-0.78, 0.84), (-0.94, 0.62)]), 0.10, 0.34), "dark"); m.add(prism(mirror([(0.98, 0.15), (0.64, 0.78), (0.45, 0.80)]), 0.08, 0.20), "dark")
    # skirts over the tracks, all brass so that the mayor stands out at any size: four heavy plates a side, each standing clear of the next, sloped outwards
    for x0, x1 in ((0.30, 0.66), (-0.08, 0.29), (-0.46, -0.09), (-0.84, -0.47)):
        for s in (1, -1):
            f = 0.10 if x1 > 0.6 else 0.0; c = 0.10 if x0 < -0.8 else 0.0
            low = [(x0 + g, s * 0.60), (x1 - g, s * 0.60), (x1 - g, s * (0.94 - f)), (x0 + g, s * (0.94 - c))][::s]; top = [(x0 + g, s * 0.60), (x1 - g, s * 0.60), (x1 - g, s * (0.90 - f)), (x0 + g, s * (0.90 - c))][::s]
            m.add(prism(low, 0.34, 0.47, top=top), "brass", 0.012)
            m.bolts([((x0 + x1) / 2 + d, s * y) for d in (-0.12, 0.12) for y in (0.66, 0.82)], 0.468, 0.013)
    for s in (1, -1): m.add(box(-0.09, s * 0.605, 0.44, 1.46, 0.035, 0.05), "dark")
    # deck, and the pointed bow in two plates that meet on a brass keel
    m.add(box(-0.02, 0, 0.32, 1.02, 1.14, 0.14), "paint", 0.014)
    for s in (1, -1):
        m.add(prism([(0.50, 0.0), (1.02, 0.0), (0.98, s * 0.16), (0.68, s * 0.74), (0.50, s * 0.74)][::s], 0.19, 0.42, top=[(0.50, 0.0), (0.84, 0.0), (0.82, s * 0.11), (0.60, s * 0.58), (0.50, s * 0.58)][::s]), "paint", 0.014)
        strip(m, [(0.97, s * 0.15), (0.675, s * 0.725)], 0.235, 0.024, False)
        m.add(disc(0.66, s * 0.36, 0.40, 0.066, 0.05, 18), "brass", 0.006); m.add(disc(0.66, s * 0.36, 0.445, 0.050, 0.012, 18), "glass")
    m.add(rod((0.50, 0, 0.455), (0.95, 0, 0.30), 0.030, 10), "brass"); m.add(disc(0.95, 0, 0.22, 0.05, 0.09, 14), "brass", 0.01)
    m.add(tube((-0.10, 0, 0.455), (-0.10, 0, 0.480), 0.60, 0.53, 56), "brass", 0.004)
    # the rear: one wide grille, two round fans, brass stacks at the corners
    m.add(box(-0.755, 0, 0.30, 0.40, 1.14, 0.10), "dark", 0.012)
    for s in (1, -1):
        m.add(disc(-0.755, s * 0.28, 0.40, 0.165, 0.012, 28), "grille"); m.add(tube((-0.755, s * 0.28, 0.395), (-0.755, s * 0.28, 0.43), 0.185, 0.160, 28), "steel", 0.004)
        for k in range(6): m.add(box(0.085, 0, 0, 0.13, 0.055, 0.008, inset=0.002), "slat", xf=Matrix.Translation((-0.755, s * 0.28, 0.414)) @ Matrix.Rotation(k * math.pi / 3, 4, "Z"))
        m.add(rod((-0.755, s * 0.28, 0.42), (-0.755, s * 0.28, 0.436), 0.035, 12), "steel")
        m.add(rod((-0.60, s * 0.575, 0.47), (-0.93, s * 0.575, 0.47), 0.056, 16), "brass"); m.add(tube((-0.92, s * 0.575, 0.47), (-0.99, s * 0.575, 0.47), 0.046, 0.032, 16), "burnt")
    m.add(box(-0.965, 0, 0.16, 0.04, 1.10, 0.16), "paint", 0.01)
    return m.done()

def turret():
    m = Model("mayor-turret"); E = [(0.56 * math.cos(math.pi / 8 + k * math.pi / 4), 0.56 * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]
    m.add(disc(0, 0, 0.462, 0.47, 0.05, 40), "dark"); low = [(x * 1.0, y * 1.0) for x, y in E]; top = [(x * 0.80, y * 0.80) for x, y in E]
    m.add(prism(offset(low, -0.03), 0.50, 0.56, top=low), "paint"); m.add(prism(low, 0.56, 0.66), "paint", 0.01); m.add(prism(low, 0.66, 0.80, top=top), "paint", 0.012)
    strip(m, low, 0.655, 0.024); strip(m, top, 0.800, 0.016)
    # the commander's cupola at the front, ringed with sights, in brass
    hx, hy = 0.20, 0.0
    m.add(disc(hx, hy, 0.79, 0.165, 0.035, 32), "brass", 0.006); m.add(disc(hx, hy, 0.82, 0.125, 0.035, 32, r2=0.112), "paint", 0.006)
    for k in range(6): a = k * math.pi / 3 + 0.5236; m.add(box(0.142, 0, 0, 0.03, 0.055, 0.03), "scope", 0.004, xf=Matrix.Translation((hx, hy, 0.82)) @ Matrix.Rotation(a, 4, "Z"))
    # two aerials at the back, leaning out, and a bin between them
    for s in (1, -1): m.add(disc(-0.34, s * 0.30, 0.76, 0.035, 0.06, 14), "brass", 0.004); m.add(rod((-0.34, s * 0.30, 0.80), (-0.60, s * 0.50, 1.25), 0.011, 6), "bright" if "bright" in MATS else "steel")
    # a wide gun shield for both barrels
    m.add(prism([(0.46, -0.33), (0.62, -0.27), (0.62, 0.27), (0.46, 0.33)], 0.53, 0.73, inset=0.02), "paint", 0.014); m.both(lambda s: box(0.56, s * 0.02 + s * 0.15, 0.725, 0.05, 0.14, 0.02), "brass", 0.004)
    return m.done()

def barrel():
    """Both guns in one picture: it slides back as one when they fire."""
    m = Model("mayor-barrel"); z, r = 0.62, 4.3 / 64
    for y in (-0.17, 0.17):
        m.add(rod((0.0, y, z), (1.25, y, z), r, 24), "gun", smooth=True); m.add(rod((0.62, y, z), (0.90, y, z), r + 0.014, 24), "paint", 0.006)
        for x in (0.615, 0.905): m.add(rod((x - 0.014, y, z), (x + 0.014, y, z), r + 0.022, 24), "brass", 0.004)
        m.add(rod((1.20, y, z), (1.235, y, z), r + 0.016, 24), "brass", 0.005); m.add(tube((1.235, y, z), (1.39, y, z), 0.092, 0.052, 24), "dark", 0.007)
    return m.done()

if __name__ == "__main__":
    want = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["hull", "turret", "barrel"]
    n = 4 if "test" in want else 32
    for w in want:
        if w == "test": continue
        setup(int(os.environ.get("SPP", 40)))
        if w == "hull": headings("mayor-hull", hull(), n, 176, 176)
        if w == "turret": headings("mayor-turret", turret(), n, 112, 112)
        if w == "barrel": barrel(); shoot("mayor-barrel.00", 90, 48, centre=(45 / 64, 0), top=True)
