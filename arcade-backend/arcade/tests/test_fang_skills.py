"""Of Fire and Fang, villager skills and jobs given by hand (docs/arcade/of-fire-and-fang.md "Numbers (VS)" items 1, 2 and
8, docs/tech VS-R1 to R4, R7, R8, R12, R13, R21, R22; build plan step 17a). Set-up states only, no matches."""
import math
import pathlib
import re
import statistics
import time

import pytest

from arcade.games import fang, fang_maps
from arcade.games import fang_skills as sk
from arcade.games import fang_village as fv
from arcade.tests.fang_leaks import WATCHER, assert_human_blind, assert_vampire_blind
from arcade.tests.test_fang_repair import (DT, FALL, H, V, alone, at_work, build, clock, game, mend_time, order, said, see, step,
                                           workers)
from arcade.tests.fang_line import line_items
from arcade.tests.timing import perf_scale

CARP = sk.CARPENTER
WORK = range(5)


def train(g, u, i, s):
    """u's skill i at s (1: as good as)."""
    w = 1e9 if s >= 1 else -sk.SKILL_T[i] * math.log(1.0 - s)
    g.credit(u, i, w - u.sk_w[i])


def frozen(g):
    """Skills stay as they are from here on: the brief's tables are at a fixed skill."""
    g.credit = lambda u, i, w: None


def spy_credit(g):
    calls, real = [], g.credit
    g.credit = lambda u, i, w: (calls.append((u.uid, i, w)), real(u, i, w))
    return calls


def node(g, kind):
    return next(n for n in g.nodes if n["kind"] == kind and (kind != "berries" or n["amt"] > 0))


def gatherer(g, kind, s=None):
    """A worker at the node of `kind`, everybody else idle."""
    v = workers(g)[0]
    for u in g.units.values():
        if u.side == H and u.pid is None:
            u.job, u.carry = None, None
    if s is not None:
        for i in WORK:
            train(g, v, i, s)
    n = node(g, kind)
    v.job, v.work = ("gather", n["i"]), 0.0
    g._groups = {}
    st = g._wood_stand(v, n)[:2] if kind == "wood" else (n["sx"], n["sy"])
    v.x, v.y = st
    return v


def load_time(g, v, most=12.0):
    t0 = g.t
    while not v.carry:
        assert g.t - t0 < most
        step(g)
    return g.t - t0


def hero(g, pid="h0"):
    return g.units[g.by_pid[pid]]


def cmd(g, vs, c, tgt=None, pid="h0"):
    """A command act of the player, their hero beside the first picked."""
    h = hero(g, pid)
    h.x, h.y = vs[0].x, vs[0].y
    g.fx, g._follow_t = [], {}
    g.command(pid, {"t": "cmd", "v": [v.uid for v in vs], "c": c, **({"tgt": tgt} if tgt is not None else {})})


def follow(g, v, pid="h0"):
    h = hero(g, pid)
    h.x, h.y = v.x, v.y
    g._follow_t = {}
    g.command(pid, {"t": "follow", "v": [v.uid]})
    assert v.leader == h.uid


def site(g, kind="wall", i=0, owner="h0"):
    """A paid building site on the village's ring."""
    it = [x for x in line_items(g) if g.can_place(kind, x["x"], x["y"], f=x["f"]) is None][i]
    b = g.place_building(kind, it["x"], it["y"], f=it["f"], pay=True, owner=owner)
    assert b is not None
    return b


def builder(g, b, v=None):
    v = v or workers(g)[0]
    v.carry, v.job = None, ("build", b.bid)
    v.x, v.y = b.door
    return v


# ------------------------------------------------------------------------------------------------ VS-R1 the values
def test_nine_values_on_townspeople_and_none_on_anybody_else():
    g = game()
    assert sk.SKILLS == ("lumberjack", "mason", "hunter", "carpenter", "blacksmith", "bow", "sword", "axe", "pike")
    assert sk.SKILL_T == (120, 90, 90, 80, 60, 40, 40, 40, 40)
    for u in g.units.values():
        if u.kind in (fang.VILLAGER, fang.SOLDIER):
            assert u.sk == [0.0] * 9 and u.sk_w == [0.0] * 9
        else:
            assert u.sk is None and u.sk_w is None


@pytest.mark.parametrize("i,loads,s", [(0, 9, 0.31), (0, 39, 0.80), (1, 7, 0.32), (1, 29, 0.80), (2, 7, 0.32), (2, 29, 0.80)])
def test_the_loads_to_a_title_and_to_a_master(i, loads, s):
    g = game()
    v = workers(g)[0]
    for _ in range(loads):
        g.credit(v, i, fv.LOAD_S)
    assert v.sk[i] == pytest.approx(s, abs=0.005) and sum(1 for x in v.sk if x) == 1


@pytest.mark.parametrize("i,w,s", [(CARP, 29, 0.30), (CARP, 129, 0.80), (4, 97, 0.80)])
def test_the_seconds_to_a_title_and_to_a_master(i, w, s):
    assert sk.skill_at(i, w) == pytest.approx(s, abs=0.005)


def test_the_same_work_in_one_go_or_in_100_pieces_is_the_same_skill():
    g = game()
    a, b = workers(g)[:2]
    g.credit(a, CARP, 60.0)
    for _ in range(100):
        g.credit(b, CARP, 0.6)
    assert a.sk[CARP] == pytest.approx(b.sk[CARP], abs=1e-9)
    assert sk.skill_at(CARP, 1e9) == 1.0


def test_only_credit_writes_a_skill():
    """One writer (VS-R1): so nothing makes one fall, and the titles change in one place."""
    games = pathlib.Path(sk.__file__).parent
    hits = [(p.name, m.group(0)) for p in games.glob("*.py") for m in re.finditer(r"\.sk(_w)?\[[^\]]*\] *[-+*]?=(?!=)", p.read_text())]
    assert sorted(hits) == [("fang_skills.py", ".sk[i] ="), ("fang_skills.py", ".sk_w[i] +=")]
    text = "".join(p.read_text() for p in games.glob("fang*.py"))
    assert len(re.findall(r"\.title = ", text)) == 2 and text.count("self.titles[") == 1  # (one is Unit's 0)


