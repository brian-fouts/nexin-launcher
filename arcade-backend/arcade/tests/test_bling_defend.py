"""Bling My Grunt: grunts defend their yard (feedback 0a0c63eb, docs/arcade/bling-my-grunt.md steps G1-G2).

"if enemies are in your castle, then they must be attacked by any grunt you have in the castle": every grunt in its
own yard (held, queued or locked) goes for the nearest enemy in that yard, grunts first, then enemy buildings, at any
distance. The yard is the plot plus its wall band and gate stubs outside (bling.Map.yard_of). A few ticks each."""
from arcade.games import bling
from arcade.tests.test_bling_orders import DT, game, grunt, run_units

THINK = 0.3  # > one retarget slot (RETARGET_TICKS / TICK = 0.25 s)


def pin(u):
    """A raider that stays where it is put (held on its spot, never retargets)."""
    u["route"][:], u["hold"], u["tgt"], u["lock"] = [(u["x"], u["y"])], True, None, 10 ** 9
    return u


def far_corner(g, pid="p0"):
    """A spot in pid's yard well over AGGRO from the top-left corner and the top gate."""
    px, py, pw, ph = g.plot_rect(pid)
    return px + pw - 120.0, py + ph - 120.0


def top_gate(g, pid="p0"):
    px, py, pw, ph = g.plot_rect(pid)
    return px + pw / 2, py


def test_a_defender_at_the_rally_point_attacks_a_raider_deep_in_the_yard():
    g = game()
    px, py, _, _ = g.plot_rect("p0")
    d = grunt(g, "p0", *g.p["p0"]["rally"])
    r = pin(grunt(g, "p1", px + 100, py + 100))
    run_units(g, THINK)
    assert d["tgt"] == ("u", r["id"])


def test_a_stopped_grunt_across_the_yard_attacks_and_then_holds_its_spot_again():
    g = game()
    px, py, _, _ = g.plot_rect("p0")
    spot = far_corner(g)
    d = grunt(g, "p0", *spot)
    g.command("p0", {"act": "stop", "ids": [d["id"]]})
    r = pin(grunt(g, "p1", px + 100, py + 100))
    assert bling.dist(*spot, r["x"], r["y"]) > 2 * bling.AGGRO
    run_units(g, THINK)
    assert d["tgt"] == ("u", r["id"])
    g._damage(("u", r["id"]), 1e12, "p0")
    run_units(g, 20)
    assert d["tgt"] is None and d["hold"] and bling.dist(d["x"], d["y"], *spot) < 10


def test_a_queued_grunt_in_the_yard_attacks_and_keeps_its_queue():
    g = game()
    px, py, pw, ph = g.plot_rect("p0")
    d = grunt(g, "p0", *far_corner(g))
    way = (px + pw - 120.0, py + 120.0)
    g.command("p0", {"act": "order", "ids": [d["id"]], "x": way[0], "y": way[1]})
    r = pin(grunt(g, "p1", px + 100, py + ph - 100))
    run_units(g, THINK)
    assert d["tgt"] == ("u", r["id"]) and d["route"] == [way]


def gate_barricade(g, pid="p0"):
    """A barricade of pid's across the inside of its top gate; returns its id."""
    gx, gy = top_gate(g, pid)
    g.p[pid]["gold"] = 1000
    assert g.build(pid, "barricade", gx, gy + bling.WALL + 14)
    return max(g.builds)


def test_a_raider_in_the_gate_stub_hitting_the_gate_barricade_is_in_the_yard():
    """Cause found in G1: `raiders` used plot_of (the plot rect), so a raider just outside a gate was nobody's. Since
    the march-past fix a stub raider counts while it attacks something of the yard owner's (here the gate barricade)."""
    g = game()
    gx, gy = top_gate(g)
    bid = gate_barricade(g)
    d = grunt(g, "p0", *far_corner(g))
    r = grunt(g, "p1", gx, gy - 20)
    r["route"][:], r["hold"], r["tgt"], r["lock"] = [(r["x"], r["y"])], True, ("b", bid), 10 ** 9
    run_units(g, THINK)
    assert r["fight"] and d["tgt"] == ("u", r["id"])


