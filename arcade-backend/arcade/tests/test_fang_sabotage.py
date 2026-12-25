"""Of Fire and Fang, sabotage (docs/arcade/of-fire-and-fang.md "Numbers (RP)" items 4 to 6, docs/tech RP-R3, R4, R13 to
R21; build plan step 11). Set-up states only, no matches."""
import math
import statistics

import pytest

from arcade.games import fang, fang_maps
from arcade.games import fang_repair as fr
from arcade.games import fang_sabotage as fs
from arcade.games import fang_vampire as fvp
from arcade.games import fang_village as fv
from arcade.games import fang_visit as fvi
from arcade.tests.fang_leaks import assert_human_blind, assert_vampire_blind
from arcade.tests.test_fang_repair import (DT, FALL, H, V, at_work, build, centre, clock, game, mend_time, order, said,
                                           see, step, workers)
from arcade.tests.test_fang_visit import go, stage
from arcade.tests.timing import best_of, cpu_ms, perf_scale

NIGHT = FALL + 60.0
CYCLE = fang_maps.DAY_S + fang_maps.NIGHT_S


def vamp(g, pid="v0"):
    return g.units[g.by_pid[pid]]


def know(g, *bs):
    g._side_sees_buildings(V, only=list(bs), force=True)
    g._gates_known()


def beside(g, u, b, gap=1.5):
    """u just outside b's footprint, on the side away from the village."""
    vx, vy = centre(g)
    if b.x1 - b.x0 >= b.y1 - b.y0:
        u.x, u.y = b.cx, b.y1 + gap if b.cy >= vy else b.y0 - gap
    else:
        u.x, u.y = b.x1 + gap if b.cx >= vx else b.x0 - gap, b.cy
    u.mx = u.my = 0.0


def night_with(kind="gate", humans=1, vampires=1, t=NIGHT, **kw):
    """(game, building, vampire v0 beside it) at night; everybody known to both sides; the lamps are paid."""
    g = game(humans=humans, vampires=vampires, **kw)
    b = build(g, kind)
    clock(g, t)
    g._burn_paid_day = g.day
    know(g, b)
    for u in g.units.values():  # nobody shoots or walks about
        if u.side == H and u.pid is None:
            u.job, u.cd = None, 1e9
    u = vamp(g)
    beside(g, u, b)
    return g, b, u


def act(g, b, pid="v0"):
    g.fx = []
    g.command(pid, {"t": "sabotage", "b": b if not hasattr(b, "bid") else b.bid})


def answer(g, pid="v0"):
    return [e["why"] for e in g.fx if e["k"] == "sabno" and e["to"] == pid]


def channel(g, u, secs):
    """The channel's part of `secs` seconds, nothing else moving."""
    for _ in range(round(secs / DT)):
        g.t += DT
        if u.act is None:
            return
        g._channel(u, DT, g._f())


def breaks(g, b, u):
    act(g, b)
    channel(g, u, 3.05)
    assert b.broken


def inside(g, b, d=3.0):
    """A point d m from b toward the village."""
    vx, vy = centre(g)
    q = math.hypot(vx - b.cx, vy - b.cy)
    return b.cx + d * (vx - b.cx) / q, b.cy + d * (vy - b.cy) / q


# ------------------------------------------------------------------------------------------------ RP-R14 the act
@pytest.mark.parametrize("kind", ["gate", "brazier"])
def test_three_seconds_standing_still_break_a_bar_or_a_brazier(kind):
    g, b, u = night_with(kind)
    hp = b.hp
    act(g, b)
    assert u.act[0] == "sabotage" and answer(g) == [] and g.vampire_me(u)["act"] == "sabotage"
    assert not any(e["k"] == "sab" for e in g.fx)  # the start tells nobody
    channel(g, u, 2.9)
    assert not b.broken and u.state == fvp.TEARING
    channel(g, u, 0.1)
    assert b.broken and u.act is None and u.state == 0 and b.hp == hp and b.struck_t == pytest.approx(g.t)
    assert b.row()[12] == 1 and g.vrows[b.bid][0][12] == 1


def test_only_a_gate_and_a_brazier_and_never_a_torch():
    assert fs.SABOTAGE_KINDS == ("gate", "brazier")  # the owner cut Snuff and Relight
    for kind in ("wall", "tower", "torch", "bell", "storehouse"):
        g, b, u = night_with(kind)
        act(g, b)
        assert u.act is None and answer(g) == [fs.SAB_NO["none"]]


def test_every_id_that_wont_do_gets_the_same_answer():
    g, b, u = night_with()
    unseen = build(g, "gate", i=3, look=False)
    g.vrows.pop(unseen.bid, None)
    b2 = build(g, "gate", i=5, broken=True)
    know(g, b2)
    beside(g, u, unseen)
    out = []
    for bid in (99999, unseen.bid, b2.bid):
        g._follow_t = {}
        act(g, bid)
        out.append(answer(g))
        assert u.act is None
    assert out == [[fs.SAB_NO["none"]]] * 3


@pytest.mark.parametrize("bad", [None, "7", 7.0, True, [1], {"id": 1}])
def test_a_malformed_act_is_a_silent_no_op(bad):
    g, b, u = night_with()
    act(g, bad)
    assert u.act is None and g.fx == []


def test_who_when_and_how_near():
    g, b, u = night_with()
    act(g, b, "h0")
    assert not any(x.act for x in g.units.values()) and g.fx == []
    beside(g, u, b, 2.05)
    act(g, b)
    assert u.act is None and answer(g) == [fs.SAB_NO["far"]]
    beside(g, u, b, 1.95)
    clock(g, 200.0)
    act(g, b)
    assert u.act is None and answer(g) == [fs.SAB_NO["day"]]
    clock(g, NIGHT)
    u.act = ("feed", 1, g.t + 9)
    act(g, b)
    assert u.act[0] == "feed" and g.fx == []
    u.act, u.alive = None, False
    act(g, b)
    assert u.act is None
    u.alive = True
    act(g, b)
    assert u.act is not None
    x, y = inside(g, b, 2.5)
    u.act, u.x, u.y = None, x, y  # from either side
    act(g, b)
    assert u.act is not None


def test_acts_share_the_players_rate_limit():
    g, b, u = night_with()
    g._follow_rate_ok = lambda pid: False
    act(g, b)
    assert u.act is None


def test_any_damaging_hit_starts_it_over_and_a_missed_arrow_doesnt():
    g, b, u = night_with()
    archer = next(x for x in g.units.values() if x.kind == fang.SOLDIER)
    act(g, b)
    channel(g, u, 2.9)
    g.hurt(u, 0.0, archer, ranged=True)  # a miss, or a blow that does nothing
    assert u.act is not None
    g.hurt(u, 5.0, archer, ranged=True)
    assert u.act is None and not b.broken and u.state == 0
    act(g, b)
    channel(g, u, 2.9)
    assert not b.broken  # the whole 3 s again
    channel(g, u, 0.15)
    assert b.broken


@pytest.mark.parametrize("how", ["move", "steer", "pushed", "grip", "attack", "dawn", "gone", "broken"])
def test_what_ends_the_channel(how):
    g, b, u = night_with(vampires=2)
    act(g, b)
    channel(g, u, 1.0)
    if how == "move":
        g.command("v0", {"t": "move", "dx": 1, "dy": 0})
    elif how == "steer":
        u.mx = 1.0
    elif how == "pushed":
        u.x += 0.5
    elif how == "grip":
        u.act = ("drag", 0, g.t, 0)
        return
    elif how == "attack":
        g.command("v0", {"t": "attack", "b": b.bid})
        assert u.target == ("b", b.bid)
    elif how == "dawn":
        clock(g, CYCLE + 1)
    elif how == "gone":
        g.destroy_building(b.bid)
    else:
        g.sabotaged(b, vamp(g, "v1"))
    n = len(g.sab_log)
    channel(g, u, 3.0)
    assert u.act is None and len(g.sab_log) == n and (how == "broken") == b.broken


def test_two_vampires_at_one_gate_are_one_success():
    g, b, u = night_with(vampires=2)
    w = vamp(g, "v1")
    w.x, w.y = u.x, u.y
    act(g, b)
    act(g, b, "v1")
    for _ in range(62):
        g.t += DT
        for x in (u, w):
            g._channel(x, DT, 1.0)
    assert len(g.sab_log) == 1 and u.act is None and w.act is None


def test_the_channel_runs_in_a_real_match_tick():
    g, b, u = night_with()
    act(g, b)
    for _ in range(63):
        g.step(DT)
        g._follow_t = {}
    assert b.broken


# ------------------------------------------------------------------------------------------------ RP-R3, R18 who sees
def test_both_sides_know_at_once_by_their_own_eyes():
    g, b, u = night_with()
    for x in g.units.values():
        if x.side == H:
            x.x, x.y = g.play[0] + 3, g.play[1] + 3
    w = workers(g)[0]
    breaks(g, b, u)
    assert g.vrows[b.bid][0][12] == 1 and g.hrows[b.bid][0][12] == 0 and g.mend_list == []
    g, b, u = night_with()
    w = workers(g)[0]
    w.x, w.y = inside(g, b, 4.0)
    breaks(g, b, u)
    assert g.hrows[b.bid][0][12] == 1 and g.mend_list[0][2] == b.bid


def test_the_break_is_heard_of_only_by_who_sees_the_building_and_without_the_breakers_id():
    g, b, u = night_with(humans=2, vampires=2)
    h0, h1, v1 = vamp(g, "h0"), vamp(g, "h1"), vamp(g, "v1")
    h0.x, h0.y = inside(g, b, 4.0)
    h1.x, h1.y = v1.x, v1.y = g.play[0] + 3, g.play[1] + 3
    g.know = {}
    breaks(g, b, u)
    e = next(e for e in g.fx if e["k"] == "sab")
    g.live_ids = lambda pid: set()
    assert g.fx_visible("h0", e) and g.fx_visible("v0", e)
    assert not g.fx_visible("h1", e) and not g.fx_visible("v1", e)
    assert g.fx_strip("h0", e) == {"k": "sab", "b": b.bid, "kd": "gate"}


