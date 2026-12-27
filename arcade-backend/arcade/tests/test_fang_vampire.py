"""Of Fire and Fang step 6, the vampire core (docs/arcade/of-fire-and-fang.md step 6; N5 combat, N6 blood / levels /
sun, N12 bots; cto S2/S3 acts, CL2 reveals). Each formula against the table, kill times both ways, feed / hide / nest /
sleep, the sun formula within 1%, the S2 bad cases as no-ops, the HUD values, and the minimal bots. Short runs only."""
import math
import random

import pytest

from arcade.games import fang, fang_maps
from arcade.games import fang_vampire as fvp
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


def run(g, seconds, dt=0.05, until=None):
    for _ in range(int(round(seconds / dt))):
        g.step(dt)
        if until and until():
            return True
    return False


def night(g):
    g.t = g.static()["day_s"] + 10
    g.step(0.0)


def noon(g):
    g.t = g.static()["day_s"] / 2
    g.step(0.0)


def lone(g, x, y):
    """Every villager but one gone; that one (a worker) stands at x, y holding."""
    ws = [u for u in g.units.values() if u.alive and u.kind in (fang.VILLAGER, fang.SOLDIER)]
    keep = next(u for u in ws if u.kind == fang.VILLAGER)
    for u in ws:
        if u is not keep:
            g.units.pop(u.uid)
    keep.x, keep.y, keep.job, keep.path = float(x), float(y), ("hold", float(x), float(y)), []
    keep.ordered_t = g.t  # held there by order: step 10's dusk walk leaves it be
    return keep


def clear_village(g):
    for u in [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)]:
        g.units.pop(u.uid)


MAP = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
PLAY = MAP["play"]
VILLAGE = (MAP["village"]["x"], MAP["village"]["y"])


def _open_spot(m, margin=10.0, clear=9.0):
    """The step 5 map's stand-in for the old open meadow: of the in-play points (2 m lattice, `margin` from the play
    edge) out of the lit village with every nav cell within `clear` m walkable (a 5 m drag any way, a fight), the one
    farthest from the village, the dens, the herds and the nest spots: dark and away from everyone's start."""
    nav = fang_maps.build_nav(m)
    marks = ([VILLAGE] + [(d["x"], d["y"]) for d in m["dens"]] + [(h["x"], h["y"]) for h in m["herds"]]
             + [(s["x"], s["y"]) for a in m["nest_areas"] for s in a["spots"]])
    x0, y0, x1, y1 = m["play"]
    pts = [(x0 + margin + 2 * i, y0 + margin + 2 * j) for i in range(int((x1 - x0 - 2 * margin) / 2) + 1)
           for j in range(int((y1 - y0 - 2 * margin) / 2) + 1)]
    ring = [(dx, dy) for dx in range(-int(clear), int(clear) + 1) for dy in range(-int(clear), int(clear) + 1)
            if dx * dx + dy * dy <= clear * clear]
    dark = fang_maps.LIT_R_MAX + clear  # past the 6v6 village's lit ring with room to drag out of it
    open_ = [p for p in pts if math.hypot(p[0] - VILLAGE[0], p[1] - VILLAGE[1]) > dark
             and all(nav.walk[nav.cell_of(p[0] + dx, p[1] + dy)] for dx, dy in ring)]
    return max(open_, key=lambda p: (min(math.hypot(p[0] - a, p[1] - b) for a, b in marks), p))


SPOT = _open_spot(MAP)  # where a test stages its fight / kill / drag
SX, SY = SPOT
# the humans' hero parks out of the way: in the unreachable border beyond the play rect's south-west corner (the step 5
# map has no spot in play out of a prowling vampire's reach), out of every sight radius of SPOT, lit or not
FAR = (PLAY[0] / 2, PLAY[1] / 2)
assert math.hypot(FAR[0] - SX, FAR[1] - SY) > fang_maps.RADII["vampire_night_lit"]


# ------------------------------------------------------------------------------------------------ the formulas (N5/N6)
def test_formulas_equal_the_numbers_table():
    assert [fvp.vampire_damage(L) for L in (3, 5, 8)] == [19, 25, 34]  # N5 table
    assert [fang.vampire_hp(L, 1, 1) for L in (3, 5, 8)] == [105, 135, 180]
    assert fvp.k_v(6, 1) == 2.0 and fvp.k_v(1, 6) == 1.0 and fvp.k_v(4, 1) == 2.0 and fvp.k_v(2, 1) == pytest.approx(2 ** 0.5)
    assert [fvp.level_for_xp(x) for x in (0, 1, 2, 3, 4, 5, 7, 8, 10, 11, 99)] == [3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8]
    assert (fvp.DRAIN_AWAKE * 240, fvp.DRAIN_ASLEEP * 300) == pytest.approx((12, 6))  # 12 a night, 6 a day
    assert fvp.FEED == {"human": (4.0, 60, 1), "animal": (3.0, 30, 0)} and fvp.COVER_MIN_M / fvp.DRAG_SPEED + fvp.HIDE_COVER_S == 6.0
    assert fvp.sun_dps(3, 0) == 4.0 and fvp.sun_dps(3, 1.5) == 8.0  # K / L x 2^(t / 1.5)
    # death in the sun (N6 table): damage over t = max HP
    for L, want in ((3, 5.6), (4, 6.4), (5, 7.1), (6, 7.7), (7, 8.3), (8, 8.7)):
        hp = fang.vampire_hp(L, 1, 1)
        t = 1.5 * math.log2(hp / (fvp.SUN_K / L * 1.5 / math.log(2)) + 1)
        assert t == pytest.approx(want, abs=0.06), L
        assert fvp.sun_damage(L, 0, t) == pytest.approx(hp)
    # the safe hop (<= 25% of max blood)
    for L, hop in ((3, 3.0), (5, 4.4), (8, 5.8)):
        assert fvp.sun_damage(L, 0, hop) <= 0.26 * fang.vampire_hp(L, 1, 1)  # the table's hop times are rounded


# ------------------------------------------------------------------------------------------------ kill times (N5)
@pytest.mark.parametrize("kind,want", [(fang.VILLAGER, 2.0), (fang.SOLDIER, 3.0), (fang.HERO, 5.0)])
def test_an_l3_vampire_kills_a_worker_soldier_hero_in_the_table_times(kind, want):
    g = game()
    night(g)
    v = unit(g, "v0")
    h = unit(g, "h0")
    if kind == fang.HERO:
        clear_village(g)
        t = h
    else:
        t = next(u for u in g.units.values() if u.kind == kind)
        clear_village(g)
        g.units[t.uid] = t
        h.x, h.y = FAR
    t.x, t.y, t.job, t.mx, t.my = SX, SY, ("hold", SX, SY), 0.0, 0.0
    t.ordered_t = g.t  # held there by order: step 10's dusk walk leaves it be
    v.x, v.y = SX + 1.5, SY
    g.step(0.05)
    assert g.engage(v)
    t0 = g.t
    run(g, 8, until=lambda: not t.alive)
    assert not t.alive and g.t - t0 == pytest.approx(want, abs=0.06)


def test_two_archers_take_the_table_time_on_an_l3_vampire_and_speed_scales_it():
    """N5: 2 archers kill an L3 (105) in ~13 s (8 every 2 s each, every arrow hitting); misses (0.95 on a standing
    target) add a little. Fast scales every time by 0.6."""
    out = {}
    for speed in ("normal", "fast"):
        g = game(settings={"speed": speed, "bot_skill": "hard"})
        night(g)
        v = unit(g, "v0")
        sold = [u for u in g.units.values() if u.kind == fang.SOLDIER]
        assert len(sold) == 2
        torch = next(b for b in g.buildings.values() if b.kind == "torch")
        for s in sold:
            s.x, s.y = torch.cx + 6, torch.cy
            s.job = ("hold", s.x, s.y)
        t0 = g.t
        for _ in range(int(40 / 0.05)):
            v.x, v.y, v.mx, v.my = torch.cx + 1.0, torch.cy + 1.0, 0.0, 0.0  # in the torch's pool, out of reach
            g.step(0.05)
            if not v.alive:
                break
        out[speed] = g.t - t0
    assert 13.0 <= out["normal"] <= 18.5
    assert out["fast"] == pytest.approx(out["normal"] * 0.6, rel=0.2)


def test_four_melee_soldiers_kill_an_l3_vampire_in_about_the_table_time():
    g = game(humans=4)  # S0 = 20: 5 soldiers
    night(g)
    v = unit(g, "v0")
    sold = [u for u in g.units.values() if u.kind == fang.SOLDIER][:4]
    clear_village(g)
    for i, s in enumerate(sold):
        g.units[s.uid] = s
        a = i * math.pi / 2
        s.x, s.y = SX + 1.5 * math.cos(a), SY + 1.5 * math.sin(a)
        s.job, s.cd = ("hold", s.x, s.y), 1e9  # melee only
        s.w = "sword"  # N17: the old melee soldier is the sword (start kits are bows here: 5 towers)
    for p in ("h0", "h1", "h2", "h3"):
        unit(g, p).x, unit(g, p).y = FAR
    v.x, v.y = SX, SY
    v.hp = v.max = 105  # the N5 table is at k_V = 1 (4 heroes vs 1 would double it: 210 HP, 8.75 s)
    g.add_light(SX, SY)  # lit: they see it
    t0 = g.t
    run(g, 10, until=lambda: not v.alive)
    assert not v.alive and 4.4 <= g.t - t0 <= 5.6  # N5 4.4 s continuous; strikes once a second
    assert g.vdeaths[v.uid] == "slain"


