"""Of Fire and Fang step 38, tuning round 1: a vampire bot under half blood keeps out of the light, and no bot stands by a
lamp when dusk lights it ("Numbers (LS)" item 6 c in docs/arcade/of-fire-and-fang.md).

- Under DIM_BLOOD every walk of a bot at night goes by `dim_route`: legs DIM_CLEAR past the edge of every pool its side
  remembers, straight or round the village on a ring of fixed points (worked out once per memory of the lights). An
  animal or carcass counts only with such a way and no bow it saw lately in reach. No way: it waits where it is dark.
- From LAMP_EARLY_S before dusk an awake bot leaves the reach + LAMP_M of any lamp its side remembers, burning or not.
Its side's memory and its own sightings, nothing else."""
import math

from . import fang_maps

DIM_BLOOD = 0.5
DIM_CLEAR = 2.0  # m past a pool's edge
RING_N = 24  # points of the ring round the lit village
DIM_S = 1.0  # x f: a way (or that there is none) is looked for once a second
BAD_S, BAD_M = 20.0, 5.0  # x f and m: a walk that led into the light all the same (round a rock) isn't tried again there
LAMP_M = 5.0  # m past a lamp's reach
LAMP_EARLY_S = 30.0  # x f before dusk
LAMP_EVERY = 1.0  # x f between two searches for shade


