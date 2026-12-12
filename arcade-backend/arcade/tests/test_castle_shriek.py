"""Castle Squabble Harpy aggro + shriek (docs/arcade/castle-squabble.md "Step 3a brief: Harpy aggro + shriek", tests
a-g; h is roster test 8 in test_castle_roster.py). Single interactions and math only, each well under 1 s."""
import math
import random

import pytest

from arcade.games import castle as C
from arcade.tests.test_castle_roster import per_unit_price, unit

X, Y = 2500.0, C.CASTLE_Y  # mid-field: far from both castles (no recall, no castle guns)
DT = 1 / C.TICK


@pytest.fixture
def fixed_damage(monkeypatch):
    monkeypatch.setattr(C, "DMG_SPREAD", 0.0)


@pytest.fixture
def still(monkeypatch):
    """Nobody moves (the interaction is the shriek, not the march)."""
    for k in C.UNITS:
        monkeypatch.setitem(C.UNITS[k], "speed", 0)
        monkeypatch.setitem(C.MARCH, k, 0)  # nor marches (plan "Feedback 2026-12-12" step 2)


def game():
    g = C.Game({"starting_gold": 100000}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    return g


def harpy(uid, team=0, x=X, y=Y):
    u = unit(uid, "wyrm", team, x, y)
    u["shriek"] = 0.0  # its timer is up
    return u


def tick(g):
    g.t += DT
    g._index()
    g._units(DT)


def events(g, kind):
    return [e for e in g.fx if e["k"] == kind]


def slowed(g, u):
    return u.get("slow", 0.0) > g.t


# ---------------------------------------------------------------- a. aggro 450 vs fliers
@pytest.mark.parametrize("dx, locked", [(440, True), (460, False)])
def test_a_harpy_locks_a_dragon_at_440_not_460(dx, locked):
    g = game()
    g.units = {1: unit(1, "wyrm", 0, X, Y), 2: unit(2, "drake", 1, X + dx, Y)}
    g._index()
    assert g._find_target(g.units[1]) == (("u", 2) if locked else None)


def test_a_aggro_is_450_for_the_harpy_only():
    assert C.UNITS["wyrm"]["aggro"] == 450 and C.aggro(C.UNITS["wyrm"]) == 450
    assert C.aggro(C.UNITS["footman"]) == 200  # a Grunt still sees 200
    for k, s in C.UNITS.items():
        if k != "wyrm":
            assert C.aggro(s) == max(200, s["range"] + 60), k


# ---------------------------------------------------------------- b. call count (U3c)
class CountingGrid(dict):
    gets = 0

    def get(self, *a):
        CountingGrid.gets += 1
        return super().get(*a)


def test_b_a_harpy_retarget_with_no_enemy_fliers_touches_no_ground_unit():
    g = game()
    g.units = {1: unit(1, "wyrm", 0, X, Y)}
    for i in range(60):  # a crowd of enemy ground units round it
        g.units[10 + i] = unit(10 + i, "footman", 1, X + (i % 10) * 20 - 90, Y + (i // 10) * 20 - 50)
    g._index()
    g.grid = CountingGrid(g.grid)
    CountingGrid.gets = 0
    assert g._find_target(g.units[1]) is None
    assert CountingGrid.gets == 0 and g.fliers[1] == []
    # ... and with an enemy flier it finds it from the flier list, still without the grid
    g.units[99] = unit(99, "drake", 1, X + 300, Y)
    g._index()
    g.grid = CountingGrid(g.grid)
    CountingGrid.gets = 0
    assert g._find_target(g.units[1]) == ("u", 99) and CountingGrid.gets == 0


# ---------------------------------------------------------------- c. the shriek
def crowd(g, team, n, first=10, step=20):
    """n units of `team` in a row east of the Harpy at distances step, 2 step, ..."""
    out = []
    for i in range(n):
        u = unit(first + i, "footman", team, X + step * (i + 1), Y + (5 if i % 2 else -5))
        g.units[u["id"]] = u
        out.append(u)
    return out


def test_c_shriek_slows_the_5_nearest_enemy_ground_units_and_nothing_else():
    g = game()
    h = harpy(1)
    g.units = {1: h}
    foes = crowd(g, 1, 7)  # 20-140 away: all within SHRIEK_R
    far = unit(30, "footman", 1, X + C.SHRIEK_R + 10, Y)
    mine = [unit(40, "footman", 0, X - 20, Y), unit(41, "drake", 0, X - 30, Y)]
    for u in [far] + mine:
        g.units[u["id"]] = u
    bid = g._id()
    g.buildings[bid] = {"id": bid, "kind": "barracks", "team": 1, "owner": "b", "x": X + 60, "y": Y + 60,
                        "hp": 500, "max": 500, "spawn": 99, "cd": 0.0, "paid": 100}
    gold = {p: q["gold"] for p, q in g.players.items()}
    hp = {u["id"]: u["hp"] for u in g.units.values()}
    castle = list(g.castle)
    g._index()
    assert g._shriek(h)
    assert [slowed(g, u) for u in foes] == [True] * 5 + [False] * 2  # nearest first
    assert not slowed(g, far) and not any(slowed(g, u) for u in mine)
    assert "slow" not in g.buildings[bid] and g.buildings[bid]["hp"] == 500 and g.castle == castle
    assert {u["id"]: u["hp"] for u in g.units.values()} == hp  # no damage ...
    assert {p: q["gold"] for p, q in g.players.items()} == gold  # ... so no bounty
    assert [(e["id"], e["r"]) for e in events(g, "shriek")] == [(1, C.SHRIEK_R)]


def test_c_one_shriek_event_per_4_s_per_harpy(still):
    g = game()
    g.units = {1: harpy(1)}
    crowd(g, 1, 3)
    at = []
    for _ in range(int(8.5 / DT)):
        n = len(events(g, "shriek"))
        tick(g)
        if len(events(g, "shriek")) > n:
            at.append(g.t)
    assert len(at) == 3  # 0, 4, 8 s
    assert all(abs((b - a) - C.SHRIEK_CD) <= DT + 1e-9 for a, b in zip(at, at[1:]))


def test_c_a_spawned_harpy_first_shrieks_at_a_random_phase():
    g = game()
    phases = set()
    for i in range(5):
        bid = g._id()
        g.buildings[bid] = {"id": bid, "kind": "aerie", "team": 0, "owner": "a", "x": X, "y": Y + i, "hp": 500,
                            "max": 500, "spawn": 0, "cd": 0.0, "paid": 160}
        g._spawn_unit(g.buildings[bid])
    for u in g.units.values():
        assert 0 <= u["shriek"] <= C.SHRIEK_CD
        phases.add(u["shriek"])
    assert len(phases) == 5


# ---------------------------------------------------------------- d. the slow
def hits_in_10_s(slow):
    g = game()
    grunt, dummy = unit(1, "footman", 0, X, Y), unit(2, "footman", 1, X + 20, Y)
    dummy["hp"] = dummy["max"] = 1000
    if slow:
        grunt["slow"] = 1e9
    g.units = {1: grunt, 2: dummy}
    for _ in range(int(10 / DT)):
        tick(g)
    return round((1000 - dummy["hp"]) / 16)  # a Grunt hits a heavy unit for 16


def test_d_a_slowed_grunt_hits_8_times_in_10_s_not_10(fixed_damage):
    assert hits_in_10_s(False) == 10
    assert hits_in_10_s(True) == 8


def test_d_slow_expires_3_s_after_the_last_shriek_and_refreshes_never_stacks(fixed_damage):
    g = game()
    h1, h2 = harpy(1), harpy(2, x=X + 10)
    grunt = unit(10, "footman", 1, X + 40, Y)
    g.units = {1: h1, 2: h2, 10: grunt}
    g._index()
    assert g._shriek(h1)
    assert grunt["slow"] == pytest.approx(g.t + C.SHRIEK_DUR)
    g.t += 1.0
    assert g._shriek(h2)  # a second Harpy a second later: refreshed to 3 s from now, not 6
    assert grunt["slow"] == pytest.approx(g.t + C.SHRIEK_DUR)
    g.t += C.SHRIEK_DUR - 0.01
    assert slowed(g, grunt)
    g.t += 0.02
    assert not slowed(g, grunt)
    g.t -= 0.5  # slowed again: its next attack interval is cd x 1.25, whatever shrieked it
    foe = unit(11, "footman", 0, X + 20, Y)  # in front of the grunt (team 1 marches west): units never hit backwards
    g.units[11] = foe
    g._index()
    g._units(DT)
    assert grunt["cd"] == pytest.approx(C.UNITS["footman"]["cd"] * 1.25)


def test_d_the_slowed_flag_rides_in_the_unit_code():
    g = game()
    a, b = unit(5, "footman", 0, X, Y), unit(9, "troll", 1, X + 300, Y)
    b["slow"] = g.t + 1
    g.units = {5: a, 9: b}
    flat = g.wire_units()
    assert flat[1] & 1 == 0 and flat[6] & 1 == 1
    assert flat[6] >> 1 == (C.UKIND["troll"] * 2 + 1) * 2  # the rest of the code is as before, shifted


# ---------------------------------------------------------------- e. two Harpies share out the crowd
def test_e_two_harpies_slow_10_distinct_units():
    g = game()
    h1, h2 = harpy(1), harpy(2, y=Y + 10)
    g.units = {1: h1, 2: h2}
    foes = crowd(g, 1, 10, step=15)
    g._index()
    assert g._shriek(h1) and g._shriek(h2)
    assert sum(slowed(g, u) for u in foes) == 10


# ---------------------------------------------------------------- f. a flier near: it fights, never shrieks
def test_f_a_harpy_with_an_enemy_flier_within_450_never_shrieks(still):
    g = game()
    g.units = {1: harpy(1), 50: unit(50, "drake", 1, X + 400, Y + 100)}
    foes = crowd(g, 1, 5)
    for _ in range(int(9 / DT)):
        tick(g)
    assert events(g, "shriek") == [] and not any(slowed(g, u) for u in foes)
    assert g.units[1]["tgt"] == ("u", 50)


# ---------------------------------------------------------------- g. the math
def test_g_shriek_value_per_gold_and_caps():
    ground = [k for k, s in C.UNITS.items() if not s.get("fly")]
    mean_p = sum(per_unit_price(k) for k in ground) / len(ground)
    uptime = C.SHRIEK_DUR / C.SHRIEK_CD
    value = C.SHRIEK_N * (1 - math.sqrt(1 - C.SHRIEK_SLOW * uptime)) * mean_p / per_unit_price("wyrm")
    print(f"shriek value per gold {value:.3f} (mean ground p {mean_p:.1f}, harpy p {per_unit_price('wyrm'):.1f})")
    assert 0.15 <= value <= 0.5
    assert C.SHRIEK_CD >= 2 and C.SHRIEK_R <= 200 and 0.15 <= C.SHRIEK_SLOW <= 0.25
    assert C.SHRIEK_DUR <= C.SHRIEK_CD  # refresh, never stacks: uptime <= 1
    assert (C.SHRIEK_R, C.SHRIEK_N, C.SHRIEK_SLOW, C.SHRIEK_DUR, C.SHRIEK_CD) == (180, 5, 0.20, 3.0, 4.0)
