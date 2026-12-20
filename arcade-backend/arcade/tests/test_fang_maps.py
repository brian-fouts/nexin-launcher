"""Of Fire and Fang map validator (plan v1 step 3 + step 6a SH10 + step 5 small dense map; tech doc M1-M5, I1, SH10,
N2, FM1-FM6). Math only: path lengths, shade layer lookups (all 72 day buckets) and formulas, no simulation."""
import copy
import gzip
import math

import pytest

from arcade.games import fang_maps as F
from arcade.games import fang_shade
from arcade.tests.timing import cpu_ms

VALE = F.MAPS[F.DEFAULT_MAP]
SOME = (0, 18, 36, 54, 71)  # a modified map's shade checks run on these buckets (no offline layer file for it)


_BASE_MS = []  # the module's one full validate (all 72 buckets), timed for FM6


@pytest.fixture(scope="module")
def all_errors():
    out = []
    _BASE_MS.append(cpu_ms(lambda: out.append(F.validate(VALE))))
    return out[0]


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


def _errors(mutate, buckets=SOME, only=()):
    """FM6: a broken copy runs only the validator section its test targets (`only`, on top of the cheap core)."""
    m = copy.deepcopy(VALE)
    mutate(m)
    return F.validate(m, buckets, only=only)[0]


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


def test_validator_runs_within_2s(all_errors):
    # Budget 2 s; CI ceiling 2x (CTO rule I2b): the Docker queue shares the Mac with other jobs.
    ms = _BASE_MS[0]  # the module's shared full run (FM6: the file reruns nothing)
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


def test_walk_bands_hold_at_slow_normal_fast(report):
    """Step 5 brief item 3: village -> each nest spot inside its tier band (near 11-14, mid 14-19, far 19-25 s) and
    water 3-6 s, at every speed (x f). The 10-30% day share (owner Q11) is retired with the small map."""
    for aid, a in report["areas"].items():
        lo, hi = F.RULES["tiers"][a["tier"]]["band_s"]
        for spot in a["spots"]:
            for sp, f in F.SPEEDS.items():
                assert lo * f <= spot["s"][sp] <= hi * f, (aid, sp, spot)
    w = report["water"]["s"]
    lo, hi = F.RULES["water_s"]
    for sp, f in F.SPEEDS.items():
        assert lo * f <= w[sp] <= hi * f


def test_three_nest_areas_tiers_gaps_and_bearings(report):
    areas = report["areas"]
    assert sorted(a["tier"] for a in areas.values()) == ["far", "mid", "near"]
    assert sum(len(a["spots"]) for a in areas.values()) >= 9
    for a in areas.values():
        assert a["max_gap_m"] <= F.RULES["tiers"][a["tier"]]["max_gap_m"]
        assert a["day_cover_spots"] >= 1
    by_tier = {a["tier"]: a for a in areas.values()}
    assert by_tier["near"]["max_gap_m"] > by_tier["far"]["max_gap_m"]  # close but exposed vs far but safe
    assert "max_kills" not in F.RULES["tiers"]["far"]  # step 5: N8 kills are reported, not a map rule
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
    assert all(h["to_nest_m"] <= F.RULES["herd_to_nest_m"] for h in report["herds"])
    assert report["bushes"] >= F.RULES["bushes_min"]
    assert {r["kind"] for r in report["resources"]} == {"wood", "stone", "berries"}


def test_gather_distances_sit_in_the_step_5_bands(report):
    """Brief item 3: the nearest wood 3-8 s, berries 5-10 s, the quarry 10-15 s and in the dark (>= 33.2 m from the
    village centre) with a wood node there too; <= 3 stone faces, none under 10 s."""
    res = report["resources"]
    wood = [r for r in res if r["kind"] == "wood"]
    near = min(wood, key=lambda r: r["path_m"])
    lo, hi = F.RULES["wood_s"]
    assert lo <= near["s"]["normal"] <= hi
    assert any(r["centre_m"] >= F.RULES["dark_m"] for r in wood)
    stone = [r for r in res if r["kind"] == "stone"]
    assert 1 <= len(stone) <= F.RULES["stone_faces_max"]
    assert all(r["path_m"] >= F.RULES["stone_min_s"] * F.WALK_SPEED for r in stone)
    quarry = [r for r in stone if not r["face"]]
    assert len(quarry) == 1 and quarry[0]["centre_m"] >= F.RULES["dark_m"]
    assert F.RULES["quarry_s"][0] <= quarry[0]["s"]["normal"] <= F.RULES["quarry_s"][1]
    for r in res:
        if r["kind"] == "berries":
            assert F.RULES["berry_s"][0] <= r["s"]["normal"] <= F.RULES["berry_s"][1]


