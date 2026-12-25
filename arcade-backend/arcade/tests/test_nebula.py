"""Nexin Nebula: flight, docks, guns, blasts, kills, gold, the shop and the end of a match (docs/arcade/nexin-nebula.md
"Rules"; docs/tech/nexin-nebula.md S1-S7, T7-T9). Small scripted scenes, each also across the seams and in a corner; the
station has its own file, and so have joining (J) and what each player may know (V)."""
import json
import math
import random
import tracemalloc

import pytest

from arcade import catalog
from arcade.games import nebula, nebula_data as D, nebula_math as M
from arcade.games.nebula import DEAD, DOCKED, FLYING, NEVER
from arcade.games.nebula_wrap import diff, norm
from arcade.tests.nebula_kit import DT, OFF, ON, PLACES, at, fit, game, own_station, put, quiet_guns, run, shoot, team

at_every_place = pytest.mark.parametrize("px,py", PLACES, ids=["middle", "seam-x", "seam-y", "corner"])


def duel(px=3000.0, py=1000.0, gap=150.0, me="scout", foe="scout", up=False, parts=0, foes=1):
    """A ship at (px - gap / 2) aiming right at a ship at (px + gap / 2)."""
    g = game()
    a, b = team(g, 0)[0], team(g, 1)[0]
    fit(g, a, me, up, parts), fit(g, b, foe)
    put(g, a, px - gap / 2, py, dist=gap)
    put(g, b, px + gap / 2, py)
    return g, a, b


# ================================================================================================ settings (S8)
@pytest.mark.parametrize("raw,want", [
    ({}, (2, 100, 30, "normal")), ({"teams": "3", "kill_limit": 47, "time_limit": 12, "bot_skill": "hard"}, (3, 47, 12, "hard")),
    ({"teams": 4, "kill_limit": 5, "time_limit": 999}, (4, 20, 60, "normal")),
    ({"teams": "5", "kill_limit": "x", "time_limit": None, "bot_skill": "god"}, (2, 100, 30, "normal")),
    ({"teams": True, "kill_limit": True, "time_limit": [], "bot_skill": ["easy"]}, (2, 100, 30, "normal")),
    ({"teams": 2.5, "kill_limit": float("nan"), "time_limit": float("inf"), "bot_skill": 3}, (2, 100, 30, "normal")),
    ({"teams": [2], "kill_limit": 10 ** 400, "time_limit": "45"}, (2, 100, 45, "normal")), (None, (2, 100, 30, "normal")),
])
def test_settings_are_checked_and_otherwise_kept(raw, want):
    s = nebula.settings_ok(raw)
    assert (s["teams"], s["kill_limit"], s["minutes"], s["bot_skill"]) == want
    g = nebula.Game(raw, random.Random(1))
    assert g.nteams * g.per_team == len(g.ships) == 12


def test_the_forms_limits_are_the_servers():
    form = {f["key"]: f for f in catalog.GAMES["nexin-nebula"].schema}
    for key, rule in (("kill_limit", D.KILL_LIMIT), ("time_limit", D.MINUTES)):
        assert {k: form[key].get(k) for k in rule} == rule and "step" not in form[key]


def test_every_limit_the_form_takes_reaches_the_match_unchanged():
    for kills in range(D.KILL_LIMIT["min"], D.KILL_LIMIT["max"] + 1):
        assert nebula.settings_ok({"kill_limit": kills})["kill_limit"] == kills
    for minutes in range(D.MINUTES["min"], D.MINUTES["max"] + 1):
        assert nebula.settings_ok({"time_limit": minutes})["minutes"] == minutes
    g = nebula.Game({"kill_limit": 25, "time_limit": 7}, random.Random(1))
    assert (g.static()["killLimit"], g.static()["minutes"]) == (25, 7)  # what the page shows
    g.begin()
    g.score[0] = 24
    g.step(DT)
    assert not g.result
    g.score[0] = 25
    g.step(DT)
    assert g.result
    g = nebula.Game({"kill_limit": 25, "time_limit": 7}, random.Random(1))
    g.begin()
    g.t = 7 * 60 - 1
    g.step(DT)
    assert not g.result
    g.t = 7 * 60
    g.step(DT)
    assert g.result


# ================================================================================================ flight and docks
@at_every_place
def test_flight_is_the_same_everywhere(px, py):
    g = game()
    s = put(g, g.ships[0], px - 40, py + 30, 200, -150)
    s.mx, s.my = 0.6, -0.8
    x, y, vx, vy = 0.0, 0.0, 200.0, -150.0
    for _ in range(30):
        g.step(DT)
        vx, vy = M.fly(vx, vy, 0.6, -0.8, s.thrust, s.top, DT)
        x, y = x + vx * DT, y + vy * DT
    assert (diff(norm(px - 40), s.x), diff(norm(py + 30), s.y)) == (pytest.approx(x), pytest.approx(y))
    assert 0 <= s.x < 6000 and 0 <= s.y < 6000


