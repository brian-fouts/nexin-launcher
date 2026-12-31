"""Of Fire and Fang step 38, bots in the torch shadows ("Numbers (LS)" item 6 and Done means 38.1 to 38.6 in
docs/arcade/of-fire-and-fang.md; LS-R7 and R9 in docs/tech/of-fire-and-fang.md). Set-up states only, no matches."""
import math
import random
from types import SimpleNamespace

import pytest

from arcade.games import fang, fang_lurk as fl, fang_plans as P
from arcade.games import fang_village as fv
from arcade.games import fang_visit as fvi
from arcade.tests.test_fang_night11 import vampires
from arcade.tests.test_fang_shadow import saw, settle
from arcade.tests.test_fang_visit import go, hide_from_vampires, put_human, watch_outs
from arcade.tests.timing import best_of, perf_scale

H, V, T = fang.HUMANS, fang.VAMPIRES, fang.T_DETECT
STONE, FIRE, WATCH = 0, 1, 2


def town(plan=WATCH, n=3, skill="hard", night=3, at=60.0, humans="player", shut=False):
    """The whole plan of an n v n town standing, seen by the vampires, on night `night`; nobody in it but the heroes, far
    off. A closed line lets no vampire in, so Stone Ring misses a wall piece in the east; Firelight's
    east gate is broken and the brazier south of it out (with all its lights no shadow has 4 s of light to it or less). `shut`: the line as planned."""
    g = fang.Game({"speed": "normal", "bot_skill": skill}, random.Random(3))
    for i in range(n):
        g.seat(f"h{i}", f"H{i}", H) if humans == "player" else g.add_bot(H)
        g.add_bot(V)
    g.begin()
    g.town_plan = plan
    for p in g.town_lays[plan]["pieces"]:
        x, y = P.spot(g, p)
        g.place_building(p[0], x, y, f=p[3], done=True)
    east = next((b for b in g.buildings.values() if b.kind in ("wall", "gate") and (b.cx, b.cy) == (105.0, 72.0)), None)
    if shut:
        pass
    elif plan == STONE:
        g.destroy_building(east.bid)
    elif plan == FIRE:
        assert east.kind == "gate"
        east.broken = True
        g.nav.set_barred(east.bid, False)
        next(b for b in g.buildings.values() if b.kind == "brazier" and (b.cx, b.cy) == (101.0, 83.0)).light[3] = 0
        g.sab_ver += 1
    for u in [u for u in g.units.values() if u.kind not in (fang.VAMPIRE, fang.HERO)]:
        g.units.pop(u.uid)
    x0, y0, x1, y1 = g.play
    for i, u in enumerate(u for u in g.units.values() if u.kind == fang.HERO):
        u.x, u.y = g._walkable(x0 + 4.0 + 2 * i, y1 - 4.0)
    if humans != "player":
        g.hero_bot = g.hero_bot_day = lambda u, *a: False
    st = g.static()
    g.t = (night - 1) * (st["day_s"] + st["night_s"]) + st["day_s"] + at
    see_through(g)
    g.step(0.0)
    for side in (V, H):
        saw(g, side)
    settle(g)
    for v in vampires(g):
        v.hp = v.max
    return g


def see_through(g):
    """What stands between them is another test's matter."""
    g.unit_los = lambda eye, t: True


def survey(g):
    for _ in range(3000):
        g.lurk_tick()
        if g.vshadows.ready:
            return g.vshadows.spots
    raise AssertionError("no end")


def lurk(plan=WATCH, far=5.6, **kw):
    """`town` with its first bot beside the way in to a shadow and a still worker `far` m from the spot. (g, bot, worker)"""
    g = town(plan, **kw)
    vs = vampires(g)
    v = vs[0]
    for i, o in enumerate(vs[1:]):
        g.visit_of(o).update(stage="done")
        o.x, o.y = g._walkable(g.play[0] + 4.0 + 3 * i, g.play[1] + 4.0)
    vis = g.visit_of(v)
    vis.update(stage="approach", contact=True, shown=True, deep=True, since=g.t)
    spots = survey(g)
    assert spots, plan
    x, y, ways, _by = min(spots, key=lambda s: s[2][0][0])
    _d, (sx, sy), _via, _run = ways[0]
    out = math.atan2(sy - y, sx - x)
    v.x, v.y = g._walkable(sx + 3.0 * math.cos(out), sy + 3.0 * math.sin(out))
    w = None
    for k in range(24):  # across from the way in, on open ground
        a = out + math.pi + (k + 1) // 2 * (-1) ** k * math.pi / 12
        px, py = x + far * math.cos(a), y + far * math.sin(a)
        if g._free_nav(px, py) and g._open_line(x, y, math.cos(a), math.sin(a), 0.0, far) and not g.reach_blocked(
                SimpleNamespace(x=x, y=y, post=None), SimpleNamespace(x=px, y=py, post=None)):
            w = g._unit(fang.VILLAGER, H, px, py, fv.WORKER_HP, 3.0)
            w.job, w.ordered_t = ("hold", px, py), 1e9
            break
    assert w is not None
    g.visit_hunger = g.recover_hunger = lambda u: 0.0
    g.bot_enchant = lambda *a: False
    g._visit_prey = g._visit_deep = g._visit_sabotage = lambda *a, **k: None  # nobody for the other entries
    g._sight()
    g.knowledge(v.pid).seen[w.uid] = {"kind": fang.VILLAGER, "t": g.t, "x": w.x, "y": w.y}  # it passed there a moment ago
    g.bn(v).update(passes={(x, y): g.t}, pass_of=g.vshadows.spots)
    return g, v, w


