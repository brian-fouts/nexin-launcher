import pytest
"""Of Fire and Fang step 9, game-designer review round 1 ("Step 9 bot numbers", N12): the human bots' village plan per
difficulty, their nest raids, and the vampire bots' day (shade moves, the day hide). Bounded runs only."""
import math
import random
from types import SimpleNamespace

from arcade.games import fang, fang_botday as bd, fang_botplan as bp, fang_bots as fb, fang_maps, fang_path
from arcade.games import fang_plans as P, fang_village as fv
from arcade.games.fang_shade import DOOR_LIP
from arcade.tests.fang_line import line_items, standing


def bot_game(h=1, v=1, seed=3, skill="normal", speed="normal"):
    g = fang.Game({"bot_skill": skill, "speed": speed}, random.Random(seed))
    for _ in range(h):
        g.add_bot(fang.HUMANS)
    for _ in range(v):
        g.add_bot(fang.VAMPIRES)
    g.begin()
    return g


def at_noon(g):
    g.t = g.static()["day_s"] / 2
    g.step(0.0)


def side(g, s):
    return [u for u in g._players() if u.pid in g.bots and u.side == s]


def area_spot(g, a=0, i=0):
    s = g.m["nest_areas"][a]["spots"][i]
    return float(s["x"]), float(s["y"])


def evidence_toward(g, pid, x, y, n, d=40.0, kind=0):
    """n evidence pieces this player found (kind 0 = human bodies: each a feed it knows of; 1 = drained carcasses),
    each d m off the spot and pointing at it."""
    k = g.knowledge(pid)
    for i in range(n):
        a = math.radians(200 + 35 * i)
        ex, ey = x + d * math.cos(a), y + d * math.sin(a)
        deg = math.degrees(math.atan2(y - ey, x - ex))
        k.ev[900 + i] = [900 + i, round(ex * 10), round(ey * 10), kind, deg, g.t + 1e4]


def path_exists(g, a, b, layer):
    q = fang_path.PathQueue(g.nav)
    r = q.request(g.nav.cell_of(*a), g.nav.cell_of(*b), layer)
    for _ in range(5000):
        if r.done:
            break
        q.run()
    return r.path is not None


# ------------------------------------------------------------------------------------------------ the village plan
def items(g, u):
    """What this hero bot builds, one after the other, each stood up at once: [the plan's pieces], until only stone is left
    or nothing."""
    out = []
    while (it := g.plan_next(u)) is not None and it[0] == "place":
        out.append(it)
        assert g.place_building(*it[1:4], f=(it[5:] or (0,))[0], done=True) is not None, it
        g._side_sees_buildings(fang.HUMANS, force=True)  # a watchpost stands out of everybody's sight
    return out


def pieces(g, *leave):
    """The plan in force as `plan_next` gives it, without these kinds."""
    return [("place", p[0], *P.spot(g, p), p[3] % 2 == 0, p[3]) for p in g.town_lays[g.town_plan]["pieces"] if p[0] not in leave]


@pytest.mark.parametrize("plan", range(3))
def test_easy_builds_a_bell_and_one_tower_then_rests(plan):
    g = bot_game(skill="easy")
    g.switch_plan(plan)
    h = side(g, fang.HUMANS)[0]
    got = items(g, h)
    assert sorted(it[1] for it in got) == ["bell", "tower"] and g.plan_next(h) is None  # rest: no wall, no half of one
    lay = g.town_lays[plan]
    assert {it[2:4] for it in got} == {P.spot(g, P.BELL_PIECE), P.spot(g, lay["inner"][0])}  # inside, no watchpost


@pytest.mark.parametrize("n", [1, 3, 6])
@pytest.mark.parametrize("plan", range(3))
def test_the_wall_the_bots_put_up_is_one_unbroken_line(plan, n):
    """27b: judged on the buildings, not on the layout. Side by side with no gap as drawn, 0.70 m at the four corners, which
    the client's join closes, the gates in it; no vampire gets through, the humans do."""
    g = bot_game(n, n)
    g.switch_plan(plan)
    h = side(g, fang.HUMANS)[0]
    items(g, h)
    walls = [b for b in g.buildings.values() if b.kind in P.WALLS]
    assert_one_line(g, walls, gates=1 if plan == 0 else 2)
    sx, sy = g.m["village"]["storehouse"]
    inside = g._near_walk(sx, sy + 4)
    out = g._near_walk(sx + g.enclosure_r() + fang_maps.LIT_PAD_M + 6, sy)  # past the wall
    assert not path_exists(g, out, inside, "o")  # closed to vampires (the gates shut them out)
    assert path_exists(g, out, inside, "h")  # the humans pass through a gate


def assert_one_line(g, walls, gates):
    """These walls and gates, as they stand, are one closed line: each meets exactly two others."""
    def drawn(b):
        w, d, _ = fv.BOX[b.kind]
        w, d = (w, d) if b.f % 2 == 0 else (d, w)
        return b.cx - w / 2, b.cy - d / 2, b.cx + w / 2, b.cy + d / 2
    boxes = {b.bid: drawn(b) for b in walls}
    near = {b.bid: [o.bid for o in walls if o is not b and P.gap(boxes[b.bid], boxes[o.bid]) <= P.CORNER_GAP + 0.01]
            for b in walls}
    assert all(len(v) == 2 for v in near.values()), near
    gaps = [P.gap(boxes[a], boxes[b]) for a in near for b in near[a] if a < b]
    corners = [d for d in gaps if d > 1e-6]
    assert len(corners) == 4 and all(abs(d - P.CORNER_GAP) <= 0.01 for d in corners), corners
    first = walls[0].bid
    seen, at = {first}, first
    while (nxt := next((k for k in near[at] if k not in seen), None)) is not None:
        seen.add(nxt)
        at = nxt
    assert len(seen) == len(walls) and first in near[at]  # once round, and closed
    assert sum(b.kind == "gate" for b in walls) == gates
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    assert all(fv.DOOR_DIR[b.f][0] * (b.cx - vx) + fv.DOOR_DIR[b.f][1] * (b.cy - vy) < 0 for b in walls)  # braces inside


