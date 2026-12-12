"""Chonk Sticks map layout, math only (owner feedback round 2 step 5: docs/arcade/chonk-sticks.md "Map rescale brief",
Done means 1-7 and 9; tech C17, C23, C24). No game ticks: geometry on a 10 u grid. Run with -s for the numbers."""
import heapq
import math
import time
import tracemalloc

import pytest

from arcade.games import chonk as ch

R0 = ch.BASE_R  # chonk 0
R6 = ch.BASE_R + ch.LEVEL_R * ch.MAX_CHONK  # chonk 6 (r 40)
GAP = 2 * R6 + 8  # a chonk-6 diameter + 8
STEP = 10  # grid
SOURCES = 40  # points on the enemy river edge
STALL_BAND = ch.BASE_SPEED * 1.0  # 1.0 s walk in front of the stall stays rock-free
TODAY_BANK_PER_CHONK = 29_700  # 2x = 59.4k (brief Done means 3)
TODAY_BANK_WALKABLE = 149_000
TABLE: list = []


def note(line):
    TABLE.append(line)


def speed(r):
    return ch.BASE_SPEED - ch.LEVEL_SLOW * (r - ch.BASE_R) / ch.LEVEL_R


def rect_gap(a, b):
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    dx = max(bx - (ax + aw), ax - (bx + bw), 0)
    dy = max(by - (ay + ah), ay - (by + bh), 0)
    return math.hypot(dx, dy)


def left_rocks():
    return [rc for rc in ch.ROCKS if ch.bank_of(rc[0] + rc[2] / 2) == 0]


def free(x, y, r):
    """A chonk of radius r fits at (x, y) on the left bank (rocks, stall, edges, river)."""
    return ch._spot_ok(0, x, y, r)


def hidden(x, y, rocks):
    """No straight line from any of SOURCES points on the enemy river edge reaches (x, y) past the rocks."""
    for k in range(SOURCES):
        sy = ch.H * (k + 0.5) / SOURCES
        if not any(ch.seg_hits_rect(ch.RIVER_R, sy, x, y, rc) for rc in rocks):
            return False
    return True


def grid():
    return [(x + STEP / 2, y + STEP / 2) for x in range(0, ch.RIVER_L, STEP) for y in range(0, ch.H, STEP)]


_SHADE: dict = {}


def shade():
    """Left-bank walkable grid cells hidden from the whole enemy river edge (cached: the geometry is fixed)."""
    if not _SHADE:
        rocks = ch.ROCKS
        walk = [p for p in grid() if free(*p, 0.01)]
        _SHADE["walk"] = walk
        _SHADE["hid"] = {p for p in walk if hidden(*p, rocks)}
    return _SHADE["walk"], _SHADE["hid"]


def pocket(x, y, r, hid):
    """The whole chonk is in shade: its center and 8 points round its edge (nearest grid cell)."""
    def cell(px, py):
        return (math.floor(px / STEP) * STEP + STEP / 2, math.floor(py / STEP) * STEP + STEP / 2)
    pts = [(x, y)] + [(x + r * math.cos(a * math.pi / 4), y + r * math.sin(a * math.pi / 4)) for a in range(8)]
    return all(cell(*p) in hid for p in pts)


def walk(r, start, goal):
    """Shortest 8-way grid walk (u) for a chonk of radius r from `start` to the first cell where goal(x, y) holds."""
    sx, sy = start
    cx, cy = round((sx - STEP / 2) / STEP) * STEP + STEP / 2, round((sy - STEP / 2) / STEP) * STEP + STEP / 2
    near = [(cx + i * STEP, cy + j * STEP) for i in (-1, 0, 1) for j in (-1, 0, 1) if free(cx + i * STEP, cy + j * STEP, r)]
    s0 = min(near, key=lambda p: math.hypot(p[0] - sx, p[1] - sy)) if near else (sx, sy)  # onto the grid
    best = {s0: math.hypot(s0[0] - sx, s0[1] - sy)}
    q = [(best[s0], s0)]
    while q:
        d, (x, y) = heapq.heappop(q)
        if d > best[(x, y)]:
            continue
        if goal(x, y):
            return d
        for dx in (-STEP, 0, STEP):
            for dy in (-STEP, 0, STEP):
                n = (x + dx, y + dy)
                if (dx or dy) and free(*n, r):
                    nd = d + math.hypot(dx, dy)
                    if nd < best.get(n, math.inf):
                        best[n] = nd
                        heapq.heappush(q, (nd, n))
    return math.inf


def strip_x0():
    return ch.RIVER_L - (ch.HOOK_RANGE - ch.RIVER_W)


# ---- Done means 1: aspect, river ----
def test_aspect_and_river():
    note(f"1  W x H {ch.W} x {ch.H} (W:H {ch.W / ch.H:.3f}), RIVER_W {ch.RIVER_W} ({ch.RIVER_W / 120:.1f}x today), "
         f"BANK {ch.BANK}")
    assert 2.63 <= ch.W / ch.H <= 2.69  # the fit test (arcade-frontend chonkFit.test.ts) checks the letterbox itself
    assert ch.RIVER_W >= 180 and ch.W == 2 * ch.BANK + ch.RIVER_W


