"""The station of Nexin Nebula: arms, orb, capture, shelter, arm guns, repair and gold, for 2, 3 and 4 teams
(docs/arcade/nexin-nebula.md "Rules: stations"; Balance v1 section 3)."""
import math

import pytest

from arcade.games import nebula_data as D, nebula_math as M
from arcade.games.nebula_station import ORB, Station
from arcade.tests.nebula_kit import C, DT, at, fit, game, own_station, put, quiet_guns, run, shoot, team

teams_ = pytest.mark.parametrize("teams", D.TEAM_COUNTS)
DIAGONAL = 1 / math.sqrt(2)


def sit(g, s, x=100.0, y=0.0):
    return put(g, s, C + x, C + y)


# ================================================================================================ capture
@teams_
def test_the_station_starts_open_and_fifteen_seconds_alone_take_it(teams):
    g = game(teams)
    quiet_guns(g)
    assert g.station.look() == {"o": -1, "a": [0, 0, 0, 0], "b": 0, "c": [-1, 0, 0]}
    s = sit(g, team(g, teams - 1)[0])
    run(g, 14.9)
    assert g.station.owner is None and g.station.cap == pytest.approx(14.9)
    gold = s.gold
    run(g, 0.1)
    st = g.station
    assert st.owner == teams - 1 and s.captures == 1 and s.gold - gold == pytest.approx(150, abs=1.5)
    assert st.orb == 0.5 and sorted(st.arms) == [0, 0, 0, 0.5]  # weak at first (owner); which one: test_nebula_fair.py
    run(g, 5.1)
    assert sum(a > 0 for a in st.arms) == 2
    run(g, 10)
    assert all(a > 0 for a in st.arms)
    run(g, 40)
    assert st.arms == [1.0] * 4 and st.orb == 1.0  # nobody shot at it: grown whole


@teams_
def test_capture_pauses_drains_and_restarts(teams):
    g = game(teams)
    a, b = sit(g, team(g, 0)[0]), team(g, 1)[0]
    run(g, 10)
    sit(g, b, -100)
    run(g, 5)
    st = g.station
    assert st.cap == pytest.approx(10, abs=DT) and st.contested  # both on it: paused for everyone
    put(g, a, C + 1000, C)
    put(g, b, C - 1000, C)
    run(g, 2)
    assert st.cap == pytest.approx(8, abs=0.05) and st.cap_team == 0  # empty: 1 s per second
    sit(g, b)
    run(g, 2)
    assert st.cap == pytest.approx(4, abs=0.1) and st.cap_team == 0  # an enemy alone: twice as fast
    run(g, 2.1)
    assert st.cap_team == 1 and st.cap < 0.2
    run(g, 15)
    assert st.owner == 1 and a.captures == 0


def test_two_ships_capture_no_faster_and_both_are_paid():
    g = game()
    a, b = team(g, 0)[:2]
    sit(g, a)
    sit(g, b, -100)
    run(g, 14.9)
    assert g.station.owner is None
    run(g, 0.2)
    assert g.station.owner == 0 and a.captures == b.captures == 1


