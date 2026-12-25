"""A held thrust key never launches a ship: it must come up after the ship docked, and be pressed again."""
import math

import pytest

from arcade.games import nebula, nebula_data as D
from arcade.games.nebula import DEAD, DOCKED, FLYING
from arcade.games.nebula_wrap import diff

from .nebula_kit import DT, game, run


class Page:
    """A browser: release 1's messages, or with `life` as this release's say it."""

    def __init__(self, g, new=True, pid="p"):
        self.g, self.new, self.pid, self.seq = g, new, pid, 0

    def keys(self, mx=0.0, my=0.0, life=None):
        self.seq += 1
        msg = {"seq": self.seq, "mx": mx, "my": my, "aim": 0.0, "dist": 500, "fire": 0, "press": 0, "aspect": 1.7}
        if self.new:
            msg["life"] = self.g.ship_of(self.pid).life if life is None else life
        self.g.command(self.pid, msg)

    def hold(self, seconds, mx=0.0, my=0.0):
        """The keys stay as they are; the page says so twice a second."""
        for _ in range(round(seconds * 2)):
            self.keys(mx, my)
            run(self.g, 0.5)


def flight(new=True):
    g = game(begin=False)
    g.add_player("p", "x")
    g.set_connected("p", True)
    g.begin()
    return g, g.ship_of("p"), Page(g, new)


def die(g, s):
    s.state, s.respawn_at = DEAD, g.t + D.RESPAWN


@pytest.fixture(params=[True, False], ids=["this page", "a release 1 page"])
def new(request):
    return request.param


def test_a_key_held_through_death_waits_in_the_dock_until_it_is_pressed_again(new):
    g, s, page = flight(new)
    page.keys()
    page.keys(my=-1.0)
    g.step(DT)
    assert s.state == FLYING
    die(g, s)
    page.hold(D.RESPAWN + 10, my=-1.0)
    me = g.view("p")["me"]
    assert (s.state, me["st"], me["shop"], me["wait"]) == (DOCKED, "docked", True, 1) and (s.vx, s.vy) == (0, 0)
    s.gold = 1000.0
    g.command("p", {"act": "buy", "item": "needle"})
    assert s.gun == "needle"
    page.keys(mx=0.7, my=-0.7)  # one more key, or another way: still not let go
    g.step(DT)
    assert s.state == DOCKED
    page.keys()
    g.step(DT)
    assert s.state == DOCKED and "wait" not in g.view("p")["me"]
    page.keys(my=-1.0)
    g.step(DT)
    assert s.state == FLYING


def test_a_key_let_go_while_dead_launches_at_the_next_press(new):
    g, s, page = flight(new)
    page.keys()
    page.keys(mx=1.0)
    g.step(DT)
    die(g, s)
    page.keys()
    run(g, D.RESPAWN + 0.1)
    assert s.state == DOCKED and "wait" not in g.view("p")["me"]
    page.keys(mx=1.0)
    g.step(DT)
    assert s.state == FLYING


def test_the_first_dock_of_a_match_too(new):
    """A key already down when the page comes; and one pressed before the start."""
    g, s, page = flight(new)
    page.hold(3, mx=1.0)
    assert s.state == DOCKED and g.view("p")["me"]["wait"] == 1
    page.keys()
    page.keys(mx=1.0)
    g.step(DT)
    assert s.state == FLYING


def test_a_quiet_line_is_no_letting_go(new):
    g, s, page = flight(new)
    page.keys()
    page.keys(mx=1.0)
    g.step(DT)
    die(g, s)
    run(g, D.RESPAWN + D.INPUT_STALE + 1)  # nothing came: the server lets the keys go by itself
    assert s.state == DOCKED and s.mx == 0
    page.hold(2, mx=1.0)
    assert s.state == DOCKED


def test_a_page_that_comes_back_with_the_key_down(new):
    g, s, page = flight(new)
    page.keys()
    g.set_connected("p", False)
    g.set_connected("p", True)
    page.hold(2, mx=1.0)
    assert s.state == DOCKED
    page.keys()
    page.keys(mx=1.0)
    g.step(DT)
    assert s.state == FLYING


def test_a_press_for_the_last_ship_that_arrives_late():
    g, s, page = flight()
    page.keys()
    was = s.life
    die(g, s)
    run(g, D.RESPAWN + DT)
    assert s.state == DOCKED and s.life == was + 1
    page.keys(mx=1.0, life=was)  # pressed before the page saw the new ship
    page.hold(1, mx=1.0)
    assert s.state == DOCKED
    page.keys()
    page.keys(mx=1.0)
    g.step(DT)
    assert s.state == FLYING


