"""The search on foot after a nest burnt ("Numbers (ST)" item 10g point 7): the way a bot hero walks round each nest spot
of the map. One round round the mouth (where he lit the fire), two round the spot, and a stop of its own for every place
those miss. By the bare map alone (no building, nobody), so it can tell nothing of who is there. Worked out once a map, off
line (`python -m arcade.tools.fang_ways`, half a minute): the game only reads the file.

A way is strokes: runs of points he walks straight from one to the next; between strokes he takes a path. `whole`: it
comes within his touch of every place within MOUTH_R of the mouth and SPOT_R of the spot where a body can stand, in time.
Each of those lies in shade at some hour of the day, so the shade isn't asked."""
import hashlib
import heapq
import json
import logging
import math
from pathlib import Path

from . import fang_maps
from .fang_shade import DOOR_LIP
from .fang_sunrules import TOUCH_R

SEARCH_S = 24.0  # the most a search takes (x f)
MOUTH_R, SPOT_R = 4.0, 5.0
MOUTH_ROUND = (2.65, 10)  # m, corners: 2.5 m at the middle of its sides
ROUNDS = ((1.3, 5), (3.65, 12))  # 1.2 and 3.5 m likewise (1.05 for the inner: the spot itself is in his touch)
ARRIVE = 0.4  # a walker turns to the next point this short of one (fang_village `_goto`)
DRIFT = 0.05
GRID = 0.5  # m between the places looked at
SWITCH_M = 1.5  # what a new stroke costs him: a think and a path
HERO_SPEED = 3.0  # m/s at f 1 (a test holds it to the hero's)
ENOUGH = 0.85  # a way longer than this share of what SEARCH_S allows is shortened
VERSION = 1
log = logging.getLogger(__name__)
_ways: dict = {}  # map id -> {spot: Way}


class Way:
    __slots__ = ("strokes", "whole", "missed", "length")

    def __init__(self, strokes, missed, length):
        self.strokes, self.missed, self.length = strokes, missed, length
        self.whole = not missed and length <= SEARCH_S * HERO_SPEED


def source_hash(m) -> str:
    """What the ways depend on: the map and the constants here (a change makes the file stale)."""
    key = json.dumps([fang_maps.map_hash(m), fang_maps.ROCK_BODY_R, DOOR_LIP, TOUCH_R, SEARCH_S, MOUTH_R, SPOT_R, MOUTH_ROUND,
                      ROUNDS, ARRIVE, DRIFT, GRID, SWITCH_M, HERO_SPEED, ENOUGH, VERSION])
    return hashlib.sha256(key.encode()).hexdigest()[:16]


def file_of(map_id: str) -> Path:
    return Path(__file__).parent / f"fang_ways_{map_id}.json"


def write_file(m) -> dict:
    nav = fang_maps.build_nav(m)
    out = {s: plan(nav, s) for s in ((float(p["x"]), float(p["y"])) for a in m["nest_areas"] for p in a["spots"])}
    rows = [json.dumps({"spot": s, "missed": w.missed, "metres": round(w.length, 1), "strokes":
                        [[[round(x, 2), round(y, 2)] for x, y in st] for st in w.strokes]}) for s, w in out.items()]
    file_of(m["id"]).write_text('{"src": "%s", "ways": [\n%s\n]}\n' % (source_hash(m), ",\n".join(rows)))
    return out


def ways(m) -> dict:
    """{nest spot: Way} of map m from its file; {} when that is missing, stale or broken (one warning; pytest fails on
    it): then no search counts and no spot is called empty."""
    if m["id"] not in _ways:
        out, why = {}, "stale"
        try:
            got = json.loads(file_of(m["id"]).read_text())
            if got["src"] == source_hash(m):
                out = {tuple(r["spot"]): Way([[(float(x), float(y)) for x, y in st] for st in r["strokes"]], r["missed"], r["metres"])
                       for r in got["ways"]}
                why = None
        except OSError:
            why = "missing"
        except (ValueError, KeyError, TypeError):
            why = "broken"
        if why:
            log.warning("fang: the search ways of %s are %s: no nest is called empty (python -m arcade.tools.fang_ways)", m["id"], why)
        _ways[m["id"]] = out
    return _ways[m["id"]]


def mouth_of(nav, spot):
    """The middle of the walkable cell nearest the point before the door he lights the fire from."""
    x, y = spot[0], spot[1] - DOOR_LIP - 1.0
    k = nav.cell_of(x, y)
    if k >= 0 and nav.static_walk[k]:
        return x, y
    return min((nav.center(c) for c in nav.cells_near(x, y, 6)), key=lambda c: math.dist(c, (x, y)), default=(x, y))


