"""Nexin Siege: what one soldier has: money, guns, armour, grenades, medkits, and what it all weighs (docs/arcade/nexin-siege-balance.md 4 to
6). It lasts one match, through deaths, changes of class and a lost connection. The prices, and what each class can use, are in
siege_data.py; the page reads the same tables (arcade-frontend/src/games/siegeGear.json)."""
from . import siege_data as D

AMMO = {("rocket" if k == "launcher" else f"ammo-{k}"): k for k, w in D.WEAPONS.items() if w.spare_kg}  # what the shop calls a gun's magazines
SPARES = {k: a for a, k in AMMO.items()}


def price(key: str) -> int:
    if key in AMMO:
        return D.WEAPONS[AMMO[key]].spare_price
    return (D.WEAPONS.get(key) or D.ARMOUR.get(key) or D.BUILDS.get(key) or D.ITEMS[key]).price


class Gun:
    __slots__ = ("key", "w", "ammo", "spare")

    def __init__(self, key: str):
        self.key, self.w = key, D.WEAPONS[key]
        self.ammo, self.spare = self.w.magazine, self.w.free * self.w.magazine if self.w.spare_kg else -1  # -1: never runs out


class Pack:
    """`guns`: every gun there is for him, `carried`: those on him, the pistol last. The page hears of a change through `v`."""
    def __init__(self, job: str):
        self.money = float(D.MONEY)
        self.bought: set = set()
        self.guns: dict = {"pistol": Gun("pistol")}
        self.fewer: dict = {}  # what of the free things he left behind: so many of them he wants at most
        self.left: dict = {}  # class -> the guns he carried as one
        self.grenades = self.kits = 0
        self.works: dict = dict.fromkeys(D.BUILDS, 0)  # turrets and barricades he carries; only an engineer has them with him
        self.gift = self.out = 0  # gun turrets on him that cost nothing; his that stand
        self.armour = ""
        self.job, self.carried, self.hold, self.v = "", [], 0, 0
        self.set_job(job)

    @property
    def j(self) -> D.Job:
        return D.JOBS[self.job]

    @property
    def gun(self) -> Gun:
        return self.guns[self.carried[self.hold]]

    def has(self, key: str) -> bool:
        """His, bought or from the start kit of his class."""
        return key in self.bought or key in (self.j.gun, self.j.armour, "pistol", *self.j.extra)

    def count(self, key: str) -> int:
        """How many of this he has: whole magazines for ammo, 1 for a gun or armour that he carries."""
        if key in AMMO:
            g = self.guns.get(AMMO[key])
            return 0 if g is None or g.key not in self.carried else -(-g.spare // g.w.magazine)
        if key in D.BUILDS:
            return self.works[key] if self.j.builds else 0
        return {"grenade": self.grenades, "medkit": self.kits}.get(key, int(key in self.carried or key == self.armour))

    def set_job(self, job: str) -> None:
        """Another class: what he bought stays his, and he carries what he carried as one before."""
        if job == self.job:
            return
        if self.job:
            self.left[self.job] = self.carried
            self.grenades = max(0, self.grenades - self.j.grenades)  # the start kit goes back, or changing to and fro would fill his bag
            self.kits = max(0, self.kits - self.j.kits)
            self.works["turret-gun"] -= self.gift
            self.gift = 0
        self.job, j = job, D.JOBS[job]
        self.grenades += self.free("grenade")
        self.kits += self.free("medkit")
        self.carried = self.left.get(job) or [j.gun, *j.extra, "pistol"]
        for k in (j.gun, *j.extra):
            self.guns.setdefault(k, Gun(k))
        if self.armour not in self.bought:
            self.armour = j.armour
        self.hold = 0
        self.refill()

    def _turrets(self, life: bool) -> int:
        """So many gun turrets he still gets for nothing: one in each life, and in a safe area when he has none left, on him or standing."""
        return max(0, self.j.builds - self.works["turret-gun"]) if self.j.builds and (life or not self.out) and "turret-gun" not in self.fewer else 0

    def use(self, key: str) -> bool:
        """He puts one down. Whether it had cost nothing."""
        self.works[key] -= 1
        gift = key == "turret-gun" and self.gift > 0
        self.gift -= gift
        self.v += 1
        return gift

    def free(self, key: str) -> int:
        """So many of this are filled up for nothing: whole magazines, grenades, medkits."""
        n = D.WEAPONS[AMMO[key]].free if key in AMMO else {"grenade": self.j.grenades, "medkit": self.j.kits}[key]
        return min(n, self.fewer.get(key, n))

    def refill(self, life: bool = False) -> None:
        """The start kit's ammo, grenades and medkits, and the first magazines of every gun he carries: free, and never fewer than he has."""
        for k in self.carried:
            g = self.guns[k]
            g.ammo = g.w.magazine
            if g.spare >= 0:
                g.spare = max(g.spare, self.free(SPARES[k]) * g.w.magazine)
        self.grenades, self.kits = max(self.grenades, self.free("grenade")), max(self.kits, self.free("medkit"))
        n = self._turrets(life)
        self.works["turret-gun"] += n
        self.gift += n
        self.v += 1

    def short(self) -> bool:
        """Is anything of that missing?"""
        return self.grenades < self.free("grenade") or self.kits < self.free("medkit") or self._turrets(False) > 0 or any(
            g.ammo < g.w.magazine or 0 <= g.spare < self.free(SPARES[g.key]) * g.w.magazine for g in (self.guns[k] for k in self.carried))

    def weight(self) -> float:
        kg = self.j.tool + self.j.cloak + (D.ARMOUR[self.armour].kg if self.armour else 0) + self.grenades * D.ITEMS["grenade"].kg + self.kits * D.ITEMS["medkit"].kg
        if self.j.builds:
            kg += sum(n * D.BUILDS[k].kg for k, n in self.works.items())
        for k in self.carried:
            g = self.guns[k]
            kg += g.w.kg + (g.w.spare_kg * g.spare / g.w.magazine if g.spare > 0 else 0)
        return kg

    # ---------------------------------------------------------------- the shop
    def sells(self, key) -> bool:
        """Is there such a thing for his class, and is it one he can still buy?"""
        if key in D.WEAPONS:
            return self.job in D.WEAPONS[key].who and not self.has(key)
        if key in D.ARMOUR:
            return not self.has(key)
        if key in AMMO:
            return AMMO[key] in self.carried and self.count(key) < D.STACK_MAX
        if key in D.BUILDS:
            return self.j.builds > 0 and self.count(key) < D.STACK_MAX
        return key in D.ITEMS and self.count(key) < D.STACK_MAX

    def buy(self, key) -> bool:
        if not isinstance(key, str) or not self.sells(key) or price(key) > self.money:
            return False
        self.money -= price(key)
        self.fewer.pop(key, None)
        if key in D.WEAPONS or key in D.ARMOUR:
            self.bought.add(key)
            self.take(key)
        elif key in AMMO:
            g = self.guns[AMMO[key]]
            g.spare += g.w.magazine
        elif key in D.BUILDS:
            self.works[key] += 1
        elif key == "grenade":
            self.grenades += 1
        else:
            self.kits += 1
        self.v += 1
        return True

    def take(self, key) -> bool:
        """He puts on, or picks up, something that is his. Of the large guns he carries one: the other stays behind."""
        if not isinstance(key, str) or not self.has(key):
            return False
        if key in D.ARMOUR:
            self.armour = key
        elif key in self.carried or self.job not in D.WEAPONS[key].who:
            return False
        else:
            w = D.WEAPONS[key]
            self.guns.setdefault(key, Gun(key))
            rest = [k for k in self.carried if not (w.main and D.WEAPONS[k].main)]
            self.carried = [key, *rest] if w.main else [*rest[:-1], key, "pistol"]
            self.hold = 0
        self.v += 1
        return True

    def put(self, key) -> bool:
        """He leaves something behind: a gun or armour stays his, one grenade, medkit or magazine is gone."""
        if not isinstance(key, str) or not self.count(key) or key == "pistol":
            return False
        if key == self.armour:
            self.armour = ""
        elif key in self.carried:
            self.carried = [k for k in self.carried if k != key]
            self.hold = 0
        elif key in AMMO:
            g = self.guns[AMMO[key]]
            g.spare = max(0, g.spare - g.w.magazine)
        elif key in D.BUILDS:
            self.works[key] -= 1
            self.gift = min(self.gift, self.works["turret-gun"])
        elif key == "grenade":
            self.grenades -= 1
        else:
            self.kits -= 1
        if key in AMMO or key in D.ITEMS or key == "turret-gun" and not self.count(key):
            self.fewer[key] = self.count(key)
        self.v += 1
        return True

    def adds(self, key: str) -> float:
        """How much heavier he is with one more of this."""
        if key in D.ARMOUR:
            return D.ARMOUR[key].kg - (D.ARMOUR[self.armour].kg if self.armour else 0)
        if key in D.ITEMS:
            return D.ITEMS[key].kg
        if key in D.BUILDS:
            return D.BUILDS[key].kg
        if key in AMMO:
            return D.WEAPONS[AMMO[key]].spare_kg
        w, kg = D.WEAPONS[key], 0.0
        for k in self.carried if w.main else ():
            g = self.guns[k]
            if g.w.main:
                kg += g.w.kg + g.w.spare_kg * max(0, g.spare) / g.w.magazine
        g = self.guns.get(key) or Gun(key)
        return w.kg + w.spare_kg * max(0, g.spare) / w.magazine - kg

    def missing(self) -> list:
        """What one click on the class' ready-made set buys now: the first set that isn't complete. Nothing in it puts him over his limit."""
        for _, want in D.SETS[self.job]:
            out, kg = [], self.weight()
            for k, n in want.items():
                if k in D.ARMOUR and self.armour and D.ARMOUR[self.armour].n > D.ARMOUR[k].n:
                    continue  # he wears better
                for _ in range(n - self.count(k)):
                    if self.sells(k) and kg + self.adds(k) <= self.j.limit:
                        kg += self.adds(k)
                        out.append(k)
            if out:
                return out
        return []

    def told(self) -> list:
        """For the page: class, armour (-1: none), which gun is in hand, the guns on him with their rounds, what he bought, and what he could build on him."""
        return [self.j.n, D.ARMOUR[self.armour].n if self.armour else -1, self.hold,
                [[g.w.n, g.ammo, g.spare] for g in (self.guns[k] for k in self.carried)], sorted(self.bought),
                [self.count(k) for k in D.BUILDS]]
