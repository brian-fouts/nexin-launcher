"""Of Fire and Fang step 4b (docs/arcade/of-fire-and-fang.md Plan v1 4b; cto docs/tech/of-fire-and-fang.md T1, N1-N3,
S1-S2, caps): catalog + lobby, clock + speed scaling, the sun, movement, win check, per-side views, acts, budgets."""
import json
import math
import random
import statistics

import platform
import time
import types
import pytest

from arcade import catalog
from arcade.games import fang, perception, fang_maps, fang_sun
from arcade.tests.timing import cpu_ms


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


def compact(o):
    return len(json.dumps(o, separators=(",", ":")))


# ---------------------------------------------------------------------------------------------- catalog + lobby
def test_catalog_entry_lobby_grid_and_settings():
    spec = catalog.GAMES["of-fire-and-fang"]
    assert spec.name == "Of Fire and Fang" and spec.module == "fang" and spec.players == (1, 12)
    assert spec.lobby["teams"] == ["Humans", "Vampires"] and spec.lobby["seats"] == 12 and spec.lobby["bots"] == "seat"
    keys = {f["key"]: f for f in spec.schema}
    assert keys["speed"]["choices"] == ["slow", "normal", "fast"] and keys["speed"]["default"] == "normal"
    assert keys["bot_skill"]["choices"] == ["easy", "normal", "hard"] and keys["bot_skill"]["default"] == "normal"
    assert spec.env_prefix == "OF_FIRE_AND_FANG"
    assert spec.game_class() is fang.Game


def test_seats_put_players_on_their_side_and_a_side_nobody_took_gets_a_bot():
    g = fang.Game({}, random.Random(1))
    g.seat("a", "A", fang.HUMANS)
    g.add_bot(fang.HUMANS)
    g.begin()
    sides = sorted(u.side for u in g._players())
    assert sides == [0, 0, 1]  # a vampire bot joined the empty side
    assert unit(g, "a").kind == fang.HERO
    vamp = next(u for u in g._players() if u.side == fang.VAMPIRES)
    assert vamp.kind == fang.VAMPIRE and vamp.pid in g.bots


def test_vampires_start_in_different_nest_areas_and_hp_scales_with_the_odds():
    g = game(humans=6, vampires=3)
    spots = {(unit(g, f"v{i}").x, unit(g, f"v{i}").y) for i in range(3)}
    areas = {a["id"] for a in g.m["nest_areas"] for s in a["spots"] if (s["x"], s["y"]) in spots}
    assert areas == {"A", "B", "C"}
    # N2/N5: (60 + 15 x 3) x min(2, sqrt(6/3))
    assert unit(g, "v0").max == round(105 * math.sqrt(2))
    assert fang.vampire_hp(3, 1, 1) == 105 and fang.vampire_hp(3, 6, 1) == 210 and fang.vampire_hp(3, 1, 6) == 105


def test_bad_lobby_settings_fall_back_to_the_defaults():  # S2 lobby settings
    for bad in ({"speed": "warp"}, {"speed": 3}, {"speed": None}, {"bot_skill": "god"}, {"bot_skill": ["hard"]}):
        g = fang.Game(bad, random.Random(1))
        assert g.speed == "normal" and g.bot_skill == "normal"
    g = fang.Game({"speed": "fast", "bot_skill": "hard"}, random.Random(1))
    assert g.speed == "fast" and g.bot_skill == "hard"


# ---------------------------------------------------------------------------------------------- clock (N1, N3)
@pytest.mark.parametrize("speed,f", [("slow", 1.5), ("normal", 1.0), ("fast", 0.6)])
def test_clock_phases_scale_with_speed(speed, f):
    at = lambda t: fang.clock_at(t * f, speed)  # noqa: E731
    assert at(0)[0] == "dawn" and at(19.9)[0] == "dawn"
    assert at(20)[0] == "day" and at(279.9)[0] == "day"
    assert at(280)[0] == "dusk" and at(299.9)[0] == "dusk"
    assert at(300)[0] == "night" and at(539.9)[0] == "night"
    assert at(540) == ("dawn", pytest.approx(20 * f), 2)
    assert at(100)[1] == pytest.approx(180 * f)  # day phase: 180 s to dusk