# ---- Done means 2: stall to river in walk time ----
@pytest.mark.parametrize("r,lo,hi", [(R0, 2.0, 4.0), (R6, 0.0, 6.0)])
def test_stall_to_river_walk_time(r, lo, hi):
    start = ch.spawn_slots(0, r)[0]

    def length(gy):  # the bots' own shortest path (walk_path: exact round the rocks) to the river edge at gy
        pts = [start] + ch.walk_path(*start, ch.RIVER_L - r, gy, r)
        return sum(ch.dist(*a, *b) for a, b in zip(pts, pts[1:]))
    d = min(length(gy) for gy in range(r, ch.H - r + 1, 5))
    t = d / speed(r)
    note(f"2  r {r}: first slot {tuple(round(v) for v in start)} to the river edge {d:.0f} u at {speed(r):.0f} u/s "
         f"= {t:.2f} s (band {lo}-{hi})")
    assert lo <= t <= hi


# ---- Done means 3: space ----
def test_space_per_chonk():
    rocks = sum(w * h for _, _, w, h in left_rocks())
    stall = ch.SHOP_W * ch.SHOP_H
    bank = ch.BANK * ch.H - rocks - stall
    x0 = strip_x0()
    in_strip = sum(max(0, min(x + w, ch.RIVER_L) - max(x, x0)) * h for x, y, w, h in left_rocks())
    strip = (ch.RIVER_L - x0) * ch.H - in_strip
    note(f"3  walkable bank {bank / 1000:.1f}k u2 = {bank / 5 / 1000:.1f}k per chonk at 5v5 "
         f"({bank / TODAY_BANK_WALKABLE:.2f}x today's {TODAY_BANK_WALKABLE / 1000:.0f}k; band >= 59.4k); "
         f"fight strip {ch.RIVER_L - x0} deep, {strip / 1000:.1f}k = {strip / 5 / 1000:.1f}k per chonk (>= 30k)")
    assert bank / 5 >= 2 * TODAY_BANK_PER_CHONK
    assert strip / 5 >= 30_000


# ---- Done means 4: rocks, gaps, symmetry, keep-clear zones ----
def test_rocks_gaps_and_symmetry():
    left = left_rocks()
    assert len(left) <= 4 and len(ch.ROCKS) == 2 * len(left)
    area = sum(w * h for _, _, w, h in left)
    assert area <= 37_000
    for x, y, w, h in left:  # half-turn symmetric
        assert (ch.W - x - w, ch.H - y - h, w, h) in ch.ROCKS
    gaps = []
    for i, rc in enumerate(left):
        x, y, w, h = rc
        gaps += [x, y, ch.H - y - h, ch.RIVER_L - x - w, rect_gap(rc, ch.SHOPS[0])]
        gaps += [rect_gap(rc, o) for o in left[i + 1:]]
    bad = [g for g in gaps if 0 < g < GAP]
    note(f"4  {len(left)} rocks per bank, {area / 1000:.1f}k u2; gaps {sorted(round(g) for g in gaps)} "
         f"(0 or >= {GAP})")
    assert not bad, bad
    for rc in left:  # the 1.0 s band in front of the stall
        assert rect_gap(rc, ch.SHOPS[0]) >= STALL_BAND


def test_scaled_map_scales_every_position():
    """C24: no literal bank coordinates. The layout comes from (BANK, H, RIVER_W): twice the map, twice every rock."""
    big = ch.make_rocks(2 * ch.BANK, 2 * ch.H, 2 * ch.RIVER_W)
    for (x, y, w, h), (X, Y, W2, H2) in zip(ch.make_rocks(ch.BANK, ch.H, ch.RIVER_W), big):
        assert all(abs(2 * a - b) <= 1 for a, b in ((x, X), (y, Y), (w, W2), (h, H2)))
    sx, sy, sw, sh = ch.SHOPS[0]
    assert (sx, sy + sh / 2) == (0, ch.H / 2) and ch.SHOPS[1][0] + sw == ch.W
    assert ch.MID == ch.W / 2 and ch.strip(0)[1] == ch.RIVER_L - 30 and ch.strip(1)[0] == ch.RIVER_R + 30


@pytest.mark.parametrize("r", ch.SPAWN_RADII)
def test_slot_ring_and_walk_out_lanes_are_rock_free(r):
    """G2: every slot clear of rocks, and every slot has a walk to the fight strip."""
    for x, y in ch.spawn_slots(0, r)[:ch.Game.TEAM_SEATS]:
        assert all(ch.stall_gap(x, y, rc) >= r for rc in ch.ROCKS)
        assert walk(r, (x, y), lambda gx, gy: gx >= strip_x0()) < math.inf


# ---- Done means 5: shade and cover ----
def test_shadow_share():
    walk_cells, hid = shade()
    share = len(hid) / len(walk_cells)
    note(f"5  shade: {100 * share:.1f}% of the walkable bank is hidden from the whole enemy river edge (band 15-30%)")
    assert 0.15 <= share <= 0.30


