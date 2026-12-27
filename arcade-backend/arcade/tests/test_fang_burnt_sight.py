"""Of Fire and Fang: in a burnt nest the light is the open day's, for sight, the vampire's own status and the bots alike
("Numbers (ST)" item 10g, the fault of its own; docs/arcade/of-fire-and-fang.md)."""
import json
import math
import pathlib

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


def knows(g, v, on=True):
    """v saw every fire there is, or none."""
    v.fires = {(s, g.fire_no.get(s)) for s in g.burnt} if on else None


def at(g, v, x, y):
    v.x, v.y, v.mx, v.my = x, y, 0.0, 0.0


def cast(g, x, y, need=2):
    """The shade by what stands there, a fire or not."""
    return g.shade.depth(x, y, g.sun, need)


def beside(g, x, y):
    """The nearest shade outside the burnt part, 1.5 m clear of its rim: the thicket's."""
    out = [(math.hypot(px - x, py - y), px, py) for k in range(g.nav.w * g.nav.h) if g.nav.walk[k] for px, py in (g.nav.center(k),)
           if math.hypot(px - x, py - y) < 14.0 and cast(g, px, py) > 0 and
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
        assert not g.burnt_at(px, py) and g.shade_depth(px, py) == cast(g, px, py)


def test_every_question_about_shade_gives_the_same_answer_there():
    g, h, v, (x, y) = scene()
    knows(g, v)
    nav, mask = g.nav, g.window_mask(burnt=g._burnt_cells(v))
    burnt = shady = 0
    for k in range(nav.w * nav.h):
        px, py = nav.center(k)
        if math.hypot(px - x, py - y) > 12.0:
            continue
        gone = g.burnt_at(px, py)
        assert g.shaded_known(v, px, py) == g.shaded(px, py)
        assert g.shade_depth(px, py) == (0 if gone else cast(g, px, py))
        assert g.shaded(px, py) == g.shaded_at(px, py, g.t) == (not gone and cast(g, px, py) > 0)
        if gone:
            burnt += 1
            assert not mask[k] and not g._hide_safe(v, k, []) and g._sunny(g.bucket_at(g.t), g._burnt_cells(v))(k)
        shady += not gone and g.shaded(px, py)
    assert burnt >= 3 and shady >= 3
    assert not g.shaded(x, y) and g.shaded_at(x, y, g.t + g.left + 1)  # until dusk


def test_a_nest_that_was_not_burnt_and_its_paths_are_as_before():
    g, h, v, (x, y) = scene(0, burnt=False)
    before = (look(g, v), [g.shade_depth(x + dx, y) for dx in range(-6, 7)], g.young_layer(v))
    ox, oy, _ = spots(g)[4]
    burn(g, ox, oy)
    assert look(g, v) == before[0] and [g.shade_depth(x + dx, y) for dx in range(-6, 7)] == before[1]
    assert g.young_layer(v) == before[2]  # it saw nothing of it
    knows(g, v)
    assert g.young_layer(v) != before[2]  # a path of before doesn't lead through the fire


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


def clock(g, day, part):
    """That day's time: 0..1 of the day, 1..2 of the night after it."""
    st = g.static()
    g.t = (day - 1) * (st["day_s"] + st["night_s"]) + (part * st["day_s"] if part <= 1 else st["day_s"] + (part - 1) * st["night_s"])
    g.step(0.0)


def blow(g, v, h):
    return g.on_hurt(v, h, 10.0)


@pytest.mark.parametrize("i", range(9))
def test_a_burnt_nest_halves_no_damage_until_dusk(i):
    g, h, v, (x, y) = scene(i, burnt=False)
    near = beside(g, x, y)
    burn(g, x, y)
    g.burnt.clear()
    spots_ = ((x, y),) + ((near,) if math.hypot(near[0] - x, near[1] - y) <= 8.0 else ())
    for p in spots_:
        at(g, v, *p)
        assert blow(g, v, h) == 5.0
    burn(g, x, y)
    for p in spots_:
        at(g, v, *p)
        assert blow(g, v, h) == 10.0 and not g.in_own_nest(v) and not g.holds_nest(v, x + 20, y)
    for day, part in ((1, 1.5), (2, 0.5)):  # that night, and the next day in its shade
        clock(g, day, part)
        for p in spots_:
            at(g, v, *p)
            assert blow(g, v, h) == 5.0, (day, part)


def test_another_vampires_burnt_nest_changes_nothing_in_ones_own():
    g, h, v, (x, y) = scene(0, burnt=False)
    burn(g, *spots(g)[4][:2])
    assert blow(g, v, h) == 5.0 and not g.nest_burnt(v)


def test_a_burnt_spot_cant_be_picked_until_dusk_and_the_player_is_told_why():
    g, h, v, (x, y) = scene()
    v.nest = old = (*spots(g)[4][:2], "other")
    g.fx.clear()
    g.command("v0", {"t": "nest"})
    said = [e for e in g.fx if e["k"] == "feedno"]
    assert v.nest == old and [(e["to"], e["why"]) for e in said] == [("v0", fv.NEST_BURNT)]
    clock(g, 1, 1.5)
    at(g, v, x, y)
    g.command("v0", {"t": "nest"})
    assert v.nest[:2] == (x, y)


def test_the_words_are_the_pages_own():
    page = pathlib.Path(__file__).parents[3] / "arcade-frontend" / "src" / "games" / "fangCreatures.ts"
    if not page.exists():
        pytest.skip("the frontend isn't in this image")
    assert f'text: "{fv.NEST_BURNT}"' in page.read_text()


def test_nobody_sleeps_in_a_burnt_nest_until_dusk():
    g, h, v, (x, y) = scene(0, burnt=False)
    h.x, h.y = g._walkable(g.play[2] - 4, g.play[1] + 4)
    v.hp = v.max = 1e6
    g.step(0.05)
    assert v.state == fv.SLEEPING
    at(g, h, *g._walkable(x, y - 6.4))
    g.res["wood"] = 50
    assert g.start_burn(h)
    h.act = (*h.act[:2], g.t)
    g.fx.clear()
    g.step(0.05)
    assert g.burnt_at(x, y) and any(e["k"] == "raid" and e.get("burn") and e["to"] == "v0" for e in g.fx)  # woken and told
    for _ in range(40):
        g.step(0.05)
        assert v.state != fv.SLEEPING  # it stands still in it: awake, no sleep again
    clock(g, 2, 0.5)
    at(g, v, x, y)
    v.waker = None
    g.step(0.05)
    assert v.state == fv.SLEEPING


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


# ------------------------------------------------------------- a bot knows of the fires a player could know of (cto, 2026-12-27)
def bot_day(level=1, i=0, burnt=True):
    """Noon, a bot's vampire of `level` and a hero, both far from nest spot i, which burns unless told otherwise."""
    g, h, v, (x, y) = scene(i, burnt=burnt)
    g.bots.add("v0")
    v.level, v.hp, v.max = level, 1e6, 1e6
    far = max((s for s in spots(g)), key=lambda s: math.hypot(s[0] - x, s[1] - y))[:2]
    at(g, v, *far)
    at(g, h, *min((g._walkable(cx, cy) for cx in (g.play[0] + 4, g.play[2] - 4) for cy in (g.play[1] + 4, g.play[3] - 4)),
                  key=lambda p: -min(math.dist(p, far), math.dist(p, (x, y)))))
    return g, h, v, (x, y)


def choices(g, v, x, y):
    """All a bot's day goes by about a nest at x, y."""
    k = g.nav.cell_of(x, y)
    g.paths.cache.clear()
    p = g.young_path(v, x, y)
    while not p.done:
        g.paths.run()
    return (p.path, k in g._burnt_cells(v), g._hide_safe(v, k, []), g.nest_burnt(v, known=True), g.bot_exposed(v),
            g.shaded_known(v, x, y), g.window_mask(burnt=g._burnt_cells(v))[k], g.way_shaded(v, [k, k], [g.t]))


@pytest.mark.parametrize("i", range(9))
def test_a_nest_burnt_out_of_sight_changes_no_path_and_no_choice_and_seen_it_does(i):
    g, h, v, (x, y) = bot_day(i=i, burnt=False)
    g._update_player("v0")
    before = choices(g, v, x, y)
    burn(g, x, y)
    assert math.dist((v.x, v.y), (x, y)) > g.sight_range(fang.VAMPIRES)
    g._update_player("v0")
    assert not v.fires and choices(g, v, x, y) == before
    assert not g.shaded(x, y) and g.nest_burnt(v)  # the truth is what it is: seen, burnt and hurt there as ever
    ox, oy = v.x, v.y
    at(g, v, x, y - 7.0)
    g._update_player("v0")
    at(g, v, ox, oy)
    after = choices(g, v, x, y)
    assert v.fires == {((x, y), None)} and after[1:] == (True, False, True, True, False, 0, False) and (after[0] != before[0] or before[0] is None)
    clock(g, 2, 0.5)
    assert not g.known_fires(v)


def test_it_learns_of_a_fire_it_saw_burn_but_not_of_another_there_later():
    g, h, v, (x, y) = bot_day(burnt=False)
    ox, oy = v.x, v.y
    at(g, h, *g._walkable(x, y - 6.4))
    g.res["wood"] = 50
    assert g.start_burn(h)
    g._update_player("v0")
    assert not v.fires  # too far
    at(g, v, x, y - 7.5)
    g._update_player("v0")
    at(g, v, ox, oy)
    assert v.fires and not g.known_fires(v)  # it burns, it isn't burnt yet
    no = h.act[2]
    h.act = None  # broken off, and lit again with nobody by
    g.t += 1.0
    assert g.start_burn(h) and h.act[2] != no
    g.t = h.act[2]
    g.burn_tick(h)
    assert g.burnt_at(x, y) and not g.known_fires(v)
    v.fires = {((x, y), g.fire_no[x, y])}
    assert (x, y) in g.known_fires(v)


def test_a_second_heros_fire_at_the_same_nest_is_the_same_fire():
    g, h, v, (x, y) = bot_day(burnt=False)
    h2 = type(h)(h.uid + 900, h.kind, h.side, 0, 0, h.hp, h.base)
    g.units[h2.uid] = h2
    g.res["wood"] = 100
    for i, u in enumerate((h, h2)):
        at(g, u, *g._walkable(x, y - 6.4))
        g.t += 5.0 * i
        assert g.start_burn(u)
    g.t = h.act[2]
    g.burn_tick(h)
    knows(g, v)  # it saw this one; from here on nothing more
    assert h2.act is not None and g.nest_burnt(v, known=True)
    g.t = h2.act[2]
    g.burn_tick(h2)
    assert h2.act is None and g.nest_burnt(v) and g.nest_burnt(v, known=True)


@pytest.mark.parametrize("way", ["stands in it", "sleep broken", "refused", "kept out"])
def test_it_learns_without_a_look(way):
    g, h, v, (x, y) = bot_day(burnt=way != "sleep broken")
    g.spot_seen = lambda *a: False
    assert not g.known_fires(v)
    if way == "stands in it":
        at(g, v, x, y)
        g._sight()
        g._sun_units(0.05)
    elif way == "sleep broken":
        at(g, v, x, y)
        h.act = ("burn", (x, y), g.t)
        g.burn_tick(h)
    elif way == "refused":
        at(g, v, x + 2.5, y)
        assert not g.burnt_at(v.x, v.y) and not g.pick_nest(v)
    else:
        at(g, v, *beside(g, x, y))
        g._sight()
        assert not g.step_ok(v, x, y)
    assert g.known_fires(v) and g.nest_burnt(v, known=True)


@pytest.mark.parametrize("i", range(9))
@pytest.mark.parametrize("level", [1, 4])
def test_a_bot_that_comes_home_to_a_burnt_nest_learns_it_and_stays_away(level, i):
    """It learns on the way, stops in shade and stays: no walking to and fro, not into the fire's sun."""
    g, h, v, (x, y) = bot_day(level=level, i=i)
    near = beside(g, x, y)
    cells = [g.nav.center(k) for k in range(g.nav.w * g.nav.h) if g.nav.walk[k]]
    start = min((p for p in cells if 10.0 < math.dist(p, (x, y)) < 24.0 and g.window_shaded(g.nav.cell_of(*p))),
                key=lambda p: math.dist(p, near), default=near)
    at(g, v, *start)
    v.hide_t = 0.0
    way, learnt = [], None
    f = g._f()
    while len(way) < 60 * f / 0.05:
        g.step(0.05)
        learnt = len(way) if learnt is None and g.known_fires(v) else learnt
        way.append((v.x, v.y))
    if math.dist(way[-1], (x, y)) < 9.0:
        assert learnt is not None
    late = way[len(way) // 2:]
    walked = sum(math.dist(a, b) for a, b in zip(late, late[1:]))
    assert walked <= math.dist(late[0], late[-1]) + 6.0 and not g.burnt_at(*way[-1])


def test_vampires_who_know_the_same_fires_share_one_layer_and_the_others_keep_theirs():
    g, h, v, (x, y) = bot_day()
    w = type(v)(v.uid + 900, v.kind, v.side, v.x, v.y, v.hp, v.base)
    w.level = 1
    own = g.young_layer(w)
    assert g.young_layer(v) == own
    knows(g, v)
    seen = g.young_layer(v)
    assert seen != own and own in g.paths.masks and seen in g.paths.masks
    w.fires = set(v.fires)
    assert g.young_layer(w) == seen
    g.shade.version += 1  # the shade moved on: the old ones go
    g.young_layer(v)
    assert [k for k in g.paths.masks if k[0] == "y"] == [g.young_layer(v)]


def test_nobody_who_stood_in_the_fires_sun_all_day_is_told_of_sun_after_dusk():
    g, h, v, (x, y) = scene(0, burnt=False)
    assert g.shade_ends_in(v) != 0.0 and v.sunmemo is not None
    burn(g, x, y)
    assert g.shade_ends_in(v) == 0.0 and v.sunmemo is None
    g.burnt.clear()  # dusk
    assert g.shade_ends_in(v) != 0.0