def comes(g, v, w, d=3.0):
    """The worker comes to d m from the bot, along the line between them."""
    r = math.hypot(w.x - v.x, w.y - v.y)
    w.x, w.y = v.x + d * (w.x - v.x) / r, v.y + d * (w.y - v.y) / r
    w.job = ("hold", w.x, w.y)


# ---------------------------------------------------------------------------------------------------- the ramp (38.1)
def test_the_lurks_row_of_the_ramp():
    want = {"easy": [0, 0, 0, 1, 1, 1, 1], "normal": [0, 0, 2, 2, 2, 2], "hard": [0, 0, fvi.ALL, fvi.ALL, fvi.ALL]}
    for skill, row in want.items():
        assert [fvi.visit_row(skill, n)["lurk"] for n in range(1, len(row) + 1)] == row
        first = next(n for n in range(1, 9) if fvi.visit_row(skill, n)["lurk"])
        assert first > next(n for n in range(1, 9) if "sabotage" in fvi.visit_row(skill, n)["tools"])  # one new thing a night


@pytest.mark.parametrize("skill,night", [("easy", 1), ("easy", 3), ("normal", 2), ("hard", 2)])
def test_before_its_night_nobody_lurks_nor_looks_for_a_shadow(skill, night):
    g = town(skill=skill, night=night)
    v = vampires(g)[0]
    vis = g.visit_of(v)
    vis["contact"] = True
    g._light_known.at = None  # nothing a bot decides asks for the light with its shadows
    for _ in range(100):
        g.lurk_tick()
    assert not g.lurk_room(v, vis) and g.vshadows.key is None and g.vshadows.spots == []


def test_no_lurk_before_its_first_contact_nor_past_its_share_or_the_covens():
    g = town(skill="normal")
    a, b, c = vampires(g)
    va, vb = g.visit_of(a), g.visit_of(b)
    assert not g.lurk_room(a, va)
    va["contact"] = vb["contact"] = True
    assert g.lurk_room(a, va)
    vb["kind"] = "lurk"
    assert not g.lurk_room(a, va)  # one at a time
    vb["kind"], va["lurks"] = None, 2
    assert not g.lurk_room(a, va) and g.lurk_room(b, vb)
    g = town(skill="hard", n=6)
    a, b, c = vampires(g)[:3]
    for o in (a, b, c):
        g.visit_of(o)["contact"] = True
    g.visit_of(b)["kind"] = "lurk"
    assert g.lurk_room(a, g.visit_of(a))  # two from four vampires on
    g.visit_of(c)["kind"] = "lurk"
    assert not g.lurk_room(a, g.visit_of(a))


# ---------------------------------------------------------------------------------------------------- the list (LS-R9)
@pytest.mark.parametrize("plan", [STONE, FIRE, WATCH])
def test_the_shadows_are_worked_out_200_points_a_tick_and_kept(plan):
    g = town(plan)
    survey(g)
    field = g.light_known()
    for x, y, ways, _by in g.vshadows.spots:
        assert field.at(x, y) < T <= field.pool(x, y)
        assert all(d <= fl.LURK_RUN_M and d <= run + 1e-6 and field.pool(*stand) < T for d, stand, _via, run in ways)
    g.vshadows.key, g.vshadows.ready = None, False  # again, from the start
    most = ticks = 0
    while not g.vshadows.ready:
        g.lurk_tick()
        most, ticks = max(most, g.vshadows.points), ticks + 1
    assert 0 < most <= 200 and ticks < 1200
    was = g.vshadows.spots
    for _ in range(20):
        g.lurk_tick()
    assert g.vshadows.spots is was and g.vshadows.points == 0  # kept while its memory stands
    for s in g.vshadows.shadows:
        assert len(s) >= fl.LURK_M2 and all(field.at(i + 0.5, j + 0.5) < T <= field.pool(i + 0.5, j + 0.5) for i, j in s)


