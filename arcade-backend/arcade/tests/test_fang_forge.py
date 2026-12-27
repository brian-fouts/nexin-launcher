"""Of Fire and Fang, the forge and the weapon rack (docs/arcade/of-fire-and-fang.md "Numbers (VS)" items 7 and 8,
docs/tech VS-R7, R8, R14 to R22; build plan step 18). Set-up states only, no matches."""
import json
import math
import os
import pathlib
import random
import statistics
import time

import pytest

from arcade.games import fang, fang_forge, fang_plans as P
from arcade.games import fang_skills as sk
from arcade.games import fang_village as fv
from arcade.tests.fang_leaks import WATCHER, assert_human_blind, assert_vampire_blind
from arcade.tests.test_fang_repair import (DT, FALL, H, V, alone, clock, game, order, said, see, step, workers)
from arcade.tests.timing import perf_scale, tickwise_min

FIXTURE = pathlib.Path(__file__).resolve().parents[3] / "arcade-frontend" / "src" / "games" / "fangForge.fixture.json"
SMITH = sk.BLACKSMITH
KINDS4 = list(fv.WEAPONS)


# ------------------------------------------------------------------------------------------------------- set-up
def spot(g, f=0, far=(6, 7, 8, 9, 10, 12)):
    """Open ground for a forge facing f near the village centre: (x, y) of its footprint's centre."""
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    keep, g.res = g.res, dict.fromkeys(g.res, 9999)
    try:
        for r in far:
            for k in range(24):
                x, y = vx + r * math.cos(k * math.pi / 12), vy + r * math.sin(k * math.pi / 12)
                if g.can_place("forge", x, y, f=f) is None:
                    x0, y0, x1, y1 = g.footprint("forge", x, y)
                    return (x0 + x1) / 2, (y0 + y1) / 2
    finally:
        g.res = keep
    raise AssertionError("no room for a forge")


def aside(g):
    """Nobody stands in the way: the soldiers and the heroes go north."""
    for u in g.units.values():
        if u.side == H and u.kind != fang.VILLAGER:
            u.x, u.y = g._walkable(g.m["village"]["x"] - 14, g.m["village"]["y"] - 14)
            u.job = ("hold", u.x, u.y) if u.kind == fang.SOLDIER else u.job


def forge(g, f=0, look=True, far=False):
    """Near the village centre, or `far`: more than 12 m from it, where it works at its plain pace (LS-R16)."""
    aside(g)
    b = g.place_building("forge", *(spot(g, f, (14, 15, 16, 18)) if far else spot(g, f)), f=f, done=True)
    if look:
        see(g, b)
    return b


def smith(g, b, v=None, pid="h0", there=True):
    """v works forge b by the player's act; `there`: it stands at the anvil already."""
    v = v or workers(g)[0]
    v.carry = None
    tell(g, [v], b.bid, pid)
    assert v.forge == b.bid
    if there:
        s = g.smithies[b.bid]
        v.x, v.y = s.x, s.y
    return v


def tell(g, vs, bid, pid="h0"):
    hero = g.units[g.by_pid[pid]]
    hero.x, hero.y = vs[0].x, vs[0].y
    g._follow_t = {}
    g.fx = []
    g.command(pid, {"t": "cmd", "v": [v.uid for v in vs], "c": "forge", "tgt": {"id": bid}})


def choose(g, w, pid="h0"):
    g._follow_t = {}
    g.fx = []
    g.command(pid, {"t": "forge", "w": w})


def still(g):
    """Nobody but the smith does anything, nobody learns."""
    g.credit = lambda *a: None
    for u in g.units.values():
        if u.side == H and u.pid is None and u.forge is None:
            u.job, u.carry = None, None


def until(g, cond, secs=60):
    for n in range(round(secs / DT)):
        if cond():
            return n * DT
        step(g)
    return None


def train(g, u, i, s):
    g.credit(u, i, (1e9 if s >= 1 else -sk.SKILL_T[i] * math.log(1.0 - s)) - u.sk_w[i])


# ------------------------------------------------------------------------------------------------ R14 the building
def test_the_forges_numbers():
    assert fv.KINDS[-1] == "forge" and fv.KINDS.index("forge") == 7  # last: an old client drops the row
    assert fv.COST["forge"] == {"wood": 25, "stone": 10} and fv.HP["forge"] == 400 and fv.BUILD_S["forge"] == 10.0
    assert fv.FOOT["forge"] == (2, 2) and fv.BOX["forge"] == (3.5, 3.5, 2.5)
    assert "forge" not in fv.LIGHT_R and "forge" not in fv.UPGRADE and "forge" not in fv.BURN
    from arcade.games.fang_sabotage import SABOTAGE_KINDS
    assert "forge" not in SABOTAGE_KINDS
    assert fv.FORGE_S == 15.0 and fv.FORGE_NEAR == (12.0, 1.25)
    for w, spec in fv.WEAPONS.items():
        assert fv.FORGE_COST[w] == {k: n * 0.4 for k, n in spec["cost"].items()}, w


def fixture():
    return {"kinds": list(fv.KINDS), "foot": list(fv.FOOT["forge"]), "box": list(fv.BOX["forge"]),
            "cost": fv.COST["forge"], "stand": [list(fv.forge_stand(0.0, 0.0, f)) for f in range(4)],
            "weapons": KINDS4, "make": fv.FORGE_COST, "make_s": fv.FORGE_S, "near": list(fv.FORGE_NEAR), "state": fv.FORGING, "skills": list(sk.SKILLS),
            "burn": fv.BURN}


def test_the_clients_copy_of_the_forge_is_the_servers():
    if os.environ.get("FANG_WRITE_FIXTURES") == "1":
        FIXTURE.write_text(json.dumps(fixture(), indent=1) + "\n")
    if not FIXTURE.parent.is_dir():
        pytest.skip("arcade-frontend not mounted")
    assert json.loads(FIXTURE.read_text()) == fixture(), "run FANG_WRITE_FIXTURES=1 pytest -k clients_copy"


def test_a_player_builds_one_for_its_price_and_it_gives_no_light():
    g = game()
    aside(g)
    x, y = spot(g, 1)
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = g._walkable(x - 8, y)
    lights, share, was = len(g.lights), g.lit_share(), dict(g.res)
    g.command("h0", {"t": "place", "k": "forge", "x": x, "y": y, "f": 1})
    b = next(b for b in g.buildings.values() if b.kind == "forge")
    assert (g.res["wood"], g.res["stone"]) == (was["wood"] - 25, was["stone"] - 10) and b.f == 1 and not b.done
    assert not g.rack_on and g.smithies == {}  # a site makes nothing
    v = workers(g)[0]
    g.credit = lambda *a: None
    v.job, v.carry, (v.x, v.y) = ("build", b.bid), None, b.door
    v.path = []
    for u in workers(g):
        if u is not v:
            u.job, u.carry = None, None
    secs = until(g, lambda: b.done, 14)
    assert secs == pytest.approx(10.0, abs=1.0)
    assert g.rack_on and list(g.smithies) == [b.bid] and b.hp == pytest.approx(400)
    assert len(g.lights) == lights and g.lit_share() == share and g.lamp_wood() == sum(
        fv.BURN[o.kind] for o in g.buildings.values() if o.kind in fv.BURN)


def test_it_shows_its_damage_as_any_building():
    g = game()
    b = forge(g)
    b.hp = 0.4 * b.max
    see(g, b)
    row = next(r for r in g.static("h0")["buildings"] if r[0] == b.bid)
    assert row[1] == 7 and row[7] == 3 and row[8] == 40 and len(row) == 13
    assert [bid for *_, bid in g.mend_list] == [b.bid]


# ------------------------------------------------------------------------------------------------ R15 the stand cell
def cell_of_stand(g, x, y, f):
    k = g.nav.cell_of(*fv.forge_stand(x, y, f)[:2])
    return k, *g.nav.center(k)


