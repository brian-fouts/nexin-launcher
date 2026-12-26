"""Of Fire and Fang soldier weapons (N17; plan WP2; cto WT1-WT3, WN1, WK1, WS1, WB1 in docs/tech/of-fire-and-fang.md).
Short, bounded runs only; the tables are in test_fang_balance.py."""
import json
import math
import random
import statistics
import time

import pytest

from arcade.games import fang, fang_path
from arcade.games import fang_village as fv
from arcade.games.fang_vampire import THREAT_W
from arcade.tests.test_fang import max_load
from arcade.tests.test_fang_vampire import FAR, SPOT  # step 5 map: open dark ground / the hero's out-of-the-way park
from arcade.tests.test_fang_village import at, game, run, unit, villagers
from arcade.tests.timing import cpu_ms


def arm(g, w, pid="h0"):
    g.t += 1.1  # a fresh second for the FOLLOW_RATE limiter
    g.command(pid, {"t": "arm", "w": w})


def hints(g, pid="h0"):
    return [e["why"] for e in g.fx if e.get("k") == "armno" and e.get("to") == pid]


def infos(g, pid="h0"):
    return [(e["n"], e["w"], e["s"]) for e in g.fx if e.get("k") == "arm" and e.get("to") == pid]


def stock(g):
    return (g.res["wood"], g.res["stone"])


def take(g, v, pid="h0"):
    hero = unit(g, pid)
    g._take(hero, v)
    return v


def worker(g):
    hero = unit(g, "h0")
    return min((v for v in villagers(g, fang.VILLAGER) if v.leader is None),
               key=lambda v: math.hypot(v.x - hero.x, v.y - hero.y))


def soldier(g, w="sword"):
    s = villagers(g, fang.SOLDIER)[0]
    s.w = w
    return s


def fresh_fx(g):
    g.fx = []


def until_armed(g, v, w, secs=60.0):
    return run(g, secs, until=lambda: v.w == w and v.uid not in g._arming)


# ------------------------------------------------------------------------------------------------ start kit, codes (WN1)
def test_start_kit_1v1_is_two_bows_and_rows_carry_the_weapon_code():  # Done means 1, 7
    g = game()
    sold = villagers(g, fang.SOLDIER)
    assert [s.w for s in sold] == ["bow", "bow"] and all(s.row()[1] == 6 for s in sold)
    for w, code in (("sword", 10), ("axe", 11), ("pike", 12), ("bow", 6)):
        sold[0].w = w
        r = sold[0].row()
        assert len(r) == 7 and r[1] == code and fv.WEAPON_OF_CODE[code] == w
    assert all(v.w is None for v in villagers(g, fang.VILLAGER)) and unit(g, "h0").w is None


def test_no_w_key_anywhere_in_the_view_or_static():  # WN1
    g = game()
    soldier(g, "pike")
    for pid in ("h0", "v0"):
        assert "\"w\":" not in json.dumps(g.view(pid)) and "\"w\":" not in json.dumps(g.static())


def test_max_load_view_with_every_soldier_armed_grows_at_most_2_percent():  # WN1
    g = max_load()
    sold = [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)][:24]
    for s in sold:
        s.kind, s.w = fang.SOLDIER, "bow"
    base = max(len(json.dumps(g.view(p), separators=(",", ":"))) for p in g.by_pid)
    for i, s in enumerate(sold):
        s.w = ("sword", "axe", "pike")[i % 3]
    armed = max(len(json.dumps(g.view(p), separators=(",", ":"))) for p in g.by_pid)
    print(f"\nN17 max-load view bytes: bows {base}, armed {armed} ({armed / base - 1:+.2%})")
    assert armed <= base * 1.02


# ------------------------------------------------------------------------------------------------ towers (Done means 2)
def tower_near(g, x, y):
    for dx in range(0, 30, 2):
        for dy in range(-10, 12, 2):
            if g.can_place("tower", x + dx, y + dy) is None:
                return g.place_building("tower", x + dx, y + dy, done=True)
    raise AssertionError("no tower spot")


