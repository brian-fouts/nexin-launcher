"""Of Fire and Fang step 5, the human economy (docs/arcade/of-fire-and-fang.md Plan v1 step 5, Numbers v1 N2-N5;
cto docs/tech/of-fire-and-fang.md I1/I2/I3, S2/S3, T1): villagers, orders, gather + deliver, upkeep, berries,
buildings (costs, caps, build, shade boxes, lights), gates, pathing, stone upgrades, torches' wood, settlers, arrows,
the alarm bell. Short runs only (a few hundred ticks at most)."""
import math
import random
import re
import statistics
from pathlib import Path

import pytest

from arcade.games import fang, fang_crowns, fang_maps, fang_path
from arcade.games import fang_village as fv
from arcade.games.fang_vampire import SLEEPING
from arcade.tests.timing import cpu_ms, tickwise_min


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


def lead(g, pid="h0", n=1):
    """6c: the n nearest free workers follow this player's hero (placing, E, G, T and upgrades go through a follower)."""
    hero = unit(g, pid)
    have = [v for v in g.followers(hero) if v.kind == fang.VILLAGER]
    free = sorted((v for v in villagers(g, fang.VILLAGER) if v.leader is None),
                  key=lambda v: math.hypot(v.x - hero.x, v.y - hero.y))
    for v in free[:max(0, n - len(have))]:
        g._take(hero, v)
    return [v for v in g.followers(hero) if v.kind == fang.VILLAGER]


def vil(g, dx=0.0, dy=0.0):
    """A point (dx, dy) metres from the village centre (step 5: the 90 m map's clearing, r RULES clear_r)."""
    v = g.m["village"]
    return v["x"] + dx, v["y"] + dy


def open_spot(g, near=None):
    """A free build spot on open ground in the village clearing, nobody standing on it. The default search starts
    west-north of the centre, the 30 x 20 m grid mostly inside the clearing."""
    near = near or vil(g, -14.0, 6.0)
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
    # every worker starts on a job (water, berries, wood, hunting), every soldier holds
    assert all(u.job and u.job[0] in ("gather", "hunt") for u in villagers(g, fang.VILLAGER))
    assert any(u.job[0] == "hunt" for u in villagers(g, fang.VILLAGER))
    assert all(u.job and u.job[0] == "hold" for u in villagers(g, fang.SOLDIER))
    assert g.storehouses() and sum(1 for b in g.buildings.values() if b.kind == "torch") == fang.starter_torches(g.s0) + 1  # + the hearth


def test_a_carry_state_always_has_a_load_and_never_walks_in_place():
    """Owner 2026-12-19 ("the carrying animations walk in place"): a delivered load resets the walker to the plain walk,
    a carry state (10-14) always has a load, and a carrier standing still (a path request's wait, a blocked step) is
    idle. Seeded 4 min of day 1: no carry-state tick without a load or without a step; the stock is unchanged."""
    g = game()
    carry = empty = still = 0
    for _ in range(int(240 / 0.05)):
        was = {u.uid: (u.x, u.y) for u in g.units.values()}
        g.step(0.05)
        for u in g.units.values():
            if u.alive and fv.CARRYING <= u.state < fv.WORKING:
                carry += 1
                empty += not u.carry
                still += was.get(u.uid) == (u.x, u.y)
    assert carry > 1000 and empty == 0 and still == 0, (carry, empty, still)
    assert g.res["wood"] > 200 and g.res["water"] > 2 * fv.UPKEEP["water"]  # they still gather and deliver


def test_gather_trip_math_against_the_numbers_table():
    """N3 rates: a load of 12 (feedback 2026-12-19 step 10: was 6, every rate doubles), 5 s at the node, out at
    3 m/s, home at x0.7 (2.1 m/s); within 3% of the table x2."""
    assert fv.CARRY == 12 and fv.CARRY_MULT == 0.7
    for d, rate in ((30, 61), (45, 43), (60, 34), (105, 20)):  # water, wood, berries, stone (the table at a load of 6)
        assert fv.CARRY / fv.gather_trip_s(d) * fang_maps.DAY_S == pytest.approx(2 * rate, rel=0.03)
    assert fv.gather_trip_s(105) == pytest.approx(90)  # a hunt at 105 m: 12 food per ~90 s = 40 a day
    assert fv.ANIMAL_FOOD / fv.gather_trip_s(105) * fang_maps.DAY_S == pytest.approx(40)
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
    w.carry = ("wood", fv.CARRY)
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
    assert w.carry == ("berries", fv.BERRY_BUSH) and bush["amt"] == 0  # a bush holds 5, less than a load
    g._dawn()
    assert bush["amt"] == fv.BERRY_BUSH


def test_a_picker_whose_patch_is_bare_walks_to_a_bush_in_fruit_elsewhere_and_waits_when_all_are_bare():
    g = game(settings={"speed": "fast"})
    for u in villagers(g):
        g.kill(u.uid)
    bushes = [n for n in g.nodes if n["kind"] == "berries"]
    bush = next(n for n in bushes if n["amt"] > 0)
    for n in bushes:
        if n["patch"] == bush["patch"]:
            n["amt"] = 0
    w = g.spawn(fang.VILLAGER, fang.HUMANS, bush["sx"], bush["sy"])
    w.job = ("gather", bush["i"])
    run(g, 1)
    assert w.job[0] == "gather" and g.nodes[w.job[1]]["amt"] > 0 and g.nodes[w.job[1]]["patch"] != bush["patch"]
    for n in bushes:
        n["amt"] = 0
    run(g, 1)
    assert w.job[0] == "gather" and w.mx == w.my == 0  # still on the job, waiting for the dawn refill


# ------------------------------------------------------------------------------------------------ hunting (N3)
def herd_units(g, i):
    return [a for a in g.units.values() if a.alive and a.herd == i]


def lone_hunter(g, herd=0):
    """Only one worker left, at the storehouse with the hero, ordered to hunt herd `herd`."""
    for u in villagers(g):
        g.kill(u.uid)
    store = g.storehouses()[0]
    at(g, "h0", *store.door)
    w = g.spawn(fang.VILLAGER, fang.HUMANS, *store.door)
    g._take(unit(g, "h0"), w)  # 6c: the hunt goes to a follower
    hd = g.m["herds"][herd]
    g.command("h0", {"t": "order", "o": "hunt", "x": hd["x"] + 3, "y": hd["y"] - 2})
    return w


