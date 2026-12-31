"""The burnt-out tank: the same parts, black and rust, turret torn off its ring and lying askew, one track off."""
import random
import tank
from bakekit import *

BURN = {"paint": "burnt", "steel": "burnt", "gun": "burnt", "dark": "burnt", "slat": "rust", "canvas": "ash", "wood": "burnt", "glass": "grille", "scope": "grille", "track": "rust", "rubber": "burnt"}
class Burnt(Model):
    """A model whose every material is burnt; `bend` shakes the corners of its plates, `drop` leaves some out."""
    xf = None; bend = 0.0; drop = 0.0; rng = random.Random(4); under = ()
    def add(self, bm, mat, bevel=0.0, seg=2, xf=None, smooth=False):
        q = [v.co for v in bm.verts]; big = max((max(c[i] for c in q) - min(c[i] for c in q)) for i in (0, 1))
        if big < 0.3 and self.rng.random() < self.drop: bm.free(); return
        if bevel: bev(bm, bevel, 1)
        if xf is not None: bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        if self.bend and big > 0.15:
            a, b, c = (self.rng.uniform(-1, 1) * self.bend for _ in range(3))
            for v in bm.verts: v.co.z += a * v.co.x * 0.4 + b * v.co.y * 0.4 + c * 0.3
        if self.xf is not None: bmesh.ops.transform(bm, matrix=self.xf, verts=bm.verts)
        Model.add(self, bm, BURN.get(mat, mat))

def bake():
    m = Burnt("wreck"); m.bend = 0.10; m.drop = 0.30
    keep = tank.Model; tank.Model = lambda name: m; real, m.done = m.done, lambda: None
    tank.hull(); tank.Model = keep; m.done = real
    # the empty ring: a black hole with a torn rim
    m.bend = m.drop = 0; m.add(disc(-0.10, 0, 0.44, 0.36, 0.045, 32), "grille")
    for k in range(17):
        a = k * 2 * math.pi / 17 + m.rng.uniform(-0.1, 0.1); r = 0.385
        m.add(box(0, 0, 0, 0.09, 0.10, 0.03, inset=0.01), "steel", xf=Matrix.Translation((-0.10 + r * math.cos(a), r * math.sin(a), 0.46)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(m.rng.uniform(-0.7, 0.3), 4, "Y"))
    # one track still on, the other run off its wheels and lying in a curve beside the tank
    m.xf = Matrix.Translation((0, 0.597, 0)); tank.track(m, 0.07, d="burnt"); m.xf = None
    for x in (-0.72, -0.43, -0.14, 0.15, 0.44, 0.72): m.add(rod((x, -0.50, 0.17), (x, -0.74, 0.17), 0.13, 20), "rubber"); m.add(rod((x, -0.70, 0.17), (x, -0.76, 0.17), 0.05, 12), "steel")
    x, y, a = -0.80, -0.86, 0.10
    for k in range(9):
        X = Matrix.Translation((x, y, 0.03 + 0.012 * (k % 2))) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(m.rng.uniform(-0.12, 0.12), 4, "X")
        m.add(box(0, 0, 0, 0.19, 0.36, 0.03), "track", 0.005, xf=X); m.add(box(0, 0, 0.03, 0.045, 0.34, 0.025, inset=0.006), "track", xf=X)
        x += 0.215 * math.cos(a); y += 0.215 * math.sin(a); a += (0.02, -0.10, -0.16, -0.05, 0.12, 0.2, 0.1, -0.15, 0)[k]
    # the turret, thrown off its ring: turned, tilted, its gun pointing at the ground
    m.xf = Matrix.Translation((-0.16, 0.20, 0.07)) @ Matrix.Rotation(math.radians(128), 4, "Z") @ Matrix.Rotation(0.20, 4, "Y") @ Matrix.Rotation(-0.13, 4, "X")
    tank.head(m, burnt=True)
    m.xf = m.xf @ Matrix.Translation((0, 0, 0)); 
    m.add(rod((0.40, 0, 0.60), (0.98, 0.02, 0.60), 4.5 / 64, 20), "gun"); m.add(tube((0.98, 0.02, 0.60), (1.03, 0.03, 0.58), 0.088, 0.045, 16), "gun")
    m.xf = None
    # torn plates and scrap
    for k in range(9):
        a = m.rng.uniform(0, 6.3); r = m.rng.uniform(0.95, 1.12)
        if abs(r * math.sin(a)) > 0.95 and math.sin(a) < 0: continue
        m.add(box(0, 0, 0, m.rng.uniform(0.05, 0.14), m.rng.uniform(0.05, 0.10), 0.02), "steel", xf=Matrix.Translation((r * math.cos(a), 0.8 * r * math.sin(a), 0.02)) @ Matrix.Rotation(a * 3, 4, "Z") @ Matrix.Rotation(0.3, 4, "X"))
    headings("tank-wreck", m.done(), 8, 192, 192, passes=("base",))