def test_shade_and_sight_dont_change_with_the_bar():
    g, b, u = night_with()
    g._los_model()
    before = (g.los_ver, b.box, g.static_version, g.nav.gate[:])
    breaks(g, b, u)
    g._los_model()
    assert (g.los_ver, b.box, g.static_version, g.nav.gate[:]) == before


# ------------------------------------------------------------------------------------------------ RP-R15, R16 the gate
def ringed(**kw):
    """A closed ring with one gate, at night: (game, the gate, v0 outside it)."""
    g = game(**kw)
    bs = [g.place_building(it["k"], it["x"], it["y"], along_x=it["ax"], done=True) for it in g.bot_ring()["items"]]
    b = next(b for b in bs if b.kind == "gate")
    clock(g, NIGHT)
    g._burn_paid_day = g.day
    see(g, *bs)
    know(g, *bs)
    for u in g.units.values():
        if u.side == H:
            u.job, u.cd = None, 1e9
    u = vamp(g)
    beside(g, u, b)
    return g, b, u


def reaches(g, u, x, y, layer="o"):
    nav = g.nav
    a, z = g.paths.region(nav.cell_of(u.x, u.y), layer), g.paths.region(nav.cell_of(*g._walkable(x, y)), layer)
    return a is not None and a == z


def test_everybody_walks_through_a_broken_gate_and_blows_pass():
    g, b, u = ringed()
    vx, vy = centre(g)
    w = workers(g)[0]
    u.x += 1.0  # clear of the ring's next piece
    w.x, w.y = u.x, b.cy + (b.cy - u.y)
    g._sight()
    for side in (V, fang.WILD):
        assert not g._free(b.cx, b.cy, side)
    assert g._free(b.cx, b.cy, H) and g.reach_blocked(u, w)
    n = g.nav.nav_version
    g.sabotaged(b, u)
    assert g._free(b.cx, b.cy, V) and g._free(b.cx, b.cy, fang.WILD) and not g.reach_blocked(u, w)
    assert g.nav.nav_version == n and not reaches(g, u, vx + 2, vy + 2)
    g._gates_known()
    assert g.nav.nav_version == n + 1 and reaches(g, u, vx + 2, vy + 2)  # one bump
    g._gates_known()
    assert g.nav.nav_version == n + 1
    g._unbroken(b)
    assert not g._free(b.cx, b.cy, V) and g._free(b.cx, b.cy, H)
    know(g, b)
    assert reaches(g, u, vx + 2, vy + 2)  # the row shows it on the beat
    b.unshown = False
    know(g, b)
    assert not reaches(g, u, vx + 2, vy + 2) and g.nav.nav_version == n + 2


@pytest.mark.parametrize("layer", ["o", "young"])
def test_a_break_no_vampire_saw_stays_shut_on_their_paths_but_not_under_their_feet(layer):
    g, b, u = ringed()
    vx, vy = centre(g)
    if layer == "young":
        g.paths.add_mask("y", bytes(b"\x01") * len(g.nav.walk))
        layer = "y"
    snap = g.vrows[b.bid]
    g.sabotaged(b, u)
    g.vrows[b.bid] = snap  # as if nobody on their side had seen it
    g._gates_known()
    k = g.nav.cell_of(b.cx, b.cy)
    assert not g.paths.ok(k, layer) and not reaches(g, u, vx, vy, layer) and g.paths.ok(k, "h")
    assert g._open_cells()[k] == 0 and g._free(b.cx, b.cy, V)
    r = g.paths.request(g.nav.cell_of(u.x, u.y), g.nav.cell_of(*g._walkable(vx + 2, vy + 2)), layer)
    assert r.done and r.path is None
    know(g, b)
    assert g.paths.ok(k, layer) and g._open_cells()[k] == 1 and reaches(g, u, vx, vy, layer)


def test_the_flight_search_goes_by_what_they_know():
    g, b, u = ringed()
    x, y = inside(g, b, 3.0)
    c = g.spawn(fang.CREATURE, V, *g._walkable(x, y), owner="v0", sub="wolf")
    out = {(cx, cy) for cx, cy in [g.flee_spot(c, *centre(g))]}
    vx, vy = centre(g)
    far = math.hypot(b.cx - vx, b.cy - vy) + 2
    g.sabotaged(b, u)
    assert {g.flee_spot(c, vx, vy)} == out  # not known yet
    g._gates_known()
    fx, fy = g.flee_spot(c, vx, vy)
    assert math.hypot(fx - vx, fy - vy) > far


def walks(g, u, x, y, secs, layer="o"):
    for _ in range(int(secs / DT)):
        g.t += DT
        g.tick_no += 1
        g.paths.run()
        g._goto(u, x, y, layer=layer)
        g._move(u, DT)
        if math.hypot(u.x - x, u.y - y) < 1.0:
            return True
        yield_ = g.tick_no % 5 == 0
        if yield_:
            g._side_sees_buildings(V, only=[b for b in g.buildings.values() if b.kind == "gate"])
            if g._vgate_dirty:
                g._gates_known()
    return False


def test_a_gate_mended_unseen_is_found_shut_and_the_way_is_dropped():
    g, b, u = ringed()
    g.sabotaged(b, u)
    g._gates_known()
    tx, ty = g._walkable(*inside(g, b, 5.0))
    u.job = None
    beside(g, u, b, 9.0)
    g._goto(u, tx, ty, layer="o")
    g.paths.run()
    g._goto(u, tx, ty, layer="o")
    assert u.path
    g._unbroken(b)
    b.unshown = False
    assert g.vrows[b.bid][0][12] == 1 and g.nav.vgate[g.nav.cell_of(b.cx, b.cy)] == 0
    assert not walks(g, u, tx, ty, 6.0)
    vx, vy = centre(g)
    assert g.vrows[b.bid][0][12] == 0 and not u.path  # it came, saw, and gave the way up
    assert math.hypot(u.x - vx, u.y - vy) > math.hypot(b.cx - vx, b.cy - vy)


def test_old_ways_are_checked_on_the_walkers_own_layer():  # RP-R16
    g, b, u = ringed()
    g.sabotaged(b, u)
    g._gates_known()
    x, y = inside(g, b, 4.0)
    u.path = [(2 * b.cx - u.x, 2 * b.cy - u.y), (x, y)]
    assert g._legs_clear(u, "o") and g._legs_clear(u, "h")
    g._unbroken(b)
    b.unshown = False
    know(g, b)
    assert not g._legs_clear(u, "o") and g._legs_clear(u, "h")


def test_a_mended_gate_puts_vampires_and_beasts_out_on_the_far_side_and_leaves_people():
    g, b, u = ringed()
    vx, vy = centre(g)
    g.sabotaged(b, u)
    c = g.spawn(fang.CREATURE, fang.WILD, *g._walkable(vx, vy), sub="bear")
    w = workers(g)[0]
    ix, iy = inside(g, b, 0.6)
    for x in (u, c, w):
        x.x, x.y = ix, iy
    g._unbroken(b)
    for x in (u, c):
        assert math.hypot(x.x - vx, x.y - vy) > math.hypot(b.cx - vx, b.cy - vy) and g._free(x.x, x.y, V)
    assert (w.x, w.y) == (ix, iy)


def test_no_nav_bump_without_a_change_and_a_gate_gone_unseen_stays_shut_for_them():
    g, b, u = ringed()
    n = g.nav.nav_version
    for _ in range(20):
        g._side_sees_buildings(V, force=False)
        g._gates_known()
    assert g.nav.nav_version == n
    snap = dict(g.vrows)
    g.destroy_building(b.bid)
    g.vrows = snap
    g._gates_known()
    k = g.nav.cell_of(b.cx, b.cy)
    assert g.nav.vgate[k] == 1 and g._free(b.cx, b.cy, V)
    del g.vrows[b.bid]
    g._gates_known()
    assert g.nav.vgate[k] == 0


def test_a_siege_never_picks_a_broken_gate():
    g, b, u = ringed()
    assert g._known_segment(b.bid) is not None
    c = g.spawn(fang.CREATURE, V, u.x, u.y, owner="v0", sub="bear")
    st = g.bn(u)
    st["siege"] = c.siege = b.bid
    assert g.siege_creature(c, u) and c.target == ("b", b.bid)
    g.sabotaged(b, u)
    assert g._known_segment(b.bid) is None
    assert not g.siege_creature(c, u) and c.target is None and c.siege is None


# ------------------------------------------------------------------------------------------------ RP-R17 known ground
def test_a_building_in_memory_blocks_until_it_is_seen_gone():
    g, b, u = ringed()
    wall = next(x for x in g.buildings.values() if x.kind == "wall")
    assert not g._known_free(wall.cx, wall.cy)
    snap = dict(g.vrows)
    g.destroy_building(wall.bid)
    g.vrows = snap
    assert g._free_nav(wall.cx, wall.cy, V) and not g._known_free(wall.cx, wall.cy)
    out = (wall.cx - centre(g)[0], wall.cy - centre(g)[1])
    q = math.hypot(*out)
    c, s = out[0] / q, out[1] / q
    assert not g._open_line(wall.cx - 3 * c, wall.cy - 3 * s, c, s, 0.0, 6.0)
    del g.vrows[wall.bid]
    g.vknown_ver += 1
    assert g._known_free(wall.cx, wall.cy)


