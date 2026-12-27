"""Of Fire and Fang step 37b: storehouses, forges and towers stand in the torchlight's way ("Numbers (LS)" Done means 37.2 to
37.6 and 37.8; docs/tech LS-R5 to R7, R14, R20). The rule itself: test_fang_lightrule.py; without buildings:
test_fang_onelight.py. Set-up states only, no matches."""
import math
import random

import pytest

from arcade.games import fang, fang_light, fang_plans as P
from arcade.games import fang_night as fn
from arcade.games import fang_targets as ft
from arcade.games import fang_village as fv
from arcade.tests.fang_leaks import _blind, assert_human_blind
from arcade.tests.test_fang_lightrule import towns
from arcade.tests.test_fang_night11 import build_plan, players, unit

H, V = fang.HUMANS, fang.VAMPIRES
T = fang.T_DETECT
DT = 0.05


def dark(g):
    """A quiet night, 20 s in."""
    g.t = g.static()["day_s"] + 20.0
    g.step(0.0)
    assert g.phase == "night"


def field(humans=1, vampires=1, lamp=10.0, block="tower", gap=5.0):
    """(g, x, y): a night with nobody about, on open ground a light of radius `lamp` at x, y and `gap` metres east of it a building's wall."""
    g = players(humans, vampires)
    for u in [u for u in g.units.values() if u.pid is None]:
        g.units.pop(u.uid)
    dark(g)
    x, y = open_ground(g)
    for i, u in enumerate(g._players()):
        put(u, x - 14, y - 6 + 2 * i)
    if lamp:
        assert g.add_light(x, y, lamp)
    if block:
        wall(g, x + gap, y, block)
    settle(g)
    return g, x, y


def open_ground(g):
    """The village's own ground with nothing on it: the only flat 28 x 16 m of the map."""
    for b in list(g.buildings.values()):
        g.destroy_building(b.bid)
    for mem in (g.hrows, g.vrows, g.lost_builds):
        mem.clear()
    g.vknown, g.vknown_ver, g.hknown_ver = set(), g.vknown_ver + 1, g.hknown_ver + 1
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    free = {(a, b): g._free_nav(vx + a, vy + b, V) for a in range(-40, 41, 2) for b in range(-30, 31, 2)}
    return next((vx + a, vy + b) for a, b in sorted(free, key=lambda p: (abs(p[0]) + abs(p[1]), p))
                if all(free.get((a + i, b + j)) for i in range(-10, 19, 2) for j in range(-8, 9, 2)))


def far(g):
    """A corner of the map, out of everybody's sight."""
    x0, y0, x1, y1 = g.play
    return max(((x, y) for x in (x0 + 4, x1 - 4) for y in (y0 + 4, y1 - 4)), key=lambda p: math.hypot(p[0] - g.m["village"]["x"], p[1] - g.m["village"]["y"]))


def wall(g, x, y, kind="storehouse"):
    """A finished building whose drawn west side stands at x, its middle at y."""
    w, d, _h = fv.BOX[kind]
    fw, fd = {"storehouse": (6, 4)}.get(kind, (4, 4))
    cx = x + w / 2
    return g.buildings[g.add_building(cx - fw / 2, y - fd / 2, cx + fw / 2, y + fd / 2, 3.0, kind)]


def settle(g):
    """The tables made that are still waiting."""
    g.light_real(), g.light_home(), g.light_known()
    for _ in range(40):
        g._light_tick()
    assert not any(f._todo for f in (g._light_real, g._light_home, g._light_known))


def put(u, x, y):
    u.x, u.y, u.mx, u.my, u.path, u.goal = float(x), float(y), 0.0, 0.0, [], None


def saw(g, side):
    """That side sees everything as it is."""
    g._side_sees_buildings(side, only=list(g.buildings.values()), force=True)


