"""Of Fire and Fang, the villagers' Repair job (docs/arcade/of-fire-and-fang.md "Numbers (RP)" items 1-3, docs/tech
RP-R1 to RP-R13, R21, R22; build plan step 10). Set-up states only, no matches."""
import math
import random
import statistics
import time

import pytest

from arcade.games import fang, fang_maps, fang_plans as P
from arcade.games import fang_repair as fr
from arcade.games import fang_village as fv
from arcade.tests.fang_leaks import assert_human_blind, assert_vampire_blind
from arcade.tests.fang_line import lay_of, line_items, standing
from arcade.tests.timing import perf_scale, tickwise_min

DT = 0.05
H, V = fang.HUMANS, fang.VAMPIRES
FALL = fang_maps.DAY_S  # nightfall of day 1 (Normal, factor 1)


def game(humans=1, vampires=1, bots=0, skill="normal"):
    g = fang.Game({"bot_skill": skill}, random.Random(1))
    for i in range(humans):
        assert g.seat(f"h{i}", f"Hero {i}", H)
    for _ in range(bots):
        g.add_bot(H)
    for i in range(vampires):
        assert g.seat(f"v{i}", f"Vamp {i}", V)
    g.begin()
    for u in g.units.values():  # nobody to be hurt by
        if u.side == fang.WILD and u.kind == fang.CREATURE:
            u.alive = False
    return g


def clock(g, t):
    """The match at `t` seconds, its phase set, with none of the day's turns run."""
    g.t = t
    g.phase, g.left, g.day = fang.clock_at(t, g.speed)
    g.sun = fang.fang_sun.sun_at(t, g.speed)


def centre(g):
    return g.m["village"]["x"], g.m["village"]["y"]


def build(g, kind="wall", hp=None, i=0, broken=False, look=True, stone=False):
    """A finished building of the village's plan (a ring piece for a wall or gate, else a free spot inside)."""
    if kind in ("wall", "gate"):
        free = [x for x in line_items(g) if not standing(g, x)]
        it = sorted(free, key=lambda x: x["k"] != kind)[i]  # a gate where the plan has one, if it is free
        x, y, ax = it["x"], it["y"], it["ax"]
    else:
        vx, vy = centre(g)
        g.res.update(wood=999, stone=999)
        for u in g.units.values():
            if u.side == H and math.hypot(u.x - vx, u.y - vy) < 8:
                u.x += 9
        x, y, ax = next((vx + r * math.cos(a), vy + r * math.sin(a), True) for r in (4, 5, 6, 7) for k in range(16)
                        for a in [k * math.pi / 8]
                        if kind == "storehouse" and g.can_place("wall", vx + r * math.cos(a), vy + r * math.sin(a)) is None
                        and g.can_place(kind, vx + r * math.cos(a), vy + r * math.sin(a)) is None
                        or g.can_place(kind, vx + r * math.cos(a), vy + r * math.sin(a)) is None)
    b = g.place_building(kind, x, y, along_x=ax, done=True)
    assert b is not None
    if stone:
        g._apply_upgrade(b)
    if hp is not None:
        b.hp = b.max * hp
    b.broken = broken
    if look:
        see(g, b)
    return b


def see(g, *bs):
    g._side_sees_buildings(H, only=list(bs), force=True)


def workers(g):
    return [u for u in g.units.values() if u.alive and u.kind == fang.VILLAGER]


def alone(g, *vs):
    """Everybody else stands still: the stock changes by repairs only."""
    for u in workers(g):
        if u not in vs:
            u.job, u.carry = None, None


def order(g, vs, tgt=None, pid="h0"):
    """The player's act, their hero beside the first of them."""
    hero = g.units[g.by_pid[pid]]
    hero.x, hero.y = vs[0].x, vs[0].y
    msg = {"t": "cmd", "v": [v.uid for v in vs], "c": "repair"}
    if tgt is not None:
        msg["tgt"] = {"id": tgt}
    g.fx = []
    g.command(pid, msg)


def said(g, pid="h0"):
    return [e["c"] for e in g.fx if e.get("k") == "noorder" and e.get("to") == pid]


def step(g, n=1):
    """The villagers' part of n ticks (nothing else moves, no phase turns, the humans keep looking)."""
    for _ in range(n):
        g.t += DT
        g.phase, g.left, g.day = fang.clock_at(g.t, g.speed)
        g.villagers_step(DT)
        for u in g.units.values():
            if u.alive and u.side == H and u.pid is None and u.post is None:
                g._move(u, DT)
        if g.tick_no % 5 == 2:
            g._side_sees_buildings(H, only=list(g.buildings.values()), force=True)


def at_work(g, b, v=None, mend=True):
    """A repairer standing at building b, on it (its claim taken)."""
    v = v or workers(g)[0]
    v.carry = None
    if mend:
        g.order_mend("h0", [v])
    g._mend_stand(b.bid)
    x, y, _ = g._stand(b.bid)
    v.x, v.y = x, y
    g._mend_send(v, b.bid)
    return v


def unlearning(g):
    """Nobody gets better at it meanwhile (villager skills): the times are a beginner's from start to end."""
    g.credit = lambda *a: None
    return g


def mend_time(g, b, v, most=120.0):
    """Seconds until b is whole."""
    t0 = g.t
    while b.hp < b.max or b.broken:
        assert g.t - t0 < most and v.job == ("repair", b.bid), (g.t - t0, v.job, b.hp)
        step(g)
    return g.t - t0


# ------------------------------------------------------------------------------------------------ RP-R1, R2 the list
def test_listed_at_90_percent_not_at_91_and_never_a_site():
    g = game()
    b = build(g, hp=0.91)
    assert g.mend_list == []
    b.hp = b.max * 0.90
    see(g, b)
    assert g.mend_list == [(2, 90, b.bid)]
    it = next(x for x in line_items(g) if not standing(g, x))
    site = g.place_building("wall", it["x"], it["y"], f=it["f"])
    see(g, site)
    assert [e[2] for e in g.mend_list] == [b.bid]