# ---------------------------------------------------------------------------------------------------- a lurk (38.2)
@pytest.mark.parametrize("plan", [STONE, FIRE, WATCH])
def test_a_lurk_runs_in_waits_strikes_and_feeds_in_the_shadow(plan):
    g, v, w = lurk(plan)
    vis = g.visit_of(v)
    assert go(g, 20, lambda: vis["stage"] == "sneak"), vis
    assert vis["kind"] == "lurk" and vis["claim"] and vis["lurks"] == 1
    t0 = g.t
    assert go(g, 8, lambda: vis["stage"] == "lurk"), vis
    g.step(0.05)  # (the light it stands in is the last sight pass's)
    assert vis["lit"] <= 4.0 + 0.3 and g.t - t0 < 7.0 and not v.lit, (vis["lit"], g.t - t0, v.lit)
    assert not go(g, 2, lambda: vis["stage"] != "lurk") and w.alive  # out of its reach
    comes(g, v, w)
    assert go(g, 1, lambda: vis["stage"] == "contact") and vis["prey"] == w.uid
    assert go(g, 20, lambda: vis["stage"] == "feed"), vis
    assert not w.alive and g.torch_light(w.x, w.y) < T <= g.pool_light(w.x, w.y) and not v.lit  # in the shadow
    assert go(g, 8, lambda: w.drained)
    assert go(g, 12, lambda: not v.in_pool), vis
    assert v.alive and g.night_kills == {3: 1}


def test_waiting_costs_no_light_and_ends_after_45_seconds():
    g, v, w = lurk()
    vis = g.visit_of(v)
    outs = watch_outs(g, lambda x, why: (x["stage"], why, round(g.t - x["t"])))
    assert go(g, 30, lambda: vis["stage"] == "lurk")
    lit = vis["lit"]
    x, y = v.x, v.y
    go(g, 40, lambda: False)
    assert vis["stage"] == "lurk" and vis["lit"] == lit and (v.x, v.y) == (x, y) and w.alive
    assert go(g, 6, lambda: outs)
    assert outs == [("lurk", "waited", 45)]


def wait_there(g, v):
    vis = g.visit_of(v)
    outs = watch_outs(g, lambda x, why: (x["stage"], why))
    assert go(g, 30, lambda: vis["stage"] == "lurk")
    return vis, outs


def test_it_leaves_when_a_light_it_remembers_closes_the_shadow():
    g, v, w = lurk()
    vis, outs = wait_there(g, v)
    b = g.place_building("torch", v.x + 3.0, v.y + 3.0, done=True) or g.place_building("torch", v.x - 3.0, v.y + 3.0, done=True)
    assert b is not None
    saw(g, V)
    settle(g)
    assert go(g, 1.0, lambda: outs) and outs == [("lurk", "lit")]


def test_it_leaves_when_touched_and_when_struck():
    for how in ("touch", "arrow"):
        g, v, w = lurk()
        _vis, outs = wait_there(g, v)
        s = put_human(g, fang.SOLDIER, v.x + 1.0, v.y) if how == "touch" else put_human(g, fang.SOLDIER, v.x + 9.0, v.y)
        if how == "touch":
            s.x, s.y = v.x + 1.2, v.y
            s.job = ("hold", s.x, s.y)
        else:
            g.hurt(v, 1.0, s, ranged=True)
        at = (s.x, s.y)

        def still():
            s.x, s.y = at
            return outs
        assert go(g, 1.0, still) and outs == [("lurk", "touched")], how


def test_it_leaves_at_its_line_and_for_the_walk_home():
    g, v, w = lurk()
    _vis, outs = wait_there(g, v)
    v.hp = 0.45 * v.max
    assert go(g, 1.0, lambda: outs) and outs == [("lurk", "blood")]
    g, v, w = lurk()
    _vis, outs = wait_there(g, v)
    g.blow_home_s = lambda u, v, need: 1e9
    assert go(g, 1.0, lambda: outs) and outs == [("lurk", "home")]


