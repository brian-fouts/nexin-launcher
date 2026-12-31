"""Nexin Tanks (docs/arcade/nexin-tanks.md; how it is built: docs/tech/nexin-tanks.md): tanks from up to four cities on one
large map. Build 1: driving, the cannon and the holding cell. There is no end: a game runs until its last player leaves.

Players and tanks are separate: a player in the holding cell is a person on foot and has no tank. A tank has a turret that
always points where the hull does (a second player may get it one day)."""
import math
from collections import deque

from . import tanks_data as D
from . import tanks_drive as drive
from . import tanks_map
from .base import BaseGame, r1

NAME_MAX = 24


class Player:
    def __init__(self, pid, n, name, team):
        self.pid, self.n, self.name, self.team = pid, n, name, team
        self.keys = 0
        self.queue = deque()  # (step number, keys) the page has sent and no step has used
        self.last = -1  # the newest step number taken in
        self.held = 0  # steps since the page last had something for us
        self.ack = -1  # the newest step number used
        self.hp = D.HEALTH
        self.cd = 0.0
        self.tank = None  # [x, y, heading, speed]
        self.foot = None  # the same, in the holding cell
        self.cell_t = 0.0
        self.gone_at = None
        self.kills = self.deaths = 0
        self.wide, self.high = view_box(D.ASPECT_DEFAULT)


