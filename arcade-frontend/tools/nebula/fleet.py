"""The five big hulls share one texture set (`fleet`, 1024 texels on 160 x 160 world px); this lays every hull, its guns and
what shows through its holes on it, and exports one model each. A hull is its own module (dreadnought.py and so on)."""
import bpy
from kit import *
import dreadnought, interceptor, gunship, fighter, frigate

SIZE, RES = 160, 1024
dreadnought.GUNS = {"siege": lambda p: dreadnought.barrel(p, False), "shock": lambda p: dreadnought.barrel(p, True), "siege_bed": lambda p: dreadnought.bed(p, False), "shock_bed": lambda p: dreadnought.bed(p, True)}
MODULES = {"dreadnought": dreadnought, "interceptor": interceptor, "gunship": gunship, "fighter": fighter, "frigate": frigate}
# part: middle on the sheet, half size, the hull's point at that middle. What shows through a hole is the same broken frame
# everywhere, so the last two hulls use other hulls' pictures of it: (hull, which hole)
ROOM = {
    "dreadnought": {"hull": ((41.5, 31), (41, 30.5), (1.5, 0)), "siege": ((103, 6.8), (18.5, 6.6), (23.5, 0)), "shock": ((103, 23), (19, 9.2), (24.6, 0)),
        "siege_bed": ((130, 9), (6.6, 8.6), (18, 0)), "shock_bed": ((146, 11), (8, 10.4), (19.0, 0)),
        "ribs_0": ((96, 45), (10.6, 10.6), None), "ribs_1": ((117, 43.5), (8.8, 8.8), None), "ribs_2": ((136, 43.5), (8.6, 8.6), None)},
    "interceptor": {"hull": ((72.5, 134), (20.8, 17.0), (0.9, 0)), "laser": ((98.5, 121), (3.2, 3.2), (-1.5, 0)), "focus": ((99, 130), (4.0, 4.0), (-1.9, 0)), "laser_bed": ((98.5, 138), (2.4, 4.2), (-2.6, 0)),
        "focus_bed": ((114, 137), (10.2, 18.0), (5.0, 0)), "ribs_0": ((133, 126), (7.4, 7.4), None), "ribs_1": ((148.5, 125), (6.6, 6.6), None), "ribs_2": ((133, 141), (6.6, 6.6), None)},
    "gunship": {"hull": ((92, 88), (25.4, 24.9), (3.75, 0)), "plasma": ((128, 69), (8.6, 6.6), (20.8, 0)), "charged": ((147.5, 71), (9.4, 8.4), (21.6, 0)),
        "plasma_bed": ((126, 86), (7.2, 11.4), (12.8, 0)), "charged_bed": ((142, 92), (8.0, 12.0), (13.4, 0)),
        "ribs_0": ((150.4, 148), (9.0, 9.0), None), "ribs_1": ((126, 106), (7.6, 7.6), None), "ribs_2": ((142, 112), (7.6, 7.6), None)},
    "fighter": {"hull": ((23.5, 123.5), (23, 21.1), (1.05, 0)), "cannon": ((133, 31), (9.6, 2.5), (15.6, 0)), "rail": ((63, 155.4), (9.0, 4.1), (17.0, 0)),
        "cannon_bed": ((150.8, 33.5), (3.4, 3.6), (9.6, 0)), "rail_bed": ((54, 108.5), (6.0, 5.6), (7.2, 0)),
        "ribs_0": ("interceptor", 0), "ribs_1": ("interceptor", 1), "ribs_2": ("interceptor", 2)},
    "frigate": {"hull": ((31.5, 82), (31.2, 19.6), (1.75, 0)), "missile": ((137, 55), (10.4, 1.7), (0.5, 0)), "remote": ((136.1, 25), (13.2, 2.2), (0.7, 0)),
        "missile_bed": ((39.8, 152.4), (10.5, 5.4), (-0.6, 0)), "remote_bed": ((14.4, 152.4), (14.0, 6.4), (0.1, 0)), "mast": ((104.5, 58.8), (21.4, 2.1), (8.6, 0)),
        "ribs_0": ("dreadnought", 1), "ribs_1": ("gunship", 1), "ribs_2": ("gunship", 2)},
}

def build(out_models, out_tex):
    of = lambda n: (MODULES[n.split(":")[0]], n.split(":")[1])
    def call(f): return lambda x, y, *a: getattr(of(a[-1])[0], f)(x, y, *a[:-1], of(a[-1])[1])
    sh = Sheet("fleet", SIZE, RES, painted=True, chips=0.15, masks=call("masks"), shade=lambda x, y, n: call("shade")(x, y, n) if n.endswith(":hull") else 0.95 + 0 * x, scorch=call("scorch"))
    done = {}
    for id, room in ROOM.items():
        D = MODULES[id]; make = {"hull": D.hull, **D.GUNS, **{f"ribs_{i}": (lambda p, i=i, D=D: D.ribs(p, i)) for i in range(3)}}; objs = done[id] = []; small = id == "interceptor"
        for n, spot in room.items():
            at, half, mid = spot if len(spot) == 3 else (ROOM[spot[0]][f"ribs_{spot[1]}"][0], (0, 0), None)
            mid = mid or D.TEARS[int(n[-1])][:2]
            p = sh.part(f"{id}:{n}", (at[0] - mid[0], at[1] - mid[1]), half); p.mid = mid
            if half[0]: p.only = "hi"; make[n](p)
            p.only = "lo"; DETAIL[0] = 0.5; LITE[0] = True; p.least = 3; make[n](p); objs.append(p.mesh(n)); DETAIL[0] = 1; LITE[0] = False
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
