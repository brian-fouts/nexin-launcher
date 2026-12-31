"""Of Fire and Fang, feedback 2026-12-19 step 10: villagers stay in the lit town at night, the economy is kept (owner
642bf563; the "Steps 10-11 brief: night" items 1-2 and Done means 1-4 in docs/arcade/of-fire-and-fang.md; cto FN1,
FN2). Reproduced first: a human-player village worked straight through the night, out in the dark."""
import math
import random
import time

import pytest

from arcade.games import fang, fang_maps, fang_path, fang_plans
from arcade.games import fang_night as fn
from arcade.games import fang_village as fv
from arcade.tests.test_fang_village import game, run, unit
from arcade.tests.timing import perf_scale

F = fang_maps.time_factor


def crew(g):
    return [u for u in g.units.values() if u.alive and u.side == fang.HUMANS and u.kind in (fang.VILLAGER, fang.SOLDIER)]


def to_window(g, before=0.5):
    """Jump the clock to `before` seconds ahead of the recall window of the first night."""
    g.t = g._night_times()[0] - before
    g.step(0.05)


def big(h, v, speed="fast", seed=1):
    g = fang.Game({"speed": speed}, random.Random(seed))
    assert g.seat("h0", "Hero", fang.HUMANS)  # a real player: the village is not bot-run
    for _ in range(h - 1):
        g.add_bot(fang.HUMANS)
    for _ in range(v):
        g.add_bot(fang.VAMPIRES)
    g.begin()
    return g


def run_to_nightfall(g, spent):
    fall = g._night_times()[1]
    while g.t < fall:
        g.step(0.05)
        spent.append(g.paths.spent)


def outside(g):
    """Villagers that should be in the light at nightfall but stand on a cell lit < 0.55."""
    return [(u.uid, u.kind, round(g.spot_light(u.x, u.y), 2), u.job) for u in crew(g)
            if u.leader is None and u.post is None and getattr(u, "ordered_t", -1e9) < g._night_times()[0]
            and g.spot_light(u.x, u.y) < fn.LIT_SPOT]


# ------------------------------------------------------------------------------------------- when (item 1 formula)
def test_leave_time_follows_the_brief_formula():
    assert fn.leave_lead_s(0.0) == 20.0 and fn.leave_lead_s(100.0) == 45.0
    assert fn.leave_lead_s(39 / 2.1) == pytest.approx(1.2 * 39 / 2.1 + 5)  # the quarry, laden: 27.3 s
    assert fn.leave_lead_s(39 / 2.1) - 39 / 2.1 == pytest.approx(8.7, abs=0.1)  # in ~8 s before nightfall
    for speed, f in fang_maps.SPEEDS.items():  # x f, like every timer
        assert fn.leave_lead_s(0.0, f) == pytest.approx(20 * f)
        assert fn.leave_lead_s(30.0 * f, f) == pytest.approx(f * fn.leave_lead_s(30.0))


def test_a_worker_leaves_at_its_own_time_from_its_walk_home():
    g = game(settings={"speed": "normal"})
    w = next(u for u in crew(g) if u.kind == fang.VILLAGER)
    w.job, w.carry = ("gather", 0), None
    lit = g.lit_spots()
    far = max((k for k, d in enumerate(lit.field) if d != math.inf and d < 60), key=lambda k: lit.field[k])
    w.x, w.y = g.nav.center(far)
    walk = g.walk_home_s(w)
    assert walk == pytest.approx(lit.field[far] / fang_maps.WALK_SPEED)
    opens, fall, _ = g._night_times()
    leave = fall - fn.leave_lead_s(walk)
    g.t = leave - 0.1
    g._dusk_tick()
    g.dusk_check(w)
    assert w.uid not in g.dusk_jobs and w.job == ("gather", 0)
    g.t = leave + 0.01
    g._dusk_tick()
    g.dusk_check(w)
    assert g.dusk_jobs[w.uid] == ("gather", 0) and w.job[0] == "hold"
    assert g.spot_light(w.job[1], w.job[2]) >= fn.LIT_SPOT
    w.carry = ("wood", fv.CARRY)  # laden: x0.7, so the walk home is longer
    assert g.walk_home_s(w) == pytest.approx(walk / fv.CARRY_MULT)


