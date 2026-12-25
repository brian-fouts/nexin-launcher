"""Chonk Sticks feedback e35ee13e step 3 (CTO C1e; step 2 brief docs/tech/chonk-fb-e35ee13e-economy.md Done 1): the
hook countdown runs only while the chonk has no hook in play. When the hook is home, by any way it can end, the
countdown is cooldown_after(seconds it was out) = min(2.6, max(1.0, 3.3 - out)). One test per way a hook ends."""
import math
import random

import pytest

from arcade.games import chonk as ch
from arcade.tests.chonk_checks import carriers_ok

DT = 1 / 30
TICK = DT + 1e-9
LANE = ch.MID + 150


def game(seed=3, n=2):
    g = ch.Game({"kill_limit": 99}, random.Random(seed))
    for i in range(n):
        g.add_player("abcdef"[i], "ABCDEF"[i])
    g.begin()
    for c in g.chonks.values():
        c.shield = 0.0
    g.snack, g.snack_timer = None, 1e9
    return g


def teams(g):
    return ([c for c in g.chonks.values() if c.team == 0], [c for c in g.chonks.values() if c.team == 1])


def mine(g, c):
    return [h for h in g.hooks if h["o"] == c.pid]


def throw(g, c, ax, ay):
    c.cd = 0.0
    g.command(c.pid, {"ax": ax, "ay": ay, "act": "hook"})
    g.step(DT)
    assert mine(g, c) and c.hook_t0 is not None
    return c.hook_t0


def until_home(g, c, t0, max_ticks=1200, each=None):
    """Steps until c has no hook in play; while it is out the countdown never moves. Returns the seconds it was out;
    checks the countdown then is cooldown_after(out) and that it runs from the next tick."""
    for _ in range(max_ticks):
        cd = c.cd
        g.step(DT)
        carriers_ok(g)
        if each:
            each()
        if not mine(g, c):
            out = g.t - t0
            assert c.hook_t0 is None
            assert c.cd == pytest.approx(ch.cooldown_after(out))
            assert ch.HOOK_CD <= c.cd <= ch.HOOK_CD_MAX
            cd0 = c.cd
            g.step(DT)
            assert c.cd == pytest.approx(cd0 - DT)  # the countdown starts at the return
            return out
        assert c.cd == cd  # no countdown while the hook is out
    raise AssertionError("hook never came home")


def lone(g):
    """A on the left bank, its enemy B far in the bottom-right corner: a throw along y 60 misses everything."""
    (a,), (b,) = teams(g)
    a.x, a.y = 100.0, 60.0
    b.x, b.y = ch.W - 40.0, ch.H - 40.0
    return a, b


def test_l0_s0_miss_lands_ready_after_one_second():
    g = game()
    a, _ = lone(g)
    t0 = throw(g, a, ch.W, 60.0)
    out = until_home(g, a, t0)
    assert out == pytest.approx(ch.round_trip(ch.HOOK_RANGE, ch.HOOK_SPEED), abs=2 * DT)  # 3.27 s
    assert ch.cooldown_after(out) == ch.HOOK_CD == 1.0


def test_s10_miss_counts_down_the_rest_of_the_cycle():
    g = game()
    a, _ = lone(g)
    a.up["hook_speed"] = 10
    t0 = throw(g, a, ch.W, 60.0)
    out = until_home(g, a, t0)
    assert out == pytest.approx(ch.round_trip(ch.HOOK_RANGE, ch.hook_speed_at(10)), abs=2 * DT)  # 1.51 s
    cd = ch.cooldown_after(out)
    assert cd == pytest.approx(ch.HOOK_CYCLE - out) and cd == pytest.approx(1.79, abs=DT)


def test_a_fast_short_trip_never_waits_more_than_2_6():
    assert ch.cooldown_after(0.0) == ch.HOOK_CD_MAX == 2.6
    g = game()
    (a,), (b,) = teams(g)
    a.up["hook_speed"] = 20
    a.x, a.y, b.x, b.y = ch.RIVER_L - 60, 150.0, ch.RIVER_L + 40, 150.0  # a short, fast catch: home in a blink
    t0 = throw(g, a, b.x, b.y)
    out = until_home(g, a, t0)
    assert out < 0.7 and a.cd + DT == pytest.approx(ch.HOOK_CD_MAX)  # (one tick of countdown since)


def test_a_drag_lands_then_counts_down():
    g = game()
    (a,), (b,) = teams(g)
    a.x, a.y, b.x, b.y = ch.RIVER_L - 60, 150.0, ch.RIVER_L + 300, 150.0
    t0 = throw(g, a, b.x, b.y)
    out = until_home(g, a, t0)
    assert b.alive and b.dragged_by is None and ch.HOOK_CD <= a.cd <= ch.HOOK_CD_MAX and out > 0


def test_a_snack_return_counts_down_from_home():
    g = game()
    a, _ = lone(g)
    g.snacks = [{"x": 400.0, "y": 60.0, "kind": "speed"}]
    t0 = throw(g, a, ch.W, 60.0)
    until_home(g, a, t0)
    assert not g.snacks


