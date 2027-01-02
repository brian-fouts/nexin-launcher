"""Nexin Siege: grenades off walls, smoke, and the repelling pulse (docs/arcade/nexin-siege.md, "Rules: grenades and the pulse")."""
import json
import math
import random

import pytest

from arcade.games import siege_data as D
from arcade.games import siege_map
from arcade.games.siege_bots import lands
from arcade.games.siege_field import Lob, Shot
from arcade.games.siege_smoke import Cloud, hidden
from arcade.games.siege_view import Viewer
from arcade.tests.test_siege_fight import HALL, brain, game, hold, put

Y = 56.5  # along the southern hall


def toss(g, s, x, y, tx, ty, w=D.GRENADE, at=0):
    """A grenade of his on its way from (x, y) to (tx, ty), after so many steps."""
    was = s.x, s.y
    s.x, s.y, s.reach = x, y, math.hypot(tx - x, ty - y)
    q = Lob(g.field.next_id(), s, math.atan2(ty - y, tx - x), w)
    s.x, s.y = was
    g.field.lobs.append(q)
    return q


def steps(g, n=1):
    for _ in range(n):
        g.step(D.DT)


def cloud(g, x, y, by=None, age=D.SMOKE_GROWS):
    c = Cloud(g.field.next_id(), x, y, g.map, by)
    c.age = age
    c.r = c.size()
    g.field.clouds.append(c)
    return c


def view(g, pid, v=None):
    return json.loads(g.view_text(v or Viewer(pid)))


# ------------------------------------------------------------------ off walls
def test_the_worked_examples_land_as_the_numbers_say():
    """(thrower, where he points, where it lands): balance doc, "Bank shots"."""
    m = siege_map.load("cinder-basin")
    for (x, y), (tx, ty), at in (((45.5, 40.5), (52.2, 46.5), (45.8, 46.5)), ((39.5, 51.5), (48.5, 50.9), (43.5, 50.9)), ((43.5, 55.5), (48.5, 61.1), (48.5, 52.9))):
        a, d = math.atan2(ty - y, tx - x), math.hypot(tx - x, ty - y)
        got = lands(m, x, y, a, d)
        assert got == pytest.approx(at, abs=0.11) and got == lands(m, x, y, a, d)


def test_the_examples_hurt_who_cannot_see_it_coming():
    for (x, y), (px, py), (tx, ty), hurt in (((45.5, 40.5), (52.2, 46.5), (43.5, 45.5), 32), ((39.5, 51.5), (48.5, 50.9), (42.5, 48.5), 31), ((43.5, 55.5), (48.5, 61.1), (48.5, 52.0), 53)):
        g = game(2, teams=[0, 1])
        a, b = put(g, "p1", x, y), put(g, "p2", tx, ty)
        b.armour = 1.0
        assert not g.field.sight.sees(x, y, tx, ty)
        toss(g, a, x, y, px, py)
        for _ in range(60):
            put(g, "p2", tx, ty)
            if not g.field.lobs:
                break
            steps(g)
        assert 100 - b.hp == pytest.approx(hurt, abs=2)


def test_a_wall_is_a_mirror_and_running_adds_nothing():
    g = game(2)
    s = put(g, "p1", 46, Y)
    hold(g, "p1", D.FWD, 0.0, 10)
    x = s.x
    g.command("p1", {"n": s.last + 1, "k": [D.THROW | D.FWD], "a": [0.0], "d": 4})
    steps(g, 31)
    q = g.field.lobs[0]
    assert q.x == pytest.approx(x + 4.15, abs=0.16) and q.vx == 0


