"""Of Fire and Fang step 32: standing targets (docs/arcade/of-fire-and-fang.md "Numbers (ST)", docs/tech ST-R1 to R16)."""
import json
import math

import pytest

from arcade.games import fang
from arcade.games import fang_targets as ft
from arcade.tests.fang_leaks import WATCHER, assert_vampire_blind
from arcade.tests.test_fang_village import game, unit

H, V = fang.HUMANS, fang.VAMPIRES
DT = 0.05


def want(g, k, n, pid="h0"):
    """The act, on a tick of its own second (the orders' limiter)."""
    g._follow_t.pop(pid, None)
    g.command(pid, {"t": "target", "k": k, "n": n})


def fall(g, pid):
    u = unit(g, pid)
    g.kill(u.uid)
    assert not u.alive
    return u


# ------------------------------------------------------------------------------------------- the act (ST-R1, R13)
@pytest.mark.parametrize("humans,cap", [(1, 20), (3, 36), (6, 60)])
def test_the_most_and_the_steps(humans, cap):
    """Done means 1: clamped to the most, a number between two steps goes down, 0 and less is off."""
    g = game(humans=humans, vampires=humans)
    assert g.vcap == cap and g.targets == {} == g.target_by
    most = {ft.LIGHTS: 1, **dict.fromkeys((ft.BOW, ft.SWORD, ft.AXE, ft.PIKE, ft.SIZE), cap),
            **dict.fromkeys((ft.FOOD, ft.WATER, ft.WOOD), 400), ft.STONE: 200}
    for k, n in most.items():
        for ask, got in ((10 ** 9, n), (n + 1, n), (n, n), (-3, None), (1, 1 if ft.STEP[k] == 1 else None)):
            want(g, k, ask)
            assert g.targets.get(k) == got, (k, ask)
    for ask, got in ((59, 40), (60, 60), (19, None)):
        want(g, ft.WOOD, ask)
        assert g.targets.get(ft.WOOD) == got
    want(g, ft.STONE, 25)
    assert g.targets[ft.STONE] == 20


@pytest.mark.parametrize("k,n", [(True, 4), (1, True), (1, 4.0), ("1", 4), (1, "4"), (None, 4), (1, None), (10, 4), (-1, 4), ([1], 4)])
def test_a_malformed_act_changes_nothing(k, n):
    g = game()
    g.fx = []
    want(g, k, n)
    assert g.targets == {} == g.target_by and g.fx == []


def test_only_a_person_of_the_village_sets_one():
    g = game(humans=1)
    want(g, ft.WOOD, 100, "v0")
    want(g, ft.WOOD, 100, WATCHER)
    g.bots.add("h0")
    want(g, ft.WOOD, 100)
    assert g.targets == {}
    g.bots.discard("h0")
    want(g, ft.WOOD, 100)
    assert g.targets == {ft.WOOD: 100} and g.target_by == {ft.WOOD: "h0"}


def test_it_shares_the_limit_of_4_orders_a_second():
    g = game()
    for i in range(6):
        g.command("h0", {"t": "target", "k": ft.WOOD, "n": 20 * (i + 1)})
    assert g.targets == {ft.WOOD: 80}
    g.t += 1.01
    g.command("h0", {"t": "target", "k": ft.WOOD, "n": 200})
    assert g.targets == {ft.WOOD: 200}


def test_a_fallen_player_may_set_one_and_do_nothing_else():
    g = game(humans=2)
    fall(g, "h0")
    want(g, ft.BOW, 5)
    assert g.targets == {ft.BOW: 5}
    was = (dict(g.res), set(g.buildings), {u.uid: (u.job, u.leader, u.by_hand) for u in g.units.values()})
    me, w = unit(g, "h0"), next(u for u in g.units.values() if u.kind == fang.VILLAGER)
    w.x, w.y = me.x + 2, me.y
    for m in ({"t": "move", "dx": 1, "dy": 0}, {"t": "place", "k": "wall", "x": me.x + 6, "y": me.y, "f": 0}, {"t": "settler"},
              {"t": "order", "o": "follow"}, {"t": "cmd", "v": [w.uid], "c": "plan"}, {"t": "follow", "v": [w.uid]}):
        g._follow_t.clear()
        g.command("h0", m)
    assert was == (dict(g.res), set(g.buildings), {u.uid: (u.job, u.leader, u.by_hand) for u in g.units.values()})
    assert (me.mx, me.my) == (0, 0)


