"""Of Fire and Fang step 37a: every question "how light is it there" goes to one function (fang_light.light, LS-R6), and
without buildings in the way it answers as before (LS-R8). The functions it took over stand here as they were, as the
measure. What the buildings change (step 37b): test_fang_shadow.py."""
import math
import random
import re
from pathlib import Path

import pytest

from arcade.games import fang, fang_light, fang_maps, fang_sun
from arcade.games import fang_night as fn
from arcade.games import fang_targets as ft
from arcade.games.fang_village import LIGHT_R
from arcade.tests.test_fang_night11 import nightfall

SAME = 1e-12  # (d / r) ** 2 and d * d / (r * r) may differ in the last bit (so did the old functions among themselves)


@pytest.fixture(autouse=True)
def nothing_in_the_way(monkeypatch):
    monkeypatch.setattr(fang_light, "LIGHT_BLOCKERS", frozenset())


def match(humans, vampires, person=True, seed=1, skill="hard"):
    """A match on Fast with bots; with `person`, somebody real is one of the humans: the recall, repairs and targets run."""
    g = fang.Game({"speed": "fast", "bot_skill": skill}, random.Random(seed))
    if person:
        assert g.seat("h0", "Hero", fang.HUMANS)
    for _ in range(humans - person):
        g.add_bot(fang.HUMANS)
    for _ in range(vampires):
        g.add_bot(fang.VAMPIRES)
    g.begin()
    return g


# ---------------------------------------------------------------------------------------------------- as it was
def old_light(lights, x, y):
    """torch_light, spot_light, bot_light and _known_light."""
    return max((fang_sun.pool(math.hypot(lx - x, ly - y), r) for lx, ly, r, lit in lights if lit), default=0.0)


def old_sight_light(lights, ux, uy):
    torch = 0.0
    for lx, ly, r, lit in lights:
        d2 = (lx - ux) ** 2 + (ly - uy) ** 2
        if lit and d2 <= r * r:
            torch = max(torch, 1.0 - fang_sun.POOL_EDGE * d2 / (r * r))
    return torch


def old_dark_way(lights, x0, y0, x1, y1, t=fang_sun.T_DETECT):
    n = max(1, int(math.hypot(x1 - x0, y1 - y0) / 2))
    return all(old_light(lights, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) < t for i in range(n + 1))


def home(g):
    return g._lights_seen(g.hrows)


