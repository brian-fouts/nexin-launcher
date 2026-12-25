"""What a Scout can carry (docs/art/nexin-nebula.md "Upgrades you can see"): engine, shield and repair bot in three steps each,
the base guns and the needle gun. Every piece is built in the hull's own place (scout.py), so it goes on without moving;
the bots stand at 0, 0 because they walk. shop.py makes the shop's pictures from these same pieces."""
import math
import bpy
from kit import *
from scout import guns

def fin(p, x0, x1, y0, y1, z, back=0.0, t=0.9, mat=PAINT):
    """A swept blade standing out sideways from (x0..x1, y0) to y1."""
    s = 1 if y1 > y0 else -1; F = [(x1, y0), (x1 - back, y1), (x0 - back, y1), (x0, y0)]
    p.add(prism(F if s > 0 else F[::-1], z - t / 2, z + t / 2, 0.16), mat, 0.14, tint=0.05)

def nozzle(p, x0, x1, y, z, r, r2, ribs):
    """A bell you can see into, with cooling ribs."""
    p.add(tube((x0, y, z), (x1, y, z), r, r * 0.8, 24, r2), STEEL, 0)
    p.add(rod((x0 - 0.6, y, z), (x0 - 1.4, y, z), r * 0.8, 16), HOLE, 0)
    for i in range(ribs):
        t = (i + 0.6) / (ribs + 0.3); x = x0 + (x1 - x0) * t; R = r + (r2 - r) * t
        p.add(tube((x + 0.28, y, z), (x - 0.28, y, z), R + 0.42, R - 0.1, 24), DARK if i % 2 else STEEL, 0)

def engine(p, step):
    Z = 3.8
    # 1: a wider ring round the old nozzle, on four straps
    r = (4.9, 5.2, 5.0)[step - 1]
    p.add(tube((-12.6, 0, Z), (-16.8, 0, Z), r - 0.3, r - 1.2, 28, r + 0.25), PAINT, 0)
    for x in (-12.7, -14.7, -16.7): p.add(tube((x, 0, Z), (x - 0.7, 0, Z), r + 0.42, r - 0.7, 28), STEEL, 0)
    for y in (-3.0, 3.0): p.add(box(-11.4, y, Z + 1.9, 3.4, 0.9, 0.7, inset=0.1), DARK, 0.1)
    if step == 1: nozzle(p, -17.0, -21.4, 0, Z, 4.1, 4.9, 3)
    if step == 2: nozzle(p, -17.0, -22.2, 0, Z, 4.2, 5.2, 4)
    if step >= 2:  # side intakes: a scoop with a dark slatted mouth, a duct back to the ring
        for s in (1, -1):
            Q = [(-1.8, 6.3 * s), (-3.2, 9.6 * s), (-10.2, 10.0 * s), (-15.2, 7.0 * s), (-15.2, 4.6 * s), (-9.0, 5.6 * s)]
            p.add(prism(Q if s > 0 else Q[::-1], 3.6, 6.7, 0.75), PAINT, 0.4, cuts=[((-8.2, 0), (1, 0))], gap=0.3, tint=0.08)
            p.add(box(-2.9, 7.9 * s, 3.7, 1.5, 3.1, 2.4, rot=0.42 * s, inset=0.2), HOLE, 0)
            for i in range(3): p.add(box(-2.4 - i * 0.18, (6.95 + i * 0.95) * s, 4.0, 1.9, 0.32, 2.5, rot=0.1 * s), STEEL, 0.05)
            for i in range(3): p.add(box(-5.3 - i * 1.1, 8.0 * s, 6.5, 0.5, 2.0, 0.35), DARK, 0.05, lod="hi")
            p.add(rod((-11.0, 7.6 * s, 6.2), (-15.4, 4.4 * s, 6.0), 0.8, 10), STEEL, 0)
    if step == 3:  # three long finned nozzles
        nozzle(p, -17.0, -26.6, 0, Z + 0.4, 3.9, 4.6, 7)
        for s in (1, -1):
            p.add(rod((-13.4, 6.6 * s, Z), (-17.0, 6.9 * s, Z), 2.3, 18, 2.6), PAINT, 0)
            nozzle(p, -17.0, -24.0, 6.9 * s, Z, 2.3, 2.8, 5)
            fin(p, -23.6, -16.4, 9.0 * s, 12.6 * s, Z, 3.0)
            p.add(box(-23.0, 12.5 * s, Z - 0.7, 7.0, 0.8, 1.4, inset=0.12), STEEL, 0.12)
        p.add(prism([(-13.0, -0.55), (-13.0, 0.55), (-25.8, 0.55), (-27.6, 0), (-25.8, -0.55)][::-1], Z + 4.2, Z + 7.0, 0.22), PAINT, 0.12)