@pytest.mark.parametrize("r,limit", [(R0, 1.0), (R6, 2.5)])
def test_cover_pocket_near_every_slot(r, limit):
    _, hid = shade()
    worst = 0.0
    for slot in ch.spawn_slots(0, r):
        d = walk(r, slot, lambda x, y: pocket(x, y, r, hid))
        worst = max(worst, d / speed(r))
    note(f"5  r {r}: worst slot to a full-cover pocket {worst:.2f} s (<= {limit})")
    assert worst <= limit


# ---- Done means 6: a full team respawns at once ----
@pytest.mark.parametrize("r", range(R0, R6 + 1))
def test_full_team_respawns_at_once(r):
    for team in (0, 1):
        slots = ch.spawn_slots(team, r)[:ch.Game.TEAM_SEATS]
        assert len(slots) == ch.Game.TEAM_SEATS
        for i, (x, y) in enumerate(slots):
            assert ch._spot_ok(team, x, y, r - 0.01)  # (the right bank is the left turned: float rounding)
            assert all(ch.dist(x, y, *q) >= 2 * r for q in slots[i + 1:])


@pytest.mark.parametrize("r", [R0, R6])
def test_path_to_shop_from_a_start_grid(r):
    """C17: from a 40 u grid on both banks the path to the shop clears every grown rock."""
    n = 0
    for team in (0, 1):
        for gx in range(20, ch.W, 40):
            for gy in range(20, ch.H, 40):
                if ch.bank_of(gx) != team or not ch._spot_ok(team, gx, gy, r):
                    continue
                c = ch.Chonk("p", "P", team, 0)
                c.level = (r - ch.BASE_R) // ch.LEVEL_R
                c.x, c.y = gx, gy
                path = ch.Game({})._path_to_shop(c)
                pts = [(gx, gy)] + path
                assert all(ch.seg_rect_dist(*a, *b, rc) >= r - 1 for rc in ch.ROCKS for a, b in zip(pts, pts[1:])), (gx, gy, path)
                sx, sy, sw, sh = ch.SHOPS[team]
                assert ch.stall_gap(*path[-1], ch.SHOPS[team]) <= r + ch.SHOP_REACH
                n += 1
    note(f"6  r {r}: path to the shop clears the rocks from all {n} start points")


# ---- Done means 7: range, hook speed, snack ----
def test_range_speed_and_snack():
    rng = ch.HOOK_RANGE
    flight = ch.D_TYP / ch.HOOK_SPEED
    assert abs(rng - (ch.RIVER_W + ch.BANK / 2)) <= 0.1 * (ch.RIVER_W + ch.BANK / 2)
    c = ch.Chonk("p", "P", 0, 0)
    c.level = ch.MAX_CHONK
    assert c.hook_range == rng  # no kill-level term
    # owner 2026-12-12: the base hook is half the old 3.6 x D_TYP (typical flight 0.28 s -> 0.56 s); upgrades speed it up
    assert 1.7 <= ch.HOOK_SPEED / ch.D_TYP <= 1.9 and 0.52 <= flight <= 0.60
    assert ch.HOOK_SPEED * (1 + ch.HOOK_SPEED_GAIN * ch.SHOP_MAX_LEVEL) >= 2 * ch.HOOK_SPEED
    assert ch.MID - ch.RIVER_L <= rng and ch.RIVER_R - ch.MID <= rng  # the snack lane, from both river edges
    assert ch.FAR_HOOK == pytest.approx(0.8 * rng)
    note(f"7  base range {rng} (river + bank/2 = {ch.RIVER_W + ch.BANK / 2:.0f}), hook speed {ch.HOOK_SPEED}, "
         f"D_TYP {ch.D_TYP}, ratio {ch.HOOK_SPEED / ch.D_TYP:.2f}, typical flight {flight:.3f} s, max flight "
         f"{rng / ch.HOOK_SPEED:.2f} s; snack lane {ch.MID - ch.RIVER_L:.0f} from each edge; FAR_HOOK {ch.FAR_HOOK:.0f}")


# ---- Done means 9: tables at import ----
def test_spawn_tables_time_and_memory():
    """C23: <= 300 ms on the Mac (2x slack, best of 3) and _SLOTS + _FALLBACK <= 15 MB."""
    best = 9.0
    for _ in range(3):
        t = time.perf_counter()
        ch.build_spawn_tables()
        best = min(best, time.perf_counter() - t)
    tracemalloc.start()
    ch._SLOTS.clear()
    ch._FALLBACK.clear()
    ch.build_spawn_tables()
    mem = tracemalloc.get_traced_memory()[0]
    tracemalloc.stop()
    note(f"9  spawn tables {best * 1000:.0f} ms, {mem / 1e6:.1f} MB")
    assert best <= 0.3 and mem <= 15e6


def test_zz_print_table():
    for line in TABLE:
        print(line)
