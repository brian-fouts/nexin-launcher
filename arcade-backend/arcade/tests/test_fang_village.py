"""Of Fire and Fang step 5, the human economy (docs/arcade/of-fire-and-fang.md Plan v1 step 5, Numbers v1 N2-N5;
cto docs/tech/of-fire-and-fang.md I1/I2/I3, S2/S3, T1): villagers, orders, gather + deliver, upkeep, berries,
buildings (costs, caps, build, shade boxes, lights), gates, pathing, stone upgrades, torches' wood, settlers, arrows,
the alarm bell. Short runs only (a few hundred ticks at most)."""
import math
import random

import pytest

from arcade.games import fang, fang_maps, fang_path
from arcade.games import fang_village as fv


def game(humans=1, vampires=1, settings=None, seed=1):
    g = fang.Game(settings or {}, random.Random(seed))
    for i in range(humans):
        assert g.seat(f"h{i}", f"Hero {i}", fang.HUMANS)
    for i in range(vampires):
        assert g.seat(f"v{i}", f"Vamp {i}", fang.VAMPIRES)
    g.begin()
    return g


def unit(g, pid):
    return g.units[g.by_pid[pid]]


def villagers(g, kind=None):
    return [u for u in g.units.values() if u.alive and u.kind in ((kind,) if kind is not None else (fang.VILLAGER, fang.SOLDIER))]


def at(g, pid, x, y):
    u = unit(g, pid)
    u.x, u.y, u.mx, u.my = float(x), float(y), 0.0, 0.0
    return u


def run(g, seconds, dt=0.05, until=None):
    for _ in range(int(seconds / dt)):
        g.step(dt)
        if until and until():
            return True
    return False


def open_spot(g, near=(300.0, 215.0)):
    """A free build spot on open ground in the village clearing, nobody standing on it."""
    for dx in range(0, 30, 2):
        for dy in range(0, 20, 2):
            x, y = near[0] + dx, near[1] + dy
            if g.can_place("wall", x, y) is None and g.can_place("tower", x, y) is None:
                return x, y
    raise AssertionError("no open spot")


# ------------------------------------------------------------------------------------------------ start (N2, N3)
@pytest.mark.parametrize("h,v", [(1, 1), (6, 6), (1, 6), (6, 1)])
def test_villagers_soldiers_stock_and_cap_scale_with_the_seats(h, v):
    g = fang.Game({}, random.Random(1))
    for i in range(h):
        g.add_bot(fang.HUMANS)
    for i in range(v):
        g.add_bot(fang.VAMPIRES)
    g.begin()
    s0 = 4 * h + 4 * v
    assert len(villagers(g)) == s0 and len(villagers(g, fang.SOLDIER)) == round(s0 / 4)
    assert g.vcap == min(60, s0 + 12)
    assert g.res == {"food": 2 * (s0 + h), "water": 2 * (s0 + h), "wood": 200, "stone": 20}
    fruit = sum(1 for n in g.nodes if n["kind"] == "berries" and n["amt"] == fv.BERRY_BUSH)
    assert fruit == min(16, math.ceil(1.5 * s0 / 5))  # N3: 1.5 S0 food a day in 5-food bushes
    assert any(n["kind"] == "water" for n in g.nodes)
    # every worker starts on a job (water, berries, wood), every soldier holds
    assert all(u.job and u.job[0] == "gather" for u in villagers(g, fang.VILLAGER))
    assert all(u.job and u.job[0] == "hold" for u in villagers(g, fang.SOLDIER))
    assert g.storehouses() and sum(1 for b in g.buildings.values() if b.kind == "torch") == fang.STARTER_TORCHES


def test_gather_trip_math_against_the_numbers_table():
    """N3 rates at 3 m/s and 5 s a load; the built game also carries home at x0.7 (N1), the Built note says so."""
    assert 5 / (2 * 45 / 3 + 5) * 300 == pytest.approx(42.9, abs=0.1)  # wood at 45 m: 43 a day (N3)
    assert fv.gather_trip_s(45) == pytest.approx(45 / 3 + 5 + 45 / 2.1)
    for speed, f in fang_maps.SPEEDS.items():  # the speed setting scales the trip with the clock
        assert fv.gather_trip_s(45, speed) == pytest.approx(f * fv.gather_trip_s(45))


