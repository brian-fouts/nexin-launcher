"""Of Fire and Fang, feedback 2026-12-19 step 12: tear down your own walls and buildings (owner; cto FT1).
Reproduced first: only an unfinished site could go (the N4 cancel); a built wall, tower or torch stood for good."""
import math

import pytest

from arcade.games import fang
from arcade.games import fang_village as fv
from arcade.tests.test_fang_commands import act, near
from arcade.tests.test_fang_village import at, game, run, unit


def spot(g, kind, hero):
    for r in range(4, 24, 2):
        for k in range(16):
            a = k * math.pi / 8
            x, y = round(hero.x + r * math.cos(a)), round(hero.y + r * math.sin(a))
            if g.can_place(kind, x, y) is None and math.hypot(x - hero.x, y - hero.y) > 3:
                return x, y
    raise AssertionError(f"no spot for {kind}")


def put(g, kind, pid="h0", done=True):
    """pid places a paid `kind` near its hero (the place act), finished at once when `done`."""
    hero = unit(g, pid)
    x, y = spot(g, kind, hero)
    before = set(g.buildings)
    g.t += 0.5
    g.command(pid, {"t": "place", "k": kind, "f": 0, "x": x, "y": y})
    (bid,) = set(g.buildings) - before
    b = g.buildings[bid]
    for v in g.units.values():  # nobody's errand builds it: the test decides
        if v.job and v.job[:2] == ("build", bid):
            v.job = ("hold", v.x, v.y)
            v.errands = []
    if done:
        g._complete(b)
    return b


def tear(g, b, pid="h0", n=1):
    hero = unit(g, pid)
    ws = near(g, fang.VILLAGER, hero, n)
    return ws, act(g, {"t": "cmd", "v": [w.uid for w in ws], "c": "teardown", "tgt": {"id": b.bid}}, pid)


@pytest.mark.parametrize("kind", sorted(fv.COST))
def test_build_then_teardown_never_raises_stock_and_pays_half_floored_when_it_comes_down(kind):
    g = game()
    g.res = {k: 500 for k in g.res}
    start = dict(g.res)
    b = put(g, kind)
    paid = {k: start[k] - g.res[k] for k in start}
    assert paid == {k: fv.COST[kind].get(k, 0) for k in start}
    ws, said = tear(g, b)
    assert said == [] and ws[0].job == ("teardown", b.bid)
    mid = dict(g.res)
    assert run(g, 60, until=lambda: b.bid not in g.buildings)
    got = {k: g.res[k] - mid[k] for k in start}
    assert got == {k: math.floor(fv.COST[kind].get(k, 0) / 2) for k in start}  # paid on completion only
    assert all(g.res[k] <= start[k] for k in start)
    assert ws[0].job[0] == "hold"  # a teardown never moves on to the next building


@pytest.mark.parametrize("kind", sorted(fv.UPGRADE))
def test_a_stone_upgrade_counts_in_the_paid_materials(kind):
    g = game()
    g.res = {k: 500 for k in g.res}
    start = dict(g.res)
    b = put(g, kind)
    g.res["stone"] -= fv.UPGRADE[kind][0]
    g._apply_upgrade(b)
    tear(g, b)
    assert run(g, 60, until=lambda: b.bid not in g.buildings)
    assert g.res["stone"] == start["stone"] - fv.UPGRADE[kind][0] + fv.UPGRADE[kind][0] // 2
    assert all(g.res[k] <= start[k] for k in start)


def test_it_takes_half_the_build_time_of_worker_work():
    g = game()
    g.res = {k: 500 for k in g.res}
    b = put(g, "tower")
    (w,), _ = tear(g, b)
    w.x, w.y = b.door  # already at the door: the clock is the work only
    dt, t = 0.05, 0.0
    while b.bid in g.buildings and t < 30:
        g.step(dt)
        t += dt
    assert b.bid not in g.buildings
    assert fv.BUILD_S["tower"] * fv.TEAR_SHARE - 0.2 <= t <= fv.BUILD_S["tower"] * fv.TEAR_SHARE + 1.5


