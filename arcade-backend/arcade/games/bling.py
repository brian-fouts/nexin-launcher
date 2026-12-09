"""Bling My Grunt: free-for-all base wars (docs/arcade/bling-my-grunt.md), rebuilt to the owner's spec (2026-12-07):

- "grunt upgrades include: attack speed, move speed, armor, health, health regen rate, number of units, attack damage,
  splash damage" - eight tracks, "every upgrade should have, lets say 20 levels", and "each grunt upgrade must be
  visually shown as a modification to the base character" (the client dresses every grunt you own by your levels).
- "there are also buildings that can be placed, such as barracades to keep enemies out of your base, and towers to
  defend enemies that are attacking your base".
- "you get gold for upgrades as a distribution over time (passive) and you get gold from killing other grunts and
  buildings".
- "you will need to implement fog of war, and the grid layout": the map is a 3 x 3 grid of walled base plots (the
  reference's minimap), grass corridors between them, gates in every plot wall; the middle plot is the Bouncer's.
  Positions are continuous (no grid movement); grunts route through the gates.

Your Garage spawns grunts up to your grunt count; you never micro them, you point them (rally). Last Garage standing
wins; on time, most kills."""
import heapq
import math

from .base import BaseGame, circle_rect_push, clamp, dist, num, r1

TICK = 20
PLOT, GAP = 600, 150
N = 3
SIZE = N * PLOT + (N + 1) * GAP  # 2400
WALL, GATE = 26, 170  # plot wall thickness; the gap in the middle of every side
GARAGE_HP, GARAGE_R = 3000, 50
R = 11  # a grunt's radius
GRUNT = dict(hp=120, dmg=12, speed=75, range=26, cd=1.1, armor=0)
AGGRO = 260  # owner: "the perception radius needs to increase so they will auto-attack stuff in their base"
SIGHT = dict(grunt=230, tower=300, barricade=120, garage=380)  # fog of war: what you see around your things
START_GOLD = 150
INCOME = 4.0  # gold a second, for everyone still in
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
    "barricade": dict(cost=35, hp=700, w=90, h=22, label="Barricade", bounty=12),
    "tower": dict(cost=120, hp=650, r=22, label="Tower", bounty=45, dmg=24, range=240, cd=1.0),
}
BOUNTY_GRUNT, BOUNTY_GARAGE = 10, 300
BOSS = dict(hp=4200, dmg=50, range=60, cd=1.4, regen=10, bounty=400, respawn=75)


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
        return f"{a} armor (-{round(100 * armor_cut(a))}% damage taken)"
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


def plot_rect(i, j):
    return (GAP + i * (PLOT + GAP), GAP + j * (PLOT + GAP), PLOT, PLOT)


def plot_center(i, j):
    x, y, w, h = plot_rect(i, j)
    return (x + w / 2, y + h / 2)


# the 8 base plots round the edge (clockwise from the top left), the Bouncer's in the middle
HOMES = [(0, 0), (1, 0), (2, 0), (2, 1), (2, 2), (1, 2), (0, 2), (0, 1)]
MIDDLE = (1, 1)


def plot_walls(i, j):
    """Each side of a plot is two wall pieces with a GATE-wide gap in the middle."""
    x, y, w, h = plot_rect(i, j)
    side = (PLOT - GATE) / 2
    return [
        (x, y, side, WALL), (x + side + GATE, y, side, WALL),  # top
        (x, y + h - WALL, side, WALL), (x + side + GATE, y + h - WALL, side, WALL),  # bottom
        (x, y, WALL, side), (x, y + side + GATE, WALL, side),  # left
        (x + w - WALL, y, WALL, side), (x + w - WALL, y + side + GATE, WALL, side),  # right
    ]


WALLS = [r for i in range(N) for j in range(N) for r in plot_walls(i, j)]


def seg_clear(x1, y1, x2, y2, rects, pad=R):
    """True when a body of radius `pad` can walk straight from (x1, y1) to (x2, y2) without touching any rect."""
    steps = max(1, int(dist(x1, y1, x2, y2) / 10))
    for k in range(steps + 1):
        t = k / steps
        px, py = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
        for (rx, ry, rw, rh) in rects:
            if rx - pad < px < rx + rw + pad and ry - pad < py < ry + rh + pad:
                return False
    return True


