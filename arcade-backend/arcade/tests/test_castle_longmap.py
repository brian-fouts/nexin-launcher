"""Castle Squabble on the long map (plan "Feedback 2026-12-12: a map five screens long, crossed in ~10 s", step 2; brief
"Step 1 brief: march numbers" rule 1; docs/tech/castle-squabble.md M1-M4). Single interactions, each a few seconds of
ticks at most; no simulation loops."""
import json
import math
import random

import pytest

from arcade.games import castle as C
from arcade.tests.test_castle_bigmap import full_map
from arcade.tests.test_castle_roster import game as roster_game, tick, tower_at, unit
from arcade.tests.test_castle_snapshot import STEADY, size
from arcade.tests.timing import cpu_ms, tickwise_min

DT = 1 / C.TICK
MID = C.W / 2


@pytest.fixture
def fixed_damage(monkeypatch):
    monkeypatch.setattr(C, "DMG_SPREAD", 0.0)


def stand(u):
    """A unit that never moves or strikes (a post to march at): `post` is honoured by game() below."""
    u["cd"] = u["retarget"] = 1e9
    u["hp"] = u["max"] = 1e9
    u["post"] = True
    return u


def game():
    """roster's game(), where a unit marked `post` never moves."""
    g = roster_game()
    step_len = g._step_len
    g._step_len = lambda u, *a: 0.0 if u.get("post") else step_len(u, *a)
    return g


def edge(g, u):
    """Distance from u to its target's edge (None without a target)."""
    pos = g._target_pos(u["tgt"]) if u["tgt"] else None
    return None if pos is None else math.dist((u["x"], u["y"]), pos[:2]) - pos[2]


# ---------------------------------------------------------------- M1: contact every tick, no lookups when nothing near
@pytest.mark.parametrize("seed", range(20))
def test_opposing_fastest_marchers_on_the_outer_lanes_always_meet(seed):
    """M1 test (a): two Goblin Raiders (the fastest march, 82.5 u a tick) on +LANE and -LANE, marching at each other
    from a seeded spot each: both get the other as target before either passes the other, and they fight."""
    rng = random.Random(seed)
    g = game()
    x = MID + rng.uniform(-500, 500)
    a = unit(1, "raider", 0, x - 2000 - rng.uniform(0, 90), C.CASTLE_Y + C.LANE)
    b = unit(2, "raider", 1, x + 2000 + rng.uniform(0, 90), C.CASTLE_Y - C.LANE)
    a["lane"], b["lane"] = C.LANE, -C.LANE
    g.units = {1: a, 2: b}
    fought = False
    # 5 s: met level in x (a seed's phase can do that) they close the 180 in y sideways at Y_HELD each (~2 s)
    for _ in range(5 * C.TICK):
        tick(g, buildings=False)
        if 1 not in g.units or 2 not in g.units:
            break
        if a["x"] > b["x"] + C.behind_reach(C.UNITS["raider"]):  # passed each other
            assert a["tgt"] == ("u", 2) and b["tgt"] == ("u", 1), seed
        fought = fought or a.get("fight") or b.get("fight")
    assert a["tgt"] == ("u", 2) or 2 not in g.units, seed
    assert fought, seed


def test_a_marcher_with_nothing_near_makes_no_target_lookups():
    """M1 test (d): a lone Grunt marching mid-map (enemy far away, no threats at home) runs no `_find_target` in 20
    ticks; it marched at its march speed all along."""
    g = game()
    g.units = {1: unit(1, "footman", 0, 3000, C.CASTLE_Y), 2: stand(unit(2, "footman", 1, 10500, C.CASTLE_Y))}
    x0 = g.units[1]["x"]
    g.lookups = 0
    for _ in range(20):
        tick(g, buildings=False)
    assert g.lookups == 0
    assert g.units[1]["x"] - x0 == pytest.approx(20 * C.MARCH["footman"] * DT)


def test_the_contact_gate_opens_for_everything_a_unit_could_target():
    """Whatever `_find_target` could return is within the gate's reach: enemy units of a domain it hits, a tower's
    ring, a building, the castle, a threat at home, its lock."""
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
    assert g._contact(unit(3, "bowman", 0, MID, C.CASTLE_Y), C.UNITS["bowman"], DT)  # an archer can
    del g.units[2]
    tower_at(g, "b", MID + C.TOWER["range"] + C.TOWER_NOTICE, C.CASTLE_Y)
    g._index()
    assert g._contact(u, C.UNITS["footman"], DT)
    near_castle = unit(4, "footman", 0, C.CASTLE_X[1] - C.CASTLE_R - reach, C.CASTLE_Y)
    assert g._contact(near_castle, C.UNITS["footman"], DT)
    u["lock"] = ("c", 1)
    assert g._contact(u, C.UNITS["footman"], DT)


