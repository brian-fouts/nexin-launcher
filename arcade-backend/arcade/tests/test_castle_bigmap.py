"""Castle Squabble big map (docs/arcade/castle-squabble.md "Big map (owner, 2026-12-08)", Done means 1-8) and the
tick budget (docs/tech/feedback-2026-12-08.md S1/S5). Single interactions only, no simulation loops."""
import random

import pytest

from arcade.games import castle as C
from arcade.tests.timing import cpu_ms, tickwise_min

PAD_HALF = 170  # a castle is drawn on its paving pad, half-width 170
# plan "Feedback 2026-12-12: a map five screens long" planner call 1: the world width a screen shows at the full height
# H for 1280x720, 1366x768, MacBook 1512x860 and 1920x1080 (view = canvas minus the HUD strips, castleCamera.ts)
SCREENS = {"1280x720": 3231, "1366x768": 2589, "1512x860": 2457, "1920x1080": 2328}


def crossing(kind):
    """Castle centre to its first hit on the enemy castle with nothing in the way (brief "Step 1 brief: march numbers"
    table 2): march to the brake line, walk the rest to its range of the castle's edge."""
    s, b = C.UNITS[kind], C.brake(C.UNITS[kind])
    return (C.CASTLE_X[1] - C.CASTLE_X[0] - C.CASTLE_R - b) / C.MARCH[kind] + (b - s["range"]) / s["speed"]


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
    # plan "Feedback 2026-12-12: a map five screens long" step 2: W 12010, the gap 10000; areas and castles unchanged
    assert (C.W, C.H) == (12010, 1050)
    assert C.CASTLE_X == (1005, 11005) and C.CASTLE_X[1] - C.CASTLE_X[0] == 10000
    assert C.CASTLE_X[0] == 30 + C.COLS * C.CELL + 75
    assert C.CASTLE_Y == 525 and C.ZONE_Y == C.CASTLE_Y - C.ROWS * C.CELL / 2 == 37.5
    assert (C.RECALL_R, C.LANE, C.UNIT_CAP, C.SCREEN_W) == (1000, 90, 200, 2457)
    assert not hasattr(C, "CAM_VIEW_MAX")  # retired: the client fills any window
    assert (C.CELL, C.COLS, C.ROWS, C.LATTICE) == (75, 12, 13, 75)
    assert C.H / 840 == 1.25  # the view shows 1.25x the height: everything 20% smaller on screen
    # every "stays" constant unchanged
    assert (C.CASTLE_R, C.DEFEND_R) == (60, 520)
    assert C.CASTLE_HP == 6000 and C.CASTLE10_T == 600  # brief "Step 1 brief: march numbers" items 4-5
    assert C.FOOT == 37.5  # building contact/hit radius (CELL / 2)
    assert (C.STRIKE_REACH, C.STRIKE_R, C.STRIKE_DMG, C.STRIKE_DELAY) == (420, 170, 450, 0.8)
    # the castle gun reaches 300 (brief "Roster": it outranges the Catapult Wagon at the gate, 220 + 60 = 280)
    assert (C.TOWER["range"], C.SHRINE["range"], C.CASTLE_GUN["range"]) == (230, 150, 300)
    assert (C.INCOME_EVERY, C.BASE_INCOME, C.TIME_LIMIT) == (10.0, 20, 20 * 60)  # owner 2026-12-10: default 20 min
    assert (C.zone_x0(0), C.zone_x0(1)) == (30, 11080)
    v = two_players().view("a")
    assert v["vw"] == C.SCREEN_W == 2457 and v["w"] == C.W and v["h"] == C.H == 1050
    assert (v["cols"], v["rows"], v["zy"], v["zx"]) == (12, 13, 37.5, [30, 11080])
    assert v["cmax"] == 6000 and v["castle"] == [6000, 6000]


