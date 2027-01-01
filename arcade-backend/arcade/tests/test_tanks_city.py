"""Nexin Tanks, cities: housing, coins, research and factories (docs/arcade/nexin-tanks.md)."""
import itertools

import pytest

from arcade.games import tanks_data as D
from arcade.games import tanks_map
from arcade.games.tanks_city import City, share_houses


class Open:
    def at(self, x, y):
        return 0


def city(coins=1e6):
    """A city with its first house built."""
    c = City(0, (76, 76, 1, 1), itertools.count(1).__next__)
    c.coins = 1e6
    c.build("house", None, 83, 73)
    c.coins = coins
    return c


def run(c, seconds, out_there=None):
    return [e for _ in range(round(seconds * D.TICK)) for e in c.step(D.DT, out_there)]


def know(c, *items):
    c.known.update(items)


# ------------------------------------------------------------------ housing
def test_a_house_gives_to_the_closest_two_buildings_whenever_they_were_built():
    assert share_houses([(1, 0, 0)], [(2, 20, 0), (3, 10, 0), (4, 5, 0)]) == {3, 4}


def test_a_house_too_far_away_gives_nothing():
    assert share_houses([(1, 0, 0)], [(2, 30, 0), (3, 30.1, 0)]) == {2}


def test_at_three_houses_a_building_one_that_cannot_be_completed_leaves_them_to_the_next():
    houses = [(1, 0, 0), (2, 2, 0), (3, 4, 0), (4, 40, 0)]
    assert share_houses(houses, [(5, 1, 1), (6, 38, 0)], per=3) == {5}
    # 6 is closest to house 4 and takes it first, but can never have three
    assert share_houses(houses[1:], [(6, 41, 0), (5, 20, 0)], per=3) == {5}


def test_losing_a_house_stops_two_buildings_at_most():
    c = city()
    c.build("research", "laser", 90, 80)
    c.build("research", "medkit", 60, 90)
    c.build("house", None, 100, 90)
    c.build("research", "bomb", 100, 100)
    c.build("research", "base", 108, 90)
    works = [b for b in c.buildings.values() if b.kind == "research"]
    assert all(b.housed for b in works)
    c.lose(next(b.id for b in c.buildings.values() if b.x == 100 and b.y == 90))
    assert sum(not b.housed for b in works) == 2


def test_the_mayor_hears_what_a_place_would_do_to_the_housing():
    c = city()
    a, b = c.build("research", "laser", 90, 73), c.build("research", "medkit", 100, 73)
    assert c.housing_if("factory", 104, 80) == (False, [])
    assert c.housing_if("factory", 82, 80) == (True, [b.id])
    assert c.housing_if("house", 104, 80) == (True, [])
    assert a.housed and b.housed  # asking changes nothing


# ------------------------------------------------------------------ building
def test_a_city_starts_with_only_a_command_centre_and_coins_for_its_first_lasers():
    c = City(0, (76, 76, 1, 1), itertools.count(1).__next__)
    assert sorted(b.kind for b in c.buildings.values()) == ["centre"] and c.income == 10
    assert c.coins == D.COST["house"] + D.COST["research"] + D.COST["factory"]


def test_on_every_site_the_starter_city_stands_on_open_ground():
    m = tanks_map.load()
    for s in m.sites:
        for b in City(0, s, itertools.count(1).__next__).buildings.values():
            assert not any(m.at(b.x + i + 0.5, b.y + j + 0.5) for i in range(6) for j in range(6))


def test_lasers_and_base_turrets_come_first_and_each_research_needs_the_one_before():
    c = city()
    assert c.why_not("house") is None
    assert {i for i in D.ITEMS if c.why_not("research", i) is None} == {"laser", "base"}
    assert all(c.why_not("factory", i) == "research" for i in D.ITEMS)
    assert c.why_not("factory", "laser") == "research"
    for line in (("laser", "bomb", "medkit", "orb", "rocket", "dfg"), ("base", "mine", "plasma", "wall", "sleeper")):  # the owner's order
        for item, after in zip(line, (*line[1:], None)):
            assert c.why_not("research", item) is None and (after is None or c.why_not("research", after) == "research"), item
            know(c, item)
    assert set(D.NEEDS) == set(D.ITEMS)


