"""Chonk Sticks chain model (docs/arcade/chonk-sticks.md step 3d, feedback 07d91207 + 2da98ab9; CTO HC1-HC8 in
docs/tech/feedback-2026-12-13.md; game-designer G1/G3): the chain is the tip's path (throw point + every bounce) plus the
chain its thrower paid out by walking; the tip comes home back along it and a caught chonk is dragged along it; an enemy
Wall across a laid chain cuts it; the view sends the chain once per hook per tick, cut at the fog for enemies."""
import json
import math
import random
import time

import pytest

from arcade.games import chonk as ch
from arcade.games.base import dist

DT = 1 / 30


def game(n=2, seed=3):
    g = ch.Game({"kill_limit": 999}, random.Random(seed))
    for i in range(n):
        g.add_player("abcdefghij"[i], "ABCDEFGHIJ"[i])
    g.begin()
    for c in g.chonks.values():
        c.shield = 0
    g.snack = None
    return g


def left_right(g):
    a, b = g.chonks["a"], g.chonks["b"]
    return (a, b) if a.team == 0 else (b, a)


def park(c):
    """Out of every test throw's way (a far corner)."""
    c.x, c.y = (30, ch.H - 40) if c.team == 0 else (ch.W - 30, ch.H - 40)


def throw(g, c, ax, ay):
    c.cd = 0
    g.command(c.pid, {"ax": ax, "ay": ay, "act": "hook"})
    g.step(DT)
    return next(h for h in g.hooks if h["o"] == c.pid)


def walk_to(c, x, y):
    """Holds a move toward (x, y) (the step's own move code), or stops when there."""
    dx, dy = x - c.x, y - c.y
    if math.hypot(dx, dy) < 3:
        c.mx = c.my = 0.0
    else:
        c.mx, c.my = dx, dy
    c.kx = c.ky = 1  # held keys: the move-order route is not used


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0.0 if L == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def on_poly(px, py, pts):
    """(distance to the polyline, index of the nearest segment)."""
    best = min((seg_dist(px, py, *pts[i], *pts[i + 1]), i) for i in range(len(pts) - 1))
    return best


def wall(g, team, x, y, w=50, h=100, owner=None):
    e = {"k": "wall", "tm": team, "o": owner, "x": x + w / 2, "y": y + h / 2, "rect": (x, y, w, h), "hits": 99,
         "t": 60.0}
    assert g._add_fx(e)
    return e


# ---- 2da98ab9: the tip comes back the way it went, every bounce in reverse ----
def test_a_wall_and_fountain_bounce_is_retraced_in_reverse():
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 0  # step 18: longer flies on into a loop, which is cut (test_chonk_1219)
    a.x, a.y = ch.REF_X, 150
    fx, fy, fr = ch.FOUNTAIN
    h = throw(g, a, fx + 40, -fy)  # off the top edge (the fountain's mirror image), then into the fountain
    out, back, off = [], [], 0.0
    for _ in range(600):
        if h not in g.hooks:
            break
        (back if h["back"] else out).append((h["x"], h["y"], h["ri"]))
        drawn = ch.smooth_chain([(a.x, a.y)] + g.chain_pts(h) + [(h["x"], h["y"])], hand=g._hand(h, a)) if h["back"] else None
        g.step(DT)
        if drawn and h in g.hooks:  # step 14: each tick it moves along the chain as drawn (bends on their arcs)
            off = max(off, on_poly(h["x"], h["y"], drawn)[0])
    path = h["path"]
    tops = [p for p in path[1:] if p[1] < 1]
    founts = [p for p in path[1:] if abs(dist(p[0], p[1], fx, fy) - (fr + h["r"] + 0.5)) < 1]
    assert tops and founts and path.index(tops[0]) < path.index(founts[0]), path  # a wall, then the fountain
    assert h not in g.hooks and back, "came home"
    assert off < ch.SMOOTH_R * (1 - math.cos(ch.SMOOTH_STEP / 2)) + 0.05  # (within an arc piece's sag of the chords)
    poly = path + [(back[0][0], back[0][1])]  # the thrown path to where the tip turned
    segs = [on_poly(x, y, poly) for x, y, _ in back]
    assert max(d for d, _ in segs) < ch.SMOOTH_GAP  # every returning tick on the path it flew out, bends rounded
    idx = [i for _, i in segs]
    assert idx == sorted(idx, reverse=True) and idx[0] >= path.index(founts[0]) and idx[-1] == 0  # in reverse
    assert 0.6 * len(out) <= len(back) <= len(out) + 2  # the same speed, round the bends (shorter than their corners)