def test_a_hunter_kills_an_animal_butchers_it_and_carries_12_food_home_at_carry_speed():
    g = game(settings={"speed": "fast"})
    w = lone_hunter(g)
    assert w.job[:3] == ("hunt", 0, False)
    before, food = len(herd_units(g, 0)), g.res["food"]
    assert run(g, 120, dt=0.1, until=lambda: w.carry is not None)
    assert w.carry == ("meat", fv.ANIMAL_FOOD) and len(herd_units(g, 0)) == before - 1
    # its path home comes within a tick or two (it stands idle while it waits, never a carry walk in place)
    assert run(g, 1.0, dt=0.05, until=lambda: w.state == fv.CARRYING + fv.LOADS.index("meat"))
    assert w.sk[2] > 0 and w.mult == pytest.approx(fv.carry_rate(w.sk[2]))  # its first load has taught it a little
    assert run(g, 120, dt=0.1, until=lambda: g.res["food"] > food)
    assert g.res["food"] == food + fv.ANIMAL_FOOD == food + 12 and w.carry is None
    assert w.job[0] == "hunt"  # and goes back for the next one


def test_an_ordered_hunt_can_wipe_out_a_herd_which_then_never_regrows():
    g = game(settings={"speed": "fast"})
    w = lone_hunter(g)
    assert run(g, 600, dt=0.1, until=lambda: not herd_units(g, 0) and w.job[0] == "hold")
    alive = [len(herd_units(g, i)) for i in range(len(g.m["herds"]))]
    g.regrow_herds()
    assert len(herd_units(g, 0)) == 0  # extinct is for good
    assert [len(herd_units(g, i)) for i in range(1, len(alive))] == [n + fv.herd_regrowth(n) for n in alive[1:]]


def test_herd_regrowth_is_a_quarter_of_the_living_rounded_up_and_the_wild_cap_holds():
    assert [fv.herd_regrowth(n) for n in (0, 1, 2, 3, 4, 5, 8, 9)] == [0, 1, 1, 1, 1, 2, 2, 3]
    g = game()
    alive = [len(herd_units(g, i)) for i in range(len(g.m["herds"]))]
    g._dawn()  # dawn regrows the herds (N3)
    assert [len(herd_units(g, i)) for i in range(len(alive))] == [n + math.ceil(0.25 * n) for n in alive]
    for _ in range(20):
        g.regrow_herds()
    assert sum(1 for u in g.units.values() if u.alive and u.side == fang.WILD) <= fang.MAX_WILD


def test_bad_hunt_orders_are_no_ops():  # S2 hunt
    g = game()
    jobs = {u.uid: u.job for u in villagers(g)}
    hd = g.m["herds"][0]
    for pid, msg in (("v0", {"t": "order", "o": "hunt", "x": hd["x"], "y": hd["y"]}),  # vampires don't order
                     ("h0", {"t": "order", "o": "hunt", "x": 600, "y": 600}),  # no herd there
                     ("h0", {"t": "order", "o": "hunt", "x": "deer", "y": None})):
        g.command(pid, msg)
    for a in herd_units(g, 0):
        g.kill(a.uid)
    g.command("h0", {"t": "order", "o": "hunt", "x": hd["x"], "y": hd["y"]})  # an extinct herd
    assert {u.uid: u.job for u in villagers(g)} == jobs


def test_a_1v1_village_on_its_default_jobs_stays_fed_through_day_6():
    """The owner's rule (never starve the economy): berries alone give 15 food a day against 18 needed at 1v1, so the
    default workers hunt too, sparing each herd's last animal. ~2000 game-seconds at Fast, 10 Hz: a few seconds."""
    g = game(settings={"speed": "fast"})
    dawns = []
    emit = g.emit
    g.emit = lambda k, **kw: (dawns.append((dict(kw), [len(herd_units(g, i)) for i in range(3)])) if k == "dawn"
                              else None, emit(k, **kw))[1]
    while g.day < 7:
        g.step(0.1)
    assert len(dawns) == 6
    for kw, herds in dawns:
        assert kw["fed"] == 9 and kw["hungry"] == 0 and kw["starved"] == 0
        assert all(n >= 2 for n in herds)  # the default hunters never wipe out a herd
    assert g.res["food"] > 18


def test_default_hunters_spare_big_herds_down_to_5_and_small_ones_down_to_1():
    assert [fv.spare_floor(n) for n in (1, 2, 4, 5, 6, 9)] == [1, 1, 1, 5, 5, 5]
    g = fang.Game({}, random.Random(1))
    for _ in range(6):
        g.add_bot(fang.HUMANS)
        g.add_bot(fang.VAMPIRES)
    g.begin()  # 16 animals: herds of 6, 5, 5
    assert [len(herd_units(g, i)) for i in range(3)] == [6, 5, 5] and g.herd_floor == [5, 5, 5]
    assert game().herd_floor == [1, 1, 1]  # 1v1: herds of 2