def test_a_building_never_seen_isnt_in_the_way_and_a_gate_is_as_last_seen():
    g, b, u = ringed()
    wall = next(x for x in g.buildings.values() if x.kind == "wall")
    del g.vrows[wall.bid]
    g.vknown_ver += 1
    assert not g._free_nav(wall.cx, wall.cy, V) and g._known_free(wall.cx, wall.cy)
    assert not g._known_free(b.cx, b.cy)
    snap = g.vrows[b.bid]
    g.sabotaged(b, u)
    assert g._known_free(b.cx, b.cy)
    g._unbroken(b)
    assert not g._free(b.cx, b.cy, V) and g._known_free(b.cx, b.cy)  # mended unseen: still open to them
    g.vrows[b.bid] = snap
    g.vknown_ver += 1
    assert not g._known_free(b.cx, b.cy)


def test_known_ground_equals_the_real_grid_when_they_know_everything():
    g, b, u = ringed()
    x0, y0, x1, y1 = g.play
    for i in range(int(x1 - x0)):
        for j in range(int(y1 - y0)):
            x, y = x0 + i + 0.5, y0 + j + 0.5
            assert g._known_free(x, y) == g._free_nav(x, y, V), (x, y)


# ------------------------------------------------------------------------------------------------ RP-R4, R13 the lamp
def brazier_night(unseen=True, **kw):
    g, b, u = night_with("brazier", **kw)
    if unseen:
        for x in g.units.values():
            if x.side == H:
                x.x, x.y = g.play[0] + 2, g.play[1] + 2
        g._side_sees_buildings = _no_human(g)
    return g, b, u


def _no_human(g):
    """`_side_sees_buildings` with every human's eyes shut (the map is smaller than a lit pool's sight range)."""
    real = g._side_sees_buildings
    return lambda side, only=None, force=False, burning=False: real(side, only, force, burning) if side == V else None


def lit(static, b):
    return next(lt[3] for lt in static["lights"] if lt[:2] == b.light[:2])


def test_a_fallen_brazier_gives_no_light_but_burns_on_the_screens_of_who_didnt_see_it():
    g, b, u = brazier_night()
    key, light = g.static_key("h0"), g.torch_light(b.cx, b.cy)
    breaks(g, b, u)
    assert b.light[3] == 0 and g.torch_light(b.cx, b.cy) < light
    assert g.static_key("h0") == key and lit(g.static("h0"), b) == 1
    assert lit(g.static("v0"), b) == 0 and (b.light[0], b.light[1], b.light[2]) not in g.known_pools()
    assert lit(g.static("nobody"), b) == 1 and g.static_key("nobody") == g.static_version  # a watcher learns nothing
    del g._side_sees_buildings
    see(g, b)
    assert g.static_key("h0") != key and lit(g.static("h0"), b) == 0


def test_who_sees_a_brazier_burn_sees_it_go_out():
    g, b, u = night_with("brazier")
    for x in g.units.values():
        if x.side == H:
            x.x, x.y = g.play[0] + 2, g.play[1] + 2
    w = workers(g)[0]
    r = fang.SIGHT[H]["night"]
    assert r["lit"] > r["see"]
    w.x, w.y = b.cx - (r["see"] + r["lit"]) / 2, b.cy
    g.sabotaged(b, u)
    assert g.hrows[b.bid][0][12] == 1


def test_a_brazier_mended_out_of_the_vampires_sight_stays_dark_for_them():
    g, b, u = night_with("brazier")
    breaks(g, b, u)
    see(g, b)
    key = g.static_key("v0")
    g._unbroken(b)
    b.unshown = False
    see(g, b)
    assert b.light[3] == 1 and lit(g.static("h0"), b) == 1
    assert g.static_key("v0") == key and lit(g.static("v0"), b) == 0
    know(g, b)
    assert lit(g.static("v0"), b) == 1


def dusk(g, wood):
    g.res["wood"] = wood
    g.fx = []
    g._burn()
    return g.res["wood"], next(e["dark"] for e in g.fx if e["k"] == "burn")


def test_a_brazier_known_to_be_down_costs_no_lamp_wood_and_one_that_fell_unseen_is_charged():
    def run(broken, known, wood):
        g = game()
        b = build(g, "brazier")
        clock(g, FALL - 5)
        if broken:
            b.broken, b.light[3] = True, 0
            if known:
                see(g, b)
        return (g, b, *dusk(g, wood))
    _, _, stands, dark = run(False, False, 100)
    g, b, unseen, dark2 = run(True, False, 100)
    assert (unseen, dark2) == (stands, dark) and b.light[3] == 0 and b.lit_if == 1
    g, b, known, dark3 = run(True, True, 100)
    assert known == stands + fv.BURN["brazier"] and dark3 == 0 and b.lit_if == 0
    lamps = 2 * sum(1 for x in g.buildings.values() if x.kind == "torch")
    assert run(True, False, lamps)[2:] == run(False, False, lamps)[2:] == (0, 1)  # unpaid: one dark either way
    assert run(True, True, lamps)[2:] == (0, 0)


@pytest.mark.parametrize("before_dusk", [False, True])
def test_a_mended_brazier_burns_at_once_only_if_tonights_wood_was_paid(before_dusk):
    g = game()
    b = build(g, "brazier")
    clock(g, FALL - 5)
    if before_dusk:
        b.broken, b.light[3] = True, 0
        see(g, b)
    dusk(g, 100)
    clock(g, NIGHT)
    if not before_dusk:
        g.sabotaged(b, vamp(g))
    assert b.light[3] == 0
    g._unbroken(b)
    assert b.light[3] == (0 if before_dusk else 1)
    dusk(g, 100)  # the next one
    assert b.light[3] == 1


def test_the_lamp_reserve_keeps_a_fallen_braziers_wood_until_dusk():
    g = game()
    b = build(g, "brazier")
    n = g.lamp_wood()
    b.broken, b.light[3] = True, 0
    see(g, b)
    assert g.lamp_wood() == n


# ------------------------------------------------------------------------------------------------ item 4 mending after it
@pytest.mark.parametrize("kind,least", [("gate", 22.0), ("brazier", 16.0)])
def test_from_the_break_to_whole_takes_at_least_22_and_16_s_at_night(kind, least):
    g, b, u = night_with(kind)
    g.res.update(wood=999, stone=999)
    g.spot_light = lambda x, y: 0.9
    g.sabotaged(b, u)
    u.x, u.y = g.play[0] + 3, g.play[1] + 3
    see(g, b)
    t0 = g.t
    v = workers(g)[0]
    v.carry, v.job = None, ("hold", v.x, v.y)
    g._mend_stand(b.bid)
    v.x, v.y, _ = g._stand(b.bid)
    order(g, [v], b.bid)
    while b.broken:
        step(g)
        assert g.t - t0 < 60
    assert g.t - t0 >= least - 0.01


def test_no_bot_is_shut_in_the_thin_margin_of_9_6_seconds():
    """Item 4: a bot past a half-mended bar is out of the bar's 8 m for at most 9.6 s of its longest visit; the bar
    waits 10 s after a vampire was last seen that near."""
    speed = fvi.VISIT_SPEED
    longest = max(r["light"] for rows in fvi.VISIT.values() for r in rows)
    near = 2 * fr.BAR_FOE_M / speed + 0.88  # those 8 m in and out, and the last steps outside (the brief's 4.4 s)
    assert longest == 14.0 and longest - near == pytest.approx(9.6, abs=0.05) and longest - near < fr.BAR_FOE_S
    # and on the ground: a bar all but mended, its mender beside it, the vampire last seen 7.9 m inside
    for speed_name in ("normal", "fast"):
        g, b, u = night_with()
        g.speed = speed_name
        clock(g, (FALL + 60) * g._f())
        g._burn_paid_day = g.day
        g.res["wood"] = 999
        g.spot_light = lambda x, y: 0.9
        g.sabotaged(b, u)
        b.struck_t, b.fix = -1e9, 0.999
        see(g, b)
        g.mend_hold.clear()
        v = at_work(g, b)
        v.mend_base = ("hold", v.x, v.y)
        u.x, u.y = b.x1 + 7.9, b.cy
        g.seen[H] = {u.uid}
        g._watch_bars()
        t0, g.seen[H] = g.t, set()
        while g.t < t0 + 9.6 * g._f():
            step(g)
            assert b.broken and g._free(b.cx, b.cy, V)
        while b.broken:
            step(g)
            assert g.t - t0 < 40
        assert g.t - t0 >= fr.BAR_FOE_S * g._f()


def test_every_vampire_near_the_bar_starts_the_10_s_again():
    g, b, u = night_with()
    g.sabotaged(b, u)
    see(g, b)
    for t in (0.0, 9.0, 18.0):
        g.t = NIGHT + t
        g.seen[H] = {u.uid}
        g._watch_bars()
        assert g._bar_watched(b.bid, g.hrows[b.bid][0])
    g.seen[H] = set()
    g.t += 9.95
    assert g._bar_watched(b.bid, g.hrows[b.bid][0])
    g.t += 0.1
    assert not g._bar_watched(b.bid, g.hrows[b.bid][0])


def test_the_bar_is_mended_for_its_fee_and_shut_again():
    g, b, u = night_with(t=100.0)
    g.sabotaged(b, u)
    b.struck_t = -1e9
    u.x = g.play[0] + 3
    see(g, b)
    g.mend_hold.clear()
    g.res["wood"] = 100
    assert mend_time(g, b, at_work(g, b)) == pytest.approx(6.0, abs=0.11)
    assert g.res["wood"] == 95 and not g._free(b.cx, b.cy, V)


