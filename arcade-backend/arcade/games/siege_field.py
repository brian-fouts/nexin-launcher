"""Nexin Siege: bodies, shots and turrets on the map, one step at a time. A body is anything alive: soldiers, and later the creatures of
Bug Hunt. Nothing here knows what the match is about (tech M2): the game (siege.py) passes on what happened to the map's mode, and the mode
says who is whose friend (`friends`), so nobody here compares teams himself."""
import math
from collections import deque

from . import siege_data as D
from .siege_move import drive, fly
from .siege_sight import SHIFT, WIDE, Grid, Sight

HIT_PAD = D.BODY_MAX + D.SHOT_R + 11 * D.DT + 0.01


class Body:
    """Something alive: it stands in the grid, is seen by the same sight and is hit by the same shots, whoever moves it."""
    def __init__(self, n: int, team: int, look: int, r: float, hp: float, armour: float = 1.0):
        self.n, self.team, self.look, self.r, self.hp, self.armour = n, team, look, r, hp, armour
        self.x = self.y = self.vx = self.vy = self.a = 0.0
        self.alive = False
        self.firing = 0  # steps it still shows as attacking
        self.kills = self.deaths = 0

    def act(self, field) -> None:
        """One step of something no player moves."""


class Soldier(Body):
    def __init__(self, n: int, pid: str, name: str, team: int, job: str):
        j = D.JOBS[job]
        super().__init__(n, team, j.n, j.r, j.health, j.armour)
        self.pid, self.name = pid, name
        self.back = 0.0  # s until it comes back
        self.keys = 0
        self.queue: deque = deque()  # (number, keys, facing) from the page, one used per step
        self.ack = self.last = -1  # the last input used, the last one got
        self.dry = 0  # steps without an input
        self.owed = 0  # steps it waited for one and may still catch up on
        self.cool = 0.0
        self.reload = self.up = self.rest = 0  # steps (siege_move.py)
        self.energy, self.tired = D.ENERGY, False
        self.pad = None  # the safe area it comes back in
        self.hurt = None  # (t in steps, the way the last shot that hit it came from)
        self.half_w, self.half_h = D.VIEW_W, D.VIEW_H
        self.tags: set = set()  # what the match forbids it: no_ride, no_cloak (tech M3)
        self.cap = math.inf  # and the speed it may not pass
        self.take(job)

    def take(self, job: str):
        self.job, j = job, D.JOBS[job]
        self.j, self.w, self.r, self.look, self.armour = j, D.WEAPONS[j.weapon], j.r, j.n, j.armour
        self.hp, self.ammo = j.health, self.w.magazine
        self.energy, self.rest, self.tired, self.up, self.reload = D.ENERGY, 0, False, 0, 0
        self.load = D.load_factor(j.kit, j.limit)


class Turret:
    """A gun that stands still and looks for somebody by itself."""
    def __init__(self, id_: int, team: int, x: float, y: float):
        self.id, self.team, self.x, self.y = id_, team, x, y
        self.a = 0.0
        self.hp = D.TURRET_HEALTH
        self.target = None
        self.lock = self.cool = 0.0
        self.v = 0  # goes up when what is shown of it changes (tech N4)


class Shot:
    __slots__ = ("id", "x", "y", "vx", "vy", "bounces", "over", "left", "team", "by", "w", "fresh", "row", "n")

    def __init__(self, id_, x, y, a, w, team, by):
        c, s = math.cos(a), math.sin(a)
        self.id, self.x, self.y, self.vx, self.vy = id_, x, y, c * w.speed, s * w.speed
        self.bounces, self.team, self.by, self.w = w.bounces, team, by, w
        self.left = int(D.reach(w, s) / w.speed * D.TICK)  # steps it still flies
        self.over = math.ceil(D.LOW_OVER / w.speed * D.TICK)
        self.fresh = True  # it has not bounced: full damage
        self.row = (-1, "")  # its text for the views, and the step that is from
        self.n = by.ack if isinstance(by, Soldier) else -1  # the input it was fired on: that page shows it already


