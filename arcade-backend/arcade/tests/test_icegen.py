"""The generated Ice Shenanigans maps meet the owner's limits (3-5 minutes, 30-100 turns) and can be finished."""
import hashlib
import json
import time
from collections import deque

import pytest

from arcade.games import escape, icegen
from arcade.games.levels import ICE, ICE_LEVELS


def _reachable(level):
    m = level["map"]
    tp = {tuple(a): tuple(b) for a, b in level.get("teleports", [])}
    start = next((c, r) for r, row in enumerate(m) for c, ch in enumerate(row) if ch == "S")
    seen, q = {start}, deque([start])
    while q:
        c, r = q.popleft()
        nxt = [(c + 1, r), (c - 1, r), (c, r + 1), (c, r - 1)] + ([tp[(c, r)]] if (c, r) in tp else [])
        for n in nxt:
            if n not in seen and 0 <= n[1] < len(m) and 0 <= n[0] < len(m[n[1]]) and m[n[1]][n[0]] != "#":
                seen.add(n)
                q.append(n)
    return seen


@pytest.mark.parametrize("seed", range(1, 21))
def test_generated_levels_meet_the_owners_limits(seed):
    level, st = icegen.generate(seed, "x", "y", hard=(seed % 5) / 5, tries=400)  # some seeds need > 25 attempts
    assert icegen.MIN_TIME <= st["time"] <= icegen.MAX_TIME
    assert icegen.MIN_TURNS <= st["turns"] <= icegen.MAX_TURNS
    m = level["map"]
    ex = next((c, r) for r, row in enumerate(m) for c, ch in enumerate(row) if ch == "E")
    assert ex in _reachable(level)  # start to exit, through the teleporters
    for (fc, fr), _ in level["teleports"]:
        assert m[fr][fc] == "T"
    assert sum(row.count("M") for row in m) >= 2  # milestones along the way
    assert any(ch in row for row in m for ch in "bgj")  # some walking paths
    assert 1 <= len(level["ripples"]) <= 4
    for rp in level["ripples"]:  # epicenters on the ice
        assert m[int(rp["z"])][int(rp["x"])] in ".fmu" and rp["amp"] > 0 and rp["freq"] > 0


def test_same_seed_same_map():
    assert icegen.generate(5, "a", "b")[0]["map"] == icegen.generate(5, "a", "b")[0]["map"]


def test_every_ice_maze_is_about_twenty_screens():
    # owner: these aren't single-screen mazes; each takes up ~20 screens and the camera scrolls across it
    assert len(ICE) == 9
    for L in ICE:
        w, h = len(L["map"][0]), len(L["map"])
        assert w * h / (icegen.SCREEN_TILES[0] * icegen.SCREEN_TILES[1]) >= icegen.MIN_SCREENS, L["name"]
        assert w > 100 and h > 60 and L["teleports"]


@pytest.mark.parametrize("L", ICE, ids=[L["name"] for L in ICE])
def test_almost_all_ice_with_a_few_breaks(L):
    # owner: "ice shenanigans is almost entirely ice with a few breaks" (docs/arcade/ice-shenanigans.md "Audit"): the
    # shortest route S -> E (teleporters as edges) is at most 15% ground and has at least 2 walking breaks
    share, breaks = icegen.ground_survey(L)
    assert share <= 0.15 and breaks >= 2, (L["name"], round(share, 3), breaks)


def test_ground_survey_by_hand():
    level = {"map": ["##########", "#S..__..E#", "##########"]}
    assert icegen.route_tiles(level)[0] == (1, 1) and len(icegen.route_tiles(level)) == 8
    share, breaks = icegen.ground_survey(level)
    assert share == pytest.approx(4 / 8) and breaks == 1  # S and E pads don't count as breaks


# Tech S6a: the shipped levels are built at import, so each must be quick. levels.py records the attempt each seed is
# accepted on (`first`), so each level takes exactly one attempt and the maps are the ones shipped before S6a.
# Plan 2026-12-11 step 4: Bunny Slope (L1) is a new GENTLE map (its own pin below, unchanged since). Plan 2026-12-17 step
# 15: 9 levels, L2-L9 new maps from the per-level knobs (step 16 picked the final seeds).
ICE_MAPS_SHA256 = "3437773e7ed77ab050e267c9afc45a3d761a00c473c266f65048103bcfb8a888"
ICE_L1_SHA256 = "639dbfe745442e522e10feff1735983cdcb24a2fc85ea95722c28a61253d3bd2"  # Bunny Slope, unchanged since 2026-12-11


