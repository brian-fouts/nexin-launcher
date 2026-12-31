"""Nexin Tanks terrain bake: ground, dressing, rocks and lava (docs/art/nexin-tanks.md). No browser.

  PY=art-work/motion-venv/bin/python            (Pillow + numpy; needs no scipy)
  $PY terrain.py prep                            rock scans' photos regraded to the rock greys  -> WORK/scan
  scripts/harness.sh --max 60m -- blender -b --factory-startup --disable-autoexec -t 4 --python-exit-code 1 -P terrain.py -- rocks
                                                 renders every rock at 2x                       -> WORK/rock
  $PY terrain.py ground dressing rock lava shore writes the .webp files and terrain.json        -> public/art-textures/tanks

TANKS_ART = the art folder (default <repo>/art-work/tanks): src/ holds the downloads (CREDITS-terrain.txt), work/ our raw renders.
How the pieces are put together in the game: terrain_preview.py.
Master scale 64 px per tile. Sun from the upper left, 55 degrees high; a point h tiles high throws its shadow h/2 right and h/2 down.
"""
import json, math, os, random, sys
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
ART = Path(os.environ.get("TANKS_ART") or next(p / "art-work/tanks" for p in HERE.parents if (p / "art-work").exists()))
SRC, WORK = ART / "src", ART / "work"
OUT = HERE.parents[1] / "public/art-textures/tanks"
T = 64

# ------------------------------------------------------------------------------------------------ rocks: the list
# name: (width, height in tiles, [(x, y in tiles, radius, height) of each boulder]). One or two big ones and small ones in the corners.
ROCKS = {
    "2x2a": (2, 2, [(.92, .92, 1.0, 1.4), (1.78, 1.72, .42, .8), (.22, 1.80, .32, .6), (1.84, .22, .3, .6)]),
    "2x2b": (2, 2, [(.72, 1.12, .85, 1.35), (1.62, .50, .55, 1.0), (1.70, 1.58, .62, .85), (.35, .18, .5, .7)]),
    "2x2c": (2, 2, [(1.22, .78, .85, 1.45), (.45, 1.52, .55, .95), (1.55, 1.78, .4, .7), (.22, .35, .36, .65)]),
    "2x2d": (2, 2, [(1.05, 1.05, 1.0, 1.25), (.24, .24, .4, .75), (1.80, .28, .34, .6), (.25, 1.80, .3, .55)]),
    "4x2a": (4, 2, [(1.0, .95, 1.0, 1.5), (2.55, 1.12, .85, 1.2), (3.55, .58, .6, .95), (3.62, 1.65, .42, .7), (1.95, .22, .4, .7), (.25, 1.8, .3, .55), (1.8, 1.82, .3, .55)]),
    "4x2b": (4, 2, [(.62, 1.25, .7, 1.1), (2.1, .88, 1.0, 1.55), (3.42, 1.15, .75, 1.15), (.6, .32, .45, .75), (1.3, 1.82, .3, .55), (3.2, .22, .38, .65), (2.75, 1.8, .33, .6)]),
    "4x2c": (4, 2, [(.75, .75, .8, 1.25), (1.75, 1.45, .6, .95), (3.0, .95, 1.0, 1.45), (1.85, .38, .45, .75), (.5, 1.75, .42, .7), (3.82, 1.78, .3, .55), (3.85, .2, .28, .5)]),
    "2x4a": (2, 4, [(.95, .95, .95, 1.35), (1.1, 2.55, .9, 1.55), (.45, 3.55, .55, .9), (1.6, 3.65, .45, .75), (1.8, 1.72, .36, .65), (.24, 1.85, .4, .7), (1.8, .2, .3, .55)]),
    "2x4b": (2, 4, [(.6, .6, .65, 1.05), (1.15, 1.75, .95, 1.55), (.9, 3.2, .9, 1.25), (1.6, .45, .48, .8), (.2, 1.5, .32, .6), (1.8, 2.75, .36, .65), (1.78, 3.8, .32, .6)]),
    "2x4c": (2, 4, [(1.2, .72, .8, 1.2), (.75, 1.98, .85, 1.45), (1.15, 3.3, .85, 1.3), (.3, .35, .4, .7), (1.72, 1.8, .42, .75), (.3, 3.0, .38, .65), (.25, 3.8, .32, .55)]),
    "3x3a": (3, 3, [(1.05, 1.05, 1.1, 1.6), (2.4, .6, .65, 1.05), (2.2, 2.05, .9, 1.3), (.6, 2.45, .65, 1.0), (1.45, 2.75, .35, .6), (.2, .2, .3, .55), (2.82, 1.3, .36, .65), (2.82, 2.82, .3, .55)]),
    "3x3b": (3, 3, [(1.85, 1.7, 1.15, 1.6), (.65, .72, .75, 1.2), (.5, 2.0, .6, .95), (1.75, .32, .45, .75), (2.65, .4, .5, .8), (.85, 2.75, .42, .65), (2.8, 2.78, .33, .6)]),
    "4x4a": (4, 4, [(1.2, 1.2, 1.2, 1.6), (3.0, .85, .85, 1.25), (2.85, 2.6, 1.1, 1.5), (.75, 3.0, .85, 1.2), (1.9, 3.6, .5, .85), (2.15, 1.85, .42, .9), (3.75, 1.75, .4, .7), (.25, 2.1, .36, .65), (.2, .2, .32, .55), (3.75, 3.75, .36, .6), (2.1, .25, .35, .6)]),
    "4x4b": (4, 4, [(2.45, 1.45, 1.2, 1.6), (.75, .85, .85, 1.25), (.9, 2.55, 1.0, 1.45), (2.5, 3.2, .85, 1.25), (3.6, 2.7, .55, .95), (3.65, .5, .5, .8), (1.55, .3, .4, .7), (1.7, 2.45, .35, .8), (.4, 3.7, .45, .7), (1.5, 3.7, .4, .65), (3.65, 3.65, .45, .75), (.2, 1.65, .3, .55)]),
}
SLAB = 6  # the slab repeats every 6 tiles
SLAB_SEEDS = [(.9, .8, 1.0, 1.5), (2.7, .6, .9, 1.2), (4.6, 1.0, 1.1, 1.55), (1.9, 2.3, 1.05, 1.5), (3.7, 2.7, 1.0, 1.3), (5.5, 2.8, .85, 1.4),
              (.5, 3.4, .8, 1.15), (2.2, 4.2, 1.0, 1.5), (4.5, 4.4, 1.1, 1.5), (1.0, 5.1, .75, 1.3), (3.2, 5.4, .75, 1.2), (5.7, 5.5, .8, 1.15),
              (3.7, 1.6, .45, .9), (.6, 2.1, .5, .9), (3.3, 3.8, .4, .8), (5.7, 4.1, .45, .9), (1.8, 1.4, .4, .8), (2.3, 5.4, .4, .8), (4.7, 3.3, .4, .85), (5.7, .4, .45, .8)]
