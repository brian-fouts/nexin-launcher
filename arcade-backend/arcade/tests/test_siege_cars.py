"""Nexin Siege, plan step 7: the workshop and the armoured car (docs/arcade/nexin-siege-balance.md 7, tech B1, B3, B4)."""
import json
import math
import random

import pytest

from arcade.games import siege_data as D
from arcade.games.siege_cars import DRIVE, GUN, NORTH, Car
from arcade.games.siege_move import FWD, fit, gap, push_out, roll, shove
from arcade.games.siege_view import Viewer

from .test_siege_play import game, hold, put
from .test_siege_works import earned, engineer, run

CAR = D.VEHICLES["car"]
BAY = (6.5, 50.5)
OPEN_GROUND = (30.0, 34.0)


def bay(g, pid="p1", money=2000):
    """An engineer beside the western bay."""
    s = engineer(g, pid, BAY[0] + 2.0, BAY[1])
    s.pack.money = money
    return s


def ready(g, x=OPEN_GROUND[0], y=OPEN_GROUND[1], a=0.0, team=0):
    """A finished car of this team."""
    f = g.field
    c = Car(f.next_id(), "car", team, x, y)
    c.a = c.gun = a
    c.done, c.paid, c.hp = 1.0, CAR.price, CAR.health
    f.cars.all.append(c)
    assert fit(f.m, c, x, y, a) == (x, y), "the test wants free ground there"
    return c


def sit(g, c, *pids):
    for pid in pids:
        s = g.soldiers[pid]
        s.x, s.y = c.x - math.sin(c.a) * -1.8, c.y + math.cos(c.a) * -1.8
        s.sat = 0
        assert g.field.cars.press(s) == "", pid


def together(g, *pids):
    for pid in pids[1:]:
        g.soldiers[pid].team = g.soldiers[pids[0]].team


def steer(g, pid, keys, steps, a=0.0):
    hold(g, pid, keys, a, steps)


# ------------------------------------------------------------------ building one
def test_an_engineer_starts_it_and_it_is_paid_in_parts():
    g = game(3)
    s, mate = bay(g, money=500), put(g, "p2", BAY[0] - 1.6, BAY[1])
    put(g, "p3", 20, 50)
    together(g, "p1", "p2")
    mate.pack.money = 1000
    assert g.field.cars.press(mate) == "engineer" and not g.field.cars.all
    assert g.field.cars.press(s) == ""
    (c,) = g.field.cars.all
    assert (c.x, c.y, c.a, c.paid, c.hp, c.done, c.team) == (*BAY, NORTH, 200, 150, 0, s.team) and s.money == 300
    for who, left in ((mate, 800), (mate, 600), (s, 100)):
        assert g.field.cars.press(who) == "" and who.money == left
    assert c.paid == 800 and g.field.cars.press(s) == "paid" and s.money == 100


def test_it_takes_45_seconds_alone_and_28_for_two_and_a_third_is_no_help():
    for people, seconds in ((1, 45), (2, 28), (3, 28)):
        g = game(4)
        put(g, "p4", 20, 50)
        crew = [bay(g, f"p{i + 1}") for i in range(people)]
        together(g, *[f"p{i + 1}" for i in range(people)])
        for s, (dx, dy) in zip(crew, ((2.0, 0), (-1.7, 0), (2.0, 1.5))):
            s.x, s.y = BAY[0] + dx, BAY[1] + dy
        for _ in range(4):
            g.field.cars.press(crew[0])
        (c,) = g.field.cars.all
        was = [s.money for s in crew]
        for n in range(round(seconds * D.TICK) + 3):
            for s in crew:
                s.queue.append((n, D.HEAL, 0.0))
            if n == round(seconds * D.TICK) - 3:
                assert c.done < 1
            g.step(D.DT)
        assert c.done == 1 and c.hp == pytest.approx(CAR.health)
        assert sum(earned(s, "car") for s in crew) == pytest.approx(CAR.finish, abs=1) and max(earned(s, "car") for s in crew[:2]) <= CAR.finish / min(2, people) + 1
        assert was[0] < crew[0].money