def test_a_6v6_village_on_its_default_jobs_earns_1_3_times_its_food_need_on_day_2():
    """Designer round 2 (N3): default hunters keep the big herds at 5, so each regrows 2 a day: 6v6 day 2 food income
    = 75 berries + 6 animals x 12 = 147 against a need of 108 (1.36). The night shift moves a load over a dawn now and
    then, so: the median of five seeds, and in each of them days 2 and 3 together cover their need and nobody goes hungry.
    ~900 game-seconds a seed at Fast, 10 Hz."""
    day2 = []
    for seed in range(1, 6):
        g = fang.Game({"speed": "fast"}, random.Random(seed))
        for i in range(6):  # the village's own economy: the vampires are idle players at their nests (step 6 bots hunt)
            g.add_bot(fang.HUMANS)
            g.seat(f"v{i}", f"V{i}", fang.VAMPIRES)
        g.begin()
        food, hungry = [], []
        dawn = g._dawn

        def logged(g=g, food=food, hungry=hungry, dawn=dawn):
            before = g.res["food"]
            dawn()
            food.append((before, g.res["food"]))
            hungry.append(sum(bool(u.hungry) for u in g.units.values() if u.alive and u.side == fang.HUMANS))
        g._dawn = logged
        for _ in range(int(1600 / 0.1)):  # bounded: a match that ends early fails, never hangs
            g.step(0.1)
            if len(food) >= 3:
                break
        assert len(food) == 3 and not g.result
        need = 2 * (g.s0 + 6)
        income = [food[k][0] - food[k - 1][1] for k in (1, 2)]  # delivered between two dawns, the upkeep left out
        print(f"seed {seed}: food in on days 2 and 3 {income}, need a day {need}, hungry at the dawns {hungry}")
        assert need == 108 and sum(income) >= 2 * need and hungry == [0, 0, 0]
        day2.append(income[0] / need)
    assert sorted(day2)[2] >= 1.3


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
    """6b: a paid site is a ghost (no nav, no shade) until its first worker-second, then blocks only its footprint."""
    g = game()
    hero = unit(g, "h0")
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    before = bytes(g.nav.walk)
    ver = g.nav.nav_version
    wood = g.res["wood"]
    lead(g)
    g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x, "y": y})
    b = [b for b in g.buildings.values() if not b.done][-1]
    assert g.res["wood"] == wood - 10 and b.kind == "wall" and b.stage() == 0 and not b.solid
    assert bytes(g.nav.walk) == before and g.nav.nav_version == ver  # a ghost: no nav block yet
    assert any(u.job == ("build", b.bid) for u in villagers(g))  # the nearest free worker goes to build it
    assert ("b", b.bid) not in g.shade.casters  # a ghost casts nothing
    assert run(g, 30, until=lambda: b.solid)
    changed = [k for k in range(len(before)) if before[k] != g.nav.walk[k]]
    assert sorted(changed) == sorted(g.nav._cells_in_rect(b.x0, b.y0, b.x1, b.y1)) and len(changed) == 2  # I1
    assert ("b", b.bid) in g.shade.casters  # solid: its SH2 box from the first worker-second
    assert hero.alive


@pytest.mark.parametrize("case", ["poor", "far", "water", "unit", "nest", "vampire", "kind", "garbage", "cap"])
def test_bad_builds_are_no_ops(case):  # S2 build
    g = game()
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    pid, msg = "h0", {"t": "place", "k": "tower", "f": 0, "x": x, "y": y}
    if case == "poor":
        g.res["stone"] = 5
    elif case == "far":
        at(g, "h0", x + fv.COMMAND_R + 10, y)
    elif case == "water":
        wx, wy = g.m["village"]["x"], g.m["play"][1] + 1  # the river's bank row (90 m map: only at the play edge)
        assert g.nav.water[g.nav.cell_of(wx, wy)]
        msg.update(x=wx, y=wy)
        at(g, "h0", wx, wy + 17)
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
        px0, _, _, py1 = g.m["play"]
        while len(g.buildings) < fang.MAX_BUILDINGS:  # 1 m blocks along the play rectangle's north edge
            n = len(g.buildings)
            bx, by = px0 + 4 + (n % 40) * 2, py1 - 4 - (n // 40) * 2
            g.add_building(bx, by, bx + 1, by + 1, 2)
    n, res, ver = len(g.buildings), dict(g.res), g.static_version
    g.command(pid, msg)
    assert len(g.buildings) == n and g.res == res and g.static_version == ver


def test_a_hidden_vampire_on_the_spot_gets_the_same_answer_as_empty_ground_and_is_pushed_out():  # CL3/S3
    g = game()
    hero = unit(g, "h0")
    x, y = open_spot(g, (hero.x + 4, hero.y + 4))
    hero.x, hero.y = x - 6, y
    empty = g.can_place("wall", x, y, hero=hero)
    assert empty is None
    v = at(g, "v0", x, y)
    g.seen[fang.HUMANS].discard(v.uid)  # concealed: the human side doesn't see it
    assert g.can_place("wall", x, y, hero=hero) == empty
    g.seen[fang.HUMANS].add(v.uid)  # seen: it blocks like anyone standing there
    assert g.can_place("wall", x, y, hero=hero) == "Someone is standing there"
    g.seen[fang.HUMANS].discard(v.uid)
    b = g.place_building("wall", x, y, pay=True, hero=hero)
    assert b is not None
    g._solidify(b)  # 6b: pushed out when the ghost site turns solid
    assert not (b.x0 - 0.5 <= v.x <= b.x1 + 0.5 and b.y0 - 0.5 <= v.y <= b.y1 + 0.5)  # stepped out of the footprint
    assert g.nav.walk[g.nav.cell_of(v.x, v.y)]


def test_light_cap_stops_torches_and_the_hint_says_why():
    g = game()
    while len(g.lights) < fang.MAX_LIGHTS:
        g.add_light(*vil(g, 0.0, 40.0))
    x, y = open_spot(g)
    assert g.can_place("torch", x, y) == "Light limit reached (32)"
    assert g.can_place("wall", x, y) is None


def test_a_worker_builds_a_wall_which_then_casts_its_art_box_shadow():
    g = game(settings={"speed": "fast"})
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    lead(g)
    g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x, "y": y})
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
    x, y = open_spot(g, vil(g, 4.0, 6.0))  # east of the torch's search start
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
    lead(g)
    g.command("h0", {"t": "upgrade", "b": w.bid})
    assert g.res["stone"] == 5 and not w.stone  # 6c: paid at the click (FO2), done once the follower walked there
    g.command("h0", {"t": "upgrade", "b": w.bid})  # twice: no-op
    assert g.res["stone"] == 5
    assert run(g, 30, until=lambda: w.stone)
    assert w.max == 900 and w.hp == 900 and g.res["stone"] == 5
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
    cx, y = vil(g, 0.0, 14.0)  # north of the starter ring, across the clearing
    half = 20  # a 40 m line (the 90 m map; was 80 m)
    for x in range(int(cx) - half, int(cx) + half, 4):  # a wall line with no gap
        g.place_building("wall", x + 2, y, done=True)
    s, t = nav.cell_of(cx, y - 10), nav.cell_of(cx, y + 10)
    r = g.paths.request(s, t)
    for _ in range(20):
        g.paths.run()
    assert r.done and r.path
    assert all(nav.walk[k] for k in r.path)
    pts = [nav.center(k) for k in r.path]
    length = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:]))
    assert length > 2 * half  # around the end of the line (>= 2 x hypot(20, 10) = 44.7), not across it (20)