def menders(g, n):
    """n workers with the standing order to repair (somebody has to want the stand points)."""
    hero = unit(g, "h0")
    hero.x, hero.y = g.storehouses()[0].door
    vs = sorted((u for u in g.units.values() if u.alive and u.kind == fang.VILLAGER), key=lambda u: math.hypot(u.x - hero.x, u.y - hero.y))
    for v in vs[:n]:
        v.x, v.y = hero.x, hero.y
    g.command("h0", {"t": "cmd", "v": [v.uid for v in vs[:n]], "c": "repair", "tgt": None})
    assert len(g.menders) == n


def stand(g, u, x, y):
    put(u, x, y)
    g.step(DT)
    return u.light


# ---------------------------------------------------------------------------------------------------- the light (37.2, 37.3)
@pytest.mark.parametrize("kind", ["storehouse", "forge", "tower"])
def test_behind_a_building_it_is_dark_to_the_pools_edge_and_beside_it_as_before(kind):
    R = 18.0 if kind == "storehouse" else 10.0  # (a torch's pool ends inside a storehouse 5 m away)
    g, x, y = field(lamp=R, block=kind)
    v = unit(g, "v0")
    for d in (5 + fv.BOX[kind][0] + 0.1, R - 0.1):
        assert stand(g, v, x + d, y) == fang.MOON_LIGHT and not v.lit and v.in_pool
    assert stand(g, v, x + 4.5, y) == pytest.approx(1 - 0.6 * (4.5 / R) ** 2) and v.lit  # before it
    assert stand(g, v, x + 6, y + 6) == pytest.approx(1 - 0.6 * 72 / R ** 2) and v.lit  # past its corner
    assert g.torch_light(x + R - 0.1, y) == 0.0 and g.pool_light(x + R - 0.1, y) > T
    assert stand(g, v, x + R + 0.1, y) == fang.MOON_LIGHT and not v.in_pool


@pytest.mark.parametrize("r,near,far", [(fv.LIGHT_R["torch"], 6.9, 7.2), (fv.LIGHT_R["brazier"], 12.6, 12.9)])
def test_a_second_light_closes_the_shadow_from_as_near_as_the_brief_says(r, near, far):
    for d, lit in ((near, True), (far, False)):
        g, x, y = field(block="tower", gap=2.0)
        assert g.torch_light(x + 5.5, y) == 0.0  # 0.82 of the first one is cut off
        assert g.add_light(x + 5.5, round(y + d, 1), r)
        assert (g.torch_light(x + 5.5, y) >= 0.69) is lit and (g.torch_light(x + 5.5, y) > 0) is lit, d


def test_walls_gates_posts_and_ghosts_let_the_light_through_in_every_state():
    """LS-R20: and none of their changes touches a table."""
    g, x, y = field(block=None)
    was = [[g.torch_light(x + a, y + b) for a in range(-10, 11)] for b in range(-10, 11)]
    ver, built = g.light_real().block_ver, g._light_tables.built
    for kind in ("wall", "gate", "bell"):
        b = g.buildings[g.add_building(x + 3, y - 2, x + 5, y + 2, 3.0, kind)]
        for change in (lambda: None, lambda: setattr(b, "stone", True), lambda: setattr(b, "hp", b.max * 0.3), lambda: setattr(b, "broken", True),
                       lambda: g.destroy_building(b.bid)):
            change()
            g.static_version += 1
            assert [[g.torch_light(x + a, y + c) for a in range(-10, 11)] for c in range(-10, 11)] == was, (kind, change)
    site = g.place_building("storehouse", x + 6, y)
    assert site is not None and not site.solid
    assert [[g.torch_light(x + a, y + b) for a in range(-10, 11)] for b in range(-10, 11)] == was
    assert (g.light_real().block_ver, g._light_tables.built) == (ver, built)


