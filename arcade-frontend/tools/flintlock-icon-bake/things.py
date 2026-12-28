"""The gadgets, the boot, the satchel and the crossed guns. Each builds its scene; a returned dict overrides the shot."""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix, noise
import kit as k, guns

def model(name):
    """A Poly Haven model with its own materials, standing on z = 0 around the z axis."""
    have = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(k.DL, name, name + ".gltf")); new = [o for o in bpy.data.objects if o not in have]; bpy.context.view_layer.update()
    out = []
    for o in new:
        if o.type == "MESH": o.data.transform(o.matrix_world); out.append(o)
    for o in out: o.parent = None; o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o.type != "MESH": bpy.data.objects.remove(o)
    P = np.array([v.co[:] for o in out for v in o.data.vertices]); lo, hi = P.min(0), P.max(0)
    for o in out: o.data.transform(Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
    return out, hi - lo
def outline(objs, n=40, free=0):
    """The largest radius at each height: (height, radius) samples of a round model. free: only near its front and back (clear of handles)."""
    P = np.array([v.co[:] for o in objs for v in o.data.vertices]); P = P[np.abs(P[:, 0]) < np.abs(P[:, 1]) * free] if free else P; r = np.hypot(P[:, 0], P[:, 1]); H = P[:, 2].max(); z = np.linspace(0, H, n)
    got = [(q, r[near].max()) for q in z if (near := np.abs(P[:, 2] - q) < H / n * 1.5).any()]
    return z, np.interp(z, *zip(*got))
def grade(o, gain, tint=(1, 1, 1), sat=1.0):
    for m in o.data.materials:
        nt = m.node_tree; b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); src = b.inputs["Base Color"].links[0].from_socket
        hs = nt.nodes.new("ShaderNodeHueSaturation"); hs.inputs["Saturation"].default_value = sat; nt.links.new(src, hs.inputs["Color"])
        mu = nt.nodes.new("ShaderNodeVectorMath"); mu.operation = "MULTIPLY"; mu.inputs[1].default_value = [gain * t for t in tint]; nt.links.new(hs.outputs[0], mu.inputs[0]); nt.links.new(mu.outputs[0], b.inputs["Base Color"])

def bomb():
    ir = k.textured("castiron", "rusty_metal_02", tint=(0.92, 0.97, 1.06), sat=0.15, gain=0.32, gamma=1.0, scale=1.2, rough=(0.38, 0.55), metal=0.5, bump=0.8)
    k.rough_up(k.obj("ball", k.ball((0, 0, 0), 0.5, seg=64), ir), 0.012, 5)
    d = Vector((0.30, -0.18, 1)).normalized(); neck = k.along(k.lathe([(0.17, 0), (0.17, 0.10), (0.155, 0.12), (0.10, 0.12), (0.09, 0.06), (0, 0.06)], 40), d * 0.46, d); k.obj("neck", neck, ir)
    p = k.smoothline([d * 0.50, d * 0.66, d * 0.78 + Vector((0.10, 0, 0.03)), d * 0.80 + Vector((0.25, 0, 0.09)), d * 0.80 + Vector((0.36, 0, 0.22))])
    k.rope("fuse", p, 0.055, k.hemp()); k.spark(p[-1] + Vector((0.01, 0, 0.03)), 0.095, 3)

def keg():
    objs, s = model("wine_barrel_01"); h = s[2]
    for o in objs: grade(o, 1.15, (1.0, 0.88, 0.74), 0.85)
    z, r = outline(objs); R = lambda q: float(np.interp(q, z, r)); hemp = k.hemp()
    for q in (0.27, 0.73):
        for dz in (-0.020, 0.020): k.rope("band", k.ring((0, 0, h * (q + dz)), R(h * (q + dz)) + h * 0.008), h * 0.026, hemp, 0.12, True)
    top = Vector((0.02 * h, -0.05 * h, h * 0.97)); k.obj("bung", k.rod(top - Vector((0, 0, h * 0.05)), top + Vector((0, 0, h * 0.045)), h * 0.055, 24, h * 0.045), k.principled("plug", (0.16, 0.09, 0.045), 0.8))
    p = k.smoothline([top, top + Vector((0, 0, h * 0.10)), top + Vector((h * 0.05, 0, h * 0.18)), top + Vector((h * 0.14, 0, h * 0.21)), top + Vector((h * 0.21, 0, h * 0.27))])
    k.rope("fuse", p, h * 0.028, hemp); k.spark(p[-1], h * 0.07, h * h * 2)