def test_view_carries_the_clock_and_never_the_map():  # N2, N3
    g = game(settings={"speed": "fast"})
    g.step(0.05)
    v = g.view("h0")
    assert {"phase", "clock", "day"} <= set(v) and not {"map_id", "map_hash", "speed"} & set(v)  # N1c: the static has them
    for pid in ("h0", "v0", None):
        assert g.static(pid)["map_id"] == "fang-vale" and g.static(pid)["map_hash"] == fang_maps.map_hash(fang_maps.MAPS["fang-vale"])
    assert g.static("h0")["speed"] == "fast" and v["phase"] == "dawn"
    for k in ("height", "trees", "canopy", "occluders"):
        assert k not in json.dumps(v)
    st = g.static()
    assert st["day_s"] == pytest.approx(180) and st["night_s"] == pytest.approx(144) and st["edge_s"] == pytest.approx(12)


def test_night_falls_once_as_a_global_event():
    g = game()
    g.t = 299.9
    g.step(0.05)
    g.step(0.05)
    night = [e for e in g.fx if e["k"] == "phase"]
    assert night == [{"k": "phase", "p": "night"}]
    assert g.fx_visible("h0", night[0]) and g.fx_visible("v0", night[0])


# ---------------------------------------------------------------------------------------------- the sun (owner 2026-12-17)
def test_sun_rises_east_crosses_south_at_noon_sets_west_and_is_down_at_night():
    az, el = fang_sun.sun_at(0.0)
    assert az == pytest.approx(90) and el == pytest.approx(fang_sun.EL_MIN)
    az, el = fang_sun.sun_at(150.0)
    assert az == pytest.approx(180) and el == pytest.approx(fang_sun.EL_MAX)
    az, el = fang_sun.sun_at(299.99)
    assert az == pytest.approx(270, abs=0.1) and el == pytest.approx(fang_sun.EL_MIN, abs=0.1)
    assert fang_sun.sun_at(400.0)[1] < 0
    # every speed: the same arc over the scaled day
    assert fang_sun.sun_at(150 * 1.5, "slow") == pytest.approx(fang_sun.sun_at(150.0))
    assert fang_sun.sun_at(150 * 0.6, "fast") == pytest.approx(fang_sun.sun_at(150.0))
    x, y, z = fang_sun.sun_vector(180, 45)
    assert x == pytest.approx(0, abs=1e-9) and y == pytest.approx(-math.sqrt(0.5)) and z == pytest.approx(math.sqrt(0.5))


def noon(g):
    """Set the clock to noon (step 6a: at dawn's 10 degree sun the forest's shadows cover the whole village)."""
    g.t = 0.5 * fang_maps.DAY_S * fang_maps.time_factor(g.speed) - 0.05
    g.step(0.05)
    return g


def sunny(g):
    """Open flat ground in the village clearing, 12 m east of the village centre (step 5 map: sun from noon on)."""
    return g.m["village"]["x"] + 12.0, g.m["village"]["y"]


def deep_wood(g):
    """The Deep Wood's first spot (nest area C): deep shade under its crowns all day."""
    s = next(a for a in g.m["nest_areas"] if a["id"] == "C")["spots"][0]
    return s["x"], s["y"]


def one_crown(g):
    """Beside C2 (the Deep Wood's hollow tree, its clearing 6b): one crown between it and the noon sun."""
    s = next(a for a in g.m["nest_areas"] if a["id"] == "C")["spots"][1]
    return s["x"] + 2.5, s["y"] - 1.0


def test_the_game_keeps_the_sun_and_asks_shade_with_it():
    g = game()
    g.step(0.05)
    assert g.sun == pytest.approx(fang_sun.sun_at(g.t))
    assert g.shaded(*sunny(g))  # dawn (10 degrees, sun due east): the east forest's shadow reaches the village
    noon(g)
    assert g.sun == pytest.approx(fang_sun.sun_at(g.t))
    # under the Deep Wood crowns: shade by day; open ground east of the village at noon: sun; night: shade everywhere
    assert g.shaded(*one_crown(g)) and g.shaded(*deep_wood(g)) and not g.shaded(*sunny(g))
    assert fang_sun.in_shade(g.shade, *sunny(g), (270.0, -20.0))


def test_sun_samples_cover_every_speed_for_the_frontend_mirror():
    s = fang_sun.samples()
    assert {x["speed"] for x in s} == {"slow", "normal", "fast"} and len(s) == 75
    assert any(x["el"] < 0 for x in s) and any(x["el"] > 40 for x in s)


# ---------------------------------------------------------------------------------------------- movement (S1, S2)
@pytest.mark.parametrize("speed", ["slow", "normal", "fast"])
def test_hero_walks_three_metres_a_second_at_normal_and_speed_scales_it(speed):
    g = game(settings={"speed": speed})
    h = unit(g, "h0")
    x0 = h.x
    g.command("h0", {"t": "move", "dx": 1, "dy": 0})
    for _ in range(20):
        g.step(0.05)
    assert h.x - x0 == pytest.approx(3.0 / fang_maps.SPEEDS[speed], rel=1e-6)
    assert h.state == 1 and h.a == pytest.approx(0)
    g.command("h0", {"t": "stop"})
    g.step(0.05)
    assert h.state == 0