# ------------------------------------------------------------------------------------------- Done means 1 (+ FN1)
@pytest.mark.parametrize("h,v", [(1, 1), (6, 6)])
def test_every_unordered_villager_is_on_a_lit_spot_by_nightfall(h, v):
    g = big(h, v)
    to_window(g)
    spent = []
    run_to_nightfall(g, spent)
    assert outside(g) == []
    assert max(spent) <= fang_path.BUDGET  # FN1: re-routes staggered through the PathQueue budget
    assert g.lit_recomputes == 1  # FN1: one list; no light changed this dusk
    assert len(g.dusk_jobs) >= len(crew(g)) - 2 * h  # everyone but tower bowmen and guards already in the light


def test_sixty_unordered_villagers_all_get_in_within_the_budget():
    """cto FN1: 60 unordered villagers at dusk: expansions <= budget every tick, all inside a lit pool by nightfall."""
    g = big(6, 6)
    sx, sy = g.m["village"]["storehouse"]
    rng = random.Random(3)
    while len(crew(g)) < 60:
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(15, 35)
        x, y = g._walkable(sx + d * math.cos(a), sy + d * math.sin(a))
        k = g.nav.cell_of(x, y)
        if k < 0 or not g.nav.walk[k]:
            continue  # off the nav grid (past the river): nowhere a villager can stand
        u = g.spawn(fang.VILLAGER, fang.HUMANS, x, y)
        u.job = ("gather", g._nearest_node("wood", u.x, u.y)["i"])
    to_window(g)
    spent = []
    run_to_nightfall(g, spent)
    assert len(crew(g)) >= 60 and outside(g) == []
    assert max(spent) <= fang_path.BUDGET


def test_no_villager_leaves_before_the_window_opens():
    g = big(1, 1)
    to_window(g, before=3.0)
    run(g, 2.0)
    assert g.dusk_jobs == {}


# ------------------------------------------------------------------------------------------- Done means 2 (FN2)
def recalled_worker(g):
    to_window(g)
    run_to_nightfall(g, [])
    return next(u for u in crew(g) if u.kind == fang.VILLAGER and u.uid in g.dusk_jobs and g.dusk_jobs[u.uid][0] == "gather")


def test_dawn_resumes_the_saved_jobs():
    g = big(1, 1)
    w = recalled_worker(g)
    saved = dict(g.dusk_jobs)
    g.t = g._night_times()[2] - 0.01  # dawn
    g.step(0.05)
    for uid, job in saved.items():
        u = g.units[uid]
        if u.alive:
            assert u.job == job or (job[0] in ("gather", "hunt") and u.job[0] == job[0]), (uid, job, u.job)
    assert w.job[0] == "gather" and g.dusk_jobs == {}


def test_an_order_given_at_night_is_kept_until_its_load_is_home_and_again_by_day():
    g = big(1, 1)
    w = recalled_worker(g)
    hero = unit(g, "h0")
    hero.x, hero.y = w.x + 2, w.y + 2
    node = g._nearest_node("stone", w.x, w.y)
    g.t += 0.3
    g.command("h0", {"t": "cmd", "v": [w.uid], "c": "gather", "tgt": {"id": node["i"]}})
    assert w.job == ("gather", node["i"]) and w.uid not in g.dusk_jobs
    run(g, 5.0)  # many think ticks at night: not sent back to the light
    assert w.job == ("gather", node["i"]) and w.uid not in g.dusk_jobs
    w.carry = ("stone", 1)
    g._put_down(w)  # owner 2026-12-31: "civilians should come into the town at night and stay there"
    run(g, 0.5)
    assert w.job[0] == "hold" and g.dusk_jobs[w.uid] == ("gather", node["i"])
    g.t = g._night_times()[2] - 0.01
    g.step(0.05)
    assert w.job == ("gather", node["i"])