def test_an_enemy_does_nothing_for_it_until_it_was_left_alone():
    g = game(2, teams=[0, 1])
    s, o = bay(g), bay(g, "p2")
    o.x, o.y = BAY[0] - 1.7, BAY[1]
    assert g.field.cars.press(s) == ""
    (c,) = g.field.cars.all

    def work(steps):
        for _ in range(steps):
            o.queue.append((o.last + 1, D.HEAL, 0.0))
            o.last += 1
            g.step(D.DT)
    shown = lambda: json.loads(g.view_text(Viewer("p2")))["c"][0][6]
    work(30)
    assert c.done == 0 and o.heal == 0 and c.team == s.team and shown() == 0
    s.x, s.y = 20, 50
    work(round(D.CAR_LEFT_S * D.TICK) - 2)
    assert c.done == 0 and c.team == s.team
    g.step(D.DT)
    g.step(D.DT)
    g.step(D.DT)
    assert shown() == -1
    work(5)
    assert c.done > 0 and o.heal == D.BUILDING and c.team == o.team and shown() == 1


def test_the_work_waits_for_the_money_and_stops_without_an_engineer():
    g = game(2)
    put(g, "p2", 20, 50)
    s = bay(g, money=200)
    g.field.cars.press(s)
    (c,) = g.field.cars.all
    hold(g, "p1", D.HEAL, 0.0, 20 * D.TICK)
    assert c.done == pytest.approx(0.25) and s.heal == 0
    s.pack.money = 800
    g.field.cars.press(s)
    hold(g, "p1", 0, 0.0, D.TICK)
    assert c.done == pytest.approx(0.25)
    hold(g, "p1", D.HEAL, 0.0, D.TICK)
    assert c.done == pytest.approx(0.25 + 1 / 45, abs=0.002)


def test_others_finish_it_for_themselves_or_shoot_it_to_pieces():
    g = game(2)
    s, thief = bay(g), engineer(g, "p2", BAY[0] - 1.6, BAY[1])
    for _ in range(4):
        g.field.cars.press(s)
    (c,) = g.field.cars.all
    hold(g, "p1", D.HEAL, 0.0, 30)
    assert c.team == s.team
    s.x = c.x + 9  # he takes a rest, or chases somebody off: it stays theirs
    hold(g, "p2", D.HEAL, 0.0, 15 * D.TICK)
    assert c.team == s.team
    s.x, s.y = 20, 50
    hold(g, "p2", D.HEAL, 0.0, 9 * D.TICK)
    assert c.team == s.team
    hold(g, "p2", D.HEAL, 0.0, 2 * D.TICK)
    assert c.team == thief.team
    g.field.cars.harm(c, 1000, s, D.WEAPONS["rifle"], 0.0)
    g.step(D.DT)
    assert not g.field.cars.all and earned(s, "smash") == 200


def test_one_for_a_team_and_a_bay():
    g = game(3)
    s, other = bay(g), bay(g, "p2")
    other.x, other.y = BAY[0] - 1.6, BAY[1]
    put(g, "p3", 20, 50)
    assert g.field.cars.press(s) == ""
    c = g.field.cars.all[0]
    assert g.field.cars.press(other) == "owned" and c.paid == 200 and other.money == s.money + 200, "another has no room"
    s.x, s.y = 90.5, 52.9 + 1.2
    assert g.field.cars.press(s) == "car"
    s.x = 20
    assert g.field.cars.press(s) == "far"


def test_nothing_is_built_in_its_way_out():
    g = game(2)
    put(g, "p2", 20, 50)
    s = engineer(g, "p1", 6.5, 56.0, math.pi / 2, barricade=2, turret_gun=1)
    assert g.field.works.place(s, "barricade", 6.5, 58.0) == "lane"
    for x, y in g.field.cars.bays:
        for y1 in (y - 9, y + 9):
            assert (int(x), int(y1)) in g.field.cars.lanes, "as far as both gates"


