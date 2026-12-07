"""Polar Pickup: bots (or scripted players) play without errors, views are JSON-safe, inputs are validated,
and the game ends."""

from gamekit import escape
from gamekit.testing import every_enemy_is_shown, level_well_formed, smoke, two_players

from polar import game as polar
from polar.levels import POLAR
from polar.spec import SPEC


def test_spec_game_runs():
    smoke(SPEC)


def test_levels_are_well_formed():
    for L in POLAR:
        level_well_formed(L)


def test_every_enemy_is_shown_where_it_is():
    every_enemy_is_shown(polar.Game, POLAR)


def _escape(module, **settings):
    return two_players(module.Game, **settings)


def test_polar_needs_boots_to_steer_and_checkpoint_revives():
    g = _escape(polar)
    a, b = g.players["a"], g.players["b"]
    a.x, a.y, a.on_ice, a.a = 12 * escape.T + 16, 2 * escape.T + 16, True, 0.0
    g.command("a", {"kx": 0, "ky": 1})
    g._move(a, 1 / 30)
    assert a.a == 0.0  # no boots: no steering
    a.boots = True
    g._move(a, 1 / 30)
    assert a.a > 0
    g._die(b, "test")
    cp = next((c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == "C")
    a.x, a.y = (cp[0] + .5) * escape.T, (cp[1] + .5) * escape.T
    a.alive = True
    g._revives()
    assert b.alive


def test_polar_penguin_follows_and_scores():
    g = _escape(polar)
    a = g.players["a"]
    pg = g.penguins[0]
    a.x, a.y = pg["x"], pg["y"]
    g._penguins()
    assert pg["lead"] == "a"
    s0 = g.team_score
    g._level_done()
    assert g.team_score == s0 + 150
