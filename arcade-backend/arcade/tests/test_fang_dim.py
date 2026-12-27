"""Of Fire and Fang step 38, tuning round 1 c: a wounded vampire bot keeps out of the light, and no bot stands by a lamp when
dusk lights it ("Numbers (LS)" item 6 in docs/arcade/of-fire-and-fang.md). Set-up states only, no matches."""
import math

from arcade.games import fang, fang_dim as fd
from arcade.tests.test_fang_visit import BOW_CODE, go, stage
from arcade.tests.timing import best_of, perf_scale


def wounded(blood=0.3, far=True):
    """A bot at `blood` on one side of the lit village, a herd of hinds out in the dark on the other. (game, bot, herd)"""
    g, (v,), (w,) = stage(4.0, at=30.0)
    g.units.pop(w.uid)
    v.hp = blood * v.max
    g.recover_hunger = lambda u: 0.0
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    r = g.known_lit_r() + 9.0
    v.x, v.y = g._walkable(vx, vy + r)
    spot = g._walkable(vx, vy - r) if far else g._walkable(vx + 9.0, vy + r + 2.0)
    herd = [g.spawn(fang.HIND, fang.WILD, *g._walkable(spot[0] + 2.0 * i, spot[1])) for i in range(3)]
    for h in herd:
        h.herd = 1
        h.speed = 0.0
        g.knowledge(v.pid).seen[h.uid] = {"kind": fang.HIND, "t": g.t, "x": h.x, "y": h.y, "c": 0, "up": False}
    return g, v, herd


def clear(g, u):
    """Metres from u to the edge of the nearest pool its side knows."""
    return min(math.hypot(lx - u.x, ly - u.y) - r for lx, ly, r in g.known_pools())


def test_its_ground_is_all_that_lies_two_metres_past_every_pool():
    g, v, herd = wounded()
    x, y = herd[0].x, herd[0].y
    layer, pools = g.dim_layer(), g.known_pools()
    for k in range(len(g.nav.walk)):
        cx, cy = g.nav.center(k)
        if g.nav.walk[k] and not g.nav.vgate[k]:
            gap = min(math.hypot(lx - cx, ly - cy) - r for lx, ly, r in pools)
            assert g.paths.ok(k, layer) == (gap >= fd.DIM_CLEAR) or abs(gap - fd.DIM_CLEAR) < 1e-6
    assert g.dim_layer() == layer and g.dim_way(v, x, y) == (x, y)
    lx, ly, r = min(pools, key=lambda p: math.hypot(p[0] - x, p[1] - y))
    assert g.dim_way(v, lx + 0.5 * r, ly) is None  # something in the light: no such way
    sx, sy = g._walkable(lx, ly - r - 1.2)  # an entry's stand lies nearer: up to there
    if math.hypot(sx - lx, sy - ly) >= r:
        assert g.dim_way(v, sx, sy, entry=True) is not None


def test_what_stands_in_its_way_never_bends_it_into_the_light():
    """A straight way 2 m clear of the light, but a rock on it: its path led round by the light side, and archers shot it."""
    g, v, herd = wounded()
    x, y = herd[0].x, herd[0].y
    k = g.nav.cell_of(*g._walkable(v.x - 14.0, v.y - 9.0))
    nav = g.nav
    for c in nav.cells_near(*nav.center(k), 2.5):
        nav.walk[c] = 0
    nav.nav_version += 1
    g.vampire_bot = lambda u, dt: g.bot_walk(u, x, y)
    near = []
    assert go(g, 60, lambda: near.append(clear(g, v)) or math.hypot(v.x - x, v.y - y) < 4.0)
    assert min(near) >= fd.DIM_CLEAR - 0.8


