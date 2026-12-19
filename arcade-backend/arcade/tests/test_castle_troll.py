"""The Troll returns: ground melee area, and the bots' packed placement and spending (docs/arcade/castle-squabble.md
"The Troll returns: ground melee area", owner 2026-12-10). Single interactions; the one bot-only match is the brief's
spending check (rule 3)."""
import random

import pytest

from arcade.tests.castle_seats import seat_bots
from arcade.games import castle as C

from .test_castle_roster import game, siege, tick, tower_at, unit


@pytest.fixture
def fixed_damage(monkeypatch):
    monkeypatch.setattr(C, "DMG_SPREAD", 0.0)


# ---------------------------------------------------------------- 1: the tables
def test_troll_and_quarry_equal_the_brief():
    t = C.UNITS["troll"]
    assert (t["name"], t["hp"], t["dmg"], t["cd"], t["range"], t["speed"], t["atk"], t["armor"], t["splash"], t["hits"],
            t["vs_fort"], t["bounty"], t["weapon"]) == ("Troll", 650, 28, 1.6, 32, 62, "normal", "heavy", 40, ("ground",),
                                                       2.0, 10, "club")
    q = C.BUILDINGS["quarry"]
    assert (q["cost"], q["unit"], q["every"], q["hp"], q["income"], q["label"]) == (160, "troll", 18, 600, 3, "Troll Quarry")
    assert round(q["cost"] * q["every"] / 14) == 206  # unit price p
    assert len(C.BUILDINGS) == 13
    assert list(C.BUILDINGS).index("quarry") == list(C.BUILDINGS).index("stable") + 1
    assert C.is_melee(t) and t["range"] <= C.MELEE and not t.get("fly")
    assert not C.can_hit(t, "drake") and not C.can_hit(t, "wyrm")
    assert C.can_hit(t, "raider") and C.hits_structures(t)


# ---------------------------------------------------------------- 2: the club sweep
def test_splash_hits_every_ground_enemy_within_40_of_the_target_and_nothing_else(fixed_damage):
    g = game()
    x, y = 2000.0, C.CASTLE_Y
    tx = x + 35
    g.units = {1: unit(1, "troll", 0, x, y),
               2: unit(2, "raider", 1, tx, y),  # the target
               3: unit(3, "raider", 1, tx, y + 30),  # within 40
               4: unit(4, "raider", 1, tx + 20, y - 25),  # within 40 (32)
               5: unit(5, "raider", 1, tx + 60, y),  # 60 away: missed
               6: unit(6, "drake", 1, tx, y + 5),  # a flier over the target: can't be hit
               7: unit(7, "raider", 0, tx, y - 10)}  # a friend: never
    bid = tower_at(g, "b", tx, y + 20)  # an enemy building under the sweep
    g._index()
    tr = g.units[1]
    tr["tgt"] = ("u", 2)
    g._attack(tr, C.UNITS["troll"], g._target_pos(tr["tgt"]))
    hurt = {k for k, u in g.units.items() if u["hp"] < u["max"]}
    assert hurt == {2, 3, 4}
    assert g.units[2]["hp"] == C.UNITS["raider"]["hp"] - 28  # normal vs light: x1.0
    assert g.buildings[bid]["hp"] == C.BUILDINGS["tower"]["hp"]
    assert any(e.get("k") == "swing" and e.get("r") == 40 for e in g.events) if hasattr(g, "events") else True


# ---------------------------------------------------------------- 3: the counter table (in test_castle_roster: 10 units)
def test_counter_table_has_the_troll_row_of_the_brief():
    from .test_castle_roster import edge
    want = {"footman": (0.84, 1.19), "raider": (1.33, 0.75), "knight": (1.42, 0.70), "archer": (1.02, 0.98),
            "bowman": (1.49, 0.67), "wizard": (0.63, 1.60), "catapult": (4.86, 0.21)}
    for b, (vs, back) in want.items():
        assert round(edge("troll", b), 2) == vs, b
        assert round(edge(b, "troll"), 2) == back, b
    assert edge("drake", "troll") == float("inf") and edge("troll", "wyrm") is None
    assert len(C.UNITS) == 10