def test_vampire_runs_four_and_a_half_metres_a_second():
    g = game()
    v = unit(g, "v0")
    y0 = v.y
    g.command("v0", {"t": "move", "dx": 0, "dy": -1})  # out along its nest's way in (step 6b: walls behind it)
    for _ in range(20):
        g.step(0.05)
    assert y0 - v.y == pytest.approx(4.5)


def test_the_river_and_the_map_edge_stop_you():
    g = game()
    h = unit(g, "h0")
    h.x, h.y = g.m["village"]["x"], g.play[1] + 9.0  # the river runs along the play's south edge (its bank row)
    g.command("h0", {"t": "move", "dx": 0, "dy": -1})
    for _ in range(100):
        g.step(0.05)
    k = g.nav.cell_of(h.x, h.y)
    assert g.nav.walk[k] and not g.nav.water[k] and h.y > g.play[1]
    h.x, h.y = g._walkable(g.m["village"]["x"], g.play[3] - 5.0)
    g.command("h0", {"t": "move", "dx": 0, "dy": 1})
    for _ in range(100):
        g.step(0.05)
    assert h.y <= g.play[3]


def test_move_is_your_own_unit_only_and_garbage_is_a_no_op():  # S1 allowlist, S2 move
    g = game(humans=2)
    a, b = unit(g, "h0"), unit(g, "h1")
    g.command("h0", {"t": "move", "dx": 1, "dy": 0, "u": b.uid})  # someone else's unit
    assert (a.mx, a.my, b.mx, b.my) == (0, 0, 0, 0)
    for bad in (None, [], "move", {"t": "teleport", "x": 1}, {"t": "move", "dx": "nan", "dy": 1e9},
                {"t": ["move"]}, {"dx": 1}):
        g.command("h0", bad)
    assert a.mx == 0 and a.my == pytest.approx(1.0)  # the nan/huge one: clamped, normalized
    g.command("h0", {"t": "move", "dx": 1, "dy": 1})
    assert math.hypot(a.mx, a.my) == pytest.approx(1.0)
    g.command("nobody", {"t": "move", "dx": 1, "dy": 0})
    g.kill(a.uid)
    g.command("h0", {"t": "move", "dx": 1, "dy": 0})
    assert (a.mx, a.my) == (0, 0)


def test_a_player_cannot_steer_a_bot():
    g = fang.Game({}, random.Random(1))
    g.seat("h0", "H", fang.HUMANS)
    g.begin()
    vb = next(u for u in g._players() if u.side == fang.VAMPIRES)
    g.command(vb.pid, {"t": "move", "dx": 1, "dy": 0})
    assert vb.mx == 0 or vb.goal is not None  # the bot's own steering only (never the command's 1, 0 + no goal)


# ---------------------------------------------------------------------------------------------- win check
def test_humans_win_when_every_vampire_falls_and_vampires_when_every_human_does():
    g = game(humans=2, vampires=2)
    for i in range(2):
        g.kill(unit(g, f"v{i}").uid)
    g.step(0.05)
    assert g.result == "Humans won"
    s = g.summary()
    assert s["teams"][0]["name"] == "Humans" and s["teams"][0]["won"] and s["teams"][1]["note"] == "0 of 2 standing"
    g = game(humans=2, vampires=1)
    g.kill(unit(g, "h0").uid)
    g.step(0.05)
    assert g.result is None  # one hero still stands
    g.kill(unit(g, "h1").uid)
    g.step(0.05)
    assert g.result is None  # the villagers still stand (step 5)
    for u in list(g.units.values()):
        if u.side == fang.HUMANS:
            g.kill(u.uid)
    g.step(0.05)
    assert g.result == "Vampires won"
    g.command("v0", {"t": "move", "dx": 1, "dy": 0})
    assert unit(g, "v0").mx == 0  # over: no more acts


def test_a_villager_keeps_the_humans_alive():
    g = game()
    g.spawn(fang.VILLAGER, fang.HUMANS, 320, 200)
    g.kill(unit(g, "h0").uid)
    g.step(0.05)
    assert g.result is None


# ---------------------------------------------------------------------------------------------- sight per side (N11)
def place(g, pid, x, y):
    u = unit(g, pid)
    u.x, u.y, u.mx, u.my, u.goal = float(x), float(y), 0.0, 0.0, None
    return u


def uids(view):
    return {view["u"][i] for i in range(0, len(view["u"]), 7)}


