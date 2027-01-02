"""Nexin Siege: the mode of The Diggings, Bug Hunt (docs/arcade/nexin-siege-bug-hunt.md). Everybody is on one side, against creatures: shut a
nest, hurry home, and hold the generator through the surge. The stages are data (siege_hunt_data.MATCH); how creatures behave is in siege_creatures.py.

What everybody is told (`view`): [stage, counted from 0; its kind: 0 ready, 1 push, 2 dig, 3 surge, 4 quiet; the server's step it ends at (a push: is meant
to end at), -1: when it is done; the nest it is about, -1: none; what of that is shut: 1, 2, 4 the mouths, 8 the core can be hurt, 16 the core is broken;
the holes that are dug or open, 1, 2, 4 in the map's order; the part of a surge still to beat, in steps of 5%, -1: no surge; 10 x the squad's strength].
The health of the generator, mouths and cores comes with what is built (siege_works.Place, `q` of an update)."""
import copy
import functools
import math

from . import siege_data as D
from . import siege_hunt_data as H
from .siege_bots import Goal
from .siege_creatures import TEAM, Creature, Den, ground
from .siege_map import KERB, LOW, WALL, WORKS
from .siege_modes import Mode, whole
from .siege_works import Place

KINDS = ("ready", "push", "dig", "surge", "quiet")
PEOPLE = frozenset(range(4096))  # every team there could be
WILD = frozenset((TEAM,))
NUMBERS = range(1000, 10_000)  # of creatures, drawn at random