# ---------------------------------------------------------------- 4: towers
def test_one_troll_loses_to_a_tower_two_overpower_it(fixed_damage):
    dead, lost, _ = siege("troll", 1)
    assert not dead and lost == 1
    dead, lost, t = siege("troll", 2)
    assert dead and lost == 0 and 19 <= t <= 25, (lost, t)


# ---------------------------------------------------------------- 5: front line
def test_the_troll_is_the_slowest_melee_and_still_faster_than_every_ranged_ground_unit():
    ground = [s for s in C.UNITS.values() if not s.get("fly")]
    assert min(s["speed"] for s in ground if C.is_melee(s)) == 62
    assert max(s["speed"] for s in ground if not C.is_melee(s)) == 60


# ---------------------------------------------------------------- 6: bot placement
def decide(g, pid, n=1):
    for _ in range(n):
        g.ai_t[pid] = 0
        g._bot(pid, 0)


def overlapping(g):
    bs = list(g.buildings.values())
    return [(a["id"], b["id"]) for i, a in enumerate(bs) for b in bs[i + 1:]
            if a["team"] == b["team"] and abs(a["x"] - b["x"]) < C.CELL - 1e-6 and abs(a["y"] - b["y"]) < C.CELL - 1e-6]


def test_a_bot_packs_all_180_slots():
    g = game()
    g.bots.add("a")
    decide(g, "a", 600)
    assert sum(1 for b in g.buildings.values() if b["owner"] == "a") == C.SLOTS_PER_TEAM
    assert not overlapping(g)


def test_a_bot_fills_every_slot_round_a_humans_buildings():
    g = game()
    g.add_player("h", "H")  # West, with the bot
    assert g.players["h"]["team"] == 0
    x0 = C.zone_x0(0)
    for i, (x, y) in enumerate(((x0 + 50, C.ZONE_Y + 50), (x0 + 200, C.ZONE_Y + 333), (x0 + 401, C.ZONE_Y + 120),
                                (x0 + 120, C.ZONE_Y + 600), (x0 + 300, C.ZONE_Y + 700))):
        assert g.build("h", "barracks", x, y), i
    g.bots.add("a")
    decide(g, "a", 600)
    assert not overlapping(g)
    assert len(g.slots) == C.SLOTS_PER_TEAM
    assert g.bot_spot(0, "barracks") is None and g.bot_spot(0, "tower") is None  # no free lattice point left
    assert all(not g.occupied(0, x, y) is False for x, y in g.lattice(0, True))


def test_spawners_from_the_back_towers_from_the_front():
    for team, pid in ((0, "a"), (1, "b")):
        g = game()
        back = g.bot_spot(team, "barracks")
        front = g.bot_spot(team, "tower")
        x0 = C.zone_x0(team)
        lo, hi = x0 + C.FOOT, x0 + C.COLS * C.CELL - C.FOOT
        assert back == ((lo, C.ZONE_Y + C.FOOT) if team == 0 else (hi, C.ZONE_Y + C.FOOT))
        assert front == ((hi, C.ZONE_Y + C.FOOT) if team == 0 else (lo, C.ZONE_Y + C.FOOT))


# ---------------------------------------------------------------- 7: bot spending
def fill(g, pid):
    """The bot's whole area: banks and towers in the first slots, then duplicates of three spawners."""
    kinds = ["bank", "bank", "tower", "tower"] + ["barracks", "stable", "kennel", "mage"] * 44
    for i, (x, y) in enumerate(p for p in g.lattice(0, True) if not g.occupied(0, *p)):
        pass
    n = 0
    for x, y in list(g.lattice(0, True)):
        if n < len(kinds) and not g.occupied(0, x, y):
            g.players[pid]["gold"] = 100000
            assert g.build(pid, kinds[n], x, y)
            n += 1
    assert n == C.SLOTS_PER_TEAM


