"""Of Fire and Fang: in a burnt nest the light is the open day's, for sight, the vampire's own status and the bots alike
("Numbers (ST)" item 10g, the fault of its own; docs/arcade/of-fire-and-fang.md)."""
import json
import math

import pytest

from arcade.games import fang, fang_shade, fang_vampire as fv
from arcade.tests.test_fang_bots import burn_game

def spots(g):
    return [(float(s["x"]), float(s["y"]), s["kind"]) for a in g.m["nest_areas"] for s in a["spots"]]


def scene(i=0, burnt=True):
    """Noon, nobody but a vampire in nest spot i and a hero some 7 m off with a clear line to it; `burnt`: until dusk."""
    g = burn_game()
    h, v = g.units[g.by_pid["h0"]], g.units[g.by_pid["v0"]]
    for u in [u for u in g.units.values() if u not in (h, v)]:
        g.units.pop(u.uid)
    x, y, _ = spots(g)[i]
    v.nest = (x, y, "spot")
    at(g, v, x, y)
    for off in (7.0, 5.0, 9.0, 12.0, 15.0):
        for k in range(24):
            h.x, h.y = g._walkable(x + off * math.cos(k * math.pi / 12), y + off * math.sin(k * math.pi / 12))
            if math.hypot(h.x - x, h.y - y) > 4.0 and g.unit_los(h, v):
                break
        else:
            continue
        break
    assert g.unit_los(h, v)
    if burnt:
        burn(g, x, y)
    return g, h, v, (x, y)


def burn(g, x, y):
    g.burnt[x, y] = g.t + g.left


def at(g, v, x, y):
    v.x, v.y, v.mx, v.my = x, y, 0.0, 0.0


def beside(g, x, y):
    """The nearest shade outside the burnt part, 1.5 m clear of its rim: the thicket's."""
    out = [(math.hypot(px - x, py - y), px, py) for k in range(g.nav.w * g.nav.h) if g.nav.walk[k] for px, py in (g.nav.center(k),)
           if math.hypot(px - x, py - y) < 14.0 and g.cast_depth(px, py) > 0 and
           not any(g.burnt_at(px + dx, py + dy) for dx, dy in ((0, 0), (1.5, 0), (-1.5, 0), (0, 1.5), (0, -1.5)))]
    return min(out)[1:]


def look(g, v):
    """What the person of the village sees of it, and what its own page is told."""
    g._sight()
    g._sun_units(0.0)
    g._update_player("h0")
    rows = g.view("h0")["u"]
    return v.uid in rows[0::7], g.view("v0")["me"]


@pytest.mark.parametrize("i", range(9))
def test_a_vampire_in_a_burnt_nest_is_seen_and_told_so_and_beside_it_in_the_thicket_neither(i):
    g, h, v, (x, y) = scene(i, burnt=False)
    seen, me = look(g, v)
    assert not seen and me["hidden"] is True and me["shade"] is True and me["seen_by"] is None  # asleep in its nest
    burn(g, x, y)
    seen, me = look(g, v)
    assert seen and me["hidden"] is False and me["seen_by"] == "light" and me["shade"] is False
    assert me["light"] >= fang.T_DETECT and me["shade_end"] == 0.0 and g.sunlit(v)
    at(g, v, *beside(g, x, y))
    g.reveals.clear()
    seen, me = look(g, v)
    assert not seen and me["hidden"] is True and me["seen_by"] is None and me["shade"] is True and not g.sunlit(v)


def test_the_doorway_goes_with_the_spot_and_two_metres_are_the_limit():
    g, h, v, (x, y) = scene(next(i for i, s in enumerate(spots(burn_game())) if s[2] in ("cave",)))
    for px, py in ((x, y - fang_shade.DOOR_LIP + 0.1), (x + 1.9, y), (x, y + 1.9)):
        at(g, v, px, py)
        assert look(g, v)[0], (px - x, py - y)
    for px, py in ((x, y + 2.1), (x + 2.1, y + 0.5)):
        assert not g.burnt_at(px, py) and g.shade_depth(px, py) == g.cast_depth(px, py, None, 2)


