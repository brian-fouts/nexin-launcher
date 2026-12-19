"""Polar Pickup levels against the game-designer's brief (docs/arcade/polar-pickup.md "Design brief: no penguins, half
land", Done means 1-14). Owner: "there is no penguin ... polar pickup is about half land-based mazing".

The measures (path, ground share, estimated time, launch tolerance, seal margin) live in polarmath.py; the formulas are
pinned by hand-computed cases here. No simulation: only single interactions of the engine (owner rule)."""
import math
import pathlib
import random
import time

import pytest

from arcade.games import escape, levels, polar, polarmaps
from arcade.games import polarmath as pm

POLAR = levels.POLAR
IDS = [L["name"] for L in POLAR]
BACKEND = pathlib.Path(__file__).resolve().parents[2]  # arcade-backend (/app in the test container)
FRONTEND = BACKEND.parent / "arcade-frontend/src"  # absent in the container: vitest checks it there too
LVL = list(enumerate(POLAR, start=1))


@pytest.fixture(scope="module")
def paths():
    return {L["name"]: pm.path(L) for L in POLAR}


def _tiles(L, chars):
    return [(c, r) for r, row in enumerate(L["map"]) for c, ch in enumerate(row) if ch in chars]


def _features(L, p):
    """Which of the brief's mechanics a level has: bootless start, rocks, seals (patrol), fast ice."""
    return {"bootless": bool(pm.bootless_straights(L, p)), "r": bool(_tiles(L, "r")),
            "patrol": bool(pm.seals(L)), "f": bool(_tiles(L, "f"))}


def _first_index(p, L, chars):
    return next((i for i, t in enumerate(p) if pm.at(L, *t) in chars), None)


# formulas, pinned by hand ------------------------------------------------------------------------------------------
def test_formulas_by_hand():
    assert pm.tolerance(3, 12) == pytest.approx(math.degrees(math.atan(39 / 384)))  # 5.80 deg
    assert pm.tolerance(5, 8) == pytest.approx(15.50, abs=0.01)
    e = {"type": "patrol", "path": [[0, 0], [0, 8]], "speed": 0.85}
    v = 70 * 0.85 / 32
    assert pm.seal_margin(e) == pytest.approx(8 / v + 0.25 - 4.25 / v - 4.25 / 6.5625)  # 1.62 s
    straight = {"map": ["#####", "#S.E#", "#####"]}
    assert pm.est_time(straight) == pytest.approx(2 * 32 / 150 + 32 / 210)
    assert pm.ground_share(straight) == pytest.approx(2 / 3)


# 1 --------------------------------------------------------------------------------------------------------------
def test_no_penguin():
    assert not any("p" in row for L in POLAR for row in L["map"])
    files = list((BACKEND / "arcade/games").glob("*.py"))
    if FRONTEND.is_dir():
        files += [f for f in FRONTEND.rglob("*") if f.is_file() and f.suffix in (".ts", ".tsx", ".css", ".html") and ".test." not in f.name]
    assert files
    for f in files:
        assert "penguin" not in f.read_text(errors="ignore").lower(), f
    g = polar.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    assert "pg" not in g.view("a") and not hasattr(g, "penguins")


# 2 --------------------------------------------------------------------------------------------------------------
def test_five_levels_names():
    assert IDS == ["Boot Camp", "Bootless", "Rock Garden", "Seal Patrol", "The Big Thaw"]
    for L in POLAR:
        assert len(_tiles(L, "S")) == 1 and len(_tiles(L, "E")) == 1, L["name"]


# 3 --------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("n,L", LVL, ids=IDS)
def test_ground_share(n, L, paths):
    share = pm.ground_share(L, paths[L["name"]])
    lo, hi = (0.50, 0.60) if n == 3 else (0.40, 0.55)
    assert lo <= share <= hi, (L["name"], share)


# 4 --------------------------------------------------------------------------------------------------------------
def test_one_new_mechanic(paths):
    want = [set(), {"bootless"}, {"bootless", "r"}, {"bootless", "r", "patrol"}, {"bootless", "r", "patrol", "f"}]
    seen = set()
    for L, w in zip(POLAR, want):
        have = {k for k, v in _features(L, paths[L["name"]]).items() if v}
        assert have == w, (L["name"], have)
        assert len(have - seen) <= 1, L["name"]
        seen |= have
        assert not _tiles(L, "muTMK"), L["name"]
        assert all(e["type"] == "patrol" for e in L["enemies"]), L["name"]  # no spinners (orcas) or others


