"""Of Fire and Fang, what the bot vampires live on beside a person ("Numbers (VB4)", points 6 to 11, in
docs/arcade/of-fire-and-fang.md): the game at nightfall, the ways round the light, beasts before the blow, one blow at a wall."""
import math
import random
import time

import pytest

from arcade.games import fang, fang_maps, fang_nightgame as ng, fang_village, fang_visit as fvi
from arcade.games.fang_botnight import BOW_CODE
from arcade.tests import test_fang_repair as rp
from arcade.tests.test_fang_pair import H, V, run, village
from arcade.tests.timing import perf_scale


def herd(g, i, n):
    """Herd i has `n` hinds now."""
    for a in g.herds()[i]:
        a.alive = False
    return [g._herd_animal(i, fang.HIND) for _ in range(n)]


def dusk(vampires=1, person=True, skill="hard"):
    """The last second before nightfall of day 1, herds of 1, 0 and 3, everybody at the village."""
    g = fang.Game({"bot_skill": skill}, random.Random(2))
    if person:
        g.seat("h0", "P", H)
    for _ in range(3 if person else 4):
        g.add_bot(H)
    for _ in range(vampires):
        g.add_bot(V)
    g.begin()
    rp.clock(g, (fang_maps.DAY_S - 0.5) * g._f())
    vx, vy = rp.centre(g)
    for k, u in enumerate(u for u in g.units.values() if u.side == H):
        u.x, u.y = g._walkable(vx + k % 5, vy + k // 5)
    for i, n in enumerate((1, 0, 3)):
        herd(g, i, n)
    return g


def nightfall(g):
    assert not g.night()
    assert run(g, 2, g.night)
    return [g.herd_alive(i) for i in range(3)]


# ------------------------------------------------------------------------------------------- 6. the night's game
@pytest.mark.parametrize("vampires, person, want", [(1, True, [2, 0, 3]), (2, True, [3, 0, 3]), (1, False, [1, 0, 3])])
@pytest.mark.parametrize("skill", ["easy", "hard"])
def test_each_herd_with_a_deer_grows_to_one_more_than_the_vampires_at_nightfall(vampires, person, want, skill):
    assert nightfall(dusk(vampires, person, skill)) == want


def test_no_new_deer_where_a_person_sees_it_and_the_dens_keep_their_room():
    g = dusk()
    hd = g.m["herds"][0]
    hero = next(u for u in g.units.values() if u.side == H)
    hero.x, hero.y = g._walkable(hd["x"], hd["y"])
    g.sees = lambda a, t: a is hero
    g.unit_los = lambda a, t: True
    assert g._unseen_ground(0, [hero]) is None
    g.night_game()
    assert g.herd_alive(0) == 1
    g = dusk()
    g.MAX_WILD = g.creature_n + sum(n + fang_village.herd_regrowth(n) for n in (1, 0, 3))  # what lives now and its young at dawn
    g.night_game()
    assert g.herd_alive(0) == 1


# ------------------------------------------------------------------------------------------- 7. round the light
def behind(blood, night=2, at=60.0):
    """The bot east of the village, the only herd (2 hinds) in the dark west of it: (game, bot, hinds)."""
    g, v, _ = village(held=(), night=night, at=at)
    vx, vy = rp.centre(g)
    r = g.known_lit_r() + 10.0
    hx, hy = g._walkable(vx - r, vy)
    g.m = {**g.m, "herds": [{"x": hx, "y": hy, "r": 3.0}], "dens": []}
    g._herds = None
    hinds = [g._herd_animal(0, fang.HIND) for _ in range(2)]
    g.wants_batterer = lambda u: False
    g.visit_of(v).update(stage="done", contact=True)
    v.hp = blood * v.max
    return g, v, hinds


@pytest.mark.parametrize("blood", [0.35, 0.55, 0.75])
def test_a_hungry_bot_walks_round_the_light_to_a_herd_eats_one_and_leaves_one(blood):
    g, v, hinds = behind(blood)
    assert not g._dark_way(v.x, v.y, hinds[0].x, hinds[0].y)
    lit = []
    assert run(g, 90, lambda: any(h.drained for h in hinds), lambda: lit.append(v.lit))
    assert not any(lit)
    run(g, 40)
    assert sum(h.alive for h in hinds) == 1


def test_no_way_round_no_walk():
    g, v, hinds = behind(0.55)
    g._dark_way = lambda *a: False
    assert g.round_way(v, hinds[0].x, hinds[0].y) is None and not g.bot_seek(v, 0.55, 0.8)


def test_the_way_round_goes_by_the_lights_its_side_knows():
    g, v, hinds = behind(0.55)
    way = g.round_way(v, hinds[0].x, hinds[0].y)
    assert len(way) > 1
    b = g.place_building("torch", *g._walkable(*way[0]), done=True)
    if b is not None and b.bid not in g.vknown:
        assert g.round_way(v, hinds[0].x, hinds[0].y) == way


# ------------------------------------------------------------------------------------------- 7 to 9. dens, beasts before the blow
def alone(at=5.0, night=1, held=(), skill="hard"):
    """A fed bot at the start of a night, a bear and a boar at their dens: (game, bot)."""
    g, v, cs = village(skill, night, at=at, held=held)
    g.creatures_dawn()
    for c in g.units.values():
        if c.side == fang.WILD and c.alive and c.sub == "wolf":
            c.alive = False
    v.level = 3
    return g, v


def test_it_looks_for_a_den_at_second_10_without_a_contact():
    g, v = alone()
    run(g, 6)
    s = g.bn(v)["seek"]
    assert s is not None and s["kind"] == "den" and (1, v.uid) not in g.night_contacts
    assert g.m["dens"][s["i"]]["kind"] == s["sub"] in ("bear", "boar") and g.bn(v)["den"] is not None


def test_both_beasts_in_one_night_and_night_1_too_but_they_stay_with_it():
    g, v = alone()
    g.rng.random = lambda: 0.0  # every ritual holds
    hits = []
    g.on_beast_blow = lambda u: hits.append(u.sub)
    assert run(g, 140, lambda: len(g.batterers(v.pid)) == 2)
    assert {c.sub for c in g.batterers(v.pid)} == {"bear", "boar"}
    run(g, 30)
    assert hits == [] and g.pair_log == []


def test_an_empty_den_two_spots_of_8_s_then_the_other_den_and_each_once():
    g, v = alone()
    for c in g.units.values():
        if c.side == fang.WILD:
            c.alive = False
    stays = []

    def each():
        s = g.bn(v)["seek"]
        if s is not None and s["since"] is not None and (s["i"], s["since"]) not in stays:
            stays.append((s["i"], s["since"]))
    run(g, 130, each=each)
    dens = [i for i, _ in stays]
    assert len(dens) == 4 and dens[0] == dens[1] != dens[2] == dens[3]
    assert g.bn(v)["dens"] == set(dens) and not g.lunge_waits(v)  # nowhere left to look: no more waiting
    for i, t in stays[::2]:
        assert next(u for j, u in stays if j == i and u > t) - t >= ng.DEN_WAIT_S


def test_no_den_after_second_150_or_without_the_blood_to_call():
    g, v = alone(at=151.0)
    assert not g._wants_den(v, 1.0)
    g, v = alone()
    assert g._wants_den(v, 0.78) and not g._wants_den(v, 0.76)  # 162 of 210


def test_its_own_blow_waits_for_the_beasts_and_comes_by_second_155():
    g, v = alone(at=60.0)
    g._seek_next = lambda *a: None  # it never gets to a den
    entered = []
    assert run(g, 110, lambda: g.visit_of(v)["contact"], lambda: entered.append(g.night_t()) if g.on_visit(v) else None)
    assert entered[0] >= 125.0 and g.night_contacts[(1, v.uid)] <= 160.0


def test_the_pairs_blow_is_the_nights_contact_and_its_own_come_after():
    g, v, cs = village("hard", 2)
    kinds = []
    out = g._visit_stage
    g._visit_stage = lambda vis, stage: (kinds.append(vis["kind"]) if stage == "contact" else None, out(vis, stage))[1]
    assert run(g, 60, lambda: (2, v.uid) in g.night_contacts)
    assert g.pair is not None and g.pair["blow"] is not None and g.visit_of(v)["shown"]
    assert "lunge" not in kinds
    run(g, 100)
    assert not g.bn(v)["feints"]


def test_an_arrow_where_it_waits_sends_it_to_another_dark_spot():
    g, v, cs = village("hard", 2)
    assert run(g, 60, lambda: g.bn(v)["wait"] is not None)
    was = g.bn(v)["wait"]
    g.shot_waiting(v)
    assert g.bn(v)["wait"] is None
    spot = g._siege_wait(v, g.pair["bid"], way=False)
    assert spot is None or math.dist(spot, was) >= 8.0


def test_no_feint_while_its_blow_waits_nor_after_its_contact():
    g, v = alone(at=60.0)
    assert g.lunge_waits(v) and not g.may_feint(v)
    g.wants_batterer = lambda u: False
    assert g.may_feint(v)
    g.visit_of(v)["contact"] = True
    assert not g.may_feint(v)
    g.beside_person = lambda: False
    assert g.may_feint(v)


# ------------------------------------------------------------------------------------------- 10. one blow at a wall
def test_the_walls_line_equals_the_briefs_table():
    assert [ng.edge_volleys(d) for d in (0.0, 3.0, 8.0, 8.2, 12.0)] == [1, 1, 2, 3, 3]
    assert [round(210 * ng.edge_blood(3, 210, d), 1) for d in (8.0, 8.5)] == [73.5, 86.6]
    assert ng.edge_blood(0, 210, 0.0) == ng.WALL_BLOOD


def at_the_edge(hp, bows=3):
    """A bot of `hp` of 210 blood that is due for its blow at a closed ring, `bows` bows it saw in reach of every piece."""
    g, v, _ = village(night=1, held=(), at=75.0)
    g.wants_batterer = lambda u: False
    g.recover_hunger = g.visit_hunger = lambda u: 0.0
    v.hp = float(hp)
    vx, vy = rp.centre(g)
    for i in range(bows):
        g.knowledge(v.pid).seen[9000 + i] = {"kind": fang.SOLDIER, "c": BOW_CODE, "t": g.t + 1e6, "x": vx, "y": vy, "up": 1}
    return g, v


def test_at_80_one_blow_where_the_dark_is_nearest_and_out_again_and_the_next_after_a_breath():
    g, v = at_the_edge(80)
    assert v.max == 210
    blows, lit = [], []
    note = g.visit_blow
    g.visit_blow = lambda u, by: (blows.append(g.t) if by is v else None, note(u, by))[1]
    assert run(g, 60, lambda: g.visit_of(v)["contact"], lambda: lit.append(v.in_pool))
    vis = g.visit_of(v)
    sides = g._edge_sides(fvi.LUNGE_KINDS)
    assert vis["depth"] <= max(sides[0][0] + 6.0, fvi.LUNGE_MAX_M)
    assert run(g, 6, lambda: vis["stage"] != "out" and not v.in_pool, lambda: lit.append(v.in_pool))
    assert sum(lit) * 0.05 <= 5.2 and len(blows) == 1
    run(g, fvi.CALM_S - 6)
    assert len(blows) == 1


def test_at_70_none():
    g, v = at_the_edge(70)
    entered = []
    run(g, 60, each=lambda: entered.append(1) if g.visit_of(v)["stage"] == "contact" else None)
    assert not entered


# ------------------------------------------------------------------------------------------- the open gap goes first
def after_the_fall(blood):
    """Its beasts broke their piece and died of it; nobody it sees in the village: (game, bot, the gap)."""
    g, v, cs = village("hard", 2)
    assert run(g, 60, lambda: g.pair is not None and g.pair["down"] is not None)
    gap = g.pair["gap"]
    for c in cs:
        g.kill(c.uid)
    for u in g.units.values():
        if u.side == H:
            u.x, u.y = 5.0, 5.0
            u.job = ("hold", u.x, u.y)
    g.hero_bot = lambda u, dt: None
    v.hp = blood * v.max
    return g, v, gap


@pytest.mark.parametrize("blood, waits", [(0.77, True), (0.66, True), (0.55, False)])
def test_an_open_gap_goes_before_herds_and_dens(blood, waits):
    g, v, gap = after_the_fall(blood)
    assert g.wants_batterer(v) and g.bot_hunger(v) > 0.7  # as in Hard seed 4: 77% blood, both beasts dead
    if waits:
        run(g, 12)
        s = g.bn(v)["seek"]
        assert s is None and math.dist((v.x, v.y), gap) <= 16.0 and not v.lit
        run(g, 15)
        assert g.bn(v)["seek"] is None and math.dist((v.x, v.y), gap) <= 16.0
        g.vgaps.clear()  # its side saw it closed again
        run(g, 6)
        assert g.gap_waits(v, 0.77) is False and (g.bn(v)["seek"] is not None or v.prey is not None)
    else:
        assert not g.gap_waits(v, blood)


def test_a_gap_early_and_late_in_the_night_is_used_too():
    g, v, gap = after_the_fall(0.9)
    vis = g.visit_of(v)
    rp.clock(g, g.t - g.night_t() + 20.0)  # its visits wait until second 40 at a whole ring
    vis["stage"] = "wait"
    run(g, 1)
    assert vis["stage"] != "wait"
    need = g.home_need_s(v)
    rp.clock(g, g.t + g.left - need)  # as Hard seed 1: by the longest way home its visits were over at second 128
    vis.update(stage="approach", home_t=-math.inf)
    assert g.blow_home_s(v, vis, need) < need - 5.0
    g.vgaps.clear()
    vis["contact"] = True  # owner 2026-12-31: the same after its first blow, gap or not
    assert g.blow_home_s(v, vis, need) < need - 5.0


def test_it_goes_in_through_the_gap_for_somebody_it_sees_there():
    g, v, gap = after_the_fall(1.0)
    vx, vy = rp.centre(g)
    d = math.dist(gap, (vx, vy))
    w = g._unit(fang.VILLAGER, H, *g._walkable(gap[0] + 3 * (vx - gap[0]) / d, gap[1] + 3 * (vy - gap[1]) / d), 25, 3.0)
    w.job = ("hold", w.x, w.y)
    assert run(g, 45, lambda: not w.alive)
    assert (2, v.uid) in g.night_contacts


def test_all_bot_villages_keep_the_old_line_and_the_old_claws():
    g, v, _ = village(person=False, held=())
    assert not g.beside_person() and g.blow_need(v, 3, 8.0) == fvi.lunge_blood(3, v.max, 8.0)
    assert not g.lunge_waits(v) and g.beast_by_s() == 120.0 and g.may_feint(v)


# ------------------------------------------------------------------------------------------- the two old faults
def test_a_roaming_animal_at_a_rock_takes_another_way():
    g, v = alone()
    c = next(c for c in g.units.values() if c.alive and c.sub == "boar")
    c.wait, c.goal = 0.0, (c.x + 5.0, c.y)
    at, first = (c.x, c.y), c.goal
    for _ in range(int((ng.STUCK_S + 0.3) * 20)):
        g.t += 0.05
        c.x, c.y = at  # it gets nowhere
        g._wander(c, 0.05)
    assert c.goal != first
    g.beside_person = lambda: False
    c.wait, c.goal = 0.0, first
    for _ in range(200):
        g.t += 0.05
        g._wander(c, 0.05)
    assert c.goal == first  # an all-bot match: as built


def test_the_way_home_goes_on_along_the_maps_edge():
    g, v, _ = village(held=(), at=100.0)
    vx, vy = rp.centre(g)
    x0, y0, x1, y1 = g.m["play"]
    g._klit_r = g.known_lit_r()
    g.known_lit_r = lambda: vy - y0 + 4.0  # the ring round the light is cut by the edge
    v.nest = (vx, y1 - 5.0, 0)
    g._dark_way = lambda ax, ay, bx, by: math.hypot((ax + bx) / 2 - vx, (ay + by) / 2 - vy) > (vy - y0) * 0.8
    v.x, v.y = g._walkable(vx + 3.0, y0 + 2)
    x, y, _d = g._home_way(v, *v.nest[:2])
    assert math.hypot(x - v.x, y - v.y) > 2.0


# ------------------------------------------------------------------------------------------- cost
def test_a_search_costs_no_think_more_than_its_slot():
    """One side of a building, or one den's spots or way, a think: 0.3 ms on the Mac."""
    worst = {}
    for _ in range(5):
        g, v = at_the_edge(200)
        vis, k = g.visit_of(v), 0
        while k < 40:
            t = time.perf_counter()
            over, _p = g.edge_blow(v, [], vis, False)
            worst.setdefault(("edge", k), []).append(1000 * (time.perf_counter() - t))
            k += 1
            if over:
                break
        g, v = alone()
        st = g.bn(v)
        for k in range(6):
            st["seek_t"] = -math.inf
            t = time.perf_counter()
            g._seek_next(v, st, 1.0, 0.8)
            worst.setdefault(("seek", k), []).append(1000 * (time.perf_counter() - t))
    ms = {k: min(w) for k, w in worst.items()}
    print("\nsearches, one think each:", {k: round(x, 3) for k, x in sorted(ms.items(), key=lambda e: -e[1])[:6]}, "ms")
    assert max(ms.values()) <= 0.3 * perf_scale()
