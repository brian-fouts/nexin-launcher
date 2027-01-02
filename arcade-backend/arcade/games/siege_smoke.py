"""Nexin Siege: a smoke grenade's cloud: where it is, what it hides, and whom it hurts is asked here (siege_field.py does the hurting). The page
works out the same (arcade-frontend/src/games/siegeSmoke.ts; the fixture keeps them alike).

Nobody sees through more than SMOKE_SEES m of it, be he in it or not, whoever asks: people, bots, turrets, sensors, a scope."""
import math

from . import siege_data as D
from .siege_map import WALL

WAYS = 64  # the cloud's outline, as a blast's: so many directions, each as far as the first wall
STEP = 0.1  # m from one look along a way to the next
TURN = WAYS / math.tau
LOOK = 0.5  # m between two places asked for on a line of sight


class Cloud:
    def __init__(self, id_: int, x: float, y: float, m, by=None, n: int = -1):
        self.id, self.x, self.y, self.by, self.n = id_, x, y, by, n  # `n`: the input it was thrown on, for the page of who threw it
        self.age = 0  # steps
        self.cut = False  # it makes room for another: it drifts apart early
        self.ways = [_open(m, x, y, math.cos(i / WAYS * math.tau), math.sin(i / WAYS * math.tau)) for i in range(WAYS)]
        self.walled = min(self.ways) < D.SMOKE_R
        self.near = [min(d, self.ways[(i + 1) % WAYS]) ** 2 for i, d in enumerate(self.ways)]  # how far it holds for sure between two ways, squared
        self.sure = min(self.near)  # and whichever way
        self.r = self.size()

    def size(self) -> float:
        """Its radius now: it grows evenly."""
        return D.SMOKE_R * min(1.0, self.age / D.SMOKE_GROWS)

    def make_room(self) -> None:
        self.cut, self.age = True, max(self.age, D.SMOKE_STEPS - D.SMOKE_GOES)
        self.r = self.size()

    def holds(self, x: float, y: float) -> bool:
        """Is this place in the smoke? It gets round no wall."""
        dx, dy = x - self.x, y - self.y
        d = dx * dx + dy * dy
        if d > self.r * self.r:
            return False
        if not self.walled or d <= self.sure or d < 1e-6:
            return True
        return d <= self.near[math.floor(math.atan2(dy, dx) * TURN) % WAYS]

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
    """Is there too much smoke between these two places? Two clouds on the same line count as both.
    The same answer as adding up `between`, but asked hundreds of times for every update: what can't be enough is never looked at closely, and it stops
    as soon as it knows."""
    dx, dy = tx - x, ty - y
    ll = dx * dx + dy * dy
    most = D.SMOKE_SEES
    if ll <= most * most:
        return False
    m, could, parts = math.sqrt(ll), 0.0, None
    for c in clouds:  # how much there is at most: as if no wall cut a cloud
        fx, fy, rr = c.x - x, c.y - y, c.r * c.r
        across = fx * dy - fy * dx
        out = rr - across * across / ll
        if out <= 0:
            continue
        t, half = (fx * dx + fy * dy) / ll, math.sqrt(out) / m
        a, b = t - half if t > half else 0.0, t + half if t + half < 1 else 1.0
        if b > a:
            could += (b - a) * m
            if parts is None:
                parts = [(c, a, b)]
            else:
                parts.append((c, a, b))
    if could <= most:
        return False
    for c, a, b in parts:
        if not c.walled:
            most -= (b - a) * m
            if most < 0:
                return True
    for c, a, b in parts:
        if not c.walled:
            continue
        long = (b - a) * m
        n = math.ceil(long / LOOK) or 1
        piece, sure, near = long / n, c.sure, c.near
        across = (c.x - x) * dy - (c.y - y) * dx
        core = sure - across * across / ll
        if core > 0:  # through its middle, which no wall cuts: of the places asked for there, one less than fit are held for sure
            t, half = ((c.x - x) * dx + (c.y - y) * dy) / ll, math.sqrt(core) / m
            if min(b, t + half) - max(a, t - half) > (most + piece) / m:
                return True
        u, v, ux, uy = x + dx * a - c.x, y + dy * a - c.y, dx * (b - a) / n, dy * (b - a) / n
        u, v = u + ux / 2, v + uy / 2
        for _ in range(n):
            d = u * u + v * v
            if d <= sure or d <= near[math.floor(math.atan2(v, u) * TURN) % WAYS]:
                most -= piece
                if most < 0:
                    return True
            u += ux
            v += uy
    return False
