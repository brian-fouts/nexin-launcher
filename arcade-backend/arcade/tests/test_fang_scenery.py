"""The scenery kit table (cto FM5, FS2, FS3; art brief 13.1)."""
import json
import math
from pathlib import Path

from arcade.games import fang_scenery as S

ROOT = Path(__file__).resolve().parents[3]


def test_every_kind_has_one_value_per_variant():
    for name, k in S.KINDS.items():
        n = len(k["variants"])
        assert n >= 1, name
        assert len(k["h"]) == n, name
        assert len(k["r" if k["shape"] == "circle" else "half"]) == n, name
        assert k["shape"] in ("circle", "box"), name


def test_triangle_caps_follow_fs2():
    for name, k in S.KINDS.items():
        assert k["tris"] <= 400, name
    for small in ("grass", "fern"):
        assert S.KINDS[small]["tris"] <= 120
    assert S.KINDS["litter"]["tris"] <= 60


def test_sizes_against_a_villager_brief_13_6_item_2():
    h = {k: v["h"] for k, v in S.KINDS.items()}
    assert 0.35 <= min(h["stump"]) and max(h["stump"]) <= 0.55  # knee high
    assert all(0.3 <= x <= 0.4 for x in h["grass"])  # grass <= 0.4 m
    assert h["fence"] == [1.1, 1.1]  # hip high
    assert 0.85 <= min(h["cart"]) <= 1.0  # bed at the waist
    assert max(h["boulder"]) * (1 + S.SCALE_JITTER) > 1.6  # some boulders block sight (over head height) ...
    assert min(h["boulder"]) * (1 - S.SCALE_JITTER) < 1.6  # ... and some don't


def test_only_tall_boulders_and_ruins_cast_shade():
    """FM5: a prop that casts a drawn shadow is in the server's shade; everything else has castShadow = false."""
    casters = {k for k, v in S.KINDS.items() if v["shade_over"] is not None}
    assert casters == {"boulder", "ruin_low"}
    for k in casters:
        assert S.KINDS[k]["shade_over"] >= S.SHADOW_MIN_H  # FS3: nothing under 0.8 m casts
    assert S.casts_shade(S.item("boulder", 0, 0, 0, scale=1.15))  # 1.5 x 1.15 = 1.73 m
    assert not S.casts_shade(S.item("boulder", 0, 0, 0, scale=0.9))  # 1.35 m
    assert S.casts_shade(S.item("ruin_low", 0, 0, 1, scale=1.0))  # the 1.8 m wall stub
    assert not S.casts_shade(S.item("ruin_low", 0, 0, 0, scale=1.15))  # the tumbled course


def test_item_is_seeded_and_jittered_within_15_percent():
    a = S.item("stump", 10.0, 20.0, 1, seed=3)
    assert a == S.item("stump", 10.0, 20.0, 1, seed=3)
    assert a != S.item("stump", 10.0, 20.0, 1, seed=4)
    rows = [S.item("grass", x * 1.7, x * 0.3, x % 3, seed=x) for x in range(400)]
    scales = [r[5] for r in rows]
    yaws = [r[4] for r in rows]
    assert min(scales) >= 0.85 and max(scales) <= 1.15
    assert max(scales) - min(scales) > 0.2  # the jitter is used, not stuck near 1
    assert min(yaws) >= 0 and max(yaws) < 360 and max(yaws) - min(yaws) > 300


def test_bad_variant_is_refused():
    try:
        S.item("fern", 0, 0, 1)
    except ValueError:
        return
    raise AssertionError("fern has one variant")


def test_box_footprint_turns_with_the_yaw():
    log = S.item("log", 50.0, 50.0, 1, yaw=0.0, scale=1.0)  # 5 m log along the map's +y
    assert S.covers(log, 50.0, 52.4) and not S.covers(log, 52.4, 50.0)
    log90 = S.item("log", 50.0, 50.0, 1, yaw=90.0, scale=1.0)  # turned to +x
    assert S.covers(log90, 52.4, 50.0) and not S.covers(log90, 50.0, 52.4)
    assert S.covers(log90, 50.0, 50.5, pad=0.3) and not S.covers(log90, 50.0, 50.5)


def test_circle_footprint_scales():
    b = S.item("boulder", 0.0, 0.0, 0, yaw=0.0, scale=1.1)
    assert S.footprint(b)[3] == 0.95 * 1.1
    assert S.covers(b, 1.0, 0.0) and not S.covers(b, 1.1, 0.0)
    assert S.blocks_walk(b) and not S.blocks_walk(S.item("grass", 0, 0))


def test_sight_rules():
    assert S.blocks_sight(S.item("bush", 0, 0, 0, scale=1.0))  # 1.3 m over 1.2
    assert not S.blocks_sight(S.item("bush", 0, 0, 1, scale=1.0))  # the low bush, 0.85 m
    assert not any(S.blocks_sight(S.item(k, 0, 0)) for k in ("stump", "log", "grass", "fern", "fence", "cart", "outcrop"))


def test_client_copy_is_current():
    """scripts/fang-map-export.py writes it; the client reads the same table."""
    path = ROOT / "arcade-frontend" / "src" / "games" / "fangSceneryKinds.json"
    assert path.read_bytes() == S.export_json() + b"\n"
    data = json.loads(path.read_bytes())
    assert set(data["kinds"]) == set(S.KIND_NAMES)
    assert math.isclose(data["scale_jitter"], 0.15)


def test_shade_caster_shapes():
    assert S.shade_caster(S.item("stump", 0, 0)) is None
    e = S.shade_caster(S.item("boulder", 5.0, 6.0, 0, yaw=30.0, scale=1.2))
    assert e[0] == "ellipsoid" and e[1:3] == (5.0, 6.0) and math.isclose(e[5], 1.5 * 1.2)
    b = S.shade_caster(S.item("ruin_low", 1.0, 2.0, 1, yaw=90.0, scale=1.0))
    assert b[0] == "box" and b[3:6] == (0.45, 0.8, 1.8) and math.isclose(b[6], math.pi / 2)
