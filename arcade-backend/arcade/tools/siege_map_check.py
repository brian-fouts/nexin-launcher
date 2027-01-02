"""Measures a Nexin Siege map: `python -m arcade.tools.siege_map_check [id] [folder]` prints the numbers and draws the map and each of its
bases there (SVG). Path lengths, reaches and sight lines only, no match is played. test_siege_basin.py holds the map to these numbers."""
import functools
import heapq
import math
import sys
from collections import deque
from pathlib import Path
from types import SimpleNamespace

from arcade.games import siege_data as D
from arcade.games import siege_map
from arcade.games.siege_map import KERB, LOW, OPEN, SILL, WALL
from arcade.games.siege_move import lob

SPRINT, SPRINT_S = 1.35, 5.0  # balance 2: times the top speed, for as long as the energy lasts
CAR = 11.0  # balance 7, m/s
SCOPE = D.WEAPONS["plasma"].far
LONG = 117.0  # m: the scope's three screens from 7c on (the owner)
TURRET, RIFLE = (D.TURRET_GUN.reach, D.BUILDS["turret-gun"].up), (D.WEAPONS["rifle"].reach, D.WEAPONS["rifle"].up)
WALK = (OPEN, SILL)


def seconds(metres: float, top: float = 4.5) -> float:
    """Running that far: sprinting until the energy is gone."""
    fast = SPRINT * top * SPRINT_S
    return metres / (SPRINT * top) if metres <= fast else SPRINT_S + (metres - fast) / top


def line(x0, y0, x1, y1):
    """The cells between the middles of two cells, neither end included. Through a corner it touches neither neighbour (as siege_sight)."""
    dx, dy = x1 - x0, y1 - y0
    ax, ay, sx, sy, i, j = abs(dx), abs(dy), 1 if dx > 0 else -1, 1 if dy > 0 else -1, 0, 0
    x, y = x0, y0
    while True:
        a, b = (2 * i + 1) * ay, (2 * j + 1) * ax
        if ax and (not ay or a <= b):
            x, i = x + sx, i + 1
            if ay and a == b:
                y, j = y + sy, j + 1
        else:
            y, j = y + sy, j + 1
        if (x, y) == (x1, y1):
            return
        yield x, y


def within(dx, dy, reach) -> bool:
    """Whether a gun that reaches (sideways, up or down) gets that far."""
    d = math.hypot(dx, dy)
    return d <= reach[0] and abs(dy) <= reach[1]


TURNS = {"a quarter turn": (0, -1, 1, 0), "a half turn": (-1, 0, 0, -1), "three quarter turns": (0, 1, -1, 0),
         "a mirror, left for right": (-1, 0, 0, 1), "a mirror, top for bottom": (1, 0, 0, -1)}
ALIKE, LARGE = 20.0, 400  # m a place keeps from the turned map's nearest of its kind; m2 from which a building counts as a large place


def nearest_copy(places, centres) -> tuple:
    """(metres, which turn, about which centre, from which place, near which): how near these come to one of themselves once the map is turned
    or mirrored. A place on a mirror's line comes back to itself, so it counts as well."""
    return min((math.hypot(cx + a * (x - cx) + b * (y - cy) - u, cy + c * (x - cx) + e * (y - cy) - v), turn, (cx, cy), (x, y), (u, v))
               for cx, cy in centres for turn, (a, b, c, e) in TURNS.items() for x, y in places for u, v in places)


def alike(d: dict) -> list:
    """Where a map (its file) is a turned or mirrored copy of itself (the owner: no symmetry, docs "The larger map"): its large places (the one in the
    centre apart), its workshops and its mineral places, each kind about the centre's flag and about the map's middle."""
    centre, bases = d["places"][0], [b for b in d["bases"] if b["id"] != "centre"]
    kinds = {"large places": [(b["x"] + b["w"] / 2, b["y"] + b["h"] / 2) for b in bases if b["w"] * b["h"] >= LARGE],
             "workshops": [tuple(b["workshop"]) for b in bases if "workshop" in b],
             "mineral places": [tuple(p) for p in d.get("minerals", ())]}
    out = []
    for kind, places in kinds.items():
        if places:
            far, turn, about, a, b = nearest_copy(places, {tuple(centre), (d["size"] / 2, d["size"] / 2)})
            if far < ALIKE:
                out.append(f"{kind}: {turn} about {about} brings {a} to {far:.0f} m from {b}")
    return out