PAD_L, PAD_R = 0.25, 1.05  # tiles of room round a rock's footprint: upper left, and lower right for its shadow
SS = 2
SCANS = ["namaqualand_boulder_02", "namaqualand_boulder_03", "namaqualand_boulder_04", "namaqualand_boulder_05", "namaqualand_boulder_06",
         "rock_07", "boulder_01"]


def cell(i, seeds, w, h, wrap):
    """The boulder's piece of the footprint: the rectangle cut between it and each other boulder, in the ratio of their sizes (convex)."""
    x, y, r = seeds[i][:3]
    if wrap:
        poly = [(x - w, y - h), (x + w, y - h), (x + w, y + h), (x - w, y + h)]
        others = [(p[0] + a * w, p[1] + b * h, p[2]) for j, p in enumerate(seeds) for a in (-1, 0, 1) for b in (-1, 0, 1) if j != i or a or b]
    else:
        poly = [(0, 0), (w, 0), (w, h), (0, h)]
        others = [p[:3] for j, p in enumerate(seeds) if j != i]
    for q in others:
        n = (q[0] - x, q[1] - y); d = (q[0] ** 2 + q[1] ** 2 - x * x - y * y + r * r - q[2] ** 2) / 2
        out = []
        for a, b in zip(poly, poly[1:] + poly[:1]):
            fa, fb = n[0] * a[0] + n[1] * a[1] - d, n[0] * b[0] + n[1] * b[1] - d
            if fa <= 0: out.append(a)
            if (fa < 0) != (fb < 0) and fa != fb: t = fa / (fa - fb); out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        poly = out
    return np.array(poly)