# ---------------------------------------------------------------- M2: braking
# (not the Catapult Wagon: siege goes for a unit only when it is clearly nearer than a building, 1.6x its distance,
# so it walks inside its range of a lone unit by design; test_wagon_outranges_the_tower_and_kills_it_in_14_s holds it
# outside a tower's range)
@pytest.mark.parametrize("kind", ["raider", "footman", "knight", "troll", "archer", "bowman", "wizard"])
def test_a_marcher_stops_for_a_standing_grunt_never_inside_its_own_range(kind):
    """M1 test (b) + M2: a marcher at its march speed meets an enemy Grunt standing in the lane: it targets it, ends no
    tick closer than its own range minus 1 to it, and fights it."""
    for team in (0, 1):
        g = game()
        ahead = C.fwd(team)
        post = stand(unit(2, "footman", 1 - team, MID + ahead * 1500, C.CASTLE_Y))
        u = unit(1, kind, team, MID - ahead * 1500, C.CASTLE_Y)
        u["hp"] = u["max"] = 1e9
        g.units = {1: u, 2: post}
        fought = 0
        for _ in range(6 * C.TICK):
            tick(g, buildings=False)
            d = math.dist((u["x"], u["y"]), (post["x"], post["y"])) - C.UNIT_R
            assert d >= C.UNITS[kind]["range"] - 1, (kind, team, d)
            fought += bool(u.get("fight"))
        assert u["tgt"] == ("u", 2) and fought > C.TICK, (kind, team)


def test_braking_walks_the_last_stretch_at_unit_speed():
    """Rule 1(a): inside brake(spec) of its target a unit moves at its unit speed, outside at its march speed."""
    g = game()
    post = stand(unit(2, "footman", 1, MID + 1500, C.CASTLE_Y))
    u = unit(1, "knight", 0, MID - 1500, C.CASTLE_Y)
    g.units = {1: u, 2: post}
    spec, br = C.UNITS["knight"], C.brake(C.UNITS["knight"])
    fast = slow = 0
    for _ in range(6 * C.TICK):
        x0, gap0 = u["x"], post["x"] - u["x"] - C.UNIT_R
        tick(g, buildings=False)
        step = u["x"] - x0
        if u["tgt"] and gap0 <= br:
            assert step <= spec["speed"] * DT + 1e-9, gap0
            slow += step > 0
        elif step > spec["speed"] * DT + 1e-9:
            fast += 1
            assert step <= C.MARCH["knight"] * DT + 1e-9
    assert fast > 30 and slow > 10


def test_a_ranged_unit_never_passes_the_hold_back_line():
    """M2: an Archer marching up behind its standing front Grunt stops HOLD_BACK behind it (never past), even from
    march speed."""
    for team in (0, 1):
        ahead = C.fwd(team)
        g = game()
        front = stand(unit(1, "footman", team, MID, C.CASTLE_Y))
        archer = unit(2, "bowman", team, MID - ahead * 280, C.CASTLE_Y)  # within HOLD_REACH behind: held
        g.units = {1: front, 2: archer}
        line = MID - ahead * C.HOLD_BACK
        for _ in range(4 * C.TICK):
            tick(g, buildings=False)
            assert (line - archer["x"]) * ahead >= -1e-6, (team, archer["x"])
        assert abs(archer["x"] - line) < 1, team


def test_a_marcher_stops_for_a_tower_without_overshooting():
    """M1 test (c) + G6: a Grunt marching at an enemy Arrow Tower stops at its notice ring (range + TOWER_NOTICE), walks
    in at unit speed and attacks it from its range (never closer than range - 1 to its edge)."""
    for team in (0, 1):
        ahead = C.fwd(team)
        g = game()
        tx = MID + ahead * 1000
        bid = tower_at(g, "b" if team == 0 else "a", tx, C.CASTLE_Y)
        g.buildings[bid]["hp"] = g.buildings[bid]["max"] = 1e12
        u = unit(1, "footman", team, MID - ahead * 2000, C.CASTLE_Y)
        u["hp"] = u["max"] = 1e9
        g.units = {1: u}
        ring = C.TOWER["range"] + C.TOWER_NOTICE
        for _ in range(8 * C.TICK):
            d0 = math.dist((u["x"], u["y"]), (tx, C.CASTLE_Y))
            x0 = u["x"]
            tick(g)
            d1 = math.dist((u["x"], u["y"]), (tx, C.CASTLE_Y))
            if d0 <= ring + 1e-6:
                assert abs(u["x"] - x0) <= C.UNITS["footman"]["speed"] * DT + 1e-9, (team, d0)
            elif d1 < ring - C.UNITS["footman"]["speed"] * DT - 1e-6:
                pytest.fail(f"a march step ran {ring - d1:.1f} into the ring")
            assert d1 - C.FOOT >= C.UNITS["footman"]["range"] - 1, (team, d1)
        assert u["tgt"] == ("b", bid) and u.get("fight"), team


