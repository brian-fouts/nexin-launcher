"""The home dock: a C-shaped repair cradle of radius 90, open towards +x (the station), and the eight shield pylons that stand
on the protected ring (radius 250). One model for four teams: the paint masks carry each team's emblem on the big plate at the
back. The ship sits over the dark floor in the middle, so it reads in every paint.
Node in dock.glb: dock (cradle and pylons in one mesh, origin = the dock's middle)."""
import math
import bpy, bmesh
from kit import *
from station import greeble, pol, D

R, RING, FLOOR = 90, 250, 43
PLATE = (-64, 0)                    # the middle of the emblem plate
A0, A1 = D(52), D(308)              # the cradle's arc; the gap faces the station

def truss(p, a, b, w, z, n):
    """A flat lattice girder from a to b (2D), w wide, lying at height z."""
    ax, ay = a; bx, by = b; L = math.hypot(bx - ax, by - ay); ux, uy = (bx - ax) / L, (by - ay) / L; at = lambda t, s, h=0: (ax + ux * L * t - uy * s, ay + uy * L * t + ux * s, z + h)
    for s in (-w / 2, w / 2): p.add(rod(at(0, s), at(1, s), 1.15, 8), STEEL, 0)
    for i in range(n):
        s = w / 2 if i % 2 else -w / 2
        p.add(rod(at(i / n, s), at((i + 1) / n, -s), 0.75, 6), STEEL, 0); p.add(rod(at(i / n, -w / 2), at(i / n, w / 2), 0.7, 6), DARK, 0)

def crate(p, x, y, z, sx, sy, h, a, paint=False):
    p.add(box(x, y, z, sx, sy, h, a, inset=0.5), PAINT if paint else DARK, 0.45, tint=0.25)
    c, s = math.cos(a), math.sin(a)
    for t in (-0.28, 0.28): p.add(box(x + c * sx * t, y + s * sx * t, z + h - 0.2, 1.0, sy * 0.94, 0.8, a), STEEL, 0.2, lod="hi")
    p.add(box(x, y, z + h, sx * 0.3, sy * 0.3, 0.5, a), STEEL, 0.15, lod="hi")

def flood(p, r, a):
    """A floodlight mast leaning in over the floor: arm, housing, a lit pane."""
    x, y = pol(r, a); u, v = pol(r - 13, a)
    p.add(disc(x, y, 12, 3.4, 3.5, 12, 2.6), DARK, 0.4); p.add(rod((x, y, 15), (u, v, 22), 1.0, 8), STEEL, 0)
    p.add(box(u, v, 20.5, 4.4, 9.5, 3.2, a, inset=0.5), DARK, 0.4)
    for t in (-2.4, 2.4): p.add(box(u - math.sin(a) * t, v + math.cos(a) * t, 23.6, 2.6, 3.6, 0.5, a), WINDOW, 0, tint=0, lod="hi")

