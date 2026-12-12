"""Castle Squabble units never go backwards (owner 2026-12-11: "under no circumstances can monsters in castle fight go
backwards. ever. they move towards the enemy castle, and engage in combat with obstacles between them and the
castle")."""
import bisect
import math
import random
import time

import pytest

from arcade.games import castle as C

from .test_castle_roster import game, tick, unit


# ---------------------------------------------------------------- what the client receives (plan "Feedback 2026-12-12")
FLIERS = {i for i, k in enumerate(C.UNITS) if C.UNITS[k].get("fly")}
PASS_DY = 60  # two units this close in y that swap x order walk past each other (melee reach + body is ~40)


def decode(wire):
    """castleSnap.ts decodeUnits: {id: (kind index, team, x, y, fighting)} from wire_units."""
    out, uid = {}, 0
    for i in range(0, len(wire), 5):
        uid += wire[i]
        code = wire[i + 1]
        out[uid] = ((code >> 3) % C.NKINDS, (code >> 2) & 1, wire[i + 2], wire[i + 3], (code >> 1) & 1)
    return out


EXACT = []  # per match: the units' exact (team, x, y, kind) at each sample (the server's, before rounding)
SHOTS = []  # per match: every attack as (team, attacker x, target x, ranged, target kind u/b/c, target radius)


class Recorded(C.Game):
    """The game, with every unit attack recorded (shooter and target x) for the behind-reach check (brief step 3b)."""

    def _attack(self, u, spec, pos):
        self.shots.append((u["team"], u["x"], pos[0], not C.is_melee(spec), u["tgt"][0], pos[2]))
        return super()._attack(u, spec, pos)


def play(seeds, exact=None, shots=None):
    """Seeded all-bot matches (4 min at most each), `wire_units` sampled every 2nd tick (the 10 Hz the client gets)."""
    runs = []
    for seed in seeds:
        g = Recorded({"starting_gold": 600}, random.Random(seed))
        g.shots = []
        g.begin()
        samples, ex = [], []
        for i in range(4 * 60 * C.TICK):
            g.step(1 / C.TICK)
            if i % 2:
                wire = g.wire_units()
                assert len(wire) % 5 == 0  # 5 numbers a unit: no new snapshot fields (L6)
                samples.append(decode(wire))
                if exact is not None:
                    ex.append({u["id"]: (u["team"], u["x"], u["y"], u["kind"]) for u in g.units.values()})
            if g.result:
                break
        runs.append(samples)
        if exact is not None:
            exact.append(ex)
        if shots is not None:
            shots.append(g.shots)
    return runs


@pytest.fixture(scope="module")
def matches():
    """Two seeded all-bot matches. CTO L2: <= 30 s for both (printed; asserted at 90 s: a loaded Mac took 34.7 s)."""
    t0 = time.perf_counter()
    runs = play((1, 2), EXACT, SHOTS)
    took = time.perf_counter() - t0
    print(f"castle forward matches: {sum(map(len, runs))} samples in {took:.1f} s")
    assert took <= 90
    return runs


def test_no_unit_x_ever_moves_back_on_the_wire(matches):
    """Per unit id, over both matches: the x the client receives never moves toward the unit's own side."""
    moves = 0
    for seed, samples in enumerate(matches, 1):
        last = {}
        for snap in samples:
            for uid, (_, team, x, _, _) in snap.items():
                if uid in last:
                    back = (last[uid] - x) * C.fwd(team)
                    assert back <= 0, (seed, uid, team, back)
                    moves += last[uid] != x
                last[uid] = x
    assert moves > 1000  # units did march