def meet_setup(g):
    (a,), (b,) = teams(g)
    a.x, a.y, b.x, b.y = LANE, 590.0, LANE, 300.0
    h1 = {"id": 1, "o": a.pid, "x": b.x, "y": b.y, "vx": 0.0, "vy": 1.0, "out": 0.0, "range": a.hook_range,
          "sp": a.hook_speed, "r": a.hook_r, "back": True, "cargo": b.pid, "bounced": False, "dbl": False}
    b.dragged_by = a.pid
    h2 = {"id": 2, "o": b.pid, "x": LANE + 10, "y": a.y - a.r - b.hook_r - 8, "vx": 0.0, "vy": 1.0, "out": 0.0,
          "range": b.hook_range, "sp": b.hook_speed, "r": b.hook_r, "back": False, "cargo": None, "bounced": False,
          "dbl": False}
    g.hooks = [h1, h2]
    a.cd = b.cd = ch.HOOK_CD_MAX
    return a, b


def test_the_mutual_meet_starts_both_countdowns_the_same_tick():
    g = game()
    a, b = meet_setup(g)
    ta, tb = g.t - 2.5, g.t - 0.2  # A's hook out long ago, B's just thrown
    a.hook_t0, b.hook_t0 = ta, tb
    paired = False
    for _ in range(300):
        g.step(DT)
        carriers_ok(g)
        if not g.hooks:
            break
        paired = paired or any(h.get("pair") for h in g.hooks)
        assert a.cd == b.cd == ch.HOOK_CD_MAX  # both out (paired): nothing counts down
    assert paired and not g.hooks and a.hook_t0 is None and b.hook_t0 is None
    assert a.cd == pytest.approx(ch.cooldown_after(g.t - ta))
    assert b.cd == pytest.approx(ch.cooldown_after(g.t - tb))
    assert a.cd < b.cd  # each from its own time out: the longer trip waits less
    ca, cb = a.cd, b.cd
    g.step(DT)
    assert a.cd == pytest.approx(ca - DT) and b.cd == pytest.approx(cb - DT)


def test_headshot_hold_then_empty_return():
    g = game(n=4)
    (a, c), (b, d) = teams(g)
    b.x, b.y = LANE, 300.0
    a.x, a.y = LANE, 590.0
    c.x, c.y = LANE + 300, 500.0
    d.x, d.y = ch.W - 40.0, 40.0
    h1 = {"id": 1, "o": a.pid, "x": b.x, "y": b.y, "vx": 0.0, "vy": 1.0, "out": 0.0, "range": a.hook_range,
          "sp": a.hook_speed, "r": a.hook_r, "back": True, "cargo": b.pid, "bounced": False, "dbl": False}
    b.dragged_by = a.pid
    h2 = {"id": 2, "o": c.pid, "x": b.x, "y": b.y + b.r + c.hook_r + 12, "vx": 0.0, "vy": -1.0, "out": 0.0,
          "range": c.hook_range, "sp": c.hook_speed, "r": c.hook_r, "back": False, "cargo": None, "bounced": False,
          "dbl": False}
    g.hooks = [h2, h1]  # A's hook holds at the victim for a tick
    a.cd, a.hook_t0 = ch.HOOK_CD_MAX, g.t
    held = []
    until_home(g, a, a.hook_t0, each=lambda: held.append(any(h.get("hold") for h in g.hooks)))
    assert not b.alive and c.hook_t0 is None


def test_wall_cut_straight_return():
    g = game()
    a, _ = lone(g)
    t0 = throw(g, a, ch.W, 60.0)
    for _ in range(12):
        g.step(DT)
    h = mine(g, a)[0]
    mx = (a.x + h["x"]) / 2
    assert g._add_fx({"k": "wall", "tm": 1, "o": None, "x": mx, "y": 60.0, "rect": (mx - 12, 0.0, 24, 120),
                      "hits": 99, "t": 60.0})
    assert h.get("st")  # cut: flies straight home
    until_home(g, a, t0)


def test_thrower_death_releases_and_counts_down():
    g = game()
    a, b = lone(g)
    t0 = throw(g, a, ch.W, 60.0)
    for _ in range(10):
        g.step(DT)
    g._credit(b, a, "hook")
    g.step(DT)
    assert not mine(g, a) and a.hook_t0 is None
    assert a.cd == pytest.approx(ch.cooldown_after(g.t - t0))


def test_hud_view_sends_the_countdown_and_the_hook_row_while_out():
    """C2e: no new field. While out the view has my hook in `hooks` (o = me: the HUD's "out"); when home, `me.cd`
    is the countdown."""
    g = game()
    a, _ = lone(g)
    throw(g, a, ch.W, 60.0)
    v = g.view(a.pid)
    assert any(h["o"] == a.pid for h in v["hooks"])
    while mine(g, a):
        g.step(DT)
    v = g.view(a.pid)
    assert not any(h["o"] == a.pid for h in v["hooks"]) and v["me"]["cd"] == round(a.cd, 1) == 1.0
    assert math.isfinite(v["me"]["cd"])

