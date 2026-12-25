"""Nexin Nebula model kit (Blender 5, background): builds a high model and a game mesh from the same parts, then
"bakes" them straight down. The game camera only ever looks straight down, so every texture is a top view of the high
model: one orthographic render per channel, and the game mesh's UVs are its x,y. Normals are stored in object space, so
the light stays right at every heading (src/art/nebulaMaterial.ts).

Units are world px; nose = +x, up = +z. Textures out (see bake()):
  <sheet>_a  rgb bare metal/plate colour          <sheet>_n  r = nx, g = -ny (three's z), b = paint mask 4 (green team), or dim team light on unpainted sheets
  <sheet>_d  r = paint light/dirt, g = roughness, b = metalness
  <sheet>_e  r = team lamp, g = window light, b = scorch order (0 = never, 1 = first to burn)
  <sheet>_m  paint masks 1..3 (blue, orange, yellow); only for painted sheets
"""
import bpy, bmesh, math, os, random
import numpy as np
from mathutils import Vector, Matrix

SRC = os.environ.get("NEBULA_SRC", "")  # folder with the ambientCG downloads (public/art-textures/nebula/CREDITS.txt)
STEEL, PAINT, DARK, GLASS, LAMP, WINDOW, HOLE, BURNT, GLOW = range(9)

DETAIL = [1.0]  # how many sides round shapes get: turned down while a game mesh is built apart from its high model
# Game meshes seen only from straight above need no more than an outline and rough heights: u and v follow from x and y, so what
# lies inside an outline looks the same however few triangles it has. While LITE is on, a lying bar is an open half pipe of
# three faces (its outline exact), and a dome a low cone.
LITE = [False]
_n = lambda seg: seg if DETAIL[0] == 1 else max(6, round(seg * DETAIL[0] / 2) * 2)

# ---------------------------------------------------------------------------------------------- shapes (bmesh makers)
def prism(pts, z0, z1, inset=0.0, top=None):
    """An extruded outline (counter-clockwise x,y points); the top may be pulled in by `inset` or given as `top`."""
    bm = bmesh.new()
    if top is None: top = offset(pts, -inset) if inset else pts
    a = [bm.verts.new((x, y, z0)) for x, y in pts]; b = [bm.verts.new((x, y, z1)) for x, y in top]
    n = len(pts)
    bm.faces.new(b); bm.faces.new(a[::-1])
    for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def offset(pts, d):
    """Moves every edge of a counter-clockwise outline out by d (in when negative), mitre-limited."""
    out, n = [], len(pts)
    for i in range(n):
        p, q, r = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % n])
        e1, e2 = (q - p).normalized(), (r - q).normalized()
        n1, n2 = Vector((e1.y, -e1.x)), Vector((e2.y, -e2.x))
        m = n1 + n2
        m = m.normalized() if m.length > 1e-4 else n1
        out.append(tuple(q + m * d / max(0.45, m.dot(n1))))
    return out

def mirror(half):
    """A closed counter-clockwise outline from its left (+y) half, listed from nose to tail."""
    return list(half) + [(x, -y) for x, y in half if y > 1e-6][::-1]

def box(cx, cy, z0, sx, sy, sz, rot=0.0, inset=0.0):
    c, s = math.cos(rot), math.sin(rot)
    q = [(-sx / 2, -sy / 2), (sx / 2, -sy / 2), (sx / 2, sy / 2), (-sx / 2, sy / 2)]
    t = [(-sx / 2 + inset, -sy / 2 + inset), (sx / 2 - inset, -sy / 2 + inset), (sx / 2 - inset, sy / 2 - inset), (-sx / 2 + inset, sy / 2 - inset)]
    f = lambda P: [(cx + x * c - y * s, cy + x * s + y * c) for x, y in P]
    return prism(f(q), z0, z0 + sz, top=f(t))

def disc(cx, cy, z0, r, h, seg=16, r2=None, phase=0.0):
    seg = _n(seg)
    f = lambda R: [(cx + R * math.cos(phase + 2 * math.pi * i / seg), cy + R * math.sin(phase + 2 * math.pi * i / seg)) for i in range(seg)]
    return prism(f(r), z0, z0 + h, top=f(r if r2 is None else r2))

def _along(bm, p, q):
    bmesh.ops.transform(bm, matrix=Matrix.Translation((p + q) / 2) @ (q - p).to_track_quat("Z", "Y").to_matrix().to_4x4(), verts=bm.verts)
    return bm