def test_the_hp_on_the_wire_goes_in_5_percent_steps():
    b = fv.Building(1, "wall", 0, 0, 4, 2)
    want = {300: 100, 299.9: 95, 273: 95, 270: 90, 269: 90, 150: 50, 149: 50, 1: 5, 0.01: 5}
    for hp, pct in want.items():
        b.hp = hp
        assert b.row()[8] == pct, hp
    assert len(b.row()) == 13 and b.row()[12] == 0


def test_a_mixed_list_is_worst_first():
    g = game()
    low = build(g, hp=0.2)
    high = build(g, hp=0.8)
    same = build(g, hp=0.2)
    brazier = build(g, "brazier", broken=True)
    gate = build(g, "gate", broken=True)
    assert [e[2] for e in g.mend_list] == [gate.bid, brazier.bid, low.bid, same.bid, high.bid]


def test_a_wall_struck_out_of_sight_is_not_listed_until_a_human_sees_it():
    g = game()
    b = build(g)
    rev = g.mend_rev
    b.hp = 100.0
    g._side_sees_buildings(V, only=[b], force=True)
    assert g.mend_list == [] and g.mend_rev == rev and g.mend_view()["rep"] == 0
    v = workers(g)[0]
    order(g, [v], b.bid)
    assert said(g) == ["mend_none"] and not v.mend  # pointing at it tells the player nothing either
    order(g, [v], 9999)
    assert said(g) == ["mend_none"]
    see(g, b)
    assert [e[2] for e in g.mend_list] == [b.bid] and g.mend_view()["rep"] == 1


def test_a_wall_gone_unseen_stays_listed_until_a_human_sees_the_spot():
    g = game()
    b = build(g, hp=0.5)
    g.destroy_building(b.bid)
    assert [e[2] for e in g.mend_list] == [b.bid]
    v = workers(g)[0]
    order(g, [v])
    step(g, 10)
    assert v.job == ("repair", b.bid)  # it walks there: not going would tell the player
    v.x, v.y, _ = g._stand(b.bid)
    g._sight()
    g._side_sees_buildings(H)
    step(g, 2)
    assert g.mend_list == [] and v.job[0] != "repair" and v.mend


def test_the_list_is_rebuilt_on_a_change_only():
    g = game()
    build(g, hp=0.5)
    n = g.mend_rebuilds
    for _ in range(100):
        g.t += DT
        g.villagers_step(DT)
    assert g.mend_rebuilds == n


def test_12_repairs_at_once_send_a_static_at_most_once_a_second_and_never_to_vampires():
    g = game(humans=3, vampires=3)
    g.res.update(wood=999, stone=999)
    bs = [build(g, hp=0.05, stone=True) for _ in range(12)]
    vs = workers(g)[:12]
    for i, (b, v) in enumerate(zip(bs, vs)):
        at_work(g, b, v)
        step(g, i % 3)
    key = lambda pid: g.static_key(pid)  # noqa: E731
    g.carpenter = lambda u: -0.8  # they stay at it
    clock(g, 100.0)
    step(g, 3)
    human, vamp, changes = key("h0"), key("v0"), 0
    for _ in range(int(7 / DT)):
        step(g)
        if key("h0") != human:
            human, changes = key("h0"), changes + 1
        assert key("v0") == vamp
    assert sum(1 for v in vs if v.job[0] == "repair") == 12  # they were all at it, each at its own phase
    assert 5 <= changes <= 7


# ------------------------------------------------------------------------------------------------ RP-R5 the order
def test_any_worker_takes_the_order_and_it_stands_until_told_otherwise():
    g = game()
    v = workers(g)[0]
    job = v.job
    order(g, [v])
    assert v.mend and v.mend_by == "h0" and v.job == job and said(g) == []  # nothing to mend: its old job goes on
    step(g, 100)
    assert v.mend and v.job[0] == job[0]


@pytest.mark.parametrize("bad", ["x", [], 5, {"id": True}, {"id": "7"}, {"id": 1.5}, {"id": [1]}])
def test_a_malformed_target_is_a_silent_no_op(bad):
    g = game()
    v = workers(g)[0]
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = v.x, v.y
    g.fx = []
    g.command("h0", {"t": "cmd", "v": [v.uid], "c": "repair", "tgt": bad})
    assert not v.mend and g.fx == [] and not g.menders


def test_who_may_not_order_a_repair():
    g = game(humans=1, vampires=1, bots=1)
    v = workers(g)[0]
    msg = {"t": "cmd", "v": [v.uid], "c": "repair"}
    hero, bot = g.units[g.by_pid["h0"]], next(p for p in g.by_pid if p in g.bots and g._side_of(p) == H)
    for pid in ("v0", bot, "nobody"):
        g.command(pid, msg)
        assert not v.mend
    hero.x, hero.y = v.x + fv.COMMAND_R + 5, v.y
    g.fx = []
    g.command("h0", msg)
    assert said(g) == ["none_ok"] and not v.mend
    soldier = next(u for u in g.units.values() if u.kind == fang.SOLDIER)
    order(g, [soldier])
    assert said(g) == ["workers_only"] and not soldier.mend
    hero.alive = False
    g.command("h0", msg)
    assert not v.mend


def test_a_player_may_point_at_a_wall_under_100_percent():
    g = game()
    near, far = build(g, hp=0.3), build(g, hp=0.95)
    assert [e[2] for e in g.mend_list] == [near.bid]
    v = workers(g)[0]
    order(g, [v], far.bid)
    step(g, 10)
    assert v.job == ("repair", far.bid)
    v.x, v.y, _ = g._stand(far.bid)
    while far.hp < far.max:
        step(g)
    assert v.mend_tgt is None and v.job == ("repair", near.bid)  # then the list


