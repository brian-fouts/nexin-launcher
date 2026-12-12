"""Level 10 everywhere (owner 2026-12-12: "all buildings should be upgradable to level 10"; CTO L6): the Arrow Tower,
the Healing Shrine and an income building (the Bank) each level 1 -> 10 with their effect growing, and level 10 -> 11
is a no-op (no gold, no level, no event, no new building list). Single interactions only, no simulation loops."""
import pytest

from arcade.games import castle as C

from .test_castle_roster import game, unit


@pytest.fixture
def fixed_damage(monkeypatch):
    monkeypatch.setattr(C, "DMG_SPREAD", 0.0)


def build(g, kind):
    x, y = C.cell_center(0, 3, 3)
    assert g.build("a", kind, x, y)
    return g.buildings[max(g.buildings)]


def to_level_10(g, b):
    for lvl in range(2, C.MAX_LEVEL + 1):
        gold = g.players["a"]["gold"]
        assert g.upgrade("a", b["id"]) and b["lvl"] == lvl
        assert gold - g.players["a"]["gold"] == C.upgrade_cost(b["kind"])  # the server's price, every level


def assert_11_is_a_no_op(g, b):
    gold, ver, fx, before = g.players["a"]["gold"], g.bver, len(g.fx), dict(b)
    assert not g.upgrade("a", b["id"])
    g.command("a", {"act": "upgrade", "id": b["id"]})  # the client's message: no different
    assert b == before and b["lvl"] == C.MAX_LEVEL == 10
    assert g.players["a"]["gold"] == gold and g.bver == ver and len(g.fx) == fx


def tower_hit(g, b):
    """One Arrow Tower shot's damage into a footman standing in its range."""
    g.units = {1: unit(1, "footman", 1, b["x"] + 100, b["y"])}
    g.units[1]["hp"] = g.units[1]["max"] = 10 ** 6
    b["cd"] = 0.0
    g._index()
    g._buildings(1 / C.TICK)
    return 10 ** 6 - g.units[1]["hp"]


def test_the_arrow_tower_levels_1_to_10_and_shoots_harder(fixed_damage):
    g = game()
    b = build(g, "tower")
    one = tower_hit(g, b)
    assert one == pytest.approx(C.TOWER["dmg"] * C.MATRIX["pierce"]["heavy"])
    to_level_10(g, b)
    assert tower_hit(g, b) == pytest.approx(one * 3.25)  # STRUCT_STEP 0.25 (brief step 3b)
    assert b["max"] == C.BUILDINGS["tower"]["hp"] * 3.25 == 2600
    assert_11_is_a_no_op(g, b)


def shrine_heal(g, b):
    g.units = {1: unit(1, "footman", 0, b["x"] + 50, b["y"])}
    g.units[1]["hp"] = 1.0
    g._index()
    g._buildings(1.0)
    return g.units[1]["hp"] - 1.0


def test_the_healing_shrine_levels_1_to_10_and_heals_more():
    g = game()
    b = build(g, "shrine")
    one = shrine_heal(g, b)
    assert one == pytest.approx(C.SHRINE["heal"])
    to_level_10(g, b)
    assert shrine_heal(g, b) == pytest.approx(one * 3.25) == 32.5
    assert_11_is_a_no_op(g, b)


def test_an_income_building_levels_1_to_10_and_pays_more():
    g = game()
    base = g.income("a")
    b = build(g, "bank")
    assert g.income("a") == base + C.BUILDINGS["bank"]["income"]
    to_level_10(g, b)
    assert g.income("a") == base + C.level_income("bank", 10) > base + C.BUILDINGS["bank"]["income"]
    assert_11_is_a_no_op(g, b)
    assert g.income("a") == base + C.level_income("bank", 10)
