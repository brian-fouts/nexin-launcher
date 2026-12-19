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
from arcade.games.fang_vampire import BUILDING_MULT, WING_LEVEL, k_v, vampire_damage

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


# ------------------------------------------------------------------------------- N17: soldier weapons (WP2 / WP5)
def test_n17_weapon_constants_equal_the_table():  # Done means 1
    W = fv.WEAPONS
    assert set(W) == {"bow", "sword", "axe", "pike"}
    row = {k: (w["blow"], w["every"], w["first"], w["reach"], w["stop"], w["guard"], w["beast"], w["code"], w["cost"])
           for k, w in W.items()}
    assert row == {
        "bow": (8, 2.0, 1.43, 25.0, None, 1.0, 1.0, 6, {"wood": 20}),
        "sword": (6, 1.0, 1.0, 2.0, 2.0, 0.85, 1.0, 10, {"wood": 10, "stone": 5}),
        "axe": (14, 2.0, 2.0, 2.0, 2.0, 1.0, 1.0, 11, {"wood": 10, "stone": 5}),
        "pike": (5, 1.0, 1.0, 3.0, 2.8, 1.0, 2.0, 12, {"wood": 20}),
    }
    assert (fv.BOW_DMG, fv.BOW_CD, fv.BOW_R, fv.TOWER_R, fv.HIT_STILL) == (8, 2.0, 25.0, 30.0, 0.95)  # bow = archer
    assert fv.ARM_S == 5.0 and (fv.WORKER_HP, fv.SOLDIER_HP) == (30, 50)
    assert {k: w["window"] for k, w in W.items()} == {"bow": fv.SHOOT_S, "sword": 0.6, "axe": 1.2, "pike": 0.6}
    assert {k: fv.storm_total(k) for k in W} == pytest.approx({"axe": 98, "sword": 90, "pike": 75, "bow": 53.2})


def n17_ttk(level, w):
    """N5 with weapons: seconds a level-L vampire (k_V 1, claws, 1 strike/s) needs for one 50 HP soldier."""
    return math.ceil(fv.SOLDIER_HP / (vampire_damage(level) * fv.WEAPONS[w]["guard"]))


def n17_four_kill(level, w):
    """4 of one weapon on a vampire that does not fight back: seconds to its blood (whole blows; bows 7.6 a shot)."""
    hp, s = vamp_hp(level, 1), fv.WEAPONS[w]
    blow = s["blow"] * (fv.HIT_STILL if w == "bow" else 1.0)
    first = FIRST_ARROW if w == "bow" else s["first"]
    n = math.ceil(hp / (4 * blow) - 1e-9)
    return first + (n - 1) * s["every"]