def old_spots(g):
    """`lit_spots`' cells: every cell against every light, the light 1 m past its middle."""
    nav, (vx, vy) = g.nav, (g.m["village"]["x"], g.m["village"]["y"])
    R = fang_maps.enclosure_r(g.s0) + fang_maps.LIT_PAD_M
    posts = {nav.cell_of(x, y) for x, y in g.posts.values()}
    braziers = {(b.light[0], b.light[1]) for b in g.buildings.values() if b.light is not None and b.kind == "brazier"}
    lit = [(i, *lt[:3], tuple(lt[:2]) in braziers) for i, lt in enumerate(home(g)) if lt[3]]
    out = []
    for k in nav._cells_in_rect(vx - R, vy - R, vx + R, vy + R):
        x, y = nav.x0 + (k % nav.w + 0.5) * nav.cell, nav.y0 + (k // nav.w + 0.5) * nav.cell
        if not nav.walk[k] or nav.gate[k] or k in posts or math.hypot(x - vx, y - vy) > R:
            continue
        each = [(fang_sun.pool(math.hypot(lx - x, ly - y) + fn.SPOT_SLACK_M, r), i, b) for i, lx, ly, r, b in lit]
        v, i = max(((v, i) for v, i, _ in each), key=lambda e: (e[0], -e[1]), default=(0.0, -1))
        if v >= fn.LIT_SPOT:
            out.append((k, x, y, v, i, any(b and v >= fn.LIT_SPOT for v, _, b in each)))
    return sorted(out, key=lambda s: (not s[5], -round(s[3], 1), s[0]))


def same(a, b):
    """The same light, and the same side of each number a rule compares it with."""
    return abs(a - b) <= SAME and all((a >= n) == (b >= n) for n in (fang_sun.T_DETECT, fn.LIT_SPOT))


# ---------------------------------------------------------------------------------------------------- the same answers
@pytest.mark.parametrize("seed", range(3))
def test_2000_points_answer_as_before(seed):
    g, rnd = match(3, 3, seed=seed), random.Random(seed)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    while len(g.lights) < fang.MAX_LIGHTS:
        g.lights.append([round(vx + rnd.uniform(-40, 40), 1), round(vy + rnd.uniform(-40, 40), 1), rnd.choice(list(LIGHT_R.values())), int(rnd.random() < 0.8)])
    g.static_version += 1
    nightfall(g, 1)
    g.phase = "night"
    assert g.lights_on()
    known = g.bn_lights()
    for n in range(2000):
        x, y = vx + rnd.uniform(-60, 60), vy + rnd.uniform(-60, 60)
        if n % 4 == 0:  # on a light's edge, give or take a hair
            lx, ly, r, _ = rnd.choice(g.lights)
            a, d = rnd.uniform(0, 2 * math.pi), r + rnd.choice((-1e-6, 1e-6, -0.01, 0.01))
            x, y = lx + d * math.cos(a), ly + d * math.sin(a)
        was = old_light(g.lights, x, y)
        assert same(g.torch_light(x, y), was) and same(g.pool_light(x, y), was) and same(g.spot_light(x, y), old_light(home(g), x, y)) and same(g.bot_light(x, y), old_light(known, x, y))
        assert same(g.torch_light(x, y), old_sight_light(g.lights, x, y))
        x1, y1 = x + rnd.uniform(-30, 30), y + rnd.uniform(-30, 30)
        assert g._dark_way(x, y, x1, y1) == old_dark_way(known, x, y, x1, y1)


@pytest.mark.parametrize("humans,person,seed", [(3, True, 5), (3, False, 5), (1, True, 8)])
def test_a_seeded_night_answers_as_before(humans, person, seed):
    """From before the recall to after dawn: whatever the game itself asks, and every unit in every sight pass."""
    g = match(humans, 3, person, seed)
    asked = dict.fromkeys(("torch", "spot", "bot", "way", "spots", "sight", "out"), 0)
    torch, spot, bot, way, spots, sight = g.torch_light, g.spot_light, g.bot_light, g._dark_way, g.lit_spots, g._sight
    known = g.bn_lights

    def checked(name, now, old, eq=same):
        def ask(*at):
            asked[name] += 1
            got, was = now(*at), old(*at)
            assert eq(got, was), (name, at, got, was)
            return got
        return ask

    def check_spots():
        had = g._lit_spots
        got = spots()
        if got is not had:  # made anew: over the ground as it is now
            asked["spots"] += 1
            was = old_spots(g)
            assert [(s[0], s[1], s[2], s[4], s[5]) for s in got.spots] == [(s[0], s[1], s[2], s[4], s[5]) for s in was]
            assert all(abs(a[3] - b[3]) <= SAME for a, b in zip(got.spots, was))
        return got

    def check_sight():
        sight()
        for u in g.units.values():
            if u.alive:
                was = old_sight_light(g.lights, u.x, u.y) if g.lights_on() else 0.0
                asked["sight"] += 1
                assert u.lit == (was >= fang_sun.T_DETECT) and (u.kind == fang.VAMPIRE or same(u.light, fang_sun.light(g.night(), 0, (was,))))

    g.torch_light = checked("torch", torch, lambda x, y: old_light(g.lights, x, y) if g.lights_on() else 0.0)
    g.spot_light = checked("spot", spot, lambda x, y: old_light(home(g), x, y))
    g.bot_light = checked("bot", bot, lambda x, y: old_light(known(), x, y) if g.lights_on() else 0.0)
    g._dark_way = checked("way", way, lambda *seg: not g.lights_on() or old_dark_way(known(), *seg), eq=lambda a, b: a == b)
    g.lit_spots, g._sight = check_spots, check_sight
    fall = nightfall(g, 1)
    if person:
        g.command("h0", {"t": "target", "k": ft.LIGHTS, "n": 1})
    f = fang_maps.time_factor("fast")
    while g.t < fall + (fang_maps.NIGHT_S + 5) * f:
        if g.tick_no in (900, 1900):  # some lights go out while people stand by them, and burn again
            for lt in g.lights[::2]:
                lt[3] ^= 1
            g.static_version += 1
            asked["out"] += 1
        g.step(0.05)
    print(asked)
    assert g.night_contacts and all(asked[k] for k in ("torch", "bot", "way", "sight", "out"))
    assert not person or asked["spots"] >= 2 and asked["spot"]


# ---------------------------------------------------------------------------------------------------- the one place
def test_only_fang_light_works_out_a_lights_pool():
    """No other file of the game has the formula: a new caller asks one of the three views. fang_botnight's feint
    turns it round (at which distance is a light this strong) and asks for the light there."""
    games = Path(fang_light.__file__).parent
    own = {"fang_light.py", "fang_sun.py"}
    found = {p.name for p in games.glob("fang*.py") if p.name not in own and re.search(r"POOL_EDGE|fang_sun\.pool|import .*\bpool\b", p.read_text())}
    assert found == {"fang_botnight.py"}
    assert (games / "fang_botnight.py").read_text().count("POOL_EDGE") == 1


def test_a_light_changed_in_place_counts_at_once_and_out_and_on_again_is_no_change():
    g = match(1, 1)
    lt = g.lights[0]
    lt[3], state = 1, g.light_real().state
    at, ver = (lt[0] + 1, lt[1]), g.light_real().light_ver
    lit = g.lit_spots()
    assert g.spot_light(*at) > 0.9 and g.light_real().light_ver == ver
    others = [o for o in g.lights if o is not lt]
    lt[3] = 0
    assert g.spot_light(*at) == pytest.approx(old_light(others, *at), abs=SAME) and g.light_real().state != state
    lt[3] = 1
    assert g.spot_light(*at) > 0.9 and g.light_real().state == state
    assert g.lit_spots() is lit  # the costly answer is kept, over the ground as it was: as before 37a
    g.lights.append([lt[0] + 30.0, lt[1], 10.0, 1])
    assert g.spot_light(lt[0] + 30.0, lt[1]) == 1.0 and g.lit_spots() is not lit


def test_the_strongest_lamp_is_the_first_of_equals_and_none_where_none_reaches():
    f = fang_light.Field(fang_light.Tables())
    f.set([[0, 0, 10, 1], [8, 0, 10, 1], [4, 0, 10, 0], [20, 0, 18, 1]], ())
    assert fang_light.pool(f.near(4, 0), 4, 0)[1][:2] == (0, 0)
    assert fang_light.pool(f.near(7, 0), 7, 0)[1][:2] == (8, 0)
    assert fang_light.pool(f.entries, -10.5, 0) == (0.0, None)
