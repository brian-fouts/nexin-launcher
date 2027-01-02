"""Nexin Siege, plan step 4: every gun, grenades, rockets and their blasts, healing, and bots with all of it."""
import math

import pytest

from arcade.games import siege_bots
from arcade.games import siege_data as D
from arcade.games.siege_field import Lob, Shot
from arcade.games.siege_map import WALL

from .test_siege_play import game, hold, put, send

HALL = (50.5, 56.5)


def armed(key, n=2, teams=None):
    """p1 with this gun in hand, on open floor."""
    g = game(n, teams=teams)
    s = put(g, "p1", 46, 56.5)
    s.pack.money = 9999
    off, D.OFF = D.OFF, frozenset()  # the guns that aren't sold yet work already
    job = next(j for j in D.JOBS if j in D.WEAPONS[key].who)
    s.pack.set_job(job)
    if key not in s.pack.carried:
        assert s.pack.buy(key)
    D.OFF = off
    s.dress()
    s.draw(s.pack.carried.index(key))
    return g, s


# ------------------------------------------------------------------ guns
@pytest.mark.parametrize("key, shots, harm", [("rifle", 12, 8.5), ("battle", 5, 22.95), ("smg", 19, 5.525), ("hmg", 12, 8.5), ("pistol", 15, 6.8)])
def test_how_many_hits_kill_a_rifleman_with_a_vest(key, shots, harm):
    g, s = armed(key)
    o = put(g, "p2", 49, 56.5)
    w = D.WEAPONS[key]
    hits = 0
    while o.alive:
        was = o.hp
        g.shoot_at = None
        g.field.harm(o, w.damage, 0.0, s, o.x, o.y)
        hits += 1
        assert was - o.hp == pytest.approx(min(harm, was))
    assert hits == shots


def test_a_shotgun_kills_in_three_close_shots_and_is_weak_far_away():
    got = {}
    for gap in (1.5, 5.5):
        g, s = armed("shotgun")
        o = put(g, "p2", 46 + gap, 56.5)
        hold(g, "p1", D.FIRE, 0.0, 1)
        hold(g, "p1", 0, 0.0, 25)
        got[gap] = 100 - o.hp
    assert got[1.5] == pytest.approx(7 * 7 * 0.85) and 0 < got[5.5] < got[1.5] / 1.5


def test_every_gun_shoots_as_fast_as_it_should_and_empties_into_the_next():
    for key, w in D.WEAPONS.items():
        g, s = armed(key)
        put(g, "p2", 5, 95)
        fired = []
        shoot = g.field.shoot
        g.field.shoot = lambda *a, f=shoot, out=fired, **k: (out.append(g.field.steps), f(*a, **k))
        s.ammo = w.magazine
        steps = min(90, round(w.magazine / w.rate * 30))
        hold(g, "p1", D.FIRE, math.pi / 2, steps)
        assert len(fired) / w.pellets == pytest.approx(min(w.magazine, steps / 30 * w.rate), abs=1.01), key
    g, s = armed("launcher")
    put(g, "p2", 5, 95)
    s.ammo, s.spare = 1, 0
    hold(g, "p1", D.FIRE, math.pi / 2, 20)
    assert s.w.name == "Machine gun"  # nothing left: the next gun that has something


def test_changing_guns_to_and_fro_is_no_way_to_shoot_sooner():
    g = game(1)
    s = put(g, "p1", 48, 56.5)
    s.pack.money = 999
    assert s.pack.buy("shotgun")
    s.dress()
    gun, fired, shoot = D.WEAPONS["shotgun"], [], g.field.shoot
    g.field.shoot = lambda x, y, a, w, *r, **k: (fired.append((g.field.steps, w.name)), shoot(x, y, a, w, *r, **k))
    while s.w is not gun:
        hold(g, "p1", D.SWAP)
        hold(g, "p1", 0, 0.0, 15)
    for _ in range(6):  # shoots, changes, shoots, changes back, as fast as it goes
        hold(g, "p1", D.FIRE, 0.0, 1)
        hold(g, "p1", D.SWAP)
        hold(g, "p1", D.FIRE, 0.0, 13)
        hold(g, "p1", D.SWAP)
        hold(g, "p1", D.FIRE, 0.0, 13)
    at = sorted({n for n, name in fired if name == gun.name})
    assert len(at) > 3 and min(b - a for a, b in zip(at, at[1:])) >= int(30 / gun.rate)
    assert any(name != gun.name and n - at[0] < 30 / gun.rate for n, name in fired if n > at[0])  # the next gun itself isn't held up