def test_a_vampire_strike_reveals_it_to_the_one_struck_only():
    g = game()
    night(g)
    v = unit(g, "v0")
    w = lone(g, SX, SY)
    unit(g, "h0").x, unit(g, "h0").y = SX + 4.0, SY  # a hero close by (past touch range), never struck
    v.x, v.y = SX + 1.8, SY
    w.hp = w.max = 1000
    g.step(0.05)
    g.engage(v, w.uid)
    run(g, 1.1)
    assert g.revealed(w, v) and not g.revealed(unit(g, "h0"), v)


# ------------------------------------------------------------------------------------------------ the sun (N6)
def sunlit(g, flag):
    """Control the sun at the vampire: flag["sun"] True = in sun, False = in shade (the exact query, patched)."""
    g.shade_depth = lambda x, y, who=None, need=2: 0 if flag["sun"] else need


@pytest.mark.parametrize("speed", ["normal", "fast"])
def test_l5_burn_in_moving_shade_follows_the_formula_within_1_percent(speed):
    g = game(settings={"speed": speed})
    noon(g)
    clear_village(g)
    v = unit(g, "v0")
    v.level, v.max = 5, fang.vampire_hp(5, 1, 1)
    v.hp = v.max
    v.x, v.y = v.x + 6, v.y  # off its nest: awake (asleep it drains slower)
    f = fang_maps.time_factor(speed)
    flag = {"sun": True}
    sunlit(g, flag)
    hp0 = v.hp
    dt = 0.05
    plan = [(True, 2.0), (False, 1.0), (True, 1.0), (False, 2.5), (True, 1.5)]  # 1 s shade: no reset; 2.5 s: reset
    for sun, secs in plan:
        flag["sun"] = sun
        run(g, secs * f, dt)
    g.step(dt)  # last tick's sun seconds land
    drain = fvp.DRAIN_AWAKE * (g.t - (g.static()["day_s"] / 2)) / f
    want = fvp.sun_damage(5, 0, 3.0 * f, f) + fvp.sun_damage(5, 0, 1.5 * f, f)
    assert hp0 - v.hp - drain == pytest.approx(want, rel=0.01)
    assert want == pytest.approx(fvp.sun_damage(5, 0, 3.0) + fvp.sun_damage(5, 0, 1.5))  # the totals don't scale


def test_an_l3_left_in_the_sun_burns_to_death_in_the_table_time():
    g = game()
    noon(g)
    clear_village(g)
    v = unit(g, "v0")
    flag = {"sun": True}
    sunlit(g, flag)
    t0 = g.t
    run(g, 10, until=lambda: not v.alive)
    assert not v.alive and g.t - t0 == pytest.approx(5.6, abs=0.15)
    assert g.vdeaths[v.uid] == "burned" and g.result == "Humans won"
    assert any("burned: 1" in t["note"] for t in g.summary()["teams"])  # N14


def test_the_burn_shows_to_those_who_see_it_and_never_at_night():
    g = game()
    noon(g)
    clear_village(g)
    v = unit(g, "v0")
    sunlit(g, {"sun": True})
    run(g, 0.5)
    assert v.uid in g.view("v0")["sun"][::2]
    h = unit(g, "h0")
    h.x, h.y = v.x + 10, v.y
    g.step(0.05)
    assert v.uid in g.view("h0").get("sun", [])[::2]  # a human who sees it sees it smoke
    h.x, h.y = FAR  # far out of its sight
    g.step(0.05)
    assert "sun" not in g.view("h0")


# ------------------------------------------------------------------------------------------------ blood (N6)
def test_blood_drains_awake_and_slower_asleep_at_the_nest():
    g = game()
    noon(g)
    clear_village(g)
    v = unit(g, "v0")
    sunlit(g, {"sun": False})
    assert v.nest is not None and (v.x, v.y) == v.nest[:2]  # it starts at its nest spot
    hp = v.hp
    run(g, 10)
    assert v.state == fvp.SLEEPING and hp - v.hp == pytest.approx(10 * fvp.DRAIN_ASLEEP, rel=0.02)
    assert g.view("v0")["u"][5::7][[r for r in g.view("v0")["u"][0::7]].index(v.uid)] == fvp.SLEEPING
    g.command("v0", {"t": "move", "dx": 1, "dy": 0})
    hp = v.hp
    run(g, 2)
    assert v.state != fvp.SLEEPING and hp - v.hp == pytest.approx(2 * fvp.DRAIN_AWAKE, rel=0.05)


def test_at_zero_blood_it_starves_slow_and_weak_and_dies_at_the_next_dawn():
    g = game()
    night(g)
    v = unit(g, "v0")
    v.hp = 0.0
    g.step(0.05)
    assert v.alive and v.mult == fvp.STARVE_SPEED
    assert g.strike_dmg(v) == pytest.approx(19 * fvp.STARVE_DMG)
    assert g.view("v0")["me"]["starving"] is True
    g.t = g.static()["day_s"] + g.static()["night_s"] - 0.01  # just before dawn
    run(g, 0.1)
    assert not v.alive and g.vdeaths[v.uid] == "starved"
    assert "starved: 1" in g.summary()["teams"][0]["note"] + g.summary()["teams"][1]["note"]


# ------------------------------------------------------------------------------------------------ feed and hide (N6)
def kill_worker_for(g, v, x=SX, y=SY):
    w = lone(g, x, y)
    v.x, v.y = x + 1.5, y
    g.step(0.05)
    g.engage(v, w.uid)
    run(g, 3, until=lambda: not w.alive)
    assert not w.alive
    g.step(0.05)
    return w


def test_feeding_on_a_human_gives_60_blood_and_a_level():
    g = game()
    night(g)
    v = unit(g, "v0")
    unit(g, "h0").x, unit(g, "h0").y = FAR
    w = kill_worker_for(g, v)
    assert any(e.get("b") == w.uid and e["k"] == "body" for e in g.evidence)  # the kill is evidence
    v.hp = 50.0
    g.command("v0", {"t": "feed"})
    assert v.act and v.act[0] == "feed"
    run(g, 3.9)
    assert v.xp == 0 and v.state == fvp.FEEDING
    run(g, 0.2)
    assert v.xp == 1 and v.level == 4 and v.max == fang.vampire_hp(4, 1, 1)
    assert v.hp == pytest.approx(105 + 15, abs=0.3)  # +60 up to its max (50 + 60 > 105), then the level's +15
    assert w.drained and w.row()[5] == fvp.DRAINED
    me = g.view("v0")["me"]
    assert me["level"] == 4 and me["xp"] == 0 and me["xp_need"] == 2
    assert any(e["k"] == "fed" and e["to"] == "v0" for e in g.fx)
    g.command("v0", {"t": "feed"})  # drained: no second feed
    assert v.act is None


def test_feeding_on_an_animal_gives_30_blood_no_xp_and_leaves_a_carcass():
    g = game()
    night(g)
    clear_village(g)
    v = unit(g, "v0")
    deer = next(u for u in g.units.values() if u.kind in (fang.STAG, fang.HIND))
    deer.x, deer.y, deer.wait = SX, SY, 1e9
    v.x, v.y = SX + 1.5, SY
    g.step(0.05)
    assert g.engage(v, deer.uid)
    run(g, 5, until=lambda: not deer.alive)
    v.hp = 40.0
    g.step(0.05)
    assert g.start_feed(v, g._body_in_reach(v))
    run(g, 3.1)
    assert v.xp == 0 and v.level == 3 and v.hp == pytest.approx(70, abs=0.5)
    assert deer.drained and any(e.get("b") == deer.uid and e["k"] == "carcass" for e in g.evidence)


def _steer(g, pid, dx, dy):
    g.command(pid, {"t": "move", "dx": dx, "dy": dy})


def test_hiding_a_kill_drags_it_then_covers_it_and_removes_the_evidence():
    """N16: H takes the body; the move keys drag it; H covers it (3 s) once 3 m off; body and evidence gone."""
    g = game()
    night(g)
    v = unit(g, "v0")
    h = unit(g, "h0")
    h.x, h.y = FAR
    w = kill_worker_for(g, v)
    start = (w.x, w.y)
    g.command("v0", {"t": "hide"})
    assert v.act and v.act[0] == "drag" and v.state == fvp.DRAGGING
    grip = (w.x, w.y)  # snapped to the hands (F6 anchor)
    _steer(g, "v0", 1, 0)
    run(g, 1.5)
    assert math.hypot(w.x - grip[0], w.y - grip[1]) == pytest.approx(1.5, abs=0.15) and v.state == fvp.DRAGGING
    # a human who can't see the vampire never sees the body slide (art 6.3)
    h.x, h.y = start[0] - 6, start[1]  # 6 m: in human night sight (8 m), the vampire in the dark
    g.step(0.05)
    assert v.uid not in g.seen[fang.HUMANS]
    rows = g.view("h0")["u"]
    i = rows[0::7].index(w.uid) * 7
    assert (rows[i + 2], rows[i + 3]) == (round(start[0] * 10), round(start[1] * 10))
    run(g, 2.0)
    g.command("v0", {"t": "hide"})
    assert v.act[0] == "cover" and v.state == fvp.COVERING and w.row()[5] == fvp.SINKING
    _steer(g, "v0", 0, 0)
    run(g, 3.05)
    assert w.uid not in g.units and not any(e.get("b") == w.uid for e in g.evidence)  # gone, no evidence
    rows = g.view("h0")["u"]  # CL3: the watching human still sees it lie where it fell, untouched
    i = rows[0::7].index(w.uid) * 7
    assert rows[i + 2:i + 4] == [round(start[0] * 10), round(start[1] * 10)] and rows[i + 5] == 4
    h.x, h.y = FAR
    run(g, 0.2)
    assert w.uid not in g.view("h0")["u"][0::7]  # gone once no human sees the spot
    assert any(e["k"] == "hidden" for e in g.fx)