@pytest.mark.parametrize("row", ICE_LEVELS, ids=[r[1] for r in ICE_LEVELS])
def test_each_ice_level_is_accepted_on_its_first_attempt_within_200ms(row):
    seed, name, hint, hard, first, kn = row
    t0 = time.perf_counter()
    level, _ = icegen.generate(seed, name, hint, hard, first=first, knobs=kn)
    ms = (time.perf_counter() - t0) * 1000
    # one attempt is ~10-25 ms on the Mac: budget 200 ms, CI ceiling 2x (CTO rule I2b) for the shared Docker queue
    if ms > 200:
        print(f"\nWARNING: {name}: {ms:.0f} ms is over its 200 ms budget")
    assert ms <= 400, f"{name}: {ms:.0f} ms"
    assert icegen.generate(seed, name, hint, hard, first=first, tries=1, knobs=kn)[0] == level  # the recorded attempt
    if first:  # and no earlier attempt does: `first` is where the search (from attempt 0) stopped
        with pytest.raises(RuntimeError):
            icegen.generate(seed, name, hint, hard, first=0, tries=first, knobs=kn)


def test_ice_maps_unchanged_by_s6a():
    # everything but the texts (name, hint) is hashed: a map change has to be deliberate (update the hash)
    maps = [{k: v for k, v in L.items() if k not in ("name", "hint")} for L in ICE]
    assert hashlib.sha256(json.dumps(maps, sort_keys=True).encode()).hexdigest() == ICE_MAPS_SHA256
    assert hashlib.sha256(json.dumps(maps[:1], sort_keys=True).encode()).hexdigest() == ICE_L1_SHA256


def test_generate_starts_at_first_and_gives_up_after_tries():
    seed, name, hint, hard, first, kn = next(r for r in ICE_LEVELS if r[4] > 25)
    level = next(L for L in ICE if L["name"] == name)
    assert icegen.generate(seed, "a", "b", hard, first=first, tries=1, knobs=kn)[0]["map"] == level["map"]
    with pytest.raises(RuntimeError):
        icegen.generate(seed, "a", "b", hard, knobs=kn)  # the default 25 tries from attempt 0 stop short of `first`


# ---------------------------------------------------------------------------------------------------------------------
# Plan 2026-12-11 step 4 (docs/arcade/ice-shenanigans.md "Brief: step 1"): Bunny Slope is gentle. Owner: "level 1 needs
# to be significantly easier.. wider lanes, fewer obstacles, NO SPECIAL ICE!!! monsters should patrol slower on a much
# bigger range so its easier to get the timing right".
L1 = ICE[0]
LANE = 5


def _open(m, c, r):
    return 0 <= r < len(m) and 0 <= c < len(m[r]) and m[r][c] != "#"


def _l1_stats():
    seed, name, hint, hard, first, kn = ICE_LEVELS[0]
    return icegen.generate(seed, name, hint, hard, first=first, tries=1, knobs=kn)[1]


def test_level_one_is_plain_ice_without_ripples_or_skates():
    tiles = {ch for row in L1["map"] for ch in row}
    assert not tiles & set("fmuK") and "." in tiles
    assert L1["ripples"] == []
    assert ICE_LEVELS[0][5] is icegen.GENTLE and icegen.GENTLE["cs"] == LANE + 1  # 5-tile lanes, 1-tile banks


def _in_open_square(m, c, r, n):
    return any(all(_open(m, x, y) for x in range(c0, c0 + n) for y in range(r0, r0 + n))
               for c0 in range(c - n + 1, c + 1) for r0 in range(r - n + 1, r + 1))


def test_level_one_lanes_are_five_tiles_wide():
    # every open tile lies in a fully open 5x5 square (a lane at least 5 tiles wide everywhere); L9's 3-tile lanes don't
    m = L1["map"]
    assert all(_in_open_square(m, c, r, LANE) for r, row in enumerate(m) for c, ch in enumerate(row) if ch != "#")
    m2 = ICE[-1]["map"]
    assert not all(_in_open_square(m2, c, r, LANE) for r, row in enumerate(m2) for c, ch in enumerate(row) if ch != "#")