@pytest.mark.parametrize("skill", ["normal", "hard"])
@pytest.mark.parametrize("plan", range(3))
def test_an_all_bot_town_goes_up_in_its_plans_order(plan, skill):
    g = bot_game(3, 3, skill=skill)
    g.switch_plan(plan)
    h = side(g, fang.HUMANS)[0]
    assert items(g, h) == pieces(g, "forge")  # the forge from day 2 on (test_fang_forge)
    assert g.plan_next(h) is None


def test_the_tower_count():
    g = bot_game(1, 1)
    p = math.ceil(2 * math.pi * g.enclosure_r() / 60)
    assert g.tower_count() == p + 0  # V = 1: floor(1/2) = 0
    assert bot_game(6, 6).tower_count() == math.ceil(2 * math.pi * bot_game(6, 6).enclosure_r() / 60) + 3


def test_a_broken_ring_segment_is_the_next_item_again_once_they_know():
    g = bot_game(1, 1)
    h = side(g, fang.HUMANS)[0]
    for it in pieces(g):
        if it[1] in P.WALLS:
            g.place_building(*it[1:4], f=it[5], done=True)
    assert g.plan_next(h)[1] not in P.WALLS
    items(g, h)
    wall = next(b for b in g.buildings.values() if b.kind == "wall")
    g.destroy_building(wall.bid)
    assert g.plan_next(h) is None  # it fell unseen: nobody misses it (fair bots, TP-R15)
    g._side_sees_buildings(fang.HUMANS, force=True)
    it = g.plan_next(h)
    assert it[1] == "wall" and abs(it[2] - wall.cx) < 0.01 and abs(it[3] - wall.cy) < 0.01


def test_hard_turns_stone_rings_line_to_stone_from_day_3_gate_first():
    g = bot_game(1, 1, skill="hard")
    g.switch_plan(0)
    h = side(g, fang.HUMANS)[0]
    items(g, h)
    g.day = 2
    assert g.plan_next(h) is None
    g.day = 3
    it = g.plan_next(h)
    assert it[0] == "upgrade" and g.buildings[it[1]].kind == "gate"
    assert g.plan_cost(it) == {"stone": fv.UPGRADE["gate"][0]}
    order = []
    while (it := g.plan_next(h)) is not None:
        order.append(g.buildings[it[1]])
        g._apply_upgrade(order[-1])
        g._side_sees_buildings(fang.HUMANS, force=True)
    assert [g._plan_ident(b.row()) for b in order] == [P.ident(p) for p in g.town_lays[0]["pieces"] if p[0] in P.WALLS]
    for skill, plan in (("normal", 0), ("hard", 1), ("hard", 2)):  # Normal never; the other two plans keep a wooden line
        g = bot_game(1, 1, skill=skill)
        g.switch_plan(plan)
        h = side(g, fang.HUMANS)[0]
        items(g, h)
        g.day = 4
        assert g.plan_next(h) is None


def test_a_lost_starter_light_comes_back_last():
    g = bot_game(1, 1)
    g.switch_plan(0)
    h = side(g, fang.HUMANS)[0]
    lost = [b for b in g.buildings.values() if b.kind == "brazier" or b.kind == "torch" and not g.is_hearth(b)]
    for b in lost:
        g.destroy_building(b.bid)
    g._side_sees_buildings(fang.HUMANS, force=True)
    got = items(g, h)
    n = len(pieces(g))
    assert got[:n] == pieces(g) and got[n][1] == "brazier" and {it[1] for it in got[n + 1:]} == {"torch"}
    lights = [b for b in g.buildings.values() if b.kind == "torch"]
    for b in lost:  # (one of them is the plan's own corner torch at 1v1)
        assert b.kind == "brazier" or any(math.hypot(b.cx - t.cx, b.cy - t.cy) <= 2.0 for t in lights)


@pytest.mark.parametrize("n,keep", [(1, (25, 5)), (3, (36, 5)), (6, (60, 8))])
def test_the_plan_waits_for_spare_stock(n, keep):
    """Item 7: SPARE (25 wood, 5 stone) or tonight's lamps and a night's repairs, whichever is more."""
    g = bot_game(n, n)
    g.switch_plan(0)
    h = side(g, fang.HUMANS)[0]
    it = g.plan_next(h)
    assert it[1] == "gate" and tuple(g.bot_keep().values()) == keep
    assert fb.SPARE == {"wood": 25, "stone": 5}
    cost = g.plan_cost(it)
    for k in g.res:
        g.res[k] = g.bot_keep().get(k, 0) + cost.get(k, 0)
    assert g.bot_pays(it)
    g.res["wood"] -= 1
    assert not g.bot_pays(it)
    tower = next(x for x in pieces(g) if x[1] == "tower")
    g.res.update(wood=999, stone=keep[1] + fv.COST["tower"]["stone"])
    assert g.bot_pays(tower)
    g.res["stone"] -= 1
    assert not g.bot_pays(tower)
    g._burn_paid_day = g.day  # tonight's wood is paid
    assert g.bot_keep()["wood"] == max(25, math.ceil(5 * g.s0 / 6))


