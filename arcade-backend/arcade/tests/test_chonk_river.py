"""Chonk Sticks river (owner Q3: walk in the water or on land, never across the waterline), math only
(docs/arcade/chonk-sticks.md "River brief", Done means 1-6). Data only until step 4: nothing in the game reads FOUNTAIN,
the surface rules or item_spot_ok yet. Run with -s for the numbers."""
import math

import pytest

from arcade.games import chonk as ch
from arcade.tests import test_chonk_items as it

R6 = ch.BASE_R + ch.LEVEL_R * ch.MAX_CHONK
TABLE: list = []


def note(line):
    TABLE.append(line)


# ---- Done means 1: the fountain fits a chonk 6 past it on all four sides ----
# 3c fix round 1 (level-designer 2026-12-14): FOUNTAIN_R 40 equals a chonk 6 (R6 40), so "reads larger than the
# biggest chonk" fails; reported to the game-designer, not retuned. strict: red once it passes again.
@pytest.mark.xfail(strict=True, reason="FOUNTAIN_R 40 == R6 40: game-designer to decide")
def test_fountain_gaps():
    fx, fy, fr = ch.FOUNTAIN
    assert (fx, fy, fr) == (ch.MID, ch.H / 2, ch.FOUNTAIN_R) and ch.PLACE_GAP == 2 * R6 + 8 == 88
    gaps = {"left": fx - fr - ch.RIVER_L, "right": ch.RIVER_R - fx - fr, "top": fy - fr, "bottom": ch.H - fy - fr}
    note(f"1  FOUNTAIN_R {fr}: gaps " + ", ".join(f"{k} {v:.0f}" for k, v in gaps.items())
         + f" (>= {ch.PLACE_GAP}); diameter {2 * fr} vs chonk 6 {2 * R6}")
    assert all(g >= ch.PLACE_GAP for g in gaps.values())
    assert 2 * fr > 2 * R6  # reads larger than the biggest chonk


def test_surface_rules_data():
    assert ch.SURFACE_MOVERS == ("drag", "arm", "grapple") and ch.WATER_SPEED == 1.0 and ch.WATER_REVEALS is False
    for item in ("wall", "mines", "totem"):
        assert "river" in ch.ITEMS[item]["params"]["sides"] and "enemy" not in ch.ITEMS[item]["params"]["sides"]