# ------------------------------------------------------------------------------------------------ VS-R2 what counts
@pytest.mark.parametrize("kind,i", [("wood", 0), ("stone", 1), ("berries", 2), ("water", None)])
@pytest.mark.parametrize("s", [None, 1.0])
def test_a_load_counts_5_s_as_it_is_picked_up_at_any_skill_and_water_never(kind, i, s):
    g = game()
    v = gatherer(g, kind, s)
    calls = spy_credit(g)
    full = node(g, kind)["amt"]
    load_time(g, v)
    assert calls == ([] if i is None else [(v.uid, i, 5.0)])
    assert v.carry == (kind, fv.CARRY if full is None else min(fv.CARRY, full))  # the load is the same at any skill
    if s is None:
        assert [k for k in range(9) if v.sk[k]] == ([] if i is None else [i])


def test_a_carcass_is_a_hunters_load():
    for s, secs in ((0.0, 5.0), (0.3, 5 / 1.3), (1.0, 2.5)):
        g = game()
        v = gatherer(g, "water", s)
        a = next(u for u in g.units.values() if u.herd is not None and u.alive)
        v.x, v.y, v.job = a.x, a.y, ("hunt", a.herd, False, a.uid)
        calls = spy_credit(g)
        assert load_time(g, v) == pytest.approx(secs, abs=0.11)
        assert v.carry == ("meat", fv.ANIMAL_FOOD) and calls == [(v.uid, 2, 5.0)]


def test_idle_and_walking_villagers_are_never_credited_and_no_skill_ever_falls():
    g = game(humans=6, vampires=6)
    while len(workers(g)) + sum(u.kind == fang.SOLDIER for u in g.units.values()) < fang.MAX_VILLAGERS:
        g.spawn(fang.VILLAGER, H, *g._walkable(*g.m["village"]["storehouse"]))
    vs = [u for u in g.units.values() if u.sk is not None]
    for n, v in enumerate(vs):
        for i in range(9):
            train(g, v, i, 0.1 * (i + 1))
        v.job = None if n % 2 else ("hold", v.x + 5, v.y)
    was, calls = [list(v.sk) for v in vs], spy_credit(g)
    step(g, 100)
    for day in range(5):  # upkeep, hunger, the night's recall and the morning
        g.res.update(food=999, water=999)
        for a, b in (("day", "dusk"), ("dusk", "night"), ("night", "dawn"), ("dawn", "day")):
            g.on_phase(a, b)
    assert calls == [] and [list(v.sk) for v in vs] == was


def test_one_second_of_work_is_at_most_one_credit_a_worker():
    for s in (0.0, 0.5, 1.0):
        g = game()
        g.res.update(wood=999, stone=999)
        v = builder(g, site(g, "gate"))
        train(g, v, CARP, s)
        v.sk_due = 0.0
        frozen(g)
        calls = spy_credit(g)
        step(g, 60)
        assert 2 <= len(calls) <= 3  # 3 s of its own time


@pytest.mark.parametrize("s", [0.0, 0.3, 0.8, 1.0])
def test_a_wall_counts_4_s_however_fast_it_goes_up(s):
    g = game()
    b = site(g)
    v = builder(g, b)
    train(g, v, CARP, s)
    frozen(g)
    calls = spy_credit(g)
    step(g, 90)
    assert b.done and v.job[0] == "hold" and v.sk_due == 0.0
    assert sum(w for _, _, w in calls) == pytest.approx(4.0) and {i for _, i, _ in calls} == {CARP}


def test_two_on_one_site_split_the_work():
    g = game()
    b = site(g)
    a, c = workers(g)[:2]
    for v in (a, c):
        builder(g, b, v)
        v.x, v.y = b.door
    c.hungry = 1
    calls = spy_credit(g)
    step(g, 120)
    got = {u: sum(w for x, _, w in calls if x == u) for u in (a.uid, c.uid)}
    assert b.done and sum(got.values()) == pytest.approx(4.0) and got[c.uid] < got[a.uid]


@pytest.mark.parametrize("t", [100.0, FALL + 60])
def test_a_repair_counts_the_progress_made_by_day_and_by_night(t):
    g = game()
    g.res.update(wood=999, stone=999)
    b = build(g, hp=0.5)
    clock(g, t)
    calls = spy_credit(g)
    v = at_work(g, b)
    secs = mend_time(g, b, v)
    step(g)
    assert sum(w for _, i, w in calls if i == CARP) == pytest.approx(4.0)  # half of 2 x 4 s
    assert secs > 7 if t > FALL else secs < 4.1


# ------------------------------------------------------------------------------------------------ VS-R3 nothing from nothing
def test_building_and_cancelling_always_costs_the_share_that_was_worked():
    g = game()
    alone(g)
    g.res["wood"] = 999
    for _ in range(20):
        was = g.res["wood"]
        b = site(g)
        v = builder(g, b)
        step(g, 30)
        share = b.progress()
        assert 0 < share < 1 and g.cancel_site("h0", b.bid)
        assert was - g.res["wood"] >= share * 10 - 1e-9
    assert v.sk[CARP] > 0


def test_building_and_tearing_down_a_torch_always_costs_wood_and_tearing_down_trains_nobody():
    g = game()
    alone(g)
    g.res["wood"] = 999
    v = workers(g)[0]
    for _ in range(20):
        was = g.res["wood"]
        b = build(g, "torch")  # finished, at its full price here
        g.res["wood"] = was - fv.COST["torch"]["wood"]
        v.x, v.y, v.job, v.carry = *b.door, ("teardown", b.bid), None
        step(g, 80)
        assert b.bid not in g.buildings and g.res["wood"] < was
    assert v.sk == [0.0] * 9 and v.sk_due == 0.0


def test_a_repair_the_stock_cant_pay_trains_nobody():
    g = game()
    b = build(g, hp=0.2)
    v = at_work(g, b)
    g.res["wood"] = 0
    b.owe = {"wood": 0.999}
    g._stands_tick = lambda: None
    calls = spy_credit(g)
    step(g, 40)
    assert calls == [] and v.sk_due == 0.0 and b.hp == pytest.approx(0.2 * b.max)


# ------------------------------------------------------------------------------------------------ VS-R4 speed
@pytest.mark.parametrize("kind", ["wood", "stone", "berries", "water"])
def test_the_time_at_the_node(kind):
    for s, secs in ((0.0, 5.0), (0.3, 3.85), (0.8, 2.78), (1.0, 2.5)):
        g = game()
        assert load_time(g, gatherer(g, kind, s)) == pytest.approx(5.0 if kind == "water" else secs, abs=0.11)