def test_sixty_requests_share_the_budget_round_robin_and_a_cache_hit_is_free():  # I2, I2b
    g = game()
    q = fang_path.PathQueue(g.nav)
    rng = random.Random(3)
    walk = [k for k in range(len(g.nav.walk)) if g.nav.walk[k]]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    near = [k for k in walk if math.hypot(g.nav.center(k)[0] - vx, g.nav.center(k)[1] - vy) < 60]
    reqs = [q.request(rng.choice(near), rng.choice(near)) for _ in range(60)]
    for _ in range(60):
        assert q.run() <= fang_path.BUDGET
        if all(r.done for r in reqs):
            break
    assert all(r.done and r.path for r in reqs)
    r0 = reqs[0]
    again = q.request(r0.start, r0.goal)
    assert again.done and again.path == r0.path and q.run() == 0  # 0 expansions
    g.place_building("wall", vx + 30, vy + 20, done=True)
    assert not q.request(r0.start, r0.goal).done or r0.start == r0.goal  # a new nav_version misses the cache


def far_pairs(g, n, seed=3):
    """Long requests across the map (the expensive case: big open lists)."""
    rng = random.Random(seed)
    q = fang_path.PathQueue(g.nav)
    walk = [k for k in range(len(g.nav.walk)) if g.nav.walk[k]]
    return q, [q.request(rng.choice(walk), rng.choice(walk)) for _ in range(n)]


FAR_N = 240  # requests that keep 30 ticks saturated on the 90 m map (its searches are short: 80 ran dry at tick 20)
PATH_TICK_BUDGET_MS = 1.5  # cto I2b: the real budget, Mac (~4 ms Pi); printed, not asserted
PATH_TICK_CI_MS = 3.0  # cto ruling 2026-12-18: the asserted ceiling, 2x budget, so a busy Mac never blocks a deploy
#                        (measured 1.55-2.5 ms under load on clean main); a real regression (the 3 000-count era was
#                        50-70 ms) still fails. Over budget but under the ceiling = a printed warning to fix next step.


def test_a_saturated_path_tick_stays_in_budget():  # I2b, measured on the Mac
    g = game()

    def scenario():
        q, _ = far_pairs(g, FAR_N)
        q.regions("h")
        return [cpu_ms(q.run) for _ in range(30)]
    ticks = tickwise_min(scenario, 5)  # the min over 5 runs per tick drops most load noise
    q, _ = far_pairs(g, FAR_N)
    assert all(q.run() == fang_path.BUDGET for _ in range(30))  # every measured tick was saturated
    med = statistics.median(ticks)
    print(f"\nfang path tick: {fang_path.BUDGET} expansions, median {med:.2f} ms "
          f"({1000 * med / fang_path.BUDGET:.1f} us an expansion)"
          + (f"  OVER the {PATH_TICK_BUDGET_MS} ms budget (cto I2b)" if med > PATH_TICK_BUDGET_MS else ""))
    assert med <= PATH_TICK_CI_MS


def long_requests(g, q, n, seed=3):
    """n live requests in the village's region that each need more than one tick (a probe queue can't finish them in
    PER_REQUEST expansions). The 90 m map's far corners are a straight walk A* finishes in ~45, so the pairs are
    picked by that probe, not by distance."""
    home = q.region(g.nav.cell_of(*g._near_walk(g.m["village"]["x"], g.m["village"]["y"])))
    walk = [k for k in range(len(g.nav.walk)) if q.region(k) == home]
    rng = random.Random(seed)
    out = []
    for _ in range(5000):
        a, b = rng.choice(walk), rng.choice(walk)
        probe = fang_path.PathQueue(g.nav)
        r = probe.request(a, b)
        probe.run()
        if not r.done:
            out.append(q.request(a, b))
            if len(out) == n:
                break
    assert len(out) == n and not any(r.done for r in out)
    return out


def test_one_long_search_never_blocks_a_short_one():  # I2b round-robin
    g = game()
    q = fang_path.PathQueue(g.nav)
    longs = long_requests(g, q, 3)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    short = q.request(g.nav.cell_of(*g._near_walk(vx, vy)), g.nav.cell_of(*g._near_walk(vx + 6, vy)))
    for _ in range(2):
        q.run()
    assert short.done and short.path
    assert all(r.spent <= 2 * fang_path.PER_REQUEST for r in longs)


def ring(g, cx, cy, half=8):
    """A closed square of walls around (cx, cy)."""
    for t in range(-half, half, 4):
        g.place_building("wall", cx + t + 2, cy - half, done=True)
        g.place_building("wall", cx + t + 2, cy + half, done=True)
        g.place_building("wall", cx - half, cy + t + 2, along_x=False, done=True)
        g.place_building("wall", cx + half, cy + t + 2, along_x=False, done=True)


def test_a_walled_off_goal_fails_at_once_without_searching():  # I2b
    g = game()
    cx, cy = open_spot(g, vil(g, -24.0, 0.0))  # west, so 30 / 40 m east stay in the play rectangle
    ring(g, cx, cy)
    q = fang_path.PathQueue(g.nav)
    inside, outside = g.nav.cell_of(cx, cy), g.nav.cell_of(cx + 30, cy)
    assert g.nav.walk[inside] and g.nav.walk[outside]
    r = q.request(outside, inside)
    for _ in range(2):
        assert q.run() <= fang_path.BUDGET
    assert r.done and r.path is None and r.spent == 0
    assert q.region(inside) != q.region(outside) and q.region(outside) == q.region(g.nav.cell_of(cx + 40, cy))


