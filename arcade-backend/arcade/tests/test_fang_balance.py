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

from arcade.games import fang, fang_botplan as bp, fang_maps, fang_night
from arcade.games import fang_skills as sk, fang_village as fv, fang_visit as fvi
from arcade.games.fang_vampire import BUILDING_MULT, WING_LEVEL, k_v, vampire_damage

FLIGHT_S = 0.5  # ~15 m at ARROW_SPEED 30 m/s
FIRST_ARROW = fv.LOOSE_S + FLIGHT_S  # 1.93 s
MIXES = [(h, v) for h in range(1, 7) for v in range(1, 7)]


def vamp_hp(level, kv):
    return (60 + 15 * level) * kv


def t_die(hp, archers, hit=fv.HIT_STILL, s=0.0):
    """`s` here and below: the weapon skill of every soldier (VS item 3)."""
    hits = math.ceil(hp / fv.BOW_DMG)
    return FIRST_ARROW + sum(sk.arrow_wait(n, s) for n in range(1, math.ceil(hits / hit / archers)))


def breach(wall_hp, dps):
    return math.ceil(wall_hp / dps)


def margin(level, kv, archers, wall_hp, s=0.0):
    return breach(wall_hp, BUILDING_MULT * vampire_damage(level, kv)) / t_die(vamp_hp(level, kv), archers, s=s)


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
        assert g.tower_count() == math.ceil(2 * math.pi * g.enclosure_r() / 24) == 4  # step 5: r = 10 + 0.15 S0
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
    assert len(towers) == g.tower_count()
    worst = min(sum(1 for t in towers if math.hypot(t.cx - it["x"], t.cy - it["y"]) <= fv.TOWER_R)
                for it in g.bot_ring()["items"])
    print(f"\n{h}v1 built plan: {len(towers)} towers, worst ring segment {worst} in reach")
    assert worst >= 3


# ------------------------------------------------------------------------------- Done means 2: day-1 prep share
def gather_rate(d):
    """N3: units a second one worker brings home from d m."""
    w = fang_maps.WALK_SPEED
    return fv.CARRY / (d / w + fv.LOAD_S + d / (w * fv.CARRY_MULT))


_DIST = {}


def map_distances():
    """Step 5: the gather distances of the built map (path m from the storehouse): nearest wood, the quarry, the
    nearest berries, water (fang_maps.validate's review numbers). The N3/N4 brief assumed 45 / 105 / 60 / 30 m."""
    if not _DIST:
        _e, rep = fang_maps.validate(fang_maps.MAPS[fang_maps.DEFAULT_MAP], (0,))
        res = rep["resources"]
        _DIST.update(wood=min(r["from_store_m"] for r in res if r["kind"] == "wood"),
                     stone=min(r["from_store_m"] for r in res if r["kind"] == "stone" and not r["face"]),
                     berries=min(r["from_store_m"] for r in res if r["kind"] == "berries"),
                     water=rep["water"]["path_m"])
    return _DIST


N3 = {"wood": 45.0, "stone": 105.0, "berries": 60.0, "water": 30.0}


def prep_share(h, v, towers=None, dist=N3):
    """N4: labour for wall + gate + towers + torches (ceil(P/18)) + bell (gathering past the starting stock at the
    `dist` distances, N3 by default: wood 45 m, stone 105 m, plus build worker-s), over day-1 worker labour after next
    dawn's upkeep (water 30 m, berries 60 m). The ring is the step 5 enclosure (10 + 0.15 S0)."""
    s0 = 4 * h + 4 * v
    workers = s0 - round(s0 / 4)
    P = 2 * math.pi * fang_maps.enclosure_r(s0)
    walls = math.ceil(P / 4) - 1
    n = towers if towers is not None else math.ceil(P / bp.TOWER_P) + v // 2
    torches = math.ceil(P / 18)
    parts = {"wall": walls, "gate": 1, "tower": n, "torch": torches, "bell": 1}
    wood = sum(fv.COST[k].get("wood", 0) * c for k, c in parts.items())
    stone = sum(fv.COST[k].get("stone", 0) * c for k, c in parts.items())
    build = sum(fv.BUILD_S[k] * c for k, c in parts.items())
    gather = max(0, wood - 200) / gather_rate(dist["wood"]) + max(0, stone - 20) / gather_rate(dist["stone"])
    up = 2 * (s0 + h)
    upkeep = up / gather_rate(dist["water"]) + up / gather_rate(dist["berries"])
    # step 10: a human village is in the light by nightfall, each worker leaving >= 20 s early (fang_night)
    day = fang_maps.DAY_S - fang_night.LEAVE_MIN
    return (gather + build) / (workers * day - upkeep)


