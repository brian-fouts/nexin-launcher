"""Of Fire and Fang, standing targets (docs/arcade/of-fire-and-fang.md "Numbers (ST)", docs/tech ST-R1 to R16; build plan
step 32): a person sets a number once and the village keeps it.

- A target exists only because a person sent the act (ST-R2). Any person of the village may, a fallen one too; the last
  number the server gets stands, also when that person is gone. An all-bot village has none, so nothing here runs in one.
- Once a second one pass fills what is short: lights, soldiers, stocks, village size (`_targets_pass`), through the acts
  and jobs the village has already. It moves only villagers nobody gave a job by hand, and marks none (`Unit.aim`).
- It counts what the village knows: who fell unseen is counted, and never sent (ST-R9).
- `tg` tells the page the numbers and why one isn't met; the counts are in `vc` and `r`."""
import math
from types import SimpleNamespace

from . import fang_maps
from .fang_night import LIT_SPOT
from .fang_repair import LISTED, MEND_NIGHT
from .fang_skills import CARPENTER, MASTER, RANK_STEP, WEAPON_SKILL
from .fang_village import ANIMAL_FOOD, BERRY_BUSH, BURN, CARRY, COST, FOOD_OF, KINDS, LOAD_SKILL, WEAPONS, gather_trip_s, settler_price, upkeep_need

LIGHTS, BOW, SWORD, AXE, PIKE, FOOD, WATER, WOOD, STONE, SIZE = range(10)  # the act's and the wire's `k`
ARMS = {BOW: "bow", SWORD: "sword", AXE: "axe", PIKE: "pike"}
STOCKS = {FOOD: "food", WATER: "water", WOOD: "wood", STONE: "stone"}
STEP = (1, 1, 1, 1, 1, 20, 20, 20, 10, 1)
STOCK_CAP = {FOOD: 400, WATER: 400, WOOD: 400, STONE: 200}

# why a target isn't met (the wire's codes; the page has the words)
MET, ON_IT, NOBODY, NO_WOOD, NO_STONE, FEED_FIRST, DAWN, FEW_GATHER, FULL, NO_HOUSE, NOTHING, FORGING, NO_WATER, NO_FOOD, \
    BARREN, PLAN_FIRST, SAVE_FOOD, SAVE_WATER, KEEP_FOOD = range(19)
SHORT_OF = {"wood": NO_WOOD, "stone": NO_STONE}

SEND_S = 1.0  # `tg` at most this often on a change
BEAT_AT = 72  # ... and at this tick of every 80 (4 s)
PASS_AT = 13  # the pass's tick of every 20 (ST-R4)
WAIT_TICKS = 3  # ... at most this much later when the repairs or the plan had theirs in it
MOVES = 4  # villagers sent in one pass (ST-C1)
ARMING = 4  # on their way to a weapon at once
CREW = 2  # villagers at the lights at once
REST_S = 30.0  # x f: who was placed or let go is left alone this long (lights may); the size target sends one this often
CODE_S = 2.0  # x f: a reason shows once it held this long
OVER = 24  # a stock fills this far past its number: two loads
TRIP = 36  # units one villager is counted for: three loads
DAY_LOAD = 60  # units a villager brings in a day, counted low
HUNT_DAY = 36  # food a hunter brings in a day, and what one herd's spare animals give in one
STORE_DAYS = 10  # D2: a store that carries what a day's gathering lacks for so many days counts
HUNT_S0 = 24  # one more such herd for every so many of the starting size
STORE_SENT = 2  # villagers the size target sends a day for one good because the store is short
STORE_LAST_S = 45.0  # x f: ... none later than this before the recall
EDIT_S = 2.0  # one line a player and target this often (ST-R12)
EDITS_A_S = 2  # ... and this many a second for the whole team
STUCK = (NOBODY, NO_WOOD, NO_STONE, FEED_FIRST, FEW_GATHER, NO_HOUSE, NOTHING, NO_WATER, NO_FOOD, BARREN)  # reasons a player hears of
STUCK_S = 20.0  # x f: after this long the one who set it hears it, once a target a day
PLACES = 32  # fallen lights remembered
WORK_GOOD = {**FOOD_OF, "hunt": "food"}  # the kind of a day job -> its good