# ------------------------------------------------------------------------------------------------ RP-R20 the huddle
def bot_village(n, skill, t=NIGHT):
    g = game(humans=0, bots=n, vampires=n, skill=skill)
    clock(g, 60.0)
    g._recall()
    clock(g, t)
    g._burn_paid_day = g.day
    for uid in g.night_jobs:
        v = g.units[uid]
        v.x, v.y = v.job[1], v.job[2]
    return g


@pytest.mark.parametrize("n", [1, 3, 6])
@pytest.mark.parametrize("skill", ["normal", "hard"])
def test_the_huddle_goes_round_the_hearth_when_its_brazier_falls_until_dawn(n, skill):
    g = bot_village(n, skill)
    b = g.buildings[g.huddle_bid]
    day_jobs = dict(g.night_jobs)
    held = [g.units[uid] for uid in g.night_jobs]
    assert held and (n > 1 or any(v.kind == fang.SOLDIER for v in held))
    spent = cpu_ms(lambda: g._huddle_moves(b))
    for v in held:
        v.job = ("hold", v.x, v.y)
    g.sabotaged(b, vamp(g))
    vx, vy = centre(g)
    spots = [v.job[1:] for v in held]
    assert all(v.job[0] == "hold" and g.spot_light(*v.job[1:]) >= fr.LIT_SPOT for v in held)
    assert len(set(spots)) == len(spots) and max(math.hypot(x - vx, y - vy) for x, y in spots) < 9.0
    assert max(math.hypot(v.x - v.job[1], v.y - v.job[2]) for v in held) / 3.0 <= 10.0  # there before an entry may come
    assert spent <= 1.0 * 2 * perf_scale()
    g._unbroken(b)
    assert [v.job[1:] for v in held] == spots  # it stays until dawn
    g._release()
    assert all(v.job == day_jobs[v.uid] for v in held)
    g._recall()  # the brazier burns: there again
    assert min(math.hypot(v.job[1] - b.cx, v.job[2] - b.cy) for v in held) < 3.0


def test_easys_huddle_never_moves_and_a_brazier_still_down_means_the_hearth_next_night():
    g = bot_village(3, "easy")
    jobs = {uid: g.units[uid].job for uid in g.night_jobs}
    b = build(g, "brazier")
    g.sabotaged(b, vamp(g))
    assert jobs == {uid: g.units[uid].job for uid in g.night_jobs} and g.huddle_bid is None
    g = bot_village(3, "normal")
    g.sabotaged(g.buildings[g.huddle_bid], vamp(g))
    g._release()
    assert g.huddle_spot() == centre(g)


def test_another_brazier_or_a_day_at_work_moves_nobody():
    g = bot_village(3, "normal")
    other = build(g, "brazier")
    jobs = {uid: g.units[uid].job for uid in g.night_jobs}
    g.sabotaged(other, vamp(g))
    assert jobs == {uid: g.units[uid].job for uid in g.night_jobs}


# ------------------------------------------------------------------------------------------------ item 6 the ramp
def test_the_ramp_equals_table_6():
    table = {("easy", 1): [(0, 0)] * 2 + [(1, 1)] * 2 + [(1, 0)] * 3,
             ("normal", 1): [(0, 0), (1, 1), (1, 0), (1, 0), (1, 0)], ("normal", 2): [(0, 0), (1, 1), (1, 0), (1, 0)],
             ("normal", 3): [(0, 0), (1, 1), (1, 0), (2, 0), (2, 0)], ("normal", 6): [(0, 0), (1, 1), (1, 0), (2, 0)],
             ("hard", 1): [(0, 0), (1, 1), (2, 0), (2, 0), (2, 0)], ("hard", 6): [(0, 0), (1, 1), (2, 0), (2, 0)]}
    for (skill, v), rows in table.items():
        for night, (n, bars) in enumerate(rows, 1):
            got = fs.sabotage_limit(skill, night, v)
            assert got[0] == n and (not n or got[1] == bool(bars)), (skill, v, night)
            assert (n > 0) == ("sabotage" in fvi.visit_row(skill, night)["tools"])


def bot_night(night=3, skill="hard", coven=2, kind="gate", depth=4.0):
    """The staged village (one worker far inside, no one else) at night, a gate or brazier the coven knows whose dark
    side a bot can reach, the first bot past its first contact: (game, building, bots)."""
    g, vs, ws = stage(depth, skill=skill, coven=coven, night=night, at=60.0)
    for w in ws:
        g.units.pop(w.uid)
    g.vrows.clear()  # nothing else it could break
    v = vs[0]
    for x in vs:
        x.hp, x.act, x.target = x.max, None, None
        g.visit_of(x).update(stage="approach", contact=True, shown=True, since=g.t, next=-math.inf, look=-math.inf)
    g.night_kills[g.day] = 0
    vx, vy = centre(g)
    best = None
    for i in range(72):  # a spot whose way in is about 3 m
        a = 2 * math.pi * i / 72
        for r in range(8, 60):
            x, y = vx + r / 2 * math.cos(a), vy + r / 2 * math.sin(a)
            if not g._known_free(x, y) or g.can_place(kind, x, y) is not None:
                continue
            e = g._visit_entry(v, x, y)
            if e is not None and (best is None or abs(e[0] - 4.0) < best[0]):
                best = (abs(e[0] - 4.0), x, y)
    b = g.place_building(kind, best[1], best[2], done=True)
    know(g, b)
    return g, b, vs


def pick(g, v):
    return g._visit_sabotage(v, g._seen_humans(g.bot_live(v)), g.visit_of(v))


@pytest.mark.parametrize("kind", ["gate", "brazier"])
def test_a_bot_with_nobody_to_take_breaks_it_and_goes_out(kind):
    g, b, (v,) = bot_night(kind=kind, coven=1)
    assert pick(g, v)["bid"] == b.bid
    seen = []
    assert go(g, 60, lambda: seen.append(g.visit_of(v)["stage"]) or b.broken)
    assert go(g, 10, lambda: g.visit_of(v)["stage"] == "approach")
    assert "sabotage" in seen and "contact" not in seen
    st = g.sab_tonight()
    assert (st["done"], st["tries"], st["braziers"]) == (1, 1, int(kind == "brazier")) and v.hp > 0.9 * v.max
    assert g.visit_of(v)["next"] <= g.t  # clean: the next entry may follow at once


BLOCKS = {
    "contact": lambda g, b, v: g.visit_of(v).update(contact=False),  # night second 60: too late for the early start
    "blood": lambda g, b, v: setattr(v, "hp", 0.59 * v.max),
    "bow": lambda g, b, v: g.knowledge(v.pid).seen.update({777: dict(x=b.cx + 21, y=b.cy, t=g.t - 50, kind=fang.SOLDIER, c=6)}),
    "threat": lambda g, b, v: setattr(g, "bot_threat", lambda *a, **k: 0.71 * v.hp / 3.0),
    "light": lambda g, b, v: setattr(g, "_visit_entry", lambda *a, **k: None),
    "state": lambda g, b, v: (setattr(b, "broken", True), know(g, b)),
    "unknown": lambda g, b, v: (g.vrows.pop(b.bid), setattr(g, "vknown_ver", g.vknown_ver + 1)),
    "site": lambda g, b, v: g.vrows[b.bid][0].__setitem__(7, 2),
    "left_alone": lambda g, b, v: g.sab_tonight()["left"].add(b.bid),
    "limit": lambda g, b, v: g.sab_tonight().update(done=2),
    "tries": lambda g, b, v: g.sab_tonight().update(tries=3),
    "night_1": lambda g, b, v: (setattr(g, "day", 1), g.visit_of(v).update(stage="approach", contact=True)),
}


@pytest.mark.parametrize("why", BLOCKS)
def test_each_condition_alone_blocks_it(why):
    g, b, (v,) = bot_night(coven=1)
    assert pick(g, v) is not None
    BLOCKS[why](g, b, v)
    assert pick(g, v) is None


# ------------------------------------------------------------------------------------------------ item 6b the towers
def tower_at(g, at, d, a=0.0):
    """A finished tower the coven knows, d m from `at` (nobody on it; a stand-in for the row and nothing else)."""
    bid = 900 + sum(1 for k in g.vrows if k >= 900)
    x, y = at[0] + d * math.cos(a), at[1] + d * math.sin(a)
    row = list(next(iter(g.vrows.values()))[0])
    row[0], row[1], row[2:6], row[7], row[12] = bid, fv.KINDS.index("tower"), [x - 1, y - 1, x + 1, y + 1], 3, 0
    g.vrows[bid] = (row, None)
    g.vknown_ver += 1
    return bid, x, y


def decoy(g, tower, d, kind="bear", hp=1e3, lit=True):
    """A bear (or another beast) of the side d m from the tower, on the side away from the spot; lit by a known pool."""
    c = g.spawn(fang.CREATURE, V, tower[1], tower[2] + d, owner=next(iter(g.bots)), sub=kind)
    c.x, c.y, c.hp = tower[1], tower[2] + d, hp
    g.bot_light = lambda x, y: 0.41 if lit else 0.39
    return c


def spot():
    g, b, (v,) = bot_night(coven=1)
    g.known_towers()
    for u in list(g.units.values()):
        if u.kind == fang.CREATURE:
            g.units.pop(u.uid)
    p = pick(g, v)
    return g, b, v, p["at"], g._sab_need(v, p["at"], p["depth"])


@pytest.mark.parametrize("nearer,far,ok", [(2.1, 20, True), (1.9, 20, False), (-1, 35, False)])
def test_a_tower_is_held_by_a_decoy_2_m_nearer_to_it(nearer, far, ok):
    g, b, v, at, need = spot()
    t = tower_at(g, at, 20.0)
    assert not g.towers_ok(v, at, need)
    decoy(g, t, 20.0 - nearer)
    assert g.towers_ok(v, at, need) is ok


