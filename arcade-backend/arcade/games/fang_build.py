"""Of Fire and Fang, "Build the plan": villagers put up the town plan (docs/arcade/of-fire-and-fang.md "Numbers (TP)" items 4,
6 and 8, docs/tech TP-R14 to TP-R17; build plan step 27a). The plan itself is fang_town's.

- A standing order like Repair and the forge, and it shares their code: `Unit.plan` is the order, `Unit.mend_base` the job
  it does while there is nothing to build. Only a person gives it. Known damage first, by the Repair rules (fang_repair
  sends plan builders as well), then the next piece.
- What is next comes from what the humans remember (`hrows`), never from the buildings themselves: a wall that broke
  unseen still counts as standing. Worked out only when that memory or the plan changed, and once a second while a piece
  is blocked or too dear, and only while a builder is free to take one (TP-R15).
- The town's line grows from its open ends: once a piece of it stands, a free builder takes the end nearest to it that can
  be paid, first one nobody is at work on, so two builders take both ends (game-designer 2026-12-26). The ends are the
  remembered ones too. The other pieces keep the plan's order (`_line_queue`).
- One dispatcher: a pass hands each piece to the nearest free builder. job ("plan", bid) is a site to finish, ("plan", bid,
  1) a wall to turn to stone, ("plan", 0) between two pieces, until the next pass.
- A piece is paid for when a builder sets out for it, and never from the reserve (`plan_reserve`). Its site is the
  person's who gave the order, outside their MAX_SITES (`plan_sites`).
- What a person takes down or cancels stays out until a plan is chosen again (`town_out`).
- By day only. Nothing here is for the vampires' side: `pb` is part of the human view."""
import math

from . import fang_plans
from .fang_village import BURN, COST, FORGE_COST, KINDS, UPGRADE, why_

PASS_S = 0.5  # a pass at most twice a second (TP-R15)
AGAIN_S = 1.0  # a blocked or too dear piece is looked at again after this
AWAY_S = 10.0  # x f: a site nobody could walk to is left alone for so long
LOOK_MAX = 8  # spots tried a pass, and pieces listed
SHUT_S = 3.0  # when a whole pass finds only blocked spots, those are left alone for so long and the next ones get their turn
SOON_S, SOON_M = 4.0, 6.0  # somebody stands on an open end: who is nearer to it by so much waits so long for them to leave
TWO = ("tower", "forge")  # two builders at most, everything else one
CHANGE_S = 0.2  # `pb` goes out for so long after a change, beside every 4 s