def test_a_light_leaves_its_own_wood_for_tonight():
    g = bot_game(1, 1)
    assert g.bot_keep("brazier")["wood"] == max(25, g.plan_reserve(weapon=False)[0] + fv.BURN["brazier"])
    assert g.bot_keep("brazier")["wood"] > g.bot_keep("wall")["wood"]


@pytest.mark.parametrize("plan", range(3))
def test_a_normal_1v1_ring_closes_during_day_2(plan):
    """Bounded all-bot run (fast speed, <= 2 days of ticks): the wall stands done during day 2, as one line."""
    g = bot_game(1, 1, speed="fast")
    g.switch_plan(plan)
    ring = line_items(g)
    done = None
    cyc = g.static()["day_s"] + g.static()["night_s"]
    while g.t < 2 * cyc and done is None and not g.result:  # step 5: a match that ends never hangs the loop
        g.step(1 / g.TICK)
        if g.tick_no % 40 == 0 and all(standing(g, it) for it in ring) and \
                all(b.done for b in g.buildings.values() if b.kind in ("wall", "gate")):
            done = (g.day, g.phase)
    assert done is not None and done[0] == 2, done
    assert_one_line(g, [b for b in g.buildings.values() if b.kind in P.WALLS], gates=1 if plan == 0 else 2)


def test_a_worker_waiting_on_the_last_ring_site_steps_off_and_the_ring_still_closes():
    # 92588124: a berry picker whose bushes were picked bare waited on the last ring piece (the storehouse door) all
    # day 2; can_place said "Someone is standing there" until dusk and the ring stayed 23 of 24
    g = bot_game(1, 1)
    at_noon(g)
    g.switch_plan(0)
    h = side(g, fang.HUMANS)[0]
    ring = line_items(g)
    sh = next(b for b in g.buildings.values() if b.kind == "storehouse")
    last = min(ring, key=lambda it: math.hypot(it["x"] - sh.door[0], it["y"] - sh.door[1]))
    target = ("place", last["k"], last["x"], last["y"], last["ax"], last["f"])
    for it in pieces(g):
        if it != target:
            g.place_building(*it[1:4], f=it[5], done=True)
    assert g.plan_next(h) == target
    g.res.update(wood=500, stone=200)
    for n in g.nodes:
        if n["kind"] == "berries":
            n["amt"] = 0  # every bush picked bare: a picker waits where it stands
    w = next(v for v in g.units.values() if v.kind == fang.VILLAGER and v.leader is None)
    w.job = ("gather", next(n["i"] for n in g.nodes if n["kind"] == "berries"))
    w.carry, w.path, w.dest = None, [], None
    w.x, w.y = g._walkable(last["x"], last["y"])
    w.mx = w.my = 0.0
    b = next(v for v in g.units.values() if v.kind == fang.VILLAGER and v.leader is None and v is not w)
    b.x, b.y = g._walkable(h.x + 1.5, h.y)
    g.follow_act(h, {"v": [b.uid]})  # the hero already has its builder (as on day 2): nobody recruits the waiter
    assert b.leader == h.uid
    assert g.can_place(last["k"], last["x"], last["y"], f=last["f"]) == "Someone is standing there"
    f = g._f()
    end = g.t + 60 * f
    while g.t < end and not standing(g, last):
        g.step(0.05)
    assert standing(g, last)  # the gap closed
    x0, y0, x1, y1 = last["fp"]
    assert not (x0 <= w.x <= x1 and y0 <= w.y <= y1)  # never built on top of him
    assert w.job[0] == "gather"  # still on its job for the dawn refill (never starve the economy)


def test_a_site_whose_builder_died_gets_another_one():
    """A Firelight town stood still from day 2 on: the builder was killed at its site, and one own site at a time."""
    g = bot_game(1, 1)
    at_noon(g)
    g.vampire_bot = lambda u, dt: None
    g.res.update(wood=500, stone=200)
    h = side(g, fang.HUMANS)[0]

    def site():
        return next((b for b in g.buildings.values() if b.owner == h.pid and not b.done), None)
    while site() is None:
        g.step(0.05)
    b = site()
    first = next(v for v in g.units.values() if v.job == ("build", b.bid))
    g.kill(first.uid)
    for _ in range(60 * g.TICK):
        g.step(0.05)
        if b.done:
            break
    assert b.done and site() is not b


# ------------------------------------------------------------------------------------------------ raids
def raid_game(skill, soldiers_near=True, w=None):
    """`w`: the two near soldiers' weapon (N17: start kits are bows; a Hard raid party carries axes, made first)."""
    g = bot_game(1, 1, skill=skill)
    g.t = g.static()["day_s"] * 0.15  # early day: time for the far areas too
    g.step(0.0)
    assert g.phase == "day"
    h = side(g, fang.HUMANS)[0]
    if soldiers_near:
        for v in [v for v in g.units.values() if v.kind == fang.SOLDIER][:2]:
            v.x, v.y = g._walkable(h.x + 2, h.y)
            v.w = w or v.w
    return g, h


