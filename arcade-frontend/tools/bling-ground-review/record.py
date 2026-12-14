"""Records a few seconds of a Bling My Grunt ring8 match (1 reviewer + 7 bots) from the real server game
(arcade-backend), for review.ts to replay through the real client (bling.ts) at game and max zoom. Pure simulation:
no sockets, no Django. Usage: python3 record.py <out.json> [seconds, default 25]"""
import json, os, random, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../../arcade-backend"))
from arcade.games import bling  # noqa: E402

out = sys.argv[1]
secs = float(sys.argv[2]) if len(sys.argv) > 2 else 25.0
g = bling.Game({}, random.Random(7))
g.add_player("p1", "Reviewer")
for _ in range(7):
    g.add_bot()
g.begin()
snaps, dt = [], 1 / g.TICK
for k in range(int(secs * g.TICK)):
    g.step(dt)
    if k % g.SEND_EVERY == 0 and k >= int((secs - 3) * g.TICK):
        snaps.append({"t": round(k * dt, 3), "g": g.view("p1")})
json.dump({"static": g.static(), "snaps": snaps}, open(out, "w"))
print(json.dumps({"layout": g.map.name, "size": g.map.size, "min_zoom": g.map.min_zoom, "view_short": g.map.view_short, "snaps": len(snaps)}))
