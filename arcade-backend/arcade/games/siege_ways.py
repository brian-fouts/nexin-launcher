"""Nexin Siege: finding ways, for bots and whatever else walks by itself (tech C3).

`Floor` is what can be walked on: a bit for each way out of a cell, and a coarse map of it: squares of 4 m, each split into the parts of its
floor that hang together, and how far it is from one part to the next. It doesn't change, so all matches on a map share it; `turned` makes
another one with a few cells closed or opened.
`Ways` is one match's: the far part of a way is looked for on the coarse map, the next 16 to 28 m cell by cell. Both searches start at the
goal's end, so whoever goes to the same place shares them, and both go on from where they stopped when somebody else asks. CELLS_A_STEP
cells or parts a step, all who ask together.

Distances are in fifths of a metre: 5 straight on, 7 across a corner."""
import functools
import heapq
from array import array

SQUARE = 4  # m
CELLS_A_STEP = 400
LEG, LEG_STEP, LEG_LEFT = 80, 60, 50  # a leg is LEG to LEG + LEG_STEP long; the next one is looked for with LEG_LEFT to go
FARS_KEPT, LEG_CELLS_KEPT, FLOORS_KEPT = 96, 16_000, 6  # of one match: 15 KB, 0.1 KB and 0.3 MB each at 200 m
FAR = 32767
# the eight ways out of a cell, a bit each
SIDES = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, -1), (-1, 1), (1, 1))


def _rooms(n: int, free: bytes) -> bytes:
    """Of every cell the ways out of it, a bit each as in SIDES: never past a corner. All cells at once, as one number with a byte for each."""
    f = int.from_bytes(free, "little")
    size = 8 * n * n
    full, west, east = (1 << size) - 1, int.from_bytes((b"\0" + b"\1" * (n - 1)) * n, "little"), int.from_bytes((b"\1" * (n - 1) + b"\0") * n, "little")
    row = 8 * n

    def w(v):
        return v << 8 & west

    def e(v):
        return v >> 8 & east
    u, d, left, right = f << row & full, f >> row, w(f), e(f)
    out = left | right << 1 | u << 2 | d << 3 | (w(u) & left & u) << 4 | (e(u) & right & u) << 5 | (w(d) & left & d) << 6 | (e(d) & right & d) << 7
    return (out & f * 255).to_bytes(n * n, "little")


@functools.lru_cache(maxsize=4096)
def _parts(free: tuple) -> tuple:
    """These cells of a square split into the parts that hang together: for each ((x, y, how far from its first cell), ...), the first one being the
    nearest to the middle. Inside a square whatever touches by a corner also touches by a side."""
    left, out = set(free), []
    while left:
        mine, line = set(), [min(left)]
        for c in line:
            if c in left:
                left.discard(c)
                mine.add(c)
                line += [(c[0] + i, c[1] + j) for i, j in SIDES[:4]]
        mid = min(mine, key=lambda c: ((c[0] - 1.4) ** 2 + (c[1] - 1.4) ** 2, c[1], c[0]))
        away, line = {mid: 0}, [(0, mid)]
        while line:
            a, (x, y) = heapq.heappop(line)
            if a == away[x, y]:
                for i, j in SIDES:
                    o, far = (x + i, y + j), a + (7 if i and j else 5)
                    if o in mine and (x + i, y) in mine and (x, y + j) in mine and far < away.get(o, FAR):
                        away[o] = far
                        heapq.heappush(line, (far, o))
        out.append(tuple((x, y, a) for (x, y), a in away.items()))
    return tuple(out)