def n17_fight(hp, d, squad, wings=0, beast=False, bows_from=None):
    """N17 model (whole blows, simultaneous blows all land, the foe claws the soldier it kills in the fewest blows
    first). One foe of `hp`, a claw / bite of `d` a second from 1 s; `wings` 1 = N15 strike (0.5 D, lands 0.5 s, every
    4 s) on the claw target, 2 = + sweep (0.5 D every 10 s, all in 2.2 m but pikes not its target). `beast`: the pike's
    x2. `bows_from`: the first arrow (FIRST_ARROW; 0 for posted bows already shooting at a breach).
    Returns ("W", t, lost) or ("L", share of hp dealt)."""
    bows_from = FIRST_ARROW if bows_from is None else bows_from
    hps = [float(fv.SOLDIER_HP)] * len(squad)
    ev = collections.defaultdict(list)  # t -> [("s", i) soldier blow, ("c",) claw, ("w",) strike, ("x",) sweep]
    end = 60.0
    for i, w in enumerate(squad):
        s = fv.WEAPONS[w]
        t = bows_from if w == "bow" else s["first"]
        while t <= end:
            ev[round(t, 3)].append(("s", i))
            t += s["every"]
    for k in range(1, int(end) + 1):
        ev[float(k)].append(("c",))
    if wings:
        for k in range(0, int(end), 4):
            ev[round(k + 0.5, 3)].append(("w",))
    if wings >= 2:
        for k in range(0, int(end), 10):
            ev[round(k + 0.5, 3)].append(("x",))
    dealt, target = 0.0, None
    guard = [fv.WEAPONS[w]["guard"] for w in squad]

    def pick():
        alive = [i for i in range(len(squad)) if hps[i] > 0]
        return min(alive, key=lambda i: (math.ceil(hps[i] / (d * guard[i]) - 1e-9), i)) if alive else None

    for t in sorted(ev):
        if target is None or hps[target] <= 0:
            target = pick()
        if target is None:
            break
        hit = [0.0] * len(squad)
        for e in ev[t]:
            if e[0] == "s" and hps[e[1]] > 0:
                w = squad[e[1]]
                s = fv.WEAPONS[w]
                dealt += s["blow"] * (fv.HIT_STILL if w == "bow" else 1.0) * (s["beast"] if beast else 1.0)
            elif e[0] == "c":
                hit[target] += d * guard[target]
            elif e[0] == "w":
                hit[target] += 0.5 * d * guard[target]
            elif e[0] == "x":
                for i, w in enumerate(squad):
                    if hps[i] > 0 and (w != "pike" or i == target):
                        hit[i] += 0.5 * d * guard[i]
        for i in range(len(squad)):
            hps[i] -= hit[i]
        if dealt >= hp - 1e-9:
            return ("W", t, sum(1 for x in hps if x <= 0))
        if all(x <= 0 for x in hps):
            return ("L", dealt / hp)
    return ("L", dealt / hp)


SQUADS = {"4 bows": ["bow"] * 4, "4 swords": ["sword"] * 4, "4 axes": ["axe"] * 4, "4 pikes": ["pike"] * 4,
          "2 swords + 2 axes": ["sword", "sword", "axe", "axe"], "1 of each": ["bow", "sword", "axe", "pike"]}


def n17_fight_table():
    rows = {}
    for L in range(3, 9):
        for wings in ((0, 1) if L >= WING_LEVEL else (0,)):  # N15 one stage (2026-12-19): wings at L7, strike + sweep
            rows[(L, wings)] = {k: n17_fight(vamp_hp(L, 1), vampire_damage(L), sq, wings=2 * wings)
                                for k, sq in SQUADS.items()}
    return rows


def fmt(r):
    return f"W {r[1]:g} s -{r[2]}" if r[0] == "W" else f"L {r[1]:.0%}"


def score(r):
    """Better result first: a win (sooner, fewer lost), else the bigger share dealt."""
    return (1, -r[1], -r[2]) if r[0] == "W" else (0, r[1], 0)


def best(rs):
    return max(rs, key=lambda k: score(rs[k]))


BEAR_SQUAD = {"pike": ["bow", "bow", "pike", "pike"], "axe": ["bow", "bow", "axe", "axe"],
              "sword": ["bow", "bow", "sword", "sword"]}


def n17_bear_breach():
    """V2/H3 with weapons: 2 posted bows (already shooting) + 2 of X at the breach against the bear."""
    from arcade.games.fang_creatures import SPECIES
    bear = SPECIES["bear"]
    out = {}
    for w, sq in BEAR_SQUAD.items():
        r = n17_fight(bear["hp"], bear["dps"], sq, beast=True, bows_from=0.0)
        out[w] = (r, STONE / (2 * bear["dps"]) / r[1] if r[0] == "W" else 0.0)
    return out


