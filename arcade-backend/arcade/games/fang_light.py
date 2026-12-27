"""Of Fire and Fang, torch and brazier light with buildings in the way (docs/tech/of-fire-and-fang.md LS-R1 to R7; the
brief's "Numbers (LS)"). One rule for whoever asks: sight, bots and, through its twin, the picture
(arcade-frontend/src/games/fangLight.ts, tied to this by fangLight.fixture.json).

Pure: no Game, no clock, no randomness. Who asks (step 37): `Game.light_real` (the truth), `light_home` (what the
humans remember) and `light_known` (what the vampires do), each with the lights and buildings of its own side.

- A light's pool is p = 1 - 0.6 (d / R)^2 inside R. At a spot a lit light is *clear* or *cut* (a storehouse, a forge or
  a tower stands between). C = the strongest clear one, X = the strongest cut one: the light is C if C >= X or
  C >= CLOSE (0.7: a torch within 7 m), else 0, and the moon's light counts.
- Clear or cut comes from a table a light: BINS angles, each with where the ray enters the first box (`near`) and where it
  leaves it (`exit`). A building never shadows its own inside or roof; its back wall is dark.
- `Tables` keeps them by content for every point of view (the truth, each side's memory); at most PER_TICK are built a
  tick, and the old one serves until the new one is whole. `Field` is one point of view's lights and buildings."""
import math
from array import array
from collections import OrderedDict

from .fang_sun import POOL_EDGE
from .fang_village import BOX, KINDS

BINS = 512
FACE = 0.05  # m past the first wall's face that still counts as lit (the wall itself)
SKIN = 0.3  # m before the far wall: up to there a building's own inside is as lit as without it
CLOSE = 0.7  # a clear light this strong closes any shadow
FAR = 99.0  # `near` and `exit` of a ray that meets nothing
LIGHT_BLOCKERS = frozenset(("storehouse", "forge", "tower"))
PER_TICK = 4  # tables built a tick, over every point of view
KEPT = 128  # tables kept
CELL = 5.0  # m: a light is listed in every square its disc's box touches, so a spot asks the few of its own square

STEP = 2 * math.pi / BINS
_NEVER = 1e18
_RAYS = [(math.cos(k * STEP), math.sin(k * STEP)) for k in range(BINS)]
_INV = [(1 / c if c else _NEVER, 1 / s if s else _NEVER) for c, s in _RAYS]


def boxes(rows):
    """The boxes that block light, sorted, from the static's building rows ([bid, kind, x0, y0, x1, y1, stone, stage,
    hp %, f, owner, solid, ...]; hp 0 = rubble): BOX as drawn, in the footprint's middle, turned with it."""
    out = []
    for r in rows:
        kind = KINDS[r[1]]
        if kind not in LIGHT_BLOCKERS or not r[8] or (len(r) > 11 and not r[11]):
            continue
        w, d, _h = BOX[kind]
        if r[4] - r[2] < r[5] - r[3]:
            w, d = d, w
        cx, cy = (r[2] + r[4]) / 2, (r[3] + r[5]) / 2
        out.append((cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2))
    return tuple(sorted(out))


def in_reach(x, y, r, bxs):
    """Those of `bxs` the light's disc touches, without one it stands in."""
    out = []
    for b in bxs:
        dx, dy = max(b[0] - x, 0.0, x - b[2]), max(b[1] - y, 0.0, y - b[3])
        d2 = dx * dx + dy * dy
        if 0.0 < d2 < r * r:
            out.append(b)
    return tuple(out)


def table(x, y, bxs):
    """(near, exit): for each of BINS rays from (x, y), where it enters and leaves the first of `bxs` it meets."""
    near, leave = array("f", [FAR]) * BINS, array("f", [FAR]) * BINS
    for x0, y0, x1, y1 in bxs:
        x0, y0, x1, y1 = x0 - x, y0 - y, x1 - x, y1 - y
        mid = math.atan2(y0 + y1, x0 + x1)
        turn = [math.remainder(math.atan2(b, a) - mid, 2 * math.pi) for a, b in ((x0, y0), (x1, y0), (x0, y1), (x1, y1))]
        for k in range(math.floor((mid + min(turn)) / STEP), math.ceil((mid + max(turn)) / STEP) + 1):
            k &= BINS - 1
            ix, iy = _INV[k]
            a, b, c, d = x0 * ix, x1 * ix, y0 * iy, y1 * iy
            if a > b:
                a, b = b, a
            if c > d:
                c, d = d, c
            t0, t1 = a if a > c else c, b if b < d else d
            if 0.0 < t0 < t1 and t0 < near[k]:
                near[k], leave[k] = t0, t1
    return near, leave


