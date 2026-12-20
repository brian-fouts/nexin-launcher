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


def fixture_cases():
    """(path, outgoing, hand): 120 paths, 40 with a short hand link, 40 of them again with the tip going out (OUT_LEAD),
    and (art review round 2) the 40 hand ones and 40 walked back beside the laid line with their first point a hand
    point (no SMOOTH_GAP there), home and going out."""
    rng = random.Random(19)
    out = [bent(rng) for _ in range(60)] + [bent(rng, 15, 400, 179) for _ in range(60)]
    out += [hand_walked(rng) for _ in range(40)]
    out += [walked_back(rng) for _ in range(40)]
    out = [[(round(x, 3), round(y, 3)) for x, y in P] for P in out]
    cases = [(P, False, False) for P in out[:160]] + [(P, True, False) for P in out[80:160]]
    return cases + [(P, go, True) for P in out[120:200] for go in (False, True)]


def test_server_and_client_smooth_the_same_points():
    """chonkChainSmooth.fixture.json = smooth_chain on 400 paths (CHONK_WRITE_FIXTURES=1 writes it); vitest runs
    chonkChainPath.ts smoothChain on the same input and wants the same points (to 1e-6 u)."""
    want = [{"in": [list(p) for p in P], "out": [[round(x, 9), round(y, 9)] for x, y in ch.smooth_chain(P, go, hand)],
             **({"go": 1} if go else {}), **({"hand": 1} if hand else {})} for P, go, hand in fixture_cases()]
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
    assert worst < 1.0 and arcs >= 3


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
    ch.bend_reach = lambda P, i, tq=None, free=False, hand=False: calls.append(len(P)) or real(P, i, tq, free, hand)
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
    """G14 / CK4: 12 hooks coming home round bounces, every tick's step p99 <= 3 ms."""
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
            t0 = time.perf_counter()
            g.step(DT)
            ts.append(time.perf_counter() - t0)
    ts.sort()
    p99 = ts[int(0.99 * len(ts))] * 1000
    print(f"12 hooks: step median {statistics.median(ts) * 1000:.3f} ms, p99 {p99:.3f} ms")
    assert p99 <= 3.0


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
    assert min(radii(bounce)) < 40  # (a bounce there: SMOOTH_GAP keeps its U near the corner)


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