def test_easy_never_raids_even_knowing_the_nest():
    g, h = raid_game("easy")
    evidence_toward(g, h.pid, *area_spot(g), 3)
    assert g._raid_start(h) is None


def test_normal_raids_on_two_pieces_naming_one_area_not_on_one():
    g, h = raid_game("normal")
    evidence_toward(g, h.pid, *area_spot(g), 1)
    assert g.nest_known(h)[1] == 1 and g._raid_start(h) is None
    evidence_toward(g, h.pid, *area_spot(g), 2)
    r = g._raid_start(h)
    assert r is not None
    area_xy = [(float(s["x"]), float(s["y"])) for s in g.m["nest_areas"][0]["spots"]]
    assert r["spot"] in area_xy


def test_hard_raids_on_one_piece_and_the_party_is_the_hero_and_two_soldiers():
    g, h = raid_game("hard", w="axe")
    evidence_toward(g, h.pid, *area_spot(g, 1), 1)
    r = g._raid_start(h)
    assert r is not None and len(r["soldiers"]) == bp.RAID_SOLDIERS
    assert all(g.units[i].kind == fang.SOLDIER and g.units[i].leader == h.uid for i in r["soldiers"])
    assert not [v for v in g.units.values() if v.leader == h.uid and v.uid not in r["soldiers"]]


def test_no_omniscience_a_bot_never_raids_a_nest_it_has_not_learned_about():
    """The vampire sleeps in its nest a short walk off, the hero bot knows nothing of it: no raid, whatever the
    difficulty; the same nest found by evidence (or seen) starts one."""
    g, h = raid_game("hard")
    v = side(g, fang.VAMPIRES)[0]
    sx, sy = area_spot(g)
    v.x, v.y, v.nest = sx, sy, (sx, sy, "spot")
    for _ in range(int(10 * g.TICK)):
        g.step(1 / g.TICK)
    k = g.knowledge(h.pid)
    assert not k.ev and not any(e.get("kind") == fang.VAMPIRE for e in k.seen.values())
    assert g.nest_known(h) is None and h.pid not in g.bot_raids
    k.seen["x"] = {"t": g.t, "x": sx, "y": sy + 1, "kind": fang.VAMPIRE}  # it saw the vampire at the spot
    assert g.nest_known(h) == ((sx, sy), 2)


def test_no_raid_that_cannot_be_home_by_dusk_minus_30():
    g, h = raid_game("hard", w="axe")
    evidence_toward(g, h.pid, *area_spot(g, 2), 2)
    spot = g.nest_known(h)[0]
    need, _ = g._raid_time(h, spot)
    margin = bp.RAID_HOME_S * g._f()
    g.left = need + margin - 1.0  # one second short of home by dusk - 30 s
    assert g._raid_time(h, spot)[0] > g._raid_time(h, spot)[1] and g._raid_start(h) is None
    g.left = need + margin + 1.0
    assert g._raid_start(h) is not None


def test_burn_needs_spare_plus_20_wood_storm_needs_the_dps_formula():
    g, h = raid_game("hard", w="sword")  # N17: the sword's 15 s total is the old soldier's 6 dps x 15
    soldiers = [v for v in g.units.values() if v.kind == fang.SOLDIER][:2]
    dps = sorted([8.0, 6.0, 6.0], reverse=True)
    assert g.storm_ok(h, [h] + soldiers) == ((dps[0] + dps[1]) * 0.5 * 15 >= g.known_vampire_blood(h))
    assert g.known_vampire_blood(h) == g.vampire_max(3)  # no feeds known: a level 3 (105 blood at kV 1)
    k = g.knowledge(h.pid)
    for i in range(12):  # bodies it found: feeds, levels
        k.ev[i] = [i, 0, 0, 0, 0.0, g.t + 1e4]
    assert g.known_vampire_blood(h) > g.vampire_max(3) and not g.storm_ok(h, [h] + soldiers)
    assert fb.SPARE["wood"] + bp.BURN_SPARE == 45


def test_a_bounded_hard_run_burns_a_known_nest_with_the_soldiers_at_the_exit():
    g, h = raid_game("hard")
    v = side(g, fang.VAMPIRES)[0]
    v.hp = v.max = 1e6  # the sleeper survives the sun: this test is about the raid
    sx, sy = area_spot(g)
    evidence_toward(g, h.pid, sx, sy, 2)
    g.res["wood"] = 200
    burnt, near = False, False
    for _ in range(int(150 * g.TICK)):
        g.step(1 / g.TICK)
        if any(until > g.t for until in g.burnt.values()):
            burnt = True
        r = g.bot_raids.get(h.pid)
        if r is not None and r["mode"] in ("burn", "watch"):
            ex, ey = r["spot"][0], r["spot"][1] - DOOR_LIP
            near |= all(math.hypot(g.units[i].x - ex, g.units[i].y - ey) <= 25.0 for i in r["soldiers"])
        if burnt and near:
            break
    assert burnt and near
    assert any("raid" in t for _, t, _ in [(a, b, c) for a, b, c in g.story_log])