# ------------------------------------------------------------------ seats
def test_the_seats_and_who_gets_them():
    g = game(4)
    for i, p in enumerate(("p1", "p2", "p3", "p4")):
        put(g, p, 30 + i, 30)
    together(g, "p1", "p2", "p3")
    c = ready(g)
    sit(g, c, "p1", "p2")
    a, b, late, foe = (g.soldiers[p] for p in ("p1", "p2", "p3", "p4"))
    assert c.seats == [a, b] and a.rides == (c, DRIVE) and b.rides == (c, GUN)
    late.x, late.y = foe.x, foe.y = c.x, c.y - 1.8
    assert g.field.cars.press(late) == "full" and g.field.cars.press(foe) == "full"
    run(g, 0.6)
    assert g.field.cars.seat(a) == "full"
    assert g.field.cars.press(b) == "" and c.seats == [a, None] and not b.rides
    late.x, late.y = foe.x, foe.y = c.x, c.y - 1.8
    assert g.field.cars.press(foe) == "theirs"
    assert g.field.cars.seat(a) == "" and c.seats == [None, a]
    run(g, 0.6)
    g.field.cars.press(a)
    foe.x, foe.y = c.x, c.y - 1.8
    assert g.field.cars.press(foe) == "" and c.team == foe.team, "an empty one is anybody's"


def test_who_carries_a_flag_does_not_ride_and_who_rides_takes_none():
    g = game(2)
    s = put(g, "p1", 30, 32.2)
    put(g, "p2", 20, 50)
    c = ready(g)
    s.tags = {"no_ride"}
    assert g.field.cars.press(s) == "flag"
    s.tags = set()
    sit(g, c, "p1")
    g.t = 100
    fx, fy = g.mode.spots()[0][1:3] if g.mode.spots() else (50, 50)
    c.x, c.y = fx, fy
    run(g, 1)
    assert s.cap == math.inf


def test_leaving_dying_and_losing_the_line_empty_the_seat_beside_it():
    for how in ("press", "line", "leave"):
        g = game(2)
        put(g, "p1", 30, 32)
        put(g, "p2", 20, 50)
        c = ready(g)
        sit(g, c, "p1")
        s = g.soldiers["p1"]
        steer(g, "p1", D.FWD, 45)
        assert c.v > 5
        if how == "press":
            g.field.cars.press(s)
        elif how == "line":
            g.set_connected("p1", False)
        else:
            g.set_connected("p1", False)
            g._leave("p1")
        assert c.seats == [None, None] and not s.rides and gap(c, s.x, s.y) >= s.r - 1e-6
        run(g, 1.5)
        assert c.v == 0, "with nobody at the wheel it brakes"


def test_a_stuck_or_late_person_never_drives_on():
    g = game(2)
    put(g, "p1", 30, 32)
    put(g, "p2", 20, 50)
    c = ready(g)
    sit(g, c, "p1")
    steer(g, "p1", D.FWD, 30)
    run(g, 4)
    assert c.v == 0


# ------------------------------------------------------------------ driving
def test_how_fast_it_goes_brakes_and_turns():
    g = game(2)
    put(g, "p1", 30, 32)
    put(g, "p2", 20, 50)
    c = Car(1, "car", 0, 0, 0)

    class Free:
        size, haven, cars = 1000, bytearray(1000 * 1000), []

        def at(self, x, y):
            return 0
    m = Free()
    c.x, c.y, c.a = 500, 500, 0.0
    steps = 0
    while c.v < CAR.top:
        roll(m, c, D.FWD)
        steps += 1
    assert steps * D.DT == pytest.approx(1.5, abs=0.04)
    a = c.a
    roll(m, c, D.FWD | D.RIGHT)
    assert (c.a - a) / D.DT == pytest.approx(1.6)
    x = c.x
    while c.v > 0:
        roll(m, c, D.BACK)
    assert c.x - x == pytest.approx(8.25 ** 2 / 22, abs=0.3)
    a = c.a
    roll(m, c, D.RIGHT)
    assert c.a == a, "it does not turn standing still"
    for _ in range(60):
        roll(m, c, D.BACK)
    assert c.v == -3
    a = c.a
    roll(m, c, D.BACK | D.RIGHT)
    assert (c.a - a) / D.DT == pytest.approx(-0.75), "backwards it turns the other way, as a car does"