def test_a_raider_smashing_a_barricade_through_the_wall_is_in_the_yard():
    """Cause found in G1: a barricade against the wall can be hit from outside it (its reach counts half its long
    side), so the raider stands outside the plot rect while it smashes your barricade."""
    g = game()
    px, py, pw, ph = g.plot_rect("p0")
    g.p["p0"]["gold"] = 1000
    y = py + ph / 2 + 200
    assert g.build("p0", "barricade", px + bling.WALL + 14, y, rot=True)
    bid = max(g.builds)
    r = grunt(g, "p1", px - bling.R - 1, y)
    r["route"][:], r["hold"], r["tgt"], r["lock"] = [(r["x"], r["y"])], True, ("b", bid), 10 ** 9
    d = grunt(g, "p0", *far_corner(g))
    run_units(g, THINK)
    assert r["fight"]  # it really hits the barricade from outside the plot
    assert d["tgt"] == ("u", r["id"])


def test_a_grunt_standing_in_its_own_gate_stub_defends_the_yard():
    """Cause found in G1: a grunt only defended when it was inside the plot rect; one held just outside its gate
    (a common rally / Stop spot) stood by."""
    g = game()
    gx, gy = top_gate(g)
    px, py, pw, ph = g.plot_rect("p0")
    d = grunt(g, "p0", gx, gy - 60)
    g.command("p0", {"act": "stop", "ids": [d["id"]]})
    r = pin(grunt(g, "p1", gx, py + ph - 100))
    run_units(g, THINK)
    assert d["tgt"] == ("u", r["id"])


def test_a_locked_grunt_in_its_yard_drops_the_lock_to_defend():
    """Cause found in G1: `lock` (2 s on a barricade) skipped the retarget, raiders included."""
    g = game()
    px, py, _, _ = g.plot_rect("p0")
    d = grunt(g, "p0", *far_corner(g))
    d["lock"] = 10 ** 9
    r = pin(grunt(g, "p1", px + 100, py + 100))
    run_units(g, THINK)
    assert d["tgt"] == ("u", r["id"])


def test_a_raider_hitting_your_tower_or_garage_is_attacked():
    g = game()
    px, py, pw, ph = g.plot_rect("p0")
    p = g.p["p0"]
    p["gold"] = 1000
    assert g.build("p0", "tower", px + 120, py + 120)
    tid = max(g.builds)
    d = grunt(g, "p0", *far_corner(g))
    r1 = grunt(g, "p1", px + 120 + 40, py + 120)
    r1["route"][:], r1["hold"], r1["tgt"], r1["lock"] = [(r1["x"], r1["y"])], True, ("b", tid), 10 ** 9
    r2 = grunt(g, "p1", p["gx"] - bling.GARAGE_R - 20, p["gy"])
    r2["route"][:], r2["hold"], r2["tgt"], r2["lock"] = [(r2["x"], r2["y"])], True, ("g", "p0"), 10 ** 9
    d2 = grunt(g, "p0", px + 120, py + ph - 120)
    run_units(g, THINK)
    assert d["tgt"] in (("u", r1["id"]), ("u", r2["id"])) and d2["tgt"] in (("u", r1["id"]), ("u", r2["id"]))


