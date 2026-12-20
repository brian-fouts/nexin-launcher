"""Step 14 art review (docs/feedback-2026-12-19-b.md): plays throw-and-drags on the real server (chonk.py, no
network) and writes the views a player gets, one per 30 Hz tick, as JSON for page.ts to replay. Round 1 (art review):
- wall: the hook bounces off a Wall block's face (not the map edge), catches the enemy and drags it home round the Wall,
  the thrower walking off the throw line while it is out (the hand's end of the chain);
- cut: a catch dragged home, an enemy Wall dropped across the chain mid-drag (the server's cut point is in `cuts`);
- down: a throw down-right off the bottom edge, drag home, the thrower walking up;
- left: the other bank's thrower, throwing left round a Wall's side;
- pair / pair2x (feedback e35ee13e step 1): A hooks B across the river, B hooks A back while dragged: both ride the
  shared path to the meet; pair2x with A's drag twice as fast (B travels two thirds).
- bleed (feedback e35ee13e step 5): A (Bloodletter, hook length 6) catches B (100 HP) across the river and drags it
  all the way home: B's HP bar drains steadily the whole drag (the close-up is on the hook head and B's bar).
The enemy is put where the hook passes 260 u after its first bounce (a dry run of the same throw finds the spot).
Usage (from arcade-backend): python3 ../arcade-frontend/scripts/chonk-chain-review/record.py <scenario> out.json"""
import json
import math
import random
import sys

from arcade.games import chonk as ch

DT = 1 / 30
L = ch.W - ch.REF_X  # the right bank's reference x


def rect_wall(tm, x, y, w, h):
    return {"k": "wall", "tm": tm, "o": None, "x": x + w / 2, "y": y + h / 2, "rect": (x, y, w, h), "hits": 99, "t": 60.0}


SCEN = {
    # thrower team, its spot, aim, Walls (team, rect) up at the start, walk plan [(from tick, to tick, mx, my)],
    # a Wall dropped mid-drag (tick after the catch, team, rect)
    "wall": dict(tm=0, at=(ch.REF_X, 470), aim=(ch.REF_X + 420, 140), walls=[(1, (ch.REF_X + 300, 90, 260, 40))],
                 walk=[(8, 26, 0.0, 1.0)], drop=None),
    "cut": dict(tm=0, at=(ch.REF_X, 420), aim=(ch.REF_X + 350, 0), walls=[], walk=[(8, 30, 0.0, -1.0)],
                drop=(10, 1, None)),
    "down": dict(tm=0, at=(ch.REF_X + 60, 160), aim=(ch.REF_X + 460, ch.H), walls=[], walk=[(10, 40, 0.0, -1.0)], drop=None),
    "left": dict(tm=1, at=(L, 160), aim=(L - 400, 470), walls=[(0, (L - 470, 380, 40, 200))], walk=[(6, 30, 1.0, 0.0)], drop=None),
}


def setup(sc, enemy_at):
    g = ch.Game({"kill_limit": 999}, random.Random(3))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    for c in g.chonks.values():
        c.shield = 0
    g.snack = None
    a, b = g.chonks["a"], g.chonks["b"]
    if a.team != sc["tm"]:
        a, b = b, a
    a.up["hook_length"] = 6
    a.x, a.y = sc["at"]
    b.x, b.y = enemy_at
    walls = [rect_wall(tm, *r) for tm, r in sc["walls"]]
    for w in walls:
        assert g._add_fx(w)
    return g, a, b, walls


def run(sc, enemy_at, record=True):
    g, a, b, walls = setup(sc, enemy_at)
    frames, tips, cuts = [], [], []
    caught_at = None

    def snap():
        v = g.view(a.pid)
        frames.append({"chonks": v["chonks"], "hooks": v["hooks"], "walls": [list(w["rect"]) for w in walls],
                       "fountain": list(ch.FOUNTAIN), "w": ch.W, "h": ch.H, "me": a.pid, "cuts": list(cuts)})
    snap()
    a.cd = 0
    g.command(a.pid, {"ax": sc["aim"][0], "ay": sc["aim"][1], "act": "hook"})
    t = 0
    while t < 420:
        a.mx = a.my = 0.0
        for t0, t1, mx, my in sc["walk"]:
            if t0 <= t < t1:
                a.mx, a.my, a.kx, a.ky = mx, my, 1, 1
        if caught_at is not None and sc["drop"] and t == caught_at + sc["drop"][0]:
            h = next((h for h in g.hooks if h["o"] == a.pid), None)
            if h is not None:  # across the chain halfway between the thrower and the tip
                pts = ch.smooth_chain([(a.x, a.y)] + g.chain_pts(h) + [(h["x"], h["y"])], out=not h["back"], hand=g._hand(h, a))
                k = len(pts) // 2
                (x0, y0), (x1, y1) = pts[k - 1], pts[k]
                mx_, my_ = (x0 + x1) / 2, (y0 + y1) / 2
                w = rect_wall(sc["drop"][1], mx_ - 20, my_ - 60, 40, 120)
                assert g._add_fx(w)
                walls.append(w)
        g.step(DT)
        cuts.extend([e["x"], e["y"]] for e in g.fx if e["k"] in ("cut", "save") and e.get("cut", 1))
        g.fx = []
        h = next((h for h in g.hooks if h["o"] == a.pid), None)
        if h is not None:
            tips.append(((h["x"], h["y"]), len(h["path"])))
            if caught_at is None and h.get("cargo"):
                caught_at = t
        if record:
            snap()
        t += 1
        if h is None and t > 30:
            break
    return frames, tips, caught_at


