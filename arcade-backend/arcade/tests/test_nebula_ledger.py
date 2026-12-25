"""The ledger the browser scripts check a page's gold against (arcade/tools/nebula_rehearsal.py): right in a real match,
and it shows gold that came in twice."""
import pytest

from arcade.tools.nebula_rehearsal import Ledger, hulls_from

from .nebula_kit import DT, game, run


def agrees(book, g, who=None):
    rows = [book.of(s) for s in (who or g.ships)]
    return all(abs(r["gold"] - r["should"]) < 1 and r["payments"] == r["earned"] for r in rows)


@pytest.mark.parametrize("teams", [2, 3])
def test_it_agrees_with_a_real_match(teams):
    g = game(teams, idle_bots=False)
    book = Ledger(g)
    run(g, 150)
    assert sum(s.kills + s.assists + s.captures for s in g.ships) > 5 and any(s.deaths for s in g.ships)
    assert any(len(s.owned) > 1 or s.paid or any(s.parts.values()) for s in g.ships) and agrees(book, g)


def test_it_knows_nobody_is_paid_while_the_docks_are_shut():
    g = game(begin=False, shut=True)
    g.add_player("p", "p")
    g.set_connected("p", True)
    g.begin()
    book = Ledger(g)
    run(g, 5)
    assert not g.opened and agrees(book, g)
    run(g, 60)
    assert g.opened and g.ship_of("p").gold > 150 and agrees(book, g)


def test_gold_that_comes_in_twice_shows():
    g = game()
    book, s = Ledger(g), g.ships[0]
    run(g, 5)
    assert agrees(book, g)
    g._die(g.ships[6])
    s.kills += 1
    g._pay(s, 125)
    assert agrees(book, g)
    g._pay(s, 125)  # one kill, paid twice
    assert not agrees(book, g, [s])
    g = game()
    book, s = Ledger(g), g.ships[0]
    g.step(DT)
    s.gold += 30  # from nowhere
    assert not agrees(book, g, [s])


def test_the_hulls_of_a_rehearsal():
    assert hulls_from("all") is True and hulls_from("dreadnought,nope") == ("dreadnought",)