@pytest.mark.parametrize("f", range(4))
def test_the_stand_is_the_size_notes_right_outside_the_front(f):
    want = [(0.5, -2.2, 48), (2.2, 0.5, 138), (-0.5, 2.2, 228), (-2.2, -0.5, 318)][f]
    assert fv.forge_stand(100, 200, f) == pytest.approx((100 + want[0], 200 + want[1], want[2]))
    g = game()
    x, y = spot(g, f)
    x0, y0, x1, y1 = g.footprint("forge", x, y, f % 2 == 0)
    k, cx, cy = cell_of_stand(g, x, y, f)
    assert k not in g.nav._cells_in_rect(x0, y0, x1, y1) and math.hypot(cx - x, cy - y) == pytest.approx(math.sqrt(10))
    dx, dy = fv.DOOR_DIR[f]
    assert (cx - x) * dx + (cy - y) * dy == pytest.approx(3.0)  # on the front
    # the front cell on the anvil's side (size note 3; the stand moved to the anvil's other side within it, 2026-12-26)
    assert (cx - x, cy - y) == pytest.approx([(1, -3), (3, 1), (-1, 3), (-3, -1)][f])
    ax, ay = [(0.95, -1.7), (1.7, 0.95), (-0.95, 1.7), (-1.7, -0.95)][f]  # the anvil, which it faces
    assert math.degrees(math.atan2(ay - want[1], ax - want[0])) % 360 == pytest.approx(want[2], abs=0.1)


@pytest.mark.parametrize("what", ["rock", "wall", "ghost", "torch", "gate", "water", "edge", "stand"])
@pytest.mark.parametrize("f", range(4))
def test_no_forge_without_room_for_its_smith(f, what):
    g = game()
    g.res.update(wood=9999, stone=9999)
    aside(g)
    x, y = spot(g, f)
    k, cx, cy = cell_of_stand(g, x, y, f)
    assert g.can_place("forge", x, y, f=f) is None
    if what == "rock":
        g.nav.walk[k] = 0
    elif what == "gate":
        g.nav.gate[k] = 1
    elif what == "water":
        g.nav.water[k] = 1
    elif what == "edge":
        px0, py0, px1, py1 = g.play
        g.play = {0: (px0, cy, px1, py1), 1: (px0, py0, cx, py1), 2: (px0, py0, px1, cy), 3: (cx, py0, px1, py1)}[f]
        assert not g._smith_room(*g.footprint("forge", x, y, f % 2 == 0), f)
        assert g.can_place("forge", x, y, f=f).code == "bounds"  # the footprint's own margin says so first
        return
    elif what == "stand":
        real = g._smith_cell
        other = g.place_building("forge", *spot(g, 0, far=(14, 16, 18)), f=0, done=True)
        g._smith_cell = lambda ox, oy, of: k if (ox, oy) == (other.cx, other.cy) else real(ox, oy, of)
        assert g.can_place("forge", x, y, f=f).code == "forge_front"
        return
    else:
        out = fv.DOOR_DIR[f]
        kind = "torch" if what == "torch" else "wall"
        g.place_building(kind, cx + (0 if kind == "torch" else out[0]), cy + (0 if kind == "torch" else out[1]),
                         along_x=f % 2 == 1, done=what != "ghost")  # end on to the front: over that cell and the next
        assert not g._smith_room(*g.footprint("forge", x, y, f % 2 == 0), f)
    why = g.can_place("forge", x, y, f=f)
    assert why == "No room to work there: turn the forge" and why.code == "forge_front"
    others = [o for o in range(4) if g.can_place("forge", x, y, f=o) is None]
    assert others and f not in others  # turned, it fits


@pytest.mark.parametrize("kind", [k for k in fv.KINDS])
@pytest.mark.parametrize("done", [True, False], ids=["built", "site"])
def test_nothing_is_built_where_the_smith_stands(kind, done):
    g = game()
    g.res.update(wood=9999, stone=9999)
    aside(g)
    f = 2
    x, y = spot(g, f)
    b = g.place_building("forge", x, y, f=f, done=done)
    k, cx, cy = cell_of_stand(g, x, y, f)
    said_ = set()
    for of in range(4):
        w, d = fv.FOOT[kind] if of % 2 == 0 else fv.FOOT[kind][::-1]
        for dx in range(w):
            for dy in range(d):
                px, py = cx + w - 1 - 2 * dx, cy + d - 1 - 2 * dy
                x0, y0, x1, y1 = g.footprint(kind, px, py, of % 2 == 0)
                assert k in g.nav._cells_in_rect(x0, y0, x1, y1)
                why = g.can_place(kind, px, py, f=of)
                assert why is not None
                if not (x0 < b.x1 and b.x0 < x1 and y0 < b.y1 and b.y0 < y1):
                    said_.add(why.code)
    assert "forge_yard" in said_ and said_ <= {"forge_yard", "blocked", "torch"}  # (the ground beyond may be taken)
    assert fv.why_("forge_yard") == "The forge needs this spot: build elsewhere"
    g.destroy_building(b.bid)
    assert g.can_place("torch", cx, cy) is None or g.can_place("torch", cx, cy).code != "forge_yard"


def test_the_two_texts_fit_the_phones_message_column():
    assert all(len(fv.REFUSALS[c]) <= 42 for c in ("forge_front", "forge_yard", "no_forge"))  # 42: 62 of 174 px at 844x390, 31 of 84 upright
    assert all(len(fv.REFUSALS[c].format(what="stone")) <= 45 for c in ("forge_short", "forge_lamps"))


def test_somebody_hidden_on_the_stand_cell_is_no_answer():  # CL3
    g = game()
    g.res.update(wood=9999, stone=9999)
    aside(g)
    x, y = spot(g)
    _, cx, cy = cell_of_stand(g, x, y, 0)
    vamp = g.units[g.by_pid["v0"]]
    vamp.x, vamp.y = cx, cy
    g.seen[H] = set()
    assert g.can_place("forge", x, y, f=0) is None
    g.seen[H] = {vamp.uid}
    assert g.can_place("forge", x, y, f=0) is None


def test_the_client_places_it_with_its_facing():
    """The act's `f` reaches the rule: blocked in front, the same spot is refused at one facing and taken at another."""
    g = game()
    aside(g)
    x, y = spot(g)
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = g._walkable(x + 9, y)
    g.nav.walk[cell_of_stand(g, x, y, 0)[0]] = 0
    n = len(g.buildings)
    g.fx = []
    g.command("h0", {"t": "place", "k": "forge", "x": x, "y": y, "f": 0})
    assert [e["c"] for e in g.fx if e["k"] == "refused"] == ["forge_front"] and len(g.buildings) == n
    ok = next(f for f in (1, 2, 3) if g.can_place("forge", x, y, f=f) is None)
    g.command("h0", {"t": "place", "k": "forge", "x": x, "y": y, "f": ok})
    assert len(g.buildings) == n + 1


# ------------------------------------------------------------------------------------------- R17 the job, R18 the work
@pytest.mark.parametrize("f", range(4))
def test_the_smith_walks_to_its_one_spot_and_works_facing_the_anvil(f):
    g = game()
    b = forge(g, f)
    v = smith(g, b, there=False)
    still(g)
    v.x, v.y = g._walkable(b.cx - 9, b.cy - 6)
    v.job = ("hold", v.x, v.y)
    assert until(g, lambda: v.state == fv.FORGING, 25) is not None
    x, y, a = fv.forge_stand(b.cx, b.cy, f)
    assert math.hypot(v.x - x, v.y - y) <= fang_forge.STAND_M and v.a == a and v.job == ("forge", b.bid)
    assert g.smithies[b.bid].begun[0] == "bow"


@pytest.mark.parametrize("w,cost", [("bow", (8, 0)), ("sword", (4, 2)), ("axe", (4, 2)), ("pike", (8, 0))])
@pytest.mark.parametrize("far,takes", [(True, 15.0), (False, 12.0)])
def test_a_weapon_takes_15_s_near_the_centre_12_and_its_material_is_paid_when_begun(w, cost, far, takes):
    g = game()
    b = forge(g, far=far)
    choose(g, w)
    g.res.update(wood=500, stone=500)
    v = smith(g, b)
    still(g)
    s = g.smithies[b.bid]
    until(g, lambda: s.begun is not None, 3)
    assert s.begun[0] == w and (500 - g.res["wood"], 500 - g.res["stone"]) == cost
    secs = until(g, lambda: g.rack[w] == 1, 20)
    assert secs == pytest.approx(takes, abs=0.2)
    assert (500 - g.res["wood"], 500 - g.res["stone"]) == cost and v.job == ("forge", b.bid)  # paid once; on to the next