def test_a_raid_without_wood_storms_only_when_the_formula_allows():
    g, h = raid_game("hard", w="axe")
    sx, sy = area_spot(g)
    evidence_toward(g, h.pid, sx, sy, 2, kind=1)  # carcasses: no feeds known, an L3 (105) the party out-damages
    assert g.storm_ok(h, [h] + [v for v in g.units.values() if v.kind == fang.SOLDIER][:2])
    low = fb.SPARE["wood"] + bp.BURN_SPARE - 1
    modes = set()
    for _ in range(int(120 * g.TICK)):
        g.res["wood"] = min(g.res["wood"], low)  # the woodcutters keep cutting: hold the stock under the burn line
        g.step(1 / g.TICK)
        r = g.bot_raids.get(h.pid)
        if r is not None:
            modes.add(r["mode"])
        if "storm" in modes:
            break
    assert "storm" in modes and "burn" not in modes and not g.burnt


# ------------------------------------------------------------------------------------------------ vampire bots by day
def day_vampire(level=3, blood=1.0):
    g = bot_game(1, 1)
    at_noon(g)
    v = side(g, fang.VAMPIRES)[0]
    v.level = level
    v.max = g.vampire_max(level)
    v.hp = v.max * blood
    return g, v


def test_the_day_hide_is_for_level_3_up_with_half_blood_only():
    g, v = day_vampire(blood=0.4)
    assert not g.bot_day_hide(v, [], 0.4)
    g, v = day_vampire(level=2)
    assert not g.bot_day_hide(v, [], 1.0)


def test_a_safe_hide_is_shaded_for_6_slices_and_3_m_from_humans_and_their_trail():
    g, v = day_vampire()
    win = g._window(bd.HIDE_SLICES)
    assert len(win) == bd.HIDE_SLICES or len(set(win)) >= 1
    nav = g.nav
    k = next(k for k in range(len(nav.walk)) if nav.walk[k] and all(g.shade.cell_shaded(b, k) for b in win)
             and not g.burnt_at(*nav.center(k)))
    assert g._hide_safe(v, k, [])
    x, y = nav.center(k)

    class H:
        pass
    h = H()
    h.x, h.y = x + 2.0, y
    assert not g._hide_safe(v, k, [h])  # 2 m from a human it sees
    h.x = x + 4.0
    assert g._hide_safe(v, k, [h])
    v.trail = {nav.cell_of(x + 2.0, y): g.t}  # a human walked there in the last 60 s
    assert not g._hide_safe(v, k, [])
    sun = next((kk for kk in range(len(nav.walk)) if nav.walk[kk] and not g.shade.cell_shaded(win[-1], kk)), None)
    if sun is not None:
        assert not g._hide_safe(v, sun, [])  # sunlit in one of the next 6 slices


def test_the_hide_search_never_crosses_sun():  # N12 round 3: HIDE_HOP 0
    g, v = day_vampire()
    v.x, v.y = g.nav.center(g.nav.cell_of(v.x, v.y))
    known = [(v.x + 20.0, v.y)]
    pick = g.pick_hide(v, [], known)
    if pick is None:
        return
    cell, path = pick
    b0 = g.bucket_at(g.t)
    run = best = 0.0
    for c in path:
        if not g.shade.cell_shaded(b0, c):
            run += g.nav.cell
            best = max(best, run)
        else:
            run = 0.0
    assert bd.HIDE_HOP == 0 and best == 0 and cell == path[-1]


def test_a_hide_is_picked_from_the_nest_only_and_its_way_back_must_hold():
    g, v = day_vampire()
    sx, sy = area_spot(g)
    v.nest = (sx, sy, "spot")
    v.x, v.y = g._walkable(sx + 25, sy)
    g._known_humans = lambda u: [(u.x + 10.0, u.y)]
    assert not g.bot_day_hide(v, [], 1.0) and v.hide is None  # away from its nest: no new hide
    nav, b = g.nav, g.bucket_at(g.t)
    row = [k for k in range(len(nav.walk)) if nav.walk[k]][:40]
    sun = [k for k in row if not g.shade.cell_shaded(b, k)]
    shade = [k for k in row if g.shade.cell_shaded(b, k)]
    assert g.route_ok(shade[:5], [b]) and not g.route_ok(shade[:3] + sun[:1] + shade[3:5], [b])  # one sun cell: no
    if len(sun) >= 2:
        assert not g.route_ok(shade[:2] + sun[:2] + shade[2:4], [b])  # 4 m of sun on a hide's way: no
        assert g.route_ok(shade[:2] + sun[:2] + shade[2:4], [b], hop=bd.SAFE_HOP)  # stranded: home over <= 13 m


def stranded(blood=52.0, t=762.8):
    """A level 3 bot in shade 12 m from its nest, after a stag by day: the shade it came by has moved."""
    g, v = day_vampire()
    for u in [u for u in g.units.values() if u is not v and u.pid is None]:
        g.units.pop(u.uid)
    h = side(g, fang.HUMANS)[0]
    h.x, h.y = g._walkable(g.play[2] - 4, g.play[1] + 4)
    g.t = t
    g.phase, g.left, g.day = fang.clock_at(t, g.speed)
    g.step(0.0)
    v.nest = (62.0, 96.0, "spot")
    v.x, v.y, v.hp, v.hide, v.retreat, v.hide_t = 66.6, 107.4, blood, None, None, 0.0
    g._sight()
    assert g.phase == "day" and not g.sunlit(v)
    return g, v