# ------------------------------------------------------------------ smoke
def test_smoke_opens_grows_hurts_everybody_and_is_gone():
    g = game(3, teams=[0, 1, 0])
    a, b, c = put(g, "p1", 50, Y), put(g, "p2", 51, Y), put(g, "p3", 49, Y)
    b.armour = 0.5
    toss(g, a, 50, Y, 50.1, Y, D.SMOKE)
    steps(g, D.SMOKE_FUSE)
    k = g.field.clouds[0]
    assert not g.field.lobs and k.r < 0.2
    steps(g, 15)
    assert k.r == pytest.approx(D.SMOKE_R / 2, abs=0.2)
    steps(g, 260)
    assert max(a.hp, b.hp, c.hp) - min(a.hp, b.hp, c.hp) <= D.SMOKE_HURTS and 20 <= a.hp < 50 and k.r == D.SMOKE_R
    assert g.field.steps - a.chokes < 3
    assert a.kills == 0 and a.wound == 0 == c.wound and b.wound > 0
    steps(g, 40)
    assert not g.field.clouds and all(s.alive for s in (a, b, c))
    hp = b.hp
    steps(g, 30)
    assert b.hp == hp


def test_two_clouds_hurt_as_one_and_one_never_kills():
    g = game(2)
    a, b = put(g, "p1", 46, Y), put(g, "p2", 52, Y)
    b.hp = 90
    for x in (51.5, 52, 52.5):
        cloud(g, x, Y, a, 0)
    steps(g, D.SMOKE_STEPS + 5)
    assert b.alive and 90 - 81 <= b.hp <= 90 - 70


def test_killed_by_smoke_is_killed_by_who_threw_it():
    g = game(2)
    a, b = put(g, "p1", 42, Y), put(g, "p2", 52, Y)
    cloud(g, 52, Y, a)
    b.hp = 1
    steps(g, D.SMOKE_EVERY)
    assert not b.alive and a.kills == 1 and json.loads(g.news[-1][1]) == ["kill", a.n, b.n, D.SMOKE.n]


def test_nobody_sees_through_more_than_two_metres_of_smoke():
    m = siege_map.load("cinder-basin")
    k = Cloud(1, 50, Y, m)
    k.age, k.r = 60, D.SMOKE_R
    assert hidden([k], 44, Y, 56, Y) and hidden([k], 44, Y, 50, Y) and hidden([k], 50, Y, 56, Y) and hidden([k], 48.5, Y, 51.5, Y)
    assert not hidden([k], 49.5, Y, 51.4, Y) and not hidden([k], 44, Y, 46.4, Y) and not hidden([k], 46, 61, 54, 61)
    assert hidden([k], 46, Y, 49, Y) and not hidden([k], 46, Y, 48.3, Y)


def test_the_quick_answer_is_the_same_as_adding_it_up():
    m, r, seen = siege_map.load("cinder-basin"), random.Random(5), [0, 0]
    for _ in range(40):
        x, y = r.uniform(36, 64), r.uniform(36, 64)
        clouds = [Cloud(1, x + r.uniform(-3, 3), y + r.uniform(-3, 3), m) for _ in range(r.randrange(1, 4))]
        for c in clouds:
            c.age = r.choice((17, 45))
            c.r = c.size()
        for _ in range(100):
            a = [x + r.uniform(-9, 9), y + r.uniform(-9, 9), x + r.uniform(-9, 9), y + r.uniform(-9, 9)]
            much = math.hypot(a[2] - a[0], a[3] - a[1]) > D.SMOKE_SEES and sum(c.between(*a) for c in clouds) > D.SMOKE_SEES
            assert hidden(clouds, *a) == much
            seen[much] += 1
    assert min(seen) > 500


def test_smoke_gets_round_no_wall():
    """Every place a cloud holds has an open line to its middle, all over the map."""

    def clear(u, v):
        return all(m.at(int(x + (u - x) * i / 40), int(y + (v - y) * i / 40)) != siege_map.WALL for i in range(41))
    m, rng, n = siege_map.load("cinder-basin"), random.Random(3), 0
    while n < 400:
        x, y = rng.uniform(2, 98), rng.uniform(2, 98)
        if m.at(int(x), int(y)) != siege_map.OPEN:
            continue
        k = Cloud(1, x, y, m)
        k.r = D.SMOKE_R
        for _ in range(10):
            a, d = rng.uniform(-math.pi, math.pi), rng.uniform(0, D.SMOKE_R)
            u, v = x + math.cos(a) * d, y + math.sin(a) * d
            if k.holds(u, v):
                n += 1
                # past a corner it may reach as far as between two of its 64 ways
                assert any(clear(u + i * 0.1, v + j * 0.1) for i in range(-3, 4) for j in range(-3, 4))