def test_followers_are_never_recalled_and_one_taken_at_night_keeps_its_day_job_for_h():
    g = big(1, 1)
    hero = unit(g, "h0")
    f0 = next(u for u in crew(g) if u.kind == fang.VILLAGER)
    g._take(hero, f0)
    to_window(g)
    run_to_nightfall(g, [])
    assert f0.uid not in g.dusk_jobs and f0.job == ("follow", hero.uid)
    w = next(u for u in crew(g) if u.kind == fang.VILLAGER and u.uid in g.dusk_jobs and g.dusk_jobs[u.uid][0] != "hold")
    day_job = g.dusk_jobs[w.uid]
    g._take(hero, w)
    assert w.uid not in g.dusk_jobs and w.prev[:2] == day_job[:2]


# ------------------------------------------------------------------------------------------- Done means 3
def test_a_light_going_out_moves_its_huddlers_to_the_next_lit_spot_in_one_recompute():
    g = big(1, 1)
    to_window(g)
    run_to_nightfall(g, [])
    lit = g.lit_spots()
    torch = next(b for b in g.buildings.values() if b.kind == "torch" and b.light is not None and
                 any(lit.at[k][4] == g.lights.index(b.light) for k in g._spot_of.values()))
    i = g.lights.index(torch.light)
    on_it = [uid for uid, k in g._spot_of.items() if lit.at[k][4] == i]
    n0 = g.lit_recomputes
    g.destroy_building(torch.bid)
    for _ in range(6):  # they see it within 5 sight passes: the recall goes by what the village knows (LS-R7)
        g.step(0.05)
    assert g.lit_recomputes == n0 + 1
    new = g.lit_spots()
    for uid in on_it:
        u = g.units[uid]
        assert g._spot_of[uid] in new.at and g.spot_light(u.job[1], u.job[2]) >= fn.LIT_SPOT
    assert len(set(g._spot_of.values())) == len(g._spot_of)  # one villager a spot


def test_everybody_moves_though_somebody_asks_for_the_lit_spots_between_two_ticks():
    g = big(1, 1)
    to_window(g)
    run_to_nightfall(g, [])
    lit = g.lit_spots()
    at = [lit.at[k][4] for k in g._spot_of.values()]
    torch = max((b for b in g.buildings.values() if b.kind == "torch" and b.light is not None), key=lambda b: at.count(g.lights.index(b.light)))
    held = dict(g._spot_of)
    g.destroy_building(torch.bid)
    for _ in range(20):
        g.step(0.05)
        g.lit_spots()  # as an order does, through `dusk_check`
    assert any(k not in g.lit_spots().at for k in held.values())
    assert held.keys() <= g._spot_of.keys(), (held.keys() - g._spot_of.keys())
    assert all(k in g.lit_spots().at for k in g._spot_of.values())
    assert all(g.spot_light(u.job[1], u.job[2]) >= fn.LIT_SPOT for u in (g.units[uid] for uid in held))


def test_a_laden_worker_delivers_before_going_in():
    g = big(1, 1, speed="normal")
    w = next(u for u in crew(g) if u.kind == fang.VILLAGER)
    w.job, w.carry = ("gather", g._nearest_node("wood", w.x, w.y)["i"]), ("wood", fv.CARRY)
    g.dusk_jobs[w.uid] = w.job
    g._send(w, g._pick_spot(w))
    wood = g.res["wood"]
    run(g, 60, until=lambda: w.carry is None)
    assert w.carry is None and g.res["wood"] == wood + fv.CARRY  # delivered, never dropped
    run(g, 30, until=lambda: math.hypot(w.x - w.job[1], w.y - w.job[2]) <= 1.5 and w.state == 0)
    assert math.hypot(w.x - w.job[1], w.y - w.job[2]) <= 1.5 and g.spot_light(w.x, w.y) >= fn.LIT_SPOT


