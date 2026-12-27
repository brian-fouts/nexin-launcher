"""Of Fire and Fang step 11: the vampire bot's night plan (siege, feint, prowl), night creatures on lone humans only,
the night's readable lines, and cto FN-T (one lit_spots recompute at 6v6 with 32 lights <= 5 ms). The "Steps 10-11
brief: night" items 3-7 and Done means 5-9 in docs/arcade/of-fire-and-fang.md (step 11 as revised 2026-12-20: no
Snuff, no Relight: no new verb, tile or target)."""
import json
import math
import random
import time

import pytest

from arcade.games import fang, fang_botnight as bn, fang_light, fang_maps, fang_sun, fang_visit as fvi
from arcade.games import fang_village as fv
from arcade.games.fang_creatures import SPECIES
from arcade.games.fang_vampire import DPS, THREAT_S, THREAT_SHARE, THREAT_W, vampire_damage
from arcade.tests.test_fang_balance import WOOD, counter_matrix, margin, t_die, vamp_hp
from arcade.tests.test_fang_creatures import AWAY, FAR, at, beast, clear_village, clear_wild, night
from arcade.tests.timing import best_of, perf_scale

F = fang_maps.time_factor
CYCLE = fang_maps.DAY_S + fang_maps.NIGHT_S


def bots(h, v, seed=1, speed="normal", skill="normal"):
    g = fang.Game({"speed": speed, "bot_skill": skill}, random.Random(seed))
    for _ in range(h):
        g.add_bot(fang.HUMANS)
    for _ in range(v):
        g.add_bot(fang.VAMPIRES)
    g.begin()
    return g


def players(h=1, v=1, seed=1):
    g = fang.Game({"speed": "normal"}, random.Random(seed))
    for i in range(h):
        assert g.seat(f"h{i}", f"Hero {i}", fang.HUMANS)
    for i in range(v):
        assert g.seat(f"v{i}", f"Vamp {i}", fang.VAMPIRES)
    g.begin()
    return g


def unit(g, pid):
    return g.units[g.by_pid[pid]]


def nightfall(g, n):
    """The clock to 25 s x f before nightfall n (1 = the first night)."""
    f = F(g.speed)
    fall = ((n - 1) * CYCLE + fang_maps.DAY_S) * f
    g.t = fall - 25 * f
    g.step(0.05)
    return fall


def vampires(g):
    return [u for u in g.units.values() if u.kind == fang.VAMPIRE]


def build_plan(g):
    """The human bot's whole village plan, built at once (the walls and gates, towers, bell, lights)."""
    h = next(u for u in g.units.values() if u.kind == fang.HERO and u.side == fang.HUMANS)
    for _ in range(80):
        it = g.plan_next(h)
        if it is None or it[0] != "place":
            break
        g.place_building(it[1], it[2], it[3], f=(it[5:] or (0,))[0], done=True)
        g._side_sees_buildings(fang.HUMANS, force=True)  # a watchpost may stand out of everybody's sight


# ------------------------------------------------------------------------------------------- cto FN-T
def lights_32(g):
    """32 lit lights spread over the village (the starter ones kept), on walkable ground."""
    vx, vy, R = g.m["village"]["x"], g.m["village"]["y"], g.village_lit_r()
    rng = random.Random(7)
    while len(g.lights) < 32:
        a, d = rng.uniform(0, 2 * math.pi), R * math.sqrt(rng.random())
        x, y = g._walkable(vx + d * math.cos(a), vy + d * math.sin(a))
        g.lights.append([x, y, fv.LIGHT_R["torch"] if rng.random() < 0.8 else fv.LIGHT_R["brazier"], 1])
    return g


def test_fn_t_one_lit_spots_recompute_at_6v6_with_32_lights_is_cheap():
    g = lights_32(bots(6, 6))
    assert sum(1 for lt in g.lights if lt[3]) == 32

    def once():
        g._lit_spots = None  # a light changed: one full recompute (spots + field)
        g._adj_cache = None  # CTO fix round 1: no per-nav cache may hide a cold recompute (none is kept now)
        g._lit_ticks = (-99, -99)  # (and the last one long ago)
        g.lit_spots()

    def field():  # its way field comes in another tick (`_field_tick`): each step has the whole budget
        g.lit_spots()._field = None
        assert g.lit_spots().field

    vx, vy = g.m["village"]["x"], g.m["village"]["y"]

    def cold():  # a building placed or broken (the nav changes) and a light with it: the worst real recompute
        if 990 in g.nav.buildings:
            g.nav.remove_building(990)
        else:
            g.nav.add_building(990, vx + 20.0, vy - 2.0, vx + 21.0, vy + 2.0)
        once()

    budget = 5.0 * perf_scale()
    ms, ms_cold = (max(best_of(step, n), best_of(field, n)) for step, n in ((once, 5), (cold, 6)))
    print(f"\nFN-T: the costlier step of one lit_spots recompute at 6v6, 32 lights: {ms:.2f} ms, after a nav change {ms_cold:.2f} ms "
          f"(budget {budget:.1f}, cold goal 3.0)")
    assert ms <= budget
    assert ms_cold <= 3.0 * perf_scale()


