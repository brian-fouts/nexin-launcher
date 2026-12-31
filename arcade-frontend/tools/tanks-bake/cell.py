"""The holding cell (9 x 7 tiles outside, walls 0.5 thick) with its gate opening right or left, and the sliding gate.
blender -b --factory-startup -P cell.py [-- cell gate]   (see bake.sh)"""
import os, sys, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bakekit import *

X, Y, W, HIGH = 4.5, 3.5, 0.5, 0.74  # half the outside size, the walls' thickness and height
def crack(m, rng, x, y, a, n, w):
    for _ in range(n):
        q = rng.uniform(0.08, 0.2); x2, y2 = x + q * math.cos(a), y + q * math.sin(a)
        if abs(x2) > X - W - 0.05 or abs(y2) > Y - W - 0.05: return
        m.add(box((x + x2) / 2, (y + y2) / 2, -0.02, q * 1.08, w, 0.0212, rot=a), "crack")
        if rng.random() < 0.10 and n > 8: crack(m, rng, x2, y2, a + rng.choice((-1, 1)) * rng.uniform(0.6, 1.1), n // 2, w * 0.7)
        x, y, a, w = x2, y2, a + rng.uniform(-0.5, 0.5), w * 0.965

def wall(m, x0, y0, x1, y1, rng):
    """A straight run of concrete slabs with a painted steel cap."""
    along = abs(x1 - x0) > abs(y1 - y0); L = abs(x1 - x0) + abs(y1 - y0); n = max(1, round(L / 1.5))
    for i in range(n):
        t = (i + 0.5) / n; cx, cy = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t; l = L / n - 0.03; h = HIGH + rng.uniform(-0.01, 0.01)
        s = lambda a, b: (a, b) if along else (b, a)
        m.add(box(cx, cy, 0, *s(l, W - 0.03), h), "concrete", 0.018)
        m.add(box(cx, cy, h, *s(l + 0.02, 0.33), 0.045), "paint", 0.012)
        for k in (-1, 1):
            for e in (-0.42, 0, 0.42): u, v = s(e * l, k * 0.125); m.add(dome(cx + u, cy + v, h + 0.044, 0.018, 0.016, 8, 3), "steel")

def cell(left):
    m = Model("cell"); rng = random.Random(12); g = -1 if left else 1
    m.add(box(0, 0, -0.10, 2 * X, 2 * Y, 0.06), "grille")
    xs, ys = (-X, -2, 0, 2, X), (-Y, -1.5, 1.5, Y)  # floor slabs with open joints
    for x0, x1 in zip(xs, xs[1:]):
        for y0, y1 in zip(ys, ys[1:]): m.add(box((x0 + x1) / 2, (y0 + y1) / 2, -0.05, x1 - x0 - 0.03, y1 - y0 - 0.03, 0.05), "yard", 0.006)
    for x, y, a, n, w in ((-3.6, 1.2, -0.5, 16, 0.019), (3.4, -2.6, 2.3, 14, 0.018), (0.6, 2.7, -1.9, 9, 0.015), (-1.4, -2.2, 0.4, 8, 0.014)): crack(m, rng, x, y, a, n, w)
    # a worn line along the walls, a flush drain
    for s in (1, -1):
        m.add(box(0, s * 2.45, -0.02, 6.9, 0.09, 0.0215), "line")
        if s != g: m.add(box(s * 3.45, 0, -0.02, 0.09, 4.9, 0.0215), "line")
        else: m.both(lambda q: box(s * 3.45, q * 2.0, -0.02, 0.09, 0.9, 0.0215), "line")
    dx, dy = -0.9 * g, -0.55
    m.add(box(dx, dy, -0.02, 0.46, 0.46, 0.022), "steel", 0.004)
    for k in range(6): m.add(box(dx, dy - 0.16 + k * 0.064, -0.01, 0.36, 0.030, 0.0135), "grille")
    # walls: top, the closed side, the gate side in two halves, the bottom one thinner with a bench in front of it, in the sun
    wall(m, -X + W, Y - W / 2, X - W, Y - W / 2, rng); wall(m, -g * (X - W / 2), -Y + W, -g * (X - W / 2), Y - W, rng)
    for s in (1, -1): wall(m, g * (X - W / 2), s * 1.62, g * (X - W / 2), s * (Y - W), rng)
    wall(m, -X + W, -Y + W / 2, -1.6, -Y + W / 2, rng); wall(m, 1.6, -Y + W / 2, X - W, -Y + W / 2, rng)
    for k in (-0.8, 0.8): m.add(box(k, -Y + 0.12, 0, 1.57, 0.21, HIGH), "concrete", 0.016); m.add(box(k, -Y + 0.12, HIGH, 1.59, 0.17, 0.045), "paint", 0.012)
    for k in range(2): m.add(box(0, -3.215 + k * 0.105, 0.20, 2.7, 0.088, 0.03), "wood", 0.008)
    for x in (-1.15, 0, 1.15): m.add(box(x, -3.16, 0, 0.06, 0.20, 0.20), "steel", 0.006)
    # corner posts with unlit lamps, gate posts, the gate's rail in the ground
    for sx in (1, -1):
        for sy in (1, -1):
            x, y = sx * (X - W / 2), sy * (Y - W / 2); m.add(box(x, y, 0, W, W, 0.86), "concrete", 0.025); m.add(box(x, y, 0.86, 0.40, 0.40, 0.04), "paint", 0.014)
            m.add(disc(x, y, 0.90, 0.105, 0.05, 20), "steel", 0.008); m.add(dome(x, y, 0.945, 0.075, 0.055, 18, 5), "glass")
            for k in range(3): a = k * math.pi / 3; m.add(rod((x - 0.09 * math.cos(a), y - 0.09 * math.sin(a), 1.0), (x + 0.09 * math.cos(a), y + 0.09 * math.sin(a), 1.0), 0.008, 6), "steel")
    for s in (1, -1): m.add(box(g * (X - W / 2), s * 1.56, 0, W, 0.12, 0.80), "steel", 0.012)
    m.add(box(g * (X - W / 2) - 0.08, 0, -0.03, 0.10, 3.0, 0.034), "dark"); m.both(lambda s: box(g * (X - W / 2) - 0.08 + s * 0.06, 0, -0.03, 0.02, 3.0, 0.040), "steel")
    return m.done()

def gate():
    """A 3 tile leaf: a painted top rail over steel uprights. It slides up the screen into the wall."""
    m = Model("gate"); z = 0.40
    m.add(box(-0.08, 0, 0.03, 0.07, 2.98, 0.33), "dark", 0.008)
    for i in range(5): m.add(box(-0.08, -1.2 + 0.6 * i, 0.34, 0.20, 0.575, 0.09), ("paint", "dark")[i % 2], 0.014)
    for k in range(11): m.add(box(-0.08, -1.40 + k * 0.28, 0.05, 0.25, 0.05, 0.36), "dark", 0.008)
    for y in (-0.9, -0.3, 0.3, 0.9): m.add(box(-0.08, y, 0.05, 0.27, 0.07, 0.40), "gun", 0.01)
    m.add(box(-0.08, -1.36, 0.42, 0.10, 0.16, 0.05), "gun", 0.01)  # lock
    ob = m.done()
    for i in range(6): t = i / 5; ob.location.y = 2.88 * t * t * (3 - 2 * t); shoot(f"cell-gate.{i:02d}", 32, 192)

if __name__ == "__main__":
    want = sys.argv[sys.argv.index("--") + 1:] or ["cell", "gate"]
    if "cell" in want:
        for i in (0, 1): setup(int(os.environ.get("SPP", 48))); cell(i == 1); shoot(f"cell.{i:02d}", 640, 512)
    if "gate" in want: setup(48); gate()