class Field:
    def __init__(self, m, rng, tell, friends):
        self.m, self.rng, self.tell = m, rng, tell
        self._ask, self._friends = friends, {}
        self.sight, self.grid = Sight(m), Grid()
        self.air = Grid()  # the shots
        self.bodies: dict = {}  # number -> Body, soldiers included
        self.soldiers: dict = {}  # number -> Soldier
        self.turrets: dict = {}
        self.shots: list = []
        self.ended: deque = deque()  # (step, id, x, y): shots that ended where the page can't know
        self.spent: list = []  # those shots, still flying for the pages that couldn't see them end (siege_view.py)
        self.steps = 0
        self.ids = 0
        self.respawn_s, self.starts = D.RESPAWN_S, m.starts
        self.dropped = 0  # shots there was no room for (tech T6: none, ever)

    def next_id(self) -> int:
        self.ids += 1
        return self.ids

    def friends(self, team: int) -> frozenset:
        """The teams this one can't hurt, its own included: the mode's answer, asked once."""
        f = self._friends.get(team)
        if f is None:
            f = self._friends[team] = frozenset(self._ask(team))
        return f

    def add(self, b: Body):
        self.bodies[b.n] = b
        if isinstance(b, Soldier):
            self.soldiers[b.n] = b

    def shots_max(self) -> int:
        return max(D.SHOTS_MAX, D.peak_shots(len(self.soldiers), len(self.turrets)))

    def place(self, s: Soldier, at=None):
        """It comes (back) to life at a starting place."""
        s.x, s.y = at or self.rng.choice(self._room(s))
        s.vx = s.vy = 0.0
        s.take(s.job)
        s.alive, s.back, s.cool, s.firing, s.owed, s.hurt = True, 0.0, 0.0, 0, 0, None
        self.tell("back", s.x, s.y, n=s.n)

    def _room(self, s: Soldier) -> list:
        """The starting places of its safe area, those with nobody on them if there are any."""
        mine = [p for p in self.starts if s.pad is not None and self.m.pad_at(*p) == s.pad] or self.starts
        return [p for p in mine if not any(o.alive and abs(o.x - p[0]) < 1 and abs(o.y - p[1]) < 1 for o in self.soldiers.values())] or mine

    def remove(self, b: Body):
        self.bodies.pop(b.n, None)
        self.soldiers.pop(b.n, None)
        b.alive = False

    def add_turret(self, team: int, x: float, y: float) -> Turret:
        t = Turret(self.next_id(), team, x, y)
        self.turrets[t.id] = t
        return t

    # ---------------------------------------------------------------- one step
    def step(self) -> list:
        """Everybody moves, aims and shoots. Who died: (body, the soldier who did it or None)."""
        self.steps += 1
        self.sight.step()
        for s in self.bodies.values():
            if type(s) is not Soldier:
                s.act(self)
                continue
            self._input(s)
            if s.alive:
                if s.hp < s.j.health and self.m.is_haven(s.x, s.y):
                    s.hp = min(s.j.health, s.hp + D.HEAL)
            else:
                s.back -= D.DT
                if s.back <= 0:
                    self.place(s)
        self.grid.rebuild([s for s in self.bodies.values() if s.alive], HIT_PAD)
        for t in self.turrets.values():
            self._turret(t)
        dead = self._fly()
        self.air.rebuild(self.shots)
        while self.ended and self.ended[0][0] < self.steps - 30:
            self.ended.popleft()
        return dead

    def _input(self, s: Soldier):
        """One input a step, each walked as the page walked it. None came: it waits a moment and catches up later, so a late message moves
        nobody off the page's own way; then the last keys count on for a while. Never more inputs than steps went by."""
        q = s.queue
        if q:
            s.dry = 0
            s.ack, s.keys, s.a = q.popleft()
            self._walk(s)
            if s.owed and len(q) >= D.SPARE:
                s.owed -= 1
                s.ack, s.keys, s.a = q.popleft()
                self._walk(s)
            return
        s.dry += 1
        if s.dry > D.HOLD_STEPS:
            s.keys = 0
        if s.ack >= 0 and s.dry <= D.WAIT_STEPS:
            s.owed = min(D.WAIT_STEPS, s.owed + 1)
        else:
            self._walk(s)

    def _walk(self, s: Soldier):
        if s.alive and drive(self.m, s, s.keys, s.a):
            w = s.w
            self.shoot(s.x, s.y, s.a + (self.rng.uniform(-w.spread, w.spread) if w.spread else 0.0), w, s.team, s)

    def shoot(self, x, y, a, w, team, by):
        if len(self.shots) >= self.shots_max():
            self.dropped += 1
            return
        self.shots.append(Shot(self.next_id(), x, y, a, w, team, by))

    def _turret(self, t: Turret):
        if t.cool > 0:
            t.cool -= D.DT
        reach, up = D.TURRET_GUN.reach, D.TURRET_UP
        if (self.steps + t.id) % D.TURRET_LOOK == 0:
            best, who, mates = reach * reach, None, self.friends(t.team)
            for s in self.grid.near(t.x - reach, t.y - up, t.x + reach, t.y + up):
                d = (s.x - t.x) ** 2 + (s.y - t.y) ** 2
                if s.team not in mates and d < best and abs(s.y - t.y) <= up and self.sight.sees(t.x, t.y, s.x, s.y):
                    best, who = d, s
            if who is not t.target:
                t.target, t.lock = who, D.TURRET_LOCK
                t.v += 1
        s = t.target
        if s is None:
            return
        if not s.alive:
            t.target = None
            return
        t.a = math.atan2(s.y - t.y, s.x - t.x)
        t.lock -= D.DT
        if t.lock <= 0 and t.cool <= 1e-9:
            t.cool += 1 / D.TURRET_GUN.rate
            self.shoot(t.x, t.y, t.a, D.TURRET_GUN, t.team, None)

    def _fly(self) -> list:
        live, dead, m, reach = [], [], self.m, self.grid.reach
        keep, n = live.append, 0
        if self.spent:
            self.spent = [q for q in self.spent if self._on(q)]
        for q in self.shots:
            x0, y0, vx, vy = q.x, q.y, q.vx, q.vy
            flies = fly(m, q)
            q.left -= 1
            bent = vx != q.vx or vy != q.vy
            bodies = reach.get((int(y0) >> SHIFT) * WIDE + (int(x0) >> SHIFT))
            if bodies:
                n += len(bodies)
                who = self._struck_bent(q, x0, y0, vx, vy, bodies) if bent else self._struck(q, x0, y0, q.x, q.y, bodies)
                if who is not None:
                    self.ended.append((self.steps, q.id, q.x, q.y))
                    self.spent.append(q)
                    if self._hurt(who, q):
                        dead.append((who, q.by))
                    continue
            if bent:
                q.fresh = False
            if flies and q.left > 0:
                keep(q)
        self.grid.checks += n
        self.shots = live
        return dead

    def _on(self, q) -> bool:
        q.left -= 1
        return fly(self.m, q) and q.left > 0

    def _struck(self, q, x0, y0, x1, y1, bodies):
        """The first enemy on this line, or None. The shot ends there."""
        dx, dy = x1 - x0, y1 - y0
        ll = dx * dx + dy * dy
        best, who, mates = 2.0, None, self.friends(q.team)
        for s in bodies:
            if s.team in mates or not s.alive:
                continue
            fx, fy, r = s.x - x0, s.y - y0, s.r + D.SHOT_R
            t = (fx * dx + fy * dy) / ll if ll else 0.0
            t = 0.0 if t < 0 else 1.0 if t > 1 else t
            ex, ey = fx - dx * t, fy - dy * t
            if ex * ex + ey * ey <= r * r and t < best and not self.m.is_haven(s.x, s.y):
                best, who = t, s
        if who is not None:
            q.x, q.y = x0 + dx * best, y0 + dy * best
        return who

    def _struck_bent(self, q, x0, y0, vx, vy, bodies):
        """It bounced in this step: first the way to the wall, then the way back. Where the two meet is exact across the wall and good
        to a few cm along it, which a body's 40 cover."""
        mx = (x0 + q.x + vx * D.DT) / 2 if vx != q.vx else (x0 + q.x) / 2
        my = (y0 + q.y + vy * D.DT) / 2 if vy != q.vy else (y0 + q.y) / 2
        x1, y1 = q.x, q.y
        return self._struck(q, x0, y0, mx, my, bodies) or self._struck(q, mx, my, x1, y1, bodies)

    def _hurt(self, s: Body, q: Shot) -> bool:
        s.hp -= q.w.damage * s.armour * (1.0 if q.fresh else 0.7)
        way = math.atan2(q.vy, q.vx)
        s.hurt = (self.steps, math.atan2(-q.vy, -q.vx))
        self.tell("hit", q.x, q.y, hit=s, n=s.n, a=round(way * 100))
        if s.hp > 1e-9:
            return False
        s.alive, s.back, s.keys, s.hp = False, self.respawn_s, 0, 0.0
        s.deaths += 1
        if q.by is not None:
            q.by.kills += 1
        self.tell("dead", s.x, s.y, n=s.n, a=round(way * 100))
        return True