def test_the_nine_plan_layouts_have_about_the_shadow_of_the_brief():
    """Done means 37.4, table 5 (people-only town, m2 inside the line, outside the buildings): measured on a 0.5 m grid, as
    1 m samples of patches this small move by a third with where the grid starts."""
    table = {8: (8, 5), 24: (26, 22), 48: (42, 85)}
    for plan, s0, lights, bxs, (x0, y0, x1, y1) in towns():
        f = fang_light.Field(fang_light.Tables())
        f.set([[*lt, 1] for lt in lights], bxs)
        while f._todo:
            f.tables.tick()
            f.step()
        inside = [(x0 + a / 2 + 0.25, y0 + b / 2 + 0.25) for a in range(int(2 * (x1 - x0))) for b in range(int(2 * (y1 - y0)))]
        gone = sum(f.pool(x, y) >= T > f.at(x, y) and not any(b[0] <= x <= b[2] and b[1] <= y <= b[3] for b in bxs) for x, y in inside) / 4
        want = table[s0][plan == "firelight"]
        print(s0, plan, gone, want)
        assert abs(gone - want) <= max(3, 0.2 * want)


def test_the_gates_and_the_storehouse_door_of_every_plan_stay_well_lit():
    for n in (1, 3, 6):
        for plan in range(3):
            g = players(n, n)
            lay = P.layout(P.PLAN_IDS[plan], g.s0, g.tower_count())
            for p in sorted(lay["pieces"], key=lambda p: p[0] in fv.LIGHT_R):
                g.place_building(p[0], *P.spot(g, p), f=p[3], done=True)
            saw(g, H)
            settle(g)
            dark(g)
            doors = [g.storehouses()[0].door] + [(b.cx, b.cy) for b in g.buildings.values() if b.kind == "gate"]
            assert len(doors) >= 2 and all(g.torch_light(*d) >= fn.LIT_SPOT for d in doors), (n, plan, [round(g.torch_light(*d), 2) for d in doors])


# ---------------------------------------------------------------------------------------------------- who sees whom (37.5, 37.6)
def test_nobody_sees_a_vampire_in_shadow_whatever_it_does_and_one_step_into_light_does():
    g, x, y = field(humans=2, lamp=18.0, block="storehouse")
    v, h, mate = unit(g, "v0"), unit(g, "h0"), unit(g, "h1")
    at = (x + 13.0, y)
    put(h, at[0] + 2, y)
    put(mate, at[0] + 5, y + 1)
    body = g._unit(fang.VILLAGER, H, at[0] + 0.5, y, 25, 3.0)
    body.alive = False
    for doing in ("still", "feeding", "dragging"):
        put(v, *at)
        if doing == "feeding":
            v.act = ("feed", body.uid, g.t)
        elif doing == "dragging":
            v.act = ("drag", body.uid, g.t)
        g._sight()
        assert v.uid not in g.seen[H] and not any(g.detects(o, v) for o in (h, mate)) and not g.private, doing
        assert v.uid not in g.view("h0")["u"][0::7] and g.view("v0")["me"]["hidden"], doing
    v.act = None
    put(h, at[0] + 1.4, y)  # touched: that one, and nobody else
    g._sight()
    assert g.detects(h, v) and not g.detects(mate, v) and v.uid not in g.seen[H]
    me = g.view("v0")["me"]
    assert not me["hidden"] and me["seen_by"] == "touch"
    g.reveals.clear()
    put(h, at[0] + 2, y)
    side = next(k / 10 for k in range(0, 80) if g.torch_light(at[0], y + k / 10) >= T)
    put(v, at[0], y + side - 0.1)
    g._sight()
    assert v.uid not in g.seen[H]
    put(v, at[0], y + side)
    g._sight()
    assert v.uid in g.seen[H] and g.view("v0")["me"]["seen_by"] == "light"


def test_people_in_shadow_are_seen_from_as_far_as_in_the_dark():
    g, x, y = field()
    v, h = unit(g, "v0"), unit(g, "h0")
    see, lit = fang.SIGHT[V]["night"]["see"], fang.SIGHT[V]["night"]["lit"]
    put(h, x + 9.5, y)
    put(v, x + 9.5 - see - 2, y)
    g._sight()
    assert h.uid not in g.seen[V]
    put(h, x - 5, y)
    put(v, x - 5 + see + 2, y)
    g._sight()
    assert see + 2 < lit and h.uid in g.seen[V]