@pytest.mark.parametrize("blood", [15.0, 30.0, 52.0, 80.0, 105.0])
@pytest.mark.parametrize("t", [750.0, 757.0, 762.8, 775.0])
def test_a_bot_away_from_its_nest_by_day_never_burns_on_the_way_home(blood, t):
    """Step 17b, seed 4: its way home crossed the sun three times, each run under the safe hop. The second and third burnt
    on from where the one before stopped."""
    g, v = stranded(blood, t)
    burnt, last = 0.0, v.hp
    while g.phase == "day":
        g.step(0.05)
        assert v.alive, (t, blood, round(g.t, 1))
        if v.sun_t > 0:
            burnt += last - v.hp
        last = v.hp
    assert burnt <= max(0.65 * blood, 5.0), burnt  # half for the way, the rest for shade that moves off


def test_the_way_home_counts_all_the_sun_on_it():
    g, v = day_vampire()
    nav, b = g.nav, g.bucket_at(g.t)
    walk = g._open_cells()
    k0 = next(k for k in range(nav.w * nav.h) if all(walk[k:k + 14]))
    way = list(range(k0, k0 + 14))
    v.x, v.y = nav.center(k0)
    only = bytearray(len(walk))

    def lay(sun):
        shade = bytearray(b"\x01") * (nav.w * nav.h)
        for i in sun:
            shade[way[i]] = 0
        g.shade.static = SimpleNamespace(get=lambda _b: shade)  # (the real one is shared by every match)
        g.shade.dyn = SimpleNamespace(get=lambda _b: bytes(nav.w * nav.h))
    for k in way:
        only[k] = 1
    g._open_cells = lambda: bytes(only)
    home = nav.center(way[-1])
    lay(range(3, 8))  # one run of 10 m
    assert g.hop_home(v, *home) == way and g.sun_on_way(v, way) == 10.0
    lay([*range(1, 6), *range(8, 13)])  # two, 4 m of shade between them
    assert g.hop_home(v, *home) is None and g.sun_on_way(v, way) == 20.0
    lay([2, 3, 6, 7])  # 8 m in two runs
    assert g.hop_home(v, *home) == way
    v.hp = 12.0
    assert g.hop_home(v, *home) is None  # too little blood for 8 m


def test_a_hop_costs_at_most_half_the_blood_and_a_burn_under_way_counts():
    from arcade.games.fang_vampire import sun_damage
    g, v = day_vampire()
    assert g.hop_m(v) == bd.SAFE_HOP
    v.hp = 50.0
    assert g.hop_m(v) == bd.SAFE_HOP  # the full hop from about half its blood on
    for hp, was in ((25.0, 0.0), (10.0, 0.0), (50.0, 1.5)):
        v.hp, v.sun_t = hp, was
        m = g.hop_m(v)
        assert 0 < m < bd.SAFE_HOP
        assert sun_damage(3, was, was + m / g.speed_of(v), g._f()) == pytest.approx(hp / 2)
    v.hp = 0.0
    assert g.hop_m(v) == 0


def test_a_bot_that_goes_after_an_animal_by_day_gives_up_its_hide():
    g, v = day_vampire(blood=0.5)
    v.hide, v.hide_route = 5, [1, 5]
    stag = next(u for u in g.units.values() if u.kind == fang.STAG)
    stag.x, stag.y = v.x + 6, v.y
    g.bot_live, g._bot_may_take_animal = lambda u: {stag.uid}, lambda *a: True
    g.light_level, g._shaded_way = lambda x, y: 0.0, lambda *a: True
    assert g.bot_day_feed(v, 0.5)
    assert v.hide is None and v.hide_route is None


def _times(g):
    return [g.t + j * g.bucket_len() for j in range(bd.HIDE_SLICES + 1)]


def _shaded_way(g, v, n=4):
    """A straight walk of n cells from the vampire's cell, in shade for the whole hide window (or None)."""
    nav, win = g.nav, g._window(bd.HIDE_SLICES)
    k0 = nav.cell_of(v.x, v.y)
    for step in (1, -1, nav.w, -nav.w):
        way = [k0 + i * step for i in range(n + 1)]
        if all(nav.walk[k] and all(g.shade.cell_shaded(b, k) for b in win) for k in way):
            return way
    return None


def test_a_hide_whose_only_way_crosses_one_sun_cell_is_refused():  # N12 round 3 Done means 1
    g, v = day_vampire()
    nav, b = g.nav, g.bucket_at(g.t)
    way = None
    for a in g.m["nest_areas"]:  # a nest spot whose cell starts a straight way in exact shade
        for sp in a["spots"]:
            v.x, v.y = nav.center(nav.cell_of(float(sp["x"]), float(sp["y"])))
            v.nest = (v.x, v.y, "spot")
            way = _shaded_way(g, v)
            if way and g.way_shaded(v, way, _times(g)):
                break
            way = None
        if way:
            break
    assert way, "no shaded way from any nest spot"
    sun = next(k for k in range(len(nav.walk)) if nav.walk[k] and not g.shade.cell_shaded(b, k))
    g._known_humans = lambda u: [(u.x + 10.0, u.y)]
    g.pick_hide = lambda u, humans, known: (way[-1], way[:2] + [sun] + way[2:])  # the only way: one sun cell
    assert not g.bot_day_hide(v, [], 1.0) and v.hide is None
    g.pick_hide = lambda u, humans, known: (way[-1], way)  # the same hide, all in shade: taken once the exact check
    v.hide_t = 0.0  # has run over the window, one time a tick (cto T1)
    took = []
    for _ in range(bd.HIDE_SLICES + 2):
        g._hide_tick = -1  # a new tick
        took.append(g.bot_day_hide(v, [], 1.0))
    assert took == [False] * (bd.HIDE_SLICES + 1) + [True] and v.hide == way[-1]


