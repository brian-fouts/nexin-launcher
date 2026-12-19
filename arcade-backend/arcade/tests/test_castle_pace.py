"""Castle Squabble: one pace, the normal map, the whole area behind the castle (plan "Feedback 2026-12-19" step 2; brief
"Step 1 brief: numbers"; CTO CQ1, CQ3, CQ4). Owner (aafd4caa): "the movement speed is constant. period. no exceptions.
the normal walking pace is the ONLY pace". Single interactions, each a few seconds of ticks, and one seeded bot match
for the pace check (CQ1); no tuning loops."""
import json
import math
import pathlib
import random
import re

import pytest

from arcade.tests.castle_seats import seat_bots
from arcade.games import castle as C
from arcade.tests.test_castle_bigmap import full_map
from arcade.tests.test_castle_roster import game as roster_game, tick, tower_at, unit
from arcade.tests.test_castle_snapshot import STEADY, size
from arcade.tests.timing import cpu_ms, tickwise_min

DT = 1 / C.TICK
MID = C.W / 2
EPS = 1e-6


@pytest.fixture
def fixed_damage(monkeypatch):
    monkeypatch.setattr(C, "DMG_SPREAD", 0.0)


def stand(u):
    """A unit that never moves or strikes (a post to walk at): `post` is honoured by game() below."""
    u["cd"] = u["retarget"] = 1e9
    u["hp"] = u["max"] = 1e9
    u["post"] = True
    return u


def game():
    """roster's game(), where a unit marked `post` never moves."""
    g = roster_game()
    units = g._units

    def moving(dt):
        posts = {u["id"]: (u["x"], u["y"]) for u in g.units.values() if u.get("post")}
        units(dt)
        for i, (x, y) in posts.items():
            if i in g.units:
                g.units[i]["x"], g.units[i]["y"] = x, y
    g._units = moving
    return g


def moves(g):
    """One tick of units; each surviving unit's 2D displacement (id -> (step, unit))."""
    before = {i: (u["x"], u["y"]) for i, u in g.units.items()}
    tick(g, buildings=False)
    return {i: (math.dist(xy, (g.units[i]["x"], g.units[i]["y"])), g.units[i]) for i, xy in before.items() if i in g.units}


# ---------------------------------------------------------------- CQ1: no march code left
def test_no_march_code_left_in_castle_or_its_tests():
    """CQ1 / Done means 1: the march table, its maximum and the brake helper are gone (0 hits in castle.py and the castle
    tests; the names are spelled in pieces here so this file does not match itself)."""
    pat = re.compile(r"\b" + "MAR" + r"CH\b|MAX_" + "MAR" + "CH|" + r"\bbra" + r"ke\(")
    here = pathlib.Path(__file__).parent
    files = [pathlib.Path(C.__file__)] + sorted(here.glob("test_castle*.py"))
    hits = [f"{f.name}:{n}" for f in files for n, line in enumerate(f.read_text().splitlines(), 1) if pat.search(line)]
    assert hits == []
    for name in ("MAR" + "CH", "MAX_" + "MAR" + "CH", "bra" + "ke"):
        assert not hasattr(C, name), name
    assert "march" not in json.loads(json.dumps(roster_game().static()))


def test_castle_comments_state_the_current_build_area():
    """CTO nit (2026-12-19 review): castle.py's comments give the build area as COLS x ROWS (13 x 14), not the old
    12 x 13 (spelled in pieces so this file does not match itself)."""
    src = pathlib.Path(C.__file__).read_text()
    assert ("12 x " + "13 slots") not in src and ("12 x " + "13 cells") not in src
    assert f"{C.COLS} x {C.ROWS} slots" in src and f"{C.COLS} x {C.ROWS} cells" in src


# ---------------------------------------------------------------- one pace: free units walk exactly speed x dt
@pytest.mark.parametrize("kind", [k for k in C.UNITS if C.hits_structures(C.UNITS[k])])
def test_a_free_unit_walks_exactly_its_speed_every_tick(kind):
    """Nothing near: every tick's step is speed x dt (+-1%), both teams (the Harpy escorts: its own test below)."""
    for team in (0, 1):
        g = game()
        u = unit(1, kind, team, C.CASTLE_X[team] + C.fwd(team) * 100, C.CASTLE_Y)
        g.units = {1: u}
        for _ in range(2 * C.TICK):
            step, _ = moves(g)[1]
            assert step == pytest.approx(C.UNITS[kind]["speed"] * DT, rel=0.01), (kind, team, step)


