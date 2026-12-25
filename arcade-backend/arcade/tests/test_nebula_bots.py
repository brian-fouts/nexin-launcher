"""How Nexin Nebula's bots play (docs/arcade/nexin-nebula.md, plan step 3): they race for an open station, attack in
groups, finish it, sit out the capture, defend it and go home to repair, knowing only what a player in their seat would."""
import math

import pytest

from arcade.games import nebula_bots as B
from arcade.games import nebula_data as D
from arcade.tests.nebula_kit import DT, OFF, game, own_station, put, run, team
from arcade.tools import nebula_life

SX, SY = D.STATION_X, D.STATION_Y


def scene(teams=2, **kw):
    g = game(teams, on=OFF, **kw)
    g.t = 100.0  # the opening race is over
    return g


def knows(g, *ships):
    for s in ships:
        s.station = g.station.look()


def off(s, x=SX, y=SY):
    return math.hypot(s.brain.goal[0] - x, s.brain.goal[1] - y)


@pytest.mark.parametrize("teams", D.TEAM_COUNTS)
def test_at_the_start_everybody_races_for_the_open_station(teams):
    g = game(teams, on=OFF, idle_bots=False)
    run(g, 3)
    assert all(s.brain.job == "sit" and off(s) <= D.DECK_R for s in g.ships)
    run(g, 1.5)
    assert all(math.hypot(s.x - SX, s.y - SY) < 700 for s in g.ships if s.alive)


def test_a_capturing_team_stays_on_the_deck_until_it_is_theirs():
    g = scene(idle_bots=False)
    for k, s in enumerate(team(g, 0)[:2]):
        put(g, s, SX + 40 * k, SY)
        s.hull = 40  # hurt, but nobody is there to fight: sit it out first
    for s in g.ships:
        if s not in team(g, 0)[:2]:
            s.state, s.respawn_at = "dead", 1e9
    run(g, D.CAPTURE + 1)
    assert g.station.owner == 0


def test_a_badly_hurt_ship_goes_home_and_comes_back_repaired():
    g = scene()
    s, foe = put(g, team(g, 0)[0], SX - 500, SY), put(g, team(g, 1)[0], SX - 300, SY)
    s.hull = 0.45 * s.hull_max
    B.think(g, s)
    assert s.brain.job == "home" and s.brain.goal == g.docks[0]
    s.hull = 0.8 * s.hull_max
    B.think(g, s)
    assert s.brain.home  # not before it is worth it
    s.hull = s.hull_max
    foe.state = "docked"
    B.think(g, s)
    assert not s.brain.home


def test_a_hurt_ship_near_its_own_station_repairs_and_shelters_there():
    g = scene()
    own_station(g, 0)
    s = put(g, team(g, 0)[0], SX, SY + 60)
    s.hull = 0.2 * s.hull_max
    knows(g, s)
    B.think(g, s)
    assert off(s) <= D.DECK_R


def test_the_owners_hold_their_station():
    g = scene()
    own_station(g, 0)
    s = put(g, team(g, 0)[0], SX - 500, SY)
    knows(g, s)
    B.think(g, s)
    assert s.brain.job == "hold" and off(s) <= D.DECK_R


def test_attackers_gather_out_of_reach_and_go_in_together():
    g = scene()
    own_station(g, 1)
    mine = team(g, 0)
    rally = [B._rally(g, s) for s in mine]
    assert all(math.hypot(x - SX, y - SY) > D.STATION_R + D.ARM_GUN["range"] for x, y in rally)
    s = put(g, mine[0], *rally[0])
    knows(g, *mine)
    B.think(g, s)
    assert s.brain.job == "gather" and s.brain.aim_at is None
    for m, spot in zip(mine[1:5], rally[1:5]):
        put(g, m, *spot)
    B.think(g, s)
    assert s.brain.job == "break"


def test_they_break_the_nearest_arm_first_then_the_orb():
    g = scene()
    st = own_station(g, 1)
    s = put(g, team(g, 0)[0], SX - 350, SY + 350)  # lower left: arm 1
    s.brain.push = True
    knows(g, s)
    B.think(g, s)
    x, y = s.brain.aim_at
    assert x < SX and y > SY
    st.arms = [0.0] * 4
    knows(g, s)
    B.think(g, s)
    assert s.brain.aim_at == (SX, SY)
    B.drive(g, s)
    assert abs(math.remainder(s.aim - math.atan2(SY - s.y, SX - s.x), math.tau)) < math.radians(25)


