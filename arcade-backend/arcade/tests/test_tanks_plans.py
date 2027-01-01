"""Nexin Tanks: every drawn city keeps the design's seven rules at every stage (docs/arcade/nexin-tanks.md "What every plan has to
satisfy"), by formula, on every site it can stand on."""
import functools

import pytest

from arcade.games import tanks_data as D
from arcade.games import tanks_map
from arcade.games import tanks_plans as P
from arcade.games.tanks import front
from arcade.games.tanks_city import City
from arcade.games.tanks_field import overlap
from arcade.tools import tanks_plan_make as M

M_ = tanks_map.load()
ALL = [(style, i) for style in P.STYLES for i in range(4)]
DRAWN = [(style, i) for style in P.STYLES for i in (0, 3)]  # the other two are these, mirrored left to right


@functools.lru_cache(maxsize=None)
def built(style, i):
    site = M_.sites[i]
    p = P.plan(style, site)
    return site, p, *P.stand(M_, site, p)


@pytest.mark.parametrize("style,i", ALL)
def test_a_city_can_be_built_in_its_order_by_the_games_own_rules(style, i):
    site, p, _, _ = built(style, i)
    c = City(i, site, iter(range(1, 999)).__next__)
    c.coins = 1e9
    for k, item, x, y in p["build"]:
        assert c.why_not(k, item) is None and c.fits(M_, x, y, front(site)), (k, item)
        b = c.build(k, item, x, y)
        if k == "research":
            c.known.add(item)  # so the plan keeps to the tech tree too
        assert all(q.housed for q in c.buildings.values()), (k, item, b)
    assert len(c.buildings) == D.WHOLE_CITY


@pytest.mark.parametrize("style,i", ALL)
def test_walls_and_turrets_have_room_and_keep_to_the_limits(style, i):
    site, p, _, _ = built(style, i)
    boxes = [(x, y, 6, 6) for _, _, x, y in p["build"]]
    pieces = [(x - 1, y - 1, 2, 2) for x, y in p["walls"]] + [(x - 1, y - 1, 2, 2) for _, x, y in p["turrets"]]
    for n, q in enumerate(pieces):
        assert not any(overlap(q, b) for b in boxes) and not any(overlap(q, o) for o in pieces[n + 1:])
        assert not any(M_.at(q[0] + a, q[1] + b) for a in (0.5, 1.5) for b in (0.5, 1.5))
    assert len(p["walls"]) <= D.WALLS_MAX and 18 <= len(p["turrets"])
    assert all(sum(t[0] == k for t in p["turrets"]) <= D.EXIST[k] for k in D.TURRETS)
    middles = [(b[2] + 3, b[3] + 3) for b in p["build"]] + [site[:2], (site[0] + 10 * site[2], site[1])]
    assert all(min((x - a) ** 2 + (y - b) ** 2 for a, b in middles) <= D.TURRET_NEAR ** 2 for _, x, y in p["turrets"])


@pytest.mark.parametrize("style,i", DRAWN)
def test_losing_one_house_stops_at_most_two_buildings(style, i):
    site, p, _, _ = built(style, i)
    assert M.one_house_less(p, site) <= 2


@pytest.mark.parametrize("style,i", DRAWN)
def test_nobody_can_just_drive_through(style, i):
    site, p, sheet, turrets = built(style, i)
    assert P.cheapest(sheet, turrets)[0] > 300
    for off in D.TURRETS:  # one turret factory lost, and all its turrets dark
        assert P.cheapest(sheet, [t for t in turrets if t[0] != off])[0] > 100, off
    young, first = P.stand(M_, site, p, buildings=M.opening(p) + 1, walls=0, turrets=p["first"])
    assert P.cheapest(young, first)[0] > 100 and {t[0] for t in first} == {"base"}  # all that is researched by then


@pytest.mark.parametrize("style,i", DRAWN)
def test_it_is_a_maze_with_dead_ends_and_an_open_street_to_every_bay(style, i):
    site, p, sheet, _ = built(style, i)
    assert P.dead_ends(sheet) >= 4
    j = lambda b: ("centre", None, 0, 0) if b is None else (b[0], b[1], (b[2] - site[0] + 3) // 2, (b[3] - site[1] + 3) // 2)
    assert M.wide(sheet, [j(None), *map(j, p["build"])])


@pytest.mark.parametrize("style,i", DRAWN)
def test_it_is_as_wide_as_a_real_city_and_hides_its_orb(style, i):
    site, p, _, _ = built(style, i)
    xs, ys = [b[2] for b in p["build"]], [b[3] for b in p["build"]]
    assert 50 <= max(max(xs) - min(xs), max(ys) - min(ys)) + 6 <= 70
    for b in p["build"]:
        if b[1] == "orb":
            out = sum(o[2] < b[2] - 3 for o in p["build"]), sum(o[2] > b[2] + 3 for o in p["build"]), \
                sum(o[3] < b[3] - 3 for o in p["build"]), sum(o[3] > b[3] + 3 for o in p["build"])
            assert min(out) >= 1, b


def test_houses_come_before_what_needs_them_and_turrets_before_an_orb():
    for style, i in DRAWN:
        _, p, _, _ = built(style, i)
        got = [b[1] for b in p["build"] if b[0] == "factory"][:4]
        assert {"base", "plasma"} <= set(got), style
        assert 5 <= p["first"] <= 10
