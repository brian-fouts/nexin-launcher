"""Of Fire and Fang: beside a person no vampire bot stands about at night ("Numbers (VB4)", docs/arcade/of-fire-and-fang.md)."""
import math
import random

import pytest

from arcade.games import fang
from arcade.games.fang_vampire import SLEEPING
from arcade.tests.test_fang_pair import H, V, run, village

STAND_S, STAND_M = 10.0, 1.0


def why_it_stands(g, u):
    """The reason this vampire bot stands where it is, or None."""
    st, v, p = g.bn(u), g.visit_of(u), g.pair
    if u.act is not None or v["stage"] in ("feed", "drag"):
        return "feeds"
    if v["stage"] == "lurk":
        return "lurks in a building's shadow"
    if g.pair_holds(u) or p is not None and p["lead"] == u.uid and p["sent"] is None:
        return "waits for its beasts at the wall"
    if g.gap_waits(u, u.hp / u.max) or st["gap"] is not None and st["gap"]["spot"] is not None and math.dist(st["gap"]["spot"], (u.x, u.y)) <= 2.0:
        return "waits in the dark at a hole in the wall"
    if st["seek"] is not None and st["seek"]["since"] is not None:
        return "waits at a den"
    nx, ny = (u.nest or u.home)[:2]
    if math.hypot(nx - u.x, ny - u.y) <= 1.5 and (u.state == SLEEPING or g.left <= g.home_need_s(u) or g.night_t() < STAND_S):
        return "home in its nest"
    return None


@pytest.mark.sim
@pytest.mark.parametrize("n, seed, skill, plan", [(3, 2, "hard", None), (3, 5, "hard", None), (3, 43, "hard", None), (3, 4, "hard", None),
                                                  (3, 15, "hard", 0), (2, 23, "hard", 2), (3, 25, "normal", 1), (3, 20, "hard", None)])
def test_no_vampire_bot_stands_longer_than_10_s_at_night_without_a_reason(n, seed, skill, plan):
    g = fang.Game({"bot_skill": skill, "speed": "fast"}, random.Random(seed))
    g.seat("idle", "Idle", H)
    for side, k in ((H, n - 1), (V, n)):
        for _ in range(k):
            g.add_bot(side)
    g.begin()
    if plan is not None:
        g.town_round = None
        g.switch_plan(plan)
    st, at, bad = g.static(), {}, []

    def ends(uid):
        x, y, t0, night, t1, whys = at.pop(uid)
        if t1 - t0 >= STAND_S:
            none = whys.get(None, 0)
            print(f"night {night} vampire {uid} stands {t1 - t0:.0f} s at ({x:.1f}, {y:.1f}):",
                  ", ".join(f"{w or 'NO REASON'} {s:.0f} s" for w, s in sorted(whys.items(), key=lambda e: -e[1])))
            if none > STAND_S / 2:
                bad.append((night, uid, round(t1 - t0), round(x, 1), round(y, 1)))
    while g.t < 3 * (st["day_s"] + st["night_s"]) and not g.result:
        g.step(0.05)
        if g.tick_no % 10:
            continue
        for u in [u for u in g.units.values() if u.kind == fang.VAMPIRE]:
            here = g.night() and u.alive
            if u.uid in at and (not here or math.hypot(u.x - at[u.uid][0], u.y - at[u.uid][1]) > STAND_M):
                ends(u.uid)
            if here:
                e = at.setdefault(u.uid, [u.x, u.y, g.t, g.day, g.t, {}])
                w = why_it_stands(g, u)
                e[4], e[5][w] = g.t, e[5].get(w, 0) + 0.5
    for uid in list(at):
        ends(uid)
    assert bad == []


# ------------------------------------------------------------------------------------------- the causes, each by itself
LATE = [(103, 81, 10), (87, 85, 10), (77, 73, 10), (87, 59, 10), (103, 65, 10), (91, 73, 10), (115, 75, 10), (95, 99, 10), (77, 59, 10),
        (103, 59, 10), (103, 85, 10), (77, 85, 10)]
EARLY = [(103, 81, 10), (87, 85, 10), (77, 73, 10), (87, 59, 10), (103, 65, 10), (91, 73, 10), (79, 61, 18), (101, 61, 18), (101, 83, 18),
         (79, 83, 18)]


