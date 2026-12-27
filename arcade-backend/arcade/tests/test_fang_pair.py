"""Of Fire and Fang, "Two beasts at one wall" ("Numbers (VB4)" in docs/arcade/of-fire-and-fang.md): Done means 1 to 7 as set-up
states. The count of 8 and 9 is run by hand."""
import functools
import math
import random
import time

import pytest

from arcade.games import fang, fang_bots as fb, fang_light, fang_maps, fang_nightgame as ng, fang_pair as fp, fang_visit as fvi
from arcade.games.fang_creatures import SPECIES
from arcade.tests import test_fang_repair as rp
from arcade.tests.test_no_takeover import close_line
from arcade.tests.timing import perf_scale

H, V = fang.HUMANS, fang.VAMPIRES
CYCLE = fang_maps.DAY_S + fang_maps.NIGHT_S


def village(skill="hard", night=2, at=45.0, held=("bear", "boar"), bows=0, vampires=1, person=True, seat_v=False, closed=True):
    """An idle person and three hero bots behind the closed plan line, `at` s into the night, a vampire bot in the dark east of
    it with the beasts it holds beside it, `bows` archers in towers within reach of every piece. No wild animals."""
    g = fang.Game({"bot_skill": skill}, random.Random(1))
    if person:
        g.seat("h0", "P", H)
    for _ in range(3 if person else 4):
        g.add_bot(H)
    if seat_v:
        g.seat("v0", "Q", V)
    for _ in range(vampires - seat_v):
        g.add_bot(V)
    g.begin()
    for u in g.units.values():
        if u.side == fang.WILD:
            u.alive = False
    g.town_round = None
    g.switch_plan(0)
    f = g._f()
    rp.clock(g, ((night - 1) * CYCLE + fang_maps.DAY_S + at) * f)
    assert g.night() and g.day == night
    if closed:
        close_line(g)
    vx, vy = rp.centre(g)
    for k in range(bows):
        s = g._unit(fang.SOLDIER, H, vx + 1.0 + k, vy, 40, 3.0)
        s.w = "bow"
        s.job = ("hold", s.x, s.y)
    know(g)
    v = next(u for u in g.units.values() if u.kind == fang.VAMPIRE)
    r = g.known_lit_r() + 8.0
    v.x, v.y = g._walkable(vx + r, vy)
    v.hp = v.max
    return g, v, [hold(g, v, s, i) for i, s in enumerate(held)]


def hold(g, v, sub, i=0):
    return g.spawn(fang.CREATURE, V, *g._walkable(v.x + 2.0 + i, v.y), owner=v.pid, sub=sub)


def know(g):
    g._side_sees_buildings(V, force=True)
    g._gates_known()
    g._side_sees_buildings(H, force=True)


def run(g, s, until=lambda: False, each=lambda: None):
    end = g.t + s * g._f()
    while g.t < end and g.result is None and not until():  # (a match that ended stands still)
        g.step(0.05)
        each()
    return until()


def blows(g):
    """[(species, building kind, night)] of every blow a creature lands on a wall or gate from now on."""
    out, was = [], g.on_beast_blow
    g.on_beast_blow = lambda u: (out.append((u.sub, g.phase, g.day)), was(u))[1]
    return out


def sent(g, c=None, s=60):
    assert run(g, s, lambda: g.pair is not None and g.pair["sent"] is not None)
    return g.pair


# ------------------------------------------------------------------------------------------- 1. keeping them
@pytest.mark.parametrize("skill", ["normal", "hard"])
@pytest.mark.parametrize("night", [1, 2, 3])
def test_a_lone_beast_stays_with_its_vampire_at_night(skill, night):
    g, v, (c,) = village(skill, night, held=("bear",))
    hits = blows(g)
    run(g, 60)
    assert hits == [] and g.pair_log == [] and c.alive


@pytest.mark.parametrize("skill, night, goes", [("hard", 1, False), ("hard", 2, True), ("normal", 2, False), ("normal", 3, True), ("easy", 4, None)])
def test_two_go_from_the_skills_first_night_on(skill, night, goes):
    g, v, cs = village(skill, night)
    hits = blows(g)
    run(g, 45)
    assert g.pairs() is (goes is not None)
    if goes:
        assert {h[0] for h in hits} == {"bear", "boar"} and g.pair_day == night
    else:
        assert hits == [] and g.pair_log == []


