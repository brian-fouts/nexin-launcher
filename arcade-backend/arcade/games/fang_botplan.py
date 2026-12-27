"""Of Fire and Fang step 9 (game-designer review round 1, "Step 9 bot numbers" in N12): the human bots' village plan
per difficulty and their nest raids.

Village plan: the town plan in force (fang_town, fang_plans), its pieces in build order; "Numbers (TP)" item 7, docs/tech TP-R18
to TP-R20 (build plan step 27b). Each hero bot works its own site, paid from spare stock only (`bot_keep`);
beside a person up to two, the wall in time for the first dusk (item 12, fang_walls).
- Easy: the bell and the first tower; no wall at all.
- Normal: everything but stone. Hard: the line in stone too, from day 3, where the plan has it (Stone Ring).
- What stands comes from what the humans remember (`hrows`): a wall that broke unseen isn't missed.
- A village only bots run also puts back a starter light it lost, and builds the plan's forge from day 2.
- Beside a person, also one who is idle, away or gone: only wood-tier pieces of the plan the people have, after the first
  vote, never while a vote is open, with BESIDE more left in stock. No stone, forge or starter light: those are the
  person's to order. What a person took down stays out, that very piece (`town_out`).

Raids (Hard always; Normal once >= 2 evidence pieces name the same nest area, or the hero saw a vampire at a nest
spot; Easy never). The hero knows a nest only from its own K1 store (evidence it found, vampires it saw) and the map's
nest spots (public: the map is the same for everyone). Party: the hero + 2 soldiers, leaving only if home by
dusk - 30 s. At the entrance: burn when wood >= SPARE + 20 (the soldiers wait within bow range of the shade exit),
else storm when (2 best dps) x 0.5 x 15 s >= the known vampire's max blood (levels from the feeds the hero knows of),
else go home.
Beside people ("Numbers (ST)" item 10g): one raid at a time, RAIDS_A_DAY, the wall first, a trace pays for TRACE_SPOTS spots,
and the fire's wood is looked at before setting out (`_raid_may`, `_trace_spot`)."""
import math

from . import fang_maps, fang_plans
from .fang_build import PASS_S
from .fang_shade import DOOR_LIP

TOWER_P = 60.0  # towers: ceil(P / 60) + floor(V / 2)
TOWER_P_KV2 = 24.0  # step 10 A1: when k_V = 2 (H >= 4V), ceil(P / 24) + floor(V / 2): every ring point has >= 3 towers
# within TOWER_R (night margin M >= 1.2 at L3 wood / L8 stone needs a >= 0.6 k_V^2 archers)
KV2_MIN_TOWERS = 4  # step 5 review: 4v1-6v1 build at least 4 towers (>= 3 in reach of every piece of the line)
RETRY_S = 20.0  # a plan item whose spot is blocked is tried again after this (x f)
BUSY_S = 3.0  # ... or after this when someone stands there
EV_CONE = 25.0  # an evidence piece names the nest area whose spots lie within this of its direction (N11 +-20 deg)
RAID_EVIDENCE = {"easy": None, "normal": 2, "hard": 1}  # pieces naming one area before a raid (None: never)
RAID_SOLDIERS = 2
RAIDS_A_DAY = {"normal": 1, "hard": 2}  # beside people (item 10g)
TRACE_SPOTS = 2  # beside people a trace pays for so many spots, the one it points at best and the next best
SEARCH_S = 16.0  # beside people: the most the two rounds on foot after the fire or in a storm take (x f; item 10g point 7)
ROUNDS = ((1.2, 4), (3.5, 12))  # ... their radii round the spot and corners: they touch whoever is within 5 m
HOME_PAD = 10.0  # beside people a raid sets out from within this of the ring, never straight from the last nest
RAID_HOME_S = 30.0  # home by dusk - 30 s (x f)
PATH_SLACK = 1.3  # path length vs the straight line
BURN_SPARE = 20  # burn when wood >= SPARE + this
STORM_S = 15.0  # storm when the 2 best dps x 0.5 x 15 s beat the known max blood
STORM_ATTACKERS = 2  # N9: the entrance admits 2 at a time
SHOOT_POST = 12.0  # soldiers wait this far out from the shade exit (bow range 25 m)
STORM_LOOK_S = 12.0  # a storm searches the nest this long (x f) for the sleeper