def test_a_search_in_flight_is_not_restarted_when_the_grid_changes():  # I2b
    g = game()
    q = fang_path.PathQueue(g.nav)
    (r,) = long_requests(g, q, 1)
    q.run()
    spent = r.spent
    assert not r.done and spent == fang_path.BUDGET
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    g.place_building("torch", vx + 10, vy + 10, done=True)  # nav_version bump
    q.run()
    assert r.spent > spent  # it went on from where it was
    for _ in range(200):
        if r.done:
            break
        q.run()
    assert r.done and r.path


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


def walker_across_a_new_wall(g):
    """A worker walking a long straight leg south to north; then a 40 m wall (the 90 m map; was 80 m) goes up across
    the leg's middle, north of the starter ring."""
    for u in villagers(g):
        g.kill(u.uid)
    cx, wy = vil(g, 0.0, WALL_DY)
    w = g.spawn(fang.VILLAGER, fang.HUMANS, cx, wy - 12.0)
    w.job = ("hold", cx, wy + 12.0)
    run(g, 0.3)
    assert w.path and w.path[0][1] > wy + 5  # one straight leg across the wall's line (the next waypoint: the far end)
    for x in range(int(cx) - 20, int(cx) + 20, 4):
        g.place_building("wall", x + 2, wy, done=True)
    return w


WALL_DY = 14.0  # the wall line's offset north of the village centre


def arrived(w):
    return w.job[0] == "hold" and math.hypot(w.x - w.job[1], w.y - w.job[2]) <= 1.0


def test_a_wall_built_across_a_long_leg_is_seen_and_walked_around():  # I2b lazy repair along the leg
    g = game()
    w = walker_across_a_new_wall(g)
    g.step(0.05)
    assert not w.path or w.path[0][1] < vil(g, 0.0, WALL_DY)[1]  # the leg was checked and dropped (only the waypoint cell is free)
    assert run(g, 60, dt=0.1, until=lambda: arrived(w))


def test_a_walker_that_makes_no_progress_for_a_second_asks_for_a_new_path():  # I2b stuck check
    g = game()
    w = walker_across_a_new_wall(g)
    w.navv = g.nav.nav_version  # as if the leg check missed the wall: only the stuck check can save it
    run(g, 3, dt=0.1)
    assert w.y < vil(g, 0.0, WALL_DY)[1]  # pushed against the wall, never through it
    assert run(g, 60, dt=0.1, until=lambda: arrived(w))


# ------------------------------------------------------------------------------------------------ orders (S2)
def test_shift_f_gathers_the_crew_near_you_and_g_h_e_go_through_one_follower_each():  # 6c (replaces step 5's crew orders)
    g = game()
    hero = unit(g, "h0")
    crew = [u for u in villagers(g) if math.hypot(u.x - hero.x, u.y - hero.y) <= fv.COMMAND_R]
    assert crew
    g.command("h0", {"t": "order", "o": "follow", "all": True})
    assert all(u.job == ("follow", hero.uid) and u.leader == hero.uid for u in crew[:fv.MAX_FOLLOWERS])
    wood = next(n for n in g.nodes if n["kind"] == "wood")
    g.command("h0", {"t": "order", "o": "gather", "x": wood["x"], "y": wood["y"]})
    gone = [u for u in crew if u.job == ("gather", wood["i"])]
    assert len(gone) == 1 and gone[0].kind == fang.VILLAGER and gone[0].leader is None  # one, and it leaves the group
    x, y = open_spot(g)
    site = g.place_building("wall", x, y)
    at(g, "h0", x, y - 8)
    g.command("h0", {"t": "order", "o": "build"})
    assert sum(1 for u in villagers(g) if u.job == ("build", site.bid)) == 1


def test_bad_orders_are_no_ops():  # S2 order
    g = game()
    jobs = {u.uid: u.job for u in villagers(g)}
    for pid, msg in (("v0", {"t": "order", "o": "follow"}), ("h0", {"t": "order", "o": "dance"}),
                     ("h0", {"t": "order", "o": "gather", "x": 600, "y": 600}), ("h0", {"t": "order"}),
                     ("nobody", {"t": "order", "o": "follow"}), ("h0", "follow")):
        g.command(pid, msg)
    assert {u.uid: u.job for u in villagers(g)} == jobs
    px0, py0, px1, py1 = g.m["play"]
    corner = max(((x, y) for x in (px0 + 2, px1 - 2) for y in (py0 + 2, py1 - 2)),
                 key=lambda p: min(math.hypot(u.x - p[0], u.y - p[1]) for u in villagers(g)))
    far = at(g, "h0", *corner)  # the play corner farthest from every villager
    assert min(math.hypot(u.x - far.x, u.y - far.y) for u in villagers(g)) > fv.COMMAND_R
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


def test_a_shot_holds_the_shoot_clip_and_the_arrow_hits_only_after_the_loose():  # art 5.7: loose 1.43 s into shoot
    g = game(settings={"bot_skill": "hard"})
    night(g)
    s, *others = villagers(g, fang.SOLDIER)
    for o in others:  # one archer: this shot's timing alone
        g.kill(o.uid)
    torch = [b for b in g.buildings.values() if b.kind == "torch"][0]
    s.x, s.y, s.job = torch.door[0], torch.door[1], ("hold", torch.door[0], torch.door[1])
    v = at(g, "v0", torch.cx + 4, torch.cy + 4)
    hp = v.hp
    g.fx = []
    run(g, 1.0, until=lambda: any(e["k"] == "arrow" for e in g.fx))
    e = [e for e in g.fx if e["k"] == "arrow"][0]
    f = fang_maps.time_factor(g.speed)
    assert e["lo"] == round(fv.LOOSE_S * f * 1000) and fv.LOOSE_S == 1.43 and fv.SHOOT_S == 2.07
    t0 = g.t
    v.mx = v.my = 0
    run(g, e["lo"] / 1000 + e["fl"] - 0.15)
    assert v.hp > hp - 1 and s.state == fv.SHOOTING  # the bow is still drawn / the arrow in the air (step 6: blood drains)
    run(g, 0.4)
    assert v.hp < hp - 5  # the arrow (8)
    run(g, max(0.0, t0 + fv.SHOOT_S * f - g.t - 0.1))
    assert s.state == fv.SHOOTING  # the whole clip plays


