"""Nexin Siege: a map file (made by arcade/tools/siege_map_make.py). It carries its own mode: which one, its teams, win rule and
settings (tech M1). Nothing here knows what a mode is; siege_modes.py reads that block.

Cells of 1 m: open ground, wall (stops feet, shots and sight), low cover (stops feet, and shots fired from further off than 1.5 m),
sill (a raised doorstep: only vehicles stop). Past the edge is landscape: as wall.

A file may list `kerbs`, cells that are wall in `cells`: only the wall's 0.3 m foot stands there. It stops feet and wheels; sight and shots pass.
South of every doorway in a wall that runs north to south the first cell is one, or the wall would hide whoever stands in the doorway.

For the page only, and a file may leave it out: `floors` (0 open ground, 1 grey, 2 olive, 3 rust; packed like `cells`), `props` (what each
low cover in a base is: [kind, x, y] of its north-west cell, the base kit's pieces) and `rocks` ([x, y, radius, 1 tall as a wall / 0 low],
the middle in metres; a wall or low cell under one is the rock, not steel)."""
import base64
import copy
import functools
import hashlib
import json
import math
import os
from array import array
from collections import deque
from pathlib import Path

OPEN, WALL, LOW, SILL, KERB = 0, 1, 2, 3, 4
WORKS = 5  # a barricade (siege_works.py), only ever in a match's own copy: stops feet, and shots as low cover does, which end there
FOLDER = Path(__file__).parent
MAPS = {"cinder-basin": "siege_map_cinder_basin.json"}  # what the selector lists; each passes `problems`
YARDS = {"twin-ridge": "siege_map_twin_ridge.json"}  # a layout the engine is tested on: never offered
# Bug Hunt's: its server side is there (siege_hunt.py), the page isn't yet. Offered and played only with SIEGE_HUNT=1 in the environment, to build and
# test the page with; move it to MAPS when it ships
WAITING = {"the-diggings": "siege_map_the_diggings.json"}
HUNT = os.environ.get("SIEGE_HUNT") == "1"
DEFAULT = "cinder-basin"
WAYS_KEPT, SQUARE, FLOOD_CELLS = 160, 4, 300  # 20 KB each; m; about 0.3 ms on a Pi
FLOORS = ("", ".", ",", ";")  # open ground, grey, olive, rust (the art kit's letters)
# the kit's furniture, all low cover: cells from west to east and north to south (siegeKitGeometry.ts PROP_SIZE)
PROPS = {"crate": (1, 1), "crates": (2, 1), "barricrate": (1, 2), "console": (3, 1), "generator": (3, 2), "tanks": (2, 2), "rack": (3, 1)}


