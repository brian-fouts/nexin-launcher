"""Nexin Tanks bake kit (Blender 5, background): models as one mesh with matte materials, drawn straight down three times:
  base   everything lit by the game's sun and sky, paint shown as grey primer
  paint  everything white and lit, so a clean flat face looking up is exactly 255; grime darkens it
  mask   white where there is paint; worn edges, chips and oil are holes
pack.py joins these into <name>.webp and <name>-paint.webp (docs/art/nexin-tanks.md, "How team colour works").
Units are tiles: +x = heading 0 = screen right, +y = screen up, +z = up. Albedo = the colour a flat face gets on screen."""
import bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(HERE, "../nebula"))
from kit import prism, box, disc, rod, tube, dome, bev, clip, mirror, offset, turned  # noqa: F401 (shapes, shared)

SRC = os.environ["TANKS_SRC"]
RAW = os.environ["TANKS_RAW"]
PX = 64  # px per tile in the game files; drawn at twice that
WORN = "#a9a59c"

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

# colour, photo grain, how strong it is, wear on edges 0..1, roughness
MATS = {
    "paint": ("#8c8b88", "PaintedMetal006", 0.10, 0.85, 0.85),
    "paint-cloth": ("#8c8b88", None, 0, 0.0, 0.95),
    "skin": ("#a87c5e", None, 0, 0.0, 0.8),
    "boot": ("#54483a", None, 0, 0.0, 0.85),
    "leather": ("#35302a", None, 0, 0.0, 0.85),
    "steel": ("#6d6f70", "Metal032", 0.45, 0.6, 0.7),
    "gun": ("#565859", "Metal032", 0.45, 0.8, 0.65),
    "dark": ("#2b2a29", "MetalPlates013", 0.5, 0.35, 0.85),
    "grille": ("#1c1c1c", "MetalPlates013", 0.4, 0.0, 0.9),
    "slat": ("#3d3d3c", "MetalPlates013", 0.5, 0.45, 0.8),
    "rubber": ("#1f1e1d", "MetalPlates013", 0.4, 0.0, 0.95),
    "track": ("#3a3836", "Metal032", 0.6, 0.9, 0.75),
    "glass": ("#c4c3b4", None, 0, 0.0, 0.6),
    "scope": ("#10161a", None, 0, 0.0, 0.5),
    "wood": ("#6f5a3f", "MetalPlates013", 0.4, 0.0, 0.9),
    "canvas": ("#59543f", "Concrete034", 0.4, 0.0, 0.95),
    "rust": ("#43342b", "MetalPlates013", 0.9, 0.0, 0.95),
    "burnt": ("#1b1917", "MetalPlates013", 0.9, 0.0, 0.95),
    "ash": ("#6d6862", "Concrete034", 0.6, 0.0, 0.95),
    "concrete": ("#85827b", "Concrete034", 0.6, 0.35, 0.95),
    "yard": ("#6f6c66", "Concrete034", 0.9, 0.0, 0.95),
    "crack": ("#38352f", None, 0, 0.0, 0.95),
    "line": ("#8f8a78", "Concrete034", 0.9, 0.0, 0.95),
}
_mats = {}

def _noise(nt, scale, detail=6, lo=0.4, hi=0.6, seed=0.0):
    n = nt.nodes.new("ShaderNodeTexNoise"); n.noise_dimensions = "4D"
    n.inputs["W"].default_value = seed; n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = detail
    nt.links.new(nt.nodes["co"].outputs["Object"], n.inputs["Vector"])
    r = nt.nodes.new("ShaderNodeMapRange"); r.interpolation_type = "SMOOTHSTEP"
    r.inputs["From Min"].default_value = lo; r.inputs["From Max"].default_value = hi
    nt.links.new(n.outputs["Fac"], r.inputs[0]); return r.outputs[0]

def _math(nt, op, a, b):
    m = nt.nodes.new("ShaderNodeMath"); m.operation = op
    for i, v in enumerate((a, b)):
        if isinstance(v, (int, float)): m.inputs[i].default_value = v
        else: nt.links.new(v, m.inputs[i])
    return m.outputs[0]

def _mix(nt, f, a, b, blend="MIX"):
    m = nt.nodes.new("ShaderNodeMix"); m.data_type = "RGBA"; m.blend_type = blend
    ins = [i for i in m.inputs if i.enabled]
    for s, v in zip(ins, (f, a, b)):
        if isinstance(v, (int, float)): s.default_value = v if s.type == "VALUE" else (v, v, v, 1)
        elif isinstance(v, (list, tuple)): s.default_value = (*v[:3], 1)
        else: nt.links.new(v, s)
    return next(o for o in m.outputs if o.enabled)

