"""Nexin Siege: the bots. A bot is a player of its own, never a stand-in for a person: it holds the same keys through the same rules and
knows only what its own screen would show (19.5 x 10 m, nothing behind walls), what it remembers of that, and what everybody is told
(tech C1, V8). It is no better than a hand on a mouse: it needs time to react, misses, turns at a hand's speed and fires in bursts
(siege_data.BOT_SKILL)."""
import math
from dataclasses import dataclass
from types import SimpleNamespace

from . import siege_data as D
from .base import Sightings
from .siege_map import LOW, OPEN, SILL
from .siege_move import beside, gap, lob

THINK_EVERY = 6  # steps between two decisions: 5 a second
DECISIONS_A_STEP = 4  # at most (tech C2); the others decide a step later
FORGET_S = 4.0  # an enemy out of sight is no longer looked for
CLOSE, FAR = 3.5, 7.0  # m: it backs off from nearer and goes on from further
SNIPER_CLOSE, SNIPER_FAR = 10.0, 16.0  # with a gun that has a scope
THERE = 12.0  # m from where it is going: until then it shoots on the move and doesn't stay for a fight
HURT, WELL = 35, 90  # health at which it leaves for a safe area, and comes back; but not when what it came for is near
LAG = 0.35  # s an enemy just gone is still shot at
NEEDS, BADLY, FETCH = 0.85, 0.5, 12.0  # a medic heals who has less health than this; also under fire; and walks so far (m) to them
TURRET_FAR = 10.4  # m: a gun turret can't reach it from here, a rifle can
BUILDS_FROM = 30.0  # m from where it is going: from there on an engineer builds, if nobody is about
KEEPS_ON = 7.0  # m: an enemy further off than this, who isn't hitting it, doesn't keep it from its work
AROUND = 9  # cells each way it looks for a way round something built
SHIMMER = 1 << 20  # a shimmer it noticed, in its memory: a place, and nobody it knows
NOTICES = (0.0, 0.08, 0.2, 0.45)  # how likely it notices a shimmer at a look (5 a second), by how strong that is
SNEAKS, SNEAKS_GOAL = 16.0, 22.0  # m: with an enemy nearer than this it turns invisible, and this far from where it is going
STALK = 9.0  # m: so near it goes for somebody's back with the blade
WATCHES = 9.0  # m: a grenade, rocket or other heavy shot flying nearer than this it minds
HEAVY = 40  # damage from which a shot is worth its pulse
CORNERS = (0.3, -0.3, 0.55, -0.55, 0.8, -0.8, 1.05, -1.05, 1.3, -1.3)  # how far to the side it thinks of throwing, to get round a corner off a wall
THROW_S, MISSES = 1.0, 2.0  # it gives up a throw it couldn't turn to; m a grenade may land from where it wants it
LOST_S = 3.0  # it throws at where it saw somebody last for so long
SWAP_S = 0.6  # between two of its hand's reaches for another gun
WALK, HOLD = D.FWD | D.BACK | D.LEFT | D.RIGHT, 6  # steps it keeps walking one way at least


@dataclass(frozen=True)
class Goal:
    """A place it wants to be: within `slack` m of it will do; `press`: also under fire."""
    x: float
    y: float
    slack: float = 0.0
    press: bool = False


EIGHT = (D.FWD, D.FWD | D.RIGHT, D.RIGHT, D.BACK | D.RIGHT, D.BACK, D.BACK | D.LEFT, D.LEFT, D.FWD | D.LEFT)


def keys_toward(dx: float, dy: float, a: float, held: int = 0) -> int:
    """The movement keys that take a soldier facing `a` nearest to this direction; those already `held` while they still do."""
    k = (math.atan2(dy, dx) - a) / (math.pi / 4)
    if held in EIGHT and abs(math.remainder(k - EIGHT.index(held), 8)) < 0.9:
        return held
    return EIGHT[round(k) % 8]


def lead(x, y, tx, ty, vx, vy, speed) -> float:
    """Which way to shoot to meet something that keeps moving like this."""
    t = math.hypot(tx - x, ty - y) / speed
    return math.atan2(ty + vy * t - y, tx + vx * t - x)


def off(a: float, b: float) -> float:
    """How far to turn from `a` to `b`."""
    return math.remainder(b - a, math.tau)