# ---------------------------------------------------------------------------------------------------- in time (37.6)
def test_a_building_is_right_within_3_ticks_and_a_light_that_goes_out_on_the_next():
    g, x, y = field(block=None)
    v = unit(g, "v0")
    while len(g.lights) < fang.MAX_LIGHTS:  # crowded: every lamp near it needs a new table
        g.add_light(x + random.Random(len(g.lights)).uniform(-3, 0), y + random.Random(-len(g.lights)).uniform(-1, 1))
        if sum(math.hypot(a - x, b - y) < 5 for a, b, *_ in g.lights) >= 12:
            break
    settle(g)
    put(v, x + 9.0, y)
    b = wall(g, x + 4, y, "tower")
    for _ in range(3):
        g.step(DT)
    assert not v.lit and v.in_pool
    g.destroy_building(b.bid)
    for _ in range(3):
        g.step(DT)
    assert v.lit
    for lt in g.lights:
        lt[3] = 0
    g.step(DT)
    assert not v.lit and not v.in_pool


def test_a_storehouse_between_a_brazier_and_a_lit_spot_moves_the_spots_and_the_stands_within_a_second():
    g = players(1, 1)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    for b in [b for b in g.buildings.values() if b.light is not None]:
        g.destroy_building(b.bid)
    x, y = next((vx + a, vy + b) for a in range(-14, 15, 2) for b in range(-14, 15, 2)
                if all(g.nav.walk[g.nav.cell_of(vx + a + i, vy + b + j)] for i in range(-3, 15) for j in range(-3, 4)))
    lamp = g.place_building("brazier", x, y, done=True)
    post = g.place_building("wall", x + 13, y, f=1, done=True)
    post.hp *= 0.5
    saw(g, H)
    settle(g)
    menders(g, 1)
    dark(g)
    for _ in range(25):
        g.step(DT)
    spot = next(s for s in g.lit_spots().spots if math.hypot(s[1] - x - 11, s[2] - y) < 1.6)
    assert lamp is not None and post is not None and g._stand(post.bid)[2] >= fn.LIT_SPOT
    n = g.lit_recomputes
    wall(g, x + 3, y, "storehouse")
    saw(g, H)
    for _ in range(20):
        g.step(DT)
    lit = g.lit_spots()
    assert spot[0] not in lit.at and 1 <= g.lit_recomputes - n <= 2
    assert all(g.spot_light(s[1] + a, s[2] + b) >= fn.LIT_SPOT for s in lit.spots for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)))
    key, now = g._stands[post.bid]
    assert key == g._stand_key and now == g._stand_of(g.hrows[post.bid][0])


def test_the_lit_spots_are_worked_out_at_most_twice_a_second():
    g = players(1, 1)
    g.t = g._night_times()[0] + 1.0
    settle(g)
    g.step(DT)
    n = g.lit_recomputes
    for i in range(40):
        g.lights[0][3] ^= 1
        g.static_version += 1
        g.step(DT)
    assert 2 <= g.lit_recomputes - n <= 5


def test_the_way_home_goes_by_the_last_field_in_the_tick_new_spots_were_worked_out():
    g = players(1, 1)
    settle(g)
    u = next(u for u in g.units.values() if u.kind == fang.VILLAGER)
    was = g.walk_home_s(u)
    assert was > 0 and g.lit_spots().ready  # the first time both in one tick
    g.lights[0][3] = 0
    g.static_version += 1
    g.hknown_ver += 1
    g.tick_no += 30
    g._sight()
    lit = g.lit_spots()
    assert not lit.ready and g.walk_home_s(u) == was and not lit.ready  # asked in the same tick: the one before
    g.tick_no += 1
    assert g.walk_home_s(u) > 0 and lit.ready


