"""Shroom World's one risky shroom branch and no dead-end stubs (docs/arcade/escape-games.md "Shroom branch brief v2"
S1-S7 with B3-B5 of the "Shroom branches" brief, Done means 9-11; plan docs/feedback-2026-12-17.md step 15; feedback
c6a3f48d "it should be risky ... harder than the main path ... take about a minute off of the main path ... somewhere
between the middle and the end", e3f64fa9 "precisely 1 shroom per level"; f87a6e1c no dead-end stubs; tech R2, SW12-16).

Every check runs on the shipped levels and on SEEDS more seeds per level (SW12), measured here from the map itself
rather than through shroomgen.survey() where it can, so the generator can't grade its own homework. Run with -s to print
the step-17 review table (Done means 10)."""
import statistics
import time
from collections import deque

import pytest

from arcade.games import levels, shroomgen

SEEDS = range(100, 120)  # >= 20 per level (SW12)
COUNT = {1: 1, 2: 1, 3: 1, 4: 1, 5: 1}  # S1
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
SHIPPED = [(L["name"], L, lv) for L, (*_, lv, _first) in zip(levels.SUGAR, levels.SHROOM_LEVELS)]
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


# ------------------------------------------------------------------------------------------------ S1-S5, B3-B5 (Done means 9-10)
@each
def test_s1_one_branch_one_shroom_none_on_the_route(k, L, lv):
    g = GEO[k]
    assert len(g.brs) == COUNT[lv] == 1
    assert g.find("o") == {tuple(b["tiles"][-1]) for b in g.brs}
    assert not g.find("o") & g.rroads


@each
def test_s2_the_junction_is_between_the_middle_and_the_end(k, L, lv):
    g = GEO[k]
    for b in g.brs:
        row = SURVEY[k]["branches"][0] if k in SURVEY else shroomgen.survey(L, lv)["branches"][0]
        assert 0.5 <= row["at"] <= 0.9  # route time from S, as a share of the level's (S5's estimate)
        assert 0.4 <= b["i"] / len(g.route) <= 0.95  # and roughly so in plain route tiles too


def _stretches(j, tiles):
    runs, r, prev = [], 0, None
    for a, t in zip([j] + tiles, tiles):
        d = (t[0] - a[0], t[1] - a[1])
        if d == prev:
            r += 1
        else:
            if r:
                runs.append(r)
            r, prev = 1, d
    return runs + [r]


@each
def test_s3_a_35_to_55_tile_one_wide_dead_end_that_shows_each_turn(k, L, lv):
    g = GEO[k]
    for b in g.brs:
        tiles, j = [tuple(t) for t in b["tiles"]], tuple(b["junction"])
        assert 35 <= len(tiles) <= 55
        assert len(set(tiles)) == len(tiles)
        assert all(abs(a[0] - c[0]) + abs(a[1] - c[1]) == 1 for a, c in zip([j] + tiles, tiles))  # one path
        at = {t: q for q, t in enumerate(tiles)}
        for q, t in enumerate(tiles):  # width 1: a tile only touches its neighbours along the path (corners too)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    u = (t[0] + dx, t[1] + dy)
                    assert u not in at or abs(at[u] - q) <= 2, (b["junction"], t, u)
        assert g.deg(tiles[-1]) == 1  # the dead end is the shroom
        runs = _stretches(j, tiles)
        assert runs[0] >= 3 and max(runs) <= 9  # a clear turn-off; each stretch shows the next turn or the shroom
        sw, sh = shroomgen.SCREEN_TILES  # the first 6 tiles on the screen centred on the junction
        assert all(abs(x - j[0]) <= sw / 2 and abs(y - j[1]) <= sh / 2 for x, y in tiles[:6])


