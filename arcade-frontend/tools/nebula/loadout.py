"""What a Scout can carry (docs/art/nexin-nebula.md "Upgrades you can see"): engine, shield and repair bot in three steps each,
the base guns and the needle gun. Every piece is built in the hull's own place (scout.py), so it goes on without moving;
the bots stand at 0, 0 because they walk. shop.py makes the shop's pictures from these same pieces."""
import math
import bpy, bmesh
from kit import *
from scout import guns, masks as scout_paint

def fin(p, x0, x1, y0, y1, z, back=0.0, t=0.9, mat=PAINT):
    """A swept blade standing out sideways from (x0..x1, y0) to y1."""
    s = 1 if y1 > y0 else -1; F = [(x1, y0), (x1 - back, y1), (x0 - back, y1), (x0, y0)]
    p.add(prism(F if s > 0 else F[::-1], z - t / 2, z + t / 2, 0.16), mat, 0.14, tint=0.05)

def bell(p, x0, x1, y, z, r, r2, ribs):
    """A nozzle's game mesh: the exact outline of the bell and its ribs, three faces high."""
    E = [(x0, r)]
    for i in range(ribs):
        t = (i + 0.6) / (ribs + 0.3); x = x0 + (x1 - x0) * t; R = r + (r2 - r) * t; e = 0.28 * (r2 - r) / (x0 - x1)
        E += [(x + 0.28, R - e), (x + 0.28, R + 0.42), (x - 0.28, R + 0.42), (x - 0.28, R + e)]
    E.append((x1, r2)); bm = bmesh.new(); top = []
    for s in (1, -1):
        out = [bm.verts.new((u, y + s * v, z)) for u, v in E]; a, b = (bm.verts.new((u, y + s * v * 0.66, z + v * 0.75)) for u, v in (E[0], E[-1])); top.append((a, b)); m = len(out) // 2
        for i in range(len(out) - 1): bm.faces.new((out[i], out[i + 1], a if i < m else b))
        bm.faces.new((out[m], b, a))
    (a, b), (c, d) = top; bm.faces.new((a, b, d, c))
    for f in bm.faces:
        f.normal_update()
        if f.normal.z < 0: f.normal_flip()
    p.add(bm, STEEL, 0, lod="lo")

def nozzle(p, x0, x1, y, z, r, r2, ribs):
    """A bell you can see into, with cooling ribs."""
    if p.only == "lo": return bell(p, x0, x1, y, z, r, r2, ribs)
    p.add(tube((x0, y, z), (x1, y, z), r, r * 0.8, 24, r2), STEEL, 0)
    p.add(rod((x0 - 0.6, y, z), (x0 - 1.4, y, z), r * 0.8, 16), HOLE, 0)
    for i in range(ribs):
        t = (i + 0.6) / (ribs + 0.3); x = x0 + (x1 - x0) * t; R = r + (r2 - r) * t
        p.add(tube((x + 0.28, y, z), (x - 0.28, y, z), R + 0.42, R - 0.1, 24), DARK if i % 2 else STEEL, 0)