def test_a_bot_run_village_keeps_its_own_huddle():
    g = fang.Game({"speed": "fast", "bot_skill": "normal"}, random.Random(2))
    g.add_bot(fang.HUMANS)
    g.seat("v", "V", fang.VAMPIRES)
    g.begin()
    to_window(g)
    run_to_nightfall(g, [])
    assert g.dusk_jobs == {} and g.night_jobs  # N12: Normal / Hard unchanged


# ------------------------------------------------------------------------------------------- Done means 4 (item 2)
CYCLE = fang_maps.DAY_S + fang_maps.NIGHT_S
WORK_WHOLE = CYCLE  # today: a human village works the whole 540 s


def huddled_work_s(d_m):
    """Seconds a worker on a node d m out works a cycle once it comes in at night: the day less its leave lead
    (laden walk home, the worst case)."""
    return fang_maps.DAY_S - fn.leave_lead_s(d_m / (fang_maps.WALK_SPEED * fv.CARRY_MULT))


@pytest.mark.parametrize("s0", [8, 48])  # 1v1, 6v6
@pytest.mark.parametrize("band", ["water_s", "wood_s", "quarry_s"])
def test_huddled_income_per_cycle_is_never_below_whole_cycle_income_at_carry_6(band, s0):
    lo, hi = fang_maps.RULES[band]
    d = (lo + hi) / 2 * fang_maps.WALK_SPEED  # the band middle, metres
    trip = fv.gather_trip_s(d)
    before = 6 * WORK_WHOLE / trip
    after = fv.CARRY * huddled_work_s(d) / trip
    assert after >= before, (band, s0, round(before, 1), round(after, 1))


