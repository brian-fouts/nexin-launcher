"""Skimmer Skirmish arena metrics (arena brief v2, docs/arcade/skimmer-skirmish.md "Gates"; was the step 11 brief). Formula and
BFS only: no simulation. Used by the tests (one metric table per arena) and by the level designer while drawing.

Units are tiles. V3 masks: paths (BFS, `Arena.passable`) treat walls and low walls as blocking; lines of fire use the
shot mask (`Arena.los`: walls block, low walls don't), which is looser than `Arena.clear_line` (a bot's steering line,
also blocked by low walls); both are reported where the brief names one."""
import heapq
import math
import time

from . import skimmer as sk
from .skimmer_maps import LOW_WALL, PENS, SPACE, WALL

STEPS = ((1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
         (1, 1, math.sqrt(2)), (1, -1, math.sqrt(2)), (-1, 1, math.sqrt(2)), (-1, -1, math.sqrt(2)))
# tiles a bot (the aspect-2.8 laptop screen) sees each side of its skiff: ~13.6 across, 4.85 down (map sightline gates)
HALF_SCREEN = (sk.BOT_SCREEN[0] / sk.TILE, sk.BOT_SCREEN[1] / sk.TILE)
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
            if ar.gate_against(cy * ar.cols + cx, dx, dy) or ar.gate_against(ny * ar.cols + nx, dx, dy):
                continue  # one-way walls: only their way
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
            if ar.gate_against(cy * ar.cols + cx, dx, dy) or ar.gate_against(ny * ar.cols + nx, dx, dy):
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


# a defender's DPS in the captures formula (Rules v2, owner rules 18-21, 28): the laser's mana-limited 30 DPS x the
# Normal hit chance at 8 tiles, plus the special charges earned while alive (skimmer.special_dps, no mines: rule 21)
LASER_DPS = sk.MANA_REGEN / sk.BOLT["mana"] * sk.BOLT["dmg"]  # 30: the mana regen pays for 2.5 shots a second
DEFENDER_DPS = LASER_DPS * sk.hit_chance("normal", 8 * sk.TILE) + sum(sk.special_dps().values())
RUN_SPEED = 0.9 * sk.SPEED  # runners out-run at 0.9 x the ship speed (owner rule 25: 96 px/s -> 86.4)
CARRY_SPEED = 0.9 * sk.SPEED * sk.CARRIER  # carriers at 0.9 x 52.8 = 47.52 px/s
MATCH_S = sk.MATCH_MIN * 60


def captures(normal, carrier, wait=5.0, attackers=3, dps=None):
    """Rules v2 "Captures per match" with the arena's route costs (arena brief v2, gate 4): captures per 10-minute
    match at a Respawn wait of `wait` s. Runners out-run at RUN_SPEED, carriers at CARRY_SPEED; defenders engaged
    1.5 x 20 / (15 + w), DEFENDER_DPS, escorts absorb 40%."""
    dps = DEFENDER_DPS if dps is None else dps
    cycle = normal * 32 / RUN_SPEED + 4 + wait
    lam = 1.5 * 20 / (15 + wait) * dps * 0.6 / 100
    return MATCH_S / 30 * (attackers * 60 / cycle * 0.3) * math.exp(-lam * carrier * 32 / CARRY_SPEED)


def edge(ar):
    """The platform edge (arena brief v2, "The platform edge"). Outside = space tiles 4-connected to the grid border;
    the main platform = the largest 4-connected group of the other tiles (a pen island floats apart). The outline's
    concave corners (a vertex with 3 of its 4 tiles on the main platform) come two per bay or spur, so features per
    half = concave corners in that half // 2; `tight` lists corner vertices one tile apart (an edge segment or gap
    under 2 tiles) and saddles (two tiles touching only diagonally): both must be empty for every feature >= 2 x 2."""
    cols, rows, grid = ar.cols, ar.rows, ar.grid
    border = [(x, y) for y in range(rows) for x in range(cols) if x in (0, cols - 1) or y in (0, rows - 1)]
    outside, stack = set(), [t for t in border if grid[t[1]][t[0]] == SPACE]
    outside.update(stack)
    while stack:
        x, y = stack.pop()
        for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= n[0] < cols and 0 <= n[1] < rows and n not in outside and grid[n[1]][n[0]] == SPACE:
                outside.add(n)
                stack.append(n)
    rest, groups = {(x, y) for y in range(rows) for x in range(cols)} - outside, []
    while rest:
        st, g = [rest.pop()], set()
        while st:
            t = st.pop()
            g.add(t)
            for n in ((t[0] + 1, t[1]), (t[0] - 1, t[1]), (t[0], t[1] + 1), (t[0], t[1] - 1)):
                if n in rest:
                    rest.remove(n)
                    st.append(n)
        groups.append(g)
    main = max(groups, key=len)
    corners, concave, tight = set(), [0, 0], []
    for vy in range(rows + 1):
        for vx in range(cols + 1):
            q = [(vx - 1, vy - 1) in main, (vx, vy - 1) in main, (vx - 1, vy) in main, (vx, vy) in main]
            n = sum(q)
            if n in (1, 3) or (n == 2 and q[0] == q[3]):
                corners.add((vx, vy))
            if n == 2 and q[0] == q[3]:
                tight.append(("saddle", vx, vy))
            if n == 3 and vx != cols / 2:
                concave[0 if vx < cols / 2 else 1] += 1
    for vx, vy in corners:
        for n in ((vx + 1, vy), (vx, vy + 1)):
            if n in corners:
                tight.append(("close", vx, vy))
    platform = sum(1 for r in grid for ch in r if ch != SPACE)
    return {
        "border_ok": all(grid[y][x] in SPACE + WALL for x, y in border),
        "platform_frac": platform / (cols * rows),
        "features": [c // 2 for c in concave],
        "tight": tight,
        "islands": [g for g in groups if g is not main],
        "windows": sum(1 for y in range(rows) for x in range(cols)
                       if grid[y][x] == SPACE and (x, y) not in outside),
    }


def bounce_violations(ar, reach=BOLT_TILES):
    """Gate 6: bank shots off a bounce wall into a base zone (open tiles within 6 tiles of a stand, spawns included)
    from outside it. For each bounce-wall face (a side of a `%` tile on an open tile), reflect each zone tile B across
    the face line (B'); a violation is an open tile S outside that zone where S -> B' crosses the face, both legs are
    clear on the shot mask and |S B'| <= `reach` tiles. Returns [(S, B, face)]."""
    T = sk.TILE
    cols = ar.cols
    zones = []
    for t in (0, 1):
        z = {(x, y) for y in range(ar.rows) for x in range(cols)
             if ar.passable(x, y) and tdist((x, y), ar.tile(*ar.stand[t])) <= 6}
        z |= {ar.tile(*p) for p in ar.spawns[t]}
        zones.append(z)
    faces = []  # owner rule 37: the faces of each bounce wall's thin bars, not of its tile
    for y in range(ar.rows):
        for x in range(cols):
            i = y * cols + x
            if not ar.ward[i]:
                continue
            for (rx, ry, rw, rh) in ar.bars[i]:
                for a, b, nrm in (((rx, ry), (rx, ry + rh), (-1, 0)), ((rx + rw, ry), (rx + rw, ry + rh), (1, 0)),
                                  ((rx, ry), (rx + rw, ry), (0, -1)), ((rx, ry + rh), (rx + rw, ry + rh), (0, 1))):
                    mx, my = (a[0] + b[0]) / 2 + nrm[0] * 0.5, (a[1] + b[1]) / 2 + nrm[1] * 0.5
                    if not ar.in_wall(mx, my):  # a side inside the joined line is no face
                        faces.append((a, b, nrm))
    out = []
    R = reach * T
    for (a, b, nrm) in faces:
        for zi, zone in enumerate(zones):
            for B in zone:
                bx, by = tc(B)
                if nrm[0]:
                    bpx, bpy = 2 * a[0] - bx, by
                    if (bx - a[0]) * nrm[0] <= 0:
                        continue  # B behind the face
                else:
                    bpx, bpy = bx, 2 * a[1] - by
                    if (by - a[1]) * nrm[1] <= 0:
                        continue
                fxm, fym = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
                if math.hypot(bpx - fxm, bpy - fym) > R:
                    continue
                r = reach + 1
                cx0, cy0 = int(bpx // T), int(bpy // T)
                for sy in range(cy0 - r, cy0 + r + 1):
                    for sx in range(cx0 - r, cx0 + r + 1):
                        if (sx, sy) in zone or not ar.passable(sx, sy):
                            continue
                        sxp, syp = tc((sx, sy))
                        if math.hypot(sxp - bpx, syp - bpy) > R:
                            continue
                        if ((sxp - a[0]) * nrm[0] + (syp - a[1]) * nrm[1]) <= 0:
                            continue  # S behind the face
                        # where S -> B' crosses the face line
                        if nrm[0]:
                            if sxp == bpx:
                                continue
                            u = (a[0] - sxp) / (bpx - sxp)
                            px, py = a[0], syp + u * (bpy - syp)
                            if not (a[1] < py < b[1]):
                                continue
                        else:
                            if syp == bpy:
                                continue
                            u = (a[1] - syp) / (bpy - syp)
                            px, py = sxp + u * (bpx - sxp), a[1]
                            if not (a[0] < px < b[0]):
                                continue
                        hx, hy = px + nrm[0] * 0.5, py + nrm[1] * 0.5
                        if ar.los(sxp, syp, hx, hy) and ar.los(hx, hy, bx, by):
                            out.append(((sx, sy), B, (a, b)))
    return out


def pens(ar):
    """Gate 9: per team, the pen's size (w, h of its tiles, which must fill that rectangle), whether every tile next
    to it (8-way) is a wall or space (closed), its least distance to its own stand (tiles), and whether it lies behind
    its own spawns (farther from the enemy stand than every own spawn)."""
    out = []
    for t in (0, 1):
        ts = [ar.tile(*p) for p in ar.pens[t]]
        xs, ys = [p[0] for p in ts], [p[1] for p in ts]
        w, h = max(xs) - min(xs) + 1, max(ys) - min(ys) + 1
        tset = set(ts)
        closed = all(ar.grid[y + dy][x + dx] in WALL + SPACE + PENS[t]
                     for x, y in ts for dx in (-1, 0, 1) for dy in (-1, 0, 1)
                     if 0 <= x + dx < ar.cols and 0 <= y + dy < ar.rows and (x + dx, y + dy) not in tset)
        home, enemy = ar.tile(*ar.stand[t]), ar.tile(*ar.stand[1 - t])
        mid = (sum(xs) / len(xs), sum(ys) / len(ys))
        behind = all(abs(mid[0] - enemy[0]) > abs(ar.tile(*p)[0] - enemy[0]) for p in ar.spawns[t])
        out.append({"size": (w, h), "rect": len(ts) == w * h, "closed": closed,
                    "stand_d": min(tdist(p, home) for p in ts), "behind": behind,
                    "open": [p for p in ts if ar.passable(*p)]})
    return out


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
    m["mirrored"] = [r[::-1].translate(str.maketrans("12st<>[]EW", "21ts><][WE")) for r in grid] == list(grid)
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
    m["C0"], m["C30"] = captures(m["normal"], m["carrier"], 0), captures(m["normal"], m["carrier"], 30)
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
    # gate 7 (falls) is gone in v2: no holes, nothing to fall into (owner 2026-12-13)
    holes = [t for t in tiles if grid[t[1]][t[0]] == LOW_WALL]
    # gate 8: pieces
    chars = "".join(grid)
    half = cols // 2
    m["pieces"] = {
        "currents": sum(chars.count(c) for c in "<>^v"),
        "wards_per_side": len(components([t for t in tiles if grid[t[1]][t[0]] == "%" and t[0] < half])),
        "portal_pairs": len({c for c in chars if c in sk.PORTALS}),
        "neutral": "n" in chars,
        "obelisks": len(ar.obelisks),
        "low_walls": len(holes),
    }
    m["edge"] = edge(ar)
    m["bounce"] = bounce_violations(ar)
    m["pens"] = pens(ar)
    m["on_route"] = [p for p in path if ar.pen_of[p[1] * cols + p[0]]]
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
    """The per-arena gate table (arena brief v2, gates 1-10; gate 11 is printed by the bot tests)."""
    p, e = m["pieces"], m["edge"]
    pen = m["pens"][0]
    rows = [
        ("1 size / mirrored / unreachable",
         f"{m['size'][0]} x {m['size'][1]} / {m['mirrored']} / {len(m['unreachable'])}"),
        ("1 edge: border ~/# / platform (<= 90%) / bays+spurs per half (>= 3) / tight / windows",
         f"{e['border_ok']} / {e['platform_frac'] * 100:.0f}% / {e['features'][0]} {e['features'][1]} / "
         f"{len(e['tight'])} / {e['windows']} tiles"),
        ("2 route (36-48)", f"{m['route']:.1f}"),
        ("3 normal / carrier / ratio (<= 1.5)",
         f"{m['normal']:.1f} / {m['carrier']:.1f} / {m['ratio']:.2f} (team 2: {m['normal_b']:.1f} / "
         f"{m['carrier_b']:.1f})"),
        ("4 C(0) / C(5) (2-6) / C(30)", f"{m['C0']:.2f} / {m['C']:.2f} / {m['C30']:.2f}"),
        ("4 neutral home (>= 15)", f"{m['neutral_home']:.1f}" if "neutral_home" in m else "-"),
        ("5 spawn d (3-6)", " ".join(f"{d:.1f}" for d in m["spawn_d"])),
        ("5 tiles exposed to a spawn (shot mask / drive line)",
         f"{len(m['spawn_exposed_los'])} / {len(m['spawn_exposed'])}"),
        ("6 bounce-wall bank shots into a base zone", str(len(m["bounce"]))),
        ("7 longest stretch (<= 14) / seeker lane per half (>= 10)",
         f"{m['longest_stretch']:.1f} / " + " ".join(f"{w:.1f}" for w in m["wisp_lane"])),
        ("7 route tiles > 4 from # or % / approach seen by the stand (<= 60%)",
         f"{len(m['no_cover'])} / {m['cover_seen'] * 100:.0f}%"),
        ("8 pieces", f"conveyor tiles {p['currents']}, bounce-wall groups/side {p['wards_per_side']}, teleporter "
                     f"pairs {p['portal_pairs']}, neutral {p['neutral']}, switches {p['obelisks']}, low-wall tiles "
                     f"{p['low_walls']}"),
        ("8 switch d to nearest stand", " ".join(f"{d:.1f}" for d in m["obelisk_d"])),
        ("9 pen: size / closed / island / d to stand (>= 3) / behind spawns / on route",
         f"{pen['size'][0]} x {pen['size'][1]} / {pen['closed']} / {len(e['islands'])} islands / "
         f"{pen['stand_d']:.1f} / {pen['behind']} / {len(m['on_route'])}"),
        ("10 goals (<= 64) / load + 4 stand fields ms (<= 50) / all fields ms",
         f"{m['goals']} / {m['load_ms'] + m['stand_fields_ms']:.1f} / {m['all_fields_ms']:.0f}"),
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


# ------------------------------------------------------------------------------------------------ flag forts (step 8)
# Step 8 brief "Flag forts" (rule 41, gates F1-F6): firing slits (one-way walls) round each flag stand. Team 0's forts;
# team 1 is the mirror. BFS and DDA only, cached once per arena.
GRENADE_TILES = 7  # the grenade's throw reach the brief counts with (tiles)
NEST_R = 2.5
FRONT = 0.75  # the front point: the slit centre + this many tiles along its way
BACK = 0.6  # the back face point: the slit centre - this many tiles along its way
NEST_DEPTH = 2.0
_FORTS: dict = {}


def fort_metrics(ar):
    """Per team-0 one-way wall (the fort slits and the rule-40 back doors): its nest, covered tiles, F3 grenade reach
    and F4 depth; per fort: F5 route coverage. Fort slits are the arena's `FORTS` entry; every other team-0 gate is a
    back door (it counts toward nothing but its cover, which the F5 total includes, as the brief's 'today' figure)."""
    key = (ar.name, tuple(ar.grid))
    if key in _FORTS:
        return _FORTS[key]
    from .skimmer_maps import FORTS
    T, cols = sk.TILE, ar.cols
    s0, s1 = ar.tile(*ar.stand[0]), ar.tile(*ar.stand[1])
    fort = set(FORTS.get(ar.name, {}))
    gates = sorted(((i % cols, i // cols), g[0]) for i, g in ar.gate.items() if i % cols < cols // 2)
    opens = [(x, y) for y in range(ar.rows) for x in range(cols) if ar.passable(x, y)]
    reach = ar.field(s0, False)  # the enemy attacks toward our stand: tiles from which it can get there
    hx, hy = HALF_SCREEN
    slits = []
    for S, w in gates:
        sc = tc(S)
        front = (sc[0] + FRONT * w[0] * T, sc[1] + FRONT * w[1] * T)
        back = (S[0] - BACK * w[0], S[1] - BACK * w[1])
        side = lambda t, S=S, w=w: (t[0] - S[0]) * w[0] + (t[1] - S[1]) * w[1]  # noqa: E731
        nest = [t for t in opens if side(t) < 0 and tdist(t, S) <= NEST_R and ar.ray(*tc(t), *front, shot=True) is None]
        covered = {A for A in opens if side(A) > 0 and any(
            tdist(n, A) <= BOLT_TILES and ar.ray(*tc(n), *tc(A), shot=True) is None for n in nest)}
        slits.append({"tile": S, "way": w, "fort": S in fort, "nest": nest, "covered": covered,
                      "depth": max((tdist(t, back) for t in nest), default=0.0),
                      "side": side})
    any_cov = set().union(*(s["covered"] for s in slits)) if slits else set()

    def lob(A, D):
        return tdist(A, D) <= GRENADE_TILES and abs(A[0] - D[0]) <= hx and abs(A[1] - D[1]) <= hy
    for s in slits:
        att = [A for A in opens if s["side"](A) > 0 and A not in s["covered"] and reach[A[1] * cols + A[0]] < 1e9]
        free = [A for A in att if A not in any_cov]
        s["reached"] = sum(1 for D in s["nest"] if any(lob(A, D) for A in att))
        s["free"] = sum(1 for D in s["nest"] if any(lob(A, D) for A in free))
        del s["side"]
    route = [p for p in route_path(ar, s1, s0)[0] if tdist(p, s0) <= BOLT_TILES]
    out = {"slits": slits, "route": len(route), "route_covered": sum(1 for p in route if p in any_cov),
           "route_covered_doors": sum(1 for p in route if any(p in s["covered"] for s in slits if not s["fort"]))}
    _FORTS[key] = out
    return out


def fort_table(name) -> str:
    """The fort table (step 8 brief, Done means 2): per slit way, nest, F3 reached / nest and no-slit share, F4 depth;
    per fort F5 covered / route tiles."""
    ar = sk.Arena(name)
    fm = fort_metrics(ar)
    ways = {(1, 0): "E", (-1, 0): "W", (0, -1): "N", (0, 1): "S"}
    lines = [f"== {name} forts (team 0; team 1 mirrored) ==",
             "  slit      kind  way  nest  F3 reached/nest  F3 no-slit share  F4 depth (<= 2)"]
    for s in fm["slits"]:
        n = len(s["nest"])
        lines.append(f"  {str(s['tile']):9} {'fort' if s['fort'] else 'door':5} {ways[s['way']]:4} {n:4}  "
                     f"{s['reached']:>6} / {n:<6}   {(s['free'] / n if n else 0) * 100:13.0f}%   {s['depth']:.2f}")
    lines.append(f"  F5 route tiles within {BOLT_TILES} of the stand covered: {fm['route_covered']} / {fm['route']} "
                 f"({fm['route_covered'] / fm['route'] * 100:.0f}%; back doors alone {fm['route_covered_doors']})")
    return "\n".join(lines)