def test_walking_never_changes_where_the_tip_goes():
    """G1: the same throw with and without the thrower walking an L flies the same tip path, tick for tick."""
    runs = []
    for walks in (False, True):
        g = game()
        a, b = left_right(g)
        park(b)
        a.up["hook_length"] = 6
        a.x, a.y = ch.REF_X, 150
        h = throw(g, a, ch.W, 40)
        tips = []
        t = 0
        while not h["back"]:
            if walks:
                walk_to(a, ch.REF_X + 150, 150) if t < 40 else walk_to(a, ch.REF_X + 150, 450)
            tips.append((h["x"], h["y"], h["nb"]))
            g.step(DT)
            t += 1
        runs.append((tips, h["path"][1:]))
    assert runs[0] == runs[1]


def test_walking_an_l_pays_out_chain_the_tip_follows_to_the_thrower():
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 2
    a.x, a.y = 100, 150
    h = throw(g, a, ch.W, 150)
    corner = (300, 150)
    t, tips = 0, []
    while h in g.hooks and t < 900:
        walk_to(a, *corner) if t < 50 else walk_to(a, 300, 450)
        if h["back"] and h["ri"] >= len(h["path"]):
            tips.append((h["x"], h["y"]))
        g.step(DT)
        t += 1
    walk = h["walk"]
    assert h not in g.hooks and tips, "home along the paid-out chain"
    # step 18 (owner 9f9e2e5c): walking out along the chain folded it back over itself; the fold is cut, so the chain
    # runs thrower -> the corner -> the tip and nothing is left back at the throw point
    chain = h["path"] + walk
    assert any(dist(x, y, *corner) < 6 for x, y in chain), chain
    assert all(dist(x, y, 100, 150) > 50 for x, y in chain), chain
    assert max(on_poly(x, y, walk + [(a.x, a.y)])[0] for x, y in tips) < 0.01  # the tip follows the paid-out chain
    assert dist(*tips[-1], a.x, a.y) <= a.r + h["sp"] * DT + 1  # ... to wherever the thrower is now


def test_paid_out_chain_adds_paid_over_speed_to_the_round_trip():
    times = []
    for walks in (False, True):
        g = game()
        a, b = left_right(g)
        park(b)
        a.x, a.y = 100, 150
        h = throw(g, a, ch.W, 150)
        t = 1
        while h in g.hooks and t < 900:
            if walks and t < 60:
                walk_to(a, 100, 450)
            else:
                a.mx = a.my = 0.0
            g.step(DT)
            t += 1
        times.append((t * DT, h["lw"][-1]))
    (t0, _), (t1, paid) = times
    assert paid > 200
    assert t1 - t0 == pytest.approx(paid / ch.hook_speed_at(0), abs=0.15)


def test_l20_s20_empty_reference_throw_is_home_in_about_8_s():
    """3c Done means 2, now with the retraced return: the whole round trip, live."""
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = a.up["hook_speed"] = 20
    a.x, a.y = ch.REF_X, 150
    h = throw(g, a, ch.W, 150)
    t = DT
    while h in g.hooks and t < 12:
        g.step(DT)
        t += DT
    print(f"L20/S20 live round trip {t:.2f} s, {h['nb']} bounces")
    assert 7.5 <= t <= 8.5


