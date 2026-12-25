"""The shop's pictures (docs/art/nexin-nebula.md, docs/art/arcade-shop.md): renders of the pieces the Scout carries, from the
same high models loadout.py makes the game's meshes from, in each team's paint, under one set of lights. A shield is shown by
its glowing heads; an empty slot has a bolted hatch with its part's outline stamped in. Usage (from arcade-frontend/), as build.py:
  NEBULA_SRC=<ambientCG folder> blender -b --factory-startup -P tools/nebula/build.py -- shop
Out: public/sprites/nexin-nebula-<team>/shop-<hash>.webp and shop.json (5 x 5 cells of 160 px; the page loads only its own team's)."""
import glob, hashlib, json, math, os
import bpy
from mathutils import Matrix, Vector
from kit import *
import dreadnought, fighter, frigate, gunship, interceptor, scout
from loadout import bot, cradle, emitters, engine, needles

TEAMS = ["#3d86ff", "#ff7a1a", "#fff39a", "#2fbf71"]
CELL, COLS, SS = 160, 5, 2
KEYS = ["needle", "engine1", "engine2", "engine3", "shield1", "shield2", "shield3", "repair1", "repair2", "repair3", "cover_engine", "cover_shield", "cover_repair",
        "scout", "dreadnought", "siege", "shock",
        "interceptor", "gunship", "laser", "focus", "plasma", "charged",
        "fighter", "frigate", "cannon", "rail", "missile", "remote", "burst"]  # burst: what the HUD shows while a warhead can be set off
HULLS = {"scout": (scout, "guns"), "dreadnought": (dreadnought, "siege"), "interceptor": (interceptor, "laser"), "gunship": (gunship, "plasma"), "fighter": (fighter, "cannon"), "frigate": (frigate, "missile")}
GUNS = {"siege": (dreadnought, False), "shock": (dreadnought, True), "laser": (interceptor, False), "focus": (interceptor, True), "plasma": (gunship, False), "charged": (gunship, True), "cannon": (fighter, False), "rail": (fighter, True), "missile": (frigate, False), "remote": (frigate, True)}  # which module draws it
LONGEST = 84.0  # world px: all hulls are shown at one scale
STAMP = {"cover_engine": "engine3", "cover_shield": "shield2", "cover_repair": "repair2"}  # whose outline is on the hatch
# the way each kind is turned (seen from above) and the camera's height, in degrees; how much of its cell each step fills
VIEW = {"needle": (38, 40), "engine": (142, 34), "shield": (38, 44), "repair": (-38, 38), "cover": (90, 89.9), "hull": (52, 52), "gun": (52, 40)}
FILL = {"siege": 0.80, "shock": 0.94, "laser": 0.80, "focus": 0.94, "plasma": 0.80, "charged": 0.94, "cannon": 0.80, "rail": 0.94, "missile": 0.82, "remote": 0.95, "cover_engine": 1.0, "cover_shield": 1.0, "cover_repair": 1.0, "needle": 0.92, "engine1": 0.68, "engine2": 0.85, "engine3": 0.92, "shield1": 0.74, "shield2": 0.88, "shield3": 0.95, "repair1": 0.52, "repair2": 0.88, "repair3": 0.92}

def mask(team, D, part):
    """Where a hull carries this team's paint, seen from above: 1024 x 1024 on 100 world px."""
    g = (np.arange(1024) + 0.5) / 1024 * 100 - 50; x, y = np.meshgrid(g, g); v = np.broadcast_to(np.asarray(D.masks(x, y, part)[team], np.float32), x.shape) * (x < (31 if D is dreadnought else 99)); o = np.ones((1024, 1024, 4), np.float32); o[..., :3] = v[..., None]
    im = bpy.data.images.new("mask", 1024, 1024, float_buffer=True); im.colorspace_settings.name = "Non-Color"; im.pixels.foreach_set(o.ravel()); im.pack(); return im

