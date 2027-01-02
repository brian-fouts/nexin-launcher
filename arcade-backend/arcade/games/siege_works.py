"""Nexin Siege: what engineers build: turrets, barricades and sensors (docs/arcade/nexin-siege-balance.md 7, tech B1, B2, B4).

Everything built takes whole cells of this match's own map (siege_map.SiegeMap.match): a turret one cell that stops feet only, a barricade
two that stop feet, and shots as low cover does. Nothing may be put down that cuts any piece of floor off from the rest: so nobody is ever
walled in, no base is ever closed and whatever lies on the floor can always be walked to."""
import math

from . import siege_data as D
from .siege_map import KERB, OPEN, SILL, WORKS
from .siege_move import gap, push_out, shove
from .siege_sight import SHIFT, WIDE

WAITS = 60  # steps at most that somebody waits to hear whether what he puts down would close a way
LATELY = 15  # steps: who sees the place by then sees it come down, later only that it is gone


class Built:
    """One turret or barricade. It is hit by the same shots as a body (siege_field.py _struck)."""
    rides = None  # as a body
    built = True  # not a body
    place = False  # the match put it there, nobody built it
    open = True  # it can be hurt
    wide = 0.0  # m from its middle to where somebody stands who works on it

    def __init__(self, id_: int, key: str, by, team: int, cells: tuple, a: float, free: bool = False):
        self.id, self.key, self.by, self.team, self.cells, self.a, self.free = id_, key, by, team, cells, a, free
        self.veiled, self.found = False, frozenset()  # as a body: nothing built is ever invisible
        self.n = -id_  # as others remember it: never a soldier's number
        self.b = b = D.BUILDS[key]
        self.x = sum(c[0] + 0.5 for c in cells) / len(cells)
        self.y = sum(c[1] + 0.5 for c in cells) / len(cells)
        self.r, self.alive = D.POST_R, True
        self.done, self.hp = 0.0, b.health * D.BUILD_START
        self.wound = 0.0  # what enemies took and nobody repaired yet: only that is paid for
        self.target = None
        self.lock = self.cool = 0.0
        self.mended = (-1, 0.0)  # the last step somebody repaired it, and how much in it
        self.left = None  # s until it falls apart, once its engineer is gone
        self.v = 0  # goes up when what is shown of it changes (tech N4)
        self.was: dict = {}  # cell -> what the floor there is without it
        self.shown = (0, 0, a)
        self.rows = (-1, "", "")  # its text for the views, as others and as its own side get it, and the version that is from

    @property
    def full(self) -> float:
        """Its health when it is whole."""
        return self.b.health

    @property
    def needs(self) -> bool:
        return self.done < 1 or self.hp < self.full - 1e-6

    def row(self, ours: bool) -> str:
        """What a page is told of it, all but its number. An enemy only hears how damaged it looks."""
        if self.rows[0] != self.v:
            k = self.hp / self.full
            head = f"{self.b.n},{self.x * 100:.0f},{self.y * 100:.0f},{self.a * 100:.0f}"
            self.rows = (self.v, f"{head},0,{int(self.done * 100)},{100 if k >= 0.66 else 50 if k >= 0.33 else 20}",
                         f"{head},1,{int(self.done * 100)},{math.ceil(k * 100)}")
        return self.rows[2 if ours else 1]

    def changed(self) -> None:
        """Is there something new to show?"""
        now = int(self.done * 20), int(self.hp / self.full * 20 + 1e-6), self.a  # 20 only when it is whole: the page must hear of that
        if now[:2] != self.shown[:2] or abs(math.remainder(now[2] - self.shown[2], math.tau)) > 0.1:
            self.shown, self.v = now, self.v + 1


