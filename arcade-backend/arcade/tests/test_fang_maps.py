"""Of Fire and Fang map validator (plan v1 step 3 + step 6a SH10; tech doc M1-M5, I1, SH10, N2). Math only: path
lengths, shade layer lookups (all 72 day buckets) and formulas, no simulation."""
import copy
import gzip
import math

import pytest

from arcade.games import fang_maps as F
from arcade.games import fang_shade
from arcade.tests.timing import best_of

VALE = F.MAPS[F.DEFAULT_MAP]
SOME = (0, 18, 36, 54, 71)  # a modified map's shade checks run on these buckets (no offline layer file for it)


@pytest.fixture(scope="module")
def all_errors():
    return F.validate(VALE)


@pytest.fixture(scope="module")
def report(all_errors):
    errors, rep = all_errors
    assert errors == []
    return rep


def test_vale_passes_sh10_at_every_bucket(report):
    """Step 6a (SH10, level-designer re-check): every nest spot shaded at all 72 buckets, the worst sunlit gap within
    the tier (A 13, B 10, C 5 m) and the day-cover spots on one shade-only patch, dusk included."""
    for aid, a in report["areas"].items():
        tier = F.RULES["tiers"][a["tier"]]
        assert a["max_gap_m"] is not None and a["max_gap_m"] <= tier["max_gap_m"], (aid, a["max_gap_m"])
        # 6b live round 1 ruling: only A (day_link False) may split its day-cover spots, each split within the hop
        if tier.get("day_link", True):
            assert a["day_split"] == [], aid
        else:
            assert all(g is not None and g <= min(tier["max_gap_m"], a["max_gap_m"]) for _, g in a["day_split"]), a["day_split"]
    assert 8.0 <= report["areas"]["A"]["max_gap_m"] <= 13.0 and report["areas"]["A"]["max_gap_m"] > report["areas"]["B"]["max_gap_m"]


def _errors(mutate, buckets=SOME):
    m = copy.deepcopy(VALE)
    mutate(m)
    return F.validate(m, buckets)[0]


def test_vale_passes_and_prints_the_review_table(report):
    print(f"\n{report['map_id']} hash {report['hash']} nav {report['nav']}")
    print(f"water {report['water']}")
    for aid, a in report["areas"].items():
        print(f"nest {aid} ({a['tier']}) bearing {a['bearing']} gap {a['max_gap_m']} m kills/night "
              f"{a['kills_per_night']} walk s {[s['s'] for s in a['spots']]}")
    for h in report["herds"]:
        print(f"herd {h['s']} -> nest {h['nearest_nest']} {h['to_nest_m']} m")
    for r in report["resources"] + report["dens"]:
        print(f"{r['kind']} {r['s']} store {r.get('from_store_m')}")
    print(f"budgets {report['budgets']} forest edge {report['forest_edge_m']}")


def test_validator_runs_within_2s():
    # Budget 2 s; CI ceiling 2x (CTO rule I2b): the Docker queue shares the Mac with other jobs.
    ms = best_of(lambda: F.validate(VALE), n=2)
    if ms > 2000:
        print(f"\nWARNING: map validator {ms:.0f} ms is over its 2000 ms budget")
    assert ms <= 4000


@pytest.mark.parametrize("speed", list(F.SPEEDS))
def test_speed_scales_unit_speeds_with_the_clock(speed):
    f = F.time_factor(speed)
    assert F.day_s(speed) == pytest.approx(F.DAY_S * f)
    assert F.unit_speed(F.WALK_SPEED, speed) == pytest.approx(F.WALK_SPEED / f)
    # distance covered in a day never changes, so every walk share is the same at every speed
    assert F.unit_speed(F.WALK_SPEED, speed) * F.day_s(speed) == pytest.approx(F.WALK_SPEED * F.DAY_S)


def test_walk_shares_hold_at_slow_normal_fast(report):
    """Owner Q11: village -> each nest area = 10-30% of the day, at every speed; bands per tier from the brief."""
    for aid, a in report["areas"].items():
        lo, hi = F.RULES["tiers"][a["tier"]]["band_s"]
        for spot in a["spots"]:
            shares = {sp: spot["s"][sp] / F.day_s(sp) for sp in F.SPEEDS}
            assert max(shares.values()) - min(shares.values()) < 1e-3, (aid, shares)
            assert 0.10 <= shares["normal"] <= 0.30
            for sp, f in F.SPEEDS.items():
                assert lo * f <= spot["s"][sp] <= hi * f, (aid, sp, spot)
    w = report["water"]["s"]
    for sp, f in F.SPEEDS.items():
        assert 7 * f <= w[sp] <= 13 * f