def test_soldiers_never_shoot_a_vampire_hidden_in_the_dark():  # bots perceive fairly (CL2)
    g = game()
    night(g)
    s = villagers(g, fang.SOLDIER)[0]
    vx, vy = vil(g, 0.0, 40.0)  # in the forest, well past the 1v1 lit village (enclosure r + 8 m)
    assert vy - g.m["village"]["y"] > fang_maps.enclosure_r(g.s0) + fang_maps.LIT_PAD_M + 10
    v = at(g, "v0", vx, vy)
    s.x, s.y, s.job = vx, vy - 5.0, ("hold", vx, vy - 5.0)
    g.fx = []
    run(g, 3.0)
    assert v.light < fang.CONCEAL_LIGHT and v.hp > v.max - 1  # only the blood drain (step 6), no arrow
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


# ------------------------------------------------------------------------------------------------ verifier 5-local
def _min_gap(us):
    return min(math.hypot(a.x - b.x, a.y - b.y) for i, a in enumerate(us) for b in us[i + 1:])


def test_followers_take_formation_slots_and_never_stand_on_one_spot():  # 5-local #2 (12-follow.png)
    g = game()
    hero = unit(g, "h0")
    g.command("h0", {"t": "order", "o": "follow", "all": True})
    crew = [u for u in villagers(g) if u.job == ("follow", hero.uid)]
    assert len(crew) >= 6
    at(g, "h0", hero.x + 12, hero.y + 4)
    run(g, 15.0)
    assert _min_gap(crew) >= fv.SLOT_M - 2 * fv.SLOT_NEAR - 0.1, sorted((round(u.x, 1), round(u.y, 1)) for u in crew)
    assert all(math.hypot(u.x - hero.x, u.y - hero.y) <= 1 + fv.SLOT_M * fv.SLOT_RINGS for u in crew)
    assert all(math.hypot(u.x - hero.x, u.y - hero.y) >= fv.SLOT_M - fv.SLOT_NEAR for u in crew)  # never on the hero


def test_builders_at_one_site_stand_apart_and_still_build_it():  # 5-local #2 (14-followers.png)
    g = game()
    x, y = open_spot(g)
    site = g.place_building("tower", x, y)
    workers = [u for u in villagers(g, fang.VILLAGER)][:3]
    for u in workers:
        u.job = ("build", site.bid)
    assert run(g, 60.0, until=lambda: all(u.state == fv.BUILDING for u in workers) or site.done)
    assert _min_gap(workers) >= fv.SLOT_M - 2 * fv.SLOT_NEAR - 0.1
    assert run(g, 120.0, until=lambda: site.done)
    run(g, 0.5)
    assert _min_gap(workers) >= fv.SLOT_M - 2 * fv.SLOT_NEAR - 0.1  # after the build they hold where they stood, still apart


def test_slots_are_walkable_distinct_and_in_line_of_sight():
    g = game()
    door = next(b for b in g.buildings.values() if b.kind == "storehouse").door
    spots = g._slots(*door, 12)
    assert len(spots) == 12 and spots[0] == door
    assert min(math.hypot(a[0] - b[0], a[1] - b[1]) for i, a in enumerate(spots) for b in spots[i + 1:]) >= 1.0
    for x, y in spots:
        k = g.nav.cell_of(x, y)
        assert k >= 0 and g.nav.walk[k] and g._line_clear(door[0], door[1], x, y)


def test_a_refused_placement_tells_only_that_player_why():  # 5-local #3
    g = game(humans=2)
    hero = unit(g, "h0")
    g.fx = []
    px0, _, px1, _ = g.m["play"]
    dx = fv.COMMAND_R + 5  # out of command reach, toward the farther play edge (inside the play rectangle)
    x = hero.x + dx if px1 - hero.x > hero.x - px0 else hero.x - dx
    g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x, "y": hero.y})
    e = [e for e in g.fx if e["k"] == "refused"]
    assert e and e[0]["why"] == "Too far from your hero" and e[0]["to"] == "h0"
    assert g.fx_visible("h0", e[0]) and not g.fx_visible("h1", e[0]) and not g.fx_visible("v0", e[0])


# ------------------------------------------------------------------------------- F4: woodcutters swing into the trees
# The client's numbers (arcade-frontend/src/games/fangLogic.ts CHOP_REACH, TRUNK, TREE_SINK, modelName), pinned here and
# in fangChopStands.test.ts; on a full checkout the .ts source is read too.
FANG_LOGIC_TS = Path(__file__).resolve().parents[3] / "arcade-frontend" / "src" / "games" / "fangLogic.ts"
CLIENT_REACH = {"fang-worker": (1.35, 0.75), "fang-worker-girl": (0.9, 0.84)}
CLIENT_TRUNK = {"spruce": (17 * 0.019, 17 * 0.002, 17 * 0.97 + 0.3), "oak": (0.5, 0.36, 4.3), "birch": (0.17, 0.12, 5.8)}


def _client_trunk_radius(kind, scale, h):
    r0, r1, ln = CLIENT_TRUNK[kind]
    f = min(1.0, max(0.0, ((h + 0.2) / scale + 0.3) / ln))
    return (r0 + (r1 - r0) * f) * scale


