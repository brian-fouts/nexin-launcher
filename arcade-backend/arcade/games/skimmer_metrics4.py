"""Skimmer Skirmish 4-way arena metrics (step 9 brief "3-4 teams on a 4-way arena", gates Q1-Q7; docs/arcade/
skimmer-skirmish.md). Formula, BFS and raycasts only: no simulation. The tests print one table per team count.

Team 0 (Red, the NW corner) is computed everywhere; the other teams are computed too where it is cheap (field costs,
spawn sightlines) and asserted equal by D4 symmetry in the tests. Units are tiles."""
import math
import time

from . import skimmer as sk
from . import skimmer_metrics as SM
from .skimmer_maps import (FOUR_WAY_ARENAS, LOW_WALL, SPACE, TEAM_PENS, TEAM_SPAWNS, TEAM_STANDS, WALL, WARD)

ATTACKERS = {4: 3, 3: 4}  # bot_roles runners per team: 6 seats (4 teams) -> 3, 8 seats (3 teams) -> 4
TEAM_NAMES = ("Red", "Green", "Blue", "Yellow")


def arena(teams):
    """The 4-way arena for `teams` (3 or 4) as an `skimmer.Arena`, with every team's stand, spawns and pen. Until the
    game reads stands 3-4, spawns u/y and pens {/} itself (game-dev, step 9), they are added here: pen tiles join the
    ship mask like `[` and `]`. A no-op once `Arena` parses them."""
    ar = sk.Arena(FOUR_WAY_ARENAS[teams])
    stands, spawns, pens = {}, [[] for _ in range(4)], [[] for _ in range(4)]
    for y, row in enumerate(ar.grid):
        for x, ch in enumerate(row):
            c = ((x + 0.5) * sk.TILE, (y + 0.5) * sk.TILE)
            if ch in TEAM_STANDS:
                stands[TEAM_STANDS.index(ch)] = c
            elif ch in TEAM_SPAWNS:
                spawns[TEAM_SPAWNS.index(ch)].append(c)
            elif ch in TEAM_PENS:
                t = TEAM_PENS.index(ch)
                pens[t].append(c)
                i = y * ar.cols + x
                if not ar.pen_of[i]:
                    ar.pen_of[i] = 1 + t
                    ar.block[i] = 1
    ar._fields.clear()
    ar.stand = [stands[t] for t in sorted(stands)]
    ar.spawns = spawns[:len(ar.stand)]
    ar.pens = pens
    return ar


def quadrant(ar, t):
    """Team t's corner (clockwise from NW), as a test on a tile."""
    h = ar.cols // 2
    return [lambda p: p[0] < h and p[1] < h, lambda p: p[0] > h and p[1] < h,
            lambda p: p[0] > h and p[1] > h, lambda p: p[0] < h and p[1] > h][t]


def neighbours(t, teams):
    """(adjacent, diagonal) enemy teams of team t among the live teams."""
    live = range(teams)
    return [k for k in live if k != t and (k - t) % 4 in (1, 3)], [k for k in live if (k - t) % 4 == 2]


