"""Of Fire and Fang step 6c, followers do the hero's work (docs/arcade/of-fire-and-fang.md Plan v1 step 6c, owner
2026-12-18; cto FO1-FO4 + RO4 in docs/tech/of-fire-and-fang.md; game-designer N4 / N12). Short, bounded runs only."""
import math
import platform
import statistics

import pytest

from arcade.games import fang, fang_path
from arcade.games import fang_village as fv
from arcade.tests.test_fang import max_load
from arcade.tests.test_fang_village import at, box_follow, game, lead, open_spot, run, unit, villagers
from arcade.tests.timing import cpu_ms, tickwise_min


def follow(g, pid="h0", **kw):
    g.t += 1.1  # a fresh second for the FOLLOW_RATE limiter
    g.command(pid, {"t": "order", "o": "follow", **kw})


def noorders(g, pid="h0"):
    return [e["why"] for e in g.fx if e.get("k") == "noorder" and e.get("to") == pid]


def state(g):
    return {u.uid: (u.job, u.leader) for u in villagers(g)}


# ------------------------------------------------------------------------------------------------ FO1 follow
def test_f_by_id_takes_that_villager_and_f_with_none_takes_nobody_and_says_point_at_one():
    """Owner 2026-12-20: "follow me should be an order given to a specific nearby unit. not any random nearby unit"."""
    g = game()
    hero = unit(g, "h0")
    near = sorted(villagers(g), key=lambda v: math.hypot(v.x - hero.x, v.y - hero.y))
    pick = near[3]
    follow(g, v=pick.uid)
    assert g.followers(hero) == [pick] and pick.job == ("follow", hero.uid)
    g.fx = []
    follow(g)  # no id: the old nearest-free fallback is gone
    assert g.followers(hero) == [pick] and near[0].leader is None
    assert noorders(g) == [fv.REFUSALS["pick_villager"]]
    g.fx = []
    follow(g, all=True)  # the old Shift+F `all` is gone too: no id, nobody
    assert g.followers(hero) == [pick] and noorders(g) == [fv.REFUSALS["pick_villager"]]


def test_f_takes_a_soldier_too_and_soldiers_keep_guarding():
    g = game()
    hero = unit(g, "h0")
    s = villagers(g, fang.SOLDIER)[0]
    at(g, "h0", s.x + 3, s.y)
    follow(g, v=s.uid)
    assert g.followers(hero) == [s]


@pytest.mark.parametrize("case", ["str", "float", "bool", "dead", "vampire", "far", "unknown", "notinview", "deadhero"])
def test_each_bad_follow_id_is_the_same_silent_no_op_as_an_unknown_one(case):  # FO1 / S3
    g = game()
    hero = unit(g, "h0")
    v = sorted(villagers(g), key=lambda v: math.hypot(v.x - hero.x, v.y - hero.y))[0]
    vid = v.uid
    if case == "str":
        vid = str(v.uid)
    elif case == "float":
        vid = float(v.uid)
    elif case == "bool":
        vid = True
    elif case == "dead":
        g.kill(v.uid)
    elif case == "vampire":
        vid = g.by_pid["v0"]
    elif case == "far":
        at(g, "h0", v.x + fv.COMMAND_R + 1, v.y)
    elif case == "unknown":
        vid = 999999
    elif case == "notinview":
        g._in_view = lambda h, x: False
    elif case == "deadhero":
        g.kill(hero.uid)
    before, g.fx = state(g), []
    follow(g, v=vid)
    assert state(g) == before and g.fx == []


def test_f_never_takes_another_heros_follower_and_a_box_skips_it():  # shared-control default (FO1)
    g = game(humans=2)
    a, b = unit(g, "h0"), unit(g, "h1")
    at(g, "h1", a.x + 2, a.y)
    near = sorted(villagers(g), key=lambda v: math.hypot(v.x - a.x, v.y - a.y))
    follow(g, "h1", v=near[0].uid)
    assert near[0].leader == b.uid
    follow(g, "h0", v=near[0].uid)
    assert near[0].leader == b.uid and not g.followers(a)  # by id: no-op
    box_follow(g, "h0")  # a box over the crew: only the free ones in it follow
    assert near[0].leader == b.uid and near[0] not in g.followers(a) and g.followers(a)