def test_prep_share_on_the_small_map_stays_under_n4_and_in_band_with_the_extra_towers():
    """Step 5: the smaller ring and the shorter trips only free labour (never starve the economy): each mix's day-1
    prep share on the built map is at most its N4 value (70 / 50 / 40 / 30%) and at least 5% (R2: was 10% at carry 6)."""
    d = map_distances()
    rows = []
    for (h, v), n4 in (((1, 1), 0.70), ((1, 6), 0.50), ((6, 6), 0.40), ((6, 1), 0.30)):
        s = prep_share(h, v, dist=d)
        rows.append((h, v, round(prep_share(h, v), 3), round(s, 3)))
        # floor 5% (game-designer R2, 2026-12-20): carry 12 halves the gather part; the ring is still never free
        assert 0.05 <= s <= n4 + 0.02, rows[-1]
    print(f"\nmap distances {d}\n(H, V, N3-distance share, map share) {rows}")
    for h in (4, 5, 6):
        g = seat_game(h, 1)
        s = prep_share(h, 1, towers=g.tower_count(), dist=d)
        print(f"{h}v1 prep share with {g.tower_count()} towers: {s:.1%}")
        assert 0.05 <= s <= 0.80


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


def counter_matrix(s=0.0):
    """N10 cells from built numbers: (winner, margin); winner None = even (no side >= 1.2)."""
    from arcade.games.fang_creatures import SPECIES
    bear = SPECIES["bear"]
    bear_dps = bear["dps"]
    bear_dead_2arch = t_die(bear["hp"], 2, s=s)  # 27.9 s
    two_bears_wood = WOOD / (2 * bear_dps)  # 15 s
    s0, h = 8, 1  # 1v1
    need = 2 * (s0 + h)  # 18 food a dawn (N3)
    berries = math.ceil(1.5 * s0 / fv.BERRY_BUSH) * fv.BERRY_BUSH  # 15
    herd = min(16, max(6, math.ceil(s0 / 3)))  # 6 animals at 1v1
    hunt = 36  # N3: herd hunting at the default floor, 36 of the 51 a day
    settlers_a_day = (berries + hunt - need) / fv.SETTLER["food"]  # at the full price (starting size): 33 / 20 = 1.65
    vamp_animals = 0.6 * 6  # the vampire's 18 blood a cycle = 0.6 animal, over a 6-cycle match
    m = {
        ("V1", "H1"): ("H", margin(3, 1, 2, WOOD, s)),  # 64 s breach / 15.9 s to die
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


def settlers_bought(surplus, n, s0):
    """Settlers a day's food surplus buys from strength n at the comeback price, each one dearer (SD1 item 2); the last
    one as a fraction."""
    k = 0
    while surplus >= (cost := fv.settler_price(n + k, s0)["food"]):
        surplus -= cost
        k += 1
    return k + surplus / cost


# SD1 table 2: heroes, S0, food a day from berries and from hunting with the herds spared
SETTLER_MIXES = {"1v1": (1, 8, 15, 36), "3v3": (3, 24, 40, 36), "6v6": (6, 48, 75, 72)}


def test_settlers_a_day_at_the_comeback_price_table():
    want = {"1v1": [(1.65, 1.65), (1.85, 2.20), (2.05, 3.17), (2.25, 4.13), (0.25, 0.50)],
            "3v3": [(1.10, 1.10), (1.70, 2.18), (2.30, 4.00), (2.90, 5.80), (0.50, 1.00)],
            "6v6": [(1.95, 1.95), (3.15, 3.94), (4.35, 7.38), (5.55, 11.10), (0.75, 1.45)]}
    for mix, (h, s0, berries, hunt) in SETTLER_MIXES.items():
        assert berries == math.ceil(1.5 * s0 / fv.BERRY_BUSH) * fv.BERRY_BUSH
        rows = []
        for n, meat in ((s0, hunt), (s0 * 3 // 4, hunt), (s0 // 2, hunt), (s0 // 4, hunt), (s0 // 2, 0)):
            surplus = berries + meat - fv.UPKEEP["food"] * (n + h)
            rows.append((surplus / fv.SETTLER["food"], settlers_bought(surplus, n, s0)))
        print(mix, " | ".join(f"{a:.2f} -> {b:.2f}" for a, b in rows))
        assert [x for r in rows for x in r] == pytest.approx([x for r in want[mix] for x in r], abs=0.01)


def test_five_exposed_kills_a_night_still_beat_the_comeback_price():
    surplus = 15 + 36 - fv.UPKEEP["food"] * (3 + 1)  # 1v1 after a 5-kill night: 3 left + the hero
    a_day = settlers_bought(surplus, 3, 8)
    assert a_day == pytest.approx(3.67, abs=0.01) and 5 / a_day >= 1.2
    assert counter_matrix()[("V1", "H3")][1] == pytest.approx(3.03, abs=0.01)  # the matrix keeps the full price


def village_falls(mix, skill, share, buy):
    """VB1 table 7: the night a village is empty when the vampire bots take `share` of every aim; every spare food goes
    to settlers at the comeback price, who arrive at the next dawn. None: it stands past night 12."""
    h, s0, berries, hunt = SETTLER_MIXES[mix]
    n, coming = float(s0), 0.0
    for night in range(1, 13):
        n -= math.ceil(fvi.visit_aim(skill, night, h) * share)
        if n <= 0:
            return night
        n = min(s0 + 12, n + coming)
        spare = berries + hunt - fv.UPKEEP["food"] * (n + h)
        coming = settlers_bought(spare, n, s0) if buy and spare > 0 else 0.0
    return None


def test_vb1_table_7_a_village_that_stops_half_outlives_one_that_stops_nothing():  # VB1 Done means 9
    brief = {(1, True): {"1v1": (7, 5, 4), "3v3": (6, 5, 4), "6v6": (6, 5, 4)},
             (0.5, True): {"1v1": (None, None, None), "3v3": (8, 7, 6), "6v6": (9, 7, 7)},
             (1, False): {"1v1": (5, 4, 3), "3v3": (5, 4, 3), "6v6": (5, 4, 3)}}
    got = {k: {mix: tuple(village_falls(mix, s, *k) for s in ("easy", "normal", "hard")) for mix in SETTLER_MIXES}
           for k in brief}
    for (share, buy), rows in got.items():
        print(f"\naims met {share}, settlers {buy}: {rows}")
    assert got[(1, False)] == brief[(1, False)]
    for k, rows in brief.items():  # the brief doesn't say how it rounds a half aim or a part settler: within a night
        for mix, want in rows.items():
            for a, b in zip(got[k][mix], want):
                assert a == b if b is None else abs(a - b) <= 1, (k, mix, got[k][mix], want)
    for mix, (h, s0, _b, _h) in SETTLER_MIXES.items():
        nights = got[(1, True)][mix]
        assert list(nights) == sorted(nights, reverse=True) and min(nights) >= 3  # harder, sooner
        assert all(b is None or b > a for a, b in zip(nights, got[(0.5, True)][mix]))
        first = [fvi.visit_aim(s, 1, h) for s in ("easy", "normal", "hard")]  # night 1 wipes nobody
        assert first[0] == 1 and first[1] < s0 / 4 and first[2] < s0 / 2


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
    g.credit = lambda u, i, w: None  # a beginner archer all run (VS item 4: the 4 dps limit is at skill 0)
    v = g.units[g.by_pid["v0"]]
    v.level, v.max = 8, fang.vampire_hp(8, 1, 1)
    v.hp = v.max
    tw = next(b for b in g.buildings.values() if b.kind == "tower")
    boar = next(c for c in g.units.values() if c.kind == fang.CREATURE and c.sub == "boar")
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    a = math.atan2(vy - tw.cy, vx - tw.cx)  # step 5: toward the open clearing (the 90 m map's forest is 24 m out)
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


def n17_fight(hp, d, squad, wings=0, beast=False, bows_from=None, skill=0.0):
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
        t, n = bows_from if w == "bow" else s["first"], 1
        while t <= end:
            ev[round(t, 3)].append(("s", i))
            t, n = t + (sk.arrow_wait(n, skill) if w == "bow" else sk.blow_wait(w, skill)), n + 1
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


def n17_fight_table(s=0.0):
    rows = {}
    for L in range(3, 9):
        for wings in ((0, 1) if L >= WING_LEVEL else (0,)):  # N15 one stage (2026-12-19): wings at L7, strike + sweep
            rows[(L, wings)] = {k: n17_fight(vamp_hp(L, 1), vampire_damage(L), sq, wings=2 * wings, skill=s)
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


def n17_bear_breach(s=0.0):
    """V2/H3 with weapons: 2 posted bows (already shooting) + 2 of X at the breach against the bear."""
    from arcade.games.fang_creatures import SPECIES
    bear = SPECIES["bear"]
    out = {}
    for w, sq in BEAR_SQUAD.items():
        r = n17_fight(bear["hp"], bear["dps"], sq, beast=True, bows_from=0.0, skill=s)
        out[w] = (r, STONE / (2 * bear["dps"]) / r[1] if r[0] == "W" else 0.0)
    return out


def storm_margins(s=0.0):
    """A hero and one soldier at a nest door against an L3, x0.5 in the nest (at skill 0: `storm_total`)."""
    out = {}
    for w, c in fv.WEAPONS.items():
        t, n, dealt = c["first"] + (FLIGHT_S if w == "bow" else 0.0), 1, 0.0
        while t <= bp.STORM_S + 1e-9:
            dealt += c["blow"] * (fv.HIT_STILL if w == "bow" else 1.0)
            t, n = t + (sk.arrow_wait(n, s) if w == "bow" else sk.blow_wait(w, s)), n + 1
        out[w] = 0.5 * (120 + dealt) / vamp_hp(3, 1)
    return out


def n17_viability(s=0.0):
    """N17 choice viability: the best weapon in each of the 10 situations, from the model."""
    from arcade.games.fang_creatures import SPECIES
    ft = n17_fight_table(s)
    one = {k: v for k, v in ft[(3, 0)].items() if k.startswith("4 ")}

    def fours(L, wings):
        return {k: v for k, v in ft[(L, wings)].items() if k.startswith("4 ")}

    def name(k):
        return {"4 bows": "bow", "4 swords": "sword", "4 axes": "axe", "4 pikes": "pike"}[k]

    storm = storm_margins(s)
    bear = n17_bear_breach(s)
    wolf = {w: n17_fight(SPECIES["wolf"]["hp"], SPECIES["wolf"]["dps"], [w], beast=True, skill=s) for w in ("sword", "axe", "pike")}
    boar = {w: n17_fight(SPECIES["boar"]["hp"], SPECIES["boar"]["dps"], [w, w], beast=True, skill=s) for w in ("sword", "axe", "pike")}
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


# ------------------------------------------------------------------------------- VS item 4: every soldier a master
def test_vs_night_balance_with_masters():
    rows = [("L3 wood", 3, WOOD, 4.02, 4.34), ("L8 wood", 8, WOOD, 1.39, 1.58), ("L8 stone", 8, STONE, 4.09, 4.66)]
    for name, level, hp, plain, master in rows:
        got = margin(level, 1, 2, hp), margin(level, 1, 2, hp, 1.0)
        assert got == pytest.approx((plain, master), abs=0.01) and min(got) >= 1.2, (name, got)
    turtle = [counter_matrix(s)[("V2", "H1")][1] for s in (0.0, 1.0)]
    assert turtle == pytest.approx([1.86, 1.62], abs=0.01)
    plain, master = storm_margins(), storm_margins(1.0)
    assert plain == pytest.approx({w: 0.5 * (120 + fv.storm_total(w)) / vamp_hp(3, 1) for w in fv.WEAPONS})
    assert {w: round(x, 2) for w, x in master.items() if w != "bow"} == {"axe": 1.17, "sword": 1.09, "pike": 1.0}
    assert master["bow"] <= 0.90 and max(master.values()) < 1.2
    bear = [min(m for _, m in n17_bear_breach(s).values()) for s in (0.0, 1.0)]
    assert bear == pytest.approx([4.09, 4.69], abs=0.01)  # (the brief says 5.0; the model gives 9.6 s for two swords)
    print(f"\nVS item 4 at skill 1: storm {master}, turtle {turtle[1]:.2f}, bear {bear[1]:.2f}")


def test_vs_fights_with_masters():
    a, b = n17_fight_table(), n17_fight_table(1.0)
    for key, rs in b.items():
        print(f"L{key[0]} {'wings' if key[1] else 'claws'}: " + " | ".join(f"{k} {fmt(rs[k])}" for k in SQUADS))
    assert [fmt(b[(L, 0)]["4 swords"]) for L in (5, 6)] == ["W 5.8 s -1", "W 6.6 s -2"]
    assert fmt(b[(5, 0)]["1 of each"]) == "W 9 s -4"
    fours = [k for k in SQUADS if k.startswith("4 ")]
    for L, share in ((7, "85%"), (8, "78%")):
        assert all(b[(L, 0)][k][0] == "L" for k in fours)  # nobody wins from L7 on
        assert max(b[(L, 0)][k][1] for k in fours) == pytest.approx(max(a[(L, 0)][k][1] for k in fours)), (L, share)
    assert [fmt(b[(L, 1)]["4 swords"]) for L in (7, 8)] == ["L 58%", "L 53%"]
    assert all(r[0] == "L" and r[1] < 0.6 for L in (7, 8) for k, r in b[(L, 1)].items() if k in fours)


def test_vs_masters_change_no_winner_and_no_best_weapon():
    a, b = counter_matrix(), counter_matrix(1.0)
    assert {k: w for k, (w, _) in a.items()} == {k: w for k, (w, _) in b.items()}
    assert all((x < 1.2) if w is None else (x >= 1.2) for w, x in b.values())
    assert n17_viability(1.0) == n17_viability()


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


# ------------------------------------------------------------------------------- first 10 minutes item 2: escape window
BLOOD_NIGHT_1 = (90, 105)  # 105 - 0.05 x 300 awake all day; 105 slept (brief: 99; the full start is the upper bound)


def escape_window(blood, n, hit=fv.HIT_STILL):
    """Seconds a lit vampire has after the first arrow lands before the last one: T = 2 (ceil(ceil(B/8) / (hit n)) - 1)
    (arrows every BOW_CD from n archers, hit HIT_STILL, the worst case)."""
    return fv.BOW_CD * (math.ceil(math.ceil(blood / fv.BOW_DMG) / (hit * n)) - 1)


def most_ring_archers(R, n, r_in=bp.TOWER_IN, reach=fv.TOWER_R):
    """The most towers within reach of any ring point (n towers evenly round a circle r_in inside the ring R): the
    worst rim point for a vampire at the light's edge."""
    rt = R - r_in
    most = 0
    for deg in range(360):
        a = math.radians(deg + 0.5)
        px, py = R * math.cos(a), R * math.sin(a)
        most = max(most, sum(1 for k in range(n) if math.hypot(px - rt * math.cos(2 * math.pi * k / n),
                                                                  py - rt * math.sin(2 * math.pi * k / n)) <= reach))
    return most


def test_first10_escape_window_table_and_worst_rim_archers_per_mix():
    """First 10 minutes Done means 7: the item 2 table (B 90 / 105, n 1-4) and, per seat mix, the worst rim point's
    archers on night 1 (the start bows on the planned towers); T >= 8 s at every H = V mix <= 3v3."""
    assert fv.BOW_DMG == 8 and fv.BOW_CD == 2.0 and fv.HIT_STILL == 0.95
    table = {(b, n): escape_window(b, n) for b in BLOOD_NIGHT_1 for n in (1, 2, 3, 4)}
    assert [table[(90, n)] for n in (2, 3, 4)] == [12, 8, 6] and [table[(105, n)] for n in (2, 3, 4)] == [14, 8, 6]
    print("\n(n archers, T at B 90, T at B 105)\n" + "\n".join(f"{n}: {table[(90, n)]:.0f} s, {table[(105, n)]:.0f} s"
                                                         for n in (1, 2, 3, 4)))
    rows = []
    for h, v in MIXES:
        g = seat_game(h, v)
        bows = sum(1 for u in g.units.values() if u.kind == fang.SOLDIER and u.w == "bow")
        posts = min(bows, g.tower_count())
        n = most_ring_archers(g.bot_ring()["R"], posts)
        rows.append((h, v, posts, n, escape_window(90, n) if n else None))
        if h == v and h <= 3:
            assert n and escape_window(90, n) >= 8, rows[-1]
    print("(H, V, night-1 posts, worst rim archers, T at B 90)\n" + "\n".join(map(str, rows)))
