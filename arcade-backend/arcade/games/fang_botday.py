"""Of Fire and Fang step 9 (game-designer review round 1, N12 "Vampire bot day hide near humans"): vampire bots by day.

- Day moves are planned on the SH5 shade window layer (cells shaded for the next W buckets) only: with no way in shade
  it waits where it is (a plain-layer fallback walked it through the sun and burned it in the all-bot 1v1).
- Caught in the sun (a burnt nest, moving shade): the bot runs to the nearest cell shaded for the window that is not a
  burnt nest (fang_sunrules._retreat_target), and stays out of its burnt nest until dusk.
- L3+ with blood >= 50%, by day (not at dusk): it may wait in a safe hide near humans it knows of, never within
  VILLAGE_CLEAR of the village's enclosure. A hide cell is safe when it stays shaded
  for the next HIDE_SLICES buckets, is >= HIDE_CLEAR from every human it sees and from every cell it saw a human walk in
  the last TRAIL_S, and the way from its nest (a hide is picked only there) crosses no sun (HIDE_HOP 0) for the
  hide's whole window: the cells in every window bucket, then the exact shade every WAY_STEP m along the line its centre
  walks (nest, out, the hide, home) at each bucket start of the window, one time a tick after the pick (N12 round 3:
  one sun step is a sighting). While it hides, the way back must hold ROUTE_SLICES buckets ahead, else it goes home
  along it at once. Stranded by moved shade, it crosses at most SAFE_HOP of sun on its whole way home, and no more
  than half its blood pays for, else it waits in shade. From the hide it strikes only a worker in shade within reach,
  and only under the N12 threat cap. If the
  humans may know its nest area (it left a kill unhidden, or its nest was raided or burnt) it is back home by
  dusk - HOME_EARLY_S.
- Struck by day (step 38, `day_answer`): it strikes back if it wins, else runs to shade, else strikes back anyway.
Perception: humans it sees now (its K1 store's live set) and where it last saw them (its K1 entries), never more."""
import math
from collections import deque

from . import fang_maps, fang_sun, fang_village
from .fang_shade import COVER_R, DOOR_LIP

HIDE_LEVEL = 3
HIDE_BLOOD = 0.5
HIDE_SLICES = 6  # buckets (25 s at Normal)
HIDE_CLEAR = 3.0  # m from humans it sees and from their recent trail (1.5 m touch + one 2 m cell)
TRAIL_S = 60.0  # x f
SAFE_HOP = 13.0  # the L3 safe sun hop (N13, SH10): the most sun it crosses to get home when the shade moved, all in all
HOP_BLOOD = 0.5  # ... and the share of its blood that may cost (at L3 the full hop costs 24: 49 blood or more)
HIDE_HOP = 0.0  # the most sun on a hide's way there and back. N12 round 3: none. A sun step costs ~2 blood, but any
#                 human within 40 m sees it and a sighting <= 8 m from a nest spot names the nest (seed 1 6v6: both
#                 Hollow vampires stormed on day 1 after one 0.44 s step); a hide is optional, so only a free one
WAY_STEP = 0.5  # m between two exact shade samples along a hide's way (N12 round 3)
HIDE_STRIKE_DAY = 4  # beside a person no strike from a day hide before this day
DAY_PREY_TWO = 4  # vampire seats from which the coven takes two workers a day from its hides, not one
HIDE_NEAR = fang_maps.RADII["vampire_day_see"]  # a hide is "near" a human it knows of: within its day sight from shade
HIDE_EXPANSIONS = 1500  # the hide search's bound (cto I2 budget; one search a tick in the whole match)
HIDE_EVERY = 5.0  # s between two searches of one bot (x f)
HOME_EARLY_S = 30.0  # x f
ROUTE_SLICES = 3  # buckets ahead the way home must hold while it hides (else it leaves now)
HIDE_FROM_NEST = 3.0  # m: a hide search starts at the nest (so the hide's way back to it is the way it came)
VILLAGE_CLEAR = 8.0  # m past the enclosure radius: no hide this close to the village
STRIKE_REACH = 4.0  # a worker this close, standing in shade, may be struck from the hide (step 38: whoever struck it too)
DAY_WIN = 1.5  # step 38: struck by day it strikes back with this many times the blood that fight costs
RUN_EVERY = 1.0  # s (x f) between searches for shade to run to that found none