@pytest.mark.parametrize("held", [("bear",), ("bear", "boar"), ("bear", "boar", "boar")])
def test_by_day_none_goes_at_a_wall_beside_a_person_however_many(held):
    g, v, cs = village(held=held)
    rp.clock(g, (CYCLE + 60) * g._f())
    v.x, v.y = v.nest[:2]
    for i, c in enumerate(cs):
        c.x, c.y = g._walkable(v.x + 15 + i, v.y)
    hits = blows(g)
    run(g, 40)
    assert g.phase == "day" and hits == [] and all(c.target is None for c in cs)
    assert all(math.dist((c.x, c.y), v.nest[:2]) <= 12.5 for c in cs)  # by the nest


def test_in_an_all_bot_village_two_still_go_by_day_and_one_still_sieges_at_night():
    g, v, cs = village(person=False)
    rp.clock(g, (CYCLE + 60) * g._f())
    assert not g.pairs() and not any(g.rest_lone_batterer(c, v) for c in cs)
    g, v, (c,) = village(person=False, held=("bear",))
    hits = blows(g)
    run(g, 60)
    assert hits and g.pair is None and g.pair_log == []


def test_one_pair_a_night_and_the_next_night_again():
    g, v, cs = village()
    p = sent(g)
    assert run(g, 60, lambda: g.pair is None)
    for c in cs:
        c.alive = False
    more = [hold(g, v, s, i) for i, s in enumerate(("bear", "boar"))]
    v.x, v.y = g._walkable(rp.centre(g)[0] + g.known_lit_r() + 8.0, rp.centre(g)[1])
    run(g, 40)
    assert g.pair_log == [p] and all(c.alive for c in more)


def test_two_bots_beasts_form_one_pair():
    g, v, (bear,) = village(vampires=2, held=("bear",))
    w = next(u for u in g.units.values() if u.kind == fang.VAMPIRE and u is not v)
    w.x, w.y = g._walkable(v.x + 6, v.y + 6)
    boar = hold(g, w, "boar")
    assert set(sent(g)["uids"]) == {bear.uid, boar.uid} and g.pair["pids"] == {v.pid, w.pid}


# ------------------------------------------------------------------------------------------- 2. the second one
def wild(g, v, sub, d, a=0.0):
    c = g.spawn(fang.CREATURE, fang.WILD, *g._walkable(v.x + d * math.cos(a), v.y + d * math.sin(a)), sub=sub)
    c.home = (c.x, c.y, 0.5)
    return c


def called(g, v, live):
    """Whom the bot starts its ritual on, or walks to."""
    v.path, v.dest = [], None
    got = []
    g.start_ritual = lambda u, uid=None: got.append(uid) or True
    if not g.bot_enchant(v, {c.uid for c in live}, 1.0):
        return None
    return got[0] if got else min(live, key=lambda c: math.dist((c.x, c.y), v.dest)).uid


def test_with_one_held_the_other_beast_comes_before_a_nearer_wolf_and_neither_after_150_s():
    g, v, (boar,) = village(held=("boar",), at=60.0)
    g.night_contacts[(g.day, v.uid)] = 50.0
    v.level = 3
    g.visit_of(v)["contact"] = True
    wolf, bear = wild(g, v, "wolf", 3.0, 0.5), wild(g, v, "bear", 9.0, -0.5)
    assert g.creature_cap(v) >= 3 and called(g, v, [wolf, bear]) == bear.uid
    v.hp = SPECIES["bear"]["cost"] + (fb.FIGHT_BACK_BLOOD - 0.02) * v.max
    assert called(g, v, [bear]) is None  # not the blood for it
    v.hp = v.max
    rp.clock(g, g.t + 85 * g._f())
    assert called(g, v, [bear]) == bear.uid
    rp.clock(g, g.t + 10 * g._f())
    assert g.night_t() > ng.BEAST_BY_S * g._f() and called(g, v, [bear]) is None