def test_geometry_one_screen_shows_one_castle_or_the_middle():
    """Plan "Feedback 2026-12-12: a map five screens long" (planner calls 1-2): any screen up to 9:1 never holds both
    castles' pads; the middle of the map shows no castle at every listed window; the map is ~5 reference screens."""
    gap = C.CASTLE_X[1] - C.CASTLE_X[0]
    assert gap == 10000 and C.W / 2 == 6005 == (C.CASTLE_X[0] + C.CASTLE_X[1]) / 2
    assert C.H * 9 + 2 * PAD_HALF < gap  # a 9:1 view shows 9 H across: still not both castles
    for name, v in SCREENS.items():
        assert v + 2 * PAD_HALF < gap, name
        assert C.W / 2 - v / 2 > C.CASTLE_X[0] + PAD_HALF and C.W / 2 + v / 2 < C.CASTLE_X[1] - PAD_HALF, name
        # scrolled to an edge the whole castle (to 1125 incl. its sprite) shows
        assert C.CASTLE_X[0] + 120 <= v and C.W - (C.CASTLE_X[1] - 120) <= v, name
    assert round(C.W / C.SCREEN_W, 1) == 4.9  # ~5 screens long on the reference MacBook
    assert 4.5 <= C.W / SCREENS["1920x1080"] / 1.03 <= 5.3


def test_build_area_inside_the_map_centred_on_the_castle_and_shared():
    for t in (0, 1):
        x0 = C.zone_x0(t)
        assert 0 <= x0 and x0 + C.COLS * C.CELL <= C.W
        assert 0 <= C.ZONE_Y and C.ZONE_Y + C.ROWS * C.CELL <= C.H
        assert C.ZONE_Y + C.ROWS * C.CELL / 2 == C.CASTLE_Y
        assert C.ZONE_Y >= 37.5 and C.H - (C.ZONE_Y + C.ROWS * C.CELL) >= 37.5  # >= 37.5 margin top and bottom
        assert x0 >= 30 and C.W - (x0 + C.COLS * C.CELL) >= 30
    assert C.ROWS * C.CELL == 975 and C.COLS * C.CELL == 900
    assert (C.zone_x0(0), C.zone_x0(0) + C.COLS * C.CELL, C.ZONE_Y, C.ZONE_Y + C.ROWS * C.CELL) == (30, 930, 37.5, 1012.5)
    assert C.COLS * C.ROWS == 156  # slots per team (was 60)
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
    assert not g.build("b", "barracks", x + 10, y + 10)  # one area per team: the teammate can't take the slot
    assert g.build("b", "barracks", x + C.CELL, y)


def test_march_time_bands():
    """Owner 2026-12-12: "it should take about 10 seconds for most monsters to walk all the way across": every unit
    6-15 s castle to castle, at least 7 of 10 in 8-12 s (the brief's table 2)."""
    t = {k: crossing(k) for k in C.UNITS}
    assert all(6 <= v <= 15 for v in t.values()), t
    assert sum(8 <= v <= 12 for v in t.values()) >= 7, t


@pytest.mark.parametrize("kind", [k for k in C.UNITS if "ground" in C.UNITS[k]["hits"]])
def test_a_lone_unit_crosses_in_its_table_time(kind):
    """Done means 3: a fresh unit walks from its castle to its first hit on the enemy castle in its march-table time
    (+-0.2 s; the Grunt in 8-12 s), nothing in the way. One unit, ~10 s of ticks."""
    for team in (0, 1):
        g = two_players()
        g.units = {1: unit(1, kind, team, C.CASTLE_X[team], C.CASTLE_Y, "a" if team == 0 else "b")}
        # the guns held: a lone unit now dies to a 120-dmg castle gun (balance fix round 1); this measures the march
        g.castle_cd = [1e9, 1e9]
        foe, t = 1 - team, 0.0
        while g.castle[foe] == C.CASTLE_HP and t < 20:
            g.step(1 / C.TICK)
            t += 1 / C.TICK
        assert abs(t - crossing(kind)) <= 0.2, (kind, team, t, crossing(kind))
        if kind == "footman":
            assert 8 <= t <= 12


def test_opposing_lanes_always_see_each_other():
    assert 2 * C.LANE < 200  # the minimum aggro
    assert all(max(200, s["range"] + 60) >= 200 for s in C.UNITS.values())


