"""Nexin Siege: the bots. A bot is a player of its own, never a stand-in for a person: it holds the same keys through the same rules and
knows only what its own screen would show (19.5 x 10 m, nothing behind walls), what it remembers of that, and what everybody is told
(tech C1, V8). It is no better than a hand on a mouse: it needs time to react, misses, turns at a hand's speed and fires in bursts
(siege_data.BOT_SKILL)."""
import math
from dataclasses import dataclass

from . import siege_data as D
from .base import Sightings
from .siege_map import LOW

THINK_EVERY = 6  # steps between two decisions: 5 a second
DECISIONS_A_STEP = 4  # at most (tech C2); the others decide a step later
FORGET_S = 4.0  # an enemy out of sight is no longer looked for
CLOSE, FAR = 3.5, 7.0  # m: it backs off from nearer and goes on from further
THERE = 12.0  # m from where it is going: until then it shoots on the move and doesn't stay for a fight
HURT, WELL = 35, 90  # health at which it leaves for a safe area, and comes back; but not when what it came for is near
LAG = 0.35  # s an enemy just gone is still shot at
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


class Brain:
    def __init__(self, s, rng, skill: dict | None = None):
        self.s, self.rng, self.skill = s, rng, skill or D.BOT_SKILL["normal"]
        self.memory = Sightings(FORGET_S)
        self.foe = None  # who it fights or looks for
        self.goal = None
        self.side, self.turn_at = D.LEFT, 0.0
        self.burst, self.burst_until = True, 0.0
        self.miss = 0.0  # radians its aim is off now
        self.look, self.look_at = s.a, 0.0  # which way it watches while it waits
        self.hides = self.runs = self.blocked = False
        self.table = None  # the way it follows (siege_map.py ask)
        self.walks = self.held = 0  # the direction keys it holds, and for how many steps
        self.push = (0.0, 0.0)  # away from team-mates it would stand in
        self.due = s.n % THINK_EVERY  # the step of its next decision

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
        if s.cap == math.inf and s.hp < HURT and not (goal is not None and goal.press and math.hypot(goal.x - s.x, goal.y - s.y) < 2 * THERE):
            self.hides = True
        elif s.hp >= WELL or s.cap < math.inf:
            self.hides = False
        if t >= self.look_at:
            self.look, self.look_at = self.look + rng.uniform(-2.0, 2.0), t + rng.uniform(0.8, 2.2)
        m = self.memory.seen.get(self.foe)
        self.blocked = m is not None and self._behind_cover(field.m, m["x"], m["y"])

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
            was = self.memory.seen.get(o.n)
            dt = t - was["t"] if was else 9.0
            vx, vy = ((o.x - was["x"]) / dt, (o.y - was["y"]) / dt) if 0 < dt < 0.5 else (0.0, 0.0)
            self.memory.saw(o.n, t, o.x, o.y, vx, vy, first=was["first"] if dt < 1.0 else t, safe=field.m.is_haven(o.x, o.y))
            d = (dx * dx + dy * dy) * (0.5 if o.n == self.foe else 1.0)  # it stays on the one it fights
            if d < best and not self.memory.seen[o.n]["safe"]:
                best, foe = d, o.n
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

    # ---------------------------------------------------------------- hands and feet, every step
    def steer(self, field, t: float) -> None:
        s, m = self.s, self.memory.seen.get(self.foe)
        s.dry = 0
        goal = self._pad(field.m) if self.hides else self.goal
        dx, dy, far = self._way(field.m, goal)
        keys, want, sure = 0, None, False
        if m is not None:
            k = t - m["t"]
            sure = k < LAG
            k = min(k, 0.6)
            x, y = m["x"] + m["vx"] * k, m["y"] + m["vy"] * k
            d = math.hypot(x - s.x, y - s.y)
            want = lead(s.x, s.y, x, y, m["vx"], m["vy"], s.w.speed) + self.miss
            if sure:
                going = goal is not None and far > goal.slack and (far > THERE and d > CLOSE or goal.press and self.side & D.LEFT)
                if self.hides or going:
                    keys = keys_toward(dx, dy, s.a, self.walks)
                else:
                    keys = self.side | (D.BACK if d < CLOSE else D.FWD if d > FAR or self.blocked else 0)
                if t - m["first"] >= self.skill["react"] and self.burst and not self.blocked and not self.hides \
                        and d <= D.reach(s.w, math.sin(want)) and abs(off(s.a, want)) < 0.12:
                    keys |= D.FIRE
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

    def _way(self, m, goal) -> tuple:
        """The direction to walk in now, and how far off the goal is."""
        s = self.s
        if goal is None:
            return 0.0, 0.0, 0.0
        far = math.hypot(goal.x - s.x, goal.y - s.y)
        if far < 1.2:
            return goal.x - s.x, goal.y - s.y, far
        cell = (int(goal.x), int(goal.y)) if goal.slack < 1 else m.spot(goal.x, goal.y)
        self.table = m.ask(cell) or self.table  # until the new way is worked out, on along the old one
        if self.table is None:
            return 0.0, 0.0, far
        x, y = m.toward(cell, s.x, s.y, self.table)
        px, py = self.push
        return x - s.x + 0.4 * px, y - s.y + 0.4 * py, far

    def _pad(self, m):
        """The nearest safe area."""
        x, y, w, h = min(m.safe, key=lambda p: (p[0] + p[2] / 2 - self.s.x) ** 2 + (p[1] + p[3] / 2 - self.s.y) ** 2)
        return Goal(x + w // 2, y + h // 2, 3.0)