@pytest.mark.parametrize("held, cap, room", [((), 2, False), ((), 3, True), (("bear",), 2, False), (("bear",), 3, True),
                                             (("bear", "boar"), 3, True), (("bear", "boar"), 2, False)])
def test_a_wolf_only_takes_a_slot_that_is_left_over_and_never_the_blood_for_the_second_beast(held, cap, room):
    for at in (60.0, 155.0):  # a bear or boar is called until second 150: before that no wolf while one is missing
        g, v, cs = village(held=held, at=at)
        v.level = 3
        g.creature_cap = lambda u: cap
        g.visit_of(v)["contact"] = True
        got = called(g, v, [wild(g, v, "wolf", 3.0)]) is not None
        assert got is (room and (at > 150 or len(held) == 2))


# ------------------------------------------------------------------------------------------- 3. at the wall
def at_the_wall(subs, bows=3, stone=False, vampire=False):
    """These beasts in the dark spot before a piece with `bows` tower archers in reach, sent by hand: (game, beasts, piece)."""
    g, v, cs = village(held=("bear", "boar"))
    if not vampire:
        g.pair_start = lambda: True  # the two alone, as at second 150
        g.hero_bot = lambda u, dt: None
        g.hurt = lambda *a, **k: None  # only the brief's bows
    p = sent(g)
    b = g.buildings[p["bid"]]
    if stone:
        g._apply_upgrade(b)
        know(g)
    vx, vy = rp.centre(g)
    d = math.hypot(b.cx - vx, b.cy - vy)
    for k in range(bows):  # posted 10 m inside, 8 m up
        s = g._unit(fang.SOLDIER, H, b.cx + (vx - b.cx) * 10 / d + k, b.cy + (vy - b.cy) * 10 / d, 40, 3.0)
        s.w, s.post = "bow", 9000 + k
    for c in cs:
        if c.sub not in subs:
            c.alive = False
    g.hit_all = True
    return g, [c for c in cs if c.alive], b


def shot_by(g, cs, b, bows, dps=3.6):
    """The brief's bows: 3.6 a second each on one of them at a time, the first to come first, from 2 s before its blow on."""
    t0 = [None]

    def each():
        t0[0] = t0[0] or (g.t if any(c.target == ("b", b.bid) for c in cs) else None)
        c = next((c for c in cs if c.alive), None)
        if t0[0] is not None and c is not None and b.bid in g.buildings:
            c.hp -= bows * dps * 0.05 / g._f()
            if c.hp <= 0:
                g.kill(c.uid)
    return each


@pytest.mark.parametrize("subs, bows, stone, falls", [(("bear", "boar"), 3, False, True), (("bear", "boar"), 3, True, False),
                                                      (("bear",), 3, False, False), (("boar",), 3, False, False)])
def test_the_pair_breaks_a_wooden_piece_under_three_bows_a_stone_one_or_a_lone_beast_doesnt(subs, bows, stone, falls):
    g, cs, b = at_the_wall(subs, bows=0, stone=stone)
    for c in cs:
        c.hp -= 2 * bows * 3.6 if c is cs[0] else 0  # the 2 s before its first blow
    t, each = [], shot_by(g, cs, b, bows)

    def tick():
        each()
        if not t and g.pair is not None and g.pair["blow"] is not None:
            t.append(g.t)
    gone = run(g, 80, lambda: b.bid not in g.buildings or not any(c.alive for c in cs), tick) and b.bid not in g.buildings
    assert gone is falls
    if falls:
        assert 12 <= (g.t - t[0]) / g._f() <= 20 and any(c.alive for c in cs)


def test_the_bear_goes_first_and_the_boar_leaves_the_dark_at_its_first_blow():
    g, v, (bear, boar) = village()
    p = sent(g)
    dark = g.light_known().pool
    assert dark(*p["spot"]) < g.T_DETECT and dark(boar.x, boar.y) < g.T_DETECT
    assert run(g, 20, lambda: p["blow"] is not None, lambda: p["blow"] is not None or dark(boar.x, boar.y) < g.T_DETECT or pytest.fail("left early"))
    assert math.dist((boar.x, boar.y), p["edge"][1]) <= 2.0  # it came to the dark's edge meanwhile
    assert bear.target == ("b", p["bid"])
    assert run(g, 10, lambda: boar.target == ("b", p["bid"]))