def test_a_worker_gathers_water_and_delivers_it_to_the_storehouse():
    g = game(settings={"speed": "fast"})
    store = g.storehouses()[0]
    node = next(n for n in g.nodes if n["kind"] == "water")
    for u in villagers(g):
        g.kill(u.uid)
    w = g.spawn(fang.VILLAGER, fang.HUMANS, *store.door)
    w.job = ("gather", node["i"])
    water = g.res["water"]
    d = math.hypot(node["sx"] - store.door[0], node["sy"] - store.door[1])
    trip = fv.gather_trip_s(d, "fast")
    assert not run(g, trip * 0.8, dt=0.1, until=lambda: g.res["water"] > water)  # not faster than walking allows
    assert run(g, trip * 0.6, dt=0.1, until=lambda: g.res["water"] > water)
    assert g.res["water"] == water + fv.CARRY and w.carry is None


def test_carrying_and_hunger_slow_a_villager():
    g = game()
    w = villagers(g, fang.VILLAGER)[0]
    w.carry = ("wood", 5)
    w.job = None
    g.step(0.05)
    assert w.mult == pytest.approx(fv.CARRY_MULT)
    w.hungry = 1
    g.step(0.05)
    assert w.mult == pytest.approx(fv.CARRY_MULT * fv.HUNGRY_MULT)


def test_berries_are_picked_from_the_bush_and_the_patch_refills_at_dawn():
    g = game(settings={"speed": "fast"})
    bush = next(n for n in g.nodes if n["kind"] == "berries" and n["amt"] > 0)
    for u in villagers(g):
        g.kill(u.uid)
    w = g.spawn(fang.VILLAGER, fang.HUMANS, bush["sx"], bush["sy"])
    w.job = ("gather", bush["i"])
    assert run(g, 5, until=lambda: w.carry is not None)
    assert w.carry == ("berries", 5) and bush["amt"] == 0
    g._dawn()
    assert bush["amt"] == fv.BERRY_BUSH


# ------------------------------------------------------------------------------------------------ upkeep (N3)
def test_upkeep_at_dawn_feeds_people_then_hunger_then_starvation():
    g = game()
    people = [u for u in g.units.values() if u.alive and u.side == fang.HUMANS]
    n = len(people)
    g.res["food"], g.res["water"] = 2 * n, 2 * n
    cyc = g.static()["day_s"] + g.static()["night_s"]
    g.t = cyc - 0.01
    g.phase = "night"
    g.step(0.05)  # night -> dawn of day 2
    assert g.phase == "dawn" and g.res["food"] == 0 and g.res["water"] == 0
    assert not any(u.hungry for u in people)
    dawn = [e for e in g.fx if e["k"] == "dawn"][-1]
    assert dawn["fed"] == n and dawn["hungry"] == 0
    g.res["food"], g.res["water"] = 2 * 3, 100  # food for 3: the heroes first, then soldiers, then workers
    g._dawn()
    hungry = [u for u in people if u.hungry]
    assert len(hungry) == n - 3 and unit(g, "h0").hungry == 0
    g.res["food"] = 0
    g._dawn()  # unfed two dawns running: starved
    assert all(not u.alive for u in hungry) and g.starved == n - 3
    assert [e for e in g.fx if e["k"] == "dawn"][-1]["starved"] == n - 3
    for u in list(g.units.values()):
        if u.side == fang.HUMANS:
            g.kill(u.uid)
    g.step(0.05)
    assert "starved: " in g.summary()["teams"][1]["note"]  # N13 summary line


def test_a_settler_costs_food_and_water_and_arrives_at_the_next_dawn():
    g = game()
    g.res["food"], g.res["water"] = 100, 100
    n = len(villagers(g))
    g.command("h0", {"t": "settler"})
    assert g.settlers == 1 and g.res["food"] == 80 and g.res["water"] == 90
    g.res["food"], g.res["water"] = 10, 5
    g.command("h0", {"t": "settler"})  # S2: can't pay
    assert g.settlers == 1
    g.command("v0", {"t": "settler"})  # S2: humans only
    assert g.settlers == 1
    g.res["food"], g.res["water"] = 200, 200
    g._dawn()
    assert len(villagers(g)) == n + 1 and g.settlers == 0
    g.settlers = 0
    for _ in range(g.vcap):  # up to the villager cap only
        g.res["food"], g.res["water"] = 200, 200
        g.command("h0", {"t": "settler"})
    assert len(villagers(g)) + g.settlers == g.vcap