def brute_lit_spots(g):
    """The pre-FN-T cell-major scan (main at 8132064f): every village cell against every burning pool."""
    from arcade.games import fang_night as fn
    nav = g.nav
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    R = fang_maps.enclosure_r(g.s0) + fang_maps.LIT_PAD_M
    posts = {nav.cell_of(x, y) for x, y in g.posts.values()}
    pools = g.lit_spots().pools
    home, entry = g.light_home().lights, {e[:2]: e for e in g.light_home().entries}
    spots = []
    for k in nav._cells_in_rect(vx - R, vy - R, vx + R, vy + R):
        if not nav.walk[k] or nav.gate[k] or k in posts:
            continue
        x, y = nav.center(k)
        if math.hypot(x - vx, y - vy) > R:
            continue
        best, bi, braz = 0.0, -1, False
        around = ((x, y), (x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1))  # LS-R6: no shadow within SPOT_SLACK_M
        if any(g.spot_light(*p) < fn.LIT_SPOT for p in around):
            continue
        for i, lx, ly, b in pools:
            v = fang_sun.pool(math.hypot(lx - x, ly - y) + fn.SPOT_SLACK_M, home[i][2])
            if v >= fn.LIT_SPOT and not fang_light.light([entry[(lx, ly)]], x, y):
                continue  # behind a building
            if v > best:
                best, bi = v, i
            braz = braz or (b and v >= fn.LIT_SPOT)
        if best >= fn.LIT_SPOT:
            spots.append((k, x, y, best, bi, braz))
    spots.sort(key=lambda s: (not s[5], -round(s[3], 1), s[0]))
    return spots


def brute_field(g, sources):
    """The pre-FN-T float Dijkstra (1 / sqrt 2 per cell side / diagonal, a diagonal needs both sides)."""
    import heapq
    nav = g.nav
    dist = [math.inf] * (nav.w * nav.h)
    q = []
    for k in sources:
        dist[k] = 0.0
        q.append((0.0, k))
    heapq.heapify(q)
    while q:
        d, k = heapq.heappop(q)
        if d > dist[k]:
            continue
        i, j = k % nav.w, k // nav.w
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                if not di and not dj:
                    continue
                ni, nj = i + di, j + dj
                if not (0 <= ni < nav.w and 0 <= nj < nav.h):
                    continue
                nk = nj * nav.w + ni
                if not nav.walk[nk]:
                    continue
                if di and dj and not (nav.walk[j * nav.w + ni] and nav.walk[nj * nav.w + i]):
                    continue
                nd = d + nav.cell * (math.sqrt(2) if di and dj else 1.0)
                if nd < dist[nk]:
                    dist[nk] = nd
                    heapq.heappush(q, (nd, nk))
    return dist


def test_fn_t_the_clipped_scan_keeps_the_same_spots_and_the_field_its_walk_metres():
    g = lights_32(bots(6, 6))
    lit = g.lit_spots()
    ref = brute_lit_spots(g)
    assert [(s[0], s[4], s[5]) for s in lit.spots] == [(s[0], s[4], s[5]) for s in ref]
    assert [s[3] for s in lit.spots] == pytest.approx([s[3] for s in ref])
    want = brute_field(g, [s[0] for s in ref])
    for k, d in enumerate(lit.field):
        if want[k] == math.inf:
            assert d == math.inf, k
        else:
            assert d == pytest.approx(want[k], rel=0.011, abs=1e-9), k  # 1.4 for sqrt 2: within 1%
            assert abs(round(d * 10 / g.nav.cell) - d * 10 / g.nav.cell) < 1e-6  # integer 10 / 14 steps


@pytest.mark.parametrize("seed", range(6))
def test_fn_t_the_same_on_other_towns_with_blocks_gates_and_odd_lights(seed):
    """Lights of every size (some too small to stand in), out ones, posts and walls anywhere: spots, order and field."""
    g, rng = bots(1 + seed % 3 * 2, 1), random.Random(seed)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    for i in range(14):
        g.lights.append([vx + rng.uniform(-34, 34), vy + rng.uniform(-34, 34), rng.choice((10.0, 18.0, 6.5, 0.5)), int(rng.random() < 0.8)])
        x, y = vx + rng.uniform(-25, 25), vy + rng.uniform(-25, 25)
        g.nav.add_building(7000 + i, x, y, x + rng.uniform(1, 6), y + rng.uniform(1, 6))
    lit, ref = g.lit_spots(), brute_lit_spots(g)
    assert lit.spots and [(s[0], s[1], s[2], s[4], s[5]) for s in lit.spots] == [(s[0], s[1], s[2], s[4], s[5]) for s in ref]
    assert [s[3] for s in lit.spots] == pytest.approx([s[3] for s in ref])
    want = brute_field(g, [s[0] for s in ref])
    assert [d == math.inf for d in lit.field] == [d == math.inf for d in want]
    assert all(d == pytest.approx(w, rel=0.011, abs=1e-9) for d, w in zip(lit.field, want) if w < math.inf)


