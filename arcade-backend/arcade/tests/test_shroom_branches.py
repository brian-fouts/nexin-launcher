"""Shroom World shroom branches and no dead-end stubs (docs/arcade/escape-games.md "Shroom branches" B1-B10, Done means
1 and 10; plan docs/feedback-2026-12-13.md step 6; feedback f87a6e1c "Maze without dead-end side branches", 4839bf62
"Mushrooms sit on optional side paths"; tech SW12, SW13, SW16).

Every check runs on the shipped levels and on SEEDS more seeds per level (the graph test, SW12), measured here from the
map itself rather than through shroomgen.survey(), so the generator can't grade its own homework."""
import statistics
import time
from collections import deque

import pytest

from arcade.games import levels, shroomgen

SEEDS = range(100, 120)  # >= 20 per level (SW12)
COUNT = {1: 2, 2: 2, 3: 3, 4: 3, 5: 4}
NEW = {1: "cross", 2: "volley", 3: "flail", 4: "haunt", 5: "dragon"}
MIN_MARGIN = {1: 4.0, 2: 3.0, 3: 2.2, 4: 1.6, 5: 1.1}
CLEAR = {1: 3, 2: 3, 3: 2, 4: 2, 5: 1}
NB4 = ((1, 0), (-1, 0), (0, 1), (0, -1))


SURVEY = {}  # generate() hands back the survey it accepted the level on


def _gen():
    out, cpu = [], []
    for lv in range(1, 6):
        for seed in SEEDS:
            t0 = time.process_time()
            L, st = shroomgen.generate(seed, "sweep", "", lv)
            cpu.append(time.process_time() - t0)
            SURVEY[f"L{lv}-s{seed}"] = st
            out.append((f"L{lv}-s{seed}", L, lv))
    return out, cpu


SWEEP, SWEEP_CPU = _gen()
SHIPPED = [(L["name"], L, lv) for L, (*_, lv) in zip(levels.SUGAR, levels.SHROOM_LEVELS)]
ALL = SHIPPED + SWEEP
# one test case per shipped level and one per level's sweep of SEEDS maps (each loops over its maps)
GROUPS = [(k, [(k, L)], lv) for k, L, lv in SHIPPED] + \
    [(f"L{lv}-sweep", [(k, L) for k, L, v in SWEEP if v == lv], lv) for lv in range(1, 6)]
IDS = [k for k, _, _ in GROUPS]


def each(test):
    """Run test(k, L, lv) for every map in a group."""
    def run(name, maps, lv):
        for k, L in maps:
            test(k, L, lv)
    run.__name__, run.__doc__ = test.__name__, test.__doc__
    return pytest.mark.parametrize("name,maps,lv", GROUPS, ids=IDS)(run)


def _bfs(roads, s):
    dist, q = {s: 0}, deque([s])
    while q:
        x, y = q.popleft()
        for dx, dy in NB4:
            n = (x + dx, y + dy)
            if n in roads and n not in dist:
                dist[n] = dist[(x, y)] + 1
                q.append(n)
    return dist


class Geo:
    """A level's map read back: roads, route, bands (route spans), branch tiles."""

    def __init__(self, L):
        m = L["map"]
        self.m = m
        self.roads = {(x, y) for y, row in enumerate(m) for x, ch in enumerate(row) if ch != "#"}
        self.route = [tuple(t) for t in L["route"]]
        self.at = {t: i for i, t in enumerate(self.route)}
        self.brs = L["branches"]
        self.btiles = {tuple(t) for b in self.brs for t in b["tiles"]}
        self.rroads = self.roads - self.btiles
        self.band_tiles = [tuple(t) for b in L["bands"] for t in b]
        self.spans = []
        for b in L["bands"]:
            ids = sorted(self.at[tuple(t)] for t in b if tuple(t) in self.at)
            self.spans.append((ids[0], ids[-1]))
        self.on = set(self.route)

    def find(self, ch):
        return {(x, y) for y, row in enumerate(self.m) for x, c in enumerate(row) if c == ch}

    def deg(self, t):
        return sum((t[0] + dx, t[1] + dy) in self.roads for dx, dy in NB4)

    def step(self, i):
        a, b = self.route[i], self.route[i + 1]
        return b[0] - a[0], b[1] - a[1]

    def leg(self, i):
        return sum(bs < i for bs, _ in self.spans)

    def hits(self, e):
        return [i for i, t in enumerate(self.route) if t in shroomgen.reach(e)]