def stands(nav, x, y) -> bool:
    """Can a body stand there (fang `_free` on the bare map: beside a boulder too, in a cell no path crosses)?"""
    k = nav.cell_of(x, y)
    return k >= 0 and (nav.static_walk[k] == 1 or k in nav.rock_cells) and nav.in_rock(x, y) is None


def places(nav, spot, mouth):
    n = int(max(SPOT_R, MOUTH_R + DOOR_LIP + 1.0) / GRID) + 1
    out = []
    for j in range(-n, n + 1):
        for i in range(-n, n + 1):
            p = (spot[0] + i * GRID, spot[1] + j * GRID)
            if (math.dist(p, spot) <= SPOT_R or math.dist(p, mouth) <= MOUTH_R) and stands(nav, *p):
                out.append(p)
    return out


def plan(nav, spot) -> Way:
    """The rounds and their stops; where that is longer than SEARCH_S allows, the same places by a shorter way."""
    g = _Ground(nav, spot)
    flat, at = [g.mouth], spot
    first = 0
    for (cx, cy), (r, n) in ((g.mouth, MOUTH_ROUND), *((spot, x) for x in ROUNDS)):
        ring = [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
        flat += _round(ring, at, g)
        at = flat[-1]
        first = first or len(flat)  # the mouth's round stays the first
    for _ in range(4):  # a stop between two points moves a leg: look again
        stops = g.stops(g.all & ~g.seen(flat))
        if not stops:
            break
        for s in stops:
            i = min(range(1, len(flat) + 1), key=lambda i: g.metres(flat[i - 1:i] + [s] + flat[i:i + 1]) -
                    g.metres(flat[i - 1:i + 1]))
            flat.insert(i, s)
            first += i < first
    if g.metres(flat) > ENOUGH * SEARCH_S * HERO_SPEED:
        flat = _shorter(g, flat, first)
    strokes = [[flat[0]]]
    for a, b in zip(flat, flat[1:]):
        if g.clear(a, b):
            strokes[-1].append(b)
        else:
            strokes.append([b])
    left = g.all & ~g.seen(flat)
    return Way(strokes, [p for i, p in enumerate(g.want) if left >> i & 1], g.metres(flat))


class _Ground:
    """The ground about one spot: what he can walk to, what he must touch, legs and their cost."""

    def __init__(self, nav, spot):
        self.nav, self.mouth = nav, mouth_of(nav, spot)
        self.here, todo = set(), [nav.cell_of(*self.mouth)]
        while todo:
            k = todo.pop()
            if k < 0 or k in self.here or not nav.static_walk[k] or math.dist(nav.center(k), spot) > 13.0:
                continue
            self.here.add(k)
            todo += self._beside(k)
        self.want = places(nav, spot, self.mouth)
        self.all = (1 << len(self.want)) - 1
        self._clear, self._leg, self._far = {}, {}, {}

    def _beside(self, k):
        x, y = self.nav.center(k)
        c = self.nav.cell
        return [self.nav.cell_of(x + dx * c, y + dy * c) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]

    def walks(self, p):
        return self.nav.cell_of(*p) in self.here and self.nav.in_rock(*p) is None

    def clear(self, a, b):
        hit = self._clear.get((a, b))
        if hit is None:
            n = max(1, math.ceil(math.dist(a, b) / 0.25))
            hit = self._clear[a, b] = self._clear[b, a] = all(
                self.walks((a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) for i in range(n + 1))
        return hit

    def touched(self, x, y, r):
        return sum(1 << i for i, p in enumerate(self.want) if (p[0] - x) ** 2 + (p[1] - y) ** 2 <= r * r)

    def leg(self, a, b):
        """The places he touches between a and b: he sets out up to ARRIVE beside a and turns ARRIVE short of b."""
        hit = self._leg.get((a, b))
        if hit is None:
            hit, d = 0, math.dist(a, b)
            if self.clear(a, b) and d > 1e-6:
                go = max(0.0, d - ARRIVE)
                n = max(1, math.ceil(go / 0.3))
                for i in range(n + 1):
                    t = go * i / n / d
                    hit |= self.touched(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t,
                                        TOUCH_R - DRIFT - (ARRIVE - DRIFT) * (1 - t))
            hit |= self.touched(*b, TOUCH_R - ARRIVE)
            self._leg[a, b] = hit
        return hit

    def seen(self, flat):
        out = self.touched(*flat[0], TOUCH_R - ARRIVE) if len(flat) < 2 else 0
        for a, b in zip(flat, flat[1:]):
            out |= self.leg(a, b)
        return out

    def metres(self, flat):
        return sum(self.far(a, b) for a, b in zip(flat, flat[1:]))

    def far(self, a, b):
        """How far he walks from a to b; round rock and walls by the path grid, and the think it costs."""
        hit = self._far.get((a, b))
        if hit is None:
            hit = math.dist(a, b)
            if not self.clear(a, b):
                hit = self._path(a, b) + SWITCH_M
            self._far[a, b] = self._far[b, a] = hit
        return hit

    def _path(self, a, b):
        goal, best = self.nav.cell_of(*b), {self.nav.cell_of(*a): 0.0}
        heap = [(0.0, self.nav.cell_of(*a))]
        while heap:
            d, k = heapq.heappop(heap)
            if k == goal:
                return max(d, math.dist(a, b))
            x, y = self.nav.center(k)
            c = self.nav.cell
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                q = self.nav.cell_of(x + dx * c, y + dy * c)
                if q not in self.here or dx and dy and not (
                        self.nav.cell_of(x + dx * c, y) in self.here and self.nav.cell_of(x, y + dy * c) in self.here):
                    continue
                to = d + c * math.hypot(dx, dy)
                if to < best.get(q, math.inf):
                    best[q] = to
                    heapq.heappush(heap, (to, q))
        return math.inf

    def stops(self, left):
        """Few places to stand from which he touches all those left."""
        out, r = [], TOUCH_R - ARRIVE
        places_left = [p for i, p in enumerate(self.want) if left >> i & 1]
        near = {}
        for p in places_left:  # round each, finely: beside a rock there is little room
            for j in range(-5, 6):
                for i in range(-5, 6):
                    s = (round(p[0] + i * 0.2, 2), round(p[1] + j * 0.2, 2))
                    if s not in near and math.dist(s, p) <= r and self.walks(s):
                        near[s] = self.touched(*s, r)
        while left and near:
            s = max(near, key=lambda s: (near[s] & left).bit_count())
            if not near[s] & left:
                break  # what is left can't be touched from anywhere he can walk
            out.append(s)
            left &= ~near[s]
        return out


def _shorter(g, flat, first):
    """The same places touched by fewer metres: points left out, moved or walked in another order while that shortens the
    way and loses no place. The mouth's points (flat[:first]) stay first."""
    must = g.seen(flat)

    def ok(way):
        return g.metres(way) < best - 1e-6 and g.seen(way) & must == must
    best, again = g.metres(flat), True
    while again:
        again = False
        n = len(flat)
        tries = [lambda i=i: (flat[:i] + flat[i + 1:], i) for i in range(1, n)]
        for lo, hi in ((1, first), (first, n)):  # within the mouth's round, within the rest
            tries += [lambda i=i, j=j: (flat[:i] + flat[i:j][::-1] + flat[j:], n) for i in range(lo, hi) for j in range(i + 2, hi + 1)]
            tries += [lambda i=i, k=k, j=j: ((lambda rest: rest[:j] + flat[i:i + k] + rest[j:])(flat[:i] + flat[i + k:]), n)
                      for k in (1, 2, 3) for i in range(lo, hi - k + 1) for j in range(lo, hi - k + 1) if i != j]
        tries += [lambda i=i, s=s: (flat[:i] + [s] + flat[i + 1:], n) for i in range(1, n) for s in _by(flat[i], g)]
        for t in tries:
            way, i = t()
            if ok(way):
                flat, best, again = way, g.metres(way), True
                first -= i < first
                break
    return flat


def _by(p, g):
    return [s for d in (0.3, 0.6) for dx, dy in ((d, 0), (-d, 0), (0, d), (0, -d))
            if g.walks(s := (round(p[0] + dx, 2), round(p[1] + dy, 2)))]


def _round(ring, at, g):
    """A round's corners he can walk to, begun after a gap or, whole, at the corner nearest to `at`."""
    n = len(ring)
    cuts = [i for i in range(n) if not (g.walks(ring[i - 1]) and g.walks(ring[i]) and g.clear(ring[i - 1], ring[i]))]
    first = cuts[0] if cuts else min(range(n), key=lambda i: math.dist(ring[i], at))
    out = [ring[(first + i) % n] for i in range(n if cuts else n + 1) if g.walks(ring[(first + i) % n])]
    if cuts and out and math.dist(out[-1], at) < math.dist(out[0], at):
        out.reverse()
    return out
