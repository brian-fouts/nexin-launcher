"""Records ~62 s of a Shroom World level from the real server game (arcade-backend), for review.ts to replay through
the real client (escape.ts) at the game camera. One reviewer stands 2-3 tiles from the first archer spot (or dragon
spot), kept alive and in place, so the camera frames that spot. Pure simulation: no sockets, no Django.
Usage: python3 record.py <level 1-5> <archer|dragon> <out.json> [seconds, default 62]"""
import json, math, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../../arcade-backend"))
from arcade.games import sugar  # noqa: E402
from arcade.games.escape import T  # noqa: E402

level, who, out = int(sys.argv[1]), sys.argv[2], sys.argv[3]
secs = float(sys.argv[4]) if len(sys.argv) > 4 else 62.0
g = sugar.Game({"start_level": level})
g.add_player("p1", "Reviewer")
g.begin()
booms = [e for e in g.enemies if e["type"] == "boom" and (e.get("by") == "fire-dragon") == (who == "dragon")]
focus = booms[len(booms) // 3]
fi = g.enemies.index(focus)
cx, cy = focus["c"]
danger = [((e["c"][0] + .5) * T, (e["c"][1] + .5) * T, (e.get("radius", 1.2) + 0.6) * T) for e in g.enemies if e["type"] == "boom"]
best = None
for r, row in enumerate(g.grid):
    for c, ch in enumerate(row):
        if ch == "#":
            continue
        d = math.hypot(c - cx, r - cy)
        x, y = (c + .5) * T, (r + .5) * T
        if 2 <= d <= 3.2 and all(math.hypot(x - a, y - b) > rr for a, b, rr in danger) and (best is None or d < best[0]):
            best = (d, x, y)
_, px, py = best
p = g.players["p1"]
snaps, captures, last_bl, was, tell_done = [], [], None, False, False
dt = 1 / g.TICK
for k in range(int(secs * g.TICK)):
    if not p.alive:
        g._respawn(p)
    p.x, p.y, p.tx, p.ty, p.ready, p.sugar = px, py, None, None, 0.0, 0.0
    p.route.clear()
    g.step(dt)
    e = g.enemies[fi]
    if e.get("live") and not was and g.t <= secs - 1.2:
        last_bl = g.t
    was = e.get("live", False)
    if k % 2 == 0:
        snaps.append({"t": round(g.t, 3), "g": g.view("p1"), "fx": g.fx[:]})
        g.fx.clear()
        # the tell shot: late in the run, the focus hazard near the end of its fuse, before it lets fly
        fz = e.get("fz", 0)
        if not tell_done and g.t > secs - 12 and not e.get("live") and fz >= (0.93 if who == "archer" else 0.8):
            captures.append({"name": f"L{level}_{who}_tell", "t": round(g.t, 3)}); tell_done = True
    if g.level_i != level - 1:
        sys.exit("level changed during the recording")
# the end shot: after ~60 s, ~1 s after the focus hazard's latest blast (a fresh crater beside cooled ones)
end = round((last_bl + 1.0) if last_bl and last_bl + 1.0 <= g.t else g.t - 0.1, 3)
captures.append({"name": f"L{level}_{who}_60s", "t": end})
json.dump({"static": g.static(), "focus": fi, "spot": [cx, cy], "captures": captures, "snaps": snaps}, open(out, "w"))
print(json.dumps({"level": g.L["name"], "focus": fi, "spot": [cx, cy], "player": [px, py], "captures": captures, "snaps": len(snaps)}))