def test_the_walk_home_with_a_load():
    g = game()
    v = workers(g)[0]
    for s, m in ((0.0, 0.7), (0.3, 0.79), (0.8, 0.94), (1.0, 1.0)):
        for i in WORK:
            v.sk_w[i] = 0.0
            train(g, v, i, s)
        for load in ("wood", "stone", "berries", "meat", "water"):
            v.carry = (load, 12)
            g._villager(v, 0.0, 1.0, False)
            assert v.mult == pytest.approx(0.7 if load == "water" else m) and v.mult <= 1.0
            assert v.mult == g.walk_mult(v) == g.carry_mult(v)
    v.hungry = 1
    assert g.walk_mult(v) == pytest.approx(0.7 * 0.75)
    v.carry = None
    assert g.walk_mult(v) == 0.75


def test_only_the_skill_of_that_load_helps():
    g = game()
    v = workers(g)[0]
    train(g, v, 0, 1.0)
    v.carry = ("stone", 12)
    assert g.walk_mult(v) == 0.7
    v.carry = ("wood", 12)
    assert g.walk_mult(v) == 1.0


def test_the_estimates_of_the_way_home_know_the_skill():
    """VS-R4: else a master goes home too early."""
    g = game()
    clock(g, FALL - 30)
    v = workers(g)[0]
    v.carry = ("wood", 12)
    slow = g.walk_home_s(v)
    train(g, v, 0, 1.0)
    assert g.walk_home_s(v) == pytest.approx(0.7 * slow)
    v.carry = None  # a default hunter still out: its load takes 2.5 s, not 5
    home = min(math.hypot(b.cx - v.x, b.cy - v.y) for b in g.storehouses()) / fang_maps.WALK_SPEED
    g.phase, g.left = "day", fv.HUNT_HOME_S + home + 4.0
    assert g._hunt_home(v, 1.0)
    train(g, v, 2, 1.0)
    assert not g._hunt_home(v, 1.0)


@pytest.mark.parametrize("d,x", [(28, 1.31), (42, 1.28), (17, 1.36)])
def test_what_a_master_gathers_more(d, x):
    assert fv.gather_trip_s(d) / fv.gather_trip_s(d, s=1.0) == pytest.approx(x, abs=0.01)


@pytest.mark.parametrize("kind", ["wall", "gate"])
def test_building_is_faster_and_nothing_else_changes(kind):
    out = []
    for s in (0.0, 0.3, 0.8, 1.0):
        g = game()
        g.res.update(wood=100, stone=100)
        b = site(g, kind)
        v = builder(g, b)
        train(g, v, CARP, s)
        frozen(g)
        t0 = g.t
        while not b.done:
            step(g)
        assert g.t - t0 == pytest.approx(fv.BUILD_S[kind] / (1 + s), abs=0.11)
        out.append((dict(g.res), round(b.hp, 6), b.max))
    assert out == [out[0]] * 4 and out[0][1] == out[0][2]


def test_mending_a_wall_from_nothing_by_day():
    for s, secs in ((0.0, 8.0), (0.3, 6.15), (0.8, 4.44), (1.0, 4.0)):
        g = game()
        g.res["wood"] = 100
        b = build(g, hp=1e-6)
        v = at_work(g, b)
        alone(g, v)
        train(g, v, CARP, s)
        frozen(g)
        assert mend_time(g, b, v) == pytest.approx(secs, abs=0.11)
        assert 100 - g.res["wood"] + b.owe["wood"] == pytest.approx(5.0, abs=1e-4)  # the price is the same


def test_tearing_down_is_as_before_at_any_skill():
    times = []
    for s in (0.0, 1.0):
        g = game()
        b = build(g, "gate")
        v = workers(g)[0]
        train(g, v, CARP, s)
        v.x, v.y, v.job, v.carry = *b.door, ("teardown", b.bid), None
        t0 = g.t
        while b.bid in g.buildings:
            step(g)
        times.append(g.t - t0)
    assert times[0] == pytest.approx(times[1])


# ------------------------------------------------------------------------------------------------ VS-R12 given by hand
def give_wood(g, v):
    cmd(g, [v], "gather", {"id": node(g, "wood")["i"]})


GIVEN = {
    "gather": give_wood,
    "hunt": lambda g, v: cmd(g, [v], "hunt", {"id": next(i for i in range(len(g.m["herds"])) if g.herd_alive(i))}),
    "build": lambda g, v: cmd(g, [v], "build", {"id": site(g).bid}),
    "guard": lambda g, v: cmd(g, [v], "guard", {"x": v.x, "y": v.y}),
    "repair": lambda g, v: order(g, [v]),
    "teardown": lambda g, v: cmd(g, [v], "teardown", {"id": owned(g).bid}),
}


def owned(g):
    b = build(g)
    b.owner = "h0"
    return b


@pytest.mark.parametrize("what", sorted(GIVEN))
def test_every_command_of_a_player_marks_who_it_was_given_to(what):
    g = game()
    v, w = workers(g)[:2]
    GIVEN[what](g, v)
    assert v.by_hand and not w.by_hand
    assert g.view("h0")["bh"] == [v.uid]


@pytest.mark.parametrize("o", ["gather", "hunt", "build", "place", "upgrade", "arm"])
def test_every_order_to_a_follower_marks_the_one_that_got_it(o):
    g = game()
    g.res.update(wood=500, stone=500)
    v, w = workers(g)[:2]
    follow(g, v)
    follow(g, w)
    assert not v.by_hand and not w.by_hand  # following is no job
    h = hero(g)
    g._follow_t = {}
    if o in ("gather", "hunt"):
        at = node(g, "wood") if o == "gather" else next(hd for i, hd in enumerate(g.m["herds"]) if g.herd_alive(i))
        g.command("h0", {"t": "order", "o": o, "x": at["x"], "y": at["y"]})
    elif o == "build":
        b = site(g)
        h.x, h.y = b.cx, b.cy
        g.command("h0", {"t": "order", "o": "build"})
    elif o == "place":
        it = line_items(g)[0]
        h.x, h.y = it["x"], it["y"] + 5
        g.command("h0", {"t": "place", "k": "wall", "x": it["x"], "y": it["y"], "f": 0 if it["ax"] else 1})
    elif o == "upgrade":
        b = build(g)
        h.x, h.y = b.cx, b.cy
        g.command("h0", {"t": "upgrade", "b": b.bid})
    else:
        g.command("h0", {"t": "arm", "w": "sword"})
    assert [v.by_hand, w.by_hand].count(True) == 1
    assert next(u for u in (v, w) if u.by_hand).job[0] in (o, "build", "upgrade")