def test_strike_reach():
    g = two_players()
    assert not g.strike("a", C.CASTLE_X[0] + C.STRIKE_REACH + 1, C.CASTLE_Y)
    assert g.strike("a", C.CASTLE_X[0] + C.STRIKE_REACH, C.CASTLE_Y)


def test_recall_radius():
    """owner 2026-12-11 "under no circumstances can monsters in castle fight go backwards. ever": a unit out in the field
    never turns back for a raider at home, however close it is (RECALL_R only reaches units that still have the raider
    ahead of them)."""
    home = C.CASTLE_X[0]
    for out in (300, 900, 1100):
        g = two_players()
        g.units = {1: unit(1, "footman", 0, home + out, C.CASTLE_Y), 2: unit(2, "raider", 1, home + 200, C.CASTLE_Y - 100, "b")}
        g._index()
        assert g._find_target(g.units[1]) != ("u", 2), out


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


def full_map(seats=10, gold=10 ** 6):
    """Every slot of both areas built (312 buildings, every kind round, the team's players in turn)."""
    g = C.Game({"starting_gold": gold, "seats": seats}, random.Random(3))
    pids = [f"p{i}" for i in range(seats)]
    for p in pids:
        g.add_player(p, p)
    kinds = list(C.BUILDINGS)
    for t in (0, 1):
        team = [p for p in pids if g.players[p]["team"] == t]
        for i, (c, r) in enumerate((c, r) for r in range(C.ROWS) for c in range(C.COLS)):
            p = team[i % len(team)]
            g.players[p]["gold"] = gold
            assert g.build(p, kinds[i % len(kinds)], *C.cell_center(t, c, r))
    assert len(g.buildings) == 2 * C.COLS * C.ROWS == 312
    return g, pids


def test_tick_at_max_units_is_fast(monkeypatch):
    """U1: 400 units (40 of them Harpies at aggro 450) + 312 buildings: median of 20 ticks <= 20 ms in CI; the target
    is <= 3 ms on the dev Mac and <= 10 ms on a Pi 5 (the printed number goes into the plan's "Built")."""
    assert C.aggro(C.UNITS["wyrm"]) == 450  # step 3a's Harpy aggro (vs its team's enemy flier list)

    def battle():  # the same seeded battle each replay; each tick's cheapest replay counts (load spikes don't)
        rng = random.Random(7)
        g, pids = full_map()
        kinds = [k for k in C.UNITS if k != "wyrm"]
        units = {}
        for i in range(2 * C.UNIT_CAP):
            t = i % 2
            kind = "wyrm" if i < 40 else rng.choice(kinds)
            if i % 4 == 3 and not C.UNITS[kind].get("fly"):  # a quarter raids the enemy's build area
                x0 = C.zone_x0(1 - t)
                x, y = rng.uniform(x0, x0 + C.COLS * C.CELL), rng.uniform(C.ZONE_Y, C.ZONE_Y + C.ROWS * C.CELL)
            else:  # the rest clash in the middle
                x, y = C.W / 2 + (-1 if t == 0 else 1) * rng.uniform(0, 250), C.CASTLE_Y + rng.uniform(-C.LANE, C.LANE)
            uid = 10000 + i
            units[uid] = unit(uid, kind, t, x, y, pids[t])
            units[uid]["hp"] = units[uid]["max"] = 1e9  # nobody dies: every timed tick runs at the full 400
        g.units = units
        for b in g.buildings.values():  # nobody razes a building either
            b["hp"] = b["max"] = 1e12
        g.step(1 / C.TICK)  # every unit picks a target once (untimed)
        for u in g.units.values():  # steady state: retargets staggered over 0.5-0.8 s, as in play
            u["retarget"] = rng.uniform(0, 0.8)
            if C.UNITS[u["kind"]].get("shriek"):  # Harpies shriek at their random phase (step 3a), as spawned ones do
                u["shriek"] = rng.uniform(0, C.SHRIEK_CD)
        battles.append(g)
        return [cpu_ms(lambda: g.step(1 / C.TICK)) / 1000 for _ in range(20)]
    battles = []
    times = tickwise_min(battle)
    g = battles[-1]
    times.sort()
    med = (times[9] + times[10]) / 2
    print(f"castle tick at {len(g.units)} units + {len(g.buildings)} buildings: median {med * 1000:.2f} ms, "
          f"max {times[-1] * 1000:.2f} ms")
    assert len(g.units) >= 2 * C.UNIT_CAP and len(g.buildings) == 312
    assert med <= 0.020


