"""How Nexin Nebula's bots play (docs/arcade/nexin-nebula.md, plan step 3): they race for an open station, attack in
groups, finish it, sit out the capture, defend it and go home to repair, knowing only what a player in their seat would."""
import math
import random

import pytest

from arcade.games import nebula_bots as B
from arcade.games import nebula_data as D
from arcade.tests.nebula_kit import DT, OFF, at, fit, game, own_station, put, run, team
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


@pytest.mark.parametrize("people, needed", [(0, 5), (1, 4), (2, 4), (3, 3), (5, 2)])
def test_attackers_wait_for_bots_not_for_people(people, needed):
    """Of six, 80% go in together; who flies for themselves may never come, so they aren't counted on."""
    for there in (needed - 1, needed):
        g = scene()
        own_station(g, 1)
        mine = team(g, 0)
        for m in mine[:people]:
            m.bot = False
        bots = (mine[people:] + mine[:people])[:there]
        for m in bots:
            put(g, m, *B._rally(g, m))
        knows(g, *mine)
        B.think(g, bots[0])
        assert (bots[0].brain.job == "break") == (there == needed)


def test_in_teams_of_three_a_person_counts_like_a_bot():
    """Two bots alone only feed the threes they would meet."""
    g = scene(4)
    mine = team(g, 0)
    mine[0].bot = False
    assert B._crew(g, mine[1]) == mine and len(B._crew(scene(3), scene(3).ships[0])) == 4


def test_half_of_a_teams_bots_hold_the_station_whoever_else_flies_there():
    def jobs(*people):
        g = scene()
        own_station(g, 0)
        mine = team(g, 0)
        for i in people:
            mine[i].bot = False
        knows(g, *mine)
        for m in mine:
            put(g, m, SX - 500, SY)
        for m in mine:
            if m.bot:
                B.think(g, m)
        return [m.brain.job for m in mine if m.bot]
    assert jobs() == ["hold"] * 3 + ["hunt"] * 3
    assert jobs(0) == jobs(5) == ["hold"] * 3 + ["hunt"] * 2
    assert jobs(0, 1, 2) == ["hold"] * 2 + ["hunt"]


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


# ================================================================================================ hulls (Balance v1, "Bots and hulls")
def test_an_interceptor_breaks_off_early_and_hunts_while_two_enemy_arms_stand():
    for cls, share, home in (("interceptor", 0.84, True), ("interceptor", 0.86, False), ("fighter", 0.84, False)):
        g = game()
        s = put(g, fit(g, g.ships[0], cls), 3000, 1000)
        put(g, team(g, 1)[0], 3200, 1000)
        s.hull = share * s.hull_max
        B.think(g, s)
        assert s.brain.home is home, (cls, share)
    for arms, jobs in ((4, {"hunt"}), (2, {"hunt"}), (1, {"gather", "break"})):
        g = game()
        st = own_station(g, 1)
        st.arms[arms:] = [0.0] * (4 - arms)
        s = put(g, fit(g, g.ships[0], "interceptor"), SX - 1000, SY)
        s.station = st.look()
        g.t = 60.0
        B.think(g, s)
        assert s.brain.job in jobs and s.brain.aim_at is None or arms == 1, arms
        assert math.hypot(B.diff(SX, s.brain.goal[0]), B.diff(SY, s.brain.goal[1])) >= D.STATION_R + D.ARM_GUN["range"] or arms == 1


def met(g, cls, big="gunship", place=0, at_=(SX, SY)):
    """A ship of team 0 that has a foe on its screen, and has seen this hull before."""
    s = put(g, fit(g, g.ships[place], cls), *at_)
    put(g, team(g, 1)[0], at_[0] + 200, at_[1])
    s.brain.foes = {99: (big, 0)}
    s.station = g.station.look()
    g.t = 60.0
    return s


