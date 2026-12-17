"""Shroom World levels against the game-designer's brief (docs/arcade/escape-games.md "Shroom World brief: linear
maps + race checkpoints", Done means 1-9). Owner: "Maps should be linear and checkpoints should be a point towards
progressing towards the end ... like the checkpoint on a racing game - it goes all the way across the road".

The structural checks (1-5) are done here from the map itself; the counted numbers (shares, legs, margins) come from
shroomgen.survey(), whose margin formula is pinned by hand-computed cases below."""
import math
import random
import statistics
from collections import deque

import pytest

from arcade.games import escape, levels, shroomgen
from arcade.tests.timing import best_of

LEVELS = list(zip(levels.SUGAR, [lv for *_, lv, _first in levels.SHROOM_LEVELS]))
IDS = [L["name"] for L in levels.SUGAR]


def _roads(L):
    """The route's road: every walkable tile but the shroom branches (test_shroom_branches.py checks those)."""
    side = {tuple(t) for b in L.get("branches", []) for t in b["tiles"]}
    return {(x, y) for y, row in enumerate(L["map"]) for x, ch in enumerate(row) if ch != "#"} - side


def _route_enemies(L):
    return [e for e in L["enemies"] if "branch" not in e]


def _bfs(roads, s, blocked=frozenset()):
    dist, q = {s: 0}, deque([s])
    while q:
        x, y = q.popleft()
        for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if n in roads and n not in dist and n not in blocked:
                dist[n] = dist[(x, y)] + 1
                q.append(n)
    return dist


def _find(L, ch):
    return [(x, y) for y, row in enumerate(L["map"]) for x, c in enumerate(row) if c == ch]


def _band_ids(L):
    """Route indices each band covers, in band order."""
    at = {tuple(t): i for i, t in enumerate(L["route"])}
    return [sorted(at[tuple(t)] for t in b if tuple(t) in at) for b in L["bands"]]


@pytest.fixture(scope="module")
def surveys():
    return {L["name"]: shroomgen.survey(L, lv) for L, lv in LEVELS}


@pytest.mark.parametrize("L,lv", LEVELS, ids=IDS)
def test_survey_finds_nothing_against_the_brief(L, lv, surveys):
    assert surveys[L["name"]]["fails"] == []


# 1. One road, one way through; no pockets or spurs; S and E at the road's two ends
@pytest.mark.parametrize("L,lv", LEVELS, ids=IDS)
def test_one_linear_road_from_start_to_exit(L, lv):
    roads, route = _roads(L), [tuple(t) for t in L["route"]]
    assert _find(L, "S") == [route[0]] and _find(L, "E") == [route[-1]]
    assert all(abs(a[0] - b[0]) + abs(a[1] - b[1]) == 1 for a, b in zip(route, route[1:]))
    assert len(set(route)) == len(route) and set(route) <= roads
    d_s, d_e = _bfs(roads, route[0]), _bfs(roads, route[-1])
    assert d_s[route[-1]] >= 0.95 * (len(route) - 1)  # no shortcut where two lanes touch
    on = set(route)
    for x, y in roads:  # every road tile within 1 tile of the route line: no pockets, no spur deeper than 1 tile
        assert any((x + dx, y + dy) in on for dx in (-1, 0, 1) for dy in (-1, 0, 1)), (x, y)
    assert d_e[route[0]] >= max(d_e.values()) - 1 and d_s[route[-1]] >= max(d_s.values()) - 1  # the two ends


# 2. Every band is a cut of S->E, spans the road's full width, is 2-3 deep, on a straight, road 2-3 wide there
@pytest.mark.parametrize("L,lv", LEVELS, ids=IDS)
def test_bands_go_all_the_way_across_the_road(L, lv):
    roads, route, m = _roads(L), [tuple(t) for t in L["route"]], L["map"]
    assert set(_find(L, "C")) == {tuple(t) for b in L["bands"] for t in b}
    for b, ids in zip(L["bands"], _band_ids(L)):
        band = {tuple(t) for t in b}
        assert route[-1] not in _bfs(roads, route[0], band)  # removing it cuts S from E: you can't go round it
        assert 2 <= len(ids) <= 3 and ids == list(range(ids[0], ids[-1] + 1))
        steps = {(route[i + 1][0] - route[i][0], route[i + 1][1] - route[i][1]) for i in range(ids[0] - 2, ids[-1] + 2)}
        assert len(steps) == 1  # a straight: no jog or turn in the band or 1 tile either side
        d = steps.pop()
        p = (0, 1) if d[0] else (1, 0)

        def across(t):
            k = 1
            for s in (1, -1):
                q = (t[0] + p[0] * s, t[1] + p[1] * s)
                while q in roads:
                    k, q = k + 1, (q[0] + p[0] * s, q[1] + p[1] * s)
            return k
        widths = {across(route[i]) for i in range(ids[0] - 1, ids[-1] + 2)}
        assert len(widths) == 1 and widths <= {2, 3}  # 2-3 wide, the same 1 tile either side: no bulge
        assert len(band) == len(ids) * widths.pop()
        for x, y in band:  # nothing walkable beside it across the road
            for s in (1, -1):
                assert m[y + p[1] * s][x + p[0] * s] in "C#"