def test_kills_per_night_formula():
    # N8 worked values: 100 m -> 8.9 hidden kills, 255 m -> 5.8
    assert F.kills_per_night(100) == pytest.approx(8.9, abs=0.05)
    assert F.kills_per_night(255) == pytest.approx(5.76, abs=0.05)


# --- the validator has no map-specific constants: break a copy, it must fail ----------------------------------------
def _spot(m, aid, i):
    return next(a for a in m["nest_areas"] if a["id"] == aid)["spots"][i]


def test_rejects_a_sunlit_nest_spot():
    def move(m):  # into the open village clearing
        _spot(m, "C", 0).update(x=m["village"]["x"] + 10.0, y=m["village"]["y"] + 10.0)
    assert any(e.startswith("M4/SH10") and "sunlit at bucket" in e for e in _errors(move, buckets=(36,), only=("shade",)))


def test_rejects_a_spawn_in_water():
    def move(m):
        p = m["water"][0]["pts"][len(m["water"][0]["pts"]) // 2]
        m["spawns"]["heroes"][0] = [p[0], p[1] + m["water"][0]["width"] / 2 - 1]  # the river's in-play edge
    assert any("hero spawns" in e for e in _errors(move))


def test_rejects_a_far_area_outside_its_band_and_a_nest_in_the_light():
    def pull(m):
        for s in next(a for a in m["nest_areas"] if a["id"] == "C")["spots"]:
            s["y"] -= 32
    errs = _errors(pull)
    assert any(e.startswith("M3 village -> nest C") for e in errs)
    assert any(e.startswith("brief: nest spot C") and "lit radius" in e for e in errs)


def test_rejects_a_wider_sunlit_gap(monkeypatch):
    """Clear the forest round B (the crypts' own walls still shade): the crossing between its spots opens up a few
    metres of sun; with the mid tier's hop cut below that, the validator flags it."""
    def clear(m):
        b = next(a for a in m["nest_areas"] if a["id"] == "B")
        keep = [i for i, t in enumerate(m["trees"]) if all(math.hypot(t[0] - s["x"], t[1] - s["y"]) > 14 for s in b["spots"])]
        m["trees"] = [m["trees"][i] for i in keep]
        m["crowns"] = [m["crowns"][i] for i in keep]
    tiers = copy.deepcopy(F.RULES["tiers"])
    tiers["mid"]["max_gap_m"] = 2.0
    monkeypatch.setitem(F.RULES, "tiers", tiers)
    assert any("area B sunlit gap" in e for e in _errors(clear, buckets=(36,), only=("shade",)))  # noon opens it


def test_rejects_split_day_cover_spots_where_the_tier_links_them(monkeypatch):
    """A (near) may split its day-cover spots (6b live round 1); with the link rule on, the split is an error."""
    tiers = copy.deepcopy(F.RULES["tiers"])
    tiers["near"]["day_link"] = True
    monkeypatch.setitem(F.RULES, "tiers", tiers)
    assert any(e.startswith("M4/SH10 area A") for e in _errors(lambda m: None, buckets=(9, 27), only=("shade",)))


def test_resource_counts_of_the_small_map():
    assert [r["kind"] for r in VALE["resources"]].count("wood") >= 3
    assert sum(len(r.get("bushes", ())) for r in VALE["resources"]) == 16


def test_rejects_missing_water_and_berries():
    errs = _errors(lambda m: m.update(water=[{"kind": "river", "width": 2.0, "pts": [[130, 130], [131, 130]]}]))
    assert any(e.startswith("M3 water") for e in errs)
    errs = _errors(lambda m: m.update(resources=[r for r in m["resources"] if r["kind"] != "berries"]))
    assert any("berry patches" in e for e in errs)


def test_rejects_a_bad_schema_and_budget():
    assert any("schema" in e for e in _errors(lambda m: m.pop("nest_areas")))
    assert any("trees" in e for e in _errors(lambda m: m.update(trees=m["trees"] * 4), only=("budgets",)))


# --- nav grid (cto I1); shade lives in fang_shade (step 6a retired the H4 bitmap) -----------------------------------
def test_nav_grid_size_within_i1():
    nav = F.NavGrid(VALE)
    assert nav.cell <= 2.0 and nav.w * nav.h <= 40_000


def test_building_touches_only_its_footprint():
    nav = F.NavGrid(VALE)
    walk0, v0 = bytes(nav.walk), nav.nav_version
    x, y = VALE["village"]["x"] + 8.0, VALE["village"]["y"] + 6.0  # open clearing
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
    assert F.ground(VALE, v["x"] + 6, v["y"] + 6) == pytest.approx(4.0, abs=0.3)  # the build ground is flat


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
    errs = _errors(rock, only=("lanes",))
    assert any(e.startswith("M2 lane A:") and "free cells" in e for e in errs)
    assert any(e.startswith("M2 lane A:") and "within" in e for e in errs)

    def crowd(m):  # B2's slab overlapping B1's way in, as before step 6b moved B2 east
        for o in m["occluders"]:
            if o.get("nest", "").startswith(F.spot_id("B", _spot(m, "B", 1))):
                o["x0"] -= 4
                o["x1"] -= 4
    assert any(e.startswith("M2 lane B:") and "within" in e for e in _errors(crowd, only=("lanes",)))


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


def test_rocks_stay_under_the_camera_line_to_the_hollow_lips():  # 6b live round 1, camera rule (hard limit)
    """From the game camera (48.6 deg) a ridge h m tall, d m south of a lip, hides up to h - 1.13 d: every rock south of
    a Hollow mouth in its camera corridor (spot x +- 9 m) is <= 1.13 d - 0.5 m tall, or >= 8.5 m south of the lip."""
    from arcade.games import fang_crowns
    m = F.MAPS[F.DEFAULT_MAP]
    hollows = [s for a in m["nest_areas"] for s in a["spots"] if F.NEST_MODEL[s["kind"]] == "hollow"]
    assert hollows
    for s in hollows:
        lip = s["y"] - (0 - F.NEST_SLEEP["hollow"])
        for i, o in enumerate(m["occluders"]):
            if o["kind"] != "rock":
                continue
            g = F.ground(m, (o["x0"] + o["x1"]) / 2, (o["y0"] + o["y1"]) / 2)
            cx, cy, cz, rx, ry, rz = fang_crowns.rock_proxy(i, o, g)
            if cx + rx < s["x"] - 9 or cx - rx > s["x"] + 9 or cy > lip or lip - cy >= 8.5:
                continue
            assert cz + rz - g <= 1.13 * (lip - cy) - 0.5, (i, o)


# --- step 5: the small dense map (brief items 1-6, cto FM1-FM5) -------------------------------------------------------
def test_fm1_play_is_90_m_and_the_border_hides_the_world_edge():
    x0, y0, x1, y1 = VALE["play"]
    assert x1 - x0 == y1 - y0
    assert F.RULES["play_m"][0] <= x1 - x0 <= F.RULES["play_m"][1]
    assert VALE["cam"]["up"] == F.CAM["up"] and VALE["cam"]["back"] == F.CAM["back"]
    reach = F.cam_reach(VALE["cam"])
    assert reach == pytest.approx(28.06, abs=0.05)  # fangScene CAM up 13.5 back 11.9 fov 42 (18 m, art 17 step A) at 21:9
    # the border keeps the 22.7 m camera's size (the map does not move) and covers the real play view, wider
    assert F.border_m() == 46 and F.cam_reach(F.BORDER_CAM) == pytest.approx(35.37, abs=0.05)
    for border in (x0, y0, VALE["world"][0] - x1, VALE["world"][1] - y1):
        assert border >= reach + F.RULES["border_pad_m"]
        assert border >= F.cam_reach(VALE["cam"], F.PLAY_VIEW_ASPECT) + F.RULES["border_pad_m"]
    hf = VALE["height"]
    assert VALE["world"][0] / (hf["n"] - 1) <= F.RULES["height_spacing_max"]


def test_fm2_crossings_take_about_30_s_at_every_speed(report):
    for d, row in report["crossings"].items():
        print(f"\ncrossing {d}: {row}")
        assert row["n"] >= 40
        assert row["median_s"] <= F.RULES["cross_median_s"] and row["max_s"] <= F.RULES["cross_max_s"]
        for sp, f in F.SPEEDS.items():
            assert row["speeds"][sp]["median_s"] == pytest.approx(row["median_s"] * f, abs=0.02)


def test_fm3_a_verb_is_never_more_than_5_s_away(report):
    for name, row in report["verb_reach"].items():
        print(f"\nverb reach ({name}): {row}")
        assert row["max_s"] <= F.RULES["verb_max_s"] and row["median_s"] <= F.RULES["verb_median_s"]
    assert report["path_gap_s"] <= F.RULES["path_gap_s"]  # never 15 m of a crossing without a verb within 6 m


def test_fm4_no_bare_6_m_window_and_the_scenery_obeys_its_table(report):
    from arcade.games import fang_scenery as FS
    assert report["density_gaps"] == 0
    assert 0 < len(VALE["scenery"]) <= F.RULES["scenery_max"]
    assert report["scenery"]["tris"] <= F.SCENERY_TRIS_MAX
    assert "scenery_table" not in VALE  # the client reads fangSceneryKinds.json (fang_scenery.export_json)
    uses = F.use_points(VALE)
    for row in VALE["scenery"]:
        kind, x, y, var, yaw, scale = row
        assert kind in FS.KINDS and 0 <= var < len(FS.KINDS[kind]["variants"])
        assert 0 <= yaw <= 360 and 1 - FS.SCALE_JITTER - 1e-9 <= scale <= 1 + FS.SCALE_JITTER + 1e-9
        assert not FS.casts_shade(row)  # tall boulders / ruins are occluders (the server's shade bake)
        if FS.height(row) > F.TALL_M:  # art 13.3: nothing tall over a use point
            assert all(math.hypot(x - ux, y - uy) >= F.TALL_CLEAR_M + F.prop_reach(row) for ux, uy in uses)
    print(f"\nscenery {report['scenery']}")


def test_fm4_rejects_a_bare_map():
    errs = _errors(lambda m: m.update(scenery=[]), only=("small",))
    assert any(e.startswith("FM4") for e in errs)


def test_fm1_rejects_a_bigger_play_area():
    def grow(m):
        m["play"] = [m["play"][0] - 10, m["play"][1] - 10, m["play"][2] + 10, m["play"][3] + 10]
    assert any(e.startswith("FM1 play") or e.startswith("FM1 border") for e in _errors(grow))


def test_scenery_blocking_props_take_their_cells_off_the_nav_grid():
    nav = F.NavGrid(VALE)
    from arcade.games import fang_scenery as FS
    blockers = [p for p in VALE["scenery"] if FS.blocks_walk(p)]
    assert blockers and nav.prop_cells
    for p in blockers:
        assert all(not nav.walk[k] for k in F.prop_cells(nav, p)), p


def test_nest_spots_sit_in_the_dark_and_the_lit_village_stays_small(report):
    v = VALE["village"]
    for a in VALE["nest_areas"]:
        for s in a["spots"]:
            assert math.hypot(s["x"] - v["x"], s["y"] - v["y"]) >= F.LIT_R_MAX + F.LIT_PAD_M
    assert F.enclosure_r(48) == pytest.approx(17.2) and F.LIT_R_MAX == pytest.approx(F.enclosure_r(48) + 8)
    assert report["lit_share_6v6"] <= F.RULES["lit_share_max"]
    print(f"\nlit share 6v6 {report['lit_share_6v6']:.1%} 1v1 {report['lit_share_1v1']:.1%}")


def test_n9_shade_links_and_the_no_clue_find(report):
    links = report["shade_links"]
    print(f"\nshade links {links} find {report['find']}")
    assert len(links["linked"]) >= F.RULES["shade_link_spots"]
    lo, hi = F.RULES["find_day"]
    assert lo <= report["find"]["find_day"] <= hi


def test_radii_follow_the_step_5_table():
    r = F.RADII
    assert (r["human_day_see"], r["vampire_day_see"], r["vampire_night_see"], r["vampire_night_lit"]) == (20, 16, 25, 50)
    assert (r["eye_bear"], r["eye_boar"], r["eye_wolf"], r["sight_wild"]) == (16, 12, 22, 12)
    assert (r["command_r"], r["bell_hear"], r["search_s"], r["notice_day_s"]) == (25, 45, 20, 60)


def test_every_nest_reaches_herd_work_and_vantage_in_shade(report):
    """First 10 minutes brief Done 4 (level-designer): from every nest area's day-cover spots, a 0-sun path to >= 1 herd,
    >= 1 dark work site (a wood, stone or berry work ring) and >= 1 vantage within the vampire's day sight (16 m) of a
    tower site, at >= 80% of the 72 day buckets. Prints the review table (share, worst metres per target, cut buckets)."""
    nd = report["nest_day"]
    assert set(nd) == {a["id"] for a in VALE["nest_areas"]}
    for aid, row in nd.items():
        n, of = row["share"]
        cut = [b for b, best in row["reach"].items() if any(v is None for v in best.values())]
        worst = {kind: max((best[kind][0] for best in row["reach"].values() if best[kind]), default=None)
                 for kind in ("herd", "work", "vantage")}
        print(f"\nnest {aid}: {n}/{of} buckets ({n / of:.0%}) worst 0-sun m {worst} cut at buckets {cut}")
        assert of == 72 and n >= F.NEST_DAY_SHARE * of, (aid, n, of, cut)


def test_nest_day_reach_fails_when_the_targets_are_out_of_the_shade():
    """The Done 4 check bites: tower sites and herds moved into the open river, every bucket fails for every area."""
    m = copy.deepcopy(VALE)
    m["tower_sites"] = [[91.0, 30.0]]
    m["herds"] = [{"x": 91.0, "y": 30.0, "r": 4.0}]
    nav = F.NavGrid(m)
    layers = F.shade_layers(VALE, buckets=SOME)  # the static layer does not depend on herds or tower sites
    share = F.nest_day_share(F.nest_day_reach(nav, m, layers))
    assert all(n == 0 and of == len(SOME) for n, of in share.values()), share
