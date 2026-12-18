"""Of Fire and Fang: the Hollow's roofed doorway (owner 2026-12-18). Each Hollow doorway, lane-wide from the lip
DOOR_DEPTH m in, is roofed shade at every sun position, like the COVER_R disk round a roofed spot."""
from arcade.games import fang_maps, fang_shade, fang_sun
from arcade.tests.test_fang import game, noon, place, unit

M = fang_maps.MAPS[fang_maps.DEFAULT_MAP]


def door_points(step=0.25):
    for x0, y0, x1, y1 in fang_shade.doors(M):
        nx, ny = int(round((x1 - x0) / step)), int(round((y1 - y0) / step))
        for i in range(nx + 1):
            for j in range(ny + 1):
                yield x0 + i * (x1 - x0) / nx, y0 + j * (y1 - y0) / ny


def test_each_hollow_has_one_lane_wide_doorway_from_the_lip_to_the_spots_cover():
    caves = [s for a in M["nest_areas"] for s in a["spots"] if fang_maps.NEST_MODEL[s["kind"]] == "hollow"]
    ds = fang_shade.doors(M)
    assert len(ds) == len(caves) == 2
    for s, (x0, y0, x1, y1) in zip(caves, ds):
        assert (round(x1 - x0, 6), round(y1 - y0, 6)) == (fang_maps.LANE_W, fang_shade.DOOR_DEPTH)
        assert y0 == s["y"] - fang_shade.DOOR_LIP
        assert y1 >= s["y"] - fang_shade.COVER_R  # meets the spot's roofed disk: no sunlit gap to the sleeper


def test_the_doorway_is_shaded_at_all_72_buckets_exact_query_and_layer():
    s = fang_shade.Shade(M)
    pts = list(door_points())
    assert len(pts) > 200
    for b in range(fang_sun.BUCKETS):
        sun = fang_sun.bucket_sun(b)
        for x, y in pts:
            assert s.depth(x, y, sun, 2) == 2, (b, x, y)  # roofed: deep shade
    door = [k for k in range(s.w * s.h) if x0_in(s, k)]  # the nav cells whose centre is in a doorway
    for b in range(fang_sun.BUCKETS):
        assert all(s.cell_shaded(b, k) for k in door), b


def x0_in(s, k):
    px, py = s.cell_center(k)
    return any(x0 <= px <= x1 and y0 <= py <= y1 for x0, y0, x1, y1 in s.doors)


def test_without_the_roof_low_sun_reaches_the_doorway():  # why the rule exists: the floor there gets sun
    s = fang_shade.Shade(M)
    s.doors, s.cover_at = [], {}
    lit = sum(1 for b in range(fang_sun.BUCKETS) for x, y in door_points(0.5) if s.depth(x, y, fang_sun.bucket_sun(b), 1) == 0)
    assert lit > 0


def test_a_vampire_standing_in_the_doorway_at_noon_does_not_burn():
    g = noon(game())
    x0, y0, x1, y1 = fang_shade.doors(g.m)[0]
    v = unit(g, "v0")
    v.level = 2  # a young vampire: burns in the sun
    place(g, "v0", (x0 + x1) / 2, y0 + 1.0)
    v.sunmemo = None
    g._retreat_target = lambda u: None  # held there
    for _ in range(int(4.0 / 0.05)):
        g.step(0.05)
        place(g, "v0", (x0 + x1) / 2, y0 + 1.0)
    assert v.in_shade and v.burn == 0.0


def test_the_sh7_skip_mask_holds_the_doorway_cells():  # the harness leaves roofed covers (and doorways) out
    s = fang_shade.Shade(M)
    cells = set(s.cover_cells())
    door = [k for k in range(s.w * s.h) if x0_in(s, k)]
    assert door and set(door) <= cells
