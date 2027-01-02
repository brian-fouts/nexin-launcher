"""Nexin Siege: bodies and shots on the map, one step at a time. A body is anything alive: soldiers, and later the creatures of
Bug Hunt. Nothing here knows what the match is about (tech M2): the game (siege.py) passes on what happened to the map's mode, and the mode
says who is whose friend (`friends`), so nobody here compares teams himself."""
import math
from collections import deque

from . import siege_data as D
from .siege_cars import Car, Cars
from .siege_gear import Pack
from .siege_map import WALL, WORKS
from .siege_move import FIRED, PULSED, SMOKED, THREW, aims, drive, flung, fly, gap, heals, lob
from .siege_sight import SHIFT, WIDE, Grid, Sight
from .siege_smoke import Cloud
from .siege_works import Built, Works

HIT_PAD = D.BODY_MAX + D.SHOT_R + D.FASTEST_SHOT * D.DT + 0.01
PAST_PAD = HIT_PAD + D.PAST_MOST * D.DT * D.FASTEST
NOBODY: frozenset = frozenset()


class Body:
    """Something alive: it stands in the grid, is seen by the same sight and is hit by the same shots, whoever moves it."""
    veiled = False  # invisible: whoever asks who is there asks Field.hides first
    found = NOBODY  # the teams whose sensors find it all the same
    rides = None  # (vehicle, seat): nothing hits who sits in one, only the vehicle

    def __init__(self, n: int, team: int, look: int, r: float, hp: float, armour: float = 1.0):
        self.n, self.team, self.look, self.r, self.hp, self.armour = n, team, look, r, hp, armour
        self.x = self.y = self.vx = self.vy = self.a = 0.0
        self.alive = False
        self.firing = 0  # steps it still shows as attacking
        self.doing = 0  # what else it shows: 2 it heals, 4 it uses a medkit, 8 it builds, 16 it is or turns invisible, 32 it looks through a scope, 128 the energy core is on it, 256 it stands in smoke
        self.chokes = -9  # the step it was last in smoke
        self.tends = False  # whom it heals is invisible: enemies aren't shown that it heals
        self.kills = self.deaths = 0
        self.past = D.PAST_MOST  # how many steps back a shot may meet it
        self.trail: deque = deque(maxlen=D.PAST_MOST + 1)  # where it was after each step, the newest last

    def was(self, past: int) -> tuple:
        """Where it stood so many steps ago, or as many as anybody may look back for it."""
        back = min(past, self.past, len(self.trail) - 1)
        return self.trail[-1 - back] if back > 0 else (self.x, self.y)

    def act(self, field) -> None:
        """One step of something no player moves."""