def test_nobody_waits_or_mends_in_a_shadow():
    """Done means 37.4: a whole town, everybody called in at dusk; every spot to wait at and every lit stand has its light."""
    for plan in range(3):
        g = players(3, 3)
        lay = P.layout(P.PLAN_IDS[plan], g.s0, g.tower_count())
        for p in sorted(lay["pieces"], key=lambda p: p[0] in fv.LIGHT_R):
            b = g.place_building(p[0], *P.spot(g, p), f=p[3], done=True)
            if b is not None and b.kind in ("wall", "tower"):
                b.hp *= 0.5
        saw(g, H)
        settle(g)
        menders(g, 4)
        g.t = g._night_times()[0] - 1.0
        while g.t < g._night_times()[1] + 5.0:
            g.step(0.05)
        held = [g.units[uid] for uid in g._spot_of if uid in g.units]
        assert len(held) >= 10 and g.light_home().entries and any(e[3] for e in g.light_home().entries)
        assert all(g.torch_light(u.job[1], u.job[2]) >= fn.LIT_SPOT for u in held)
        stands = [st for _, st in g._stands.values() if st is not None]
        assert stands and all(st[2] == pytest.approx(g.torch_light(st[0], st[1])) for st in stands)
        assert sum(st[2] >= fn.LIT_SPOT for st in stands) >= len(stands) - 2


# ---------------------------------------------------------------------------------------------------- truth and memory (LS-R7)
def test_a_tower_or_a_torch_lost_unseen_changes_nothing_of_what_the_humans_go_by():
    g, x, y = field(lamp=False, block=None)
    h = unit(g, "h0")
    lamp = g.place_building("torch", x, y, done=True)
    b = wall(g, x + 4, y, "tower")
    saw(g, H)
    settle(g)
    put(h, *far(g))
    assert g.spot_light(x + 9, y) == 0.0 == g.torch_light(x + 9, y)
    lit = g.lit_spots()
    stand_ = g._stand_key
    g.destroy_building(b.bid)
    assert g.torch_light(x + 9, y) > T and g.spot_light(x + 9, y) == 0.0  # really lit; nobody of the village saw it
    g.destroy_building(lamp.bid)
    assert g.torch_light(x + 3, y) == 0.0 and g.spot_light(x + 3, y) > 0.9
    for _ in range(12):
        g.step(DT)
    assert g.lit_spots() is lit and (stand_ is None or g._stand_key[1] == stand_[1])
    put(h, x + 2, y + 3)
    for _ in range(6):
        g.step(DT)
    assert g.spot_light(x + 3, y) == 0.0 == g.spot_light(x + 9, y)


def test_what_the_vampires_have_not_seen_is_not_in_their_light():
    g, x, y = field(lamp=False, block=None)
    put(unit(g, "v0"), *far(g))
    lamp = g.place_building("torch", x, y, done=True)
    for b in list(g.vrows):
        g.vrows.pop(b)
    g.vknown_ver += 1
    assert g.light_known().at(x + 3, y) == 0.0 < g.torch_light(x + 3, y)
    g.vrows[lamp.bid] = (g._vrow(lamp), g._light_of(lamp))
    g.vknown_ver += 1
    b = wall(g, x + 4, y, "tower")
    settle(g)
    assert g.torch_light(x + 9, y) == 0.0 and g.light_known().at(x + 9, y) > T
    g.vrows[b.bid] = (g._vrow(b), None)
    g.vknown_ver += 1
    settle(g)
    assert g.light_known().at(x + 9, y) == 0.0 < g.light_known().pool(x + 9, y)