# ------------------------------------------------------------------------------------------------ buildings (N4, S2)
def test_placing_pays_the_cost_blocks_only_the_footprint_and_sends_a_builder():
    g = game()
    hero = unit(g, "h0")
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    before = bytes(g.nav.walk)
    ver = g.nav.nav_version
    wood = g.res["wood"]
    g.command("h0", {"t": "place", "k": "wall", "x": x, "y": y})
    b = [b for b in g.buildings.values() if not b.done][-1]
    assert g.res["wood"] == wood - 10 and b.kind == "wall" and b.stage() == 0
    changed = [k for k in range(len(before)) if before[k] != g.nav.walk[k]]
    assert sorted(changed) == sorted(g.nav._cells_in_rect(b.x0, b.y0, b.x1, b.y1)) and len(changed) == 2  # I1
    assert g.nav.nav_version == ver + 1
    assert any(u.job == ("build", b.bid) for u in villagers(g))  # the nearest free worker goes to build it
    assert ("b", b.bid) not in g.shade.casters  # a site casts nothing yet
    assert hero.alive


@pytest.mark.parametrize("case", ["poor", "far", "water", "unit", "nest", "vampire", "kind", "garbage", "cap"])
def test_bad_builds_are_no_ops(case):  # S2 build
    g = game()
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    pid, msg = "h0", {"t": "place", "k": "tower", "x": x, "y": y}
    if case == "poor":
        g.res["stone"] = 5
    elif case == "far":
        at(g, "h0", x + fv.COMMAND_R + 10, y)
    elif case == "water":
        msg.update(x=320, y=158)
        at(g, "h0", 320, 175)
    elif case == "unit":
        w = villagers(g)[0]
        w.x, w.y, w.job = x, y, None
    elif case == "nest":
        s = g.m["nest_areas"][0]["spots"][0]
        msg.update(x=s["x"] + 1, y=s["y"] + 1)
        at(g, "h0", s["x"], s["y"] - 10)
    elif case == "vampire":
        pid = "v0"
        at(g, "v0", x, y - 8)
    elif case == "kind":
        msg["k"] = "castle"
    elif case == "garbage":
        msg.update(x="a lot", y=None)
    elif case == "cap":
        while len(g.buildings) < fang.MAX_BUILDINGS:
            g.add_building(130 + (len(g.buildings) % 40) * 3, 470 + (len(g.buildings) // 40) * 3,
                           131 + (len(g.buildings) % 40) * 3, 471 + (len(g.buildings) // 40) * 3, 2)
    n, res, ver = len(g.buildings), dict(g.res), g.static_version
    g.command(pid, msg)
    assert len(g.buildings) == n and g.res == res and g.static_version == ver


def test_light_cap_stops_torches_and_the_hint_says_why():
    g = game()
    while len(g.lights) < fang.MAX_LIGHTS:
        g.add_light(300, 300)
    x, y = open_spot(g)
    assert g.can_place("torch", x, y) == "Light limit reached (32)"
    assert g.can_place("wall", x, y) is None


def test_a_worker_builds_a_wall_which_then_casts_its_art_box_shadow():
    g = game(settings={"speed": "fast"})
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    g.command("h0", {"t": "place", "k": "wall", "x": x, "y": y})
    b = [b for b in g.buildings.values() if not b.done][-1]
    stages = set()
    assert run(g, 30, until=lambda: stages.add(b.stage()) or b.done)
    assert stages >= {0, 1, 2, 3}  # 3 visible stages (art 5.3)
    x0, y0, x1, y1, h = b.box
    assert (x1 - x0, y1 - y0, h) == pytest.approx((4.0, 0.6, 2.8))  # art 5.3 server box, along x
    assert ("b", b.bid) in g.shade.casters
    assert g.static()["buildings"][-1][7] == 3


def test_walls_and_gates_turn_with_r_and_towers_and_storehouses_get_their_boxes():
    g = game()
    for kind, along, size in (("gate", False, (0.6, 4.0, 2.8)), ("tower", True, (3.0, 3.0, 8.2)),
                              ("storehouse", True, (6.0, 4.0, 3.5))):
        x, y = open_spot(g)
        b = g.place_building(kind, x, y, along_x=along, done=True)
        x0, y0, x1, y1, h = b.box
        assert (x1 - x0, y1 - y0, h) == pytest.approx(size)
        assert b.x0 <= x0 and x1 <= b.x1 + 1e-9 or kind == "gate"  # the box sits on its footprint
    for kind in ("torch", "brazier", "bell"):  # not shade casters (art 5.3)
        x, y = open_spot(g)
        assert g.place_building(kind, x, y, done=True).box is None


def test_a_torch_lights_when_built_and_a_brazier_lights_farther():
    g = game()
    n = len(g.lights)
    x, y = open_spot(g)
    t = g.place_building("torch", x, y, done=True)
    x, y = open_spot(g, (330, 225))
    br = g.place_building("brazier", x, y, done=True)
    assert len(g.lights) == n + 2 and t.light[2] == 10.0 and br.light[2] == 18.0
    g.destroy_building(t.bid)
    assert len(g.lights) == n + 1 and t.bid not in g.buildings


def test_torches_burn_wood_at_dusk_and_go_dark_when_it_runs_out():
    g = game()
    torches = [b for b in g.buildings.values() if b.kind == "torch"]
    g.res["wood"] = 2 * (len(torches) - 2)  # two torches short
    g.t = g.static()["day_s"] - g.static()["edge_s"] - 0.01
    g.step(0.05)  # day -> dusk
    assert g.phase == "dusk" and g.res["wood"] == 0
    dark = [b for b in torches if not b.light[3]]
    assert len(dark) == 2
    lx, ly = dark[0].light[:2]
    assert g.torch_light(lx, ly) < 1.0  # an unlit torch gives no light (only a neighbour's pool may reach)
    assert [e for e in g.fx if e["k"] == "burn"][-1]["dark"] == 2


def test_stone_upgrade_costs_stone_and_raises_hp():  # N4 + S2/S3
    g = game()
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    w = g.place_building("wall", x, y, done=True)
    g.res["stone"] = 20
    g.command("h0", {"t": "upgrade", "b": w.bid})
    assert w.stone and w.max == 900 and w.hp == 900 and g.res["stone"] == 5
    g.command("h0", {"t": "upgrade", "b": w.bid})  # twice: no-op
    assert g.res["stone"] == 5
    for bad in ({"b": 99999}, {"b": "1"}, {"b": None}, {}):  # unknown, wrong type: the same silent no-op (S3)
        g.command("h0", {"t": "upgrade", **bad})
    g.command("v0", {"t": "upgrade", "b": w.bid})
    assert g.res["stone"] == 5
    t = [b for b in g.buildings.values() if b.kind == "torch"][0]
    g.res["stone"] = 100
    g.command("h0", {"t": "upgrade", "b": t.bid})  # torches have no stone tier
    assert g.res["stone"] == 100


# ------------------------------------------------------------------------------------------------ gates + pathing (I1, I2)
def test_a_gate_passes_humans_only():  # S2 gate
    g = game()
    x, y = open_spot(g)
    gate = g.place_building("gate", x, y, done=True)
    cx, cy = gate.cx, gate.cy
    assert g._free(cx, cy, fang.HUMANS) and not g._free(cx, cy, fang.VAMPIRES)
    v = at(g, "v0", cx, cy - 2.5)
    g.command("v0", {"t": "move", "dx": 0, "dy": 1})
    run(g, 1.0)
    assert v.y < gate.y0  # the vampire is stopped at the gate
    h = at(g, "h0", cx, cy - 2.5)
    g.command("h0", {"t": "move", "dx": 0, "dy": 1})
    run(g, 2.0)
    assert h.y > gate.y1  # the hero walks through
    k = g.nav.cell_of(cx, cy)
    assert g.paths.ok(k, "h") and not g.paths.ok(k, "o")


def test_paths_go_around_walls_and_never_through_them():
    g = game()
    nav = g.nav
    y = 300.0
    for x in range(260, 340, 4):  # a wall line with no gap
        g.place_building("wall", x + 2, y, done=True)
    s, t = nav.cell_of(300, 290), nav.cell_of(300, 310)
    r = g.paths.request(s, t)
    for _ in range(20):
        g.paths.run()
    assert r.done and r.path
    assert all(nav.walk[k] for k in r.path)
    pts = [nav.center(k) for k in r.path]
    length = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:]))
    assert length > 60  # around the end of the 80 m line, not across it