def test_three_nest_areas_tiers_gaps_and_bearings(report):
    areas = report["areas"]
    assert sorted(a["tier"] for a in areas.values()) == ["far", "mid", "near"]
    assert sum(len(a["spots"]) for a in areas.values()) >= 9
    for a in areas.values():
        assert a["max_gap_m"] <= F.RULES["tiers"][a["tier"]]["max_gap_m"]
        assert a["day_cover_spots"] >= 1
    by_tier = {a["tier"]: a for a in areas.values()}
    assert by_tier["near"]["max_gap_m"] > by_tier["far"]["max_gap_m"]  # close but exposed vs far but safe
    # N8 / Done means 5: the far area costs kills, the near one does not hand out more than 9
    assert by_tier["far"]["kills_per_night"] <= 6 < by_tier["near"]["kills_per_night"] <= 9
    b = [a["bearing"] for a in areas.values()]
    for i in range(3):
        for j in range(i + 1, 3):
            d = abs(b[i] - b[j]) % 360
            assert min(d, 360 - d) >= 60


def test_every_nest_spot_is_shaded_at_every_bucket():
    layers = F.shade_layers(VALE)
    nav = F.NavGrid(VALE)
    assert len(layers) == 72
    for a in VALE["nest_areas"]:
        for s in a["spots"]:
            k = nav.cell_of(s["x"], s["y"])
            assert all(layers[b][k] for b in layers), (a["id"], s)


def test_herds_near_a_nest_and_berries_present(report):
    assert len(report["herds"]) >= 3
    assert all(h["to_nest_m"] <= 90 for h in report["herds"])
    assert report["bushes"] >= F.RULES["bushes_min"]
    assert {r["kind"] for r in report["resources"]} == {"wood", "stone", "berries"}


def test_gather_distances_match_the_numbers_brief(report):
    """N3/N4 assume wood at 45 m and water at 30 m from the storehouse; the built map stays close so the day-1
    preparation shares (30-80%) carry over: the nearest wood is within 10% of 45 m."""
    wood = min(r["from_store_m"] for r in report["resources"] if r["kind"] == "wood")
    assert abs(F.gather_rate(wood) / F.gather_rate(45.0) - 1) <= 0.10
    assert abs(F.gather_rate(report["water"]["path_m"]) / F.gather_rate(30.0) - 1) <= 0.10


def test_kills_per_night_formula():
    # N8 worked values: 100 m -> 8.9 hidden kills, 255 m -> 5.8
    assert F.kills_per_night(100) == pytest.approx(8.9, abs=0.05)
    assert F.kills_per_night(255) == pytest.approx(5.76, abs=0.05)


# --- the validator has no map-specific constants: break a copy, it must fail ----------------------------------------
def _spot(m, aid, i):
    return next(a for a in m["nest_areas"] if a["id"] == aid)["spots"][i]


def test_rejects_a_sunlit_nest_spot():
    def move(m):
        _spot(m, "C", 0).update(x=300.0, y=380.0)  # open meadow
    assert any(e.startswith("M4/SH10") and "sunlit at bucket" in e for e in _errors(move))


def test_rejects_a_spawn_in_water():
    def move(m):
        m["spawns"]["heroes"][0] = [320.0, 158.0]
    assert any("hero spawns" in e for e in _errors(move))


def test_rejects_a_far_area_beyond_its_band():
    def push(m):
        for s in next(a for a in m["nest_areas"] if a["id"] == "C")["spots"]:
            s["y"] += 50
    assert any(e.startswith("M3 village -> nest C") for e in _errors(push))


def test_rejects_a_wider_crypt_gap():
    def widen(m):
        for o in m["occluders"]:
            if o.get("nest", "").startswith("B:481"):  # the cellar's crypt walls (step 6b nest boxes)
                o["x0"] += 6
                o["x1"] += 6
        _spot(m, "B", 2)["x"] += 6
    assert any("area B sunlit gap" in e for e in _errors(widen))


def test_rejects_an_unmarked_spot_without_a_shade_path():
    def unmark(m):  # B keeps the day link rule (A may split since 6b live round 1)
        _spot(m, "B", 2)["night_exit_only"] = False
    assert any(e.startswith("M4/SH10 area B") for e in _errors(unmark))