def n17_viability():
    """N17 choice viability: the best weapon in each of the 10 situations, from the model."""
    from arcade.games.fang_creatures import SPECIES
    ft = n17_fight_table()
    one = {k: v for k, v in ft[(3, 0)].items() if k.startswith("4 ")}

    def fours(L, wings):
        return {k: v for k, v in ft[(L, wings)].items() if k.startswith("4 ")}

    def name(k):
        return {"4 bows": "bow", "4 swords": "sword", "4 axes": "axe", "4 pikes": "pike"}[k]

    storm = {w: 0.5 * (120 + fv.storm_total(w)) / vamp_hp(3, 1) for w in fv.WEAPONS}
    bear = n17_bear_breach()
    wolf = {w: n17_fight(SPECIES["wolf"]["hp"], SPECIES["wolf"]["dps"], [w], beast=True) for w in ("sword", "axe", "pike")}
    boar = {w: n17_fight(SPECIES["boar"]["hp"], SPECIES["boar"]["dps"], [w, w], beast=True) for w in ("sword", "axe", "pike")}
    return {
        1: "bow", 2: "bow",  # the only weapon that posts / the only one past 3 m
        3: name(best(one)),
        4: name(best(fours(6, 0))),
        5: name(best(fours(7, 0))),  # N15 retune: open fight vs L7-8 with the sweep cooling / hands busy, claws only
        6: max(storm, key=storm.get),
        7: max(bear, key=lambda w: bear[w][1]),
        8: max(wolf, key=lambda w: (score(wolf[w]), score(boar[w]))),
        9: name(best(fours(7, 1))),
        10: name(best(fours(8, 1))),
    }


def test_n17_tables_ttk_four_kill_fights_and_choice_viability():  # Done means 4
    for L, (bap, sword) in {3: (3, 4), 5: (2, 3), 8: (2, 2)}.items():
        assert [n17_ttk(L, w) for w in ("bow", "axe", "pike")] == [bap] * 3 and n17_ttk(L, "sword") == sword
    want4 = {"bow": (7.93, 9.93, 11.93), "sword": (5, 6, 8), "axe": (4, 6, 8), "pike": (6, 7, 9)}
    for w, ts in want4.items():
        assert tuple(round(n17_four_kill(L, w), 2) for L in (3, 5, 8)) == ts, w
    ft = n17_fight_table()
    print("\nN17 4-soldier fight (k_V 1): " + " | ".join(SQUADS))
    for (L, wings), rs in ft.items():
        print(f"L{L} {'wings' if wings else 'claws'}: " + " | ".join(fmt(rs[k]) for k in SQUADS))
    # = the N17 table cell for cell, but L7 wings 4 pikes: 48% (the N15 recompute note: the claw target stands in
    # wing reach; the table's 61% kept every pike out of the sweep)
    want = {
        (3, 0): "W 11.93 s -3|W 5 s -1|W 6 s -2|W 6 s -2|W 6 s -2|W 6 s -2",
        (4, 0): "L 89%|W 6 s -2|W 6 s -2|W 8 s -2|W 6 s -2|W 7 s -2",
        (5, 0): "L 56%|W 7 s -2|W 8 s -4|L 74%|W 9 s -3|L 89%",
        (6, 0): "L 51%|W 8 s -2|L 93%|L 67%|L 96%|L 80%",
        (7, 0): "L 46%|L 73%|L 85%|L 61%|L 81%|L 69%",
        (7, 1): "L 28%|L 51%|L 51%|L 48%|L 57%|L 46%",
        (8, 0): "L 42%|L 67%|L 78%|L 56%|L 74%|L 63%",
        (8, 1): "L 17%|L 47%|L 31%|L 39%|L 32%|L 35%",
    }
    assert {k: "|".join(fmt(rs[q]) for q in SQUADS) for k, rs in ft.items()} == want
    v = n17_viability()
    print("N17 choice viability: " + ", ".join(f"{k} {w}" for k, w in v.items()))
    # rows 1-8 and 10 as N17 (row 4 vs L5-6 claws: sword; row 5 retuned, L7-8 claws only: axe 85 / 78% dealt); row 9
    # (L7 sweep) follows the 48% above: sword / axe 51% edge the pikes
    assert {k: w for k, w in v.items() if k != 9} == {1: "bow", 2: "bow", 3: "sword", 4: "sword", 5: "axe", 6: "axe",
                                                      7: "pike", 8: "pike", 10: "sword"}
    counts = collections.Counter(v.values())
    assert set(counts) == set(fv.WEAPONS) and max(counts.values()) <= 4