def test_with_somebody_near_the_shadow_it_drops_the_body_and_leaves():
    g, v, w = lurk()
    vis, outs = wait_there(g, v)
    comes(g, v, w)
    s = put_human(g, fang.VILLAGER, w.x, w.y)
    a = math.atan2(w.y - v.y, w.x - v.x)
    s.x, s.y = v.x + 7.5 * math.cos(a), v.y + 7.5 * math.sin(a)
    s.job = ("hold", s.x, s.y)
    s.hp = s.max = 200
    see = g._feed_clear
    g._feed_clear = lambda b, humans: see(b, [*humans, s])  # wherever it stands, somebody the bot sees is near
    assert go(g, 30, lambda: outs), vis
    assert outs[0][1] in ("drag", "light") and not w.alive and not w.drained and w.uid in vis["dropped"]


def test_no_strike_on_a_crowd_a_soldier_or_past_the_aim():
    g, v, w = lurk()
    vis = g.visit_of(v)
    assert go(g, 30, lambda: vis["stage"] == "lurk")
    comes(g, v, w)
    humans = [w]
    g.aim_room = lambda u: False
    g._lurk_think(v, vis, humans)
    assert vis["stage"] == "lurk"
    del g.aim_room
    g.visit_affords = lambda u, threat: False
    g._lurk_think(v, vis, humans)
    assert vis["stage"] == "lurk"
    del g.visit_affords
    w.kind = fang.SOLDIER
    g._lurk_think(v, vis, humans)
    assert vis["stage"] == "lurk"
    w.kind = fang.VILLAGER
    g._lurk_think(v, vis, humans)
    assert vis["stage"] == "contact" and vis["prey"] == w.uid


def test_a_lurk_needs_a_clear_spot_a_clear_way_and_a_worker_seen_near():
    g, v, w = lurk()
    vis = g.visit_of(v)
    pick = g._lurk_pick(v, [w], vis)
    assert pick and pick["depth"] <= fl.LURK_LEG_M and pick["sum"] <= fl.LURK_RUN_M
    (x, y), (sx, sy) = pick["at"], pick["stand"]

    class Man:
        kind = fang.VILLAGER
    near, way = Man(), Man()
    near.x, near.y = x + 4.0, y
    way.x, way.y = sx + 6.0, sy
    for man in (near, way):
        got = g._lurk_pick(v, [man], vis)
        assert got is None or got["at"] != (x, y) or got["stand"] != (sx, sy)
    g.vshadows.spots = [(*s[:3], False) for s in g.vshadows.spots]  # none by a door or a broken gate
    assert g._lurk_pick(v, [], vis)["at"] == (x, y)
    g.bn(v)["passes"].clear()
    assert g._lurk_pick(v, [], vis) is None


# ------------------------------------------------------------------------- where people pass, and the ways in (tuning round 1)
def seen_fall(g, bid, seen=True):
    """A piece of the line is gone; the vampires saw it, or not."""
    g.destroy_building(bid)
    if seen:
        g.vrows.pop(bid)
        g.vknown.discard(bid)
        g.vknown_ver += 1
        g._vgate_dirty = True
    settle(g)


def seen_break(g, b, seen=True):
    b.broken = True
    g.nav.set_barred(b.bid, False)
    g.sab_ver += 1
    if seen:
        saw(g, V)
    settle(g)


def resurvey(g):
    g.visit_of(vampires(g)[0])
    g.lurk_tick()
    return survey(g)


@pytest.mark.parametrize("ago,kind", [(50.0, "lurk"), (61.0, "take")])
def test_a_lurk_comes_before_a_take_where_a_worker_passed_in_the_last_minute(ago, kind):  # round 1, test 1
    g, v, w = lurk()
    at = next(iter(g.bn(v)["passes"]))
    spot = next(s for s in g.vshadows.spots if s[:2] == at)
    assert spot[2][0][2] is None and not spot[3]  # outside the line: straight in
    g.bn(v)["passes"] = {at: g.t - ago}
    vis = g.visit_of(v)
    (x, y), (sx, sy) = at, spot[2][0][1]
    g._visit_prey = lambda u, humans, **k: {"uid": w.uid, "at": (w.x, w.y), "depth": 3.0, "stand": (sx, sy)}
    vis["deep"] = False
    g.units.pop(w.uid)  # gone home since
    g._goto = lambda u, *a, **k: None  # where it stands it decides
    assert go(g, 1.5, lambda: vis["kind"] is not None)
    assert vis["kind"] == kind and (kind == "take" or vis["at"] == at)


def test_after_a_lurk_that_came_to_nothing_a_take_comes_next():
    g, v, w = lurk()
    vis = g.visit_of(v)
    assert g.lurk_room(v, vis)
    vis["kind"] = "lurk"
    g._visit_give_up(v, vis, "walk")
    assert not g.lurk_room(v, vis)


