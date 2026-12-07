"""Chonk Sticks: bots (or scripted players) play without errors, views are JSON-safe, inputs are validated,
and the game ends."""
import random

from gamekit.testing import run, smoke, views_ok

from chonk import game as chonk
from chonk.spec import SPEC


def test_spec_game_runs():
    smoke(SPEC)


def test_chonk_teams_and_a_hook_drags_and_damages():
    g = chonk.Game({"kill_limit": 3}, random.Random(2))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.chonks["a"], g.chonks["b"]
    assert a.team != b.team
    a.shield = b.shield = 0
    a.x, a.y = 600, 450
    b.x, b.y = 960, 470  # not dead center: no bullseye
    g.command("a", {"mx": 0, "my": 0, "ax": 960, "ay": 450, "act": "hook"})
    run(g, 2)
    assert b.hp < chonk.HP
    assert b.x < chonk.RIVER_L  # dragged over to a's bank


def test_chonk_bullseye_is_instant_kill():
    g = chonk.Game({}, random.Random(2))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.chonks["a"], g.chonks["b"]
    a.shield = b.shield = 0
    a.x, a.y, b.x, b.y = 600, 450, 900, 450
    g.command("a", {"ax": 900, "ay": 450, "act": "hook"})
    run(g, 1)
    assert g.score[a.team] == 1 and a.level == 1


def test_chonk_bots_finish_a_game():
    g = chonk.Game({"kill_limit": 5}, random.Random(5))
    g.add_player("h", "H")
    for _ in range(5):
        g.add_bot()
    g.begin()
    run(g, 600)
    assert g.result and "won" in g.result
    views_ok(g, g.chonks)


def test_chonk_nobody_walks_over_the_river_and_the_hooked_stay_stuck():
    """Owner: people were going over the river on their own; only a hook takes you over, then you're stuck there."""
    g = chonk.Game({}, random.Random(2))
    g.add_player("a", "A"); g.add_player("b", "B")
    g.begin()
    a, b = g.chonks["a"], g.chonks["b"]
    a.shield = b.shield = 0
    a.x, a.y = chonk.RIVER_L - 200, 450.0
    a.mx, a.my = 1, 0
    for _ in range(120):
        g.step(1 / 30)
    assert a.x <= chonk.RIVER_L - a.r  # walked to the water's edge and no further
    # b, hooked over to the left bank, can't walk home
    b.x, b.y = chonk.RIVER_L - 300, 200.0
    b.mx, b.my = 1, 0
    for _ in range(120):
        g.step(1 / 30)
    assert b.alive and b.x <= chonk.RIVER_L - b.r


def test_chonk_a_hooked_enemy_lands_on_the_bank_not_in_the_river():
    g = chonk.Game({}, random.Random(2))
    g.add_player("a", "A"); g.add_player("b", "B")
    g.begin()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y, b.x, b.y = chonk.RIVER_L - a.r, 450.0, chonk.RIVER_R + 100, 450.0  # a right at the water's edge
    b.shield = 0
    h = {"cargo": "b"}
    g._land(h, a)
    assert b.x <= chonk.RIVER_L - b.r


def test_chonk_rocks_hide_enemies_and_their_hooks():
    """Owner: obstacles make a fog of war: no line of sight, no seeing them; your own bank is always in full view, and
    the dead keep the fog (they see none of the enemy's bank)."""
    g = chonk.Game({}, random.Random(2))
    g.add_player("a", "A"); g.add_player("b", "B"); g.add_player("c", "C")
    g.begin()
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    a.team, b.team, c.team = 0, 1, 0
    rx, ry, rw, rh = chonk.ROCKS[7]  # (980, 480, 60, 120): a tall rock on the right (enemy) bank
    mid = ry + rh / 2
    a.x, a.y = 700, mid  # a on its own (left) bank, looking across the river at the rock
    b.x, b.y = rx + rw + 40, mid  # straight behind it
    c.x, c.y = rx + rw + 40, mid + 5  # a's teammate, stuck there too
    ids = lambda v: {ch["id"] for ch in v["chonks"]}
    assert "b" not in ids(g.view("a")) and "c" in ids(g.view("a"))  # teammates always seen
    assert {"a", "b", "c"} <= ids(g.view("watcher"))  # watchers see all
    g.hooks.append({"id": 99, "o": "b", "x": b.x, "y": b.y, "r": 13})
    assert not [h for h in g.view("a")["hooks"] if h["o"] == "b"]
    b.y = ry - 80  # out from behind the rock
    assert "b" in ids(g.view("a"))
    a.alive = False  # dead: the fog stays, and covers the whole enemy bank
    assert "b" not in ids(g.view("a"))
    a.alive = True
    # b hooked over onto a's bank, behind a rock there: a's own bank is always in full view
    lx, ly, lw, lh = chonk.ROCKS[3]  # (560, 300, 60, 120), left bank
    a.x, a.y = lx - 100, ly + lh / 2
    b.x, b.y = lx + lw + 30, ly + lh / 2
    assert chonk.bank_of(b.x) == 0 and "b" in ids(g.view("a"))
    a.alive = False
    assert "b" in ids(g.view("a"))