def test_n17_storm_and_counter_matrix_with_weapons_keep_every_winner():  # Done means 4, N10
    l3 = vamp_hp(3, 1)
    storm = {w: round(0.5 * (120 + fv.storm_total(w)) / l3, 2) for w in fv.WEAPONS}
    print(f"\nN17 V1/H2 storm margins: {storm}")
    assert 1.04 <= storm["axe"] < 1.2 and storm["sword"] == 1.0 and storm["bow"] == 0.82
    bear = n17_bear_breach()
    print("N17 V2/H3 bear at a breach: " + ", ".join(f"{w} {fmt(r)} -> {m:.2f}" for w, (r, m) in bear.items()))
    assert all(m >= 3.4 for _r, m in bear.values())
    assert bear["pike"][1] == pytest.approx(STONE / 20 / 8)  # 5.63: bear dead in 8 s, one pike lost
    m = counter_matrix()
    m[("V1", "H2")] = (None, max(storm.values()))
    m[("V2", "H3")] = ("H", min(x for _r, x in bear.values()))
    for (vs, hs), (w, x) in m.items():
        assert (w is None and x < 1.2) or (w is not None and x >= 1.2), (vs, hs, x)
    assert {k: w for k, (w, _x) in m.items()} == {k: w for k, (w, _x) in counter_matrix().items()}


# ------------------------------------------------------------------------------- N17b: the pike swing (multi-foe)
def n17b_fight(foes, squad, swing=True, bows_from=None, order=None, immortal=False):
    """N17b model (docs/arcade/of-fire-and-fang.md N17b): the N17 model with several foes. `foes` [(hp, d, beast)];
    every foe bites / claws from 1 s each second, keeps the soldier it kills in the fewest blows (ties: lowest index)
    until it dies; bows and thrusters focus foes in `order`; a pike with `swing` hits every living foe (at most
    SWING_MAX) for swing_blow (x beast) when >= SWING_MIN are alive (all foes in reach), else thrusts. Simultaneous
    blows all land. `immortal`: the soldiers never die (the n = 1..4 table counts damage taken).
    Returns (("W", t, lost) or ("L", share of all foe hp dealt), damage taken, first kill t)."""
    bows_from = FIRST_ARROW if bows_from is None else bows_from
    order = list(range(len(foes))) if order is None else list(order)
    P = fv.WEAPONS["pike"]
    hps = [float(fv.SOLDIER_HP)] * len(squad)
    fh = [float(h) for h, _d, _b in foes]
    guard = [fv.WEAPONS[w]["guard"] for w in squad]
    ev = collections.defaultdict(list)
    end = 60.0
    for i, w in enumerate(squad):
        s = fv.WEAPONS[w]
        t = bows_from if w == "bow" else s["first"]
        while t <= end:
            ev[round(t, 3)].append(i)
            t += s["every"]
    for k in range(1, int(end) + 1):
        ev.setdefault(float(k), [])
    tg = [None] * len(foes)
    taken, first_kill = 0.0, None

    def pick(j):
        alive = [i for i in range(len(squad)) if hps[i] > 0 or immortal]
        return min(alive, key=lambda i: (math.ceil(hps[i] / (foes[j][1] * guard[i]) - 1e-9), i)) if alive else None

    for t in sorted(ev):
        live = [j for j in range(len(foes)) if fh[j] > 0]
        focus = next((j for j in order if fh[j] > 0), None)
        dmg, hit = [0.0] * len(foes), [0.0] * len(squad)
        for i in ev[t]:
            if hps[i] <= 0 and not immortal:
                continue
            w = squad[i]
            s = fv.WEAPONS[w]
            if w == "pike" and swing and len(live) >= fv.SWING_MIN:
                for j in live[:fv.SWING_MAX]:
                    dmg[j] += P["swing_blow"] * (s["beast"] if foes[j][2] else 1.0)
            elif focus is not None:
                dmg[focus] += s["blow"] * (fv.HIT_STILL if w == "bow" else 1.0) * (s["beast"] if foes[focus][2] else 1.0)
        if t == int(t) and t >= 1:
            for j in live:
                if tg[j] is None or (hps[tg[j]] <= 0 and not immortal):
                    tg[j] = pick(j)
                if tg[j] is not None:
                    hit[tg[j]] += foes[j][1] * guard[tg[j]]
        for i in range(len(squad)):
            hps[i] -= hit[i]
            taken += hit[i]
        for j in range(len(foes)):
            fh[j] -= dmg[j]
            if fh[j] <= 0 < fh[j] + dmg[j] and first_kill is None:
                first_kill = t
        if all(x <= 0 for x in fh):
            return ("W", t, 0 if immortal else sum(1 for x in hps if x <= 0)), taken, first_kill
        if not immortal and all(x <= 0 for x in hps):
            break
    dealt = sum(min(h, h - max(x, 0.0)) for (h, _d, _b), x in zip(foes, fh))
    return ("L", dealt / sum(h for h, _d, _b in foes)), taken, first_kill