def cradle(p):
    rng = random.Random(21); n = 9
    # the ring: a dark keel, then armour in plates with a real gap between each two; the back is one wide painted plate
    p.add(sector(60, R - 2, A0, A1, 2, 6, 0.5), DARK, 0.6, tint=0)
    for i in range(n):
        s0, s1 = A0 + (A1 - A0) * i / n + D(0.6), A0 + (A1 - A0) * (i + 1) / n - D(0.6); mid = (s0 + s1) / 2
        if i in (3, 4, 5): continue
        dz = rng.choice((0, 0.6, -0.5))
        p.add(sector(61, 76, s0, s1, 5, 11.5 + dz, 0.9), DARK, 0.6, tint=0.22, cuts=[((0, 0), (-math.sin(mid), math.cos(mid)))] if i % 2 else [], gap=0.7)
        p.add(sector(77, 87, s0, s1, 5, 10.5, 0.8), PAINT if i in (0, 2, 6, 8) else STEEL, 0.6, tint=0.12)
        greeble(p, rng, 68.5, mid + D(5), 10, 11, 11.4 + dz, solid=False); greeble(p, rng, 68.5, mid - D(6), 9, 10, 11.4 + dz, solid=False)
        for k in (-1, 1):
            p.add(sector(88, R, mid + k * D(5.5) - D(3.6), mid + k * D(5.5) + D(3.6), 5, 9.4, 0.3), LAMP, 0.2, tint=0)
            p.rivets([pol(78.6, mid + k * D(10)), pol(85.4, mid + k * D(10))], 10.4, 0.6)
    for a in (A0, A1):  # the two ends: heavy steel cheeks with a lamp
        s = 1 if a == A0 else -1
        p.add(sector(58.5, R, min(a, a + s * D(4.5)), max(a, a + s * D(4.5)), 3, 13.5, 0.8), STEEL, 0.7, tint=0)
        p.add(turned(box(74, 0, 13.4, 20, 2.4, 1.0, inset=0.3), a + s * D(2.25)), LAMP, 0.2, tint=0, lod="hi")
    # the plate: painted, edged in steel, bolted down
    b0, b1 = A0 + (A1 - A0) * 3 / n + D(0.6), A0 + (A1 - A0) * 6 / n - D(0.6)
    out = [pol(R, b0 + (b1 - b0) * i / 18) for i in range(19)] + [(-41, -34), (-41, 34)]
    p.add(prism(out, 3, 10, 1.0), STEEL, 0.7, tint=0); p.add(prism(offset(out, -3.2), 9.5, 12.4, 0.9), PAINT, 0.6, tint=0.22, cuts=[((0, 20), (0, 1)), ((0, -20), (0, 1)), ((-79, 0), (1, 0))], gap=0.9)
    edge = offset(out, -6.0)
    for i in range(len(edge)):
        (x0, y0), (x1, y1) = edge[i - 1], edge[i]; m = max(1, round(math.hypot(x1 - x0, y1 - y0) / 9))
        p.rivets([(x0 + (x1 - x0) * k / m, y0 + (y1 - y0) * k / m) for k in range(m)], 12.2, 0.75)
    # the floor the ship hovers over: dark, segmented, with a slotted landing cross and small lit panes
    p.add(disc(0, 0, 0.5, FLOOR, 4, 48), DARK, 0.6, tint=0)
    p.add(ring(FLOOR - 4.5, FLOOR, 4, 7.6, 48), STEEL, 0.6, tint=0, lobevel=0)
    for i in range(8):
        a = D(45) * i; p.add(sector(16.5, 37, a + D(0.9), a + D(45) - D(0.9), 4, 7.0 + rng.choice((0, 0.5)), 0.8), DARK, 0.6, tint=0.2, cuts=[((0, 0), (-math.sin(a + D(22.5)), math.cos(a + D(22.5))))] if i % 2 else [], gap=0.6)
        for k in range(3): p.add(turned(box(22 + k * 5, 0, 7, 3, 5.6, 0.7, inset=0.2), a + D(22.5)), STEEL if (i + k) % 3 == 0 else DARK, 0.2, lod="hi")
        p.add(turned(box(39.6, 0, 7.4, 1.2, 4.4, 0.8), a + D(22.5)), WINDOW, 0, tint=0, lod="hi")
    p.add(disc(0, 0, 4, 15, 2.2, 32, 14), DARK, 0.5, tint=0); p.add(ring(9.5, 11.4, 6, 7.4, 32), STEEL, 0.4, lod="hi"); p.add(disc(0, 0, 6, 7, 0.5, 24), HOLE, 0, lod="hi")
    for i in range(6): p.add(turned(box(5, 0, 6.2, 8, 1.2, 1.0), i * D(60)), STEEL, 0.2, lod="hi")
    # what holds the floor in the ring: girders and hoses, open space between them
    for a in (D(74), D(112), D(248), D(286)): truss(p, pol(FLOOR - 1, a), pol(62, a), 7, 6, 3)
    for a, bend in ((D(92), 5), (D(268), -5), (D(128), 4), (D(232), -4)):
        A, B = pol(FLOOR - 2, a), pol(63, a); m = ((A[0] + B[0]) / 2 + bend, (A[1] + B[1]) / 2 + 1)
        p.add(rod((*A, 6), (*m, 5), 1.1, 8), DARK, 0); p.add(rod((*m, 5), (*B, 7), 1.1, 8), DARK, 0)
    p.add(prism([(-44, -26), (-38, -15), (-38, 15), (-44, 26)], 3, 8, 0.6), STEEL, 0.5, tint=0)
    # gantries: two girders reaching in over the floor's edge, each on a carriage with a cable drum
    for s in (1, -1):
        truss(p, (6, 72 * s), (6, 34 * s), 9, 15, 6)
        p.add(box(6, 68 * s, 11, 15, 12, 6, inset=0.8), STEEL, 0.6, tint=0.1); p.add(rod((0, 60 * s, 16.4), (12, 60 * s, 16.4), 3.2, 16), DARK, 0)
        p.add(box(6, 35 * s, 13, 12, 5.5, 5, inset=0.6), PAINT, 0.5, tint=0); p.add(box(6, 31.6 * s, 13.5, 7, 2.6, 3, inset=0.4), DARK, 0.3)
        p.add(box(6, 35 * s, 18, 6, 1.8, 0.8), LAMP, 0.1, tint=0, lod="hi")
    # one side carries the fuel tank, the other the crates
    t0, t1 = pol(74, D(103)), pol(74, D(133)); p.add(rod((*t0, 16), (*t1, 16), 7.2, 24), STEEL, 0.8, tint=0)
    for k in (0.0, 0.33, 0.67, 1.0):
        x, y = t0[0] + (t1[0] - t0[0]) * k, t0[1] + (t1[1] - t0[1]) * k; d = math.atan2(t1[1] - t0[1], t1[0] - t0[0])
        p.add(tube((x - math.cos(d) * 1.0, y - math.sin(d) * 1.0, 16), (x + math.cos(d) * 1.0, y + math.sin(d) * 1.0, 16), 7.9, 6.9, 24), PAINT if k in (0.33, 0.67) else DARK, 0)
    for e, o in ((t0, t1), (t1, t0)):
        d = math.atan2(e[1] - o[1], e[0] - o[0]); p.add(rod((*e, 16), (e[0] + 4 * math.cos(d), e[1] + 4 * math.sin(d), 16), 6.6, 24, 3.6), STEEL, 0)
    p.add(rod((t0[0] + 5, t0[1] - 3, 16), (*pol(62, D(94)), 11), 1.3, 10), DARK, 0)
    for x, y, sx, sy, h, a, c in ((-22, -74, 12, 9, 7, 0.3, False), (-34, -69, 9, 9, 8, 0.5, True), (-24, -63, 8, 7, 5, 0.1, False), (-12, -79, 7, 6, 5, 0.2, True), (-43, -62, 7, 8, 5, 0.7, False)): crate(p, x, y, 11, sx, sy, h, a, c)
    for a in (D(62), D(122), D(238), D(298)): flood(p, 70, a)