def tar():
    objs, s = model("ceramic_pot"); h = 0.325; tall = 1.12  # the rim; its lid and knob come off, the cloth takes their place
    for o in objs:
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > h or (v.co.z > h - .015 and math.hypot(v.co.x, v.co.y) < .19)], context="VERTS"); bm.to_mesh(o.data); bm.free(); o.data.transform(Matrix.Diagonal((1, 1, tall, 1))); grade(o, 0.72, (1.0, 0.68, 0.46), 1.2)
    h *= tall; z, r = outline(objs, 60, 0.5); W = float(r.max()); R = lambda q: float(np.interp(q, z, r)); black = k.tar()
    mouth = R(h * 0.97)
    # the tarred cloth over the mouth, tied with rope, its hem standing out in folds
    top = h * 0.985; bm = bmesh.new(); n = 144; rows = []
    fold = lambda a: 0.5 + 0.5 * math.sin(a * 13 + 1.3 * math.sin(a * 3))
    for q, (rr, zz, f) in enumerate(((0.0, 0.17, 0), (0.35, 0.165, .02), (0.7, 0.135, .04), (0.95, 0.08, .06), (1.03, 0.0, .08), (1.0, -0.06, .08), (1.07, -0.12, .14), (1.13, -0.20, .20), (1.14, -0.22, .20))):
        rows.append([bm.verts.new((0, 0, top + mouth * zz))] if rr == 0 else [bm.verts.new((mouth * rr * (1 + f * (fold(a) - .5)) * math.cos(a), mouth * rr * (1 + f * (fold(a) - .5)) * math.sin(a), top + mouth * (zz - f * .25 * fold(a * 1.0 + .7)))) for a in (2 * math.pi * i / n for i in range(n))])
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new([a[0], b[i], b[(i + 1) % n]] if len(a) == 1 else [a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]])
    c = k.obj("cloth", bm, k.linen(tint=(1.0, 0.74, 0.46), sat=0, gain=0.62, scale=4), angle=3); m = c.modifiers.new("t", "SOLIDIFY"); m.thickness = mouth * 0.03
    k.rope("tie", k.ring((0, 0, top - mouth * 0.05), mouth * 1.05), mouth * 0.065, k.hemp(), 0.12, True)
    # tar soaked through the cloth: a glossy pool on top and four uneven runs over the rope and down the side
    P = [k.obj("pool", k.ball((0, 0, top + mouth * .13), 1, (mouth * .86, mouth * .86, mouth * .11), 48))]
    for a, low, w in ((-146, .46, .8), (-104, .10, 1.5), (-66, .52, .9), (-30, .24, 1.2), (40, .5, 1), (130, .4, 1)):
        a = math.radians(a); side = [(R(q * h) + W * .02, q * h) for q in np.linspace(.80, low, 12)]
        L = k.smoothline([Vector((r * math.cos(a), r * math.sin(a), z)) for r, z in [(mouth * .55, top + mouth * .15), (mouth * .92, top + mouth * .11), (mouth * 1.12, top - mouth * .06), (mouth * 1.14, top - mouth * .24)] + side], 3)
        P.append(k.obj("run", k.tube(L, lambda t, w=w: W * w * (.115 - .045 * t), 12))); P.append(k.obj("drop", k.ball(L[-1], W * .088 * w, (1, 1, 1.3), 16)))
    k.solid("tar", P, W * .02, black, 8)