class Place(Built):
    """Something with health that the match itself puts on the map: a generator, a hole that creatures climb out of. Its cells are solid in that
    match's map from the start. It is hit, seen, blown up and repaired like what engineers build, but it is nobody's, counts for no limit, and when
    it breaks it stays there, broken. Its size is a circle for shots. `pays`: money for each health shot away."""
    place = True

    def __init__(self, id_: int, name: str, b, team: int, cells: tuple, full: float, pays: float = 0.0, open_: bool = True):
        self.id, self.key, self.name, self.b, self.by, self.team, self.cells, self.a, self.free = id_, b.name, name, b, None, team, cells, 0.0, False
        self.veiled, self.found = False, frozenset()
        self.n = -id_
        x0, y0 = min(c[0] for c in cells), min(c[1] for c in cells)
        w, h = max(c[0] for c in cells) + 1 - x0, max(c[1] for c in cells) + 1 - y0
        self.x, self.y, self.r, self.wide = x0 + w / 2, y0 + h / 2, min(w, h) / 2 - 0.2, max(w, h) / 2 - 0.3
        self.alive, self.done, self._full, self.hp, self.wound = True, 1.0, full, full, 0.0
        self.pays, self.target, self.lock, self.cool = pays, None, 0.0, 0.0
        self.mended, self.left, self.v, self.was = (-1, 0.0), None, 0, {}
        self.open, self.shown, self.rows = open_, None, (-1, "", "")
        self.changed()

    @property
    def full(self) -> float:
        return self._full

    @property
    def needs(self) -> bool:
        return self.alive and self.hp < self._full - 1e-6

    def resize(self, full: float) -> None:
        """Its health is another from now on; what part of it is gone stays the same."""
        k = full / self._full
        self._full, self.hp, self.wound = full, self.hp * k, self.wound * k
        self.changed()

    def unlock(self) -> None:
        self.open = True
        self.changed()

    def row(self, ours: bool) -> str:
        """As of what is built. In place of how far it is built: 100, or 0 while it can't be hurt yet. Its health in quarters if it is an enemy's; 0: broken."""
        if self.rows[0] != self.v:
            k = self.hp / self._full
            head, state = f"{self.b.n},{self.x * 100:.0f},{self.y * 100:.0f},0", 100 if self.open or not self.alive else 0
            self.rows = (self.v, f"{head},0,{state},{math.ceil(k * 4 - 1e-6) * 25}", f"{head},1,{state},{math.ceil(k * 100 - 1e-6)}")
        return self.rows[2 if ours else 1]

    def changed(self) -> None:
        now = self.open, math.ceil(self.hp / self._full * 100 - 1e-6)
        if now != self.shown:
            self.shown, self.v = now, self.v + 1