def test_only_a_worker_it_sees_itself_within_6_m_of_a_spot_passed():
    g, v, w = lurk()
    st, (x, y) = g.bn(v), next(iter(g.bn(v)["passes"]))
    for d, live, kind, counts in ((6.0, True, fang.VILLAGER, True), (6.1, True, fang.VILLAGER, False),
                                  (6.0, False, fang.VILLAGER, False), (6.0, True, fang.SOLDIER, False)):
        st["passes"].clear()
        st["pass_t"], w.kind, w.x, w.y = -math.inf, kind, x + d - 1e-6, y
        g.knowledge(v.pid).live = {w.uid} if live else set()
        g.lurk_passers(v)
        assert ((x, y) in st["passes"]) is counts, (d, live, kind)
    # another bot of its side saw him: no use to this one
    o = vampires(g)[1]
    w.kind = fang.VILLAGER
    g.knowledge(o.pid).live = {w.uid}
    g.bn(o)["pass_t"] = -math.inf
    g.lurk_passers(o)
    assert (x, y) in g.bn(o)["passes"] and not st["passes"]


def test_who_passed_before_the_shadows_were_worked_out_counts_too():
    g, v, w = lurk()
    x, y = next(iter(g.bn(v)["passes"]))
    old = g.t - 20.0
    g.bn(v).update(passes={}, pass_of=None, pass_t=-math.inf, trail=[(old - 5.0, x + 5.9, y), (old, x, y - 5.9), (old + 9.0, x, y - 6.1)])
    g.knowledge(v.pid).live = set()
    g.lurk_passers(v)
    assert g.bn(v)["passes"][x, y] == old


@pytest.mark.parametrize("way", ["gate", "wall"])
def test_through_an_opening_it_saw_to_a_shadow_by_the_storehouse_door(way, monkeypatch):  # round 1, test 2
    def opened(seen):
        g = town(FIRE, n=6, shut=True)
        if way == "gate":
            seen_break(g, next(b for b in g.buildings.values() if b.kind == "gate" and b.cx > 100.0), seen)
        else:
            seen_fall(g, next(b.bid for b in g.buildings.values() if b.kind == "wall" and (b.cx, b.cy) == WALL), seen)
        v = vampires(g)[0]
        vis = g.visit_of(v)
        vis.update(stage="approach", contact=True, shown=True)
        resurvey(g)
        return g, v, vis
    walls = town(FIRE, n=6, shut=True)
    WALL = min(((b.cx, b.cy) for b in walls.buildings.values() if b.kind == "wall" and b.cx > 108.0), key=lambda p: abs(p[1] - 66.0))
    g, v, vis = opened(False)
    assert not any(via for s in g.vshadows.spots for _d, _s, via, _r in s[2]) and g._lurk_pick(v, [], vis) is None
    g, v, vis = opened(True)
    v.hp = 0.8 * v.max
    pick = g._lurk_pick(v, [], vis)
    assert pick["via"] and 13.0 < pick["sum"] <= fl.LURK_RUN_M == 27.0 and pick["sum"] <= pick["depth"] + 1e-6
    x, y = pick["at"]
    assert any(math.hypot(x - a, y - b) <= 8.0 for a, b in g._by_ways())
    light = g._lit_m(x, y, *pick["via"]) + g._lit_m(*pick["via"], *pick["stand"])
    assert abs(light - pick["sum"]) < 3.0  # what the blood pays for is what it walks through
    monkeypatch.setattr(fl, "LURK_RUN_M", min(w[0] for s in g.vshadows.spots if s[3] for w in s[2]) - 0.1)  # a metre too far
    g.vshadows.key = None
    resurvey(g)
    assert g._lurk_pick(v, [], vis) is None


def test_with_three_bows_near_it_does_not_go_in():
    g = town(FIRE, n=6, shut=True)
    seen_break(g, next(b for b in g.buildings.values() if b.kind == "gate" and b.cx > 100.0))
    v = vampires(g)[0]
    vis = g.visit_of(v)
    resurvey(g)
    v.hp = 0.8 * v.max
    assert g._lurk_pick(v, [], vis)
    g.bows_near = lambda u, x, y: 3
    assert g._lurk_pick(v, [], vis) is None