def test_a_bots_orders_mark_nobody():
    g = game(humans=1, bots=1)
    bot = next(u for u in g._players() if u.pid in g.bots and u.side == H)
    v, w = workers(g)[:2]
    bot.x, bot.y = v.x, v.y
    g.follow_act(bot, {"v": [v.uid]})
    g._assign(bot, ("build", site(g).bid), v.x, v.y)
    g.cmd_act(bot, {"v": [w.uid], "c": "guard", "tgt": {"x": v.x, "y": v.y}})
    g.order_mend(None, [w])
    g.arm_unit(workers(g)[3], "sword", None)
    assert v.job[0] == "build" and w.mend and not any(u.by_hand for u in g.units.values())


def _recalled(g, v):
    clock(g, FALL - 5)
    g._dusk_tick()
    g.dusk_check(v)
    assert v.uid in g.dusk_jobs and v.job[0] == "hold"


def _dawn(g, v):
    _recalled(g, v)
    clock(g, FALL + fang_maps.NIGHT_S + 1)
    g.on_phase("night", "dawn")
    assert v.job[0] == "gather"


def _fight(g, v):
    foe = next(u for u in g.units.values() if u.side == V)
    g.hurt(v, 1.0, foe)
    v.target = foe.uid
    step(g, 5)
    v.target = None


def _site_done(g, v):
    b = site(g)
    cmd(g, [v], "build", {"id": b.bid})
    g._complete(b)
    step(g, 6)
    assert v.job[0] == "hold"


def _armed(g, v):
    follow(g, v)
    g._follow_t = {}
    g.command("h0", {"t": "arm", "w": "sword"})
    v.x, v.y = g.storehouses()[0].door
    step(g, 140)
    assert v.kind == fang.SOLDIER


def _bush_bare(g, v):
    for n in g.nodes:
        if n["kind"] == "berries":
            n["amt"] = 0
    v.job = ("gather", next(n["i"] for n in g.nodes if n["kind"] == "berries"))
    step(g, 10)


def _unfollow(g, v):
    follow(g, v)
    g._follow_t = {}
    g.command("h0", {"t": "unfollow", "v": [v.uid]})
    assert v.leader is None and v.job[0] == "gather"


KEPT = {"recall": _recalled, "dawn": _dawn, "a fight": _fight, "hunger": lambda g, v: (setattr(v, "hungry", 1), step(g, 5)),
        "a finished site": _site_done, "a new weapon": _armed, "bare bushes": _bush_bare, "follow": follow,
        "unfollow": _unfollow, "the player leaves": lambda g, v: (g.set_connected("h0", False), step(g, 40))}


@pytest.mark.parametrize("event", sorted(KEPT))
def test_the_mark_stays_through(event):
    g = game()
    g.res.update(wood=500, stone=500, food=500, water=500)
    v = workers(g)[0]
    give_wood(g, v)
    KEPT[event](g, v)
    assert v.by_hand and v.alive and not g.bot_may(v)


def test_death_ends_the_mark():
    g = game()
    v = workers(g)[0]
    give_wood(g, v)
    g.kill(v.uid)
    assert not v.by_hand and g.view("h0")["bh"] == []


# ------------------------------------------------------------------------------------------------ VS-R12 Free
def test_free_gives_it_back_to_the_village_with_its_skills():
    g = game()
    v = next(u for u in workers(g) if u.job[0] == "gather" and g.nodes[u.job[1]]["kind"] == "water")
    was = v.job
    train(g, v, 0, 0.6)
    give_wood(g, v)
    v.carry = ("wood", 12)
    cmd(g, [v], "free")
    assert not v.by_hand and v.job == was and v.leader is None  # the place it left is the one short of a hand
    assert v.sk[0] == pytest.approx(0.6) and v.carry == ("wood", 12)  # the load still goes home
    assert g.bot_may(v) and said(g) == [] and g.view("h0")["bh"] == []


def test_free_ends_a_repair_order_and_queued_errands():
    g = game()
    g.res.update(wood=500, stone=500)
    a, b = workers(g)[:2]
    order(g, [a])
    follow(g, b)
    walls = [build(g, i=0), build(g, i=0)]
    for w in walls:
        g.units[g.by_pid["h0"]].x, g.units[g.by_pid["h0"]].y = w.cx, w.cy
        g._follow_t = {}
        g.command("h0", {"t": "upgrade", "b": w.bid})
    assert g.res["stone"] == 470 and len(b.errands) == 1
    b.x, b.y = a.x, a.y
    cmd(g, [a, b], "free")
    assert not a.mend and a.uid not in g.menders and b.leader is None and b.errands == [] and not b.errand
    assert all(v.job[0] in ("gather", "hunt") for v in (a, b))
    step(g, 3)
    assert g.res["stone"] == 500 and not g._upgrading  # both upgrades' stone is back, once


def test_free_ends_an_arm_order_and_its_price_comes_back_once():
    g = game()
    v = workers(g)[0]
    follow(g, v)
    was = dict(g.res)
    g._follow_t = {}
    g.command("h0", {"t": "arm", "w": "sword"})
    assert v.job[0] == "arm" and g.res["wood"] == was["wood"] - 10
    cmd(g, [v], "free")
    assert g.res == was and not g._arming and v.kind == fang.VILLAGER and v.job[0] in ("gather", "hunt")
    alone = [u for u in workers(g)]
    for u in alone:
        u.job = None
    step(g, 20)
    assert g.res == was


def test_a_soldier_set_free_holds_by_the_storehouse():
    g = game()
    s = next(u for u in g.units.values() if u.kind == fang.SOLDIER and u.w == "bow")
    t = build(g, "tower")
    s.x, s.y = t.door
    cmd(g, [s], "guard", {"x": s.x, "y": s.y})
    step(g, 6)
    assert s.post == t.bid and s.by_hand
    cmd(g, [s], "free")
    d = g.storehouses()[0].door
    assert s.post is None and t.post is None and s.job[0] == "hold" and math.dist(s.job[1:], d) <= 2 * fv.SLOT_M + 0.1
    assert not s.by_hand