class Works:
    def __init__(self, field, keeps=None):
        self.f = field
        self.keeps = keeps or (lambda: ())  # (x, y, r): places the match wants free
        self.all: dict = {}  # id -> Built
        self.at: dict = {}  # cell -> Built
        self.posts: dict = {}  # square of the grid -> the turrets a shot there can touch
        self.gone: dict = {}  # id -> (step, 1 destroyed or 2 fell apart)
        self.deeds: list = []  # (soldier, what for, money): the game pays
        self.most = None  # (group) -> what the match allows the whole side of it, or None
        self.waits: dict = {}  # soldier -> (kind, facing, the places still to be tried, why not the first, the step he hears no): until `m.cuts` knows
        self.refused: list = []  # (soldier, why not) of those who waited: the game tells them

    # ---------------------------------------------------------------- putting down
    def mine(self, s, group: str) -> list:
        return [b for b in self.all.values() if b.by is s and b.b.group == group]

    def place(self, s, key, x: float, y: float) -> str:
        """He puts down something he carries, near (x, y) and within his reach. "": done, else why not: `job`, `none`, `team`, `camp`, `keep`,
        `way` (it would close the last way somewhere), `lane` (a vehicle couldn't get out) or `room`. `wait`: it isn't known yet whether it closes a
        way; a moment later it is there, or he is in `refused`."""
        self.waits.pop(s, None)
        b = D.BUILDS.get(key) if isinstance(key, str) else None
        if b is None or not s.j.builds or not s.alive:
            return "job"
        if s.pack.count(key) <= 0:
            return "none"
        mine = self.mine(s, b.group)
        team = sum(o.team == s.team and o.b.group == b.group for o in self.all.values())
        if team >= b.team and not mine or len(self.all) >= D.WORKS_MAX:
            return "team"
        side = self.most(b.group) if self.most is not None else None
        if side is not None and not mine and sum(o.b.group == b.group and not o.place for o in self.all.values()) >= side:
            return "team"
        dx, dy = x - s.x, y - s.y
        d = math.hypot(dx, dy)
        a = math.atan2(dy, dx) if d > 1e-6 else s.a
        d = min(max(d, D.BUILD_NEAR), D.BUILD_FAR)
        return self._try(s, key, a, self._spots(s, b, s.x + math.cos(a) * d, s.y + math.sin(a) * d, a), "", self.f.steps + WAITS)

    def _try(self, s, key: str, a: float, spots: list, why: str, until: int) -> str:
        """The first of these places where it may stand. All else about it is settled."""
        b, mine = D.BUILDS[key], self.mine(s, D.BUILDS[key].group)
        team = sum(o.team == s.team and o.b.group == b.group for o in self.all.values())
        for i, cells in enumerate(spots):
            no = self._why_not(s, b, cells)
            if no == "wait":
                self.waits[s] = key, a, spots[i:], why, until
                return no
            if not no:
                break
            why = why or no
        else:
            return why or "room"
        if len(mine) >= b.most or team >= b.team:  # his oldest makes room for it
            self.raze(mine[0], 2)
        self._set(Built(self.f.next_id(), key, s, s.team, cells, _square(a) if len(cells) > 1 else a, s.pack.use(key)))
        s.weigh()
        return ""

    def _spots(self, s, b, x, y, a) -> list:
        """The cells it could take, the nearest to the place he points at first."""
        out = []
        if b.cells == 1:
            for j in range(int(y) - 2, int(y) + 3):
                for i in range(int(x) - 2, int(x) + 3):
                    out.append((((i, j),), i + 0.5, j + 0.5))
        else:
            tall = abs(math.cos(a)) > abs(math.sin(a))  # across the way he looks
            for j in range(round(y) - 3, round(y) + 3):
                for i in range(round(x) - 3, round(x) + 3):
                    out.append((((i, j), (i, j + 1)), i + 0.5, j + 1.0) if tall else (((i, j), (i + 1, j)), i + 1.0, j + 0.5))
        far = (D.BUILD_FAR + 0.3) ** 2
        near = [(round((u - x) ** 2 + (v - y) ** 2, 6), c) for c, u, v in out if (u - s.x) ** 2 + (v - s.y) ** 2 <= far]
        return [c for _, c in sorted(near)[:12]]

    def _why_not(self, s, b, cells) -> str:
        m, cars = self.f.m, self.f.cars
        if any(c in cars.lanes for c in cells):
            return "lane"
        x, y = sum(c[0] + 0.5 for c in cells) / len(cells), sum(c[1] + 0.5 for c in cells) / len(cells)
        if any(c in self.at or m.at(*c) != OPEN and (b.cells == 1 or m.at(*c) != SILL) or not m.ground >> c[1] * (m.size + 1) + c[0] & 1
               for c in cells) or not all(
                self.f.clear(s.x, s.y, c[0] + 0.5, c[1] + 0.5) for c in cells):
            return "room"
        if any(math.hypot(max(u - x, 0, x - u - w), max(v - y, 0, y - v - h)) < b.camp for u, v, w, h in m.safe):
            return "camp"
        if any(far_from(cells, u, v) < r for u, v, r in self.keeps()):
            return "keep"
        mates = self.f.friends(s.team)
        if any(gap(c, u + 0.5, v + 0.5) < 0.75 for c in cars.all for u, v in cells):
            return "room"
        if any(o.alive and not o.rides and far_from(cells, o.x, o.y) < o.r + 0.02 and not self.f.hides(o, mates) for o in self.f.bodies.values()):
            return "room"  # an invisible enemy stands there: nothing may tell him of that, so `_set` moves that one aside
        cut = m.cuts(cells)
        return "wait" if cut is None else "way" if cut else ""

    def _waiting(self) -> None:
        """One step for those who wait."""
        self.f.m.spread()
        for s, (key, a, spots, why, until) in list(self.waits.items()):
            del self.waits[s]
            b = D.BUILDS[key]
            if self.f.soldiers.get(s.n) is not s or not s.alive or not s.j.builds or s.pack.count(key) <= 0:
                continue
            full = len(self.all) >= D.WORKS_MAX or sum(o.team == s.team and o.b.group == b.group for o in self.all.values()) >= b.team and not self.mine(s, b.group)
            no = "team" if full else "way" if self.f.steps >= until else self._try(s, key, a, spots, why, until)
            if no and no != "wait":
                self.refused.append((s, no))

    def _set(self, b: Built) -> Built:
        m = self.f.m
        self.all[b.id] = b
        for c in b.cells:
            b.was[c] = m.at(*c)
            self.at[c] = b
            m.put(*c, WORKS if b.b.cells > 1 else KERB)
        for o in self.f.bodies.values():
            if o.veiled and far_from(b.cells, o.x, o.y) < o.r:
                o.x, o.y = self.beside(o)
        self._posts()
        return b

    def beside(self, o) -> tuple:
        """The nearest free place on the floor for somebody something was built on or drove over, with no wall between, if there is one; else any, further and
        further out."""
        m = self.f.m
        for clear, k in ((True, 2), (True, 4), (False, 4), (False, 10), (False, m.size)):
            best = None
            for cy in range(max(0, int(o.y) - k), min(m.size, int(o.y) + k + 1)):
                for cx in range(max(0, int(o.x) - k), min(m.size, int(o.x) + k + 1)):
                    if not m.ground >> cy * (m.size + 1) + cx & 1:
                        continue
                    for x, y in ((min(max(o.x, cx + o.r), cx + 1 - o.r), min(max(o.y, cy + o.r), cy + 1 - o.r)), (cx + 0.5, cy + 0.5)):
                        d = (x - o.x) ** 2 + (y - o.y) ** 2
                        if (best is None or d < best[0]) and push_out(m, x, y, o.r) == (x, y) and shove(m, x, y, o.r) == (x, y) and (not clear or self.f.clear(o.x, o.y, x, y)):
                            best = d, x, y
            if best:
                return best[1:]
        return o.x, o.y  # no floor anywhere: no map is like that

    def _posts(self):
        self.posts = {}
        for b in self.all.values():
            if b.b.cells == 1 or b.place:
                pad = b.r + D.SHOT_R + D.FASTEST_SHOT * D.DT + 0.01
                for j in range(int(b.y - pad) >> SHIFT, (int(b.y + pad) >> SHIFT) + 1):
                    for i in range(int(b.x - pad) >> SHIFT, (int(b.x + pad) >> SHIFT) + 1):
                        self.posts.setdefault(j * WIDE + i, []).append(b)

    def raze(self, b: Built, how: int) -> None:
        """It is gone. `how`: 1 destroyed, 2 fell apart."""
        if self.all.pop(b.id, None) is None:
            return
        b.alive = False
        for c in b.cells:
            del self.at[c]
            self.f.m.put(*c, b.was[c])
        self._posts()
        self.gone[b.id] = self.f.steps, how

    # ---------------------------------------------------------------- work
    def job(self, s):
        """What an engineer's tool works on from here: the nearest thing of his team that isn't finished or whole."""
        best, what, mates = D.BUILD_REACH ** 2, None, self.f.friends(s.team)
        for b in self.all.values():
            if b.team in mates and b.needs:
                d = (b.x - s.x) ** 2 + (b.y - s.y) ** 2
                if b.wide:
                    d = max(0.0, math.sqrt(d) - b.wide) ** 2
                if d <= best and self.f.clear(s.x, s.y, b.x, b.y):
                    best, what = d, b
        return self.f.cars.job(s, math.sqrt(best)) or what

    def work(self, s, b: Built) -> None:
        """One step of it. Building gives it health too; repairs are paid as far as an enemy did the damage."""
        full = b.full
        if b.done < 1:
            by = D.DT / b.b.work_s
            b.done = min(1.0, b.done + by)
            b.hp = min(full, b.hp + by * full * (1 - D.BUILD_START))
            if b.done >= 1 - 1e-9:
                b.done, b.lock = 1.0, D.TURRET_LOCK
                if b.by is not None and not b.free:
                    self.deeds.append((b.by, "built", b.b.pay))
        else:
            step, got = b.mended
            got = got if step == self.f.steps else 0.0
            by = max(0.0, min(D.REPAIR, D.REPAIR_MOST - got, full - b.hp))
            b.mended = self.f.steps, got + by
            paid = min(by, b.wound)
            b.hp += by
            b.wound -= paid
            s.pack.money += paid * D.REPAIRED
        b.changed()

    def harm(self, b: Built, damage: float, by) -> None:
        if not b.alive or not b.open:
            return
        if b.place:
            self._spoil(b, damage, by)
            return
        b.wound += min(damage, b.hp)
        b.hp -= damage
        if b.hp > 1e-9:
            b.changed()
            return
        self.raze(b, 1)
        if by is not None:
            self.deeds.append((by, "wreck", b.b.wreck))

    def _spoil(self, b: Place, damage: float, by) -> None:
        """The match's own things break where they stand; the match sees to what that means."""
        lost = min(damage, b.hp)
        b.wound, b.hp = b.wound + lost, b.hp - lost
        if by is not None and b.pays:
            by.pack.money += lost * b.pays
        if b.hp <= 1e-9:
            b.hp, b.alive, b.open = 0.0, False, False
        b.changed()

    def put(self, b: Place) -> Place:
        self.all[b.id] = b
        self._posts()
        return b

    # ---------------------------------------------------------------- one step
    def step(self) -> None:
        f = self.f
        if self.waits:
            self._waiting()
        if f.steps % D.TICK == 0:
            self.gone = {i: q for i, q in self.gone.items() if q[0] >= f.steps - LATELY}
            for b in [b for b in self.all.values() if b.by is not None]:
                if f.soldiers.get(b.by.n) is b.by and b.by.j.builds:
                    b.left = None
                    continue
                b.left = (D.ORPHAN_S if b.left is None else b.left) - 1
                if b.left <= 0:
                    self.raze(b, 2)
        for b in list(self.all.values()):
            if b.b.gun is not None and b.done >= 1:
                self._turret(b)

    def finds(self, o) -> frozenset:
        """The teams whose sensors find this one: near enough, and no wall between."""
        return frozenset(b.team for b in self.all.values() if b.b.sense and b.done >= 1 and (o.x - b.x) ** 2 + (o.y - b.y) ** 2 <= b.b.sense ** 2
                         and self.f.sight.sees(b.x, b.y, o.x, o.y))

    def _sees(self, t: Built, o) -> bool:
        """Is this in its reach and sight, and not the match's own? As a soldier's sight: nothing through a wall, and nobody in a safe area."""
        w = t.b.gun
        return o.alive and not o.rides and not (o.built and o.place) and not self.f.hides(o, self.f.friends(t.team)) and abs(o.y - t.y) <= t.b.up and (o.x - t.x) ** 2 + (o.y - t.y) ** 2 <= w.reach * w.reach \
            and self.f.sight.sees(t.x, t.y, o.x, o.y) and not self.f.m.is_haven(o.x, o.y)

    def _turret(self, t: Built) -> None:
        f, w = self.f, t.b.gun
        if t.cool > 0:
            t.cool -= D.DT
        if t.target is not None and not self._sees(t, t.target):
            t.target = None
        if (f.steps + t.id) % D.TURRET_LOOK == 0:
            mates, best, who = f.friends(t.team), 1e9, None
            for o in (*self.all.values(), *(c for c in f.cars.all if c.team >= 0)) if t.b.things else f.grid.near(t.x - w.reach, t.y - t.b.up, t.x + w.reach, t.y + t.b.up):
                if o.team not in mates and self._sees(t, o):
                    d = ((o.x - t.x) ** 2 + (o.y - t.y) ** 2) * (0.5 if o is t.target else 1.0)  # it stays on the one it has
                    if d < best:
                        best, who = d, o
            if who is not t.target:
                t.target, t.lock = who, D.TURRET_LOCK
        o = t.target
        if o is None:
            return
        fly = math.hypot(o.x - t.x, o.y - t.y) / w.speed
        t.a = math.atan2(o.y + getattr(o, "vy", 0.0) * fly - t.y, o.x + getattr(o, "vx", 0.0) * fly - t.x)
        t.lock -= D.DT
        if t.lock <= 0 and t.cool <= 1e-9 and f.clear(t.x, t.y, o.x, o.y):  # sight goes by cells: past a wall's corner it waits
            t.cool += 1 / w.rate
            f.shoot(t.x, t.y, t.a, w, t.team, t.by, own=False)
        t.changed()


def _square(a: float) -> float:
    return round(a / (math.pi / 2)) * (math.pi / 2)


def far_from(cells, x: float, y: float) -> float:
    """m from the nearest of these cells to a place."""
    return min(math.hypot(max(i - x, 0, x - i - 1), max(j - y, 0, y - j - 1)) for i, j in cells)