# ---------------------------------------------------------------- grid snap and the slot index (U2)
def test_build_snaps_to_the_slot_centre_and_a_taken_slot_fails_for_free():
    g = two_players()
    for t, pid in ((0, "a"), (1, "b")):
        cx, cy = C.cell_center(t, 4, 7)
        gold = g.players[pid]["gold"]
        assert g.build(pid, "barracks", cx + 20, cy - 30)
        (b,) = [b for b in g.buildings.values() if b["owner"] == pid]
        assert (b["x"], b["y"]) == (cx, cy)
        assert g.slots[(t, 4, 7)] == b["id"]
        spent = gold - g.players[pid]["gold"]
        assert spent == C.BUILDINGS["barracks"]["cost"]
        gold = g.players[pid]["gold"]
        assert not g.build(pid, "stable", cx - 30, cy + 36)  # the same slot: fails, costs nothing
        assert g.players[pid]["gold"] == gold and len(g.slots) == len(g.buildings)
        assert g.build(pid, "stable", cx + 40, cy)  # the next slot over
        assert g.buildings[g.slots[(t, 5, 7)]]["x"] == cx + C.CELL
    # outside the area: rejected (in front of the West castle, above the area, the enemy's area)
    x0 = C.zone_x0(0)
    for x, y in ((x0 + C.COLS * C.CELL + 1, C.CASTLE_Y), (x0 + 10, C.ZONE_Y - 1), (x0 - 1, C.CASTLE_Y),
                 (C.zone_x0(1) + 10, C.CASTLE_Y), (x0 + 10, C.ZONE_Y + C.ROWS * C.CELL + 0.1)):
        assert not g.build("a", "barracks", x, y), (x, y)
    # the command path snaps too (a float position from the client)
    g.command("a", {"act": "build", "kind": "range", "x": x0 + 2.4 * C.CELL, "y": C.ZONE_Y + 0.9 * C.CELL})
    assert g.buildings[g.slots[(0, 2, 0)]]["x"] == C.cell_center(0, 2, 0)[0]


def test_slots_stay_in_sync_through_build_sell_and_raze():
    g = two_players()
    x0 = C.zone_x0(0)
    ids = []
    for c in range(4):
        assert g.build("a", "barracks", x0 + c * C.CELL + 5, C.ZONE_Y + 5)
        ids.append(max(g.buildings))

    def in_sync():
        assert len(g.slots) == len(g.buildings)
        for slot, bid in g.slots.items():
            assert g.buildings[bid]["slot"] == slot
            assert C.slot_at(slot[0], g.buildings[bid]["x"], g.buildings[bid]["y"]) == slot[1:]

    in_sync()
    g.sell("a", ids[1])
    in_sync()
    assert (0, 1, 0) not in g.slots and not g.occupied(0, x0 + C.CELL + 30, C.ZONE_Y + 30)
    assert g.build("a", "kennel", x0 + C.CELL + 30, C.ZONE_Y + 30)  # the slot is free again
    in_sync()
    # raze: an enemy unit knocks one down
    raider = unit(99, "knight", 1, g.buildings[ids[2]]["x"] + 40, g.buildings[ids[2]]["y"], "b")
    g.units = {99: raider}
    g.buildings[ids[2]]["hp"] = 1
    raider["tgt"] = ("b", ids[2])
    g._attack(raider, C.UNITS["knight"], g._target_pos(raider["tgt"]))
    assert ids[2] not in g.buildings
    in_sync()
    assert (0, 2, 0) not in g.slots
    # the running counters follow (income, tower count)
    assert g.income("a") == C.BASE_INCOME + sum(C.BUILDINGS[b["kind"]]["income"] for b in g.buildings.values())
    assert g.build("a", "tower", x0 + 5, C.ZONE_Y + C.CELL + 5) and g.price("a", "tower") == 200
    g.sell("a", max(g.buildings))
    assert g.price("a", "tower") == 150
    in_sync()