def test_humans_see_their_day_sight_but_at_night_only_a_vampire_in_torchlight():
    g = noon(game())  # step 5: at dawn the forest shades the whole village; noon puts the clearing in the sun
    for u in list(g.units.values()):  # the hero's own eyes only (the villagers would share theirs)
        if u.kind in (fang.VILLAGER, fang.SOLDIER):
            g.kill(u.uid)
    day = fang.SIGHT[fang.HUMANS]["day"]["see"]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    hx, d = vx - 0.4 * (day - 5), day - 5  # both in the clearing, 5 m inside day sight
    h, v = place(g, "h0", hx, vy), place(g, "v0", hx + d, vy)
    g._sight()
    g.look_now()  # step 7: a player sees through its own eyes, updated in slices (cto K5)
    assert g.phase == "day" and v.uid in uids(g.view("h0"))  # day, in the sun, inside day sight
    g.t = 320.0
    g.step(0.0)
    # the torch ring lights the whole step 5 village: the dark is the open quarry glade east of it, between its rocks
    qx, qy = next((r["x"], r["y"]) for r in g.m["resources"] if r["kind"] == "stone" and not r.get("face"))
    place(g, "h0", qx + 2 - d, qy), place(g, "v0", qx + 2, qy)
    g._sight()
    g.look_now()  # step 7: a player sees through its own eyes, updated in slices (cto K5)
    assert g.torch_light(v.x, v.y) < fang.T_DETECT
    assert g.phase == "night" and v.uid not in uids(g.view("h0"))  # the same distance in the dark: unseen
    place(g, "v0", qx + 4 - d, qy)
    g._sight()
    g.look_now()  # step 7: a player sees through its own eyes, updated in slices (cto K5)
    assert v.uid not in uids(g.view("h0"))  # owner 2026-12-17: in the dark, even 2 m away, a vampire goes unseen
    lit = fang.SIGHT[fang.HUMANS]["night"]["lit"]
    lx, ly = g.lights[0][:2]
    ux, uy = (vx - lx) / math.hypot(vx - lx, vy - ly), (vy - ly) / math.hypot(vx - lx, vy - ly)  # across the village
    place(g, "v0", lx + 2 * ux, ly + 2 * uy)
    place(g, "h0", lx + (lit - 3) * ux, ly + (lit - 3) * uy)
    g._sight()
    g.look_now()  # step 7: a player sees through its own eyes, updated in slices (cto K5)
    assert v.lit and v.uid in uids(g.view("h0"))  # in a torch pool, 5 m inside the lit sight range
    place(g, "h0", lx + (lit + 6) * ux, ly + (lit + 6) * uy)
    g._sight()
    g.look_now()  # step 7: a player sees through its own eyes, updated in slices (cto K5)
    assert v.uid not in uids(g.view("h0"))


def test_a_vampire_hiding_in_shadow_next_to_a_human_is_left_out_of_their_view():  # owner 2026-12-17 leak test
    g = noon(game(humans=2))
    dx, dy = deep_wood(g)
    v = place(g, "v0", dx, dy)  # under the Deep Wood crowns: deep shade all day
    place(g, "h0", dx + 2, dy)
    place(g, "h1", g.play[0] + 5, g.play[1] + 5)
    g._sight()
    g.look_now()  # step 7: a player sees through its own eyes, updated in slices (cto K5)
    assert g.phase == "day" and g.shaded(v.x, v.y)
    assert v.light == pytest.approx(fang.DEEP_LIGHT) and fang.SHADE_LIGHT < fang.T_DETECT
    for pid in ("h0", "h1"):
        view = g.view(pid)
        assert v.uid not in uids(view) and f"{v.uid}, 1," not in json.dumps(view)
    assert not any(g.sees(unit(g, p), v) for p in ("h0", "h1"))  # the bots' check is the same
    sx, sy = sunny(g)
    place(g, "v0", sx, sy)  # out on sunlit open ground, 5 m from the hero
    place(g, "h0", sx + 5, sy)
    g._sight()
    g.look_now()  # step 7: a player sees through its own eyes, updated in slices (cto K5)
    assert v.light == fang.SUN_LIGHT and v.uid in uids(g.view("h0"))
    # the vampire's own side still sees it, and it sees the humans by its night vision rule
    assert v.uid in uids(g.view("v0"))