def test_an_enemy_building_in_the_yard_is_attacked_when_no_raider_is_left():
    """build() only lets you build in your own plot, so this can't happen in play today; the rule covers it anyway
    (owner: "attacks any enemy (grunts and buildings) in that yard")."""
    g = game()
    px, py, pw, ph = g.plot_rect("p0")
    fx, fy, fw, fh = g.footprint("tower", px + 120, py + 120)
    g.builds[999] = {"id": 999, "kind": "tower", "owner": "p1", "x": px + 120, "y": py + 120, "rot": False,
                     "rect": (fx, fy, fw, fh), "hp": 1e9, "cd": 10 ** 9}
    d = grunt(g, "p0", *far_corner(g))
    r = pin(grunt(g, "p1", px + pw - 120, py + 140))
    run_units(g, THINK)
    assert d["tgt"] == ("u", r["id"])  # grunts first
    g._damage(("u", r["id"]), 1e12, "p0")
    run_units(g, THINK)
    assert d["tgt"] == ("b", 999)


def test_grunts_outside_their_yard_are_unaffected():
    g = game()
    gx, gy = top_gate(g)
    px, py, pw, ph = g.plot_rect("p0")
    d = grunt(g, "p0", gx, gy - bling.ROAD_STUB - 150)  # past the gate stub, on the open ground
    g.command("p0", {"act": "stop", "ids": [d["id"]]})
    pin(grunt(g, "p1", gx, py + ph - 100))
    run_units(g, THINK)
    assert d["tgt"] is None


def test_the_yard_index_is_built_once_a_tick():
    """tech BG3: each yard's raiders and enemy buildings come from _index, not a scan per grunt."""
    g = game()
    px, py, _, _ = g.plot_rect("p0")
    fx, fy, fw, fh = g.footprint("tower", px + 120, py + 120)
    g.builds[999] = {"id": 999, "kind": "tower", "owner": "p1", "x": px + 120, "y": py + 120, "rot": False,
                     "rect": (fx, fy, fw, fh), "hp": 1e9, "cd": 10 ** 9}
    pin(grunt(g, "p1", px + 100, py + 100))
    g._index()
    assert [b["id"] for b in g.yard_builds["p0"]] == [999]
    assert len(g.raiders["p0"]) == 1 and "p1" not in g.yard_builds


def test_the_yard_is_the_plot_its_wall_band_and_its_gate_stubs_on_every_layout():
    for m in bling.MAPS.values():
        for k, (px, py, pw, ph) in enumerate(m.plots):
            cx, cy = px + pw / 2, py + ph / 2
            assert m.yard_of(cx, cy) == k
            assert m.yard_of(px - bling.YARD_BAND + 1, py + 100) == k  # outside the wall, in the band
            assert m.yard_of(cx, py + ph + bling.ROAD_STUB - 1) == k  # in a gate stub
            assert m.yard_of(px + 100, py - bling.ROAD_STUB + 10) is None  # beside the stub, open ground
            assert m.yard_of(cx, py - bling.ROAD_STUB - 10) is None  # past the stub


def test_an_army_marching_past_in_the_wall_band_does_not_pull_the_defenders():
    """GD review of G3, fix 1: an enemy in the wall band is a raider only while it attacks something of the yard's
    owner (with AGGRO 475 a march 75 u past the wall spreads 48 u, into the 52 u band)."""
    g = game()
    px, py, pw, ph = g.plot_rect("p0")
    d = grunt(g, "p0", *g.p["p0"]["rally"])
    g.command("p0", {"act": "stop", "ids": [d["id"]]})
    spot = (px - bling.YARD_BAND + 10, py + ph - 150)  # in the band, along the left wall, far from the gates
    marchers = [grunt(g, "p1", spot[0], spot[1] - 30 * k) for k in range(3)]
    for m in marchers:
        # walking along the wall, no target (lock: they don't pick one in this test)
        m["route"][:], m["hold"], m["tgt"], m["lock"] = [(m["x"], m["y"] - 300)], False, None, 10 ** 9
    g._index()
    assert all(g.map.band_of(m["x"], m["y"]) == (g.p["p0"]["home"], False) for m in marchers)
    assert "p0" not in g.raiders
    run_units(g, 1.5)
    assert d["tgt"] is None and d["hold"] and bling.dist(d["x"], d["y"], *g.p["p0"]["rally"]) < 10


