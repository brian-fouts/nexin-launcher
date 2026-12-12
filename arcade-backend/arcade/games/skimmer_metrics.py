"""Skimmer Skirmish arena metrics (step 11 arena brief, docs/arcade/skimmer-skirmish.md "Binding gates"). Formula and
BFS only: no simulation. Used by the tests (one metric table per arena) and by the level designer while drawing.

Units are tiles. Lines of fire use the bolt's line (`Arena.los`: ramparts block, chasms don't), which is stricter than
`Arena.clear_line` (a bot's steering line, also blocked by chasms); both are reported where the brief names one."""
import heapq
import math
import time

from . import skimmer as sk

STEPS = ((1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
         (1, 1, math.sqrt(2)), (1, -1, math.sqrt(2)), (-1, 1, math.sqrt(2)), (-1, -1, math.sqrt(2)))
HALF_SCREEN = (21, 12)  # tiles: what a player sees each side of their skiff (BOT_SCREEN)
BOLT_TILES = 11


def tc(t):
    return (t[0] + 0.5) * sk.TILE, (t[1] + 0.5) * sk.TILE


def tdist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def route_path(ar, a, b):
    """The geometric shortest open route between tiles a and b (8-way, no corner cutting, no edge costs), as tiles.
    Same rules as `Arena.route`; ties broken by the heap order, so the path is deterministic."""
    best, prev = {a: 0.0}, {}
    heap = [(0.0, a)]
    while heap:
        d, (cx, cy) = heapq.heappop(heap)
        if (cx, cy) == b:
            break
        if d > best.get((cx, cy), 1e9):
            continue
        for dx, dy, w in STEPS:
            nx, ny = cx + dx, cy + dy
            if not ar.passable(nx, ny) or (dx and dy and (not ar.passable(cx + dx, cy) or
                                                          not ar.passable(cx, cy + dy))):
                continue
            if d + w < best.get((nx, ny), 1e9) - 1e-9:
                best[(nx, ny)] = d + w
                prev[(nx, ny)] = (cx, cy)
                heapq.heappush(heap, (d + w, (nx, ny)))
    path = [b]
    while path[-1] != a:
        path.append(prev[path[-1]])
    return path[::-1], best[b]


def geo(ar, a, closed=()):
    """Geometric distances (tiles, 8-way, no corner cutting) from tile a to every open tile, `closed` tiles shut."""
    best = {a: 0.0}
    heap = [(0.0, a)]
    ok = lambda x, y: ar.passable(x, y) and (x, y) not in closed  # noqa: E731
    while heap:
        d, (cx, cy) = heapq.heappop(heap)
        if d > best.get((cx, cy), 1e9):
            continue
        for dx, dy, w in STEPS:
            nx, ny = cx + dx, cy + dy
            if not ok(nx, ny) or (dx and dy and (not ok(cx + dx, cy) or not ok(cx, cy + dy))):
                continue
            if d + w < best.get((nx, ny), 1e9) - 1e-9:
                best[(nx, ny)] = d + w
                heapq.heappush(heap, (d + w, (nx, ny)))
    return best


def straight_stretches(ar, path):
    """For each route tile i: the farthest route tile j >= i such that i sees every route tile between (bolt line).
    Returns [(length in tiles, i, j)]: how far a shooter at i watches the runner go in a straight clear run."""
    out = []
    for i in range(len(path)):
        j = i
        while j + 1 < len(path) and ar.los(*tc(path[i]), *tc(path[j + 1])):
            j += 1
        out.append((tdist(path[i], path[j]), i, j))
    return out


def captures(normal, carrier, attackers=3):
    """Rules formula with route costs instead of 1.25 L (arena brief, gate 4): captures per 10-minute match."""
    return 20 * (attackers * 60 / (normal * 32 / 192 + 9) * 0.3) * math.exp(-0.256 * carrier * 32 / 144)


def components(tiles):
    """8-connected groups of tiles."""
    left, groups = set(tiles), []
    while left:
        stack, g = [left.pop()], []
        while stack:
            t = stack.pop()
            g.append(t)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    n = (t[0] + dx, t[1] + dy)
                    if n in left:
                        left.remove(n)
                        stack.append(n)
        groups.append(g)
    return groups


def metrics(name):
    ar = sk.Arena(name)
    cols, rows = ar.cols, ar.rows
    grid = ar.grid
    m = {"name": name, "size": (cols, rows)}
    s0, s1 = ar.tile(*ar.stand[0]), ar.tile(*ar.stand[1])
    tiles = [(x, y) for y in range(rows) for x in range(cols)]
    opens = [t for t in tiles if ar.passable(*t)]
    # gate 1: mirrored + reachable from both stands (normal field: portals and currents allowed)
    m["mirrored"] = [r[::-1].translate(str.maketrans("12st<>", "21ts><")) for r in grid] == list(grid)
    f0, f1 = ar.field(s0, False), ar.field(s1, False)
    m["unreachable"] = [t for t in opens if f0[t[1] * cols + t[0]] >= 1e9 or f1[t[1] * cols + t[0]] >= 1e9]
    # gate 2: the geometric route
    path, L = route_path(ar, s0, s1)
    m["route"] = L
    # arena 1: >= 2 routes, one through a current lane: the shortest through any current tile, and with every current
    # tile closed
    cur = [t for t in opens if ar.cur[t[1] * cols + t[0]] is not None]
    if cur:
        da, db = geo(ar, s0), geo(ar, s1)
        m["route_current"] = min(da.get(t, 1e9) + db.get(t, 1e9) for t in cur)
        m["route_no_current"] = geo(ar, s0, closed=set(cur)).get(s1, math.inf)
    else:
        m["route_current"] = m["route_no_current"] = L
    # gate 3/4: field costs (team 0; team 1 is the mirror)
    m["normal"] = f1[s0[1] * cols + s0[0]]
    fc0 = ar.field(s0, True)
    m["carrier"] = fc0[s1[1] * cols + s1[0]]
    m["ratio"] = m["carrier"] / m["normal"]
    m["C"] = captures(m["normal"], m["carrier"])
    m["normal_b"] = f0[s1[1] * cols + s1[0]]
    m["carrier_b"] = ar.field(s1, True)[s0[1] * cols + s0[0]]
    if ar.neutral:
        nt = ar.open_near(*ar.tile(*ar.neutral))
        m["neutral_home"] = fc0[nt[1] * cols + nt[0]]
    # gate 5: spawn safety
    m["spawn_d"] = sorted(round(sk.dist(*p, *ar.stand[t]) / sk.TILE, 2) for t in (0, 1) for p in ar.spawns[t])
    exposed, exposed_cl = [], []
    for t in (0, 1):
        home = ar.tile(*ar.stand[t])
        for p in ar.spawns[t]:
            sp = ar.tile(*p)
            for q in opens:
                if tdist(q, home) <= 6 or tdist(q, sp) <= 8:
                    continue
                if ar.los(*tc(q), *p):
                    exposed.append((sp, q))
                if ar.clear_line(*tc(q), *p):
                    exposed_cl.append((sp, q))
    m["spawn_exposed_los"], m["spawn_exposed"] = exposed, exposed_cl
    # gate 6: lines of fire along the route
    # both ways along the route: a shooter at the start of a stretch watches the runner go (or come) that far
    # (and over both teams' routes: the shortest route has ties, the mirror of one team's is the other's)
    st = []
    for pp in (path, route_path(ar, s1, s0)[0]):
        st += [(d, pp[i]) for d, i, _j in straight_stretches(ar, pp)]
        st += [(d, pp[::-1][i]) for d, i, _j in straight_stretches(ar, pp[::-1])]
    m["longest_stretch"] = max(s[0] for s in st)
    m["wisp_lane"] = [max((d for d, t in st if (t[0] < cols // 2) == (h == 0)), default=0.0) for h in (0, 1)]
    solid = [t for t in tiles if ar.solid[t[1] * cols + t[0]]]
    far = []
    for p in path:
        near = min(tdist(p, w) for w in solid if abs(w[0] - p[0]) <= 4 and abs(w[1] - p[1]) <= 4) \
            if any(abs(w[0] - p[0]) <= 4 and abs(w[1] - p[1]) <= 4 for w in solid) else 99
        if near > 4:
            far.append(p)
    m["no_cover"] = far
    near_enemy = [p for p in path if tdist(p, s1) <= BOLT_TILES]
    seen = [p for p in near_enemy if ar.los(*tc(p), *ar.stand[1])]
    m["cover_seen"] = len(seen) / len(near_enemy)
    m["path"] = path
    # gate 7: hazards
    holes = [t for t in tiles if ar.hole[t[1] * cols + t[0]]]
    spots = [s0, s1] + [ar.tile(*p) for t in (0, 1) for p in ar.spawns[t]]
    m["chasm_near_base"] = [h for h in holes for s in spots if tdist(h, s) <= 3]
    bad_cur = []
    for t in tiles:
        c = ar.cur[t[1] * cols + t[0]]
        if c is None:
            continue
        for k in range(1, 5):
            x, y = t[0] + c[0] * k, t[1] + c[1] * k
            if ar.wall(x, y):
                break
            if ar.hole[y * cols + x]:
                bad_cur.append(t)
                break
    m["current_to_chasm"] = bad_cur
    bad_ward = []
    for t in tiles:
        if not ar.ward[t[1] * cols + t[0]]:
            continue
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if ar.wall(t[0] + dx, t[1] + dy):
                continue  # not a face
            for k in range(1, 5):
                x, y = t[0] + dx * k, t[1] + dy * k
                if ar.wall(x, y):
                    break
                if ar.hole[y * cols + x]:
                    bad_ward.append(t)
                    break
    m["ward_to_chasm"] = bad_ward
    # (not a numbered gate, same spirit as 7) a skiff keeps its velocity through a portal stone: no chasm within 3
    # tiles of a stone, whichever way it comes out
    stones = [(i % cols, i // cols) for i in ar.portal]
    m["stone_to_chasm"] = [s for s in stones if any(tdist(s, h) <= 3 for h in holes)]
    # gate 8: pieces
    chars = "".join(grid)
    half = cols // 2
    m["pieces"] = {
        "currents": sum(chars.count(c) for c in "<>^v"),
        "wards_per_side": len(components([t for t in tiles if grid[t[1]][t[0]] == "%" and t[0] < half])),
        "portal_pairs": len({c for c in chars if c in sk.PORTALS}),
        "neutral": "n" in chars,
        "obelisks": len(ar.obelisks),
        "chasms": len(holes),
    }
    m["obelisk_d"] = sorted(round(min(sk.dist(*o, *ar.stand[0]), sk.dist(*o, *ar.stand[1])) / sk.TILE, 1)
                            for o in ar.obelisks)
    # gate 9: fields (T3b), CPU time of this thread (the shared Mac's load doesn't count). Built at map load are only
    # the 4 stand fields (normal + carrier, both stands: what every bot needs first); the rest of the fixed goal set
    # is built resumably, <= FIELD_POPS heap pops a tick (Arena.pump), so all_fields_ms is reported, not a load cost
    t0 = time.thread_time()
    a2 = sk.Arena(name)
    m["load_ms"] = (time.thread_time() - t0) * 1000
    m["goals"] = len(a2.goals)
    t0 = time.thread_time()
    for g in (s0, s1):
        for c in (False, True):
            a2.field(g, c)
    m["stand_fields_ms"] = (time.thread_time() - t0) * 1000
    t0 = time.thread_time()
    for g in a2.goals:
        for c in (False, True):
            a2.field(g, c)
    m["all_fields_ms"] = (time.thread_time() - t0) * 1000 + m["stand_fields_ms"]
    return m


def table(m) -> str:
    p = m["pieces"]
    rows = [
        ("size / mirrored / unreachable",
         f"{m['size'][0]} x {m['size'][1]} / {m['mirrored']} / {len(m['unreachable'])}"),
        ("route (36-48)", f"{m['route']:.1f}"),
        ("route via a current / with none", f"{m['route_current']:.1f} / {m['route_no_current']:.1f}"),
        ("normal / carrier",
         f"{m['normal']:.1f} / {m['carrier']:.1f} (team 2: {m['normal_b']:.1f} / {m['carrier_b']:.1f})"),
        ("ratio (<= 1.5)", f"{m['ratio']:.2f}"),
        ("C per 10 min (2-6)", f"{m['C']:.2f}"),
        ("neutral home (>= 15)", f"{m['neutral_home']:.1f}" if "neutral_home" in m else "-"),
        ("spawn d (3-6)", " ".join(f"{d:.1f}" for d in m["spawn_d"])),
        ("spawn exposed (clear_line / bolt los)", f"{len(m['spawn_exposed'])} / {len(m['spawn_exposed_los'])}"),
        ("longest stretch (<= 14)", f"{m['longest_stretch']:.1f}"),
        ("wisp lane per half (>= 10)", " / ".join(f"{w:.1f}" for w in m["wisp_lane"])),
        ("route tiles > 4 from a rampart", str(len(m["no_cover"]))),
        ("approach seen by the stand (<= 60%)", f"{m['cover_seen'] * 100:.0f}%"),
        ("chasm <= 3 of stand/spawn", str(len(m["chasm_near_base"]))),
        ("current -> chasm < 4 / ward / stone", f"{len(m['current_to_chasm'])} / {len(m['ward_to_chasm'])} / "
                                                   f"{len(m['stone_to_chasm'])}"),
        ("pieces", f"currents {p['currents']}, ward groups/side {p['wards_per_side']}, portal pairs "
                   f"{p['portal_pairs']}, neutral {p['neutral']}, obelisks {p['obelisks']}, chasm tiles {p['chasms']}"),
        ("obelisk d to nearest stand (>= 8)", " ".join(f"{d:.1f}" for d in m["obelisk_d"])),
        ("goals (<= 64) / Arena() load ms", f"{m['goals']} / {m['load_ms']:.1f}"),
        ("fields ms: 4 stand / all", f"{m['stand_fields_ms']:.1f} / {m['all_fields_ms']:.0f}"),
    ]
    w = max(len(r[0]) for r in rows)
    return "\n".join([f"== {m['name']} =="] + [f"  {k.ljust(w)}  {v}" for k, v in rows])


def show(grid, path=()):
    """The grid with the route drawn as '+' (for drawing; not used by the game)."""
    g = [list(r) for r in grid]
    for x, y in path:
        if g[y][x] == ".":
            g[y][x] = "+"
    return "\n".join("".join(r) for r in g)