def test_light_level_follows_sun_shade_moon_and_torches():
    g = noon(game())
    g._sight()
    assert g.light_level(*sunny(g)) == fang.SUN_LIGHT and g.light_level(*deep_wood(g)) == fang.DEEP_LIGHT
    assert g.light_level(*one_crown(g)) == fang.SHADE_LIGHT  # one crown between it and the noon sun (C2's clearing, 6b)
    g.t = 320.0
    g.step(0.0)
    lx, ly = g.lights[0][:2]
    assert g.light_level(*one_crown(g)) == fang.MOON_LIGHT
    # N13: pool 1 - 0.6 (d / R)^2: 0.85 half way, T_DETECT 0.4 at the edge (inside the drawn pool = seen), then moon
    assert g.light_level(lx, ly) == 1.0 and g.light_level(lx + 5, ly) == pytest.approx(0.85)
    assert g.light_level(lx + fang.TORCH_R, ly) == pytest.approx(fang.T_DETECT)
    assert g.light_level(lx + fang.TORCH_R + 0.01, ly) == fang.MOON_LIGHT


def test_vampires_see_at_night_almost_as_humans_do_by_day():  # owner 2026-12-17: night vision
    g = game()
    g.t = 320.0
    g.step(0.0)
    see = fang.SIGHT[fang.VAMPIRES]["night"]["see"]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    place(g, "v0", vx - see / 2, vy)  # across the village clearing, 2 m inside the vampire's night sight
    h = place(g, "h0", vx + see / 2 - 2, vy)
    g._sight()
    g.look_now()
    assert h.uid in uids(g.view("v0"))
    assert g.sight_range(fang.VAMPIRES) >= 0.9 * fang.SIGHT[fang.HUMANS]["day"]["see"]
    assert g.sight_range(fang.HUMANS) == fang.SIGHT[fang.HUMANS]["night"]["see"] < g.sight_range(fang.HUMANS, lit=True)


def test_a_lone_unit_with_nothing_near_costs_no_pair_checks():  # T2
    g = game()
    place(g, "h0", 150, 500)
    place(g, "v0", 500, 150)
    for u in g.units.values():
        if u.side == fang.WILD:
            u.alive = False
    g._sight()
    assert g.pair_checks == 0