def clear(tab, dx, dy, d):
    """Does the light of `tab` reach the spot (dx, dy), `d` metres from it?"""
    k = int(math.atan2(dy, dx) / STEP + BINS + 0.5) & (BINS - 1)
    return d <= tab[0][k] + FACE or d < tab[1][k] - SKIN


def light(entries, x, y):
    """The light the lit `entries` ((x, y, R^2, table or None), ...) give at (x, y): 0, or 0.4 and up."""
    best = cut = 0.0
    for lx, ly, r2, tab in entries:
        dx, dy = x - lx, y - ly
        d2 = dx * dx + dy * dy
        if d2 > r2:
            continue
        p = 1.0 - POOL_EDGE * d2 / r2
        if p <= best:
            continue  # clear or cut, it changes nothing
        if tab is None or clear(tab, dx, dy, math.sqrt(d2)):
            best = p
        elif p > cut:
            cut = p
    return best if best >= cut or best >= CLOSE else 0.0


def pool(entries, x, y):
    """The strongest light at (x, y) as if no building stood in the way, and its entry (the first of equals)."""
    best, out = 0.0, None
    for e in entries:
        dx, dy = x - e[0], y - e[1]
        d2 = dx * dx + dy * dy
        if d2 <= e[2]:
            p = 1.0 - POOL_EDGE * d2 / e[2]
            if p > best:
                best, out = p, e
    return best, out


def doubtful(x, y, bxs, grid, slack, reach):
    """The cells of `grid` (x0, y0, cell, w, h) within `reach` of a light at (x, y) whose middle has a spot within
    `slack` metres that one of `bxs` shades: between the rays past the box's outer corners, give or take a bin."""
    gx, gy, c, w, h = grid
    ox, oy, out = gx + c / 2 - x, gy + c / 2 - y, set()
    i0, i1 = max(0, math.ceil((x - reach - gx) / c - 0.5)), min(w, math.ceil((x + reach - gx) / c - 0.5))
    j0, j1 = max(0, math.ceil((y - reach - gy) / c - 0.5)), min(h, math.ceil((y + reach - gy) / c - 0.5))
    for x0, y0, x1, y1 in bxs:
        x0, y0, x1, y1 = x0 - x, y0 - y, x1 - x, y1 - y
        mid = math.atan2(y0 + y1, x0 + x1)
        turn = [math.remainder(math.atan2(b, a) - mid, 2 * math.pi) for a, b in ((x0, y0), (x1, y0), (x0, y1), (x1, y1))]
        ax, ay, bx, by = math.cos(mid + min(turn)), math.sin(mid + min(turn)), math.cos(mid + max(turn)), math.sin(mid + max(turn))
        near = max(math.hypot(max(x0, 0.0, -x1), max(y0, 0.0, -y1)) - slack, 0.0) ** 2
        for j in range(j0, j1):
            dy = oy + j * c
            for i in range(i0, i1):
                dx = ox + i * c
                d2 = dx * dx + dy * dy
                if near <= d2 <= reach * reach:
                    side = -slack - STEP * math.sqrt(d2)
                    if ax * dy - ay * dx >= side and dx * by - dy * bx >= side:
                        out.add(j * w + i)
    return out


class Tables:
    """The tables by content, (x, y, the boxes in reach), shared by every point of view."""

    def __init__(self):
        self.kept = OrderedDict()
        self.cells = OrderedDict()  # `doubtful` by what it was asked for, kept as long
        self.left = PER_TICK
        self.built = 0  # how many so far (tests, the bench)

    def tick(self):
        """A new tick: PER_TICK more may be built."""
        self.left = PER_TICK

    def get(self, key, build=False):
        tab = self.kept.get(key)
        if tab is not None:
            self.kept.move_to_end(key)
        elif build and self.left > 0:
            self.left -= 1
            self.built += 1
            tab = self.kept[key] = table(*key)
            if len(self.kept) > KEPT:
                self.kept.popitem(last=False)
        return tab


    def doubtful(self, *key):
        out = self.cells.get(key)
        if out is None:
            out = self.cells[key] = doubtful(*key)
            if len(self.cells) > KEPT:
                self.cells.popitem(last=False)
        else:
            self.cells.move_to_end(key)
        return out