def test_what_smoke_hides_is_not_sent_but_shots_are():
    g = game(2)
    a, b = put(g, "p1", 44, Y), put(g, "p2", 54, Y)
    steps(g)
    v = Viewer("p1")
    assert [e[0] for e in view(g, "p1", v)["e"]] == [b.n]
    cloud(g, 49, Y)
    steps(g)
    got = view(g, "p1", v)
    assert "e" not in got and len(got["o"]) == 1 and got["o"][0][1:3] == [4900, 5650]
    b.alive, b.hp = True, 100.0
    g.field.shoot(54, Y, math.pi, D.WEAPONS["rifle"], b.team, b)
    steps(g)
    got = view(g, "p1", v)
    assert len(got["b"]) == 1 and "e" not in got and "o" not in got
    own = Viewer("p2")
    view(g, "p2", own)
    g.field.harm(b, 5, 0.0, a, b.x, b.y)
    assert "f" not in view(g, "p1", v) and [e[0] for e in view(g, "p2", own)["f"]] == ["hit"]


def test_his_own_side_is_told_of_him_in_smoke():
    g = game(2, teams=[0, 0])
    put(g, "p1", 44, Y)
    b = put(g, "p2", 54, Y)
    cloud(g, 54, Y)
    steps(g)
    got = view(g, "p1")
    assert [t[0] for t in got["t"]] == [b.n] and got["t"][0][5] & 256


def test_a_turret_and_a_sensor_see_no_further_in_smoke():
    g = game(2)
    a, b = put(g, "p1", 44, Y), put(g, "p2", 52, Y)
    assert g.field.sight.sees(a.x, a.y, b.x, b.y)
    cloud(g, 48, Y)
    assert not g.field.sight.sees(a.x, a.y, b.x, b.y)


def test_a_bot_knows_nobody_in_smoke_and_leaves_it():
    g = game(2)
    put(g, "p2", 54, Y)
    b = brain(g, "p1")
    put(g, "p1", 50, Y)
    c = cloud(g, 50, Y)
    b.think(g.field, 0.0, None)
    assert b.foe is None and not b.memory.seen
    for _ in range(90):
        b.s.hp = 100.0
        g.step(D.DT)
    assert not c.holds(b.s.x, b.s.y)


# ------------------------------------------------------------------ the pulse
def press(g, pid="p1", a=0.0):
    hold(g, pid, D.PULSE, a)


def test_a_pulse_sends_bullets_back_and_they_are_his():
    g = game(2)
    a, b = put(g, "p1", 46, Y), put(g, "p2", 53, Y)
    g.field.shoot(52.4, Y, math.pi, D.WEAPONS["rifle"], b.team, b)
    while g.field.shots[0].x > 48.5:
        steps(g)
    press(g)
    q = g.field.shots[0]
    assert q.vx > 0 and q.team == a.team and q.by is a and a.pulses == 0
    steps(g, 20)
    assert a.hp == 100 and b.hp == pytest.approx(100 - 10 * 0.85) and b.harm == {a.n: pytest.approx(8.5)}


@pytest.mark.parametrize("far", [5, 6.5, 8])
def test_a_grenade_pulsed_in_time_kills_who_threw_it(far):
    g = game(2)
    a, b = put(g, "p1", 46, Y), put(g, "p2", 46 + far, Y)
    toss(g, b, 46 + far, Y, 47, Y)
    steps(g, 29)
    b.hp = 30.0  # he was in a fight
    money = a.money
    press(g)
    steps(g, 20)
    assert not b.alive and a.kills == 1 and a.hp == 100 and a.money - money >= D.KILL
    assert json.loads(g.news[-1][1]) == ["kill", a.n, b.n, D.GRENADE.n]