def passing(samples):
    """(passes, quiet) of one match: opposing ground pairs that pass each other (x order flips between two samples,
    within PASS_DY in y), and of those the ones where neither of them attacked within a second of the pass, before or
    after (plan "Feedback 2026-12-12: a map five screens long" step 2: a pair closing on each other diagonally on their
    way into the fight swaps x a moment before its first blow; that is meeting, not walking through)."""
    passes = quiet = 0
    prev = {}
    times: dict = {}  # unit id -> the sample numbers it was fighting at
    for n, snap in enumerate(samples):
        for uid, v in snap.items():
            if v[4]:
                times.setdefault(uid, []).append(n)

    def near_fight(uid, n):
        ts = times.get(uid, ())
        i = bisect.bisect_left(ts, n - 10)
        return i < len(ts) and ts[i] <= n + 10

    for n, snap in enumerate(samples):
        east = sorted((v[2], uid) for uid, v in snap.items() if v[1] == 1 and v[0] not in FLIERS and uid in prev)
        xs = [e[0] for e in east]
        for ua, a in snap.items():
            if a[1] != 0 or a[0] in FLIERS or ua not in prev:
                continue
            for j in range(bisect.bisect_right(xs, a[2]) - 1, -1, -1):  # east units now at or behind a's x
                xb, ub = east[j]
                if a[2] - xb > 4 * C.MAX_MARCH / C.TICK:  # (a sample is 2 ticks: two units close at most 4 march steps)
                    break
                if prev[ua][2] < prev[ub][2] and abs(a[3] - snap[ub][3]) <= PASS_DY:
                    passes += 1
                    quiet += not near_fight(ua, n) and not near_fight(ub, n)
        prev = snap
    return passes, quiet


def test_armies_meet_instead_of_walking_through(matches):
    """< 5% of passing pairs pass with neither of them having attacked in the last second (seeds 1-2)."""
    passes = quiet = 0
    for samples in matches:
        p, q = passing(samples)
        passes, quiet = passes + p, quiet + q
    print(f"opposing ground pairs passing: {passes}, with neither attacking: {quiet}")
    assert passes >= 10  # armies did meet
    assert quiet < 0.05 * passes


@pytest.mark.slow
def test_pass_through_pooled_over_seeds_1_to_6_is_at_most_5_percent():
    """Brief step 3b Done means 6 (castle-squabble-levels.md): pooled over seeds 1-6, <= 5% quiet passes (~45 s, so
    `-m slow`; CI runs seeds 1-2 above)."""
    passes = quiet = 0
    for seed in range(1, 7):
        p, q = passing(play((seed,))[0])
        print(f"seed {seed}: {p} passes, {q} quiet")
        passes, quiet = passes + p, quiet + q
    print(f"pooled seeds 1-6: {passes} passes, {quiet} quiet = {100 * quiet / passes:.1f}%")
    assert passes >= 30
    assert quiet <= 0.05 * passes


def test_no_attack_ever_lands_more_than_32_behind_its_attacker(matches):
    """Brief step 3b section 3: a unit hits another unit at most min(own range, 32) behind it, so ranged shots never fly
    backward; a building or the castle only while some of it is still level with or ahead of the attacker."""
    ranged = 0
    for shots in SHOTS:
        for team, ux, tx, is_ranged, kind, rad in shots:
            behind = (ux - tx) * C.fwd(team)
            ranged += is_ranged
            if kind == "u":
                assert behind <= C.BEHIND_REACH, (team, ux, tx, is_ranged)  # melee reach is <= 32 too
            else:
                assert behind <= rad, (team, ux, tx, kind)
    assert ranged > 100


def test_an_enemy_behind_is_never_a_target():
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        x = C.W / 2
        g.units = {1: unit(1, "footman", team, x, C.CASTLE_Y), 2: unit(2, "raider", 1 - team, x - ahead * 60, C.CASTLE_Y)}
        g._index()
        assert g._find_target(g.units[1]) is None, team  # 60 behind, well inside its aggro: ignored
        g.units[2]["x"] = x + ahead * 60  # in front of it: the obstacle it fights
        g._index()
        assert g._find_target(g.units[1]) == ("u", 2), team