@pytest.mark.parametrize("event", ["gather", "guard", "follow", "all", "death"])
def test_any_other_order_or_death_ends_it(event):
    g = game()
    b = build(g, hp=0.5)
    v = at_work(g, b)
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = v.x, v.y
    if event == "gather":
        g.command("h0", {"t": "cmd", "v": [v.uid], "c": "gather", "tgt": {"id": 0}})
        assert v.job == ("gather", 0)
    elif event == "guard":
        g.command("h0", {"t": "cmd", "v": [v.uid], "c": "guard", "tgt": {"x": v.x, "y": v.y}})
        assert v.job[0] == "hold"
    elif event == "follow":
        g.command("h0", {"t": "follow", "v": [v.uid]})
        assert v.job[0] == "follow"
    elif event == "all":
        g.command("h0", {"t": "order", "o": "follow", "all": True})
        assert v.job[0] == "follow"
    else:
        g.kill(v.uid)
    assert not v.mend and v.uid not in g.menders and v.mend_base is None
    assert b.bid not in g._mend_claims()


def test_arming_ends_it():
    g = game()
    v = at_work(g, build(g, hp=0.5))
    g.res["wood"] = 100
    assert g.arm_unit(v, "axe", None) and not v.mend and v.job[0] == "arm"


def test_a_repairer_taken_along_and_let_go_is_back_at_its_old_job():
    g = game()
    b = build(g, hp=0.5)
    v = next(u for u in workers(g) if u.job[0] == "gather")
    job = v.job
    at_work(g, b, v)
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = v.x, v.y
    g.command("h0", {"t": "follow", "v": [v.uid]})
    g.command("h0", {"t": "unfollow", "v": [v.uid]})
    assert v.job == job and not v.mend


def test_a_follower_told_to_repair_leaves_you_and_goes_back_to_the_job_before():
    g = game()
    v = next(u for u in workers(g) if u.job[0] == "gather")
    job = v.job
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = v.x, v.y
    g.command("h0", {"t": "follow", "v": [v.uid]})
    order(g, [v])
    assert v.mend and v.leader is None and v.job == job


def test_no_job_before_it_stands_by_the_storehouse():
    g = game()
    vs = workers(g)[:2]
    for v in vs:
        v.job = None
    order(g, vs)
    door = g.storehouses()[0].door
    assert all(v.job[0] == "hold" and math.hypot(v.job[1] - door[0], v.job[2] - door[1]) <= 8 for v in vs)
    assert vs[0].job != vs[1].job


def test_nothing_to_mend_it_cuts_wood_a_wall_drops_it_mends_then_cuts_again():
    g = game()
    b = build(g)
    v = next(u for u in workers(g) if u.job[0] == "gather" and g.nodes[u.job[1]]["kind"] == "wood")
    job = v.job
    order(g, [v])
    step(g, 60)
    assert v.job == job
    v.carry = ("wood", 12)
    b.hp = 150
    see(g, b)
    step(g, 5)
    assert v.job == job  # its load goes home first
    wood = g.res["wood"]
    for _ in range(4000):
        step(g)
        if v.job[0] == "repair":
            break
    assert v.job == ("repair", b.bid) and v.carry is None and g.res["wood"] >= wood + 12
    for _ in range(2000):
        step(g)
        if v.job[0] != "repair":
            break
    assert b.hp == b.max and v.job == job and v.mend


# ------------------------------------------------------------------------------------------------ item 1: the times
@pytest.mark.parametrize("kind,secs", [("wall", 8), ("gate", 12), ("tower", 30), ("torch", 4), ("brazier", 6),
                                       ("bell", 10), ("storehouse", 24), ("forge", 20)])
def test_the_time_from_nothing_to_whole_by_day(kind, secs):
    g = unlearning(game())
    b = build(g, kind, hp=1e-6)
    g.res.update(wood=999, stone=999)
    clock(g, 100.0)
    assert mend_time(g, b, at_work(g, b)) == pytest.approx(secs, abs=0.11)


@pytest.mark.parametrize("kind,secs", [("gate", 6), ("brazier", 3)])
def test_the_time_for_a_bar_and_a_brazier_by_day_and_by_night(kind, secs):
    for t, k in ((100.0, 1), (FALL + 60, 2)):
        g = unlearning(game())
        b = build(g, kind, broken=True)
        g.res.update(wood=999, stone=999)
        clock(g, t)
        assert mend_time(g, b, at_work(g, b)) == pytest.approx(secs * k, abs=0.11)


def test_night_is_half_as_fast_hunger_three_quarters_and_a_master_twice():
    def secs(t=100.0, hungry=0, skill=None):
        g = unlearning(game())
        b = build(g, hp=1e-6)
        g.res["wood"] = 999
        if skill is not None:
            g.carpenter = lambda u: skill
        clock(g, t)
        v = at_work(g, b)
        v.hungry = hungry
        return mend_time(g, b, v)
    assert game().carpenter(workers(game())[0]) == 0.0
    assert secs() == secs(skill=0.0) == pytest.approx(8, abs=0.11)
    assert secs(skill=1.0) == pytest.approx(4, abs=0.11)
    assert secs(t=FALL + 60) == pytest.approx(16, abs=0.11)
    assert secs(hungry=1) == pytest.approx(8 / 0.75, abs=0.11)


# ------------------------------------------------------------------------------------------------ RP-R11 struck
def test_no_repair_within_10_s_of_a_blow():
    g = game()
    b = build(g, hp=0.5)
    v = at_work(g, b)
    step(g, 20)
    b.hp -= 10
    b.struck_t = t = g.t
    see(g, b)
    low = b.hp
    while g.t < t + fr.STRUCK_S - 0.01:
        step(g)
        assert b.hp == low
    for _ in range(200):
        step(g)
    assert b.hp > low and v.mend


@pytest.mark.parametrize("sub", ["bear", "boar"])
@pytest.mark.parametrize("night", [False, True])
def test_a_beast_breaks_a_wall_in_the_same_time_with_a_repairer_beside_it(sub, night):
    def secs(repairer):
        g = game()
        b = build(g, hp=0.99)
        g.res["wood"] = 999
        clock(g, FALL + 60 if night else 100.0)
        if repairer:
            at_work(g, b)
        c = g.spawn(fang.CREATURE, V, *g._walkable(b.cx, b.cy), owner="v0", sub=sub)
        c.x, c.y = b.cx, b.cy + 0.1
        c.target, c.next_strike = ("b", b.bid), g.t + 1.0
        t0 = g.t
        while b.bid in g.buildings:
            step(g)
            c.x, c.y = b.cx, b.cy + 0.1
            g._strike(c, 1.0)
            assert g.t - t0 < 120 and c.target is not None or b.bid not in g.buildings
        return round(g.t - t0, 2)
    assert secs(True) == secs(False)


