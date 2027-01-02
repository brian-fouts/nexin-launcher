"""Nexin Siege: vehicles: how a team builds one in a workshop, who sits in it, and what it runs into (docs/arcade/nexin-siege.md "Rules:
vehicles and turrets", balance 7, tech B1, B3, B4).

A vehicle is a record of its own with a list of seats. Whoever sits in one can't be hit, only the vehicle can: when it is destroyed they die
with it. One step of it is siege_move.roll, which the page of whoever steers takes too: each of his inputs is one step, as with his own legs."""
import math
from collections import deque

from . import siege_data as D
from .siege_map import OPEN, SILL
from .siege_move import beside, fit, gap, gunner, push_out, roll, shove
from .siege_sight import SHIFT, WIDE

DRIVE, GUN = 0, 1  # the seats
NORTH = -math.pi / 2  # how it stands in its bay: it drives out ahead, or backs out
LANE = 1.9  # m to each side of a bay's middle where nothing is built, as far as its gates
NOBODY = -1  # the team of a vehicle whose team is gone


class Car:
    """One vehicle, finished or not."""
    veiled, found, rides = False, frozenset(), None  # as a body: never invisible

    def __init__(self, id_: int, key: str, team: int, x: float, y: float):
        self.id, self.n, self.key, self.team, self.x, self.y = id_, -id_, key, team, x, y
        self.spec = d = D.VEHICLES[key]
        self.a = self.gun = NORTH
        self.v = self.vx = self.vy = 0.0
        self.hl, self.hw, self.rings = d.half_l, d.half_w, d.rings
        self.r = d.half_w
        self.seats: list = [None, None]
        self.done, self.paid, self.hp = 0.0, 0, d.start
        self.alive = True
        self.wound = 0.0  # what enemies took and nobody repaired yet: only that is paid for
        self.hurt_by: dict = {}  # soldier -> health he took from it
        self.work: dict = {}  # soldier -> steps he worked on it, one of the two who count
        self.hands = (-1, 0)  # the last step somebody worked on it, and how many
        self.ours = 0  # the last step one of its own team worked on it, or an engineer of theirs was near
        self.left = False  # unfinished and alone for so long that it is anybody's
        self.mended = (-1, 0.0)
        self.ran: dict = {}  # number -> the step it last ran him over
        self.last = None  # who steered it last
        self.trail: deque = deque(maxlen=D.PAST_MOST + 1)
        self.rows = (-1, "", "")

    @property
    def crew(self) -> list:
        return [s for s in self.seats if s is not None]

    @property
    def whole(self) -> bool:
        return self.done >= 1 and self.hp >= self.spec.health - 1e-6

    def was(self, past: int) -> tuple:
        """Where it stood so many steps ago, and how it was turned."""
        back = min(past, len(self.trail) - 1)
        return self.trail[-1 - back] if back > 0 else (self.x, self.y, self.a)

    def ends(self) -> tuple:
        """Its middle and, near its ends, where else it can be seen."""
        ca, sa, k = math.cos(self.a), math.sin(self.a), self.rings[0]
        return (self.x, self.y), (self.x + ca * k, self.y + sa * k), (self.x - ca * k, self.y - sa * k)

    def met(self, x0, y0, dx, dy, past: int):
        """How far along this line (0 to 1) a shot meets it, or None."""
        x, y, a = self.was(past)
        ca, sa = math.cos(a), math.sin(a)
        u, v, du, dv = (x0 - x) * ca + (y0 - y) * sa, (y0 - y) * ca - (x0 - x) * sa, dx * ca + dy * sa, dy * ca - dx * sa
        first, last = 0.0, 1.0
        for p, d, half in ((u, du, self.hl + D.SHOT_R), (v, dv, self.hw + D.SHOT_R)):
            if abs(d) < 1e-9:
                if abs(p) > half:
                    return None
                continue
            a, b = (-half - p) / d, (half - p) / d
            first, last = max(first, min(a, b)), min(last, max(a, b))
        return first if first <= last else None

    def row(self, steps: int, ours: bool) -> str:
        """What a page is told of it, all but its number. Others only hear how damaged it looks."""
        if self.rows[0] != steps:
            k = self.hp / self.spec.health if self.done >= 1 else self.hp / (self.spec.start + self.done * (self.spec.health - self.spec.start))
            head = f"{self.spec.n},{self.x * 100:.0f},{self.y * 100:.0f},{math.remainder(self.a, math.tau) * 1000:.0f},{math.remainder(self.gun, math.tau) * 100:.0f}"
            tail = f"{int(self.done * 100)},{self.paid}"
            seats = ",".join(str(s.n if s is not None else 0) for s in self.seats)
            looks = 100 if k >= 0.66 else 50 if k >= 0.33 else 25 if k >= 0.2 else 15
            self.rows = (steps, f"{head},{-1 if self.left else 0},{tail},{looks},{seats}", f"{head},1,{tail},{math.ceil(k * 100)},{seats}")
        return self.rows[2 if ours else 1]


