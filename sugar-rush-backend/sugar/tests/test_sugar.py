"""Shroom World: bots (or scripted players) play without errors, views are JSON-safe, inputs are validated,
and the game ends."""
import json

from gamekit.testing import every_enemy_is_shown, level_well_formed, run, smoke, two_players

from sugar import game as sugar
from sugar.levels import SUGAR
from sugar.spec import SPEC


def test_spec_game_runs():
    smoke(SPEC)


def test_levels_are_well_formed():
    for L in SUGAR:
        level_well_formed(L)


def test_every_enemy_is_shown_where_it_is():
    every_enemy_is_shown(sugar.Game, SUGAR)


def _escape(module, **settings):
    return two_players(module.Game, **settings)


def test_respawn_freeze_stops_chain_deaths():
    g = _escape(sugar)
    for pid in g.players:
        g.command(pid, {"kx": 0, "ky": -1})  # holding "up" into the wall above the start
    c0 = g.continues
    run(g, 1.2)
    assert all(p.alive for p in g.players.values()) and g.continues == c0
    run(g, 1.2)  # free at 1.5 s, walks into the wall, everyone respawns frozen again
    assert g.continues == c0  # level 1 is a free warm-up
    assert all(p.ready > 0 for p in g.players.values())  # ...but they did wipe and respawn frozen
    g.level_i = 1
    run(g, 3)
    assert g.continues == c0 - 1
    assert not g.result


def test_sugar_crash():
    g = _escape(sugar)
    a = g.players["a"]
    a.sugar, a.ready = 100, 0
    g._deaths(1 / 30)
    assert not a.alive


def test_shroom_world_is_about_shrooms_not_candy():
    """Owner: "this lollypop game is supposed to be shroom world... everything should be psychedelic"."""
    assert sugar.PRESET.name == "Shroom World"
    assert SPEC.name == "Shroom World"
    text = json.dumps(sugar.PRESET.levels).lower()
    for word in ("candy", "lollipop", "sugar", "clown", "teacup", "mime"):
        assert word not in text, word
    g = _escape(sugar)
    a = g.players["a"]
    a.sugar, a.ready = 100, 0
    g.fx.clear()
    g._deaths(1 / 30)
    assert not a.alive and any(e.get("why") == "bad trip" for e in g.fx)