def test_one_set_free_at_night_goes_in_with_the_rest_and_works_at_dawn():
    g = game()
    clock(g, FALL + 40)
    a, b = workers(g)[:2]
    _dusk = g._dusk_tick
    _dusk()
    give_wood(g, a)  # sent out by night: obeyed all night
    assert a.job[0] == "gather"
    b.by_hand = True
    g.dusk_check(b)
    assert b.uid in g.dusk_jobs
    spot = b.job
    b.x, b.y = a.x, a.y
    cmd(g, [a, b], "free")
    assert a.job[0] == "hold" and a.uid in g.dusk_jobs and b.job == spot
    clock(g, FALL + fang_maps.NIGHT_S + 1)
    g.dusk_dawn()
    assert all(v.job[0] in ("gather", "hunt") for v in (a, b))


def test_free_on_an_unmarked_one_changes_nothing():
    g = game()
    a, b = workers(g)[:2]
    follow(g, b)
    order_was = [(v.job, v.leader, v.carry) for v in (a, b)]
    b.x, b.y = a.x, a.y
    cmd(g, [a, b], "free")
    assert [(v.job, v.leader, v.carry) for v in (a, b)] == order_was and said(g) == []


BAD = {"vampire": "none", "dead hero": "none", "bot": "none", "not a list": "none", "bools": "none", "too many": "none",
       "unknown": "none_ok", "too far": "none_ok", "another hero's": "none_ok", "dead one": "none_ok", "too fast": "too_fast"}


@pytest.mark.parametrize("case", sorted(BAD))
def test_a_bad_free_act_changes_nothing(case):
    """WB4: wrong side, dead hero, bot seat, malformed, out of reach, too fast."""
    g = game(humans=2, bots=1)
    v = workers(g)[0]
    give_wood(g, v)
    job, pid, ids = v.job, "h0", [v.uid]
    h = hero(g)
    h.x, h.y = v.x, v.y
    g._follow_t, g.fx = {}, []
    if case == "vampire":
        pid = "v0"
    elif case == "dead hero":
        g.kill(h.uid)
    elif case == "bot":
        pid = next(p for p in g.by_pid if p in g.bots)
    elif case in ("not a list", "bools", "too many", "unknown"):
        ids = {"not a list": v.uid, "bools": [True], "too many": [v.uid] * 21, "unknown": [99999]}[case]
    elif case == "too far":
        h.x, h.y = v.x + fv.COMMAND_R + 1, v.y
    elif case == "another hero's":
        v.leader = hero(g, "h1").uid
    elif case == "dead one":
        ids = [g.by_pid["v0"]]
    elif case == "too fast":
        g._follow_t = {"h0": [g.t] * fv.FOLLOW_RATE}
    g.command(pid, {"t": "cmd", "c": "free", "v": ids})
    assert v.by_hand and v.job == job
    assert said(g) == ([] if BAD[case] == "none" else [BAD[case]])


def test_default_work_is_the_start_job_with_the_fewest_hands():
    g = game(humans=3, vampires=3)
    kinds = [g._work_of(v) for v in workers(g)]
    assert {k: kinds.count(k) for k in ("water", "berries", "wood", "hunt", "stone")} == \
        {"water": 5, "berries": 4, "wood": 4, "hunt": 3, "stone": 2} or min(map(kinds.count, set(kinds))) >= 1
    for gone in ("water", "wood", "stone"):
        vs = [v for v in workers(g) if g._work_of(v) == gone]
        jobs = [v.job for v in vs]
        for v in vs:
            v.job = None
        job = g.default_job(vs[0])
        assert job[0] == "gather" and g.nodes[job[1]]["kind"] == gone
        for v, j in zip(vs, jobs):
            v.job = j
    v = workers(g)[0]
    for n in g.nodes:  # late in the day, every bush picked bare: never sent to wait there
        if n["kind"] == "berries":
            n["amt"] = 0
    for u in workers(g):
        if g._work_of(u) == "berries":
            u.job = None
    assert g._nearest_node("berries", v.x, v.y) is None and g.default_job(v) is not None


def test_a_settler_starts_on_the_same_default_work():
    g = game()
    was = {u.uid for u in g.units.values()}
    g.settlers = 3
    g.res.update(food=99, water=99)
    g._dawn()
    new = [u for u in workers(g) if u.uid not in was]
    assert len(new) == 3 and all(u.job[0] in ("gather", "hunt") and not u.by_hand for u in new)
    assert len({g._work_of(u) for u in new}) >= 2 and all(u.sk == [0.0] * 9 for u in new)


# ------------------------------------------------------------------------------------------------ VS-R13 the bots
def one_left(kind="worker", skill="hard", **kw):
    """(game, bot hero, the only villager alive): marked by the player, right beside the bot."""
    g = game(humans=1, bots=1, vampires=1, skill=skill, **kw)
    bot = next(u for u in g._players() if u.pid in g.bots and u.side == H)
    v = workers(g)[0] if kind == "worker" else next(u for u in g.units.values() if u.kind == fang.SOLDIER)
    for u in list(g.units.values()):
        if u.sk is not None and u is not v:
            g.kill(u.uid)
    g.res.update(wood=999, stone=999, food=999, water=999)
    clock(g, 60.0)
    g.town_round = None  # the first vote is over: before that no bot builds (TP step 27b)
    g.switch_plan(0)
    v.x, v.y = bot.x + 1, bot.y
    return g, bot, v


def look_build(g, bot, v):
    g.plan_wait.clear()
    g.bot_build(bot)


def look_towers(g, bot, v):
    g._arm_next = 0.0
    g._bot_man_towers()
    g.bot_arm(bot)


def look_pikes(g, bot, v):
    g.bot_village = lambda: True  # beside people a bot makes neither (ST item 10f)
    g._arm_next, g.beast_alarm = 0.0, True
    g.arm_plans.clear()
    g.bot_arm(bot)


def look_axes(g, bot, v):
    g.bot_village = lambda: True
    g.arm_plans.clear()
    g.raid_axes(bot, [])


def look_raid(g, bot, v):
    g.nest_known = lambda u: ((bot.x + 5, bot.y), 9)
    g._raid_time = lambda u, spot: (0.0, 99.0)
    g.bot_pays = lambda it: False  # the wall would come first (ST item 10g)
    g.raid_axes = lambda u, free: False
    from arcade.games import fang_botplan
    assert fang_botplan.RAID_SOLDIERS == 2
    g._raid_start(bot)


def look_mend(g, bot, v):
    g.bot_village = lambda: True  # the most a bot may ever do
    g._bot_mend_next = 0.0
    g.bot_mend()


def look_clear(g, bot, v):
    x0, y0, x1, y1 = g.footprint("wall", v.x, v.y, True)
    g._clear_spot("wall", v.x, v.y, True)


