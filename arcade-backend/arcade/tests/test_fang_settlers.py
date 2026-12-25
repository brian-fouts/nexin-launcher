"""Of Fire and Fang, the settler comeback discount (docs/arcade/of-fire-and-fang.md "Numbers (SD1)", docs/tech SD-R1 to
SD-R7): the price, the act, the human view, the bot village's purchases, and what vampires never learn. No sims."""
import math
import random

import pytest

from arcade.games import fang
from arcade.games import fang_village as fv
from arcade.tests.fang_leaks import WATCHER, assert_vampire_blind


def game(humans=1, vampires=1, bots=0, skill="normal"):
    g = fang.Game({"bot_skill": skill}, random.Random(1))
    for i in range(humans):
        assert g.seat(f"h{i}", f"Hero {i}", fang.HUMANS)
    for _ in range(bots):
        g.add_bot(fang.HUMANS)
    for i in range(vampires):
        assert g.seat(f"v{i}", f"Vamp {i}", fang.VAMPIRES)
    g.begin()
    return g


def lose(g, n):
    for u in [u for u in g.units.values() if u.alive and u.kind == fang.VILLAGER][:n]:
        g.kill(u.uid)


def stock(g, food, water):
    g.res["food"], g.res["water"] = food, water


def price(strength, s0):
    p = fv.settler_price(strength, s0)
    return p["food"], p["water"]


# ------------------------------------------------------------------------------------------------ SD-R1 the price
@pytest.mark.parametrize("share,want", [((8, 8), (20, 10)), ((7, 8), (18, 9)), ((6, 8), (15, 8)), ((5, 8), (13, 7)),
                                        ((4, 8), (10, 5)), ((2, 8), (10, 5)), ((0, 8), (10, 5))])
