"""Of Fire and Fang, the villagers' Repair job (docs/arcade/of-fire-and-fang.md "Numbers (RP)" items 1-3, docs/tech
RP-R1 to RP-R13; build plan step 10).

- Known damage only (RP-R1): the list is built from what the humans last saw (`hrows`), never from the buildings
  themselves: a villager walking off to a wall nobody saw struck would give the attacker away. Rebuilt when a remembered
  row changes, worst first: a broken gate bar, a fallen brazier, then the lowest HP share.
- One order, then it stands (RP-R5): `Unit.mend` is the order, `Unit.mend_base` the job it does while there is nothing
  to mend (or the stock is short, or it is too dark). `job = ("repair", bid)` exists only while it mends something.
- One dispatcher (RP-R7): a pass over the list hands each free building to the nearest free repairer, one a building.
  The claims are the repairers' own jobs, so a death or a new order needs no clean-up.
- Pay as you go (RP-R12): whole units as they fall due, the fraction stays on the building, never over half of what the
  building cost. Until tonight's lamps are paid, their wood is not touched (RP-R13).
- Night (RP-R10): x0.5, and only where the repairer stands in the light. Everyone else goes home with the rest.

Step 11 (sabotage) sets `Building.broken` (a gate's bar, a brazier) and opens the gate / puts out the light; the mending
of it, its price and its place in the list are here (`_unbroken` is where step 11 shuts the gate and relights)."""
import functools
import math

from .fang_night import LIT_SPOT
from .fang_skills import CARPENTER
from .fang_village import BUILD_S, BURN, HUNGRY_MULT, KINDS, REPAIRING, paid_cost, why_

LISTED = 90  # a building is on the list at this HP % or less (the wire's 5% steps: 91% shows as 95)
MEND_HP_X = 2.0  # x BUILD_S worker-seconds for 0 -> 100% HP (half the price, twice the time)
MEND_BROKEN_X = 1.0  # x BUILD_S for a bar or a brazier
MEND_NIGHT = 0.5  # the work rate at night
MEND_SHARE = 0.5  # of what was paid for the building: the price of 0 -> 100%, and the most one repair can cost
MEND_FEE = {"gate": {"wood": 5}, "brazier": {"wood": 2, "stone": 1}}  # a bar / a fallen brazier
STRUCK_S = 10.0  # x f: no repair this soon after a blow
BAR_FOE_M, BAR_FOE_S = 8.0, 10.0  # the bar also waits this long (x f) after a vampire was last seen this near
RETRY_S = 10.0  # x f: a building left unfinished (short, dark, no path) is not tried again before this
SEND_UNITS = 5  # nobody is sent before the stock covers min(the rest of the bill, this) of each good
PASS_S, PASS_MIN_S = 1.0, 0.25  # the dispatcher: this long after the last pass, or on a change, never more often
PASS_MAX = 8  # repairers sent in one pass
STANDS_TICK = 2  # stand points worked out in one tick
POST_SIDE_M = 0.8  # a repairer stands this far off the middle of a cell with a torch post in it
BEAT_S = 1.0  # RP-R2: mended HP shows on one village-wide beat (<= 1 static a second)
BOT_MENDERS_PER = 12  # an all-bot village sends ceil(workers / 12)
BOT_MEND_S = 1.0


@functools.lru_cache(maxsize=None)
def mend_cap(kind, stone):
    """The most one repair may cost, per good (read only: one dict a kind and tier)."""
    return {k: math.floor(n * MEND_SHARE + 1e-9) for k, n in paid_cost(kind, stone).items()}