def test_a_bar_waits_10_s_after_a_vampire_was_last_seen_within_8_m():
    def blocked(dist, after):
        g = game()
        b = build(g, "gate", broken=True)
        g.res["wood"] = 999
        v = at_work(g, b)
        v.job = ("hold", v.x, v.y)
        foe = g.units[g.by_pid["v0"]]
        foe.x, foe.y = b.x1 + dist, b.cy
        g.seen[H] = {foe.uid}
        g.tick_no = 0
        g._watch_bars()
        g.seen[H] = set()
        g.t += after
        return g._mend_block(b.bid, False) == "wait"
    assert blocked(7.9, 9.9) and not blocked(7.9, 10.1) and not blocked(8.1, 0.0)


# ------------------------------------------------------------------------------------------------ item 2: the price
TIERS = [(k, s) for k in fv.KINDS for s in ((False, True) if k in fv.UPGRADE else (False,))]
MOST = {("wall", False): (5, 0), ("gate", False): (12, 0), ("tower", False): (15, 5), ("torch", False): (1, 0),
        ("brazier", False): (4, 2), ("bell", False): (7, 2), ("storehouse", False): (10, 0), ("forge", False): (12, 5), ("wall", True): (5, 7),
        ("gate", True): (12, 15)}


@pytest.mark.parametrize("kind,stone", TIERS)
@pytest.mark.parametrize("stops", [0, 10])
def test_a_repair_never_costs_more_than_half(kind, stone, stops):
    g = game()
    b = build(g, kind, stone=stone, hp=1e-6, broken=kind in fr.MEND_FEE)
    g.res.update(wood=500, stone=500)
    clock(g, 100.0)
    v = at_work(g, b)
    alone(g, v)
    total = (2 + (kind in fr.MEND_FEE)) * fv.BUILD_S[kind]
    left = [total * (i + 1) / (stops + 1) for i in range(stops)]
    t0 = g.t
    while b.hp < b.max or b.broken:
        step(g)
        if left and g.t - t0 >= left[0]:
            left.pop(0)
            g._mend_home(v)  # called off, and back
            at_work(g, b, v, mend=False)
        assert g.t - t0 < 200
    spent = (500 - g.res["wood"], 500 - g.res["stone"])
    full = fv.paid_cost(kind, stone)
    assert spent <= MOST[kind, stone] and spent[1] <= MOST[kind, stone][1]
    assert spent[0] <= full.get("wood", 0) / 2 and spent[1] <= full.get("stone", 0) / 2
    assert tuple(fr.mend_cap(kind, stone).get(k, 0) for k in ("wood", "stone")) == MOST[kind, stone]
    assert spent[0] >= MOST[kind, stone][0] - 1 and spent[1] >= MOST[kind, stone][1] - 1  # and it isn't free


def test_many_small_repairs_cost_what_one_large_one_does():
    """The fraction stays on the building: ten times 10% of a wall costs what 100% does."""
    g = game()
    b = build(g)
    g.res["wood"] = 500
    v = workers(g)[0]
    alone(g)
    for _ in range(10):
        b.hp -= 30
        see(g, b)
        at_work(g, b, v)
        while b.hp < b.max:
            step(g)
    assert 500 - g.res["wood"] in (4, 5)


def test_the_cap_holds_when_a_wall_is_struck_again_and_again_during_one_repair():
    g = game()
    b = build(g, hp=0.5)
    g.res["wood"] = 500
    v = workers(g)[0]
    alone(g)
    for _ in range(12):
        at_work(g, b, v)
        step(g, 40)
        b.hp = b.max * 0.3
    assert 500 - g.res["wood"] == 5


def test_the_fraction_survives_an_upgrade():
    g = game()
    b = build(g, hp=0.85)
    v = at_work(g, b)
    while b.hp < b.max:
        step(g)
    owe = b.owe["wood"]
    assert 0.7 < owe < 0.8
    g._apply_upgrade(b)
    assert b.owe["wood"] == owe and v.mend


def test_two_repairers_and_one_last_wood_pay_once():
    g = game(humans=3, vampires=3)
    clock(g, FALL + 60)
    g._burn_paid_day = g.day
    bs = [build(g, hp=1e-6) for _ in range(2)]
    vs = workers(g)[:2]
    alone(g)
    for b, v in zip(bs, vs):
        at_work(g, b, v)
        b.owe["wood"] = 0.99
    g.res["wood"] = 1
    for _ in range(100):
        step(g)
        assert g.res["wood"] >= 0
    assert g.res["wood"] == 0 and sum(b.mend_paid.get("wood", 0) for b in bs) == 1


# ------------------------------------------------------------------------------------------------ RP-R13 the lamps
def torches(g, n=5):
    lights = [b for b in g.buildings.values() if b.kind == "torch"]
    assert len(lights) == n
    return g


def test_tonights_lamp_wood_is_never_touched_before_it_is_paid():
    g = torches(game())
    b = build(g, hp=0.2)
    assert g.lamp_wood() == 10
    g.res["wood"] = 10
    v = workers(g)[0]
    alone(g)
    v.carry, v.job = None, ("hold", v.x, v.y)
    order(g, [v])
    step(g, 60)
    assert v.job[0] != "repair" and g.res["wood"] == 10 and said(g) == ["mend_lamps"]  # said once
    g._burn()  # dusk: the lamps are paid (and took the 10)
    assert g.lamp_wood() == 0
    g.res["wood"] = 6
    step(g, 30)
    assert v.job == ("repair", b.bid)
    clock(g, fang_maps.DAY_S + fang_maps.NIGHT_S + 1)  # the next day: tonight's again
    assert g.lamp_wood() == 10


@pytest.mark.parametrize("wood,sent", [(14, False), (15, True)])
def test_a_bar_is_sent_for_at_15_wood_not_at_14(wood, sent):
    g = torches(game())
    b = build(g, "gate", broken=True)
    g.res["wood"] = wood
    v = workers(g)[0]
    alone(g)
    v.carry = None
    order(g, [v])
    step(g, 30)
    assert (v.job == ("repair", b.bid)) is sent