def test_wood_stand_numbers_mirror_the_client():
    assert fv.CHOP_REACH == CLIENT_REACH and fv.TRUNK == CLIENT_TRUNK and fv.TREE_SINK == 0.2
    assert fv.CHOP_SEP == 0.8 and [fv.worker_model(u) for u in (4, 7)] == ["fang-worker", "fang-worker-girl"]
    for kind in CLIENT_TRUNK:
        for scale, h in ((0.8, 0.84), (1.0, 0.87), (1.25, 0.0), (1.1, 30.0)):
            assert fv.trunk_radius(kind, scale, h) == pytest.approx(_client_trunk_radius(kind, scale, h))
    if not FANG_LOGIC_TS.exists():
        return  # backend-only checkout (the Docker test mounts arcade-backend alone)
    ts = FANG_LOGIC_TS.read_text()
    reach = re.search(r"CHOP_REACH[^=]*= \{(.*?)\};", ts, re.S).group(1)
    got = {m: (float(a), float(u)) for m, a, u in re.findall(r'"([\w-]+)": \{ ahead: ([\d.]+), up: ([\d.]+) \}', reach)}
    assert got == fv.CHOP_REACH
    trunk = re.search(r"export const TRUNK[^=]*= \{(.*?)\};", ts, re.S).group(1)
    rows = re.findall(r"(\w+): \{ r0: ([^,]+), r1: ([^,]+), len: ([^}]+) \}", trunk)
    assert sorted(k for k, *_ in rows) == sorted(fv.TRUNK)
    for kind, r0, r1, ln in rows:  # the .ts literals are plain arithmetic (17 * 0.019)
        assert tuple(eval(v, {"__builtins__": {}}) for v in (r0, r1, ln)) == pytest.approx(fv.TRUNK[kind])
    assert re.search(r"TREE_SINK = ([\d.]+);", ts).group(1) == "0.2"
    assert 'uid % 2 === 1 ? "fang-worker-girl"' in ts