def material(team, where=None):
    m = bpy.data.materials.new("shop"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N, L = nt.nodes.new, nt.links.new
    def at(name):
        a = N("ShaderNodeAttribute"); a.attribute_name = name; s = N("ShaderNodeSeparateColor"); L(a.outputs["Color"], s.inputs[0]); return s.outputs
    def val(op, a, b, c=None, clamp=False):
        n = N("ShaderNodeMath"); n.operation = op; n.use_clamp = clamp
        for i, v in enumerate((a, b) if c is None else (a, b, c)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L(v, n.inputs[i])
        return n.outputs[0]
    def mix(f, a, b):
        n = N("ShaderNodeMix"); n.data_type = "RGBA"; ins = [i for i in n.inputs if i.type == "RGBA"]
        for i, v in zip((n.inputs[0], ins[0], ins[1]), (f, a, b)):
            if isinstance(v, (int, float)): i.default_value = v
            elif isinstance(v, tuple): i.default_value = (*v, 1)
            else: L(v, i)
        return [o for o in n.outputs if o.type == "RGBA"][0]
    lin = lambda h: tuple(float(c) ** 2.2 for c in rgb(h))
    w1, w2, w3 = at("w1"), at("w2"), at("w3"); geo = N("ShaderNodeNewGeometry"); bv = N("ShaderNodeBevel"); bv.samples = 8; bv.inputs["Radius"].default_value = 0.16
    dot = N("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"; L(geo.outputs["Normal"], dot.inputs[0]); L(bv.outputs[0], dot.inputs[1])
    def noise_(scale, detail=5): n = N("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = detail; c = N("ShaderNodeTexCoord"); L(c.outputs["Object"], n.inputs["Vector"]); return n.outputs["Fac"] if "Fac" in n.outputs else n.outputs[0]
    big, fine = noise_(0.35), noise_(3.2)
    ao = N("ShaderNodeAmbientOcclusion"); ao.inputs["Distance"].default_value = 1.4; ao.samples = 8
    dirt = val("MULTIPLY_ADD", ao.outputs["AO"], 0.75, 0.25)
    wear = val("MULTIPLY", val("SUBTRACT", 0.985, dot.outputs["Value"], clamp=True), val("MULTIPLY", fine, 16.0), clamp=True)
    chip = val("MULTIPLY", val("SUBTRACT", val("MULTIPLY_ADD", fine, 0.35, val("MULTIPLY", big, 0.75)), 0.655, clamp=True), 30.0, clamp=True)
    paint = val("MULTIPLY", w1[1], val("SUBTRACT", 1.0, val("MAXIMUM", wear, chip)), clamp=True)
    if where:
        co, mp, tx = N("ShaderNodeTexCoord"), N("ShaderNodeMapping"), N("ShaderNodeTexImage"); mp.inputs["Scale"].default_value = (0.01, 0.01, 0); mp.inputs["Location"].default_value = (0.5, 0.5, 0); tx.image = where
        L(co.outputs["Object"], mp.inputs[0]); L(mp.outputs[0], tx.inputs[0]); paint = val("MULTIPLY", paint, tx.outputs[0])
    shade = val("MULTIPLY", dirt, val("MULTIPLY", val("MULTIPLY_ADD", big, 0.7, 0.62), val("MULTIPLY", w3[2], 2.0)))
    c = mix(w1[2], lin("#858c96" if where else "#aeb5be"), lin("#3a3f48" if where else "#4a505a")); c = mix(w2[0], c, lin("#27506e")); c = mix(w3[0], c, lin("#08090b")); c = mix(paint, c, lin(TEAMS[team])); c = mix(w2[2], c, lin("#0d4f9e"))
    sh = N("ShaderNodeCombineColor"); [L(shade, i) for i in sh.inputs]
    mu = N("ShaderNodeMix"); mu.data_type = "RGBA"; mu.blend_type = "MULTIPLY"; mu.inputs[0].default_value = 1; ins = [i for i in mu.inputs if i.type == "RGBA"]; L(c, ins[0]); L(sh.outputs[0], ins[1])
    b = N("ShaderNodeBsdfPrincipled"); L([o for o in mu.outputs if o.type == "RGBA"][0], b.inputs["Base Color"])
    L(val("MULTIPLY", val("SUBTRACT", val("ADD", w1[0], val("ADD", w1[1], val("MULTIPLY", w1[2], 0.75))), paint, clamp=True), 0.85), b.inputs["Metallic"])
    L(val("SUBTRACT", val("MULTIPLY_ADD", fine, 0.22, val("MULTIPLY_ADD", paint, 0.10, 0.34)), val("MULTIPLY", w2[0], 0.32), clamp=True), b.inputs["Roughness"]); L(bv.outputs[0], b.inputs["Normal"])
    b.inputs["Emission Color"].default_value = (0.10, 0.50, 1, 1); fw = N("ShaderNodeLayerWeight"); fw.inputs[0].default_value = 0.5; L(val("MULTIPLY", w2[2], val("ADD", 0.15, val("MULTIPLY", 5.0, val("POWER", val("SUBTRACT", 1.0, fw.outputs["Facing"]), 5.0)))), b.inputs["Emission Strength"])
    o = N("ShaderNodeOutputMaterial"); L(b.outputs[0], o.inputs[0]); return m

def carriage(p, sh, big):
    """A lens alone is a small thing: its picture shows it on the block it is bolted to, with its fins drawn in beside it."""
    k = 1.35 if big else 1.0
    for o in list(sh.hi.objects):
        y = float(np.mean([v.co.y for v in o.data.vertices])) + o.location.y
        if abs(y) > 8: s = math.copysign(1, y); o.location.x -= 11.4; o.location.y -= 6.9 * s; o.location.z += 4.2
    sq = lambda x0, x1, h, c: [(x1, -h + c), (x1, h - c), (x1 - c, h), (x0 + c, h), (x0, h - c), (x0, -h + c), (x0 + c, -h), (x1 - c, -h)]
    p.add(prism(sq(-10.6 * k, 1.2 * k, 3.4 * k, 1.1 * k), 5.4, 7.6, 0.3), DARK, 0.2)
    p.add(prism(sq(-10.0 * k, -4.0 * k, 2.9 * k, 0.9 * k), 7.4, 10.2 + 0.6 * k, 0.5), PAINT, 0.25)
    p.add(box(-7.0 * k, 0, 10.4 + 0.6 * k, 2.6 * k, 2.4 * k, 0.5, inset=0.15), DARK, 0.1)
    for s in (1, -1):
        p.add(rod((-4.6 * k, 1.7 * k * s, 9.4), (-2.6 * k, 2.2 * k * s, 9.2), 0.42 * k, 16), DARK, 0)
        for i in range(3): p.add(box((-9.2 + 1.5 * i) * k, 3.1 * k * s, 8.0, 0.7 * k, 0.9 * k, 1.7, inset=0.1), STEEL, 0.1)

def racks(p, sh, rows, big):
    """The frigate's tubes with their missiles, set down where the game sets them; each knows by whose places it is painted."""
    for y in rows:
        k = len(sh.hi.objects); frigate.bed(p, big)
        for o in list(sh.hi.objects)[k:]: o.location.y += y; o["mask"] = "missile_bed"
        for i in (-1, 0, 1):
            k = len(sh.hi.objects); frigate.missile(p, big)
            for o in list(sh.hi.objects)[k:]: o.location.x += 0.5 + (0.2 if len(rows) > 1 or not big else 4.6); o.location.y += y + i * frigate.PITCH[big]; o["mask"] = "remote" if big else "missile"

def piece(key):
    """The high model of one picture, as objects in a collection of its own."""
    if key in HULLS or key in GUNS:  # the hull with its first gun, or a gun with its bed, painted where the game paints it
        D = (HULLS.get(key) or GUNS[key])[0]; sh = Sheet("shop_" + key, 100, 64); p = sh.part(key, (0, 0), (50, 50)); p.only = "hi"
        if D is scout: scout.hull(p, False); scout.guns(p)
        elif D is frigate:
            if key in HULLS: D.hull(p); racks(p, sh, (frigate.ROW[False], -frigate.ROW[False]), False)
            else: racks(p, sh, (0,), GUNS[key][1])
        else:
            if key in HULLS: D.hull(p)
            big = key in GUNS and GUNS[key][1]; D.bed(p, big); D.barrel(p, big)
            if D is interceptor and key in GUNS: carriage(p, sh, big)
        return sh.hi
    sh = Sheet("shop_" + key, 60, 64); p = sh.part(key, (0, 0), (30, 30)); p.only = "hi"; kind, n = key.rstrip("123"), int(key[-1]) if key[-1].isdigit() else 0
    if kind.startswith("cover"):  # a hatch: a frame, a sunk door on two hinges, a latch, four bolts
        F = 10.0; sq = lambda h, c: [(h, -h + c), (h, h - c), (h - c, h), (-h + c, h), (-h, h - c), (-h, -h + c), (-h + c, -h), (h - c, -h)]
        p.add(prism(sq(F, 0.5), 0, 0.6), DARK, 0.05)
        for q in ([(F, -F), (F, F), (7.4, 7.4), (7.4, -7.4)], [(-7.4, -7.4), (-7.4, 7.4), (-F, F), (-F, -F)], [(F, F), (-F, F), (-7.4, 7.4), (7.4, 7.4)], [(7.4, -7.4), (-7.4, -7.4), (-F, -F), (F, -F)]): p.add(prism(q, 0.4, 2.2, 0.12), DARK, 0.3)
        p.add(prism(sq(7.0, 1.0), 0.5, 1.3, 0.25), DARK, 0.2)
        for x in (1, -1):
            for y in (1, -1): p.add(disc(8.6 * x, 8.6 * y, 2.1, 0.78, 0.5, 6, 0.66), STEEL, 0.1)
            p.add(rod((-7.6, 4.0 * x - 1.3, 2.0), (-7.6, 4.0 * x + 1.3, 2.0), 0.62, 12), STEEL, 0)
        p.add(box(7.5, 0, 1.9, 1.5, 3.0, 0.8, inset=0.2), STEEL, 0.15)
    elif kind == "shield": emitters(p, n)
    elif kind == "engine": engine(p, n)
    elif kind == "needle": needles(p)
    else:
        bot(p, n)
        if n == 3:
            k = len(sh.hi.objects); cradle(p)
            for o in list(sh.hi.objects)[k:]: o.location.x += 10.0; o.location.z -= 6.2
    return sh.hi

def burst():
    """The warhead's blast as the game draws it (nebulaart.html?view=burst, kept beside this file), cut out by its own light."""
    im = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "burst.webp")); im.colorspace_settings.name = "Non-Color"; n = im.size[0]; p = np.empty(n * n * 4, np.float32); im.pixels.foreach_get(p)
    c = p.reshape(n, n, 4)[::-1, :, :3]; s = n // CELL; c = c.reshape(CELL, s, CELL, s, 3).mean((1, 3)); y, x = np.mgrid[0:CELL, 0:CELL] - CELL / 2 + 0.5; d = np.hypot(x, y) / (CELL / 2)
    a = np.clip((c.max(-1) - 0.10) * 2.2, 0, 1) * np.clip((0.985 - d) * 60, 0, 1); return np.concatenate([np.clip(c / np.maximum(a, 0.05)[..., None], 0, 1), a[..., None]], -1)

def rig():
    sc = bpy.context.scene; w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.45, 0.52, 0.72, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); cam.data.type = "ORTHO"; cam.data.clip_end = 500; sc.collection.objects.link(cam); sc.camera = cam
    lamps = []
    for name, way, size, power, col in (("key", (-0.75, 0.95, 0.75), 26, 62000, (1, 0.95, 0.87)), ("fill", (1.0, 0.1, 0.7), 40, 9000, (0.65, 0.78, 1)), ("rim", (0.75, 0.75, -0.9), 14, 34000, (0.75, 0.87, 1))):
        d = bpy.data.lights.new(name, "AREA"); d.size = size; d.energy = power; d.color = col; o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); lamps.append((o, Vector(way).normalized()))
    return cam, lamps  # `way` in the camera's own axes: right, up, towards the viewer

