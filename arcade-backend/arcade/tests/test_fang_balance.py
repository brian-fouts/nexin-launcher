"""Of Fire and Fang step 10, the balance pass (docs/arcade/of-fire-and-fang.md "Step 10 brief: balance pass"): formulas
over the built constants only (math, not simulation). The one run is the verify8 per-source damage log (B1), a
deterministic 1v1 of <= 60 game seconds.

Night margin (A1): M = wood breach time / vampire time-to-die at the worst ring point, archers at BOW_DMG per BOW_CD,
hit HIT_STILL (a battering vampire stands still), first arrow at LOOSE_S + ~0.5 s flight:
  t_die(hp, a) = 1.93 + (ceil(ceil(hp / 8) / 0.95 / a) - 1) x 2.0,  breach = ceil(wall HP / (0.25 x dmg))."""
import collections
import math
import random

import pytest

from arcade.games import fang, fang_botplan as bp, fang_maps
from arcade.games import fang_village as fv
from arcade.games.fang_vampire import BUILDING_MULT, k_v, vampire_damage

FLIGHT_S = 0.5  # ~15 m at ARROW_SPEED 30 m/s
FIRST_ARROW = fv.LOOSE_S + FLIGHT_S  # 1.93 s
MIXES = [(h, v) for h in range(1, 7) for v in range(1, 7)]


def vamp_hp(level, kv):
    return (60 + 15 * level) * kv


def t_die(hp, archers, hit=fv.HIT_STILL):
    hits = math.ceil(hp / fv.BOW_DMG)
    return FIRST_ARROW + (math.ceil(hits / hit / archers) - 1) * fv.BOW_CD


def breach(wall_hp, dps):
    return math.ceil(wall_hp / dps)


def margin(level, kv, archers, wall_hp):
    return breach(wall_hp, BUILDING_MULT * vampire_damage(level, kv)) / t_die(vamp_hp(level, kv), archers)


WOOD, STONE = fv.HP["wall"], fv.UPGRADE["wall"][1]


def need_archers(kv):
    return max(2, math.ceil(0.6 * kv * kv - 1e-9))


def seat_game(h, v, seed=3):
    g = fang.Game({"bot_skill": "normal"}, random.Random(seed))
    for _ in range(h):
        g.add_bot(fang.HUMANS)
    for _ in range(v):
        g.add_bot(fang.VAMPIRES)
    g.begin()
    return g


def worst_ring_archers(R, n, r_in=bp.TOWER_IN, reach=fv.TOWER_R):
    """The fewest towers within reach of any ring point: n towers evenly round a circle r_in inside the ring R."""
    rt = R - r_in
    worst = n
    for deg in range(360):
        a = math.radians(deg + 0.5)
        px, py = R * math.cos(a), R * math.sin(a)
        c = sum(1 for k in range(n) if math.hypot(px - rt * math.cos(2 * math.pi * k / n),
                                                  py - rt * math.sin(2 * math.pi * k / n)) <= reach)
        worst = min(worst, c)
    return worst


# ------------------------------------------------------------------------------- A1 / Done means 1: ring towers
def test_the_margin_formula_reproduces_the_brief_numbers():
    assert FIRST_ARROW == pytest.approx(1.93)
    assert margin(3, 1, 2, WOOD) == pytest.approx(4.02, abs=0.01)
    assert margin(8, 1, 2, WOOD) == pytest.approx(1.39, abs=0.01)
    assert margin(8, 1, 2, STONE) == pytest.approx(4.09, abs=0.01)
    assert margin(3, 2, 1, WOOD) == pytest.approx(0.55, abs=0.01)  # 4v1-6v1 before step 10: 1 archer
    assert margin(8, 2, 1, STONE) == pytest.approx(0.55, abs=0.01)
    kv3 = math.sqrt(3)
    assert margin(3, kv3, 2, WOOD) == pytest.approx(1.43, abs=0.01)  # 3v1, 6v2
    assert margin(8, kv3, 2, WOOD) == pytest.approx(0.50, abs=0.01)
    assert margin(8, kv3, 2, STONE) == pytest.approx(1.48, abs=0.01)


