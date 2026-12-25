"""The station: a broad dark round deck with a sunken orb under four petals and four gun arms on the diagonals.
Sizes are parameters (Balance v1 "The station", confirmed 2026-12-25); the visible shape fills the hit shapes exactly.
Nodes in station.glb, each about its own origin, +x = outward from the station's middle:
  deck                    the whole deck with the empty well (its origin = the station's middle)
  arm, arm_hurt, stump    origin on the deck's edge; arm_off = the piece that breaks away
  gun, gun_hurt           the twin-gun pod, origin = its turning point, guns along +x
  petal, petal_in         one petal's outside and inside, origin on its hinge, tip towards -x (inside is modelled face up)"""
import math
import bpy, bmesh
from mathutils import Vector
from kit import *

DECK_R, ARM_TIP, ARM_W, GUN_AT, ORB_R = 160, 240, 46, 217, 44
WELL_R = ORB_R + 5; HINGE_R = WELL_R + 6
D = math.radians
Z_WELL, Z_TRENCH, Z_DECK, Z_COWL = 1, 5, 14, 22

def pol(r, a): return r * math.cos(a), r * math.sin(a)

def greeble(p, rng, r, a, w, h, z, n=4, solid=True):
    """A cluster of small machinery on the plate at radius r, angle a: hatches, vents, pipes, tanks. w = along the
    circle, h = along the radius. Not solid = only drawn on the texture:
    it lies inside a plate's outline, so from straight above nothing else changes."""
    ox, oy = pol(r, a)
    def put(bm, mat, **k): p.add(turned(bm, a), mat, **{**k, **({} if solid else {"lod": "hi"})})
    kind = rng.choice(("vent", "hatch", "pipes", "boxes", "tank", "plate"))
    if kind == "vent":
        put(box(r, 0, z, h, w, 1.0, inset=0.4), DARK, bevel=0.3)
        m = int(h / 1.7)
        for i in range(m): put(box(r - h / 2 + 1.1 + i * (h - 2) / max(1, m - 1), 0, z + 0.8, 0.7, w - 1.8, 0.9), STEEL, lod="hi", bevel=0.1)
    elif kind == "hatch":
        s = min(w, h); put(disc(r, 0, z, s / 2, 1.0, 24), DARK, bevel=0.35); put(disc(r, 0, z + 1, s / 2 - 1.2, 0.7, 24), STEEL, bevel=0.3)
        put(box(r, 0, z + 1.7, s * 0.55, 0.8, 0.6), DARK, lod="hi", bevel=0.15)
        for i in range(8): put(dome(r + (s / 2 - 0.6) * math.cos(i * D(45)), (s / 2 - 0.6) * math.sin(i * D(45)), z + 1, 0.35, 0.3, 8, 3), STEEL, lod="hi")
    elif kind == "pipes":
        for i in range(3):
            y = (i - 1) * w / 3.4
            put(rod((r - h / 2, y, z + 0.9), (r + h / 2, y, z + 0.9), 0.8 + 0.25 * (i == 1), 10), STEEL if i != 1 else DARK)
            for x in (-0.3, 0.3): put(box(r + x * h, y, z, 1.1, 2.6, 2.1), DARK, lod="hi", bevel=0.2)
    elif kind == "tank":
        for y in (-w / 4.4, w / 4.4):
            put(rod((r - h * 0.36, y, z + 0.6), (r + h * 0.36, y, z + 0.6), w / 5.6, 16), STEEL)
            for x in (-0.36, 0, 0.36): put(tube((r + x * h - 0.5, y, z + 0.6), (r + x * h + 0.5, y, z + 0.6), w / 5.2, w / 6, 16), DARK, lod="hi")
    elif kind == "plate":
        put(box(r, 0, z, h, w, 1.1, inset=0.5), DARK, bevel=0.35)
        for x in (-1, 1):
            for y in (-1, 1): put(dome(r + x * (h / 2 - 1.2), y * (w / 2 - 1.2), z + 1.1, 0.42, 0.35, 8, 3), STEEL, lod="hi")
        put(box(r, 0, z + 1.1, h * 0.5, w * 0.16, 0.6, inset=0.1), STEEL, bevel=0.15, lod="hi")
    else:
        for _ in range(n + 2):
            sx, sy = rng.uniform(1.6, h * 0.42), rng.uniform(1.6, w * 0.42)
            put(box(r + rng.uniform(-1, 1) * (h - sx) / 2, rng.uniform(-1, 1) * (w - sy) / 2, z, sx, sy, rng.uniform(0.7, 2.2), inset=0.2), rng.choice((STEEL, DARK, DARK)), bevel=0.25)

