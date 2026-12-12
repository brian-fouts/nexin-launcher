"""Bling My Grunt map layouts per player count: the step 4 spec (plan 2026-12-11, docs/arcade/bling-my-grunt.md
"Step 4 layout spec"), as data plus pure geometry/economy math. bling.py (step 5) builds its maps (bling.Map) and
constants from it. Stdlib only, no game state, no simulation.

Coordinates are map units, origin top left, like bling.py. Every plot is a PLOT-sided walled square with a GATE gap
mid-side (WALL thick); its Garage sits at the plot centre. Plots stand on open ground (no corridor grid, no middle
plot); EDGE units from the outermost plot to the map edge."""
import heapq
import math

PLOT, WALL, GATE, EDGE = 950, 26, 170, 300
R = 11  # grunt radius (bling.R): nav hops must clear walls by this much
GATE_IN, GATE_OUT, CORNER_OUT = 60, 75, 75  # nav waypoints: just inside / outside each gate, outside each plot corner

# view rule (tech B8): the short screen side shows 1100 / zoom units; the client caps the long side at 21:9
VIEW_UNITS, ASPECT_MAX = 1100, 2.37
FOOT_X, FOOT_Y, MARGIN = 450, 500, 100  # Garage as drawn incl. name/HP bar (blingInput GARAGE_HIT 400 x 456) + margin

SPEED0, SPEED_PER_LV = 75, 4  # grunt move speed (bling.GRUNT, move_speed track)
MUSTER = 10.0  # s: both sides have 5 grunts by then (spawn 2.5 s)

_H = 2771  # 1600 * sqrt(3), rounded: the hexagon's row offset

# layout name -> (MIN_ZOOM, Garage centres relative to the map centre, in seat order)
LAYOUTS = {
    "pair": (0.8, [(-1100, -1100), (1100, 1100)]),
    "triangle": (0.9, [(0, -1516), (1750, 1516), (-1750, 1516)]),
    # owner 2026-12-12: "the layout is a grid" (was a diamond): a 2 x 2 grid at ring8's pitch and zoom, clockwise
    "grid4": (1.0, [(-1600, -1600), (1600, -1600), (1600, 1600), (-1600, 1600)]),
    "hexagon": (1.0, [(-1600, -_H), (1600, -_H), (3200, 0), (1600, _H), (-1600, _H), (-3200, 0)]),
    "ring8": (1.0, [(-3200, -3200), (0, -3200), (3200, -3200), (3200, 0), (3200, 3200), (0, 3200), (-3200, 3200),
                    (-3200, 0)]),
}
# final player count (humans + bots at begin()) -> layout; 5 and 7 leave one random plot empty (its walls stay)
FOR_COUNT = {1: "pair", 2: "pair", 3: "triangle", 4: "grid4", 5: "hexagon", 6: "hexagon", 7: "ring8", 8: "ring8"}

# retuned constants (step 4 economy and anti-turtling; bling.py today in brackets)
INCOME = 5.0  # [4.0] gold a second
KILL_PAY = 1.8  # [1] grunt bounty = round(KILL_PAY * (BOUNTY_GRUNT 10 + victim's total levels))
GARAGE_HP = 3000  # [3000] at 0 levels; max HP = GARAGE_HP * (1 + owner levels / 20), current HP rises with the max
SIGHT_GARAGE = 700  # [380] >= half the plot diagonal + 25: the Garage sees raiders anywhere in its yard
TIME_LIMIT_MIN = 20  # [20]


def garage_bounty(victim_levels):
    """[300 flat] gold for destroying a Garage."""
    return 300 + 20 * victim_levels


def garage_max_hp(owner_levels):
    return GARAGE_HP * (1 + owner_levels / 20)


def layout(name):
    """Everything step 5 needs for one layout: SIZE, centres in map coordinates, plot rects, walls, view numbers."""
    zoom, rel = LAYOUTS[name]
    xs, ys = [c[0] for c in rel], [c[1] for c in rel]
    size = max(max(xs) - min(xs), max(ys) - min(ys)) + PLOT + 2 * EDGE
    # centre the layout's bounding box in the square map
    ox, oy = size / 2 - (max(xs) + min(xs)) / 2, size / 2 - (max(ys) + min(ys)) / 2
    centres = [(x + ox, y + oy) for x, y in rel]
    plots = [(cx - PLOT / 2, cy - PLOT / 2, PLOT, PLOT) for cx, cy in centres]
    walls = [w for p in plots for w in plot_walls(p)]
    vs = VIEW_UNITS / zoom
    return {"name": name, "min_zoom": zoom, "view_short": vs, "view_long": ASPECT_MAX * vs, "size": size,
            "centres": centres, "plots": plots, "walls": walls}


