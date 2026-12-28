"""The four guns, one family: the approved blunderbuss (Luka92, "Low-poly blunderbuss", CC-BY 4.0) gives every one its stock,
lock and trigger; musket, volley and mortar get their own barrels (Nexin). gun(name, fat=True) is the picture's version:
barrels thickened so they read at 52 x 36 px. fat=False is the real gun (models.py saves it with its four anchors)."""
import bpy, bmesh, math
from mathutils import Vector, Matrix
import kit as k

BARREL = (-0.70, -0.13)
def source(fat, gain_wood=1.0):
    """The blunderbuss split into its barrel and the rest, in metres, muzzle along -y."""
    have = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=k.GUN); new = [o for o in bpy.data.objects if o not in have]
    m = next(o for o in new if o.type == "MESH"); bm = bmesh.new(); bm.from_mesh(m.data); bm.transform(m.matrix_world); mat = m.data.materials[0]
    for o in new: bpy.data.objects.remove(o)
    # islands: the barrel is the one that reaches the muzzle
    weld = {}; key = lambda v: tuple(round(c, 5) for c in v.co); par = {}
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for v in bm.verts: par.setdefault(key(v), key(v))
    for f in bm.faces:
        a = find(key(f.verts[0]))
        for v in f.verts[1:]: par[find(key(v))] = a
    low = {}
    for v in bm.verts: r = find(key(v)); low[r] = min(low.get(r, 9), v.co.y)
    tip = min(low, key=low.get); bar = [f for f in bm.faces if find(key(f.verts[0])) == tip]; rest = [f for f in bm.faces if find(key(f.verts[0])) != tip]
    a, b = bm.copy(), bm; a.faces.ensure_lookup_table(); ids = {f.index for f in rest}
    bmesh.ops.delete(b, geom=bar, context="FACES"); bmesh.ops.delete(a, geom=[f for f in a.faces if f.index in ids], context="FACES")
    if fat: mat = pretty(mat, gain_wood)
    return b, a, mat

def pretty(mat, gain):
    """The gun's own texture, lit for a small picture on dark stone: walnut a mid brown, its black iron worn steel grey."""
    nt = mat.node_tree; N, L = nt.nodes, nt.links; b = next(n for n in N if n.type == "BSDF_PRINCIPLED"); src = b.inputs["Base Color"].links[0].from_socket; met = b.inputs["Metallic"].links[0].from_socket
    ga = N.new("ShaderNodeGamma"); ga.inputs[1].default_value = 0.8; L.new(src, ga.inputs[0])
    wood = N.new("ShaderNodeVectorMath"); wood.operation = "MULTIPLY"; wood.inputs[1].default_value = (1.75 * gain, 1.5 * gain, 1.25 * gain); L.new(ga.outputs[0], wood.inputs[0])
    steel = N.new("ShaderNodeVectorMath"); steel.operation = "MULTIPLY"; steel.inputs[1].default_value = (3.3, 3.45, 3.6); L.new(ga.outputs[0], steel.inputs[0])
    st = N.new("ShaderNodeMapRange"); st.inputs[1].default_value, st.inputs[2].default_value = 0.1, 0.4; L.new(met, st.inputs[0])
    mix = N.new("ShaderNodeMix"); mix.data_type = "VECTOR"; L.new(st.outputs[0], mix.inputs[0]); L.new(wood.outputs[0], mix.inputs[4]); L.new(steel.outputs[0], mix.inputs[5]); L.new(mix.outputs[1], b.inputs["Base Color"])
    return mat

def put(name, bm, mat): return k.obj(name, bm, mat, angle=0.7)

def stock(bm, end, slim=1.0, deep=1.0, from_y=-0.25, dz=0.0):
    """Moves the fore-stock's end to y = end (metres ahead = -y) and thins it towards the barrel."""
    lo = min(v.co.y for v in bm.verts)
    for v in bm.verts:
        if v.co.y < from_y:
            t = min(1, (from_y - v.co.y) / 0.08); v.co.y = from_y + (v.co.y - from_y) * (end - from_y) / (lo - from_y)
            v.co.x *= 1 + (slim - 1) * t; v.co.z = v.co.z * (1 + (deep - 1) * t) + dz * t
    return bm

