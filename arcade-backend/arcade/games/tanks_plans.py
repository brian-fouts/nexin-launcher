"""Nexin Tanks: the cities bot mayors build (docs/arcade/nexin-tanks.md "How bot mayors design a city"). Each plan is drawn in
advance by arcade/tools/tanks_plan_make.py: every building, wall and turret has its place and its turn. This file reads them,
puts them on their city site, and measures how hard a city is to break into, which is how a plan is chosen and tested.

Everything is counted in squares of the buildings' grid (2 x 2 tiles): square (0, 0) is the command centre's first."""
import functools
import heapq
import json
import math
from pathlib import Path

from . import tanks_data as D

FILE = Path(__file__).with_name("tanks_plans.json")
STYLES = ("fortress", "raider", "rush")
G = D.GRID
HALF = 33  # squares each way that a measurement looks at: the build area and a little more
N = 2 * HALF
SIDES = ((1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0), (1, 1, math.sqrt(2)), (1, -1, math.sqrt(2)), (-1, 1, math.sqrt(2)), (-1, -1, math.sqrt(2)))
DPS = {k: v[0] / D.TURRET_EVERY for k, v in D.TURRET.items()}


@functools.lru_cache(maxsize=1)
def load() -> dict:
    return json.loads(FILE.read_text())


def key(style: str, site: tuple) -> str:
    """Every site has its own ground, so its own drawings."""
    return f"{style} {site[0]},{site[1]}"


def plan(style: str, site: tuple) -> dict | None:
    """This style's plan for a city site, or None when none is drawn for it. "build": [kind, item, x, y] in order (corners, tiles); "walls": [x, y] and "turrets":
    [type, x, y] (middles, tiles), each in order; "traps": [x, y] for mines and DFGs; "first": how many turrets stand before the
    city may become one that can be orbed."""
    cx, cy = site[:2]
    p = load().get(key(style, site))
    if p is None:
        return None

    def corner(i, j):
        return cx - 3 + G * i, cy - 3 + G * j

    def middle(i, j):
        x, y = corner(i, j)
        return x + G / 2, y + G / 2
    return {"build": [[k, i, *corner(x, y)] for k, i, x, y in p["build"]], "walls": [middle(*q) for q in p["walls"]],
            "turrets": [[t, *middle(x, y)] for t, x, y in p["turrets"]], "traps": [middle(*q) for q in p["traps"]], "first": p["first"]}