def _nav_nodes():
    """Waypoints: every plot's centre, a point just inside and just outside each gate, and every corridor crossing."""
    nodes = []
    for i in range(N):
        for j in range(N):
            x, y, w, h = plot_rect(i, j)
            cx, cy = x + w / 2, y + h / 2
            nodes.append((cx, cy))
            for (dx, dy) in ((0, -1), (0, 1), (-1, 0), (1, 0)):
                gx, gy = cx + dx * PLOT / 2, cy + dy * PLOT / 2
                nodes.append((gx - dx * 60, gy - dy * 60))
                nodes.append((gx + dx * GAP / 2, gy + dy * GAP / 2))
    for a in range(N + 1):
        for b in range(N + 1):
            nodes.append((GAP / 2 + a * (PLOT + GAP), GAP / 2 + b * (PLOT + GAP)))
    return nodes


NODES = _nav_nodes()


def _nav_table():
    """next_hop[a][b]: the next waypoint on the shortest walk from waypoint a to b (straight, wall-free hops)."""
    n = len(NODES)
    adj = [[] for _ in range(n)]
    for a in range(n):
        for b in range(a + 1, n):
            d = dist(*NODES[a], *NODES[b])
            if d < PLOT + GAP and seg_clear(*NODES[a], *NODES[b], WALLS):
                adj[a].append((b, d))
                adj[b].append((a, d))
    nxt = [[-1] * n for _ in range(n)]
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
        nxt[src] = first
    return nxt


NEXT = _nav_table()


