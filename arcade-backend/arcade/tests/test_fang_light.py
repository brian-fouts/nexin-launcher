"""Of Fire and Fang step 6a "Sun, shade and light" (plan step 6a Done means; numbers N13; cto SH1-SH5, SH10, CL1-CL2,
T1): the constants, the single-box shadow, the bucket layers (== the exact query, the offline file, the incremental
buildings part), young vampires under moving shade, the per-character reveals and the starter torch ring."""
import json
import math
import random
import statistics

import pytest

from arcade.games import fang, fang_maps, fang_shade, fang_sun, fang_sunrules
from arcade.tests.test_fang import deep_wood, game, max_load, noon, place, sunny, uids, unit
from arcade.tests.test_fang_shade import VX, VY, bare
from arcade.tests.timing import best_of, perf_scale

DAY = fang_maps.DAY_S
CELL = 2.0


def at_share(g, u):
    """Move the clock to day share u (Normal)."""
    g.t = u * DAY * fang_maps.time_factor(g.speed) - 0.05
    g.step(0.05)
    return g


# --- 1. constants (N13) ----------------------------------------------------------------------------------------------
def test_constants_equal_n13():
    assert (fang_sun.EL_MIN, fang_sun.EL_MAX, fang_sun.MOON_EL_MAX) == (10.0, 50.0, 35.0)
    assert (fang_sun.SUN_LIGHT, fang_sun.SHADE_LIGHT, fang_sun.DEEP_LIGHT) == (1.0, 0.3, 0.15)
    assert (fang_sun.MOON_LIGHT, fang_sun.MOON_SHADE_LIGHT, fang_sun.T_DETECT) == (0.15, 0.05, 0.4)
    assert fang.T_DETECT == fang_sun.T_DETECT and fang.SHADE_LIGHT == 0.3
    for r in (fang.TORCH_R, 18.0):  # torch and brazier: the pool's edge is the detection threshold
        assert fang_sun.pool(r, r) == pytest.approx(0.40, abs=0.01)
        assert fang_sun.pool(r + 0.01, r) == 0.0 and fang_sun.pool(0, r) == 1.0
    assert (fang_sunrules.W_BUCKETS, fang_sunrules.RETREAT_S, fang_sunrules.GRACE_S) == (3, 2.0, 2.0)
    assert (fang_sunrules.TOUCH_R, fang_sunrules.TOUCH_REVEAL_S, fang_sunrules.HIT_REVEAL_S) == (1.5, 3.0, 5.0)
    assert fang.SIGHT[fang.VAMPIRES]["night"]["see"] == 25.0 == fang_maps.RADII["vampire_night_see"]  # N11, step 5
    assert fang_sun.BUCKETS == 72 and fang_sun.bucket_sun(0)[0] == pytest.approx(91.25)  # 2.5 degrees a bucket


def test_light_is_the_brightest_of_sky_and_pools():
    assert fang_sun.light(False, 0) == 1.0 and fang_sun.light(False, 1) == 0.3 and fang_sun.light(False, 2) == 0.15
    assert fang_sun.light(True, 0) == 0.15 and fang_sun.light(True, 0, (fang_sun.pool(5, 10),)) == pytest.approx(0.85)
    # by night every value outside a pool is < T_DETECT: the moon layer would change the look only (SH6 deferred)
    assert max(fang_sun.MOON_LIGHT, fang_sun.MOON_SHADE_LIGHT, fang_sun.DEEP_LIGHT, fang_sun.SHADE_LIGHT) < fang_sun.T_DETECT