def test_light_ships_that_met_a_big_one_break_off_early_and_repair_at_home():
    for cls, big, careful in (("scout", "gunship", True), ("scout", "dreadnought", True), ("interceptor", "frigate", True),
                              ("scout", "fighter", False), ("fighter", "gunship", False)):
        g = game()
        own_station(g, 0)
        s = met(g, cls, big)
        s.hull = 0.84 * s.hull_max
        B.think(g, s)
        assert s.brain.home is careful, (cls, big)
        if careful:
            assert s.brain.goal == g.docks[0]  # not on its own deck, under the blasts
    g = game(on={"garage": True, "hulls": False})
    own_station(g, 0)
    s = met(g, "scout")
    s.hull = 0.84 * s.hull_max
    B.think(g, s)
    assert not s.brain.home  # as live


def test_with_a_friend_near_the_station_a_light_ship_circles_instead_of_sitting_on_the_deck():
    def job(cls="scout", big="gunship", friend=True, capture=0.0, owner=0):
        g = game()
        if owner is not None:
            own_station(g, owner)
        s = met(g, cls, big)
        if friend:
            put(g, g.ships[1], SX, SY + 200)
        if capture:
            s.station = {"o": -1, "a": [0] * 4, "b": 0, "c": [0, capture, 0]}
        B.think(g, s)
        return s.brain.job
    assert job() == job(cls="interceptor") == job(owner=None) == "hunt"
    assert job(friend=False) == job(big="fighter") == job(cls="fighter") == "hold"
    assert job(owner=None, capture=5.0) != "hunt"


def test_a_beam_ship_circles_at_the_end_of_its_reach():
    for cls, up, want in (("interceptor", False, 0.9 * 260), ("interceptor", True, 0.9 * 300), ("fighter", False, None)):
        g = game()
        s = met(g, cls, at_=(3000, 1000))
        s.upgraded = {cls} if up else set()
        s.refit()
        s.brain.foe = team(g, 1)[0].i
        reach = D.WEAPONS[s.gun]["range"]
        for scale in (1.0, 1.25):  # asked to keep farther away it still has to reach
            x, y = B._circle(g, s, s.brain, reach * scale)
            assert math.hypot(B.diff(g.ships[6].x, x), B.diff(g.ships[6].y, y)) == pytest.approx(want or 0.62 * reach * scale)


@pytest.mark.parametrize("hulls,back", [(True, False), (False, True)])
def test_outnumbered_is_counted_by_the_largest_enemy_team(hulls, back):
    g = game(3, on={"garage": True, "hulls": hulls})
    s = put(g, g.ships[0], SX - 500, SY)
    put(g, g.ships[1], SX - 400, SY)
    g.t = 60.0
    for o in (*team(g, 1)[:2], *team(g, 2)[:2]):  # two against two and two
        s.brain.memory.saw((o.i, o.life), g.t, SX + 100, SY, 0, 0)
    assert B._outnumbered(g, s, s.brain, 2) is back
    o = team(g, 1)[2]
    s.brain.memory.saw((o.i, o.life), g.t, SX + 100, SY, 0, 0)
    assert B._outnumbered(g, s, s.brain, 2)


def looks(g, s, seconds=1.0):
    """One look into the shop, a second later."""
    g.t += seconds
    s.brain.shop_at = 0.0
    B.think(g, s)


def goals(g, *hulls):
    """What the bots of team 0 chose already, in the order of their seats."""
    for s, hull in zip(team(g, 0), hulls):
        s.brain.hull = hull
    return g.ships[0]


def die(g, s):
    s.gold *= D.DEATH_KEEP
    s.state = "dead"
    B.think(g, s)
    B.think(g, s)
    g._dock(s)


