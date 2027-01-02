"""Nexin Tanks: bots (docs/arcade/nexin-tanks.md "Bots", docs/tech/nexin-tanks.md "Bots"). Each is a player of its own, with its own
tank and name; it never plays for a person. It decides 5 times a second from what is on its own screen and what it remembers of
earlier looks, and acts through the same commands as a page. The way there: tanks_nav.py. What a city needs: tanks_mayor.py."""
import math
import random

from . import tanks_data as D
from . import tanks_mayor as mayor
from . import tanks_plans
from .tanks_drive import front
from .tanks_field import box_gap, lead, overlap
from .tanks_nav import FAR, Nav

NAMES = ("Rivet", "Diesel", "Bolt", "Tracks", "Grizzly", "Copper", "Flint", "Badger", "Gasket", "Anvil", "Mortar", "Pepper", "Ranger",
         "Tinker", "Boulder", "Sarge", "Hatch", "Clutch", "Ember", "Moss", "Dozer", "Cinder", "Wrench", "Tundra", "Piston", "Kodiak")
THINK = 6  # steps between two decisions
ARRIVE = (3.0, 6.0)  # seconds between two bots that come
MOURN = (14.0, 22.0)  # seconds in the main menu after losing a city: the winners get their moment
QUIET = 90.0  # seconds a fallen city's ground is left to people while another site is free
PEACE = 240.0  # bots leave a city alone for this long after it was started, also one that rises where they just destroyed one
PEACE_R = 45.0  # and its tanks too, this close to its command centre
MAYOR_R = 55.0  # a mayor goes after nobody who is further from its command centre
ORB_WAIT = 20.0  # an orb lies this long on the bay for a person on the team before a bot takes it
MUSTER = 45.0  # whoever carries the orb waits this long at home for its mates
ESCORT = 9.0  # and they stay this close to it
HOLD, LEAD = 12.0, 20.0  # there it waits this long at most, until its mates are this far ahead
DASH = 45.0  # this close to the command centre whoever carries the orb only drives
NUDGE = 0.45  # a block goes exactly on its drawn place when it would land this close to it
# turrets outrange every gun: it drives in to here, fires one shot, and backs out to there (as good players do)
PEEK, CLEAR = 13.3, 14.7
FEAR = round(D.TURRET_RANGE / 2)  # squares around a rival's turret that they would rather drive around
REACTS = 0.05, 0.3  # seconds between its shot and backing out


def turn(want, a):
    return math.atan2(math.sin(want - a), math.cos(want - a))


def armed(p):
    """Does it carry something to shoot with?"""
    return p.bag.get("laser", 0) > 0 or p.bag.get("rocket", 0) > 0


class Brain:
    def __init__(self, rng):
        self.rng = rng
        self.job = None  # [what, ...]
        self.until = 0.0  # the job is given up then
        self.way: list = []  # squares still to drive
        self.goal = None  # the square the way was looked for
        self.asked = False  # a search is under way
        self.looked = -9.0
        self.foe = None  # (player's number, when first seen)
        self.off = 0.0  # how far its aim is off now
        self.off_at = 0.0
        self.aim = None  # (heading to turn to, fire when there)
        self.drive = 0  # 1 forward, -1 backward, along `head`
        self.head = None
        self.at = (0.0, 0.0, 0.0)  # where it was when it last got anywhere
        self.gun = None  # (x, y) of the turret it is shooting at that way
        self.out = None  # since when it backs out from it: from then on, or later
        self.fine = 0  # a careful bit forward or back
        self.back = 0.0  # backs out until then
        self.wait = 0.0  # since when it holds outside a rival city with the orb; None: it goes in
        self.known: dict = {}  # id -> row of what it has seen of rivals
        self.menu_at = None