def test_hollow_west_shoulder_keeps_dusk_shade_whole():
    """Step 6a re-check (6b: the shoulder moved west): without the outcrop's west shoulder, A1/A2 split at dusk (low
    sun in the west, buckets 66-70, a 10 m crossing at 70); with it they share one shade-only patch from bucket 65 on,
    and the map keeps every resource node (economy whole)."""
    def split(m):
        return [b for b, _ in F.validate(m, (66, 68, 70))[1]["areas"]["A"]["day_split"]]
    dropped = copy.deepcopy(VALE)
    dropped["occluders"] = dropped["occluders"][1:]  # occluder 0 is the shoulder
    assert split(dropped) == [66, 68, 70] and split(VALE) == []
    assert [r["kind"] for r in VALE["resources"]].count("wood") == 3
    assert sum(len(r.get("bushes", ())) for r in VALE["resources"]) == 16


def test_rejects_missing_water_and_berries():
    errs = _errors(lambda m: m.update(water=[{"kind": "river", "width": 2.0, "pts": [[130, 130], [131, 130]]}]))
    assert any(e.startswith("M3 water") for e in errs)
    errs = _errors(lambda m: m.update(resources=[r for r in m["resources"] if r["kind"] != "berries"]))
    assert any("berry patches" in e for e in errs)


def test_rejects_a_bad_schema_and_budget():
    assert any("schema" in e for e in _errors(lambda m: m.pop("nest_areas")))
    assert any("trees" in e for e in _errors(lambda m: m.update(trees=m["trees"] * 4)))


# --- nav grid (cto I1); shade lives in fang_shade (step 6a retired the H4 bitmap) -----------------------------------
def test_nav_grid_size_within_i1():
    nav = F.NavGrid(VALE)
    assert nav.cell <= 2.0 and nav.w * nav.h <= 40_000


def test_building_touches_only_its_footprint():
    nav = F.NavGrid(VALE)
    walk0, v0 = bytes(nav.walk), nav.nav_version
    x, y = 330.0, 210.0  # open clearing
    foot = nav.add_building("w1", x, y, x + 4, y + 2, 3.0)  # one 4 m wall segment, 3 m high
    assert len(foot) == 2 * 1
    assert nav.nav_version == v0 + 1
    changed = [k for k in range(len(walk0)) if walk0[k] != nav.walk[k]]
    assert sorted(changed) == sorted(foot)
    assert not hasattr(nav, "shade") and not hasattr(nav, "in_sun")  # H4 retired: shade is fang_shade's
    nav.remove_building("w1")
    assert bytes(nav.walk) == walk0 and nav.nav_version == v0 + 2


@pytest.mark.parametrize("b", [0, 18, 36, 54, 66, 69, 70, 71])
def test_shade_only_path_links_the_day_cover_spots(b):
    """A level 1-2 vampire (sun = wall) walks between the unmarked spots of an area in shade only (the morning and
    noon buckets, and dusk 66-71). Area A (day_link False, 6b live round 1 ruling) is checked by the split test."""
    nav = F.NavGrid(VALE)
    shade = F.shade_layers(VALE, buckets=[b])[b]
    for a in VALE["nest_areas"]:
        if not F.RULES["tiers"][a["tier"]].get("day_link", True):
            continue
        day = [s for s in a["spots"] if not s["night_exit_only"]]
        dist = nav.dijkstra([nav.cell_of(day[0]["x"], day[0]["y"])], limit=120, allowed=shade)
        for s in day[1:]:
            assert dist[nav.cell_of(s["x"], s["y"])] < math.inf, (a["id"], s)


def test_ground_is_bilinear_on_the_heightfield():
    hf = VALE["height"]
    sp = VALE["world"][0] / (hf["n"] - 1)
    for i, j in ((10, 20), (128, 81), (200, 3)):
        assert F.ground(VALE, i * sp, j * sp) == pytest.approx(hf["data"][j * hf["n"] + i] * hf["step"])
    v = VALE["village"]
    assert F.ground(VALE, v["x"], v["y"]) == pytest.approx(4.0, abs=0.05)


# --- client export (cto N2) -----------------------------------------------------------------------------------------
def test_export_is_deterministic_and_small():
    rebuilt = F._build_vale()
    assert F.map_hash(rebuilt) == F.map_hash(VALE)
    raw = F.export_json(VALE)
    assert len(gzip.compress(raw, 9)) <= 150 * 1024
    assert len(F.map_hash(VALE)) == 16