def test_the_vampire_waits_in_the_dark_by_the_piece_and_sends_no_beast_into_the_light_on_the_way():
    g, v, cs = village()
    lit = []
    each = lambda: lit.extend(c.sub for c in cs if g.pair is not None and g.pair["sent"] is None  # noqa: E731
                              and g.light_known().pool(c.x, c.y) >= g.T_DETECT)
    assert run(g, 60, lambda: g.pair is not None and g.pair["sent"] is not None, each) and lit == []


# ------------------------------------------------------------------------------------------- no stuck states
def test_one_dies_before_they_are_sent_the_other_goes_back_and_a_new_pair_can_go():
    g, v, (bear, boar) = village()
    assert run(g, 30, lambda: g.pair is not None)
    hits = blows(g)
    g.kill(bear.uid)
    run(g, 5)
    assert g.pair is None and g.pair_log[0]["off"] == "lost one" and boar.target is None and g.pair_day == 0
    run(g, 20)
    assert hits == []
    hold(g, v, "bear", 1)
    assert run(g, 60, lambda: g.pair is not None and g.pair["sent"] is not None) and len(g.pair_log) == 2


@pytest.mark.parametrize("dead", [0, 1])
@pytest.mark.parametrize("blow", [False, True])
def test_one_dies_once_they_are_sent_the_other_goes_on(dead, blow):
    g, v, cs = village()
    p = sent(g)
    if blow:
        run(g, 20, lambda: p["blow"] is not None)
    g.kill(cs[dead].uid)
    assert run(g, 40, lambda: cs[1 - dead].target == ("b", p["bid"]))


def test_one_that_cant_get_there_calls_the_pair_off():
    g, v, (bear, boar) = village()
    assert run(g, 30, lambda: g.pair is not None)
    held_at = (boar.x, boar.y)

    def pin():
        boar.x, boar.y = held_at
    assert run(g, 120, lambda: g.pair is None, pin)
    assert g.pair_log[0]["off"] == "not there in time" and g.pair_next > g.t and bear.target is None


def test_no_way_to_the_wall_or_nobody_in_reach_of_it_and_they_come_back():
    g, v, cs = village()
    p = sent(g)

    def pin():
        for c in cs:
            if c.target is None and g.pair is not None and g.pair_of(c) and g.pair_of(c)["stage"] == "wall":
                c.x, c.y = p["spot"]
    assert run(g, 90, lambda: g.pair is None, pin) and p["blow"] is None and all(c.target is None for c in cs)


def test_dawn_ends_it_wherever_they_are():
    for stage in ("gather", "wall", "in"):
        g, v, cs = village()
        assert run(g, 80, lambda: g.pair is not None and any(m["stage"] == stage for m in g.pair["of"].values()))
        hits = blows(g)
        end = 2 * CYCLE * g._f()
        rp.clock(g, end - 0.05)
        g.phase = "night"
        g.step(0.1)
        assert g.phase == "dawn" and g.pair is None and all(not isinstance(c.target, tuple) for c in cs)  # (people beside them they still fight)
        run(g, 20)
        assert hits == []


def test_a_piece_that_fell_before_they_came_lets_them_in():
    g, v, cs = village()
    p = sent(g)
    g.destroy_building(p["bid"])
    assert run(g, 20, lambda: any(m["stage"] == "in" for m in g.pair["of"].values()))
    assert p["blow"] is None


def test_a_gate_whose_bar_is_broken_is_open_for_them():
    g, v, cs = village()
    gate = next(b for b in g.buildings.values() if b.kind == "gate")
    g._pair_piece = lambda u, but=(): gate.bid
    p = sent(g)
    assert p["bid"] == gate.bid
    gate.broken = True
    g.nav.set_barred(gate.bid, False)
    know(g)
    assert run(g, 20, lambda: any(m["stage"] == "in" for m in g.pair["of"].values()))
    assert run(g, 10, lambda: any(math.dist((c.x, c.y), (gate.cx, gate.cy)) <= 1.5 for c in cs))


