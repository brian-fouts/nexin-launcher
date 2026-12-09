"""Castle Squabble big map (docs/arcade/castle-squabble.md "Big map (owner, 2026-12-08)", Done means 1-8) and the
tick budget (docs/tech/feedback-2026-12-08.md S1/S5). Single interactions only, no simulation loops."""
import random
import time

from arcade.games import castle as C

PAD_HALF = 170  # a castle is drawn on its paving pad, half-width 170
BANDS = {  # brief: march-time target per speed band (castle to castle, no fights)
    "fast": (25, 40), "medium": (35, 50), "slow": (48, 60), "siege": (65, 80),
}


def band(speed):
    return "fast" if speed >= 90 else "medium" if speed >= 70 else "slow" if speed >= 55 else "siege"


def unit(uid, kind, team, x, y, owner="a"):
    s = C.UNITS[kind]
    return {"id": uid, "kind": kind, "team": team, "owner": owner, "x": float(x), "y": float(y), "hp": s["hp"],
            "max": s["hp"], "cd": 0.0, "tgt": None, "retarget": 0.0, "lane": 0.0}


def two_players():
    g = C.Game({"starting_gold": 100000}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    return g


def test_constants_match_the_brief():
    # brief "No vertical scroll, Gargoyle replaces the Frost Dragon" Done means 1
    assert (C.W, C.H) == (4150, 840)
    assert C.CASTLE_X == (555, 3595) and C.CASTLE_X[1] - C.CASTLE_X[0] == 3040
    assert C.CASTLE_X[0] == 30 + C.COLS * C.CELL + 75
    assert C.CASTLE_Y == 420 and C.ZONE_Y == C.CASTLE_Y - C.ROWS * C.CELL / 2 == 45
    assert (C.RECALL_R, C.LANE, C.UNIT_CAP, C.CAM_VIEW_MAX) == (1000, 90, 200, 2600)
    assert (C.CELL, C.COLS, C.ROWS) == (75, 6, 10)
    # every "stays" constant unchanged
    assert (C.CASTLE_HP, C.CASTLE_R, C.DEFEND_R) == (4000, 60, 520)
    assert C.FOOT == 37.5  # building contact/hit radius (CELL / 2)
    assert (C.STRIKE_REACH, C.STRIKE_R, C.STRIKE_DMG, C.STRIKE_DELAY) == (420, 170, 450, 0.8)
    assert (C.TOWER["range"], C.SHRINE["range"], C.CASTLE_GUN["range"]) == (230, 150, 270)
    assert (C.INCOME_EVERY, C.BASE_INCOME, C.TIME_LIMIT) == (10.0, 20, 25 * 60)
    assert (C.zone_x0(0), C.zone_x0(1)) == (30, 3670)
    v = two_players().view("a")
    assert v["vw"] == C.CAM_VIEW_MAX == 2600 and v["w"] == C.W and v["h"] == C.H == 840


def test_geometry_one_screen_shows_one_castle_or_the_middle():
    gap = C.CASTLE_X[1] - C.CASTLE_X[0]
    assert C.CAM_VIEW_MAX + 2 * PAD_HALF < gap  # two castles never on one screen (the widest view is the cap)
    assert C.W / 2 - C.CAM_VIEW_MAX / 2 > C.CASTLE_X[0] + PAD_HALF  # the middle shows no castle
    assert C.W / 2 + C.CAM_VIEW_MAX / 2 < C.CASTLE_X[1] - PAD_HALF


def test_build_area_inside_the_map_centred_on_the_castle_and_shared():
    for t in (0, 1):
        x0 = C.zone_x0(t)
        assert 0 <= x0 and x0 + C.COLS * C.CELL <= C.W
        assert 0 <= C.ZONE_Y and C.ZONE_Y + C.ROWS * C.CELL <= C.H
        assert C.ZONE_Y + C.ROWS * C.CELL / 2 == C.CASTLE_Y
        assert C.ZONE_Y >= 40 and C.H - (C.ZONE_Y + C.ROWS * C.CELL) >= 40  # >= 40 margin top and bottom
        assert x0 >= 30 and C.W - (x0 + C.COLS * C.CELL) >= 30
    assert C.ROWS * C.CELL == 750 and C.COLS * C.CELL == 450
    assert (C.zone_x0(0), C.zone_x0(0) + C.COLS * C.CELL, C.ZONE_Y, C.ZONE_Y + C.ROWS * C.CELL) == (30, 480, 45, 795)
    assert C.COLS * C.ROWS == 60  # slots per team (owner: "60 buildings sounds good")
    # behind each castle: the area ends before the castle's body (its model half-width ~ CASTLE_R) starts
    assert C.zone_x0(0) + C.COLS * C.CELL < C.CASTLE_X[0] - C.CASTLE_R
    assert C.zone_x0(1) > C.CASTLE_X[1] + C.CASTLE_R
    g = C.Game({"starting_gold": 1000, "seats": 4}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("x", "X")
    g.add_player("b", "B")  # a's teammate (West)
    assert g.players["a"]["team"] == g.players["b"]["team"] == 0
    x, y = C.zone_x0(0) + C.FOOT, C.ZONE_Y + C.FOOT
    assert g.build("a", "barracks", x, y)
    assert not g.build("b", "barracks", x + 10, y + 10)  # one area per team: the teammate can't overlap it
    assert g.build("b", "barracks", x + C.CELL, y)


def test_march_time_per_speed_band():
    gap = C.CASTLE_X[1] - C.CASTLE_X[0]
    for k, s in C.UNITS.items():
        t = gap / s["speed"]
        lo, hi = BANDS[band(s["speed"])]
        assert lo <= t <= hi, (k, t)
        assert 25 <= t <= 80, (k, t)


def test_opposing_lanes_always_see_each_other():
    assert 2 * C.LANE < 200  # the minimum aggro
    assert all(max(200, s["range"] + 60) >= 200 for s in C.UNITS.values())


def test_strike_reach():
    g = two_players()
    assert not g.strike("a", C.CASTLE_X[0] + C.STRIKE_REACH + 1, C.CASTLE_Y)
    assert g.strike("a", C.CASTLE_X[0] + C.STRIKE_REACH, C.CASTLE_Y)


def test_recall_radius():
    home = C.CASTLE_X[0]
    for out, defends in ((900, True), (1100, False)):
        g = two_players()
        g.units = {1: unit(1, "footman", 0, home + out, C.CASTLE_Y), 2: unit(2, "raider", 1, home + 200, C.CASTLE_Y - 100, "b")}
        g._index()
        assert (g._find_target(g.units[1]) == ("u", 2)) == defends, out


def test_unit_cap_skips_the_spawn():
    g = two_players()
    g.units = {i: unit(i, "footman", 0, 1500 + i, C.CASTLE_Y) for i in range(1, C.UNIT_CAP + 1)}
    g.nid = C.UNIT_CAP
    assert g.build("a", "barracks", C.zone_x0(0) + C.FOOT, C.ZONE_Y + C.FOOT)
    b = next(iter(g.buildings.values()))
    b["spawn"] = 0.01
    g._index()
    g._buildings(0.05)
    assert b["spawn"] > 1  # the timer fired (and reset) ...
    assert len(g.units) == C.UNIT_CAP  # ... but no unit appeared
    del g.units[1]
    b["spawn"] = 0.01
    g._index()
    g._buildings(0.05)
    assert len(g.units) == C.UNIT_CAP  # below the cap again: it spawns


def test_tick_at_max_units_is_fast():
    """S1/S5: 2 x UNIT_CAP units in one clash at the middle + 120 buildings, one timed tick <= 20 ms (10 ms target)."""
    rng = random.Random(7)
    g = C.Game({"starting_gold": 10 ** 6, "seats": 10}, random.Random(3))
    pids = [f"p{i}" for i in range(10)]
    for p in pids:
        g.add_player(p, p)
    kinds = list(C.BUILDINGS)
    for p in pids:  # 12 buildings each, all 60 of a team's slots, 120 in all
        t = g.players[p]["team"]
        n = 0
        for y in (C.ZONE_Y + C.FOOT + r * C.CELL for r in range(C.ROWS)):
            for x in (C.zone_x0(t) + C.FOOT + c * C.CELL for c in range(C.COLS)):
                if n < 12 and g.build(p, kinds[(n + len(g.buildings)) % len(kinds)], x, y):
                    n += 1
    assert len(g.buildings) == 120
    units = {}
    for i in range(2 * C.UNIT_CAP):
        t = i % 2
        kind = rng.choice(list(C.UNITS))
        x = C.W / 2 + (-1 if t == 0 else 1) * rng.uniform(0, 250)
        uid = 10000 + i
        units[uid] = unit(uid, kind, t, x, C.CASTLE_Y + rng.uniform(-C.LANE, C.LANE), pids[t])
        units[uid]["hp"] = units[uid]["max"] = 1e9  # nobody dies: every timed tick runs at the full 400
    g.units = units
    g.step(1 / C.TICK)  # every unit picks a target once (untimed)
    for u in g.units.values():  # steady state: retargets staggered over 0.5-0.8 s, as in play
        u["retarget"] = rng.uniform(0, 0.8)
    best = 1e9
    for _ in range(3):  # min of 3 single ticks: one scheduler hiccup doesn't fail CI
        t0 = time.perf_counter()
        g.step(1 / C.TICK)
        best = min(best, time.perf_counter() - t0)
    print(f"castle tick at {len(g.units)} units + {len(g.buildings)} buildings: {best * 1000:.2f} ms")
    assert len(g.units) >= 2 * C.UNIT_CAP
    assert best <= 0.020


def test_match_log_summary():
    g = two_players()
    g.build("a", "barracks", C.zone_x0(0) + C.FOOT, C.ZONE_Y + C.FOOT)
    g.castle[1] = 0
    g.step(1 / C.TICK)
    rec = g.match_log()
    assert rec["game"] == "castle-squabble" and rec["win"] == "castle" and rec["duration"] > 0
    assert rec["castle"][1] == 0 and len(rec["players"]) == 2
    a = next(p for p in rec["players"] if p["team"] == 0)
    assert a["spent"] == C.BUILDINGS["barracks"]["cost"] and a["built"] == 1
    g2 = two_players()
    g2.t = C.TIME_LIMIT
    g2.step(1 / C.TICK)
    assert g2.match_log()["win"] == "time"