STUDS = [(-1.4, 6.0), (-8.4, 6.5), (5.4, 4.1)]
def stud(p, x, y, z, r):
    """An emitter: a dark socket bolted to the plate, a steel collar and a rounded glass head."""
    p.add(disc(x, y, z, r * 1.5, 0.7, 8, r * 1.36, math.pi / 8), DARK, 0.12)
    p.add(tube((x, y, z + 0.5), (x, y, z + 1.4), r * 1.16, r * 0.72, 18, r * 1.05), STEEL, 0)
    p.add(dome(x, y, z + 1.0, r * 0.88, r * 0.9, 18, 6), GLASS, 0); p.add(dome(x - r * 0.08, y, z + 1.0 + r * 0.36, r * 0.66, r * 0.62, 14, 4), WINDOW, 0)
    for k in range(4): a = k * math.pi / 2 + math.pi / 4; p.add(dome(x + math.cos(a) * r * 1.22, y + math.sin(a) * r * 1.22, z + 0.65, 0.2, 0.2, 8, 3), STEEL, lod="hi")

def shield(p, step):
    r = (1.55, 1.6, 1.7)[step - 1]; on = STUDS[:step]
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
        for i in range(7): p.add(box(2.85, (i - 3) * 1.35, 6.9, 2.0, 0.42, 0.9, inset=0.08), STEEL, 0.08)

def arm(p, x, y, a, reach, z=1.6, tool="torch"):
    """A jointed tool arm: shoulder, elbow, wrist, and what it holds."""
    ex, ey = x + math.cos(a + 0.55) * reach * 0.55, y + math.sin(a + 0.55) * reach * 0.55; hx, hy = x + math.cos(a) * reach, y + math.sin(a) * reach
    p.add(rod((x, y, z), (ex, ey, z + 0.7), 0.36, 8), STEEL, 0); p.add(rod((ex, ey, z + 0.7), (hx, hy, z - 0.2), 0.3, 8), STEEL, 0)
    p.add(dome(ex, ey, z + 0.35, 0.52, 0.7, 10, 4), DARK, 0); p.add(dome(x, y, z - 0.1, 0.6, 0.75, 10, 4), DARK, 0)
    c, s = math.cos(a), math.sin(a)
    if tool == "torch":
        p.add(rod((hx, hy, z - 0.2), (hx + c * 1.3, hy + s * 1.3, z - 0.5), 0.38, 8, 0.16), DARK, 0); p.add(dome(hx + c * 1.3, hy + s * 1.3, z - 0.6, 0.24, 0.3, 8, 3), WINDOW, 0)
    else:
        for k in (-1, 1): p.add(box(hx + c * 0.6 - s * 0.42 * k, hy + s * 0.6 + c * 0.42 * k, z - 0.55, 1.4, 0.3, 0.55, rot=a - 0.25 * k), STEEL, 0.06)

def bot(p, step):
    """A crab-like welder: an armoured shell, bent legs with clamping feet, a lit eye, tool arms at the front."""
    k = (1.0, 1.28, 1.42)[step - 1]; n = (2, 2, 3)[step - 1]
    for s in (1, -1):
        for i in range(n):
            t = (i - (n - 1) / 2) / max(1, n - 1) * 1.9 * k; kx, ky = t * 1.35, 2.15 * k * s; fx, fy = t * 1.75, 2.95 * k * s
            p.add(rod((t, 1.0 * k * s, 1.3 * k), (kx, ky, 2.0 * k), 0.34 * k, 8), DARK, 0); p.add(rod((kx, ky, 2.0 * k), (fx, fy, 0.3), 0.28 * k, 8), STEEL, 0)
            p.add(disc(fx, fy, 0, 0.55 * k, 0.45, 10, 0.4 * k), DARK, 0.06)
    shell = [(2.0, 0.75), (1.0, 1.5), (-1.3, 1.6), (-2.2, 0.9)]
    p.add(prism([(x * k, y * k) for x, y in shell] + [(x * k, -y * k) for x, y in shell[::-1]], 0.9 * k, 2.2 * k, 0.2), DARK, 0.2)
    top = [(1.2, 0.95), (-1.0, 1.25), (-1.9, 0.7)]
    p.add(prism([(x * k, y * k) for x, y in top] + [(x * k, -y * k) for x, y in top[::-1]], 2.1 * k, 2.9 * k, 0.28 * k), PAINT, 0.2, cuts=[((-0.4 * k, 0), (1, 0))], gap=0.16)
    p.add(disc(1.45 * k, 0, 1.9 * k, 0.55 * k, 0.45 * k, 14), STEEL, 0.05); p.add(dome(1.45 * k, 0, 2.3 * k, 0.4 * k, 0.4 * k, 14, 4), WINDOW, 0)
    if step == 1: arm(p, 1.9, 0.9, 0.2, 2.0)
    else:
        arm(p, 2.2 * k, 1.0 * k, 0.35, 2.7 * k); arm(p, 2.2 * k, -1.0 * k, -0.35, 2.5 * k, tool="claw")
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
    """The needle gun: a longer armoured nose and four long barrels, two a side."""
    nose = [(24.6, 0), (23.0, 0.62), (17.0, 1.7), (10.4, 2.7), (7.8, 2.2), (7.8, 0)]
    p.add(prism(mirror(nose), 4.3, 6.4, 0.55), PAINT, 0.32, cuts=[((12.4, 0), (1, 0)), ((17.6, 0), (1, 0))], gap=0.26, tint=0.08)
    for x in (12.4, 17.6): p.add(box(x, 0, 6.1, 0.6, 2.4 if x < 15 else 1.5, 0.5), DARK, 0.08, lod="hi")
    for s in (1, -1):
        p.add(box(5.0, 4.6 * s, 4.2, 6.8, 3.9, 2.0, inset=0.35), DARK, 0.25); p.add(box(4.0, 4.6 * s, 6.0, 3.2, 2.6, 0.9, inset=0.25), PAINT, 0.2)
        for i in range(4): p.add(box(6.3 + i * 0.6, 4.6 * s, 6.1, 0.3, 3.1, 0.4), STEEL, 0.05, lod="hi")
        for y in (3.55, 5.65):
            p.add(rod((8.0, y * s, 5.3), (11.0, y * s, 5.3), 0.72, 12), STEEL, 0)
            p.add(tube((10.6, y * s, 5.3), (25.0, y * s, 5.3), 0.44, 0.2, 10, 0.34), STEEL, 0)
            for x in (13.2, 14.6, 16.0): p.add(tube((x, y * s, 5.3), (x + 0.5, y * s, 5.3), 0.7, 0.4, 10), DARK, 0)
            p.add(tube((23.6, y * s, 5.3), (25.4, y * s, 5.3), 0.62, 0.26, 12, 0.5), DARK, 0)
        p.add(box(18.2, 4.6 * s, 4.9, 0.8, 2.9, 0.8), STEEL, 0.1)
        p.add(rod((12.6, 2.0 * s, 5.4), (18.2, 3.9 * s, 5.2), 0.3, 8), DARK, 0)