def test_it_breaks_first_the_gate_a_town_shadow_lies_near():  # round 1, test 3
    g = town(FIRE, n=6, shut=True)
    v = vampires(g)[0]
    gates = {b.bid: b for b in g.buildings.values() if b.kind == "gate"}
    resurvey(g)
    (east,) = g.vshadows.gates
    north = next(b for b in gates if b != east)
    assert g.vshadows.gates[east] <= 27.0
    v.x, v.y = g._walkable(gates[north].cx, gates[north].cy - 14.0)
    g._sight()
    vis = g.visit_of(v)
    vis.update(stage="approach", contact=True, shown=True)
    g.towers_ok = lambda *a, **k: True
    g.sab_ok = lambda *a, **k: True
    g.sab_room = lambda u, kind: kind == "gate"
    g._visit_entry = lambda u, x, y, *a, **k: (4.0, (x, y - 5.0))
    assert g._visit_sabotage(v, [], vis)["bid"] == east
    g.lurk_row = lambda: 0  # before the lurks' night
    assert g._visit_sabotage(v, [], vis)["bid"] == north
    del g.lurk_row
    g.sab_room = lambda u, kind: False  # tonight's limit is reached
    assert g._visit_sabotage(v, [], vis) is None


def test_every_lurk_is_logged_with_its_end():
    g, v, w = lurk()
    g.lurk_log.clear()
    wait_there(g, v)
    (row,) = g.lurk_log
    assert row["bot"] == v.uid and row["night"] == 3 and row["inside"] is False and row["end"] is None
    comes(g, v, w)
    assert go(g, 30, lambda: row["end"] is not None)
    assert row["kill"] is True and row["end"]


# ---------------------------------------------------------------------------------------------------- who knows what (38.3, 38.4)
def decisions(g, v, ticks):
    out = []
    for _ in range(ticks):
        g.step(0.05)
        vis = g.visit_of(v)
        out.append(repr((v.x, v.y, v.mx, v.my, v.prey, v.target, v.hp, {k: vis[k] for k in vis if k != "t"},
                         g.vshadows.spots, g.vshadows.shadows)))
    return out


@pytest.mark.parametrize("kind", ["torch", "tower"])
def test_a_light_or_building_its_side_never_saw_changes_nothing_it_does(kind):
    def run(hidden):
        g, v, w = lurk()
        if hidden:
            x, y = max(g.vshadows.spots, key=lambda s: math.hypot(s[0] - v.x, s[1] - v.y))[:2]  # another shadow
            assert math.hypot(x - v.x, y - v.y) > 30.0  # the light it stands in itself is no secret
            bid = g._new_bid() + 1
            hide_from_vampires(g, bid=bid)
            b = next(b for a, c in ((8, 0), (-8, 0), (0, 8), (0, -8), (8, 8), (-8, 8), (8, -8), (-8, -8))
                     if (b := g.place_building(kind, x + a, y + c, done=True)) is not None)
            assert b.bid == bid
        else:
            g._new_bid()
        return g, v, decisions(g, v, 160)
    g, v, a = run(False)
    h, _v, b = run(True)
    assert g.visit_of(v)["kind"] == "lurk" and len(h.buildings) == len(g.buildings) + 1
    assert a == b


@pytest.mark.parametrize("what", ["passer", "gate", "wall"])
def test_what_nobody_of_its_side_saw_changes_nothing_and_what_it_saw_does(what):  # round 1, test 8
    def run(happens, seen):
        g = town(FIRE if what != "passer" else WATCH, n=6 if what != "passer" else 3, shut=True)
        v = vampires(g)[0]
        g.visit_of(v).update(stage="approach", contact=True, shown=True, since=g.t)
        g.visit_hunger = g.recover_hunger = lambda u: 0.0
        g.bot_enchant = lambda *a: False
        g._visit_prey = g._visit_deep = g._visit_sabotage = lambda *a, **k: None
        spots = resurvey(g)
        if what == "passer":
            x, y = spots[0][:2]
            w = g._unit(fang.VILLAGER, H, *g._walkable(x + 5.5, y), fv.WORKER_HP, 3.0)
            w.job, w.ordered_t = ("hold", w.x, w.y), 1e9
            real = g.bot_live
            g.bot_live = lambda u: real(u) - {w.uid} | ({w.uid} if happens and seen else set())
            return [g.lurk_passers(v), dict(g.bn(v)["passes"]), g._lurk_pick(v, [], g.visit_of(v))]
        if happens and what == "gate":
            seen_break(g, next(b for b in g.buildings.values() if b.kind == "gate" and b.cx > 100.0), seen)
        elif happens:
            east = [b for b in g.buildings.values() if b.kind == "wall" and b.cx > 108.0]
            seen_fall(g, min(east, key=lambda b: abs(b.cy - 66.0)).bid, seen)
        spots = resurvey(g)
        return [spots, g.vshadows.gates, g._lurk_pick(v, [], g.visit_of(v))]
    plain = run(False, False)
    assert run(True, False) == plain and plain[-1] is None
    assert run(True, True) != plain