class Soldier(Body):
    def __init__(self, n: int, pid: str, name: str, team: int, job: str):
        j = D.JOBS[job]
        super().__init__(n, team, j.n, j.r, j.health)
        self.pid, self.name, self.job = pid, name, ""
        self.pack = Pack(job)
        self.guns: list = []
        self.back = 0.0  # s until it comes back
        self.keys = 0
        self.queue: deque = deque()  # (number, keys, facing) from the page, one used per step
        self.ack = self.last = -1  # the last input used, the last one got
        self.dry = 0  # steps without an input
        self.shows = None  # the step its page shows the others in, less the number of the input made then
        self.owed = 0  # steps it waited for one and may still catch up on
        self.idle = 0  # steps since anything was touched
        self.sat = 0  # the step from which he can get in or out again
        self.may_place = 0  # the step from which it can put something down again
        self.reach = D.LOB_REACH  # m to where it points: as far as a grenade is thrown
        self.cool = self.away = 0.0
        self.pulses = self.pushed = 0
        self.pulsed = self.granted = 0  # charges used in this life as another class; those he got as this one
        self.reload = self.up = self.rest = self.thrown = self.scope = self.veil = self.shown = self.aim = 0  # steps (siege_move.py)
        self.out, self.ox, self.oy = 0.0, 0.0, 0.0  # m his view should go out through the scope, and where its middle is now, from him
        self.gaze = 0.0  # the way he looked, for the shimmer only: it turns no faster than a person looks round
        self.glints: dict = {}  # number of an invisible enemy near before him -> steps that he could be noticed
        self.energy, self.tired = D.ENERGY, False
        self.heal = 0  # whom its tool can reach: 1 a teammate, 2 only itself, 3 something to build or repair, 0 nothing to do
        self.kitting = 0  # steps its medkit still works
        self.got = 0.0  # health it got from medics in this step
        self.wound = 0.0  # health enemies took that nobody has healed yet: only that is paid for
        self.harm: dict = {}  # number -> health this soldier took from it since it came to life
        self.pad = None  # the safe area it comes back in
        self.hurt = None  # (t in steps, the way the last shot that hit it came from)
        self.half_w, self.half_h = D.VIEW_W, D.VIEW_H
        self.tags: set = set()  # what the match forbids it: no_ride, no_cloak (tech M3)
        self.cap = math.inf  # and the speed it may not pass
        self.paid: deque = deque(maxlen=12)  # (number of the event, what for, how much): for its page
        self.fresh()

    @property
    def money(self) -> int:
        return int(self.pack.money)

    def fresh(self):
        """As it comes to life: whole, rested, loaded."""
        if self.guns:
            self.stow()
        self.pack.back()
        self.pack.hold = 0
        self.dress()
        self.hp, self.energy, self.rest, self.tired, self.up, self.reload, self.thrown = self.j.health, D.ENERGY, 0, False, 0, 0, 0
        self.heal = self.kitting = 0
        self.pulses = self.granted = self.j.pulses
        self.pulsed = self.pushed = 0
        self.plain()
        self.wound = 0.0
        self.harm.clear()

    def plain(self):
        """Nothing of an infiltrator's arts is at work."""
        self.scope = self.veil = self.shown = self.aim = 0
        self.ox = self.oy = 0.0
        self.veiled, self.found = False, NOBODY
        self.glints = {}

    def show(self, steps: int):
        """He is seen again, for so long at least."""
        self.shown, self.veil, self.veiled = max(self.shown, steps), 0, False
        self.doing &= ~16

    def dress(self):
        """What is in the pack changed: what it can do, its looks and its weight follow."""
        p = self.pack
        if self.job != p.job:  # of this he has what the new class has
            self.pulsed += self.granted - self.pulses  # what he used in this life stays used, whichever class he was
            self.pulses = self.granted = max(0, p.j.pulses - self.pulsed)
        self.job, self.j = p.job, p.j
        self.r, self.hp = self.j.r, min(self.hp, self.j.health)
        self.armour = D.ARMOUR[p.armour].lets if p.armour else 1.0
        self.guns = [p.guns[k] for k in p.carried]
        self.core = 128 if p.cored else 0
        self.draw(p.hold)
        self.weigh()

    def draw(self, i: int):
        """This gun is in hand now. `ammo`, `spare`, `grenades` and `smokes` live here while it is; `stow` writes them back."""
        p, g = self.pack, self.guns[i]
        p.hold = self.hold = i
        p.v += 1
        self.w, self.ammo, self.spare, self.grenades, self.smokes = g.w, g.ammo, g.spare, p.grenades, p.smokes
        self.look = self.j.n | g.w.n << 3 | (D.ARMOUR[p.armour].n + 1 if p.armour else 0) << 7

    def stow(self):
        g = self.guns[self.hold]
        g.ammo, g.spare, self.pack.grenades, self.pack.smokes = self.ammo, self.spare, self.grenades, self.smokes

    def weigh(self):
        self.stow()
        self.kg = self.pack.weight()
        self.load = D.load_factor(self.kg, self.j.limit)


class Shot:
    __slots__ = ("id", "x", "y", "vx", "vy", "bounces", "over", "left", "team", "by", "w", "fresh", "row", "n", "p", "past", "turn")

    def __init__(self, id_, x, y, a, w, team, by, far=False):
        c, s = math.cos(a), math.sin(a)
        self.id, self.x, self.y, self.vx, self.vy = id_, x, y, c * w.speed, s * w.speed
        self.bounces, self.team, self.by, self.w = w.bounces, team, by, w
        self.left = int(D.reach(w, s, far) / w.speed * D.TICK)  # steps it still flies
        self.over = math.ceil(D.LOW_OVER / w.speed * D.TICK)
        self.fresh = True  # it has not bounced: full damage
        self.row = (-1, "")  # its text for the views, and the step that is from
        self.n = by.ack if isinstance(by, Soldier) else -1  # the input it was fired on: that page shows it already
        self.p = 0  # which of the pellets of one pull of the trigger
        self.turn = 0  # how often a pulse flung it away
        self.past = 0  # how many steps ago the others were where its page shows them now


