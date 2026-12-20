"""Step 14 art review (docs/feedback-2026-12-19-b.md): plays one throw-and-drag on the real server (chonk.py, no
network) and writes the views a player gets, one per 30 Hz tick, as JSON for page.ts to replay.
The throw bounces off the top edge round a Wall, catches the enemy and drags it home while the thrower walks
(paid-out chain bends), so the clip shows bounces, walk bends and the drag on their arcs.
Usage (from arcade-backend): python3 ../arcade-frontend/scripts/chonk-chain-review/record.py out.json"""
import json
import random
import sys

from arcade.games import chonk as ch

DT = 1 / 30


def main(path):
    g = ch.Game({"kill_limit": 999}, random.Random(3))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    for c in g.chonks.values():
        c.shield = 0
    g.snack = None
    a, b = (g.chonks["a"], g.chonks["b"])
    if a.team != 0:
        a, b = b, a
    a.up["hook_length"] = 6
    a.x, a.y = ch.REF_X, 420
    b.x, b.y = 1100, 115  # on the leg after the fountain bounce
    wall = {"k": "wall", "tm": 1, "o": None, "x": ch.REF_X + 350, "y": 330, "rect": (ch.REF_X + 330, 250, 40, 160),
            "hits": 99, "t": 60.0}
    assert g._add_fx(wall)
    frames = []

    def snap():
        v = g.view(a.pid)
        frames.append({"chonks": v["chonks"], "hooks": v["hooks"], "walls": [list(wall["rect"])], "fountain": list(ch.FOUNTAIN), "w": ch.W, "h": ch.H,
                       "me": a.pid})
    snap()
    a.cd = 0
    g.command(a.pid, {"ax": ch.REF_X + 350, "ay": 0, "act": "hook"})  # up over the Wall, off the top edge, down on b
    t = 0
    while t < 400:
        g.step(DT)
        g.fx = []
        h = next((h for h in g.hooks if h["o"] == a.pid), None)
        if 20 <= t < 70:  # walk an L while the hook is out: paid-out bends the drag comes home round
            a.mx, a.my, a.kx, a.ky = 0.0, 1.0, 1, 1
        elif 70 <= t < 110:
            a.mx, a.my, a.kx, a.ky = -1.0, 0.0, 1, 1
        else:
            a.mx = a.my = 0.0
        snap()
        t += 1
        if h is None and t > 30:
            break
    json.dump(frames, open(path, "w"))
    print(f"{len(frames)} ticks, caught: {any(r.get('dr') for f in frames for r in f['chonks'])}")


if __name__ == "__main__":
    main(sys.argv[1])