@pytest.mark.parametrize("teams", D.TEAM_COUNTS)
def test_everyone_starts_docked_and_the_first_thrust_launches_at_full_speed(teams):
    g = game(teams)
    s = g.ships[0]
    run(g, 2)
    assert all(o.state == DOCKED and at(o, *g.docks[o.team]) < D.DOCK_R - o.r and (o.vx, o.vy) == (0, 0) for o in g.ships)
    spots = {(round(o.x), round(o.y)) for o in g.ships}
    assert len(spots) == 12
    for t, (x, y) in enumerate(g.docks):  # the seats fill from the dock's open side, the one towards the station
        out = math.atan2(diff(y, D.STATION_Y), diff(x, D.STATION_X))
        turned = [abs(math.remainder(math.atan2(diff(y, o.y), diff(x, o.x)) - out, math.tau)) for o in team(g, t)]
        assert turned[0] == pytest.approx(0, abs=1e-6) and turned == pytest.approx(sorted(turned), abs=1e-6)
    s.aim, s.mx, s.my = 0.5, 0, 1.0
    g.step(DT)
    assert s.state == FLYING and math.hypot(s.vx, s.vy) == pytest.approx(s.top) and math.atan2(s.vy, s.vx) == pytest.approx(0.5)


def test_leaving_the_ring_protects_for_two_seconds_or_until_you_shoot():
    for shooting in (False, True):
        g = game()
        s = g.ships[0]
        s.aim, s.mx = 0.0, 1.0
        while s.ring is not None:
            assert not g.protected(s)
            g.step(DT)
        s.mx = 0
        assert g.protected(s)
        if shooting:
            shoot(g, s)
            assert not g.protected(s)
        else:
            run(g, 1.9)
            assert g.protected(s)
            run(g, 0.2)
            assert not g.protected(s)


def test_a_protected_ship_takes_no_damage_and_no_shove():
    g, a, b = duel(me="dreadnought", up=True)
    b.protected_until = g.t + 60
    shoot(g, a, 0, 1.5)
    assert b.hull == b.hull_max and (b.vx, b.vy) == (0, 0)


@pytest.mark.parametrize("cls,up", [(c, u) for c in D.CLASSES for u in (False, True)])
def test_nothing_is_shot_into_or_out_of_a_docks_ring(cls, up):
    """Own ring or another's, shots, beams and blasts alike."""
    for ring in (0, 1):
        g = game()
        x, y = g.docks[ring]
        a, b = fit(g, team(g, 0)[0], cls, up), fit(g, team(g, 1)[0])
        inside, outside = (x, y + D.DOCK_R - 5), (x, y + D.DOCK_R + 60)
        put(g, a, *outside, aim=-math.pi / 2, dist=62)  # in from outside: bursts right at the ring
        put(g, b, *inside)
        shoot(g, a, 1.6, 2)
        assert b.hull == b.hull_max and (b.vx, b.vy) == (0, 0)
        put(g, a, *inside, aim=math.pi / 2)  # out from inside
        put(g, b, *outside)
        assert g.shots == []
        a.fire = True
        for _ in range(60):
            g.step(DT)
            assert g.shots == [] and a.charge == 0
        assert b.hull == b.hull_max


# ================================================================================================ guns
@at_every_place
@pytest.mark.parametrize("cls,up", [(c, u) for c in D.CLASSES for u in (False, True)])
def test_every_gun_does_its_damage_everywhere(cls, up, px, py):
    """One direct hit: the damage in the table, less armor; the same in the middle, across the seams and in the corner."""
    gun = D.CLASSES[cls]["guns"][up]
    w = D.WEAPONS[gun]
    g, a, b = duel(px, py, me=cls, foe="dreadnought", up=up)
    b.r = 15  # a small target, so a near miss couldn't pass for a hit
    if w["kind"] == "beam":
        shoot(g, a, 0.5)
        want = sum(w["dmg"] * DT * M.heat_bonus(gun, k * DT) for k in range(15))
    else:
        shoot(g, a, w.get("charge", 0) + 2 * DT if "charge" in w else 0, 1.0)
        want = w["dmg"]
    assert b.hull_max - b.hull == pytest.approx(M.armored(want, "dreadnought", bool(w.get("pierce"))), rel=1e-6)
    assert g.shots == [] and b.hits[a.who][3] == gun


@at_every_place
def test_no_shot_turns_after_launch(px, py):
    g = game()
    a = fit(g, team(g, 0)[0], "frigate")
    for i, foe in enumerate(team(g, 1)):  # ships all around, drifting: nothing may bend its way
        put(g, foe, px + 200 * math.cos(i), py + 150 + 200 * math.sin(i), 50, 50)
    put(g, a, px - 100, py - 60, vx=300, vy=200, aim=-0.3)  # its own drift doesn't bend it either
    a.click_at = g.t
    g.step(DT)
    b = g.shots[0]
    x0, y0 = b.x, b.y
    assert (x0, y0) == (a.x, a.y)
    far = 0
    while b in g.shots:
        dx, dy = diff(x0, b.x), diff(y0, b.y)
        assert math.hypot(dx, dy) >= far
        far = math.hypot(dx, dy)
        assert far == 0 or math.atan2(dy, dx) == pytest.approx(-0.3)
        assert (b.ux, b.uy) == (math.cos(-0.3), math.sin(-0.3))
        g.step(DT)


@pytest.mark.parametrize("gun_of", [("scout", False), ("fighter", False), ("fighter", True), ("frigate", False)])
def test_range_counts_from_the_ship(gun_of):
    cls, up = gun_of
    w = D.WEAPONS[D.CLASSES[cls]["guns"][up]]
    for extra, hits in ((-8, True), (8, False)):
        g, a, b = duel(gap=w["range"] + 15 + w["r"] + extra, me=cls, up=up)
        shoot(g, a, w.get("charge", 0) + 2 * DT if "charge" in w else 0, 2)
        assert (b.hull < b.hull_max) is hits


