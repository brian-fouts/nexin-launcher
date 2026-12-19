"""Goblin packs never walk through each other (docs/arcade/ice-shenanigans.md, plan 2026-12-11 step 3; tech I4-I5).
Owner: "there is no reason for 3 monsters to be pacing on top of each other"."""
import math
import random
import time

import pytest

from arcade.games import escape, ice, polar, sugar
from arcade.games.escape import ENEMY_R, T, TURN_PAUSE

GAMES = [ice, polar, sugar]
# Shroom World's mutants (shroomgen) pace lines that meet end to end or cross at a junction: two separate monsters
# that can meet depending on their random phases. That's Shroom's level design, not the goblin file this step fixes;
# listed by (level index, path a, path b) so any new meeting still fails. Follow-up for Shroom's own plan.
SHROOM_MEETINGS = {  # route mutants only (re-listed for the step 6 maps); no branch hazard ever meets another
    (0, ((74, 38), (74, 51)), ((71, 40), (85, 40))), (0, ((27, 24), (40, 24)), ((30, 14), (30, 26))),
    (0, ((22, 14), (22, 27)), ((22, 5), (22, 18))), (0, ((3, 16), (17, 16)), ((14, 6), (14, 17))),
    (0, ((102, 21), (102, 35)), ((102, 33), (102, 47))), (0, ((100, 72), (113, 72)), ((110, 69), (110, 83))),
    (3, ((14, 86), (22, 86)), ((22, 79), (22, 87))),
}


def _game(module, level_i):
    g = module.Game({}, random.Random(1))
    g.level_i = level_i
    g._load()
    return g


def _track(g, e):
    """Every body of one monster over one full cycle, sampled at <= 4 u of travel (tech I5): [[(x, y), ...], ...].
    Closed-form positions of self.t only (no game loop). None for monsters with state instead of a formula."""
    sp = e.get("speed", 1.0) * g.enemy_mult
    if e["type"] in ("patrol", "pack"):
        total = g._length(e["path"])
        n = g.pack_size(e, total) if e["type"] == "pack" else 1
        v = 70 * sp
        cycle = 2 * (total - (n - 1) * e.get("gap", 0.9) * T + v * TURN_PAUSE) / v
    elif e["type"] == "charge":
        (ac, ar), (bc, br) = e["a"], e["b"]
        v = 200 * sp
        cycle = 2 * (math.hypot(bc - ac, br - ar) * T / v + e.get("rest", 1.0))
    elif e["type"] == "spin":
        v = 1.6 * sp * e["radius"] * T  # the outermost ball
        cycle = 2 * math.pi / (1.6 * sp)
    else:
        return None
    m = max(2, math.ceil(cycle * v / 4))
    out = []
    for i in range(m):
        g.t = cycle * i / m
        g._enemy_pos(e)
        out.append(list(e["pts"]))
    return out


def _zone_box(e):
    c0, r0, c1, r1 = e["zone"]
    return c0 * T + ENEMY_R, r0 * T + ENEMY_R, (c1 + 1) * T - ENEMY_R, (r1 + 1) * T - ENEMY_R


def _to_box(x, y, b):
    return math.hypot(max(b[0] - x, 0, x - b[2]), max(b[1] - y, 0, y - b[3]))


def _levels():
    return [(m, i) for m in GAMES for i in range(len(m.PRESET.levels))]