def test_a_decoy_must_be_lit_in_the_towers_reach_and_no_wolf():
    for kw, d, ok in (({}, 10, True), ({"lit": False}, 10, False), ({"kind": "wolf"}, 10, False),
                      ({"kind": "boar"}, 10, True)):
        g, b, v, at, need = spot()
        decoy(g, tower_at(g, at, 29.9), d, **kw)
        assert g.towers_ok(v, at, need) is ok, kw
    assert not g.tower_held(v, (1, 0.0, 0.0), (40.0, 0.0), 1.0)
    g, b, v, at, need = spot()
    tower_at(g, at, 30.1)  # out of reach: it needs no decoy
    assert g.towers_ok(v, at, need)


def test_every_tower_must_be_held_by_the_same_or_another_decoy():
    g, b, v, at, need = spot()
    t1, t2 = tower_at(g, at, 20.0), tower_at(g, at, 20.0, math.pi)
    decoy(g, t1, 5.0)
    assert not g.towers_ok(v, at, need)
    decoy(g, t2, 5.0)
    assert g.towers_ok(v, at, need)


@pytest.mark.parametrize("towers,hp,ok", [(1, 24, True), (1, 23, False), (2, 48, True), (2, 47, False)])
def test_a_beast_must_last_three_volleys_of_every_tower_round_it(towers, hp, ok):
    g, b, v, at, need = spot()
    t = tower_at(g, at, 20.0)
    if towers == 2:
        t2 = tower_at(g, (t[1], t[2]), 1.0)
        assert math.hypot(t2[1] - t[1], t2[2] - t[2]) == pytest.approx(1.0)
    decoy(g, t, 5.0, hp=hp)
    assert g.tower_held(v, t, at, need) is ok


def test_a_partner_counts_for_what_is_left_of_its_visit_and_a_player_while_lit():
    g, b, (v, w) = bot_night()
    p = pick(g, v)
    at, t = p["at"], tower_at(g, p["at"], 20.0)
    w.x, w.y = t[1], t[2] + 5.0
    g.bot_light = lambda x, y: 0.5
    vis = g.visit_of(w)
    assert not g.tower_held(v, t, at, 3.0)  # not on a visit
    vis.update(kind="take", stage="contact", depth=4.5, lit=1.0)  # 2 x 4.5 / 4.5 + 2 - 1 = 3 s left
    assert g.tower_held(v, t, at, 3.0) and not g.tower_held(v, t, at, 3.1)
    vis["lit"] = 3.0
    assert not g.tower_held(v, t, at, 2.2)
    g.bots.discard(w.pid) if isinstance(g.bots, set) else g.bots.pop(w.pid)
    assert g.tower_held(v, t, at, 9.0)


def test_what_it_needs_is_the_way_in_and_the_channel_but_its_last_1_4_s():
    g, b, v, at, need = spot()
    assert g._sab_need(v, at, 4.5) == pytest.approx(1.0 + 1.6)
    v.act = ("sabotage", b.bid, g.t + 2.0, (v.x, v.y))
    assert g._sab_need(v, at, 4.5) == pytest.approx(0.6)


@pytest.mark.parametrize("d,secs,ok", [(27.9, 4.0, True), (27.9, 3.9, False), (28.1, 9.0, False)])
def test_a_tower_that_lets_one_stand_lit_4_s_within_28_m_is_silent(d, secs, ok):
    g, b, v, at, need = spot()
    t = tower_at(g, at, 20.0)
    v.x, v.y, v.lit = t[1], t[2] + d, True
    g.towers_tick()
    g.t += secs
    g.towers_tick()
    assert g.tower_silent(t[0]) is ok and g.towers_ok(v, at, need) is ok


def test_the_4_s_are_on_end_and_one_units():
    g, b, (v, w) = bot_night()
    t = tower_at(g, (b.cx, b.cy), 20.0)
    for u in (v, w):
        u.x, u.y = t[1], t[2] + 9
    v.lit = True
    g.towers_tick()
    g.t += 3.0
    v.lit, w.lit = False, True
    g.towers_tick()
    g.t += 3.0
    v.lit = True
    g.towers_tick()
    assert not g.tower_silent(t[0])
    g.t += 1.0
    g.towers_tick()
    assert g.tower_silent(t[0])


def shoots(g, u, x, y, post=None):
    s = g._unit(fang.SOLDIER, H, x, y, 40, 3.0)
    s.post = post
    g.shot_heard(s, u, g.t + 1.43)
    g.units.pop(s.uid)


def test_one_arrow_ends_a_towers_silence_until_the_next_night():
    g, b, v, at, need = spot()
    t = build(g, "tower", look=False)
    know(g, t)
    g.tower_quiet[t.bid] = g.day
    assert g.tower_silent(t.bid)
    shoots(g, v, t.cx, t.cy, t.bid)
    assert g.tower_silent(t.bid)  # not before the arrow leaves the bow
    g.t += 1.5
    assert not g.tower_silent(t.bid)
    v.x, v.y, v.lit = t.cx, t.cy + 9, True
    g.towers_tick()
    g.t += 9.0
    g.towers_tick()
    assert not g.tower_silent(t.bid)
    g.t += CYCLE
    g.day += 1
    g.tower_quiet[t.bid] = g.day
    assert g.tower_silent(t.bid)


def test_an_arrow_shows_a_tower_nobody_saw_and_a_ground_bow_for_60_s_for_sabotage_only():
    g, b, v, at, need = spot()
    t = build(g, "tower", look=False)
    g.vrows.pop(t.bid, None)
    at2, bows = (t.cx + 9, t.cy), g.bows_near(v, *at)
    assert g.towers_ok(v, at2, need)
    shoots(g, v, t.cx, t.cy, t.bid)
    assert g.towers_ok(v, at2, need)  # still on the string
    g.t += 1.5
    assert not g.towers_ok(v, at2, need) and t.bid not in g.vrows
    shoots(g, v, at[0] + 24, at[1])
    assert not g._ground_bows(v, *at)
    g.t += 1.5
    assert g._ground_bows(v, *at) and not g._ground_bows(v, at[0] - 2, at[1]) and g.bows_near(v, *at) == bows
    g.t += 60.0
    assert not g._ground_bows(v, *at)
    wild = g.spawn(fang.CREATURE, fang.WILD, v.x, v.y, sub="bear")
    n = len(g.ground_shots)
    shoots(g, wild, at[0], at[1])
    assert len(g.ground_shots) == n


def test_the_archers_own_shot_is_what_marks_the_tower():
    g, b, v, at, need = spot()
    t = build(g, "tower", look=False)
    s = g._unit(fang.SOLDIER, H, t.cx, t.cy, 40, 3.0)
    s.post, t.post = t.bid, s.uid
    v.x, v.y = t.cx + 5, t.cy
    g.seen[H], g.sees = {v.uid}, lambda a, x: True
    g._shoot(s, 30.0)
    assert g.tower_shots[t.bid] == [g.t + fv.LOOSE_S] and g.tower_spots[t.bid] == (t.cx, t.cy)


def test_a_tower_known_by_its_arrows_only_is_dropped_once_they_see_it_gone():
    g, b, v, at, need = spot()
    t = build(g, "tower", look=False)
    shoots(g, v, t.cx, t.cy, t.bid)
    g.destroy_building(t.bid)
    g.vrows.pop(t.bid, None)
    v.x, v.y = g.play[0] + 2, g.play[1] + 2
    g.towers_tick()
    g.t += 2
    assert t.bid in [e[0] for e in g.known_towers()]
    v.x, v.y = t.cx + 2, t.cy
    g.towers_tick()
    assert t.bid not in [e[0] for e in g.known_towers()]


def test_a_bow_seen_on_a_tower_doesnt_block_by_itself():
    g, b, v, at, need = spot()
    g.knowledge(v.pid).seen[777] = dict(x=at[0] + 20, y=at[1], t=g.t, kind=fang.SOLDIER, c=6, up=1)
    assert not g._ground_bows(v, *at) and pick(g, v) is not None


def at_edge():
    """A bot at its entry to the gate, past its first contact, with one manned tower over the gate."""
    g, b, v, at, need = spot()
    t = tower_at(g, at, 20.0)
    p, vis = pick(g, v), g.visit_of(v)
    vis.update(kind="sabotage", stage="approach", contact=True, bid=b.bid, at=p["at"], depth=p["depth"], stand=p["stand"],
               sum=p["depth"], t=g.t, walk=1.0, way=None, prey=None, claim=False, lit=0.0, wait_t=None, look=math.inf)
    v.x, v.y = p["stand"]
    return g, b, v, t, vis


def edge(g, v, t):
    g.t = t
    return g._visit_approach(v, g.visit_of(v), [], 1.0)


@pytest.mark.parametrize("held_at,goes", [(19.0, True), (21.0, False)])
def test_it_waits_20_s_at_the_edge_for_the_towers_to_be_held(held_at, goes):
    g, b, v, t, vis = at_edge()
    t0 = g.t
    for k in range(2 * int(held_at)):
        if vis["kind"]:
            edge(g, v, t0 + k / 2)
            assert vis["stage"] == "approach" and (vis["kind"] is None) is (k > 40)
    decoy(g, t, 5.0)
    if vis["kind"]:
        edge(g, v, t0 + held_at)
    assert (vis["stage"] == "sabotage") is goes and (vis["kind"] is None) is not goes
    if not goes:
        assert vis["sab_next"] == pytest.approx(g.t + 30.0, abs=1.0)
        g.t = vis["sab_next"] - 0.1
        assert pick(g, v) is None
        g.t += 0.2
        assert pick(g, v) is not None


