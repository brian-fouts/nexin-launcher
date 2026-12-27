"""Of Fire and Fang, the "Build the plan" order (docs/arcade/of-fire-and-fang.md "Numbers (TP)" items 4, 6 and 8, docs/tech
TP-R14 to TP-R17, R21; build plan step 27a). Set-up states and villager steps only, no matches."""
import json
import math
import random
import re
import statistics
import subprocess
import sys
import textwrap
import time

import pytest

from arcade.games import fang, fang_build as B, fang_plans as P, fang_town as T
from arcade.games import fang_village as fv
from arcade.tests.fang_leaks import WATCHER, assert_human_blind, assert_vampire_blind
from arcade.tests.test_fang_repair import DT, FALL, H, alone, build, clock, game, said, see, step, workers
from arcade.tests.test_fang_town import act, decide, propose, ready, sent
from arcade.tests.timing import perf_scale, tickwise_min

STONE, FIRE, WATCH = T.STONE_RING, T.FIRELIGHT, T.WATCHPOSTS
RICH = {"wood": 9999, "stone": 9999}


# ------------------------------------------------------------------------------------------------------- set-up
def clear_spot(g):
    """Near the middle of the village, on no piece of any plan."""
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    taken = [g._plan_foot(p) for lay in g.town_lays for p in lay["pieces"]]
    taken += [(b.x0, b.y0, b.x1, b.y1) for b in g.buildings.values()]
    return next((x, y) for r in range(3, 12) for k in range(24)
                for x, y in [(vx + r * math.cos(k * math.pi / 12), vy + r * math.sin(k * math.pi / 12))]
                if not any(a - 1.5 < x < c + 1.5 and b - 1.5 < y < d + 1.5 for a, b, c, d in taken))


def town(p=STONE, t=60.0, humans=1, vampires=1, **res):
    """Plan p in force, by day; everybody told to stand on one spot no piece needs."""
    g = game(humans=humans, vampires=vampires)
    decide(g, p)
    clock(g, t)
    g.res.update(res or RICH)
    at = clear_spot(g)
    for u in g.units.values():
        if u.sk is not None:
            u.x, u.y = at
            u.job, u.carry = ("hold", u.x, u.y), None
    g.fx = []
    return g


def order(g, vs, pid="h0", c="plan"):
    """The person's act, their hero beside the first of them; then the hero leaves, it would stand on some piece's spot."""
    hero = g.units[g.by_pid[pid]]
    hero.x, hero.y = vs[0].x, vs[0].y
    g._follow_t, g.fx = {}, []
    g.command(pid, sent({"t": "cmd", "v": [v.uid for v in vs], "c": c}))
    hero.x, hero.y = g.play[2] - 5, g.play[1] + 5


def tick(g, n=1):
    """The dispatchers alone: nobody walks or works."""
    for _ in range(n):
        g.t += DT
        g.tick_no += 1
        g._mend_tick()
        g._plan_tick()


def put(g, p, stone=False, done=True, look=True, owner=None):
    """Piece p of the plan stands."""
    b = g.place_building(p[0], *P.spot(g, p), f=p[3], done=done, owner=owner)
    assert b is not None, p
    if stone:
        g._apply_upgrade(b)
    if look:
        see(g, b)
    return b


def pieces(g):
    return g.town_lays[g.town_plan]["pieces"]


def missing(g):
    known = {g._plan_ident(row) for row, _ in g.hrows.values() if row[7] == 3}
    return [p for p in pieces(g) if P.ident(p) not in known]


def stand_all(g, but=0, stone=False):
    """All but the last `but` pieces stand."""
    todo = missing(g)
    return [put(g, p, stone=stone and p[0] in P.WALLS) for p in todo[:len(todo) - but]]


def spare(g, good):
    """Just the reserve of one good, plenty of the other."""
    g.res.update(RICH)
    g.res[good] = g.plan_reserve()[good == "stone"]


def fill(g, lack=None, k=1):
    """The stock is exactly the reserve and the price of the next piece, less k of one good."""
    p = missing(g)[0]
    wood, stone = g.plan_reserve()
    if p[0] in fv.BURN:
        wood += fv.BURN[p[0]]
    g.res.update(wood=wood + fv.COST[p[0]].get("wood", 0), stone=stone + fv.COST[p[0]].get("stone", 0))
    if lack:
        g.res[lack] -= k
    return p


def ident(g, b):
    return g._plan_ident(b.row())


# ------------------------------------------------------------------------------------------------ R15 the next piece
@pytest.mark.parametrize("plan", [STONE, FIRE, WATCH])
def test_one_builder_puts_the_pieces_up_in_the_plans_order(plan):
    g = town(plan)
    v = workers(g)[0]
    order(g, [v])
    built, want = [], [P.ident(p) for p in missing(g)[:7]]
    while len(built) < 7:
        n = len(g.buildings)
        step(g)
        assert g.t < 250 and v.plan and v.job[0] == "plan"
        if len(g.buildings) > n:
            built.append(ident(g, max(g.buildings.values(), key=lambda b: b.bid)))
    assert [at if at[0] != "line" else 0 for at in built] == [at if at[0] != "line" else 0 for at in want]
    assert built[0] == want[0] and next((at for at in built if at[0] == "line"), 0) == next((at for at in want if at[0] == "line"), 0)
    assert sum(not b.done for b in g.buildings.values()) == 1


@pytest.mark.parametrize("plan", [STONE, FIRE, WATCH])
def test_ten_builders_finish_a_whole_town_within_the_day_and_go_back_to_their_jobs(plan):
    g = town(plan, t=5.0, humans=3, vampires=3)
    vs = workers(g)[:10]
    base = {}
    for v in vs:
        v.job = base[v.uid] = ("hold", v.x, v.y)
    order(g, vs)
    lay = g.town_lays[plan]
    while missing(g) or lay["stone"] and not all(b.stone for b in g.buildings.values() if b.kind in P.WALLS) or \
            any(v.job[0] == "plan" for v in vs):
        step(g, 20)
        assert g.t < 380, missing(g)
    step(g, 25)
    assert all(v.plan and v.job[0] == "hold" for v in vs) and not g.plan_todo and not g.plan_sites
    assert sum(b.stone for b in g.buildings.values()) == (len(lay["line"]) if lay["stone"] else 0)
    assert len(g.buildings) == len({ident(g, b) for b in g.buildings.values()})


def runs(g):
    """How many separate stretches of the town's line there are, sites included, as the humans remember it."""
    ring = [P.ident(p) for p in g.town_lays[g.town_plan]["line"]]
    known = {g._plan_ident(row) for row, _ in g.hrows.values()}
    return sum(at in known and ring[k - 1] not in known for k, at in enumerate(ring)) + all(at in known for at in ring)


def line_done(g):
    return all(P.ident(p) in {g._plan_ident(r) for r, _ in g.hrows.values() if r[7] == 3} for p in g.town_lays[g.town_plan]["line"])


@pytest.mark.parametrize("h,by", [(1, 180.0), (3, 210.0), (6, 250.0)])
def test_one_builder_closes_the_stone_ring_in_one_go(h, by):
    """Game-designer 2026-12-26: ample stock, the order at 40 s. In turn on both sides he crossed the town for every wall."""
    g = game(humans=h, vampires=h)
    decide(g, STONE)
    clock(g, 40.0)
    g.res.update(RICH)
    hero = g.units[g.by_pid["h0"]]
    v = min(workers(g), key=lambda v: (math.dist((v.x, v.y), (hero.x, hero.y)), v.uid))
    order(g, [v])
    while not line_done(g):
        step(g)
        assert g.t <= by, len(missing(g))
        assert runs(g) <= 1
    print(f"\nstone ring, {h} a side, one builder: closed at {g.t:.0f} s")


def test_two_builders_take_both_ends():
    g = town(STONE)
    a, b = workers(g)[:2]
    order(g, [a, b])
    ring = [P.ident(p) for p in g.town_lays[STONE]["line"]]
    n = len(ring)
    ways, done = {a.uid: [], b.uid: []}, set()
    while not line_done(g):
        step(g)
        assert g.t < 200 and runs(g) <= 1
        jobs = [v.job[1] for v in (a, b) if v.job[0] == "plan" and v.job[1]]
        assert len(jobs) == len(set(jobs))
        for v in (a, b):
            if v.job[0] == "plan" and v.job[1] and v.job[1] not in done and ident(g, g.buildings[v.job[1]]) in ring:
                done.add(v.job[1])
                ways[v.uid].append(ring.index(ident(g, g.buildings[v.job[1]])))
    for way in ways.values():  # each goes on where he is: nearly every step is to the piece beside his last one
        assert len(way) > n / 3 and sum(min((p - q) % n, (q - p) % n) > 1 for p, q in zip(way[1:], way[2:])) <= 1, ways