def test_a_grunt_in_the_band_attacking_one_of_yours_counts():
    """The band rule keys on the target: a grunt in the band hitting one of your grunts counts as a raider."""
    g = game()
    px, py, pw, ph = g.plot_rect("p0")
    mine = grunt(g, "p0", px + 20, py + ph - 150)
    r = grunt(g, "p1", px - bling.YARD_BAND + 10, py + ph - 150)
    r["route"][:], r["hold"], r["tgt"], r["lock"] = [(r["x"], r["y"])], True, ("u", mine["id"]), 10 ** 9
    g._index()
    assert [v["id"] for v in g.raiders["p0"]] == [r["id"]]


def test_a_stub_passer_with_no_target_does_not_pull():
    """March-past fix (2): the gate stub counts only while the enemy attacks something of the yard owner's."""
    g = game()
    px, py, pw, ph = g.plot_rect("p0")
    d = grunt(g, "p0", *far_corner(g))
    r = pin(grunt(g, "p1", px + pw / 2, py - 60))
    assert g.map.band_of(r["x"], r["y"]) == (g.p["p0"]["home"], True)
    run_units(g, THINK)
    assert "p0" not in g.raiders and d["tgt"] is None


# ---------------------------------------------------------------- march-past fix (game-designer rule, verifier repro)
def passer_by(g, pid="p0", q="p1"):
    """An enemy (q's) on the open ground ~400 u from a spot of pid's 100 u inside its west wall, seen by pid (a scout of
    pid's on the open ground next to it). Returns (spot, passer)."""
    px, py, pw, ph = g.plot_rect(pid)
    spot = (px + bling.WALL + 100, py + 220)
    p = pin(grunt(g, q, spot[0] - 400, spot[1]))
    assert g.map.yard_of(p["x"], p["y"]) is None
    pin(grunt(g, pid, p["x"] - 250, p["y"]))  # the scout
    return spot, p


def test_home_grunts_ignore_a_passer_on_open_ground_stopped_rallied_or_queued():
    """Verifier repro (dbg_m2): at home a grunt targets only the yard's raiders, never AGGRO 475 round it."""
    for how in ("stop", "rally", "queue"):
        g = game()
        spot, p = passer_by(g)
        u = grunt(g, "p0", *spot)
        if how == "stop":
            g.command("p0", {"act": "stop", "ids": [u["id"]]})
        elif how == "rally":
            g.command("p0", {"act": "rally", "x": spot[0], "y": spot[1]})
        else:
            far = far_corner(g)
            g.command("p0", {"act": "order", "ids": [u["id"]], "x": far[0], "y": far[1]})
        run_units(g, THINK)
        assert ("u", p["id"]) in g._visible("p0"), how
        assert bling.dist(u["x"], u["y"], p["x"], p["y"]) < bling.AGGRO, how
        assert u["tgt"] is None, how
        run_units(g, 2)
        assert u["tgt"] is None and g.map.plot_of(u["x"], u["y"]) is not None, how


def side_route(g, q):
    """Waypoints 140 u outside a side of q's plot that has open ground (no other yard) along it, corner to corner, past
    its gate stub; None if no side has."""
    px, py, pw, ph = g.plot_rect(q)
    o = 140
    for a, b in (((px - o, py - o), (px - o, py + ph + o)), ((px + pw + o, py - o), (px + pw + o, py + ph + o)),
                 ((px - o, py - o), (px + pw + o, py - o)), ((px - o, py + ph + o), (px + pw + o, py + ph + o))):
        line = [(a[0] + (b[0] - a[0]) * t / 40, a[1] + (b[1] - a[1]) * t / 40) for t in range(41)]
        if all(0 < x < g.map.size and 0 < y < g.map.size and g.map.yard_of(x, y) in (None, g.p[q]["home"])
               and g.map.plot_of(x, y) is None for x, y in line):
            return a, b
    return None