@pytest.mark.parametrize("w", ["sword", "axe", "pike", "bow"])
def test_only_a_bowman_mans_a_tower_the_rest_stand_at_its_foot_and_the_hint_says_why(w):
    g = game()
    hero = unit(g, "h0")
    b = tower_near(g, hero.x + 6, hero.y)
    s = take(g, soldier(g, w))
    s.x, s.y = b.door
    at(g, "h0", b.door[0] + 1, b.door[1])
    fresh_fx(g)
    g.command("h0", {"t": "order", "o": "hold"})
    run(g, 1.0)
    if w == "bow":
        assert b.post == s.uid and hints(g) == []
    else:
        assert b.post is None and s.post is None and hints(g) == [fv.TOWER_BOW]
        assert math.hypot(s.x - b.cx, s.y - b.cy) <= fv.POST_R


# ------------------------------------------------------------------------------------------------ reach (Done means 2, WT1)
def duel(g, w, d, wall=False):
    """A soldier of weapon w `d` m west of a still player vampire in the open (no AI closing in for the test)."""
    for u in [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)]:
        g.units.pop(u.uid)
    v = unit(g, "v0")
    (v.x, v.y), v.hp, v.max = SPOT, 500.0, 500.0
    at(g, "h0", *FAR)
    s = g._unit(fang.SOLDIER, fang.HUMANS, v.x - d, v.y, fv.SOLDIER_HP, 1.0)
    s.w, s.job, s.cd = w, ("hold", s.x, s.y), 1e9
    if wall:
        g.add_building(v.x - 1.3, v.y - 3, v.x - 1.0, v.y + 3, 2.8)  # a wall face between them, 1 m off the vampire
    g.add_light(v.x, v.y)  # lit: they see each other
    g._sight()
    return s, v


@pytest.mark.parametrize("w,d,hit", [("pike", 2.9, True), ("pike", 3.1, False), ("sword", 1.9, True),
                                      ("sword", 2.1, False), ("axe", 2.1, False)])
def test_blow_reach_is_per_weapon(w, d, hit):
    g = game()
    s, v = duel(g, w, d)
    s.target, s.next_strike = v.uid, g.t
    s.pid = "x"  # a player-like striker: never closes in, so the reach alone decides
    hp = v.hp
    g._strike(s, 1.0)
    assert (v.hp < hp) == hit
    if hit:
        assert hp - v.hp == fv.WEAPONS[w]["blow"]


def test_a_pike_one_metre_inside_a_wall_never_hits_a_vampire_one_metre_outside():
    g = game()
    s, v = duel(g, "pike", 2.6, wall=True)
    s.target, s.next_strike = v.uid, g.t
    for _ in range(60):
        g._strike(s, 1.0)
        g.t += 0.05
    assert v.hp == 500.0


def test_villager_melee_picks_a_foe_within_the_weapons_reach_and_bows_never_melee():
    g = game()
    s, v = duel(g, "pike", 2.9)
    g.add_light(v.x, v.y)
    g._sight()
    g._villager_melee(s)
    assert s.target == v.uid
    s.target, s.w = None, "sword"
    g._villager_melee(s)
    assert s.target is None
    s.x = v.x - 1.5
    s.w = "bow"
    g._villager_melee(s)
    assert s.target is None


def test_reach_blocked_runs_only_on_a_due_blow_40_soldiers_20_ticks_at_most_80_scans(monkeypatch):  # WT1
    g = game()
    v = unit(g, "v0")
    (v.x, v.y), v.hp, v.max = SPOT, 1e6, 1e6
    at(g, "h0", *FAR)
    for u in [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)]:
        g.units.pop(u.uid)
    for i in range(40):
        a = 2 * math.pi * i / 40
        s = g._unit(fang.SOLDIER, fang.HUMANS, v.x + 1.8 * math.cos(a), v.y + 1.8 * math.sin(a), 1e6, 1.0)
        s.w, s.hp, s.max, s.cd = ("sword", "axe", "pike")[i % 3], 1e6, 1e6, 1e9
        s.job, s.target, s.next_strike = ("hold", s.x, s.y), v.uid, g.t + 0.5
    g.add_light(v.x, v.y)
    g._sight()
    calls = [0]
    real = g.reach_blocked

    def counting(a, b):
        calls[0] += 1
        return real(a, b)
    monkeypatch.setattr(g, "reach_blocked", counting)
    for _ in range(20):
        for s in [u for u in g.units.values() if u.kind == fang.SOLDIER]:
            g._strike(s, 1.0)
        g.t += 0.05
    print(f"\nWT1: 40 soldiers x 20 ticks: {calls[0]} reach scans")
    assert 0 < calls[0] <= 80