class Bots:
    def __init__(self, g):
        self.g = g
        self.rng = random.Random(g.rng.random())
        self.on = False  # from the first building a person places
        self.nav = None
        self.next = 0.0
        self.brains: dict = {}
        self.plans: dict = {}  # team -> (the City, plan or None, Slots)
        self.orbs: dict = {}  # team -> since when its orb lies on the bay
        self.fell: dict = {}  # site -> when its last city fell
        self.styles = list(tanks_plans.STYLES)
        self.rng.shuffle(self.styles)
        self.started = 0
        self.names = list(NAMES)
        self.rng.shuffle(self.names)

    # ---------------------------------------------------------------- coming and choosing
    def wake(self):
        if not self.on:
            self.on, self.nav = True, Nav(self.g.map)
            self.next = self.g.t + 2.0

    def step(self):
        if not self.on:
            return
        g = self.g
        self.nav.step()
        if g.t >= self.next:
            self.next = g.t + self.rng.uniform(*ARRIVE)
            sites = len(g.map.sites)
            idle = any(q.team < 0 for q in g.players.values() if q.pid in g.bots)  # one who finds no city waits; no more come
            if len(g.players) < sites * D.PER_CITY - sites // 2 and not idle and self._seats():
                pid = g.seat_bot(self.names[len(g.bots) % len(self.names)])
                if pid:
                    self.brains[pid] = Brain(random.Random(self.rng.random()))
        for pid, b in list(self.brains.items()):
            p = g.players.get(pid)
            if p is None:
                del self.brains[pid]
                continue
            if p.team < 0:
                if (g.steps + p.n) % THINK == 0:
                    self._choose(p, b)
                continue
            b.menu_at = None
            if p.tank is None:
                p.keys, b.job, b.way = 0, None, []
                continue
            if (g.steps + p.n) % THINK == 0 and self.nav.ready:
                self._think(p, b)
            p.keys = self._keys(p, b)

    def _seats(self):
        """Is there anywhere for a bot to go?"""
        g = self.g
        return len(g.teams) < len(g.map.sites) - 1 or any(t.bots_ok and len(g._of(t.team)) < D.PER_CITY for t in g.teams.values())

    def _choose(self, p, b):
        """In the main menu: a new city while more than one site is free, or the city with the fewest players."""
        g = self.g
        if b.menu_at is None:
            b.menu_at, b.known, b.job, b.way, b.foe = g.t + (b.rng.uniform(*MOURN) if p.news else b.rng.uniform(2.0, 5.0)), {}, None, [], None
        if g.t < b.menu_at:
            return
        free = [i for i in range(len(g.map.sites)) if i not in g.teams]
        seats = [(len(g._of(t.team)), t.team) for t in g.teams.values()
                 if t.bots_ok and len(g._of(t.team)) < D.PER_CITY and t.no.get(p.n, 0) <= g.t]
        if len(free) > 1 and (not seats or min(seats)[0] >= 2 or len(g.teams) < 2):
            quiet = [i for i in free if g.t - self.fell.get(i, -999.0) > QUIET]
            team = b.rng.choice(quiet or free)
            g.command(p.pid, {"act": "start", "site": team})
            if p.team == team:
                style = self.styles[self.started % len(self.styles)]
                self.started += 1
                self._take_over(team, tanks_plans.plan(style, g.map.sites[team]))
        elif seats:
            g.join_bot(p, min(seats)[1])

    def _take_over(self, team, plan):
        c = self.g.cities[team]
        self.plans[team] = (c, plan, mayor.Slots(c, plan))

    def touched(self, team):
        """A person built or tore down here: the drawing no longer holds."""
        c = self.g.cities.get(team)
        if c is not None and team in self.plans and self.plans[team][1]:
            self._take_over(team, None)

    def city(self, team):
        got = self.plans.get(team)
        if got is None or got[0] is not self.g.cities.get(team):
            self._take_over(team, None)
        return self.plans[team]

    # ---------------------------------------------------------------- deciding
    def _think(self, p, b):
        g, (x, y, a, _) = self.g, p.tank
        eye = g._eye(p.pid)
        self._look(p, b, eye)
        c, plan, slots = self.city(p.team)
        t = g.teams[p.team]
        people = any(q.pid not in g.bots for q in g._of(p.team))
        boss = t.mayor == p.n and not people
        if boss:
            r = mayor.burden(c)
            if r:
                g.command(p.pid, {"act": "raze", "id": r.id})
            for n, _ in list(t.asks):
                g.command(p.pid, {"act": "answer", "n": n, "yes": True})
        if p.hp <= (65 if p.bag.get("orb") else 45) and p.bag.get("medkit"):
            g.command(p.pid, {"act": "use", "item": "medkit"})
        b.aim, b.head, b.drive, b.fine, b.gun = None, None, 0, 0, None
        home = math.hypot(x - c.site[0], y - c.site[1]) < 45
        self._may_take(p.team, people)  # the wait runs while nobody is near
        self._grab(p, c, people, t.mayor == p.n)
        if b.job and g.t > b.until:
            if b.job[0] == "put":
                slots.bad[b.job[2]] = g.t + 90.0
            b.job = None
        if b.job and b.job[0] in ("guard", "raid", "put") and self._carrier(p):
            b.job = None  # the orb goes out: everybody but the mayor goes along
        if b.job is None or b.job[0] in ("guard", "raid") and boss and (g.steps // THINK) % 5 == 0:
            new = self._pick(p, b, c, plan, slots, boss, people, home)
            if b.job is None or new[0][0] not in ("guard", "raid"):
                b.job, b.until = new[0], g.t + new[1]
                b.way, b.goal = [], None
        if self._make_way(p, b, c):
            return
        if self._fight(p, b):
            return
        getattr(self, f"_{b.job[0]}")(p, b, c, slots)

    def _look(self, p, b, eye):
        """What its screen shows, exactly as a page would be told; it forgets what it sees is gone."""
        rows = self.g._rows(p, eye)
        for i, r in list(b.known.items()):
            if i not in rows and self.g._sees(eye, *self._mid(r)):
                del b.known[i]
        for i, r in rows.items():
            if r[6 if self._is_building(r) else 4] != p.team:
                b.known[i] = r

    @staticmethod
    def _is_building(r):
        return r[1] == "b" and len(r) > 5

    def _mid(self, r):
        return (r[4] + 3, r[5] + 3) if self._is_building(r) else (r[2], r[3])

    def _grab(self, p, c, people, mayor_):
        """Takes what lies on the bay under its tank. The team's orb is left for a person to carry."""
        for f in c.buildings.values():
            if f.kind == "factory" and f.stock and f.on_bay(p.tank[0], p.tank[1]) and p.bag.get(f.item, 0) < D.CARRY[f.item] \
                    and not (f.item == "orb" and (mayor_ or not self._may_take(p.team, people))):
                self.g.command(p.pid, {"act": "grab"})
                return

    def _may_take(self, team, people):
        """May a bot take the team's orb? A person in a tank gets the first chance."""
        f = self.g.cities[team].find("factory", "orb")
        if f is None or not f.stock:
            self.orbs.pop(team, None)
            return False
        since = self.orbs.setdefault(team, self.g.t)
        return not people or self.g.t - since >= ORB_WAIT

    def _carrier(self, p):
        """The bot of this city that sets off with the orb, for its mates who go along, or None. The mayor stays at home."""
        if self.g.teams[p.team].mayor == p.n:
            return None
        for q in self.g._of(p.team):
            b = self.brains.get(q.pid)
            if q is not p and q.tank and b and b.job and b.job[0] == "orb":
                return q
        return None

    def _ready(self, p, c):
        """What somebody who carries the orb still does at home first, or None: a gun, medkits, whole again."""
        for i in ("laser", "rocket", "medkit"):
            f = c.find("factory", i)
            if f and f.stock and p.bag.get(i, 0) < min(D.CARRY[i], 6):
                return ("fetch", i), 40.0
        return (("heal",), 30.0) if p.hp < 90 and self._hospital(p, c) else None

    def _pick(self, p, b, c, plan, slots, boss, people, home):
        """Its next job: (job, seconds until it gives up)."""
        g = self.g
        turrets = g.field.count(p.team, "turret")
        if boss:
            w = mayor.next_building(c, plan, turrets, [s for s, until in slots.bad.items() if until > g.t])
            if w and w[2] is None:
                spot = mayor.place(c, g.map, w[0], w[1], lambda x, y: [*g._taken(p.team, x, y), *front(c.site)], b.rng)
                w = spot and (w[0], w[1], *spot)
            if w:
                return ("build", *w), 40.0
        stays = g.teams[p.team].mayor == p.n  # a mayor never leaves the city (owner): nobody else could rebuild it
        if p.bag.get("orb") and not stays:
            to = self._orbable(p)
            if to is not None:
                home = math.hypot(p.tank[0] - c.site[0], p.tank[1] - c.site[1]) < 60
                return home and self._ready(p, c) or (("orb", to), 600.0)
        q = self._carrier(p)
        if q and (armed(p) or c.find("factory", "laser")):
            home = math.hypot(p.tank[0] - c.site[0], p.tank[1] - c.site[1]) < 60
            return home and self._ready(p, c) or (("escort", q.pid), 120.0)
        for i in ("base", "plasma", "sleeper", "wall", "mine", "dfg"):
            if p.bag.get(i):
                s = self._slot(p, c, slots, i)
                if s:
                    return ("put", i, s), 45.0
        mates = [q for q in g._of(p.team) if q is not p]
        jobs = [self.brains[q.pid].job for q in mates if q.pid in self.brains and self.brains[q.pid].job]
        busy = {j[1] for j in jobs if j[0] == "fetch"}
        want = []
        for f in c.buildings.values():
            if f.kind != "factory" or not f.stock or p.bag.get(f.item, 0) >= D.CARRY[f.item] or f.item in busy:
                continue
            if f.item == "orb":
                if not stays and self._may_take(p.team, people) and self._orbable(p) is not None:
                    want.append((9, f))
            elif f.item in D.TURRETS or f.item in ("wall", "mine", "dfg"):
                if self._slot(p, c, slots, f.item):
                    want.append((8 if f.item in D.TURRETS else 6, f))
            else:
                want.append((3 + 3 * (p.bag.get(f.item, 0) == 0), f))
        if want:
            k, f = max(want, key=lambda q: (q[0], q[1].stock, -q[1].id))
            if k >= 6 or b.rng.random() < 0.4:
                return ("fetch", f.item), 40.0
        if p.hp < 60 and self._hospital(p, c):
            return ("heal",), 30.0
        away = sum(j[0] in ("raid", "orb") for j in jobs)
        old = g.t - c.born
        if not stays and old > PEACE and away < max(1, len(mates) // 2) + any(j[0] == "orb" for j in jobs) and p.hp >= 70 and armed(p):
            to = self._victim(p)
            if to is not None:
                return ("raid", to), 260.0
        return ("guard", self._post(p, b, c)), b.rng.uniform(6.0, 14.0)

    def _slot(self, p, c, slots, item):
        """Where this bot could put such an item: a place that no mate is on the way to, on ground that is free."""
        g = self.g
        mates = [self.brains[q.pid].job for q in g._of(p.team) if q is not p and q.pid in self.brains]
        taken = [j[2] for j in mates if j and j[0] == "put"]
        keep = [] if self.city(p.team)[1] else front(c.site)  # a drawn city has its streets already

        def fits(s, kind):
            if any(math.hypot(s[0] - o[0], s[1] - o[1]) < 2.5 for o in taken) and kind != "wall" or s in taken:
                return False
            if kind == "trap":
                return not g.map.at(*s) and not any(x < s[0] < x + w and y < s[1] < y + h for x, y, w, h in g.field.around(*s))
            box = (s[0] - 0.96, s[1] - 0.96, 1.92, 1.92)
            return not any(overlap(box, q) for q in (*keep, *g.field.around(*s))) and not any(
                g.map.at(s[0] + i, s[1] + j) for i in (-0.95, 0, 0.95) for j in (-0.95, 0, 0.95))
        return slots.free(c, g.field.things.values(), item, g.t, fits)

    def _new(self, c):
        return self.g.t - c.born <= PEACE

    def _new_here(self, q):
        """Somebody at home in a city that is still left alone."""
        c = self.g.cities.get(q.team)
        return c is not None and self._new(c) and math.hypot(q.tank[0] - c.site[0], q.tank[1] - c.site[1]) < PEACE_R

    def _victim(self, p):
        """A rival city to raid: where a mate is already, or any that isn't brand new."""
        g = self.g
        can = [t for t, r in g.cities.items() if t != p.team and not self._new(r)]
        for q in g._of(p.team):
            j = self.brains[q.pid].job if q.pid in self.brains else None
            if j and j[0] in ("raid", "orb") and j[1] in can:
                return j[1]
        return self.rng.choice(can) if can else None

    def _orbable(self, p):
        """The nearest city the pointers at the screen's edge lead to."""
        g, (hx, hy) = self.g, self.g.map.sites[p.team][:2]
        can = [(math.hypot(r.site[0] - hx, r.site[1] - hy), t) for t, r in g.cities.items() if t != p.team and r.orbable and not self._new(r)]
        return min(can)[1] if can else None

    def _post(self, p, b, c):
        """The next stop of its round: on open ground outside the built-up part, so that the mayor has room to build."""
        cx, cy = c.site[0], c.site[1]
        edge = max(math.hypot(o.middle[0] - cx, o.middle[1] - cy) for o in c.buildings.values())
        now = math.atan2(p.tank[1] - cy, p.tank[0] - cx)
        for k in range(8):
            a, d = now + b.rng.choice((-1, 1)) * b.rng.uniform(0.5, 1.4), min(edge + b.rng.uniform(12.0, 20.0), 52.0)
            at = cx + d * math.cos(a), cy + d * math.sin(a)
            if self.g._free(*at):
                return at
        return cx + b.rng.uniform(-20.0, 20.0), cy + 14.0

    def _make_way(self, p, b, c):
        """Off the ground where the mayor is about to build. True: it is busy with that."""
        if c.plan is None or self.g.t > c.plan[2]:
            return False
        box = (c.plan[0], c.plan[1], D.BUILD, D.BUILD)
        if box_gap(p.tank[0], p.tank[1], box) >= D.TANK_R + 0.6:
            if any(box_gap(*self.nav.middle(s), box) < D.TANK_R for s in b.way[:12]):
                b.way, b.looked = [], -9.0  # round it, not across
            return False
        at = self.g._near(p.tank[0], p.tank[1], (box[0] - 2, box[1] - 2, D.BUILD + 4, D.BUILD + 4))
        if at is None:
            return False
        b.aim = None
        b.foe = None
        self._go(p, b, *at)
        return True

    # ---------------------------------------------------------------- jobs
    def _build(self, p, b, c, slots):
        _, kind, item, x, y = b.job
        near = abs(p.tank[0] - x - 3) < p.wide / 2 - 4 and abs(p.tank[1] - y - 3) < p.high / 2 - 4
        inside = abs(p.tank[0] - x - 3) < 4.2 and abs(p.tank[1] - y - 3) < 4.2
        if near and not inside:
            self.g.command(p.pid, {"act": "build", "kind": kind, "item": item, "x": x, "y": y})
            if self.g.cities[p.team].buildings and any((q.x, q.y) == (x, y) for q in c.buildings.values()):
                b.job = None
            else:
                slots.bad[(x, y)] = self.g.t + 12.0  # somebody stands there, perhaps: something else meanwhile
                b.way, b.job = [], None
            return
        if inside:  # off the ground it wants to build on
            self._go(p, b, x + 3 + (8 if p.tank[0] > x + 3 else -8), y + 3)
        else:
            self._go(p, b, x + 3, y + 3)

    def _fetch(self, p, b, c, slots):
        f = c.find("factory", b.job[1])
        if f is None or not f.stock or p.bag.get(f.item, 0) >= D.CARRY[f.item]:
            b.job = None
            return
        self._go(p, b, f.x + 3, f.y + 5)

    def _hospital(self, p, c):
        """The nearest one that heals, or None."""
        return min((b for b in c.buildings.values() if b.kind == "hospital" and b.housed),
                   key=lambda b: math.hypot(b.x + 3 - p.tank[0], b.y + 5 - p.tank[1]), default=None)

    def _heal(self, p, b, c, slots):
        h = self._hospital(p, c)
        if h is None or p.hp >= D.HEALTH:
            b.job = None
        elif not h.on_bay(p.tank[0], p.tank[1]) or p.tank[1] < h.y + 4.3:
            self._go(p, b, h.x + 3, h.y + 5)

    def _put(self, p, b, c, slots):
        """Puts a turret or wall just ahead of the tank, or a mine or DFG behind it, on its place."""
        _, item, (sx, sy) = b.job
        g, (x, y, a, _) = self.g, p.tank
        if not p.bag.get(item):
            b.job = None
            return
        reach = 2.7 if item in D.TURRETS or item == "wall" else 0.0
        d = math.hypot(sx - x, sy - y)
        if not reach:
            if d > 1.6:
                self._go(p, b, sx, sy)
                return
        elif not 2.2 <= d <= 3.4 or not g.field.clear(x, y, sx, sy):
            if d < 2.2 and not b.way:
                b.head, b.drive = math.atan2(sy - y, sx - x), -1
                return
            nav, best = self.nav, None
            for k in range(8):  # the open square beside the place that is nearest to here
                t = nav.cell(sx + 2.8 * math.cos(k * math.pi / 4), sy + 2.8 * math.sin(k * math.pi / 4))
                m = nav.middle(t)
                if nav.shut[t] or not 2.0 < math.hypot(m[0] - sx, m[1] - sy) < 3.7 or any(
                        bx - 0.9 < m[0] < bx + bw + 0.9 and by - 0.9 < m[1] < by + bh + 0.9 for bx, by, bw, bh in g.field.around(*m)):
                    continue
                far = math.hypot(m[0] - x, m[1] - y)
                if best is None or far < best[0]:
                    best = far, m
            if best is None or best[0] < 0.9 and not 2.2 <= d <= 3.4:
                slots.bad[(sx, sy)] = g.t + 60.0
                b.job = None
            else:
                self._go(p, b, *best[1])
            return
        elif abs(turn(math.atan2(sy - y, sx - x), a)) > 0.12:
            b.aim = (math.atan2(sy - y, sx - x), 0)
            return
        if reach:
            if abs(d - 2.7) > 0.3:  # a little on or back, so that it lands where it belongs
                b.fine = 1 if d > 2.7 else -1
                return
            _, px, py, _, _ = g.field.spot(item, p.tank)
            if math.hypot(px - sx, py - sy) > NUDGE:
                b.aim = (math.atan2(sy - y, sx - x), 0)
                return
        before = p.bag[item]
        g.use(p, item, (sx, sy) if reach else None)
        if p.bag.get(item, 0) == before:
            slots.bad[(sx, sy)] = g.t + 25.0
        b.job = None

    def _guard(self, p, b, c, slots):
        """Its round of the city: from stop to stop without parking anywhere."""
        if math.hypot(b.job[1][0] - p.tank[0], b.job[1][1] - p.tank[1]) < 3.0:
            b.job = ("guard", self._post(p, b, c))
        self._go(p, b, *b.job[1])

    def _orb(self, p, b, c, slots):
        """To the rival's command centre. It doesn't run past turrets: it shoots those in its way, one shot at a time."""
        g, (x, y, _, _) = self.g, p.tank
        r = g.cities.get(b.job[1])
        if r is None or not r.orbable or not p.bag.get("orb") or g.teams[p.team].mayor == p.n:
            b.job = None
            return
        if r.centre.on_bay(x, y):
            g.command(p.pid, {"act": "use", "item": "orb"})
            return
        far = math.hypot(r.site[0] - x, r.site[1] + 2 - y)
        if p.hp < 55 and not p.bag.get("medkit") and far > 35 and self._hospital(p, c):
            b.job, b.until = ("heal",), g.t + 90.0  # home first, then again
            return
        mates = [q for q in g._of(p.team) if q is not p and q.pid in self.brains and g.teams[p.team].mayor != q.n]
        late = [math.hypot(q.tank[0] - x, q.tank[1] - y) if q.tank else 999.0 for q in mates]
        if math.hypot(x - c.site[0], y - c.site[1]) < 60:
            b.wait = 0.0
            if g.t < b.until - 600 + MUSTER and any(d > ESCORT + 3 for d in late):
                return  # everybody gathers first, also who is on the way back from the cell
        elif far > DASH:
            if any(ESCORT + 3 < d < 50 for d in late):
                return
            if late and min(late) >= 50 and math.hypot(x - c.site[0], y - c.site[1]) < far:
                b.until = g.t + 600.0  # alone it has no chance: home, and once more with the others
                self._go(p, b, c.site[0], c.site[1] + 8)
                return
        elif far > DASH - 4 and b.wait is not None:  # the escort goes in first and draws the fire
            b.wait = b.wait or g.t
            ahead = [far - math.hypot(q.tank[0] - r.site[0], q.tank[1] - r.site[1]) for q in mates if q.tank]
            if g.t - b.wait < HOLD and any(-10 < k < LEAD for k in ahead):
                return
            b.wait = None
        if armed(p) and far > DASH:
            way = [(x, y), *(self.nav.middle(s) for s in b.way[:9])]
            guns = [(math.hypot(q[2] - x, q[3] - y), q) for q in b.known.values() if q[1] == "t" and q[6] and q[4] == r.team
                    and any(math.hypot(q[2] - u, q[3] - v) < D.TURRET_RANGE + 1 for u, v in way)]
            if guns:
                d, q = min(guns, key=lambda k: (k[0], k[1][0]))
                self._snipe(p, b, q, d)
                return
        self._go(p, b, r.site[0], r.site[1] + 2)

    def _escort(self, p, b, c, slots):
        """Beside the mate with the orb. It fights who comes near, and shoots the turrets in the way."""
        q = self.g.players.get(b.job[1])
        if q is None or q.tank is None or self._carrier(p) is not q:
            b.job = None
            return
        x, y = p.tank[:2]
        d = math.hypot(q.tank[0] - x, q.tank[1] - y)
        r = self.g.cities.get(self.brains[q.pid].job[1])
        if r and math.hypot(r.site[0] - q.tank[0], r.site[1] + 2 - q.tank[1]) < DASH + 1 and d < DASH:
            self._go(p, b, r.site[0], r.site[1] + 2)  # in ahead of the orb: the turrets take the nearest
            return
        if d > ESCORT:
            self._go(p, b, q.tank[0], q.tank[1])
            return
        guns = [(math.hypot(k[2] - x, k[3] - y), k) for k in b.known.values() if k[1] == "t" and k[6] and k[4] != p.team]
        guns = [k for k in guns if k[0] < CLEAR + 3]
        if guns and armed(p):
            k = min(guns, key=lambda k: (k[0], k[1][0]))
            self._snipe(p, b, k[1], k[0])
        elif d > 4:
            self._go(p, b, q.tank[0], q.tank[1])

    def _snipe(self, p, b, q, d):
        """Into the range of a turret, one shot, and out again before it answers (_peek does it step by step). One that is
        switched off it just shoots."""
        x, y = p.tank[:2]
        if d < CLEAR + 1.0 and self.g.field.clear(x, y, q[2], q[3], q[0]):
            b.aim = (math.atan2(q[3] - y, q[2] - x), 1 if d < PEEK + 0.1 else 0)
            if q[6]:
                b.gun = (q[2], q[3])
            elif d > PEEK:
                b.head, b.drive = b.aim[0], 1
        else:
            b.out = None
            self._go(p, b, q[2], q[3])

    def _peek(self, p, b):
        """This step's keys while it shoots at a turret that shoots back."""
        g, (x, y, a, v) = self.g, p.tank
        d, off = math.hypot(b.gun[0] - x, b.gun[1] - y), turn(math.atan2(b.gun[1] - y, b.gun[0] - x), a)
        steer = 0 if abs(off) < 0.055 else D.RIGHT if off > 0 else D.LEFT
        if b.out is not None and g.t >= b.out:
            if d > CLEAR and p.cd <= 0.1 or g.t > b.out + 2.0:  # something behind it: then from here
                b.out = None
            return steer | (D.BACK if d <= CLEAR else 0)
        if b.out is None and d <= PEEK and p.cd <= 0 and abs(off) < 0.07:
            b.out = g.t + b.rng.uniform(*REACTS)
            return D.ROCKET if p.bag.get("rocket") else D.FIRE
        return steer | (D.FWD if d > PEEK - 0.5 and abs(off) < 0.1 and p.cd <= 0.2 else 0)

    def _raid(self, p, b, c, slots):
        """Into a rival city: whatever it knows of there that can be destroyed, the nearest first, else on to the centre."""
        g, (x, y, a, _) = self.g, p.tank
        r = g.cities.get(b.job[1])
        if r is None or self._new(r) or not armed(p) and not p.bag.get("bomb") or p.hp < 40 and not p.bag.get("medkit") and (c.find("hospital") or c.find("factory", "medkit")):
            b.job = None
            if r is not None:
                b.job, b.until = ("guard", (c.site[0], c.site[1] + 8)), g.t + 70.0
            return
        best = None
        for q in b.known.values():
            mx, my = self._mid(q)
            d = math.hypot(mx - x, my - y)
            if self._is_building(q):
                if q[6] != b.job[1] or q[2] == 0:
                    continue
                open_ = not q[7] & 1 and q[2] != 1  # without housing one shot does it
                if not armed(p) and not p.bag.get("bomb"):
                    continue
                k = d - (12 if open_ else 0 if p.bag.get("bomb") else -8)  # a gun takes long over the others
            elif q[1] == "t" and q[4] == b.job[1] and armed(p):
                k = d - 14 if q[6] else d + 20
            else:
                continue
            if best is None or k < best[0]:
                best = k, d, q, mx, my
        if best is None or best[0] > 45:
            self._go(p, b, r.site[0], r.site[1] + 6)
            return
        _, d, q, mx, my = best
        if self._is_building(q) and p.bag.get("bomb") and (q[7] & 1 or q[2] == 1 or not armed(p)):
            gap = max(abs(mx - x), abs(my - y)) - 3
            if gap < 2.6:
                want = math.atan2(my - y, mx - x)
                if abs(turn(want, a)) < 0.25:
                    g.command(p.pid, {"act": "use", "item": "bomb"})
                    b.back = g.t + 1.6
                    b.known.pop(q[0], None)  # it goes on to something else and comes back if this one still stands
                else:
                    b.aim = (want, 0)
                return
            self._go(p, b, mx, my)
            return
        if q[1] == "t":
            self._snipe(p, b, q, d)
            return
        if d < 11.4 and g.field.clear(x, y, *self._edge(q, x, y), q[0]):
            b.aim = (math.atan2(my - y, mx - x), 1)
            return
        self._go(p, b, mx, my)

    def _edge(self, q, x, y):
        return self._mid(q)

    # ---------------------------------------------------------------- fighting
    def _fight(self, p, b):
        """Rival tanks on its screen. True: it is busy with one. Close to the centre it means to orb it only shoots what is in front of it."""
        if not armed(p):  # nothing to fight with: it goes on with what it was doing
            b.foe = None
            return False
        g, (x, y, a, _) = self.g, p.tank
        eye = g._eye(p.pid)
        foes = [(math.hypot(q.tank[0] - x, q.tank[1] - y) - (0 if q.bag.get("orb") else 0), q) for q in g.players.values()
                if q.tank and q.team != p.team and g._sees(eye, q.tank[0], q.tank[1], -D.VIEW_PAD)]
        foes = [(d, q) for d, q in foes if d < 17 and not self._new_here(q)]
        if g.teams[p.team].mayor == p.n:  # it fights at home and lets them go beyond
            sx, sy = g.cities[p.team].site[:2]
            foes = [(d, q) for d, q in foes if math.hypot(q.tank[0] - sx, q.tank[1] - sy) < MAYOR_R]
        if not foes:
            b.foe = None
            return False
        d, q = min(foes, key=lambda f: (f[0], f[1].n))
        if b.foe is None or b.foe[0] != q.n:
            b.foe = (q.n, g.t)
        if g.t >= b.off_at:
            b.off, b.off_at = b.rng.gauss(0.0, 0.07), g.t + b.rng.uniform(0.6, 1.4)
        tx, ty, ta, tv = q.tank
        d = math.hypot(tx - x, ty - y)
        w = D.ROCKETS if p.bag.get("rocket") else D.LASER
        want = lead(x, y, tx, ty, tv * math.cos(ta), tv * math.sin(ta), w["speed"]) + b.off
        clear = g.field.clear(x, y, tx, ty) and not self._mate_in_line(p, x, y, want, d)
        ready = g.t - b.foe[1] > 0.45
        if b.job and b.job[0] == "orb" and math.hypot(self.g.map.sites[b.job[1]][0] - x, self.g.map.sites[b.job[1]][1] - y) < DASH:
            if clear and ready and abs(turn(want, a)) < 0.12 and d < 12:
                b.aim = (a, 1)
            return False
        if not clear:
            if b.job and b.job[0] in ("raid", "put", "build", "fetch", "heal"):
                return False
            self._go(p, b, tx, ty)
            return True
        b.aim = (want, 1 if ready and d < w["range"] + 1 else 0)
        if d > 9.5:
            b.head, b.drive = want, 1
        elif d < 5:
            b.head, b.drive = want, -1
        return True

    def _mate_in_line(self, p, x, y, a, d):
        ux, uy = math.cos(a), math.sin(a)
        for q in self.g._of(p.team):
            if q is not p and q.tank:
                fx, fy = q.tank[0] - x, q.tank[1] - y
                k = fx * ux + fy * uy
                if 0 < k < d and abs(fx * uy - fy * ux) < 1.3:
                    return True
        return False

    # ---------------------------------------------------------------- driving
    def _go(self, p, b, x, y):
        """On towards a place: along the way it has, or a new one when that is used up or old."""
        g, nav = self.g, self.nav
        here, goal = nav.cell(p.tank[0], p.tank[1]), nav.cell(x, y)
        if math.hypot(x - p.tank[0], y - p.tank[1]) < 1.2:
            b.way = []
            return
        stale = g.t - b.looked > (2.5 if len(b.way) > 2 else 0.8)
        if not b.asked and (not b.way or stale or b.goal != goal):
            to = goal
            if math.hypot(x - p.tank[0], y - p.tank[1]) > 60:  # the chart of the nearest city site leads most of the way
                site = min(range(len(g.map.sites)), key=lambda s: math.hypot(g.map.sites[s][0] - x, g.map.sites[s][1] - y))
                if nav.charts[site][here] != FAR:
                    to = nav.ahead(site, here, 24)
            blocked, dear = self._obstacles(p, b)
            blocked.discard(here)

            def done(way):
                b.asked = False
                b.way = way[1:]
            b.asked, b.looked, b.goal = True, g.t, goal
            nav.search(here, to, blocked, dear, done)

    def _obstacles(self, p, b):
        """Squares it knows to be taken: its own city's, and what it has seen of others'. Rivals' turrets make squares dear."""
        g, nav, blocked, dear = self.g, self.nav, set(), {}
        for f in g.cities[p.team].buildings.values():
            blocked.update(nav.cells(*f.solid))
        plan = g.cities[p.team].plan
        if plan and g.t <= plan[2] and box_gap(p.tank[0], p.tank[1], (plan[0], plan[1], D.BUILD, D.BUILD)) >= D.TANK_R:
            blocked.update(nav.cells(plan[0], plan[1], D.BUILD, D.BUILD))
        for q in g.field.things.values():
            if q.team == p.team and q.w:
                blocked.update(nav.cells(*q.box))
        kinds = ("centre", "house", "research", "factory", "hospital")
        for r in b.known.values():
            if self._is_building(r):
                bay = D.BAY if kinds[r[2]] in ("centre", "factory", "hospital") else 0
                blocked.update(nav.cells(r[4], r[5], D.BUILD, D.BUILD - bay))
            elif r[1] in "tw":
                blocked.update(nav.cells(r[2] - 1, r[3] - 1, 2, 2))
                if r[1] == "t" and r[6]:
                    c = nav.cell(r[2], r[3])
                    for j in range(-FEAR, FEAR + 1):
                        for i in range(-FEAR, FEAR + 1):
                            if i * i + j * j <= FEAR * FEAR:
                                k = c + i + j * nav.n
                                dear[k] = dear.get(k, 0.0) + 1.2
        return blocked, dear

    def _keys(self, p, b):
        """This step's keys: every step, so it steers as smoothly as a person."""
        g, (x, y, a, v) = self.g, p.tank
        if p.frozen > 0:
            return 0
        if g.t < b.back:
            return D.BACK
        if b.fine:
            return (D.FWD if b.fine > 0 else D.BACK) if abs(v) < 0.9 else 0
        if b.gun is not None:
            b.at = (x, y, g.t)
            return self._peek(p, b)
        want, go, fire = None, 0, 0
        if b.aim is not None:
            want = b.aim[0]
            if b.drive:
                go = b.drive
            if b.aim[1] and abs(turn(want, a)) < 0.09:
                fire = D.ROCKET if p.bag.get("rocket") else D.FIRE
        elif b.head is not None:
            want, go = b.head, b.drive
        if want is None or b.aim is not None and b.aim[0] == a:
            while b.way:
                mx, my = self.nav.middle(b.way[0])
                near = math.hypot(mx - x, my - y)
                if near < (0.8 if len(b.way) > 1 else 0.5) or len(b.way) > 1 and math.hypot(
                        self.nav.middle(b.way[1])[0] - x, self.nav.middle(b.way[1])[1] - y) < near:
                    b.way.pop(0)
                    continue
                want = math.atan2(my - y, mx - x)
                go = 1
                break
        if want is None:
            b.at = (x, y, g.t)
            return fire
        off = turn(want, a)
        k = fire
        if abs(off) > 0.055:
            k |= D.RIGHT if off > 0 else D.LEFT
        if go > 0 and abs(off) < 0.5:
            k |= D.FWD
        elif go < 0 and abs(off) < 0.6:
            k |= D.BACK
        if go > 0 and b.aim is None:
            if math.hypot(x - b.at[0], y - b.at[1]) > 0.7:
                b.at = (x, y, g.t)
            elif g.t - b.at[2] > 1.6:  # it gets nowhere: back a little and look again
                b.back, b.way, b.at = g.t + b.rng.uniform(0.4, 0.9), [], (x, y, g.t + 1.0)
        else:
            b.at = (x, y, g.t)
        return k