def pack(cells) -> str:
    cells = bytes(cells)
    raw = bytearray((len(cells) + 3) // 4)
    for i, v in enumerate(cells):
        raw[i >> 2] |= v << ((i & 3) * 2)
    return base64.b64encode(bytes(raw)).decode()


def unpack(text: str, n: int) -> bytes:
    raw = base64.b64decode(text)
    return bytes((raw[i >> 2] >> ((i & 3) * 2)) & 3 for i in range(n))


class SiegeMap:
    def __init__(self, d: dict, hash_: str = ""):
        self.id, self.name, self.size, self.hash = d["id"], d["name"], d["size"], hash_
        self.landscape = d["landscape"]
        self.bases, self.safe, self.starts, self.places = d["bases"], d["safe"], [tuple(p) for p in d["starts"]], d["places"]
        self.names = {b["id"]: (int(b["middle"][0]), int(b["middle"][1])) for b in self.bases}
        self.names.update({f"{b['id']} workshop": (int(b["workshop"][0]), int(b["workshop"][1])) for b in self.bases if "workshop" in b})
        self.marks = {k: (int(x), int(y)) for k, (x, y) in d.get("names", {}).items()}  # the file's own named places
        self.middles = {k: (x, y) if isinstance(x, float) or isinstance(y, float) else (x + 0.5, y + 0.5) for k, (x, y) in d.get("names", {}).items()}
        self.names.update(self.marks)
        self.mode = d["mode"]
        n = self.size
        self.cells = unpack(d["cells"], n * n)
        if d.get("kerbs"):
            cells = bytearray(self.cells)
            for x, y in d["kerbs"]:
                cells[y * n + x] = KERB
            self.cells = bytes(cells)
        self.plain = self.cells  # without what is built in a match: what the ways are worked out on
        self.floors = unpack(d["floors"], n * n) if "floors" in d else bytes(n * n)
        self.earth = unpack(d["earth"], n * n) if "earth" in d else bytes(n * n)  # 1: soft ground that something can come up through
        self.props = [(k, x, y) for k, x, y in d.get("props", ())]
        self.rocks = [tuple(r) for r in d.get("rocks", ())]
        self.dressed = "props" in d  # whether the file says what everything solid is
        self.haven = bytearray(n * n)  # 1: in a safe area
        for x, y, w, h in self.safe:
            for j in range(y, y + h):
                self.haven[j * n + x:j * n + x + w] = b"\1" * w
        # the quick answer for most steps: nothing that stops feet, or shots, in this cell or the eight around it
        self.free_feet = self._free(lambda i: self.cells[i] in (WALL, LOW, KERB, WORKS))
        self.free_shot = self._free(lambda i: self.cells[i] in (WALL, LOW, WORKS) or self.haven[i])
        self.ground = 0  # a match's own: the floor that can be walked to, a bit a cell, each row one longer than the map
        self._ways: dict = {}
        self._ways_far: dict = {}  # to places that come and go (`ask`), the latest WAYS_KEPT
        self._asked: dict = {}  # goal -> the flood that is under way
        self._steps: list = []
        self._spots: dict = {}  # square -> the cell that stands for it

    def _free(self, stops) -> bytes:
        n, out = self.size, bytearray(b"\1" * (self.size * self.size))
        for i in range(n * n):
            x, y = i % n, i // n
            if x in (0, n - 1) or y in (0, n - 1):
                out[i] = 0
            if stops(i):
                for j in range(max(0, y - 1), min(n, y + 2)):
                    for k in range(max(0, x - 1), min(n, x + 2)):
                        out[j * n + k] = 0
        return bytes(out)

    cars: list = []  # a match's own list of vehicles, which siege_cars.py puts here

    # ---------------------------------------------------------------- one match's own copy, which changes as people build
    def match(self) -> "SiegeMap":
        d = self.way(tuple(int(v) for v in self.starts[0]))
        m, n = copy.copy(self), self.size  # after that, so that what it worked out is shared
        m.cells, m.free_feet, m.free_shot = bytearray(self.cells), bytearray(self.free_feet), bytearray(self.free_shot)
        m._ways_far, m._asked = {}, {}
        m.bare = self  # as it is without what a match puts on it, shared by all
        rows = ("".join("1" if d[y * n + x] >= 0 else "0" for x in range(n - 1, -1, -1)) for y in range(n - 1, -1, -1))
        m.ground = int("0".join(rows), 2)  # bit y * (n + 1) + x
        return m

    def put(self, cx: int, cy: int, c: int) -> None:
        """This cell is something else from now on."""
        n = self.size
        self.cells[cy * n + cx] = c
        bit = 1 << cy * (n + 1) + cx
        self.ground = self.ground | bit if c in (OPEN, SILL) else self.ground & ~bit
        for y in range(max(1, cy - 1), min(n - 1, cy + 2)):
            for x in range(max(1, cx - 1), min(n - 1, cx + 2)):
                near = [j * n + i for j in range(y - 1, y + 2) for i in range(x - 1, x + 2)]
                self.free_feet[y * n + x] = not any(self.cells[i] in (WALL, LOW, KERB, WORKS) for i in near)
                self.free_shot[y * n + x] = not any(self.cells[i] in (WALL, LOW, WORKS) or self.haven[i] for i in near)

    def cuts(self, cells) -> bool:
        """Would something solid on these cells cut any floor off from the rest? All the floor hangs together before, so it does after when
        what is around them still does: that is spread out from one of them, all directions at once, until it has met the others."""
        w, taken, around = self.size + 1, 0, 0
        for x, y in cells:
            taken |= 1 << y * w + x
        floor = self.ground & ~taken
        around = (taken << 1 | taken >> 1 | taken << w | taken >> w) & floor
        seen = around & -around
        while around & ~seen:
            more = seen | (seen << 1 | seen >> 1 | seen << w | seen >> w) & floor
            if more == seen:
                return True
            seen = more
        return False

    def at(self, cx: int, cy: int) -> int:
        n = self.size
        return self.cells[cy * n + cx] if 0 <= cx < n and 0 <= cy < n else WALL

    def is_haven(self, x: float, y: float) -> bool:
        n, cx, cy = self.size, math.floor(x), math.floor(y)
        return 0 <= cx < n and 0 <= cy < n and bool(self.haven[cy * n + cx])

    def floor_at(self, cx: int, cy: int) -> str:
        """The kit's letter for the floor here; "": open ground."""
        n = self.size
        return FLOORS[self.floors[cy * n + cx]] if 0 <= cx < n and 0 <= cy < n else ""

    def is_rock(self, cx: int, cy: int) -> bool:
        """Whether what is solid here is a rock: open ground, and the middle of the cell under one."""
        return not self.floor_at(cx, cy) and any((cx + 0.5 - x) ** 2 + (cy + 0.5 - y) ** 2 <= r * r for x, y, r, _ in self.rocks)

    def pad_at(self, x: float, y: float):
        """The number of the safe area here, or None."""
        return next((i for i, (a, b, w, h) in enumerate(self.safe) if a <= x < a + w and b <= y < b + h), None)

    def base_at(self, x: float, y: float):
        """The base whose ground this is, or None."""
        return next((b for b in self.bases if b["x"] <= x < b["x"] + b["w"] and b["y"] <= y < b["y"] + b["h"]), None)

    def named(self, name: str) -> tuple:
        """The cell of a named place: a base or its workshop ("west", "west workshop"), or one of the file's own `names`."""
        return self.names[name]

    # ---------------------------------------------------------------- ways (tech C3)
    def way(self, goal: tuple) -> list:
        """Steps on foot from every cell to this one (-1: no way), worked out once."""
        d = self._ways.get(goal)
        if d is None:
            d = self._ways[goal] = next(d for d in self._walked(goal) if d is not None)
        return d

    def ask(self, goal: tuple):
        """As `way`, for a goal that turned up in the middle of a match: None until `work` has worked it out."""
        d = self._ways.get(goal) or self._ways_far.get(goal)
        if d is None and goal not in self._asked:
            self._asked[goal] = self._walked(goal)
        return d

    def work(self, rounds: int = 1) -> None:
        """A bit of what was asked for: FLOOD_CELLS a round."""
        for _ in range(rounds):
            if not self._asked:
                return
            goal, job = next(iter(self._asked.items()))
            d = next(job)
            if d is not None:
                del self._asked[goal]
                while len(self._ways_far) >= WAYS_KEPT:
                    del self._ways_far[next(iter(self._ways_far))]
                self._ways_far[goal] = array("h", d)

    def _beside(self) -> list:
        """Of every cell those you can step to from it, worked out once: most of a flood's time went into that."""
        if not self._steps:
            n = self.size
            free = [c in (OPEN, SILL) for c in self.plain]
            for i in range(n * n):
                x, y = i % n, i // n
                self._steps.append(tuple(
                    b * n + a for a, b in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1), (x - 1, y - 1), (x + 1, y - 1), (x - 1, y + 1), (x + 1, y + 1))
                    if 0 <= a < n and 0 <= b < n and free[b * n + a] and free[y * n + a] and free[b * n + x]) if free[i] else ())
        return self._steps

    def _walked(self, goal: tuple):
        """`_flooding` on foot, with the steps known."""
        n, near = self.size, self._beside()
        d, line = [-1] * (n * n), [goal[1] * n + goal[0]]
        if self.plain[line[0]] in (OPEN, SILL):
            d[line[0]] = 0
            add = line.append
            for at, c in enumerate(line, 1):
                k = d[c] + 1
                for o in near[c]:
                    if d[o] < 0:
                        d[o] = k
                        add(o)
                if at % FLOOD_CELLS == 0:
                    yield None
        yield d

    def spot(self, x: float, y: float) -> tuple:
        """The cell that stands for the 4 m square around here, so that something on the move is few goals: the one nearest to its middle
        that can be walked to."""
        k = int(x) // SQUARE, int(y) // SQUARE
        c = self._spots.get(k)
        if c is None:
            n, d = self.size, self.way(tuple(int(v) for v in self.starts[0]))
            cells = [(i, j) for j in range(k[1] * SQUARE, k[1] * SQUARE + SQUARE) for i in range(k[0] * SQUARE, k[0] * SQUARE + SQUARE)
                     if 0 <= i < n and 0 <= j < n and d[j * n + i] >= 0]
            mid = k[0] * SQUARE + 1.5, k[1] * SQUARE + 1.5
            c = self._spots[k] = min(cells, key=lambda c: (c[0] - mid[0]) ** 2 + (c[1] - mid[1]) ** 2) if cells else (int(x), int(y))
        return c

    def _flood(self, goals, ok, wide: int = 0) -> list:
        return next(d for d in self._flooding(goals, ok, wide) if d is not None)

    def _flooding(self, goals, ok, wide: int = 0):
        """The flood, with a None after every FLOOD_CELLS cells; the last one is the answer.
        `wide`: also this many cells free to each side (a vehicle)."""
        n = self.size
        free = bytearray(ok(c) for c in self.plain)
        if wide:
            tight = bytes(free)
            for y in range(n):
                for x in range(n):
                    free[y * n + x] = x >= wide and y >= wide and x < n - wide and y < n - wide and all(
                        tight[j * n + x - wide:j * n + x + wide + 1].count(1) == 2 * wide + 1 for j in range(y - wide, y + wide + 1))
        d = [-1] * (n * n)
        q = deque()
        for x, y in goals:
            if free[y * n + x]:
                d[y * n + x] = 0
                q.append((x, y))
        done = 0
        while q:
            x, y = q.popleft()
            done += 1
            if done % FLOOD_CELLS == 0:
                yield None
            k = d[y * n + x] + 1
            l, r, u, o = x > 0 and free[y * n + x - 1], x < n - 1 and free[y * n + x + 1], y > 0 and free[(y - 1) * n + x], \
                y < n - 1 and free[(y + 1) * n + x]
            for a, b, f in ((x - 1, y, l), (x + 1, y, r), (x, y - 1, u), (x, y + 1, o), (x - 1, y - 1, l and u),
                            (x + 1, y - 1, r and u), (x - 1, y + 1, l and o), (x + 1, y + 1, r and o)):
                if f and free[b * n + a] and d[b * n + a] < 0:
                    d[b * n + a] = k
                    q.append((a, b))
        yield d

    def toward(self, goal: tuple, x: float, y: float, d=None) -> tuple:
        """The middle of the next cell on the way there; the goal itself when there, or when there is no way."""
        n, d, cx, cy = self.size, d or self.way(goal), int(x), int(y)
        best, to = d[cy * n + cx], None
        if best < 0:
            best = 1 << 30
        for j in range(max(0, cy - 1), min(n, cy + 2)):
            for i in range(max(0, cx - 1), min(n, cx + 2)):
                k = d[j * n + i]
                if 0 <= k < best and (i == cx or j == cy or d[cy * n + i] >= 0 and d[j * n + cx] >= 0):
                    best, to = k, (i + 0.5, j + 0.5)
        return to or (goal[0] + 0.5, goal[1] + 0.5)