@each
def test_b3_b4_a_clear_turn_off_banked_by_void(k, L, lv):
    g = GEO[k]
    for b in g.brs:
        tiles, j, i = [tuple(t) for t in b["tiles"]], tuple(b["junction"]), b["i"]
        s = (tiles[0][0] - j[0], tiles[0][1] - j[1])
        assert j in g.rroads and max(abs(j[0] - g.route[i][0]), abs(j[1] - g.route[i][1])) <= 1
        d = g.step(i)  # B3: on a straight, no jog or turn within 2 tiles either side, at a right angle
        assert all(g.step(q) == d for q in range(i - 3, i + 3))
        assert s[0] * d[0] + s[1] * d[1] == 0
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
def test_s4_harder_than_the_road(k, L, lv):
    g = GEO[k]
    route_e = [e for e in L["enemies"] if "branch" not in e]
    route_hz = [(g.hits(e), shroomgen.kind(e)) for e in route_e]
    band_near = {(x + dx, y + dy) for x, y in g.band_tiles for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    for n, b in enumerate(g.brs):
        tiles = [tuple(t) for t in b["tiles"]]
        at = {t: q + 1 for q, t in enumerate(tiles)}
        hs = [e for e in L["enemies"] if e.get("branch") == n]
        assert sorted(L["enemies"].index(e) for e in hs) == sorted(b["hazards"])
        assert 2 <= len(hs) <= 4
        i = b["i"]  # hazards per tile >= 1.5 x the route's over the 20 route tiles either side of the junction
        near = sum(1 for hit, _ in route_hz if hit and hit[0] <= i + 20 and hit[-1] >= i - 20)
        assert len(hs) / len(tiles) >= 1.5 * near / 41 - 1e-9
        before = [kd for hit, kd in route_hz if hit and max(hit) < i]
        last = 0
        for e in sorted(hs, key=lambda e: min(at.get(u, 99) for u in shroomgen.reach(e))):
            kd = shroomgen.kind(e)
            assert kd in before and kd != "haunt"  # met on the route before the junction
            if lv > 1 and kd == NEW[lv]:
                assert before.count(kd) >= 3
            r = shroomgen.reach(e)
            assert not r & g.rroads and not r & band_near  # its reach: branch tiles and void only
            assert not any(r & shroomgen.reach(o) for o in L["enemies"] if o is not e)  # no body ever meets another
            idx = sorted(at[u] for u in r if u in at)
            assert idx and idx[-1] - idx[0] + 1 == len(idx)  # it crosses the branch once
            assert idx[0] > last + CLEAR[lv] and idx[-1] < len(tiles)  # free tiles first; never on the shroom
            last = idx[-1]
            assert shroomgen.margin(e, 1, shroomgen.HARD) >= 0.5
        low = min(shroomgen.margin(e, 1) for e in hs)
        assert 0.75 * MIN_MARGIN[lv] - 1e-9 <= low <= MIN_MARGIN[lv] + 1e-9  # 0.75-1.0x the route minimum


@each
def test_s5_the_detour_costs_about_a_minute(k, L, lv):
    g = GEO[k]
    for n, b in enumerate(g.brs):
        hs = [e for e in L["enemies"] if e.get("branch") == n]
        x = 2 * len(b["tiles"]) / shroomgen.TPS + 2 * shroomgen.TURN_COST
        x += sum(shroomgen.READ + 2 * shroomgen.wait(e, 1) for e in hs)
        assert x == pytest.approx(shroomgen.extra(len(b["tiles"]), hs))
        assert 50 <= x <= 70
        st = SURVEY[k] if k in SURVEY else shroomgen.survey(L, lv)
        assert st["fails"] == [] and st["time"] + x <= 420


# ------------------------------------------------------------------------------------------------ S7, R2 (Done means 11)
def test_s7_level_one_hint_and_every_level_builds_on_its_first_try():
    assert levels.SHROOM_LEVELS[0][2] == (
        "Stay on the road. Mutants cross it: wait for your window. Bands across the road are checkpoints: safe, no way "
        "back, and crossing one brings fallen friends back. Past the middle, a risky side path hides this level's one "
        "shroom: 1-6 eats it (+10).")
    for seed, name, hint, lv, first in levels.SHROOM_LEVELS:
        L, st = shroomgen.generate(seed, name, hint, lv, first=first, tries=1)
        assert st["fails"] == [] and L == next(x for x in levels.SUGAR if x["name"] == name)


def test_sweep_generation_stays_fast():
    assert len(SWEEP) == 5 * len(SEEDS) and len(SEEDS) >= 20
    mean_s = statistics.mean(SWEEP_CPU)  # CPU s per level (shipped: test_shroom_levels)
    if mean_s > 0.2:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: shroom sweep CPU s a level {mean_s} over its 0.2 budget (cto I2b)")
    assert mean_s <= 0.4


def test_margin_solvers_hit_their_target():
    """The branch hazards are tuned from the margin formula (math, not simulation): each solver lands on its target."""
    cfg = shroomgen.LEVELS[5]
    for kd in ("cross", "volley", "flail", "dragon"):
        for target in (0.9, 1.5, 3.0):
            es = shroomgen._branch_hazard(kd, (50, 50), (1, 0), cfg, target)
            assert es, (kd, target)
            assert shroomgen.margin(es[0], 1) == pytest.approx(target, abs=0.06), (kd, target)


def test_review_table(capsys):
    """Done means 10, printed for the step-17 review (pytest -s)."""
    rows = []
    for name, L, lv in SHIPPED:
        st = shroomgen.survey(L, lv)
        b = st["branches"][0]
        rows.append(f"L{lv} {name:18} at {b['at']:.0%} len {b['length']} w 1 hazards {len(b['hazards'])} "
                    f"{','.join(b['hazards'])} density {b['density']:.3f} (route {b['route_density']:.3f}) "
                    f"min margin {b['margin']} (x{b['margin'] / MIN_MARGIN[lv]:.2f}) hard {b['hard']} extra "
                    f"{b['extra']:.1f} s route {st['time']:.0f} + extra {st['time'] + b['extra']:.0f} s "
                    f"view {b['view']} stretches {b['stretches']}")
    with capsys.disabled():
        print("\nShroom branches (brief v2 S1-S5):\n" + "\n".join(rows))
    assert len(rows) == 5


def test_the_level_sends_its_junction_for_the_side_path_tip():
    """escape.py static_level `br`: the junction tile; the L1 hint-row tip "a side path: a shroom" fires near it."""
    import random

    from arcade.games import sugar
    g = sugar.Game({"start_level": 1}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    assert g.static_level()["br"] == [b["junction"] for b in levels.SUGAR[0]["branches"]]
