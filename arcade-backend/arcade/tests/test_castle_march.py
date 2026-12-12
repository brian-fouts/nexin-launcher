"""Castle Squabble march numbers (plan "Feedback 2026-12-12: a map five screens long, crossed in 10 s", step 1; brief
"Step 1 brief: march numbers", Done means 1-3). Data only: step 2 wires the march rule into movement."""
from arcade.games import castle as C

TABLE = {"raider": 1650, "wyrm": 1450, "knight": 1400, "archer": 1350, "drake": 1300, "footman": 1250, "troll": 1250,
         "bowman": 1200, "wizard": 1150, "catapult": 800}
GAP = 10000  # castle centre to castle centre after step 2 (W 12010)


def crossing(kind):
    spec = C.UNITS[kind]
    b = C.brake(spec)
    return (GAP - 60 - b) / C.MARCH[kind] + (b - spec["range"]) / spec["speed"]


def test_march_equals_the_brief_table_for_every_unit():
    assert C.MARCH == TABLE
    assert set(C.MARCH) == set(C.UNITS)


def test_march_caps_order_and_spread():
    top = max(C.MARCH.values())
    assert top <= 1740 and top / C.TICK <= 87  # tech limit M1
    assert top / min(C.MARCH.values()) >= 2  # G2
    by_speed = sorted(C.UNITS, key=lambda k: C.UNITS[k]["speed"])
    marches = [C.MARCH[k] for k in by_speed]
    assert marches == sorted(marches)  # same order as the unit speeds (ties allowed)
    for k in C.UNITS:
        assert C.MARCH[k] > C.UNITS[k]["speed"], k


def test_brake_is_aggro_without_the_harpy_override():
    for k, spec in C.UNITS.items():
        assert C.brake(spec) == max(200, spec["range"] + 60), k
    assert C.brake(C.UNITS["wyrm"]) == 200 and C.aggro(C.UNITS["wyrm"]) == 450
    assert C.brake(C.UNITS["bowman"]) == 230 and C.brake(C.UNITS["catapult"]) == 280


def test_crossing_times():
    t = {k: crossing(k) for k in C.UNITS}
    assert all(6 <= v <= 15 for v in t.values()), t
    assert sum(8 <= v <= 12 for v in t.values()) >= 7, t
    # the brief's column T (margins within 0.1 s)
    want = {"raider": 7.4, "wyrm": 8.5, "knight": 8.8, "archer": 9.2, "drake": 8.6, "footman": 10.6, "troll": 10.5,
            "bowman": 9.1, "wizard": 9.5, "catapult": 13.4}
    for k, v in want.items():
        assert abs(t[k] - v) <= 0.1, (k, t[k])


def test_no_melee_marcher_overshoots_into_contact():
    dt = 1 / C.TICK
    for k, spec in C.UNITS.items():
        if C.is_melee(spec):
            assert C.MARCH[k] * dt < C.brake(spec) - spec["range"], k
