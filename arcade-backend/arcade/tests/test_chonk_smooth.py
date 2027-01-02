"""Chonk Sticks feedback 2026-12-19 (b) step 14 (owner f4232132: "the spline is doing ok but it needs to be more
aggressive. its still allowing right angles and the hooks should smooth out more"): the server's chain is smoothed
(every bend a circular arc, minimum radius 2 link pitches where its links allow it), the tip comes home and drags along
those arcs, an enemy Wall cuts them, and the client draws the same points (chonkChainSmooth.fixture.json). CTO G14:
smoothing only when the path changes, <= 64 added points, 12 returning hooks well inside the tick budget."""
import json
import math
import os
import random
import statistics
import time
from pathlib import Path

import pytest

from arcade.games import chonk as ch
from arcade.games.base import dist
from arcade.tests.test_chonk_chain import game, left_right, park, throw, wall, DT
from arcade.tests.timing import perf_scale

PITCH = 9.0  # chonkChain.ts CHAIN_PITCH: the drawn links
SMOOTH_FIXTURE = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/chonkChainSmooth.fixture.json"


def turn(a, b, c):
    ux, uy, vx, vy = b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]
    return abs(math.atan2(ux * vy - uy * vx, ux * vx + uy * vy))


def links(pts, pitch=PITCH):
    """The drawn links' joints: points every `pitch` along the polyline."""
    out, carry = [pts[0]], 0.0
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b)
        s = pitch - carry
        while s <= L:
            out.append((a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L))
            s += pitch
        carry = L - (s - pitch)
    return out


def link_turn(pts):
    """The largest turn (deg) between neighbouring drawn links."""
    j = links(pts)
    return max((math.degrees(turn(j[k], j[k + 1], j[k + 2])) for k in range(len(j) - 2)), default=0.0)


def proper_crossings(pts):
    """Non-adjacent links that cross or touch."""
    return [(i, j) for i in range(len(pts) - 1) for j in range(i + 2, len(pts) - 1)
            if ch.seg_cross(*pts[i], *pts[i + 1], *pts[j], *pts[j + 1]) is not None]


def bend_fits(P, i):
    """Bend i's links leave room for the minimum radius (SMOOTH_MIN_R): a fold never does."""
    (ax, ay), (bx, by), (cx, cy) = P[i - 1], P[i], P[i + 1]
    ux, uy, qx, qy = bx - ax, by - ay, cx - bx, cy - by
    c = (ux * qx + uy * qy) / (math.hypot(ux, uy) * math.hypot(qx, qy))
    if c >= ch.SMOOTH_KINK:
        return True
    if c <= ch.SMOOTH_FOLD:
        return False
    return ch.bend_reach(P, i) >= ch.SMOOTH_MIN_R * math.sqrt((1 - c) / (1 + c)) - 1e-9


def bent(rng, lmin=60, lmax=500, tmax=150):
    """A thrower, bends and a tip the game makes: legs lmin..lmax u, each bend turning up to tmax deg either way."""
    n = rng.randint(3, 10)
    x, y, a = rng.uniform(0, ch.W), rng.uniform(0, ch.H), rng.uniform(0, 2 * math.pi)
    pts = [(x, y)]
    for _ in range(n - 1):
        d = rng.uniform(lmin, lmax)
        x, y = x + math.cos(a) * d, y + math.sin(a) * d
        pts.append((x, y))
        a += rng.choice((-1, 1)) * math.radians(rng.uniform(0, tmax))
    return ch.cut_loops(pts)


def fitting_cases(k=600, seed=14):
    rng, out, skipped = random.Random(seed), [], 0
    while len(out) < k:
        P = bent(rng)
        if all(bend_fits(P, i) for i in range(1, len(P) - 1)):
            out.append(P)
        else:
            skipped += 1
    return out, skipped


def test_600_random_bent_paths_no_turn_over_30_deg_between_links_and_no_crossing():
    cases, skipped = fitting_cases()
    worst = 0.0
    for P in cases:
        Q = ch.smooth_chain(P)
        worst = max(worst, link_turn(Q))
        assert proper_crossings(Q) == [], P
        assert Q[0] == P[0] and Q[-1] == P[-1]
        assert len(Q) - len(P) <= ch.SMOOTH_PTS
    print(f"600 bent paths: worst turn between links {worst:.1f} deg ({skipped} paths with a too-tight bend skipped)")
    assert worst <= 30.0
    assert skipped < 600  # (most game paths fit)