LOOKS = {"build": look_build, "towers": look_towers, "pikes": look_pikes, "axes": look_axes, "raid": look_raid,
         "mend": look_mend, "clear the spot": look_clear}


@pytest.mark.parametrize("marked", [True, False])
@pytest.mark.parametrize("look,kind", [("build", "worker"), ("towers", "worker"), ("towers", "bow"), ("pikes", "worker"),
                                       ("axes", "worker"), ("raid", "bow"), ("mend", "worker"),
                                       ("clear the spot", "worker"), ("clear the spot", "bow")])
def test_no_bot_ever_moves_one_a_player_gave_a_job(look, kind, marked):
    """100 looks of every bot pick with one villager as the only candidate; without the mark it is taken."""
    g, bot, v = one_left(kind)
    if look == "raid":
        g.bot_skill = "normal"
        w = g.spawn(fang.SOLDIER, H, v.x, v.y)
        w.job = ("hold", w.x, w.y)
        w.by_hand = marked
    build(g, "tower") if look == "towers" else build(g, hp=0.3) if look == "mend" else None
    v.job = ("hold", v.x, v.y) if kind == "bow" or look == "clear the spot" else ("gather", node(g, "wood")["i"])
    v.w = "bow" if kind == "bow" else None
    v.carry = None
    v.by_hand = marked
    if look == "clear the spot" and kind == "worker" and not marked:  # waiting on the spot, not posted there
        v.job, v.mx, v.my, v.path = ("gather", node(g, "wood")["i"]), 0.0, 0.0, []

    def state():
        return v.leader, v.errand, list(v.errands), v.post, v.aside, v.mend, v.uid in g._arming, v.x, v.y
    job, was = v.job, state()
    for _ in range(100):
        g.t += 1.01
        LOOKS[look](g, bot, v)
    if marked:
        assert v.job is job and state() == was and v.by_hand
    else:
        assert v.job != job or state() != was  # the pick does work


@pytest.mark.parametrize("kind", ["worker", "bow"])
@pytest.mark.parametrize("how", ["Guard", "a walk order", "led there and let go with H", "led there by a hero that fell"])
def test_whoever_a_person_placed_on_a_spot_stays_there(how, kind):
    """No bot, nor a person's builders, asks them off it to build there: the person chose the place, by whatever means, and is
    told. Work is another matter: who was let go without a mark can be taken along as before (`may_aim`)."""
    g, bot, v = one_left(kind)
    v.job, v.path, v.carry = ("hold", v.x, v.y), [], None
    if how == "Guard":
        cmd(g, [v], "guard", {"x": v.x, "y": v.y})
    elif how == "a walk order":
        x, y = clear_ground(g, v)
        cmd(g, [v], "guard", {"x": x, "y": y})
        for _ in range(20 * g.TICK):
            g.step(1 / g.TICK)
        assert math.dist((v.x, v.y), (x, y)) < 1
    else:
        follow(g, v)
        if how.endswith("H"):
            g.command("h0", {"t": "order", "o": "hold"})
        else:
            g.kill(hero(g).uid)
            g.step(1 / g.TICK)
        assert v.leader is None and not v.by_hand
    assert v.job[0] == "hold" and g.posted_by(v) == "h0"
    job, at, mark = v.job, (v.x, v.y), v.by_hand
    for _ in range(100):
        g.t += 1.01
        look_clear(g, bot, v)
        g._clear_spot("wall", v.x, v.y, True, lambda u: u.plan or g.may_aim(u))  # as a person's builders ask
    assert v.job is job and v.aside is None and (v.x, v.y) == at and v.by_hand is mark and v.leader is None
    g.give_by_hand("h0", v)
    v.job = ("gather", node(g, "wood")["i"])
    assert g.posted_by(v) is None  # the next order ends it


def test_who_is_let_go_can_be_taken_for_work_as_before():
    """The rule for clearing a spot changes no pick: in a match beside a person with some let go on "hold", bots and targets may take
    just whom they could before it (the question as it was on 1c7aceb0), let go soldiers for the towers included."""
    def before(g, v):
        return v.alive and v.side == g.HUMANS_SIDE and v.pid is None and v.leader is None and not v.errand and \
            not v.by_hand and v.uid not in g._arming and v.forge is None and not v.plan and not g.player_mender(v)
    g = game(humans=1, bots=2, vampires=2, skill="normal")
    g.town_round = None
    g.switch_plan(0)
    let, real, asked = set(), g.may_aim, []

    def ask(v):
        out = real(v)
        asked.append((v.uid in let and g.posted_by(v) is not None, out))
        assert out == before(g, v)
        return out
    g.may_aim = ask
    for n in range(90 * g.TICK):
        g.step(1 / g.TICK)
        if n in (100, 300, 900):
            for v in [*workers(g)[:2], *(u for u in g.units.values() if u.kind == fang.SOLDIER and u.alive)][:4]:
                if v.leader is None and real(v):
                    v.job = ("hold", v.x, v.y)  # nothing it goes back to
                    follow(g, v)
                    let.add(v.uid)
            g._follow_t = {}
            g.command("h0", {"t": "order", "o": "hold"})
            assert any(g.posted_by(g.units[i]) == "h0" for i in let)
    assert (True, True) in asked  # one who was let go, still there, and free for them


def clear_ground(g, v):
    """Open ground 6 m or so from v."""
    for i in range(16):
        x, y = v.x + 6 * math.cos(i * math.pi / 8), v.y + 6 * math.sin(i * math.pi / 8)
        k = g.nav.cell_of(x, y)
        if k >= 0 and g.nav.walk[k] and all(math.dist((x, y), (b.cx, b.cy)) > 5 for b in g.buildings.values()):
            return x, y
    raise AssertionError("no open ground")