def test_a_wall_slows_a_car_that_slides_along_it_and_stops_one_head_on():
    m = game(2).field.m  # the northern wall of the western base: row 40, from cell 10 to 25
    for off, least, most in ((0.15, 7.5, 8.25), (0.5, 4.0, 7.0), (math.pi / 2, 0.0, 0.3)):
        c = Car(1, "car", 0, 19.0, 37.5)
        c.a = off
        for _ in range(90):
            roll(m, c, FWD)
            if c.x > 24:
                break
        assert least <= c.v <= most, (off, c.v, c.x, c.y)


def test_the_corner_of_a_crate_does_not_hold_a_car():
    m = game(2).field.m
    c = Car(1, "car", 0, 69.8, 38.2)  # crates to the right of its way, 0.4 m into it
    c.a = 1.6
    for _ in range(75):
        roll(m, c, FWD)
    assert c.y > 48


def test_it_drives_out_of_both_gates_and_into_no_hall():
    for x, y in ((6.5, 50.5), (90.5, 50.5)):
        for keys, gate in ((D.FWD, -1), (D.BACK, 1)):
            g = game(1)
            c = ready(g, x, y, NORTH)
            for _ in range(300):
                roll(g.map, c, keys)
            assert (c.y - y) * gate > 11, (x, keys)
    g = game(1)
    b = g.map.bases[0]
    c = ready(g, b["middle"][0], b["y"] - 4.0, math.pi / 2)
    for _ in range(300):
        roll(g.map, c, D.FWD)
    assert c.y < b["y"] - 2, "a sill stops it"


def free(m, c):
    for o in c.rings:
        x, y = c.x + math.cos(c.a) * o, c.y + math.sin(c.a) * o
        px, py = push_out(m, x, y, c.hw, True)
        if math.hypot(px - x, py - y) > 0.02:
            return False
    return True


def moves(m, cars, c, far=1.5):
    """How many times somebody at the wheel has to change what he does, each for half a second, until it is this far from here."""
    line, seen = [(c.x, c.y, c.a, 0)], set()
    for x, y, a, n in line:
        for keys in (D.FWD, D.BACK, D.FWD | D.LEFT, D.FWD | D.RIGHT, D.BACK | D.LEFT, D.BACK | D.RIGHT):
            q = Car(0, "car", 0, x, y)
            q.a = a
            cars[:] = [q]
            for _ in range(15):
                roll(m, q, keys)
            if math.hypot(q.x - c.x, q.y - c.y) > far:
                return n + 1
            k = round(q.x * 4), round(q.y * 4), round(q.a * 6)
            if k not in seen and len(seen) < 3000:
                seen.add(k)
                line.append((q.x, q.y, q.a, n + 1))
    return None


def test_it_never_gets_stuck_wherever_it_is_driven():
    """Driven about wildly for minutes, it is never in a wall, and from every place a person gets it going again within seconds."""
    rng, g = random.Random(7), game(1)
    m = g.map
    for start in ((6.5, 50.5, NORTH), (90.5, 50.5, NORTH), (30, 34, 0.0), (70, 66, 2.0)):
        c = ready(g, *start)
        for _ in range(10):
            keys = rng.choice((D.FWD, D.FWD, D.BACK)) | rng.choice((0, D.LEFT, D.RIGHT))
            for _ in range(rng.randrange(10, 70)):
                roll(m, c, keys)
            assert free(m, c), (c.x, c.y, c.a)
            n = moves(m, g.field.cars.all, c)
            assert n is not None and n <= 8, (n, c.x, c.y, c.a)
            g.field.cars.all[:] = [c]
        g.field.cars.all.clear()


