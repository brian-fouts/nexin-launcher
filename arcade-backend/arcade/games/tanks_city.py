"""Nexin Tanks: one city (docs/arcade/nexin-tanks.md "Buildings", "Items"): its buildings, coins, research, housing and what
its factories make. No tanks, no shots and no place on the wire here: tanks.py asks and tells. Lengths in tiles, corner first."""
import math

from . import tanks_data as D

BuildingKinds = ("centre", "house", "research", "factory", "hospital")


class Building:
    __slots__ = ("id", "kind", "item", "x", "y", "housed", "done", "work", "stock", "v")

    def __init__(self, id_, kind, item, x, y):
        self.id, self.kind, self.item, self.x, self.y = id_, kind, item, x, y
        self.housed = kind in ("centre", "house")
        self.done = False  # research: finished
        self.work = 0.0  # seconds put into the research, or into the item being made
        self.stock = 0  # finished items on the bay
        self.v = 0  # goes up when something the page shows has changed

    @property
    def middle(self):
        return self.x + D.BUILD / 2, self.y + D.BUILD / 2

    @property
    def solid(self):
        """What blocks tanks and shots: all of it, or all but its bay."""
        return self.x, self.y, D.BUILD, D.BUILD - (D.BAY if has_bay(self.kind) else 0)

    def on_bay(self, x, y):
        return has_bay(self.kind) and self.x <= x <= self.x + D.BUILD \
            and self.y + D.BUILD - D.BAY <= y <= self.y + D.BUILD


def has_bay(kind):
    return kind in ("centre", "factory", "hospital")


def cost(kind, item=None):
    return D.ORB_COST[kind] if item == "orb" else D.COST[kind]


def research_seconds(item):
    return D.ORB_RESEARCH_SECONDS if item == "orb" else D.RESEARCH_SECONDS


def share_houses(houses, works, per=D.HOUSES_PER_BUILDING, reach=D.HOUSE_RANGE):
    """Which of `works` have housing: each house gives to the closest buildings first. `per` = houses one building needs,
    and one that can't be completed takes nothing. Both lists hold (id, x, y); the answer is a set of ids."""
    pairs = sorted((math.hypot(hx - wx, hy - wy), w, h) for h, hx, hy in houses for w, wx, wy in works
                   if math.hypot(hx - wx, hy - wy) <= reach)
    left_out: set = set()
    while True:
        room = {h: 1.0 for h, _, _ in houses}
        need = {w: per for w, _, _ in works if w not in left_out}
        last = {}
        for d, w, h in pairs:
            if need.get(w, 0) > 1e-9 and room[h] > 1e-9:
                k = min(room[h], need[w])
                room[h] -= k
                need[w] -= k
                last[w] = d
        short = [w for w, n in need.items() if n > 1e-9]
        if not short:
            return set(need)
        fed = [w for w in short if w in last]
        if not fed:  # these took nothing, so the others stand
            return set(need) - set(short)
        # the one that lacks most gives back what it took, of two alike the farther one
        left_out.add(max(fed, key=lambda w: (round(need[w], 6), last[w], w)))