def test_an_engaged_unit_walks_on_when_its_foe_slips_behind():
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        x = C.W / 2
        g.units = {1: unit(1, "footman", team, x, C.CASTLE_Y), 2: unit(2, "raider", 1 - team, x - ahead * 40, C.CASTLE_Y + 30)}
        g.units[2]["hp"] = 10 ** 9  # the raider can't die: only where the footman goes matters
        for _ in range(2 * C.TICK):
            before = g.units[1]["x"]
            tick(g, buildings=False)
            assert (g.units[1]["x"] - before) * ahead >= 0, team
        assert (g.units[1]["x"] - x) * ahead > 50, team  # it marched on toward the enemy castle


def test_an_archer_past_the_front_line_waits_instead_of_backing_up():
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        gx = C.W / 2
        g.units = {1: unit(1, "footman", team, gx, C.CASTLE_Y), 2: unit(2, "bowman", team, gx + ahead * 50, C.CASTLE_Y)}
        start = g.units[2]["x"]
        for _ in range(C.TICK):
            before = g.units[2]["x"]
            tick(g, buildings=False)
            assert (g.units[2]["x"] - before) * ahead >= 0, team
        assert (g.units[2]["x"] - start) * ahead >= 0


def test_a_unit_hits_an_enemy_within_its_own_reach_behind_without_stepping_back():
    """Design call 3 of 2026-12-11: it targets enemies in front of it or within its own reach behind it."""
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        x = C.W / 2
        reach = C.UNITS["footman"]["range"]
        g.units = {1: unit(1, "footman", team, x, C.CASTLE_Y), 2: unit(2, "raider", 1 - team, x - ahead * (reach - 5), C.CASTLE_Y)}
        g._index()
        assert g._find_target(g.units[1]) == ("u", 2), team
        g.units[2]["x"] = x - ahead * (reach + 5)  # just out of its reach behind: ignored
        g._index()
        assert g._find_target(g.units[1]) is None, team
        g.units[2]["x"] = x - ahead * (reach - 5)
        for _ in range(C.TICK):
            before = g.units[1]["x"]
            tick(g, buildings=False)
            assert (g.units[1]["x"] - before) * ahead >= 0, team
        assert g.units[2]["hp"] < g.units[2]["max"], team  # it hit it where it stood


def y_steps(g, uid, ticks):
    out = []
    for _ in range(ticks):
        y = g.units[uid]["y"]
        tick(g, buildings=False)
        out.append(abs(g.units[uid]["y"] - y))
    return out


CAP = C.Y_HELD / C.TICK + 1e-9


def test_a_unit_whose_x_is_clamped_sidesteps_at_most_37_5_a_second():
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        x = C.W / 2
        g.units = {1: unit(1, "raider", team, x, C.CASTLE_Y)}
        bid = g._id()  # (kept as its target: what it goes for is behind it and far to the side)
        g.buildings[bid] = {"id": bid, "kind": "barracks", "team": 1 - team, "owner": "b" if team == 0 else "a",
                            "x": x - ahead * 30, "y": C.CASTLE_Y + 300, "hp": 500, "max": 500, "spawn": 99, "cd": 0.0}
        g.units[1]["tgt"], g.units[1]["retarget"] = ("b", bid), 99.0
        steps = y_steps(g, 1, C.TICK)
        assert max(steps) <= CAP and sum(steps) > 0.9 * C.Y_HELD, team  # its full 115 would be 3x as fast
        assert g.units[1]["x"] == x


def test_a_held_archer_and_an_escorting_harpy_sidestep_at_most_37_5_a_second():
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        gx = C.W / 2
        g.units = {1: unit(1, "footman", team, gx, C.CASTLE_Y),
                   2: unit(2, "bowman", team, gx + ahead * 50, C.CASTLE_Y + 200)}  # past the front line: held
        assert max(y_steps(g, 2, C.TICK)) <= CAP, team
        g = game()  # the Harpy, nothing in the air: escorts its army from far off the lane
        g.units = {1: unit(1, "footman", team, gx, C.CASTLE_Y), 2: unit(2, "wyrm", team, gx - ahead * 400, C.CASTLE_Y + 300)}
        steps = y_steps(g, 2, C.TICK)
        assert max(steps) <= CAP and sum(steps) > 0.9 * C.Y_HELD, team  # (it was up to 95 u/s)


