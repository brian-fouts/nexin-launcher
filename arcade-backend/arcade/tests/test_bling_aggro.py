"""Bling My Grunt G3: aggro 475, grunt sight 300, leash from the leave point, march-past (feedback 0a0c63eb, step 3
brief in docs/arcade/bling-my-grunt.md, GD6-GD8; tech BG1, BG4). A few ticks each, no long sims."""
import math

from arcade.games import bling
from arcade.tests.test_bling_defend import THINK, pin
from arcade.tests.test_bling_orders import DT, game, grunt, run_units

OPEN = (2400.0, 1000.0)  # open ground on the pair layout: over 1100 u from either Garage, no plot within 900


def held(g, pid, x, y):
    u = grunt(g, pid, x, y)
    g.command(pid, {"act": "stop", "ids": [u["id"]]})
    return u


def test_the_constants():
    assert bling.AGGRO == 475 and bling.SIGHT["grunt"] == 300 and bling.LEASH == 712
    assert bling.SIGHT["tower"] == 300 and bling.BUILDINGS["tower"]["range"] == 240 and bling.CELL == 260
    g = game()
    assert g.map.plot_of(*OPEN) is None and all(bling.dist(*OPEN, p["gx"], p["gy"]) > 1100 for p in g.p.values())


def test_a_seen_enemy_is_engaged_at_470_but_not_at_480():
    for d, hit in ((470, True), (480, False)):
        g = game()
        u = held(g, "p0", *OPEN)
        foe = pin(grunt(g, "p1", OPEN[0] + d, OPEN[1]))
        held(g, "p0", OPEN[0] + d, OPEN[1] + 200)  # a scout: p0 sees the foe
        run_units(g, THINK)
        assert (u["tgt"] == ("u", foe["id"])) is hit, d


def test_only_what_the_owner_sees():
    """GD6: unseen at 400 is ignored; the grunt's own 300 sight shows a foe at 290, not at 310."""
    for d, hit in ((400, False), (310, False), (290, True)):
        g = game()
        u = held(g, "p0", *OPEN)
        foe = pin(grunt(g, "p1", OPEN[0], OPEN[1] + d))
        run_units(g, THINK)
        assert (u["tgt"] == ("u", foe["id"])) is hit, d


def test_visibility_is_one_pass_per_player_per_tick():
    """BG4: _find reads a per-player set built once a tick, never a sight check per candidate."""
    g = game()
    us = [held(g, "p0", OPEN[0] + 20 * k, OPEN[1]) for k in range(10)]
    for k in range(5):
        pin(grunt(g, "p1", OPEN[0] + 30 * k, OPEN[1] + 250))
    passes = []
    real = g._visible

    def counting(pid):
        if pid not in g._vis:
            passes.append((g.ticks, pid))
        return real(pid)

    g._visible = counting
    run_units(g, 1)
    assert all(u["tgt"] for u in us)
    assert len(passes) == len(set(passes)) <= bling.TICK  # at most one pass for p0 per tick


def test_a_bait_at_equal_speed_is_given_up_within_the_leash():
    """GD7: chasing a bait that runs at its own speed, it turns back within 712 + 19 u (one think slot) of where it
    left its spot, then goes back to the spot."""
    g = game()
    u = held(g, "p0", *OPEN)
    spot = (u["x"], u["y"])
    bait = pin(grunt(g, "p1", OPEN[0] + 100, OPEN[1]))
    bait["hp"] = 1e9
    step = bling.GRUNT["speed"] * DT
    far, gave_up = 0.0, None
    for t in range(int(30 * bling.TICK)):
        bait["x"] = min(bait["x"] + step, g.map.size - 50)  # runs away along +x at grunt speed
        bait["route"][:] = [(bait["x"], bait["y"])]
        g._units(DT)
        far = max(far, bling.dist(u["x"], u["y"], *spot))
        if gave_up is None and u["tgt"] is None and t > bling.TICK:
            gave_up = far
    assert gave_up is not None and bling.LEASH - 40 < gave_up <= bling.LEASH + 19
    assert far <= bling.LEASH + 19
    assert bling.dist(u["x"], u["y"], *spot) < 10 and u["tgt"] is None  # home on its spot


