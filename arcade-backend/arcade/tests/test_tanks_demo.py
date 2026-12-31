"""The demo town of the local play tests (tools/tanks_demo.py): it follows the game's own rules, and only the tool uses it."""
import random
from pathlib import Path

import arcade
from arcade.games.tanks import Game
from arcade.tools import tanks_demo


def test_the_demo_town_stands_and_the_raider_is_in_a_turrets_sight(monkeypatch):
    monkeypatch.setenv("TANKS_DEMO", "raid")
    monkeypatch.setattr(Game, "_start", Game._start)  # put back afterwards
    tanks_demo.install()
    g = Game({})
    g.add_player("a", "Test Ann")
    g.add_player("b", "Test Bo")
    g.command("a", {"act": "start", "site": 0})
    g.command("b", {"act": "start", "site": 1})
    assert len(g.cities[0].buildings) > 20
    x, y = g.players["b"].tank[:2]
    turrets = [t for t in g.field.things.values() if t.kind == "turret"]
    assert len(turrets) > 5 and any(g.field.clear(t.x, t.y, x, y + 1.5, t.id) for t in turrets)


def test_the_orb_scenario_ends_a_bots_city(monkeypatch):
    monkeypatch.setenv("TANKS_DEMO", "orb")
    monkeypatch.setattr(Game, "_start", Game._start)
    tanks_demo.install()
    g = Game({}, random.Random(1))
    g.add_player("a", "Test Ann")
    g.command("a", {"act": "start", "site": 0})
    p, teams = g.players["a"], len(g.teams)
    assert p.tank and p.bag["orb"] == 1 and teams >= 2
    g.command("a", {"act": "use", "item": "orb"})
    assert len(g.teams) == teams - 1 and p.score > 0


def test_the_live_game_never_loads_it():
    root = Path(arcade.__file__).parent
    users = [p.name for p in root.rglob("*.py") if "tanks_demo" in p.read_text() and "tests" not in p.parts]
    assert users in (["local_game.py"], ["local_game.py", "tanks_demo.py"], ["tanks_demo.py", "local_game.py"])
