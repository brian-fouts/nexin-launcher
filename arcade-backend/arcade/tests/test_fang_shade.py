"""Of Fire and Fang exact shade (cto SH7 / CL1, fang_shade) and the watcher leak rule (K2 / CL3)."""
import json
import math
import random
import statistics
import time

import pytest

from arcade.games import fang, fang_crowns, fang_maps, fang_shade, fang_sun
from arcade.tests.test_fang import deep_wood, game, max_load, noon, place, sunny, uids, unit

DAY = fang_maps.DAY_S
_M = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
VX, VY = _M["village"]["x"], _M["village"]["y"]  # step 5: test casters stand at the village centre, inside the world
PLAY = _M["play"]
TIMES = {"dawn": 0.02, "morning": 0.25, "noon": 0.5, "afternoon": 0.75, "dusk": 0.98}


def bare(m=None):
    """The default map with every caster removed and the ground flat: one test caster at a time."""
    m = dict(m or fang_maps.MAPS[fang_maps.DEFAULT_MAP])
    h = dict(m["height"])
    h["data"] = [0] * len(h["data"])
    m.update(trees=[], crowns=[], occluders=[], height=h, nest_areas=[])  # step 5: the nest roofs are near the village
    return m


def shadow_points(s, cx, cy, sun, r, n=200):
    """n points evenly round a circle of radius r about the caster: the shaded ones."""
    pts = [(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    return [(x, y) for x, y in pts if s.in_shade(x, y, sun)]


@pytest.mark.parametrize("when", list(TIMES))
def test_a_single_box_casts_its_shadow_away_from_the_sun(when):
    """5 times of day x 200 points: the shade of one 6 m box falls west at dawn, north at noon, east at dusk."""
    s = fang_shade.Shade(bare())
    cx, cy = VX, VY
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
    m["trees"], m["crowns"] = [[VX, VY, 1.0]], [fang_crowns.crown(VX, VY, 1.0)]
    s = fang_shade.Shade(m)
    shape, z, rh, rv = m["crowns"][0][1], m["crowns"][0][4], m["crowns"][0][5], m["crowns"][0][6]
    cx, cy = VX + m["crowns"][0][2], VY + m["crowns"][0][3]
    rng = random.Random(5)
    hits = 0
    for when in TIMES.values():
        sun = fang_sun.sun_at(when * DAY)
        d = fang_sun.sun_vector(*sun)
        for _ in range(200):
            x, y = VX + rng.uniform(-40, 40), VY + rng.uniform(-40, 40)
            want = fang_crowns.ray_hits(shape, cx, cy, z, rh, rv, x, y, fang_shade.LIFT, *d)
            assert s.in_shade(x, y, sun) == want
            hits += want
    assert hits >= 10  # the samples did reach the shadow


def test_night_is_all_shade_and_shade_ignores_casters_beyond_reach():
    s = fang_shade.Shade(bare())
    s.add_box("b", VX, VY, VX + 4, VY + 4, 4.0)
    assert s.in_shade(10, 10, (270.0, fang_sun.NIGHT_EL))
    assert not s.in_shade(10, 10, (90.0, 30.0))
    s.remove("b")
    assert not s.in_shade(VX - 2, VY + 2, fang_sun.sun_at(0.02 * DAY))


def test_buildings_cast_once_placed():
    g = noon(game())
    x, y = sunny(g)
    assert not g.shaded(x, y)
    az, el = g.sun
    sx, sy, _ = fang_sun.sun_vector(az, el)
    bx, by = x + sx / math.hypot(sx, sy) * 3, y + sy / math.hypot(sx, sy) * 3  # 3 m toward the sun
    g.add_building(bx - 1, by - 1, bx + 1, by + 1, 8)  # 8 m: a 6.7 m noon shadow
    assert g.shaded(x, y)


def test_only_vampires_cost_shade_rays_and_the_gate_keeps_a_still_one_cheap():
    g = noon(game(humans=2))
    dx, dy = deep_wood(g)
    v = place(g, "v0", dx, dy)
    place(g, "h0", dx + 2, dy)
    place(g, "h1", g.play[0] + 5, g.play[1] + 5)
    g.shade.asked = 0
    g._sight()
    assert g.shade.asked == 1  # the one vampire; heroes and villagers use the sun value
    assert unit(g, "h0").light == fang.SUN_LIGHT and v.light == fang.DEEP_LIGHT
    for _ in range(3):
        g._sight()  # standing still, the sun turned < 0.1 degree
    assert g.shade.asked == 1
    place(g, "v0", *sunny(g))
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
        p0, p1, p2, p3 = g.play
        pts = [g._walkable(rng.uniform(p0, p2), rng.uniform(p1, p3)) for _ in range(len(vamps) * 20)]
        best = math.inf
        for _ in range(3):
            t0 = time.process_time()
            for x, y in pts:
                g.shade.in_shade(x, y, sun)
            best = min(best, (time.process_time() - t0) * 1000 / 20)
        per.append(best)
    print(f"\nfang shade ms/tick (6 vampires) at el 8/30/50: {[round(p, 3) for p in per]}")
    worst = max(per)
    if worst > 0.3:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: fang shade ms/tick {worst} over its 0.3 budget (cto I2b)")
    assert worst <= 0.6


# ------------------------------------------------------------------ K2 / CL3: watchers
def test_a_watcher_of_a_match_with_people_never_receives_a_unit():
    g = game(humans=2, vampires=1)
    dx, dy = deep_wood(g)
    v = place(g, "v0", dx, dy)
    place(g, "h0", dx + 2, dy)
    for _ in range(40):
        g.step(1 / g.TICK)
        w = g.view(None)
        assert w["u"] == [] and "me" not in w
        assert "clock" in w and "phase" in w
        assert f"{v.uid}," not in json.dumps(w["u"])
    g.kill(v.uid)
    g.step(1 / g.TICK)
    assert g.result and uids(g.view(None))  # over: the watcher may see the board


def test_a_watcher_still_gets_nothing_while_the_players_are_away():
    g = game(humans=1, vampires=1)
    g.set_connected("v0", False)
    g.set_connected("h0", False)
    assert not g.bots_only()
    g.step(1 / g.TICK)
    assert g.view(None)["u"] == []


def test_watch_bots_shows_every_unit():
    g = fang.Game({}, random.Random(1))
    g.add_bot(fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    g.step(1 / g.TICK)
    assert g.bots_only() and len(uids(g.view(None))) == len(g.units)


def test_boulders_cast_from_their_fitted_ellipsoid_and_ruins_from_their_box():
    """art 1.4c / art-director 6a: a round rock casts a round shadow (no box corners), on its base; ruins stay boxes."""
    m = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
    s = fang_shade.Shade(m)
    for i, o in enumerate(m["occluders"]):
        k = s.casters[("o", i)][0]
        assert k[0] == ("crown" if o["kind"] in ("rock", "root") else "box"), (i, o)  # a root hollow's ellipsoids (6b)
        if o["kind"] != "rock":
            continue
        cx, cy, cz, rx, ry, rz = fang_crowns.rock_proxy(i, o, fang_maps.ground(m, (o["x0"] + o["x1"]) / 2, (o["y0"] + o["y1"]) / 2))
        assert k[1] == fang_crowns.BOULDER and k[2:7] == (cx, cy, cz, rx, rz) and k[9] == ry
        # centred on its footprint within the drawn rock's lumps, and its bottom under the ground (on its base)
        assert abs(cx - (o["x0"] + o["x1"]) / 2) < 0.12 * (o["x1"] - o["x0"]) and abs(cy - (o["y0"] + o["y1"]) / 2) < 0.12 * (o["y1"] - o["y0"])
        assert cz - rz < fang_maps.ground(m, cx, cy)
        # straight up: under the middle is shade, the box's corner is sun
        z0 = fang_maps.ground(m, cx, cy) + fang_shade.LIFT
        assert fang_crowns.ray_hits(k[1], cx, cy, cz, rx, rz, cx, cy, z0, 0, 0, 1, ry)
        assert not fang_crowns.ray_hits(k[1], cx, cy, cz, rx, rz, o["x0"] + 0.2, o["y0"] + 0.2, z0, 0, 0, 1, ry)


def test_boulders_cast_a_smooth_ellipse_no_corners():
    """live 6a: a boulder's shadow has no corners. The ground shadow of the BOULDER caster under a low sun is an ellipse:
    its edge points, found by bisection along rays from the shadow's centre, fit one ellipse to a centimetre (no
    straight runs, no corners), unlike the 20-face polyhedron's."""
    m = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
    o = m["occluders"][0]
    cx, cy, cz, rx, ry, rz = fang_crowns.rock_proxy(0, o, 0.0)
    el = math.radians(20)
    d = (math.cos(el), 0.0, math.sin(el))  # sun due east, 20 degrees up: the shadow stretches west
    z0 = cz - rz * 1.01  # a plane just under the rock (on the real ground its own footprint joins the shadow)
    sc = (cx - (cz - z0) / math.tan(el), cy)  # the centre's shadow on that plane

    def edge(shape, a):
        ux, uy = math.cos(a), math.sin(a)
        lo, hi = 0.0, 60.0
        for _ in range(40):
            t = (lo + hi) / 2
            if fang_crowns.ray_hits(shape, cx, cy, cz, rx, rz, sc[0] + ux * t, sc[1] + uy * t, z0, *d, ry):
                lo = t
            else:
                hi = t
        return lo

    def off_ellipse(shape):
        # fit one conic A x^2 + B xy + C y^2 + D x + E y = 1 to the edge points (least squares) and return the worst
        # point's distance off it (metres): an ellipse fits a smooth shadow to millimetres, not a faceted one
        pts = []
        for a in range(0, 360, 3):
            t = edge(shape, math.radians(a))
            pts.append((math.cos(math.radians(a)) * t, math.sin(math.radians(a)) * t))
        rows = [(x * x, x * y, y * y, x, y) for x, y in pts]
        n = [[sum(r[i] * r[j] for r in rows) for j in range(5)] + [sum(r[i] for r in rows)] for i in range(5)]
        for i in range(5):  # Gauss-Jordan
            p = max(range(i, 5), key=lambda k: abs(n[k][i]))
            n[i], n[p] = n[p], n[i]
            for k in range(5):
                if k != i:
                    f = n[k][i] / n[i][i]
                    n[k] = [a - f * b for a, b in zip(n[k], n[i])]
        A, B, C, D, E = (n[i][5] / n[i][i] for i in range(5))
        worst = 0.0
        for x, y in pts:
            f = A * x * x + B * x * y + C * y * y + D * x + E * y - 1
            gx, gy = 2 * A * x + B * y + D, B * x + 2 * C * y + E
            worst = max(worst, abs(f) / math.hypot(gx, gy))
        return worst

    smooth, faceted = off_ellipse(fang_crowns.BOULDER), off_ellipse(fang_crowns.ELLIPSOID)
    assert smooth < 0.01, smooth
    assert faceted > 0.1, faceted  # what live showed: corners


def test_the_server_tests_the_drawn_polyhedra():
    """verifier 6a: the server's crown test is the faceted proxy the client draws (20-face icosahedron, 12-side cone)."""
    assert len(fang_crowns.ICO_PLANES) == 20 and len(fang_crowns.CONE_PLANES) == fang_crowns.CONE_SEGMENTS + 1
    # a vertical ray at 0.97 r: inside the smooth sphere; the facets (inradius 0.938 r) miss some
    hits = [fang_crowns.ray_hits(fang_crowns.SPHERE, 0, 0, 0, 1, 1, 0.97 * math.sin(a), 0.97 * math.cos(a), -5, 0, 0, 1)
            for a in [k * math.pi / 60 for k in range(120)]]
    smooth = [fang_crowns.smooth_hits(fang_crowns.SPHERE, 0, 0, 0, 1, 1, 0.97 * math.sin(a), 0.97 * math.cos(a), -5, 0, 0, 1)
              for a in [k * math.pi / 60 for k in range(120)]]
    assert all(smooth) and hits != smooth
    assert fang_crowns.inside(fang_crowns.CONE, 0, 0, 0, 2, 5, 0, 0, 1) and not fang_crowns.inside(fang_crowns.CONE, 0, 0, 0, 2, 5, 0, 0, 5.1)


def test_a_centimetre_graze_is_not_shade():
    """verifier 6a: a ray must pass SHADE_MARGIN inside the drawn proxy; a 4 mm chord (a coin toss on screen) is sun."""
    m = fang_crowns.SHADE_MARGIN
    # sideways past a cone proxy's apex: the margin pulls each face in by m, so the tip drops by m / sin(half angle)
    rb, hh = 2.0 * fang_crowns.CONE_R, 5.0
    tip = hh - m * math.hypot(hh, rb) / rb
    assert not fang_crowns.ray_hits(fang_crowns.CONE, 0, 0, 0, 2, hh, -9, 0, tip + 0.005, 1, 0, 0)
    assert fang_crowns.ray_hits(fang_crowns.CONE, 0, 0, 0, 2, hh, -9, 0, tip - 0.05, 1, 0, 0)
    assert fang_crowns.ray_hits(fang_crowns.CONE, 0, 0, 0, 2, hh, -9, 0, 4.0, 1, 0, 0)


def test_a_non_live_dynamic_bucket_is_built_once_and_follows_building_changes():  # cto RV2, RV2b
    s = fang_shade.Shade(bare())
    s.add_box(("b", 1), VX - 20, VY, VX - 16, VY + 4, 6.0)
    s.add_box(("b", 2), VX, VY, VX + 4, VY + 4, 6.0)
    b = 30
    assert b not in s.dyn.cnt and b not in s.dyn.todo
    first = s.dyn.get(b)
    assert s.dyn.get(b) is first  # the second read is the memo, not a rebuild
    for k in range(0, len(first), 97):
        s.cell_shaded(b, k)
    assert s.dyn.get(b) is first
    assert list(first) == list(s.dyn.full(b))
    before = list(first)
    s.add_box(("b", 3), VX + 20, VY, VX + 24, VY + 4, 6.0)  # a building changes: the memo follows it (RV2b)
    assert s.dyn.get(b) is first and list(first) == list(s.dyn.full(b))
    s.remove(("b", 3))
    assert s.dyn.get(b) is first and list(first) == before


def test_the_memo_follows_100_random_builds_and_destroys():  # cto RV2b: never cleared, always == full(b)
    s = fang_shade.Shade(bare())
    rng = random.Random(5)
    keys = []
    for i in range(20):
        x, y = rng.uniform(PLAY[0], PLAY[2] - 3), rng.uniform(PLAY[1], PLAY[3] - 3)
        s.add_box(("b", i), x, y, x + 3, y + 3, rng.uniform(2, 8))
        keys.append(("b", i))
    held = {b: s.dyn.get(b) for b in (10, 30, 50)}  # memoized (not live)
    nxt = 100
    for _ in range(100):
        if keys and rng.random() < 0.45:
            s.remove(keys.pop(rng.randrange(len(keys))))
        else:
            x, y = rng.uniform(PLAY[0], PLAY[2] - 6), rng.uniform(PLAY[1], PLAY[3] - 6)
            s.add_box(("b", nxt), x, y, x + rng.uniform(2, 6), y + rng.uniform(2, 6), rng.uniform(2, 8))
            keys.append(("b", nxt))
            nxt += 1
    w0 = s.dyn.work
    for b, arr in held.items():
        assert s.dyn.get(b) is arr  # the same array, kept up to date
        assert list(arr) == list(s.dyn.full(b)), b
    assert s.dyn.work == w0


def test_a_missing_window_bucket_fills_a_slice_a_tick_never_whole():  # cto RV2b
    s = fang_shade.Shade(bare())
    for i in range(30):
        s.add_box(("b", i), PLAY[0] - 14 + 4 * i, VY, PLAY[0] - 12 + 4 * i, VY + 2, 5.0)  # 118 m: past the play edges
    b = 40
    assert not s.dyn.ready(b)
    w0 = s.dyn.work
    s.dyn.want(b)
    assert s.dyn.work == w0 and not s.dyn.ready(b)  # nothing built now
    s.dyn.step()
    assert s.dyn.work - w0 == fang_shade.SLICE <= 25
    while not s.dyn.ready(b):
        s.dyn.step()
    assert list(s.dyn.get(b)) == list(s.dyn.full(b))