def test_too_late_it_still_hurts_who_pulsed():
    g = game(2)
    a, b = put(g, "p1", 46, Y), put(g, "p2", 54, Y)
    toss(g, b, 54, Y, 47, Y)
    steps(g, 41)
    press(g)
    steps(g, 5)
    assert a.hp < 100 and b.hp == 100


def test_a_pulse_passes_no_wall_spares_its_own_side_and_works_for_a_moment():
    g = game(3, teams=[0, 1, 0])
    a, b, c = put(g, "p1", 46, Y), put(g, "p2", 56, Y), put(g, "p3", 48, Y)
    mine = toss(g, c, 48, Y, 47, Y)
    steps(g)
    press(g)
    assert mine.turn == 0
    steps(g, D.PULSE_STEPS)
    assert not g.field.pulses
    q = toss(g, b, 50, Y, 48, Y)
    steps(g, 10)
    assert q.turn == 0
    m = g.map
    x, y = next((x, y) for y in range(40, 60) for x in range(40, 60) if m.at(x, y) == siege_map.WALL == m.at(x, y - 1) == m.at(x, y + 1) and m.at(x - 1, y) == m.at(x + 1, y) == siege_map.OPEN)
    put(g, "p1", x - 0.5, y + 0.5)
    a.pulses, a.pushed = 1, 0
    w = toss(g, b, x + 1.5, y + 0.5, x + 1.6, y + 0.5)
    steps(g)
    press(g)
    assert a.pulses == 0 and w.turn == 0


def test_charges_come_back_with_a_new_life_only():
    g = game(2)
    a = put(g, "p1", *HALL)
    assert a.pulses == 1 and D.JOBS["heavy"].pulses == 2
    press(g)
    steps(g, 300)
    assert a.pulses == 0
    press(g)
    assert not g.field.pulses
    a.fresh()
    assert a.pulses == 1


def test_another_class_gives_no_charge_back():
    g = game(2)
    a = put(g, "p1", 80.0, 20.5)
    assert g.shop(a, "job", "heavy") and a.pulses == 2
    a.pulses = 0
    for job, n in (("medic", 0), ("heavy", 0), ("rifleman", 0)):
        assert g.shop(a, "job", job) and a.pulses == n
    a.fresh()
    a.pulses = 0  # one used
    assert g.shop(a, "job", "heavy") and a.pulses == 1 and g.shop(a, "job", "medic") and a.pulses == 0
    assert g.shop(a, "job", "heavy") and a.pulses == 1
    a.fresh()
    assert a.pulses == 2


def test_an_enemy_can_fling_it_once_more():
    g = game(2)
    a, b = put(g, "p1", 46, Y), put(g, "p2", 50, Y)
    q = toss(g, b, 50, Y, 48, Y)
    steps(g, 25)
    press(g, "p1")
    assert q.turn == 1 and q.vx > 0
    steps(g, 1)
    press(g, "p2", math.pi)
    assert q.turn == 2 and q.vx < 0 and q.by is b


def test_a_page_hears_what_was_flung_and_only_once():
    g = game(2)
    a, b = put(g, "p1", 46, Y), put(g, "p2", 54, Y)
    va, vb = Viewer("p1"), Viewer("p2")
    q = toss(g, b, 54, Y, 47, Y)
    steps(g, 2)
    n = view(g, "p1", va)["b"][0][0]
    view(g, "p2", vb)
    steps(g, 27)
    press(g)
    got = view(g, "p1", va)["z"]
    assert got[0][0] == n and got[0][3] > 0 and got[0][6:] == [q.over, q.left, 1]
    his = view(g, "p2", vb)
    assert his["z"][0][8] == 0 and ["pulse", 4600, 5650, a.n] in his["f"]
    steps(g)
    assert "z" not in view(g, "p1", va)