class Game(BaseGame):
    TICK = D.TICK
    SEND_EVERY = 2
    MAX_BOTS = 0
    LOG_ABANDONED = False
    view_since = True  # the player list goes out only when it changed

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.map = tanks_map.load()
        self.players: dict = {}
        self.shots: list = []  # [id, x, y, ux, uy, left, flown, shooter pid, damage]
        self._shot = 0
        self._n = 0
        self.steps = 0
        self.board_v = 0
        self.walls = [w for s in self.map.sites for w in cell_walls(s)]
        self.by_site = [[w for w in self.walls if abs(w[0] - s[0]) < 40 and abs(w[1] - s[1]) < 40] for s in self.map.sites]

    # ---------------------------------------------------------------- people
    def add_player(self, pid, name):
        if pid in self.players:
            return True
        if len(self.players) >= D.CITIES * D.PER_CITY:
            return False
        have = [sum(p.team == t for p in self.players.values()) for t in range(D.CITIES)]
        team = min(range(D.CITIES), key=lambda t: (have[t], t))
        self._n += 1
        p = self.players[pid] = Player(pid, self._n, str(name)[:NAME_MAX], team)
        self.names[pid] = p.name
        self.connected[pid] = True
        self._arrive(p)
        self.board_v += 1
        return True

    def add_bot(self, *_):
        return None  # none before the first building a person places (build 3)

    def set_connected(self, pid, connected):
        super().set_connected(pid, connected)
        p = self.players.get(pid)
        if p is None:
            return
        if connected:
            p.gone_at = None
            p.queue.clear()
            p.last = p.ack = -1  # a fresh page counts its steps from 0
        elif p.gone_at is None:
            p.gone_at = self.t
        self.board_v += 1

    def let_go(self, pid):
        p = self.players.get(pid)
        if p:
            p.queue.clear()
            p.keys = 0

    def _remove(self, p):
        del self.players[p.pid]
        self.names.pop(p.pid, None)
        self.connected.pop(p.pid, None)
        self.board_v += 1

    def _arrive(self, p):
        """A fresh tank in front of the city, beside any that stand there."""
        cx, cy, sx, sy = self.map.sites[p.team]
        x0, y0 = cx + D.SPAWN[0], cy + D.SPAWN[1] * sy
        for k in range(9):  # the middle first, then to either side
            x = x0 + (k + 1) // 2 * (1 if k % 2 else -1) * D.SPAWN_GAP
            if all(q.tank is None or math.hypot(q.tank[0] - x, q.tank[1] - y0) >= 2 * D.TANK_R
                   for q in self.players.values()):
                break
        p.tank, p.foot = [x, y0, math.pi / 2 * sy, 0.0], None
        p.hp, p.cd, p.cell_t = D.HEALTH, 0.0, 0.0

    # ---------------------------------------------------------------- the page's word
    def command(self, pid, msg):
        p = self.players.get(pid)
        if p is None:
            return
        if msg.get("act") == "leave":
            self._remove(p)
            return
        shape = msg.get("aspect")
        if type(shape) in (int, float) and math.isfinite(shape):
            p.wide, p.high = view_box(shape)
        first, keys = msg.get("n"), msg.get("k")
        if type(first) is not int or not isinstance(keys, list) or not 0 <= first < 1 << 40:
            return
        for i, k in enumerate(keys[:30]):
            if type(k) is not int:
                return
            if first + i > p.last:
                p.last = first + i
                p.queue.append((first + i, k & D.KEYS))
        while len(p.queue) > D.QUEUE_MAX:  # it fell behind: those steps were driven on the keys it had
            p.ack = p.queue.popleft()[0]

    def _keys(self, p):
        """This step's keys: one step the page sent per step here, so nobody drives faster by sending more."""
        if p.queue:
            p.ack, p.keys = p.queue.popleft()
            p.held = 0
        else:
            p.held += 1
            if p.held > D.HOLD_STEPS:
                p.keys = 0
        return p.keys

    # ---------------------------------------------------------------- one step
    def step(self, dt):
        self.t += dt
        self.steps += 1
        for p in list(self.players.values()):
            if p.gone_at is not None and self.t - p.gone_at >= D.GONE_SECONDS:
                self._remove(p)
                continue
            keys = self._keys(p)
            if p.tank is not None:
                p.cd = max(0.0, p.cd - dt)
                p.tank[:] = drive.drive(self.map, *p.tank, keys, self._near_walls(p.tank))
                if keys & D.FIRE and p.cd <= 1e-9:
                    self._fire(p)
            else:
                p.foot[:] = drive.walk(self.map.sites[p.team], p.foot[0], p.foot[1], p.foot[2], keys)
                p.cell_t -= dt
                if p.cell_t <= 1e-9:
                    self._arrive(p)
        self._apart()
        self._fly(dt)

    def _near_walls(self, tank):
        for s, walls in zip(self.map.sites, self.by_site):
            if abs(tank[0] - s[0]) < 20 and abs(tank[1] - s[1]) < 20:
                return walls
        return ()

    def _apart(self):
        """Tanks can't overlap: two that touch each give way by half, but never into rock, lava or a wall."""
        ts = [p.tank for p in self.players.values() if p.tank is not None]
        for i, a in enumerate(ts):
            for b in ts[i + 1:]:
                dx, dy = b[0] - a[0], b[1] - a[1]
                if abs(dx) >= 2 * D.TANK_R or abs(dy) >= 2 * D.TANK_R:
                    continue
                d = math.hypot(dx, dy)
                gap = 2 * D.TANK_R - d
                if gap <= 0:
                    continue
                ux, uy = (dx / d, dy / d) if d else (1.0, 0.0)
                for q, k in ((a, -gap / 2), (b, gap / 2)):
                    q[0], q[1] = drive.push_out(self.map, q[0] + ux * k, q[1] + uy * k, D.TANK_R, self._near_walls(q))

    def _fire(self, p):
        x, y, a, _ = p.tank
        ux, uy = math.cos(a), math.sin(a)
        p.cd = D.CANNON["every"]
        far = drive.rock_ahead(self.map, x, y, ux, uy, D.CANNON["range"] + D.MUZZLE, self._near_walls(p.tank))
        self._shot += 1
        # it starts in the middle of the tank, so a barrel pushed past a wall can't shoot over it
        self.shots.append([self._shot, x, y, ux, uy, far, 0.0, p.pid, D.CANNON["dmg"]])
        self.emit("shot", i=self._shot, o=p.n, x=round(x, 2), y=round(y, 2), a=round(a, 3), d=round(far, 2),
                  st=far < D.CANNON["range"] + D.MUZZLE)
        self.fx[-1].update(x=round(x, 2), y=round(y, 2), a=round(a, 3), d=round(far, 2))

    def _fly(self, dt):
        keep = []
        for s in self.shots:
            i, x, y, ux, uy, far, flown, pid, dmg = s
            go = min(D.CANNON["speed"] * dt + (D.MUZZLE if flown == 0 else 0.0), far - flown)
            hit, at = None, go
            for q in self.players.values():
                if q.tank is None or q.pid == pid:
                    continue
                t = first_touch(x, y, ux, uy, q.tank[0], q.tank[1], D.SHOT_HIT_R)
                if t is not None and t <= at:
                    hit, at = q, t
            s[1], s[2], s[6] = x + ux * at, y + uy * at, flown + at
            if hit is not None:
                self._hurt(hit, dmg, pid)
                self.emit("hit", i=i)
                self.fx[-1].update(x=round(s[1], 2), y=round(s[2], 2))
            elif s[6] < far - 1e-9:
                keep.append(s)
        self.shots = keep

    def _hurt(self, p, dmg, by):
        p.hp -= dmg
        if p.hp > 0:
            return
        x, y, a, _ = p.tank
        p.tank, p.hp, p.queue = None, 0, deque()
        bx, by_, bw, bh = drive.cell_box(self.map.sites[p.team])
        p.foot = [bx + bw / 2, by_ + bh / 2, math.pi / 2, 0.0]
        p.cell_t = D.CELL_SECONDS
        p.deaths += 1
        k = self.players.get(by)
        if k is not None and k.team != p.team:
            k.kills += 1
        self.board_v += 1
        self.emit("boom", o=p.n, tm=p.team)
        self.fx[-1].update(x=round(x, 2), y=round(y, 2), a=round(a, 3))
        # who did it, for everyone's message log; no place in it
        self.emit("kill", v=p.n, by=k.n if k else 0)

    # ---------------------------------------------------------------- what a page is told
    def _eye(self, pid):
        p = self.players.get(pid)
        if p is None:
            return None
        q = p.tank or p.foot
        return q[0], q[1], p.wide / 2 + D.VIEW_PAD, p.high / 2 + D.VIEW_PAD

    @staticmethod
    def _sees(eye, x, y):
        return eye is not None and abs(x - eye[0]) <= eye[2] and abs(y - eye[1]) <= eye[3]

    def fx_visible(self, pid, e):
        if "x" not in e:
            return pid in self.players
        eye = self._eye(pid)
        if self._sees(eye, e["x"], e["y"]):
            return True
        return e["k"] == "shot" and self._sees(eye, e["x"] + math.cos(e["a"]) * e["d"], e["y"] + math.sin(e["a"]) * e["d"])

    def view(self, pid, since=None):
        me = self.players.get(pid)
        out = {"t": self.steps, "bv": self.board_v}
        if since != self.board_v:
            out["board"] = [[p.n, p.name, p.team, p.kills, p.deaths, 1 if p.gone_at is None else 0]
                            for p in self.players.values()]
        if me is None:  # nobody watches: it would show places no player of yours is
            return out
        eye = self._eye(pid)
        q = me.tank or me.foot
        out["me"] = {"n": me.n, "ack": me.ack, "x": round(q[0], 4), "y": round(q[1], 4), "a": round(q[2], 5),
                     "v": round(q[3], 3), "hp": me.hp, "cd": round(me.cd, 3),
                     **({"cell": r1(max(0.0, me.cell_t))} if me.foot else {})}
        tanks, feet = [], []
        for p in self.players.values():
            if p is me:
                continue
            for q, to in ((p.tank, tanks), (p.foot, feet)):
                if q is not None and self._sees(eye, q[0], q[1]):
                    to.append([p.n, round(q[0], 2), round(q[1], 2), round(q[2], 3), round(q[3], 1)])
        out["tanks"], out["feet"] = tanks, feet
        out["team"] = [[p.n, round(q[0]), round(q[1])] for p in self.players.values()  # for the minimap
                       if p is not me and p.team == me.team and (q := p.tank or p.foot)]
        return out

    def static(self):
        c = D.CANNON
        return {"sites": self.map.sites, "teams": list(D.TEAMS), "viewArea": D.VIEW_AREA, "aspect": [D.ASPECT_MIN, D.ASPECT_MAX], "cell": D.CELL,
                "wall": D.CELL_WALL, "cellSeconds": D.CELL_SECONDS, "health": D.HEALTH, "muzzle": D.MUZZLE,
                "cannon": {"every": c["every"], "range": c["range"], "speed": c["speed"]}}


def view_box(aspect) -> tuple:
    """How wide and high a window of this shape (width / height) shows the map, in tiles."""
    a = min(D.ASPECT_MAX, max(D.ASPECT_MIN, aspect))
    return math.sqrt(D.VIEW_AREA * a), math.sqrt(D.VIEW_AREA / a)


def cell_walls(site) -> list:
    """The four walls round a site's holding cell, outside its yard (x, y, w, h)."""
    x, y, w, h = drive.cell_box(site)
    k = D.CELL_WALL
    return [(x - k, y - k, w + 2 * k, k), (x - k, y + h, w + 2 * k, k), (x - k, y, k, h), (x + w, y, k, h)]


def first_touch(x, y, ux, uy, cx, cy, r):
    """How far along its line (a unit heading) a point first comes within r of (cx, cy); None if never ahead of it."""
    fx, fy = x - cx, y - cy
    c = fx * fx + fy * fy - r * r
    if c <= 0:
        return 0.0
    b = fx * ux + fy * uy
    disc = b * b - c
    if b >= 0 or disc < 0:
        return None
    return -b - math.sqrt(disc)
