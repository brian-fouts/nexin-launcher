"""Of Fire and Fang step 32: standing targets (docs/arcade/of-fire-and-fang.md "Numbers (ST)", docs/tech ST-R1 to R16)."""
import itertools
import json
import math
import random
import statistics
import time

import pytest

from arcade.games import fang, fang_maps
from arcade.games import fang_targets as ft
from arcade.games import fang_village as fv
from arcade.tests.fang_leaks import WATCHER, assert_vampire_blind
from arcade.tests.test_fang_village import game, unit
from arcade.tests.timing import perf_scale, tickwise_min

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


# ------------------------------------------------------------------------------------------- the pass (ST-R4 to R9)
def folk(g, kind=None):
    return [v for v in g._townspeople() if kind is None or v.kind == kind]


def village(humans=1, **res):
    """A quiet morning: a person's village, everybody at the starting work, `res` in stock (else plenty)."""
    g = game(humans=humans, vampires=humans)
    for c in [u for u in g.units.values() if u.side == fang.WILD and u.kind == fang.CREATURE]:
        g.units.pop(c.uid)
    g.t = 20.0
    g.step(DT)
    g.res.update({**dict(food=900, water=900, wood=900, stone=900), **res})
    g.town_round = None
    return g


def one_pass(g, n=1):
    """n passes a second apart, and nothing else of the village moves."""
    for _ in range(n):
        g.t += 1.0
        g._targets_pass()


def later(g, s):
    g.t += s
    return g


def jobs(g):
    return {v.uid: (v.job, v.kind, v.w, v.aim, v.by_hand) for v in folk(g)}


def by_hand(g, *but):
    for v in folk(g, fang.VILLAGER):
        if v not in but:
            g.give_by_hand("h0", v)


def idle(g, n=1):
    """n workers with nothing to do by the storehouse."""
    out = folk(g, fang.VILLAGER)[:n]
    for v in out:
        v.job = g._by_storehouse(v)
    return out


def night(g, wall=False):
    g.t = g.static()["day_s"] + 20.0
    g.step(DT)
    assert g.phase == "night" and g._dusk is not None


def torch(g):
    return next(b for b in g.buildings.values() if b.kind == "torch")


def lose(g, b):
    """Building b falls and the village sees the gap."""
    g.destroy_building(b.bid)
    del_row(g, b.bid)


def del_row(g, bid):
    row = g.hrows[bid][0]
    g.light_gone(bid, row)
    del g.hrows[bid]
    g.lost_builds.pop(bid, None)
    g.hknown_ver += 1
    g.mend_rebuild()


def test_with_no_target_nobody_moves_and_no_pass_runs():
    g = village()
    for _ in range(100):
        g.step(DT)
    assert g.tg_passes == 0 and not g._tg_on and all(v.aim is None for v in folk(g))


def test_one_pass_a_second_at_its_own_tick_and_after_the_others():
    g = village()
    want(g, ft.WOOD, 100)
    at = []
    for _ in range(200):
        n = g.tg_passes
        g.step(DT)
        if g.tg_passes > n:
            at.append(g.tick_no)
    assert len(at) == 10 and all(t % 20 == ft.PASS_AT for t in at)
    for late, n in ((1, 1), (3, 3), (9, 3)):  # the repairs or the plan did theirs: later, three ticks at most
        g.tick_no, was = 20 * 50 + ft.PASS_AT, g.tg_passes
        for i in range(late + 1):
            g.t += DT
            if i < late:
                g._mend_last = g.t
            g._targets_tick()
            assert g.tg_passes - was == (i >= n), (late, i)
            g.tick_no += 1


@pytest.mark.parametrize("humans,most", [(1, 3), (3, 14), (6, 30)])
def test_soldiers_leave_the_gatherers(humans, most):
    """Done means 6: K at S0 8 / 24 / 48."""
    g = village(humans)
    keep = 2 + math.ceil(g.s0 / 12)
    assert (g.s0, keep) == ({1: 8, 3: 24, 6: 48}[humans], {1: 3, 3: 4, 6: 6}[humans])
    n = len(folk(g, fang.VILLAGER))
    assert n - keep == most
    want(g, ft.PIKE, 60)
    for _ in range(40):
        one_pass(g)
        for uid in list(g._arming):
            v = g.units[uid]
            g._arming.pop(uid)
            v.kind, v.w, v.aim, v.errand, v.job = fang.SOLDIER, "pike", None, False, ("hold", v.x, v.y)
    left = folk(g, fang.VILLAGER)
    assert len(left) == keep and g.target_code[ft.PIKE] == ft.FEW_GATHER
    g.give_by_hand("h0", left[0])  # one given by hand counts among them all the same
    one_pass(g, 3)
    assert len(folk(g, fang.VILLAGER)) == keep


def test_at_most_four_go_in_a_pass_and_four_arm_at_once():
    g = village(3)
    want(g, ft.BOW, 30)
    one_pass(g)
    assert len(g._arming) == 4
    one_pass(g, 3)
    assert len(g._arming) == 4 and g.target_code[ft.BOW] == ft.ON_IT


def test_the_armed_one_stands_by_the_storehouse_and_is_nobodys():
    g = village()
    want(g, ft.SWORD, 1)
    was = dict(g.res)
    one_pass(g)
    (uid,) = g._arming
    v = g.units[uid]
    assert v.aim == ft.SWORD and v.job[0] == "arm" and not v.by_hand and g.res == {**was, "wood": 890, "stone": 895}
    for _ in range(1200):
        g.step(DT)
        if v.kind == fang.SOLDIER:
            break
    assert v.w == "sword" and v.aim is None and not v.by_hand and g.bot_may(v) and v.job[0] == "hold"
    assert g.target_code[ft.SWORD] == ft.MET and not [e for e in g.fx if e["k"] == "arm"]


def work(g, v, k):
    """v gathers k (or hunts), nobody's order."""
    v.job = ("hunt", None, True) if k == "hunt" else ("gather", g._nearest_node(k, v.x, v.y)["i"])
    v.by_hand, v.aim, v.aim_t = 0, None, -1e9


def only(g, *kinds, rest="stone"):
    """The first villagers free at these works, all others told to gather `rest`; the free ones."""
    all_ = folk(g, fang.VILLAGER)
    for v in all_[len(kinds):]:
        work(g, v, rest)
        g.give_by_hand("h0", v)
    for v, k in zip(all_, kinds):
        work(g, v, k)
    return all_[:len(kinds)]


@pytest.mark.parametrize("good,kinds", [("water", ("water", "water")), ("food", ("berries", "hunt"))])
def test_nobody_leaves_tonights_food_and_water(good, kinds):
    """Done means 6: U. By dusk nothing more comes in: a worker the day after can spare stays while the stock doesn't cover
    the next upkeep, and may go when it does."""
    g = village()
    first, other = only(g, *kinds)
    g.give_by_hand("h0", other)
    g.t = g._night_times()[1] - 30.0
    need = fv.upkeep_need(len(folk(g)) + 1)[good]
    want(g, ft.PIKE, 3)
    g.res[good] = need - 15
    one_pass(g, 4)
    assert not g._arming and g.target_code[ft.PIKE] == ft.FEED_FIRST
    g.res[good] = need
    one_pass(g)
    assert list(g._arming) == [first.uid]


