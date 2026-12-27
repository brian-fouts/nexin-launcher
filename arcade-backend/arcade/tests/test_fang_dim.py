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


def test_the_way_round_a_pool_stays_two_metres_clear_of_it():
    g, v, herd = wounded()
    x, y = herd[0].x, herd[0].y
    assert not g._clear_leg(v.x, v.y, x, y)  # the straight way leads through the village
    way = g.dim_route(v, x, y)
    assert len(way) > 2 and way[-1] == (x, y)
    legs = list(zip([(v.x, v.y), *way], way))
    for (ax, ay), (bx, by) in legs:
        for k in range(51):
            px, py = ax + (bx - ax) * k / 50, ay + (by - ay) * k / 50
            assert all(math.hypot(lx - px, ly - py) >= r + fd.DIM_CLEAR - 0.05 for lx, ly, r in g.known_pools())
    lx, ly, r = min(g.known_pools(), key=lambda p: math.hypot(p[0] - x, p[1] - y))
    assert g.dim_route(v, lx + 0.5 * r, ly) is None  # something in the light: no such way


def test_a_wounded_bot_walks_round_the_light_to_the_herd_and_a_healthy_one_as_built():  # round 1, test 5
    g, v, herd = wounded()
    x, y = herd[0].x, herd[0].y
    near = []

    def there():
        near.append(clear(g, v))
        return math.hypot(v.x - x, v.y - y) < 4.0
    g.vampire_bot = lambda u, dt: g.bot_walk(u, x, y)
    assert go(g, 60, there)
    assert min(near) >= fd.DIM_CLEAR - 0.6  # it cuts a corner of its ring by a step at most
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
    g.dim_route = lambda *a, **k: None
    v.dim_ways.clear()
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
    g.dim_route = lambda *a, **k: None
    went = []
    g.t += g.left - 12.0 * g._f()
    g.phase, g.left, g.day = fang.clock_at(g.t, g.speed)
    real = g._goto
    g._goto = lambda u, *a, **k: went.append(a) or real(u, *a, **k)
    go(g, 1.0, lambda: False)
    assert went


def test_a_lamp_its_side_never_saw_changes_no_way():
    g, v, herd = wounded()
    x, y = herd[0].x, herd[0].y
    before = g.dim_route(v, x, y)
    (ax, ay), (bx, by) = before[0], before[1]
    pools, rows = g.known_pools(), dict(g.vrows)
    b = next(b for d in range(0, 12) if (b := g.place_building("torch", (ax + bx) / 2 + d, (ay + by) / 2 + d, done=True)) is not None)
    g.vrows.clear()
    g.vrows.update(rows)
    g.vknown.discard(b.bid)
    assert g.known_pools() == pools and g.dim_route(v, x, y) == before
    g.vrows[b.bid] = (g._vrow(b), g._light_of(b))
    g.vknown.add(b.bid)
    g.vknown_ver += 1
    assert len(g.known_pools()) == len(pools) + 1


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
    g.dim_route(v, x, y)
    cost = best_of(lambda: g.dim_route(v, x, y))
    print(f"a dark way: {cost:.3f} ms")
    assert cost < 0.5 * perf_scale()


def test_a_walk_that_still_led_into_the_light_is_not_tried_again_at_once():
    """Something in the way bent its path into a pool: it stepped out and in again for the rest of the night."""
    g, v, herd = wounded(far=False)
    x, y = herd[0].x, herd[0].y
    assert g.bot_walk(v, x, y) and v.dim_walk
    v.goal = (x, y)
    g.dim_wrong(v)
    assert v.goal is None and v.dim_walk is None
    assert g.dim_way(v, x, y) is None and not g.dim_food(v, x + 3.0, y)
    assert g.dim_way(v, x + 12.0, y) is not None  # elsewhere it may
    g.t += fd.BAD_S * g._f() + 0.1
    assert g.dim_way(v, x, y) is not None