def engine(p, step):
    """Nothing reaches further from the middle than the bare hull does (REACH): each step is broader and fuller, not longer."""
    Z = 3.8
    # 1: a wider ring round the old nozzle, on four straps
    r = (5.3, 5.3, 5.0)[step - 1]
    p.add(tube((-10.4, 0, Z), (-14.0, 0, Z), r - 0.3, r - 1.2, 28, r + 0.25), PAINT, 0)
    for x in (-10.5, -12.2, -13.9): p.add(tube((x, 0, Z), (x - 0.7, 0, Z), r + 0.42, r - 0.7, 28), STEEL, 0)
    for y in (-3.0, 3.0): p.add(box(-9.3, y, Z + 1.9, 3.4, 0.9, 0.7, inset=0.1), DARK, 0.1, lod="both" if step == 1 else "hi")
    if step == 1: nozzle(p, -14.2, -19.3, 0, Z, 4.6, 5.3, 3)
    if step == 2: nozzle(p, -14.2, -19.3, 0, Z, 4.6, 5.4, 4)
    if step == 2:  # side intakes: a scoop with a dark slatted mouth, a duct back to the ring
        for s in (1, -1):
            Q = [(0.6, 6.3 * s), (-0.8, 9.8 * s), (-9.4, 11.4 * s), (-14.6, 9.6 * s), (-15.2, 5.2 * s), (-7.6, 5.4 * s)]
            p.add(prism(Q if s > 0 else Q[::-1], 3.6, 7.0, 0.8), PAINT, 0.4, cuts=[((-6.4, 0), (1, 0)), ((-11.6, 0), (1, 0))], gap=0.3, tint=0.08)
            p.add(box(-0.5, 8.0 * s, 3.7, 1.5, 3.3, 2.7, rot=0.38 * s, inset=0.2), HOLE, 0)
            for i in range(3): p.add(box(0.1 - i * 0.2, (6.95 + i * 1.0) * s, 4.0, 1.9, 0.32, 2.8, rot=0.1 * s), STEEL, 0.05)
            for i in range(3): p.add(box(-3.2 - i * 1.1, 8.4 * s, 6.8, 0.5, 2.3, 0.35), DARK, 0.05, lod="hi")
            p.add(rod((-9.0, 8.4 * s, 6.6), (-14.4, 4.6 * s, 6.2), 0.9, 10), STEEL, 0)
    if step == 3:  # a long finned nozzle between two broad engine pods, each with its own scoop, nozzle and fin
        nozzle(p, -14.2, -19.4, 0, Z + 0.4, 4.2, 4.6, 6)
        for s in (1, -1):
            Q = [(1.4, 5.6 * s), (0.2, 8.9 * s), (-6.0, 10.6 * s), (-12.6, 10.6 * s), (-13.4, 5.0 * s), (-7.6, 4.9 * s)]
            p.add(prism(Q if s > 0 else Q[::-1], 3.6, 7.6, 0.9), PAINT, 0.4, cuts=[((-5.2, 0), (1, 0)), ((-9.8, 0), (1, 0))], gap=0.3, tint=0.08)
            p.add(box(0.5, 7.2 * s, 3.7, 1.5, 3.2, 3.0, rot=0.35 * s, inset=0.2), HOLE, 0)
            for i in range(3): p.add(box(1.0 - i * 0.2, (6.2 + i * 0.95) * s, 4.0, 1.9, 0.32, 3.1, rot=0.1 * s), STEEL, 0.05)
            for i in range(3): p.add(box(-6.6 - i * 1.0, 7.8 * s, 7.4, 0.5, 2.6, 0.35), DARK, 0.05, lod="hi")
            nozzle(p, -13.4, -16.7, 7.7 * s, Z + 0.4, 2.5, 2.9, 4)
            fin(p, -12.2, -4.4, 10.0 * s, 13.2 * s, Z + 1.0, 2.6)
            p.add(box(-10.8, 13.1 * s, Z + 0.2, 7.2, 0.8, 1.5, inset=0.12), STEEL, 0.12)
        p.add(prism([(-10.2, -0.55), (-10.2, 0.55), (-17.8, 0.55), (-19.2, 0), (-17.8, -0.55)][::-1], Z + 4.2, Z + 7.0, 0.22), PAINT, 0.12)

