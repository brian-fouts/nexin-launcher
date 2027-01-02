"""Nexin Siege: a smoke grenade's cloud: where it is, what it hides, and whom it hurts is asked here (siege_field.py does the hurting). The page
works out the same (arcade-frontend/src/games/siegeSmoke.ts; the fixture keeps them alike).

Nobody sees through more than SMOKE_SEES m of it, be he in it or not, whoever asks: people, bots, turrets, sensors, a scope."""
import math

from . import siege_data as D
from .siege_map import WALL

WAYS = 64  # the cloud's outline, as a blast's: so many directions, each as far as the first wall
STEP = 0.1  # m from one look along a way to the next
LOOK = 0.25  # m between two places asked for on a line of sight


class Cloud:
    def __init__(self, id_: int, x: float, y: float, m, by=None, n: int = -1):
        self.id, self.x, self.y, self.by, self.n = id_, x, y, by, n  # `n`: the input it was thrown on, for the page of who threw it
        self.age = 0  # steps
        self.ways = [_open(m, x, y, math.cos(i / WAYS * math.tau), math.sin(i / WAYS * math.tau)) for i in range(WAYS)]
        self.walled = min(self.ways) < D.SMOKE_R
        self.r = self.size()

    def size(self) -> float:
        """Its radius now: it grows evenly."""
        return D.SMOKE_R * min(1.0, self.age / D.SMOKE_GROWS)

    def holds(self, x: float, y: float) -> bool:
        """Is this place in the smoke? It gets round no wall."""
        dx, dy = x - self.x, y - self.y
        d = dx * dx + dy * dy
        if d > self.r * self.r:
            return False
        if not self.walled or d < 1e-6:
            return True
        i = math.floor(math.atan2(dy, dx) / math.tau * WAYS) % WAYS
        return d <= min(self.ways[i], self.ways[(i + 1) % WAYS]) ** 2

    def between(self, x: float, y: float, tx: float, ty: float) -> float:
        """m of smoke on the line from here to there."""
        dx, dy, fx, fy = tx - x, ty - y, self.x - x, self.y - y
        ll = dx * dx + dy * dy
        if not ll:
            return 0.0
        t = (fx * dx + fy * dy) / ll  # the nearest to its middle
        ex, ey = fx - dx * t, fy - dy * t
        out = self.r * self.r - ex * ex - ey * ey
        if out <= 0:
            return 0.0
        half = math.sqrt(out / ll)
        a, b = max(0.0, t - half), min(1.0, t + half)
        if b <= a:
            return 0.0
        long = (b - a) * math.sqrt(ll)
        if not self.walled:
            return long
        n = max(1, math.ceil(long / LOOK))
        return long * sum(self.holds(x + dx * (a + (b - a) * (i + 0.5) / n), y + dy * (a + (b - a) * (i + 0.5) / n)) for i in range(n)) / n


def _open(m, x: float, y: float, dx: float, dy: float) -> float:
    """m to the first wall this way, at most SMOKE_R."""
    k = 1
    while k * STEP < D.SMOKE_R:
        if m.at(math.floor(x + dx * k * STEP), math.floor(y + dy * k * STEP)) == WALL:
            return k * STEP
        k += 1
    return D.SMOKE_R


def hidden(clouds, x: float, y: float, tx: float, ty: float) -> bool:
    """Is there too much smoke between these two places? Two clouds on the same line count as both."""
    dx, dy = tx - x, ty - y
    return dx * dx + dy * dy > D.SMOKE_SEES * D.SMOKE_SEES and sum(c.between(x, y, tx, ty) for c in clouds) > D.SMOKE_SEES