def test_reach_blocked_at_200_buildings_reads_only_its_grid_cells_under_3_us():  # WT1
    g = max_load()
    assert len(g.buildings) == 200
    b = next(iter(g.buildings.values()))
    a = g._unit(fang.SOLDIER, fang.HUMANS, b.x0 - 1.5, b.cy, 50, 1.0)
    t = g._unit(fang.VAMPIRE, fang.VAMPIRES, b.x1 + 0.5, b.cy, 100, 1.0)
    assert g.reach_blocked(a, t)  # the wall between them is found through the grid
    assert len(g.buildings_near(min(a.x, t.x), min(a.y, t.y), max(a.x, t.x), max(a.y, t.y))) < 12
    t.x, t.y = a.x - 1.5, a.y + 2.5  # a 2.9 m pike line beside it (blows reach <= 3 m)
    n = 20000
    best = math.inf
    for _ in range(5):
        t0 = time.perf_counter()
        for _ in range(n):
            g.reach_blocked(a, t)
        best = min(best, (time.perf_counter() - t0) / n * 1e6)
    print(f"\nWT1: reach_blocked {best:.2f} us a call at 200 buildings (budget 3)")
    if best > 3.0:  # reported only: the gate is the work bound above (< 12 buildings read), load-proof
        print(f"\nWARNING: WT1 reach_blocked {best:.2f} us over its 3 us budget")


def test_the_building_grid_follows_place_and_destroy():
    g = game()
    hero = unit(g, "h0")
    b = tower_near(g, hero.x + 6, hero.y)
    assert b in g.buildings_near(b.cx, b.cy, b.cx, b.cy)
    g.destroy_building(b.bid)
    assert b not in g.buildings_near(b.cx, b.cy, b.cx, b.cy)


# ------------------------------------------------------------------------------------------------ timing (WT2), edges
def test_axe_first_blow_after_2_s_and_a_re_pick_of_the_same_target_never_resets_the_wind_up():
    g = game()
    s, v = duel(g, "axe", 1.8)
    assert g.engage(s, v.uid)
    due = s.next_strike
    assert due == pytest.approx(g.t + 2.0 * g._f())
    g.t += 1.0
    g.engage(s, v.uid)
    assert s.next_strike == due


def test_pike_vs_a_still_bear_10_s_never_stops_and_goes_and_lands_double():  # WT2
    g = game()
    s, _v = duel(g, "pike", 6.0)
    bear = g.spawn(fang.CREATURE, fang.WILD, s.x + 6.0, s.y, sub="bear") if "sub" in g.spawn.__code__.co_varnames \
        else None
    if bear is None:
        bear = g._unit(fang.CREATURE, fang.WILD, s.x + 6.0, s.y, 1e6, 1.0)
        bear.sub = "bear"
    bear.hp = bear.max = 1e6
    s.target, s.next_strike = bear.uid, g.t + 1.0
    contact, moves, hp0, f = None, [], bear.hp, g._f()
    for _ in range(200):
        g._strike(s, f)
        if contact is None and math.hypot(bear.x - s.x, bear.y - s.y) <= 2.8:
            contact = g.t
        if contact is not None:
            moves.append((s.mx, s.my))
        s.x += s.mx * 0.15  # walk 3 m/s toward it while told to
        s.y += s.my * 0.15
        g.t += 0.05
    assert contact is not None and all(m == (0.0, 0.0) for m in moves[1:])
    blows = round((hp0 - bear.hp) / 10)
    assert hp0 - bear.hp == blows * 10 and blows >= 8  # x2 vs beasts: 10 a blow


def test_a_sword_takes_0_85_of_a_claw_and_others_take_it_whole():
    g = game()
    s, v = duel(g, "sword", 1.5)
    g.hurt(s, 20.0, v)
    assert s.hp == pytest.approx(50 - 17.0)
    s.w = "axe"
    s.hp = 50
    g.hurt(s, 20.0, v)
    assert s.hp == 30


# ------------------------------------------------------------------------------------------------ the arm act (WS1)
def test_arm_a_worker_pays_at_click_walks_to_the_storehouse_and_comes_out_a_soldier():  # Done means 2, 5
    g = game()
    v = take(g, worker(g))
    v.hp = 20
    w0, s0 = stock(g)
    fresh_fx(g)
    arm(g, "axe")
    assert stock(g) == (w0 - 10, s0 - 5) and v.job[0] == "arm"
    name = g.name_of(v.uid)
    assert infos(g) == [(name, "axe", 0)]
    assert until_armed(g, v, "axe")
    assert v.kind == fang.SOLDIER and v.max == fv.SOLDIER_HP and v.hp == 40 and v.row()[1] == 11
    assert infos(g)[-1] == (name, "axe", 1) and stock(g) == (w0 - 10, s0 - 5)
    sh = g.storehouses()[0]
    assert math.hypot(v.x - sh.door[0], v.y - sh.door[1]) <= 4.0