def rocks_blender():
    """Every rock: scanned boulders bent to fill their piece of the footprint, chipped to flat faces, on a bed of dark rubble."""
    import bpy
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    only = sys.argv[sys.argv.index("rocks") + 1:]
    out = WORK / "rock"; out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.samples = 48; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 3
    sc.render.film_transparent = True; sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.color_depth = "16"
    sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
    lin = lambda h: tuple(((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (0, 2, 4))
    bg = sc.world.node_tree.nodes["Background"]; bg.inputs[0].default_value = (*lin("aebccb"), 1); bg.inputs[1].default_value = .50
    sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 2.95; sun.angle = math.radians(1.5); sun.color = lin("fff1de")
    so = bpy.data.objects.new("sun", sun); sc.collection.objects.link(so)
    so.rotation_euler = Vector((.5, -.5, -1)).to_track_quat("-Z", "Y").to_euler()  # y is up on screen: light runs right and down
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"; cam.location = (0, 0, 10)

    def material(name, photo, normal, tint):
        m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(str(photo))
        mul = nt.nodes.new("ShaderNodeMixRGB"); mul.blend_type = "MULTIPLY"; mul.inputs[0].default_value = 1; mul.inputs[2].default_value = (*tint, 1)
        nt.links.new(t.outputs[0], mul.inputs[1]); nt.links.new(mul.outputs[0], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = .92; b.inputs["Specular IOR Level"].default_value = .15
        n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(str(normal)); n.image.colorspace_settings.name = "Non-Color"
        nm = nt.nodes.new("ShaderNodeNormalMap"); nm.inputs[0].default_value = 1.2
        nt.links.new(n.outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], b.inputs["Normal"])
        return m

    scans = []
    for s in SCANS:
        bpy.ops.import_scene.gltf(filepath=str(SRC / s / f"{s}.gltf"))
        o = [x for x in bpy.context.selected_objects if x.type == "MESH"][0]
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        me = o.data; v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", v); v = v.reshape(-1, 3)
        v[:, :2] -= (v[:, :2].max(0) + v[:, :2].min(0)) / 2; v[:, 2] -= v[:, 2].min(); v /= max(np.ptp(v[:, 0]), np.ptp(v[:, 1])) / 2
        nor = SRC / s / "textures" / f"{s}_nor_gl_2k.jpg"
        me.materials.clear(); me.materials.append(material(s, WORK / "scan" / f"{s}.png", nor, (1, 1, 1)))
        for c in list(o.users_collection): c.objects.unlink(o)
        me.use_fake_user = True
        scans.append((me, v)); print("SCAN", s, len(v), v.max(0).round(2).tolist())
    rubble = material("rubble", WORK / "scan/bed.png", SRC / "Rock035/Rock035_2K-JPG_NormalGL.jpg", (.55, .53, .50))

    N = 180; tt = (np.arange(N) + .5) / N * 2 * math.pi; soft = lambda A, k: sum(np.roll(A, d) for d in range(-k, k + 1)) / (2 * k + 1)

    def outline(v):
        """How far the scan reaches in each direction."""
        k = ((np.arctan2(v[:, 1], v[:, 0]) / (2 * math.pi)) % 1 * N).astype(int) % N
        R = np.zeros(N); np.maximum.at(R, k, np.hypot(v[:, 0], v[:, 1])); return soft(np.maximum.reduce([np.roll(R, d) for d in (-1, 0, 1)]), 2)
    lines = [outline(v) for _, v in scans]

    def boulder(used, poly, radius, top, rng, grow, w, h, wrap):
        """The scan and the turn that fit the piece best, then bent the rest of the way: little bending, so the stone stays stone."""
        a, b = poly, np.roll(poly, -1, 0); cr = a[:, 0] * b[:, 1] - b[:, 0] * a[:, 1]
        cen = ((a + b) * cr[:, None]).sum(0) / (3 * cr.sum())
        dx, dy = np.cos(tt), np.sin(tt); D = np.full(N, 9e9)
        out = rng.uniform(.02, .14) if radius >= .6 else rng.uniform(-.17, .0)  # past the footprint's edge: a ragged outline
        for p, q in zip(a, b):
            n = np.array([q[1] - p[1], p[0] - q[0]]); L = np.hypot(*n); n = n / L; d = n @ (p - cen)
            if d < 0: n, d = -n, -d
            den = n[0] * dx + n[1] * dy; g = grow
            if not wrap and min(abs(p[0]) + abs(q[0]), abs(p[1]) + abs(q[1]), abs(p[0] - w) + abs(q[0] - w), abs(p[1] - h) + abs(q[1] - h)) < 1e-6: g = out
            D = np.minimum(D, np.where(den > 1e-6, (d + g) / np.maximum(den, 1e-6), 9e9))
        D = soft(D, 7); best = None
        for s, R in enumerate(lines):
            for k in range(0, N, 5):
                f = D / np.roll(R, k); e = np.std(np.log(f)) + used.count(s) * .035 + rng.random() * .02
                if best is None or e < best[0]: best = (e, s, k)
        _, s, k = best; used.append(s); me, v = scans[s]; an = 2 * math.pi * k / N; c, sn = math.cos(an), math.sin(an)
        x, y = v[:, 0] * c - v[:, 1] * sn, v[:, 0] * sn + v[:, 1] * c
        ph = [rng.uniform(0, 6.28) for _ in range(3)]; size = D.mean()
        D = D + size * (1 if radius >= .6 else 2.6) * (.03 * np.sin(5 * tt + ph[0]) + .025 * np.sin(8 * tt + ph[1]) + .015 * np.sin(15 * tt + ph[2]))
        F = D / np.roll(lines[s], k)
        th, r = np.arctan2(y, x), np.hypot(x, y); f = (th / (2 * math.pi)) % 1 * N - .5; i0 = np.floor(f).astype(int); u = f - i0
        per = lambda A: A[i0 % N] * (1 - u) + A[(i0 + 1) % N] * u
        q = np.clip(r / per(np.roll(lines[s], k)), 0, 1.03); near = np.clip(q * 1.6, 0, 1)
        X, Y = x * (per(F) * near + F.mean() * (1 - near)), y * (per(F) * near + F.mean() * (1 - near))
        z = v[:, 2] / v[:, 2].max(); z = np.sign(z) * np.abs(z) ** .9 * top * 1.12
        # broken faces: planes cut the boulder; a little of its own relief stays on them
        for _ in range(rng.randint(5, 8)):
            an = rng.uniform(0, 2 * math.pi); tilt = rng.uniform(.35, 1.5)
            pl = top * rng.uniform(.9, 1.05) - tilt * (X * math.cos(an) + Y * math.sin(an) - size * rng.uniform(.0, .45))
            z = np.where(z > pl, pl + (z - pl) * .12, z)
        z = np.where(z > top, top + (z - top) * .15, z)
        m2 = me.copy(); m2.vertices.foreach_set("co", np.stack([X + cen[0], -(Y + cen[1]), z], 1).ravel()); m2.update()
        m2.flip_normals()  # screen down is -y: the scan is mirrored, so its faces are turned back
        o = bpy.data.objects.new("b", m2); sc.collection.objects.link(o); return o

    def bed(w, h, wrap, rng):
        """Broken dark rubble under the boulders, so no ground shows between them."""
        n = 24; e = .20 if not wrap else -1.5
        nx, ny = int((w - 2 * e) * n), int((h - 2 * e) * n)
        xs, ys = np.linspace(e, w - e, nx + 1), np.linspace(e, h - e, ny + 1); X, Y = np.meshgrid(xs, ys)
        pts = [(rng.uniform(e, w - e), rng.uniform(e, h - e), rng.uniform(.12, .5), rng.uniform(-.8, .8), rng.uniform(-.8, .8)) for _ in range(int((w - 2 * e) * (h - 2 * e) * 9))]
        if wrap: pts = [(p[0] % w + a * w, p[1] % h + b * h, *p[2:]) for p in pts[:int(w * h * 9)] for a in (-1, 0, 1) for b in (-1, 0, 1)]
        best = np.full(X.shape, 9e9); Z = np.zeros(X.shape)
        for px, py, pz, gx, gy in pts:
            d = np.hypot(X - px, Y - py); m = d < best; Z = np.where(m, pz + gx * (X - px) + gy * (Y - py) - .5 * d, Z); best = np.minimum(best, d)
        if not wrap:
            edge = np.minimum.reduce([X - e, w - e - X, Y - e, h - e - Y]); edge += .16 * np.sin(X * 7.3 + 5 * np.sin(Y * 3.1)) * np.sin(Y * 6.1 + 4 * np.sin(X * 2.7)) + .05 * np.sin(X * 23 + Y * 17); Z = np.minimum(Z, edge * 2.5)
        me = bpy.data.meshes.new("bed"); W = nx + 1
        me.from_pydata(np.stack([X, -Y, np.maximum(Z, 0)], -1).reshape(-1, 3).tolist(), [],
                       [(j * W + i, (j + 1) * W + i, (j + 1) * W + i + 1, j * W + i + 1) for j in range(ny) for i in range(nx)])
        uv = me.uv_layers.new(); co = np.stack([X, Y], -1).reshape(-1, 2) / 6; ix = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", ix)
        uv.data.foreach_set("uv", co[ix].ravel()); me.materials.append(rubble)
        o = bpy.data.objects.new("bed", me); sc.collection.objects.link(o); return o

    jobs = {**ROCKS, "slab": (SLAB, SLAB, SLAB_SEEDS)}
    for ji, (name, (w, h, seeds)) in enumerate(jobs.items()):
        if only and name not in only: continue
        rng = random.Random(1000 + ji); wrap = name == "slab"; made = [bed(w, h, wrap, rng)]
        used = []
        for i, s in enumerate(seeds):
            o = boulder(used, cell(i, seeds, w, h, wrap), s[2], s[3], rng, .10, w, h, wrap); made.append(o)
            if wrap:
                for a in (-1, 0, 1):
                    for b in (-1, 0, 1):
                        if a or b:
                            c = bpy.data.objects.new("c", o.data); c.location = (a * w, b * h, 0); sc.collection.objects.link(c); made.append(c)
        l, r = (0, 0) if wrap else (PAD_L, PAD_R); fw, fh = w + l + r, h + l + r
        px, py = round(fw * T), round(fh * T)
        sc.render.resolution_x, sc.render.resolution_y = px * SS, py * SS
        cam.data.ortho_scale = max(px, py) / T; cam.location = (-l + px / T / 2, l - py / T / 2, 10)
        sc.render.filepath = str(out / f"{name}.png"); bpy.ops.render.render(write_still=True)
        if not wrap:  # heights, for the shadow
            dg = bpy.context.evaluated_depsgraph_get(); H = np.zeros((py, px))
            for o in made:
                tree = BVHTree.FromObject(o, dg)
                for j in range(py):
                    for i in range(px):
                        hit = tree.ray_cast(Vector(((i + .5) / T - l, l - (j + .5) / T, 9)), Vector((0, 0, -1)))
                        if hit[0] and hit[0].z > H[j, i]: H[j, i] = hit[0].z
            np.save(out / f"{name}.npy", H)
        for o in made:
            d = o.data; bpy.data.objects.remove(o)
            if d.users == 0: bpy.data.meshes.remove(d)
        print("BAKED", name, flush=True)


# ------------------------------------------------------------------------------------------------ small picture helpers
def load(p, size=None, mode="RGB"):
    from PIL import Image
    im = Image.open(p).convert(mode)
    if size: im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255


def save_png(p, a):
    from PIL import Image
    p.parent.mkdir(parents=True, exist_ok=True); Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(p)


def hexc(h): return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


def blur(a, s):
    """Gaussian blur that wraps round the edges (so tiling pictures stay seamless)."""
    fy = np.fft.fftfreq(a.shape[0])[:, None]; fx = np.fft.rfftfreq(a.shape[1])[None]
    g = np.exp(-2 * (math.pi * s) ** 2 * (fx * fx + fy * fy))
    if a.ndim == 3: return np.stack([blur(a[..., i], s) for i in range(a.shape[2])], -1)
    return np.fft.irfft2(np.fft.rfft2(a) * g, a.shape).astype(np.float32)


def norm(a): return (a - a.mean()) / (a.std() + 1e-9)


def prep():
    """Rock photos: their own light flattened, the brown taken out, the mean brought to the rock grey (#8b887f lit from above)."""
    names = [(s, SRC / s / "textures" / f"{s}_diff_2k.jpg") for s in SCANS] + [("bed", SRC / "Rock035/Rock035_2K-JPG_Color.jpg")]
    for s, p in names:
        a = load(p, 1024); l = a.mean(-1); seen = l > .02
        d = np.log(np.maximum(l, .02)); d -= blur(d, 90); d = np.clip(d / d[seen].std(), -2.5, 2.5)
        hue = a / np.maximum(l[..., None], .02); hue = 1 + (np.clip(hue, .7, 1.4) - 1) * .05
        save_png(WORK / "scan" / f"{s}.png", hexc("878783") * hue * np.exp(d * .17)[..., None])


# ------------------------------------------------------------------------------------------------ files
def write(name, a, info):
    """a: float rgb or rgba, straight alpha."""
    from PIL import Image
    OUT.mkdir(parents=True, exist_ok=True)
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); p = OUT / f"{name}.webp"
    im.save(p, "WEBP", quality=88, method=6, alpha_quality=100, exact=False)
    j = OUT / "terrain.json"; d = json.loads(j.read_text()) if j.exists() else {}
    d[name] = {"file": p.name, "w": im.width, "h": im.height, "frames": 1, "cols": 1, "ax": 0, "ay": 0, **info}
    j.write_text("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(d[k])}" for k in sorted(d)) + "\n}\n")
    save_png(WORK / "out" / f"{name}.png", a); print(name, im.size, p.stat().st_size // 1024, "KB")


def half(a):
    """2x2 pixels into one, colour weighted by alpha."""
    pm = a.copy(); pm[..., :3] *= a[..., 3:]; f = lambda x: (x[::2, ::2] + x[1::2, ::2] + x[::2, 1::2] + x[1::2, 1::2]) / 4
    pm = f(pm); pm[..., :3] /= np.maximum(pm[..., 3:], 1e-4); return pm


# ------------------------------------------------------------------------------------------------ ground
def patches(src, n, size, count, rng, keep=1.0):
    """A seamless n x n picture made of many shifted, turned copies of a small photo, so no repeat of the photo shows."""
    acc = np.zeros((n, n), np.float32); w = np.zeros((n, n), np.float32); S = src.shape[0]
    g = np.linspace(-1, 1, size); m = np.clip(1.15 - np.hypot(*np.meshgrid(g, g)), 0, 1) ** 2
    m = m.astype(np.float32); src3 = np.tile(src, (2, 2))
    for i in range(count):
        a, b = rng.integers(0, S, 2); p = np.rot90(src3[a:a + size, b:b + size], rng.integers(4))
        k = m * (.25 + rng.random() ** 3 * 3)
        y, x = rng.integers(0, n, 2); iy = (np.arange(size) + y) % n; ix = (np.arange(size) + x) % n
        acc[np.ix_(iy, ix)] += p * k; w[np.ix_(iy, ix)] += k
    return norm(acc / np.maximum(w, 1e-4))


def fractal(n, rng, sizes):
    return norm(sum(norm(blur(rng.standard_normal((n, n)).astype(np.float32), s)) * k for s, k in sizes))


def lit(h):
    """Light on a relief of height h (in px): positive where it faces the sun in the upper left."""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    return (gx + gy) * .7 / np.sqrt(1 + gx * gx + gy * gy)


def stones(n, spots, rng, wrap=True, flat=.45):
    """Little broken stones: (x, y, radius px, height px). Gives height, and which stone covers a pixel (-1 none)."""
    H = np.zeros((n, n), np.float32); who = np.full((n, n), -1)
    for k, (x, y, r, h) in enumerate(spots):
        R = int(r * 1.6) + 2; g = np.arange(-R, R + 1); X, Y = np.meshgrid(g - (x % 1), g - (y % 1))
        a = rng.uniform(0, 6.28); e = rng.uniform(.62, 1); c, s = math.cos(a), math.sin(a); U, V = X * c + Y * s, (-X * s + Y * c) / e
        d = np.full(X.shape, -9e9); m = rng.integers(5, 8); t0 = rng.uniform(0, 6.28)
        for i in range(m):  # a rough polygon
            t = t0 + (i + rng.uniform(-.28, .28)) * 2 * math.pi / m; d = np.maximum(d, U * math.cos(t) + V * math.sin(t) - r * rng.uniform(.78, 1.0))
        z = np.clip(-d / (r * flat), 0, 1) ** .8 * h * (1 + (X * rng.uniform(-.2, .2) + Y * rng.uniform(-.2, .2)) / r)
        iy, ix = np.arange(-R, R + 1) + int(y), np.arange(-R, R + 1) + int(x)
        if wrap: iy, ix = iy % n, ix % n
        else:
            ky, kx = (iy >= 0) & (iy < n), (ix >= 0) & (ix < n); iy, ix, z, d = iy[ky], ix[kx], z[np.ix_(ky, kx)], d[np.ix_(ky, kx)]
        q = np.ix_(iy, ix); on = (d < 0) & (z > H[q]); H[q] = np.where(on, z, H[q]); who[q] = np.where(on, k, who[q])
    return H, who


def ground():
    """16 x 16 tiles. Mean #433f3a and no large light or dark places: those are laid over it by the world position."""
    rng = np.random.default_rng(5); n = 1024
    a = load(SRC / "burned_ground_01/Diffuse.jpg", 1024); l = a.mean(-1)
    straw = (l > blur(l, 12) + .10) | (a[..., 0] - a[..., 2] > .16); k = blur((~straw).astype(np.float32), 5); fill = blur(np.where(straw, 0, l), 5) / np.maximum(k, .03)
    l = np.where(straw, fill, l)
    from PIL import Image
    small = lambda x, s: np.asarray(Image.fromarray(x.astype(np.float32)).resize((s, s), Image.LANCZOS))
    burnt = small(l - blur(l, 60), 160); g = load(SRC / "Gravel022/Gravel022_2K-JPG_Color.jpg", 1024).mean(-1); gravel = small(g - blur(g, 60), 200)
    fine = patches(burnt, n, 56, 9000, rng); grit = patches(gravel, n, 56, 9000, rng)
    mix = 1 / (1 + np.exp(-fractal(n, rng, [(18, 1), (7, .6)]) * 2.2 + .7))
    h = fractal(n, rng, [(1.2, .35), (3, .5), (7, .8), (16, 1.2), (34, 1.6)]) * 2.4
    flat = 1 / (1 + np.exp(fractal(n, rng, [(30, 1), (12, .6), (4, .3)]) * 3))  # smooth dust here, rough dirt there
    place = fractal(n, rng, [(26, 1), (10, .8), (4, .5), (1.5, .3)])
    clump = fractal(n, rng, [(26, 1), (9, .8)])
    spots = []
    while len(spots) < 2600:
        x, y = rng.uniform(0, n, 2)
        if clump[int(y), int(x)] + rng.normal() * .8 > .3: r = 1.1 + rng.exponential(.75); spots.append((x, y, min(r, 4.2), min(r, 4.2) * .55))
    H, who = stones(n, spots, rng)
    tint = np.concatenate([rng.normal(.07, .07, len(spots)), [0]])[who].astype(np.float32)
    sh = np.zeros((n, n), np.float32)
    for t in (1, 2): sh = np.maximum(sh, np.roll(H, (t, t), (0, 1)) - H > t * .9)
    v = fine * .075 * (1 - mix) * (1 - .35 * flat) + grit * .11 * mix + lit(h) * .30 * (1 - .6 * flat) + place * .055 + lit(H) * .42 + tint - blur(sh.astype(np.float32), .7) * .25
    v = v - blur(v, 90); base = hexc("433f3a")
    warm = fractal(n, rng, [(10, 1), (3, .6)])[..., None] * np.array([.012, 0, -.014], np.float32)
    rgb = base * np.exp(v)[..., None] * (1 + warm); rgb *= base / rgb.mean((0, 1)); rgb = np.minimum(rgb, hexc("7b766c"))
    write("ground", rgb, {"tiles": 16})


def dressing():
    """12 pieces of 2 x 2 tiles (0-5 flat stones, 6-9 cracks, 10-11 grit), then 3 ash patches of 4 x 4 and one pair of old ruts."""
    rng = np.random.default_rng(11); W = np.zeros((512, 1024, 4), np.float32); n = 128; base = hexc("433f3a")
    from PIL import Image
    grain = load(SRC / "Rock035/Rock035_2K-JPG_Displacement.jpg", 512, "L"); grain = norm(grain - blur(grain, 8))
    c = np.arange(n) - 63.5; X, Y = np.meshgrid(c, c); rad = np.hypot(X, Y)
    for f in range(12):
        ox, oy = rng.integers(0, 380, 2); gr = grain[oy:oy + n, ox:ox + n]
        if f < 6 or f > 9:
            spots = []
            if f < 6:
                for i in range(rng.integers(2, 5)): r = rng.uniform(7, 17); t = rng.uniform(0, 6.28); d = rng.uniform(0, 30); spots.append((64 + d * math.cos(t), 64 + d * math.sin(t), r, rng.uniform(2.2, 4.2)))
            for i in range(26 if f < 6 else 90): r = min(1.3 + rng.exponential(1.3), 5.5); d = abs(rng.normal(0, 24)); t = rng.uniform(0, 6.28); spots.append((64 + d * math.cos(t), 64 + d * math.sin(t) * .8, r, r * .45))
            spots = [s for s in spots if 6 < s[0] < 122 and 6 < s[1] < 122]
            H, who = stones(n, spots, rng, wrap=False, flat=.22); on = blur((who >= 0).astype(np.float32), .55)
            tone = np.concatenate([rng.uniform(1.12, 1.45, len(spots)), [1]])[who]
            rgb = base * (tone * np.exp(lit(H + gr * .5) * .55 + gr * .06))[..., None]
            sh = np.zeros((n, n), np.float32)
            for t in (.5, 1, 1.5, 2): k = round(t); sh = np.maximum(sh, np.clip(np.roll(H, (k, k), (0, 1)) - 1.6 * t, 0, 1))
            sh = np.clip(blur(sh, .9), 0, 1) * .45; al = on + sh * (1 - on)
            rgb = (rgb * on[..., None] + hexc("14110f") * (sh * (1 - on))[..., None]) / np.maximum(al, 1e-3)[..., None]
        else:  # dry mud, split
            P = rng.uniform(-70, 70, (34, 2)); w1, w2 = fractal(n, rng, [(3, .5), (9, 1)]) * 3, fractal(n, rng, [(3, .5), (9, 1)]) * 3
            d = np.sort(np.hypot((X + w1)[..., None] - P[:, 0], (Y + w2)[..., None] - P[:, 1]), -1); e = d[..., 1] - d[..., 0]
            keep = np.clip(1.25 - rad / 46 + fractal(n, rng, [(12, 1)]) * .30, 0, 1) * np.clip((62 - rad) / 10, 0, 1)
            crack = np.clip(1 - e / (1.0 + 1.5 * np.minimum(keep, .8)), 0, 1) * np.minimum(keep, 1) * np.clip(d[..., 0] / 5, 0, 1); edge = np.clip(np.roll(crack, (1, 1), (0, 1)) - crack, 0, 1)
            al = np.clip(crack * 1.1, 0, .85) + edge * .28 * (1 - crack); rgb = np.where((crack > edge * .5)[..., None], hexc("211e1b"), hexc("6a645b"))
        y, x = f // 8 * n, f % 8 * n; W[y:y + n, x:x + n] = np.dstack([rgb, al])
    n = 256; c = (np.arange(n) - 127.5) / 128; X, Y = np.meshgrid(c, c); rad = np.hypot(X, Y)
    for f in range(4):
        if f < 3:
            no = fractal(n, rng, [(26, 1), (11, .6), (4, .4), (1.5, .3)]); al = np.clip((.62 - rad * 1.0 + no * .17) * 1.6, 0, 1) * np.clip((1 - rad) * 5, 0, 1)
            al = al * (.40 + .12 * fractal(n, rng, [(1.2, 1), (3, 1)])); col = [hexc("23211f"), hexc("5d5a55"), hexc("2a2623")][f]
        else:  # two worn wheel lines, 1.4 tiles apart, fading out at both ends
            no = fractal(n, rng, [(20, 1), (5, .6), (1.5, .5)]); wob = fractal(n, rng, [(40, 1)])[:1] * .012
            line = sum(np.exp(-((Y - s * .35 + wob) / .055) ** 2) for s in (-1, 1)); al = line * np.clip((1 - abs(X)) * 1.6, 0, 1) * np.clip(.23 + no * .10, 0, .4); col = hexc("2b2825")
        W[256:, f * n:f * n + n] = np.dstack([np.broadcast_to(col, (n, n, 3)), al])
    fr = [[i % 8 * 128, i // 8 * 128, 128] for i in range(12)] + [[i * 256, 256, 256] for i in range(4)]
    write("ground-dressing", W, {"frames": 16, "cols": 0, "rects": fr, "stones": [0, 6], "cracks": [6, 10], "grit": [10, 12], "ash": [12, 15], "rut": 15})


# ------------------------------------------------------------------------------------------------ rocks
def grade(a):
    """The render, a little brighter and with more between light and dark: tops #99958c, mean #7d7a73, shaded sides #4a4742."""
    l = a[..., :3].mean(-1); on = a[..., 3] > .5; m = l[on].mean(); v = np.clip((l / m), 0, 3) ** 1.2 * .452
    v = np.where(v > .60, .60 + (v - .60) * .45, v)
    v *= .478 / v[on].mean(); tint = 1 + (a[..., :3] / np.maximum(l, .02)[..., None] - 1) * .45; tint = tint / tint[on].mean(0) * hexc("7d7a73") / .478
    return np.dstack([v[..., None] * tint, a[..., 3]])


def rock():
    """Bodies at 64 px per tile and their shadows apart, at 32: drawn as one layer, so two shadows never add up."""
    items = []
    for name, (w, h, _) in ROCKS.items():
        a = grade(half(load(WORK / "rock" / f"{name}.png", mode="RGBA"))); H = np.load(WORK / "rock" / f"{name}.npy")
        pad = round(PAD_L * T); a = a[:h * T + 2 * pad, :w * T + 2 * pad]
        S = np.zeros(H.shape)
        for i in range(0, 56):  # the point i px to the upper left shades this one when it is higher than 2i
            s = np.zeros(H.shape); s[i:, i:] = H[:H.shape[0] - i, :H.shape[1] - i]; S = np.maximum(S, np.clip((s * T - 2 * i) / 4 + .5, 0, 1) * (s > .02))
        big = np.pad(S, 32); S = blur(big, 1.4)[32:-32, 32:-32]
        contact = blur(np.pad((H > .05).astype(np.float32), 32), 4)[32:-32, 32:-32] * .55; S = np.maximum(S, contact)
        S = S[:S.shape[0] // 2 * 2, :S.shape[1] // 2 * 2]; S = (S[::2, ::2] + S[1::2, ::2] + S[::2, 1::2] + S[1::2, 1::2]) / 4
        items.append((name, w, h, a, np.dstack([np.zeros((*S.shape, 3)), S])))
        foot = a[pad:pad + h * T, pad:pad + w * T, 3]; print(name, "fills", round(float((foot > .5).mean()), 3), "tallest", round(H.max(), 2))
    slab = grade(half(load(WORK / "rock/slab.png", mode="RGBA"))); print("slab holes", float((slab[..., 3] < .99).mean())); slab[..., 3] = 1
    W, Hh = 2048, 1024; atlas = np.zeros((Hh, W, 4)); x = y = row = 0; at = {}
    todo = [("slab", slab)] + [(i[0], i[3]) for i in items] + [(i[0] + "~", i[4]) for i in items]
    for name, a in sorted(todo, key=lambda t: -t[1].shape[0]):
        h, w = a.shape[:2]
        if x + w > W: x, y, row = 0, y + row + 2, 0
        assert y + h <= Hh, "atlas full"
        atlas[y:y + h, x:x + w] = a; at[name] = (x, y, w, h); x += w + 2; row = max(row, h)
    atlas = atlas[:-(-(y + row) // 32) * 32]
    kinds = [{"name": i[0], "tw": i[1], "th": i[2], "rect": at[i[0]], "shadow": at[i[0] + "~"]} for i in items]
    write("rock", atlas, {"frames": len(kinds), "cols": 0, "ax": round(PAD_L * T), "ay": round(PAD_L * T), "shadowScale": 2, "slab": at["slab"], "slabTiles": SLAB, "kinds": kinds})


# ------------------------------------------------------------------------------------------------ lava
def voronoi(n, pts, wx, wy):
    """For each pixel: the nearest point, and how far it is from the border with the next one. Wraps."""
    g = np.arange(n, dtype=np.float32); X, Y = np.meshgrid(g, g); X = X + wx; Y = Y + wy; d1 = np.full((n, n), 9e9); d2 = d1.copy(); who = np.zeros((n, n), int)
    for i, (px, py) in enumerate(pts):
        dx = (X - px + n / 2) % n - n / 2; dy = (Y - py + n / 2) % n - n / 2; d = np.hypot(dx, dy); near = d < d1
        d2 = np.where(near, d1, np.minimum(d2, d)); d1 = np.where(near, d, d1); who = np.where(near, i, who)
    return who, d2 - d1


def lava():
    """melt: Lava 004 over 8 x 8 tiles, regraded. crust: our own cracks through Rock 035, see-through where the melt shows."""
    n = 512; rng = np.random.default_rng(3)
    l = load(SRC / "Lava004/Lava004_2K-JPG_Color.jpg", n).mean(-1); l = l - blur(l, 26); l = norm(l / np.sqrt(blur(l * l, 30))); q = np.argsort(np.argsort(l.ravel())).reshape(n, n) / (n * n)
    stops = [(0, "9c2a0a"), (.3, "c8410f"), (.6, "e2571a"), (.9, "f27a22"), (1, "ffb03a")]
    write("lava-melt", np.stack([np.interp(q, [s[0] for s in stops], [hexc(s[1])[i] for s in stops]) for i in range(3)], -1), {"tiles": 8})
    pts = []
    while len(pts) < 56:  # plates of very different size
        p = rng.uniform(0, n, 2); r = 30 + 40 * rng.random() ** 1.3
        if all(np.hypot(*((p - q[:2] + n / 2) % n - n / 2)) > min(r, q[2]) for q in pts): pts.append((*p, r))
    pts = [p[:2] for p in pts]; w = lambda: fractal(n, rng, [(2.2, .35), (6, .7), (16, 1)]) * 8
    who, e = voronoi(n, pts, w(), w())
    who2, e2 = voronoi(n, rng.uniform(0, n, (300, 2)), w(), w())  # a finer net of thin cracks, broken off here and there
    open_ = fractal(n, rng, [(22, 1), (8, .5)]); fineon = fractal(n, rng, [(16, 1), (6, .5)])
    gap = np.clip(2.5 + 1.3 * open_, .7, 5.5); thin = np.clip(fineon - .5, 0, 1.3) * 1.2
    for _ in range(3):  # no place more open than another: a big pool would be seen again every 8 tiles
        o = blur(1 - np.clip(np.minimum(e - gap * 2, (e2 - thin * 2) + np.where(thin > .1, 0, 99)) / 2.2 + .5, 0, 1), 13); gap = np.clip(gap * np.clip(.34 / o, .45, 1.7), .7, 8)
    from_edge = np.minimum(e - gap * 2, (e2 - thin * 2) + np.where(thin > .1, 0, 99))
    alpha = np.clip(from_edge / 2.2 + .5, 0, 1)
    rock_ = load(SRC / "Rock035/Rock035_2K-JPG_Displacement.jpg", 512, "L"); rg = norm(rock_ - blur(rock_, 10)); rc = load(SRC / "Rock035/Rock035_2K-JPG_Color.jpg", 512).mean(-1); rc = norm(rc - blur(rc, 30))
    h = np.clip(from_edge / 9, 0, 1) ** .6 * 3.0 + rg * .9 + fractal(n, rng, [(2, .5), (5, 1)]) * .9
    per = rng.uniform(-.14, .16, len(pts))[who]
    tone = np.exp(lit(h) * .95 + rc * .10 + per)
    heat = np.exp(-np.clip(from_edge, 0, 99) / 3.2)
    rgb = hexc("1d1614") * 1.12 * tone[..., None] + heat[..., None] * np.array([.34, .062, .012]) * .8
    print("crust covers", round(float(alpha.mean()), 3))
    write("lava-crust", np.dstack([rgb, alpha]), {"tiles": 8})


def shore():
    """1 tile pieces, laid half a tile off the grid. Case = 1*TL + 2*TR + 4*BL + 8*BR (which of the 4 tiles round the corner are lava).
    Frame = layer*64 + variant*16 + case; layer 0 = the hole (its alpha cuts the ground away), layer 1 = the lip and glow over it."""
    n = T; rng = np.random.default_rng(21); u = (np.arange(n) + .5) / n; U, V = np.meshgrid(u, u)
    sheet = np.zeros((8 * n, 16 * n, 4), np.float32); win = (np.sin(math.pi * U) * np.sin(math.pi * V)) ** .8
    per = lambda sz: fractal(n, rng, sz)
    share, chunks = per([(1.6, .5), (4, 1)]), voronoi(n, rng.uniform(0, n, (17, 2)), per([(3, 1)]) * 1.5, per([(3, 1)]) * 1.5)
    for v in range(4):
        wander = per([(9, 1), (4, .35)]); own = per([(1.6, .5), (4, 1)]); ce = voronoi(n, rng.uniform(0, n, (17, 2)), per([(3, 1)]) * 1.5, per([(3, 1)]) * 1.5)[1]
        m = np.clip(win * 2.2 - .35, 0, 1); rough = share * (1 - m) + own * m; crack = chunks[1] * (1 - m) + ce * m; grain = per([(.7, 1)])
        for c in range(16):
            s = [1 if c >> i & 1 else -1 for i in range(4)]
            f = (s[0] * (1 - U) + s[1] * U) * (1 - V) + (s[2] * (1 - U) + s[3] * U) * V  # +1 in lava, -1 on land; the shore is at 0
            k = sum(x > 0 for x in s)
            if k in (1, 3):  # a squarer corner than the plain mix gives, so what looks like lava is what blocks
                i = s.index(1 if k == 1 else -1); a = (.5 - U) * (1 if i % 2 == 0 else -1); b = (.5 - V) * (1 if i < 2 else -1)
                f = f * .6 + .4 * 2 * np.minimum(a, b) * (1 if k == 1 else -1)
            if c in (6, 9): f = f + win ** 2 * .55  # two lava tiles that touch at a corner are joined
            F = f + win * np.clip(wander, -1.6, 1.6) * .17 + np.clip(rough, -2, 2) * .045 * np.clip(1.6 - abs(f) * 1.6, 0, 1)
            d = F * 32  # px from the shore, + in lava
            hole = np.clip(d / 1.6 + .5, 0, 1)
            gy, gx = np.gradient(f); g = np.hypot(gx, gy) + 1e-6; inward = (gx + gy) / g * .707 * np.clip(g * 40, 0, 1)  # + where the lava lies down-right of the land: that lip shades it
            w = 17 + np.clip(rough, -2, 2) * 2.2  # the lip's width: a quarter tile
            lip = np.clip((d + w) / 2.4 + .5, 0, 1) * np.clip(-d / 1.6 + .8, 0, 1)
            top = np.clip((d + w) / 5, 0, 1) * np.clip(-d / 5 + .2, 0, 1) * 3.4; hh = top * np.clip(crack / 3, .35, 1) + rough * .5
            H = np.pad(hh, 1, mode="edge"); l = ((H[1:-1, 2:] - H[1:-1, :-2]) + (H[2:, 1:-1] - H[:-2, 1:-1])) * .35
            col = hexc("241c19") * np.exp(np.clip(l, -1, 1) * .75 + grain * .05)[..., None] * 1.05
            hot = np.exp(-np.clip(-d, 0, 99) / 2.4)[..., None]; col = col + hot * np.array([.30, .05, .01])
            glow = np.clip((d + w + 11) / 13, 0, 1) ** 1.6 * .50 * (d + w < 2); shade = np.clip(1 - d / (5 + 6 * np.clip(inward, 0, 1)), 0, 1) * (.35 + .5 * np.clip(inward, 0, 1)) * (d > -1)
            und_a = np.maximum(glow, shade); und = np.where((shade > glow)[..., None], hexc("0f0a08"), hexc("6b3420"))
            al = lip + und_a * (1 - lip); rgb = (col * lip[..., None] + und * (und_a * (1 - lip))[..., None]) / np.maximum(al, 1e-3)[..., None]
            if c in (0, 15): al = al * 0; hole = np.full_like(hole, float(c == 15))
            sheet[v * n:v * n + n, c * n:c * n + n] = np.dstack([np.zeros((n, n, 3)), hole]); y = (4 + v) * n
            sheet[y:y + n, c * n:c * n + n] = np.dstack([rgb, al])
    write("lava-shore", sheet, {"w": 64, "h": 64, "frames": 128, "cols": 16, "variants": 4, "lip": 64})


if __name__ == "__main__":
    if "bpy" in sys.modules or "rocks" in sys.argv: rocks_blender()
    else:
        for step in sys.argv[1:]: globals()[step]()