def test_an_army_marching_along_a_neighbours_side_and_past_its_gate():
    """(b): on the 4- and 8-player layouts an 8-grunt army walks a full side of p1's plot, through its gate stub; p1's
    home grunts (stopped and on the rally point) stay in, nobody fights, and at least 7 of 8 arrive in time."""
    for players in (4, 8):
        g = game(players)
        q = "p1"
        a, b = side_route(g, q)
        px, py, pw, ph = g.plot_rect(q)
        home = [grunt(g, q, px + 150 + 300 * (k % 3), py + 200 + 500 * (k // 3)) for k in range(6)]
        g.command(q, {"act": "stop", "ids": [u["id"] for u in home[:3]]})
        rally = g.p[q]["rally"]
        home += [grunt(g, q, rally[0] + 20 * k, rally[1]) for k in range(3)]
        army = [grunt(g, "p0", a[0] + 20 * (k % 4), a[1] + 20 * (k // 4)) for k in range(8)]
        g.command("p0", {"act": "order", "ids": [u["id"] for u in army], "x": a[0], "y": a[1]})
        g.command("p0", {"act": "order", "ids": [u["id"] for u in army], "x": b[0], "y": b[1], "queue": True})
        walk = (bling.dist(*a, *b) + 60) / bling.GRUNT["speed"]
        for _ in range(int((walk + 5) * bling.TICK)):
            g._units(DT)
            assert all(g.map.plot_of(u["x"], u["y"]) == g.p[q]["home"] for u in home if u["id"] in g.units), players
            assert all(g.map.plot_of(u["x"], u["y"]) != g.p[q]["home"] for u in army), players
        arrived = sum(bling.dist(u["x"], u["y"], *b) < 80 for u in army if u["id"] in g.units)
        assert arrived >= 7, (players, arrived)
        assert all(u["tgt"] is None for u in home if u["id"] in g.units)


def test_a_home_grunt_hit_from_open_ground_fights_back_and_the_yard_helps():
    """(e) self-defence: an enemy whose target is a grunt of yours at home is a raider of your yard, wherever it is."""
    g = game()
    px, py, pw, ph = g.plot_rect("p0")
    gx, gy = top_gate(g)
    victim = grunt(g, "p0", gx, gy - bling.ROAD_STUB + 15)  # at the far end of its gate stub: at home
    g.command("p0", {"act": "stop", "ids": [victim["id"]]})
    helper = grunt(g, "p0", *far_corner(g))
    r = grunt(g, "p1", gx, gy - bling.ROAD_STUB - 20)  # open ground, just past the stub
    r["route"][:], r["hold"], r["tgt"], r["lock"] = [(r["x"], r["y"])], True, ("u", victim["id"]), 10 ** 9
    assert g.map.yard_of(r["x"], r["y"]) is None and victim["id"] in (g._index() or g.at_home)
    run_units(g, THINK)
    assert victim["tgt"] == ("u", r["id"]) and helper["tgt"] == ("u", r["id"])
    run_units(g, 1)
    assert victim["fight"]


def test_a_grunt_leaving_on_an_order_engages_a_seen_enemy_at_470_once_past_its_yard_edge():
    """(f): inside the gate stub it ignores the enemy; one step past the stub it gets AGGRO 475 back."""
    for depth, hit in ((bling.ROAD_STUB - 10, False), (bling.ROAD_STUB + 10, True)):
        g = game()
        gx, gy = top_gate(g)
        u = grunt(g, "p0", gx, gy - depth)
        g.command("p0", {"act": "order", "ids": [u["id"]], "x": gx, "y": gy - depth - 2})  # leaving (a short step)
        foe = pin(grunt(g, "p1", gx - 470, gy - depth))
        pin(grunt(g, "p0", foe["x"], foe["y"] - 200))  # a scout: p0 sees the foe
        assert g.map.yard_of(foe["x"], foe["y"]) is None
        run_units(g, 0.25)
        assert (u["tgt"] == ("u", foe["id"])) is hit, depth