def cells(m, name: str) -> tuple:
    """Those that a generator, a mouth, a core or a crate fills."""
    (x, y), (w, h) = m.marks[name], m.mode["foot"][name.split()[1] if " " in name else name]
    return tuple((i, j) for j in range(y - h // 2, y - h // 2 + h) for i in range(x - w // 2, x - w // 2 + w))


@functools.lru_cache(maxsize=4)
def laid(m):
    """The map with those on it: nobody walks there, everybody sees and shoots across."""
    out, n = copy.copy(m), m.size
    c = bytearray(m.cells)
    for name in m.marks:
        if " hole" not in name:
            for x, y in cells(m, name):
                c[y * n + x] = KERB
    out.cells = out.plain = bytes(c)
    out.free_feet = out._free(lambda i: out.cells[i] in (WALL, LOW, KERB, WORKS))
    out._ways, out._floor = {}, None
    out.floor  # the bots' ways, now and not in the middle of a match
    return out


class Lair:
    """What a map's creatures need of it, worked out once."""
    def __init__(self, m):
        g = self.g = ground(m)
        mid = lambda c: (sum(x for x, _ in c) / len(c) + 0.5, sum(y for _, y in c) / len(c) + 0.5)  # noqa: E731
        self.ring = g.around(cells(m, "generator"))
        self.to_generator = g.table(self.ring)
        self.rims, self.mids, self.home = {}, {}, {}
        for name in m.marks:
            if " mouth " in name:
                c = cells(m, name)
                self.mids[name], self.rims[name] = mid(c), g.around(c)
                self.home[name] = g.table(self.rims[name])
            elif " hole" in name:
                x, y = m.marks[name]
                self.mids[name], self.rims[name] = (x + 0.5, y + 0.5), g.around([(x, y)])
        for name, rim in self.rims.items():  # one after the other out on another side
            x, y = self.mids[name]
            turn = sorted(rim, key=lambda c: math.atan2(c // g.n + 0.5 - y, c % g.n + 0.5 - x))
            self.rims[name] = [turn[i * 5 % len(turn)] for i in range(len(turn))] if len(turn) % 5 else turn
        self.near = {k: g.metres([c for name, rim in self.rims.items() if name.startswith(f"{k} mouth") for c in rim], H.WAKES) for k in m.mode["nests"]}


lair = functools.lru_cache(maxsize=4)(Lair)


class Hunt(Mode):
    kind = "hunt"
    CAMP_FILLS = True
    lay = staticmethod(laid)
    stages = H.MATCH

    def __init__(self, game, cfg, settings):
        super().__init__(game, cfg, settings)
        v = settings.get("bots")
        self.auto = v in (None, "auto") or not isinstance(v, (int, str)) or isinstance(v, bool)
        self.helpers = H.AUTO if self.auto else whole(v, H.AUTO, 0, 12)
        self.at, self.began = 0, 0.0  # the stage, and when it began
        self.s = H.strength(1, 0)
        self.time = cfg["time_s"]
        self.crates = [(x, y, H.CRATE_M) for k, (x, y) in game.map.middles.items() if k.endswith(" crate")]
        self.awake = False  # the nest sends packs
        self.to_come = 0.0  # creatures this stage still sends
        self.sent = self.sends = 0  # how many came already, and all it means to send
        self.unpaid = False  # past its time a nest goes on without pay
        self.next_pack = 0.0
        self.coming: list = []  # (step, hole) of each that is about to climb out
        self.turns: dict = {}  # hole -> how many came out of it
        self.owed: dict = {}  # soldier -> part of a coin
        self.home = self.beats = 0  # s of this surge, and those with somebody near the generator
        self.over = None  # True: won, False: lost
        self.why = ""

    # ---------------------------------------------------------------- hooks
    def friends(self, team):
        return WILD if team == TEAM else PEOPLE

    def furnish(self, field):
        m = self.game.map
        self.field, self.lair = field, lair(m.bare)
        self.den = Den(field, self.lair.g)
        field.noise = self.den.noise
        field.works.most = lambda group: H.turrets_most(self.s) if group == "turret" else H.cars_most(len(field.soldiers)) if group == "car" else None
        self.generator = field.works.put(Place(field.next_id(), "generator", H.PLACES["generator"], 0, cells(m, "generator"), H.generator(self.s)))
        self.den.generator, self.den.to_generator = self.generator, self.lair.to_generator
        self.den.ring = self.lair.ring
        self.mouths: list = []
        self.core = None
        self._enter()

    def fill(self, soldiers):
        return H.CROWD if self.helpers else 0

    def bots(self, people):
        return max(0, H.AUTO - people) if self.auto else min(self.helpers, H.CROWD - people)

    def job(self, team):
        have = [s.job for s in self.game.soldiers.values()]
        return next((j for j in ("medic", "heavy", "engineer") if j not in have), "rifleman")

    def supplies(self):
        return self.crates

    def keeps(self):
        m = self.game.map
        return [(x + 0.5, y + 0.5, 3.0) for k, (x, y) in m.marks.items() if " mouth " in k or " hole" in k] + [(x, y, 1.5) for x, y, _ in self.crates]

    def start(self):
        self._scale()

    # ---------------------------------------------------------------- stages
    @property
    def stage(self) -> H.Stage:
        return self.stages[self.at]

    def _strength(self) -> float:
        """People who touch something, and bots."""
        g = self.game
        here = [s for pid, s in g.soldiers.items() if pid not in g.bots]
        return H.strength(sum(s.idle < D.IDLE_S * D.TICK for s in here), len(g.bots))

    def _scale(self) -> None:
        """The strength that this stage is made for."""
        was, self.s = self.s, self._strength()
        if self.s != was:
            self.generator.resize(H.generator(self.s))

    def _shrink(self) -> None:
        """Somebody left, or has gone to sleep: what is still to come is less at once. Who comes counts from the next stage on."""
        now = self._strength()
        if now < self.s:
            k, q, was = now / self.s, self.stage, self.s
            self.s = now
            self.to_come *= q.creatures(now) / max(1e-9, q.creatures(was)) if q.kind == "surge" else k
            self.sends = self.sent + round(self.to_come) if self.stage.kind == "surge" else self.sends
            if self.generator.alive:
                self.generator.resize(H.generator(now))
            for b in (*self.mouths, *([self.core] if self.core else [])):
                if b.alive:
                    b.resize(b.full * k)

    def _enter(self) -> None:
        """This stage begins."""
        q, self.began, self.news = self.stage, self.game.t, True
        if q.kind != "dig":
            self._scale()
        self.awake = self.unpaid = False
        self.coming, self.next_pack = [], 0.0
        if q.kind in ("push", "surge"):
            self.to_come = float(round(q.creatures(self.s)))
            self.sent, self.sends = 0, round(self.to_come)
        if q.kind == "push":
            self._open_nest(q)
        if q.kind in ("dig", "surge"):  # what is left at the nest comes along
            for c in self.den.all:
                c.raids = True
        self.awake = q.kind == "surge"
        if self.awake:
            self.home = self.beats = 0

    def _open_nest(self, q) -> None:
        f, m = self.field, self.game.map
        self.mouths = []
        for i in (1, 2, 3):
            name = f"{q.nest} mouth {i}"
            self.mouths.append(f.works.put(Place(f.next_id(), name, H.PLACES["mouth"], TEAM, cells(m, name), q.health * self.s / 5, H.DAMAGE_PAY)))
        name = f"{q.nest} core"
        self.core = f.works.put(Place(f.next_id(), name, H.PLACES["core"], TEAM, cells(m, name), q.health * self.s * 2 / 5, H.DAMAGE_PAY, open_=False))
        self.shut = 0

    def _next(self) -> None:
        if self.at + 1 >= len(self.stages):
            self._end(True, "You won: The Diggings are quiet")
        else:
            self.at += 1
            self._enter()

    def _end(self, won: bool, why: str) -> None:
        if self.over is None:
            self.over, self.why, self.news = won, why, True

    def step(self, dt):
        if self.over is not None:
            return
        g, q, past = self.game, self.stage, self.game.t - self.began
        if g.field.steps % D.TICK == 0:
            self._scale() if q.kind == "ready" else self._shrink()
        if q.kind == "push":
            self._push(q, past)
        elif q.kind == "surge":
            if g.field.steps % D.TICK == 0:
                self.beats, self.home = self.beats + 1, self.home + self._at_home()
            if self.to_come < 0.5 and not self.coming and not any(c.sent for c in self.den.all):
                self._reward("surge")
                self._next()
            else:
                self._packs(self._surge_holes(q), H.PACK_S)
        else:
            if q.kind == "quiet":
                b = self.generator
                back = b.full * H.REGAINS * dt / q.time
                b.hp, b.wound = min(b.full, b.hp + back), max(0.0, b.wound - back)
                b.changed()
            if past >= q.time - 1e-9:
                self._next()
        self._births()
        self.den.listens = bool(self.den.all) or q.kind == "push" and not self.awake
        self.den.step()
        if not self.generator.alive:
            self._end(False, f"You lost: the generator broke in {self.stage.name.lower()}: {self._culprit()} got to it. {self._tip()}")
        elif g.t >= self.time - 1e-9:
            self._end(False, f"You lost: out of time in {self.stage.name.lower()}. Shut the nests faster: go together, holes first")

    def _at_home(self) -> bool:
        b, m = self.generator, self.game.map
        return any(s.alive and math.dist((s.x, s.y), (b.x, b.y)) <= H.HOME_M and not m.is_haven(s.x, s.y) for s in self.field.soldiers.values())

    def _tip(self) -> str:
        """A turret helps those who were there, at least half of the time."""
        return "Try a turret at each way into its yard" if self.home and 2 * self.home >= self.beats else "Be at the generator when the ground shakes"

    def _culprit(self) -> str:
        eaten = self.den.eaten
        return f"{max(eaten, key=eaten.get)}s" if eaten else "creatures"

    # ---------------------------------------------------------------- a nest
    def _push(self, q, past) -> None:
        shut = [not b.alive for b in self.mouths]
        if sum(shut) > self.shut:  # with a mouth goes its share of what was still to come
            n = len(shut)
            self.to_come *= (n - sum(shut)) / (n - self.shut)
            self.shut, self.news = sum(shut), True
            gone = {b.name for b in self.mouths if not b.alive}
            self.coming = [c for c in self.coming if c[1] not in gone]
            if all(shut):
                self.core.unlock()
        if not self.core.alive:
            self._reward("nest")
            self._next()
            return
        if not self.unpaid and past >= q.time:
            self.unpaid = True
        if not self.awake and self.field.steps % H.THINK == 0:
            self._wakes(q)
        if self.awake:
            self._packs([b.name for b in self.mouths if b.alive], (2 if self.unpaid else 1) * (H.PACK_S if self.s < H.SMALL else H.PUSH_PACK_S))

    def _wakes(self, q) -> None:
        """Somebody is near, on foot and not through walls, or a shot is heard at a mouth."""
        near, n = self.lair.near[q.nest], self.game.map.size
        self.awake = any(s.alive and int(s.y) * n + int(s.x) in near for s in self.field.soldiers.values()) or any(
            b.alive and self.den.hears(c % n, c // n, self.field.steps - 2 * H.THINK) for b in self.mouths for c in self.lair.rims[b.name][:1])

    def _surge_holes(self, q) -> list:
        return [f"{k} hole" for k, least in q.holes if self.s >= least]

    def _packs(self, holes, gap: float) -> None:
        """In a push as many as may be alive, in a surge, or a push with a squad as small as one, half of that at a time, out of every hole that nobody stands at. If all are taken they are
        used all the same: nobody can switch a nest off, or close the way in, by standing there."""
        if self.game.t < self.next_pack or not holes:
            return
        most, here = H.alive_most(self.s), len(self.den.all) + len(self.coming)
        n = min((most + 1) // 2 if self.stage.kind == "surge" or self.s < H.SMALL else most, most - here, 1 << 30 if self.unpaid else round(self.to_come))
        if n <= 0:
            return
        free = [k for k in holes if not any(s.alive and math.dist((s.x, s.y), self.lair.mids[k]) < H.CROWDED for s in self.field.soldiers.values())]
        free = free or holes
        self.next_pack = self.game.t + gap
        if not self.unpaid:
            self.to_come = max(0.0, self.to_come - n)
        first = self.game.rng.randrange(len(free))
        self.coming += [(self.field.steps + i // len(free) * H.PACK_GAP, free[(first + i) % len(free)]) for i in range(n)]

    def _births(self) -> None:
        if not self.coming:
            return
        now = [c for c in self.coming if c[0] <= self.field.steps]
        if now:
            self.coming = [c for c in self.coming if c[0] > self.field.steps]
            for _, hole in now:
                self._birth(hole)

    def _birth(self, hole: str) -> Creature:
        g, f, rng = self.lair.g, self.field, self.game.rng
        i = self.turns[hole] = self.turns.get(hole, -1) + 1
        rim = self.lair.rims[hole]
        c = rim[i % len(rim)]
        n = rng.choice(NUMBERS)
        while n in f.bodies:
            n = rng.choice(NUMBERS)
        mix, pick = self.stage.mix, rng.random()
        kind = next((k for k, part in mix if (pick := pick - part) < 0), mix[-1][0])
        surge = self.stage.kind == "surge"
        b = Creature(n, H.KINDS[kind], self.den, self.lair.mids[hole], (c % g.n + 0.5, c // g.n + 0.5), self.lair.home.get(hole), surge, not self.unpaid)
        b.sent, b.worth = surge, self.stage.worth(self.s)
        self.sent += 1
        self.den.all.append(b)
        f.add(b)
        return b

    # ---------------------------------------------------------------- pay
    def death(self, s, by):
        if s.told is None:
            return
        self.den.all.remove(s)
        self.field.remove(s)
        if s.pays and s.took:
            whole_, men = sum(s.took.values()), self.field.soldiers
            for n, part in s.took.items():
                if n in men:
                    due = self.owed.get(n, 0.0) + s.kind.pay * s.worth * part / whole_
                    self.owed[n] = due - int(due + 1e-9)
                    if due >= 1 - 1e-9:
                        self.game.pay(men[n], "bug", int(due + 1e-9))

    def _reward(self, what: str) -> None:
        for s in self.game.soldiers.values():
            if s.idle < D.IDLE_S * D.TICK:
                self.game.pay(s, what, H.STAGE_PAY)

    # ---------------------------------------------------------------- told
    def view(self):
        q, holes, bits = self.stage, self.game.map.mode["holes"], 0
        nest = self.game.map.mode["nests"].index(q.nest) if q.nest else -1
        if q.nest:
            bits = sum(1 << i for i, b in enumerate(self.mouths) if not b.alive) | (16 if not self.core.alive else 8 if self.core.open else 0)
        ends = -1 if q.kind == "surge" else round((self.began + q.time) * D.TICK)
        left = -1
        if q.kind == "surge":
            left = min(100, math.ceil(20 * (self.to_come + len(self.coming) + sum(c.sent for c in self.den.all)) / max(1, self.sends)) * 5)
        return [self.at, KINDS.index(q.kind), ends, nest, bits,
                sum(1 << i for i, k in enumerate(holes) if f"{k} hole" in self._surge_holes(q)), left, round(self.s * 10)]

    def rules(self):
        return {"mode": "hunt", "time": self.time, "stages": [[KINDS.index(q.kind), q.name, self.game.map.mode["nests"].index(q.nest) if q.nest else -1] for q in self.stages]}

    def goal(self, s):
        m, q = self.game.map, self.stage
        if q.kind == "push":
            b = next((b for b in self.mouths if b.alive), self.core)
            return Goal(b.x, b.y, 4.0, True)
        x, y = self.generator.x, self.generator.y
        holes = self._surge_holes(q)
        if holes:  # between it and the hole that everybody is shown
            hx, hy = m.marks[holes[s.n % len(holes)]]
            d = math.hypot(hx - x, hy - y)
            return Goal(x + (hx - x) / d * 6, y + (hy - y) / d * 6, 3.0)
        return Goal(x, y, 5.0)

    def won(self, team):
        return self.over is True

    def result(self):
        return None if self.over is None else self.why

    def log(self):
        b = self.generator
        return {"won_by": "people" if self.over else "creatures", "stage": self.stage.name, "strength": round(self.s, 1), "generator": round(b.hp / b.full, 2),
                "creatures": sum(s.kills for s in [*self.game.soldiers.values(), *self.game.saved.values()])}