def n17b_best(foes, squad, swing=True, bows_from=None):
    """Best focus order per weapon (every order of the foes tried, the best result kept)."""
    import itertools
    return max((n17b_fight(foes, squad, swing, bows_from, order)[0] for order in itertools.permutations(range(len(foes)))),
               key=score)


def n17b_rows():
    """N17b rows 11-12 and the two check rows: per weapon (2 of X), the pike with and without its swing."""
    from arcade.games.fang_creatures import SPECIES
    wolf = (SPECIES["wolf"]["hp"], SPECIES["wolf"]["dps"], True)
    boar = (SPECIES["boar"]["hp"], SPECIES["boar"]["dps"], True)

    def vamp(L):
        return (vamp_hp(L, 1), vampire_damage(L), False)

    situations = {11: ([wolf, wolf], [], None), 12: ([vamp(3), wolf, wolf], ["bow", "bow"], 0.0),
                  "L3 boar": ([vamp(3), boar, wolf], ["bow", "bow"], 0.0), "L5": ([vamp(5), wolf, wolf], ["bow", "bow"], 0.0)}
    out = {}
    for k, (foes, bows, bf) in situations.items():
        r = {w: n17b_best(foes, bows + [w, w], swing=False, bows_from=bf) for w in ("sword", "axe", "pike")}
        r["pike swing"] = n17b_best(foes, bows + ["pike", "pike"], swing=True, bows_from=bf)
        if k == 12:
            r["4 bows"] = n17b_best(foes, ["bow"] * 4, bows_from=bf)
        out[k] = r
    return out


def test_n17b_swing_constants_and_the_threshold_math():  # Done means 1; N17b table
    P = fv.WEAPONS["pike"]
    assert (P["swing_blow"], P["swing_every"], P["arc"], P["swing_contact"]) == (4, 1.0, 120.0, 0.45)
    assert "swing_first" not in P and P["swing_every"] == P["every"]  # one cadence, one next_strike (C3)
    assert (fv.SWING_MIN, fv.SWING_MAX) == (2, 6) and fv.SWING_COS == pytest.approx(0.5)
    # b / e >= 2p / (n + 1): the swing is no worse than a focused thrust from n = 2 (4 >= 3.33), never at n = 1 (4 < 5)
    b, e, p = P["swing_blow"], P["swing_every"], P["blow"]
    ratio = {n: round((n * e / b) / (n * (n + 1) / 2 / p), 2) for n in (1, 2, 3, 4)}
    print(f"\nN17b swing / thrust foe-seconds: {ratio}")
    assert ratio == {1: 1.25, 2: 0.83, 3: 0.62, 4: 0.5}