@pytest.mark.parametrize("seen_at, caught", [(2.2, True), (3.5, True), (5.0, True), (7.5, False)])
def test_at_180_ms_a_bullet_seen_two_to_five_metres_away_is_caught(seen_at, caught):
    """His page shows what flies as far on as it will be when his press arrives, up to AHEAD steps of it (siegeWorld.ts); the rest of the delay the shot is
    nearer than he sees it. Six steps of lead and the half a step between two of them are what 180 ms come to."""
    g = game(2)
    a, b = put(g, "p1", 46, Y), put(g, "p2", 54, Y)
    a.shows, a.ack = g.field.steps - 3, 0
    g.field.shoot(46 + seen_at, Y, math.pi, D.WEAPONS["rifle"], b.team, b)
    steps(g)
    press(g)
    steps(g, 25)
    assert (a.hp == 100) is caught


def test_a_bot_answers_a_grenade_it_saw_with_its_pulse_and_not_sooner_than_a_person():
    used, first = 0, []
    for seed in range(24):
        g = game(2)
        b = brain(g, "p1")
        b.rng = random.Random(seed)
        s, o = put(g, "p1", 46, Y), put(g, "p2", 54, Y)
        toss(g, o, 54, Y, 47.5, Y)
        for i in range(44):
            g.step(D.DT)
            if not s.pulses:
                used += 1
                first.append(i)
                break
    assert 4 <= used <= 20 and min(first) >= b.skill["react"] * D.TICK


def test_a_bot_throws_round_a_corner_at_where_it_saw_somebody_and_never_near_its_own():
    """Over many places: what it throws lands near him, off a wall too, and not within a blast of itself or a team-mate."""
    g = game(3, teams=[0, 1, 0])
    b = brain(g, "p1")
    b.skill = {**b.skill, "corners": 1.0}
    b.miss, banked, straight = 0.0, 0, 0
    for (x, y), (tx, ty) in (((45.5, 40.5), (43.5, 45.5)), ((39.5, 51.5), (42.5, 48.5)), ((43.5, 55.5), (48.5, 52.0)), ((46.0, 56.5), (52.0, 56.5))):
        s = put(g, "p1", x, y)
        mate = put(g, "p3", 5, 95)
        for sure in (False, True):
            g.field.searches, b.throws = D.SEARCHES, None
            g.field.grid.rebuild(g.field.bodies.values(), 1.0)
            m = {"x": tx, "y": ty, "vx": 0.0, "vy": 0.0, "t": 0.0, "first": 0.0}
            b._throw(g.field, 0.0, m, math.hypot(tx - x, ty - y), sure, False)
            if not b.throws:
                continue
            key, a, d = b.throws
            u, v = lands(g.map, x, y, a, d)
            assert key == D.THROW and math.hypot(u - tx, v - ty) < 2.1 and math.hypot(u - x, v - y) > 3.4 and g.field.clear(u, v, tx, ty)
            direct = abs(math.remainder(a - math.atan2(ty - y, tx - x), math.tau)) < 0.01
            banked, straight = banked + (not direct), straight + direct
            if not direct:
                assert not sure
            put(g, "p3", u, v)
            g.field.searches, b.throws = D.SEARCHES, None
            g.field.grid.rebuild(g.field.bodies.values(), 1.0)
            b._throw(g.field, 0.0, m, 5.0, sure, False)
            if b.throws:
                w = lands(g.map, x, y, *b.throws[1:])
                assert math.hypot(w[0] - mate.x, w[1] - mate.y) > 3.4
            put(g, "p3", 5, 95)
        assert s.alive
    assert banked >= 2 and straight >= 1


