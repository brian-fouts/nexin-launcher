"""The driver on foot: Quaternius' male base body (CC0) walking with the walk of his Universal Animation Library (CC0),
in our own helmet, overalls, gloves, belt and boots. Seen from straight above, 8 headings x (4 standing + 8 walking).
blender -b --factory-startup -P driver.py   (see bake.sh)"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bakekit import *

BODY = f"{SRC}/universal-base-characters/Exports/Godot - UE/Male.glb"
CLIPS = f"{SRC}/universal-animation-library/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb"
SCALE = 0.97  # tiles per metre: 0.6 wide with his arms, and a full stride of 1.3 tiles still fits the frame
BIG = 1.2     # head and boots, so the steps show from above

def load():
    bpy.ops.import_scene.gltf(filepath=CLIPS); acts = {a.name: a for a in bpy.data.actions}
    for o in list(bpy.data.objects):
        if o.type in ("MESH", "ARMATURE"): bpy.data.objects.remove(o)
    had = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=BODY); new = [o for o in bpy.data.objects if o not in had]
    arm = next(o for o in new if o.type == "ARMATURE"); body = next(o for o in new if o.name.startswith("M_Human_Body"))
    for o in new:
        if o.type == "MESH" and o is not body: bpy.data.objects.remove(o)
    return arm, body, acts

def dress(arm, body):
    me = body.data; me.materials.clear(); names = ["paint-cloth", "leather", "boot", "canvas", "skin"]
    for n in names: me.materials.append(material(n))
    cut = bmesh.new(); cut.from_mesh(me)  # clean edges for boots and belt
    for z in (0.27, 0.985, 1.05): bmesh.ops.bisect_plane(cut, geom=cut.verts[:] + cut.edges[:] + cut.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1), dist=1e-5)
    cut.to_mesh(me); cut.free()
    groups = {g.index: g.name for g in body.vertex_groups}
    def bone(v): return groups[max(v.groups, key=lambda g: g.weight).group] if v.groups else ""
    own = [bone(v) for v in me.vertices]; finger = ("hand", "thumb", "index", "middle", "ring", "pinky")
    for p in me.polygons:
        b = [own[i] for i in p.vertices]; c = p.center; p.use_smooth = True; k = 0
        if any(x.startswith(finger) for x in b): k = 1
        elif c.z < 0.27: k = 2
        elif b[0].startswith(("Head", "neck")): k = 4
        elif 0.985 < c.z < 1.05: k = 1  # belt
        elif c.z > 1.05 and 0.075 < abs(c.x) < 0.115 and abs(c.x) < 0.2: k = 3  # braces over the shoulders
        p.material_index = k
    # clothes stand off the body; boots larger round their own middle
    n = [v.normal.copy() for v in me.vertices]
    for v, w, b in zip(me.vertices, n, own):
        if b.startswith(("Head", "neck")): continue
        v.co += w * (0.012 if b.startswith(finger) else 0.020)
        if v.co.z < 0.30: s = 1 if v.co.x > 0 else -1; o = Vector((s * 0.09, 0.03, 0)); v.co = o + (v.co - o) * (1 + (BIG - 1) * min(1, (0.30 - v.co.z) / 0.12))
    # the helmet: a padded tanker's shell with ridges, ear cups and goggles pushed up on the front
    h = Model("helmet"); c = Vector((0, -0.005, 1.70)); r = 0.118 * BIG
    h.add(dome(c.x, c.y, c.z - 0.01, r, r * 0.98, 28, 8, stretch=(0.94, 1.10)), "paint-cloth", smooth=True)
    rim = disc(0, 0, 0, r * 1.20, 0.035, 28); bmesh.ops.transform(rim, matrix=Matrix.Translation((c.x, c.y, c.z - 0.045)) @ Matrix.Diagonal((0.95, 1.10, 1, 1)), verts=rim.verts); h.add(rim, "leather", 0.008)
    for x in (-0.055, 0, 0.055):
        q = [Vector((x * 1.1, c.y + r * 1.10 * math.cos(t) * math.sqrt(1 - (x / r) ** 2), c.z + r * 0.99 * math.sin(t) * math.sqrt(1 - (x / r) ** 2))) for t in [math.pi * (0.20 + 0.60 * k / 9) for k in range(10)]]
        for a, b in zip(q, q[1:]): h.add(rod(a, b, 0.013, 8), "paint-cloth")
    h.both(lambda s: rod((s * r * 0.86, 0.005, c.z - 0.02), (s * r * 1.12, 0.005, c.z - 0.02), 0.047, 16), "leather", 0.006)
    h.both(lambda s: rod((s * 0.045, -r * 0.98, c.z + 0.045), (s * 0.045, -r * 1.16, c.z + 0.035), 0.040, 16), "leather", 0.005); h.both(lambda s: rod((s * 0.045, -r * 1.12, c.z + 0.04), (s * 0.045, -r * 1.18, c.z + 0.034), 0.030, 16), "scope")
    ob = h.done(); ob.parent = arm; g = ob.vertex_groups.new(name="Head"); g.add(range(len(ob.data.vertices)), 1.0, "REPLACE"); ob.modifiers.new("a", "ARMATURE").object = arm
    for m in _mats_used(): follow_rest(m)

def _mats_used(): return [m for m in bpy.data.materials if m.use_nodes and "co" in m.node_tree.nodes]
def follow_rest(m):
    """Dirt sits on the cloth as it moves: textures by the resting shape, not by where the body is now."""
    nt = m.node_tree; co = nt.nodes["co"]
    for l in list(co.outputs["Object"].links): nt.links.new(co.outputs["Generated"], l.to_socket)

def pose(arm, act, f):
    ad = arm.animation_data or arm.animation_data_create(); ad.action = act
    if act.slots: ad.action_slot = act.slots[0]
    bpy.context.scene.frame_set(int(f), subframe=f - int(f)); 

def main():
    setup(int(os.environ.get("SPP", 40))); arm, body, acts = load(); dress(arm, body)
    root = bpy.data.objects.new("turn", None); bpy.context.scene.collection.objects.link(root); root.scale = (SCALE,) * 3
    arm.parent = root; pb = arm.pose.bones; arm.animation_data_create()
    walk = acts["Walk_Loop"]; W0, W1 = walk.frame_range
    # begin the stride where the feet pass each other
    def feet(f):
        pose(arm, walk, f); bpy.context.view_layer.update(); return pb["foot_l"].head.y - pb["foot_r"].head.y, pb["foot_l"].head.copy(), pb["foot_r"].head.copy()
    N = 64; gap = [feet(W0 + (W1 - W0) * k / N)[0] for k in range(N)]; k0 = min(range(N), key=lambda k: abs(gap[k])); step = max(gap) - min(gap)
    print(f"INFO: feet pass at {k0}/{N}; furthest apart {max(abs(g) for g in gap) * SCALE:.2f} tiles; full stride {step * SCALE:.2f}", flush=True)
    for h in range(8):
        for i in range(12):
            # standing = the moment of the walk when the feet are together, so the two join without a jump
            pose(arm, walk, W0 + (W1 - W0) * ((max(0, i - 4) / 8 + k0 / N) % 1)); bpy.context.view_layer.update()
            if i < 4:  # breathing, and a look a little left, then right
                p = pb["spine_03"]; p.scale = (1 + (0, 0.02, 0.035, 0.02)[i],) * 3; bpy.context.view_layer.update()
                p = pb["Head"]; M = p.matrix.copy(); t = M.translation.copy(); p.matrix = Matrix.Translation(t) @ Matrix.Rotation((0, 0.22, 0, -0.22)[i], 4, "Z") @ Matrix.Translation(-t) @ M
            else: pb["spine_03"].scale = (1, 1, 1)
            root.rotation_euler.z = math.pi / 2 - 2 * math.pi * h / 8
            # shoot() draws the pose as it stands: no frame change after this, or the clip would undo it
            arm.animation_data.action = None
            shoot(f"driver.{h}.{i:02d}", 80, 80)

if __name__ == "__main__": main()