def test_sixty_requests_finish_in_ten_ticks_within_the_budget_and_a_cache_hit_is_free():  # I2
    g = game()
    q = fang_path.PathQueue(g.nav)
    rng = random.Random(3)
    walk = [k for k in range(len(g.nav.walk)) if g.nav.walk[k]]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    near = [k for k in walk if math.hypot(g.nav.center(k)[0] - vx, g.nav.center(k)[1] - vy) < 60]
    reqs = [q.request(rng.choice(near), rng.choice(near)) for _ in range(60)]
    for _ in range(10):
        assert q.run() <= fang_path.BUDGET
        if all(r.done for r in reqs):
            break
    assert all(r.done for r in reqs)
    r0 = reqs[0]
    again = q.request(r0.start, r0.goal)
    assert again.done and again.path == r0.path and q.run() == 0  # 0 expansions
    g.place_building("wall", vx + 30, vy + 20, done=True)
    assert not q.request(r0.start, r0.goal).done or r0.start == r0.goal  # a new nav_version misses the cache


def test_a_path_built_over_is_repaired_lazily():
    g = game()
    for u in villagers(g):
        g.kill(u.uid)
    store = g.storehouses()[0]
    w = g.spawn(fang.VILLAGER, fang.HUMANS, store.door[0], store.door[1])
    w.job = ("hold", store.door[0] - 30, store.door[1] + 20)
    run(g, 0.5)
    assert w.path
    wx, wy = w.path[0] if len(w.path) > 1 else w.path[-1]
    g.place_building("torch", wx, wy, done=True)  # built over the next waypoint
    assert run(g, 20, until=lambda: math.hypot(w.x - w.job[1], w.y - w.job[2]) <= 1.0 if w.job[0] == "hold" else False)
    assert all(g.nav.walk[g.nav.cell_of(x, y)] for x, y in w.path[:-1])


