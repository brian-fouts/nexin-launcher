"""The five big hulls share one texture set (`fleet`, 1024 texels on 160 x 160 world px); this lays every hull, its guns and
what shows through its holes on it, and exports one model each. A hull is its own module (dreadnought.py). Places kept free for
the hulls still to come are in ROOM."""
import bpy
from kit import *
import dreadnought

SIZE, RES = 160, 1024
# part: middle on the sheet, half size, the hull's point at that middle
ROOM = {
    "dreadnought": {"hull": ((41.5, 31), (41, 30.5), (1.5, 0)), "siege": ((103, 6.8), (18.5, 6.6), (23.5, 0)), "shock": ((103, 23), (19, 9.2), (24.6, 0)),
        "siege_bed": ((130, 9), (6.6, 8.6), (18, 0)), "shock_bed": ((146, 11), (8, 10.4), (19.0, 0)),
        "ribs_0": ((96, 45), (10.6, 10.6), None), "ribs_1": ((117, 43.5), (8.8, 8.8), None), "ribs_2": ((136, 43.5), (8.6, 8.6), None)},
    # frigate: x 0-66, y 64-104; gunship: x 66-120, y 60-112; fighter: x 0-50, y 108-156; interceptor: x 50-96, y 114-152; their guns and holes: the rest
}

def build(out_models, out_tex):
    D = dreadnought; of = {}
    pick = lambda f, d: lambda x, y, *a: getattr(of[a[-1]], f)(x, y, *a)
    sh = Sheet("fleet", SIZE, RES, painted=True, chips=0.15, masks=lambda x, y, n: D.masks(x, y, n), shade=lambda x, y, n: D.shade(x, y, n) if n == "hull" else 0.95 + 0 * x, scorch=lambda x, y, n, part: D.scorch(x, y, n, part))
    make = {"hull": D.hull, "siege": lambda p: D.barrel(p, False), "shock": lambda p: D.barrel(p, True), "siege_bed": lambda p: D.bed(p, False), "shock_bed": lambda p: D.bed(p, True), **{f"ribs_{i}": (lambda p, i=i: D.ribs(p, i)) for i in range(3)}}
    objs = []
    for n, (at, half, mid) in ROOM["dreadnought"].items():
        mid = mid or D.TEARS[int(n[-1])][:2]
        p = sh.part(n, (at[0] - mid[0], at[1] - mid[1]), half); p.mid = mid
        p.only = "hi"; make[n](p); p.only = "lo"; DETAIL[0] = 0.5; LITE[0] = True; p.least = 3; make[n](p); objs.append(p.mesh()); DETAIL[0] = 1; LITE[0] = False
        if n == "hull":  # what breaks up: the same with few faces and closed below; the shader cuts it into its pieces
            w = sh.part("wreck", tuple(p.at)[:2], (0, 0)); w.only = "lo"; w.least = 60; DETAIL[0] = 0.34; LITE[0] = True; D.hull(w); DETAIL[0] = 1; LITE[0] = False; objs.append(w.mesh(bottom=True))
    if not os.environ.get("NEBULA_DRY"): bake(sh, out_tex)
    for n, (x, y, z, a) in D.MOUNTS.items():
        e = bpy.data.objects.new(n, None); e.location = (x, y, z); e.rotation_euler[2] = a; objs.append(e)
    export(out_models + "/dreadnought.glb", objs)