def test_n17b_one_pike_vs_n_wolves_table():  # Done means 3: thrust vs swing, n = 1..4
    from arcade.games.fang_creatures import SPECIES
    wolf = (SPECIES["wolf"]["hp"], SPECIES["wolf"]["dps"], True)
    rows = {}
    for n in (1, 2, 3, 4):
        th, th_taken, th_first = n17b_fight([wolf] * n, ["pike"], swing=False, immortal=True)
        sw, sw_taken, sw_first = n17b_fight([wolf] * n, ["pike"], swing=True, immortal=True)
        rows[n] = ((th_first, th[1], th_taken), (sw_first, sw[1], sw_taken))
    print("\nN17b one pike vs n wolves (first kill s / all dead s / damage taken), thrust | swing:")
    for n, (th, sw) in rows.items():
        print(f"  n={n}: {th[0]:g} / {th[1]:g} / {th[2]:g} | {sw[0]:g} / {sw[1]:g} / {sw[2]:g}")
    assert rows == {1: ((6, 6, 42), (6, 6, 42)),  # one foe: the swing is never chosen (threshold 2)
                    2: ((6, 12, 126), (8, 8, 112)), 3: ((6, 18, 252), (8, 8, 168)), 4: ((6, 24, 420), (8, 8, 224))}
    # a swing forced at n = 1 (8 blows of 8) would take more than the thrust: one foe always gets the thrust
    one = 1 + (math.ceil(wolf[0] / (2 * fv.WEAPONS["pike"]["swing_blow"])) - 1) * 1.0
    assert one * wolf[1] == 56 > rows[1][0][2]
    for n in (2, 3, 4):
        assert rows[n][1][2] < rows[n][0][2]


def test_n17b_rows_11_12_and_the_checks():  # Done means 3
    r = n17b_rows()
    print("\nN17b rows (sword | axe | pike thrust | pike swing):")
    for k, rs in r.items():
        print(f"  {k}: " + " | ".join(f"{w} {fmt(x)}" for w, x in rs.items()))
    got = {k: {w: fmt(x) for w, x in rs.items()} for k, rs in r.items()}
    assert got[11] == {"sword": "L 95%", "axe": "L 73%", "pike": "W 7 s -1", "pike swing": "W 4 s -1"}
    assert got[12] == {"sword": "L 60%", "axe": "L 59%", "pike": "L 69%", "pike swing": "W 8 s -3", "4 bows": "L 47%"}
    assert got["L5"] == {"sword": "L 48%", "axe": "L 53%", "pike": "L 55%", "pike swing": "L 86%"}
    # check row L3 vampire + boar + wolf: the design table (sword 45%, pike thrust 56%) used one focus order per cell;
    # best order per weapon gives sword 47%, pike thrust 59%. Its point holds either way: every weapon loses, the
    # swinging pikes deal the most (93%)
    assert got["L3 boar"]["pike swing"] == "L 93%" and got["L3 boar"]["axe"] == "L 47%"
    assert all(x[0] == "L" for x in r["L3 boar"].values())
    assert max(r["L3 boar"], key=lambda w: score(r["L3 boar"][w])) == "pike swing"


def test_n17b_choice_viability_12_rows_each_weapon_best_somewhere_pike_at_most_4():  # Done means 3
    v = n17_viability()  # rows 1-10, unchanged by the swing (one foe in the arc = the thrust)
    r = n17b_rows()
    for k in (11, 12):
        v[k] = "pike" if score(r[k]["pike swing"]) > max(score(r[k][w]) for w in ("sword", "axe")) else \
            max(("sword", "axe"), key=lambda w: score(r[k][w]))
    print(f"\nN17b choice viability: {v}")
    assert v[11] == v[12] == "pike"
    counts = collections.Counter(v.values())
    assert set(counts) == set(fv.WEAPONS) and counts["pike"] <= 4 and max(counts.values()) <= 4


@pytest.mark.parametrize("h,v", MIXES)
def test_n17_start_kit_puts_a_bow_on_every_planned_tower_in_every_mix(h, v):  # Done means 3
    g = seat_game(h, v)
    soldiers = [u for u in g.units.values() if u.kind == fang.SOLDIER]
    bows = [u for u in soldiers if u.w == "bow"]
    assert len(bows) == min(len(soldiers), g.tower_count()) and len(bows) >= g.tower_count()
    assert all(u.w == "sword" for u in soldiers if u not in bows)
    if (h, v) == (1, 1):
        assert len(bows) == 2 and len(soldiers) == 2