def test_human_bots_do_the_same_with_and_without_somebody_in_the_shadow():
    def run(hidden):
        g = town(humans="bots", skill="normal")
        del g.hero_bot, g.hero_bot_day
        x, y, *_ = survey(g)[0]
        men = [put_human(g, k, x + dx, y + 5.0) for dx, k in ((-3.0, fang.SOLDIER), (0.0, fang.VILLAGER), (3.0, fang.VILLAGER))]
        men[0].w = "bow"
        for i, u in enumerate(u for u in g.units.values() if u.kind == fang.HERO):
            u.x, u.y = g._walkable(x - 6.0 + 3 * i, y + 7.0)
        for i, v in enumerate(vampires(g)):
            v.x, v.y = (x, y) if hidden and i == 0 else g._walkable(g.play[0] + 4.0 + 3 * i, g.play[1] + 4.0)
            v.mx = v.my = 0.0
        g.vampire_bot = lambda u, dt: None
        out = []
        for _ in range(200):
            g.step(0.05)
            out.append(repr([(u.uid, u.x, u.y, u.a, u.state, u.target, u.job, u.hp) for u in g.units.values() if u.side == H]))
        return g, out
    g, plain = run(False)
    h, hidden = run(True)
    v = vampires(h)[0]
    assert h.torch_light(v.x, v.y) < T <= h.pool_light(v.x, v.y) and v.alive and v.hp > 0.9 * v.max
    assert plain == hidden


# ---------------------------------------------------------------------------------------------------- the bot's torch (38.6)
def by_day(plan=FIRE, humans="bots", skill="normal"):
    """That town at noon of day 2, plenty in stock, after a death by the storehouse the bots heard of."""
    g = town(plan, humans=humans, skill=skill, night=1)
    st = g.static()
    g.t = st["day_s"] + st["night_s"] + 0.3 * st["day_s"]
    g.step(0.0)
    g.res.update(wood=900, stone=900)
    hero = next(u for u in g.units.values() if u.kind == fang.HERO)
    store = g.storehouses()[0]
    hero.x, hero.y = store.door
    return g, hero, store


def fell(g, x, y, known=True):
    w = g._unit(fang.VILLAGER, H, x, y, 25, 3.0)
    if known:
        g._taken(w, g._human_pids())
    else:
        g.knowledge(g._human_pids()[0]).news[("missing", w.uid)] = g.t
    g.units.pop(w.uid)
    return w


def next_torch(g, hero, ticks=200):
    for _ in range(ticks):
        it = g.shadow_torch(hero)
        if it is not None:
            return it
        g.tick_no += 1
        g._light_tick()
    return None


def test_after_a_known_death_a_bots_torch_closes_most_of_the_largest_shadow_by_the_storehouse():
    g, hero, store = by_day()
    assert next_torch(g, hero) is None  # nobody died
    fell(g, *store.door)
    it = next_torch(g, hero)
    assert it is not None and it[:2] == ("place", "torch")
    cells = g._torch["cells"]
    assert len(cells) >= fl.LURK_M2 and all(math.hypot(x - store.door[0], y - store.door[1]) <= fl.TORCH_DOOR_M for x, y in cells)
    assert g.can_place("torch", it[2], it[3]) is None and g.lit_share(it[2], it[3], fv.LIGHT_R["torch"]) <= fv.LIT_CAP
    w = g._unit(fang.VILLAGER, H, *g._walkable(hero.x + 2.0, hero.y + 2.0), 25, 3.0)
    g.follow_act(hero, {"v": [w.uid]})
    assert g.plan_next(hero) == it and g.plan_do(hero, it)
    assert [t[:3] for t in g.shadow_torches] == [(2, it[2], it[3])]
    assert any(b.kind == "torch" and (b.cx, b.cy) == it[2:4] and b.owner == hero.pid for b in g.buildings.values())
    lights = [[x, y, r, 1] for x, y, r, _ in g.lights] + [[it[2], it[3], fv.LIGHT_R["torch"], 1]]
    g._light_all.set(lights, g.light_real()._bxs)
    for _ in range(20):
        g._light_tables.tick()
        g._light_all.step()
    shut = sum(g._light_all.at(x, y) >= T for x, y in cells)
    assert shut >= max(fl.LURK_M2, 0.5 * len(cells)), (shut, len(cells))


