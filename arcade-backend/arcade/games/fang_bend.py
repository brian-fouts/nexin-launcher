"""Of Fire and Fang, the wall goes round a person's building (docs/arcade/of-fire-and-fang.md "Numbers (TP)" item 13 b and d).

Something of a person's stands in the place of a piece of the plan's line. Bots never touch it, so they close the ring round
it on the outside: the shortest chain of walls that joins the two pieces beside the gap, at most BEND_MAX.

- Only beside people, with a bot that builds walls (`can_bend`), once every other piece stands and the building has been
  there for BEND_AFTER_S. Nothing fits: the gap stays, with its line (fang_walls._gap_tick).
- From then on the chain IS the plan's line there: `town_lay()` is the plan's layout with it, and everything that asks for
  the line asks for that. So it counts in "k of n", is repaired, rebuilt in its place and never beside the straight piece.
- It stays when the building goes. Only a bend not finished yet gives way to the straight line, when that needs fewer pieces.
- The town's only gate is never replaced. A chain is walls only, keeps clear of the gates, leaves nobody shut in.
- All of it from the humans' memory, and for the humans alone (TP-R1): the vampires meet ordinary walls."""
import heapq
import math

from . import fang_plans
from .fang_plans import WALLS, cells, ident, meets, overlap
from .fang_village import COST, FACINGS, KINDS, NAV_FREE, NEST_CLEAR, num

BEND_MAX = 8  # pieces, 80 wood
BEND_AFTER_S = 60.0  # the building has been there so long (x f)
GATE_CLEAR = 2  # cells before and behind a gate stay open (one of its two may go to a bend that begins there)
ROUND = 10  # cells round the line the way out is looked for in
TRIES = 4  # chains looked at, the shortest first
ASK_S = 0.3  # a person's page may ask so often whether the wall goes round what they hold
NOTHING, GAP, AROUND = range(3)  # the answer (fx `wallask`, r)


def _joins():
    """For a piece along x (0) and one across (1) at cell 0, 0: every (di, dj, way) of a piece that joins it (`meets`)."""
    reach = range(-3, 4)
    return tuple(tuple((i, j, f) for f in (0, 1) for i in reach for j in reach if meets(("wall", 0, 0, way), ("wall", i, j, f)))
                 for way in (0, 1))


JOINS = _joins()


def chains(a, b, free, stands, mid, limit):
    """Chains of at most `limit` pieces (i, j, way) from piece a to piece b of the line, each joined to the next, the
    fewest new pieces first, then those closest to `mid`. `free(i, j)`: may a new wall stand on that cell; `stands`: the
    (i, j, way) of walls that are there already and may be part of it."""
    goal = cells(b)
    ends = {(b[1] - i, b[2] - j, way) for way in (0, 1) for i, j, f in JOINS[way] if f == b[3] % 2}
    heap, best, n = [(0, 0.0, 0, (a[1], a[2], a[3] % 2), None)], {}, 0
    while heap:
        new, off, _, at, path = heapq.heappop(heap)
        if path is not None and at in ends:
            out = []
            while path is not None:
                out.append(path[0])
                path = path[1]
            yield out[::-1]
            continue
        if best.get(at, (math.inf,)) < (new, off):
            continue
        size = path[2] if path is not None else 0
        for di, dj, way in JOINS[at[2]]:
            nxt = i, j, way = at[0] + di, at[1] + dj, way
            box = (i, j, i + 2 - way, j + 1 + way)
            apart = max(goal[0] - box[2], box[0] - goal[2], goal[1] - box[3], box[1] - goal[3], 0)
            if size + 1 + (apart + 1) // 2 > limit:
                continue
            there = nxt in stands
            if not there and not (free(i, j) and free(box[2] - 1, box[3] - 1)):
                continue
            cost = new + (not there), off + math.hypot((box[0] + box[2]) / 2 - mid[0], (box[1] + box[3]) / 2 - mid[1])
            if cost >= best.get(nxt, (math.inf,)):
                continue
            p = path
            while p is not None and not overlap(p[3], box):
                p = p[1]
            if p is not None:
                continue
            best[nxt] = cost
            n += 1
            heapq.heappush(heap, (*cost, n, nxt, (nxt, path, size + 1, box)))


