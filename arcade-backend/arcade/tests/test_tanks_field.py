"""Nexin Tanks, what is put down: turrets and their aim, walls, mines, DFGs, bombs (docs/arcade/nexin-tanks.md)."""
import itertools
import math
import random

import pytest

from arcade.games import tanks_data as D
from arcade.games import tanks_drive as drive
from arcade.games.tanks_city import City
from arcade.games.tanks_field import Field, box_gap, lead


class Open:
    def at(self, x, y):
        return 0


def field():
    return Field(Open(), itertools.count(100).__next__)


def city(team=0):
    c = City(team, (76, 76), itertools.count(1).__next__)
    c.build("house", None, 83, 73)
    return c


ALWAYS = lambda team, type_: True


def shoot(f, tank, keys, seconds=8.0):
    """A turret at (0, 0) against one tank that drives with `keys(t)`: (shots that ended, shots that hit)."""
    q = f.things[next(iter(f.things))]
    s, shots, over, hits = tank, [], 0, 0
    for i in range(round(seconds * D.TICK)):
        s = drive.drive(f.ground, *s, keys(i * D.DT))
        for _, a in f.turrets(D.DT, i, [(1, 1, s[0], s[1], s[3] * math.cos(s[2]), s[3] * math.sin(s[2]))], ALWAYS):
            shots.append([q.x, q.y, math.cos(a), math.sin(a), 0.0, q.far])
        for b in list(shots):
            go = D.TURRET_SPEED * D.DT
            t = max(0.0, min(go, (s[0] - b[0]) * b[2] + (s[1] - b[1]) * b[3]))
            hit = math.hypot(b[0] + b[2] * t - s[0], b[1] + b[3] * t - s[1]) <= 1.0
            b[0], b[1], b[4] = b[0] + b[2] * go, b[1] + b[3] * go, b[4] + go
            if hit or b[4] >= b[5]:
                shots.remove(b)
                over, hits = over + 1, hits + hit
    return over, hits


def turret(f, type_="base"):
    return f.put(type_, (0.0, -2.7, math.pi / 2, 0.0), 0, "a")[0]


# ------------------------------------------------------------------ turrets
def test_a_tank_that_takes_no_evasive_action_is_hit_by_every_shot():
    rng = random.Random(3)
    for _ in range(60):
        f = field()
        q = turret(f)
        assert (q.x, q.y) == (0, 0)
        a, off = rng.uniform(-math.pi, math.pi), rng.uniform(-8.5, 8.5)
        x, y = -math.cos(a) * 18 - math.sin(a) * off, -math.sin(a) * 18 + math.cos(a) * off
        over, hits = shoot(f, (x, y, a, D.SPEED), lambda t: 1, 6.0)
        assert over > 0 and over == hits


def test_stopping_and_starting_near_the_edge_of_its_range_makes_it_miss():
    f = field()
    turret(f)
    over, hits = shoot(f, (12.5, -3.0, math.pi / 2, D.SPEED), lambda t: 2 if int(t / 0.4) % 2 else 1, 5.0)
    assert hits < over


def test_two_shots_a_second_at_the_nearest_rival_it_can_reach():
    f = field()
    q = turret(f)
    foes = [(1, 1, 8.0, 0.0, 0, 0), (2, 1, 0.0, 6.0, 0, 0), (3, 0, 2.5, 0.0, 0, 0), (4, 1, 0.0, -14.5, 0, 0)]
    shots = [s for i in range(330) for s in f.turrets(D.DT, i, foes, ALWAYS)]
    assert 19 <= len(shots) <= 21 and q.target == 2
    f.block(900, (-3, 3, 6, 1))
    for i in range(10):
        f.turrets(D.DT, i, foes, ALWAYS)
    assert q.target == 1  # a wall hides the other one
    f.block(901, (3, -3, 1, 6))
    assert not [s for i in range(30) for s in f.turrets(D.DT, i, foes, ALWAYS)]


def test_no_gun_reaches_a_turret_from_outside_its_range():
    for gun in (D.LASER, D.ROCKETS):
        assert gun["range"] + D.MUZZLE + math.hypot(D.BLOCK, D.BLOCK) / 2 < D.TURRET_RANGE


