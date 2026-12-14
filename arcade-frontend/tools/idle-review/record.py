"""Records the four Shroom World heroes doing stop, stand, start and stop-start (plan docs/feedback-2026-12-13.md
step 3, art-director review of the idle clip), from the real server game (arcade-backend). The heroes walk side by
side along an open stretch of L1 at the game's walking speed; no hazards (cleared), kept alive. Pure simulation.
Usage: python3 record.py <out.json>"""
import json, math, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../../arcade-backend"))
from arcade.games import sugar  # noqa: E402
from arcade.games.escape import T  # noqa: E402

out = sys.argv[1]
g = sugar.Game({"start_level": 1})
for i in range(4):
    g.add_player(f"p{i + 1}", ["Paladin", "Knight", "Gunslinger", "Wizard"][i])  # colour i = swordsman, knight, pirate, ganfaul
g.begin()
g.enemies.clear()
walk = g.PRESET.walk
# (seconds, direction): +1 walks right, -1 walks left, 0 stands
plan = [(1.5, 0), (2.0, 1), (2.0, 0), (1.5, -1), (1.5, 0)]  # start, stop, stand, start, stop
for _ in range(3):
    plan += [(0.4, 1), (0.25, 0)]  # stop-start: short walks, short pauses
plan += [(0.6, -1), (0.6, 0), (0.6, -1), (2.0, 0)]
cols = [74, 78, 82, 86]  # row 10 of L1 is open from col 61 to 107
y0 = (10 + 0.5) * T
pl = list(g.players.values())
for p, c in zip(pl, cols):
    p.x, p.y, p.a = (c + 0.5) * T, y0, 0.0
snaps, dt, k = [], 1 / g.TICK, 0
marks = []
for secs, d in plan:
    marks.append({"t": round(g.t, 3), "what": {1: "walk right", -1: "walk left", 0: "stand"}[d]})
    for _ in range(round(secs * g.TICK)):
        for p in pl:
            p.alive, p.tx, p.ty, p.ready, p.sugar = True, None, None, 0.0, 0.0
            p.route.clear()
            p.x += d * walk * dt
            if d:
                p.a = 0.0 if d > 0 else math.pi
        g.step(dt)
        for p in pl:  # the step didn't move them (no target): positions are ours
            p.y = y0
        if k % 2 == 0:
            snaps.append({"t": round(g.t, 3), "g": g.view("p1"), "fx": g.fx[:]})
            g.fx.clear()
        k += 1
json.dump({"static": g.static(), "marks": marks, "snaps": snaps}, open(out, "w"))
print(json.dumps({"walk": walk, "secs": round(g.t, 2), "snaps": len(snaps), "marks": marks}))
