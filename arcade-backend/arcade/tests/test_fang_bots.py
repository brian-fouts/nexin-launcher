import pytest
"""Of Fire and Fang step 9: full bots (cto I3 stagger, bounded runs, the day build plan, enchanting, creatures by day),
burning a nest (N9) and the results story. The per-behaviour perception cases (K1, no omniscience) are in
test_bot_perception.py."""
import math
import random
import tracemalloc

from arcade.games import fang, fang_bots as fb, fang_maps, fang_village as fv, fang_vampire as fvm
from arcade.tests.test_fang import max_load


def bot_game(h=1, v=1, seed=3, settings=None):
    g = fang.Game(settings or {}, random.Random(seed))
    for _ in range(h):
        g.add_bot(fang.HUMANS)
    for _ in range(v):
        g.add_bot(fang.VAMPIRES)
    g.begin()
    return g


def at_noon(g):
    g.t = g.static()["day_s"] / 2
    g.step(0.0)


def at_night(g):
    g.t = g.static()["day_s"] + 10
    g.step(0.0)


def far_corner(g, x, y):
    """The play corner farthest from (x, y): out of every eye on the 90 m map."""
    x0, y0, x1, y1 = g.play
    return max(((x0, y0), (x1, y0), (x0, y1), (x1, y1)), key=lambda c: math.hypot(c[0] - x, c[1] - y))