@pytest.mark.parametrize("job", ["built", "tore down", "idle at a bare bush"])
def test_a_worker_who_stands_there_since_its_job_ended_steps_a_few_metres_aside_and_nothing_else_changes(job):
    g, bot, v = one_left()
    cmd(g, [v], "guard", {"x": v.x, "y": v.y})  # marked, and posted here once: the later order counts
    v.path = []
    if job == "idle at a bare bush":
        v.job = ("gather", node(g, "wood")["i"])
    else:
        b = g.place_building("torch", v.x + 1, v.y + 3, owner="h0", done=job != "built")
        assert b is not None
        cmd(g, [v], "build" if job == "built" else "teardown", {"id": b.bid})
        for _ in range(60 * g.TICK):
            g.step(1 / g.TICK)
            if v.job[0] == "hold":
                break
        assert v.job[0] == "hold" and g.posted_by(v) is None and (b.done if job == "built" else b.bid not in g.buildings)
    v.mx = v.my = 0.0

    def rest():
        return v.by_hand, v.hand, v.carry, dict(enumerate(v.sk)), v.w, v.leader, v.errand, v.mend, v.plan, v.forge, v.ordered_by, v.x, v.y
    was, old = rest(), v.job
    look_clear(g, bot, v)
    x, y = v.aside or v.job[1:]
    assert 1 < math.dist((x, y), (v.x, v.y)) < 9 and rest() == was and v.by_hand
    assert v.job is old if v.aside else v.job[0] == "hold"
    assert g.posted_by(v) is None  # and once more, should that place be needed too


def test_a_raid_that_ends_leaves_who_a_player_took_or_gave_a_job_alone():
    g = game(humans=1, bots=1)
    bot = next(u for u in g._players() if u.pid in g.bots and u.side == H)
    a, b, c = (g.spawn(fang.SOLDIER, H, bot.x + i, bot.y) for i in range(3))
    r = {"spot": (0, 0), "soldiers": [a.uid, b.uid, c.uid], "jobs": {u.uid: ("hold", 1.0, 1.0) for u in (a, b, c)}}
    for u in (a, b, c):
        u.job = ("hold", u.x, u.y)
    cmd(g, [a], "guard", {"x": a.x, "y": a.y})
    follow(g, b)
    jobs = [a.job, b.job]
    g._raid_end(bot, r)
    assert [a.job, b.job] == jobs and b.leader == hero(g).uid and c.job == ("hold", 1.0, 1.0)


def test_the_best_carpenter_builds_and_repairs_every_time():
    g, bot, _ = one_left()
    vs = [g.spawn(fang.VILLAGER, H, bot.x + 2 + i, bot.y) for i in range(4)]
    for v, kind in zip(vs, ("water", "wood", "wood", "water")):
        v.job = ("gather", node(g, kind)["i"])
    assert min(vs, key=g._builder_rank) is vs[0]  # nobody has built yet: today's order
    train(g, vs[1], CARP, 0.09)
    assert min(vs, key=g._builder_rank) is vs[0]  # under one step
    train(g, vs[2], CARP, 0.31)
    train(g, vs[1], CARP, 0.38)
    assert g.carpenter_steps(vs[1]) == g.carpenter_steps(vs[2]) == 3
    assert min(vs, key=g._builder_rank) is vs[1]
    g.bot_village = lambda: True
    b = build(g, hp=0.3)
    vs[3].x, vs[3].y = b.cx, b.cy  # the nearest
    look_mend(g, bot, None)
    assert [v for v in vs if v.mend] == [min(vs[1:3], key=lambda v: math.hypot(v.x - b.cx, v.y - b.cy))]


# ------------------------------------------------------------------------------------------------ VS-R7, R8 who learns
def test_the_human_view_carries_skills_once_a_second_and_marks_every_two():
    g = game()
    a, b, c = workers(g)[:3]
    train(g, a, 0, 0.3)
    train(g, a, CARP, 0.8)
    train(g, b, 2, 0.299)
    g.credit(c, 0, 0.5)  # 0.4%: nothing to show yet
    b.by_hand = True
    got = []
    for g.tick_no in range(80, 160, g.SEND_EVERY):
        got.append(g.view("h0"))
    sks, bhs = [x["sk"] for x in got if "sk" in x], [x["bh"] for x in got if "bh" in x]
    assert len(sks) == 4 and len(bhs) == 2 and bhs[0] == [b.uid]
    assert sks[0] == [a.uid, 0b1001, 30, 80, b.uid, 0b100, 29]
    assert not any("sk" in x and "bh" in x or "sk" in x and "mend" in x for x in got)  # never all in one message


def test_only_who_is_in_the_same_view_is_named():
    g = game()
    vs = workers(g)
    for v in vs:
        train(g, v, 0, 0.5)
        v.by_hand = True
    g.kill(vs[0].uid)  # and one lies dead somewhere
    vs[1].hidden = True
    g.hand_changed = g.t
    g.tick_no = 10
    view = g.view("h0")
    rows = set(view["u"][0::7]) if not isinstance(view["u"][0], list) else {r[0] for r in view["u"]}
    assert set(view["bh"]) == {v.uid for v in vs[2:]} <= rows and set(view["sk"][0::3]) == set(view["bh"])


def test_nothing_of_it_in_a_row_a_static_or_a_vampires_view():
    g = game()
    for v in workers(g):
        v.by_hand = True
        for i in range(9):
            train(g, v, i, 0.5)
    g.fx = []
    for g.tick_no in range(40):
        for pid in ("v0", WATCHER):
            assert not {"sk", "bh"} & set(g.view(pid))
    assert g.fx == [] and all(len(v.row()) == 7 for v in workers(g))
    assert not {"sk", "bh", "skills"} & (set(g.static("h0")) | set(g.static("v0")) | set(g.static(WATCHER)))


def test_the_matchs_first_title_is_one_event_with_a_name_for_the_humans_alone():  # item 9
    g = game(humans=2)
    a, b = workers(g)[:2]
    g.fx = []
    train(g, a, CARP, 0.29)
    assert not [e for e in g.fx if e["k"] == "title"]
    train(g, a, CARP, 0.31)
    line = [e for e in g.fx if e["k"] == "title"]
    assert line == [{"k": "title", "side": H, "n": g.name_of(a.uid), "c": CARP + 1}]
    train(g, b, 0, 0.5)
    train(g, a, CARP, 0.9)  # a second title and a master's: nothing more
    a.alive = False
    train(g, workers(g)[2], 1, 0.5)
    assert [e for e in g.fx if e["k"] == "title"] == line
    assert [g.fx_visible(p, line[0]) for p in ("h0", "h1", "v0", WATCHER)] == [True, True, False, False]
    g.bots_only = lambda: True  # a watcher of a bots-only room, or after the end, sees side events: not this one
    assert not g.fx_visible(WATCHER, line[0]) and not g.fx_visible("v0", line[0])
    g.result = "Humans win"
    assert not g.fx_visible(WATCHER, line[0]) and not g.fx_visible("v0", line[0])


def _townsfolk(g, skill, marked, still=False):
    for v in g.units.values():
        if v.sk is None:
            continue
        for i in range(9):
            train(g, v, i, skill)
        if marked:
            g.give_by_hand("h0", v)
        if still:
            v.job, v.carry = None, None