# ------------------------------------------------------------------------------- N15 W4: the wings (one stage at L7)
def wing_ttk(hp, d, sweep=True, strike=True):
    """N15: seconds to kill one foe of `hp` with claws (D every 1 s from 1 s) plus the wing strike (0.5 D at 0.5 s,
    every 4 s) and the sweep (0.5 D at 0.5 s, every 10 s) on the claw target; whole hits."""
    ev = [(float(k), d) for k in range(1, 61)]
    if strike:
        ev += [(k + 0.5, 0.5 * d) for k in range(0, 60, 4)]
    if sweep:
        ev += [(k + 0.5, 0.5 * d) for k in range(0, 60, 10)]
    dealt = 0.0
    for t, x in sorted(ev):
        dealt += x
        if dealt >= hp - 1e-9:
            return t
    return math.inf


def test_n15_ttk_table_l5_l6_claws_l7_l8_wings():  # Done means 5
    from arcade.games.fang import HERO_HP
    foes = (fv.WORKER_HP, fv.SOLDIER_HP, HERO_HP)

    def row(L, wings, sweep=True):
        d = vampire_damage(L)
        return tuple(wing_ttk(hp, d, sweep=sweep, strike=wings) if wings else strike_ttk(hp, d) for hp in foes)

    table = {"L5 claws": row(5, False), "L6 claws": row(6, False), "L7 wings": row(7, True), "L8 wings": row(8, True),
             "L7 strike alone": row(7, True, sweep=False), "L8 strike alone": row(8, True, sweep=False)}
    print("\nN15 TTK worker / soldier / hero (s): " + ", ".join(f"{k} {v}" for k, v in table.items()))
    assert table == {"L5 claws": (2, 2, 4), "L6 claws": (2, 2, 3), "L7 wings": (0.5, 1, 2), "L8 wings": (0.5, 1, 2),
                     "L7 strike alone": (1, 2, 3), "L8 strike alone": (1, 1, 2)}
    assert row(7, False) == (1, 2, 3)  # strike alone at L7 = the claws: why the sweep ships at L7 (N15 retune)


SWEEP_CATCH = 4  # N15: a sweep in a huddle catches the claw target and up to 3 more (the front arc; "2 or 4")


def huddle_fight(level, wings):
    """N15 lit 1v1 huddle (hero 8, 2 swords 6 x0.85 guard, 8 workers 3: 44 dps, all in reach, blows every 1 s from 1 s,
    simultaneous blows all land), the vampire taking the weakest first. Returns (seconds to its death, humans dead
    before that second)."""
    from arcade.games.fang import HERO_HP
    d, hp = vampire_damage(level), vamp_hp(level, 1)
    foes = [(HERO_HP, 8.0, 1.0)] + [(fv.SOLDIER_HP, 6.0, 0.85)] * 2 + [(fv.WORKER_HP, 3.0, 1.0)] * 8
    assert sum(f[1] for f in foes) == 44
    hps = [float(f[0]) for f in foes]
    ev = collections.defaultdict(list)
    for k in range(1, 61):
        ev[float(k)] += ["c", "s"]
    if wings:
        for k in range(0, 60, 4):
            ev[k + 0.5].append("w")
        for k in range(0, 60, 10):
            ev[k + 0.5].append("x")
    dealt, tg = 0.0, None

    def order():
        alive = [i for i in range(len(foes)) if hps[i] > 0]
        return sorted(alive, key=lambda i: (math.ceil(hps[i] / (d * foes[i][2]) - 1e-9), i))

    for t in sorted(ev):
        if tg is None or hps[tg] <= 0:
            o = order()
            tg = o[0] if o else None
        if tg is None:
            break
        hit = [0.0] * len(foes)
        for e in ev[t]:
            if e == "s":
                dealt += sum(f[1] for i, f in enumerate(foes) if hps[i] > 0)
            elif e == "c":
                hit[tg] += d * foes[tg][2]
            elif e == "w":
                hit[tg] += 0.5 * d * foes[tg][2]
            else:
                for i in [tg] + [i for i in order() if i != tg][:SWEEP_CATCH - 1]:
                    hit[i] += 0.5 * d * foes[i][2]
        before = sum(1 for x in hps if x <= 0)
        for i in range(len(foes)):
            hps[i] -= hit[i]
        if dealt >= hp - 1e-9:
            return t, before
    return math.inf, sum(1 for x in hps if x <= 0)


