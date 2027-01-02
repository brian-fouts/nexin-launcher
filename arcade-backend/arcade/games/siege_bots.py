"""Nexin Siege: the bots' brain, as far as the load test needs one (plan step 2; real play comes in step 3). A bot is a player of its own:
it holds the same keys through the same rules and knows only what its own screen would show (19.5 x 10 m, nothing behind walls) and
what it remembers of that (tech C1, V8)."""
import math

from . import siege_data as D
from .base import Sightings

THINK_EVERY = 6  # steps between two decisions: 5 a second
DECISIONS_A_STEP = 4  # at most (tech C2); the others decide a step later


def keys_toward(dx: float, dy: float, a: float) -> int:
    """The movement keys that take a soldier facing `a` nearest to this direction."""
    k = round((math.atan2(dy, dx) - a) / (math.pi / 4)) % 8
    return (D.FWD, D.FWD | D.RIGHT, D.RIGHT, D.BACK | D.RIGHT, D.BACK, D.BACK | D.LEFT, D.LEFT, D.FWD | D.LEFT)[k]


def lead(x, y, tx, ty, vx, vy, speed) -> float:
    """Which way to shoot to meet something that keeps moving like this."""
    t = math.hypot(tx - x, ty - y) / speed
    return math.atan2(ty + vy * t - y, tx + vx * t - x)


class Brain:
    def __init__(self, s, rng):
        self.s, self.rng = s, rng
        self.memory = Sightings()
        self.foe = None
        self.way = None  # the cell it goes to
        self.side, self.turn_at = D.LEFT, 0.0
        self.due = s.n % THINK_EVERY  # the step of its next decision

    def think(self, field, t: float, goal) -> None:
        """Who is there, and where to go."""
        s = self.s
        best, foe, mates = 1e9, None, field.friends(s.team)
        for o in field.grid.near(s.x - D.VIEW_W, s.y - D.VIEW_H, s.x + D.VIEW_W, s.y + D.VIEW_H):
            if o.team in mates or abs(o.x - s.x) > D.VIEW_W or abs(o.y - s.y) > D.VIEW_H or not field.sight.sees(s.x, s.y, o.x, o.y):
                continue
            was = self.memory.seen.get(o.n)
            dt = t - was["t"] if was else 0.0
            vx, vy = ((o.x - was["x"]) / dt, (o.y - was["y"]) / dt) if 0 < dt < 0.5 else (0.0, 0.0)
            self.memory.saw(o.n, t, o.x, o.y, vx, vy)
            d = (o.x - s.x) ** 2 + (o.y - s.y) ** 2
            if d < best:
                best, foe = d, o.n
        self.memory.prune(t)
        self.foe = foe
        if t >= self.turn_at:
            self.side ^= D.LEFT | D.RIGHT
            self.turn_at = t + self.rng.uniform(0.3, 1.1)
        self.way = goal

    def steer(self, field, t: float) -> None:
        """Between two decisions: aim and walk."""
        s = self.s
        m = self.memory.seen.get(self.foe) if self.foe is not None else None
        if m is not None:
            k = t - m["t"]
            a = lead(s.x, s.y, m["x"] + m["vx"] * k, m["y"] + m["vy"] * k, m["vx"], m["vy"], s.w.speed)
            d = math.hypot(m["x"] - s.x, m["y"] - s.y)
            keys = self.side | (D.FWD if d > 9 else D.BACK if d < 5 else 0)
            if d <= D.reach(s.w, math.sin(a)):
                keys |= D.FIRE
        elif self.way:
            x, y = field.m.toward(self.way, s.x, s.y)
            a = math.atan2(y - s.y, x - s.x)
            keys = D.FWD if math.hypot(x - s.x, y - s.y) > 0.3 else 0
        else:
            a, keys = s.a, 0
        s.keys, s.a, s.dry = keys, a, 0