GEO = {k: Geo(L) for k, L, _ in ALL}


# ------------------------------------------------------------------------------------------------ Done means 1 (SW12, SW13)
@each
def test_graph_no_stubs_and_the_route_alone_joins_start_to_exit(k, L, lv):
    g = GEO[k]
    ends = {tuple(b["tiles"][-1]) for b in g.brs}
    S, E = g.find("S"), g.find("E")
    assert S == {g.route[0]} and E == {g.route[-1]}
    stubs = {t for t in g.roads if g.deg(t) <= 1} - S - E - ends
    assert not stubs, f"dead-end stubs at {sorted(stubs)[:5]}"
    for t in g.rroads:  # every other road tile is the route's cross-section (within 1 tile of the route line)
        assert any((t[0] + dx, t[1] + dy) in g.on for dx in (-1, 0, 1) for dy in (-1, 0, 1)), t
    d = _bfs(g.rroads, g.route[0])  # all branch tiles removed: S still reaches E, the long way
    assert d.get(g.route[-1], 0) >= 0.95 * (len(g.route) - 1)
    d_e = _bfs(g.rroads, g.route[-1])
    assert d_e[g.route[0]] >= max(d_e.values()) - 1 and d[g.route[-1]] >= max(d.values()) - 1


# ------------------------------------------------------------------------------------------------ B1-B9 (Done means 10)
@each
def test_b1_count_one_shroom_each_none_on_the_route(k, L, lv):
    g = GEO[k]
    assert len(g.brs) == COUNT[lv]
    assert g.find("o") == {tuple(b["tiles"][-1]) for b in g.brs}
    assert not g.find("o") & g.rroads


@each
def test_b2_b3_b4_a_straight_dead_end_turn_off_banked_by_void(k, L, lv):
    g = GEO[k]
    for b in g.brs:
        tiles, j, i = [tuple(t) for t in b["tiles"]], tuple(b["junction"]), b["i"]
        assert 4 <= len(tiles) <= 10  # B2
        s = (tiles[0][0] - j[0], tiles[0][1] - j[1])
        assert abs(s[0]) + abs(s[1]) == 1
        assert tiles == [(j[0] + s[0] * q, j[1] + s[1] * q) for q in range(1, len(tiles) + 1)]  # straight, width 1
        assert g.deg(tiles[-1]) == 1  # the dead end is the shroom
        assert j in g.rroads and max(abs(j[0] - g.route[i][0]), abs(j[1] - g.route[i][1])) <= 1
        d = g.step(i)  # B3: on a straight, no jog or turn within 2 tiles either side, at a right angle
        assert all(g.step(q) == d for q in range(i - 3, i + 3))
        assert s[0] * d[0] + s[1] * d[1] == 0
        assert j in g.rroads  # the route there is at least as wide as the branch (1 tile)
        mine = set(tiles)  # B4: nothing but its own junction's road within a tile of it
        near_j = {(g.route[q][0] + dx, g.route[q][1] + dy) for q in range(i - 1, i + 2)  # the cross-sections at
                  for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx * d[0] + dy * d[1] == 0}  # i-1..i+1
        near_j &= g.rroads
        for q, t in enumerate(tiles):
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    u = (t[0] + dx, t[1] + dy)
                    if u in g.roads and u not in mine:
                        assert q == 0 and u in near_j, (b["junction"], u)


@each
def test_b5_never_near_a_band_and_no_teleport_back(k, L, lv):
    g = GEO[k]
    for b in g.brs:
        for x, y in b["tiles"]:
            assert all(max(abs(x - bx), abs(y - by)) >= 6 for bx, by in g.band_tiles)
        assert all(b["i"] <= bs - 6 or b["i"] >= be + 6 for bs, be in g.spans)
    # SW16: no teleporters in Shroom maps today; one added later must never send you to an earlier leg
    assert not g.find("T") and not L.get("teleports")
    for a, z in L.get("teleports", []):
        assert g.leg(g.at[tuple(z)]) >= g.leg(g.at[tuple(a)])