@pytest.mark.parametrize("angle", range(0, 360, 45))
def test_sitting_on_the_deck_is_the_same_on_every_side_and_seam(angle):
    """Also with the station itself on a corner of the map: its place is only a number."""
    for corner in (False, True):
        st = Station(2)
        if corner:
            st.x = st.y = 0.0
        ux, uy = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        assert st.on_deck((st.x + 159 * ux) % 6000, (st.y + 159 * uy) % 6000)
        assert not st.on_deck((st.x + 161 * ux) % 6000, (st.y + 161 * uy) % 6000)
        st.orb, st.arms, st.owner = 1.0, [1.0] * 4, 0
        rx, ry = st.rel((st.x + 400 * ux) % 6000, (st.y + 400 * uy) % 6000)
        got = st.first_hit(rx, ry, -400 * ux, -400 * uy, 4)
        want = (ORB, (400 - 48) / 400) if angle % 90 == 0 else (angle // 90, (400 - 244) / 400)
        assert got == (pytest.approx(want[1]), want[0])


# ================================================================================================ breaking it
@teams_
def test_the_orb_only_breaks_after_the_arms(teams):
    g = game(teams)
    quiet_guns(g)
    st = own_station(g, 1)
    a = put(g, fit(g, team(g, 0)[0], "fighter", True), C + 400, C, aim=math.pi)
    shoot(g, a, 1.1, 1)
    assert st.orb == 1.0 and not st.quiet(g.t)  # a hit, no damage
    for i in range(4):
        assert g._hurt_station(i, 1e5, a) is None and st.arms[i] == 0
    shoot(g, a, 1.1, 1)
    assert 1 - st.orb == pytest.approx(D.WEAPONS["rail"]["dmg"] / M.station_parts(teams, g.t)[1], rel=0.05)
    for s in g.ships:
        s.station = None
    g._hurt_station(ORB, 1e5, a)
    assert st.owner is None and st.last == 1 and st.holder is None
    sit(g, team(g, teams - 1)[0])
    run(g, 15.1)
    assert st.owner == teams - 1  # taken again


def test_shots_pass_over_an_open_station_and_the_owners_own():
    for owner in (None, 0):
        g = game()
        quiet_guns(g)
        if owner is not None:
            own_station(g, owner)
        a, b = put(g, team(g, 0)[0], C - 200, C), put(g, team(g, 1)[0], C + 190, C)
        shoot(g, a, 0, 1)
        assert b.hull < b.hull_max


def test_parts_grow_only_after_twelve_quiet_seconds_and_arms_come_back():
    g = game()
    quiet_guns(g)
    st = own_station(g, 1, arms=0.4, orb=0.6)
    st.arms[2] = 0.0
    st.hit_at = g.t
    run(g, 11.9)
    assert st.arms[0] == 0.4 and st.orb == 0.6
    run(g, 10.1)
    assert st.arms[0] == pytest.approx(0.55, abs=0.002) and st.orb == pytest.approx(0.75, abs=0.002)
    g._hurt_station(0, 1, None, 0)  # one hit anywhere: the clock starts again
    was = st.orb
    run(g, 11.9)
    assert st.orb == was
    run(g, 32)
    assert st.arms[2] == 0
    run(g, 1.5)
    assert st.arms[2] >= 0.5


def test_health_grows_with_the_match_and_keeps_its_share():
    st = Station(2)
    assert st.whole(ORB, 0) == 1200 and st.whole(ORB, 600) == 1800 and st.whole(ORB, 5000) == 2400
    st.owner, st.orb, st.arms = 0, 1.0, [1.0] * 4
    st.damage(0, 150, 1, 0.0)
    assert st.arms[0] == 0.5
    st.damage(0, 150, 1, 1200.0)
    assert st.arms[0] == 0.25


def test_break_gold_is_split_by_damage_and_a_capture_pays_for_the_time_held():
    g = game()
    st = own_station(g, 1)
    a, b, c = team(g, 0)[:3]
    was = [s.gold for s in (a, b, c)]
    g._hurt_station(0, 225, a)
    g._hurt_station(0, 1000, b)  # only what was left counts
    assert [s.gold - w for s, w in zip((a, b, c), was)] == [pytest.approx(18.75), pytest.approx(6.25), 0]
    for i in (1, 2, 3):
        g._hurt_station(i, 1e5, c)
    g.t += 180
    whole = st.whole(ORB, g.t)
    g._hurt_station(ORB, whole / 2, a)
    g._hurt_station(ORB, whole, b)
    assert a.gold - was[0] == pytest.approx(18.75 + 50) and b.gold - was[1] == pytest.approx(6.25 + 50)
    sit(g, c)
    run(g, 14.5)
    before = c.gold
    run(g, 0.5 + DT)
    assert c.gold - before == pytest.approx(M.capture_gold(180), abs=3) and M.capture_gold(180) == 300


# ================================================================================================ shelter
@pytest.mark.parametrize("cls,up", [(c, u) for c in D.CLASSES for u in (False, True)])
def test_only_blasts_reach_a_ship_sheltering_on_its_station(cls, up):
    g = game()
    quiet_guns(g)
    g.t = 1200.0  # the arms have grown: no shot breaks one
    st = own_station(g, 1)
    a = fit(g, team(g, 0)[0], cls, up)
    b = fit(g, team(g, 1)[0], "dreadnought")
    sit(g, b, 0, 120)
    put(g, a, C, C + 120 + 230, aim=-math.pi / 2, dist=230)
    w = D.WEAPONS[a.gun]
    hull = b.hull
    shoot(g, a, w["charge"] + 2 * DT if "charge" in w else 0, 1)
    lost = hull - b.hull
    arm = max(range(4), key=lambda i: 1 - st.arms[i])
    drain = (1 - st.arms[arm]) * st.whole(0, g.t)
    if w["kind"] == "beam":
        assert lost == 0 and drain == pytest.approx(w["dmg"] * DT * 2, rel=0.05)
        return
    assert drain == pytest.approx(w["dmg"] * 2 * w.get("station", 1), rel=0.02)  # the strain (owner's drain)
    if w.get("blast"):
        assert lost == pytest.approx(M.armored(w["dmg"] / 2, "dreadnought", False), rel=0.02)
    else:
        assert lost == 0
    assert sum(1 for x in st.arms if x < 1) == 1  # one shot, one part


def test_no_shelter_beside_the_deck_or_on_an_open_station():
    for x, owner in ((165.0, 1), (100.0, None)):
        g = game()
        quiet_guns(g)
        if owner is not None:
            own_station(g, owner)
        b = sit(g, team(g, 1)[0], x, 0)
        a = put(g, team(g, 0)[0], C + 420, C, aim=math.pi)
        shoot(g, a, 0, 1)
        assert b.hull < b.hull_max


def test_a_near_miss_hurts_the_nearest_part_once():
    g = game()
    quiet_guns(g)
    st = own_station(g, 1)
    d = (240 + 40) * DIAGONAL  # 40 px off the south-east arm's tip
    a = put(g, fit(g, team(g, 0)[0], "gunship"), C + d + 200, C + d, aim=math.pi, dist=200)
    shoot(g, a, 0, 1)
    w = D.WEAPONS["plasma"]
    assert (1 - st.arms[0]) * st.whole(0, g.t) == pytest.approx(w["dmg"] * M.blast_share(40, w["r"], w["blast"]), rel=0.03)
    assert st.arms[1:] == [1.0] * 3 and st.orb == 1.0


# ================================================================================================ arm guns, repair
def test_arm_guns_shoot_the_nearest_enemy_in_range_only():
    g = game(3)
    st = own_station(g, 1)
    x, y = st.gun_at(0)
    b = put(g, fit(g, team(g, 0)[0], "dreadnought"), x + 325, y)
    put(g, team(g, 1)[0], x + 60, y)  # their own
    run(g, 2)
    assert b.hull == b.hull_max and g._shot_id == 0
    put(g, b, x + 300, y)
    run(g, 5)
    assert b.hull_max - b.hull == pytest.approx(5 * 12 * 0.65, abs=12) and b.arm_hit[1] == 1
    assert b.cd == 0 and not b.hits
    b.protected_until = g.t + 60
    n = g._shot_id
    run(g, 2)
    assert g._shot_id == n  # nor a ship that just launched


def test_arm_shots_don_t_turn_and_lead_a_flying_ship():
    g = game()
    st = own_station(g, 1)
    st.arms = [1.0, 0, 0, 0]
    x, y = st.gun_at(0)
    b = put(g, fit(g, team(g, 0)[0], "scout"), x + 200, y - 150, 0, 300)
    b.mx, b.my = 0, 1.0
    run(g, 1.0)
    assert b.hull < b.hull_max


def test_docked_repair_on_the_own_station_waits_for_quiet():
    g = game()
    quiet_guns(g)
    st = own_station(g, 1)
    b = sit(g, team(g, 1)[0])
    b.hull, b.hit_at = 15, g.t
    st.hit_at = g.t
    run(g, 11.9)
    assert b.hull == 15
    run(g, 5.1)
    assert b.hull == pytest.approx(15 + 5 * D.DOCK_REPAIR * b.hull_max, abs=4)
