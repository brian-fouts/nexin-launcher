"""Shroom World click check, server half (click.mjs): the player stands at (x, y) with `trip` shrooms eaten and the
client's click target {tx, ty} goes through the real server command (bounded by num(...)); steps the real game until
the player stops and prints where they stopped. Monsters removed (only the walk is checked). Pure simulation.
Usage: python3 walk.py <level 1-5> <x> <y> <trip> <tx> <ty>"""
import json, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../../arcade-backend"))
from arcade.games import sugar  # noqa: E402

level, x, y, trip, tx, ty = int(sys.argv[1]), *map(float, sys.argv[2:7])
g = sugar.Game({"start_level": level})
g.add_player("p1", "Click")
g.begin()
g.enemies = []
p = g.players["p1"]
p.x, p.y, p.ready, p.sugar = x, y, 0.0, trip
p.tx = p.ty = None
p.route.clear()
g.command("p1", {"tx": tx, "ty": ty})
dt, last, still = 1 / g.TICK, (p.x, p.y), 0
for _ in range(int(20 * g.TICK)):
    g.step(dt)
    still = still + 1 if (p.x, p.y) == last else 0
    last = (p.x, p.y)
    if still > 5:
        break
print(json.dumps({"x": round(p.x, 1), "y": round(p.y, 1), "alive": p.alive, "level": g.level_i + 1}))