# D, every day after: Numbers 3, Done means 15 to 19
def brings(g):
    """What those not armed, building or at a forge bring in a day: (water, food, wood)."""
    n = {}
    for v in folk(g, fang.VILLAGER):
        if v.uid not in g._arming and not v.plan and v.forge is None:
            n[g._work_of(v)] = n.get(g._work_of(v), 0) + 1
    grown = 5 * math.ceil(1.5 * g.s0 / 5)
    return 60 * n.get("water", 0), min(60 * n.get("berries", 0), grown) + min(36 * n.get("hunt", 0), 36 * max(1, g.s0 // 24)), 60 * n.get("wood", 0)


def everybody(g):
    return len(folk(g)) + sum(u.alive for u in g.units.values() if u.side == H and u.pid is not None)


@pytest.mark.parametrize("dark", [False, True], ids=["day", "night"])
@pytest.mark.parametrize("humans,most", [(1, 3), (3, 14), (6, 30)])
def test_soldier_targets_leave_what_a_day_needs(humans, most, dark):
    """Done means 15."""
    g = village(humans, food=400, water=400, wood=400, stone=400)
    n, need, burn = len(folk(g, fang.VILLAGER)), 2 * everybody(g), g.lights_burn()
    assert need == {1: 18, 3: 54, 6: 108}[humans]
    if dark:
        night(g)
        g._in_for_night = lambda p, v: True  # (who is safe there is another test's)
    for k in ft.ARMS:
        want(g, k, 60)
    for _ in range(60):
        g.res.update(food=400, water=400, wood=400, stone=400)
        one_pass(g)
        for uid in list(g._arming):
            v = g.units[uid]
            w = g._arming.pop(uid)[0]
            v.kind, v.w, v.aim, v.errand, v.job = fang.SOLDIER, w, None, False, ("hold", v.x, v.y)
            g.dusk_jobs.pop(uid, None)
        water, food, wood = brings(g)
        assert water >= need and food >= need and wood >= max(60, burn)
    assert n - len(folk(g, fang.VILLAGER)) == most


@pytest.mark.parametrize("stock", [18, 400], ids=["one dawn", "plenty"])
@pytest.mark.parametrize("when", ["day", "recall", "night"])
@pytest.mark.parametrize("last,code", [("water", ft.NO_WATER), ("wood", ft.FEW_GATHER)])
def test_no_target_takes_the_last_one_at_the_water_or_the_wood(last, code, when, stock):
    """Done means 16. A person's order does, at once."""
    g = village(food=stock, water=stock)
    (v,) = only(g, last)
    if when == "recall":
        g.t = g._night_times()[1] - 1.0
        for _ in range(80):
            g.step(DT)
            if g._dusk is not None:
                break
    elif when == "night":
        night(g)
    assert (g._dusk is not None) == (when != "day")
    g._in_for_night = lambda p, v: True
    g.res.update(food=stock, water=stock, wood=900, stone=0)
    want(g, ft.PIKE, 9)
    want(g, ft.STONE, 100)
    if last != "wood":
        g.res["wood"] = 400
        want(g, ft.WOOD, 400)
    one_pass(g, 6)
    assert v.aim is None and not g._arming and g._work_of(v) == last and g.target_code[ft.PIKE] == code
    if when == "day":
        assert g.target_code[ft.STONE] in (ft.ON_IT, ft.MET, code)
    h = unit(g, "h0")
    v.x, v.y = h.x + 1, h.y
    g._follow_t.clear()
    g.command("h0", {"t": "follow", "v": [v.uid]})
    assert v.leader == h.uid


@pytest.mark.parametrize("order", ["plan", "forge"])
def test_who_builds_the_plan_or_works_a_forge_carries_no_water(order):
    """Done means 17: the other one counts as the last, however full the store."""
    g = village()
    a, b = only(g, "water", "water")
    p = g._town_count()
    assert g._keeps(p, a, True) is None
    if order == "plan":
        g.switch_plan(1)
        g.order_plan("h0", [b])
        assert b.plan
    else:
        b.forge, b.mend_base, b.job = 99, b.job, ("forge", 99)
    assert g._work_of(b) == "water"
    p = g._town_count()
    assert g._keeps(p, a, True) == ft.NO_WATER and g._keeps(p, a, False) == ft.NO_WATER
    want(g, ft.PIKE, 9)
    one_pass(g, 4)
    assert a.aim is None and not g._arming


def test_a_full_stock_keeps_the_carriers_a_day_needs():
    """Done means 18: they stay at the water, held by nobody."""
    g = village(6)
    only(g, *["stone"] * 4)
    g.res["water"] = 300
    want(g, ft.WATER, 360)
    one_pass(g)
    a, b = [v for v in folk(g) if v.aim == ft.WATER]
    g.res["water"] = 384
    one_pass(g)
    assert a.aim is None and b.aim is None and g._work_of(a) == g._work_of(b) == "water" and not a.by_hand and not g._tg_fill
    work(g, folk(g, fang.VILLAGER)[9], "water")  # a third one there: now the first is let go as before
    a.aim, a.aim_t = ft.WATER, -1e9
    one_pass(g)
    assert a.aim is None and g._work_of(a) != "water" and g._work_of(b) == "water"


def test_a_lights_target_may_take_the_last_carrier():
    g = village()
    (v,) = only(g, "water")
    lose(g, torch(g))
    want(g, ft.LIGHTS, 1)
    one_pass(g)
    assert v.aim == ft.LIGHTS


def grow(g, stock=400):
    """A village that wants the most people, with so much food and water every second."""
    want(g, ft.SIZE, g.vcap)
    for _ in range(60):
        g.res.update(food=stock, water=stock)
        one_pass(g)
    return g.townsfolk() + g.settlers


def test_an_animal_dead_unseen_changes_no_target_until_a_hunter_looks():
    """cto on rule D: what the targets do and say must not tell of an animal nobody saw die."""
    def world(killed):
        g = village(3)
        for v, k in zip(folk(g, fang.VILLAGER), ["water"] * 3 + ["berries"] * 2 + ["hunt"] * 2 + ["wood"] * 11):
            work(g, v, k)
        for i, floor in enumerate(g.herd_floor):  # one spare animal in all
            for a in g.herds()[i][floor + (i == 0):]:
                g.units.pop(a.uid)
        g._herds = None
        if killed:
            g.units.pop(g.herds()[0][0].uid)
            g._herds = None
        assert g._spare_game() is not killed
        g.res.update(food=400, water=400)
        want(g, ft.SIZE, g.vcap)
        return g

    def told(g):
        return g.targets, g.target_code, g.settlers, g.res, g._herds_left()
    a, b = world(False), world(True)
    for _ in range(12):
        one_pass(a)
        one_pass(b)
        assert told(a) == told(b)
    assert a.settlers and a._herds_left()
    for g in (a, b):
        hunter = next(v for v in folk(g, fang.VILLAGER) if g._work_of(v) == "hunt")
        g._hunt(hunter, DT, 1.0, True)
    assert a._herds_left() and not b._herds_left()
    b.res.update(food=100, water=400)
    n = b.settlers
    one_pass(b, 6)
    assert b.settlers == n and b.target_code[ft.SIZE] == ft.BARREN
    b._dawn()
    assert b._herds_left()


def test_game_that_is_taken_or_by_a_nest_is_still_game():
    g = village(3)
    hunter = next(v for v in folk(g, fang.VILLAGER))
    work(g, hunter, "hunt")
    g._near_nest = lambda x, y: True
    g._hunt(hunter, DT, 1.0, True)
    assert len(hunter.job) == 3 and g._herds_left()


def test_a_village_buys_only_whom_a_day_feeds():
    """Done means 19."""
    g = village(3)
    for v, k in zip(folk(g, fang.VILLAGER), ["water"] * 3 + ["berries"] * 2 + ["hunt"] * 2 + ["wood"] * 11):
        work(g, v, k)
    assert g.vcap == 36 and grow(g) == 35 and g.target_code[ft.SIZE] == ft.BARREN
    g = village(3)
    for v, k in zip(folk(g, fang.VILLAGER), ["water"] * 3 + ["berries"] * 2 + ["hunt"] * 2 + ["wood"] * 11):
        work(g, v, k)
    g._no_game = True
    assert everybody(g) == 27 and grow(g, 200) == 24 and g.target_code[ft.SIZE] == ft.BARREN
    for v in [v for v in folk(g) if g._work_of(v) not in ("water", "berries")][:12]:
        g.units.pop(v.uid)
    assert everybody(g) == 15 and grow(g, 60) == 17  # 20 people: the bushes' 40


# D2, a full store counts: Numbers 3, Done means 20
def small(people, *kinds, game=False, free=False, **res):
    """A 3v3 village of `people`, the heroes too: these works, all others at the stone, all hand-given unless `free`; no
    herds the village knows of."""
    g = village(3, **res)
    extra = everybody(g) - people
    for v in folk(g, fang.VILLAGER)[-extra:] if extra else ():
        g.units.pop(v.uid)
    all_ = folk(g, fang.VILLAGER)
    for v, k in zip(all_, kinds + ("stone",) * len(all_)):
        work(g, v, k)
    g._no_game = not game
    if not free:
        by_hand(g)
    assert everybody(g) == people
    return g


def size(g, more=1):
    want(g, ft.SIZE, g.townsfolk() + g.settlers + more)


def paid(g, **left):
    """The stock that leaves so much of these after the next settler."""
    g.res.update({k: n + fv.settler_price(g.townsfolk() + g.settlers, g.s0)[k] for k, n in left.items()})


def test_a_full_store_buys_a_settler():
    """Seen in play: 23 people and the newcomer need 48, the bushes give 40: 48 + 10 x 8 = 128 food and the price."""
    g = small(23, "berries", "water", "water")
    size(g, 5)
    paid(g, food=127)
    one_pass(g, 4)
    assert g.settlers == 0 and g.target_code[ft.SIZE] == ft.BARREN
    paid(g, food=128)
    one_pass(g, 4)
    assert g.settlers == 1 and g.res["food"] == 128 and g.target_code[ft.SIZE] == ft.BARREN  # anew for each


def test_a_store_of_water_counts_too_and_water_is_said_first():
    g = small(23, "berries", water=400)
    size(g)
    one_pass(g, 4)
    assert g.settlers == 0 and g.target_code[ft.SIZE] == ft.NO_WATER  # 48 a day and nobody at the river
    g.res["food"] = 100
    one_pass(g, 4)
    assert g.target_code[ft.SIZE] == ft.NO_WATER
    g.res["food"] = 900
    paid(g, water=48 + 480 - 1)
    one_pass(g, 2)
    assert g.settlers == 0
    paid(g, water=48 + 480)
    one_pass(g)
    assert g.settlers == 1


def test_hunters_fill_a_day_but_not_the_ten():
    """With herds and hunters the day is fed (D). One hunter too few, and the store has to carry what the bushes lack."""
    g = small(27, "berries", "hunt", "water", "water", game=True, food=100)
    size(g)
    one_pass(g)
    assert g.settlers == 1  # 40 + 36 for 56
    g = small(27, "berries", "hunt", "water", "water", game=True)
    g.settlers = 11  # 38 people and this one: 78 for 76
    size(g)
    paid(g, food=78 + 10 * 38 - 1)
    one_pass(g, 4)
    assert g.settlers == 11 and g.target_code[ft.SIZE] == ft.BARREN
    paid(g, food=78 + 10 * 38)
    one_pass(g)
    assert g.settlers == 12


def test_too_little_food_comes_in_is_what_more_at_the_food_would_mend():
    """Code 13 while bushes and herds could feed them, 14 when they can't; also when the store is short of the next dawn."""
    g = small(23, "water", "water", food=300)  # nobody at the food: 48 + 480
    size(g)
    one_pass(g, 4)
    assert g.target_code[ft.SIZE] == ft.BARREN
    g._no_game = False
    one_pass(g, 4)
    assert g.settlers == 0 and g.target_code[ft.SIZE] == ft.NO_FOOD  # 40 + 36 for 48
    g.res["food"] = 50
    one_pass(g, 4)
    assert g.target_code[ft.SIZE] == ft.NO_FOOD


def test_the_store_shrinks_and_the_buying_stops_by_itself():
    """656 food, no herds, from 20 on: 33 and no more. Then ten days on nobody is hungry, reckoned day by day."""
    g = small(23, "berries", "water", "water", food=656, water=2000)
    assert g.townsfolk() == 20
    want(g, ft.SIZE, 36)
    one_pass(g, 40)
    people = everybody(g) + g.settlers
    assert g.townsfolk() + g.settlers == 33 and people == 36 and g.target_code[ft.SIZE] == ft.BARREN
    food, water = g.res["food"], g.res["water"]
    for _ in range(10):
        food, water = food + 40 - 2 * people, water + 2 * 60 - 2 * people
        assert food >= 0 and water >= 0


@pytest.mark.parametrize("last,why", [("water", ft.NO_WATER), ("berries", ft.BARREN), ("hunt", ft.NO_FOOD)])
def test_the_last_at_the_water_or_the_food_never_goes(last, why):
    """However full the store; two there: with a full store one may."""
    g = village(food=2000, water=2000)
    (v,) = only(g, last)
    g._no_game = last == "berries"
    if last == "hunt":
        g.nodes = [n for n in g.nodes if n["kind"] != "berries"]
    want(g, ft.PIKE, 9)
    want(g, ft.STONE, 200)
    g.res["stone"] = 100
    one_pass(g, 6)
    assert v.aim is None and not g._arming and g._work_of(v) == last
    assert g.target_code[ft.PIKE] == why
    g = village(food=2000, water=2000)
    a, b = only(g, last, last)
    want(g, ft.PIKE, 9)
    one_pass(g, 6)
    assert len(g._arming) == 1 and set(g._arming) <= {a.uid, b.uid}


def test_the_wood_stays_under_the_day_alone():
    g = village(wood=5000)
    (v,) = only(g, "wood")
    want(g, ft.PIKE, 9)
    one_pass(g, 4)
    assert v.aim is None and not g._arming and g.target_code[ft.PIKE] == ft.FEW_GATHER


@pytest.mark.parametrize("food,goes", [(194, True), (193, False)])
def test_a_second_picker_may_leave_a_full_store(food, goes):
    """27 people need 54, one picker brings 40: 54 + 10 x 14 = 194."""
    g = small(27, "berries", "berries", *["water"] * 3, *["wood"] * 3, food=food, free=True)
    a, b = [v for v in folk(g) if g._work_of(v) == "berries"]
    for v in folk(g, fang.VILLAGER):
        if v not in (a, b):
            g.give_by_hand("h0", v)
    assert g._keeps(g._town_count(), a, True) == (None if goes else ft.BARREN)
    want(g, ft.PIKE, 9)
    one_pass(g, 4)
    assert len(g._arming) == goes


@pytest.mark.parametrize("trade,told_code,settlers", [("berries", ft.BARREN, (1, 0)), ("water", ft.NO_WATER, (1, 0)), ("stone", ft.BARREN, (0, 1))])
def test_who_fell_unseen_eats_and_gathers_on_until_they_know(trade, told_code, settlers):
    """ST-R9 for D2, both ways: the store on the edge, where a gatherer less buys nobody and a mouth less buys one. While
    nobody saw it the targets do and say the same as if he lived; once the village knows, they don't."""
    def world(dies):
        g = small(24, "berries", "water", "stone")
        v = next(v for v in folk(g) if g._work_of(v) == trade)
        v.x, v.y = g._walkable(g.m["village"]["x"], g.play[3] - 4)  # far from them all
        size(g)
        paid(g, food=50 + 10 * 10 - (trade == "stone"), water=900 if trade != "water" else 50)  # 25 with the newcomer
        if dies:
            g.kill(v.uid, by=unit(g, "v0").uid)
            assert [f.uid for f in g.away] == [v.uid] and not v.alive
        return g, v

    def told(g):
        return g.settlers, g.target_code, g.res
    (a, _), (b, v), (c, w) = world(False), world(True), world(True)
    c._village_learns(w.uid)
    assert not c.away
    for g in (a, b, c):
        one_pass(g, 4)
    assert told(a) == told(b) and (a.settlers, c.settlers) == settlers
    if trade != "stone":
        assert c.target_code[ft.SIZE] == told_code


# D and what was brought home, and the size target's own help: Numbers 3, Done means 22
def test_meat_brought_home_today_still_counts_when_the_herds_are_at_their_floor():
    """Bushes bare and herds down by second 100: a day's food came in all the same."""
    g = small(23, "berries", "berries", "hunt", "water", "water", food=126, free=True)
    for n in g.nodes:
        if n["kind"] == "berries":
            n["amt"] = 0
    hunter = next(v for v in folk(g) if g._work_of(v) == "hunt")
    b = g.storehouses()[0]
    hunter.carry, (hunter.x, hunter.y) = ("meat", 36), b.door
    was = g.res["food"]
    g._deliver(hunter, True)
    assert g.res["food"] == was + 36 and g.meat_day == 36
    g.res["food"] = 126
    size(g)
    one_pass(g)
    assert g.settlers == 1  # 40 + 36 for 48
    g.res["food"] = 126
    want(g, ft.SIZE, 0)
    for v in folk(g):
        if g._work_of(v) == "stone":
            work(g, v, "wood")
        if g._work_of(v) not in ("berries", "hunt"):
            g.give_by_hand("h0", v)
    g.res["stone"] = 100
    want(g, ft.STONE, 200)
    one_pass(g, 40)
    assert (g._town_count().on["berries"], g._town_count().on["hunt"]) == (1, 1)
    g._dawn()
    assert g.meat_day == 0 and g._herds_left()


def test_the_size_target_sends_one_for_food_then_buys():
    g = small(23, "berries", "water", "water", *["wood"] * 5, food=126, game=True, free=True)
    for v in folk(g):
        if g._work_of(v) == "stone":
            g.give_by_hand("h0", v)
    for n in g.nodes:
        if n["kind"] == "berries":
            n["amt"] = 0
    was = jobs(g)
    size(g, 5)
    one_pass(g)
    (uid,) = [i for i, j in jobs(g).items() if j != was[i]]
    v = g.units[uid]
    assert v.job == ("hunt", None, True) and v.aim is None and not v.by_hand and g.settlers == 0 and g.target_code[ft.SIZE] == ft.ON_IT
    now = jobs(g)
    one_pass(g, 3)
    assert jobs(g) == now and g.settlers == 3


def test_nobody_is_sent_for_food_that_more_hands_do_not_bring():
    """Herds at their floor and no meat home since dawn, the pickers bring all that grows: nothing helps."""
    g = small(23, "berries", "water", "water", *["wood"] * 5, food=126, free=True)
    was = jobs(g)
    size(g)
    one_pass(g, 10 * int(30 * g._f()))
    assert jobs(g) == was and g.settlers == 0 and g.target_code[ft.SIZE] == ft.BARREN


# Seen live 2026-12-27: a person and three bots against one vampire, Fast, bows 11, stone 60, wood 360, then village size 24
def live(*kinds, **res):
    """That village at second 125: 20 people and 3 settlers on their way, these works free, the others told to stand by."""
    g = game(humans=4, vampires=1)
    g.t = 20.0
    g.step(DT)
    g.town_round = None
    for v in folk(g, fang.VILLAGER)[20:]:
        g.units.pop(v.uid)
    for v, k in itertools.zip_longest(folk(g, fang.VILLAGER), kinds):
        if k:
            work(g, v, k)
        else:
            v.job = ("hold", v.x, v.y)
            g.give_by_hand("h0", v)
    g.settlers = 3
    g.res.update({**dict(food=66, water=294, wood=93, stone=37), **res})
    assert g.s0 == 20 and everybody(g) == 24
    return g


def bushes(g, n):
    for b in g.nodes:
        if b["kind"] == "berries":
            b["amt"] = n


def day_left(g, share):
    """The clock where `share` of the day is left."""
    g.t = g._night_times()[1] - share * fang_maps.DAY_S * g._f()


def bare(g):
    bushes(g, 0)
    g._no_game, g.meat_day = True, 36


def hearts(*free, **res):
    """The live village with nobody but `free` to send, 300 water, and size on."""
    g = live(*free, **{"water": 300, **res})
    want(g, ft.SIZE, 24)
    return g


def moved(g, was):
    return [i for i, j in jobs(g).items() if j != was[i]]


def test_two_food_short_keeps_the_settler_waiting_for_dawn_and_says_so():
    """Item 10, Done 1: 66 food as it was live: nothing more can come today. A click still buys, and the target does at 68."""
    g = hearts("berries", "hunt", "water", *["wood"] * 4)
    bare(g)
    was = jobs(g)
    g.fx = []
    one_pass(g, 60)
    assert g.target_code[ft.SIZE] == ft.KEEP_FOOD and jobs(g) == was and g.settlers == 3 and not lines(g, "tgwait")
    g.res["food"] = 68
    one_pass(g)
    assert g.settlers == 4 and g.res["food"] == 48
    g = hearts("berries", "hunt", "water")
    bare(g)
    assert g.buy_settler(g.townsfolk() + g.settlers) is None and g.settlers == 4  # a person's own click


def test_the_size_target_sends_one_when_only_the_store_is_short():
    """Done 2: 40 berries hang and no game is left, one picker, 60% of the day left: he has time for 26. 23 short: nobody goes; 28:
    one does, and no second, because the two pick all that hangs."""
    for food, sent in ((45, 0), (40, 1)):
        g = hearts("berries", "hunt", "water", *["wood"] * 4, food=food)
        day_left(g, 0.6)
        bare(g)
        bushes(g, 5)
        for b in [b for b in g.nodes if b["kind"] == "berries"][8:]:
            b["amt"] = 0
        assert g._town_count().berries == 40
        was = jobs(g)
        one_pass(g, 4)
        assert len(moved(g, was)) == sent and g.target_code[ft.SIZE] == (ft.ON_IT if sent else ft.SAVE_FOOD)
        if sent:
            one_pass(g, int(31 * g._f()) + 3)
        assert len(moved(g, was)) == sent and g.target_code[ft.SIZE] == ft.SAVE_FOOD and g.settlers == 3
        assert all(g._work_of(g.units[i]) == "berries" and g.units[i].aim is None for i in moved(g, was))


def test_at_most_two_a_day_for_one_good_and_none_shortly_before_the_recall():
    """Done 3: one carrier, water so short that three more wouldn't do."""
    def dry(left, water=20):
        g = hearts("berries", "hunt", "water", *["wood"] * 4, food=400, water=water)
        g._size_sent = -1e9
        day_left(g, left)
        return g
    g = dry(0.6, water=-600)
    was = jobs(g)
    one_pass(g, 4)
    assert [g._work_of(g.units[i]) for i in moved(g, was)] == ["water"] and g.target_code[ft.SIZE] == ft.ON_IT
    one_pass(g, int(30 * g._f()))
    assert len(moved(g, was)) == 2
    one_pass(g, int(35 * g._f()))
    assert len(moved(g, was)) == 2 and g.target_code[ft.SIZE] == ft.SAVE_WATER and g.settlers == 3
    for before, sent in ((44, 0), (46, 1)):
        g = dry(0.5, water=-600)
        was = jobs(g)
        g.t = g._night_times()[0] - before * g._f() - 1.0  # (a pass is a second on)
        one_pass(g)
        assert len(moved(g, was)) == sent, before
    g = dry(0.6, water=-600)
    want(g, ft.WATER, 60)  # that target sends its own
    one_pass(g, 6)
    assert g._store_sent == {} and g._size_sent < 0


def test_what_comes_today_goes_by_the_walk_the_bushes_and_who_is_there():
    """Item 10 a after the live matches: trips by the way from the storehouse until the recall, 5 a bush; loads on their way count,
    who builds for a bot brings nothing while he does, and one who fell unseen as if he lived (ST-R9)."""
    g = hearts("berries", "hunt", "water", *["wood"] * 4)
    day_left(g, 0.6)
    bushes(g, 0)
    door, left = g._town_count().door, g._night_times()[0] - g.t
    near = sorted((n for n in g.nodes if n["kind"] == "berries"), key=lambda n: math.hypot(n["x"] - door[0], n["y"] - door[1]))
    trips = [fv.gather_trip_s(math.hypot(n["x"] - door[0], n["y"] - door[1])) for n in near]
    whole = next(i for i in range(len(trips)) if sum(trips[:i + 1]) > left)
    for n in near:
        n["amt"] = 5
    g._no_game, g.meat_day = True, 36
    comes, work = g._comes_today(g._town_count(), "food")
    assert 0 < whole and comes == pytest.approx(5 * (whole + (left - sum(trips[:whole])) / trips[whole])) and work == "berries"
    g._no_game, g.meat_day = False, 24
    with_hunt = g._comes_today(g._town_count(), "food")[0]
    assert with_hunt == pytest.approx(comes + 12)  # a day's game is 36, 24 are home
    g._no_game = True
    picker = next(v for v in folk(g) if g._work_of(v) == "berries" and not v.by_hand)
    picker.carry = ("berries", 5)
    assert g._comes_today(g._town_count(), "food")[0] == pytest.approx(comes + 5)
    g.bots.add("h1")
    g._take(unit(g, "h1"), picker)
    assert g._comes_today(g._town_count(), "food") == (5, "berries")
    g._unfollow(picker)
    picker.x, picker.y = g._walkable(g.m["village"]["x"], g.play[3] - 4)
    g.kill(picker.uid, by=unit(g, "v0").uid)
    assert g.away and g._comes_today(g._town_count(), "food")[0] == pytest.approx(comes + 5)


@pytest.mark.parametrize("load,good,person", [(("meat", 12), "food", True), (("berries", 5), "food", True), (("wood", 12), "wood", True), (("meat", 12), "food", False)])
def test_who_arms_with_a_load_puts_it_down_at_the_door_first(load, good, person, monkeypatch):
    """A bot armed the hunter as he came home, and 12 food were gone (live, seeds 17 to 28). A village only bots run stays as it was."""
    g = village()
    if not person:
        monkeypatch.setattr(g, "bot_village", lambda: True)
    v = folk(g, fang.VILLAGER)[0]
    v.x, v.y = g.storehouses()[0].door
    v.carry = load
    assert g.arm_unit(v, "bow", None)
    had, meat = g.res[good], g.meat_day
    for u in folk(g):
        if u is not v:
            u.job = ("hold", u.x, u.y)
    for _ in range(int(12 * g._f() / 0.05)):
        g.step(0.05)
    assert v.kind == fang.SOLDIER and v.carry is None
    assert g.res[good] == had + (load[1] if person else 0) and g.meat_day == meat + (12 if person and load[0] == "meat" else 0)


@pytest.mark.parametrize("person", [True, False])
def test_a_hunter_led_off_his_animal_goes_back_to_it(person, monkeypatch):
    """Else its meat was lost, and a day's game with it. Meanwhile it counts as on its way."""
    g = village()
    if not person:
        monkeypatch.setattr(g, "bot_village", lambda: True)
    v = folk(g, fang.VILLAGER)[0]
    prey = next(u for u in g.units.values() if u.herd is not None and u.alive)
    prey.alive = False
    g.carcasses[prey.uid] = v.uid
    v.job = ("hunt", prey.herd, True, prey.uid)
    v.x, v.y = prey.x, prey.y
    assert g.butchers(v)
    g._take(unit(g, "h0"), v)
    g._no_game = True
    assert g._town_count().game == (12 if person else 0)
    g._unfollow(v)
    assert v.job == ("hunt", prey.herd, True) + ((prey.uid,) if person else ())
    if person:
        for _ in range(200):
            g._hunt(v, 0.05, g._f(), True)
            if v.carry:
                break
        assert v.carry == ("meat", 12) and prey.uid not in g.carcasses


def test_beside_a_person_a_bot_arms_one_over_his_animal_last(monkeypatch):
    g = village()
    v, *rest = g._arm_workers(0, 0)
    prey = next(u for u in g.units.values() if u.herd is not None and u.alive)
    v.job = ("hunt", prey.herd, True, prey.uid)
    g.carcasses[prey.uid] = v.uid
    assert g._arm_workers(0, 0) == [*rest, v]
    monkeypatch.setattr(g, "bot_village", lambda: True)
    assert g._arm_workers(0, 0) == [v, *rest]


def test_after_the_recall_it_says_what_the_store_keeps():
    """Done 4."""
    for res, code in ((dict(food=60), ft.KEEP_FOOD), (dict(food=400, water=50), ft.SAVE_WATER), (dict(food=60, water=50), ft.KEEP_FOOD)):
        g = hearts("berries", "hunt", "water", *["wood"] * 4, **res)
        night(g)
        g.settlers = 3
        g.res.update(**{"food": 400, "water": 300, **res})
        was = jobs(g)
        one_pass(g, 4)
        assert g.target_code[ft.SIZE] == code and jobs(g) == was, res


def test_who_builds_for_a_bot_counts_at_the_job_he_goes_back_to():
    """Done 5: the picker, the hunter and the only carrier led away. By a bot: one more settler; by a person: too little water."""
    for bot in (True, False):
        g = hearts("berries", "hunt", "water", food=200)
        g.meat_day = 36
        if bot:
            g.bots.add("h1")
        site = g.place_building("wall", g.m["village"]["x"] + 9, g.m["village"]["y"] + 9, owner="h1")
        for v in [v for v in folk(g, fang.VILLAGER) if not v.by_hand]:
            g._take(unit(g, "h1"), v)
            if site is not None and v.uid % 2:
                g._assign(unit(g, "h1"), ("build", site.bid), site.cx, site.cy)
        p = g._town_count()
        assert [p.at.get(w, 0) for w in ("berries", "hunt", "water")] == ([1, 1, 1] if bot else [0, 0, 0])
        assert g._on_good(p, "water") == 0  # though nobody carries now
        one_pass(g, 4)
        assert (g.settlers, g.target_code[ft.SIZE]) == ((4, ft.MET) if bot else (3, ft.NO_WATER))


def test_the_land_feeds_no_more_goes_by_what_it_gives_not_by_who_hunts():
    """Done 5: the only hunter left, the herds at their floor. 36 meat home: more hands would do; none home: 14."""
    for home, code, sent in ((36, ft.ON_IT, 1), (0, ft.BARREN, 0)):
        g = hearts("berries", "water", *["wood"] * 4, food=200)
        bare(g)
        g.meat_day = home
        was = jobs(g)
        one_pass(g)
        assert g._fill_size(g._town_count()) == (ft.MET if sent else code)
        assert [g._work_of(g.units[i]) for i in moved(g, was)] == ["hunt"] * sent
        if not sent:
            one_pass(g, 3)
            assert g.target_code[ft.SIZE] == code


@pytest.mark.parametrize("way", ["carried", "picked", "carrier fell unseen"])
def test_meat_on_its_way_counts_as_the_days_game(way):
    """Seed 11, second 374: one hunter found nothing, 24 home, and the other still had 12 to bring: never "the land feeds no more"."""
    g = hearts("berries", "hunt", "water", *["wood"] * 4, food=200)
    bare(g)
    g.meat_day = 24
    v = next(v for v in folk(g) if g._work_of(v) == "hunt")
    assert g._town_count().game == 24 and g._day_lacks(g._town_count(), "food", more=2) == ft.BARREN
    if way == "picked":
        v.job = ("hunt", 0, True, 999)
    else:
        v.carry = ("meat", 12)
    if way == "carrier fell unseen":
        v.x, v.y = g._walkable(g.m["village"]["x"], g.play[3] - 4)
        g.kill(v.uid, by=unit(g, "v0").uid)
        assert not v.alive and [f.uid for f in g.away] == [v.uid]
    assert g._town_count().game == 36
    g.fx = []
    one_pass(g, 25)
    assert g.target_code[ft.SIZE] != ft.BARREN and g.settlers > 3 and not lines(g, "tgwait")


def test_a_big_stock_target_leaves_one_for_the_small_one():
    """Done 6, as it was live: wood 93 of 360 had all four the stocks may have; stone, 23 short, got nobody all day."""
    g = live("berries", "hunt", "water", *["wood"] * 4)
    bare(g)
    want(g, ft.STONE, 60)
    want(g, ft.WOOD, 360)
    cutters = [v for v in folk(g) if g._work_of(v) == "wood"]
    for v in cutters:
        v.aim, v.aim_t = ft.WOOD, g.t - 40.0
    cutters[0].carry = ("wood", 12)  # brings that home first
    was = jobs(g)
    one_pass(g)
    (uid,) = moved(g, was)
    assert g._work_of(g.units[uid]) == "stone" and g.units[uid].aim == ft.STONE and uid != cutters[0].uid
    now = jobs(g)
    one_pass(g, 29)
    assert jobs(g) == now and g.target_code[ft.STONE] == ft.ON_IT == g.target_code[ft.WOOD]


def test_every_short_stock_gets_one_before_any_gets_two():
    """Done 6 and 7."""
    def short(n, *ks):
        g = live()
        for v in folk(g, fang.VILLAGER)[:n]:
            v.by_hand, v.job = 0, g._by_storehouse(v)
        g.res.update(food=0, water=0, wood=0, stone=0)
        for k in ks:
            g._set_target("h0", k, 200)
        one_pass(g)
        return g, {k: sum(v.aim == k for v in folk(g)) for k in ks}
    g, on = short(2, ft.WOOD, ft.STONE)
    assert on == {ft.WOOD: 1, ft.STONE: 1}
    four = (ft.FOOD, ft.WATER, ft.WOOD, ft.STONE)
    for n in (3, 4):
        g, on = short(n, *four)
        for v in folk(g):
            if v.by_hand:
                v.job = ("hold", v.x, v.y)
        one_pass(g, 4)
        assert sorted(on.values()) == [0] * (4 - n) + [1] * n
        assert sorted(g.target_code.values()) == [ft.ON_IT] * n + [ft.NOBODY] * (4 - n)


def test_the_last_mason_who_arms_is_made_good_from_the_wood():
    g = live("berries", "hunt", "water", *["wood"] * 4, "stone")
    bare(g)
    want(g, ft.STONE, 60)
    want(g, ft.WOOD, 360)
    for v in folk(g):
        if g._work_of(v) in ("wood", "stone"):
            v.aim, v.aim_t = ft.WOOD if g._work_of(v) == "wood" else ft.STONE, g.t - 40.0
    mason = next(v for v in folk(g) if v.aim == ft.STONE)
    g._start_arm(mason, "bow", None, "rack", then=g._by_storehouse(mason))
    one_pass(g)
    assert sum(v.aim == ft.STONE and v is not mason for v in folk(g)) == 1


def test_size_may_take_one_from_a_stock_target_for_the_water():
    """Done 8: no carrier, four at the wood target and nobody else without a hand mark."""
    g = hearts("berries", "hunt", *["wood"] * 4, food=400)
    g.meat_day = 36
    want(g, ft.WOOD, 360)
    for v in folk(g):
        if g._work_of(v) == "wood":
            v.aim, v.aim_t = ft.WOOD, g.t - 40.0
        elif not v.by_hand:
            g.give_by_hand("h0", v)
    one_pass(g, 4)
    assert g._town_count().on["water"] == 1 and g._town_count().hold == {ft.WOOD: 3} and g.target_code[ft.SIZE] in (ft.ON_IT, ft.MET)


def test_stocks_that_swing_move_nobody_twice_in_30_seconds():
    """Done 9, and over a whole day: bots spend and gatherers bring, both stocks go over and under their numbers."""
    g = live("berries", "hunt", "water", *["wood"] * 5)
    bare(g)
    want(g, ft.STONE, 60)
    want(g, ft.WOOD, 100)
    last, moves = {}, 0
    for i in range(int(g._night_times()[0] - g.t) - 1):
        g.res.update(wood=100 + (10 if i // 7 % 2 else -10) + (30 if i // 40 % 3 == 2 else 0), stone=60 + (10 if i // 11 % 2 else -10) + (30 if i // 50 % 3 == 1 else 0))
        was = {u: g._work_of(g.units[u]) for u in jobs(g)}
        g.t += 1.0
        g._targets_pass()
        for u, w in was.items():
            if g._work_of(g.units[u]) != w:
                assert g.t - last.get(u, -1e9) >= 30.0 * g._f() - 1e-6 or g.units[u].aim is None, u  # (a full stock lets go at once)
                last[u], moves = g.t, moves + 1
    assert 0 < moves <= 40


@pytest.mark.parametrize("humans", [1, 3, 6])
def test_to_spare_counts_who_could_really_leave(humans):
    """Done 10: at the start, no target on: as many as it says can go one after the other, and then nobody."""
    g = village(humans, food=60, water=60, wood=60)
    n = g.spare_count()
    p, gone = g._town_count(), 0
    p.keep = -1  # (K is about arming)
    while True:
        go = [v for v in p.may if g._keeps(p, v, True) is None]
        if not go:
            break
        v = max(go, key=lambda v: g._day_brings(p, "food", p.work[v.uid]))
        p.may.remove(v)
        g._moves(p, p.work[v.uid], None)
        gone += 1
    assert 0 < n == gone < len(folk(g, fang.VILLAGER))


def test_to_spare_in_the_live_village_is_nobody():
    g = live("berries", "hunt", "water", *["wood"] * 4)
    bare(g)
    for v in folk(g):
        if g._work_of(v) == "wood":
            v.aim = ft.WOOD
    assert g.spare_count() == 0
    later(g, 1.0)
    idle_one = next(v for v in folk(g) if v.by_hand)
    g._unhand(idle_one)
    assert g.spare_count() == 1
    v = next(v for v in folk(g) if g._work_of(v) == "hold" and v.by_hand)
    g._unhand(v)
    v.x, v.y = g._walkable(g.m["village"]["x"], g.play[3] - 4)
    later(g, 1.0)
    assert g.spare_count() == 2
    g.kill(v.uid, by=unit(g, "v0").uid)
    assert g.away
    later(g, 1.0)
    assert g.spare_count() == 2  # nobody saw him fall
    g._village_learns(v.uid)
    later(g, 1.0)
    assert g.spare_count() == 1


def test_no_more_go_to_the_water_than_a_day_needs():
    g = small(27, "berries", "berries", "hunt", *["wood"] * 9, food=2000, game=True, free=True)
    size(g)
    for _ in range(10 * int(30 * g._f())):
        g.res.update(food=2000, water=60)  # short of a settler's price and the next dawn: none is bought
        one_pass(g)
    assert g._town_count().on["water"] == 1 and g.settlers == 0  # 56 a day


def test_the_next_one_goes_30_seconds_later():
    g = small(27, "berries", "water", *["wood"] * 9, water=80, free=True)
    work(g, next(v for v in folk(g) if g._work_of(v) == "water"), "wood")  # nobody at the river: 56 a day, one brings 60
    g.settlers = 3  # and with these 62: two have to go
    size(g)
    one_pass(g)

    def at():
        return g._town_count().on.get("water", 0)
    assert at() == 1 and g.settlers == 3
    one_pass(g, int(30 * g._f()) - 1)
    assert at() == 1 and g.settlers == 3 and g.target_code[ft.SIZE] == ft.ON_IT
    one_pass(g, 2)
    assert at() == 2


def test_nobody_is_sent_when_nobody_is_free_or_it_would_not_help_or_it_is_late():
    g = small(23, "berries", "water", "water", *["wood"] * 5, food=126, game=True)
    was = jobs(g)
    size(g)
    one_pass(g, 6)
    assert jobs(g) == was and g.settlers == 0 and g.target_code[ft.SIZE] == ft.NO_FOOD
    g = small(23, "berries", "water", "water", *["wood"] * 5, food=126, free=True)  # the land has no more
    was = jobs(g)
    size(g)
    one_pass(g, 6)
    assert jobs(g) == was and g.settlers == 0 and g.target_code[ft.SIZE] == ft.BARREN
    g = small(23, "berries", "water", "water", *["wood"] * 5, food=126, game=True, free=True)
    night(g)
    g.res["food"] = 126
    was = jobs(g)
    size(g)
    one_pass(g, 6)
    assert jobs(g) == was and g.settlers == 0 and g.target_code[ft.SIZE] == ft.DAWN


def test_the_one_who_goes_leaves_a_work_that_can_spare_him():
    """D: the last woodcutter stays, and a stock target's villager is its own."""
    g = small(23, "berries", "water", "water", "wood", food=126, game=True)
    v = next(v for v in folk(g) if g._work_of(v) == "wood")
    v.by_hand = 0
    size(g)
    one_pass(g, 6)
    assert g._work_of(v) == "wood" and g.target_code[ft.SIZE] == ft.NO_FOOD
    v = next(v for v in folk(g) if g._work_of(v) == "stone")
    v.by_hand, v.aim, v.aim_t = 0, ft.STONE, -1e9
    g.res["stone"] = 0
    want(g, ft.STONE, 100)
    one_pass(g, 6)
    assert g._work_of(v) == "stone" and v.aim == ft.STONE


@pytest.mark.parametrize("can_go", [True, False])
def test_a_storehouse_lost_unseen_changes_no_word_and_no_settler(can_go):
    """ST-R9: as if it stood, until they know."""
    def world(lost):
        g = small(23, "berries", "water", "water", "wood", "wood", food=126, game=True)
        if can_go:
            next(v for v in folk(g) if g._work_of(v) == "wood").by_hand = 0
        size(g, 3)
        want(g, ft.STONE, 200)
        g.res["stone"] = 100
        if not can_go:
            want(g, ft.PIKE, 9)
        if lost:
            g.destroy_building(g.storehouses()[0].bid)
            assert not g.storehouses() and g._town_count().house
        return g
    a, b = world(False), world(True)
    for _ in range(40):
        for g in (a, b):
            one_pass(g)
        assert (a.settlers, a.target_code, a.res) == (b.settlers, b.target_code, b.res)
    assert a.settlers == (3 if can_go else 0) and a.target_code[ft.SIZE] == (ft.MET if can_go else ft.NO_FOOD)
    if can_go:  # one would take up a weapon: the row says the same for as long as he is on his way
        for g in (a, b):
            want(g, ft.SIZE, 0)
            for v in [v for v in folk(g) if g._work_of(v) == "stone"][:1]:
                v.by_hand = 0
            want(g, ft.PIKE, 9)
            one_pass(g)
        assert (a.targets, a.target_code) == (b.targets, b.target_code)
        return
    for bid in [i for i, (r, _) in b.hrows.items() if fv.KINDS[r[1]] == "storehouse"]:
        del b.hrows[bid]
    want(b, ft.SIZE, 36)
    one_pass(b, 4)
    assert b.target_code[ft.STONE] == ft.NO_HOUSE


# ------------------------------------------------------------------- the wall's wood before a soldier target (item 10e)
def walled(missing=10, bots=1, skill="normal", plan=0):
    """S0 20 or so, the line standing but for its last `missing` walls, a bot beside the person, nobody moving: (game, R)."""
    from arcade.tests import test_fang_repair as rp
    g = rp.game(bots=bots, vampires=2, skill=skill)
    g.town_round = None
    g.switch_plan(plan)
    rp.clock(g, 60.0)
    line = sorted((e for e in g._plan_pieces() if e[1][0] == "line"), key=lambda e: e[0][0] != "gate")
    g.res.update(wood=900, stone=900, food=900, water=900)
    for e in line[:len(line) - missing]:
        assert g.place_building(e[0][0], *e[2], f=e[0][3], done=True) is not None
    g._side_sees_buildings(H, force=True)
    g.hknown_ver += 1
    want(g, ft.BOW, 11)
    return g, g.plan_reserve()[0]


def armed(g, wood):
    """How many one pass arms with so much wood."""
    was = len(g._arming)
    g.res["wood"] = wood
    one_pass(g)
    return len(g._arming) - was


def says(g):
    seen = []
    real = g._target_says
    g._target_says = lambda k, c: (seen.append((k, c)), real(k, c))
    one_pass(g)
    g._target_says = real
    return dict(seen)[ft.BOW]


def test_a_soldier_target_leaves_the_wood_of_the_walls_missing_pieces():
    """Done means 13."""
    g, r = walled()
    assert armed(g, r + 119) == 0 and says(g) == ft.PLAN_FIRST
    g.res["wood"] = 5
    assert says(g) == ft.PLAN_FIRST  # also where the stock alone would be short
    assert armed(g, r + 120) == 1 and g.res["wood"] == r + 100 and says(g) == ft.PLAN_FIRST
    e = next(e for e in g._plan_pieces() if e[1][0] == "line" and e[1] not in {g._plan_ident(x) for x, _ in g.hrows.values()})
    g.res["wood"] = 900
    g._clear_spot(e[0][0], *e[2], e[0][3] % 2 == 0)
    g.place_building(e[0][0], *e[2], f=e[0][3], owner=next(iter(g.bots)))
    g._side_sees_buildings(H, force=True)
    r = g.plan_reserve()[0]
    assert armed(g, r + 109) == 0 and armed(g, r + 110) == 1


@pytest.mark.parametrize("how", ["closed", "easy", "no bot"])
def test_nobody_builds_the_line_or_it_is_closed_so_no_wood_is_set_aside(how):
    g, r = walled(0 if how == "closed" else 10, bots=0 if how == "no bot" else 1, skill="easy" if how == "easy" else "normal")
    assert armed(g, r + 19) == 0 and says(g) == ft.NO_WOOD
    assert armed(g, r + 20) == 1
    if how == "no bot":  # a person's builders are somebody
        v = next(v for v in folk(g, fang.VILLAGER) if g.may_aim(v))
        g.order_plan("h0", [v])
        assert g.planners and armed(g, g.plan_reserve()[0] + 119) == 0 and says(g) == ft.PLAN_FIRST


def test_what_the_walls_wood_never_holds_back():
    g, r = walled()
    p = g._town_count()
    for i in range(p.have[ft.BOW] + 1 - p.towers):  # fewer bows than towers: at once
        g.res.update(wood=900, stone=900)
        x, y, f = g._plan_spot("tower", 10.0, i)
        assert g.place_building("tower", x, y, f=f, done=True) is not None
    g._side_sees_buildings(H, force=True)
    r = g.plan_reserve()[0]
    assert armed(g, r + 20) == 1 and says(g) == ft.PLAN_FIRST  # one a tower
    g.rack["bow"] = 1
    n = len(g._arming)
    g.res["wood"] = 0
    one_pass(g)
    assert len(g._arming) == n + 1 and not g.rack["bow"]


def test_the_last_pieces_keep_what_a_bot_needs_there_to_pay_one():
    """A bot pays a wall only with 40 wood above the reserve left: with two missing the bows stopped at 20 and it never came."""
    g, r = walled(2)
    need = g.bot_keep()["wood"] + 10
    assert need - r > 20
    assert armed(g, need + 19) == 0 and says(g) == ft.PLAN_FIRST
    assert armed(g, need + 20) == 1 and g.bot_pays(g._wall_plan()[0][0][0])


def test_no_wood_waits_for_a_piece_that_a_person_keeps_out():
    """A person's building in its place, or somebody they posted there: no bot can spend that wood."""
    g, r = walled(2)
    left = [g._piece_item(e) for e in g._plan_pieces() if e[1][0] == "line" and e[1] not in {g._plan_ident(x) for x, _ in g.hrows.values()}]
    assert len(left) == 2 and g._line_wood(g._town_count()) > 20
    g.stuck = {left[0][2:4]: (1, "h0", "")}
    b = g.place_building("torch", left[1][2] - (1 if left[1][4] else 0), left[1][3] - (0 if left[1][4] else 1), owner="h0")
    assert b is not None
    g._side_sees_buildings(H, force=True)
    g.hknown_ver += 1
    assert g._line_wood(g._town_count()) == 0
    g.stuck = {}
    assert g._line_wood(g._town_count()) >= 10


def test_a_click_on_arm_pays_whatever_the_wall_needs():
    g, r = walled()
    hero = unit(g, "h0")
    v = next(v for v in folk(g, fang.VILLAGER) if g.may_aim(v))
    v.x, v.y = hero.x + 1, hero.y
    g.res["wood"] = r + 20
    g.command("h0", {"t": "follow", "v": [v.uid]})
    g._follow_t.clear()
    g.arm_act("h0", hero, {"w": "bow"})
    assert g._arming[v.uid][0] == "bow" and g.res["wood"] == r


def test_after_the_recall_only_who_is_safe_counts():
    from arcade.tests import test_fang_repair as rp
    g, _ = walled()
    rp.clock(g, g._night_times()[0] + 1)
    g._dusk_tick()
    p = g._town_count()
    assert p.rest and g._line_wood(p) == 0


def test_before_the_first_vote_is_decided_the_whole_line_counts():
    from arcade.tests import test_fang_repair as rp
    g = rp.game(bots=1, vampires=2)
    assert g.town_plan < 0 and g.town_round is not None
    rp.clock(g, 10.0)
    whole = sum(fv.COST[p[0]]["wood"] for p in g.town_lays[-1]["line"])
    assert g._line_wood(g._town_count()) == whole > 200


def test_a_piece_lost_unseen_sets_no_wood_aside_until_they_know():
    """ST-R9: same row, same stock, same recruits."""
    worlds = []
    for lost in (False, True):
        g, r = walled(0)
        wall = next(b for b in g.buildings.values() if b.kind == "wall")
        for u in g.units.values():
            if u.side == H:
                u.x, u.y = g._walkable(2 * g.m["village"]["x"] - wall.cx, 2 * g.m["village"]["y"] - wall.cy)
        if lost:
            g.destroy_building(wall.bid)
            assert g.lost_known(wall.bid) is not None
        out = []
        for wood in (r + 19, r + 20, r + 25):
            out.append((armed(g, wood), g.res["wood"], says(g)))
        worlds.append((g, wall, r, out))
    assert worlds[0][3] == worlds[1][3]
    g, wall, r, _ = worlds[1]
    g.hrows.pop(wall.bid)
    g.lost_builds.pop(wall.bid)
    g.hknown_ver += 1
    need = g.bot_keep()["wood"] + 10 + 20  # what a bot needs there to pay the piece, and the bow
    assert armed(g, need - 1) == 0 and says(g) == ft.PLAN_FIRST
    assert armed(g, need) == 1


@pytest.mark.parametrize("n", [1, 2])
def test_recruits_go_to_a_storehouse_lost_unseen_and_the_price_comes_back_when_they_know(n):
    """ST-R9: paid, sent and said as if it stood; who gets there finds the gap."""
    def world(lost):
        g = small(23, *["wood"] * 6, free=True, food=900, water=900)
        door = g.storehouses()[0].door
        for u in g.units.values():  # nobody near enough to see it
            if u.side == H:
                u.x, u.y = g._walkable(door[0] + (u.uid % 7) * 2 - 6, g.play[3] - 4 - u.uid % 3)
                u.path, u.preq, u.dest = [], None, None
        want(g, ft.PIKE, sum(v.w == "pike" for v in folk(g, fang.SOLDIER)) + n)
        if lost:
            g.destroy_building(g.storehouses()[0].bid)
            assert g.lost_builds and not g.storehouses()
        return g
    a, b = world(False), world(True)
    before = dict(a.res)
    for _ in range(3):
        for g in (a, b):
            one_pass(g)
        assert (a.target_code, a.res, a._town_count().have, sorted(a._arming)) == (b.target_code, b.res, b._town_count().have, sorted(b._arming))
    assert a.target_code[ft.PIKE] == ft.MET and len(b._arming) == n and b.res["wood"] == before["wood"] - 20 * n
    ids = list(b._arming)
    left = 60 * b.TICK
    while b.lost_builds:
        b.step(DT)
        left -= 1
        assert left, "nobody found the gap"
    paid = dict(b.res)
    one_pass(b, 4)
    assert not b._arming and b.res["wood"] == paid["wood"] + 20 * n and b.target_code[ft.PIKE] == ft.NO_HOUSE
    assert all(b.units[i].kind == fang.VILLAGER and b.units[i].aim is None and not b.units[i].errand and b.units[i].job[0] != "arm" for i in ids)


@pytest.mark.parametrize("second", [False, True])
def test_a_recruit_with_a_load_keeps_it_when_the_storehouse_is_lost_unseen(second):
    """He carries it to the gap and on; it goes in once, where a storehouse stands, and the price comes back once."""
    g = village(3)
    old = g.storehouses()[0]
    v = folk(g, fang.VILLAGER)[0]
    for u in g.units.values():  # nobody else near enough to see it, or bringing anything
        if u is not v and u.side == H:
            u.x, u.y = g._walkable(old.door[0] + (u.uid % 7) * 2 - 6, g.play[3] - 4 - u.uid % 3)
            u.job = ("hold", u.x, u.y) if u in folk(g) else u.job
    v.x, v.y = g._walkable(old.door[0], g.play[3] - 12)
    v.carry = ("stone", 9)
    had = dict(g.res)
    price = fv.WEAPONS["axe"]["cost"]
    assert price["stone"] and g.arm_unit(v, "axe", None)
    g.destroy_building(old.bid)
    assert g.lost_known(old.bid) is not None and not g.storehouses()

    def go(done, s=90):
        for _ in range(s * g.TICK):
            if done():
                return
            g.step(DT)
        raise AssertionError("never")

    def store():
        return {k: g.res[k] for k in ("wood", "stone")}
    paid = {k: had[k] - price[k] for k in ("wood", "stone")}
    go(lambda: g.lost_known(old.bid) is None)
    assert v.carry == ("stone", 9) and store() == paid and v.kind == fang.VILLAGER
    if not second:  # let go with nowhere to arm: the price once, the load still his
        v.job, v.errand = ("hold", v.x, v.y), False
        for _ in range(3 * g.TICK):
            g.step(DT)
        assert not g._arming and v.carry == ("stone", 9) and store() == {k: had[k] for k in ("wood", "stone")}
    new = next(b for r in range(6, 60, 3) if (b := g.place_building("storehouse", old.cx + r, old.cy + r, done=True)) is not None)
    g._side_sees_buildings(H, only=[new], force=True)
    if not second:
        assert g.arm_unit(v, "axe", None)
    go(lambda: v.kind == fang.SOLDIER)
    assert v.carry is None and v.w == "axe" and store() == {"wood": paid["wood"], "stone": paid["stone"] + 9}


def test_the_first_of_two_storehouses_lost_unseen_changes_nothing_at_night():
    """Who may take up a weapon at night goes by the door they know."""
    def world(lost):
        g = village(3)
        first = g.storehouses()[0]
        far = next(b for r in range(20, 60, 4) if (b := g.place_building("storehouse", first.cx + r, first.cy + r, done=True)) is not None)
        g._side_sees_buildings(H, only=[far], force=True)
        night(g)
        want(g, ft.PIKE, 20)
        if lost:
            g.destroy_building(first.bid)
        return g
    a, b = world(False), world(True)
    assert a._town_count().door == b._town_count().door
    for _ in range(6):
        for g in (a, b):
            one_pass(g)
        assert a.target_code == b.target_code and len(a._arming) == len(b._arming)


def test_the_one_who_should_go_and_fell_unseen_tells_nothing():
    """ST-R9: he is sent as if he lived, and the settler is bought in both worlds."""
    def world(dies):
        g = small(23, "berries", "water", "water", "wood", "wood", food=126, game=True)
        v = next(v for v in folk(g) if g._work_of(v) == "wood")
        v.by_hand = 0
        v.x, v.y = g._walkable(g.m["village"]["x"], g.play[3] - 4)
        size(g, 3)
        if dies:
            g.kill(v.uid, by=unit(g, "v0").uid)
            assert [f.uid for f in g.away] == [v.uid]
        return g
    a, b = world(False), world(True)
    for _ in range(40):
        for g in (a, b):
            one_pass(g)
        assert (a.settlers, a.target_code, a.res) == (b.settlers, b.target_code, b.res)
    assert a.settlers == 3


def test_a_weapon_keeps_the_reserve_and_the_rack_goes_first():
    """Done means 7."""
    g = village()
    wood, stone = g.plan_reserve()
    want(g, ft.BOW, 3)
    g.res["wood"] = wood + 19
    one_pass(g, 4)
    assert not g._arming and g.target_code[ft.BOW] == ft.NO_WOOD
    g.res["wood"] = wood + 20
    one_pass(g)
    assert len(g._arming) == 1 and g.res["wood"] == wood
    want(g, ft.SWORD, 1)
    g.res["wood"], g.res["stone"] = 900, stone + 4
    one_pass(g, 4)
    assert g.target_code[ft.SWORD] == ft.NO_STONE and all(o[0] == "bow" for o in g._arming.values())
    g.rack["sword"] = 1
    was = dict(g.res)
    one_pass(g)
    assert g.rack["sword"] == 0 and g.res == was and [o[0] for o in g._arming.values()].count("sword") == 1


def smithy(g, make="bow"):
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    b = next(b for r in range(8, 40, 2) for dx, dy in ((r, 0), (-r, 0), (0, r), (0, -r))
             if (b := g.place_building("forge", vx + dx, vy + dy, done=True)) is not None)
    g._side_sees_buildings(H, only=[b], force=True)
    v = folk(g, fang.VILLAGER)[0]
    g.order_forge("h0", [v], b.bid)
    g._choose(make)
    return v, g.smithies[b.bid]


def test_a_working_forge_of_that_kind_is_waited_for():
    """Done means 7, and the owner's rule: with nobody at the forge it pays the full price."""
    g = village()
    v, s = smithy(g, "bow")
    want(g, ft.BOW, 3)
    want(g, ft.PIKE, 1)
    was = dict(g.res)
    one_pass(g, 4)
    assert g.target_code[ft.BOW] == ft.FORGING and [o[0] for o in g._arming.values()] == ["pike"]  # it makes no pikes
    assert g.forge_make == "bow" and g.res["wood"] == was["wood"] - 20
    g._mend_off(v)  # nobody works it now
    one_pass(g)
    assert sorted(o[0] for o in g._arming.values()) == ["bow", "pike"] and not v.aim


@pytest.mark.parametrize("short,crew", [(20, 1), (60, 2), (100, 3)])
def test_a_stock_gets_one_villager_for_36_and_fills_two_loads_over(short, crew):
    """Done means 2: 100 wood short takes 3 and stops at 124, or up to one load a villager over."""
    g = village()
    for v in idle(g, 6):
        v.x, v.y = g.storehouses()[0].door
    g.res["wood"] = 0
    want(g, ft.WOOD, short)
    one_pass(g)
    mine = [v for v in folk(g) if v.aim == ft.WOOD]
    assert len(mine) == min(crew, 3) and all(g._work_of(v) == "wood" for v in mine)
    top = 0
    for _ in range(20 * 200):
        g.step(DT)
        top = max(top, g.res["wood"])
        if not [v for v in folk(g) if v.aim == ft.WOOD]:
            break
    assert short + 24 <= g.res["wood"] <= short + 24 + 12 * crew and g.target_code[ft.WOOD] == ft.MET
    assert all(v.job and v.job[0] in ("gather", "hunt") for v in mine)  # the village's default work


def test_those_on_that_good_already_count():
    g = village(wood=0)
    on = [v for v in folk(g) if g._work_of(v) == "wood"]
    want(g, ft.WOOD, 40)
    assert len(on) == 2
    one_pass(g)
    assert all(v.aim is None for v in folk(g))


def test_all_stocks_together_take_half_the_free_ones():
    g = village(3)
    free = idle(g, 7)
    by_hand(g, *free)
    g.res.update(wood=0, stone=0, food=0, water=0)
    for k in (ft.FOOD, ft.WATER, ft.WOOD, ft.STONE):
        want(g, k, 200)
    for v in folk(g, fang.VILLAGER):
        if v.by_hand:
            v.job = ("hold", v.x, v.y)
    one_pass(g, 5)
    assert sum(v.aim in ft.STOCKS for v in free) == 4


def test_food_is_berries_while_any_hang_then_the_hunt():
    g = village(food=0)
    (v,) = idle(g)
    by_hand(g, v)
    for o in folk(g, fang.VILLAGER):
        if o is not v:
            o.job = ("hold", o.x, o.y)
    want(g, ft.FOOD, 60)
    one_pass(g)
    assert g._work_of(v) == "berries"
    for n in g.nodes:
        if n["kind"] == "berries":
            n["amt"] = 0
    one_pass(g)
    assert v.job == ("hunt", None, True) and v.aim == ft.FOOD
    g._no_game = True
    g._stocks_free(g._town_count())
    want(g, ft.FOOD, 0)
    want(g, ft.FOOD, 60)
    one_pass(g)
    v.job = ("hold", v.x, v.y)
    v.aim, v.aim_t = None, -1e9
    one_pass(g, 4)
    assert g.target_code[ft.FOOD] == ft.NOTHING


def test_a_settler_a_second_while_the_next_dawn_is_covered():
    """Done means 8."""
    g = village()
    want(g, ft.SIZE, 11)
    need = fv.upkeep_need(len(folk(g)) + 1)
    for k in ("food", "water"):
        price = fv.settler_price(g.townsfolk() + g.settlers, g.s0)
        g.res.update({x: need[x] + price[x] for x in need})
        g.res[k] -= 1
        was = g.settlers
        one_pass(g, 4)
        assert g.settlers == was and g.target_code[ft.SIZE] == {"food": ft.SAVE_FOOD, "water": ft.SAVE_WATER}[k]
        g.res[k] += 1
        one_pass(g)
        assert g.settlers == was + 1 and {x: g.res[x] for x in need} == need
    want(g, ft.FOOD, 60)
    g.res.update(food=60 + fv.SETTLER["food"] - 1, water=900)
    one_pass(g, 2)
    assert g.settlers == 2
    g.res["food"] += 1
    one_pass(g, 4)
    assert g.settlers == 3 and g.res["food"] == 60 and g.target_code[ft.SIZE] == ft.MET


def test_a_full_village_says_so():
    g = village()
    g.settlers = g.vcap - g.townsfolk()
    want(g, ft.SIZE, g.vcap)
    one_pass(g, 4)
    assert g.target_code[ft.SIZE] == ft.MET
    g.vcap -= 1
    one_pass(g, 4)
    g.targets[ft.SIZE] = g.vcap + 2
    one_pass(g, 4)
    assert g.target_code[ft.SIZE] == ft.FULL


# ------------------------------------------------------------------------------------------- who is picked (Done means 3 to 5)
ALL = ((ft.LIGHTS, 1), (ft.BOW, 9), (ft.FOOD, 400), (ft.WATER, 400), (ft.WOOD, 400), (ft.STONE, 200), (ft.SIZE, 20))


def test_a_villager_with_a_hand_given_job_is_never_taken():
    g = village()
    lose(g, torch(g))
    by_hand(g)
    was = jobs(g)
    g.res.update(wood=300, stone=100, food=100, water=100)
    for k, n in ALL:
        want(g, k, n)
        g.t += 0.3
    one_pass(g, 5)
    assert jobs(g) == was
    for k in (ft.LIGHTS, ft.BOW, ft.FOOD, ft.WATER, ft.STONE):
        assert g.target_code[k] in (ft.NOBODY, ft.ON_IT), k
    assert g.target_code[ft.BOW] == ft.NOBODY
    v = folk(g, fang.VILLAGER)[0]
    g._free_hand(v)
    one_pass(g)
    assert v.aim is not None


@pytest.mark.parametrize("k,skill", [(ft.BOW, "bow"), (ft.SWORD, "sword"), (ft.WOOD, "wood"), (ft.STONE, "stone")])
def test_the_untitled_go_first_and_the_titled_one_when_nobody_else_is_free(k, skill):
    """Done means 4. Any villager can take any job."""
    g = village(stone=0, wood=900) if k != ft.WOOD else village(wood=0)
    a, b = idle(g, 2)
    g.credit(a, ft.CARPENTER, 5000.0)
    assert a.title
    a.x, a.y = g.storehouses()[0].door
    for v in folk(g, fang.VILLAGER):
        if v not in (a, b):
            v.job = ("hunt", None, True)
            g.give_by_hand("h0", v)
    g.res["stone"] = 0 if k == ft.STONE else 900
    want(g, k, ft.STEP[k] * 2 if k in ft.STOCKS else sum(v.w == ft.ARMS[k] or k == ft.BOW for v in folk(g, fang.SOLDIER)) + 1)
    one_pass(g)
    assert b.aim == k and a.aim is None
    g.give_by_hand("h0", b)
    b.job = ("hold", b.x, b.y)
    g._arming.pop(b.uid, None)
    assert b.aim is None
    one_pass(g)
    assert a.aim == k


def test_the_better_one_goes_then_the_nearer_then_the_lower_id():
    g = village()
    a, b, c = idle(g, 3)
    by_hand(g, a, b, c)
    x, y = g.storehouses()[0].door
    for v, d in ((a, 6), (b, 3), (c, 3)):
        v.x, v.y = x + d, y
    pick = lambda: g._pick(g._town_count(), ft.BOW, ft.WEAPON_SKILL["bow"], x, y)[0]
    g.res.update(food=900, water=900)
    assert pick() is b
    a.sk[ft.WEAPON_SKILL["bow"]] = 0.09
    assert pick() is b  # not a whole step better
    a.sk[ft.WEAPON_SKILL["bow"]] = 0.1
    assert pick() is a


def test_one_free_villager_goes_down_the_owners_order():
    """Done means 5: lights, soldiers, stocks; and what is stuck doesn't hold up the next one."""
    g = village(wood=0, stone=900)
    (v,) = idle(g)
    by_hand(g, v)
    for o in folk(g, fang.VILLAGER):
        o.job = ("hold", o.x, o.y)
    g._burn_paid_day = g.day  # no lamp wood to find first
    lose(g, torch(g))
    for k, n in ((ft.LIGHTS, 1), (ft.BOW, 9), (ft.WOOD, 100)):
        want(g, k, n)
    one_pass(g)
    assert v.aim == ft.WOOD  # no wood for the light nor for a bow
    g.res["wood"] = 99
    g._free_hand(v)
    v.aim, v.aim_t = None, -1e9
    one_pass(g)
    assert v.aim == ft.LIGHTS and v.job[0] == "build"
    b = g.buildings[v.job[1]]
    g._complete(b)
    g._side_sees_buildings(H, only=[b], force=True)
    g._villager(v, DT, 1.0, True)
    assert v.aim is None and v.job[0] == "gather"  # its job before
    v.job = ("hold", v.x, v.y)
    g.res["wood"] = 99
    later(g, 40)
    one_pass(g)
    assert v.aim == ft.BOW


def test_a_lower_target_leaves_what_a_higher_one_is_short_of():
    g = village(wood=0, stone=900)
    g._burn_paid_day = g.day
    wood = g.plan_reserve()[0]
    g.res["wood"] = wood + 12  # enough for a sword, not for a pike
    folk(g, fang.SOLDIER)[0].w = "sword"  # so the pikes come first
    want(g, ft.PIKE, 9)
    want(g, ft.SWORD, 9)
    was = dict(g.res)
    one_pass(g, 3)
    assert not g._arming and g.res == was
    want(g, ft.PIKE, 0)
    one_pass(g)
    assert [o[0] for o in g._arming.values()] == ["sword"]


def test_nobody_is_moved_twice_in_30_seconds():
    """Done means 9: the stock swings by 10 round the number for 120 s."""
    g = village()
    idle(g, 6)
    want(g, ft.WOOD, 200)
    want(g, ft.WATER, 100)
    moved, was = {}, {v.uid: v.aim for v in folk(g)}
    for i in range(120):
        g.res["wood"] = 200 + (10 if i % 2 else -10) + (40 if i % 50 == 49 else 0)
        g.res["water"] = 100 - (10 if i % 3 else -10) + (40 if i % 40 == 39 else 0)
        one_pass(g)
        for v in folk(g):
            if v.aim != was[v.uid]:
                if v.aim is not None:
                    assert g.t - moved.get(v.uid, -1e9) >= 30.0 - 1e-6
                moved[v.uid], was[v.uid] = g.t, v.aim
    assert moved


# ------------------------------------------------------------------------------------------- a person's order (ST-R6)
def held(g, k):
    """A villager target k holds, on its way."""
    for v in folk(g, fang.VILLAGER):
        v.job = g._by_storehouse(v)
    if k == ft.LIGHTS:
        b = torch(g)
        b.hp = b.max * 0.5
        g._side_sees_buildings(H, only=[b], force=True)
        g._mend_stand(b.bid)
    else:
        g.res["wood"] = 0 if k == ft.WOOD else 900
    want(g, k, 100)
    one_pass(g)
    return next(v for v in folk(g) if v.aim == k)


ORDERS = {
    "gather": {"t": "cmd", "c": "gather", "tgt": {"id": 0}},
    "hunt": {"t": "cmd", "c": "hunt", "tgt": {"id": 0}},
    "guard": {"t": "cmd", "c": "guard", "tgt": {"x": 300, "y": 300}},
    "repair": {"t": "cmd", "c": "repair"},
    "plan": {"t": "cmd", "c": "plan"},
    "follow": {"t": "follow"},
}


@pytest.mark.parametrize("k", [ft.LIGHTS, ft.WOOD, ft.BOW])
@pytest.mark.parametrize("act", ORDERS)
def test_a_persons_order_takes_a_targets_villager_at_once(act, k):
    g = village()
    g.switch_plan(1)
    v = held(g, k)
    if k == ft.BOW and act != "follow":  # one on its way to a weapon takes no other order, as when a person armed it
        return
    h = unit(g, "h0")
    v.x, v.y = h.x + 1, h.y
    g._follow_t.clear()
    m = dict(ORDERS[act])
    if act == "guard":
        m["tgt"] = {"x": 10 * h.x, "y": 10 * h.y}
    g.command("h0", {**m, "v": [v.uid]})
    if k == ft.BOW and v.aim is not None:
        return  # (the same: `_pickable` refuses it)
    assert v.aim is None
    if act != "follow":
        assert v.by_hand
    assert not (v.job and v.job[0] == "repair" and k != ft.LIGHTS)
    if act == "follow":
        g.command("h0", {"t": "order", "o": "hold"})
    else:
        assert g._work_of(v) != "repair"
        was = v.job
        one_pass(g, 3)
        assert v.job == was and v.aim is None


def test_a_person_arming_a_follower_leaves_it_hand_given():
    g = village()
    v = held(g, ft.WOOD)
    h = unit(g, "h0")
    v.x, v.y = h.x + 1, h.y
    g.command("h0", {"t": "follow", "v": [v.uid]})
    assert v.leader == h.uid and v.aim is None
    g.res["wood"] = 900
    g.command("h0", {"t": "arm", "w": "axe"})
    assert v.by_hand and v.aim is None and v.uid in g._arming


def test_a_bot_leaves_a_targets_villager_alone():
    """Done means 12: every bot pick asks `bot_may`."""
    g = village()
    v = held(g, ft.WOOD)
    assert g.may_aim(v) and not g.bot_may(v)
    want(g, ft.WOOD, 0)
    one_pass(g)
    assert v.aim is None and g.bot_may(v) and not g._tg_on


def beside(plan=1, skill="normal"):
    """A person and two bots, 3v3, the vote over."""
    g = fang.Game({"bot_skill": skill, "speed": "fast"}, random.Random(11))
    assert g.seat("h0", "Ana", H)
    for side, n in ((H, 2), (1 - H, 3)):
        for _ in range(n):
            g.add_bot(side)
    g.begin()
    g._town_choose(plan, 0)
    g.town_round = None
    return g


def test_the_voted_plan_comes_before_a_stock_target():
    """Done means 21: a bot leaves the same in store with a wood and a stone target as without, and builds the same."""
    a, b = beside(), beside()
    want(b, ft.WOOD, 380)
    want(b, ft.STONE, 60)
    for kind in (None, "torch", "wall", "gate", "tower"):
        assert a.bot_keep(kind) == b.bot_keep(kind)
    bot = next(p for p in b.bots if b._side_of(p) == H)
    it = b.plan_next(unit(b, bot))
    keep, cost = b.bot_keep(it[1]), b.plan_cost(it)
    b.res.update({k: keep.get(k, 0) + cost.get(k, 0) for k in ("wood", "stone")})
    assert b.bot_pays(it)
    b.res["wood"] -= 1
    assert not b.bot_pays(it)


def test_a_stock_that_waits_for_the_plan_says_so():
    g = beside()
    g.t = 20.0
    g.step(DT)
    g.res.update(wood=0, stone=0, food=900, water=900)
    for k, n in ((ft.WOOD, 380), (ft.STONE, 60), (ft.FOOD, 400)):
        want(g, k, n)
    g.res["food"] = 0

    def codes(n=4):
        one_pass(g, n)
        return [g.target_code[k] for k in (ft.WOOD, ft.STONE, ft.FOOD)]
    assert codes() == [ft.PLAN_FIRST, ft.PLAN_FIRST, ft.ON_IT] and ft.PLAN_FIRST not in ft.STUCK
    g._town_open(1, 1)  # a vote
    assert codes() == [ft.ON_IT] * 3
    g.town_round = None
    assert codes()[0] == ft.PLAN_FIRST
    bots, g.bots = g.bots, {p for p in g.bots if g._side_of(p) != H}  # nobody but people in the village
    assert codes()[0] == ft.ON_IT
    g.bots = bots
    g._bot_left = (g._bot_left[0], [])  # nothing left to place
    assert codes() == [ft.ON_IT] * 3
    g._bot_left = (None, [])
    assert codes()[0] == ft.PLAN_FIRST
    g.res["wood"] = 380
    assert codes()[0] == ft.MET


def test_an_easy_towns_share_is_the_bell_and_the_first_tower():
    g = beside(skill="easy")
    assert g._bots_build() and len(g.bot_items()) <= 2
    for it in g.bot_items():
        b = g.place_building(it[1], it[2], it[3], along_x=it[4], f=it[5], done=True)
        assert b is not None
        g._side_sees_buildings(H, only=[b], force=True)
    assert not g._bots_build()


def test_a_piece_of_the_plan_that_fell_unseen_changes_no_word():
    """ST-R9: whether bots still build goes by what the village remembers."""
    g = beside()
    for it in list(g.bot_items()):
        b = g.place_building(it[1], it[2], it[3], along_x=it[4], f=it[5], done=True)
        if b is not None:
            g._side_sees_buildings(H, only=[b], force=True)
    b = next(b for b in g.buildings.values() if b.kind == "tower")

    def left():
        g._bot_left = (None, [])  # worked out anew
        return list(g.bot_items())
    was = left()
    g.destroy_building(b.bid)
    assert left() == was
    del_row(g, b.bid)
    assert len(left()) == len(was) + 1


# ------------------------------------------------------------------------------------------- lights (Numbers 4)
def test_a_fallen_light_is_built_again_for_who_had_it():
    g = village()
    h = unit(g, "h0")
    b = next(b for r in range(6, 30, 2) if (b := g.place_building("torch", h.x + r, h.y + 4, done=True, owner="h0")) is not None)
    g._side_sees_buildings(H, only=[b], force=True)
    n = g._lights_known()
    want(g, ft.LIGHTS, 1)
    one_pass(g, 3)
    assert g.target_code[ft.LIGHTS] == ft.MET
    lose(g, b)
    wood = g.res["wood"]
    one_pass(g)
    (site,) = g.light_sites
    new = g.buildings[site]
    assert (new.kind, new.cx, new.cy, new.owner) == ("torch", b.cx, b.cy, "h0") and g.res["wood"] == wood - 3
    (v,) = [v for v in folk(g) if v.aim == ft.LIGHTS]
    job = v.mend_base
    assert v.job == ("build", site) and not g.can_place("torch", h.x, h.y + 20, owner="h0", f=0) == "sites"
    for _ in range(20 * 60):
        g.step(DT)
        if new.done and v.aim is None:
            break
    assert new.done and v.aim is None and v.job[:2] == job[:2] and not v.by_hand
    for _ in range(40):
        g.step(DT)
    one_pass(g, 4)
    assert g._lights_known() == n and not g.light_sites and not g._light_places and g.target_code[ft.LIGHTS] == ft.MET


def test_a_starter_light_comes_back_as_nobodys():
    g = village()
    b = torch(g)
    lose(g, b)
    want(g, ft.LIGHTS, 1)
    one_pass(g)
    (site,) = g.light_sites
    assert b.owner is None and g.buildings[site].owner is None


def test_its_sites_are_not_among_the_owners_24():
    g = village()
    g.light_sites = {-i for i in range(1, 40)}
    h = unit(g, "h0")
    spots = [(h.x + dx, h.y + dy) for dx in range(-20, 21, 4) for dy in range(-20, 21, 4)]
    made = []
    for x, y in spots:
        if len(made) < 24 and (b := g.place_building("wall", x, y, owner="h0")) is not None:
            made.append(b)
    assert len(made) == 24
    x, y = next((x, y) for x, y in ((h.x + dx, h.y + dy) for dx in range(-30, 31, 2) for dy in range(-30, 31, 2))
                if (w := g.can_place("wall", x, y, owner="h0", f=0)) is not None and w.code == "sites")
    g.light_sites = {made[0].bid}
    assert g.can_place("wall", x, y, owner="h0", f=0) is None


@pytest.mark.parametrize("how", ["torn down", "a site cancelled", "something stands there", "taken out of the plan"])
def test_a_place_a_person_cleared_or_used_is_left_alone(how):
    g = village()
    b = torch(g)
    if how == "torn down":
        g.plan_tears.add(b.bid)
    if how == "a site cancelled":
        h = unit(g, "h0")
        b = next(b for r in range(6, 30, 2) if (b := g.place_building("torch", h.x + r, h.y + 4, owner="h0")) is not None)
        g._side_sees_buildings(H, only=[b], force=True)
        g.command("h0", {"t": "cancel", "b": b.bid})
        assert b.bid not in g.buildings
    else:
        lose(g, b)
    if how == "something stands there":
        w = g.place_building("wall", b.cx, b.cy, done=True)
        g._side_sees_buildings(H, only=[w], force=True)
    if how == "taken out of the plan":
        g.town_out.add(g._light_places[0][5])
    want(g, ft.LIGHTS, 1)
    one_pass(g, 4)
    assert not g.light_sites and not g._light_places and g.target_code[ft.LIGHTS] == ft.MET


def test_a_hurt_light_counts_at_night_and_not_by_day():
    g = village()
    b, n = torch(g), g._lights_known()
    b.hp = b.max * 0.5
    g._side_sees_buildings(H, only=[b], force=True)
    assert g._lights_known() == n - 1  # it has to be mended before it counts as whole
    night(g)
    for lt in g.lights:
        lt[3] = 1
    g._side_sees_buildings(H, force=True)
    assert g._lights_known() == n  # it burns


def test_no_more_than_32_places_are_kept():
    g = village()
    row = g.hrows[torch(g).bid][0]
    for i in range(50):
        g.light_gone(1000 + i, row)
    assert len(g._light_places) == 32


def test_a_hurt_light_goes_before_a_gate_only_while_the_target_is_on():
    """ST-R8."""
    g = village()
    b, h = torch(g), unit(g, "h0")
    gate = next(x for r in range(8, 30, 2) if (x := g.place_building("gate", h.x + r, h.y + 6, done=True)) is not None)
    b.hp, gate.broken = b.max * 0.5, True
    g._side_sees_buildings(H, only=[b, gate], force=True)
    first = lambda: [bid for _, _, bid in g.mend_list]
    assert first() == [gate.bid, b.bid]
    want(g, ft.LIGHTS, 1)
    assert first() == [b.bid, gate.bid]
    g.tick_no = 5
    g._watch_bars()  # the gate is watched all the same
    want(g, ft.LIGHTS, 0)
    assert first() == [gate.bid, b.bid]


def test_two_villagers_at_the_lights_at_most_and_never_two_at_one():
    g = village(3)
    for b in [b for b in g.buildings.values() if b.kind in fv.BURN][:5]:
        b.hp = b.max * 0.4
        g._side_sees_buildings(H, only=[b], force=True)
    want(g, ft.LIGHTS, 1)
    seen = set()
    for _ in range(20 * 90):
        g.step(DT)
        crew = [v.job for v in folk(g) if v.aim == ft.LIGHTS]
        assert len(crew) <= 2 and len(set(crew)) == len(crew)
        seen |= set(crew)
        if not g.mend_list:
            break
    assert len(seen) >= 3 and not g.mend_list


def test_low_wood_for_tonights_lamps_is_gathered_first():
    g = village(wood=0, water=0)
    (v,) = idle(g)
    by_hand(g, v)
    for o in folk(g, fang.VILLAGER):
        o.job = ("hold", o.x, o.y)
    want(g, ft.WATER, 400)
    want(g, ft.LIGHTS, 1)
    assert g.lamp_wood() > 0
    one_pass(g)
    assert v.aim == ft.WOOD and ft.WOOD not in g.targets
    g.res["wood"] = g.lamp_wood() + 24
    one_pass(g)
    assert v.aim is None


# ------------------------------------------------------------------------------------------- the night (Done means 10)
def test_from_the_recall_to_dawn_no_stock_work():
    g = village()
    night(g)
    g.res.update(wood=0, water=0)
    was = jobs(g)
    want(g, ft.WOOD, 100)
    want(g, ft.WATER, 100)
    one_pass(g, 4)
    assert jobs(g) == was and g.target_code == {ft.WOOD: ft.DAWN, ft.WATER: ft.DAWN}


def test_a_stock_still_short_keeps_its_villagers_over_the_night():
    g = village(wood=0)
    v = held(g, ft.WOOD)
    want(g, ft.WOOD, 400)
    g.t = g._night_times()[1] - 1.0
    for _ in range(60):
        g.res["wood"] = 100  # (the lamps burn)
        g.step(DT)
    assert v.uid in g.dusk_jobs and v.aim == ft.WOOD and g._work_of(v) == "wood"
    g.res["wood"] = 900
    one_pass(g)
    assert v.aim is None and v.uid in g.dusk_jobs and v.job[0] == "hold"  # full: other work at dawn, it stays in


def test_at_night_only_who_is_in_and_in_the_light_takes_a_weapon():
    g = village()
    night(g)
    v, *rest = folk(g, fang.VILLAGER)
    door = g.storehouses()[0].door
    for o in rest:
        g.give_by_hand("h0", o)
    want(g, ft.BOW, 9)
    v.x, v.y = door
    g.dusk_jobs[v.uid] = ("gather", 0)
    row, light = next((r, l) for r, l in g.hrows.values() if l is not None)
    g.buildings[row[0]].light[:3] = round(door[0], 1), round(door[1], 1), 18.0  # this one hangs over the door
    g.lights[:] = [g.buildings[row[0]].light]
    far = {bid: (r, None) for bid, (r, l) in g.hrows.items()}
    known = dict(g.hrows)
    g.hrows, g.hknown_ver = {bid: e for bid, e in far.items() if bid != row[0]}, g.hknown_ver + 1
    one_pass(g, 4)
    assert not g._arming and g.target_code[ft.BOW] == ft.DAWN  # the door lies in the dark
    g.hrows, g.hknown_ver = {**far, row[0]: (row, light)}, g.hknown_ver + 1
    v.x += 60
    one_pass(g, 3)
    assert not g._arming  # the door is lit, the villager isn't
    v.x -= 60
    del g.dusk_jobs[v.uid]
    one_pass(g)
    assert not g._arming  # still out at work
    g.dusk_jobs[v.uid] = ("gather", 0)
    one_pass(g)
    assert list(g._arming) == [v.uid] and v.uid not in g.dusk_jobs
    g.hrows = known


def test_a_light_in_the_dark_waits_for_dawn():
    g = village()
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    b = next(b for r in range(30, 60, 2) if (b := g.place_building("torch", vx + r, vy, done=True)) is not None)
    b.hp = b.max * 0.5
    g._side_sees_buildings(H, only=[b], force=True)
    night(g)
    want(g, ft.LIGHTS, 1)
    b.light[3] = 0  # it is out: nothing lights the spot
    g._mend_stand(b.bid)
    one_pass(g, 4)
    assert g.target_code[ft.LIGHTS] == ft.DAWN and not [v for v in folk(g) if v.aim == ft.LIGHTS]
    b.light[3] = 1
    g._mend_stand(b.bid)
    one_pass(g)
    assert [v.job for v in folk(g) if v.aim == ft.LIGHTS] == [("repair", b.bid)] and g.light_rate() == 0.5


# ------------------------------------------------------------------------------------------- the reason
def test_a_reason_shows_once_it_held_two_seconds():
    g = village()
    want(g, ft.WOOD, 100)
    assert g.target_code == {ft.WOOD: ft.ON_IT}
    for code, t, shown in ((2, 0, 1), (2, 1, 1), (3, 1, 1), (2, 1, 1), (2, 1, 1), (2, 1, 2), (None, 1, 2), (1, 1, 2), (1, 2, 1)):
        g.t += t * g._f()
        g._target_says(ft.WOOD, code)
        assert g.target_code[ft.WOOD] == shown


def test_no_storehouse():
    g = village(wood=0)
    for b in g.storehouses():
        lose(g, b)
    want(g, ft.WOOD, 100)
    want(g, ft.BOW, 9)
    one_pass(g, 4)
    assert g.target_code == {ft.WOOD: ft.NO_HOUSE, ft.BOW: ft.NO_HOUSE} and g._tg_on


# ------------------------------------------------------------------------------------------- what the village knows (ST-R9)
@pytest.mark.parametrize("trade", ["idle", "bowman", "gatherer", "arming", "at a light"])
def test_a_death_nobody_saw_changes_no_target(trade):
    """Same `tg`, events, stock, forge and who was sent, for as long as the village doesn't know."""
    from arcade.tests.test_fang_unseen import World
    worlds = []
    for fate in ("alive", "left"):
        w = World("bowman" if trade == "bowman" else "idle", "alive", after=-60.0 if trade != "arming" else 5.0)
        g, v = w.g, w.w
        g.res.update(wood=0)
        for u in folk(g):
            if u is not v:
                g.give_by_hand("h0", u)
        if trade == "gatherer":
            v.job, v.aim = ("gather", g._nearest_node("wood", v.x, v.y)["i"]), ft.WOOD
        if trade == "arming":
            g.res["wood"] = 900
            v.aim = ft.BOW
            g._start_arm(v, "bow", None, "paid", then=("hold", v.x, v.y))
        if trade == "at a light":
            v.mend_base, v.job, v.aim = v.job, ("repair", torch(g).bid), ft.LIGHTS
        for k, n in ((ft.LIGHTS, 1), (ft.BOW, 4), (ft.WOOD, 100), (ft.SIZE, 20)):
            g._set_target("h0", k, n)
        g.fx = []
        w.home[v.uid] = (v.x, v.y)
        if fate == "left":
            g.kill(v.uid, by=unit(g, "v0").uid)
            assert g.away and not g.dead_known
        worlds.append(w)
    a, b = worlds
    for tick in range(int(30 * a.g._f() * a.g.TICK)):
        got = []
        for w in worlds:
            w.step()
            if w.g.tick_no % 2 == 0:
                w.g._tg_first.add("h0")
                v = w.g.view("h0")
                others = [(u.uid, u.aim, u.kind, (u.job or ("",))[0]) for u in folk(w.g) if u.uid != w.w.uid]
                got.append((v["tg"], v["r"], dict(w.g.res), others, [e for e in w.g.fx if w.g.fx_visible("h0", e)]))
            w.g.fx = []
        if got:
            assert got[0] == got[1], (trade, tick)
    assert b.g.away


@pytest.mark.parametrize("hurt", [False, True], ids=["fallen", "hurt"])
def test_a_light_broken_unseen_changes_nothing_until_they_see_it(hurt):
    from arcade.tests.test_fang_unseen import World
    worlds = []
    for broken in (False, True):
        w = World("idle", "alive")
        g = w.g
        x0, y0, x1, y1 = (int(c) for c in g.play)
        people = [u for u in g.units.values() if u.side == H]
        b = next(b for x in range(x0 + 5, x1 - 4, 4) for y in range(y0 + 5, y1 - 4, 4)  # a burning light shows 30 m off
                 if all(math.hypot(u.x - x, u.y - y) > 34 for u in people)
                 and (b := g.place_building("torch", x, y, done=True)) is not None)
        g._side_sees_buildings(H, only=[b], force=True)
        for k, n in ((ft.LIGHTS, 1), (ft.WOOD, 100)):
            g._set_target("h0", k, n)
        for _ in range(2):
            w.step()
        g.fx = []
        if broken and hurt:
            b.hp = b.max * 0.3
        elif broken:
            g.destroy_building(b.bid)
        worlds.append((w, b))
    for tick in range(20 * 15):
        got = []
        for w, _ in worlds:
            w.step()
            g = w.g
            g._tg_first.add("h0"), g._vc_first.add("h0")
            v = g.view("h0")
            got.append((v["tg"], v["vc"], v["r"], dict(g.res), [(u.uid, u.aim, u.job) for u in folk(g)],
                        [e for e in g.fx if g.fx_visible("h0", e)]))
            g.fx = []
        assert got[0] == got[1], tick
    w, b = worlds[1]
    if hurt:
        w.g._side_sees_buildings(H, only=[b], force=True)
        assert w.g.mend_list and w.g.mend_list[0][2] == b.bid
    else:
        assert not w.g._light_places
        w.home[w.h0.uid] = w.g._walkable(b.cx, b.cy + 4)
        for _ in range(20):
            w.step()
        assert w.g._light_places or w.g.light_sites  # now they know


# ------------------------------------------------------------------------------------------- what it costs (ST-R5)
def busy_village():
    """6v6 at the most, forty damaged buildings, ten builders, twelve repairers, all ten targets short."""
    from arcade.tests.test_fang_build import busy
    g, _ = busy()
    g._town_choose = lambda *a, **k: None
    g.res.update(wood=300, stone=100, food=150, water=150)
    for k in range(10):
        g._set_target("h0", k, g.target_cap(k))
    g._line_wood(g._town_count())  # the plan's pieces are laid out once a plan, by its builders' first pass or the bots
    g._tg_line = (None, [])
    return g


def test_a_pass_is_within_half_a_millisecond_and_a_tick_within_its_share():
    def run():
        g = busy_village()
        out = []
        for _ in range(200):
            g.t += DT
            g.tick_no += 1
            t0 = time.thread_time()
            if g._tg_on:
                g._targets_tick()
            out.append(1000 * (time.thread_time() - t0))
        assert g.tg_passes >= 9
        return out
    ticks = tickwise_min(run)
    print(f"\nthe targets a tick: mean {statistics.mean(ticks):.4f} ms (share 0.03), a pass at most {max(ticks):.3f} ms (0.5)")
    assert max(ticks) <= 0.5 * perf_scale() and statistics.mean(ticks) <= 0.03 * perf_scale()


# ------------------------------------------------------------------------------------------- bots (ST-R2, R3)
def test_a_pass_where_every_target_looks_for_somebody_is_within_half_a_millisecond():
    """The same village four people under the most, nobody at the food and forty of them free, but placed a moment ago: every
    target looks through them all and finds nobody, village size too."""
    picks = []

    def run():
        g = busy_village()
        g.res.update(wood=390, stone=190, food=150, water=150)
        vs = [v for v in folk(g, fang.VILLAGER) if not v.plan]
        for v in vs[-4:]:
            g.units.pop(v.uid)
        for i, v in enumerate(vs[:-4]):
            g._mend_clear(v)
            work(g, v, ("wood", "water", "stone")[i % 3])
        pick = g._pick

        def counted(p, k, *a):
            picks.append((k, len(p.may)))
            return pick(p, k, *a)
        g._pick = counted
        real = g._line_wood
        g._line_wood = lambda p: real(p) * 0  # worked out, but nothing set aside: the soldier targets look too
        out = []
        for _ in range(12):
            g.t += 1.0
            g._size_sent = -1e9
            for v in folk(g, fang.VILLAGER):
                v.aim_t = g.t
            t0 = time.thread_time()
            g._targets_pass()
            out.append(1000 * (time.thread_time() - t0))
        assert not g._arming and not g.settlers
        return out
    passes = tickwise_min(run, 7)
    assert picks.count((ft.SIZE, 40)) >= 12 and {k for k, _ in picks} >= {*ft.ARMS, ft.FOOD, ft.SIZE}
    print(f"\nevery target looks through 40: mean {statistics.mean(passes):.3f} ms a pass, at most {max(passes):.3f} ms (0.5), "
          f"{len(picks) // 84} looks")
    assert max(passes) <= 0.5 * perf_scale()


def test_a_village_stays_a_persons_when_they_all_went():
    g = game(humans=2)
    want(g, ft.WOOD, 100)
    for pid in ("h0", "h1"):
        g.set_connected(pid, False)
    fall(g, "h0")
    day = g.static()["day_s"]
    for t in (day / 2, day + 20, day + g.static()["night_s"] + 5):
        g.t = t
        assert not g.bot_village()
    assert g.targets == {ft.WOOD: 100}


def test_a_village_of_bots_has_no_targets_and_no_pass():
    from arcade.tests.test_fang_town import game as town
    g = town(humans=0, vampires=0, bots=2)
    assert g.bot_village()
    want(g, ft.WOOD, 100)
    lose(g, torch(g))
    for _ in range(100):
        g.step(DT)
    assert g.targets == {} and g.tg_passes == 0 and not g._tg_on and g._light_places == []


# ------------------------------------------------------------------------------------------- the lines (ST-R12)
def lines(g, k="tgset"):
    out = [e for e in g.fx if e["k"] == k]
    g.fx = [e for e in g.fx if e["k"] != k]
    return out


def wait(g, s):
    """s seconds of the lines' own clock; [(when, line), ...]."""
    out = []
    for _ in range(round(s / DT)):
        g.t += DT
        g._edits_told()
        out += [(g.t, e) for e in lines(g)]
    return out


def test_an_edit_is_said_at_once_to_the_whole_team():
    g = village(3)
    want(g, ft.BOW, 4)
    (e,) = lines(g)
    assert {k: e[k] for k in "niab"} == {"n": "Hero 0", "i": ft.BOW, "a": 0, "b": 4}
    assert [p for p in ("h0", "h1", "h2", "v0", WATCHER) if g.fx_visible(p, e)] == ["h0", "h1", "h2"]
    want(g, ft.BOW, 4, "h1")
    assert lines(g) == []  # the same number
    wait(g, 2.1)
    want(g, ft.BOW, 0, "h1")
    (e,) = lines(g)
    assert (e["n"], e["a"], e["b"]) == ("Hero 1", 4, 0)


def test_one_line_a_player_and_target_in_two_seconds_first_old_last_new():
    g = village()
    want(g, ft.BOW, 4)
    lines(g)
    for n in (5, 6, 7):
        want(g, ft.BOW, n)
    assert lines(g) == []
    ((t, e),) = wait(g, 3)
    assert (e["a"], e["b"]) == (4, 7)
    want(g, ft.BOW, 9)
    want(g, ft.BOW, 7)
    assert wait(g, 3) == []  # there and back: nothing to say


def test_of_two_players_the_last_line_is_the_number_that_stands():
    g = village(3)
    want(g, ft.BOW, 4)
    lines(g)
    want(g, ft.BOW, 7)  # waits: h0 spoke just now
    want(g, ft.BOW, 9, "h1")  # so this one waits behind it
    assert lines(g) == []
    want(g, ft.BOW, 5)
    said = [(e["n"], e["a"], e["b"]) for _, e in wait(g, 5)]
    assert said[-1] == ("Hero 0", 9, 5) and g.targets[ft.BOW] == 5 and len(said) == 2


def test_six_people_at_all_ten_for_ten_seconds():
    """Done means 11."""
    g = village(6)
    said = []
    for i in range(200):
        g.t += DT
        for j in range(6):
            g.command(f"h{j}", {"t": "target", "k": (i + 3 * j) % 10, "n": 10 * ((i * 7 + j) % 40)})
        g._edits_told()
        said += [(g.t, e) for e in lines(g)]
    in_time = list(said)
    said += wait(g, 40)
    assert g._edit_wait == {} and in_time
    for t, _ in said:
        assert sum(0 <= u - t < 1.0 - 1e-6 for u, _ in said) <= 2
    per = {}
    for t, e in said:
        per.setdefault((e["n"], e["i"]), []).append(t)
    assert all(b - a >= 2.0 - 1e-6 for ts in per.values() for a, b in zip(ts, ts[1:]))
    last = {e["i"]: e["b"] for _, e in said}
    assert all(last[k] == g.targets.get(k, 0) for k in last) and set(g.targets) <= set(last)


def test_two_edits_in_one_tick():
    g = village(2)
    g.command("h0", {"t": "target", "k": ft.AXE, "n": 3})
    g.command("h1", {"t": "target", "k": ft.AXE, "n": 2})
    assert g.targets == {ft.AXE: 2} and [(e["n"], e["a"], e["b"]) for e in lines(g)] == [("Hero 0", 0, 3), ("Hero 1", 3, 2)]


def test_the_reason_goes_to_the_setter_once_a_target_a_day():
    g = village(2)
    by_hand(g)
    has = g._town_count().have[ft.SWORD]
    want(g, ft.SWORD, has + 3, "h1")
    one_pass(g, 3)
    assert g.target_code[ft.SWORD] == ft.NOBODY
    one_pass(g, math.ceil(20 * g._f()) - 2)
    assert lines(g, "tgwait") == []
    one_pass(g, 3)
    (e,) = lines(g, "tgwait")
    assert {k: e[k] for k in ("to", "i", "a", "b", "c")} == {"to": "h1", "i": ft.SWORD, "a": has, "b": has + 3, "c": ft.NOBODY}
    assert [p for p in ("h0", "h1", "v0", WATCHER) if g.fx_visible(p, e)] == ["h1"]
    one_pass(g, 60)
    assert lines(g, "tgwait") == []
    g.day += 1
    one_pass(g)
    assert len(lines(g, "tgwait")) == 1


def test_nobody_hears_the_reason_when_the_setter_is_gone():
    g = village(2)
    by_hand(g)
    want(g, ft.SWORD, 3, "h1")
    g.set_connected("h1", False)
    one_pass(g, 60)
    assert lines(g, "tgwait") == []
    g.set_connected("h1", True)
    one_pass(g)
    assert len(lines(g, "tgwait")) == 1


@pytest.mark.parametrize("code", range(16))
def test_only_reasons_a_player_can_mend_are_said(code):
    g = village()
    want(g, ft.WOOD, 100)
    g.target_code[ft.WOOD] = code
    for _ in range(40):
        g.t += 1.0
        g._target_waits(g._town_count(), ft.WOOD)
    assert bool(lines(g, "tgwait")) == (code in (2, 3, 4, 5, 7, 9, 10, 12, 13, 14))


@pytest.mark.parametrize("what", ["edit", "reason"])
def test_no_line_reaches_a_vampire_or_a_watcher(what):
    def talk(g):
        g._targets_tick = lambda: None
        want(g, ft.WOOD, 100)
        if what == "reason":
            g.target_code[ft.WOOD] = ft.NOBODY
            g._tg_stuck[ft.WOOD] = -1e9
            g._target_waits(g._town_count(), ft.WOOD)
    x, _ = assert_vampire_blind(talk, lambda g: None, humans=2, ticks=60)
    for end in (None, {"side": H}):
        x.result = end
        for e in ({"k": "tgset", "side": H, "n": "A", "i": 1, "a": 0, "b": 1}, {"k": "tgwait", "side": H, "to": "h0", "i": 1}):
            assert not x.fx_visible("v0", e) and not x.fx_visible(WATCHER, e)