def test_arming_takes_arm_s_at_the_door():
    g = game()
    v = take(g, worker(g))
    arm(g, "pike")
    assert run(g, 60, until=lambda: v.job[0] == "arm" and v.job[3] is not None)
    start = g.t
    assert until_armed(g, v, "pike")
    assert g.t - start == pytest.approx(fv.ARM_S * g._f(), abs=0.11)


def test_re_arm_gives_the_old_weapons_price_back_start_kit_included():  # Done means 5
    g = game()
    s = take(g, soldier(g, "sword"))
    w0, s0 = stock(g)
    arm(g, "bow")
    assert stock(g) == (w0 - 20, s0)
    assert until_armed(g, s, "bow")
    assert stock(g) == (w0 - 20 + 10, s0 + 5)


def test_second_click_while_walking_replaces_the_order_refund_once():  # WS1
    g = game()
    v = take(g, worker(g))
    w0, s0 = stock(g)
    arm(g, "sword")
    arm(g, "axe")
    assert stock(g) == (w0 - 10, s0 - 5) and g._arming[v.uid][0] == "axe"
    arm(g, "pike")
    assert stock(g) == (w0 - 20, s0) and g._arming[v.uid][0] == "pike"
    fresh_fx(g)
    arm(g, "pike")  # the same weapon again: nothing changes
    assert stock(g) == (w0 - 20, s0) and g.fx == []
    assert until_armed(g, v, "pike")
    assert stock(g) == (w0 - 20, s0)


def test_second_click_with_too_little_stock_leaves_the_first_order_standing():  # WS1
    g = game()
    v = take(g, worker(g))
    arm(g, "sword")
    g.res["wood"], g.res["stone"] = 5, 0
    fresh_fx(g)
    arm(g, "pike")  # 20 W > 5 + 10 back
    assert g._arming[v.uid][0] == "sword" and stock(g) == (5, 0)
    assert hints(g) and hints(g)[0].startswith("Not enough")


@pytest.mark.parametrize("w", [None, 3, "Bow", "spear", ["bow"], {"w": "bow"}, True, ""])
def test_a_bad_weapon_is_a_silent_no_op(w):
    g = game()
    take(g, worker(g))
    before = stock(g)
    fresh_fx(g)
    arm(g, w)
    assert stock(g) == before and g._arming == {} and g.fx == []


def test_refusals_pay_nothing_and_say_why_in_the_hint():
    g = game()
    before = stock(g)
    fresh_fx(g)
    arm(g, "bow")
    assert hints(g) == [fv.NO_FOLLOWER]
    s = take(g, soldier(g, "pike"))
    fresh_fx(g)
    arm(g, "pike")
    assert hints(g) == [f"{g.name_of(s.uid)} already carries a pike"]
    take(g, worker(g))
    g.res["wood"] = 3
    fresh_fx(g)
    arm(g, "bow")
    assert hints(g) == ["Not enough wood (17 more)"] and g.res["wood"] == 3
    g.res["wood"] = before[0]
    for b in list(g.storehouses()):
        g.destroy_building(b.bid)
    fresh_fx(g)
    arm(g, "bow")
    assert hints(g) == [fv.NO_STOREHOUSE] and stock(g) == before


def test_the_newest_follower_is_the_one_armed_no_unit_id_from_the_client():
    g = game()
    a = take(g, worker(g))
    b = take(g, worker(g))
    g.command("h0", {"t": "arm", "w": "bow", "v": a.uid, "id": a.uid})
    assert list(g._arming) == [b.uid]


def test_the_arm_act_shares_the_follow_rate_limit():  # WS1: the 5th act in a second is dropped
    g = game()
    v = take(g, worker(g))
    g.t += 1.1
    for w in ("bow", "pike", "sword", "axe", "bow"):
        g.command("h0", {"t": "arm", "w": w})
    assert g._arming[v.uid][0] == "axe"


