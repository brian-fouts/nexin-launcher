"""The generated Ice Shenanigans maps meet the owner's limits (3-5 minutes, 30-100 turns) and can be finished."""
from collections import deque

import pytest

from arcade.games import icegen
from arcade.games.levels import ICE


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
    level, st = icegen.generate(seed, "x", "y", hard=(seed % 5) / 5)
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