def test_a_railgun_shot_at_80_px_a_tick_never_jumps_a_scout():
    """T8: swept, in the target's own frame, wherever the ticks fall and however it flies."""
    for gap in range(200, 281, 7):
        g, a, b = duel(gap=gap, me="fighter", up=True)
        b.vy = 340.0
        t = gap / 2400
        a.aim = math.atan2(340 * (t + 1 * DT), gap)  # leads it: the shot leaves at the end of the tick it is fired in
        a.charge = 1.0
        b.y = b.py = norm(b.y)
        g.step(DT)
        run(g, 0.4)
        assert b.hull < b.hull_max, gap


def test_the_railgun_goes_through_every_ship_in_line_once():
    g = game()
    a = put(g, fit(g, team(g, 0)[0], "fighter", True), 2000, 1000)
    line = [put(g, fit(g, s, "dreadnought"), 2100 + 90 * i, 1000) for i, s in enumerate(team(g, 1)[:4])]
    shoot(g, a, 1.1, 0.5)
    assert [s.hull_max - s.hull for s in line] == [100] * 4  # ignores armor, one hit each


def test_a_cannon_shot_stops_at_the_first_ship_and_passes_friends():
    g = game()
    a, friend = team(g, 0)[:2]
    put(g, fit(g, a, "fighter"), 2000, 1000)
    put(g, friend, 2080, 1000)
    b, c = (put(g, s, x, 1000) for s, x in zip(team(g, 1), (2200, 2300)))
    shoot(g, a, 0, 1)
    assert friend.hull == friend.hull_max and b.hull < b.hull_max and c.hull == c.hull_max


def test_the_needle_gun_hurts_more_with_every_hit_until_a_miss():
    g, a, b = duel(me="scout", foe="dreadnought", up=True)
    took, was = [], b.hull
    a.fire = True
    for _ in range(60):
        g.step(DT)
        if b.hull < was:
            took.append(round((was - b.hull) / 6, 3))
            was = b.hull
    assert took[:14] == [1, 1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.4, 2.6, 2.8, 3.0, 3.2, 3.4, 3.4]  # no armor counted
    a.aim = 1.0
    run(g, 1.0)  # these miss
    a.aim, was = 0.0, b.hull
    while b.hull == was:
        g.step(DT)
    assert was - b.hull == pytest.approx(6)


def test_the_needle_streak_starts_again_on_another_ship():
    g, a, b = duel(up=True, foe="dreadnought")
    shoot(g, a, 0.6, 0.5)
    assert a.run[2] > 3
    c = put(g, team(g, 1)[1], a.x, a.y + 100)
    a.aim = math.pi / 2
    shoot(g, a, 0, 0.5)
    assert c.hull_max - c.hull == pytest.approx(6) and a.run == (c.i, c.life, 1)


def test_the_focusing_beam_heats_on_one_ship_and_cools_off_it():
    g, a, b = duel(me="interceptor", foe="dreadnought", up=True)
    b.hull = b.hull_max = 1e6
    shoot(g, a, 6)
    assert M.heat_bonus(a.gun, a.heat[2]) == 2.0
    a.heat = (*a.heat[:2], 3.0)
    run(g, 1)  # not firing: cools as fast as it heats
    assert a.heat[2] == pytest.approx(2.0, abs=0.05)
    c = put(g, team(g, 1)[1], a.x, a.y + 100)
    a.aim = math.pi / 2
    shoot(g, a, DT)
    assert a.heat[:2] == (c.i, c.life) and a.heat[2] == pytest.approx(DT)


@pytest.mark.parametrize("cls,up", [(c, u) for c in D.CLASSES for u in (False, True) if c != "interceptor"])
def test_fire_rate_over_ten_seconds(cls, up):
    g = game()
    s = put(g, fit(g, g.ships[0], cls, up), 3000, 1000)
    w = D.WEAPONS[s.gun]
    n = g._shot_id
    for _ in range(300):
        s.fire = not ("charge" in w and s.charge >= w["charge"] - 1e-9)
        g.step(DT)
        s.vx = s.vy = 0
    assert g._shot_id - n == pytest.approx(10 * w["rate"], abs=1.01)


def test_the_railgun_only_fires_a_full_charge_and_plasma_any():
    g = game()
    s = put(g, fit(g, g.ships[0], "fighter", True), 3000, 1000)
    shoot(g, s, 0.8, DT)
    assert g.shots == [] and s.charge == 0
    shoot(g, s, 5.0, DT)  # held longer than it takes: waits, full
    assert [b.dmg for b in g.shots] == [100]
    for held, dmg, r in ((0, 40, 8), (0.6, 92, 12), (3, 145, 16)):
        g = game()
        s = put(g, fit(g, g.ships[0], "gunship", True), 3000, 1000)
        shoot(g, s, held, DT)
        assert [(round(b.dmg), round(b.r)) for b in g.shots] == [(dmg, r)]


def test_shells_burst_where_you_aimed_and_missiles_fly_on():
    for cls, bursts in (("gunship", True), ("dreadnought", True), ("frigate", False)):
        g = game()
        s = put(g, fit(g, g.ships[0], cls), 3000, 1000, dist=200)
        shoot(g, s)
        b = g.shots[0]
        while b in g.shots:
            g.step(DT)
        blasts = [e for e in g.fx if e["k"] == "blast"]
        assert bool(blasts) is bursts
        gone = diff(3000, b.x)
        assert gone == pytest.approx(200 if bursts else D.WEAPONS["missile"]["range"], abs=1)


