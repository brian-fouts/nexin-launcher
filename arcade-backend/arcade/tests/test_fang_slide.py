"""Of Fire and Fang, first 10 minutes audit 2026-12-20 #9: WASD into an obstacle slides along it instead of sticking.

A player's step that is blocked straight on (a cardinal key into a trunk cell's corner, a stair-stepped edge, a round
rock head-on) steps aside toward a way past within 1.2 m; pressing flat into a straight wall still stops (nothing to
slide along), and AI walkers keep their old moves (the sims' balance is untouched)."""
import math
import random

from arcade.games import fang
from arcade.tests.test_fang import game, noon, unit


def open_spot(g, clear=8.0):
    """A walkable spot with `clear` m of free ground round it (no rocks, cells or edges)."""
    nav = g.nav
    x0, y0, x1, y1 = g.play
    for k in range(len(nav.walk)):
        cx, cy = nav.center(k)
        if not (x0 + clear + 2 < cx < x1 - clear - 2 and y0 + clear + 2 < cy < y1 - clear - 2):
            continue
        if all(g._free(cx + dx, cy + dy) for dx in range(-int(clear), int(clear) + 1)
               for dy in range(-int(clear), int(clear) + 1)):
            return cx, cy
    raise AssertionError("no open spot on the map")


def block(g, x, y):
    """Turn the nav cell at x, y into a blocked cell (a trunk or a wall piece) for this test's match."""
    k = g.nav.cell_of(x, y)
    g.nav.walk[k] = 0
    return k


def press(g, u, deg, ticks=20):
    a = math.radians(deg)
    u.mx, u.my = round(math.cos(a), 9), round(math.sin(a), 9)
    x, y = u.x, u.y
    for _ in range(ticks):
        g._move(u, 0.05)
    return math.hypot(u.x - x, u.y - y)


def test_a_straight_key_into_a_cells_corner_slides_round_it():
    g = noon(game())
    hero = unit(g, "h0")
    cx, cy = open_spot(g)
    k = block(g, cx, cy)
    bx, by = g.nav.center(k)
    c = g.nav.cell
    # just north of the blocked cell, a third of a cell in from its west edge: S hits its top face near the corner
    hero.x, hero.y = bx - c / 2 + 0.3, by + c / 2 + 0.05
    moved = press(g, hero, 270, ticks=30)
    assert moved > 1.0, (hero.x, hero.y)
    assert g._free(hero.x, hero.y)
    assert hero.x < bx - c / 2 or hero.y < by - c / 2  # it went round the west side (or past it)


def test_the_slide_keeps_its_side_and_ai_walkers_keep_their_old_moves():
    g = noon(game())
    hero = unit(g, "h0")
    cx, cy = open_spot(g)
    k = block(g, cx, cy)
    bx, by = g.nav.center(k)
    c = g.nav.cell
    hero.x, hero.y = bx, by + c / 2 + 0.05  # dead centre of the face: either side works, it must not flip-flop
    xs = []
    hero.mx, hero.my = 0.0, -1.0
    for _ in range(30):
        g._move(hero, 0.05)
        xs.append(hero.x - bx)
    moving = [x for x in xs if abs(x) > 1e-6]
    assert moving and (all(x > 0 for x in moving) or all(x < 0 for x in moving))
    # a bot's hero pressing the same face does what it always did (no turn): stays put
    g2 = noon(game())
    g2.bots.add("h0")
    bot = unit(g2, "h0")
    block(g2, cx, cy)
    bot.x, bot.y = bx, by + c / 2 + 0.05
    assert press(g2, bot, 270) < 0.05


def test_flat_into_a_straight_wall_stays_put():
    g = noon(game())
    hero = unit(g, "h0")
    cx, cy = open_spot(g)
    c = g.nav.cell
    for i in range(-3, 4):
        block(g, cx + i * c, cy)
    k = g.nav.cell_of(cx, cy)
    bx, by = g.nav.center(k)
    hero.x, hero.y = bx + 0.2, by + c / 2 + 0.3
    press(g, hero, 270, ticks=10)  # walks up to the wall
    x, y = hero.x, hero.y
    assert press(g, hero, 270, ticks=30) < 0.35  # flush: a turned step would still go into the wall
    assert abs(hero.x - x) < 0.35 and g._free(hero.x, hero.y)


def test_head_on_into_a_round_rock_a_player_eases_round_it():
    g = noon(game())
    hero = unit(g, "h0")
    p0, p1, p2, p3 = g.play
    ex, ey, rx, ry = next(r for r in g.nav.rocks if p0 + 5 < r[0] - r[2] and r[0] + r[2] < p2 - 5
                          and p1 + 5 < r[1] - r[3] and r[1] + r[3] < p3 - 5
                          and g._free(r[0] + r[2] + 0.1, r[1]) and g._free(r[0] + r[2] + 1.5, r[1] + 1.5)
                          and g._free(r[0] + r[2] + 1.5, r[1] - 1.5))
    hero.x, hero.y = ex + rx + 0.05, ey  # on its east side, pressing straight west at its centre
    moved = press(g, hero, 180, ticks=40)
    assert moved > 1.0 and g.nav.in_rock(hero.x, hero.y) is None
    # an AI walker (a bot) head-on still stops at the surface, as before
    g2 = noon(game())
    g2.bots.add("h0")
    bot = unit(g2, "h0")
    bot.x, bot.y = ex + rx + 0.05, ey
    assert press(g2, bot, 180, ticks=40) < 0.3


def test_the_audit_notch_stays_a_notch():
    """The hero the audit saw held at (66.7, 98.3) stood in the seam of two rocks of one outcrop: west is rock either
    way, so W stays put there (any other key leaves), and nothing ends inside a rock."""
    g = noon(game())
    hero = unit(g, "h0")
    for deg in range(0, 360, 45):
        hero.x, hero.y = 66.7, 98.3
        press(g, hero, deg)
        assert g.nav.in_rock(hero.x, hero.y) is None, deg