def lurk(doing):
    """Setup for the leak test: a vampire in a town shadow 2 m from a hero, or at home."""
    def setup(g):
        dark(g)
        x, y = open_ground(g)
        for u in [u for u in g.units.values() if u.pid is None]:
            g.units.pop(u.uid)
        g.add_light(x, y, 18.0)
        wall(g, x + 5, y)
        saw(g, H), saw(g, V)
        settle(g)
        put(unit(g, "h0"), x + 15, y)
        put(unit(g, "h1"), x - 6, y - 6)
        v = unit(g, "v0")
        v.nest = None
        put(v, *((x + 13, y) if doing else far(g)))
        if doing in ("feed", "drag"):
            v.act = (doing, -1, g.t)
            g.vampire_step = lambda dt: None  # it goes on with it
        g.fx.clear()
    return setup


@pytest.mark.parametrize("doing", ["stand", "feed", "drag"])
def test_a_person_never_learns_that_a_shadow_is_occupied(doing):
    """LS-R14: byte-equal views, statics and events for the hero 2 m away and a teammate, over 100 ticks."""
    a, b = assert_human_blind(lurk(doing), lurk(None), humans=2, vampires=1, ticks=100)
    va, vb = unit(a, "v0"), unit(b, "v0")
    assert va.in_pool and not va.lit and math.hypot(va.x - unit(a, "h0").x, va.y - unit(a, "h0").y) == pytest.approx(2.0)
    assert math.hypot(va.x - vb.x, va.y - vb.y) > 35


@pytest.mark.parametrize("change", ["tower built", "tower lost", "torch lost"])
def test_the_vampire_side_learns_nothing_of_a_building_or_light_that_changed_unseen(change):
    """LS-R14: the same static and views, also at a pool's edge where the torch warning is due."""
    def setup(done):
        def run(g):
            dark(g)
            for u in [u for u in g.units.values() if u.pid is None]:
                g.units.pop(u.uid)
            put(unit(g, "h0"), *far(g))
            x, y = open_ground(g)
            lamp = g.place_building("torch", x, y, done=True)
            guard = wall(g, x - 9, y, "tower")
            b = wall(g, x + 4, y, "tower") if change == "tower lost" else None
            saw(g, V)
            settle(g)
            if done and change == "tower built":
                b = wall(g, x + 4, y, "tower")
            if done and change == "tower lost":
                g.destroy_building(b.bid)
            if done and change == "torch lost":
                g.destroy_building(lamp.bid)
            assert guard.bid in g.vrows
            settle(g)
            g._side_sees_buildings = lambda *a, **k: None  # nobody of its side sees it
            for i, u in enumerate(g._player_vampires()):
                put(u, *((x + 13.0, y) if i == 0 else far(g)))
            g.fx.clear()
        return run
    # (a watcher is told every building, as built: the two players only)
    a, b = _blind(setup(True), setup(False), ["v0", "v1"], "hidden human state", 1, 2, None, 1, 30)
    assert a.light_real().state != b.light_real().state


def test_the_bots_plan_as_if_no_building_stood_in_the_light_until_they_lurk():
    """"Numbers (LS)" item 6: before its night a bot treats every town shadow as lit (step 38 brings the lurks)."""
    g, x, y = field()
    saw(g, V)
    settle(g)
    v = unit(g, "v0")
    at = (x + 13.0 - 3.5, y)
    assert g.light_known().at(*at) == 0.0 and g.bot_light(*at) > T and not g._dark_way(*at, at[0], at[1] + 0.5)
    put(v, *at)
    g._sight()
    assert not v.lit and v.in_pool
    c = g._unit(fang.CREATURE, V, *at, 60, 4.0)
    c.mx, c.my = 0.0, 0.0
    g.night_follow_dark(c)
    assert c.mx > 0.99  # out of the pool, straight from the lamp
    assert all(not (0.0 < d < 0.4) for d, _c, _s in g.dark_rays(*at))


# ---------------------------------------------------------------------------------------------------- words (item 4, item 7, 37.8)
def warned(g):
    out = [e for e in g.fx if e["k"] == "torchwarn"]
    g.fx.clear()
    return len(out)


