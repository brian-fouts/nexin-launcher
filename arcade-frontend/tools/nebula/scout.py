"""The Scout: a dart. Hull whole and damaged, break-up pieces, and named mounting points. What it carries: loadout.py."""
import math
import bpy, bmesh
from mathutils import Vector
from kit import *
from outlines import HULLS, closed

# paint, one mask per team (guide "Second cue on the hull"): blue front half, orange wings and sides, yellow the whole
# centre, green back half. Lines follow the plate seams.
def masks(x, y, part):
    if part not in ("hull", "hull_hurt"): return (0, 0, 0, 0)
    a = np.abs(y); s = lambda v: smooth(-0.12, 0.12, v)
    return (s(x + 4.0), s(a - np.clip(3.1 - 0.10 * (x + 2), 1.0, 3.6)), s(np.clip(4.9 + 0.10 * (x - 2), 3.4, 5.4) - a), s(-2.6 - x))

HIT = [(-5.5, 5.2, 4.6), (7.5, -2.6, 4.0), (-14.0, -9.0, 3.4)]  # where the damaged hull was struck: x, y, radius

def scorch(x, y, n, part):
    # every Scout is sooty round its muzzles and its engine
    b = 0.85 * smooth(-10.5, -17, x + (n - 0.5) * 9 + 0.35 * np.abs(y)) + 0.8 * smooth(6.2, 1.6, np.hypot((x - 13.5) * 0.62, np.abs(y) - 4.4) + (n - 0.5) * 5)
    b = np.minimum(b, 0.72)
    if part != "hull_hurt":  # what chars first (shown below two thirds of its health): plates round the hits, and a dark open seam
        o = 0 * x
        for hx, hy, r in HIT + [(1.5, 5.4, 2.6), (12.5, 1.4, 2.4), (-10.5, 5.6, 2.8)]: o = np.maximum(o, smooth(1.5, 0.6, np.hypot(x - hx, (y - hy) * 1.15) / r + (n - 0.5) * 1.7))
        crack = np.maximum(smooth(0.75, 0.2, np.abs(x + 4.0 + (n - 0.5) * 3.2)) * (np.abs(y) < 8.2), smooth(0.6, 0.15, np.abs(y + 1.2 - 0.32 * (x - 4) + (n - 0.5) * 3)) * (x > -4) * (x < 10))
        return b, np.clip(np.maximum(o * 0.92, crack), 0, 1) * (part == "hull")
    for hx, hy, r in HIT:
        d = np.hypot(x - hx, (y - hy) * 1.15) / r + (n - 0.5) * 1.5
        b = np.maximum(b, smooth(1.75, 0.75, d))
    return b * 0.95, np.zeros_like(x)