def test_a_piece_mended_meanwhile_is_struck_on():
    g, v, cs = village()
    p = sent(g)
    b = g.buildings[p["bid"]]
    assert run(g, 40, lambda: b.hp < 150)
    b.hp = b.max
    assert run(g, 40, lambda: b.bid not in g.buildings)


def test_closed_in_by_a_new_piece_they_break_out_and_are_free():
    g, v, cs = village()
    p = sent(g)
    b = g.buildings[p["bid"]]
    row = (b.kind, b.cx, b.cy, 0 if b.x1 - b.x0 > b.y1 - b.y0 else 1)
    assert run(g, 60, lambda: g.pair is not None and all(m["stage"] in ("in", "back") for m in g.pair["of"].values()))
    vx, vy = rp.centre(g)
    g.hero_bot = lambda u, dt: None
    for u in g.units.values():
        if u.side == H:
            u.x, u.y = 5.0, 5.0
    for c in cs:
        c.x, c.y = g._walkable(vx, vy)
    g.night_kills[g.day] = g.aim_tonight()  # enough for tonight: only then they turn back
    assert g.place_building(*row[:3], f=row[3], done=True) is not None
    know(g)
    assert run(g, 120, lambda: g.pair is None) and all(math.dist((c.x, c.y), (vx, vy)) > 14 for c in cs)


# ------------------------------------------------------------------------------------------- 4. inside
def inside(at=((6.0, 0.0),), kills=0, skill="hard"):
    """The pair just through its piece, everybody else far off, workers at these (metres in from the gap, metres aside)."""
    g, v, cs = village(skill)
    p = sent(g)
    assert run(g, 60, lambda: g.pair is not None and any(m["stage"] == "in" for m in g.pair["of"].values()))
    vx, vy = rp.centre(g)
    for u in g.units.values():
        if u.side == H:
            u.x, u.y = 5.0, 5.0
            u.job = ("hold", u.x, u.y)
    gx, gy = p["gap"]
    d = math.hypot(vx - gx, vy - gy)
    ex, ey = (vx - gx) / d, (vy - gy) / d
    ws = []
    for a, b in at:
        w = g._unit(fang.VILLAGER, H, *g._walkable(gx + ex * a - ey * b, gy + ey * a + ex * b), 40, 3.0)
        w.job = ("hold", w.x, w.y)
        ws.append(w)
    g.hero_bot = lambda u, dt: None
    g.night_kills[g.day] = kills
    g._sight()
    return g, v, cs, ws


def test_inside_they_strike_people_in_a_group_the_nearest_first_and_each_kill_counts():
    g, v, cs, ws = inside(((5.0, 0.0), (6.5, 1.0), (7.0, -1.0)))
    got = set()
    for c in cs:
        c.x, c.y = g.pair["gap"]
    for c in cs:
        m, see = g.pair_of(c), [w for w in ws if g._pair_sees(c, w)]
        m["stage"] = "in"
        g._pair_look(c, m)
        got.add(m["prey"])
        assert m["prey"] == (min(see, key=lambda w: math.dist((w.x, w.y), (c.x, c.y))).uid if see else None)
    assert got != {None}
    assert run(g, 40, lambda: g.night_kills[g.day] == 3) and not any(w.alive for w in ws)
    assert g.night_kills[g.day] == g.aim_tonight() == 3


def test_nobody_in_sight_they_go_where_the_bot_last_saw_somebody_then_to_the_middle_and_strike_whom_they_find():  # item 15
    g, v, cs, ws = inside(())
    vx, vy = rp.centre(g)
    gx, gy = g.pair["gap"]
    d = math.hypot(vx - gx, vy - gy)
    at = g._walkable(gx + 12 * (vx - gx) / d - 6 * (vy - gy) / d, gy + 12 * (vy - gy) / d + 6 * (vx - gx) / d)
    seen = g.knowledge(v.pid).seen
    seen.clear()
    seen[9001] = {"kind": fang.VILLAGER, "t": g.t - 300.0, "x": at[0], "y": at[1], "c": 0}
    beasts, near = [c for c in cs if c.alive], {}

    def each():
        for c in beasts:
            for name, q in (("seen", at), ("middle", (vx, vy))):
                if math.dist((c.x, c.y), q) <= 2.5:
                    near.setdefault((c.uid, name), g.t)
    assert run(g, 25, lambda: len(near) == 2 * len(beasts), each)
    assert all(near[c.uid, "seen"] < near[c.uid, "middle"] for c in beasts)
    assert g.pair is not None  # they don't turn back with the aim open
    w = g._unit(fang.VILLAGER, H, *g._walkable(vx + 9.0, vy), 30, 3.0)
    w.job = ("hold", w.x, w.y)
    assert run(g, 30, lambda: not w.alive)


