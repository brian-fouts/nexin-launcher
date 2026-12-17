"""Of Fire and Fang exact shade (cto SH7 / CL1, fang_shade) and the watcher leak rule (K2 / CL3)."""
import json
import math
import random
import statistics
import time

import pytest

from arcade.games import fang, fang_crowns, fang_maps, fang_shade, fang_sun
from arcade.tests.test_fang import game, max_load, noon, place, uids, unit

DAY = fang_maps.DAY_S
TIMES = {"dawn": 0.02, "morning": 0.25, "noon": 0.5, "afternoon": 0.75, "dusk": 0.98}


def bare(m=None):
    """The default map with every caster removed and the ground flat: one test caster at a time."""
    m = dict(m or fang_maps.MAPS[fang_maps.DEFAULT_MAP])
    h = dict(m["height"])
    h["data"] = [0] * len(h["data"])
    m.update(trees=[], crowns=[], occluders=[], height=h)
    return m


def shadow_points(s, cx, cy, sun, r, n=200):
    """n points evenly round a circle of radius r about the caster: the shaded ones."""
    pts = [(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    return [(x, y) for x, y in pts if s.in_shade(x, y, sun)]


@pytest.mark.parametrize("when", list(TIMES))
def test_a_single_box_casts_its_shadow_away_from_the_sun(when):
    """5 times of day x 200 points: the shade of one 6 m box falls west at dawn, north at noon, east at dusk."""
    s = fang_shade.Shade(bare())
    cx, cy = 300.0, 300.0
    s.add_box("box", cx - 2, cy - 2, cx + 2, cy + 2, 6.0)
    sun = fang_sun.sun_at(TIMES[when] * DAY)
    length = 6.0 / math.tan(math.radians(sun[1]))
    shaded = shadow_points(s, cx, cy, sun, 2.5 + 0.5 * length)  # a ring half way along the shadow, past the box
    assert shaded, when
    mx = statistics.mean(x - cx for x, _ in shaded)
    my = statistics.mean(y - cy for _, y in shaded)
    sx, sy, _ = fang_sun.sun_vector(*sun)
    # every shaded point lies on the far side of the box from the sun
    assert all((x - cx) * sx + (y - cy) * sy < 0 for x, y in shaded), when
    if when == "dawn":
        assert mx < -5 and abs(my) < abs(mx) / 3  # west (the sun rises in the east)
    elif when == "noon":
        assert my > 2 and abs(mx) < my / 3  # north (the sun is south)
    elif when == "dusk":
        assert mx > 5 and abs(my) < abs(mx) / 3  # east (the sun sets in the west)
    # longer at a low sun: the shadow of 6 m reaches ~ 6 / tan(el) beyond the box
    far = max(math.hypot(x - cx, y - cy) for x, y in shaded)
    assert far <= length + 2 * math.sqrt(8) + 1
    assert not shadow_points(s, cx, cy, sun, length + 2 * math.sqrt(8) + 1)  # nothing beyond the shadow's tip


def test_shade_matches_the_crown_proxy_the_client_draws():
    """A tree's shade is exactly its crown proxy's (fang_crowns.ray_hits, mirrored by the client's casters)."""
    m = bare()
    m["trees"], m["crowns"] = [[300.0, 300.0, 1.0]], [fang_crowns.crown(300.0, 300.0, 1.0)]
    s = fang_shade.Shade(m)
    shape, z, rh, rv = m["crowns"][0][1], m["crowns"][0][4], m["crowns"][0][5], m["crowns"][0][6]
    cx, cy = 300.0 + m["crowns"][0][2], 300.0 + m["crowns"][0][3]
    rng = random.Random(5)
    hits = 0
    for when in TIMES.values():
        sun = fang_sun.sun_at(when * DAY)
        d = fang_sun.sun_vector(*sun)
        for _ in range(200):
            x, y = 300.0 + rng.uniform(-40, 40), 300.0 + rng.uniform(-40, 40)
            want = fang_crowns.ray_hits(shape, cx, cy, z, rh, rv, x, y, fang_shade.LIFT, *d)
            assert s.in_shade(x, y, sun) == want
            hits += want
    assert hits >= 10  # the samples did reach the shadow


def test_night_is_all_shade_and_shade_ignores_casters_beyond_reach():
    s = fang_shade.Shade(bare())
    s.add_box("b", 300, 300, 304, 304, 4.0)
    assert s.in_shade(10, 10, (270.0, fang_sun.NIGHT_EL))
    assert not s.in_shade(10, 10, (90.0, 30.0))
    s.remove("b")
    assert not s.in_shade(298, 302, fang_sun.sun_at(0.02 * DAY))


def test_buildings_cast_once_placed():
    g = noon(game())
    x, y = 354.0, 215.0
    assert not g.shaded(x, y)
    az, el = g.sun
    sx, sy, _ = fang_sun.sun_vector(az, el)
    bx, by = x + sx / math.hypot(sx, sy) * 3, y + sy / math.hypot(sx, sy) * 3  # 3 m toward the sun
    g.add_building(bx - 1, by - 1, bx + 1, by + 1, 8)  # 8 m: a 6.7 m noon shadow
    assert g.shaded(x, y)


def test_only_vampires_cost_shade_rays_and_the_gate_keeps_a_still_one_cheap():
    g = noon(game(humans=2))
    v = place(g, "v0", 300, 455)
    place(g, "h0", 302, 455)
    place(g, "h1", 125, 125)
    g.shade.asked = 0
    g._sight()
    assert g.shade.asked == 1  # the one vampire; heroes and villagers use the sun value
    assert unit(g, "h0").light == fang.SUN_LIGHT and v.light == fang.DEEP_LIGHT
    for _ in range(3):
        g._sight()  # standing still, the sun turned < 0.1 degree
    assert g.shade.asked == 1
    place(g, "v0", 354, 215)
    g._sight()
    assert g.shade.asked == 2 and v.light == fang.SUN_LIGHT


def day_load():
    g = max_load()
    g.t = 0.25 * DAY * fang_maps.time_factor(g.speed) + 0.1  # mid-morning, long-ish shadows
    g.step(0.05)
    assert g.phase == "day"
    return g


def test_shade_rays_cost_at_most_a_third_of_a_millisecond_a_tick_at_max_load():
    """cto SH7: <= 0.3 ms of shade per tick (every vampire moving, so the gate never helps)."""
    g = day_load()
    vamps = [u for u in g.units.values() if u.kind == fang.VAMPIRE]
    assert len(vamps) == 6
    rng = random.Random(2)
    per = []
    for el in (fang_sun.EL_MIN, 30.0, fang_sun.EL_MAX):
        sun = (120.0, el)
        pts = [g._walkable(rng.uniform(100, 500), rng.uniform(150, 500)) for _ in range(len(vamps) * 20)]
        best = math.inf
        for _ in range(3):
            t0 = time.process_time()
            for x, y in pts:
                g.shade.in_shade(x, y, sun)
            best = min(best, (time.process_time() - t0) * 1000 / 20)
        per.append(best)
    print(f"\nfang shade ms/tick (6 vampires) at el 8/30/50: {[round(p, 3) for p in per]}")
    assert max(per) <= 0.3


# ------------------------------------------------------------------ K2 / CL3: watchers
def test_a_watcher_of_a_match_with_people_never_receives_a_unit():
    g = game(humans=2, vampires=1)
    v = place(g, "v0", 307, 455)
    place(g, "h0", 309, 455)
    for _ in range(40):
        g.step(1 / g.TICK)
        w = g.view(None)
        assert w["u"] == [] and "me" not in w
        assert "clock" in w and "phase" in w
        assert f"{v.uid}," not in json.dumps(w["u"])
    g.kill(v.uid)
    g.step(1 / g.TICK)
    assert g.result and uids(g.view(None))  # over: the watcher may see the board


def test_a_watcher_still_gets_nothing_while_a_bot_stands_in_for_a_player():
    g = game(humans=1, vampires=1)
    g.stand_in("v0", True)
    g.stand_in("h0", True)
    g.step(1 / g.TICK)
    assert g.view(None)["u"] == []


def test_watch_bots_shows_every_unit():
    g = fang.Game({}, random.Random(1))
    g.add_bot(fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    g.step(1 / g.TICK)
    assert g.bots_only() and len(uids(g.view(None))) == len(g.units)