SPECIAL = {(0, 2): "missing", (1, 0): "hatch", (1, 4): "pipes", (2, 2): "hatch", (3, 4): "missing", (3, 0): "pipes"}

def special(p, rng, kind, s0, s1, mid):
    """The odd outer sectors: a plate gone (its frame and lines lie bare), one large hatch, or a run of pipes."""
    put = lambda bm, mat, **k: p.add(turned(bm, mid), mat, **k)
    half = 135 * (s1 - s0) / 2
    if kind == "missing":
        p.add(sector(123, 147.5, s0, s1, 2, 6.4, 0.2), HOLE, 0, tint=0)
        for r in (124.4, 146.2): p.add(sector(r - 1.2, r + 1.2, s0, s1, 3, 11.5, 0.3), DARK, 0.4)
        for a in (s0 + D(0.5), s1 - D(0.5)): p.add(turned(box(135.3, 0, 3, 22, 2.0, 8.6, inset=0.3), a), DARK, 0.4)
        for r in (129.5, 135, 140.5): put(box(r, 0, 6, 1.5, 2 * half - 3, 2.6, inset=0.2), STEEL, bevel=0.25)
        for y in (-7.5, -4.6, 5.5): put(rod((124, y, 9.2), (147, y + rng.uniform(-1, 1), 9.2), 0.8, 10), DARK if y < -5 else STEEL)
        put(prism([(140, 2), (146.5, 1), (146.8, 11), (143, 9), (141.4, 6)], 9.5, 12.2, 0.7), DARK, bevel=0.4, tint=0.2)  # a corner still hangs on
        put(box(131, 9, 6.4, 6, 5, 3, inset=0.5), DARK, bevel=0.3)
    elif kind == "hatch":
        p.add(sector(123, 147.5, s0, s1, 3, 12, 1.0, z1in=Z_DECK), DARK, 0.7, tint=0.1)
        put(ring_at(135, 7.6, 10.2, 12.5, 14.6), STEEL, bevel=0.5)
        for t in (-1, 1): put(prism([(135 - 7.0, t * 0.35), (135 + 7.0, t * 0.35), (135 + 4.8, t * 5.2), (135, t * 7.0), (135 - 4.8, t * 5.2)][::t], 12.5, 14.0, 0.5), DARK, bevel=0.35, tint=0.15)
        for i in range(12): put(dome(135 + 8.9 * math.cos(i * D(30)), 8.9 * math.sin(i * D(30)), 14.4, 0.5, 0.4, 8, 3), DARK, lod="hi")
        for t in (-1, 1): put(box(135, t * 12.8, 12.8, 9, 2.6, 1.2, inset=0.3), STEEL, bevel=0.3)
    else:
        p.add(sector(123, 147.5, s0, s1, 3, 11, 1.0, z1in=12.6), DARK, 0.7, tint=0.1)
        for k, r in enumerate((126.5, 130, 133.2, 140, 143.4)):
            thick = (1.3, 1.0, 1.0, 1.6, 1.0)[k]
            pts = [pol(r, s0 + D(0.6) + (s1 - s0 - D(1.2)) * j / 6) for j in range(7)]
            for (x0, y0), (x1, y1) in zip(pts, pts[1:]): p.add(rod((x0, y0, 13.6), (x1, y1, 13.6), thick, 10), STEEL if k % 2 == 0 else DARK, 0)
        for a in (-0.28, 0.28): p.add(turned(box(135, 0, 12.4, 22, 2.2, 3.4, inset=0.4), mid + a * (s1 - s0)), DARK, 0.35)
        put(box(136.8, 0, 12.4, 4.4, 7, 3.2, inset=0.6), DARK, bevel=0.35)

def ring_at(x, r0, r1, z0, z1):
    b = ring(r0, r1, z0, z1, 32); bmesh.ops.translate(b, vec=(x, 0, 0), verts=b.verts); return b