def test_level_one_has_three_to_five_slow_wolves_pacing_across_the_whole_lane():
    m, es = L1["map"], L1["enemies"]
    assert 3 <= len(es) <= 5 and {e["type"] for e in es} == {"patrol"} and {e["what"] for e in es} == {"an arctic wolf"}
    for e in es:
        assert 0.5 <= e["speed"] <= 0.6
        (ac, ar), (bc, br) = e["path"]
        assert abs(bc - ac) + abs(br - ar) == LANE - 1 and (ac == bc or ar == br)  # 4 tiles = 128 u across the lane
        dc, dr = (bc > ac) - (bc < ac), (br > ar) - (br < ar)
        line = [(ac + dc * k, ar + dr * k) for k in range(LANE)]
        assert all(m[r][c] == "." for c, r in line)  # on plain ice, wall to wall: the snow is right past both ends
        assert not _open(m, ac - dc, ar - dr) and not _open(m, bc + dc, br + dr)
        # >= 12 tiles of straight lane lead up to the line on one side
        assert any(all(_open(m, c + s * k * dr, r + s * k * dc) for c, r in line for k in range(1, 13)) for s in (1, -1))
    cells = _l1_stats()["wolf_cells"]
    assert cells[0] >= 8 and all(b - a >= 10 for a, b in zip(cells, cells[1:]))  # none in the first 8; 10 cells apart


def _window(e, mult):
    """The brief's safe window (box approximation) at the wolf's worst lateral line, seconds."""
    (ac, ar), (bc, br) = e["path"]
    span, v, hit = (abs(bc - ac) + abs(br - ar)) * escape.T, 70 * e["speed"] * mult, escape.R + escape.ENEMY_R
    return (span - 2 * hit) / v + escape.TURN_PAUSE - 2 * hit / escape.ICE_SPEED


def test_every_level_one_wolf_leaves_a_safe_window_of_at_least_one_and_a_half_seconds_on_hard():
    for e in L1["enemies"]:
        assert _window(e, 1.25) >= 1.5, e
    old = {"type": "patrol", "path": [[0, 0], [2, 0]], "speed": 1.15}  # today's fastest L1 wolf (brief table)
    assert _window(old, 1.0) == pytest.approx(0.36, abs=0.01)
    assert _window({**old, "path": [[0, 0], [4, 0]], "speed": 0.6}, 1.25) == pytest.approx(1.74, abs=0.01)


def test_level_one_owner_limits_and_size():
    st = _l1_stats()
    assert 180 <= st["time"] <= 220 and 30 <= st["turns"] <= 45 and st["screens"] >= icegen.MIN_SCREENS
    share, breaks = icegen.ground_survey(L1)
    assert share <= icegen.MAX_GROUND_SHARE and breaks >= icegen.MIN_BREAKS
    assert sum(row.count("M") for row in L1["map"]) >= 2 and L1["teleports"]
    # tech I7: wider lanes don't make L1 the heaviest map
    size = lambda L: len(L["map"]) * len(L["map"][0])
    banks = lambda L: sum(row.count("#") for row in L["map"])
    assert size(L1) <= max(size(L) for L in ICE[1:]) and banks(L1) <= max(banks(L) for L in ICE[1:])


def test_skates_move_to_level_two_and_hints_name_only_their_level():
    assert any("K" in row for row in ICE[1]["map"]) and all(any("K" in row for row in L["map"]) for L in ICE[1:])
    assert "skates" not in L1["hint"].lower() and "MIRROR" not in L1["hint"] and "wolves" in L1["hint"].lower()
    assert "skates" in ICE[1]["hint"]


def test_gentle_attempts_keep_their_rules():
    # any accepted GENTLE attempt (not just the shipped one) is plain ice with 3-5 slow wolves only
    for seed in (1, 2, 4):
        k, level, st = icegen.search(seed, "x", "", 0.0, icegen.GENTLE, tries=200)
        assert not {ch for row in level["map"] for ch in row} & set("fmuK") and level["ripples"] == []
        assert 3 <= len(level["enemies"]) <= 5 and all(e["type"] == "patrol" and 0.5 <= e["speed"] <= 0.6
                                                         for e in level["enemies"])
        assert 180 <= st["time"] <= 220 and 30 <= st["turns"] <= 45


def test_all_ice_levels_build_in_under_a_second():
    t0 = time.perf_counter()  # tech I8: they are built at import
    for seed, name, hint, hard, first, kn in ICE_LEVELS:
        icegen.generate(seed, name, hint, hard, first=first, tries=1, knobs=kn)
    took_s = time.perf_counter() - t0
    if took_s > 1.0:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: ice levels import build s {took_s} over its 1.0 budget (cto I2b)")
    assert took_s < 2.0