# ---------------------------------------------------------------------------------------------- caps
def test_spawns_lights_and_buildings_past_their_caps_are_no_ops():
    g = game()
    for _ in range(fang.MAX_VILLAGERS - sum(1 for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER))):
        assert g.spawn(fang.VILLAGER, fang.HUMANS, 320, 200)
    n = len(g.units)
    assert g.spawn(fang.VILLAGER, fang.HUMANS, 320, 200) is None and len(g.units) == n
    for _ in range(fang.CREATURES_PER_VAMPIRE):
        assert g.spawn(fang.CREATURE, fang.VAMPIRES, 300, 300, owner="v0")
    assert g.spawn(fang.CREATURE, fang.VAMPIRES, 300, 300, owner="v0") is None
    while sum(1 for u in g.units.values() if u.side == fang.WILD and u.alive) < fang.MAX_WILD:
        assert g.spawn(fang.STAG, fang.WILD, 215, 198)
    assert g.spawn(fang.HIND, fang.WILD, 215, 198) is None
    while len(g.lights) < fang.MAX_LIGHTS:
        assert g.add_light(300, 300)
    ver = g.static_version
    assert not g.add_light(300, 300) and g.static_version == ver
    for i in range(fang.MAX_BUILDINGS - len(g.buildings)):  # the storehouse and the starter torches count
        assert g.add_building(130 + (i % 40) * 3, 470 + (i // 40) * 3, 131 + (i % 40) * 3, 471 + (i // 40) * 3, 2)
    assert g.add_building(300, 300, 302, 302, 2) is None
    for i in range(fang.MAX_EVIDENCE + 5):
        g.add_evidence(300, 300 + i)
    assert len(g.evidence) == fang.MAX_EVIDENCE and g.evidence[0]["y"] == 305  # the oldest went first


# ---------------------------------------------------------------------------------------------- budgets (T1, N1)
def max_load(seed=7):
    """cto T1: 6v6 bots thinking, 60 villagers, 18 creatures + 30 wild, 200 buildings, 40 evidence, 32 lights, night."""
    g = fang.Game({}, random.Random(seed))
    for t in (0, 1):
        for _ in range(6):
            g.add_bot(t)
    g.begin()
    g.t = 320.0
    rng = random.Random(seed)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    while sum(1 for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)) < fang.MAX_VILLAGERS:
        u = g.spawn(fang.VILLAGER, fang.HUMANS, *g._walkable(vx + rng.uniform(-20, 20), vy + rng.uniform(-15, 15)))
        u.job = ("gather", rng.randrange(len(g.nodes)))  # step 5: every villager at work (paths, loads, deliveries)
    vamps = [u for u in g._players() if u.kind == fang.VAMPIRE]
    for i in range(fang.MAX_CREATURES):
        v = vamps[i % len(vamps)]
        u = g.spawn(fang.CREATURE, fang.VAMPIRES, *g._walkable(v.x + 3, v.y + 3), owner=v.pid)
        u.home = (vx, vy, 70.0)
    while sum(1 for u in g.units.values() if u.side == fang.WILD) < fang.MAX_WILD:
        p0, p1, p2, p3 = g.play  # step 5: the forest north of the village (was 160-480, 280-480 on the 640 m map)
        u = g.spawn(fang.CREATURE, fang.WILD, *g._walkable(rng.uniform(p0 + 5, p2 - 5), rng.uniform(vy + 25, p3 - 5)))
        u.home = (u.x, u.y, 30.0)
    for u in g.units.values():  # step 17a (VS-R21): 60 skilled villagers
        if u.sk is not None:
            for i in range(5):
                g.credit(u, i, 30.0 + 10.0 * ((u.uid + i) % 7))
    while len(g.lights) < fang.MAX_LIGHTS:
        a = rng.uniform(0, 2 * math.pi)
        g.add_light(vx + 25 * math.cos(a), vy + 25 * math.sin(a))
    p0, p1, p2, p3 = g.play
    stock = dict(g.res)
    g.res.update(wood=999, stone=999)
    fx, fy, ff = next((x, y, f) for r in range(6, 40, 3) for k in range(16) for f in range(4)  # step 18: a forge and its smith,
                      for x, y in [(vx + r * math.cos(k * math.pi / 8), vy + r * math.sin(k * math.pi / 8))]  # on nobody
                      if g.can_place("forge", x, y, f=f) is None)
    g.res.update(stock)
    smithy = g.place_building("forge", fx, fy, f=ff, done=True)
    g._side_sees_buildings(fang.HUMANS, only=[smithy], force=True)
    g.order_forge(None, [next(u for u in g.units.values() if u.kind == fang.VILLAGER)], smithy.bid)
    for i in range(fang.MAX_BUILDINGS - len(g.buildings)):  # a 3 m grid across the north of the play area
        bx, by = p0 + 3 + (i % 28) * 3, p3 - 24 + (i // 28) * 3
        g.add_building(bx, by, bx + 1, by + 1, 2)
    for i in range(fang.MAX_EVIDENCE):
        g.add_evidence(rng.uniform(p0, p2), rng.uniform(vy, p3))
    for _ in range(20):  # the first path requests are in flight (I2 budget), as in a running match
        g.step(0.05)
    return g


def test_fang_tick_at_max_load():
    def run():
        g = max_load()
        return [cpu_ms(lambda: g.step(1 / g.TICK)) for _ in range(40)]
    runs = [run() for _ in range(3)]
    ticks = [min(c) for c in zip(*runs)]
    med = statistics.median(ticks)
    g = max_load()
    print(f"\nfang max-load tick: median {med:.2f} ms, max {max(ticks):.2f} ms, units {len(g.units)}, "
          f"pair checks {g.pair_checks}")
    assert g.phase == "night" and len(g.lights) == 32 and len(g.buildings) == 200
    assert sum(1 for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)) == 60
    assert med <= 20.0  # CI
    for _ in range(8):
        g.step(1 / g.TICK)
    assert 0 < g.rays_peak <= perception.MAX_RAYS  # cto K5: <= 1 500 LOS walks a tick (step 7: 2.15 ms, 12 rays)
    if platform.system() == "Darwin":  # the owner's Mac (cto T1; step 7 with per-player knowledge: 2.15 ms median)
        if med > 3.0:  # cto I2b: the Mac budget is 3 ms; the gate asserts ~2x so a loaded Mac doesn't flake
            print(f"WARNING fang max-load tick {med:.2f} ms > 3 ms Mac budget")
        assert med <= 6.0


def test_dark_way_equals_the_2_m_sampled_torch_light_and_costs_under_0_2_ms_a_think():  # cto T1, step 6b round 3
    g = max_load()
    rng = random.Random(5)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]

    def ref(x0, y0, x1, y1):
        if not g.lights_on():
            return True
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) / 2))
        return all(g.torch_light(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) < g.T_DETECT for i in range(n + 1))
    assert g.lights_on()
    for k in range(3000):
        a = (vx + rng.uniform(-80, 80), vy + rng.uniform(-80, 80))
        b = a if k % 50 == 0 else (vx + rng.uniform(-80, 80), vy + rng.uniform(-80, 80))
        assert g._dark_way(*a, *b) == ref(*a, *b), (a, b)
    thinks, spent = [], []
    real_prey, real_dark = g._bot_prey, g._dark_way

    def prey(*a, **k):
        thinks.append(1)
        return real_prey(*a, **k)

    def dark(*a):
        t0 = time.perf_counter()
        out = real_dark(*a)
        spent.append(time.perf_counter() - t0)
        return out
    g._bot_prey, g._dark_way = prey, dark
    for _ in range(80):
        g.step(1 / g.TICK)
    per = 1000 * sum(spent) / max(1, len(thinks))
    print(f"\nfang dark way: {per:.3f} ms a bot think ({len(thinks)} thinks)")
    if platform.system() == "Darwin":
        if per > 0.2:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
            print(f"\nWARNING: dark way ms a think {per} over its 0.2 budget (cto I2b)")
        assert per <= 0.4


