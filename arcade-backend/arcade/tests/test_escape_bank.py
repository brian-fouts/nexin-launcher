"""Ice Shenanigans: the bank kills by depth (docs/arcade/ice-shenanigans.md, plan 2026-12-11 step 2; tech I1-I3).
Owner: "the purple ice throws people into the bank but doesn't kil them": what you see is what kills."""
import dataclasses
import math
import random
import time

import pytest

from arcade.games import escape, ice, polar, sugar
from arcade.games.escape import BOOST_SPEED, FAST, ICE_SPEED, T

# four 9x9 rooms of ice split by a 1-tile bank row (r=10) and column (c=10); the bank row stops at c=16, so its end
# tile (16, 10) has a convex corner at its bottom-right with ice right of it and below it
W = 21


def _rink(ch="."):
    rows = ["#" * W]
    for r in range(1, W - 1):
        if r == 10:
            rows.append("#" + "#" * 16 + ch * (W - 18) + "#")
        else:
            row = ["#"] + [ch] * (W - 2) + ["#"]
            row[10] = "#"
            rows.append("".join(row))
    rows.append("#" * W)
    rows[1] = "#S" + rows[1][2:]
    rows[W - 2] = rows[W - 2][:W - 2] + "E#"
    return {"name": "Rink", "enemies": [], "map": rows}


def _game(diff="normal", ch=".", module=ice, n=2):
    """p0 does the sliding; p1 stands on the start pad, so a death isn't a team wipe (an instant respawn)."""
    g = module.Game({"difficulty": diff}, random.Random(1))
    for i in range(n):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    g.PRESET = dataclasses.replace(module.PRESET, levels=[_rink(ch)])
    g.level_i = 0
    g._load()
    for p in g.players.values():
        p.ready = 0.0
    return g


def _slide(g, p, x, y, a, boosted=False):
    p.x, p.y, p.a, p.on_ice, p.ready = x, y, a, True, 0.0
    p.tx = p.ty = None
    p.kx = p.ky = 0.0
    p.boosted = escape.BOOST_TIME if boosted else 0.0


def _run_into_bank(g, p, far_side):
    """Step until dead (or 3 s); every living position must stay on the near side of the bank."""
    for _ in range(90):
        g.step(1 / 30)
        if not p.alive:
            return True
        assert not far_side(p.x, p.y), (p.x, p.y)
        if p.boosted:
            p.boosted = max(p.boosted, 0.5)  # keep a boosted run boosted all the way to the bank
    return False


SPEEDS = [(".", False), ("f", False), (".", True), ("f", True)]  # 210, 346.5, 378 and 624 u/s


@pytest.mark.parametrize("diff", ["normal", "easy", "hard"])
@pytest.mark.parametrize("ch,boosted", SPEEDS)
@pytest.mark.parametrize("deg", [0, 45, 90])
def test_sliding_into_a_one_tile_bank_kills_and_never_comes_out_the_far_side(diff, ch, boosted, deg):
    g = _game(diff, ch)
    p = g.players["p0"]
    if deg == 0:  # heading +x into the bank column (c = 10)
        _slide(g, p, 7.5 * T, 4.5 * T, 0.0, boosted)
        far = lambda x, y: x >= 11 * T
    elif deg == 90:  # heading +y into the bank row (r = 10)
        _slide(g, p, 4.5 * T, 7.5 * T, math.pi / 2, boosted)
        far = lambda x, y: y >= 11 * T
    else:  # 45 degrees into the bank row, well clear of the column and the row's end
        _slide(g, p, 2.5 * T, 6.5 * T, math.pi / 4, boosted)
        far = lambda x, y: y >= 11 * T
    assert _run_into_bank(g, p, far)
    assert g.tile(*p.body) not in escape.DEADLY  # the body lies on the nearest safe ground