@pytest.mark.parametrize("teams", D.TEAM_COUNTS)
def test_a_team_keeps_to_its_mix_of_hulls_whatever_it_needs(teams):
    g = game(teams)
    rng, flown = random.Random(teams), set()
    for _ in range(40):
        for s in g.ships:
            s.gold = rng.choice([0, 300, 3000, 9000])
            s.brain.foes = {99: (rng.choice(D.CLASS_IDS), rng.randrange(2))}
            if rng.random() < 0.3:
                die(g, s)
            looks(g, s, 2.5)
        for t in range(teams):
            goal, fly = [s.brain.hull or s.cls for s in team(g, t)], [s.cls for s in team(g, t)]
            flown.update(fly)
            assert any(c in D.BOT_LIGHT for c in goal) and any(c in D.BOT_LIGHT for c in fly)
            for c in D.CLASSES:
                most = 1 if teams == 2 else {"dreadnought": 1, "scout": 3}.get(c, 2)  # six ships: one of each
                assert max(goal.count(c), 0 if c == "scout" else fly.count(c)) <= most, (c, goal, fly)
    assert len(flown) >= 5


def test_a_bot_with_a_goal_buys_two_cheap_parts_and_then_pays_in():
    g = game()
    s = goals(g, "frigate", "scout")
    for gold, engine, shield, gun, left in ((199, 0, 0, "light", 199), (200, 1, 0, "light", 0), (200, 1, 1, "light", 0),
                                            (499, 1, 1, "light", 499), (1400.5, 1, 1, "needle", 0.5)):
        s.gold = gold
        looks(g, s)
        assert (s.parts, s.cls, s.gun) == ({"engine": engine, "shield": shield, "repair": 0}, "scout", gun) and s.gold == left
    assert s.paid == {"frigate": 900} and s.brain.saves == "frigate"
    s.gold = 600
    looks(g, s)
    assert s.cls == "frigate" and s.gold == 0 and s.paid == {}
    s.gold = 199
    looks(g, s)
    assert s.gold == 199
    s.gold = 1300  # the repair bot first, then the gun, in the same way
    looks(g, s)
    assert s.parts["repair"] == 1 and s.gold == 0 and s.gun == "missile" and s.brain.saves == "remote" and s.paid == {"remote": 1100}
    s.gold = 100
    looks(g, s)
    assert s.gun == "remote" and s.gold == 0 and s.brain.saves is None and s.paid == {}
    s.gold = 500
    looks(g, s)
    assert sum(s.parts.values()) == 4 and s.gold == 0  # parts again, as soon as it can pay


@pytest.mark.parametrize("hull", ["interceptor", "fighter"])
def test_for_a_light_or_middling_hull_no_needle_gun_first(hull):
    g = game()
    s = goals(g, hull, "scout")
    s.parts.update(engine=1, shield=1)
    s.gold = 300.0
    looks(g, s)
    assert s.gun == "light" and s.paid == {hull: 300}


def test_with_the_whole_price_aboard_it_buys_the_hull_at_once():
    g = game()
    s = goals(g, "gunship", "scout")
    s.parts.update(engine=1, shield=1)
    s.gold = 1200.0
    looks(g, s)
    assert s.cls == "gunship" and s.gold == 0 and "scout" not in s.upgraded


def test_an_interceptor_buys_its_second_shield_before_its_gun():
    g = game()
    s = fit(g, goals(g, "interceptor", "scout"), "interceptor", parts=1)
    s.brain.since, s.gold = g.t, 499.0
    looks(g, s)
    assert s.gold == 499 and s.parts["shield"] == 1 and s.brain.saves is None
    s.gold = 600.0
    looks(g, s)
    assert s.parts["shield"] == 2 and s.paid == {"focus": 100}


def test_a_scout_by_choice_buys_as_with_the_scout_alone():
    g = game()
    s = goals(g, "scout", "gunship")
    s.gold = 500.0
    looks(g, s)
    assert s.gun == "needle" and s.gold == 0


def test_a_bot_keeps_its_goal_however_often_it_dies_and_what_it_paid():
    g = game()
    s = fit(g, goals(g, "dreadnought", "scout"), up=True, parts=1)
    for n in range(1, 8):
        s.gold = 300
        looks(g, s)
        die(g, s)
        assert s.brain.hull == s.brain.saves == "dreadnought" and s.paid == {"dreadnought": 300 * n} and s.gold == 0