STUDS = [(-1.4, 6.0), (-8.4, 6.5), (5.4, 4.1)]
def stud(p, x, y, z, r):
    """An emitter: a dark socket bolted to the plate, a steel collar and a rounded glass head."""
    if p.only == "lo":  # the socket's outline, the collar's height, a point for the head
        for q, R0, R1, h0, h1 in ((0, 1.5, 1.16, 0.05, 1.4), (1, 1.16, 0.02, 1.4, 1.0 + r * 0.95)):
            bm = bmesh.new(); at = lambda R, h: [bm.verts.new((x + r * R * math.cos(a), y + r * R * math.sin(a), z + h)) for a in [math.pi / 8 + k * math.pi / 4 for k in range(8)]]
            a, b = at(R0, h0), at(R1, h1) if not q else [bm.verts.new((x, y, z + h1))] * 8
            for k in range(8): bm.faces.new((a[k], a[(k + 1) % 8], b[k]) if q else (a[k], a[(k + 1) % 8], b[(k + 1) % 8], b[k]))
            p.add(bm, DARK)
        return
    p.add(disc(x, y, z, r * 1.5, 0.7, 8, r * 1.36, math.pi / 8), DARK, 0.12)
    p.add(tube((x, y, z + 0.5), (x, y, z + 1.4), r * 1.16, r * 0.72, 18, r * 1.05), STEEL, 0)
    p.add(dome(x, y, z + 1.0, r * 0.94, r * 0.95, 18, 6), WINDOW, 0)
    for k in range(4): a = k * math.pi / 2 + math.pi / 4; p.add(dome(x + math.cos(a) * r * 1.22, y + math.sin(a) * r * 1.22, z + 0.65, 0.2, 0.2, 8, 3), STEEL, lod="hi")

def shield(p, step):
    r = (1.8, 1.8, 1.8)[step - 1]; on = STUDS[:step]
    for s in (1, -1):
        for x, y in on: stud(p, x, y * s, 4.4, r)
        if step >= 2:  # a raised rib from stud to stud
            line = [STUDS[1], STUDS[0]] + ([STUDS[2]] if step == 3 else [])
            for (x0, y0), (x1, y1) in zip(line, line[1:]):
                n = math.hypot(x1 - x0, y1 - y0); ux, uy = (x1 - x0) / n, (y1 - y0) / n
                p.add(rod((x0 + ux * 2, (y0 + uy * 2) * s, 5.2), (x1 - ux * 2, (y1 - uy * 2) * s, 5.2), 0.75, 10), PAINT, 0)
                for k in (0.36, 0.5, 0.64): p.add(tube((x0 + (x1 - x0) * k - 0.2 * ux, (y0 + (y1 - y0) * k - 0.2 * uy) * s, 5.2), (x0 + (x1 - x0) * k + 0.2 * ux, (y0 + (y1 - y0) * k + 0.2 * uy) * s, 5.2), 0.98, 0.6, 10), STEEL, 0, lod="hi")
    if step == 3:  # the ribbed collar: a heavy band over the back behind the cockpit
        C = [(1.9, 5.6), (1.9, -5.6), (3.7, -4.6), (3.9, -2.0), (3.9, 2.0), (3.7, 4.6)]
        p.add(prism(C, 4.4, 7.3, 0.55), PAINT, 0.35, cuts=[((0, 1.9), (0, 1)), ((0, -1.9), (0, 1))], gap=0.25, tint=0.06)
        for i in range(7): p.add(box(2.85, (i - 3) * 1.35, 6.9, 2.0, 0.42, 0.9, inset=0.08), STEEL, 0.08, lod="hi")