class Field:
    """One point of view: its lights and the buildings in their way. `block_ver` moves with the tables wanted,
    `light_ver` with every answer that may change. `state` says the same by content, for a cache to keep and compare
    (at once while nothing changes): a light that goes out and burns again before anybody looks is no change."""

    def __init__(self, tables, fills=None):
        self.tables = tables
        self.fills = fills  # (grid, least, slack) of its `fill`, None: never asked. What it needs is made with each table
        self.block_ver = self.light_ver = 0
        self.entries = []  # the lit ones, for `light`
        self.state = None
        self._cells = None  # (i, j) -> the entries of that square, made when first asked for
        self._raw = self._bxs = self.lights = None
        self._old = ()  # the boxes of tables that still serve while newer ones wait
        self._want = {}  # (x, y, R) -> the key of its table, None when nothing is in its way
        self._have = {}  # (x, y, R) -> its table now; the one before while the new one waits
        self._todo = []  # wanted and not built: lights without any table first

    def set(self, lights, bxs):
        """What this side knows now: `lights` as the static's ([x, y, R, lit]), `bxs` from `boxes`. Cheap when nothing moved."""
        if lights == self._raw and bxs == self._bxs:
            return
        self._raw = [list(lt) for lt in lights]  # a copy: the game changes its rows in place
        lights = tuple((x, y, r, bool(lit)) for x, y, r, lit in lights)
        if lights == self.lights and bxs == self._bxs:
            return
        want = {}
        for x, y, r, _lit in lights:
            near = in_reach(x, y, r, bxs)
            want[(x, y, r)] = (x, y, near) if near else None
        if want != self._want:
            self.block_ver += 1
            self._have = {at: self._have.get(at) if key else None for at, key in want.items()}
            was = set(self._todo)
            todo = [at for at, key in want.items() if key and (key != self._want.get(at) or at in was)]
            self._old = tuple({b for key in self._want.values() if key for b in key[2]} | set(self._old)) if todo else ()
            self._todo = sorted(todo, key=lambda at: self._have[at] is not None)
        self.lights, self._bxs, self._want = lights, bxs, want
        self.light_ver += 1
        self._build()

    def step(self):
        """Once a tick (after `Tables.tick`): the next tables, as many as the tick has left."""
        if self._todo:
            self._build()

    def _build(self):
        left = []
        for at in self._todo:
            tab = self.tables.get(self._want[at], build=True)
            if tab is None:
                left.append(at)
            else:
                self._have[at] = tab
                if self.fills:
                    self._doubtful(at, self._want[at][2])
        if len(left) < len(self._todo):
            self.light_ver += 1
        self._todo = left
        self.entries = [(x, y, r * r, self._have[(x, y, r)]) for x, y, r, lit in self.lights if lit]
        self.state = (self.lights, tuple(self._have[at[:3]] for at in self.lights))
        self._cells = None

    def near(self, x, y):
        """The entries that can reach (x, y), in their order."""
        cells = self._cells
        if cells is None:
            cells = self._cells = {}
            for e in self.entries:
                lx, ly, r = e[0], e[1], math.sqrt(e[2])
                for i in range(int((lx - r) // CELL), int((lx + r) // CELL) + 1):
                    for j in range(int((ly - r) // CELL), int((ly + r) // CELL) + 1):
                        cells.setdefault((i, j), []).append(e)
        return cells.get((int(x // CELL), int(y // CELL)), ())

    def at(self, x, y):
        return light(self.near(x, y), x, y)

    def pool(self, x, y):
        """The light at (x, y) with every shadow counted as lit."""
        return pool(self.near(x, y), x, y)[0]

    def _doubtful(self, at, bxs):
        grid, least, slack = self.fills
        return self.tables.doubtful(*at[:2], bxs, grid, slack, at[2] * math.sqrt((1.0 - least) / POOL_EDGE) + slack)

    def fill(self, marked, area):
        """`pool` for the middles of a whole grid's cells, light by light (fast: each over the cells it may matter to
        only), without the lamps a building may cut off there; `clear_spot` looks at those. Only middles inside
        `area` (x0, y0, x1, y1), and only what a light still gives `slack` metres further out, from `least` up. ([light a
        cell], [the number in `entries` of the lamp it comes from, the first of equals, or -1], [1 where a lamp whose
        number is in `marked` gives that much], {cell: the numbers of its lamps in doubt})."""
        (gx, gy, c, w, h), least, slack = self.fills
        light_at, by, mark = [0.0] * (w * h), [-1] * (w * h), bytearray(w * h)
        ox, oy, sqrt = gx + c / 2, gy + c / 2, math.sqrt  # cell (i, j)'s middle = (ox + i c, oy + j c)
        far = sqrt((1.0 - least) / POOL_EDGE)  # of a light's radius: past it it gives less than `least`
        doubt = {}
        for n, (lx, ly, r2, tab) in enumerate(self.entries):
            r = sqrt(r2)
            cells = ()
            if tab is not None:
                bxs = self._bxs if (lx, ly, r) not in self._todo else tuple({*self._bxs, *self._old})  # its table may be the one before
                cells = self._doubtful((lx, ly, r), in_reach(lx, ly, r, bxs))
                for k in cells:
                    doubt.setdefault(k, []).append(n)
            reach = min(r, r * far + 1e-6) - slack
            if reach <= 0:
                continue
            x0, x1 = max(lx - reach, area[0]), min(lx + reach + 1e-9, area[2])
            y0, y1 = max(ly - reach, area[1]), min(ly + reach + 1e-9, area[3])
            i0, i1 = max(0, math.ceil((x0 - gx) / c - 0.5)), min(w, math.ceil((x1 - gx) / c - 0.5))
            j0, j1 = max(0, math.ceil((y0 - gy) / c - 0.5)), min(h, math.ceil((y1 - gy) / c - 0.5))
            q2, k2, m = reach * reach, POOL_EDGE / r2, n in marked
            cols = [(i, dx * dx) for i in range(i0, i1) for dx in (ox + i * c - lx,)]
            for j in range(j0, j1):
                dy = oy + j * c - ly
                dy2 = dy * dy
                row = j * w
                for i, dx2 in cols:
                    q = dx2 + dy2
                    if q > q2:
                        continue
                    t = sqrt(q) + slack
                    v = 1.0 - k2 * t * t
                    k = row + i
                    if v > light_at[k]:
                        if k not in cells:
                            light_at[k], by[k] = v, n
                            if m and v >= least:
                                mark[k] = 1
                    elif m and v >= least and k not in cells:
                        mark[k] = 1
        return light_at, by, mark, doubt

    def clear_spot(self, x, y, spot, lamps, marked):
        """`fill`'s (light, lamp, mark) at (x, y) with its `lamps` in doubt looked at; None unless the middle and the four
        points `slack` metres from it are each as bright as `least`."""
        _grid, least, slack = self.fills
        v, n, mark = spot
        cut, clear_ones = 0.0, []
        for m in lamps:
            e = self.entries[m]
            dx, dy, k = x - e[0], y - e[1], POOL_EDGE / e[2]
            d = math.sqrt(dx * dx + dy * dy)
            near, low = 1.0 - k * (d - slack) * (d - slack), 1.0 - k * (d + slack) * (d + slack)
            if d < slack:
                near = 1.0
            if near > cut:
                cut = near
            if low >= least and (low > v or m in marked and not mark or low == v and m < n) and light((e,), x, y):
                clear_ones.append((low, m))
        if v < CLOSE and v < cut and any(self.at(px, py) < least for px, py in (
                (x, y), (x + slack, y), (x - slack, y), (x, y + slack), (x, y - slack))):
            return None
        for low, m in clear_ones:
            if low > v or low == v and m < n:
                v, n = low, m
            mark = mark or m in marked
        return (v, n, int(mark)) if v >= least else None
