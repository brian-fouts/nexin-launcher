"""Records the Chonk Sticks step 8 review scenes (docs/art/chonk-sticks.md "Review images") from the real server game
(arcade-backend chonk.py) for review.ts to replay through the real client (chonk.ts). Pure simulation, no sockets.
  ward:  10 people spawn (5 a bank) and stand still: every shield runs its full 5 s (fade, then the last-second
         flicker); one orc a bank moves at 2.0 s (an early break: the pop).
  hooks: one orc a bank throws over the river, at the base hook (hitbox 0, r 13) and at the cap (hitbox 20, r 38).
Usage: python3 record.py <out dir>"""
import json, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../../../arcade-backend"))
from arcade.games import chonk  # noqa: E402

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
dt = 1 / chonk.Game.TICK


def run(g, secs, on_tick=None):
    snaps = []
    for k in range(int(round(secs / dt))):
        if on_tick:
            on_tick(g, k * dt)
        g.step(dt)
        snaps.append({"t": round(g.t, 4), "g": g.view(None), "fx": g.fx[:]})  # every tick (30 Hz): the client blends
        g.fx.clear()
    return snaps


# ---- ward: 10 still orcs, two early breaks
g = chonk.Game({"bounce": True})
for i in range(10):
    g.add_player(f"p{i}", f"Orc{i}")
g.begin()
breakers = ["p2", "p3"]  # one a bank (add_player alternates banks)


def ward_tick(g, t):
    if abs(t - 2.0) < dt / 2:
        for p in breakers:
            g.command(p, {"mx": 0, "my": 1})
    if abs(t - 2.0 - dt) < dt / 2:
        for p in breakers:
            g.command(p, {"mx": 0, "my": 0})


snaps = run(g, 6.0, ward_tick)
json.dump({"static": g.static(), "snaps": snaps, "breakers": breakers, "break_t": 2.0}, open(os.path.join(out, "ward.json"), "w"))

# ---- hooks: base and cap, thrown across the river from each bank
for name, lv in (("base", 0), ("cap", 20)):
    g = chonk.Game({"bounce": True})
    g.add_player("a", "Left")
    g.add_player("b", "Right")
    g.begin()
    for c in g.chonks.values():
        c.up["hitbox"] = lv
        c.shield = 0.0
    A, B = g.chonks["a"], g.chonks["b"]
    A.x, A.y, B.x, B.y = 440.0, 300.0, 1188.0, 300.0  # near the river, on a line clear of rocks (checked with _wall)

    def hook_tick(g, t):
        if abs(t - 0.2) < dt / 2:
            g.command("a", {"act": "hook", "ax": 1250, "ay": 180})
        if abs(t - 0.9) < dt / 2:
            g.command("b", {"act": "hook", "ax": 380, "ay": 420})

    snaps = run(g, 2.4, hook_tick)
    r = A.hook_r
    json.dump({"static": g.static(), "snaps": snaps, "r": r}, open(os.path.join(out, f"hook_{name}.json"), "w"))
    print(name, "hook r", r)
print("ok", out)
