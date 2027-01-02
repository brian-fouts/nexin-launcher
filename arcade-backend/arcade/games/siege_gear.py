"""Nexin Siege: what one soldier has: money, guns, armour, grenades, medkits, and what it all weighs (docs/arcade/nexin-siege-balance.md 4 to
6, and its last section: ballistic and energy weapons). It lasts one match, through deaths, changes of class and a lost connection. The prices, and what
each class can use, are in siege_data.py; the page reads the same tables (arcade-frontend/src/games/siegeGear.json)."""
from . import siege_data as D

AMMO = {("rocket" if k == "launcher" else f"ammo-{k}"): k for k, w in D.WEAPONS.items() if w.spare_kg}  # what the shop calls a gun's magazines
SPARES = {k: a for a, k in AMMO.items()}


def price(key: str) -> int:
    if key in AMMO:
        return D.WEAPONS[AMMO[key]].spare_price
    return (D.WEAPONS.get(key) or D.ARMOUR.get(key) or D.BUILDS.get(key) or D.CORES.get(key) or D.ITEMS[key]).price


def sets(job: str) -> list:
    """The ready-made sets of a class that are on sale: (name, what, the group it is chosen from)."""
    return [(name, want, *(group or ("",))) for name, want, *group in D.SETS[job] if not D.OFF & set(want)]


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
        self.auto = True  # he wants ammo bought for him when he comes back
        self.order = 0  # the number of the last order in the shop that was done
        self.spent = 0  # what that cost the last time
        self.works: dict = dict.fromkeys(D.BUILDS, 0)  # turrets and barricades he carries; only an engineer has them with him
        self.gift = 0  # gun turrets on him that cost nothing
        self.owed = True  # the free turret of this life is still to be had: it waits until he can carry it, or is an engineer
        self.paid: dict = {}  # how many of these on him he paid for: what is free is used up first, and only what he paid for can be sold
        self.kept: dict = {}  # once he came up alive: so many free grenades and medkits he still had. No class gives him more until he dies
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
        self.clip()
        if self.job:
            self.left[self.job] = self.carried
            self.works["turret-gun"] -= self.gift
            self.owed, self.gift = self.owed or self.gift > 0, 0
        self.job, j = job, D.JOBS[job]
        self.grenades, self.kits = self.paid.get("grenade", 0), self.paid.get("medkit", 0)  # the start kit goes back, or changing to and fro would fill his bag
        self.grenades += min(self.free("grenade"), self.kept.get("grenade", D.STACK_MAX))
        self.kits += min(self.free("medkit"), self.kept.get("medkit", D.STACK_MAX))
        self.carried = [k for k in self.left.get(job, ()) if self.has(k)] or [j.gun, *j.extra, "pistol"]
        for k in (j.gun, *j.extra):
            self.guns.setdefault(k, Gun(k))
        if self.armour not in self.bought:
            self.armour = j.armour
        self.hold = 0
        self.refill()

    def _turrets(self) -> int:
        """So many gun turrets he still gets for nothing: one in each life."""
        return max(0, self.j.builds - self.works["turret-gun"]) if self.j.builds and self.owed and "turret-gun" not in self.fewer else 0

    def _fits(self, n: int) -> int:
        """So many of those that don't put him over his limit: the rest waits until they fit."""
        return max(0, min(n, int((self.j.limit + 1e-6 - self.weight()) / D.BUILDS["turret-gun"].kg))) if n else 0

    def use(self, key: str) -> bool:
        """He puts one down. Whether it had cost nothing."""
        self.works[key] -= 1
        gift = key == "turret-gun" and self.gift > 0
        self.gift -= gift
        self.v += 1
        return gift

    def free(self, key: str) -> int:
        """So many of this he wants to have again: grenades and medkits for nothing, whole magazines for money."""
        n = D.WEAPONS[AMMO[key]].free if key in AMMO else {"grenade": self.j.grenades, "medkit": self.j.kits}[key]
        return min(n, self.fewer.get(key, n))

    def refill(self, life: bool = False) -> None:
        """Every gun that never runs out, and the free turret if he can carry it now; with a new `life` the start kit's grenades and medkits too, never fewer
        than he has. Ammo isn't free."""
        self.clip()
        for k in self.carried:
            g = self.guns[k]
            if g.spare < 0:
                g.ammo = g.w.magazine
        if life:
            self.kept, self.owed = {}, True
            self.grenades, self.kits = max(self.grenades, self.free("grenade")), max(self.kits, self.free("medkit"))
        n = self._fits(self._turrets())
        if n or self.works["turret-gun"] >= self.j.builds > 0:
            self.owed = False
        self.works["turret-gun"] += n
        self.gift += n
        self.v += 1

    # ---------------------------------------------------------------- ammo
    def load(self) -> None:
        """What he has on him goes into the guns."""
        for g in (self.guns[k] for k in self.carried):
            n = min(g.w.magazine - g.ammo, g.spare)
            if n > 0:
                g.ammo, g.spare = g.ammo + n, g.spare - n

    def lacks(self) -> list:
        """The magazines that are missing for a full gun and its standard spares, the start gun's first. None that would put him over
        his limit, but one if all his guns are empty; who is over it already gets them all."""
        out, armed = [], any(g.ammo or g.spare > 0 for g in (self.guns[k] for k in self.carried) if g.w.spare_kg)
        over = self.loaded() > self.j.limit + 1e-9
        for k in sorted((k for k in self.carried if k in SPARES), key=lambda k: k != self.j.gun):
            g, a = self.guns[k], SPARES[k]
            want = self.free(a) * g.w.magazine - g.ammo - g.spare
            for _ in range(want // g.w.magazine + 1 if want >= 0 else 0):
                if armed and not over and self.loaded([*out, a]) > self.j.limit + 1e-9:
                    break
                armed = True
                out.append(a)
        return out

    def loaded(self, more=()) -> float:
        """What he weighs with this ammo on top once all his guns are loaded: rounds in a gun weigh nothing."""
        kg = self.weight()
        for g in (self.guns[k] for k in self.carried):
            if g.w.spare_kg:
                rounds = g.ammo + g.spare + sum(AMMO[a] == g.key for a in more) * g.w.magazine
                kg += g.w.spare_kg * (max(0, rounds - g.w.magazine) - g.spare) / g.w.magazine
        return kg

    def fill(self) -> int:
        """Ammo up to the standard, as far as his money goes. What it cost."""
        self.load()
        was = self.money
        for a in self.lacks():
            self.buy(a)
        self.load()
        self.v += 1
        return round(was - self.money)

    def back(self) -> None:
        """He comes back to life: the free things, and his own ammo into the guns."""
        self.refill(True)
        self.load()

    def down(self) -> None:
        """He goes into the pit: ammo up to the standard, if he wants it bought for him."""
        self.spent = self.fill() if self.auto else 0
        self.owed = self.owed and self.j.builds > 0  # who isn't an engineer on the map has no turret to come

    def up(self) -> None:
        """He comes up alive: what he used of the free things stays used until he dies."""
        self.clip()
        self.kept = {k: self.count(k) - self.paid.get(k, 0) for k in D.ITEMS}

    # ---------------------------------------------------------------- what he paid for
    def whole(self, key: str) -> int:
        """How many whole ones he has on him, or of a magazine with the gun it is for."""
        if key in AMMO:
            g = self.guns.get(AMMO[key])
            return max(0, g.spare) // g.w.magazine if g is not None else 0
        return self.works[key] if key in D.BUILDS else {"grenade": self.grenades, "medkit": self.kits}.get(key, 0)

    def clip(self) -> None:
        """He never has more that he paid for than he has."""
        self.paid = {k: n for k, n in ((k, min(n, self.whole(k))) for k, n in self.paid.items()) if n > 0}

    def sold(self) -> dict:
        """What he can sell now -> how many of it."""
        self.clip()
        out = {k: n for k, n in self.paid.items() if k not in AMMO or AMMO[k] in self.carried}
        if not self.j.builds:
            out = {k: n for k, n in out.items() if k not in D.BUILDS}
        out.update({k: 1 for k in self.bought if k != D.CORE or not any(D.WEAPONS[g].energy for g in self.bought if g in D.WEAPONS)})
        return out

    def sell(self, key) -> bool:
        """Half of its price back for one thing that he paid for. The piece goes and the money comes in this one call."""
        if not isinstance(key, str) or key not in self.sold():
            return False
        if key in self.bought:
            self.bought.discard(key)
            if key in self.carried and not self.has(key):
                self.carried = [k for k in self.carried if k != key]
                self.hold = 0
                if D.WEAPONS[key].main and self.j.gun not in self.carried:
                    self.take(self.j.gun)
            if key == self.armour and not self.has(key):
                self.armour = self.j.armour
        else:
            self.paid[key] -= 1
            self.put(key)
        self.money += int(price(key) * D.SELLS)
        self.v += 1
        return True

    @property
    def cored(self) -> bool:
        """Has he the energy core on him?"""
        return any(self.guns[k].w.energy for k in self.carried)

    def weight(self) -> float:
        kg = self.j.tool + self.j.cloak + (D.ARMOUR[self.armour].kg if self.armour else 0) + self.grenades * D.ITEMS["grenade"].kg + self.kits * D.ITEMS["medkit"].kg
        if self.j.builds:
            kg += sum(n * D.BUILDS[k].kg for k, n in self.works.items())
        if self.cored:
            kg += D.CORES[D.CORE].kg
        for k in self.carried:
            g = self.guns[k]
            kg += g.w.kg + (g.w.spare_kg * g.spare / g.w.magazine if g.spare > 0 else 0)
        return kg

    # ---------------------------------------------------------------- the shop
    def sells(self, key) -> bool:
        """Is there such a thing for his class, and is it one he can still buy?"""
        if key in D.WEAPONS:
            return key not in D.OFF and self.job in D.WEAPONS[key].who and not self.has(key)
        if key in D.ARMOUR:
            return not self.has(key)
        if key in AMMO:
            return AMMO[key] in self.carried and self.count(key) < D.STACK_MAX
        if key in D.BUILDS:
            return self.j.builds > 0 and self.count(key) < D.STACK_MAX
        return key in D.ITEMS and self.count(key) < D.STACK_MAX

    def cost(self, key: str) -> int:
        """What he pays for it: with his first energy gun comes the core."""
        core = key in D.WEAPONS and D.WEAPONS[key].energy and D.CORE not in self.bought
        return price(key) + (price(D.CORE) if core else 0)

    def buy(self, key) -> bool:
        if not isinstance(key, str) or not self.sells(key) or self.cost(key) > self.money:
            return False
        self.money -= self.cost(key)
        if key in D.WEAPONS and D.WEAPONS[key].energy:
            self.bought.add(D.CORE)
        if key in D.WEAPONS or key in D.ARMOUR:
            self.bought.add(key)
            self.take(key)
        else:
            self.clip()
            if key in AMMO:
                g = self.guns[AMMO[key]]
                g.spare += g.w.magazine
            elif key in D.BUILDS:
                self.works[key] += 1
            elif key == "grenade":
                self.grenades += 1
            else:
                self.kits += 1
            self.paid[key] = self.paid.get(key, 0) + 1
        if key in self.fewer:  # he wants no more of it than he left himself, unless he now buys more
            g = self.guns.get(AMMO.get(key, ""))
            has = self.count(key) if g is None else -(-max(0, g.ammo + g.spare - g.w.magazine) // g.w.magazine)
            if has > self.fewer[key]:
                del self.fewer[key]
                if has < (1 if key in D.BUILDS else self.free(key)):
                    self.fewer[key] = has
        self.v += 1
        return True

    def take(self, key) -> bool:
        """He puts on, or picks up, something that is his. Of the large guns he carries one: the other stays behind."""
        if not isinstance(key, str) or not key or not self.has(key):
            return False
        if key in D.ARMOUR:
            self.armour = key
        elif key == D.CORE or key in self.carried or self.job not in D.WEAPONS[key].who:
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
        if not isinstance(key, str) or not key or not self.count(key) or key == "pistol":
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
        core = D.CORES[D.CORE].kg * (w.energy or any(self.guns[k].w.energy for k in self.carried if not (w.main and self.guns[k].w.main)))
        return w.kg + w.spare_kg * max(0, g.spare) / w.magazine - kg + core - (D.CORES[D.CORE].kg if self.cored else 0)

    def offers(self) -> list:
        """What one click buys now, or leaves behind ("-smg"): [(name, [what])]. The first ready-made set that isn't complete, or those of it that he chooses
        from, each after the ammo he lacks for the guns he keeps. Nothing in it puts him over his limit."""
        ammo, out, of = self.lacks(), [], None
        mine = {group for _, want, group in sets(self.job) if group and any(k in self.bought for k in want)}  # he has chosen there
        for name, want, group in sets(self.job):
            if out and (not group or group != of):
                break
            if group in mine and not any(k in self.bought for k in want):
                continue
            # no ammo for a gun that this replaces or leaves behind
            swaps = any(n and k in D.WEAPONS and D.WEAPONS[k].main and self.sells(k) for k, n in want.items())
            need = [a for a in ammo if not (want.get(AMMO[a]) == 0 or swaps and D.WEAPONS[AMMO[a]].main)]
            new, kg = [], self.loaded(need)
            for k, n in want.items():
                if k in D.ARMOUR and self.armour and D.ARMOUR[self.armour].n > D.ARMOUR[k].n:
                    continue  # he wears better
                if not n and self.count(k):
                    kg -= self.drops(k)
                    new.append(f"-{k}")
                for _ in range(n - self.count(k) - need.count(k)):
                    if self.sells(k) and kg + self.adds(k) <= self.j.limit:
                        kg += self.adds(k)
                        new.append(k)
            if any(k[0] != "-" for k in new):
                out.append((name, need + new))
                of = group
        return out or ([("Ammo", ammo)] if ammo else [])

    def missing(self) -> list:
        """The first of those."""
        return next((keys for _, keys in self.offers()), [])

    def drops(self, key: str) -> float:
        """How much lighter he is without this gun."""
        g = self.guns[key]
        return g.w.kg + g.w.spare_kg * max(0, g.spare) / g.w.magazine

    def told(self) -> list:
        """For the page: class, armour (-1: none), which gun is in hand, the guns on him with their rounds (-1: endless), what he bought, what he could build
        on him; and since ammo costs money: is it bought when he comes back, what that cost the last time, the guns he had and hasn't on him, and of
        which ones he wants fewer magazines than the standard; and since there is a dropship: what he can sell, and how many of it, and the number of the
        last order that was done."""
        return [self.j.n, D.ARMOUR[self.armour].n if self.armour else -1, self.hold,
                [[g.w.n, g.ammo, g.spare] for g in (self.guns[k] for k in self.carried)], sorted(self.bought),
                [self.count(k) for k in D.BUILDS], int(self.auto), self.spent,
                [[g.w.n, g.ammo, g.spare] for k, g in self.guns.items() if k not in self.carried and self.has(k)],
                [[D.WEAPONS[AMMO[a]].n, n] for a, n in self.fewer.items() if a in AMMO], self.sold(), self.order]