# ---- drag along the chain ----
def test_a_catch_after_a_bounce_is_dragged_back_along_the_path():
    g = game()
    a, b = left_right(g)
    a.up["hook_length"] = 3
    a.x, a.y = ch.REF_X, 150
    b.x, b.y = ch.RIVER_R + 200, 400  # behind the top-edge bounce: only the bounced hook reaches it
    h = throw(g, a, b.x + 25, -b.y)  # toward b's mirror image in the top edge (off centre)
    pos, at = [], None
    for _ in range(300):
        g.step(DT)
        if b.dragged_by == a.pid:
            if at is None:
                at = (h["x"], h["y"])  # the catch: b moves onto the tip from the next tick
            else:
                pos.append((b.x, b.y))
        elif at:
            break
    assert pos, "caught"
    assert h["nb"] >= 1 and h["path"][1][1] < 1  # caught after the top-edge bounce
    poly = ch.smooth_chain(h["path"] + [at])  # step 14: the path with its bends on their arcs (as drawn)
    assert max(on_poly(x, y, poly)[0] for x, y in pos[:-1]) < 1.5  # dragged along the path, not straight
    assert len(pos) * DT <= h["tdrag"] + 2 * DT  # (step 17: at DRAG_SPEED x the hook's speed, no cap)
    assert g._spot_free(b.x, b.y, b.r)


def test_a_dragged_chonk_wider_than_a_gap_is_put_down_out_of_the_walls():
    """HC3: the drag follows the chain through a gap narrower than the body (the thrower's own Walls let it through);
    the thrower dies with the victim in the gap: it drops on the nearest free spot, overlapping no Wall."""
    g = game()
    a, b = left_right(g)
    a.x, a.y = 200, 300
    b.level = ch.MAX_CHONK  # the biggest body (r 40)
    wall(g, a.team, 500, 200, 60, 96)
    wall(g, a.team, 500, 326, 60, 96)  # a 30 u gap at y 296-326
    b.x, b.y = 700, 311
    h = throw(g, a, 700, 323)  # through the gap
    t = 0
    while b.dragged_by != a.pid and t < 60:
        g.step(DT)
        t += 1
    assert b.dragged_by == a.pid
    while not (500 <= b.x <= 560) and t < 200:
        g.step(DT)
        t += 1
    assert 500 <= b.x <= 560  # in the gap, the body overlapping both Walls
    a.alive, a.respawn = False, 99.0
    g.step(DT)
    assert b.dragged_by is None and h not in g.hooks
    assert all(ch.stall_gap(b.x, b.y, rc) >= b.r - 1e-6 for rc in g._wrects)
    assert g._spot_free(b.x, b.y, b.r)


# ---- G3: the Wall across a laid chain ----
def test_an_enemy_wall_cuts_an_empty_chain_and_the_hook_flies_straight_home():
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 2
    a.x, a.y = 150, 150
    h = throw(g, a, ch.W, 150)
    for _ in range(40):
        g.step(DT)
    assert not h["back"] and h["x"] > 800
    g.fx.clear()
    x0, y0 = h["x"], h["y"]
    wall(g, b.team, 600, 100, 50, 100, owner=b.pid)  # across the chain (y 150), behind the tip
    assert h["st"] and h["back"] and (h["x"], h["y"]) == (x0, y0)  # no jump to the cut (art-director fix round 1)
    assert any(e["k"] == "cut" for e in g.fx)
    took, last = 0, (x0, y0)
    while h in g.hooks and took < 200:
        g.step(DT)
        took += 1
        if h in g.hooks:
            assert dist(*last, h["x"], h["y"]) <= 40  # never more than 40 u in one tick
            last = (h["x"], h["y"])
    d = dist(x0, y0, a.x, a.y)
    assert h not in g.hooks and took * DT <= (d - a.r) / h["sp"] + 2 * DT  # straight home from where the head was


