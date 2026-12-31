"""Of Fire and Fang, the owner's feedback of 2026-12-31 (docs/arcade/of-fire-and-fang.md "Feedback 2026-12-31"): the town
at night, the bell by day, archers on their towers, locked gates, a vampire that comes back. (Follow: test_fang_followers.)"""
import math
import random

import pytest

from arcade.games import fang, fang_maps
from arcade.games import fang_village as fv
from arcade.tests.test_fang_village import at, unit, villagers


def match(seed=1):
    """The owner's: one person's village, a vampire bot."""
    g = fang.Game({"speed": "normal", "bot_skill": "normal"}, random.Random(seed))
    assert g.seat("h0", "Ada", fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    return g


def quiet():
    """One person's village; the vampire is a player who does nothing, and no beast roams."""
    g = fang.Game({"speed": "normal"}, random.Random(1))
    assert g.seat("h0", "Ada", fang.HUMANS) and g.seat("v0", "Vlad", fang.VAMPIRES)
    g.begin()
    for u in list(g.units.values()):
        if u.kind == fang.CREATURE:
            g.units.pop(u.uid)
    return g


def to(g, t, dt=0.05):
    while g.t < t:
        g.step(dt)


def why(g):
    return [e["c"] for e in g.fx if e.get("k") == "noorder"]


def out_far(g):
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    r = fang_maps.enclosure_r(g.s0)
    return [u for u in villagers(g) if u.leader is None and math.hypot(u.x - vx, u.y - vy) > r + 1.0]


def tower(g):
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    free = [(vx + dx, vy + dy) for dx in range(-14, 16, 2) for dy in range(-14, 16, 2) if g.can_place("tower", vx + dx, vy + dy) is None]
    x, y = max(free, key=lambda p: min(math.dist(p, (s.x, s.y)) for s in villagers(g, fang.SOLDIER)))  # not beside a soldier
    return g.place_building("tower", x, y, done=True)


# ------------------------------------------------------------------------------------------- the town at night
def test_with_no_light_burning_everybody_still_comes_into_the_town():
    g = quiet()
    opens, fall, dawn = g._night_times()
    g.t = opens - 60.0
    g.res["wood"] = 0
    g._burn = lambda: [lt.__setitem__(3, 0) for lt in g.lights]  # nothing to pay the torches with
    g._burn()
    g._side_sees_buildings(fang.HUMANS)
    to(g, fall + 25.0)
    assert not g.lit_spots().spots
    assert out_far(g) == [] and all(u.job[0] == "hold" for u in villagers(g))
    assert len({(u.job[1], u.job[2]) for u in villagers(g)}) == len(villagers(g))  # each a place of its own
    to(g, fall + 60.0)
    assert out_far(g) == []
    g.t = dawn - 0.01
    g.step(0.05)
    assert any(u.job[0] == "gather" for u in villagers(g))  # back to work


@pytest.mark.parametrize("when", [-20.0, 10.0])
def test_an_order_at_nightfall_is_one_load_then_home(when):
    g = quiet()
    _, fall, _ = g._night_times()
    g.t = fall + when
    g.step(0.05)
    w = villagers(g, fang.VILLAGER)[0]
    h = unit(g, "h0")
    at(g, "h0", w.x + 1, w.y)
    node = g._nearest_node("wood", h.x, h.y)
    g.command("h0", {"t": "cmd", "v": [w.uid], "c": "gather", "tgt": {"id": node["i"]}})
    assert w.job == ("gather", node["i"])
    had = g.res["wood"]
    for _ in range(int(150 / 0.05)):
        g.step(0.05)
        if w.uid in g.dusk_jobs:
            break
    assert g.res["wood"] > had and g.dusk_jobs[w.uid] == ("gather", node["i"])
    to(g, g.t + 20.0)
    assert w not in out_far(g) and w.job[0] == "hold"


# ------------------------------------------------------------------------------------------- the gates
def lock(g, pid="h0"):
    g.fx, g._follow_t = [], {}
    g.command(pid, {"t": "order", "o": "lock"})


def gate(g):
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    x, y = next((vx + dx, vy + dy) for dx in range(-14, 16, 2) for dy in range(-14, 16, 2) if g.can_place("gate", vx + dx, vy + dy) is None)
    return g.place_building("gate", x, y, done=True)


def test_the_gates_lock_at_night_only_with_a_gate_and_open_at_dawn():
    g = quiet()
    opens, fall, dawn = g._night_times()
    gate(g)
    lock(g)
    assert why(g) == ["lock_day"] and not g.gates_locked and "lock" not in g.view("h0")
    g.t = fall + 5.0
    g.step(0.05)
    lock(g)
    assert g.gates_locked and g.view("h0")["lock"] == 1 and why(g) == []
    lock(g)
    assert not g.gates_locked
    lock(g)
    g.t = dawn - 0.01
    g.step(0.05)
    assert not g.gates_locked
    g2 = quiet()
    g2.t = fall + 5.0
    g2.step(0.05)
    lock(g2)
    assert why(g2) == ["no_gate"] and not g2.gates_locked


def test_locked_everybody_comes_in_whatever_was_ordered_and_nobody_is_sent_out():
    g = quiet()
    _, fall, _ = g._night_times()
    gate(g)
    g.t = fall + 5.0
    g.step(0.05)
    a, b, c = villagers(g, fang.VILLAGER)[:3]
    vx = g.m["village"]["x"]
    c.x, c.y = g._walkable(vx + fang_maps.enclosure_r(g.s0) + 4, g.m["village"]["y"])
    c.job, c.ordered_t = ("hold", c.x, c.y), g.t  # told to guard out there
    at(g, "h0", a.x + 1, a.y)
    node = max(g.nodes, key=lambda n: math.hypot(n["x"] - a.x, n["y"] - a.y))
    send = {"t": "cmd", "v": [a.uid], "c": "gather", "tgt": {"id": node["i"]}}
    g.command("h0", send)
    assert a.job == ("gather", node["i"])
    g._take(unit(g, "h0"), b)
    lock(g)
    to(g, g.t + 1.0)
    assert a.job[0] == "hold" and g.dusk_jobs[a.uid] == ("gather", node["i"])
    assert c.uid in g.dusk_jobs and g._in_town(*c.job[1:])
    assert b.job[0] == "follow"  # whoever follows a hero goes with them
    g.fx, g._follow_t = [], {}
    g.command("h0", send)
    assert why(g) == ["locked"] and a.job[0] == "hold"
    lock(g)
    g._follow_t = {}
    g.command("h0", send)
    assert a.job == ("gather", node["i"])


def test_a_vampire_player_neither_locks_the_gates_nor_hears_of_it():
    g = quiet()
    gate(g)
    g.t = g._night_times()[1] + 5.0
    g.step(0.05)
    lock(g, "v0")
    assert not g.gates_locked
    lock(g)
    assert g.gates_locked and "lock" not in g.view("v0")


# ------------------------------------------------------------------------------------------- archers
def test_a_free_bowman_climbs_a_finished_tower_by_himself_and_stays_there_at_night():
    g = quiet()
    b = tower(g)
    to(g, 30.0)
    v = g.units[b.post]
    assert v.kind == fang.SOLDIER and v.post == b.bid and (v.x, v.y) == (b.cx, b.cy)
    g.t = g._night_times()[1] - 1.0
    to(g, g._night_times()[1] + 5.0)
    assert b.post == v.uid


def test_no_bowman_a_player_leads_or_placed_is_taken_for_a_tower():
    g = quiet()
    h = unit(g, "h0")
    s = villagers(g, fang.SOLDIER)
    g._take(h, s[0])
    for v in s[1:]:
        at(g, "h0", v.x + 1, v.y)
        g._follow_t = {}
        g.command("h0", {"t": "cmd", "v": [v.uid], "c": "guard", "tgt": {"x": v.x - 3, "y": v.y}})
    b = tower(g)
    for v in s:  # out of a posted guard's own reach of the tower
        assert math.hypot(v.x - b.cx, v.y - b.cy) > fv.POST_R
    to(g, 20.0)
    assert b.post is None and s[0].leader == h.uid


# ------------------------------------------------------------------------------------------- the bell
def test_by_day_the_bell_rings_only_for_a_foe_that_means_harm():
    g = quiet()
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    x, y = next((vx + dx, vy + dy) for dx in range(-8, 10, 2) for dy in range(-8, 10, 2) if g.can_place("bell", vx + dx, vy + dy) is None)
    bell = g.place_building("bell", x, y, done=True)
    w = villagers(g)[0]
    w.x, w.y = g._walkable(bell.cx + 2, bell.cy + 2)
    e = g._unit(fang.CREATURE, fang.VAMPIRES, bell.cx + fv.BELL_SEE + 15, bell.cy, 80, 3.0)
    g.sees = lambda a, t: True
    g.seen[fang.HUMANS] = {e.uid}
    rung = []
    g.ring = lambda b, force=False, foe=None: rung.append(foe)
    g.phase = "day"
    g._bells()
    assert rung == []  # far off and after nobody
    e.target = w.uid
    g._bells()
    assert rung == [e]
    e.target, e.x = None, bell.cx + fv.BELL_SEE - 2
    g._bells()
    assert rung == [e, e]  # in the town
    g.t = g._night_times()[1] + 5.0
    g.phase = "night"
    e.x = bell.cx + fv.BELL_SEE + 15
    g._bells()
    assert len(rung) == 3  # at night whoever is seen


# ------------------------------------------------------------------------------------------- the vampire
@pytest.mark.parametrize("seed", [1, 2])
def test_the_bot_comes_back_all_night_and_kills_no_more_than_its_aim(seed):
    g = match(seed)
    _, fall, _ = g._night_times()
    g.t = fall - 60.0
    v = next(u for u in g.units.values() if u.kind == fang.VAMPIRE)
    blows, note = [], g.visit_blow
    g.visit_blow = lambda u, by: (blows.append(g.t - fall) if by is v else None, note(u, by))[1]
    to(g, fall + 235.0)
    late = [t for t in blows if t > 100.0]
    assert blows[0] < 100.0 and late and max(blows) > 140.0, blows
    assert g.night_kills.get(1, 0) <= g.aim_tonight()
    assert all(b.done for b in g.buildings.values() if b.kind == "storehouse")
