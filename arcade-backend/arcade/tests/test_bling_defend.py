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


def test_a_raider_in_the_gate_stub_is_in_the_yard():
    """Cause found in G1: `raiders` used plot_of (the plot rect), so a raider just outside a gate was nobody's."""
    g = game()
    gx, gy = top_gate(g)
    d = grunt(g, "p0", *far_corner(g))
    r = pin(grunt(g, "p1", gx, gy - 60))
    run_units(g, THINK)
    assert d["tgt"] == ("u", r["id"])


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


def test_the_gate_stub_counts_without_a_target():
    g = game()
    px, py, pw, ph = g.plot_rect("p0")
    r = pin(grunt(g, "p1", px + pw / 2, py - 60))
    assert g.map.band_of(r["x"], r["y"]) == (g.p["p0"]["home"], True)
    g._index()
    assert [v["id"] for v in g.raiders["p0"]] == [r["id"]]