def test_nest_walls_stand_at_every_hollow_and_crypt_spot_with_a_way_in_of_2_cells():  # step 6b, N12 round 3
    m = F.MAPS[F.DEFAULT_MAP]
    nav = F.NavGrid(m)
    nests = [o for o in m["occluders"] if o["kind"] == "nest" or o.get("model") == "hollow"]
    spots = [(a["id"], s) for a in m["nest_areas"] for s in a["spots"]
             if F.NEST_MODEL[s["kind"]] != "deepwood"]
    assert len(nests) == sum(len(F.NEST_BOXES.get(F.NEST_MODEL[s["kind"]]) or F.HOLLOW_CASTERS) for _, s in spots)
    for aid, s in spots:
        assert any(o["nest"] == f"{aid}:{s['x']:g},{s['y']:g}" for o in nests)
        assert nav.walk[nav.cell_of(s["x"], s["y"])]
        for dy in range(0, 10, 2):  # every row from the spot to 8 m south keeps 2+ free cells side by side
            run = best = 0
            for dx in range(-4, 5, 2):
                run = run + 1 if nav.walk[nav.cell_of(s["x"] + dx, s["y"] - dy)] else 0
                best = max(best, run)
            assert best >= 2, (aid, s, dy)
    # the old boxes in front of the south mouths are gone (A rock 210-224 x 216-222, B ruins 460-470 / 478-484)
    old = [(210, 216, 224, 222), (460, 254, 470, 258), (478, 254, 484, 258)]
    assert not any((o["x0"], o["y0"], o["x1"], o["y1"]) in old for o in m["occluders"])
    # step 6b ruling 2: trees stand round every spot again (C3's copse back), cleared only from the 4.2 m lanes and
    # within 2 m of a spot centre
    lanes = F.nest_lanes(m["nest_areas"])
    allspots = [(s["x"], s["y"]) for a in m["nest_areas"] for s in a["spots"]]
    assert not any(math.hypot(t[0] - x, t[1] - y) < F.SPOT_TREE_CLEAR_R for t in m["trees"] for x, y in allspots)
    assert not any(x0 < t[0] < x1 and y0 < t[1] < y1 for t in m["trees"] for x0, y0, x1, y1 in lanes.values())
    wood = [(s["x"], s["y"]) for s in next(a for a in m["nest_areas"] if a["id"] == "C")["spots"]]
    assert all(sum(math.hypot(t[0] - x, t[1] - y) < 7 for t in m["trees"]) >= 5 for x, y in wood)


def test_root_hollow_has_a_matching_server_caster_that_blocks_all_but_its_lane():  # step 6b ruling 3
    m = F.MAPS[F.DEFAULT_MAP]
    nav = F.NavGrid(m)
    deep = [(a["id"], s) for a in m["nest_areas"] for s in a["spots"] if F.NEST_MODEL[s["kind"]] == "deepwood"]
    roots = [o for o in m["occluders"] if o["kind"] == "root" and o["model"] == "deepwood"]
    assert len(roots) == len(deep) * len(F.DEEPWOOD_CASTERS)
    shade = fang_shade.Shade(m, static=False)
    for aid, s in deep:
        sid = F.spot_id(aid, s)
        own = [o for o in roots if o["nest"] == sid]
        assert [list(F.root_ellipsoid(o)) for o in own] == [
            pytest.approx([s["x"] + dx, s["y"] + dy, z, rx, ry, rz]) for dx, dy, z, rx, ry, rz in F.DEEPWOOD_CASTERS]
        # the trunk's low base blocks walking; the spot and its lane stay walkable
        bx, by = s["x"] + F.DEEPWOOD_CASTERS[21][0], s["y"] + F.DEEPWOOD_CASTERS[21][1]
        assert not nav.walk[nav.cell_of(bx, by)] or any(o["z0"] < F.HEADROOM for o in own)
        assert nav.walk[nav.cell_of(s["x"], s["y"])] and nav.walk[nav.cell_of(s["x"], s["y"] - 6)]
        # every root caster casts (crown key "o")
        idx = [i for i, o in enumerate(m["occluders"]) if o.get("nest") == sid and o["kind"] == "root"]
        assert all(("o", i) in shade.casters for i in idx)