def deck(p):
    rng = random.Random(11)
    p.add(disc(0, 0, 0, DECK_R - 2, Z_TRENCH, 96), DARK, 0.6, tint=0)
    p.add(ring(DECK_R - 4.5, DECK_R, 1.5, 8.5, 96), STEEL, 0.8, tint=0)            # the edge: exactly the shelter's border
    arm_half = D(9.6)
    for q in range(4):
        base = q * D(90)
        # outer armour, five plates between two arms, a step down to the rim; one in two split again
        a0, a1 = base - D(45) + arm_half, base + D(45) - arm_half
        for i in range(5):
            odd = SPECIAL.get((q, i))
            s0, s1 = a0 + (a1 - a0) * i / 5 + D(0.25), a0 + (a1 - a0) * (i + 1) / 5 - D(0.25)
            mid = (s0 + s1) / 2; dz = rng.choice((0, 0, 0.7, -0.6))
            cut = [((0, 0), (-math.sin(mid), math.cos(mid)))] if i % 2 else []
            if odd: special(p, rng, odd, s0, s1, mid)
            else: p.add(sector(123, 147.5, s0, s1, 3, 12 + dz, 1.0, z1in=Z_DECK + dz), DARK, 0.7, cuts=cut, gap=0.7, tint=0.22)
            p.add(sector(148.6, 154.6, s0, s1, 3, 10.5, 0.5), DARK, 0.5, tint=0.18)
            if not odd: greeble(p, rng, 134.5 + rng.uniform(-3, 3), mid + (D(3.1) if i % 2 else 0), 9 + (0 if i % 2 else 5), 11, 12.9 + dz, solid=False)
            if i % 2: greeble(p, rng, 134.5, mid - D(3.1), 9, 11, 12.9 + dz, solid=False)
            # the broad lamp band near the edge, in armoured frames
            for k in range(2):
                m0 = s0 + (s1 - s0) * (k * 0.5 + 0.05); m1 = s0 + (s1 - s0) * (k * 0.5 + 0.45)
                p.add(sector(149.6, 153.6, m0, m1, 10, 11.6, 0.5), LAMP, 0.3, tint=0, lod="hi")
        # trench: floor, pipes, lit windows in its walls, bridges
        for i in range(8):
            c = base - D(45) + D(90) * (i + 0.5) / 8
            if i % 2 == 0:  # the inner lamp band: long panes behind armour ribs, a bridge between each two
                m = c + D(90) / 16
                p.add(sector(108.2, 115.2, m - D(9.6), m + D(9.6), Z_TRENCH, 7.0, 0.6), DARK, 0.4, tint=0)
                p.add(sector(110.4, 113.0, m - D(9.2), m + D(9.2), 6.8, 7.6, 0.2), GLOW, 0, tint=0, lod="hi")
                for k in range(-2, 3): p.add(turned(box(111.7, 0, 6.8, 8.6, 0.9, 1.6), m + k * D(3.8)), DARK, 0.15, lod="hi")
                p.add(turned(box(112.4, 0, 4, 21, 3.4, 9.6, inset=0.6), m + D(90) / 8), STEEL if i % 4 else DARK, 0.4)
            for w in range(3):
                x, y = pol(121.6, c + D((w - 1) * 2.2)); p.add(box(x, y, 6, 1.1, 2.6, 5.5, rot=c), WINDOW, 0, tint=0, lod="hi")
        # inner armour: four big plates a quarter, rising to the collar
        for i in range(4):
            s0, s1 = base - D(45) + D(90) * i / 4 + D(0.4), base - D(45) + D(90) * (i + 1) / 4 - D(0.4)
            mid = (s0 + s1) / 2; dz = rng.choice((0, 0.8, -0.5, 0))
            p.add(sector(84.6, 103, s0, s1, 3, Z_DECK - 1 + dz, 1.0, z1in=Z_DECK + 1 + dz), DARK, 0.7, tint=0.2, cuts=[((0, 0), (-math.sin(mid), math.cos(mid)))] if i % 3 == 0 else [], gap=0.7)
            p.add(sector(68, 83.4, s0, s1, 3, Z_DECK + 1.6, 1.0, z1in=Z_DECK + 3.4), DARK, 0.7, tint=0.2)
            greeble(p, rng, 94, mid + D(4), 9, 11, Z_DECK + dz, solid=False); greeble(p, rng, 94, mid - D(5), 9, 11, Z_DECK + dz, solid=False)
            greeble(p, rng, 76, mid, 13, 8.5, Z_DECK + 2.3, solid=False)
            for w in range(4):
                x, y = pol(101.2, s0 + (s1 - s0) * (w + 1) / 5); p.add(box(x, y, Z_DECK - 1.2 + dz, 1.0, 2.2, 0.8, rot=mid), WINDOW, 0, tint=0, lod="hi")
        # hinge blocks on the collar (the petals open over the four sides, between the arms)
        for t in (-1, 1): p.add(turned(box(HINGE_R + 3.5, t * 11, 14, 8, 6, 8.5, inset=0.8), base), STEEL, 0.6)
        p.add(turned(rod((HINGE_R + 1.5, -16, 20), (HINGE_R + 1.5, 16, 20), 1.5, 12), base), DARK, 0)
        # cowl over the arm's root: the arm slides out from under it
        c = base + D(45)
        w = ARM_W / 2 + 3.2
        cow = [(126, -w * 0.72), (133, -w), (DECK_R - 1.2, -w), (DECK_R - 1.2, w), (133, w), (126, w * 0.72)]
        p.add(turned(prism(cow, 3, 20, 2.0), c), DARK, 0.9, tint=0.05, lobevel=0.9)  # the arm slides out from under this edge
        p.add(turned(prism([(131, -w * 0.62), (DECK_R - 6, -w * 0.62), (DECK_R - 6, w * 0.62), (131, w * 0.62)], 20, Z_COWL, 1.0), c), STEEL, 0.6)
        p.add(turned(box(143, 0, Z_COWL, 14, 15, 1.4, inset=0.5), c), DARK, 0.4)
        for i in range(6): p.add(turned(box(138 + i * 2.0, 0, Z_COWL + 1.2, 0.8, 13, 0.7), c), STEEL, 0.1, lod="hi")
        for t in (-1, 1):
            p.add(turned(box(147, t * (w - 4.6), 19.6, 16, 3.0, 1.2, inset=0.4), c), LAMP, 0.3, tint=0, lod="hi")
            for x in (136, 143, 150, 156): p.add(turned(dome(x, t * (w - 1.6), 19.3, 0.6, 0.5, 10, 3), c), STEEL, lod="hi")
        p.add(turned(box(DECK_R - 3.4, 0, 1.5, 3.2, 2 * w - 5, 15.5), c), HOLE, 0)
    for r, z, t in ((105.4, 6.6, 1.0), (118.4, 6.4, 1.1), (120.2, 9.2, 0.7)):
        p.add(ring(r - t, r + t, z - t, z + t, 96), STEEL, 0.5, tint=0.05, lobevel=0)
    # collar round the well, its lamp ring, and the empty well: a dark shaft with ribs and a dead hub
    p.add(ring(WELL_R + 0.2, 66.4, 3, 18.5, 96, z1in=20), STEEL, 1.0, tint=0)
    p.add(ring(WELL_R + 2.0, HINGE_R - 1.4, 19.2, 20.8, 96), LAMP, 0.4, tint=0, lobevel=0)
    for i in range(48):
        a = i * D(7.5)
        if min(abs((a + D(45)) % D(90) - D(45)), 9) > D(17): p.add(dome(*pol(63.4, a), 18.6, 0.8, 0.6, 10, 3), DARK, lod="hi")
    p.add(ring(WELL_R - 4.5, WELL_R + 0.4, Z_WELL, 9, 96, z1in=4), DARK, 0.4, tint=0)
    p.add(disc(0, 0, Z_TRENCH - 0.5, WELL_R - 4, 0.8, 64), HOLE, 0, tint=0)
    for i in range(16):
        a = i * D(22.5)
        p.add(turned(box(28, 0, Z_TRENCH, 33, 2.0 if i % 2 else 3.2, 1.6 if i % 2 else 2.6, inset=0.3), a), DARK, 0.3)
        p.add(turned(box(41, 0, Z_TRENCH, 5, 5.4, 3.6, inset=0.6), a + D(11.25)), STEEL if i % 2 else DARK, 0.3)
    p.add(ring(24, 27, 5, 8, 64), DARK, 0.5); p.add(ring(34, 35.6, 5, 7.6, 64), STEEL, 0.4)
    p.add(disc(0, 0, 5, 12.5, 4, 32, 9.5), STEEL, 0.6); p.add(tube((0, 0, 8), (0, 0, 12), 7.6, 4.6, 32), DARK, 0); p.add(disc(0, 0, 8, 4.6, 0.5, 24), HOLE, 0)
    for i in range(8): p.add(turned(rod((9, 0, 8), (24.5, 0, 6.4), 0.9, 8), i * D(45) + 0.2), STEEL, 0)

