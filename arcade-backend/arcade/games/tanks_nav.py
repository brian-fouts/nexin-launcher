"""Nexin Tanks: how bots find their way (docs/tech/nexin-tanks.md "Bots"). The map in squares of 2 x 2 tiles, on the buildings'
grid. Long ways follow a chart per city site, made once a game, a little each step. Near things a search goes round what the bot
knows of; all bots together search SEARCH squares a step."""
import heapq
import math
from array import array

from . import tanks_data as D

G = D.GRID
FAR = 65535
SEARCH = 150
SIDES = ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1))


class Nav:
    def __init__(self, ground):
        self.x0 = (ground.sites[0][0] - 3) % G  # the squares line up with the buildings of every city
        self.y0 = (ground.sites[0][1] - 3) % G
        self.n = (ground.w - self.x0) // G
        n = self.n
        self.shut = bytearray(n * n)
        for j in range(n):
            for i in range(n):
                x, y = self.x0 + G * i, self.y0 + G * j
                if i in (0, n - 1) or j in (0, n - 1) or any(ground.at(x + a, y + b) for a in (0.5, 1.5) for b in (0.5, 1.5)):
                    self.shut[j * n + i] = 1
        self.charts = [array("H", [FAR]) * (n * n) for _ in ground.sites]
        self._making = self._make(ground.sites)
        self.ready = False
        self.jobs: list = []  # searches that wait, oldest first

    def cell(self, x, y):
        i, j = int((x - self.x0) // G), int((y - self.y0) // G)
        return max(0, min(self.n - 1, j)) * self.n + max(0, min(self.n - 1, i))

    def middle(self, c):
        return self.x0 + G * (c % self.n) + G / 2, self.y0 + G * (c // self.n) + G / 2

    def cells(self, x, y, w, h):
        """The squares a box reaches into."""
        e = 0.06
        i0, i1 = int((x + e - self.x0) // G), int((x + w - e - self.x0) // G)
        j0, j1 = int((y + e - self.y0) // G), int((y + h - e - self.y0) // G)
        return [j * self.n + i for j in range(j0, j1 + 1) for i in range(i0, i1 + 1) if 0 <= i < self.n and 0 <= j < self.n]

    def _make(self, sites):
        n, k = self.n, 0
        for chart, s in zip(self.charts, sites):
            start = self.cell(s[0], s[1] + 2)
            chart[start] = 0
            ring = [start]
            while ring:
                out = []
                for c in ring:
                    d = chart[c] + 1
                    for t in (c + 1, c - 1, c + n, c - n):
                        if chart[t] == FAR and not self.shut[t]:
                            chart[t] = d
                            out.append(t)
                    k += 1
                    if k % 100 == 0:
                        yield
                ring = out

    def step(self):
        """A step's share of the work."""
        if not self.ready:
            for _ in range(12):
                if next(self._making, self) is self:
                    self.ready = True
                    break
            return
        left = SEARCH
        while self.jobs and left > 0:
            job = self.jobs[0]
            left -= 25
            if next(job, self) is self:
                self.jobs.pop(0)

    def ahead(self, site, c, steps):
        """The square `steps` further along the chart's way to a site."""
        chart, n = self.charts[site], self.n
        for _ in range(steps):
            t = min((c + 1, c - 1, c + n, c - n, c + n + 1, c + n - 1, c - n + 1, c - n - 1), key=lambda q: chart[q])
            if chart[t] >= chart[c]:
                break
            c = t
        return c

    def search(self, start, goal, blocked, dear, done, most=2600):
        """Looks for a way, a few squares a step: `done(list of squares, or None)`. `blocked`: squares in the way besides the
        ground; `dear`: square -> extra cost. When the goal is closed in, the way to the nearest square to it."""
        self.jobs.append(self._search(start, goal, blocked, dear, done, most))

    def _search(self, start, goal, blocked, dear, done, most):
        n, shut = self.n, self.shut
        gi, gj = goal % n, goal // n
        ahead = lambda c: math.hypot(c % n - gi, c // n - gj)
        cost, back, heap, seen = {start: 0.0}, {start: -1}, [(ahead(start), start)], set()
        near, best = ahead(start), start
        while heap and len(seen) < most:
            _, c = heapq.heappop(heap)
            if c in seen:
                continue
            seen.add(c)
            h = ahead(c)
            if h < near:
                near, best = h, c
            if c == goal:
                break
            if len(seen) % 25 == 0:
                yield
            i, j = c % n, c // n
            for a, b in SIDES:
                t = c + a + b * n
                if shut[t] or t in blocked or t in seen or a and b and (shut[c + a] or shut[c + b * n] or c + a in blocked or c + b * n in blocked):
                    continue
                k = cost[c] + (1.0 if not (a and b) else 1.4142) * (1.0 + dear.get(t, 0.0))
                if any(shut[t + q] or t + q in blocked for q in (1, -1, n, -n)):
                    k += 0.35  # not along the walls when there is room
                if k < cost.get(t, 1e9):
                    cost[t], back[t] = k, c
                    heapq.heappush(heap, (k + 1.05 * math.hypot(i + a - gi, j + b - gj), t))
        way, c = [], best
        while c >= 0:
            way.append(c)
            c = back[c]
        done(way[::-1])