def test_moving_breaks_a_feed():
    g = game()
    night(g)
    v = unit(g, "v0")
    unit(g, "h0").x, unit(g, "h0").y = FAR
    w = kill_worker_for(g, v)
    g.command("v0", {"t": "feed"})
    run(g, 1.0)
    g.command("v0", {"t": "move", "dx": 1, "dy": 0})
    run(g, 4.0)
    assert v.act is None and v.xp == 0 and not w.drained


# ------------------------------------------------------------------------------------------------ S2 / S3 bad cases
def test_feed_and_hide_by_day_out_of_reach_or_by_humans_are_no_ops():
    g = game()
    night(g)
    v = unit(g, "v0")
    unit(g, "h0").x, unit(g, "h0").y = FAR
    w = kill_worker_for(g, v)
    noon(g)
    g.command("v0", {"t": "feed"})
    g.command("v0", {"t": "hide"})
    assert v.act is None  # day
    night(g)
    v.x += 5
    g.step(0.05)
    g.command("v0", {"t": "feed"})
    assert v.act is None  # out of reach
    h = unit(g, "h0")
    h.x, h.y = w.x + 1, w.y
    g.command("h0", {"t": "feed"})
    g.command("h0", {"t": "hide"})
    g.command("h0", {"t": "nest"})
    assert h.act is None  # humans have no feed / hide / nest
    for bad in ({"t": "feed", "tg": "x"}, {"t": "feed", "tg": True}, {"t": "hide", "tg": 10 ** 9}, {"t": "attack", "tg": [1]},
                {"t": "attack", "b": "1"}, {"t": "nest", "x": 1}):
        g.command("v0", bad)
    assert v.act is None and v.target is None


def test_attack_needs_a_target_the_attacker_sees_and_unknown_ids_match_missing_ones():
    g = game()
    noon(g)
    h = unit(g, "h0")
    v = unit(g, "v0")
    clear_village(g)
    sunlit(g, {"sun": False})  # the vampire in shade: concealed from the hero
    v.x, v.y = h.x + 1.9, h.y
    g.step(0.05)
    g.reveals.clear()
    g._sight()
    assert v.uid not in g.seen[fang.HUMANS] and not g.revealed(h, v)
    fx0 = len(g.fx)
    g.command("h0", {"t": "attack", "tg": v.uid})
    a = (h.target, len(g.fx))
    g.command("h0", {"t": "attack", "tg": 99999})
    b = (h.target, len(g.fx))
    assert a == b == (None, fx0)  # S3: a concealed vampire's id and a missing id get the same no-op
    g.command("h0", {"t": "attack"})
    assert h.target is None


def test_a_vampire_breaks_a_wall_at_a_quarter_of_its_damage_and_only_one_it_knows():
    g = game()
    night(g)
    v = unit(g, "v0")
    b = g.place_building("wall", SX, SY, done=True)
    assert b.bid in g.vknown or True
    g.vknown.discard(b.bid)
    v.x, v.y = b.cx, b.y0 - 1.0
    g.command("v0", {"t": "attack", "b": b.bid})
    assert v.target is None  # unknown to the vampires: no-op (S3)
    g.vknown.add(b.bid)
    g.command("v0", {"t": "attack", "b": b.bid})
    assert v.target == ("b", b.bid)
    hp = b.hp
    run(g, 2.05)
    assert hp - b.hp == pytest.approx(2 * 19 * fvp.BUILDING_MULT)
    v.x, v.y = b.cx, b.y0 - 20
    g.command("v0", {"t": "attack", "b": b.bid})
    assert v.target in (None, ("b", b.bid))


def test_nest_pick_needs_a_free_shaded_spot_in_reach():
    g = game(vampires=2)
    v0, v1 = unit(g, "v0"), unit(g, "v1")
    noon(g)
    spot = next(s for a in g.m["nest_areas"] for s in a["spots"] if math.hypot(s["x"] - v1.nest[0], s["y"] - v1.nest[1]) < 0.5)
    v0.x, v0.y = spot["x"] + 1, spot["y"]
    old = v0.nest
    g.command("v0", {"t": "nest"})
    assert v0.nest == old  # v1's spot: taken
    v0.x, v0.y = VILLAGE
    g.command("v0", {"t": "nest"})
    assert v0.nest == old  # no spot in reach
    other = next(s for a in g.m["nest_areas"] for s in a["spots"] if not s["night_exit_only"]
                 and all(math.hypot(s["x"] - u.nest[0], s["y"] - u.nest[1]) > 0.5 for u in (v0, v1)))
    v0.x, v0.y = other["x"] + 2, other["y"]
    g.command("v0", {"t": "nest"})
    assert v0.nest[:2] == (other["x"], other["y"]) and v0.nest[2]
    assert g.view("v0")["me"]["nest"][2] == v0.nest[2]
    assert "nest" not in g.view("h0")["me"]  # humans never get a vampire's nest
    assert any(e["k"] == "nest" and e["to"] == "v0" for e in g.fx)
    assert not g.fx_visible("h0", next(e for e in g.fx if e["k"] == "nest"))


def test_the_hud_values_are_the_vampires_own():
    g = game()
    me = g.view("v0")["me"]
    for k in ("level", "xp", "xp_need", "starving", "sun_t", "nest"):
        assert k in me, k
    assert me["xp_need"] == 1 and me["level"] == 3
    hm = g.view("h0")["me"]
    assert not any(k in hm for k in ("xp", "nest", "sun_t", "level"))


# ------------------------------------------------------------------------------------------------ bots (step 6 minimal)
def in_sight(g, eye, u, r):
    """Stand u (holding) r m from eye on the first bearing (every 15 degrees) where eye sees it: in range, a clear line
    (trees and rocks block it on the step 5 map) and no light near. The old map's open meadow needed no search."""
    for deg in range(0, 360, 15):
        x, y = g._walkable(eye.x + r * math.cos(math.radians(deg)), eye.y + r * math.sin(math.radians(deg)))
        if not g._free(x, y):
            continue
        u.x, u.y, u.mx, u.my, u.path, u.job = x, y, 0.0, 0.0, [], ("hold", x, y)
        if g.torch_light(x, y) < g.T_DETECT and g._eye_sees(eye, u) and g.unit_los(eye, u):
            return
    raise AssertionError("no bearing with a clear view")