def test_a_shot_hurts_no_teammate_and_the_machine_gun_slows_who_fires_it():
    g, s = armed("hmg", 2, [0, 0])
    o = put(g, "p2", 49, 56.5)
    x = s.x
    hold(g, "p1", D.FIRE | D.LEFT, 0.0, 15)
    assert o.hp == 100 and x == pytest.approx(s.x) and math.hypot(s.vx, s.vy) == pytest.approx(2.55, abs=0.05)


# ------------------------------------------------------------------ grenades and rockets
def boom(g, s, x, y):
    q = Lob(g.field.next_id(), s, 0.0)
    q.x, q.y, q.vx, q.vy = x, y, 0.0, 0.0
    dead = []
    g.field.grid.rebuild(g.field.bodies.values(), 1.0)
    g.field._boom(q, dead)
    return dead


def test_a_grenade_flies_to_where_you_point_and_goes_off_after_a_second_and_a_half():
    g = game(2)
    s = put(g, "p1", 46, 56.5)
    o = put(g, "p2", 52, 56.5)
    g.command("p1", {"n": 0, "k": [D.THROW], "a": [0.0], "d": 6})
    g.step(D.DT)
    assert s.grenades == 2 and s.kg == 16 and len(g.field.lobs) == 1
    for _ in range(40):
        g.step(D.DT)
    assert g.field.lobs[0].x == pytest.approx(52, abs=0.05) and o.hp == 100
    for _ in range(6):
        g.step(D.DT)
    assert not g.field.lobs and o.hp == pytest.approx(100 - 60 * 0.85)
    assert any('"boom"' in e[3] for e in g.events)


def test_a_grenade_goes_no_further_than_a_throw_and_not_out_of_a_safe_area():
    g = game(2)
    s = put(g, "p1", 46, 56.5)
    g.command("p1", {"n": 0, "k": [D.THROW], "a": [0.0], "d": 90})
    for _ in range(40):
        g.step(D.DT)
    assert g.field.lobs[0].x <= 46 + D.LOB_REACH + 0.01
    put(g, "p1", 80, 20.5)
    s.thrown = s.up = 0
    hold(g, "p1", D.THROW)
    assert len(g.field.lobs) == 1


def test_a_blast_hurts_less_further_away_and_who_threw_it_and_his_team_as_much():
    g = game(3, teams=[0, 1, 0])
    a, b, c = put(g, "p1", 50, 56.5), put(g, "p2", 52, 56.5), put(g, "p3", 50.5, 57)
    boom(g, a, 50, 56.5)
    assert a.hp == pytest.approx(100 - 60 * 0.85)
    assert c.hp == pytest.approx(100 - (60 - 40 * (math.hypot(0.5, 0.5) - 0.4) / 3) * 0.85)
    near = 2 - 0.4
    assert b.hp == pytest.approx(100 - (60 - 40 * near / 3) * 0.85)
    b.hp = 1
    assert boom(g, a, 52, 56.5) == [(b, a, 9)] and a.kills == 1