def test_an_enemy_wall_across_a_drag_releases_the_victim_where_it_stands():
    g = game(3)
    a, b = left_right(g)
    c = g.chonks["c"]
    a.up["hook_length"] = 3
    a.x, a.y = 150, 150
    b.x, b.y = ch.RIVER_R + 300, 150
    c.team = b.team
    park(c)
    h = throw(g, a, b.x, 170)
    t = 0
    while b.dragged_by != a.pid and t < 90:
        g.step(DT)
        t += 1
    assert b.dragged_by == a.pid and b.x > 700
    g.fx.clear()
    bx0, by0, hx0, hy0 = b.x, b.y, h["x"], h["y"]
    w = wall(g, b.team, 600, 100, 50, 100, owner=c.pid)
    assert b.dragged_by is None and h["cargo"] is None and h["st"]
    assert dist(bx0, by0, b.x, b.y) <= 40 and (h["x"], h["y"]) == (hx0, hy0)  # released where it stands: no jump
    assert b.x >= 650 + b.r  # beyond the cut, on the side away from the thrower
    assert ch.stall_gap(b.x, b.y, w["rect"]) >= b.r - 1e-6 and g._spot_free(b.x, b.y, b.r)
    last = (h["x"], h["y"])
    while h in g.hooks:
        g.step(DT)
        if h in g.hooks:
            assert dist(*last, h["x"], h["y"]) <= 40
            last = (h["x"], h["y"])
    save = [e for e in g.fx if e["k"] == "save"]
    assert save and save[0]["cut"] == 1 and save[0]["v"] == b.name and save[0]["by"] == c.name
    hp = b.hp
    for _ in range(60):
        g.step(DT)
    assert b.hp == hp and b.x >= 650  # never chomped, never dragged on


def test_an_own_team_wall_lets_the_chain_pass():
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 2
    a.x, a.y = 150, 150
    h = throw(g, a, ch.W, 150)
    for _ in range(25):
        g.step(DT)
    wall(g, a.team, 300, 100, 50, 100)
    assert not h.get("st") and not h["back"]
    back = []
    while h in g.hooks:
        g.step(DT)
        if h["back"]:
            back.append(h["x"])
    assert any(300 <= x <= 350 for x in back)  # back along the chain, through its own Wall (20 u steps)


# ---- HC5: thrower events while the hook is out ----
def test_a_thrower_dragged_by_an_enemy_keeps_paying_out_and_its_hook_still_comes_home():
    g = game()
    a, b = left_right(g)
    a.up["hook_length"] = 4
    a.x, a.y = ch.RIVER_L - 60, 80
    b.x, b.y = ch.RIVER_R + 120, 200  # (clear of the fountain)
    ha = throw(g, a, ch.RIVER_L, ch.H)  # a long miss, bouncing round its own side
    hb = throw(g, b, a.x, a.y + 25)
    t = 0
    while a.dragged_by != b.pid and t < 60:
        g.step(DT)
        t += 1
    assert a.dragged_by == b.pid and ha in g.hooks
    while a.dragged_by == b.pid and t < 200:
        g.step(DT)
        t += 1
    assert ha["lw"][-1] > 100 and len(ha["walk"]) - 1 <= ch.WALK_POINTS  # the drag paid out chain
    while ha in g.hooks and t < 900:
        g.step(DT)
        t += 1
    assert ha not in g.hooks


def test_death_and_respawn_release_the_hook():
    g = game()
    a, b = left_right(g)
    park(b)
    a.x, a.y = 150, 150
    h = throw(g, a, ch.W, 150)
    g._spawn(a)  # a respawn (a teleport) with the hook out
    assert h not in g.hooks
    h = throw(g, a, ch.W, 150)
    a.alive, a.respawn = False, 99.0
    g.step(DT)
    assert h not in g.hooks


# ---- HC1 / HC2: the caps ----
def test_walking_circles_never_crosses_the_chain_and_stays_under_the_cap():
    """Step 18: circling over the laid chain cuts each loop as it forms (the paid-out chain never crosses itself).
    Feedback 3100ff6d: except where the loop holds a bounce (the hook's Wall bounce stays): nothing else is left to cut,
    and every bounce is still on the chain."""
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 20
    a.x, a.y = 250, 300
    wall(g, a.team, 330, 260, 20, 80)
    h = throw(g, a, ch.W, 300)
    k = 0
    while not h["back"] and k < 3000:
        ang = k * 0.25
        walk_to(a, 250 + 150 * math.cos(ang), 300 + 150 * math.sin(ang))
        g.step(DT)
        k += 1
        assert len(h["walk"]) - 1 <= ch.WALK_POINTS and len(h["path"]) - 1 <= ch.BOUNCE_LIMIT
        pts = [(a.x, a.y)] + g.chain_pts(h) + [(h["x"], h["y"])]
        assert ch.cut_loops(pts, h.get("bnc", ())) == pts, k
        assert all(p in pts for p in h.get("bnc", ())), k
    assert h.get("bnc")  # (it bounced off the Wall: the bounce stayed on the chain all the while)