def test_a_crowd_pushing_each_other_never_outpaces_its_speed():
    """The friends' push bends the direction only (brief item 1, renormalised to length 1): a clump of 12 Grunts
    stacked a few units apart, no enemy near: no step is longer than speed x dt, and once the push has spread them
    (2 s) each walks at its speed again (a forward-leaning push no longer shortens the step)."""
    for team in (0, 1):
        g = game()
        x0 = C.CASTLE_X[team] + C.fwd(team) * 400
        g.units = {i: unit(i, "footman", team, x0 + (i % 4) * 3 * C.fwd(team), C.CASTLE_Y + (i // 4) * 4 - 4)
                   for i in range(1, 13)}
        full = C.UNITS["footman"]["speed"] * DT
        steps = []
        for _ in range(4 * C.TICK):
            steps.append([step for step, _ in moves(g).values()])
            assert max(steps[-1]) <= full + EPS, team
        late = sorted(s for row in steps[2 * C.TICK:] for s in row)
        assert late[len(late) // 2] == pytest.approx(full, rel=0.01), team


def test_shriek_slows_attacks_only_not_the_step():
    """CQ1: a shrieked unit's step == an unshrieked one's."""
    steps = []
    for slowed in (False, True):
        g = game()
        u = unit(1, "knight", 0, 1500, C.CASTLE_Y)
        if slowed:
            u["slow"] = 1e9
        g.units = {1: u}
        steps.append([moves(g)[1][0] for _ in range(10)])
    assert steps[0] == steps[1]


# ---------------------------------------------------------------- CQ1: never faster than speed x dt, in every state
def check_pace(g, ticks, seen):
    """Run `ticks`; every unit present before and after a tick moved <= its speed x dt (spawn ticks excluded: a new unit
    has no 'before'). `seen` counts the states checked."""
    for _ in range(ticks):
        if g.result:
            return
        before = {i: (u["x"], u["y"]) for i, u in g.units.items()}
        g.step(DT)
        for i, xy in before.items():
            u = g.units.get(i)
            if u is None:
                continue
            d = math.dist(xy, (u["x"], u["y"]))
            assert d <= C.UNITS[u["kind"]]["speed"] * DT + EPS, (u["kind"], d, g.t)
            if d > 0:
                seen["moved"] += 1
            if u.get("fight"):
                seen["fight"] += 1
            if u["tgt"] is None and not C.hits_structures(C.UNITS[u["kind"]]):
                seen["escort"] += 1
            if abs(u["x"] - C.CASTLE_X[u["team"]]) < C.RECALL_R and g.threats[u["team"]]:
                seen["recall"] += 1


def test_cq1_a_seeded_5v5_bot_match_never_moves_a_unit_faster_than_its_speed():
    """CQ1: a seeded 5v5 bot match, 3 min: pushes, Harpy escorts, recalls, held archers, fights. Every unit, every
    tick: displacement <= speed x dt + 1e-6."""
    g = seat_bots(C.Game({"starting_gold": 2000, "time_limit": 20}, random.Random(11)), 5, 5)
    assert len(g.bots) == 10
    seen = {"moved": 0, "fight": 0, "escort": 0, "recall": 0}
    check_pace(g, 3 * 60 * C.TICK, seen)
    print(seen)
    assert seen["moved"] > 10000 and seen["fight"] > 100 and seen["recall"] > 0, seen


def test_cq1_harpy_escort_and_recall_never_speed_up():
    """CQ1, explicit: a Harpy escorting its army (no flier to fight) and a defender recalled to a gate threat step
    <= speed x dt every tick."""
    g = game()
    g.units = {1: unit(1, "wyrm", 0, C.CASTLE_X[0] + 200, C.CASTLE_Y),
               2: unit(2, "footman", 0, 2200, C.CASTLE_Y),
               3: stand(unit(3, "raider", 1, C.CASTLE_X[0] + 300, C.CASTLE_Y)),
               4: unit(4, "footman", 0, C.CASTLE_X[0] - 400, C.CASTLE_Y + 40)}  # spawned behind the castle
    escorted = recalled = 0
    for _ in range(6 * C.TICK):
        for i, (step, u) in moves(g).items():
            assert step <= C.UNITS[u["kind"]]["speed"] * DT + EPS, (i, step)
            escorted += i == 1 and step > 0
            recalled += i == 4 and u["tgt"] == ("u", 3) and step > 0
    assert escorted > 10 and recalled > 10


# ---------------------------------------------------------------- contact, braking gone, the hold-back line
@pytest.mark.parametrize("seed", range(10))
def test_opposing_fastest_walkers_on_the_outer_lanes_always_meet(seed):
    """Two Goblin Raiders on +LANE and -LANE walking at each other: both target the other before either passes, and
    they fight."""
    rng = random.Random(seed)
    g = game()
    x = MID + rng.uniform(-300, 300)
    a = unit(1, "raider", 0, x - 400 - rng.uniform(0, 90), C.CASTLE_Y + C.LANE)
    b = unit(2, "raider", 1, x + 400 + rng.uniform(0, 90), C.CASTLE_Y - C.LANE)
    a["lane"], b["lane"] = C.LANE, -C.LANE
    g.units = {1: a, 2: b}
    fought = False
    for _ in range(8 * C.TICK):
        tick(g, buildings=False)
        if 1 not in g.units or 2 not in g.units:
            break
        if a["x"] > b["x"] + C.behind_reach(C.UNITS["raider"]):
            assert a["tgt"] == ("u", 2) and b["tgt"] == ("u", 1), seed
        fought = fought or a.get("fight") or b.get("fight")
    assert fought, seed


def test_a_walker_with_nothing_near_makes_no_target_lookups():
    """M1: a lone Grunt mid-map (enemy far, no threat at home) runs no `_find_target` in 20 ticks."""
    g = game()
    g.units = {1: unit(1, "footman", 0, 1600, C.CASTLE_Y), 2: stand(unit(2, "footman", 1, 3800, C.CASTLE_Y))}
    x0 = g.units[1]["x"]
    g.lookups = 0
    for _ in range(20):
        tick(g, buildings=False)
    assert g.lookups == 0
    assert g.units[1]["x"] - x0 == pytest.approx(20 * C.UNITS["footman"]["speed"] * DT)


def test_the_contact_gate_opens_for_everything_a_unit_could_target():
    g = game()
    u = unit(1, "footman", 0, MID, C.CASTLE_Y)
    g.units = {1: u}
    g._index()
    assert not g._contact(u, C.UNITS["footman"], DT)
    reach = C.aggro(C.UNITS["footman"])
    g.units[2] = unit(2, "footman", 1, MID + reach, C.CASTLE_Y)
    g._index()
    assert g._contact(u, C.UNITS["footman"], DT)
    g.units[2] = unit(2, "drake", 1, MID + 50, C.CASTLE_Y)  # a flier: a Grunt can't hit it
    g._index()
    assert not g._contact(u, C.UNITS["footman"], DT)
    assert g._contact(unit(3, "bowman", 0, MID, C.CASTLE_Y), C.UNITS["bowman"], DT)
    del g.units[2]
    tower_at(g, "b", MID + C.TOWER["range"] + C.TOWER_NOTICE, C.CASTLE_Y)
    g._index()
    assert g._contact(u, C.UNITS["footman"], DT)
    near_castle = unit(4, "footman", 0, C.CASTLE_X[1] - C.CASTLE_R - reach, C.CASTLE_Y)
    assert g._contact(near_castle, C.UNITS["footman"], DT)
    u["lock"] = ("c", 1)
    assert g._contact(u, C.UNITS["footman"], DT)


@pytest.mark.parametrize("kind", ["raider", "footman", "knight", "troll", "archer", "bowman", "wizard"])
def test_a_walker_stops_for_a_standing_grunt_never_inside_its_own_range(kind):
    for team in (0, 1):
        g = game()
        ahead = C.fwd(team)
        post = stand(unit(2, "footman", 1 - team, MID + ahead * 300, C.CASTLE_Y))
        u = unit(1, kind, team, MID - ahead * 300, C.CASTLE_Y)
        u["hp"] = u["max"] = 1e9
        g.units = {1: u, 2: post}
        fought = 0
        for _ in range(12 * C.TICK):
            tick(g, buildings=False)
            d = math.dist((u["x"], u["y"]), (post["x"], post["y"])) - C.UNIT_R
            assert d >= C.UNITS[kind]["range"] - 1, (kind, team, d)
            fought += bool(u.get("fight"))
        assert u["tgt"] == ("u", 2) and fought > C.TICK, (kind, team)


def test_a_ranged_unit_never_passes_the_hold_back_line():
    for team in (0, 1):
        ahead = C.fwd(team)
        g = game()
        front = stand(unit(1, "footman", team, MID, C.CASTLE_Y))
        archer = unit(2, "bowman", team, MID - ahead * 280, C.CASTLE_Y)  # within HOLD_REACH behind: held
        g.units = {1: front, 2: archer}
        line = MID - ahead * C.HOLD_BACK
        for _ in range(5 * C.TICK):
            tick(g, buildings=False)
            assert (line - archer["x"]) * ahead >= -EPS, (team, archer["x"])
        assert abs(archer["x"] - line) < 1, team


def test_a_walker_attacks_a_tower_from_its_range():
    """A Grunt walking at an enemy Arrow Tower targets it and attacks it from its range (never closer than range - 1
    to its edge), at its speed all the way."""
    for team in (0, 1):
        ahead = C.fwd(team)
        g = game()
        tx = MID + ahead * 300
        bid = tower_at(g, "b" if team == 0 else "a", tx, C.CASTLE_Y)
        g.buildings[bid]["hp"] = g.buildings[bid]["max"] = 1e12
        u = unit(1, "footman", team, MID - ahead * 300, C.CASTLE_Y)
        u["hp"] = u["max"] = 1e9
        g.units = {1: u}
        for _ in range(12 * C.TICK):
            x0, y0 = u["x"], u["y"]
            tick(g)
            assert math.dist((x0, y0), (u["x"], u["y"])) <= C.UNITS["footman"]["speed"] * DT + EPS
            assert math.dist((u["x"], u["y"]), (tx, C.CASTLE_Y)) - C.FOOT >= C.UNITS["footman"]["range"] - 1, team
        assert u["tgt"] == ("b", bid) and u.get("fight"), team


def shots_on_approach(kind, start):
    g = game()
    tx = MID
    bid = tower_at(g, "b", tx, C.CASTLE_Y)
    g.buildings[bid]["hp"] = g.buildings[bid]["max"] = 1e12
    u = unit(1, kind, 0, tx - start, C.CASTLE_Y)
    u["hp"] = u["max"] = 1e9
    g.units = {1: u}
    g.fx.clear()
    for _ in range(30 * C.TICK):
        tick(g)
        if u.get("fight"):
            break
    return sum(1 for e in g.fx if e["k"] == "shot" and e["x"] == tx)


@pytest.mark.parametrize("kind, shots", [("footman", 4), ("raider", 2)])
def test_tower_free_shots_on_a_walker(fixed_damage, kind, shots):
    """From the notice ring to its range a unit walks: Grunt ~4 free shots, Raider ~2 (unchanged from W 5050 before
    the march); walking in from far away gives the same."""
    ring = C.TOWER["range"] + C.TOWER_NOTICE
    far, near = shots_on_approach(kind, 1200), shots_on_approach(kind, ring)
    assert far == near, (kind, far, near)
    assert abs(far - shots) <= 1, (kind, far)


# ---------------------------------------------------------------- the home edge at walking pace (brief item 5)
def test_a_defender_reaches_a_gate_threat_long_before_an_attacker_reaches_that_gate():
    """Brief item 5: Grunt defender ~12.7 s to a gate threat, attacker ~55 s to the gate."""
    spawn = C.spawn_x(0, C.zone_x0(0) + C.COLS * C.CELL / 2)
    g = game()
    threat = stand(unit(2, "raider", 1, C.CASTLE_X[0] + 300, C.CASTLE_Y))
    d = unit(1, "footman", 0, spawn, C.CASTLE_Y)
    g.units = {1: d, 2: threat}
    l_def = None
    for k in range(30 * C.TICK):
        tick(g, buildings=False)
        if d.get("fight"):
            l_def = (k + 1) * DT
            break
    g = game()
    a = unit(1, "footman", 1, C.W - spawn, C.CASTLE_Y)
    g.units = {1: a}
    l_att = None
    for k in range(80 * C.TICK):
        tick(g, buildings=False)
        if a["x"] <= C.CASTLE_X[0] + 300:
            l_att = (k + 1) * DT
            break
    print(f"L_def {l_def} s, L_att {l_att} s")
    assert l_def is not None and l_att is not None
    assert 10 < l_def < 15 and 50 < l_att < 60


# ---------------------------------------------------------------- the map (brief item 2)
CROSS = {"raider": 25.4, "wyrm": 30.7, "knight": 31.7, "archer": 34.4, "drake": 41.7, "footman": 47.1, "troll": 47.1,
         "bowman": 48.7, "wizard": 50.3, "catapult": 64.9}


def test_the_normal_map():
    """86cdb030 / 2723296f: W 5050, castles at 1005 / 4045 (constants), ~2 screens; the crossing table from the
    constants (castle edge to castle edge at walking pace)."""
    assert (C.W, C.H) == (5050, 1050)
    assert C.CASTLE_X == (1005, 4045)
    assert C.CASTLE_X[1] - C.CASTLE_X[0] == 3040
    assert C.W / C.SCREEN_W == pytest.approx(2.06, abs=0.01)
    for k, t in CROSS.items():
        assert (C.CASTLE_X[1] - C.CASTLE_X[0] - 2 * C.CASTLE_R) / C.UNITS[k]["speed"] == pytest.approx(t, abs=0.05), k
    assert C.CASTLE_HP == 4000
    assert C.MAX_SPEED == 115
    st = roster_game().static()
    assert {k: v["speed"] for k, v in st["units"].items()} == {k: v["speed"] for k, v in C.UNITS.items()}


# ---------------------------------------------------------------- the build area (brief item 3, CQ4)
def test_build_area_is_everything_behind_the_castle():
    assert (C.COLS, C.ROWS, C.ZONE_Y) == (13, 14, 0)
    assert (C.zone_x0(0), C.zone_x0(1)) == (0, 4075)
    assert C.zone_x0(0) + C.COLS * C.CELL == 975 and C.zone_x0(1) + C.COLS * C.CELL == C.W
    assert C.ROWS * C.CELL == C.H
    assert C.SLOTS_PER_TEAM == 180


@pytest.mark.parametrize("team", [0, 1])
def test_corners_and_castle_side_columns_build_the_castle_cells_do_not(team):
    """CQ4: the four corners and every slot of the two castle-side columns but the castle's own cells; those refused
    by slot_at, in_zone and build."""
    mirror = (lambda c: c) if team == 0 else (lambda c: C.COLS - 1 - c)
    castle = {(mirror(12), 6), (mirror(12), 7)}
    assert {(c, r) for c in range(C.COLS) for r in range(C.ROWS) if C.castle_cell(team, c, r)} == castle
    for c, r in [(0, 0), (12, 0), (0, 13), (12, 13)]:
        x, y = C.cell_center(team, mirror(c), r)
        assert C.slot_at(team, x, y) == (mirror(c), r) and C.in_zone(team, x, y), (team, c, r)
    for c in (11, 12):
        for r in range(C.ROWS):
            x, y = C.cell_center(team, mirror(c), r)
            ok = (mirror(c), r) not in castle
            assert (C.slot_at(team, x, y) is not None) == ok and C.in_zone(team, x, y) == ok, (team, c, r)
    g = roster_game()
    pid = "a" if team == 0 else "b"
    for c, r in castle:
        assert not g.build(pid, "barracks", *C.cell_center(team, c, r))
    built = sum(g.build(pid, "barracks", *C.cell_center(team, c, r)) for c in range(C.COLS) for r in range(C.ROWS))
    assert built == C.SLOTS_PER_TEAM == len(g.slots)


def test_the_bot_lattice_is_every_buildable_slot():
    """CQ4: the bots' candidate spots read the same constants: the 180 slots, no castle cell."""
    g = roster_game()
    for team in (0, 1):
        spots = list(g.lattice(team, from_back=True))
        assert len(spots) == len(set(spots)) == C.SLOTS_PER_TEAM
        assert all(C.slot_at(team, x, y) is not None for x, y in spots)
        back = spots[0][0]
        assert back == C.zone_x0(team) + C.FOOT if team == 0 else back == C.zone_x0(team) + C.COLS * C.CELL - C.FOOT


# ---------------------------------------------------------------- CQ3: the bench at W 5050, 200 units a side
def spread_battle(seed=7):
    """Both build areas full (360 buildings) and both teams at UNIT_CAP (400 units, 40 Harpies) spread along the whole
    lane; nobody dies."""
    rng = random.Random(seed)
    g, pids = full_map()
    kinds = [k for k in C.UNITS if k != "wyrm"]
    for i in range(2 * C.UNIT_CAP):
        t = i % 2
        uid = 10000 + i
        u = unit(uid, "wyrm" if i < 40 else rng.choice(kinds), t, rng.uniform(10, C.W - 10),
                 C.CASTLE_Y + rng.uniform(-C.LANE, C.LANE), pids[t])
        u["hp"] = u["max"] = 1e9
        g.units[uid] = u
    for b in g.buildings.values():
        b["hp"] = b["max"] = 1e12
    g.nid = 10000 + 2 * C.UNIT_CAP
    return g, pids, rng


def test_cq3_tick_with_both_teams_at_the_unit_cap_is_fast():
    """CQ3: W 5050, both teams at UNIT_CAP 200 over the lane, both areas full: median of 20 ticks <= 20 ms in CI
    (target <= 10 ms on the Mac; the printed number goes into the plan's "Built")."""
    def battle():
        g, _, rng = spread_battle()
        g.step(DT)
        for u in g.units.values():
            u["retarget"] = rng.uniform(0, 0.8)
            if C.UNITS[u["kind"]].get("shriek"):
                u["shriek"] = rng.uniform(0, C.SHRIEK_CD)
        battles.append(g)
        return [cpu_ms(lambda: g.step(DT)) / 1000 for _ in range(20)]
    battles = []
    times = tickwise_min(battle)
    g = battles[-1]
    times.sort()
    med = (times[9] + times[10]) / 2
    print(f"castle tick, 200 units a side on W {C.W}, {len(g.buildings)} buildings: median {med * 1000:.2f} ms, "
          f"max {times[-1] * 1000:.2f} ms")
    assert sum(1 for u in g.units.values() if u["team"] == 0) >= C.UNIT_CAP
    assert sum(1 for u in g.units.values() if u["team"] == 1) >= C.UNIT_CAP
    assert med <= 0.020


def test_snapshot_with_both_armies_spread_is_at_most_10_kb():
    g, pids, _ = spread_battle()
    for u in g.units.values():
        u["fight"] = True
    for p in pids + [None]:
        full = g.view(p)
        steady = g.view(p, full["bv"])
        assert size(steady) <= STEADY
        assert set(steady) <= {"w", "h", "vw", "cell", "cols", "rows", "zy", "zx", "cx", "cyy", "cr", "castle", "cmax",
                               "t", "tl", "income_in", "bv", "u", "strikes", "board", "me", "bh"}


def test_matchlog_records_both_castles_at_10_minutes():
    g = game()
    g.castle = [3000.4, 2200.0]
    g.t = C.CASTLE10_T - DT / 2
    assert g.match_log()["castle10"] is None
    g.step(DT)
    g.castle = [1.0, 1.0]
    g.step(DT)
    assert g.match_log()["castle10"] == [3000, 2200]
