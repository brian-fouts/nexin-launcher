"""The start of a match: the docks open together, once, when everybody is ready, 15 s after the first pilot is, or after a
minute. Until then nothing of the match has begun."""
import random

import pytest

from arcade.games import nebula, nebula_data as D
from arcade.games.nebula import DOCKED, FLYING

from .nebula_kit import DT, game, put, run
from .test_nebula_dock import Page


def match(*pids, teams=2, idle_bots=False, **kw):
    g = game(teams, begin=False, idle_bots=idle_bots, shut=True, **kw)
    for p in pids:
        g.add_player(p, p)
        g.set_connected(p, True)
    g.begin()
    return g, [g.ship_of(p) for p in pids], [page_of(g, p) for p in pids]


def page_of(g, pid):
    """A page that has said hello: no key is down."""
    page = Page(g, pid=pid)
    page.keys()
    return page


def wait(g, seconds, *pages, mx=0.0):
    """Time passes; `pages` say every half second that they are there."""
    for _ in range(round(seconds * 2)):
        for p in pages:
            p.keys(mx)
        run(g, 0.5)


def test_alone_your_own_first_press_opens_the_docks_at_once():
    g, (s,), (page,) = match("a")
    wait(g, 5, page)
    assert not g.opened and g.t == 0 and all(o.state == DOCKED for o in g.ships) and "wait" not in g.view("a")["me"]  # the page may launch it at once
    page.keys(mx=1.0)
    g.step(DT)
    assert g.opened and s.state == FLYING and g.t == pytest.approx(DT)
    run(g, 1)
    assert sum(o.state == FLYING for o in g.ships) == 12


def test_two_people_wait_for_each_other_and_a_press_registers():
    g, (a, b), (pa, pb) = match("a", "b")
    wait(g, 2, pa, pb)
    pa.keys(mx=1.0)
    g.step(DT)
    v, w = g.view("a"), g.view("b")
    assert v["docks"] == [15, 1, 1] and w["docks"] == [15, 1, 0] and g.view(None)["docks"] == [15, 1, 0]
    assert v["me"]["wait"] == 1 and "wait" not in w["me"]  # a page of the last release holds its ship too
    pa.keys()  # let go again: still ready
    wait(g, 3, pa, pb)
    assert not g.opened and all(o.state == DOCKED for o in g.ships) and g.view("a")["docks"] == [12, 1, 1]
    pb.keys(my=1.0)
    g.step(DT)
    assert g.opened and b.state == FLYING and a.state == DOCKED and "docks" not in g.view("a")
    pa.keys(mx=1.0)
    g.step(DT)
    assert a.state == FLYING


def test_a_key_still_held_when_they_open_launches_the_ship():
    g, (a, b), (pa, pb) = match("a", "b")
    pa.keys()
    pa.keys(mx=1.0)
    run(g, 1)
    pb.keys(my=1.0)
    g.step(DT)
    assert a.state == b.state == FLYING


@pytest.mark.parametrize("pressed_at, opens", [(None, 60), (3, 18), (50, 60)])
def test_nobody_waits_longer_than_15_s_after_the_first_or_a_minute_in_all(pressed_at, opens):
    g, _, (pa, pb) = match("a", "b", idle_bots=True)
    took = 0.0
    while not g.opened and took < 70:
        if took >= 1:
            (pa if took >= (pressed_at or 99) else pb).keys(mx=1.0 if took >= (pressed_at or 99) else 0.0)
        g.step(DT)
        took += DT
    assert took == pytest.approx(opens, abs=0.1) and g.held == pytest.approx(opens, abs=0.1) and g.t == pytest.approx(DT)


def test_with_nobody_but_bots_they_open_at_once():
    g, _, _ = match()
    assert "docks" not in g.view(None)
    g.step(DT)
    assert g.opened and g.t == DT and "held" not in g.view(None)


def test_nothing_runs_while_they_are_shut_but_the_shop():
    g, (a, b), (pa, pb) = match("a", "b", time_limit=5)
    a.gold = 1000.0
    before = [(s.x, s.y, s.aim) for s in g.ships]
    golds, bounties, look = [s.gold for s in g.ships], [g.bounty(s) for s in g.ships], g.station.look()
    wait(g, 20, pa, pb)
    v = g.view("a")
    assert (g.t, v["t"], v["held"]) == (0, 20, 20) and v["me"]["shop"]  # the page's clock runs on, the match's doesn't
    assert golds == [s.gold for s in g.ships] and bounties == [g.bounty(s) for s in g.ships] and look == g.station.look()
    assert before == [(s.x, s.y, s.aim) for s in g.ships]
    g.command("a", {"act": "buy", "item": "engine1"})
    assert a.parts["engine"] == 1 and a.gold == 1000 - D.PART_PRICES[0]
    g.command("a", {"act": "buy", "item": "interceptor"})
    for cls in ("scout", "interceptor"):  # between two swaps lies half a second, here too
        wait(g, 1, pa, pb)
        g.command("a", {"act": "swap", "cls": cls})
    assert a.cls == "interceptor" and a.gold == 1000 - D.PART_PRICES[0] - D.CLASSES["interceptor"]["price"]
    for p in (pa, pb):
        p.keys(mx=1.0)
    g.step(DT)
    g._bot = lambda s: None
    g.t = 299.99
    g.step(DT)
    assert g.result  # the full five minutes were played