def test_k_v_2_mixes_build_ceil_p_over_24_towers():
    for h in (4, 5, 6):
        g = seat_game(h, 1)
        assert k_v(h, 1) == 2.0
        assert g.tower_count() == math.ceil(2 * math.pi * g.enclosure_r() / 24) == 5
    assert seat_game(3, 1).tower_count() == 2  # k_V 1.73: ceil(P/60) + floor(V/2) as before


def test_every_seat_mix_has_enough_archers_on_every_ring_point_and_m_at_least_1_2():
    rows = []
    for h, v in MIXES:
        g = seat_game(h, v)
        kv = k_v(h, v)
        n = g.tower_count()
        R = g.bot_ring()["R"]
        a = worst_ring_archers(R, n)
        m3, m8 = margin(3, kv, a, WOOD), margin(8, kv, a, STONE)
        rows.append((h, v, round(kv, 2), n, a, round(m3, 2), round(m8, 2)))
        assert a >= need_archers(kv), rows[-1]
        assert m3 >= 1.2 and m8 >= 1.2, rows[-1]
    print("\n(H, V, k_V, towers, worst archers, M L3 wood, M L8 stone)\n" + "\n".join(map(str, rows)))


@pytest.mark.parametrize("h", [4, 5, 6])
def test_the_built_k_v_2_plan_puts_3_towers_in_reach_of_every_ring_segment(h):
    """The plan as the bots run it (ring first, then the towers it places), not the even-spacing idealisation."""
    g = seat_game(h, 1)
    u = next(p for p in g._players() if p.side == fang.HUMANS)
    it = g.plan_next(u)
    assert it[1] == "bell"
    g.place_building(it[1], it[2], it[3], along_x=it[4], done=True)
    for it in g.bot_ring()["items"]:
        g.place_building(it["k"], it["x"], it["y"], along_x=it["ax"], done=True)
    for _ in range(12):
        it = g.plan_next(u)
        if it is None or it[1] != "tower":
            break
        g.place_building(it[1], it[2], it[3], along_x=it[4], done=True)
    towers = [b for b in g.buildings.values() if b.kind == "tower"]
    assert len(towers) == 5
    worst = min(sum(1 for t in towers if math.hypot(t.cx - it["x"], t.cy - it["y"]) <= fv.TOWER_R)
                for it in g.bot_ring()["items"])
    print(f"\n{h}v1 built plan: {len(towers)} towers, worst ring segment {worst} in reach")
    assert worst >= 3


# ------------------------------------------------------------------------------- Done means 2: day-1 prep share
def gather_rate(d):
    """N3: units a second one worker brings home from d m."""
    w = fang_maps.WALK_SPEED
    return fv.CARRY / (d / w + fv.LOAD_S + d / (w * fv.CARRY_MULT))


def prep_share(h, v, towers=None):
    """N4: labour for wall + gate + towers + torches (ceil(P/18)) + bell (gathering past the starting stock at the N3
    distances, wood 45 m, stone 105 m, plus build worker-s), over day-1 worker labour after next dawn's upkeep (water
    30 m, berries 60 m)."""
    s0 = 4 * h + 4 * v
    workers = s0 - round(s0 / 4)
    P = 2 * math.pi * (12 + 0.25 * s0)
    walls = math.ceil(P / 4) - 1
    n = towers if towers is not None else math.ceil(P / bp.TOWER_P) + v // 2
    torches = math.ceil(P / 18)
    parts = {"wall": walls, "gate": 1, "tower": n, "torch": torches, "bell": 1}
    wood = sum(fv.COST[k].get("wood", 0) * c for k, c in parts.items())
    stone = sum(fv.COST[k].get("stone", 0) * c for k, c in parts.items())
    build = sum(fv.BUILD_S[k] * c for k, c in parts.items())
    gather = max(0, wood - 200) / gather_rate(45) + max(0, stone - 20) / gather_rate(105)
    up = 2 * (s0 + h)
    upkeep = up / gather_rate(30) + up / gather_rate(60)
    return (gather + build) / (workers * fang_maps.DAY_S - upkeep)