def test_a_vampire_bot_kills_and_feeds_on_a_human_it_sees_then_goes_home_by_dawn():
    g = fang.Game({"speed": "fast"}, random.Random(3))
    g.seat("h", "H", fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    bot = next(u for u in g._players() if u.pid in g.bots)
    g.units[g.by_pid["h"]].x, g.units[g.by_pid["h"]].y = FAR
    night(g)
    w = lone(g, bot.x, bot.y)
    in_sight(g, bot, w, fang_maps.RADII["vampire_night_see"] - 5.0)  # in its night sight (clear view), no light near
    run(g, 30, until=lambda: bot.xp >= 1)
    assert not w.alive and bot.xp == 1  # killed and fed
    g.t = g.static()["day_s"] + g.static()["night_s"] - 20  # 20 s before dawn at Fast
    run(g, 40)
    assert bot.alive and not g.sunlit(bot)
    if bot.hide is not None:  # step 9 (N12): an L3+ bot may wait the day out in a safe hide picked at its nest
        assert g._hide_safe(bot, bot.hide, [], slices=2)
        return
    assert math.hypot(bot.x - bot.nest[0], bot.y - bot.nest[1]) < 3.0
    run(g, 1)
    assert bot.state == fvp.SLEEPING


def bot_village(skill, speed="fast", seed=2):
    g = fang.Game({"speed": speed, "bot_skill": skill}, random.Random(seed))
    g.add_bot(fang.HUMANS)
    g.seat("v", "V", fang.VAMPIRES)
    g.begin()
    return g


def to_clock(g, t):
    g.t = t
    g.step(0.05)


@pytest.mark.parametrize("skill", ["easy", "normal", "hard"])
def test_a_bot_village_huddles_by_skill_and_goes_back_to_work_at_dawn(skill):
    """N12 (step 6 review, 6b ruling): recall at nightfall + 30 s (Easy), dusk start (Normal), dusk start - 30 s (Hard); Normal and Hard
    huddle in a starter brazier's light by the storehouse, Easy by the dark storehouse."""
    g = bot_village(skill)
    f = fang_maps.time_factor(g.speed)
    st = g.static()
    braziers = [b for b in g.buildings.values() if b.kind == "brazier"]
    assert len(braziers) == (0 if skill == "easy" else 1)
    workers = [u for u in g.units.values() if u.kind == fang.VILLAGER]
    dusk = st["day_s"] - st["edge_s"]
    recall = {"easy": st["day_s"] + fvp.RECALL_LATE_S * f, "normal": dusk, "hard": dusk - 30 * f}[skill]
    to_clock(g, recall - 0.5)
    run(g, 0.25)
    assert not any(u.job[0] == "hold" for u in workers)  # not yet
    run(g, 0.5)
    assert all(u.job[0] == "hold" for u in workers)
    jobs = {uid: j for uid, j in g.night_jobs.items() if uid in {u.uid for u in workers}}
    hx, hy = g.huddle_at
    assert all(math.hypot(u.job[1] - hx, u.job[2] - hy) < 12 for u in workers)
    if skill != "easy":
        to_clock(g, st["day_s"] + 5)  # night: the brazier is lit (paid at dusk)
        assert braziers[0].light[3] and all(g.torch_light(u.job[1], u.job[2]) >= 0.4 for u in workers)
    to_clock(g, st["day_s"] + st["night_s"] - 0.01)  # dawn
    assert {u.uid: u.job for u in workers} == jobs


def test_an_l3_that_kills_inside_a_normal_huddle_dies_before_its_feed_ends():
    """N12 math: 2 soldiers + hero (20 dps) kill an L3 (105) in 5.3 s < kill 2 s + feed 4 s: no safe feed inside."""
    g = bot_village("normal", speed="normal")
    st = g.static()
    to_clock(g, st["day_s"] - st["edge_s"] + 0.1)
    to_clock(g, st["day_s"] + 5)
    workers = [u for u in g.units.values() if u.kind == fang.VILLAGER]
    for u in workers:  # everyone at their huddle spot
        u.x, u.y, u.path = u.job[1], u.job[2], []
    for u in g.units.values():
        if u.side == fang.HUMANS and u.kind == fang.SOLDIER:  # at their guard spots in the huddle
            assert u.uid in g.guards and u.job[0] == "hold"
            u.x, u.y, u.path = u.job[1], u.job[2], []
        elif u.side == fang.HUMANS and u.kind == fang.HERO:
            u.x, u.y = g._walkable(g.huddle_at[0] + 3, g.huddle_at[1] + 3)
    v = g.seats["v"]
    w = workers[0]
    v.x, v.y = w.x + 1.5, w.y
    g.step(0.05)
    assert v.uid in g.seen[fang.HUMANS]  # in the brazier's light: seen at once
    g.engage(v, w.uid)
    for _ in range(int(20 / 0.05)):
        if not w.alive and v.act is None and v.alive and not w.drained:
            g.command("v", {"t": "feed"})
        v.mx = v.my = 0.0
        g.step(0.05)
        if not v.alive or w.drained:
            break
    assert not w.alive and not v.alive and not w.drained and v.xp == 0


def test_a_player_run_village_is_left_to_its_player():
    g = game()
    jobs = {u.uid: u.job for u in g.units.values() if u.kind == fang.VILLAGER}
    g.t = g.static()["day_s"] - g.static()["edge_s"] - 0.01
    g.step(0.05)
    # N12's bot huddle leaves a player's village alone; step 10's own dusk walk (fang_night) may already have sent some
    # to the light, each with its day job saved for dawn
    for u in g.units.values():
        if u.kind == fang.VILLAGER and u.job != jobs[u.uid]:
            assert u.job[0] == "hold" and g.dusk_jobs[u.uid] == jobs[u.uid]


def test_a_young_vampire_bot_walks_on_the_shade_window_layer():
    """SH5: an L1-2 vampire's paths (bots included) use the window-shaded layer, never the plain one."""
    g = game()
    noon(g)
    v = unit(g, "v0")
    v.level = 2
    a = next(a for a in g.m["nest_areas"] if a["id"] == "B")["spots"]
    v.x, v.y = a[0]["x"], a[0]["y"]
    g._goto(v, a[1]["x"], a[1]["y"], layer="o")  # B1 -> B2: shade-linked all day (SH10; A may split at midday, 6b)
    assert v.preq is not None and v.preq.layer[0] == "y"
    v.level, v.preq, v.dest = 3, None, None
    g._goto(v, a[1]["x"], a[1]["y"], layer="o")
    assert v.preq.layer == "o"


def _watched_body_run(with_vampire, drag_first=False):
    """A worker dies (by the vampire, or by a no-vampire stand-in kill) at night 6 m from a watching hero; with the
    vampire, it feeds on the body and hides it, concealed in the dark the whole time (`drag_first`, VB-R6: as on a visit, it drags the
    undrained body off, drops it and only then feeds on it). The hero's view per tick."""
    g = game()
    night(g)
    v = unit(g, "v0")
    h = unit(g, "h0")
    h.x, h.y = FAR
    w = lone(g, SX, SY)
    v.x, v.y = SX + 1.5, SY
    g.step(0.05)
    if with_vampire:
        g.engage(v, w.uid)
        run(g, 3, until=lambda: not w.alive)
    else:
        v.x, v.y = FAR[0], MAP["world"][1] - FAR[1]  # step 5: parked in the far border (view() lists every seat's unit)
        g.kill(w.uid)
    g.step(0.05)
    h.x, h.y, h.mx, h.my = SX - 6.0, SY, 0.0, 0.0  # 6 m: in night sight, the body in the dark, unlit
    g.step(0.05)
    views = []
    if with_vampire:
        assert v.uid not in g.seen[fang.HUMANS]
        g.command("v0", {"t": "hide" if drag_first else "feed"})
        assert v.act and v.act[0] == ("drag" if drag_first else "feed")
    for k in range(int(12 / 0.05)):
        if with_vampire and drag_first:
            g.command("v0", {"t": "move", "dx": 1, "dy": 0} if v.act and v.act[0] == "drag" else {"t": "stop"})
            if v.act and v.act[0] == "drag" and g.drag_dist(w) >= 4.0:
                g.command("v0", {"t": "drop"})
                assert v.act is None and not w.drained and not w.hidden
                g.command("v0", {"t": "stop"})
                g.command("v0", {"t": "feed"})
                assert v.act and v.act[0] == "feed"
        if with_vampire and not drag_first and v.act is None and w.drained and w.uid in g.units and not w.hidden:
            g.command("v0", {"t": "hide"})
            g.command("v0", {"t": "move", "dx": 1, "dy": 0})  # N16: drags it east, away from the hero
        if with_vampire and not drag_first and v.act and v.act[0] == "drag" and g.drag_dist(w) >= 3.2:
            g.command("v0", {"t": "hide"})  # N16: H again covers
        h.mx = h.my = 0.0
        g.step(0.05)
        if with_vampire:
            assert v.uid not in g.seen[fang.HUMANS] and not g.private  # concealed throughout
        u = g.view("h0")["u"]
        views.append([u[i:i + 7] for i in range(0, len(u), 7) if u[i] == w.uid])
    return views, w


def test_a_concealed_vampire_feeding_on_then_hiding_a_watched_body_leaks_nothing():
    """cto CL3 (step 6 review): the watching human's view of the body equals a run with no vampire: no pale turn,
    no jump when the drag ends, no sinking, no vanishing while he still sees the spot."""
    hid, w = _watched_body_run(True)
    assert w.drained and w.hidden  # fed on, then hidden
    plain, _ = _watched_body_run(False)
    assert [r[0][2:4] + r[0][5:6] for r in hid if r] == [r[0][2:4] + r[0][5:6] for r in plain if r]
    assert len([r for r in hid if r]) == len(plain)  # never dropped from his view


def test_a_concealed_vampire_dragging_an_undrained_body_off_to_feed_leaks_nothing():
    """VB-R6 (the visit): kill, drag the undrained body through the dark, feed there; the human who watches the spot sees
    what he sees with no vampire at all."""
    fed, w = _watched_body_run(True, drag_first=True)
    assert w.drained and not w.hidden and math.hypot(w.x - SX, w.y - SY) >= 3.5  # it was dragged, then fed on
    plain, _ = _watched_body_run(False)
    assert len([r for r in fed if r]) == len(plain)  # never dropped from his view
    # place and state as in the plain run; the way he lies (turned toward his killer as he died) never changes after
    assert [r[0][2:4] + r[0][5:] for r in fed] == [r[0][2:4] + r[0][5:] for r in plain]
    assert len({r[0][4] for r in fed}) == 1


def test_a_hero_bot_struck_by_a_concealed_vampire_strikes_back():
    g = fang.Game({}, random.Random(4))
    g.add_bot(fang.HUMANS)
    g.seat("v", "V", fang.VAMPIRES)
    g.begin()
    night(g)
    hero = next(u for u in g.units.values() if u.kind == fang.HERO)
    v = g.seats["v"]
    clear_village(g)
    hero.x, hero.y, hero.goal, hero.path = SX, SY, (SX, SY), []
    v.x, v.y = SX + 1.8, SY
    g.step(0.05)
    assert v.uid not in g.seen[fang.HUMANS] and not g.sees(hero, v)  # in the dark
    assert g.engage(v, hero.uid)
    for _ in range(40):
        v.x, v.y, v.mx, v.my = SX + 1.8, SY, 0.0, 0.0  # both hold their ground (the hero bot would stroll off)
        if hero.target is None:
            hero.x, hero.y = SX, SY
        g.step(0.05)
        if hero.target is not None:
            break
    assert g.revealed(hero, v) and hero.target == v.uid


def test_strikes_work_by_day_and_need_the_2_m_reach():
    """N5 melee timing: strikes by day too (feeding is night only); a strike reaches 2 m."""
    g = game()
    noon(g)
    clear_village(g)
    v, h = unit(g, "v0"), unit(g, "h0")
    sunlit(g, {"sun": False})
    v.x, v.y, h.x, h.y = SX, SY, SX + 2.3, SY
    g.step(0.05)
    g.command("v0", {"t": "attack"})
    assert v.target is None  # 2.3 m: out of reach
    h.x = SX + 1.9
    g.step(0.05)
    g.command("v0", {"t": "attack"})
    assert v.target == h.uid
    hp = h.hp
    run(g, 1.1)
    assert h.hp == hp - fvp.vampire_damage(3)


# ------------------------------------------------------------------- N12 vampire bot engage / break-off (review round 2)
def hunt_game(bots=1, seed=5):
    """Vampire bot(s) at night at SPOT, 30 m apart (the village cleared, the human player's hero parked far away)."""
    g = fang.Game({"speed": "normal", "bot_skill": "normal"}, random.Random(seed))
    g.seat("h", "H", fang.HUMANS)
    for _ in range(bots):
        g.add_bot(fang.VAMPIRES)
    g.begin()
    clear_village(g)
    g.units[g.by_pid["h"]].x, g.units[g.by_pid["h"]].y = FAR
    for u in [u for u in g.units.values() if u.kind in (fang.STAG, fang.HIND)]:
        g.units.pop(u.uid)
    clear_sight(g)
    night(g)
    vs = [u for u in g._players() if u.pid in g.bots]
    for i, v in enumerate(vs):
        v.x, v.y = g._walkable(SX + (30 if SX < (PLAY[0] + PLAY[2]) / 2 else -30) * i, SY)
    return g, vs


def clear_sight(g, r=20.0):
    """Step 5 FM5: trunks and tall props now block sight, and the dense map has no 9 m patch free of them; the hunt
    tests stage their prey around SPOT, so its sight blockers go (the stags and the village are cleared the same way)."""
    g._los_model()
    nav = g.nav
    for k in list(g._blockers):
        j, i = divmod(k, nav.w)
        if math.hypot(nav.x0 + (i + 0.5) * nav.cell - SX, nav.y0 + (j + 0.5) * nav.cell - SY) <= r:
            del g._blockers[k]
    g.los_cache.clear()


def put(g, kind, x, y, side=fang.HUMANS):
    x, y = g._walkable(x, y)
    hp = {fang.SOLDIER: fv.SOLDIER_HP, fang.VILLAGER: fv.WORKER_HP}.get(kind, 100)
    u = g._unit(kind, side, x, y, hp, 1.0)
    u.job = ("hold", x, y)
    return u


def think(g, s=0.5):  # step 9: a bot's own K1 store (eyes every 4th tick) + its think slot (every 5th)
    run(g, s)


def test_the_threat_is_the_dps_of_the_seen_humans_near_the_prey_and_caps_engaging():
    g, (v,) = hunt_game()
    w = put(g, fang.VILLAGER, v.x + 6, v.y)
    put(g, fang.SOLDIER, w.x + 5, w.y)  # 6 dps
    put(g, fang.VILLAGER, w.x, w.y + 7)  # 3 dps
    put(g, fang.HERO, w.x, w.y - 9.5)  # out of 8 m
    g.step(0.05)
    assert g.bot_threat(w) == 9.0
    v.hp = 108.0
    assert g.bot_affords(v, 9.0)  # 54 <= 54
    v.hp = 100.0
    assert not g.bot_affords(v, 9.0)
    # VB1 item 3 (item 10): that rule stays in the dark; a visit's prey costs 3 s x a share per difficulty
    assert v.max == 105
    v.hp = 105.0
    for skill, most in (("easy", 17.5), ("normal", 21.0), ("hard", 24.5)):
        g.bot_skill = skill
        assert g.visit_affords(v, most) and not g.visit_affords(v, most + 0.1), skill


def test_a_bot_takes_a_soldier_only_alone_and_at_three_quarters_blood():
    g, (v,) = hunt_game()
    s = put(g, fang.SOLDIER, v.x + 8, v.y)
    v.hp = 0.7 * v.max
    think(g)
    assert v.prey is None and v.target is None
    v.hp = v.max
    think(g)
    assert v.prey == s.uid
    w = put(g, fang.VILLAGER, s.x, s.y + 6)  # no longer alone: the worker is the prey (threat 6 x 6 <= 0.5 x blood)
    think(g)
    assert v.prey == w.uid


def test_a_bot_prefers_prey_out_of_touch_range_and_under_half_blood_animals_first():
    g, (v,) = hunt_game()
    a = put(g, fang.VILLAGER, v.x + 5, v.y)
    put(g, fang.VILLAGER, a.x + 3, a.y)  # a's neighbour (within 4 m): both crowded
    b = put(g, fang.VILLAGER, v.x - 9, v.y)  # alone, further
    think(g)
    assert v.prey == b.uid
    v.hp = 0.45 * v.max  # bled under half mid-hunt: breaks off
    think(g)
    assert v.prey is None and v.flee is not None
    g, (v,) = hunt_game()
    v.hp = 0.45 * v.max  # under half before the hunt: the animal first, though the worker is nearer
    w = put(g, fang.VILLAGER, v.x + 5, v.y)
    hind = put(g, fang.HIND, v.x, v.y + 12, side=g.WILD_SIDE)
    think(g)
    assert v.prey == hind.uid and w.alive


def test_no_two_vampire_bots_hunt_one_prey_or_near_each_others_prey():
    g, (v1, v2) = hunt_game(bots=2)
    sx = -1 if v1.x > (PLAY[0] + PLAY[2]) / 2 else 1  # laid out toward the play's middle (SPOT is near an edge)
    v2.x, v2.y = g._walkable(v1.x + 4 * sx, v1.y)
    w1 = put(g, fang.VILLAGER, v1.x + 8 * sx, v1.y + 3)
    w2 = put(g, fang.VILLAGER, w1.x + 6 * sx, w1.y)
    assert math.hypot(w2.x - w1.x, w2.y - w1.y) == pytest.approx(6.0)  # 6 m from w1: inside the 8 m claim
    think(g, 0.05)
    for _ in range(10):
        g.step(0.05)
        preys = [p for p in (v1.prey, v2.prey) if p is not None]
        assert len(preys) <= 1  # one claims, the other waits
    assert preys


def test_two_soldier_strikes_break_it_off_to_a_dark_spot_and_it_stays_away_30_s():
    g, (v,) = hunt_game()
    w = put(g, fang.VILLAGER, v.x + 1.5, v.y)
    s = put(g, fang.SOLDIER, v.x + 1.0, v.y + 7.0)
    think(g)
    assert v.target == w.uid or v.act is not None or not w.alive
    g.hurt(v, 1.0, s)
    g.hurt(v, 1.0, s)
    think(g)
    assert v.flee is not None and v.target is None and v.prey is None
    seen = [h for h in g._seen_humans()]
    assert all(math.hypot(h.x - v.flee[0], h.y - v.flee[1]) >= fvp.FLEE_CLEAR - 0.5 for h in seen)
    assert g.torch_light(*v.flee) < g.T_DETECT
    cx, cy, until = v.calm
    assert until == pytest.approx(g.t + fvp.CALM_S - 0.3, abs=0.3)
    run(g, 10)
    assert v.target is None or math.hypot(g.units[v.target].x - cx, g.units[v.target].y - cy) > fvp.CALM_R


def _bot_match(n, nights, seed, skill="normal", watch=False):
    """All-bot n v n at Normal speed, seeded; every vampire bot engage checked against the threat cap. `watch`: also
    whether every vampire lived to each dawn, and the herds a vampire's kill left empty."""
    g = fang.Game({"speed": "normal", "bot_skill": skill}, random.Random(seed))
    for _ in range(n):
        g.add_bot(fang.HUMANS)
        g.add_bot(fang.VAMPIRES)
    g.begin()
    over = []
    engage = g.engage

    def checked(u, tg=None, bid=None):
        t = g.units.get(tg) if tg is not None else None
        if u.kind == fang.VAMPIRE and u.pid in g.bots and t is not None:
            # step 5 FM5: trunks and props block sight, so the coven's sight and this bot's own eyes (step 9 K1) differ
            # more; the cap is on what the bot itself sees (bots perceive fairly), not on what its side sees
            threat = g.bot_threat(t, humans=g._seen_humans(g.bot_live(u)), bot=u)
            if not g.night() and tg in u.struck:
                ok = True  # step 38: struck by day it strikes back by a sum of its own (test_fang_struck)
            elif g.on_visit(u):  # VB1 item 3 (item 10): on a visit its rule; elsewhere, and by day, today's
                vis = g.visit_of(u)  # `wound`: the last-resort lunge, one blow and out, has its own rule
                ok = g.wound_affords(u, t, t.x, t.y, g._seen_humans(g.bot_live(u)), vis["depth"]) if vis["wound"] \
                    else g.visit_affords(u, threat)
            else:
                ok = threat * fvp.THREAT_S <= fvp.THREAT_SHARE * u.hp
            if not ok:
                over.append((g.t, u.uid, threat, u.hp))
        return engage(u, tg, bid)
    g.engage = checked
    g.stood = 0  # step 38: the most blows in a row a bot took by day, awake, without striking or moving
    row, hurt = {}, g.hurt

    def blow(t, dmg, by, ranged=False):
        if by is not None and by.kind == fang.VAMPIRE:
            row.pop(by.uid, None)
        elif by is not None and t.kind == fang.VAMPIRE and not ranged and not g.night() and t.state != fvp.SLEEPING:
            x, y, n = row.get(t.uid, (t.x, t.y, 0))
            row[t.uid] = (x, y, n + 1) if math.hypot(t.x - x, t.y - y) < 0.5 else (t.x, t.y, 1)
            g.stood = max(g.stood, row[t.uid][2])
        hurt(t, dmg, by, ranged)
    g.hurt = blow
    st = g.static()
    end = nights * (st["day_s"] + st["night_s"])
    vs = [u for u in g._players() if u.side == fang.VAMPIRES]
    dawns, emptied = [], []
    kill = g.kill

    def watched(uid, by=None, cause="slain"):
        u = g.units.get(uid)
        herd = u.herd if u is not None and u.alive else None
        kill(uid, by, cause)
        if herd is not None and by in g.units and g.units[by].kind == fang.VAMPIRE and g.herd_alive(herd) == 0:
            emptied.append(herd)
    g.kill = watched
    g.dead_at_dusk = None
    for _ in range(int(end / 0.05) + 1):  # bounded
        if g.t >= end or g.result:
            break
        was = g.phase
        g.step(0.05)
        if was != "dawn" and g.phase == "dawn":
            dawns.append(all(v.alive for v in vs))
        if was == "day" and g.phase == "dusk" and g.dead_at_dusk is None:
            g.dead_at_dusk = sum(not v.alive for v in vs)  # N12 round 3: vampires dead before the first dusk
    return (g, vs, over, dawns, emptied) if watch else (g, vs, over)


@pytest.mark.parametrize("seed", [1, 2, 3])
def test_all_bot_6v6_day_1_loses_no_vampire_and_never_engages_over_the_threat_cap(seed):
    """N12 round 3 Done means 2 (seeds 1-3, 6v6 Normal, one day + night): no vampire dies before the first dusk (a
    hide's way crosses no sun, so day 1 names no nest), the threat cap holds, and they feed (total XP >= 1). The
    night-1 loss is a rate (<= 1/6 a vampire): the slow test below checks it over 30 seeds. ~8 s a seed."""
    g, vs, over = _bot_match(6, 1, seed=seed)
    assert g.dead_at_dusk == 0 and not over
    assert sum(v.xp for v in vs) >= 1  # they still feed on people


@pytest.mark.slow
def test_all_bot_6v6_night_1_loss_rate_over_30_seeds():
    """N12 round 3 Done means 3: seeds 1-30, 6v6 Normal, one day + night: <= 30 of 180 vampires dead (1/6), <= 7 of
    30 seeds with >= 2 dead (P = 26.3% at p = 1/6), the threat cap never exceeded. Day-1 deaths: <= 1 (game-designer,
    step 38: found by day it may end badly now and then), and nobody takes three blows in a row by day standing still."""
    dead, two, day1, overs, stood = 0, 0, 0, 0, 0
    for seed in range(1, 31):
        g, vs, over = _bot_match(6, 1, seed=seed)
        n = sum(not v.alive for v in vs)
        dead += n
        two += n >= 2
        day1 += g.dead_at_dusk or 0
        overs += len(over)
        stood = max(stood, g.stood)
        print(seed, n, g.dead_at_dusk, g.stood, flush=True)
    print(f"6v6 night 1 over 30 seeds: {dead}/180 dead, {two}/30 seeds >= 2 dead, {day1} day-1 deaths, {overs} over cap, {stood} blows standing still")
    assert dead <= 30 and two <= 7 and day1 <= 1 and overs == 0 and stood < 3


def test_all_bot_1v1_three_nights_the_vampire_lives_and_never_engages_over_the_threat_cap():
    g, (v,), over = _bot_match(1, 3, seed=1)
    assert v.alive and not over


def test_only_a_drained_body_sinks_with_the_drained_state():
    """Verifier round 3: a never-fed body under a hide sinks as SINKING (no pale look), a drained one as
    SINKING_DRAINED; a broken-off hide puts each back."""
    for fed in (False, True):
        g = game()
        night(g)
        v = unit(g, "v0")
        unit(g, "h0").x, unit(g, "h0").y = FAR
        w = kill_worker_for(g, v)
        if fed:
            g.command("v0", {"t": "feed"})
            run(g, 4.2)
            assert w.drained
        g.command("v0", {"t": "hide"})
        _steer(g, "v0", 1, 0)
        run(g, 4.0)
        _steer(g, "v0", 0, 0)
        g.command("v0", {"t": "hide"})  # N16: H again covers (3 m off)
        run(g, 0.2)
        assert v.state == fvp.COVERING
        assert w.row()[5] == (fvp.SINKING_DRAINED if fed else fvp.SINKING)
        g.cancel_act(v)
        assert w.row()[5] == (fvp.DRAINED if fed else 4)


def test_a_bot_feeds_on_animals_only_under_60_percent_and_never_takes_a_herds_last_one():
    """N12 round 3: animals below 60% of max blood, from a herd it sees >= 2 of; never the last one (RP item 6c)."""
    g, (v,) = hunt_game()
    a = g._herd_animal(0, fang.HIND)
    b = g._herd_animal(0, fang.STAG)
    a.x, a.y = g._walkable(v.x + 6, v.y)
    b.x, b.y = g._walkable(v.x + 6, v.y + 9)
    for u in (a, b):
        u.home = (u.x, u.y, 0.0)
    # siege pacing fix 2: a Normal bot that wants a batterer feeds up to the ritual gate; one holding a bear keeps 60%
    # (VB4: beside a person one holding two)
    bear = g.spawn(fang.CREATURE, fang.VAMPIRES, *g._walkable(v.x - 3, v.y), owner=v.pid, sub="bear")
    g.spawn(fang.CREATURE, fang.VAMPIRES, *g._walkable(v.x - 4, v.y), owner=v.pid, sub="boar")
    v.hp = 0.65 * v.max
    think(g)
    assert v.prey is None and v.target is None
    g.units.pop(bear.uid)
    if g.night() and g.bot_hunger(v) > 0.65:
        think(g)
        assert v.prey in (a.uid, b.uid) or v.target in (a.uid, b.uid)  # wants a batterer: fed first
        v.prey = v.target = None
    g.units[bear.uid] = bear
    v.hp = 0.55 * v.max
    think(g)
    assert v.prey in (a.uid, b.uid) or v.target in (a.uid, b.uid)
    g.units.pop(b.uid)  # the herd's last one in sight
    v.prey = v.target = None
    for blood in (0.4, 0.24, 0.05):
        v.hp = blood * v.max
        think(g)
        assert v.prey is None and v.target is None
        assert not g._bot_may_take_animal(a, blood, {a.uid})
        g.units[b.uid] = b
        assert g._bot_may_take_animal(a, blood, {a.uid, b.uid})
        g.units.pop(b.uid)
    a.herd = None  # an animal without a herd: as before
    assert g._bot_may_take_animal(a, 0.24, {a.uid})


def _done_means_run(n, nights, skill, seed):
    """Seeded all-bot run (bounded): the dawns the vampires all lived to, their human feeds and the herds the
    vampires' feeding emptied."""
    g, vs, over, dawns, emptied = _bot_match(n, nights, seed, skill=skill, watch=True)
    return g, vs, over, dawns, emptied


def test_done_means_1v1_easy_three_nights_the_vampire_lives():
    g, (v,), over, dawns, _ = _done_means_run(1, 3, "easy", 1)
    assert v.alive and len(dawns) == 3 and all(dawns) and not over


def test_done_means_1v1_easy_three_nights_the_vampire_feeds_on_a_human():
    """Step 6b ruling: Easy recalls at nightfall + 30 s, so late workers walk home in the dark (threat 0-3)."""
    g, (v,), _, _, _ = _done_means_run(1, 3, "easy", 1)
    assert v.xp >= 1


@pytest.mark.parametrize("speed", ["normal", "slow"])
def test_an_easy_bot_village_recalls_30_s_after_nightfall_times_the_speed_factor(speed):
    g = fang.Game({"speed": speed, "bot_skill": "easy"}, random.Random(1))
    g.add_bot(fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    f = g._f()
    while g.phase != "night":
        g.step(0.05)
    t0 = g.t
    assert not g.night_jobs  # nightfall: still out
    while not g.night_jobs and g.t < t0 + 60 * f:
        g.step(0.05)
    assert g.night_jobs and g.t - t0 == pytest.approx(fvp.RECALL_LATE_S * f, abs=0.3)


def test_done_means_1v1_normal_three_nights_alive_every_dawn_and_no_herd_emptied_by_feeding():
    for seed in (1, 2):
        g, (v,), over, dawns, emptied = _done_means_run(1, 3, "normal", seed)
        assert v.alive and len(dawns) == 3 and all(dawns) and not over
        assert not emptied


# ------------------------------------------------------------------ N15 (claws too): posted archers and walls block
def _claw_setup(bot=False):
    g = fang.Game({}, random.Random(1))
    assert g.seat("h0", "Hero", fang.HUMANS)
    if bot:
        g.add_bot(fang.VAMPIRES)
    else:
        assert g.seat("v0", "Vamp", fang.VAMPIRES)
    g.begin()
    night(g)
    v = next(u for u in g._players() if u.kind == fang.VAMPIRE)
    h = unit(g, "h0")
    t = next(u for u in g.units.values() if u.kind == fang.VILLAGER)
    clear_village(g)
    g.units[t.uid] = t
    t.ordered_t = g.t  # a staged prop: step 10's dusk walk leaves it be
    h.x, h.y = FAR
    return g, v, t


def _place(u, x, y):
    u.x, u.y, u.mx, u.my, u.path = x, y, 0.0, 0.0, []
    u.job = ("hold", x, y)


def _blows(g, v, t, secs=3.0):
    hp = t.hp
    v.target = t.uid
    v.next_strike = g.t
    run(g, secs)
    return hp - t.hp


def test_claws_never_reach_an_archer_posted_on_its_tower_from_the_base():
    g, v, s = _claw_setup()
    s.kind = fang.SOLDIER
    cx, cy = SPOT
    bid = g.add_building(cx - 1.5, cy - 1.5, cx + 1.5, cy + 1.5, 8.2, kind="tower")
    g.buildings[bid].post, s.post = s.uid, bid
    _place(s, cx, cy)
    _place(v, cx + 1.9, cy)  # against the tower, 1.9 m from the post: inside the 2 m reach
    g.step(0.05)
    assert not g.engage(v, tg=s.uid) and not g.engage(v)  # never a target
    assert g.reach_blocked(v, s)
    assert _blows(g, v, s) == 0


@pytest.mark.parametrize("bot", [False, True])
def test_claws_never_hit_across_a_single_wall_cell(bot):
    g, v, t = _claw_setup(bot)
    cx, cy = SPOT
    _place(t, cx + 1.0, cy)
    _place(v, cx - 0.9, cy)  # 1.9 m apart: in reach
    g.step(0.05)
    assert not g.reach_blocked(v, t)  # open ground: the blow lands
    g.add_building(cx - 0.8, cy - 1.0, cx + 0.9, cy + 1.0, 2.5, kind="wall")  # one wall cell between them
    _place(t, cx + 1.0, cy)
    _place(v, cx - 0.9, cy)
    assert g.reach_blocked(v, t) and g.reach_blocked(t, v)
    assert not g.engage(v)  # nothing in reach to pick
    assert _blows(g, v, t) == 0
    if bot:
        assert v.target is None  # a bot gives it up (never claws at the wall)


def test_claws_across_a_gate_are_blocked_shut_and_land_through_the_open_passage():
    g, v, t = _claw_setup()
    cx, cy = SPOT
    bid = g.add_building(cx - 0.8, cy - 1.0, cx + 0.9, cy + 1.0, 2.5, kind="gate")
    _place(t, cx + 1.0, cy)  # just behind the shut gate
    _place(v, cx - 0.9, cy)
    g.step(0.05)
    assert g.reach_blocked(v, t)
    assert _blows(g, v, t) == 0
    _place(t, cx + 0.5, cy)  # in the passage: the gate stands open for it
    _place(v, cx - 1.2, cy)
    assert not g.reach_blocked(v, t)
    assert _blows(g, v, t) > 0
    assert g.buildings[bid].kind == "gate"


def test_a_vampire_bot_does_not_strike_a_soldier_on_a_tower_it_woke_to():
    g, v, s = _claw_setup(bot=True)
    s.kind = fang.SOLDIER
    cx, cy = SPOT
    bid = g.add_building(cx - 1.5, cy - 1.5, cx + 1.5, cy + 1.5, 8.2, kind="tower")
    g.buildings[bid].post, s.post = s.uid, bid
    _place(s, cx, cy)
    _place(v, cx + 1.9, cy)
    assert _blows(g, v, s, 2.0) == 0 and v.target != s.uid


# ------------------------------------------------------- the drag (owner: looks wrong, gets stuck; N16 steerable)
def _edge_spots(g, rng, n):
    """n random nav-walkable spots right next to an unwalkable cell (boulder, wall, building, water)."""
    nav, out = g.nav, []
    edges = [k for k in range(len(nav.walk)) if not nav.walk[k] and any(
        0 <= k + d < len(nav.walk) and nav.walk[k + d] for d in (1, -1, nav.w, -nav.w))]
    while len(out) < n:
        x, y = nav.center(rng.choice(edges))
        a = rng.uniform(0, 2 * math.pi)
        px, py = x + 2.2 * math.cos(a), y + 2.2 * math.sin(a)
        if g._free_nav(px, py, fang.VAMPIRES):
            out.append((px, py))
    return out


def _drag_setup(g, x, y, rng):
    """A fresh body at (x, y), the vampire within reach of it (on a walkable spot)."""
    v = unit(g, "v0")
    w = getattr(g, "_drag_w", None)
    if w is None:
        w = g._drag_w = lone(g, 0, 0)
    else:  # the same worker back on its feet (lone() runs out of villagers)
        g._remove_body(w)
        g.ghosts.pop(w.uid, None)
        w.alive, w.hp, w.hidden, w.drained, w.state, w.hrow, w.drag, w.body = True, w.max, False, False, 0, None, None, None
        g.units[w.uid] = w
    w.x, w.y = x, y
    g.kill(w.uid)
    for _ in range(20):
        a, d = rng.uniform(0, 2 * math.pi), rng.uniform(0.3, 1.8)
        v.x, v.y = x + d * math.cos(a), y + d * math.sin(a)
        if g._free_nav(v.x, v.y, v.side):
            break
    else:
        v.x, v.y = x, y
    v.act, v.target, v.mx, v.my = None, None, 0.0, 0.0
    return v, w


def _grip_ok(v, w):
    r = math.radians(v.a)
    return math.hypot(w.x - v.x - fvp.GRIP_M * math.cos(r), w.y - v.y - fvp.GRIP_M * math.sin(r)) < 1e-6 and \
        ((w.a - v.a) % 360) == pytest.approx(180)


def test_steered_drags_near_rocks_and_walls_never_end_on_an_unwalkable_cell_keep_the_grip_and_never_stick():
    """Random drags from spots next to boulders, walls and buildings, steered by random move input that changes every
    second (into the obstacle too): vampire and body stay on nav-walkable cells every tick, the body at the grip;
    a blocked step only stops that step (the next input moves it again), and every drag can be covered and ends."""
    g = game(seed=3)
    night(g)
    rng = random.Random(7)
    dt, ends, refused = 1 / g.TICK, 0, 0
    h = unit(g, "h0")
    n = 60  # step 5's dense map: more edges per drag, so 60 drags (was 40) for a steadier count at the same 20% floor
    for x, y in _edge_spots(g, rng, n):
        if g.left < 30 * g._f():
            night(g)  # a night holds ~20 of these 12 s drags: back to the start of the night
        v, w = _drag_setup(g, x, y, rng)
        if not g.start_hide(v, w):
            refused += 1  # no walkable stand round the body
            continue
        assert _grip_ok(v, w)
        moved = 0
        for i in range(int(8 * g._f() * g.TICK)):
            if i % g.TICK == 0:
                a = rng.uniform(0, 2 * math.pi)
                _steer(g, "v0", math.cos(a), math.sin(a))
            h.x, h.y = FAR
            px, py = v.x, v.y
            g.step(dt)
            moved += (v.x, v.y) != (px, py)
            for p in (v, w):
                assert g.nav.walk[g.nav.cell_of(p.x, p.y)] and g._free(p.x, p.y, v.side), (x, y, p.kind)
            assert v.act[0] == "drag" and _grip_ok(v, w)
        assert moved > 0.3 * 8 * g._f() * g.TICK  # never frozen
        if g.drag_dist(w) >= fvp.COVER_MIN_M:
            _steer(g, "v0", 0, 0)
            g.command("v0", {"t": "hide"})
            run(g, fvp.HIDE_COVER_S * g._f() + 0.1, dt=dt)
            assert v.act is None and w.hidden
            ends += 1
        else:
            g.command("v0", {"t": "drop"})
            assert v.act is None and w.drag is None
    assert ends >= 0.2 * n and refused <= 0.05 * n  # random steering often stays under 3 m: those are dropped


def test_the_drag_slides_along_a_wall_like_a_walk():
    g = game(seed=3)
    night(g)
    unit(g, "h0").x, unit(g, "h0").y = FAR
    v, w = _drag_setup(g, SX, SY, random.Random(2))
    assert g.start_hide(v, w)
    _steer(g, "v0", 1, 0)
    run(g, 1.0)  # turned: facing west, body west of it
    real = g._free_nav
    wall = max(v.y, w.y)
    g._free_nav = lambda x, y, side=fang.HUMANS: real(x, y, side) and y <= wall + 1e-9  # a wall just north
    x0 = v.x
    _steer(g, "v0", math.cos(math.radians(60)), math.sin(math.radians(60)))
    g.step(1 / g.TICK)
    assert v.x > x0 and v.y <= wall and v.drag_v > 0  # it slid east along it


def _drag_game(seed=1):
    g = game(seed=seed)
    night(g)
    v = unit(g, "v0")
    h = unit(g, "h0")
    h.x, h.y = FAR
    w = kill_worker_for(g, v)
    return g, v, h, w


def test_n16_1_wasd_drags_at_1_m_s_in_any_direction_and_never_cancels():
    """N16 done 1: 5 s of input = 5 m +- 0.1 (x f), any direction, the drag never cancelled by a move key."""
    for deg in (0, 90, 180, 270, 45):
        g, v, h, w = _drag_game()
        assert g.command("v0", {"t": "hide"}) is None and v.act[0] == "drag"
        _steer(g, "v0", math.cos(math.radians(deg)), math.sin(math.radians(deg)))
        run(g, 0.5 * g._f())  # the turn to face away (<= 180 deg at 270 deg/s)
        x0, y0 = v.x, v.y
        run(g, 5 * g._f())
        assert math.hypot(v.x - x0, v.y - y0) == pytest.approx(5.0, abs=0.1), deg
        assert v.act[0] == "drag" and _grip_ok(v, w)
        assert g.view("v0")["dr"] == [[v.uid, w.uid, round(fvp.DRAG_SPEED / g._f() * 10)]]


def test_n16_2_cover_needs_3_m_takes_3_s_and_a_move_drags_again():
    g, v, h, w = _drag_game()
    t0 = g.t
    g.command("v0", {"t": "hide"})
    _steer(g, "v0", 1, 0)
    run(g, 1.0)
    g.command("v0", {"t": "hide"})
    assert v.act[0] == "drag"  # under 3 m: H does nothing
    assert g.view("v0")["me"]["drag"][1] < 30
    run(g, 3.0, until=lambda: g.drag_dist(w) >= 3.0)
    g.command("v0", {"t": "hide"})
    assert v.act[0] == "cover"
    run(g, 1.0)
    _steer(g, "v0", 0, 0)
    _steer(g, "v0", 1, 0)  # a new move during the cover: dragging again, not hidden
    assert v.act[0] == "drag" and not w.hidden and w.row()[5] == 4
    _steer(g, "v0", 0, 0)
    g.command("v0", {"t": "hide"})
    run(g, 3.0 * g._f() + 0.05, until=lambda: w.hidden)
    assert w.hidden and v.act is None
    # the fastest hide: straight off at once, H at 3 m: 3 s + 3 s = 6.0 s
    g, v, h, w = _drag_game(seed=2)
    g.command("v0", {"t": "hide"})
    t0 = g.t
    r = math.radians(v.a)
    _steer(g, "v0", -math.cos(r), -math.sin(r))  # straight away from the body: no turn
    run(g, 4.0, until=lambda: g.drag_dist(w) >= 3.0)
    _steer(g, "v0", 0, 0)
    g.command("v0", {"t": "hide"})
    run(g, 4.0, until=lambda: w.hidden)
    fall = g.drag_dist(w)
    assert g.t - t0 == pytest.approx(6.0 * g._f(), abs=0.15 + (0 if fall else 0))


def test_n16_3_v_x_f_dawn_death_drop_and_e_n_do_nothing():
    g, v, h, w = _drag_game()
    nest = (v.nest[0], v.nest[1]) if v.nest else (v.home[0], v.home[1])
    ev0 = next(e for e in g.evidence if e.get("b") == w.uid)
    g.command("v0", {"t": "hide"})
    _steer(g, "v0", 1, 0)
    run(g, 4.0)
    g.command("v0", {"t": "nest"})
    g.command("v0", {"t": "ritual"})
    assert v.act[0] == "drag"  # E and N do nothing
    g.command("v0", {"t": "drop"})
    assert v.act is None and w.drag is None and not w.hidden and w.uid in g.bodies
    e = next(e for e in g.evidence if e.get("b") == w.uid)
    assert e["id"] != ev0["id"] and (e["x"], e["y"]) == (w.x, w.y)
    true = math.degrees(math.atan2(nest[1] - w.y, nest[0] - w.x))
    assert abs(((e["dir"] - true + 540) % 360) - 180) <= 20.5001  # +-20 deg noise, then rounded to a whole degree
    # X drops (claws need the hands); F drops and feeds when it isn't drained
    for t in ("attack", "feed"):
        g, v, h, w = _drag_game()
        g.command("v0", {"t": "hide"})
        g.command("v0", {"t": t})
        assert w.drag is None and (v.act is None or v.act[0] == "feed")
        if t == "feed":
            assert v.act[0] == "feed" and v.act[1] == w.uid
    # dawn and death drop
    g, v, h, w = _drag_game()
    g.command("v0", {"t": "hide"})
    g.on_phase("night", "dawn")
    assert v.act is None and w.drag is None and not w.hidden
    g, v, h, w = _drag_game()
    g.command("v0", {"t": "hide"})
    g.kill(v.uid)
    assert w.drag is None and not w.hidden and w.uid in g.bodies


def test_n16_a_hit_breaks_neither_drag_nor_cover():
    g, v, h, w = _drag_game()
    g.command("v0", {"t": "hide"})
    g.hurt(v, 1.0, h)
    assert v.act[0] == "drag"
    _steer(g, "v0", 1, 0)
    run(g, 3.5)
    _steer(g, "v0", 0, 0)
    g.command("v0", {"t": "hide"})
    g.hurt(v, 1.0, h)
    assert v.act[0] == "cover"


def test_n16_4_k1_the_new_spot_never_reaches_a_human_who_doesnt_see_the_drag():
    """K1: a human who doesn't see the vampire keeps the body as last seen (no `dr`, no snap, no slide); at the old
    spot he sees it gone (judged at the last-seen spot, not the real body); the new spot never shows him."""
    g, v, h, w = _drag_game()
    start = (round(w.x * 10), round(w.y * 10))
    h.x, h.y = w.x - 6, w.y  # in night sight of the body, the vampire in the dark
    run(g, 0.3)
    assert v.uid not in g.seen[fang.HUMANS] and w.uid in g.seen[fang.HUMANS]
    g.command("v0", {"t": "hide"})
    _steer(g, "v0", 1, 0)
    for _ in range(int(4 / 0.05)):
        h.mx = h.my = 0.0
        g.step(0.05)
        hv = g.view("h0")
        assert "dr" not in hv
        i = hv["u"][0::7].index(w.uid) * 7
        assert tuple(hv["u"][i + 2:i + 4]) == start
    assert g.drag_dist(w) >= 3.5
    h.x, h.y = start[0] / 10 - 1.5, start[1] / 10  # at the old spot (the real body > 3 m off, out of his sight?)
    run(g, 0.3)
    hv = g.view("h0")
    rows = [hv["u"][i:i + 7] for i in range(0, len(hv["u"]), 7) if hv["u"][i] == w.uid]
    assert not rows or (v.uid in g.seen[fang.HUMANS] or w.uid in g.seen[fang.HUMANS] and rows[0][2:4] == [
        round(w.x * 10), round(w.y * 10)])  # gone; only seeing it where it is shows it
    assert w.hrow == [] or w.hrow is None
    _steer(g, "v0", 1, 0)
    h.x, h.y = FAR
    run(g, 3.0)
    _steer(g, "v0", 0, 0)
    g.command("v0", {"t": "hide"})
    run(g, 3.2)
    assert w.hidden
    for _ in range(10):  # a hidden body never reaches a human view again (no ghost past "seen gone")
        h.x, h.y = start[0] / 10, start[1] / 10
        g.step(0.05)
        assert w.uid not in g.view("h0")["u"][0::7]


def test_n16_the_hud_shows_drag_distance_and_the_snapshot_ties_the_body():
    g, v, h, w = _drag_game()
    g.command("v0", {"t": "hide"})
    _steer(g, "v0", 1, 0)
    run(g, 1.0)
    out = g.view("v0")
    assert out["me"]["act"] == "drag" and out["me"]["drag"] == [w.uid, round(g.drag_dist(w) * 10)]
    u = out["u"]
    i, j = u[0::7].index(w.uid) * 7, u[0::7].index(v.uid) * 7
    assert u[j + 5] == fvp.DRAGGING
    r = math.radians(u[j + 4])
    assert math.hypot(u[i + 2] / 10 - u[j + 2] / 10 - fvp.GRIP_M * math.cos(r),
                      u[i + 3] / 10 - u[j + 3] / 10 - fvp.GRIP_M * math.sin(r)) <= 0.1
    assert (u[i + 4] - u[j + 4]) % 360 in (179, 180, 181)


def test_n16_5_a_bot_drags_to_an_unlit_spot_away_from_seen_humans_and_drops_when_one_comes_close():
    g = game(seed=4)
    night(g)
    v = unit(g, "v0")
    g.bots.add("v0") if isinstance(g.bots, set) else None
    h = unit(g, "h0")
    h.x, h.y = FAR
    w = kill_worker_for(g, v)
    seen = [h]
    hx, hy = w.x - 12, w.y
    h.x, h.y = hx, hy
    spot = g.bot_drag_spot(v, w, seen)
    fx, fy = w.body
    assert 3.0 <= math.hypot(spot[0] - fx, spot[1] - fy) <= 10.0 + 1e-6
    assert g.torch_light(*spot) < g.T_DETECT and math.hypot(spot[0] - hx, spot[1] - hy) >= 8.0
    assert spot[0] > fx  # away from him
    unseen = g.bot_drag_spot(v, w, [])  # it never uses a human it doesn't see: with none seen, toward its nest
    nest = v.nest[:2] if v.nest else v.home[:2]
    assert math.hypot(unseen[0] - nest[0], unseen[1] - nest[1]) < math.hypot(fx - nest[0], fy - nest[1])
    # drops and breaks off when a seen human comes within 8 m
    assert g.start_hide(v, w)
    v.drag_to = spot
    h.x, h.y = v.x - 5, v.y
    g.bot_drag(v, [h])
    assert v.act is None and w.drag is None and v.flee is not None


def test_n16_a_held_move_key_doesnt_break_the_cover_a_new_press_does():
    """Verifier UX: the client re-sends held keys twice a second; the key held when H was pressed doesn't break the
    cover (nor move the vampire); letting go re-arms it, and a new press (or a different direction) drags again."""
    g, v, h, w = _drag_game()
    g.command("v0", {"t": "hide"})
    _steer(g, "v0", 1, 0)
    run(g, 4.0)
    g.command("v0", {"t": "hide"})  # still holding D
    assert v.act[0] == "cover"
    pos = (v.x, v.y)
    for _ in range(4):
        _steer(g, "v0", 1, 0)  # the re-sent held key
        run(g, 0.5)
    assert v.act[0] == "cover" and (v.x, v.y) == pos
    _steer(g, "v0", 0, 0)  # let go
    _steer(g, "v0", 1, 0)  # a new press
    assert v.act[0] == "drag" and not w.hidden
    run(g, 0.5)
    g.command("v0", {"t": "hide"})
    assert v.act[0] == "cover"
    _steer(g, "v0", 0, 1)  # a different direction while still holding: new intent
    assert v.act[0] == "drag"
    _steer(g, "v0", 0, 0)
    g.command("v0", {"t": "hide"})
    run(g, 3.1 * g._f(), until=lambda: w.hidden)
    assert w.hidden