def hull(p, hurt):
    O = closed("scout")
    lost = (lambda c: any(math.hypot(c.x - hx, c.y - hy) < r * 0.92 for hx, hy, r in HIT[:2])) if hurt else None
    # 1: belly slab with the full outline, the widest step
    p.add(prism(O, 0, 2.4, 0.5), PAINT, 0.35, cuts=[((-4, 0), (1, 0))], gap=0.2, tint=0.05)
    # inner frame: seen only where plates are gone
    inner = [(14, 0), (9, 3.0), (3, 5.0), (-4, 6.6), (-11, 6.2), (-13.5, 4), (-13.5, 0)]
    p.add(prism(mirror(inner), 2.2, 3.0, 0.2), HOLE if not hurt else BURNT, 0)
    if hurt:
        for i in range(11): p.add(box(10.5 - i * 2.1, 0, 2.9, 0.55, 2 * min(6.2, 2.6 + i * 0.6), 0.9), STEEL, 0.12, lobevel=0)
        for y in (-3.1, 0.2, 3.3): p.add(rod((9 - abs(y), y, 3.7), (-12, y * 1.5, 3.7), 0.28, 6), DARK, 0)
    # 2: armour plates over it, in real separate pieces
    arm = [(18.4, 0), (17.2, 1.1), (10.8, 3.7), (3.8, 6.1), (-3.1, 7.9), (-7.2, 8.4), (-12.8, 7.3), (-15.2, 4.9), (-15.2, 0)]
    cuts = [((11.8, 0), (1, 0)), ((6.2, 0), (1, 0)), ((-4, 0), (1, 0)), ((-7.4, 0), (1, 0)), ((-10.4, 0), (1, 0)),
            ((3, 2.6), (0.13, 1)), ((3, -2.6), (0.13, -1)), ((-4, 4.9), (0.10, 1)), ((-4, -4.9), (0.10, -1))]
    p.add(prism(mirror(arm), 3.0, 4.5, 0.55), PAINT, 0.32, cuts=cuts, gap=0.24, tint=0.13, drop=lost)
    # fins: raised, separate, with a dark hinge line and a wing-tip block
    for s in (1, -1):
        torn = hurt and s < 0
        fin = [(-7.6, 8.6), (-11.7, 12.2), (-15.4, 12.2), (-13.6, 8.0)]
        if torn: fin = [(-7.6, 8.6), (-9.6, 10.3), (-10.9, 9.7), (-12.0, 10.6), (-13.0, 9.2), (-13.6, 8.0)]
        F = [(x, y * s) for x, y in (fin if s > 0 else fin[::-1])]
        if s > 0: F = F[::1]
        area = sum(F[i - 1][0] * F[i][1] - F[i][0] * F[i - 1][1] for i in range(len(F)))
        if area < 0: F = F[::-1]
        p.add(prism(F, 2.2, 3.7, 0.35), PAINT, 0.25, tint=0.05)
        p.add(rod((-7.6, 8.4 * s, 3.0), (-13.4, 7.9 * s, 3.0), 0.5, 8), DARK, 0)
        if not torn:
            p.add(box(-13.6, 11.9 * s, 2.2, 5.0, 0.9, 1.9, inset=0.2), STEEL, 0.15)
    # 3: spine from cockpit to engine
    sp = [(6.4, 0), (5.2, 1.5), (-1, 2.5), (-8.5, 2.7), (-13.6, 2.2), (-13.6, 0)]
    p.add(prism(mirror(sp), 4.4, 6.0, 0.5), PAINT, 0.3, cuts=[((-4, 0), (1, 0)), ((-8.6, 0), (1, 0))], gap=0.24)
    p.add(dome(6.1, 0, 4.2, 1.9, 2.0, 20, 6, (2.15, 0.95)), GLASS, 0)
    for a in (-1, 1): p.add(rod((9.6, 0.5 * a, 5.0), (2.6, 1.5 * a, 5.2), 0.24, 6), STEEL, 0)
    p.add(box(5.2, 0, 5.0, 0.35, 3.4, 1.3), STEEL, 0.08)
    # intakes beside the spine: a dark mouth with slats
    for s in (1, -1):
        p.add(box(-3.6, 4.0 * s, 4.4, 4.6, 1.7, 0.7, rot=-0.06 * s, inset=0.12), DARK, 0.12)
        for i in range(5): p.add(box(-5.4 + i * 0.9, (4.0 + 0.03 * i) * s, 4.9, 0.36, 1.5, 0.45), STEEL, 0.06, lod="hi")
        p.add(box(-9.3, 4.6 * s, 4.4, 2.0, 1.6, 0.55, inset=0.15), STEEL, 0.12)      # hatch
        p.add(box(-9.3, 4.6 * s, 4.95, 0.9, 0.35, 0.25), DARK, 0.05, lod="hi")
        p.add(box(8.6, 2.2 * s, 4.4, 1.7, 0.8, 0.35, rot=-0.3 * s), STEEL, 0.1, lod="hi")
        p.add(disc(-0.6, 5.9 * s, 4.4, 0.7, 0.4, 14), DARK, 0.08, lod="hi")          # filler cap
        p.add(disc(-0.6, 5.9 * s, 4.7, 0.34, 0.3, 10), STEEL, 0.05, lod="hi")
        p.add(rod((1.6, 1.9 * s, 4.7), (-7, 3.0 * s, 4.7), 0.2, 6), DARK, 0, lod="hi")  # fuel line
        # side and retro nozzles (the exhaust leaves on the side opposite the push)
        p.add(tube((-6.6, 8.6 * s, 2.8), (-6.6, 10.2 * s, 2.8), 0.85, 0.55, 12), DARK, 0)
        p.add(tube((12.6, 3.4 * s, 2.7), (13.6, 4.6 * s, 2.7), 0.6, 0.4, 10), DARK, 0)
    p.rivets([(x, s * y) for s in (1, -1) for x, y in ((10.6, 1.0), (7.2, 3.6), (2.2, 5.3), (0.2, 5.7), (-6.0, 6.9), (-9.6, 6.6), (-11.3, 6.3), (-14.4, 4.0), (-11.0, 3.6), (4.4, 4.6))], 4.45, 0.24)
    # engine: shroud, ribs, a nozzle you can see into
    p.add(rod((-11.6, 0, 3.9), (-16.6, 0, 3.7), 3.4, 20, 3.9), PAINT, 0)
    for x in (-12.4, -13.9, -15.4): p.add(tube((x, 0, 3.8), (x - 0.7, 0, 3.8), 3.95, 3.4, 24), STEEL, 0)
    p.add(tube((-16.4, 0, 3.6), (-19.8, 0, 3.6), 3.7, 3.0, 24, 3.25), STEEL, 0)
    p.add(rod((-16.6, 0, 3.6), (-17.4, 0, 3.6), 3.0, 16), HOLE, 0)
    # gun beds beside the nose
    for s in (1, -1): p.add(box(5.4, 4.9 * s, 3.0, 5.4, 1.9, 1.9, rot=-0.33 * s, inset=0.25), DARK, 0.18)

