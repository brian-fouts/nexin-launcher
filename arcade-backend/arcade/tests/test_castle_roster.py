"""Castle Squabble roster and towers (docs/arcade/castle-squabble.md "Roster: ground/air, melee/ranged, weapons" and
"Towers: a short-term defense, not a strategy", owner 2026-12-10). Math and single interactions only (< 10 matches,
each well under 1 s): no simulation loops."""
import math
import random

import pytest

from arcade.games import castle as C

# ---------------------------------------------------------------- helpers
GAP = C.CASTLE_X[1] - C.CASTLE_X[0]


@pytest.fixture
def fixed_damage(monkeypatch):
    """Every hit at its table value (the +-DMG_SPREAD roll is tested in test_castle_end.py): for tests that count
    exact hits."""
    monkeypatch.setattr(C, "DMG_SPREAD", 0.0)


def unit(uid, kind, team, x, y, owner=None):
    s = C.UNITS[kind]
    return {"id": uid, "kind": kind, "team": team, "owner": owner or ("a" if team == 0 else "b"), "x": float(x),
            "y": float(y), "hp": s["hp"], "max": s["hp"], "cd": 0.0, "tgt": None, "retarget": 0.0, "lane": 0.0}


def game():
    g = C.Game({"starting_gold": 100000}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    return g


def tower_at(g, owner, x, y):
    """An Arrow Tower placed directly (anywhere: interaction tests), owned by `owner`, at its current price."""
    bid = g._id()
    g.buildings[bid] = {"id": bid, "kind": "tower", "team": g.players[owner]["team"], "owner": owner, "x": float(x),
                        "y": float(y), "hp": C.BUILDINGS["tower"]["hp"], "max": C.BUILDINGS["tower"]["hp"], "spawn": 0,
                        "cd": 0.0, "paid": g.price(owner, "tower")}
    return bid


def tick(g, buildings=True):
    dt = 1 / C.TICK
    g._index()
    if buildings:
        g._buildings(dt)
    g._units(dt)


# ---------------------------------------------------------------- test 1: the tables
UNIT_TABLE = {  # hp, dmg, cd, range, speed, atk, armor, splash, hits, vs_air, bounty
    "footman": (300, 16, 1.0, 28, 62, "normal", "heavy", 0, ("ground",), None, 6),
    "raider": (160, 12, 0.8, 26, 115, "normal", "light", 0, ("ground",), None, 4),
    "knight": (560, 28, 1.1, 30, 92, "normal", "medium", 0, ("ground",), None, 11),
    "archer": (240, 20, 1.0, 30, 85, "pierce", "light", 0, ("ground",), None, 6),
    "bowman": (150, 18, 1.0, 170, 60, "pierce", "light", 0, ("ground", "air"), 1.25, 6),
    "wizard": (160, 34, 1.5, 150, 58, "magic", "light", 50, ("ground", "air"), None, 8),
    "catapult": (320, 80, 3.5, 220, 45, "siege", "medium", 60, ("ground",), None, 12),
    "drake": (560, 28, 2.0, 120, 70, "magic", "medium", 70, ("ground",), None, 14),
    "wyrm": (420, 20, 1.2, 30, 95, "normal", "medium", 0, ("air",), 1.3, 10),
    "troll": (650, 28, 1.6, 32, 62, "normal", "heavy", 40, ("ground",), None, 10),
}
NAMES = {"footman": "Orc Grunt", "raider": "Goblin Raider", "knight": "Minotaur", "archer": "Centaur", "bowman": "Archer",
         "wizard": "Dark Shaman", "catapult": "Catapult Wagon", "drake": "Fire Dragon", "wyrm": "Harpy",
         "troll": "Troll"}
BUILDING_TABLE = {  # cost, unit, every, hp, income, label
    "barracks": (100, "footman", 14, 500, 2, "Orc War Camp"),
    "kennel": (90, "raider", 12, 400, 2, "Goblin Den"),
    "stable": (160, "knight", 16, 600, 3, "Minotaur Pen"),
    "quarry": (160, "troll", 18, 600, 3, "Troll Quarry"),
    "range": (110, "archer", 14, 450, 2, "Centaur Grove"),
    "archery": (100, "bowman", 14, 450, 2, "Archery Range"),
    "mage": (140, "wizard", 15, 450, 3, "Shaman Hut"),
    "workshop": (200, "catapult", 24, 550, 4, "Siege Workshop"),
    "roost": (240, "drake", 22, 550, 4, "Dragon Roost"),
    "aerie": (160, "wyrm", 18, 500, 3, "Harpy Eyrie"),
    "tower": (150, None, 0, 800, 0, "Arrow Tower"),
    "shrine": (160, None, 0, 450, 1, "Healing Shrine"),
    "bank": (150, None, 0, 400, 10, "Bank"),
}


def test_units_and_buildings_equal_the_brief_tables():
    assert set(C.UNITS) == set(UNIT_TABLE)
    for k, (hp, dmg, cd, rng, speed, atk, armor, splash, hits, vs_air, bounty) in UNIT_TABLE.items():
        s = C.UNITS[k]
        assert (s["name"], s["hp"], s["dmg"], s["cd"], s["range"], s["speed"], s["atk"], s["armor"], s["splash"],
                s["hits"], s.get("vs_air"), s["bounty"]) == (NAMES[k], hp, dmg, cd, rng, speed, atk, armor, splash, hits,
                                                             vs_air, bounty), k
    assert C.UNITS["catapult"]["name"] == "Catapult Wagon" and C.BUILDINGS["workshop"]["label"] == "Siege Workshop"
    assert C.UNITS["drake"]["vs_fort"] == 2.0
    assert len(C.BUILDINGS) == 13  # the 13-tile command bar (brief "The Troll returns")
    for k, (cost, u, every, hp, income, label) in BUILDING_TABLE.items():
        b = C.BUILDINGS[k]
        assert (b["cost"], b["unit"], b["every"], b["hp"], b["income"], b["label"]) == (cost, u, every, hp, income, label), k
    assert C.CASTLE_GUN["range"] == 300 and C.HOLD_BACK == 80
    assert C.TOWER == dict(dmg=24, range=230, cd=1.0, atk="pierce", vs_air=0.5, step=50)
    # the Troll returns as the ground melee area unit, not the old Boulder-Hurler (brief "The Troll returns")
    assert [s["name"] for s in C.UNITS.values() if "Troll" in s["name"]] == ["Troll"]
    assert C.UNITS["troll"]["vs_fort"] == 2.0 and C.UNITS["troll"]["weapon"] == "club"


# ---------------------------------------------------------------- test 2: taxonomy
def test_every_unit_states_its_taxonomy_and_can_hit_follows_hits(fixed_damage):
    for k, s in C.UNITS.items():
        assert s["hits"] and set(s["hits"]) <= {"ground", "air"}, k
        assert s["weapon"], k
        if C.is_melee(s):
            assert s["hits"] == (C.domain(s),), k  # melee hits its own domain only
        for t in C.UNITS:
            assert C.can_hit(s, t) == (C.domain(C.UNITS[t]) in s["hits"]), (k, t)
    U = C.UNITS
    assert not C.can_hit(U["footman"], "drake")  # a grunt can't target a dragon
    assert not C.can_hit(U["drake"], "wyrm") and not C.can_hit(U["drake"], "drake")  # the dragon hits land only
    assert not C.can_hit(U["catapult"], "drake") and not C.can_hit(U["catapult"], "wyrm")  # the wagon: no fliers
    for k in U:
        if not U[k].get("fly"):
            assert not C.can_hit(U["wyrm"], k), k  # the gargoyle: no ground units ...
    assert not C.hits_structures(U["wyrm"])  # ... no buildings or castle
    for k in ("bowman", "wizard"):
        assert C.can_hit(U[k], "footman") and C.can_hit(U[k], "drake") and C.can_hit(U[k], "wyrm"), k
    # the tower and the castle gun shoot whatever is nearest, land and air: a flier in range gets shot
    g = game()
    tower_at(g, "b", 2000, C.CASTLE_Y)
    g.units = {1: unit(1, "drake", 0, 2100, C.CASTLE_Y)}
    tick(g)
    assert g.units[1]["hp"] == C.UNITS["drake"]["hp"] - 24 * 0.75 * 0.5  # weak vs air


def test_gargoyle_never_hits_ground_buildings_or_the_castle_even_when_locked_on_nothing():
    g = game()
    g.units = {1: unit(1, "wyrm", 0, C.CASTLE_X[1] - 100, C.CASTLE_Y)}
    tower_at(g, "b", C.CASTLE_X[1] - 150, C.CASTLE_Y)
    g._index()
    assert g._find_target(g.units[1]) is None


# ---------------------------------------------------------------- test 3: the counter table (Lanchester, per gold)
def per_unit_price(kind):
    b = next(b for b in C.BUILDINGS.values() if b["unit"] == kind)
    return b["cost"] * b["every"] / 14


def dps(a, b):
    """A's damage per second against B (MATRIX, vs_air, splash x2 vs a ground blob / x1.5 vs fliers; a melee splash
    lands on the enemy's front edge: x1.5, x2 vs the Goblin swarm); 0 = can't hit."""
    sa, sb = C.UNITS[a], C.UNITS[b]
    if not C.can_hit(sa, b):
        return 0.0
    d = sa["dmg"] * C.MATRIX[sa["atk"]][sb["armor"]] * C.air_mult(sa, b) / sa["cd"]
    if sa["splash"] and C.is_melee(sa):
        d *= 2.0 if b == "raider" else 1.5
    elif sa["splash"]:
        d *= 1.5 if sb.get("fly") else 2.0
    return d


def edge(a, b):
    """Edge(A vs B) = (dps_AB x hp_A / p_A^2) / (dps_BA x hp_B / p_B^2); inf = B can't hit A; None = neither hits."""
    ab, ba = dps(a, b), dps(b, a)
    if ab == 0 and ba == 0:
        return None
    if ba == 0:
        return math.inf
    pa, pb = per_unit_price(a), per_unit_price(b)
    return (ab * C.UNITS[a]["hp"] / pa ** 2) / (ba * C.UNITS[b]["hp"] / pb ** 2)


def test_counter_table_every_unit_has_a_counter_and_none_dominates():
    kinds = list(C.UNITS)
    for b in kinds:
        counters = [a for a in kinds if a != b and (edge(a, b) or 0) >= 1.25]
        assert counters, b
    for a in kinds:
        others = [b for b in kinds if b != a]
        assert not all((edge(a, b) or 0) >= 1 for b in others), a
    # spot checks against the brief's table
    assert round(edge("bowman", "drake"), 2) == 1.84
    assert round(edge("wizard", "drake"), 2) == 1.32
    assert edge("drake", "footman") == math.inf and edge("wyrm", "drake") == math.inf
    assert edge("drake", "wyrm") == 0 and edge("footman", "wyrm") is None


# ---------------------------------------------------------------- test 4: the front line
def test_ranged_ground_is_slower_than_melee_ground_and_outreaches_the_gap():
    ground = [s for s in C.UNITS.values() if not s.get("fly")]
    ranged = [s for s in ground if not C.is_melee(s)]
    melee = [s for s in ground if C.is_melee(s)]
    assert max(s["speed"] for s in ranged) < min(s["speed"] for s in melee)
    assert C.HOLD_BACK + 30 < min(s["range"] for s in ranged)


def test_archer_holds_back_behind_the_front_melee_unit():
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        gx = C.W / 2 - ahead * 500
        # the archer starts behind the line (one past it waits for the front, it never backs up: test_castle_forward)
        g.units = {1: unit(1, "footman", team, gx, C.CASTLE_Y), 2: unit(2, "bowman", team, gx - ahead * 150, C.CASTLE_Y)}

        def limit_ok():
            return (g.units[1]["x"] - ahead * C.HOLD_BACK - g.units[2]["x"]) * ahead >= -1

        for _ in range(2 * C.TICK):
            tick(g, buildings=False)
        assert limit_ok(), (team, g.units[1]["x"], g.units[2]["x"])
        for _ in range(3 * C.TICK):  # it keeps the line while both march
            tick(g, buildings=False)
            assert limit_ok(), (team, g.units[1]["x"], g.units[2]["x"])
        g = game()  # no melee friend: it marches freely (plan "Feedback 2026-12-12" step 2: at its march speed)
        g.units = {2: unit(2, "bowman", team, gx, C.CASTLE_Y)}
        for _ in range(2 * C.TICK):
            tick(g, buildings=False)
        assert abs((g.units[2]["x"] - gx) * ahead - 2 * C.MARCH["bowman"]) < 2, team


# ---------------------------------------------------------------- test 5: the Catapult Wagon
def test_wagon_outranges_the_tower_and_kills_it_in_14_s(fixed_damage):
    g = game()
    tx = 2000.0
    bid = tower_at(g, "b", tx, C.CASTLE_Y)
    w = unit(1, "catapult", 0, tx - (C.UNITS["catapult"]["range"] + C.FOOT) - 30, C.CASTLE_Y)
    g.units = {1: w}
    t, first = 0.0, None
    while bid in g.buildings and t < 30:
        tick(g)
        t += 1 / C.TICK
        if first is None and g.buildings.get(bid, {}).get("hp", 0) < C.BUILDINGS["tower"]["hp"]:
            first = t
        assert math.dist((w["x"], w["y"]), (tx, C.CASTLE_Y)) > C.TOWER["range"]  # always outside its range
    assert bid not in g.buildings
    assert w["hp"] == C.UNITS["catapult"]["hp"]  # the tower never hit it
    assert 13 <= t - first + 1 / C.TICK <= 15, t - first  # 5 hits of 160, 3.5 s apart: 14 s


def test_wagon_alone_at_the_castle_dies_to_the_gun():
    g = game()
    w = unit(1, "catapult", 0, C.CASTLE_X[1] - 290, C.CASTLE_Y)
    g.units = {1: w}
    t = 0.0
    while 1 in g.units and t < 20:
        tick(g)
        g._castles(1 / C.TICK)
        t += 1 / C.TICK
    assert 1 not in g.units and t <= 10, t
    assert g.castle[1] < C.CASTLE_HP  # it got shots off before it died (stands at 280 < 300)


# ---------------------------------------------------------------- test 7: march bands
def test_march_times_of_the_new_units():
    """Castle to castle at the march (plan "Feedback 2026-12-12: a map five screens long" step 2; brief "Step 1 brief:
    march numbers" table 2): march to the brake line, then walk to range."""
    def crossing(k):
        s, b = C.UNITS[k], C.brake(C.UNITS[k])
        return (GAP - C.CASTLE_R - b) / C.MARCH[k] + (b - s["range"]) / s["speed"]
    assert GAP == 10000
    assert round(crossing("bowman"), 1) == 9.1
    assert round(crossing("catapult"), 1) == 13.4
    assert round(crossing("archer"), 1) == 9.2


# ---------------------------------------------------------------- test 8: bots
def bot_game(enemy_kinds):
    g = game()
    g.bots.add("a")
    x0 = C.zone_x0(0) + C.FOOT
    for i, k in enumerate(("barracks", "kennel", "range")):
        g.build("a", k, x0 + i * C.CELL, C.ZONE_Y + C.FOOT)
    g.units = {i: unit(i, k, 1, 2500 + i, C.CASTLE_Y) for i, k in enumerate(enemy_kinds, start=100)}
    # the bot sees them: it looks home, where they stand (step 5: a bot counters only what it saw)
    eye = g._bot_eye_now("a")
    eye.look = [n for n, _ in C.BOT_LOOKS].index("home")
    g._bot_scan("a", eye)
    return g


def test_bots_never_build_a_spire_without_enemy_fliers():
    g = bot_game(["footman", "raider", "knight", "bowman", "catapult"])
    picks = [g._bot_choice("a") for _ in range(100)]
    assert "aerie" not in picks
    g = bot_game([])
    assert "aerie" not in [g._bot_choice("a") for _ in range(100)]


def test_bots_answer_fliers_with_archers_shamans_or_spires():
    g = bot_game(["drake", "drake", "footman"])
    picks = [g._bot_choice("a") for _ in range(100)]
    share = sum(p in ("archery", "mage", "aerie") for p in picks) / len(picks)
    assert share >= 0.7, share


def test_bot_with_only_ranged_spawners_builds_a_front_line_first():
    g = game()
    g.bots.add("a")
    x0 = C.zone_x0(0) + C.FOOT
    g.build("a", "archery", x0, C.ZONE_Y + C.FOOT)
    g.build("a", "mage", x0 + C.CELL, C.ZONE_Y + C.FOOT)
    picks = [g._bot_choice("a") for _ in range(100)]
    assert not any(p in g.RANGED_SPAWNERS for p in picks)


# ---------------------------------------------------------------- Towers 1: price, refund, income
def test_tower_price_rises_sell_refunds_half_no_income():
    g = game()
    x0, y = C.zone_x0(0) + C.FOOT, C.ZONE_Y + C.FOOT
    gold = g.players["a"]["gold"]
    for i, price in enumerate((150, 200, 250)):
        assert g.price("a", "tower") == price
        assert g.build("a", "tower", x0 + i * C.CELL, y)
        assert gold - g.players["a"]["gold"] == price
        gold = g.players["a"]["gold"]
    assert g.view("a")["me"]["prices"]["tower"] == 300
    assert g.price("b", "tower") == 150  # per player
    assert g.income("a") == C.BASE_INCOME  # towers pay nothing
    last = max(g.buildings)
    g.command("a", {"act": "sell", "id": last})
    assert g.players["a"]["gold"] - gold == 125  # half of the 250 it cost
    assert g.price("a", "tower") == 250


# ---------------------------------------------------------------- Towers 2-4: targeting
def test_lock_a_grunt_on_the_castle_ignores_a_new_tower():
    g = game()
    g.units = {1: unit(1, "footman", 0, C.CASTLE_X[1] - C.CASTLE_R - 20, C.CASTLE_Y)}
    for _ in range(2 * C.TICK):
        tick(g, buildings=False)
    assert g.units[1]["tgt"] == ("c", 1) and g.castle[1] < C.CASTLE_HP
    tower_at(g, "b", g.units[1]["x"], C.CASTLE_Y - 100)
    for _ in range(10 * C.TICK):
        tick(g, buildings=False)
    assert g.units[1]["tgt"] == ("c", 1)


def test_approach_a_grunt_attacks_a_covering_tower_before_the_castle():
    g = game()
    bid = tower_at(g, "b", C.CASTLE_X[1] + 100, C.CASTLE_Y)
    g.units = {1: unit(1, "footman", 0, C.CASTLE_X[1] - 400, C.CASTLE_Y)}
    hit_castle_before = False
    for _ in range(8 * C.TICK):  # marches in, reaches the tower
        tick(g, buildings=False)
        hit_castle_before = hit_castle_before or g.castle[1] < C.CASTLE_HP
    assert g.units[1]["tgt"] == ("b", bid) and g.buildings[bid]["hp"] < C.BUILDINGS["tower"]["hp"]
    assert not hit_castle_before
    g.buildings[bid]["hp"] = 1  # the tower falls: then the castle
    for _ in range(3 * C.TICK):
        tick(g, buildings=False)
    assert bid not in g.buildings and g.units[1]["tgt"] == ("c", 1)


def test_kiting_a_grunt_stays_on_its_tower_when_a_nearer_one_is_built(fixed_damage):
    g = game()
    a = tower_at(g, "b", 2000, C.CASTLE_Y)
    g.units = {1: unit(1, "footman", 0, 2000 - 60, C.CASTLE_Y)}
    for _ in range(2 * C.TICK):
        tick(g, buildings=False)
    assert g.units[1]["tgt"] == ("b", a)
    b = tower_at(g, "b", g.units[1]["x"] - 40, C.CASTLE_Y + 30)  # nearer
    g.buildings[a]["hp"] = 16 * 0.6 * 3 - 1  # three more hits
    for _ in range(3 * C.TICK):
        tick(g, buildings=False)
        if a in g.buildings:
            assert g.units[1]["tgt"] == ("b", a)
    assert a not in g.buildings and g.buildings[b]["hp"] == C.BUILDINGS["tower"]["hp"]


# ---------------------------------------------------------------- Towers 5: outcomes (single interactions)
def siege(kind, n, seconds=120):
    """n units of `kind` come at one tower from outside its range; returns (tower dead, units lost, seconds)."""
    g = game()
    tx = 2000.0
    bid = tower_at(g, "b", tx, C.CASTLE_Y)
    g.units = {i: unit(i, kind, 0, tx - C.TOWER["range"] - 20 - 12 * i, C.CASTLE_Y + (i % 3 - 1) * 14) for i in range(1, n + 1)}
    t = 0.0
    while bid in g.buildings and g.units and t < seconds:
        tick(g)
        t += 1 / C.TICK
    return bid not in g.buildings, n - len(g.units), t


def test_tower_outcomes_match_the_brief():
    dead, lost, _ = siege("raider", 4)
    assert not dead and lost == 4  # 4 goblins die without killing it
    dead, lost, _ = siege("raider", 6)
    assert dead and 3 <= lost <= 5, lost
    dead, lost, t = siege("knight", 2)
    assert dead and lost == 0 and 24 * 0.85 <= t <= 30 * 1.15, (lost, t)
    dead, lost, t = siege("drake", 2)
    assert dead and lost == 0, (lost, t)
