"""Audit item 10, stone early (game-designer brief 67058638 + ruling R1 71b150f4): ceil(workers / 12) villagers start
on the quarry, taken from the round robin's berry slots beyond the first, then (1v1 only) its hunt slots beyond the
first; bots run the same default jobs; a hero bot takes the quarry worker after the water carrier; "not enough stone"
says where the quarry is."""
import math

import pytest

from arcade.games import fang, fang_maps
from arcade.games import fang_village as fv
from arcade.tests.test_fang_night import big
from arcade.tests.test_fang_village import game, run

MIXES = [(1, 1), (1, 2), (2, 1), (2, 2), (6, 6)]


def counts(g):
    c = {}
    for u in g.units.values():
        if u.kind == fang.VILLAGER and u.side == fang.HUMANS:
            k = g.nodes[u.job[1]]["kind"] if u.job[0] == "gather" else u.job[0]
            c[k] = c.get(k, 0) + 1
    return c


def before(h, v):
    """The start jobs without the quarry rule (the round robin over all villagers, soldiers first)."""
    s0 = 4 * h + 4 * v
    soldiers = round(s0 / 4)
    c = {}
    for i in range(soldiers, s0):
        k = ("water", "berries", "wood", "hunt")[i % 4]
        c[k] = c.get(k, 0) + 1
    return c


# ------------------------------------------------------------------------------------------------ Done means 1
@pytest.mark.parametrize("h,v", MIXES)
def test_default_jobs_put_ceil_workers_over_12_on_the_quarry_from_spare_berry_then_hunt_slots(h, v):
    g = big(h, v)
    now, was = counts(g), before(h, v)
    workers = sum(was.values())
    assert now.get("stone", 0) == fv.stone_workers(workers) == math.ceil(workers / 12)
    assert now["water"] == was["water"] and now["wood"] == was["wood"]  # never touched
    assert now["berries"] >= 1 and now["hunt"] >= 1
    from_berries = was["berries"] - now["berries"]
    from_hunt = was["hunt"] - now["hunt"]
    assert from_berries + from_hunt == now["stone"]
    if (h, v) == (1, 1):  # R1: wood 2, hunt 2, water 1, berries 1 -> the 2nd hunter goes to the quarry
        assert was == {"wood": 2, "hunt": 2, "water": 1, "berries": 1} and from_hunt == 1 and from_berries == 0
    else:
        assert from_hunt == 0


def test_the_quarry_rule_sizes():
    assert [fv.stone_workers(w) for w in (6, 9, 12, 13, 36)] == [1, 1, 1, 2, 3]
    assert fv.stone_slots(8, 2) == {7}  # 1v1: berries at 5 only, hunts at 3 and 7 -> the 2nd hunter
    assert fv.stone_slots(48, 12) == {17, 21, 25}  # 6v6: the 2nd-4th berry pickers


# ------------------------------------------------------------------------------------------------ Done means 2
def test_quarry_income_formula_at_carry_12():
    """12 a load over the quarry trip (straight line from the storehouse, an upper bound on the path), a huddled
    day of DAY_S - the longest leave lead: >= 84 stone a day at 1v1; food, water and wood slots unchanged (test 1)."""
    g = game(settings={"speed": "normal"})
    q = g.quarry_node()
    sx, sy = g.m["village"]["storehouse"]
    d = math.hypot(q["sx"] - sx, q["sy"] - sy)
    w = fang_maps.WALK_SPEED
    trip = d / w + fv.LOAD_S + d / (w * fv.CARRY_MULT)
    day = fang_maps.DAY_S - 1.2 * d / (w * fv.CARRY_MULT) - 5.0
    print(f"\nquarry {d:.1f} m, trip {trip:.1f} s, {fv.CARRY * day / trip:.0f} stone a day")
    assert fv.CARRY * day / trip >= 84


# ------------------------------------------------------------------------------------------------ Done means 3
def test_the_1v1_default_day_has_stone_early():
    g = game(settings={"speed": "normal"})
    stone0 = g.res["stone"]
    run(g, 40, dt=0.1)
    assert g.res["stone"] > stone0  # the first load by ~33 s
    fall = g._night_times()[1]
    run(g, fall - g.t, dt=0.1)
    assert g.res["stone"] - stone0 >= 84 - fv.CARRY  # ~7 loads by nightfall (the last one may land at dusk)


# ------------------------------------------------------------------------------------------------ Done means 4
def test_the_map_is_unchanged():
    m = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
    stone = [r for r in m["resources"] if r["kind"] == "stone"]
    assert len(stone) == 2 and sum(1 for r in stone if r.get("face")) == 1
    assert all("amount" not in r and "amt" not in r for r in stone)


# ------------------------------------------------------------------------------------------------ Done means 6
def test_a_bot_hero_takes_the_quarry_worker_after_the_water_carrier():
    g = big(1, 1)
    by = {}
    for u in g.units.values():
        if u.kind == fang.VILLAGER and u.side == fang.HUMANS:
            k = g.nodes[u.job[1]]["kind"] if u.job[0] == "gather" else u.job[0]
            by[k] = g._builder_rank(u)
    assert by["hunt"] < by["berries"] < by["water"] < by["stone"] < by["wood"]


# ------------------------------------------------------------------------------------------------ Done means 7
def test_short_of_stone_names_the_quarry_to_that_player_only():
    g = game(settings={"speed": "normal"})
    place, s = g.quarry_place()
    assert place.endswith("of the village") and place.split()[0] in fv.COMPASS and 5 <= s <= 20
    w = g._short("stone")
    assert w.code == "short_stone" and w == f"Not enough stone: the quarry is {place}, about {s} s away"
    assert g._short("wood") == "Not enough wood" and g._short("wood").code == "short"
    g.res["stone"] = 0
    assert g._short("wood and stone").code == "short_stone"


def test_the_static_carries_the_quarry_place_for_the_greyed_build_tiles():  # verifier item 9
    g = game()
    place, s = g.static("h0")["quarry"]
    assert (place, s) == g.quarry_place() and place.endswith(" of the village") and s > 0