@pytest.mark.parametrize("side", [fang.HUMANS, fang.VAMPIRES])
def test_building_sight_on_the_unit_grid_equals_the_plain_loop_and_costs_under_0_3_ms(side):  # cto T1, 6b round 3
    g = max_load()
    for _ in range(5):
        g.step(1 / g.TICK)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    for k, u in enumerate([u for u in g.units.values() if u.side == fang.VAMPIRES][:6]):  # a few at the village edge
        u.x, u.y = g._walkable(vx - 20 + 8 * k, vy - fang_maps.RULES["clear_r"])  # step 5: the clearing's south edge
    g._sight()
    mem = g.vrows if side == fang.VAMPIRES else g.hrows
    mem.clear()
    g._side_sees_buildings(side)  # the grid
    grid = dict(mem)
    mem.clear()
    g._side_sees_buildings(side, only=list(g.buildings.values()))  # every unit of the side, one by one
    assert grid == mem and 0 < len(mem) < len(g.buildings)
    # the budget as work, not wall time (a loaded CI box can't turn it red): distance tests the grid pass runs
    grid_n, plain_n = _hypot_count(lambda: g._side_sees_buildings(side)), \
        _hypot_count(lambda: g._side_sees_buildings(side, only=list(g.buildings.values())))
    print(f"\nfang building sight side {side}: {grid_n} distance tests (unit by unit: {plain_n})")
    assert grid_n <= plain_n / 2 and grid_n <= 6 * len(g.buildings)
    ms = sorted(cpu_ms(lambda: g._side_sees_buildings(side)) for _ in range(15))
    if ms[7] > 0.3:  # cto I2b: the time budget, reported only (the work bound above is the gate)
        print(f"\nWARNING: building sight median ms {ms[7]:.3f} over its 0.3 budget (cto I2b)")


def _hypot_count(fn):
    """How many math.hypot calls fang's own code makes in fn() (its distance tests): a load-proof work measure."""
    real, n = math.hypot, [0]

    def hyp(*a):
        n[0] += 1
        return real(*a)
    shim = types.SimpleNamespace(**{k: getattr(math, k) for k in dir(math) if not k.startswith("_")})
    shim.hypot = hyp
    fang.math = shim
    try:
        fn()
    finally:
        fang.math = math
    return n[0]


def test_view_sizes_at_max_load():  # N1
    g = max_load()
    for _ in range(10):
        g.step(0.05)
    sizes = {pid: compact(g.view(pid)) for pid in g.by_pid}
    watcher = compact(g.view(None))
    first = max(sizes.values()) + compact(g.static())
    print(f"\nfang view bytes: player max {max(sizes.values())}, watcher {watcher}, first view + static {first}")
    assert max(sizes.values()) <= 6 * 1024 and watcher <= 6 * 1024
    assert first <= 48 * 1024


def test_catalog_settings_start_a_game_that_runs():
    spec = catalog.GAMES["of-fire-and-fang"]
    g = spec.game_class()({f["key"]: f["default"] for f in spec.schema}, random.Random(1))
    assert g.add_player("h1", "Human")
    g.begin()
    for _ in range(60):
        g.step(0.05)
    json.dumps(g.view("h1")), json.dumps(g.view(None)), json.dumps(g.static())


# ---------------------------------------------------------------------------------------------- N2 hash pair
# the same literal is pinned in arcade-frontend/src/games/fangLogic.ts (FANG_MAP_HASH, vitest fangMap.test.ts hashes
# fangMap.json); scripts/fang-map-export.py --check (test_shared_art.sh) keeps the file current
PINNED_MAP_HASH = "61189a72f1fd1c75"


def test_map_hash_pair_and_the_client_copy_size():
    import gzip
    m = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
    assert fang.MAP_HASH == fang_maps.map_hash(m) == PINNED_MAP_HASH
    assert len(gzip.compress(fang_maps.export_json(m))) <= 150 * 1024