def gun(name, fat=False, mats=None):
    """Builds the gun; returns (muzzle distance, support distance)."""
    bm, bar, mat = source(fat); iron, brass, dark = mats or (k.iron(), k.brass(), k.principled("bore", (0.004, 0.004, 0.004), 0.95))
    I = lambda n, b: k.obj(n, b, iron, angle=0.7)
    if name == "blunderbuss":
        put("stock", bm, mat)
        if fat:  # the same bell, wider for the picture, with its own dark throat; the barrel a little fuller
            I("barrel", k.barrel([(0.030, 0.14), (0.056, 0.14), (0.058, 0.20), (0.050, 0.44), (0.054, 0.52), (0.076, 0.585), (0.112, 0.64), (0.147, 0.685), (0.151, 0.697), (0.143, 0.704), (0.128, 0.700)], seg=40))
            k.obj("throat", k.barrel([(0.129, 0.700), (0.094, 0.655), (0.056, 0.60), (0.040, 0.52), (0, 0.50)], seg=40), dark)
        else: put("barrel", bar, mat)
        return 0.68, 0.31
    bar.free()
    if name == "musket":
        L, r = 1.22, 0.043 if fat else 0.0165
        put("stock", stock(bm, -1.04, 0.86 if fat else 0.62, 0.55 if fat else 0.5, from_y=-0.22, dz=0.008 if fat else 0), mat)
        zb = 0.030 if fat else 0.012
        I("barrel", move_z(k.barrel([(0, 0.10), (r * 1.25, 0.10), (r * 1.2, 0.30), (r, 0.50), (r * 0.94, L - 0.012), (r * 0.98, L - 0.008), (r * 0.98, L), (r * 0.6, L)], seg=28), zb))
        k.obj("bore", move_z(k.barrel([(r * 0.62, L + 0.0005), (r * 0.5, L - 0.03), (0, L - 0.03)], seg=28), zb), dark)
        for y in (0.42, 0.70, 0.98): I("band", move_z(k.barrel([(r * 1.02, y - 0.013), (r * 1.22, y - 0.011), (r * 1.22, y + 0.011), (r * 1.02, y + 0.013)], seg=28), zb))
        # the spyglass: two draws and an eyepiece on two iron mounts
        s = 1.55 if fat else 0.72; z = 0.135 if fat else 0.098; y0 = -0.02 if fat else 0.0
        k.obj("glass", move_z(k.barrel([(0, y0), (0.026 * s, y0), (0.026 * s, y0 + 0.022), (0.019 * s, y0 + 0.028), (0.019 * s, y0 + 0.13), (0.025 * s, y0 + 0.135), (0.025 * s, y0 + 0.30), (0.032 * s, y0 + 0.31), (0.032 * s, y0 + 0.35), (0.026 * s, y0 + 0.352)], seg=28), z), brass, angle=0.7)
        k.obj("lens", move_z(k.barrel([(0.026 * s, y0 + 0.350), (0, y0 + 0.345)], seg=28), z), dark)
        for y in (0.09, 0.24): I("mount", k.box((0, -y, (z + zb) / 2), (0.022 * s, 0.022, z - zb)))
        return L, 0.31
    if name == "volley":
        L, r = (0.80, 0.038) if fat else (0.80, 0.0135); R = r * 2.02; zb = 0.030 if fat else 0.010
        put("stock", stock(bm, -0.46, 1.0, 0.8 if fat else 0.62, from_y=-0.22, dz=-0.03 if fat else 0.0), mat)
        for i in range(7):
            a = math.pi / 6 + i * math.pi / 3; x, z = (0, 0) if i == 6 else (R * math.cos(a), R * math.sin(a))
            I("barrel", move_z(k.barrel([(0, 0.17), (r, 0.17), (r, L - 0.01), (r * 0.94, L), (r * 0.60, L)], x, z, 16 if not fat else 24), zb)); k.obj("bore", move_z(k.barrel([(r * 0.62, L + 0.0005), (r * 0.52, L - 0.05), (0, L - 0.05)], x, z, 12 if not fat else 24), zb), dark)
        O = R + r
        I("breech", move_z(k.barrel([(0, 0.10), (O * 0.9, 0.10), (O * 1.1, 0.12), (O * 1.1, 0.19), (O, 0.20), (0, 0.20)], seg=32), zb))
        for y in (0.42, 0.68): I("band", move_z(k.barrel([(O * 0.94, y - 0.022), (O * 1.09, y - 0.018), (O * 1.09, y + 0.018), (O * 0.94, y + 0.022)], seg=32), zb))
        # the crank on the lock side: axle, arm up and back, a round grip that stands out of the outline
        s = 1.0 if fat else 0.5; ax = Vector((-O * 1.02, -0.155, zb + 0.01)); e = ax + Vector((-0.055 * s, 0, 0)); h = e + Vector((0, 0.085 * s, 0.185 * s))
        k.obj("axle", k.rod(ax, e + Vector((-0.014 * s, 0, 0)), 0.026 * s, 20), brass); k.obj("hub", k.rod(ax + Vector((-0.004, 0, 0)), ax + Vector((-0.018 * s, 0, 0)), 0.052 * s, 24), brass)
        k.obj("arm", k.rod(e, h, 0.019 * s, 14, 0.015 * s), brass); k.obj("knob", k.rod(h + Vector((0.012 * s, 0, 0)), h + Vector((-0.085 * s, 0, 0)), 0.026 * s, 20, 0.030 * s), brass)
        return L, 0.31
    if name == "mortar":
        r = 0.125 if fat else 0.058; a, L = (0.16, 0.44) if fat else (0.20, 0.60)
        put("stock", stock(bm, -0.33 if fat else -0.45, 1.0, 0.9, from_y=-0.20, dz=-0.045 if fat else -0.01), mat); zb = 0.045 if fat else 0.0
        if fat: prof = [(0, 0.10), (0.05, 0.10), (0.062, 0.12), (0.062, 0.165), (r * 0.80, 0.18), (r * 0.96, 0.205), (r * 0.96, 0.225), (r * 0.9, 0.235), (r * 0.9, L - 0.07), (r, L - 0.06), (r * 1.1, L - 0.045), (r * 1.1, L - 0.008), (r * 1.06, L), (r * 0.80, L)]
        else: prof = [(0, 0.10), (0.03, 0.10), (0.036, 0.12), (0.036, 0.30), (r * 0.86, 0.33), (r * 0.98, 0.35), (r * 0.98, 0.37), (r * 0.9, 0.38), (r * 0.9, L - 0.05), (r, L - 0.04), (r * 1.08, L - 0.03), (r * 1.08, L - 0.004), (r * 1.04, L), (r * 0.78, L)]
        I("cup", move_z(k.barrel(prof, seg=48 if fat else 28), zb)); k.obj("bore", move_z(k.barrel([(r * 0.81, L + 0.0003), (r * 0.76, L - 0.04), (r * 0.7, L - 0.16), (0, L - 0.18)], seg=48 if fat else 28), zb), dark)
        return L, 0.31
    raise ValueError(name)

def move_z(bm, z): return k.move(bm, Matrix.Translation((0, 0, z)))