def test_missiles_speed_up():
    g = game()
    s = put(g, fit(g, g.ships[0], "frigate"), 3000, 1000)
    shoot(g, s)
    b, t = g.shots[0], 0
    while b in g.shots:
        g.step(DT)
        t += DT
    assert t == pytest.approx(M.flight_time("missile", 600), abs=2 * DT) and b.speed == pytest.approx(1000, abs=30)


def test_a_click_sets_off_the_remote_warhead_and_never_fires_a_second():
    g = game()
    a, b = fit(g, team(g, 0)[0], "frigate", True), team(g, 1)[0]
    put(g, a, 2000, 1000)
    put(g, b, 2200, 1080)  # 80 off the line of flight
    shoot(g, a, 0, 0.35)
    m = g.shots[0]
    d = at(b, m.x, m.y)
    assert b.hull == b.hull_max and d < 115 + 15
    a.click_at = g.t
    g.step(DT)
    assert g.shots == [] and 0 < b.hull_max - b.hull < 0.5 * b.hull_max
    n = g._shot_id
    a.fire = True  # the button still down from that click: the next one comes when it has reloaded
    run(g, 0.5)
    assert g._shot_id == n
    run(g, 1.2)
    assert g._shot_id == n + 1 and len(g.shots) == 1  # held: it doesn't set itself off


@at_every_place
def test_blast_damage_by_distance_and_never_on_friends(px, py):
    for off in (20, 60, 100, 140, 160):
        g = game()
        a, friend, b = team(g, 0)[0], team(g, 0)[1], team(g, 1)[0]
        put(g, fit(g, a, "dreadnought", True), px - 200, py, dist=200)
        put(g, friend, px, py - 60)
        put(g, b, px, py + off)
        b.hull = b.hull_max = 1000
        shoot(g, a, 0, 1)
        w = D.WEAPONS["shock"]
        gap = off - b.r
        want = w["dmg"] * M.blast_share(gap, w["r"], w["blast"]) if off > b.r + w["r"] else w["dmg"]
        assert b.hull_max - b.hull == pytest.approx(want, rel=0.02)
        assert friend.hull == friend.hull_max and friend.vx == friend.vy == 0


def test_the_shockwave_shoves_and_the_ship_keeps_drifting():
    g = game()
    a, b = fit(g, team(g, 0)[0], "dreadnought", True), fit(g, team(g, 1)[0], "dreadnought")
    put(g, a, 2000, 1000, dist=200)
    put(g, b, 2200, 1050)
    shoot(g, a, 0, 1)
    v = math.hypot(b.vx, b.vy)
    assert b.vy > 250 and abs(b.vx) < 40 and v > b.top  # away from the blast, faster than it can fly
    run(g, 1)
    assert math.hypot(b.vx, b.vy) == pytest.approx(v * math.exp(-0.08), rel=0.01)


# ================================================================================================ health
def test_shield_first_then_hull_and_when_they_come_back():
    g, a, b = duel()
    fit(g, b, "scout", parts=3)
    hull, shield = D.CLASSES["scout"]["hull"], D.SHIELD[3] * D.CLASSES["scout"]["hull"]
    assert b.shield_max == shield
    g._hurt(b, shield + 10, "cannon", 0, a)
    assert (b.shield, b.hull) == (0, hull - 10)
    run(g, 4.9)
    assert (b.shield, b.hull) == (0, hull - 10)
    run(g, 1.05)
    assert b.shield == 0 and b.hull == pytest.approx(hull - 10 + 0.03 * hull, abs=0.4)  # the repair bot after 5 s
    run(g, 3)
    assert b.shield == pytest.approx(shield / 2, abs=4)  # the shield after 6 s, over 6 s
    run(g, 5)
    assert (b.shield, b.hull) == (shield, hull)


def test_docked_repair():
    g = game()
    s = g.ships[0]
    s.hull = 15
    run(g, 5)
    assert s.hull == pytest.approx(15 + 5 * D.DOCK_REPAIR * s.hull_max, abs=1)


# ================================================================================================ kills and gold
def kill(g, killer, victim, survived=0.0, streak=0):
    victim.survived, victim.streak = survived, streak
    g._hurt(victim, 1e5, killer.gun, killer.team, killer)
    g.fx.clear()


def test_a_kill_pays_by_streak_and_survival_the_same_for_people_and_bots():
    pays = set()
    for person in (False, True):
        g = game(begin=False)
        if person:
            g.add_player("p1", "Ann")
        g.begin()
        a = g.ship_of("p1") if person else g.ships[0]
        b = put(g, team(g, 1 - a.team)[0], 3000, 1000)
        put(g, a, 2900, 1000)
        gold = a.gold
        kill(g, a, b, survived=90, streak=3)
        pays.add(a.gold - gold)
        assert (a.kills, a.streak, b.deaths, b.streak, g.score[a.team]) == (1, 1, 1, 0, 1)
    assert pays == {235}


def test_death_halves_the_gold_and_resets_streak_and_survival():
    g, a, b = duel()
    b.gold = 301.0
    b.parts["engine"] = 2
    kill(g, a, b, 100, 5)
    assert b.gold == 150.5 and b.state == DEAD and b.parts["engine"] == 2
    run(g, 4.9)
    assert b.state == DEAD
    life = b.life
    run(g, 0.2)
    assert b.state == DOCKED and b.life == life + 1 and b.hull == b.hull_max and at(b, *g.docks[1]) < 200
    assert b.streak == 0 and b.survived == b.clock == 0 and g.bounty(b) == 100