def test_h_lets_go_only_your_own_followers():
    g = game(humans=2)
    a, b = unit(g, "h0"), unit(g, "h1")
    at(g, "h1", a.x + 2, a.y)
    near = sorted(villagers(g), key=lambda v: math.hypot(v.x - a.x, v.y - a.y))
    follow(g, "h0", v=near[0].uid)
    follow(g, "h1", v=near[1].uid)
    mine, theirs = g.followers(a)[0], g.followers(b)[0]
    g.t += 1.1
    g.command("h0", {"t": "order", "o": "hold"})
    assert mine.leader is None and mine.job[0] in ("hold", "gather", "hunt", "build")
    assert theirs.leader == b.uid and theirs.job == ("follow", b.uid)


def test_the_5th_follow_or_hold_act_in_a_second_is_dropped():
    g = game()
    hero = unit(g, "h0")
    near = sorted(villagers(g), key=lambda v: math.hypot(v.x - hero.x, v.y - hero.y))
    for v in near[:4]:
        g.command("h0", {"t": "order", "o": "follow", "v": v.uid})
    assert len(g.followers(hero)) == 4
    g.command("h0", {"t": "order", "o": "follow", "v": near[4].uid})  # the 5th in the same second
    assert len(g.followers(hero)) == 4
    g.t += 1.0
    g.command("h0", {"t": "order", "o": "follow", "v": near[4].uid})
    assert len(g.followers(hero)) == 5


def test_the_21st_follower_is_refused():
    g = game(humans=6)
    hero = unit(g, "h0")
    for _ in range(fv.MAX_FOLLOWERS + 2):
        g.spawn(fang.VILLAGER, fang.HUMANS, *g._walkable(hero.x + 3, hero.y + 3))
    box_follow(g)
    assert len(g.followers(hero)) == fv.MAX_FOLLOWERS
    g.fx = []
    follow(g, v=next(v for v in villagers(g) if v.leader is None and math.hypot(v.x - hero.x, v.y - hero.y) < 5).uid)
    assert len(g.followers(hero)) == fv.MAX_FOLLOWERS and noorders(g) == ["At most 20 villagers follow one hero"]


# ------------------------------------------------------------------------------------------------ FO2 acts
def test_a_place_moves_exactly_one_follower_and_pays_in_the_same_call():
    g = game()
    hero = unit(g, "h0")
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    fol = lead(g, n=3)
    wood = g.res["wood"]
    g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x, "y": y})
    b = [b for b in g.buildings.values() if not b.done][-1]
    assert g.res["wood"] == wood - 10
    assert sum(1 for v in fol if v.job == ("build", b.bid)) == 1
    assert sum(1 for v in fol if v.job == ("follow", hero.uid)) == 2
    assert run(g, 30, until=lambda: b.done)
    run(g, 0.5)
    assert all(v.job == ("follow", hero.uid) for v in fol)  # the builder follows again


@pytest.mark.parametrize("enemies", [False, True])
def test_no_follower_still_places_a_paid_site_that_waits_with_no_message(enemies):
    """Step 8 (planner call 3, owner 18f97712): a site needs no follower; it waits until a worker is commanded to it."""
    g = game(humans=2)
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    if enemies:
        at(g, "v0", x + 4, y - 4)
        g.step(0.05)
    n, wood, g.fx = len(g.buildings), g.res["wood"], []
    g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x, "y": y})
    assert len(g.buildings) == n + 1 and g.res["wood"] == wood - 10
    b = [b for b in g.buildings.values() if not b.done][-1]
    assert [e for e in g.fx if e["k"] == "noorder"] == []
    assert not any(v.job == ("build", b.bid) for v in g.units.values() if v.kind == fang.VILLAGER)