def test_vampires_and_watchers_learn_nothing_of_skills_or_marks():
    a, b = assert_vampire_blind(lambda g: _townsfolk(g, 1.0, True), lambda g: _townsfolk(g, 0.0, False), ticks=60)
    a.tick_no = b.tick_no = 10
    assert len(a.view("h0")["sk"]) > len(b.view("h0")["sk"])  # they did differ
    a.hand_changed = b.hand_changed = a.t
    assert a.view("h0")["bh"] and not b.view("h0")["bh"]


@pytest.mark.parametrize("t", [100.0, FALL + 60])
def test_nor_of_a_villager_standing_still_right_before_them(t):
    def setup(skill, marked):
        def go(g):
            clock(g, t)
            _townsfolk(g, skill, marked, still=True)
            v = workers(g)[0]
            for u in g._players():
                if u.side == V:
                    u.x, u.y, u.hp = v.x + 4, v.y, 1e6
            g.bot_village = lambda: True  # (nobody is called in)
        return go
    a, _ = assert_vampire_blind(setup(1.0, True), setup(0.0, False), ticks=6)
    assert workers(a)[0].uid in a.live_ids("v0")


def test_humans_learn_nothing_new_from_the_two_lists():
    """The other way: a vampire nobody saw, right beside a skilled and marked villager or far off."""
    def setup(near):
        def go(g):
            clock(g, FALL + 60)
            _townsfolk(g, 0.7, True, still=True)
            for lt in g.lights:
                lt[3] = 0
            for u in g._players():
                if u.side == V:
                    u.x, u.y = (g.play[0] + 6, g.play[1] + 6) if near else (g.play[0] + 12, g.play[1] + 6)
        return go
    assert_human_blind(setup(True), setup(False), ticks=20)


class Trap(list):
    """A skill list that nobody may look into."""

    def _no(self, *a):
        raise AssertionError("the vampires' side read a skill")
    __getitem__ = __iter__ = __len__ = __eq__ = __contains__ = _no


def test_no_code_of_the_vampires_side_reads_a_skill_or_a_mark():
    games = pathlib.Path(sk.__file__).parent
    for name in ("fang_vampire", "fang_visit", "fang_botnight", "fang_botday", "fang_creatures", "fang_sabotage",
                 "fang_sunrules", "fang_shade", "perception"):
        text = (games / f"{name}.py").read_text()
        assert not re.search(r"\.sk\b|\.sk_\w+|by_hand|carpenter|load_skill|carry_mult|walk_mult|\bbot_may\b|\.title\b|\.volley\b|\.look_t\b|"
                             r"\.rack\b|\.rack_\w+|smithies|\.forge\b|forge_make|\.begun\b", text), name


@pytest.mark.parametrize("t", [100.0, FALL + 60])
def test_the_vampire_bots_think_without_looking(t):
    g = fang_bots_night(t)
    trap, real, thought = Trap(), g.vampire_bot, []

    def think(u, *a):
        kept = [(v, v.sk, v.sk_w) for v in g.units.values() if v.sk is not None]
        for v, _, _ in kept:
            v.sk = v.sk_w = trap
            v.volley = trap
        try:
            thought.append(u.uid)
            return real(u, *a)
        finally:
            for v, a_, b_ in kept:
                v.sk, v.sk_w, v.volley = a_, b_, None
    g.vampire_bot = think
    for _ in range(200):
        g.step(DT)
    assert len(thought) >= 200


def fang_bots_night(t):
    import random
    g = fang.Game({}, random.Random(2))
    for side in (H, V):
        g.add_bot(side)
    g.begin()
    clock(g, t)
    return g


# ------------------------------------------------------------------------------------------------ VS-R7, R21 size and tick
def skilled_load():
    """`max_load` (60 villagers with skills) in a player's village: 12 at repairs, the rest gathering, building, carrying."""
    from arcade.tests.test_fang_repair import mend_load
    g, vs = mend_load()
    for v in vs[12:]:
        g._mend_clear(v)
        v.job = ("gather", node(g, "wood")["i"])
        v.carry = ("wood", 12) if v.uid % 2 else None
    for v in g.units.values():
        if v.sk is not None:
            v.by_hand = True
            for i in WORK:
                train(g, v, i, 0.2 + 0.15 * i)
    v = vs[-1]  # step 18: one is the smith, a bow begun, some weapons ready
    b = next(b for b in g.buildings.values() if b.kind == "forge")
    see(g, b)
    if g._smith(g.smithies[b.bid]) is None:
        g.order_forge("h0", [v], b.bid)
    g.smithies[b.bid].begun = ["pike", 7.0]
    g.rack.update(bow=4, sword=12, axe=1, pike=2)
    g.order_plan("h0", vs[12:22])  # TP step 27a: ten build the plan
    return g, vs


def test_the_skills_part_of_one_tick_is_within_its_share():
    """What skills run in a tick, collected and then timed in one go: a timer round each call would cost more than the
    calls. (`credit` runs inside `worked`, or once a load.)"""
    g, vs = skilled_load()
    calls = []

    def collect(name):
        real = getattr(g, name)

        def go(*a):
            calls.append((real, a))
            return real(*a)
        setattr(g, name, go)
    for name in ("walk_mult", "worked", "carpenter", "load_skill"):
        collect(name)
    ticks = []
    for _ in range(60):
        calls.clear()
        g.t += DT
        g.villagers_step(DT)
        batch = list(calls)
        best = math.inf
        for _ in range(5):
            t0 = time.thread_time()
            for fn, a in batch:
                fn(*a)
            best = min(best, 1000 * (time.thread_time() - t0))
        ticks.append(best)
    med = statistics.median(ticks)
    print(f"\nskills a tick at max load: {len(batch)} calls, median {med:.4f} ms, max {max(ticks):.4f} ms (share 0.04)")
    assert len(batch) >= 60 and med <= 0.04 * 2 * perf_scale()


def test_the_view_that_carries_the_skills_is_cheap():
    g, _ = skilled_load()
    best = math.inf
    for n in range(20):
        g.tick_no = 10 + 40 * n
        t0 = time.thread_time()
        out = g.skill_view()
        best = min(best, 1000 * (time.thread_time() - t0))
        assert "sk" in out
    print(f"\nthe `sk` list for 60 villagers: {best:.4f} ms (limit 0.05)")
    assert best <= 0.05 * 2 * perf_scale()