def test_a_hospital_can_always_be_built_and_more_than_one():
    c = city()
    assert not c.known and c.why_not("hospital") is None
    c.build("hospital", None, 90, 80)
    assert c.why_not("hospital") is None
    c.coins = 499
    assert c.why_not("hospital") == "coins"


@pytest.mark.parametrize("ask", [("centre", None), ("house", "laser"), ("research", None), ("research", "gun"), (None, None), ("x", [])])
def test_nonsense_is_never_built(ask):
    try:
        assert city().why_not(*ask) == "nonsense"
    except TypeError:
        pytest.fail("it must not trip over an odd message")


def test_one_of_each_and_only_with_enough_coins():
    c = city(299)
    assert c.why_not("research", "laser") == "coins"
    c.coins = 300
    c.build("research", "laser", 90, 73)
    assert c.coins == 0 and c.why_not("research", "laser") == "have"


def test_a_building_needs_open_ground_inside_the_city():
    c, m = city(), Open()
    assert c.fits(m, 91, 81) and not c.fits(m, 85, 75) and c.fits(m, 89, 75)  # the house stands at 83, 73
    assert c.fits(m, 129, 81) and not c.fits(m, 131, 81) and c.fits(m, 17, 17) and not c.fits(m, 15, 17)
    assert not c.fits(m, 91, 81, blocked=[(96.5, 86.5, 2, 2)]) and not c.fits(m, 91.0, 81)
    # the grid: squares of 2 tiles, lined up with the command centre at 73, 73
    assert not c.fits(m, 90, 81) and not c.fits(m, 91, 80)
    real = tanks_map.load()
    found = [x for x in range(20, 130) if c.fits(real, x, 61)]
    assert found
    for x in found:
        assert not any(real.at(x + i + 0.5, 61 + j + 0.5) for i in range(6) for j in range(6))


# ------------------------------------------------------------------ time and money
def test_the_first_lasers_are_there_soon_after_thirty_seconds_of_research():
    c = City(0, (76, 76, 1, 1), itertools.count(1).__next__)
    c.build("house", None, 83, 73)
    c.build("research", "laser", 90, 80)
    assert run(c, 29.9) == [] and run(c, 0.2) == [("research", "laser")]
    f = c.build("factory", "laser", 66, 84)
    assert f.housed and c.income == 13.5
    assert run(c, D.MAKE["laser"] + 0.1) == [("item", "laser")] and f.stock == 1


def test_a_whole_city_earns_well_and_a_little_more_without_research():
    c = city()
    know(c, *D.ITEMS)
    for i in range(11):
        c.build("house", None, 20 + 7 * i, 100)
    for i, item in enumerate(D.ITEMS):
        c.build("research", item, 20 + 7 * i, 93)
        c.build("factory", item, 20 + 7 * i, 107)
    assert all(b.housed for b in c.buildings.values()) and c.income == 48.5
    for b in [b for b in c.buildings.values() if b.kind == "research"]:
        c.lose(b.id)
    assert c.income == 54


def test_labs_leave_a_young_city_nearly_all_its_income():
    """The owner: "having just 2 research facilities up reduces my income to the point where i cant really build anymore"."""
    c = city()
    for i, item in enumerate(D.ITEMS):
        c.build("research", item, 20 + 7 * i, 93)
        if i == 1:
            assert c.income >= 0.9 * D.INCOME
    assert c.income > 0  # even every lab at once, without one factory