def test_no_two_monster_bodies_ever_meet_on_any_level():
    """Goblins of one pack stay >= 2 ENEMY_R apart at every sample; bodies of different monsters stay >= 1.5 ENEMY_R
    apart whatever their phases (each one's whole sampled track against the other's). Excluded: trolls (`guard`) lunge
    at players by design and their position is state, not a formula; volleys (`boom`) are a blast ring, not a body.
    Chasers wander (state) inside their zone: checked as their zone box."""
    t0 = time.perf_counter()
    seen_packs = 0
    for module, li in _levels():
        g = _game(module, li)
        tracks, boxes = [], []
        for e in g.enemies:
            if e["type"] == "chase":
                boxes.append(_zone_box(e))
                continue
            tr = _track(g, e)
            if tr is None:
                continue
            if e["type"] == "pack":
                seen_packs += 1
                for snap in tr:
                    for i in range(len(snap)):
                        for j in range(i + 1, len(snap)):
                            assert math.dist(snap[i], snap[j]) >= 2 * ENEMY_R, (module.__name__, li, snap)
            pts = [p for snap in tr for p in snap]
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            tracks.append((e, pts, (min(xs), min(ys), max(xs), max(ys))))
        lim = 1.5 * ENEMY_R
        for i, (ea, pa, ba) in enumerate(tracks):
            for eb, pb, bb in tracks[i + 1:]:
                if ba[0] - lim > bb[2] or bb[0] - lim > ba[2] or ba[1] - lim > bb[3] or bb[1] - lim > ba[3]:
                    continue
                key = (li, tuple(map(tuple, ea.get("path", []))), tuple(map(tuple, eb.get("path", []))))
                if module is sugar and (key in SHROOM_MEETINGS or (key[0], key[2], key[1]) in SHROOM_MEETINGS):
                    continue
                d = min(math.dist(p, q) for p in pa for q in pb)
                assert d >= lim, (module.__name__, li, ea, eb, d)
            for b in boxes:
                assert min(_to_box(x, y, b) for x, y in pa) >= lim, (module.__name__, li, ea, b)
    assert seen_packs >= 10  # Ice has goblin packs on most levels
    took_s = time.perf_counter() - t0  # tech I5
    if took_s > 2.0:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: escape packs s {took_s} over its 2.0 budget (cto I2b)")
    assert took_s < 4.0


def _pack(path, n=3, gap=0.9, speed=1.0):
    g = _game(ice, 1)
    e = {"type": "pack", "path": path, "n": n, "gap": gap, "speed": speed, "what": "a goblin", "ph": 0.0}
    g.enemies = [e]
    return g, e


def test_the_file_turns_as_a_group_and_the_last_goblin_leads_back():
    g, e = _pack([[2, 2], [10, 2]])  # 8 tiles
    v, gap = 70.0, 0.9 * T
    span = 8 * T - 2 * gap
    pause_t = TURN_PAUSE
    g.t = (span - 1) / v  # just before the far end, walking +x: goblin 0 in front
    g._enemy_pos(e)
    xs = [x for x, _ in e["pts"]]
    assert xs[0] > xs[1] > xs[2] and all(f == pytest.approx(0.0) for f in e["face"])
    g.t = span / v + pause_t / 2  # at the far end: all stopped, all facing back, front goblin on the path's end
    g._enemy_pos(e)
    xs = [x for x, _ in e["pts"]]
    assert xs[0] == pytest.approx(10.5 * T) and xs[0] - xs[2] == pytest.approx(2 * gap)
    assert all(abs(abs(f) - math.pi) < 1e-9 for f in e["face"])
    g.t = span / v + pause_t + 10 / v  # walking back: same order on the path, goblin 2 now leads (smallest x)
    g._enemy_pos(e)
    xs2 = [x for x, _ in e["pts"]]
    assert xs2[0] > xs2[1] > xs2[2] and all(b < a for a, b in zip(xs, xs2))
    assert all(x2 - x1 == pytest.approx(gap) for x1, x2 in zip(xs2[1:], xs2))  # still gap apart
    g.t = 2 * (span / v + pause_t) - pause_t / 2  # back at the start: the rear goblin on the path's start
    g._enemy_pos(e)
    assert e["pts"][2][0] == pytest.approx(2.5 * T)


def test_a_short_path_gets_fewer_goblins():
    assert escape.EscapeGame.pack_size({"n": 3, "gap": 0.9}, 4 * T) == 3  # 57.6 + 64 <= 128
    assert escape.EscapeGame.pack_size({"n": 3, "gap": 0.9}, 3 * T) == 2
    assert escape.EscapeGame.pack_size({"n": 3, "gap": 0.9}, 2 * T) == 1
    g, e = _pack([[2, 2], [5, 2]])
    g._enemy_pos(e)
    assert len(e["pts"]) == len(e["face"]) == 2


def test_wolves_pace_exactly_as_before():
    """A wolf is a file of one: same formula as the ping-pong walk (L2-L6 difficulty unchanged)."""
    g = _game(ice, 1)
    wolves = [e for e in g.enemies if e["type"] == "patrol"]
    assert wolves
    for e in wolves:
        sp = e.get("speed", 1.0) * g.enemy_mult
        total, pause = g._length(e["path"]), 70 * sp * TURN_PAUSE
        for k in range(40):
            g.t = k * 0.173
            g._enemy_pos(e)
            x, y, f = escape.EscapeGame._along(e["path"], g.t * 70 * sp + e["ph"] * (total + pause) * 2, pause)
            assert e["pts"] == [(x, y)] and (e["x"], e["y"]) == (x, y) and e["face"] == [f]