# 5 --------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("n,L", LVL, ids=IDS)
def test_rocks(n, L):
    assert not _tiles(L, "bgj")
    for c, r in _tiles(L, "r"):
        near = {pm.at(L, c + dc, r + dr) for dc in (-1, 0, 1) for dr in (-1, 0, 1)}
        assert not near & pm.ICE, (L["name"], c, r)  # at least one tile of packed snow between rock and ice


# 6 --------------------------------------------------------------------------------------------------------------
def _maze_graph(L, rect):
    c0, r0, c1, r1 = rect
    walk = lambda c, r: pm.at(L, c, r) not in pm.BLOCKED
    inside = [(c, r) for r in range(r0, r1 + 1) for c in range(c0, c1 + 1) if walk(c, r)]
    deg = {t: sum(walk(t[0] + dc, t[1] + dr) for dc, dr in pm.DIRS) for t in inside}
    edge = lambda t: t[0] in (c0, c1) or t[1] in (r0, r1)
    junctions = [t for t, d in deg.items() if d >= 3]
    dead = [t for t, d in deg.items() if d == 1 and not edge(t)]
    return inside, junctions, dead


def _depth(L, start, junctions):
    """Tiles from a dead end back to the nearest junction."""
    seen, frontier, k = {start}, [start], 0
    while frontier:
        if any(t in junctions for t in frontier):
            return k
        nxt = []
        for c, r in frontier:
            for dc, dr in pm.DIRS:
                n = (c + dc, r + dr)
                if n not in seen and pm.at(L, *n) not in pm.BLOCKED:
                    seen.add(n)
                    nxt.append(n)
        frontier, k = nxt, k + 1
    return 99


def test_land_maze(paths):
    rg = POLAR[2]
    js, ds = [], []
    for rect in rg["mazes"]:
        _, j, d = _maze_graph(rg, rect)
        js += j
        ds += [(t, _depth(rg, t, set(j))) for t in d]
    assert len(js) >= 3 and 2 <= len(ds) <= 4, (len(js), ds)
    assert all(k <= 6 for _, k in ds), ds
    for L in POLAR[2:]:
        p = set(paths[L["name"]])
        on = [rect for rect in L["mazes"] if any(rect[0] <= c <= rect[2] and rect[1] <= r <= rect[3] for c, r in p)]
        assert any(_maze_graph(L, rect)[1] for rect in on), L["name"]  # a rock stretch with a junction, on the way


# 7 --------------------------------------------------------------------------------------------------------------
def test_time_and_size(paths):
    bands = [(40, 80), (50, 90), (70, 120), (80, 140), (90, 160)]
    times = [pm.est_time(L, paths[L["name"]]) for L in POLAR]
    for L, t, (lo, hi) in zip(POLAR, times, bands):
        assert lo <= t <= hi, (L["name"], t)
        assert pm.screens(L) >= 2, L["name"]
        assert L["par"] == round(1.5 * t)
    assert times == sorted(times) and len(set(times)) == 5


# 8 --------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("n,L", LVL, ids=IDS)
def test_ice_width(n, L, paths):
    open_ = lambda c, r: pm.at(L, c, r) not in pm.BLOCKED
    for c, r in _tiles(L, ".f"):  # every ice tile sits in a 3 x 3 of open ground: corridors at least 3 wide
        assert any(all(open_(c + x, r + y) for x in range(dx, dx + 3) for y in range(dy, dy + 3))
                   for dx in (-2, -1, 0) for dy in (-2, -1, 0)), (L["name"], c, r)
    fast = set(_tiles(L, "f"))
    for c, r in pm.turn_tiles(paths[L["name"]]):  # corners are plain ice: no fast ice at or next to a turn
        assert not any((c + x, r + y) in fast for x in (-1, 0, 1) for y in (-1, 0, 1)), (L["name"], c, r)


