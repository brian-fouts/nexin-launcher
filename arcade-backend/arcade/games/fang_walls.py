"""Of Fire and Fang, a village with people and bots: the bots close the plan's wall by the first dusk (docs/arcade/of-fire-and-fang.md
"Numbers (TP)" item 12). Normal and Hard, a person active, idle or gone; Easy builds no wall, and a village only bots run
keeps fang_bots' way, one site at a time.

- A `Hand` is one own site with the one worker who builds it. Every bot has one, and a second while the village's cap has
  room (`_hand_room`) and food and water cover the next dawn; never the last worker on a good.
- The line grows from its open ends: of the first LOOK missing pieces a hand takes the one nearest to its last, so each
  keeps to its end; a hand without one takes the end with fewer hands.
- The plan's own order until the wall needs every hand (`wall_first`); from day 2 a known gap comes before all else.
- What is missing comes from what the humans remember (`hrows`), what a hand pays from `bot_pays`, whom it takes from
  `bot_may`: all as for a bot's single site (fang_botplan)."""
import math
from collections import Counter
from types import SimpleNamespace

from .fang_plans import WALLS, ident, overlap
from .fang_village import COMMAND_R, COST, KINDS, upkeep_need

HANDS = 2  # a bot's sites at a time, at most
CAP_WORKERS = 5  # bots' hands + people's plan builders: one for every so many workers, rounded up
STAND_S = 5.0  # who stands on a missing piece so long isn't just passing (x f)
HELD_S = 20.0  # a due piece kept out so long isn't just being built (x f)
HELD_LOOK = 8  # with so few missing it is looked at why
AWAY_S = 2.0  # away longer than this: the next time there is a new one
SPOT_RINGS = (2.0, 3.0, 4.5, 6.0, 8.0)  # metres from a piece of the line to where who steps off it goes on standing
LOOK = 6  # of so many missing pieces a hand takes the nearest
PIECE_S = 8.0  # a piece of the line takes a hand so long, with the way there (x f)
SPARE_S = 20.0  # the line is done so long before the building stop (x f)
LAST_PIECES, LAST_STOP_S = 6, 40.0  # with so few missing the line goes on until so long before dusk (x f)
IDLE_S = 60.0  # bots beside people wait up to 55 s for wood between two pieces (measured); longer: they have stopped (x f)
GAP_WARN_S = 60.0  # so long before nightfall a gap somebody's building leaves is told again (x f)
FOOD = ("berries", "hunt")


class Hand:
    __slots__ = ("bid", "uid", "last", "next")

    def __init__(self):
        self.bid = None  # its unfinished site
        self.uid = None  # its worker
        self.last = None  # where the last piece of the line it put up stands
        self.next = None  # (this look, what it builds next)


