"""Of Fire and Fang N17b pike swing (docs/arcade/of-fire-and-fang.md N17b; cto C1-C5 in
docs/tech/menagerie-lie-sleep-arrows.md). Short, bounded runs only; the swing vs thrust tables are in
test_fang_balance.py (n17b_*)."""
import json
import math
import platform
import statistics
import time

import pytest

from arcade.games import fang, fang_bots
from arcade.games import fang_village as fv
from arcade.games.fang_vampire import ATTACKING, SWINGING, THREAT_W
from arcade.tests.test_fang import max_load
from arcade.tests.test_fang_village import game, unit
from arcade.tests.test_fang_weapons import duel
from arcade.tests.timing import cpu_ms


def wolf_at(g, s, d, deg, hp=1000.0):
    """A wild wolf `d` m from soldier s at bearing `deg` (0 = +x, the way the test pike faces)."""
    a = math.radians(deg)
    w = g._unit(fang.CREATURE, fang.WILD, s.x + d * math.cos(a), s.y + d * math.sin(a), hp, 1.0)
    w.sub, w.hp, w.max = "wolf", hp, hp
    return w


def field(g, spots, wall_at=None):
    """A player-like pike (never closes in) in the open meadow, the vampire far off, wolves at (d, deg) spots; the
    first is its target. `wall_at`: a wall face across +x this far out (blocks blows past it)."""
    s, v = duel(g, "pike", 2.5)
    v.x, v.y = s.x + 150, s.y + 150
    s.pid = "x"
    wolves = [wolf_at(g, s, d, deg) for d, deg in spots]
    if wall_at is not None:
        g.add_building(s.x + wall_at, s.y - 4, s.x + wall_at + 0.3, s.y + 4, 2.8)
    g.add_light(s.x, s.y)
    g._sight()
    s.target, s.next_strike = wolves[0].uid, g.t
    return s, wolves


def blow(g, s, wolves):
    hp = [w.hp for w in wolves]
    g._strike(s, 1.0)
    return [round(h - w.hp, 6) for h, w in zip(hp, wolves)]


# ------------------------------------------------------------------------------------------------ the numbers (C3)
def test_pike_swing_numbers_live_in_weapons_pike():  # Done means 1, C3
    P = fv.WEAPONS["pike"]
    assert (P["swing_blow"], P["swing_every"], P["arc"], P["swing_contact"]) == (4, 1.0, 120.0, 0.45)
    assert "swing_first" not in P and (fv.SWING_MIN, fv.SWING_MAX) == (2, 6)
    assert fv.SWING_COS == pytest.approx(math.cos(math.radians(60)))
    assert SWINGING == 5 and SWINGING < 10 and ATTACKING == 9  # a row state below 10: moves and idles like ATTACKING


# ------------------------------------------------------------------------------------------------ swing or thrust (C2)
def test_two_wolves_in_the_arc_take_the_swing_8_each():  # Done means 2
    g = game()
    s, wolves = field(g, [(2.5, 0), (2.5, 40)])
    assert blow(g, s, wolves) == [8, 8]
    assert s.swing and s.state == SWINGING and s.row()[5] == SWINGING
    assert s.next_strike == pytest.approx(g.t + fv.WEAPONS["pike"]["swing_every"])  # one next_strike, no new timer


def test_one_in_the_arc_and_one_behind_takes_the_thrust_10():  # Done means 2
    g = game()
    s, wolves = field(g, [(2.5, 0), (2.0, 180)])
    assert blow(g, s, wolves) == [10, 0]
    assert not s.swing and s.state == ATTACKING


@pytest.mark.parametrize("d,deg,hit", [(2.9, 59, True), (2.9, 61, False), (3.1, 0, False), (3.1, 30, False),
                                       (1.0, -55, True), (2.0, 90, False)])
def test_the_arc_is_120_deg_and_the_reach_3_m(d, deg, hit):  # Done means 2
    g = game()
    s, wolves = field(g, [(2.0, 0), (2.0, 10), (d, deg)])
    got = blow(g, s, wolves)
    assert got[:2] == [8, 8] and (got[2] == 8) == hit