def emitters(p, step):
    """The shop's picture of a shield: its glowing heads at full size, a pair a step, on a small dark base with the rib and the collar."""
    n, gap, w = step, 7.6, 4.7; L = (n - 1) * gap / 2
    p.add(prism([(L + 4.3, -w - 1.6), (L + 4.3, w + 1.6), (L + 2.6, w + 3.4), (-L - 2.6, w + 3.4), (-L - 4.3, w + 1.6), (-L - 4.3, -w - 1.6), (-L - 2.6, -w - 3.4), (L + 2.6, -w - 3.4)], 0, 1.5, 0.45), DARK, 0.3)
    for i in range(n):
        x = L - i * gap
        for s in (1, -1):
            p.add(tube((x, w * s, 1.2), (x, w * s, 2.7), 3.9, 3.0, 32, 3.55), STEEL, 0); p.add(dome(x, w * s, 1.9, 3.15, 3.7, 32, 12), WINDOW, 0)
            for k in range(6): a = k * math.pi / 3 + 0.5; p.add(dome(x + math.cos(a) * 3.62, w * s + math.sin(a) * 3.62, 2.2, 0.34, 0.5, 8, 3), DARK, lod="hi")
            if i and step >= 2:  # the rib from head to head
                p.add(rod((x + 3.0, w * s, 2.5), (x + gap - 3.0, w * s, 2.5), 1.35, 14), PAINT, 0)
                p.add(tube((x + gap / 2 - 0.35, w * s, 2.5), (x + gap / 2 + 0.35, w * s, 2.5), 1.7, 1.2, 14), STEEL, 0)
        p.add(box(x, 0, 1.3, 1.6, 2 * w - 6.6, 1.0, inset=0.2), STEEL, 0.15)
    if step == 3:  # the ribbed collar: a heavy band round the whole base
        A = [(L + 4.6, -w - 1.9), (L + 4.6, w + 1.9), (L + 2.8, w + 3.9), (-L - 2.8, w + 3.9), (-L - 4.6, w + 1.9), (-L - 4.6, -w - 1.9), (-L - 2.8, -w - 3.9), (L + 2.8, -w - 3.9)]
        for (x0, y0), (x1, y1) in zip(A, A[1:] + A[:1]):
            p.add(rod((x0, y0, 1.6), (x1, y1, 1.6), 1.15, 14), PAINT, 0); p.add(dome(x0, y0, 0.6, 1.5, 2.3, 14, 6), STEEL, 0); m = int(math.hypot(x1 - x0, y1 - y0) / 3)
            for i in range(m): t = (i + 0.5) / m; e = 0.3 / math.hypot(x1 - x0, y1 - y0); p.add(tube((x0 + (x1 - x0) * (t - e), y0 + (y1 - y0) * (t - e), 1.6), (x0 + (x1 - x0) * (t + e), y0 + (y1 - y0) * (t + e), 1.6), 1.42, 1.0, 14), STEEL, 0)

def arm(p, x, y, a, reach, z=1.6, tool="torch", up=0.0):
    """A jointed tool arm: shoulder, elbow, wrist, and what it holds. `up` raises the elbow and the hand."""
    ez, hz = z + 0.7 + up, z - 0.2 + up * 0.85; k = 1.0 + 0.45 * min(1.0, up)
    ex, ey = x + math.cos(a + 0.55) * reach * 0.55, y + math.sin(a + 0.55) * reach * 0.55; hx, hy = x + math.cos(a) * reach, y + math.sin(a) * reach
    p.add(rod((x, y, z), (ex, ey, ez), 0.36 * k, 8), STEEL, 0); p.add(rod((ex, ey, ez), (hx, hy, hz), 0.3 * k, 8), STEEL, 0)
    p.add(dome(ex, ey, ez - 0.35, 0.52 * k, 0.7 * k, 10, 4), DARK, 0); p.add(dome(x, y, z - 0.1, 0.6 * k, 0.75 * k, 10, 4), DARK, 0)
    c, s = math.cos(a), math.sin(a)
    if tool == "torch":
        p.add(rod((hx, hy, hz), (hx + c * 1.5 * k, hy + s * 1.5 * k, hz - 0.3), 0.42 * k, 8, 0.18 * k), DARK, 0); p.add(dome(hx + c * 1.5 * k, hy + s * 1.5 * k, hz - 0.5, 0.3 * k, 0.4 * k, 8, 3), WINDOW, 0)
    else:
        for j in (-1, 1): p.add(box(hx + (c * 0.7 - s * 0.5 * j) * k, hy + (s * 0.7 + c * 0.5 * j) * k, hz - 0.4, 1.7 * k, 0.4 * k, 0.65 * k, rot=a - 0.25 * j), STEEL, 0.06)