def test_an_open_end_too_dear_leaves_the_other_one_and_nothing_is_built_beyond_it():
    g = town(FIRE)
    line = g.town_lays[FIRE]["line"]
    gate = next(k for k, p in enumerate(line) if k and p[0] == "gate")
    for p in line[2:gate]:
        put(g, p)
    g.res["wood"] = g.plan_reserve()[0] + fv.COST["wall"]["wood"]  # enough for a wall, not for the gate
    order(g, workers(g)[:1])
    g._plan_calc(3)
    assert [p for w, p in g.plan_todo if w == "new" and p[0] in P.WALLS] == [line[1]]
    assert g.plan_dear == ("wood",)


def test_a_blocked_end_is_closed_from_the_other_side_and_only_two_blocked_ends_are_jumped():
    g = town(STONE)
    line = g.town_lays[STONE]["line"]
    for p in line[:4]:
        put(g, p)
    idle = [u for u in g.units.values() if u.kind == fang.SOLDIER][:2]
    order(g, workers(g)[:1])

    def ends(*ks):
        for u, k in zip(idle, ks):
            u.x, u.y = P.spot(g, line[k])
            u.job, u.by_hand = ("hold", u.x, u.y), True
        g._plan_calc(3)
        return [line.index(p) for w, p in g.plan_todo if w == "new" and p[0] in P.WALLS]
    assert ends(4) and not set(ends(4)) & {4, 5, 6}
    assert ends(4, -1) == []  # they may leave in a moment
    g.t += B.SOON_S
    assert set(ends(4, -1)) <= {5, 6, len(line) - 2, len(line) - 3} and ends(4, -1)


def test_he_waits_a_moment_for_the_end_he_stands_on_himself():
    g = town(STONE)
    line = g.town_lays[STONE]["line"]
    for p in line[:6]:
        put(g, p)
    v = workers(g)[0]
    order(g, [v])
    v.x, v.y = P.spot(g, line[6])
    v.job = ("plan", 0)
    for _ in range(100):
        step(g)
        if v.job[1]:
            break
    assert ident(g, g.buildings[v.job[1]]) == P.ident(line[6])


def test_known_damage_goes_before_the_next_piece():
    g = town()
    walls = [put(g, p) for p in missing(g)[:4]]
    walls[2].hp = walls[2].max * 0.5
    see(g, walls[2])
    v = workers(g)[0]
    order(g, [v])
    step(g, 20)
    assert v.job == ("repair", walls[2].bid)
    while walls[2].hp < walls[2].max:
        step(g)
    step(g, 25)
    assert v.job[0] == "plan" and v.job[1] in g.plan_sites


def test_a_repair_needs_no_reserve_but_the_lamp_wood():
    g = town()
    (b,) = [put(g, p) for p in missing(g)[:1]]
    b.hp = b.max * 0.5
    see(g, b)
    g.res.update(wood=g.lamp_wood() + 5, stone=0)
    v = workers(g)[0]
    order(g, [v])
    step(g, 20)
    assert v.job == ("repair", b.bid)


def test_two_builders_never_take_one_piece_but_a_tower_and_a_forge():
    g = town(FIRE, humans=2, vampires=5)  # its first piece is a tower
    vs = workers(g)[:10]
    order(g, vs)
    for _ in range(600):
        step(g)
        on = {}
        for v in vs:
            if v.job and v.job[0] == "plan" and v.job[1]:
                on.setdefault(v.job[1], []).append(v)
        for bid, us in on.items():
            assert len(us) <= (2 if g.buildings[bid].kind in B.TWO else 1)
        kinds = {g.buildings[bid].kind for bid, us in on.items() if len(us) == 2}
        assert kinds <= {"tower", "forge"}
        if _ == 20:
            assert kinds == {"tower"}


def test_a_piece_somebody_else_builds_is_left_to_them():
    g = town()
    a, v = workers(g)[:2]
    b = put(g, missing(g)[0], done=False)
    a.job = ("build", b.bid)
    order(g, [v])
    tick(g, 12)
    assert v.job[0] == "plan" and v.job[1] != b.bid


def test_a_site_by_hand_on_a_planned_spot_is_finished_first():
    g = town()
    b = put(g, missing(g)[0], done=False, owner="h0")
    v = workers(g)[0]
    order(g, [v])
    tick(g, 12)
    assert v.job == ("plan", b.bid) and not g.plan_sites


def test_a_blocked_spot_is_skipped_and_tried_again():
    g = town()
    first = missing(g)[0]
    x, y = P.spot(g, first)
    hero = g.units[g.by_pid["h0"]]
    v = workers(g)[0]
    order(g, [v])
    hero.x, hero.y = x, y
    tick(g, 1)
    assert ident(g, g.buildings[v.job[1]]) == P.ident(missing(g)[1])
    g.units[v.uid].job = ("plan", 0)
    hero.x += 12
    tick(g, 25)
    assert ident(g, g.buildings[v.job[1]]) in (P.ident(first), P.ident(missing(g)[1]))
    assert g.plan_calcs >= 2


@pytest.mark.parametrize("who,by_hand,came,stays", [
    ("soldier", False, None, False), ("soldier", True, None, True), ("soldier", True, "h0", True), ("worker", False, "h0", True),
    ("worker", True, "a job", False), ("worker", True, None, True)])
def test_an_idle_villager_on_the_spot_steps_aside_one_posted_there_by_hand_stays(who, by_hand, came, stays):
    """`came`: whose order it was that it stands there; "a job" ended there; None: nothing tells, so who has a person's mark stays."""
    g = town()
    p = missing(g)[0]
    s = next(u for u in g.units.values() if u.kind == fang.SOLDIER) if who == "soldier" else workers(g)[3]
    s.x, s.y = P.spot(g, p)
    s.job, s.by_hand = ("hold", s.x, s.y), by_hand
    s.stand = (s.job, None if came == "a job" else came) if came else None
    v = workers(g)[0]
    order(g, [v])
    step(g, 400)
    assert any(ident(g, b) == P.ident(p) for b in g.buildings.values()) is not stays
    assert s.by_hand is by_hand and (s.job == ("hold", *P.spot(g, p))) is stays


def test_a_foreign_building_on_the_spot_is_known_from_memory_alone():
    g = town()
    p = missing(g)[0]
    x, y = P.spot(g, p)
    b = g.place_building("torch", x + 1, y, done=True)
    see(g, b)
    g.destroy_building(b.bid)  # unseen: they still think it stands
    v = workers(g)[0]
    order(g, [v])
    tick(g, 1)
    assert ident(g, g.buildings[v.job[1]]) != P.ident(p)


def test_what_nobody_can_walk_to_is_left_alone_for_a_while():
    g = town()
    v = workers(g)[0]
    order(g, [v])
    tick(g, 12)
    bid = v.job[1]
    v.job = ("hold", v.x, v.y)  # as `_goto` does
    g._plan_away(v, bid)
    tick(g, 12)
    assert v.job[1] not in (0, bid) and bid in g.plan_sites


# ------------------------------------------------------------------------------------------------ item 6 the reserve
@pytest.mark.parametrize("h,v,wood,stone", [(1, 1, 10, 2), (3, 3, 20, 4), (6, 6, 40, 8)])
def test_the_reserve(h, v, wood, stone):
    g = town(humans=h, vampires=v)
    assert g.plan_reserve() == (wood + g.lamp_wood(), stone) and g.lamp_wood() > 0
    p = next(p for p in g.town_lays[FIRE]["pieces"] if p[0] == "brazier")
    lamps = g.lamp_wood()
    b = put(g, p, done=False)
    assert g.lamp_wood() == lamps and g.plan_reserve()[0] == wood + lamps + 4  # a light being built counts
    g._complete(b)
    see(g, b)
    assert g.plan_reserve()[0] == wood + lamps + 4
    g._burn_paid_day = g.day
    assert g.plan_reserve() == (wood, stone)