def test_lanes_are_clear_and_no_nest_box_stands_in_another_nests_footprint(report):  # step 6b Done 3
    assert set(report["lanes"]) == {F.spot_id(a["id"], s) for a in VALE["nest_areas"] for s in a["spots"]}
    for sid, lane in report["lanes"].items():
        assert lane["cells"] >= 2, sid
        assert lane["clear_m"] >= F.NEST_CLEAR, (sid, lane)


def test_rejects_a_rock_in_a_lane_and_a_neighbours_wall_in_a_footprint():
    def rock(m):
        s = _spot(m, "A", 0)
        m["occluders"].append({"kind": "ruin", "x0": s["x"] - 1, "y0": s["y"] - 5, "x1": s["x"] + 2.5, "y1": s["y"] - 3, "h": 1})
    errs = _errors(rock, buckets=(0,))
    assert any(e.startswith("M2 lane A:") and "free cells" in e for e in errs)
    assert any(e.startswith("M2 lane A:") and "within" in e for e in errs)

    def crowd(m):  # B2's slab overlapping B1's way in, as before step 6b moved B2 east
        for o in m["occluders"]:
            if o.get("nest", "").startswith(F.spot_id("B", _spot(m, "B", 1))):
                o["x0"] -= 4
                o["x1"] -= 4
    assert any(e.startswith("M2 lane B:") and "within" in e for e in _errors(crowd, buckets=(0,)))


def test_hollow_casts_and_blocks_from_one_fitted_ellipsoid_per_rock_mirrored_where_drawn():  # 6b live round 1
    m = F.MAPS[F.DEFAULT_MAP]
    nav = F.NavGrid(m)
    shade = fang_shade.Shade(m, static=False)
    assert not any(o["kind"] == "nest" and o["nest"].startswith("A:") for o in m["occluders"])  # no box walls left
    for s in next(a for a in m["nest_areas"] if a["id"] == "A")["spots"]:
        if F.NEST_MODEL[s["kind"]] != "hollow":
            continue
        sid, flip = F.spot_id("A", s), -1 if s.get("mirror") else 1
        idx = [i for i, o in enumerate(m["occluders"]) if o.get("nest") == sid]
        own = [m["occluders"][i] for i in idx]
        assert [list(F.root_ellipsoid(o)) for o in own] == [
            pytest.approx([s["x"] + flip * dx, s["y"] + dy, z, rx, ry, rz]) for dx, dy, z, rx, ry, rz in F.HOLLOW_CASTERS]
        assert all(o["model"] == "hollow" and shade.casters[("o", i)][0][0] == "crown" for i, o in zip(idx, own))
        # the side rocks block walking, the roof shelf (underside over HEADROOM) does not; the spot and lane are open
        side = own[0] if flip > 0 else own[1]
        assert not nav.walk[nav.cell_of(*F.root_ellipsoid(side)[:2])]
        assert nav.walk[nav.cell_of(s["x"], s["y"])] and nav.walk[nav.cell_of(s["x"], s["y"] - 6)]
    roof = F.HOLLOW_CASTERS[3]
    assert roof[2] - roof[5] >= F.HEADROOM


def test_outcrop_ridge_stays_under_the_camera_line_to_the_hollow_lips():  # 6b live round 1, camera rule (hard limit)
    """From the game camera (48.6 deg) a ridge h m tall, d m south of a lip, hides up to h - 1.13 d: every rock south of
    the Hollow mouths in the camera corridor (x 209-227) is <= 1.13 d - 0.5 m tall, or >= 8.5 m south of the lips."""
    from arcade.games import fang_crowns
    m = F.MAPS[F.DEFAULT_MAP]
    lips = [s["y"] - (0 - F.NEST_SLEEP["hollow"]) for a in m["nest_areas"] for s in a["spots"] if F.NEST_MODEL[s["kind"]] == "hollow"]
    lip = min(lips)
    checked = 0
    for i, o in enumerate(m["occluders"]):
        if o["kind"] != "rock":
            continue
        g = F.ground(m, (o["x0"] + o["x1"]) / 2, (o["y0"] + o["y1"]) / 2)
        cx, cy, cz, rx, ry, rz = fang_crowns.rock_proxy(i, o, g)
        if cx + rx < 209 or cx - rx > 227 or cy > lip or lip - cy >= 8.5 or lip - cy > 20:
            continue
        checked += 1
        assert cz + rz - g <= 1.13 * (lip - cy) - 0.5, (i, o)
    assert checked == 2  # the outcrop's two halves