def test_bullets_hardly_scratch_what_is_built_and_grenades_break_it():
    """Shots to break each, by the numbers of the balance doc."""
    def n(health, w, damage):
        return math.ceil(health / (damage * w.built) - 1e-9)
    W, B = D.WEAPONS, D.BUILDS
    assert [n(B[k].health, D.GRENADE, 60) for k in ("barricade", "turret-gun", "sensor")] == [2, 3, 1]
    assert [n(B[k].health, W["launcher"], W["launcher"].damage) for k in ("barricade", "turret-gun", "sensor")] == [1, 2, 1]
    rifle = W["rifle"]
    assert n(B["turret-gun"].health, rifle, rifle.damage) == 100
    for k, w in W.items():
        if not w.energy and not w.melee and not w.blast:
            shots = n(B["turret-gun"].health, w, w.damage * w.pellets)
            assert shots / w.rate + (math.ceil(shots / w.magazine) - 1) * w.reload >= 20 and w.built == 0.25, k  # seconds of firing, reloads included
    for job in D.JOBS.values():  # with what he gets for free he finishes off a sensor, and anything that isn't finished
        assert job.grenades * 60 * D.GRENADE.built >= B["sensor"].health, job.name
    assert D.on_car(D.GRENADE) == 1 and D.on_car(W["launcher"]) == 2.5


def test_a_page_is_told_which_grenade_somebody_throws():
    g = game(2, teams=[0, 1])
    s = put(g, "p1", 46, Y)
    s.smokes = s.grenades = 1
    for key, tail in ((D.SMOKES, [s.n, 1]), (D.THROW, [s.n])):
        g.events.clear()
        g.event_steps.clear()
        hold(g, "p1", key, 0.0, 12)
        assert [json.loads(e[3])[3:] for e in g.events if '"throw"' in e[3]] == [tail]
        hold(g, "p1", 0, 0.0, 20)


def test_the_oldest_cloud_makes_room_and_its_page_sees_it_go():
    """Two of each thrower, eight of all: the oldest drifts apart, on every page that knows of it."""
    g = game(6)
    men = [put(g, f"p{i}", 46, Y) for i in range(1, 7)]
    v = Viewer("p1")
    a, b = cloud(g, 50, Y, men[0], 50), cloud(g, 51, Y, men[0], 40)
    assert [r[3] for r in view(g, "p1", v)["o"]] == [50, 40]
    toss(g, men[0], 50, Y, 51, Y, D.SMOKE).left = 1
    steps(g)
    told = view(g, "p1", v)["o"]
    assert a.cut and not b.cut and [r[3] for r in told if r[0] == v.smoke[a.id]] == [a.age] and a.age >= D.SMOKE_STEPS - D.SMOKE_GOES
    steps(g)
    assert not [r for r in view(g, "p1", v).get("o", []) if r[0] == v.smoke[a.id]]  # told once
    steps(g, D.SMOKE_GOES)
    assert a not in g.field.clouds and b in g.field.clouds
    g.field.clouds.clear()
    of = [cloud(g, 50, Y, men[1 + i // 2], 90 - i) for i in range(D.SMOKES_MAX)]
    toss(g, men[0], 50, Y, 51, Y, D.SMOKE).left = 1
    steps(g)
    assert [c.cut for c in of] == [True] + [False] * (D.SMOKES_MAX - 1)


def test_a_page_asks_again_soon_whether_smoke_still_hides_him():
    """The answer `hidden` is used for one more update of a body: never `seen`, and nothing once the smoke is gone."""
    g = game(2)
    put(g, "p1", 46, Y)
    b = put(g, "p2", 54, Y)
    v, c = Viewer("p1"), cloud(g, 50, Y)

    def shown():
        steps(g)
        v.confirm(v.seq)
        return "e" in view(g, "p1", v)
    assert not shown()
    c.x = 50 + 30
    assert not shown() and shown()
    c.x = 50
    assert not shown()  # at once
    g.field.clouds.clear()
    assert shown() and not v.dim and b.alive


def test_shots_of_a_shotgun_are_all_flung():
    g = game(2)
    a, b = put(g, "p1", 46, Y), put(g, "p2", 50, Y)
    for i in range(7):
        g.field.shoot(49.5, Y, math.pi + 0.05 * (i - 3), D.WEAPONS["shotgun"], b.team, b, i)
    steps(g, 2)
    press(g)
    steps(g, 10)
    assert a.hp == 100 and all(type(q) is Shot and q.by is a for q in g.field.shots)