def test_the_next_goal_is_the_first_one_below_with_room():
    g = game(time_limit=30)
    s = goals(g, "frigate", "scout", "gunship", "gunship", "fighter", "fighter")
    s.parts.update(engine=1, shield=1)
    s.gold, g.t = 10.0, 1500 - 700 / 7.7  # too late for the frigate, not for the 400 of an interceptor
    looks(g, s)
    assert s.brain.hull == s.brain.saves == "interceptor" and s.paid == {"interceptor": 10}


def test_a_bot_that_takes_over_goes_on_with_what_is_partly_paid():
    g = game()
    s = fit(g, g.ships[0], up=True, parts=1)
    s.paid, s.gold = {"gunship": 500}, 100.0
    s.brain = B.Brain()
    looks(g, s)
    assert s.brain.hull == "gunship" and s.paid == {"gunship": 600}


def test_it_never_saves_for_a_hull_it_would_fly_less_than_five_minutes():
    g = game(time_limit=30)
    s = fit(g, goals(g, "dreadnought", "scout"), up=True, parts=1)
    s.gold = 1000.0
    g.t = 1500 - 1200 / 7.7 - 3  # just enough time for the missing 1,200
    looks(g, s)
    assert s.brain.saves == "dreadnought" and s.paid == {"dreadnought": 1000}
    s.gold = 900.0
    looks(g, s, 60)  # what it paid in counts: 300 more are in time
    assert s.brain.saves == "dreadnought" and s.paid == {"dreadnought": 1900}
    s = goals(g, "dreadnought", "scout")
    s.paid, s.gold = {}, 1000.0
    looks(g, s, 4)
    assert s.cls == "fighter"  # what it can pay now


def test_nobody_saves_in_the_last_three_minutes():
    g = game(time_limit=30)
    s = goals(g, "gunship", "scout")
    g.t, s.gold = 1625.0, 700.0
    looks(g, s)
    assert s.brain.saves is None and s.gold < 200
    s = fit(g, g.ships[2], "fighter")
    s.gold, s.brain.hull, s.brain.since = 850.0, "fighter", g.t
    looks(g, s)
    assert s.gold == 250 and all(s.parts.values())  # no waiting for the railgun


def test_it_pays_in_for_the_gun_and_buys_parts_once_there_is_no_time_for_it():
    g = game(time_limit=30)
    s = fit(g, goals(g, "gunship", "scout"), "gunship", parts=1)
    s.brain.foes = {99: ("scout", 0)}
    s.gold = 600.0
    looks(g, s)
    assert s.brain.saves == "charged" and s.gold == 0 and s.paid == {"charged": 600}
    die(g, s)
    s.gold, g.t = 100.0, 1470.0  # 300 more can't be there in time
    looks(g, s)
    assert s.brain.saves is None and s.gold == 100 and s.gun == "plasma" and s.cls == "gunship"


def test_no_second_goal_within_five_minutes_and_one_swap_a_life():
    g = game()
    s = fit(g, goals(g, "fighter", "scout"), "fighter", True, parts=3)
    s.brain.foes = {99: ("interceptor", 0)}
    s.gold = 5000.0
    looks(g, s, D.BOT_NEXT_GOAL - 1)
    assert s.owned == {"scout", "fighter"} and s.gold == 5000
    looks(g, s, 2)
    assert s.cls == "dreadnought"  # nobody has one, and it crushes Interceptors
    for m in team(g, 0)[2:]:
        m.brain.hull = "gunship"
    s.upgraded, s.gold = {"scout"}, 0.0
    s.brain.foes = {99: ("dreadnought", 1)}  # a needle Scout is what beats it
    g.ships[1].brain.hull = "interceptor"
    want = "scout"
    assert max(s.owned, key=lambda c: B._worth(g, s, c)) == want
    looks(g, s)
    assert s.cls == "dreadnought"  # bought it in this life: no change now
    die(g, s)
    looks(g, s)
    assert s.cls == want and s.owned == {"scout", "fighter", "dreadnought"}
    s.brain.foes = {}
    for m in team(g, 0)[1:]:
        m.brain.hull = want
    looks(g, s)
    assert s.cls == want