def alone(pools, x, y, blood, nest, at=45.0):
    """A bot vampire at x, y; its side remembers these pools of light and no others."""
    g, v, _ = village(held=(), at=at)
    pools = [tuple(map(float, p)) for p in pools]
    g._light_known.set([(*p, True) for p in pools], ())
    g.known_pools, g.light_known = lambda: pools, lambda: g._light_known
    g._klit_r = None
    g.vknown_ver += 1
    v.x, v.y, v.hp, v.nest = x, y, blood * v.max, nest
    g.visit_of(v).update(stage="done")
    return g, v


@pytest.mark.parametrize("pools, x, y", [(EARLY, 61.5, 95.6), (LATE, 94.9, 49.4)])  # its nest between rocks; the strip at the map's edge
def test_a_hungry_one_in_a_pocket_of_the_dark_finds_the_way_out(pools, x, y):
    g, v = alone(pools, x, y, 0.3, (62.0, 96.0, "Hollow"))
    to = (55.0, 110.0)
    assert g.dim(v) and g.dim_way(v, *to) is not None
    lit = []
    g.vampire_bot = lambda u, dt: g.bot_walk(u, *to) if g.thinks(u) else u.path and g._goto(u, *u.dest, repath=math.inf, layer="o")
    assert run(g, 40, lambda: math.dist(to, (v.x, v.y)) < 3.0, lambda: lit.append(any(math.dist(p[:2], (v.x, v.y)) < p[2] - 1.0 for p in pools)))
    assert not any(lit)
    g.beside_person = lambda: False
    v.x, v.y = x, y
    assert g.dim_way(v, *to) is None  # all-bot matches: as built


@pytest.mark.parametrize("x, y, nest", [(129.9, 78.3, (62.5, 128.0, "Deep Wood")), (119.4, 97.0, (62.5, 128.0, "Deep Wood")),
                                        (86.3, 107.0, (124.0, 102.0, "Crypt"))])
def test_the_way_home_is_kept_once_it_is_taken(x, y, nest):
    g, v = alone(LATE, x, y, 0.9, nest)
    g.home_need_s = lambda u: math.inf  # dawn is near
    g._home_way_was, g._home_way = g._home_way, lambda *a: (*g._home_way_was(*a)[:2], 1e4)
    at = [(v.x, v.y)]

    def each():
        if g.tick_no % 40 == 0:
            at.append((v.x, v.y))
    assert run(g, 60, lambda: math.dist(nest[:2], (v.x, v.y)) <= 1.5, each)
    assert all(math.dist(a, b) > 2.0 for a, b in zip(at[1:], at[2:]))  # every 2 s further on


@pytest.mark.parametrize("more", [True, False])
def test_a_point_on_the_way_home_closed_in_by_walls_is_given_up(more):
    nest = (124.0, 102.0, "Crypt")
    g, v = alone(LATE, 60.0, 120.0, 0.9, nest)
    g.home_need_s = lambda u: math.inf
    g._home_way_was, g._home_way = g._home_way, lambda *a: (*g._home_way_was(*a)[:2], 1e4)
    x, y = 75.0, 121.0
    for dx, dy, f in ((0, -3, 0), (0, 3, 0), (-3, 0, 1), (3, 0, 1), (-3, -3, 0), (3, -3, 0), (-3, 3, 0), (3, 3, 0)):
        g.place_building("wall", x + dx, y + dy, f=f, done=True)
    v.homing = {"day": g.day, "way": [(x, y), nest[:2]] if more else [(x, y)], "lights": g.known_pools(), "at": (v.x, v.y), "since": g.t}
    c = g.paths.request(g.nav.cell_of(v.x, v.y), g.nav.cell_of(x, y), "o")
    run(g, 1.0)
    assert c.done and c.path is None and v.homing["way"][0] == (x, y)
    assert run(g, 60, lambda: math.dist(nest[:2], (v.x, v.y)) <= 2.0)


def test_it_stops_where_it_goes_between_two_thinks():
    g, v = alone(LATE, 130.0, 100.0, 0.9, (124.0, 102.0, "Crypt"))
    g.visit_think = lambda *a: True  # no plan of its own
    v.dest, v.path, v.preq, v.mx = (130.0, 100.0), [], None, 1.0
    while g.thinks(v) or g.tick_no % 5 == 0:
        g.tick_no += 1
    g.vampire_bot(v, 0.05)
    assert g.thinks(v) or v.mx == 0.0
