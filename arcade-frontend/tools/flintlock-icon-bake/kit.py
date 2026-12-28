"""Shapes, materials, light and camera shared by Capture the Flag's icon bake and its gun models (Blender 5, background).
Units are metres; a gun points along -y with +z up (= +z and +y in its glb) and `grip` at the origin."""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix, noise

DL = os.environ.get("CTF_SRC", "")    # the Poly Haven downloads: <asset>/Diffuse.jpg, nor_gl.jpg, Rough.jpg; <model>/<model>.gltf
GUN = os.environ.get("CTF_GUN", "")   # the approved blunderbuss.glb (private art: art-work/)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def obj(name, bm, mat=None, smooth=True, bevel=0.0, sub=0, angle=0.6):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if mat: me.materials.append(mat)
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 2; b.limit_method = "ANGLE"; b.angle_limit = 0.7
    if sub:
        s = o.modifiers.new("s", "SUBSURF"); s.levels = s.render_levels = sub
    if smooth:
        me.shade_smooth()
        if not sub: me.set_sharp_from_angle(angle=angle)
    return o

SIDES = [1.0]  # models.py turns the roundness down for the real guns
def lathe(profile, seg=32):
    """Rings (radius, height) around +z; radius 0 closes an end."""
    seg = max(8, round(seg * SIDES[0]))
    bm = bmesh.new(); rows = []
    for r, z in profile:
        rows.append([bm.verts.new((0, 0, z))] if r < 1e-6 else [bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
    for a, b in zip(rows, rows[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            q = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            q = [v for k, v in enumerate(q) if v not in q[:k]]
            if len(q) > 2: bm.faces.new(q)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def move(bm, m):
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts); return bm
def along(bm, p, d):
    """A +z shape put at p, pointing along d."""
    return move(bm, Matrix.Translation(Vector(p)) @ Vector(d).to_track_quat("Z", "Y").to_matrix().to_4x4())
def barrel(profile, x=0.0, z=0.0, seg=32):
    """A lathe along the gun: (radius, distance ahead of the grip)."""
    return along(lathe(profile, seg), (x, 0, z), (0, -1, 0))
def rod(p, q, r, seg=16, r2=None):
    p, q = Vector(p), Vector(q); return along(lathe([(0, 0), (r, 0), (r2 if r2 is not None else r, (q - p).length), (0, (q - p).length)], seg), p, q - p)
def box(c, s, rot=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); move(bm, Matrix.Diagonal((*s, 1)))
    if rot: move(bm, rot.to_4x4())
    return move(bm, Matrix.Translation(Vector(c)))
def ball(c, r, s=(1, 1, 1), seg=32):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    return move(bm, Matrix.Translation(Vector(c)) @ Matrix.Diagonal((*s, 1)))

def smoothline(pts, n=12):
    P = [Vector(p) for p in pts]; P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]
        for k in range(n):
            t = k / n; out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-2]]
def tube(pts, r, seg=10, twist=0, strands=1, closed=False):
    """A round line through pts; with strands > 1 a laid rope: that many strands wound `twist` turns around it."""
    bm = bmesh.new(); n = len(pts); T = [(pts[(i + 1) % n if closed else min(i + 1, n - 1)] - pts[(i - 1) % n if closed else max(i - 1, 0)]).normalized() for i in range(n)]
    N = T[0].orthogonal().normalized(); frames = []
    for i in range(n):
        N = (N - T[i] * N.dot(T[i])).normalized(); frames.append((N.copy(), T[i].cross(N)))
    for s in range(strands):
        rows = []
        for i in range(n):
            a = 2 * math.pi * (s / strands + (round(twist) if closed else twist) * i / (n if closed else n - 1)); u, v = frames[i]; k = r(i / (n - 1)) if callable(r) else r
            c = pts[i] + (u * math.cos(a) + v * math.sin(a)) * k * 0.5 if strands > 1 else pts[i]; q = k * 0.55 if strands > 1 else k
            rows.append([bm.verts.new(c + (u * math.cos(b) + v * math.sin(b)) * q) for b in (2 * math.pi * j / seg for j in range(seg))])
        for i in range(n if closed else n - 1):
            for j in range(seg): bm.faces.new((rows[i][j], rows[i][(j + 1) % seg], rows[(i + 1) % n][(j + 1) % seg], rows[(i + 1) % n][j]))
        if not closed: bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm
