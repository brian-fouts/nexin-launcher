"""Chonk Sticks bots spread over the fight strip (owner follow-up: bots clumped 3-4 together on the open banks). Each
chonk on a bank has its own lane of the strip's height (chonk.goal_lane), from W/H/RIVER_W; math plus goal draws, no
ticks."""
import itertools
import random
import statistics

import pytest

from arcade.games import chonk as ch


def five_v_five(seed=2):
    g = ch.Game({}, random.Random(seed))
    for _ in range(10):
        g.add_bot()
    g.begin()
    return g


@pytest.mark.parametrize("n", [1, 2, 3, 4, 5])
def test_lanes_are_disjoint_and_cover_the_strip(n):
    lanes = [ch.goal_lane(k, n) for k in range(n)]
    for (lo, hi), (lo2, _) in zip(lanes, lanes[1:]):
        assert lo < hi and lo2 - hi >= (ch.H - 2 * ch.GOAL_EDGE) / n * ch.GOAL_LANE_GAP - 1e-9
    assert lanes[0][0] >= ch.GOAL_EDGE and lanes[-1][1] <= ch.H - ch.GOAL_EDGE
    # the lanes span most of the height: first lane in the top quarter-ish, last in the bottom (n >= 2)
    if n >= 2:
        assert lanes[0][1] <= ch.H / 2 <= lanes[-1][0]


def test_bot_goals_on_a_team_are_spread_apart():
    g = five_v_five()
    for team in (0, 1):
        bots = [c for c in g.chonks.values() if c.team == team]
        assert len(bots) == 5
        goals = {c.pid: [g._bot_goal(c) for _ in range(60)] for c in bots}
        lo_x, hi_x = ch.strip(team)
        for pts in goals.values():
            assert all(lo_x <= x <= hi_x for x, _ in pts)  # still near the river
        # each bot's goals stay in its own band: no two bots' goal heights ever come within the lane gap
        gap = (ch.H - 2 * ch.GOAL_EDGE) / 5 * ch.GOAL_LANE_GAP
        for a, b in itertools.combinations(goals.values(), 2):
            assert min(abs(ya - yb) for (_, ya) in a for (_, yb) in b) >= gap - 1e-6
        means = sorted(statistics.mean(y for _, y in pts) for pts in goals.values())
        assert means[-1] - means[0] >= ch.H / 2  # the team covers the strip top to bottom
        assert min(b - a for a, b in zip(means, means[1:])) >= 60  # neighbours a chonk-6 radius+ apart on average


def test_goals_avoid_rocks_and_are_deterministic_per_bot_lane():
    g = five_v_five(seed=7)
    for c in g.chonks.values():
        team = [p for p, o in g.chonks.items() if o.team == c.team]
        lo, hi = ch.goal_lane(team.index(c.pid), len(team))
        assert all(lo <= g._bot_goal(c)[1] <= hi for _ in range(40))
    hits = 0  # 6 tries per goal: a goal inside a (grown) rock is rare
    c = next(iter(g.chonks.values()))
    for _ in range(500):
        x, y = g._bot_goal(c)
        hits += any(r[0] - c.r < x < r[0] + r[2] + c.r and r[1] - c.r < y < r[1] + r[3] + c.r for r in ch.ROCKS)
    assert hits <= 5
