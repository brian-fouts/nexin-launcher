"""Bling My Grunt: free-for-all base wars (docs/arcade/bling-my-grunt.md), rebuilt to the owner's spec (2026-12-07):

- "grunt upgrades include: attack speed, move speed, armor, health, health regen rate, number of units, attack damage,
  splash damage" - eight tracks, "every upgrade should have, lets say 20 levels", and "each grunt upgrade must be
  visually shown as a modification to the base character" (the client dresses every grunt you own by your levels).
- "there are also buildings that can be placed, such as barracades to keep enemies out of your base, and towers to
  defend enemies that are attacking your base".
- "you get gold for upgrades as a distribution over time (passive) and you get gold from killing other grunts and
  buildings".
- "you will need to implement fog of war, and the grid layout": walled base plots with a gate in every wall. Since the
  owner's 2026-12-11 feedback ("the map is way to crowded ... garages need to be much further apart. only 1 should be
  on the map at the same time") the plots are 950 across on open ground, one layout per player count
  (bling_layouts.py: pair, triangle, diamond, hexagon, ring of 8), no middle plot and no Bouncer, and no two Garages
  ever fit in one view at the layout's min zoom. Positions are continuous; grunts route through the gates.

Your Garage spawns grunts up to your grunt count; you never micro them, you point them (rally). Last Garage standing
wins; on time, most kills."""
import heapq
import math

from . import bling_layouts as L
from . import route
from .base import BaseGame, circle_rect_push, clamp, dist, num, r1

TICK = 20
# the scoreboard's columns (Tab / Scores in game and the game-over table; plan 2026-12-11 step 3): key, header
SCORE_COLS = [["st", "Status"], ["hp", "Garage %"], ["n_units", "Grunts"], ["k", "Kills"], ["lost", "Lost"],
              ["gk", "Garages"], ["bling", "Bling lv"]]
# the map (plan 2026-12-11 step 5, the step 4 layout spec in bling_layouts.py): walled PLOT-sided base plots on open
# ground, one layout per player count, chosen and seated at begin(); WALL thick, a GATE gap mid-side
PLOT, WALL, GATE = L.PLOT, L.WALL, L.GATE
# buildings drawn 1.25x (owner 2026-12-09, art brief castle-buildings.md "Size"): collision grows with the drawing
# Garage max HP = GARAGE_HP x (1 + owner levels / 20) (step 4 anti-turtling); current HP rises with the max
GARAGE_HP, GARAGE_R = L.GARAGE_HP, 62.5
R = 11  # a grunt's radius
ROAD_STUB = 190  # a worn path runs this far straight out of a gate before its first (rounded) turn
# feedback 0a0c63eb (G2): the yard your grunts defend is the plot plus a band outside its walls and each gate's road
# stub. The band: a raider hits a barricade standing against the wall from up to 56 + 26 - 40 = 42 u outside it
YARD_BAND = 52
GRUNT = dict(hp=120, dmg=12, speed=75, range=26, cd=1.1, armor=0)
# feedback 0a0c63eb step 3 brief (GD6): a grunt picks the nearest enemy within AGGRO (half a 950 yard; < half the
# view's short side, so every fight it picks is on your screen) that its owner sees this tick
AGGRO = 475
# fog of war: what you see round your things (garage 380 -> 700 in step 5: it sees raiders anywhere in its yard);
# grunt 230 -> 300 in G3: equal to tower sight, more than tower range 240, so a marching army sees a tower first
SIGHT = dict(grunt=300, tower=300, barricade=120, garage=L.SIGHT_GARAGE)
START_GOLD = 150
INCOME = L.INCOME  # gold a second, for everyone still in (4 -> 5 with the longer walks, step 4)
SPAWN_EVERY = 2.5
MAX_LEVEL = 20
TRACKS = {  # slot: (label, base cost, what one level does)
    "atk_speed": ("Attack speed", 40, "+6% attacks a second"),
    "move_speed": ("Move speed", 30, "+4 speed"),
    "armor": ("Armor", 40, "+1 armor"),
    "health": ("Health", 40, "+25 health"),
    "regen": ("Regeneration", 30, "+0.6 health a second"),
    "count": ("More grunts", 60, "+1 grunt"),
    "damage": ("Damage", 45, "+3 damage"),
    "splash": ("Splash", 55, "hits around the target (+8 reach, +2% damage)"),
}
COUNT0 = 6
BUILDINGS = {
    "barricade": dict(cost=35, hp=700, w=112, h=28, label="Barricade", bounty=12),
    "tower": dict(cost=120, hp=650, r=28, label="Tower", bounty=45, dmg=24, range=240, cd=1.0),
}
BOUNTY_GRUNT, KILL_PAY = 10, L.KILL_PAY  # a grunt pays round(KILL_PAY x (BOUNTY_GRUNT + its owner's levels))
GARAGE_UNDER_ATTACK = 10.0  # s between "Your Garage is under attack" events per player
# plan 2026-12-08 step 3 (tech S1-S3): queued orders, a spatial grid, staggered retargeting
RETARGET_TICKS = 5  # a grunt looks for a new target at most every 0.25 s (20 Hz), staggered by id
# GD7: a grunt off its route chases until it is this far from where it left its route or spot (its "leave" point),
# then goes back; AGGRO + 237 u, so a target that steps back is still finished. Not at home: yard defence is unleashed
LEASH = 712
CELL = 260  # the unit and building grids (BG1: decoupled from AGGRO; near() scans as many rings as the reach needs)
ARRIVE = 20  # reached a queued waypoint (each grunt aims at its own spot round it)
OB_CELL = 100  # the obstacle grid (walls + barricades) for pushing grunts out
CROWD = 24  # the crowd grid (own grunts don't stack)
PATH_POINTS = 640  # snapshot budget: queued path points per player (tech S3: <= 30 KB per client)


def cost(slot, level):
    return int(TRACKS[slot][1] * 1.17 ** level)


def splash_at(lv):
    """(reach, share of the hit) at splash level `lv`."""
    return (8 * lv + 16, 0.25 + 0.02 * lv) if lv else (0, 0.0)


def armor_cut(armor):
    """Warcraft-style armour: each point takes off a little less than the last."""
    return 0.06 * armor / (1 + 0.06 * armor)


def track_text(slot, lv):
    """What `slot` at level `lv` means for one grunt, in words (the shop tooltip shows level and level + 1)."""
    if slot == "atk_speed":
        return f"{(1 + 0.06 * lv) / GRUNT['cd']:.2f} attacks a second"
    if slot == "move_speed":
        return f"speed {GRUNT['speed'] + 4 * lv}"
    if slot == "armor":
        a = GRUNT["armor"] + lv
        return f"{a} armor (-{round(100 * armor_cut(a))}% damage)"
    if slot == "health":
        return f"{GRUNT['hp'] + 25 * lv} health"
    if slot == "regen":
        return f"{0.6 * lv:.1f} health a second"
    if slot == "count":
        return f"{COUNT0 + lv} grunts"
    if slot == "damage":
        return f"{GRUNT['dmg'] + 3 * lv} damage"
    if slot == "splash":
        r, k = splash_at(lv)
        return f"{round(100 * k)}% of the hit within {r}" if lv else "no splash"
    raise KeyError(slot)