def test_one_clock_from_launch_and_the_bounty_leaves_out_the_home_ring():
    g = game()
    s = g.ships[0]
    run(g, 3)
    assert s.clock == 0  # docked: no life yet
    s.aim, s.mx = 0.0, 1.0
    run(g, 2)
    s.mx = 0
    assert s.clock == pytest.approx(2)
    inside = s.clock - s.survived
    assert inside == pytest.approx((D.DOCK_R - D.DOCK_PARK_R) / 340, abs=0.1)
    x, y = g.docks[0]
    put(g, s, x, y)
    s.streak = 4
    run(g, 10)
    assert s.clock == pytest.approx(12) and s.clock - s.survived == pytest.approx(10 + inside, abs=0.1)
    put(g, s, 3000, 3000)
    run(g, 5)  # on the station it runs; docking reset nothing
    assert s.clock - s.survived == pytest.approx(10 + inside, abs=0.1) and s.streak == 4
    kill(g, team(g, 1)[0], put(g, s, 3000, 1000), s.survived, 4)
    assert g.lives[("scout", "bot")] == [pytest.approx(17)]  # the record is the full length


def test_from_the_third_kill_of_the_same_victim_the_base_is_small():
    g, a, b = duel()
    got = []
    for _ in range(4):
        put(g, b, 3075, 1000)
        gold = a.gold
        kill(g, a, b, survived=40, streak=2)
        got.append(a.gold - gold)
        b.hull = b.hull_max
    assert got == [160, 160, 85, 85]
    g.t += 180
    put(g, b, 3075, 1000)
    gold = a.gold
    kill(g, a, b, 40, 2)
    assert a.gold - gold == 160


def test_assists_and_who_gets_the_kill():
    g = game()
    a, helper, late = team(g, 0)[:3]
    b = put(g, team(g, 1)[0], 3000, 1000)
    start = a.gold
    g._hurt(b, 1, "light", 0, late)
    g.t += 11
    g._hurt(b, 1, "light", 0, helper)
    g.t += 9
    g._hurt(b, 1e4, "light", 0, a)
    assert (a.kills, helper.assists, late.assists) == (1, 1, 0)
    assert (a.gold - start, helper.gold - start, late.gold - start) == (100, 50, 0) and g.score == [1, 0]


def test_the_last_ship_that_hit_gets_the_kill_even_if_arm_guns_finish_it():
    g = game()
    a, b = team(g, 0)[0], put(g, team(g, 1)[0], 3000, 1000)
    g._hurt(b, 1, "light", 0, a)
    g.t += 5
    g._hurt(b, 1e4, "arm", 0, None)
    assert a.kills == 1 and g.score == [1, 0]


def test_arm_guns_alone_score_for_the_holder_and_pay_nobody():
    g = game(3)
    b = put(g, team(g, 1)[0], 3000, 1000)
    gold = [s.gold for s in g.ships if s is not b]
    g._hurt(b, 1e4, "arm", 2, None)
    assert g.score == [0, 0, 1] and [s.gold for s in g.ships if s is not b] == gold
    assert not any(s.kills for s in g.ships) and b.killer == (-1, "arm")


def test_steady_income_for_everyone_and_station_gold_for_its_team():
    g = game()
    g.station.owner, g.station.orb = 1, 1.0
    run(g, 10)
    assert [round(s.gold) for s in g.ships] == [190] * 6 + [220] * 6