def plot_walls(rect):
    """Each side: two wall pieces with a GATE-wide gap in the middle (as bling.plot_walls)."""
    x, y, w, h = rect
    side = (PLOT - GATE) / 2
    return [
        (x, y, side, WALL), (x + side + GATE, y, side, WALL),
        (x, y + h - WALL, side, WALL), (x + side + GATE, y + h - WALL, side, WALL),
        (x, y, WALL, side), (x, y + side + GATE, WALL, side),
        (x + w - WALL, y, WALL, side), (x + w - WALL, y + side + GATE, WALL, side),
    ]


def gap(lay):
    """Smallest wall-to-wall distance between two plots (axis-aligned squares)."""
    best = math.inf
    for i, (ax, ay, _, _) in enumerate(lay["plots"]):
        for bx, by, _, _ in lay["plots"][i + 1:]:
            gx, gy = max(0.0, abs(ax - bx) - PLOT), max(0.0, abs(ay - by) - PLOT)
            best = min(best, math.hypot(gx, gy))
    return best


def separation_spare(lay):
    """Smallest spare (beyond MARGIN) over every Garage pair of the separation rule
    |dx| >= view_long + FOOT_X + MARGIN  or  |dy| >= view_short + FOOT_Y + MARGIN (one axis is enough)."""
    need_x, need_y = lay["view_long"] + FOOT_X + MARGIN, lay["view_short"] + FOOT_Y + MARGIN
    c = lay["centres"]
    return min(max(abs(a[0] - b[0]) - need_x, abs(a[1] - b[1]) - need_y)
               for i, a in enumerate(c) for b in c[i + 1:])


def seg_clear(x1, y1, x2, y2, rects, pad=R):
    """True when a body of radius `pad` walks straight from (x1, y1) to (x2, y2) without touching a rect."""
    dx, dy = x2 - x1, y2 - y1
    for rx, ry, rw, rh in rects:
        t0, t1 = 0.0, 1.0
        for p, d, lo, hi in ((x1, dx, rx - pad, rx + rw + pad), (y1, dy, ry - pad, ry + rh + pad)):
            if d == 0:
                if not lo < p < hi:
                    t0, t1 = 1.0, 0.0
                    break
            else:
                ta, tb = sorted(((lo - p) / d, (hi - p) / d))
                t0, t1 = max(t0, ta), min(t1, tb)
                if t0 >= t1:
                    break
        if t0 < t1:
            return False
    return True


def nav_nodes(lay):
    """13 waypoints a plot: centre (= Garage, node 13 * seat), in/out of each gate, outside each corner."""
    nodes = []
    for cx, cy in lay["centres"]:
        nodes.append((cx, cy))
        for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
            gx, gy = cx + dx * PLOT / 2, cy + dy * PLOT / 2
            nodes.append((gx - dx * GATE_IN, gy - dy * GATE_IN))
            nodes.append((gx + dx * GATE_OUT, gy + dy * GATE_OUT))
        for sx in (-1, 1):
            for sy in (-1, 1):
                nodes.append((cx + sx * (PLOT / 2 + CORNER_OUT), cy + sy * (PLOT / 2 + CORNER_OUT)))
    return nodes


def nav_cut(lay):
    """Longest straight hop considered: 1.5 x the nearest Garage pitch (step 5 replaces `d < PLOT + GAP`)."""
    c = lay["centres"]
    return 1.5 * min(math.dist(a, b) for i, a in enumerate(c) for b in c[i + 1:])


def nav_graph(lay):
    nodes, cut = nav_nodes(lay), nav_cut(lay)
    # bbox prefilter: only the walls of plots a hop's bounding box touches (tech B9: build <= 200 ms)
    boxes = [((px - R, py - R, px + pw + R, py + ph + R), lay["walls"][8 * k:8 * k + 8])
             for k, (px, py, pw, ph) in enumerate(lay["plots"])]
    adj = [[] for _ in nodes]
    for a in range(len(nodes)):
        (ax, ay) = nodes[a]
        for b in range(a + 1, len(nodes)):
            (bx, by) = nodes[b]
            d = math.dist(nodes[a], nodes[b])
            if d >= cut:
                continue
            walls = [w for (x0, y0, x1, y1), ws in boxes if x0 < max(ax, bx) and min(ax, bx) < x1
                     and y0 < max(ay, by) and min(ay, by) < y1 for w in ws]
            if seg_clear(ax, ay, bx, by, walls):
                adj[a].append((b, d))
                adj[b].append((a, d))
    return nodes, adj