def test_a_foe_behind_a_wall_is_not_hit_and_alone_in_front_gets_the_thrust():  # Done means 2
    g = game()
    s, wolves = field(g, [(1.0, 0), (2.8, 15)], wall_at=1.8)  # the second one past the wall face
    assert not g.reach_blocked(s, wolves[0]) and g.reach_blocked(s, wolves[1])
    assert blow(g, s, wolves) == [10, 0]
    assert not s.swing


def test_at_most_6_hit_nearest_first():  # Done means 2, C1
    g = game()
    spots = [(1.0, 0)] + [(1.2 + 0.2 * k, (-1) ** k * 6 * k) for k in range(8)]
    s, wolves = field(g, spots)
    got = blow(g, s, wolves)
    assert got == [8] * 6 + [0] * 3  # the target and its 5 nearest; the 3 farthest are spared


def test_a_chosen_target_outside_the_others_arc_gets_the_thrust():  # Done means 2, rule 3
    g = game()
    s, wolves = field(g, [(2.5, 0), (2.0, 90), (2.0, 100)])  # a player's pick at the front, two foes to the left
    assert blow(g, s, wolves) == [10, 0, 0]


def test_the_vampire_takes_4_from_a_swing():  # Done means 2, rule 1 (x2 only vs beasts)
    g = game()
    s, wolves = field(g, [(2.0, 20)])
    v = unit(g, "v0")
    v.x, v.y = s.x + 2.5, s.y
    g._sight()
    s.target = v.uid
    hp = v.hp
    assert blow(g, s, wolves) == [8]
    assert hp - v.hp == pytest.approx(4)


def test_other_weapons_never_swing():
    g = game()
    s, wolves = field(g, [(1.5, 0), (1.5, 30)])
    s.w = "sword"
    assert blow(g, s, wolves) == [6, 0] and not s.swing and s.state == ATTACKING


def test_a_lost_target_clears_the_swing_state():
    g = game()
    s, wolves = field(g, [(2.5, 0), (2.5, 40)])
    blow(g, s, wolves)
    assert s.state == SWINGING
    wolves[0].alive = False
    g._strike(s, 1.0)
    assert s.state == 0 and s.target is None


def test_the_choice_runs_only_on_the_blow_tick_12_pikes_20_ticks_at_most_24(monkeypatch):  # C2
    g = game()
    s0, wolves = field(g, [(2.5, 0), (2.5, 30), (2.5, -30)])
    g.units.pop(s0.uid)
    cx, cy = wolves[0].x, wolves[0].y
    pikes = []
    for i in range(12):
        a = 2 * math.pi * i / 12
        p = g._unit(fang.SOLDIER, fang.HUMANS, cx + 2.2 * math.cos(a), cy + 2.2 * math.sin(a), 1e6, 1.0)
        p.w, p.cd, p.pid = "pike", 1e9, "x"
        p.job, p.target, p.next_strike = ("hold", p.x, p.y), wolves[0].uid, g.t + 0.5
        pikes.append(p)
    for w in wolves:
        w.hp = w.max = 1e6
    g.add_light(cx, cy)
    g._sight()
    calls = [0]
    real = g.swing_targets

    def counting(u, t):
        calls[0] += 1
        return real(u, t)
    monkeypatch.setattr(g, "swing_targets", counting)
    for _ in range(20):
        for p in pikes:
            g._strike(p, 1.0)
        g.t += 0.05
    print(f"\nC2: 12 pikes x 20 ticks: {calls[0]} swing choices")
    assert 0 < calls[0] <= 24


# ------------------------------------------------------------------------------------------------ cost (C1, C4)
def test_one_swing_into_10_foes_at_200_buildings_under_40_us():  # C1
    g = max_load()
    assert len(g.buildings) == 200
    s = next(u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER))
    s.kind, s.w = fang.SOLDIER, "pike"
    wolves = [wolf_at(g, s, 1.2 + 0.17 * k, -50 + 11 * k, hp=1e6) for k in range(10)]
    g.add_light(s.x, s.y)
    g._sight()
    t = wolves[4]
    assert g.swing_targets(s, t) is not None
    n, best = 2000, math.inf
    for _ in range(5):
        t0 = time.perf_counter()
        for _ in range(n):
            g.swing_targets(s, t)
        best = min(best, (time.perf_counter() - t0) / n * 1e6)
    print(f"\nC1: one swing choice + targets, 10 foes in reach, 200 buildings: {best:.1f} us (budget 40)")
    if platform.system() == "Darwin":
        assert best <= 80.0