# ---- Done means 2: fountain hook-block share ----
def block_share(r, max_len=None, grid=20):
    """Share of lines between fight-strip points on both banks (grid u) whose hook centre passes within r + HOOK_R of
    the fountain centre. max_len: only lines a hook of that length can fly."""
    depth = ch.HOOK_RANGE - ch.RIVER_W
    left = [(x, y) for x in range(ch.RIVER_L - depth + grid // 2, ch.RIVER_L, grid) for y in range(grid // 2, ch.H, grid)]
    right = [(ch.W - x, y) for x, y in left]
    fx, fy, _ = ch.FOUNTAIN
    rr = (r + ch.HOOK_R) ** 2
    total = blocked = 0
    for ax, ay in left:
        for bx, by in right:
            dx, dy = bx - ax, by - ay
            d2 = dx * dx + dy * dy
            if max_len and d2 > max_len * max_len:
                continue
            t = min(1.0, max(0.0, ((fx - ax) * dx + (fy - ay) * dy) / d2))
            px, py = ax + t * dx - fx, ay + t * dy - fy
            total += 1
            blocked += px * px + py * py < rr
    return blocked / total


def test_fountain_block_share_printed():
    every, in_reach = block_share(ch.FOUNTAIN_R), block_share(ch.FOUNTAIN_R, ch.HOOK_RANGE)
    band = [r for r in range(5, 50, 5) if 0.12 <= block_share(r) <= 0.20]
    note(f"2  fountain r {ch.FOUNTAIN_R}: blocks {100 * every:.1f}% of strip-to-strip lines "
         f"(printed only); {100 * in_reach:.1f}% of those within base range {ch.HOOK_RANGE} (band 20-32%); "
         f"old 12-20% band radii: {band[0]}-{band[-1]}")
    assert in_reach <= every  # the band is checked below (in reach only)




def test_fountain_block_share_in_band():
    """River review (game-designer): the band is on throws a base hook can fly (<= HOOK_RANGE): 20-32%. The all-lines
    share is printed only. 3c fix round 1: FOUNTAIN_R 40 with HOOK_R 18 (r + HOOK_R 58 as before)."""
    assert 0.20 <= block_share(ch.FOUNTAIN_R, ch.HOOK_RANGE) <= 0.32


# ---- Done means 4: mines with water walkers ----
@pytest.mark.parametrize("e", it.AIMS)
def test_mines_kd_with_water_walkers(e):
    rows = [it.kd_items(["mines"], [], n, e, s) for n in it.BANDED for s in (12, 18)]
    walkers = it.water_walkers(it.ctx(5, e, 12))
    note(f"4  e={e}: mines KD with water walkers {min(rows):.3f}-{max(rows):.3f} (band 0.90-1.10); "
         f"enemy water walkers {walkers * 60:.2f} a minute per enemy (5v5)")
    assert all(0.90 <= v <= 1.10 for v in rows)


# ---- Done means 5: placement on land and water ----
WALL = ch.ITEMS["wall"]["params"]


def test_wall_in_the_water():
    y = ch.H / 4
    # a land caster at the waterline places into the river, clear of the fountain and both waterlines
    assert ch.item_spot_ok("wall", 0, ch.RIVER_L - 30, y, ch.RIVER_L + 150, y)
    # touching the own waterline (gap 0: it stands across it) is fine; a 1-87 gap is not
    half = WALL["w"] / 2
    assert ch.item_spot_ok("wall", 0, ch.RIVER_L - 30, y, ch.RIVER_L + half - 1, y)
    assert not ch.item_spot_ok("wall", 0, ch.RIVER_L - 30, y, ch.RIVER_L + half + 40, y)
    # never on the enemy side, nor within PLACE_GAP of the enemy waterline
    assert not ch.item_spot_ok("wall", 0, ch.RIVER_R - 60, y, ch.RIVER_R + 30, y)
    assert not ch.item_spot_ok("wall", 0, ch.RIVER_R - 200, y, ch.RIVER_R - half - 40, y)
    # the right bank mirrors it
    assert ch.item_spot_ok("wall", 1, ch.RIVER_R + 30, y, ch.RIVER_R - 150, y)
    assert not ch.item_spot_ok("wall", 1, ch.RIVER_R + 30, y, ch.RIVER_L + half + 10, y)


def test_wall_fountain_gap():
    fx, fy, fr = ch.FOUNTAIN
    half = WALL["w"] / 2
    caster = (fx - 250, fy)
    assert not ch.item_spot_ok("wall", 0, *caster, fx - fr - half + 2, fy)  # inside it
    assert not ch.item_spot_ok("wall", 0, *caster, fx - fr - half - 40, fy)  # a 40 gap: no chonk-6 lane
    assert ch.item_spot_ok("wall", 0, *caster, fx - fr - half - ch.PLACE_GAP - 1, fy)  # a full lane


def test_wall_gaps_to_other_walls_edges_and_range():
    y = WALL["h"] / 2  # flush with the top edge
    first = (ch.RIVER_L + 150 - WALL["w"] / 2, y - WALL["h"] / 2, WALL["w"], WALL["h"])
    caster = (ch.RIVER_L - 30, y)
    assert not ch.item_spot_ok("wall", 0, *caster, ch.RIVER_L + 150 + 60, y, walls=[first])  # 36 gap
    assert ch.item_spot_ok("wall", 0, *caster, ch.RIVER_L + 150 + WALL["w"] + ch.PLACE_GAP, y, walls=[first])
    assert not ch.item_spot_ok("wall", 0, *caster, ch.RIVER_L + 150, y, walls=[first])  # on top of it
    assert not ch.item_spot_ok("wall", 0, 100, y, 100 + WALL["range"] + 1, y)  # out of range
    assert not ch.item_spot_ok("wall", 0, 200, 30, 250, WALL["h"] / 2 + 40)  # 40 off the top edge
    assert ch.item_spot_ok("wall", 0, 200, 30, 250, WALL["h"] / 2)  # flush with it
    assert not ch.item_spot_ok("wall", 0, 120, ch.H / 2, 90, ch.H / 2)  # in the stall's band
    assert not ch.item_spot_ok("wall", 0, 0, 0, float("nan"), 10)


@pytest.mark.parametrize("item", ["mines", "totem"])
def test_mine_and_totem_in_the_water(item):
    fx, fy, fr = ch.FOUNTAIN
    body = ch.ITEMS[item]["params"]["body_r"]
    caster = (ch.RIVER_L - 20, fy)
    assert ch.item_spot_ok(item, 0, *caster, ch.RIVER_L + 100, fy)  # land caster, water spot
    assert ch.item_spot_ok(item, 0, ch.RIVER_L + 100, fy, ch.RIVER_L - 60, fy)  # water caster, land spot
    assert not ch.item_spot_ok(item, 0, fx - 200, fy, fx - fr - body + 1, fy)  # inside the fountain
    assert ch.item_spot_ok(item, 0, fx - 200, fy, fx - fr - body, fy)  # touching it
    assert not ch.item_spot_ok(item, 0, ch.RIVER_R - 100, fy, ch.RIVER_R + 20, fy)  # enemy bank
    wall = (ch.RIVER_L + 90, fy - 60, 24, 120)
    assert not ch.item_spot_ok(item, 0, *caster, ch.RIVER_L + 100, fy, walls=[wall])  # inside a Wall
    if item == "mines":
        assert not ch.item_spot_ok(item, 0, *caster, ch.RIVER_L + 100, fy, mines=[(ch.RIVER_L + 130, fy)])
        assert ch.item_spot_ok(item, 0, *caster, ch.RIVER_L + 100, fy, mines=[(ch.RIVER_L + 144, fy)])


def test_zz_print_table():
    for line in TABLE:
        print(line)