def test_a_zigzag_walk_reaches_the_paid_out_cap_and_holds_it_by_merging():
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 20
    a.x, a.y = 250, 60
    h = throw(g, a, ch.W, 60)
    k = 0
    while not h["back"] and k < 120:  # (96 points in 96 ticks; before the bottom edge)
        walk_to(a, a.x + (30 if k % 2 else -30), a.y + 30)  # down and away from the chain, turning 90 deg a tick
        g.step(DT)
        k += 1
        assert len(h["walk"]) - 1 <= ch.WALK_POINTS
    assert len(h["walk"]) - 1 == ch.WALK_POINTS  # the cap was reached and held by merging
    assert all(h["lw"][i] == pytest.approx(h["lw"][i - 1] + dist(*h["walk"][i - 1], *h["walk"][i]))
               for i in range(1, len(h["walk"])))  # running lengths stay right after merges


def test_a_return_crosses_at_most_8_chain_points_a_tick():
    g = game()
    a, b = left_right(g)
    park(b)
    a.x, a.y = 100, 300
    h = throw(g, a, ch.W, 300)
    h["path"] = [(100, 300)] + [(110 + 4 * i, 300 + (i % 2)) for i in range(60)]  # 60 points 4 u apart
    h["lp"] = [0.0]
    for i in range(1, len(h["path"])):
        h["lp"].append(h["lp"][-1] + dist(*h["path"][i - 1], *h["path"][i]))
    h["x"], h["y"], h["back"], h["ri"] = h["path"][-1][0] + 1, 300, True, 0
    h["sp"] = 6000  # 200 u a tick: 50 points' worth
    last = 0
    while h in g.hooks:
        g.step(DT)
        assert h["ri"] - last <= ch.RETRACE_VERTS
        last = h["ri"]


# ---- HC6 / HC7: the view ----
def test_an_enemy_never_receives_chain_inside_its_fog():
    g = game()
    a, b = left_right(g)  # b throws from its (to a: fogged) bank, walking, across the river at a
    b.up["hook_length"] = 6
    b.x, b.y = ch.W - 120, 100
    a.x, a.y = 60, ch.H - 60
    h = throw(g, b, 0, 300)
    seen_rows = cut = 0
    k = 0
    while h in g.hooks and k < 600:
        walk_to(b, ch.W - 120, 500) if k < 60 else walk_to(b, ch.W - 300, 500)
        g.step(DT)
        k += 1
        mine = g.view(b.pid)["hooks"]
        theirs = g.view(a.pid)["hooks"]
        row = next((r for r in theirs if r["o"] == b.pid), None)
        own = next((r for r in mine if r["o"] == b.pid), None)
        assert own is None or "bg" not in own  # the thrower's team gets it whole
        if row is None:
            continue
        seen_rows += 1
        cut += bool(row.get("bg")) and bool(row.get("b"))
        pts = list(zip(row.get("b", [])[::2], row.get("b", [])[1::2]))
        for x, y in pts:
            assert g.sees(a, x, y, 1.5), (x, y)
        if not g.sees(a, b.x, b.y, b.r):
            assert row["bg"][0] == 0  # the chain never leads into the fog to the hidden thrower
    assert seen_rows > 20 and cut > 5  # the visible part of the chain was sent, cut at the fog


def test_the_chain_is_built_once_per_hook_per_tick(monkeypatch):
    g = game(4)
    a, b = left_right(g)
    park(b)
    a.x, a.y = 150, 150
    h = throw(g, a, ch.W, 150)
    g.step(DT)
    calls = []
    real = g.chain_pts
    monkeypatch.setattr(g, "chain_pts", lambda h, o=None: calls.append(1) or real(h, o))
    for pid in g.chonks:
        g.view(pid)
    g.view(None)
    assert len(calls) == 1