@pytest.mark.parametrize("deep", [False, True])
def test_prey_that_passes_while_it_waits_goes_first(deep):
    g, b, v, t, vis = at_edge()
    vis.update(look=-math.inf, deep=deep)
    g._visit_prey = lambda *a, **k: None if deep else {"uid": 1}
    g._visit_deep = lambda *a, **k: {"uid": 1} if deep else None
    assert not edge(g, v, g.t + 1.0)
    assert vis["kind"] is None and vis["look"] == -math.inf and vis["deep"] is deep and vis["sab_next"] == -math.inf


@pytest.mark.parametrize("left,ends", [(1.5, True), (1.3, False)])
def test_a_decoy_lost_with_more_than_1_4_s_to_go_ends_it_else_it_finishes(left, ends):
    g, b, v, t, vis = at_edge()
    c = decoy(g, t, 5.0)
    edge(g, v, g.t)
    v.x, v.y = vis["at"]
    g._sabotage_tick_bot(v, vis)
    assert vis["sab"] == "run"
    g.t = v.act[2] - left
    c.alive = False
    g.thinks = lambda u: False
    g._sabotage_tick_bot(v, vis)
    assert (vis["stage"] == "out") is ends
    if ends:
        assert vis["reason"] == "decoy" and b.bid not in g.sab_tonight()["left"] and g.sab_tries[-1][2:] == ("decoy", False)
    else:
        channel(g, v, 1.4)
        assert b.broken


def early(nt, walk=9.0, tower=False):
    g, b, v, at, need = spot()
    vis = g.visit_of(v)
    vis["contact"] = False
    clock(g, g.t + nt - g.night_t())
    g._walk_s = lambda *a: walk
    if tower:
        tower_at(g, at, 20.0)
    return g, b, v, vis


@pytest.mark.parametrize("nt,walk,tower,ok", [(59, 9.0, False, True), (61, 9.0, False, False), (59, 10.1, False, False),
                                              (59, 9.0, True, False)])
def test_the_early_start_before_its_first_contact(nt, walk, tower, ok):
    g, b, v, vis = early(nt, walk, tower)
    assert (pick(g, v) is not None) is ok


def test_the_early_start_doesnt_wait_and_the_first_blow_still_comes_by_second_120():
    g, b, v, t, vis = at_edge()
    vis["contact"] = False
    assert not edge(g, v, g.t) and vis["kind"] is None and vis["tries"] == 1
    # an early try from second 60: 10 s of walk, the way in, the channel and its time limit, out, 8 s calm, the lunge's walk
    longest = fs.EARLY_S + fs.EARLY_WALK_S + 14.0 + fvi.CALM_FIRST_S
    assert longest <= 92.0 + 1e-9 and longest + 28.0 <= fvi.FIRST_BLOW_S


def test_a_finished_sabotage_is_its_first_contact():
    g, b, (v,) = bot_night(coven=1)
    vis = g.visit_of(v)
    vis["contact"] = False
    g.night_contacts.clear()
    g.sabotaged(b, v)
    assert vis["contact"] and (g.day, v.uid) in g.night_contacts


def siege_night():
    g, v, w, b = closed_in()
    g.units.pop(w.uid)
    g._known_light = lambda lights, x, y: 0.5  # every face lit
    g.bot_light = lambda x, y: 0.5
    return g, v, b


def test_the_beast_goes_for_the_wall_that_holds_the_most_towers():
    g, v, b = siege_night()
    st = g.bn(v)
    st.update(siege=None)
    built = g._siege_pick(v, st, [])
    vx, vy = centre(g)
    at = g._sab_sides(g.vrows[b.bid][0])[0]
    c = max((x for x in g.buildings.values() if x.kind == "wall" and x.bid in g.vrows and x.bid != built),
            key=lambda x: math.hypot(x.cx - at[0], x.cy - at[1]))
    q = math.hypot(c.cx - vx, c.cy - vy)
    t = tower_at(g, (c.cx, c.cy), 0.0)
    r = list(g.vrows[t[0]][0])
    r[2:6] = [c.cx + 9 * (c.cx - vx) / q - 1, c.cy + 9 * (c.cy - vy) / q - 1, c.cx + 9 * (c.cx - vx) / q + 1,
              c.cy + 9 * (c.cy - vy) / q + 1]
    g.vrows[t[0]] = (r, None)
    tx, ty = (r[2] + r[4]) / 2, (r[3] + r[5]) / 2
    reach = math.hypot(tx - at[0], ty - at[1])
    if reach > fv.TOWER_R:  # keep it over the gate
        k = (fv.TOWER_R - 0.5) / reach
        tx, ty = at[0] + (tx - at[0]) * k, at[1] + (ty - at[1]) * k
        r[2:6] = [tx - 1, ty - 1, tx + 1, ty + 1]
    assert len(g.siege_towers(v)) == 1

    def holds(bid):
        x, y = g._known_segment(bid)
        d = math.hypot(x - vx, y - vy)
        return math.hypot(tx - x - (x - vx) / d, ty - y - (y - vy) / d) <= math.hypot(tx - at[0], ty - at[1]) - fs.HOLD_M
    got = g._siege_pick(v, st, [])
    assert holds(got)
    near = min((x for x in g.vrows if g._known_segment(x) is not None and holds(x)),
               key=lambda x: math.hypot(g._known_segment(x)[0] - v.x, g._known_segment(x)[1] - v.y))
    assert got == near  # among equals the nearest, as built
    g._known_light = lambda lights, x, y: 0.0
    assert g._siege_pick(v, st, []) == built  # in the dark it holds nobody
    g._known_light = lambda lights, x, y: 0.5
    g.sab_tonight()["done"] = 2
    assert g.siege_towers(v) == [] and g._siege_pick(v, st, []) == built  # no room for a sabotage: as built


def held_beast():
    g, v, b = siege_night()
    c = g.spawn(fang.CREATURE, V, v.x, v.y, owner=v.pid, sub="bear")
    st = g.bn(v)
    st["siege"] = c.siege = bid = next(x.bid for x in g.buildings.values() if x.kind == "wall" and x.bid in g.vrows)
    g._siege_wait = lambda *a: (c.x + 6.0, c.y)
    return g, v, b, c, st, bid


def test_the_beast_waits_in_the_dark_by_its_wall_20_s_at_most():
    g, v, b, c, st, bid = held_beast()
    t0 = g.t
    assert g.siege_creature(c, v) and c.target is None and st["held"][c.uid]["since"] is None  # on its way there
    c.x += 6.0
    g.siege_creature(c, v)
    assert st["held"][c.uid]["since"] == t0
    g.t = t0 + 20.0
    g.siege_creature(c, v)
    assert not st["held"][c.uid]["go"]
    g.t += 0.1
    g.siege_creature(c, v)
    assert st["held"][c.uid]["go"]
    g.t += 1.0
    assert not g.beast_waits(c, v, st, bid)  # once a night


def test_the_beast_goes_when_a_bot_stands_at_its_sabotage_entry_and_waits_only_with_room():
    g, v, b, c, st, bid = held_beast()
    assert g.beast_waits(c, v, st, bid)
    vis = g.visit_of(v)
    vis.update(kind="sabotage", stage="approach", stand=(v.x + 5.0, v.y), bid=b.bid)
    assert g.beast_waits(c, v, st, bid)
    vis["stand"] = (v.x + 0.5, v.y)
    assert not g.beast_waits(c, v, st, bid) and st["held"][c.uid]["go"]
    g, v, b, c, st, bid = held_beast()
    g.sab_tonight()["done"] = 2
    assert not g.beast_waits(c, v, st, bid) and st["held"] == {}


def test_the_beasts_wall_leaves_out_towers_held_or_silent():
    g, v, b = siege_night()
    t = tower_at(g, g._sab_sides(g.vrows[b.bid][0])[0], 20.0)
    assert len(g.siege_towers(v)) == 1
    g.tower_quiet[t[0]] = g.day
    assert g.siege_towers(v) == []
    g.tower_quiet.clear()
    decoy(g, t, 5.0)
    assert g.siege_towers(v) == []


def test_vampires_tower_notes_never_leave_the_server():
    g, b, v, at, need = spot()
    t = build(g, "tower", look=False)
    a = repr((g.view_for(v.pid) if hasattr(g, "view_for") else None, g.static(v.pid)))
    shoots(g, v, t.cx, t.cy, t.bid)
    g.t += 0.0
    assert repr((g.view_for(v.pid) if hasattr(g, "view_for") else None, g.static(v.pid))) == a


# ------------------------------------------------------------------------------------------------ the states in the view
def test_a_tearing_vampire_and_a_repairer_have_their_own_states():
    from arcade.games.fang_village import BUILDING, CARRYING, REPAIRING, SHOOTING
    g, b, u = night_with()
    assert len({0, 1, 3, 4, fvp.ATTACKING, fvp.TEARING, BUILDING, REPAIRING, SHOOTING}) == 9
    assert max(fvp.TEARING, REPAIRING) < CARRYING  # a step turns them into a walk
    act(g, b)
    channel(g, u, 1.0)
    assert u.row()[4] == fvp.TEARING or fvp.TEARING in u.row()
    u.mx = 1.0
    channel(g, u, 0.1)
    assert u.state == 0
    g, b, u = night_with(t=100.0)
    w = build(g, "wall", hp=0.5)
    v = at_work(g, w)
    step(g)
    assert v.state == REPAIRING


def test_the_light_must_last_for_the_way_in_the_channel_and_out():
    g, b, (v, w) = bot_night()
    light = fvi.visit_row("hard", 3)["light"]
    d = (light - 4.0) * 4.5 / 2
    at = (b.cx, b.y1 + 1.6)
    assert g.sab_ok(v, [], at, d - 0.01, b.bid) and not g.sab_ok(v, [], at, d + 0.01, b.bid)