def test_the_exact_check_samples_the_line_every_half_metre_over_the_window():
    """A way whose cells are all shaded is still refused when the exact shade leaves one 0.5 m sample in sun."""
    g, v = day_vampire()
    nav = g.nav
    v.nest = None
    way = None
    for k in range(0, len(nav.walk), 7):
        if nav.walk[k]:
            v.x, v.y = nav.center(k)
            way = _shaded_way(g, v, n=6)
            if way and g.way_shaded(v, way, _times(g)):
                break
            way = None
    assert way
    calls = []
    real = g.shade.in_shade

    def spy(x, y, sun):
        calls.append((x, y))
        return real(x, y, sun)
    g.shade.in_shade = spy
    g.way_shaded(v, way, _times(g))
    first = calls[:int(6 * nav.cell / bd.WAY_STEP) + 1]  # the first window time's pass along the line
    assert first[0] == (v.x, v.y) and all(math.hypot(a[0] - b[0], a[1] - b[1]) <= bd.WAY_STEP + 1e-9
                                          for a, b in zip(first, first[1:]))
    x, y = first[len(first) // 2 + 1]  # a point between two cell centres
    g.shade.in_shade = lambda px, py, sun: not (abs(px - x) < 1e-9 and abs(py - y) < 1e-9) and real(px, py, sun)
    assert not g.way_shaded(v, way, _times(g))  # one sample in sun: refused


def test_the_hide_search_path_never_loops():
    """Regression: re-parenting a sunlit cell under a shaded one it led to made the path back loop forever (a
    whole-match hang in a Hard raid run). From many starts round the nest areas, every path is a simple 4-connected walk
    from the start to the hide."""
    g, v = day_vampire()
    nav = g.nav
    for a in g.m["nest_areas"]:
        for s in a["spots"]:
            for dx, dy in ((0, 0), (12, 0), (-12, 6), (0, -15)):
                v.x, v.y = g._walkable(s["x"] + dx, s["y"] + dy)
                pick = g.pick_hide(v, [], [(v.x + 18.0, v.y + 6.0), (v.x - 15.0, v.y)])
                if pick is None:
                    continue
                cell, path = pick
                assert len(set(path)) == len(path) and path[0] == nav.cell_of(v.x, v.y) and path[-1] == cell
                for p0, p1 in zip(path, path[1:]):
                    (j0, i0), (j1, i1) = divmod(p0, nav.w), divmod(p1, nav.w)
                    assert abs(i0 - i1) + abs(j0 - j1) == 1


def test_an_exposed_vampire_is_home_by_dusk_minus_30():
    g, v = day_vampire()
    v.nest = (v.x, v.y, "spot")
    v.raided = g.day  # its nest was raided today
    g.left = 20.0
    assert not g.bot_day_hide(v, [], 1.0)
    v.hide = g.nav.cell_of(v.x, v.y)  # a hide it already holds is given up too
    assert not g.bot_day_hide(v, [], 1.0) and v.hide is None


def test_a_sunlit_vampire_bot_retreats_to_shade_that_is_not_its_burnt_nest():
    g, v = day_vampire()
    sx, sy = area_spot(g)
    v.nest = (sx, sy, "spot")
    v.x, v.y = sx, sy
    g.burnt[(sx, sy)] = g.t + 1e4
    g.step(0.0)
    assert g.sunlit(v)
    g.vampire_bot_day(v, [], 1.0)
    assert v.retreat, "runs for shade"
    assert not g.burnt_at(*v.retreat[-1])


def test_day_moves_use_the_shade_layer_only():
    """A day move never falls back to the plain layer (that walked the 1v1 bot through the sun to its death)."""
    g, v = day_vampire(level=2)
    sx, sy = area_spot(g)
    v.nest = (sx, sy, "spot")
    seen = []
    orig = g._goto

    def spy(u, x, y, repath=0.5, layer="h"):
        seen.append(layer)
        return orig(u, x, y, repath=repath, layer=layer)
    g._goto = spy
    for dx in (30, -30, 20, -20, 40):
        v.x, v.y = g._walkable(sx + dx, sy)
        if not g.sunlit(v):
            break
    assert not g.sunlit(v)
    g.vampire_bot_day(v, [], 1.0)
    assert seen and all(layer == g.young_layer(v) for layer in seen)


def test_pick_hide_worst_case_over_the_nest_spots_at_max_load_is_within_1_5_ms():
    """cto RV2: the shade-window check is O(1) a cell (no bucket rebuilt per call), blocked cells are marked once per
    search; worst case over the 9 nest spots at max load (200 buildings): 1.45 ms Mac. The assert keeps x3 for CI."""
    import time
    from arcade.tests.test_fang import max_load
    g = max_load()
    at_noon(g)
    for _ in range(40 * int(g.TICK)):  # play on until the live buckets (incl. the bots' 6-slice window) are built
        g.step(1 / g.TICK)
        if not g.shade.dyn.todo:
            break
    assert not g.shade.dyn.todo
    v = side(g, fang.VAMPIRES)[0]
    v.level, v.max = 5, g.vampire_max(5)
    v.hp = v.max
    humans = [u for u in g.units.values() if u.side == fang.HUMANS and u.alive][:12]
    v.trail = {g.nav.cell_of(u.x, u.y): g.t for u in humans}
    work0 = g.shade.dyn.work
    worst = 0.0
    for a in g.m["nest_areas"]:
        for s in a["spots"]:
            v.x, v.y = g.nav.center(g.nav.cell_of(float(s["x"]), float(s["y"])))
            known = [(v.x + 18.0, v.y + 6.0), (v.x - 14.0, v.y - 10.0), (v.x + 4.0, v.y - 22.0)]
            here = [type("H", (), {"x": x, "y": y})() for x, y in known]
            best = math.inf
            for _ in range(3):
                t0 = time.perf_counter()
                g.pick_hide(v, here, known)
                best = min(best, time.perf_counter() - t0)
            worst = max(worst, best)
    assert g.shade.dyn.work == work0  # no building rastered by the searches
    assert worst <= 0.0045, f"pick_hide worst {worst * 1000:.2f} ms"
    # RV2b: the first search after a build (and after a destroy) is as cheap: the build only rasters itself into the
    # live and memo arrays, no bucket is rebuilt inside the search. Measured on the Mac (2026-12-18, shared with other
    # sessions): worst over the 9 spots 1.35-1.36 ms warm, 1.48-1.58 ms first after a build (was 11.6 ms).
    cold = 0.0
    for i, (a, s) in enumerate((a, s) for a in g.m["nest_areas"] for s in a["spots"]):
        g.destroy_building(max(g.buildings))  # at the cap: one goes, one is built
        b = g.add_building(150 + i * 4, 470, 152 + i * 4, 472, 2)
        assert b is not None
        v.x, v.y = g.nav.center(g.nav.cell_of(float(s["x"]), float(s["y"])))
        known = [(v.x + 18.0, v.y + 6.0), (v.x - 14.0, v.y - 10.0), (v.x + 4.0, v.y - 22.0)]
        here = [type("H", (), {"x": x, "y": y})() for x, y in known]
        w0 = g.shade.dyn.work
        t0 = time.perf_counter()
        g.pick_hide(v, here, known)
        cold = max(cold, time.perf_counter() - t0)
        assert g.shade.dyn.work == w0, "a bucket was built inside the search"
    assert cold <= 0.0045, f"pick_hide after a build {cold * 1000:.2f} ms"
    print(f"pick_hide warm {worst * 1000:.2f} ms, after a build {cold * 1000:.2f} ms")


def test_one_exact_way_check_a_tick_is_within_the_think_slot():
    """N12 round 3 / cto T1 (RV2c: <= 4 ms Pi a think slot): the exact check of a picked hide's way runs one window time
    a tick, never in the pick's tick. Worst over the 9 nest spots at max load, one time: ~0.6 ms Mac for an 11-cell
    way; the assert keeps x3 for CI (as the pick's)."""
    import time
    from arcade.tests.test_fang import max_load
    g = max_load()
    at_noon(g)
    for _ in range(40 * int(g.TICK)):
        g.step(1 / g.TICK)
        if not g.shade.dyn.todo:
            break
    v = side(g, fang.VAMPIRES)[0]
    v.level, v.max = 5, g.vampire_max(5)
    v.hp = v.max
    worst = 0.0
    for a in g.m["nest_areas"]:
        for s in a["spots"]:
            v.x, v.y = g.nav.center(g.nav.cell_of(float(s["x"]), float(s["y"])))
            v.nest = (v.x, v.y, "spot")
            known = [(v.x + 18.0, v.y + 6.0), (v.x - 14.0, v.y - 10.0), (v.x + 4.0, v.y - 22.0)]
            pick = g.pick_hide(v, [type("H", (), {"x": x, "y": y})() for x, y in known], known)
            if pick is None:
                continue
            real = g.shade.in_shade
            g.shade.in_shade = lambda x, y, sun: real(x, y, sun) or True  # the whole line (a pass that never fails)
            best = math.inf
            for _ in range(3):
                t0 = time.perf_counter()
                g.way_shaded(v, pick[1], [g.t])
                best = min(best, time.perf_counter() - t0)
            g.shade.in_shade = real
            worst = max(worst, best)
    print(f"exact way check, one time: worst {worst * 1000:.2f} ms")
    assert worst <= 0.0045, f"way check worst {worst * 1000:.2f} ms"


def test_the_plan_is_laid_out_at_match_start_not_in_a_play_tick(monkeypatch):  # cto RV3, TP-R21
    g = bot_game(1, 1)
    lays = g.town_lays
    assert len(lays) == 3 and g.bot_items()
    monkeypatch.setattr(P, "layout", None)
    for _ in range(40):
        g.step(1 / g.TICK)
    assert g.town_lays is lays


def test_what_is_left_is_worked_out_once_a_change():
    g = bot_game(6, 6)
    first = g.bot_items()
    assert g.bot_items() is first
    it = first[0]
    g.place_building(*it[1:4], f=it[5])
    assert g.bot_items() == first[1:]  # a site counts: the next hero bot takes the next piece


def test_no_piece_stands_on_a_starter_light():
    for h, v in ((1, 1), (6, 1), (6, 6)):
        g = bot_game(h, v)
        lights = [b for b in g.buildings.values() if b.kind in ("torch", "brazier")]
        for lay in g.town_lays:
            for p in lay["pieces"]:
                x0, y0, x1, y1 = g._plan_foot(p)  # (a starter torch may be that very piece: it counts)
                assert not any(x0 < b.x1 and b.x0 < x1 and y0 < b.y1 and b.y0 < y1 for b in lights
                               if g._plan_ident(b.row()) != P.ident(p))
    assert len(line_items(bot_game(1, 1))) <= 24
