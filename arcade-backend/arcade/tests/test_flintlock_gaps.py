"""Flintlock Flags: ledge-to-platform gaps on Quarry and Old Fort (jump plan step 3; brief docs/design/flintlock-flags.md
"Jump plan step 3": G1, G2, G5, missed jump, no uber spot; tech J12). Math only: the walking BFS, the bot jump edges
(`Arena.jumps`, built by `_jump_edges` with the imported `reach`) and Dijkstra over real times (a walked tile 64/250 s,
a jump its `jump_arc(drop)["air"]`). The one server-step check per gap is a single jump. No constants are copied."""
import heapq
import math
import random

import pytest

from arcade.games import flintlock as F
from arcade.games.flintlock_maps import ARENAS, TILE

T = TILE
WALK_S = T / F.SPEED  # seconds per walked tile
WAYS = ((1, 0), (-1, 0), (0, 1), (0, -1))
NAMES = list(ARENAS)
# G1 baseline (brief, origin/main 01ad5174): the flag run, walking only, per team (mirrored: both the same)
WALK_BEFORE = {"Quarry": 11.01, "Old Fort": 8.96}
MIN_MARGIN = 40  # G2: every designed gap's margin
G5_MARGIN = 100


def gaps(ar):
    """The designed gaps: jump edges that cross 1-2 tiles of ground lower than both the takeoff and the landing run
    (a ledge, lower ground, another platform). One row per edge: takeoff, landing, dir, width, drop, gap tiles,
    gap-floor level, reach, margin."""
    out = []
    for (cx, cy), edges in ar.jumps.items():
        lv = ar.hgt[cy][cx]
        for (lx, ly), (dx, dy), k in edges:
            to = ar.hgt[ly][lx]
            j = k
            while j > 1 and ar.hgt[cy + dy * (j - 1)][cx + dx * (j - 1)] == to:
                j -= 1
            tiles = [(cx + dx * i, cy + dy * i) for i in range(1, j)]
            if not 1 <= len(tiles) <= 2:
                continue
            floor = [ar.hgt[y][x] for x, y in tiles]
            if any(f is None or f >= min(lv, to) for f in floor):
                continue
            drop = lv - to
            rch = F.reach(drop)
            out.append({"from": (cx, cy), "to": (lx, ly), "dir": (dx, dy), "width": len(tiles), "drop": drop,
                        "tiles": tiles, "floor": max(floor), "reach": rch, "margin": rch - len(tiles) * T - 3 * F.R})
    return sorted(out, key=lambda g: (g["from"][0] >= ar.cols // 2, g["from"][1], g["from"][0], g["dir"]))


def spots(ar):
    """The gaps grouped by their gap tiles (4-connected): one spot per run of lower ground."""
    tiles = {t for g in gaps(ar) for t in g["tiles"]}
    seen, groups = set(), []
    for t in sorted(tiles):
        if t in seen:
            continue
        comp, todo = set(), [t]
        while todo:
            c = todo.pop()
            if c in comp:
                continue
            comp.add(c)
            todo += [(c[0] + dx, c[1] + dy) for dx, dy in WAYS if (c[0] + dx, c[1] + dy) in tiles]
        seen |= comp
        groups.append(comp)
    return groups


def walk_nb(ar, cx, cy):
    lv = ar.hgt[cy][cx]
    for dx, dy in WAYS:
        if ar.can_walk(lv, cx + dx, cy + dy):
            yield cx + dx, cy + dy


def times(ar, src, jumps, allowed=None, prev=None):
    """Seconds from tile `src` to every tile: walking (WALK_S a tile) plus, with `jumps`, the jump edges (airtime);
    `allowed(takeoff, landing)` filters the edges; `prev` (a dict) gets each tile's (previous tile, jump edge or None)."""
    d, pq = {src: 0.0}, [(0.0, src)]
    while pq:
        t, c = heapq.heappop(pq)
        if t > d[c]:
            continue
        nb = [(n, WALK_S, None) for n in walk_nb(ar, *c)]
        if jumps:
            lv = ar.hgt[c[1]][c[0]]
            nb += [(land, F.jump_arc(lv - ar.hgt[land[1]][land[0]])["air"], (c, land))
                   for land, _, _ in ar.jumps.get(c, ()) if allowed is None or allowed(c, land)]
        for n, cost, e in nb:
            if t + cost < d.get(n, math.inf):
                d[n] = t + cost
                if prev is not None:
                    prev[n] = (c, e)
                heapq.heappush(pq, (t + cost, n))
    return d


def bot_time(ar, src, dst, used=None):
    """The bots' route down `field(dst, jumps=True)` from `src`, timed as above (`_bot_steer`'s choices: walk to a
    strictly nearer tile, jump only when strictly shorter than walking on).
    `used` (a list) gets the jump edges taken."""
    f = ar.field(dst, jumps=True)
    cur, t = src, 0.0
    for _ in range(500):
        if cur == dst:
            return t
        cx, cy = cur
        here, best, nxt = f[cy][cx], f[cy][cx], None
        for n in walk_nb(ar, cx, cy):
            if f[n[1]][n[0]] < best:
                best, nxt = f[n[1]][n[0]], n
        walk = best + 1 if nxt else here + 1
        way, top = None, walk
        for land, _, k in ar.jumps.get(cur, ()):
            if f[land[1]][land[0]] + k < top:
                way, top = land, f[land[1]][land[0]] + k
        if way is not None:
            if used is not None:
                used.append((cur, way))
            t += F.jump_arc(ar.hgt[cy][cx] - ar.hgt[way[1]][way[0]])["air"]
            cur = way
        else:
            t += WALK_S
            cur = nxt
    raise AssertionError("bot route did not arrive")


def flag_runs(ar):
    """Per team: the flag run one way (base to enemy base and back, halved: the brief's baseline unit), walking only,
    with jump edges, and the bots' route with jump edges."""
    fl = [ar.tile(*p) for p in ar.flag]
    out = []
    for team in (0, 1):
        a, b = fl[team], fl[1 - team]
        w = (times(ar, a, False)[b] + times(ar, b, False)[a]) / 2
        j = (times(ar, a, True)[b] + times(ar, b, True)[a]) / 2
        bt = (bot_time(ar, a, b) + bot_time(ar, b, a)) / 2
        out.append({"team": team, "walk": w, "jumps": j, "gain": (w - j) / w, "bots": bt})
    return out


def walk_path(ar, src, dst):
    """The walking-only shortest path (the BFS field, first nearer neighbour in WAYS order)."""
    f = ar.field(dst)
    path = [src]
    while path[-1] != dst:
        cx, cy = path[-1]
        path.append(next(n for n in walk_nb(ar, cx, cy) if f[n[1]][n[0]] == f[cy][cx] - 1))
    return path


def g5(ar, team):
    """G5 candidates for `team`: easy gaps (1 tile, floor one level below the takeoff, margin >= 100) whose takeoff is
    within 2 tiles (king moves) of the first 15 tiles of the walking path from >= 2 spawns to the enemy flag.
    Returns [(gap, [(spawn index, path index)])]."""
    enemy = ar.tile(*ar.flag[1 - team])
    paths = [walk_path(ar, ar.tile(*s), enemy)[:16] for s in ar.spawns[team]]
    out = []
    for g in gaps(ar):
        if g["width"] != 1 or ar.hgt[g["from"][1]][g["from"][0]] - g["floor"] != 1 or g["margin"] < G5_MARGIN:
            continue
        near = []
        for i, p in enumerate(paths):
            idx = [n for n, (x, y) in enumerate(p) if max(abs(x - g["from"][0]), abs(y - g["from"][1])) <= 2]
            if idx:
                near.append((i, idx[0]))
        if len(near) >= 2:
            out.append((g, near))
    return out


def missed_jump(ar):
    """The worst walking time (s) from a gap-floor tile back onto its takeoff's level (G: "no gap floor is a dead end
    you can only leave by jumping"), and where."""
    worst = (0.0, None)
    for g in gaps(ar):
        lv = ar.hgt[g["from"][1]][g["from"][0]]
        for t in g["tiles"]:
            d = times(ar, t, False)
            s = min((s for (x, y), s in d.items() if ar.hgt[y][x] == lv), default=math.inf)
            worst = max(worst, (s, t))
    return worst


def designed_run(ar):
    """G1c/G1d per team: the jump-optimal flag run one way (halved out + back) with all edges and with only the
    non-designed ones, the designed gap edges the optimal run crosses out and back, and the bots' route time and the
    designed edges it jumps out and back."""
    des = {(g["from"], g["to"]) for g in gaps(ar)}
    fl = [ar.tile(*p) for p in ar.flag]
    out = []
    for team in (0, 1):
        a, b = fl[team], fl[1 - team]
        row = {"team": team}
        for leg, (s, e) in (("out", (a, b)), ("back", (b, a))):
            prev = {}
            t_all = times(ar, s, True, prev=prev)[e]
            t_non = times(ar, s, True, allowed=lambda c, n: (c, n) not in des)[e]
            crossed, cur = [], e
            while cur != s:
                cur, edge = prev[cur]
                if edge in des:
                    crossed.append(edge)
            used = []
            row[leg] = {"all": t_all, "non": t_non, "crossed": crossed, "walk": times(ar, s, False)[e],
                        "bots": bot_time(ar, s, e, used), "bot_gaps": [u for u in used if u in des]}
        out.append(row)
    return out


@pytest.fixture(params=NAMES)
def ar(request):
    return F.Arena(request.param)


def test_both_arenas_are_mirrored(ar):
    for row in ar.grid:
        assert row == row[: ar.cols // 2] + row[: ar.cols // 2][::-1]
    assert sorted(gaps(ar), key=lambda g: g["from"]) == sorted(
        ({**g, "from": (ar.cols - 1 - g["from"][0], g["from"][1]), "to": (ar.cols - 1 - g["to"][0], g["to"][1]),
          "dir": (-g["dir"][0], g["dir"][1]), "tiles": [(ar.cols - 1 - x, y) for x, y in g["tiles"]]}
         for g in gaps(ar)), key=lambda g: g["from"])


def test_every_designed_gap_passes_G2_and_the_set_meets_the_brief(ar):
    gs = gaps(ar)
    assert gs, "no designed gaps"
    for g in gs:
        assert g["margin"] >= MIN_MARGIN, g
        assert g["reach"] >= g["width"] * T + 3 * F.R  # the G2 rule itself, with the imported reach
    assert 6 <= len(spots(ar)) <= 8, "3-4 mirrored spots (6-8 gaps)"
    assert {g["width"] for g in gs} == {1, 2}
    assert any(g["drop"] == 0 for g in gs), "a drop-0 gap so the carrier has a jump home"
    for g in gs:  # drop-0 gaps go both ways
        if g["drop"] == 0:
            back = (-g["dir"][0], -g["dir"][1])
            assert any(h["dir"] == back and set(h["tiles"]) == set(g["tiles"]) for h in gs), g


def test_G1_flag_runs_jumps_gain_at_most_15_percent_walkers_lose_at_most_10(ar):
    for r in flag_runs(ar):
        assert r["gain"] <= 0.15, r
        assert r["walk"] <= 1.10 * WALK_BEFORE[ar.name] + 0.005, r


def test_G1c_G1d_the_flag_run_goes_off_a_ledge_to_another_platform(ar):
    for row in designed_run(ar):
        walk = sum(row[leg]["walk"] for leg in ("out", "back"))
        designed = sum(row[leg]["non"] - row[leg]["all"] for leg in ("out", "back"))
        assert designed / walk >= 0.05, (ar.name, row)  # G1c: the designed gaps alone are worth >= 5%
        bots = sum(row[leg]["bots"] for leg in ("out", "back"))
        assert bots <= 0.95 * walk, (ar.name, row)  # G1d: the bots' route >= 5% faster than walking
        for leg in ("out", "back"):
            assert row[leg]["crossed"], (ar.name, leg, row)  # G1c: the optimal run crosses a designed gap
            assert row[leg]["bot_gaps"], (ar.name, leg, row)  # G1d: and so do the bots, each way


def test_G5_each_team_has_an_easy_gap_on_its_first_route_out_of_spawn(ar):
    for team in (0, 1):
        assert g5(ar, team), (ar.name, team)
        for g, near in g5(ar, team):
            assert all(i <= 15 for _, i in near)
    # a shortcut, never required: every spawn walks to both flags
    for team in (0, 1):
        for s in ar.spawns[team]:
            d = times(ar, ar.tile(*s), False)
            assert all(ar.tile(*f) in d for f in ar.flag)


def test_a_missed_jump_walks_back_up_in_6_seconds(ar):
    assert missed_jump(ar)[0] <= 6.0


def test_no_landing_in_a_spawn_zone_and_nothing_placed_in_a_gap_or_on_a_takeoff(ar):
    for g in gaps(ar):
        lx, ly = (g["to"][0] + 0.5) * T, (g["to"][1] + 0.5) * T
        for fx, fy in ar.flag:
            assert F.dist(lx, ly, fx, fy) > F.GRACE_R, g
    banned = {t for g in gaps(ar) for t in g["tiles"] + [g["from"]]}
    things = ar.spawns[0] + ar.spawns[1] + ar.powerups + ar.barrels + ar.flag
    for x, y in things:  # spots may sit on tile edges: every tile the thing touches
        touched = {ar.tile(x + ox, y + oy) for ox in (-F.R, F.R) for oy in (-F.R, F.R)}
        assert not touched & banned, (x, y)


def test_J12_every_tile_is_reachable_and_escapable_from_every_spawn(ar):
    tiles = {(x, y) for y in range(ar.rows) for x in range(ar.cols) if ar.hgt[y][x] is not None}
    fwd = {t: set(walk_nb(ar, *t)) | {land for land, _, _ in ar.jumps.get(t, ())} for t in tiles}
    rev = {t: set() for t in tiles}
    for t, ns in fwd.items():
        for n in ns:
            rev[n].add(t)

    def reach_set(src, adj):
        seen, todo = {src}, [src]
        while todo:
            for n in adj[todo.pop()]:
                if n not in seen:
                    seen.add(n)
                    todo.append(n)
        return seen

    for team in (0, 1):
        for s in ar.spawns[team]:
            st = ar.tile(*s)
            assert reach_set(st, fwd) == tiles, "reachable"
            assert reach_set(st, rev) == tiles, "escapable"


def run_jump(name, start, way, seconds=1.5):
    """One server jump: a Gunner at `start` (units) jumps along `way`; returns where it came down and if it lives."""
    g = F.Game({"arena": name}, random.Random(1))
    g.begin()
    g.add_player("a", "A")
    a = g.gunners["a"]
    a.shield = a.lock = 0.0
    a.x, a.y = start
    a.mx, a.my = way
    a.jump_cd = 0.0
    g._jump(a)
    assert a.air
    for _ in range(int(seconds * g.TICK)):
        a.seen = g.t
        g.step(1.0 / g.TICK)
        if not a.air:
            break
    return g.arena.tile(a.x, a.y), a.alive and not a.air


@pytest.mark.parametrize("name", NAMES)
def test_each_gap_is_crossed_by_a_running_jump_and_a_short_one_lands_on_the_floor_alive(name):
    ar = F.Arena(name)
    short = 0
    for g in gaps(ar):
        (cx, cy), (dx, dy) = g["from"], g["dir"]
        ex, ey = (cx + 0.5 + dx * 0.5) * T, (cy + 0.5 + dy * 0.5) * T  # the ledge, on the tile's centre line
        land, ok = run_jump(name, (ex - dx * F.R, ey - dy * F.R), (dx, dy))
        assert ok and land == g["to"], (g, land)
        # take off early: the arc ends 30 u short of the far platform's rim, down on the gap floor (when the takeoff
        # platform is that deep; off Quarry's 2-tile-deep bluff even an early jump clears its gap)
        back = g["reach"] - g["width"] * T + 30
        sx, sy = ex - dx * back, ey - dy * back
        if ar.level(sx, sy) != ar.hgt[cy][cx] or ar.wall_between(sx, sy, ex, ey) or any(
                ar.level(sx + (ex - sx) * i / 16, sy + (ey - sy) * i / 16) != ar.hgt[cy][cx] for i in range(16)):
            continue
        land, ok = run_jump(name, (sx, sy), (dx, dy))
        assert ok and land in g["tiles"] and ar.hgt[land[1]][land[0]] == g["floor"], (g, land)
        short += 1
    assert short >= 4, "short jumps tried"