def bot(p, step):
    """A crab-like welder: an armoured shell, bent legs with clamping feet, a lit eye. 1: small, its legs folded against the shell,
    no arms; 2: half as big again, standing, with a torch and a claw raised in front; 3: six legs and four arms."""
    k = (0.95, 1.4, 1.5)[step - 1]; n = (2, 2, 3)[step - 1]
    for s in (1, -1):
        for i in range(n):
            t = (i - (n - 1) / 2) / max(1, n - 1) * 1.9 * k
            if step == 1:  # folded: the knee against the shell, the foot tucked under it
                p.add(rod((t * 1.1, 1.3 * k * s, 1.0 * k), (t * 0.35, 2.05 * k * s, 1.7 * k), 0.42 * k, 8), DARK, 0); p.add(rod((t * 0.35, 2.05 * k * s, 1.7 * k), (t * 1.5, 1.95 * k * s, 0.35 * k), 0.36 * k, 8), STEEL, 0)
                p.add(disc(t * 1.5, 1.95 * k * s, 0, 0.6 * k, 0.45, 10, 0.45 * k), DARK, 0.06); continue
            kx, ky = t * 1.35, 2.15 * k * s; fx, fy = t * 1.75, 2.95 * k * s
            p.add(rod((t, 1.0 * k * s, 1.3 * k), (kx, ky, 2.0 * k), 0.34 * k, 8), DARK, 0); p.add(rod((kx, ky, 2.0 * k), (fx, fy, 0.3), 0.28 * k, 8), STEEL, 0)
            p.add(disc(fx, fy, 0, 0.55 * k, 0.45, 10, 0.4 * k), DARK, 0.06)
    shell = [(2.0, 0.75), (1.0, 1.5), (-1.3, 1.6), (-2.2, 0.9)]
    p.add(prism([(x * k, y * k) for x, y in shell] + [(x * k, -y * k) for x, y in shell[::-1]], 0.9 * k, 2.2 * k, 0.2), DARK, 0.2)
    top = [(1.2, 0.95), (-1.0, 1.25), (-1.9, 0.7)]
    p.add(prism([(x * k, y * k) for x, y in top] + [(x * k, -y * k) for x, y in top[::-1]], 2.1 * k, 2.9 * k, 0.28 * k), PAINT, 0.2, cuts=[((-0.4 * k, 0), (1, 0))], gap=0.16)
    e = 0.55 if step == 1 else 0.4
    p.add(disc(1.45 * k, 0, 1.9 * k, (e + 0.15) * k, 0.45 * k, 14), STEEL, 0.05); p.add(dome(1.45 * k, 0, 2.3 * k, e * k, 0.45 * k, 14, 4), WINDOW, 0)
    if step >= 2:
        arm(p, 1.5 * k, 1.35 * k, 0.55, 2.7 * k, z=2.0 * k, up=1.9 * k); arm(p, 1.5 * k, -1.35 * k, -0.55, 2.6 * k, z=2.0 * k, tool="claw", up=1.9 * k)
        p.add(rod((-2.0 * k, 0, 2.2 * k), (-3.0 * k, 0, 1.7 * k), 0.55 * k, 12), STEEL, 0)  # its gas bottle
    if step == 3: arm(p, -1.6 * k, 1.3 * k, 2.5, 2.0 * k, tool="claw"); arm(p, -1.6 * k, -1.3 * k, -2.5, 2.0 * k)

def cradle(p):
    """Step 3's stand on the spine: two rails, cross bars and clamps the bot locks into."""
    for s in (1, -1):
        p.add(box(-10.0, 3.1 * s, 5.9, 9.6, 0.9, 1.2, inset=0.12), PAINT, 0.15)
        for x in (-14.2, -10.0, -5.8): p.add(box(x, 3.1 * s, 5.9, 1.2, 1.7, 1.7, inset=0.15), STEEL, 0.12)
        p.add(dome(-5.8, 3.1 * s, 7.5, 0.42, 0.45, 10, 4), WINDOW, 0)
    for x in (-13.6, -6.4): p.add(box(x, 0, 5.8, 0.9, 6.2, 0.7), DARK, 0.1)