def pylon(p):
    top = 14 if p.only == "lo" else 0  # the plain game mesh keeps the lamp's height
    p.add(disc(0, 0, 0, 7.4, 3 + top, 6, 6.6), PAINT, 0.5, tint=0); hi = dict(lod="hi")  # hi: inside the foot's outline, drawn on the texture
    for i in range(3):
        a = i * D(120) + D(90); p.add(turned(prism([(1, -1.5), (8.4, -1.1), (8.4, 1.1), (1, 1.5)], 1, 6.5 + top, 0.4), a), STEEL, 0.4)
        p.add(turned(box(6.6, 0, 6.2, 2.4, 1.6, 1.2, inset=0.2), a), DARK, 0.2, **hi)
        p.add(turned(rod((5.4, 0, 6), (2.6, 0, 15), 0.6, 6), a + D(60)), STEEL, 0, **hi)
    p.add(disc(0, 0, 3, 4.6, 9, 12, 3.9), PAINT, 0.5, tint=0, **hi); p.add(ring(3.4, 5.0, 11.4, 13.2, 16), STEEL, 0.4, tint=0, **hi)
    p.add(disc(0, 0, 13, 2.9, 3.4, 16, 2.0), LAMP, 0.4, tint=0, **hi); p.add(ring(2.6, 3.4, 13, 14, 16), DARK, 0.2, **hi)

def cut(P, x, y):
    ins = np.zeros(x.shape, bool)
    for i in range(len(P)):
        (ax, ay), (bx, by) = P[i - 1], P[i]; ins ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / ((by - ay) or 1e-9) + ax)
    return ins
def masks(x, y, part):
    """All four paints cover the same plates; each leaves its own emblem bare on the big one, nose towards the station."""
    one = np.ones_like(x)
    if part != "dock": return one, one, one, one
    u, v = x - PLATE[0], y - PLATE[1]; s = 27.0
    e = [np.hypot(u, v) < s * 0.5, cut([(s * 0.60, 0), (-s * 0.46, s * 0.62), (-s * 0.46, -s * 0.62)], u, v),
         (np.abs(u) < s * 0.455) & (np.abs(v) < s * 0.455), cut([(s * 0.66, 0), (0, s * 0.58), (-s * 0.66, 0), (0, -s * 0.58)], u, v)]
    return tuple(1.0 - np.clip(blur(m.astype(np.float32), 0.6), 0, 1) for m in e)
def shade(x, y, part):
    if part != "dock": return np.full_like(x, 0.9)
    r = np.hypot(x, y); plate = (np.abs(x - PLATE[0]) < 21) & (np.abs(y) < 36) & (r < 86)
    return np.where(plate, 0.30, np.where(r < FLOOR - 4.6, 0.46, np.where(r < 77, 0.62, 0.85)))

def build(out_models, out_tex):
    S = 2 * R + 12; sh = Sheet("dock", S, 768, painted=True, masks=masks, shade=shade, chips=0.25, wash=0.74, streaks=0.25)
    d = sh.part("dock", (S / 2, S / 2), (R + 1, R + 1)); q = sh.part("pylon", (10, 10), (9.5, 9.5))
    for m, only in ((d, "hi"), (q, "hi"), (d, "lo"), (q, "lo")): m.only = only; LITE[0] = only == "lo"; (cradle if m is d else pylon)(m)
    LITE[0] = False
    bake(sh, out_tex, 1.8)
    m = d.mesh(); one = q.mesh()  # the pylons join the dock's mesh, each reading the one pylon on the sheet
    bm = bmesh.new(); bm.from_mesh(m.data)
    for i in range(8):
        a = D(22.5) + i * D(45); src = bmesh.new(); src.from_mesh(one.data)
        for v in src.verts: v.co.x += RING * math.cos(a); v.co.y += RING * math.sin(a)
        me = bpy.data.meshes.new("p"); src.to_mesh(me); bm.from_mesh(me); src.free(); bpy.data.meshes.remove(me)
    bm.to_mesh(m.data); bm.free(); print("  triangles", len(m.data.polygons))
    export(out_models + "/dock.glb", [m])