def shots_on_approach(kind, start):
    """Arrow Tower shots a unit takes from `start` (distance to the tower) until its first blow on the tower."""
    g = game()
    tx = MID
    bid = tower_at(g, "b", tx, C.CASTLE_Y)
    g.buildings[bid]["hp"] = g.buildings[bid]["max"] = 1e12
    u = unit(1, kind, 0, tx - start, C.CASTLE_Y)
    u["hp"] = u["max"] = 1e9
    g.units = {1: u}
    g.fx.clear()
    for _ in range(20 * C.TICK):
        tick(g)
        if u.get("fight"):
            break
    return sum(1 for e in g.fx if e["k"] == "shot" and e["x"] == tx)


@pytest.mark.parametrize("kind, shots", [("footman", 4), ("raider", 2)])
def test_g6_tower_free_shots_are_the_same_marching_in_or_walking_in(fixed_damage, kind, shots):
    """G6: from the notice ring (270) to its range the unit walks at its unit speed, so a tower gets the same free
    shots on a unit marching in from 3000 away as on one that starts at the ring (today's walk, W 5050): Grunt ~4,
    Raider ~2 (brief item 6)."""
    ring = C.TOWER["range"] + C.TOWER_NOTICE
    far, near = shots_on_approach(kind, 3000), shots_on_approach(kind, ring)
    assert far == near, (kind, far, near)
    assert abs(far - shots) <= 1, (kind, far)


# ---------------------------------------------------------------- G3: the engaged front
def test_g3_no_marcher_rams_its_own_fighting_front():
    """G3: a unit behind its team's engaged front (a friend fighting) by at most brake(spec) moves at its unit speed:
    a stream of Raiders marching up behind a fighting Grunt slows to 115 u/s within 200 of it."""
    for team in (0, 1):
        ahead = C.fwd(team)
        g = game()
        front = stand(unit(1, "footman", team, MID, C.CASTLE_Y))
        front["cd"] = 0.0
        foe = stand(unit(2, "footman", 1 - team, MID + ahead * 30, C.CASTLE_Y))
        g.units = {1: front, 2: foe}
        for i in range(8):
            g.units[10 + i] = unit(10 + i, "raider", team, MID - ahead * (1500 + 120 * i), C.CASTLE_Y + 10 * (i % 3))
        tick(g, buildings=False)
        assert front.get("fight") and front.get("near")
        checked = 0
        for _ in range(4 * C.TICK):
            before = {i: (u["x"], u["y"]) for i, u in g.units.items() if i >= 10}
            g._index()
            g._units(DT)
            for i, (x0, y0) in before.items():
                u = g.units[i]
                if u["tgt"] is None and 0 <= (front["x"] - x0) * ahead <= C.brake(C.UNITS["raider"]):
                    assert math.dist((x0, y0), (u["x"], u["y"])) <= C.UNITS["raider"]["speed"] * DT + 1e-9, (team, i)
                    checked += 1
        assert checked > 20, team


def test_g3_a_stream_behind_a_marching_leader_does_not_slow_down():
    """... but only a fighting (or braking) front: Grunts behind a marching Grunt all march at full speed."""
    g = game()
    g.units = {i: unit(i, "footman", 0, 3000 - 150 * i, C.CASTLE_Y) for i in range(1, 6)}
    xs = {i: u["x"] for i, u in g.units.items()}
    for _ in range(10):
        tick(g, buildings=False)
    for i, u in g.units.items():
        assert u["x"] - xs[i] == pytest.approx(10 * C.MARCH["footman"] * DT), i