def test_the_next_weapon_is_kept_while_a_smith_has_work():
    g = town(humans=3, vampires=3)
    g._burn_paid_day = g.day
    wood, stone = g.plan_reserve()
    b = build(g, "forge")
    assert g.plan_reserve() == (wood, stone)  # nobody works there
    g.order_forge("h0", [workers(g)[0]], b.bid)
    assert g.plan_reserve() == (wood + 8, stone)
    g.forge_make = "sword"
    assert g.plan_reserve() == (wood + 4, stone + 2)
    g.rack["sword"] = g.forge_cap() - 1
    assert g.plan_reserve() == (wood + 4, stone + 2)
    g.smithies[b.bid].begun = ["sword", 0.0]
    assert g.plan_reserve() == (wood, stone)  # the rack will be full


@pytest.mark.parametrize("plan,n", [(STONE, 0), (FIRE, 0), (FIRE, 1)], ids=["gate", "tower", "brazier"])
def test_a_piece_is_paid_at_its_price_above_the_reserve_and_not_one_unit_earlier(plan, n):
    for lack in ("wood", "stone", None):
        g = town(plan)
        for p in missing(g)[:n]:
            put(g, p)
        p = fill(g, lack)
        if lack and lack not in fv.COST[p[0]]:
            continue
        keep = g.plan_reserve()
        was = len(g.buildings)
        v = workers(g)[0]
        v.job = ("hold", v.x, v.y)
        order(g, [v])
        tick(g, 25)
        if lack is None:
            assert len(g.buildings) == was + 1 and v.job[0] == "plan" and ident(g, g.buildings[v.job[1]]) == P.ident(p)
            assert g.res["wood"] >= keep[0] and g.res["stone"] >= keep[1]
        else:
            assert not any(ident(g, b) == P.ident(p) for b in g.buildings.values())


def test_what_is_too_dear_is_skipped_for_a_later_piece_it_can_pay():
    g = town(FIRE)
    g.res.update(wood=500, stone=0)
    v = workers(g)[0]
    order(g, [v])
    tick(g, 1)
    assert g.buildings[v.job[1]].kind == "gate"  # tower, braziers and bell need stone; the wall goes on
    assert said(g) == []


@pytest.mark.parametrize("good,plan", [("stone", FIRE), ("wood", STONE)])
def test_short_the_builder_goes_back_to_its_job_and_the_person_hears_once_what_and_where(good, plan):
    g = town(plan, humans=2)
    if good == "stone":
        for p in missing(g):
            if "stone" not in fv.COST[p[0]]:
                put(g, p)
    spare(g, good)
    v = workers(g)[0]
    v.job = ("hold", v.x, v.y)
    order(g, [v], pid="h1")
    tick(g, 100)
    msgs = [e for e in g.fx if e["k"] == "noorder"]
    assert [e["c"] for e in msgs] == [f"plan_{good}"] and msgs[0]["to"] == "h1" and v.job[0] == "hold" and v.plan
    keep = g.plan_reserve()[good == "stone"]
    assert msgs[0]["why"].startswith({"wood": f"The plan waits: {keep} wood stay for lights, repairs. Nearest trees: ",
                                      "stone": f"The plan waits: {keep} stone stay for repairs. Quarry: "}[good])
    assert msgs[0]["why"].endswith(tuple(f": {side}" for side in fv.COMPASS)) and keep == g.res[good]
    g.res[good] += 40
    tick(g, 25)
    b = g.buildings[v.job[1]]
    g._complete(b, quiet=True)
    see(g, b)
    g.fx = []
    v.job = ("plan", 0)
    spare(g, good)
    tick(g, 60)
    assert said(g, "h1") == []  # once a day
    order(g, [v], pid="h1")  # whoever asks again hears it again
    tick(g, 25)
    assert said(g, "h1") == [f"plan_{good}"]
    g.fx = []
    clock(g, 540 + 40)
    g.day = 2
    g._plan_last = g._mend_last = g._plan_calc_t = -1e9
    spare(g, good)
    v.job = ("hold", v.x, v.y)
    tick(g, 60)
    assert said(g, "h1") == [f"plan_{good}"]


def test_tonights_lamp_wood_is_never_built_with():
    g = town(FIRE)
    vs = workers(g)[:4]
    for v in vs:
        v.job = ("hold", v.x, v.y)
    order(g, vs)
    g.res.update(wood=300, stone=100)
    for _ in range(60 * 20):
        step(g)
        lamps = sum(fv.BURN.get(b.kind, 0) for b in g.buildings.values())
        assert g.res["wood"] >= lamps + 10, (g.t, g.res)
    assert g.res["wood"] < 60


@pytest.mark.parametrize("seed,wood,stone", [(0, 1500, 300), (1, 300, 50), (2, 150, 20)])
def test_300_random_acts_never_break_the_reserve_or_make_anything(seed, wood, stone):
    g = town(STONE, humans=3, vampires=3, wood=wood, stone=stone)
    rng = random.Random(seed)
    vs = workers(g)
    for v in vs:
        v.job = ("hold", v.x, v.y)
    ends = []
    real = g.place_building

    def value():
        out = sum(g.res[k] for k in ("wood", "stone"))
        for b in g.buildings.values():
            out += sum(fv.paid_cost(b.kind, b.stone).values())
        return out

    def place(*a, **k):
        b = real(*a, **k)
        if b is not None and k.get("plan"):
            wood, stone = g.plan_reserve()  # the lamps of the new site included
            ends.append((g.res["wood"] >= wood, g.res["stone"] >= stone or "stone" not in fv.COST[b.kind]))
        return b
    g.place_building = place
    was = value()
    for n in range(300):
        clock(g, 60 + n % 200)
        do = rng.choice(("plan", "plan", "step", "step", "cancel", "tear", "switch", "free", "gather", "hurt", "wood"))
        v = rng.choice(vs)
        b = rng.choice(list(g.buildings.values()))
        if do in ("plan", "free"):
            order(g, rng.sample(vs, 4), c=do)
            for u in vs:  # nobody brings anything in
                if u.job[0] in ("gather", "hunt"):
                    u.job = ("hold", u.x, u.y)
                if u.plan and u.mend_base and u.mend_base[0] in ("gather", "hunt"):
                    u.mend_base = ("hold", u.x, u.y)
        elif do == "step":
            step(g, 40)
        elif do == "cancel":
            act(g, "h0", {"t": "cancel", "b": b.bid})
        elif do == "tear" and b.kind != "storehouse":
            g.command("h0", {"t": "cmd", "v": [v.uid], "c": "teardown", "tgt": {"id": b.bid}})
        elif do == "switch":
            g.switch_plan(rng.randrange(3))
        elif do == "gather":
            v.job = ("hold", v.x, v.y)
            g._mend_clear(v)
        elif do == "hurt" and b.done:
            b.hp = max(b.max * 0.3, 1)
            see(g, b)
        elif do == "wood":
            g.res["wood"] += 5
            was += 5
        assert value() <= was, (n, do)
        assert min(g.res.values()) >= 0
        claims = [v.job[1] for v in vs if v.job and v.job[0] == "plan" and v.job[1]]
        assert all(claims.count(bid) <= 1 or g.buildings[bid].kind in B.TWO for bid in claims if bid in g.buildings)
    assert len(ends) > 8 and all(w and s for w, s in ends)


# ------------------------------------------------------------------------------------------------ the line in stone
def test_the_line_turns_to_stone_last_the_gate_first_and_only_in_stone_ring():
    g = town(STONE)
    stand_all(g, but=1)
    v = workers(g)[0]
    v.job = ("hold", v.x, v.y)
    order(g, [v])
    tick(g, 1)
    assert g.buildings[v.job[1]].kind != "gate" and len(v.job) == 2  # the last piece first
    g._complete(g.buildings[v.job[1]], quiet=True)
    see(g, g.buildings[v.job[1]])
    v.job = ("plan", 0)
    tick(g, 12)
    b = g.buildings[v.job[1]]
    assert b.kind == "gate" and v.job[2:] == (1,) and not b.stone
    was = g.res["stone"]
    while not b.stone:
        assert g.res["stone"] == was  # paid when it is done
        step(g)
        assert g.t < 200
    assert g.res["stone"] == was - 30 and b.max == fv.UPGRADE["gate"][1]
    step(g, 12)
    assert g.buildings[v.job[1]].kind == "wall" and len(v.job) == 3
    for plan in (FIRE, WATCH):
        g = town(plan)
        stand_all(g)
        v = workers(g)[0]
        v.job = ("hold", v.x, v.y)
        order(g, [v])
        tick(g, 40)
        assert v.job[0] == "hold" and not g.plan_todo and said(g) == []


