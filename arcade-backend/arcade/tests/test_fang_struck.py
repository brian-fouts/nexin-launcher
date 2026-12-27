"""Of Fire and Fang, step 38: struck by day, a vampire bot acts ("Numbers (LS)" item 6, docs/arcade/of-fire-and-fang.md)."""
import math

import pytest

from arcade.games import fang, fang_botday as bd, fang_vampire as fvp
from arcade.tests.test_fang_botplan import side, stranded


def struck(blood=63.0, hero=42.0, off=1.4, a=135.0):
    """Seed 18's end: an L3 bot in the shade, its nest burnt, a hero `off` m from it in the same shade."""
    g, v = stranded(blood, t=775.0)
    g.burnt[v.nest[:2]] = math.inf
    h = side(g, fang.HUMANS)[0]
    h.hp = hero
    h.x, h.y = v.x + off * math.cos(math.radians(a)), v.y + off * math.sin(math.radians(a))
    g._bot = lambda u, dt, bot=g._bot: bot(u, dt) if u is v else None  # the hero stands where the test puts him
    g.step(0.05)
    assert g.phase == "day" and g.shaded(v.x, v.y) and g.shaded(h.x, h.y) and v.target is None
    return g, v, h


def soldiers(g, v, n, r=5.0):
    """n soldiers r m from v, on the hero's side of it."""
    out = []
    for i in range(n):
        a = math.radians(115 + 20 * i)
        s = g._unit(fang.SOLDIER, fang.HUMANS, v.x + r * math.cos(a), v.y + r * math.sin(a), 60, 3.0)
        s.w = "sword"
        s.job, s.ordered_t = ("hold", s.x, s.y), 1e9
        out.append(s)
    return out


def until(g, seconds, what):
    t0 = g.t
    while g.t - t0 < seconds:
        g.step(0.05)
        if what():
            return round(g.t - t0, 2)
    return None


def test_struck_in_its_shade_with_its_nest_burnt_it_strikes_back_and_wins():
    g, v, h = struck()
    g.hurt(v, 8.0, h)
    assert until(g, 0.5, lambda: v.target == h.uid)
    blows = 1
    while h.alive and blows < 9:
        until(g, 1.0, lambda: not h.alive)
        if h.alive:
            g.hurt(v, 8.0, h)  # his blow a second: the two-blow break-off doesn't count here
            blows += 1
            assert v.target == h.uid or v.hp < 63 * 0.5, (blows, v.target)
    assert not h.alive and v.alive and v.hp >= 63 - 8 * 4


def test_with_three_soldiers_near_it_runs_to_shade_far_from_all_of_them():
    g, v, h = struck()
    men = soldiers(g, v, 3)
    g.step(0.05)
    g.hurt(v, 8.0, h)
    x, y = v.x, v.y
    assert until(g, 0.5, lambda: v.retreat is not None and v.target is None)
    end = v.retreat[-1]
    assert g.shaded(*end) and not g.burnt_at(*end)
    assert all(math.hypot(o.x - end[0], o.y - end[1]) >= fvp.FLEE_CLEAR for o in [h] + men)
    hp = v.hp
    assert until(g, 10.0, lambda: v.retreat is None)
    assert math.hypot(v.x - end[0], v.y - end[1]) < 1.0 and math.hypot(v.x - x, v.y - y) > 4.0
    assert v.hp >= hp * bd.HOP_BLOOD
    ran = v.run_t
    until(g, 5.0, lambda: False)
    assert v.run_t == ran and math.hypot(v.x - end[0], v.y - end[1]) < 1.5  # nobody followed: there it waits


def test_with_no_shade_to_run_to_it_strikes_back_although_it_cannot_win():
    g, v, h = struck()
    soldiers(g, v, 3)
    g._run_to_shade = lambda u, humans: None
    g.step(0.05)
    g.hurt(v, 8.0, h)
    assert until(g, 0.5, lambda: v.target == h.uid)
    hp = h.hp
    assert until(g, 2.0, lambda: h.hp < hp)


def test_an_arrow_with_nobody_near_and_nowhere_to_run_leaves_it_where_it_is():
    g, v, h = struck(off=7.0, a=100.0)
    g._run_to_shade = lambda u, humans: None
    x, y = v.x, v.y
    g.hurt(v, 6.0, h, ranged=True)
    until(g, 3.0, lambda: False)
    assert v.target is None and math.hypot(v.x - x, v.y - y) < 0.2


def test_struck_on_its_run_it_answers_again():
    g, v, h = struck()
    soldiers(g, v, 3)
    g.step(0.05)
    g.hurt(v, 8.0, h)
    assert until(g, 0.5, lambda: v.retreat is not None)
    first = v.run_t
    until(g, 0.4, lambda: False)
    g.hurt(v, 6.0, h, ranged=True)
    assert until(g, 0.5, lambda: v.run_t > first or v.target is not None)


def test_the_sum_takes_his_health_as_the_bot_sees_it_and_everyone_armed_within_8_m():
    g, v, h = struck(hero=80.0)
    assert fvp.STRIKE_S == 1.0 and g.blow_dmg(v, h) == 19
    for blood, wins in ((60.0, True), (59.0, False)):  # 5 blows x hero 8 x 1.5
        v.hp = blood
        assert g.wins_by_day(v, h, [h]) is wins, blood
    s = soldiers(g, v, 1, r=7.9)[0]
    v.hp = 104.0
    assert not g.wins_by_day(v, h, [h, s])  # 5 x (8 + 6) x 1.5 = 105
    s.x += 3 * (s.x - v.x)
    assert g.wins_by_day(v, h, [h, s])


@pytest.mark.parametrize("kind", [fang.HERO, fang.SOLDIER, fang.VILLAGER])
def test_from_a_day_hide_it_strikes_workers_only(kind):
    g, v, h = struck(blood=105.0, off=1.3)
    if kind != fang.HERO:
        x, y = h.x, h.y
        h.x, h.y = g._walkable(g.play[2] - 4, g.play[1] + 4)
        h = g._unit(kind, fang.HUMANS, x, y, 25, 3.0)
    g._sight()
    v.target = None
    g._hide_strike(v, [h])
    assert v.target == (h.uid if kind == fang.VILLAGER else None)


def test_asleep_or_awake_in_its_unburnt_nest_it_does_as_built():
    g, v, h = struck()
    g.burnt.clear()
    v.nest = (v.x, v.y, "spot")
    v.state = fvp.SLEEPING
    g.hurt(v, 8.0, h)
    assert v.target == h.uid and not g.day_answer(v, [h])  # `on_hurt`: it wakes and fights inside its nest


def test_a_players_vampire_is_never_answered_for():
    g, v, h = struck()
    g.bots = {p for p in g.bots if p != v.pid} if isinstance(g.bots, (set, frozenset)) else \
        {p: b for p, b in g.bots.items() if p != v.pid}
    g.hurt(v, 8.0, h)
    x, y = v.x, v.y
    until(g, 2.0, lambda: False)
    assert v.target is None and v.retreat is None and (v.x, v.y) == (x, y)