def material(name):
    """The three shaders of a material; mode() chooses which one is on."""
    if name in _mats: return _mats[name]
    hexa, tex, grain, wear, rough = MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    co = N("ShaderNodeTexCoord"); co.name = "co"
    ao = N("ShaderNodeAmbientOcclusion"); ao.samples = 6; ao.inputs["Distance"].default_value = 0.10
    seam = N("ShaderNodeMapRange"); L(ao.outputs["AO"], seam.inputs[0]); seam.inputs["From Min"].default_value = 0.35; seam.inputs["From Max"].default_value = 0.85  # 0 deep in a seam .. 1 open
    # worn edges: where a rounded normal leaves the real one, broken up by noise; upper faces only
    if wear:
        bv = N("ShaderNodeBevel"); bv.samples = 12; bv.inputs["Radius"].default_value = 0.028; ge = N("ShaderNodeNewGeometry")
        d = N("ShaderNodeVectorMath"); d.operation = "DOT_PRODUCT"; L(bv.outputs[0], d.inputs[0]); L(ge.outputs["Normal"], d.inputs[1])
        r = N("ShaderNodeMapRange"); L(d.outputs["Value"], r.inputs[0]); r.inputs["From Min"].default_value = 0.997; r.inputs["From Max"].default_value = 0.980
        up = N("ShaderNodeSeparateXYZ"); L(ge.outputs["Normal"], up.inputs[0])
        edge = _math(nt, "MULTIPLY", _math(nt, "MULTIPLY", r.outputs[0], _noise(nt, 6, 6, 0.36, 0.54)), wear)
        edge = _math(nt, "MULTIPLY", edge, _math(nt, "GREATER_THAN", up.outputs[2], 0.25))
    else: edge = 0.0
    chips = _noise(nt, 10, 8, 0.665, 0.68, 3.0)  # few small flakes
    if tex:
        im = N("ShaderNodeTexImage"); im.image = bpy.data.images.load(f"{SRC}/{tex}/{tex}_1K-JPG_Color.jpg", check_existing=True)
        im.projection = "BOX"; im.projection_blend = 0.3
        mp = N("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (0.9,) * 3; L(co.outputs["Object"], mp.inputs[0]); L(mp.outputs[0], im.inputs[0])
        bw = N("ShaderNodeRGBToBW"); L(im.outputs[0], bw.inputs[0])
        px = im.image.pixels; import numpy as np
        a = np.empty(len(px), np.float32); px.foreach_get(a); a = a.reshape(-1, 4)[::97, :3]; a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
        mean = float((a @ np.array([0.2126, 0.7152, 0.0722])).mean())
        g = _math(nt, "DIVIDE", bw.outputs[0], mean); g = _math(nt, "ADD", _math(nt, "MULTIPLY", _math(nt, "SUBTRACT", g, 1.0), grain), 1.0)
    else: g = 1.0
    blot = _noise(nt, 2.6, 6, 0.30, 0.75, 7.0)
    tone = _math(nt, "MULTIPLY", g, _math(nt, "ADD", 0.86, _math(nt, "MULTIPLY", blot, 0.28)))
    tone = _math(nt, "MULTIPLY", tone, _math(nt, "ADD", 0.45, _math(nt, "MULTIPLY", seam.outputs[0], 0.55)))
    # base
    col = _mix(nt, 1.0, lin(hexa), tone, "MULTIPLY")
    if name == "burnt": col = _mix(nt, _math(nt, "MULTIPLY", _noise(nt, 3.1, 8, 0.50, 0.66, 5.0), 0.55), col, [c * 0.8 for c in lin("#6e4029")]); col = _mix(nt, _noise(nt, 6, 8, 0.60, 0.72, 9.0), col, lin("#77716a"))
    if name in ("yard", "concrete"): col = _mix(nt, _math(nt, "MULTIPLY", _noise(nt, 0.8, 8, 0.45, 0.7, 2.0), 0.35), col, lin("#4a4844"))
    if name == "line": col = _mix(nt, _noise(nt, 7, 8, 0.44, 0.52, 4.0), col, lin("#6a6761"))
    if name == "paint": col = _mix(nt, chips, col, lin("#55565a"))
    if wear: col = _mix(nt, edge, col, lin(WORN))
    b = N("ShaderNodeBsdfPrincipled"); b.name = "base"; L(col, b.inputs["Base Color"]); b.inputs["Roughness"].default_value = rough; b.inputs["Specular IOR Level"].default_value = 0.15
    # paint: white, darkened only by dirt in seams and faint streaks (never above 1)
    dirt = _math(nt, "SUBTRACT", 1.0, _math(nt, "MULTIPLY", _noise(nt, 2.8, 9, 0.44, 0.74, 11.0), 0.34))
    dirt = _math(nt, "SUBTRACT", dirt, _math(nt, "MULTIPLY", _noise(nt, 14, 6, 0.50, 0.72, 13.0), 0.16))
    if tex: dirt = _math(nt, "MULTIPLY", dirt, _math(nt, "MINIMUM", 1.0, _math(nt, "ADD", 0.02, g)))
    dirt = _math(nt, "MULTIPLY", dirt, _math(nt, "ADD", 0.50, _math(nt, "MULTIPLY", seam.outputs[0], 0.50)))
    p = N("ShaderNodeBsdfDiffuse"); p.name = "paint"; L(_mix(nt, 1.0, (1, 1, 1), dirt, "MULTIPLY"), p.inputs[0])
    # mask
    e = N("ShaderNodeEmission"); e.name = "mask"
    if name == "paint-cloth": e.inputs[0].default_value = (1, 1, 1, 1)
    elif name == "paint":
        hole = _math(nt, "MAXIMUM", edge, chips); L(_mix(nt, hole, (1, 1, 1), (0, 0, 0)), e.inputs[0])
    else: e.inputs[0].default_value = (0, 0, 0, 1)
    out = N("ShaderNodeOutputMaterial"); out.name = "out"
    _mats[name] = m; return m

class Model:
    """Shapes with materials, joined into one object."""
    def __init__(self, name):
        self.me = bpy.data.meshes.new(name); self.bm = bmesh.new(); self.names = []
        self.ob = bpy.data.objects.new(name, self.me); bpy.context.scene.collection.objects.link(self.ob)
    def add(self, bm, mat, bevel=0.0, seg=2, xf=None, smooth=False):
        if bevel: bev(bm, bevel, seg)
        if xf is not None: bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        if mat not in self.names: self.names.append(mat); self.me.materials.append(material(mat))
        for f in bm.faces: f.material_index = self.names.index(mat); f.smooth = smooth
        t = bpy.data.meshes.new("t"); bm.to_mesh(t); bm.free(); self.bm.from_mesh(t); bpy.data.meshes.remove(t)
    def both(self, make, mat, bevel=0.0, **k):
        """The same shape on both sides: make(+1), make(-1)."""
        for s in (1, -1): self.add(make(s), mat, bevel, **k)
    def bolts(self, pts, z, r=0.014, mat="steel"):
        for x, y in pts: self.add(dome(x, y, z, r, r * 0.9, 8, 3), mat)
    def done(self): self.bm.to_mesh(self.me); self.bm.free(); return self.ob

def mode(which):
    for m in _mats.values():
        nt = m.node_tree; s = nt.nodes[which]; nt.links.new(s.outputs[0], nt.nodes["out"].inputs[0])

def setup(spp=48):
    """An empty scene with the game's camera and light."""
    bpy.ops.wm.read_factory_settings(use_empty=True); _mats.clear()
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"
    sc.render.threads_mode = "FIXED"; sc.render.threads = max(1, (os.cpu_count() or 4) // 2)
    sc.cycles.samples = spp; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 3; sc.cycles.use_adaptive_sampling = False
    sc.cycles.pixel_filter_type = "BOX"; sc.render.film_transparent = True; sc.render.use_persistent_data = True
    sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.color_depth = "8"
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); cam.data.type = "ORTHO"; cam.location = (0, 0, 20); sc.collection.objects.link(cam); sc.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.angle = math.radians(2.5); sc.collection.objects.link(sun)
    sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True

def light(which, top=False):
    """Sun 65%, sky 35% of what a flat face gets, together exactly 1. The paint pass is lit without colour."""
    def norm(h):
        c = lin(h); y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return [v / y for v in c]
    grey = which != "base"; sun = bpy.data.objects["sun"]; el = math.radians(90 if top else 55)
    sun.data.color = (1, 1, 1) if grey else norm("#fff1de"); sun.data.energy = 0.65 * math.pi / math.sin(el)
    d = Vector((math.cos(el) * math.sqrt(0.5), -math.cos(el) * math.sqrt(0.5), -math.sin(el))); sun.rotation_mode = "QUATERNION"; sun.rotation_quaternion = d.to_track_quat("-Z", "Y")
    bg = bpy.context.scene.world.node_tree.nodes["Background"]; bg.inputs[0].default_value = (1, 1, 1, 1) if grey else (*norm("#aebccb"), 1); bg.inputs[1].default_value = 0.35

def shoot(name, w, h, centre=(0, 0), top=False, passes=("base", "paint", "mask")):
    """Draws a frame of w x h game px whose middle is `centre` (tiles) into RAW/<name>.<pass>.png."""
    sc = bpy.context.scene; sc.render.resolution_x, sc.render.resolution_y = 2 * w, 2 * h; sc.render.resolution_percentage = 100
    cam = sc.camera; cam.data.ortho_scale = max(w, h) / PX; cam.location = (centre[0], centre[1], 20)
    for p in passes:
        mode(p); light(p, top); sc.render.filepath = f"{RAW}/{name}.{p}.png"; spp = sc.cycles.samples
        if p == "mask": sc.cycles.samples = max(16, spp // 2)
        bpy.ops.render.render(write_still=True); sc.cycles.samples = spp
    print("BAKED", name, flush=True)

def headings(name, ob, n, w, h, **k):
    for i in range(n): ob.rotation_euler.z = -2 * math.pi * i / n; shoot(f"{name}.{i:02d}", w, h, **k)
    ob.rotation_euler.z = 0
