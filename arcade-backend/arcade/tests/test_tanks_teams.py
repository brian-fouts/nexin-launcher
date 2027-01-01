"""Nexin Tanks, people: the mayor, successors and requests to join (docs/arcade/nexin-tanks.md "Roles")."""
import itertools

from arcade.games import tanks_data as D
from arcade.games.tanks_teams import Member, Team, next_mayor


def who(*rows):
    """(n, kind): p a person, x a person whose page is gone, b a bot; capital = in a tank, small = in the holding cell."""
    return [Member(n, k.lower() == "b", i, k.isupper(), k.lower() != "x") for i, (n, k) in enumerate(rows)]


def test_when_the_mayor_dies_the_successor_else_who_joined_first_takes_over():
    t = who((1, "p"), (2, "P"), (3, "P"))
    assert next_mayor(t, 1, 3) == 3 and next_mayor(t, 1, None) == 2
    assert next_mayor(who((1, "p"), (2, "P"), (3, "p")), 1, 3) == 2  # the successor is in the cell too


def test_nobody_in_a_tank_means_the_team_has_lost():
    assert next_mayor(who((1, "p"), (2, "p"), (3, "b")), 1, 2) is None


def test_people_come_before_bots_and_take_over_the_moment_they_are_in_a_tank():
    assert next_mayor(who((1, "p"), (2, "B"), (3, "P")), 1, None) == 3
    assert next_mayor(who((1, "p"), (2, "B")), 1, None) == 2
    assert next_mayor(who((1, "P"), (2, "B")), 2, None) == 1


def test_a_mayor_whose_page_is_gone_keeps_it_only_while_no_other_person_is_in_a_tank():
    assert next_mayor(who((1, "X"), (2, "P")), 1, None) == 2
    assert next_mayor(who((1, "X"), (2, "p"), (3, "B")), 1, None) == 1


def test_a_returning_mayor_is_a_normal_member():
    t = Team(0, 1)
    assert t.settle(who((1, "p"), (2, "P"))) and t.mayor == 2
    assert not t.settle(who((1, "P"), (2, "P"))) and t.mayor == 2


def test_there_is_never_a_dead_or_missing_mayor_whatever_happens():
    kinds = "PpXxBb"
    for a, b, c in itertools.product(kinds, repeat=3):
        for mayor in (1, 2, 3, 9):
            for successor in (None, 1, 2, 3):
                m = who((1, a), (2, b), (3, c))
                n = next_mayor(m, mayor, successor)
                tanks = {q.n for q in m if q.in_tank}
                assert (n in tanks) if tanks else n is None
                if any(q.in_tank and not q.bot for q in m):
                    assert not m[n - 1].bot


def test_a_bot_mayor_names_the_person_who_is_here_longest():
    t = Team(0, 5)
    t.settle(who((5, "B"), (6, "p"), (7, "p")))
    assert t.mayor == 5 and t.successor == 6
    t.settle(who((5, "B"), (7, "p")))
    assert t.successor == 7


def test_only_the_mayor_names_a_successor_and_never_a_bot_or_themselves():
    t, m = Team(0, 1), who((1, "P"), (2, "P"), (3, "B"))
    assert not t.name(2, 2, m) and not t.name(1, 1, m) and not t.name(1, 3, m) and not t.name(1, 9, m)
    assert t.name(1, 2, m) and t.successor == 2 and t.name(1, None, m) and t.successor is None
    t.name(1, 2, m)
    t.settle(m[:1])
    assert t.successor is None  # they left
    assert t.may_fire(1, 2, m) and not t.may_fire(1, 1, m) and not t.may_fire(2, 1, m) and not t.may_fire(1, 9, m)


def test_requests_wait_for_the_mayor_and_never_accept_themselves():
    t = Team(0, 1)
    assert t.ask(7, 0, 2) is None and t.ask(7, 1, 2) is None and len(t.asks) == 1
    assert not t.answer(2, 7, True, 5, 2) and t.answer(1, 7, True, 5, 2) and not t.asks
    t.ask(8, 10, 2)
    assert t.tidy(10 + D.REQUEST_SECONDS - 1) == [] and t.tidy(10 + D.REQUEST_SECONDS) == [8] and not t.asks
    assert t.ask(8, 80, 2) is None  # running out is not a no


def test_someone_declined_or_fired_waits_two_minutes():
    t = Team(0, 1)
    t.ask(7, 0, 1)
    assert not t.answer(1, 7, False, 0, 1) and t.ask(7, 119, 1) == "wait" and t.ask(7, 120, 1) is None


def test_a_full_city_takes_nobody_even_after_a_request():
    t = Team(0, 1)
    assert t.ask(7, 0, 4) == "full"
    t.ask(7, 0, 3)
    assert not t.answer(1, 7, True, 1, 4) and t.asks


def test_a_bot_on_its_way_with_the_orb_is_mayor_only_when_nobody_else_is_there():
    orb, other = Member(1, True, 1, True, True, True), Member(2, True, 2, True, True)
    assert next_mayor([orb, other], 1, None) == 2 and next_mayor([orb], 2, None) == 1