@pytest.mark.parametrize("s,hungry,secs", [(0.0, 0, 15.0), (0.3, 0, 11.5), (1.0, 0, 7.5), (0.0, 1, 20.0)])
@pytest.mark.parametrize("far", [True, False])
def test_a_better_smith_is_faster_a_hungry_one_slower(s, hungry, secs, far):
    g = game()
    b = forge(g, far=far)
    v = smith(g, b)
    train(g, v, SMITH, s)
    still(g)
    v.hungry = hungry
    until(g, lambda: g.smithies[b.bid].begun is not None, 3)
    assert until(g, lambda: g.rack["bow"] == 1, 25) == pytest.approx(secs if far else secs / 1.25, abs=0.2)  # near the centre at full skill: 6 s


def test_the_bonus_reaches_to_12_m_from_the_centre_to_the_forges_middle():
    centre = {"x": 80.0, "y": 70.0}

    def pace(d, a=0.0):
        x, y = centre["x"] + d * math.cos(a), centre["y"] + d * math.sin(a)
        return fang_forge.Smithy(fv.Building(1, "forge", x - 2, y - 2, x + 2, y + 2), centre).pace
    for a in (0.0, 1.0, 2.5, 4.0):
        assert (pace(0.0, a), pace(11.0, a), pace(12.0, a), pace(12.1, a), pace(30.0, a)) == (1.25, 1.25, 1.25, 1.0, 1.0)


@pytest.mark.parametrize("n", [1, 3, 6])
def test_every_plans_forge_gets_the_bonus(n):
    g = game(humans=n, vampires=n)
    vs = g.m["village"]
    for plan in P.PLAN_IDS:
        for p in P.layout(plan, g.s0, g.tower_count())["pieces"]:
            if p[0] == "forge":
                x, y = P.spot(g, p)
                assert math.hypot(x - vs["x"], y - vs["y"]) <= 12.0, plan


@pytest.mark.parametrize("far", [True, False])
def test_forging_trains_the_blacksmith_by_the_progress_made_and_nothing_else(far):
    """Near the centre too a weapon teaches its whole 15 s ("Numbers (LS)" item 3): the same title after the same two."""
    g = game()
    b = forge(g, far=far)
    v = smith(g, b)
    for u in workers(g):
        if u is not v:
            u.job, u.carry = None, None
    calls, real = [], g.credit
    g.credit = lambda u, i, w: (calls.append((u.uid, i, w)), real(u, i, w))
    until(g, lambda: g.rack["bow"] == 2, 40)
    v.job = None
    step(g)
    assert {(uid, i) for uid, i, _ in calls} == {(v.uid, SMITH)}
    assert sum(w for *_, w in calls) == pytest.approx(30.0, abs=0.1)
    assert sk.shown(v.sk[SMITH]) >= 30 and v.title == SMITH + 1  # two weapons: a title
    assert sk.shown(v.sk[SMITH]) == 39 and len(calls) <= 33  # once a second


def test_work_at_two_trades_is_credited_to_each():
    g = game()
    v = workers(g)[0]
    g.worked(v, 0.4)
    g.worked(v, 0.6, SMITH)
    g._settle(v)
    assert v.sk_w[sk.CARPENTER] == pytest.approx(0.4) and v.sk_w[SMITH] == pytest.approx(0.6)


@pytest.mark.parametrize("s0,cap", [(8, 2), (16, 2), (24, 2), (25, 3), (32, 3), (48, 4)])
def test_2_2_4_ready_of_the_chosen_kind(s0, cap):
    g = game()
    g.s0 = s0
    assert g.forge_cap() == cap


def test_a_full_rack_sends_the_smith_to_its_old_job_and_an_empty_place_calls_it_back():
    g = game()
    b = forge(g)
    g.res.update(wood=500, stone=500)
    v = workers(g)[0]
    wood = next(n for n in g.nodes if n["kind"] == "wood")
    v.job, v.carry = ("gather", wood["i"]), None
    smith(g, b, v)
    for u in workers(g):
        if u is not v:
            u.job, u.carry = None, None
    assert until(g, lambda: g.rack["bow"] == 2 and v.job[0] != "forge", 40) is not None
    assert v.job == ("gather", wood["i"]) and v.forge == b.bid and v.by_hand and g.smithies[b.bid].begun is None
    spent = g.res["wood"]
    for _ in range(round(30 / DT)):
        step(g)
        assert v.job[0] == "gather"
    assert g.rack == {"bow": 2, "sword": 0, "axe": 0, "pike": 0} and g.res["wood"] >= spent
    v.carry = None
    assert g.rack_take("bow")
    assert until(g, lambda: v.job[0] == "forge", 30) is not None