def test_no_stone_goes_into_the_line_while_a_piece_waits_for_it():
    g = town(STONE)
    for p in missing(g):
        if p[0] != "bell":
            put(g, p)
    g.res.update(wood=0, stone=9999)
    v = workers(g)[0]
    v.job = ("hold", v.x, v.y)
    order(g, [v])
    tick(g, 40)
    assert v.job[0] == "hold" and g.plan_dear == ("wood",)


def test_many_masons_share_out_only_the_stone_there_is():
    g = town(STONE, humans=3, vampires=3)
    stand_all(g)
    g.res["stone"] = g.plan_reserve()[1] + 30 + 15 + 14
    vs = workers(g)[:8]
    for v in vs:
        v.job = ("hold", v.x, v.y)
    order(g, vs)
    tick(g, 1)
    assert sorted(g.buildings[v.job[1]].kind for v in vs if v.job[0] == "plan") == ["gate", "wall"]


# ------------------------------------------------------------------------------------------------ R14 a standing order
def test_the_job_before_comes_back_with_nothing_to_build():
    g = town(FIRE)
    stand_all(g)
    node = next(n for n in g.nodes if n["kind"] == "wood")
    v = workers(g)[0]
    v.job = ("gather", node["i"])
    order(g, [v])
    tick(g, 40)
    assert v.job == ("gather", node["i"]) and v.plan and v.by_hand and v.mend_by == "h0"
    bell = next(b for b in g.buildings.values() if b.kind == "bell")
    g.destroy_building(bell.bid)
    g._side_sees_buildings(H)
    v.carry = ("wood", 5)
    if bell.bid in g.hrows:
        del g.hrows[bell.bid]
        g.hknown_ver += 1
    tick(g, 12)
    assert v.job[0] == "gather"  # its load goes home first
    v.carry = None
    tick(g, 12)
    assert v.job[0] == "plan"


@pytest.mark.parametrize("event", ["gather", "guard", "repair", "free", "follow", "arm", "death", "teardown"])
def test_any_other_order_ends_it(event):
    g = town()
    v = workers(g)[0]
    order(g, [v])
    step(g, 20)
    assert v.job[0] == "plan" and g.planners == {v.uid}
    site = g.buildings[v.job[1]]
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = v.x, v.y
    g._follow_t = {}
    if event == "death":
        g.kill(v.uid)
        tick(g, 12)
    elif event == "follow":
        g.command("h0", {"t": "follow", "v": [v.uid]})
        assert v.leader == hero.uid
    elif event == "arm":
        g.command("h0", {"t": "follow", "v": [v.uid]})
        order(g, [v])  # a follower told to build leaves you
        assert v.plan and v.leader is None
        hero.x, hero.y, g._follow_t = v.x, v.y, {}
        g.command("h0", {"t": "follow", "v": [v.uid]})
        g.command("h0", {"t": "arm", "w": "bow"})
        assert v.job[0] == "arm"
    elif event == "free":
        g.command("h0", {"t": "cmd", "v": [v.uid], "c": "free"})
        assert not v.by_hand
    else:
        tgt = {"gather": {"id": 0}, "guard": {"x": v.x, "y": v.y}, "repair": None,
               "teardown": {"id": put(g, missing(g)[3], owner="h0").bid}}[event]
        g.command("h0", {"t": "cmd", "v": [v.uid], "c": event, "tgt": tgt})
        assert v.mend is (event == "repair")
    assert not v.plan and g.planners == set() and (event == "death" or not v.job or v.job[0] != "plan")
    assert v.mend_base is None or event == "repair"
    assert site.bid in g.buildings  # what was paid stands


def test_repair_the_forge_and_the_plan_clear_each_other():
    g = town(humans=3, vampires=3)
    b = build(g, "forge")
    v = workers(g)[0]
    order(g, [v])
    g.order_forge("h0", [v], b.bid)
    assert v.forge and not v.plan and not v.mend
    order(g, [v])
    assert v.plan and not v.forge and g.smithies[b.bid].smith == 0
    order(g, [v], c="repair")
    assert v.mend and not v.plan and g.menders == {v.uid}
    order(g, [v])
    assert v.plan and not v.mend and g.menders == set()


@pytest.mark.parametrize("keeps", ["night", "switch", "leaves", "again", "vote"])
def test_what_does_not_end_it(keeps):
    g = town()
    v = workers(g)[0]
    v.job = ("hold", v.x, v.y)
    order(g, [v])
    step(g, 20)
    bid = v.job[1]
    if keeps == "switch":
        g.switch_plan(FIRE)
    elif keeps == "leaves":
        g.set_connected("h0", False)
    elif keeps == "again":
        order(g, [v])
        assert v.job == ("plan", bid)
    elif keeps == "vote":
        ready(g, t=g.t + 60)
        g._town_open()
    elif keeps == "night":
        clock(g, FALL + 5)
        step(g, 10)
        assert v.job[0] == "hold" and not g.buildings[bid].done
        clock(g, 540 + 5)
        g._plan_last = -1e9
        step(g, 40)
    assert v.plan and v.by_hand and not g.bot_may(v) and g.planners == {v.uid}
    while not g.buildings[bid].done:  # also after a switch: what is paid is finished
        step(g)
        assert v.plan and g.t < 540 + 100
    step(g, 30)
    assert v.job[0] == "plan" and v.job[1] != bid


def test_at_dusk_they_go_in_and_at_dawn_they_go_on():
    g = town(FIRE)
    v = workers(g)[0]
    node = next(n for n in g.nodes if n["kind"] == "wood")
    v.job = ("gather", node["i"])
    order(g, [v])
    clock(g, FALL - 30)
    while g.t < FALL + 20:
        step(g)
        assert g.t < FALL + 1 or v.job[0] == "hold"
    assert g.dusk_jobs[v.uid] == ("gather", node["i"]) and v.plan
    sites = {b.bid for b in g.buildings.values() if not b.done}
    n = len(g.buildings)
    step(g, 200)
    assert len(g.buildings) == n  # by day only
    clock(g, 540 + 1)
    g.dusk_dawn()
    g._plan_last = g._mend_last = -1e9
    step(g, 30)
    assert v.job[0] == "plan" and (not sites or v.job[1] in sites)


def test_a_builder_mends_by_day_only():
    g = town(FIRE)
    stand_all(g)
    b = next(b for b in g.buildings.values() if b.kind == "brazier")
    b.hp = b.max * 0.5
    see(g, b)
    clock(g, FALL + 30)
    v = workers(g)[0]
    v.job = ("hold", v.x, v.y)
    order(g, [v])
    tick(g, 60)
    assert v.job[0] == "hold" and said(g) == []


def test_soldiers_and_strangers_cant_take_it_and_a_bots_seat_cant_give_it():
    g = game(humans=1, bots=1, vampires=1)
    decide(g, STONE)
    clock(g, 60)
    s = next(u for u in g.units.values() if u.kind == fang.SOLDIER)
    order(g, [s])
    assert said(g) == ["workers_only"] and not s.plan
    v = workers(g)[0]
    bot = next(iter(g.bots))
    order(g, [v], pid=bot)
    g.order_plan(bot, [v])
    g.order_plan(None, [v])
    assert not v.plan and not v.by_hand and g.planners == set()
    order(g, [v], pid="v0")
    assert not v.plan


@pytest.mark.parametrize("bad", [
    {"v": None}, {"v": []}, {"v": "1"}, {"v": [True]}, {"v": [1.5]}, {"v": list(range(1, 22))}, {"v": [999999]}, {"v": [-1]},
    {"v": {"0": 1}}])