def lands(m, x: float, y: float, a: float, reach: float) -> tuple:
    """Where a grenade comes to lie that is thrown from here, this way and so far."""
    v = max(D.LOB_NEAR, reach) / (D.LOB_FLY * D.DT)
    q = SimpleNamespace(x=x, y=y, vx=math.cos(a) * v, vy=math.sin(a) * v, bounces=D.GRENADE.bounces, over=D.LOB_FLY, left=D.LOB_FUSE)
    while q.over > 0 and (q.vx or q.vy):
        lob(m, q)
    return q.x, q.y


def slow(w) -> bool:
    return 1 < w.rate < 3


class Brain:
    def __init__(self, s, rng, skill: dict | None = None):
        self.s, self.rng, self.skill = s, rng, skill or D.BOT_SKILL["normal"]
        self.memory = Sightings(FORGET_S)
        self.foe = None  # who it fights or looks for
        self.goal = None
        self.side, self.turn_at = D.LEFT, 0.0
        self.burst, self.burst_until = True, 0.0
        self.next_shot = 0.0  # with a slow gun, which it fires shot by shot instead of in bursts
        self.close = rng.random() < 0.5  # it likes a shotgun: not every bot buys the same
        self.likes, self.light = rng.randrange(2), rng.random() < 1 / 3  # of two guns to choose from it takes this one; it wants a plasma carbine
        self.broke = False  # only the pistol is left to shoot with, and it can pay for ammo
        self.miss = 0.0  # radians its aim is off now
        self.look, self.look_at = s.a, 0.0  # which way it watches while it waits
        self.hides = self.runs = self.blocked = False
        self.table = None  # the way it follows (siege_map.py ask)
        self.walks = self.held = 0  # the direction keys it holds, and for how many steps
        self.push = (0.0, 0.0)  # away from team-mates it would stand in
        self.due = s.n % THINK_EVERY  # the step of its next decision
        self.mends = self.takes = False  # it means to heal, use a medkit
        self.throws, self.throws_till = None, 0.0  # the throw it means to do: (the key, which way, how far)
        self.minds: dict = {}  # grenade or heavy shot near it -> [since when it sees it, will it answer with its pulse: None, it hasn't decided]
        self.pulses = False  # it means to use its pulse
        self.shies = None  # what it runs from: a grenade, or the middle of smoke it stands in
        self.want, self.swap_at = "", 0.0  # the gun it means to have in hand
        self.died = 0  # how often, when it last thought of the shop
        self.build_at = 0.0  # when it next thinks of putting something down
        self.straight = False  # nothing between it and what it works on: it walks there without asking for a way
        self.stop = None  # what is built across its way, with no way round in sight
        self.round, self.round_at = [], -99  # the cells of a way round, and the step it found it
        self.veils = False  # it means to be invisible
        self.back = None  # the place behind whom it stalks
        self.shop_at = 0.0  # when it has made up its mind what to buy; None: done for this life

    # ---------------------------------------------------------------- deciding, 5 times a second
    def think(self, field, t: float, goal) -> None:
        """Who is there, and what to do about it."""
        s, rng, k = self.s, self.rng, self.skill
        self._see(field, t)
        self.goal = goal
        if t >= self.turn_at:
            self.side ^= D.LEFT | D.RIGHT
            self.turn_at = t + rng.uniform(*k["dodge"])
        if t >= self.burst_until:
            self.burst = not self.burst
            self.burst_until = t + rng.uniform(*k["on" if self.burst else "off"])
        self.miss += -0.35 * self.miss + 0.76 * k["aim"] * rng.gauss(0, 1)  # its spread over time: `aim`
        part = 100 * s.hp / s.j.health
        s.stow()
        empty = not any(g.ammo or g.spare for g in s.guns if g.key != "pistol" and not g.w.melee)
        # for ammo it goes to a safe area only if it can pay for some. Else the pistol, which never runs out, must do
        self.broke = empty = empty and s.pack.money >= D.RESTOCK * min((g.w.spare_price for g in s.guns if g.w.spare_kg), default=math.inf)
        if s.cap == math.inf and (part < HURT or empty) and not (goal is not None and goal.press and math.hypot(goal.x - s.x, goal.y - s.y) < 2 * THERE):
            self.hides = True
        elif part >= WELL and not empty or s.cap < math.inf:
            self.hides = False
        if t >= self.look_at:
            self.look, self.look_at = self.look + rng.uniform(-2.0, 2.0), t + rng.uniform(0.8, 2.2)
        m = self.memory.seen.get(self.foe)
        self.blocked = m is not None and self._behind_cover(field.m, m["x"], m["y"])
        sure = m is not None and t - m["t"] < LAG
        d = math.hypot(m["x"] - s.x, m["y"] - s.y) if m is not None else 0.0
        self.want = self._gun(d if sure else 0.0)
        self.takes = part < 55 and not sure and s.pack.kits > 0 and not s.kitting
        if self.throws and t >= self.throws_till:
            self.throws = None
        built = self.foe is not None and self.foe < 0
        if not self.throws and m is not None and (s.grenades or s.smokes) and not s.rides and t - m["first"] >= k["react"] \
                and t - m["t"] < LOST_S and rng.random() < k["throws"] * (4 if self.blocked or not sure or self.hides or built else 1):
            self._throw(field, t, m, d, sure, built)
        self._mind(field, t)
        self.mends = self.straight = False
        if s.j.cloak:
            self._sneak(field, sure, d, goal)
        if s.j.builds:
            self._tinker(field, t, sure, goal)
        elif s.j.tool:
            self._nurse(field, sure)

    def _throw(self, field, t: float, m: dict, d: float, sure: bool, built: bool) -> None:
        """A grenade to where it sees somebody, or where he would be by now who went out of its sight, off a wall if that is the way there and it thinks of
        it: as a person who knows how they bounce. Never where it would hurt itself or its team. Smoke to cover its way out, over a turret, or to drive
        somebody out of where he hides."""
        s, k = self.s, min(t - m["t"] + 1.0, 1.6) if not built else 0.0  # a second under way
        x, y = m["x"] + m["vx"] * k, m["y"] + m["vy"] * k
        if not field.clear(m["x"], m["y"], x, y):
            x, y = m["x"], m["y"]
        smoke = s.smokes > 0 and (self.hides or s.grenades < 2 and built or not s.grenades or not sure and self.rng.random() < 0.35)
        if not smoke and (not s.grenades or self.hides or built and s.grenades < 2):  # one is kept for people
            return
        d = math.hypot(x - s.x, y - s.y)
        if smoke and self.hides and sure:  # between them
            if d < 5:
                return
            x, y, d = s.x + (x - s.x) / d * 4.3, s.y + (y - s.y) / d * 4.3, 4.3
        if d < 3.5 or d > D.LOB_REACH + 1 or field.searches <= 0:
            return
        field.searches -= 1
        safe = (D.SMOKE_R if smoke else D.GRENADE.blast[0]) + 0.5
        mates = [o for o in field.grid.near(x - 6, y - 6, x + 6, y + 6) if o.team in field.friends(s.team) and o is not s]
        to, best, most, corners = math.atan2(y - s.y, x - s.x), None, MISSES, not sure and self.rng.random() < self.skill["corners"]
        for side, far in ((0.0, min(d, D.LOB_REACH)), *((a, r) for a in CORNERS for r in (D.LOB_REACH, 6.5))):
            if side and (best or not corners):
                break
            u, v = lands(field.m, s.x, s.y, to + side, far)
            miss = math.hypot(u - x, v - y)
            if miss < most and math.hypot(u - s.x, v - s.y) > safe and field.clear(u, v, x, y) and not any(math.hypot(u - o.x, v - o.y) < safe for o in mates):
                best, most = (to + side, far), miss
        if best:
            self.throws, self.throws_till = (D.SMOKES if smoke else D.THROW, best[0] + 0.5 * self.miss, best[1]), t + THROW_S

    def _mind(self, field, t: float) -> None:
        """Grenades and heavy shots it sees near it, and smoke: it runs from them, and answers with its pulse what an enemy sends right at it, not each time, and
        never sooner than it could have taken it in."""
        s, was, self.minds, self.shies = self.s, self.minds, {}, None
        mates, react, r = field.friends(s.team), self.skill["react"], WATCHES
        for q in field.air.near(s.x - r, s.y - r, s.x + r, s.y + r):
            w, dx, dy = q.w, s.x - q.x, s.y - q.y
            if not (w.own or w.blast or w.damage * w.pellets >= HEAVY and w is not D.TURRET_ROCKET) or dx * dx + dy * dy > r * r or not field.sight.sees(s.x, s.y, q.x, q.y):
                continue
            first, does = self.minds[q.id] = was.get(q.id) or [t, None]
            d, harms = math.hypot(dx, dy), (w.blast[0] if w.blast else D.SMOKE_R if w.own else 0.0) + 0.5
            if t - first < react:
                continue
            if w.own and d < harms:
                self.shies = q.x, q.y
            vv = q.vx * q.vx + q.vy * q.vy
            k = max(0.0, (dx * q.vx + dy * q.vy) / vv) if vv else 0.0
            comes = math.hypot(dx - q.vx * k, dy - q.vy * k) < harms
            if does is None and q.team not in mates and w is not D.SMOKE and comes and s.pulses and d < D.PULSE_R + s.r:
                does = self.minds[q.id][1] = self.rng.random() < self.skill["pulse"]
                self.pulses = self.pulses or does
        for c in field.clouds:
            if c.age > react * D.TICK and c.holds(s.x, s.y) and not (self.goal is not None and self.goal.press):
                self.shies = c.x, c.y

    def _smoke_ahead(self, field, keys: int) -> bool:
        """Would it walk into smoke that will last? It waits outside then."""
        s, a = self.s, self.s.a + EIGHT.index(keys & WALK) * math.pi / 4 if keys & WALK in EIGHT else self.s.a
        x, y = s.x + math.cos(a) * 1.2, s.y + math.sin(a) * 1.2
        return any(c.age < D.SMOKE_STEPS - 1.5 * D.TICK and c.holds(x, y) and not c.holds(s.x, s.y) for c in field.clouds)

    def _nurse(self, field, sure: bool) -> None:
        """A medic looks after its team, whose places and health everybody in it is told. Under fire only who is badly hurt."""
        s, best, who = self.s, FETCH * FETCH, None
        mates = field.friends(s.team)
        for o in field.grid.near(s.x - FETCH, s.y - FETCH, s.x + FETCH, s.y + FETCH):
            if o is not s and o.alive and o.team in mates and o.hp < o.j.health * (BADLY if sure else NEEDS) and not field.m.is_haven(o.x, o.y):
                d = (o.x - s.x) ** 2 + (o.y - s.y) ** 2
                if d < best:
                    best, who = d, o
        near = who is not None and best < (D.HEAL_REACH - 0.3) ** 2 and field.clear(s.x, s.y, who.x, who.y)
        if near:
            self.mends = not s.tired
        if who is not None and not self.hides and s.cap == math.inf:  # to him, and with him as he moves
            self.goal = Goal(who.x, who.y, 1.8 if near else 0.9)
        elif who is None and not sure and s.hp < s.j.health * NEEDS:
            self.mends = not s.tired

    def _sneak(self, field, sure: bool, d: float, goal) -> None:
        """An infiltrator turns invisible near an enemy it has seen or near where it is going, stays so while its energy lasts, and goes for
        backs. Once it is seen it fights like the others."""
        s, self.back = self.s, None
        hit = s.hurt is not None and field.steps - s.hurt[0] < 2 * D.TICK
        near = d < SNEAKS if d else goal is not None and math.hypot(goal.x - s.x, goal.y - s.y) < SNEAKS_GOAL
        if s.tired or s.cap < math.inf:
            self.veils = False
        elif not self.veils:
            self.veils = s.energy > 70 and not hit and (near or self.hides)
        o = field.bodies.get(self.foe) if sure and not self.hides else None
        if o is None or o.rides or not s.pack.count("blade"):
            return
        if s.veiled and d < STALK:
            self.want = "blade"
            x, y = o.x - 0.9 * math.cos(o.a), o.y - 0.9 * math.sin(o.a)
            if field.clear(s.x, s.y, x, y) and field.clear(x, y, o.x, o.y):
                self.back = x, y
        elif d < 2.2:
            self.want = "blade"

    def _tinker(self, field, t: float, sure: bool, goal) -> None:
        """An engineer finishes and repairs what its team has built near by, and puts down what it carries where it was going to. Not with
        an enemy before its eyes."""
        s, works = self.s, field.works
        hit = s.hurt is not None and field.steps - s.hurt[0] < D.TICK
        if self.hides or sure and (hit or math.hypot(self.memory.seen[self.foe]["x"] - s.x, self.memory.seen[self.foe]["y"] - s.y) < KEEPS_ON):
            return
        best, job, mates = FETCH * FETCH, None, field.friends(s.team)
        for b in works.all.values():
            d = (b.x - s.x) ** 2 + (b.y - s.y) ** 2
            if b.team in mates and b.needs and d < best:
                best, job = d, b
        if job is not None:
            near = best < (D.BUILD_REACH - 0.2) ** 2 and field.clear(s.x, s.y, job.x, job.y)
            self.mends = near
            if s.cap == math.inf:
                self.goal = Goal(job.x, job.y, 1.9 if near else 1.2)
                self.straight = best < 36 and field.clear(s.x, s.y, job.x, job.y) and not self._behind_cover(field.m, job.x, job.y)
            return
        if goal is None or t < self.build_at or self.foe is not None or math.hypot(goal.x - s.x, goal.y - s.y) > BUILDS_FROM:
            return
        self.build_at = t + self.rng.uniform(1.5, 4)
        for key in ("turret-gun", "sensor", "turret-rocket", "barricade"):
            b = D.BUILDS[key]
            if s.pack.count(key) and len(works.mine(s, b.group)) < b.most:
                a = self.look if key != "barricade" else self.look + 0.8
                if b.cells > 1 and field.m.at(int(s.x + 2 * math.cos(a)), int(s.y + 2 * math.sin(a))) == SILL:
                    continue  # its own team walks through that door too
                if not works.place(s, key, s.x + 2 * math.cos(a), s.y + 2 * math.sin(a)):
                    self._tinker(field, t, sure, goal)  # and now it builds that, before it thinks of walking on
                    return

    def _gun(self, d: float) -> str:
        """The gun for somebody `d` m away; 0: nobody is there, so the one that wants loading, else the large one."""
        have = {g.key: g for g in self.s.guns if (self.s.ammo or self.s.spare if g is self.s.guns[self.s.hold] else g.ammo or g.spare)}
        rounds = self.s.ammo if self.s.guns[self.s.hold].key == "launcher" else have["launcher"].ammo if "launcher" in have else 0
        if not d:
            return "launcher" if "launcher" in have and not rounds else next(iter(have))
        if rounds and 4.5 < d < 13:
            return "launcher"
        if "shotgun" in have and d < (4.5 if self.s.w is D.WEAPONS["shotgun"] else 3.5):
            return "shotgun"
        rest = [k for k in have if k not in ("launcher", "shotgun", "blade")]
        return next((k for k in rest if k != "plasma" or d > 7), "pistol")

    def _see(self, field, t):
        s = self.s
        best, foe, mates, px, py = 1e9, None, field.friends(s.team), 0.0, 0.0
        for o in field.grid.near(s.x - D.VIEW_W, s.y - D.VIEW_H, s.x + D.VIEW_W, s.y + D.VIEW_H):
            dx, dy = o.x - s.x, o.y - s.y
            if o.team in mates:
                if o is not s and dx * dx + dy * dy < 2.0:
                    d = math.hypot(dx, dy) or 1.0
                    px, py = px - dx / d - 0.01 * (s.n - o.n), py - dy / d
                continue
            if abs(dx) > D.VIEW_W or abs(dy) > D.VIEW_H or not field.sight.sees(s.x, s.y, o.x, o.y):
                continue
            if field.hides(o, mates):  # what a page would be told of him, and that it notices only sometimes, and late
                far = math.hypot(dx, dy)
                if s.glints.get(o.n, 0) >= D.SHIMMER_STEPS + self.skill["react"] * D.TICK and self.rng.random() < NOTICES[D.glint(far)]:
                    n = SHIMMER + o.n
                    was = self.memory.seen.get(n)
                    self.memory.saw(n, t, round(o.x * 2) / 2, round(o.y * 2) / 2, 0.0, 0.0, first=was["first"] if was else t, safe=field.m.is_haven(o.x, o.y))
                    if far * far < best and not self.memory.seen[n]["safe"]:
                        best, foe = far * far, n
                continue
            was = self.memory.seen.get(o.n)
            dt = t - was["t"] if was else 9.0
            vx, vy = ((o.x - was["x"]) / dt, (o.y - was["y"]) / dt) if 0 < dt < 0.5 else (0.0, 0.0)
            self.memory.saw(o.n, t, o.x, o.y, vx, vy, first=was["first"] if dt < 1.0 else t, safe=field.m.is_haven(o.x, o.y))
            d = (dx * dx + dy * dy) * (0.5 if o.n == self.foe else 1.0)  # it stays on the one it fights
            if d < best and not self.memory.seen[o.n]["safe"]:
                best, foe = d, o.n
        for b in field.works.all.values():  # a turret it sees is an enemy like another; a barricade only when it is in the way
            if b.team in mates or b.b.cells > 1 and b is not self.stop or abs(b.x - s.x) > D.VIEW_W or abs(b.y - s.y) > D.VIEW_H \
                    or not field.sight.sees(s.x, s.y, b.x, b.y):
                continue
            was = self.memory.seen.get(b.n)
            self.memory.saw(b.n, t, b.x, b.y, 0.0, 0.0, first=was["first"] if was and t - was["t"] < 1.0 else t, safe=False)
            d = ((b.x - s.x) ** 2 + (b.y - s.y) ** 2) * (0.5 if b.n == self.foe else 1.0) * 1.7  # people first
            if d < best:
                best, foe = d, b.n
        self.push = px, py
        self.memory.prune(t)
        if foe is None:  # nobody: the one it saw last, until it stands where he was
            for n, m in self.memory.fresh(t):
                if field.sight.sees(s.x, s.y, m["x"], m["y"]) and abs(m["x"] - s.x) < D.VIEW_W and abs(m["y"] - s.y) < D.VIEW_H and t - m["t"] > 1:
                    self.memory.drop(n)
                elif foe is None and not m["safe"]:
                    foe = n
        self.foe = foe

    def _behind_cover(self, m, x, y) -> bool:
        """Is low cover in the way that a shot from here doesn't cross?"""
        s = self.s
        d = math.hypot(x - s.x, y - s.y)
        return any(m.at(int(s.x + (x - s.x) * i / d), int(s.y + (y - s.y) * i / d)) == LOW for i in range(2, int(d)))

    def _ready(self, t: float) -> bool:
        """Its finger: bursts and pauses. A slow gun would load through the pauses for nothing, so it waits that part longer after every shot."""
        return t >= self.next_shot if slow(self.s.w) else self.burst or self.s.w.aim > 0  # an aim must be held

    # ---------------------------------------------------------------- hands and feet, every step
    def steer(self, field, t: float) -> None:
        s, m = self.s, self.memory.seen.get(self.foe)
        s.dry = s.idle = 0
        far_off, close = min(FAR, s.w.reach * 0.75), min(CLOSE, s.w.reach * 0.5)
        if s.w.far:
            far_off, close = SNIPER_FAR, SNIPER_CLOSE
        if self.foe is not None and self.foe < 0 and s.w.reach > TURRET_FAR + 0.5:  # a turret: from where it can't shoot back
            far_off, close = s.w.reach - 0.5, TURRET_FAR
        goal = self._pad(field.m) if self.hides else self.goal
        dx, dy, far = self._way(field, goal)
        keys, want, sure = 0, None, False
        if m is not None:
            k = t - m["t"]
            sure = k < LAG
            k = min(k, 0.6)
            x, y = m["x"] + m["vx"] * k, m["y"] + m["vy"] * k
            d = math.hypot(x - s.x, y - s.y)
            want = lead(s.x, s.y, x, y, m["vx"], m["vy"], s.w.speed) + self.miss
            if sure:
                going = goal is not None and far > goal.slack and (far > THERE and d > close or goal.press and self.side & D.LEFT)
                if self.back is not None:  # to his back, and no blow before it is there
                    far = math.hypot(self.back[0] - s.x, self.back[1] - s.y)
                    keys = keys_toward(self.back[0] - s.x, self.back[1] - s.y, s.a, self.walks) if far > 0.25 else 0
                    if keys == D.FWD and d > 2.2 and s.energy > 25 and (x - s.x) * m["vx"] + (y - s.y) * m["vy"] > 0.5 * d:
                        keys |= D.SPRINT  # he walks away from it
                elif self.hides or going:
                    keys = keys_toward(dx, dy, s.a, self.walks)
                else:
                    still = self.foe < 0 and d > close - 1.5 and field.clear(s.x, s.y, x, y)  # out of a turret's reach, or nearly: no need to dodge
                    keys = (0 if still else self.side) | (D.BACK if d < close else D.FWD if d > far_off or self.blocked else 0)
                if t - m["first"] >= self.skill["react"] and self._ready(t) and not self.blocked and not self.hides \
                        and d <= D.reach(s.w, math.sin(want)) + (0.3 if s.w.melee else 0) and abs(off(s.a, want)) < (0.5 if s.w.melee else 0.12) \
                        and (self.back is None or s.w.melee and far < 0.6):
                    keys |= D.FIRE
                    if slow(s.w) and s.ammo > 0 and s.cool <= 0 and s.up <= 0:
                        on, pause = sum(self.skill["on"]), sum(self.skill["off"])
                        self.next_shot = t + (on + pause) / on / s.w.rate
        elif s.hurt and field.steps - s.hurt[0] < 30 and field.steps - s.hurt[0] > self.skill["react"] * D.TICK:
            want = s.hurt[1]  # hit from somewhere: it turns to look
        if not sure:
            if far > (goal.slack if goal is not None else 0) + 0.2:
                if want is None or self.hides:
                    want = math.atan2(dy, dx)
                keys = keys_toward(dx, dy, s.a, self.walks)
                self.runs = s.energy > (15 if self.runs else 60) and far > 6
                if self.runs and keys == D.FWD:
                    keys |= D.SPRINT
            elif want is None:
                want = self.look
                if self.push != (0.0, 0.0):
                    keys = keys_toward(*self.push, s.a, self.walks)
            if s.ammo < s.w.magazine * 0.6 and m is None:
                keys |= D.RELOAD
            if self.takes:
                keys |= D.KIT
        if self.throws:
            key, want, reach = self.throws
            keys &= ~(D.FIRE | D.SPRINT)
            if abs(off(s.a, want)) < 0.1 and s.up <= 0 and s.thrown <= 0:
                s.reach, self.throws = reach, None
                keys |= key
        if self.pulses:
            self.pulses = False
            keys |= D.PULSE
        if self.mends:
            keys = keys & ~(D.FIRE | D.SPRINT) | D.HEAL
        if self.veils:
            keys |= D.CLOAK
        if s.guns[s.hold].key != self.want and t >= self.swap_at and len(s.guns) > 1 and s.reload <= 0:
            self.swap_at = t + SWAP_S
            keys |= D.SWAP
        if field.m.cars:
            flees = self._flees(field)
            if flees:
                keys = keys & ~WALK & ~D.SPRINT | keys_toward(*flees, s.a)
        if self.shies:
            keys = keys & ~WALK & ~D.SPRINT | keys_toward(s.x - self.shies[0], s.y - self.shies[1], s.a, self.walks)
        elif field.clouds and keys & WALK and not (goal is not None and goal.press) and not self.hides and self._smoke_ahead(field, keys):
            keys &= ~WALK & ~D.SPRINT
        by = self.skill["turn"] * D.DT
        go = keys & WALK
        if go != self.walks:  # fingers, not a machine: a direction is held a moment, or everybody else sees it tremble
            if self.held < HOLD:
                keys = keys & ~WALK & ~D.SPRINT | self.walks
            else:
                self.walks, self.held = go, 0
        self.held += 1
        s.a = math.remainder(s.a + max(-by, min(by, off(s.a, want if want is not None else s.a))), math.tau)
        s.keys = keys

    def _way(self, field, goal) -> tuple:
        """The direction to walk in now, and how far off the goal is."""
        s, m = self.s, field.m
        if goal is None:
            return 0.0, 0.0, 0.0
        far = math.hypot(goal.x - s.x, goal.y - s.y)
        if far < 1.2 or self.straight:
            return goal.x - s.x, goal.y - s.y, far
        cell = (int(goal.x), int(goal.y)) if goal.slack < 1 else m.spot(goal.x, goal.y)
        self.table = m.ask(cell) or self.table  # until the new way is worked out, on along the old one
        if self.table is None:
            return 0.0, 0.0, far
        x, y = m.toward(cell, s.x, s.y, self.table)
        if field.works.at:
            x, y = self._past(field, cell, x, y)
        px, py = self.push
        if m.cars:
            x, y = self._round_cars(field, x, y)
        return x - s.x + 0.4 * px, y - s.y + 0.4 * py, far

    def _round_cars(self, field, x: float, y: float) -> tuple:
        """A vehicle before it that it can see: it walks by the corner that is the shorter way. It never builds or rides one itself."""
        s = self.s
        d = math.hypot(x - s.x, y - s.y) or 1.0
        dx, dy = (x - s.x) / d, (y - s.y) / d
        for c in field.m.cars:
            if (c.x - s.x) ** 2 + (c.y - s.y) ** 2 > 36 or not any(gap(c, s.x + dx * k, s.y + dy * k) < s.r + 0.1 for k in (0.3, 0.8, 1.4)):
                continue
            if not field.sight.sees(s.x, s.y, c.x, c.y):
                continue
            u, v = beside(c, s.x, s.y)
            ca, sa, l, w = math.cos(c.a), math.sin(c.a), c.hl + s.r + 0.25, c.hw + s.r + 0.25
            best, to = 1e9, None
            for cu, cv in ((l, w), (l, -w), (-l, w), (-l, -w)):
                px, py = c.x + cu * ca - cv * sa, c.y + cu * sa + cv * ca
                near = math.hypot(cu - u, cv - v)
                across = abs(u) < c.hl and cv * v < 0 or abs(v) < c.hw and cu * u < 0  # through the vehicle
                if near < 0.35 or across or field.m.at(int(px), int(py)) not in (OPEN, SILL):
                    continue
                way = near + math.hypot(s.x + dx * 6 - px, s.y + dy * 6 - py)
                if way < best:
                    best, to = way, (px, py)
            if to:
                return to
        return x, y

    def _flees(self, field) -> tuple | None:
        """Which way to jump from a vehicle that comes at it and that it sees, as a person would. None: no need."""
        s = self.s
        for c in field.m.cars:
            dx, dy, v = s.x - c.x, s.y - c.y, math.hypot(c.vx, c.vy)
            if v < D.BUMP_V or c.team in field.friends(s.team) or abs(dx) > D.VIEW_W or abs(dy) > D.VIEW_H:
                continue
            ahead, side = (dx * c.vx + dy * c.vy) / v, (dy * c.vx - dx * c.vy) / v
            if 0 < ahead < 1.2 * v + c.hl and abs(side) < c.hw + s.r + 0.3 and field.sight.sees(s.x, s.y, c.x, c.y):
                k = 1 if side >= 0 else -1
                return -c.vy / v * k, c.vx / v * k
        return None

    def _past(self, field, cell, x: float, y: float) -> tuple:
        """Its ways are worked out on the bare map. Where something built that it can see stands on the next few metres, it looks for a way
        round near by; an enemy's with no way round it shoots down (`stop`)."""
        s, m, at, table = self.s, field.m, field.works.at, self.table
        here, n = (int(s.x), int(s.y)), m.size
        if field.steps - self.round_at < THINK_EVERY:  # it looks around as often as it decides
            if not self.round:
                return x, y
            while len(self.round) > 1 and here == self.round[0]:
                self.round.pop(0)
            return self.round[0][0] + 0.5, self.round[0][1] + 0.5
        if field.searches <= 0:  # the other bots have looked around in this step: it walks on as it was
            return (self.round[0][0] + 0.5, self.round[0][1] + 0.5) if self.round else (x, y)
        self.round_at = field.steps
        px, py, what = x, y, None
        for _ in range(5):
            what = at.get((int(px), int(py)))
            if what is not None or (int(px), int(py)) == cell:
                break
            px, py = m.toward(cell, px, py, table)
        if what is None or not field.sight.sees(s.x, s.y, what.x, what.y):
            self.stop, self.round = None, []
            return x, y
        field.searches -= 1
        # every free cell near by, by the steps to it: on to the one from where it is shortest in all
        left = table[here[1] * n + here[0]]
        back, steps, line, to, best = {here: None}, {here: 0}, [here], None, 1 << 30
        for c in line:
            if to is not None and steps[c] > steps[to] + 4:
                break  # no better one will come
            k = table[c[1] * n + c[0]]
            if 0 <= k < left and steps[c] + k < best:
                to, best = c, steps[c] + k
            for o in ((c[0] + 1, c[1]), (c[0] - 1, c[1]), (c[0], c[1] + 1), (c[0], c[1] - 1)):
                if o not in back and abs(o[0] - here[0]) <= AROUND and abs(o[1] - here[1]) <= AROUND and m.at(*o) in (OPEN, SILL):
                    back[o], steps[o] = c, steps[c] + 1
                    line.append(o)
        if to is None:
            self.stop, self.round = what if what.team not in field.friends(s.team) else None, []
            return x, y
        self.stop, way = None, []
        while to != here:
            way.append(to)
            to = back[to]
        self.round = way[::-1]
        return self.round[0][0] + 0.5, self.round[0][1] + 0.5

    def _pad(self, m):
        """The nearest safe area."""
        x, y, w, h = min(m.safe, key=lambda p: (p[0] + p[2] / 2 - self.s.x) ** 2 + (p[1] + p[3] / 2 - self.s.y) ** 2)
        return Goal(x + w // 2, y + h // 2, 3.0)
