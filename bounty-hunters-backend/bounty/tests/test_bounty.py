"""Bounty Hunters: bots (or scripted players) play without errors, views are JSON-safe, inputs are validated,
and the game ends."""
import math
import random

from gamekit.testing import run, smoke, views_ok

from bounty import game as bounty
from bounty.spec import SPEC


def test_spec_game_runs():
    smoke(SPEC)


def test_bounty_bots_fight_and_someone_wins():
    g = bounty.Game({"kill_limit": 5}, random.Random(3))
    g.add_player("h1", "Human")
    for _ in range(5):
        g.add_bot()
    g.begin()
    run(g, 400)
    assert g.result and "won" in g.result
    assert sum(h.kills for h in g.hunters.values()) >= 5
    views_ok(g, g.hunters)


def test_bounty_cloak_hides_from_far_enemies():
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.hunters["a"], g.hunters["b"]
    a.x, a.y, b.x, b.y = 100, 100, 900, 900
    a.shield = b.shield = 0
    g.command("b", {"type": "input", "act": "cloak", "ax": 0, "ay": 0})
    g.step(1 / 30)
    assert all(h["id"] != "b" for h in g.view("a")["hunters"])
    assert any(h["id"] == "b" for h in g.view("b")["hunters"])
    b.x, b.y = 150, 100  # close: revealed
    assert any(h["id"] == "b" for h in g.view("a")["hunters"])


def test_bounty_backstab_doubles_damage():
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.hunters["a"], g.hunters["b"]
    a.shield = b.shield = 0
    a.x, a.y, b.x, b.y = 300, 300, 400, 300
    b.a = 0.0  # b faces away from a (towards +x)
    g._hit(a, b)
    assert b.hp == bounty.HP - 2 * bounty.DAGGER_DMG


def test_bounty_daggers_stab_at_arms_length_not_across_the_map():
    # owner: "the weapons used in this game should be melee"; "you made the dagger into a gun"
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.hunters["a"], g.hunters["b"]
    a.shield = b.shield = 0
    a.x, a.y, b.x, b.y = 300, 600, 500, 600  # 200 apart: out of reach
    b.a = math.pi  # facing a
    g.command("a", {"mx": 0, "my": 0, "ax": 500, "ay": 600, "act": "fire"})
    run(g, 1)
    assert b.hp == bounty.HP and not hasattr(g, "daggers")
    a.x, b.x = 300, 300 + bounty.STAB_REACH - 5  # in reach, face to face
    g.command("a", {"mx": 0, "my": 0, "ax": b.x, "ay": 600, "act": "fire"})
    g.step(1 / 30)
    assert b.hp == bounty.HP - bounty.DAGGER_DMG
    b.hp = bounty.HP
    a.cd["fire"] = 0
    g.command("a", {"mx": 0, "my": 0, "ax": 0, "ay": 600, "act": "fire"})  # stabbing the other way
    g.step(1 / 30)
    assert b.hp == bounty.HP


def test_bounty_rejects_garbage_input():
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.command("a", {"mx": "nan", "my": 1e99, "ax": None, "act": "launch_nukes"})
    g.step(1 / 30)
    h = g.hunters["a"]
    assert -1 <= h.my <= 1 and h.mx == 0 and not h.want
