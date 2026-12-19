"""Building upgrades (owner 2026-12-11): "all placed buildings should be upgradable. lets say up to level 10. the same
amount of gold should produce a more useful army with upgraded buildings compared to un-upgraded buildings"."""
import random

import pytest

from arcade.tests.castle_seats import seat_bots
from arcade.games import castle as C

from .test_castle_roster import game, tick, unit


@pytest.fixture
def fixed_damage(monkeypatch):
    monkeypatch.setattr(C, "DMG_SPREAD", 0.0)


def built(g, pid="a", kind="barracks"):
    team = g.players[pid]["team"]
    x, y = C.cell_center(team, 0, 0)
    assert g.build(pid, kind, x, y)
    return max(g.buildings)


# ---------------------------------------------------------------- the rules
def test_each_level_costs_40_percent_of_the_base_cost_up_to_level_10():
    g = game()
    bid = built(g)
    gold = g.players["a"]["gold"]
    for lvl in range(2, 11):
        assert g.upgrade("a", bid)
        assert g.buildings[bid]["lvl"] == lvl
    assert gold - g.players["a"]["gold"] == 9 * 40
    assert not g.upgrade("a", bid)  # level 10 is the top
    assert g.buildings[bid]["paid"] == 100 + 9 * 40
    assert [e for e in g.fx if e["k"] == "upgrade"][-1]["lvl"] == 10


def test_a_tower_upgrade_costs_from_its_first_price_never_the_risen_one():
    g = game()
    built(g, kind="tower")
    x, y = C.cell_center(0, 1, 0)
    assert g.build("a", "tower", x, y)  # the second tower cost 200
    assert C.upgrade_cost("tower") == 60
    gold = g.players["a"]["gold"]
    assert g.upgrade("a", max(g.buildings)) and gold - g.players["a"]["gold"] == 60


def test_only_your_own_building_and_only_with_the_gold():
    g = game()
    bid = built(g)
    assert not g.upgrade("b", bid)  # not yours
    g.players["a"]["gold"] = 39
    assert not g.upgrade("a", bid) and g.buildings[bid]["lvl"] == 1 and g.players["a"]["gold"] == 39
    g.command("a", {"act": "upgrade", "id": bid})
    assert g.buildings[bid]["lvl"] == 1
    g.players["a"]["gold"] = 40
    g.command("a", {"act": "upgrade", "id": bid})  # the client's message
    assert g.buildings[bid]["lvl"] == 2 and g.players["a"]["gold"] == 0


def test_upgrade_grows_hp_and_keeps_the_damage_taken():
    g = game()
    bid = built(g)
    b = g.buildings[bid]
    b["hp"] -= 100
    g.upgrade("a", bid)
    assert b["max"] == 500 * 1.5 and b["hp"] == 750 - 100


def test_income_grows_with_the_gold_in_it_and_losing_the_building_takes_it_all_back():
    g = game()
    base = g.income("a")
    bid = built(g, kind="bank")
    assert g.income("a") == base + 10
    for _ in range(9):
        g.upgrade("a", bid)
    assert g.income("a") == base + C.level_income("bank", 10) == base + 46  # 10 x (1 + 0.4 x 9)
    gold = g.players["a"]["gold"]
    assert g.sell("a", bid) is None  # Banks can't be sold (feedback 2026-12-19 step 4, owner 73499033)
    assert g.income("a") == base + 46 and g.players["a"]["gold"] == gold
    g._drop(g.buildings[bid])  # razed: its income leaves with it
    assert g.income("a") == base
    bid = built(g, kind="barracks")  # any other kind sells for half of everything paid
    for _ in range(9):
        g.upgrade("a", bid)
    gold = g.players["a"]["gold"]
    g.sell("a", bid)
    assert g.income("a") == base
    assert g.players["a"]["gold"] - gold == (C.BUILDINGS["barracks"]["cost"] + 9 * C.upgrade_cost("barracks")) // 2


def test_razing_an_upgraded_building_pays_a_quarter_of_all_that_was_paid(fixed_damage):
    g = game()
    bid = built(g, pid="b")
    g.upgrade("b", bid)
    b = g.buildings[bid]
    b["hp"] = 1
    g.units = {1: unit(1, "footman", 0, b["x"] - 20, b["y"])}
    g._index()
    u = g.units[1]
    u["tgt"] = ("b", bid)
    gold = g.players["a"]["gold"]
    g._attack(u, C.UNITS["footman"], g._target_pos(u["tgt"]))
    assert bid not in g.buildings and g.players["a"]["gold"] - gold == 140 // 4


# ---------------------------------------------------------------- what a level does
def test_units_spawn_at_the_buildings_level_with_its_hp(fixed_damage):
    g = game()
    bid = built(g)
    for _ in range(3):
        g.upgrade("a", bid)
    g._index()
    g._spawn_unit(g.buildings[bid])
    u = next(iter(g.units.values()))
    assert u["lvl"] == 4 and u["hp"] == u["max"] == 300 * 2.5


def test_a_levelled_unit_hits_harder_and_pays_a_bigger_bounty(fixed_damage):
    g = game()
    g.units = {1: unit(1, "footman", 0, 2000, C.CASTLE_Y), 2: unit(2, "footman", 1, 2020, C.CASTLE_Y)}
    g.units[1]["lvl"] = 3
    g._index()
    a = g.units[1]
    a["tgt"] = ("u", 2)
    g._attack(a, C.UNITS["footman"], g._target_pos(a["tgt"]))
    assert g.units[2]["hp"] == 300 - 16 * 2.0  # normal vs heavy x1.0, level 3 x2.0
    g.units[2]["lvl"] = 5
    g.units[2]["hp"] = 1
    gold = g.players["a"]["gold"]
    g._attack(a, C.UNITS["footman"], g._target_pos(a["tgt"]))
    assert g.players["a"]["gold"] - gold == round(6 * 3.0 * C.BOUNTY_SCALE)  # balance round 3: kills pay half


