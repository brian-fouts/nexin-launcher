"""The turning orb, the carried orb, the rocket in flight and the pointers' plaque. Our own designs; run with city_bake.sh:
city_bake.sh <raw folder> "orbs.py [draft] orb carried rocket plaque". Then orbs_pack.py."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import citykit
from citykit import *
from city_items import cut4, rocket
FRAMES = 12
citykit.LIT.clear(); citykit.LIT.add("cold")  # .lit.png shows the light in the seams

def ball(m, at, R, step, wide=0.036, lean=(0.40, -0.40)):
    """A ball of heavy plates in belts that turn against each other, cold light in the seams. Its axis leans, so it is seen as a
    ball and not as a wheel. Eight plates a belt: after 45 degrees it looks the same again, so a loop is one plate's way."""
    old = m.xf; X = Matrix.Translation((0, 0, at)) @ Matrix.Rotation(lean[1], 4, "Y") @ Matrix.Rotation(lean[0], 4, "X"); m.xf = X if old is None else old @ X
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=28, radius=R * 0.96); m.add(bm, "cold", smooth=True)
    turn = step * math.pi / 4; belts = ((-62, -20, turn + 0.2), (-20, 24, -turn), (24, 62, turn + 0.39))
    P = lambda t, a: R * Vector((math.cos(t) * math.cos(a), math.cos(t) * math.sin(a), math.sin(t)))
    for t0, t1, way in belts:
        t0, t1 = math.radians(t0) + wide, math.radians(t1) - wide; cut = wide / math.cos((t0 + t1) / 2)
        for k in range(8):
            a0, a1 = way + k * math.pi / 4 + cut, way + (k + 1) * math.pi / 4 - cut; N = 7; bm = bmesh.new()
            g = [[bm.verts.new(P(t0 + (t1 - t0) * i / N, a0 + (a1 - a0) * j / N)) for j in range(N + 1)] for i in range(N + 1)]
            for u in range(N):
                for v in range(N): bm.faces.new((g[u][v], g[u][v + 1], g[u + 1][v + 1], g[u + 1][v]))
            m.add(bm, "hull", smooth=True)
            for t in (t0 + 0.09, t1 - 0.09):
                for a in (a0 + 0.12, a1 - 0.12): q = P(t, a); m.add(dome(q.x, q.y, q.z - 0.01, 0.024, 0.03, 8, 3), "tin")
    z = R * math.sin(math.radians(62)); m.add(dome(0, 0, z, R * 0.43, R * 0.11, 36, 6), "hull", smooth=True); m.add(tube((0, 0, z + 0.05), (0, 0, z + R * 0.135), R * 0.17, R * 0.10, 28), "tin", 0.004)
    m.xf = old

def orb(m, step):
    """In its cradle: a steel ring on a plinth, four ochre claws."""
    m.add(prism(cut4(0.84, 0.30), 0, 0.10), "dark", 0.02); m.add(tube((0, 0, 0.08), (0, 0, 0.26), 0.76, 0.55, 48), "gun", 0.02)
    ball(m, 0.60, 0.64, step)
    for k in range(4):
        with m.at(turn=k * math.pi / 2 + math.pi / 4): m.add(box(0.80, 0, 0.08, 0.24, 0.20, 0.50), "ochre", 0.02); m.add(box(0.68, 0, 0.54, 0.16, 0.13, 0.09), "gun", 0.015); m.bolts([(0.84, -0.05), (0.84, 0.05)], 0.58, 0.02)

def carried(m, step):
    """Strapped to a tank's rear deck: a low ring, two steel bands over the sides."""
    m.add(tube((0, 0, 0.0), (0, 0, 0.16), 0.74, 0.55, 48), "gun", 0.02)
    for s in (1, -1): m.add(box(0, s * 0.80, 0.0, 0.34, 0.20, 0.36), "ochre", 0.02); m.add(box(0, s * 0.70, 0.34, 0.20, 0.16, 0.08), "gun", 0.012); m.bolts([(-0.10, s * 0.84), (0.10, s * 0.84)], 0.36, 0.02)
    for s in (1, -1): m.add(box(s * 0.76, 0, 0.0, 0.14, 0.40, 0.22), "dark", 0.012)
    ball(m, 0.55, 0.64, step, lean=(0.0, 0.5))

def plaque(m):
    """The HUD's forged iron plaque with its tip to the right: a plate with a bevelled rim and three rivets, enamel sunk in the middle."""
    h = 0.385; P = [(0.66, 0), (0.27, h), (-0.29, h), (-h, 0.29), (-h, -0.29), (-0.29, -h), (0.27, -h)]
    m.add(prism(P, 0, 0.05), "scope"); m.add(prism(offset(P, -0.018), 0.04, 0.10), "ironlight"); m.add(prism(offset(P, -0.052), 0.09, 0.105), "iron")
    m.add(tube((0, 0, 0.10), (0, 0, 0.130), 0.325, 0.290, 64), "ironlight", 0.004); m.add(disc(0, 0, 0.105, 0.298, 0.004, 64), "scope"); m.add(disc(0, 0, 0.108, 0.284, 0.006, 64), "paint-cloth")
    m.add(prism([(0.375, -0.150), (0.545, 0), (0.375, 0.150), (0.405, 0)], 0.10, 0.118), "paint-cloth"); m.bolts([(-0.285, 0.285), (-0.285, -0.285)], 0.10, 0.028, "ironlight")  # a wedge of enamel in the tip, so the way it points is seen
MATS["hull"] = ("#6a6d72", "Metal032", 0.5, 0.35, 0.8); MATS["iron"] = ("#45484c", "Metal032", 0.4, 0.0, 0.75); MATS["ironlight"] = ("#85888c", "Metal032", 0.3, 0.0, 0.75)

if __name__ == "__main__":
    want = sys.argv[sys.argv.index("--") + 1:]; draft = "draft" in want; spp = 24 if draft else 128; steps = (0, 5) if draft else range(FRAMES)
    for w in want:
        if w in ("orb", "carried"):
            for i in steps:
                setup(spp); m = City(w); n = 96 if w == "orb" else 64
                with m.at(scale=0.60 if w == "orb" else 0.52): (orb if w == "orb" else carried)(m, i / FRAMES)
                m.done(); shoot(f"{w}.{i:02d}", n, n, top=w == "carried", passes=("base",)); extra(f"{w}.{i:02d}", n, n)
        if w == "rocket":
            setup(spp); m = City("r"); keep = m.add; m.add = lambda bm, mat, *a, **k: None if mat == "wood" else keep(bm, mat, *a, **k)  # without its two blocks
            with m.at(scale=0.30): rocket(m)
            m.done(); shoot("rocket", 64, 20, top=True, passes=("base",))
        if w == "plaque": setup(spp * 2); m = City("p"); plaque(m); m.done(); shoot("plaque", 72, 56, centre=(8 / 64, 0), top=True)
