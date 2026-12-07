"""Castle Squabble: bots (or scripted players) play without errors, views are JSON-safe, inputs are validated,
and the game ends."""
import random

from gamekit.testing import run, smoke, views_ok

from castle import game as castle
from castle.spec import SPEC


def test_spec_game_runs():
    smoke(SPEC)


def test_castle_build_rules():
    g = castle.Game({"starting_gold": 300}, random.Random(1))
    g.add_player("a", "A")
    assert g.build("a", "barracks", 0, 0)
    assert not g.build("a", "barracks", 0, 0)  # occupied
    assert not g.build("a", "nuke", 1, 0)
    assert not g.build("a", "barracks", 99, 0)
    assert not g.build("a", "workshop", 1, 0)  # 200 left, costs 220
    assert g.players["a"]["gold"] == 200
    assert not g.strike("a", 1900, 400)  # too far from own castle
    assert g.strike("a", castle.CASTLE_X[0] + 100, 400)
    assert not g.strike("a", castle.CASTLE_X[0] + 100, 400)  # one per game


def test_castle_bots_destroy_a_castle():
    g = castle.Game({"starting_gold": 600}, random.Random(4))
    g.add_player("h", "H")
    g.add_bot()
    g.add_bot()
    g.add_bot()
    g.begin()
    run(g, castle.TIME_LIMIT)
    assert g.result
    views_ok(g, g.players)


def test_castle_units_are_monsters_that_show_when_they_fight():
    # owner: "castle fight needs real towers and real monsters"
    for k, u in castle.UNITS.items():
        assert any(m in u["name"] for m in ("Orc", "Centaur", "Minotaur", "Goblin", "Troll")), k
    g = castle.Game({"starting_gold": 600}, random.Random(4))
    g.add_player("h", "H")
    g.add_bot()
    g.add_bot()
    g.begin()
    fought = died = False
    for _ in range(int(240 * castle.TICK)):
        g.step(1 / castle.TICK)
        rows = g.view("h")["u"]
        assert all(len(r) == 7 and r[6] in (0, 1) for r in rows)
        fought = fought or any(r[6] for r in rows)
        for e in g.fx:
            if e.get("k") == "die":
                assert "id" in e
                died = True
        g.fx.clear()
        if fought and died:
            break
    assert fought and died


def test_castle_counters_hit_harder():
    m = castle.MATRIX
    assert m["magic"]["heavy"] > m["normal"]["heavy"]
    assert m["pierce"]["light"] > m["pierce"]["medium"]
    assert m["siege"]["fort"] > m["normal"]["fort"]