# ------------------------------------------------------------------------------------------- Done means 5
def test_step_11_adds_no_verb_no_tile_and_no_building_target():
    assert fang.Game.ACTS == ("move", "stop", "order", "place", "cancel", "upgrade", "settler", "ring", "attack", "feed",
                              "hide", "nest", "ritual", "burn", "drop", "arm", "wing", "sweep", "follow", "unfollow",
                              "cmd", "sabotage", "forge", "plan", "target")  # TP: a vote on the town plan. RP step 11: a gate's bar or a brazier; no Snuff, no Relight. VS: what the smith makes
    assert fv.KINDS == ("wall", "gate", "tower", "torch", "brazier", "bell", "storehouse", "forge")
    g = players()
    noon_ = g.static()["day_s"] / 2
    g.t = noon_
    g.step(0.0)
    bear = beast(g, "bear", *FAR, owner="v0")
    wolf = beast(g, "wolf", *FAR, owner="v0")
    for k in fv.KINDS:
        b = g.place_building(k, FAR[0] + 30, FAR[1] + 30, along_x=True, done=True)
        if b is None:
            continue
        assert g.batters(bear, b) == (k in ("wall", "gate")), k  # bears batter walls and gates only (N7)
        assert not g.batters(wolf, b), k
        g.buildings.pop(b.bid)


def lone_setup(group):
    g = players()
    night(g)
    clear_village(g)
    clear_wild(g)
    v, h = unit(g, "v0"), unit(g, "h0")
    at(g, v, *AWAY)
    at(g, h, AWAY[0] - 1.0, AWAY[1])
    c = beast(g, "bear", AWAY[0] + 1.0, AWAY[1], owner="v0")
    if group:
        w = g.spawn(fang.VILLAGER, fang.HUMANS, h.x - 2.0, h.y)
        assert w is not None
    g.step(0.0)  # the sight pass files the units on its grid (`near`)
    v.target = h.uid
    return g, c, h


def test_night_creatures_never_engage_a_human_in_a_group():
    g, c, h = lone_setup(group=True)
    assert not g.lone(h)
    for _ in range(20):
        g.creature_ai(c, 0.05)
        assert c.target is None  # its vampire strikes a human with company: it stays out


def test_night_creatures_join_their_vampire_on_a_lone_human():
    g, c, h = lone_setup(group=False)
    assert g.lone(h)
    assert g.night_creature_may_join(c, h.uid)


# ------------------------------------------------------------------------------------------- Done means 6
def known_lights(g):
    return {(lx, ly) for lx, ly, _r, _l in g._side_static(fang.VAMPIRES)[1]["lights"]}


def play_night(g, n, until=None, check=None):
    """Night n from 25 s x f before nightfall to `until` seconds into it (default: all of it). Returns (bloods at
    nightfall, wall seconds)."""
    f = F(g.speed)
    fall = nightfall(g, n)
    t0 = time.thread_time()
    end = fall + (until if until is not None else fang_maps.NIGHT_S * f - 1.0)
    blood = None
    while g.t < end:
        g.step(0.05)
        if blood is None and g.night():
            blood = {v.uid: v.hp / v.max for v in vampires(g)}
        if check:
            check(g)
    return blood or {}, time.thread_time() - t0


def watch_entries(log):
    """For `play_night`: each bot's entries tonight as [second it went in, second it broke off, blood then], the last
    two None until it breaks off (a blow struck first: it did not break off)."""
    was = {}

    def check(g):
        f = F(g.speed)
        for v in vampires(g):
            vis = (getattr(v, "bnight", None) or {}).get("visit")
            if vis is None or not g.night():
                continue
            rows, (n0, s0) = log.setdefault((g.day, v.uid), []), was.get((g.day, v.uid), (0, None))
            if vis["entries"] > n0:
                rows.append([g.night_t() / f, None, None])
            if vis["stage"] == "out" != s0 and rows and rows[-1][1] is None and not vis["contact"]:
                rows[-1][1:] = [g.night_t() / f, v.hp / v.max]
            was[g.day, v.uid] = vis["entries"], vis["stage"]
    return check


WEAK = 0.67


def first_blow_limit(entries):
    """VB1 item 2: the first blow by night second 120; by 155 only for a bot that went in before 120 and had to break
    that entry off with its blood under WEAK (heavily damaged, it feeds first)."""
    hurt = any(t < fvi.FIRST_BLOW_S and out is not None and b < WEAK for t, out, b in entries)
    return 155.0 if hurt else fvi.FIRST_BLOW_S


def test_only_a_bot_shot_out_of_an_early_entry_may_strike_late():
    assert first_blow_limit([[95.0, 99.0, 0.40]]) == 155.0
    for rows in ([], [[95.0, None, None]], [[95.0, 99.0, 0.67]], [[120.0, 124.0, 0.40]]):
        assert first_blow_limit(rows) == fvi.FIRST_BLOW_S == 120.0, rows


def assert_night_plan(g, n, blood, full, entries=None):
    """`entries`: watch_entries' log, for the 155 s of a bot that was shot out of an early entry; None: 120 s for all."""
    f = F(g.speed)
    for v in vampires(g):
        st = v.bnight
        if blood.get(v.uid, 0) >= 0.25 and v.alive:
            nt = g.night_contacts.get((n, v.uid))
            # VB1 item 5 (item 10): contact is a blow by the bot or its creature, no longer a sighting or a feint; still
            # by second 120. Item 6: the only thing that keeps a bot away is its blood (`skipped(blood)` at the night's
            # end; before that it feeds first)
            visit = v.bnight["visit"]
            if nt is None and visit["stage"] == "skipped":
                assert visit["reason"] == "blood"
            elif nt is None and not full:
                assert visit["stage"] != "done" and v.hp < WEAK * v.max, (n, v.uid, visit)
            else:
                limit = first_blow_limit((entries or {}).get((n, v.uid), []))
                assert nt is not None and nt <= limit * f, (n, v.uid, nt, limit, (entries or {}).get((n, v.uid)))
        feints = st["feints"]
        assert len(feints) <= bn.FEINT_MAX
        for fe in feints:
            assert fe["s"] <= bn.FEINT_HOLD_S * f + 1e-9, fe  # lit <= 1.5 s x f
            assert fe["blood"] == 0.0, fe  # no arrow lands on a feint
        # FV1 leak test: everything its plan used it saw (its side's remembered lights and walls, its own sightings)
        used = g.bn_targets(v)
        assert used["lights"] <= known_lights(g)
        assert used["walls"] <= g.vknown
        k = g.knowledge(v.pid)
        assert used["archers"] <= set(k.seen) | set(g._mem(v).seen)


