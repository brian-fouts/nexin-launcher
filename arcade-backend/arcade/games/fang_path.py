"""Time-sliced A* on the Fang nav grid (cto I2 + I2b, docs/tech/of-fire-and-fang.md).

- One request queue per match: `PathQueue.run()` spends at most `BUDGET` node expansions a tick in total, split evenly
  over the queue round-robin (at most `PER_REQUEST` a request a tick, slices of at least `MIN_SHARE`), so one long
  search never blocks the rest. A request that runs
  out keeps its open list and resumes next tick.
- The budget is time (I2b): a saturated `run()` stays <= 1.5 ms on the Mac (pytest). The inner loop works on flat
  indices into a padded passability bytearray per layer (a 2-cell border of 0s, so no bounds checks; corner cells are
  two byte lookups), rebuilt once per `nav_version`.
- An unreachable goal fails fast, at 0 expansions: connected-region labels per layer (row runs + union-find, rebuilt
  once per nav_version, a few ms) say start and goal are apart. Diagonal and knight moves need their corner cells
  free, so reachability is plain 4-connectivity. A reachable request still has a safety cap (`MAX_EXPANSIONS`).
- Paths are cached by (start cell, goal cell, layer, nav_version): a hit costs 0 expansions.
- An in-flight request is not restarted on a `nav_version` bump; a stale path is repaired lazily by its follower
  (fang_village._goto: the cells along its legs are re-checked once per nav_version, plus a stuck check).
- `layer` names the passability: "h" = humans (gates open), "o" = others (gates shut, but those the vampires' side saw
  broken: `nav.vgate`, RP-R15). The young vampires' sun layer
  (SH5) plugs in with its own key ("y", window buckets, shade version) and a cell mask (`masks[layer]`, 1 = shaded for
  the whole window) ANDed onto "o": the cache key thus carries the shade bucket (I2).
"""
import bisect
import heapq
import math

from .fang_maps import _MOVES

BUDGET = 300  # node expansions per tick, all requests together (I2b: ~3.6 us each, a saturated run() ~1.1 ms Mac)
PER_REQUEST = 300  # at most this many for one request in one tick (round-robin)
MIN_SHARE = 40  # a tick's budget is split evenly over the queue, but never into slices smaller than this
MAX_EXPANSIONS = 20000  # safety cap for a reachable goal (an unreachable one is caught by the region labels)
CACHE_MAX = 4000
PAD = 2  # border cells (the 16-neighbour moves reach 2 cells)


class Request:
    __slots__ = ("start", "goal", "layer", "version", "open", "g", "came", "done", "path", "spent", "pgoal", "closed")

    def __init__(self, start, goal, layer, version):
        self.start, self.goal, self.layer, self.version = start, goal, layer, version
        self.open = []
        self.g = {}
        self.came = {}
        self.done = False
        self.path = None  # list of cell ids start..goal, or None when unreachable
        self.spent = 0
        self.pgoal = -1
        self.closed = None