def test_one_a_day_two_a_match_and_a_new_death_for_each():
    g, hero, store = by_day()
    for day in (2, 3, 4):
        st = g.static()
        g.t = (day - 1) * (st["day_s"] + st["night_s"]) + 0.3 * st["day_s"]
        g.step(0.0)
        assert next_torch(g, hero, 60) is None  # the last death had its torch
        fell(g, *store.door)
        it = next_torch(g, hero)
        assert (it is not None) == (day < 4), day
        if it is not None:
            g.shadow_torch_placed(it)
            fell(g, *store.door)
            assert next_torch(g, hero) is None  # one a day
    assert len(g.shadow_torches) == 2


@pytest.mark.parametrize("case", ["missing", "outside the line", "night", "no spare stock", "a person", "no shadow"])
def test_no_torch_otherwise(case):
    g, hero, store = by_day(humans="player" if case == "a person" else "bots")
    x0, y0, _x1, _y1 = g.play
    fell(g, *((x0 + 5.0, y0 + 5.0) if case == "outside the line" else store.door), known=case != "missing")
    if case == "night":
        g.phase = "night"
    elif case == "no spare stock":
        g.res.update(wood=12)
    elif case == "no shadow":
        fl_min, fl.LURK_M2 = fl.LURK_M2, 999
    try:
        assert next_torch(g, hero) is None
    finally:
        if case == "no shadow":
            fl.LURK_M2 = fl_min


def test_no_torch_takes_the_walls_wood_before_the_first_dusk():
    g, hero, store = by_day()
    st = g.static()
    g.t = 0.3 * st["day_s"]
    g.step(0.0)
    assert (g.day, g.phase) == (1, "day")
    fell(g, *store.door)
    assert next_torch(g, hero) is None
    g.t += st["day_s"] + st["night_s"]
    g.step(0.0)
    assert g.day == 2 and next_torch(g, hero) is not None  # the same death, the next morning


def test_the_box_round_the_line_is_the_plans_and_changes_with_it():
    g, *_ = by_day()
    seen = set()
    g.town_lays[0] = {**g.town_lays[0], "line": g.town_lays[0]["line"][:5]}  # the three plans' own boxes are the same
    for plan in (FIRE, 0, 2, -1, FIRE):
        g.town_plan = plan
        feet = [g._plan_foot(p) for p in g.town_lays[plan]["line"]] if plan >= 0 else []
        x0, y0, x1, y1 = (pick(f[k] for f in feet) for k, pick in enumerate((min, min, max, max))) if feet else (0, 0, 0, 0)
        seen.add((x0, y0, x1, y1))
        if not feet:
            assert not g._inside_line(g.m["village"]["x"], g.m["village"]["y"])
        for x, y, inside in ((x0, y0, True), (x1, y1, True), (x0 - 0.1, y0, False), (x1, y1 + 0.1, False)):
            assert g._inside_line(x, y) == (inside and plan >= 0), plan
    assert len(seen) >= 3  # none, and at least two boxes that differ


# ---------------------------------------------------------------------------------------------------- cost (LS-R9)
def test_a_look_for_the_torch_is_cheap_with_17_known_deaths_outside_the_line():
    g, hero, _store = by_day()
    for i in range(17):
        fell(g, g.play[0] + 5.0 + i, g.play[1] + 5.0)
    assert len(g.taken_at) == 17 and g.shadow_torch(hero) is None
    ms = best_of(lambda: g.shadow_torch(hero), 30)
    print(f"a look for the torch {ms:.4f} ms")
    assert ms <= 0.05 * perf_scale()


def test_one_lurk_think_is_cheap():
    g, v, w = lurk(n=6)
    for i in range(40):
        a = 2 * math.pi * i / 40
        put_human(g, fang.VILLAGER, g.m["village"]["x"] + 11 * math.cos(a), g.m["village"]["y"] + 11 * math.sin(a))
    g._sight()
    g.perceive()
    vis = g.visit_of(v)
    humans = g._seen_humans(g.bot_live(v))
    g._sight()
    pick = best_of(lambda: g._lurk_pick(v, humans, vis), 30)
    assert go(g, 30, lambda: vis["stage"] == "lurk") or vis["kind"] is None
    vis.update(kind="lurk", at=(v.x, v.y), stage="lurk", t=g.t)
    g._visit_out = lambda *a, **k: None
    think = best_of(lambda: g._lurk_think(v, vis, humans), 30)
    print(f"a lurk look {pick:.3f} ms, a think in the shadow {think:.3f} ms; {len(g.vshadows.spots)} spots, {len(humans)} people")
    assert 0 < max(pick, think) <= 0.2 * perf_scale()