def test_a_malformed_order_changes_nothing(bad):  # WB4
    g = town()
    before = [(u.uid, u.job, u.plan, u.by_hand) for u in g.units.values()]
    g.command("h0", sent({"t": "cmd", "c": "plan", **bad}))
    g.command("h0", sent({"t": "cmd", "c": "Plan", "v": [workers(g)[0].uid]}))
    assert [(u.uid, u.job, u.plan, u.by_hand) for u in g.units.values()] == before and g.planners == set()


def test_it_shares_the_orders_limit():
    g = town()
    vs = workers(g)
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = vs[0].x, vs[0].y
    g._follow_t, g.fx = {}, []
    for _ in range(4):
        g.command("h0", {"t": "cmd", "v": [vs[0].uid], "c": "free"})
    g.command("h0", {"t": "cmd", "v": [vs[0].uid], "c": "plan"})
    assert said(g)[-1] == "too_fast" and not vs[0].plan


def test_given_before_the_first_vote_is_over_it_starts_with_the_plan():
    g = game()
    clock(g, 10)
    g.res.update(RICH)
    v = workers(g)[0]
    alone(g, v)
    v.job, v.carry = ("hold", v.x, v.y), None
    order(g, [v])
    tick(g, 20)
    assert v.plan and v.job[0] == "hold" and len(g.plan_sites) == 0
    g.switch_plan(STONE)
    tick(g, 12)
    assert v.job[0] == "plan"


def test_a_better_carpenter_builds_faster_and_learns_by_it():
    took = []
    for skill in (0.0, 1.0):
        g = town()
        v = workers(g)[0]
        v.sk[fang.fang_skills.CARPENTER] = skill
        order(g, [v])
        tick(g, 1)
        b = g.buildings[v.job[1]]
        v.x, v.y = b.door
        got = []
        g.credit = lambda u, i, w: got.append((i, w))
        n = 0
        while not b.done:
            step(g)
            n += 1
        took.append(n)
        step(g, 25)
        assert got and all(i == fang.fang_skills.CARPENTER for i, _ in got)
    assert took[1] == pytest.approx(took[0] / 2, abs=2)


# ------------------------------------------------------------------------------------------------ R16 plan sites
def test_ten_builders_at_work_and_the_person_still_places_24_sites():
    g = town(STONE, humans=3, vampires=3)
    vs = workers(g)[:10]
    order(g, vs)
    tick(g, 30)
    assert len(g.plan_sites) >= 9 and all(g.buildings[b].owner == "h0" for b in g.plan_sites)
    hero = g.units[g.by_pid["h0"]]
    taken = [g._plan_foot(p) for p in pieces(g)]
    x0, y0, x1, y1 = g.play
    mine = 0
    for x in range(int(x0) + 5, int(x1) - 5, 2):
        for y in range(int(y0) + 5, int(y1) - 5, 2):
            fp = g.footprint("torch", x, y)
            if mine > fv.MAX_SITES or any(a[0] < fp[2] and fp[0] < a[2] and a[1] < fp[3] and fp[1] < a[3] for a in taken):
                continue
            hero.x, hero.y = x, y + 3
            why = g.can_place("wall", x, y, owner="h0", hero=hero)
            if why is None:
                g.place_building("wall", x, y, owner="h0", hero=hero, pay=True)
                mine += 1
            elif why.code == "sites":
                assert mine == fv.MAX_SITES
                return
    raise AssertionError(mine)


def test_a_plan_site_is_paid_once_known_at_once_and_says_whose_it_is():
    g = town(STONE)
    v = workers(g)[0]
    order(g, [v])
    was = dict(g.res)
    tick(g, 1)
    b = g.buildings[v.job[1]]
    assert g.res["wood"] == was["wood"] - fv.COST[b.kind]["wood"]
    assert b.owner == "h0" and g.hrows[b.bid][0][10] == g.by_pid["h0"] and b.bid not in g.vrows
    while not b.done:
        step(g)
        assert g.t < 120
    assert len(b.row()) == 13
    step(g, 20)
    assert b.bid not in g.plan_sites


# ------------------------------------------------------------------------------------------------ R17 a person undoes it
def tear(g, b, pid="h0"):
    w = workers(g)[-1]
    w.x, w.y = b.door
    hero = g.units[g.by_pid[pid]]
    hero.x, hero.y = w.x, w.y
    g._follow_t, g.fx = {}, []
    g.command(pid, sent({"t": "cmd", "v": [w.uid], "c": "teardown", "tgt": {"id": b.bid}}))
    hero.x, hero.y = g.play[2] - 5, g.play[1] + 5
    return said(g, pid)


def test_any_person_takes_a_plan_piece_down_and_no_builder_puts_it_back():
    g = town(STONE, humans=2, vampires=2)
    v = workers(g)[0]
    v.x, v.y = P.spot(g, missing(g)[0])  # beside the gate's place
    v.y -= 3
    v.job = ("hold", v.x, v.y)
    order(g, [v])
    while not any(b.kind == "gate" and b.done for b in g.buildings.values()):
        step(g)
        assert g.t < 120
    b = next(b for b in g.buildings.values() if b.kind == "gate")
    ver, n = g.town_ver, len(g.static("h0")["plan"][2])
    wood = g.res["wood"]
    assert tear(g, b, "h1") == []
    assert g.town_ver == ver  # not before it is down
    while b.bid in g.buildings:
        step(g)
    g._side_sees_buildings(H)  # the worker sees the gap
    at = ident(g, b)
    assert at in g.town_out and g.town_ver == ver + 1 and len(g.static("h1")["plan"][2]) == n - 1
    assert g.res["wood"] <= wood + 12
    step(g, 20 * 60)
    assert at not in {ident(g, x) for x in g.buildings.values()}
    g.switch_plan(FIRE)
    g.switch_plan(STONE)
    clock(g, 60)
    g._plan_last = g._mend_last = g._plan_calc_t = -1e9
    while at not in {ident(g, x) for x in g.buildings.values()} and g.t < 200:
        step(g)
    assert at in {ident(g, x) for x in g.buildings.values()}


def test_any_person_cancels_a_plan_site_for_its_price_and_it_stays_out():
    g = town(STONE, humans=2)
    v = workers(g)[0]
    order(g, [v])
    was = dict(g.res)
    tick(g, 1)
    b = g.buildings[v.job[1]]
    act(g, "h1", {"t": "cancel", "b": b.bid})
    assert b.bid not in g.buildings and g.res == was and ident(g, b) in g.town_out
    step(g, 60)
    assert v.job[0] == "plan" and ident(g, g.buildings[v.job[1]]) != ident(g, b)


def test_another_persons_own_work_off_the_plan_stays_theirs():
    g = town(STONE, humans=2)
    hero = g.units[g.by_pid["h0"]]
    x, y = next((hero.x + dx, hero.y + dy) for dx in range(-20, 20, 2) for dy in range(-20, 20, 2)
                if g.can_place("wall", hero.x + dx, hero.y + dy, hero=hero) is None)
    b = g.place_building("wall", x, y, hero=hero, owner="h0", pay=True)
    if g.plan_piece(b):
        pytest.skip("on the line")
    act(g, "h1", {"t": "cancel", "b": b.bid})
    assert b.bid in g.buildings
    g._complete(b)
    assert tear(g, b, "h1") == ["not_yours"]


def test_a_person_removes_a_bots_work_and_no_bot_puts_it_back_a_bot_removes_nothing():
    """27b: that very piece stays out, not its kind: the other tower and the other walls still go up."""
    g = game(humans=1, bots=1, vampires=1, skill="hard")
    decide(g, STONE)
    clock(g, 60)
    g.res.update(RICH)
    bot = next(p for p in g.bots if g._side_of(p) == H)
    wall, tower, other = [next(p for p in pieces(g) if p[0] == "wall"), *[p for p in pieces(g) if p[0] == "tower"][:2]]
    b, t = put(g, wall, owner=bot), put(g, tower, done=False, owner=bot)
    assert g.tear_refusal("h0", b) is None and g.tear_refusal(bot, next(iter(g.storehouses()))) is not None
    g.plan_tears.add(b.bid)
    g._person_removed(b)
    g.destroy_building(b.bid)
    see(g)
    g._side_sees_buildings(H, force=True)
    act(g, "h0", {"t": "cancel", "b": t.bid})
    assert t.bid not in g.buildings and g.town_out == {P.ident(wall), P.ident(tower)}
    left = {it[1:4] for it in g.bot_items()}
    assert (wall[0], *P.spot(g, wall)) not in left and (tower[0], *P.spot(g, tower)) not in left
    assert (other[0], *P.spot(g, other)) in left and len(left) == len([p for p in pieces(g) if p[0] != "forge"]) - 2
    g.switch_plan(FIRE)
    assert (wall[0], *P.spot(g, wall)) in {it[1:4] for it in g.bot_items()}  # a new choice puts it back
    mine = put(g, missing(g)[2], done=False, owner="h0")
    assert not g.cancel_site(bot, mine.bid) and mine.bid in g.buildings