def test_n15_lit_huddle_still_kills_the_vampire_at_l5_l7_l8():  # Done means 7
    rows = {5: huddle_fight(5, False), 7: huddle_fight(7, True), 8: huddle_fight(8, True), "8 claws": huddle_fight(8, False)}
    print(f"\nN15 lit huddle (s to die, humans taken): {rows}")
    assert rows[5][0] == 4 and rows[7][0] == 5 and rows[8][0] == 6
    assert rows[8][1] <= 6 and rows["8 claws"][1] == 4  # wings take 2 more first (4 -> 6)


def _engaged_fight(guard):
    """An L7 vampire clawing a (sturdy) sword in front while a second sword strikes it from behind, 6 game seconds, wings on;
    `guard` False takes the guard out (GUARD_P 0). Returns (blood each tick, both swords' HP, the RNG state)."""
    from arcade.games import fang_vampire as fvp
    g = fang.Game({}, random.Random(5))
    g.seat("h0", "Hero", fang.HUMANS)
    g.seat("v0", "Vamp", fang.VAMPIRES)
    g.begin()
    g.wings = True
    g.t = g.static()["day_s"] + 10
    g.step(0.0)
    v = g.units[g.by_pid["v0"]]
    v.level, v.max = 7, g.vampire_max(7)
    v.hp = v.max
    sw = [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)][:2]
    for u in [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER) and u not in sw]:
        g.units.pop(u.uid)
    x0, y0 = 150.0, 500.0
    h = g.units[g.by_pid["h0"]]
    h.x, h.y = x0 + 60, y0
    for u, dx in zip(sw, (1.8, -1.8)):
        u.kind, u.w, u.hp, u.max = fang.SOLDIER, "sword", 50, 50
        u.x, u.y, u.job, u.path = x0 + dx, y0, ("hold", x0 + dx, y0), []
    v.x, v.y = x0, y0
    assert g.place_building("torch", x0, y0 + 2.5, done=True) is not None  # lit: the swords see it
    g.step(0.0)
    sw[0].hp = sw[0].max = 10000  # the claws stay busy all run (an engaged fight)
    v.a = 0.0  # facing the front sword: the rear sword 180 degrees behind
    v.target, v.next_strike = sw[0].uid, g.t + 1.0
    sw[1].target, sw[1].next_strike = v.uid, g.t + 1.0
    real = fvp.GUARD_P
    fvp.GUARD_P = real if guard else 0.0
    try:
        out = []
        for _ in range(120):
            v.x, v.y = x0, y0
            g.step(0.05)
            out.append(round(v.hp, 6))
    finally:
        fvp.GUARD_P = real
    return out, [round(u.hp, 6) for u in sw], g.rng.getstate()


def test_n15_engaged_fights_are_identical_with_the_guard_on_and_off():  # Done means 13
    """Every fight table starts engaged (the claws busy), where the guard is off by rule: the built game gives the
    same blood curve, the same losses and the same RNG stream with the guard on and off. The 4-soldier table, the
    huddle, N8 (arrows only) and N10 are formulas that hold no guard term, so they are the same tables either way."""
    on, off = _engaged_fight(True), _engaged_fight(False)
    assert on == off
    assert on[0][0] - on[0][-1] >= 5 * 6  # the rear sword's blows landed (never turned while the claws fight)