def clock_day(t, speed):
    """The day that second t belongs to; a night goes with the day before it."""
    from .fang_maps import DAY_S, NIGHT_S, time_factor
    return int(t // ((DAY_S + NIGHT_S) * time_factor(speed))) + 1


def _ang(a, b):
    return abs((a - b + 180.0) % 360.0 - 180.0)


BESIDE = {"wood": 40, "stone": 10}  # beside a person a bot leaves this much more, the price of a tower (item 7)
ASIDE_RINGS = (2.0, 3.0, 4.5, 6.0)  # metres a worker waiting on a planned site looks for a spot off it


class BotPlans:
    """Mixin on fang.Game (step 9 round 1)."""

    def _plans_init(self):
        self._bot_left = (None, [])  # (what it was worked out for, the items of the plan that don't stand)
        self.plan_wait: dict = {}  # item key -> not before
        self._walls_init()  # item 12 (fang_walls)
        self.bot_raids: dict = {}  # hero bot pid -> raid state
        self.bot_raided: set = set()  # (spot, day) raided or given up
        self.raids_out = (0, 0)  # beside people (item 10g): (day, how many set out)
        self.trace_found: dict = {}  # trace -> (when a bot of the village found it first, that day)
        self.nest_empty: dict = {}  # nest spot -> when the bots burnt or searched it last and saw no vampire there

    def enclosure_r(self):
        return fang_maps.enclosure_r(self.s0)

    # ------------------------------------------------------------------------------------------- the plan
    def bot_items(self):
        """What the bots may build of the plan in force and nobody remembers standing, in build order: ("place", kind, x,
        y, along_x, f) items, the forge apart (`_plan_forge`). Worked out once a change of either."""
        key = (self.hknown_ver, self.town_ver, self.town_plan)
        if self._bot_left[0] != key:
            known = {self._plan_ident(row) for row, _ in self.hrows.values()}
            first = self.town_lays[self.town_plan]["inner"][:1] + [fang_plans.BELL_PIECE]  # an Easy town's whole share
            self._bot_left = (key, [
                ("place", p[0], x, y, p[3] % 2 == 0, p[3]) for p, at, (x, y), _ in self._plan_pieces()
                if p[0] != "forge" and at not in known and at not in self.town_out
                and (self.bot_skill != "easy" or p in first)])
        return self._bot_left[1]

    def bot_keep(self, kind=None):
        """{good: how much a bot leaves in stock after paying for a building}: SPARE, or tonight's lamps and a bad night's
        repairs where that is more; beside a person the whole reserve of "Build the plan" and BESIDE on top. A light
        leaves its own wood for tonight too. A stock target adds nothing: the voted plan comes first."""
        from .fang_bots import SPARE
        from .fang_village import BURN
        alone = self.bot_village()
        wood, stone = self.plan_reserve(weapon=not alone)
        if kind in BURN and self._burn_paid_day != self.day:
            wood += BURN[kind]
        more = {} if alone else BESIDE
        return {k: max(SPARE[k], n) + more.get(k, 0) for k, n in (("wood", wood), ("stone", stone))}

    def bot_pays(self, it):
        """Has the stock what the item costs beyond what a bot leaves in it?"""
        keep = self.bot_keep(it[1] if it[0] == "place" else None)
        return all(self.res[k] - n >= keep.get(k, 0) for k, n in self.plan_cost(it).items())

    def _plan_forge(self):
        """VS item 8: the plan's forge, last of its pieces: a village only bots run, 24 starting villagers or more, from
        day 2, with nothing of the plan left or waiting for its spot, and 20 wood beyond what a bot keeps back."""
        from .fang_forge import BOT_S0, BOT_SPARE_WOOD
        from .fang_village import COST
        if self.day < 2 or self.s0 < BOT_S0 or self._has("forge") or self.bot_items():
            return None
        p = next((p for p in self.town_lays[self.town_plan]["pieces"] if p[0] == "forge"), None)
        if p is None:
            return None
        keep = self.bot_keep()
        if any(self.res[k] - n < keep[k] + (BOT_SPARE_WOOD if k == "wood" else 0) for k, n in COST["forge"].items()):
            return None
        it = ("place", "forge", *fang_plans.spot(self, p), p[3] % 2 == 0, p[3])
        return None if self._waiting(it) else it

    def _waiting(self, key):
        return self.plan_wait.get(key, -1.0) > self.t

    def plan_next(self, u):
        """The next thing this hero bot builds: ("place", kind, x, y, along_x, f) or ("upgrade", bid); None when there is
        nothing, or only spots that are blocked now (they are tried again later). Too dear: it waits for the stock."""
        alone = self.bot_village()
        if self.town_plan < 0 or not alone and self.town_round is not None:
            return None
        it = self.shadow_torch(u) or next((it for it in self.bot_items() if not self._waiting(it)), None)  # step 38
        if it is not None or not alone or self.bot_skill == "easy":
            return it
        return self._plan_brazier() or self._plan_torches() or self._plan_forge() or self._plan_stone()

    def _known(self, kind):
        """The rows of the buildings of this kind the humans remember."""
        from .fang_village import KINDS
        n = KINDS.index(kind)
        return [row for row, _ in self.hrows.values() if row[1] == n]

    def _has(self, kind):
        return bool(self._known(kind))

    def _spot_item(self, kind, r, i):
        spot = self._plan_spot(kind, r, i)
        if spot is None:
            return None
        x, y, f = spot
        it = ("place", kind, x, y, f % 2 == 0)
        return None if self._waiting(it) else it

    def tower_count(self):
        from .fang_vampire import k_v
        ps = list(self._players())
        v = sum(1 for p in ps if p.side == self.VAMPIRES_SIDE)
        h = sum(1 for p in ps if p.side == self.HUMANS_SIDE)
        kv2 = k_v(h, v) >= 2.0
        per = TOWER_P_KV2 if kv2 else TOWER_P
        n = math.ceil(2 * math.pi * self.enclosure_r() / per) + v // 2
        return max(KV2_MIN_TOWERS, n) if kv2 else n

    def _plan_brazier(self):
        """The starter brazier fell and no other one stands."""
        return None if self._has("brazier") else self._spot_item("brazier", 6.0, 5)

    def _plan_torches(self):
        """A starter torch that is gone: back to its place (N13: no dark metre on the wall face)."""
        from .fang import starter_torches
        want = starter_torches(self.s0)
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        r = self.enclosure_r()
        at = [((row[2] + row[4]) / 2, (row[3] + row[5]) / 2) for row in self._known("torch")]
        for k in range(want):
            a = 2 * math.pi * (k + 0.5) / want
            x, y = vx + r * math.cos(a), vy + r * math.sin(a)
            it = ("place", "torch", x, y, True)
            if not any(math.hypot(tx - x, ty - y) <= 2.0 for tx, ty in at) and not self._waiting(it):
                return it
        return None

    def _plan_stone(self):
        """Hard, from day 3: the line in stone where the plan has it, the gate first, then on from it."""
        lay = self.town_lays[self.town_plan]
        if self.day < 3 or self.bot_skill != "hard" or not lay["stone"]:
            return None
        rows = {self._plan_ident(row): row for row, _ in self.hrows.values()}
        for p in lay["pieces"]:
            row = rows.get(fang_plans.ident(p)) if p[0] in fang_plans.WALLS else None
            if row is not None and row[7] == 3 and not row[6] and row[0] not in self._upgrading:
                it = ("upgrade", row[0])
                if not self._waiting(it):
                    return it
        return None

    def plan_cost(self, it):
        from .fang_village import COST, UPGRADE
        if it[0] == "upgrade":
            b = self.buildings.get(it[1])
            return {"stone": UPGRADE[b.kind][0]} if b is not None else {}
        return COST[it[1]]

    def plan_pos(self, it):
        if it[0] == "upgrade":
            b = self.buildings[it[1]]
            return b.cx, b.cy
        return it[2], it[3]

    def plan_do(self, u, it, v=None):
        """Place (or upgrade) the item now, for follower `v` to build (None: the players' pick); a refused spot waits
        (BUSY_S when someone stands there, for a hand of item 12 only the PASS_S of the people's builders: at a gate the water
        carriers go through all day; else RETRY_S). What was placed, True, or False."""
        f = self._f()
        if it[0] == "upgrade":
            b = self.buildings.get(it[1])
            if b is None:
                return False
            self.village_act(u.pid, u, "upgrade", {"t": "upgrade", "b": b.bid})
            if b.bid not in self._upgrading and not b.stone:
                self.plan_wait[it] = self.t + RETRY_S * f
                return False
            return True
        _, kind, x, y, ax, *turn = it
        f_ = turn[0] if turn else None
        why = self.can_place(kind, x, y, along_x=ax, hero=u, owner=u.pid, f=f_)
        if why == "Someone is standing there":
            self._clear_spot(kind, x, y, ax)  # a villager holding on the line steps inside
        if why is not None:
            busy = BUSY_S * f if v is None else PASS_S
            self.plan_wait[it] = self.t + (busy if why == "Someone is standing there" else RETRY_S * f)
            return False
        b = self.place_building(kind, x, y, along_x=ax, pay=True, hero=u, owner=u.pid, f=f_)
        if b is None:
            self.plan_wait[it] = self.t + RETRY_S * f
            return False
        if v is not None:
            self._start_errand(v, ("build", b.bid))
        else:
            self._assign(u, ("build", b.bid), b.cx, b.cy)
        self.shadow_torch_placed(it)
        return b

    def _clear_spot(self, kind, x, y, ax, may=None, pads=None):
        """Who only waits on that spot steps off it: those `may` allows (a bot asks: `bot_may`). `pads`:
        where they don't wait either (else the plan's unbuilt pieces)."""
        may = may or self.bot_may
        x0, y0, x1, y1 = self.footprint(kind, x, y, ax)
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        for v in self.units.values():
            if not may(v):
                continue  # one a player posted there stays: the plan takes another spot or waits
            if v.job and v.job[0] == "hold" and x0 - 1.0 <= v.job[1] <= x1 + 1.0 and \
                    y0 - 1.0 <= v.job[2] <= y1 + 1.0:
                d = math.hypot(v.job[1] - vx, v.job[2] - vy) or 1.0
                v.job = ("hold", *self._walkable(v.job[1] + 3.0 * (vx - v.job[1]) / d, v.job[2] + 3.0 * (vy - v.job[2]) / d))
                if v.post is not None:
                    self._leave_post(v)
            elif v.kind == self.VILLAGER and not v.carry and not v.path and v.mx == 0.0 and v.my == 0.0 and \
                    x0 - 0.5 <= v.x <= x1 + 0.5 and y0 - 0.5 <= v.y <= y1 + 0.5:
                # a worker waiting on the site (bushes picked bare: it waits where it stood) steps off it and waits
                # there; never onto another site the plan still needs (siege pacing fix: the wall closed on 23 of 24)
                v.aside = self._aside_spot(v, (x0, y0, x1, y1), pads)

    def _aside_spot(self, v, fp, pads=None):
        """The nearest walkable spot >= 1 m off the footprint fp and off every one of `pads` (else every unbuilt piece of the plan), near v."""
        pads = [fp] + (pads if pads is not None else [self.footprint(*it[1:5]) for it in self.bot_items()])

        def clear(x, y):
            return all(not (a - 1.0 <= x <= c + 1.0 and b - 1.0 <= y <= d + 1.0) for a, b, c, d in pads)

        best = None
        for r in ASIDE_RINGS:
            for i in range(16):
                a = i * math.pi / 8
                x, y = self._walkable(v.x + r * math.cos(a), v.y + r * math.sin(a))
                if clear(x, y):
                    d = math.hypot(x - v.x, y - v.y)
                    if best is None or d < best[0]:
                        best = (d, x, y)
            if best is not None:
                break
        return best[1:] if best else None

    # ------------------------------------------------------------------------------------------- raids
    def nest_known(self, u):
        """(spot, pieces) of the nest this hero knows best from its own K1 store: a vampire it saw within the nest
        hold radius of a spot (counts as 2: it saw where), else the nest area most evidence pieces it found point at
        (within EV_CONE) and that area's spot the pieces point at best. Spots burnt or raided today are skipped.
        Beside people a trace also wears out (`_trace_spots`)."""
        from .fang_creatures import NEST_HOLD_R
        k = self.knowledge(u.pid)
        spots = [(a_i, (float(s["x"]), float(s["y"]))) for a_i, a in enumerate(self.m["nest_areas"]) for s in a["spots"]]
        spots = [(a, s) for a, s in spots if self.burnt.get(s, -1) <= self.t and (s, self.day) not in self.bot_raided]
        if not spots:
            return None
        worn = not self.bot_village()
        best = None
        for key, e in k.seen.items():
            if e.get("kind") != self.VAMPIRE:
                continue
            for _, s in spots:
                if worn and self._worn((e["t"], clock_day(e["t"], self.speed)), s):
                    continue
                d = math.hypot(e["x"] - s[0], e["y"] - s[1])
                if d <= NEST_HOLD_R and (best is None or d < best[0]):
                    best = (d, s)
        if best is not None:
            return best[1], 2
        count, miss = {}, {}
        for r in k.ev.values():
            ex, ey, deg = r[1] / 10, r[2] / 10, r[4]
            fit = []
            for a, s in self._trace_spots(r, spots) if worn else spots:
                diff = _ang(math.degrees(math.atan2(s[1] - ey, s[0] - ex)), deg)
                if diff <= EV_CONE:
                    fit.append((diff, a, s))
            if not fit:
                continue
            _, area, _ = min(fit)
            count[area] = count.get(area, 0) + 1
            for diff, a, s in fit:
                if a == area:
                    miss[s] = miss.get(s, 0.0) + diff
        if not count:
            return None
        area = max(count, key=lambda a: (count[a], -a))
        s = min((s for a, s in spots if a == area and s in miss), key=lambda s: miss[s])
        return s, count[area]

    def trace_new(self, pid, eid):
        """A hero bot of the village found trace eid: its days count from the first who did."""
        if pid in self.bots:
            self.trace_found.setdefault(eid, (self.t, self.day))

    def _worn(self, found, s):
        """Is nest spot s used up for a trace found then: its second nightfall is past (the night it was found in counts with
        the day before), or the bots saw since that nobody is there?"""
        return self.day > found[1] + 1 or self.day == found[1] + 1 and self.night() or self.nest_empty.get(s, -1.0) >= found[0]

    def _trace_spots(self, r, spots):
        """Of `spots` those trace r (a row of `Knowledge.ev`) still pays for: of the TRACE_SPOTS it points at best."""
        found = self.trace_found.setdefault(r[0], (self.t, self.day))
        ex, ey = r[1] / 10, r[2] / 10
        fit = sorted((d, s) for a in self.m["nest_areas"] for p in a["spots"]
                     if (d := _ang(math.degrees(math.atan2((s := (float(p["x"]), float(p["y"])))[1] - ey, s[0] - ex)), r[4])) <= EV_CONE)
        mine = {s for _, s in fit[:TRACE_SPOTS] if not self._worn(found, s)}
        return [(a, s) for a, s in spots if s in mine]

    def known_vampire_blood(self, u):
        """The max blood of the vampire as this hero can know it: level from the feeds it knows of (bodies it found,
        missing notices it heard; each feed is 1 XP, N6)."""
        from .fang_vampire import level_for_xp
        k = self.knowledge(u.pid)
        feeds = sum(1 for r in k.ev.values() if r[3] == 0) + len({uid for kind, uid in k.news if kind == "missing"})
        return self.vampire_max(level_for_xp(feeds))

    def storm_ok(self, u, party):
        """N12/N17: the 2 best at-the-door totals over STORM_S (hero 120, a soldier its weapon's: axe 98, sword 90,
        pike 75, bow 53.2) x 0.5 in the nest beat the known max blood."""
        from .fang_vampire import DPS
        from .fang_village import storm_total
        tot = sorted((DPS["hero"] * STORM_S if v.kind == self.HERO else storm_total(v.w or "bow", STORM_S) for v in party),
                     reverse=True)
        return sum(tot[:STORM_ATTACKERS]) * 0.5 >= self.known_vampire_blood(u)

    def _raid_time(self, u, spot):
        """Seconds the whole raid needs (there, 20 s burn, back) and the time left before dusk - 30 s."""
        from .fang_bots import BURN_S
        f = self._f()
        spd = self.speed_of(u)
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        need = PATH_SLACK * (math.hypot(spot[0] - u.x, spot[1] - u.y) + math.hypot(spot[0] - vx, spot[1] - vy)) / spd
        if not self.bot_village():
            need += SEARCH_S * f
        return need + BURN_S * f, self.left - RAID_HOME_S * f

    def speed_of(self, u):
        from . import fang_maps
        return fang_maps.unit_speed(u.base, self.speed)

    def bot_raid(self, u) -> bool:
        """The hero bot's raid on a think tick; True while it is busy with one."""
        r = self.bot_raids.get(u.pid)
        if r is None:
            r = self._raid_start(u)
            if r is None:
                return False
        return self._raid_step(u, r)

    def _raid_start(self, u):
        need = RAID_EVIDENCE.get(self.bot_skill)
        if need is None or self.phase != "day":
            return None
        known = self.nest_known(u)
        if known is None or known[1] < need:
            return None
        spot, beside = known[0], not self.bot_village()
        if beside and not self._raid_turn(u, need):
            return None
        t_need, t_left = self._raid_time(u, spot)
        if t_need > t_left:
            return None  # not home by dusk - 30 s: another day
        free = self._raid_free(u)
        if self.bot_skill == "hard" and self.raid_axes(u, free):
            return None  # N17 Hard: 2 axes are being made from workers first (the raid decision is the event)
        if len(free) < RAID_SOLDIERS:
            return None
        fire = beside and self.res["wood"] - BURN_SPARE >= self.bot_keep()["wood"] + self._next_price()
        if beside and not fire and not self.storm_ok(u, [u] + free[:RAID_SOLDIERS]):
            return None  # looked at here, not at the entrance
        if any(v.leader == u.uid for v in self.units.values()):
            self.hold(u)  # its builders go back to work
        party = free[:RAID_SOLDIERS]
        r = {"spot": spot, "soldiers": [v.uid for v in party], "jobs": {v.uid: v.job for v in party}, "mode": "go",
             "t": self.t}
        if beside:
            r["fire"], r["met"], r["day"] = fire, False, self.day
            self.raids_out = (self.day, (self.raids_out[1] if self.raids_out[0] == self.day else 0) + 1)
        self.follow_act(u, {"v": [v.uid for v in party]})  # FC8: the players' act and checks
        self.bot_raids[u.pid] = r
        self.log_event("raid", f"{self.names.get(u.pid, 'A hero')} set out to raid a nest {self.place_name(*spot)}")
        return r

    def _raid_free(self, u):
        """The soldiers by u that a bot may take along: N17: axes first, then the nearest."""
        from .fang_village import COMMAND_R
        return sorted((v for v in self.units.values() if v.kind == self.SOLDIER and self.bot_may(v) and v.post is None
                       and math.hypot(v.x - u.x, v.y - u.y) <= COMMAND_R),
                      key=lambda v: (v.w != "axe", math.hypot(v.x - u.x, v.y - u.y), v.uid))

    def _raid_turn(self, u, need):
        """Beside people: may a raid set out at all, and is it this hero bot's? One at a time, RAIDS_A_DAY, no piece of the wall
        missing that the bots may place and the stock can pay; of the bots at home that know a nest themselves and have
        the time and two soldiers by them the one with the most HP, then the nearest to its spot. A bot alone beside people goes between two pieces."""
        for pid, r in list(self.bot_raids.items()):
            b = self.units.get(self.by_pid.get(pid))
            if r["day"] != self.day and (b is None or not b.alive):
                del self.bot_raids[pid]  # its leader never came home; known by the next day, not the moment he fell (ST-R9)
        if any(r["day"] == self.day for r in self.bot_raids.values()) or self.raids_out[0] == self.day and self.raids_out[1] >= RAIDS_A_DAY[self.bot_skill]:
            return False
        if self.town_plan >= 0 and self.town_round is None and \
                any(not self._waiting(it) and self.bot_pays(it) for it, _ in self._wall_plan()[0]):
            return False
        bots, able = self._hand_bots(), []
        if len(bots) == 1 and any(b.owner == u.pid and not b.done for b in self.buildings.values()):
            return False
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        for b in bots:
            known = self.nest_known(b)
            if known is None or known[1] < need or math.hypot(b.x - vx, b.y - vy) > self.enclosure_r() + HOME_PAD:
                continue
            t_need, t_left = self._raid_time(b, known[0])
            if t_need <= t_left and len(self._raid_free(b)) >= RAID_SOLDIERS:
                able.append((-b.hp, math.hypot(known[0][0] - b.x, known[0][1] - b.y), b.uid))
        return bool(able) and min(able)[2] == u.uid

    def _next_price(self):
        """The wood of the piece of the plan the bots would place next; 0 when all of theirs stand."""
        if self.town_plan < 0:
            return 0
        queue, order = self._wall_plan()
        for it in ([None] if self.wall_first() else []) + list(order):
            it = queue[0][0] if it is None and queue else it
            if it is not None and not self._waiting(it):
                return self.plan_cost(it).get("wood", 0)
        return 0

    def _search_walk(self, u, spot):
        """The two rounds round the spot as strokes: runs of points he can walk straight from one to the next (rock and
        thick wood cut them), only what can be got to from the entrance. By the map alone, never by who is there."""
        nav, (sx, sy) = self.nav, spot
        here, todo = set(), [nav.cell_of(*self._walkable(sx, sy - DOOR_LIP - 1.0))]
        while todo:  # the ground about the spot that is walked to from there
            k = todo.pop()
            if k < 0 or k in here or not nav.walk[k] or math.dist(nav.center(k), spot) > 10.0:
                continue
            here.add(k)
            cx, cy = nav.center(k)
            todo += [nav.cell_of(cx + dx * nav.cell, cy + dy * nav.cell) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]

        def stand(p):  # a corner in a rock or trunk: as near to it as he can stand, if he can touch it from there
            if nav.cell_of(*p) in here and self._free(*p):
                return p
            q = min((nav.center(k) for k in here if self._free(*nav.center(k))), key=lambda c: math.dist(c, p), default=p)
            return q if q != p and math.dist(q, p) <= 1.5 else None

        def clear(a, b):
            if a is None or b is None:
                return False
            n = max(1, math.ceil(math.dist(a, b) / (nav.cell / 4)))
            way = [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]
            return all(nav.cell_of(*p) in here and self._free(*p) for p in way)
        out, at = [], (u.x, u.y)
        for r, n in ROUNDS:
            ring = [stand(p) for p in [(sx + r * math.cos(2 * math.pi * i / n), sy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]]
            if not any(ring):
                continue
            cuts = [i for i in range(n) if not clear(ring[i - 1], ring[i])]
            first = cuts[0] if cuts else min(range(n), key=lambda i: math.dist(ring[i], at))
            strokes = []
            for i in range(n):
                p = ring[(first + i) % n]
                if p is not None:
                    if i and (first + i) % n not in cuts:
                        strokes[-1].append(p)
                    else:
                        strokes.append([p])
            if not cuts:
                strokes[0].append(ring[first])  # all the way round
            elif strokes and math.dist(strokes[-1][-1], at) < math.dist(strokes[0][0], at):
                strokes = [s[::-1] for s in strokes[::-1]]
            out += strokes
            at = out[-1][-1] if out else at
        return out

    def _search(self, u, r) -> bool:
        """Beside people: his walk round the spot; True once both rounds are done."""
        if "walk" not in r:
            r["walk"], r["path"] = self._search_walk(u, r["spot"]), None
            r["none"] = not r["walk"]
        if r["none"]:  # nothing to walk is no search: the time runs out and the spot stays open
            self._halt(u)
            return False
        walk = r["walk"]
        if walk and r["path"] is not None and u.path is r["path"]:  # on a stroke
            walk[0] = list(u.path)
        if walk and not walk[0]:
            walk.pop(0)
        if not walk:
            self._halt(u)
            return True
        if walk and u.path and u.path is r["path"]:
            self._goto(u, *u.dest, repath=math.inf)
        elif math.dist((u.x, u.y), walk[0][0]) > 1.0:
            r["path"] = None
            self._goto(u, *walk[0][0], repath=0.5)
        else:
            if len(walk[0]) > 1:
                walk[0].pop(0)  # by it: within his touch
            u.path, u.preq, u.dest = list(walk[0]), None, walk[0][-1]
            u.navv, u.stuck = self.nav.nav_version, (self.t, len(u.path), math.inf)
            r["path"] = u.path
            self._goto(u, *u.dest, repath=math.inf)
        return False

    def raid_look(self, u):
        """Beside people: did the party see a vampire at the spot? Only what its own eyes see; also while it lays the
        fire or fights (`hero_bot` asks before anything else)."""
        r = self.bot_raids.get(u.pid)
        if r is None or r.get("met", True) or r["mode"] == "go":
            return
        party = [v for v in map(self.units.get, r["soldiers"]) if v is not None and v.alive]
        sx, sy = r["spot"]
        r["met"] = r["met"] or any(
            v.alive and v.kind == self.VAMPIRE and math.hypot(v.x - sx, v.y - sy) <= SHOOT_POST and
            any(self.sees(o, v) or self.revealed(o, v) for o in (u, *party)) for v in self.near(sx, sy, SHOOT_POST))

    def _raid_end(self, u, r):
        for uid in r["soldiers"]:
            v = self.units.get(uid)
            if v is None or not v.alive or v.by_hand or v.leader not in (None, u.uid):
                continue  # a player gave it a job or took it along since
            v.leader, v.errand, v.errands, v.fsteer = None, False, [], None
            v.path, v.preq, v.dest = [], None, None
            job = r["jobs"].get(uid)
            v.job = job if job and job[0] == "hold" else ("hold", v.x, v.y)
            if job and job[0] != "hold" and self._job_ok(job):
                v.job = job
        if r.get("met") is False and r.get("done"):  # both rounds walked to the end, and nobody was there
            self.nest_empty[r["spot"]] = self.t
        self.bot_raided.add((r["spot"], self.day))
        self.bot_raids.pop(u.pid, None)

    def _raid_step(self, u, r) -> bool:
        from .fang_bots import BURN_R, BURN_W, SPARE
        f = self._f()
        sx, sy = r["spot"]
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        home = PATH_SLACK * math.hypot(u.x - vx, u.y - vy) / self.speed_of(u)
        party = [v for i in r["soldiers"] if (v := self.units.get(i)) is not None and v.alive and not v.by_hand
                 and v.leader in (None, u.uid)]  # (one a player gave a job or took along is theirs now)
        if self.phase != "day" or self.left - RAID_HOME_S * f < home or not party:
            self._raid_end(u, r)  # home by dusk - 30 s (or the party is gone)
            return False
        lip = self._walkable(sx, sy - DOOR_LIP - 1.0)
        mode = r["mode"]
        if mode == "go":
            if math.hypot(lip[0] - u.x, lip[1] - u.y) > BURN_R - 1.0:
                self._goto(u, *lip, repath=2.0)
                return True
            self._halt(u)
            if r["fire"] if "fire" in r else self.res["wood"] >= (SPARE if self.bot_village() else self.bot_keep())["wood"] + BURN_SPARE:
                for i, v in enumerate(party):  # within bow range of the shade exit, out in the open
                    v.leader, v.errand, v.fsteer = None, False, None
                    v.path, v.preq, v.dest = [], None, None
                    v.job = ("hold", *self._walkable(lip[0] + (4.0 if i % 2 else -4.0), lip[1] - SHOOT_POST))
                if self.start_burn(u):
                    r["mode"] = "burn"
                    return True
            if self.storm_ok(u, [u] + party):
                r["mode"], r["t"], r["vd"] = "storm", self.t, len(self.vdeaths)
                return True
            self._raid_end(u, r)  # neither: home
            return False
        if mode == "burn":
            if u.act is not None and u.act[0] == "burn":
                return True  # 20 s at the fire (x f)
            if self.burnt.get((sx, sy), -1) > self.t:
                r["mode"], r["t"] = "watch" if self.bot_village() else "search", self.t
                return True
            self._raid_end(u, r)  # the burn broke off
            return False
        if mode == "watch":  # the sleeper is out in the sun: the soldiers shoot, the hero engages what it detects
            if self.t - r["t"] < STORM_LOOK_S * f:
                return True
            self._raid_end(u, r)
            return False
        if mode == "search" or mode == "storm" and "met" in r:  # beside people: two rounds on foot (item 10g point 7)
            done = r["done"] = self._search(u, r)
            if not done and self.t - r["t"] < SEARCH_S * f:
                return True
            if mode == "storm" and len(self.vdeaths) == r["vd"] and all((v.w or "bow") == "bow" for v in party):
                self.log_event("storm", "storm failed: hero + bowman at the door (an axe or sword holds an L3)")
            self._raid_end(u, r)
            return False
        if mode == "storm":  # into the nest: the touch reveals the sleeper, the hero bot's own aggro strikes
            if self.t - r["t"] >= STORM_LOOK_S * f:
                if len(self.vdeaths) == r.get("vd", len(self.vdeaths)) and party and \
                        all((v.w or "bow") == "bow" for v in party):
                    self.log_event("storm", "storm failed: hero + bowman at the door (an axe or sword holds an L3)")
                self._raid_end(u, r)
                return False
            k = int((self.t - r["t"]) / (2.0 * f)) % 4
            a = math.pi / 2 * k
            self._goto(u, *self._walkable(sx + 1.2 * math.cos(a), sy + 1.2 * math.sin(a)), repath=0.5)
            return True
        self._raid_end(u, r)
        return False