def warn_scene(block, lamp=10.0):
    g, x, y = field(lamp=lamp, block=None)
    v = unit(g, "v0")
    wall(g, x - 8, y, "tower")  # the pool is covered
    b = wall(g, x + 4, y, block) if block else None
    saw(g, V)
    settle(g)
    put(v, *far(g))
    g.step(DT)
    g.fx.clear()
    return g, v, x, y, b


def ticks(g, n=6):
    for _ in range(n):
        g.step(DT)


def test_the_torch_warning_comes_when_the_way_in_is_lit_and_a_silence_does_not_use_it_up():
    """Done means 37.8."""
    g, v, x, y, _ = warn_scene(False)
    put(v, x + 14, y)
    ticks(g)
    assert warned(g) == 1
    ticks(g, 40)
    assert warned(g) == 0
    g, v, x, y, _ = warn_scene("tower")
    put(v, x + 14, y)  # straight ahead: the shadow
    ticks(g, 40)
    assert warned(g) == 0
    a = math.radians(50)  # along the edge to where the way is lit
    put(v, x + 14 * math.cos(a), y + 14 * math.sin(a))
    ticks(g, 5)
    assert warned(g) == 1


def test_no_torch_warning_inside_the_pool_and_the_status_word_changes_on_the_next_sight_pass():
    g, v, x, y, _ = warn_scene("storehouse", 18.0)
    put(v, x + 14, y)
    ticks(g)
    assert warned(g) == 0 and g.view("v0")["me"]["hidden"]
    put(v, x + 8, y + 9)
    g.step(DT)
    assert not g.view("v0")["me"]["hidden"]
    ticks(g)
    assert warned(g) == 0


def test_the_torch_warning_goes_by_what_its_side_remembers():
    """A silence for a building it never saw would tell that one stands there."""
    g, v, x, y, b = warn_scene("tower")
    g.vrows.pop(b.bid)
    g.vknown_ver += 1
    g._side_sees_buildings = lambda *a, **k: None
    settle(g)
    put(v, x + 14, y)
    ticks(g)
    assert g.torch_light(x + 9.5, y) == 0.0 and warned(g) == 1


def test_a_death_in_a_town_shadow_is_not_told_as_one_outside_the_light():
    """"Shadows change no row, count or notice" (item 7); the shadow would give the building away."""
    for block in ("tower", None):
        g, x, y = field(block=block)
        w = g._unit(fang.VILLAGER, H, x + 9.5, y, 25, 3.0)
        g.kill(w.uid)
        assert g.hloss["night"] == []
        w = g._unit(fang.VILLAGER, H, x + 14, y, 25, 3.0)
        g.kill(w.uid)
        assert len(g.hloss["night"]) == 1


def test_a_target_never_sends_anybody_to_a_light_in_a_shadow_at_night():
    g, x, y = field(gap=3.0)
    b = g.add_building(x + 7.8, y - 0.2, x + 8.2, y + 0.2, 1.0, "torch")
    g.buildings[b].done = False
    saw(g, H)
    settle(g)
    job = ("build", b)
    assert not g.light_work_lit(job)
    tower = next(k for k, o in g.buildings.items() if o.kind == "tower")
    g.destroy_building(tower)
    g.hrows.pop(tower)
    g.hknown_ver += 1
    settle(g)
    assert g.light_work_lit(job) and ft.LIT_SPOT <= g.spot_light(x + 8.0, y)


def test_a_finished_plan_is_one_town_whatever_order_its_lights_came_in():
    """The order of the lights never matters, and one lost unseen keeps its place in the memory's list."""
    g = players(3, 3)
    build_plan(g)
    saw(g, H), saw(g, V)
    was = {s: g._side_static(s) for s in (H, V)}
    b = next(b for b in g.buildings.values() if b.kind == "torch")
    g._side_sees_buildings = lambda *a, **k: None
    g.destroy_building(b.bid)
    assert {s: g._side_static(s) for s in (H, V)} == was