def test_someone_elses_building_is_refused_with_a_hud_reason_until_its_placer_leaves():
    g = game(humans=2)
    g.res = {k: 500 for k in g.res}
    at(g, "h1", *(lambda h: (h.x + 2, h.y))(unit(g, "h0")))
    b = put(g, "wall", pid="h1")
    ws, said = tear(g, b)
    assert said == [("not_yours", fv.REFUSALS["not_yours"])]
    assert ws[0].job[0] != "teardown"
    e = [e for e in g.fx if e.get("k") == "noorder"][0]
    assert e["to"] == "h0" and g.fx_visible("h0", e) and not g.fx_visible("h1", e)
    g.set_connected("h1", False)
    g.t += 9.0  # a page being reloaded: still its placer's
    ws, said = tear(g, b)
    assert said == [("not_yours", fv.REFUSALS["not_yours"])] and ws[0].job[0] != "teardown"
    g.t += 2.0  # 11 s: the placer left, the village may take it down (FT1)
    _, said = tear(g, b)
    assert said == []
    g.set_connected("h1", True)  # back: what stands is the placer's again
    other = put(g, "wall", pid="h1")
    assert tear(g, other)[1] == [("not_yours", fv.REFUSALS["not_yours"])]


def test_map_buildings_and_the_last_storehouse_stay():
    g = game()
    g.res = {k: 500 for k in g.res}
    first = g.storehouses()
    assert len(first) == 1 and first[0].owner is None
    _, said = tear(g, first[0])
    assert said == [("not_yours", fv.REFUSALS["not_yours"])]  # nobody placed it
    mine = put(g, "storehouse")
    first[0].owner = "h0"  # even one of yours: the last one stays
    _, said = tear(g, mine)
    assert said == []
    _, said = tear(g, first[0])
    assert said == []  # two stand while both are ordered
    run(g, 60, until=lambda: mine.bid not in g.buildings or first[0].bid not in g.buildings)
    run(g, 20)
    assert len(g.storehouses()) == 1  # the second never comes down
    last = g.storehouses()[0]
    _, said = tear(g, last)
    assert said == [("last_storehouse", fv.REFUSALS["last_storehouse"])]


def test_an_unfinished_site_of_yours_is_cancelled_at_once_with_the_cancel_refund():
    g = game()
    g.res = {k: 500 for k in g.res}
    start = dict(g.res)
    b = put(g, "wall", done=False)
    _, said = tear(g, b)
    assert said == [] and b.bid not in g.buildings and g.res == start


def test_called_off_teardown_refunds_nothing_and_keeps_its_progress():
    g = game()
    g.res = {k: 500 for k in g.res}
    b = put(g, "tower")
    (w,), _ = tear(g, b)
    w.x, w.y = b.door
    run(g, 3)
    res = dict(g.res)
    assert act(g, {"t": "cmd", "v": [w.uid], "c": "guard", "tgt": {"x": w.x + 4, "y": w.y}}) == []
    run(g, 2)
    assert g.res == res and b.bid in g.buildings and 0 < b.tear < fv.BUILD_S["tower"] * fv.TEAR_SHARE


def test_nav_changes_the_footprint_cells_only_with_one_bump():
    g = game()
    g.res = {k: 500 for k in g.res}
    b = put(g, "wall")
    before, ver = bytes(g.nav.walk), g.nav.nav_version
    foot = set(g.nav.buildings[b.bid][0])
    (w,), _ = tear(g, b)
    w.x, w.y = b.door
    g._to_solid = []
    vers = []
    while b.bid in g.buildings:
        g.step(0.05)
        vers.append(g.nav.nav_version)
    changed = {i for i, (p, q) in enumerate(zip(before, g.nav.walk)) if p != q}
    assert changed and changed <= foot
    assert g.nav.nav_version == ver + 1


def test_bad_teardown_targets_say_why_and_soldiers_cannot_tear():
    g = game()
    hero = unit(g, "h0")
    w = near(g, fang.VILLAGER, hero, 1)[0]
    assert act(g, {"t": "cmd", "v": [w.uid], "c": "teardown", "tgt": {"id": 999999}}) == \
        [("no_building", fv.REFUSALS["no_building"])]
    s = near(g, fang.SOLDIER, hero, 1)[0]
    g.res = {k: 500 for k in g.res}
    b = put(g, "wall")
    assert act(g, {"t": "cmd", "v": [s.uid], "c": "teardown", "tgt": {"id": b.bid}}) == \
        [("workers_only", fv.REFUSALS["workers_only"])]