def test_a_levelled_tower_shoots_harder_and_a_levelled_shrine_heals_more(fixed_damage):
    g = game()
    tid = built(g, pid="b", kind="tower")
    for _ in range(2):
        g.upgrade("b", tid)
    t = g.buildings[tid]
    g.units = {1: unit(1, "footman", 0, t["x"] - 100, t["y"])}
    g._index()
    g._buildings(1 / C.TICK)
    assert g.units[1]["hp"] == 300 - 24 * 1.5  # pierce vs heavy x1.0, level 3 x1.5 (STRUCT_STEP 0.25)
    g = game()
    sid = built(g, kind="shrine")
    g.upgrade("a", sid)
    s = g.buildings[sid]
    g.units = {1: unit(1, "footman", 0, s["x"] + 50, s["y"])}
    g.units[1]["hp"] = 100
    g._index()
    g._buildings(1.0)
    assert g.units[1]["hp"] == 100 + 10 * 1.25


# ---------------------------------------------------------------- per gold: upgrading beats building more
def test_per_gold_a_level_beats_a_new_building_at_every_level_and_more_so_the_higher():
    """Square-law value per gold (the brief's edge: dps x hp / price^2, i.e. mult^2 / invested^2) > 1, rising."""
    prev = 1.0
    for lvl in range(2, C.MAX_LEVEL + 1):
        invested = 1 + C.UPGRADE_FRAC * (lvl - 1)  # in base costs
        edge = (C.level_mult(lvl) / invested) ** 2
        assert edge > prev, lvl
        prev = edge
    assert round(prev, 2) == 1.43  # level 10


@pytest.mark.parametrize("lvl,many,few", [(3, 9, 5), (10, 23, 5)])
def test_the_same_gold_in_upgraded_units_wins_the_fight(fixed_damage, lvl, many, few):
    """Equal gold: `many` level-1 Orc Grunts vs `few` at `lvl` (few x invested(lvl) <= many). The levelled side wins."""
    assert few * (1 + C.UPGRADE_FRAC * (lvl - 1)) <= many
    g = game()
    x = 2500.0
    g.units = {}
    for i in range(many):
        g.units[i + 1] = unit(i + 1, "footman", 0, x - 60 - 14 * (i // 5), C.CASTLE_Y + (i % 5 - 2) * 16)
    for i in range(few):
        u = unit(100 + i, "footman", 1, x + 60 + 14 * (i // 5), C.CASTLE_Y + (i % 5 - 2) * 16)
        u["lvl"], u["hp"], u["max"] = lvl, 300 * C.level_mult(lvl), 300 * C.level_mult(lvl)
        g.units[100 + i] = u
    for _ in range(C.TICK * 120):
        tick(g, buildings=False)
        if len({u["team"] for u in g.units.values()}) < 2:
            break
    left = {u["team"] for u in g.units.values()}
    assert left == {1}, (len(g.units), left)


# ---------------------------------------------------------------- the wire and the bots
def test_the_wire_carries_levels_1_to_10_and_the_building_row_its_level():
    g = game()
    bid = built(g)
    for _ in range(9):
        g.upgrade("a", bid)
    g.units = {i: unit(i, k, i % 2, 100 * i, 300) for i, k in enumerate(C.UNITS, start=1)}
    for i, u in g.units.items():
        u["lvl"] = 1 + (i * 3) % 10
    flat, out, prev = g.wire_units(), [], 0
    for i in range(0, len(flat), 5):  # castleSnap.ts decodeUnits
        prev += flat[i]
        q = flat[i + 1] >> 3  # (bit 0: slowed, bit 1: fighting)
        out.append((prev, list(C.UNITS)[q % len(C.UNITS)], (flat[i + 1] >> 2) & 1, q // len(C.UNITS) + 1))
    assert out == [(u["id"], u["kind"], u["team"], u["lvl"]) for u in g.units.values()]
    row = next(r for r in g.view("a")["b"] if r[0] == bid)
    assert row[8] == 10
    up = g.static()["upgrade"]
    assert up["max"] == 10 and up["cost"]["barracks"] == 40 and up["cost"]["tower"] == 60


def test_bots_level_their_buildings_up():
    g = seat_bots(C.Game({"starting_gold": 300}, random.Random(5)), 1, 1)
    for _ in range(C.TICK * 60 * 8):
        g.step(1 / C.TICK)
        if g.result:
            break
    levels = [b.get("lvl", 1) for b in g.buildings.values()]
    assert max(levels) >= 3, levels
    assert all(1 <= lv <= C.MAX_LEVEL for lv in levels)


def test_a_full_bot_upgrades_before_it_sells_anything(monkeypatch):
    from .test_castle_troll import fill
    monkeypatch.setattr(C, "BOT_UPGRADE", 0.0)  # only the full-area rule
    g = game()
    g.bots.add("a")
    fill(g, "a")
    g.players["a"]["gold"] = 5000
    ids = set(g.buildings)
    for _ in range(5):
        g.ai_t["a"] = 0
        g._bot("a", 1 / C.TICK)
    assert set(g.buildings) == ids  # nothing sold
    assert sum(b.get("lvl", 1) - 1 for b in g.buildings.values()) == 5