@pytest.mark.parametrize("behind,more", [(0, 0), (1, 0), (2, 1), (3, 1), (4, 2), (9, 4), (10, 5), (12, 5), (40, 5)])
def test_a_team_behind_on_kills_earns_more_and_nobody_less(behind, more):
    from arcade.games import nebula_math as M
    assert M.behind_gold([50, 50 - behind], 1, True) == more and M.behind_gold([50, 50 - behind], 0, True) == 0
    assert M.behind_gold([50, 50 - behind], 1) == min(3, behind // 4)  # until the other hulls are on: 1 at 4, 3 at 12
    g = game(3)
    g.station.owner, g.station.orb = 1, 1.0
    g.score = [50, 50 - behind, 50]  # behind the best team, whichever that is; on top of the station's gold
    run(g, 10)
    assert [round(s.gold) for s in g.ships] == [190] * 4 + [220 + 10 * more] * 4 + [190] * 4


@pytest.mark.parametrize("hulls,more", [(True, 50), (False, 30)])  # until the hulls are on: the live game's 3 a second
def test_the_extra_gold_stops_once_the_team_has_caught_up(hulls, more):
    g = game(on={"garage": True, "hulls": hulls})
    g.score = [12, 0]
    run(g, 10)
    g.score = [12, 11]
    run(g, 10)
    assert [round(s.gold) for s in g.ships] == [230] * 6 + [230 + more] * 6


# ================================================================================================ the shop (S2-S4)
def test_buying_checks_everything_on_the_server():
    g = game()
    s = g.ships[0]
    s.gold = 1e6
    for junk in (None, 5, [], {}, "", "engine", "engine0", "engine2", "engine9", "engineX", "nope", "scout", "arm", "light",
                 "focus", "shield3", "1", "gold", True, 1.5, "engine1 "):
        assert not g.buy(s, junk), junk
    assert s.gold == 1e6
    assert g.buy(s, "engine1") and g.buy(s, "engine2") and not g.buy(s, "engine2") and g.buy(s, "engine3") and not g.buy(s, "engine4")
    assert s.gold == 1e6 - 1700 and s.top == pytest.approx(340 * 1.3) and s.thrust == pytest.approx(420 * 1.6)
    assert g.buy(s, "needle") and s.gun == "needle" and not g.buy(s, "needle")
    assert g.buy(s, "frigate") and s.cls == "frigate" and s.gun == "missile" and g.buy(s, "remote") and s.gun == "remote"
    assert s.top == pytest.approx(235 * 1.3)  # parts move with you


def test_paying_in_is_spent_and_stays_with_its_item():
    g = game()
    s = g.ships[0]
    s.gold = 700.9
    for junk in (None, 5, [], {}, "", "engine1", "scout", "light", "arm", "shock", "nope", "dreadnought "):
        assert not g.pay(s, junk) and s.gold == 700.9, junk  # (parts whole, no gun for a hull you haven't got)
    assert g.pay(s, "dreadnought") and s.gold == pytest.approx(0.9) and g._me(s)["paid"] == {"dreadnought": 700} and s.cls == "scout"
    assert not g.pay(s, "dreadnought")  # nothing whole left to pay with
    s.gold = 1000.0
    assert not g.buy(s, "dreadnought") and s.gold == 1000  # buying is all or nothing
    put(g, s, 3000, 1000)
    assert not g.pay(s, "dreadnought")  # in flight
    g._die(s)
    assert s.gold == 500 and s.paid == {"dreadnought": 700}  # death halves only what it carries
    g._dock(s)
    s.gold = 1600.0
    assert g.pay(s, "dreadnought") and s.gold == 100 and s.cls == "dreadnought" and s.paid == {} and "paid" not in g._me(s)
    s.gold = 50.0
    assert g.pay(s, "shock") and g.pay(s, "needle") is False and s.paid == {"shock": 50}
    s.gold = 1450.0
    assert g.buy(s, "shock") and s.gun == "shock" and s.gold == 0


def test_a_person_pays_in_by_message_and_hears_of_it():
    g = game(begin=False)
    g.add_player("p1", "Ann")
    g.begin()
    s = g.ship_of("p1")
    g.fx.clear()
    s.gold = 300.5
    for _ in range(50):
        g.command("p1", {"act": "pay", "item": "fighter", "gold": 1e9})
    assert s.paid == {"fighter": 300} and g.fx == [{"k": "bought", "to": "p1", "item": "fighter", "paid": 300}]
    g.on["hulls"] = False  # as live today: no such thing
    s.gold = 300.0
    g.command("p1", {"act": "pay", "item": "needle"})
    assert s.gold == 300 and s.paid == {"fighter": 300}


def test_only_the_buyer_hears_of_it_and_a_bots_purchase_is_no_news():
    g = game(begin=False)
    g.add_player("p1", "Ann")
    g.begin()
    s, bot = g.ship_of("p1"), next(s for s in g.ships if s.pid is None)
    s.gold = bot.gold = 1000
    g.fx.clear()
    assert g.buy(bot, "engine1") and not g.fx
    g.command("p1", {"act": "buy", "item": "engine1"})
    assert g.fx == [{"k": "bought", "to": "p1", "item": "engine1"}]


def test_a_hundred_buys_in_one_tick_cannot_overspend():
    g = game(begin=False)
    g.add_player("p1", "Ann")
    g.begin()
    s = g.ship_of("p1")
    s.gold = 450
    for _ in range(100):
        g.command("p1", {"act": "buy", "item": "engine1", "price": 0, "gold": 1e9})
        g.command("p1", {"act": "buy", "item": "shield1", "gold": 1e9})
        g.command("p1", {"act": "buy", "item": "repair1"})
    assert s.gold == 50 and sorted(s.parts.values()) == [0, 1, 1]
    g.command("p1", {"gold": 1e9, "hull": 5})
    assert s.gold == 50


def test_where_you_can_shop():
    g = game()
    s = g.ships[0]
    s.gold = 1e4
    st = g.station

    def ok():
        assert g.can_shop(s) is bool(g._me(s)["shop"])  # the rule and the view agree
        return g.can_shop(s)
    assert ok()  # docked
    x, y = g.docks[0]
    put(g, s, x + 200, y)
    assert ok()  # anywhere in the own ring
    put(g, s, *g.docks[1])
    assert not ok()  # not in another's
    put(g, s, 3000, 1000)
    assert not ok() and not g.buy(s, "engine1")
    put(g, s, 3000, 3000)
    assert not ok()  # an open station
    st.owner, st.orb = 0, 1.0
    assert ok()
    st.hit_at = g.t
    assert not ok()
    run(g, 12.1)
    assert ok()
    st.owner = 1
    assert not ok()
    st.owner = 0
    s.state = DEAD
    assert not ok()
    s.state = FLYING
    g.result = "Blue won"
    assert not ok()


def test_swapping_hulls_keeps_health_share_reload_and_timers():
    g = game()
    s = g.ships[0]
    s.gold = 1e5
    for item in ("shield1", "dreadnought", "shock", "gunship", "charged"):
        assert g.buy(s, item)
    s.hull, s.shield, s.cd, s.hit_at, s.charge = s.hull_max / 2, s.shield_max / 4, 2.0, g.t - 3, 0.7
    was = s.hit_at
    assert not g.swap(s, "fighter") and not g.swap(s, "nope") and not g.swap(s, None) and not g.swap(s, "gunship")
    assert g.swap(s, "dreadnought")
    assert (s.hull, s.shield, s.cd, s.hit_at, s.charge) == \
        (D.CLASSES["dreadnought"]["hull"] / 2, 0.2 * D.CLASSES["dreadnought"]["hull"] / 4, 2.0, was, 0)
    assert not g.swap(s, "scout")  # at most one per half second
    g.t += 0.5
    assert g.swap(s, "scout") and s.gun == "light" and s.hull == D.CLASSES["scout"]["hull"] / 2


@pytest.mark.parametrize("cls", list(D.CLASSES))
def test_dying_takes_nothing_you_bought(cls):
    """You are back whole in the hull you died in, with every hull, gun and part, and may swap before launch."""
    g = game()
    s = g.ships[0]
    s.gold = 1e5
    for item in ("engine1", "shield1", "shield2", "repair1", "fighter", "rail"):
        assert g.buy(s, item)
    if cls not in s.owned:
        assert g.buy(s, cls)
    fit_parts, owned, up = dict(s.parts), set(s.owned), set(s.upgraded)
    if s.cls != cls:
        assert g.swap(s, cls)
    put(g, s, 3000, 1000)
    g._hurt(s, 1e6, "light", 1, team(g, 1)[0])
    assert s.state == DEAD and not g.can_shop(s)
    run(g, D.RESPAWN + 0.1)
    assert (s.state, s.cls, s.parts, s.owned, s.upgraded) == (DOCKED, cls, fit_parts, owned, up)
    assert s.hull == s.hull_max == D.CLASSES[cls]["hull"] and s.shield == s.shield_max > 0
    assert g.swap(s, "scout" if cls != "scout" else "fighter") and s.state == DOCKED


def test_holding_a_beam_hull_does_not_reload_the_siege_gun():
    g = game()
    own_station(g, 0)
    quiet_guns(g)
    s = put(g, fit(g, g.ships[0], "dreadnought"), D.STATION_X, D.STATION_Y - 100)
    s.owned.add("interceptor")
    s.fire = True
    shells = {}
    for _ in range(180):  # 6 s, swapping as often as it goes
        g.step(DT)
        for b in g.shots:
            if b.w == "siege":
                shells.setdefault(b.id, g.t)
        g.swap(s, "interceptor" if s.cls == "dreadnought" else "dreadnought")
    t = list(shells.values())
    assert len(t) >= 2 and all(b - a >= 2.5 - DT - 1e-6 for a, b in zip(t, t[1:]))  # (a tick's rounding carries over)


# ================================================================================================ release switches
def test_switched_off_there_is_no_gold_and_no_shop():
    g = game(on=OFF)
    s = g.ships[0]
    run(g, 5)
    assert s.gold == 0 and not g.can_shop(s)
    s.gold = 1e6
    for item in ("engine1", "needle", "fighter", "shield1"):
        assert not g.buy(s, item)
    s.owned.add("fighter")
    assert not g.swap(s, "fighter")
    a, b = put(g, s, 2900, 1000), put(g, team(g, 1)[0], 3000, 1000)
    a.gold = b.gold = 0
    kill(g, a, b, 90, 3)
    assert a.gold == 0 and a.kills == 1 and g.score == [1, 0]


def test_the_garage_alone_sells_scout_upgrades_only():
    g = game(on={"garage": True, "hulls": False})
    s = g.ships[0]
    s.gold = 1e6
    assert g.buy(s, "needle") and g.buy(s, "engine1")
    for item in ("interceptor", "fighter", "dreadnought", "rail"):
        assert not g.buy(s, item)


# ================================================================================================ input (S1, S5, S6, N3)
def person(on=ON, **kw):
    g = game(on=on, begin=False, **kw)
    g.add_player("p1", "Ann")
    g.begin()
    return g, g.ship_of("p1")


JUNK = [None, True, -1, 2 ** 31, 10 ** 400, 1.5, "x", "", [], {}, [1], float("nan"), float("inf"), -float("inf"), "1e999"]


def test_junk_never_raises_and_never_leaves_the_limits():
    g, s = person()
    put(g, s, 3000, 1000)
    n = 0
    for key in ("mx", "my", "aim", "dist", "fire", "press", "aspect", "seq", "act", "item", "cls"):
        for junk in JUNK:
            n += 1
            g.command("p1", {"seq": n, "mx": 0.5, "act": None, key: junk})
            g.command("p1", {"act": "buy", key: junk})
            g.command("p1", {"act": "swap", key: junk})
            g.step(DT)
            assert math.hypot(s.mx, s.my) <= 1 + 1e-9 and 0 <= s.dist <= D.RANGE_MAX and abs(s.aim) <= math.pi + 1e-9
            assert D.ASPECT_MIN <= s.aspect <= D.ASPECT_MAX and math.isfinite(s.x + s.y + s.vx + s.vy)
            json.dumps(g.view("p1"), allow_nan=False)
    for msg in (None, 5, "x", []):
        g.command("p1", msg)
    g.command("nobody", {"mx": 1})


def test_thrust_is_never_longer_than_one():
    g, s = person()
    g.command("p1", {"seq": 1, "mx": 1, "my": 1})
    assert math.hypot(s.mx, s.my) == pytest.approx(1)


def test_the_newest_seq_wins_and_is_echoed_with_its_age():
    g, s = person()
    g.command("p1", {"seq": 5, "mx": 1})
    run(g, 3 * DT)
    me = g.view("p1")["me"]
    assert (me["seq"], me["at"]) == (5, 3)
    g.command("p1", {"seq": 4, "mx": -1})
    assert s.mx == 1
    g.command("p1", {"seq": 6, "mx": -1})
    assert s.mx == -1 and g.view("p1")["me"]["at"] == 0
    g.command("p1", {"seq": "7", "mx": 0.5})  # a junk seq still steers
    assert s.mx == 0.5 and s.seq == 6


def test_a_hundred_fire_messages_in_one_tick_are_one_shot():
    g, s = person()
    put(g, s, 3000, 1000)
    for k in range(100):
        g.command("p1", {"seq": k, "fire": k % 2 == 0, "press": k + 1, "aim": 0})
    g.step(DT)
    assert len(g.shots) == 1
    g.step(DT)
    assert len(g.shots) == 1  # still reloading


def test_a_click_between_two_ticks_still_fires():
    g, s = person()
    put(g, s, 3000, 1000)
    g.command("p1", {"seq": 1, "fire": True, "press": 1, "aim": 0.2})
    g.command("p1", {"seq": 2, "fire": False, "press": 1, "aim": 0.2})
    g.step(DT)
    assert len(g.shots) == 1 and g.shots[0].seq == 2


def test_swapping_or_messages_never_speed_up_a_charge():
    g, s = person()
    put(g, fit(g, s, "fighter", True), 3000, 1000)
    for k in range(200):
        g.command("p1", {"seq": k, "fire": True, "press": k, "charge": 99, "aim": 0})
    g.step(DT)
    assert s.charge == pytest.approx(DT)


def test_one_aim_a_tick_the_newest_and_the_shot_leaves_from_the_servers_ship():
    g, s = person()
    put(g, s, 3000, 1000)
    g.command("p1", {"seq": 1, "aim": 0, "fire": True, "x": 0, "y": 0})
    g.command("p1", {"seq": 2, "aim": 3.0, "fire": True})  # a flick right before the click goes where it was aimed
    g.step(DT)
    b = g.shots[0]
    assert math.atan2(b.uy, b.ux) == pytest.approx(3.0) and (b.x, b.y) == (s.x, s.y)


def test_a_silent_line_lets_go_of_everything():
    g, s = person()
    put(g, fit(g, s, "fighter", True), 3000, 1000)
    g.command("p1", {"seq": 1, "mx": 1, "fire": True, "aim": 0})
    run(g, 1.4)
    assert s.mx == 1 and s.charge > 0.9
    run(g, 0.3)
    assert (s.mx, s.my, s.fire, s.charge) == (0, 0, False, 0) and g.shots == []


def test_an_idle_ship_stays_yours_and_nobody_flies_it():
    g, s = person()
    g._bot = nebula.Game._bot.__get__(g)
    for o in g.ships:
        if o is not s:
            o.state, o.respawn_at = nebula.DEAD, 1e9
    put(g, s, 3000, 1000, vx=100)
    s.gold = 5000.0
    msg = {"mx": 0, "my": 0, "aim": 0.4, "dist": 100, "fire": False, "press": 0}
    for k in range(300):
        g.command("p1", {"seq": k, **msg})  # the page is open and sends, but nothing moves
        run(g, 0.5)
        assert (s.bot, s.state, s.mx, s.my, s.fire, s.aim) == (False, "flying", 0, 0, False, 0.4)
    me = g.view("p1")["me"]
    assert not g.shots and s.x > 3000 and s.y == pytest.approx(1000) and math.hypot(s.vx, s.vy) < 1
    assert "auto" not in me and s.gold > 5000 and not any(s.parts.values()) and g.cuts["pilot_change"] == 0


# ================================================================================================ the end
def test_the_kill_limit_ends_the_match():
    g = game(kill_limit=20)
    g.score = [19, 7]
    a, b = put(g, team(g, 0)[0], 2900, 1000), put(g, team(g, 1)[0], 3000, 1000)
    g._hurt(b, 1e4, "light", 0, a)
    g.step(DT)
    assert g.result == "Blue won" and g.winner == 0
    s = g.summary()
    assert [t["won"] for t in s["teams"]] == [True, False] and s["teams"][0]["players"][0]["k"] == 1
    assert g.lives_ended[-1] == ("match_end",) and g.cuts["match_end"] == 1
    t = g.t
    g.step(DT)
    assert g.t == t


@pytest.mark.parametrize("teams,score,result", [(2, [4, 3], "Blue won"), (2, [5, 5], "Draw: Blue and Orange"),
                                                (3, [2, 6, 6], "Draw: Orange and Yellow"), (4, [1, 0, 2, 9], "Green won")])
def test_the_clock_ends_the_match(teams, score, result):
    g = game(teams, time_limit=5)
    g.score = score
    g.t = 299.9
    g.step(DT)
    assert g.result is None and g.summary() is None
    run(g, 0.2)
    assert g.result == result
    assert sum(t["draw"] for t in g.summary()["teams"]) == (0 if "won" in result else result.count("and") + 1)


# ================================================================================================ limits (T7, T9)
def test_a_full_bot_match_stays_inside_its_limits():
    """Every gun and part in play: shots, memory and finite numbers. (The tick budget is in test_nebula_tick.py.)"""
    tracemalloc.start()
    g = game(idle_bots=False)
    for s in g.ships:
        fit(g, s, D.CLASS_IDS[s.i % 6], True, 3)
        g._dock(s)
    most = 0
    for _ in range(300):
        g.step(DT)
        most = max(most, len(g.shots))
        g.fx.clear()
    size = tracemalloc.get_traced_memory()[1]
    tracemalloc.stop()
    assert most <= D.SHOTS_MAX and size < 10e6
    assert any(s.hull < s.hull_max for s in g.ships) and all(math.isfinite(s.x + s.y + s.vx) for s in g.ships)


def test_the_kill_memory_stays_small():
    g, a, b = duel()
    for i in range(3000):
        g.t += 1
        g._repeats(i, i + 1)
    assert len(g.repeats) <= 401