def arm_outline(d=0.0, x0=-6.0, n=20):
    """The arm's hit shape: 46 wide from the deck's edge, with a round end at 240 (x from the deck's edge)."""
    r = ARM_W / 2 - d; cx = GUN_AT - DECK_R
    return [(x0, -r)] + [(cx + r * math.sin(t), -r * math.cos(t)) for t in [math.pi * i / n for i in range(n + 1)]] + [(x0, r)]

ARM_HIT = [(20, 12, 15), (50, -13, 13), (36, -20, 9), (72, 10, 11)]

def arm(p, hurt):
    rng = random.Random(5); cx = GUN_AT - DECK_R; x0 = -34
    lost = (lambda c: any(math.hypot(c.x - hx, c.y - hy) < r * 0.95 for hx, hy, r in ARM_HIT)) if hurt else None
    skip = lambda x, y, m=1.0: hurt and any(math.hypot(x - hx, y - hy) < r * m for hx, hy, r in ARM_HIT)
    p.add(prism(arm_outline(0, x0), 1.5, 5.5, 0.8), DARK, 0.7, tint=0)                     # the full hit shape
    p.add(prism(arm_outline(3.4, x0), 5, 6.8, 0.3), BURNT if hurt else HOLE, 0, tint=0)
    for i in range(19): p.add(box(x0 + 3 + i * 4.8, 0, 6.4, 1.7, 2 * (ARM_W / 2 - 4) if i < 15 else 22, 2.2, inset=0.2), DARK if not hurt else STEEL, 0.25, lod="hi")  # ribs
    for y in (-14, -9, 9, 14): p.add(rod((x0, y, 8.6), (cx - 6, y, 8.6), 0.9, 8), STEEL if abs(y) < 10 else DARK, 0)
    # side armour in plates, the lamp stripe along each edge
    for s in (1, -1):
        for i in range(7):
            a, b = x0 + 2 + i * 12.6, x0 + 13.4 + i * 12.6
            if b > cx + 2: break
            y0, y1 = 14.2, ARM_W / 2 - 0.9
            pts = [(a, y0), (b, y0), (b, y1), (a, y1)] if s > 0 else [(a, -y1), (b, -y1), (b, -y0), (a, -y0)]
            p.add(prism(pts, 5, 11.6 + rng.choice((0, 0.5)), 0.9), DARK, 0.55, tint=0.22, drop=lost)
            if not skip((a + b) / 2, s * 18.6): p.add(box((a + b) / 2, s * 18.6, 11.2, 8.8, 3.4, 1.3, inset=0.4), LAMP, 0.3, tint=0, lod="hi")
            if not skip((a + b) / 2, s * 15.4): p.rivets([(a + 1.2, s * 15.4), (b - 1.2, s * 15.4)], 11.6, 0.5)
    # the boom's back: a raised steel spine with hatches, narrowing to the pod
    for i, (a, b, w, m) in enumerate(((x0, -4, 9.5, DARK), (-3, 14, 11.5, STEEL), (15, 32, 10, DARK), (33, 42, 8.5, STEEL))):
        p.add(prism([(a, -w), (b, -w + 1), (b, w - 1), (a, w)], 6, 14.2 - (i % 2) * 0.6, 1.0), m, 0.6, tint=0.15, drop=lost, cuts=[(((a + b) / 2, 0), (1, 0)), ((0, 0), (0, 1))] if hurt else [], gap=0.7)
        if not skip((a + b) / 2, 0, 0.6):
            p.add(box((a + b) / 2, 0, 13.6, (b - a) * 0.5, w * 0.9, 1.2, inset=0.4), STEEL if m == DARK else DARK, 0.3)
            for k in range(4): p.add(box((a + b) / 2 - (b - a) * 0.17 + k * (b - a) * 0.11, 0, 14.6, 0.8, w * 0.7, 0.5), DARK if m == DARK else STEEL, 0.1, lod="hi")
    # the round end: a turret ring in armour segments
    for i in range(7):
        a0, a1 = D(-112 + i * 32 + 0.8), D(-112 + (i + 1) * 32 - 0.8)
        b = sector(16.2, ARM_W / 2 - 0.9, a0, a1, 5, 11.4, 0.8, seg=5)
        bmesh.ops.translate(b, vec=(cx, 0, 0), verts=b.verts)
        p.add(b, DARK, 0.5, tint=0.22, drop=lost)
        m = (a0 + a1) / 2; mx, my = cx + 19.6 * math.cos(m), 19.6 * math.sin(m)
        if not skip(mx, my):
            b = sector(18.2, 20.8, a0 + D(5), a1 - D(5), 11, 12.4, 0.3, seg=4); bmesh.ops.translate(b, vec=(cx, 0, 0), verts=b.verts)
            p.add(b, LAMP, 0.25, tint=0, lod="hi")
    b = ring(12.4, 15.6, 5, 10.8, 40); bmesh.ops.translate(b, vec=(cx, 0, 0), verts=b.verts); p.add(b, STEEL, 0.5, tint=0)
    p.add(disc(cx, 0, 5, 12.6, 1.6, 32), HOLE, 0)
    if hurt:  # bent and torn bits standing out of the holes
        for hx, hy, r in ARM_HIT[:3]:
            for k in range(4):
                a = rng.uniform(0, 6.28); x, y = hx + math.cos(a) * r * 0.75, hy + math.sin(a) * r * 0.55
                p.add(prism([(x - 2.4, y - 1.6), (x + 2.6, y - 0.8), (x + 1.2, y + 1.9), (x - 1.8, y + 1.2)], 8, 11 + rng.random() * 2, 0.6), STEEL, 0.2, tint=0.3)
            p.add(rod((hx - r * 0.7, hy - 2, 9), (hx + r * 0.6, hy + 3, 10.4), 0.7, 6), DARK, 0)