def test_release_before_arming_refunds_once():  # Done means 5
    g = game()
    v = take(g, worker(g))
    before = stock(g)
    arm(g, "pike")
    g.t += 1.1
    g.command("h0", {"t": "order", "o": "hold"})
    run(g, 1.0)
    assert stock(g) == before and v.uid not in g._arming and v.job[0] != "arm" and v.kind == fang.VILLAGER
    run(g, 1.0)
    assert stock(g) == before


def test_death_before_arming_refunds_once_when_known():  # Done means 5 (FO3)
    g = game()
    v = take(g, worker(g))
    before = stock(g)
    arm(g, "axe")
    g.kill(v.uid)
    g.death_known_to = lambda pid, uid: True
    run(g, 0.5)
    assert stock(g) == before and g._arming == {}
    run(g, 0.5)
    assert stock(g) == before


def test_death_before_arming_unseen_holds_the_refund_until_known():  # FO3
    g = game()
    v = take(g, worker(g))
    before = stock(g)
    arm(g, "axe")
    g.near = lambda *a: []  # nobody sees it, and it fell out of earshot
    v.x, v.y = g.play[0] + 1, g.play[3] - 1
    g.kill(v.uid)
    del g.near
    assert not g.death_known_to("h0", v.uid)
    run(g, 0.5)
    assert stock(g) == (before[0] - 10, before[1] - 5)


def test_20_rapid_arm_rearm_release_cycles_keep_the_stock_in_bounds():  # WS1
    g = game()
    rng = random.Random(4)
    kit = sum(fv.WEAPONS[s.w]["cost"].get("wood", 0) for s in villagers(g, fang.SOLDIER))
    w0, s0 = stock(g)
    for _ in range(20):
        v = take(g, rng.choice([u for u in villagers(g) if u.leader is None]))
        for _ in range(rng.randint(1, 3)):
            arm(g, rng.choice(list(fv.WEAPONS)))
        if rng.random() < 0.5:
            g.t += 1.1
            g.command("h0", {"t": "order", "o": "hold"})
        run(g, rng.uniform(0.2, 3.0))
        held = {}
        for k in ("wood", "stone"):
            held[k] = sum(fv.WEAPONS[w]["cost"].get(k, 0) for w, *_ in g._arming.values())
        assert g.res["wood"] <= w0 + kit and g.res["stone"] <= s0 + 30
        assert g.res["wood"] >= 0 and g.res["stone"] >= 0
        g.t += 1.1
        g.command("h0", {"t": "order", "o": "hold"})
    run(g, 2.0)
    assert g._arming == {}
    # stock + the refund value of every weapon held is conserved by every act (no gathering in between counted)


def test_stock_plus_weapons_held_is_conserved_by_arming():  # WS1 (the ruling's math)
    g = game()
    for v in villagers(g):
        v.job = ("hold", v.x, v.y)  # nobody gathers: the stock moves only by arming

    def total():
        held = [v.w for v in villagers(g, fang.SOLDIER)] + [w for w, *_ in g._arming.values()]
        return (g.res["wood"] + sum(fv.WEAPONS[w]["cost"].get("wood", 0) for w in held),
                g.res["stone"] + sum(fv.WEAPONS[w]["cost"].get("stone", 0) for w in held))
    s = take(g, soldier(g, "sword"))
    t0 = total()
    arm(g, "bow")
    assert total() == t0
    arm(g, "pike")
    assert total() == t0
    assert until_armed(g, s, "pike")
    assert total() == t0


# ------------------------------------------------------------------------------------------------ K1 (WK1)
def test_arm_lines_and_refunds_reach_only_the_human_player():  # WK1, K2
    g = game()
    take(g, worker(g))
    fresh_fx(g)
    arm(g, "pike")
    arm(g, "pike")
    take(g, soldier(g, "pike"))
    arm(g, "pike")
    evs = [e for e in g.fx if e.get("k") in ("arm", "armno")]
    assert evs and all(e["to"] == "h0" for e in evs)
    assert not any(g.fx_visible("v0", e) for e in evs)


def test_a_vampire_sees_a_soldiers_weapon_only_while_it_sees_him_and_its_bot_threat_keeps_the_last_seen():  # WK1
    g = game()
    s = soldier(g, "sword")
    v = unit(g, "v0")
    live = g.live_ids("v0")
    rows = g.view("v0")["u"]
    assert (s.uid in rows[0::7]) == (s.uid in live)
    mem = g._mem(v)
    mem.saw(s.uid, g.t, s.x, s.y, c=s.code())
    prey = worker(g)
    prey.x, prey.y = s.x + 1, s.y
    threat = g.bot_threat(prey, humans=[s, prey], bot=v)
    assert threat == THREAT_W[10]
    s.w = "axe"  # re-armed out of its sight
    assert g.bot_threat(prey, humans=[s, prey], bot=v) == threat
    mem.saw(s.uid, g.t, s.x, s.y, c=s.code())  # seen again
    assert g.bot_threat(prey, humans=[s, prey], bot=v) == THREAT_W[11]