def test_who_kills_his_own_gets_nothing_for_it_nor_his_medic_for_the_wound():
    g = game(3, teams=[0, 1, 0])
    a, b, c = put(g, "p1", 46, 56.5), put(g, "p2", 56, 56.5), put(g, "p3", 50, 56.5)
    boom(g, a, 50, 56.5)
    assert c.wound == 0 and c.harm == {} and g.field.mend(c, 10) == 0
    c.hp = 1
    money = a.money
    put(g, "p1", 46, 56.5)
    q = Lob(g.field.next_id(), a, 0.0)
    q.x, q.vx, q.vy, q.left = 50, 0.0, 0.0, 1
    g.field.lobs.append(q)
    g.step(D.DT)
    assert not c.alive and a.kills == 0 and a.money - money <= D.PAY and c.deaths == 1


def test_a_rocket_spares_its_own_side_as_before():
    g = game(3, teams=[0, 1, 0])
    a, c = put(g, "p1", 50, 56.5), put(g, "p3", 50.5, 57)
    q = Shot(g.field.next_id(), 50, 56.5, 0.0, D.WEAPONS["launcher"], 0, a)
    g.field.grid.rebuild(g.field.bodies.values(), 1.0)
    g.field._boom(q, [])
    assert c.hp == 100 and 100 > a.hp > 100 - 31 * 0.85


def test_walls_stop_a_blast():
    """Right behind a wall a metre thick, all over the map: not a scratch. As near through the open: hurt."""
    g = game(2)
    a, o, m = g.soldiers["p1"], g.soldiers["p2"], g.map
    put(g, "p1", 5, 95)
    behind = 0
    for y in range(8, 92):
        for x in range(8, 92):
            if all(m.at(x, y + d) == WALL and m.at(x - 1, y + d) == m.at(x + 1, y + d) == m.at(x + 2, y + d) == 0 for d in range(-2, 3)) and not m.is_haven(x + 1.5, y):
                put(g, "p2", x + 1.5, y + 0.5)
                o.hp, o.alive = 100, True
                boom(g, a, x - 0.3, y + 0.5)
                assert o.hp == 100, (x, y)
                boom(g, a, x + 2.9, y + 0.5)
                assert o.hp < 65
                behind += 1
    assert behind > 12


def test_nobody_is_hurt_in_a_safe_area():
    g = game(2)
    o = put(g, "p2", 80, 20.5)
    boom(g, g.soldiers["p1"], 80, 20.5)
    assert o.hp == 100


def test_a_rocket_hurts_who_it_hits_most_and_goes_off_at_a_wall():
    g, s = armed("launcher")
    o = put(g, "p2", 52, 56.5)
    hold(g, "p1", D.FIRE, 0.0, 1)
    hold(g, "p1", 0, 0.0, 30)
    assert o.hp == pytest.approx(100 - 80 * 0.85)
    put(g, "p2", 5, 95)
    booms, tell = [], g.field.tell
    g.field.tell = lambda k, x, y, **o: (booms.append((x, y)) if k == "boom" else None, tell(k, x, y, **o))
    s.cool = s.up = s.reload = 0
    s.ammo = 1
    hold(g, "p1", D.FIRE, math.pi / 2, 1)
    hold(g, "p1", 0, math.pi / 2, 45)
    assert len(booms) == 1 and g.map.at(int(booms[0][0]), int(booms[0][1])) != WALL and not g.field.shots


def test_only_who_sees_the_place_hears_of_a_blast():
    from .test_siege import twins
    (a, va), (b, vb) = twins()
    boom(b, b.soldiers["p2"], 46.5, 45.5)
    b.soldiers["p2"].hp = 100
    assert a.view_text(va) == b.view_text(vb)


# ------------------------------------------------------------------ healing
def medic(n=2, teams=(0, 0)):
    g = game(n, teams=list(teams))
    s = put(g, "p1", *HALL)
    s.pack.set_job("medic")
    s.dress()
    return g, s