def test_people_never_stop_it_and_nobody_is_left_inside_it_or_a_wall():
    g = game(8)
    for i in range(1, 9):
        put(g, f"p{i}", 20, 50)
    c = ready(g, 6.5, 50.5, NORTH)
    sit(g, c, "p1")
    together(g, *[f"p{i}" for i in range(1, 9)])
    men = [g.soldiers[f"p{i}"] for i in range(2, 9)]
    for i, s in enumerate(men):  # a crowd in the gate
        s.x, s.y = 5.2 + i % 4, 42.5 + i // 4
    for n in range(200):
        g.soldiers["p1"].queue.append((n, D.FWD if n < 75 else D.BACK, 0.0))
        g.step(D.DT)
        for s in men:
            assert gap(c, s.x, s.y) > s.r - 0.05, "inside it"
            assert push_out(g.map, s.x, s.y, s.r) == (s.x, s.y), "inside a wall"
            assert s.hp == s.j.health, "its own people aren't hurt"
        if n == 74:
            assert c.y < 42, "they don't stop it"


def test_it_runs_over_enemies_only_when_it_is_fast():
    for v, hurt in ((8.0, 50 * 0.85), (3.0, 0)):
        g = game(2)
        put(g, "p1", 30, 32)
        foe = put(g, "p2", 34.5, 34)
        c = ready(g)
        sit(g, c, "p1")
        c.v = v
        steer(g, "p1", D.FWD if v > 4 else 0, 12)
        assert foe.j.health - foe.hp == pytest.approx(hurt)


def test_it_hurts_nobody_in_a_safe_area():
    g = game(2)
    m = g.map
    tries = 0
    for x0, y0, w, h in m.safe:
        for side in range(4):
            for k in range(1, 8):
                for deep in (0.1, 0.3):
                    along = k / 8
                    x, y, a, out = ((x0 + w * along, y0 + deep, 0.0, (0, -1)), (x0 + w * along, y0 + h - deep, 0.0, (0, 1)),
                                    (x0 + deep, y0 + h * along, math.pi / 2, (-1, 0)), (x0 + w - deep, y0 + h * along, math.pi / 2, (1, 0)))[side]
                    foe = put(g, "p2", x, y)
                    foe.hp = foe.j.health
                    c = Car(g.field.next_id(), "car", g.soldiers["p1"].team, 0, 0)
                    c.done, c.a = 1.0, a
                    c.x, c.y = x + out[0] * (c.hw + 0.35) - math.cos(a) * (c.hl + 0.1), y + out[1] * (c.hw + 0.35) - math.sin(a) * (c.hl + 0.1)
                    c.v, c.vx, c.vy = 8.0, 8 * math.cos(a), 8 * math.sin(a)
                    for _ in range(6):
                        g.field.cars._meet(c)
                        c.x, c.y = c.x + c.vx / 30, c.y + c.vy / 30
                        foe.x, foe.y = x, y
                    tries += 1
                    assert foe.hp == foe.j.health, (x, y, side)
    assert tries == 4 * 4 * 7 * 2


def test_a_flag_under_a_parked_car_can_be_taken_from_beside_it():
    for side in (1, -1):
        g = game(2)
        g.t = 100
        c = ready(g)
        put(g, "p2", 20, 50)
        flag = g.mode.flags[0]
        flag.x, flag.y = c.x, c.y
        s = put(g, "p1", c.x, c.y + side * (c.hw + 0.45))
        run(g, 1)
        assert flag.by is s
    far = put(g, "p2", c.x, c.y - 2.4)
    flag.by, flag.x, flag.y = None, c.x, c.y
    s.x, s.y = 20, 50
    run(g, 1)
    assert flag.by is None and far.alive


def test_no_room_sounds_the_same_when_others_have_too_many():
    g = game(2)
    s = bay(g)
    for i in range(D.CARS_MAX):
        g.field.cars.all.append(Car(900 + i, "car", 50 + i, 30.0 + 6 * i, 34.0))
    assert g.field.cars.press(s) == "bay"


def test_two_cars_do_not_drive_through_each_other():
    g = game(1)
    c, q = ready(g, 30, 33.8), ready(g, 37, 33.8, math.pi)
    for _ in range(120):
        roll(g.map, c, D.FWD)
    assert min(math.hypot(c.x + i - q.x + j, c.y - q.y) for i in (1.2, 0, -1.2) for j in (1.2, 0, -1.2)) > 2.15 and c.v < 0.5


