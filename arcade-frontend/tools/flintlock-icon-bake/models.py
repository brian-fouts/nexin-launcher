"""Saves the musket, volley gun and hand mortar as models for the Gunner's hands (not wired into the game yet): real
proportions, grip at the origin, barrel along +z, the four anchors src/art/longGuns.ts reads (grip, support, muzzle, butt).
  CTF_SRC=... CTF_GUN=... blender -b --factory-startup -P models.py -- <out folder>"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Matrix
import kit as k, guns

BANDS = {"iron": (0.02, 0.70), "brass": (0.74, 0.88), "bore": (0.92, 0.98)}  # what part of the one texture each metal lies in, bottom to top
def metals(tmp):
    """One 128 px colour map for every metal part: rusty_metal_02, greyed; the approved gun's black iron, brass, the dark bore."""
    im = bpy.data.images.load(os.path.join(k.DL, "rusty_metal_02", "Diffuse.jpg")); im.scale(128, 128); a = np.empty(128 * 128 * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(128, 128, 4)
    g = a[..., :3].mean(-1, keepdims=True); g = 1 + (g / g.mean() - 1) * 0.8
    for tint, lo, hi in (((0.245, 0.24, 0.235), 0, 0.72), ((0.55, 0.40, 0.18), 0.72, 0.90), ((0.02, 0.02, 0.02), 0.90, 1)): s = slice(round(lo * 128), round(hi * 128)); a[s, :, :3] = np.clip(g[s] * np.array(tint), 0, 1)
    o = bpy.data.images.new("metal", 128, 128); o.pixels.foreach_set(a.ravel()); o.filepath_raw = os.path.join(tmp, "metal.png"); o.file_format = "PNG"; o.save()
    m = k.principled("metal", rough=0.45, metal=0.5); t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = o; m.node_tree.links.new(t.outputs[0], m.node_tree.nodes["Principled BSDF"].inputs["Base Color"]); return m

def main(out):
    tmp = os.environ.get("TMPDIR", "/tmp"); os.makedirs(out, exist_ok=True)
    for name in ("musket", "volley", "mortar"):
        k.reset(); k.SIDES[0] = 0.5; metal = metals(tmp); mats = [k.principled(n) for n in BANDS]
        length, support = guns.gun(name, fat=False, mats=mats); parts = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        for i in bpy.data.images:
            if i.name.startswith("mr"): i.scale(128, 128); i.pack()  # room for the metal map in the gun budget (scripts/art-check.mjs)
        for o in parts:
            k.bake_mods(o); me = o.data
            if not me.uv_layers:  # round the barrel and along it
                uv = me.uv_layers.new(name="UVMap"); lo, hi = BANDS[me.materials[0].name.split(".")[0]]; me.materials.clear(); me.materials.append(metal); C = np.array([v.co[:] for v in me.vertices]).mean(0)
                for p in me.polygons:
                    A = [math.atan2(me.vertices[me.loops[l].vertex_index].co.z - C[2], me.vertices[me.loops[l].vertex_index].co.x - C[0]) / (2 * math.pi) for l in p.loop_indices]
                    for l, a in zip(p.loop_indices, A): uv.data[l].uv = (a + (1 if max(A) - a > 0.5 else 0), lo + (hi - lo) * min(1, max(0, -me.vertices[me.loops[l].vertex_index].co.y / 1.25)))
            else: me.uv_layers[0].name = "UVMap"
        bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in parts]; bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); gun = bpy.context.object; gun.name = "mesh"
        P = np.array([v.co[:] for v in gun.data.vertices]); zb = {"musket": 0.012, "volley": 0.010, "mortar": 0.0}[name]
        gun.data.transform(Matrix.Translation((0, 0, -zb)))  # the bore on the axis from grip to muzzle
        root = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(root); gun.parent = root
        for n, at in (("grip", (0, 0, 0)), ("support", (0, -support, 0)), ("muzzle", (0, -length, 0)), ("butt", (0, 0.322, -0.042 - zb))): e = bpy.data.objects.new(n, None); e.location = at; e.parent = root; bpy.context.scene.collection.objects.link(e)
        bpy.ops.export_scene.gltf(filepath=os.path.join(out, name + ".glb"), export_format="GLB", export_yup=True, export_image_format="WEBP", export_image_quality=88, export_animations=False, use_selection=False, export_cameras=False, export_lights=False)
        print("SAVED", name, sum(len(p.vertices) - 2 for p in gun.data.polygons), "tris", P.min(0).round(3), P.max(0).round(3), os.path.getsize(os.path.join(out, name + ".glb")))
main(sys.argv[sys.argv.index("--") + 1])
