"""Of Fire and Fang, two rules against deaths by day beside a person ("Numbers (VB4)", "After the last count")."""
import math

import pytest

from arcade.games import fang, fang_botday as bd
from arcade.tests.test_fang_struck import struck, until


def hides(vampires=2, seats=None, beside=True):
    """Bots in shade by day, each a worker 1.3 m off in the same shade."""
    g, v, h = struck(blood=105.0, off=1.3)
    g.beside_person = lambda: beside
    x, y = h.x, h.y
    h.x, h.y = g._walkable(g.play[2] - 4, g.play[1] + 4)
    vs = [v]
    while len(vs) < vampires:
        o = g._unit(fang.VAMPIRE, fang.VAMPIRES, v.x, v.y, v.max, 4.5)
        o.pid, o.hp, o.level, o.nest = f"bot-x{len(vs)}", v.hp, v.level, v.nest
        g.bots.add(o.pid) if isinstance(g.bots, set) else g.bots.__setitem__(o.pid, True)
        g.by_pid[o.pid] = o.uid
        vs.append(o)
    ws = [g._unit(fang.VILLAGER, fang.HUMANS, x, y, 25, 3.0) for _ in vs]
    g.vseats, g.day = seats or vampires, bd.HIDE_STRIKE_DAY
    g._sight()
    for o in vs:
        o.target = o.hide_prey = None
    return g, vs, ws


@pytest.mark.parametrize("n, beside, most", [(2, True, 1), (4, True, 2), (2, False, 2)])
def test_the_coven_takes_one_worker_a_day_from_its_hides_two_from_four_vampires_up(n, beside, most):
    g, vs, ws = hides(n, beside=beside)
    for v, w in zip(vs, ws):  # a strike under way holds the place
        g._hide_strike(v, [w])
    assert [v.target is not None for v in vs] == [k < most for k in range(n)]
    for v, w in zip(vs, ws):
        if v.target is not None:
            g.kill(w.uid, by=v.uid)
            v.target = None
    assert g.day_prey.get(g.day, 0) == most and g.day_prey_full() is beside
    last, w = vs[-1], next((w for w in ws if w.alive), None)
    if not beside:
        return
    last.hide, last.hide_plan, last.retreat = g.nav.cell_of(last.x, last.y), None, [(0.0, 0.0)]
    assert not g.bot_day_hide(last, [w], 1.0) and last.hide is None and last.retreat is None and last.target is None  # home
    g._hide_strike(last, [w])
    assert last.target is None
    assert not {g.day + 1} & set(g.day_prey)  # tomorrow is free again


@pytest.mark.parametrize("beside, strikes", [(True, False), (False, True)])
def test_no_strike_from_a_day_hide_before_day_4(beside, strikes):
    g, (a, _), (w, _) = hides(beside=beside)
    g.day = bd.HIDE_STRIKE_DAY - 1
    g._hide_strike(a, [w])
    assert (a.target is not None) is strikes


def test_a_strike_that_came_to_nothing_gives_the_place_back():
    g, (a, b), (w, x) = hides()
    g._hide_strike(a, [w])
    g._hide_strike(b, [x])
    assert a.target == w.uid and b.target is None
    a.target = None  # he got away
    g._hide_strike(b, [x])
    assert b.target == x.uid


def test_a_blow_answered_and_a_persons_vampire_take_no_place():
    g, (a, b), (w, x) = hides()
    a.target = w.uid  # `day_answer`, not a hide's strike
    g.kill(w.uid, by=a.uid)
    b.hide_prey = x.uid
    g.bots.discard(b.pid) if isinstance(g.bots, set) else g.bots.pop(b.pid)
    g.kill(x.uid, by=b.uid)
    assert g.day_prey == {} and not g.day_prey_full()


# ------------------------------------------------------------------------------------------- b. bears and boars
def meeting(sub="bear", beside=True, kind=fang.VILLAGER):
    g, v, h = struck()
    g.beside_person = lambda: beside
    x, y = h.x, h.y
    h.x, h.y = g._walkable(g.play[2] - 4, g.play[1] + 4)
    v.x, v.y = g._walkable(g.play[0] + 4, g.play[3] - 4)
    c = g.units[g.spawn(fang.CREATURE, fang.VAMPIRES, x, y, owner=v.pid, sub=sub).uid]
    w = g._unit(kind, fang.HUMANS, x + 1.0, y, 40, 3.0)
    if kind == fang.SOLDIER:
        w.w = "sword"
    c.target = None
    g._sight()
    assert g.phase == "day" and g.sees(w, c)
    return g, c, w, h


@pytest.mark.parametrize("sub", ["bear", "boar"])
def test_by_day_neither_a_worker_nor_a_held_beast_beside_him_starts_a_fight(sub):
    g, c, w, h = meeting(sub)
    g._bot = lambda u, dt: None
    assert until(g, 6.0, lambda: w.target is not None or c.target is not None) is None and w.hp == 40


def test_a_beast_with_a_target_is_struck():
    g, c, w, h = meeting()
    c.target = h.uid
    g._villager_melee(w)
    assert w.target == c.uid


@pytest.mark.parametrize("how", ["all-bot", "soldier", "wolf", "night", "led by a person"])
def test_everything_else_stays_as_built(how):
    g, c, w, h = meeting(sub="wolf" if how == "wolf" else "bear", beside=how != "all-bot", kind=fang.SOLDIER if how == "soldier" else fang.VILLAGER)
    if how == "night":
        g.night = lambda: True
    if how == "led by a person":
        w.leader = h.uid
        g.bots = type(g.bots)(p for p in g.bots if p != h.pid) if not isinstance(g.bots, dict) else {p: b for p, b in g.bots.items() if p != h.pid}
        assert h.pid is not None
    g._villager_melee(w)
    assert w.target == c.uid
    if how == "led by a person":
        w.target = None
        g.bots = {h.pid}  # a bot's follower doesn't
        g._villager_melee(w)
        assert w.target is None