def guns(p):
    """The base weapon: two thin barrels beside the nose (their muzzles are the `muzzle_l` and `muzzle_r` points; loadout.py builds it)."""
    for s in (1, -1):
        y = 4.7 * s
        p.add(box(4.6, y, 4.2, 4.6, 1.7, 1.5, inset=0.25), DARK, 0.18)
        p.add(rod((6.4, y, 4.9), (9.4, y, 4.9), 0.72, 12), STEEL, 0)
        p.add(tube((9.2, y, 4.9), (15.4, y, 4.9), 0.46, 0.22, 10), STEEL, 0)
        p.add(tube((13.9, y, 4.9), (15.6, y, 4.9), 0.68, 0.3, 12), DARK, 0)
        for i in range(3): p.add(box(3.4 + i * 1.0, y, 5.6, 0.4, 1.1, 0.25), STEEL, 0.05, lod="hi")

MOUNTS = {  # name: (x, y, z, heading): empty nodes on the hull; parts of later releases hang on these
    "muzzle_l": (15.8, 4.7, 4.9, 0), "muzzle_r": (15.8, -4.7, 4.9, 0),
    "jet_main": (-19.6, 0, 3.6, math.pi), "jet_left": (-6.6, 10.1, 2.8, math.pi / 2), "jet_right": (-6.6, -10.1, 2.8, -math.pi / 2),
    "jet_nose_l": (13.6, 4.6, 2.7, 0.88), "jet_nose_r": (13.6, -4.6, 2.7, -0.88),
    "mount_engine": (-16.5, 0, 3.6, math.pi), "mount_gun_l": (4.6, 4.7, 4.2, 0), "mount_gun_r": (4.6, -4.7, 4.2, 0),
    "mount_shield_1": (-1.6, 6.6, 4.5, 0), "mount_shield_2": (-8.4, 6.6, 4.5, 0), "mount_shield_3": (4.6, 3.9, 4.5, 0),
    "mount_bot": (-10.4, 0, 6.0, 0),
}

def build(out_models, out_tex):
    sh = Sheet("scout", 60, 512, painted=True, masks=masks, scorch=scorch, chips=0.25)
    h = sh.part("hull", (22, 45), (21.5, 13.6)); hull(h, False)
    d = sh.part("hull_hurt", (22, 16), (21.5, 13.6)); hull(d, True)
    bake(sh, out_tex)
    objs = [h.mesh(), d.mesh()]
    # break-up: the damaged hull cut into six pieces with burnt ends, each about its own middle
    whole = d.lo.copy(); parts = [(whole, [])]
    planes = [((7, 0, 0), (1, 0.25, 0)), ((-9.5, 0, 0), (1, -0.18, 0)), ((0, 0.6, 0), (0.12, 1, 0)), ((-1.5, 0, 0), (1, 0.4, 0))]
    cells = [[(0, 1)], [(0, 0), (1, 1), (2, 1), (3, 1)], [(0, 0), (1, 1), (2, 1), (3, 0)], [(0, 0), (1, 1), (2, 0)], [(1, 0), (2, 1)], [(1, 0), (2, 0)]]
    for i, cell in enumerate(cells):
        b = whole.copy()
        for k, keep in cell:
            c = clip(b, *planes[k], keep_pos=bool(keep)); b.free(); b = c
        bmesh.ops.dissolve_degenerate(b, dist=1e-3, edges=b.edges)
        o = d.mesh(f"piece_{i}", b, bottom=True)
        c = sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices); c.z = 3
        for v in o.data.vertices: v.co -= c
        o.location = c; objs.append(o)
    for n, (x, y, z, a) in MOUNTS.items():
        e = bpy.data.objects.new(n, None); e.location = (x, y, z); e.rotation_euler[2] = a; objs.append(e)
    export(out_models + "/scout.glb", objs)