def test_bot_lattice_is_the_156_slot_centres():
    g = two_players()
    for t in (0, 1):
        spots = list(g.lattice(t, True))
        assert len(spots) == len(set(spots)) == 156
        assert {C.slot_at(t, x, y) for x, y in spots} == {(c, r) for c in range(C.COLS) for r in range(C.ROWS)}
        assert all((x, y) == C.cell_center(t, *C.slot_at(t, x, y)) for x, y in spots)


def test_a_bot_fills_all_156_slots():
    g = two_players()
    g.bots.add("a")
    for _ in range(2000):
        if len(g.slots) >= 156:
            break
        g.players["a"]["gold"] = 10 ** 6
        g.ai_t["a"] = 0
        g._bot("a", 0)
    assert len(g.slots) == len(g.buildings) == 156
    assert g.bot_spot(0, "barracks") is None and g.bot_spot(0, "tower") is None


# ---------------------------------------------------------------- local building search (U3a)
def brute_target(g, u):
    """The old full scan (towers covering it first, then the nearest structure within aggro, then the castle), only
    over structures not behind it (owner 2026-12-11: units never go backwards)."""
    spec = C.UNITS[u["kind"]]
    best, bd = None, C.aggro(spec)
    ahead = [b for b in g.buildings.values() if C.not_behind(u["team"], u["x"], b["x"], C.CELL / 2)]
    covering = [(C.dist(u["x"], u["y"], b["x"], b["y"]), b["id"]) for b in ahead
                if b["team"] != u["team"] and b["kind"] == "tower"
                and C.dist(u["x"], u["y"], b["x"], b["y"]) <= C.TOWER["range"] + C.TOWER_NOTICE]
    if covering:
        return ("b", min(covering)[1])
    for b in ahead:
        if b["team"] != u["team"]:
            d = C.dist(u["x"], u["y"], b["x"], b["y"]) - C.CELL / 2
            if d < bd:
                best, bd = ("b", b["id"]), d
    ex = C.CASTLE_X[1 - u["team"]]
    if C.dist(u["x"], u["y"], ex, C.CASTLE_Y) - C.CASTLE_R < bd and C.not_behind(u["team"], u["x"], ex, C.CASTLE_R):
        best = ("c", 1 - u["team"])
    return best


def test_find_target_checks_at_most_30_buildings_with_312_on_the_map():
    g, pids = full_map()
    rng = random.Random(5)
    worst = 0
    spots = []
    for t in (0, 1):  # inside the enemy area, at its edges and corners, in front of it, mid-map
        x0 = C.zone_x0(1 - t)
        for _ in range(150):
            spots.append((t, rng.uniform(x0 - 300, x0 + C.COLS * C.CELL + 300), rng.uniform(20, C.H - 20)))
        spots += [(t, C.W / 2, C.CASTLE_Y), (t, x0, C.ZONE_Y), (t, x0 + C.COLS * C.CELL, C.ZONE_Y + C.ROWS * C.CELL)]
    for t, x, y in spots:
        for kind in ("footman", "catapult", "bowman"):
            g.units = {1: unit(1, kind, t, x, y, pids[t])}
            g._index()
            g.bchecks = 0
            got = g._find_target(g.units[1])
            worst = max(worst, g.bchecks)
            exp = brute_target(g, g.units[1])
            if got != exp:  # only an exact tie in distance may pick another building
                assert got[0] == exp[0] == "b"
                pos = lambda r: g._target_pos(r)  # noqa: E731
                assert abs(C.dist(x, y, *pos(got)[:2]) - C.dist(x, y, *pos(exp)[:2])) < 1e-9
    print(f"_find_target: at most {worst} buildings checked with {len(g.buildings)} on the map")
    assert worst <= 30