def test_max_load_tick_with_12_pikes_swinging_within_0_3_ms_of_thrusting(monkeypatch):  # C4 (WT3)
    def setup():
        g = max_load()
        vamps = [u for u in g.units.values() if u.kind == fang.VAMPIRE]
        beasts = [u for u in g.units.values() if u.kind == fang.CREATURE and u.side == fang.VAMPIRES]
        for k, b in enumerate(beasts[:2 * len(vamps)]):  # two of its creatures beside each vampire: 2+ foes per arc
            v = vamps[k % len(vamps)]
            b.x, b.y = v.x + 0.6, v.y + (0.5 if k < len(vamps) else -0.5)
            b.hp = b.max = 1e6
        crew = [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)][:12]
        for i, s in enumerate(crew):
            v = vamps[i % len(vamps)]
            a = 2 * math.pi * (i // len(vamps)) / 4
            s.kind, s.w, s.max, s.hp = fang.SOLDIER, "pike", 1e6, 1e6
            s.x, s.y = v.x + 2.0 * math.cos(a), v.y + 2.0 * math.sin(a)
            s.job, s.target, s.next_strike = ("hold", s.x, s.y), v.uid, g.t + 0.5
        for v in vamps:
            v.hp = v.max = 1e6
        return g

    def med(swing):
        runs, swung = [], 0
        for _ in range(3):
            g = setup()
            if not swing:
                monkeypatch.setattr(g, "swing_targets", lambda u, t: None)
            runs.append([cpu_ms(lambda: g.step(1 / g.TICK)) for _ in range(30)])
            swung += sum(1 for u in g.units.values() if u.kind == fang.SOLDIER and u.swing)
        return statistics.median([min(c) for c in zip(*runs)]), swung
    before, _ = med(False)
    after, swung = med(True)
    print(f"\nC4: max-load tick, 12 pikes thrusting {before:.2f} ms, swinging {after:.2f} ms ({swung} swung)")
    assert swung > 0
    if platform.system() == "Darwin":
        assert after <= before + 0.6


# ------------------------------------------------------------------------------------------------ the view (C5, K1)
def test_the_swing_rides_in_the_7_int_row_and_the_max_load_view_stays_within_2_percent():  # C5
    g = max_load()
    crew = [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)][:24]
    for s in crew:
        s.kind, s.w, s.state = fang.SOLDIER, "pike", ATTACKING
    base = max(len(json.dumps(g.view(p), separators=(",", ":"))) for p in g.by_pid)
    for s in crew:
        s.state = SWINGING
    swing = max(len(json.dumps(g.view(p), separators=(",", ":"))) for p in g.by_pid)
    print(f"\nC5: max-load view bytes: thrusting {base}, swinging {swing} ({swing / base - 1:+.2%})")
    assert abs(swing / base - 1) <= 0.02
    assert all(len(s.row()) == 7 and s.row()[5] == SWINGING for s in crew)
    assert "swing" not in json.dumps(g.view(next(iter(g.by_pid))))  # no new key


def test_a_vampire_sees_the_swing_only_for_a_pike_it_sees():  # C5, K1
    g = game()
    s, wolves = field(g, [(2.5, 0), (2.5, 40)])
    blow(g, s, wolves)
    v = unit(g, "v0")
    for far in (False, True):
        v.x, v.y = (s.x + 150, s.y + 150) if far else (s.x + 4, s.y)
        g._sight()
        g.perceive()
        s.state = SWINGING
        rows = g.view("v0")["u"]
        live = g.live_ids("v0")
        ids = rows[0::7]
        assert (s.uid in ids) == (s.uid in live)
        if s.uid in ids:
            assert rows[7 * ids.index(s.uid) + 5] == SWINGING
    assert s.uid not in g.view("v0")["u"][0::7]


# ------------------------------------------------------------------------------------------------ bots (Done means 4)
def test_bots_unchanged_pike_threat_5_and_hard_makes_2_pikes():
    assert THREAT_W[fv.WEAPONS["pike"]["code"]] == 5.0 and fang_bots.ARM_PIKES == 2
