"""Of Fire and Fang crown proxies (cto SH2 + d1670d5f, art brief 1.4c): the table, the per-tree export, the ray test."""
import math

from arcade.games import fang_crowns as fc
from arcade.games import fang_maps, fang_sun

M = fang_maps.MAPS[fang_maps.DEFAULT_MAP]


def test_every_tree_has_one_crown_in_the_export():
    assert len(M["crowns"]) == len(M["trees"]) > 0
    raw = fang_maps.export_json(M).decode()
    assert '"crowns":' in raw and '"crown_table":' in raw
    from arcade.tests.test_fang_maps import OPEN_6A
    assert [e for e in fang_maps.validate(M)[0] if not e.startswith(OPEN_6A)] == []


def test_crowns_follow_the_1_4c_table():
    for (x, y, s), (k, shape, ox, oy, z, rh, rv) in zip(M["trees"], M["crowns"]):
        kind = fc.KINDS[k]
        assert kind == fc.tree_kind(x, y)
        h = fc.TABLE[kind]["base_h"] * s
        if kind == "oak":
            assert shape == fc.ELLIPSOID and math.isclose(z, 0.70 * h - 0.2, abs_tol=0.01)
            assert math.isclose(rh, 0.39 * h, abs_tol=0.01) and math.isclose(rv, 0.21 * h, abs_tol=0.01)
            assert ox == oy == 0
        elif kind == "birch":
            assert shape == fc.ELLIPSOID and math.isclose(z, 0.67 * h - 0.2, abs_tol=0.01)
            assert math.isclose(rh, 0.21 * h, abs_tol=0.01) and math.isclose(rv, 0.30 * h, abs_tol=0.01)
            assert math.isclose(math.hypot(ox, oy), math.hypot(*fc.BIRCH_LEAN) * s, abs_tol=0.015)  # the lean, turned
        else:
            assert shape == fc.CONE and math.isclose(z, 0.20 * h - 0.2, abs_tol=0.01)
            assert math.isclose(rh, 0.20 * h + 0.35 * s, abs_tol=0.01) and math.isclose(rv, 0.79 * h, abs_tol=0.01)


def test_kind_mix_is_the_briefs():
    n = len(M["crowns"])
    share = [sum(1 for c in M["crowns"] if c[0] == k) / n for k in range(3)]
    assert 0.42 < share[0] < 0.58 and 0.22 < share[1] < 0.38 and 0.12 < share[2] < 0.28


def test_ray_hits_basic_shapes():
    up = (0.0, 0.0, 1.0)
    for shape in (fc.SPHERE, fc.ELLIPSOID):
        assert fc.ray_hits(shape, 0, 0, 10, 3, 2, 0, 0, 0, *up)
        assert fc.ray_hits(shape, 0, 0, 10, 3, 2, 2.9, 0, 0, *up)
        assert not fc.ray_hits(shape, 0, 0, 10, 3, 2, 3.1, 0, 0, *up)
        assert not fc.ray_hits(shape, 0, 0, 10, 3, 2, 0, 0, 20, *up)  # the crown is behind the point
    assert fc.ray_hits(fc.CONE, 0, 0, 3, 4, 13, 3.9, 0, 0, *up)  # vertical ray through the base disc
    assert not fc.ray_hits(fc.CONE, 0, 0, 3, 4, 13, 4.1, 0, 0, *up)
    assert not fc.ray_hits(fc.CONE, 0, 0, 3, 4, 13, 0, 0, 20, *up)  # above the apex


def test_a_low_sun_casts_the_spruce_cone_long_and_away_from_the_sun():
    sun = fang_sun.sun_vector(90.0, 10.0)  # dawn: sun in the east, shadow to the west
    base, rb, hh = 3.0, 3.75, 13.4
    reach = (base + hh) / math.tan(math.radians(10.0))
    assert fc.ray_hits(fc.CONE, 0, 0, base, rb, hh, -0.5 * reach, 0, 0, *sun)
    assert not fc.ray_hits(fc.CONE, 0, 0, base, rb, hh, -1.1 * reach, 0, 0, *sun)
    assert not fc.ray_hits(fc.CONE, 0, 0, base, rb, hh, 0.5 * reach, 0, 0, *sun)


def test_samples_cover_hit_miss_and_grazing_for_all_three_shapes():
    s = fc.samples()
    for shape in (fc.SPHERE, fc.ELLIPSOID, fc.CONE):
        mine = [x for x in s if x["shape"] == shape]
        assert any(x["hit"] for x in mine if x["kind"] == "random") and any(not x["hit"] for x in mine if x["kind"] == "random")
        assert all(x["hit"] for x in mine if x["kind"] == "graze-in")
        assert not any(x["hit"] for x in mine if x["kind"] == "graze-out")


def test_moon_has_the_suns_shape_over_the_night():
    f = fang_maps.time_factor("normal")
    day, night = fang_maps.DAY_S * f, fang_maps.NIGHT_S * f
    assert fang_sun.moon_at(10, "normal")[1] == fang_sun.NIGHT_EL
    az, el = fang_sun.moon_at(day + night / 2, "normal")
    assert math.isclose(az, 180.0) and math.isclose(el, fang_sun.MOON_EL_MAX)
    az, el = fang_sun.moon_at(day + 0.0001, "normal")
    assert math.isclose(az, 90.0, abs_tol=0.01) and math.isclose(el, fang_sun.EL_MIN, abs_tol=0.01)