# ------------------------------------------------------------------ fighting
def test_bullets_and_plasma_do_a_quarter_and_rockets_200():
    for key, by in (("rifle", 2.5), ("plasma-rifle", 4.5), ("plasma", 21.25), ("launcher", 200)):
        g = game(2)
        s = put(g, "p2", 30, 27)
        put(g, "p1", 20, 50)
        c = ready(g)
        c.team = g.soldiers["p1"].team
        g.field.shoot(s.x, s.y, math.pi / 2, D.WEAPONS[key], s.team, s)
        run(g, 1.2)
        assert c.hp == pytest.approx(600 - by), key


def test_its_crew_is_safe_until_it_blows_up_and_then_dies():
    g = game(3)
    foe = put(g, "p3", 30, 27)
    put(g, "p1", 30, 32)
    put(g, "p2", 30, 31)
    together(g, "p1", "p2")
    c = ready(g, team=g.soldiers["p1"].team)
    sit(g, c, "p1", "p2")
    crew = [g.soldiers["p1"], g.soldiers["p2"]]
    for n in range(3):
        assert all(s.alive and s.hp == s.j.health for s in crew)
        g.field.shoot(foe.x, foe.y, math.pi / 2, D.WEAPONS["launcher"], foe.team, foe)
        run(g, 1.2)
    assert not g.field.cars.all and not any(s.alive or s.rides for s in crew)
    assert foe.kills == 2 and earned(foe, "smash") == 200 and earned(foe, "kill") == 200
    run(g, 10.5)
    assert all(s.alive and not s.rides for s in crew)


def test_a_rocket_turret_shoots_at_it_and_a_gun_turret_leaves_it_alone():
    from .test_siege_works import place
    for key, hits in (("turret-rocket", True), ("turret-gun", False)):
        g = game(2)
        s = engineer(g, "p2", 50, 34, **{key.replace("-", "_"): 1})
        put(g, "p1", 30, 32)
        assert place(g, s, key) == ""
        (b,) = g.field.works.all.values()
        b.done, b.hp = 1.0, b.b.health
        c = ready(g, 44, 34, team=g.soldiers["p1"].team)
        sit(g, c, "p1")
        s.x, s.y = 20, 50
        run(g, 2.4)
        assert (c.hp < 600) == hits and g.soldiers["p1"].hp == 100


def test_the_gun_on_top_and_nobody_but_the_gunner_fires():
    g = game(2)
    put(g, "p1", 30, 32)
    foe = put(g, "p2", 38, 34)
    foe.armour = 1.0
    c = ready(g)
    sit(g, c, "p1")
    hold(g, "p1", D.FIRE, 0.0, 30)
    assert foe.hp == 100, "who steers can't shoot"
    g.field.cars.seat(g.soldiers["p1"])
    hold(g, "p1", D.FIRE, 0.0, 30)
    assert c.v == 0
    assert 100 - foe.hp in (12 * 2, 12 * 3, 12 * 4) and c.gun == 0.0


def test_a_shot_meets_it_where_the_page_showed_it():
    g = game(1)
    c = ready(g)
    for n in range(8):
        c.trail.append((c.x + n * 0.27, c.y, 0.0))
    c.x += 7 * 0.27
    assert c.met(30 - 2.5, 30, 0, 8, 0) is None and c.met(30 - 2.3, 30, 0, 8, 7) is not None


def test_repair_pays_for_what_an_enemy_did_and_is_capped():
    g = game(5)
    crew = [engineer(g, f"p{i}", 29 + i * 0.9, 32.3) for i in range(1, 4)]
    foe = put(g, "p4", 20, 50)
    put(g, "p5", 20, 52)
    together(g, "p1", "p2", "p3")
    c = ready(g, team=crew[0].team)
    g.field.cars.harm(c, 100, foe, D.WEAPONS["rifle"], 0.0)
    was = crew[0].pack.money
    hold(g, "p1", D.HEAL, 0.0, 30)
    assert c.hp == pytest.approx(520, abs=1) and crew[0].pack.money - was == pytest.approx(10 + D.PAY, abs=1)
    for n in range(30):
        for s in crew:
            s.queue.append((100 + n, D.HEAL, 0.0))
        g.step(D.DT)
    assert c.hp == pytest.approx(550, abs=1.5)