def test_a_turret_takes_a_second_to_aim_at_somebody_new_and_none_to_change_over():
    f = field()
    turret(f)
    near, far = (1, 1, 9.0, 0.0, 0, 0), (2, 1, 0.0, 12.0, 0, 0)
    first = next(i for i in range(99) if f.turrets(D.DT, i, [far], ALWAYS))
    assert 0.9 <= first * D.DT <= D.TURRET_WAKES + 0.25
    assert sum(len(f.turrets(D.DT, i, [far, near], ALWAYS)) for i in range(60)) == 4
    for i in range(6):
        f.turrets(D.DT, i, [], ALWAYS)
    assert not [s for i in range(25) for s in f.turrets(D.DT, i, [near], ALWAYS)]


def test_a_switched_off_turret_is_silent_and_a_sleeper_shows_for_three_seconds():
    f = field()
    q = turret(f, "sleeper")
    foe = [(1, 1, 5.0, 0.0, 0, 0)]
    assert not [s for i in range(60) for s in f.turrets(D.DT, i, foe, lambda *_: False)] and q.shown == 0
    for i in range(40):
        f.turrets(D.DT, i, foe, ALWAYS)
    assert q.shown > 2
    for i in range(91):
        f.turrets(D.DT, i, [], ALWAYS)
    assert q.shown == 0


def test_the_lead_meets_the_tank_exactly():
    a = lead(0, 0, 6, -3, 2, 5, 20)
    t = next(k / 1e4 for k in range(20000) if math.hypot(6 + 2 * k / 1e4, -3 + 5 * k / 1e4) <= 20 * k / 1e4)
    assert math.hypot(math.cos(a) * 20 * t - 6 - 2 * t, math.sin(a) * 20 * t + 3 - 5 * t) < 0.01


# ------------------------------------------------------------------ placing
def test_a_turret_stands_within_twelve_tiles_of_one_of_your_buildings():
    f, c = field(), city()
    assert f.why_not("base", (88.0, 84.0, 0.0, 0.0), c, []) is None
    assert f.why_not("base", (120.0, 76.0, 0.0, 0.0), c, []) == "far"
    # the middle of the house is at (86, 76)
    assert f.why_not("base", (95.3, 76.0, 0.0, 0.0), c, []) is None and f.why_not("base", (95.4, 76.0, 0.0, 0.0), c, []) == "far"


def test_nothing_is_put_on_a_tank_a_building_or_kept_ground():
    f, c = field(), city()
    me = (90.0, 84.0, 0.0, 0.0)
    assert f.why_not("base", me, c, [me]) is None
    assert f.why_not("base", me, c, [me, (93.0, 85.0, 0, 0)]) == "room"
    assert f.why_not("base", me, c, [me], kept=[(90, 80, 6, 6)]) == "room"
    f.block(5, (92, 83, 6, 6))
    assert f.why_not("base", me, c, [me]) == "room" and f.why_not("bomb", me, c, [me]) is None


@pytest.mark.parametrize("a", [0.0, 0.1, math.pi / 4, 1.4, -1.7, math.pi])
def test_a_wall_is_a_block_as_big_as_a_turret_just_ahead_and_never_under_you(a):
    f, c = field(), city()
    me = (90.3, 84.7, a, 0.0)
    assert f.why_not("wall", me, c, [me]) is None and f.spot("wall", me)[1:] == f.spot("base", me)[1:]
    w, _ = f.put("wall", me, 0, "a")
    assert (w.w, w.h) == (2, 2) and box_gap(me[0], me[1], w.box) >= 0.9


def test_a_turret_stands_exactly_ahead_of_the_tank_and_never_reaches_into_rock():
    f, c = field(), city()
    t, _ = f.put("base", (90.37, 84.61, 0.3, 0.0), 0, "a")
    assert (t.x, t.y) == (round(90.37 + 2.7 * math.cos(0.3), 2), round(84.61 + 2.7 * math.sin(0.3), 2))
    f.remove(t.id)
    f.ground = type("Rock", (), {"at": staticmethod(lambda x, y: 2 if x >= 94 else 0)})()
    assert f.why_not("base", (90.3, 84.0, 0.0, 0.0), c, []) is None  # its edge at 94.0 exactly
    assert f.why_not("base", (90.4, 84.0, 0.0, 0.0), c, []) == "room"


