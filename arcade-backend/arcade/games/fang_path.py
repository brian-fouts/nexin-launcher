"""Time-sliced A* on the Fang nav grid (cto I2, docs/tech/of-fire-and-fang.md).

- One request queue per match: `PathQueue.run()` spends at most `BUDGET` node expansions a tick in total; a request
  that runs out keeps its open list and resumes next tick.
- Paths are cached by (start cell, goal cell, layer, nav_version): a hit costs 0 expansions.
- A stale path is repaired lazily by its follower (the next waypoint became blocked -> a new request), never on a
  version bump.
- `layer` names the passability: "h" = humans (gates open), "o" = others (gates shut). The sun layers of step 6 plug in
  here (SH5) with their own key.
"""
import heapq
import math

from .fang_maps import _MOVES

BUDGET = 3000  # node expansions per tick, all requests together (I2)
MAX_EXPANSIONS = 40000  # one request gives up past this (goal walled off): the follower goes idle
CACHE_MAX = 4000


class Request:
    __slots__ = ("start", "goal", "layer", "version", "open", "g", "came", "done", "path", "spent")

    def __init__(self, start, goal, layer, version):
        self.start, self.goal, self.layer, self.version = start, goal, layer, version
        self.open = [(0.0, 0.0, start)]
        self.g = {start: 0.0}
        self.came = {}
        self.done = False
        self.path = None  # list of cell ids start..goal, or None when unreachable
        self.spent = 0


class PathQueue:
    def __init__(self, nav):
        self.nav = nav
        self.cache: dict = {}
        self.queue: list = []
        self.spent = 0  # expansions in the last run() (the I2 test reads it)
        self._moves = [(dx, dy, nav.cell * L, via) for dx, dy, L, via in _MOVES]

    def ok(self, k, layer):
        nav = self.nav
        return nav.walk[k] and (layer == "h" or not nav.gate[k])

    def request(self, start, goal, layer="h"):
        """A Request for a path between two cells (ids). A cache hit comes back done at once, costing nothing."""
        key = (start, goal, layer, self.nav.nav_version)
        hit = self.cache.get(key)
        r = Request(start, goal, layer, self.nav.nav_version)
        if hit is not None or start == goal:
            r.done, r.path, r.open = True, hit if hit is not None else [goal], []
            return r
        self.queue.append(r)
        return r

    def run(self, budget=BUDGET):
        """Advance the queued requests, oldest first, within `budget` expansions."""
        left = budget
        while self.queue and left > 0:
            r = self.queue[0]
            if r.version != self.nav.nav_version:  # the grid changed under it: start over on the new grid
                r.open, r.g, r.came, r.version = [(0.0, 0.0, r.start)], {r.start: 0.0}, {}, self.nav.nav_version
            left -= self._advance(r, left)
            if r.done:
                self.queue.pop(0)
                if len(self.cache) >= CACHE_MAX:
                    self.cache.clear()
                self.cache[(r.start, r.goal, r.layer, r.version)] = r.path
        self.spent = budget - left
        return self.spent

    def _advance(self, r, budget):
        nav, w, h = self.nav, self.nav.w, self.nav.h
        gj, gi = divmod(r.goal, w)
        c = nav.cell
        used = 0
        op, g, came = r.open, r.g, r.came
        pop, push = heapq.heappop, heapq.heappush
        while op and used < budget:
            _, gk, k = pop(op)
            if gk > g.get(k, math.inf):
                continue
            used += 1
            r.spent += 1
            if k == r.goal:
                path = [k]
                while k in came:
                    k = came[k]
                    path.append(k)
                path.reverse()
                r.path, r.done = path, True
                return used
            if r.spent > MAX_EXPANSIONS:
                break
            j, i = divmod(k, w)
            for dx, dy, L, via in self._moves:
                ni, nj = i + dx, j + dy
                if ni < 0 or nj < 0 or ni >= w or nj >= h:
                    continue
                nk = nj * w + ni
                if not self.ok(nk, r.layer):
                    continue
                if via and not all(self.ok((j + vy) * w + i + vx, r.layer) for vx, vy in via):
                    continue
                nd = gk + L
                if nd >= g.get(nk, math.inf):
                    continue
                g[nk] = nd
                came[nk] = k
                push(op, (nd + c * math.hypot(ni - gi, nj - gj), nd, nk))
        if not op or r.spent > MAX_EXPANSIONS:
            r.done, r.path, r.open = True, None, []
        return used


def simplify(nav, cells):
    """Cell ids -> waypoints (x, y), dropping cells that continue the same direction."""
    if not cells:
        return []
    pts = [nav.center(k) for k in cells]
    out = [pts[0]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        if (b[0] - a[0]) * (c[1] - b[1]) != (b[1] - a[1]) * (c[0] - b[0]):
            out.append(b)
    out.append(pts[-1])
    return out[1:] if len(out) > 1 else out