PAIR = {"pair": 1.0, "pair2x": 2.0}  # A's hook speed x (its drag is DRAG_SPEED x that)


def run_pair(k):
    """A (left bank) and B (right bank), both with hook length 6, far apart above the fountain. pair: A hooks B, and
    B throws back at A the tick after the catch. pair2x: A's hook flies (and drags) twice as fast; A and B throw
    straight at each other the same tick (hooks pass through hooks, e35ee13e step 4), A's catch drags B while B's
    hook is still on its way to A.
    Both: the mutual pair rides the shared path to the meet. Frames from a watcher's view (no fog: both banks)."""
    g, a, b, walls = setup(dict(tm=0, at=(100, 200), walls=[]), (ch.W - 100, 200))
    a.up["hook_length"] = b.up["hook_length"] = 6
    frames, cuts = [], []

    def snap():
        v = g.view("watcher")
        frames.append({"chonks": v["chonks"], "hooks": v["hooks"], "walls": [], "fountain": list(ch.FOUNTAIN), "w": ch.W,
                       "h": ch.H, "me": a.pid, "cuts": cuts})
    snap()
    a.cd = b.cd = 0
    if k != 1.0:
        g.command(b.pid, {"ax": a.x, "ay": a.y, "act": "hook"})  # straight at A: the hooks pass mid-river
    g.command(a.pid, {"ax": b.x, "ay": b.y, "act": "hook"})
    caught, paired, t = None, None, 0
    while t < 900:
        if t == 0 and k != 1.0:
            g.step(DT)  # both throws this tick; A's hook speed set before it moves again
            next(h for h in g.hooks if h["o"] == a.pid)["sp"] *= k
            g.fx = []
            snap()
            t += 1
            continue
        if k == 1.0 and caught is not None and t == caught + 1:
            b.cd = 0
            g.command(b.pid, {"ax": a.x, "ay": a.y, "act": "hook"})
        g.step(DT)
        g.fx = []
        h = next((h for h in g.hooks if h["o"] == a.pid), None)
        if caught is None and h is not None and h.get("cargo") == b.pid:
            caught = t
        if paired is None and h is not None and h.get("pair"):
            paired = t
        snap()
        t += 1
        if caught is not None and not g.hooks:
            break
    for _ in range(12):  # e35ee13e art review: on past the meet, so the chonks touching and the chains gone are seen
        g.step(DT)
        g.fx = []
        snap()
    assert paired is not None, "no pair"
    return frames, caught, paired


def run_bleed():
    """A on the left bank with the Bloodletter throws straight at B (100 HP) on the right bank and drags it home."""
    g, a, b, walls = setup(dict(tm=0, at=(ch.REF_X, 150), walls=[]), (ch.W - 300, 150))  # (above the fountain)
    a.mods["bloodletter"] = ch.ITEMS["bloodletter"]["params"]
    frames, hps = [], []

    def snap():
        v = g.view("watcher")
        frames.append({"chonks": v["chonks"], "hooks": v["hooks"], "walls": [], "fountain": list(ch.FOUNTAIN), "w": ch.W,
                       "h": ch.H, "me": a.pid, "cuts": []})
    snap()
    a.cd = 0
    g.command(a.pid, {"ax": b.x, "ay": b.y, "act": "hook"})
    caught = None
    for t in range(900):
        g.step(DT)
        g.fx = []
        snap()
        h = next((h for h in g.hooks if h["o"] == a.pid), None)
        if caught is None and h is not None and h.get("cargo") == b.pid:
            caught = t
        if caught is not None:
            hps.append(b.hp)
        if caught is not None and h is None:
            break
    assert caught is not None and b.alive, "no full drag"
    return frames, caught, hps


def main(name, path):
    if name == "bleed":
        frames, caught, hps = run_bleed()
        json.dump(frames, open(path, "w"))
        print(f"bleed: {len(frames)} ticks, caught at tick {caught}, HP {hps[0]:.1f} -> {hps[-1]:.1f} over the drag "
              f"({hps[0] - hps[-1]:.1f} bled)")
        return
    if name in PAIR:
        frames, caught, paired = run_pair(PAIR[name])
        json.dump(frames, open(path, "w"))
        print(f"{name}: {len(frames)} ticks, caught at tick {caught}, paired at tick {paired}")
        return
    sc = SCEN[name]
    _, tips, _ = run(sc, (5, 5) if sc["tm"] == 0 else (ch.W - 5, 5), record=False)  # dry run: the enemy out of the way
    first = next(i for i, (_, n) in enumerate(tips) if n >= 2)
    (bx, by), d = tips[first][0], 0.0
    for (p, _), (q, _) in zip(tips[first:], tips[first + 1:]):
        d += math.dist(p, q)
        if d >= 260:
            bx, by = q
            break
    frames, _, caught = run(sc, (bx, by))
    json.dump(frames, open(path, "w"))
    print(f"{name}: {len(frames)} ticks, caught at tick {caught}, cuts {frames[-1]['cuts']}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