def test_a_soldier_only_group_refuses_economy_acts():
    g = game()
    hero = unit(g, "h0")
    s = villagers(g, fang.SOLDIER)[0]
    g._take(hero, s)
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    n, g.fx = len(g.buildings), []
    g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x, "y": y})
    wood = next(nd for nd in g.nodes if nd["kind"] == "wood")
    g.command("h0", {"t": "order", "o": "gather", "x": wood["x"], "y": wood["y"]})
    only = "No worker follows you, only 1 soldier: point at a worker and press F to build or gather"  # step 7 (5da1c411): says why
    assert len(g.buildings) == n + 1 and noorders(g) == [only]  # step 8: the site is placed and waits
    assert s.job == ("follow", hero.uid)


def test_a_gather_follower_leaves_the_group():
    g = game()
    hero = unit(g, "h0")
    fol = lead(g, n=2)
    wood = next(nd for nd in g.nodes if nd["kind"] == "wood")
    g.command("h0", {"t": "order", "o": "gather", "x": wood["x"], "y": wood["y"]})
    gone = [v for v in fol if v.job == ("gather", wood["i"])]
    assert len(gone) == 1 and gone[0].leader is None and len(g.followers(hero)) == 1


def test_queued_sites_spread_over_free_followers_then_queue_and_are_built_in_click_order():
    g = game(settings={"speed": "fast"})
    hero = unit(g, "h0")
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    a, b = lead(g, n=2)
    g.res["wood"] = 999
    sites = []
    for k in range(5):
        g.t += 0.3  # within PLACE_RATE
        g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x + 4 * k - 8, "y": y + 6})
        sites.append([s for s in g.buildings.values() if not s.done][-1])
    assert len({s.bid for s in sites}) == 5
    busy = [v for v in (a, b) if v.job[0] == "build"]
    assert len(busy) == 2  # both free followers took one first
    queued = sorted(e[1] for v in (a, b) for e in v.errands)
    assert queued == sorted(s.bid for s in sites[2:])
    order = {v.uid: [v.job[1]] + [e[1] for e in v.errands] for v in (a, b)}
    for v in (a, b):  # each builder's list is in click order
        assert order[v.uid] == sorted(order[v.uid])
    done = []
    assert run(g, 120, until=lambda: [done.append(s.bid) for s in sites if s.done and s.bid not in done] and False
               or all(s.done for s in sites))
    for v in (a, b):
        mine = [bid for bid in done if bid in order[v.uid]]
        assert mine == order[v.uid]  # built one after another, in click order
    run(g, 0.5)
    assert a.job == b.job == ("follow", hero.uid)


def test_a_started_queued_wall_turns_solid_while_later_ones_wait_as_ghosts():  # live round 1 note (6b, RO4)
    g = game(settings={"speed": "fast"})
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    (w,) = lead(g, n=1)
    sites = []
    for k in range(3):
        g.t += 0.3
        g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x + 4 * k - 4, "y": y + 6})
        sites.append([s for s in g.buildings.values() if not s.done][-1])
    assert w.job == ("build", sites[0].bid) and [e[1] for e in w.errands] == [s.bid for s in sites[1:]]
    assert run(g, 60, until=lambda: w.job == ("build", sites[1].bid))
    assert sites[0].done and sites[0].solid
    assert not sites[2].solid  # not started yet: still a ghost
    assert run(g, 60, until=lambda: sites[1].work > 0 and sites[1].solid)  # a started wall turns solid
    assert not sites[2].solid