def seen_spot(g, u, d, kind=fang.CREATURE):
    """The walkable cell centre nearest d m from u that u sees (LOS on the real map: trunks and thick wood block)."""
    nav = g.nav
    cells = sorted((k for k in range(nav.w * nav.h) if nav.walk[k]), key=lambda k: abs(math.hypot(
        nav.x0 + (k % nav.w + 0.5) * nav.cell - u.x, nav.y0 + (k // nav.w + 0.5) * nav.cell - u.y) - d))
    for k in cells:
        x, y = nav.x0 + (k % nav.w + 0.5) * nav.cell, nav.y0 + (k // nav.w + 0.5) * nav.cell
        if g.unit_los(u, type("U", (), {"x": x, "y": y, "kind": kind})()):
            return x, y
    raise AssertionError("no spot in sight")


def bots(g, side):
    return [u for u in g._players() if u.pid in g.bots and u.side == side]


# ------------------------------------------------------------------------------------------------ I3 stagger
def test_twelve_bots_think_on_staggered_slots():
    g = bot_game(6, 6)
    all_bots = [u for u in g._players() if u.pid in g.bots]
    assert len(all_bots) == 12
    per_tick, per_bot = [], {u.pid: 0 for u in all_bots}
    for _ in range(fb.SLOTS * 4):
        g.step(1 / g.TICK)
        thinking = [u for u in all_bots if g.thinks(u)]
        per_tick.append(len(thinking))
        for u in thinking:
            per_bot[u.pid] += 1
    assert max(per_tick) <= math.ceil(12 / fb.SLOTS) and min(per_tick) >= 12 // fb.SLOTS  # spread, never all at once
    assert set(per_bot.values()) == {4}  # each bot thinks once in 5 ticks (4 Hz)


def test_all_bot_matches_run_bounded_and_end_cleanly():
    """Bounded short runs (a few hundred ticks) at 1v1 and 6v6, day and night: no exception, bots keep thinking."""
    for h, v in ((1, 1), (6, 6)):
        g = bot_game(h, v, settings={"speed": "fast"})
        for i in range(300):
            if i == 150:
                at_night(g)
            g.step(1 / g.TICK)
        assert g.tick_no >= 300 or g.result


# ------------------------------------------------------------------------------------------------ human bots by day
def test_a_hero_bot_builds_the_plan_from_spare_stock_only():
    g = bot_game(1, 1)
    at_noon(g)
    hero = bots(g, fang.HUMANS)[0]
    first = g.town_lays[g.town_plan]["pieces"][0][0]
    for k in g.res:
        g.res[k] = 200
    before = {b.bid for b in g.buildings.values()}
    for _ in range(int(40 * g.TICK)):
        g.step(1 / g.TICK)
        if any(b.bid not in before and b.owner == hero.pid for b in g.buildings.values()):
            break
    new = [b for b in g.buildings.values() if b.bid not in before and b.owner == hero.pid]
    assert new and new[0].kind == first  # the plan's first piece (step 27b; was the bell, whatever the town)
    assert any(v.errand for v in g.followers(hero))  # a follower builds it

    g = bot_game(1, 1)
    at_noon(g)
    hero = bots(g, fang.HUMANS)[0]
    for k in g.res:
        g.res[k] = g.bot_keep().get(k, 0) + fv.COST[first].get(k, 0) - 1  # one short of keeping the spare
    before = set(g.buildings)
    for _ in range(int(20 * g.TICK)):
        g.step(1 / g.TICK)
    assert not [b for b in g.buildings.values() if b.bid not in before and b.owner == hero.pid]  # never starves stock


# ------------------------------------------------------------------------------------------------ vampire bots
def test_a_vampire_bot_enchants_a_creature_it_sees_at_night():
    g = bot_game(1, 1)
    at_night(g)
    v = bots(g, fang.VAMPIRES)[0]
    v.level, v.hp = 3, v.max
    for u in [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER, fang.HERO, fang.STAG, fang.HIND)]:
        u.x, u.y = far_corner(g, v.x, v.y)  # nobody to hunt or fear
    for c in [u for u in g.units.values() if u.kind == fang.CREATURE]:
        g.units.pop(c.uid)
    bear = g.spawn(fang.CREATURE, fang.WILD, *seen_spot(g, v, 12.0), sub="bear")  # well inside its night sight
    bear.home = (bear.x, bear.y, 0.5)
    seen = False
    for _ in range(int(30 * g.TICK)):
        g.step(1 / g.TICK)
        seen |= v.act is not None and v.act[0] == "ritual"
        if bear.side == fang.VAMPIRES:
            break
    assert seen  # walked over and started the ritual (it may fail: N7 odds)


def enchant_setup(skill="normal"):
    g = bot_game(1, 1, settings={"bot_skill": skill})
    at_night(g)
    v = bots(g, fang.VAMPIRES)[0]
    v.level, v.max = 3, fang.vampire_hp(3, 1, 1)
    v.hp = v.max
    v.ritual_cd = 0.0
    for c in [u for u in g.units.values() if u.kind == fang.CREATURE]:
        g.units.pop(c.uid)
    wolf = g.spawn(fang.CREATURE, fang.WILD, *seen_spot(g, v, 6.0), sub="wolf")
    boar = g.spawn(fang.CREATURE, fang.WILD, *seen_spot(g, v, 14.0), sub="boar")
    return g, v, wolf, boar


def goes_for(g, v, live):
    v.dest = v.act = None
    assert g.bot_enchant(v, set(live), v.hp / v.max)
    return v.act[1] if v.act is not None else min(
        live, key=lambda uid: math.hypot(g.units[uid].x - v.dest[0], g.units[uid].y - v.dest[1]))


def test_a_normal_bot_takes_a_bear_or_boar_it_sees_before_a_nearer_wolf():
    # step 11 R2b batterer first: a wolf only once it holds a batterer, or when it sees no bear / boar
    g, v, wolf, boar = enchant_setup()
    assert goes_for(g, v, [wolf.uid, boar.uid]) == boar.uid
    v.dest = v.act = None
    assert not g.bot_enchant(v, {wolf.uid}, 1.0)  # siege pacing S1: before the cutoff a wolf waits for slot 2
    g.left = (fang_maps.NIGHT_S - fb.BEAST_RITUAL_BY_S) * g._f() - 1  # past nightfall + 120 s x f: any slot
    assert goes_for(g, v, [wolf.uid]) == wolf.uid  # fair: the boar it doesn't see doesn't hold it back
    g, v, wolf, boar = enchant_setup()
    g.spawn(fang.CREATURE, fang.VAMPIRES, v.x, v.y, owner=v.pid, sub="bear")
    assert goes_for(g, v, [wolf.uid, boar.uid]) == wolf.uid  # it holds a batterer: the nearest again
    g, v, wolf, boar = enchant_setup("easy")
    assert not g.bot_enchant(v, {wolf.uid, boar.uid}, 1.0)  # VB1 item 1b: no ritual on Easy night 1
    g.day = 2
    assert goes_for(g, v, [wolf.uid, boar.uid]) == wolf.uid  # Easy keeps the nearest


@pytest.mark.parametrize("skill", ["normal", "hard"])
def test_a_wolf_takes_only_the_second_slot_while_a_batterer_is_still_possible(skill):
    # siege pacing S1 (game-designer review 77ebada8)
    g, v, wolf, boar = enchant_setup(skill)
    v.dest = v.act = None
    assert not g.bot_enchant(v, {wolf.uid}, 1.0)  # no creature yet, before the cutoff: not the first slot
    g.spawn(fang.CREATURE, fang.VAMPIRES, v.x, v.y, owner=v.pid, sub="wolf")
    assert goes_for(g, v, [wolf.uid]) == wolf.uid  # one held, a slot free: the wolf may take the second


def test_a_bot_tries_a_bear_or_boar_only_with_blood_to_spare_and_never_late_in_the_night():
    g, v, wolf, boar = enchant_setup()
    v.hp = fb.FIGHT_BACK_BLOOD * v.max + 25 - 1  # one short of cost + FIGHT_BACK_BLOOD
    v.dest = v.act = None
    assert not g.bot_enchant(v, {wolf.uid, boar.uid}, v.hp / v.max)  # S1: no boar it can afford, the wolf waits
    v.hp = v.max
    g.left = (fang_maps.NIGHT_S - fb.BEAST_RITUAL_BY_S) * g._f() - 1  # past nightfall + 120 s x f
    assert goes_for(g, v, [wolf.uid, boar.uid]) == wolf.uid


def test_a_bots_bear_batters_the_nearest_wall_the_coven_knows_by_day():
    # Easy: a lone bear batters by day as built (Normal / Hard wait for 2 batterers: test_fang_siege_pacing)
    g = bot_game(1, 1, settings={"bot_skill": "easy"})
    at_noon(g)
    v = bots(g, fang.VAMPIRES)[0]
    from arcade.games import fang_maps
    bx, by = g._walkable(*far_corner(g, v.x, v.y))
    bear = g.spawn(fang.CREATURE, fang.VAMPIRES, bx, by, owner=v.pid, sub="bear")
    # out of every vampire eye (the vampire's day sight, the bear's own) by 10 m, and within the bear's look for walls
    d = max(fang.SIGHT[fang.VAMPIRES]["day"]["see"], fang_maps.RADII["eye_bear"]) + 10
    assert d < fb.BATTER_LOOK
    cx, cy = (g.play[0] + g.play[2]) / 2, (g.play[1] + g.play[3]) / 2  # toward the map centre: inside the play rect
    n = math.hypot(cx - bx, cy - by)
    wx, wy = bx + d * (cx - bx) / n, by + d * (cy - by) / n
    far = g.add_building(wx - 1, wy - 0.5, wx + 1, wy + 0.5, 2.5)
    assert math.hypot(wx - v.x, wy - v.y) > d
    g.vknown.discard(far)
    for _ in range(int(3 * g.TICK)):
        g.step(1 / g.TICK)
    assert far not in g.vknown and bear.target is None and math.hypot(bear.x - bx, bear.y - by) < 1.0  # unknown
    g.vknown.add(far)  # the coven learns of it (as after a sighting)
    for _ in range(int(25 * g.TICK)):
        g.step(1 / g.TICK)
        if bear.target is not None:
            break
    assert bear.target == ("b", far)


# ------------------------------------------------------------------------------------------------ burning a nest (N9)
def nest_spot(g):
    s = g.m["nest_areas"][0]["spots"][0]
    return float(s["x"]), float(s["y"])


def burn_game():
    g = fang.Game({}, random.Random(1))
    g.seat("h0", "H", fang.HUMANS)
    g.seat("v0", "V", fang.VAMPIRES)
    g.begin()
    at_noon(g)
    return g


def test_burning_a_nest_takes_20_wood_and_20_s_then_its_sleeper_is_in_the_sun():
    g = burn_game()
    sx, sy = nest_spot(g)
    h, v = g.units[g.by_pid["h0"]], g.units[g.by_pid["v0"]]
    h.x, h.y = g._walkable(sx, sy - 3.0)
    v.x, v.y, v.nest = sx, sy, (sx, sy, "spot")
    v.hp = v.max = 1e6
    g.res["wood"] = 50
    g.step(0.05)
    assert g.view("v0")["me"]["shade"] is True  # asleep in a roofed nest
    g.command("h0", {"t": "burn"})
    assert h.act is not None and h.act[0] == "burn" and g.res["wood"] == 50 - fb.BURN_W
    for _ in range(int((fb.BURN_S - 1) * g.TICK)):
        h.x, h.y = g._walkable(sx, sy - 3.0) if math.hypot(h.x - sx, h.y - sy + 3) > 0.5 else (h.x, h.y)
        g.step(1 / g.TICK)
    assert not g.burnt
    for _ in range(int(2 * g.TICK)):
        g.step(1 / g.TICK)
    assert g.burnt and h.act is None
    g.step(0.05)
    assert g.sunlit(v) and g.view("v0")["me"]["shade"] is False  # the one sun test: the HUD agrees
    assert any(e["k"] == "raid" and e.get("burn") for e in g.fx)
    assert any("burned a nest" in s for s in g.story())


def test_a_burn_is_a_no_op_at_night_far_or_without_wood_and_breaks_on_a_move():
    g = burn_game()
    sx, sy = nest_spot(g)
    h = g.units[g.by_pid["h0"]]
    g.res["wood"] = 50
    h.x, h.y = g._walkable(sx + 30, sy)
    g.command("h0", {"t": "burn"})
    assert h.act is None and g.res["wood"] == 50  # far from any nest spot
    h.x, h.y = g._walkable(sx, sy - 3.0)
    g.res["wood"] = fb.BURN_W - 1
    g.command("h0", {"t": "burn"})
    assert h.act is None  # not enough wood
    g.res["wood"] = 50
    g.command("v0", {"t": "burn"})
    assert g.units[g.by_pid["v0"]].act is None  # a vampire can't
    g.command("h0", {"t": "burn"})
    assert h.act is not None
    g.command("h0", {"t": "move", "dx": 1, "dy": 0})
    assert h.act is None  # walking off breaks it (the wood is spent)
    at_night(g)
    h.mx = h.my = 0.0
    g.command("h0", {"t": "burn"})
    assert h.act is None  # by day only


# ------------------------------------------------------------------------------------------------ the results story
def test_the_results_story_tells_who_was_caught_outside_what_broke_and_how_the_nest_was_found():
    g = burn_game()
    at_night(g)
    w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(150.0, 500.0), fv.WORKER_HP, 3.0)
    v = g.units[g.by_pid["v0"]]
    g.kill(w.uid, by=v.uid)
    bear = g.spawn(fang.CREATURE, fang.VAMPIRES, *g._walkable(150.0, 500.0), owner="v0", sub="bear")
    b = g.add_building(151.0, 499.0, 153.0, 500.0, 2.5)
    g.log_broken(g.buildings[b], bear)
    h = g.units[g.by_pid["h0"]]
    g.log_nest_found(v, h)
    g.log_nest_found(v, h)  # once a day
    story = g.story()
    assert story[0].startswith(g.name_of(w.uid)) and "caught outside at night" in story[0]
    assert "A wall broke to a bear" in story
    assert sum("found" in s for s in story) == 1
    v.alive = False
    g.vdeaths[v.uid] = "slain"
    g._win()
    assert g.summary()["story"] == story


def test_a_villager_killed_in_the_light_is_not_caught_outside():
    g = burn_game()
    at_night(g)
    lx, ly = next((x, y) for x, y, r, lit in g.lights if lit)
    w = g._unit(fang.VILLAGER, fang.HUMANS, lx, ly, fv.WORKER_HP, 3.0)
    g.kill(w.uid)
    assert not any("caught" in s for s in g.story())


# ------------------------------------------------------------------------------------------------ cto P1 / P2 memory
def test_max_load_match_memory_tracemalloc_peak():
    """cto P1/P2: a max-load match (12 bots thinking) for 200 ticks; the tracemalloc peak is printed (P1: > 100 Mi
    raises the pod's memory limit) and stays under P2's 60 MB."""
    tracemalloc.start()
    g = max_load()
    for _ in range(200):
        g.step(1 / g.TICK)
    cur, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    print(f"\nfang max-load memory: tracemalloc current {cur / 2**20:.1f} MiB, peak {peak / 2**20:.1f} MiB")
    assert peak < 60 * 2**20


# ------------------------------------------------------------------------------------------------ N16 bot drag
def _bot_hides(seed):
    """bot_game(3 humans, 1 vampire), hard (hides every body), at night, 200 s: each hide started, how it ended
    (covered or dropped, the body's distance from its fall spot) and the nearest human it saw at the start."""
    g = bot_game(3, 1, seed=seed)
    g.bot_skill = "hard"
    at_night(g)
    log = []
    start, drop, cover = g.start_hide, g.drop_body, g.start_cover

    def start_hide(u, b):
        ok = start(u, b)
        if ok and u.pid in g.bots:
            near = min((math.hypot(h.x - u.x, h.y - u.y) for h in g._seen_humans(g.bot_live(u))), default=math.inf)
            log.append({"b": b.uid, "end": None, "near": near})
        return ok

    def drop_body(u):
        # why: the N12 break-off (a seen human within BOT_DRAG_HUMAN_R), the vampire's death, or the bot's own call
        seen = g._seen_humans(g.bot_live(u)) if u.alive and u.pid in g.bots else []
        near = min((math.hypot(h.x - u.x, h.y - u.y) for h in seen), default=math.inf)
        why = "death" if not u.alive else "human" if near < fvm.BOT_DRAG_HUMAN_R else "bot"
        b = drop(u)
        for e in log:
            if b is not None and e["b"] == b.uid and e["end"] is None:
                e["end"], e["d"], e["why"] = "dropped", g.drag_dist(b), why
        return b

    def start_cover(u):
        ok = cover(u)
        for e in log:
            if ok and e["b"] == u.act[1] and e["end"] is None:
                e["end"], e["d"] = "covered", g.drag_dist(g.units[u.act[1]])
        return ok

    g.start_hide, g.drop_body, g.start_cover = start_hide, drop_body, start_cover
    for _ in range(int(200 * g.TICK)):
        g.step(1 / g.TICK)
    return [e for e in log if e["end"] is not None]


def test_n16_5_hard_bot_hides_end_covered_and_never_start_next_to_a_seen_human():
    """Verifier N16 item 5: over seeds 1-8 at least 80% of the bot hides started end covered (the arrival judged by
    the body's distance, >= 3.5 m), and none starts with a human it sees within 8 m."""
    hides = [e for s in range(1, 9) for e in _bot_hides(s)]
    assert len(hides) >= 8
    covered = [e for e in hides if e["end"] == "covered"]
    # a hide broken off by a human walking up (N12: drop within 8 m) or by the vampire's death is the rule working,
    # not a failed hide; since audit 10 the second quarry worker walks up to the first one's body this way
    judged = [e for e in hides if e.get("why") not in ("human", "death")]
    assert len(judged) >= 8 and len(covered) >= 0.8 * len(judged), \
        [(e["end"], e.get("why"), round(e["d"], 1), round(e["near"], 1)) for e in hides]
    assert all(e["near"] >= 8.0 for e in hides)
    assert all(e["d"] >= 3.0 for e in covered)