def test_a_full_bot_swaps_its_cheapest_duplicate_for_its_choice_never_a_bank_or_tower(monkeypatch):
    monkeypatch.setattr(C, "MAX_LEVEL", 1)  # nothing to upgrade: a full bot upgrades before it swaps (test_castle_upgrade)
    g = game()
    g.bots.add("a")
    fill(g, "a")
    g.players["a"]["gold"] = 5000
    before = {k: sum(1 for b in g.buildings.values() if b["kind"] == k) for k in C.BUILDINGS}
    kennels = sorted(b["id"] for b in g.buildings.values() if b["kind"] == "kennel")
    swapped = 0
    for _ in range(10):
        gold = g.players["a"]["gold"]
        n = len(g.buildings)
        decide(g, "a")
        if g.players["a"]["gold"] != gold:
            swapped += 1
        assert len(g.buildings) == n == C.SLOTS_PER_TEAM
        assert sum(1 for b in g.buildings.values() if b["kind"] == "bank") >= before["bank"]
        assert sum(1 for b in g.buildings.values() if b["kind"] == "tower") >= before["tower"]
    assert swapped >= 1
    # the cheapest duplicate (Goblin Den, 90) goes first, the oldest first
    assert kennels[0] not in g.buildings
    assert not overlapping(g)


def test_swap_out_rules():
    g = game()
    g.bots.add("a")
    x0 = C.zone_x0(0) + C.FOOT
    for i, k in enumerate(("bank", "bank", "tower", "tower", "kennel", "barracks", "barracks", "stable")):
        g.build("a", k, x0 + (i % 6) * C.CELL, C.ZONE_Y + C.FOOT + (i // 6) * C.CELL)
    kind = lambda bid: g.buildings[bid]["kind"]  # noqa: E731
    assert kind(g.swap_out("a", "mage")) == "barracks"  # the lone kennel is no duplicate; banks/towers never
    assert g.swap_out("a", "barracks") is None  # never the choice's kind


def test_seeded_bot_only_2v2_keeps_its_gold_bounded():
    g = seat_bots(C.Game({"starting_gold": 600, "time_limit": 15}, random.Random(3)), 2, 2)
    assert len(g.bots) == 4
    seen = []
    choose = g._bot_choice

    def spy(pid):
        # 60-300 s: the stretch this test was made for (at walking pace on W 5050 this match ended at 269 s before the
        # march). Plan "Feedback 2026-12-19" step 2: one pace, 180 slots, castle 4000: this seeded bot-only 2v2 now runs
        # to the 15 min draw with both castles untouched (both areas full, gold piling up after ~5 min): reported to
        # the game-designer as a balance finding, not tuned here
        if 60 < g.t <= 300:
            seen.append(g.players[pid]["gold"])
        return choose(pid)

    g._bot_choice = spy
    while not g.result and g.t <= 300:
        g.step(1 / C.TICK)
    assert seen
    assert max(seen) <= 2000, max(seen)
    assert sum(1 for x in seen if x <= 1000) >= 0.9 * len(seen)


# ---------------------------------------------------------------- 8: bot choice
def choice_game(enemy):
    g = game()
    g.bots.add("a")
    x0 = C.zone_x0(0) + C.FOOT
    for i, k in enumerate(("barracks", "kennel", "range", "bank")):
        g.build("a", k, x0 + i * C.CELL, C.ZONE_Y + C.FOOT)
    g.units = {i: unit(i, k, 1, 2500 + i, C.CASTLE_Y) for i, k in enumerate(enemy, start=100)}
    # the bot sees them: it looks home, where they stand (step 5: a bot counters only what it saw)
    eye = g._bot_eye_now("a")
    eye.look = [n for n, _ in C.BOT_LOOKS].index("home")
    g._bot_scan("a", eye)
    return g


def test_bots_answer_goblins_with_the_troll_quarry():
    g = choice_game(["raider"] * 5)
    picks = [g._bot_choice("a") for _ in range(100)]
    assert picks.count("quarry") >= 40, picks.count("quarry")
    g = choice_game(["bowman", "bowman", "archer"])  # no Goblins, no heavy
    picks = [g._bot_choice("a") for _ in range(100)]
    assert picks.count("quarry") <= 15, picks.count("quarry")
    assert "quarry" in C.Game.MELEE_SPAWNERS and "quarry" in C.Game.ANY