@pytest.mark.parametrize("ch,boosted", SPEEDS)
def test_fast_slides_die_at_once_by_depth(ch, boosted):
    """Faster than plain ice, a tick's move always ends deeper than bank_depth: dead that tick, in the drift."""
    if ch == "." and not boosted:
        pytest.skip("plain ice moves 7 u a tick: a tick may end shallower than 4 u (then the time grace applies)")
    g = _game("normal", ch)
    p = g.players["p0"]
    _slide(g, p, 4.5 * T, 10 * T - 0.5, math.pi / 2, boosted)  # half a unit from the bank, heading in
    g.step(1 / 30)
    assert not p.alive
    assert g.depth(p.x, p.y) > g._bank_depth()  # where it died: in the drift, as drawn


def _chord(c):
    """A 45-degree line (heading up-right) past the bottom-right corner (17 T, 11 T) of the bank row's end tile:
    x + y = corner + c. Inside the tile depth = min(right, bottom) distance, deepest -c/2; the chord is |c| sqrt 2."""
    cx, cy = 17 * T, 11 * T
    return (cx + c, cy), (cx, cy + c)  # where it enters (bottom side) and leaves (right side)


def test_the_sweep_catches_a_tick_that_jumps_over_the_deep_part():
    """CTO I1: 624 u/s = 20.8 u a tick. Through a corner, both ends of a tick can be on the ice with the middle deep."""
    assert ICE_SPEED * FAST * BOOST_SPEED == pytest.approx(623.7)
    g = _game("normal")
    c = -20.8 / math.sqrt(2)  # a chord exactly one fastest tick long, 7.35 u deep in the middle
    (x0, y0), (x1, y1) = _chord(c)
    assert g.depth(x0, y0 + 0.01) == 0.0 and g.depth(x1 + 0.01, y1) == 0.0
    assert g.depth((x0 + x1) / 2, (y0 + y1) / 2) == pytest.approx(-c / 2)
    assert g._sweep(x0, y0 + 0.01, x1 + 0.01, y1, 4.0) is not None
    # in the game: a fastest slide from the chord's entry crosses the whole corner in one tick, and is dead
    g = _game("normal", "f")
    p = g.players["p0"]
    _slide(g, p, x0 - 0.01, y0 + 0.01, -math.pi / 4, boosted=True)
    g.step(1 / 30)
    assert not p.alive


def test_bank_depth_is_four_units_on_normal_and_hard_six_on_easy():
    assert ice.PRESET.bank_depth == 4.0
    assert _game("normal")._bank_depth() == 4.0 and _game("hard")._bank_depth() == 4.0
    assert _game("easy")._bank_depth() == 6.0


@pytest.mark.parametrize("diff,depth,dies", [("normal", 3.0, False), ("normal", 5.0, True),
                                              ("easy", 5.0, False), ("easy", 7.0, True)])
def test_a_graze_shallower_than_bank_depth_keeps_the_time_grace(diff, depth, dies):
    g = _game(diff)
    p = g.players["p0"]
    # sliding +x along the top of the bank row, centre `depth` units into it, for one tick
    _slide(g, p, 2.5 * T, 10 * T + depth, 0.0)  # (over the snow nobody slides: it stays put this tick)
    g.step(1 / 30)
    assert p.alive != dies
    if not dies:  # out again before the grace runs out: alive
        p.y = 9.5 * T
        g.step(1 / 30)
        assert p.alive


def test_depth_is_the_distance_to_the_nearest_safe_tile():
    g = _game()
    assert g.depth(4.5 * T, 9.5 * T) == 0.0  # on the ice
    assert g.depth(4.5 * T, 10 * T + 3) == pytest.approx(3.0)
    assert g.depth(4.5 * T, 10.5 * T) == pytest.approx(16.0)  # the middle of a 1-tile bank: as deep as it gets
    assert g.depth(0.5 * T, 0.5 * T) == pytest.approx(math.hypot(16, 16))  # outer corner: diagonal to (1, 1)
    assert g.depth(-5 * T, -5 * T) == T  # off the map: nothing safe nearby, deeper than any kill depth