def no_siege(g):
    for v in vampires(g):
        st = getattr(v, "bnight", None)
        assert st is None or st["siege"] is None  # Normal: no siege on night 1


@pytest.mark.sim
@pytest.mark.parametrize("seed", [1, 2, 3])
@pytest.mark.parametrize("n", [1, 2])
def test_seeded_1v1_normal_nights_make_contact_by_mid_night_with_short_safe_feints(seed, n):
    g = bots(1, 1, seed=seed)
    entries = {}
    watch = watch_entries(entries)

    def check(g):
        watch(g)
        if n == 1:
            no_siege(g)

    blood, wall = play_night(g, n, check=check)
    print(f"\n1v1 seed {seed} night {n}: contact {[g.night_contacts.get((n, v.uid)) for v in vampires(g)]} "
          f"feints {[len(v.bnight['feints']) for v in vampires(g)]} wall {wall:.1f} s")
    assert_night_plan(g, n, blood, full=True, entries=entries)
    assert wall <= 5.0 * perf_scale()


@pytest.mark.sim
def test_a_seeded_6v6_normal_night_1_makes_contact_by_mid_night_for_every_bot():
    g = bots(6, 6, speed="fast")  # f = 0.6: the 120 s x f window is 72 game seconds (<= 5 s wall)
    f = F(g.speed)
    vs = vampires(g)

    def check(g):
        no_siege(g)

    fall = nightfall(g, 1)
    t0 = time.thread_time()
    blood = None
    while g.t < fall + 120 * f and not all((1, v.uid) in g.night_contacts for v in vs):
        g.step(0.05)
        if blood is None and g.night():
            blood = {v.uid: v.hp / v.max for v in vs}
        check(g)
    wall = time.thread_time() - t0
    print(f"\n6v6 night 1: contacts {[round(g.night_contacts.get((1, v.uid), -1), 1) for v in vs]} wall {wall:.1f} s")
    assert_night_plan(g, 1, blood, full=False)
    assert wall <= 5.0 * perf_scale()


def test_normal_sieges_from_night_2_and_hard_from_night_1_never_easy():
    assert bn.SIEGE_NIGHT == {"easy": None, "normal": 2, "hard": 1}


@pytest.mark.sim
@pytest.mark.parametrize("skill,n,want", [("normal", 1, False), ("normal", 2, True), ("hard", 1, True),
                                          ("easy", 2, False)])
def test_a_bot_bear_goes_at_a_wall_it_knows_while_its_vampire_waits_in_the_dark(skill, n, want):
    g = bots(1, 1, skill=skill)
    build_plan(g)
    nightfall(g, n)
    v = vampires(g)[0]
    c = g.spawn(fang.CREATURE, fang.VAMPIRES, *g._walkable(v.x + 2, v.y), owner=v.pid, sub="bear")
    sieged, waited_lit = None, 0
    f = F(g.speed)
    end = g.t + (25 + 150) * f
    while g.t < end and c.alive:
        g.step(0.05)
        st = getattr(v, "bnight", None)
        if st and st["siege"] is not None and sieged is None:
            sieged = st["siege"]
            assert sieged in g.vknown  # a wall it saw (FV1)
            assert g.buildings[sieged].kind in ("wall", "gate")
        if st and st["wait"] is not None and math.hypot(st["wait"][0] - v.x, st["wait"][1] - v.y) <= 1.5:
            waited_lit += v.lit and g.lights_on()
    assert (sieged is not None) == want
    if want:
        assert waited_lit == 0  # it waits in the dark, never at the lit wall