def test_with_the_aim_met_nobody_new_and_never_one_too_many():
    g, v, cs, ws = inside(((4.0, 0.0), (4.5, 1.0), (4.5, -1.0)), kills=2)
    assert run(g, 40, lambda: g.pair is None)
    assert sum(not w.alive for w in ws) == 1 and g.night_kills[g.day] == g.aim_tonight()


def test_the_aim_met_before_they_are_called_keeps_them():
    g, v, cs = village()
    g.night_kills[g.day] = g.aim_tonight()
    run(g, 30)
    assert g.pair_log == []


# ------------------------------------------------------------------------------------------- 5. the gap
def gap_state(seen=True):
    g, v, _ = village(held=())
    vx, vy = rp.centre(g)
    b = max((b for b in g.buildings.values() if b.kind == "wall"), key=lambda b: b.cx)
    g.destroy_building(b.bid)
    if seen:
        g.gap_seen(g.vrows.pop(b.bid)[0])
        g.vknown = set(g.vrows)
        g.vknown_ver += 1
    w = g._unit(fang.VILLAGER, H, *g._walkable(b.cx - 5.0, b.cy), 40, 3.0)
    return g, v, w, b


def test_a_fallen_piece_its_side_saw_is_a_way_in_like_a_broken_gate():
    g, v, w, b = gap_state()
    depth, stand, via = g._gate_entry(v, w.x, w.y, 40.0)
    leg = math.hypot(b.cx - w.x, b.cy - w.y)
    assert via == (b.cx, b.cy) and depth >= leg  # the walked way
    assert g._gate_entry(v, w.x, w.y, leg - 0.1) is None
    g._visit_entry_was, g._visit_entry = g._visit_entry, lambda u, x, y, *a, **k: (
        g._visit_entry_was(u, x, y, *a, **k) if (x, y) == (b.cx, b.cy) else None)
    g.bot_live = lambda u: {w.uid}
    g._reach = lambda kind, wound: 40.0
    w.hp = 8.0
    g.deep_affords = lambda *a: True
    assert g._visit_deep(v, [w])["via"] == (b.cx, b.cy)
    del g.deep_affords
    g.bows_near = lambda u, x, y: 13
    assert g._visit_deep(v, [w]) is None  # a bow too many: the same sums


def test_a_gap_nobody_saw_or_seen_closed_again_is_none():
    g, v, w, b = gap_state(seen=False)
    assert g._gate_entry(v, w.x, w.y, 40.0) is None and not g.vgaps
    g, v, w, b = gap_state()
    n = g.place_building("wall", b.cx, b.cy, f=1 if b.y1 - b.y0 > b.x1 - b.x0 else 0, done=True)
    if n.bid in g.vrows:
        del g.vrows[n.bid]
        g.vknown_ver += 1
    assert g._gate_entry(v, w.x, w.y, 40.0) is not None  # nobody saw it closed yet
    know(g)
    assert g._gate_entry(v, w.x, w.y, 40.0) is None and not g.vgaps


def test_the_side_learns_of_a_gap_only_by_sight():
    g, v, _ = village(held=())
    b = max((b for b in g.buildings.values() if b.kind == "wall"), key=lambda b: b.cx)
    v.x, v.y = 10.0, 10.0
    g._sight()
    g.destroy_building(b.bid)
    g._side_sees_buildings(V)
    assert not g.vgaps
    v.x, v.y = b.cx + 6, b.cy
    g._sight()
    g._side_sees_buildings(V)
    assert list(g.known_gaps()) == [(b.cx, b.cy)]
    g.bots.add("h0")
    assert list(g.known_gaps()) == []  # an all-bot village: as built