def seg_point_dist(x1, y1, x2, y2, px, py):
    """Distance from (px, py) to the segment (x1, y1)-(x2, y2)."""
    dx, dy = x2 - x1, y2 - y1
    t = clamp(((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy or 1), 0.0, 1.0)
    return dist(x1 + t * dx, y1 + t * dy, px, py)


def seg_clear(x1, y1, x2, y2, rects, pad=R):
    """True when a body of radius `pad` can walk straight from (x1, y1) to (x2, y2) without touching any rect
    (segment vs each rect grown by `pad`, exact slab test; a bounding-box check skips most rects)."""
    lx, hx = (x1, x2) if x1 < x2 else (x2, x1)
    ly, hy = (y1, y2) if y1 < y2 else (y2, y1)
    dx, dy = x2 - x1, y2 - y1
    for (rx, ry, rw, rh) in rects:
        ax0, ax1, ay0, ay1 = rx - pad, rx + rw + pad, ry - pad, ry + rh + pad
        if ax1 <= lx or ax0 >= hx or ay1 <= ly or ay0 >= hy:
            continue
        t0, t1 = 0.0, 1.0
        if dx == 0:
            if not ax0 < x1 < ax1:
                continue
        else:
            ta, tb = (ax0 - x1) / dx, (ax1 - x1) / dx
            if ta > tb:
                ta, tb = tb, ta
            t0, t1 = max(t0, ta), min(t1, tb)
            if t0 >= t1:
                continue
        if dy == 0:
            if not ay0 < y1 < ay1:
                continue
        else:
            ta, tb = (ay0 - y1) / dy, (ay1 - y1) / dy
            if ta > tb:
                ta, tb = tb, ta
            t0, t1 = max(t0, ta), min(t1, tb)
            if t0 >= t1:
                continue
        return False
    return True


def rect_cells(rect, pad, cell):
    """The grid cells a rect grown by `pad` touches."""
    rx, ry, rw, rh = rect
    return [(i, j) for i in range(int((rx - pad) // cell), int((rx + rw + pad) // cell) + 1)
            for j in range(int((ry - pad) // cell), int((ry + rh + pad) // cell) + 1)]


def bucket(items, cell, xy):
    """A uniform grid: cell -> the items in it (rebuilt once a tick, tech S2)."""
    g: dict = {}
    for it in items:
        x, y = xy(it)
        g.setdefault((int(x // cell), int(y // cell)), []).append(it)
    return g


def near(grid, cell, x, y, reach=None):
    """Everything in the cells round (x, y) that can hold something within `reach` of it (default `cell`): ceil(reach
    / cell) rings, so 3 x 3 cells up to one cell's reach, 5 x 5 up to two (BG1), and a few more."""
    k = 1 if reach is None else max(1, math.ceil(reach / cell))
    ci, cj = int(x // cell), int(y // cell)
    for i in range(ci - k, ci + k + 1):
        for j in range(cj - k, cj + k + 1):
            yield from grid.get((i, j), ())


class Map:
    """One layout of bling_layouts (plan 2026-12-11 step 5): plots, walls, the nav graph and its tables. Built once per
    layout at import (tech B9: <= 200 ms each; NODES <= 200, NEXT is n^2)."""

    def __init__(self, name):
        lay = L.layout(name)
        self.name, self.size = name, lay["size"]
        self.min_zoom, self.view_short = lay["min_zoom"], round(lay["view_short"], 1)
        self.centres = [(float(x), float(y)) for x, y in lay["centres"]]
        self.plots = [tuple(float(v) for v in p) for p in lay["plots"]]
        self.walls = [tuple(float(v) for v in w) for w in lay["walls"]]
        self.yards = [self._yard_rects(p) for p in self.plots]
        # 13 waypoints a plot (centre = node 13 x seat), plus one in the middle of the map: cross-map walks go straight
        # through the empty middle instead of hopping round the plots (game-designer review, step 5)
        self.nodes = L.nav_nodes(lay) + [(self.size / 2, self.size / 2)]
        self.next, self.dist, adj = self._nav(L.nav_cut(lay))
        n = len(self.centres)
        self.walk = [[self.dist[13 * i][13 * j] for j in range(n)] for i in range(n)]  # Garage -> Garage path length
        self.nearest = min(self.walk[i][j] for i in range(n) for j in range(n) if i != j)
        self.roads = self._roads()
        self.wall_grid: dict = {}
        for w in self.walls:
            for c in rect_cells(w, R, OB_CELL):
                self.wall_grid[c] = self.wall_grid.get(c, ()) + (w,)

    def _nav(self, cut):
        """next[a][b]: the next waypoint on the shortest walk from a to b; dist[a][b] its length (straight, wall-free
        hops no longer than `cut`, 1.5 x the nearest Garage pitch)."""
        nodes, n = self.nodes, len(self.nodes)
        # bbox prefilter (tech B9): only the walls of plots the hop's bounding box touches are tested
        boxes = [((px - R, py - R, px + pw + R, py + ph + R), self.walls[8 * k:8 * k + 8])
                 for k, (px, py, pw, ph) in enumerate(self.plots)]
        adj = [[] for _ in range(n)]
        for a in range(n):
            ax, ay = nodes[a]
            for b in range(a + 1, n):
                bx, by = nodes[b]
                d = dist(ax, ay, bx, by)
                if d >= cut:
                    continue
                lx, hx, ly, hy = min(ax, bx), max(ax, bx), min(ay, by), max(ay, by)
                near_walls = [w for (x0, y0, x1, y1), ws in boxes if x0 < hx and lx < x1 and y0 < hy and ly < y1
                              for w in ws]
                if seg_clear(ax, ay, bx, by, near_walls):
                    adj[a].append((b, d))
                    adj[b].append((a, d))
        nxt, dd = [], []
        for src in range(n):  # Dijkstra from every node; record the first hop toward each
            best = [math.inf] * n
            first = [-1] * n
            best[src] = 0.0
            q = [(0.0, src, src)]
            while q:
                d, u, f = heapq.heappop(q)
                if d > best[u]:
                    continue
                for v, w in adj[u]:
                    nd = d + w
                    if nd < best[v]:
                        best[v] = nd
                        first[v] = v if u == src else f
                        heapq.heappush(q, (nd, v, first[v]))
            nxt.append(first)
            dd.append(best)
        return nxt, dd, adj

    def _roads(self):
        """The worn dirt paths the client bakes (art-director, step 5 fix 2): one polyline per pair of Garages
        ([x0, y0, x1, y1, ...], rounded), following the nav route over the open ground. Each starts at the centre of
        the gate it leaves by, on the plot edge, and runs ROAD_STUB straight out, perpendicular to the wall, before
        the first turn (the client keeps the first ROAD_STRAIGHT of it straight and rounds the bends); it ends the
        same way at the gate it enters by. Nodes near the gate (the gate-out waypoint) fold into the stub."""
        n, out = len(self.centres), []
        for i in range(n):
            for j in range(i + 1, n):
                path, a = [13 * i], 13 * i
                while a != 13 * j and self.next[a][13 * j] >= 0:
                    a = self.next[a][13 * j]
                    path.append(a)
                line = []
                for a, b in zip(path, path[1:]):
                    na, nb = self.nodes[a], self.nodes[b]
                    pa, pb = self.plot_of(*na), self.plot_of(*nb)
                    if pa is not None and pa == pb:
                        continue
                    if pa is not None:  # leaves plot pa: start at its gate
                        line = self._road_start(*self._gate(pa, na, nb))
                    for k in self._plots_crossed(na, nb, (pa, pb)):  # straight through another yard, gate to gate
                        self._road_end(line, out, *self._gate(k, na, na))
                        line = self._road_start(*self._gate(k, nb, nb))
                    if pb is None:
                        self._road_point(line, nb)
                    else:  # enters plot pb: end at its gate
                        self._road_end(line, out, *self._gate(pb, na, nb))
        seen, roads = set(), []
        for r in out:  # once each (routes through a yard share the piece up to its gate)
            pts = tuple(zip(r[::2], r[1::2]))
            if pts not in seen and pts[::-1] not in seen:
                seen.add(pts)
                roads.append(r)
        return roads

    @staticmethod
    def _road_start(gx, gy, dx, dy):
        return [(gx, gy), (gx + dx * ROAD_STUB, gy + dy * ROAD_STUB)]

    @staticmethod
    def _road_end(line, out, gx, gy, dx, dy):
        """Finish a path at the gate (gx, gy) with outward normal (dx, dy): drop the waypoints inside its stub."""
        while len(line) > 2 and dist(*line[-1], gx, gy) < ROAD_STUB + 40:
            line.pop()
        line += [(gx + dx * ROAD_STUB, gy + dy * ROAD_STUB), (gx, gy)]
        out.append([round(v) for p in line for v in p])

    def _plots_crossed(self, a, b, skip):
        """The plots a straight open-ground hop a -> b passes through (in through one gate, out the facing one),
        nearest to a first."""
        hit = [k for k, p in enumerate(self.plots) if k not in skip and not seg_clear(*a, *b, [p], 0)]
        return sorted(hit, key=lambda k: dist(*a, *self.centres[k]))

    @staticmethod
    def _road_point(line, p):
        """Append an open-ground waypoint unless it sits inside the gate stub just drawn."""
        if line and not (len(line) == 2 and dist(*line[0], *p) < ROAD_STUB + 40):
            line.append(p)

    def _gate(self, k, a, b):
        """The gate of plot k that the hop a -> b goes through: (centre x, y on the plot edge, outward normal x, y)."""
        cx, cy = self.centres[k]
        best = None
        for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
            gx, gy = cx + dx * L.PLOT / 2, cy + dy * L.PLOT / 2
            d = seg_point_dist(*a, *b, gx, gy)
            if best is None or d < best[0]:
                best = (d, gx, gy, dx, dy)
        return best[1:]

    @staticmethod
    def _yard_rects(plot):
        """(outer box to reject fast, [the four gate stubs, then the plot grown by YARD_BAND]) as (x0, y0, x1, y1)."""
        px, py, pw, ph = plot
        b, s, h = YARD_BAND, ROAD_STUB, GATE / 2
        cx, cy = px + pw / 2, py + ph / 2
        rects = [(cx - h, py - s, cx + h, py), (cx - h, py + ph, cx + h, py + ph + s),
                 (px - s, cy - h, px, cy + h), (px + pw, cy - h, px + pw + s, cy + h),
                 (px - b, py - b, px + pw + b, py + ph + b)]
        return (px - s, py - s, px + pw + s, py + ph + s), rects

    def yard_of(self, x, y):
        """The seat whose yard (x, y) is in (plot first, then wall band and gate stubs), or None on the open ground."""
        k = self.plot_of(x, y)
        return k if k is not None else self.band_of(x, y)[0]

    def band_of(self, x, y):
        """(seat, in a gate stub) for the yard outside the plot that (x, y) is in: a gate stub (True) or only the wall
        band (False); (None, False) on the open ground."""
        for k, ((ax, ay, bx, by), rects) in enumerate(self.yards):
            if ax <= x <= bx and ay <= y <= by:
                for i, (x0, y0, x1, y1) in enumerate(rects):
                    if x0 <= x <= x1 and y0 <= y <= y1:
                        return k, i < 4
        return None, False

    def plot_of(self, x, y):
        """The seat whose plot (x, y) is in, or None on the open ground."""
        for k, (px, py, pw, ph) in enumerate(self.plots):
            if px <= x <= px + pw and py <= y <= py + ph:
                return k
        return None


MAPS = {name: Map(name) for name in L.LAYOUTS}


def map_for(count):
    """The layout for `count` players (humans + bots at begin()); 1 player plays on the pair layout."""
    return MAPS[L.FOR_COUNT[max(1, min(8, count))]]


class Game(BaseGame):
    TICK = TICK
    SEND_EVERY = 2
    MAX_BOTS = 7
    LATE_JOIN = False  # add_player refuses once started

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.time_limit = 60 * float(self.settings.get("time_limit", 20) or 20)
        self.start_gold = num(self.settings.get("starting_gold"), START_GOLD, 0, 100000)
        self.p: dict = {}
        self.units: dict = {}
        self.builds: dict = {}
        self.nid = 0
        self.started = False
        self.ticks = 0  # _units calls (the retarget stagger)
        self.grid: dict = {}  # units by CELL, rebuilt once a tick (tech S2, BG1)
        self.bgrid: dict = {}  # buildings by CELL
        self.plot_at: dict = {}  # unit or building key ("u"/"b", id) -> the seat whose plot it stands in (GD8)
        self._vis: dict = {}  # pid -> the enemy keys it sees this tick (BG4: one pass per player per tick, lazily)
        self.raiders: dict = {}  # owner of a yard -> enemy grunts inside it (Map.yard_of)
        self.yard_builds: dict = {}  # owner of a yard -> enemy buildings inside it
        self.at_home: set = set()  # ids of the grunts inside their own yard
        self._stc: dict = {}  # stats per player for this tick
        self._nn: dict = {}  # nearest-waypoint cache by 20-unit cell
        self.map = map_for(1)  # the lobby's map; begin() picks the one for the final player count and seats everyone
        self.static_version = 0  # room.py resends static() when it changes (the map is chosen at begin())

    # ---------------------------------------------------------------- players
    def add_player(self, pid, name):
        if pid in self.p:
            return True
        if self.started or len(self.p) >= 8:
            return False
        self.p[pid] = {"name": name, "color": len(self.p), "home": 0, "gx": 0.0, "gy": 0.0, "garage": float(GARAGE_HP),
                       "gmax": float(GARAGE_HP), "gold": float(self.start_gold), "lv": {k: 0 for k in TRACKS},
                       "spawn": 0.0, "kills": 0,
                       "lost": 0, "gk": 0, "n_units": 0,  # the scoreboard (plan 2026-12-11 step 3, tech B6)
                       "rally": (0.0, 0.0), "out": False, "ai": {"t": 0.0, "tgt": None}, "hit_t": -GARAGE_UNDER_ATTACK,
                       "fell": None}
        self.names[pid] = name
        self._seat()
        return True

    def begin(self):
        self._seat(final=True)
        self.started = True

    def _seat(self, final=False):
        """The layout for the player count, everyone on a seat in join order (plan 2026-12-11 step 5). In the lobby it
        follows each join; at begin() it is final: 5 and 7 players leave one random seat of the 6 / 8 layout empty."""
        m = map_for(len(self.p))
        seats = list(range(len(m.centres)))
        if final and len(seats) > len(self.p):
            seats.remove(self.rng.choice(seats))
        if m is not self.map:
            self.map, self._nn = m, {}
        self.static_version += 1
        for k, p in enumerate(self.p.values()):
            p["home"] = seats[k]
            p["gx"], p["gy"] = m.centres[seats[k]]
            p["rally"] = self._yard(p["gx"], p["gy"])

    def _yard(self, gx, gy):
        """The default rally point: in your yard, between the Garage and the gate toward the middle."""
        cx = cy = self.map.size / 2
        d = dist(gx, gy, cx, cy) or 1
        return (gx + (cx - gx) / d * 170, gy + (cy - gy) / d * 170)

    def plot_rect(self, pid):
        return self.map.plots[self.p[pid]["home"]]

    def _id(self):
        self.nid += 1
        return self.nid

    # ---------------------------------------------------------------- input
    def command(self, pid, msg):
        p = self.p.get(pid)
        if not p or p["out"] or self.result:
            return
        act = msg.get("act")
        if act == "rally":
            S = self.map.size
            p["rally"] = (num(msg.get("x"), p["gx"], 0, S), num(msg.get("y"), p["gy"], 0, S))
        elif act in ("order", "release"):
            # owner: "i need to be able to select some units and move them without moving others": the chosen grunts go
            # (and fight their way) to the spot and stay there; the rest keep following the rally point.
            # Plan 2026-12-08 step 3: orders use route.py: shift+click (`queue`) adds a waypoint to the end, a plain
            # click replaces the whole queue
            ids = msg.get("ids") if isinstance(msg.get("ids"), list) else []
            S = self.map.size
            spot = (num(msg.get("x"), p["gx"], 0, S), num(msg.get("y"), p["gy"], 0, S))
            queue = act == "order" and bool(msg.get("queue"))
            for i in ids[:200]:
                u = self.units.get(int(num(i, -1)))
                if u and u["owner"] == pid:
                    if act == "order":
                        if u["hold"]:  # a stopped grunt's "queue" is just its own spot
                            u["route"].clear()
                        route.order(u["route"], *spot, queue)
                    else:
                        u["route"].clear()
                    u["hold"] = False
                    if not queue:
                        u["tgt"], u["via"], u["leave"] = None, None, None
        elif act == "stop":
            # owner: "the S key should clear the command queue and make the selected units stop moving. They will still
            # respond to agro": each chosen grunt holds where it stands (a one-point queue on its own spot); _find
            # still pulls it into fights within AGGRO
            ids = msg.get("ids") if isinstance(msg.get("ids"), list) else []
            for i in ids[:200]:
                u = self.units.get(int(num(i, -1)))
                if u and u["owner"] == pid:
                    u["route"][:] = [(u["x"], u["y"])]
                    u["hold"] = True
                    u["tgt"], u["via"], u["leave"] = None, None, None
        elif act == "buy":
            self.buy(pid, msg.get("slot"))
        elif act == "build":
            self.build(pid, str(msg.get("kind")), num(msg.get("x"), -1, -1, self.map.size),
                       num(msg.get("y"), -1, -1, self.map.size),
                       bool(msg.get("rot")))
        elif act == "sell":
            b = self.builds.get(int(num(msg.get("id"), -1)))
            if b and b["owner"] == pid:
                p["gold"] += BUILDINGS[b["kind"]]["cost"] // 2
                del self.builds[b["id"]]

    def buy(self, pid, slot) -> bool:
        """Server-side checks only (tech X2): the client sends the slot name; the whitelist (TRACKS), the price (cost())
        and the level cap (MAX_LEVEL) are the server's. Bling's shop has no range: the Garage's shop is open anywhere."""
        p = self.p[pid]
        if not isinstance(slot, str) or slot not in TRACKS or p["lv"][slot] >= MAX_LEVEL:
            return False
        c = cost(slot, p["lv"][slot])
        if p["gold"] < c:
            return False
        p["gold"] -= c
        p["lv"][slot] += 1
        gmax = L.garage_max_hp(sum(p["lv"].values()))  # the Garage grows with your bling; current HP rises with it
        p["garage"] += gmax - p["gmax"]
        p["gmax"] = gmax
        self._stc.pop(pid, None)
        self.emit("bling", who=p["name"], slot=slot, lv=p["lv"][slot], pid=pid)
        return True

    def footprint(self, kind, x, y, rot=False):
        """A building's rectangle (barricade) or bounding square (tower)."""
        spec = BUILDINGS[kind]
        if kind == "barricade":
            w, h = (spec["h"], spec["w"]) if rot else (spec["w"], spec["h"])
        else:
            w = h = spec["r"] * 2
        return (x - w / 2, y - h / 2, w, h)

    def build(self, pid, kind, x, y, rot=False) -> bool:
        """Anywhere inside your own plot (not in the walls, not on another building, not on your Garage)."""
        p = self.p[pid]
        spec = BUILDINGS.get(kind)
        if not spec or p["gold"] < spec["cost"]:
            return False
        px, py, pw, ph = self.plot_rect(pid)
        fx, fy, fw, fh = self.footprint(kind, x, y, rot)
        if not (px + WALL <= fx and fx + fw <= px + pw - WALL and py + WALL <= fy and fy + fh <= py + ph - WALL):
            return False
        if dist(x, y, p["gx"], p["gy"]) < GARAGE_R + max(fw, fh) / 2:
            return False
        for b in self.builds.values():
            bx, by, bw, bh = b["rect"]
            if fx < bx + bw and bx < fx + fw and fy < by + bh and by < fy + fh:
                return False
        p["gold"] -= spec["cost"]
        bid = self._id()
        self.builds[bid] = {"id": bid, "kind": kind, "owner": pid, "x": round(x, 1), "y": round(y, 1), "rot": rot,
                            "rect": (fx, fy, fw, fh), "hp": float(spec["hp"]), "cd": 0.0}
        self.emit("build", x=x, y=y, kind=kind)
        return True

    # ---------------------------------------------------------------- stats
    def stats(self, pid):
        lv = self.p[pid]["lv"]
        return {
            "hp": GRUNT["hp"] + 25 * lv["health"],
            "dmg": GRUNT["dmg"] + 3 * lv["damage"],
            "speed": GRUNT["speed"] + 4 * lv["move_speed"],
            "cd": GRUNT["cd"] / (1 + 0.06 * lv["atk_speed"]),
            "armor": GRUNT["armor"] + lv["armor"],
            "regen": 0.6 * lv["regen"],
            "count": COUNT0 + lv["count"],
            "splash_r": splash_at(lv["splash"])[0],
            "splash_k": splash_at(lv["splash"])[1],
        }

    armor_cut = staticmethod(armor_cut)

    def _st(self, pid):
        """stats(), computed once a tick per player (a buy drops it)."""
        st = self._stc.get(pid)
        if st is None:
            st = self._stc[pid] = self.stats(pid)
        return st

    def worth(self, pid):
        """A grunt of `pid`'s pays its killer this (x KILL_PAY since step 5: fewer fights, each worth more)."""
        return round(KILL_PAY * (BOUNTY_GRUNT + sum(self.p[pid]["lv"].values())))

    # ---------------------------------------------------------------- simulation
    def step(self, dt):
        if self.result or not self.started:
            return
        self.t += dt
        have: dict = {}
        for u in self.units.values():
            have[u["owner"]] = have.get(u["owner"], 0) + 1
        for pid, p in self.p.items():
            if p["out"]:
                continue
            p["gold"] += INCOME * dt
            p["spawn"] -= dt
            if p["spawn"] <= 0 and have.get(pid, 0) < self.stats(pid)["count"]:
                p["spawn"] = SPAWN_EVERY
                self._spawn(pid)
        for pid in self.bots:
            if not self.p[pid]["out"]:
                self._bot(pid, dt)
        self._units(dt)
        self._towers(dt)
        self._stc = {}
        alive = [pid for pid, p in self.p.items() if not p["out"]]
        if len(self.p) > 1 and len(alive) == 1:
            self.result = f"{self.names[alive[0]]} won (last Garage standing)"
        elif not alive and self.p:
            self.result = "Draw: the last Garages fell together"
        elif self.t >= self.time_limit:
            top = max(self.p, key=lambda q: (not self.p[q]["out"], self.p[q]["kills"]))
            self.result = f"{self.names[top]} won on time ({self.p[top]['kills']} kills)"

    def _spawn(self, pid):
        p, s = self.p[pid], self.stats(pid)
        a = self.rng.uniform(0, 2 * math.pi)
        uid = self._id()
        p["n_units"] += 1
        self.units[uid] = {"id": uid, "owner": pid, "x": p["gx"] + math.cos(a) * (GARAGE_R + 16),
                           "y": p["gy"] + math.sin(a) * (GARAGE_R + 16), "hp": float(s["hp"]), "cd": 0.0, "tgt": None,
                           "lock": 0, "fight": False, "via": None, "direct": True, "stuck": 0.0, "route": [], "hold": False,
                           "leave": None}

    def _obstacles(self):
        return self.map.walls + [b["rect"] for b in self.builds.values() if b["kind"] == "barricade"]

    def _in_plot(self, pid, x, y):
        px, py, pw, ph = self.plot_rect(pid)
        return px <= x <= px + pw and py <= y <= py + ph

    def _index(self):
        """Once a tick (tech S2, BG3): units and buildings into CELL-sized cells; which plot each stands in (GD8); which
        grunts stand in their own yard (Map.yard_of); per yard its raiders and the enemy buildings in it.
        A raider of q's yard (game-designer, march-past fix): an enemy grunt inside q's plot, always; one in q's wall
        band or gate stub only while it attacks something of q's; and, wherever it stands, one whose target is a grunt
        of q's at home (self-defence, found by target id)."""
        self.grid = bucket(self.units.values(), CELL, lambda u: (u["x"], u["y"]))
        self.bgrid = bucket(self.builds.values(), CELL, lambda b: (b["x"], b["y"]))
        self._vis = {}
        homes = {p["home"]: q for q, p in self.p.items() if not p["out"]}
        self.raiders, self.yard_builds, self.at_home, self.plot_at = {}, {}, set(), {}
        plot_of, band_of = self.map.plot_of, self.map.band_of
        where = []
        for u in self.units.values():
            k = plot_of(u["x"], u["y"])
            self.plot_at[("u", u["id"])] = k
            inside = k is not None
            if not inside:
                k = band_of(u["x"], u["y"])[0]
            q = homes.get(k)
            if q == u["owner"]:
                self.at_home.add(u["id"])
            else:
                where.append((u, q, inside))
        units, at_home = self.units, self.at_home
        for u, q, inside in where:
            t = u["tgt"]
            if t and t[0] == "u" and t[1] in at_home:
                q = units[t[1]]["owner"]  # self-defence: it attacks a grunt of q's at home
            elif q is None or not inside and not self._targets(u, q):
                continue  # open ground, or passing through the band / a stub without attacking q
            self.raiders.setdefault(q, []).append(u)
        for b in self.builds.values():
            self.plot_at[("b", b["id"])] = plot_of(b["x"], b["y"])
            q = homes.get(self.map.yard_of(b["x"], b["y"]))
            if q is not None and q != b["owner"]:
                self.yard_builds.setdefault(q, []).append(b)

    def _targets(self, u, q):
        """True when u's current target belongs to player q (a grunt, building or the Garage of q's)."""
        t = u["tgt"]
        if not t:
            return False
        kind, ref = t
        if kind == "g":
            return ref == q
        o = (self.units if kind == "u" else self.builds).get(ref)
        return o is not None and o["owner"] == q

    def _defend(self, u):
        """Feedback 0a0c63eb: a grunt in its own yard goes for the nearest enemy in that yard, at any distance: grunts
        first, then buildings. None when it is not at home or the yard is clear."""
        if u["id"] not in self.at_home:
            return None
        me, ux, uy = u["owner"], u["x"], u["y"]
        raiders = [v for v in self.raiders.get(me, ()) if v["id"] in self.units]
        if raiders:
            return ("u", min(raiders, key=lambda v: dist(ux, uy, v["x"], v["y"]))["id"])
        bs = [b for b in self.yard_builds.get(me, ()) if b["id"] in self.builds]
        if bs:
            return ("b", min(bs, key=lambda b: dist(ux, uy, b["x"], b["y"]))["id"])
        return None

    def _visible(self, pid):
        """BG4: the enemy grunts, buildings and Garages `pid` sees this tick, one pass per player per tick (on first
        use; _index clears it). Same rule as the fog of war (_sees): a Garage counts once its edge is in sight."""
        vis = self._vis.get(pid)
        if vis is not None:
            return vis
        p = self.p[pid]
        if p["out"]:
            vis = self._vis[pid] = {("u", i) for i in self.units} | {("b", i) for i in self.builds} | {("g", q) for q in self.p}
            return vis
        vis = self._vis[pid] = set()
        gx, gy, gs, sg = p["gx"], p["gy"], SIGHT["garage"], SIGHT["grunt"]
        mine = bucket((u for u in self.units.values() if u["owner"] == pid), sg, lambda u: (u["x"], u["y"]))
        eyes = [(b["x"], b["y"], SIGHT[b["kind"]]) for b in self.builds.values() if b["owner"] == pid]

        hyp, get = math.hypot, mine.get

        def sees(x, y, pad=0.0):  # the hot loop of the pass: plain loops, no generators
            if hyp(x - gx, y - gy) <= gs + pad:
                return True
            r, ci, cj = sg + pad, int(x // sg), int(y // sg)
            k = 1 if pad <= 0 else math.ceil(r / sg)
            for i in range(ci - k, ci + k + 1):
                for j in range(cj - k, cj + k + 1):
                    for v in get((i, j), ()):
                        if hyp(x - v["x"], y - v["y"]) <= r:
                            return True
            for ex, ey, er in eyes:
                if hyp(x - ex, y - ey) <= er + pad:
                    return True
            return False

        for v in self.units.values():
            if v["owner"] != pid and sees(v["x"], v["y"]):
                vis.add(("u", v["id"]))
        for b in self.builds.values():
            if b["owner"] != pid and sees(b["x"], b["y"]):
                vis.add(("b", b["id"]))
        for q, o in self.p.items():
            if q != pid and not o["out"] and sees(o["gx"], o["gy"], GARAGE_R):
                vis.add(("g", q))
        return vis

    def _find(self, u):
        """The nearest enemy within AGGRO that the owner sees (GD6, _visible): grunts first, then buildings, then
        Garages. A grunt inside its own yard only defends it (_defend: the yard's raiders, however far, seen or not);
        out of it (a queued grunt leaving on an order) it gets AGGRO and the leash.
        Off its leave point (GD7) only targets within LEASH of that point. Inside another player's walls (that plot)
        only if the grunt stands in that plot or its route ends there (GD8: marching past a yard doesn't drag it in).
        Grid lookups and the per-yard lists only (call _index first)."""
        if u["id"] in self.at_home:
            return self._defend(u)  # at home: only the yard's raiders and enemy buildings, never AGGRO round it
        me, ux, uy = u["owner"], u["x"], u["y"]
        vis = self._visible(me)
        r = u["route"]
        end = r[-1] if r else self.p[me]["rally"]
        ok = {self.p[me]["home"], self.plot_at.get(("u", u["id"])), self.map.plot_of(*end)}
        plot_at, leave = self.plot_at, u.get("leave")

        def allowed(key, x, y):
            k = plot_at.get(key)
            return (key in vis and (k is None or k in ok)
                    and (leave is None or dist(leave[0], leave[1], x, y) <= LEASH))

        best, bd = None, AGGRO
        for v in near(self.grid, CELL, ux, uy, AGGRO):
            if v["owner"] != me and v["id"] in self.units:
                d = dist(ux, uy, v["x"], v["y"])
                if d < bd and allowed(("u", v["id"]), v["x"], v["y"]):
                    best, bd = ("u", v["id"]), d
        for b in near(self.bgrid, CELL, ux, uy, AGGRO + 20):
            if b["owner"] != me and b["id"] in self.builds:
                d = dist(ux, uy, b["x"], b["y"]) - 20
                if d < bd * 0.9 and allowed(("b", b["id"]), b["x"], b["y"]):
                    best, bd = ("b", b["id"]), d
        for q, p in self.p.items():
            if q != me and not p["out"]:
                d = dist(ux, uy, p["gx"], p["gy"]) - GARAGE_R
                if d < bd and ("g", q) in vis and p["home"] in ok and (
                        leave is None or dist(leave[0], leave[1], p["gx"], p["gy"]) - GARAGE_R <= LEASH):
                    best, bd = ("g", q), d
        return best

    def _pos(self, tgt):
        kind, ref = tgt
        if kind == "u":
            v = self.units.get(ref)
            return (v["x"], v["y"], R) if v else None
        if kind == "b":
            b = self.builds.get(ref)
            return (b["x"], b["y"], max(b["rect"][2], b["rect"][3]) / 2) if b else None
        if kind == "g":
            p = self.p.get(ref)
            return (p["gx"], p["gy"], GARAGE_R) if p and not p["out"] else None
        return None

    def _nearest_node(self, x, y):
        """The nearest waypoint you can walk straight to (cached per 20-unit cell)."""
        key = (int(x // 20), int(y // 20))
        k = self._nn.get(key)
        if k is None:
            k = 0
            nodes = self.map.nodes
            for d, i in sorted((dist(x, y, nx, ny), i) for i, (nx, ny) in enumerate(nodes)):
                if seg_clear(x, y, *nodes[i], self.map.walls, R * 0.5):
                    k = i
                    break
            self._nn[key] = k
        return k

    def _steer(self, u, tx, ty, think=True):
        """Where to walk next toward (tx, ty): straight if the way is clear, else the next waypoint round the walls.
        The (costly) clear-way check runs only when `think` (the grunt's 0.25 s slot) or once a waypoint is reached."""
        NODES, NEXT = self.map.nodes, self.map.next
        if u["via"] is None and u["direct"] and not think:
            return tx, ty
        if u["via"] is not None and dist(u["x"], u["y"], *NODES[u["via"]]) > 14 and not think:
            return NODES[u["via"]]
        if seg_clear(u["x"], u["y"], tx, ty, self.map.walls, R * 0.7):
            u["via"], u["direct"] = None, True
            return tx, ty
        u["direct"] = False
        goal = self._nearest_node(tx, ty)
        if u["via"] is not None and dist(u["x"], u["y"], *NODES[u["via"]]) > 14:
            return NODES[u["via"]]
        here = self._nearest_node(u["x"], u["y"]) if u["via"] is None else u["via"]
        nxt = here if u["via"] is None else NEXT[here][goal]
        if nxt < 0 or nxt == here and u["via"] is not None:
            nxt = goal
        u["via"] = nxt
        return NODES[nxt]

    def _goal(self, u):
        """No target: the head of its queue (dropping waypoints it has reached), else the rally point; each grunt on
        its own spot of a little spiral round it (no clump). A stopped grunt holds its own spot exactly."""
        r = u["route"]
        k = 0 if u["hold"] else u["id"] % 24
        a, rr = k * 2.39996, 16 * math.sqrt(k)
        ox, oy = math.cos(a) * rr, math.sin(a) * rr
        while len(r) > 1 and dist(u["x"], u["y"], r[0][0] + ox, r[0][1] + oy) <= ARRIVE:
            r.pop(0)  # the last waypoint stays: the grunt stays there
        rx, ry = r[0] if r else self.p[u["owner"]]["rally"]
        return rx + ox, ry + oy

    def _units(self, dt):
        self.ticks += 1
        self._index()
        ob = dict(self.map.wall_grid)
        S = self.map.size
        for b in self.builds.values():
            if b["kind"] == "barricade":
                for c in rect_cells(b["rect"], R, OB_CELL):
                    ob[c] = ob.get(c, ()) + (b["rect"],)
        crowd = bucket(self.units.values(), CROWD, lambda u: (u["x"], u["y"]))
        for u in list(self.units.values()):
            if u["id"] not in self.units:
                continue
            s = self._st(u["owner"])
            u["hp"] = min(s["hp"], u["hp"] + s["regen"] * dt)
            u["cd"] = max(0.0, u["cd"] - dt)
            think = (self.ticks + u["id"]) % RETARGET_TICKS == 0
            pos = self._pos(u["tgt"]) if u["tgt"] else None
            if pos is None:
                u["tgt"] = None  # the target died: back to the queue (resumes from its head)
            home = u["id"] in self.at_home
            leave = u.get("leave")
            if pos is not None and leave is not None and not home and dist(u["x"], u["y"], *leave) > LEASH:
                # GD7: LEASH from where it left its route or spot (checked every tick): give up, go back
                u["tgt"], pos, u["via"], u["direct"], u["lock"] = None, None, None, False, 0
            # a lock (2 s on a barricade) holds, unless the grunt is home and its yard has enemies in it
            if think and (self.ticks >= u["lock"] or home and (
                    u["owner"] in self.raiders or u["owner"] in self.yard_builds)):
                # a new target at most every 0.25 s (tech S2). With none in aggro, keep chasing the old one (the leash
                # above ends the chase), then go back to the queue
                new = self._find(u)
                if new is None and pos is not None and not home:
                    new = u["tgt"]  # at home a grunt drops anything that is not (or no longer) a raider
                if new != u["tgt"]:
                    u["via"], u["direct"] = None, False
                if new is not None and u.get("leave") is None:
                    u["leave"] = (u["x"], u["y"])  # left its route or spot here
                u["tgt"] = new
                pos = self._pos(new) if new else None
            if pos is None:
                (tx, ty), rad = self._goal(u), 0
                leave = u.get("leave")
                # back on its way: near the leave point, or as close to its goal as it was there
                if leave is not None and (dist(u["x"], u["y"], *leave) <= 2 * ARRIVE
                                          or dist(u["x"], u["y"], tx, ty) <= dist(leave[0], leave[1], tx, ty)):
                    u["leave"] = None
            else:
                tx, ty, rad = pos
            d = dist(u["x"], u["y"], tx, ty)
            u["fight"] = pos is not None and d - rad <= GRUNT["range"]
            if u["fight"]:
                if u["cd"] <= 0:
                    u["cd"] = s["cd"]
                    self._strike(u, s, u["tgt"], tx, ty)
                continue
            if pos is None and d < 6:
                continue  # at its spot
            wx, wy = self._steer(u, tx, ty, think)
            dd = dist(u["x"], u["y"], wx, wy) or 1
            step = s["speed"] * dt
            nx, ny = u["x"] + (wx - u["x"]) / dd * step, u["y"] + (wy - u["y"]) / dd * step
            for v in near(crowd, CROWD, nx, ny):  # don't stack
                if v is not u and v["owner"] == u["owner"] and abs(v["x"] - nx) + abs(v["y"] - ny) < R * 1.6:
                    nx += (nx - v["x"]) * 0.08 or self.rng.uniform(-0.5, 0.5)
                    ny += (ny - v["y"]) * 0.08 or self.rng.uniform(-0.5, 0.5)
            for rect in ob.get((int(nx // OB_CELL), int(ny // OB_CELL)), ()):
                nx, ny, _ = circle_rect_push(nx, ny, R, rect)
            moved = dist(u["x"], u["y"], nx, ny)
            u["x"], u["y"] = clamp(nx, R, S - R), clamp(ny, R, S - R)
            # blocked by an enemy barricade: smash it
            u["stuck"] = u["stuck"] + dt if moved < step * 0.3 else 0.0
            if u["stuck"] > 0.6:
                close = [b for b in near(self.bgrid, CELL, u["x"], u["y"], 90) if b["owner"] != u["owner"]
                         and b["kind"] == "barricade" and b["id"] in self.builds and dist(u["x"], u["y"], b["x"], b["y"]) < 90]
                if close:
                    u["tgt"] = ("b", min(close, key=lambda b: dist(u["x"], u["y"], b["x"], b["y"]))["id"])
                    if u.get("leave") is None:
                        u["leave"] = (u["x"], u["y"])
                    u["lock"] = self.ticks + 2 * TICK  # stays on it for 2 s
                u["stuck"] = 0.0

    def _strike(self, u, s, tgt, tx, ty):
        self.emit("swing", x=r1(u["x"]), y=r1(u["y"]), id=u["id"])
        self._damage(tgt, s["dmg"], u["owner"])
        if s["splash_k"]:  # splash: everything enemy round the target takes a share
            self.emit("splash", x=r1(tx), y=r1(ty), r=s["splash_r"])
            for v in list(near(self.grid, CELL, tx, ty, s["splash_r"])):  # BG1: its own reach
                if v["id"] in self.units and v["owner"] != u["owner"] and (tgt[0] != "u" or v["id"] != tgt[1]) and dist(v["x"], v["y"], tx, ty) <= s["splash_r"]:
                    self._damage(("u", v["id"]), s["dmg"] * s["splash_k"], u["owner"])

    def _damage(self, tgt, dmg, by):
        kind, ref = tgt
        if kind == "u":
            v = self.units.get(ref)
            if not v:
                return
            v["hp"] -= dmg * (1 - self.armor_cut(self._st(v["owner"])["armor"]))
            if v["hp"] <= 0:
                del self.units[ref]
                self.emit("die", x=r1(v["x"]), y=r1(v["y"]), id=ref)
                lost = self.p.get(v["owner"])
                if lost:
                    lost["lost"] += 1
                    lost["n_units"] -= 1
                if by in self.p:
                    self.p[by]["kills"] += 1
                    self.p[by]["gold"] += self.worth(v["owner"])
        elif kind == "b":
            b = self.builds.get(ref)
            if not b:
                return
            b["hp"] -= dmg
            if b["hp"] <= 0:
                del self.builds[ref]
                self.emit("rubble", x=b["x"], y=b["y"], kind=b["kind"])
                if by in self.p:
                    self.p[by]["gold"] += BUILDINGS[b["kind"]]["bounty"]
        elif kind == "g":
            p = self.p.get(ref)
            if not p or p["out"]:
                return
            p["garage"] -= dmg
            self.emit("garage_hit", pid=ref)
            if self.t - p["hit_t"] >= GARAGE_UNDER_ATTACK and by in self.p:
                # with one Garage per screen your base is off-screen while you attack: tell its owner (a toast and a
                # minimap ping in the attacker's colour), at most every 10 s (game-designer, step 5)
                p["hit_t"] = self.t
                self.emit("under_attack", pid=ref, by=by, c=self.p[by]["color"], x=p["gx"], y=p["gy"])
            if p["garage"] <= 0:
                self._eliminate(ref, by)

    def _eliminate(self, pid, by):
        p = self.p[pid]
        # the game-over line: who took your Garage and how far your army was (its grunts' mean distance, to 100)
        away = [dist(u["x"], u["y"], p["gx"], p["gy"]) for u in self.units.values() if u["owner"] == pid]
        army = int(round(sum(away) / len(away), -2)) if away else None
        taker = self.names.get(by, "?")
        p["fell"] = (f"Your Garage fell to {taker}; your army was {army} away" if army is not None
                     else f"Your Garage fell to {taker}; you had no grunts left")
        p["out"], p["garage"], p["n_units"] = True, 0, 0
        for uid in [k for k, u in self.units.items() if u["owner"] == pid]:
            del self.units[uid]
        for bid in [k for k, b in self.builds.items() if b["owner"] == pid]:
            del self.builds[bid]
        if by in self.p:
            self.p[by]["gold"] += L.garage_bounty(sum(p["lv"].values()))  # the midgame prize: 300 + 20 / victim level
            self.p[by]["gk"] += 1
        self.emit("garage_down", who=p["name"], by=taker, pid=pid, army=army)

    def _towers(self, dt):
        spec = BUILDINGS["tower"]
        for b in list(self.builds.values()):
            if b["kind"] != "tower":
                continue
            b["cd"] -= dt
            if b["cd"] > 0:
                continue
            foes = [u for u in near(self.grid, CELL, b["x"], b["y"], spec["range"])  # BG1: its own reach
                    if u["owner"] != b["owner"] and u["id"] in self.units and dist(u["x"], u["y"], b["x"], b["y"]) <= spec["range"]]
            if foes:
                v = min(foes, key=lambda u: dist(u["x"], u["y"], b["x"], b["y"]))
                b["cd"] = spec["cd"]
                self.emit("shot", x=b["x"], y=b["y"], x2=r1(v["x"]), y2=r1(v["y"]))
                self._damage(("u", v["id"]), spec["dmg"], b["owner"])

    # ---------------------------------------------------------------- bots
    def _bot(self, pid, dt):
        """The bot rally rule (step 4 brief, rules 1-5), thought over every 1-2 s."""
        p = self.p[pid]
        ai = p["ai"]
        ai["t"] -= dt
        if ai["t"] > 0:
            return
        ai["t"] = 1.0 + self.rng.random()
        # (5) one tower on the gate facing the nearest neighbour once t > 20 s
        if self.t > 20 and p["gold"] >= BUILDINGS["tower"]["cost"] and not any(
                b["owner"] == pid and b["kind"] == "tower" for b in self.builds.values()):
            self._gate_tower(pid)
        order = sorted(TRACKS, key=lambda k: cost(k, p["lv"][k]) * (0.6 if k in ("count", "damage") else 1.0))
        for k in order:
            if self.buy(pid, k):
                break
        mine = [u for u in self.units.values() if u["owner"] == pid]
        home = self._yard(p["gx"], p["gy"])
        # (4) recall: raiders outnumber the grunts at home by 3 and the Garage is under 70%
        at_home = sum(1 for u in mine if self._in_plot(pid, u["x"], u["y"]))
        if len(self.raiders.get(pid, ())) >= at_home + 3 and p["garage"] < 0.7 * p["gmax"]:
            ai["tgt"], p["rally"] = None, home
            return
        # (3) commit: keep the target until it is out or the army is down to 2 (then rally home)
        tgt = ai.get("tgt")
        if tgt is not None and (tgt not in self.p or self.p[tgt]["out"] or len(mine) < 3):
            ai["tgt"], tgt, p["rally"] = None, None, home
        foes = [q for q, o in self.p.items() if q != pid and not o["out"]]
        # (1) muster: max(5, ceil(0.7 x count)) grunts and t >= 10 s
        if tgt is None and foes and self.t >= 10 and len(mine) >= max(5, math.ceil(0.7 * self.stats(pid)["count"])):
            speed, walk = self.stats(pid)["speed"], self.map.walk[p["home"]]

            def score(q):  # (2) nav walk time x (0.5 + its Garage HP share) x 1.5 per other bot already on it
                o = self.p[q]
                others = sum(1 for b in self.bots if b != pid and not self.p[b]["out"] and self.p[b]["ai"].get("tgt") == q)
                return walk[o["home"]] / speed * (0.5 + o["garage"] / o["gmax"]) * 1.5 ** others

            tgt = ai["tgt"] = min(foes, key=score)
        if tgt is not None:
            p["rally"] = (self.p[tgt]["gx"], self.p[tgt]["gy"])
        elif len(mine) < 3:
            p["rally"] = home

    def _gate_tower(self, pid):
        """Bot rule (5): a tower just inside the gate that faces the nearest neighbour (by walk), beside the lane."""
        p = self.p[pid]
        others = [o for q, o in self.p.items() if q != pid and not o["out"]]
        if not others:
            return False
        o = min(others, key=lambda o: self.map.walk[p["home"]][o["home"]])
        dx, dy = o["gx"] - p["gx"], o["gy"] - p["gy"]
        sx, sy = ((1 if dx > 0 else -1), 0) if abs(dx) >= abs(dy) else (0, (1 if dy > 0 else -1))
        for depth in (110, 160, 210):
            inx, iny = p["gx"] + sx * (PLOT / 2 - WALL - depth), p["gy"] + sy * (PLOT / 2 - WALL - depth)
            for side in (1, -1):
                off = side * (GATE / 2 + BUILDINGS["tower"]["r"] + 12)  # beside the gate, the lane stays open
                if self.build(pid, "tower", inx + abs(sy) * off, iny + abs(sx) * off):
                    return True
        return False

    # ---------------------------------------------------------------- view
    def static(self):
        m = self.map
        # the map (step 5): plots (every seat's, empty ones too), walls, the worn paths along the nav routes, and the
        # camera's limits (tech B8: the client clamps zoom from min_zoom / view_short only)
        return {"size": m.size, "plot": PLOT, "wall": WALL, "layout": m.name, "plots": [list(r) for r in m.plots],
                "walls": m.walls, "roads": m.roads, "min_zoom": m.min_zoom, "view_short": m.view_short,
                "tracks": {k: {"label": v[0], "base": v[1], "does": v[2],
                               "levels": [track_text(k, lv) for lv in range(MAX_LEVEL + 1)]} for k, v in TRACKS.items()},
                "max": MAX_LEVEL, "score_cols": SCORE_COLS,
                "buildings": {k: {"label": v["label"], "cost": v["cost"],  # + the footprint (the client's ghost)
                                  **{q: v[q] for q in ("w", "h", "r") if q in v}} for k, v in BUILDINGS.items()}}

    def score_rows(self):
        """The scoreboard's rows (Tab in game, and the game-over table): sorted by the win rule, Garages standing
        first, then kills (the time-limit winner). The client builds the same rows from `bases` (scoreboardLogic.ts)."""
        rows = [{"id": q, "n": p["name"], "bot": q in self.bots, "sw": p["color"], "out": p["out"],
                 "st": "Out" if p["out"] else "Alive", "hp": round(100 * p["garage"] / p["gmax"]), "n_units": p["n_units"],
                 "k": p["kills"], "lost": p["lost"], "gk": p["gk"], "bling": sum(p["lv"].values())} for q, p in self.p.items()]
        rows.sort(key=lambda r: (r["out"], -r["k"]))
        return rows

    def summary(self):
        """The game-over table: the same columns and rows as the in-game scoreboard; the winner on top. Each row also
        carries `lv` {track: level} and `track_cols` [[slot, label]] lists the tracks (feedback 0323910d)."""
        if not self.result:
            return None
        rows = self.score_rows()
        if self.result.startswith("Draw"):
            teams = [{"name": "Everyone", "won": False, "draw": True, "note": "the last Garages fell together", "players": rows}]
        else:
            top = rows[0]
            note = "last Garage standing" if "standing" in self.result else f"{top['k']} kills"
            teams = [{"name": top["n"], "won": True, "note": note, "players": rows[:1]}]
            if rows[1:]:
                teams.append({"name": "The rest", "won": False, "note": f"{sum(r['out'] for r in rows[1:])} Garages fell",
                              "players": rows[1:]})
        # feedback 0323910d: every player's level in each upgrade track (keys only from TRACKS), here only: the live
        # `bases[]` snapshot is untouched and the summary goes out only at game over (tech BL1)
        for t in teams:
            for r in t["players"]:
                r["lv"] = {k: int(self.p[r["id"]]["lv"][k]) for k in TRACKS}
        # each fallen player's own line: who took their Garage and how far their army was (game-designer, step 5)
        return {"teams": teams, "cols": SCORE_COLS, "track_cols": [[k, v[0]] for k, v in TRACKS.items()],
                "fell": {q: p["fell"] for q, p in self.p.items() if p["fell"]}}

    def _sees(self, pid, x, y, mine=None):
        """Fog of war: is (x, y) within sight of anything `pid` owns? (`mine`: pid's grunts bucketed by SIGHT["grunt"])"""
        p = self.p[pid]
        if p["out"]:
            return True
        if dist(x, y, p["gx"], p["gy"]) <= SIGHT["garage"]:
            return True
        own = (u for u in self.units.values() if u["owner"] == pid) if mine is None else near(mine, SIGHT["grunt"], x, y)
        for u in own:
            if dist(x, y, u["x"], u["y"]) <= SIGHT["grunt"]:
                return True
        for b in self.builds.values():
            if b["owner"] == pid and dist(x, y, b["x"], b["y"]) <= SIGHT[b["kind"]]:
                return True
        return False

    def paths(self, pid):
        """The owner's queued paths for the snapshot (tech S3): grunts with the same queue share one entry
        [[ids], [[x, y], ...]] (route.view: at most 64 points each), PATH_POINTS points in all."""
        groups: dict = {}
        for u in self.units.values():
            if u["owner"] == pid and u["route"] and not u["hold"]:
                key = tuple(u["route"][:64])
                groups.setdefault(key, []).append(u["id"])
        out, left = [], PATH_POINTS
        for key, ids in groups.items():
            pts = route.view(list(key), round)[:max(1, left)]
            left -= len(pts)
            out.append([ids, pts])
            if left <= 0:
                break
        return out

    def view(self, pid):
        me = self.p.get(pid)
        fog = me is not None and not me["out"]
        mine = bucket((u for u in self.units.values() if u["owner"] == pid), SIGHT["grunt"], lambda u: (u["x"], u["y"]))
        seen = (lambda x, y: self._sees(pid, x, y, mine)) if fog else (lambda x, y: True)
        hp = {q: self.stats(q)["hp"] for q in self.p}
        units = [[u["id"], u["owner"], r1(u["x"]), r1(u["y"]), round(u["hp"] / hp[u["owner"]], 2),
                  1 if u["fight"] else 0, 1 if u["route"] and u["owner"] == pid else 0]
                 for u in self.units.values() if u["owner"] == pid or seen(u["x"], u["y"])]
        builds = [[b["id"], b["kind"], b["owner"], b["x"], b["y"], 1 if b["rot"] else 0,
                   round(b["hp"] / BUILDINGS[b["kind"]]["hp"], 2)] for b in self.builds.values()
                  if b["owner"] == pid or seen(b["x"], b["y"])]
        out = {
            "t": round(self.t), "tl": self.time_limit, "fog": fog,
            "units": units, "builds": builds,
            "bases": [{"id": q, "n": p["name"], "c": p["color"], "x": p["gx"], "y": p["gy"], "home": p["home"],
                       "hp": round(p["garage"] / p["gmax"], 2), "out": p["out"], "k": p["kills"], "lv": p["lv"],
                       "lost": p["lost"], "gk": p["gk"], "n_units": p["n_units"]}
                      for q, p in self.p.items()],
        }
        if me:
            s = self.stats(pid)
            out["me"] = {"id": pid, "gold": int(me["gold"]), "lv": me["lv"], "rally": [r1(me["rally"][0]), r1(me["rally"][1])],
                         "out": me["out"], "count": s["count"], "have": sum(1 for u in self.units.values() if u["owner"] == pid),
                         "costs": {k: cost(k, me["lv"][k]) for k in TRACKS}, "income": INCOME,
                         "sight": SIGHT, "home": me["home"], "paths": self.paths(pid)}
        return out