def shortest(adj, src):
    best = [math.inf] * len(adj)
    best[src] = 0.0
    q = [(0.0, src)]
    while q:
        d, u = heapq.heappop(q)
        if d > best[u]:
            continue
        for v, w in adj[u]:
            if d + w < best[v]:
                best[v] = d + w
                heapq.heappush(q, (d + w, v))
    return best


def walk_matrix(lay):
    """Nav-path length Garage centre -> Garage centre for every seat pair."""
    nodes, adj = nav_graph(lay)
    n = len(lay["centres"])
    rows = []
    for i in range(n):
        best = shortest(adj, 13 * i)
        rows.append([best[13 * j] for j in range(n)])
    return rows


def walk_s(length, speed_lv=0):
    return length / (SPEED0 + SPEED_PER_LV * speed_lv)


# ---------------------------------------------------------------- economy and siege (formulas from the brief)
REGROW, FIGHT = 12.5, 15.0  # s: army regrow (5 grunts x 2.5 s), a fight


def duty(walk):
    return (REGROW + FIGHT) / (REGROW + walk + FIGHT)


def levels_for(gold):
    """Total levels (all 8 tracks) that `gold` buys when spread evenly (mean base cost 42.5, x1.17 a level)."""
    return 8 * math.log(1 + gold / 2000) / math.log(1.17)


def gold_by(walk, t=600.0, income=INCOME, kill_pay=KILL_PAY, start=150.0, dt=0.1):
    """(total levels, kill share of earned gold) at time t: dG/dt = income + 0.4 duty kill_pay (10 + L(G)),
    victims as blinged as the killer (symmetric free-for-all). Euler on the formula, not a game simulation."""
    g, kills, k = start, 0.0, 0.4 * duty(walk) * kill_pay
    for _ in range(int(t / dt)):
        kg = k * (10 + levels_for(g)) * dt
        kills += kg
        g += kg + income * dt
    return levels_for(g), kills / (g - start)


ARMY0_DPS = 6 * 12 / 1.1  # COUNT0 grunts at level 0


def siege_lv0(walk_home):
    """Undefended Garage, level-0 army: time to kill / time for the defender to walk home (+5 s to react)."""
    return (GARAGE_HP / ARMY0_DPS) / (walk_home + 5)


def hold_tower_barricade():
    """s a barricade (700 HP) + one tower on the facing gate hold a level-0 army: barricade, tower kills 2 grunts in
    ~10 s, then 4 grunts on the Garage."""
    return 700 / ARMY0_DPS + 10 + GARAGE_HP / (4 * 12 / 1.1)


def siege_lv(levels_total, path):
    """Minute-10 army (levels spread evenly) vs a Garage whose owner has the same levels, defender walking home at
    the same move speed."""
    per = levels_total / 8
    count = 6 + per
    dps = count * (12 + 3 * per) / (1.1 / (1 + 0.06 * per))
    t_kill = garage_max_hp(levels_total) / dps
    return t_kill / (path / (SPEED0 + SPEED_PER_LV * per) + 5)


def table():
    """The spec table per player count (the doc's numbers come from this)."""
    out = {}
    for n in range(2, 9):
        lay = layout(FOR_COUNT[n])
        seats = lay["centres"][:n]  # 5/7: any one seat empty; the hexagon/ring is symmetric enough that nearest holds
        wm = walk_matrix(lay)
        k = len(lay["centres"])
        near = min(min(wm[i][j] for j in range(k) if j != i) for i in range(k))
        far = max(max(row) for row in wm)
        lv, share = gold_by(walk_s(near))
        out[n] = {"layout": lay["name"], "size": lay["size"], "min_zoom": lay["min_zoom"],
                  "view_short": round(lay["view_short"]), "gap": round(gap(lay)),
                  "spare": round(separation_spare(lay)), "nodes": 13 * k, "seats": len(seats),
                  "nearest": round(near), "farthest": round(far),
                  "walk0": round(walk_s(near), 1), "walk10": round(walk_s(near, 10), 1),
                  "far0": round(walk_s(far), 1),
                  "clash_both": round(MUSTER + walk_s(near) / 2), "clash_one": round(MUSTER + walk_s(near)),
                  "clash_bound": round(MUSTER + walk_s(near) + 10),
                  "levels10": round(lv, 1), "kill_share": round(share, 2),
                  "siege0": round(siege_lv0(walk_s(near)), 2), "siege10": round(siege_lv(lv, near), 2)}
    return out


if __name__ == "__main__":
    for n, row in table().items():
        print(n, row)
    print("hold (tower + barricade):", round(hold_tower_barricade()), "s")