def needles(p):
    """The needle gun: a heavier armoured nose over the old one and four slim barrels, two a side, their tips level with it."""
    nose = [(20.1, 0), (18.9, 0.9), (14.6, 2.3), (9.6, 3.0), (6.6, 2.5), (6.6, 0)]
    p.add(prism(mirror(nose), 4.3, 6.6, 0.55), PAINT, 0.32, cuts=[((10.6, 0), (1, 0)), ((14.8, 0), (1, 0))], gap=0.26, tint=0.08)
    for x in (10.6, 14.8): p.add(box(x, 0, 6.3, 0.6, 2.8 if x < 12 else 1.9, 0.5), DARK, 0.08, lod="hi")
    for s in (1, -1):
        p.add(box(3.4, 5.2 * s, 4.2, 7.6, 4.6, 2.2, inset=0.35), DARK, 0.25); p.add(box(1.9, 5.2 * s, 6.2, 3.6, 3.2, 1.0, inset=0.25), PAINT, 0.2)
        for i in range(4): p.add(box(4.5 + i * 0.6, 5.2 * s, 6.3, 0.3, 3.6, 0.4), STEEL, 0.05, lod="hi")
        for y in (4.0, 6.3):
            e = 19.3 if y < 5 else 18.6
            p.add(rod((6.8, y * s, 5.3), (9.8, y * s, 5.3), 0.8, 12), STEEL, 0)
            p.add(tube((9.4, y * s, 5.3), (e, y * s, 5.3), 0.5, 0.2, 10, 0.4), STEEL, 0)
            for x in (11.0, 12.4, 13.8): p.add(tube((x, y * s, 5.3), (x + 0.5, y * s, 5.3), 0.78, 0.4, 10), DARK, 0)
            p.add(tube((e - 1.4, y * s, 5.3), (e + 0.4, y * s, 5.3), 0.68, 0.26, 12, 0.56), DARK, 0)
        p.add(box(15.4, 5.15 * s, 4.9, 0.8, 3.2, 0.8), STEEL, 0.1)
        p.add(rod((10.8, 2.4 * s, 5.4), (15.4, 4.3 * s, 5.2), 0.3, 8), DARK, 0)

def jaw(p):
    """A dock's clamp, one of the two that hold a ship by its sides: a carriage on its slide, two rams, a forked jaw with
    rubber pads. It points along +x, its pads at 9."""
    p.add(box(-6.4, 0, 0, 4.8, 7.4, 2.6, inset=0.4), DARK, 0.35); p.add(box(-6.4, 0, 2.5, 3.2, 4.6, 1.0, inset=0.3), STEEL, 0.25)
    for s in (1, -1):
        p.add(rod((-4.4, 2.3 * s, 1.7), (3.4, 2.3 * s, 1.7), 0.75, 12), STEEL, 0); p.add(tube((-4.2, 2.3 * s, 1.7), (-0.6, 2.3 * s, 1.7), 1.15, 0.7, 14), DARK, 0)
        Q = [(1.4, 0.7 * s), (5.0, 1.5 * s), (8.4, 1.9 * s), (8.4, 3.7 * s), (4.6, 3.8 * s), (1.4, 2.8 * s)]
        p.add(prism(Q if s > 0 else Q[::-1], 0.8, 3.6, 0.45), STEEL, 0.3, tint=0.1); p.add(box(8.6, 2.8 * s, 0.6, 1.0, 2.4, 3.2, inset=0.15), DARK, 0.12)
        p.add(dome(-6.4, 2.9 * s, 2.5, 0.4, 0.35, 8, 3), STEEL, lod="hi"); p.add(dome(3.0, 2.0 * s, 3.4, 0.45, 0.4, 10, 4), DARK, lod="hi")
    p.add(box(1.8, 0, 0.7, 2.2, 5.4, 3.2, inset=0.4), DARK, 0.3); p.add(rod((-4.6, 0, 1.4), (1.2, 0, 1.4), 0.5, 10), STEEL, 0)