# ------------------------------------------------------------------------------------------- 6. what it knows, whose it is
def test_the_pair_is_the_same_whatever_happens_out_of_the_covens_sight():
    """A wall mended, an archer and a worker nobody of its side has seen: the same piece, spot and ways."""
    def calls(change):
        g, v, cs = village()
        change(g)
        run(g, 3, lambda: g.pair is not None)
        p = g.pair
        return p["bid"], p["spot"], [m["way"] for m in p["of"].values()]

    def unseen(g):
        first = calls(lambda g: None)[0]
        b = g.buildings[first]
        b.hp, b.stone = 900, True
        s = g._unit(fang.SOLDIER, H, 6.0, 6.0, 40, 3.0)
        s.w = "bow"
    assert calls(lambda g: None) == calls(unseen)


def test_inside_a_beast_goes_only_for_somebody_it_sees():
    """A person nobody of its side ever saw changes nothing on its way until it sees him."""
    def way(there):
        g, v, cs, ws = inside(((9.0, 3.0),))
        g.knowledge(v.pid).seen.clear()
        if not there:
            for w in ws:
                g.units.pop(w.uid)
        g.sees = lambda a, t: False
        g._sight()
        out = []
        run(g, 6, each=lambda: out.append([(c.x, c.y, g.pair_of(c) and g.pair_of(c)["prey"]) for c in cs]))
        return out
    assert way(True) == way(False)


def rows(g, s):
    out = []
    run(g, s, each=lambda: out.append([(u.uid, u.x, u.y, u.hp, u.target if u.pid == "v0" else None) for u in g.units.values()
                                       if u.pid == "v0" or u.kind == fang.CREATURE and u.pid == "v0"]))
    return out


def test_a_persons_vampire_and_beasts_are_never_called(monkeypatch):
    def play(on):
        g, v, _ = village(seat_v=True, held=())
        me = g.units[g.by_pid["v0"]]
        me.x, me.y = v.x, v.y
        cs = [hold(g, me, s, i) for i, s in enumerate(("bear", "boar"))]
        if not on:
            g.pairs = lambda: False
        r = rows(g, 40)
        assert g.pair_log == [] and all(c.pid == "v0" for c in cs)
        return r
    assert play(True) == play(False)


def test_a_seat_a_person_takes_over_ends_the_pair():
    g, v, cs = village()
    sent(g)
    g.bots.discard(v.pid)
    g.step(0.05)
    assert g.pair is None or not g.pair["of"]


# ------------------------------------------------------------------------------------------- the dawn line
@pytest.mark.parametrize("saw, stone, line", [
    ((True, True), False, "A bear and a boar broke the {} wall. Stone holds it."),
    ((True, True), True, "A bear and a boar broke the {} wall."), ((True, False), False, None), ((False, False), False, None)])
def test_the_dawn_line_names_both_only_if_a_human_saw_both_at_it(saw, stone, line):
    g, v, cs = village()
    p = sent(g)
    b = g.buildings[p["bid"]]
    b.stone = stone
    for c, s in zip(cs, saw):
        g.seen[H] = {c.uid} if s else set()
        g.pair_blow(c)
    g.nsum["broke"] = []
    g.night_note_broken(b, cs[1])
    got, = g.nsum["broke"]
    if line is None:
        assert "bear and a boar" not in got
    else:
        assert got.split(" broke ")[0] == "A bear and a boar" and got.endswith(line.split("{}")[1])


# ------------------------------------------------------------------------------------------- cost
def test_calling_the_pair_costs_no_think_more_than_its_slot():
    """Each step of the call on its own think; the limit is the bot look's 0.3 ms on the Mac."""
    worst = {}
    for _ in range(5):
        g, v, cs = village()
        st, lights = g.bn(v), g.bn_lights()
        k = 0
        while g.pair is None:
            t = time.perf_counter()
            g._pair_call(v, st, lights)
            worst.setdefault(k, []).append(1000 * (time.perf_counter() - t))
            k += 1
    ms = [min(w) for w in worst.values()]
    print("\npair call, one think each:", [round(x, 3) for x in ms], "ms")
    assert max(ms) <= 0.3 * perf_scale()
