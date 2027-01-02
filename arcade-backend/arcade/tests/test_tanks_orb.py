"""Nexin Tanks: the orb, rockets, the way to cities worth orbing, and scores (docs/arcade/nexin-tanks.md "Scores", "Items")."""
import math

import pytest

from arcade.games import tanks_data as D
from arcade.games.tanks import MENU, Game
from arcade.tests.test_tanks import arm, game, put, run
from arcade.tests.test_tanks_game import act, build, city, give, heard, rich


def orb_factory(g):
    """The first city with a working orb factory that has one ready."""
    c = rich(g)
    c.known.add("orb")
    build(g, "research", "orb", 95, 81).done = True
    b = build(g, "factory", "orb", 95, 71)
    assert b.housed
    b.stock = 1
    return c, b


def on_bay(g, pid, team):
    x, y = g.map.sites[team][:2]
    put(g, pid, x, y + 2)


def open_up(c):
    """Makes a city one that can be orbed: an orb factory, out of everybody's way."""
    c.build("factory", "orb", c.site[0] + 30, c.site[1] + 30)


def test_an_orb_on_a_rivals_command_centre_destroys_the_city_at_once():
    g = game(6)  # p1 and p5 are Red, p2 and p6 Blue
    blue = g.cities[1]
    open_up(blue)
    blue.most = 20
    give(g, "p1", "orb")
    give(g, "p1", "laser", 3)
    on_bay(g, "p1", 1)
    act(g, "p1", "grab")
    assert 1 not in g.cities and 1 not in g.teams and heard(g, "blast", tm=1) and heard(g, "fell", tm=1)[0]["pts"] == 57 and heard(g, "fell", how="orbed")
    assert all(g.players[p].team == MENU and g.players[p].tank is None and g.players[p].foot is None for p in ("p2", "p6"))
    assert g.view("p2")["menu"]["news"] == ["orbed", g.players["p1"].name]
    assert g.players["p1"].score == g.players["p5"].score == 57 and g.players["p1"].bag == {"laser": 3}
    assert g.players["p1"].kills == 0 and not any(q.team == 1 for q in g.field.things.values())
    run(g, 0.1)


def test_a_small_city_your_own_and_open_ground_keep_the_orb():
    g = game(2)
    give(g, "p1", "orb")
    on_bay(g, "p1", 1)
    act(g, "p1", "grab")
    assert 1 in g.cities and heard(g, "no", to="p1", why="small")
    open_up(g.cities[0])
    on_bay(g, "p1", 0)
    act(g, "p1", "grab")
    put(g, "p1", 200, 60)
    act(g, "p1", "use", item="orb")
    assert heard(g, "no", to="p1", why="centre")
    assert set(g.cities) == {0, 1} and g.players["p1"].bag["orb"] == 1


@pytest.mark.parametrize("most,points", [(7, 7), (15, 32), (20, 57), (36, 185), (50, 185)])
def test_a_city_is_worth_what_it_was_at_its_biggest(most, points):
    c = game(1).cities[0]
    c.most = most
    assert c.worth == points


def test_one_orb_per_team_and_the_next_only_when_it_is_gone():
    g = game(5)
    c, b = orb_factory(g)
    put(g, "p5", b.x + 3, b.y + 5)
    act(g, "p5", "grab")
    assert g.players["p5"].bag == {"orb": 1} and b.stock == 0 and heard(g, "noorb", to="p5")
    b.work = D.MAKE["orb"] - 0.1
    run(g, 1)
    assert b.stock == 0
    g._hurt(g.players["p5"], 100, 0, 0)
    run(g, 1)
    assert g.players["p5"].bag == {} and b.stock == 1 and heard(g, "orb", tm=0)


def test_losing_the_factory_takes_the_orb_out_of_your_hands():
    g = game(1)
    _, b = orb_factory(g)
    put(g, "p1", b.x + 3, b.y + 5)
    act(g, "p1", "grab")
    act(g, "p1", "raze", id=b.id)
    assert not g.players["p1"].bag.get("orb")


def test_three_rival_shots_destroy_an_orb_on_its_bay_and_your_own_do_not():
    g = game(5)
    c, b = orb_factory(g)
    arm(g, "p5", "p2")
    put(g, "p5", b.x + 3, b.y + 12, -math.pi / 2)
    run(g, 2, p5=D.FIRE)
    assert b.stock == 1 and c.orb_hits == 0
    put(g, "p5", 200, 60)
    put(g, "p2", b.x + 3, b.y + 12, -math.pi / 2)
    run(g, 0.9, p2=D.FIRE)
    assert b.stock == 1 and c.orb_hits == 2
    run(g, 0.6, p2=D.FIRE)
    assert b.stock == 0 and heard(g, "orbgone", tm=0) and b.id in c.buildings