class Floor:
    def __init__(self, n: int, free: bytes):
        self.n, self.free = n, bytes(free)
        self.out = _rooms(n, self.free)
        # for each set of ways out: (how much the cell's number changes, how far that is)
        self.steps = [tuple((dy * n + dx, 7 if dx and dy else 5) for i, (dx, dy) in enumerate(SIDES) if b >> i & 1) for b in range(256)]
        self.wide = (n + SQUARE - 1) // SQUARE  # squares in a row
        self.part = array("h", [-1]) * (n * n)
        self.off = bytearray(n * n)  # how far from the cell that stands for its part, inside that part
        self.stands: list = []  # part -> that cell: the one nearest to the square's middle
        self.links: list = []  # part -> ((part, how far), ...)
        self.parts: list = []  # square -> its parts
        for k in range(self.wide * self.wide):
            self.parts.append(self._split(k))
        for k in range(self.wide * self.wide):
            self._link(k)

    def _cells(self, k: int) -> list:
        n, x, y = self.n, k % self.wide * SQUARE, k // self.wide * SQUARE
        return [c for j in range(y, min(n, y + SQUARE)) for c in range(j * n + x, j * n + min(n, x + SQUARE))]

    def _split(self, k: int) -> tuple:
        """The parts of a square."""
        n, cells, found = self.n, self._cells(k), []
        x, y = k % self.wide * SQUARE, k // self.wide * SQUARE
        for mine in _parts(tuple([(c % n - x, c // n - y) for c in cells if self.free[c]])):
            p = len(self.stands)
            for i, j, a in mine:
                c = (y + j) * n + x + i
                self.part[c], self.off[c] = p, a
            i, j, _ = mine[0]
            self.stands.append((y + j) * n + x + i)
            self.links.append(())
            found.append(p)
        return tuple(found)

    def _link(self, k: int) -> None:
        n, part, off, steps, out = self.n, self.part, self.off, self.steps, self.out
        near: dict = {p: {} for p in self.parts[k]}
        for c in self._cells(k):
            p = part[c]
            if p >= 0 and not (0 < c % n % SQUARE < SQUARE - 1 and 0 < c // n % SQUARE < SQUARE - 1):  # one at its edge
                to, a = near[p], off[c]
                for d, far in steps[out[c]]:
                    o = part[c + d]
                    if o != p:
                        far += a + off[c + d]
                        if far < to.get(o, FAR):
                            to[o] = far
        for p, to in near.items():
            self.links[p] = tuple(to.items())

    def reach(self, x: int, y: int) -> bytes:
        """1 for every cell that can be walked to from this one."""
        start = self.part[y * self.n + x]
        got, line = {-1: 0}, [start] if start >= 0 else []
        got.update(dict.fromkeys(line, 1))
        for p in line:
            for o, _ in self.links[p]:
                if o not in got:
                    got[o] = 1
                    line.append(o)
        return bytes(got.get(p, 0) for p in self.part)

    def turned(self, shut=(), opened=()) -> "Floor":
        """This floor with these cells closed or opened: only the squares around them are worked out anew."""
        n, f = self.n, Floor.__new__(Floor)
        free = bytearray(self.free)
        for cells, v in ((shut, 0), (opened, 1)):
            for x, y in cells:
                free[y * n + x] = v
        f.n, f.wide, f.steps, f.free, f.out = n, self.wide, self.steps, bytes(free), _rooms(n, free)
        f.part, f.off = self.part[:], self.off[:]
        f.stands, f.links, f.parts = self.stands[:], self.links[:], self.parts[:]
        new = {y // SQUARE * f.wide + x // SQUARE for x, y in (*shut, *opened)}
        for k in new:
            for p in f.parts[k]:
                f.links[p] = ()
            for c in f._cells(k):
                f.part[c], f.off[c] = -1, 0
            f.parts[k] = f._split(k)
        for k in {j * f.wide + i for k in new for j in range(k // f.wide - 1, k // f.wide + 2) for i in range(k % f.wide - 1, k % f.wide + 2)
                  if 0 <= i < f.wide and 0 <= j < f.wide}:
            f._link(k)
        return f


class _Search:
    """How far it is to one place, worked out from there towards whoever asks (A*). `g` is right for a place once it was taken from the line, whoever
    that was for; until then it may be a little too much, but there always is a next one from where it is less."""
    def __init__(self, f: Floor, start: int):
        self.f, self.to = f, -1
        self.line = [self._key(0, 0, start)]
        self.g = self._none()
        self.g[start] = 0

    @staticmethod
    def _key(h: int, g: int, c: int) -> int:
        return (g + h << 15 | FAR - g) << 16 | c  # the nearest first; of two as near the one further on its way

    def _aim(self, to: int) -> None:
        """Towards another place from now on."""
        if to != self.to:
            self.to = to
            key, h = self._key, self._h
            self.line = [key(h(c), FAR - (k >> 16 & FAR), c) for k in self.line for c in (k & 0xFFFF,)]
            heapq.heapify(self.line)


class _Far(_Search):
    """On the coarse map: to one part."""
    def _none(self):
        self.done = bytearray(len(self.f.stands))
        return array("h", [FAR]) * len(self.f.stands)

    def _h(self, p: int) -> int:
        n, a, b = self.f.n, self.f.stands[p], self.f.stands[self.to]
        dx, dy = abs(a % n - b % n), abs(a // n - b // n)
        return 5 * dx + 2 * dy if dx > dy else 5 * dy + 2 * dx

    def known(self, to: int) -> bool:
        return bool(self.done[to])

    def work(self, to: int, cells: int) -> int:
        """So many parts at most, until `to` is known. How many are left over."""
        self._aim(to)
        line, g, done, links, pop, push = self.line, self.g, self.done, self.f.links, heapq.heappop, heapq.heappush
        stands, n = self.f.stands, self.f.n
        tx, ty = stands[to] % n, stands[to] // n
        while cells > 0 and line:
            c = pop(line) & 0xFFFF
            if done[c]:
                continue
            cells -= 1
            done[c] = 1
            k = g[c]
            for o, far in links[c]:
                e = k + far
                if e < g[o]:
                    g[o] = e
                    s = stands[o]
                    dx, dy = abs(s % n - tx), abs(s // n - ty)
                    push(line, (e + (5 * dx + 2 * dy if dx > dy else 5 * dy + 2 * dx) << 15 | FAR - e) << 16 | o)
            if c == to:
                break
        return cells


class _Leg(_Search):
    """Cell by cell, to one cell."""
    def __init__(self, f: Floor, start: int):
        super().__init__(f, start)
        self.start = start

    def _none(self):
        return {}

    def _h(self, c: int) -> int:
        n = self.f.n
        dx, dy = abs(c % n - self.to % n), abs(c // n - self.to // n)
        return 5 * dx + 2 * dy if dx > dy else 5 * dy + 2 * dx

    def known(self, to: int) -> bool:
        return to in self.g

    def work(self, to: int, cells: int) -> int:
        self._aim(to)
        line, g, steps, out, pop, push = self.line, self.g, self.f.steps, self.f.out, heapq.heappop, heapq.heappush
        get, n = g.get, self.f.n
        tx, ty = to % n, to // n
        while cells > 0 and line:
            at = pop(line)
            c = at & 0xFFFF
            k = FAR - (at >> 16 & FAR)
            if k > g[c]:
                continue
            cells -= 1
            if c == to:
                push(line, at)  # whoever asks next goes on from here
                break
            for d, far in steps[out[c]]:
                o, e = c + d, k + far
                if e < get(o, FAR):
                    g[o] = e
                    dx, dy = abs(o % n - tx), abs(o // n - ty)
                    push(line, (e + (5 * dx + 2 * dy if dx > dy else 5 * dy + 2 * dx) << 15 | FAR - e) << 16 | o)
        return cells


class Walker:
    """Somebody on his way: what he follows."""
    __slots__ = ("goal", "here", "leg", "last", "stale", "at", "lost", "shut")

    def __init__(self):
        self.goal = self.here = -1  # cells
        self.leg = None  # the _Leg he walks along
        self.last = False  # which ends at the goal
        self.at = None  # where he was sent last
        self.stale = False  # that was on another leg
        self.lost = False  # there is no way
        self.shut = frozenset()  # cells he knows to be closed by something built

    def left(self, x: int, y: int):
        """How far it is from this cell to the end of his leg, in fifths of a metre; None: not known."""
        return None if self.leg is None else self.leg.g.get(y * self.leg.f.n + x)


class Ways:
    def __init__(self, floor: Floor):
        self.floor = floor
        self.floors: dict = {}  # cells closed besides -> that floor
        self.fars: dict = {}  # (floor, part) -> _Far, the one used last at the end
        self.legs: dict = {}  # (floor, cell) -> _Leg, as well
        self.asked: dict = {}  # Walker -> True: he stands and waits

    def turn(self, shut=(), opened=()) -> None:
        """The ground itself is another from now on, and everybody knows."""
        was, self.floor = self.floor, self.floor.turned(shut, opened)
        x, y = was.home
        self.floor.home, self.floor.reached, self.floor.spots = was.home, self.floor.reach(x, y), {}
        for held in (self.floors, self.fars, self.legs):
            held.clear()

    def _on(self, shut) -> Floor:
        return self.floors.get(shut, self.floor) if shut else self.floor

    def toward(self, w: Walker, goal: tuple, x: float, y: float):
        """The middle of the next cell on his way; None while nothing is known yet. The goal itself when he is there, or when there is no way."""
        f = self._on(w.shut)
        n, free = f.n, f.free
        cx, cy, end, to = int(x), int(y), (goal[0] + 0.5, goal[1] + 0.5), goal[1] * n + goal[0]
        here = cy * n + cx
        if not (0 <= cx < n and 0 <= cy < n and 0 <= goal[0] < n and 0 <= goal[1] < n and free[to]) or here == to:
            self.asked.pop(w, None)
            w.goal, w.leg, w.lost, w.at = to, None, False, None
            return end
        if not free[here]:  # he touches something solid: as from the free cell beside it
            here = next((c for c in (here - 1, here + 1, here - n, here + n, here - n - 1, here - n + 1, here + n - 1, here + n + 1) if 0 <= c < n * n and free[c]), -1)
            if here < 0:
                return end
            w.here = here
            if w.leg is None:
                self._ask(w, to, True)
                return w.at or (here % n + 0.5, here // n + 0.5)
        moved, w.here = here != w.here, here
        if to != w.goal:
            w.lost = False
            self._ask(w, to, w.leg is None)
        elif w.lost:
            return end
        elif w.leg is not None and w.leg.f is not f:  # the ground has changed
            self._ask(w, to, True)
        if w.leg is None:
            self._ask(w, to, True)
            return None
        k = w.leg.g.get(here)
        if k is None:
            self._ask(w, to, True)
            return w.at
        if k < LEG_LEFT and not w.last:
            self._ask(w, to, k == 0)
        if moved or w.stale or w.at is None:
            w.at, w.stale = self.next(w.leg, here), False
        return w.at

    def ahead(self, w: Walker, x: float, y: float) -> tuple:
        """The middle of the cell after this one on his way; the same place where that isn't known."""
        c = int(y) * self.floor.n + int(x)
        return self.next(w.leg, c) if w.leg is not None and c in w.leg.g else (x, y)

    def shut(self, w: Walker, cells: frozenset) -> None:
        """What he knows to be closed: he looks for another way."""
        w.shut, w.goal = cells, -1

    def _ask(self, w: Walker, to: int, waits: bool) -> None:
        w.goal = to
        self.asked[w] = waits

    @staticmethod
    def next(leg: _Leg, c: int) -> tuple:
        g, f, best = leg.g, leg.f, c
        k = g[c]
        for d, far in f.steps[f.out[c]]:
            if g.get(c + d, FAR) + far <= k:
                k, best = g[c + d] + far, c + d
        return best % f.n + 0.5, best // f.n + 0.5

    def work(self, cells: int = CELLS_A_STEP) -> int:
        """A bit of what was asked for, those who stand and wait first. How many of the cells are left over."""
        while cells > 0 and self.asked:
            w = next((w for w, waits in self.asked.items() if waits), None) or next(iter(self.asked))
            cells = self._serve(w, cells)
        return cells

    def _serve(self, w: Walker, cells: int) -> int:
        f = self._on(w.shut)
        if w.shut and f is self.floor:
            f = self._keep(self.floors, w.shut, self.floor.turned([c for c in w.shut if self.floor.free[c[1] * self.floor.n + c[0]]]), FLOORS_KEPT)
            cells -= CELLS_A_STEP // 2
        if not f.free[w.goal] or not f.free[w.here]:  # closed by what he knows of: he goes straight on
            return self._served(w, None, False, cells)
        end, start = f.part[w.goal], f.part[w.here]
        far = self._held(self.fars, (f, end)) or self._keep(self.fars, (f, end), _Far(f, end), FARS_KEPT)
        if not far.known(start):
            cells = far.work(start, cells)
            if not far.known(start):
                return cells if far.line else self._served(w, None, False, cells)
        # the end of his next leg: a part on his way, the same one for all who come along here
        k, p = far.g[start], start
        most = (k - LEG) // LEG_STEP * LEG_STEP
        if w.leg is not None and w.leg.f is f and f.part[w.leg.start] >= 0 and w.leg.g.get(w.here, FAR) < LEG_LEFT:
            most = min(most, far.g[f.part[w.leg.start]] - 1)  # he is nearly at the end of this one: further
        if most <= 0:
            to = w.goal
        else:
            g = far.g
            while g[p] > most:
                p = min(f.links[p], key=lambda q: g[q[0]] + q[1])[0]
            to = f.stands[p]
        leg = self._held(self.legs, (f, to)) or self._keep(self.legs, (f, to), _Leg(f, to), 1 << 30)
        if not leg.known(w.here):
            cells = leg.work(w.here, cells)
            if not leg.known(w.here):
                return cells if leg.line else self._served(w, None, False, cells)
        return self._served(w, leg, to == w.goal, cells)

    def _served(self, w: Walker, leg, last: bool, cells: int) -> int:
        del self.asked[w]
        w.leg, w.last, w.lost, w.stale = leg, last, leg is None, True
        held = sum(len(q.g) for q in self.legs.values())
        while held > LEG_CELLS_KEPT and len(self.legs) > 1:
            held -= len(self.legs.pop(next(iter(self.legs))).g)
        return cells - 1

    @staticmethod
    def _held(held: dict, k):
        v = held.pop(k, None)
        if v is not None:
            held[k] = v
        return v

    @staticmethod
    def _keep(held: dict, k, v, most: int):
        while len(held) >= most:
            del held[next(iter(held))]
        held[k] = v
        return v
