"""Nexin Siege, Bug Hunt: the creatures. They walk, hunt and bite by what they see, hear and remember, never by more (docs/arcade/nexin-siege-bug-hunt.md
section 4). What they belong to, where they come from and when is the mode's business (siege_hunt.py).

Ways: to the generator and home to their mouth on distance maps worked out once for the map; to somebody in sight in a straight line; round
something near by with one search at a time for all of them (`Search`, CELLS_A_STEP a step, tech C3)."""
import functools
import heapq
import math
from array import array
from types import SimpleNamespace

from . import siege_hunt_data as H
from .siege_data import DT, HEARD_SHOT, SHIMMER_M
from .siege_cars import Car
from .siege_field import Body, Soldier
from .siege_map import OPEN, SILL
from .siege_move import gap, push_out
from .siege_works import far_from

TEAM = -1
WALKS, CLIMBS, WARNS, STRIKES, SETTLES, GNAWS = range(6)  # what it does, as the page is told
PLANTED = (CLIMBS, WARNS, STRIKES, SETTLES, GNAWS)
EAR = HEARD_SHOT + 1  # cells a window of `Ground.heard` reaches each way
WIDE = 2 * EAR + 1


def reach_to(t, x: float, y: float) -> float:
    """m to the edge of something that it gnaws at: built, or a vehicle."""
    return gap(t, x, y) if type(t) is Car else far_from(t.cells, x, y)


def _steps(free, n: int) -> list:
    """Of every free cell those you can step to from it, and how far that is; never past a corner."""
    out = []
    for i in range(n * n):
        x, y = i % n, i // n
        out.append(tuple((b * n + a, 1.0 if a == x or b == y else math.sqrt(2)) for a, b in (
            (x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1), (x - 1, y - 1), (x + 1, y - 1), (x - 1, y + 1), (x + 1, y + 1))
            if 0 <= a < n and 0 <= b < n and free[b * n + a] and free[y * n + a] and free[b * n + x]) if free[i] else ())
    return out