def test_prep_share_matches_n4_and_stays_in_band_with_the_extra_towers():
    assert prep_share(1, 1) == pytest.approx(0.70, abs=0.02)  # N4: 70 / 50 / 40 / 30%
    assert prep_share(1, 6) == pytest.approx(0.50, abs=0.02)
    assert prep_share(6, 6) == pytest.approx(0.40, abs=0.02)
    assert prep_share(6, 1) == pytest.approx(0.30, abs=0.02)
    for h in (4, 5, 6):
        g = seat_game(h, 1)
        s = prep_share(h, 1, towers=g.tower_count())
        print(f"\n{h}v1 prep share with {g.tower_count()} towers: {s:.1%} (was {prep_share(h, 1):.1%})")
        assert 0.30 <= s <= 0.80


# ------------------------------------------------------------------------------- C: TTK (N5) and the counter matrix
def strike_ttk(hp, dps):
    """One strike a second, the first after 1 s."""
    return math.ceil(hp / dps)


def test_n5_ttk_table_from_built_constants():
    from arcade.games.fang import HERO_HP
    want = {3: ((2, 3, 5), 15.93, 5), 5: ((2, 2, 4), 17.93, 6), 8: ((1, 2, 3), 25.93, 8)}
    for L, (kills, archers2, melee4) in want.items():
        d = vampire_damage(L)
        assert tuple(strike_ttk(hp, d) for hp in (fv.WORKER_HP, fv.SOLDIER_HP, HERO_HP)) == kills
        assert t_die(vamp_hp(L, 1), 2) == pytest.approx(archers2, abs=0.01)
        assert math.ceil(vamp_hp(L, 1) / 24) == melee4


def counter_matrix():
    """N10 cells from built numbers: (winner, margin); winner None = even (no side >= 1.2)."""
    from arcade.games.fang_creatures import SPECIES
    bear = SPECIES["bear"]
    bear_dps = bear["dps"]
    bear_dead_2arch = t_die(bear["hp"], 2)  # 27.9 s
    two_bears_wood = WOOD / (2 * bear_dps)  # 15 s
    s0, h = 8, 1  # 1v1
    need = 2 * (s0 + h)  # 18 food a dawn (N3)
    berries = math.ceil(1.5 * s0 / fv.BERRY_BUSH) * fv.BERRY_BUSH  # 15
    herd = min(16, max(6, math.ceil(s0 / 3)))  # 6 animals at 1v1
    hunt = 36  # N3: herd hunting at the default floor, 36 of the 51 a day
    settlers_a_day = (berries + hunt - need) / fv.SETTLER["food"]  # 33 / 20 = 1.65
    vamp_animals = 0.6 * 6  # the vampire's 18 blood a cycle = 0.6 animal, over a 6-cycle match
    m = {
        ("V1", "H1"): ("H", margin(3, 1, 2, WOOD)),  # 64 s breach / 15.9 s to die
        # the bot storm rule: 2 heroes x 0.5 in the nest x 15 s vs L3 blood: under 1.2 either way
        ("V1", "H2"): (None, 2 * 8 * 0.5 * bp.STORM_S / vamp_hp(3, 1)),
        ("V1", "H3"): ("V", 5 / settlers_a_day),  # >= 5 exposed kills a night vs settlers bought a day
        ("V2", "H1"): ("V", bear_dead_2arch / two_bears_wood),  # 27.9 s vs 15 s
        ("V2", "H2"): ("V", bear_dead_2arch / two_bears_wood),  # heroes away: at best H1's 2 archers
        ("V2", "H3"): ("H", (STONE / (2 * bear_dps)) / (bear["hp"] / (2 * fv.BOW_DMG / fv.BOW_CD + 2 * 6))),
        ("V3", "H1"): ("V", need / berries),  # 18 vs 15
        ("V3", "H2"): ("H", need / (need - berries) / 2),  # start stock lasts 18 / 3 = 6 days vs nest named day 2
        ("V3", "H3"): (None, (berries + (herd - vamp_animals) * 12 / 6) / need),  # herd split with the vampire
    }
    return m