def test_the_work_stops_at_the_lamp_wood():
    g = torches(game())
    b = build(g, "gate", hp=0.05)
    g.res["wood"] = 16
    alone(g)
    v = at_work(g, b)
    v.mend_base = ("hold", v.x, v.y)
    for _ in range(400):
        step(g)
        assert g.res["wood"] >= 10
    assert g.res["wood"] == 10 and b.hp < b.max and v.job[0] == "hold" and v.mend


def test_a_light_gone_unseen_doesnt_show_in_what_repairs_may_use():
    g = torches(game())
    t = next(b for b in g.buildings.values() if b.kind == "torch")
    g.destroy_building(t.bid)
    assert g.lamp_wood() == 10
    del g.hrows[t.bid]
    g.hknown_ver += 1
    assert g.lamp_wood() == 8


def test_short_stock_sends_it_back_to_its_old_job_says_what_is_short_and_keeps_the_order():
    g = game()
    b = build(g, "tower", hp=0.05)
    g.res.update(wood=500, stone=1)
    v = next(u for u in workers(g) if u.job[0] == "gather" and g.nodes[u.job[1]]["kind"] == "wood")
    job = v.job
    at_work(g, b, v)
    g.fx = []
    for _ in range(600):
        step(g)
        if v.job[0] != "repair":
            break
    assert v.job == job and v.mend and g.res["stone"] == 0
    step(g, 200)
    why = [e["why"] for e in g.fx if e.get("k") == "noorder"]
    assert why == ["Repairs wait: not enough stone"]


def test_wood_that_trickles_in_never_makes_it_flap():
    g = game()
    b = build(g, "gate", hp=0.05)
    g._burn_paid_day = g.day
    g.res["wood"] = 0
    v = workers(g)[0]
    alone(g)
    v.job, v.carry = ("hold", v.x, v.y), None
    order(g, [v])
    changes, job = [], v.job
    for i in range(int(60 / DT)):
        if i % 20 == 0:
            g.res["wood"] += 1
        step(g)
        if v.job[0] != job[0]:
            changes.append(g.t)
            job = v.job
    assert changes and b.hp > 0.05 * b.max
    assert all(sum(1 for t in changes if t0 <= t < t0 + 10) <= 2 for t0 in changes)


# ------------------------------------------------------------------------------------------------ RP-R7 the dispatcher
def test_one_repairer_a_building_and_a_fallen_ones_is_free_again():
    g = game()
    bs = [build(g, hp=0.2), build(g, hp=0.3)]
    vs = workers(g)[:3]
    for v in vs:
        v.carry = None
    order(g, vs)
    step(g, 25)
    on = {v.job[1]: v for v in vs if v.job[0] == "repair"}
    assert set(on) == {b.bid for b in bs}
    idle = next(v for v in vs if v.job[0] != "repair")
    gone = on[bs[0].bid]
    g.kill(gone.uid)
    step(g, 25)
    assert idle.job == ("repair", bs[0].bid)
    g._command(on[bs[1].bid], ("hold", 0.0, 0.0))
    assert bs[1].bid not in g._mend_claims()


def test_the_nearest_goes_and_never_more_than_8_in_a_pass():
    g = game(humans=6, vampires=6)
    g.res["wood"] = 999
    bs = [build(g, hp=0.2) for _ in range(12)]
    vs = workers(g)[:12]
    for v in vs:
        v.carry = None
    g.order_mend("h0", vs)
    g._stands_tick()
    for b in bs:
        g._mend_stand(b.bid)
    row = g.hrows[g.mend_list[0][2]][0]
    x, y = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
    first = min(vs, key=lambda v: (math.hypot(v.x - x, v.y - y), v.uid))
    g._mend_pass()
    assert sum(1 for v in vs if v.job[0] == "repair") == fr.PASS_MAX and first.job == ("repair", g.mend_list[0][2])
    g._mend_pass()
    assert sum(1 for v in vs if v.job[0] == "repair") == 12


def test_quiet_ticks_run_at_most_one_pass_a_second():
    g = game()
    v = workers(g)[0]
    order(g, [v])
    step(g, 5)
    n = g.mend_passes
    step(g, 100)
    assert g.mend_passes - n <= 5


# ------------------------------------------------------------------------------------------------ RP-R9, R10 the light
@pytest.mark.parametrize("n,pieces", [(1, 24), (3, 30), (6, 38)])  # the plan's line; the old round ring had 31 at 3v3
def test_every_ring_piece_can_be_mended_from_the_village_side_in_the_towns_light(n, pieces):
    """Of all three plans, their lights standing: a square's corners lie outside the starter torches' light ("Numbers (TP)"
    item 2), which is why every plan has four corner lights. The round ring did without."""
    for plan in range(3):
        mended_from_inside(n, pieces, plan)


def mended_from_inside(n, pieces, plan):
    g = game(humans=n, vampires=n)
    vx, vy = centre(g)
    bs = [g.place_building(it["k"], it["x"], it["y"], f=it["f"], done=True) for it in line_items(g, plan)]
    for p in lay_of(g, plan)["pieces"]:
        if p[0] not in ("wall", "gate"):
            assert g.place_building(p[0], *P.spot(g, p), f=p[3], done=True) is not None
    assert len(bs) == pieces and None not in bs
    home = g.paths.region(g.nav.cell_of(*g._walkable(vx + 2, vy + 2)), "o")
    for b in bs:
        x, y, light = g._stand_of(b.row())
        assert light >= fr.LIT_SPOT and light == pytest.approx(g.spot_light(x, y))
        assert math.hypot(x - vx, y - vy) < math.hypot(b.cx - vx, b.cy - vy)
        assert g.paths.region(g.nav.cell_of(x, y), "o") == home  # inside, with the gate shut
        assert not g.near_post(x, y)


