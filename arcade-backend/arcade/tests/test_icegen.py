"""The generated Ice Shenanigans maps meet the owner's limits (3-5 minutes, 30-100 turns) and can be finished."""
import hashlib
import json
import time
from collections import deque

import pytest

from arcade.games import icegen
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
    assert len(ICE) == 6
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
ICE_MAPS_SHA256 = "55402729fc632ab0967fa8eda84db3934c4d14a4716340ae2d4f173a86aede9e"


@pytest.mark.parametrize("row", ICE_LEVELS, ids=[r[1] for r in ICE_LEVELS])
def test_each_ice_level_is_accepted_on_its_first_attempt_within_200ms(row):
    seed, name, hint, hard, first = row
    t0 = time.perf_counter()
    level, _ = icegen.generate(seed, name, hint, hard, first=first)
    ms = (time.perf_counter() - t0) * 1000
    assert ms <= 200, f"{name}: {ms:.0f} ms"  # one attempt is ~10-25 ms on the Mac: the limit itself has ~8x slack
    assert icegen.generate(seed, name, hint, hard, first=first, tries=1)[0] == level  # the recorded attempt passes
    if first:  # and no earlier attempt does: `first` is where the old search (from attempt 0) stopped
        with pytest.raises(RuntimeError):
            icegen.generate(seed, name, hint, hard, first=0, tries=first)


def test_ice_maps_unchanged_by_s6a():
    # everything but the texts (name, hint) is hashed: a map change has to be deliberate (update the hash)
    maps = [{k: v for k, v in L.items() if k not in ("name", "hint")} for L in ICE]
    assert hashlib.sha256(json.dumps(maps, sort_keys=True).encode()).hexdigest() == ICE_MAPS_SHA256


def test_generate_starts_at_first_and_gives_up_after_tries():
    assert icegen.generate(3, "a", "b", 0.2, first=35, tries=1)[0]["map"] == ICE[2]["map"]
    with pytest.raises(RuntimeError):
        icegen.generate(3, "a", "b", 0.2)  # the default 25 tries from attempt 0 stop short of attempt 35