class BotWalls:
    """Mixin for `fang.Game` (needs fang_botplan.BotPlans, fang_bots.BotDay, fang_build.PlanBuild)."""

    def _walls_init(self):
        self.bot_hands: dict = {}  # hero bot pid -> its Hands
        self._wall_left = (None, (), ())
        self._wall_items = (None, {})  # (`town_lay()`, its pieces' identity -> item, in build order)
        self._wall_day = None  # (day, plan) the wall went first
        self._bots_work = (None, 0.0)  # (the day, the plan and the bots' pieces as remembered, since when)
        self._hand_look = (None, 0, False)  # (a tick and its stock, `_hand_cap`, `_dawn_covered`)
        self._on_line: dict = {}  # (uid, the place of a missing piece it stands on) -> (since when, last seen there)
        self.stuck: dict = {}  # `_stand_look`
        self._held: dict = {}  # the place of a missing piece something keeps out -> since when, last seen so, is it somebody
        self._due = (None, ())  # (what it was worked out for, `due_feet`)
        self._doors = None  # what `doors_look` was last done for
        self.gaps_told: dict = {}  # a person's building in the line's place -> the last day whose nightfall its owner was warned of

    def hands_on(self) -> bool:
        return self.bot_skill != "easy" and not self.bot_village()

    # ------------------------------------------------------------------------------------------- what is missing
    def _wall_plan(self):
        """(the line's missing pieces in `_line_queue`'s order: [(item, how far from one that stands)], the plan's order
        from here: an item, or None for the next piece of the line). Worked out once a change of either."""
        key = (self.hknown_ver, self.town_ver, self.town_plan)
        if self._wall_left[0] != key:
            pieces, lay = self._plan_pieces(), self.town_lay()
            if self._wall_items[0] is not lay:
                self._wall_items = (lay, {e[1]: self._piece_item(e) for e in pieces if e[0][0] != "forge"})
            items, known, out = self._wall_items[1], {self._plan_ident(row) for row, _ in self.hrows.values()}, self.town_out
            queue = [(items[e[1]], far) for e, far, _ in self._line_queue(known)]
            stood = sum(at not in out for at in self._plan_ring) - len(queue)
            order = []
            for at, it in items.items():
                if at in out:
                    continue
                if at[0] != "line":
                    if at not in known:
                        order.append(it)
                elif stood > 0:  # as many places of the line as pieces of it stand, whichever they are
                    stood -= 1
                else:
                    order.append(None)
            self._wall_left = (key, queue, order)
        return self._wall_left[1:]

    @staticmethod
    def _piece_item(e):
        p, _, (x, y), _ = e
        return "place", p[0], x, y, p[3] % 2 == 0, p[3]

    def _hands_max(self):
        """How many hands the village's bots may have now: one each, a second while there is room and food for it."""
        bots = self._hand_bots()
        cap, covered = self._hand_most()
        return min(HANDS * len(bots), max(len(bots), cap - self._people_hands())) if covered else len(bots)

    def wall_first(self) -> bool:
        """Do all hands go to the line now? From the moment what is left of it needs them all, until it is closed."""
        left = len(self._wall_plan()[0])
        if not left:
            return False
        if self.day > 1:
            return True
        now = (self.day, self.town_plan)
        if self._wall_day != now:
            from .fang_bots import BUILD_STOP_S
            f = self._f()
            need, time = left * PIECE_S * f, self.left - (BUILD_STOP_S + SPARE_S) * f
            if need < len(self._hand_bots()) * time - 1e-9 or need < self._hands_max() * time - 1e-9:
                return False  # (most of the day the first hands alone have the time)
            self._wall_day = now
        return True

    def _site_stop(self):
        """Near dusk: "all" (no new site), "line" (only the last pieces of the wall) or None."""
        from .fang_bots import BUILD_STOP_S
        f = self._f()
        if self.phase != "day" or self.left <= LAST_STOP_S * f:
            return "all"
        if self.left > BUILD_STOP_S * f:
            return None
        return "line" if 0 < len(self._wall_plan()[0]) <= LAST_PIECES else "all"

    def bots_at_plan(self) -> bool:
        """Do bots beside the people build the plan now, as the people can tell? Normal and Hard, by day until the last new
        site, while a piece they may place is missing and the bots' pieces, as remembered, changed within IDLE_S (or the
        day or the plan is that young): one who fell unseen or lost its worker is told by the standstill, not by us."""
        if not self.hands_on() or self._site_stop() == "all" or not self._bots_build():
            return False
        mine = {self.by_pid[p] for p in self.bots if p in self.by_pid}
        now = (self.day, self.town_plan, [(r[0], r[7], r[8]) for r, _ in self.hrows.values() if r[10] in mine])
        if self._bots_work[0] != now:
            self._bots_work = (now, self.t)
        return self.t - self._bots_work[1] <= IDLE_S * self._f()

    def hand_next(self, hand):
        """What this hand builds next: an item it can pay, or None."""
        if self.town_plan < 0 or self.town_round is not None:
            return None
        stop = self._site_stop()
        if stop == "all":
            return None
        queue, order = self._wall_plan()
        first = stop == "line" or self.wall_first()
        if first or None in order:
            line = [q for q in queue if self.plan_wait.get(q[0], -1.0) <= self.t]
        for it in ([None] if first else []) + list(order):
            if it is None:
                if not line:
                    continue  # every piece of the line waits for its spot
                return self._line_item(hand, line)
            if not stop and not self._waiting(it):
                return it if self.bot_pays(it) else None
        return None

    def _line_item(self, hand, line):
        """Of the line's missing pieces the one for this hand, or None while its wood is short; those that lack only
        stone hold nobody up."""
        keep, lacks = self.bot_keep(), {}
        for q in line:
            k = q[0][1]
            if k not in lacks:
                cost = self.plan_cost(q[0])
                lacks[k] = [g for g, n in cost.items() if self.res[g] - n < keep.get(g, 0)]
        line = [q for q in line if lacks[q[0][1]] != ["stone"]]
        if not line:
            return None
        spot = lambda q: q[0][2:4]  # noqa: E731
        if hand.last is not None:
            it = min(line[:LOOK], key=lambda q: math.dist(spot(q), hand.last))[0]
            return None if lacks[it[1]] else it
        near = min(q[1] for q in line)
        ends = [q for q in line if q[1] == near] if near else line[:1]
        at = [0] * len(ends)
        for h in self._open_hands():
            if h is not hand and h.last is not None:
                at[min(range(len(ends)), key=lambda i: math.dist(spot(ends[i]), h.last))] += 1
        it = ends[at.index(min(at))][0]
        return None if lacks[it[1]] else it

    # ------------------------------------------------------------------------------------------- what stands in its place
    def _gap_tick(self):
        """Once a second: the line stands but for places something of a person's is in. Bots don't touch that, so its owner
        is told of the gap when the wall can't go round it (fang_bend): once, and again GAP_WARN_S before each nightfall while it is open ("Numbers (TP)" 13 c)."""
        if self.tick_no % self.TICK != 11:
            return
        self.forges_tell()
        if self.town_plan < 0 or self.night() or self.bot_village():
            self.stuck, self._held = {}, {}
            return
        if self.town_bends:
            self.bends_look()
        queue = self._wall_plan()[0]
        self._stand_look(queue)
        self._held_look(queue)
        self.doors_look()
        if not queue:
            return
        rows = [row for row, _ in self.hrows.values()]
        found, blocked, held = {}, {}, {}
        open_ = any(row[7] < 3 and self._plan_ident(row)[0] == "line" for row in rows)
        late = self._night_times()[1] - self.t <= GAP_WARN_S * self._f()
        ids = {it: at for at, it in self._wall_items[1].items()}
        for it, _ in queue:
            b, who = self._in_its_place(it, rows), self.stuck.get(it[2:4])
            if b is not None:
                blocked[ids[it]] = b
            elif who is not None:
                found.setdefault((who[0], it[2:4]), (*who[1:], it))
            elif self._held_long(it, late):
                why = "somebody keeps standing in its place" if self._held[it[2:4]].person else "something keeps it from being built"
                held.update({(pid, it[2:4]): (pid, why, it) for pid in self._gap_people(ids[it])})
            else:
                open_ = True
        if open_:  # one can still be built: only what stays open all the same is told, before the night
            if late:
                self._gaps_say(held, late)
            return
        found.update(held)
        for at in self.bend_round(blocked, not found):  # buildings only, and no bend while somebody stands in another gap
            b = blocked[at]
            found.setdefault(b.bid, (b.owner, f"your {b.kind} is in its place", self._wall_items[1][at]))
        self._gaps_say(found, late)

    def _gaps_say(self, found, late):
        for key, (pid, why, it) in found.items():
            told = self.gaps_told.get(key)
            if pid and (told is None or late and told < self.day) and self._present(pid):  # "": nobody to tell
                self.gaps_told[key] = self.day if late else self.day - 1
                _, _, x, y, along, _ = it
                v = self.m["village"]
                wall = ("north" if y > v["y"] else "south") if along else ("east" if x > v["x"] else "west")
                self.emit("word", side=self.HUMANS_SIDE, to=pid, line=f"Gap in the {wall} wall: {why}.")

    def _held_look(self, queue):
        """`_held`: which of the last missing pieces can't be put up now for another reason than the stock, and since when.
        Asked as a bot asks before it builds (`can_place`), so nobody hears of what a bot couldn't know."""
        now, bot = {}, next((u.pid for u in self._hand_bots()), None)
        for it in (q[0] for q in queue) if len(queue) <= HELD_LOOK else ():
            if it[2:4] in self.stuck or not self._afford(COST[it[1]]):
                continue  # that person is told already; the wood is short: it waits for that
            why = self.can_place(it[1], it[2], it[3], along_x=it[4], owner=bot, f=it[5])
            if getattr(why, "code", "") not in ("occupied", "blocked", "torch", "forge_yard"):
                continue
            old = self._held.get(it[2:4])
            if old is None or self.t - old.seen > AWAY_S:
                old = SimpleNamespace(since=self.t, still=self.t, who=None)
            old.seen, old.person = self.t, why.code == "occupied"
            if old.person:  # one of them all the time, or people walking through one after the other (a gate)?
                x0, y0, x1, y1 = self.footprint(it[1], it[2], it[3], it[4])
                seen = self.seen[self.HUMANS_SIDE]  # as `can_place`: a hidden vampire there is never counted
                who = {u.uid for u in self.units.values() if u.alive and (u.side == self.HUMANS_SIDE or u.uid in seen) and
                       x0 - 0.5 <= u.x <= x1 + 0.5 and y0 - 0.5 <= u.y <= y1 + 0.5}
                old.who = who if old.who is None else old.who & who
                if not old.who and who:
                    old.who, old.still = who, self.t
            now[it[2:4]] = old
        self._held = {**{at: v for at, v in self._held.items() if self.t - v.seen <= AWAY_S}, **now}

    def _held_long(self, it, late):
        """Kept out for HELD_S by the same one or thing; before the night also by many who walk through."""
        v = self._held.get(it[2:4])
        return v is not None and v.seen == self.t and self.t - (v.since if late or not v.person else v.still) >= HELD_S * self._f()

    def _gap_people(self, at):
        """Who hears of a gap nobody chose: whose building the wall goes round there, else every person of the village."""
        gone = next((gone for gone, new in self.town_bends.items() if any(ident(p) == at for p in new)), ())
        by = {b.owner for b in self.buildings.values() for g in gone if overlap(self._plan_ident(b.row())[1:], g[1:])}
        people = [u.pid for u in self._players() if u.side == self.HUMANS_SIDE and u.pid not in self.bots]
        return [pid for pid in people if pid in by] or people

    # ------------------------------------------------------------------------------------------- the door of a building on the line
    def doors_look(self):
        """A person's building that stands on the line is built, and a storehouse used, from inside: its door point moves to a
        side toward the town when it is outside or on a piece of the line. The building itself, front and all, stays. (A
        forge has `at`.)"""
        key = self.hknown_ver, self.town_ver, self.town_plan, self.nav.nav_version, len(self.buildings)
        if self._doors == key:
            return
        self._doors, line, town = key, None, None
        for b in self.buildings.values():
            if b.kind in WALLS or b.kind == "forge" or b.done and b.kind != "storehouse" or not self._inside_line(b.cx, b.cy):
                continue
            if line is None:
                line, town = [self._plan_foot(p) for p in self.town_lay()["line"]], self.wall_inside()

            def fits(x, y):
                k = self.nav.cell_of(x, y)
                return k >= 0 and bool(self.nav.walk[k]) and (k in town.cells if town is not None else self._inside_line(x, y)) and \
                    not any(x0 <= x <= x1 and y0 <= y <= y1 for x0, y0, x1, y1 in line)
            if b.door is None or not fits(*b.door):
                b.door = self._door(b, fits=fits) or b.door

    # ------------------------------------------------------------------------------------------- who waits
    def due_feet(self):
        """The footprints of the plan's line that are still to come, as the humans remember it."""
        if self.town_plan < 0:
            return ()
        key = self.hknown_ver, self.town_ver, self.town_plan
        if self._due[0] != key:
            self._due = key, tuple(self.footprint(*it[1:5]) for it, _ in self._wall_plan()[0])
        return self._due[1]

    def _on_due(self, x, y):
        return next((f for f in self.due_feet() if f[0] - 0.5 <= x <= f[2] + 0.5 and f[1] - 0.5 <= y <= f[3] + 0.5), None)

    @staticmethod
    def _idle(u):
        return u.state == 0 and u.mx == 0.0 and u.my == 0.0 and not u.path and u.preq is None

    def _villager_beside(self, u, dt, f, think):
        """`_villager` in a village with people. Whoever was asked off a spot (`aside`) goes there whatever job it waits in, and
        comes back to that job as soon as there is work: it looks 4 times a second, as always. By day nobody waits on a
        piece of the wall that is still to come."""
        if u.target is not None:
            u.aside = None  # attacked: it strikes back first (`_strike` moves it)
            self._villager(u, dt, f, think)
            return
        at = u.aside
        if at is not None and (math.hypot(at[0] - u.x, at[1] - u.y) <= 0.5 or not self.steps_aside(u) or u.job and u.job[0] == "hold"):
            at = u.aside = None
            self._halt(u)
        if at is not None:
            if think:
                way = u.path, u.preq, u.dest, u.mx, u.my, u.state
                u.aside = None
                self._halt(u)
                self._villager(u, dt, f, think)
                if not self._idle(u) or u.job and u.job[0] == "hold":
                    return  # there is work
                u.aside = at
                u.path, u.preq, u.dest, u.mx, u.my, u.state = way
            job = u.job
            self._goto(u, *at, repath=2.0)
            if u.job != job:  # no way there
                u.job, u.aside = job, None
            return
        self._villager(u, dt, f, think)
        if think and self.phase == "day" and self._dusk is None and self._idle(u) and self.steps_aside(u):
            due = self._on_due(u.x, u.y)
            if due is not None:
                self._step_aside(u, due, None)

    def _stand_look(self, queue):
        """Who keeps a missing piece of the line out by standing there on a person's word, for STAND_S already: `stuck`,
        {the piece's place: (uid, that person, the words for them)}. Everybody else walks on, or steps aside (`_clear_spot`)."""
        self.stuck, there, on = {}, [], {}
        for u in self.units.values() if queue else ():
            if not u.alive or u.side != self.HUMANS_SIDE:
                continue
            if u.pid is not None:
                pid, why = u.pid, "you stand in its place"
            elif u.leader is not None and (hero := self.units.get(u.leader)) is not None:
                pid, why = hero.pid, "somebody who follows you stands in its place"
            elif self.is_posted(u):
                pid, why = self.posted_by(u), "somebody you posted stands in its place"
            else:
                continue
            if pid is not None and pid not in self.bots:
                there.append((u, pid, why))
        for it, _ in queue if there else ():
            x0, y0, x1, y1 = self.footprint(it[1], it[2], it[3], it[4])
            for u, pid, why in there:
                if x0 - 0.5 <= u.x <= x1 + 0.5 and y0 - 0.5 <= u.y <= y1 + 0.5:
                    at = u.uid, it[2:4]
                    since, seen = self._on_line.get(at, (self.t, self.t))
                    on[at] = since if self.t - seen <= AWAY_S else self.t, self.t
                    if self.t - on[at][0] >= STAND_S * self._f():
                        self.stuck.setdefault(it[2:4], (u.uid, pid, why))
        self._on_line = {**{at: v for at, v in self._on_line.items() if self.t - v[1] <= AWAY_S}, **on}

    # ------------------------------------------------------------------------------------------- who came there through a job
    def posted_by(self, v):
        """Whose choice it is that v holds just there: who sent it (Guard) or led it there and let it go (H), and who gave it
        its last order when nothing tells how it came there ("": not known). None: nobody's, a job ended there or the village sent it."""
        if not v.job or v.job[0] != "hold":
            return None
        if v.stand is not None and v.stand[0] == v.job:
            pid = v.stand[1]
            if pid is not None and pid not in self.bots:
                return pid
            if pid is None and v.kind == self.VILLAGER:
                return None
        return (v.hand or "") if v.by_hand else None

    def is_posted(self, v) -> bool:
        return self.posted_by(v) is not None

    def steps_aside(self, v) -> bool:
        """May v be asked off a piece of the line that is due? Only where no person chose its place: a worker that built,
        mended or carried and now waits there, with a player's mark too, for it goes on with its job; and whom no person gave
        an order. Everybody else stays, and that person is told (`_gap_tick`)."""
        return v.alive and v.side == self.HUMANS_SIDE and v.pid is None and v.leader is None and \
            v.kind in (self.VILLAGER, self.SOLDIER) and v.uid not in self._arming and not self.is_posted(v)

    def _step_aside(self, v, at, pads):
        x0, y0, x1, y1 = at
        here = x0 - 0.5 <= v.x <= x1 + 0.5 and y0 - 0.5 <= v.y <= y1 + 0.5
        if v.job and v.job[0] == "hold":
            if x0 - 1.0 <= v.job[1] <= x1 + 1.0 and y0 - 1.0 <= v.job[2] <= y1 + 1.0:
                spot = self._spot_inside(v.job[1], v.job[2], at) or self._aside_spot(v, at, pads)
                if spot is not None:
                    old, v.job = v.job, ("hold", *spot)
                    v.stand = v.job, None
                    if v.mend_base == old:  # what it comes back to between two repairs or weapons
                        v.mend_base = v.job
                    if v.post is not None:
                        self._leave_post(v)
        elif here and v.kind == self.VILLAGER and (not v.carry or not self.storehouses()) and not v.path and v.mx == 0.0 and v.my == 0.0:
            v.aside = self._spot_inside(v.x, v.y, at) or self._aside_spot(v, at, pads)

    def _spot_inside(self, x, y, at=None):
        """The nearest open ground inside the plan's line, 1 m off its every piece (and off `at`), a few metres from x, y; or None."""
        line = [self._plan_foot(p) for p in self.town_lays[self.town_plan]["line"]] if self.town_plan >= 0 else []
        line += [at] if at else []
        nav = self.nav
        for r in SPOT_RINGS:
            best = None
            for i in range(16):
                px, py = x + r * math.cos(i * math.pi / 8), y + r * math.sin(i * math.pi / 8)
                k = nav.cell_of(px, py)
                if k < 0 or not nav.walk[k] or not self._inside_line(px, py) or \
                        any(a - 1.0 <= px <= c + 1.0 and b - 1.0 <= py <= d + 1.0 for a, b, c, d in line):
                    continue
                d = math.dist((px, py), (self.m["village"]["x"], self.m["village"]["y"]))
                if best is None or d < best[0]:
                    best = d, px, py
            if best is not None:
                return best[1:]
        return None

    def off_the_line(self, x, y):
        """Where a worker of a village with people stays when its work at x, y is done: there, or just inside where a piece of the plan's line is to come."""
        if self.town_plan < 0 or self.bot_village() or self._on_due(x, y) is None:
            return x, y
        return self._spot_inside(x, y) or (x, y)

    def _people_rows(self):
        """The rows `_in_its_place` can find something in, as the humans remember them: the buildings of people. For whoever asks
        about many pieces at once: most of a village's buildings are its own wall."""
        return [row for bid, (row, _) in self.hrows.items()
                if (b := self.buildings.get(bid) or self.lost_known(bid)) is not None and b.owner is not None and b.owner not in self.bots]

    def _in_its_place(self, it, rows):
        """The person's building, as the humans remember it, that keeps this piece of the line out: it stands there, or is a
        forge that is worked from there and has no other side. None: nothing of the kind."""
        if not rows:
            return None
        _, kind, x, y, along, _ = it
        x0, y0, x1, y1 = self.footprint(kind, x, y, along)
        cells = self.nav._cells_in_rect(x0, y0, x1, y1)
        bot = next((u.pid for u in self._hand_bots()), None)
        for row in rows:
            on = row[2] < x1 and x0 < row[4] and row[3] < y1 and y0 < row[5]
            if not on and KINDS[row[1]] != "forge":
                continue
            b = self.buildings.get(row[0]) or self.lost_known(row[0])
            if b is None or b.owner is None or b.owner in self.bots:
                continue
            if on or self._smith_cell(b.cx, b.cy, b.at) in cells and self._yard_gives(b, cells, kind, bot) is None:
                return b
        return None

    # ------------------------------------------------------------------------------------------- how many
    def _hand_bots(self):
        """The living hero bots of the village."""
        return [u for u in self._players() if u.side == self.HUMANS_SIDE and u.alive and u.pid in self.bots]

    def _open_hands(self):
        return [h for u in self._hand_bots() for h in self.bot_hands.get(u.pid, ()) if h.bid is not None or h.uid is not None]

    def _hand_cap(self):
        workers = sum(v.kind == self.VILLAGER for v in self._townspeople())
        return -(-workers // CAP_WORKERS)

    def _hand_most(self):
        """(`_hand_cap`, `_dawn_covered`), counted once a tick."""
        key = self.tick_no, self.res["food"], self.res["water"]
        if self._hand_look[0] != key:
            self._hand_look = (key, self._hand_cap(), self._dawn_covered())
        return self._hand_look[1:]

    def _people_hands(self):
        """The villagers people gave "Build the plan", as far as the village knows."""
        if not self.planners:
            return 0
        away = {v.uid for v in self.away if v.plan}
        return sum(uid in away or (v := self.units.get(uid)) is not None and v.alive and bool(v.plan) for uid in self.planners)

    def _dawn_covered(self):
        """Do food and water in stock each cover the next dawn?"""
        people = sum(1 for v in self.units.values() if v.alive and v.side == self.HUMANS_SIDE) + len(self.away)
        return all(self.res[k] >= n for k, n in upkeep_need(people).items())

    def _hand_room(self, u, hand):
        """May this hand of u's take on a new piece? Its only one always; a second while the village has room for it, each
        bot without a site counted with the one it may have."""
        if not any(h is not hand and (h.bid is not None or h.uid is not None) for h in self.bot_hands[u.pid]):
            return True
        cap, covered = self._hand_most()
        if not covered:
            return False
        n = self._people_hands()
        for b in self._hand_bots():
            n += max(1, sum(h is not hand and (h.bid is not None or h.uid is not None) for h in self.bot_hands.get(b.pid, ())))
        return n < cap

    def _good_of(self, v):
        work = self._work_of(v)
        return "food" if work in FOOD else work

    def _lone_goods(self):
        """The goods with one worker at work on them, or none, as far as the village knows."""
        n = Counter(self._good_of(v) for v in self._townspeople() if v.kind == self.VILLAGER)
        return {good for good in ("water", "wood", "stone", "food") if n[good] <= 1}

    # ------------------------------------------------------------------------------------------- the day
    def _hands_see(self, u):
        """u's hands as they are: a finished or cancelled site and a worker somebody took are gone from them; an own
        site no hand has (a seat given to a bot) goes to one."""
        hands = self.bot_hands.setdefault(u.pid, [Hand() for _ in range(HANDS)])
        for h in hands:
            if h.bid is not None:
                b = self.buildings.get(h.bid) or self.lost_known(h.bid)
                if b is None or b.done:
                    h.bid = None
            v = self.units.get(h.uid)
            if v is None or not v.alive or v.leader != u.uid or v.by_hand:
                h.uid = None
        for b in self.buildings.values():
            if b.owner == u.pid and not b.done and all(h.bid != b.bid for h in hands):
                h = next((h for h in hands if h.bid is None), None)
                if h is None:
                    break
                h.bid = b.bid
        return hands

    def _hand_item(self, u, hand):
        """`hand_next`, when it may take on a piece at all; looked up once a look."""
        if hand.next is None or hand.next[0] != self.tick_no:
            hand.next = self.tick_no, self.hand_next(hand) if self._hand_room(u, hand) else None
        return hand.next[1]

    def hands_free(self, u):
        """On a think tick: whoever has nothing to build goes back to its own job now, without waiting for the bot's other hand."""
        hands = self._hands_see(u)
        for h in hands:
            h.next = None
        if u.pid in self.bot_raids:
            return
        busy = {h.uid for h in hands if h.uid is not None and
                (h.bid is not None or self._hand_item(u, h) is not None)}
        gone = [v for v in self.units.values() if v.alive and v.leader == u.uid and v.uid not in busy]
        if gone:
            self._let_go(u, gone)
            for h in hands:
                if h.uid not in busy:
                    h.uid = None

    def _hand_works(self, hand):
        """Is somebody at this hand's site, or will be?"""
        job = ("build", hand.bid)
        if hand.uid is not None and self.units[hand.uid].job == job:
            return True
        return any(v.alive and (v.job == job or job in v.errands) or self.night_jobs.get(uid) == job
                   for uid, v in self.units.items())

    def hands_build(self, u) -> bool:
        """Its share of the plan, each hand its site, one order a look; what is out of reach it walks up to, the nearest
        first. True while it walks."""
        far, new = [], 0
        for h in self.bot_hands.get(u.pid) or self._hands_see(u):
            if h.bid is not None:
                if self._hand_works(h):
                    continue
                b = self.buildings.get(h.bid) or self.lost_known(h.bid)
                it, x, y = None, b.cx, b.cy
            else:
                new += h.uid is None
                it = self._hand_item(u, h) if h.uid is not None or new < 2 else None  # with both free the second comes after
                if it is None:
                    continue
                x, y = self.plan_pos(it)
            d = math.hypot(x - u.x, y - u.y)
            if d > COMMAND_R - 4:
                far.append((d, x, y))
                continue
            if h.uid is None:
                if self._hand_worker(u, h) is None:
                    continue
                return False  # what it builds is paid at the next look
            v = self.units[h.uid]
            if it is None:
                self._start_errand(v, ("build", h.bid))
            elif b := self.plan_do(u, it, v):
                h.bid = b.bid
                if it[1] in WALLS:
                    h.last = (x, y)
            return False
        if not far:
            return False
        _, x, y = min(far)
        self._goto(u, x, y, repath=2.0)
        return True

    def _hand_worker(self, u, hand):
        """Takes a worker for this hand of those around u that a bot may take, for a second hand never the last one on a
        good. None when there is none."""
        far = {}  # uid -> how far from u, of who is within reach
        for v in self.units.values():
            if v.kind == self.VILLAGER and v.leader is None and v.alive and v.side == self.HUMANS_SIDE:
                d = math.hypot(v.x - u.x, v.y - u.y)
                if d <= COMMAND_R:
                    far[v.uid] = d
        free = [v for uid in far if self.bot_may(v := self.units[uid])]
        if any(h is not hand and (h.bid is not None or h.uid is not None) for h in self.bot_hands[u.pid]):
            lone = self._lone_goods()
            free = [v for v in free if self._good_of(v) not in lone]
        if not free:
            return None
        v = min(free, key=lambda v: (self._builder_rank(v), far[v.uid], v.uid))
        self.follow_act(u, {"v": [v.uid]})  # FC8: the players' act and checks
        if v.leader != u.uid:
            return None
        hand.uid = v.uid
        return v