class Cars:
    def __init__(self, field):
        self.f = field
        m = field.m
        self.all: list = []
        m.cars = self.all  # everybody's feet and wheels stop at them
        self.squares: dict = {}  # square of the grid -> the vehicles a shot there can touch
        self.bays = [tuple(b["workshop"]) for b in m.bases if b.get("workshop")]
        self.lanes: set = set()  # cells where nothing is built, or a vehicle couldn't get out
        for x, y in self.bays:
            b = m.base_at(x, y)
            for way in (-1, 1):
                cy = int(y)
                while b["y"] <= cy < b["y"] + b["h"] and m.at(int(x), cy) in (OPEN, SILL):
                    self.lanes.update((cx, cy) for cx in range(math.floor(x - LANE), math.floor(x + LANE) + 1))
                    cy += way

    # ---------------------------------------------------------------- the one key for all of it
    def press(self, s) -> str:
        """He gets out of the vehicle he sits in, or into the one beside him; else he pays for the one being built here, or starts one. "": done, else why not."""
        f = self.f
        if not s.alive or f.steps < s.sat:
            return ""
        if s.rides:
            self.leave(s)
            return ""
        c = self._near(s, D.CAR_DOOR, lambda c: c.done >= 1)
        if c is not None:
            return self._board(s, c)
        c = self._near(s, D.CAR_REACH, lambda c: c.done < 1)
        if c is not None:
            return self._pay(s, c)
        for x, y in self.bays:
            bay = Car(0, "car", s.team, x, y)
            if gap(bay, s.x, s.y) <= D.CAR_REACH and f.clear(s.x, s.y, x, y):
                return self._start(s, bay)
        return "far"

    def seat(self, s) -> str:
        """He changes to the other seat, if nobody has it."""
        if s.rides and self.f.steps >= s.sat:
            c, i = s.rides
            if c.seats[1 - i] is not None:
                return "full"
            c.seats[i], c.seats[1 - i] = None, s
            s.rides, s.sat, s.firing = (c, 1 - i), self.f.steps + D.CAR_STEPS, 0
        return ""

    def _near(self, s, reach: float, ok):
        best, who = reach, None
        for c in self.all:
            d = gap(c, s.x, s.y)
            if d <= best and ok(c) and self.reaches(s, c):
                best, who = d, c
        return who

    def reaches(self, s, c) -> bool:
        """Is there no wall between him and the part of it that is nearest to him?"""
        u, v = beside(c, s.x, s.y)
        u, v, ca, sa = min(max(u, -c.hl), c.hl), min(max(v, -c.hw), c.hw), math.cos(c.a), math.sin(c.a)
        return self.f.clear(s.x, s.y, c.x + (u * ca - v * sa) * 0.999, c.y + (u * sa + v * ca) * 0.999)

    # ---------------------------------------------------------------- building
    def _start(self, s, c: Car) -> str:
        if not s.j.builds:
            return "engineer"
        if len(self.all) >= D.CARS_MAX:
            return "bay"  # not "too many cars": that would tell how many others have
        if sum(o.team == s.team for o in self.all) >= D.CARS_TEAM:
            return "car"
        if fit(self.f.m, c, c.x, c.y, c.a) != (c.x, c.y):
            return "bay"
        if s.pack.money < 1:
            return "money"
        c.id = self.f.next_id()
        c.n = -c.id
        self.all.append(c)
        c.ours = self.f.steps
        return self._pay(s, c)

    def _pay(self, s, c: Car) -> str:
        if not self._takes(s, c):
            return "owned"
        by = min(D.CAR_PAY, c.spec.price - c.paid)
        if by <= 0:
            return "paid"
        by = min(by, int(s.pack.money))
        if by < 1:
            return "money"
        s.pack.money -= by
        c.paid += by
        return ""

    def _takes(self, s, c: Car) -> bool:
        """Has his team this unfinished one, or was it left alone? Then it is theirs from now on."""
        if c.left and s.team not in self.f.friends(c.team):
            c.team, c.left, c.ours = s.team, False, self.f.steps
        return s.team in self.f.friends(c.team)

    def job(self, s, nearer: float):
        """The vehicle an engineer's tool works on from here, if it is nearer than what else there is: one that is being built as far as it is paid
        for, his team's or one left alone, and his team's that is damaged."""
        mates = self.f.friends(s.team)
        return self._near(s, min(D.CAR_REACH, nearer), lambda c: (c.team in mates or c.left) and c.done < c.paid / c.spec.price - 1e-9 if c.done < 1 else not c.whole and c.team in mates)

    def work_on(self, s, c: Car) -> None:
        """One step of it. Two are faster than one."""
        d, now = c.spec, self.f.steps
        if c.done >= 1:
            step, got = c.mended
            got = got if step == now else 0.0
            by = max(0.0, min(D.REPAIR, D.REPAIR_MOST - got, d.health - c.hp))
            c.mended = now, got + by
            paid = min(by, c.wound)
            c.hp += by
            c.wound -= paid
            s.pack.money += paid * D.REPAIRED
            return
        if not self._takes(s, c):
            return
        c.ours = now
        n = c.hands[1] if c.hands[0] == now else 0
        c.hands = now, n + 1
        by = min(D.DT * (1 / d.work_s if not n else 1 / d.pair_s - 1 / d.work_s if n == 1 else 0.0), c.paid / d.price - c.done)
        if by <= 0:
            return
        c.done += by
        c.hp = min(d.health, c.hp + by * (d.health - d.start))
        c.work[s] = c.work.get(s, 0.0) + 1
        if c.done >= 1 - 1e-9:
            c.done = 1.0
            self._share("car", d.finish, c.work)

    def _share(self, kind: str, money: float, parts: dict) -> None:
        whole = sum(parts.values())
        for s, part in parts.items():
            if round(money * part / whole):
                self.f.works.deeds.append((s, kind, round(money * part / whole)))

    # ---------------------------------------------------------------- seats
    def _board(self, s, c: Car) -> str:
        if "no_ride" in s.tags:
            return "flag"
        if None not in c.seats:
            return "full"
        if c.crew and c.team not in self.f.friends(s.team):
            return "theirs"
        i = c.seats.index(None)
        if not c.crew and c.team != s.team:
            c.team, c.wound, c.hurt_by = s.team, 0.0, {}
        c.seats[i] = s
        s.rides, s.sat = (c, i), self.f.steps + D.CAR_STEPS
        s.plain()
        s.reload = s.firing = s.heal = s.doing = 0
        s.x, s.y, s.vx, s.vy = c.x, c.y, c.vx, c.vy
        return ""

    def leave(self, s) -> None:
        """He gets out, on the left if there is room."""
        if not s.rides:
            return
        c, i = s.rides
        c.seats[i] = None
        s.rides, s.sat, s.vx, s.vy, s.firing = None, self.f.steps + D.CAR_STEPS, 0.0, 0.0, 0
        ca, sa, side, end = math.cos(c.a), math.sin(c.a), c.hw + s.r + 0.05, c.hl + s.r + 0.05
        for u, v in ((0.3, -side), (0.3, side), (-1.5, -side), (-1.5, side), (1.5, -side), (1.5, side), (-end, 0.0), (end, 0.0)):
            x, y = c.x + u * ca - v * sa, c.y + u * sa + v * ca
            if push_out(self.f.m, x, y, s.r) == (x, y) and shove(self.f.m, x, y, s.r) == (x, y) and self.f.clear(c.x, c.y, x, y):
                s.x, s.y = x, y
                return
        s.x, s.y = c.x, c.y
        s.x, s.y = self.f.works.beside(s)

    def drive(self, s) -> None:
        """One input of somebody in a vehicle."""
        c, i = s.rides
        s.doing = s.heal = 0
        if s.rest > 0:  # he sits: his energy comes back
            s.rest -= 1
        else:
            s.energy = min(D.ENERGY, s.energy + D.REFILL)
        s.tired = s.tired and s.energy < D.FRESH
        if i == DRIVE:
            c.last = s
            roll(self.f.m, c, s.keys)
            self._carry(c)
            return
        c.gun = s.a
        if gunner(s, s.keys):
            x, y, a = c.was(self.f.ago(s))  # where his page shows it
            k = c.spec.gun_at
            self.f.shoot(x + math.cos(a) * k, y + math.sin(a) * k, s.a, c.spec.gun, s.team, s)

    def _carry(self, c: Car) -> None:
        c.vx, c.vy = math.cos(c.a) * c.v, math.sin(c.a) * c.v
        for s in c.crew:
            s.x, s.y, s.vx, s.vy = c.x, c.y, c.vx, c.vy

    # ---------------------------------------------------------------- one step
    def step(self) -> None:
        f = self.f
        for c in self.all:
            if c.seats[DRIVE] is None and c.v:
                roll(f.m, c, 0, True)
            self._carry(c)
            self._meet(c)
            c.trail.append((c.x, c.y, c.a))
            if c.done < 1 and any(s.alive and s.j.builds and s.team in f.friends(c.team) and math.hypot(s.x - c.x, s.y - c.y) <= D.CAR_LEFT_M
                                  for s in f.soldiers.values()):
                c.ours = f.steps
            c.left = c.done < 1 and (c.team == NOBODY or f.steps - c.ours > D.CAR_LEFT_S * D.TICK)
            if not c.crew and (f.steps + c.id) % D.TICK == 0 and not any(s.team == c.team for s in f.soldiers.values()):
                c.team = NOBODY
        self.squares = {}
        pad = D.SHOT_R + (D.FASTEST_SHOT + D.PAST_MOST * D.VEHICLES["car"].top) * D.DT + 0.01
        for c in self.all:
            r = c.hl + c.hw + pad
            for j in range(int(c.y - r) >> SHIFT, (int(c.y + r) >> SHIFT) + 1):
                for i in range(int(c.x - r) >> SHIFT, (int(c.x + r) >> SHIFT) + 1):
                    self.squares.setdefault(j * WIDE + i, []).append(c)

    def _meet(self, c: Car) -> None:
        """Who stands in its way is pushed aside, and an enemy is hurt when it is fast. Nobody ever stops it."""
        f, fast = self.f, abs(c.v) >= D.BUMP_V
        mates, most = f.friends(c.team), c.hl + c.hw + 1.0
        for o in list(f.bodies.values()):
            if not o.alive or o.rides or abs(o.x - c.x) > most or abs(o.y - c.y) > most or gap(c, o.x, o.y) >= o.r + 0.03:
                continue
            u, v = beside(c, o.x, o.y)
            if fast and o.team not in mates and not f.m.is_haven(o.x, o.y) and u * c.v > 0 and abs(u) > c.hl - 0.6 and f.steps - c.ran.get(o.n, -99) >= D.BUMP_STEPS:
                c.ran[o.n] = f.steps
                if f.harm(o, c.spec.bump, math.atan2(c.vy, c.vx), c.last, o.x, o.y):
                    f.fallen.append((o, c.last, D.RAN_OVER))
                    continue
            x, y = shove(f.m, o.x, o.y, o.r)
            if (x, y) == (o.x, o.y):
                continue
            px, py = push_out(f.m, x, y, o.r)
            qx, qy = shove(f.m, px, py, o.r)
            if (qx - px) ** 2 + (qy - py) ** 2 < 1e-4 and f.clear(o.x, o.y, px, py):
                o.x, o.y = px, py
            else:  # between it and a wall: to the nearest place with room
                o.x, o.y = f.works.beside(o)

    # ---------------------------------------------------------------- damage
    def harm(self, c: Car, damage: float, by, w, way: float) -> None:
        """Weapon `w` of the soldier `by` takes this much health. At none it blows up, with all in it."""
        if not c.alive or damage <= 0:
            return
        took = min(damage, c.hp)
        c.wound += took
        if by is not None:
            c.hurt_by[by] = c.hurt_by.get(by, 0.0) + took
        c.hp -= damage
        if c.hp > 1e-9:
            return
        c.alive = False
        self.all.remove(c)
        f = self.f
        f.tell("wreck", c.x, c.y)
        if c.hurt_by:
            self._share("smash", c.spec.wreck * c.paid / c.spec.price, c.hurt_by)
        for s in c.crew:
            s.rides = None
            if f.harm(s, 1e9, way, by, s.x, s.y):
                f.fallen.append((s, by, w.n))