def rope(name, pts, r, mat, turns_per_r=0.16, closed=False):
    L = sum((b - a).length for a, b in zip(pts, pts[1:])); return obj(name, tube(pts, r, 8, L / r * turns_per_r, 3, closed), mat, angle=3)
def ring(c, r, n=96, ry=None, z=lambda a: 0):
    c = Vector(c); return [c + Vector((r * math.cos(a), (ry or r) * math.sin(a), z(a))) for a in (2 * math.pi * i / n for i in range(n))]

def solid(name, objs, voxel, mat, smooth=8, sub=0):
    """Melts shapes into one skin (voxel remesh) and smooths it: leather, tar, cloth."""
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); bm = bmesh.new()
    for o in objs:
        me = o.evaluated_get(dg).to_mesh(); t = bmesh.new(); t.from_mesh(me); t.transform(o.matrix_world); tmp = bpy.data.meshes.new("t"); t.to_mesh(tmp); bm.from_mesh(tmp); t.free()
    o2 = obj(name, bm, mat, angle=3); m = o2.modifiers.new("r", "REMESH"); m.mode = "VOXEL"; m.voxel_size = voxel; m.use_smooth_shade = True
    s = o2.modifiers.new("s", "SMOOTH"); s.iterations = smooth; s.factor = 0.5
    for o in objs: bpy.data.objects.remove(o)
    return o2
def bake_mods(o):
    bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me; return o
def rough_up(o, amp, scale):
    """Small dents and swellings, so nothing used is perfectly even."""
    for v in o.data.vertices: v.co += v.normal * amp * noise.noise(v.co * scale)
    return o

# ------------------------------------------------------------------------------------------------ materials
def img(path, data=False):
    i = bpy.data.images.load(path, check_existing=True)
    if data: i.colorspace_settings.name = "Non-Color"
    return i
