"""Of Fire and Fang step 38, tuning round 1: a vampire bot under half blood keeps out of the light, and no bot stands by a
lamp when dusk lights it ("Numbers (LS)" item 6 c in docs/arcade/of-fire-and-fang.md).

- Under DIM_BLOOD every walk of a bot at night goes over a path layer of its own (`dim_layer`): the ground DIM_CLEAR past the
  edge of every pool its side remembers, so what stands in the way can't bend it into the light. An animal or carcass
  counts only with such a way and no bow it saw lately in reach. No way: it waits where it is dark.
- From LAMP_EARLY_S before dusk an awake bot leaves the reach + LAMP_M of any lamp its side remembers, burning or not.
Its side's memory and its own sightings, nothing else."""
import math

DIM_BLOOD = 0.5
DIM_CLEAR = 2.0  # m past a pool's edge
START_M, ENTRY_M, NEAR_M = 14.0, 4.0, 2.5  # m to the nearest dark ground from where it stands, from its stand, from an animal
OUT_M, OUT_TRIES = (START_M,), 8  # the way out of a pocket: so far, and so many cells looked at
LIT_TIMES, LIT_S = 6, 5.0
LAMP_M = 5.0  # m past a lamp's reach
LAMP_EARLY_S = 30.0  # x f before dusk
LAMP_EVERY = 1.0  # x f between two searches for shade