# 9 --------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("n,L", LVL, ids=IDS)
def test_launch_tolerance(n, L, paths):
    p = paths[L["name"]]
    st = pm.bootless_straights(L, p)
    for s in st:
        assert s["rect"] and pm.turns(p[s["start"]:s["end"] + 1]) == 0, (L["name"], s["w"], s["len"])
        assert s["tol"] >= (8 if n == 2 else 5), (L["name"], s["tol"])
    if n == 1:
        assert not st
    if n == 2:
        assert len(st) >= 3 and st[0]["tol"] == max(s["tol"] for s in st)
    if n >= 3:
        cuts = [(s, pm.shortcut_saving(L, s, p)) for s in st]
        opt = [(s, sv) for s, sv in cuts if sv is not None and sv[0] >= 0.15 and s["tol"] <= 6]
        assert opt, (L["name"], [(s["tol"], sv and sv[0]) for s, sv in cuts])
        for s, (saving, safe) in opt:  # optional, and no checkpoint skipped
            for b in L["bands"]:
                assert any(tuple(t) in p for t in b) == any(tuple(t) in safe for t in b)


# 10 -------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("n,L", LVL, ids=IDS)
def test_seals(n, L, paths):
    p = paths[L["name"]]
    seals = pm.seals(L)
    lo, hi, need = {4: (3, 5, 1.5), 5: (4, 7, 1.0)}.get(n, (0, 0, 0))
    assert lo <= len(seals) <= hi, L["name"]
    if not seals:
        return
    ground_before = []
    for e in seals:
        w = pm.road_width(L, e, p)
        assert w >= 3
        assert pm.seal_margin(e, w) >= need, (L["name"], e)
        assert pm.seal_margin(e, w, 1.25) >= 0.4, (L["name"], e)
        i = pm.seal_crossing(L, e, p)
        ground_before.append(any(pm.at(L, *t) in pm.GROUND for t in p[max(0, i - 4):i]))
        cps = pm.checkpoints(L)
        for c, r in pm.seal_patrol_tiles(e):
            assert all(max(abs(c - x), abs(r - y)) > 2 for x, y in cps), (L["name"], e)
    assert all(ground_before), (L["name"], ground_before)  # a place to stand and time every seal
    # at most one seal per ice run (the path between two ground tiles): each gap is timed on its own, never a chain of
    # random phases (game-designer review 2026-12-11: three seals on one slide passed 1.9% of launches)
    run = [0] * len(p)
    for i in range(1, len(p)):
        run[i] = run[i - 1] + (pm.at(L, *p[i]) not in pm.GROUND and pm.at(L, *p[i - 1]) in pm.GROUND)
    per_run = [run[pm.seal_crossing(L, e, p)] for e in seals]
    assert len(per_run) == len(set(per_run)), (L["name"], per_run)
    # each new thing's first appearance is alone: no seal crossing within 6 path tiles of it
    firsts = [_first_index(p, L, "r"), _first_index(p, L, "f")]
    st = pm.bootless_straights(L, p)
    firsts += [st[0]["start"]] if st else []
    rocks = _tiles(L, "r")
    if rocks:  # the first rock along the way: the path tile nearest it
        firsts.append(min(range(len(p)), key=lambda i: min(abs(p[i][0] - c) + abs(p[i][1] - r) for c, r in rocks)))
    crossings = sorted(pm.seal_crossing(L, e, p) for e in seals)
    for f in filter(lambda x: x is not None, firsts):
        assert all(abs(c - f) > 6 for c in crossings), (L["name"], f, crossings)
    first = min(seals, key=lambda e: pm.seal_crossing(L, e, p))
    assert pm.road_width(L, first, p) >= 3 and ground_before[seals.index(first)]


