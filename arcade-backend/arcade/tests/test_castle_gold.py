"""Kill gold feedback (owner 2026-12-11: "when you kill an enemy in castle fight, you should get gold. please create a
feedback mechanism to show that's happening"). The `die` / `rubble` events name who was paid (`by`) and how much (`g`),
so that player's client can float "+g" over the kill."""
from arcade.games import castle as C

from .test_castle_roster import game, tower_at, unit


def test_a_kill_pays_the_bounty_and_the_die_event_says_who_and_how_much():
    g = game()
    g.units = {1: unit(1, "raider", 1, 2000, C.CASTLE_Y)}
    before = g.players["a"]["gold"]
    g._hurt_unit(g.units[1], 10_000, "a")
    bounty = round(C.UNITS["raider"]["bounty"] * C.BOUNTY_SCALE)
    assert g.players["a"]["gold"] == before + bounty
    die = [e for e in g.fx if e["k"] == "die"]
    assert len(die) == 1 and die[0]["by"] == "a" and die[0]["g"] == bounty and die[0]["kind"] == "raider"


def test_a_castle_gun_kill_pays_no_one_and_names_no_one():
    g = game()
    g.units = {1: unit(1, "raider", 1, 2000, C.CASTLE_Y)}
    g._hurt_unit(g.units[1], 10_000, None)
    die = [e for e in g.fx if e["k"] == "die"]
    assert len(die) == 1 and "by" not in die[0] and "g" not in die[0]


def test_razing_a_building_pays_a_quarter_of_its_cost_and_the_rubble_event_says_so():
    g = game()
    bid = tower_at(g, "b", 2000, C.CASTLE_Y)
    g.buildings[bid]["hp"] = 1
    g.units = {1: unit(1, "footman", 0, 1980, C.CASTLE_Y)}
    g._index()
    u = g.units[1]
    u["tgt"] = ("b", bid)
    before = g.players["a"]["gold"]
    g._attack(u, C.UNITS["footman"], g._target_pos(u["tgt"]))
    loot = C.BUILDINGS["tower"]["cost"] // 4
    assert bid not in g.buildings
    assert g.players["a"]["gold"] == before + loot
    rubble = [e for e in g.fx if e["k"] == "rubble"]
    assert len(rubble) == 1 and rubble[0]["by"] == "a" and rubble[0]["g"] == loot