def test_after_losing_their_orb_the_owners_regroup_first():
    g = scene()
    st = own_station(g, 0)
    s = put(g, team(g, 0)[0], SX, SY)
    knows(g, s)
    B.think(g, s)
    st.owner = -1
    knows(g, s)
    B.think(g, s)
    assert s.brain.job == "regroup" and s.brain.rest > g.t and off(s) > 500


def test_a_first_look_at_an_enemy_station_is_no_defeat():
    g = scene()
    own_station(g, 1)
    s = put(g, team(g, 0)[0], SX - 700, SY)
    knows(g, s)
    B.think(g, s)
    assert s.brain.rest == 0


def test_a_beaten_bot_lets_the_others_have_a_go():
    g = scene(4)
    s = put(g, team(g, 0)[0], SX - 200, SY)
    s.brain.push = True
    for e in team(g, 1):
        put(g, e, SX, SY + 20 * e.place)
    B.think(g, s)
    assert s.brain.job == "regroup" and s.brain.rest > g.t and off(s) > 500


def test_an_enemy_past_the_edge_of_its_screen_is_not_there():
    for dy, seen in ((250, True), (420, False)):
        g = scene()
        s, foe = put(g, team(g, 0)[0], 3000, 800), put(g, team(g, 1)[0], 3000, 800 + dy)
        B.think(g, s)
        assert (s.brain.foe == foe.i) is seen and bool(s.brain.memory.seen) is seen


def test_at_most_two_of_a_team_go_for_one_ship_when_there_is_another():
    """And a bot counts only the teammates on its own screen: it can't know what one far away is shooting at."""
    for far, crowded in ((False, True), (True, False)):
        g = scene()
        s, *mates = team(g, 0)
        near, other = put(g, team(g, 1)[0], 3000, 900), put(g, team(g, 1)[1], 3000, 580)
        put(g, s, 3000, 800)
        g.near()
        for k, m in enumerate(mates[:2]):
            put(g, m, 3000 + 40 * k, 800 + (1500 if far else 40))
            m.brain.foe = near.i
        assert B._shooting(g, s, near) == (0 if far else 2)
        B.think(g, s)
        assert (s.brain.foe == other.i) is crowded and s.brain.foe in (near.i, other.i)
        mates[0].state = "dead"  # one teammate on it is company, not a crowd
        s.brain.foe = None
        B.think(g, s)
        assert s.brain.foe == near.i


@pytest.mark.parametrize("owner", [0, -1])
def test_a_bot_does_not_fly_alone_into_a_fight_it_sees_is_lost(owner):
    def at_station(seen=True, friends=0, x=SX - 420.0, t=100.0):
        g = scene(3)
        g.t = t
        if owner >= 0:
            own_station(g, owner)
        s = put(g, team(g, 0)[0], x, SY)
        for m in team(g, 0)[1:1 + friends]:
            put(g, m, SX, SY - 60)
        for k, e in enumerate((team(g, 1)[0], team(g, 2)[0])):  # one of each enemy team: they count together
            put(g, e, SX - 40 - 30 * k, SY + (0 if seen else 1400))
        knows(g, s)
        B.think(g, s)
        return s
    s = at_station()
    b = s.brain
    assert b.job == "regroup" and not b.push and off(s) == pytest.approx(B.OPEN_RALLY)
    assert at_station(seen=False).brain.job != "regroup"  # enemies it never saw don't count
    assert at_station(friends=1).brain.job != "regroup"  # two against two
    assert at_station(t=5.0).brain.job != "regroup"  # the opening race
    if owner == 0:
        assert at_station(x=SX - 200.0).brain.job == "hold"  # already there


def test_a_bot_acts_on_the_station_it_last_saw_not_on_the_real_one():
    g = scene()
    s = put(g, team(g, 0)[0], 1500, 3000)
    knows(g, s)  # open, when it saw it
    own_station(g, 1)
    B.think(g, s)
    assert s.brain.job in ("sit", "regroup")


