"""The holding cell's parts: worn walls and cracks for the yard inside the command centre (city.py), and its gate: two leaves
that slide apart, 2 tiles wide, onto the bay.   blender -b --factory-startup -P cell.py   (see bake.sh)"""
import os, sys, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bakekit import *

W, HIGH = 0.5, 0.74  # the walls' thickness and height
def crack(m, rng, x, y, a, n, w, X=1.5, Y=1.5):
    """A crack in a yard of 2X by 2Y tiles."""
    for _ in range(n):
        q = rng.uniform(0.08, 0.2); x2, y2 = x + q * math.cos(a), y + q * math.sin(a)
        if abs(x2) > X - 0.05 or abs(y2) > Y - 0.05: return
        m.add(box((x + x2) / 2, (y + y2) / 2, -0.02, q * 1.08, w, 0.0212, rot=a), "crack")
        if rng.random() < 0.10 and n > 8: crack(m, rng, x2, y2, a + rng.choice((-1, 1)) * rng.uniform(0.6, 1.1), n // 2, w * 0.7, X, Y)
        x, y, a, w = x2, y2, a + rng.uniform(-0.5, 0.5), w * 0.965

def wall(m, x0, y0, x1, y1, rng, cap=0.33):
    """A straight run of concrete slabs with a painted steel cap."""
    along = abs(x1 - x0) > abs(y1 - y0); L = abs(x1 - x0) + abs(y1 - y0); n = max(1, round(L / 1.5))
    for i in range(n):
        t = (i + 0.5) / n; cx, cy = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t; l = L / n - 0.03; h = HIGH + rng.uniform(-0.01, 0.01)
        s = lambda a, b: (a, b) if along else (b, a)
        m.add(box(cx, cy, 0, *s(l, W - 0.03), h), "concrete", 0.018)
        m.add(box(cx, cy, h, *s(l + 0.02, cap), 0.045), "paint", 0.012)
        for k in (-1, 1):
            for e in (-0.42, 0, 0.42): u, v = s(e * l, k * 0.125); m.add(dome(cx + u, cy + v, h + 0.044, 0.018, 0.016, 8, 3), "steel")

def gate():
    """Two 1 tile leaves, bars under a painted rail; they slide left and right into the wall."""
    m = {}
    for s in (-1, 1):
        q = m[s] = Model(f"leaf{s}"); c = s * 0.5; z = 0.40
        q.add(box(c, 0, 0.03, 0.98, 0.07, 0.33), "dark", 0.008)
        for i in range(2): q.add(box(c + (i - 0.5) * 0.5, 0, 0.34, 0.475, 0.20, 0.09), "paint", 0.014)
        for k in range(4): q.add(box(c + (k - 1.5) * 0.25, 0, 0.05, 0.05, 0.27, 0.37), "dark", 0.008)
        for e in (-0.45, 0.45): q.add(box(c + e, 0, 0.05, 0.07, 0.28, 0.41), "gun", 0.01)
        q.add(box(s * 0.09, 0, 0.45, 0.10, 0.12, 0.04), "steel", 0.01)  # lock
        m[s] = q.done()
    for i in range(6):
        t = i / 5; e = 0.97 * t * t * (3 - 2 * t)
        for s in (-1, 1): m[s].location.x = s * e
        shoot(f"cell-gate.{i:02d}", 128, 32)

if __name__ == "__main__": setup(48); gate()
