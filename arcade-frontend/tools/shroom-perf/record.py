"""Records ~12 s of a Shroom World level from the real server game (arcade-backend) for perf.ts to replay through the
real client (escape.ts) in real time. One player stands still on the open tile nearest the map's middle (kept alive),
so the camera frames the busy middle of the level. Pure simulation: no sockets, no Django.
Usage: python3 record.py <level 1-5> <out.json> [seconds, default 12] [band k: stand 3 tiles behind checkpoint band k]"""
import json, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../../arcade-backend"))
from arcade.games import sugar  # noqa: E402
from arcade.games.escape import T  # noqa: E402

level, out = int(sys.argv[1]), sys.argv[2]
secs = float(sys.argv[3]) if len(sys.argv) > 3 else 12.0
g = sugar.Game({"start_level": level})
g.add_player("p1", "Bench")
g.begin()
H, W = len(g.grid), len(g.grid[0])
cells = [(abs(c - W / 2) + abs(r - H / 2), c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch not in "#C"]
_, c, r = min(cells)
if len(sys.argv) > 4:  # stand just behind a checkpoint band (step 7 review: the band, its chevrons and lip in view)
    route, band = [tuple(t) for t in g.L["route"]], {tuple(t) for t in g.L["bands"][int(sys.argv[4]) - 1]}
    c, r = route[min(i for i, t in enumerate(route) if t in band) - 3]
px, py = (c + .5) * T, (r + .5) * T
p = g.players["p1"]
snaps, dt = [], 1 / g.TICK
for k in range(int(secs * g.TICK)):
    if not p.alive:
        g._respawn(p)
    p.x, p.y, p.tx, p.ty, p.ready, p.sugar = px, py, None, None, 0.0, 0.0
    p.route.clear()
    g.step(dt)
    if k % 2 == 0:
        snaps.append({"t": round(g.t, 3), "g": g.view("p1"), "fx": g.fx[:]})
        g.fx.clear()
    if g.level_i != level - 1:
        sys.exit("level changed during the recording")
json.dump({"static": g.static(), "snaps": snaps}, open(out, "w"))
print(json.dumps({"level": g.L["name"], "player": [px, py], "snaps": len(snaps)}))