def test_aim_is_human_and_takes_a_moment():
    g = scene()
    s, foe = put(g, team(g, 0)[0], 3000, 800), put(g, team(g, 1)[0], 3200, 800)
    B.think(g, s)
    B.drive(g, s)
    assert not s.fire  # it has only just come into view
    g.t += D.BOT_SKILL["normal"]["react"] + DT
    errs = []
    for _ in range(300):
        B.think(g, s)
        B.drive(g, s)
        assert s.fire
        errs.append(math.degrees(s.aim))
    spread = math.sqrt(sum(e * e for e in errs) / len(errs))
    assert D.AIM_SPREAD * 0.8 < spread < D.AIM_SPREAD * 1.2


def test_the_life_check_counts_ships_still_flying_by_hand():
    """Five lives: ended after 10, 40 and 90 s, still running after 40 and 120 s. After 10 s 4 of 5 are left; at 40 s one
    of the 4 ends (4/5 x 3/4 = 0.6) and one leaves unfinished; at 90 s one of the 2 left ends (0.6 x 1/2 = 0.3)."""
    curve = nebula_life.survival([90, 10, 40], [120, 40])
    assert curve == [(0.0, 1.0), (10, pytest.approx(0.8)), (40, pytest.approx(0.6)), (90, pytest.approx(0.3))]
    assert nebula_life.median(curve) == 90  # the ended ones alone would say 40
    assert nebula_life.share_after(curve, 39) == pytest.approx(0.8) and nebula_life.share_after(curve, 500) == pytest.approx(0.3)
    assert nebula_life.median(nebula_life.survival([10], [50, 60])) is None
    assert nebula_life.median(nebula_life.survival([1, 2, 3, 4], [])) == 2


@pytest.mark.parametrize("teams", D.TEAM_COUNTS)
def test_the_station_changes_hands_in_a_bot_match(teams):
    r = nebula_life.play(teams, 5, 7)
    assert r["captures"] >= 3 and r["changes"] >= 1


# ================================================================================================ shopping (plan step 8)
GARAGE = {"garage": True, "hulls": False}


def test_a_docked_bot_buys_what_it_can_pay_and_never_more():
    g = game(on=GARAGE, idle_bots=False)
    for s in g.ships:
        s.gold = 700.0
    run(g, 0.3)
    for s in g.ships:
        spent = 500 * len(s.upgraded) + sum(sum(D.PART_PRICES[:n]) for n in s.parts.values())
        assert spent and 0 <= s.gold < 200 + 2 and spent + s.gold == pytest.approx(700 + 4 * g.t)
    assert len({(tuple(s.parts.values()), len(s.upgraded)) for s in team(g, 0)}) > 1  # not all the same


def test_bots_buy_nothing_in_flight_or_without_the_garage():
    for on, docked in ((GARAGE, False), (OFF, True)):
        g = game(on=on)
        s = g.ships[0]
        s.gold = 5000.0
        if not docked:
            put(g, s, SX - 900, SY)
        B.think(g, s)
        assert s.gold == 5000 and not s.upgraded and not any(s.parts.values())


def test_a_bot_looks_into_the_shop_once_a_second_at_most(monkeypatch):
    g = game(on=GARAGE)
    s, looks = g.ships[0], []
    monkeypatch.setattr(B, "shop", lambda g, s: looks.append(g.t))
    for _ in range(90):
        g.t += DT
        B.think(g, s)
    assert len(looks) == 3


def test_a_full_ship_and_a_huge_purse_end_the_shopping():
    g = game(on=GARAGE)
    s = g.ships[0]
    s.gold = 1e6
    B.shop(g, s)
    assert set(s.parts.values()) == {3} and s.gun == "needle" and s.gold == 1e6 - 500 - 3 * 1700


def test_a_bot_leaves_a_persons_gold_alone_until_they_are_gone_for_good():
    g = game(on=GARAGE, begin=False, idle_bots=False)
    g.add_player("p", "Ann")
    g.begin()
    s = g.ship_of("p")
    s.gold = 5000.0
    g._pilot(s, True)  # idle for a minute: a bot flies, she is still here
    B.think(g, s)
    assert not any(s.parts.values()) and s.gold == 5000
    g.set_connected("p", False)
    g.t += D.BOT_SPENDS_AFTER - 1
    B.think(g, s)
    assert not any(s.parts.values()) and s.gold == 5000
    g.t += 2
    B.think(g, s)
    assert all(s.parts.values()) and s.gold < 5000
    g.set_connected("p", True)  # back after all: the same ship, with what was bought for it
    assert g.ship_of("p") is s and all(s.parts.values())