# ------------------------------------------------------------------ what a page is told
def test_what_a_page_is_told_of_it():
    g = game(3)
    put(g, "p1", 30, 32)
    put(g, "p2", 38, 34)
    put(g, "p3", 20, 90)
    c = ready(g, team=g.soldiers["p1"].team)
    c.hp = 420
    sit(g, c, "p1")
    hold(g, "p1", D.FWD, 0.0, 3)
    views = {p: json.loads(g.view_text(Viewer(p))) for p in ("p1", "p2", "p3")}
    mine, foe = views["p1"], views["p2"]
    (id_, kind, x, y, a, gun, ours, done, paid, health, driver, gun_by), = mine["c"]
    assert (kind, ours, done, paid, health, driver, gun_by) == (1, 1, 100, 800, 70, g.soldiers["p1"].n, 0)
    assert mine["r"][0] == id_ and mine["r"][1] == 0 and mine["r"][2] == round(c.x * 1000) and mine["r"][5] == round(c.v * 1000)
    assert foe["c"][0][6] == 0 and foe["c"][0][9] == 100 and "r" not in foe
    assert "c" not in views["p3"], "out of sight"


def test_changing_a_hidden_one_changes_no_byte():
    texts = []
    for dx in (0.0, 1.3):
        g = game(2)
        put(g, "p1", 30, 32)
        put(g, "p2", 20, 90)
        c = ready(g, 30 + dx, 34)
        c.team = g.soldiers["p1"].team
        c.hp -= dx
        v = Viewer("p2")
        g.view_text(v)
        g.field.tell("dent", c.x, c.y, a=0, hard=1)
        g.field.cars.harm(c, 1000 if dx else 1, None, D.WEAPONS["rifle"], 0.0)
        g.step(D.DT)
        texts.append(g.view_text(v))
    assert texts[0] == texts[1]


def test_garbage_from_a_page():
    g = game(2)
    put(g, "p1", 30, 32)
    for m in ({"act": "car", "what": [1]}, {"act": "seat", "x": "a"}, {"act": ["car"]}):
        g.command("p1", m)
    assert [k for _, k, _ in g.soldiers["p1"].paid] == ["no"]


# ------------------------------------------------------------------ bots: they fight it, walk round it and jump from it, and leave it alone otherwise
def bots(g):
    return [s for p, s in g.soldiers.items() if p in g.bots]


def test_a_bot_walks_round_a_parked_car_and_never_rides():
    from arcade.games.siege_bots import Goal
    g = game(1, soldiers=2)
    put(g, "p1", 20, 90)
    (b,) = bots(g)
    c = ready(g, 30, 33.8, math.pi / 2 * 0)
    b.x, b.y, b.queue = 30.0, 31.0, type(b.queue)()
    brain = g.brains[b.pid]
    brain.shop_at = None
    g.bot_goal = lambda s: Goal(30.0, 37.0)
    for _ in range(8 * D.TICK):
        g.step(D.DT)
        if math.hypot(b.x - 30, b.y - 37) < 1.2:
            break
    else:
        raise AssertionError((b.x, b.y))
    assert not b.rides and c.seats == [None, None]


def test_a_bot_shoots_at_a_car_with_somebody_in_it_and_jumps_from_it():
    g = game(1, soldiers=2, bot_skill="hard")
    put(g, "p1", 30, 32)
    (b,) = bots(g)
    b.x, b.y = 38.0, 34.0
    g.brains[b.pid].shop_at = None
    c = ready(g, team=g.soldiers["p1"].team)
    sit(g, c, "p1")
    hold(g, "p1", 0, 0.0, 90)
    assert c.hp < 600
    c.v, c.vx = 6.0, 6.0
    b.x, b.y = c.x + 7, c.y + 0.3
    way = g.brains[b.pid]._flees(g.field)
    assert way is not None and way[1] > 0.9, "to the side it is on already"
    c.v = c.vx = 2.0
    assert g.brains[b.pid]._flees(g.field) is None