def wanted(P):
    """The pieces P's bends ask for (over SMOOTH_PTS: the cap coarsens some)."""
    tq = [ch.bend_tan(P, i) for i in range(len(P))]
    return sum(ch.bend_pieces(P, i) for i in range(1, len(P) - 1) if tq[i] > 0 and ch.bend_reach(P, i, tq) > 0)


def test_tight_and_tangled_paths_never_cross_and_every_bend_is_rounded():
    """Short legs and folds too (loops cut first): no crossings, every bend sharper than a kink is an arc (no joint
    left over SMOOTH_STEP except a fold), and an arc never shrinks below what its links allow."""
    rng = random.Random(1214)
    for _ in range(600):
        P = bent(rng, 15, 400, 179)
        Q = ch.smooth_chain(P)
        assert proper_crossings(Q) == [], P
        if wanted(P) > ch.SMOOTH_PTS:
            continue  # (the cap coarsens the pieces: test_cap_...)
        folds = {P[i] for i in range(1, len(P) - 1) if ch.bend_tan(P, i) == 0}
        for k in range(1, len(Q) - 1):
            if Q[k] not in folds:
                assert math.degrees(turn(Q[k - 1], Q[k], Q[k + 1])) <= math.degrees(ch.SMOOTH_STEP) + 0.01, (P, k)


def test_a_right_angle_with_long_links_is_a_wide_round_arc():
    """The owner's right angles: a 90 deg bend between long links is an arc of radius SMOOTH_R (120 u), 50 u inside
    the corner, drawn in 15 deg pieces."""
    Q = ch.smooth_chain([(100, 500), (600, 500), (600, 100)])
    assert link_turn(Q) <= 15.01
    mid = min(Q, key=lambda p: math.dist(p, (600, 500)))
    assert math.dist(mid, (600, 500)) == pytest.approx(ch.SMOOTH_R * (math.sqrt(2) - 1), abs=1)
    assert len(Q) == 2 + 6 + 1  # ends, 90 / 15 pieces + 1 points


def test_cap_at_most_64_added_points_bends_nearest_the_ends_first():
    zig = [(40 * k, 0 if k % 2 else 60) for k in range(120)]  # 118 sharp bends
    Q = ch.smooth_chain(zig)
    assert len(Q) - len(zig) <= ch.SMOOTH_PTS
    near_tip = [p for p in Q if p[0] > 40 * 110]
    assert len(near_tip) > 10 and all(p in Q for p in (zig[0], zig[-1]))


def hand_walked(rng):
    """A chain whose thrower walked off the throw line: a short first link (the hand's) into a bend."""
    P = bent(rng)
    (x0, y0), (x1, y1) = P[0], P[1]
    L, a = math.dist(P[0], P[1]), rng.uniform(25, 150) * rng.choice((-1, 1))
    d, c, s = rng.uniform(1, 140), math.cos(math.radians(a)), math.sin(math.radians(a))
    ux, uy = (x0 - x1) / L, (y0 - y1) / L
    return ch.cut_loops([(x1 + (ux * c - uy * s) * d, y1 + (ux * s + uy * c) * d)] + P[1:])


def walked_back(rng):
    """Art review round 2 (cut f13-f24): a thrower that walked back beside its own laid line, the hand l along the way
    out from the throw point and up to 60 u to one side (the turn at the throw point near a fold)."""
    P = bent(rng)
    (x1, y1), (x2, y2) = P[1], P[2]
    L = math.dist(P[1], P[2])
    qx, qy = (x2 - x1) / L, (y2 - y1) / L
    a, b = rng.uniform(5, min(200, 0.8 * L)), rng.uniform(-60, 60)
    return ch.cut_loops([(x1 + qx * a - qy * b, y1 + qy * a + qx * b)] + P[1:])


def long_path(rng):
    """CTO: a long chain (Bouncy L20 and a walk): 40-80 bends, over the SMOOTH_PTS cap. x only grows: no loops."""
    x, y, pts = rng.uniform(0, 300), rng.uniform(150, ch.H - 150), []
    for _ in range(rng.randint(42, 82)):
        pts.append((x, y))
        x, y = x + rng.uniform(8, 45), min(ch.H, max(0, y + rng.uniform(-70, 70)))
    return pts