def mantlet():
    ir = k.iron(0.9); n = 6; W = 1.0; w = W / n; arch = lambda x: 1.02 + 0.16 * math.sqrt(max(0, 1 - (x / 0.62) ** 2)) - 0.0
    for i in range(n):  # planks, each a little different; the board leans back on its leg
        x0, x1 = -W / 2 + i * w + 0.006, -W / 2 + (i + 1) * w - 0.006; pts = [(x0, 0.0 + 0.018 * (i % 3))] + [(x1, 0.0 + 0.018 * (i % 3))] + [(x1 + (x0 - x1) * t, arch(x1 + (x0 - x1) * t) - 0.02 * ((i * 5) % 3)) for t in (0, .5, 1)]
        bm = bmesh.new(); f = [bm.verts.new((x, -0.045 + 0.007 * (i % 2), z)) for x, z in pts]; b = [bm.verts.new((x, 0.045, z)) for x, z in pts]; bm.faces.new(f); bm.faces.new(b[::-1])
        for j in range(5): bm.faces.new((f[j], b[j], b[(j + 1) % 5], f[(j + 1) % 5]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); g = (1.0, .82, 1.12, .9, 1.05, .78)[i]
        o = k.obj("plank", bm, k.planks(scale=1.1, gain=1.55 * g, tint=(1.0, 0.72, 0.47), stretch=(1, 1, 1)), bevel=0.012); 
    for z in (0.27, 0.80):
        k.obj("band", k.box((0, -0.058, z), (W * 1.02, 0.03, 0.105)), ir, bevel=0.008)
        for i in range(n): k.obj("stud", k.ball((-W / 2 + (i + .5) * w, -0.074, z), 0.028, (1, .7, 1), 16), ir)
    lean = Matrix.Rotation(math.radians(-13), 4, "X")
    for o in bpy.context.scene.objects: o.matrix_world = lean @ o.matrix_world
    wood = k.planks(scale=1.3, gain=1.2, tint=(1.0, 0.70, 0.45)); a, b = lean @ Vector((0.30, 0.05, 0.93)), Vector((0.42, 0.80, 0.02))
    d = b - a; q = d.to_track_quat("Z", "Y").to_matrix(); k.obj("leg", k.box((a + b) / 2, (0.085, 0.085, d.length), q), wood, bevel=0.01)
    a = lean @ Vector((0.36, 0.05, 0.16)); b2 = Vector((0.415, 0.72, 0.13)); d = b2 - a; k.obj("strut", k.box((a + b2) / 2, (0.06, 0.06, d.length), d.to_track_quat("Z", "Y").to_matrix()), wood, bevel=0.01)
    return dict(az=-38, el=20)

def tonic():
    prof = [(0, 0), (6, .3), (9.2, 3), (11, 7), (11, 11), (9, 15), (5, 18.4), (3.7, 20), (3.5, 23.6), (4.5, 24.2), (4.5, 25.4), (3.4, 25.6)]
    S = 0.04; glass = bpy.data.materials.new("glass"); glass.use_nodes = True; N, L = glass.node_tree.nodes, glass.node_tree.links; N.clear()
    o, mx, tr, gl, fr = (N.new("ShaderNode" + t) for t in ("OutputMaterial", "MixShader", "BsdfTransparent", "BsdfGlossy", "Fresnel")); fr.inputs[0].default_value = 1.6; gl.inputs["Roughness"].default_value = 0.08; tr.inputs[0].default_value = (0.80, 0.92, 0.80, 1)
    L.new(fr.outputs[0], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(gl.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], o.inputs[0])
    fine = lambda p: [(v.x, v.y) for v in k.smoothline([Vector((r, z, 0)) for r, z in p], 6)]; prof = [(0, 0)] + fine(prof[1:])
    k.obj("glass", k.lathe([(r * S, z * S) for r, z in prof], 64), glass, angle=3)
    liq = [(0, .5), (5.6, .8), (8.7, 3.3), (10.4, 7), (10.4, 11), (8.6, 14.6), (0, 14.7)]  # #4f7d3c, lit from inside so it glows a little through the glass
    m = k.principled("liquid", (0.075, 0.150, 0.042), 0.25); b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Emission Color"].default_value = (0.085, 0.16, 0.04, 1); b.inputs["Emission Strength"].default_value = 0.35
    k.obj("liquid", k.lathe([(0, .5 * S)] + [(r * S, z * S) for r, z in fine(liq[1:-1])] + [(0, 14.7 * S)], 64), m, angle=0.9)
    k.obj("cork", k.lathe([(0, 21 * S), (3.1 * S, 21 * S), (3.4 * S, 26 * S), (3.9 * S, 30 * S), (3.6 * S, 30.6 * S), (0, 30.6 * S)], 32), k.principled("cork", (0.30, 0.17, 0.08), 0.9))
    lea = k.leather(gain=1.3, scale=2.5); pr = lambda z: float(np.interp(z, [p[1] for p in prof], [p[0] for p in prof]))
    def strip(z0, z1, out=0.35): return [(pr(z0 + (z1 - z0) * t / 6) * S + out * S, (z0 + (z1 - z0) * t / 6) * S) for t in range(7)]
    for z0, z1 in ((8.0, 10.4), (20.3, 22.4)):  # the sling: a belt round the belly, a collar, two straps up the sides, a cord
        o = k.obj("belt", k.lathe(strip(z0, z1), 64), lea, angle=3); md = o.modifiers.new("t", "SOLIDIFY"); md.thickness = 0.5 * S; md.offset = 1
    for a in (-128, -38, 52, 142):
        a = math.radians(a); c, s = math.cos(a), math.sin(a); bm = bmesh.new(); rows = []
        for z in np.linspace(0.6, 21.5, 26): r = pr(z) * S + 0.4 * S; rows.append([bm.verts.new((r * c - s * w * S, r * s + c * w * S, z * S)) for w in (-1.0, 1.0)])
        for p, q in zip(rows, rows[1:]): bm.faces.new((p[0], p[1], q[1], q[0]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = k.obj("strap", bm, lea, angle=3); md = o.modifiers.new("t", "SOLIDIFY"); md.thickness = 0.5 * S; md.offset = 1
    p = k.smoothline([Vector((-4.4 * S, 0, 21.3 * S)), Vector((-9 * S, 0, 24 * S)), Vector((-13 * S, 0, 20 * S)), Vector((-14.5 * S, 0, 12 * S)), Vector((-13.4 * S, 0, 5 * S))]); k.obj("cord", k.tube(p, 0.75 * S), lea, angle=3)

def boot_parts(m_lea, m_sole):
    """A tall worn boot, toe towards +x, in metres x 3."""
    sec = [((0.02, 0, 1.12), .235, .20), ((0.0, 0, .95), .225, .19), ((-.01, 0, .75), .205, .175), ((0.0, 0, .55), .185, .155), ((0.03, 0, .40), .185, .15)]
    bm = bmesh.new(); rows = []; n = 32
    for (x, y, z), rx, ry in sec: rows.append([bm.verts.new((x + rx * math.cos(2 * math.pi * i / n), y + ry * math.sin(2 * math.pi * i / n), z)) for i in range(n)])
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    P = [k.obj("shaft", bm)] + [k.obj("b", k.ball(c, 1, s, 24)) for c, s in (((-.02, 0, .22), (.205, .165, .21)), ((.10, 0, .30), (.20, .150, .20)), ((.24, 0, .22), (.22, .150, .165)), ((.42, 0, .16), (.24, .165, .135)), ((.56, 0, .135), (.17, .150, .115)))]
    P.append(k.obj("floor", k.box((.25, 0, .10), (.62, .24, .10))))
    b = k.solid("boot", P, 0.016, m_lea, 14); k.bake_mods(b)
    for v in b.data.vertices:  # creases at the ankle and instep, a slack shaft
        x, y, z = v.co; c = math.exp(-((z - .50) / .16) ** 2) * math.sin(z * 62 + x * 9 + 2 * noise.noise(v.co * 5)) * .010 + math.exp(-((x - .33) / .10) ** 2 - ((z - .30) / .10) ** 2) * math.sin(x * 70) * .009
        v.co += v.normal * (c + .012 * noise.noise(v.co * 4))
    # sole and stacked heel from the foot's own outline
    def plate(z0, z1, grow, keep, mat):
        pts = [(-.235, 0), (-.20, .11), (-.08, .155), (.10, .13), (.26, .135), (.45, .175), (.62, .155), (.735, .07), (.755, 0)]; pts = pts + [(x, -y) for x, y in pts[-2:0:-1]]
        L = k.smoothline([Vector((x, y, 0)) for x, y in pts + pts[:1]], 5)[:-1]; L = [p for p in L if keep(p.x)]; bm = bmesh.new(); a = [bm.verts.new((p.x * grow, p.y * grow, z0)) for p in L]; b = [bm.verts.new((p.x * grow, p.y * grow, z1)) for p in L]
        bm.faces.new(a); bm.faces.new(b)
        for i in range(len(L)): bm.faces.new((a[i], b[i], b[(i + 1) % len(L)], a[(i + 1) % len(L)]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); k.obj("sole", bm, mat, bevel=.008)
    plate(.015, .062, 1.03, lambda x: True, m_sole); plate(-.085, .013, 1.0, lambda x: x < .09, m_sole)

def jump():
    lea = k.leather(gain=1.55, scale=1.6, tint=(1.0, .80, .60)); dark = k.leather(gain=.55, scale=2, tint=(1, .8, .62)); boot_parts(lea, dark)
    # turned-down cuff with a dark opening, and an ankle strap with an iron buckle
    c = k.obj("cuff", k.lathe([(.255, .93), (.275, .90), (.285, .93), (.272, 1.08), (.262, 1.17), (.245, 1.19), (.222, 1.175), (.21, 1.10)], 48), dark, angle=3); c.data.transform(Matrix.Translation((.018, 0, 0)) @ Matrix.Diagonal((1, .86, 1, 1)))
    k.rough_up(c, .012, 6); k.obj("inside", move(k.lathe([(.222, 1.125), (0, 1.12)], 32), (.018, 0, 0), (1, .86, 1)), k.principled("in", (.012, .008, .006), 1))
    tilt = Matrix.Rotation(math.radians(24), 3, "Y"); ring = [Vector((.045, 0, .37)) + tilt @ v for v in k.ring((0, 0, 0), .222, 64, .182)]; bm = bmesh.new(); up = tilt @ Vector((0, 0, .032)); rows = [[bm.verts.new(p - up), bm.verts.new(p + up)] for p in ring]
    for i in range(64): bm.faces.new((rows[i][0], rows[i][1], rows[(i + 1) % 64][1], rows[(i + 1) % 64][0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); s = k.obj("strap", bm, dark, angle=3); m = s.modifiers.new("t", "SOLIDIFY"); m.thickness = .02; m.offset = 1
    p = Vector((.05, -.205, .37)); q = [p + tilt @ Vector(v) for v in ((-.055, 0, -.05), (.055, 0, -.05), (.055, 0, .05), (-.055, 0, .05))]; k.obj("buckle", k.tube(q, .014, 8, closed=True), k.brass(), angle=.6)
    for o in list(bpy.context.scene.objects): o.matrix_world = Matrix.Translation((0, 0, .34)) @ Matrix.Rotation(math.radians(14), 4, "Y") @ o.matrix_world  # in the air, toe a little down
    k.puffs("dust", [(Vector((x, .05 * (i % 3), z)), r) for i, (x, z, r) in enumerate(((-.34, -.07, .10), (-.20, -.05, .15), (-.02, -.08, .15), (.16, -.06, .16), (.34, -.08, .15), (.50, -.05, .13), (.63, -.08, .09), (-.10, .04, .10), (.42, .05, .09)))], (.55, .46, .35), .55)
    return dict(az=-12, el=14, fill=.92)
def move(bm, t, s=(1, 1, 1)): return k.move(bm, Matrix.Translation(t) @ Matrix.Diagonal((*s, 1)))

def supplies():
    lea = k.leather(gain=1.5, scale=1.5, tint=(1.0, .78, .55)); dark = k.leather(gain=.7, scale=1.8, tint=(1, .78, .58)); br = k.brass()
    # the body: a soft open box, fuller at the bottom
    W, Dp, H = .56, .24, .72; n = 64; bm = bmesh.new(); rows = []
    sq = lambda a, e=.38: (math.copysign(abs(math.cos(a)) ** e, math.cos(a)), math.copysign(abs(math.sin(a)) ** e, math.sin(a)))
    for z, s in ((0, .84), (.03, .95), (.12, 1.04), (.30, 1.05), (.50, 1.0), (H, .96), (H + .012, .93), (H - .05, .90), (H - .25, .88)):
        rows.append([bm.verts.new((W * s * sq(a)[0], Dp * s * sq(a)[1], z)) for a in (2 * math.pi * i / n for i in range(n))])
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rows[0][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); k.rough_up(k.obj("bag", bm, lea, angle=3), .022, 4)
    bm = bmesh.new(); bm.faces.new([bm.verts.new((W * .9 * sq(a)[0], Dp * .9 * sq(a)[1], H - .16)) for a in (2 * math.pi * i / n for i in range(n))]); k.obj("dark", bm, k.principled("in", (.012, .009, .007), 1))
    # the flap thrown open behind, a front pocket with a strap and buckle, seams
    bm = bmesh.new(); rows = []
    for t in np.linspace(0, 1, 14): y, z = Dp * .9 + .16 * t + .05 * math.sin(t * 3), H - .02 + .36 * math.sin(t * 2.2); w = W * (.95 - .22 * max(0, t - .6) ** 1.2); rows.append([bm.verts.new((w * u, y + .02 * math.cos(u * 4), z - .06 * u * u * t)) for u in np.linspace(-1, 1, 20)])
    for a, b in zip(rows, rows[1:]):
        for i in range(19): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    o = k.obj("flap", bm, dark, angle=3); m = o.modifiers.new("t", "SOLIDIFY"); m.thickness = .035
    k.obj("pocket", k.box((0, -Dp * 1.05, .26), (.66, .10, .36)), lea, bevel=.045); k.obj("lid", k.box((0, -Dp * 1.05 - .035, .40), (.70, .09, .15)), dark, bevel=.035)
    k.obj("tongue", k.box((0, -Dp * 1.05 - .085, .33), (.085, .02, .26)), dark, bevel=.006); q = [Vector((x, -Dp * 1.05 - .105, z)) for x, z in ((-.065, .25), (.065, .25), (.065, .36), (-.065, .36))]; k.obj("buckle", k.tube(q, .016, 8, closed=True), br, angle=.6)
    p = k.smoothline([Vector((-W * .98, 0, H * .86)), Vector((-W * 1.16, 0, H * 1.10)), Vector((-W * 1.26, -.02, H * .75)), Vector((-W * 1.22, -.06, H * .30)), Vector((-W * 1.05, -.08, .04))]); k.ribbon("strap", p, Vector((0, .075, .02)), dark, .03)
    # inside: a bomb with its fuse, and a corked flask
    k.obj("ball", k.ball((.23, 0, H - .02), .20, seg=40), k.textured("castiron", "rusty_metal_02", tint=(.92, .97, 1.06), sat=.15, gain=.34, scale=1.2, rough=(.38, .55), metal=.5)); k.obj("neck", k.rod((.25, 0, H + .15), (.265, 0, H + .22), .07, 24), k.iron(.6))
    k.rope("fuse", k.smoothline([Vector((.265, 0, H + .20)), Vector((.28, 0, H + .32)), Vector((.36, -.02, H + .42)), Vector((.48, -.05, H + .40)), Vector((.55, -.08, H + .30))]), .035, k.hemp())
    k.obj("bottle", move(k.lathe([(.16, 0), (.15, .08), (.075, .20), (.07, .31), (.09, .32), (.09, .345), (.06, .35)], 32), (-.22, -.02, H - .10)), k.principled("green", (.05, .125, .028), .12, Emission_Color=(.05, .13, .025, 1), Emission_Strength=.25), angle=.8)
    k.obj("cork", k.rod((-.22, -.02, H + .22), (-.22, -.02, H + .36), .062, 24, .075), k.principled("cork", (.32, .18, .085), .9))
    return dict(az=-20, el=24)

def armory():
    """Musket and blunderbuss crossed: both turned in the picture's own plane (seen flat from the lock side)."""
    for name, turn, back in (("musket", 1, 0.6), ("blunderbuss", -1, 0.0)):
        have = set(bpy.data.objects); guns.gun(name, fat=True); new = [o for o in bpy.data.objects if o not in have]
        mid = .45 if name == "musket" else .19; s = 1.0 if name == "musket" else 1.42
        # seen from -x: screen right = -y, muzzles up, turned a little towards the viewer; the blunderbuss mirrored to point left
        t = Matrix.Translation((back, 0, 0)) @ Matrix.Diagonal((1, turn, 1, 1)) @ Matrix.Rotation(math.radians(-42), 4, "X") @ Matrix.Rotation(math.radians(-26), 4, "Z")
        for o in new: o.matrix_world = t @ Matrix.Diagonal((s, s, s, 1)) @ Matrix.Translation((0, mid, 0)) @ o.matrix_world
    return dict(az=90, el=0, fill=.96)