@pytest.mark.parametrize("s0", [8, 48])
def test_food_per_cycle_is_not_lower(s0):
    """Berries are bound by the dawn refill (ceil(1.5 S0 / 5) bushes of 5, a bush a load whatever the carry) and
    meat by the herds' regrowth: the pickers' time in the light never binds."""
    bushes = math.ceil(1.5 * s0 / fv.BERRY_BUSH)
    supply = bushes * fv.BERRY_BUSH
    lo, hi = fang_maps.RULES["berry_s"]
    trip = fv.gather_trip_s((lo + hi) / 2 * fang_maps.WALK_SPEED)
    pickers = max(1, s0 // 4)  # the start jobs: a quarter of the workers on berries
    cap_before = pickers * WORK_WHOLE / trip * min(6, fv.BERRY_BUSH)
    cap_after = pickers * huddled_work_s((lo + hi) / 2 * fang_maps.WALK_SPEED) / trip * min(fv.CARRY, fv.BERRY_BUSH)
    assert min(supply, cap_after) >= min(supply, cap_before)
    assert fv.ANIMAL_FOOD == 12  # a carcass is one load either way


# ------------------------------------------------------------------- first 10 minutes audit item 7 (2026-12-20)
@pytest.mark.parametrize("h,v", [(1, 1), (6, 6)])
def test_the_village_centre_and_the_heroes_start_spots_are_lit_the_centre_brightest(h, v):
    """Audit 7: at night the centre, where the heroes start and stand, read as a dark gap between the ring torches'
    discs. The hearth torch makes it the brightest spot, every hero start spot a lit spot, and it joins the huddle."""
    g = big(h, v)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    hearth = [b for b in g.buildings.values() if g.is_hearth(b)]
    assert len(hearth) == 1 and hearth[0].light is not None
    centre = g.spot_light(vx, vy)
    r = fang_maps.enclosure_r(g.s0)
    ring = [g.spot_light(vx + d * math.cos(a / 8), vy + d * math.sin(a / 8)) for a in range(50) for d in (3, r / 2)]
    assert centre >= 0.99 and centre >= max(ring)
    for x, y in g.m["spawns"]["heroes"]:
        assert g.spot_light(x, y) >= fn.LIT_SPOT, (x, y)
    lit = g.lit_spots()
    i = g.lights.index(hearth[0].light)
    assert any(s[4] == i for s in lit.spots)  # the huddle uses it


def test_the_bots_torch_plan_ignores_the_hearth():
    """Audit 7: the hearth is not a ring torch, so a bot village still rebuilds a lost ring torch."""
    g = big(1, 1)
    ring = [b for b in g.buildings.values() if b.kind == "torch" and not g.is_hearth(b)]
    assert len(ring) == fang.starter_torches(g.s0)
    assert g._plan_torches() is None
    g.destroy_building(ring[0].bid)
    g._side_sees_buildings(fang.HUMANS, force=True)  # they build by what they remember (step 27b)
    it = g._plan_torches()
    assert it is not None and it[1] == "torch" and math.hypot(it[2] - ring[0].cx, it[3] - ring[0].cy) <= 2.0


# ------------------------------------------------------------------------------- an all-bot village's night shift (TP item 7)
def bot_town(n, skill, plan=None):
    """An all-bot village at noon of day 1; with a `plan`: that town stands finished, nobody inside its walls' cells."""
    g = fang.Game({"speed": "fast", "bot_skill": skill}, random.Random(1))
    for _ in range(n):
        g.add_bot(fang.HUMANS)
        g.add_bot(fang.VAMPIRES)
    g.begin()
    if plan is not None:
        g.switch_plan(plan)
        for p in g.town_lays[plan]["pieces"]:
            assert g.place_building(p[0], *fang_plans.spot(g, p), f=p[3], done=True) is not None
    return g


# 6, 12, 18 and 36 workers: nobody at 1v1 and on Easy, else three quarters, half a worker rounded up
@pytest.mark.parametrize("n,skill,out", [(1, "normal", 0), (1, "hard", 0), (2, "normal", 9), (3, "normal", 14), (3, "hard", 14), (6, "normal", 27),
                                         (6, "hard", 27), (1, "easy", 0), (3, "easy", 0), (6, "easy", 0)])
@pytest.mark.parametrize("plan", [None, 0, 1, 2])
def test_a_bot_village_leaves_its_night_shift_out_and_calls_everybody_else_in(n, skill, out, plan):
    """With and without a finished wall the same number: how many spots the wall leaves free doesn't decide it any more."""
    g = bot_town(n, skill, plan)
    workers = [u for u in crew(g) if u.kind == fang.VILLAGER]
    jobs = {u.uid: u.job for u in workers}
    g._recall()
    stay = [u for u in workers if u.job[0] != "hold"]
    assert len(stay) == out and stay == workers[len(workers) - out:]  # the first ones are called, as before
    assert all(u.job == jobs[u.uid] and u.uid not in g.night_jobs for u in stay)
    called = [u for u in crew(g) if u not in stay and (u.kind == fang.VILLAGER or skill != "easy")]  # Easy leaves its soldiers
    assert called and all(u.job[0] == "hold" and u.uid in g.night_jobs for u in called)
    spots = [u.job[1:] for u in called]
    assert len(set(spots)) == len(spots)
    if skill != "easy":
        assert all(g.spot_light(*q) >= fn.LIT_SPOT for q in spots)
    g._release()
    assert all(u.job == jobs[u.uid] for u in workers)


@pytest.mark.parametrize("plan", [0, 1, 2])
def test_when_the_huddle_is_full_the_rest_stand_on_the_nearest_lit_spots_inside_the_wall(plan):
    g = bot_town(6, "normal", plan)
    hx, hy = g.huddle_spot()
    taken = g._slots(hx, hy, 60, ring0=False)
    more = g._lit_inside(20, hx, hy, taken)
    assert len(more) == 20 and len(taken) < 36
    home = g.paths.region(g.nav.cell_of(hx + 2, hy), "o")
    for i, q in enumerate(more):
        assert g.spot_light(*q) >= fn.LIT_SPOT and g.paths.region(g.nav.cell_of(*q), "o") == home  # inside, the gates shut
        assert all(math.hypot(q[0] - x, q[1] - y) >= 1.99 for x, y in taken + more[:i])
    away = [math.hypot(x - hx, y - hy) for x, y in more]
    assert away == sorted(away)
    g._slots = lambda x, y, n, ring0=True: taken[:3]  # hardly any room: still nobody is forgotten
    g._recall()
    assert sum(u.job[0] == "hold" for u in crew(g) if u.kind == fang.VILLAGER) == 9


@pytest.mark.parametrize("n", [1, 3, 6])
def test_a_village_with_a_person_has_no_night_shift(n):
    g = big(n, n)
    called = []
    g._recall = lambda: called.append(1)
    g._lit_inside = lambda *a: called.append(2)
    to_window(g)
    run_to_nightfall(g, [])
    assert not called and not g.night_jobs and not g.bot_village()
    assert {u.uid for u in crew(g) if u.leader is None and u.post is None and u.job[0] != "hold" and u.kind == fang.VILLAGER
            and getattr(u, "ordered_t", -1e9) < g._night_times()[0] and u.job[0] in ("gather", "hunt")} == set()


# ------------------------------------------------------------------- a people's village behind a finished wall (TP item 3b)
def walled(n=6, plan=0, leave=(), pieces=None, seed=1, speed="fast"):
    """(game with a person, its line's walls and gates) at noon, the town finished but for the line's pieces numbered in
    `leave`; the vampires' bots stand still."""
    g = big(n, n, speed=speed, seed=seed)
    g.vampire_bot = lambda u, dt=None: None
    g.town_round = None
    g.switch_plan(plan)
    lay = g.town_lays[plan]
    line = pieces or lay["line"]
    skip = [line[i] for i in leave]
    bs = [g.place_building(p[0], *fang_plans.spot(g, p), f=p[3], done=True)
          for p in line + ([] if pieces else [p for p in lay["pieces"] if p[0] not in fang_plans.WALLS]) if p not in skip]
    assert all(bs)
    g._side_sees_buildings(fang.HUMANS, force=True)
    return g, [b for b in bs if b.kind in fang_plans.WALLS]


def recalled(g, wait=25.0):
    """To nightfall and `wait` s on. (the recalled villagers, those of them who stand outside the wall by the real grid)"""
    to_window(g)
    run_to_nightfall(g, [])
    run(g, wait * F(g.speed))
    us = [g.units[uid] for uid in g.dusk_jobs if g.units[uid].alive]
    home = g.paths.region(g.nav.cell_of(*g.storehouses()[0].door), "o")
    return us, [u.uid for u in us if g.paths.region(g.nav.cell_of(u.job[1], u.job[2]), "o") != home or
                g.paths.region(g.nav.cell_of(u.x, u.y), "o") != home]


def old_way(g):
    g.wall_inside = lambda: None
    return g


@pytest.mark.parametrize("n", [1, 3, 6])
@pytest.mark.parametrize("plan", [0, 1, 2])
def test_nobody_is_called_in_to_a_spot_outside_a_finished_wall(plan, n):
    g, _ = walled(n, plan)
    assert g.wall_inside() is not None
    us, out = recalled(g)
    assert len(us) >= 6 * n and out == [] and len(set(g._spot_of.values())) == len(us)
    assert all(g.spot_light(u.x, u.y) >= fn.LIT_SPOT for u in us)
    assert not any(u.job[0] in ("gather", "hunt") for u in crew(g) if u.leader is None)


@pytest.mark.parametrize("plan", [0, 1, 2])
def test_with_one_wall_missing_everything_is_as_before(plan):
    a, b = walled(6, plan, leave=(7,))[0], old_way(walled(6, plan, leave=(7,))[0])
    assert a.wall_inside() is None
    recalled(a, 0.0), recalled(b, 0.0)
    assert a._spot_of and a._spot_of == b._spot_of and a.dusk_jobs == b.dusk_jobs
    assert [(u.x, u.y) for u in crew(a)] == [(u.x, u.y) for u in crew(b)]


def unseen(g):
    """From now on the humans' memory of the buildings stands still."""
    see = g._side_sees_buildings
    g._side_sees_buildings = lambda side, *a, **k: None if side == fang.HUMANS else see(side, *a, **k)
    return g


@pytest.mark.parametrize("plan", [0, 1, 2])
def test_a_wall_broken_unseen_changes_no_spot_no_time_and_nothing_a_human_gets(plan):
    """And a gate's broken bar neither. As soon as somebody sees the gap the wall isn't closed any more."""
    (a, _), (b, line) = walled(6, plan), walled(6, plan)
    for g in (a, b):
        unseen(g)
        for u in crew(g):  # at home, so nobody walks through the gap
            u.x, u.y = g._walkable(*g.storehouses()[0].door)
            u.job, u.path = ("hold", u.x, u.y), []
            u.leader = None
    gap = next(x for x in line if x.kind == "wall")
    b.destroy_building(gap.bid)
    next(x for x in line if x.kind == "gate" and x.bid in b.buildings).broken = True
    assert b._free(gap.cx, gap.cy) and not a._free(gap.cx, gap.cy)
    far = a.play[0] + 9.0, a.play[1] + 9.0
    for g in (a, b):  # one is still out at work
        w = next(u for u in crew(g) if u.kind == fang.VILLAGER)
        w.x, w.y = g._walkable(*far)
        w.job = ("gather", g._nearest_node("wood", w.x, w.y)["i"])
        g._lit_spots = None  # a light changed: the real grid is read again
        to_window(g)
        g.t = g._night_times()[1] - 40 * F(g.speed)
    wa, wb = (next(u for u in crew(g) if u.kind == fang.VILLAGER) for g in (a, b))
    for g in (a, b):
        g.lit_spots()
        g._field_tick = -1  # (another tick than the one that read the lights again)
    assert a.walk_home_s(wa) == b.walk_home_s(wb) > 0
    for g in (a, b):
        g._spot_of, g.dusk_jobs = {}, {}
        for u in sorted(crew(g), key=lambda u: u.uid):
            g._send(u, g._pick_spot(u))
            g.dusk_jobs[u.uid] = u.job
    assert a._spot_of == b._spot_of
    assert a.view("h0") == b.view("h0") and a.static("h0") == b.static("h0")
    del b._side_sees_buildings
    b._side_sees_buildings(fang.HUMANS)
    assert b.wall_inside() is None and a.wall_inside() is not None


def test_when_the_spots_inside_run_out_the_rest_stand_in_the_dark_inside():  # owner 2026-12-31: into the town
    g, _ = walled(6, 1)
    to_window(g)
    while g.light_home()._todo:
        g._light_tick()  # the shadows of a town put up at once
    town = g.wall_inside()
    town.spots = town.spots[:10]
    us, out = recalled(g, 0.0)
    held = list(g._spot_of.values())
    assert sum(k in {s[0] for s in town.spots} for k in held) == 10 and all(k in town.cells for k in held)
    assert not any(u.job[0] in ("gather", "hunt") for u in crew(g) if u.leader is None and u.post is None)  # nobody stays at work
    assert len(set(held)) == len(held) == len(us)


def test_a_hand_built_ring_counts():
    """The 3v3 town's line round a 1v1 village, whose own plan has another line."""
    ring = fang_plans.layout(fang_plans.STONE_RING, 24, 2)["line"]
    g, _ = walled(1, 1, pieces=ring)
    assert set(map(tuple, ring)) != set(map(tuple, g.town_lays[1]["line"])) and g.wall_inside() is not None
    us, out = recalled(g)
    assert len(us) >= 6 and out == []


@pytest.mark.parametrize("plan", [0, 1, 2])
def test_someone_on_the_far_side_of_the_wall_goes_round_by_the_gate_in_time(plan):
    g, line = walled(6, plan, speed="normal")
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    gates = [b for b in line if b.kind == "gate"]
    far = max((b for b in line if b.kind == "wall"), key=lambda b: min(math.hypot(b.cx - q.cx, b.cy - q.cy) for q in gates))
    d = math.hypot(far.cx - vx, far.cy - vy)
    w = next(u for u in crew(g) if u.kind == fang.VILLAGER)
    w.x, w.y = g._walkable(far.cx + 4 * (far.cx - vx) / d, far.cy + 4 * (far.cy - vy) / d)
    w.job, w.carry, w.path = ("hold", w.x, w.y), None, []
    home = g.paths.region(g.nav.cell_of(*g.storehouses()[0].door), "o")
    assert g.paths.region(g.nav.cell_of(w.x, w.y), "o") != home
    to_window(g)
    if g.spot_light(w.x, w.y) >= fn.LIT_SPOT:
        w.job = ("gather", g._nearest_node("wood", w.x, w.y)["i"])  # a guard in the light would stay
    g.lit_spots()
    g._field_tick = -1
    assert g.walk_home_s(w) * fang_maps.WALK_SPEED > 12.0  # 4 m from the wall, but the gate is farther
    g.t = g._night_times()[1] - fn.leave_lead_s(g.walk_home_s(w)) - 0.3
    w.job = ("gather", g._nearest_node("wood", w.x, w.y)["i"])
    run_to_nightfall(g, [])
    assert w.uid in g.dusk_jobs and g.paths.region(g.nav.cell_of(w.x, w.y), "o") == home


def test_a_wall_finished_or_lost_moves_nobody_who_has_a_spot():
    g, line = walled(3, 1)
    us, _ = recalled(g, 0.0)
    held = dict(g._spot_of)
    n = g._inside_n
    g.destroy_building(line[5].bid)
    g._side_sees_buildings(fang.HUMANS, force=True)
    run(g, 2.0)
    assert g.wall_inside() is None and g._inside_n == n + 1 and g._spot_of == held
    g.buildings[line[8].bid].hp *= 0.5  # damage is news, but no other wall
    g._side_sees_buildings(fang.HUMANS, force=True)
    g.wall_inside()
    assert g._inside_n == n + 1


def recall_cost(g, line):
    """ms the recall takes in each tick from the window's opening to nightfall, 32 lights; twice a wall and a light change."""
    from arcade.tests.test_fang_night11 import lights_32
    lights_32(g)
    to_window(g)
    spent, now, depth = [], [0.0], [0]
    for name in ("wall_inside", "walk_home_s", "_pick_spot", "_dusk_tick"):
        def timed(*a, f=getattr(g, name)):
            depth[0] += 1
            t = time.perf_counter()
            try:
                return f(*a)
            finally:
                depth[0] -= 1
                if not depth[0]:
                    now[0] += (time.perf_counter() - t) * 1000
        setattr(g, name, timed)
    b, fall = line[5], g._night_times()[1]
    while g.t < fall:
        if len(spent) == 40:
            g.destroy_building(b.bid)
        if len(spent) == 80:
            g.place_building(b.kind, b.cx, b.cy, f=b.f, done=True)
        if len(spent) in (40, 80):
            g._side_sees_buildings(fang.HUMANS, force=True)
            g.lights[-1][3] ^= 1
        now[0] = 0.0
        g.step(0.05)
        spent.append(now[0])
    return spent


def test_the_way_inside_costs_little_and_never_much_in_one_tick():
    """cto: <= 0.03 ms a tick more than without it, and no tick that works it out again over 5 ms. The day has no share
    in it at all: nothing is worked out outside the recall, so the mean is over a day and a night."""
    new, old = (min((recall_cost(*make()) for _ in range(3)), key=sum) for make in (
        lambda: walled(6, 1), lambda: (lambda g, line: (old_way(g), line))(*walled(6, 1))))
    f = F("fast")
    cycle = (fang_maps.DAY_S + fang_maps.NIGHT_S) * f / 0.05
    more = (sum(new) - sum(old)) / cycle
    print(f"\nthe recall behind a wall: {sum(new) / len(new):.4f} ms a tick while people come in (before {sum(old) / len(old):.4f}), "
          f"{more:.4f} ms a tick more over a day; worst tick {max(new):.2f} ms (before {max(old):.2f})")
    assert more <= 0.03 * perf_scale() and max(new) <= 5.0 * perf_scale()