def fixture_cases():
    """(path, outgoing, hand, hidden links): 120 paths, 40 with a short hand link, 40 of them again with the tip going
    out (OUT_LEAD), and (art review round 2) the 40 hand ones and 40 walked back beside the laid line with their first
    point a hand point (no SMOOTH_GAP there), home and going out; (CTO) 20 long chains, home and going out, and 40 fog
    cut rows as an enemy gets them (bg: the thrower's link hidden (cut0), one in the middle, both; with hw)."""
    rng = random.Random(19)
    out = [bent(rng) for _ in range(60)] + [bent(rng, 15, 400, 179) for _ in range(60)]
    out += [hand_walked(rng) for _ in range(40)]
    out += [walked_back(rng) for _ in range(40)]
    out += [long_path(rng) for _ in range(20)]
    out = [[(round(x, 3), round(y, 3)) for x, y in P] for P in out]
    cases = [(P, False, False, ()) for P in out[:160]] + [(P, True, False, ()) for P in out[80:160]]
    cases += [(P, go, True, ()) for P in out[120:200] for go in (False, True)]
    cases += [(P, go, False, ()) for P in out[200:220] for go in (False, True)]
    fog = [P for P in out[120:220] if len(P) >= 4][:40]
    for k, P in enumerate(fog):
        mid = 1 + k % (len(P) - 2)
        cases.append((P, False, k % 2 == 0, [(0,), (mid,), (0, mid)][k % 3]))
    return cases


def test_server_and_client_smooth_the_same_points():
    """chonkChainSmooth.fixture.json = smooth_chain on 480 paths (CHONK_WRITE_FIXTURES=1 writes it); vitest runs
    chonkChainPath.ts smoothChain (and ChainPath, fog cut rows) on the same input and wants the same points (1e-6 u)."""
    want = [{"in": [list(p) for p in P], "out": [[round(x, 9), round(y, 9)] for x, y in ch.smooth_chain(P, go, hand, bg)],
             **({"go": 1} if go else {}), **({"hand": 1} if hand else {}), **({"bg": list(bg)} if bg else {})}
            for P, go, hand, bg in fixture_cases()]
    if os.environ.get("CHONK_WRITE_FIXTURES"):
        SMOOTH_FIXTURE.write_text(json.dumps(want, separators=(",", ":")) + "\n")
    if not SMOOTH_FIXTURE.parent.is_dir():
        pytest.skip("arcade-frontend not mounted (container): vitest checks the fixture there")
    got = json.loads(SMOOTH_FIXTURE.read_text())
    assert len(got) == len(want)
    for g_, w in zip(got, want):
        assert g_["in"] == w["in"] and len(g_["out"]) == len(w["out"])
        assert all(abs(a - b) < 1e-6 for p, q in zip(g_["out"], w["out"]) for a, b in zip(p, q))


# ---------------------------------------------------------------- the server runs on the arcs
def arc_sag():
    """How far a SMOOTH_R arc sags off its SMOOTH_STEP chord: the most a tip on the arc is off the drawn chords."""
    return ch.SMOOTH_R * (1 - math.cos(ch.SMOOTH_STEP / 2))


def drawn(g, h, o):
    return ch.smooth_chain([(o.x, o.y)] + g.chain_pts(h) + [(h["x"], h["y"])], hand=g._hand(h, o))


def seg_gap(p, pts):
    best = math.inf
    for a, b in zip(pts, pts[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = dx * dx + dy * dy
        t = 0.0 if L == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L))
        best = min(best, math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy))
    return best


def bounced_hook():
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 0
    a.x, a.y = ch.REF_X, 150
    fx, fy, _ = ch.FOUNTAIN
    return g, a, throw(g, a, fx + 40, -fy)  # off the top edge, then into the fountain, then the top again


def test_the_returning_tip_runs_along_the_drawn_arcs():
    """Every returning tick the tip moves along the chain as drawn the tick before (it never cuts inside or outside
    a bend the player sees), round every bend and home."""
    g, a, h = bounced_hook()
    worst, arcs, k = 0.0, 0, 0
    while h in g.hooks and k < 600:
        before = drawn(g, h, a) if h["back"] else None
        g.step(DT)
        k += 1
        if before is not None and h in g.hooks:
            worst = max(worst, seg_gap((h["x"], h["y"]), before))
            arcs += "arc" in h
    assert h not in g.hooks, "home"
    print(f"returning tip off the drawn chain at most {worst:.3f} u; {arcs} ticks on an arc")
    assert worst < arc_sag() + 0.05 and arcs >= 3  # (an arc piece's sag: 1.54 u at SMOOTH_R 180)


def test_on_an_arc_the_view_sends_the_corner_of_the_arc_left():
    """While the tip rounds a bend the chain's last point is where the arc left meets the way in, so the client's
    arc from those points is the one the tip is on."""
    g, a, h = bounced_hook()
    seen = 0
    for _ in range(600):
        if h not in g.hooks:
            break
        g.step(DT)
        if h in g.hooks and "arc" in h:
            Q = drawn(g, h, a)
            assert seg_gap((h["x"], h["y"]), Q) < 1e-6
            near = min(math.dist(p, (h["x"], h["y"])) for p in Q)
            assert near < 1e-6  # the tip is the drawn chain's end
            seen += 1
    assert seen >= 3