@pytest.mark.parametrize("who", ["hero", "posted"])
def test_someone_who_wont_step_off_never_stops_the_plan(who):
    """The builder takes the next piece it can build, and comes back once the spot is free."""
    g = town(FIRE, humans=2)
    first = missing(g)[0]
    x, y = P.spot(g, first)
    if who == "hero":
        u = g.units[g.by_pid["h1"]]  # an idle person's
    else:
        u = workers(g)[3]
        u.job = ("hold", x, y)
        g.give_by_hand("h1", u)
    u.x, u.y = x, y
    v = workers(g)[0]
    order(g, [v])
    for _ in range(100 * g.TICK):
        g.step(DT)
        if sum(b.done and b.owner == "h0" for b in g.buildings.values()) >= 2:
            break
    stood = {ident(g, b) for b in g.buildings.values()}
    assert sum(b.done and b.owner == "h0" for b in g.buildings.values()) >= 2 and P.ident(first) not in stood
    assert math.hypot(u.x - x, u.y - y) < 0.6 and v.plan and P.ident(first) not in g.town_out
    if who == "posted":
        u.job = ("hold", *clear_spot(g))
    u.x, u.y = clear_spot(g)
    for _ in range(60 * g.TICK):
        g.step(DT)
        if P.ident(first) in {ident(g, b) for b in g.buildings.values()}:
            break
    assert P.ident(first) in {ident(g, b) for b in g.buildings.values()}


def test_more_people_on_the_next_spots_than_a_pass_looks_at():
    """Twelve posted villagers in a row on the next twelve spots: the builder goes on behind them."""
    g = town(FIRE, vampires=4, humans=4)
    todo = missing(g)
    crew = workers(g)[:13]
    assert len(crew) == 13 > B.LOOK_MAX + 1
    for u, p in zip(crew[1:], todo):
        u.x, u.y = P.spot(g, p)
        u.job = ("hold", u.x, u.y)
        g.give_by_hand("h1", u)
    v = crew[0]
    order(g, [v])
    tick(g, 80)
    assert v.job[0] == "plan" and v.job[1] and ident(g, g.buildings[v.job[1]]) == P.ident(todo[12])


def test_a_wall_that_breaks_is_built_again_when_they_know():
    g = town(FIRE)
    stand_all(g)
    b = next(b for b in g.buildings.values() if b.kind == "gate")
    v = workers(g)[0]
    v.job = ("hold", v.x, v.y)
    order(g, [v])
    tick(g, 30)
    calcs = g.plan_calcs
    g.destroy_building(b.bid)
    tick(g, 100)
    assert v.job[0] == "hold" and g.plan_calcs == calcs  # nobody saw it
    del g.hrows[b.bid]
    g.hknown_ver += 1
    tick(g, 12)
    assert v.job[0] == "plan" and ident(g, g.buildings[v.job[1]]) == ident(g, b)


# ------------------------------------------------------------------------------------------------ R15 recomputes, R21 cost
def test_ten_builders_and_no_change_no_recompute():
    g = town(STONE, humans=3, vampires=3)
    order(g, workers(g)[:10])
    tick(g, 60)
    was = g.plan_calcs
    tick(g, 100)
    assert g.plan_calcs == was
    g = town(FIRE, humans=3, vampires=3)  # and with the town done
    stand_all(g)
    vs = workers(g)[:10]
    for v in vs:
        v.job = ("hold", v.x, v.y)
    order(g, vs)
    tick(g, 60)
    was = g.plan_calcs
    tick(g, 100)
    assert g.plan_calcs == was and all(v.job[0] == "hold" for v in vs)


def test_too_dear_it_is_looked_at_once_a_second_and_never_with_nobody_on_the_order():
    g = town(STONE, wood=0, stone=0)
    v = workers(g)[0]
    v.job = ("hold", v.x, v.y)
    tick(g, 100)
    assert g.plan_calcs == 0
    order(g, [v])
    tick(g, 200)
    assert 9 <= g.plan_calcs <= 12
    order(g, [v], c="free")
    was = g.plan_calcs
    tick(g, 100)
    assert g.plan_calcs == was


def busy():
    """`max_load` in a player's village: ten builders and a plan with everything missing, 40 damaged buildings."""
    from arcade.tests.test_fang_repair import mend_load
    g, vs = mend_load()
    g.bots -= {p for p in g.by_pid if g._side_of(p) == H}
    clock(g, 100)
    g.town_round = None
    g.switch_plan(STONE)
    for v in vs[12:22]:
        g._mend_clear(v)
        v.carry = v.target = None
        v.job = ("hold", v.x, v.y)
    g.order_plan("h0", vs[12:22])
    return g, vs[12:22]


def test_the_orders_part_of_a_tick_is_within_its_share():
    def run():
        g, vs = busy()
        g.res.update(wood=9999, stone=0)  # there is always one it can't pay
        out = []
        for n in range(1, 101):
            g.t += DT
            g.tick_no += 1
            if n % 25 == 0:  # somebody finished
                vs[0].job = ("plan", 0)
                g._plan_due = True
            g._mend_due, g._mend_done_rev = False, g.mend_rev
            t0 = time.thread_time()
            g._plan_tick()
            g._town_tick()
            out.append(1000 * (time.thread_time() - t0))
        return out
    ticks = tickwise_min(run)
    print(f"\nbuilding the plan a tick: mean {statistics.mean(ticks):.4f} ms, max {max(ticks):.3f} ms (share 0.03)")
    assert statistics.mean(ticks) <= 0.03 * perf_scale()


@pytest.mark.parametrize("plan", [STONE, FIRE, WATCH])
def test_a_recompute_is_within_1_ms(plan):
    def run(free):
        g, _ = busy()
        g.switch_plan(plan)
        out = []
        for _ in range(10):
            t0 = time.thread_time()
            g._plan_calc(free)
            out.append(1000 * (time.thread_time() - t0))
        return out
    def half():
        g = town(plan, humans=6, vampires=6)
        for p in missing(g)[::2]:
            put(g, p)
        order(g, workers(g)[:10])
        out = []
        for _ in range(10):
            t0 = time.thread_time()
            g._plan_calc(1)
            out.append(1000 * (time.thread_time() - t0))
        return out
    ms, most = tickwise_min(half), tickwise_min(lambda: run(B.LOOK_MAX))
    print(f"\nthe next pieces of plan {plan}: {statistics.mean(ms):.3f} ms half built (0.3), {max(most):.3f} ms with 200 buildings in the way (1)")
    assert statistics.mean(ms) <= 0.3 * perf_scale() and max(most) <= 1.0 * perf_scale()


def test_the_walking_distances_are_there_when_the_server_starts():
    """TP-R12: no match pays for them. In a fresh process, right after the import."""
    code = ("from arcade.games import fang, fang_town as T, fang_maps as M\n"
            "assert list(T._WALKS) == [fang.MAP_HASH]\n"
            "M.build_nav, T._spread = None, None\n"
            "assert T.fits(T.walks(M.MAPS[M.DEFAULT_MAP], fang.MAP_HASH)) == [0, 1, 2]")
    subprocess.run([sys.executable, "-c", code], check=True)


def test_the_offer_is_worked_out_within_5_ms():
    g = game()

    def run():
        t0 = time.thread_time()
        g._town_check()
        return [1000 * (time.thread_time() - t0)]
    assert tickwise_min(run)[0] <= 5.0 * perf_scale()