def problems(m: SiegeMap) -> list:
    """What keeps this map out of the selector (tech M4); empty: it may be played."""
    out, n = [], m.size
    feet = m._flood([(int(x), int(y)) for x, y in m.starts], lambda c: c in (OPEN, SILL))
    wheels = m._flood([(int(x), int(y)) for x, y in m.starts], lambda c: c == OPEN)
    car = m._flood([(c % n, c // n) for c in range(n * n) if wheels[c] >= 0 and not m.haven[c]], lambda c: c == OPEN, 1)
    for b in m.bases:
        cx, cy = b["middle"]
        if feet[int(cy) * n + int(cx)] < 0:
            out.append(f"{b['id']}: not reachable on foot")
        ring = [(x, y) for x in range(b["x"] - 3, b["x"] + b["w"] + 3) for y in range(b["y"] - 3, b["y"] + b["h"] + 3)]
        if not any(0 <= x < n and 0 <= y < n and car[y * n + x] >= 0 for x, y in ring):
            out.append(f"{b['id']}: not reachable by vehicle")
        shop = b.get("workshop")
        if shop and car[int(shop[1]) * n + int(shop[0])] < 0:
            out.append(f"{b['id']}: a vehicle can't get out of the workshop")
        if len(b["doors"]) < 3:
            out.append(f"{b['id']}: fewer than 3 entrances")
        for x, y, w, h in b["doors"]:
            if max(w, h) < 4 or any(m.at(i, j) not in (OPEN, SILL) for i in range(x, x + w) for j in range(y, y + h)):
                out.append(f"{b['id']}: the door at {x}, {y} is narrower than 4 m")
    if len(m.safe) < 1 or not m.starts or any(not m.is_haven(*p) for p in m.starts):
        out.append("a starting place outside the safe areas")
    if any(m.at(int(x), int(y)) not in (OPEN, SILL) for x, y in m.starts + [tuple(p) for p in m.places]):
        out.append("a starting place or an objective inside something solid")
    if any(m.is_haven(*p) for p in m.places):
        out.append("an objective in a safe area")
    if m.landscape < 24:
        out.append("the world's edge would show")
    if m.dressed:
        out += _undressed(m)
    for y in range(n - 1):
        for x in range(n - 1):
            a, b, c, d = m.at(x, y), m.at(x + 1, y), m.at(x, y + 1), m.at(x + 1, y + 1)
            if (a == WALL == d and b != WALL != c) or (b == WALL == c and a != WALL != d):
                out.append(f"two walls touch only at a corner at {x}, {y}")  # sight and shots would slip through
    return out


def _undressed(m: SiegeMap) -> list:
    """Solid cells the page has nothing to draw for, and things to draw that aren't solid."""
    n, out = m.size, []
    left = {(i % n, i // n) for i, c in enumerate(m.cells) if c == LOW}
    for kind, x, y in m.props:
        for c in ((i, j) for j in range(y, y + PROPS[kind][1]) for i in range(x, x + PROPS[kind][0])):
            if c not in left:
                out.append(f"a {kind} at {x}, {y} that isn't low cover, or two in one place")
            left.discard(c)
    for i, c in enumerate(m.cells):  # the last step of a doorway from north to south
        x, y = i % n, i // n
        if c == SILL == m.at(x, y - 1) and m.at(x, y + 1) not in (SILL, KERB):
            out.append(f"the wall south of the doorway at {x}, {y} hides who stands in it")
    for x, y, r, tall in m.rocks:
        if m.at(math.floor(x), math.floor(y)) != (WALL if tall else LOW):
            out.append(f"the rock at {x}, {y} isn't solid")
    out += [f"nothing to show for the low cover at {x}, {y}" for x, y in sorted(left) if not m.is_rock(x, y)]
    return out


def file_hash(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()[:12]


def offered() -> dict:
    """The maps a match may be played on: id -> file."""
    return {**MAPS, **WAITING} if HUNT else MAPS


def load(id_: str | None = None) -> SiegeMap:
    return _load(id_ or DEFAULT)


@functools.lru_cache(maxsize=None)
def _load(id_: str) -> SiegeMap:
    raw = (FOLDER / {**MAPS, **YARDS, **WAITING}[id_]).read_bytes()
    m = SiegeMap(json.loads(raw), file_hash(raw))
    if "foot" in m.mode:
        return m  # its mode puts things on it first, and works the ways out then
    for goal in {*m.names.values(), *((int(x), int(y)) for x, y in [*m.places, m.starts[0]])}:  # now, not in the middle of a match
        m.way(goal)
    return m