def principled(name, color=(0.5, 0.5, 0.5), rough=0.7, metal=0.0, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    for k, v in kw.items(): b.inputs[k.replace("_", " ")].default_value = v
    return m
def textured(name, asset, tint=(1, 1, 1), sat=1.0, gain=1.0, gamma=1.0, scale=4.0, rough=None, metal=0.0, bump=0.6, scratch=0.0, stretch=(1, 1, 1)):
    """A Poly Haven texture laid on from all sides (box projection), graded: saturation, then tint * gain * c^gamma."""
    m = principled(name, metal=metal); nt = m.node_tree; N, L = nt.nodes, nt.links; b = N["Principled BSDF"]
    co = N.new("ShaderNodeTexCoord"); mp = N.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = [scale * s for s in stretch]; L.new(co.outputs["Object"], mp.inputs[0])
    def tex(f, data):
        t = N.new("ShaderNodeTexImage"); t.image = img(os.path.join(DL, asset, f), data); t.projection = "BOX"; t.projection_blend = 0.25; L.new(mp.outputs[0], t.inputs[0]); return t.outputs[0]
    hs = N.new("ShaderNodeHueSaturation"); hs.inputs["Saturation"].default_value = sat; L.new(tex("Diffuse.jpg", False), hs.inputs["Color"])
    ga = N.new("ShaderNodeGamma"); ga.inputs[1].default_value = gamma; L.new(hs.outputs[0], ga.inputs[0])
    mu = N.new("ShaderNodeVectorMath"); mu.operation = "MULTIPLY"; mu.inputs[1].default_value = [t * gain for t in tint]; L.new(ga.outputs[0], mu.inputs[0]); L.new(mu.outputs[0], b.inputs["Base Color"])
    r = tex("Rough.jpg", True)
    if rough:
        mr = N.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = rough; mr.inputs["From Min"].default_value = 0.3; mr.inputs["From Max"].default_value = 0.9; L.new(r, mr.inputs[0]); r = mr.outputs[0]
    L.new(r, b.inputs["Roughness"])
    bp = N.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = 0.004; L.new(ga.outputs[0], bp.inputs["Height"]); L.new(bp.outputs[0], b.inputs["Normal"])
    m["mul"] = mu.name; return m

def iron(gain=1.0): return textured("iron", "rusty_metal_02", tint=(0.97, 1.0, 1.04), sat=0.22, gain=1.75 * gain, gamma=1.15, scale=5, rough=(0.40, 0.58), metal=0.75, bump=0.25)
def brass(): return textured("brass", "rusty_metal_02", tint=(1.0, 0.62, 0.22), sat=0.0, gain=1.9, gamma=1.0, scale=6, rough=(0.30, 0.45), metal=0.85, bump=0.2)
def planks(**k): return textured("planks", "weathered_planks", **{**dict(tint=(1.0, 0.78, 0.55), sat=1.0, gain=1.0, scale=1.0, rough=(0.65, 0.85), bump=1.0), **k})
def leather(**k): return textured("leather", "brown_leather", **{**dict(tint=(1.0, 0.84, 0.66), sat=1.0, gain=1.5, scale=3.5, rough=(0.55, 0.8), bump=0.8), **k})
def linen(**k): return textured("linen", "rough_linen", **{**dict(scale=5, rough=(0.8, 0.95), bump=0.8), **k})
def hemp(): return textured("hemp", "rough_linen", tint=(1.0, 0.70, 0.40), sat=0.0, gain=1.05, scale=8, rough=(0.8, 0.95), bump=0.6)
def tar(): return principled("tar", (0.006, 0.005, 0.005), 0.15, 0.0, Specular_IOR_Level=0.8)
def glow(name, color, power):
    m = principled(name, color, 0.6); b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Emission Color"].default_value = (*color, 1); b.inputs["Emission Strength"].default_value = power; return m

def puffs(name, spots, color, alpha):
    """Dust: overlapping balls that fade out towards their edge."""
    m = bpy.data.materials.new(name); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear()
    o, mx, tr, di, lw, pw, mu = (N.new("ShaderNode" + t) for t in ("OutputMaterial", "MixShader", "BsdfTransparent", "BsdfDiffuse", "LayerWeight", "Math", "Math"))
    di.inputs[0].default_value = (*color, 1); lw.inputs[0].default_value = 0.5; pw.operation, pw.inputs[1].default_value = "POWER", 1.6; mu.operation, mu.inputs[1].default_value = "MULTIPLY", alpha
    inv = N.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1; L.new(lw.outputs["Facing"], inv.inputs[1]); L.new(inv.outputs[0], pw.inputs[0]); L.new(pw.outputs[0], mu.inputs[0])
    L.new(mu.outputs[0], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(di.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], o.inputs[0])
    for c, r in spots:
        q = obj(name, ball(c, r, (1.25, 1, 0.8), 32), m, angle=3); q.visible_shadow = False
def ribbon(name, pts, side, mat, thick):
    """A flat strap along pts, as wide as twice `side`."""
    bm = bmesh.new(); rows = [[bm.verts.new(p - side), bm.verts.new(p + side)] for p in pts]
    for a, b in zip(rows, rows[1:]): bm.faces.new((a[0], a[1], b[1], b[0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = obj(name, bm, mat, angle=3); m = o.modifiers.new("t", "SOLIDIFY"); m.thickness = thick; m.offset = 0; return o

def spark(c, r, light=0.02):
    """The burning end of a fuse: a small hot star, orange with a yellow heart, and its light on what is near."""
    c = Vector(c); bm = bmesh.new(); hot = glow("hot", (1.0, 0.50, 0.08), 1.9); red = glow("orange", (1.0, 0.17, 0.01), 0.9)
    for i in range(11):
        d = Vector((math.sin(i * 2.4) * math.sqrt(1 - ((i + 0.5) / 5.5 - 1) ** 2), math.cos(i * 2.4) * math.sqrt(1 - ((i + 0.5) / 5.5 - 1) ** 2), (i + 0.5) / 5.5 - 1)); L = r * (1.5 + 0.9 * ((i * 7) % 5) / 4)
        t = along(lathe([(0, 0), (r * 0.34, 0.01 * r), (0, L)], 6), c, d); me = bpy.data.meshes.new("t"); t.to_mesh(me); t.free(); bm.from_mesh(me)
    obj("rays", bm, red); obj("heart", ball(c, r * 0.72, seg=16), hot)
    li = bpy.data.lights.new("spark", "POINT"); li.color = (1, 0.5, 0.15); li.energy = light; li.shadow_soft_size = r; o = bpy.data.objects.new("spark", li); o.location = c + Vector((-0.02, -0.02, 0.01)) * (r / 0.02); bpy.context.scene.collection.objects.link(o)

# ------------------------------------------------------------------------------------------------ light, camera, shot
def shoot(path, az, el, roll, size, fill, samples=128, fit="w", key=1.0, silhouette=False):
    """An orthographic shot of everything in the scene. az: degrees from -y (the front) towards -x (a gun's lock side); roll turns the picture
    counter-clockwise. The rig of tools/shop-bake: warm key upper left, soft cool fill right, strong cool rim from behind."""
    sc = bpy.context.scene; bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); P = []
    for o in sc.objects:
        if o.type != "MESH" or o.hide_render: continue
        e = o.evaluated_get(dg); me = e.to_mesh(); a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", a); a = a.reshape(-1, 3); M = np.array(e.matrix_world); P.append(a @ M[:3, :3].T + M[:3, 3])
    P = np.concatenate(P); A, E, R = (math.radians(v) for v in (az, el, roll))
    back = Vector((-math.sin(A) * math.cos(E), -math.cos(A) * math.cos(E), math.sin(E))); right = Vector((0, 0, 1)).cross(back).normalized(); up = back.cross(right)
    r2 = right * math.cos(R) - up * math.sin(R); u2 = right * math.sin(R) + up * math.cos(R)
    X, Y, Z = P @ np.array(r2), P @ np.array(u2), P @ np.array(back); w, h = X.max() - X.min(), Y.max() - Y.min(); W, H = size
    scale = max(w / (W * fill), h / (H * 0.94)) if fit == "w" else max(w / W, h / H) / fill  # metres per px
    centre = r2 * float((X.max() + X.min()) / 2) + u2 * float((Y.max() + Y.min()) / 2) + back * float(Z.max()); rad = float(max(w, h)) / 2
    rot = Matrix((r2, u2, back)).transposed().to_4x4()
    cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = scale * max(W, H); cam.clip_end = 100; co = bpy.data.objects.new("c", cam); co.matrix_world = Matrix.Translation(centre + back * 5) @ rot; sc.collection.objects.link(co); sc.camera = co
    for col, pw, d, soft in (((1, 0.84, 0.66), 2.5 * key, (-4, 5, 4), 0.25), ((0.70, 0.80, 1), 0.8 * key, (5, 0.5, 3), 0.8), ((0.82, 0.89, 1), 3.6 * key, (3, 3.4, -4), 0.2)):
        l = bpy.data.lights.new("l", "SUN"); l.color = col; l.energy = pw; l.angle = soft; lo = bpy.data.objects.new("l", l); v = r2 * d[0] + u2 * d[1] + back * d[2]; lo.rotation_euler = v.to_track_quat("Z", "Y").to_euler(); sc.collection.objects.link(lo)
    wo = bpy.data.worlds.new("w"); sc.world = wo; wo.use_nodes = True; N, L = wo.node_tree.nodes, wo.node_tree.links  # what iron reflects: pale sky, sharp horizon, dark ground
    g = N.new("ShaderNodeTexCoord"); s = N.new("ShaderNodeSeparateXYZ"); L.new(g.outputs["Generated"], s.inputs[0]); mr = N.new("ShaderNodeMapRange"); mr.inputs[1].default_value = -1; L.new(s.outputs[2], mr.inputs[0])
    cr = N.new("ShaderNodeValToRGB"); L.new(mr.outputs[0], cr.inputs[0]); e = cr.color_ramp.elements; e[0].position, e[0].color = 0.0, (0.05, 0.045, 0.04, 1); e[1].position, e[1].color = 1.0, (0.62, 0.70, 0.82, 1)
    for p, c in ((0.46, (0.10, 0.085, 0.07, 1)), (0.54, (0.42, 0.42, 0.42, 1))): x = e.new(p); x.color = c
    bg = N["Background"]; L.new(cr.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 0.6 * key
    sc.render.engine = "CYCLES"; cy = sc.cycles; cy.samples = samples; cy.use_denoising = True; cy.seed = 7; cy.max_bounces = 8; cy.transparent_max_bounces = 24; sc.render.threads_mode = "FIXED"; sc.render.threads = 4
    try:
        pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = "METAL"; pr.get_devices(); [setattr(d, "use", True) for d in pr.devices]; cy.device = "GPU"
    except Exception: pass
    sc.render.film_transparent = True; sc.render.resolution_x, sc.render.resolution_y = W * 4, H * 4; sc.render.filter_size = 1.2; sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.color_depth = "16"; sc.render.filepath = path; bpy.ops.render.render(write_still=True)