def wall_walk(g):
    """p0 grunts on the open ground 140 u outside p1's west wall (each grunt keeps its own spot up to 48 u round the
    route's line, so the army stays out of the 52 u wall band and the gate stub: those are a raid, G2); p1's tower and
    two grunts just inside that wall, 226-300 u away and in sight."""
    px, py, pw, ph = g.plot_rect("p1")
    x = px - 140
    g.p["p1"]["gold"] = 1000
    assert g.build("p1", "tower", px + bling.WALL + 60, py + 200)
    tower = max(g.builds)
    foes = [pin(grunt(g, "p1", px + bling.WALL + 60, py + y)) for y in (300, 360)]
    army = [grunt(g, "p0", x, py + 150 + 25 * k) for k in range(6)]
    past = (x, py + ph / 2 - bling.GATE / 2 - 60)  # along the wall, short of the gate stub (that one is a raid)
    return army, tower, foes, past, (px + 300, py + 300)


def test_marching_past_a_neighbours_wall_ignores_what_is_inside_it():
    """GD8: the route passes the wall; nothing inside the plot pulls it in, though it sees it all."""
    g = game()
    army, tower, foes, past, _ = wall_walk(g)
    g.command("p0", {"act": "order", "ids": [u["id"] for u in army], "x": past[0], "y": past[1]})
    run_units(g, THINK)
    vis = g._visible("p0")
    assert ("b", tower) in vis and all(("u", f["id"]) in vis for f in foes)
    for _ in range(int(8 * bling.TICK)):
        g._units(DT)
        assert all(u["tgt"] is None for u in army)
        assert all(g.map.plot_of(u["x"], u["y"]) is None for u in army)


def test_a_route_that_ends_in_that_plot_engages_them():
    g = game()
    army, tower, foes, _, inside = wall_walk(g)
    g.command("p0", {"act": "order", "ids": [u["id"] for u in army], "x": inside[0], "y": inside[1]})
    run_units(g, THINK)
    tgts = {u["tgt"] for u in army}
    assert tgts and None not in tgts and tgts <= {("b", tower)} | {("u", f["id"]) for f in foes}


def test_an_enemy_outside_the_walls_still_pulls_a_passing_army():
    g = game()
    army, tower, foes, past, _ = wall_walk(g)
    out = pin(grunt(g, "p1", army[0]["x"] - 200, army[0]["y"]))
    g.command("p0", {"act": "order", "ids": [u["id"] for u in army], "x": past[0], "y": past[1]})
    run_units(g, THINK)
    assert all(u["tgt"] == ("u", out["id"]) for u in army)


def test_a_raider_in_the_gate_stub_pulls_every_home_grunt():
    """GD8 gate-stub pull, intended: every grunt in the yard, wherever it stands, goes for a raider at the gate while
    it attacks something of the yard owner's (march-past fix: here the Garage, out of reach; the stub is conditional)."""
    g = game()
    px, py, pw, ph = g.plot_rect("p0")
    gx, gy = px + pw / 2, py
    home = [held(g, "p0", px + 120 + 350 * (k % 3), py + 300 + 250 * (k // 3)) for k in range(6)]
    r = pin(grunt(g, "p1", gx, gy - 120))
    r["tgt"] = ("g", "p0")
    run_units(g, THINK)
    assert all(u["tgt"] == ("u", r["id"]) for u in home)


def test_near_scans_the_rings_its_reach_needs():
    """BG1: one CELL grid; a 475 reach scans 5 x 5 cells, a 240 tower range 3 x 3."""
    pts = [{"x": 1000.0 + dx, "y": 1000.0} for dx in (-470, -250, 0, 250, 470, 600)]
    grid = bling.bucket(pts, bling.CELL, lambda p: (p["x"], p["y"]))

    def within(reach):
        return {p["x"] - 1000 for p in bling.near(grid, bling.CELL, 1000.0, 1000.0, reach)
                if math.hypot(p["x"] - 1000, p["y"] - 1000) <= reach}

    assert within(bling.AGGRO) == {-470, -250, 0, 250, 470}
    assert within(240) == {0}
    assert within(260) == {-250, 0, 250}