def shell(p, q, r, r2):
    """The upper half of a round bar, in three faces, or None when it stands too steep for that."""
    p, q = Vector(p), Vector(q); d = q - p; side = Vector((-d.y, d.x, 0))
    if side.length < 0.8 * d.length: return None
    side.normalize(); up = d.normalized().cross(side); bm = bmesh.new()
    a, b = ([bm.verts.new(c + R * (side * math.cos(t) + up * math.sin(t))) for t in (0, math.pi / 3, 2 * math.pi / 3, math.pi)] for c, R in ((p, r), (q, r2)))
    for i in range(3): bm.faces.new((a[i + 1], a[i], b[i], b[i + 1]))
    bm.normal_update()
    if bm.faces[:][1].normal.z < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return bm

def rod(p, q, r, seg=8, r2=None):
    """A round bar from p to q (3D points)."""
    if LITE[0] and (s := shell(p, q, r, r if r2 is None else r2)): return s
    p, q = Vector(p), Vector(q); bm = bmesh.new(); seg = _n(seg)
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=(q - p).length)
    return _along(bm, p, q)

def _lathe(bm, rings, seg):
    rs = [[bm.verts.new((R * math.cos(2 * math.pi * i / seg), R * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)] for R, z in rings]
    for k in range(len(rs)):
        a, b = rs[k], rs[(k + 1) % len(rs)]
        for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def tube(p, q, r, ri, seg=16, r2=None):
    """A hollow bar you can see into from both ends; r2 = outer radius at q."""
    if LITE[0] and (s := shell(p, q, r, r if r2 is None else r2)): return s
    p, q = Vector(p), Vector(q); L = (q - p).length; R2 = r if r2 is None else r2; seg = _n(seg)
    return _along(_lathe(bmesh.new(), ((r, -L / 2), (R2, L / 2), (ri * R2 / r, L / 2), (ri, -L / 2)), seg), p, q)

def ring(r0, r1, z0, z1, seg=64, z1in=None):
    """A closed flat ring; z1in = the top's height at the inner edge."""
    return _lathe(bmesh.new(), ((r1, z0), (r1, z1), (r0, z1 if z1in is None else z1in), (r0, z0)), seg)

def sector(r0, r1, a0, a1, z0, z1, inset=0.0, seg=None, z1in=None):
    """A piece of a ring between two radii and two angles; z1in = the top's height at the inner edge (sloped plates)."""
    n = seg or max(1, int(abs(a1 - a0) / math.radians(5)))
    P = [(r1 * math.cos(a0 + (a1 - a0) * i / n), r1 * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
    Q = [(r0 * math.cos(a0 + (a1 - a0) * i / n), r0 * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n, -1, -1)]
    bm = prism(P + Q, z0, z1, inset)
    if z1in is not None:
        for v in bm.verts:
            if v.co.z > (z0 + z1) / 2:
                t = (Vector((v.co.x, v.co.y)).length - r0) / (r1 - r0)
                v.co.z = z1in + (z1 - z1in) * max(0, min(1, t))
    return bm

def dome(cx, cy, z0, r, h, seg=16, rings=6, stretch=(1, 1), rot=0.0):
    """The upper half of an ellipsoid (canopies, orbs, rivet heads)."""
    bm = bmesh.new(); prev = None; seg = _n(seg)
    if LITE[0]: seg, rings = min(seg, 8), 1
    rings = rings if DETAIL[0] == 1 or LITE[0] else max(2, rings // 2)
    for k in range(rings):
        t = k / rings * math.pi / 2
        cur = [bm.verts.new((r * math.cos(t) * math.cos(2 * math.pi * i / seg) * stretch[0], r * math.cos(t) * math.sin(2 * math.pi * i / seg) * stretch[1], h * math.sin(t))) for i in range(seg)]
        if prev:
            for i in range(seg): bm.faces.new((prev[i], prev[(i + 1) % seg], cur[(i + 1) % seg], cur[i]))
        prev = cur
    tip = bm.verts.new((0, 0, h))
    for i in range(seg): bm.faces.new((prev[i], prev[(i + 1) % seg], tip))
    bmesh.ops.transform(bm, matrix=Matrix.Translation((cx, cy, z0)) @ Matrix.Rotation(rot, 4, "Z"), verts=bm.verts)
    return bm

def turned(bm, a, about=(0, 0)):
    bmesh.ops.transform(bm, matrix=Matrix.Translation((*about, 0)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((-about[0], -about[1], 0)), verts=bm.verts)
    return bm

def clip(bm, p, n, keep_pos=True):
    """The closed half of a mesh on one side of the plane through p with normal n."""
    b = bm.copy()
    bmesh.ops.bisect_plane(b, geom=list(b.verts) + list(b.edges) + list(b.faces), plane_co=Vector(p), plane_no=Vector(n), clear_outer=not keep_pos, clear_inner=keep_pos, dist=1e-4)
    if not b.faces: b.free(); return None
    e = [x for x in b.edges if x.is_boundary]
    if e: bmesh.ops.holes_fill(b, edges=e, sides=0)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    return b

# -------------------------------------------------------------------------------------------------------------- parts
W1 = {STEEL: (1, 0, 0), PAINT: (0, 1, 0), DARK: (0, 0, 1)}
W2 = {GLASS: (1, 0, 0), LAMP: (0, 1, 0), GLOW: (0, 1, 0), WINDOW: (0, 0, 1)}
W3 = {HOLE: (1, 0), GLOW: (1, 0), BURNT: (0, 1)}  # GLOW: dim team light (both LAMP and HOLE), on unpainted sheets only

class Sheet:
    """One texture set: parts laid out side by side in a `size` x `size` square of world px, drawn at `res` texels."""
    def __init__(self, name, size, res, painted=False, masks=None, scorch=None, shade=None, chips=0.0, wash=1.0, streaks=1.0, keep=0):
        self.name, self.size, self.res, self.painted = name, size, res, painted
        self.masks = masks    # fn(x, y, part name) -> 4 paint masks (0..1)
        self.scorch = scorch  # fn(x, y, noise, part name) -> (already burnt 0..1, order in which the rest burns 0..1)
        self.shade = shade    # fn(x, y, part name) -> how bright the bare metal is there (1 = as made)
        self.chips = chips    # how much more paint has flaked off, 0..1
        self.wash, self.streaks = wash, streaks  # how bright the paint is; how many bare streaks run through it
        self.keep = keep  # save the sheet at this many texels (0 = as drawn)
        self.parts, self.rng = [], random.Random(7)
        self.hi = bpy.data.collections.new(name + "_hi"); bpy.context.scene.collection.children.link(self.hi)
    def part(self, name, at, half):
        """at = where its origin sits on the sheet; half = its half size there (its own clear area)."""
        p = Part(self, name, at, half); self.parts.append(p); return p

class Part:
    def __init__(self, sheet, name, at, half):
        self.sheet, self.name, self.at, self.half, self.lo = sheet, name, Vector((*at, 0)), half, bmesh.new()
        self.only = None  # "hi" or "lo": build one of the two from now on
        self.least = 0  # shapes smaller than this from above (px x px) stay out of the game mesh
        self.mid = (0, 0)  # the middle of its clear area, from its origin
    def add(self, bm, mat, bevel=0.0, lod="both", cuts=(), gap=0.0, tint=0.10, drop=None, lobevel=None):
        """Adds a shape. cuts = [(point, normal)] splits the high model into separate plates with real gaps between;
        drop(centre) leaves a plate out in both models (damage). lod: both | hi | lo."""
        if lod == "hi" and self.only == "lo" or lod == "lo" and self.only == "hi": return
        lod = self.only or lod; plates = [bm]
        for p, n in cuts:
            nxt, q, m = [], Vector((*p, 0)), Vector((*n, 0)).normalized()
            for b in plates:
                for side in (True, False):
                    c = clip(b, q + m * (gap / 2 if side else -gap / 2), m, side)
                    if c: nxt.append(c)
            plates = nxt
        if drop: plates = [b for b in plates if not drop(sum((v.co for v in b.verts), Vector()) / len(b.verts))]
        if lod != "lo":
            for b in plates: self._hi(b.copy(), mat, bevel, 1 + (self.sheet.rng.random() * 2 - 1) * tint)
        if lod != "hi" and self.least:
            q = [v.co for v in bm.verts]; w, h = (max(c[i] for c in q) - min(c[i] for c in q) for i in (0, 1))
            if w * h < self.least: return
        if lod != "hi":
            for b in (plates if drop else [bm]):
                c = b.copy(); lb = lobevel if lobevel is not None else bevel if bevel >= 0.55 and not (LITE[0] or self.least) else 0
                if lb > 0: bev(c, lb, 1)
                me = bpy.data.meshes.new("t"); c.to_mesh(me); self.lo.from_mesh(me); bpy.data.meshes.remove(me); c.free()
    def _hi(self, b, mat, bevel, tint):
        if bevel > 0: bev(b, bevel, 3)
        me = bpy.data.meshes.new("h"); b.to_mesh(me); b.free()
        for poly in me.polygons: poly.use_smooth = False
        for nm, v in (("w1", (*W1.get(mat, (0, 0, 0)), 1)), ("w2", (*W2.get(mat, (0, 0, 0)), 1)), ("w3", (*W3.get(mat, (0, 0)), tint * 0.5, 1))):
            at = me.attributes.new(nm, "FLOAT_COLOR", "POINT")
            at.data.foreach_set("color", np.tile(np.array(v, np.float32), len(me.vertices)))
        me.materials.append(bake_mat())
        o = bpy.data.objects.new("h", me); o.location = self.at; self.sheet.hi.objects.link(o)
    def rivets(self, pts, z, r=0.28):
        for x, y in pts: self.add(dome(x, y, z, r, r * 0.8, 8, 3), STEEL, lod="hi")
    def mesh(self, name=None, bm=None, bottom=False):
        """The game mesh as an object (origin = the part's own), UVs = its place on the sheet."""
        b = (bm or self.lo).copy()
        if not bottom: bmesh.ops.delete(b, geom=[f for f in b.faces if f.normal.z < -0.35], context="FACES")
        bmesh.ops.triangulate(b, faces=b.faces)
        uv = b.loops.layers.uv.new("UVMap"); S = self.sheet.size
        for f in b.faces:
            for l in f.loops: l[uv].uv = ((l.vert.co.x + self.at.x) / S, (l.vert.co.y + self.at.y) / S)
        me = bpy.data.meshes.new(name or self.name); b.to_mesh(me); b.free()
        return bpy.data.objects.new(name or self.name, me)

def bev(b, w, seg):
    e = [x for x in b.edges if x.is_manifold and x.calc_face_angle(0) > math.radians(28)]
    if e: bmesh.ops.bevel(b, geom=e, offset=w, offset_type="OFFSET", segments=seg, profile=0.6, affect="EDGES", clamp_overlap=True)

# --------------------------------------------------------------------------------------------------------------- bake
_mat = None
def bake_mat():
    global _mat
    if _mat is None: _mat = bpy.data.materials.new("bake"); _mat.use_nodes = True
    return _mat

def _mode(mode, rad):
    nt = bake_mat().node_tree; nt.nodes.clear(); L = nt.links.new; N = nt.nodes.new
    out = N("ShaderNodeOutputMaterial"); em = N("ShaderNodeEmission"); L(em.outputs[0], out.inputs[0])
    if mode in ("w1", "w2", "w3"):
        a = N("ShaderNodeAttribute"); a.attribute_name = mode; L(a.outputs["Color"], em.inputs[0])
    elif mode in ("n", "nb"):
        g = N("ShaderNodeNewGeometry") if mode == "n" else N("ShaderNodeBevel")
        if mode == "nb": g.samples = 8; g.inputs["Radius"].default_value = rad
        m = N("ShaderNodeVectorMath"); m.operation = "MULTIPLY_ADD"; m.inputs[1].default_value = m.inputs[2].default_value = (0.5,) * 3
        L(g.outputs["Normal"], m.inputs[0]); L(m.outputs[0], em.inputs[0])
    elif mode == "ao":
        a = N("ShaderNodeAmbientOcclusion"); a.inputs["Distance"].default_value = rad; a.samples = 8; L(a.outputs["AO"], em.inputs[0])

def _render(sheet, mode, rad, spp):
    sc = bpy.context.scene; _mode(mode, rad)
    sc.render.engine = "CYCLES"; sc.cycles.samples = spp; sc.cycles.use_denoising = False; sc.cycles.use_adaptive_sampling = False
    sc.cycles.max_bounces = 0; sc.cycles.pixel_filter_type = "BOX"
    sc.render.resolution_x = sc.render.resolution_y = sheet.res; sc.render.film_transparent = True
    sc.view_settings.view_transform = "Raw"
    sc.render.image_settings.file_format = "OPEN_EXR"; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.color_depth = "32"
    if not sc.camera:
        cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; ob = bpy.data.objects.new("c", cam); sc.collection.objects.link(ob); sc.camera = ob
    sc.camera.data.ortho_scale = sheet.size; sc.camera.data.clip_end = 1000
    sc.camera.location = (sheet.size / 2, sheet.size / 2, 500)
    p = os.path.join(bpy.app.tempdir, f"{sheet.name}_{mode}{rad:.1f}.exr"); sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(p); im.colorspace_settings.name = "Non-Color"
    a = np.empty(sheet.res * sheet.res * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    a = a.reshape(sheet.res, sheet.res, 4); al = a[..., 3:4]
    return np.where(al > 1e-3, a[..., :3] / np.maximum(al, 1e-3), 0), al[..., 0]

def load(path, res):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color"
    if im.size[0] != res: im.scale(res, res)
    a = np.empty(res * res * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    return a.reshape(res, res, 4)[..., :3]

def save(path, rgb, q=92, alpha=None, fmt="WEBP"):
    h, w = rgb.shape[:2]; a = np.ones((h, w, 4), np.float32); a[..., :3] = np.clip(rgb, 0, 1)
    if alpha is not None: a[..., 3] = np.clip(alpha, 0, 1)
    im = bpy.data.images.new("o", w, h, alpha=alpha is not None, float_buffer=False); im.colorspace_settings.name = "Non-Color"
    im.alpha_mode = "STRAIGHT"
    im.pixels.foreach_set(a.ravel()); im.filepath_raw = path; im.file_format = fmt
    im.save(filepath=path, quality=q); bpy.data.images.remove(im)

def blur(a, r):
    """A wrapped gaussian blur (radius in texels) by FFT."""
    h, w = a.shape[:2]; fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.rfftfreq(w)[None]
    g = np.exp(-2 * (np.pi * r) ** 2 * (fx * fx + fy * fy))
    f = lambda c: np.fft.irfft2(np.fft.rfft2(c) * g, s=(h, w))
    return (np.stack([f(a[..., i]) for i in range(a.shape[2])], -1) if a.ndim == 3 else f(a)).astype(np.float32)

def noise(res, cells, seed, octaves=4):
    """Tileable value noise, 0..1."""
    r = np.random.default_rng(seed); out = np.zeros((res, res), np.float32); amp = 1.0; tot = 0
    for o in range(octaves):
        c = cells * 2 ** o
        if c > res: break
        g = r.random((c, c), np.float32); t = np.arange(res) / res * c; i = t.astype(int); f = (t - i).astype(np.float32); f = f * f * (3 - 2 * f); j = (i + 1) % c
        a = g[i][:, i] * (1 - f) + g[i][:, j] * f; b = g[j][:, i] * (1 - f) + g[j][:, j] * f
        out += amp * (a * (1 - f[:, None]) + b * f[:, None]); tot += amp; amp *= 0.5
    return out / tot

def dilate(a, cover, n=6):
    """Bleeds colours past the edges of the parts, so mipmaps never pull in the empty sheet."""
    a = a.copy(); c = cover > 0.5
    for _ in range(n):
        s = np.zeros_like(a); k = np.zeros(c.shape, np.float32)
        for d in ((0, 1), (1, 0), (0, -1), (-1, 0)):
            r = np.roll(c, d, (0, 1)); s += np.roll(a, d, (0, 1)) * r[..., None]; k += r
        new = ~c & (k > 0); a[new] = s[new] / k[new][:, None]; c = c | new
    a[~c] = a[c].mean(0)
    return a

smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
rgb = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)

def shrink(a, n):
    """The same picture at n x n: each new texel is the exact area average of what it covers."""
    R = len(a); e = np.linspace(0, R, n + 1); i = np.floor(e).astype(int); f = (e - i).astype(np.float32)
    def one(a):
        c = np.concatenate([np.zeros((1, *a.shape[1:]), np.float64), np.cumsum(a, 0, np.float64)]); w = f.reshape(-1, *[1] * (a.ndim - 1))
        t = c[i] + w * np.concatenate([a, a[-1:] * 0])[i]; return ((t[1:] - t[:-1]) * n / R).astype(np.float32)
    return one(one(a).swapaxes(0, 1)).swapaxes(0, 1)

def bake(sheet, outdir, k=1.0):
    """k = how coarse the details are (world px per detail): 1 for ships, 3 for the station."""
    R = sheet.res; px = R / sheet.size
    for c in bpy.context.scene.collection.children: c.hide_render = c is not sheet.hi
    w1, cov = _render(sheet, "w1", 0, 16); w2, _ = _render(sheet, "w2", 0, 16); w3, _ = _render(sheet, "w3", 0, 16)
    n, _ = _render(sheet, "n", 0, 16); nb, _ = _render(sheet, "nb", 2.2 / px, 24)
    ao1, _ = _render(sheet, "ao", 2.0 * k, 24); ao2, _ = _render(sheet, "ao", 9 * k, 24)
    n = n * 2 - 1; nb = nb * 2 - 1
    # worn edges: where the rounded normal leaves the true one on an outward edge (bright); grime in the seams (AO)
    edge = np.clip(np.linalg.norm(nb - n, axis=-1) * 1.6, 0, 1) * smooth(0.45, 0.85, ao1[..., 0])
    ao1, ao2 = blur(ao1[..., 0], 0.6), blur(ao2[..., 0], 1.0)
    rep = 2 if R <= 1024 else 3  # photo textures (ambientCG, CC0), tiled over the sheet
    tex = lambda f: np.tile(load(os.path.join(SRC, f), R // rep), (rep + 1, rep + 1, 1))[:R, :R].mean(-1)
    steel = tex("Metal032/Metal032_2K-JPG_Color.jpg"); grime = tex("MetalPlates013/MetalPlates013_2K-JPG_Color.jpg")
    rough13 = tex("MetalPlates013/MetalPlates013_2K-JPG_Roughness.jpg")
    chip = blur(tex("PaintedMetal006/PaintedMetal006_2K-JPG_Metalness.jpg"), 0.7)
    if chip.mean() > 0.5: chip = 1 - chip  # the bare share is the smaller one
    steel, grime, rough13 = steel / steel.mean(), grime / grime.mean(), rough13 / rough13.mean()
    fine, big = noise(R, R // 8, 3, 2), noise(R, 8, 5, 4)
    tint = w3[..., 2:3] * 2
    streak = np.random.default_rng(4).random((R, R)).astype(np.float32); fq = np.fft.fftfreq(R)[:, None], np.fft.rfftfreq(R)[None]
    streak = np.fft.irfft2(np.fft.rfft2(streak) * np.exp(-2 * (np.pi * 0.8 * fq[0]) ** 2 * R / R - 2 * (np.pi * 9 * fq[1]) ** 2), s=(R, R)).astype(np.float32)  # stains drawn out along the hull
    streak = np.clip((streak - streak.mean()) / streak.std() * 0.22 + 0.55, 0, 1)
    wear = np.clip(edge * (0.55 + 0.9 * fine), 0, 1)
    dirt = np.clip(0.35 + 0.65 * smooth(0.15, 0.95, ao1), 0, 1) * (0.62 + 0.38 * ao2)
    g = (0.55 + 0.45 * grime)[..., None]
    cs = rgb("#868d96") * (0.72 + 0.28 * steel[..., None]) * g * (0.9 + 0.2 * big[..., None])
    cd = rgb("#353a42") * g * (0.8 + 0.4 * big[..., None])
    cb = rgb("#3a302a") * (0.5 + 0.6 * fine[..., None])
    st, pa, dk = (w1[..., i:i + 1] for i in range(3)); gl, la, wi = (w2[..., i:i + 1] for i in range(3)); ho, bu = w3[..., 0:1], w3[..., 1:2]
    dim = la * ho; la = la * (1 - ho); ho = ho * (1 - dim)
    base = (st + pa) * cs + dk * cd + gl * rgb("#0d1420") + la * rgb("#3b4046") + wi * rgb("#15181d") + ho * rgb("#07080a") + bu * cb
    base = base * tint; W = wear[..., None] * 0.85
    base = base * (1 - W * (st + dk + pa)) + rgb("#b4bac1") * W * (st + dk * 0.6 + pa)
    f = lambda c: c[..., 0]
    metal = f(st + pa) * 0.75 + f(dk) * 0.6 + f(bu) * 0.2
    rough = f(st + pa) * 0.42 + f(dk) * 0.55 + f(gl) * 0.12 + f(la) * 0.4 + f(wi) * 0.3 + f(ho + bu) * 0.9
    rough = np.clip(rough * (0.8 + 0.2 * rough13) * (1 - 0.25 * wear) + (1 - ao1) * 0.2, 0.08, 1)
    yy, xx = np.mgrid[0:R, 0:R].astype(np.float32); xx = (xx + 0.5) / px; yy = (yy + 0.5) / px
    # paint: chipped to steel at worn edges and in a few flakes
    keep = f(pa) * (1 - smooth(0.28, 0.55, wear)) * (1 - 0.94 * smooth(0.35, 0.7, chip) * smooth(0.38 - 0.14 * sheet.chips, 0.55 - 0.14 * sheet.chips, big)) * (1 - 0.8 * sheet.streaks * smooth(0.86, 0.98, streak))
    masks = np.zeros((R, R, 4), np.float32); burnt = np.zeros((R, R), np.float32); order = np.zeros((R, R), np.float32); shade = np.ones((R, R), np.float32)
    area = lambda p: (np.abs(xx - p.at.x - p.mid[0]) <= p.half[0]) & (np.abs(yy - p.at.y - p.mid[1]) <= p.half[1])
    for p in sheet.parts:
        b = area(p); x, y = xx - p.at.x, yy - p.at.y
        if sheet.masks: masks += np.stack([np.broadcast_to(m, x.shape) for m in sheet.masks(x, y, p.name)], -1) * b[..., None]
        if sheet.shade: shade = np.where(b, sheet.shade(x, y, p.name), shade)
        if sheet.scorch:
            s, o = sheet.scorch(x, y, big * 0.6 + fine * 0.4, p.name); burnt += s * b; order += o * b
    burnt = np.clip(burnt, 0, 1); soot = 1 - burnt * (0.8 + 0.12 * fine)
    masks = np.clip(masks, 0, 1) * (keep * (1 - smooth(0.5, 0.95, burnt * (0.7 + 0.5 * fine))))[..., None]
    base = base * (dirt * soot * shade)[..., None]
    rough = np.clip(rough + burnt * 0.35, 0, 1); metal = metal * (1 - 0.6 * burnt)
    plight = np.clip(dirt * f(tint) * (0.76 + 0.24 * grime) * (0.84 + 0.3 * big) * (0.72 + 0.42 * streak) * soot * sheet.wash, 0, 1)
    n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-3)
    # fine scratches and dents from the photo, so flat plates are never perfectly flat
    h = blur(grime * 0.5 + fine * 0.12, 0.7); kk = f(1 - la - wi - gl) * 0.55
    n[..., 0] -= (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * kk; n[..., 1] -= (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * kk
    n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-3)
    core = smooth(0.45, 0.97, blur(f(la), 3.2)); lamp = f(la) * (0.34 + 0.66 * core) * (0.82 + 0.3 * fine) * (0.7 + 0.3 * dirt) * (1 - 0.9 * burnt); win = f(wi) * (1 - burnt)
    if not sheet.painted: masks[..., 3] = f(dim) * (0.8 + 0.3 * fine) * (0.6 + 0.4 * dirt)
    out = {"a": base, "n": np.stack([n[..., 0] * 0.5 + 0.5, -n[..., 1] * 0.5 + 0.5, masks[..., 3]], -1),
           "d": np.stack([plight, rough, metal], -1), "e": np.stack([lamp, win, np.clip(order, 0, 1)], -1)}
    if sheet.painted: out["m"] = masks[..., :3]
    for c, v in out.items(): save(os.path.join(outdir, f"{sheet.name}_{c}.webp"), shrink(dilate(v, cov), sheet.keep) if sheet.keep else dilate(v, cov), (88 if sheet.name == "dock" else 94) if c == "n" else 90)
    for p in sheet.parts:
        b = area(p) & (cov > 0.5)
        if b.any(): print(f"  {sheet.name}/{p.name}: paint " + " ".join(f"{masks[..., i][b].mean() * 100:.0f}%" for i in range(4)) + f" lamp {lamp[b].mean() * 100:.0f}%")

def export(path, objs):
    sc = bpy.context.scene
    for o in list(bpy.context.selected_objects): o.select_set(False)
    for o in objs:
        if o.name not in sc.collection.objects: sc.collection.objects.link(o)
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_materials="NONE", export_yup=True,
                              export_normals=False, export_animations=False, export_extras=True)
    import slim; slim.slim(path)
    for o in objs:
        if o.type == "MESH": print(f"  {o.name}: {len(o.data.polygons)} triangles")