def test_with_the_price_aboard_it_flies_home_unless_somebody_is_near_or_it_sits_out_a_capture():
    g = game()
    s = goals(g, "interceptor", "scout")
    s.parts.update(engine=1, shield=1)
    looks(g, s)
    assert s.brain.saves == "interceptor"
    put(g, s, SX - 900, SY)
    s.paid, s.gold = {"interceptor": 100}, 299.0
    looks(g, s)
    assert s.brain.job != "shop"
    s.gold = 300.0
    looks(g, s)
    assert s.brain.job == "shop" and s.brain.goal == g.docks[0]
    foe = put(g, team(g, 1)[0], SX - 700, SY)
    looks(g, s)
    assert s.brain.job != "shop"
    put(g, foe, SX, 5900)
    put(g, s, SX, SY + 50)
    s.station = {"o": -1, "a": [0] * 4, "b": 0, "c": [0, 9.0, 0]}
    B.think(g, s)
    assert s.brain.job != "shop"
    s.station = {"o": 0, "a": [4] * 4, "b": 4, "c": [-1, 0.0, 0]}
    B.think(g, s)
    assert s.brain.job == "shop" and at(s, *s.brain.goal) < D.DECK_R * 2 and s.brain.goal != g.docks[0]  # its own station is nearer


def test_a_bots_hull_follows_what_its_seat_saw_and_nothing_else():
    """An enemy it never had on its screen changes no choice (V7); one it met is remembered as it looked."""
    def choice(cls, x):
        g = game()
        s = g.ships[0]
        put(g, fit(g, team(g, 1)[0], cls, True), x, g.docks[0][1])
        looks(g, s)
        return s.brain.hull, s.brain.foes
    assert choice("scout", SX) == choice("dreadnought", SX) and choice("scout", SX)[1] == {}
    assert choice("dreadnought", SX - 1500 + 400)[1] == {6: ("dreadnought", 1)}


def test_with_the_other_hulls_off_bots_shop_as_in_release_2(monkeypatch):
    monkeypatch.setattr(B, "_garage", lambda *a: 1 / 0)
    g = game(on=GARAGE)
    s = g.ships[0]
    s.gold = 5000.0
    looks(g, s)
    assert s.gun == "needle" and s.brain.saves is None


def flies_alone(g, s):
    g._bot = lambda o, real=type(g)._bot: real(g, o) if o is s else None


@pytest.mark.parametrize("cls,up", [(c, u) for c in D.CLASSES for u in (False, True)])
def test_a_bot_hits_with_every_gun_a_ship_and_the_station(cls, up):
    g = game()
    foe = put(g, team(g, 1)[0], 3000, 1000)
    s = put(g, fit(g, g.ships[0], cls, up), 2780, 1000)
    s.brain.hull = cls
    flies_alone(g, s)
    for _ in range(300):
        foe.vx, foe.vy = 40.0, 0.0
        put(g, s, foe.x - 180, foe.y, aim=s.aim, dist=s.dist)
        g.step(DT)
    assert foe.deaths or foe.hull < 0.7 * foe.hull_max
    g = game()
    st = own_station(g, 1)
    if cls == "interceptor":  # while more arms stand it hunts ships
        for i in (0, 2, 3):
            g._hurt_station(i, 1e5, g.ships[0])
    before = sum(st.arms) + st.orb
    s = put(g, fit(g, g.ships[0], cls, up, 3), SX - 520, SY)
    s.brain.hull = cls
    flies_alone(g, s)
    g._arm_guns = lambda dt: None
    for _ in range(300):
        s.brain.push = True
        g.step(DT)
    assert sum(st.arms) + st.orb < before - 0.1


def test_a_match_with_every_hull():
    """Half an hour, watched: every hull is flown, and no team flies two Dreadnoughts ("Done means" 16)."""
    r = nebula_life.play(2, 30, 3, hulls=True, limit=30)
    assert r["flew"] == set(D.CLASSES) and r["big"] == 1
    assert set(r["flown"][15]) == set(D.CLASSES)
    assert [sum(k[1] == t for k in r["kills"]) for t in (0, 1)] == r["score"]
