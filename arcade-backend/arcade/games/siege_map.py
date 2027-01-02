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
from collections import deque
from pathlib import Path

from .siege_ways import SQUARE, Floor, Ways

OPEN, WALL, LOW, SILL, KERB = 0, 1, 2, 3, 4
WORKS = 5  # a barricade (siege_works.py), only ever in a match's own copy: stops feet, and shots as low cover does, which end there
FOLDER = Path(__file__).parent
MAPS = {"cinder-basin": "siege_map_cinder_basin.json"}  # what the selector lists; each passes `problems`
YARDS = {"twin-ridge": "siege_map_twin_ridge.json"}  # a layout the engine is tested on: never offered
SHIP, SHIPS = "dropship", {"dropship": "siege_map_ship.json"}  # where everybody starts and comes back to (siege_ship.py): no battlefield
DEFAULT = "cinder-basin"
BAND, SPREADS = 9, 40  # rows each way (1 at least) that `cuts` looks at once; how many times a step it spreads further after that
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
        self.names.update({k: (int(x), int(y)) for k, (x, y) in d.get("names", {}).items()})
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
        self.props = [(k, x, y) for k, x, y in d.get("props", ())]
        self.rocks = [tuple(r) for r in d.get("rocks", ())]
        self.dressed = "props" in d  # whether the file says what everything solid is
        self.pit = tuple(d["pit"]) if "pit" in d else None  # the ship's way out: x, y, radius
        self._bare = None
        self.haven = bytearray(n * n)  # 1: in a safe area: on the ship everywhere, and nowhere on a battlefield (see `match`)
        for x, y, w, h in self.safe:
            for j in range(y, y + h):
                self.haven[j * n + x:j * n + x + w] = b"\1" * w
        # the quick answer for most steps: nothing that stops feet, or shots, in this cell or the eight around it
        self.free_feet = self._free(lambda i: self.cells[i] in (WALL, LOW, KERB, WORKS))
        self.free_shot = self._free(lambda i: self.cells[i] in (WALL, LOW, WORKS) or self.haven[i])
        self.ground = 0  # a match's own: the floor that can be walked to, a bit a cell, each row one longer than the map
        self._ways: dict = {}  # goal -> the steps there from everywhere: for tools and tests
        self._floor = None
        self.ways = None  # a match's own: what its bots follow
        self._cut = None  # the question `cuts` is at work on
        self._lands: list = []  # where the dropship puts people down: shared with every match's copy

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
        f, m = self.floor, copy.copy(self)
        m.cells, m.free_feet, m.free_shot = bytearray(self.cells), bytearray(self.free_feet), bytearray(self.free_shot)
        m.ground, m.ways, m._cut = f.ground, Ways(f), None
        if self.pit is None:  # a battlefield: its `safe` are yards like any other ground. Maps, tools and older pages still know them
            if self._bare is None:
                self._bare = self._free(lambda i: self.cells[i] in (WALL, LOW, WORKS))
            m.haven, m.free_shot = bytes(self.size * self.size), bytearray(self._bare)
        return m

    @property
    def floor(self) -> Floor:
        """What can be walked on, without what is built in a match. Worked out once, for all matches."""
        if self._floor is None or self._floor[0] is not self.plain:
            n, f = self.size, Floor(self.size, self.feet())
            f.home = tuple(int(v) for v in self.starts[0])
            f.reached, f.spots = f.reach(*f.home), {}
            f.ground = int("".join("0" + row[::-1].translate(b"01" + bytes(254)).decode() for y in range(n - 1, -1, -1) for row in (f.reached[y * n:y * n + n],)), 2)
            self._floor = self.plain, f
        return self._floor[1]

    @property
    def lands(self):
        """Where the dropship puts people down (siege_land.py). Worked out once, for all matches."""
        if not self._lands:
            from .siege_land import Landings
            self._lands.append(Landings(self))
        return self._lands[0]

    def turn(self, cells: dict) -> None:
        """The ground itself is another here from now on, for everybody in this match: {(x, y): what it is}. A gate that opens, a tunnel that
        falls in. What is built and can be knocked down again is `put` alone."""
        plain, n = bytearray(self.plain), self.size
        for (x, y), c in cells.items():
            plain[y * n + x] = c
            self.put(x, y, c)
        self.plain, walks = bytes(plain), (OPEN, SILL)
        self.ways.turn([p for p, c in cells.items() if c not in walks], [p for p, c in cells.items() if c in walks])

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

    def cuts(self, cells) -> bool | None:
        """Would something solid on these cells cut any floor off from the rest? None: not known yet, ask again after `spread`. All the floor
        hangs together before, so it does after when what is around the cells still does. Most often that shows in the rows near by."""
        q = self._cut
        if q is not None and q[0] == cells and q[1] is self.ground:
            return q[5]
        w, n, taken = self.size + 1, self.size, 0
        for x, y in cells:
            taken |= 1 << y * w + x
        floor = self.ground & ~taken
        around = (taken << 1 | taken >> 1 | taken << w | taken >> w) & floor
        first, last = max(0, min(y for _, y in cells) - BAND), min(n, max(y for _, y in cells) + BAND + 1)
        near, left = floor >> first * w & (1 << (last - first) * w) - 1, around >> first * w
        rim = ((1 << w) - 1 if first > 0 else 0) | ((1 << w) - 1 << (last - first - 1) * w if last < n else 0)
        some = left
        while left:
            seen = left & -left
            while True:
                more = seen | (seen << 1 | seen >> 1 | seen << w | seen >> w) & near
                if not some & ~more:
                    return False
                if more == seen:
                    break
                seen = more
            if not seen & rim:
                return True  # a piece with nowhere to go
            left &= ~seen
        if q is None or q[1] is not self.ground or q[5] is not None:  # one question at a time
            self._cut = [cells, self.ground, floor, around, around & -around, None]
        return None

    def spread(self) -> None:
        """A bit of what `cuts` couldn't tell at once: from one cell beside the new thing all directions at once, until it has met the others."""
        q = self._cut
        if q is None or q[5] is not None or q[1] is not self.ground:
            return
        w, (_, _, floor, around, seen, _) = self.size + 1, q
        for _ in range(SPREADS):
            more = seen | (seen << 1 | seen >> 1 | seen << w | seen >> w) & floor
            if more == seen or not around & ~more:
                q[5] = more == seen
                return
            seen = more
        q[4] = seen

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

    # ---------------------------------------------------------------- ways (tech C3): what follows one in a match asks `ways`
    def feet(self, ok=lambda c: c in (OPEN, SILL), wide: int = 0) -> bytes:
        """1 for every cell of a kind that is `ok`. `wide`: also this many cells free to each side (a vehicle)."""
        n, kinds = self.size, [ok(c) for c in range(WORKS + 1)]
        free = bytearray(kinds[c] for c in self.plain)
        if wide:
            tight = bytes(free)
            for y in range(n):
                for x in range(n):
                    free[y * n + x] = x >= wide and y >= wide and x < n - wide and y < n - wide and all(
                        tight[j * n + x - wide:j * n + x + wide + 1].count(1) == 2 * wide + 1 for j in range(y - wide, y + wide + 1))
        return bytes(free)

    def way(self, goal: tuple) -> list:
        """Steps on foot from every cell to this one (-1: no way), worked out once. For tools and tests: the whole map is too much for a match."""
        d = self._ways.get(goal)
        if d is None:
            d = self._ways[goal] = self._flood([goal], lambda c: c in (OPEN, SILL))
        return d

    def spot(self, x: float, y: float) -> tuple:
        """The cell that stands for the 4 m square around here, so that something on the move is few goals: the one nearest to its middle
        that can be walked to."""
        k, f = (int(x) // SQUARE, int(y) // SQUARE), self.floor if self.ways is None else self.ways.floor
        c = f.spots.get(k)
        if c is None:
            n = self.size
            cells = [(i, j) for j in range(k[1] * SQUARE, k[1] * SQUARE + SQUARE) for i in range(k[0] * SQUARE, k[0] * SQUARE + SQUARE)
                     if 0 <= i < n and 0 <= j < n and f.reached[j * n + i]]
            mid = k[0] * SQUARE + 1.5, k[1] * SQUARE + 1.5
            c = f.spots[k] = min(cells, key=lambda c: (c[0] - mid[0]) ** 2 + (c[1] - mid[1]) ** 2) if cells else (int(x), int(y))
        return c

    def _flood(self, goals, ok, wide: int = 0) -> list:
        """Steps from every cell to the nearest of these; -1: no way."""
        n, free = self.size, self.feet(ok, wide)
        d = [-1] * (n * n)
        q = deque()
        for x, y in goals:
            if free[y * n + x]:
                d[y * n + x] = 0
                q.append((x, y))
        while q:
            x, y = q.popleft()
            k = d[y * n + x] + 1
            l, r, u, o = x > 0 and free[y * n + x - 1], x < n - 1 and free[y * n + x + 1], y > 0 and free[(y - 1) * n + x], \
                y < n - 1 and free[(y + 1) * n + x]
            for a, b, f in ((x - 1, y, l), (x + 1, y, r), (x, y - 1, u), (x, y + 1, o), (x - 1, y - 1, l and u),
                            (x + 1, y - 1, r and u), (x - 1, y + 1, l and o), (x + 1, y + 1, r and o)):
                if f and free[b * n + a] and d[b * n + a] < 0:
                    d[b * n + a] = k
                    q.append((a, b))
        return d

    def toward(self, goal: tuple, x: float, y: float, d=None) -> tuple:
        """By the whole map's distances (`way`), for tools and tests: the middle of the next cell on the way there; the goal itself when there, or
        when there is no way."""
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


def load(id_: str | None = None) -> SiegeMap:
    return _load(id_ or DEFAULT)


@functools.lru_cache(maxsize=None)
def _load(id_: str) -> SiegeMap:
    raw = (FOLDER / {**MAPS, **YARDS, **SHIPS}[id_]).read_bytes()
    m = SiegeMap(json.loads(raw), file_hash(raw))
    m.floor  # now, not in the middle of a match
    if m.pit is None:
        m.lands  # noqa: B018
    else:
        m.way((int(m.pit[0]), int(m.pit[1])))  # what bots aboard follow
    return m