def test_a_gate_whose_door_faces_out_is_mended_from_inside():
    g = game()
    b = build(g, "gate", hp=0.5)
    vx, vy = centre(g)
    out = max(range(4), key=lambda f: fv.DOOR_DIR[f][0] * (b.cx - vx) + fv.DOOR_DIR[f][1] * (b.cy - vy))
    b.f, b.door = out, (2 * b.cx - vx, 2 * b.cy - vy)
    v = at_work(g, b)
    assert math.hypot(v.x - vx, v.y - vy) < math.hypot(b.cx - vx, b.cy - vy)
    step(g, 20)
    assert b.hp > 0.5 * b.max


@pytest.mark.parametrize("light,ok", [(0.54, False), (0.56, True)])
def test_at_night_only_in_the_light(light, ok):
    g = game()
    b = build(g, hp=0.5)
    clock(g, FALL + 60)
    g._burn_paid_day = g.day
    g.spot_light = lambda x, y: light
    v = workers(g)[0]
    v.carry = None
    order(g, [v], b.bid)
    assert said(g) == ([] if ok else ["mend_dark"])
    assert v.mend  # the order stands: it waits for dawn
    step(g, 30)
    assert (v.job == ("repair", b.bid)) is ok
    clock(g, fang_maps.DAY_S + fang_maps.NIGHT_S + 60)
    g.dusk_dawn()
    step(g, 30)
    assert v.job == ("repair", b.bid)


def test_a_light_that_goes_out_calls_it_off_within_a_second():
    g = game()
    b = build(g, hp=0.05)
    clock(g, FALL + 60)
    g._burn_paid_day = g.day
    v = at_work(g, b)
    step(g, 20)
    assert v.job == ("repair", b.bid)
    x, y, _ = g._stand(b.bid)
    vx, vy = centre(g)
    for lt in g.lights:
        if math.hypot(lt[0] - vx, lt[1] - vy) > 1.5:
            lt[3] = 0
    hp = None
    for _ in range(20):
        step(g)
    hp = b.hp
    assert v.job[0] == "hold" and g.spot_light(v.job[1], v.job[2]) >= fr.LIT_SPOT  # on to the light
    assert v.uid in g.dusk_jobs and g.dusk_jobs[v.uid][0] != "repair"
    step(g, 40)
    assert b.hp == hp


def test_at_dusk_one_with_a_lit_building_stays_the_rest_go_in_and_all_repair_again_at_dawn():
    g = game()
    lit, dark = build(g, "gate", hp=0.02), build(g, hp=0.5)
    g.res["wood"] = 999
    clock(g, FALL - 21)
    g._burn_paid_day = g.day
    a, z = workers(g)[:2]
    job = z.job
    at_work(g, lit, a)
    at_work(g, dark, z)
    out = g._stand(dark.bid)
    real = g.spot_light
    g.spot_light = lambda x, y: 0.3 if math.hypot(x - out[0], y - out[1]) < 5 else real(x, y)
    g._mend_stand(dark.bid)
    dark.struck_t = g.t + 1000  # (it stays unmended)
    b_hold = g.mend_hold
    b_hold[dark.bid] = 0
    g._stand_dirty = True
    step(g, 10)
    assert a.job == ("repair", lit.bid)
    clock(g, FALL + 1)
    step(g, 10)
    assert a.job == ("repair", lit.bid) and a.uid not in g.dusk_jobs
    assert z.job[0] == "hold" and g.dusk_jobs[z.uid] == job and z.mend
    dark.struck_t = -1e9
    b_hold.clear()
    clock(g, fang_maps.DAY_S + fang_maps.NIGHT_S + 1)
    g.dusk_dawn()
    assert z.job == job
    z.carry = None
    step(g, 30)
    assert z.job == ("repair", dark.bid)


def test_a_repairer_ordered_at_night_with_nothing_to_mend_goes_to_the_light():
    g = game()
    clock(g, FALL + 60)
    v = next(u for u in workers(g) if u.job[0] == "gather")
    job = v.job
    v.carry = None
    v.x, v.y = g._walkable(centre(g)[0] + 30, centre(g)[1])
    order(g, [v])
    step(g, 10)
    assert v.job[0] == "hold" and g.dusk_jobs[v.uid] == job and v.mend


def test_out_of_its_lit_spot_for_a_repair_and_back_to_the_light_after():
    g = game()
    b = build(g)
    clock(g, FALL + 60)
    g._burn_paid_day = g.day
    v = next(u for u in workers(g) if u.job[0] == "gather")
    job, v.carry = v.job, None
    order(g, [v])
    step(g, 10)
    assert v.uid in g.dusk_jobs
    b.hp = 240
    see(g, b)
    step(g, 30)
    assert v.job == ("repair", b.bid) and v.uid not in g.dusk_jobs and v.mend_base == job
    v.x, v.y, _ = g._stand(b.bid)
    for _ in range(200):
        step(g)
    assert b.hp == b.max and v.job[0] == "hold" and g.dusk_jobs[v.uid] == job


# ------------------------------------------------------------------------------------------------ RP-R6 bots
def bot_think(g):
    g.t += 1.01
    for u in g._players():
        if u.pid in g.bots and u.side == H:
            g.bot_mend()


def test_with_a_player_in_the_village_no_bot_orders_a_repair():
    g = game(humans=1, bots=2, vampires=1)
    build(g, hp=0.3)
    for _ in range(60):
        bot_think(g)
    assert not g.menders and not any(v.mend for v in g.units.values())
    assert not g.bot_mends_first()


@pytest.mark.parametrize("n,want", [(1, 1), (3, 2), (6, 3)])
def test_an_all_bot_village_sends_a_twelfth_of_its_workers_until_the_list_is_empty(n, want):
    g = game(humans=0, bots=n, vampires=n)
    clock(g, 60.0)
    bs = [build(g, hp=0.5) for _ in range(5)]
    for v in workers(g):
        v.carry = None
    bot_think(g)
    mine = [v for v in workers(g) if v.mend]
    assert len(mine) == want and all(v.mend_by is None for v in mine)
    x, y = bs[0].cx, bs[0].cy
    dist = sorted(math.hypot(v.x - x, v.y - y) for v in workers(g) if v.job and v.job[0] != "hold" or v.mend)
    assert max(math.hypot(v.x - x, v.y - y) for v in mine) <= dist[want - 1] + 1e-6  # the nearest
    step(g, 25)
    assert all(v.job[0] == "repair" for v in mine) and g.bot_mends_first()
    for b in bs:
        b.hp = b.max
    see(g, *bs)
    step(g, 25)
    bot_think(g)
    assert not any(v.mend for v in workers(g)) and all(v.job[0] in ("gather", "hunt") for v in mine)
    assert not g.bot_mends_first()