def test_a_carrier_is_slower_and_everybody_sees_the_orb():
    g = game(2)
    put(g, "p1", 200, 60)
    give(g, "p1", "orb")
    x = g.players["p1"].tank[0]
    put(g, "p2", 200, 64)
    assert g.view("p2")["tanks"][0][5] == 2
    run(g, 2, p1=D.FWD)
    assert g.players["p1"].tank[3] == pytest.approx(D.SPEED * D.ORB_SLOW) and g.players["p1"].tank[0] > x


def test_a_bazooka_shot_flies_straight_and_takes_forty():
    g = game(2)
    put(g, "p1", 200, 60)
    put(g, "p2", 210, 60)
    run(g, 0.1, p1=D.ROCKET)
    assert not heard(g, "shot")
    give(g, "p1", "rocket", 1)
    run(g, 1.1, p1=D.ROCKET)
    assert heard(g, "shot", w=3) and g.players["p2"].hp == 20 and g.players["p1"].bag["rocket"] == 1  # a gun: it stays


def test_the_fire_key_fires_the_bazooka_when_you_have_one():
    g = game(2)
    put(g, "p1", 200, 60)
    put(g, "p2", 210, 60)
    give(g, "p1", "laser", 1)
    give(g, "p1", "rocket", 1)
    run(g, 0.1, p1=D.FIRE | D.ROCKET)
    assert heard(g, "shot", w=3) and not heard(g, "shot", w=1)
    g.players["p1"].bag["rocket"] = 0
    run(g, 1.0, p1=D.FIRE | D.ROCKET)
    assert heard(g, "shot", w=1) and g.players["p1"].bag["laser"] == 1
    assert D.CARRY["rocket"] == 1 and D.EXIST["rocket"] == D.PER_CITY  # one for each player


def test_pointers_show_only_the_way_to_orbable_rivals_off_your_screen():
    g = game(3)
    assert "to" not in g.view("p1")
    open_up(g.cities[0])
    open_up(g.cities[1])
    (team, a), = g.view("p1")["to"]
    assert team == 1 and a == pytest.approx(0, abs=0.1)
    on_bay(g, "p1", 1)
    assert "to" not in g.view("p1")


def test_your_own_team_hears_when_it_can_be_orbed():
    g = game(2)
    open_up(g.cities[0])
    run(g, 0.1)
    e, = heard(g, "orbable", tm=0)
    assert g.fx_visible("p1", e) and not g.fx_visible("p2", e)


# ------------------------------------------------------------------ scores
def test_kills_and_buildings_score_but_not_the_same_victim_again():
    g = game(6)
    for _ in range(2):
        g._hurt(g.players["p2"], 100, g.players["p1"].n, 0)
        run(g, 0.05)
        g._arrive(g.players["p2"])
    assert g.players["p1"].score == 2 and g.players["p1"].kills == 2
    g._hurt(g.players["p5"], 100, g.players["p1"].n, 0)
    run(g, 0.05)
    assert g.players["p1"].score == 2
    g.t += D.SAME_VICTIM
    for p in g.players.values():
        p.active = g.t
    g._hurt(g.players["p2"], 100, g.players["p1"].n, 0)
    run(g, 0.05)
    assert g.players["p1"].score == 4 and next(r for r in g.view("p1")["board"] if r[0] == g.players["p1"].n)[6] == 4


def test_wiping_a_city_out_pays_a_quarter_to_the_whole_team():
    g = game(5)
    g.cities[1].most = 36
    g._hurt(g.players["p2"], 100, g.players["p5"].n, 0)
    run(g, 0.05)
    assert 1 not in g.cities and g.players["p1"].score == 46 and g.players["p5"].score == 48


def test_a_page_learns_of_rivals_only_by_meeting_them():
    g = game(3)
    a, b = g.players["p1"], g.players["p2"]
    put(g, "p1", 200, 60)
    put(g, "p2", 300, 60)
    v = g.view("p1")
    assert [r[0] for r in v["board"]] == [a.n] and [t[0] for t in v["teams"]] == [a.team]
    g.emit("kill", v=b.n, by=0, bt=2, tm=b.team)
    g.emit("fell", tm=b.team, how="wiped", by=0, bt=2, pts=0)
    assert not any(g.fx_visible("p1", e) for e in g.fx[-2:])
    b.score, b.kills = 7, 3
    put(g, "p2", 206, 60)
    v = g.view("p1", v["bv"])  # sent at once, though nobody's score changed
    assert [b.n, b.name, b.team, 0, 0, 1, 0] in v["board"] and len(v["board"]) == 2
