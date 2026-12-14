"""Records ~12 s of a Shroom World level from the real server game (arcade-backend) for perf.ts to replay through the
real client (escape.ts) in real time. One player stands still on the open tile nearest the map's middle (kept alive),
so the camera frames the busy middle of the level. Pure simulation: no sockets, no Django.
Usage: python3 record.py <level 1-5> <out.json> [seconds, default 12] [band k] [--game sugar|ice|polar] [--corner tl|tr|bl|br]
  band k: stand 3 tiles behind checkpoint band k (Shroom World). [band k on]: stand on band k, facing back the way you came.
  --game: Shroom World (sugar, default), Ice Shenanigans or Polar Pickup (any escape game replays through escape.ts).
  --corner: stand on the open tile nearest that map corner instead of the middle (step 11: the landscape buffer).
  (A corner recording keeps the monsters out: the look check is the landscape, and a monster may stand on the tile.)"""
import importlib, json, math, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../../arcade-backend"))
from arcade.games.escape import T  # noqa: E402

opt = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d  # noqa: E731
pos = [a for i, a in enumerate(sys.argv[1:], 1) if not a.startswith("--") and not sys.argv[i - 1].startswith("--")]
level, out = int(pos[0]), pos[1]
secs = float(pos[2]) if len(pos) > 2 else 12.0
game, corner = opt("--game", "sugar"), opt("--corner")
g = importlib.import_module(f"arcade.games.{game}").Game({"start_level": level})
g.add_player("p1", "Bench")
g.begin()
H, W = len(g.grid), len(g.grid[0])
ax, ay = {"tl": (0, 0), "tr": (W, 0), "bl": (0, H), "br": (W, H)}.get(corner or "", (W / 2, H / 2))
cells = [(abs(c - ax) + abs(r - ay), c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch not in "#CrE"]
_, c, r = min(cells)
face = None
if len(pos) > 3:  # stand just behind a checkpoint band (step 7 review: the band, its chevrons and lip in view)
    route, band = [tuple(t) for t in g.L["route"]], {tuple(t) for t in g.L["bands"][int(pos[3]) - 1]}
    first = min(i for i, t in enumerate(route) if t in band)
    c, r = route[first - 3]
    if len(pos) > 4 and pos[4] == "on":  # on the band's middle, looking back at the lip
        last = max(i for i, t in enumerate(route) if t in band)
        c, r = route[(first + last) // 2]
        face = math.atan2(route[first - 1][1] - r, route[first - 1][0] - c)
px, py = (c + .5) * T, (r + .5) * T
p = g.players["p1"]
snaps, dt = [], 1 / g.TICK
for k in range(int(secs * g.TICK)):
    if not p.alive:
        g._respawn(p)
    p.x, p.y, p.tx, p.ty, p.ready, p.sugar = px, py, None, None, 0.0, 0.0
    if face is not None:
        p.a = face
    p.route.clear()
    if corner:
        g.enemies = []
    g.step(dt)
    if k % 2 == 0:
        snaps.append({"t": round(g.t, 3), "g": g.view("p1"), "fx": g.fx[:]})
        g.fx.clear()
    if g.level_i != level - 1:
        sys.exit("level changed during the recording")
json.dump({"static": g.static(), "snaps": snaps}, open(out, "w"))
print(json.dumps({"level": g.L["name"], "player": [px, py], "snaps": len(snaps)}))