class Lob:
    """A grenade: it flies to where it was aimed, lies there and goes off, or opens (siege_move.lob). Shown like a shot."""
    __slots__ = ("id", "x", "y", "vx", "vy", "bounces", "over", "left", "team", "by", "w", "row", "n", "p", "turn")

    def __init__(self, id_, s, a, w=D.GRENADE):
        v = min(max(s.reach, D.LOB_NEAR), D.LOB_REACH) / (D.LOB_FLY * D.DT)
        self.id, self.x, self.y, self.vx, self.vy = id_, s.x, s.y, math.cos(a) * v, math.sin(a) * v
        self.bounces, self.over, self.left = w.bounces, D.LOB_FLY, D.SMOKE_FUSE if w is D.SMOKE else D.LOB_FUSE  # `over`: steps it still flies, over low cover too
        self.team, self.by, self.w, self.row, self.n, self.p, self.turn = s.team, s, w, (-1, ""), s.ack, 0, 0


class Pulse:
    """Somebody's repelling pulse, for the few steps it works, where he was when he pressed."""
    __slots__ = ("x", "y", "r", "s", "left", "late")

    def __init__(self, s, late: int):
        self.x, self.y, self.r, self.s, self.left, self.late = s.x, s.y, D.PULSE_R + s.r, s, D.PULSE_STEPS, late