class PlanBuild:
    """Mixin for `fang.Game` (needs fang_village.Village, fang_repair.Repairs, fang_forge.Forge, fang_town.TownPlans)."""

    def _build_init(self):
        self.planners: set = set()  # uids with the order
        self.plan_sites: set = set()  # unfinished sites paid by the order
        self.plan_tears: set = set()  # buildings a person told somebody to take down
        self.plan_todo: list = []  # [("site" | "up", bid) | ("new", piece)], next first
        self.plan_dear = ()  # the goods the first too dear piece lacks
        self.plan_calcs = 0  # (test) how often the list was worked out
        self.plan_changed = -1e9  # when the set of builders last changed (the view)
        self._plan_key = None
        self._plan_calc_t = self._plan_last = -1e9
        self._plan_again = False
        self._plan_more = False  # pieces beyond the ones listed
        self._plan_due = False
        self._plan_of = (None, ())  # (plan, its pieces with their identity, spot and footprint)
        self._plan_ring = ()  # the identities of its line, in wall order
        self._plan_ids: dict = {}  # bid -> `ident`: a building never moves
        self._plan_hold: dict = {}  # bid -> not before
        self._plan_shut: dict = {}  # `ident` of a piece whose spot is blocked -> not before
        self._plan_soon: dict = {}  # `ident` of an open end somebody stands on -> (x, y, half its size and a bit, since when)
        self._plan_held = False  # a builder waits for one of them
        self._plan_said: set = set()  # (pid, day, good)

    # ------------------------------------------------------------------------------------------- the order (TP-R14)
    def order_plan(self, pid, vs):
        """These workers build the plan until told otherwise: a person's order, never a bot's."""
        if pid is None or pid in self.bots:
            return
        for v in vs:
            if not v.plan:
                self._mend_off(v)  # one standing order at a time
                self._standing_order(pid, v)
                if v.job is None:
                    self._mend_home(v)
                v.plan = True
                self.planners.add(v.uid)
                self.plan_changed = self.t
            self.give_by_hand(pid, v)
            v.mend_by = pid
        self._plan_said = {k for k in self._plan_said if k[0] != pid}  # who asks again hears again why it waits
        self._plan_due = self._mend_due = True

    def _unplan(self, v):
        v.plan, v.mend_by, v.mend_base, v.mend_tgt = False, None, None, None
        self.planners.discard(v.uid)
        self.plan_changed = self.t

    # ------------------------------------------------------------------------------------------- what stays (item 6)
    def plan_reserve(self, weapon=True):
        """(wood, stone) no plan piece may use: tonight's lamps, sites of lights included, until they are paid; one bad
        night's repairs; the next weapon (`weapon`) while somebody works a forge, as far as they know, and the rack has room. A person can spend it by hand."""
        wood, stone = max(10, -(-5 * self.s0 // 6)), -(-self.s0 // 6)
        if self._burn_paid_day != self.day:
            wood += self.lamp_wood() + sum(BURN.get(KINDS[row[1]], 0) for row, _ in self.hrows.values() if row[7] < 3)
        if weapon and any(self._smith_known(s) for s in self.smithies.values()):
            w = self.forge_make
            if self.rack[w] + sum(s.begun is not None and s.begun[0] == w for s in self.smithies.values()) < self.forge_cap():
                wood += FORGE_COST[w].get("wood", 0)
                stone += FORGE_COST[w].get("stone", 0)
        return wood, stone

    def _plan_lacks(self, cost, kind=None, promised=0, reserve=None):
        """The goods missing for `cost` above the reserve; a light has to leave its own wood for tonight too."""
        wood, stone = reserve or self.plan_reserve()
        if kind in BURN and self._burn_paid_day != self.day:
            wood += BURN[kind]
        keep = {"wood": wood, "stone": stone + promised}
        return tuple(k for k, n in cost.items() if self.res[k] - keep.get(k, 0) < n)

    # ------------------------------------------------------------------------------------------- what is next (TP-R15)
    def _plan_ident(self, row):
        """`fang_plans.ident` of a building's row."""
        at = self._plan_ids.get(row[0])
        if at is not None:
            return at
        kind = KINDS[row[1]]
        (ox, oy), c = fang_plans.origin(self), self.nav.cell
        at = ("line" if kind in fang_plans.WALLS else kind, *(round(v / c) for v in
                                                              (row[2] - ox, row[3] - oy, row[4] - ox, row[5] - oy)))
        if row[0]:
            self._plan_ids[row[0]] = at
        return at

    def _plan_pieces(self):
        """The plan in force in build order: [(piece, ident, (x, y), footprint), ...]."""
        if self._plan_of[0] != self.town_plan:
            self._plan_of = (self.town_plan, [(p, fang_plans.ident(p), fang_plans.spot(self, p), self._plan_foot(p))
                                              for p in self.town_lays[self.town_plan]["pieces"]])
            self._plan_ring = tuple(fang_plans.ident(p) for p in self.town_lays[self.town_plan]["line"])
        return self._plan_of[1]

    def _line_queue(self, known):
        """The line's missing pieces, the open ends first, then what lies behind them: [(piece's entry, how far from one
        that stands, the identity before it on that side), ...]. Before any stands: the plan's own order."""
        todo = [e for e in self._plan_pieces() if e[1][0] == "line" and e[1] not in self.town_out and e[1] not in known]
        ring = [at for at in self._plan_ring if at not in self.town_out]
        n = len(ring)
        if len(todo) == n:
            return [(e, 0, None) for e in todo]
        first = next((k for k, at in enumerate(ring) if at in known), 0)
        ring, far = ring[first:] + ring[:first], {}
        for way in (ring, ring[:1] + ring[:0:-1]):  # once round each way, from a piece that stands
            d = 0
            for at in way:
                if at in known:
                    d, last = 0, at
                else:
                    d += 1
                    if at not in far or d < far[at][0]:
                        far[at] = (d, last)
                    last = at
        return sorted(((e, *far[e[1]]) for e in todo), key=lambda q: q[1])  # stable: the plan's order among equals

    def _plan_calc(self, want=LOOK_MAX):
        """The next pieces, `want` new ones at most, from the humans' memory: paid sites, then the plan in its order,
        then its line in stone."""
        self.plan_calcs += 1
        self._plan_key, self._plan_calc_t = (self.hknown_ver, self.town_ver), self.t
        self._plan_again = self._plan_more = False
        self.plan_dear, todo, want = (), [], min(want, LOOK_MAX)
        self.plan_todo = todo
        rows = {bid: row for bid, (row, _) in self.hrows.items()}
        self.plan_sites = {bid for bid in self.plan_sites if bid in rows and rows[bid][7] < 3}
        for bid in sorted(self.plan_sites):
            self._plan_list(todo, bid)
        if self.town_plan < 0:
            return
        known = {self._plan_ident(row): row for row in rows.values()}
        prices = {}  # kind -> what it lacks
        reserve = self.plan_reserve()
        torn = {v.job[1] for v in self.units.values() if v.alive and v.job and v.job[0] == "teardown"}
        tries = new = lines = 0
        shut = []  # blocked now: who stands there may never leave, so the pieces after them have to get their turn
        line, queue = [], self._line_queue(known)
        stood = sum(at in known for at in self._plan_ring if at not in self.town_out)
        was, self._plan_soon = self._plan_soon, {}
        dear, held, later = set(), set(), []  # pieces of the line too dear now, and blocked ones: what lies behind waits

        def can(e, before=None):
            """Can this piece go up now? What is in its way is noted."""
            nonlocal tries
            p, at, (x, y), (x0, y0, x1, y1) = e
            lacks = prices.get(p[0])
            if lacks is None:
                lacks = prices[p[0]] = self._plan_lacks(COST[p[0]], p[0], reserve=reserve)
            if lacks or before in dear:
                if lacks:
                    self.plan_dear = self.plan_dear or lacks
                if before is not None:
                    dear.add(at)
                self._plan_again = True
                return False
            if before in held:
                held.add(at)
                later.append(e)
                return False
            if before is not None:
                held.add(at)  # unless it can go up
            if tries >= LOOK_MAX or self._plan_shut.get(at, -1.0) > self.t or any(r[2] < x1 and x0 < r[4] and r[3] < y1 and y0 < r[5] for r in rows.values()):
                self._plan_again = True
                return False
            tries += 1
            why = self.can_place(p[0], x, y, f=p[3])
            if why is None:
                held.discard(at)
                return True
            self._plan_again = True
            shut.append(at)
            if why.code == "occupied":
                if before in known:
                    self._plan_soon[at] = (x, y, (x1 - x0) / 2 + 0.5, (y1 - y0) / 2 + 0.5, was[at][4] if at in was else self.t)
                self._clear_spot(p[0], x, y, p[3] % 2 == 0, lambda v: v.plan or self.may_aim(v),
                                 [q[3] for q in self._plan_pieces() if q[1] not in known])
            return False

        for e in self._plan_pieces():
            at = e[1]
            if at in self.town_out:
                continue
            row = known.get(at)
            if row is not None:
                if row[7] < 3:
                    if row[0] not in self.plan_sites:
                        self._plan_list(todo, row[0])
                elif at[0] == "line" and not row[6]:
                    line.append(row)
            if at[0] != "line":
                if row is None:
                    if new >= want:
                        self._plan_more = True
                    elif can(e):
                        todo.append(("new", e[0]))
                        new += 1
                continue
            if stood > 0:  # as many places of the line in the plan's order as pieces of it stand, whichever they are
                stood -= 1
                continue
            while queue:
                if new >= want:
                    self._plan_more = True
                    break
                q, _far, before = queue.pop(0)
                if can(q, before):
                    todo.append(("new", q[0]))
                    new += 1
                    lines += 1
                    break
                if not queue and later and not lines and not dear and \
                        all(self.t - since >= SOON_S for *_, since in self._plan_soon.values()):
                    queue, later = [(q, 0, None) for q in later], []  # every open end is blocked for good: on behind them
        while lines and queue and queue[0][1] == 1:  # one end more than asked for, so each builder has a near one to take
            q, _far, before = queue.pop(0)
            if can(q, before):
                todo.append(("new", q[0]))
                break
        self._plan_shut = {at: t for at, t in self._plan_shut.items() if t > self.t}
        if tries >= LOOK_MAX and not new:
            self._plan_shut.update((at, self.t + SHUT_S) for at in shut)
        if self.town_lays[self.town_plan]["stone"] and not new and not self.plan_dear:  # every piece that can stand does
            taken = {v.job[1] for v in self.units.values() if v.alive and v.job and v.job[0] == "plan" and len(v.job) > 2}
            for row in line:
                if row[0] in torn or row[0] in taken or row[0] in self._upgrading:  # one mason a wall
                    continue
                if new >= want:
                    self._plan_more = True
                    break
                lacks = self._plan_lacks({"stone": UPGRADE[KINDS[row[1]]][0]}, reserve=reserve)
                if lacks:
                    self.plan_dear, self._plan_again = lacks, True
                    break
                if self._plan_hold.get(row[0], -1.0) > self.t:
                    self._plan_again = True
                    continue
                todo.append(("up", row[0]))
                new += 1

    def _plan_foot(self, p):
        return self.footprint(p[0], *fang_plans.spot(self, p), p[3] % 2 == 0)

    def _plan_list(self, todo, bid):
        if self._plan_hold.get(bid, -1.0) > self.t:
            self._plan_again = True
        else:
            todo.append(("site", bid))

    # ------------------------------------------------------------------------------------------- the dispatcher
    def _plan_units(self):
        """Who can build now: the living ones. One who fell unseen keeps the order until the village knows (UD-R5)."""
        out = []
        for uid in sorted(self.planners):
            v = self.units.get(uid)
            if v is not None and v.alive and v.plan:
                out.append(v)
            elif uid not in self.fell or self.fell[uid].told or not self.fell[uid].plan:
                self.planners.discard(uid)
                self.plan_changed = self.t
        return out

    def _plan_tick(self):
        """Once a tick, before the villagers and after the repairs' own pass."""
        if not self.planners:
            return
        if self._plan_held and self._plan_left():  # the end somebody waits for is clear for a moment: at once
            self._plan_again, self._plan_calc_t, self._plan_last = True, -1e9, -1e9
        if self.t < self._plan_last + PASS_S - 1e-9:
            return
        if self.night():
            self._plan_due = True  # they start again in the morning
            return
        stale = self._plan_key != (self.hknown_ver, self.town_ver)
        if not (stale or self._plan_due or self._plan_again and self.t >= self._plan_calc_t + AGAIN_S - 1e-9):
            return
        if self._mend_due or self.mend_rev != self._mend_done_rev:
            return  # known damage goes first: that pass is due within PASS_MIN_S
        self._plan_last = self.t
        us = self._plan_units()
        free = [v for v in us if self._mend_free(v)]
        if not free:
            self._plan_due = bool(us)
            return
        if stale or self._plan_again and self.t >= self._plan_calc_t + AGAIN_S - 1e-9 or \
                self._plan_more and not self.plan_todo:
            self._plan_calc(len(free))
        self._plan_due = False
        gave = self._plan_give(free)
        for v in free:
            if v.job and v.job[0] == "plan":
                self._mend_home(v)
            if self.plan_dear and not gave:
                self._plan_say(v.mend_by)
        if self.plan_todo and any(v.carry for v in us):
            self._plan_due = True  # there is work for whoever brings a load home first

    def _plan_left(self):
        """Has everybody left one of the open ends? (the units `can_place` looks at)"""
        seen = self.seen[self.HUMANS_SIDE]
        us = [(u.x, u.y) for u in self.units.values() if u.alive and (u.side == self.HUMANS_SIDE or u.uid in seen)]
        return any(not any(abs(ux - x) <= w and abs(uy - y) <= h for ux, uy in us)
                   for x, y, w, h, _ in self._plan_soon.values())

    def _plan_give(self, free):
        """Down the list, each piece to the nearest of `free` (who gets one leaves it). How many got one."""
        at, promised, self._plan_held = {}, 0, False
        for x, y, _w, _h, since in self._plan_soon.values():  # nobody crosses the town because he stands on the next spot himself
            v = self._plan_near(free, x, y) if free else None
            if v is not None and self.t - since < SOON_S and not any(
                    what == "new" and p[0] in fang_plans.WALLS and
                    math.dist(fang_plans.spot(self, p), (v.x, v.y)) < math.hypot(v.x - x, v.y - y) + SOON_M
                    for what, p in self.plan_todo):
                free.remove(v)
                self._plan_held = True
        was = len(free)
        for v in self.units.values():
            if v.alive and v.job and v.job[0] in ("plan", "build") and v.job[1]:
                at[v.job[1]] = at.get(v.job[1], 0) + 1
                if len(v.job) > 2 and v.job[0] == "plan":
                    row = self.hrows.get(v.job[1])  # what they remember: a wall gone unseen keeps its stone
                    promised += UPGRADE[KINDS[row[0][1]]][0] if row is not None else 0
        left = []
        for n, (what, item) in enumerate(self.plan_todo):
            if not free:
                left += self.plan_todo[n:]
                break
            if what == "new":
                if item[0] in fang_plans.WALLS:
                    n_ = self._plan_end(free, n, at)
                    self.plan_todo[n], self.plan_todo[n_] = self.plan_todo[n_], self.plan_todo[n]
                    item = self.plan_todo[n][1]
                x, y = fang_plans.spot(self, item)
                v = self._plan_near(free, x, y)
                b = None if self._plan_lacks(COST[item[0]], item[0]) else \
                    self.place_building(item[0], x, y, f=item[3], pay=True, owner=v.mend_by, plan=True)
                if b is None:
                    self._plan_again = True
                    continue
                bid = b.bid
            else:
                bid = item
                row = self.hrows[bid][0] if bid in self.hrows else None
                if row is None:
                    continue
                x, y = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
                if what == "up":
                    cost = UPGRADE[KINDS[row[1]]][0]
                    if at.get(bid) or bid in self._upgrading:
                        continue
                    if self._plan_lacks({"stone": cost}, promised=promised):
                        self._plan_again = True
                        continue
                    promised += cost
            kind = KINDS[self.hrows[bid][0][1]]
            room = (2 if kind in TWO and what != "up" else 1) - at.get(bid, 0)
            while room > 0 and free:
                v = self._plan_near(free, x, y)
                free.remove(v)
                self._plan_send(v, bid, what == "up")
                at[bid] = at.get(bid, 0) + 1
                room -= 1
            if what != "up" and room > 0:
                left.append(("site", bid))
        self.plan_todo = left
        return was - len(free)

    def _plan_end(self, free, n, at):
        """Which of the listed line pieces from place n on is next: an open end, first one nobody is at work beside, the
        nearest to one of `free`. `at`: bid -> how many work there."""
        known = {self._plan_ident(row): bid for bid, (row, _) in self.hrows.items()}
        ring, best = [i for i in self._plan_ring if i not in self.town_out], None
        for k in range(n, len(self.plan_todo)):
            what, p = self.plan_todo[k]
            if what != "new" or p[0] not in fang_plans.WALLS:
                continue
            i = ring.index(fang_plans.ident(p))
            beside = [known[j] for j in (ring[i - 1], ring[(i + 1) % len(ring)]) if j in known]
            if not beside:
                continue
            x, y = fang_plans.spot(self, p)
            key = (all(at.get(b) for b in beside), min(math.hypot(v.x - x, v.y - y) for v in free), k)
            if best is None or key < best:
                best = key
        return n if best is None else best[2]

    @staticmethod
    def _plan_near(free, x, y):
        return min(free, key=lambda v: (math.hypot(v.x - x, v.y - y), v.uid))

    def _plan_send(self, v, bid, up):
        job = ("plan", bid, 1) if up else ("plan", bid)
        self._mend_send(v, bid, "plan")
        v.job, v.aside = job, None

    def _plan_say(self, pid):
        """Why the plan waits, to who gave the order: once a day for each good."""
        for good in self.plan_dear:
            if (pid, self.day, good) in self._plan_said:
                continue
            self._plan_said.add((pid, self.day, good))
            place = self.quarry_place() if good == "stone" else self.woods_place()
            keep = self.plan_reserve()[good == "stone"]
            self.refuse(pid, why_(f"plan_{good}", side=place[0].split(" of ")[0], n=keep) if place else why_("plan_short", what=good))

    # ------------------------------------------------------------------------------------------- the work
    def _plan_idle(self, u):
        """Its piece is done or gone: it stands until the next pass."""
        if self.night():
            self._mend_home(u)
            return
        u.job, u.path, u.preq, u.dest = ("plan", 0), [], None, None
        self._plan_due = True

    def _plan_away(self, u, bid):
        """`_goto` found no way there."""
        self._plan_hold[bid] = self.t + AWAY_S * self._f()
        self._plan_again = True
        self._plan_idle(u)

    def _plan_step(self, u, dt, f, think):
        """job ("plan", ...): every way out of it is `_plan_idle` or, at night, home."""
        if self.night():
            self._mend_home(u)
            return
        bid = u.job[1]
        if not bid:
            if u.aside is not None and math.hypot(u.aside[0] - u.x, u.aside[1] - u.y) > 0.5:
                self._goto(u, *u.aside, repath=2.0)
                if u.job[0] != "plan":
                    u.job, u.aside = ("plan", 0), None
            else:
                self._halt(u)
            return
        up, b = len(u.job) > 2, self.buildings.get(bid)
        if b is None:  # gone. They know, or see it when they get there
            snap = self.hrows.get(bid)
            if snap is None or self._plan_ident(snap[0]) in self.town_out:
                self._plan_idle(u)
                return
            was = self.lost_known(bid)  # the same spot as if it stood: the way there tells nothing
            (x, y), near = self._slot(u, *(was.door if was is not None else (u.x, u.y)), lost=was), 0.5
        elif b.done and (b.stone or not up):
            self._plan_idle(u)
            return
        else:
            (x, y), near = self._slot(u, *b.door), 0.5
        if not self._arrive(u, x, y, think, near=near):
            if u.job[0] != "plan":
                self._plan_away(u, bid)
            return
        self._halt(u)
        if b is None:
            return
        if not up:
            self._build_at(u, b, dt, f)
        elif not b.done or bid in self._upgrading or self._plan_lacks({"stone": UPGRADE[b.kind][0]}):
            self._plan_again = True
            self._plan_idle(u)
        else:
            self._pay({"stone": UPGRADE[b.kind][0]})
            self._apply_upgrade(b)
            self._plan_idle(u)

    # ------------------------------------------------------------------------------------------- a person undoes (TP-R17)
    def plan_piece(self, b):
        """Is b a piece of the plan in force, or a site the order put up?"""
        return b.bid in self.plan_sites or self.town_plan >= 0 and \
            self._plan_ident(b.row()) in self._town_idents()

    def _town_idents(self):
        return {fang_plans.ident(p) for p in self.town_lays[self.town_plan]["pieces"]}

    def may_undo(self, pid, b):
        """Person pid may cancel or take down b, whoever put it up: a bot's, or a piece of the plan."""
        return pid not in self.bots and (b.owner in self.bots or self.plan_piece(b))

    def _person_removed(self, b):
        """A person had b taken away: nobody puts it back before a plan is chosen again."""
        if b.owner not in self.bots and not self.plan_piece(b):
            return
        self.plan_sites.discard(b.bid)
        at = self._plan_ident(b.row())
        if at not in self.town_out:
            self.town_out.add(at)
            if self.town_plan >= 0 and at in self._town_idents():
                self.town_ver += 1

    def _lit_inside(self, n, x, y, taken):
        """The n lit spots nearest x, y inside the town's line (standing or not), apart from the `taken` ones."""
        if n <= 0:
            return []
        from .fang_village import SLOT_M
        boxes = [self._plan_foot(p) for p in self.town_lays[self.town_plan]["line"]]
        x0, y0, x1, y1 = (f(b[k] for b in boxes) for k, f in enumerate((min, min, max, max)))
        c, out = self.nav.cell, []
        for k, px, py, *_ in sorted(self.lit_spots().spots, key=lambda s: (math.hypot(s[1] - x, s[2] - y), s[0])):
            if x0 + c < px < x1 - c and y0 + c < py < y1 - c and self.nav.walk[k] and \
                    all(math.hypot(px - qx, py - qy) >= SLOT_M - 0.01 for qx, qy in (*taken, *out)):
                out.append((px, py))
                if len(out) == n:
                    break
        return out

    # ------------------------------------------------------------------------------------------- what the humans get
    def plan_view(self):
        """`pb` (TP-R7): the uids with the order, on a change and every 4 s once a plan is in force, [] too.
        A client keeps the last one. `bb` 1 with it while bots beside the people build the plan: the page needn't tell them to."""
        if self.t - self.plan_changed <= CHANGE_S or self.town_plan >= 0 and 48 <= self.tick_no % 80 < 50:
            return {"pb": sorted([v.uid for v in self._plan_units()] + [f.uid for f in self.away if f.plan]),
                    **({"bb": 1} if self.bots_at_plan() else {})}
        return {}