def test_the_match_after_the_wait_is_the_one_without_it():
    def play(seconds):
        g, (a, b), (pa, pb) = match("a", "b", seed=9)
        wait(g, seconds, pa, pb)
        for p in (pa, pb):
            p.keys(mx=1.0)
        run(g, 20)
        return [(s.x, s.y, s.gold, s.hull, s.deaths) for s in g.ships], g.score
    assert play(0.5) == play(12)


def test_someone_who_joins_meanwhile_is_waited_for_too_but_the_time_limit_stands():
    g, _, (pa, pb) = match("a", "b", idle_bots=True)
    pa.keys(mx=1.0)
    wait(g, 5, pb)
    g.add_player("c", "c")
    g.set_connected("c", True)
    pb.keys(mx=1.0)
    g.step(DT)
    assert not g.opened and g.view("c")["docks"] == [10, 1, 0]
    page_of(g, "c").keys(mx=1.0)
    g.step(DT)
    assert g.opened and g.ship_of("c").state == FLYING


def test_a_late_joiner_launches_at_the_first_press_as_before():
    g, _, (pa,) = match("a", idle_bots=True)
    pa.keys(mx=1.0)
    run(g, 30)
    g.add_player("c", "c")
    g.set_connected("c", True)
    g.step(DT)
    assert g.ship_of("c").state == DOCKED and "docks" not in g.view("c")
    page_of(g, "c").keys(mx=1.0)
    g.step(DT)
    assert g.ship_of("c").state == FLYING


def test_who_leaves_is_waited_for_only_as_long_as_a_reload_takes():
    g, (a, b), (pa, pb) = match("a", "b", idle_bots=True)
    wait(g, 1, pa, pb)
    g.set_connected("b", False)
    pa.keys(mx=1.0)
    wait(g, D.RELOAD - 1, pa, mx=1.0)
    assert not g.opened
    wait(g, 1.5, pa, mx=1.0)
    assert g.opened and a.state == FLYING


def test_a_reload_while_they_are_shut_costs_nothing():
    g, (a,), _ = match("a")
    a.gold = 777.0
    g.set_connected("a", False)
    run(g, 4)
    assert not g.opened  # its five bots don't go without it
    g.set_connected("a", True)
    page = page_of(g, "a")
    wait(g, 1, page)
    assert not g.opened and a.gold == 777 and not a.bot
    page.keys(mx=1.0)
    g.step(DT)
    assert g.opened and a.state == FLYING


def test_a_ready_pilot_who_reloads_stays_ready():
    g, _, (pa, pb) = match("a", "b", idle_bots=True)
    pa.keys(mx=1.0)
    g.step(DT)
    g.set_connected("a", False)
    run(g, 1)
    g.set_connected("a", True)
    assert g.view("a")["docks"][1:] == [1, 1]
    pb.keys(mx=1.0)
    g.step(DT)
    assert g.opened


def test_an_idle_person_stays_in_the_dock_when_the_docks_open_and_after():
    g, (a, b), (pa, pb) = match("a", "b", idle_bots=True)
    a.gold = b.gold = 5000.0
    lives = [a.life, b.life]
    wait(g, D.DOCKS_MOST + 1, pa, pb)  # both pages are there, nobody touches a key
    assert g.opened and g.held == pytest.approx(D.DOCKS_MOST)  # and nobody holds the others up for longer
    wait(g, 90, pa, pb)
    for s in (a, b):
        assert not s.bot and s.state == DOCKED and s.gold > 5000 and not any(s.parts.values())
    assert [a.life, b.life] == lives


def test_a_window_resized_meanwhile_gets_its_view():
    g, (a, _), _ = match("a", "b")
    assert a.aspect == 1.7
    g.command("a", {"aspect": 1.5})
    assert a.aspect == 1.7  # one change every few seconds, here too
    run(g, D.ASPECT_LATCH + 0.1)
    g.command("a", {"aspect": 1.5})
    assert a.aspect == 1.5 and not g.opened


def test_everyone_gone_opens_them():
    g, _, _ = match("a", "b")
    for p in "ab":
        g.set_connected(p, False)
    run(g, D.RELOAD + 1)
    assert g.opened


def test_a_key_down_since_before_the_match_is_no_press():
    g, (a,), (page,) = match("a")
    page.keys(mx=1.0)
    page.keys(mx=1.0)
    a.loose, a.ready = False, False  # as at a page that never sent its keys up
    page.keys(mx=1.0)
    g.step(DT)
    assert not g.opened and g.view("a")["me"]["wait"] == 1


def test_bot_matches_don_t_know_the_docks_were_ever_shut():
    """The same seeds with the wait skipped: the same match."""
    def play(opened, teams):
        g = nebula.Game({"teams": teams}, random.Random(teams))
        g.opened = opened
        g.begin()
        run(g, 40)
        return [(s.x, s.y, s.gold, s.hull) for s in g.ships]
    for teams in D.TEAM_COUNTS:
        assert play(True, teams) == play(False, teams)