def test_the_last_number_the_server_gets_stands():
    g = game(humans=2)
    want(g, ft.SWORD, 9, "h0")
    want(g, ft.SWORD, 7, "h1")
    assert g.targets == {ft.SWORD: 7} and g.target_by == {ft.SWORD: "h1"}
    want(g, ft.SWORD, 7, "h0")  # the same number again: not theirs now
    assert g.target_by == {ft.SWORD: "h1"}
    g.set_connected("h1", False)
    g.step(DT)
    assert g.targets == {ft.SWORD: 7}


# ------------------------------------------------------------------------------------------- `tg` (ST-R11)
def views(g, pid, ticks):
    out = []
    for _ in range(ticks):
        g.step(DT)
        if g.tick_no % g.SEND_EVERY == 0:
            out.append((g.tick_no, g.view(pid)))
    return out


def test_the_first_view_of_every_connection_has_it_also_when_no_target_is_on():
    g = game(humans=2)
    assert g.view("h0")["tg"] == [] == g.view("h1")["tg"]
    g.tick_no = 30
    assert "tg" not in g.view("h0")
    g.set_connected("h0", True)  # a rejoin, or a second tab
    assert g.view("h0")["tg"] == [] and "tg" not in g.view("h0") and "tg" not in g.view("h1")


def test_it_comes_every_4_seconds():
    g = game(humans=1)
    views(g, "h0", 4)
    at = [t for t, v in views(g, "h0", 320) if "tg" in v]
    assert len(at) == 4 and {b - a for a, b in zip(at, at[1:])} == {80}


def test_a_change_is_in_the_next_view_and_at_most_once_a_second():
    g = game(humans=1)
    views(g, "h0", 90)
    want(g, ft.WOOD, 200)
    ((_, v),) = views(g, "h0", 2)
    assert v["tg"][:2] == [ft.WOOD, 200]
    seen = []
    for i in range(40):  # a new number ten times a second for 2 s
        want(g, ft.WOOD, 220 + 20 * (i % 3))
        seen += [v["tg"] for _, v in views(g, "h0", 1) if "tg" in v]
    assert len(seen) <= 4
    want(g, ft.WOOD, 0)
    assert [v["tg"] for _, v in views(g, "h0", 22) if "tg" in v][-1] == []


def test_flat_and_in_the_order_of_the_kinds():
    g = game()
    for k, n in ((ft.SIZE, 12), (ft.LIGHTS, 1), (ft.STONE, 30)):
        want(g, k, n)
    g._tg_first.add("h0")
    tg = g.view("h0")["tg"]
    assert tg[0::3] == [ft.LIGHTS, ft.STONE, ft.SIZE] and tg[1::3] == [1, 30, 12] and all(type(c) is int for c in tg)


# ------------------------------------------------------------------------------------------- nobody else's (ST-R10)
def setting(*acts):
    def go(g):
        for k, n in acts:
            want(g, k, n)
    return go


@pytest.mark.parametrize("a,b", [((), ((ft.WOOD, 100),)), (((ft.WOOD, 100),), ((ft.WOOD, 40),)),
                                 (((ft.LIGHTS, 1),), ())], ids=["none", "another", "lights"])
def test_no_vampire_or_watcher_gets_any_of_it(a, b):
    def quiet(g, acts):  # what the village does for a target is on the map for whoever sees it: here it does nothing
        g._targets_tick = lambda: None
        setting(*acts)(g)
    x, y = assert_vampire_blind(lambda g: quiet(g, a), lambda g: quiet(g, b), humans=2, ticks=100)
    assert x.targets != y.targets


def test_not_even_after_the_end_or_in_a_village_of_bots():
    g = game(humans=1)
    want(g, ft.WOOD, 100)
    for end in (None, {"side": H}):
        g.result = end
        for pid in ("v0", WATCHER):
            g._tg_first.add(pid)
            for g.tick_no in range(80):
                assert "tg" not in g.view(pid)
            assert "tg" not in json.dumps(sorted(g.static(pid)))


def test_the_vampires_side_reads_nothing_of_it():
    import inspect
    import re

    from arcade.games import fang_botnight, fang_creatures, fang_maps, fang_night, fang_sabotage, fang_sunrules, fang_vampire, fang_visit
    for m in (fang_vampire, fang_night, fang_visit, fang_sabotage, fang_sunrules, fang_creatures, fang_botnight, fang_maps):
        assert not re.search(r"fang_targets|target_(act|by|code|view)|\.targets\b|\btg(set|wait)\b|\.aim\b", inspect.getsource(m)), m.__name__