class PathQueue:
    def __init__(self, nav):
        self.nav = nav
        self.cache: dict = {}
        self.queue: list = []
        self.spent = 0  # expansions in the last run() (the I2 test reads it)
        self.W = nav.w + 2 * PAD
        self._pass = {}  # layer -> (nav_version, padded bytearray)
        self._regions = {}  # layer -> (nav_version, per-row (run starts, run ends, run labels))
        self.masks = {}  # extra layers: layer key -> cell mask bytes ANDed onto the "o" passability (SH5)
        W, c = self.W, nav.cell
        self._straight = [(dy * W + dx, c * L) for dx, dy, L, via in _MOVES if not via]
        self._via = [(dy * W + dx, c * L, via[0][1] * W + via[0][0], via[1][1] * W + via[1][0])
                     for dx, dy, L, via in _MOVES if via]

    def ok(self, k, layer):
        nav = self.nav
        return nav.walk[k] and (layer == "h" or not nav.vgate[k]) and (layer not in self.masks or self.masks[layer][k])

    def add_mask(self, layer, mask, beside=None):
        """Register an extra layer (SH5; the wounded bots' "d"); older ones of its kind (`layer[0]`) and their caches are
        dropped: one of each lives at a time, or with `beside` those with the same first so many parts."""
        if layer in self.masks:
            return
        for old in [m for m in self.masks if m[0] == layer[0] and (beside is None or m[:beside] != layer[:beside])]:
            self.masks.pop(old)
            self._pass.pop(old, None)
            self._regions.pop(old, None)
        self.masks[layer] = mask

    def passable(self, layer):
        """The padded passability bytes of a layer for the current nav_version (rebuilt once per version)."""
        nav = self.nav
        hit = self._pass.get(layer)
        if hit is not None and hit[0] == nav.nav_version:
            return hit[1]
        w, h, W = nav.w, nav.h, self.W
        src = nav.walk
        if layer != "h":  # walk and not gate, as one big-int op
            n = len(nav.walk)
            wi, gi = int.from_bytes(nav.walk, "big"), int.from_bytes(nav.vgate, "big")
            v = wi ^ (wi & gi)
            if layer in self.masks:
                v &= int.from_bytes(self.masks[layer], "big")
            src = v.to_bytes(n, "big")
        p = bytearray(W * (h + 2 * PAD))
        for j in range(h):
            o = (j + PAD) * W + PAD
            p[o:o + w] = src[j * w:(j + 1) * w]
        self._pass[layer] = (nav.nav_version, p)
        return p

    def regions(self, layer):
        """Connected-region labels for a layer: per row, its runs of passable cells and each run's region id. Runs that
        overlap a run in the row above join it (union-find). Rebuilt once per nav_version."""
        nav = self.nav
        hit = self._regions.get(layer)
        if hit is not None and hit[0] == nav.nav_version:
            return hit[1]
        P, W, w = self.passable(layer), self.W, nav.w
        parent = []

        def root(a):
            while parent[a] != a:
                parent[a] = parent[parent[a]]
                a = parent[a]
            return a
        rows, prev = [], None
        for j in range(nav.h):
            o = (j + PAD) * W + PAD
            row = bytes(P[o:o + w])
            starts, ends, ids = [], [], []
            i = row.find(1)
            while i >= 0:
                e = row.find(0, i)
                e = w if e < 0 else e
                rid = len(parent)
                parent.append(rid)
                starts.append(i)
                ends.append(e)
                ids.append(rid)
                i = row.find(1, e)
            if prev:
                ps, pe, pid = prev
                a = b = 0
                while a < len(starts) and b < len(ps):  # two sorted run lists: join overlapping runs
                    if starts[a] < pe[b] and ps[b] < ends[a]:
                        ra, rb = root(ids[a]), root(pid[b])
                        if ra != rb:
                            parent[ra] = rb
                    if ends[a] < pe[b]:
                        a += 1
                    else:
                        b += 1
            rows.append((starts, ends, ids))
            prev = (starts, ends, ids)
        rows = [(st, en, [root(x) for x in ids]) for st, en, ids in rows]
        self._regions[layer] = (nav.nav_version, rows)
        return rows

    def region(self, k, layer="h"):
        """The region id of cell k on a layer; None for a blocked cell."""
        j, i = divmod(k, self.nav.w)
        starts, ends, ids = self.regions(layer)[j]
        a = bisect.bisect_right(starts, i) - 1
        return ids[a] if a >= 0 and i < ends[a] else None

    def _pad(self, k):
        j, i = divmod(k, self.nav.w)
        return (j + PAD) * self.W + i + PAD

    def _unpad(self, pk):
        j, i = divmod(pk, self.W)
        return (j - PAD) * self.nav.w + i - PAD

    def request(self, start, goal, layer="h"):
        """A Request for a path between two cells (ids). A cache hit comes back done at once, costing nothing."""
        key = (start, goal, layer, self.nav.nav_version)
        hit = self.cache.get(key)
        r = Request(start, goal, layer, self.nav.nav_version)
        if hit is not None or start == goal:
            r.done, r.path = True, hit if hit is not None else [goal]
            return r
        rg = self.region(goal, layer)
        if rg is None or rg != self.region(start, layer):  # walled off (or a blocked end): no path, no search
            r.done, r.path = True, None
            return r
        ps, r.pgoal = self._pad(start), self._pad(goal)
        r.open, r.g = [(0.0, ps)], {ps: 0.0}
        r.closed = bytearray(len(self.passable(layer)))
        self.queue.append(r)
        return r

    def run(self, budget=BUDGET):
        """Advance the queued requests round-robin within `budget` expansions, <= PER_REQUEST each a tick; a request
        served and not finished goes to the back, so the next tick starts with the ones not served yet."""
        left = budget
        served = 0
        share = min(PER_REQUEST, max(MIN_SHARE, budget // max(1, len(self.queue))))
        for r in self.queue:
            if left <= 0:
                break
            served += 1
            left -= self._advance(r, min(left, share))
            if r.done:
                if len(self.cache) >= CACHE_MAX:
                    self.cache.clear()
                self.cache[(r.start, r.goal, r.layer, r.version)] = r.path
        head, rest = self.queue[:served], self.queue[served:]
        self.queue = rest + [r for r in head if not r.done]
        self.spent = budget - left
        return self.spent

    def _advance(self, r, budget):
        P = self.passable(r.layer)
        W, hypot, c = self.W, math.hypot, self.nav.cell
        gj, gi = divmod(r.pgoal, W)
        goal = r.pgoal
        straight, diag = self._straight, self._via
        used = 0
        op, g, came, closed = r.open, r.g, r.came, r.closed
        pop, push, gget = heapq.heappop, heapq.heappush, g.get
        inf = math.inf
        while op and used < budget:
            k = pop(op)[1]
            if closed[k]:
                continue
            closed[k] = 1
            used += 1
            if k == goal:
                path = [k]
                while k in came:
                    k = came[k]
                    path.append(k)
                path.reverse()
                r.path, r.done, r.open = [self._unpad(p) for p in path], True, []
                r.spent += used
                return used
            gk = g[k]
            for off, L in straight:
                nk = k + off
                if P[nk] and not closed[nk]:
                    nd = gk + L
                    if nd < gget(nk, inf):
                        g[nk] = nd
                        came[nk] = k
                        nj, ni = divmod(nk, W)
                        push(op, (nd + c * hypot(ni - gi, nj - gj), nk))
            for off, L, v1, v2 in diag:
                nk = k + off
                if P[nk] and not closed[nk] and P[k + v1] and P[k + v2]:
                    nd = gk + L
                    if nd < gget(nk, inf):
                        g[nk] = nd
                        came[nk] = k
                        nj, ni = divmod(nk, W)
                        push(op, (nd + c * hypot(ni - gi, nj - gj), nk))
            if r.spent + used >= MAX_EXPANSIONS:
                break
        r.spent += used
        if not op or r.spent >= MAX_EXPANSIONS:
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