# ---------------------------------------------------------------- G1: the home edge (brief Done means 6)
def test_g1_a_defender_reaches_a_gate_threat_before_an_attacker_reaches_that_gate():
    """Rule 1(a) is live: a recalled defender with a far target marches (unit speed only within brake of it). A West
    Grunt spawned at the mean spawn x reaches a Raider at its gate before an East Grunt spawned at the same moment
    reaches that gate: L_def < L_att (brief item 4: ~3.2 s vs ~11.0 s to the gate fight; here to the threat's x)."""
    spawn = C.spawn_x(0, C.zone_x0(0) + C.COLS * C.CELL / 2)  # the mean spawn x (~508)
    g = game()
    threat = stand(unit(2, "raider", 1, C.CASTLE_X[0] + 300, C.CASTLE_Y))
    d = unit(1, "footman", 0, spawn, C.CASTLE_Y)
    g.units = {1: d, 2: threat}
    l_def = None
    for k in range(10 * C.TICK):
        tick(g, buildings=False)
        if d.get("fight"):
            l_def = (k + 1) * DT
            break
    g = game()
    a = unit(1, "footman", 1, C.W - spawn, C.CASTLE_Y)
    g.units = {1: a}
    l_att = None
    for k in range(20 * C.TICK):
        tick(g, buildings=False)
        if a["x"] <= C.CASTLE_X[0] + 300:
            l_att = (k + 1) * DT
            break
    print(f"L_def {l_def} s, L_att {l_att} s")
    assert l_def is not None and l_att is not None
    assert l_def < 5 and l_att > 7 and l_def < l_att


# ---------------------------------------------------------------- M3, M4: the long map's tick and snapshot
def spread_battle(seed=7):
    """The U1 state on the long map: 312 buildings, 400 units (40 Harpies) spread along the whole lane x 10..12000
    (not bunched), nobody dies."""
    rng = random.Random(seed)
    g, pids = full_map()
    kinds = [k for k in C.UNITS if k != "wyrm"]
    for i in range(2 * C.UNIT_CAP):
        t = i % 2
        uid = 10000 + i
        u = unit(uid, "wyrm" if i < 40 else rng.choice(kinds), t, rng.uniform(10, 12000),
                 C.CASTLE_Y + rng.uniform(-C.LANE, C.LANE), pids[t])
        u["hp"] = u["max"] = 1e9
        g.units[uid] = u
    for b in g.buildings.values():
        b["hp"] = b["max"] = 1e12
    g.nid = 10000 + 2 * C.UNIT_CAP
    return g, pids, rng


def test_m3_tick_with_units_spread_along_the_long_lane_is_fast():
    """M3: U1 at W 12010 with the 400 units spread over the lane: median of 20 ticks <= 20 ms in CI (target <= 10 ms on
    a Pi 5; the printed number goes into the plan's "Built")."""
    def battle():  # the same seeded battle each replay; each tick's cheapest replay counts (load spikes don't)
        g, _, rng = spread_battle()
        g.step(DT)  # every unit picks a target once (untimed)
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
    print(f"castle tick, 400 units spread on W {C.W}: median {med * 1000:.2f} ms, max {times[-1] * 1000:.2f} ms")
    assert len(g.units) >= 2 * C.UNIT_CAP
    assert med <= 0.020


def test_m4_snapshot_with_units_spread_to_x_12000_is_at_most_10_kb():
    """M4: units at x 10..12000 (5-digit x on the far side), no new wire fields: <= 10 KB steady per player."""
    g, pids, _ = spread_battle()
    for u in g.units.values():
        u["fight"] = True
    assert max(u["x"] for u in g.units.values()) > 11000
    for p in pids + [None]:
        full = g.view(p)
        steady = g.view(p, full["bv"])
        print(f"{p}: steady {size(steady)} B")
        assert size(steady) <= STEADY
        assert set(steady) <= {"w", "h", "vw", "cell", "cols", "rows", "zy", "zx", "cx", "cyy", "cr", "castle", "cmax",
                               "t", "tl", "income_in", "bv", "u", "strikes", "board", "me", "bh"}


# ---------------------------------------------------------------- the client's copy, MATCHLOG
def test_static_sends_the_march_table():
    """The client takes the march table from the server (no TS copy to drift: castleUnitsLogic.ts setGait)."""
    st = json.loads(json.dumps(game().static()))
    assert st["march"] == C.MARCH
    assert {k: v["speed"] for k, v in st["units"].items()} == {k: v["speed"] for k, v in C.UNITS.items()}


def test_matchlog_records_both_castles_at_10_minutes():
    g = game()
    g.castle = [5000.4, 4200.0]
    g.t = C.CASTLE10_T - DT / 2
    assert g.match_log()["castle10"] is None
    g.step(DT)
    g.castle = [1.0, 1.0]
    g.step(DT)
    assert g.match_log()["castle10"] == [5000, 4200]
