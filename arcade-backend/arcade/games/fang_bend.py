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
from types import SimpleNamespace

from . import fang_plans
from .fang_plans import WALLS, cells, ident, meets, overlap
from .fang_village import COST, FACINGS, KINDS, NAV_FREE, NEST_CLEAR, num

BEND_MAX = 8  # pieces, 80 wood
BEND_AFTER_S = 60.0  # the building has been there so long (x f)
GATE_CLEAR = 2  # cells before and behind a gate stay open (one of its two may go to a bend that begins there)
ROUND = 11  # cells round the line the way out is looked for in, the last one a rim; with 8 a 6v6 town lost one bend in six
LOOKS = 2  # new searches in one look, once a second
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


def beside(at, each):
    """The cells along the four sides of a building on `at`."""
    i0, j0, i1, j1 = at
    return each((i0, j0 - 1, i1, j0)) + each((i0, j1, i1, j1 + 1)) + each((i0 - 1, j0, i0, j1)) + each((i1, j0, i1 + 1, j1))


def gate_leads(at, reached):
    """Does one of the gate's cells lead from reached ground to reached ground?"""
    i0, j0, i1, j1 = at
    ways = [((i, j0 - 1), (i, j1)) for i in range(i0, i1)] if i1 - i0 == 2 else [((i0 - 1, j), (i1, j)) for j in range(j0, j1)]
    return any(reached(*a) and reached(*b) for a, b in ways)


def gate_front(at, run):
    """The cells before and behind this gate that stay open, but for its end beside the gap `run`."""
    wide, out = at[3] - at[1] == 2, set()
    for i, j in ((at[1], at[2]), (at[3] - 1, at[4] - 1)):
        if not any(overlap((i - 1, j - 1, i + 2, j + 2), gone[1:]) for gone in run):
            out.update((i, j + d) if wide else (i + d, j) for d in range(-GATE_CLEAR, GATE_CLEAR + 1))
    return out