def test_tick_budget_and_chain_bytes_with_10_l20_hooks_and_walking_throwers():
    """HC2 + HC8 on top of HL2: 10 chonks at length 20 / speed 20 / Bouncy, steep throws kept out, every thrower walking
    circles (the most paid-out points), 600 ticks: mean <= 2 ms target, <= 4 ms asserted (process_time); chain bytes per
    client p95 <= 8 KB; whole snapshot p95 <= 30 KB."""
    g = ch.Game({"kill_limit": 999}, random.Random(9))
    for i in range(10):
        g.add_player("p%d" % i, "P%d" % i)
    g.begin()
    g.snack = None
    cs = list(g.chonks.values())
    for i, c in enumerate(cs):
        c.up["hook_length"] = c.up["hook_speed"] = 20
        sx, sy, sw, sh = ch.SHOPS[c.team]
        c.gold += ch.ITEMS["bouncy"]["price"]
        c.x, c.y = (sx + sw + c.r + 2 if c.team == 0 else sx - c.r - 2), sy + sh / 2
        assert g.buy_item(c.pid, "bouncy")
        c.x = 160 + 30 * i if c.team == 0 else ch.W - 160 - 30 * i
        c.y = 100 + 40 * i
    centres = [(c.x, c.y) for c in cs]
    took, sizes, chain, most = 0.0, [], [], 0
    for t in range(600):
        for i, c in enumerate(cs):
            c.shield = 10.0  # nobody is caught: every hook stays out (the worst case)
            cx, cy = centres[i]
            ang = t * 0.2 + i
            walk_to(c, cx + 60 * math.cos(ang), cy + 60 * math.sin(ang))
            if c.alive and not any(h["o"] == c.pid for h in g.hooks):
                c.cd = 0
                a = math.radians(80 + i)
                g.command(c.pid, {"ax": c.x + math.cos(a) * 50 * (1 if c.team == 0 else -1),
                                  "ay": c.y - math.sin(a) * 50, "act": "hook"})
        t0 = time.process_time()
        g.step(DT)
        took += time.process_time() - t0
        most = max(most, len(g.hooks))
        if t % 10 == 0:
            for c in cs:
                v = g.view(c.pid)
                sizes.append(len(json.dumps(v, separators=(",", ":"))))
                chain.append(sum(len(json.dumps(r.get("b", []), separators=(",", ":"))) +
                                 len(json.dumps(r.get("bg", []), separators=(",", ":"))) for r in v["hooks"]))
    sizes.sort()
    chain.sort()
    p95, c95 = sizes[int(0.95 * len(sizes))], chain[int(0.95 * len(chain))]
    mean = took / 600
    walks = max(len(h["walk"]) for h in g.hooks)
    print(f"HC2: mean {mean * 1000:.2f} ms/tick CPU, most hooks {most}, most paid-out points {walks}; "
          f"chain p95 {c95} B/client; snapshot p95 {p95} B")
    assert most >= 8 and mean <= 0.004
    assert c95 <= 8_000 and p95 <= 30_000


def test_the_fog_cut_keeps_each_seen_part_and_lists_the_hidden_links(monkeypatch):
    """[thrower] + b + [tip]: link j joins points j and j + 1; `bg` lists the hidden ones. Viewer on the left bank; the
    thrower in its fog; one reveal circle round (1400, 300) r 160."""
    g = game()
    a, _ = left_right(g)
    monkeypatch.setattr(g, "reveals", lambda team: [(1400, 300, 160)])
    pts = [(1500, 100), (1500, 300), (1300, 300), (900, 300)]
    b, bg = g._fog_cut(a, pts)
    assert list(zip(b[::2], b[1::2])) == [(1500, 175), (1500, 300), (1300, 300), (1240, 300), (ch.RIVER_R, 300)]
    assert bg == [0, 4]  # thrower -> first cut hidden; the fog between the circle and the river hidden
    assert g._fog_cut(a, [(600, 100), (700, 300)]) == ([], [])  # all on the clear side: one whole link
    assert g._fog_cut(a, [(1600, 100), (1600, 300)]) == ([], [0])  # all in the fog: nothing but a hidden link