class Ground:
    """What doesn't change about a map, worked out once for all its matches: where creatures can go, and how far it is on foot."""
    def __init__(self, m):
        n = self.n = m.size
        self.m = m  # whoever changes what stands on it makes another one of these
        feet = bytes(c in (OPEN, SILL) for c in m.plain)
        self.free = bytes(f and not h for f, h in zip(feet, m.haven))  # creatures keep out of safe areas
        self.room = bytearray(n * n)  # the eight cells around are free too
        for y in range(1, n - 1):
            for x in range(1, n - 1):
                self.room[y * n + x] = all(self.free[j * n + i] for j in (y - 1, y, y + 1) for i in (x - 1, x, x + 1))
        self.feet = _steps(feet, n)
        free = self.free
        self.beside = [tuple(c for c, _ in near if free[c] and (free[c // n * n + i % n] and free[i // n * n + c % n])) if free[i] else () for i, near in enumerate(self.feet)]
        self._heard: dict = {}

    def around(self, cells) -> list:
        """The free cells that touch these."""
        out = []
        for x, y in cells:
            for j in (y - 1, y, y + 1):
                for i in (x - 1, x, x + 1):
                    k = j * self.n + i
                    if 0 <= i < self.n and 0 <= j < self.n and self.free[k] and (i, j) not in cells and k not in out:
                        out.append(k)
        return out

    def table(self, goals) -> array:
        """Steps from every cell to the nearest of these; -1: no way."""
        d, line = array("h", [-1]) * (self.n * self.n), list(goals)
        for c in line:
            d[c] = 0
        for c in line:
            for o in self.beside[c]:
                if d[o] < 0:
                    d[o] = d[c] + 1
                    line.append(o)
        return d

    def metres(self, goals, most: float = math.inf) -> dict:
        """Cell -> m on foot to the nearest of these, for people: through safe areas too."""
        d, q = dict.fromkeys(goals, 0.0), [(0.0, c) for c in goals]
        while q:
            k, c = heapq.heappop(q)
            if k > d[c]:
                continue
            for o, far in self.feet[c]:
                e = k + far
                if e <= most and e < d.get(o, math.inf) - 1e-9:
                    d[o] = e
                    heapq.heappush(q, (e, o))
        return d

    def knows(self, x: float, y: float) -> bool:
        return (int(x) >> 2, int(y) >> 2) in self._heard

    def heard(self, x: float, y: float) -> tuple:
        """How far a noise from about here goes: (its west and north edge, whole m on foot from it, a byte a cell, 255: further)."""
        k = int(x) >> 2, int(y) >> 2
        w = self._heard.get(k)
        if w is None:
            cx, cy = self.m.spot(x, y)
            x0, y0, out = cx - EAR, cy - EAR, bytearray(b"\xff" * (WIDE * WIDE))
            for c, d in self.metres([cy * self.n + cx], HEARD_SHOT).items():
                i, j = c % self.n - x0, c // self.n - y0
                if 0 <= i < WIDE and 0 <= j < WIDE:
                    out[j * WIDE + i] = math.ceil(d)
            w = self._heard[k] = x0, y0, bytes(out)
        return w


class Search:
    """A way from one cell to another, or to where a table (`Ground.table`) is 0, worked out a bit at a time. Through something built (`walls`) a cell
    counts as DETOUR more steps, so an open way is taken that is no longer than that. `way`: None while it isn't done; [] if there is none, or
    none within `most` cells."""
    def __init__(self, g: Ground, start: int, goal, walls, most: int):
        self.g, self.start, self.goal, self.walls, self.left = g, start, goal, walls, most
        self.back, self.steps, self.way = {start: -1}, {start: 0}, None
        h = self._h(start)
        self.q = [(h, 0, start)]
        if h < 0:
            self.way = []

    def _h(self, c: int) -> int:
        if not isinstance(self.goal, int):
            return self.goal[c]
        n = self.g.n
        return max(abs(c % n - self.goal % n), abs(c // n - self.goal // n))

    def work(self, cells: int) -> int:
        """So many cells more at most. How many of them are left over."""
        n, beside, goal, walls, q, steps, back = self.g.n, self.g.beside, self.goal, self.walls, self.q, self.steps, self.back
        table = None if isinstance(goal, int) else goal
        gx, gy = (goal % n, goal // n) if table is None else (0, 0)
        pop, push = heapq.heappop, heapq.heappush
        while cells > 0:
            if not q or self.left <= 0:
                self.way = []
                return cells
            f, g, c = pop(q)
            g = -g
            if g > steps[c]:
                continue
            cells -= 1
            self.left -= 1
            if c == goal or table is not None and table[c] == 0:
                out = []
                while c != self.start:
                    out.append(c)
                    c = back[c]
                self.way = out[::-1]
                return cells
            g += 1
            for o in beside[c]:
                e = g + H.DETOUR if o in walls else g
                if o not in steps or e < steps[o]:
                    if table is not None:
                        k = table[o]
                    else:
                        i, j = abs(o % n - gx), abs(o // n - gy)
                        k = i if i > j else j
                    steps[o], back[o] = e, c
                    push(q, (e + k, -e, o))
        return 0


@functools.lru_cache(maxsize=4)
def ground(m) -> Ground:
    return Ground(m)


class Den:
    """What the creatures of one match share."""
    def __init__(self, field, g: Ground):
        self.f, self.g = field, g
        self.all: list = []
        self.people: list = []  # who could be seen in this step at all: alive, and in no safe area
        self.noises: dict = {}  # square -> [the last step it was heard in, x, y, m it is heard, where (Ground.heard) or None]
        self.seats: dict = {}  # a cell beside the generator -> who bites it from there, or is on the way
        self.searches: dict = {}  # what was asked for -> the Search that is under way or just done
        self.generator = None  # the Place a raid goes for, and its distance map
        self.to_generator = None
        self.ring: list = []  # the cells beside it
        self.eaten: dict = {}  # name of a kind -> damage it did to the generator
        self.listens = False  # somebody may hear: noises are kept

    def noise(self, x: float, y: float, far: int) -> None:
        if not self.listens:
            return
        k, now = (int(x) >> 2, int(y) >> 2), self.f.steps
        was = self.noises.get(k)
        if was is None or was[0] < now or far > was[3]:
            self.noises[k] = [now, int(x) + 0.5, int(y) + 0.5, far, was[4] if was else None]

    def step(self) -> None:
        """Once a step, after everybody moved."""
        f, m = self.f, self.f.m
        left = H.CELLS_A_STEP
        for k in list(self.searches):  # first come, first served
            q = self.searches[k]
            if q.way is not None:
                del self.searches[k]  # whoever asked has it by now
            elif left > 0:
                left = q.work(left)
        self.people = [s for s in f.soldiers.values() if s.alive and not s.rides and not m.is_haven(s.x, s.y)]
        if self.noises:
            old = f.steps - 2 * H.THINK
            new = 1  # one place a step is worked out; the others are heard a moment later
            for k in list(self.noises):
                q = self.noises[k]
                if q[4] is None and (new or self.g.knows(q[1], q[2])):
                    new -= not self.g.knows(q[1], q[2])
                    q[4] = self.g.heard(q[1], q[2])
                    q[0] = f.steps
                elif q[0] < old and q[4] is not None:
                    del self.noises[k]

    def ask(self, start: int, goal, key: int, walls) -> Search:
        """Those who stand on the same cell and want the same share the answer."""
        k = start, key if isinstance(goal, int) else id(goal), walls
        q = self.searches.get(k)
        if q is None:
            q = self.searches[k] = Search(self.g, start, goal, walls, H.NEAR_CELLS if isinstance(goal, int) else H.FAR_CELLS)
        return q

    def hears(self, x: float, y: float, since: int):
        """The latest noise after step `since` that is heard here: (x, y), or None."""
        best, at = since, None
        for step, nx, ny, far, w in self.noises.values():
            if step > best and w is not None:
                i, j = int(x) - w[0], int(y) - w[1]
                if 0 <= i < WIDE and 0 <= j < WIDE and w[2][j * WIDE + i] <= far:
                    best, at = step, (nx, ny)
        return at


class Creature(Body):
    """`hole`: the middle of what it climbs out of. `home`: the distance map to the mouth it guards. `raids`: it goes for the generator instead."""
    def __init__(self, n: int, kind: H.Kind, den: Den, hole: tuple, out: tuple, home, raids: bool, pays: bool):
        super().__init__(n, TEAM, kind.n, kind.r, kind.health)
        self.kind, self.den, self.home, self.raids, self.pays = kind, den, home, raids, pays
        self.worth = 1.0  # times what its kind pays
        self.sent = False  # a surge isn't over before it is dead
        self.out = out  # where its feet come down
        self.a = math.atan2(out[1] - hole[1], out[0] - hole[0])
        self.hole = self.x, self.y = hole[0] + math.cos(self.a) * 0.7, hole[1] + math.sin(self.a) * 0.7  # at the rim
        self.alive = True
        self.state, self.left = CLIMBS, H.CLIMB  # and steps until that is over
        self.cool = 0  # steps until it can attack again
        self.took: dict = {}  # soldier's number -> health he shot away
        self.target = None  # a soldier, something built or a vehicle with somebody in it, that it sees
        self.teeth = SimpleNamespace(n=kind.weapon)
        self.place = None  # where it last saw or heard somebody
        self.search = 0  # steps it has looked about there
        self.spot = None  # where it noticed a shimmer, and until when it snaps there
        self.glints: dict = {}  # number -> steps that somebody invisible could be noticed
        self.called = -H.CALL_STEPS
        self.listened = 0
        self.knows: dict = {}  # what is built, as far as it saw it: id -> Built
        self.walls: frozenset = frozenset()  # the cells of that
        self.aim = self.a
        self.to = None  # where it walks now; None: it stays
        self.route, self.route_to = [], None  # the cells of a way that was searched for, and what for
        self.asked = None  # the search it waits for, and what that is for
        self.sulks = None, 0  # whom it found no way to, and until when it leaves him alone
        self.chew = None  # what is built across its way
        self.stuck, self.was_at = 0, self.out
        self.bites = None  # what it gnaws at
        self.seat = self.stands = None  # its cell beside the generator; until when it does without one
        self.had = False  # somebody to bite at its last look
        self.leaps = 0  # steps of its leap still to come

    def told(self) -> str:
        return f"[{self.n},{self.x * 100:.0f},{self.y * 100:.0f},{self.a * 100:.0f},{self.look * 8 + self.state}]"

    def hit_by(self, by, damage: float) -> None:
        if by is not None:
            self.took[by.n] = self.took.get(by.n, 0.0) + damage

    # ---------------------------------------------------------------- one step
    def act(self, f) -> None:
        if not self.alive:
            return
        if self.state == CLIMBS:
            self._climb()
            return
        if self.cool > 0:
            self.cool -= 1
        if (f.steps + self.n) % H.THINK == 0:
            self._think(f)
        if self.state == WALKS:
            self._walk(f)
        elif self.state == GNAWS:
            self._gnaw(f)
        else:
            self.left -= 1
            if self.state == WARNS:  # it still turns with whom it sees
                t = self.target
                if type(t) is Soldier and t.alive and not t.veiled:
                    self.aim = math.atan2(t.y - self.y, t.x - self.x)
                turn = math.remainder(self.aim - self.a, math.tau)
                self.a = math.remainder(self.a + max(-H.TURN, min(H.TURN, turn)), math.tau)
            elif self.leaps > 0:
                self._leap(f)
            if self.left <= 0:
                if self.state == WARNS:
                    self.state, self.left, self.leaps = STRIKES, H.STRIKE, H.LEAP
                elif self.state == STRIKES:
                    self.state, self.left = SETTLES, H.SETTLE
                else:
                    self.state = WALKS

    def _climb(self) -> None:
        self.left -= 1
        k = 1 - self.left / H.CLIMB
        self.x, self.y = self.hole[0] + (self.out[0] - self.hole[0]) * k, self.hole[1] + (self.out[1] - self.hole[1]) * k
        if self.left <= 0:
            self.state = WALKS

    # ---------------------------------------------------------------- what it knows
    def _think(self, f) -> None:
        """What it sees and hears now, and where that takes it."""
        d, x, y = self.den, self.x, self.y
        cx, cy = math.cos(self.a), math.sin(self.a)
        far = H.RAID_SIGHT ** 2 if self.raids else H.SIGHT ** 2
        best, who, sees, glints = 1e9, None, f.sight.sees, {}
        sulks = self.sulks[0] if self.sulks[1] > f.steps else None
        for o in d.people:
            if o is sulks:
                continue
            dx, dy = o.x - x, o.y - y
            dd = dx * dx + dy * dy
            if dd > far or dy > H.SIGHT_UP or dy < -H.SIGHT_UP:
                continue
            ahead = dx * cx + dy * cy > 0
            if o.veiled:
                if ahead and dd <= SHIMMER_M ** 2 and sees(o.x, o.y, x, y):
                    glints[o.n] = self.glints.get(o.n, 0) + H.THINK
                    if glints[o.n] >= H.SHIMMER_STEPS:
                        self.spot = round(o.x * 2) / 2, round(o.y * 2) / 2, f.steps + 2 * H.THINK
                continue
            if o is self.target:
                dd *= 0.5  # it stays on the one it has
            if dd < best and (ahead or dx * dx + dy * dy <= H.BEHIND ** 2) and sees(o.x, o.y, x, y):  # from him, whose view is there already
                best, who = dd, o
        self.glints = glints
        if f.works.all:
            best, who = self._looks_at_works(f, cx, cy, far, best, who)
        if f.cars.all:
            best, who = self._looks_at_cars(f, cx, cy, far, best, who)
        if self.spot is not None and self.spot[2] < f.steps:
            self.spot = None
        self.target = who
        if who is not None:
            self.seat = None
        if who is not None:
            self.place, self.search = (who.x, who.y), 0
            if f.steps - self.called >= H.CALL_STEPS:
                self.called = f.steps
                for o in d.all:
                    if o is not self and (o.x - x) ** 2 + (o.y - y) ** 2 <= H.CALLS ** 2 and o.target is None and not o.raids:
                        o.place, o.search = self.place, 0
        elif not self.raids:
            heard = d.hears(x, y, self.listened)
            if heard is not None:
                self.place, self.search = heard, 0
        else:
            self.place = None
        self.listened = f.steps - 1
        if self.place is not None and who is None and self.to is None:  # there: it looks about, and then goes back
            self.search += H.THINK
            self.aim += (self.n % 2 * 2 - 1) * 0.35
            if self.search >= H.SEARCH:
                self.place = None
        if self.to is not None and self.state == WALKS and (x - self.was_at[0]) ** 2 + (y - self.was_at[1]) ** 2 < 0.01:
            self.stuck += 1
        else:
            self.stuck = 0
        self.was_at = x, y
        self._plan(f)

    def _looks_at_works(self, f, cx, cy, far, best, who) -> tuple:
        """What is built and it sees: it will go round that, and goes for turrets and sensors as for people."""
        x, y, new = self.x, self.y, False
        for b in f.works.all.values():
            if b.place:
                continue
            dx, dy = b.x - x, b.y - y
            dd = dx * dx + dy * dy
            if dd > H.SIGHT ** 2 or abs(dy) > H.SIGHT_UP or dd > H.BEHIND ** 2 and dx * cx + dy * cy <= 0 or not f.sight.sees(b.x, b.y, x, y):
                continue
            if b.id not in self.knows:
                self.knows[b.id] = b
                new = True
            if len(b.cells) == 1 and dd <= far and (b is not self.sulks[0] or f.steps >= self.sulks[1]):
                if b is self.target:
                    dd *= 0.5
                if dd < best:
                    best, who = dd, b
        gone = [i for i, b in self.knows.items() if not b.alive and (b.x - x) ** 2 + (b.y - y) ** 2 <= H.SIGHT ** 2 and f.sight.sees(b.x, b.y, x, y)]
        for i in gone:
            del self.knows[i]
        if new or gone:
            n = self.den.g.n
            self.walls = frozenset(c[1] * n + c[0] for b in self.knows.values() for c in b.cells)
            self.route = []
        return best, who

    def _looks_at_cars(self, f, cx, cy, far, best, who) -> tuple:
        """Nobody in a vehicle can be bitten, so it goes for that; one that stands empty only when it is in the way."""
        x, y = self.x, self.y
        for c in f.cars.all:
            dx, dy = c.x - x, c.y - y
            dd = dx * dx + dy * dy
            if dd > far or abs(dy) > H.SIGHT_UP or dd > H.BEHIND ** 2 and dx * cx + dy * cy <= 0 or c is self.sulks[0] and f.steps < self.sulks[1]:
                continue
            if not c.crew and c is not self.target and not (self.stuck >= 2 and gap(c, x, y) < 1) or not any(f.sight.sees(px, py, x, y) for px, py in c.ends()):
                continue
            dd = gap(c, x, y) ** 2 * (0.5 if c is self.target else 1.0)
            if dd < best:
                best, who = dd, c
        return best, who

    # ---------------------------------------------------------------- where it goes
    def _lane(self, x1: float, y1: float, short: float = 0.0) -> bool:
        """Can it walk straight there, or to `short` m before it, as far as it knows?"""
        g, walls, x, y = self.den.g, self.walls, self.x, self.y
        n, free, room = g.n, g.free, g.room
        dx, dy = x1 - x, y1 - y
        d = math.hypot(dx, dy)
        k = math.ceil((d - short) * 2)
        if k <= 0:
            return True
        ux, uy = dx / d, dy / d
        sx, sy, step = -uy * 0.38, ux * 0.38, (d - short) / k
        for i in range(1, k + 1):
            px, py = x + ux * step * i, y + uy * step * i
            c = int(py) * n + int(px)
            if room[c] and not walls:
                continue
            a, b = int(py + sy) * n + int(px + sx), int(py - sy) * n + int(px - sx)
            if not (free[a] and free[b] and free[c]) or walls and (a in walls or b in walls or c in walls):
                return False
        return True

    def _plan(self, f) -> None:
        """Its next stretch: `to`, and what stands across it."""
        g, d = self.den.g, self.den
        n, here = g.n, int(self.y) * g.n + int(self.x)
        self.chew = None
        if self.place is not None or self.spot is not None:
            x, y = self.spot[:2] if self.target is None and self.spot is not None else self.place
            if self._lane(x, y, 0.9):
                self.route, self.to = [], (x, y)
                if self.target is None and math.hypot(x - self.x, y - self.y) < 1.5:
                    self.to = None
                return
            goal = key = int(y) * n + int(x)
        else:
            goal = d.to_generator if self.raids else self.home
            key = -1
            k = goal[here]
            seat = self._seat(f, n) if self.raids and 0 <= k <= H.SEAT_M else None
            if seat is not None:
                goal = key = seat
                x, y = seat % n + 0.5, seat // n + 0.5
                if self._lane(x, y):
                    self.route, self.to = [], (x, y)
                    return
            elif self.raids and 0 <= k <= H.WAIT_M and self.stands is None:  # no room: it waits where it is in nobody's way
                self.to, self.route = None, []
                return
            elif k == 0 or not self.raids and 0 < k <= 2 + self.n % 3:
                self.to, self.route = None, []
                if self.raids and d.generator is not None:  # beside it: up to where it can bite
                    t = d.generator
                    self.to = min(max(self.x, t.x - 1.5), t.x + 1.5), min(max(self.y, t.y - 1), t.y + 1)
                return
            if seat is None and k > 0 and not (self.route and self.route_to == key):  # on a way round it stays until the end of it
                way, c = [], here
                for _ in range(6):
                    c = min(g.beside[c], key=goal.__getitem__)
                    if c in self.walls:
                        break
                    way.append(c)
                    if goal[c] == 0:
                        break
                if c not in self.walls:
                    self.route = []
                    self.to = self._furthest(way)
                    return
        if self.stuck > 4:
            self.route, self.stuck = [], 0
        old = self.route_to
        if not self.route or old != key and (key < 0 or old is None or old < 0 or max(abs(key % n - old % n), abs(key // n - old // n)) > 1):
            if not g.free[here]:  # pushed to a cell where nobody can stand: off it first
                self.to = self._free_near(here)
                return
            if self.asked is None or self.asked[1] != key and self.asked[0].way is not None:
                t = self.target
                walls = self.walls.difference(c[1] * n + c[0] for c in t.cells) if t is not None and type(t) is not Soldier and type(t) is not Car else self.walls
                self.asked = d.ask(here, goal, key, walls), key
            q, key = self.asked
            if q.way is None:
                return  # on as it was until it knows
            self.asked, self.route, self.route_to = None, list(q.way), key
            if not self.route and key < 0 and goal[here] > 0:  # no open way that is worth it: straight through
                c = here
                while goal[c] > 0 and len(self.route) < 12:
                    c = min(g.beside[c], key=goal.__getitem__)
                    self.route.append(c)
            if not self.route:
                self.sulks = self.target, f.steps + H.SULKS
                if self.seat is not None:
                    self.seat, self.stands = None, f.steps + H.SULKS
                self.place = self.to = None
                return
        for i in range(min(6, len(self.route) - 1) - 1, -1, -1):  # it cuts corners: what it has passed is behind it
            if abs(self.route[i] % n + 0.5 - self.x) < 0.7 and abs(self.route[i] // n + 0.5 - self.y) < 0.7:
                del self.route[:i + 1]
                break
        way = []
        for c in self.route[:6]:
            if c in self.walls:
                self.chew = next(b for b in self.knows.values() if any(q[1] * n + q[0] == c for q in b.cells))
                break
            way.append(c)
        if not way and self.chew is not None:
            self.to = self.chew.x, self.chew.y
        else:
            self.to = self._furthest(way)

    def _seat(self, f, n: int):
        """Its own cell beside the generator, so that they stand all round it and not in a queue on the side they came from. None: all are taken."""
        d = self.den
        taken = lambda c: (o := d.seats.get(c)) is not None and o is not self and o.alive and o.seat == c and o.target is None  # noqa: E731
        if self.stands is not None:
            if f.steps < self.stands:
                return None
            self.stands = None
        if self.seat is None or self.seat in self.walls or taken(self.seat):
            free = [c for c in d.ring if c not in self.walls and not taken(c)]
            self.seat = min(free, key=lambda c: (c % n + 0.5 - self.x) ** 2 + (c // n + 0.5 - self.y) ** 2) if free else None
            if free:
                d.seats[self.seat] = self
        return self.seat

    def _free_near(self, here: int):
        n, free = self.den.g.n, self.den.g.free
        x, y = here % n, here // n
        near = [(i + 0.5, j + 0.5) for j in range(y - 2, y + 3) for i in range(x - 2, x + 3) if 0 <= i < n and 0 <= j < n and free[j * n + i]]
        return min(near, key=lambda p: (p[0] - self.x) ** 2 + (p[1] - self.y) ** 2) if near else None

    def _furthest(self, way):
        """The last of these cells that it can walk straight to."""
        n = self.den.g.n
        for c in reversed(way):
            p = c % n + 0.5, c // n + 0.5
            if c is way[0] or self._lane(*p):
                return p
        return None

    # ---------------------------------------------------------------- walking and biting
    def _prey(self, f):
        """Whom or what it can attack from here: (it, x, y), or None."""
        x, y, t = self.x, self.y, self.target
        reach = H.REACH_ON if self.had else H.REACH
        if t is not None and t.alive:
            if type(t) is not Soldier:
                if reach_to(t, x, y) <= H.REACH_BUILT:
                    return t, t.x, t.y
            elif math.hypot(t.x - x, t.y - y) - t.r <= reach and not t.veiled and f.clear(x, y, t.x, t.y) and not f.m.is_haven(t.x, t.y):
                return t, t.x, t.y
            return None
        if self.spot is not None:
            return (None, *self.spot[:2]) if math.hypot(self.spot[0] - x, self.spot[1] - y) <= reach + 0.4 else None
        t = self.chew
        if t is not None and t.alive and far_from(t.cells, x, y) <= H.REACH_BUILT:
            return t, t.x, t.y
        t = self.den.generator
        if self.seat is not None and (abs(self.seat % f.m.size + 0.5 - x) > 0.3 or abs(self.seat // f.m.size + 0.5 - y) > 0.3):
            return None  # not there yet
        if self.raids and t is not None and t.alive and abs(t.x - x) < 4 and abs(t.y - y) < 4 and far_from(t.cells, x, y) <= H.REACH_BUILT:
            return t, min(max(x, t.x - 1.5), t.x + 1.5), min(max(y, t.y - 1), t.y + 1)
        return None

    def _walk(self, f) -> None:
        d, kind, x, y = self.den, self.kind, self.x, self.y
        prey = self._prey(f)
        self.had = prey is not None and (prey[0] is None or type(prey[0]) is Soldier)
        to = self.to
        t = self.target
        if to is not None and t is not None and not self.route and type(t) is Soldier and t.alive and not t.veiled and f.sight.sees(t.x, t.y, x, y):
            to = t.x, t.y  # he moves on while it runs at him
        vx = vy = 0.0
        if prey is not None:
            self.aim = math.atan2(prey[2] - y, prey[1] - x)
        elif to is not None:
            dx, dy = to[0] - x, to[1] - y
            far = math.hypot(dx, dy)
            if far > 0.15:
                self.aim = math.atan2(dy, dx)
                k = kind.speed * max(0.25, math.cos(self.aim - self.a)) / far
                vx, vy = dx * k, dy * k
            elif not self.route:
                self.to = None
            if far < 0.6:  # on to the next stretch, before it stops
                self._plan(f)
        # its feet: no faster up to speed, or to a standstill, than BRAKE
        ax, ay = vx - self.vx, vy - self.vy
        most, by = kind.speed * DT / H.BRAKE, math.hypot(ax, ay)
        if by > most:
            ax, ay = ax / by * most, ay / by * most
        self.vx, self.vy = self.vx + ax, self.vy + ay
        turn = math.remainder(self.aim - self.a, math.tau)
        self.a = math.remainder(self.a + max(-H.TURN, min(H.TURN, turn)), math.tau)
        px = py = 0.0
        crowd = False  # one that stands its ground is too near
        for o in f.grid.near(x - kind.apart, y - kind.apart, x + kind.apart, y + kind.apart):
            if o.team != TEAM or o is self or not o.alive:
                continue
            ox, oy = x - o.x, y - o.y
            far = ox * ox + oy * oy
            if far >= kind.apart ** 2:
                continue
            far = math.sqrt(far)
            if far < 1e-3:
                ox, oy, far = math.cos(self.n), math.sin(self.n), 1.0
            stands = o.state in PLANTED
            crowd = crowd or stands and far < kind.apart - 0.1
            k = (kind.apart - far) / far * (1.0 if stands else 0.5)
            px, py = px + ox * k, py + oy * k
        by = math.hypot(px, py)
        if by > H.PUSH:
            px, py = px / by * H.PUSH, py / by * H.PUSH
        nx, ny = x + self.vx * DT + px, y + self.vy * DT + py
        m = f.m
        if not m.free_feet[int(ny) * m.size + int(nx)]:
            nx, ny = push_out(m, nx, ny, kind.r)
        if m.haven[int(ny) * m.size + int(nx)]:
            nx, ny, self.vx, self.vy = x, y, 0.0, 0.0
        self.x, self.y = nx, ny
        if prey is not None and self.cool <= 0 and not crowd and abs(turn) < 0.5 and math.hypot(self.vx, self.vy) < 0.05:
            self._begin(prey[0])

    def _begin(self, what) -> None:
        """It stands: the warning starts."""
        self.vx = self.vy = 0.0
        self.cool = self.kind.every
        if what is not None and type(what) is not Soldier:
            self.state, self.bites, self.left = GNAWS, what, self.kind.warning
        else:
            self.a = math.remainder(self.aim, math.tau)
            self.state, self.left = WARNS, self.kind.warning

    def _leap(self, f) -> None:
        """A step of it, straight along its aim, which is fixed by now. A wall, a safe area or whoever is in the way ends it, and where it ends it bites."""
        m, x, y, ux, uy = f.m, self.x, self.y, math.cos(self.a), math.sin(self.a)
        by = H.LEAP_M / H.LEAP
        nx, ny = x + ux * by, y + uy * by
        if not m.free_feet[int(ny) * m.size + int(nx)]:
            nx, ny = push_out(m, nx, ny, self.kind.r)
        meets = (nx - x) * ux + (ny - y) * uy < by / 2 or m.haven[int(ny) * m.size + int(nx)]
        if not meets:
            for o in f.grid.near(nx - 1, ny - 1, nx + 1, ny + 1):
                if o is self or not o.alive or o.built:
                    continue
                far = math.hypot(o.x - nx, o.y - ny)
                if far < self.r + o.r and far < math.hypot(o.x - x, o.y - y):
                    meets = True
                    break
        self.leaps -= 1
        if not meets:
            self.x, self.y = nx, ny
        if meets or self.leaps <= 0:
            self.leaps = 0
            self._strike(f)

    def _strike(self, f) -> None:
        """Whoever is before it now: the nearest, seen or not."""
        x, y, best, who = self.x, self.y, H.REACH_HIT, None
        for o in self.den.people:
            if not o.alive or abs(o.x - x) > 2 or abs(o.y - y) > 2:
                continue
            d = math.hypot(o.x - x, o.y - y) - o.r
            if d <= best and abs(math.remainder(math.atan2(o.y - y, o.x - x) - self.a, math.tau)) <= H.ARC and f.clear(x, y, o.x, o.y):
                best, who = d, o
        if who is not None and f.harm(who, self.kind.damage, self.a, None, who.x, who.y):
            f.fallen.append((who, None, self.kind.weapon))

    def _gnaw(self, f) -> None:
        """At something built, a bite as often as at anybody, until it is gone or somebody comes."""
        b = self.bites
        prey = self._prey(f)
        if not b.alive or prey is None or prey[0] is not b:
            self.state, self.bites = WALKS, None
            return
        self.left -= 1
        if self.left <= 0:
            self.left = self.kind.every
            if type(b) is Car:
                f.tell("dent", self.x, self.y, a=round(self.a * 100), hard=1)
                f.cars.harm(b, self.kind.damage, None, self.teeth, self.a)
                return
            f.works.harm(b, self.kind.damage, None)
            if b is self.den.generator:
                self.den.eaten[self.kind.name] = self.den.eaten.get(self.kind.name, 0) + self.kind.damage