def test_a_medic_heals_a_teammate_beside_him_and_is_paid_only_for_what_enemies_did():
    g, s = medic(3, (0, 0, 1))
    o, foe = put(g, "p2", 52, 56.5), put(g, "p3", 5, 95)
    o.hp = 50.0  # by himself: nobody pays for that
    was = s.pack.money
    hold(g, "p1", D.HEAL, 0.0, 30)
    assert o.hp == pytest.approx(58, abs=0.4) and s.pack.money - was <= 1.26 and s.energy == pytest.approx(92, abs=0.5)
    g.field.harm(o, 10, 0.0, foe, o.x, o.y)
    was, hp = s.pack.money, o.hp
    hold(g, "p1", D.HEAL, 0.0, 30)
    assert s.pack.money - was == pytest.approx((o.hp - hp) * 0.8, abs=1.3)


def test_he_heals_the_living_only_and_nobody_comes_back():
    g, s = medic()
    o = put(g, "p2", 51.5, 56.5)
    g.field.harm(o, 500, 0.0, None, o.x, o.y)
    hold(g, "p1", D.HEAL, 0.0, 60)
    assert not o.alive and o.hp == 0 and s.heal == 0 and s.energy == 100


@pytest.mark.parametrize("what", ["enemy", "far", "wall", "rifleman", "firing", "whole"])
def test_whom_he_cannot_heal(what):
    g, s = medic(2, (0, 1) if what == "enemy" else (0, 0))
    o = put(g, "p2", 52, 56.5)
    o.hp = 40.0
    if what == "far":
        put(g, "p2", 53.9, 56.5)
    if what == "wall":
        put(g, "p1", 38.5, 45.5)
        put(g, "p2", 41.2, 45.5)
        assert not g.field.clear(38.5, 45.5, 41.2, 45.5)
    if what == "rifleman":
        s.pack.set_job("rifleman")
        s.dress()
    if what == "whole":
        o.hp = 100.0
    was = o.hp
    hold(g, "p1", D.HEAL | (D.FIRE if what == "firing" else 0), math.pi, 15)
    assert o.hp == was


def test_alone_he_heals_himself_half_as_fast_and_slowly_on_his_feet():
    g, s = medic(1, (0,))
    s.hp = 50.0
    hold(g, "p1", D.HEAL | D.RIGHT, 0.0, 15)
    assert s.hp == pytest.approx(52, abs=0.3) and math.hypot(s.vx, s.vy) == pytest.approx(D.JOBS["medic"].top * 0.6, abs=0.05)


def test_three_medics_heal_one_no_faster_than_twelve_a_second():
    g, s = medic(4, (0, 0, 0, 0))
    o = put(g, "p4", 52, 56.5)
    for i, p in enumerate(("p2", "p3")):
        m = put(g, p, 51, 55.5 + i)
        m.pack.set_job("medic")
        m.dress()
    o.hp = 10.0
    for _ in range(30):
        for p in ("p1", "p2", "p3"):
            send(g, p, D.HEAL)
        g.step(D.DT)
    assert o.hp == pytest.approx(22, abs=0.8)


def test_a_medkit_gives_forty_in_four_seconds_and_a_hit_ends_it():
    g = game(2)
    s = put(g, "p1", *HALL)
    s.pack.kits, s.hp = 2, 30.0
    hold(g, "p1", D.KIT)
    hold(g, "p1", 0, 0.0, 125)
    assert s.hp == pytest.approx(70) and s.pack.kits == 1
    s.hp = 30.0
    hold(g, "p1", D.KIT)
    hold(g, "p1", 0, 0.0, 30)
    g.field.harm(s, 1, 0.0, g.soldiers["p2"], s.x, s.y)
    was = s.hp
    hold(g, "p1", 0, 0.0, 30)
    assert s.hp == was and s.pack.kits == 0
    hold(g, "p1", D.KIT)
    assert not s.kitting


# ------------------------------------------------------------------ bots
def brain(g, pid, job="rifleman"):
    s = g.soldiers[pid]
    s.pack.set_job(job)
    s.dress()
    b = siege_bots.Brain(s, g.rng, D.BOT_SKILL["normal"])
    b.shop_at = None
    g.brains[pid] = b
    g.bots.add(pid)
    return b


