"""Nexin Siege: who can see what, and who is near whom.

Sight (tech T5, V2): worked out on cells of 1 m, from the middle of one to the middle of the other. For every cell to look from there
is a field: a byte per cell of the largest view around it, 1 where nothing is between. A field is made when somebody first stands
there and kept until a wall near it changes, so people, bots and turrets all read the same table.

Grid (tech T4): what moves, by squares of 4 m, made anew each step. Everything that asks "who is near" asks here."""
import math

from .siege_data import SCOPE_BLIND, VIEW_H_MAX, VIEW_MARGIN, VIEW_W_MAX
from .siege_map import WALL
from .siege_smoke import hidden

FW, FH = math.ceil(VIEW_W_MAX + VIEW_MARGIN), math.ceil(VIEW_H_MAX + VIEW_MARGIN)  # a field reaches this many cells each way
SPAN = 2 * FW + 1
FIELDS_A_STEP = 8  # new fields a step, at most (T5); who has to wait knows of nobody new for that step
FARS_MAX = 40  # places to look from through a scope, 10 KB each
FIELDS_MAX = 6000  # kept, about 1.7 KB each


def _rays() -> list:
    """For each cell of a field: the cells on the line from its middle to there, as the bits of one number (without both ends). A line
    exactly through a corner touches neither neighbour (the map has no walls that meet only at a corner)."""
    out = []
    for dy in range(-FH, FH + 1):
        for dx in range(-FW, FW + 1):
            bits, ax, ay, sx, sy = 0, abs(dx), abs(dy), 1 if dx > 0 else -1, 1 if dy > 0 else -1
            x = y = 0
            # the next border crossed, sideways at (2i+1)/(2 ax), up or down at (2j+1)/(2 ay)
            i = j = 0
            while (x, y) != (dx, dy):
                a, b = (2 * i + 1) * ay, (2 * j + 1) * ax
                if ax and (not ay or a <= b):
                    x += sx
                    i += 1
                    if ay and a == b:
                        y += sy
                        j += 1
                else:
                    y += sy
                    j += 1
                if (x, y) != (dx, dy):
                    bits |= 1 << ((y + FH) * SPAN + x + FW)
            out.append(bits)
    return out


RAYS = _rays()