# --- the ground under the shadows --------------------------------------------------------------------------------------
def tiles_by_sample(m):
    """What `ground_tiles` stands for, one height sample after the other."""
    n, step, data = m["height"]["n"], m["height"]["step"], m["height"]["data"]
    sp, tile = m["world"][0] / (n - 1), fang_shade.TILE
    nt = math.ceil(m["world"][0] / tile) + 1
    lo, hi = [math.inf] * (nt * nt), [-math.inf] * (nt * nt)
    reach = [{int(max(0.0, (i - 1) * sp) // tile), int(min((i + 1) * sp, (n - 1) * sp) // tile)} for i in range(n)]
    for j in range(n):
        for i in range(n):
            v = data[j * n + i] * step
            for ti in reach[i]:
                for tj in reach[j]:
                    t = tj * nt + ti
                    lo[t], hi[t] = min(lo[t], v), max(hi[t], v)
    return nt, tuple(lo), tuple(hi)


@pytest.mark.parametrize("which", [*fang_maps.MAPS, "slope"])
def test_the_ground_tiles_are_those_of_every_height_sample(which):
    if which == "slope":  # not the same along x and y
        n = 65
        m = {"world": (100.0, 100.0), "height": {"n": n, "step": 0.1, "data": [i * 3 - j * j for j in range(n) for i in range(n)]}}
    else:
        m = fang_maps.MAPS[which]
    assert fang_shade.ground_tiles(m) == tiles_by_sample(m)


def test_only_the_real_maps_share_their_hash_and_ground():
    real = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
    a, b = fang_shade.Shade(real), fang_shade.Shade(real)
    assert a._tiles is b._tiles and fang_maps._HASHES[real["id"]] == fang_maps.map_hash(real)
    data = [v + 5 for v in real["height"]["data"]]
    mine = {**real, "height": {**real["height"], "data": data}}  # the same id, another ground
    c = fang_shade.Shade(mine)
    assert c.gmin == pytest.approx(a.gmin + 5 * real["height"]["step"]) and c._tiles != a._tiles
    assert fang_maps.map_hash(mine) != fang_maps.map_hash(real) and fang_shade.source_hash(mine) != fang_shade.source_hash(real)
    d = fang_shade.Shade(real)
    assert d._tiles is a._tiles and (d.gmin, d.gmax) == (a.gmin, a.gmax)


def test_a_room_is_made_quickly():
    """54 to 77 ms before: every other room of the pod waited for that."""
    game()  # the first of a process works the map out
    ms = best_of(lambda: fang.Game({"bot_skill": "hard", "speed": "fast"}, random.Random(41)))
    print(f"a room {ms:.1f} ms")
    assert ms < 25.0 * perf_scale()


def test_the_ground_tiles_cost_little_in_the_first_tick_of_a_match():
    """0.12 s before: every match began with a hitch for all rooms of its pod."""
    m = fang_maps.MAPS[game().m["id"]]
    ms = best_of(lambda: fang_shade.ground_tiles(m))
    print(f"ground tiles {ms:.1f} ms")
    assert ms < 15.0 * perf_scale()


# --- 2. the single box (SH3) -----------------------------------------------------------------------------------------
@pytest.mark.parametrize("az,el,way", [(90.0, 10.0, "west"), (180.0, 50.0, "north"), (270.0, 10.0, "east"),
                                       (180.0, 10.0, "north")])
def test_a_wall_casts_h_cot_e_away_from_the_sun_within_one_cell(az, el, way):
    s = fang_shade.Shade(bare())
    x0, y0, x1, y1, h = VX, VY, VX + 4, VY + 0.6, 2.8  # a 2.8 m wall (N13 table: 15.9 m at 10 degrees, 2.3 at 50)
    if way != "north":
        x0, y0, x1, y1 = VX, VY, VX + 0.6, VY + 4  # turned across the sun
    s.add_box(("b", 1), x0, y0, x1, y1, h)
    cells = s.caster_cells(("b", 1), (az, el))
    pts = [s.cell_center(k) for k in cells]
    want = h / math.tan(math.radians(el))
    reach = {"west": max(x0 - x for x, _ in pts), "east": max(x - x1 for x, _ in pts),
             "north": max(y - y1 for _, y in pts)}[way]
    assert abs(reach - want) <= CELL, (way, reach, want)
    # the exact query agrees along the shadow's axis: shaded just short of h cot E, sunlit just past it
    sx, sy, _ = fang_sun.sun_vector(az, el)
    f = math.hypot(sx, sy)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    face = {"west": (x1 - x0) / 2, "east": (x1 - x0) / 2, "north": (y1 - y0) / 2}[way]
    near = (cx - sx / f * (face + want - 0.3), cy - sy / f * (face + want - 0.3))
    far = (cx - sx / f * (face + want + 0.3), cy - sy / f * (face + want + 0.3))
    assert s.in_shade(*near, (az, el)) and not s.in_shade(*far, (az, el))


# --- 3. the layer == the exact query (SH3), with buildings ------------------------------------------------------------
def test_the_layer_equals_the_exact_query_at_2000_points():
    g = game()
    rng = random.Random(6)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    for _ in range(20):  # 20 built walls / towers round the village (the dynamic part; step 5: its 23 m clearing)
        x, y = vx + rng.uniform(-20, 20), vy + rng.uniform(-20, 20)
        w, d, h = (4.0, 0.6, 2.8) if rng.random() < 0.7 else (3.0, 3.0, 8.2)
        g.add_building(x, y, x + w, y + d, h)
    s = g.shade
    for _ in range(2000):
        b = rng.randrange(fang_sun.BUCKETS)
        k = rng.randrange(s.w * s.h)
        if rng.random() < 0.5:  # half of them near the village, where the buildings are
            k = s.cell_of(vx + rng.uniform(-25, 25), vy + rng.uniform(-25, 25))  # step 5: south edge is the river
        x, y = s.cell_center(k)
        assert s.cell_shaded(b, k) == s.in_shade(x, y, fang_sun.bucket_sun(b)), (b, k)


# --- 4. the offline file (SH4) ---------------------------------------------------------------------------------------
def test_the_offline_layer_file_is_fresh_small_and_loads_fast():
    from arcade.tools import fang_shade_layers

    m = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
    path = fang_shade.layer_path(m["id"])
    head, body = fang_shade.read_header(path)
    assert head["src"] == fang_shade.source_hash(m), "stale: python -m arcade.tools.fang_shade_layers"
    assert fang_shade_layers.main(["--check"]) == 0
    raw = fang_sun.BUCKETS * (head["n"] + 7) // 8
    assert raw <= 400 * 1024 and path.stat().st_size < raw  # <= 400 KB raw, zlib on disk
    import time

    t = time.perf_counter()
    packed = fang_shade.load_file(m)
    fang_shade.unpack(packed[36], head["n"])
    took = (time.perf_counter() - t) * 1000  # match start adds <= 200 ms (once per process in fact)
    if took > 200:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: shade load ms {took} over its 200 budget (cto I2b)")
    assert took <= 400
    s = fang_shade.Shade(m)
    assert s.static.packed is not None  # the game reads the file, never recomputes


def test_a_stale_file_is_detected():
    m = json.loads(json.dumps(fang_maps.MAPS[fang_maps.DEFAULT_MAP]))
    m["occluders"][0]["h"] += 1
    assert fang_shade.source_hash(m) != fang_shade.source_hash(fang_maps.MAPS[fang_maps.DEFAULT_MAP])
    assert fang_shade.load_file(m) is None  # a changed map never gets the old layers


# --- 5. the incremental buildings part (SH4) -------------------------------------------------------------------------
def test_100_random_builds_and_destroys_across_10_buckets_equal_a_full_recompute():
    g = game()
    s = g.shade
    rng = random.Random(3)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    live = []
    for op in range(100):
        if op % 10 == 0:  # the clock moves on a bucket: a new live window
            b = op // 10 * 7
            s.dyn.advance([b, b + 1, b + 2, b + 3, b + 4])
            for _ in range(20):
                s.dyn.step()
        mine = [bid for bid in g.buildings if g.buildings[bid].kind == "wall"]
        if mine and rng.random() < 0.4:
            bid = rng.choice(mine)
            key = ("b", bid)
            want = sum(len(s.caster_cells(key, fang_sun.bucket_sun(b))) for b in s.dyn.cnt) + sum(
                len(s.caster_cells(key, fang_sun.bucket_sun(b))) for b, (_, keys) in s.dyn.todo.items() if key not in keys)
            g.nav.remove_building(bid)
            s.remove(key)
            del g.buildings[bid]
            assert s.dyn.touched == want  # cells touched = that building's shadow cells in the live buckets
        else:
            x, y = vx + rng.uniform(-40, 40), vy + rng.uniform(-40, 40)
            bid = g.add_building(x, y, x + 4, y + 0.6, 2.8)
            key = ("b", bid)
            want = sum(len(s.caster_cells(key, fang_sun.bucket_sun(b))) for b in list(s.dyn.cnt) + list(s.dyn.todo))
            assert s.dyn.touched == want
        live = list(s.dyn.cnt)
    for b in live:
        assert list(s.dyn.get(b)) == list(s.dyn.full(b)), b


def test_the_next_bucket_is_built_time_sliced_and_a_switch_is_a_lookup():
    g = game()
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    for i in range(60):
        g.add_building(vx - 30 + (i % 10) * 6, vy - 30 + (i // 10) * 6, vx - 26 + (i % 10) * 6, vy - 29.4 + (i // 10) * 6, 2.8)
    d = g.shade.dyn
    d.advance([10, 11])
    assert 10 in d.cnt and 11 in d.todo  # the current bucket whole, the next one coming
    steps = 0
    while 11 in d.todo:
        w = d.work
        d.step()
        assert d.work - w <= fang_shade.SLICE
        steps += 1
    assert steps <= math.ceil((len(g.buildings)) / fang_shade.SLICE)
    w = d.work
    d.advance([11, 12])  # the switch: 11 is ready
    assert 11 in d.cnt and d.work == w


# --- T1 counter (SH4: <= 1 ms median, <= 3 ms p99 on a Pi; Mac ~3x faster) -------------------------------------------
@pytest.mark.parametrize("share", [0.01, 0.25, 0.5, 0.97])
def test_shade_work_a_tick_at_max_load_with_young_vampires(share):
    g = max_load()
    at_share(g, share)
    for u in g.units.values():
        if u.kind == fang.VAMPIRE:
            u.level = 2  # the worst case: every vampire follows the young rules
    for _ in range(40):
        g.step(0.05)
    ms = []
    for _ in range(120):
        g.step(0.05)
        ms.append(g.shade_ms)
    ms.sort()
    med, p99 = statistics.median(ms), ms[int(0.99 * len(ms))]
    print(f"\nshare {share}: shade work median {med:.3f} ms, p99 {p99:.3f} ms (Mac)")
    if med > 0.33:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: shade work median ms {med} over its 0.33 budget (cto I2b)")
    assert med <= 0.66
    if p99 > 1.0:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: shade work p99 ms {p99} over its 1.0 budget (cto I2b)")
    assert p99 <= 2.0


# --- SH5: young vampires ---------------------------------------------------------------------------------------------
def young(g, pid="v0", x=None, y=None):
    v = unit(g, pid)
    v.level = 2
    if x is not None:
        place(g, pid, x, y)
    v.sunmemo = None
    return v


def young_bot(g, pid, x, y):
    """A young vampire bot that only does the shade rules (its other plans are switched off)."""
    v = young(g, pid, x, y)
    g.bots.add(pid)
    g._bot = lambda u, dt: None
    return v


def edge_cell(g, lost_in=1):
    """A walkable cell near the village shaded in the current bucket but sunlit `lost_in` buckets later, on a straight
    shade edge (the cells one step toward the sun are sunlit) when the map has one, else any such cell."""
    try:
        return _edge_cell(g, lost_in, True)
    except AssertionError:
        return _edge_cell(g, lost_in, False)


def _edge_cell(g, lost_in, straight):
    b = g.bucket_at(g.t)
    s, nav = g.shade, g.nav
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    for r in range(4, 120, 2):
        for a in range(0, 360, 5):
            k = nav.cell_of(vx + r * math.cos(math.radians(a)), vy + r * math.sin(math.radians(a)))
            if k < 0 or not nav.walk[k]:
                continue
            x, y = nav.center(k)
            sx, sy, _ = fang_sun.sun_vector(*g.sun)
            sl = math.hypot(sx, sy)
            ahead = (x + CELL * sx / sl, y + CELL * sy / sl)  # one cell toward the sun: sunlit now (a real edge)
            if (s.cell_shaded(b, k) and not s.cell_shaded(b + lost_in, k) and s.in_shade(x, y, g.sun)
                    and not (straight and any(s.in_shade(ahead[0] + q * sy / sl * CELL, ahead[1] - q * sx / sl * CELL, g.sun)
                                for q in (-1, 0, 1)))  # a straight edge: no shade to slide along toward the sun
                    and all(nav.walk[k + o] for o in (1, -1, nav.w, -nav.w))):
                return x, y
    raise AssertionError("no edge cell")


def test_a_young_path_never_crosses_a_cell_sunlit_within_the_window():
    g = at_share(game(), 0.3)
    spots = next(a for a in g.m["nest_areas"] if a["id"] == "C")["spots"]
    v = young(g, "v0", *g.nav.center(g.nav.cell_of(spots[0]["x"], spots[0]["y"])))
    # goal: another shaded cell of the Deep Wood (its far spot)
    req = g.young_path(v, spots[2]["x"], spots[2]["y"])
    while not req.done:
        g.paths.run()
    assert req.path, "the Deep Wood spots are linked by shade"
    for k in req.path:
        assert g.window_shaded(k), k
    # the plain path layer would cut across sun: the young layer is a different cache key
    assert req.layer[0] == "y" and tuple(g.window_buckets()) == req.layer[1]


def test_a_young_vampire_cannot_walk_into_the_sun():
    g = at_share(game(), 0.5)
    x, y = edge_cell(g, 1)
    v = young(g, "v0", x, y)
    g._sight()
    sx, sy, _ = fang_sun.sun_vector(*g.sun)
    # walk toward the sun (out of the shadow) for 2 s, re-sending the move like a held key
    x0, y0 = v.x, v.y
    for _ in range(40):
        g.command("v0", {"t": "move", "dx": sx / math.hypot(sx, sy), "dy": sy / math.hypot(sx, sy)})
        g.step(0.05)
        assert v.retreat is None and g.shaded(v.x, v.y), (v.x, v.y)  # refused at the shade edge, like a wall
    assert v.burn == 0.0
    # it got no closer to the sun than the edge: toward the sun it moved < 1 cell
    assert ((v.x - x0) * sx + (v.y - y0) * sy) / math.hypot(sx, sy) < CELL


@pytest.mark.parametrize("share", [0.1, 0.5, 0.85])
def test_a_young_vampire_bot_caught_by_moving_shade_retreats_through_shade_only(share):
    g = at_share(game(), share)
    x, y = edge_cell(g, 1)
    v = young_bot(g, "v0", x, y)
    g._sight()
    retreated, run, longest = False, 0.0, 0.0
    for _ in range(int(25 / 0.05)):
        if v.retreat is not None:
            retreated = True
        g.step(0.05)
        run = run + 0.05 if not g.shaded(v.x, v.y) else 0.0
        longest = max(longest, run)
    # never left in the sun: at most a fleck of sun through a gap between crowns (shorter than the grace), no burn
    assert retreated and v.burn == 0.0 and longest < fang_sunrules.GRACE_S / 2, longest
    assert v.retreat is None


@pytest.mark.parametrize("level", [1, 2, 3])
def test_nothing_ever_steers_a_players_vampire_out_of_the_sun(level):
    """Owner's hard rule 2026-12-25 (was SH5's auto-retreat, which ignored the player's keys): the countdown is a
    warning, the vampire stays where its player left it, and the keys work during the countdown and in the sun."""
    g = at_share(game(), 0.5)
    v = young(g)
    v.level, v.hp, v.max = level, 1e6, 1e6
    for k in range(len(g.nav.walk)):  # a spot whose shade ends most of a whole countdown from now
        if g.nav.walk[k] and g.shade.cell_shaded(g.bucket_at(g.t), k):
            place(g, "v0", *g.nav.center(k))
            v.sunmemo = None
            if 10.0 < (g.shade_ends_in(v) or 0.0) < 12.0:
                break
    x, y = v.x, v.y
    v.sunmemo = None
    g._retreat_target = lambda *a, **k: pytest.fail("a retreat was planned for a person")
    warned = 0.0
    while g.shaded(v.x, v.y) and warned < 30:
        g.step(0.05)
        me = g.view("v0")["me"]
        assert (v.x, v.y, v.mx, v.my) == (x, y, 0.0, 0.0) and v.retreat is None and "retreat" not in me
        warned += 0.05 if "shade_end" in me else 0.0
    assert warned > 8.0  # the whole countdown (up to 12.5 s) was on the HUD
    for _ in range(60):
        g.step(0.05)
    assert (v.x, v.y) == (x, y) and v.burn > 0  # idle: it burns where it stands (2 s of grace for a young one)
    moved = 0
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        x0, y0 = v.x, v.y
        g.command("v0", {"t": "move", "dx": dx, "dy": dy})
        assert (v.mx, v.my) == (dx, dy)
        g.step(0.05)
        moved += (v.x, v.y) != (x0, y0)
    assert moved >= 2  # theirs to steer in the sun


def test_shade_ends_in_counts_down_in_the_own_view_only():
    g = at_share(game(), 0.5)
    x, y = edge_cell(g, 3)
    v = young(g, "v0", x, y)
    g.step(0.05)
    seen = []
    for _ in range(200):
        g.step(0.05)
        me = g.view("v0")["me"]
        if "shade_end" in me:
            seen.append(me["shade_end"])
        assert "shade_end" not in json.dumps(g.view("h0"))
    assert seen and max(seen) <= 3 * g.bucket_len() + 0.1 and min(seen) <= 0.1  # down to the sun's arrival


def test_grace_after_sudden_shade_loss():
    g = noon(game())
    x, y = sunny(g)  # open ground at noon
    sx, sy, _ = fang_sun.sun_vector(*g.sun)
    f = math.hypot(sx, sy)
    bx, by = x + sx / f * 2.5, y + sy / f * 2.5
    bid = g.add_building(bx - 1.5, by - 1.5, bx + 1.5, by + 1.5, 8.2)  # a tower's shadow over the vampire
    v = young(g, "v0", x, y)
    g._sight()
    assert v.in_shade
    g.nav.remove_building(bid)
    g.shade.remove(("b", bid))  # destroyed: the shade is gone at once
    del g.buildings[bid]
    for _ in range(int(1.9 / 0.05)):
        g.step(0.05)
    assert not v.in_shade and v.burn == 0.0  # 2 s of grace
    for _ in range(int(1.0 / 0.05)):
        g.step(0.05)
    assert v.burn == pytest.approx(0.9, abs=0.11)


def test_l3_plus_move_freely_and_count_sun_seconds():
    g = noon(game())
    x0, _y0 = sunny(g)
    v = place(g, "v0", *sunny(g))
    assert v.level == fang.START_LEVEL >= 3
    for _ in range(20):
        g.command("v0", {"t": "move", "dx": 1, "dy": 0})
        g.step(0.05)
    assert v.x > x0 + 1 and v.burn == pytest.approx(1.0, abs=0.06)  # step 6 turns these into damage


def test_no_sun_damage_to_young_vampire_bots_from_moving_shade_over_a_full_day():
    """Done means 4: six young vampire bots on shadow edges at dawn, no input, through all 72 buckets (Fast speed)."""
    g = game(vampires=6, settings={"speed": "fast"})
    g.step(0.05)
    spots = []
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    s, nav, b = g.shade, g.nav, g.bucket_at(g.t)
    # one per direction from the village, on a cell whose shade leaves soon. Step 5: the east forest keeps the east
    # half of the small clearing shaded well past dawn, so the six come from 12 directions (every 30 degrees)
    for a in range(0, 360, 30):
        if len(spots) == 6:
            break
        for r in range(4, 90, 2):
            k = nav.cell_of(vx + r * math.cos(math.radians(a)), vy + r * math.sin(math.radians(a)))
            if k >= 0 and nav.walk[k] and s.cell_shaded(b, k) and not s.cell_shaded(b + 4, k):
                spots.append(nav.center(k))
                break
    assert len(spots) == 6
    vs = [young_bot(g, f"v{i}", *p) for i, p in enumerate(spots)]
    retreats = 0
    while g.phase != "night":
        was = [v.retreat is not None for v in vs]
        g.step(0.05)
        retreats += sum(1 for w, v in zip(was, vs) if v.retreat is not None and not w)
    print(f"\nretreats over the day: {retreats}")
    assert all(v.burn == 0.0 for v in vs), [v.burn for v in vs]
    assert retreats >= 6


# --- CL2: reveals to the character involved only ---------------------------------------------------------------------
def test_touch_reveals_to_that_hero_only_and_lasts_3_s_after():
    g = noon(game(humans=2))
    dx, dy = deep_wood(g)
    v = place(g, "v0", dx, dy)  # deep shade under the Deep Wood crowns
    h0 = place(g, "h0", dx + 1.4, dy)  # 1.4 m: touching
    place(g, "h1", dx - 1.0, dy + 2.4)  # 2.6 m: beside, not touching
    for u in g.units.values():
        if u.kind in (fang.VILLAGER, fang.SOLDIER):
            u.x, u.y = g.play[2] - 5, g.play[1] + 5  # out of the way (the play's south-east corner)
    before = g.view("h1")
    g.step(0.05)
    assert v.light < fang.T_DETECT
    assert v.uid in uids(g.view("h0")) and v.uid not in uids(g.view("h1"))
    assert v.uid not in g.seen[fang.HUMANS]  # never the side's sight
    assert g.detects(h0, v) and not g.detects(unit(g, "h1"), v)
    assert g.view("v0")["me"]["hidden"] is False and g.view("v0")["me"]["seen_by"] == "touch"
    assert [x for x in g.view("h1")["u"]][:0] == [] and v.uid not in uids(before)
    place(g, "h0", dx + 5, dy)  # steps away: still seen 3 s
    for _ in range(int(2.9 / 0.05)):
        g.step(0.05)
        assert v.uid in uids(g.view("h0"))
    for _ in range(4):
        g.step(0.05)
    assert v.uid not in uids(g.view("h0")) and g.view("v0")["me"]["hidden"] is True


def test_an_attack_reveals_to_the_one_attacked_for_5_s_each_hit():
    g = noon(game(humans=2))
    dx, dy = deep_wood(g)
    v = place(g, "v0", dx, dy)
    h0 = place(g, "h0", dx + 2, dy)  # 2 m: not touching
    place(g, "h1", dx + 2, dy + 2)
    for u in g.units.values():
        if u.kind in (fang.VILLAGER, fang.SOLDIER):
            u.x, u.y = g.play[2] - 5, g.play[1] + 5
    g.step(0.05)
    assert v.uid not in uids(g.view("h0"))
    g.on_vampire_hit(v, h0)
    g.step(0.05)
    assert v.uid in uids(g.view("h0")) and v.uid not in uids(g.view("h1"))
    for _ in range(int(4.0 / 0.05)):
        g.step(0.05)
    g.on_vampire_hit(v, h0)  # a second hit renews it
    for _ in range(int(4.5 / 0.05)):
        g.step(0.05)
    assert v.uid in uids(g.view("h0"))
    for _ in range(int(0.6 / 0.05)):
        g.step(0.05)
    assert v.uid not in uids(g.view("h0"))


def test_a_villager_touching_a_vampire_tells_nobody_by_sight():
    g = noon(game())
    dx, dy = deep_wood(g)
    v = place(g, "v0", dx, dy)
    d = fang.SIGHT[fang.HUMANS]["day"]["see"] - 5
    place(g, "h0", dx + d, dy)  # 5 m inside day sight, but the vampire is in deep shade
    w = next(u for u in g.units.values() if u.kind == fang.VILLAGER)
    for u in g.units.values():
        if u.kind in (fang.VILLAGER, fang.SOLDIER) and u is not w:
            u.x, u.y = g.play[2] - 5, g.play[1] + 5
    w.x, w.y, w.job, w.path = dx + 1, dy, ("hold", dx + 1, dy), []
    g.step(0.05)
    assert g.detects(w, v)  # the villager itself knows (its bot input: the same detects)
    assert v.uid not in uids(g.view("h0"))  # the player sees nothing through its villager


# --- N13 torch cover: the starter ring ---------------------------------------------------------------------------------
def dark_metres(g, n_torches=None, o=2.2):
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    r = fang_maps.enclosure_r(g.s0)
    n = n_torches or fang.starter_torches(g.s0)
    torches = [(vx + r * math.cos(2 * math.pi * (k + 0.5) / n), vy + r * math.sin(2 * math.pi * (k + 0.5) / n))
               for k in range(n)]
    ro, step, dark = r + o, 0.1, 0.0
    for i in range(int(2 * math.pi * ro / step)):
        a = i * step / ro
        x, y = vx + ro * math.cos(a), vy + ro * math.sin(a)
        if max(fang_sun.pool(math.hypot(x - tx, y - ty), fang.TORCH_R) for tx, ty in torches) < fang_sun.T_DETECT:
            dark += step
    return dark, n, 2 * math.pi * r


@pytest.mark.parametrize("humans,vampires,want", [(1, 1, 4), (6, 6, 7)])  # step 5: r = 10 + 0.15 S0 (was 12 + 0.25 S0)
def test_the_starter_ring_lights_every_metre_of_the_wall_face(humans, vampires, want):
    g = game(humans, vampires)
    torches = [b for b in g.buildings.values() if b.kind == "torch" and not g.is_hearth(b)]  # the ring's
    dark, n, p = dark_metres(g)
    fewer, _, _ = dark_metres(g, n_torches=n - 1)
    print(f"\n{humans}v{vampires}: P {p:.1f} m, ceil(P/18) = {n} torches, dark {dark:.1f} m; "
          f"{n - 1} torches, dark {fewer:.1f} m")
    assert len(torches) == n == want and dark == 0.0
    if humans == 1:
        # one torch fewer leaves dark slivers on the 1v1 ring (step 5: the 6v6 ring, r 17.2 m, has one torch spare,
        # so the old "P/20 leaves slivers on 6v6" check moved to the ring where the count is tight)
        assert fewer > 0


# --- the vampire's HUD values (CL4) ----------------------------------------------------------------------------------
def test_the_vampire_view_carries_shade_and_hidden_and_humans_never_do():
    g = noon(game())
    place(g, "v0", *sunny(g))
    g.step(0.05)
    me = g.view("v0")["me"]
    assert me["shade"] is False and me["hidden"] is False and me["light"] == 1.0 and me["level"] == 3
    place(g, "v0", *deep_wood(g))
    g.step(0.05)
    me = g.view("v0")["me"]
    assert me["shade"] is True and me["hidden"] is True and me["light"] == fang.DEEP_LIGHT
    assert not {"shade", "hidden", "light", "shade_end"} & set(g.view("h0")["me"])
    g.t = 320.0
    g.step(0.05)
    assert g.view("v0")["me"]["shade"] is None  # night: no sun, the HUD shows the light instead


# --- SH13 deferral rulings (cto 6a review) -----------------------------------------------------------------------------
def test_every_night_light_outside_a_pool_is_under_t_detect():
    """SH6 (moon shade) is deferred only while moon shade cannot change detection: by night every sky value, and the
    game's light at every point no lit pool reaches, stays < T_DETECT."""
    assert all(fang_sun.sky_light(True, d) < fang_sun.T_DETECT for d in range(4))
    assert fang_sun.MOON_SHADE_LIGHT < fang_sun.T_DETECT and fang_sun.MOON_LIGHT < fang_sun.T_DETECT
    g = game(2, 2)
    g.t = (DAY + 0.5 * fang_maps.NIGHT_S) * fang_maps.time_factor(g.speed) - 0.05  # mid-night of day 1
    g.step(0.05)
    assert g.night()
    lit = [(x, y, r) for x, y, r, on in g.lights if on]
    w = g.m["world"]
    checked = 0
    for x in range(2, int(w[0]), 4):  # step 5: a 182 m world, sampled every 4 m (was 10 m over 640 m)
        for y in range(2, int(w[1]), 4):
            if any(math.hypot(x - lx, y - ly) <= r for lx, ly, r in lit):
                continue
            assert g.light_level(x, y) < fang_sun.T_DETECT, (x, y)
            checked += 1
    assert checked > 1000


def test_the_validator_reports_the_steepest_slope():
    """SH13: terrain casting is deferred while no slope beats E_min over >= 10 m; the validator reports the number
    (Fang Vale ~4.3 m over 20 m, about 12 degrees) and finds a known ramp exactly."""
    sl = fang_maps.steepest_slope(fang_maps.MAPS["fang-vale"], 20.0)
    assert 19.0 <= sl["over_m"] <= 21.0 and 2.0 <= sl["rise_m"] <= 8.0
    assert sl["deg"] == pytest.approx(math.degrees(math.atan2(sl["rise_m"], sl["over_m"])), abs=0.1)
    m = {"world": [100.0, 100.0], "height": {"n": 51, "step": 0.1, "data": [0] * (51 * 51)}}
    for j in range(51):
        for i in range(20, 31):  # x 40-60 m: a ramp rising 0.5 m per metre, flat beyond
            m["height"]["data"][j * 51 + i] = (i - 20) * 10
    for i in range(31, 51):
        for j in range(51):
            m["height"]["data"][j * 51 + i] = 100
    ramp = fang_maps.steepest_slope(m, 10.0)
    assert ramp["rise_m"] == pytest.approx(5.0) and ramp["over_m"] == pytest.approx(10.0)
    assert ramp["deg"] == pytest.approx(26.6, abs=0.1) and 40.0 <= ramp["at"][0] <= 50.0


# --- live 7 (coordinator 2026-12-18): one sun test for the burn, the HUD and the warning --------------------------------
@pytest.mark.parametrize("level", [2, 3])
def test_a_vampire_just_inside_the_hollow_lip_never_burns_and_the_hud_agrees_through_a_full_day(level):
    """The live case: a vampire 0.2 m inside the Hollow doorway's lip. The rule is the centre point everywhere (no body
    radius), so the drawn dark floor ends at the lip. Through a whole day: no burn, and every tick the HUD's Sun row is
    the burn's own test."""
    g = game()
    lip = min(d[1] for d in g.shade.doors)  # the Hollow doorway's south edge (DOOR_LIP south of the spot)
    door = next(d for d in g.shade.doors if d[1] == lip)
    x, y = (door[0] + door[2]) / 2, lip + 0.2
    v = unit(g, "v0")
    v.level, v.hp, v.max = level, 1e6, 1e6
    day_s = g.static()["day_s"]
    t_end = g.t + day_s
    while g.t < t_end:
        v.x, v.y, v.mx, v.my = x, y, 0.0, 0.0
        before = v.burn
        g.step(0.1)
        me = g.view("v0")["me"]
        assert v.burn == before, (g.t, g.phase)  # never burns 0.2 m inside the lip
        if g.phase != "night":
            assert me["shade"] is (not g.sunlit(v)) is True, (g.t, me["shade"])


def test_an_older_vampire_gets_the_shade_warning_before_moving_sun_burns_it():
    """Live 7: an L3 burned with no warning (shade_end was for young vampires only). Now every vampire standing in
    shade that the sun will reach sees 'Shade ends in' first, and burns only while the HUD says In the sun."""
    g = at_share(game(), 0.5)
    x, y = edge_cell(g, 3)
    v = unit(g, "v0")
    place(g, "v0", x, y)
    v.level, v.hp, v.max = 3, 1e6, 1e6
    g.step(0.05)
    warned = False
    for _ in range(400):
        before = v.burn
        g.step(0.05)
        me = g.view("v0")["me"]
        if me.get("shade") and "shade_end" in me:
            warned = True
        if v.burn > before:
            assert warned and me["shade"] is False  # never burns while the HUD says In shade, nor without the warning
    assert warned and v.burn > 0  # an older vampire stays put (no auto-retreat) and the sun reaches it