def test_an_enemy_wall_cuts_the_arc_not_the_corner_it_rounds():
    """A Wall in the corner the arc rounds (where the sharp chain ran) cuts nothing; one across the arc cuts."""
    for on_arc in (False, True):
        g = game()
        a, b = left_right(g)
        park(b)
        a.x, a.y = 200, 500
        v, tip = (600, 500), (600, 140)
        h = {"id": 99, "o": a.pid, "x": tip[0], "y": tip[1], "r": 9, "sp": 600, "back": False, "cargo": None,
             "path": [(a.x, a.y), v], "lp": [0.0, 400.0], "walk": [(a.x, a.y)], "lw": [0.0], "ri": 0}
        g.hooks.append(h)
        Q = drawn(g, h, a)
        mid = min(Q, key=lambda p: math.dist(p, v))
        assert math.dist(mid, v) == pytest.approx(ch.SMOOTH_R * (math.sqrt(2) - 1), abs=1)  # well inside the corner
        x, y = mid if on_arc else ((v[0] + mid[0]) / 2 + 6, (v[1] + mid[1]) / 2 + 6)
        e = wall(g, 1 - a.team, x - 4, y - 4, 8, 8, owner=b.pid)
        g._cut_chains(e)
        assert bool(h.get("st")) is on_arc, (on_arc, mid)


def test_smoothing_runs_only_when_a_tip_reaches_a_bend():
    """G14: an outgoing hook smooths nothing; a returning one computes a bend's arc only in the tick it reaches it
    (the arc is kept until the tip is round), never per tick per link."""
    g, a, h = bounced_hook()
    calls = []
    real = ch.bend_reach
    ch.bend_reach = lambda P, i, tq=None, free=False, hand=False, boxes=None: calls.append(len(P)) or real(P, i, tq, free, hand, boxes)
    try:
        out_calls = None
        per_tick = []
        for _ in range(600):
            if h not in g.hooks:
                break
            back = h["back"]
            n0 = len(calls)
            g.step(DT)
            if not back:
                out_calls = (out_calls or 0) + len(calls) - n0
            else:
                per_tick.append(len(calls) - n0)
    finally:
        ch.bend_reach = real
    bends = len(h["path"]) - 1
    assert out_calls == 0
    assert max(per_tick) <= 2 and sum(per_tick) <= 3 * bends, per_tick