class BotDim:
    """Mixin on fang.Game (needs BotVisit, BotDay, VampireCore)."""

    def _dim_init(self):
        self._dim_ring = (None, None, None)  # (the pools it is for, points, whether the leg from each to the next is clear)

    def dim(self, u):
        """A bot's vampire that is at night to feed, not to be seen."""
        return u.pid in self.bots and u.kind == self.VAMPIRE and self.night() and u.max and u.hp < DIM_BLOOD * u.max

    def _clear_leg(self, ax, ay, bx, by, entry=False):
        """The straight way from a to b stays DIM_CLEAR out of every pool it knows; from inside that margin it only leads
        away, and into it only to an `entry` (its stand just outside a pool)."""
        for lx, ly, r in self.known_pools():
            need = r + DIM_CLEAR
            d = fang_maps._seg_dist(lx, ly, ax, ay, bx, by) if (ax, ay) != (bx, by) else math.hypot(lx - ax, ly - ay)
            if d >= need:
                continue
            end = math.hypot(lx - bx, ly - by)
            if end < (r if entry else need) or d < min(math.hypot(lx - ax, ly - ay), end) - 0.1:
                return False
        return True

    def _ring(self):
        pools = self.known_pools()
        if self._dim_ring[0] is not pools:
            from .fang_vampire import HOME_OUT_M
            (vx, vy), r = (self.m["village"]["x"], self.m["village"]["y"]), self.known_lit_r() + HOME_OUT_M
            x0, y0, x1, y1 = self.m["play"]
            pts = [self._walkable(min(max(vx + r * math.cos(a), x0 + 2), x1 - 2), min(max(vy + r * math.sin(a), y0 + 2), y1 - 2))
                   for a in (2 * math.pi * k / RING_N for k in range(RING_N))]
            self._dim_ring = pools, pts, [self._clear_leg(*p, *pts[(k + 1) % RING_N]) for k, p in enumerate(pts)]
        return self._dim_ring[1:]

    def dim_route(self, u, x, y, entry=False):
        """The points of a way to x, y in the dark it knows, DIM_CLEAR out of every pool; None when there is none."""
        if not self.lights_on() or self._clear_leg(u.x, u.y, x, y, entry):
            return [(x, y)]
        pts, ok = self._ring()
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]

        def near(px, py):
            k = round(math.atan2(py - vy, px - vx) / (2 * math.pi) * RING_N)
            return [(k + s) % RING_N for s in (0, 1, -1)]
        i = next((k for k in near(u.x, u.y) if self._clear_leg(u.x, u.y, *pts[k])), None)
        j = next((k for k in near(x, y) if self._clear_leg(*pts[k], x, y, entry)), None) if i is not None else None
        if j is None:
            return None
        best = None
        for step in (1, -1):
            way, k = [pts[i]], i
            while k != j and ok[k if step == 1 else k - 1]:
                k = (k + step) % RING_N
                way.append(pts[k])
            if k == j and (best is None or len(way) < len(best)):
                best = way
        if best is None:
            return None
        while len(best) > 1 and self._clear_leg(u.x, u.y, *best[1]):
            best.pop(0)  # it is past the first point already: never back to it
        return [*best, (x, y)]

    def dim_way(self, u, x, y, entry=False):
        """`dim_route`, kept for DIM_S while u walks it or asks about the same place again."""
        kept = u.dim_ways
        bad = u.dim_bad
        if bad is not None and self.t < bad[2] and math.hypot(bad[0] - x, bad[1] - y) <= BAD_M:
            return None
        key = (round(x), round(y), entry)
        got = kept.get(key)
        if got is None or self.t >= got[0] or got[1] is not self.known_pools():
            if len(kept) > 12:
                for k in [k for k, g in kept.items() if self.t >= g[0]]:
                    del kept[k]
            got = kept[key] = (self.t + DIM_S * self._f(), self.known_pools(), self.dim_route(u, x, y, entry))
        return got[2]

    def dim_food(self, u, x, y):
        """May a wounded bot go for the animal, carcass or herd at x, y? A dark way, and no bow it saw lately in reach."""
        return not self.bows_near(u, x, y) and self.dim_way(u, x, y) is not None

    def bot_walk(self, u, x, y, repath=2.0):
        """A bot's walk at night: straight as built, or under half blood in the dark only. False: it waits."""
        if not self.dim(u):
            self._goto(u, x, y, layer="o", repath=repath)
            return True
        key, pools = (round(x), round(y)), self.known_pools()
        walk = u.dim_walk
        if walk is None or walk[0] != key or walk[1] is not pools or self.t - walk[3] > DIM_S * self._f():
            way = self.dim_way(u, x, y)
            if way is None:
                u.dim_walk = None
                self.leave_light(u)
                return False
            walk = u.dim_walk = [key, pools, list(way), self.t]
        walk[3], way = self.t, walk[2]  # the way it is on, to its end: worked out again only for another place or light
        while len(way) > 1 and math.hypot(way[0][0] - u.x, way[0][1] - u.y) <= 2.0:
            way.pop(0)
        self._goto(u, *(way[0] if len(way) > 1 else (x, y)), layer="o", repath=1.0)
        return True

    def dim_wrong(self, u):
        """It stands in the light on such a walk: what blocks the straight way bent its path. Not there again for BAD_S."""
        if u.dim_walk is not None:
            (x, y), u.dim_walk = u.dim_walk[2][-1], None
            u.dim_bad = (x, y, self.t + BAD_S * self._f())
            if u.goal is not None and math.hypot(u.goal[0] - x, u.goal[1] - y) <= BAD_M:
                u.goal = None

    def leave_light(self, u):
        """Out of the pools it knows by the shortest open way, DIM_CLEAR past their edge; in the dark already it stands
        still. True while it goes."""
        from .fang_visit import RAYS, STAND_M
        if self.lights_on() and any(math.hypot(lx - u.x, ly - u.y) < r + STAND_M for lx, ly, r in self.known_pools()):
            for d, c, s in self.dark_rays(u.x, u.y, RAYS, 30.0):
                if self._open_line(u.x, u.y, c, s, min(1.0, d), d + DIM_CLEAR):
                    self._goto(u, u.x + (d + DIM_CLEAR) * c, u.y + (d + DIM_CLEAR) * s, layer="o", repath=1.0)
                    return True
        self._halt(u)
        return False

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
                u.state == SLEEPING or self.in_own_nest(u) and not self.burnt_at(*u.nest[:2]):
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
        nav, burnt = self.nav, self._burnt_cells()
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