@each
def test_b6_one_per_leg_never_in_leg_2(k, L, lv):
    g = GEO[k]
    legs = [g.leg(b["i"]) for b in g.brs]
    assert len(set(legs)) == len(legs) and 1 not in legs
    assert [b["i"] for b in g.brs] == sorted(b["i"] for b in g.brs)
    if lv == 1:
        assert legs[0] == 0  # L1's first in leg 1 (warm-up), so the side-path tip lands early


@each
def test_b7_b8_one_known_fair_hazard_off_the_route(k, L, lv):
    g = GEO[k]
    route_hz = [(max(g.hits(e)), shroomgen.kind(e)) for e in L["enemies"] if "branch" not in e]
    band_near = {(x + dx, y + dy) for x, y in g.band_tiles for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    for n, b in enumerate(g.brs):
        hs = [e for e in L["enemies"] if e.get("branch") == n]
        assert len(hs) <= 1 and (hs == [] or L["enemies"].index(hs[0]) == b["hazard"])
        if lv == 1 and n == 0:
            assert not hs  # L1's first branch is free
        if not hs:
            continue
        e, kd = hs[0], shroomgen.kind(hs[0])
        before = [kk for last, kk in route_hz if last < b["i"]]
        assert kd in before  # already met on the route before the junction
        if lv > 1 and kd == NEW[lv]:
            assert before.count(kd) >= 3
        r = shroomgen.reach(e)
        assert not r & g.rroads and not r & band_near  # its reach: branch tiles and void only
        assert not any(r & shroomgen.reach(o) for o in L["enemies"] if o is not e)  # no body ever meets another
        idx = [q + 1 for q, t in enumerate(b["tiles"]) if tuple(t) in r]
        assert idx and idx[0] >= CLEAR[lv] + 1  # `clear` free tiles after the junction first
        assert shroomgen.margin(e, 1) >= MIN_MARGIN[lv]  # B8
        assert shroomgen.margin(e, 1, shroomgen.HARD) >= 0.5


@each
def test_b9_branches_cost_at_most_25_s(k, L, lv):
    g = GEO[k]
    total = 0.0
    for n, b in enumerate(g.brs):
        hs = [e for e in L["enemies"] if e.get("branch") == n]
        e = hs[0] if hs else None
        x = 2 * len(b["tiles"]) / shroomgen.TPS + 2 * shroomgen.TURN_COST
        if e:
            x += shroomgen.READ + 2 * shroomgen.wait(e, 1)
        assert x == pytest.approx(shroomgen.extra(len(b["tiles"]), e))
        total += x
    assert total <= 25.0
    st = SURVEY[k] if k in SURVEY else shroomgen.survey(L, lv)
    assert st["fails"] == [] and st["time"] + total <= 420


# ------------------------------------------------------------------------------------------------ B10
def test_b10_generation_stays_fast_over_the_sweep():
    assert len(SWEEP) == 5 * len(SEEDS) and len(SEEDS) >= 20
    assert statistics.mean(SWEEP_CPU) <= 0.2, statistics.mean(SWEEP_CPU)  # CPU s per level (shipped: test_shroom_levels)


def test_later_levels_put_a_hazard_on_most_branches():
    """Owner/brief: on later levels a branch costs one fair, known hazard (at most 1; a few may fit none)."""
    for lv in range(2, 6):
        brs = [b for _, L, v in ALL if v == lv for b in L["branches"]]
        assert sum(b["hazard"] is not None for b in brs) >= 0.75 * len(brs), lv


def test_the_level_sends_its_junctions_for_the_side_path_tip():
    """escape.py static_level `br`: the junction tiles; the L1 hint-row tip "a side path: a shroom" fires near one."""
    import random

    from arcade.games import sugar
    g = sugar.Game({"start_level": 1}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    assert g.static_level()["br"] == [b["junction"] for b in levels.SUGAR[0]["branches"]]
    assert levels.SUGAR[0]["branches"][0]["i"] < levels.SUGAR[0]["branches"][1]["i"]