class Bends:
    """Mixin for `fang.Game` (needs fang_town.TownPlans, fang_build.PlanBuild and fang_walls.BotWalls)."""

    def _bends_init(self):
        self.town_bends = {}  # the identities of the straight pieces left out, in wall order -> the pieces that stand for them
        self.bend_done = set()  # the identities of bends that have been closed once: they stay
        self._bend_n = 0  # a change of `town_bends`
        self._bend_lay = (None, None)  # ((plan, _bend_n), `town_lay()`)
        self._bend_seen = (None, {})  # ((what the humans remember, the plan), {a stretch of missing pieces: `bend_for`})
        self._bend_when = {}  # a stretch -> the tick it was last searched
        self._bend_map = (None, None)  # ((hknown_ver, town_ver), `_bend_ground()`)
        self._ask_t = {}  # pid -> when its page last got an answer
        self._asks = {}  # pid -> its latest question not answered yet, in the order they came
        self._ask_seen = (None, {})  # (what the answers go by, {(kind, f, cell): answer})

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

    def bend_round(self, blocked, start=True):
        """`blocked`: every missing piece of the line a person's building is in the place of -> that building. Begins a bend
        that is due, if every other piece stands (`start`). Returns the pieces no bend is possible for. At most LOOKS new
        searches a look, whoever waited longest first; a stretch not searched yet is no answer: neither begun nor told."""
        lost, key = [], (self.hknown_ver, self.town_ver)
        if not self.can_bend():
            return list(blocked)
        if self._bend_seen[0] != key:
            self._bend_seen = key, {}
        runs, seen = self._stretches(blocked), self._bend_seen[1]
        self._bend_when = {run: t for run, t in self._bend_when.items() if run in runs}
        for run in sorted((r for r in runs if r not in seen), key=lambda r: self._bend_when.get(r, -1))[:LOOKS]:
            seen[run], self._bend_when[run] = self.bend_for(run), self.tick_no
        for run in runs:
            if run not in seen:
                continue
            chain = seen[run]
            if chain is None:
                old = next((gone for gone, new in self.town_bends.items() if any(ident(p) in run for p in new)), None)
                if start and old is not None and not {ident(p) for p in self.town_bends[old]} <= self.bend_done:
                    self._straight(old)  # something stands in the bend's own way: looked at again from the straight line
                    return []
                lost += run
            elif start and all(self.t - blocked[at].since >= BEND_AFTER_S * self._f() for at in run):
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
        m = self._bend_ground()
        ring, n = m.ring, len(m.ring)
        k = ring.index(run[0])
        a, b = m.line[k - 1], m.line[(k + len(run)) % n]
        if n - len(run) < 3 or ident(a) in self.town_out or ident(b) in self.town_out:
            return None
        rest = [at for at in m.gates if at not in run]
        if len(rest) < len(m.gates) and not (rest if more else m.up & set(rest)):
            return None  # the town's only gate
        limit, j = BEND_MAX, k - 1
        while ring[j] not in m.base:  # with a bend it goes on from
            limit, j = limit - 1, j - 1
        j = k + len(run)
        while ring[j % n] not in m.base:
            limit, j = limit - 1, j + 1
        if limit < 1:
            return None
        held = {(i, j) for i in range(more[1][0], more[1][2]) for j in range(more[1][1], more[1][3])} if more else set()
        for at in m.all_gates:  # beside the gap the bend may begin at a gate's post
            if at not in run:
                held |= gate_front(at, run)
        known, land, on_line, taken = {}, m.land, m.on_line, m.taken

        def free(i, j):
            at = i, j
            ok = known.get(at)
            if ok is None:
                ok = known[at] = at not in held and at not in taken and on_line.get(at, run[0]) in run and land(i, j)
            return ok

        mids = [((at[1] + at[3]) / 2, (at[2] + at[4]) / 2) for at in run]
        mid = sum(x for x, _ in mids) / len(mids), sum(y for _, y in mids) / len(mids)
        found = chains(a, b, free, m.stands, mid, limit)
        for _, chain in zip(range(TRIES), found):
            out = tuple(("wall", i, j, (1 if i + 0.5 < mid[0] else 3) if way else (2 if j + 0.5 < mid[1] else 0)) for i, j, way in chain)
            if self._way_out(m, run, out, more):
                return out
        return None

    def _bend_ground(self):
        """What every search needs of the town as the humans remember it, laid out once a change of it."""
        key = self.hknown_ver, self.town_ver, self.town_plan
        if self._bend_map[0] != key:
            self._bend_map = key, self._ground()
        return self._bend_map[1]

    def _ground(self):
        m, lay = SimpleNamespace(), self.town_lay()
        m.line, m.ring = lay["line"], [ident(p) for p in lay["line"]]
        base = self.town_lays[self.town_plan]["line"]
        m.base = {ident(p) for p in base}
        m.gates = [ident(p) for p in m.line if p[0] == "gate"]
        m.on_line = {(i, j): at for at in m.ring for i in range(at[1], at[3]) for j in range(at[2], at[4])}
        m.all_gates = [at for at in m.gates if at not in self.town_out]
        m.up, m.forges, m.stores, m.taken, m.stands = set(), [], [], set(), set()
        i0, j0, i1, j1 = tuple(f(cells(p)[k] for p in base) for k, f in enumerate((min, min, max, max)))
        nav, c = self.nav, self.nav.cell
        ox, oy = fang_plans.origin(self)
        oi, oj = round((ox - nav.x0) / c), round((oy - nav.y0) / c)
        # the way out is looked for on this grid: 1 where one walks, with a rim of 0; `open`: without the line's walls
        m.i0, m.j0, m.w, m.h = i0 - ROUND, j0 - ROUND, i1 - i0 + 2 * ROUND, j1 - j0 + 2 * ROUND
        grid = bytearray(m.w * m.h)
        for j in range(1, m.h - 1):
            for i in range(1, m.w - 1):
                u, v = oi + m.i0 + i, oj + m.j0 + j
                if 0 <= u < nav.w and 0 <= v < nav.h and nav.static_walk[v * nav.w + u] == 1:
                    grid[j * m.w + i] = 1
        m.house = None

        def shut(g, at):
            for j in range(max(at[1] - m.j0, 0), min(at[3] - m.j0, m.h)):
                for i in range(max(at[0] - m.i0, 0), min(at[2] - m.i0, m.w)):
                    g[j * m.w + i] = 0

        def take(at):
            m.taken.update((i, j) for i in range(at[0], at[2]) for j in range(at[1], at[3]))
        ring = set(m.ring)
        for row, _ in self.hrows.values():
            at, kind = self._plan_ident(row), KINDS[row[1]]
            take(at[1:])
            if kind == "storehouse":
                m.stores.append(at[1:])
            if kind == "wall" and at not in ring and at not in self.town_out:
                m.stands.add((at[1], at[2], int(at[3] - at[1] == 1)))
            elif kind == "gate":
                if row[7] == 3:
                    m.up.add(at)
                if at not in m.all_gates:
                    m.all_gates.append(at)
            elif kind == "forge":
                m.forges.append(at[1:3])
                b = self.buildings.get(row[0]) or self.lost_known(row[0])
                if b is None or b.owner is None or b.owner in self.bots:  # a person's is worked from another side then (13 a)
                    m.taken.add(self._bend_yard(at[1], at[2], row[9] if b is None else b.at))
            if kind != "gate" and kind not in NAV_FREE:
                shut(grid, at[1:])
        for p in lay["pieces"]:
            at = ident(p)
            if at[0] != "line" and at not in self.town_out:
                take(at[1:])
        for at in self.town_out:  # what a person took down stays down
            if at[0] == "line":
                take(at[1:])
        m.open = bytes(grid)
        for at in m.ring:
            if at not in m.gates:
                shut(grid, at[1:])
        m.grid = bytes(grid)
        m.house = min(m.stores, key=lambda at: math.hypot(at[0] + at[2] - i0 - i1, at[1] + at[3] - j0 - j1), default=None)  # the town's own
        px0, py0, px1, py1 = self.play
        nests = [(s["x"], s["y"]) for area in self.m["nest_areas"] for s in area["spots"]]

        def land(i, j):
            """May a wall ever stand on this cell, outside the straight line's inner ground?"""
            x, y, u, v = ox + i * c, oy + j * c, oi + i, oj + j
            return not (i0 < i < i1 - 1 and j0 < j < j1 - 1) and 0 <= u < nav.w and 0 <= v < nav.h and \
                nav.static_walk[v * nav.w + u] == 1 and not nav.water[v * nav.w + u] and \
                px0 + 2 <= x and x + c <= px1 - 2 and py0 + 2 <= y and y + c <= py1 - 2 and \
                not any(x - NEST_CLEAR <= sx <= x + c + NEST_CLEAR and y - NEST_CLEAR <= sy <= y + c + NEST_CLEAR for sx, sy in nests)
        m.land = land
        return m

    def _bend_yard(self, i0, j0, f):
        """The cell a forge on i0, j0 (its low corner) is worked from at its side f."""
        (x, y), nav = fang_plans.origin(self), self.nav
        v, u = divmod(self._smith_cell(x + (i0 + 1) * nav.cell, y + (j0 + 1) * nav.cell, f), nav.w)
        return u - round((x - nav.x0) / nav.cell), v - round((y - nav.y0) / nav.cell)

    def _way_out(self, m, run, chain, more):
        """With the ring closed that way and its gates open: is there a way out of the town by each of them, can every forge
        still be worked, and is nobody walled in beside the bend?"""
        if m.house is None:
            return False
        w, h, walk = m.w, m.h, bytearray(m.grid)

        def each(at):
            return [(j - m.j0) * w + i - m.i0 for i in range(at[0], at[2]) for j in range(at[1], at[3])
                    if 0 <= i - m.i0 < w and 0 <= j - m.j0 < h]
        for at in run:
            for k in each(at[1:]):
                walk[k] = m.open[k]
        for p in chain:
            for k in each(cells(p)):
                walk[k] = 0
        if more and more[0] not in NAV_FREE:
            for k in each(more[1]):
                walk[k] = 0
        i0, j0, i1, j1 = m.house
        start = next((k for k in each((i0 - 1, j0 - 1, i1 + 1, j0)) + each((i0 - 1, j1, i1 + 1, j1 + 1)) if walk[k]), None)
        if start is None:
            return False
        ground = bytes(walk)

        def fill(walk):
            walk[start], todo = 0, [start]  # what is reached is 0 in `walk`, still 1 in `ground`
            while todo:
                k = todo.pop()
                for n in (k - 1, k + 1, k - w, k + w):
                    if walk[n]:
                        walk[n] = 0
                        todo.append(n)
        fill(walk)

        def reached(i, j):
            i, j = i - m.i0, j - m.j0
            return 0 <= i < w and 0 <= j < h and ground[j * w + i] == 1 and walk[j * w + i] == 0
        if not any(ground[k] and not walk[k] for k in (*range(w + 1, 2 * w - 1), *range((h - 2) * w + 1, (h - 1) * w - 1),
                                                       *range(w + 1, (h - 1) * w, w), *range(2 * w - 2, (h - 1) * w, w))):
            return False
        for i, j in m.forges + ([more[1][:2]] if more and more[0] == "forge" else []):  # from one side at least
            if any(i - 3 <= p[1] <= i + 3 and j - 3 <= p[2] <= j + 3 for p in chain) and \
                    not any(reached(*self._bend_yard(i, j, f)) for f in range(FACINGS)):
                return False
        near = [at for at in m.stores + ([more[1]] if more and more[0] == "storehouse" else [])
                if any(overlap((at[0] - 1, at[1] - 1, at[2] + 1, at[3] + 1), cells(p)) for p in chain)]
        if near:  # goods go in and out of a storehouse without leaving the town
            shut = bytearray(ground)
            for at in m.all_gates:
                for k in each(at[1:]):
                    shut[k] = 0
            inner = bytearray(shut)
            fill(inner)
            if not all(any(shut[k] and not inner[k] for k in beside(at, each)) for at in near):
                return False
        if not all(at in run or gate_leads(at[1:], reached) for at in m.gates):
            return False
        for p in chain:
            u0, v0, u1, v1 = cells(p)
            if any(walk[k] for k in beside((u0, v0, u1, v1), each)):
                return False
        return True

    # ------------------------------------------------------------------------------------------- before the click (13 b)
    def wall_ask(self, pid, msg):
        """{t: "plan", a: "ask", k, f, x, y}: a person holds this building over the line. Answered to them alone within
        the next ticks (`asks_tick`, fx `wallask`): what the wall does there, if it is put down. The page asks, not the
        player, so answers have a clock of their own. A question that comes too early waits: the page repeats it only after
        2 s."""
        kind, f = msg.get("k"), msg.get("f")
        x, y = num(msg.get("x"), math.nan, 0, 2000), num(msg.get("y"), math.nan, 0, 2000)
        if not isinstance(kind, str) or kind not in COST or type(f) is not int or not 0 <= f < FACINGS or math.isnan(x) or math.isnan(y) or self.town_plan < 0:
            return
        self._asks.pop(pid, None)
        self._asks[pid] = kind, f, self.footprint(kind, x, y, f % 2 == 0)  # only the latest counts

    def asks_tick(self):
        """Answers what people's pages asked, the oldest question first: at most one new search a tick for them all."""
        if not self._asks or self.town_plan < 0:
            return
        key = self.hknown_ver, self.town_ver, self.town_plan, self.can_bend()
        if self._ask_seen[0] != key:
            self._ask_seen = key, {}
        known, searched = self._ask_seen[1], False
        for pid, (kind, f, foot) in list(self._asks.items()):
            if self.t - self._ask_t.get(pid, -1e9) < ASK_S - 1e-9:
                continue
            at = kind, f, foot[:2]
            if at not in known:
                if searched:
                    continue
                known[at], searched = self.wall_leaves(kind, foot, f), True
            del self._asks[pid]
            self._ask_t[pid] = self.t
            self.emit("wallask", side=self.HUMANS_SIDE, to=pid, kd=kind, f=f, x=foot[0], y=foot[1], r=known[at])

    def wall_leaves(self, kind, foot, f):
        """NOTHING: that building is in no missing piece's way. GAP: it leaves one. AROUND: the bots will build round it."""
        (ox, oy), c = fang_plans.origin(self), self.nav.cell
        at = tuple(round(v / c) for v in (foot[0] - ox, foot[1] - oy, foot[2] - ox, foot[3] - oy))
        rows = [row for row, _ in self.hrows.values()]
        known = {self._plan_ident(row) for row in rows}
        left = {e[1]: e for e in self._plan_pieces() if e[1][0] == "line" and e[1] not in known and e[1] not in self.town_out}
        over = {i for i in left if overlap(i[1:], at)}
        if not over or kind in WALLS and ("line", *at) in over:
            return NOTHING
        if self.can_bend():
            runs = self._stretches(over)
            return AROUND if all(self.bend_for(self._widened(run, left, rows), (kind, at, f)) for run in runs) else GAP
        return GAP

    def _widened(self, run, left, rows):
        """The stretch with the missing pieces beside it that other people's buildings keep out: one gap to go round."""
        ring = [ident(p) for p in self.town_lay()["line"]]
        n, k = len(ring), ring.index(run[0])
        k1 = k + len(run)

        def shut(i):
            e = left.get(ring[i % n])
            return e is not None and k1 - k < n - 3 and self._in_its_place(self._piece_item(e), rows) is not None
        while shut(k - 1):
            k -= 1
        while shut(k1):
            k1 += 1
        return tuple(ring[i % n] for i in range(k, k1))