def test_twelve_returning_hooks_tick_p99_under_3_ms():
    """G14 / CK4: 12 hooks coming home round bounces, every tick's step p99 <= 3 ms; (CTO) also 12 long chains (Bouncy
    L20, their throwers walking a zigzag: >= 40 points) and the ticks an enemy Wall is placed across them."""
    from arcade.tests.test_chonk_hook_length import give_bouncy
    g = ch.Game({"kill_limit": 999}, random.Random(12))
    for i in range(12):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    g.snack = None
    for c in g.chonks.values():
        c.shield = 0
    ts = []
    for rep in range(4):
        for i, c in enumerate(g.chonks.values()):
            c.x, c.y = (200 if c.team == 0 else ch.W - 200), 40 + 45 * i
            c.cd = 0
            c.up["hook_length"] = 6
            g.command(c.pid, {"ax": c.x + (300 if c.team == 0 else -300), "ay": 0 if i % 2 else ch.H, "act": "hook"})
        for _ in range(150):
            t0 = time.thread_time()
            g.step(DT)
            ts.append(time.thread_time() - t0)
    ts.sort()
    p99 = ts[int(0.99 * len(ts))] * 1000
    print(f"12 hooks: step median {statistics.median(ts) * 1000:.3f} ms, p99 {p99:.3f} ms")
    assert p99 <= 3.0 * perf_scale()

    g.hooks.clear()
    cs = list(g.chonks.values())
    for i, c in enumerate(cs):
        c.up["hook_length"] = 20
        give_bouncy(g, c)
        c.x, c.y = (150 if c.team == 0 else ch.W - 150), 60 + 70 * i
        c.cd, c.shield = 0, 99.0  # nobody is caught: every chain stays laid
        ang = math.radians(75 + i)
        g.command(c.pid, {"ax": c.x + math.cos(ang) * 50 * (1 if c.team == 0 else -1), "ay": c.y - math.sin(ang) * 50,
                          "act": "hook"})
    ts, walls, most = [], [], 0
    for k in range(240):
        for i, c in enumerate(cs):  # a zigzag walk: a paid-out point every other tick; a new throw once home
            c.mx, c.my, c.kx, c.ky = (1.0 if c.team == 0 else -1.0) * 0.3, (1.0 if (k // 2 + i) % 2 else -1.0), 1, 1
            if not any(h["o"] == c.pid for h in g.hooks):
                c.cd = 0
                ang = math.radians(75 + i)
                g.command(c.pid, {"ax": c.x + math.cos(ang) * 50 * (1 if c.team == 0 else -1),
                                  "ay": c.y - math.sin(ang) * 50, "act": "hook"})
        wall_now = k % 20 == 10 and g.hooks
        if wall_now:  # an enemy Wall across the middle of someone's chain
            h = g.hooks[k // 20 % len(g.hooks)]
            o = g.chonks[h["o"]]
            P = [(o.x, o.y)] + g.chain_pts(h) + [(h["x"], h["y"])]
            mx, my = P[len(P) // 2]
            e = {"k": "wall", "tm": 1 - o.team, "o": None, "x": mx, "y": my, "rect": (mx - 12, my - 60, 24, 120),
                 "hits": 99, "t": 60.0}
        t0 = time.thread_time()
        if wall_now:
            g._cut_chains(e)
        g.step(DT)
        dt = time.thread_time() - t0
        (walls if wall_now else ts).append(dt)
        most = max([most] + [len(g.chain_pts(h)) for h in g.hooks])
    ts.sort()
    p99 = ts[int(0.99 * len(ts))] * 1000
    print(f"12 long chains (most {most} points): step median {statistics.median(ts) * 1000:.3f} ms, p99 {p99:.3f} ms; "
          f"with a Wall placed: worst {max(walls) * 1000:.3f} ms of {len(walls)}")
    assert most >= 40
    limit = 3.0 * perf_scale()  # a slow or loaded machine gets more, as in the other speed tests (timing.py)
    assert p99 <= limit and max(walls) <= limit


def long_chain_cases(k, seed):
    """Polylines of about 160 points the game makes: a zigzag walk paid out behind the thrower, bounces off the edges
    (x only grows, so no loops), and a dense spiral-free meander."""
    rng = random.Random(seed)
    out = []
    for j in range(k):
        x, y, pts = rng.uniform(0, 100), rng.uniform(200, ch.H - 200), []
        for i in range(160):
            pts.append((x, y))
            x += rng.uniform(5, 14)
            y = min(ch.H, max(0, y + (rng.uniform(15, 60) if (i // (1 + j % 3)) % 2 else -rng.uniform(15, 60))))
        out.append(pts)
    return out


# The perf budgets below are the owner's Mac's (where they were set). A slower machine (CircleCI's arm64 runner is about
# 2.5x slower) gets them scaled by how long it takes for a fixed pure-Python workload of the same kind (point to
# segment distances, as bend_reach does): YARDSTICK_MAC is that workload's CPU time on the Mac (3.53-3.55 ms measured
# 2026-12-20, best of 5). A regression shows on any machine: it moves the ratio, not just the milliseconds.
YARDSTICK_MAC = 0.0035  # s


def yardstick():
    """CPU time (best of 5) of a fixed workload: 120 points' distance to 119 segments, pure Python."""
    rng = random.Random(7)
    pts = [(rng.uniform(0, 1600), rng.uniform(0, 900)) for _ in range(120)]
    segs = list(zip(pts, pts[1:]))
    best = math.inf
    for _ in range(5):
        t0 = time.process_time()
        for px, py in pts:
            m = math.inf
            for (ax, ay), (bx, by) in segs:
                dx, dy = bx - ax, by - ay
                l2 = dx * dx + dy * dy
                u = ((px - ax) * dx + (py - ay) * dy) / l2 if l2 else 0.0
                u = 0.0 if u < 0 else 1.0 if u > 1 else u
                m = min(m, math.hypot(ax + dx * u - px, ay + dy * u - py))
        best = min(best, time.process_time() - t0)
    return best


def machine_scale():
    """How much slower this machine is than the Mac the budgets were set on (never below 1: a faster machine keeps
    the Mac's budget)."""
    return max(1.0, yardstick() / YARDSTICK_MAC)


def test_yardstick_is_the_kind_of_work_the_budgets_measure():
    """The yardstick takes a few ms (long enough to time, short enough to run per test)."""
    assert 0.0002 < yardstick() < 0.1


def test_smooth_chain_on_160_points_under_1_ms():
    """CTO (G14 perf): bend_reach's clearance scan uses link_boxes (a grid) and only the bends that get points are
    reached: smooth_chain on a 160-point chain <= 1 ms on the Mac, scaled by machine_scale elsewhere (CPU time per chain
    over 20 chains, best of 10 batches: load on a shared machine only slows a batch). Mac: about 0.5 ms (the full
    scan it replaced: several ms)."""
    paths, best = long_chain_cases(20, 160), math.inf
    for _ in range(10):
        t0 = time.process_time()
        for P in paths:
            ch.smooth_chain(P)
        best = min(best, (time.process_time() - t0) / len(paths))
    scale = machine_scale()
    print(f"smooth_chain 160 points: {best * 1000:.3f} ms a chain (machine x{scale:.2f} the Mac: "
          f"{best * 1000 / scale:.3f} Mac ms, budget 1 ms)")
    assert best * 1000 <= 1.0 * scale


def test_twelve_hooks_of_40_bends_cut_by_a_wall_under_3_ms():
    """CTO (G14 perf): an enemy Wall placed across 12 laid chains of 40 bends each: _cut_chains <= 3 ms (CPU time, median
    of 30 placements; only the corners the Wall meets are smoothed: smooth_cut), on the Mac, scaled by machine_scale
    elsewhere; and every chain is cut. Mac: about 1.5 ms (smoothing every chain whole: about 4.2 ms)."""
    g = ch.Game({"kill_limit": 999}, random.Random(12))
    for i in range(12):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    g.snack = None
    team0 = [c for c in g.chonks.values() if c.team == 0]
    rng, ts = random.Random(3), []
    for rep in range(30):
        g.hooks = []
        for k in range(12):
            o = team0[k % len(team0)]
            y0 = 60 + 70 * k
            path = [(150 + 40 * j, y0 + (0 if j == 0 else 25 if j % 2 else -25) + rng.uniform(-5, 5)) for j in range(41)]
            lp = [0.0]
            for p, q in zip(path, path[1:]):
                lp.append(lp[-1] + math.dist(p, q))
            g.hooks.append({"id": 100 + k, "o": o.pid, "x": path[-1][0] + 40, "y": path[-1][1], "r": 9, "sp": 600,
                            "back": True, "cargo": None, "path": path, "lp": lp, "walk": [path[0]], "lw": [0.0], "ri": 0})
            o.x, o.y = path[0]
        x = rng.uniform(300, 1500)
        e = {"k": "wall", "tm": 1, "o": None, "x": x + 6, "y": 460, "rect": (x, 20, 12, 880), "hits": 99, "t": 60.0}
        t0 = time.process_time()
        g._cut_chains(e)
        ts.append(time.process_time() - t0)
        assert all(h.get("st") for h in g.hooks)
    ts.sort()
    scale, med = machine_scale(), statistics.median(ts)
    print(f"12 hooks x 40 bends cut (CPU): best {ts[0] * 1000:.3f} ms, median {med * 1000:.3f} ms (machine "
          f"x{scale:.2f} the Mac: {med * 1000 / scale:.3f} Mac ms, budget 3 ms)")
    assert med * 1000 <= 3.0 * scale


def test_smooth_cut_is_where_the_whole_smoothed_chain_meets_the_wall():
    """smooth_cut (only the corners the Wall meets) = walking smooth_chain from the tip, on 1500 long and short chains
    and Walls anywhere; and the lazy budget is the full one."""
    rng, hits = random.Random(23), 0
    paths = long_chain_cases(30, 5) + [bent(rng, 15, 400, 179) for _ in range(150)] + [walked_back(rng) for _ in range(120)]
    for P in paths:
        P = ch.dedupe(P)
        for go, hand in ((False, False), (True, True)):
            if len(P) >= 3:
                full, lazy = ch.smooth_plan(P, go, hand), ch.smooth_plan(P, go, hand, lazy=True)
                assert full[0] == lazy[0]
            Q = ch.smooth_chain(P, go, hand)[::-1]
            for _ in range(2):
                cx, cy = rng.choice(Q)
                rect = (cx + rng.uniform(-60, 20), cy + rng.uniform(-60, 20), rng.choice((24, 120)), rng.choice((24, 120)))
                want = None
                for (ax, ay), (bx, by) in zip(Q, Q[1:]):
                    e = ch.seg_rect_entry(ax, ay, bx, by, rect)
                    if e is not None:
                        want = (ax + (bx - ax) * e[0], ay + (by - ay) * e[0])
                        break
                got = ch.smooth_cut(P, rect, go, hand)
                assert (got is None) == (want is None), (P, rect)
                if got is not None:
                    hits += 1
                    assert math.dist(got, want) < 1e-6
    assert hits > 500


def walked_hook(g, a):
    a.x, a.y = ch.REF_X, 400
    h = throw(g, a, ch.REF_X + 300, 0)
    for _ in range(12):
        g.step(DT)
    for _ in range(6):  # the thrower walks off its throw spot: its first chain point is the hand's
        a.mx, a.my, a.kx, a.ky = 0.0, -1.0, 1, 1
        g.step(DT)
    return h


def test_an_enemy_sees_the_hand_point_and_draws_the_chain_the_wall_cuts():
    """CTO: the enemy (the one placing the cutting Wall) gets hw on the thrower's chain while it sees the thrower's
    link and that point, so it draws the chain _cut_chains cuts (the same smooth_chain, hand at bend 1); with the
    thrower's link in its fog (bg 0, cut0) it gets no hw."""
    g = game(4)
    a = g.chonks["a"]
    foes = [c for c in g.chonks.values() if c.team != a.team]
    for c in g.chonks.values():
        if c is not a:
            c.x, c.y = (30, ch.H - 40) if c.team == a.team else (ch.W - 30, ch.H - 40)
    foes[0].x, foes[0].y = ch.REF_X - 70, 330  # beside the thrower
    foes[1].x, foes[1].y = ch.BANK - 5, 200  # beside the tip: the whole chain in their reveals
    for c in foes:
        c.shield = 99.0  # (not caught)
    h = walked_hook(g, a)
    own = next(r for r in g.view(a.pid)["hooks"] if r["o"] == a.pid)
    foe = next(r for r in g.view(foes[0].pid)["hooks"] if r["o"] == a.pid)
    assert own.get("hw") == 1 and foe.get("hw") == 1 and foe["b"][:2] == own["b"][:2], (own, foe)
    assert foe.get("bg", [None])[0] != 0  # (a link out in the middle is in the fog: bend 1 is drawn all the same)
    P = [(round(a.x), round(a.y))] + list(zip(own["b"][::2], own["b"][1::2])) + [(own["x"], own["y"])]
    Q = ch.smooth_chain(P, not h["back"], True)  # what the enemy draws round the hand = what _cut_chains cuts
    assert Q == ch.smooth_chain(P, not h["back"], g._hand(h, a)) != ch.smooth_chain(P, not h["back"])
    foes[0].x, foes[0].y = ch.W - 30, 40  # now only the tip is seen: the thrower's link is in the fog
    g.step(DT)
    far = next(r for r in g.view(foes[0].pid)["hooks"] if r["o"] == a.pid)
    assert far.get("bg", [None])[0] == 0 and "hw" not in far


# ---------------------------------------------------------------- art review round 1: the hand and the outgoing tip
def radii(Q):
    """The radius of the circle through each three neighbouring points (inf: straight)."""
    out = []
    for a, b, c in zip(Q, Q[1:], Q[2:]):
        cr = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
        out.append(math.inf if cr < 1e-9 else math.dist(a, b) * math.dist(b, c) * math.dist(a, c) / (2 * cr))
    return out


def test_walking_off_the_throw_line_the_chain_leaves_the_hand_on_a_wide_arc():
    """Art review round 1 (f037-040): the hand l off the throw line at a right angle. Before, the bend's arc ran over
    the hand's whole link (radius l: 90 deg within a link); now it runs from the hand onto the way out, never tighter
    than the arc the bend wants (SMOOTH_R), and the chain moves smoothly as the hand walks (no jump at any l)."""
    prev = None
    for l in range(1, 241):
        Q = ch.smooth_chain([(0, -l), (0, 0), (500, 0), (500, 400)])
        near = [r for r, p in zip(radii(Q), Q[1:]) if p[0] < 250]
        assert min(near) >= ch.SMOOTH_R - 1e-6, (l, min(near))
        assert link_turn(Q[:8]) <= 16, l  # (the drawn links near the hand: no sharp turn)
        if prev is not None:  # one more unit walked moves no point of the arc more than a few u
            assert max(seg_gap(p, prev) for p in Q[:8]) < 4, l
        prev = Q


def test_hand_arcs_and_outgoing_leads_never_cross_the_chain():
    """2000 chains whose thrower walked off the throw line and 2000 walked back beside it, home and going out: no link
    crosses another."""
    rng = random.Random(5)
    for k in range(4000):
        P = hand_walked(rng) if k % 2 else walked_back(rng)
        for go in (False, True):
            assert not proper_crossings(ch.smooth_chain(P, go, True)), (P, go)


def test_walked_back_beside_its_line_the_chain_leaves_the_hand_on_a_wide_arc():
    """Art review round 2 (cut f13-f24): the thrower walked 92 u back up beside its laid line (the throw point below
    it, the line going up-right). Before, the chain went down to the throw point and U-turned on a ~30 u radius (a J
    under the thrower: SMOOTH_GAP capped the bend). The hand is no bounce: the chain leaves it on an arc of radius at
    least SMOOTH_R - 1 (here a free arc from the hand), never through the old throw point, and stays smooth as the
    hand walks back; with hand=False (a bounce there) the U stays near the corner as before."""
    prev = None
    for l in range(20, 141, 2):
        P = [(270, 420 - l), (270, 420), (620, 0), (745, 150)]
        Q = ch.smooth_chain(P, hand=True)
        near = [r for r, p in zip(radii(Q), Q[1:]) if math.dist(p, P[0]) < 300]
        assert min(near) >= ch.SMOOTH_R - 1, (l, min(near))
        assert min(math.dist(p, (270, 420)) for p in Q) > 0.4 * l, l  # (not round the old throw point)
        assert link_turn(Q[:10]) <= 16, l
        if prev is not None:
            assert max(seg_gap(p, prev) for p in Q[:8]) < 6, l
        prev = Q
    bounce = ch.smooth_chain([(270, 328), (270, 420), (620, 0), (745, 150)])
    assert min(radii(bounce)) < ch.SMOOTH_GAP * 2 / 3  # (a bounce there: SMOOTH_GAP keeps its U near the corner)


def test_the_view_flags_a_hand_point_and_the_server_draws_it_so():
    """hw = 1 when the chain's first point (after the thrower) is the hand's, not a bounce: a thrower that walked; a
    thrower still on its throw spot has none (its first point is the bounce)."""
    g = game()
    a, b = left_right(g)
    park(b)
    a.x, a.y = ch.REF_X, 400
    h = throw(g, a, ch.REF_X + 300, 0)
    for _ in range(12):
        g.step(DT)
    row = next(r for r in g.view(a.pid)["hooks"] if r["o"] == a.pid)
    assert "hw" not in row and not g._hand(h, a)
    for _ in range(6):
        a.mx, a.my, a.kx, a.ky = 0.0, -1.0, 1, 1
        g.step(DT)
    row = next(r for r in g.view(a.pid)["hooks"] if r["o"] == a.pid)
    assert row.get("hw") == 1 and g._hand(h, a)


def test_an_outgoing_tip_rounds_a_bounce_only_behind_itself():
    """Art review round 1 (f012-013): the tip d past a bounce rounds it at most OUT_LEAD x d, so up to the bounce the
    chain is straight into what it bounced off (nothing curls before the hook gets there). Coming home: the full arc."""
    for d in (2, 10, 40, 120, 400):
        P = [(0, 0), (600, 0), (600, -d)]
        Q = ch.smooth_chain(P, out=True)
        first = next(p for p in Q[1:] if abs(p[1]) > 1e-9)
        assert first[0] >= 600 - ch.OUT_LEAD * d - 1e-6 and all(p[1] <= 1e-9 for p in Q)
        assert min(seg_gap(p, Q) for p in [(600, -d)]) < 1e-9
        back = ch.smooth_chain(P)
        assert next(p for p in back[1:] if abs(p[1]) > 1e-9)[0] <= first[0] + 1e-6


def test_the_returning_tip_comes_home_round_the_hands_free_arc():
    """The thrower walked off the throw line: the returning tip runs the arc drawn from its hand (free_arc), never off
    the chain the player saw, and comes home."""
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 0
    a.x, a.y = ch.REF_X, 400
    h = throw(g, a, ch.REF_X + 600, 400)
    for _ in range(4):  # 4 ticks down off the throw line (a short hand link: the free arc)
        a.mx, a.my, a.kx, a.ky = 0.0, 1.0, 1, 1
        g.step(DT)
    a.mx = a.my = 0.0
    lin = math.dist((a.x, a.y), (ch.REF_X, 400))
    assert 10 < lin < 80
    worst, free, k = 0.0, 0, 0
    while h in g.hooks and k < 600:
        before = drawn(g, h, a) if h["back"] else None
        g.step(DT)
        k += 1
        if before is not None and h in g.hooks:
            worst = max(worst, seg_gap((h["x"], h["y"]), before))
            free += "arc" in h and h["arc"]["c"][2] > lin + 1
    assert h not in g.hooks, "home"
    print(f"returning tip off the drawn chain at most {worst:.3f} u; {free} ticks on the hand's free arc")
    assert worst < 1.0 and free >= 1
