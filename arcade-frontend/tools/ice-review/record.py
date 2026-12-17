"""Records ~3 s of an Ice Shenanigans level from the real server game (arcade-backend), for review.ts to replay
through the real client (escape.ts) at the game camera (feedback 2026-12-17 step 8, AD7: snow bank vs rock, mirror
ice, cold ice). One reviewer is held still on a spot where a snow bank, plain ice and the wanted surface meet, so the
camera frames all three. Pure simulation: no sockets, no Django.
Usage: python3 record.py <level 1-6> <surface: m | f | u | . | _> <out.json> [seconds, default 3] [game: ice | sugar]
(sugar = Shroom World, for the sober-camera shots of feedback 2026-12-17 step 9)"""
import json, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../../arcade-backend"))
from arcade.games import ice, sugar  # noqa: E402
from arcade.games.escape import T  # noqa: E402

level, want, out = int(sys.argv[1]), sys.argv[2], sys.argv[3]
secs = float(sys.argv[4]) if len(sys.argv) > 4 else 3.0
game = {"ice": ice, "sugar": sugar}[sys.argv[5] if len(sys.argv) > 5 else "ice"]
g = game.Game({"start_level": level})
g.add_player("p1", "Reviewer")
g.begin()
grid = g.grid


def near(c, r, k):
    return {grid[rr][cc] for rr in range(r - k, r + k + 1) for cc in range(c - k, c + k + 1)
            if 0 <= rr < len(grid) and 0 <= cc < len(grid[0])}


best = None
for r, row in enumerate(grid):
    for c, ch in enumerate(row):
        if ch != want or g.contact((c + .5) * T, (r + .5) * T):
            continue
        n3, n5 = near(c, r, 1), near(c, r, 4)
        score = ("#" in n5) + ("." in n5) + (want in n3) * 2 + len(n5 & set("mfu"))
        if best is None or score > best[0]:
            best = (score, (c + .5) * T, (r + .5) * T)
_, px, py = best
p = g.players["p1"]
snaps = []
dt = 1 / g.TICK
for k in range(int(secs * g.TICK)):
    p.x, p.y, p.tx, p.ty, p.ready, p.alive, p.skates = px, py, None, None, 0.0, True, True
    p.route.clear()
    g.step(dt)
    if k % 2 == 0:
        snaps.append({"t": round(g.t, 3), "g": g.view("p1"), "fx": g.fx[:]})
        g.fx.clear()
json.dump({"static": g.static(), "snaps": snaps}, open(out, "w"))
print(json.dumps({"level": g.L["name"], "surface": want, "player": [px, py], "snaps": len(snaps)}))