@pytest.mark.parametrize("n", [1, 3])  # 1v1: everybody was called in; 3v3: most are at work (the night shift)
@pytest.mark.parametrize("skill,on", [("easy", 0), ("normal", 1), ("hard", 1)])
def test_an_all_bot_village_at_night_mends_a_bar_only_with_one_and_never_on_easy(skill, on, n):
    g = game(humans=0, bots=n, vampires=n, skill=skill)
    jobs = {v.uid: v.job for v in workers(g)}
    wall = build(g, hp=0.3)
    clock(g, FALL + 40)
    g._burn_paid_day = g.day
    g._recall()
    for _ in range(5):
        bot_think(g)
        step(g, 10)
    assert not any(v.job[0] == "repair" for v in workers(g))
    gate = build(g, "gate", broken=True)
    for _ in range(5):
        bot_think(g)
        step(g, 10)
    out = [v for v in workers(g) if v.job[0] == "repair"]
    assert len(out) == on and all(v.job == ("repair", gate.bid) for v in out)
    if out:
        v = out[0]
        called = v.uid in g.night_jobs
        assert called or n > 1
        day_job = g.night_jobs.get(v.uid, jobs[v.uid])
        v.x, v.y, _ = g._stand(gate.bid)
        for _ in range(int(13 / DT)):
            step(g)
        assert not gate.broken and (v.job[0] == "hold" if called else v.job == day_job)  # back at the huddle, or at work
        g._release()
        assert v.job == day_job
    assert wall.hp == 0.3 * wall.max


def test_a_bot_village_recall_takes_the_repairers_in_with_their_day_job():
    g = game(humans=0, bots=1, vampires=1)
    clock(g, 60.0)
    b = build(g, hp=0.5)
    v = next(u for u in workers(g) if u.job[0] == "gather")
    job = v.job
    g.order_mend(None, [v])
    g._mend_stand(b.bid)
    g._mend_send(v, b.bid)
    g._recall()
    assert v.job[0] == "hold" and g.night_jobs[v.uid] == job


def test_the_bots_repairers_go_back_to_work_when_a_player_is_in_the_village():
    g = game(humans=0, bots=1, vampires=1)
    clock(g, 60.0)
    build(g, hp=0.5)
    bot_think(g)
    v = next(u for u in workers(g) if u.mend)
    g.bot_village = lambda: False
    step(g, 25)
    assert not v.mend and v.job[0] != "repair"


def test_bots_beside_a_player_never_take_the_players_repairer():
    g = game(humans=1, bots=1, vampires=1, skill="hard")
    bot = next(u for u in g._players() if u.pid in g.bots and u.side == H)
    keep, other = workers(g)[:2]
    for v in workers(g):
        if v not in (keep, other):
            g.kill(v.uid)
    g.order_mend("h0", [keep])
    keep.x, keep.y = bot.x, bot.y  # the nearest by far
    g.res.update(wood=999, stone=999, food=999, water=999)
    assert g._arm_workers(bot.x, bot.y) == [v for v in (other,) if v.job and v.job[0] != "hold"]  # towers, axes, pikes
    g._bot_man_towers()
    g.raid_axes(bot, [])
    assert keep.mend and keep.uid not in g._arming
    g.kill(other.uid)
    clock(g, 60.0)
    for _ in range(40):
        g.bot_build(bot)
        g._move(bot, DT)
    assert keep.mend and keep.leader is None
    g.order_mend("h0", [keep])
    assert keep.mend and keep.job[0] != "follow"


# ------------------------------------------------------------------------------------------------ RP-R21 who learns
def _far(g, b):
    """Every vampire far from b, asleep in its own corner."""
    return min(math.hypot(u.x - b.cx, u.y - b.cy) for u in g.units.values() if u.side == V)


def _damaged(mend, stock=100, broken=False):
    def setup(g):
        g.res["wood"] = stock
        for u in g.units.values():
            if u.side == H:
                u.job, u.carry = (("hold", u.x, u.y) if u.pid is None else None), None
        ring = line_items(g)
        away = max(range(len(ring)), key=lambda i: min(math.hypot(u.x - ring[i]["x"], u.y - ring[i]["y"])
                                                       for u in g.units.values() if u.side == V))
        b = build(g, hp=0.3, i=away)
        g.vrows.pop(b.bid, None)  # the vampires never saw it
        g.vknown.discard(b.bid)
        g.vknown_ver += 1
        g.vknown_test = b
        if mend:
            v = at_work(g, b)
            assert _far(g, b) > g.sight_range(V) + 5
            g.order_mend("h0", [v])
    return setup


def test_vampires_and_watchers_learn_nothing_of_repairs_out_of_their_sight():
    a, b = assert_vampire_blind(_damaged(True), _damaged(True, stock=0), ticks=60)
    assert a.vknown_test.hp > b.vknown_test.hp  # the wall was mended in one of them
    assert a.res["wood"] != b.res["wood"]


def test_vampires_learn_nothing_of_an_order_or_the_list():
    def quiet(ordered):
        def setup(g):
            if ordered:
                g.order_mend("h0", workers(g)[:3])
            b = build(g, hp=0.5 if ordered else None)
            for mem in (g.vrows,):
                mem.pop(b.bid, None)
            g.vknown.discard(b.bid)
            g.vknown_ver += 1
        return setup
    a, b = assert_vampire_blind(quiet(True), quiet(False), ticks=2)
    assert a.view("h0")["rep"] == 1 and b.view("h0")["rep"] == 0
    assert "rep" not in a.view("v0") and "mend" not in a.view("v0")