def test_the_openers_share_never_counts():
    g, b, (v, w) = bot_night(skill="normal")
    g.visit_of(v)["open"] = True
    g.bot_threat = lambda *a, **k: 0.65 * v.hp / 3.0  # over Normal's 0.6, under the opener's 0.7
    assert g.visit_affords(v, 0.65 * v.hp / 3.0) and pick(g, v) is None


def test_a_take_or_a_deep_kill_comes_first_and_the_last_entry_time_holds():
    g, b, (v,) = bot_night(coven=1)
    vis, asked = g.visit_of(v), []
    sab = g._visit_sabotage
    g._visit_sabotage = lambda *a: asked.append(1) or sab(*a)
    got = {"uid": None, "at": (v.x, v.y), "depth": 1.0, "stand": (v.x + 5, v.y)}
    for name in ("_visit_prey", "_visit_deep"):
        real = getattr(g, name)
        setattr(g, name, lambda *a, **k: {"bid": b.bid, **got})
        vis.update(stage="approach", kind=None, look=-math.inf, deep=name == "_visit_deep")
        g._visit_look(v, vis, [], 1.0, 0.0)
        assert vis["kind"] in ("take", "deep") and not asked
        setattr(g, name, real)
    vis.update(stage="approach", kind=None, look=-math.inf, deep=True)
    g._visit_look(v, vis, [], 1.0, g.left - fvi.LAST_ENTRY_S + 1)
    assert not asked
    v.act = None
    vis.update(stage="approach", kind=None, look=-math.inf, deep=True)
    g._visit_look(v, vis, [], 1.0, 0.0)
    assert asked and vis["kind"] == "sabotage" and not vis["claim"] and not vis["open"]


def test_two_bots_in_one_tick_never_pass_the_limit():
    g, b, (v, w) = bot_night(night=2, skill="hard")  # one, a bar
    b2 = build(g, "gate", i=2, look=False)
    know(g, b2)
    assert pick(g, v) is not None and pick(g, w) is not None
    g.visit_of(v).update(kind="sabotage", stage="approach", bid=b.bid)
    assert pick(g, w) is None  # the slot is held from the moment it sets out
    g.visit_of(w).update(kind="sabotage", stage="sabotage", bid=b2.bid)
    for u, x in ((v, b), (w, b2)):  # both arrive at once all the same
        g.visit_of(u).update(stage="sabotage", at=(x.cx, x.y1 + 1.6), t=g.t, lit=0.0, depth=2.0, kind="sabotage")
        u.x, u.y, u.hits_taken = x.cx, x.y1 + 1.6, 0
        g._sabotage_tick_bot(u, g.visit_of(u))
    assert [u.act is not None for u in (v, w)] == [True, False]
    assert g.sab_tonight()["tries"] == 1 and g.visit_of(w)["stage"] == "out"


def test_at_most_one_brazier_a_night_and_bars_only_on_the_first():
    g, b, (v, w) = bot_night(kind="brazier")
    assert g.sab_room(v, "brazier") and g.sab_room(v, "gate")
    g.sab_tonight().update(done=1, tries=1, braziers=1)
    assert not g.sab_room(v, "brazier") and g.sab_room(v, "gate")
    g, b, (v, w) = bot_night(night=2, kind="brazier")
    assert pick(g, v) is None and not g.sab_room(v, "brazier")


def test_a_players_sabotage_is_neither_limited_nor_counted():
    g, b, u = night_with(t=NIGHT)  # night 1, where no bot may
    for _ in range(4):
        g._follow_t = {}
        breaks(g, b, u)
        g._unbroken(b)
        b.unshown = False
        know(g, b)
        g._gates_known()
        beside(g, u, b)
    assert len(g.sab_log) == 4 and g.sab_tonight()["done"] == g.sab_tonight()["tries"] == 0


def test_a_hit_sends_the_bot_out_for_30_s_and_the_building_is_left_alone():
    g, b, (v,) = bot_night(coven=1)
    assert go(g, 60, lambda: v.act is not None and v.act[0] == "sabotage")
    s = g._unit(fang.SOLDIER, H, *g._walkable(*centre(g)), 40, 3.0)
    g.hurt(v, 5.0, s, ranged=True)
    assert v.act is None
    g.step(DT)
    vis = g.visit_of(v)
    assert vis["stage"] == "out" and vis["reason"] == "hit" and b.bid in g.sab_tonight()["left"]
    g.units.pop(s.uid)
    assert go(g, 20, lambda: vis["stage"] == "approach")
    assert vis["next"] == pytest.approx(g.t + fvi.CALM_S, abs=0.1) and pick(g, v) is None and not b.broken


def test_the_stage_has_a_time_limit():
    g, b, (v, w) = bot_night()
    vis = g.visit_of(v)
    vis.update(kind="sabotage", stage="sabotage", bid=b.bid, at=(b.cx, b.y1 + 1.6), depth=4.5, t=g.t, lit=0.0)
    v.x, v.y = b.cx + 9, b.cy + 9
    g.t += 5.2 / 4.5 + 4.5 / 4.5 + 5.0
    g._sabotage_tick_bot(v, vis)
    assert vis["stage"] == "out" and vis["reason"] == "time"


# ------------------------------------------------------------------------------------------------ item 5 after a fall
def test_no_bot_goes_in_within_10_s_of_a_braziers_fall():
    g, (v,), (w,) = stage(4.0)
    assert go(g, 30, lambda: g.visit_of(v)["kind"] is not None)
    b = build(g, "brazier", look=False)
    g.sabotaged(b, v)
    t0, vis = g.t, g.visit_of(v)
    assert go(g, 40, lambda: vis["stage"] == "contact")
    assert g.t - t0 >= fs.NO_ENTRY_S - 0.01
    g2, b2, u2 = night_with()
    g2.sabotaged(b2, u2)
    assert g2.no_entry_until == -math.inf  # a bar makes nobody wait


def test_the_blood_sums_take_the_fallen_brazier_as_burning_for_that_night_only():
    g, (v,), (w,) = stage(4.0, night=2)
    vx, vy = centre(g)
    b = build(g, "brazier", look=False)
    know(g, b)
    x, y = w.x, w.y
    up = g.dark_rays(x, y, reach=fs.SUM_REACH_M)
    up = next(d for d, c, s in up if g._open_line(x, y, c, s, min(1.0, d), d))
    b.broken, b.light[3] = True, 0
    g.brazier_fell[b.bid] = g.day
    know(g, b)
    real = g._visit_entry(v, x, y, reach=fs.SUM_REACH_M)[0]
    assert g._sum_depth(x, y, real) == pytest.approx(max(up, real))
    for bows in range(6):  # item 5's test: the same retreat line up and down
        assert fvi.visit_line(bows, g._sum_depth(x, y, real), 105) == fvi.visit_line(bows, max(up, real), 105)
    assert not any(p[:2] == tuple(b.light[:2]) for p in g.known_pools())  # where it goes: the real light
    g.brazier_fell[b.bid] = g.day - 1
    assert g._sum_depth(x, y, real) == real
    b.broken = False
    know(g, b)
    assert g._fallen_pools() == []


def test_the_sums_use_it_at_every_take_and_deep_kill():
    g, (v,), (w,) = stage(4.0)
    assert go(g, 5, lambda: g._visit_prey(v, []) is not None)
    g._sum_depth = lambda x, y, d: d + 3.0
    got = g._visit_prey(v, [])
    assert got["sum"] == got["depth"] + 3.0
    lunge = g._visit_prey(v, [], lunge=True)
    assert lunge["sum"] == lunge["depth"]
    asked = []
    g.deep_affords = lambda u, x, px, py, humans, seconds: asked.append(seconds) or True
    deep = g._visit_deep(v, [])
    assert asked == [2.0 * (deep["depth"] + 3.0) / fvi.VISIT_SPEED] and deep["sum"] == deep["depth"] + 3.0


# ------------------------------------------------------------------------------------------------ a way in
def closed_in(night=3):
    """The stage's worker 3 m inside a closed wall ring with one gate: (game, bot, worker, gate)."""
    g, (v,), (w,) = stage(4.0, night=night, skill="hard")
    bs = [g.place_building(it["k"], it["x"], it["y"], along_x=it["ax"], done=True) for it in g.bot_ring()["items"]
          if g.can_place(it["k"], it["x"], it["y"], it["ax"]) is None]
    b = next(b for b in bs if b.kind == "gate")
    know(g, *bs)
    g.visit_of(v)["contact"] = True
    return g, v, w, b


def behind(g, b):
    """A walkable point 3 to 7 m inside the gate, straight open to its middle."""
    vx, vy = centre(g)
    far = math.hypot(b.cx - vx, b.cy - vy)
    for r in (3.0, 4.0, 5.0, 6.0, 7.0):
        for i in range(32):
            c, s = math.cos(math.pi * i / 16), math.sin(math.pi * i / 16)
            pts = [(b.cx + d * c, b.cy + d * s) for d in [r * k / 12 for k in range(13)]]
            if math.hypot(pts[-1][0] - vx, pts[-1][1] - vy) < far - 1 and all(g._free_nav(*p, H) for p in pts):
                return pts[-1]
    raise AssertionError("no point behind the gate")


def test_a_gate_seen_broken_is_a_way_in_with_the_walked_distance():
    g, v, w, b = closed_in()
    w.x, w.y = behind(g, b)
    assert g._gate_entry(v, w.x, w.y, 30.0) is None
    b.broken = True
    g.nav.set_barred(b.bid, False)
    assert g._gate_entry(v, w.x, w.y, 30.0) is None  # nobody saw it
    know(g, b)
    depth, stand, via = g._gate_entry(v, w.x, w.y, 30.0)
    leg = math.hypot(b.cx - w.x, b.cy - w.y)
    assert via == (b.cx, b.cy) and depth >= leg and g._gate_entry(v, w.x, w.y, leg - 0.1) is None
    out = depth - leg + fvi.STAND_M
    assert math.hypot(stand[0] - b.cx, stand[1] - b.cy) == pytest.approx(out, abs=0.01)