MOUNTS = {"muzzle_n0": (25.6, 3.55, 5.3, 0), "muzzle_n1": (25.6, -5.65, 5.3, 0), "muzzle_n2": (25.6, 5.65, 5.3, 0), "muzzle_n3": (25.6, -3.55, 5.3, 0),
    "plume_1": (-21.2, 0, 3.8, math.pi), "plume_2": (-22.0, 0, 3.8, math.pi), "plume_3": (-26.4, 0, 4.2, math.pi),
    "plume_3l": (-23.8, 6.9, 3.8, math.pi), "plume_3r": (-23.8, -6.9, 3.8, math.pi)}
# name: (builder, where its middle (cx, cy of the hull) sits on the SIZE x SIZE sheet, half size, hull point at the middle)
SIZE = 64
PIECES = {
    "shield_3": (lambda p: shield(p, 3), (10.6, 9.4), (9.6, 9.0), (-1.6, 0)), "shield_2": (lambda p: shield(p, 2), (27.4, 9.4), (6.4, 9.0), (-4.9, 0)),
    "shield_1": (lambda p: shield(p, 1), (37.4, 9.4), (2.9, 9.0), (-1.4, 0)), "engine_1": (lambda p: engine(p, 1), (47.0, 6.6), (6.2, 6.0), (-15.8, 0)),
    "engine_2": (lambda p: engine(p, 2), (11.4, 29.8), (10.8, 10.6), (-12.0, 0)), "engine_3": (lambda p: engine(p, 3), (36.4, 33.6), (13.6, 13.6), (-14.8, 0)),
    "guns": (guns, (54.2, 18.2), (8.6, 6.0), (8.0, 0)), "needles": (needles, (12.6, 48.6), (12.2, 7.4), (13.4, 0)),
    "bot_1": (lambda p: bot(p, 1), (57.0, 29.0), (4.8, 3.6), (0.6, 0)), "bot_2": (lambda p: bot(p, 2), (57.0, 37.6), (6.2, 4.6), (0.9, 0)),
    "bot_3": (lambda p: bot(p, 3), (55.6, 49.6), (7.2, 5.4), (0, 0)), "cradle": (cradle, (34.0, 53.0), (6.2, 5.0), (-10.0, 0)),
}

def build(out_models, out_tex, name="loadout", res=512):
    sh = Sheet(name, SIZE, res, painted=True, chips=0.1, masks=lambda x, y, part: (1, 1, 1, 1),
               scorch=lambda x, y, n, part: ((0.75 * smooth(-19.5, -25, x + (n - 0.5) * 6 - 0.9 * np.abs(y) * (part == "engine_3")) if part.startswith("engine") else 0 * x), 0.95 * smooth(0.50, 0.62, n) * (not part.startswith("bot"))))
    objs = []
    for n, (make, at, half, mid) in PIECES.items():
        p = sh.part(n, (at[0] - mid[0], at[1] - mid[1]), half); p.mid = mid; p.only = "hi"; make(p); p.only = "lo"; DETAIL[0] = 0.5; make(p); DETAIL[0] = 1.0; objs.append(p.mesh())
    bake(sh, out_tex)
    for n, (x, y, z, a) in MOUNTS.items():
        e = bpy.data.objects.new(n, None); e.location = (x, y, z); e.rotation_euler[2] = a; objs.append(e)
    export(out_models + "/loadout.glb", objs)