class Sheet:
    """A city site in squares, to measure. Marks: 0 open, 1 lava, 2 what stops shots too."""

    def __init__(self, ground, site):
        cx, cy = site[:2]
        self.x0, self.y0 = cx - 3 - G * HALF, cy - 3 - G * HALF
        self.at = bytearray(N * N)
        for j in range(N):
            for i in range(N):
                x, y = self.x0 + G * i, self.y0 + G * j
                self.at[j * N + i] = max(ground.at(x + a, y + b) for a in (0.5, 1.5) for b in (0.5, 1.5))

    def square(self, x, y):
        return int((y - self.y0) // G) * N + int((x - self.x0) // G)

    def box(self, x, y, w, h, mark=2):
        """Marks a box given in tiles."""
        for j in range(int((y - self.y0) // G), math.ceil((y + h - self.y0) / G)):
            for i in range(int((x - self.x0) // G), math.ceil((x + w - self.x0) / G)):
                if 0 <= i < N and 0 <= j < N:
                    self.at[j * N + i] = mark

    def building(self, kind, x, y):
        self.box(x, y, D.BUILD, D.BUILD - (D.BAY if kind in ("centre", "factory", "hospital") else 0))

    def covered(self, x, y, reach=D.TURRET_RANGE):
        """Squares a turret with its middle at (x, y) can hit."""
        out, at, r = [], self.at, int(reach // G) + 1
        i0, j0 = int((x - self.x0) // G), int((y - self.y0) // G)
        for j in range(max(0, j0 - r), min(N, j0 + r + 1)):
            for i in range(max(0, i0 - r), min(N, i0 + r + 1)):
                if at[j * N + i]:
                    continue
                tx, ty = self.x0 + G * (i + 0.5), self.y0 + G * (j + 0.5)
                d = math.hypot(tx - x, ty - y)
                if d > reach:
                    continue
                n = int(d) + 1
                for k in range(1, n):  # a look along the line, a tile at a time
                    sx, sy = x + (tx - x) * k / n, y + (ty - y) * k / n
                    a, b = int((sx - self.x0) // G), int((sy - self.y0) // G)
                    if (a, b) != (i0, j0) and at[b * N + a] == 2:
                        break
                else:
                    out.append(j * N + i)
        return out

    def fire(self, turrets):
        """Damage a second on every square. `turrets`: (type, x, y)."""
        out = [0.0] * (N * N)
        for t, x, y in turrets:
            for s in self.covered(x, y):
                out[s] += DPS[t]
        return out

    def ways(self, start, price):
        """From the squares `start` to everywhere a tank fits: (cost of each square, the square before it). A square costs
        `price(square)` a tile driven over it; corners aren't cut."""
        at, cost, back = self.at, [math.inf] * (N * N), [-1] * (N * N)
        heap = []
        for s in start:
            if not at[s]:
                cost[s] = 0.0
                heap.append((0.0, s))
        heapq.heapify(heap)
        while heap:
            c, s = heapq.heappop(heap)
            if c > cost[s]:
                continue
            i, j = s % N, s // N
            for a, b, k in SIDES:
                u, v = i + a, j + b
                if not (0 <= u < N and 0 <= v < N):
                    continue
                t = v * N + u
                if at[t] or a and b and (at[j * N + u] or at[v * N + i]):
                    continue
                n = c + k * G * (price(s) + price(t)) / 2
                if n < cost[t] - 1e-12:
                    cost[t], back[t] = n, s
                    heapq.heappush(heap, (n, t))
        return cost, back

    def rim(self):
        """The squares at the edge of the sheet: where raiders come from."""
        return [j * N + i for j in range(N) for i in range(N) if i in (0, N - 1) or j in (0, N - 1)]

    def goal(self):
        """The squares of the command centre's bay."""
        return [(HALF + 2) * N + HALF + i for i in range(3)]


def cheapest(sheet, turrets):
    """The least damage an orb carrier takes who drives straight in without fighting, and that way in: (damage, squares)."""
    fire = sheet.fire(turrets)
    speed = D.SPEED * D.ORB_SLOW
    cost, back = sheet.ways(sheet.rim(), lambda s: fire[s] / speed + 1e-4)
    end = min(sheet.goal(), key=lambda s: cost[s])
    way = []
    s = end
    while s >= 0:
        way.append(s)
        s = back[s]
    return sum(fire[b] * math.hypot(a % N - b % N, a // N - b // N) * G / speed for a, b in zip(way, way[1:])) if cost[end] < math.inf \
        else math.inf, way[::-1]


def stand(ground, site, p, buildings=None, walls=None, turrets=None):
    """A sheet with a plan built as far as given (all of it when left out), and the turrets on it."""
    s = Sheet(ground, site)
    s.building("centre", site[0] - 3, site[1] - 3)
    for k, _, x, y in p["build"][:buildings]:
        s.building(k, x, y)
    for x, y in p["walls"][:walls]:
        s.box(x - 1, y - 1, 2, 2)
    ts = p["turrets"][:turrets]
    for _, x, y in ts:
        s.box(x - 1, y - 1, 2, 2)
    return s, ts


def dead_ends(sheet, r=17):
    """Places within `r` squares of the centre where a street stops: closed on three sides, open on one."""
    at, spots = sheet.at, set()
    for j in range(HALF - r, HALF + r + 3):
        for i in range(HALF - r, HALF + r + 3):
            if at[j * N + i]:
                continue
            shut = [any(at[(j + b * k) * N + i + a * k] for k in range(1, 4)) for a, b in ((1, 0), (0, 1), (-1, 0), (0, -1))]
            if sum(shut) == 3:
                a, b = ((1, 0), (0, 1), (-1, 0), (0, -1))[shut.index(False)]
                if not any(at[(j + b * k) * N + i + a * k] for k in range(1, 5)):
                    spots.add((i, j))
    n = 0
    while spots:  # neighbouring squares are one dead end
        n += 1
        todo = [spots.pop()]
        while todo:
            i, j = todo.pop()
            for q in [(i + a, j + b) for a in range(-2, 3) for b in range(-2, 3)]:
                if q in spots:
                    spots.discard(q)
                    todo.append(q)
    return n