# the hit circle is 15; only thin tips may reach past it, by at most 35% (guide "The model follows the hit circle")
REACH = 20.25
MOUNTS = {"muzzle_n0": (19.7, 4.0, 5.3, 0), "muzzle_n1": (19.0, -6.3, 5.3, 0), "muzzle_n2": (19.0, 6.3, 5.3, 0), "muzzle_n3": (19.7, -4.0, 5.3, 0),
    "plume_1": (-19.1, 0, 3.8, math.pi), "plume_2": (-19.1, 0, 3.8, math.pi), "plume_3": (-19.5, 0, 4.2, math.pi),
    "plume_3l": (-16.5, 7.7, 4.2, math.pi), "plume_3r": (-16.5, -7.7, 4.2, math.pi)}
# name: (builder, where its middle (cx, cy of the hull) sits on the SIZE x SIZE sheet, half size, hull point at the middle)
SIZE = 64
PIECES = {
    "shield_3": (lambda p: shield(p, 3), (10.6, 9.4), (9.6, 9.0), (-1.6, 0)), "shield_2": (lambda p: shield(p, 2), (27.4, 9.4), (6.4, 9.0), (-4.9, 0)),
    "shield_1": (lambda p: shield(p, 1), (37.4, 9.4), (2.9, 9.0), (-1.4, 0)), "engine_1": (lambda p: engine(p, 1), (47.0, 6.8), (6.5, 6.2), (-13.6, 0)),
    "engine_2": (lambda p: engine(p, 2), (11.4, 31.4), (10.7, 12.2), (-9.4, 0)), "engine_3": (lambda p: engine(p, 3), (34.6, 33.4), (11.9, 14.4), (-9.0, 0)),
    "guns": (guns, (54.2, 18.2), (8.6, 6.0), (8.0, 0)), "needles": (needles, (11.6, 52.4), (11.2, 8.3), (10.0, 0)),
    "bot_1": (lambda p: bot(p, 1), (54.0, 28.0), (3.0, 3.0), (0.1, 0)), "bot_2": (lambda p: bot(p, 2), (55.4, 37.2), (7.0, 5.4), (1.4, 0)),
    "bot_3": (lambda p: bot(p, 3), (55.4, 49.2), (7.8, 5.9), (1.0, 0)), "cradle": (cradle, (34.0, 53.6), (6.2, 5.0), (-10.0, 0)), "jaw": (jaw, (52.0, 59.5), (9.6, 4.1), (0, 0)),
}

def paint(x, y, part):
    """Painted where that team's hull is painted, bare steel where it is steel; a bot as the spot it rests on."""
    if part == "jaw": return (0, 0, 0, 0)
    return scout_paint(x - 10.0 if part.startswith("bot") else x, y, "hull")

def build(out_models, out_tex, name="loadout", res=512):
    sh = Sheet(name, SIZE, res, painted=True, chips=0.1, masks=paint,
               scorch=lambda x, y, n, part: ((0.75 * smooth(-15.5, -20.5, x + (n - 0.5) * 6 - 0.9 * np.abs(y) * (part == "engine_3")) if part.startswith("engine") else 0 * x), 0.95 * smooth(0.50, 0.62, n) * (not part.startswith("bot"))))
    objs = []
    for n, (make, at, half, mid) in PIECES.items():
        p = sh.part(n, (at[0] - mid[0], at[1] - mid[1]), half); p.mid = mid; p.only = "hi"; make(p); p.only = "lo"; DETAIL[0] = 0.5; LITE[0] = n.startswith(("engine", "shield", "needles")); make(p); DETAIL[0] = 1.0; LITE[0] = False; objs.append(p.mesh())
        if not n.startswith(("bot", "cradle", "jaw")):
            far = max(math.hypot(v.co.x, v.co.y) for v in objs[-1].data.vertices); print(f"  {n}: reaches {far:.2f} from the middle, {far / 15 * 100 - 100:.0f}% past the hit circle")
            assert far <= REACH, (n, max(((math.hypot(v.co.x, v.co.y), tuple(v.co)) for v in objs[-1].data.vertices)))
    bake(sh, out_tex)
    for n, (x, y, z, a) in MOUNTS.items():
        e = bpy.data.objects.new(n, None); e.location = (x, y, z); e.rotation_euler[2] = a; objs.append(e)
    export(out_models + "/loadout.glb", objs)