def build(out_models, out_tex):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)  # what an earlier build left behind
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 96; sc.cycles.use_denoising = True; sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = CELL * SS; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = 0.35
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.color_depth = "16"
    cam, lamps = rig(); cols = {k: piece(k) for k in KEYS if k != "burst"}; W, H = COLS * CELL, -(-len(KEYS) // COLS) * CELL
    frames = {k: {"x": i % COLS * CELL, "y": i // COLS * CELL, "w": CELL, "h": CELL} for i, k in enumerate(KEYS)}
    for team in range(4) if not os.environ.get("ONE") else [int(os.environ["ONE"])]:
        mat = material(team); own = {k: material(team, mask(team, (HULLS.get(k) or GUNS[k])[0], "hull" if k in HULLS else k)) for k in KEYS if (k in HULLS or k in GUNS) and k not in ("laser", "focus", "missile", "remote")}; own.update({m: material(team, mask(team, frigate, m)) for m in ("missile", "remote", "missile_bed")} if {"frigate", "missile", "remote"} & set(KEYS) else {}); alone = {}; out = np.zeros((H, W, 4), np.float32)
        for k in KEYS:
            if k == "burst": x, y = frames[k]["x"], frames[k]["y"]; out[y:y + CELL, x:x + CELL] = burst(); continue
            for q, c in cols.items():
                c.hide_render = q != k
                for o in c.objects: o.data.materials.clear(); o.data.materials.append(own.get(o.get("mask"), own.get(q, mat)))
            turn, up = VIEW["cover" if k in STAMP else "hull" if k in HULLS else "gun" if k in GUNS else k.rstrip("123")]; a, e = math.radians(turn - 90), math.radians(up)
            back = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))); cam.rotation_euler = back.to_track_quat("Z", "Y").to_euler(); R = cam.rotation_euler.to_matrix()
            seen = np.concatenate([np.array([v.co for v in o.data.vertices]) + np.array(o.location) for o in cols[k].objects]) @ np.array(R); lo, hi = seen.min(0), seen.max(0)  # right, up, towards the viewer
            M = R @ Vector((lo + hi) / 2); cam.location = M + back * 100; cam.data.ortho_scale = LONGEST if k in HULLS else float((hi - lo)[:2].max()) / FILL[k]
            for o, way in lamps: d = R @ way; o.location = M + d * 60; o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
            f = os.path.join(bpy.app.tempdir, f"{k}.png"); sc.render.filepath = f; bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(f); im.colorspace_settings.name = "Non-Color"; n = CELL * SS; p = np.empty(n * n * 4, np.float32); im.pixels.foreach_get(p); bpy.data.images.remove(im)
            p = p.reshape(n, n, 4)[::-1].copy(); p[..., :3] = p[..., :3] ** 2.2 * p[..., 3:]; p = p.reshape(CELL, SS, CELL, SS, 4).mean((1, 3)); c = np.where(p[..., 3:] > 1e-3, p[..., :3] / np.maximum(p[..., 3:], 1e-3), 0) ** (1 / 2.2)
            c = np.clip(c + 0.35 * (c - np.stack([blur(c[..., i], 0.7) for i in range(3)], -1)) * (p[..., 3:] > 0.98), 0, 1); x, y = frames[k]["x"], frames[k]["y"]; out[y:y + CELL, x:x + CELL] = np.concatenate([c, p[..., 3:]], -1)
            alone[k] = p[..., 3], c @ np.array([0.21, 0.72, 0.07])
            if k in STAMP:  # its part's outline and main edges, pressed into the door
                al, lum = alone[STAMP[k]]; yy, xx = (np.mgrid[0:CELL, 0:CELL] - CELL / 2 + 0.5) / 0.62 + CELL / 2; get = lambda im: blur(im, 1.0)[np.clip(yy, 0, CELL - 1).astype(int), np.clip(xx, 0, CELL - 1).astype(int)]
                m = get(al); rim = np.clip(1.6 - np.abs(m - 0.5) * 4, 0, 1); inner = np.clip((np.abs(blur(get(lum), 1.4) - blur(get(lum), 3.5))) * 9 - 0.25, 0, 0.45) * (m > 0.9)
                line = np.clip(blur(np.maximum(rim, inner), 0.9) * 1.5, 0, 1); lit = np.roll(line, (1, 1), (0, 1)); c = np.clip(c * (1 - 0.62 * line[..., None]) + 0.13 * np.clip(lit - line, 0, 1)[..., None] * 2, 0, 1); out[y:y + CELL, x:x + CELL, :3] = c
            edge = 0 if k in STAMP else max(p[0, :, 3].max(), p[-1, :, 3].max(), p[:, 0, 3].max(), p[:, -1, 3].max())
            if edge > 0.02: print(f"  WARNING {k} touches its cell's edge")
        d = os.path.join(out_tex, f"../../sprites/nexin-nebula-{team}"); os.makedirs(d, exist_ok=True); f = d + "/shop.webp"; save(f, out[::-1, :, :3], 90, alpha=out[::-1, :, 3]); name = f"shop-{hashlib.sha1(open(f, 'rb').read()).hexdigest()[:8]}.webp"
        for old in glob.glob(d + "/shop-*.webp"): os.remove(old)
        os.rename(f, f"{d}/{name}"); json.dump({"image": name, "width": W, "height": H, "frames": frames}, open(d + "/shop.json", "w"), indent=1); print(f"  shop {team}: {W} x {H}, {os.path.getsize(f"{d}/{name}")} bytes")
