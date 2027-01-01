"""Nexin Tanks: what a bot mayor builds next, and where the city's turrets, walls, mines and DFGs belong
(docs/arcade/nexin-tanks.md "How bot mayors design a city"). A city a bot started follows its drawn plan (tanks_plans.py). One that
people have built in is taken as it stands: new things go beside what is there, a street apart. Only answers; does nothing."""
import math

from . import tanks_data as D
from . import tanks_plans
from .tanks_city import cost, has_bay

LIMIT = {"wall": D.WALLS_MAX, "mine": D.MINES_MAX, "dfg": D.DFGS_MAX}
ORDER = ("laser", "base", "mine", "plasma", "wall", "bomb", "medkit", "hospital", "sleeper", "orb", "rocket", "dfg")
RICH = 1200  # with this many coins a city doesn't wait for its first turrets any longer: somebody may keep destroying them


def opens(c, kind, item):
    """Would this make the city one that can be orbed?"""
    return not c.orbable and (kind == "factory" and item == "orb" or len(c.buildings) >= D.ORBABLE)


def wanted(c, plan, skip=()):
    """The next building, `skip` being corners that are no use now: (kind, item, x, y), without a place (None, None) when the city has no plan; None when all stand."""
    if plan:
        at = {(b.x, b.y): (b.kind, b.item) for b in c.buildings.values()}
        for k, i, x, y in plan["build"]:
            if at.get((x, y)) != (k, i) and (x, y) not in skip:
                return k, i, x, y
        return None
    need = sum(b.kind in ("research", "factory", "hospital") for b in c.buildings.values()) * D.HOUSES_PER_BUILDING
    houses = c.count("house")
    for i in ORDER:
        for k, item in ([("hospital", None)] if i == "hospital" else [("research", i), ("factory", i)]):
            if c.find(k, item) or k == "research" and item in c.known and c.find("factory", item):
                continue
            if houses < need + D.HOUSES_PER_BUILDING and houses < D.HOUSES_MAX:
                return "house", None, None, None
            return k, item, None, None
    return None


def burden(c):
    """Research to demolish so that money comes in again, one without a factory first; None while there is income."""
    if c.income > 0 or c.coins >= 200:
        return None
    r = [b for b in c.buildings.values() if b.kind == "research"]
    return min(r, key=lambda b: (c.find("factory", b.item) is not None, -b.id), default=None)


def next_building(c, plan, turrets, skip=()):
    """What to build now, or None: nothing is left, the coins aren't there, or defences come first. What has to wait for
    research is passed over for the next one of the plan, so that coins don't lie idle."""
    skip = list(skip)
    while True:
        w = wanted(c, plan, skip)
        why = w and c.why_not(w[0], w[1])
        if not w or not why:
            break
        if why == "coins" or w[2] is None:
            return None
        skip.append((w[2], w[3]))
    if w is None or opens(c, w[0], w[1]) and turrets < (plan["first"] if plan else 6) and c.coins < RICH:
        return None
    return w


def place(c, ground, kind, item, blocked, rng):
    """A corner for a building in a city without a plan: a street from the others or wall to wall, housed, bays kept open."""
    n, (cx, cy) = D.BUILD, c.site[:2]
    best = None
    for _ in range(60):
        x = cx - 3 + D.GRID * rng.randint(-15, 15)
        y = cy - 3 + D.GRID * rng.randint(-15, 15)
        shut = False
        touch = 0
        for b in c.buildings.values():
            dx, dy = max(x - b.x - n, b.x - x - n), max(y - b.y - n, b.y - y - n)
            if max(dx, dy) < n and max(dx, dy) != 0 or max(dx, dy) == 0 and min(dx, dy) == 0:
                shut = True
                break
            touch += max(dx, dy) == 0
            if abs(b.x - x) < n and (has_bay(b.kind) and 0 <= y - b.y - n < n or has_bay(kind) and 0 <= b.y - y - n < n):
                shut = True
                break
        if shut or not c.fits(ground, x, y, blocked(x, y)):
            continue
        has, lose = c.housing_if(kind, x, y)
        if not has or lose:
            continue
        far = math.hypot(x + 3 - cx, y + 3 - cy)
        score = abs(far - (16 if has_bay(kind) else 25)) - 5 * min(touch, 2)
        if best is None or score < best[0]:
            best = score, x, y
    return best and best[1:]


class Slots:
    """Where a city's defences belong, first ones first."""

    def __init__(self, c, plan):
        self.plan = plan
        self.bad: dict = {}  # place -> until when it is no use trying again

    def free(self, c, things, item, t, fits=lambda s, kind: True):
        """The first place for this item where nothing of the kind stands yet and it fits, or None."""
        kind = "turret" if item in D.TURRETS else "wall" if item == "wall" else "trap"
        mine = [q for q in things if q.team == c.team and (q.kind == kind or kind == "trap" and q.kind in ("mine", "dfg"))]
        if kind == "turret":
            if sum(q.type == item for q in mine) >= D.EXIST[item]:
                return None
        elif len([q for q in mine if q.kind == item]) >= LIMIT[item]:
            return None
        near = [b.middle for b in c.buildings.values()] if kind == "turret" else ()
        for s in self._list(c, item, kind):
            if kind == "turret" and not any(math.hypot(x - s[0], y - s[1]) <= D.TURRET_NEAR for x, y in near):
                continue  # its building doesn't stand yet
            if self.bad.get(s, 0) <= t and not any(math.hypot(q.x - s[0], q.y - s[1]) < (1.9 if kind != "trap" else 2.5) for q in mine):
                if fits(s, kind):
                    return s
        return None

    def _list(self, c, item, kind):
        if self.plan:
            if kind == "turret":
                return [(x, y) for k, x, y in self.plan["turrets"] if k == item]
            return [tuple(q) for q in self.plan["walls" if kind == "wall" else "traps"]]
        if kind == "wall":
            return []  # walls in a city somebody else designed would only close its streets
        cx, cy = c.site[:2]
        out = []
        r = 8.0 if kind == "turret" else 11.0
        for k in range(8):
            a = math.pi / 2 + (k + 1) // 2 * (1 if k % 2 else -1) * math.pi / 4  # in front of the bay first
            out.append((round(cx + r * math.cos(a), 1), round(cy + r * math.sin(a), 1)))
        for b in c.buildings.values():
            if b.kind == "centre":
                continue
            x, y = b.middle
            d = math.hypot(x - cx, y - cy) or 1.0
            out.append((round(x + (x - cx) / d * 6.5, 1), round(y + (y - cy) / d * 6.5, 1)))  # on its outer side
        return out


def plan_for(style, site):
    return tanks_plans.plan(style, site)