def test_a_convex_corner_graze_at_45_degrees_survives():
    """CTO I3: clipping the end of a bank row diagonally, less than bank_depth deep, isn't death (the player holds
    the way they're heading, so over the snow they walk on out of it within the time grace)."""
    for ch, boosted in SPEEDS:
        g = _game("normal", ch)
        p = g.players["p0"]
        (x0, y0), _ = _chord(-6.0)  # 3 u deep at most
        a = -math.pi / 4
        _slide(g, p, x0 - 2 * T, y0 + 2 * T, a, boosted)
        p.kx, p.ky = math.cos(a), math.sin(a)
        deepest = 0.0
        while p.x < 18 * T:
            g.step(1 / 30)
            deepest = max(deepest, g.depth(p.x, p.y))
            assert p.alive, (ch, boosted, p.x, p.y)
        assert deepest < g._bank_depth()


def test_mirror_ice_bank_death_says_why():
    g = _game("normal", "m")
    p = g.players["p0"]
    p.skates = True
    _slide(g, p, 4.5 * T, 7.5 * T, math.pi / 2)
    g.fx.clear()
    assert _run_into_bank(g, p, lambda x, y: y >= 11 * T)
    why = next(f["why"] for f in g.fx if f["k"] == "die")
    assert why == "steered into the bank on mirror ice (purple flips your steering)"
    g = _game("normal", ".")
    p = g.players["p0"]
    _slide(g, p, 4.5 * T, 7.5 * T, math.pi / 2)
    g.fx.clear()
    assert _run_into_bank(g, p, lambda x, y: y >= 11 * T)
    assert next(f["why"] for f in g.fx if f["k"] == "die") == "snow"


def test_polar_keeps_its_time_grace():
    """Polar has no bank_depth: deep in a drift you still have the time grace (unchanged)."""
    assert polar.PRESET.bank_depth == 0.0
    g = _game("normal", ".", module=polar)
    p = g.players["p0"]
    p.x, p.y, p.a, p.on_ice = 4.5 * T, 10.5 * T, 0.0, False  # the middle of the bank, standing
    g.step(1 / 30)
    assert p.alive
    for _ in range(5):
        g.step(1 / 30)
    assert not p.alive


def test_eight_players_hugging_a_bank_cost_under_1_5_ms_a_tick():
    """CTO I2: 8 players along a bank edge (half sliding on the ice touching it, half 2 u into it) for 300 ticks:
    mean tick < 1.5 ms on the Mac."""
    g = _game("normal", ".", n=8)
    ps = list(g.players.values())
    spent = 0.0
    for k in range(300):
        for i, p in enumerate(ps):  # a fresh run along the top of the bank row each tick (never dies, never ends)
            p.x, p.y = (1.5 + (k % 7) + i * 0.05) * T, 10 * T + (2 if i % 2 else -1)
            p.a, p.on_ice, p.over, p.alive, p.body = 0.0, True, 0.0, True, None
        t0 = time.perf_counter()
        g.step(1 / 30)
        spent += time.perf_counter() - t0
        assert all(p.alive for p in ps)
    assert spent / 300 < 0.0015, spent / 300


def test_eight_players_with_inventory_eats_and_expiry_tick_under_1_5_ms():
    """SW11: 8 players, shrooms picked up, eaten and wearing off throughout: mean tick < 1.5 ms."""
    g = sugar.Game({}, random.Random(1))
    for i in range(8):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    ps = list(g.players.values())
    spent = 0.0
    n = 300
    for k in range(n):
        for i, p in enumerate(ps):
            p.alive, p.body, p.ready = True, None, 0.0
            p.tx = p.ty = None
            p.kx = p.ky = 0.0
            if (k + i) % 10 == 0:
                p.inv = min(escape.INV_SLOTS, p.inv + 1)
                g.command(p.pid, {"eat": 0})
            if len(p.act) >= 2:
                p.act[0] = g.t  # wears off this tick
        t0 = time.perf_counter()
        g.step(1 / 30)
        spent += time.perf_counter() - t0
    assert not g.result
    assert spent / n < 0.0015, spent / n