def edge4(ar):
    """The platform edge per quadrant (gate Q7): SM.edge's outline, its concave corners counted per corner quadrant
    (a bay or spur makes two)."""
    e = SM.edge(ar)
    cols, rows, grid = ar.cols, ar.rows, ar.grid
    # the main platform again (SM.edge does not return it): the tiles not in outside space, minus the islands
    outside = set()
    stack = [(x, y) for y in range(rows) for x in range(cols)
             if (x in (0, cols - 1) or y in (0, rows - 1)) and grid[y][x] == SPACE]
    outside.update(stack)
    while stack:
        x, y = stack.pop()
        for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= n[0] < cols and 0 <= n[1] < rows and n not in outside and grid[n[1]][n[0]] == SPACE:
                outside.add(n)
                stack.append(n)
    main = {(x, y) for y in range(rows) for x in range(cols)} - outside - set().union(set(), *e["islands"])
    concave = [0, 0, 0, 0]
    h = cols / 2
    for vy in range(rows + 1):
        for vx in range(cols + 1):
            q = [(vx - 1, vy - 1) in main, (vx, vy - 1) in main, (vx - 1, vy) in main, (vx, vy) in main]
            if sum(q) == 3:
                concave[(0 if vy < h else 3) if vx < h else (1 if vy < h else 2)] += 1
    e["features4"] = [c // 2 for c in concave]
    return e


def warning(ar, path, stand):
    """Q5 (b): walking an enemy's route to `stand`, the route length left (tiles) at its first tile inside the
    stand's half-view box (13.6 across x 4.85 down)."""
    hx, hy = SM.HALF_SCREEN
    s = ar.tile(*stand)
    for i, p in enumerate(path):
        if abs(p[0] - s[0]) <= hx and abs(p[1] - s[1]) <= hy:
            return sum(SM.tdist(path[j], path[j + 1]) for j in range(i, len(path) - 1))
    return 0.0


def forts4(ar, teams, t=0):
    """Q6: team t's fort slits (every one-way wall in its corner) by the step-8 definitions (SM.fort_metrics): nest,
    covered tiles, F3 grenade reach (reached / nest, no-slit share), F4 depth; F5 over the union of every live
    enemy's shortest route tiles within 11 tiles of the stand."""
    T, cols = sk.TILE, ar.cols
    s0 = ar.tile(*ar.stand[t])
    mine = quadrant(ar, t)
    gates = sorted(((i % cols, i // cols), g[0]) for i, g in ar.gate.items() if mine((i % cols, i // cols)))
    opens = [(x, y) for y in range(ar.rows) for x in range(cols) if ar.passable(x, y)]
    reach = ar.field(s0, False)
    hx, hy = SM.HALF_SCREEN
    slits = []
    for S, w in gates:
        sc = SM.tc(S)
        front = (sc[0] + SM.FRONT * w[0] * T, sc[1] + SM.FRONT * w[1] * T)
        back = (S[0] - SM.BACK * w[0], S[1] - SM.BACK * w[1])
        side = lambda p, S=S, w=w: (p[0] - S[0]) * w[0] + (p[1] - S[1]) * w[1]  # noqa: E731
        nest = [p for p in opens if side(p) < 0 and SM.tdist(p, S) <= SM.NEST_R and
                ar.ray(*SM.tc(p), *front, shot=True) is None]
        covered = {A for A in opens if side(A) > 0 and any(
            SM.tdist(n, A) <= SM.BOLT_TILES and ar.ray(*SM.tc(n), *SM.tc(A), shot=True) is None for n in nest)}
        slits.append({"tile": S, "way": w, "nest": nest, "covered": covered, "side": side,
                      "depth": max((SM.tdist(p, back) for p in nest), default=0.0)})
    any_cov = set().union(*(s["covered"] for s in slits)) if slits else set()

    def lob(A, D):
        return SM.tdist(A, D) <= SM.GRENADE_TILES and abs(A[0] - D[0]) <= hx and abs(A[1] - D[1]) <= hy
    for s in slits:
        att = [A for A in opens if s["side"](A) > 0 and A not in s["covered"] and reach[A[1] * cols + A[0]] < 1e9]
        free = [A for A in att if A not in any_cov]
        s["reached"] = sum(1 for D in s["nest"] if any(lob(A, D) for A in att))
        s["free"] = sum(1 for D in s["nest"] if any(lob(A, D) for A in free))
        del s["side"]
    route = set()
    for k in range(teams):
        if k != t:
            route |= {p for p in SM.route_path(ar, ar.tile(*ar.stand[k]), s0)[0] if SM.tdist(p, s0) <= SM.BOLT_TILES}
    return {"slits": slits, "route": len(route), "route_covered": sum(1 for p in route if p in any_cov)}


def metrics4(teams):
    """Every Q1-Q7 number for the 4-way arena at `teams` (3 or 4)."""
    ar = arena(teams)
    cols, rows = ar.cols, ar.rows
    m = {"teams": teams, "name": ar.name, "size": (cols, rows)}
    S = [ar.tile(*p) for p in ar.stand]
    A = ATTACKERS[teams]
    tiles = [(x, y) for y in range(rows) for x in range(cols)]
    opens = [p for p in tiles if ar.passable(*p)]
    m["open"] = len(opens)
    f = [ar.field(s, False) for s in S]
    fc = [ar.field(s, True) for s in S]
    # Q1-Q4: (normal, carrier) for every ordered live pair: normal = the attacker's trip from its own stand to the
    # enemy's, carrier = the way home with the enemy flag
    pair = {}
    for a in range(teams):
        for b in range(teams):
            if a != b:
                n = f[b][S[a][1] * cols + S[a][0]]
                c = fc[a][S[b][1] * cols + S[b][0]]
                pair[a, b] = {"normal": n, "carrier": c, "ratio": c / n, "C0": SM.captures(n, c, 0, A),
                              "C": SM.captures(n, c, 5, A), "C30": SM.captures(n, c, 30, A)}
    m["pair"] = pair
    adj, diag = neighbours(0, teams)
    m["adj"], m["diag"] = pair[0, adj[0]], (pair[0, diag[0]] if diag else None)
    m["diag_ratio"] = pair[0, 2]["normal"] / pair[0, 1]["normal"]
    m["opportunity"] = [sum(pair[t, k]["C"] for k in range(teams) if k != t) for t in range(teams)]
    m["fairness"] = max(m["opportunity"]) / min(m["opportunity"])
    # Q5 (a): an enemy stand or spawn inside a stand's or spawn's half-view box with a clear shot line
    hx, hy = SM.HALF_SCREEN
    seen = []
    for t in range(teams):
        for p in [ar.stand[t], *ar.spawns[t]]:
            for k in range(teams):
                if k == t:
                    continue
                for q in [ar.stand[k], *ar.spawns[k]]:
                    if abs(p[0] - q[0]) <= hx * sk.TILE and abs(p[1] - q[1]) <= hy * sk.TILE and ar.los(*p, *q):
                        seen.append((t, ar.tile(*p), k, ar.tile(*q)))
    m["q5_seen"] = seen
    m["stand_gap"] = min(max(abs(S[a][0] - S[b][0]), abs(S[a][1] - S[b][1]))
                         for a in range(teams) for b in range(teams) if (b - a) % 4 in (1, 3) and a != b)
    paths = {(a, b): SM.route_path(ar, S[a], S[b])[0] for a in range(teams) for b in range(teams) if a != b}
    m["warning"] = {t: {k: warning(ar, paths[k, t], ar.stand[t]) for k in neighbours(t, teams)[0]}
                    for t in range(teams)}
    # Q6: forts
    m["forts"] = forts4(ar, teams)
    # Q7: edge, reachability, spawns, bounce walls, lines of fire, pens, belts, fields
    m["edge"] = edge4(ar)
    m["platform_frac"] = sum(1 for r in ar.grid for ch in r if ch != SPACE) / (cols * rows)
    m["unreachable"] = [p for p in opens if any(f[t][p[1] * cols + p[0]] >= 1e9 for t in range(teams))]
    exposed = []
    for t in range(teams):
        home = S[t]
        for p in ar.spawns[t]:
            sp = ar.tile(*p)
            for q in opens:
                if SM.tdist(q, home) <= 6 or SM.tdist(q, sp) <= 8:
                    continue
                if ar.los(*SM.tc(q), *p) or ar.clear_line(*SM.tc(q), *p):
                    exposed.append((sp, q))
    m["spawn_d"] = sorted(round(SM.tdist(ar.tile(*p), S[t]), 2) for t in range(teams) for p in ar.spawns[t])
    m["spawn_exposed"] = exposed
    m["wards"] = sum(r.count(WARD) for r in ar.grid)
    m["belts"] = sum(1 for c in ar.cur if c is not None)
    stretch, far, seen_frac = 0.0, [], []
    solid = [p for p in tiles if ar.solid[p[1] * cols + p[0]]]
    for (a, b), pp in paths.items():
        for d, _i, _j in SM.straight_stretches(ar, pp) + SM.straight_stretches(ar, pp[::-1]):
            stretch = max(stretch, d)
        for p in pp:
            if not any(abs(w[0] - p[0]) <= 4 and abs(w[1] - p[1]) <= 4 and SM.tdist(p, w) <= 4 for w in solid):
                far.append(p)
        near = [p for p in pp if SM.tdist(p, S[b]) <= SM.BOLT_TILES]
        seen_frac.append(sum(1 for p in near if ar.los(*SM.tc(p), *ar.stand[b])) / len(near))
    m["longest_stretch"], m["no_cover"], m["cover_seen"] = stretch, far, max(seen_frac)
    pens = []
    centre = ((cols - 1) / 2, (rows - 1) / 2)
    for t in range(4):
        ts = [ar.tile(*p) for p in ar.pens[t]]
        xs, ys = [p[0] for p in ts], [p[1] for p in ts]
        tset = set(ts)
        closed = all(ar.grid[y + dy][x + dx] in WALL + SPACE + TEAM_PENS[t]
                     for x, y in ts for dx in (-1, 0, 1) for dy in (-1, 0, 1)
                     if 0 <= x + dx < cols and 0 <= y + dy < rows and (x + dx, y + dy) not in tset)
        pc = (sum(xs) / len(xs), sum(ys) / len(ys))
        pens.append({"size": (max(xs) - min(xs) + 1, max(ys) - min(ys) + 1),
                     "rect": len(ts) == (max(xs) - min(xs) + 1) * (max(ys) - min(ys) + 1), "closed": closed,
                     "stand_d": min(SM.tdist(p, S[t]) for p in ts) if t < teams else None,
                     # behind: farther from the hub than every own spawn
                     "behind": t >= teams or all(SM.tdist(pc, centre) > SM.tdist(ar.tile(*p), centre)
                                                 for p in ar.spawns[t]),
                     "on_route": [p for pp in paths.values() for p in pp if p in tset]})
    m["pens"] = pens
    t0 = time.thread_time()
    a2 = arena(teams)
    for s in S:
        for c in (False, True):
            a2.field(s, c)
    m["load_ms"] = (time.thread_time() - t0) * 1000
    m["goals"] = len(a2.goals)
    m["low_walls"] = sum(r.count(LOW_WALL) for r in ar.grid)
    return m


def table4(m) -> str:
    """The per-team-count gate table (step 9 brief, Done means 2)."""
    n = m["teams"]
    lines = [f"== {m['name']}: {n} teams, {ATTACKERS[n]} runners a team (A) =="]
    lines.append("  pair (from -> to)   normal  carrier  ratio(<=1.2)  C(0)   C(5)   C(30)")
    for (a, b), p in sorted(m["pair"].items()):
        kind = "adj " if (b - a) % 4 in (1, 3) else "diag"
        lines.append(f"  {TEAM_NAMES[a]:6} -> {TEAM_NAMES[b]:6} {kind} {p['normal']:6.2f}  {p['carrier']:6.2f}   "
                     f"{p['ratio']:5.2f}        {p['C0']:5.2f}  {p['C']:5.2f}  {p['C30']:5.2f}")
    fm = m["forts"]
    ways = {(1, 0): "E", (-1, 0): "W", (0, -1): "N", (0, 1): "S"}
    e = m["edge"]
    rows = [
        ("Q1 adjacent C(5)", f"{m['adj']['C']:.2f} (" + ("2.5-4.5" if n == 4 else "2-6") + ")"),
        ("Q3 diagonal / adjacent normal (<= 1.12); diagonal C(5)",
         f"{m['diag_ratio']:.3f}; " + (f"{m['diag']['C']:.2f} (>= 1.5)" if n == 4 else f"{m['diag']['C']:.2f}")),
        ("Q4 opportunity per team (sum of enemy C(5)); max / min (<= 1.25 at 3)",
         " ".join(f"{TEAM_NAMES[t]} {o:.2f}" for t, o in enumerate(m["opportunity"])) + f"; {m['fairness']:.3f}"),
        ("Q5a enemy stand/spawn in a stand/spawn half-view with a shot line (0); adjacent stands apart (>= 14.5)",
         f"{len(m['q5_seen'])}; {m['stand_gap']}"),
        ("Q5b warning tiles per stand per neighbour route",
         "; ".join(f"{TEAM_NAMES[t]}: " + ", ".join(f"{TEAM_NAMES[k]} {w:.1f}" for k, w in ws.items())
                   for t, ws in m["warning"].items())),
        ("Q6 F5 route tiles within 11 covered (50-85%)",
         f"{fm['route_covered']} / {fm['route']} ({fm['route_covered'] / fm['route'] * 100:.0f}%)"),
        ("Q7 size / open tiles (1520-2300) / platform (<= 90%) / unreachable",
         f"{m['size'][0]} x {m['size'][1]} / {m['open']} / {m['platform_frac'] * 100:.1f}% / {len(m['unreachable'])}"),
        ("Q7 edge: border / bays+spurs per corner (>= 2) / tight / islands",
         f"{e['border_ok']} / {e['features4']} / {len(e['tight'])} / {len(e['islands'])}"),
        ("Q7 spawn d (3-6) / exposed spawn lines (0)",
         f"{min(m['spawn_d']):.1f}-{max(m['spawn_d']):.1f} / {len(m['spawn_exposed'])}"),
        ("Q7 bounce walls / belts (none: gates 6 and rule 36 trivially 0)", f"{m['wards']} / {m['belts']}"),
        ("Q7 longest stretch (<= 14) / route tiles > 4 from wall (0) / stand seen (<= 60%)",
         f"{m['longest_stretch']:.1f} / {len(m['no_cover'])} / {m['cover_seen'] * 100:.0f}%"),
        ("Q7 pens: size / closed / d to stand (>= 3) / behind spawns / on route",
         f"{m['pens'][0]['size']} / {all(p['closed'] for p in m['pens'])} / {m['pens'][0]['stand_d']:.1f} / "
         f"{all(p['behind'] for p in m['pens'])} / {sum(len(p['on_route']) for p in m['pens'])}"),
        ("Q7 goals (<= 64) / load + stand fields ms (<= 50)", f"{m['goals']} / {m['load_ms']:.1f}"),
    ]
    w = max(len(r[0]) for r in rows)
    lines += [f"  {k.ljust(w)}  {v}" for k, v in rows]
    lines.append("  fort (Red; the others turned): slit  way  nest  F3 reached/nest  F3 no-slit share  F4 depth (<= 2)")
    for s in fm["slits"]:
        k = len(s["nest"])
        lines.append(f"    {str(s['tile']):9} {ways[s['way']]:4} {k:4}  {s['reached']:>6} / {k:<6}   "
                     f"{(s['free'] / k if k else 0) * 100:13.0f}%   {s['depth']:.2f}")
    return "\n".join(lines)