# ------------------------------------------------------------------------------------------------ R7 view, R8 leaks
def test_the_view_tells_who_has_the_order_on_a_change_and_every_4_seconds():
    g = town(humans=2)
    vs = workers(g)[:3]

    def look(n):
        out = []
        for _ in range(n):
            tick(g)
            if g.tick_no % 2 == 0:
                v = g.view("h1").get("pb")
                if v is not None:
                    out.append((g.tick_no, v))
        return out
    g.town_plan, plan = -1, g.town_plan
    assert look(100) == []  # no plan yet: nothing
    g.town_plan = plan
    assert [v for _, v in look(160)] == [[], []]  # nobody has it: every 4 s all the same, so a client never keeps an old list
    order(g, vs)
    first = look(8)
    assert first and all(v == sorted(u.uid for u in vs) for _, v in first)
    seen = look(160)
    assert len(seen) == 2 and seen[1][0] - seen[0][0] == 80
    order(g, vs, c="free")
    assert look(8)[-1][1] == [] and [v for _, v in look(160)] == [[], []]


def calm(g):
    decide(g, STONE)
    ready(g, t=100.0)
    g.res.update(RICH)
    for u in g.units.values():
        if u.side == H:
            u.job, u.carry, u.post = None, None, None
            if u.sk is not None:
                u.x, u.y = g.m["village"]["x"], g.m["village"]["y"]
    g._goto = lambda *a, **k: False
    g.fx = []


def ordered(g):
    calm(g)
    vs = workers(g)[:3]
    g.order_plan("h0", vs)


def short(g):
    calm(g)
    for p in missing(g):
        put(g, p)
    b = next(b for b in g.buildings.values() if b.kind == "bell")
    g.destroy_building(b.bid)
    del g.hrows[b.bid]
    g.res.update(wood=0, stone=0)
    g.order_plan("h0", workers(g)[:3])


def not_short(g):
    short(g)
    for v in workers(g):
        g._mend_clear(v)
    g.planners = set()


def out_marked(g):
    calm(g)
    b = g.place_building("bell", *P.spot(g, next(p for p in missing(g) if p[0] == "bell")), owner="h1", done=False)
    act(g, "h0", {"t": "cancel", "b": b.bid})


def out_plain(g):
    calm(g)
    p = next(p for p in missing(g) if p[0] == "bell")
    b = g.place_building("bell", *P.spot(g, p), owner="h1", done=False)
    act(g, "h1", {"t": "cancel", "b": b.bid})
    g.town_out = set()


@pytest.mark.parametrize("a,b", [(short, not_short), (out_marked, out_plain)], ids=["order and its wait", "taken out"])
def test_no_vampire_or_watcher_learns_of_the_order(a, b):
    x, y = assert_vampire_blind(a, b, humans=2, ticks=100)
    assert x.planners != y.planners or x.town_out != y.town_out


def test_builders_out_of_sight_show_in_nothing_a_vampire_gets():
    x, y = assert_vampire_blind(ordered, lambda g: (calm(g), g.order_mend("h0", workers(g)[:3])), humans=2, ticks=0)
    assert x.planners and not y.planners
    assert "pb" not in x.view("v0") and "pb" not in x.view(WATCHER) and "pb" in x.view("h1")


def test_the_waiting_line_goes_to_who_gave_the_order_alone():
    g = game(humans=2, vampires=1)
    short(g)
    g._plan_last = g._mend_last = -1e9
    tick(g, 12)
    es = [e for e in g.fx if e["k"] == "noorder"]
    assert len(es) == 2 and {e["c"] for e in es} == {"plan_wood", "plan_stone"}
    for e in es:
        assert [p for p in ("h0", "h1", "v0", WATCHER) if g.fx_visible(p, e)] == ["h0"]


def test_the_vampires_side_reads_nothing_of_the_order():
    import inspect
    from arcade.games import fang_creatures, fang_sabotage, fang_sunrules, fang_vampire, fang_visit
    for m in (fang_vampire, fang_sabotage, fang_sunrules, fang_creatures, fang_visit):
        assert not re.search(r"plan_todo|planners|plan_sites|plan_tears|fang_build|\.plan\b", inspect.getsource(m)), m.__name__


def unseen(gone):
    """Everything of the plan stands but the bell; a wall that no human sees now is gone, or not. One has the order."""
    def go(g):
        decide(g, FIRE)
        ready(g, t=100.0)
        g.res.update(wood=0, stone=0)
        for p in missing(g):
            if p[0] != "bell":
                put(g, p)
        wall = [b for b in g.buildings.values() if b.kind == "wall"][5]
        for u in g.units.values():
            if u.side == H:
                u.x, u.y, u.job, u.carry, u.post = g.play[0] + 5, g.play[1] + 5, None, None, None
        g._goto = lambda *a, **k: False
        if gone:
            g.destroy_building(wall.bid)
        g.order_plan("h0", workers(g)[:3])
        clock(g, FALL - 100)
        g.hit = wall
        g.fx = []
    return go


def test_a_plan_wall_broken_unseen_changes_neither_view_nor_next_piece_nor_count():
    a, b = assert_human_blind(unseen(False), unseen(True), ticks=60)
    assert a.hit.bid in a.buildings and b.hit.bid not in b.buildings and b.hit.bid in b.hrows
    assert a.plan_todo == b.plan_todo and a.plan_dear == b.plan_dear == ("wood", "stone") and a.plan_calcs == b.plan_calcs > 0
    assert len(missing(a)) == len(missing(b)) == 1
    assert json.dumps(a.static("h0")["plan"]) == json.dumps(b.static("h0")["plan"])
    b.res.update(RICH)
    b._plan_calc()
    assert [w for w, _ in b.plan_todo] == ["new"] and b.plan_todo[0][1][0] == "bell"


def test_the_open_ends_come_from_what_the_humans_remember():
    """The last wall before an open end breaks unseen: the ends stay where they are, for the builder and on the wire."""
    def go(gone):
        def f(g):
            decide(g, STONE)
            ready(g, t=100.0)
            g.res.update(RICH)
            line = g.town_lays[STONE]["line"]
            stand = [put(g, p) for p in line[:9]]
            for u in g.units.values():
                if u.side == H:
                    u.x, u.y, u.job, u.carry, u.post = g.play[0] + 5, g.play[1] + 5, None, None, None
            g.order_plan("h0", workers(g)[:2])
            if gone:
                g.destroy_building(stand[8].bid)
            g.hit, g.fx = stand[8], []
        return f
    a, b = assert_human_blind(go(False), go(True), ticks=60)
    assert a.hit.bid in a.buildings and b.hit.bid not in b.buildings and b.hit.bid in b.hrows
    assert a.plan_todo == b.plan_todo and [v.job for v in workers(a)[:2]] == [v.job for v in workers(b)[:2]]
    at = {ident(a, a.buildings[v.job[1]]) for v in workers(a)[:2]}
    line = a.town_lays[STONE]["line"]
    assert at == {P.ident(line[9]), P.ident(line[-1])}


def test_a_proposal_while_they_build():
    g = town(STONE, humans=1)
    vs = workers(g)[:3]
    order(g, vs)
    step(g, 60)
    jobs = [v.job for v in vs]
    ready(g)
    act(g, "h0", propose(FIRE))
    assert g.town_plan == FIRE and [v.job for v in vs] == jobs and all(v.plan for v in vs)
    assert math.isfinite(g.town_ended)


# ------------------------------------------------------------------------------------------------ the cto's review of 26 to 27b
def far_mason(gone, n=1, stone=None):
    """The line stands in wood and nobody sees wall g.hit, which is gone or not; `n` masons are on their way, the first to it."""
    def go(g):
        decide(g, STONE)
        ready(g, t=100.0)
        g.res.update(RICH)
        for p in missing(g):
            put(g, p)
        g.hit = max((b for b in g.buildings.values() if b.kind == "wall"), key=lambda b: (b.cx - g.play[0]) + (b.cy - g.play[1]))
        for u in g.units.values():
            if u.side == H:
                u.x, u.y, u.job, u.carry, u.post = g.play[0] + 5, g.play[1] + 5, None, None, None
        clock(g, FALL - 100)
        vs = workers(g)
        for v in vs:
            v.job = ("hold", v.x, v.y)
        g._plan_calc()
        g.order_plan("h0", vs[:n])
        g._plan_send(vs[0], g.hit.bid, True)
        if stone is not None:
            g.res["stone"] = g.plan_reserve()[1] + stone
        if gone:
            g.destroy_building(g.hit.bid)
        g.fx = []
    return go