# ---------------------------------------------------------------------------------------------- boulders (live 6a)
def test_a_boulder_blocks_walking_by_its_drawn_ellipse_not_its_box():
    from arcade.games import fang_crowns
    m = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
    nav = fang_maps.NavGrid(m)
    rocks = [(i, o) for i, o in enumerate(m["occluders"]) if o["kind"] == "rock"]
    # then the root hollows' low ellipsoids (step 6b: under fang_maps.HEADROOM they block walking too)
    roots = [o for o in m["occluders"] if o["kind"] == "root" and o["z0"] < fang_maps.HEADROOM]
    assert len(nav.rocks) == len(rocks) + len(roots) and roots
    for o, (ex, ey, rx, ry) in zip(roots, nav.rocks[len(rocks):]):
        cx, cy, _z, erx, ery, _rz = fang_maps.root_ellipsoid(o)
        assert (ex, ey) == (cx, cy) and rx == pytest.approx(erx + fang_maps.ROCK_BODY_R)
    for (i, o), (ex, ey, rx, ry) in zip(rocks, nav.rocks):
        fx, fy, frx, fry = fang_crowns.rock_footprint(i, o)
        assert (ex, ey) == (fx, fy) and rx == pytest.approx(frx + fang_maps.ROCK_BODY_R) and ry == pytest.approx(fry + fang_maps.ROCK_BODY_R)
        for k in nav._cells_in_rect(o["x0"] - 4, o["y0"] - 4, o["x1"] + 4, o["y1"] + 4):
            cx, cy = nav.center(k)
            inside = ((cx - ex) / rx) ** 2 + ((cy - ey) / ry) ** 2 <= 1
            if inside and not nav.water[k]:
                assert k in nav.rock_cells and not nav.walk[k]
        # the box's corners are outside the drawn rock (6b: the outcrop's two halves overlap). Step 5's small rocks
        # (2.4 m boxes) are nearly filled by the body-padded walk ellipse, so the corners are checked against the rock
        assert rx - frx == pytest.approx(fang_maps.ROCK_BODY_R)  # (the walk ellipse = drawn + body radius, above)
        for px, py in ((o["x0"] + 0.1, o["y0"] + 0.1), (o["x1"] - 0.1, o["y1"] - 0.1)):
            assert ((px - ex) / frx) ** 2 + ((py - ey) / fry) ** 2 >= 1


def test_wasd_slides_round_a_boulder_never_wedges():
    """live 6a: the vampire wedged against the west shoulder rock (its east flank, just inside the walk ellipse; the
    shoulder moved west in step 6b). From there every WASD direction either moves the walker (sliding along the rock)
    or presses straight into it; nobody ends inside a rock."""
    g = noon(game())
    hero = unit(g, "h0")
    p0, p1, p2, p3 = g.play  # step 5: the quarry rocks touch the play's east edge; take the first one off the edges
    ex, ey, rx, ry = next(r for r in g.nav.rocks if p0 + 5 < r[0] - r[2] and r[0] + r[2] < p2 - 5
                          and p1 + 5 < r[1] - r[3] and r[1] + r[3] < p3 - 5)
    sx, sy = ex + 0.97 * rx, ey + 0.2 * ry
    rock = g.nav.in_rock(sx, sy)
    assert rock is not None  # the spot is inside the walk ellipse (body radius): it gets pushed out
    ex, ey, rx, ry = rock
    for deg in range(0, 360, 45):
        hero.x, hero.y = sx, sy
        a = math.radians(deg)
        hero.mx, hero.my = math.cos(a), math.sin(a)
        x0, y0 = hero.x, hero.y
        for _ in range(40):
            g._move(hero, 0.05)
            assert g.nav.in_rock(hero.x, hero.y) is None, (deg, hero.x, hero.y)
        gx, gy = (x0 - ex) / rx ** 2, (y0 - ey) / ry ** 2
        head_on = -(hero.mx * gx + hero.my * gy) / math.hypot(gx, gy) > 0.95
        if not head_on:
            assert math.hypot(hero.x - x0, hero.y - y0) > 1.0, (deg, hero.x, hero.y)
    # pressing west along the rock's east flank (it curves away): the walker slides round it, not stopped
    hero.x, hero.y = ex + rx + 0.05, ey
    hero.mx, hero.my = -math.sqrt(0.5), math.sqrt(0.5)
    for _ in range(60):
        g._move(hero, 0.05)
    assert hero.y > ey + 2.0 and g.nav.in_rock(hero.x, hero.y) is None