class BotDay:
    """Mixin on fang.Game (step 9 round 1)."""

    def burnt_at(self, x, y, t=None, fires=None) -> bool:
        """THE answer to where a burnt nest's shade is gone and for how long (N9): its spot's cover and its doorway, until dusk.
        `fires`: only these of them (`known_fires`: what a vampire bot may choose by)."""
        t = self.t if t is None else t
        for (sx, sy), until in (self.burnt if fires is None else fires).items():
            if until > t and (math.hypot(x - sx, y - sy) <= COVER_R or
                                   (abs(x - sx) <= 2.1 and sy - DOOR_LIP <= y <= sy)):
                return True
        return False

    def _burnt_cells(self, u) -> set:
        """RV2: the nav cells burnt_at covers now by the fires u knows of, once per search (a few dozen cells per nest)."""
        nav = self.nav
        out = set()
        fires = self.known_fires(u)
        for sx, sy in fires:
            r = max(COVER_R, 2.1, DOOR_LIP) + nav.cell
            for j in range(int((sy - r - nav.y0) // nav.cell), int((sy + r - nav.y0) // nav.cell) + 1):
                for i in range(int((sx - r - nav.x0) // nav.cell), int((sx + r - nav.x0) // nav.cell) + 1):
                    if 0 <= i < nav.w and 0 <= j < nav.h:
                        k = j * nav.w + i
                        if self.burnt_at(*nav.center(k), fires=fires):
                            out.add(k)
        return out

    def _open_cells(self) -> bytes:
        """1 = a cell the hide / home searches may step on (walkable, not a gate, not on the map's border), padded with
        w zeros at the end so k + w and k - w (negative: reads the end) need no bounds checks. Whole-grid integer ops
        in C, ~0.1 ms, every search (never stale after a build)."""
        nav = self.nav
        n = nav.w * nav.h
        if getattr(self, "_open_n", None) != (nav.w, nav.h):
            inner = bytearray(b"\x01") * n
            inner[:nav.w] = inner[n - nav.w:] = bytes(nav.w)
            inner[0::nav.w] = inner[nav.w - 1::nav.w] = bytes(nav.h)
            self._open_inner = int.from_bytes(inner, "big")
            self._open_n = (nav.w, nav.h)
        walk = int.from_bytes(nav.walk, "big")
        gate = int.from_bytes(nav.vgate, "big")
        ok = (walk & ~gate & self._open_inner).to_bytes(n, "big")
        return ok + bytes(nav.w)

    def _sunny(self, b, burnt=frozenset()):
        """RV2: an O(1) test 'nav cell k is in sun in bucket b, or burnt' (the bucket's arrays read once)."""
        if b is None or not 0 <= b < fang_sun.BUCKETS:
            return burnt.__contains__  # night: only a burnt nest counts as sun
        st, dy = self.shade.static.get(b), self.shade.dyn.get(b)
        return lambda k: not (st[k] or dy[k] > 0) or k in burnt

    def bot_exposed(self, u) -> bool:
        """What the vampire knows of its own exposure: a kill of its own still lies unhidden (evidence), or its nest
        was raided or burnt (it was there)."""
        if self.nest_burnt(u, known=True):
            return True
        if getattr(u, "raided", -1) == self.day:
            return True
        return any(e.get("v") == u.uid for e in self.evidence)

    def _trail_note(self, u, humans):
        f = self._f()
        if u.trail is None:
            u.trail = {}
        for h in humans:
            k = self.nav.cell_of(h.x, h.y)
            if k >= 0:
                u.trail[k] = self.t
        for k in [k for k, t in u.trail.items() if self.t - t > TRAIL_S * f]:
            del u.trail[k]

    def vampire_bot_day(self, u, humans, blood):
        """A vampire bot's think by day (and at dawn / dusk while the sun is up)."""
        self._trail_note(u, humans)
        if self.sunlit(u):
            u.hide = None
            if u.retreat is None:
                cells = self._retreat_target(u)
                if cells:
                    u.retreat = [self.nav.center(c) for c in cells[1:]] or None
            return
        if u.retreat is None and u.target is None and u.act is None and self.lamp_leave(u):
            return  # step 38 round 1: it doesn't stand by a lamp when dusk lights it
        if u.target is not None:
            tg = self.units.get(u.target) if isinstance(u.target, int) else None
            if tg is not None and tg.alive and self.shaded(tg.x, tg.y):
                return  # a strike from the hide (the threat was checked when it engaged; break-off rules still apply)
            u.target, u.prey = None, None
        u.prey, u.flee = None, None
        if self.bot_day_feed(u, blood):
            return
        if self.bot_day_hide(u, humans, blood):
            return
        if self.nest_burnt(u, known=True):
            self._halt(u)  # its nest burns until dusk: it stays in the shade it reached
            return
        nx, ny = u.nest[:2] if u.nest else u.home[:2]
        if math.hypot(nx - u.x, ny - u.y) <= 1.0:
            self._halt(u)
            return
        if u.retreat is not None:
            return  # on its way (a hop route home)
        if self.t >= u.hide_t and getattr(self, "_hide_tick", -1) != self.tick_no:
            u.hide_t = self.t + HIDE_EVERY * self._f()
            self._hide_tick = self.tick_no  # one bounded search a tick in the whole match
            cells = self.hop_home(u, nx, ny)
            if cells and self.sun_on_way(u, cells) <= self.hop_m(u):
                u.retreat = [self.nav.center(c) for c in cells[1:]] or None
                return
        # shade only: no way in shade = it waits in its shade (a plain-layer path walked it through the sun to its death)
        self._goto(u, nx, ny, layer=self.young_layer(u), repath=2.0)

    def _shaded_way(self, u, x1, y1) -> bool:
        """The straight way from u to x1, y1 crosses no sun now, as far as it knows (the exact shade every WAY_STEP m): a 0-sun way."""
        x0, y0 = u.x, u.y
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) / WAY_STEP))
        return all(self.shaded_known(u, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(n + 1))

    def bot_day_feed(self, u, blood) -> bool:
        """First 10 minutes item 1: the night's animal rule by day (below 60% blood, then on to 80%, a herd it sees >= 2 of,
        never its last one), only on a 0-sun way: a fresh carcass in reach it feeds on (start_feed checks the shade),
        else the nearest carcass or animal it sees standing in shade with a shaded straight way to it (it walks there
        and strikes). Its own eyes only (bot_live, K1)."""
        from .fang_vampire import ANIMAL_BLOOD, MELEE_R
        hunger = max(ANIMAL_BLOOD, self.recover_hunger(u))  # VB1 item 6: from under 60% on to 80%
        if blood >= hunger or self.phase == "night":
            return False
        b = self._body_in_reach(u, kinds="animal")
        if b is not None and not b.drained and self.start_feed(u, b):
            return True
        seen = self.bot_live(u)
        best = None
        for uid in seen:
            x = self.units.get(uid)
            if x is None or x.kind not in (self.STAG, self.HIND) or x.hidden:
                continue
            fresh = not x.alive and self.is_body(x, "animal") and not x.drained
            if not fresh and not (x.alive and self._bot_may_take_animal(x, blood, seen, hunger)):
                continue
            d = math.hypot(x.x - u.x, x.y - u.y)
            if best is not None and d >= best[0]:
                continue
            if self.light_level(x.x, x.y) >= self.T_DETECT or not self._shaded_way(u, x.x, x.y):
                continue
            best = (d, x)
        if best is None:
            return False
        d, x = best
        u.hide = u.hide_route = u.hide_plan = None  # off after it: the hide's way back no longer starts where it is
        if x.alive and d <= MELEE_R:
            self.engage(u, x.uid)
            self._halt(u)
        else:
            self._goto(u, x.x, x.y, layer=self.young_layer(u), repath=2.0)
        return True

    def bot_day_hide(self, u, humans, blood) -> bool:
        f = self._f()
        if u.level < HIDE_LEVEL or blood < HIDE_BLOOD or self.phase != "day" or not u.nest:  # dusk: home / shade
            u.hide = u.hide_plan = None
            return False
        if self.day_prey_full():  # the coven had its worker today: home, and no new hide before tomorrow
            if u.hide is not None:
                u.retreat = None
            u.hide = u.hide_plan = None
            return False
        nx, ny = u.nest[:2]  # step 5: every hider (was: only an exposed one) is home by dusk - 30 s; the small
        walk = 1.3 * math.hypot(nx - u.x, ny - u.y) / self.speed_of(u)  # map's hides lie by the village lights
        if self.left <= walk + HOME_EARLY_S * f:
            if u.hide is not None:
                u.retreat = None  # off the hide's route: home from here
            u.hide = u.hide_plan = None
            return False
        if u.hide is not None:
            route = u.hide_route
            if route and not self.route_ok(route, self._window(ROUTE_SLICES), burnt=self._burnt_cells(u)):
                u.hide = None  # the way home is about to break: home now, along it, while it still holds
                u.retreat = [self.nav.center(c) for c in reversed(route)][1:] or None
                return False
            if self._hide_safe(u, u.hide, humans, slices=2):
                hx, hy = self.nav.center(u.hide)
                if math.hypot(hx - u.x, hy - u.y) <= 1.0 and u.retreat is None:
                    self._halt(u)
                    self._hide_strike(u, humans)
                return True
            u.hide = None
        if math.hypot(u.nest[0] - u.x, u.nest[1] - u.y) > HIDE_FROM_NEST:
            u.hide_plan = None
            return False  # a hide is picked from the nest only (its way back), never hide to hide further out
        if getattr(self, "_hide_tick", -1) == self.tick_no:
            return False  # one search or way check a tick in the whole match (cto I2 / T1)
        plan = getattr(u, "hide_plan", None)
        if plan is not None:  # N12 round 3: the exact check of a picked hide's way, one window time a tick
            self._hide_tick = self.tick_no
            cell, path, times = plan
            if not self.way_shaded(u, path, times[:1]):
                u.hide_plan = None
                return False  # a sliver of sun on the line it would walk: no hide (another search in HIDE_EVERY)
            if times[1:]:
                u.hide_plan = (cell, path, times[1:])
                return False
            u.hide_plan = None
            if not self.route_ok(path, self._window(HIDE_SLICES), burnt=self._burnt_cells(u)) or not self._hide_safe(u, cell, humans):
                return False  # the shade or the humans moved while it checked
            u.hide = cell
            u.hide_route = path
            u.retreat = [self.nav.center(c) for c in path[1:]] or None
            return True
        if self.t < u.hide_t:
            return False
        u.hide_t = self.t + HIDE_EVERY * f
        known = self._known_humans(u)
        if not known or min(math.hypot(x - u.x, y - u.y) for x, y in known) > HIDE_NEAR + 45.0:
            return False  # nobody it knows of within the search's reach
        self._hide_tick = self.tick_no
        pick = self.pick_hide(u, humans, known)
        if pick is None:
            return False
        cell, path = pick
        if not self.route_ok(path, self._window(HIDE_SLICES), burnt=self._burnt_cells(u)):
            return False  # its way back would not hold for the hide's window
        there = 1.3 * len(path) * self.nav.cell / self.speed_of(u)  # step 5: out and back home by dusk - 30 s
        if self.left <= 2 * there + HOME_EARLY_S * f:
            return False
        bl = self.bucket_len()  # the exact check follows, one window time a tick (cto T1: <= 4 ms Pi a think slot)
        u.hide_plan = (cell, path, [self.t + j * bl for j in range(HIDE_SLICES + 1)])
        return False

    def _known_humans(self, u):
        k = self.knowledge(u.pid)
        kinds = (self.HERO, self.VILLAGER, self.SOLDIER)
        out = []
        for key, e in k.seen.items():
            x = self.units.get(key)
            if e.get("kind") in kinds and (x is None or x.alive):
                out.append((e["x"], e["y"]))
        return out

    def _window(self, slices):
        bl = self.bucket_len()
        return [b for b in (self.bucket_at(self.t + j * bl) for j in range(slices)) if b is not None]

    def _blocked(self, u, humans):
        """RV2: the cells no hide may use, marked once per search: < HIDE_CLEAR from a human it sees, < HIDE_CLEAR
        + half a cell from a cell it saw a human walk in the last TRAIL_S, or a burnt nest's."""
        nav = self.nav
        c = nav.cell
        out = set()

        def mark(x, y, r, centre_of=None):
            n = int(math.ceil(r / c)) + 1
            r2 = r * r
            i0, j0 = int((x - nav.x0) // c), int((y - nav.y0) // c)
            for dj in range(-n, n + 1):
                j = j0 + dj
                if not 0 <= j < nav.h:
                    continue
                dy = dj * c if centre_of is not None else nav.y0 + (j + 0.5) * c - y
                for di in range(-n, n + 1):
                    i = i0 + di
                    if not 0 <= i < nav.w:
                        continue
                    dx = di * c if centre_of is not None else nav.x0 + (i + 0.5) * c - x  # trail: cell to cell
                    if dx * dx + dy * dy < r2:
                        out.add(j * nav.w + i)

        for h in humans:
            mark(h.x, h.y, HIDE_CLEAR)
        for tk in (u.trail or {}):
            x, y = nav.center(tk)
            mark(x, y, HIDE_CLEAR + c / 2, centre_of=tk)
        return out | self._burnt_cells(u)

    def _hide_safe(self, u, k, humans, slices=HIDE_SLICES, window=None, blocked=None, suns=None):
        """Shaded for the window's buckets, not burnt, away from the village walls, HIDE_CLEAR from humans it sees
        and their trail. `blocked` / `suns`: the search's precomputed cells and per-bucket tests (RV2)."""
        nav = self.nav
        if k in (self._blocked(u, humans) if blocked is None else blocked):
            return False
        x, y = nav.center(k)
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        if math.hypot(x - vx, y - vy) <= self.enclosure_r() + VILLAGE_CLEAR:
            return False  # never at the walls: the towers' and the soldiers' ground (all-bot 1v1: shot at dusk)
        if suns is None:
            buckets = self._window(slices) if window is None else window
            return all(self.shade.cell_shaded(b, k) for b in buckets)
        return not any(sun(k) for sun in suns)

    def pick_hide(self, u, humans, known):
        """The safe hide nearest a human it knows of (>= HIDE_CLEAR, <= HIDE_NEAR from it), reached from where it is
        without a sun run longer than HIDE_HOP; (cell, path cells) or None."""
        window = list(dict.fromkeys(self._window(HIDE_SLICES)))
        b0 = self.bucket_at(self.t)
        if any(not self.shade.dyn.ready(b) for b in window + ([b0] if b0 is not None else [])):
            for b in window:  # RV2b: a missing bucket fills time-sliced; the search waits for it (a few ticks)
                self.shade.dyn.want(b)
            return None
        burnt = self._burnt_cells(u)
        suns = [self._sunny(b, burnt) for b in window]
        blocked = self._blocked(u, humans)

        nav = self.nav
        w, c, x0, y0 = nav.w, nav.cell, nav.x0 + nav.cell / 2, nav.y0 + nav.cell / 2
        bound = [HIDE_NEAR * HIDE_NEAR]  # the best hide so far (squared): a farther cell can't win (same pick)
        lo2 = HIDE_CLEAR * HIDE_CLEAR
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        wall2 = (self.enclosure_r() + VILLAGE_CLEAR) ** 2  # the checks of _hide_safe, inlined (RV2b: per-cell cost)

        def score(k):
            if k in blocked:
                return None
            j, i = divmod(k, w)
            x, y = x0 + i * c, y0 + j * c
            d2 = math.inf
            for hx, hy in known:
                dd = (hx - x) * (hx - x) + (hy - y) * (hy - y)
                if dd < d2:
                    d2 = dd
            if not lo2 <= d2 <= bound[0] or (d2 == bound[0] and bound[1:]):
                return None
            if (x - vx) * (x - vx) + (y - vy) * (y - vy) <= wall2:
                return None  # as _hide_safe: never at the village walls
            for sun in suns:
                if sun(k):
                    return None
            bound[:] = [d2, True]
            return d2
        return self.hop_search(u, score, hop=HIDE_HOP, burnt=burnt)

    def route_ok(self, cells, buckets, hop=None, burnt=frozenset()) -> bool:
        """No sun run longer than `hop` (HIDE_HOP) along these cells in any of these buckets (`burnt` cells count as sun)."""
        nav = self.nav
        hop = HIDE_HOP if hop is None else hop
        for b in dict.fromkeys(buckets):
            sunny = self._sunny(b, burnt)
            run = 0.0
            for k in cells:
                if sunny(k):
                    run += nav.cell
                    if run > hop:
                        return False
                else:
                    run = 0.0
        return True

    def way_shaded(self, u, path, times) -> bool:
        """N12 round 3: every point the vampire's centre passes on a hide's way, nest -> where it is -> the path's cell
        centres (the hide's the last) and back the same line, is in exact shade (shaded_at) every WAY_STEP m, at each
        of these match times. Only at hide planning, one time a tick (~0.6 ms Mac for an 11-cell way, ~1 ms for 50 m:
        the bot think slot's <= 4 ms Pi, cto T1 / RV2c)."""
        nav, fires = self.nav, self.known_fires(u)
        pts = ([(float(u.nest[0]), float(u.nest[1]))] if u.nest else []) + [(u.x, u.y)] + \
            [nav.center(k) for k in path[1:]]
        samples = []
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            n = max(1, int(math.ceil(math.hypot(bx - ax, by - ay) / WAY_STEP)))
            samples += [(ax + (bx - ax) * i / n, ay + (by - ay) * i / n) for i in range(n)]
        samples.append(pts[-1])
        for t in times:
            az, el = fang_sun.sun_at(t, self.speed)
            if el <= 0:
                continue  # night: all shade
            sun = (az, el)
            for x, y in samples:
                if not self.shade.in_shade(x, y, sun) or fires and self.burnt_at(x, y, t, fires):
                    return False
        return True

    def hop_home(self, u, nx, ny):
        """Cells home to its nest with no more sun on the whole way than it can take (`hop_m`; shade moved off the way it
        came); or None."""
        goal = self.nav.cell_of(*self._walkable(nx, ny))
        found = self.hop_search(u, lambda k: 0.0 if k == goal else None, stop=True, hop=self.hop_m(u), total=True)
        return found[1] if found else None

    def hop_m(self, u) -> float:
        """The metres of sun u may cross now: SAFE_HOP, or less when that would cost over HOP_BLOOD of its blood (the
        burn already on it counts)."""
        from .fang_vampire import SUN_DOUBLE_S, SUN_K
        f = self._f()
        was = 2 ** (u.sun_t / (SUN_DOUBLE_S * f))  # sun_damage, solved for the seconds
        more = HOP_BLOOD * max(0.0, u.hp) * max(1, u.level) * math.log(2) / (SUN_K * SUN_DOUBLE_S)
        return min(SAFE_HOP, SUN_DOUBLE_S * f * math.log2(1.0 + more / was) * self.speed_of(u))

    def sun_on_way(self, u, cells) -> float:
        """The metres of sun along these cells at the time u gets to each: the shade moves on while it walks."""
        nav, burnt, suns, out = self.nav, self._burnt_cells(u), {}, 0.0
        for n, k in enumerate(cells[1:], 1):
            b = self.bucket_at(self.t + n * nav.cell / self.speed_of(u))
            if b not in suns:
                suns[b] = self._sunny(b, burnt)
            out += nav.cell if suns[b](k) else 0.0
        return out

    def hop_search(self, u, score, stop=False, hop=SAFE_HOP, burnt=None, total=False):
        """Bounded breadth-first search from the vampire's cell over (cell, sun run so far) states, each visited once (a
        tree: the path back never loops), never with a sun run longer than `hop` (`total`: nor all its runs together); a cell is a goal when it ends in
        shade and `score` gives a number (lowest wins; `stop`: the first goal). (cell, path cells) or None.
        RV2: a state is one int (cell << bits | sun cells run), the bucket's arrays are read once (O(1) a cell)."""
        nav = self.nav
        start = nav.cell_of(u.x, u.y)
        if start < 0:
            return None
        b0 = self.bucket_at(self.t)
        day = b0 is not None and 0 <= b0 < fang_sun.BUCKETS  # night: no sun runs at all
        sh_s, sh_d = (self.shade.static.get(b0), self.shade.dyn.get(b0)) if day else (None, None)
        burnt = self._burnt_cells(u) if burnt is None else burnt
        w = nav.w
        ok = self._open_cells()
        top = int(hop // nav.cell + 1e-9)  # the longest sun run in cells
        bits = max(1, top.bit_length())
        mask = (1 << bits) - 1
        s0 = start << bits
        prev = {s0: None}
        low = bytearray(b"\xff") * len(ok)  # the shortest sun run a cell was reached with: a longer one is never better
        low[start] = 0
        q = deque([s0])
        push, pop = q.append, q.popleft
        best = None
        n = 0
        while q and n < HIDE_EXPANSIONS:
            st = pop()
            k, run = st >> bits, st & mask
            n += 1
            if k != start and (run == 0 or total and not (day and (not (sh_s[k] or sh_d[k]) or k in burnt))):
                sc = score(k)
                if sc is not None and (best is None or sc < best[0]):
                    best = (sc, st)
                    if stop:
                        break
            # `ok` is 0 on the map's border and past its end (and k - w < 0 reads the end): no bounds checks
            for nk in (k + 1, k - 1, k + w, k - w):
                if not ok[nk]:
                    continue
                if day and (not (sh_s[nk] or sh_d[nk]) or nk in burnt):
                    r = run + 1
                    if r > top:
                        continue
                else:
                    r = run if total else 0
                if low[nk] <= r:
                    continue
                low[nk] = r
                ns = (nk << bits) | r
                prev[ns] = st
                push(ns)
        if best is None:
            return None
        path, st = [], best[1]
        while st is not None:
            path.append(st >> bits)
            st = prev[st]
        return best[1] >> bits, path[::-1]

    def _hide_strike(self, u, humans):
        """From the hide: a worker it sees in shade within reach, under the N12 threat cap. Workers only (step 38): a hero
        or a soldier outlasts the two blows it stays for, so that fight can only be lost, and it shows the way home."""
        if self.beside_person() and self.day < HIDE_STRIKE_DAY:
            return
        if self.day_prey_full(held=True):
            return  # another one's strike is under way: its place isn't free
        best = None
        for h in humans:
            d = math.hypot(h.x - u.x, h.y - u.y)
            if h.kind != self.VILLAGER or d > STRIKE_REACH or not self.shaded(h.x, h.y):
                continue
            if not self.bot_affords(u, self.bot_threat(h, humans=humans, bot=u)):
                continue
            if best is None or d < best[0]:
                best = (d, h)
        if best is not None:
            self.engage(u, best[1].uid)
            u.hide_prey = best[1].uid

    def day_prey_full(self, held=False) -> bool:
        """VB4, "After the last count" a: beside a person the coven's bots take one worker a day from their day hides, two
        from DAY_PREY_TWO vampires up. `held`: the strikes under way hold their place."""
        if not self.beside_person():
            return False
        n = self.day_prey.get(self.day, 0)
        if held:
            n += sum(1 for o in self.units.values() if o.kind == self.VAMPIRE and o.alive and o.pid in self.bots and
                     o.hide_prey is not None and o.target == o.hide_prey)
        return n >= (2 if self.vseats >= DAY_PREY_TWO else 1)

    def day_prey_death(self, dead, killer):
        """A death: was it the worker a bot struck from its day hide?"""
        if killer is not None and killer.kind == self.VAMPIRE and killer.hide_prey == dead.uid and killer.pid in self.bots:
            killer.hide_prey = None
            if not self.night():
                self.day_prey[self.day] = self.day_prey.get(self.day, 0) + 1

    # --- struck by day, a bot acts (step 38, "Numbers (LS)" item 6)
    def struck_on_way(self, u) -> bool:
        """A bot's vampire struck by day since its last answer, at its think: it leaves the way it is on and answers."""
        return bool(u.struck) and u.pid in self.bots and not self.night() and self.thinks(u) and \
            max(u.struck.values()) > u.answer_t

    def day_answer(self, u, humans) -> bool:
        """A blow or an arrow in the last 10 s, by day, awake, not in its unburnt nest: the first that holds, asked again
        every think: strike back if it wins that fight, run to shade, strike back anyway. False: the day goes on as built."""
        from .fang_vampire import FLEE_CLEAR, HIT_FORGET_S, SLEEPING
        if not u.struck:
            return False
        for uid in [k for k, t in u.struck.items() if self.t - t > HIT_FORGET_S * self._f()]:
            del u.struck[uid]
        if not u.struck or u.state == SLEEPING or self.in_own_nest(u, known=True):
            return False
        hit = max(u.struck.values())
        u.answer_t = self.t
        foes = sorted((math.hypot(h.x - u.x, h.y - u.y), h.uid, h) for h in humans if h.uid in u.struck)
        foe = next((h for d, _, h in foes if d <= STRIKE_REACH and not self.reach_blocked(u, h)), None)
        if foe is not None and self.shaded(u.x, u.y) and self.shaded(foe.x, foe.y) and \
                self.wins_by_day(u, foe, humans):
            return self._strike_back(u, foe)
        near = any(math.hypot(h.x - u.x, h.y - u.y) < FLEE_CLEAR for h in humans)
        if u.run_t >= hit and not near:
            return False  # it ran since that blow and nobody it sees followed: there it waits as built
        if self.t >= u.run_next:
            if getattr(self, "_hide_tick", -1) == self.tick_no:
                return False  # one bounded search a tick in the whole match: at its next think
            self._hide_tick = self.tick_no
            cells = self._run_to_shade(u, humans)
            if cells:
                self._drop_fight(u)
                u.run_t, u.retreat = self.t, [self.nav.center(c) for c in cells[1:]]
                return True
            u.run_next = self.t + RUN_EVERY * self._f()
        if foe is not None:
            return self._strike_back(u, foe)
        if self.sunlit(u):
            return False  # as built: out of the sun
        self._drop_fight(u)
        self._halt(u)
        return True

    def wins_by_day(self, u, foe, humans) -> bool:
        """Its blood is DAY_WIN x what every armed person it sees round it does to it until foe is dead (his health as its
        own view shows it)."""
        from .fang_vampire import THREAT_R
        known = self._mem(u).seen
        threat = sum(self._dps_of(h, known) for h in humans if (h is foe or h.kind in (self.SOLDIER, self.HERO)) and
                     math.hypot(h.x - u.x, h.y - u.y) <= THREAT_R)
        guard = fang_village.WEAPONS[foe.w or "bow"]["guard"] if foe.kind == self.SOLDIER else 1.0
        left = round(100 * foe.hp / foe.max) / 100 * foe.max
        blows = max(1, math.ceil(left / (self.blow_dmg(u, foe) * guard) - 1e-9))
        return u.hp >= DAY_WIN * threat * blows * self.strike_every(u)

    def _strike_back(self, u, foe) -> bool:
        if u.act is not None:
            self.cancel_act(u)
        u.hide = u.hide_plan = u.retreat = u.prey = u.flee = None
        u.engage_blood = u.hp / u.max if u.max else 0.0
        if u.target != foe.uid:
            self.engage(u, foe.uid)
            self._halt(u)
        return True

    def _drop_fight(self, u):
        from .fang_vampire import ATTACKING
        if u.act is not None:
            self.cancel_act(u)
        u.target = u.prey = u.hide = u.hide_plan = u.flee = None
        if u.state == ATTACKING:
            u.state = 0

    def _run_to_shade(self, u, humans):
        """Cells to the nearest shade FLEE_CLEAR from every human it sees (nobody seen: from where it was struck), shaded
        for two slices, not a burnt nest, over no more sun than `hop_m`; or None."""
        from .fang_vampire import FLEE_CLEAR
        away = [(h.x, h.y) for h in humans] or [(u.x, u.y)]
        nav, burnt = self.nav, self._burnt_cells(u)
        suns = [self._sunny(b, burnt) for b in self._window(2) if self.shade.dyn.ready(b)]

        def score(k):
            x, y = nav.center(k)
            if any((x - ax) ** 2 + (y - ay) ** 2 < FLEE_CLEAR ** 2 for ax, ay in away) or any(sun(k) for sun in suns):
                return None
            return 0.0
        found = self.hop_search(u, score, stop=True, hop=self.hop_m(u), burnt=burnt, total=True)
        return found[1] if found and self.sun_on_way(u, found[1]) <= self.hop_m(u) else None