def test_a_bot_medic_walks_to_a_hurt_teammate_and_heals_him():
    g = game(2, teams=[0, 0])
    o = put(g, "p2", 47, 56.5)
    put(g, "p1", 53, 56.5)
    b = brain(g, "p1", "medic")
    o.hp = 40.0
    for _ in range(6 * 30):
        g.step(D.DT)
    assert o.hp > 60 and math.hypot(b.s.x - o.x, b.s.y - o.y) < 3.2


def test_a_bot_uses_a_medkit_once_nobody_is_in_sight():
    g = game(2)
    put(g, "p2", 5, 95)
    s = put(g, "p1", *HALL)
    brain(g, "p1")
    s.hp, s.pack.kits = 45.0, 1
    for _ in range(3 * 30):
        g.step(D.DT)
    assert s.pack.kits == 0 and s.hp > 55


def test_a_bot_throws_only_at_somebody_it_has_seen():
    """Behind a wall, never seen: no grenade, whatever the dice say."""
    g = game(2)
    put(g, "p1", 38.5, 45.5)
    o = put(g, "p2", 46.5, 45.5)
    b = brain(g, "p1")
    b.skill = {**b.skill, "throws": 1.0} if hasattr(b, "skill") else b.skill
    b.hides = True
    for _ in range(60):
        put(g, "p1", 38.5, 45.5)
        put(g, "p2", 46.5, 45.5)
        g.step(D.DT)
    assert not g.field.lobs and b.s.grenades == 3 and o.hp == 100


def test_a_bot_heavy_takes_the_launcher_at_a_distance_and_the_machine_gun_close_up():
    g = game(2)
    b = brain(g, "p1", "heavy")
    b.s.pack.money = 999
    b.s.pack.buy("launcher")
    b.s.dress()
    assert [b._gun(d) for d in (9.0, 2.0)] == ["launcher", "hmg"]
    b.s.pack.guns["launcher"].ammo = b.s.pack.guns["launcher"].spare = 0
    b.s.dress()
    b.s.draw(1)
    assert b._gun(9.0) == "hmg"


def test_a_bot_draws_the_shotgun_close_up_and_keeps_it_a_little_longer():
    g = game(2)
    b = brain(g, "p1", "rifleman")
    b.s.pack.money = 999
    b.s.pack.buy("shotgun")
    b.s.dress()
    b.s.draw(b.s.pack.carried.index("rifle"))
    assert [b._gun(d) for d in (3.0, 4.0)] == ["shotgun", "rifle"]
    b.s.draw(b.s.pack.carried.index("shotgun"))
    assert [b._gun(d) for d in (4.0, 5.0)] == ["shotgun", "rifle"]


def test_a_bot_pauses_as_much_with_a_slow_gun_as_with_a_fast_one():
    """A slow gun gets ready in the pauses between bursts; fired like that it would lose nothing by them."""
    k = D.BOT_SKILL["normal"]
    part = sum(k["on"]) / (sum(k["on"]) + sum(k["off"]))
    g, s = armed("shotgun")
    o = put(g, "p2", 48.5, 56.5)
    b = siege_bots.Brain(s, g.rng, k)
    b._see = lambda field, t: (b.memory.saw(o.n, t, o.x, o.y, 0.0, 0.0, first=-9.0, safe=False), setattr(b, "foe", o.n))
    shots, steps = 0, 40 * 30
    for i in range(steps):
        s.x, s.y, s.vx, s.vy, s.ammo, o.hp, o.alive = 46, 56.5, 0.0, 0.0, 6, 100, True
        t = i / 30
        if i % 6 == 0:
            b.think(g.field, t, None)
            b.want, b.miss = "shotgun", 0.0
        b.steer(g.field, t)
        if s.keys & D.FIRE and s.cool <= 0:
            shots += 1
            s.cool = 1 / s.w.rate
        s.cool -= 1 / 30
    assert shots / (steps / 30) == pytest.approx(s.w.rate * part, rel=0.15)
