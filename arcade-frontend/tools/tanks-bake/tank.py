"""The tank: hull, turret, barrel and track as separate pictures. Our own design, built here from nothing.
blender -b --factory-startup -P tank.py [-- hull turret barrel track wreck]   (see bake.sh)"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bakekit import *

def sheet(pts, thick=0.03):
    """A flat plate through 3D corner points (seen from above, counter-clockwise), with thickness downwards."""
    bm = bmesh.new(); a = [bm.verts.new(p) for p in pts]; b = [bm.verts.new((p[0], p[1], p[2] - thick)) for p in pts]; n = len(pts)
    bm.faces.new(a); bm.faces.new(b[::-1])
    for i in range(n): bm.faces.new((b[i], b[(i + 1) % n], a[(i + 1) % n], a[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm

NOSE = 0.97
slope = lambda x: 0.45 - 0.27 * max(0.0, x - 0.33) / (NOSE - 0.33)  # height of the front plate
side = lambda x: 0.755 - 0.225 * max(0.0, x - 0.33) / (NOSE - 0.33)  # half width there: 70% at the nose
lean = lambda x, y: Matrix.Translation((x, y, slope(x))) @ Matrix.Rotation(math.atan2(0.27, NOSE - 0.33), 4, "Y")

def hull():
    m = Model("hull"); g = 0.006
    m.add(prism(mirror([(0.90, 0.5), (0.33, 0.70), (-0.95, 0.70)]), 0.12, 0.16), "dark")
    m.add(prism(mirror([(0.31, 0.72), (-0.95, 0.72)]), 0.16, 0.36), "dark")
    # deck, in two plates with the turret ring's collar
    m.add(box(-0.112, 0, 0.30, 0.875, 1.02, 0.15), "paint", 0.012)
    m.add(tube((-0.10, 0, 0.44), (-0.10, 0, 0.465), 0.43, 0.36, 48), "steel", 0.004)
    m.bolts([(-0.10 + 0.395 * math.cos(a * math.pi / 12), 0.395 * math.sin(a * math.pi / 12)) for a in range(24)], 0.463, 0.011)
    # fenders in three lengths
    for x0, x1 in ((0.03, 0.325), (-0.29, 0.02), (-0.548, -0.30)):
        m.both(lambda s: box((x0 + x1) / 2, s * 0.6375, 0.34, x1 - x0 - g, 0.225, 0.065), "paint", 0.01)
    m.both(lambda s: rod((-0.96, s * 0.752, 0.36), (0.32, s * 0.752, 0.36), 0.009, 6), "paint")
    # the sloped front: middle plate, two cheeks, lower lip
    for a, b in ((-0.27, 0.27),):
        m.add(sheet([(0.335, a, slope(0.335)), (NOSE, a * 0.93, slope(NOSE)), (NOSE, b * 0.93, slope(NOSE)), (0.335, b, slope(0.335))]), "paint", 0.009)
    m.both(lambda s: sheet([(0.335, s * 0.282, slope(0.335)), (NOSE, s * 0.262, slope(NOSE)), (NOSE, s * side(NOSE), slope(NOSE) - 0.02), (0.335, s * 0.75, slope(0.335) - 0.05)][::s]), "paint", 0.009)
    m.add(box(NOSE + 0.005, 0, 0.10, 0.03, 1.02, 0.085), "paint", 0.008)
    # splash board: a low V that points forward, and a second weld line of spare links on the nose
    m.both(lambda s: rod((0.70, 0, slope(0.70) + 0.012), (0.50, s * 0.46, slope(0.50) + 0.004), 0.017, 6), "paint")
    for k in range(5): m.add(box(0, (k - 2) * 0.10, -0.004, 0.075, 0.088, 0.022), "paint", 0.006, xf=lean(0.88, 0))
    m.add(box(0, 0, 0, 0.018, 0.53, 0.026), "steel", 0.004, xf=lean(0.88, 0))
    # driver's hatch with two periscopes
    m.add(disc(0, 0, 0, 0.088, 0.020, 24), "paint", 0.006, xf=lean(0.445, 0.14)); m.add(box(0, 0, 0.02, 0.018, 0.08, 0.010), "steel", 0.003, xf=lean(0.445, 0.14))
    m.both(lambda s: box(0.29, 0.14 + s * 0.05, 0.45, 0.035, 0.06, 0.022), "dark", 0.004); m.both(lambda s: box(0.308, 0.14 + s * 0.05, 0.452, 0.012, 0.045, 0.014), "scope")
    # headlights in guards, tow hooks
    for s in (1, -1):
        X = lean(0.80, s * 0.445)
        m.add(disc(0, 0, 0, 0.040, 0.035, 16), "steel", 0.005, xf=X); m.add(disc(0, 0, 0.03, 0.029, 0.010, 16), "glass", 0.003, xf=X)
        m.add(rod((-0.055, 0.052, 0.05), (0.055, 0.052, 0.05), 0.007, 6), "steel", xf=X); m.add(rod((-0.055, -0.052, 0.05), (0.055, -0.052, 0.05), 0.007, 6), "steel", xf=X)
        H = [Vector((0.98 + 0.045 * math.sin(t), s * 0.36 + 0.04 * math.cos(t), 0.16)) for t in [k * math.pi / 6 for k in range(7)]]
        for a, b in zip(H, H[1:]): m.add(rod(a, b, 0.014, 6), "steel")
    for s in (1, -1):
        for x in (0.40, 0.52, 0.64, 0.74, 0.92): m.add(dome(0, 0, 0, 0.012, 0.011, 8, 3), "steel", xf=lean(x, s * (side(x) - 0.04)) @ Matrix.Translation((0, 0, -0.045 * (abs(side(x) - 0.04) - 0.27) / 0.48)))
    m.bolts([(x, s * 0.49) for s in (1, -1) for x in (-0.44, -0.28, 0.10, 0.28)], 0.45, 0.012)
    # the rear fifth: dark grilles in a steel frame, two exhausts
    m.add(box(-0.76, 0, 0.30, 0.40, 1.50, 0.075), "grille")
    for y0, y1 in ((-0.50, -0.02), (0.02, 0.50)):
        for k in range(8): m.add(box(-0.605 - k * 0.043, (y0 + y1) / 2, 0.375, 0.021, y1 - y0 - 0.02, 0.035, inset=0.004), "slat", 0.003)
    for x in (-0.570, -0.947): m.add(box(x, 0, 0.36, 0.026, 1.06, 0.075), "dark", 0.006)
    m.add(box(-0.758, 0, 0.36, 0.38, 0.028, 0.075), "dark", 0.006); m.both(lambda s: box(-0.758, s * 0.515, 0.36, 0.38, 0.028, 0.075), "dark", 0.006)
    for s in (1, -1):
        m.add(rod((-0.64, s * 0.635, 0.40), (-0.90, s * 0.635, 0.40), 0.058, 16), "rust"); m.add(tube((-0.88, s * 0.635, 0.40), (-0.985, s * 0.635, 0.40), 0.044, 0.032, 16), "burnt")
        for x in (-0.80,): m.add(rod((x - 0.01, s * 0.635, 0.40), (x + 0.01, s * 0.635, 0.40), 0.064, 16), "slat")
        m.add(box(-0.655, s * 0.638, 0.34, 0.20, 0.222, 0.125, inset=0.02), "paint", 0.012)  # armoured cover over its front half
        m.bolts([(x, s * y) for x in (-0.60, -0.71) for y in (0.575, 0.70)], 0.463, 0.011)
    # stowage on the fenders: a painted box, a jerry can, a rolled tarp; shovel; tow cable
    m.add(box(0.16, 0.645, 0.405, 0.25, 0.17, 0.085), "paint", 0.012); m.add(box(0.16, 0.645, 0.488, 0.018, 0.176, 0.008), "steel", 0.002); m.both(lambda s: box(0.16 + s * 0.08, 0.735, 0.44, 0.03, 0.012, 0.03), "steel", 0.003)
    m.add(box(-0.40, 0.65, 0.405, 0.13, 0.15, 0.085), "paint", 0.014); m.both(lambda s: rod((-0.45, 0.65 + s * 0.05, 0.492), (-0.35, 0.65 - s * 0.05, 0.492), 0.007, 6), "steel")
    m.add(rod((-0.44, -0.665, 0.445), (-0.25, -0.665, 0.445), 0.042, 14), "canvas"); m.both(lambda s: rod((-0.345 + s * 0.05 - 0.007, -0.665, 0.445), (-0.345 + s * 0.05 + 0.007, -0.665, 0.445), 0.046, 14), "dark")
    m.add(rod((-0.17, -0.70, 0.42), (0.16, -0.70, 0.42), 0.012, 8), "wood"); m.add(box(0.215, -0.70, 0.407, 0.12, 0.075, 0.014), "steel", 0.006)
    pts = [(-0.27 + 0.60 * t, -0.585 + 0.022 * math.sin(t * 9), 0.417) for t in [k / 24 for k in range(25)]]
    for a, b in zip(pts, pts[1:]): m.add(rod(a, b, 0.011, 6), "steel")
    m.add(tube((-0.30, -0.585, 0.41), (-0.30, -0.585, 0.425), 0.030, 0.016, 14), "steel"); m.add(tube((0.335, -0.575, 0.405), (0.335, -0.575, 0.42), 0.030, 0.016, 14), "steel")
    return m.done()

def head(m, z=0.0, burnt=False):
    P = "burnt" if burnt else "paint"; S = "burnt" if burnt else "steel"
    low = mirror([(0.47, 0.17), (0.36, 0.31), (0.12, 0.425), (-0.20, 0.475), (-0.42, 0.43), (-0.52, 0.30)])
    top = mirror([(0.355, 0.12), (0.27, 0.215), (0.08, 0.305), (-0.20, 0.35), (-0.375, 0.315), (-0.445, 0.225)])
    m.add(disc(0, 0, 0.462, 0.375, 0.05, 40), "dark" if not burnt else S)
    m.add(prism(offset(low, -0.035), 0.50, 0.56, top=low), P); m.add(prism(low, 0.56, 0.63, top=offset(low, -0.012)), P, 0.008)
    m.add(prism(offset(low, -0.012), 0.63, 0.75, top=top), P, 0.012)
    # hatch, off the centre line, with its ring, handle and periscope
    hx, hy = 0.145, 0.135
    m.add(disc(hx, hy, 0.745, 0.125, 0.018, 28), S, 0.004); m.add(disc(hx, hy, 0.755, 0.105, 0.030, 28, r2=0.098), P, 0.006)
    m.add(rod((hx - 0.04, hy + 0.03, 0.797), (hx + 0.04, hy + 0.03, 0.797), 0.009, 6), S); m.both(lambda s: box(hx - 0.115, hy + s * 0.045, 0.75, 0.035, 0.03, 0.03), "dark" if not burnt else S, 0.004)
    # gun sight, vent, bolts, lifting eyes, smoke pots, rear bin, aerial foot
    m.add(box(0.20, -0.125, 0.745, 0.125, 0.085, 0.045), S, 0.008); m.add(box(0.266, -0.125, 0.755, 0.012, 0.06, 0.026), "scope")
    m.add(disc(0.045, -0.185, 0.745, 0.045, 0.022, 18, r2=0.036), S, 0.004)
    m.bolts([(0.36 * math.cos(a) - 0.05, 0.30 * math.sin(a)) for a in (2.0, 2.5, -2.0, -2.5, 1.2, -1.2, -0.7)], 0.748, 0.011, S)
    for s in (1, -1):
        for k in range(3):
            a = Vector((0.13 + 0.062 * k, s * (0.405 - 0.045 * k), 0.655)); m.add(tube(a, a + Vector((0.055, s * 0.035, 0.02)), 0.021, 0.014, 10), S)
        for x in (-0.36, 0.24): m.add(rod((x - 0.022, s * (0.40 if x < 0 else 0.315), 0.68), (x + 0.022, s * (0.40 if x < 0 else 0.315), 0.68), 0.010, 6), S)
    m.add(box(-0.505, 0, 0.55, 0.075, 0.42, 0.10), P, 0.012); m.both(lambda s: box(-0.505, s * 0.11, 0.65, 0.08, 0.018, 0.006), S)
    m.add(disc(-0.40, -0.30, 0.66, 0.022, 0.05, 12), S, 0.004)
    # mantlet
    m.add(prism([(0.40, -0.15), (0.53, -0.10), (0.53, 0.10), (0.40, 0.15)], 0.53, 0.70, inset=0.02), P, 0.012)
    m.both(lambda s: box(0.40, s * 0.115, 0.69, 0.05, 0.03, 0.02), S, 0.004)

def turret():
    m = Model("turret"); head(m); return m.done()

def barrel(m, burnt=False, z=0.62):
    G, P, D = ("burnt",) * 3 if burnt else ("gun", "paint", "dark")
    r = 4.5 / 64
    m.add(rod((0.0, 0, z), (1.25, 0, z), r, 24), G, smooth=True)
    m.add(rod((0.60, 0, z), (0.94, 0, z), r + 0.013, 24), P, 0.006)
    for x in (0.598, 0.942, 0.77): m.add(rod((x - 0.011, 0, z), (x + 0.011, 0, z), r + 0.018, 24), G, 0.004)
    m.add(rod((1.205, 0, z), (1.235, 0, z), r + 0.012, 24), G, 0.005)
    m.add(tube((1.235, 0, z), (1.404, 0, z), 0.100, 0.055, 24), D, 0.007)
    for x in (1.285, 1.345): m.both(lambda s: box(x, s * 0.058, z + 0.045, 0.026, 0.075, 0.06), "grille")

LINK, TW, TR = 0.25, 0.40, 0.17  # a link; the track's width; the radius of its ends
def track(m, shift, sag=0.0, a="track", d="rubber"):
    """The upper run of one track, middle at 0,0: plates along a line that bends down at both ends."""
    flat = 1.0 - TR
    def at(s):  # place and tilt after s tiles along the run, from the middle
        if abs(s) <= flat: return Matrix.Translation((s, 0, 0.36))
        t = min((abs(s) - flat) / TR, 1.5) * (1 if s > 0 else -1)
        return Matrix.Translation(((1 if s > 0 else -1) * flat + TR * math.sin(t), 0, 0.36 - TR + TR * math.cos(t))) @ Matrix.Rotation(t, 4, "Y")
    m.add(box(0, 0, 0.10, 1.80, TW - 0.05, 0.235), "grille" if d == "rubber" else d)
    k = -5
    while k * LINK / 1 + shift < 1.35:
        s = k * LINK + shift; k += 1
        if s < -1.1 - LINK or s > 1.1: continue
        for j in (0,):
            X = at(s)
            if abs(s) > flat + TR * 1.5: continue
            m.add(box(0, 0, -0.030, 0.205, TW, 0.030), a, 0.006, xf=X)            # plate
            m.add(box(0.0, 0, 0, 0.045, TW - 0.02, 0.028, inset=0.006), a, 0.005, xf=X)     # its bar
            for y in (-0.10, 0.10): m.add(box(-0.065, y, 0, 0.055, 0.135, 0.012), d, 0.006, xf=X)  # rubber pads
            m.both(lambda q: rod((0.118, q * 0.165, -0.012), (0.118, q * 0.115, -0.012), 0.017, 8), a, xf=at(s))  # pins
            m.add(rod((0.118, -0.05, -0.012), (0.118, 0.05, -0.012), 0.017, 8), a, xf=X)

def tracks():
    for i in range(4):
        m = Model(f"track{i}"); track(m, -i * LINK / 4); o = m.done(); shoot(f"tank-track.{i:02d}", 128, 26, top=True, passes=("base",)); o.hide_render = True
    for i in range(8):  # the blurred frame: eight more steps, averaged by pack.py
        m = Model(f"trackb{i}"); track(m, -i * LINK / 8); o = m.done(); shoot(f"tank-trackblur.{i:02d}", 128, 26, top=True, passes=("base",)); o.hide_render = True

if __name__ == "__main__":
    want = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["hull", "turret", "barrel", "track"]
    n = 32
    if "test" in want: want.remove("test"); n = 4
    for w in want:
        setup(int(os.environ.get("SPP", 40)))
        if w == "hull": headings("tank-hull", hull(), n, 176, 176)
        if w == "turret": headings("tank-turret", turret(), n, 112, 112)
        if w == "barrel":
            m = Model("barrel"); barrel(m); m.done(); shoot("tank-barrel.00", 90, 16, centre=(45 / 64, 0), top=True)
        if w == "track": tracks()
        if w == "wreck": import wreck; wreck.bake()