# 3. No hazard reach within 1 tile of a band; none within 6 tiles after one or 2 before it along the route
@pytest.mark.parametrize("L,lv", LEVELS, ids=IDS)
def test_bands_are_safe_with_room_to_read_whats_next(L, lv):
    route = [tuple(t) for t in L["route"]]
    near = {(x + dx, y + dy) for b in L["bands"] for x, y in b for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
    for e in L["enemies"]:
        r = shroomgen.reach(e)
        assert not r & near, e
        hit = [i for i, t in enumerate(route) if t in r]
        for ids in _band_ids(L):
            assert all(i < ids[0] - shroomgen.BEFORE or i > ids[-1] + shroomgen.AFTER for i in hit), (e, ids)


def test_reach_shapes():
    # an archer's ring (0.7 + body 0.28) covers its tile and the 8 round it; a dragon's 1.4 + 0.28: 5x5 minus corners
    assert shroomgen.reach({"type": "boom", "c": [10, 10], "radius": 0.7}) == {(x, y) for x in (9, 10, 11) for y in (9, 10, 11)}
    assert len(shroomgen.reach({"type": "boom", "c": [10, 10], "radius": 1.4})) == 21
    # a mutant crossing a column: its path swept by 0.63 covers that column and the two beside it
    r = shroomgen.reach({"type": "patrol", "path": [[10, 5], [10, 9]]})
    assert {x for x, _ in r} == {9, 10, 11} and {y for _, y in r} == set(range(4, 11))
    assert len(shroomgen.reach({"type": "chase", "zone": [3, 3, 5, 9]})) == 5 * 9  # the zone plus a 1-tile ring


# 4. Bands crossed in order, 3-6 a level, 40-70 s apart; every shroom (all on branches) >= 6 tiles from any band
@pytest.mark.parametrize("L,lv", LEVELS, ids=IDS)
def test_bands_in_order_and_spaced_like_race_checkpoints(L, lv, surveys):
    ids = _band_ids(L)
    assert 3 <= len(ids) <= 6
    assert [i[0] for i in ids] == sorted(i[0] for i in ids)
    for leg in surveys[L["name"]]["legs"]:
        assert 40 <= leg["time"] <= 70
    assert _find(L, "o")
    for sx, sy in _find(L, "o"):
        assert all(max(abs(sx - x), abs(sy - y)) >= 6 for b in L["bands"] for x, y in b)


# 5. Hazard types per level; the new one first, alone, in leg 2 on a wide road; at least 3 of it
NEW = {1: "cross", 2: "volley", 3: "flail", 4: "haunt", 5: "dragon"}


@pytest.mark.parametrize("L,lv", LEVELS, ids=IDS)
def test_one_new_hazard_per_level(L, lv):
    kinds = [shroomgen.kind(e) for e in _route_enemies(L)]
    assert set(kinds) == set(list(NEW.values())[:lv])  # everything so far, nothing later
    assert kinds.count(NEW[lv]) >= 3
    route = [tuple(t) for t in L["route"]]
    ids = _band_ids(L)
    pos = []
    for e in _route_enemies(L):
        hit = [i for i, t in enumerate(route) if t in shroomgen.reach(e)]
        pos.append(((hit[0] + hit[-1]) // 2, shroomgen.kind(e)))
    pos.sort()
    leg2 = [k for p, k in pos if ids[0][-1] < p < ids[1][0]]
    assert leg2 and leg2[0] == NEW[lv]  # leg 2 opens with it, nothing before it in that leg
    assert all(k != NEW[lv] for p, k in pos if p < ids[0][0])  # never in leg 1
    hint = L["hint"].lower()
    assert {1: "mutant", 2: "archer", 3: "troll", 4: "necromancer", 5: "dragon"}[lv] in hint
    for other, word in {1: "mutant", 2: "archer", 3: "troll", 4: "necromancer", 5: "dragon"}.items():
        if other != lv:
            assert word not in hint  # the hint names only what's new


# 6. Path narrowing and hazard order
W1 = {1: (0.35, 0.50), 2: (0.45, 0.55), 3: (0.55, 0.65), 4: (0.60, 0.70), 5: (0.65, 0.75)}
W1_HAZ = {1: 0.0, 2: 0.0, 3: 0.40, 4: 0.55, 5: 1.0}
COUNT = {1: (18, 26), 2: (22, 30), 3: (26, 36), 4: (28, 40), 5: (30, 45)}


@pytest.mark.parametrize("L,lv", LEVELS, ids=IDS)
def test_road_narrows_and_hazards_follow_the_leg_plan(L, lv, surveys):
    st = surveys[L["name"]]
    assert W1[lv][0] <= st["w1_share"] <= W1[lv][1]
    assert st["w1_hazards"] <= W1_HAZ[lv]
    assert COUNT[lv][0] <= st["hazards"] <= COUNT[lv][1]
    counts, legs = st["leg_counts"], st["legs"]
    med = statistics.median(counts)
    assert counts[0] <= med  # warm-up
    assert any(counts[j] <= med / 2 and legs[j]["min_w"] >= 2 for j in range(len(legs) // 2, len(legs) - 1))
    assert legs[-1]["density"] == max(lg["density"] for lg in legs) and legs[-1]["w1"] == max(lg["w1"] for lg in legs)


# 7. Margins: per-level minimum, the median falls level to level, hard mode never impossible
def test_margin_formula_hand_computed_cases():
    # mutant: path 11 tiles at speed 0.6 (1.3125 tiles/s), road 2 wide
    v = 70 * 0.6 / 32
    e = {"type": "patrol", "path": [[0, 0], [0, 11]], "speed": 0.6}
    assert shroomgen.margin(e, 2) == pytest.approx(11 / v + 0.25 - 3.25 / v - 1.25 / 2.34375)
    assert shroomgen.margin(e, 2) == pytest.approx(5.62, abs=0.01)
    # archer: every 4.4 s, radius 0.7: 4.4 - 0.35 - (1.4 + 0.5625) / 2.34375
    assert shroomgen.margin({"type": "boom", "radius": 0.7, "every": 4.4}) == pytest.approx(3.2127, abs=1e-3)
    # flail: 1 arm, 2 balls, radius 1.8, speed 0.9: 2pi/1.44 - 1.25/(1.44*0.9) - 2.425/2.34375
    sp = {"type": "spin", "radius": 1.8, "arms": 1, "balls": 2, "speed": 0.9}
    assert shroomgen.margin(sp) == pytest.approx(2 * math.pi / 1.44 - 1.25 / 1.296 - 2.425 / 2.34375)
    # necromancer: zone 8 long at speed 0.8 (1.5 tiles/s): 8/1.5 - 8/2.34375
    assert shroomgen.margin({"type": "chase", "zone": [0, 0, 2, 7], "speed": 0.8}) == pytest.approx(1.9200, abs=1e-3)
    assert shroomgen.margin(e, 2, shroomgen.HARD) < shroomgen.margin(e, 2)  # hard: faster monsters, less margin


MIN_MARGIN = {1: 4.0, 2: 3.0, 3: 2.2, 4: 1.6, 5: 1.1}


def test_margins_shrink_level_by_level_and_hard_stays_possible(surveys):
    medians = []
    for L, lv in LEVELS:
        st = surveys[L["name"]]
        assert st["min_margin"] >= MIN_MARGIN[lv], L["name"]
        assert st["min_hard"] >= 0.5, L["name"]
        medians.append(st["median_margin"])
        for e in L["enemies"]:
            if e["type"] == "chase":  # slower than you even on hard (60 u/s at speed 1, you walk 75)
                assert 60 * e["speed"] * shroomgen.HARD <= shroomgen.WALK
    assert medians == sorted(medians, reverse=True) and len(set(medians)) == len(medians)


# 8. 3-7 minutes (aiming 3.5-6), >= 20 screens; generation <= 200 ms a level, once per session, never in a tick
@pytest.mark.parametrize("L,lv", LEVELS, ids=IDS)
def test_time_and_size(L, lv, surveys):
    st = surveys[L["name"]]
    assert 210 <= st["time"] <= 360
    assert len(L["map"][0]) * len(L["map"]) / (32 * 19.2) >= 20


def test_generation_is_fast_and_never_runs_in_a_tick(monkeypatch):
    for seed, name, hint, lv, first in levels.SHROOM_LEVELS:
        got, _ = shroomgen.generate(seed, name, hint, lv, first=first, tries=1)  # R2: its first try builds it
        took = best_of(lambda: shroomgen.generate(seed, name, hint, lv, first=first), 3) / 1000  # CPU time, best of 3
        assert took <= 0.4, (name, took)  # 200 ms on the Mac (about 30 ms today), 2x slack for CI
        assert got["map"] == next(L for L in levels.SUGAR if L["name"] == name)["map"]  # deterministic from its seed
        if first:  # `first` is where the offline search (from attempt 0) stopped
            with pytest.raises(RuntimeError):
                shroomgen.generate(seed, name, hint, lv, first=0, tries=first)
    from arcade.games import sugar

    def boom(*a, **k):
        raise AssertionError("shroomgen ran during play")
    monkeypatch.setattr(shroomgen, "generate", boom)
    monkeypatch.setattr(shroomgen, "build", boom)
    g = sugar.Game({"start_level": 3}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    for _ in range(60):
        g.step(1 / g.TICK)


# Feedback: crossing a band says "Checkpoint k/n", once per band, in order (step 10: crossing its far edge counts,
# touching it doesn't)
def test_crossing_a_band_toasts_checkpoint_k_of_n():
    from arcade.games import sugar
    g = sugar.Game({"start_level": 1}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    a, n = g.players["a"], len(g.L["bands"])

    def cross(band, back=False):
        b = g.bands[band - 1]
        a.x, a.y = b.at(b.far - 2, (b.lo + b.hi) / 2)
        a.kx, a.ky, a.ready = b.fx, b.fy, 0.0
        g.fx.clear()
        g._move(a, 1 / 30)  # over the far edge
        a.kx = a.ky = 0.0
        return [f for f in g.fx if f["k"] == "checkpoint"]
    b1 = g.bands[0]
    a.x, a.y = b1.at(b1.near + 40, (b1.lo + b1.hi) / 2)
    g.fx.clear()
    g._revives()
    assert [f for f in g.fx if f["k"] == "checkpoint"] == [] and g.band_at == 0  # standing on it: not yet
    got = cross(1)
    assert len(got) == 1 and got[0]["band"] == 1 and got[0]["of"] == n
    got = cross(2)
    assert got[0]["band"] == 2 and g.band_at == 2
    a.crossed = 0  # someone else crossing band 1 later: no toast, the team still respawns at band 2
    assert cross(1) == [] and g.band_at == 2
    assert g.checkpoint == tuple(g.bands[1].spawn[0])


# game-designer review of step 7: a necromancer never leaves its zone, so its reach stays zone + 0.63 tiles at runtime
CHASE_LEVELS = [(i, L) for i, L in enumerate(levels.SUGAR) if any(e["type"] == "chase" for e in L["enemies"])]


def test_the_chaser_levels_are_covered():
    assert len(CHASE_LEVELS) >= 2  # L4 and L5 have necromancers


@pytest.mark.parametrize("i,L", CHASE_LEVELS, ids=[L["name"] for _, L in CHASE_LEVELS])
def test_a_chaser_stays_inside_its_zone_for_120_s(i, L):
    from arcade.games import sugar
    T = escape.T
    g = sugar.Game({"start_level": i + 1}, random.Random(7))
    g.add_player("a", "A")
    g.begin()
    a = g.players["a"]
    chasers = [e for e in g.enemies if e["type"] == "chase"]
    worst, seen = 0.0, {id(e): set() for e in chasers}

    def run(seconds, check):
        nonlocal worst
        for _ in range(int(seconds * g.TICK)):
            for e in chasers:
                g._enemy_pos(e)
                c0, r0, c1, r1 = e["zone"]
                body = escape.ENEMY_R * e.get("size", 1.0)
                out = max(c0 * T - (e["x"] - body), (e["x"] + body) - (c1 + 1) * T,
                          r0 * T - (e["y"] - body), (e["y"] + body) - (r1 + 1) * T, 0)
                worst = max(worst, out)
                if check:
                    seen[id(e)].add((int(e["x"] // T), int(e["y"] // T)))

    run(120, True)  # the player held at the start: they only wander
    assert worst <= 1e-6, f"a body edge left its zone by {worst / T:.2f} tiles"
    assert all(len(s) >= 3 for s in seen.values())  # still roaming, not pinned to a wall of its zone
    for e in chasers:  # someone walks into each zone and stands at its far corner: the chase step stays inside too
        c0, r0, c1, r1 = e["zone"]
        a.x, a.y = (c1 + 1) * T - 1, (r1 + 1) * T - 1
        run(10, False)
    assert worst <= 1e-6, f"a body edge left its zone by {worst / T:.2f} tiles"