def test_flying_home_keeps_flying_and_shopping(new):
    """At home a ship in flight stays in flight: nothing launches, and the shop is open to it."""
    g, s, page = flight(new)
    page.keys()
    page.keys(mx=1.0)
    g.step(DT)
    page.keys(mx=1.0)
    g.step(DT)
    s.x, s.y = g.docks[s.team]
    s.vx = s.vy = 0.0
    page.keys()
    run(g, 1)
    me = g.view("p")["me"]
    assert s.state == FLYING and me["shop"] and "wait" not in me


@pytest.mark.parametrize("dead", [False, True], ids=["docked", "dead"])
def test_a_page_that_reloads_finds_its_ship_still_in_the_dock(dead):
    g = game(begin=False, idle_bots=False)
    g.add_player("p", "x")
    g.set_connected("p", True)
    g.begin()
    s = g.ship_of("p")
    run(g, 5)
    if dead:
        die(g, s)
    g.set_connected("p", False)
    run(g, D.RELOAD - 0.5)
    assert not s.bot and s.state == DOCKED and all(o.state != DOCKED for o in g.ships if o is not s and o.life == 1)
    g.set_connected("p", True)
    me = g.view("p")["me"]
    assert (me["st"], me["shop"], me.get("auto")) == ("docked", True, None)
    run(g, 20)
    assert s.state == DOCKED  # theirs again: it waits for them
    g.set_connected("p", False)
    run(g, D.RELOAD + 0.3)
    assert s.bot and s.state == FLYING and g.ship_of("p") is None  # not coming back: a bot of its own


def test_a_ship_left_in_flight_coasts_until_its_person_is_back():
    g = game(begin=False)
    g.add_player("p", "x")
    g.set_connected("p", True)
    g.begin()
    g._bot = nebula.Game._bot.__get__(g)
    s, page = g.ship_of("p"), Page(g)
    life = s.life
    page.keys()
    page.keys(mx=1.0)
    g.step(DT)
    g.set_connected("p", False)
    x, v, aim = s.x, math.hypot(s.vx, s.vy), s.aim
    run(g, 1)
    assert s.state == FLYING and not (s.mx or s.my or s.fire) and s.x != x and s.aim == aim
    assert math.hypot(s.vx, s.vy) < v
    g.set_connected("p", True)
    assert g.ship_of("p") is s and s.state == FLYING and s.life == life


def test_bots_launch_as_ever():
    g = game(idle_bots=False)
    run(g, 1)
    assert all(s.state == FLYING for s in g.ships) and not any(s.loose for s in g.ships)


# ------------------------------------------------------------------------ the heading before the mouse has said anything
def no_mouse(g, seq, **keys):
    s = g.ship_of("p")
    g.command("p", {"seq": seq, "mx": 0, "my": 0, "fire": 0, "press": 0, "aspect": 1.7, "life": s.life, **keys})


def to_station(g, s):
    x, y = g.docks[s.team]
    return math.atan2(diff(y, D.STATION_Y), diff(x, D.STATION_X))


def off(a, b):
    return abs(math.remainder(a - b, math.tau))


@pytest.mark.parametrize("teams", D.TEAM_COUNTS)
@pytest.mark.parametrize("how", ["the first dock", "after a respawn", "a late join", "a reload"])
def test_until_the_mouse_moves_the_ship_launches_towards_the_station(teams, how):
    for team in range(teams):
        g = game(teams, begin=False)
        people = [f"b{i}" for i in range(team)] + ["p"]  # one a team, so "p" is on this one
        for who in people:
            g.add_player(who, who)
        g.begin()
        s = g.ship_of("p")
        if how == "after a respawn":
            no_mouse(g, 1)
            no_mouse(g, 2, mx=1)
            run(g, 1)
            assert s.state == FLYING
            s.aim = 1.0
            die(g, s)
            no_mouse(g, 3)
            run(g, D.RESPAWN + 0.1)
        elif how != "the first dock":
            g.set_connected("p", False)
            run(g, 1)
            g.set_connected("p", True)
        assert s.state == DOCKED
        no_mouse(g, 4)
        run(g, 0.2)
        assert off(g.view("p")["me"]["aim"], to_station(g, s)) < 1e-3  # what the page draws and launches by
        no_mouse(g, 5, my=1)
        g.step(DT)
        assert s.state == FLYING and off(math.atan2(s.vy, s.vx), to_station(g, s)) < 0.05
        g.command("p", {"seq": 6, "my": 1, "aim": 2.5, "dist": 90})
        assert (s.aim, s.dist) == (2.5, 90)


def test_nothing_turns_your_ship_while_you_are_idle():
    g, s, _ = flight()
    g._bot = nebula.Game._bot.__get__(g)
    s.state, s.ring, s.aim = FLYING, None, 0.7
    for n in range(1, 60):
        no_mouse(g, n)
        run(g, 0.5)
        if s.state != FLYING:  # shot by a bot: allowed
            break
        assert s.aim == 0.7