def test_every_question_about_shade_gives_the_same_answer_there():
    g, h, v, (x, y) = scene()
    nav, mask = g.nav, g.window_mask()
    burnt = shady = 0
    for k in range(nav.w * nav.h):
        px, py = nav.center(k)
        if math.hypot(px - x, py - y) > 12.0:
            continue
        gone = g.burnt_at(px, py)
        assert g.shade_depth(px, py) == (0 if gone else g.cast_depth(px, py, None, 2))
        assert g.shaded(px, py) == g.shaded_at(px, py, g.t) == (not gone and g.cast_depth(px, py) > 0)
        if gone:
            burnt += 1
            assert not mask[k] and not g._hide_safe(v, k, []) and g._sunny(g.bucket_at(g.t))(k)
        shady += not gone and g.shaded(px, py)
    assert burnt >= 3 and shady >= 3
    assert not g.shaded(x, y) and g.shaded_at(x, y, g.t + g.left + 1)  # until dusk


def test_a_nest_that_was_not_burnt_and_its_paths_are_as_before():
    g, h, v, (x, y) = scene(0, burnt=False)
    before = (look(g, v), [g.shade_depth(x + dx, y) for dx in range(-6, 7)], g.young_layer())
    ox, oy, _ = spots(g)[4]
    burn(g, ox, oy)
    assert look(g, v) == before[0] and [g.shade_depth(x + dx, y) for dx in range(-6, 7)] == before[1]
    assert g.young_layer() != before[2]  # a path of before doesn't lead through the fire


def test_at_night_a_burnt_nest_is_as_dark_as_any_and_the_next_day_it_has_its_shade_again():
    g, h, v, (x, y) = scene()
    st = g.static()
    for t, night in ((st["day_s"] + 0.5 * st["night_s"], True), (st["day_s"] + st["night_s"] + 0.5 * st["day_s"], False)):
        g.t = t
        g.phase, g.left, g.day = fang.clock_at(t, g.speed)
        g.step(0.0)
        at(g, v, x, y)
        g.reveals.clear()
        seen, me = look(g, v)
        assert g.night() == night and not g.burnt_at(x, y)
        assert not seen and me["hidden"] is True and me["shade"] is (None if night else True)


def test_a_person_learns_nothing_beyond_what_they_see():
    g, h, v, (x, y) = scene()

    def told():
        g._sight()
        g._update_player("h0")
        view = {k: x for k, x in g.view("h0").items() if k != "clock"}
        return json.dumps(view, sort_keys=True, default=str)
    at(g, v, *beside(g, x, y))
    near = told()
    at(g, v, *g._walkable(g.play[2] - 4, g.play[3] - 4))
    v.light = 0.0
    far = json.loads(told())
    assert json.loads(near)["u"] == [n for n in far["u"]] and near == json.dumps(far, sort_keys=True)  # in the thicket: as if it weren't there
    empty = told()
    at(g, v, x, y)
    h.x, h.y = min((g._walkable(x + r * math.cos(a), y + r * math.sin(a)) for r in (45.0, 60.0) for a in (0, 1.57, 3.14, 4.71)),
                   key=lambda p: -math.hypot(p[0] - x, p[1] - y))
    assert math.hypot(h.x - x, h.y - y) > g.sight_range(fang.HUMANS)
    burning = told()
    at(g, v, *beside(g, x, y))
    assert burning == told() and empty != burning  # out of sight: the same whether it burns there or not


def test_the_warning_doesnt_wait_and_the_burn_itself_is_as_it_was():
    g, h, v, (x, y) = scene(0, burnt=False)
    g.step(0.05)
    assert v.shade_end is None and v.state == fv.SLEEPING
    burn(g, x, y)
    hp = v.hp
    g.step(0.05)
    assert v.shade_end == 0.0 and g.view("v0")["me"]["shade"] is False
    for _ in range(60):
        g.step(0.05)
    assert v.hp < hp or v.burn > 0


def test_a_raid_in_a_burnt_nest_goes_as_built():
    """Its roof and mouth still stand: half damage in its own nest, and the spot can be picked again (dark from dusk)."""
    g, h, v, (x, y) = scene()
    g._sight()
    assert g.in_own_nest(v) and g.on_hurt(v, h, 10.0) == 5.0
    v.nest = None
    assert g.pick_nest(v) and v.nest[:2] == (x, y)


def test_a_young_vampire_in_the_thicket_doesnt_step_into_it_and_one_in_it_walks_out():
    g, h, v, (x, y) = scene()
    v.level = 1
    assert g.young(v)
    at(g, v, *beside(g, x, y))
    g._sight()
    assert not g.step_ok(v, x, y)
    at(g, v, x, y)
    g._sight()
    assert g.step_ok(v, *beside(g, x, y)) and g.step_ok(v, x + 0.2, y)
    cells = g._retreat_target(v)
    assert cells and not g.burnt_at(*g.nav.center(cells[-1])) and g.shaded(*g.nav.center(cells[-1]))