class Game(BaseGame):
    TICK = TICK
    SEND_EVERY = 2
    MAX_BOTS = 7

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.time_limit = 60 * float(self.settings.get("time_limit", 20) or 20)
        self.start_gold = num(self.settings.get("starting_gold"), START_GOLD, 0, 100000)
        self.p: dict = {}
        self.units: dict = {}
        self.builds: dict = {}
        self.nid = 0
        mx, my = plot_center(*MIDDLE)
        self.boss = {"x": mx, "y": my, "hp": BOSS["hp"], "alive": True, "cd": 0.0, "respawn": 0.0}
        self.started = False

    # ---------------------------------------------------------------- players
    def add_player(self, pid, name):
        if pid in self.p:
            return True
        if self.started or len(self.p) >= len(HOMES):
            return False
        home = HOMES[len(self.p)]
        gx, gy = plot_center(*home)
        self.p[pid] = {"name": name, "color": len(self.p), "home": home, "gx": gx, "gy": gy, "garage": GARAGE_HP,
                       "gold": float(self.start_gold), "lv": {k: 0 for k in TRACKS}, "spawn": 0.0, "kills": 0,
                       "rally": self._yard(gx, gy), "out": False, "ai": {"t": 0.0}}
        self.names[pid] = name
        return True

    def begin(self):
        self.started = True

    @staticmethod
    def _yard(gx, gy):
        """The default rally point: in your yard, between the Garage and the gate toward the middle."""
        cx, cy = SIZE / 2, SIZE / 2
        d = dist(gx, gy, cx, cy) or 1
        return (gx + (cx - gx) / d * 170, gy + (cy - gy) / d * 170)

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
            p["rally"] = (num(msg.get("x"), p["gx"], 0, SIZE), num(msg.get("y"), p["gy"], 0, SIZE))
        elif act in ("order", "release"):
            # owner: "i need to be able to select some units and move them without moving others": the chosen grunts go
            # (and fight their way) to the spot and stay there; the rest keep following the rally point
            ids = msg.get("ids") if isinstance(msg.get("ids"), list) else []
            spot = (num(msg.get("x"), p["gx"], 0, SIZE), num(msg.get("y"), p["gy"], 0, SIZE))
            for i in ids[:200]:
                u = self.units.get(int(num(i, -1)))
                if u and u["owner"] == pid:
                    u["order"] = spot if act == "order" else None
                    u["hold"] = False
                    u["tgt"], u["retarget"], u["via"] = None, 0.0, None
        elif act == "stop":
            # owner: "the S key should clear the command queue and make the selected units stop moving. They will still
            # respond to agro": each chosen grunt holds where it stands (an order on its own spot); _find still pulls it
            # into fights within AGGRO
            ids = msg.get("ids") if isinstance(msg.get("ids"), list) else []
            for i in ids[:200]:
                u = self.units.get(int(num(i, -1)))
                if u and u["owner"] == pid:
                    u["order"], u["hold"] = (u["x"], u["y"]), True
                    u["tgt"], u["retarget"], u["via"] = None, 0.0, None
        elif act == "buy":
            self.buy(pid, msg.get("slot"))
        elif act == "build":
            self.build(pid, str(msg.get("kind")), num(msg.get("x"), -1, -1, SIZE), num(msg.get("y"), -1, -1, SIZE),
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
        px, py, pw, ph = plot_rect(*p["home"])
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

    def worth(self, pid):
        return BOUNTY_GRUNT + sum(self.p[pid]["lv"].values())

    # ---------------------------------------------------------------- simulation
    def step(self, dt):
        if self.result or not self.started:
            return
        self.t += dt
        for pid, p in self.p.items():
            if p["out"]:
                continue
            p["gold"] += INCOME * dt
            mine = [u for u in self.units.values() if u["owner"] == pid]
            p["spawn"] -= dt
            if p["spawn"] <= 0 and len(mine) < self.stats(pid)["count"]:
                p["spawn"] = SPAWN_EVERY
                self._spawn(pid)
        for pid in self.bots:
            if not self.p[pid]["out"]:
                self._bot(pid, dt)
        self._units(dt)
        self._towers(dt)
        self._boss(dt)
        alive = [pid for pid, p in self.p.items() if not p["out"]]
        if len(self.p) > 1 and len(alive) == 1:
            self.result = f"{self.names[alive[0]]} won (last Garage standing)"
        elif not alive and self.p:
            self.result = "the Bouncer won"
        elif self.t >= self.time_limit:
            top = max(self.p, key=lambda q: (not self.p[q]["out"], self.p[q]["kills"]))
            self.result = f"{self.names[top]} won on time ({self.p[top]['kills']} kills)"

    def _spawn(self, pid):
        p, s = self.p[pid], self.stats(pid)
        a = self.rng.uniform(0, 2 * math.pi)
        uid = self._id()
        self.units[uid] = {"id": uid, "owner": pid, "x": p["gx"] + math.cos(a) * (GARAGE_R + 16),
                           "y": p["gy"] + math.sin(a) * (GARAGE_R + 16), "hp": float(s["hp"]), "cd": 0.0, "tgt": None,
                           "retarget": 0.0, "fight": False, "via": None, "stuck": 0.0}

    def _obstacles(self):
        return WALLS + [b["rect"] for b in self.builds.values() if b["kind"] == "barricade"]

    def _in_plot(self, pid, x, y):
        px, py, pw, ph = plot_rect(*self.p[pid]["home"])
        return px <= x <= px + pw and py <= y <= py + ph

    def _find(self, u):
        """The nearest enemy within aggro: grunts first, then buildings, then Garages; the Bouncer if he's close. A grunt
        inside its own base goes for any enemy grunt inside the base, however far across the yard."""
        if self._in_plot(u["owner"], u["x"], u["y"]):
            raiders = [v for v in self.units.values() if v["owner"] != u["owner"] and self._in_plot(u["owner"], v["x"], v["y"])]
            if raiders:
                return ("u", min(raiders, key=lambda v: dist(u["x"], u["y"], v["x"], v["y"]))["id"])
        best, bd = None, AGGRO
        for v in self.units.values():
            if v["owner"] != u["owner"]:
                d = dist(u["x"], u["y"], v["x"], v["y"])
                if d < bd:
                    best, bd = ("u", v["id"]), d
        for b in self.builds.values():
            if b["owner"] != u["owner"]:
                d = dist(u["x"], u["y"], b["x"], b["y"]) - 20
                if d < bd * 0.9:
                    best, bd = ("b", b["id"]), d
        for q, p in self.p.items():
            if q != u["owner"] and not p["out"]:
                d = dist(u["x"], u["y"], p["gx"], p["gy"]) - GARAGE_R
                if d < bd:
                    best, bd = ("g", q), d
        if self.boss["alive"] and dist(u["x"], u["y"], self.boss["x"], self.boss["y"]) < AGGRO * 0.8:
            best = ("boss", 0)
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
        return (self.boss["x"], self.boss["y"], 30) if self.boss["alive"] else None

    def _nearest_node(self, x, y):
        best, bd = 0, math.inf
        for k, (nx, ny) in enumerate(NODES):
            d = dist(x, y, nx, ny)
            if d < bd and seg_clear(x, y, nx, ny, WALLS, R * 0.5):
                best, bd = k, d
        return best

    def _steer(self, u, tx, ty):
        """Where to walk next toward (tx, ty): straight if the way is clear, else the next waypoint round the walls."""
        if seg_clear(u["x"], u["y"], tx, ty, WALLS, R * 0.7):
            u["via"] = None
            return tx, ty
        goal = self._nearest_node(tx, ty)
        if u["via"] is not None and dist(u["x"], u["y"], *NODES[u["via"]]) > 14:
            return NODES[u["via"]]
        here = self._nearest_node(u["x"], u["y"]) if u["via"] is None else u["via"]
        nxt = here if u["via"] is None else NEXT[here][goal]
        if nxt < 0 or nxt == here and u["via"] is not None:
            nxt = goal
        u["via"] = nxt
        return NODES[nxt]

    def _units(self, dt):
        obstacles = self._obstacles()
        for u in list(self.units.values()):
            if u["id"] not in self.units:
                continue
            s = self.stats(u["owner"])
            u["hp"] = min(s["hp"], u["hp"] + s["regen"] * dt)
            u["cd"] = max(0.0, u["cd"] - dt)
            u["retarget"] -= dt
            if u["retarget"] <= 0 or u["tgt"] is None or self._pos(u["tgt"]) is None:
                u["tgt"] = self._find(u)
                u["retarget"] = 0.4 + self.rng.random() * 0.3
            pos = self._pos(u["tgt"]) if u["tgt"] else None
            if pos is None:  # gather round its order or the rally point, each on its own spot of a little spiral (no clump)
                rx, ry = u.get("order") or self.p[u["owner"]]["rally"]
                k = 0 if u.get("hold") else u["id"] % 24  # a stopped grunt holds its own spot, no spiral
                a, rr = k * 2.39996, 16 * math.sqrt(k)
                tx, ty, rad = rx + math.cos(a) * rr, ry + math.sin(a) * rr, 0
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
                continue  # at the rally point
            wx, wy = self._steer(u, tx, ty)
            dd = dist(u["x"], u["y"], wx, wy) or 1
            step = s["speed"] * dt
            nx, ny = u["x"] + (wx - u["x"]) / dd * step, u["y"] + (wy - u["y"]) / dd * step
            for v in self.units.values():  # don't stack
                if v is not u and v["owner"] == u["owner"] and abs(v["x"] - nx) + abs(v["y"] - ny) < R * 1.6:
                    nx += (nx - v["x"]) * 0.08 or self.rng.uniform(-0.5, 0.5)
                    ny += (ny - v["y"]) * 0.08 or self.rng.uniform(-0.5, 0.5)
            for rect in obstacles:
                nx, ny, _ = circle_rect_push(nx, ny, R, rect)
            moved = dist(u["x"], u["y"], nx, ny)
            u["x"], u["y"] = clamp(nx, R, SIZE - R), clamp(ny, R, SIZE - R)
            # blocked by an enemy barricade: smash it
            u["stuck"] = u["stuck"] + dt if moved < step * 0.3 else 0.0
            if u["stuck"] > 0.6:
                near = [b for b in self.builds.values() if b["owner"] != u["owner"] and b["kind"] == "barricade"
                        and dist(u["x"], u["y"], b["x"], b["y"]) < 90]
                if near:
                    u["tgt"] = ("b", min(near, key=lambda b: dist(u["x"], u["y"], b["x"], b["y"]))["id"])
                    u["retarget"] = 2.0
                u["stuck"] = 0.0

    def _strike(self, u, s, tgt, tx, ty):
        self.emit("swing", x=r1(u["x"]), y=r1(u["y"]), id=u["id"])
        self._damage(tgt, s["dmg"], u["owner"])
        if s["splash_k"]:  # splash: everything enemy round the target takes a share
            self.emit("splash", x=r1(tx), y=r1(ty), r=s["splash_r"])
            for v in list(self.units.values()):
                if v["owner"] != u["owner"] and (tgt[0] != "u" or v["id"] != tgt[1]) and dist(v["x"], v["y"], tx, ty) <= s["splash_r"]:
                    self._damage(("u", v["id"]), s["dmg"] * s["splash_k"], u["owner"])

    def _damage(self, tgt, dmg, by):
        kind, ref = tgt
        if kind == "u":
            v = self.units.get(ref)
            if not v:
                return
            v["hp"] -= dmg * (1 - self.armor_cut(self.stats(v["owner"])["armor"]))
            if v["hp"] <= 0:
                del self.units[ref]
                self.emit("die", x=r1(v["x"]), y=r1(v["y"]), id=ref)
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
            if p["garage"] <= 0:
                self._eliminate(ref, by)
        elif kind == "boss" and self.boss["alive"]:
            self.boss["hp"] -= dmg
            if self.boss["hp"] <= 0:
                self.boss.update(alive=False, respawn=BOSS["respawn"])
                self.emit("boss_down", by=self.names.get(by, "?"))
                if by in self.p:
                    self.p[by]["gold"] += BOSS["bounty"]

    def _eliminate(self, pid, by):
        p = self.p[pid]
        p["out"], p["garage"] = True, 0
        for uid in [k for k, u in self.units.items() if u["owner"] == pid]:
            del self.units[uid]
        for bid in [k for k, b in self.builds.items() if b["owner"] == pid]:
            del self.builds[bid]
        if by in self.p:
            self.p[by]["gold"] += BOUNTY_GARAGE
        self.emit("garage_down", who=p["name"], by=self.names.get(by, "the Bouncer"))

    def _towers(self, dt):
        spec = BUILDINGS["tower"]
        for b in list(self.builds.values()):
            if b["kind"] != "tower":
                continue
            b["cd"] -= dt
            if b["cd"] > 0:
                continue
            near = [u for u in self.units.values() if u["owner"] != b["owner"] and dist(u["x"], u["y"], b["x"], b["y"]) <= spec["range"]]
            if near:
                v = min(near, key=lambda u: dist(u["x"], u["y"], b["x"], b["y"]))
                b["cd"] = spec["cd"]
                self.emit("shot", x=b["x"], y=b["y"], x2=r1(v["x"]), y2=r1(v["y"]))
                self._damage(("u", v["id"]), spec["dmg"], b["owner"])

    def _boss(self, dt):
        bo = self.boss
        if not bo["alive"]:
            bo["respawn"] -= dt
            if bo["respawn"] <= 0:
                bo.update(alive=True, hp=BOSS["hp"])
            return
        bo["hp"] = min(BOSS["hp"], bo["hp"] + BOSS["regen"] * dt)
        bo["cd"] -= dt
        near = [u for u in self.units.values() if dist(u["x"], u["y"], bo["x"], bo["y"]) <= BOSS["range"] + R]
        if near and bo["cd"] <= 0:
            bo["cd"] = BOSS["cd"]
            v = min(near, key=lambda u: u["hp"])
            self.emit("smash", x=r1(v["x"]), y=r1(v["y"]))
            self._damage(("u", v["id"]), BOSS["dmg"], None)

    # ---------------------------------------------------------------- bots
    def _bot(self, pid, dt):
        p = self.p[pid]
        ai = p["ai"]
        ai["t"] -= dt
        if ai["t"] > 0:
            return
        ai["t"] = 1.0 + self.rng.random()
        mine_b = [b for b in self.builds.values() if b["owner"] == pid]
        # a couple of towers by the gates and a barricade, then bling
        if len([b for b in mine_b if b["kind"] == "tower"]) < 2 and p["gold"] >= BUILDINGS["tower"]["cost"] and self.t > 20:
            px, py, pw, ph = plot_rect(*p["home"])
            for _ in range(10):
                if self.build(pid, "tower", self.rng.uniform(px + 70, px + pw - 70), self.rng.uniform(py + 70, py + ph - 70)):
                    break
        order = sorted(TRACKS, key=lambda k: cost(k, p["lv"][k]) * (0.6 if k in ("count", "damage") else 1.0))
        for k in order:
            if self.buy(pid, k):
                break
        mine = [u for u in self.units.values() if u["owner"] == pid]
        foes = [q for q, o in self.p.items() if q != pid and not o["out"]]
        if foes and len(mine) >= max(5, int(self.stats(pid)["count"] * 0.7)):
            q = min(foes, key=lambda q: dist(p["gx"], p["gy"], self.p[q]["gx"], self.p[q]["gy"]) * (0.5 + self.p[q]["garage"] / GARAGE_HP))
            p["rally"] = (self.p[q]["gx"], self.p[q]["gy"])
        elif len(mine) < 3:
            p["rally"] = self._yard(p["gx"], p["gy"])

    # ---------------------------------------------------------------- view
    def static(self):
        return {"size": SIZE, "plot": PLOT, "gap": GAP, "n": N, "walls": WALLS, "middle": list(MIDDLE),
                "tracks": {k: {"label": v[0], "base": v[1], "does": v[2],
                               "levels": [track_text(k, lv) for lv in range(MAX_LEVEL + 1)]} for k, v in TRACKS.items()},
                "max": MAX_LEVEL,
                "buildings": {k: {"label": v["label"], "cost": v["cost"]} for k, v in BUILDINGS.items()}}

    def _sees(self, pid, x, y):
        """Fog of war: is (x, y) within sight of anything `pid` owns?"""
        p = self.p[pid]
        if p["out"]:
            return True
        if dist(x, y, p["gx"], p["gy"]) <= SIGHT["garage"]:
            return True
        for u in self.units.values():
            if u["owner"] == pid and dist(x, y, u["x"], u["y"]) <= SIGHT["grunt"]:
                return True
        for b in self.builds.values():
            if b["owner"] == pid and dist(x, y, b["x"], b["y"]) <= SIGHT[b["kind"]]:
                return True
        return False

    def view(self, pid):
        me = self.p.get(pid)
        fog = me is not None and not me["out"]
        seen = (lambda x, y: self._sees(pid, x, y)) if fog else (lambda x, y: True)
        units = [[u["id"], u["owner"], r1(u["x"]), r1(u["y"]), round(u["hp"] / self.stats(u["owner"])["hp"], 2),
                  1 if u["fight"] else 0, 1 if u.get("order") and u["owner"] == pid else 0]
                 for u in self.units.values() if u["owner"] == pid or seen(u["x"], u["y"])]
        builds = [[b["id"], b["kind"], b["owner"], b["x"], b["y"], 1 if b["rot"] else 0,
                   round(b["hp"] / BUILDINGS[b["kind"]]["hp"], 2)] for b in self.builds.values()
                  if b["owner"] == pid or seen(b["x"], b["y"])]
        out = {
            "t": round(self.t), "tl": self.time_limit, "fog": fog,
            "units": units, "builds": builds,
            "bases": [{"id": q, "n": p["name"], "c": p["color"], "x": p["gx"], "y": p["gy"], "home": list(p["home"]),
                       "hp": round(p["garage"] / GARAGE_HP, 2), "out": p["out"], "k": p["kills"], "lv": p["lv"]}
                      for q, p in self.p.items()],
            "boss": {"x": self.boss["x"], "y": self.boss["y"], "hp": round(self.boss["hp"] / BOSS["hp"], 2),
                     "alive": self.boss["alive"], "rs": round(max(0, self.boss["respawn"]))},
        }
        if me:
            s = self.stats(pid)
            out["me"] = {"id": pid, "gold": int(me["gold"]), "lv": me["lv"], "rally": [r1(me["rally"][0]), r1(me["rally"][1])],
                         "out": me["out"], "count": s["count"], "have": sum(1 for u in self.units.values() if u["owner"] == pid),
                         "costs": {k: cost(k, me["lv"][k]) for k in TRACKS}, "income": INCOME,
                         "sight": SIGHT, "home": list(me["home"])}
        return out