def test_a_deep_kill_walks_in_through_the_gate_and_out_again():
    g, v, w, b = closed_in()
    vx, vy = centre(g)
    q = math.hypot(b.cx - vx, b.cy - vy)
    w.x, w.y = behind(g, b)
    w.job = ("hold", w.x, w.y)
    b.broken = True
    g.nav.set_barred(b.bid, False)
    know(g, b)
    depth, stand, via = g._gate_entry(v, w.x, w.y, 30.0)
    v.x, v.y = stand
    g.sees = lambda a, t: True
    g.unit_los = lambda a, t: True
    vis = g.visit_of(v)
    vis.update(stage="contact", kind="deep", prey=w.uid, claim=True, at=(w.x, w.y), depth=depth, sum=depth,
               stand=stand, via=via, thru=False, t=g.t, lit=0.0, lit_t=None, blows=0, engaged=None)
    near = []
    assert go(g, 15, lambda: near.append(math.hypot(v.x - b.cx, v.y - b.cy)) or vis["thru"])
    assert min(near) <= 1.0
    assert go(g, 15, lambda: vis["stage"] == "out")
    assert go(g, 15, lambda: not v.lit and math.hypot(v.x - vx, v.y - vy) > q)


# ------------------------------------------------------------------------------------------------ item 7 the humans' news
def test_the_first_sight_of_it_is_a_notice_to_the_humans_and_a_line_at_dawn():
    g, b, u = night_with(humans=2)
    b2 = build(g, "gate", i=8)
    br = build(g, "brazier")
    wall = build(g, "wall", i=3)
    g.nsum = {"sent": {}, "chase": [], "broke": [], "lost": {}, "sab": [], "hurt": set()}
    g._side_sees_buildings, real = _no_human(g), g._side_sees_buildings
    g.fx = []
    for x in (b, b2, br):
        g.sabotaged(x, u)
    wall.hp = 100
    assert not any(e["k"] == "sabseen" for e in g.fx) and g.night_summary_lines("h0") == []
    g._side_sees_buildings = real
    see(g, b, b2, br, wall)
    notes = [e for e in g.fx if e["k"] == "sabseen"]
    assert [e["c"] for e in notes] == ["bar", "bar", "brazier"]
    where = fs.SECTORS[fs.sector(b.cx - centre(g)[0], b.cy - centre(g)[1])]
    assert notes[0]["line"] == f"The {where} gate's bar is broken." and notes[2]["line"] == "A brazier is down."
    assert g.fx_visible("h1", notes[0]) and not g.fx_visible("v0", notes[0]) and not g.fx_visible("x", notes[0])
    lines = g.night_summary_lines("h0")
    assert lines[0] == f"the {where} gate's bar was broken" and "a brazier was torn down" in lines
    assert lines[-1] == "1 wall was damaged" and g.night_summary_lines("v0") == []
    n = len(notes)
    see(g, b, b2, br, wall)
    assert len([e for e in g.fx if e["k"] == "sabseen"]) == n  # once each


# ------------------------------------------------------------------------------------------------ RP-R21 who learns
def unseen_sabotage(kind, what):
    """Setups for `assert_human_blind`: a gate or brazier no human's eyes reach; a channel at it, or it is broken."""
    def setup(g):
        g.t = NIGHT
        g.step(0.0)
        b = build(g, kind)
        if kind == "brazier":
            b.light[3] = 1
        know(g, b)
        g._side_sees_buildings = _no_human(g)
        for u in list(g.units.values()):
            if u.side == H and u.pid is None:
                g.units.pop(u.uid)
        for i in range(2):
            h = vamp(g, f"h{i}")
            h.x, h.y = g._walkable(g.play[0] + 4 + 3 * i, g.play[1] + 4)
        u = vamp(g)
        beside(g, u, b)
        g.detects = lambda a, t: False
        g.revealed = lambda a, t: False
        g.no = b
        if what == "channel":
            assert g.start_sabotage(u, b.bid)
        elif what == "broken":
            g.sabotaged(b, u)
        g._sight()
        g.fx = []
    return setup


@pytest.mark.parametrize("kind", ["gate", "brazier"])
@pytest.mark.parametrize("what", ["channel", "broken"])
def test_humans_learn_nothing_of_a_sabotage_out_of_their_sight(kind, what):
    a, b = assert_human_blind(unseen_sabotage(kind, what), unseen_sabotage(kind, None), ticks=80)
    assert a.no.broken and not b.no.broken
    assert a.night_summary_lines("h0") == b.night_summary_lines("h0")
    a.fx, b.fx = [], []
    a._burn(), b._burn()  # the next dusk: the wood and the count of the unlit
    assert a.res == b.res and a.fx == b.fx
    assert repr(a.static("h0")) == repr(b.static("h0"))


def _out_of_vampire_sight(g):
    real = g._side_sees_buildings
    return lambda side, only=None, force=False, burning=False: real(side, only, force, burning) if side == H else None


@pytest.mark.parametrize("kind", ["gate", "brazier"])
def test_vampires_learn_nothing_of_a_mending_out_of_their_sight(kind):
    def setup(mended):
        def go_(g):
            g.t = NIGHT
            g.step(0.0)
            b = build(g, kind)
            b.lit_if = 1
            know(g, b)
            g.sabotaged(b, vamp(g))
            g._gates_known()
            for u in g.units.values():
                if u.side == H:
                    u.job = None
            g._side_sees_buildings = _out_of_vampire_sight(g)
            g.sees = lambda a, t: a.side == t.side
            for i in range(2):
                x = vamp(g, f"v{i}")
                x.x, x.y = g._walkable(g.play[2] - 4, g.play[3] - 4)
            if mended:
                g._unbroken(b)
            g.no = b
            g.fx = []
            g._sight()
        return go_
    a, b = assert_vampire_blind(setup(True), setup(False), ticks=20)
    assert not a.no.broken and b.no.broken
    assert bytes(a.nav.vgate) == bytes(b.nav.vgate) and a.nav.nav_version == b.nav.nav_version


def test_vampires_learn_nothing_of_the_huddles_move_out_of_their_sight():
    def setup(moves):
        def go_(g):
            g.t = 60.0
            g.step(0.0)
            g._recall()
            g.t = NIGHT
            for uid in g.night_jobs:
                v = g.units[uid]
                v.x, v.y, v.cd = v.job[1], v.job[2], 1e9
            g.sees = lambda a, t: a.side == t.side
            g.detects = lambda a, t: False
            for i in range(2):
                x = vamp(g, f"v{i}")
                x.x, x.y = g._walkable(g.play[2] - 4, g.play[3] - 4)
            b = g.buildings[g.huddle_bid]
            g._sight()
            if moves:
                g._huddle_moves(b)
            g.fx = []
        return go_
    assert_vampire_blind(setup(True), setup(False), humans=0, settings={"bot_skill": "normal"}, ticks=20)


# ------------------------------------------------------------------------------------------------ RP-R22 the tick
def test_the_tick_of_a_gates_break_and_a_braziers_fall_is_within_5_ms_of_the_rest():
    from arcade.tests.test_fang import max_load
    g = max_load()
    gate = next(b for b in g.buildings.values() if b.kind == "wall")
    g.nav.remove_building(gate.bid) if gate.bid in g.nav.buildings else None
    gate.kind = "gate"
    g.nav.add_building(gate.bid, gate.x0, gate.y0, gate.x1, gate.y1, gate=True)
    fire = build(g, "brazier", look=False) if len(g.lights) < g.MAX_LIGHTS else None
    if fire is None:
        fire = next(b for b in g.buildings.values() if b.kind in ("brazier", "torch") and b.light is not None)
    know(g, gate, fire)
    u = next(x for x in g._players() if x.kind == fang.VAMPIRE)
    for _ in range(5):
        g.step(DT)
    rest = statistics.median(cpu_ms(lambda: g.step(DT)) for _ in range(30))
    spent = {}
    for name, b in (("gate", gate), ("brazier", fire)):
        runs = []
        for _ in range(6):
            def one(b=b):
                g.sabotaged(b, u)
                g.step(DT)
            runs.append(cpu_ms(one))
            b.broken = False
            if b.kind == "gate":
                g.nav.set_barred(b.bid, True)
            else:
                b.light[3] = 1
            know(g, b)
            for _ in range(5):
                g.step(DT)
        spent[name] = min(runs)
    print(f"\ntick of a gate's break {spent['gate']:.2f} ms, of a brazier's fall {spent['brazier']:.2f} ms, "
          f"the rest {rest:.2f} ms (limit + 5)")
    assert max(spent.values()) <= rest + 5.0 * 2 * perf_scale()


def test_a_sabotage_look_stays_within_the_looks_1_ms():
    g, b, (v, w) = bot_night()
    for i in range(6):
        it = build(g, "gate", i=0, look=False)
        know(g, it)
    vis = g.visit_of(v)
    entry = g._visit_entry

    def look():
        vis.update(stage="approach", kind=None, look=-math.inf, next=-math.inf, deep=True, since=g.t)
        v.act = v.target = v.flee = v.prey = None
        g._visit_entry = lambda *a, **k: (entry(*a, **k), None)[1]
        g._visit_look(v, vis, [], 1.0, 0.0)
        del g._visit_entry
    ms = best_of(look, n=20)
    print(f"\nsabotage look: {ms:.2f} ms with 7 gates known (limit 1.0)")
    assert ms <= 1.0 * perf_scale()