def test_find_target_still_finds_buildings_placed_anywhere():
    # interaction tests (and any future path) may place a building off the slots: the per-tick index has it
    g = two_players()
    bid = g._id()
    g.buildings[bid] = {"id": bid, "kind": "barracks", "team": 1, "owner": "b", "x": 2000.0, "y": C.CASTLE_Y,
                        "hp": 500, "max": 500, "spawn": 9, "cd": 0.0, "paid": 100}
    g.units = {1: unit(1, "footman", 0, 1850, C.CASTLE_Y + 40)}
    g._index()
    assert g._find_target(g.units[1]) == ("b", bid)
    del g.buildings[bid]  # sold this tick: never targeted from the stale index
    assert g._find_target(g.units[1]) is None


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
    g2.t = g2.time_limit
    g2.step(1 / C.TICK)
    assert g2.match_log()["win"] == "draw" and g2.result == C.DRAW


# ---------------------------------------------------------------- the Gargoyle (brief "Gargoyle replaces the Frost Dragon")
def test_gargoyle_and_spire_stats():
    g = C.UNITS["wyrm"]
    assert g["name"] == "Harpy"
    assert (g["hp"], g["dmg"], g["cd"], g["range"], g["speed"], g["atk"], g["armor"]) == (420, 20, 1.2, 30, 95, "normal", "medium")
    assert (g["vs_air"], g["splash"], g["bounty"]) == (1.3, 0, 10)
    assert g["fly"] and g["hits"] == ("air",) and g["range"] <= C.MELEE
    d = C.UNITS["drake"]  # the Fire Dragon stays (brief "Roster": land only, 560 hp, 28 / 2.0 s)
    assert (d["name"], d["hp"], d["dmg"], d["cd"], d["range"], d["speed"], d["splash"], d["hits"]) == \
        ("Fire Dragon", 560, 28, 2.0, 120, 70, 70, ("ground",))
    s = C.BUILDINGS["aerie"]
    assert (s["label"], s["unit"], s["cost"], s["every"], s["hp"], s["income"]) == ("Harpy Eyrie", "wyrm", 160, 18, 500, 3)
    assert not any("Frost" in u["name"] for u in C.UNITS.values())
    assert not any("Frost" in b["label"] for b in C.BUILDINGS.values())


def test_gargoyle_march_band():
    assert round(crossing("wyrm"), 1) == 8.5  # the brief's table 2 (the Harpy never hits the castle: formula only)


def run_units(g, seconds, each=None):
    for _ in range(int(seconds * C.TICK)):
        g._index()
        g._units(1 / C.TICK)
        if each:
            each(g)


def test_gargoyle_never_targets_ground_units_buildings_or_the_castle():
    g = two_players()
    gx = C.CASTLE_X[1] - 150  # at the enemy gate, in reach of everything
    g.units = {1: unit(1, "wyrm", 0, gx, C.CASTLE_Y)}
    for i, kind in enumerate(("footman", "archer", "knight", "wizard", "catapult", "raider"), start=2):
        g.units[i] = unit(i, kind, 1, gx + 5 * i, C.CASTLE_Y + 3 * i, "b")
        g.units[i]["cd"] = g.units[i]["retarget"] = 1e9  # they stand still and never strike back
    assert g.build("b", "barracks", C.zone_x0(1) + C.FOOT, C.CASTLE_Y)
    for kind in C.UNITS:
        if not C.UNITS[kind].get("fly"):
            assert not C.can_hit(C.UNITS["wyrm"], kind), kind
    assert C.can_hit(C.UNITS["wyrm"], "drake") and C.can_hit(C.UNITS["wyrm"], "wyrm")
    g._index()
    assert g._find_target(g.units[1]) is None
    castle, bhp = g.castle[1], [b["hp"] for b in g.buildings.values()]
    hp = {i: u["hp"] for i, u in g.units.items()}
    g.fx.clear()

    def no_target(g):
        g.units[1]["retarget"] = 0  # re-picks every tick
        assert g.units[1]["tgt"] is None

    run_units(g, 2, no_target)
    assert g.castle[1] == castle and [b["hp"] for b in g.buildings.values()] == bhp
    assert all(g.units[i]["hp"] == hp[i] for i in range(2, 8))
    assert not any(e["k"] in ("swing", "shot") for e in g.fx)