def test_short_stock_sends_it_home_and_wood_that_trickles_in_never_makes_it_flap():
    g = game()
    b = forge(g)
    v = smith(g, b)
    still(g)
    v.job = ("hold", v.x, v.y + 3)
    g.res["wood"] = g.lamp_wood() + 7
    moves, was = 0, v.job[0]
    for n in range(round(60 / DT)):
        if n % 100 == 0:
            g.res["wood"] = g.lamp_wood() + 7 + (n // 100) % 2  # 7, 8, 7, ... : one weapon at a time
        step(g)
        moves += v.job[0] != was
        was = v.job[0]
    assert moves <= 2 * 60 / fang_forge.AGAIN_S and g.res["wood"] >= g.lamp_wood()


def test_tonights_lamp_wood_is_never_forged():
    g = game()
    b = forge(g)
    v = smith(g, b)
    still(g)
    assert g.lamp_wood() > 8
    g.res["wood"] = g.lamp_wood() + 7
    for _ in range(100):
        step(g)
    assert g.smithies[b.bid].begun is None and (v.job is None or v.job[0] != "forge")
    g.res["wood"] = g.lamp_wood() + 8
    assert until(g, lambda: g.smithies[b.bid].begun is not None, 15) is not None
    assert g.res["wood"] == g.lamp_wood()


def waits(g, pid="h0"):
    """The forge's lines to `pid` so far, each with the reason in it."""
    return [e["why"] for e in g.fx if e["k"] == "noorder" and e.get("to") == pid and e["c"].startswith("forge_")]


def idle_day(g, secs=25):
    """The day goes on for `secs`; every event is kept, and no wage or load changes the stores."""
    kept, keep = [], dict(g.res)
    for _ in range(round(secs / DT)):
        g.fx = []
        g.res.update(keep)
        step(g)
        kept += g.fx
    g.fx = kept
    return kept


@pytest.mark.parametrize("w,wood,stone,line", [
    ("bow", 0, 99, "The forge waits: not enough wood"),
    ("axe", 400, 1, "The forge waits: not enough stone"),
    ("bow", None, 99, "The forge waits: wood kept for the lights")])
def test_a_smith_that_may_not_forge_says_why_once_a_day_to_who_ordered_it(w, wood, stone, line):
    g = game()
    b = forge(g)
    choose(g, w)
    smith(g, b)
    still(g)
    g.res.update(wood=g.lamp_wood() + 7 if wood is None else wood, stone=stone)
    fx = idle_day(g)  # past two more looks after AGAIN_S
    assert waits(g) == [line] and len(line) <= 45
    e = next(e for e in fx if e.get("why") == line)
    assert e["to"] == "h0" and not g.fx_visible("v0", e)
    assert not [x for x in fx if x.get("why") == line and x.get("to") != "h0"]  # the room gives a "to" to nobody else
    idle_day(g)
    assert waits(g) == []  # said today
    st = g.static()
    clock(g, st["day_s"] + st["night_s"] + 5)
    idle_day(g, 12)
    assert g.day == 2 and waits(g) == [line]  # a new day says it again


def test_each_good_that_is_short_is_a_reason_of_its_own():
    g = game()
    b = forge(g)
    choose(g, "sword")
    v = smith(g, b)
    still(g)
    v.job = ("hold", v.x, v.y + 3)  # no load of its old job to bring home first
    g.res.update(wood=0, stone=0)
    idle_day(g, 12)
    assert waits(g) == ["The forge waits: not enough wood"]
    g.res.update(wood=400)
    idle_day(g, 12)
    assert waits(g) == ["The forge waits: not enough stone"]


@pytest.mark.parametrize("why", ["full", "night", "bot", "enough"])
def test_a_full_rack_a_night_a_bots_smith_and_enough_stock_say_nothing(why):
    g = game()
    b = forge(g)
    v = smith(g, b)
    still(g)
    g.res.update(wood=0 if why != "enough" else 900, stone=0)
    if why == "full":
        g.rack["bow"] = g.forge_cap()
    elif why == "night":
        clock(g, FALL + 5)
    elif why == "bot":
        g.smithies[b.bid].by = None
        g.bot_village = lambda: True
    idle_day(g)
    assert waits(g) == [] and not [e for e in g.fx if str(e.get("c", "")).startswith("forge_")] and v.alive


def test_a_new_choice_starts_with_the_next_weapon_and_the_same_again_changes_nothing():
    g = game()
    b = forge(g)
    g.res.update(wood=500, stone=500)
    smith(g, b)
    still(g)
    s = g.smithies[b.bid]
    until(g, lambda: s.begun is not None and s.begun[1] > 5, 10)
    was = g.forge_changed
    choose(g, "bow")
    assert g.forge_changed == was and g.fx == []
    choose(g, "axe")
    assert g.forge_make == "axe" and s.begun[0] == "bow"
    until(g, lambda: g.rack["bow"] == 1, 12)
    step(g, 2)
    assert s.begun[0] == "axe"


def test_a_begun_weapon_waits_through_the_night_a_death_and_a_new_smith():
    g = game()
    b = forge(g)
    g.res.update(wood=500, stone=500)
    v = smith(g, b)
    still(g)
    s = g.smithies[b.bid]
    until(g, lambda: s.begun is not None and s.begun[1] > 5, 10)
    clock(g, FALL + 30)
    done = s.begun[1]
    for _ in range(100):
        step(g)
    assert v.job is None or v.job[0] != "forge"
    assert s.begun == ["bow", done] and s.smith == v.uid and v.state != fv.FORGING
    g.kill(v.uid)
    assert s.smith == 0 and s.begun == ["bow", done] and g.view("h0").get("fo", [0] * 9)[8] == 0
    clock(g, FALL + 220 + 30)  # the next day
    g.on_phase("night", "dawn")
    assert not g.night()
    n = workers(g)[0]
    smith(g, b, n)
    wood = g.res["wood"]
    assert until(g, lambda: g.rack["bow"] == 1, 15) == pytest.approx((15 - done) / 1.25, abs=0.4)
    assert g.res["wood"] >= wood - 8  # not paid again (the next one is, at once)


def test_at_dusk_the_smith_goes_in_with_the_rest_and_comes_back_in_the_morning():
    g = game()
    b = forge(g)
    g.res.update(wood=900, stone=900)
    v = workers(g)[0]
    wood = next(n for n in g.nodes if n["kind"] == "wood")
    v.job, v.carry = ("gather", wood["i"]), None
    smith(g, b, v)
    g.rack_put = lambda w: None  # it never has enough: it works on
    clock(g, FALL - 45)
    v.x, v.y = g.smithies[b.bid].x, g.smithies[b.bid].y
    step(g, 40)
    assert v.job[0] == "forge"
    for _ in range(round(60 / DT)):
        step(g)
    assert g.night() and v.job[0] == "hold" and g.dusk_jobs[v.uid] == ("gather", wood["i"]) and v.forge == b.bid
    clock(g, 540.0 + 1.0)
    g.on_phase("night", "dawn")
    assert v.job == ("gather", wood["i"])
    v.carry = None
    assert until(g, lambda: v.job[0] == "forge", 60) is not None


def test_ordered_at_night_it_starts_in_the_morning():
    g = game()
    b = forge(g)
    clock(g, FALL + 60)
    v = smith(g, b, there=False)
    for _ in range(round(5 / DT)):
        step(g)
    assert v.forge == b.bid and (v.job is None or v.job[0] != "forge") and v.by_hand


def test_walled_in_it_is_at_its_old_job_not_standing_and_tries_again():
    g = game()
    b = forge(g)
    v = smith(g, b, there=False)
    still(g)
    s, nav = g.smithies[b.bid], g.nav
    v.x, v.y = g._walkable(b.cx - 9, b.cy)
    home = v.job = ("hold", v.x, v.y)
    k = nav.cell_of(s.x, s.y)
    for d in (-1, 1, -nav.w, nav.w, -nav.w - 1, -nav.w + 1, nav.w - 1, nav.w + 1):
        if k + d not in nav._cells_in_rect(b.x0, b.y0, b.x1, b.y1):
            nav.walk[k + d] = 0
    nav.nav_version += 1
    tries, real = [], g._mend_send
    g._mend_send = lambda *a: (tries.append(g.t), real(*a))[1]
    for _ in range(round(35 / DT)):
        step(g)
        assert s.begun is None
    assert v.job == home and 2 <= len(tries) <= 4
    assert all(b_ - a_ >= fang_forge.AGAIN_S for a_, b_ in zip(tries, tries[1:]))


def test_the_rack_is_looked_at_once_a_second_a_forge_not_every_tick():
    g = game()
    b = forge(g)
    v = smith(g, b)
    still(g)
    g.rack["bow"] = 2
    v.job = ("hold", v.x, v.y)
    n, real = [0], g._forge_can
    g._forge_can = lambda s: (n.__setitem__(0, n[0] + 1), real(s))[1]
    step(g, 200)
    assert n[0] <= 11


def test_two_forges_share_the_rack_and_its_cap():
    g = game()
    g.res.update(wood=900, stone=900)
    a = forge(g, 0)
    b = g.place_building("forge", *spot(g, 0, far=(12, 14, 16, 18)), f=0, done=True)
    see(g, b)
    va, vb = workers(g)[:2]
    smith(g, a, va)
    smith(g, b, vb)
    still(g)
    for _ in range(round(50 / DT)):
        step(g)
    assert g.rack["bow"] == 2 and g.smithies[a.bid].begun is None and g.smithies[b.bid].begun is None
    assert va.forge == a.bid and vb.forge == b.bid


# ------------------------------------------------------------------------------------------------ whose smith
def test_a_players_new_smith_replaces_the_old_one_which_is_back_at_its_old_job():
    g = game()
    b = forge(g)
    g.res.update(wood=500)
    old, new = workers(g)[:2]
    wood = next(n for n in g.nodes if n["kind"] == "wood")
    old.job = ("gather", wood["i"])
    smith(g, b, old)
    until(g, lambda: old.job[0] == "forge", 3)
    old.x, old.y = old.x + 3, old.y - 4
    smith(g, b, new, there=False)
    assert old.job == ("gather", wood["i"]) and old.forge is None and old.by_hand  # still given by hand
    assert g.smithies[b.bid].smith == new.uid
    line = [e for e in g.fx if e["k"] == "smith"]
    assert [(e["n"], e["o"], e["to"]) for e in line] == [(g.name_of(new.uid), g.name_of(old.uid), "h0")]
    assert g.fx_visible("h0", line[0]) and not g.fx_visible("v0", line[0]) and not g.fx_visible(WATCHER, line[0])
    smith(g, b, new)
    assert [e for e in g.fx if e["k"] == "smith"] == []  # the same again: nothing


def test_the_nearest_of_the_picked_gets_it_the_rest_keep_their_jobs():
    g = game()
    b = forge(g)
    vs = workers(g)[:3]
    s = g.smithies[b.bid]
    for i, v in enumerate(vs):
        v.x, v.y, v.job = s.x + 9 - 3 * i, s.y - 1, ("hold", s.x, s.y - 6)
    tell(g, vs, b.bid)
    assert [v.forge for v in vs] == [None, None, b.bid] and [v.by_hand for v in vs] == [False, False, True]


@pytest.mark.parametrize("event", ["gather", "guard", "repair", "follow", "arm", "free", "teardown", "other forge"])
def test_any_other_order_ends_it_and_repair_and_forge_clear_each_other(event):
    g = game()
    g.res.update(wood=900, stone=900)
    b = forge(g)
    v = smith(g, b)
    hero = g.units[g.by_pid["h0"]]
    step(g, 3)
    assert v.job == ("forge", b.bid)
    hero.x, hero.y = v.x + 2, v.y - 2
    g._follow_t = {}
    ids = {"t": "cmd", "v": [v.uid]}
    if event == "gather":
        g.command("h0", {**ids, "c": "gather", "tgt": {"id": next(n["i"] for n in g.nodes if n["kind"] == "wood")}})
    elif event == "guard":
        g.command("h0", {**ids, "c": "guard", "tgt": {"x": v.x + 4, "y": v.y}})
    elif event == "repair":
        order(g, [v])
        assert v.mend and v.job[0] != "forge"
    elif event == "free":
        g.command("h0", {**ids, "c": "free"})
        assert not v.by_hand
    elif event == "teardown":
        b.owner = "h0"
        g.command("h0", {**ids, "c": "teardown", "tgt": {"id": b.bid}})
    elif event == "other forge":
        o = g.place_building("forge", *spot(g, 0, far=(12, 14, 16, 18)), f=0, done=True)
        see(g, o)
        tell(g, [v], o.bid)
        assert v.forge == o.bid and g.smithies[o.bid].smith == v.uid and g.smithies[b.bid].smith == 0
        return
    else:
        g.command("h0", {"t": "follow", "v": [v.uid]})
        assert v.leader == hero.uid and v.prev is None or v.prev[0] != "forge"
        if event == "arm":
            g._follow_t = {}
            g.command("h0", {"t": "arm", "w": "bow"})
            assert v.uid in g._arming
    assert v.forge is None and g.smithies[b.bid].smith == 0 and not (v.job and v.job[0] == "forge")
    if event == "repair":
        smith(g, b, v)
        assert not v.mend and v.uid not in g.menders


def test_a_follower_told_to_forge_leaves_you():
    g = game()
    b = forge(g)
    v = workers(g)[0]
    job = v.job
    g._take(g.units[g.by_pid["h0"]], v)
    smith(g, b, v)
    assert v.leader is None and v.job == job and v.mend_base == job


def test_who_may_order_the_forge_and_what_a_bad_order_does():  # R20, WB4
    g = game(humans=1, vampires=1, bots=1)
    b = forge(g)
    v = workers(g)[0]
    hero = g.units[g.by_pid["h0"]]
    bot = next(p for p in g.by_pid if p in g.bots and g._side_of(p) == H)
    msg = {"t": "cmd", "v": [v.uid], "c": "forge", "tgt": {"id": b.bid}}
    hero.x, hero.y = v.x, v.y

    def untouched():
        return v.forge is None and not v.by_hand and g.smithies[b.bid].smith == 0 and g.forge_make == "bow"
    for pid in ("v0", bot, "nobody"):
        g.command(pid, msg)
        g.command(pid, {"t": "forge", "w": "axe"})
        assert untouched(), pid
    site = g.place_building("forge", *spot(g, 0, far=(12, 14, 16, 18)), f=0)
    see(g, site)
    wall = g.storehouses()[0]
    for tgt, code in [({"id": 99999}, ["no_forge"]), ({"id": site.bid}, ["no_forge"]), ({"id": wall.bid}, ["no_forge"]),
                      (None, []), ([], []), ({}, []), ({"id": True}, []), ({"id": "7"}, []), ({"id": 1.0}, [])]:
        g._follow_t, g.fx = {}, []
        g.command("h0", {**msg, "tgt": tgt})
        assert untouched() and said(g) == code, tgt
    for ids in (None, [], [v.uid] * 21, ["1"], [True], v.uid):
        g._follow_t, g.fx = {}, []
        g.command("h0", {**msg, "v": ids})
        assert untouched() and said(g) == [], ids
    for w in (None, 1, True, "gun", ["bow"], {"bow": 1}):
        g._follow_t, g.fx = {}, []
        g.command("h0", {"t": "forge", "w": w})
        assert untouched() and said(g) == [], w
    soldier = next(u for u in g.units.values() if u.kind == fang.SOLDIER)
    tell(g, [soldier], b.bid)
    assert said(g) == ["workers_only"] and soldier.forge is None
    g._follow_t, g.fx = {}, []
    hero.x, hero.y = v.x + fv.COMMAND_R + 5, v.y
    g.command("h0", msg)
    assert said(g) == ["none_ok"] and untouched()
    hero.x, hero.y = v.x, v.y
    hero.alive = False
    g.command("h0", msg)
    g.command("h0", {"t": "forge", "w": "axe"})
    assert untouched()


def test_no_choice_before_the_first_forge():
    g = game()
    choose(g, "axe")
    assert said(g) == ["no_forge"] and g.forge_make == "bow" and "fo" not in g.view("h0")


def test_free_repair_the_forge_and_the_choice_share_one_limit():
    g = game()
    b = forge(g)
    v = workers(g)[0]
    tell(g, [v], b.bid)
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = v.x, v.y
    g.command("h0", {"t": "forge", "w": "axe"})
    g.command("h0", {"t": "cmd", "v": [v.uid], "c": "repair"})
    g.command("h0", {"t": "cmd", "v": [v.uid], "c": "free"})
    assert g.forge_make == "axe" and not v.by_hand and said(g) == []
    g.command("h0", {"t": "forge", "w": "pike"})
    assert g.forge_make == "axe" and said(g) == ["too_fast"]
    g.t += 1.1
    g.command("h0", {"t": "forge", "w": "pike"})
    assert g.forge_make == "pike"


# ------------------------------------------------------------------------------------------------ R16 the forge is gone
def test_a_broken_forge_takes_its_begun_weapon_not_the_rack():
    g = game()
    b = forge(g)
    g.res.update(wood=500)
    v = smith(g, b)
    still(g)
    v.job = ("hold", v.x - 6, v.y)
    until(g, lambda: v.state == fv.FORGING, 5)
    g.rack["pike"] = 3
    ver, res = g.nav.nav_version, dict(g.res)
    g.destroy_building(b.bid)
    assert g.nav.nav_version == ver + 1
    g._side_sees_buildings(H)  # the smith stands there
    assert g.smithies == {} and v.forge is None and v.job[0] == "hold" and g.res == res
    assert g.rack == {"bow": 0, "sword": 0, "axe": 0, "pike": 3} and g.rack_on
    choose(g, "sword")
    assert g.forge_make == "sword" and said(g) == []
    g.tick_no = 14
    assert g.view("h0")["fo"] == [1, 0, 0, 0, 3, 2, -1, 0, 0]


def test_torn_down_it_gives_half_its_price_and_nothing_for_the_weapon_on_the_anvil():
    g = game()
    b = forge(g)
    b.owner = "h0"
    v = smith(g, b)
    still(g)
    until(g, lambda: v.state == fv.FORGING, 5)
    o = workers(g)[1]
    o.x, o.y = b.door
    g.credit = lambda *a: None
    o.job = ("teardown", b.bid)
    g.res.update(wood=0, stone=0)
    g._forge_can = lambda s: False
    assert until(g, lambda: b.bid not in g.buildings, 12) is not None
    assert (g.res["wood"], g.res["stone"]) == (12, 5) and sum(g.rack.values()) == 0 and g.rack_on


def unseen(broken, by_day=False):
    """A forge with a begun weapon and a smith, every human far off; in one of the two games it broke unseen."""
    def go(g):
        if by_day:
            clock(g, 100.0)
        b = forge(g)
        g.credit = lambda *a: None
        s = g.smithies[b.bid]
        s.begun = ["pike", 7.0]
        g.rack.update(bow=1)
        v = workers(g)[0]
        for u in g.units.values():
            if u.side == H:
                u.x, u.y, u.job, u.carry = g.play[0] + 5, g.play[1] + 5, None, None
        g.order_forge("h0", [v], b.bid)
        if not by_day:
            clock(g, FALL + 60)
            g._goto = lambda *a, **k: False  # who walks home walks round what really stands, as with every building
        g.v = v
        if broken:
            g.destroy_building(b.bid)
        g.hit = b
    return go


@pytest.mark.parametrize("by_day", [False, True], ids=["night", "day"])
def test_a_forge_that_broke_unseen_isnt_told(by_day):
    """Nor by the choice, the smith's job, the begun weapon or the static; also as the smith sets out for it by day."""
    a, b = assert_human_blind(unseen(False, by_day), unseen(True, by_day), ticks=44)
    assert a.hit.bid in a.buildings and b.hit.bid not in b.buildings
    fo = None
    for g in (a, b):
        g.tick_no = 14
        assert g.forge_known(g.hit.bid) and (fo is None or fo == g.view("h0")["fo"])
        fo = g.view("h0")["fo"]
        assert fo[6:] == [3, 40, g.v.uid] and g.v.forge == g.hit.bid
        assert (g.v.job is not None and g.v.job[0] == "forge") == by_day
        assert g.forge_act("h0", {"w": "axe"}) is None and g.forge_make == "axe"


def test_the_smith_finds_it_gone_when_it_gets_there():
    g = game()
    unseen(True, by_day=True)(g)
    v, b = g.v, g.hit
    v.x, v.y = g._walkable(b.cx - 30, b.cy - 14)
    v.job = ("hold", v.x, v.y)
    g._side_sees_buildings(H)
    assert g.forge_known(b.bid)
    for _ in range(round(25 / DT)):
        g.step(DT)
        if not g.smithies:
            break
    assert g.smithies == {} and v.forge is None and v.job[0] == "hold"


# ------------------------------------------------------------------------------------------------ R19 arming
def arm(g, w, pid="h0"):
    g._follow_t = {}
    g.fx = []
    g.command(pid, {"t": "arm", "w": w})


def take(g, v):
    g._take(g.units[g.by_pid["h0"]], v)
    return v


def take_up(g, v):
    """v stands at the storehouse door until it has its weapon."""
    v.x, v.y = g._slot(v, *g.storehouses()[0].door)
    for _ in range(400):
        if v.uid not in g._arming:
            return
        g.t += 0.3
        g._arm_step(v, True)
        v.x, v.y = g._slot(v, *g.storehouses()[0].door)
    raise AssertionError("never armed")


def stock(g):
    return g.res["wood"], g.res["stone"]


def test_the_rack_arms_for_nothing_and_an_empty_one_at_the_price():
    g = game()
    forge(g)
    g.rack["bow"] = 1
    was = stock(g)
    v = take(g, workers(g)[0])
    arm(g, "bow")
    assert stock(g) == was and g.rack["bow"] == 0 and g._arming[v.uid] == ("bow", "h0", None, "rack")  # kept for it
    assert [e.get("r") for e in g.fx if e["k"] == "arm"] == [1]
    o = take(g, workers(g)[1])
    arm(g, "bow")
    assert stock(g) == (was[0] - 20, was[1]) and g._arming[o.uid][3] == "paid"
    assert [e for e in g.fx if e["k"] == "arm"] and all("r" not in e for e in g.fx)
    take_up(g, v)
    take_up(g, o)
    assert v.w == o.w == "bow" and stock(g) == (was[0] - 20, was[1]) and g.rack["bow"] == 0


def test_the_rack_arms_a_village_without_wood():
    g = game()
    forge(g)
    g.rack["axe"] = 1
    g.res.update(wood=0, stone=0)
    v = take(g, workers(g)[0])
    arm(g, "axe")
    assert g._arming[v.uid][3] == "rack" and stock(g) == (0, 0)
    arm(g, "bow")  # can't be paid: the first order stands, nothing moved
    assert [e["c"] for e in g.fx if e["k"] == "armno"] == ["short"]
    assert g._arming[v.uid] == ("axe", "h0", None, "rack") and g.rack["axe"] == 0 and stock(g) == (0, 0)


@pytest.mark.parametrize("src", ["rack", "paid"])
@pytest.mark.parametrize("end", ["replaced", "let go", "fallen", "free"])
def test_what_an_order_took_comes_back_once(end, src):
    g = game()
    forge(g)
    if src == "rack":
        g.rack["sword"] = 1
    was = stock(g), dict(g.rack)
    v = take(g, workers(g)[0])
    arm(g, "sword")
    assert g._arming[v.uid][3] == src and (stock(g), g.rack) != was
    if end == "replaced":
        g.rack["pike"] = 1
        arm(g, "pike")
        assert g._arming[v.uid] == ("pike", "h0", None, "rack")
        assert stock(g) == was[0] and g.rack == {**was[1], "pike": 0}
        return
    if end == "let go":
        g._follow_t = {}
        g.command("h0", {"t": "order", "o": "hold"})
    elif end == "free":
        g._follow_t = {}
        g.command("h0", {"t": "cmd", "c": "free", "v": [v.uid]})
    else:
        g.near = lambda *a: []  # nobody sees it, nobody is in earshot
        v.x, v.y = g.play[0] + 1, g.play[3] - 1
        g.kill(v.uid)
        for _ in range(20):
            g._arm_refunds()
        assert (stock(g), g.rack) != was  # nobody knows yet: neither the stock nor the rack tells
        g._taken(g.units[v.uid], ["h0"])
    for _ in range(5):
        g._arm_refunds()
    assert (stock(g), g.rack) == was and g._arming == {}


def test_an_old_weapon_goes_to_the_rack_once_the_village_had_a_forge_also_when_it_is_gone():
    g = game()
    b = forge(g)
    s = next(u for u in g.units.values() if u.kind == fang.SOLDIER)
    s.w = "sword"
    g.destroy_building(b.bid)
    see(g)
    take(g, s)
    was = stock(g)
    arm(g, "bow")
    take_up(g, s)
    assert s.w == "bow" and stock(g) == (was[0] - 20, was[1]) and g.rack["sword"] == 1
    for _ in range(6):  # past the cap
        g.rack_put("sword")
    assert g.rack["sword"] == 7


def test_without_a_forge_the_old_weapons_price_comes_back_as_ever():
    g = game()
    s = next(u for u in g.units.values() if u.kind == fang.SOLDIER)
    s.w = "sword"
    take(g, s)
    was = stock(g)
    arm(g, "bow")
    assert "r" not in next(e for e in g.fx if e["k"] == "arm")
    take_up(g, s)
    assert stock(g) == (was[0] - 20 + 10, was[1] + 5) and sum(g.rack.values()) == 0


def test_an_order_paid_before_the_first_forge_and_carried_out_after_it():
    g = game()
    aside(g)
    s = next(u for u in g.units.values() if u.kind == fang.SOLDIER)
    take(g, s)
    arm(g, "sword")
    see(g, g.place_building("forge", *spot(g), f=0, done=True))
    was = stock(g)
    take_up(g, s)
    assert s.w == "sword" and stock(g) == was and g.rack["bow"] == 1  # the bow to the rack, its price not back


def test_arming_in_a_circle_makes_nothing():
    g = game()
    forge(g)
    g.res.update(wood=400, stone=100)
    s = take(g, next(u for u in g.units.values() if u.kind == fang.SOLDIER))
    s.fol_n = 99
    last = stock(g), sum(g.rack.values())
    for i in range(10):
        arm(g, KINDS4[(i + 1) % 4])
        take_up(g, s)
        assert s.w == KINDS4[(i + 1) % 4]
        now = stock(g), sum(g.rack.values())
        assert now[0][0] <= last[0][0] and now[0][1] <= last[0][1]
        last = now
    assert sum(g.rack.values()) == 3  # one of each other kind; from the second round on they only change places
    assert last[0] == (400 - 10 - 10 - 20 - 0, 100 - 5 - 5)


def worth(g):
    """Everything the village owns, per good: stock, rack, begun weapons, orders, weapons in hand, buildings (what they
    would give back)."""
    out = []
    for k in ("wood", "stone"):
        old = {w: fv.WEAPONS[w]["cost"].get(k, 0) for w in fv.WEAPONS}
        new = {w: fv.FORGE_COST[w].get(k, 0) for w in fv.WEAPONS}
        n = g.res[k] + sum(new[w] * c for w, c in g.rack.items())
        n += sum(new[s.begun[0]] for s in g.smithies.values() if s.begun and s.bid in g.buildings)
        n += sum((old if src == "paid" else new)[w] for w, _p, _t, src in g._arming.values())
        n += sum((new if g.rack_on else old)[u.w] for u in g.units.values() if u.alive and u.kind == fang.SOLDIER and u.w)
        n += sum(fv.COST["forge"].get(k, 0) if not b.done else g.tear_refund(b).get(k, 0)
                 for b in g.buildings.values() if b.kind == "forge")
        out.append(n)
    return out


@pytest.mark.parametrize("seed", [1, 2, 3])
def test_300_random_acts_never_make_anything(seed):  # R19's invariant
    g = game()
    aside(g)
    g.res.update(wood=600, stone=200)
    g.credit = lambda *a: None
    rng = random.Random(seed)
    hero = g.units[g.by_pid["h0"]]
    done, was = {}, worth(g)

    def people(kind=None):
        return [u for u in g.units.values() if u.alive and u.sk is not None and (kind is None or u.kind == kind)]

    def act(what):
        g._follow_t, g._place_t = {}, {}
        forges = [b for b in g.buildings.values() if b.kind == "forge"]
        if what == "arm" or what == "switch":
            fol = g.followers(hero)
            if not fol and people():
                g._take(hero, rng.choice(people()))
            g.command("h0", {"t": "arm", "w": rng.choice(KINDS4)})
            return what == "arm" or bool(fol)
        if what == "let go":
            g.command("h0", {"t": "order", "o": "hold"})
        elif what == "arrive":
            v = next((g.units[u] for u in g._arming if g.units[u].alive and g.units[u].job[0] == "arm"), None)
            return v is not None and (take_up(g, v), True)[1]
        elif what == "kill" and len(people()) > 4:
            for uid in [uid for uid in g.fell if rng.random() < 0.5]:  # the news of the ones before
                g._taken(g.units[uid], ["h0"])
            unseen, near, hears = rng.random() < 0.5, g.near, g._hears
            if unseen:
                g.near, g._hears = lambda *a: [], lambda *a: False
            g.kill(rng.choice(people()).uid)
            g.near, g._hears = near, hears
        elif what == "choose":
            g.command("h0", {"t": "forge", "w": rng.choice(KINDS4)})
        elif what == "place" and len(forges) < 2:
            g.res["wood"] >= 25 and g.place_building("forge", *spot(g, 0, far=(6, 8, 10, 12, 14, 16)), f=0, pay=True, owner="h0")
        elif what == "finish":
            for b in forges[-1:]:
                if not b.done:
                    g._complete(b)
                    see(g, b)
        elif what == "tear" and forges:
            b = rng.choice(forges)
            if b.done:
                b.tear = 99.0
                v = people()[0]
                keep = v.job, v.x, v.y
                v.job, (v.x, v.y) = ("teardown", b.bid), g._slot(v, *b.door)
                g._tear_step(v, DT, 1.0, True)
                v.job, v.x, v.y = keep
            else:
                g.cancel_site("h0", b.bid)
            g.hrows.pop(b.bid, None)
            g.forge_check()
        elif what == "break" and forges:
            g.destroy_building(rng.choice(forges).bid)
        elif what == "smith" and g.smithies and people(fang.VILLAGER):
            bid = rng.choice(list(g.smithies))
            tell(g, [rng.choice(people(fang.VILLAGER))], bid)
        elif what == "work":
            for s in list(g.smithies.values()):
                v = g._smith(s)
                if v is not None:
                    v.x, v.y, v.job = s.x, s.y, ("forge", s.bid)
                    for _ in range(3):
                        if v.job[0] == "forge":
                            g._forge_step(v, 5.0, 1.0)
        elif what == "free" and people():
            g.command("h0", {"t": "cmd", "c": "free", "v": [u.uid for u in people()][:20]})
        elif what == "settle":
            g._arm_refunds()
        return True
    acts = ["arm", "arm", "switch", "let go", "arrive", "arrive", "kill", "choose", "place", "finish", "tear", "break",
            "smith", "work", "work", "free", "settle"]
    for n in range(300):
        what = rng.choice(acts) if len(people()) > 4 or n % 2 else "arm"
        hero.x, hero.y = g.m["village"]["x"], g.m["village"]["y"]
        g.t += 0.01
        clear = act(what)
        done[what] = done.get(what, 0) + bool(clear)
        now = worth(g)
        assert now[0] <= was[0] and now[1] <= was[1], (n, what, was, now)
        assert all(type(c) is int and c >= 0 for c in g.rack.values()) and min(stock(g)) >= 0
        was = now
        if n % 25 == 24:  # a load comes in, and somebody new
            g.res["wood"] += 60
            g.res["stone"] += 24
            g.spawn(fang.VILLAGER, H, *g._walkable(hero.x + 4, hero.y + 4))
            was = worth(g)
    assert len(done) == len(set(acts)) and g.rack_on


def test_only_put_and_take_write_the_rack_and_only_three_places_give_back():
    games = pathlib.Path(fv.__file__).parent
    text = {p.name: p.read_text() for p in games.glob("fang*.py")}
    import re
    writes = [(n, m.group(0)) for n, t in text.items() for m in re.finditer(r"\.rack\[[^\]]*\] *[-+]?=(?!=)", t)]
    assert writes == [("fang_forge.py", ".rack[w] +="), ("fang_forge.py", ".rack[w] -=")]
    assert sum(t.count("self._arm_back(self._arming.pop(") for t in text.values()) == 3
    assert sum(t.count("_arm_back(") for t in text.values()) == 4  # and its definition


# ------------------------------------------------------------------------------------------------ item 8 the bots
def bot_village(skill="normal", s0=None, day2=True, planned=True):
    g = game(humans=0, vampires=3, bots=3, skill=skill)
    assert g.s0 == 24 and g.bot_village()
    if s0 is not None:
        g.s0 = s0
    if day2:
        clock(g, 540.0 + 60)
    if planned:
        for p in g.town_lays[g.town_plan]["pieces"]:
            if p[0] != "forge":
                assert g.place_building(p[0], *P.spot(g, p), f=p[3], done=True) is not None
        g._side_sees_buildings(H, force=True)
    x, y = P.spot(g, P.FORGE)
    for o in g.units.values():
        if o.side == H and math.hypot(o.x - x, o.y - y) < 5:
            o.x, o.y = g._walkable(x + 9, y + 9)  # off the forge's place
    g.res.update(wood=400, stone=400, food=900, water=900)
    return g, next(u for u in g._players() if u.side == H)


def test_bots_build_a_forge_last_from_24_villagers_on_from_day_2_and_only_from_spare_stock():
    g, u = bot_village()
    it = g.plan_next(u)
    assert it[:2] == ("place", "forge") and g.can_place(*it[1:4], f=it[5]) is None
    assert bot_village(s0=23)[0].plan_next(u) is None
    assert bot_village(day2=False)[0].plan_next(u) is None
    assert bot_village("easy")[0].plan_next(u) is None 
    assert bot_village("hard")[0].plan_next(u)[1] == "forge"
    keep = g.bot_keep()  # 27b, item 7: tonight's lamps and a night's repairs, here more than the 25 wood of SPARE
    assert keep["wood"] == g.lamp_wood() + 20 > 25 and keep["stone"] == 5
    g.res.update(wood=keep["wood"] + 25 + 20, stone=15)
    assert g.plan_next(u)[1] == "forge"
    g.res["wood"] -= 1
    assert g.plan_next(u) is None
    g.res.update(wood=400, stone=14)
    assert g.plan_next(u) is None


def test_no_bot_forge_while_the_days_plan_is_not_done():
    g, u = bot_village(planned=False)
    assert g.plan_next(u)[1] != "forge"
    g, u = bot_village()
    wall = next(b for b in g.buildings.values() if b.kind == "wall")
    g.destroy_building(wall.bid)
    g._side_sees_buildings(H, force=True)
    it = g.plan_next(u)
    assert it[1] == "wall"
    g.plan_wait[it] = g.t + 5
    assert g.plan_next(u) is None  # something still waits for its spot
    g.t += 6
    assert g.plan_next(u) == it
    g.place_building(*it[1:4], f=it[5], done=True)
    assert g.plan_next(u)[1] == "forge"


@pytest.mark.parametrize("plan", range(3))
def test_the_bots_forge_stands_where_the_plan_has_it(plan):
    """27b: its place and its facing are the plan's (the validator keeps the smith's side open), no search any more."""
    g, u = bot_village(planned=False)
    g.switch_plan(plan)
    for p in g.town_lays[plan]["pieces"]:
        if p[0] != "forge":
            g.place_building(p[0], *P.spot(g, p), f=p[3], done=True)
    g._side_sees_buildings(H, force=True)
    it = g.plan_next(u)
    assert it == ("place", "forge", *P.spot(g, P.FORGE), P.FORGE[3] % 2 == 0, P.FORGE[3])
    u.x, u.y = g._walkable(it[2] + 8, it[3])
    v = workers(g)[0]
    g._take(u, v)
    assert g.plan_do(u, it)
    b = next(b for b in g.buildings.values() if b.kind == "forge")
    assert b.f == P.FORGE[3] and b.owner == u.pid and v.job == ("build", b.bid)
    assert g.plan_next(u) is None  # one, also while it is a site


def test_a_bot_village_staffs_it_with_the_best_free_worker_and_keeps_it():
    g, u = bot_village()
    b = forge(g)
    best, second, marked = workers(g)[:3]
    train(g, best, SMITH, 0.5)
    train(g, second, SMITH, 0.3)
    train(g, marked, SMITH, 1.0)
    marked.by_hand = True
    g.bot_smith()
    assert g.smithies[b.bid].smith == best.uid and best.forge == b.bid and not best.by_hand and marked.forge is None
    train(g, second, SMITH, 1.0)
    for _ in range(100):
        g.t += 1.0
        g.bot_smith()
    assert g.smithies[b.bid].smith == best.uid
    assert not g.bot_may(best)  # nor is it taken to build
    g.kill(best.uid)
    g.t += 1.0
    g.bot_smith()
    assert g.smithies[b.bid].smith == second.uid


def test_hard_bots_make_pikes_too_after_a_beast_alarm():
    for skill, alarm, bows, pikes, want in [("normal", True, 9, 0, "bow"), ("hard", False, 9, 0, "bow"), ("hard", True, 9, 0, "pike"),
                                            ("hard", True, 0, 0, "bow"), ("hard", True, 9, 2, "bow")]:
        g, _ = bot_village(skill)
        forge(g)
        g.beast_alarm = alarm
        g.rack.update(bow=bows, pike=pikes)
        g.bot_smith()
        assert g.forge_make == want, (skill, alarm, bows, pikes)


def test_an_all_bot_recall_takes_the_smith_in_with_its_day_job():
    g, _ = bot_village()
    b = forge(g)
    v = workers(g)[0]
    job = v.job
    v.carry = None
    g.order_forge(None, [v], b.bid)
    until(g, lambda: v.job[0] == "forge", 3)
    g._recall()
    assert g.night_jobs[v.uid] == job and v.job[0] == "hold"
    clock(g, FALL + 640)
    step(g, 60)
    assert v.job[0] == "hold"
    g._release()
    assert v.job == job and v.forge == b.bid


def test_beside_a_player_no_bot_builds_staffs_or_chooses_but_towers_man_from_the_rack():
    g = game(bots=2, vampires=3)
    clock(g, 540.0 + 60)
    b = forge(g)
    g.beast_alarm = True
    g.town_round = None
    g.switch_plan(0)
    for p in g.town_lays[0]["pieces"]:
        if p[0] != "forge":
            assert g.place_building(p[0], *P.spot(g, p), f=p[3], done=True) is not None
    g.res.update(wood=400, stone=400)
    bot = next(u for u in g._players() if u.pid in g.bots and u.side == H)
    choose(g, "axe")
    for _ in range(100):
        g.t += 1.0
        g.bot_smith()
    assert g.smithies[b.bid].smith == 0 and g.forge_make == "axe" and all(v.forge is None for v in workers(g))
    g.destroy_building(b.bid)
    see(g)
    g._side_sees_buildings(H, force=True)
    assert g.plan_next(bot) is None  # and builds none
    from arcade.tests.test_fang_repair import build
    build(g, "tower")
    for u in g.units.values():
        if u.kind == fang.SOLDIER:
            u.by_hand = True
    clock(g, 540.0 + 60)
    g.rack["bow"] = 1
    g.res.update(wood=0, stone=0)
    g._arm_next = 0.0
    g.bot_arm(bot)
    (uid, entry), = g._arming.items()
    assert entry[0] == "bow" and entry[3] == "rack" and g.rack["bow"] == 0 and g.res["wood"] == 0


def test_the_bots_smith_goes_back_to_work_when_a_player_is_in_the_village():
    g = game(bots=2, vampires=3)
    b = forge(g)
    v = workers(g)[0]
    job = v.job
    g.order_forge(None, [v], b.bid)
    assert not v.by_hand
    step(g, 25)
    assert v.forge is None and v.job == job


# ------------------------------------------------------------------------------------------------ R7, R8 who gets to know
def test_the_humans_get_the_rack_once_a_second_and_on_a_change():
    g = game()
    b = forge(g)
    v = smith(g, b)
    g.rack.update(bow=1, sword=2, axe=3, pike=4)
    g.smithies[b.bid].begun = ["axe", 8.0]
    choose(g, "pike")
    g.forge_changed = -1e9
    got = {}
    for g.tick_no in range(200, 240, g.SEND_EVERY):
        if "fo" in (w := g.view("h0")):
            got[g.tick_no] = w["fo"]
    assert len(got) == 2 and all(fo == [3, 1, 2, 3, 4, 2, 2, 50, v.uid] for fo in got.values())
    g.tick_no = 200
    assert "fo" not in g.view("h0")
    g.forge_changed = g.t
    assert g.view("h0")["fo"][:5] == [3, 1, 2, 3, 4]
    for pid in ("v0", WATCHER):
        for g.tick_no in (200, 214):
            assert "fo" not in g.view(pid)


def crowd(g, v0=True):
    """Everybody still in the forge's view, a vampire too."""
    b = forge(g)
    g.credit = lambda *a: None
    for u in g.units.values():
        if u.side == H:
            u.job, u.carry, u.target = None, None, None
    for u in g._players():
        if u.side == V:
            u.x, u.y = g._walkable(b.cx + 7, b.cy - 7)
    g.vampire_bot = lambda u: None
    return b


@pytest.mark.parametrize("t", [100.0, FALL + 60], ids=["day", "night"])
@pytest.mark.parametrize("who", ["begun", "smith"])
def test_a_vampire_beside_the_forge_learns_nothing_of_the_work(t, who):
    def setup(full):
        def go(g):
            clock(g, t)
            b = crowd(g)
            v = workers(g)[0]
            v.job = ("hold", v.x, v.y)
            if not full:
                return
            g._choose("pike")
            for w in KINDS4:
                g.rack[w] = 4
            if who == "begun":
                g.smithies[b.bid].begun = ["pike", 9.0]
            else:
                g.order_forge("h0", [v], b.bid)
                v.sk_w[SMITH] = 0.0
        return go
    a, b = assert_vampire_blind(setup(True), setup(False), ticks=44)
    for g in (a, b):
        g.tick_no = 14
    assert a.view("h0")["fo"] != b.view("h0")["fo"]
    row = next(r for r in a.static("v0")["buildings"] if r[1] == 7)
    assert len(row) == 13 and row[10] == 0


def test_no_event_tells_of_a_weapon_begun_or_finished():
    g = game()
    b = forge(g)
    g.res.update(wood=500)
    smith(g, b)
    still(g)
    g.fx = []
    until(g, lambda: g.rack["bow"] == 1, 20)
    assert g.fx == []


# ------------------------------------------------------------------------------------------------ R21 cost
def test_the_forges_part_of_one_tick_is_within_its_share():
    def run():
        g = game(humans=3, vampires=3)
        g.res.update(wood=9999, stone=9999)
        b = forge(g)
        v = smith(g, b)
        g.rack_put = lambda w: None
        spent = [0.0]

        def timed(fn):
            def go(*a):
                t0 = time.thread_time()
                fn(*a)
                spent[0] += time.thread_time() - t0
            return go
        g._forge_tick, g._forge_step = timed(g._forge_tick), timed(g._forge_step)
        ticks = []
        for _ in range(80):
            spent[0] = 0.0
            g.t += DT
            g.villagers_step(DT)
            ticks.append(1000 * spent[0])
        assert v.state == fv.FORGING
        return ticks
    ticks = tickwise_min(run)
    med = statistics.median(ticks)
    print(f"\nthe forge a tick: median {med:.4f} ms, max {max(ticks):.4f} ms (share 0.01 of 0.04)")
    assert med <= 0.01 * 2 * perf_scale()