def test_22_walls_with_4_followers_take_under_60_s_of_placing_each_paid_once_and_all_get_built():
    g = game(settings={"speed": "fast"})
    hero = unit(g, "h0")
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    at(g, "h0", vx, vy)
    lead(g, n=4)
    g.res["wood"] = 1000
    ring = []
    for k in range(160):  # 22 open spots on rings 18-24 m out
        a = 2 * math.pi * (k % 40) / 40
        r = 18 + 2 * (k // 40)
        px, py = vx + r * math.cos(a), vy + r * math.sin(a)
        if g.can_place("wall", px, py, hero=hero) is None and all(math.hypot(px - qx, py - qy) > 4.5 for qx, qy in ring):
            ring.append((px, py))
        if len(ring) == 22:
            break
    assert len(ring) == 22
    g.fx = []
    t0, placed = g.t, []
    said, paid = [], []
    for px, py in ring:  # clicks just under the PLACE_RATE cap (4 a second); a spot a walker stands on is clicked again
        for _ in range(20):
            n, wood = len(g.buildings), g.res["wood"]
            g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": px, "y": py})
            said += noorders(g)
            ok = len(g.buildings) > n
            paid.append(wood - g.res["wood"])
            assert paid[-1] == (10 if ok else 0)  # paid in the call that placed it, nothing for a refused click
            if ok:
                placed.append(list(g.buildings.values())[-1])
            run(g, 0.3 + 1e-6)
            if ok:
                break
    assert g.t - t0 <= 60
    assert len(placed) == 22 and sum(paid) == 22 * 10 and not said  # each wall paid once; sites past 4 queue
    assert run(g, 300, until=lambda: all(b.done for b in placed))  # and are all built


def test_an_upgrade_is_paid_at_the_click_and_happens_when_the_follower_gets_there():
    g = game()
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    w = g.place_building("wall", x, y, done=True)
    g.res["stone"] = 20
    (v,) = lead(g, n=1)
    g.command("h0", {"t": "upgrade", "b": w.bid})
    assert g.res["stone"] == 5 and not w.stone and v.job == ("upgrade", w.bid)
    assert run(g, 30, until=lambda: w.stone)
    run(g, 0.5)
    assert v.job == ("follow", unit(g, "h0").uid)


def test_a_paid_upgrade_whose_follower_falls_gives_the_stone_back():
    g = game()
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    w = g.place_building("wall", x, y, done=True)
    g.res["stone"] = 20
    (v,) = lead(g, n=1)
    g.command("h0", {"t": "upgrade", "b": w.bid})
    g.kill(v.uid)
    g.step(0.05)
    assert g.res["stone"] == 20 and not w.stone


# ------------------------------------------------------------------------------------------------ N4 / RO4 H back to the job
def test_a_box_follow_then_h_puts_every_gatherer_back_on_its_job():
    g = game()
    hero = unit(g, "h0")
    jobs = {v.uid: v.job[:2] for v in villagers(g, fang.VILLAGER) if v.job and v.job[0] == "gather"
            and math.hypot(v.x - hero.x, v.y - hero.y) <= fv.COMMAND_R}
    assert jobs
    box_follow(g)
    assert all(g.units[uid].job[0] == "follow" for uid in jobs)
    g.t += 1.1
    g.command("h0", {"t": "order", "o": "hold"})
    assert {uid: g.units[uid].job[:2] for uid in jobs} == jobs


def test_h_sends_back_only_to_a_still_valid_job_else_holds():  # RO4
    g = game()
    hero = unit(g, "h0")
    x, y = open_spot(g)
    site = g.place_building("wall", x, y)
    v = villagers(g, fang.VILLAGER)[0]
    v.job = ("build", site.bid)
    at(g, "h0", v.x + 2, v.y)
    follow(g, v=v.uid)
    assert v.prev == ("build", site.bid)
    g.destroy_building(site.bid)  # the site is gone
    g.t += 1.1
    g.command("h0", {"t": "order", "o": "hold"})
    assert v.job[0] == "hold" and v.leader is None
    # a hunter whose herd died out holds too
    h = villagers(g, fang.VILLAGER)[1]
    h.job = ("hunt", 0, False)
    at(g, "h0", h.x + 2, h.y)
    follow(g, v=h.uid)
    for a in [a for a in g.units.values() if a.alive and a.herd == 0]:
        g.kill(a.uid)
    g.t += 1.1
    g.command("h0", {"t": "order", "o": "hold"})
    assert h.job[0] == "hold"
    assert hero.alive


# ------------------------------------------------------------------------------------------------ FO3 / view
def test_the_follower_count_covers_own_units_only_and_reaches_only_its_player():
    g = game(humans=2)
    a = unit(g, "h0")
    lead(g, n=3)
    assert g.view("h0")["me"]["fol"] == 3 and g.view("h1")["me"]["fol"] == 0
    assert "fol" not in g.view("v0")["me"]
    assert all(v.side == fang.HUMANS and v.alive for v in g.followers(a))
    g.kill(g.followers(a)[0].uid)
    assert g.view("h0")["me"]["fol"] == 2


# ------------------------------------------------------------------------------------------------ dusk warning
def test_the_dusk_warning_counts_your_own_followers_outside_the_light_and_goes_to_you_alone():
    g = game(humans=2)
    a = unit(g, "h0")
    fol = lead(g, n=2)
    lead(g, "h1", n=1)
    out = fol[0]
    out.x, out.y = g._walkable(g.m["village"]["x"] + 80, g.m["village"]["y"] + 60)
    lx, ly = g.lights[0][:2]
    fol[1].x, fol[1].y = lx + 0.5, ly
    for v in g.followers(unit(g, "h1")):
        v.x, v.y = g._walkable(g.m["village"]["x"] - 80, g.m["village"]["y"] + 60)  # h1's: dark too, not counted for h0
    g.fx = []
    g.t = g.static()["day_s"] - fang.EDGE_S - 0.06  # just before dusk
    g.step(0.05)
    while g.phase != "dusk":
        g.step(0.05)
    dark = [e for e in g.fx if e["k"] == "dark"]
    mine = [e for e in dark if e["to"] == "h0"]
    assert len(mine) == 1 and mine[0]["n"] == 1
    assert [e["n"] for e in dark if e["to"] == "h1"] == [1]
    assert g.fx_visible("h0", mine[0]) and not g.fx_visible("h1", mine[0]) and not g.fx_visible("v0", mine[0])
    assert a.alive


def test_no_dusk_warning_when_every_follower_stands_in_a_pool():
    g = game()
    (v,) = lead(g, n=1)
    lx, ly = g.lights[0][:2]
    v.x, v.y = lx + 0.5, ly
    g.t = g.static()["day_s"] - fang.EDGE_S - 0.06  # just before dusk
    g.fx = []
    while g.phase != "dusk":
        g.step(0.05)
    assert not [e for e in g.fx if e["k"] == "dark"]


# ------------------------------------------------------------------------------------------------ FO4 load
def _groups(g, follow=True):
    """6 human heroes driven like players, each with 10 of the 60 villagers (followers, or at their gather jobs)."""
    heroes = [u for u in g._players() if u.side == fang.HUMANS]
    for h in heroes:
        g.bots.discard(h.pid)
        h.mx = h.my = 0.0
    if follow:
        vs = [u for u in g.units.values() if u.alive and u.kind in (fang.VILLAGER, fang.SOLDIER)]
        for i, h in enumerate(heroes):
            h.x, h.y = g._walkable(g.m["village"]["x"] + 14 * math.cos(i), g.m["village"]["y"] + 10 * math.sin(i))
            for v in vs[10 * i:10 * i + 10]:
                v.x, v.y = g._walkable(h.x + (v.uid % 5) - 2, h.y + (v.uid % 3) - 1)
                g._take(h, v)
    else:
        for i, h in enumerate(heroes):
            h.x, h.y = g._walkable(g.m["village"]["x"] + 14 * math.cos(i), g.m["village"]["y"] + 10 * math.sin(i))
    return heroes


LEGS = ((1, 0), (0, 1), (-1, 0), (0, -1))


def _walk(g, heroes, tick):
    """Each hero walks a 4-leg square, 5 s a leg (20 s in all); then stands."""
    leg = tick // 100
    for i, h in enumerate(heroes):
        dx, dy = LEGS[(leg + i) % 4] if leg < 4 else (0, 0)
        h.mx, h.my = dx, dy


def test_6_heroes_with_10_followers_walking_20_s_at_max_load():  # FO4
    g = max_load()
    heroes = _groups(g)
    asks, current = {}, [None]
    real_wp, real_req = g._shared_wp, g.paths.request

    def wp(u, hero):
        current[0] = hero.uid
        try:
            return real_wp(u, hero)
        finally:
            current[0] = None

    def req(*a, **k):
        if current[0] is not None:
            key = (g.tick_no, current[0])
            asks[key] = asks.get(key, 0) + 1
        return real_req(*a, **k)
    g._shared_wp, g.paths.request = wp, req
    spent = []
    for tick in range(460):  # 20 s walking, 3 s standing
        _walk(g, heroes, tick)
        g.step(1 / g.TICK)
        spent.append(g.paths.spent)
    assert max(spent) <= fang_path.BUDGET
    assert max(asks.values(), default=0) <= 1  # at most 1 follow path request per hero per think
    for h in heroes:
        fol = g.followers(h)
        assert len(fol) == 10
        far = [round(math.hypot(v.x - h.x, v.y - h.y), 1) for v in fol]
        assert max(far) <= 8.0, (h.uid, far)  # N12: within the vampire bot threat radius 3 s after the hero stops


def test_following_costs_at_most_0_3_ms_on_the_t1_median():  # FO4 / T1
    def scenario(follow):
        def go():
            g = max_load()
            heroes = _groups(g, follow)
            out = []
            for tick in range(120):
                _walk(g, heroes, tick)
                out.append(cpu_ms(lambda: g.step(1 / g.TICK)))
            return out
        return go
    base = statistics.median(tickwise_min(scenario(False)))
    fol = statistics.median(tickwise_min(scenario(True)))
    print(f"\nfang 6c follow: T1 median {fol:.2f} ms with 6 x 10 followers, {base:.2f} ms with them at work")
    assert fol <= 20.0
    if platform.system() == "Darwin":
        extra = fol - base  # the absolute T1 limit is test_fang_tick_at_max_load
        if extra > 0.3:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
            print(f"\nWARNING: follow extra ms {extra} over its 0.3 budget (cto I2b)")
        assert extra <= 0.6


# ------------------------------------------------------------------------------------------------ gather rate
def test_the_default_village_gathers_as_much_as_step_5_over_a_day():
    """The 1v1 default village's jobs are untouched by 6c (nobody follows until a player presses F): one bounded day
    on Fast gathers within 3% of step 5's figure (measured on step 6b's main before 6c, same seed), times step 10's
    carry 12 (night brief item 2: 309 -> 531, never below)."""
    g = game(settings={"speed": "fast"})
    got = {k: 0 for k in g.res}
    last = dict(g.res)
    day = g.static()["day_s"]
    while g.t < day:
        g.step(0.1)
        for k in g.res:
            got[k] += max(0, g.res[k] - last[k])
        last = dict(g.res)
    total = got["food"] + got["water"] + got["wood"]
    assert total >= STEP5_DAY_GATHER, (total, STEP5_DAY_GATHER)  # never starve the economy
    assert abs(total - STEP10_DAY_GATHER) <= 0.03 * STEP10_DAY_GATHER, (total, STEP10_DAY_GATHER)


# food 39 + water 132 + wood 126 on the step 5 90 m map (bdad9c20 + the step 5 map WIP; was 189 on the 640 m map at
# 90bdd846): the shorter gather paths, not 6c, raise it. Step 5 review (game-designer): default hunters skip herds by
# the nests and come home by dusk - 30 s, which lifts it to 309 (more income, as asked; never less)
STEP5_DAY_GATHER = 309
STEP10_DAY_GATHER = 531  # carry 12 + the hearth torch, same seed (step 10, 2026-12-20)