def gate_leads(at, seen):
    """Does one of the gate's cells lead from ground in `seen` to ground in `seen`?"""
    i0, j0, i1, j1 = at
    ways = [((i, j0 - 1), (i, j1)) for i in range(i0, i1)] if i1 - i0 == 2 else [((i0 - 1, j), (i1, j)) for j in range(j0, j1)]
    return any(a in seen and b in seen for a, b in ways)


class Bends:
    """Mixin for `fang.Game` (needs fang_town.TownPlans, fang_build.PlanBuild and fang_walls.BotWalls)."""

    def _bends_init(self):
        self.town_bends = {}  # the identities of the straight pieces left out, in wall order -> the pieces that stand for them
        self.bend_done = set()  # the identities of bends that have been closed once: they stay
        self._bend_n = 0  # a change of `town_bends`
        self._bend_lay = (None, None)  # ((plan, _bend_n), `town_lay()`)
        self._bend_seen = (None, {})  # ((what the humans remember, the plan), {a stretch of missing pieces: `bend_for`})
        self._ask_t = {}  # pid -> when its page last asked

    # ------------------------------------------------------------------------------------------- the line as it is now
    def town_lay(self):
        """The layout of the plan in force, bends and all."""
        lay = self.town_lays[self.town_plan]
        if not self.town_bends:
            return lay
        key = self.town_plan, self._bend_n
        if self._bend_lay[0] != key:
            bend = {at: gone for gone in self.town_bends for at in gone}
            line, pieces, put = [], [], set()
            for p in lay["line"]:
                gone = bend.get(ident(p))
                if gone is None:
                    line.append(p)
                elif ident(p) == gone[0]:
                    line += self.town_bends[gone]
            for p in lay["pieces"]:
                gone = bend.get(ident(p))
                if gone is None:
                    pieces.append(p)
                elif gone not in put:
                    put.add(gone)
                    pieces += self.town_bends[gone]
            self._bend_lay = key, {**lay, "line": line, "pieces": pieces}
        return self._bend_lay[1]

    def _set_line(self, line):
        """This is the line from now on: `town_bends` from what of it isn't the plan's own."""
        ring = [ident(p) for p in self.town_lays[self.town_plan]["line"]]
        at = {i: k for k, i in enumerate(ring)}
        first = next(k for k, p in enumerate(line) if ident(p) in at)
        line = [*line[first:], *line[:first + 1]]
        self.town_bends, last, new = {}, None, []
        for p in line:
            k = at.get(ident(p))
            if k is None:
                new.append(p)
                continue
            if new:
                n = (k - last - 1) % len(ring)
                self.town_bends[tuple(ring[(last + 1 + m) % len(ring)] for m in range(n))] = tuple(new)
                new = []
            last = k
        self._bend_n += 1
        self.town_ver += 1

    def bends_switch(self):
        """Another plan: the bends stand where its line runs the same way (today all three share one line)."""
        self._bend_n += 1
        ring = {ident(p) for p in self.town_lays[self.town_plan]["line"]} if self.town_bends else ()
        if any(at not in ring for gone in self.town_bends for at in gone):
            self.town_bends, self.bend_done = {}, set()

    def _swap(self, run, chain):
        """These pieces of the line, one stretch in wall order, make way for those."""
        line, gone = list(self.town_lay()["line"]), set(run)
        k = next(k for k, p in enumerate(line) if ident(p) == run[0])
        line = line[k:] + line[:k]
        self._set_line([*chain, *(p for p in line if ident(p) not in gone)])

    # ------------------------------------------------------------------------------------------- once a second
    def can_bend(self) -> bool:
        """Is there a bot beside the people that builds the line?"""
        return self.hands_on() and any(self._side_of(pid) == self.HUMANS_SIDE for pid in self.bots)

    def bends_look(self):
        """Bends that aren't finished: closed now, or no longer worth it since the building went."""
        known = {self._plan_ident(row): row for row, _ in self.hrows.values()}
        for gone, chain in list(self.town_bends.items()):
            ids = {ident(p) for p in chain}
            if ids <= self.bend_done:
                continue
            if all(at in known and known[at][7] == 3 for at in ids):
                self.bend_done |= ids
                continue
            left = [at for at in gone if at not in known]
            if len(left) < sum(at not in known and at not in self.town_out for at in ids) and self._places_free(left, known.values()):
                self._straight(gone)
                return

    def _straight(self, gone):
        base = [p for p in self.town_lays[self.town_plan]["line"] if ident(p) in gone]
        base.sort(key=lambda p: gone.index(ident(p)))
        self._swap([ident(p) for p in self.town_bends[gone]], base)

    def _places_free(self, ids, rows):
        items = {ident(p): self._piece_item((p, None, fang_plans.spot(self, p), None)) for p in self.town_lays[self.town_plan]["line"]}
        rows = list(rows)
        return not any(overlap(at[1:], self._plan_ident(row)[1:]) for at in ids for row in rows) and \
            all(self._in_its_place(items[at], rows) is None for at in ids)

    def bend_round(self, blocked):
        """`blocked`: every missing piece of the line -> the person's building in its place. Starts a bend that is due.
        Returns the pieces no bend is possible for."""
        lost, key = [], (self.hknown_ver, self.town_ver)
        if not self.can_bend():
            return list(blocked)
        if self._bend_seen[0] != key:
            self._bend_seen = key, {}
        for run in self._stretches(blocked):
            if run not in self._bend_seen[1]:
                self._bend_seen[1][run] = self.bend_for(run)
            chain = self._bend_seen[1][run]
            if chain is None:
                old = next((gone for gone, new in self.town_bends.items() if any(ident(p) in run for p in new)), None)
                if old is not None and not {ident(p) for p in self.town_bends[old]} <= self.bend_done:
                    self._straight(old)  # something stands in the bend's own way: looked at again from the straight line
                    return []
                lost += run
            elif all(self.t - blocked[at].since >= BEND_AFTER_S * self._f() for at in run):
                self._swap(run, chain)
                return []
        return lost

    def _stretches(self, ids):
        """`ids` of the line as stretches in wall order."""
        ring = [ident(p) for p in self.town_lay()["line"]]
        first = next((k for k, at in enumerate(ring) if at not in ids), None)
        if first is None:
            return []
        out, run = [], []
        for at in ring[first + 1:] + ring[:first + 1]:
            if at in ids:
                run.append(at)
            elif run:
                out.append(tuple(run))
                run = []
        return out

    # ------------------------------------------------------------------------------------------- the search
    def bend_for(self, run, more=None):
        """The pieces that go round what stands in the place of `run`, one stretch of the line, or None. `more`: (kind,
        its cells, f) of a building not placed yet, for `wall_ask`: then the rest of the line counts as standing."""
        line = self.town_lay()["line"]
        ring, n = [ident(p) for p in line], len(line)
        k = ring.index(run[0])
        a, b = line[k - 1], line[(k + len(run)) % n]
        if n - len(run) < 3 or ident(a) in self.town_out or ident(b) in self.town_out:
            return None
        rows = [row for row, _ in self.hrows.values()]
        up = {self._plan_ident(row) for row in rows if row[7] == 3 and KINDS[row[1]] == "gate"}
        gates = [p for p in line if p[0] == "gate"]
        rest = [p for p in gates if ident(p) not in run]
        if len(rest) < len(gates) and not (rest if more else up & {ident(p) for p in rest}):
            return None  # the town's only gate
        base = {ident(p) for p in self.town_lays[self.town_plan]["line"]}
        limit, m = BEND_MAX, k - 1
        while ring[m] not in base:  # with a bend it goes on from
            limit, m = limit - 1, m - 1
        m = k + len(run)
        while ring[m % n] not in base:
            limit, m = limit - 1, m + 1
        if limit < 1:
            return None
        taken, stands = self._bend_ground(run, line, rows, more)
        i0, j0, i1, j1 = box = self._line_cells()
        nav, c = self.nav, self.nav.cell
        ox, oy = fang_plans.origin(self)
        oi, oj = round((ox - nav.x0) / c), round((oy - nav.y0) / c)
        px0, py0, px1, py1 = self.play
        nests = [s for area in self.m["nest_areas"] for s in area["spots"]]
        known = {}

        def free(i, j):
            at = i, j
            if at not in known:
                x, y, u, v = ox + i * c, oy + j * c, oi + i, oj + j
                known[at] = at not in taken and not (i0 < i < i1 - 1 and j0 < j < j1 - 1) and 0 <= u < nav.w and 0 <= v < nav.h and \
                    nav.static_walk[v * nav.w + u] == 1 and not nav.water[v * nav.w + u] and \
                    px0 + 2 <= x and x + c <= px1 - 2 and py0 + 2 <= y and y + c <= py1 - 2 and \
                    not any(x - NEST_CLEAR <= s["x"] <= x + c + NEST_CLEAR and y - NEST_CLEAR <= s["y"] <= y + c + NEST_CLEAR for s in nests)
            return known[at]

        mids = [((at[1] + at[3]) / 2, (at[2] + at[4]) / 2) for at in run]
        mid = sum(x for x, _ in mids) / len(mids), sum(y for _, y in mids) / len(mids)
        found = chains(a, b, free, stands, mid, limit)
        for _, chain in zip(range(TRIES), found):
            out = tuple(("wall", i, j, (1 if i + 0.5 < mid[0] else 3) if way else (2 if j + 0.5 < mid[1] else 0)) for i, j, way in chain)
            if self._way_out(rows, line, run, out, more, box, (oi, oj)):
                return out
        return None

    def _line_cells(self):
        """The box round the plan's straight line, in cells."""
        at = [cells(p) for p in self.town_lays[self.town_plan]["line"]]
        return tuple(f(p[k] for p in at) for k, f in enumerate((min, min, max, max)))

    def _bend_ground(self, run, line, rows, more):
        """(the cells no piece of a bend may take, the walls that stand and may be part of it)."""
        taken, stands, ring = set(), set(), {ident(p) for p in line}

        def take(at):
            taken.update((i, j) for i in range(at[0], at[2]) for j in range(at[1], at[3]))

        def yard(i0, j0, f):
            taken.add(self._bend_yard(i0, j0, f))

        def gate(at):
            wide = at[3] - at[1] == 2
            for i, j in ((at[1], at[2]), (at[3] - 1, at[4] - 1)):
                if not any(overlap((i - 1, j - 1, i + 2, j + 2), gone[1:]) for gone in run):  # beside the gap the bend may begin at its post
                    take((i, j - GATE_CLEAR, i + 1, j + 1 + GATE_CLEAR) if wide else (i - GATE_CLEAR, j, i + 1 + GATE_CLEAR, j + 1))

        for row in rows:
            at, kind = self._plan_ident(row), KINDS[row[1]]
            take(at[1:])
            if kind == "wall" and at not in ring and at not in self.town_out:
                stands.add((at[1], at[2], int(at[3] - at[1] == 1)))
            elif kind == "gate":
                gate(at)
            elif kind == "forge":
                b = self.buildings.get(row[0]) or self.lost_known(row[0])
                if b is None or b.owner is None or b.owner in self.bots:  # a person's is worked from another side then (13 a)
                    yard(at[1], at[2], row[9] if b is None else b.at)
        for p in self.town_lay()["pieces"]:
            at = ident(p)
            if at not in run and at not in self.town_out:
                take(at[1:])
                if p[0] == "gate":
                    gate(at)
        for at in self.town_out:  # what a person took down stays down
            if at[0] == "line":
                take(at[1:])
        if more:
            take(more[1])
        return taken, stands

    def _bend_yard(self, i0, j0, f):
        """The cell a forge on i0, j0 (its low corner) is worked from at its side f."""
        (x, y), nav = fang_plans.origin(self), self.nav
        v, u = divmod(self._smith_cell(x + (i0 + 1) * nav.cell, y + (j0 + 1) * nav.cell, f), nav.w)
        return u - round((x - nav.x0) / nav.cell), v - round((y - nav.y0) / nav.cell)

    def _way_out(self, rows, line, run, chain, more, box, off):
        """With the ring closed that way and its gates open: is there a way out of the town, and nobody walled in beside the bend?"""
        nav, (oi, oj) = self.nav, off
        shut, house = set(), None

        def take(at):
            shut.update((i, j) for i in range(at[0], at[2]) for j in range(at[1], at[3]))

        for row in rows:
            at, kind = self._plan_ident(row), KINDS[row[1]]
            if kind == "storehouse" and house is None:
                house = at[1:]
            if kind != "gate" and kind not in NAV_FREE:
                take(at[1:])
        for p in (*line, *chain):
            if p[0] != "gate" and ident(p) not in run:
                take(cells(p))
        if more and more[0] not in NAV_FREE:
            take(more[1])
        if house is None:
            return False
        i0, j0, i1, j1 = box[0] - ROUND, box[1] - ROUND, box[2] + ROUND, box[3] + ROUND

        def walk(at):
            u, v = oi + at[0], oj + at[1]
            return i0 <= at[0] < i1 and j0 <= at[1] < j1 and at not in shut and 0 <= u < nav.w and 0 <= v < nav.h and \
                nav.static_walk[v * nav.w + u] == 1

        start = next((at for i in range(house[0] - 1, house[2] + 1) for j in (house[1] - 1, house[3]) if walk(at := (i, j))), None)
        if start is None:
            return False
        seen, todo = {start}, [start]
        while todo:
            i, j = todo.pop()
            for at in ((i - 1, j), (i + 1, j), (i, j - 1), (i, j + 1)):
                if at not in seen and walk(at):
                    seen.add(at)
                    todo.append(at)
        if not any(at[0] in (i0, i1 - 1) or at[1] in (j0, j1 - 1) for at in seen):
            return False
        forges = [self._plan_ident(row)[1:3] for row in rows if KINDS[row[1]] == "forge"] + ([more[1][:2]] if more and more[0] == "forge" else [])
        for i, j in forges:  # it can still be worked, from one side at least
            if any(i - 3 <= p[1] <= i + 3 and j - 3 <= p[2] <= j + 3 for p in chain) and \
                    not any(self._bend_yard(i, j, f) in seen for f in range(FACINGS)):
                return False
        for p in line:
            if p[0] == "gate" and ident(p) not in run and not gate_leads(cells(p), seen):
                return False
        for p in chain:
            u0, v0, u1, v1 = cells(p)
            beside = [(i, j) for i in range(u0, u1) for j in (v0 - 1, v1)] + [(i, j) for i in (u0 - 1, u1) for j in range(v0, v1)]
            if any(at not in seen and walk(at) for at in beside):
                return False
        return True

    # ------------------------------------------------------------------------------------------- before the click (13 b)
    def wall_ask(self, pid, msg):
        """{t: "plan", a: "ask", k, f, x, y}: a person holds this building over the line. Answered to them alone (fx
        `wallask`): what the wall does there, if it is put down. Asks come from the page, so they have a clock of their own."""
        kind, f = msg.get("k"), msg.get("f")
        x, y = num(msg.get("x"), math.nan, 0, 2000), num(msg.get("y"), math.nan, 0, 2000)
        if not isinstance(kind, str) or kind not in COST or type(f) is not int or not 0 <= f < FACINGS or math.isnan(x) or math.isnan(y) or self.town_plan < 0 or \
                self.t - self._ask_t.get(pid, -1e9) < ASK_S - 1e-9:
            return
        self._ask_t[pid] = self.t
        x0, y0, *_ = foot = self.footprint(kind, x, y, f % 2 == 0)
        self.emit("wallask", side=self.HUMANS_SIDE, to=pid, kd=kind, f=f, x=x0, y=y0, r=self.wall_leaves(kind, foot, f))

    def wall_leaves(self, kind, foot, f):
        """NOTHING: that building is in no missing piece's way. GAP: it leaves one. AROUND: the bots will build round it."""
        (ox, oy), c = fang_plans.origin(self), self.nav.cell
        at = tuple(round(v / c) for v in (foot[0] - ox, foot[1] - oy, foot[2] - ox, foot[3] - oy))
        rows = [row for row, _ in self.hrows.values()]
        known = {self._plan_ident(row) for row in rows}
        left = [e for e in self._plan_pieces() if e[1][0] == "line" and e[1] not in known and e[1] not in self.town_out]
        over = {e[1] for e in left if overlap(e[1][1:], at)}
        if not over or kind in WALLS and ("line", *at) in over:
            return NOTHING
        if self.can_bend():
            over |= {e[1] for e in left if e[1] not in over and self._in_its_place(self._piece_item(e), rows) is not None}
            if all(self.bend_for(run, (kind, at, f)) for run in self._stretches(over)):
                return AROUND
        return GAP