@pytest.mark.parametrize("s0", [8, 24, 48])
def test_the_price_table(share, want, s0):
    assert price(share[0] * s0 // share[1], s0) == want


def test_the_price_is_whole_within_its_bounds_and_never_falls_as_the_village_grows():
    for s0 in range(8, 49):
        rows = [price(n, s0) for n in range(s0 + 13)]
        assert all(type(k) is int for r in rows for k in r)
        assert all(a[0] <= b[0] and a[1] <= b[1] for a, b in zip(rows, rows[1:]))
        assert rows[0] == (10, 5) and set(rows[s0:]) == {(20, 10)}
    assert price(0, 0) == price(5, 0) == (20, 10)


def test_the_base_price_is_not_shared_with_the_caller():
    fv.settler_price(9, 8)["food"] = 0
    assert fv.SETTLER == {"food": 20, "water": 10}


def test_letting_villagers_die_never_pays():
    """SD1 item 3: every death makes the way back dearer, and the food a dead villager saves (2 a dawn) covers buying
    them back only after 6 missed dawns."""
    for s0 in range(8, 49):
        back = [sum(price(k, s0)[0] for k in range(n, s0)) for n in range(s0 + 1)]
        assert all(a > b for a, b in zip(back, back[1:]))
        assert all(back[n] / (fv.UPKEEP["food"] * (s0 - n)) >= 6.0 for n in range(s0))


# ------------------------------------------------------------------------------------------------ SD-R3 the act
def test_two_buys_in_one_tick_pay_the_first_then_the_second_price():
    g = game()
    lose(g, 2)  # 6 of 8
    stock(g, 33, 17)  # 15 + 8, then 18 + 9: exactly both
    g.command("h0", {"t": "settler"})
    assert (g.res["food"], g.res["water"], g.settlers) == (18, 9, 1)
    g.command("h0", {"t": "settler"})
    assert (g.res["food"], g.res["water"], g.settlers) == (0, 0, 2)


@pytest.mark.parametrize("food,water,what", [(32, 17, "food"), (33, 16, "water"), (32, 16, "food and water")])
def test_the_second_buy_is_refused_when_the_stock_no_longer_covers_its_price(food, water, what):
    g = game()
    lose(g, 2)
    stock(g, food, water)
    g.command("h0", {"t": "settler"})
    g.fx = []
    g.command("h0", {"t": "settler"})
    assert (g.res["food"], g.res["water"], g.settlers) == (food - 15, water - 8, 1)
    e, = g.fx
    assert (e["to"], e["c"], e["why"]) == ("h0", "short", str(fv.why_("short", what=what)))


def test_a_price_or_count_in_the_message_changes_nothing():
    for extra in ({"price": 0}, {"price": {"food": 0, "water": 0}}, {"n": 5}, {"n": math.nan}, {"food": -99}, {"s0": []}):
        g = game()
        lose(g, 2)
        stock(g, 100, 100)
        g.command("h0", {"t": "settler", **extra})
        assert (g.res["food"], g.res["water"], g.settlers) == (85, 92, 1), extra


@pytest.mark.parametrize("case", ["vampire", "watcher", "dead hero", "bot seat", "list", "no dict", "none", "other unit"])
def test_a_bad_settler_act_changes_nothing(case):
    g = game(bots=1)
    lose(g, 4)
    stock(g, 100, 100)
    bot = next(p for p in g.bots)
    if case == "dead hero":
        g.kill(g.by_pid["h0"])
    pid = {"vampire": "v0", "watcher": WATCHER, "bot seat": bot}.get(case, "h0")
    msg = {"list": {"t": ["settler"]}, "no dict": ["settler"], "none": None, "other unit": {"t": "settler", "u": 99999}}
    g.command(pid, msg.get(case, {"t": "settler"}))
    assert (g.res["food"], g.res["water"], g.settlers) == (100, 100, 0)


def test_the_cap_and_the_arrival_at_dawn_are_unchanged():
    g = game()
    assert g.vcap == g.s0 + 12
    lose(g, 3)
    for _ in range(g.vcap + 5):
        stock(g, 500, 500)
        g.command("h0", {"t": "settler"})
    assert g.townsfolk() + g.settlers == g.vcap  # people may buy past the starting size, up to the cap
    n = g.townsfolk()
    g._dawn()
    assert g.townsfolk() == n + 15 and g.settlers == 0


# ------------------------------------------------------------------------------------------------ SD-R4 the view
def test_the_human_view_ends_with_the_price_the_act_then_charges():
    g = game()
    for lost, want in ((0, [20, 10]), (2, [15, 8]), (4, [10, 5])):
        lose(g, lost - (8 - g.townsfolk()))
        r = g.view("h0")["r"]
        assert len(r) == 11 and r[9:] == want
    stock(g, 100, 100)
    g.command("h0", {"t": "settler"})
    assert (g.res["food"], g.res["water"]) == (90, 95)
    assert g.view("h0")["r"][9:] == [13, 7]  # the one bought counts at once
    assert g.static("h0")["settler"] == g.static("v0")["settler"] == g.static(WATCHER)["settler"] == fv.SETTLER


# ------------------------------------------------------------------------------------------------ SD-R5 / WB3 leaks
def test_vampires_and_watchers_learn_nothing_of_losses_purchases_or_the_price():
    def losses(g):
        stock(g, 100, 100)
        lose(g, 5)
        for _ in range(2):
            g.command("h0", {"t": "settler"})
        assert g.settlers == 2

    a, b = assert_vampire_blind(lambda g: stock(g, 100, 100), losses)
    assert a.view("h0")["r"] != b.view("h0")["r"]  # the humans do see it


@pytest.mark.parametrize("where", ["view", "static", "static_key", "fx"])
def test_the_leak_helper_catches_a_leak_on_every_channel(where, monkeypatch):
    real = getattr(fang.Game, where, None)
    if where == "view":
        monkeypatch.setattr(fang.Game, "view", lambda g, pid: {**real(g, pid), "n": g.settlers})
    elif where == "static":
        monkeypatch.setattr(fang.Game, "static", lambda g, pid=None: {**real(g, pid), "n": g.settlers})
    elif where == "static_key":
        monkeypatch.setattr(fang.Game, "static_key", lambda g, pid: (real(g, pid), g.settlers))

    def bought(g):
        g.settlers = 1
        if where == "fx":
            g.emit("phase", n=1)  # an event everybody gets

    with pytest.raises(AssertionError, match=f"{where} gives"):
        assert_vampire_blind(lambda g: None, bought, ticks=0)


# ------------------------------------------------------------------------------------------------ SD-R6 bot villages
def bot_village(skill="normal", vampires=1, heroes=1, lost=1):
    g = game(humans=0, vampires=vampires, bots=heroes, skill=skill)
    lose(g, lost)
    return g


def settle(g, seconds=1):
    for _ in range(seconds):
        g.t += 1.0
        g.bot_settle()


def reserve(g):
    return fv.upkeep_need(sum(1 for u in g.units.values() if u.alive and u.side == fang.HUMANS))


@pytest.mark.parametrize("food,water,buys", [(0, 0, 1), (-1, 0, 0), (0, -1, 0)])
def test_a_bot_village_buys_only_what_leaves_the_next_dawns_upkeep(food, water, buys):
    g = bot_village()  # 7 of 8: 18 + 9; the hero eats too
    keep = reserve(g)
    assert keep == {"food": 16, "water": 16}
    stock(g, keep["food"] + 18 + food, keep["water"] + 9 + water)
    settle(g)
    assert g.settlers == buys
    if buys:
        assert g.res["food"] == keep["food"] and g.res["water"] == keep["water"]


def test_a_bot_village_at_its_starting_size_buys_none():
    g = bot_village(lost=0)
    stock(g, 999, 999)
    settle(g, 5)
    assert g.settlers == 0 and g.res["food"] == 999


@pytest.mark.parametrize("skill,vampires,heroes,want", [("easy", 1, 1, 1), ("normal", 1, 1, 1), ("hard", 1, 1, 2),
                                                        ("normal", 3, 3, 3), ("hard", 3, 3, 6)])
def test_a_bot_villages_settlers_in_a_match_are_limited_per_vampire_seat(skill, vampires, heroes, want):
    g = bot_village(skill, vampires, heroes, lost=0)
    came = 0
    for _ in range(4):  # days: it goes on losing people, the limit is the match's
        lose(g, 5)
        stock(g, 999, 999)
        settle(g, 10)
        came += g.settlers
        g._dawn()
    assert came == g.bot_settlers == want


def test_a_bot_village_buys_at_most_one_a_second_whatever_its_heroes():
    g = bot_village("hard", 3, 3, lost=6)
    stock(g, 999, 999)
    g.t += 1.0
    for _ in range(3):
        g.bot_settle()
    assert g.settlers == 1


@pytest.mark.parametrize("night", [False, True])
def test_a_hero_bot_buys_in_its_think_slot_by_day_and_by_night(night):
    g = bot_village()
    g.t = g.static()["day_s"] + 5 if night else g.static()["edge_s"] + 5  # a match opens at dawn
    stock(g, 999, 999)
    for _ in range(10):  # two rounds of the think slots
        g.step(0.05)
    assert g.phase == ("night" if night else "day") and g.settlers == 1


def test_a_bot_beside_a_human_never_buys_and_people_have_no_match_limit():
    g = game(humans=1, bots=1)  # S0 12
    lose(g, 6)
    stock(g, 999, 999)
    settle(g, 5)
    for _ in range(10):
        g.step(0.05)
    assert g.settlers == 0
    for _ in range(5):
        g.command("h0", {"t": "settler"})
    assert g.settlers == 5 and g.bot_settlers == 0