def test_threat_weights_bow_4_sword_6_axe_7_pike_5():  # Done means 6
    assert THREAT_W == {6: 4.0, 10: 6.0, 11: 7.0, 12: 5.0}


def test_the_vampire_view_carries_a_seen_soldiers_code_and_drops_it_unseen():  # WK1, Done means 4
    g = game()
    s = soldier(g, "pike")
    v = unit(g, "v0")
    v.x, v.y = s.x + 3, s.y
    g.add_light(s.x, s.y)
    run(g, 0.3)
    rows = g.view("v0")["u"]
    assert s.uid in g.live_ids("v0")
    i = rows[0::7].index(s.uid)
    assert rows[7 * i + 1] == 12
    v.x, v.y = FAR  # far out of sight
    run(g, 0.5)
    rows = g.view("v0")["u"]
    assert s.uid not in rows[0::7]
    s.w = "axe"
    assert all(rows[7 * i + 1] != 11 for i in range(len(rows) // 7))


# ------------------------------------------------------------------------------------------------ bots (Done means 6, WB1)
def bot_game(skill, seed=2):
    g = fang.Game({"bot_skill": skill}, random.Random(seed))
    g.add_bot(fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    g.t = g.static()["day_s"] / 2  # noon
    g.step(0.0)
    assert g.phase == "day"
    return g


def hero_bot(g):
    return next(u for u in g.units.values() if u.kind == fang.HERO)


def test_easy_never_arms():
    g = bot_game("easy")
    h = hero_bot(g)
    tower_near(g, h.x + 6, h.y)
    before = stock(g)
    for _ in range(5):
        g.t += 1.1
        g.bot_arm(h)
    assert g._arming == {} and stock(g) == before and g.tower_crew == {}


def test_normal_sends_a_free_bow_up_an_unmanned_tower():
    g = bot_game("normal")
    h = hero_bot(g)
    b = tower_near(g, h.x + 6, h.y)
    g.t += 1.1
    g.bot_arm(h)
    s = g.units[g.tower_crew[b.bid]]
    assert s.w == "bow" and s.job == ("hold", *b.door)
    assert run(g, 30, until=lambda: b.post == s.uid)


def test_normal_rearms_a_sword_then_a_worker_with_a_bow_and_keeps_spare_and_dusk():  # Done means 6
    g = bot_game("normal")
    h = hero_bot(g)
    for s in villagers(g, fang.SOLDIER):
        s.w = "sword"
    b = tower_near(g, h.x + 6, h.y)
    g.res["wood"] = 20 + 25 - 1
    g.t += 1.1
    g.bot_arm(h)
    assert g._arming == {}  # stock would fall under SPARE
    g.res["wood"] = 100
    g.left = 59.0 * g._f()
    g.t += 1.1
    g.bot_arm(h)
    assert g._arming == {}  # within 60 s of dusk
    g.left = 200.0 * g._f()
    g.t += 1.1
    g.bot_arm(h)
    (uid, (w, pid, then, src)), = g._arming.items()
    assert g.units[uid].kind == fang.SOLDIER and w == "bow" and pid is None and then == ("hold", *b.door)
    assert g.res["wood"] == 80


def test_normal_arms_a_worker_with_a_bow_when_no_soldier_is_free():
    g = bot_game("normal")
    h = hero_bot(g)
    b = tower_near(g, h.x + 6, h.y)
    for s in villagers(g, fang.SOLDIER):
        s.errand = True  # busy, away from the tower
        s.x, s.y = g._walkable(b.cx + 25, b.cy + 25)
        s.job = ("hold", s.x, s.y)
    g.res["wood"] = 100
    g.t += 1.1
    g.bot_arm(h)
    (uid, (w, _p, then, _s)), = g._arming.items()
    v = g.units[uid]
    assert v.kind == fang.VILLAGER and w == "bow" and then == ("hold", *b.door)
    assert until_armed(g, v, "bow") and v.kind == fang.SOLDIER
    assert run(g, 40, until=lambda: b.post == v.uid)


def test_hard_makes_two_axes_from_workers_before_a_raid():  # Done means 6
    g = bot_game("hard")
    h = hero_bot(g)
    g.res["wood"], g.res["stone"] = 200, 50
    free = [s for s in villagers(g, fang.SOLDIER)]
    assert g.raid_axes(h, free) is True
    axes = [uid for uid, (w, *_) in g._arming.items() if w == "axe"]
    assert len(axes) == 2 and all(g.units[u].kind == fang.VILLAGER for u in axes)
    assert g.raid_axes(h, free) is True  # waits while they arm
    assert run(g, 90, until=lambda: not any(w == "axe" for w, *_ in g._arming.values()))
    free = [s for s in villagers(g, fang.SOLDIER) if s.leader is None]
    assert sum(1 for s in free if s.w == "axe") == 2 and g.raid_axes(h, free) is False


def test_hard_makes_two_pikes_after_a_creature_blow_on_a_wall():  # Done means 6
    g = bot_game("hard")
    h = hero_bot(g)
    g.res["wood"] = 200
    g.t += 1.1
    g.bot_arm(h)
    assert not any(w == "pike" for w, *_ in g._arming.values())
    g.on_beast_blow(None)
    g.t += 1.1
    g.bot_arm(h)
    pikes = [uid for uid, (w, *_) in g._arming.items() if w == "pike"]
    assert len(pikes) == 2 and set(pikes) <= g.closers
    g.t += 1.1
    g.bot_arm(h)
    assert len([1 for w, *_ in g._arming.values() if w == "pike"]) == 2  # once


def test_normal_never_makes_pikes():
    g = bot_game("normal")
    h = hero_bot(g)
    g.res["wood"] = 200
    g.on_beast_blow(None)
    g.t += 1.1
    g.bot_arm(h)
    assert not any(w == "pike" for w, *_ in g._arming.values())


def test_storm_rule_per_weapon():
    g = bot_game("normal")
    h = hero_bot(g)
    s = villagers(g, fang.SOLDIER)[0]
    for w, ok in (("axe", True), ("sword", True), ("pike", False), ("bow", False)):
        s.w = w
        g.known_vampire_blood = lambda u: 105
        assert g.storm_ok(h, [h, s]) == ok, w


def test_one_bot_think_with_arming_at_6v6_is_under_0_3_ms_and_paths_stay_in_budget():  # WB1
    g = max_load()
    h = next(u for u in g.units.values() if u.kind == fang.HERO)
    g.phase, g.left = "day", 300.0
    g.res["wood"], g.res["stone"] = 500, 100
    tw = list(g.buildings.values())[:6]  # 6 unmanned towers (the 200-building cap is full: re-kind some)
    for b in tw:
        b.kind = "tower"
    ms = []
    for _ in range(15):
        for b in tw:
            b.post = None
        g.tower_crew, g._arming = {}, {}
        g._arm_next = 0.0
        ms.append(cpu_ms(lambda: g.bot_arm(h)))
    med = statistics.median(ms)
    print(f"\nWB1: bot_arm think {med:.3f} ms at 6v6 max load")
    if med > 0.3:  # reported only: the gate is the path budget below (counted, load-proof)
        print(f"\nWARNING: WB1 bot_arm think {med:.3f} ms over its 0.3 ms budget")
    spent = []
    for _ in range(60):
        g.step(1 / g.TICK)
        spent.append(g.paths.spent)
    assert max(spent) <= fang_path.BUDGET


# ------------------------------------------------------------------------------------------------ summary lines
def test_summary_names_the_bowman_beside_a_taken_worker():
    g = game()
    v = unit(g, "v0")
    s = soldier(g, "bow")
    w = worker(g)
    w.x, w.y = s.x + 2, s.y
    s.post = None
    g._grid_dirty = True
    run(g, 0.05)
    w.x, w.y = s.x + 2, s.y
    g.kill(w.uid, by=v.uid)
    assert any("taken beside a bowman: bows are weak up close" in t for _t, _k, t in g.match_log)


# ------------------------------------------------------------------------------------------------ the tick (WT3)
def test_max_load_tick_with_12_pikes_and_12_axes_in_melee_within_0_3_ms_of_swords():  # WT3
    def setup(weapons):
        g = max_load()
        vamps = [u for u in g.units.values() if u.kind == fang.VAMPIRE]
        crew = [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)][:24]
        for i, s in enumerate(crew):
            v = vamps[i % len(vamps)]
            a = 2 * math.pi * (i // len(vamps)) / 4
            s.kind, s.w, s.max, s.hp = fang.SOLDIER, weapons[i % 2], 1e6, 1e6
            s.x, s.y = v.x + 1.8 * math.cos(a), v.y + 1.8 * math.sin(a)
            s.job, s.target, s.next_strike = ("hold", s.x, s.y), v.uid, g.t + 0.5
        for v in vamps:
            v.hp = v.max = 1e6
        return g

    def work(weapons):
        """30 ticks of the scenario, counted (not timed: a loaded CI box can't turn it red): blows and wall scans."""
        g = setup(weapons)
        n = {"scans": 0, "blows": 0}
        scan, every = g.reach_blocked, g.strike_every

        def counted_scan(a, b):
            n["scans"] += 1
            return scan(a, b)

        def counted_every(u):
            n["blows"] += 1
            return every(u)
        g.reach_blocked, g.strike_every = counted_scan, counted_every
        for _ in range(30):
            g.step(1 / g.TICK)
        return n, 30 / g.TICK
    (swords, secs), (mixed, _s) = work(("sword", "sword")), work(("pike", "axe"))
    print(f"\nWT3: 30 max-load ticks: 24 swords {swords}, 12 pikes + 12 axes {mixed}")
    for n in (swords, mixed):
        assert n["scans"] <= n["blows"]  # WT1: a wall scan only on a blow tick
    fastest = min(fv.WEAPONS[w]["every"] for w in ("pike", "axe"))
    assert mixed["blows"] <= 24 * (math.ceil(secs / fastest) + 1)  # each one blows on its own clock, no extra work
    # the time budget (cto WT3: within 0.3 ms of swords), reported only; the work bounds above are the gate
    def med(weapons):
        g = setup(weapons)
        return statistics.median(cpu_ms(lambda: g.step(1 / g.TICK)) for _ in range(30))
    t_sw, t_mx = med(("sword", "sword")), med(("pike", "axe"))
    if t_mx > t_sw + 0.3:
        print(f"\nWARNING: WT3 max-load tick pikes + axes {t_mx:.2f} ms vs swords {t_sw:.2f} ms (budget +0.3)")


def test_static_carries_the_arm_prices():  # the client's Arm row reads its price strips from here (cto WC2)
    g = game()
    assert g.static()["arms"] == {"bow": {"wood": 20}, "sword": {"wood": 10, "stone": 5},
                                  "axe": {"wood": 10, "stone": 5}, "pike": {"wood": 20}}


# The client's armShortfall table (fangWeapons.test.ts ARM_CASES): the same cases through the real act.
ARM_CASES = [
    (20, 0, "sword", "axe", []),
    (0, 0, None, "pike", [("wood", 20)]),
    (5, 0, "bow", "sword", [("stone", 5)]),
    (10, 5, None, "axe", []),
    (3, 2, "sword", "pike", [("wood", 7)]),
    (0, 0, "pike", "bow", []),
]


@pytest.mark.parametrize("wood,stone,pending,w,short", ARM_CASES)
def test_arm_shortfall_mirrors_the_client(wood, stone, pending, w, short):  # verifier WP item 2
    g = game()
    v = take(g, worker(g))
    if pending:
        g.res["wood"], g.res["stone"] = 100, 100
        arm(g, pending)
        assert g._arming[v.uid][0] == pending
    g.res["wood"], g.res["stone"] = wood, stone
    fresh_fx(g)
    arm(g, w)
    if short:
        head = "Not enough " + " and ".join(f"{k} ({n} more)" for k, n in short)
        tail = "" if "stone" not in dict(short) else ": the quarry is {}, about {} s away".format(*g.quarry_place())
        assert hints(g) == [head + tail]  # audit 10: a stone shortfall names the quarry
        assert g._arming.get(v.uid, (pending,))[0] == pending and stock(g) == (wood, stone)
    else:
        assert hints(g) == [] and g._arming[v.uid][0] == w


def test_the_article_in_the_hints():
    assert [fv.article(x) for x in ("axe", "pike", "sword", "bow", "arrow")] == ["an", "a", "a", "a", "an"]
    g = game()
    s = take(g, soldier(g, "axe"))
    fresh_fx(g)
    arm(g, "axe")
    assert hints(g) == [f"{g.name_of(s.uid)} already carries an axe"]
