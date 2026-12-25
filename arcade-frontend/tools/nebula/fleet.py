"""The five big hulls share one texture set (`fleet`, 1024 texels on 160 x 160 world px); this lays every hull, its guns and
what shows through its holes on it, and exports one model each. A hull is its own module (dreadnought.py and so on)."""
import bpy
from kit import *
import dreadnought, interceptor, gunship

SIZE, RES = 160, 1024
dreadnought.GUNS = {"siege": lambda p: dreadnought.barrel(p, False), "shock": lambda p: dreadnought.barrel(p, True), "siege_bed": lambda p: dreadnought.bed(p, False), "shock_bed": lambda p: dreadnought.bed(p, True)}
MODULES = {"dreadnought": dreadnought, "interceptor": interceptor, "gunship": gunship}
# part: middle on the sheet, half size, the hull's point at that middle
ROOM = {
    "dreadnought": {"hull": ((41.5, 31), (41, 30.5), (1.5, 0)), "siege": ((103, 6.8), (18.5, 6.6), (23.5, 0)), "shock": ((103, 23), (19, 9.2), (24.6, 0)),
        "siege_bed": ((130, 9), (6.6, 8.6), (18, 0)), "shock_bed": ((146, 11), (8, 10.4), (19.0, 0)),
        "ribs_0": ((96, 45), (10.6, 10.6), None), "ribs_1": ((117, 43.5), (8.8, 8.8), None), "ribs_2": ((136, 43.5), (8.6, 8.6), None)},
    "interceptor": {"hull": ((72.5, 134), (20.8, 17.0), (0.9, 0)), "laser": ((98.5, 121), (3.2, 3.2), (-1.5, 0)), "focus": ((99, 130), (4.0, 4.0), (-1.9, 0)), "laser_bed": ((98.5, 138), (2.4, 4.2), (-2.6, 0)),
        "focus_bed": ((114, 137), (10.2, 18.0), (5.0, 0)), "ribs_0": ((133, 126), (7.4, 7.4), None), "ribs_1": ((148.5, 125), (6.6, 6.6), None), "ribs_2": ((133, 141), (6.6, 6.6), None)},
    "gunship": {"hull": ((92, 88), (25.4, 24.9), (3.75, 0)), "plasma": ((128, 69), (8.6, 6.6), (20.8, 0)), "charged": ((147.5, 71), (9.4, 8.4), (21.6, 0)),
        "plasma_bed": ((126, 86), (7.2, 11.4), (12.8, 0)), "charged_bed": ((142, 92), (8.0, 12.0), (13.4, 0)),
        "ribs_0": ((150.4, 148), (9.0, 9.0), None), "ribs_1": ((126, 106), (7.6, 7.6), None), "ribs_2": ((142, 112), (7.6, 7.6), None)},
    # frigate: x 0-66, y 64-104; fighter: x 0-50, y 108-156; their guns and holes: the rest
}

def build(out_models, out_tex):
    of = lambda n: (MODULES[n.split(":")[0]], n.split(":")[1])
    def call(f): return lambda x, y, *a: getattr(of(a[-1])[0], f)(x, y, *a[:-1], of(a[-1])[1])
    sh = Sheet("fleet", SIZE, RES, painted=True, chips=0.15, masks=call("masks"), shade=lambda x, y, n: call("shade")(x, y, n) if n.endswith(":hull") else 0.95 + 0 * x, scorch=call("scorch"))
    done = {}
    for id, room in ROOM.items():
        D = MODULES[id]; make = {"hull": D.hull, **D.GUNS, **{f"ribs_{i}": (lambda p, i=i, D=D: D.ribs(p, i)) for i in range(3)}}; objs = done[id] = []; small = id == "interceptor"
        for n, (at, half, mid) in room.items():
            mid = mid or D.TEARS[int(n[-1])][:2]
            p = sh.part(f"{id}:{n}", (at[0] - mid[0], at[1] - mid[1]), half); p.mid = mid
            p.only = "hi"; make[n](p); p.only = "lo"; DETAIL[0] = 0.5; LITE[0] = True; p.least = 3; make[n](p); objs.append(p.mesh(n)); DETAIL[0] = 1; LITE[0] = False
            if n == "hull":  # what breaks up: the same with few faces and closed below; the shader cuts it into its pieces
                w = sh.part(f"{id}:wreck", tuple(p.at)[:2], (0, 0)); w.only = "lo"; w.least = 22 if small else 60; DETAIL[0] = 0.34; LITE[0] = True; D.hull(w); DETAIL[0] = 1; LITE[0] = False; objs.append(w.mesh("wreck", bottom=True))
    if not os.environ.get("NEBULA_DRY"): bake(sh, out_tex)
    for id, objs in done.items():
        for n, (x, y, z, a) in MODULES[id].MOUNTS.items():
            e = bpy.data.objects.new(n, None); e.location = (x, y, z); e.rotation_euler[2] = a; objs.append(e)
        for o in list(bpy.data.objects): o.name = "_" + o.name                                      # the names are the same in every model
        for n, o in zip(["hull", "wreck", *list(ROOM[id])[1:], *MODULES[id].MOUNTS], objs): o.name = n
        print(id); export(f"{out_models}/{id}.glb", objs)
        for o in objs: o.name = f"{id}_{o.name}"