class Far:
    """What is seen from one cell through a scope: as a field, but over the whole map, `far[y * size + x]`, each line worked out when somebody first
    asks for it. Nothing within SCOPE_BLIND m."""
    __slots__ = ("m", "cx", "cy", "known")

    def __init__(self, m, cx: int, cy: int):
        self.m, self.cx, self.cy = m, cx, cy
        self.known = bytearray(b"\2" * (m.size * m.size))

    def __getitem__(self, i: int) -> int:
        if not 0 <= i < len(self.known):
            return 0
        k = self.known[i]
        if k == 2:
            k = self.known[i] = self._line(i % self.m.size - self.cx, i // self.m.size - self.cy)
        return k

    def _line(self, dx: int, dy: int) -> int:
        if dx * dx + dy * dy < SCOPE_BLIND * SCOPE_BLIND:
            return 0
        n, cells, ax, ay = self.m.size, self.m.cells, abs(dx), abs(dy)
        sx, sy, at, end = 1 if dx > 0 else -1, n if dy > 0 else -n, self.cy * n + self.cx, (self.cy + dy) * n + self.cx + dx
        a, b = ay, ax  # as in _rays: the next border crossed, sideways at a, up or down at b
        while True:
            if ax and (not ay or a <= b):
                at += sx
                if ay and a == b:
                    at += sy
                    b += 2 * ax
                a += 2 * ay
            else:
                at += sy
                b += 2 * ax
            if at == end:
                return 1
            if cells[at] == WALL:
                return 0


class Eyes:
    """What somebody sees from where he stands. `sees` is the one place where it is decided whether anybody or anything sees another: people's pages, bots,
    turrets and sensors all ask here, and nobody else reads a field or asks for smoke. Who is invisible is another question (siege_field.Field.hides)."""
    __slots__ = ("x", "y", "x0", "y0", "x1", "y1", "cells", "span", "base", "clouds")

    def __init__(self, x: float, y: float, box: tuple, cells, span: int, base: int, clouds):
        self.x, self.y, self.cells, self.span, self.base = x, y, cells, span, base
        self.x0, self.y0, self.x1, self.y1 = x0, y0, x1, y1 = box
        if clouds:  # those that can be on a line from him to something in his view
            left, right, up, down = min(x, x0), max(x, x1), min(y, y0), max(y, y1)
            clouds = [c for c in clouds if left < c.x + c.r and c.x - c.r < right and up < c.y + c.r and c.y - c.r < down]
        self.clouds = clouds

    def open(self, x: float, y: float) -> bool:
        """Is it in his view with no wall between? What flies and smoke itself are seen like this, through other smoke."""
        return self.x0 <= x <= self.x1 and self.y0 <= y <= self.y1 and self.cells[int(y) * self.span + int(x) + self.base] == 1

    def sees(self, x: float, y: float) -> bool:
        return self.x0 <= x <= self.x1 and self.y0 <= y <= self.y1 and self.cells[int(y) * self.span + int(x) + self.base] == 1 \
            and not (self.clouds and hidden(self.clouds, self.x, self.y, x, y))


    def again(self, x: float, y: float, dim: dict, key: int, now: int, keep: int) -> bool:
        """`sees`, for a page that asks for the same thing in every update: that smoke hides it still holds for its next updates, `keep` with this one.
        Never that it is seen, or that no wall is between."""
        if not self.open(x, y):
            return False
        if not self.clouds:
            return True
        if dim.get(key, 0) > now:
            return False
        if hidden(self.clouds, self.x, self.y, x, y):
            dim[key] = now + keep
            return False
        return True


class Sight:
    def __init__(self, m):
        self.m, self.n = m, m.size
        # the walls as one number a row, with room for a field that reaches over the edge
        self.rows = [0] * (self.n + 2 * FH)
        for y in range(self.n):
            self.rows[y + FH] = sum(1 << (x + FW) for x in range(self.n) if m.cells[y * self.n + x] == WALL)
        self.fields: dict = {}
        self.fars: dict = {}  # cell -> Far
        self.clouds: list = []  # smoke (siege_smoke.py). The fields don't know of it: `Eyes` ask
        self.left = FIELDS_A_STEP
        self.made = 0

    def step(self):
        self.left = FIELDS_A_STEP

    def field(self, cx: int, cy: int, wait: bool = True):
        """What is seen from this cell: field[(y - cy + FH) * SPAN + x - cx + FW]. None: not worked out yet, ask again next step
        (`wait=False`: work it out anyway)."""
        k = cy * self.n + cx
        f = self.fields.get(k)
        if f is None:
            if wait:
                if self.left <= 0:
                    return None
                self.left -= 1
            walls, mask = 0, (1 << SPAN) - 1
            for j in range(2 * FH, -1, -1):
                walls = walls << SPAN | self.rows[cy + j] >> cx & mask
            if len(self.fields) >= FIELDS_MAX:
                del self.fields[next(iter(self.fields))]
            f = self.fields[k] = bytes([not r & walls for r in RAYS])
            self.made += 1
        return f

    def far(self, cx: int, cy: int) -> Far:
        """The same through a scope."""
        k = cy * self.n + cx
        f = self.fars.get(k)
        if f is None:
            if len(self.fars) >= FARS_MAX:
                del self.fars[next(iter(self.fars))]
            f = self.fars[k] = Far(self.m, cx, cy)
        return f

    def sees(self, x: float, y: float, tx: float, ty: float) -> bool:
        """Is nothing between these two spots, no smoke either, as far as a field reaches."""
        eyes = self.eyes(x, y)
        return eyes is not None and eyes.sees(tx, ty)

    def eyes(self, x: float, y: float, half_w: float = FW, half_h: float = FH, scope: tuple | None = None):
        """Somebody looks around here, so far each way; `scope`: how far out his view is moved, through a scope. None: that place isn't worked out yet
        (see `field`)."""
        cx, cy = int(x), int(y)
        if scope:
            u, v = x + scope[0], y + scope[1]
            return Eyes(x, y, (u - half_w, v - half_h, u + half_w, v + half_h), self.far(cx, cy), self.n, 0, self.clouds)
        f = self.field(cx, cy)  # field[(cy - y + FH) * SPAN + cx - x + FW], with what stays the same taken together
        box = max(x - half_w, cx - FW), max(y - half_h, cy - FH), min(x + half_w, cx + FW + 0.999), min(y + half_h, cy + FH + 0.999)
        return None if f is None else Eyes(x, y, box, f, SPAN, (FH - cy) * SPAN + FW - cx, self.clouds)

    def put(self, cx: int, cy: int, blocks: bool):
        """A wall came or went here: the fields that reach it are worked out again when asked for."""
        bit = 1 << (cx + FW)
        self.rows[cy + FH] = self.rows[cy + FH] | bit if blocks else self.rows[cy + FH] & ~bit
        self.fars.clear()
        n = self.n
        for k in [k for k in self.fields if abs(k % n - cx) <= FW and abs(k // n - cy) <= FH]:
            del self.fields[k]


SHIFT = 2  # squares of 4 m
WIDE = 64  # squares in a row of the key: more than any map has


class Grid:
    def __init__(self):
        self.home: dict = {}  # square -> what stands in it
        self.reach: dict = {}  # square -> bodies that something flying in it this step can touch
        self.checks = 0  # how many were looked at, for the tests

    def rebuild(self, bodies, pad: float = 0.0):
        """`pad`: a body's radius, and what a shot covers in a step. 0: nothing asks what it can touch."""
        home: dict = {}
        reach: dict = {}
        for b in bodies:
            x, y = b.x, b.y
            k = (int(y) >> SHIFT) * WIDE + (int(x) >> SHIFT)
            if k in home:
                home[k].append(b)
            else:
                home[k] = [b]
            if not pad:
                continue
            x0, x1, y0, y1 = int(x - pad) >> SHIFT, int(x + pad) >> SHIFT, int(y - pad) >> SHIFT, int(y + pad) >> SHIFT
            for j in range(y0, y1 + 1):
                for i in range(x0, x1 + 1):
                    k = j * WIDE + i
                    if k in reach:
                        reach[k].append(b)
                    else:
                        reach[k] = [b]
        self.home, self.reach = home, reach

    def near(self, x0: float, y0: float, x1: float, y1: float) -> list:
        """Everything in the squares this box touches."""
        out: list = []
        i0, i1, j0, j1 = int(x0) >> SHIFT, int(x1) >> SHIFT, int(y0) >> SHIFT, int(y1) >> SHIFT
        home = self.home
        if len(home) < (i1 - i0 + 1) * (j1 - j0 + 1):
            for k, v in home.items():
                if i0 <= k % WIDE <= i1 and j0 <= k // WIDE <= j1:
                    out += v
        else:
            for j in range(j0, j1 + 1):
                for k in range(j * WIDE + i0, j * WIDE + i1 + 1):
                    if k in home:
                        out += home[k]
        self.checks += len(out)
        return out
