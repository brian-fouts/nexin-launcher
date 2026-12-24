"""Feedback e35ee13e step 8 (CTO S1; art brief docs/art/chonk-fb-e35ee13e.md "Chains"): smoother chains, SMOOTH_R
120 -> 180 and SMOOTH_GAP 60 -> 90. Server and client share the constants (and chonkChainSmooth.fixture.json, to
1e-6 u: test_chonk_smooth.py); a 180-radius arc never goes into a Wall or the fountain; the 64-point cap holds. The
G14 time bounds are the existing tests (test_chonk_smooth.py smooth_chain / Wall cut; chonkChainSmooth.test.ts draw)."""
import math
import re
from pathlib import Path

import pytest

from arcade.games import chonk as ch
from arcade.tests.test_chonk_chain import DT, game, left_right, park, throw, wall

CLIENT = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/chonkChainPath.ts"


def test_the_new_radius_and_gap():
    assert (ch.SMOOTH_R, ch.SMOOTH_GAP) == (180.0, 90.0)
    assert ch.SMOOTH_PTS == 64


def test_client_constants_are_the_servers():
    if not CLIENT.is_file():
        pytest.skip("arcade-frontend not mounted (container)")
    src = CLIENT.read_text()
    for name in ("SMOOTH_R", "SMOOTH_GAP", "SMOOTH_MIN_R"):
        m = re.search(rf"export const {name} = ([0-9.]+);", src)
        assert m and float(m.group(1)) == getattr(ch, name), name


def inside_rect(p, rect):
    x, y, w, h = rect
    return x < p[0] < x + w and y < p[1] < y + h


def drawn(g, h, o):
    return ch.smooth_chain([(o.x, o.y)] + g.chain_pts(h) + [(h["x"], h["y"])], hand=g._hand(h, o))


def fly_and_check(g, a, h, rects):
    """Every tick until home: no point of the drawn chain inside a rect or the fountain's stone. Returns the
    path the hook flew and the most points smoothing added to a chain."""
    fx, fy, fr = ch.FOUNTAIN
    added = 0
    for _ in range(900):
        if h not in g.hooks:
            break
        raw = [(a.x, a.y)] + g.chain_pts(h) + [(h["x"], h["y"])]
        Q = drawn(g, h, a)
        added = max(added, len(Q) - len(raw))
        for p in Q:
            assert not any(inside_rect(p, r) for r in rects), (p, h["path"])
            assert math.dist(p, (fx, fy)) > fr, (p, h["path"])
        g.step(DT)
    assert h not in g.hooks, "came home"
    return h["path"], added


def test_a_90_degree_bounce_next_to_a_wall_rounds_away_from_it():
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 0
    a.x, a.y = 160.0, 160.0
    w = wall(g, a.team, 420, 200, 24, 300, owner=a.pid)
    h = throw(g, a, 420, 420)  # 45 deg into the Wall's face: a 90 deg bounce back down-left
    path, added = fly_and_check(g, a, h, [w["rect"]])
    assert len(path) >= 3, path  # it bounced
    (x0, y0), (x1, y1), (x2, y2) = path[0], path[1], path[2]
    turn = math.degrees(math.acos(((x1 - x0) * (x2 - x1) + (y1 - y0) * (y2 - y1))
                                  / (math.dist(path[0], path[1]) * math.dist(path[1], path[2]))))
    assert turn == pytest.approx(90, abs=3)
    assert added <= ch.SMOOTH_PTS


def test_a_bounce_off_the_top_then_the_fountain_never_arcs_into_the_stone():
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 0
    a.x, a.y = ch.REF_X, 150
    fx, fy, fr = ch.FOUNTAIN
    h = throw(g, a, fx + 40, -fy)  # off the top edge, then into the fountain
    path, added = fly_and_check(g, a, h, [])
    assert any(abs(math.dist(p, (fx, fy)) - (fr + h["r"] + 0.5)) < 1 for p in path[1:]), path
    assert added <= ch.SMOOTH_PTS


def test_the_64_point_cap_holds_at_the_new_radius():
    zig = [(40 * k, 0 if k % 2 else 60) for k in range(120)]  # 118 sharp bends
    assert len(ch.smooth_chain(zig)) - len(zig) <= ch.SMOOTH_PTS
    wide = [(150 * k, 0 if k % 2 else 400) for k in range(40)]  # 38 wide bends, each with room for a 180 arc
    Q = ch.smooth_chain(wide)
    assert len(Q) - len(wide) <= ch.SMOOTH_PTS


def test_a_right_angle_rounds_wider_than_before():
    """The art brief: every bend rounds visibly wider: a 90 deg bend's arc runs 180 u along each link (was 120) and
    sits (sqrt 2 - 1) x 180 = 75 u inside the corner (was 50)."""
    P = [(100, 500), (600, 500), (600, 100)]
    Q = ch.smooth_chain(P)
    assert min(math.dist(p, (600, 500)) for p in Q) == pytest.approx(180 * (math.sqrt(2) - 1), abs=1)
    assert all(p[0] <= 600 - 180 + 1e-6 or p[1] <= 500 - 180 + 1e-6 or math.dist(p, (420, 320)) == pytest.approx(180, abs=1e-3)
               for p in Q)
