"""Castle Squabble step 3b (brief docs/arcade/castle-squabble-levels.md, game-designer 09c9cd89): towers and shrines
grow STRUCT_STEP 0.25 a level (spawners and Banks keep 0.5), shrines don't stack, a unit hits at most min(range, 32)
behind it, and MATCHLOG carries tower_gold and upgrades. Single interactions only (math, no tuning loops)."""
import pytest

from arcade.games import castle as C

from .test_castle_roster import game, tick, tower_at, unit


@pytest.fixture
def fixed_damage(monkeypatch):
    monkeypatch.setattr(C, "DMG_SPREAD", 0.0)


def build(g, kind, cx=3, cy=3, pid="a"):
    x, y = C.cell_center(g.players[pid]["team"], cx, cy)
    assert g.build(pid, kind, x, y)
    return g.buildings[max(g.buildings)]


def level_to(g, b, lvl, pid="a"):
    while b["lvl"] < lvl:
        gold = g.players[pid]["gold"]
        assert g.upgrade(pid, b["id"])
        assert gold - g.players[pid]["gold"] == int(C.BUILDINGS[b["kind"]]["cost"] * 0.4)  # costs unchanged


# ---------------------------------------------------------------- Done means 1: the level multipliers per kind
@pytest.mark.parametrize("kind", list(C.BUILDINGS))
def test_towers_and_shrines_step_a_quarter_everything_else_a_half(kind):
    g = game()
    b = build(g, kind)
    step = 0.25 if kind in ("tower", "shrine") else 0.5
    for lvl, mult in ((1, 1.0), (4, 1 + 3 * step), (10, 1 + 9 * step)):
        level_to(g, b, lvl)
        assert C.building_mult(kind, lvl) == mult
        assert b["max"] == pytest.approx(C.BUILDINGS[kind]["hp"] * mult), (kind, lvl)
    assert g.static()["upgrade"]["steps"][kind] == step  # the popover's "+25%" / "+50%" (no snapshot field, L6)


def test_level_10_tower_and_shrine_numbers(fixed_damage):
    assert C.BUILDINGS["tower"]["hp"] * C.building_mult("tower", 10) == 2600
    assert C.TOWER["dmg"] * C.building_mult("tower", 10) == 78
    assert C.SHRINE["heal"] * C.building_mult("shrine", 10) == 32.5
    assert C.BUILDINGS["tower"]["cost"] + 9 * C.upgrade_cost("tower") == 690
    assert C.level_mult(10) == 5.5  # spawners, their units and Banks


# ---------------------------------------------------------------- Done means 2: shrines don't stack
def test_three_level_10_shrines_heal_32_5_not_97_5():
    g = game()
    shrines = [build(g, "shrine", cx, cy) for cx, cy in ((3, 3), (4, 3), (3, 4))]
    for s in shrines:
        level_to(g, s, 10)
    x, y = sum(s["x"] for s in shrines) / 3, sum(s["y"] for s in shrines) / 3
    assert all(C.dist(x, y, s["x"], s["y"]) <= C.SHRINE["range"] for s in shrines)
    g.units = {1: unit(1, "footman", 0, x, y)}
    g.units[1]["hp"] = 1.0
    g._index()
    g._buildings(1.0)
    assert g.units[1]["hp"] - 1.0 == pytest.approx(32.5)


def test_a_unit_gets_the_strongest_shrine_in_range():
    g = game()
    weak, strong = build(g, "shrine", 3, 3), build(g, "shrine", 4, 3)
    level_to(g, strong, 5)
    g.units = {1: unit(1, "footman", 0, (weak["x"] + strong["x"]) / 2, weak["y"])}
    g.units[1]["hp"] = 1.0
    g._index()
    g._buildings(1.0)
    assert g.units[1]["hp"] - 1.0 == pytest.approx(10 * 2.0)


# ---------------------------------------------------------------- Done means 3: a tower level is worth less than a tower
def test_a_tower_level_is_worth_less_per_gold_than_the_second_tower():
    second = C.BUILDINGS["tower"]["cost"] + C.TOWER["step"]
    assert second == 200
    assert C.STRUCT_STEP / C.upgrade_cost("tower") < 1 / second
    assert C.STRUCT_STEP / C.upgrade_cost("tower") > 1 / (second + C.TOWER["step"])  # but more than the 3rd (4.2 vs 4.0)


# ---------------------------------------------------------------- Done means 4: TTK, single interactions
def l10_tower(g, x=2500.0):
    bid = tower_at(g, "b", x, C.CASTLE_Y)
    b = g.buildings[bid]
    b["lvl"], b["hp"], b["max"] = 10, 2600.0, 2600.0
    return bid


def minotaurs(n, lvl, x):
    out = {}
    for i in range(n):
        u = unit(i + 1, "knight", 0, x, C.CASTLE_Y + (i - (n - 1) / 2) * 24)
        u["lvl"], u["hp"], u["max"] = lvl, 560 * C.level_mult(lvl), 560 * C.level_mult(lvl)
        out[i + 1] = u
    return out