class Field:
    def __init__(self, m, rng, tell, friends, keeps=None):
        self.m, self.rng, self.tell = m, rng, tell
        self._ask, self._friends = friends, {}
        self.sight, self.grid = Sight(m), Grid()
        self.air = Grid()  # the shots
        self.bodies: dict = {}  # number -> Body, soldiers included
        self.soldiers: dict = {}  # number -> Soldier
        self.works = Works(self, keeps)  # turrets and barricades
        self.cars = Cars(self)
        self.shots: list = []
        self.lobs: list = []  # grenades
        self.clouds = self.sight.clouds  # smoke
        self.pulses: list = []
        self.flung: list = []  # what one of them turned round and still flies: the pages that know it are told (siege_view.py)
        self.ended: deque = deque()  # (step, id, x, y): shots that ended where the page can't know
        self.spent: list = []  # those shots, still flying for the pages that couldn't see them end (siege_view.py)
        self.steps = 0
        self.searches = D.SEARCHES  # ways round something that bots may still look for in this step
        self.fallen: list = []  # who died by a blade in this step
        self.glinted: list = []  # who could notice somebody invisible in the last one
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

    def hides(self, o, mates) -> bool:
        """Is this one invisible for these teams? His own side always sees him, and who has a sensor that finds him."""
        return o.veiled and o.team not in mates and not o.found & mates

    def add(self, b: Body):
        self.bodies[b.n] = b
        if isinstance(b, Soldier):
            self.soldiers[b.n] = b

    def shots_max(self) -> int:
        return max(D.SHOTS_MAX, D.peak_shots(len(self.soldiers), len(self.works.all)))

    def place(self, s: Soldier, at=None):
        """It comes (back) to life at a starting place."""
        s.x, s.y = at or self.rng.choice(self._room(s))
        s.vx = s.vy = 0.0
        s.fresh()
        s.alive, s.back, s.cool, s.firing, s.owed, s.hurt = True, 0.0, 0.0, 0, 0, None
        s.away, s.gaze = 0.0, s.a
        s.trail.clear()
        self.tell("back", s.x, s.y, n=s.n)

    def _room(self, s: Soldier) -> list:
        """The starting places of its safe area, those with nobody on them if there are any."""
        mine = [p for p in self.starts if s.pad is not None and self.m.pad_at(*p) == s.pad] or self.starts
        return [p for p in mine if not any(o.alive and not o.veiled and abs(o.x - p[0]) < 1 and abs(o.y - p[1]) < 1 for o in self.soldiers.values())] or mine

    def remove(self, b: Body):
        if b.rides:
            self.cars.leave(b)
        self.bodies.pop(b.n, None)
        self.soldiers.pop(b.n, None)
        b.alive = False

    # ---------------------------------------------------------------- one step
    def step(self) -> list:
        """Everybody moves, aims and shoots. Who died: (body, the soldier who did it or None, the number of the weapon)."""
        self.steps += 1
        self.searches = D.SEARCHES
        self.sight.step()
        for s in self.bodies.values():
            if type(s) is not Soldier:
                s.act(self)
                continue
            self._input(s)
            if s.alive:
                if s.scope or s.ox or s.oy:
                    self._glide(s)
                if s.kitting:
                    s.kitting -= 1
                    self.mend(s, D.KIT_HEALTH / D.KIT_STEPS)
                s.got = 0.0
                if self.m.is_haven(s.x, s.y):
                    if s.hp < s.j.health:
                        self.mend(s, D.SAFE_HEAL)
                    if (self.steps + s.n) % 15 == 0:
                        self._supply(s)
            else:
                s.back -= D.DT
                if s.back <= 0:
                    self.place(s)
        if self.cars.all or self.cars.squares:
            self.cars.step()
        live = [s for s in self.bodies.values() if s.alive]
        for s in live:
            s.trail.append((s.x, s.y))
        self.grid.rebuild(live, HIT_PAD)
        self._veils()
        if self.works.all or self.works.gone:
            self.works.step()
        dead, self.fallen = self.fallen, []
        if self.pulses:
            self._push()
        dead += self._fly()
        if self.lobs:
            self._lobs(dead)
        if self.clouds:
            self._smoke(dead)
        if self.flung:
            live = {q.id for q in (*self.shots, *self.lobs)}
            self.flung = [q for q in self.flung if q.id in live]
        self.air.rebuild(self.shots + self.lobs if self.lobs else self.shots)
        while self.ended and self.ended[0][0] < self.steps - 30:
            self.ended.popleft()
        return dead

    def _input(self, s: Soldier):
        """One input a step, each walked as the page walked it. None came: it waits a moment and catches up later, so a late message moves
        nobody off the page's own way; then the last keys count on for a while. Never more inputs than steps went by."""
        q = s.queue
        if q:
            s.dry = 0
            was = s.keys, s.a
            s.ack, s.keys, s.a = q.popleft()
            s.idle = s.idle + 1 if was == (s.keys, s.a) and not s.keys else 0
            self._walk(s)
            if s.owed and len(q) >= D.SPARE:
                s.owed -= 1
                s.ack, s.keys, s.a = q.popleft()
                self._walk(s)
            return
        s.dry += 1
        s.idle += 1
        if s.dry > D.HOLD_STEPS:
            s.keys = 0
        if s.ack >= 0 and s.dry <= D.WAIT_STEPS:
            s.owed = min(D.WAIT_STEPS, s.owed + 1)
        else:
            self._walk(s)

    def _walk(self, s: Soldier):
        if not s.alive:
            return
        if s.rides:
            self.cars.drive(s)
            return
        keys = s.keys
        who = None if not keys & D.HEAL or not s.j.tool else self.works.job(s) if s.j.builds else self._patient(s)
        s.heal = 0 if who is None else 2 if who is s else D.BUILDING if s.j.builds else 1
        if keys & D.KIT and not s.kitting and s.pack.kits and s.hp < s.j.health:
            s.pack.kits -= 1
            s.kitting = D.KIT_STEPS
            s.weigh()
        had = s.spare, s.grenades, s.smokes
        works = who is not None and heals(s, keys)
        did = drive(self.m, s, keys, s.a)
        s.doing = (0 if not works else 8 if s.j.builds else 2) | (4 if s.kitting else 0) | (16 if s.veil else 0) | (32 if s.scope else 0) | s.core
        s.tends = works and who.veiled
        s.veiled = s.veil >= D.VEIL_STEPS
        if works and s.j.builds:
            (self.cars.work_on if type(who) is Car else self.works.work)(s, who)
        elif works:
            self._treat(s, who)
        if (s.spare, s.grenades, s.smokes) != had:
            s.weigh()
        if did == FIRED:
            w = s.w
            if w.melee:
                self._stab(s, w)
                return
            for i, a in enumerate(aims(w, s.a, s.ack if s.ack >= 0 else self.steps * 31 + s.n)):
                self.shoot(s.x, s.y, a, w, s.team, s, i, far=s.scope >= D.SCOPE_STEPS)
        elif did == PULSED:
            self.pulses.append(Pulse(s, min(D.PAST_PEOPLE, self.ago(s))))
            self.tell("pulse", s.x, s.y, n=s.n)
        elif did in (THREW, SMOKED):
            self.lobs.append(Lob(self.next_id(), s, s.a, D.GRENADE if did == THREW else D.SMOKE))
            self.tell("throw", s.x, s.y, n=s.n, **({"smoke": 1} if did == SMOKED else {}))

    def _stab(self, s: Soldier, w) -> None:
        """A blade: the nearest enemy right before him is hit at once, far harder from behind; else what an enemy built there. As a shot, it
        meets them where his page showed them."""
        mates, past = self.friends(s.team), self.ago(s)
        r = w.reach + D.BODY_MAX + past * D.DT * D.FASTEST
        self.tell("stab", s.x, s.y, n=s.n)

        def before(x, y):
            return abs(math.remainder(math.atan2(y - s.y, x - s.x) - s.a, math.tau)) <= D.STAB_ARC and self.clear(s.x, s.y, x, y)
        near = []
        for o in self.grid.near(s.x - r, s.y - r, s.x + r, s.y + r):
            if o.alive and not o.rides and o.team not in mates and not self.m.is_haven(o.x, o.y):
                x, y = o.was(past)
                near.append((math.hypot(x - s.x, y - s.y) - o.r, o.n, o, x, y))
        for d, _, o, x, y in sorted(near, key=lambda q: q[:2]):
            if d <= w.reach and before(x, y):
                back = abs(math.remainder(math.atan2(s.y - y, s.x - x) - o.a - math.pi, math.tau)) <= D.BACK_ARC
                if self.harm(o, w.behind if back else w.damage, s.a, s, o.x, o.y):
                    self.fallen.append((o, s, w.n))
                return
        for b in self.works.all.values():
            if b.team not in mates and math.hypot(b.x - s.x, b.y - s.y) - b.r <= w.reach and before(b.x, b.y):
                self.tell("clang", b.x, b.y)
                self.works.harm(b, w.damage, s)
                return
        for c in self.cars.all:
            x, y = s.x + math.cos(s.a) * w.reach, s.y + math.sin(s.a) * w.reach
            if c.team not in mates and c.met(s.x, s.y, x - s.x, y - s.y, past) is not None and self.clear(s.x, s.y, x, y):
                self._dent(c, x, y, s.a, w.damage * D.on_car(w), s, w)
                return

    def _glide(self, s: Soldier) -> None:
        """The view through a scope goes out along his aim and comes back, never faster than SCOPE_V (tech V10)."""
        out = s.out if s.scope and s.w.far and s.keys & D.SCOPE else 0.0
        dx, dy = math.cos(s.a) * out - s.ox, math.sin(s.a) * out - s.oy
        d = math.hypot(dx, dy)
        k = min(1.0, D.SCOPE_V / d) if d else 0.0
        s.ox, s.oy = s.ox + dx * k, s.oy + dy * k
        if not out and math.hypot(s.ox, s.oy) < 1e-6:
            s.ox = s.oy = 0.0

    def _veils(self) -> None:
        """Who is invisible, whose sensors find him, and who could notice his shimmer: near, before them, in sight, for SHIMMER_STEPS."""
        men = [s for s in self.soldiers.values() if s.j.cloak and s.alive]
        if not men:
            for s in self.glinted:
                s.glints = {}
            self.glinted = []
            return
        for s in self.soldiers.values():
            by = math.remainder(s.a - s.gaze, math.tau)
            s.gaze += max(-D.GAZE_TURN, min(D.GAZE_TURN, by))
        now, r = {}, D.SHIMMER_M
        for o in men:
            o.found = NOBODY
            if not o.veiled:
                continue
            o.found = self.works.finds(o)
            for s in self.grid.near(o.x - r, o.y - r, o.x + r, o.y + r):
                if type(s) is not Soldier or not s.alive or s.scope or not self.hides(o, self.friends(s.team)):
                    continue
                dx, dy = o.x - s.x, o.y - s.y
                if dx * dx + dy * dy <= r * r and dx * math.cos(s.gaze) + dy * math.sin(s.gaze) > 0 and self.sight.sees(s.x, s.y, o.x, o.y):
                    now.setdefault(s.n, (s, {}))[1][o.n] = s.glints.get(o.n, 0) + 1
        for s in self.glinted:
            s.glints = {}
        for s, glints in now.values():
            s.glints = glints
        self.glinted = [s for s, _ in now.values()]

    # ---------------------------------------------------------------- health
    def mend(self, s: Soldier, by: float) -> float:
        """It gets health back. So much of it an enemy had taken."""
        by = min(by, s.j.health - s.hp)
        s.hp += by
        paid = min(by, s.wound)
        s.wound = max(0.0, min(s.wound - by, s.j.health - s.hp))
        return paid

    def _patient(self, s: Soldier):
        """Whom a medic's tool helps now: the teammate near him who is worst off, else himself."""
        best, who, r = 1.0, None, D.HEAL_REACH
        mates = self.friends(s.team)
        for o in self.grid.near(s.x - r, s.y - r, s.x + r, s.y + r):
            if o is not s and type(o) is Soldier and o.alive and not o.rides and o.team in mates and (o.x - s.x) ** 2 + (o.y - s.y) ** 2 <= r * r \
                    and o.hp < o.j.health and o.hp / o.j.health < best and self.clear(s.x, s.y, o.x, o.y):
                best, who = o.hp / o.j.health, o
        return who or (s if s.hp < s.j.health else None)

    def _treat(self, s: Soldier, who: Soldier):
        if who is s:
            self.mend(s, D.HEAL_SELF)
            return
        by = min(D.HEAL_MATE, D.HEAL_MOST - who.got)
        who.got += by
        s.pack.money += self.mend(who, by) * D.HEALED

    def _supply(self, s: Soldier):
        """In a safe area the start kit's things are filled up, and what needs no ammo."""
        s.stow()
        s.pack.out = sum(b.key == "turret-gun" for b in self.works.mine(s, "turret"))
        if s.reload <= 0 and s.pack.short():
            s.pack.refill()
            s.dress()

    def clear(self, x: float, y: float, tx: float, ty: float) -> bool:
        """Is there no wall on the line between two places? Exactly, unlike sight, which goes from cell to cell."""
        dx, dy, m = tx - x, ty - y, self.m
        n = max(1, math.ceil(math.hypot(dx, dy) * 8))
        return not any(m.at(math.floor(x + dx * i / n), math.floor(y + dy * i / n)) == WALL for i in range(n + 1))

    def ago(self, s: Soldier) -> int:
        """How many steps ago the others were where his page shows them now."""
        return max(0, min(D.PAST_MOST, self.steps - s.shows - s.ack)) if s.shows is not None and s.ack >= 0 else 0

    def shoot(self, x, y, a, w, team, by, pellet=0, own=True, far=False):
        """`own`: `by` pulled the trigger himself; else his turret did."""
        if len(self.shots) >= self.shots_max():
            self.dropped += 1
            return
        q = Shot(self.next_id(), x, y, a, w, team, by, far)
        q.p = pellet
        if not own:
            q.n = -1
        else:
            q.past = self.ago(by)
        self.shots.append(q)

    def _fly(self) -> list:
        live, dead, m, reach, posts, rocket, cars = [], [], self.m, self.grid.reach, self.works.posts, D.TURRET_ROCKET.n, self.cars.squares
        keep, n, near = live.append, 0, self.grid.near
        if self.spent:
            self.spent = [q for q in self.spent if self._on(q)]
        for q in self.shots:
            x0, y0, vx, vy = q.x, q.y, q.vx, q.vy
            flies = fly(m, q)
            q.left -= 1
            bent = vx != q.vx or vy != q.vy
            k = (int(y0) >> SHIFT) * WIDE + (int(x0) >> SHIFT)
            if q.past:  # they may have gone on a few metres since
                bodies = near(x0 - PAST_PAD, y0 - PAST_PAD, x0 + PAST_PAD, y0 + PAST_PAD)
            else:
                bodies = reach.get(k) if q.w.n != rocket else None  # a turret's rocket flies past people
            if posts and k in posts:
                bodies = [*(bodies or ()), *posts[k]]
            if cars and k in cars:
                bodies = [*(bodies or ()), *cars[k]]
            if bodies:
                n += len(bodies)
                who = self._struck_bent(q, x0, y0, vx, vy, bodies) if bent else self._struck(q, x0, y0, q.x, q.y, bodies)
                if who is not None:
                    self.ended.append((self.steps, q.id, q.x, q.y))
                    self.spent.append(q)
                    if q.w.blast:
                        self._boom(q, dead, who)
                    elif type(who) is Built:
                        self._clang(q, who)
                    elif type(who) is Car:
                        self._dent(who, q.x, q.y, math.atan2(q.vy, q.vx), q.w.damage * (1.0 if q.fresh else 0.7) * D.on_car(q.w), q.by, q.w)
                    elif self._hurt(who, q):
                        dead.append((who, q.by, q.w.n))
                    continue
            if bent:
                q.fresh = False
            if flies and q.left > 0:
                keep(q)
            else:
                b = self._barricade(q) if not flies and self.works.at else None
                if b is not None:
                    self.ended.append((self.steps, q.id, q.x, q.y))
                if q.w.blast:
                    self._boom(q, dead, b)
                elif b is not None:
                    self._clang(q, b)
        self.grid.checks += n
        self.shots = live
        return dead

    def _barricade(self, q):
        """The barricade this shot ended at, or None."""
        x, y = q.x + math.copysign(1e-4, q.vx), q.y + math.copysign(1e-4, q.vy)
        for cx, cy in ((x, y), (x, q.y), (q.x, y)):
            c = math.floor(cx), math.floor(cy)
            if self.m.at(*c) == WORKS:
                return self.works.at.get(c)
        return None

    def _clang(self, q, b: Built):
        """A shot that doesn't go off hits something built. Its own side's does nothing to it."""
        self.tell("clang", q.x, q.y)
        if b.team not in self.friends(q.team):
            self.works.harm(b, q.w.damage * (1.0 if q.fresh else 0.7) * (q.w.built if b.done >= 1 else max(1.0, q.w.built)), q.by)

    def _dent(self, c: Car, x, y, way: float, damage: float, by, w) -> None:
        self.tell("dent", x, y, a=round(way * 100), hard=10 if damage > 50 else 1)
        self.cars.harm(c, damage, by, w, way)

    def _on(self, q) -> bool:
        q.left -= 1
        return fly(self.m, q) and q.left > 0

    def _struck(self, q, x0, y0, x1, y1, bodies):
        """The first enemy on this line, or None. The shot ends there."""
        dx, dy = x1 - x0, y1 - y0
        ll = dx * dx + dy * dy
        best, who, mates, past = 2.0, None, self.friends(q.team), q.past
        for s in bodies:
            if s.team in mates or not s.alive or s.rides:
                continue
            if type(s) is Car:
                t = s.met(x0, y0, dx, dy, past)
                if t is not None and t < best:
                    best, who = t, s
                continue
            sx, sy = s.was(past) if past and type(s) is not Built else (s.x, s.y)  # where it stood when who fired saw it
            fx, fy, r = sx - x0, sy - y0, s.r + D.SHOT_R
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
        return self.harm(s, q.w.damage * (1.0 if q.fresh else 0.7), math.atan2(q.vy, q.vx), q.by, q.x, q.y)

    def harm(self, s: Body, damage: float, way: float, by, x: float, y: float, quiet: bool = False) -> bool:
        """This body loses health to something that came flying along `way`. True: it dies. `by`: the soldier who did it, or None.
        `quiet`: smoke, which nothing tells of but his cough."""
        damage *= s.armour
        foe = by is not None and by.team not in self.friends(s.team)  # what your own side does to you pays nobody anything
        if type(s) is Soldier:
            s.kitting = 0
            s.show(D.SHOWN_HIT)
            if foe or by is None:
                s.wound += damage
                if foe:
                    s.harm[by.n] = s.harm.get(by.n, 0.0) + min(damage, s.hp)
        s.hp -= damage
        if not quiet:
            s.hurt = (self.steps, math.remainder(way + math.pi, math.tau))
            self.tell("hit", x, y, hit=s, n=s.n, a=round(way * 100))
        if s.hp > 1e-9:
            return False
        s.alive, s.back, s.keys, s.hp = False, self.respawn_s, 0, 0.0
        if type(s) is Soldier:
            s.plain()
        s.deaths += 1
        if foe:
            by.kills += 1
        self.tell("dead", s.x, s.y, n=s.n, a=round(way * 100))
        return True

    # ---------------------------------------------------------------- what goes off
    def _lobs(self, dead: list):
        live = []
        for q in self.lobs:
            if lob(self.m, q):
                live.append(q)
            elif q.w is D.SMOKE:
                lasting = [c for c in self.clouds if not c.cut]
                his = [c for c in lasting if c.by is q.by]
                if len(his) >= D.SMOKES_EACH:
                    his[0].make_room()
                elif len(lasting) >= D.SMOKES_MAX:
                    lasting[0].make_room()
                self.clouds.append(Cloud(self.next_id(), q.x, q.y, self.m, q.by, q.n))
            else:
                self._boom(q, dead)
        self.lobs = live

    def _smoke(self, dead: list):
        """The clouds grow and go. Who stands in one is hurt, on whichever side, by several no more than by one."""
        for c in self.clouds:
            c.age += 1
            c.r = c.size()
        self.clouds[:] = [c for c in self.clouds if c.age < D.SMOKE_STEPS]
        hurts, now = self.steps % D.SMOKE_EVERY == 0, {}
        for c in self.clouds:
            for s in self.grid.near(c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r):
                if s.n not in now and s.alive and not s.rides and c.holds(s.x, s.y) and not self.m.is_haven(s.x, s.y):
                    now[s.n] = s, c
        for s, c in now.values():
            s.chokes = self.steps
            if hurts and self.harm(s, (D.SMOKE_HURTS if type(s) is Soldier else D.SMOKE_HURTS / 2) / s.armour, math.atan2(s.y - c.y, s.x - c.x), c.by, s.x, s.y, quiet=True):
                dead.append((s, c.by, D.SMOKE.n))

    def _push(self):
        """A pulse flings away every enemy projectile near it that no wall keeps from it. Now it is his who pulsed: it hurts whom his shots
        hurt, and who fired it. A grenade keeps its fuse. His page shows what flies at the time it will be when it meets him, so that is what is
        near him here as his input is used; only what came into view just before he pressed he saw a little late, so at the press that counts
        too which was near up to `late` steps ago."""
        for p in self.pulses:
            r2, far, mates = p.r * p.r, p.r + D.FASTEST_SHOT * D.DT * (p.late + 1), self.friends(p.s.team)
            for q in self.air.near(p.x - far, p.y - far, p.x + far, p.y + far):
                if q.team in mates or q.left <= 0:
                    continue
                dx, dy, t = q.x - p.x, q.y - p.y, p.late * D.DT
                vv = q.vx * q.vx + q.vy * q.vy
                back = max(0.0, min(t, (dx * q.vx + dy * q.vy) / vv)) if vv else 0.0
                if (dx - q.vx * back) ** 2 + (dy - q.vy * back) ** 2 <= r2 and self.clear(p.x, p.y, q.x, q.y):
                    self._fling(q, p, dx, dy)
            p.left -= 1
            p.late = 0
        self.pulses = [p for p in self.pulses if p.left > 0]

    def _fling(self, q, p: Pulse, dx: float, dy: float):
        s, lob_ = p.s, type(q) is Lob
        q.vx, q.vy = flung(q, dx, dy, s.a, D.PULSE_V if lob_ else q.w.speed)
        q.team, q.by, q.n, q.row = s.team, s, -1, (-1, "")
        q.turn += 1
        if lob_:
            q.over = min(q.left, D.PULSE_FLY)
        else:
            q.over = math.ceil(D.LOW_OVER / q.w.speed * D.TICK)
            q.left = int(D.reach(q.w, q.vy / q.w.speed) / q.w.speed * D.TICK)
            q.past = self.ago(s)
        if q not in self.flung:
            self.flung.append(q)

    def _boom(self, q, dead: list, struck=None):
        """A rocket or a grenade goes off. Everybody near is hurt whom no wall covers, the less the further away. A grenade hurts people all alike, your
        own side and yourself; what your side built it leaves whole, and a rocket never hurts friends, and who fired it half as much. `struck`: the body a rocket ran into takes its full damage instead."""
        r, most, least = q.w.blast
        v = math.hypot(q.vx, q.vy)
        x, y = (q.x - q.vx / v * 0.1, q.y - q.vy / v * 0.1) if v else (q.x, q.y)  # on this side of the wall it met
        self.tell("boom", x, y, r=round(r * 100))
        mates, far = self.friends(q.team), r + D.BODY_MAX
        for b in list(self.works.all.values()) if self.works.all else ():
            near = math.hypot(b.x - x, b.y - y) - b.r
            if b.team not in mates and (b is struck or near <= r and self._open(x, y, b, near + b.r)):
                self.works.harm(b, (q.w.damage if b is struck else most + (least - most) * max(0.0, near) / r) * q.w.built, q.by)
        for c in list(self.cars.all):
            near = gap(c, x, y)
            if c.team not in mates and (c is struck or near <= r and self._open(x, y, c, math.hypot(c.x - x, c.y - y))):
                self._dent(c, x, y, math.atan2(c.y - y, c.x - x) if c is not struck else math.atan2(q.vy, q.vx),
                           (q.w.damage if c is struck else most + (least - most) * near / r) * D.on_car(q.w), q.by, q.w)
        for s in self.grid.near(x - far, y - far, x + far, y + far):
            if not s.alive or s.rides or s.team in mates and s is not q.by and not q.w.own or self.m.is_haven(s.x, s.y):
                continue
            if s is struck:
                hurt = q.w.damage
            else:
                d = math.hypot(s.x - x, s.y - y)
                near = max(0.0, d - s.r)
                if near > r or not self._open(x, y, s, d):
                    continue
                hurt = most + (least - most) * near / r
            way = math.atan2(s.y - y, s.x - x) if s is not struck else math.atan2(q.vy, q.vx)
            if self.harm(s, hurt / 2 if s is q.by and not q.w.own else hurt, way, q.by, s.x, s.y):
                dead.append((s, q.by, q.w.n))

    def _open(self, x, y, s: Body, d: float) -> bool:
        """Is any of this body, its middle or a side, in the open from here?"""
        if d < 1e-6:
            return True
        sx, sy = -(s.y - y) / d * s.r * 0.8, (s.x - x) / d * s.r * 0.8
        return self.clear(x, y, s.x, s.y) or self.clear(x, y, s.x + sx, s.y + sy) or self.clear(x, y, s.x - sx, s.y - sy)