class Targets:
    """Mixin for `fang.Game` (needs fang_village.Village, fang_night.DuskReturn, fang_repair.Repairs, fang_skills.Skills
    and fang_forge.Forge)."""

    def _targets_init(self):
        self.targets = {}  # k -> the number wanted; only what is on
        self.target_by = {}  # k -> the player who set it last
        self.target_code = {}  # k -> why it isn't met, as the page shows it
        self._tg_next = {}  # k -> (another code, since when)
        self._tg_on = False  # a target is on, or one that is off still holds somebody
        self._tg_due = -1  # the pass's own tick while it waits, else -1
        self._tg_fill = set()  # the stocks being filled: from under the number to OVER past it
        self.light_sites = set()  # unfinished sites the lights target paid
        self._light_places = []  # (kind, x, y, f, owner, the plan's name for it) of lights the village saw gone
        self._light_crew = []  # who is at a light for the target
        self._tg, self._tg_t, self._tg_sent, self._tg_tick = [], -1e9, 0, -1  # `tg`: last out, when, in which tick, looked at in
        self._edit_wait = {}  # (player, k) -> [the number before, the number now]: edit lines still to be said, in order
        self._edit_last = {}  # (player, k) -> when its last line went out
        self._edit_ts = []  # when the team's last lines went out
        self._tg_stuck = {}  # k -> since when it is stuck on a reason of STUCK
        self._size_sent = -1e9  # when the size target last sent somebody for food or water
        self._store_sent = {}  # good -> (day, how many it sent that day because the store was short)
        self._tg_line = (None, [])  # (what it was worked out for, [(the place of a missing piece of the wall, its wood)])
        self._spare = (0, -1e9)  # who can be spared (`vc`), when it was worked out
        self._tg_said = set()  # (k, day): the setter was told
        self._tg_first = set()  # players whose next view has it
        self.tg_passes = 0  # tests

    # ------------------------------------------------------------------------------------------- the act (ST-R1, R13)
    def target_cap(self, k):
        """The most a target of kind k may ask for."""
        return 1 if k == LIGHTS else STOCK_CAP.get(k, self.vcap)

    def target_act(self, pid, u, msg):
        """{t:"target", k, n}: person pid of the village wants n of kind k, 0 for no target. Too much is the most there
        is, a number between two steps the lower one. Anything else is a silent no-op."""
        k, n = msg.get("k"), msg.get("n")
        if type(k) is not int or type(n) is not int or not 0 <= k < len(STEP) or u.side != self.HUMANS_SIDE or \
                not self._follow_rate_ok(pid):
            return
        self._set_target(pid, k, max(0, min(n, self.target_cap(k))) // STEP[k] * STEP[k])

    def _set_target(self, pid, k, n):
        was = self.targets.get(k, 0)
        if n == was:
            return
        if n:
            self.targets[k], self.target_by[k] = n, pid
            self.target_code.setdefault(k, ON_IT)
        else:
            for d in (self.targets, self.target_by, self.target_code, self._tg_next):
                d.pop(k, None)
        self._tell_edit(pid, k, was, n)
        self._tg_stuck.pop(k, None)
        self._tg_fill.discard(k)
        self._tg_on = True  # when the last one went, for as long as somebody is held
        if k == LIGHTS:
            self.mend_rebuild()

    def stock_target(self, good):
        """How much of `good` a person wants kept (a settler's price leaves it)."""
        return next((self.targets.get(k, 0) for k, g in STOCKS.items() if g == good), 0)

    # ------------------------------------------------------------------------------------------- who works for one (ST-R6)
    def aim_off(self, v, light=False):
        """v works for no target any more (`light`: only when it was the lights'). One at a light has its job from before
        again; a stock's keeps what it does."""
        if v.aim is None or light and v.aim != LIGHTS:
            return
        if self.at_light(v):
            v.job = self._mend_base_job(v)
            v.mend_base = None
            v.path, v.preq, v.dest = [], None, None
        v.aim, v.aim_t = None, self.t

    def light_crew(self):
        """The living who mend a light for the target (their claims: fang_repair)."""
        if self._light_crew:
            self._light_crew = [v for v in self._light_crew if v.alive and v.aim == LIGHTS]
        return [v for v in self._light_crew if v.job and v.job[0] == "repair"]

    def lights_first(self):
        return LIGHTS in self.targets

    @staticmethod
    def light_whole(row):
        """Does the light of this remembered row stand whole: not on the repair list?"""
        return row[8] > LISTED

    def light_rate(self):
        return MEND_NIGHT if self.night() else 1.0

    def at_light(self, v):
        """The repair or the site v is at for the lights target, else None."""
        return v.job if v.aim == LIGHTS and v.job and v.job[0] in ("repair", "build") else None

    def light_work_lit(self, job):
        """Does whoever is at this repair or this site stand in the light?"""
        if job[0] == "repair":
            return self.mend_lit(job[1])
        b = self.buildings.get(job[1])
        return b is not None and self.spot_light(b.cx, b.cy) >= LIT_SPOT

    def light_built(self, u, b, think):
        """u's site for the lights is done or gone, or lies in the dark at night: it goes back to its job. True then."""
        if (b is None and self.lost_known(u.job[1]) is None) or b is not None and b.done or \
                think and self.night() and not self.light_work_lit(u.job):
            self._mend_home(u)
            return True
        return False

    def light_gone(self, bid, row):
        """The village saw that building `bid` is gone. A light that fell is remembered, a person's own work isn't."""
        kind = KINDS[row[1]]
        if kind not in BURN or row[7] != 3 and bid not in self.light_sites or bid in self.plan_tears or self.bot_village():
            return
        b = self.lost_builds.get(bid)
        self._light_places.append((kind, (row[2] + row[4]) / 2, (row[3] + row[5]) / 2, row[9],
                                   b.owner if b is not None else None, self._plan_ident(row)))
        del self._light_places[:-PLACES]

    # ------------------------------------------------------------------------------------------- the pass (ST-R4, R5)
    def _targets_tick(self):
        """Once a tick while a target is on, after the repairs and the plan."""
        if self.tick_no % 20 == PASS_AT:
            self._tg_due = self.tick_no
        if self._tg_due < 0 or self.t in (self._mend_last, self._plan_last) and self.tick_no - self._tg_due < WAIT_TICKS:
            return
        self._tg_due = -1
        self._targets_pass()

    def _targets_pass(self):
        """One walk over the village as it knows itself, then each target in the owner's order: lights, soldiers, stocks,
        size. One that can't move is passed over; what it is short of, the later ones don't spend."""
        self.tg_passes += 1
        p = self._town_count()
        if p.arming and not p.house and self._arms_end(p):
            p = self._town_count()
        wants = {k: self.targets[k] for k in STOCKS if k in self.targets}
        lamps = self.lamp_wood() if LIGHTS in self.targets else 0
        dark_soon = self.res["wood"] < lamps  # tonight's lamps first of all the stocks
        if lamps:
            wants[WOOD] = max(wants.get(WOOD, 0), lamps)
        for k in STOCKS:
            have = self.res[STOCKS[k]]
            if k not in wants or have >= wants[k] + OVER:
                self._tg_fill.discard(k)
            elif have < wants[k]:
                self._tg_fill.add(k)
        p.wants = {k: n for k, n in wants.items() if self.res[STOCKS[k]] < n}
        p.most = max(p.most, len(p.wants))
        self._stocks_free(p)
        codes = {}
        if LIGHTS in self.targets:
            codes[LIGHTS] = self._fill_lights(p)
        for k in sorted((k for k in ARMS if k in self.targets), key=lambda k: (p.have[k] / self.targets[k], k)):
            codes[k] = self._fill_soldiers(p, k)
        p.share = {k: self.res[STOCKS[k]] / n for k, n in wants.items()}
        order = sorted(wants, key=lambda k: (not (k == WOOD and dark_soon), p.share[k], k))
        first = {k: self._first_at(p, k) for k in order if k in p.wants}  # one each before anybody gets two
        for k in order:
            codes[k] = self._fill_stock(p, k, first[k]) if k in first else MET
            if codes[k] == ON_IT and k in (WOOD, STONE) and self._on_good(p, STOCKS[k]) and self._bots_build():
                codes[k] = PLAN_FIRST
        if SIZE in self.targets:
            codes[SIZE] = self._fill_size(p)
        for k in self.targets:
            self._target_says(k, codes[k])
            self._target_waits(p, k)
        self._tg_on = bool(self.targets) or any(v.aim is not None for v in p.town)

    def _arms_end(self, p):
        """They know that no storehouse is left: the targets' recruits go back to work, and what they had taken comes back.
        True when there were any."""
        vs = [v for v in p.town if v.aim in ARMS and v.uid in self._arming]
        for v in vs:
            v.errand, v.errands = False, []
            v.job, v.path, v.preq, v.dest = self.default_job(v), [], None, None
            v.aim, v.aim_t = None, self.t
        self._arm_refunds()
        return bool(vs)

    def _town_count(self):
        """Everything the ten targets read, from one look at each of the townspeople: who fell unseen is among them until
        the village knows, in the counts alone."""
        p = SimpleNamespace(town=self._townspeople(), have=[0] * 5, on={}, at={}, lent={}, work={}, may=[], gone=None, gave=False,
                            held=0, hold={}, share={}, crew=[], arming=0, left=MOVES, line=None, save=set(), wants={}, rest=self._dusk is not None)
        bots = {self.by_pid[pid] for pid in self.bots if pid in self.by_pid}
        at = {w: k for k, w in ARMS.items()}
        f = self._f()
        for v in p.town:
            arm = self._arming.get(v.uid)
            if arm is not None:
                p.have[at[arm[0]]] += 1
                p.arming += arm[1] is None
            elif v.kind == self.SOLDIER:
                p.have[at[v.w or "bow"]] += 1
            if v.kind != self.VILLAGER:
                continue
            work = p.work[v.uid] = self._work_of(v)
            p.on[work] = p.on.get(work, 0) + 1
            if v.prev and (v.leader in bots or v.leader is None and v.errand and self._at_bots_site(v)):
                # a bot borrowed him, or let him go and he still finishes its site: he counts at the job he goes back to
                work = self._job_work(v.prev)
                p.lent[work] = p.lent.get(work, 0) + 1
            if v.forge is None and not v.plan:  # (one with such an order isn't at the job he had before)
                p.at[work] = p.at.get(work, 0) + 1
            if v.aim == LIGHTS:
                p.crew.append(v)
            elif v.aim in STOCKS:
                p.held += 1
                p.hold[v.aim] = p.hold.get(v.aim, 0) + 1
            if self.may_aim(v) and not v.mend:
                p.may.append(v)
        p.most = -(-len(p.may) // 2)  # all stocks together (and one for each short one: `_targets_pass`)
        people = len(p.town) + sum(1 for uid in self.by_pid.values()
                                   if (h := self.units.get(uid)) is not None and h.alive and h.side == self.HUMANS_SIDE)
        p.need = upkeep_need(people)
        p.day_need = {**upkeep_need(people + self.settlers), "wood": max(1, self.lights_burn())}  # D: a whole day's
        p.keep = 2 + math.ceil(self.s0 / 12)  # K: gatherers and hunters arming leaves
        fall = self._night_times()[1]
        p.day = max(0.0, fall - self.t) / (fang_maps.DAY_S * f)  # the share of the day that is left
        bushes = [n["amt"] for n in self.nodes if n["kind"] == "berries"]
        p.berries = sum(bushes)
        p.grown = BERRY_BUSH * min(len(bushes), math.ceil(1.5 * self.s0 / BERRY_BUSH))  # what they bear at a dawn
        p.game = HUNT_DAY * max(1, self.s0 // HUNT_S0)
        if not self._herds_left():
            # what they brought home since dawn or have on the way: a herd that is gone gives none tomorrow
            coming = sum(1 for v in p.town if v.carry and v.carry[0] == "meat" or
                         any(j and j[0] == "hunt" and len(j) > 3 for j in (v.job, v.prev)))
            p.game = min(p.game, self.meat_day + ANIMAL_FOOD * coming)
        homes = [r[0] for r, _ in self.hrows.values() if KINDS[r[1]] == "storehouse" and r[7] == 3]
        p.house = bool(homes)
        p.towers = sum(KINDS[r[1]] == "tower" and r[7] == 3 for r, _ in self.hrows.values())
        first = min(homes) if homes else None
        p.door = (self.buildings.get(first) or self.lost_known(first)).door if homes else None  # also of one lost unseen (ST-R9)
        p.night_door = None  # is the door lit or walled in: worked out when first asked for
        return p

    def _at_bots_site(self, v):
        if not v.job or v.job[0] != "build":
            return False
        b = self.buildings.get(v.job[1]) or self.lost_known(v.job[1])
        return b is not None and b.owner in self.bots

    # ------------------------------------------------------------------------------------------- who goes (Numbers 2, 3)
    def _on_good(self, p, good):
        """How many gather it now (not one a bot borrowed)."""
        return sum(n - p.lent.get(w, 0) for w, n in p.at.items() if WORK_GOOD.get(w) == good)

    @staticmethod
    def _moves(p, was, now):
        """One goes from work `was` to work `now` (None: to none), in the counts."""
        for on in (p.on, p.at):
            if was is not None:
                on[was] -= 1
            if now is not None:
                on[now] = on.get(now, 0) + 1

    @staticmethod
    def _day_brings(p, good, less=None):
        """D: what those at `good` bring in a day, without one whose work is `less`."""
        def at(work):
            return p.at.get(work, 0) - (work == less)
        if good == "food":
            return min(DAY_LOAD * at("berries"), p.grown) + min(HUNT_DAY * at("hunt"), p.game)
        return DAY_LOAD * at(good)

    def _day_lacks(self, p, good, less=None, more=0, pays=0):
        """Why the days to come can't do without: None when a day still brings what it needs of `good` (D), or the store, with
        `pays` paid, carries what is missing for STORE_DAYS (D2: hunters count nothing there, the herds may be gone tomorrow).
        `less`: without one whose work that is; `more`: what those bought now need of it too."""
        need = p.day_need[good] + more
        if self._day_brings(p, good, less) >= need:
            return None
        if good == "wood":
            return FEW_GATHER
        there = sum(n for w, n in p.at.items() if WORK_GOOD.get(w) == good) - (less is not None)
        sure = min(DAY_LOAD * (p.at.get("berries", 0) - (less == "berries")), p.grown) if good == "food" else DAY_LOAD * there
        if (less is None or there > 0) and self.res[good] - pays >= need + STORE_DAYS * max(0, need - sure):
            return None
        if good == "water":
            return NO_WATER
        return BARREN if p.grown + p.game < need else NO_FOOD  # not even a whole day with everybody at it

    def _leave_lacks(self, p, work):
        """`_day_lacks` were one at `work` to leave it; the last one at the water or the food never may."""
        good = WORK_GOOD.get(work)
        return self._day_lacks(p, good, work) if good in p.day_need else None

    def _keeps(self, p, v, arm):
        """Why the village can't spare v from what it does, or None: K while arming, tonight's food and water by day, and
        by day and night what the days after need of food, water and wood (D, D2)."""
        work = p.work[v.uid]
        if arm and work in WORK_GOOD and sum(n for w, n in p.at.items() if w in WORK_GOOD) <= p.keep:
            return FEW_GATHER
        return self._needed(p, work)

    def _needed(self, p, work):
        """`_keeps` for one at `work`, but for K."""
        good = WORK_GOOD.get(work)
        if good is None:
            return None
        if good in p.need and p.day > 0:
            each = DAY_LOAD * p.day
            if good == "food":
                hunts = work == "hunt"
                come = min(each * (p.at.get("berries", 0) - (not hunts)), p.berries) + each * (p.at.get("hunt", 0) - hunts)
            else:
                come = each * (p.at.get(good, 0) - 1)
            if self.res[good] + come < p.need[good]:
                return FEED_FIRST
        return self._leave_lacks(p, work)

    def spare_count(self):
        """How many villagers can really be spared (`vc`): nobody a person gave a job, a target holds or a bot has, and of those
        at the food, the water and the wood as many as could leave one after the other (U, D, D2). Worked out once a second."""
        if self.t - self._spare[1] >= 1.0 - 1e-6:
            p = self._town_count()
            at, n = {}, 0
            for v in p.may:
                if v.aim is None and not (v.job and v.job[0] in ("build", "teardown")):
                    work = p.work[v.uid]
                    at[work] = at.get(work, 0) + 1
            for works in (("water",), ("wood",), ("berries", "hunt")):
                while True:
                    go = [w for w in works if at.get(w) and self._needed(p, w) is None]
                    if not go:
                        break
                    w = go[0] if len(go) == 1 else max(go, key=lambda w: self._day_brings(p, "food", w))  # who is missed least
                    at[w] -= 1
                    p.at[w] -= 1
                    n += 1
                for w in works:
                    at.pop(w, None)
            self._spare = (n + sum(at.values()), self.t)
        return self._spare[0]

    def _held_at(self, p, v, k, goal):
        """`_keeps`, or "" where a stock's or the size target's pick passes over v's work: that very good, or one that is
        short itself."""
        if goal:
            good = WORK_GOOD.get(p.work[v.uid])
            other = next((o for o in p.wants if STOCKS[o] == good), None)
            if good == goal or other is not None and self._on_good(p, good) <= self._crew_for(p, other):
                return ""
        return self._keeps(p, v, k in ARMS)

    def _pick(self, p, k, skill, x, y, goal=None, give=None):
        """(villager, None) to send for target k, the best at `skill` near x, y; or (None, why nobody goes). No code (None)
        when only one who can't come any more would have gone: the village doesn't know, so the reason stays. `goal`: the
        good he is to gather, a stock target's or what the size target sends for. `give`: one of those the stock target `give`
        holds, and nobody else."""
        goal = goal or STOCKS.get(k)
        best, why = None, set()
        held = {}  # work -> does something hold everybody at it back
        works, placed, rest = p.work, self.t - REST_S * self._f() + 1e-9, p.rest
        for v in p.may:
            if k != LIGHTS:
                if v.aim != give if give is not None else v.aim is not None and (goal or v.aim == LIGHTS):
                    continue
                work = works[v.uid]
                stop = held.get(work)
                if stop is None:
                    stop = self._held_at(p, v, k, goal) if give is None else self._needed(p, work)
                    if stop:
                        why.add(stop)
                    stop = held[work] = stop is not None
                if stop:
                    continue
                if rest and not self._in_for_night(p, v):
                    why.add(DAWN)
                    continue
                if v.aim_t > placed:
                    why.add(ON_IT)
                    continue
            elif v.aim == LIGHTS:
                continue
            if not self._mend_free(v) or v.job and v.job[0] in ("build", "teardown"):
                why.add(ON_IT)  # home with its load in a moment, or at a bot's site
                continue
            other = v.title and v.title % MASTER - 1 != skill
            rank = (bool(other), -int((v.sk[skill] if skill is not None else 0.0) / RANK_STEP + 1e-9),
                    math.hypot(v.x - x, v.y - y), v.uid)
            if best is None or rank < best[0]:
                best = (rank, v)
        if best is not None:
            v = best[1]
            if self.units.get(v.uid) is v:
                return v, None
            p.gone = v
            live = [w for w in p.may if self.units.get(w.uid) is w]
            if len(live) < len(p.may):  # the next best of the living
                may, p.may = p.may, live
                v, _ = self._pick(p, k, skill, x, y, goal, give)
                p.may = may
                return v, None
        return None, next((c for c in (ON_IT, FEW_GATHER, FEED_FIRST, NO_WATER, NO_FOOD, BARREN, DAWN) if c in why), NOBODY)

    def _given(self, p, k, skill, x, y, goal):
        """`_pick` when nobody else can go: the stock target that holds the most, two at least, gives one up. One a pass. A code
        only where it says more than that nobody can go: ON_IT, one will in a moment."""
        most = max((o for o, n in p.hold.items() if n > 1 and STOCKS[o] != goal), key=lambda o: (p.hold[o], p.share.get(o, 0), -o), default=None)
        if most is None:
            return None, NOBODY
        if p.gave or p.left <= 0:
            return None, ON_IT
        v, why = self._pick(p, k, skill, x, y, goal, most)
        p.gave = v is not None or why is None
        return v, why if why in (None, ON_IT) else NOBODY

    def _sent(self, p, v, k):
        """v goes to work for target k now (its new job comes next)."""
        self._moves(p, p.work[v.uid], None)
        if v.aim in STOCKS:
            p.held -= 1
            p.hold[v.aim] -= 1
        p.may.remove(v)
        p.left -= 1
        v.aim, v.aim_t = k, self.t

    def _in_for_night(self, p, v):
        """From the recall to dawn: v and the storehouse's door both in the light, or both inside the finished wall."""
        if v.uid not in self.dusk_jobs or p.door is None:
            return False
        if p.night_door is None:
            town = self.wall_inside()
            p.night_door = (town, self.nav.cell_of(*p.door), self.spot_light(*p.door) >= LIT_SPOT)
        town, door, door_lit = p.night_door
        return town is not None and door in town.cells and self.nav.cell_of(v.x, v.y) in town.cells or \
            door_lit and self.spot_light(v.x, v.y) >= LIT_SPOT

    def _stocks_free(self, p):
        """Stocks that are full, or no target any more, give their villagers the village's default work; the lights
        target's go back to their job when it is off. Whoever the days to come can't do without there (D, D2) stays at that work, and is no
        target's any more. Berries all picked: the food target's hunt."""
        for v in p.town:
            k = v.aim
            if k is None:
                continue
            if k == LIGHTS:
                if LIGHTS not in self.targets:
                    self.aim_off(v)
                    was, p.work[v.uid] = p.work[v.uid], self._work_of(v)
                    if p.work[v.uid] != was:
                        self._moves(p, was, p.work[v.uid])
            elif k in STOCKS:
                if self.butchers(v):
                    continue  # it brings that one home first
                saved = v.uid in self.dusk_jobs
                now = self.dusk_jobs[v.uid] if saved else v.job
                work = self._work_of(v)
                if k in self._tg_fill:
                    if k != FOOD or work != "berries" or p.berries or v.carry or not self._herds_left():
                        continue
                    job = ("hunt", None, True)
                else:
                    self.aim_off(v)
                    p.held -= 1
                    p.hold[k] -= 1
                    if self._leave_lacks(p, work) is not None:
                        continue
                    p.on[work] -= 1
                    job = self.default_job(v, p.on)
                    p.on[work] += 1
                    if now and now[:2] == job[:2]:
                        continue
                if saved:
                    self.dusk_jobs[v.uid] = job
                else:
                    v.job = job
                    v.path, v.preq, v.dest = [], None, None
                p.work[v.uid] = self._work_of(v)
                self._moves(p, work, p.work[v.uid])

    # ------------------------------------------------------------------------------------------- each kind (Numbers 4)
    def _lacks(self, p, cost, have):
        """The code of the first good `have(good)` can't cover, or None. Later targets leave what is short alone."""
        out = [g for g, n in cost.items() if g in p.save or have(g) < n]
        p.save.update(out)
        return SHORT_OF[out[0]] if out else None

    def _fill_lights(self, p):
        """Hurt lights, sites of its own, then the places of fallen ones: at most CREW villagers at once."""
        self._light_crew = [v for v in p.crew if self.units.get(v.uid) is v]
        self.light_sites = {b for b in self.light_sites if b in self.hrows and self.hrows[b][0][7] < 3}
        taken = set(self._mend_claims()) | {v.job[1] for v in p.crew if v.job}
        todo = [("repair", bid) for rank, _, bid in self.mend_list if rank < 0]
        todo += [("build", bid) for bid in sorted(self.light_sites)]
        todo += [("place", at) for at in self._places_open()]
        code = None
        for work, at in todo:
            if at in taken:
                code = ON_IT
                continue
            if len(p.crew) >= CREW or p.left <= 0:
                code = code or ON_IT
                break
            why, (x, y) = self._light_can(p, work, at)
            v = None
            if why is None:
                v, why = self._pick(p, LIGHTS, CARPENTER, x, y)
                if v is None and why is None:
                    return None
            if v is None:
                code = code or why
                continue
            if work == "place":
                kind, x, y, f, owner, _ = at
                b = self.place_building(kind, x, y, f=f, owner=owner, pay=True, light=True)
                self._light_places.remove(at)
                if b is None:
                    continue
                work, at = "build", b.bid
            self._sent(p, v, LIGHTS)
            self._mend_send(v, at, work)
            p.crew.append(v)
            self._light_crew.append(v)
            code = ON_IT
        if code is None and self.night() and any(lt is not None and not lt[3] and row[7] == 3 for row, lt in self.hrows.values()):
            return DAWN  # dark for want of wood at dusk
        return code or MET

    def _light_can(self, p, work, at):
        """(why nobody goes there now or None, the spot)."""
        if work == "repair":
            row = self.hrows[at][0]
            spot = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
            why = self._mend_block(at, p.rest)
            if why is None or why == "whole":
                return (None if why is None else ON_IT), spot
            if why in ("wait", "stand", "rest"):
                return ON_IT, spot
            if why == "dark":
                return DAWN, spot
            return self._lacks(p, self._mend_needs(at, row), self._mend_stock) or ON_IT, spot
        if work == "build":
            row = self.hrows[at][0]
            spot = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
        else:
            spot = at[1], at[2]
        if p.rest and self.spot_light(*spot) < LIT_SPOT:
            return DAWN, spot
        if work == "place":
            tonight = BURN[at[0]] if self._burn_paid_day != self.day else 0
            why = self._lacks(p, COST[at[0]], lambda g: self._mend_stock(g) - (tonight if g == "wood" else 0))
            if why is not None:
                return why, spot
            why = self.can_place(at[0], *spot, f=at[3])
            if why is not None:
                if why.code != "occupied":
                    self._light_places.remove(at)  # the spot has another use by now
                return ON_IT, spot
        return None, spot

    def _places_open(self):
        """The fallen lights' places nothing the village knows stands on, and nobody had cleared."""
        if self._light_places:
            rows = [r for r, _ in self.hrows.values()]
            self._light_places = [
                at for at in self._light_places if at[5] not in self.town_out and
                not any(r[2] < at[1] < r[4] and r[3] < at[2] < r[5] for r in rows)]
        return list(self._light_places)

    def _fill_soldiers(self, p, k):
        """Villagers take up weapon k: off the rack, else from the forge that makes it now, else at the full price."""
        w, n = ARMS[k], self.targets[k]
        while p.have[k] < n:
            if not p.house:
                return NO_HOUSE
            if p.left <= 0 or p.arming >= ARMING:
                return ON_IT
            if not self.rack[w]:
                if self._forge_makes(w):
                    return DAWN if p.rest else FORGING
                wood, stone = self.plan_reserve()
                keep = {"wood": wood, "stone": stone}
                if not (k == BOW and p.have[k] < p.towers) and \
                        self.res["wood"] - WEAPONS[w]["cost"].get("wood", 0) < wood + self._line_wood(p) and self._line_wood(p):
                    return PLAN_FIRST
                why = self._lacks(p, WEAPONS[w]["cost"], lambda g: self.res[g] - keep.get(g, 0))
                if why is not None:
                    return why
            v, why = self._pick(p, k, WEAPON_SKILL[w], *p.door)
            if v is None:
                return why
            src = self._arm_take(w)
            self._sent(p, v, k)
            self.night_ordered(v)
            self._start_arm(v, w, None, src, then=self._by_storehouse(v))
            p.have[k] += 1
            p.arming += 1
        return MET

    def _line_wood(self, p):
        """What stays for the wall before a soldier target pays (item 10e): the wood of every piece of the plan's line that is
        missing and has no paid site, as they remember it, by day while somebody builds it. Before the first vote is decided
        the last plan's line stands for all three: they share it, but for a second gate."""
        if p.line is None:
            p.line = 0
            if not p.rest and not self.night() and (self._people_hands() or self.bot_skill != "easy" and any(
                    self._side_of(pid) == self.HUMANS_SIDE for pid in self.bots)):
                key = (self.hknown_ver, self.town_ver, self.town_plan)
                if self._tg_line[0] != key:
                    known = {self._plan_ident(row) for row, _ in self.hrows.values()}
                    rows = [row for row, _ in self.hrows.values()]
                    left = [(tuple(e[2]), COST[e[0][0]]["wood"]) for e in self._plan_pieces()
                            if e[1][0] == "line" and e[1] not in known and e[1] not in self.town_out and
                            self._in_its_place(self._piece_item(e), rows) is None]  # no bot can build one a person's building is in
                    self._tg_line = (key, left)
                p.line = sum(wood for at, wood in self._tg_line[1] if at not in self.stuck)  # nor where somebody stands on their word
                if p.line and not self._people_hands():  # a bot pays a piece only with this much there: with a few missing it is more
                    p.line = max(p.line, self.bot_keep()["wood"] + COST["wall"]["wood"] - self.plan_reserve()[0])
        return p.line

    def _forge_makes(self, w):
        """Is weapon w on an anvil, or next on one: a smith is at that forge as far as they know, and it can pay?"""
        return self.forge_make == w and any(
            self._smith_known(s) is not None and (s.begun[0] == w if s.begun is not None else self._forge_can(s))
            for s in self.smithies.values())

    def _crew_for(self, p, k):
        """How many villagers stock k wants while it is short."""
        return math.ceil(max(0, p.wants.get(k, 0) - self.res[STOCKS[k]]) / TRIP)

    def _herds_left(self):
        """As far as the village knows: until one who went hunting found nothing, and again from the next dawn."""
        return not self._no_game

    def _stock_job(self, p, k):
        """The job that fills stock k, or None: nothing left to gather."""
        if k == STONE:
            node = self.quarry_node()
        elif k == FOOD and not p.berries:
            return ("hunt", None, True) if self._herds_left() else None
        else:
            node = self._nearest_node("berries" if k == FOOD else STOCKS[k], *p.door)
        return ("gather", node["i"]) if node is not None else None

    def _stock_goes(self, p, k, job, given=False):
        """Sends one villager to stock k's `job`: ON_IT, or why nobody goes (None: as `_pick`). `given`: one may be taken from
        another stock target, because nobody is at this one."""
        good = STOCKS[k]
        at = self.nodes[job[1]] if job[0] == "gather" else None
        how = LOAD_SKILL.get({"food": "berries" if at else "meat"}.get(good, good)), *((at["x"], at["y"]) if at else p.door)
        if p.left <= 0:
            return ON_IT
        v, why = (None, NOBODY) if p.held >= p.most else self._pick(p, k, *how)
        if v is None and given and why is not None:
            v, code = self._given(p, k, *how, good)
            why = why if code == NOBODY else code
        if v is None:
            return why
        self._sent(p, v, k)
        v.job = job
        v.path, v.preq, v.dest = [], None, None
        self._moves(p, None, self._work_of(v))
        p.held += 1
        p.hold[k] = p.hold.get(k, 0) + 1
        return ON_IT

    def _first_at(self, p, k):
        """(the job that fills short stock k or None, the code that settles it or None): a stock nobody is at gets its first."""
        if p.rest:
            return None, DAWN
        if not p.house:
            return None, NO_HOUSE
        job = self._stock_job(p, k)
        if job is None:
            return None, NOTHING
        if self._on_good(p, STOCKS[k]) > 0:
            return job, None
        code = self._stock_goes(p, k, job, given=True)
        return (job, None) if code == ON_IT and self._on_good(p, STOCKS[k]) else (None, code)

    def _fill_stock(self, p, k, first):
        """The rest of the villagers short stock k wants, `first` what `_first_at` said."""
        job, code = first
        if job is None:
            return code
        for _ in range(self._crew_for(p, k) - self._on_good(p, STOCKS[k])):
            if p.held >= p.most or self._stock_goes(p, k, job) != ON_IT or p.left <= 0:
                break
        return ON_IT

    def _bots_build(self):
        """Do bots beside the people spend on the voted plan now: a piece they may place is missing, as the village knows it?"""
        return self.town_plan >= 0 and self.town_round is None and not self.night() and \
            any(self._side_of(pid) == self.HUMANS_SIDE for pid in self.bots) and bool(self.bot_items())

    def _fill_size(self, p):
        """One settler, while food and water still cover the next dawn and their own targets after paying, and a day of both,
        or a full store, feeds everybody, the settlers bought and this one too (D, D2). Where more hands would mend that, one
        villager goes for food or water first; where only the store is short, too, if what comes in today leaves it short."""
        strength = self.townsfolk_known() + self.settlers
        if strength >= self.targets[SIZE]:
            return MET
        if strength >= self.vcap:
            return FULL
        price = settler_price(strength, self.s0)
        keep = {g: max(n, self.stock_target(g)) for g, n in p.need.items()}
        why = None
        for good, n in sorted(upkeep_need(1).items(), reverse=True):  # water first
            why = why or self._day_lacks(p, good, more=n, pays=price.get(good, 0))
        if why is not None:
            if why not in (NO_WATER, NO_FOOD):
                return why
            code = self._send_for(p, "water" if why == NO_WATER else "food")
            return why if code == NOBODY else code
        short = {g: price.get(g, 0) + n - self.res[g] for g, n in keep.items()}
        if max(short.values()) > 0:
            return self._store_short(p, short)
        self.buy_settler(strength, keep=keep)
        return ON_IT if strength + 1 < self.targets[SIZE] else MET

    def _comes_today(self, p, good):
        """(what those at `good` still bring in before the recall, the work one more would do for it today or None): loads on
        their way, and as many trips as each has time for, by the walk from the storehouse. Bushes from the nearest on, a trip
        for what one bears. Who builds for a bot brings nothing while he does. Counted low: no skill."""
        time = max(0.0, self._night_times()[0] - self.t)
        hands = {w: p.at.get(w, 0) - p.lent.get(w, 0) for w in ("water", "berries", "hunt")}
        coming = sum(v.carry[1] for v in p.town if v.carry and FOOD_OF.get(v.carry[0]) == good)
        if p.door is None:
            return coming, None

        def trip(x, y):
            return gather_trip_s(math.hypot(x - p.door[0], y - p.door[1]), self.speed)
        if good == "water":
            node = self._nearest_node("water", *p.door)
            return coming + (CARRY * hands["water"] * time / trip(node["x"], node["y"]) if node else 0), "water"
        left, picked = hands["berries"] * time, 0.0
        for s, amt in sorted((trip(n["x"], n["y"]) * math.ceil(n["amt"] / CARRY), n["amt"]) for n in self._node_index().get("berries", ()) if n["amt"] > 0):
            if left <= 0:
                break
            picked += amt * min(1.0, left / s)
            left -= s
        meat = 0.0
        if self._herds_left() and hands["hunt"]:
            near = min((trip(h["x"], h["y"]) for h in self.m["herds"]), default=math.inf)
            home = self.meat_day + sum(v.carry[1] for v in p.town if v.carry and v.carry[0] == "meat")
            meat = min(ANIMAL_FOOD * hands["hunt"] * time / near, max(0, p.game - home))
        work = "berries" if p.berries > picked + 1e-9 else "hunt" if self._herds_left() else None
        return coming + picked + meat, work

    def _store_short(self, p, short):
        """The store can't pay a settler and the next dawn: `short` of each good (0 and less: enough). Sends one villager where
        today's work leaves it short and there is time and something to gather; the row's code, all of them calm."""
        today = {g: self._comes_today(p, g) for g, n in short.items() if n > 0}
        if not p.rest and self._night_times()[0] - self.t >= STORE_LAST_S * self._f() - 1e-9:
            for good in sorted(today, reverse=True):  # water first
                comes, work = today[good]
                day, n = self._store_sent.get(good, (None, 0))
                n = n if day == self.day else 0
                if work is None or short[good] <= comes or n >= STORE_SENT or any(STOCKS[k] == good for k in self._tg_fill):
                    continue
                was = self._size_sent
                code = self._send_for(p, good, work)
                if self._size_sent != was:
                    self._store_sent[good] = (self.day, n + 1)
                if code == ON_IT:
                    return code
                if not any(WORK_GOOD.get(w) == good and c for w, c in p.at.items()):
                    return NO_WATER if good == "water" else NO_FOOD
        if self.t < self._size_sent + REST_S * self._f() - 1e-9:
            return ON_IT
        if "food" in today and (p.rest or not p.berries and not self._herds_left()):
            return KEEP_FOOD
        return SAVE_WATER if "water" in today else SAVE_FOOD

    def _send_for(self, p, good, work=None):
        """The size target sends one villager for food or water, REST_S before the next: a free one, else one a stock target gives
        up. He stays there as in any default job, no target's. ON_IT; NOBODY: none can go; DAWN: one will. `work`: what he is
        to do, else where a whole day's food grows most."""
        if self.t < self._size_sent + REST_S * self._f() - 1e-9:
            return ON_IT
        if p.door is None:
            return NOBODY
        if p.left <= 0:
            return ON_IT
        if work is None:
            work = good
            if good == "food":
                on = p.at.get("berries", 0)
                grows = min(DAY_LOAD * (on + 1), p.grown) - min(DAY_LOAD * on, p.grown)
                on = p.at.get("hunt", 0)
                runs = min(HUNT_DAY * (on + 1), p.game) - min(HUNT_DAY * on, p.game)
                if not grows and not runs:
                    return NOBODY
                work = "hunt" if runs > (grows if p.berries else 0) else "berries"  # (bushes picked bare bear again at dawn)
        node = None
        if work != "hunt":
            node = self._nearest_node(work, *p.door) or next((n for n in self.nodes if n["kind"] == work), None)
            if node is None:
                return NOBODY
        how = LOAD_SKILL.get("meat" if work == "hunt" else work), *((node["x"], node["y"]) if node else p.door), good
        rest, p.rest = p.rest, False
        v, why = self._pick(p, SIZE, *how)
        if v is None and why is not None:
            v, code = self._given(p, SIZE, *how)
            why = why if code == NOBODY else code
        p.rest = rest
        if v is None and why is None:
            v = p.gone  # as far as they know he goes: the place is filled, and a settler more comes just the same (ST-R9)
        if v is None:
            return ON_IT if why == ON_IT else NOBODY
        if rest:
            return DAWN  # nobody is sent out from the recall to dawn
        self._sent(p, v, SIZE)
        v.aim = None
        v.job = ("gather", node["i"]) if node else ("hunt", None, True)
        v.path, v.preq, v.dest = [], None, None
        self._moves(p, None, work)
        self._size_sent = self.t
        return ON_IT

    # ------------------------------------------------------------------------------------------- the reason (Numbers 6)
    def _target_says(self, k, code):
        """This pass's reason for target k; the page's follows once it held CODE_S. None: nothing they know changed."""
        if code is None or code == self.target_code[k]:
            self._tg_next.pop(k, None)
            return
        c = self._tg_next.get(k)
        if c is None or c[0] != code:
            self._tg_next[k] = (code, self.t)
        elif self.t - c[1] >= CODE_S * self._f() - 1e-6:
            self.target_code[k] = code
            del self._tg_next[k]

    # ------------------------------------------------------------------------------------------- the lines (Numbers 6, 7; ST-R12)
    def _tell_edit(self, pid, k, was, n):
        """Fx "tgset" {n: who, i: the kind, a: the number before, b: now} to the team. One that has to wait is merged with
        that player's next one; what comes last of a kind is the number that stands."""
        key = (pid, k)
        waits = self._edit_wait.get(key)
        if waits is not None:
            if [x for x in self._edit_wait if x[1] == k][-1] == key:
                waits[1] = n
                if waits[0] == n:
                    del self._edit_wait[key]  # as it was: nothing to say
                return
            del self._edit_wait[key]  # somebody else's came between: after theirs
        self._edit_wait[key] = [was, n]
        self._edits_told()

    def _edits_told(self):
        """Says what may be said now, first come first said, and of one kind never a later one before an earlier."""
        held = set()
        for key in list(self._edit_wait):
            self._edit_ts = [t for t in self._edit_ts if self.t - t < 1.0 - 1e-6]
            if len(self._edit_ts) >= EDITS_A_S:
                return
            pid, k = key
            if k in held or self.t - self._edit_last.get(key, -1e9) < EDIT_S - 1e-6:
                held.add(k)
                continue
            a, b = self._edit_wait.pop(key)
            self._edit_last[key] = self.t
            self._edit_ts.append(self.t)
            self.emit("tgset", side=self.HUMANS_SIDE, n=self.names.get(pid, ""), i=k, a=a, b=b)

    def _target_waits(self, p, k):
        """Fx "tgwait" {i: the kind, a: how many there are, b: how many are wanted, c: why} to the player who set target k,
        when it has been stuck for STUCK_S; nobody hears it when that player is gone."""
        code, pid = self.target_code[k], self.target_by[k]
        if code not in STUCK:
            self._tg_stuck.pop(k, None)
            return
        since = self._tg_stuck.setdefault(k, self.t)
        if self.t - since < STUCK_S * self._f() - 1e-6 or (k, self.day) in self._tg_said or not self._present(pid):
            return
        self._tg_said.add((k, self.day))
        n = self.targets[k]
        if k == LIGHTS:
            now = self._lights_known()
            n = sum(lt is not None and r[7] == 3 for r, lt in self.hrows.values()) + len(self._light_places)
        else:
            now = p.have[k] if k in ARMS else self.townsfolk_known() + self.settlers if k == SIZE else int(self.res[STOCKS[k]])
        self.emit("tgwait", side=self.HUMANS_SIDE, to=pid, i=k, a=now, b=n, c=code)

    # ------------------------------------------------------------------------------------------- the human view (ST-R11)
    def target_view(self, pid):
        """`tg`: [kind, number, code, ...] flat, the targets that are on; also when none is. In the first view of a
        connection, on a change (at most once a second) and every 4 s; a page keeps the last one."""
        if self._tg_tick != self.tick_no:
            self._tg_tick = self.tick_no
            now = [x for k in sorted(self.targets) for x in (k, self.targets[k], self.target_code[k])]
            if now != self._tg and self.t - self._tg_t >= SEND_S:
                self._tg, self._tg_t, self._tg_sent = now, self.t, self.tick_no
        if pid in self._tg_first or self.tick_no - self._tg_sent < self.SEND_EVERY or \
                BEAT_AT <= self.tick_no % 80 < BEAT_AT + self.SEND_EVERY:
            self._tg_first.discard(pid)
            return {"tg": self._tg}
        return {}