# ---------------------------------------------------------------------------------------------------- the dawn line (39, LS-R15)
def lost(g, x, y, by="v0", kind=fang.VILLAGER):
    """A townsperson killed at x, y; its number."""
    w = g._unit(kind, H, x, y, 25, 3.0)
    g.kill(w.uid, by=unit(g, by).uid if by else None)
    return w.uid


def told(g):
    """What each player hears of shadows at dawn."""
    g.fx.clear()
    g.night_summary_phase("night", "dawn")
    return {e["to"]: (e["n"], fv.KINDS[e["b"]]) for e in g.fx if e["k"] == "inshadow"}


@pytest.mark.parametrize("block", ["storehouse", "forge", "tower"])
def test_the_dawn_line_names_the_first_death_in_a_shadow_that_a_person_knows_of(block):
    g, x, y = field(humans=2, block=block, lamp=18.0)
    saw(g, H)
    spots = [(x + 13, y), (x + 13.5, y)]
    assert all(g.shadow_of(*p).kind == block for p in spots)
    first, second = (lost(g, *p) for p in spots)
    for uid in (first, second):
        g.dead_known.discard(uid)
        for pid in ("h0", "h1"):
            g.knowledge(pid).news.pop(("taken", uid), None)
    assert told(g) == {}  # nobody knows of either
    g.knowledge("h1").news[("taken", second)] = g.t
    assert told(g) == {"h1": (g.name_of(second), block)}
    g.dead_known.add(first)
    assert told(g) == {"h0": (g.name_of(first), block), "h1": (g.name_of(first), block)}  # one a morning, nobody else


def test_a_dawn_without_a_night_before_it_says_nothing_and_breaks_nothing():
    """A match that hasn't seen a dusk yet has an empty list, not none."""
    g = field(block=None)[0]
    g._botnight_init()
    assert g.nsum["shadow"] == [] and told(g) == {}


def test_no_dawn_line_for_one_who_is_only_missing():
    """"Ada is missing" is all they know: the line would say that she is dead, and where."""
    g, x, y = field()
    saw(g, H)
    uid = lost(g, x + 9.5, y)
    g.dead_known.discard(uid)
    g.knowledge("h0").news.pop(("taken", uid), None)
    g._tell("h0", {("missing", uid): g.t})
    assert g.death_known_to("h0", uid) and told(g) == {}
    g._tell("h0", {("taken", uid): g.t})
    assert told(g) == {"h0": (g.name_of(uid), "tower")}


def test_no_dawn_line_for_a_building_that_persons_side_does_not_remember():
    """Not even that it was in a shadow: that would tell that a building stands there."""
    g, x, y = field()
    uid = lost(g, x + 9.5, y)
    g.dead_known.add(uid)
    assert not g.hrows and told(g) == {}
    saw(g, H)
    assert told(g) == {"h0": (g.name_of(uid), "tower")}
    b = next(iter(g.hrows))
    row, lamp = g.hrows[b]
    g.hrows[b] = ([*row[:11], 0, *row[12:]], lamp)  # they last saw it as a site nobody had begun
    assert told(g) == {}


def test_the_dawn_line_is_for_the_vampires_kills_in_a_shadow_only():
    g, x, y = field()
    saw(g, H)
    out = [lost(g, x - 6, y), lost(g, x + 14, y), lost(g, x + 9.5, y, by=None)]  # in the light, outside every pool, nobody's kill
    hero = unit(g, "h0")
    put(hero, x + 9.5, y)
    g.kill(hero.uid, by=unit(g, "v0").uid)
    g.dead_known.update([*out, hero.uid])
    assert g.nsum["shadow"] == [] and told(g) == {}
    bare = field(block=None)[0]
    assert bare.shadow_of(x + 9.5, y) is None
    g.add_light(x + 9.5, y + 6, 10.0)  # a torch within 7 m closes the shadow
    settle(g)
    assert g.shadow_of(x + 9.5, y) is None