def stump(p):
    """What stays when the arm breaks off: torn plates, bent ribs and pipe ends inside the root."""
    rng = random.Random(9); x0 = -8
    edge = [(x0, -23), (3, -23), (7, -18), (3.5, -13), (9, -8), (5, -3), (11, 2), (6, 8), (10, 13), (4.5, 17), (8, 23), (x0, 23)]
    p.add(prism(edge, 1.5, 6, 0.8), BURNT, 0.4)
    for i in range(3): p.add(box(x0 + 3 + i * 4, 0, 5.6, 1.6, 36 - i * 6, 2.4, inset=0.2), DARK, 0.25)
    for y in (-14, -9, -3, 4, 9, 14):
        L = rng.uniform(5, 15); p.add(rod((x0, y, 8), (L * 0.6, y + rng.uniform(-1, 1), 8.6), 1.0, 8), STEEL, 0)
        p.add(rod((L * 0.6, y, 8.5), (L, y + rng.uniform(-3.5, 3.5), 11), 0.9, 8, 0.6), STEEL, 0)
    for y, w, L in ((-18.6, 7, 6), (18, 8, 9), (-6, 9, 4), (7, 10, 7)):
        p.add(prism([(x0, y - w / 2), (L - 3, y - w / 2), (L, y - w / 5), (L - 4, y + w / 6), (L - 1, y + w / 2), (x0, y + w / 2)], 8, 12.5, 0.6), DARK, 0.35, tint=0.25)