def test_a_siege_with_no_dark_wait_spot_looks_again_only_after_the_retry_delay(monkeypatch):
    # cto item 4: _siege_wait ran on every think while it found nothing (256 calls a night)
    g = bots(1, 1, skill="hard")
    build_plan(g)
    nightfall(g, 1)
    g.step(30.0 * F(g.speed))
    v = vampires(g)[0]
    c = g.spawn(fang.CREATURE, fang.VAMPIRES, *g._walkable(v.x + 2, v.y), owner=v.pid, sub="bear")
    st = g.bn(v)
    st["siege"] = st["wait"] = None
    calls = []
    monkeypatch.setattr(g, "_siege_wait", lambda *a: calls.append(g.t))  # never finds a dark spot
    monkeypatch.setattr(g, "_siege_creatures", lambda u: [c])
    monkeypatch.setattr(g, "_siege_pick", lambda u, st, lights: -1)
    monkeypatch.setattr(g, "_known_segment", lambda bid: (v.x + 20.0, v.y))
    g.vknown.add(-1)
    lights = g.bn_lights()
    t0 = g.t
    for k in range(40):
        g.t = t0 + 0.5 * k
        assert g.bot_siege(v, st, lights) is False
    gap = bn.SIEGE_RETRY_S * F(g.speed)
    assert len(calls) == 1 + int(19.5 // gap)
    assert all(b - a >= gap - 1e-9 for a, b in zip(calls, calls[1:]))


@pytest.mark.sim
@pytest.mark.parametrize("seed", range(1, 7))
def test_a_bot_vampire_never_stands_2_s_in_the_light_on_nights_1_and_2(seed):
    # fix round 1 (verifier): a late feint left it on the rim and the dawn walk home went straight through the lit
    # village (seed 2 night 1: blood 86 -> 38), and a dusk prowl goal kept its way after the lights came on. 76bddda5
    # had lit runs >= 2 s on seeds 1, 2, 3, 4 and 6; the feints themselves stay under 1.5 s.
    g = fang.Game({"speed": "normal", "bot_skill": "normal"}, random.Random(seed))
    g.seat("h0", "Ada", fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    f = F(g.speed)
    end = (CYCLE + fang_maps.DAY_S + fang_maps.NIGHT_S + 5) * f
    v = next(u for u in g.units.values() if u.kind == fang.VAMPIRE)
    runs, r, visit = [], 0.0, False
    while g.t < end:
        g.step(0.05)
        if g.night() and v.alive and g.light_level(v.x, v.y) >= fang.T_DETECT:
            r += 0.05
            visit = visit or g.on_visit(v)
        else:
            # VB1 item 1 (item 10): on a visit the night's light + 2 s to get out; off a visit still under 2 s
            if r >= (fvi.visit_row("normal", g.day)["light"] * f + 2.0 if visit else 2.0):
                runs.append((g.day, round(g.t), round(r, 1), visit))
            r, visit = 0.0, False
    assert v.alive
    assert runs == []


@pytest.mark.sim
@pytest.mark.parametrize("seed", range(1, 7))
def test_a_bot_vampire_survives_its_rituals_and_never_sieges_on_night_1(seed):
    # step 11 R2b done means (b): no bot dies from a failed ritual, and one that tried a ritual is >= 25% blood at
    # dawn (FIGHT_BACK_BLOOD 0.65 + ANGER_S); (a) in part: Normal never sieges on night 1
    g = fang.Game({"speed": "normal", "bot_skill": "normal"}, random.Random(seed))
    g.add_bot(fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    f = F(g.speed)
    end = (CYCLE + fang_maps.DAY_S + fang_maps.NIGHT_S + 2) * f
    v = next(u for u in g.units.values() if u.kind == fang.VAMPIRE)
    tried, low, siege1, was = False, [], False, False
    while g.t < end and not g.result:
        g.step(0.05)
        tried = tried or (v.act is not None and v.act[0] == "ritual")
        st = getattr(v, "bnight", None)
        siege1 = siege1 or (g.night() and g.day == 1 and st is not None and st["siege"] is not None)
        if was and not g.night():
            if tried and v.hp < 0.25 * v.max:
                low.append((g.day, round(v.hp / v.max, 2)))
            tried = False
        was = g.night()
    assert v.alive
    assert low == []
    assert not siege1


def test_a_bot_creature_following_at_night_stops_short_of_a_pool_its_side_knows():
    g = bots(1, 1)
    nightfall(g, 1)
    g.step(30.0 * F(g.speed))
    v = vampires(g)[0]
    lights = g.bn_lights()
    assert lights
    lx, ly, r, _ = lights[0]
    c = g.spawn(fang.CREATURE, fang.VAMPIRES, lx + r + 1.0, ly, owner=v.pid, sub="bear")
    c.mx, c.my = -1.0, 0.0  # one step into the pool
    g.night_follow_dark(c)
    assert (c.mx, c.my) == (0.0, 0.0)
    c.x = lx + r * 0.5  # in the pool: straight out of it
    c.mx, c.my = -1.0, 0.0
    g.night_follow_dark(c)
    assert c.mx > 0.9


def test_an_arrow_landing_on_a_vampire_back_in_the_dark_misses():
    g = players()
    night(g)
    v, h = unit(g, "v0"), unit(g, "h0")
    v.nest = None  # out in the open
    hp = v.hp

    def land(seen, moved):
        g.arrows = [[g.t, v.uid, True, fv.BOW_DMG, fang.SOLDIER, h.uid, False, h.x, h.y, v.x - moved, v.y]]
        g.seen[fang.HUMANS] = {v.uid} if seen else set()
        g._arrows()
        assert g.arrows == []

    land(seen=False, moved=fv.DODGE_M + 0.5)  # walked off the spot and back into the dark: missed
    assert v.hp == hp
    land(seen=True, moved=fv.DODGE_M + 0.5)  # still seen: the hit lands
    assert v.hp == hp - fv.BOW_DMG
    land(seen=False, moved=0.0)  # unseen but still on the spot (asleep, channelling): the hit lands
    assert v.hp == hp - 2 * fv.BOW_DMG


def test_a_dodged_arrow_tells_the_arrows_audience_to_stick_it_in_the_ground_at_its_aim_spot():
    # fix 1b: the vampire's own client drew the dodged arrow in its body; a miss event now goes to the same audience
    g = players(h=1, v=2)
    night(g)
    v, h = unit(g, "v0"), unit(g, "h0")
    v.nest = None
    aim = (v.x - fv.DODGE_M - 0.5, v.y)
    g.fx = []
    g.arrows = [[g.t, v.uid, True, fv.BOW_DMG, fang.SOLDIER, h.uid, False, h.x, h.y, aim[0], aim[1]]]
    g.seen[fang.HUMANS] = set()
    g._arrows()
    miss = [e for e in g.fx if e.get("k") == "arrowmiss"]
    assert [(e["a"], e["tg"], round(e["x"], 1), round(e["y"], 1)) for e in miss] == \
        [(h.uid, v.uid, round(aim[0], 1), round(aim[1], 1))]
    arrow = {"k": "arrow", "a": h.uid, "tg": v.uid}
    for pid in ("h0", "v0", "v1"):  # the same audience as the arrow itself
        assert g.fx_visible(pid, miss[0]) == g.fx_visible(pid, arrow), pid
    assert g.fx_visible("v0", miss[0]) and g.fx_visible("h0", miss[0])
    g.fx = []
    g.arrows = [[g.t, v.uid, True, fv.BOW_DMG, fang.SOLDIER, h.uid, False, h.x, h.y, v.x, v.y]]
    g._arrows()  # a real hit: no miss event, the client keeps it in the body
    assert not [e for e in g.fx if e.get("k") == "arrowmiss"]


def test_a_feint_is_out_of_sight_before_the_first_arrow_can_land():
    # turn back at 0.6 s x f lit, <= 2 m back out at the vampire's walk: out of the light before loose (1.43 s x f)
    walk_out = bn.FEINT_IN_M / (4.5 * 0.75)  # its slowest steer, as a share of VAMPIRE_SPEED
    assert bn.FEINT_TURN_S + walk_out <= bn.FEINT_HOLD_S < fv.LOOSE_S + 0.1


# ------------------------------------------------------------------------------------------- Done means 7
def cap(level):
    return THREAT_SHARE * vamp_hp(level, 1) / THREAT_S


def visit_cap(level):
    """VB1 item 3: the threat a Normal bot at full blood takes on for a visit's prey."""
    return fvi.VISIT_SHARE["normal"] * vamp_hp(level, 1) / fvi.THREAT_VISIT_S


def night_grid():
    """Item 5: expected human losses a night per cell (1v1 Normal), from the built constants. H <= 1, even 1-2, V > 2.
    A hero lost counts as its threat in average villagers (8 / ((3 + 6) / 2) = 1.78). VB1 item 8 (item 10): the stay-in
    village is visited, so A's last column and rows B and E lose the night's aim, at most the 1-2 deep kills its blood
    pays."""
    bear = SPECIES["bear"]
    hero = DPS["hero"] / ((DPS["worker"] + DPS["soldier"]) / 2)
    tower = 2 * THREAT_W[6]  # 2 tower archers in reach, bow threat 4 each
    edge = DPS["soldier"] + DPS["worker"]  # the huddle's edge worker beside 1 soldier + 1 worker: 9
    escort = DPS["hero"] + DPS["soldier"] + DPS["worker"]  # hero + soldier at the site: 17
    kill_cycle = 22.0  # D: a kill cycle of 16-22 s, the slow end
    night_s = fang_maps.NIGHT_S
    cols = ("L3", "L3-4+bear", "L5+2")
    deep = int((1.0 - fvi.LINE_MIN + fvi.LINE_RESERVE + 0.1) / 0.35)  # one deep kill costs ~0.35 blood: 2 a night
    visit = tuple(float(min(fvi.visit_aim("normal", n, 1), deep)) if edge <= visit_cap(lv) else 0.0
                  for n, lv in ((1, 3), (2, 4), (3, 5)))
    g = {
        "A": (0.0 if margin(3, 1, 2, WOOD) >= 1.2 else 1.0,
              0.0 if t_die(bear["hp"], 2) < WOOD / bear["dps"] else 1.0,
              visit[2] if edge + tower <= visit_cap(5) else 0.0),
        "B": visit,
        "C": (hero, 2 * hero, 2 * hero),
        "D": (night_s / kill_cycle,) * 3,
        "E": tuple((0.0 if escort > cap(lv) else 1.0) + x for lv, x in zip((3, 4, 5), visit)),
    }
    return cols, g


def verdict(x):
    return "H" if x <= 1.0 else "even" if x <= 2.0 else "V"


def test_item_5_grid_humans_7_of_15_only_d_is_v_everywhere_and_n10_reprinted():
    cols, g = night_grid()
    pts = {"H": 1.0, "even": 0.5, "V": 0.0}
    total = sum(pts[verdict(x)] for row in g.values() for x in row)
    lines = [f"{r}: " + "  ".join(f"{c} {verdict(x)} {x:.2f}" for c, x in zip(cols, row)) for r, row in g.items()]
    m = counter_matrix()
    lines += [f"N10 {k}: {w or 'even'} {x:.2f}" for k, (w, x) in sorted(m.items())]
    print("\n" + "\n".join(lines) + f"\nhumans {total} of 15")
    # VB1 item 8 (item 10): 9 of 15 before the nightly visit, 7.0 now; the band 6.0-8.25 (was 8.25-10.5)
    assert total == pytest.approx(7.0) and 6.0 <= total <= 8.25
    assert [[verdict(x) for x in g[r]] for r in "ABCDE"] == [
        ["H", "H", "even"], ["H", "even", "even"], ["even", "V", "V"], ["V", "V", "V"], ["H", "even", "even"]]
    assert visit_cap(3) == pytest.approx(21.0) and visit_cap(5) == pytest.approx(27.0)
    all_v = [r for r, row in g.items() if all(verdict(x) == "V" for x in row)]
    assert all_v == ["D"]
    assert cap(5) == pytest.approx(11.25) and cap(3) == pytest.approx(8.75)
    assert vampire_damage(3) * 5 >= fang.HERO_HP  # C: an L3 kills a lone hero in 5 s
    for s in ("V1", "V2", "V3", "H1", "H2", "H3"):
        side = 0 if s[0] == "V" else 1
        wins = [x for k, (w, x) in m.items() if k[side] == s and w == s[0]]
        assert 1 <= len(wins) <= 2 and all(x >= 1.2 for x in wins), s


# ------------------------------------------------------------------------------------------- Done means 8
@pytest.mark.sim
def test_thirty_seeded_6v6_normal_first_nights_lose_few_vampires():
    deaths, bad = 0, 0
    for seed in range(1, 31):
        g = bots(6, 6, seed=seed, speed="fast")
        play_night(g, 1)
        dead = sum(1 for v in vampires(g) if not v.alive)
        deaths += dead
        bad += dead >= 2
    print(f"\n30 x 6v6 night 1: vampire deaths {deaths} of 180, seeds with >= 2 dead {bad} of 30")
    assert deaths <= 30 and bad <= 7


# ------------------------------------------------------------------------------------------- Done means 9
def fx(g, kind):
    return [e for e in g.fx if e.get("k") == kind] if hasattr(g, "fx") else []


def test_a_wall_broken_unseen_does_not_name_the_beast():
    # cto: the species is told only when a human saw the beast at the break (K1); else the wall and its stuff only
    g = players(h=1, v=1)
    night(g)
    clear_village(g)
    wall = g.place_building("wall", g.m["village"]["x"] + 12.0, g.m["village"]["y"], along_x=False, done=True)
    bear = beast(g, "bear", wall.cx + 1.0, wall.cy, owner="v0")
    g.seen[fang.HUMANS] = set()
    g.night_note_broken(wall, bear)
    assert g.nsum["broke"] == ["the east wall was broken at night (wood)"]
    g.seen[fang.HUMANS] = {bear.uid}
    g.night_note_broken(wall, bear)
    assert g.nsum["broke"][1] == "bear broke the east wall at night (wood)"
    assert not any("bear" in ln for ln in g.nsum["broke"][:1])


def test_every_night_line_exists_and_goes_to_its_own_side_only():
    g = players(h=2, v=2)
    night(g)
    h0, h1, v0, v1 = (unit(g, p) for p in ("h0", "h1", "v0", "v1"))
    opens = g._night_times()[0]
    w = next(u for u in g.units.values() if u.kind == fang.VILLAGER)
    w.ordered_by, w.ordered_t, w.job = "h0", opens + 1.0, ("gather", next(
        i for i, nd in enumerate(g.nodes) if nd["kind"] == "stone"))
    g.night_note_death(w, v0)
    assert g.night_summary_lines("h0") == []  # nobody knows of it yet (UD1)
    g.dead_known.add(w.uid)
    clear_village(g)
    at(g, h1, *AWAY)
    g.night_note_death(h1, v0)
    wall = g.place_building("wall", g.m["village"]["x"] + 12.0, g.m["village"]["y"], along_x=False, done=True)
    bear = beast(g, "bear", wall.cx + 1.0, wall.cy, owner="v1")
    g.seen[fang.HUMANS] = {bear.uid}  # a human sees it at the break: the species may be named
    g.night_note_broken(wall, bear)
    g.vknown.add(wall.bid)
    g.night_note_death(bear, h0)
    lines = {p: g.night_summary_lines(p) for p in ("h0", "h1", "v0", "v1")}
    assert "1 sent to the quarry at night was killed" in lines["h0"]
    assert "1 sent to the quarry at night was killed" not in lines["h1"]
    assert "Hero 1 was killed chasing the vampire alone" in lines["h0"] + lines["h1"]
    assert any(ln.startswith("bear broke the east wall at night (wood)") for ln in lines["h1"])
    g.nsum["chase"].clear()
    g.night_note_death(h1, bear)  # a beast is named, if somebody saw it, and never called the vampire
    g.seen[fang.HUMANS] = set()
    g.night_note_death(h1, bear)
    assert g.nsum["chase"] == ["Hero 1 was killed by a bear, alone in the dark", "Hero 1 was killed alone in the dark"]
    g.seen[fang.HUMANS] = {bear.uid}
    assert lines["v1"] == ["bear lost at the east wall"]
    assert lines["v0"] == []
    for p in ("v0", "v1"):  # a human line never reaches the vampire side, nor the other way round
        assert not any("sent" in ln or "chasing" in ln or "broke" in ln for ln in lines[p])
    for p in ("h0", "h1"):
        assert not any("lost" in ln for ln in lines[p])
    sent = []
    g.emit = lambda k, **kw: sent.append((k, kw))
    g._send_night_summary()
    to = {kw["to"]: kw for k, kw in sent if k == "nightsum"}
    assert set(to) == {"h0", "h1", "v1"}
    assert to["v1"]["side"] == fang.VAMPIRES and to["h0"]["side"] == fang.HUMANS


def test_the_dusk_line_counts_the_villagers_sent_out_at_night_in_the_dark():
    g = players()
    h = unit(g, "h0")
    opens, fall, _ = g._night_times()
    g.t = opens + 1.0
    w = next(u for u in g.units.values() if u.kind == fang.VILLAGER and u.leader is None)
    at(g, w, *AWAY)
    w.ordered_by, w.ordered_t = "h0", opens + 0.5
    assert g.sent_out_dark("h0") == 1
    assert g.sent_out_dark("v0") == 0
    sent = []
    g.emit = lambda k, **kw: sent.append((k, kw))
    g._dusk_followers()
    dark = [kw for k, kw in sent if k == "dark"]
    assert dark and dark[0]["to"] == "h0" and dark[0]["o"] == 1 and dark[0]["side"] == fang.HUMANS


def test_the_match_log_tells_day_from_night_after_a_visit_was_logged(monkeypatch):
    """A clock without a game: a visit of night 1 is logged, then a bot dies in the morning of day 2 and one in night 2."""
    from arcade.tools import fang_nights as fnt

    def step(g, dt):
        st = g.static()
        day, cyc = st["day_s"], st["day_s"] + st["night_s"]
        g.t += 1.0
        a, b, c = vampires(g)
        if g.t > day + 5 and not g.visit_log:
            c.hp = 0.2 * c.max
            for u, stage, why in ((a, "done", None), (b, "skipped", "blood"), (c, "skipped", "blood")):
                g.visit_of(u)
                g.visit_log.append((1, u.uid, stage, why, None))
        a.alive, b.alive = g.t < cyc + 0.3 * day, g.t < cyc + day + 5
    monkeypatch.setattr(fang.Game, "step", step)
    row = fnt.match((3, "normal", 11))
    assert [(d["n"], d["when"], d["s"] >= 0) for d in row["dead"]] == [(2, "day", False), (2, "night", True)]
    assert {k: r["awake"] for k, r in row["nights"].items()} == {1: 3, 2: 2, 3: 1}
    assert [b["reason"] for b in row["nights"][1]["bots"].values()] == ["", "no spot", "blood"]  # b had the blood


def test_the_44_matches_and_their_summary(tmp_path, capsys):
    """arcade.tools.fang_nights: the matches the game-designer judges by, six of the twenty among the 24."""
    from arcade.tools import fang_nights as fnt
    assert (len(fnt.MIXED), len(fnt.COMPARE), len(fnt.CELLS)) == (24, 20, 44) and len(set(fnt.MIXED) & set(fnt.COMPARE)) == 6
    night = {"awake": 3, "out": 14, "contact": [60, 70], "skips": 1, "kills": 2, "bots": {
        "7": {"dusk": 0.9, "stage": "done", "reason": "lunge", "last": 0.8, "gave": [], "contact": 60},
        "8": {"dusk": 0.41, "stage": "skipped", "reason": "blood", "last": 0.33, "gave": [], "contact": None},
        "9": {"dusk": 0.7, "stage": "done", "reason": "threat", "last": 0.66, "gave": [[70, "take", "walk"]], "contact": None},
        "10": {"dusk": 0.45, "stage": "skipped", "reason": "no spot", "last": 0.42, "gave": [], "contact": None}}}
    row = {"cell": [3, "normal", 11], "plan": 1, "wall": 1.3, "end": 2.0, "nights": {"1": night},
           "dead": [{"n": 1, "s": -9, "contact": False, "gap": 40.0, "when": "day", "cause": "nest raid"},
                    {"n": 1, "s": 50, "contact": False, "gap": 6.0, "when": "night", "cause": "other", "blow": True}],
           "lurks": [{"night": 3, "s": 60, "t": 900.0, "bot": 7, "at": [1, 2], "inside": True, "m": 20.0, "via": [3, 4], "end": "home",
                      "kill": True, "waited": 12}]}
    path = tmp_path / "x.jsonl"
    path.write_text(json.dumps(row) + "\n")
    fnt.main(["sum", str(path)])
    out = capsys.readouterr().out
    assert "all: 1 matches, deaths 2 (1 at night, 1 before contact), skips 1, contact 2/3 = 67%" in out and "'night, 5+ m out': 1" in out
    assert "nights without contact: 3; {'skipped blood': 1, 'done threat': 1, 'skipped no spot': 1}" in out
    assert "3v3 normal seed 11 night 1 bot 8, Firelight: skipped blood, blood at dusk 0.41, last look 0.33, gave up []" in out
    assert max(out.index("bot 8"), out.index("bot 10,")) < out.index("bot 9")  # those for blood and for want of a spot first
    assert "blood at dusk >= 0.5: contact 1/2 = 50%" in out and "blood at dusk < 0.5: contact 0/2 = 0%" in out
    assert "last blows: 0 sent, 0 struck, 1 died of it" in out and "lurks: 1 begun in 1 matches, 1 kills" in out
    assert "night 3 second 60 (match 900.0) bot 7, Firelight: inside, 20.0 m of light, through an opening: home after 12 s, kill" in out
    assert "why: {'day, nest raid': 1, 'night, other': 1}" in out