def test_a_mason_walks_to_a_wall_gone_unseen_as_if_it_stood():
    a, b = assert_human_blind(far_mason(False), far_mason(True), ticks=80)
    assert a.hit.bid in a.buildings and b.hit.bid not in b.buildings and b.hit.bid in b.hrows and b.lost_known(b.hit.bid) is b.hit
    va, vb = workers(a)[0], workers(b)[0]
    assert va.job == vb.job == ("plan", a.hit.bid, 1) and va.dest == vb.dest and math.dist(va.dest, a.hit.door) < 3
    assert math.dist((va.x, va.y), (a.play[0] + 5, a.play[1] + 5)) > 5
    for _ in range(4000):  # they get there, see the gap and forget the wall
        b.step(DT)
        if b.hit.bid not in b.hrows:
            break
    assert b.hit.bid not in b.hrows and b.lost_builds == {}


@pytest.mark.parametrize("stone,second", [(15 + 15, True), (15 + 14, False)])
def test_the_stone_for_a_wall_gone_unseen_stays_promised(stone, second):
    jobs = []
    for gone in (False, True):
        g = game()
        far_mason(gone, n=1, stone=stone)(g)
        v = workers(g)[1]
        g.order_plan("h0", [v])
        g.plan_todo = [("up", next(b.bid for b in g.buildings.values() if b.kind == "wall" and b is not g.hit))]
        g._plan_give([v])
        jobs.append(v.job[0] == "plan" and len(v.job) == 3)
    assert jobs == [second, second]


def test_a_second_mason_gets_a_wall_of_its_own_within_a_second():
    g = town(STONE)
    stand_all(g)
    a, b = workers(g)[:2]
    order(g, [a])
    step(g, 10)
    assert a.job[0] == "plan" and len(a.job) == 3
    order(g, [b])
    step(g, 20)
    assert a.job[0] == b.job[0] == "plan" and len(a.job) == len(b.job) == 3 and a.job[1] != b.job[1]


def far_order(gone, c, whose="h0", kind="wall"):
    """A building nobody sees, hurt when last seen, is gone or not; then a person orders `c` on it."""
    def go(g):
        g.res.update(RICH)
        if kind == "storehouse":  # besides the map's own
            g.storehouses()[0].owner = whose
        g.hit = b = build(g, kind, hp=0.5)
        b.owner = whose
        see(g, b)
        for u in g.units.values():
            if u.side == H:
                u.x, u.y, u.job, u.carry, u.post = g.play[0] + 5, g.play[1] + 5, None, None, None
        clock(g, 100.0)
        v = workers(g)[0]
        if gone:
            g.destroy_building(b.bid)
        g._follow_t, g.fx = {}, []
        g.command("h0", sent({"t": "cmd", "v": [x.uid for x in workers(g)[:3]], "c": c, "tgt": {"id": b.bid}}))
        g.said, g.did = said(g), v.job
    return go


@pytest.mark.parametrize("c,whose,kind,code", [
    ("teardown", "h0", "wall", None), ("teardown", "h1", "wall", "not_yours"), ("teardown", "h0", "storehouse", None),
    ("repair", "h0", "wall", None)])
def test_an_order_on_a_building_gone_unseen_is_answered_as_if_it_stood(c, whose, kind, code):
    a, b = assert_human_blind(far_order(False, c, whose, kind), far_order(True, c, whose, kind), ticks=80)
    assert a.hit.bid in a.buildings and b.hit.bid not in b.buildings
    assert a.said == b.said == ([] if code is None else [code]) and a.did == b.did
    if code is None and c == "teardown":
        assert a.did == ("teardown", a.hit.bid)
        v = workers(b)[0]
        for _ in range(4000):  # they see the gap: the job is over, nothing is paid
            res = dict(b.res)
            b.step(DT)
            if v.job[0] != "teardown":
                break
        assert v.job[0] == "hold" and b.res["wood"] <= res["wood"] and b.lost_builds == {}


def test_an_order_on_a_building_known_to_be_gone_is_refused():
    g = game()
    far_order(True, "guard")(g)
    del g.hrows[g.hit.bid]
    g.fx, g._follow_t = [], {}
    g.command("h0", sent({"t": "cmd", "v": [workers(g)[0].uid], "c": "teardown", "tgt": {"id": g.hit.bid}}))
    assert said(g) == ["no_building"]


# -------------------------------------------------------------------------- a building and a follower of one number (cto, 2026-12-26)
def far_follower(g):
    """A follower nobody sees, whose number no building has; the others stand still together, away from it."""
    v = next(v for v in reversed(workers(g)) if v.uid not in g.buildings)
    g._take(g.units[g.by_pid["h0"]], v)
    for u in g.units.values():
        if u.side == H:
            u.x, u.y, u.job, u.carry, u.post = g.play[0] + 5, g.play[1] + 5, None, None, None
    v.x, v.y = g.play[2] - 5, g.play[3] - 5
    return v


def same_number(g, v, kind="wall"):
    """A finished building of h0's with v's number, seen once."""
    at = {u.uid: (u.x, u.y) for u in g.units.values()}
    g._new_bid = lambda: v.uid
    b = build(g, kind)
    del g._new_bid
    b.owner = "h0"
    for u in g.units.values():
        u.x, u.y = at[u.uid]
    assert b.bid == v.uid
    return b


@pytest.mark.parametrize("first", ["building", "follower"])
@pytest.mark.parametrize("job", ["teardown", "plan"])
def test_a_follower_falls_with_the_number_of_a_building_gone_unseen(first, job):
    g = town(STONE)
    g.res.update(RICH)
    v = far_follower(g)
    b = same_number(g, v)
    w = next(u for u in workers(g) if u is not v)
    hero = g.units[g.by_pid["h0"]]
    if job == "teardown":
        w.job = ("teardown", b.bid)
    else:
        g.order_plan("h0", [w])
        g._plan_send(w, b.bid, True)
    for do in ((lambda: g.destroy_building(b.bid), lambda: g.kill(v.uid)) if first == "building" else
               (lambda: g.kill(v.uid), lambda: g.destroy_building(b.bid))):
        do()
        assert g.lost_count(hero) == (0 if v.alive else 1)
    assert g.lost_known(b.bid) is b and g.fallen_followers(hero)[0].uid == v.uid and v.uid not in g.dead_known
    assert g.believed(v.uid) is not None  # its hero doesn't know yet
    for _ in range(200):
        g.step(DT)
    assert w.alive and (g.lost_known(b.bid) is b or b.bid not in g.hrows) and g.fallen_followers(hero)[0].uid == v.uid
    assert g.lost_count(hero) == 1 and g.believed(v.uid) is not None
    g._tell("h0", {("missing", v.uid): g.t})
    assert g.lost_count(hero) == 0 and g.believed(v.uid) is None


def test_a_storehouse_is_torn_down_after_a_follower_fell():
    g = town(STONE)
    v = far_follower(g)
    g.kill(v.uid)
    b = same_number(g, v, "storehouse")
    assert g.tear_refusal("h0", b) is None  # the village has its own besides
    own = next(x for x in g.storehouses() if x is not b)
    see(g, own)
    g.destroy_building(own.bid)  # unseen: as far as they know it stands
    assert g.tear_refusal("h0", b) is None
    del g.hrows[own.bid]
    assert g.tear_refusal("h0", b).code == "last_storehouse"


def test_no_two_modules_keep_different_things_under_one_name():
    """Every Fang module's `_..._init` sets its lists on the one match object: a name set by two is one list for two things
    (`lost`: buildings gone and followers fallen, which could end a match)."""
    import ast
    import inspect
    by = {}
    for c in fang.Game.__mro__:
        if c.__module__.split(".")[-1].startswith("fang") or c.__module__.endswith(".perception"):
            for name, fn in vars(c).items():
                if inspect.isfunction(fn) and name.endswith("_init") or name == "__init__":
                    for n in ast.walk(ast.parse(textwrap.dedent(inspect.getsource(fn)))):
                        if isinstance(n, ast.Attribute) and isinstance(n.ctx, ast.Store) and getattr(n.value, "id", "") == "self":
                            by.setdefault(n.attr, set()).add(c.__module__)
    assert len(by) > 100 and len(set().union(*by.values())) >= 14
    assert {k: sorted(v) for k, v in by.items() if len(v) > 1} == {}