def test_a_wounded_bot_walks_round_the_light_to_the_herd_and_a_healthy_one_as_built():  # round 1, test 5
    g, v, herd = wounded()
    x, y = herd[0].x, herd[0].y
    near = []

    def there():
        near.append(clear(g, v))
        return math.hypot(v.x - x, v.y - y) < 4.0
    g.vampire_bot = lambda u, dt: g.bot_walk(u, x, y)
    assert go(g, 60, there)
    assert min(near) >= fd.DIM_CLEAR - 0.8  # a leg cuts a cell's corner at most
    v.hp = 0.6 * v.max
    assert not g.dim(v)


def test_it_never_turns_back_on_its_way_round_even_in_a_fast_match():
    """Its way is worked out again after a second at most, wherever it is then: it walked to and fro between two points."""
    g, v, herd = wounded()
    g._f = lambda: 1.0 / 3.0
    x, y = herd[0].x, herd[0].y
    g.vampire_bot = lambda u, dt: g.bot_walk(u, x, y)
    walked, at = 0.0, (v.x, v.y)
    for _ in range(1200):
        g.step(0.05)
        walked, at = walked + math.hypot(v.x - at[0], v.y - at[1]), (v.x, v.y)
        if math.hypot(v.x - x, v.y - y) < 4.0:
            break
        x, y = x + 0.01, y  # it moves a little, so the way is worked out over and over
    assert math.hypot(v.x - x, v.y - y) < 4.0 and walked < 110.0, walked


def test_it_walks_right_up_to_a_stand_beside_a_pool_and_stays_there():
    """The stand lies inside the 2 m: it stepped up to it and back out for the rest of its approach."""
    g, v, herd = wounded(far=False)
    lx, ly, r = min(g.known_pools(), key=lambda p: math.hypot(p[0] - v.x, p[1] - v.y))
    d = math.hypot(v.x - lx, v.y - ly)
    for gap in (1.2, 0.6):
        x, y = lx + (r + gap) * (v.x - lx) / d, ly + (r + gap) * (v.y - ly) / d
        g.vampire_bot = lambda u, dt: g.bot_walk(u, x, y, entry=True)
        assert go(g, 20, lambda: math.hypot(v.x - x, v.y - y) < 0.6), gap
        for _ in range(60):
            g.step(0.05)
            assert math.hypot(v.x - x, v.y - y) < 1.0


def test_a_herd_near_a_bow_it_saw_does_not_count():
    g, v, herd = wounded(far=False)
    x, y = herd[0].x, herd[0].y
    assert g.dim_food(v, x, y)
    g.knowledge(v.pid).seen[9000] = {"kind": fang.SOLDIER, "c": BOW_CODE, "t": g.t, "x": x + 20.0, "y": y}
    assert g.bows_near(v, x, y) == 1 and not g.dim_food(v, x, y)
    g.t += 61.0
    assert g.dim_food(v, x, y)  # a minute later it may try


def test_with_no_way_in_the_dark_it_waits_where_it_is_dark():
    g, v, herd = wounded()
    g.dim_way = lambda *a, **k: None
    at = v.x, v.y
    g._goto(v, v.x + 5.0, v.y)
    assert g.bot_walk(v, herd[0].x, herd[0].y) is False
    for _ in range(20):
        g.vampire_bot = lambda u, dt: None
        g.step(0.05)
    assert math.hypot(v.x - at[0], v.y - at[1]) < 0.5
    lx, ly, r = g.known_pools()[0]  # and out of the light first when it stands in it
    v.x, v.y = g._walkable(lx, ly + r - 1.0)
    assert g.leave_light(v)


def test_it_waits_out_no_sunrise_for_want_of_a_dark_way_home():
    g, v, _herd = wounded()
    g.dim_way = lambda *a, **k: None
    went = []
    g.t += g.left - 12.0 * g._f()
    g.phase, g.left, g.day = fang.clock_at(g.t, g.speed)
    real = g._goto
    g._goto = lambda u, *a, **k: went.append(a) or real(u, *a, **k)
    go(g, 1.0, lambda: False)
    assert went