def test_coins_stop_at_nothing_and_research_waits(monkeypatch):
    monkeypatch.setattr(D, "UPKEEP", 2.0)  # dear enough for a loss
    c = city()
    know(c, "laser", "base")
    c.build("house", None, 100, 100)
    c.build("house", None, 60, 100)
    for i, item in enumerate(("laser", "medkit", "dfg", "bomb", "base", "wall")):
        c.build("research", item, 60 + 8 * i, 92)
    c.coins = 0.0
    assert c.income == -2 and run(c, 30) == [] and c.coins == 0


def test_a_factory_stops_without_its_research_but_still_earns():
    c = city()
    lab = c.build("research", "laser", 90, 80)
    run(c, D.RESEARCH_SECONDS + 0.1)
    f = c.build("factory", "laser", 66, 84)
    c.lose(lab.id)
    assert run(c, 20) == [] and f.stock == 0 and c.income == 14 and "laser" in c.known
    c.build("research", "laser", 90, 80)
    assert run(c, D.RESEARCH_SECONDS - 1) == [] and ("item", "laser") in run(c, 1 + D.MAKE["laser"] + 1)


def test_a_bay_fills_up_and_a_player_takes_what_they_can_carry():
    c = city()
    c.build("research", "medkit", 90, 80).done = True
    f = c.build("factory", "medkit", 66, 84)
    run(c, 100)
    assert f.stock == 4 and c.take(f, 1) == 1 and c.take(f, 2) == 0 and f.stock == 3


def test_a_laser_for_each_of_the_four_players_and_ten_of_each_turret():
    """The owner: "there isn't a reason for the factory to create more than 4 lasers - one for each player"; "there should be 10 turrets"."""
    c = city()
    for k, (item, most) in enumerate([("laser", 4), ("base", 10), ("plasma", 10), ("sleeper", 10)]):
        c.build("house", None, 40 + 10 * k, 100)
        c.build("research", item, 40 + 10 * k, 93).done = True
        f = c.build("factory", item, 40 + 10 * k, 107)
        run(c, D.MAKE[item] * 12)
        assert f.stock == most
        f.stock = 0
        run(c, D.MAKE[item] * 12, {item: most - 1})
        assert f.stock == 1  # only what was lost is made again
        f.stock = 0
        run(c, D.MAKE[item] * 3, {item: most})
        assert f.stock == 0


def test_one_orb_at_a_time():
    c = city()
    c.build("research", "orb", 90, 80).done = True
    f = c.build("factory", "orb", 66, 84)
    assert run(c, 200) == [("item", "orb")] and c.take(f, 0) == 1
    assert run(c, 100, {"orb": 1}) == [] and run(c, 60.1) == [("item", "orb")]


def test_what_a_lost_factory_made_goes_dark_until_twenty_seconds_after_it_is_rebuilt():
    c = city()
    know(c, "base")
    assert c.works("base")
    f = c.build("factory", "base", 66, 84)
    assert c.works("base") and c.lose(f.id) == "base" and not c.works("base")
    run(c, 60)
    assert not c.works("base")
    c.build("factory", "base", 66, 84)
    run(c, 19.8)
    assert not c.works("base")
    run(c, 0.4)
    assert c.works("base")


def test_a_city_can_be_orbed_with_eleven_buildings_or_an_orb_factory():
    c = city()
    know(c, *D.ITEMS)
    ids = [c.build("house", None, 20 + 7 * i, 100).id for i in range(9)]  # and the one it has
    assert not c.orbable
    ids.append(c.build("hospital", None, 20, 107).id)  # any building counts, the command centre doesn't
    assert len(c.buildings) == 12 and c.orbable
    c.lose(ids[0])
    assert not c.orbable
    d = city()
    know(d, *D.ITEMS)
    d.build("research", "orb", 90, 80)
    run(d, 60.1)
    assert not d.orbable  # its research alone opens nothing
    f = d.build("factory", "orb", 66, 84)
    assert d.orbable
    d.lose(f.id)
    assert not d.orbable