def test_counter_matrix_each_strategy_wins_one_cell_and_none_wins_three():
    m = counter_matrix()
    for (vs, hs), (w, x) in m.items():
        if w is None:
            assert x < 1.2, (vs, hs, x)
        else:
            assert x >= 1.2, (vs, hs, w, x)
    for s in ("V1", "V2", "V3"):
        wins = sum(1 for (vs, _), (w, _x) in m.items() if vs == s and w == "V")
        assert 1 <= wins <= 2, s
    for s in ("H1", "H2", "H3"):
        wins = sum(1 for (_, hs), (w, _x) in m.items() if hs == s and w == "H")
        assert 1 <= wins <= 2, s
    print("\n" + "\n".join(f"{k}: {w or 'even'} {x:.2f}" for k, (w, x) in sorted(m.items())))


# ------------------------------------------------------------------------------- B1 / Done means 5: verify8 log
def verify8_run(monkeypatch, seconds=60.0):
    """verify8 at night: an L8 vampire (180 blood, so it lives through most of the run) in a torch's light 14 m from the
    manned tower enchants the boar (a forced success), then stands still under the archer while the boar fights."""
    monkeypatch.setenv("FANG_DEV_SCENARIOS", "1")
    g = fang.Game({"scenario": "verify8"}, random.Random(1))
    g.seat("h0", "Hero", fang.HUMANS)
    g.seat("v0", "Vamp", fang.VAMPIRES)
    g.begin()
    g.t = g.static()["day_s"] + 10
    g.step(0.0)
    v = g.units[g.by_pid["v0"]]
    v.level, v.max = 8, fang.vampire_hp(8, 1, 1)
    v.hp = v.max
    tw = next(b for b in g.buildings.values() if b.kind == "tower")
    boar = next(c for c in g.units.values() if c.kind == fang.CREATURE and c.sub == "boar")
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    a = math.atan2(tw.cy - vy, tw.cx - vx)
    v.x, v.y = g._walkable(tw.cx + 14 * math.cos(a), tw.cy + 14 * math.sin(a))
    boar.x, boar.y = g._walkable(v.x + 2.5 * math.cos(a + 1.2), v.y + 2.5 * math.sin(a + 1.2))
    v.mx = v.my = boar.mx = boar.my = 0.0
    g.place_building("torch", v.x + 1.5, v.y + 1.5, done=True)
    dt = 1 / g.TICK
    for _ in range(3):
        g.step(dt)
    start = g.t
    real = g.rng.random
    g.rng.random = lambda: 0.0
    assert g.start_ritual(v, boar.uid)
    while v.act is not None:
        g.step(dt)
    g.rng.random = real
    while g.t - start < seconds and v.alive:
        t1 = g.t
        g.step(dt)
        if g.t == t1:
            break
    return g, tw, boar, start


def per_source(log):
    out = collections.defaultdict(list)
    for e in log:
        out[(e[1], e[2], e[3])].append(e)
    return out


def window_max(es, w):
    return max(sum(x[5] for x in es if e[0] <= x[0] < e[0] + w - 1e-9) for e in es)


def test_verify8_logs_damage_per_source_and_one_tower_archer_stays_under_4_dps(monkeypatch):
    g, tw, boar, start = verify8_run(monkeypatch)
    assert g.dmg_log and all(len(e) == 6 for e in g.dmg_log)
    src = per_source(g.dmg_log)
    archer = src[(tw.post, fang.SOLDIER, True)]
    assert len(archer) >= 10
    span = g.t - start
    dps = sum(e[5] for e in archer) / span
    assert dps <= fv.BOW_DMG / fv.BOW_CD + 1e-9
    assert window_max(archer, 2.0) <= fv.BOW_DMG
    assert window_max(archer, 10.0) <= 40
    gaps = [b[0] - a[0] for a, b in zip(archer, archer[1:])]
    assert min(gaps) >= fv.BOW_CD - 1e-6  # never a double loose
    boar_hits = src[(boar.uid, fang.CREATURE, False)]
    if boar_hits:
        assert window_max(boar_hits, 1.0) <= 8.0
    print(f"\narcher {dps:.2f} dps over {span:.1f} s ({len(archer)} hits), boar "
          f"{sum(e[5] for e in boar_hits) / max(1, len(boar_hits)):.1f} a strike, 1 strike/s")


def test_the_damage_log_is_off_outside_verify8():
    g = fang.Game({}, random.Random(1))
    assert g.scenario is None and g.dmg_log is None