class BotDim:
    """Mixin on fang.Game (needs BotVisit, BotDay, VampireCore)."""

    def _dim_init(self):
        self._dim_of, self._dim_key = None, ("d", 0)  # the pools the path layer is for (as `known_pools` keeps them), its key

    def dim(self, u):
        """A bot's vampire that is at night to feed, not to be seen."""
        return u.pid in self.bots and u.kind == self.VAMPIRE and self.night() and u.max and u.hp < DIM_BLOOD * u.max

    def dim_layer(self):
        """The path layer (fang_path) of the ground DIM_CLEAR out of every pool its side knows; made once per memory of the
        lights, when a wounded bot first asks."""
        pools = self.known_pools() if self.lights_on() else ()
        if self._dim_of is not pools and self._dim_of != pools or self._dim_key not in self.paths.masks:
            self._dim_key = ("d", self._dim_key[1] + 1)
            nav = self.nav
            w, c, mask = nav.w, nav.cell, bytearray(b"\x01") * len(nav.walk)
            for lx, ly, r in pools:
                r += DIM_CLEAR
                for row in range(max(0, int((ly - r - nav.y0) / c)), min(nav.h - 1, int((ly + r - nav.y0) / c)) + 1):
                    dy = nav.y0 + (row + 0.5) * c - ly
                    if abs(dy) >= r:
                        continue
                    half = math.sqrt(r * r - dy * dy)
                    a = max(0, math.ceil((lx - half - nav.x0) / c - 0.5))
                    b = min(w - 1, math.floor((lx + half - nav.x0) / c - 0.5))
                    if a <= b:
                        mask[row * w + a:row * w + b + 1] = bytes(b - a + 1)
            self.paths.add_mask(self._dim_key, bytes(mask))
        self._dim_of = pools
        return self._dim_key

    def _dim_cell(self, x, y, reach):
        """The nearest cell of that layer to x, y within `reach` m, or -1."""
        layer, nav, ok = self.dim_layer(), self.nav, self.paths.ok
        k = nav.cell_of(x, y)
        if k >= 0 and ok(k, layer):
            return k
        best, to = reach ** 2, -1
        for c in nav.cells_near(x, y, reach):
            cx, cy = nav.center(c)
            d = (cx - x) ** 2 + (cy - y) ** 2
            if d < best and ok(c, layer):
                best, to = d, c
        return to

    def dim_way(self, u, x, y, entry=False):
        """The point a walk in the dark it knows leads to for x, y (an `entry`: its stand just outside a pool), or None when no
        such way leads there."""
        link = self._dim_link(u, x, y, entry)
        return link and link[0]

    def _dim_link(self, u, x, y, entry):
        """(that point, the cell of the layer its way begins at), or None."""
        if not entry and self.lights_on() and any((lx - x) ** 2 + (ly - y) ** 2 < (r + DIM_CLEAR) ** 2 for lx, ly, r in self.known_pools()):
            return None
        a = self._dim_cell(u.x, u.y, START_M)
        b = self._dim_cell(x, y, ENTRY_M if entry else NEAR_M) if a >= 0 or self.beside_person() else -1
        if b < 0:
            return None
        ra, rb = self.paths.region(a, self._dim_key) if a >= 0 else None, self.paths.region(b, self._dim_key)
        if ra is None or ra != rb:
            a = self._dim_out(u, rb, x, y) if rb is not None and self.beside_person() else -1
            if a < 0:
                return None
        return (x, y) if b == self.nav.cell_of(x, y) else self.nav.center(b), a

    def _dim_out(self, u, to, x, y):
        """It stands in a pocket (its nest between rocks, the strip between the light and the map's edge): the cell to walk to
        first, nearer to the light than DIM_CLEAR but not in it: the nearest of region `to` with a straight dark way there,
        else the first leg of `round_way` to x, y. -1: none. Kept until it is there; looked for once a second at most."""
        key, nav = (self._dim_key, self.nav.nav_version, to), self.nav
        was = getattr(u, "dim_out", None)
        if was is not None and was[0] == key and was[1]:
            way = was[1]
            while len(way) > 1 and math.dist(way[0], (u.x, u.y)) <= 2.0:
                way.pop(0)
            if self._dark_way(u.x, u.y, *way[0]) and math.dist(way[0], (u.x, u.y)) > 1.0:
                return nav.cell_of(*way[0])
        if was is not None and self.t < was[2]:
            return -1
        way = None
        for reach in OUT_M:
            at = sorted((math.dist(nav.center(c), (u.x, u.y)), c) for c in nav.cells_near(u.x, u.y, reach)
                        if self.paths.region(c, self._dim_key) == to)
            way = next(([nav.center(c)] for _d, c in at[:OUT_TRIES] if self._dark_way(u.x, u.y, *nav.center(c))), None)
            if way:
                break
        way = way or self.round_way(u, x, y)
        u.dim_out = key, way, self.t + 1.0
        return nav.cell_of(*way[0]) if way else -1

    def dim_food(self, u, x, y):
        """May a wounded bot go for the animal, carcass or herd at x, y? A dark way, and no bow it saw lately in reach."""
        return not self.bows_near(u, x, y) and self.dim_way(u, x, y) is not None

    def bot_walk(self, u, x, y, repath=2.0, entry=False):
        """A bot's walk at night: straight as built, or under half blood in the dark only. False: no such way, it waits."""
        if not self.dim(u):
            self._goto(u, x, y, layer="o", repath=repath)
            return True
        link = self._dim_link(u, x, y, entry)
        if link is None:
            self.leave_light(u)
            return False
        to, a = link
        k, key, region = self.nav.cell_of(u.x, u.y), self._dim_key, self.paths.region
        at = region(k, key) if k >= 0 and self.paths.ok(k, key) else None
        if math.hypot(x - u.x, y - u.y) <= math.hypot(x - to[0], y - to[1]) + NEAR_M:
            self._goto(u, x, y, layer="o", repath=1.0)  # the last steps
        elif at is not None and at == region(self.nav.cell_of(*to), key):
            self._goto(u, *to, layer=key, repath=1.0)
        else:  # it stands in a pool, on its rim or in a pocket: out first (the first leg may end in the same pocket)
            self._goto(u, *self.nav.center(a), layer=key if at is not None and at == region(a, key) else "o", repath=1.0)
        return not (self.beside_person() and self.no_path(u))

    def no_path(self, u):
        """The walk it was just sent on has no path (`_goto` would leave it standing where it is)."""
        return u.dest is not None and u.preq is None and not u.path and math.hypot(u.dest[0] - u.x, u.dest[1] - u.y) > 1.0

    def leave_light(self, u):
        """Out of the pools it knows, to the nearest ground DIM_CLEAR past them; there already it stands still. True while
        it goes."""
        if self.lights_on():
            k = self._dim_cell(u.x, u.y, START_M)
            k = k if k >= 0 else self._dim_cell(u.x, u.y, 2 * START_M)
            if k >= 0 and k != self.nav.cell_of(u.x, u.y):
                self._goto(u, *self.nav.center(k), layer="o", repath=1.0)
                return True
        self._halt(u)
        return False

    def lit_again(self, u):
        """Called when the light drove it out: True once that happened LIT_TIMES within LIT_S. Then it goes to and fro at a
        light its way leads through; once or twice, it gets past."""
        at = u.lit_at = [t for t in getattr(u, "lit_at", ()) if self.t - t < LIT_S] + [self.t]
        return len(at) >= LIT_TIMES

    # --- before the lamps go on
    def lamp_near(self, x, y):
        """Within the reach + LAMP_M of a lamp its side remembers, burning or not."""
        return any(math.hypot(lx - x, ly - y) <= r + LAMP_M
                   for lx, ly, r, *_ in self._side_static(self.VAMPIRES_SIDE)[1]["lights"])

    def lamp_leave(self, u):
        """The end of the day (LAMP_EARLY_S before dusk to nightfall), awake: away from every lamp it knows, to shade over no
        more sun than `hop_m`; there it stays until night. False: nothing to do, the day goes on as built."""
        from .fang_vampire import SLEEPING
        f = self._f()
        if self.phase == "day" and self.left > LAMP_EARLY_S * f or self.phase not in ("day", "dusk") or \
                u.state == SLEEPING or self.in_own_nest(u, known=True):
            return False
        if not self.lamp_near(u.x, u.y):
            if u.lamp_day != self.day:
                return False
            self._halt(u)  # it left one: the way home may lead past it again
            return True
        if self.t < u.lamp_next or getattr(self, "_hide_tick", -1) == self.tick_no:
            return False
        self._hide_tick, u.lamp_next = self.tick_no, self.t + LAMP_EVERY * f
        lamps = [(lx, ly, (r + LAMP_M) ** 2) for lx, ly, r, *_ in self._side_static(self.VAMPIRES_SIDE)[1]["lights"]]
        nav, burnt = self.nav, self._burnt_cells(u)
        suns = [self._sunny(b, burnt) for b in self._window(2) if self.shade.dyn.ready(b)]

        def score(k):
            x, y = nav.center(k)
            if any((x - lx) ** 2 + (y - ly) ** 2 <= r2 for lx, ly, r2 in lamps) or any(sun(k) for sun in suns):
                return None
            return 0.0
        found = self.hop_search(u, score, stop=True, hop=self.hop_m(u), burnt=burnt, total=True)
        if not found or self.sun_on_way(u, found[1]) > self.hop_m(u):
            return False
        self._drop_fight(u)
        u.lamp_day, u.retreat = self.day, [nav.center(c) for c in found[1][1:]]
        return True