def fight_tower(g, bid, n, limit=120):
    for i in range(limit * C.TICK):
        tick(g)
        if bid not in g.buildings or not g.units:
            return (i + 1) / C.TICK, n - len(g.units)
    return None, n - len(g.units)


def test_l10_tower_falls_to_two_l4_minotaurs_of_equal_gold_losing_at_most_one(fixed_damage):
    assert 2 * C.BUILDINGS["stable"]["cost"] * (1 + 3 * C.UPGRADE_FRAC) == pytest.approx(704)  # vs the tower's 690
    g = game()
    bid = l10_tower(g)
    g.units = minotaurs(2, 4, 2500.0 - 250)
    took, lost = fight_tower(g, bid, 2)
    print(f"L10 tower vs 2 L4 Minotaurs: falls at {took} s, they lose {lost}")
    assert bid not in g.buildings and lost <= 1


def test_l10_tower_falls_to_one_l10_minotaur_that_loses_nothing(fixed_damage):
    g = game()
    bid = l10_tower(g)
    g.units = minotaurs(1, 10, 2500.0 - 250)
    took, lost = fight_tower(g, bid, 1)
    print(f"L10 tower vs 1 L10 Minotaur: falls at {took} s, it loses {lost}")
    assert bid not in g.buildings and lost == 0


def test_l10_tower_kills_an_l1_goblin_within_2_s(fixed_damage):
    g = game()
    bid = l10_tower(g)
    g.units = {1: unit(1, "raider", 0, 2500.0 - 200, C.CASTLE_Y)}
    g.units[1]["retarget"] = 99.0  # it stands in range (time to kill, not the walk)
    g.units[1]["tgt"] = ("b", bid)
    for i in range(2 * C.TICK + 1):
        g._index()
        g._buildings(1 / C.TICK)
        if not g.units:
            break
    assert not g.units, "the goblin is still alive after 2 s"


# ---------------------------------------------------------------- Done means 5: the spawner curve
def test_spawner_edge_per_gold_rises_every_level_up_to_1_43():
    table = {2: 1.15, 3: 1.23, 4: 1.29, 5: 1.33, 6: 1.36, 7: 1.38, 8: 1.40, 9: 1.42, 10: 1.43}
    prev = 1.0
    for lvl, want in table.items():
        edge = (C.level_mult(lvl) / (1 + C.UPGRADE_FRAC * (lvl - 1))) ** 2
        assert round(edge, 2) == want and edge > prev > 0, lvl
        prev = edge
    assert prev <= 1.45


# ---------------------------------------------------------------- Done means 6: behind reach min(range, 32)
@pytest.mark.parametrize("team", (0, 1))
def test_an_archer_ignores_an_enemy_40_behind_and_a_grunt_hits_one_25_behind(team):
    ahead, x = C.fwd(team), C.W / 2
    g = game()
    g.units = {1: unit(1, "bowman", team, x, C.CASTLE_Y), 2: unit(2, "footman", 1 - team, x - ahead * 40, C.CASTLE_Y)}
    g._index()
    assert g._find_target(g.units[1]) is None  # 40 behind, well inside its 170 range: ignored
    g = game()
    g.units = {1: unit(1, "footman", team, x, C.CASTLE_Y), 2: unit(2, "raider", 1 - team, x - ahead * 25, C.CASTLE_Y)}
    g._index()
    assert g._find_target(g.units[1]) == ("u", 2)
    assert C.behind_reach(C.UNITS["bowman"]) == 32 and C.behind_reach(C.UNITS["raider"]) == 26


@pytest.mark.parametrize("team", (0, 1))
def test_an_archer_drops_a_target_that_slipped_behind_before_its_next_look(team):
    ahead, x = C.fwd(team), C.W / 2
    g = game()
    g.units = {1: unit(1, "bowman", team, x, C.CASTLE_Y), 2: unit(2, "footman", 1 - team, x - ahead * 60, C.CASTLE_Y)}
    g.units[1]["tgt"], g.units[1]["retarget"] = ("u", 2), 99.0  # locked on before it slipped past
    fx = len(g.fx)
    tick(g, buildings=False)
    assert g.units[1]["tgt"] is None and g.units[2]["hp"] == g.units[2]["max"]
    assert not [e for e in g.fx[fx:] if e["k"] == "shot"]


# ---------------------------------------------------------------- Done means 8: MATCHLOG tower_gold and upgrades
def test_match_log_has_tower_gold_and_upgrades_per_player():
    g = game()
    t = build(g, "tower", 0, 0)
    level_to(g, t, 3)
    level_to(g, build(g, "barracks", 1, 0), 2)
    build(g, "tower", 2, 0)  # the 2nd tower costs 200
    rows = {r["team"]: r for r in g.match_log()["players"]}
    assert rows[0]["tower_gold"] == 150 + 2 * 60 + 200 and rows[0]["upgrades"] == 3
    assert rows[1]["tower_gold"] == 0 and rows[1]["upgrades"] == 0