def _wood_crew(g, per_node=6):
    """per_node workers on each of the first wood nodes the workers fill (the starting crews, topped up from the other
    jobs; the 90 m map has more wood nodes than a small village has crews of per_node)."""
    free = [u for u in villagers(g, fang.VILLAGER)]
    woods = [n for n in g.nodes if n["kind"] == "wood"][:max(1, len(free) // per_node)]
    crews = {n["i"]: [] for n in woods}
    for k, u in enumerate(free[:per_node * len(woods)]):
        n = woods[k % len(woods)]
        u.job = ("gather", n["i"])
        crews[n["i"]].append(u)
    return woods, crews


def test_every_wood_slot_is_a_walkable_tree_stand_apart_from_the_others():
    g = game(humans=2, vampires=2)
    woods, crews = _wood_crew(g)
    g.step(0.05)
    for n in woods:
        crew = crews[n["i"]]
        assert len(crew) >= 4
        spots = []
        for u in crew:
            x, y, tx, ty = g._wood_stand(u, n)
            ahead, up = CLIENT_REACH[fv.worker_model(u.uid)]
            # within 0.3 m of a stand: reach + that trunk's radius from a map tree's centre (the one it faces)
            near = [abs(math.hypot(x - t[0], y - t[1]) - ahead - _client_trunk_radius(fang_crowns.tree_kind(t[0], t[1]), t[2], up))
                    for t in g.m["trees"] if math.hypot(x - t[0], y - t[1]) < 3.0]
            assert near and min(near) <= 0.3, (u.uid, x, y)
            assert any((t[0], t[1]) == (tx, ty) for t in g.m["trees"])
            assert g._free_nav(x, y), (u.uid, x, y)
            assert math.hypot(x - n["x"], y - n["y"]) <= 4.0 + fv.SLOT_M * fv.SLOT_RINGS + fv.CHOP_TREE_NEAR + 2.0
            spots.append((x, y))
        assert min(math.hypot(a[0] - b[0], a[1] - b[1]) for i, a in enumerate(spots) for b in spots[i + 1:]) >= fv.CHOP_SEP


def test_a_woodcutter_works_at_his_stand_facing_the_trunk():
    g = game()
    woods, crews = _wood_crew(g, per_node=2)
    crew = [u for c in crews.values() for u in c]
    working = fv.WORKING + fv.LOADS.index("wood")
    seen = {}

    def check():
        for u in crew:
            if u.state == working and u.uid not in seen:
                x, y, tx, ty = g._wood_stand(u, g.nodes[u.job[1]])
                seen[u.uid] = (math.hypot(u.x - x, u.y - y),
                               abs((u.a - math.degrees(math.atan2(ty - u.y, tx - u.x)) + 180) % 360 - 180))
        return len(seen) == len(crew)
    assert run(g, 90.0, until=check), seen
    for off, turn in seen.values():
        assert off <= fv.SLOT_NEAR + 0.01 and turn < 1.0  # on its stand (the client shifts it <= 1.5 m, K1), at the trunk


def test_a_wall_on_a_wood_stand_drops_it():
    g = game()
    n = next(n for n in g.nodes if n["kind"] == "wood")
    tx, ty, a, d = g.wood_stands(n)[0]
    x, y = tx + d["fang-worker"] * math.cos(a), ty + d["fang-worker"] * math.sin(a)
    k = g.nav.cell_of(x, y)
    g.nav.walk[k] = 0
    g.nav.nav_version += 1
    for sx, sy, sa, sd in g.wood_stands(n):
        assert all(g.nav.cell_of(sx + r * math.cos(sa), sy + r * math.sin(sa)) != k for r in sd.values())


def test_wood_sides_are_laid_out_at_begin_and_a_nav_bump_tick_stays_cheap():
    """cto RV6 (T1 p99): the trees' sides are map only, built at begin for every wood node (never in a play tick); the
    pick is once per nav_version, so the tick after a nav bump with 48 woodcutters is <= 2x the steady median."""
    g = game()
    assert sorted(g._wood_geo) == sorted(n["i"] for n in g.nodes if n["kind"] == "wood")

    def scenario():
        g = game(humans=6, vampires=6)
        woods = [n for n in g.nodes if n["kind"] == "wood"]
        sx, sy = g.m["village"]["storehouse"]
        while len(villagers(g, fang.VILLAGER)) < 48:
            g.spawn(fang.VILLAGER, fang.HUMANS, *g._walkable(sx, sy))
        for k, u in enumerate(villagers(g, fang.VILLAGER)[:48]):
            u.job, u.leader = ("gather", woods[k % len(woods)]["i"]), None
        run(g, 3.0)
        ticks = [cpu_ms(lambda: g.step(0.05)) for _ in range(30)]
        g.nav.nav_version += 1
        return ticks + [cpu_ms(lambda: g.step(0.05))]
    ticks = tickwise_min(scenario)
    med = statistics.median(ticks[:-1])
    print(f"wood stands: steady median {med:.2f} ms, tick after a nav bump {ticks[-1]:.2f} ms (budget 2x)")
    assert ticks[-1] <= 2 * med


def test_hunt_or_gather_with_nothing_to_do_says_so():  # 5-local #4
    g = game()
    x, y = vil(g)  # the village centre: no node and no herd there (the 90 m map's forest is wood nearly everywhere)
    assert g.node_at(x, y) is None and g.herd_at(x, y) is None
    at(g, "h0", x, y)
    g.fx = []
    g.command("h0", {"t": "order", "o": "gather", "x": x, "y": y})
    g.command("h0", {"t": "order", "o": "hunt", "x": x, "y": y})
    whys = [e["why"] for e in g.fx if e["k"] == "noorder"]
    assert len(whys) == 2 and "gather" in whys[0] and "herd" in whys[1]
    assert all(g.fx_visible("h0", e) and not g.fx_visible("v0", e) for e in g.fx if e["k"] == "noorder")


def test_a_torch_is_a_post_the_hero_walks_past_not_a_two_metre_block():  # 5-local #5
    g = game()
    # a starter torch with open ground 4 m either side along x (the walk below meets nothing but the post)
    torch = next(b for b in g.buildings.values() if b.kind == "torch" and all(
        g._free(b.cx + dx, b.cy + dy) for dx in range(-4, 5) for dy in (-1, 0, 1) if (dx, dy) != (0, 0)))
    k = g.nav.cell_of(torch.cx, torch.cy)
    assert g.nav.walk[k]  # the nav cell stays open
    assert torch.bid in g.posts
    for side, dy in (("brushing", 0.3), ("head-on", 0.0)):  # head-on: slides round it, never stuck
        hero = at(g, "h0", torch.cx - 3, torch.cy + dy)
        for _ in range(80):
            g.command("h0", {"t": "move", "dx": 1, "dy": 0})
            g.step(0.05)
            assert math.hypot(hero.x - torch.cx, hero.y - torch.cy) >= fv.TORCH_POST_R - 1e-6, side
        assert hero.x > torch.cx + 1.5, (side, hero.x, hero.y)
    assert g.can_place("wall", torch.cx, torch.cy) is not None  # nothing builds over it
    g.destroy_building(torch.bid)
    assert torch.bid not in g.posts


# ------------------------------------------------------------------ step 10 review R1-R3: arrows go through hurt
def _arrow_on(g, shooter, t, dmg=None):
    """An arrow loosed by `shooter` that lands on `t` now, as a hit."""
    g.arrows.append([g.t, t.uid, True, fv.BOW_DMG if dmg is None else dmg, shooter.kind, shooter.uid,
                     shooter.post is not None, shooter.x, shooter.y])
    g._arrows()


def _soldier_and_vampire(g):
    night(g)
    s = villagers(g, fang.SOLDIER)[0]
    v = unit(g, "v0")
    return s, v


def test_an_arrow_on_a_channelling_vampire_ends_the_ritual_at_the_share_done():
    g = game()
    s, v = _soldier_and_vampire(g)
    c = g.spawn(fang.CREATURE, fang.WILD, *g._walkable(v.x + 2, v.y), sub="wolf")
    v.act = ("ritual", c.uid, g.t + 6.0, g.t - 2.0)  # a quarter done
    got = []
    g.end_ritual = lambda u, share: (got.append(share), setattr(u, "act", None))
    _arrow_on(g, s, v)
    assert v.act is None and got == [pytest.approx(0.25)]


def test_an_arrow_on_a_vampire_in_its_own_nest_shade_deals_4():
    g = game()
    s, v = _soldier_and_vampire(g)
    sp = g.m["nest_areas"][0]["spots"][0]
    v.nest = (float(sp["x"]), float(sp["y"]), "a")
    v.x, v.y = v.nest[0], v.nest[1]
    assert g.in_own_nest(v)
    hp = v.hp
    _arrow_on(g, s, v)
    assert hp - v.hp == pytest.approx(fv.BOW_DMG * 0.5) == 4


def test_an_arrow_wakes_a_vampire_sleeping_in_its_nest():
    """A bot's goes for the archer; a person's is only woken (owner, 2026-12-25: striking back is their choice)."""
    for bot in (False, True):
        _arrow_on_a_sleeper(bot)


def _arrow_on_a_sleeper(bot):
    g = game()
    s, v = _soldier_and_vampire(g)
    if bot:
        g.bots.add(v.pid)
    sp = g.m["nest_areas"][0]["spots"][0]
    v.nest = (float(sp["x"]), float(sp["y"]), "a")
    v.x, v.y = v.nest[0], v.nest[1]
    v.state = SLEEPING
    _arrow_on(g, s, v)
    assert v.state != SLEEPING and v.target == (s.uid if bot else None)
    assert bot or v.waker == s.uid


def test_one_damage_log_row_per_arrow_and_a_gone_shooters_arrow_still_lands():
    g = game()
    s, v = _soldier_and_vampire(g)
    v.nest = None  # out in the open (a nest would halve the arrow)
    g.dmg_log = []
    hp = v.hp
    _arrow_on(g, s, v)
    assert g.dmg_log == [(g.t, s.uid, fang.SOLDIER, False, v.uid, fv.BOW_DMG)]
    assert v.hits_taken == 1  # N12: one of its strikes
    # R2: the shooter is gone from the match while its arrow flies: it lands from a stand-in (uid / kind / post)
    g.arrows.append([g.t, v.uid, True, fv.BOW_DMG, s.kind, s.uid, True, s.x, s.y])
    del g.units[s.uid]
    g._arrows()
    assert v.hp == pytest.approx(hp - 2 * fv.BOW_DMG)
    assert g.dmg_log[-1] == (g.t, s.uid, fang.SOLDIER, True, v.uid, fv.BOW_DMG) and len(g.dmg_log) == 2
    # a miss does nothing (no damage, no spoilt channel)
    v.act = ("ritual", -1, g.t + 6.0, g.t - 2.0)
    g.arrows.append([g.t, v.uid, False, fv.BOW_DMG, fang.SOLDIER, 999, False, 0.0, 0.0])
    g._arrows()
    assert v.act is not None and len(g.dmg_log) == 2