# ------------------------------------------------------------------------------------------------ orders (S2)
def test_follow_gather_build_hold_orders_reach_the_villagers_near_your_hero():
    g = game()
    hero = unit(g, "h0")
    crew = [u for u in villagers(g) if math.hypot(u.x - hero.x, u.y - hero.y) <= fv.COMMAND_R]
    assert crew
    g.command("h0", {"t": "order", "o": "follow"})
    assert all(u.job == ("follow", hero.uid) for u in crew)
    wood = next(n for n in g.nodes if n["kind"] == "wood")
    g.command("h0", {"t": "order", "o": "gather", "x": wood["x"], "y": wood["y"]})
    workers = [u for u in crew if u.kind == fang.VILLAGER]
    assert all(u.job == ("gather", wood["i"]) for u in workers)
    assert all(u.job[0] == "follow" for u in crew if u.kind == fang.SOLDIER)  # soldiers don't gather
    g.command("h0", {"t": "order", "o": "hold"})
    assert all(u.job[0] == "hold" for u in crew)
    x, y = open_spot(g)
    site = g.place_building("wall", x, y)
    g.command("h0", {"t": "order", "o": "build"})
    assert all(u.job == ("build", site.bid) for u in workers)


def test_bad_orders_are_no_ops():  # S2 order
    g = game()
    jobs = {u.uid: u.job for u in villagers(g)}
    for pid, msg in (("v0", {"t": "order", "o": "follow"}), ("h0", {"t": "order", "o": "dance"}),
                     ("h0", {"t": "order", "o": "gather", "x": 600, "y": 600}), ("h0", {"t": "order"}),
                     ("nobody", {"t": "order", "o": "follow"}), ("h0", "follow")):
        g.command(pid, msg)
    assert {u.uid: u.job for u in villagers(g)} == jobs
    far = at(g, "h0", 450, 400)
    g.command("h0", {"t": "order", "o": "follow"})  # nobody within reach
    assert not any(u.job and u.job[0] == "follow" for u in villagers(g)) and far.alive