class Check:
    def __init__(self, m):
        self.m, self.n = m, m.size
        self.walk = bytes(c in WALK for c in m.cells)
        there = m.way((int(m.places[0][0]), int(m.places[0][1])))
        self.free = [(x, y) for y in range(self.n) for x in range(self.n) if there[y * self.n + x] >= 0]  # where somebody can get

    # ------------------------------------------------------------ ways
    def _clear(self, ax, ay, bx, by, r) -> bool:
        """Whether a circle gets from a to b in a straight line."""
        k = max(1, math.ceil(math.hypot(bx - ax, by - ay) / 0.2))
        for i in range(k + 1):
            x, y = ax + (bx - ax) * i / k, ay + (by - ay) * i / k
            for cy in range(math.floor(y - r), math.floor(y + r) + 1):
                for cx in range(math.floor(x - r), math.floor(x + r) + 1):
                    if self.m.at(cx, cy) not in WALK:
                        nx, ny = min(max(x, cx), cx + 1), min(max(y, cy), cy + 1)
                        if (x - nx) ** 2 + (y - ny) ** 2 < (r - 1e-6) ** 2:
                            return False
        return True

    @functools.lru_cache(maxsize=None)
    def spread(self, goal) -> list:
        """Metres on foot from every cell to this one, in steps of a cell (a little too long; `way` pulls it tight)."""
        n, d = self.n, [math.inf] * (self.n * self.n)
        d[goal[1] * n + goal[0]] = 0.0
        q = [(0.0, goal)]
        while q:
            k, (x, y) = heapq.heappop(q)
            if k > d[y * n + x]:
                continue
            for i in (-1, 0, 1):
                for j in (-1, 0, 1):
                    a, b = x + i, y + j
                    if (i or j) and 0 <= a < n and 0 <= b < n and self.walk[b * n + a] and self.walk[y * n + a] and self.walk[b * n + x]:
                        e = k + (math.sqrt(2) if i and j else 1)
                        if e < d[b * n + a] - 1e-9:
                            d[b * n + a] = e
                            heapq.heappush(q, (e, (a, b)))
        return d

    def way(self, start, goal) -> list:
        """The shortest way for a soldier, as points: the steps of `spread`, pulled tight round the corners."""
        d, n, (x, y) = self.spread((int(goal[0]), int(goal[1]))), self.n, (int(start[0]), int(start[1]))
        cells = [(x, y)]
        while (x, y) != (int(goal[0]), int(goal[1])):
            x, y = min(((x + i, y + j) for i in (-1, 0, 1) for j in (-1, 0, 1) if (i or j) and self.walk[(y + j) * n + x + i]
                        and self.walk[y * n + x + i] and self.walk[(y + j) * n + x]),
                       key=lambda c: d[c[1] * n + c[0]] + math.hypot(c[0] - x, c[1] - y))
            cells.append((x, y))
        pts = [tuple(start)] + [(a + 0.5, b + 0.5) for a, b in cells[1:-1]] + [tuple(goal)]
        for _ in range(3):
            out, i = [pts[0]], 0
            while i < len(pts) - 1:
                j = next(j for j in range(len(pts) - 1, i, -1) if j == i + 1 or self._clear(*pts[i], *pts[j], 0.4))
                out.append(pts[j])
                i = j
            tight, pts = out, []
            for a, b in zip(tight, tight[1:]):  # new points between, for the next pull
                k = max(1, math.ceil(math.dist(a, b)))
                pts += [(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for i in range(k)]
            pts.append(tight[-1])
        return tight

    def metres(self, start, goal) -> float:
        w = self.way(start, goal)
        return sum(math.dist(a, b) for a, b in zip(w, w[1:]))

    def pads(self) -> list:
        """The middle of each safe area."""
        return [(x + w / 2, y + h / 2) for x, y, w, h in self.m.safe]

    @functools.cached_property
    def road(self) -> bytes:
        """Where the middle of a car can be: a cell free on each side, no doorstep, no safe area, in one piece with the first workshop."""
        m = self.m
        shop = next(b["workshop"] for b in m.bases if "workshop" in b)
        d = m._flood([(int(shop[0]), int(shop[1]))], lambda c: c == OPEN, 1)
        return bytes(v >= 0 and not m.haven[i] for i, v in enumerate(d))

    def drive(self, a, b) -> float:
        """Metres by car between the nearest cells it can stand on."""
        n = self.n
        near = lambda p: min(((x, y) for y in range(n) for x in range(n) if self.road[y * n + x]), key=lambda c: math.dist(c, p))  # noqa: E731
        (ax, ay), goal = near(a), near(b)
        d, q = {(ax, ay): 0.0}, [(0.0, (ax, ay))]
        while q:
            k, (x, y) = heapq.heappop(q)
            if (x, y) == goal:
                return k
            for i in (-1, 0, 1):
                for j in (-1, 0, 1):
                    c = (x + i, y + j)
                    if (i or j) and 0 <= c[0] < n and 0 <= c[1] < n and self.road[c[1] * n + c[0]]:
                        e = k + math.hypot(i, j)
                        if e < d.get(c, math.inf) - 1e-9:
                            d[c] = e
                            heapq.heappush(q, (e, c))
        return math.inf

    # ------------------------------------------------------------ sight and reach
    def sees(self, a, b) -> bool:
        return all(self.m.at(x, y) != WALL for x, y in line(*a, *b))

    def shoots(self, a, b) -> bool:
        """As `sees`, and nothing else that stops a shot: cover (but for the cell right in front) and safe areas."""
        for x, y in line(*a, *b):
            c = self.m.at(x, y)
            if c == WALL or self.m.haven[y * self.n + x] or c == LOW and max(abs(x - a[0]), abs(y - a[1])) > 1:
                return False
        return True

    def field(self, x0, y0, far=SCOPE) -> set:
        """Every cell seen from this one, this far."""
        out, n, cells, f = set(), self.n, self.m.cells, math.ceil(far)
        for mul in ((1, 0, 0, 1), (0, 1, 1, 0), (0, -1, 1, 0), (-1, 0, 0, 1), (-1, 0, 0, -1), (0, -1, -1, 0), (0, 1, -1, 0), (1, 0, 0, -1)):
            self._cast(x0, y0, 1, 1.0, 0.0, mul, f, far * far, out, n, cells)
        return out

    def exposed(self, place, beyond=60.0, far=LONG) -> list:
        """The ground that sees this cell from further than `beyond`: where a sniper may lie, the furthest first."""
        return sorted((p for p in self.field(*place, far) if math.dist(p, place) > beyond and self.walk[p[1] * self.n + p[0]]), key=lambda p: (-math.dist(p, place), p))

    def unseen(self, sniper, place, far=LONG) -> float:
        """From this cell until he is 10 m from a sniper who looks that way: how many metres somebody has to walk in his sight, when he goes up to 12 m
        round for each of them."""
        sees, n, walk = self.field(*sniper, far) | {sniper}, self.n, self.walk
        cost, shown, q = {place: 0.0}, {place: 0.0}, [(0.0, place)]
        while q:
            k, (x, y) = heapq.heappop(q)
            if k > cost[x, y]:
                continue
            if math.dist((x, y), sniper) < 10:
                return shown[x, y]
            for i in (-1, 0, 1):
                for j in (-1, 0, 1):
                    c = (x + i, y + j)
                    if (i or j) and 0 <= c[0] < n and 0 <= c[1] < n and walk[c[1] * n + c[0]] and walk[y * n + c[0]] and walk[c[1] * n + x]:
                        m, hit = math.hypot(i, j), c in sees
                        new = k + m * (12 if hit else 1)
                        if new < cost.get(c, math.inf) - 1e-9:
                            cost[c], shown[c] = new, shown[x, y] + m * hit
                            heapq.heappush(q, (new, c))
        return math.inf

    def _cast(self, x0, y0, row, start, end, mul, f, far2, out, n, cells):
        xx, xy, yx, yy = mul
        for j in range(row, f + 1):
            blocked, new = False, start
            for dx in range(-j, 1):
                left, right = (dx - 0.5) / (-j + 0.5), (dx + 0.5) / (-j - 0.5)
                if start < right:
                    continue
                if end > left:
                    break
                x, y = x0 + dx * xx - j * xy, y0 + dx * yx - j * yy
                solid = not (0 <= x < n and 0 <= y < n) or cells[y * n + x] == WALL
                if not solid and dx * dx + j * j <= far2 and start >= dx / -j >= end:
                    out.add((x, y))
                if blocked:
                    if solid:
                        new = right
                    else:
                        blocked, start = False, new
                elif solid and j < f:
                    blocked = True
                    self._cast(x0, y0, j + 1, start, left, mul, f, far2, out, n, cells)
                    new = right
            if blocked:
                break

    # ------------------------------------------------------------ rooms (the doorway fight)
    def room(self, place) -> set:
        """The cells of the room round a place: up to its walls and doorsteps."""
        start, n = (int(place[0]), int(place[1])), self.n
        out, q = {start}, deque([start])
        while q:
            x, y = q.popleft()
            for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if c not in out and self.m.at(*c) in (OPEN, LOW):
                    out.add(c)
                    q.append(c)
                    if len(out) > n * n // 8:
                        return out  # not a room: open ground
        return out

    def ways_in(self, room) -> list:
        """The doorsteps of a room, each a list of cells."""
        edge = {c for x, y in room for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)) if self.m.at(*c) == SILL}
        out = []
        while edge:
            q, part = [edge.pop()], []
            while q:
                x, y = q.pop()
                part.append((x, y))
                for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if c in edge:
                        edge.remove(c)
                        q.append(c)
            out.append(sorted(part))
        return sorted(out)

    def turrets(self, place) -> dict:
        """For each spot in the room round this place: which ways in a turret there holds (at least half of the doorway in reach and sight),
        as the bits of a number."""
        room = self.room(place)
        doors = self.ways_in(room)
        out = {}
        for a in sorted(room):
            if self.m.at(*a) == OPEN:
                out[a] = sum(1 << i for i, door in enumerate(doors)
                             if 2 * sum(within(x - a[0], y - a[1], TURRET) and self.sees(a, (x, y)) for x, y in door) >= len(door))
        return out

    def outranged(self, place) -> list:
        """The spots in the room where a turret can't be shot with the start rifle from out of its own reach."""
        out = []
        for a in self.turrets(place):
            r = range(-math.ceil(RIFLE[0]), math.ceil(RIFLE[0]) + 1)
            if not any(within(i, j, RIFLE) and self.m.at(a[0] + i, a[1] + j) in WALK and self.shoots((a[0] + i, a[1] + j), a)
                       and not (within(i, j, TURRET)) for j in r for i in r):
                out.append(a)
        return out

    def banked(self, place) -> dict:
        """For each spot in the room where a turret can stand: from how many cells outside the room, out of its sight, a grenade off one or
        more walls hurts it (every 5 degrees, thrown 6 or 8 m; the game's own flight)."""
        room, n, out, ends = self.room(place), self.n, {}, {}
        posts = [a for a in sorted(room) if self.m.at(*a) == OPEN]
        reach = D.LOB_REACH + D.GRENADE.blast[0]
        for y in range(n):
            for x in range(n):
                if (x, y) in room or self.m.at(x, y) not in WALK or min(math.dist((x, y), a) for a in posts) > reach:
                    continue
                ends[x, y] = lies = set()
                for k in range(0, 360, 5):
                    for far in (6.0, D.LOB_REACH):
                        a, v = math.radians(k), far / (D.LOB_FLY * D.DT)
                        q = SimpleNamespace(x=x + 0.5, y=y + 0.5, vx=math.cos(a) * v, vy=math.sin(a) * v, bounces=D.GRENADE.bounces, over=D.LOB_FUSE,
                                            left=D.LOB_FUSE)
                        while q.left > D.LOB_FUSE - D.LOB_FLY and lob(self.m, q):
                            pass
                        if q.bounces < D.GRENADE.bounces:
                            lies.add((round(q.x, 1), round(q.y, 1)))
        blast = D.GRENADE.blast[0] + D.POST_R
        for a in posts:
            mid, sees = (a[0] + 0.5, a[1] + 0.5), functools.cache(lambda c, a=a: self.sees(a, c))
            out[a] = sum(1 for c, lies in ends.items() if math.dist(c, a) <= reach and not sees(c)
                         and any(math.dist(q, mid) <= blast and sees((math.floor(q[0]), math.floor(q[1]))) for q in lies))
        return out

    # ------------------------------------------------------------ open ground
    def _far(self, sources) -> list:
        """Straight metres from every cell to the nearest of these, between middles."""
        src = sorted(sources)
        rows: dict = {}
        for x, y in src:
            rows.setdefault(y, []).append(x)
        n, out = self.n, []
        for y in range(n):
            for x in range(n):
                best = math.inf
                for k in range(n):
                    if k * k >= best:
                        break
                    for yy in {y - k, y + k}:
                        for xx in rows.get(yy, ()):
                            best = min(best, (xx - x) ** 2 + k * k)
                out.append(math.sqrt(best))
        return out

    @functools.cached_property
    def cover(self) -> list:
        """Metres from every cell to the nearest wall, rock or cover (from middle to middle, less the half cell it fills)."""
        n = self.n
        edge = [(x, y) for y in range(n) for x in range(n) if self.m.at(x, y) in (WALL, LOW) and
                any(self.m.at(x + i, y + j) in WALK for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
        return [d - 0.5 for d in self._far(edge)]

    def exits(self, pad) -> list:
        """The ways out of a safe area: the walkable cells just outside each gap in its edge."""
        x, y, w, h = pad
        ring = [[(i, y, 0, -1) for i in range(x, x + w)], [(x + w - 1, j, 1, 0) for j in range(y, y + h)],
                [(i, y + h - 1, 0, 1) for i in range(x, x + w)], [(x, j, -1, 0) for j in range(y, y + h)]]
        out = []
        for side in ring:
            gap = []
            for i, j, a, b in side + [(-9, -9, 0, 0)]:
                if self.m.at(i, j) in WALK and self.m.at(i + a, j + b) in WALK:
                    gap.append((i + a, j + b))
                elif gap:
                    out.append(gap)
                    gap = []
        return out

    def locks(self, pad) -> int:
        """The most of a safe area's ways out one enemy with a rifle covers from one spot (half of the gap in reach)."""
        ways, most = self.exits(pad), 0
        x, y, w, h = pad
        for a in self.free:
            if x - 14 <= a[0] < x + w + 14 and y - 10 <= a[1] < y + h + 10 and not self.m.haven[a[1] * self.n + a[0]]:
                most = max(most, sum(2 * sum(within(i - a[0], j - a[1], RIFLE) and ((i, j) == a or self.shoots(a, (i, j))) for i, j in g) >= len(g)
                                     for g in ways))
        return most

    def sniping(self, step=4) -> tuple:
        """From every `step`th open cell: the longest line of sight, and how far somebody seen from 20 m or more away is, at worst, from a
        place that sniper can't see."""
        longest, worst, at, n = 0.0, 0.0, None, self.n
        for x0, y0 in self.free:
            if x0 % step or y0 % step or self.m.haven[y0 * n + x0]:
                continue
            seen = self.field(x0, y0) | {(x0, y0)}
            for x, y in seen:
                d = math.hypot(x - x0, y - y0)
                longest = max(longest, d)
                if d < 20 or self.m.haven[y * n + x] or not self.walk[y * n + x]:
                    continue
                k = math.ceil(worst)
                near = min((math.hypot(i, j) for j in range(-9, 10) for i in range(-9, 10) if (x + i, y + j) not in seen
                            and 0 <= x + i < n and 0 <= y + j < n and self.walk[(y + j) * n + x + i]), default=9.0) if k < 9 else 0
                if near > worst:
                    worst, at = near, ((x0, y0), (x, y))
        return longest, worst, at


def report(m) -> None:
    c = Check(m)
    flag = [tuple(p) for p in m.places]
    for p, pad in zip(c.pads(), m.safe):
        way = [c.metres(p, f) for f in flag]
        print("pad", p, "to each flag", [f"{d:.1f} m {seconds(d):.2f} s" for d in way], "exits", len(c.exits(pad)), "one enemy covers", c.locks(pad))
    for b, f in zip(m.bases, flag):
        t, doors = c.turrets(f), c.ways_in(c.room(f))
        full = (1 << len(doors)) - 1
        masks = {}
        for a, v in t.items():
            masks.setdefault(v, a)
        pair = [(masks[a], masks[b_]) for a in masks for b_ in masks if a | b_ == full]
        print(b["id"], "room", len(c.room(f)), "ways in", [(d[0], len(d)) for d in doors], "one turret holds", max(v.bit_count() for v in masks),
              "pair holds all:", pair[:2], "not outranged", len(c.outranged(f)), "middle to centre", round(seconds(c.metres(f, flag[0])), 2))
    worst = max((c.cover[y * m.size + x], (x, y)) for x, y in c.free)
    print("furthest from cover", worst)
    print("sniping", c.sniping())
    shops = [b["workshop"] for b in m.bases if "workshop" in b]
    print("car", [round(c.drive(shops[0], p) / CAR, 1) for p in shops[1:] + flag])


COLOURS = {"ground": "#54473b", ".": "#3d4145", ",": "#45472f", ";": "#4d3a2f", "wall": "#a4a8a9", "low": "#b08a45", "sill": "#d3a13e", "kerb": "#6c7072",
           "rock": "#8a7c6e", "stone": "#736759", "pad": "#4f6272"}


def draw(m, box=None, scale=14) -> str:
    """The map, or a part of it (x, y, w, h), as an SVG."""
    x0, y0, w, h = box or (-4, -4, m.size + 8, m.size + 8)
    c, n = Check(m), m.size
    f = lambda v: f"{v:g}"  # noqa: E731
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{w * scale}" height="{h * scale}" viewBox="{x0} {y0} {w} {h}" font-family="Helvetica">',
           f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" fill="#3a322b"/><rect width="{n}" height="{n}" fill="{COLOURS["ground"]}"/>']
    for r in m.roads:
        out.append(f'<polyline points="{" ".join(f"{f(x)},{f(y)}" for x, y in r)}" fill="none" stroke="#84705a" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>')
    cell = lambda x, y, k, o=1: out.append(f'<rect x="{x}" y="{y}" width="1.02" height="1.02" fill="{COLOURS[k]}" opacity="{o}"/>')  # noqa: E731
    for x, y, pw, ph in m.safe:
        out.append(f'<rect x="{x}" y="{y}" width="{pw}" height="{ph}" fill="{COLOURS["pad"]}" stroke="#e6dfcc" stroke-width=".25"/>')
    for y in range(n):
        for x in range(n):
            k, v = m.floor_at(x, y), m.at(x, y)
            if k:
                cell(x, y, k)
            if v == WALL and not m.is_rock(x, y):
                cell(x, y, "wall")
            elif v in (SILL, KERB):
                cell(x, y, "sill" if v == SILL else "kerb")
            elif v == LOW and not m.is_rock(x, y):
                cell(x, y, "low", 0.35)
    for x, y, r, tall in m.rocks:
        out.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="{COLOURS["rock" if tall else "stone"]}" stroke="#2e2822" stroke-width=".15"/>')
    for kind, x, y in m.props:
        pw, ph = siege_map.PROPS[kind]
        out.append(f'<rect x="{x + .08}" y="{y + .08}" width="{pw - .16}" height="{ph - .16}" rx=".15" fill="{COLOURS["low"]}" stroke="#2e2822" stroke-width=".12"/>')
        if box:
            out.append(f'<text x="{x + pw / 2}" y="{y + ph / 2 + .15}" font-size=".5" text-anchor="middle" fill="#1d1a17">{kind}</text>')
    for i, (x, y) in enumerate(m.places):
        out.append(f'<circle cx="{x}" cy="{y}" r=".8" fill="#e6dfcc" stroke="#1d1a17" stroke-width=".15"/>'
                   f'<text x="{x}" y="{y + .4}" font-size="1.1" text-anchor="middle" fill="#1d1a17">{i + 1}</text>')
    for b in m.bases:
        if "workshop" in b:
            x, y = b["workshop"]
            out.append(f'<text x="{x}" y="{y}" font-size="1" text-anchor="middle" fill="#e6dfcc">workshop</text>')
        if not box:
            out.append(f'<text x="{b["x"] + b["w"] / 2}" y="{b["y"] - .6}" font-size="2" text-anchor="middle" fill="#fff" stroke="#000" '
                       f'stroke-width=".3" paint-order="stroke">{b.get("name", b["id"])}</text>')
    if box:
        vx, vy = x0 + w / 2 - 19.5, y0 + h / 2 - 10
        out.append(f'<rect x="{vx}" y="{vy}" width="39" height="20" fill="none" stroke="#58b4f0" stroke-width=".12" stroke-dasharray=".6 .4"/>')
    else:
        for p in c.pads():
            pts = " ".join(f"{f(round(x, 2))},{f(round(y, 2))}" for x, y in c.way(p, tuple(m.places[0])))
            out.append(f'<polyline points="{pts}" fill="none" stroke="#58b4f0" stroke-width=".3" stroke-dasharray="1 .6"/>')
    return "\n".join(out) + "</svg>\n"


if __name__ == "__main__":
    the = siege_map.load(sys.argv[1] if len(sys.argv) > 1 else siege_map.DEFAULT)
    report(the)
    if len(sys.argv) > 2:
        folder = Path(sys.argv[2])
        (folder / f"{the.id}.svg").write_text(draw(the))
        for base in the.bases:
            bx, by, bw, bh = base["x"], base["y"], base["w"], base["h"]
            (folder / f"{the.id}-{base['id']}.svg").write_text(draw(the, (bx + bw / 2 - 20, by + bh / 2 - 20, 40, 40), 32))
