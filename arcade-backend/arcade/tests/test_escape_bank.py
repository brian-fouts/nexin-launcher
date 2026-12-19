"""Ice Shenanigans: touching a snow bank kills (owner 1189e772, plan docs/feedback-2026-12-17.md D10 / step 8; tech I1).
Owner: "the purple ice throws people into the bank but doesn't kil them", then: purple ice making you bounce off walls
is wrong; touching a snow bank = death, no exceptions (no depth, no grace, no push back, every surface and difficulty)."""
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


SPEEDS = [(".", False), ("f", False), (".", True), ("f", True)]  # 210, 346.5, 378 and 624 u/s (normal)
SURFACES = [".", "m", "f", "u"]
DIFFS = ["easy", "normal", "hard"]


def _gap(g, x, y):
    """Distance from (x, y) to the nearest bank tile among the 3x3 around it."""
    c0, r0 = int(x // T), int(y // T)
    best = 1e9
    for rr in range(r0 - 1, r0 + 2):
        for cc in range(c0 - 1, c0 + 2):
            if g.grid[rr][cc] in escape.DEADLY:
                dx = max(cc * T - x, 0.0, x - (cc + 1) * T)
                dy = max(rr * T - y, 0.0, y - (rr + 1) * T)
                best = min(best, math.hypot(dx, dy))
    return best


@pytest.mark.parametrize("diff", DIFFS)
@pytest.mark.parametrize("ch,boosted", SPEEDS)
@pytest.mark.parametrize("deg", [0, 45, 90])
def test_sliding_into_a_one_tile_bank_kills_at_first_touch(diff, ch, boosted, deg):
    g = _game(diff, ch)
    p = g.players["p0"]
    if deg == 0:  # heading +x into the bank column (c = 10)
        _slide(g, p, 7.5 * T, 4.5 * T, 0.0, boosted)
        far = lambda x, y: x + escape.R > 10 * T + 0.5
    elif deg == 90:  # heading +y into the bank row (r = 10)
        _slide(g, p, 4.5 * T, 7.5 * T, math.pi / 2, boosted)
        far = lambda x, y: y + escape.R > 10 * T + 0.5
    else:  # 45 degrees into the bank row, well clear of the column and the row's end
        _slide(g, p, 2.5 * T, 6.5 * T, math.pi / 4, boosted)
        far = lambda x, y: y + escape.R > 10 * T + 0.5
    assert _run_into_bank(g, p, far)  # never alive while touching
    assert _gap(g, *p.body) == pytest.approx(escape.R, abs=0.5)  # dead where the body touched the bank


@pytest.mark.parametrize("diff", DIFFS)
@pytest.mark.parametrize("ch", SURFACES)
def test_a_touch_at_the_edge_is_death_on_every_surface_and_difficulty(diff, ch):
    """Sliding along the bank: the body 0.5 u clear lives, 0.5 u into it dies the same tick."""
    for gap, dies in ((escape.R + 0.5, False), (escape.R - 0.5, True)):
        g = _game(diff, ch)
        p = g.players["p0"]
        p.skates = True
        _slide(g, p, 2.5 * T, 10 * T - gap, 0.0)  # heading +x along the top of the bank row
        g.step(1 / 30)
        assert p.alive != dies, (diff, ch, gap)


@pytest.mark.parametrize("diff", DIFFS)
def test_walking_into_the_snow_kills_too(diff):
    """No exceptions: off the ice (the start pad) a body that touches the bank dies as well."""
    g = _game(diff)
    p = g.players["p0"]
    sx, sy = 1.5 * T, 1.5 * T  # the start pad, in the corner of the rink
    p.x, p.y, p.on_ice, p.ready = sx, sy, False, 0.0
    p.tx, p.ty = sx, 0.2 * T  # walk up into the border bank
    for _ in range(30):
        g.step(1 / 30)
        if not p.alive:
            break
    assert not p.alive
    assert p.body[1] == pytest.approx(T + escape.R, abs=0.5)


def test_mirror_ice_never_pushes_you_back_out_of_the_bank():
    """Owner: purple ice making you bounce off walls is wrong. Steering hard away (mirrored) at the bank still dies at
    the first touch; nothing moves the body out of the snow and lets it slide on."""
    g = _game("normal", "m")
    p = g.players["p0"]
    p.skates = True
    _slide(g, p, 4.5 * T, 10 * T - escape.R - 3, math.pi / 4)  # 3 u from the bank, heading in at 45 degrees
    p.kx, p.ky = 1.0, -1.0  # asks to turn away (mirror ice turns it the other way)
    g.step(1 / 30)
    assert not p.alive
    assert _gap(g, *p.body) == pytest.approx(escape.R, abs=0.5)


def test_the_sweep_catches_a_tick_that_jumps_past_a_corner():
    """CTO I1: 624 u/s = 20.8 u a tick. Past a convex corner both ends of a tick can be clear with the middle touching."""
    assert ICE_SPEED * FAST * BOOST_SPEED == pytest.approx(623.7)
    g = _game("normal", "f")
    p = g.players["p0"]
    cx, cy = 17 * T, 11 * T  # the bottom-right corner of the bank row's end tile (16, 10)
    # a 45-degree line up-right passing 5 u from the corner (inside R): start and end of the tick are both clear
    a = -math.pi / 4
    off = 5.0 / math.sqrt(2)
    x0, y0 = cx + off - 10.4 * math.cos(a), cy + off - 10.4 * math.sin(a)
    x1, y1 = cx + off + 10.4 * math.cos(a), cy + off + 10.4 * math.sin(a)
    assert not g.contact(x0, y0) and not g.contact(x1, y1)
    assert g._sweep(x0, y0, x1, y1) is not None
    _slide(g, p, x0, y0, a, boosted=True)
    g.step(1 / 30)
    assert not p.alive


def test_ice_has_no_depth_and_no_grace():
    assert ice.PRESET.bank_touch and ice.PRESET.easy_ice == 0.85
    assert not hasattr(ice.PRESET, "bank_depth")
    assert not polar.PRESET.bank_touch and not sugar.PRESET.bank_touch  # Polar and Shroom World unchanged


@pytest.mark.parametrize("ch,boosted", SPEEDS)
def test_easy_slides_at_0_85_with_the_same_turn_rate(ch, boosted):
    """Easy (docs/arcade/ice-shenanigans.md "Easy mode"): ice speed x 0.85 on every surface and the boost; the turn
    rate stays, so the turn diameter shrinks with the speed. Normal and hard are unchanged."""
    moved, turned = {}, {}
    for diff in DIFFS:
        g = _game(diff, ch)
        p = g.players["p0"]
        p.skates = True
        _slide(g, p, 4.5 * T, 4.5 * T, 0.0, boosted)
        g.step(1 / 30)
        moved[diff] = math.hypot(p.x - 4.5 * T, p.y - 4.5 * T)
        _slide(g, p, 4.5 * T, 4.5 * T, 0.0)
        p.kx, p.ky = 0.0, 1.0
        g.step(1 / 30)
        turned[diff] = p.a
    sp = ICE_SPEED * (FAST if ch == "f" else 1.0) * (BOOST_SPEED if boosted else 1.0)
    assert moved["normal"] == pytest.approx(sp / 30) and moved["hard"] == pytest.approx(sp / 30)
    assert moved["easy"] == pytest.approx(0.85 * sp / 30)
    assert turned["easy"] == pytest.approx(turned["normal"]) == pytest.approx(turned["hard"])


def test_easy_walks_at_full_speed():
    for diff in ("easy", "normal"):
        g = _game(diff)
        p = g.players["p0"]
        p.x, p.y, p.on_ice, p.ready = 1.5 * T, 1.5 * T, False, 0.0
        p.kx, p.ky = 0.0, 1.0
        g.step(1 / 30)
        assert p.y - 1.5 * T == pytest.approx(escape.WALK / 30)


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


@pytest.mark.parametrize("lvl", range(len(ice.PRESET.levels)))
def test_every_ice_spawn_milestone_and_portal_exit_is_clear_of_the_banks(lvl):
    """Touch kills at once, so nowhere the game puts you may touch a bank (tile centres: 16 u from each edge)."""
    g = ice.Game({}, random.Random(1))
    g.add_player("p0", "P0")
    g.begin()
    g.level_i = lvl
    g._load()
    for i in range(9):
        assert not g.contact(*g._spawn_point(i)), (lvl, i)
    for (c, r) in g.teleports.values():
        assert not g.contact((c + .5) * T, (r + .5) * T), (lvl, c, r)


def test_polar_keeps_its_time_grace():
    """Polar has no bank touch rule: deep in a drift you still have the time grace (unchanged)."""
    assert polar.PRESET.grace == 0.1
    g = _game("normal", ".", module=polar)
    p = g.players["p0"]
    p.x, p.y, p.a, p.on_ice = 4.5 * T, 10.5 * T, 0.0, False  # the middle of the bank, standing
    g.step(1 / 30)
    assert p.alive
    for _ in range(5):
        g.step(1 / 30)
    assert not p.alive


def test_eight_players_hugging_a_bank_cost_under_1_5_ms_a_tick():
    """CTO I2: 8 players sliding along a bank edge, 1-2 u clear of it, for 300 ticks: mean tick < 1.5 ms on the Mac."""
    g = _game("normal", ".", n=8)
    ps = list(g.players.values())
    spent = 0.0
    for k in range(300):
        for i, p in enumerate(ps):  # a fresh run along the top of the bank row each tick (never dies, never ends)
            p.x, p.y = (1.5 + (k % 7) + i * 0.05) * T, 10 * T - escape.R - (2 if i % 2 else 1)
            p.a, p.on_ice, p.over, p.alive, p.body = 0.0, True, 0.0, True, None
        t0 = time.perf_counter()
        g.step(1 / 30)
        spent += time.perf_counter() - t0
        assert all(p.alive for p in ps)
    per_s = spent / 300
    if per_s > 0.0015:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: escape bank tick s {per_s} over its 0.0015 budget (cto I2b)")
    assert per_s < 0.003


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
    per_s = spent / n
    if per_s > 0.0015:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: escape bank tick s {per_s} over its 0.0015 budget (cto I2b)")
    assert per_s < 0.003
