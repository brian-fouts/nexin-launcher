"""City parts for Nexin Tanks on top of bakekit.py: more materials, roofs, props, and the passes a building needs.
Units are tiles, +x right, +y up the screen, z up. A building's middle is 0,0; its bay is y -3..-1."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bakekit
from bakekit import *
from kit import sector  # noqa: F401

# colour, photo grain, how strong it is, wear on edges, roughness
MATS.update({
    "roof": ("#434446", "Concrete034", 0.9, 0.0, 0.95),
    "ballast": ("#625f59", "Concrete034", 1.2, 0.0, 0.95),
    "tarmac": ("#302f2f", "Concrete034", 0.9, 0.0, 0.95),
    "white": ("#c8c6be", "PaintedMetal006", 0.12, 0.5, 0.85),
    "bright": ("#dedcd3", "PaintedMetal006", 0.06, 0.25, 0.85),
    "tin": ("#8b8d8c", "Metal032", 0.5, 0.3, 0.8),
    "brick": ("#64483c", "Concrete034", 0.6, 0.0, 0.95),
    "copper": ("#855a42", "Metal032", 0.4, 0.5, 0.65),
    "khaki": ("#66644b", "PaintedMetal006", 0.2, 0.6, 0.9),
    "cloth": ("#7a6e4e", "Concrete034", 0.7, 0.0, 0.95),
    "strap": ("#38322a", "Concrete034", 0.4, 0.0, 0.95),
    "warn": ("#94432f", "PaintedMetal006", 0.2, 0.7, 0.85),
    "ochre": ("#b08a35", "PaintedMetal006", 0.2, 0.7, 0.85),
    "pane": ("#9fb4b8", None, 0, 0.0, 0.5),      # roof glass with the light on under it
    "paneoff": ("#33424a", None, 0, 0.0, 0.5),
    "lamp": ("#fff3cf", None, 0, 0.0, 0.5),
    "lens": ("#d8433a", None, 0, 0.0, 0.5),
    "alarm": ("#ff5a45", None, 0, 0.0, 0.5),
    "cold": ("#d6c8ff", None, 0, 0.0, 0.5),
    # the items' own colours, so that no two look alike from above
    "sand": ("#c0a056", "PaintedMetal006", 0.15, 0.6, 0.9),
    "slate": ("#353c4a", "PaintedMetal006", 0.15, 0.5, 0.85),
    "azure": ("#6f8fc4", "PaintedMetal006", 0.12, 0.5, 0.85),
    "forest": ("#3f6b3c", "PaintedMetal006", 0.15, 0.6, 0.85),
    "scarlet": ("#b8362a", "PaintedMetal006", 0.10, 0.4, 0.85),
    "orange": ("#d9762b", "PaintedMetal006", 0.10, 0.4, 0.85),
    "soot": ("#26262a", "PaintedMetal006", 0.10, 0.6, 0.85),
    "pale": ("#b9b5aa", "Concrete034", 0.5, 0.0, 0.95),
    "plasma": ("#7dff5e", None, 0, 0.0, 0.5),
    "arc": ("#63dcf0", None, 0, 0.0, 0.5),
    "earth": ("#4b463f", "Concrete034", 1.2, 0.0, 0.95),
})
LIT = {"pane", "lamp"}

def _worn():
    """Paint on the road: the same as `paint`, with much more of it driven off."""
    if "roadpaint" in bakekit._mats: return
    m = material("paint").copy(); m.name = "roadpaint"
    for n in m.node_tree.nodes:
        if n.type == "MAP_RANGE" and abs(n.inputs["From Min"].default_value - 0.665) < 1e-4: n.inputs["From Min"].default_value = 0.575; n.inputs["From Max"].default_value = 0.62
    bakekit._mats["roadpaint"] = m

class City(Model):
    """A model whose parts can be placed as a group (`xf`) and take other materials (`swap`)."""
    def __init__(self, name): super().__init__(name); self.xf = None; self.swap = {}; self.info = {}
    def add(self, bm, mat, bevel=0.0, seg=2, xf=None, smooth=False):
        mat = self.swap.get(mat, mat)
        if mat == "roadpaint": _worn()
        if bevel: bev(bm, bevel, seg)
        if xf is not None: bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        if self.xf is not None: bmesh.ops.transform(bm, matrix=self.xf, verts=bm.verts)
        Model.add(self, bm, mat, smooth=smooth)
    def at(self, x=0, y=0, z=0, turn=0.0, scale=1.0, tilt=None):
        """with m.at(...): the parts inside are placed there."""
        m = self
        class _At:
            def __enter__(s):
                s.old = m.xf; X = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z")
                if tilt: X = X @ Matrix.Rotation(tilt[1], 4, "Y") @ Matrix.Rotation(tilt[0], 4, "X")
                X = X @ Matrix.Scale(scale, 4); m.xf = X if s.old is None else s.old @ X
            def __exit__(s, *a): m.xf = s.old
        return _At()

def rect(x0, y0, x1, y1, z, h, **k): return box((x0 + x1) / 2, (y0 + y1) / 2, z, x1 - x0, y1 - y0, h, **k)

def sheet(pts, thick=0.03):
    bm = bmesh.new(); a = [bm.verts.new(p) for p in pts]; b = [bm.verts.new((p[0], p[1], p[2] - thick)) for p in pts]; n = len(pts)
    bm.faces.new(a); bm.faces.new(b[::-1])
    for i in range(n): bm.faces.new((b[i], b[(i + 1) % n], a[(i + 1) % n], a[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm

def panels(m, x0, y0, x1, y1, z, nx, ny, mat="paint", h=0.03, gap=0.02, skip=()):
    """Roof plates side by side, their seams open."""
    w, d = (x1 - x0) / nx, (y1 - y0) / ny
    for i in range(nx):
        for j in range(ny):
            if (i, j) not in skip: m.add(rect(x0 + i * w + gap / 2, y0 + j * d + gap / 2, x0 + (i + 1) * w - gap / 2, y0 + (j + 1) * d - gap / 2, z, h), mat, min(0.010, h / 3))

def parapet(m, x0, y0, x1, y1, z, h=0.12, w=0.10, mat="concrete"):
    for a in ((x0, y0, x1, y0 + w), (x0, y1 - w, x1, y1), (x0, y0 + w, x0 + w, y1 - w), (x1 - w, y0 + w, x1, y1 - w)): m.add(rect(*a, z, h), mat, 0.012)

def block(m, x0, y0, x1, y1, z, roof="roof", edge="concrete", wall="brick", h=0.12, w=0.10):
    m.add(rect(x0, y0, x1, y1, 0, z), wall); m.add(rect(x0 + w / 2, y0 + w / 2, x1 - w / 2, y1 - w / 2, z - 0.05, 0.06), roof); parapet(m, x0, y0, x1, y1, z, h, w, edge)

def gable(m, x0, y0, x1, y1, z, rise, along="x", mat="paint", seams=0.32, wall="brick"):
    """A pitched roof of seamed plates over a block, its ridge along x or y."""
    m.add(rect(x0 + 0.06, y0 + 0.06, x1 - 0.06, y1 - 0.06, 0, z), wall)
    f = (lambda u, v, w: (u, v, w)) if along == "x" else (lambda u, v, w: (v, u, w))
    (u0, u1), (v0, v1) = ((x0, x1), (y0, y1)) if along == "x" else ((y0, y1), (x0, x1)); mid = (v0 + v1) / 2; n = max(1, round((u1 - u0) / seams)); s = (u1 - u0) / n
    for i in range(n):
        a, b = u0 + i * s + 0.008, u0 + (i + 1) * s - 0.008
        for v in (v0, v1): m.add(sheet([f(a, v, z), f(b, v, z), f(b, mid, z + rise), f(a, mid, z + rise)]), mat, 0.006)
        if i:
            for v in (v0, v1): m.add(rod(f(u0 + i * s, v, z + 0.012), f(u0 + i * s, mid, z + rise + 0.012), 0.014, 6), mat)
    m.add(rod(f(u0, mid, z + rise), f(u1, mid, z + rise), 0.045, 8), "tin")
    for v in (v0 - 0.02, v1 + 0.02): m.add(rod(f(u0, v, z - 0.01), f(u1, v, z - 0.01), 0.030, 8), "dark")  # gutters
    for u in (u0, u1): 
        for v in (v0, v1): m.add(rod(f(u, v, z + 0.01), f(u, mid, z + rise + 0.01), 0.026, 6), "tin")

def aircon(m, x, y, z, turn=0.0, s=1.0, fans=1):
    with m.at(x, y, z, turn, s):
        L = 0.42 * fans + 0.10
        m.add(box(0, 0, 0.05, L, 0.46, 0.24), "white", 0.015); m.both(lambda q: box(q * (L / 2 - 0.06), 0, 0, 0.05, 0.50, 0.06), "dark")
        for k in range(fans):
            cx = (k - (fans - 1) / 2) * 0.42
            m.add(disc(cx, 0, 0.285, 0.185, 0.012, 24), "grille"); m.add(tube((cx, 0, 0.28), (cx, 0, 0.315), 0.200, 0.180, 24), "tin")
            for a in range(5): m.add(box(0.085, 0, 0, 0.15, 0.07, 0.006, inset=0.002), "slat", xf=Matrix.Translation((cx, 0, 0.300)) @ Matrix.Rotation(a * 2 * math.pi / 5 + x * 3 + k, 4, "Z") @ Matrix.Rotation(0.35, 4, "X"))
            m.add(disc(cx, 0, 0.30, 0.04, 0.02, 12), "steel")
            for q in (-0.09, 0.09): m.add(rod((cx - 0.17, q, 0.322), (cx + 0.17, q, 0.322), 0.006, 6), "steel")

def cowl(m, x, y, z, r=0.10, h=0.16):
    m.add(rod((x, y, z), (x, y, z + h), r * 0.6, 14), "tin"); m.add(disc(x, y, z + h, r, 0.03, 18), "tin", 0.006); m.add(disc(x, y, z + h + 0.03, r * 0.95, 0.05, 18, r2=r * 0.25), "tin"); m.add(disc(x, y, z, r * 1.25, 0.02, 18), "dark")

def skylight(m, x0, y0, x1, y1, z, nx, ny, frame="white", glass="pane", ridge=0.10):
    """Glass over a low ridge along x, in a frame."""
    m.add(rect(x0 - 0.05, y0 - 0.05, x1 + 0.05, y1 + 0.05, z, 0.07), frame, 0.012); mid = (y0 + y1) / 2; w = (x1 - x0) / nx
    for i in range(nx):
        a, b = x0 + i * w + 0.02, x0 + (i + 1) * w - 0.02
        for ya, yb, s in ((y0, mid - 0.015, 0), (y1, mid + 0.015, 1)):
            for j in range(ny):
                p, q = ya + (yb - ya) * j / ny, ya + (yb - ya) * (j + 1) / ny; e = 0.012 * (1 if yb > ya else -1); hz = lambda y: z + 0.075 + ridge * abs(y - ya) / abs(yb - ya)
                m.add(sheet([(a, p + e, hz(p + e)), (b, p + e, hz(p + e)), (b, q - e, hz(q - e)), (a, q - e, hz(q - e))], 0.008), glass)
    for i in range(nx + 1):
        for yy in (y0, y1): m.add(rod((x0 + i * w, yy, z + 0.075), (x0 + i * w, mid, z + 0.085 + ridge), 0.016, 6), frame)
    m.add(rod((x0, mid, z + 0.085 + ridge), (x1, mid, z + 0.085 + ridge), 0.026, 8), frame)

def duct(m, pts, z, w=0.26, h=0.20, mat="white"):
    """A square air duct along corner points, flanged every so often."""
    for i, ((ax, ay), (bx, by)) in enumerate(zip(pts, pts[1:])):
        z += 0.012 * (i > 0)  # two tops never lie in one plane
        L = math.hypot(bx - ax, by - ay); t = math.atan2(by - ay, bx - ax); n = max(1, round(L / 0.5))
        m.add(box((ax + bx) / 2, (ay + by) / 2, z + 0.05, L + w, w, h, rot=t), mat, 0.012)
        for k in range(1, n): m.add(box(ax + (bx - ax) * k / n, ay + (by - ay) * k / n, z + 0.04, 0.035, w + 0.05, h + 0.03, rot=t), "tin", 0.005)

def pipe(m, pts, r=0.06, mat="steel", flanges=True):
    P = [Vector(p) for p in pts]
    for a, b in zip(P, P[1:]):
        m.add(rod(a, b, r, 14), mat, smooth=True)
        if flanges:
            d = (b - a); L = d.length; d = d / L
            for k in range(max(1, round(L / 0.7))): c = a + d * (0.12 + k * 0.7); m.add(rod(c - d * 0.02, c + d * 0.02, r * 1.4, 14), mat, 0.003)
    for p in P[1:-1]: m.add(dome(p.x, p.y, p.z, r * 1.12, r * 1.12, 14, 5), mat, smooth=True)

def lamp(m, x, y, z, r=0.10):
    """A flood lamp seen from above: light painted on, no glow."""
    m.add(disc(x, y, z, r * 1.45, 0.05, 20), "dark", 0.008); m.add(disc(x, y, z + 0.05, r, 0.012, 18), "lamp"); 
    for a in (0.4, 1.97): m.add(rod((x - r * math.cos(a), y - r * math.sin(a), z + 0.07), (x + r * math.cos(a), y + r * math.sin(a), z + 0.07), 0.009, 6), "steel")

def rail(m, pts, z, h=0.22, close=False):
    P = [Vector((x, y, z)) for x, y in pts]; P += P[:1] if close else []
    for a, b in zip(P, P[1:]):
        n = max(1, round((b - a).length / 0.4))
        for k in range(n + 1): p = a + (b - a) * k / n; m.add(rod(p, p + Vector((0, 0, h)), 0.012, 6), "ochre")
        for q in (h, h * 0.55): m.add(rod(a + Vector((0, 0, q)), b + Vector((0, 0, q)), 0.012, 6), "ochre")

def dish(m, x, y, z, r=0.55, turn=0.6, tilt=0.5):
    """A radio dish on its foot, looking up and to one side."""
    m.add(disc(x, y, z, r * 0.45, 0.06, 24), "concrete", 0.01); m.add(rod((x, y, z), (x, y, z + 0.30), r * 0.13, 14), "steel")
    X = Matrix.Translation((x, y, z + 0.34)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(tilt, 4, "Y")
    bm = bmesh.new(); seg, rings = 36, 6; R = [[bm.verts.new((r * k / rings * math.cos(2 * math.pi * i / seg), r * k / rings * math.sin(2 * math.pi * i / seg), 0.30 * r * (k / rings) ** 2)) for i in range(seg)] for k in range(1, rings + 1)]
    c = bm.verts.new((0, 0, 0))
    for i in range(seg):
        bm.faces.new((c, R[0][i], R[0][(i + 1) % seg]))
        for a, b in zip(R, R[1:]): bm.faces.new((a[i], b[i], b[(i + 1) % seg], a[(i + 1) % seg]))
    m.add(bm, "bright", xf=X, smooth=True)
    e = 0.30 * r; m.add(tube((0, 0, e - 0.015), (0, 0, e + 0.015), r * 1.03, r * 0.98, 36), "tin", xf=X)
    for a in (0.5, 2.6, 4.7): m.add(rod((r * 0.92 * math.cos(a), r * 0.92 * math.sin(a), e), (0, 0, r * 0.85), 0.014, 6), "gun", xf=X)
    m.add(rod((0, 0, r * 0.72), (0, 0, r * 0.95), 0.05, 12), "gun", xf=X)
    for a in range(8): t = a * math.pi / 4; m.add(rod((r * 0.1 * math.cos(t), r * 0.1 * math.sin(t), 0.008), (r * 0.6 * math.cos(t), r * 0.6 * math.sin(t), 0.30 * r * 0.36 + 0.004), 0.007, 6), "tin", xf=X)

def mast(m, x, y, z, h, s=0.16):
    """A lattice mast: square, narrowing, with cross arms and guy wires."""
    n = 5; c = lambda k, i: Vector((x + (s * (1 - 0.6 * k / n)) * (1, 1, -1, -1)[i % 4], y + (s * (1 - 0.6 * k / n)) * (1, -1, -1, 1)[i % 4], z + h * k / n))
    for i in range(4): m.add(rod(c(0, i), c(n, i), 0.020, 6), "warn")
    for k in range(n):
        for i in range(4): m.add(rod(c(k, i), c(k + 1, i + 1), 0.010, 6), "bright" if k % 2 else "warn"); m.add(rod(c(k + 1, i), c(k + 1, i + 1), 0.010, 6), "bright" if k % 2 else "warn")
    for a, L, q in ((0.3, 0.55, 0.80), (1.87, 0.42, 0.90), (0.3, 0.30, 1.0)): d = Vector((math.cos(a), math.sin(a), 0)) * L; p = Vector((x, y, z + h * q)); m.add(rod(p - d, p + d, 0.018, 8), "bright"); [m.add(rod(p + d * t - Vector((0.10 * math.sin(a), -0.10 * math.cos(a), 0)), p + d * t + Vector((0.10 * math.sin(a), -0.10 * math.cos(a), 0)), 0.010, 6), "bright") for t in (-0.9, -0.5, 0.5, 0.9)]
    m.add(disc(x, y, z + h, 0.05, 0.05, 12), "lens")

def hatch(m, x, y, z, s=0.40):
    m.add(box(x, y, z, s, s, 0.09), "tin", 0.012); m.add(box(x, y, z + 0.09, s - 0.06, s - 0.06, 0.02), "dark", 0.006); m.add(rod((x - 0.06, y - s * 0.3, z + 0.13), (x + 0.06, y - s * 0.3, z + 0.13), 0.012, 6), "steel")

def crate(m, x, y, z, s=0.30, turn=0.2, mat="wood"):
    with m.at(x, y, z, turn):
        m.add(box(0, 0, 0, s, s, s * 0.8), mat, 0.008)
        for q in (-1, 1): m.add(box(q * s * 0.42, 0, s * 0.8, s * 0.13, s, 0.012), mat, 0.003); m.add(box(0, q * s * 0.42, s * 0.8, s * 0.7, s * 0.13, 0.012), mat, 0.003)
        for q in (-0.2, 0, 0.2): m.add(box(0, q * s, s * 0.8, s * 0.7, 0.006, 0.004), "strap")

def drum(m, x, y, z, r=0.13, mat="khaki"):
    m.add(disc(x, y, z, r, 0.30, 20), mat, 0.008); m.add(tube((x, y, z + 0.29), (x, y, z + 0.32), r, r * 0.88, 20), mat); m.add(disc(x + r * 0.45, y, z + 0.30, r * 0.17, 0.015, 10), "dark")

def bay(m, floor="tarmac"):
    """The apron: flat, clearly a place to drive on; a worn painted border; joints and tyre marks are only colour."""
    for i in range(3):
        for j in range(2): m.add(rect(-3 + 0.03 + i * 1.98, -2.97 + j * 0.985, -3 + 0.03 + (i + 1) * 1.98 - 0.014, -2.97 + (j + 1) * 0.985 - 0.014, 0, 0.02), floor, 0.003)
    m.add(rect(-3, -3, 3, -1, -0.02, 0.022), "dark")
    b, w = 0.10, 0.17; z = 0.02
    for a in ((-3 + b, -3 + b, 3 - b, -3 + b + w), (-3 + b, -3 + b + w, -3 + b + w, -1.02), (3 - b - w, -3 + b + w, 3 - b, -1.02)): m.add(rect(*a, z, 0.0025), "roadpaint")

def pad(m, z):
    """Where the big item stands: a dark steel deck in the middle of rows 2 and 3, 2.5 x 2.5 tiles."""
    m.add(rect(-1.32, -0.32, 1.32, 2.32, z, 0.06), "dark", 0.012); panels(m, -1.04, -0.04, 1.04, 2.04, z + 0.04, 3, 3, "gun", 0.035, 0.025)
    for a, n in (((-1.28, 2.06, 1.28, 2.28), (4, 1)), ((-1.28, -0.28, 1.28, -0.06), (4, 1)), ((-1.28, -0.06, -1.06, 2.06), (1, 3)), ((1.06, -0.06, 1.28, 2.06), (1, 3))): panels(m, *a, z + 0.04, *n, "paint", 0.04, 0.016)  # a painted frame round it
    m.bolts([(x, 1 + y) for x in (-1.18, -0.5, 0.5, 1.18) for y in (-1.18, 1.18)] + [(x, 1 + y) for x in (-1.18, 1.18) for y in (-0.5, 0.5)], z + 0.075, 0.022, "steel")

# ------------------------------------------------------------------------------------------------------------ pictures
def _height():
    m = bpy.data.materials.new("height"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); g = nt.nodes.new("ShaderNodeNewGeometry"); s = nt.nodes.new("ShaderNodeSeparateXYZ"); d = nt.nodes.new("ShaderNodeMath"); d.operation = "DIVIDE"; d.inputs[1].default_value = 4.0
    e = nt.nodes.new("ShaderNodeEmission"); o = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(g.outputs["Position"], s.inputs[0]); nt.links.new(s.outputs[2], d.inputs[0]); nt.links.new(d.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0]); return m

def extra(name, w, h, centre=(0, 0), lit=True):
    """Two more pictures: .height (z / 4, linear, 16 bit), from which the ground shadow is worked out, and .lit (what is lamp or lit glass)."""
    sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y = 2 * w, 2 * h; cam = sc.camera; cam.data.ortho_scale = max(w, h) / PX; cam.location = (centre[0], centre[1], 20); spp = sc.cycles.samples
    vl = bpy.context.view_layer; vl.material_override = _height(); sc.view_settings.view_transform = "Raw"; sc.render.image_settings.color_depth = "16"; sc.cycles.samples = 1; sc.render.filepath = f"{RAW}/{name}.height.png"; bpy.ops.render.render(write_still=True)
    vl.material_override = None; sc.view_settings.view_transform = "Standard"; sc.render.image_settings.color_depth = "8"; sc.cycles.samples = 16
    if lit:
        for n, m in bakekit._mats.items():
            e = m.node_tree.nodes["mask"]
            for l in list(e.inputs[0].links): m.node_tree.links.remove(l)
            e.inputs[0].default_value = (1, 1, 1, 1) if n in LIT else (0, 0, 0, 1)
        mode("mask"); sc.render.filepath = f"{RAW}/{name}.lit.png"; bpy.ops.render.render(write_still=True)
    sc.cycles.samples = spp

def tell(name, **k):
    """Numbers for city.json, in tiles from the pivot, y up; city_pack.py turns them into px."""
    with open(f"{RAW}/{name}.info.json", "w") as f: json.dump(k, f)