def test_a_lamp_its_side_never_saw_changes_no_way():
    g, v, herd = wounded()
    layer = g.dim_layer()
    mask = g.paths.masks[layer]
    x, y = v.x + 6.0, v.y + 4.0
    rows = dict(g.vrows)
    b = next(b for d in range(0, 12) if (b := g.place_building("torch", x + d, y, done=True)) is not None)
    g.vrows.clear()
    g.vrows.update(rows)
    g.vknown.discard(b.bid)
    assert g.dim_layer() == layer
    g.vrows[b.bid] = (g._vrow(b), g._light_of(b))
    g.vknown.add(b.bid)
    g.vknown_ver += 1
    assert g.dim_layer() != layer and g.paths.masks[g.dim_layer()] != mask


# ---------------------------------------------------------------------------------------------------- before the lamps go on
def by_a_lamp(left=30.0, near=3.0):
    """Late in the afternoon: a bot in shade `near` m past an unlit lamp's reach (or as near as shade lies), awake."""
    g, (v,), (w,) = stage(4.0, night=2, at=60.0)
    g.units.pop(w.uid)
    for u in [u for u in g.units.values() if u.kind == fang.HERO]:
        u.x, u.y = g._walkable(g.play[0] + 3.0, g.play[1] + 3.0)
    f = g._f()
    st = g.static()
    g.t = 2 * (st["day_s"] + st["night_s"]) + st["day_s"] - fang.EDGE_S * f - left * f - 1.0
    g.step(0.0)
    for _ in range(40):
        g.step(0.05)
    assert g.phase == "day"
    v.hp, v.nest, v.state = 0.9 * v.max, None, 0
    lamps = g._side_static(fang.VAMPIRES)[1]["lights"]
    spots = []
    for lx, ly, r, *_ in lamps:
        for k in range(48):
            for d in range(int(2 * (r + 5))):
                x, y = lx + d / 2 * math.cos(k * math.pi / 24), ly + d / 2 * math.sin(k * math.pi / 24)
                if g._free_nav(x, y) and g.shaded(x, y):
                    spots.append((abs(d / 2 - r - near), x, y))
    assert spots
    _d, v.x, v.y = min(spots)
    v.retreat = v.goal = v.flee = None
    return g, v


def test_before_dusk_it_leaves_the_lamp_and_is_gone_when_it_burns():  # round 1, test 6
    g, v = by_a_lamp()
    assert g.lamp_near(v.x, v.y)
    x, y = v.x, v.y
    assert go(g, 60, lambda: g.night()) or g.night()
    assert not g.lamp_near(v.x, v.y) or not any(math.hypot(lx - v.x, ly - v.y) < r for lx, ly, r in g.known_pools()), (x, y, v.x, v.y)


def test_earlier_in_the_day_and_asleep_nothing_changes():
    from arcade.games.fang_vampire import SLEEPING
    g, v = by_a_lamp(left=60.0)
    assert g.left > fd.LAMP_EARLY_S * g._f() and g.lamp_leave(v) is False
    g, v = by_a_lamp(left=20.0)
    v.state = SLEEPING
    assert g.lamp_leave(v) is False


def test_a_lamp_it_never_saw_does_not_move_it():
    g, v = by_a_lamp(left=20.0)
    g._side_static = lambda side, real=g._side_static: (real(side)[0], {**real(side)[1], "lights": []})
    assert g.lamp_leave(v) is False


def test_looking_for_a_dark_way_is_cheap():
    g, v, herd = wounded()
    x, y = herd[0].x, herd[0].y

    def afresh():
        g._dim_of = None
        g.dim_way(v, x, y)
    new, kept = best_of(afresh), best_of(lambda: g.dim_way(v, x, y))
    print(f"a dark way: {kept:.3f} ms, {new:.2f} ms when a lamp changed")
    assert kept < 0.1 * perf_scale() and new < 5.0 * perf_scale()
