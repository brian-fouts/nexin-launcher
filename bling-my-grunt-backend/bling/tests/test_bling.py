"""Bling My Grunt: bots (or scripted players) play without errors, views are JSON-safe, inputs are validated,
and the game ends."""
import random

from gamekit.testing import run, smoke, views_ok

from bling import game as bling
from bling.spec import SPEC


def test_spec_game_runs():
    smoke(SPEC)


def test_bling_upgrades_show_and_cost_more():
    g = bling.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    p = g.p["a"]
    p["gold"] = 1000
    c0 = bling.cost("weapon", 0)
    assert g.buy("a", "weapon")
    assert p["gold"] == 1000 - c0
    assert bling.cost("weapon", 1) > c0
    assert g.stats("a")["dmg"] == bling.GRUNT["dmg"] + 5
    assert not g.buy("a", "lasers")
    assert g.view("b")["bases"][0]["lv"]["weapon"] == 1  # everyone sees your bling


def test_bling_bots_end_the_game():
    g = bling.Game({"time_limit": 5}, random.Random(7))
    g.add_player("h", "H")
    for _ in range(3):
        g.add_bot()
    g.begin()
    run(g, 5 * 60 + 5)
    assert g.result
    views_ok(g, g.p)


def test_bling_late_joiner_watches():
    g = bling.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    assert not g.add_player("late", "Late")