# ------------------------------------------------------------------------------------------------ soldiers and bells
def night(g):
    g.t = g.static()["day_s"] + 10
    g.step(0.0)


def test_soldiers_shoot_arrows_that_fly_then_hit_a_vampire_they_see():
    g = game(settings={"bot_skill": "hard"})
    night(g)
    s = villagers(g, fang.SOLDIER)[0]
    torch = [b for b in g.buildings.values() if b.kind == "torch"][0]
    s.x, s.y, s.job = torch.door[0], torch.door[1], ("hold", torch.door[0], torch.door[1])
    v = at(g, "v0", torch.cx + 4, torch.cy + 4)  # in the torch pool, 6 m off: seen
    hp = v.hp
    g.fx = []
    run(g, 1.0, until=lambda: any(e["k"] == "arrow" for e in g.fx))
    arrows = [e for e in g.fx if e["k"] == "arrow" and e["tg"] == v.uid]
    assert arrows and arrows[0]["fl"] > 0
    assert g.fx_visible("h0", arrows[0]) and g.fx_visible("v0", arrows[0])  # the target learns it is shot at
    run(g, 2.5)
    assert v.hp < hp


def test_soldiers_never_shoot_a_vampire_hidden_in_the_dark():  # bots perceive fairly (CL2)
    g = game()
    night(g)
    s = villagers(g, fang.SOLDIER)[0]
    v = at(g, "v0", 300, 300)
    s.x, s.y, s.job = 300.0, 295.0, ("hold", 300.0, 295.0)
    g.fx = []
    run(g, 3.0)
    assert v.light < fang.CONCEAL_LIGHT and v.hp == v.max
    assert not [e for e in g.fx if e["k"] == "arrow"]


def test_a_soldier_holding_by_a_watchtower_mans_it_and_shoots_farther():
    g = game()
    x, y = open_spot(g)
    t = g.place_building("tower", x, y, done=True)
    s = villagers(g, fang.SOLDIER)[0]
    s.x, s.y = t.door
    s.job = ("hold", *t.door)
    run(g, 1.0)
    assert s.post == t.bid and t.post == s.uid and (s.x, s.y) == (t.cx, t.cy)
    assert fv.TOWER_R > fv.BOW_R


def test_the_bell_rings_by_hand_near_it_and_by_itself_when_a_vampire_is_seen():  # S2 bell ring
    g = game()
    x, y = open_spot(g)
    bell = g.place_building("bell", x, y, done=True)
    at(g, "h0", x + fv.BELL_EAR + 5, y)
    g.fx = []
    g.command("h0", {"t": "ring"})
    assert not [e for e in g.fx if e["k"] == "bell"]  # out of earshot: no-op
    at(g, "h0", x + 3, y)
    g.command("v0", {"t": "ring"})
    assert not [e for e in g.fx if e["k"] == "bell"]  # vampires don't ring the humans' bell
    g.command("h0", {"t": "ring"})
    rung = [e for e in g.fx if e["k"] == "bell"]
    assert rung and g.fx_visible("h0", rung[0]) and not g.fx_visible("v0", rung[0])
    g.fx = []
    bell.bell_at = -1e9
    g.t = g.static()["day_s"] / 2  # noon: no long dawn shadows
    v = at(g, "v0", x + 8, y - 8)  # by day, in the open, next to villagers by the bell
    for u in villagers(g)[:2]:
        u.x, u.y, u.job = x + 2, y - 3, None
    run(g, 0.5)
    assert v.light >= fang.CONCEAL_LIGHT and [e for e in g.fx if e["k"] == "bell"]


def test_the_human_view_carries_stock_and_bushes_and_the_vampire_view_does_not():
    g = game()
    hv, vv = g.view("h0"), g.view("v0")
    assert hv["r"][:4] == [g.res[k] for k in fv.RESOURCES] and len(hv["bush"]) == 16
    assert "r" not in vv and "bush" not in vv
    st = g.static()
    assert st["kinds"] == list(fv.KINDS) and st["cost"]["tower"] == {"wood": 30, "stone": 10}
    built = [e for e in [{"k": "built", "b": 1, "kd": "wall", "side": fang.HUMANS}]]
    assert g.fx_visible("h0", built[0]) and not g.fx_visible("v0", built[0]) and not g.fx_visible(None, built[0])
