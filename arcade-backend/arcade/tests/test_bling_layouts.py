"""Bling My Grunt step 4 layout spec (plan 2026-12-11, docs/arcade/bling-my-grunt.md "Step 4 layout spec"):
pure-math checks of the per-player-count layouts, walk table, economy and siege targets from the game-designer brief."""
import math
import time

import pytest

from arcade.games import bling_layouts as L

COUNTS = range(2, 9)


@pytest.fixture(scope="module")
def table():
    return L.table()


@pytest.mark.parametrize("name", list(L.LAYOUTS))
def test_one_garage_per_screen_every_pair(name):
    lay = L.layout(name)
    assert L.separation_spare(lay) >= 0
    # brute check on 16:9 and 21:9: no view rect (any position) overlaps two Garage footprints
    vs = lay["view_short"]
    for aspect in (1280 / 720, 1920 / 1080, 2560 / 1080):
        w, h = min(aspect, L.ASPECT_MAX) * vs, vs
        c = lay["centres"]
        for i, a in enumerate(c):
            for b in c[i + 1:]:
                fits_x = abs(a[0] - b[0]) < w + L.FOOT_X + L.MARGIN
                fits_y = abs(a[1] - b[1]) < h + L.FOOT_Y + L.MARGIN
                assert not (fits_x and fits_y), (name, aspect, a, b)


@pytest.mark.parametrize("name", list(L.LAYOUTS))
def test_yard_size_and_caps(name):
    lay = L.layout(name)
    assert L.PLOT >= 950  # 2.5x today's 600 x 600 area
    assert L.PLOT + 100 <= lay["view_short"]  # whole yard in view at MIN_ZOOM
    assert lay["size"] <= 8000
    nodes = L.nav_nodes(lay)
    assert len(nodes) <= 200
    for x, y in nodes:
        assert 0 < x < lay["size"] and 0 < y < lay["size"]
    for px, py, pw, ph in lay["plots"]:
        assert px >= L.EDGE - 1e-6 and py >= L.EDGE - 1e-6
        assert px + pw <= lay["size"] - L.EDGE + 1e-6 and py + ph <= lay["size"] - L.EDGE + 1e-6
    assert L.gap(lay) >= 1000  # plots far apart: open ground between every pair


@pytest.mark.parametrize("name", list(L.LAYOUTS))
def test_nav_reaches_every_base_fast(name):
    lay = L.layout(name)
    t = time.perf_counter()
    wm = L.walk_matrix(lay)
    took_s = time.perf_counter() - t  # tech B9: import-time nav build <= 200 ms
    if took_s > 0.2:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: bling nav build s {took_s} over its 0.2 budget (cto I2b)")
    assert took_s < 0.4
    for i, row in enumerate(wm):
        for j, d in enumerate(row):
            assert math.isfinite(d)
            if i != j:  # a path never beats the straight line
                assert d >= math.dist(lay["centres"][i], lay["centres"][j]) - 1e-6


def test_every_count_has_a_layout():
    for n in range(1, 9):
        assert len(L.layout(L.FOR_COUNT[n])["centres"]) >= max(n, 2)


@pytest.mark.parametrize("n", COUNTS)
def test_walk_and_clash_band(table, n):
    row = table[n]
    assert 30 <= row["walk0"] <= 60
    assert row["walk10"] < row["walk0"]
    assert row["clash_bound"] == round(L.MUSTER + row["walk0"] + 10)
    assert 12 * (L.REGROW + row["walk0"] + L.FIGHT) <= 60 * L.TIME_LIMIT_MIN  # most games end by elimination


@pytest.mark.parametrize("n", COUNTS)
def test_economy_without_bouncer(table, n):
    row = table[n]
    assert 0.9 * 111 <= row["levels10"] <= 1.1 * 111
    assert 0.7 <= row["kill_share"] <= 0.9


def test_economy_model_reproduces_today():
    lv, share = L.gold_by(10, income=4.0, kill_pay=1.0)  # today's corridors: ~10 s walks
    assert abs(lv - 111) <= 3 and abs(share - 0.84) <= 0.02
    lv_old, _ = L.gold_by(42.7, income=4.0, kill_pay=1.0)  # new walks, old constants: ~30% fewer levels
    assert lv_old < 0.8 * 111


@pytest.mark.parametrize("n", COUNTS)
def test_anti_turtling(table, n):
    row = table[n]
    assert 0.7 <= row["siege0"] <= 1.0
    assert 0.3 <= row["siege10"] <= 0.6
    assert L.hold_tower_barricade() >= row["walk0"] + 5


def test_constants():
    assert L.SIGHT_GARAGE >= 0.71 * L.PLOT + 25
    assert L.garage_bounty(0) == 300 and L.garage_bounty(104) == 2380
    assert L.garage_max_hp(0) == 3000 and L.garage_max_hp(20) == 6000


def test_four_players_sit_in_a_two_by_two_grid():
    """Owner 2026-12-12: "the layout is a grid" (it was a diamond): two rows and two columns, square pitch."""
    lay = L.layout(L.FOR_COUNT[4])
    xs = sorted({round(x) for x, _ in lay["centres"]})
    ys = sorted({round(y) for _, y in lay["centres"]})
    assert len(xs) == 2 and len(ys) == 2 and len(lay["centres"]) == 4
    assert xs[1] - xs[0] == ys[1] - ys[0]
    assert L.separation_spare(lay) >= 0
