"""Nexin Siege: where the dropship's pit puts somebody down (docs/arcade/nexin-siege.md "Rules: the dropship", tech D5). About 150 places of open
ground round the middle of the map. Out go those near an enemy, an enemy turret or a flag, and what an enemy could see right now; of the rest one
at random, sooner near the middle and near his team. The same for people and bots, and the page never hears why it was this one.

Which places are far enough from somebody is looked up by the 4 m square he stands in, as a bit for each place, worked out once a map."""
import math
import random

from . import siege_data as D
from .siege_map import OPEN
from .siege_move import gap
from .siege_sight import FH, FW, SPAN

RINGS = sorted({*D.LAND_FOES, D.LAND_TURRET, D.LAND_FLAG, D.LAND_TEAM})
TRIES = 12  # places drawn and looked at before the distance to enemies shrinks


class Landings:
    def __init__(self, m):
        n = m.size
        self.m, self.mid = m, n / 2
        self.near, self.far = D.LAND_M if n > 160 else (0.2 * n, 0.48 * n)
        ground = m.floor.reached
        spots = [(x + 0.5, y + 0.5) for y in range(1, n - 1) for x in range(1, n - 1) if ground[y * n + x] and not m.base_at(x, y)
                 and self.near <= math.hypot(x + 0.5 - self.mid, y + 0.5 - self.mid) <= self.far
                 and all(m.at(i, j) == OPEN and not m.floor_at(i, j) for j in range(y - 1, y + 2) for i in range(x - 1, x + 2))]
        random.Random(1).shuffle(spots)  # any order will do, but the same everywhere
        self.spots, wide = [], 8.0
        while len(self.spots) < D.LANDS and wide > 1:  # as far from each other as so many fit
            self.spots, wide = [], wide - 0.5
            for x, y in spots:
                if all((x - u) ** 2 + (y - v) ** 2 >= wide * wide for u, v in self.spots):
                    self.spots.append((x, y))
        self.spots = self.spots[:D.LANDS]
        self.all = (1 << len(self.spots)) - 1
        self.likes = [2 - (math.hypot(x - self.mid, y - self.mid) - self.near) / (self.far - self.near) for x, y in self.spots]
        squares = range((n + 3) >> 2)  # all at once as the map is read: worked out in a match, a choice would take ten times as long
        self._beyond: dict = {(i, j): self._rings(i * 4, j * 4) for j in squares for i in squares}

    def beyond(self, x: float, y: float, r: float) -> int:
        """The places at least `r` m from wherever one can stand in the 4 m square around here."""
        return self._beyond[int(x) >> 2, int(y) >> 2][r]

    def _rings(self, x0: int, y0: int) -> dict:
        out = dict.fromkeys(RINGS, 0)
        for i, (u, v) in enumerate(self.spots):
            a = x0 - u if u < x0 else u - x0 - 4 if u > x0 + 4 else 0
            b = y0 - v if v < y0 else v - y0 - 4 if v > y0 + 4 else 0
            d, bit = math.sqrt(a * a + b * b), 1 << i
            for r in RINGS:
                if d < r:
                    break
                out[r] |= bit
        return out

    # ---------------------------------------------------------------- one choice
    def pick(self, f, s, flags, falling, rng) -> tuple:
        """A place on this battlefield for soldier `s`. `flags`: where they are; `falling`: (team, x, y) of those who are on their way down."""
        mates = f.friends(s.team)
        foes = [(o.x, o.y) for o in f.bodies.values() if o.alive and o.team not in mates] + [(x, y) for t, x, y in falling if t not in mates]
        ours = [(o.x, o.y) for o in f.bodies.values() if o.alive and o.team in mates and o is not s]
        flagless = self.all
        for b in f.works.all.values():
            if b.b.gun is not None and b.team not in mates:
                flagless &= self.beyond(b.x, b.y, D.LAND_TURRET)
        quiet = flagless
        for x, y in flags:
            quiet &= self.beyond(x, y, D.LAND_FLAG)
        by_team = self.all
        for x, y in ours:
            by_team &= self.beyond(x, y, D.LAND_TEAM)  # those far from all of them
        squares = {(int(x) >> 2, int(y) >> 2): (x, y) for x, y in foes}.values()
        for left in dict.fromkeys((quiet, flagless, self.all)):  # with many flags on a small map no place is far from all of them
            for r in D.LAND_FOES:
                rest = left
                for x, y in squares:
                    rest &= self.beyond(x, y, r)
                if rest and (r == D.LAND_FOES[-1] or rest.bit_count() >= D.LAND_FEW):
                    at = self._draw(f, mates, rest, by_team, rng)
                    if at is not None:
                        return at
        # nowhere: as far from every enemy as it gets, and out of their sight if that can be had
        far = sorted(((min((math.dist(p, q) for q in foes), default=0.0), p) for p in self.spots), reverse=True)
        return next((p for _, p in far if self.fits(f, mates, *p)), far[0][1])

    def _draw(self, f, mates, rest: int, lonely: int, rng):
        """One of these places, or None if all that were looked at won't do."""
        on = [i for i in range(len(self.spots)) if rest >> i & 1]
        weights = [self.likes[i] * (1 if lonely >> i & 1 else 3) for i in on]
        for _ in range(min(TRIES, len(on))):
            k = rng.choices(range(len(on)), weights)[0]
            if self.fits(f, mates, *self.spots[on[k]]):
                return self.spots[on[k]]
            weights[k] = 0
            if not any(weights):
                break
        return None

    def beside(self, f, s, x: float, y: float, falling, rng):
        """A place within LAND_BESIDE m of where a team-mate came down, if that is still quiet; else None."""
        mates, n, ground = f.friends(s.team), self.m.size, f.m.floor.reached
        foes = [(o.x, o.y) for o in f.bodies.values() if o.alive and o.team not in mates] + [(u, v) for t, u, v in falling if t not in mates]
        r = math.ceil(D.LAND_BESIDE)
        cells = [(i + 0.5, j + 0.5) for j in range(int(y) - r, int(y) + r + 1) for i in range(int(x) - r, int(x) + r + 1)
                 if 0 < i < n - 1 and 0 < j < n - 1 and ground[j * n + i] and math.hypot(i + 0.5 - x, j + 0.5 - y) <= D.LAND_BESIDE]
        rng.shuffle(cells)
        taken = [(u, v) for _, u, v in falling]
        for p in cells[:2 * TRIES]:
            if all(math.dist(p, q) >= D.LAND_FOES[-1] for q in foes) and all(math.dist(p, q) >= 1.0 for q in taken) \
                    and f.clear(x, y, *p) and self.fits(f, mates, *p):
                return p
        return None

    def fits(self, f, mates, x: float, y: float) -> bool:
        """Is there room here, and no enemy or turret that sees the place as it looks now?"""
        m = f.m
        if any(m.at(i, j) != OPEN for j in range(int(y) - 1, int(y) + 2) for i in range(int(x) - 1, int(x) + 2)) or any(gap(c, x, y) < 1.5 for c in f.cars.all):
            return False
        for b in f.works.all.values():
            if b.b.gun is not None and b.team not in mates and math.hypot(b.x - x, b.y - y) <= b.b.gun.reach + 1 and f.clear(b.x, b.y, x, y):
                return False
        for o in f.bodies.values():
            if not o.alive:
                continue
            if abs(o.x - x) < 1 and abs(o.y - y) < 1 or o.team not in mates and sees(f, o, x, y):
                return False
        return True


def sees(f, o, x: float, y: float) -> bool:
    """Is this place in what somebody's page shows him now, through his scope too?"""
    ox, oy = getattr(o, "ox", 0.0), getattr(o, "oy", 0.0)
    w, h = getattr(o, "half_w", D.VIEW_W) + D.VIEW_MARGIN, getattr(o, "half_h", D.VIEW_H) + D.VIEW_MARGIN
    if abs(x - o.x - ox) > w or abs(y - o.y - oy) > h:
        return False
    cx, cy, tx, ty = int(o.x), int(o.y), int(x), int(y)
    if ox or oy or getattr(o, "scope", 0):
        return bool(f.sight.far(cx, cy)[ty * f.sight.n + tx])
    return abs(tx - cx) <= FW and abs(ty - cy) <= FH and f.sight.field(cx, cy, False)[(ty - cy + FH) * SPAN + tx - cx + FW] == 1