def gun(p, hurt):
    p.add(disc(0, 0, 4, 12, 6, 32, 11), DARK, 0.6, tint=0)
    p.add(prism([(-10.5, -6), (-7, -9.4), (5, -9.4), (9.5, -6.2), (9.5, 6.2), (5, 9.4), (-7, 9.4), (-10.5, 6)], 9.6, 14.6, 1.4), STEEL, 0.6)
    p.add(box(-2.6, 0, 14.4, 8.4, 6.4, 1.3, inset=0.5), DARK, 0.3)
    for i in range(4): p.add(box(-5.4 + i * 1.8, 0, 15.5, 0.8, 5, 0.6), STEEL, 0.1, lod="hi")
    p.add(box(5.6, 0, 14.4, 2.6, 3, 1.1, inset=0.3), GLASS, 0.2)
    for s in (1, -1):
        y = 5.2 * s; bent = hurt and s < 0
        p.add(box(6.8, y, 11, 6.4, 4.4, 3.8, inset=0.5), DARK, 0.4)
        tip = (22.6, y, 13) if not bent else (19.0, y - 3.4, 11.6)
        p.add(rod((9, y, 13), (15.4, y, 13), 2.7, 16), STEEL, 0)
        d = (Vector(tip) - Vector((15, y, 13))).normalized()
        p.add(tube((15, y, 13), tip, 2.05, 1.0, 16), STEEL, 0)
        p.add(tube(Vector(tip) - d * 4.0, tip, 2.75, 1.2, 16), STEEL, 0); p.add(tube(Vector(tip) - d * 4.9, Vector(tip) - d * 4.0, 2.4, 1.2, 16), DARK, 0)
        p.add(box(-8, 7.2 * s, 13, 4, 2, 1.6, inset=0.3), DARK, 0.25)
    p.rivets([(-8.5, -4), (-8.5, 4), (7.4, -1.2), (7.4, 1.2), (1.5, 7.2), (1.5, -7.2), (-5, 7.2), (-5, -7.2)], 14.3, 0.5)