SPAWNERS = [k for k, b in C.BUILDINGS.items() if b["unit"]]


@pytest.mark.parametrize("team", (0, 1))
def test_a_spawn_appears_at_its_buildings_front_edge_inside_its_own_slot(team):
    g = game()
    pid = "a" if team == 0 else "b"
    slots = [(0, 0), (C.COLS - 1, C.ROWS - 1), (C.COLS // 2, C.ROWS // 2), (0, C.ROWS - 1), (C.COLS - 1, 0)]
    for i, kind in enumerate(SPAWNERS):
        cx, cy = slots[i % len(slots)]
        x, y = C.cell_center(team, cx, cy)
        bid = next((b["id"] for b in g.buildings.values() if (b["x"], b["y"]) == (x, y)), None)
        if bid is not None:
            g._drop(g.buildings[bid])
        g.players[pid]["gold"] = 10 ** 6
        assert g.build(pid, kind, x, y), kind
        b = g.buildings[max(g.buildings)]
        g.units = {}
        g.team_units = [0, 0]
        g._spawn_unit(b)
        u = next(iter(g.units.values()))
        assert u["x"] == b["x"] + C.fwd(team) * (C.FOOT - C.UNIT_R) and u["y"] == b["y"], kind
        assert C.slot_at(team, u["x"], u["y"]) == (cx, cy), kind  # its own zone, no other building's slot


def test_no_unit_ever_crabs(matches):
    """Verifier 2026-12-12 (Done means 4, "no crabbing > 0.5 cells/s"): the client faces at most 60 degrees off forward,
    so the part of a unit's move across its facing is the part across the nearest cone edge; between two samples it is
    <= Y_HELD (37.5 u/s) for every unit of both matches (was up to ~50, and 121 with the friends' push)."""
    sin60, cos60, dt = math.sin(math.pi / 3), math.cos(math.pi / 3), 2 / C.TICK
    worst, n = 0.0, 0
    for exact in EXACT:
        prev = {}
        for snap in exact:
            for uid, (team, x, y, kind) in snap.items():
                if uid in prev:
                    dx, dy = (x - prev[uid][0]) * C.fwd(team), abs(y - prev[uid][1])
                    lateral = max(0.0, dy * cos60 - dx * sin60) / dt
                    assert lateral <= C.Y_HELD + 1e-6, (uid, kind, dx, dy)
                    worst, n = max(worst, lateral), n + 1
            prev = {uid: (x, y) for uid, (_, x, y, _) in snap.items()}
    print(f"crabbing: worst {worst:.1f} u/s across the facing over {n} unit samples")
    assert n > 10000


def test_the_friends_push_never_makes_a_unit_faster_than_its_speed():
    """... its march speed while marching (nothing near), its unit speed next to an enemy (plan "Feedback 2026-12-12: a
    map five screens long" step 2)."""
    for team in (0, 1):
        for foe, cap in ((False, C.MARCH["archer"]), (True, C.UNITS["archer"]["speed"])):
            g = game()
            x, y = C.W / 2, C.CASTLE_Y
            g.units = {i: unit(i, "archer", team, x + (i % 3) * 3, y + (i // 3) * 3) for i in range(1, 10)}  # a clump
            if foe:  # an enemy Grunt 150 ahead: they brake (within 200 of it) and walk
                g.units[99] = unit(99, "footman", 1 - team, x + C.fwd(team) * 150, y, "b")
                g.units[99]["cd"] = g.units[99]["retarget"] = 1e9
            before = {i: (u["x"], u["y"]) for i, u in g.units.items()}
            tick(g, buildings=False)
            for i, u in g.units.items():
                if i < 99:
                    moved = math.hypot(u["x"] - before[i][0], u["y"] - before[i][1])
                    assert moved <= cap / C.TICK + 1e-9, (team, foe, i, moved)