class Repairs:
    """Mixin for `fang.Game` (needs fang_village.Village, fang_night.DuskReturn and perception)."""

    def _repair_init(self):
        self.menders: set = set()  # uids with the standing order
        self.mend_list: list = []  # [(rank, hp %, bid)], worst first, from the humans' memory
        self.mend_rev = 0  # bumps when the list's content changes
        self.mend_rebuilds = 0  # (test) list rebuilds
        self.mend_passes = 0  # (test) dispatcher passes
        self.mend_changed = -1e9  # when the set of repairers last changed (the view)
        self.mend_hold: dict = {}  # bid -> not before (struck, or left unfinished)
        self._mend_seen_hp: dict = {}  # bid -> (hp %, broken) at the last rebuild
        self._mend_done_rev = -1
        self._mend_due = False
        self._mend_next = 0.0  # the next pass without a change
        self._mend_last = -1e9
        self._mend_said: dict = {}  # (pid, day) -> codes said
        self._stands: dict = {}  # bid -> (the key it was found at, (x, y, light) or None: no room to stand)
        self._stand_key = None  # (nav version, the lights' `Field.state`): a stand point holds until one changes
        self._stand_dirty = True  # the list or a hand-picked target changed
        self._stand_todo: list = []
        self._rest = False  # this tick: `_bot_rest`
        self._bar_foe: dict = {}  # bid -> when the humans last saw a vampire near a broken bar
        self._lamps = None  # ((static version, memory version), wood tonight's lights burn)
        self._burn_paid_day = -1  # the day whose lamp wood is paid
        self._risen: set = set()  # buildings with mended HP not on the wire yet
        self._beat = 0
        self._bot_mend_next = 0.0

    # ------------------------------------------------------------------------------------------- the list (RP-R1)
    @staticmethod
    def _row_hurt(row):
        """A remembered row of a finished building that isn't whole."""
        return row[7] == 3 and (row[8] < 100 or bool(row[12]))

    def mend_rebuild(self):
        """A row of the humans' memory changed: the list again, worst first."""
        self.mend_rebuilds += 1
        out, seen, was = [], {}, self._mend_seen_hp
        lights = self.lights_first()  # ST-R8: before everything else, only while that target is on
        for bid, (row, light) in self.hrows.items():
            if row[7] != 3:
                continue
            hp, broken = row[8], row[12]
            if hp >= 100 and not broken:
                continue
            seen[bid] = (hp, broken)
            old = was.get(bid, (100, 0))
            if broken > old[1]:
                self.sabotage_seen(row)
            elif hp < old[0] and hp <= LISTED and self.night() and KINDS[row[1]] in ("wall", "gate"):
                self.nsum["hurt"].add(bid)
            if hp < old[0] or broken > old[1]:  # they see it freshly struck: nobody is sent under the blows
                b = self.buildings.get(bid)
                until = b.struck_t + STRUCK_S * self._f() if b is not None else 0.0
                if until > self.t:
                    self.mend_hold[bid] = max(until, self.mend_hold.get(bid, 0.0))
            if broken or hp <= LISTED:
                out.append((-1 if lights and light is not None else (0 if KINDS[row[1]] == "gate" else 1) if broken else 2, hp, bid))
        out.sort()
        self._mend_seen_hp = seen
        if out != self.mend_list:
            self.mend_list = out
            self.mend_rev += 1
            self._stand_dirty = True

    def mend_known(self, bid):
        """The remembered row of a finished building the humans know isn't whole, else None."""
        snap = self.hrows.get(bid)
        return snap[0] if snap is not None and self._row_hurt(snap[0]) else None

    # ------------------------------------------------------------------------------------------- the order (RP-R5)
    def _mend_target(self, tgt):
        """The act's target: ("repair", None) the standing order alone, ("repair", bid) that one first; a Why for a
        building that needs none (an unknown id reads the same); None when malformed."""
        if tgt is None:
            return ("repair", None)
        if not isinstance(tgt, dict):
            return None
        if tgt.get("id") is None:
            return ("repair", None)
        bid = tgt["id"]
        if type(bid) is not int:
            return None
        return ("repair", bid) if self.mend_known(bid) is not None else why_("mend_none")

    def order_mend(self, pid, vs, bid=None):
        """These workers repair until told otherwise (`pid` None: a bot's order). Returns a notice (Why) or None."""
        for v in vs:
            if v.forge is not None or v.plan:
                self._mend_off(v)  # one standing order at a time
            self._standing_order(pid, v)
            v.mend, v.mend_by, v.mend_tgt = True, pid, bid
            if v.job and v.job[0] == "repair" and bid is not None and v.job[1] != bid:
                self._mend_home(v)
            elif v.job is None:
                self._mend_home(v)
            self.menders.add(v.uid)
        self._mend_due = self._stand_dirty = True
        self.mend_changed = self.t
        if bid is not None and self.night():
            self._mend_stand(bid)
            if not self.mend_lit(bid):
                self._mend_said.setdefault((pid, self.day), set()).add("mend_dark")
                return why_("mend_dark")
        return None

    def _standing_order(self, pid, v):
        """v gets a standing order (Repair, the forge: fang_forge, the plan: fang_build): it leaves its hero and any queue. The job it has
        now becomes `mend_base`, what it does while there is nothing to do for the order."""
        self.give_by_hand(pid, v)
        day_job = self.dusk_jobs.get(v.uid)
        if v.job and v.job[0] == "arm":  # a bot's order to take up a weapon ends (`_arm_refunds` gives back what it took)
            v.job, v.path, v.preq, v.dest = None, [], None, None
        if not v.mend:
            if v.leader is not None:  # a follower goes back to the job F took it off
                job, v.prev = v.prev, None
                v.job = job if job and self._job_ok(job) else None
                v.path, v.preq, v.dest = [], None, None
            v.mend_base = day_job or v.job
        v.leader, v.errands, v.errand, v.fsteer = None, [], False, None
        if v.carry and day_job is None and not (v.job and v.job[0] in ("gather", "hunt", "repair")):
            v.carry = None  # as any order: only a gatherer's or a hunter's job brings a load home
        v.ordered_by, v.ordered_t = pid, self.t

    def _mend_clear(self, v):
        """Any other order, a hero taking it along, arming or death ends the standing order, whichever it is (its job is
        untouched)."""
        if v.plan:
            self._unplan(v)
        if v.forge is not None:
            self._unsmith(v)
            v.mend_base = None
        if v.mend:
            v.mend, v.mend_by, v.mend_base, v.mend_tgt = False, None, None, None
            self.menders.discard(v.uid)
            self.mend_changed = self.t

    def _place_empties(self, v):
        """The village knows that v fell: its standing order and its tower are free, and when nobody is left at the forge
        or on the plan, who gave that order hears that anybody can take the place (fx "empty"); the whole team does when
        that player is away."""
        s = self.smithies.get(v.forge)
        at_forge = s is not None and s.smith == v.uid
        news = [("forge", s.by)] if at_forge else [("plan", v.mend_by)] if v.plan else []
        self._mend_clear(v)
        self._post_free(v)
        for place, by in news:
            if by is None or by in self.bots or self.result or \
                    place == "plan" and (self._plan_units() or any(f.plan for f in self.away)):
                continue
            self.emit("empty", side=self.HUMANS_SIDE, w=place, **({"to": by} if self._present(by) else {}))

    def _mend_off(self, v):
        """As `_mend_clear`, and a repair or a weapon it is on turns back into the job before it."""
        if v.job and v.job[0] in ("repair", "forge", "plan"):
            v.job = self._mend_base_job(v)
            v.path, v.preq, v.dest = [], None, None
        self._mend_clear(v)

    def player_mender(self, v):
        """A repairer no bot may take away: a player's, or a bot's while it mends (RP-R6)."""
        return v.mend and (v.mend_by is not None or bool(v.job) and v.job[0] == "repair")

    def _mend_base_job(self, v):
        """The job before "Repair" if it still stands, else a spot by the nearest storehouse."""
        job = v.mend_base
        if job and (job[0] == "hold" or self._job_ok(job)):
            return job
        job = self._by_storehouse(v)
        if not (v.job and v.job[0] == "hold"):
            v.stand = job, None
        return job

    def _mend_home(self, v):
        """Back to the job before; while the village goes in for the night, on to the light (fang_night)."""
        if v.aim == 0:  # the lights target's
            self.aim_off(v)
            if self._dusk is not None:
                self.dusk_check(v)
            return
        v.job = self._mend_base_job(v)
        v.path, v.preq, v.dest = [], None, None
        if self._dusk is not None:
            self.dusk_check(v)

    # ------------------------------------------------------------------------------------------- where it stands (R9)
    def _stand_of(self, row):
        """(x, y, light): of the walkable cells touching the footprint (for a wall or gate only those nearer the
        village centre than it is, never one past its outer face: at a square's corner that one can be nearer too) the
        one in the most light; None when there is none. A ring piece that stands behind
        two others (the 3v3 ring has one) touches none: then a cell one farther in."""
        return self._stand_at(row, 1) or self._stand_at(row, 2)

    def _stand_at(self, row, out):
        nav, c = self.nav, self.nav.cell
        x0, y0, x1, y1 = row[2:6]
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        far, ox, oy = math.inf, 0, 0  # ox, oy: the way out, across the piece
        if KINDS[row[1]] in ("wall", "gate"):
            far = math.hypot(cx - vx, cy - vy)
            ox, oy = (0, cy - vy) if x1 - x0 >= y1 - y0 else (cx - vx, 0)
        i0, i1 = math.floor((x0 - nav.x0) / c + 1e-6) - out, math.ceil((x1 - nav.x0) / c - 1e-6) - 1 + out
        j0, j1 = math.floor((y0 - nav.y0) / c + 1e-6) - out, math.ceil((y1 - nav.y0) / c - 1e-6) - 1 + out
        best = None
        for j in range(max(0, j0), min(nav.h - 1, j1) + 1):
            for i in range(max(0, i0), min(nav.w - 1, i1) + 1):
                if i0 < i < i1 and j0 < j < j1:
                    continue  # nearer than this ring of cells, or the footprint itself
                k = j * nav.w + i
                if not nav.walk[k] or nav.gate[k]:
                    continue
                x, y = nav.center(k)
                d = math.hypot(x - vx, y - vy)
                if d >= far or (x - cx) * ox > c / 2 * abs(ox) or (y - cy) * oy > c / 2 * abs(oy):
                    continue
                post = self.near_post(x, y, 1.0)
                if post and d > 0:  # a torch stands in the cell (the ring goes round its outside): beside the post,
                    x, y = x + POST_SIDE_M * (vx - x) / d, y + POST_SIDE_M * (vy - y) / d  # on the village side
                light = self.spot_light(x, y)
                near = math.hypot(x - cx, y - cy)
                rank = (light < LIT_SPOT, post, -round(light, 3) if out == 1 else near, near, k)
                if best is None or rank < best[0]:
                    best = (rank, x, y, light)
        return best[1:] if best is not None else None

    def _mend_stand(self, bid):
        """This building's stand point worked out now."""
        snap = self.hrows.get(bid)
        self._stands[bid] = (self._stand_key, self._stand_of(snap[0]) if snap is not None else None)

    def _stand(self, bid):
        st = self._stands.get(bid)
        return st[1] if st is not None else None

    def _stands_tick(self):
        """RP-R9: found when a building is listed and again when a light or the ground changes, STANDS_TICK a tick; the
        ones being mended first."""
        if self._stand_dirty or self.tick_no % 5 == 0:
            key = (self.nav.nav_version, self.light_home().state)
            if self._stand_dirty or self._stand_key != key:
                self._stand_dirty, self._stand_key = False, key
                known = self._stands = {bid: st for bid, st in self._stands.items() if bid in self.hrows}
                todo = list(self._mend_claims()) + [v.mend_tgt for v in self._mend_units() if v.mend_tgt is not None]
                todo += [bid for _, _, bid in self.mend_list]  # an old spot serves until the new one is found
                self._stand_todo = [b for b in dict.fromkeys(todo) if b not in known or known[b][0] != key]
        for _ in range(STANDS_TICK):
            if not self._stand_todo:
                return
            self._mend_stand(self._stand_todo.pop(0))
            if not self._stand_todo:
                self._mend_due = True

    def mend_lit(self, bid):
        st = self._stand(bid)
        return st is not None and st[2] >= LIT_SPOT

    # ------------------------------------------------------------------------------------------- the stock (R12, R13)
    def lamp_wood(self):
        """The wood tonight's finished lights will burn (fallen ones too), until it is paid at dusk; then 0. A light the
        humans still remember counts as well: the stock they may use doesn't tell them it is gone."""
        return 0 if self._burn_paid_day == self.day else self.lights_burn()

    def lights_burn(self):
        """The wood all those lights burn in a night."""
        key = (self.static_version, self.hknown_ver)
        if self._lamps is None or self._lamps[0] != key:
            real = sum(BURN[b.kind] for b in self.buildings.values() if b.kind in BURN and b.done and b.light is not None)
            known = sum(BURN.get(KINDS[row[1]], 0) for row, light in self.hrows.values()
                        if row[7] == 3 and light is not None)
            self._lamps = (key, max(real, known))
        return self._lamps[1]

    def _mend_stock(self, k):
        """What a repair may use of good k now."""
        return self.res[k] - (self.lamp_wood() if k == "wood" else 0)

    def _mend_needs(self, bid, row):
        """RP-R8: {good: units} that must be there before anybody is sent: min(the rest of the bill, SEND_UNITS)."""
        kind, stone, b = KINDS[row[1]], bool(row[6]), self.buildings.get(bid)
        cap, miss = mend_cap(kind, stone), 1.0 - row[8] / 100.0
        fee = MEND_FEE.get(kind, {}) if row[12] else {}
        out = {}
        for k, n in paid_cost(kind, stone).items():
            due = MEND_SHARE * n * miss + fee.get(k, 0) * (1.0 - (b.fix if b is not None else 0.0))
            left = cap[k]
            if b is not None:
                due += b.owe.get(k, 0.0)
                left -= b.mend_paid.get(k, 0)
            units = min(int(due + 1e-9), left, SEND_UNITS)
            if units > 0:
                out[k] = units
        return out

    def _mend_short(self, needs):
        """The notice for what the stock can't cover (a Why), or None when it can."""
        out = [k for k, n in needs.items() if self.res[k] < n]
        if out:
            return why_("mend_short", what=" and ".join(out))
        return why_("mend_lamps") if any(self._mend_stock(k) < n for k, n in needs.items()) else None

    def _mend_charge(self, b, prices, share):
        """One step of work: `share` of `prices` falls due; whole units are paid now. None, or why it can't be paid
        (then nothing is). Past the cap the work is free."""
        due, pay = {}, {}
        for k, n in prices.items():
            d = b.owe.get(k, 0.0) + n * share
            units = int(d + 1e-9)
            if units:
                d = max(0.0, d - units)
                units = min(units, mend_cap(b.kind, b.stone)[k] - b.mend_paid.get(k, 0))
                if units > 0:
                    pay[k] = units
            due[k] = d
        if pay:
            why = self._mend_short(pay)
            if why is not None:
                return why
            for k, n in pay.items():
                self.res[k] -= n
                b.mend_paid[k] = b.mend_paid.get(k, 0) + n
        b.owe.update(due)
        return None

    # ------------------------------------------------------------------------------------------- the dispatcher (R7)
    def _mend_units(self):
        """The living repairers and plan builders (known damage is their first piece), by id; the rest leave the set."""
        out = self._plan_units()
        for uid in sorted(self.menders):
            v = self.units.get(uid)
            if v is not None and v.alive and v.mend:
                out.append(v)
            elif uid not in self.fell or self.fell[uid].told or not self.fell[uid].mend:  # (else: UD-R5, as `_plan_units`)
                self.menders.discard(uid)
                self.mend_changed = self.t
        return out if not self.planners else sorted(out, key=lambda v: v.uid)

    def _mend_claims(self):
        """bid -> the repairer whose job it is (a claim is that very job, so nothing needs to clear it)."""
        out = {v.job[1]: v for v in self._mend_units() if v.job and v.job[0] == "repair"}
        for v in self.light_crew():
            out.setdefault(v.job[1], v)
        return out

    def _bot_rest(self):
        """An all-bot village inside for the night: only a bar or a brazier, one repairer, never on Easy."""
        return (self.night() or bool(self.night_jobs)) and self.bot_village()

    def _mend_block(self, bid, night):
        """None when the building can be mended now, else why not: "whole", "wait", "stand", "dark", "rest" or a Why
        (short stock). `night`: only in the light."""
        row = self.mend_known(bid)
        if row is None:
            return "whole"
        b = self.buildings.get(bid)
        if b is not None and b.hp >= b.max and not b.broken:
            return "whole"  # just mended: the remembered row follows on the beat
        if self.mend_hold.get(bid, -1.0) > self.t or self._bar_watched(bid, row):
            return "wait"
        st = self._stand(bid)
        if st is None:
            return "stand"
        if self._bot_rest() and not (row[12] and self.bot_skill != "easy"):
            return "rest"
        if night and st[2] < LIT_SPOT:
            return "dark"
        return self._mend_short(self._mend_needs(bid, row))

    def _bar_watched(self, bid, row):
        """A broken bar waits BAR_FOE_S after the humans last saw a vampire within BAR_FOE_M of it (RP-R11)."""
        return bool(row[12]) and KINDS[row[1]] == "gate" and \
            self.t < self._bar_foe.get(bid, -math.inf) + BAR_FOE_S * self._f()

    def _mend_free(self, v):
        """May the dispatcher send v now? Hands empty (a load goes home first), nothing else on."""
        if v.leader is not None or v.errand or v.carry or v.target is not None or v.uid in self._arming:
            return False
        if v.plan and (self.night() or v.uid in self.dusk_jobs):
            return False  # they build and mend by day only
        job = v.job
        if job and job[0] == "plan" and job[1]:
            return False  # it finishes its piece
        if job and job[0] in ("repair", "follow", "arm", "upgrade"):
            return False
        return not self.butchers(v)

    def butchers(self, v):
        """Is he over an animal he killed, its meat not cut yet?"""
        job = v.job
        return bool(job) and job[0] == "hunt" and len(job) > 3 and self.carcasses.get(job[3]) == v.uid

    def _mend_send(self, v, bid, work="repair"):
        saved = self.night_ordered(v)  # out of its lit spot: the day job is what it goes back to
        job = saved or v.job
        if not (v.plan and job and job[0] in ("plan", "repair")):  # from one piece to the next
            v.mend_base = job[:3] if job and job[0] == "hunt" else job
        v.job = (work, bid)
        v.path, v.preq, v.dest = [], None, None

    def _mend_tick(self):
        """Once a tick, before the villagers: the beat, the stand points, and a pass when one is due."""
        if self._risen and int(self.t / BEAT_S) != self._beat:
            self._beat = int(self.t / BEAT_S)
            for b in self._risen:
                b.risen, b.unshown = 0.0, False
            self._risen.clear()
        if self.mend_list and self.mend_list[0][0] <= 0 and self.tick_no % 5 == 0:
            self._watch_bars()
        if not self.menders and not self.planners:
            if self.mend_list and self.lights_first():
                self._stands_tick()  # the lights target's villagers need to know where to stand
            return
        self._rest = self._bot_rest()
        self._stands_tick()
        if self.t < self._mend_last + PASS_MIN_S - 1e-9:
            return
        if self._mend_due or self.mend_rev != self._mend_done_rev or self.t >= self._mend_last + PASS_S - 1e-9:
            self._mend_pass()

    def _watch_bars(self):
        foes = [u for uid in self.seen[self.HUMANS_SIDE] if (u := self.units.get(uid)) is not None and u.alive
                and u.kind == self.VAMPIRE]
        for rank, _, bid in self.mend_list:
            if rank > 0:
                return
            if rank < 0:
                continue
            b = self.buildings.get(bid)
            if b is not None and any(self._rect_dist(b, u.x, u.y) <= BAR_FOE_M for u in foes):
                self._bar_foe[bid] = self.t

    def _mend_pass(self):
        """RP-R7: down the list, each building nobody mends to the nearest free repairer (one it was pointed at first),
        at most PASS_MAX."""
        self.mend_passes += 1
        self._mend_last, self._mend_done_rev, self._mend_due = self.t, self.mend_rev, False
        us = self._mend_units()
        if not us:
            return
        if any(v.mend_by is None for v in us) and not self.bot_village():
            for v in us:  # a player is here: the bots' repairers go back to work (RP-R6)
                if v.mend_by is None:
                    self._mend_off(v)
            us = [v for v in us if v.mend]
        free = [v for v in us if self._mend_free(v)]
        if not free:
            return
        claims = {v.job[1] for v in us if v.job and v.job[0] == "repair"} | {v.job[1] for v in self.light_crew()}
        night, rest = self.night(), self._bot_rest()
        room = PASS_MAX if not rest else 1 - len(claims)
        for v in list(free):
            if room <= 0:
                break
            if v.mend_tgt is None:
                continue
            why = self._mend_block(v.mend_tgt, night or v.uid in self.dusk_jobs)
            if why == "whole":
                v.mend_tgt = None
            elif why is None and v.mend_tgt not in claims:
                claims.add(v.mend_tgt)
                free.remove(v)
                self._mend_send(v, v.mend_tgt)
                room -= 1
        short = dark = None
        waits = False  # something on the list waits for another reason
        for _, _, bid in self.mend_list:
            if room <= 0 or not free:
                break
            if bid in claims:
                continue
            why = self._mend_block(bid, night)
            if why is not None:
                if why == "dark":
                    dark = bid
                elif why not in ("whole", "wait", "stand", "rest"):
                    short = short or why
                else:
                    waits = True
                continue
            row = self.hrows[bid][0]
            x, y = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
            can = free if self.mend_lit(bid) else [v for v in free if v.uid not in self.dusk_jobs]
            if not can:
                continue
            v = min(can, key=lambda v: (math.hypot(v.x - x, v.y - y), v.uid))
            free.remove(v)
            self._mend_send(v, bid)
            room -= 1
        if room <= 0 and free and not rest:
            self._mend_due = True
        if free and short is not None:
            for v in free:
                self._mend_say(v.mend_by, short)
        elif free and dark is not None and not waits and not self._stand_todo:
            for v in free:
                self._mend_say(v.mend_by, why_("mend_dark"))

    def _mend_say(self, pid, why, reason=None):
        """Why the repairs (or the forge) wait, in the hint slot of who gave the order: each reason once a day."""
        if pid is None or pid in self.bots:
            return
        said = self._mend_said.setdefault((pid, self.day), set())
        reason = reason or why.code
        if reason not in said:
            said.add(reason)
            self.refuse(pid, why)

    # ------------------------------------------------------------------------------------------- the work
    def carpenter(self, u):
        """u's Carpenter skill 0..1: it builds and mends x (1 + this)."""
        return u.sk[CARPENTER]

    def _mend_leave(self, u, bid):
        """Left unfinished (short, dark, struck, no path): not again before RETRY_S, on to the next or home."""
        self.mend_hold[bid] = self.t + RETRY_S * self._f()
        self._mend_on(u)

    def _mend_on(self, u):
        """RP-R8 (b): its building is done or can't be mended: straight to the next one, else back to its job."""
        if u.mend_tgt == u.job[1] and self._mend_block(u.mend_tgt, False) == "whole":
            u.mend_tgt = None
        claims = self._mend_claims()
        night = self.night()
        if not (self._bot_rest() and len(claims) > 1):
            order = ([u.mend_tgt] if u.mend_tgt is not None else []) + \
                [bid for rank, _, bid in self.mend_list if u.aim is None or rank < 0]
            for bid in order:
                if bid not in claims and self._mend_block(bid, night) is None:
                    u.job = ("repair", bid)
                    u.path, u.preq, u.dest = [], None, None
                    return
        if u.plan:
            self._plan_idle(u)
        else:
            self._mend_home(u)

    def _mend_step(self, u, dt, f, think):
        """job ("repair", bid): walk to the stand point and mend; every way out of it is `_mend_leave` / `_mend_on`."""
        if u.plan and self.night():
            self._mend_home(u)
            return
        bid = u.job[1]
        b = self.buildings.get(bid)
        snap = self.hrows.get(bid)
        if snap is None or not self._row_hurt(snap[0]) or (b is not None and b.hp >= b.max and not b.broken):
            self._mend_on(u)
            return
        st = self._stand(bid)
        night = self.night()
        if st is None or (night and st[2] < LIT_SPOT) or \
                (self._rest and not (snap[0][12] and self.bot_skill != "easy")):
            self._mend_leave(u, bid)
            return
        if not self._arrive(u, st[0], st[1], think, near=0.5):
            if u.job[0] != "repair":  # `_goto` found no way there
                self._mend_leave_from(u, bid)
            return
        self._halt(u)
        if b is None:
            return  # gone: the humans see it now, and the memory follows at the next look
        if self.t < b.struck_t + STRUCK_S * f or self._bar_watched(bid, snap[0]):
            self._mend_leave(u, bid)
            return
        u.state = REPAIRING
        u.a = math.degrees(math.atan2(b.cy - u.y, b.cx - u.x))
        ws = dt / f * (HUNGRY_MULT if u.hungry else 1.0) * (1.0 + self.carpenter(u)) * (MEND_NIGHT if night else 1.0)
        if b.broken:
            s = min(1.0 - b.fix, ws / (MEND_BROKEN_X * BUILD_S[b.kind]))
            why = self._mend_charge(b, MEND_FEE[b.kind], s)
            if why is None:
                self.worked(u, s * MEND_BROKEN_X * BUILD_S[b.kind])
                b.fix += s
                if b.fix >= 1.0 - 1e-9:
                    self._unbroken(b)
        else:
            s = min(1.0 - b.hp / b.max, ws / (MEND_HP_X * BUILD_S[b.kind]))
            why = self._mend_charge(b, paid_cost(b.kind, b.stone), MEND_SHARE * s)
            if why is None:
                self.worked(u, s * MEND_HP_X * BUILD_S[b.kind])
                gain = b.max * s
                if b.hp + gain >= b.max - 1e-6:
                    gain = b.max - b.hp
                    b.hp = b.max
                else:
                    b.hp += gain
                b.risen += gain
                self._risen.add(b)
        if why is not None:
            self._mend_say(u.mend_by, why)
            self._mend_leave(u, bid)
        elif b.hp >= b.max and not b.broken:
            b.mend_paid = {}  # whole: the next repair has its own cap (the fraction stays)
            self._mend_on(u)

    def _mend_leave_from(self, u, bid):
        u.job = ("repair", bid)
        self._mend_leave(u, bid)

    def _unbroken(self, b):
        """The bar or the brazier is mended."""
        b.broken, b.fix = False, 0.0
        self.unsabotaged(b)
        b.unshown = True  # shown on the beat, as the HP
        self._risen.add(b)

    # ------------------------------------------------------------------------------------------- bots (item 3)
    def bot_mend(self):
        """In a hero bot's think slot, at most once a second: a village only bots run sends ceil(workers / 12) repairers
        while its list isn't empty; inside for the night one, for a bar or a brazier (Normal, Hard). Never with a
        player in the village (RP-R6)."""
        if self.t < self._bot_mend_next:
            return
        self._bot_mend_next = self.t + BOT_MEND_S
        if not (self.mend_list or self.menders) or not self.bot_village():
            return
        mine = [v for v in self._mend_units() if v.mend_by is None]
        rest = self._bot_rest()
        todo = [e for e in self.mend_list if e[0] < 2 and self.bot_skill != "easy"] if rest else self.mend_list
        if not todo:
            for v in mine:
                if not (v.job and v.job[0] == "repair"):  # one still at work finishes
                    self._mend_clear(v)
            return
        workers = [v for v in self.units.values() if v.alive and v.kind == self.VILLAGER]
        want = 1 if rest else -(-len(workers) // BOT_MENDERS_PER)
        if len(mine) >= want:
            return
        row = self.hrows[todo[0][2]][0]
        x, y = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
        free = [v for v in workers if self.bot_may(v) and not v.mend and v.job and (rest or v.job[0] != "hold")]
        free.sort(key=lambda v: (-self.carpenter_steps(v), math.hypot(v.x - x, v.y - y), v.uid))  # the best carpenter
        if free:
            self.order_mend(None, free[:want - len(mine)])

    def bot_mends_first(self):
        """An all-bot village builds nothing new while a building is being mended or can be (item 3)."""
        if not self.mend_list or not self.bot_village():
            return False
        return bool(self._mend_claims()) or any(self._mend_block(bid, False) is None for _, _, bid in self.mend_list)

    # ------------------------------------------------------------------------------------------- what the humans get
    def mend_view(self):
        """`rep`: how many buildings are on the list (the Repair button's count). `mend`: the repairers' ids, sent for
        half a second after a change and every 2 s (TP-R7), so a client keeps the last one it got."""
        out = {"rep": len(self.mend_list)}
        if self.t - self.mend_changed <= 0.5 or self.tick_no % 40 < 2:
            out["mend"] = sorted([v.uid for v in self._mend_units() if v.mend] + [f.uid for f in self.away if f.mend])
        return out

    def mend_dawn_line(self):
        """The last dawn line: damage they know of and nobody on it; else None."""
        n = len(self.mend_list)
        if not n or self._mend_units() or any(f.mend or f.plan for f in self.away):
            return None
        return f"{n} to repair, nobody on it. Pick a villager, Repair (V)."