# 11 -------------------------------------------------------------------------------------------------------------
@pytest.mark.parametrize("n,L", LVL, ids=IDS)
def test_checkpoints(n, L, paths):
    p = paths[L["name"]]
    assert len(L["bands"]) >= (2 if n >= 4 else 1)
    marks = []
    for b in L["bands"]:
        hit = [i for i, t in enumerate(p) if list(t) in b]
        assert hit, (L["name"], b)  # every band lies right across the way
        marks.append(hit[0])
    assert marks == sorted(marks)
    cuts = [0] + marks + [len(p) - 1]
    for i, j in zip(cuts, cuts[1:]):
        waits = sum(pm.SEAL_COST for e in pm.seals(L) if i <= pm.seal_crossing(L, e, p) <= j)
        assert pm.stretch_time(L, p, i, j) + waits <= 60, (L["name"], i, j)
    if n == 5:  # the finale: fast ice and seals together in the last third
        third = 2 * len(p) // 3
        assert any(pm.at(L, *t) == "f" for t in p[third:])
        assert sum(pm.seal_crossing(L, e, p) >= third for e in pm.seals(L)) >= 2


# 12 -------------------------------------------------------------------------------------------------------------
def test_hints():
    words = ["boots", "aim", "rock", "seal", "fast"]
    for i, L in enumerate(POLAR):
        h = L["hint"].lower()
        assert words[i] in h, L["name"]
        assert not any(w in h for w in words[i + 1:]), L["name"]


# 13 -------------------------------------------------------------------------------------------------------------
def _game(level=1, **kw):
    g = polar.Game(dict(start_level=level, **kw), random.Random(1))
    g.add_player("a", "A")
    g.begin()
    return g


def test_score():
    g = _game()
    par = g.L["par"]
    g.level_time = par - 20  # 20 s under par: +40
    g._level_done()
    assert g.team_score == 100 + 40
    ev = [e for e in g.fx if e["k"] == "level"][-1]
    assert (ev["clear"], ev["bonus"], ev["par"]) == (100, 40, par)  # the toast: "Level clear +100, time +40 (par Xs)"
    g.level_time = 0.0  # way under par: capped at +100
    g._level_done()
    assert g.team_score == 140 + 200
    g.level_time = g.L["par"] + 30  # over par: no bonus
    g._level_done()
    assert g.team_score == 340 + 100
    g.level_i = len(POLAR) - 1
    g._load()
    left = g.continues
    g.level_time = g.L["par"]
    g._level_done()
    assert g.team_score == 440 + 100 + 50 * left
    assert f"+{50 * left} for {left} continue" in g.result and str(g.team_score) in g.result


def test_rocks_bump_and_snowdrift_death_text():
    g = _game(3)
    a = g.players["a"]
    a.ready = 0
    c, r = _tiles(g.L, "r")[0]
    a.x, a.y = (c + 0.5) * escape.T, (r - 0.2) * escape.T  # overlapping the rock from above
    g._bump(a)
    assert a.y <= r * escape.T - escape.R + 1e-6 and a.alive
    ic, ir = _tiles(g.L, ".")[0]
    a.x, a.y = (ic + 0.5) * escape.T, (ir + 0.5) * escape.T
    g._move(a, 1 / 30)
    assert a.slid
    for boots, text in ((False, "slid into a snowdrift (no boots: aim from the snow)"), (True, "slid into a snowdrift")):
        a.alive, a.boots, a.over = True, boots, 0.0
        a.x, a.y = 0.5 * escape.T, 0.5 * escape.T  # the drift round the map
        g._deaths(0.2)
        assert not a.alive and [e for e in g.fx if e["k"] == "die"][-1]["why"] == text


# 14 -------------------------------------------------------------------------------------------------------------
def test_generation_time_once_per_session(monkeypatch):
    for make in (polarmaps.boot_camp, polarmaps.bootless, polarmaps.rock_garden, polarmaps.seal_patrol, polarmaps.big_thaw):
        t = time.perf_counter()
        L = make()
        L["par"] = pm.par(L)
        took_s = time.perf_counter() - t
        if took_s > 0.2:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
            print(f"\nWARNING: polar level build s {took_s} over its 0.2 budget (cto I2b)")
        assert took_s <= 0.4
    assert levels.POLAR is polar.PRESET.levels  # built once, when levels.py is imported
    monkeypatch.setattr(polarmaps, "build", lambda: (_ for _ in ()).throw(AssertionError("rebuilt")))
    monkeypatch.setattr(pm, "path", lambda *a, **k: (_ for _ in ()).throw(AssertionError("measured in play")))
    g = _game(5)
    for _ in range(30):
        g.step(1 / g.TICK)
    g._level_done()