def test_limits():
    f, c = field(), city()
    for i in range(10):
        f.put("base", (60.0 + 3 * i, 40.0, 0.0, 0.0), 0, "a")
    assert f.why_not("base", (90.0, 82.0, 0.0, 0.0), c, []) == "limit" != f.why_not("plasma", (90.0, 82.0, 0.0, 0.0), c, [])  # ten of each kind
    for i in range(D.MINES_MAX):
        f.put("mine", (90.0 + i, 90.0, 0.0, 0.0), 0, "a")
    assert f.why_not("mine", (90.0, 95.0, 0.0, 0.0), c, []) == "limit"
    ids = [f.put("dfg", (90.0 + i, 95.0, 0.0, 0.0), 0, "a")[0].id for i in range(D.DFGS_MAX)]
    assert f.why_not("dfg", (90.0, 99.0, 0.0, 0.0), c, []) is None
    assert f.put("dfg", (90.0, 99.0, 0.0, 0.0), 0, "a")[1] == ids[0] and f.count(0, "dfg") == D.DFGS_MAX


# ------------------------------------------------------------------ traps, bombs, damage
def test_mines_and_dfgs_go_off_under_rivals_only_once_and_not_when_switched_off():
    f = field()
    m, _ = f.put("mine", (1.7, 0.0, 0.0, 0.0), 0, "a")
    d, _ = f.put("dfg", (1.7, 20.0, 0.0, 0.0), 0, "a")
    assert (round(m.x, 6), m.y) == (0, 0)
    on = [(1, 0, 0.0, 0.0, 0, 0), (2, 1, 0.5, 0.5, 0, 0), (3, 1, 0.0, 20.0, 0, 0)]
    assert not f.traps(on[:1], ALWAYS, lambda n: False) and not f.traps(on, lambda *_: False, lambda n: False)
    assert [(q.kind, n) for q, n in f.traps(on, ALWAYS, lambda n: n == 3)] == [("mine", 2)]
    assert [(q.kind, n) for q, n in f.traps(on, ALWAYS, lambda n: False)] == [("dfg", 3)] and not f.things


def test_a_bomb_takes_the_building_it_touches_and_the_walls_beside_it_after_five_seconds():
    f = field()
    b, _ = f.put("bomb", (0.0, 0.0, 0.0, 0.0), 1, "b")
    w, _ = f.put("wall", (-0.5, 1.0, 0.0, 0.0), 0, "a")
    mine, _ = f.put("wall", (-0.5, -1.5, 0.0, 0.0), 1, "b")
    houses = [(1, 0, (3, -3, 6, 6), True), (2, 0, (-7, -3, 6, 6), True), (3, 1, (1, 1, 6, 6), True), (4, 0, (1.7, 0, 6, 6), False)]
    assert not [x for _ in range(149) for x in f.bombs(D.DT, houses)]
    (q, hit), = [x for _ in range(2) for x in f.bombs(D.DT, houses)]
    assert q is b and hit == [1, w.id] and mine.id in f.things


def test_three_hits_disarm_a_bomb_one_sets_off_a_mine_and_a_wall_takes_its_health():
    f = field()
    b, _ = f.put("bomb", (0.0, 0.0, 0.0, 0.0), 1, "b")
    assert [f.hurt(b.id, 20) for _ in range(3)] == [False, False, True] and not f.things
    for trap in ("mine", "dfg"):
        assert f.hurt(f.put(trap, (0.0, 0.0, 0.0, 0.0), 1, "b")[0].id, 20) and not f.things
    w, _ = f.put("wall", (0.0, 0.0, 0.0, 0.0), 0, "a")
    assert [f.hurt(w.id, 20) for _ in range(15)].index(True) == 14 and not f.solids and not f.squares


def test_the_first_solid_on_a_line_stops_it():
    f = field()
    f.block(1, (5, -1, 2, 2))
    f.block(2, (12, -1, 2, 2))
    assert f.ahead(0, 0, 1, 0, 14) == (5, 1) and f.ahead(0, 0, 1, 0, 14, skip=1) == (12, 2) and f.ahead(0, 3, 1, 0, 14) == (14, None)
    assert f.around(4, 0) == [(5, -1, 2, 2)] and f.around(9, 0) == [(5, -1, 2, 2), (12, -1, 2, 2)]