def test_gargoyle_beats_a_fire_dragon_1v1(monkeypatch):
    # brief "Roster" test 6: the dragon hits land only, so the gargoyle takes no damage; dragon dead in 17-21 s.
    # The dragon is held where it is (as at a front): it ignores the Harpy and would fly on past it, and a Harpy never
    # turns back to chase (owner 2026-12-11: units never go backwards)
    monkeypatch.setitem(C.UNITS["drake"], "speed", 0)
    monkeypatch.setitem(C.MARCH, "drake", 0)
    g = two_players()
    mid = C.W / 2
    g.units = {1: unit(1, "wyrm", 0, mid - 75, C.CASTLE_Y), 2: unit(2, "drake", 1, mid + 75, C.CASTLE_Y, "b")}
    t, dt = 0.0, 1 / C.TICK
    g.fx.clear()
    while 2 in g.units and t < 40:
        g._index()
        g._units(dt)
        t += dt
    assert 2 not in g.units and 1 in g.units
    left = g.units[1]["hp"]
    print(f"gargoyle beats the dragon in {t:.1f} s with {left:.0f} hp")
    assert left == C.UNITS["wyrm"]["hp"], left
    assert 16.5 <= t <= 21, t  # 16.5, not 17: the held dragon is reached a moment sooner
    assert any(e["k"] == "swing" for e in g.fx)  # claws: no projectile
    assert not any(e["k"] == "shot" and e.get("a") == "frost" for e in g.fx)


def test_gargoyle_escorts_behind_the_front_and_keeps_out_of_the_enemy_castle(monkeypatch):
    assert C.KEEP_OUT == C.DEFEND_R + 100 == 620
    for team, ahead in ((0, 1), (1, -1)):
        owner = "a" if team == 0 else "b"
        g = two_players()
        front = C.W / 2 - ahead * 200
        g.units = {1: unit(1, "wyrm", team, front - ahead * 400, C.CASTLE_Y, owner),
                   2: unit(2, "footman", team, front, C.CASTLE_Y, owner),
                   3: unit(3, "footman", team, front - ahead * 300, C.CASTLE_Y, owner)}
        # plan "Feedback 2026-12-12" step 2 (brief item 7): it marches until within brake (200) of its spot, then
        # walks; behind a marching front it trails at ESCORT_BEHIND + 200 + one of the front's march steps
        run_units(g, 2)
        gap = (g.units[2]["x"] - g.units[1]["x"]) * ahead
        assert C.ESCORT_BEHIND + 200 <= gap <= C.ESCORT_BEHIND + 200 + C.MARCH["footman"] / C.TICK + 1, (team, gap)
        with monkeypatch.context() as m:  # the front stops (a fight): it closes to ESCORT_BEHIND behind it
            m.setitem(C.UNITS["footman"], "speed", 0)
            m.setitem(C.MARCH, "footman", 0)
            run_units(g, 5)
        gap = (g.units[2]["x"] - g.units[1]["x"]) * ahead
        assert 60 <= gap <= 120, (team, gap)

        g = two_players()  # the front deep in enemy land: it stops short of their castle
        enemy = C.CASTLE_X[1 - team]
        g.units = {1: unit(1, "wyrm", team, enemy - ahead * 1200, C.CASTLE_Y, owner),
                   2: unit(2, "footman", team, enemy - ahead * 300, C.CASTLE_Y, owner)}

        def keeps_out(g):
            assert (enemy - g.units[1]["x"]) * ahead >= C.KEEP_OUT - 1e-6

        run_units(g, 10, keeps_out)
        assert abs(g.units[1]["x"] - (enemy - ahead * C.KEEP_OUT)) < 1

        g = two_players()  # no ground units: it hovers in front of its own castle (coming from behind it)
        g.units = {1: unit(1, "wyrm", team, C.CASTLE_X[team] - ahead * 200, C.CASTLE_Y, owner)}
        run_units(g, 25)
        assert abs(g.units[1]["x"] - (C.CASTLE_X[team] + ahead * 150)) < 1

        g = two_players()  # out in the field with no ground units: it waits there, it never flies back
        g.units = {1: unit(1, "wyrm", team, C.W / 2, C.CASTLE_Y, owner)}
        run_units(g, 25)
        assert abs(g.units[1]["x"] - C.W / 2) < 1