def test_humans_learn_nothing_of_damage_nobody_saw():
    def setup(share):
        def go(g):
            it = line_items(g)[0]
            b = g.place_building("wall", it["x"], it["y"], f=it["f"], done=True)
            see(g, b)
            for u in g.units.values():  # every human far off
                if u.side == H:
                    u.x, u.y, u.job = g.play[0] + 5, g.play[1] + 5, None
            b.hp = b.max * share
            b.struck_t = g.t
            g.order_mend("h0", workers(g)[:2])
            g.hit = b
        return go
    a, b = assert_human_blind(setup(1.0), setup(0.4), ticks=20)
    assert a.hit.hp > b.hit.hp and b.mend_list == []


def test_the_view_gives_humans_the_count_and_now_and_then_the_repairers():
    g = game()
    build(g, hp=0.5)
    build(g, hp=0.95)
    v = workers(g)[0]
    order(g, [v])
    assert g.view("h0")["rep"] == 1 and g.view("h0")["mend"] == [v.uid]
    sent = 0
    g.mend_changed = -1e9
    for g.tick_no in range(40, 120, g.SEND_EVERY):  # every 2 s (TP-R7)
        sent += "mend" in g.view("h0")
    assert sent == 2
    g._command(v, ("hold", v.x, v.y))
    assert g.view("h0")["mend"] == []


def test_the_dawn_line_says_nobody_is_on_it_and_is_never_cut():
    g = game()
    for _ in range(3):
        build(g, hp=0.5)
    line = "3 to repair, nobody on it. Pick a villager, Repair (V)."

    def lines():
        g.fx = []
        g._send_night_summary()
        return next((e["lines"] for e in g.fx if e["k"] == "nightsum" and e["to"] == "h0"), [])
    assert lines() == [line]
    g.nsum["broke"] = [f"line {i}" for i in range(6)]
    assert lines() == ["line 0", "line 1", "line 2", line]
    order(g, workers(g)[:1])
    assert lines() == ["line 0", "line 1", "line 2", "line 3"] and g.mend_view()["rep"] == 3
    assert not any(e.get("to") == "v0" for e in g.fx if e["k"] == "nightsum")


def test_a_repairer_killed_at_night_is_named_as_sent_to_repair():
    g = game()
    clock(g, FALL + 60)
    v = at_work(g, build(g, hp=0.5))
    assert g._sent_to(v) == "to repair"


# ------------------------------------------------------------------------------------------------ RP-R22 the tick
def mend_load():
    """RP's worst state on `max_load`: 40 damaged buildings, 10 of them gates with a broken bar, 12 repairers at work and
    42 idle ones, a player's village (an all-bot one sends one repairer at night), at night in the light."""
    from arcade.tests.test_fang import max_load
    g = max_load()
    g.bot_village = lambda: False
    g._burn_paid_day = g.day
    g.res.update(wood=9999, stone=9999)
    walls = [b for b in g.buildings.values() if b.kind == "wall"][:40]
    for i, b in enumerate(walls):
        b.hp = b.max * (0.1 + 0.01 * i)
        b.max *= 50  # they stay at it
        b.hp *= 50
        if i % 4 == 3:  # sabotaged
            g.nav.remove_building(b.bid)
            b.kind, b.broken = "gate", True
            g.nav.add_building(b.bid, b.x0, b.y0, b.x1, b.y1, gate=True)
            g.nav.set_barred(b.bid, False)
    for k, lt in enumerate(g.lights[-12:]):
        lt[0], lt[1] = round(walls[k].cx, 1), round(walls[k].cy, 1)
    g.static_version += 1
    see(g, *walls)
    vs = [u for u in g.units.values() if u.alive and u.kind == fang.VILLAGER]
    while len(vs) < 54:
        s = next(u for u in g.units.values() if u.alive and u.kind == fang.SOLDIER)
        s.kind, s.post, s.w = fang.VILLAGER, None, None
        vs.append(s)
    vs = vs[:54]
    g.order_mend("h0", vs)
    for b in walls:
        g._mend_stand(b.bid)
    lit = [b for b in walls if g.mend_lit(b.bid)]
    assert len(lit) >= 12
    for v, b in zip(vs, lit[:12]):
        v.carry = v.target = None
        v.x, v.y, _ = g._stand(b.bid)
        g._mend_send(v, b.bid)
    return g, vs


def test_the_mending_of_one_tick_is_within_its_share():
    def run():
        g, vs = mend_load()
        on = [v for v in vs if v.job[0] == "repair"]
        hp = {v.job[1]: g.buildings[v.job[1]].hp for v in on}
        assert sum(b.broken for b in g.buildings.values()) == 10 and any(g.buildings[bid].broken for bid in hp)
        g.mend_hold = {bid: math.inf for _, _, bid in g.mend_list if bid not in hp}  # the other 42 stay idle
        spent = [0.0]

        def timed(fn):
            def go(*a):
                t0 = time.thread_time()
                fn(*a)
                spent[0] += time.thread_time() - t0
            return go
        g._mend_tick, g._mend_step = timed(g._mend_tick), timed(g._mend_step)
        ticks = []
        for _ in range(80):
            spent[0] = 0.0
            g.t += DT
            g.villagers_step(DT)
            ticks.append(1000 * spent[0])
        assert len(on) == 12 and all(v.job == ("repair", bid) for v, bid in zip(on, hp))
        assert all(g.buildings[bid].hp > h or g.buildings[bid].fix > 0 for bid, h in hp.items())
        return ticks
    ticks = tickwise_min(run)
    med = statistics.median(ticks)
    print(f"\nrepairs a tick at max load: median {med:.3f} ms, max {max(ticks):.3f} ms (share 0.08)")
    assert med <= 0.08 * 2 * perf_scale()


def test_a_pass_over_40_damaged_buildings_and_54_repairers_is_cheap():
    g, vs = mend_load()
    best = math.inf
    for _ in range(8):
        for v in vs:
            if v.job and v.job[0] == "repair":
                v.job = ("hold", v.x, v.y)
            v.carry = v.target = None
        t0 = time.thread_time()
        g._mend_pass()
        best = min(best, 1000 * (time.thread_time() - t0))
    print(f"\nrepair dispatcher pass: {best:.3f} ms (limit 0.3)")
    assert best <= 0.3 * 2 * perf_scale()