def petal_shape(d=0.0):
    """A quarter of the lid, hinge at the origin, tip at x = -HINGE_R + a little."""
    n = 10; a = D(45); g = 0.7 + d
    P = [(-HINGE_R + (HINGE_R - d) * math.cos(t), (HINGE_R - d) * math.sin(t)) for t in [-a + 2 * a * i / n for i in range(n + 1)]]
    # pull the straight sides in by g, and cut the tip where the four meet
    tip = -HINGE_R + 5 + d
    P = [(x - 0.0, y * (1 - g / max(8, abs(P[0][1])))) for x, y in P]
    return P + [(tip, 3.6 - g), (tip, -3.6 + g)]

def slope(bm, h):
    """The lid rises towards its middle."""
    for v in bm.verts: v.co.z += h * smooth(0, 1, np.float32(-v.co.x / HINGE_R)) if v.co.x < 0 else 0
    return bm

def petal(p):
    # light from inside leaks out along the seams
    p.add(slope(bmesh_sub(prism(petal_shape(-0.62), -0.6, 0.5)), 9), LAMP, 0, tint=0)
    p.add(slope(bmesh_sub(prism(petal_shape(), 0, 3, 0.8)), 9), STEEL, 0.6, tint=0)
    for i, (d, x) in enumerate(((3.2, None),)):
        S = petal_shape(3.0)
        p.add(slope(bmesh_sub(prism(S, 2.6, 4.6, 0.8)), 9), DARK, 0.5, cuts=[((-17, 0), (1, 0)), ((-32, 0), (1, 0)), ((-9, 0), (0, 1))], gap=1.0, tint=0.2)
    p.add(slope(bmesh_sub(box(-24, 0, 4.2, 34, 5.2, 1.6, inset=0.6)), 9), STEEL, 0.4)
    p.add(slope(bmesh_sub(box(-24, 0, 5.6, 26, 2.2, 1.0, inset=0.3)), 9), LAMP, 0.2, tint=0)
    for s in (1, -1):
        p.add(slope(box(-11, 14 * s, 4.4, 7, 7, 1.2, inset=0.5), 9), STEEL, 0.35)
        for i in range(4): p.add(slope(box(-13.4 + i * 1.7, 14 * s, 5.4, 0.7, 5.4, 0.7), 9), DARK, 0.1, lod="hi")
        p.add(rod((-1, 11 * s, 2.5), (-14, 7 * s, 5.8), 1.2, 10), STEEL, 0)
        for x, y in ((-4, 22), (-8, 26), (-21, 17), (-27, 12), (-35, 6.4), (-4, 7), (-20, 5)): p.add(dome(x, y * s, 4.2 + 9 * float(smooth(0, 1, np.float32(-x / HINGE_R))), 0.7, 0.5, 10, 3), STEEL, lod="hi")

def bmesh_sub(b):
    """Slices a flat shape every few px along x, so it can follow the lid's curve."""
    for x in range(-52, 0, 6):
        bmesh.ops.bisect_plane(b, geom=list(b.verts) + list(b.edges) + list(b.faces), plane_co=(x, 0, 0), plane_no=(1, 0, 0), dist=1e-4)
    return b

def petal_in(p):
    """The petal's inside, seen when it lies open: a ribbed frame with rams. Modelled face up, mirrored about the hinge."""
    S = [(-x, y) for x, y in petal_shape()][::-1]; I = [(-x, y) for x, y in petal_shape(3.4)][::-1]
    p.add(prism(S, 0, 3, 0.8), STEEL, 0.6, tint=0)
    p.add(prism(I, 2.9, 3.3, 0.1), HOLE, 0, tint=0)
    for r in (13, 24, 35): p.add(clipped_rib(r), DARK, 0.4)
    for a in (-0.52, 0, 0.52): p.add(turned(box(-23, 0, 3, 38, 3.0, 2.6, inset=0.5), a, (HINGE_R, 0)) if False else rib_line(a), STEEL, 0.4)
    for s in (1, -1): p.add(rod((2, 10 * s, 5), (22, 5 * s, 6.4), 1.5, 12), STEEL, 0); p.add(rod((2, 10 * s, 5), (12, 7.5 * s, 5.8), 2.2, 12), DARK, 0)

def clipped_rib(x):
    w = max(2.0, (HINGE_R - x) * 0.93)
    return box(x, 0, 3, 2.6, 2 * w * 0.86, 2.2, inset=0.4)