class City:
    def __init__(self, team, site, next_id):
        self.team, self.site, self.next_id = team, site, next_id
        self.coins = float(D.START_COINS)
        self.known: set = set()  # researched at some time: stays unlocked
        self.off: dict = {}  # item -> seconds until what it made works again (None: its factory is gone)
        self.most = 0  # buildings standing at once, the most there ever were
        self.orbable = False
        self.told_orbable = False
        self.plan = None  # (x, y, until when): where its mayor is about to build
        self.born = 0.0  # the game's time when it was started
        self.orb_hits = 0  # on the orb that waits on its bay
        self.buildings: dict = {}
        cx, cy = site[0], site[1]
        self.centre = self._add("centre", None, cx - 3, cy - 3)

    # ---------------------------------------------------------------- what stands
    def _add(self, kind, item, x, y):
        b = Building(self.next_id(), kind, item, x, y)
        self.buildings[b.id] = b
        if kind == "factory" and item in self.off:
            self.off[item] = D.REARM
        self._changed()
        return b

    def _changed(self):
        works = [b for b in self.buildings.values() if b.kind in ("research", "factory", "hospital")]
        houses = [(b.id, b.x, b.y) for b in self.buildings.values() if b.kind == "house"]
        got = share_houses(houses, [(b.id, b.x, b.y) for b in works])
        for b in works:
            if b.housed != (b.id in got):
                b.housed = b.id in got
                b.v += 1
        self.most = max(self.most, len(self.buildings))
        if sum(b.kind != "hospital" for b in works) >= D.ORBABLE_WORKS:
            self.orbable = True

    def find(self, kind, item=None):
        return next((b for b in self.buildings.values() if b.kind == kind and b.item == item), None)

    def count(self, kind):
        return sum(b.kind == kind for b in self.buildings.values())

    def housing_if(self, kind, x, y):
        """What a building here would do to the housing: (would it have some, who would lose theirs)."""
        works = [(b.id, b.x, b.y) for b in self.buildings.values() if b.kind in ("research", "factory", "hospital")]
        houses = [(b.id, b.x, b.y) for b in self.buildings.values() if b.kind == "house"]
        (houses if kind == "house" else works).append((-1, x, y))
        got = share_houses(houses, works)
        return kind == "house" or -1 in got, [b.id for b in self.buildings.values() if b.housed and b.id not in got
                                              and b.kind in ("research", "factory", "hospital")]

    # ---------------------------------------------------------------- the mayor builds
    def why_not(self, kind, item=None):
        """Why the mayor can't build this now, whatever the place; None if they can."""
        if kind not in D.COST or (kind in ("research", "factory")) != (item in D.ITEMS):
            return "nonsense"
        if kind == "house" and self.count("house") >= D.HOUSES_MAX:
            return "full"
        if kind == "factory" and item not in self.known:
            return "research"
        if kind == "research" and D.NEEDS[item] is not None and D.NEEDS[item] not in self.known:
            return "research"
        if kind in ("research", "factory") and self.find(kind, item):  # houses and hospitals: as many as they like
            return "have"
        return "coins" if self.coins < cost(kind, item) else None

    def fits(self, ground, x, y, blocked=()):
        """Is there room for a building with its corner here? `blocked`: boxes (x, y, w, h) it may not touch."""
        n, (cx, cy, _, _) = D.BUILD, self.site
        if type(x) is not int or type(y) is not int or (x - cx + n // 2) % D.GRID or (y - cy + n // 2) % D.GRID:
            return False
        if x < cx - D.REACH or y < cy - D.REACH or x + n > cx + D.REACH or y + n > cy + D.REACH:
            return False
        boxes = [*blocked, *((b.x, b.y, n, n) for b in self.buildings.values())]
        if any(bx < x + n and x < bx + bw and by < y + n and y < by + bh for bx, by, bw, bh in boxes):
            return False
        return not any(ground.at(x + i + 0.5, y + j + 0.5) for j in range(n) for i in range(n))

    def build(self, kind, item, x, y):
        """The place and `why_not` are checked already."""
        self.coins -= cost(kind, item)
        return self._add(kind, item, x, y)

    def lose(self, id_):
        """A building is gone, for whatever reason. Its item, if that goes with it (a factory's), else None."""
        b = self.buildings.pop(id_)
        self._changed()
        if b.kind == "factory":
            self.off[b.item] = None
            return b.item
        return None

    # ---------------------------------------------------------------- time
    @property
    def income(self):
        return D.INCOME + sum(D.EARNS * b.housed if b.kind == "factory" else -D.UPKEEP if b.kind == "research" else 0.0
                              for b in self.buildings.values())

    def works(self, item):
        """Does what this item's factory made (turrets, mines, DFGs) still work?"""
        return item not in self.off

    def step(self, dt, out_there=None):
        """One step. `out_there`: how many of each item in D.EXIST the city has carried or placed. What was finished:
        a list of ("research" | "item", item)."""
        out = []
        income = self.income
        self.coins = max(0.0, self.coins + income * dt)
        broke = self.coins <= 0 and income < 0
        for b in self.buildings.values():
            if not b.housed or b.item is None:
                continue
            if b.kind == "research" and not b.done and not broke:
                b.work += dt
                if b.work >= research_seconds(b.item) - 1e-9:
                    b.done = True
                    b.v += 1
                    self.known.add(b.item)
                    if b.item == "orb":
                        self.orbable = True
                    out.append(("research", b.item))
            elif b.kind == "factory":
                left = self.off.get(b.item, 0.0)
                if left:
                    self.off[b.item] = left - dt
                    if left - dt <= 1e-9:
                        del self.off[b.item]
                lab = self.find("research", b.item)
                most = D.EXIST[b.item] - (out_there or {}).get(b.item, 0) if b.item in D.EXIST else D.STOCK * D.CARRY[b.item]
                full = b.stock >= most
                if full or lab is None or not lab.done or not lab.housed:
                    continue
                b.work += dt
                if b.work >= D.MAKE[b.item] - 1e-9:
                    b.work = 0.0
                    b.stock += 1
                    b.v += 1
                    out.append(("item", b.item))
        return out

    @property
    def worth(self):
        """What it scores for a rival who orbs it now: by the most buildings it ever had at once."""
        return round(D.CITY_SCORE * min(1.0, self.most / D.WHOLE_CITY) ** 2)

    def hit_orb(self, b):
        """A rival's shot hits the orb on its bay. True: it is destroyed."""
        self.orb_hits += 1
        if self.orb_hits < D.ORB_HITS:
            return False
        self.orb_hits, b.stock, b.work = 0, 0, 0.0
        b.v += 1
        return True

    def take(self, b, have):
        """Somebody who carries `have` of a factory's item grabs from its bay: how many they get."""
        n = min(b.stock, D.CARRY[b.item] - have)
        if n > 0:
            b.stock -= n
            b.v += 1
        return max(0, n)