def rib_line(a):
    x0, x1 = 4.0, HINGE_R - 9
    f = lambda x: (HINGE_R - x) * math.tan(a * 1.15)
    n = 1.4
    return prism([(x0, f(x0) - n), (x1, f(x1) - n), (x1, f(x1) + n), (x0, f(x0) + n)], 3, 5.8, 0.4)

def scorch(x, y, n, part):
    z = np.zeros_like(x)
    if part == "arm_hurt":
        for hx, hy, r in ARM_HIT: z = np.maximum(z, smooth(1.75, 0.7, np.hypot(x - hx, y - hy) / r + (n - 0.5) * 1.5))
        return z * 0.92, z
    if part == "arm":  # shown when it is below two thirds of its health: scorched plates, a split along the spine, one lamp dead
        o = z
        for hx, hy, r in [(14, 13, 11), (46, -15, 13), (62, 9, 10), (24, -4, 8)]: o = np.maximum(o, smooth(1.6, 0.65, np.hypot(x - hx, y - hy) / r + (n - 0.5) * 1.6))
        o = np.maximum(o, smooth(1.3, 0.4, np.abs(y - 3.5 + (n - 0.5) * 9)) * (x > 10) * (x < 60)); lamp = (np.abs(x - 36.7) < 6) * (y < -16)
        return z, np.maximum(o * 0.88, lamp * 1.0)
    if part == "stump": return smooth(-12, 2, x + (n - 0.5) * 14) * 0.85, z
    if part == "gun_hurt": return smooth(1.6, 0.6, np.hypot(x - 8, y + 6) / 8 + (n - 0.5)) * 0.9, z
    if part == "deck":  # the order in which the deck chars when the orb blows: out from the well in tongues
        r = np.hypot(x, y); a = np.arctan2(y, x)
        t = 0.5 + 0.5 * np.sin(a * 7 + 1.3 * np.sin(a * 3)) * np.sin(a * 5 + 2)
        return z, np.clip(1.15 - (r - 40) / (62 + 60 * t) + (n - 0.5) * 0.9, 0, 1)
    return z, z

def shade(x, y, part):
    """Dark where ships fly over it (the deck, its collar and the lid), lighter on the guns, so both read."""
    r = np.hypot(x, y)
    if part == "deck":
        lid = smooth(70, 66, r); rim = smooth(153, 156, r)
        return (0.62 * (1 - lid) + 0.40 * lid) * (1 - rim) + 0.95 * rim
    if part.startswith("petal"): return np.full_like(x, 0.42)
    if part.startswith("gun"): return 0.8 + 0.32 * smooth(8.5, 10, x)
    if part.startswith("arm"): return np.full_like(x, 0.72)
    return np.ones_like(x)

def build(out_models, out_tex):
    dk = Sheet("station_deck", 2 * DECK_R + 6, 1280, scorch=scorch, shade=shade, keep=1024)
    c = DECK_R + 3; d = dk.part("deck", (c, c), (c, c)); d.only = "hi"; deck(d); d.only = "lo"; LITE[0] = True; deck(d); LITE[0] = False; bake(dk, out_tex, 3)
    pr = Sheet("station_parts", 230, 1024, scorch=scorch, shade=shade)
    a, h = pr.part("arm", (38, 27), (82, 25)), pr.part("arm_hurt", (38, 79), (82, 25))
    for p, hurt in ((a, False), (h, True)):
        p.only = "hi"; arm(p, hurt); p.only = "lo"; LITE[0] = True; arm(p, hurt); LITE[0] = False
    s = pr.part("stump", (146, 27), (18, 25)); stump(s)
    g = pr.part("gun", (188, 27), (25, 14)); gun(g, False)
    gh = pr.part("gun_hurt", (188, 58), (25, 14)); gun(gh, True)
    pe = pr.part("petal", (62, 150), (60, 42)); petal(pe)
    pi = pr.part("petal_in", (74, 150), (0, 0)); pi.at.x = 82; pi.half = (56, 42); petal_in(pi)
    pe.half = (57, 42); pe.at.x = 60
    bake(pr, out_tex, 2.5)
    # the piece that breaks off: the damaged arm outside a ragged line at its root
    off = h.lo.copy()
    for p, n in (((7, 0, 0), (1, 0.18, 0)), ((5, 0, 0), (1, -0.25, 0))):
        b = clip(off, p, n, True); off.free(); off = b
    objs = [d.mesh(), a.mesh(), h.mesh(), h.mesh("arm_off", off, bottom=True), s.mesh(), g.mesh(), gh.mesh(), pe.mesh(), pi.mesh()]
    export(out_models + "/station.glb", objs)
