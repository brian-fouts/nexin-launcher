"""Of Fire and Fang step 9 (game-designer review round 1, N12 "Vampire bot day hide near humans"): vampire bots by day.

- Day moves are planned on the SH5 shade window layer (cells shaded for the next W buckets) only: with no way in shade
  it waits where it is (a plain-layer fallback walked it through the sun and burned it in the all-bot 1v1).
- Caught in the sun (a burnt nest, moving shade): the bot runs to the nearest cell shaded for the window that is not a
  burnt nest (fang_sunrules._retreat_target), and stays out of its burnt nest until dusk.
- L3+ with blood >= 50%, by day (not at dusk): it may wait in a safe hide near humans it knows of, never within
  VILLAGE_CLEAR of the village's enclosure. A hide cell is safe when it stays shaded
  for the next HIDE_SLICES buckets, is >= HIDE_CLEAR from every human it sees and from every cell it saw a human walk in
  the last TRAIL_S, and the way from its nest (a hide is picked only there) crosses at most HIDE_HOP of sun in one go
  for the hide's whole window. While it hides, the way back must hold ROUTE_SLICES buckets ahead, else it goes home
  along it at once. Stranded by moved shade, it crosses at most SAFE_HOP of sun to get home, else waits in shade. From
  there it strikes only a human in shade within reach, and only under the N12 threat cap and prey rules. If the
  humans may know its nest area (it left a kill unhidden, or its nest was raided or burnt) it is back home by
  dusk - HOME_EARLY_S.
Perception: humans it sees now (its K1 store's live set) and where it last saw them (its K1 entries), never more."""
import math
from collections import deque

HIDE_LEVEL = 3
HIDE_BLOOD = 0.5
HIDE_SLICES = 6  # buckets (25 s at Normal)
HIDE_CLEAR = 3.0  # m from humans it sees and from their recent trail (1.5 m touch + one 2 m cell)
TRAIL_S = 60.0  # x f
SAFE_HOP = 13.0  # the L3 safe sun hop (N13, SH10): the most sun it crosses to get home when the shade moved
HIDE_HOP = 2.0  # the most sun on a hide's way there and back (one cell): measured, each 13 m hop cost ~5-8 blood and
#                 the all-bot 1v1 bot lost 30-60 blood a day hopping (sleeping costs ~5): a hide must be nearly free
HIDE_NEAR = 30.0  # a hide is "near" a human it knows of: within its day sight from shade
HIDE_EXPANSIONS = 1500  # the hide search's bound (cto I2 budget; one search a tick in the whole match)
HIDE_EVERY = 5.0  # s between two searches of one bot (x f)
HOME_EARLY_S = 30.0  # x f
ROUTE_SLICES = 3  # buckets ahead the way home must hold while it hides (else it leaves now)
HIDE_FROM_NEST = 3.0  # m: a hide search starts at the nest (so the hide's way back to it is the way it came)
VILLAGE_CLEAR = 8.0  # m past the enclosure radius: no hide this close to the village
STRIKE_REACH = 4.0  # a human this close, standing in shade, may be struck from the hide


class BotDay:
    """Mixin on fang.Game (step 9 round 1)."""

    def burnt_at(self, x, y) -> bool:
        from .fang_shade import COVER_R, DOOR_LIP
        for (sx, sy), until in self.burnt.items():
            if until > self.t and (math.hypot(x - sx, y - sy) <= COVER_R or
                                   (abs(x - sx) <= 2.1 and sy - DOOR_LIP <= y <= sy)):
                return True
        return False

    def bot_exposed(self, u) -> bool:
        """What the vampire knows of its own exposure: a kill of its own still lies unhidden (evidence), or its nest
        was raided or burnt (it was there)."""
        if u.nest and self.burnt_at(*u.nest[:2]):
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
                cells = self._retreat_target(u, avoid=self.burnt_at)
                if cells:
                    u.retreat = [self.nav.center(c) for c in cells[1:]] or None
            return
        if u.target is not None:
            tg = self.units.get(u.target) if isinstance(u.target, int) else None
            if tg is not None and tg.alive and self.shaded(tg.x, tg.y):
                return  # a strike from the hide (the threat was checked when it engaged; break-off rules still apply)
            u.target, u.prey = None, None
        u.prey, u.flee = None, None
        if self.bot_day_hide(u, humans, blood):
            return
        if u.nest and self.burnt_at(*u.nest[:2]):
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
            if cells:
                u.retreat = [self.nav.center(c) for c in cells[1:]] or None
                return
        # shade only: no way in shade = it waits in its shade (a plain-layer path walked it through the sun to its death)
        self._goto(u, nx, ny, layer=self.young_layer(), repath=2.0)

    def bot_day_hide(self, u, humans, blood) -> bool:
        f = self._f()
        if u.level < HIDE_LEVEL or blood < HIDE_BLOOD or self.phase != "day" or not u.nest:  # dusk: home / shade
            u.hide = None
            return False
        if self.bot_exposed(u):
            nx, ny = u.nest[:2]
            walk = 1.3 * math.hypot(nx - u.x, ny - u.y) / self.speed_of(u)
            if self.phase != "day" or self.left <= walk + HOME_EARLY_S * f:
                u.hide = None
                return False  # home by dusk - 30 s
        if u.hide is not None:
            route = u.hide_route
            if route and not self.route_ok(route, self._window(ROUTE_SLICES)):
                u.hide = None  # the way home is about to break: home now, along it, while it still holds
                u.retreat = [self.nav.center(c) for c in reversed(route)][1:] or None
                return False
            if self._hide_safe(u, u.hide, humans, slices=2):
                hx, hy = self.nav.center(u.hide)
                if math.hypot(hx - u.x, hy - u.y) <= 1.0 and u.retreat is None:
                    self._halt(u)
                    self._hide_strike(u, humans, blood)
                return True
            u.hide = None
        if math.hypot(u.nest[0] - u.x, u.nest[1] - u.y) > HIDE_FROM_NEST:
            return False  # a hide is picked from the nest only (its way back), never hide to hide further out
        if self.t < u.hide_t or getattr(self, "_hide_tick", -1) == self.tick_no:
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
        if not self.route_ok(path, self._window(HIDE_SLICES)):
            return False  # its way back would not hold for the hide's window
        u.hide = cell
        u.hide_route = path
        u.retreat = [self.nav.center(c) for c in path[1:]] or None
        return True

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

    def _hide_safe(self, u, k, humans, slices=HIDE_SLICES, window=None):
        nav = self.nav
        buckets = self._window(slices) if window is None else window
        if any(not self.shade.cell_shaded(b, k) for b in buckets):
            return False
        x, y = nav.center(k)
        if self.burnt_at(x, y):
            return False
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        if math.hypot(x - vx, y - vy) <= self.enclosure_r() + VILLAGE_CLEAR:
            return False  # never at the walls: the towers' and the soldiers' ground (all-bot 1v1: shot at dusk)
        if any(math.hypot(h.x - x, h.y - y) < HIDE_CLEAR for h in humans):
            return False
        reach = int(math.ceil(HIDE_CLEAR / nav.cell))
        j0, i0 = divmod(k, nav.w)
        for dj in range(-reach, reach + 1):
            for di in range(-reach, reach + 1):
                kk = (j0 + dj) * nav.w + i0 + di
                if kk in (u.trail or {}) and math.hypot(di * nav.cell, dj * nav.cell) < HIDE_CLEAR + nav.cell / 2:
                    return False
        return True

    def pick_hide(self, u, humans, known):
        """The safe hide nearest a human it knows of (>= HIDE_CLEAR, <= HIDE_NEAR from it), reached from where it is
        without a sun run longer than HIDE_HOP; (cell, path cells) or None."""
        window = self._window(HIDE_SLICES)

        def score(k):
            x, y = self.nav.center(k)
            d = min(math.hypot(hx - x, hy - y) for hx, hy in known)
            return d if HIDE_CLEAR <= d <= HIDE_NEAR and self._hide_safe(u, k, humans, window=window) else None
        return self.hop_search(u, score, hop=HIDE_HOP)

    def route_ok(self, cells, buckets, hop=None) -> bool:
        """No sun run longer than `hop` (HIDE_HOP) along these cells in any of these buckets (a burnt nest counts as sun)."""
        nav = self.nav
        hop = HIDE_HOP if hop is None else hop
        for b in buckets:
            run = 0.0
            for k in cells:
                if not self.shade.cell_shaded(b, k) or self.burnt_at(*nav.center(k)):
                    run += nav.cell
                    if run > hop:
                        return False
                else:
                    run = 0.0
        return True

    def hop_home(self, u, nx, ny):
        """Cells home to its nest with no sun run longer than SAFE_HOP (shade moved off the way it came); or None."""
        goal = self.nav.cell_of(*self._walkable(nx, ny))
        found = self.hop_search(u, lambda k: 0.0 if k == goal else None, stop=True)
        return found[1] if found else None

    def hop_search(self, u, score, stop=False, hop=SAFE_HOP):
        """Bounded breadth-first search from the vampire's cell over (cell, sun run so far) states, each visited once (a
        tree: the path back never loops), never with a sun run longer than `hop`; a cell is a goal when it ends in
        shade and `score` gives a number (lowest wins; `stop`: the first goal). (cell, path cells) or None."""
        nav = self.nav
        start = nav.cell_of(u.x, u.y)
        if start < 0:
            return None
        b0 = self.bucket_at(self.t)
        s0 = (start, 0.0)
        prev = {s0: None}
        low = {start: 0.0}  # the shortest sun run a cell was reached with: a longer one is never better
        q = deque([s0])
        best = None
        n = 0
        while q and n < HIDE_EXPANSIONS:
            st = q.popleft()
            k, run = st
            n += 1
            if run == 0.0 and k != start:
                sc = score(k)
                if sc is not None and (best is None or sc < best[0]):
                    best = (sc, st)
                    if stop:
                        break
            j, i = divmod(k, nav.w)
            for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ni, nj = i + di, j + dj
                if not (0 <= ni < nav.w and 0 <= nj < nav.h):
                    continue
                nk = nj * nav.w + ni
                if not nav.walk[nk] or nav.gate[nk]:
                    continue
                sun = b0 is not None and (not self.shade.cell_shaded(b0, nk) or self.burnt_at(*nav.center(nk)))
                r = run + nav.cell if sun else 0.0
                if r > hop or low.get(nk, hop + 1.0) <= r:
                    continue
                ns = (nk, r)
                low[nk] = r
                prev[ns] = st
                q.append(ns)
        if best is None:
            return None
        path, st = [], best[1]
        while st is not None:
            path.append(st[0])
            st = prev[st]
        return best[1][0], path[::-1]

    def _hide_strike(self, u, humans, blood):
        """From the hide: a human it sees in shade within reach, under the N12 threat cap and prey rules."""
        from .fang_vampire import BIG_PREY_BLOOD, THREAT_R
        best = None
        for h in humans:
            d = math.hypot(h.x - u.x, h.y - u.y)
            if d > STRIKE_REACH or not self.shaded(h.x, h.y):
                continue
            others = [o for o in humans if o is not h and math.hypot(o.x - h.x, o.y - h.y) <= THREAT_R]
            if h.kind in (self.SOLDIER, self.HERO) and (others or blood < BIG_PREY_BLOOD):
                continue
            if not self.bot_affords(u, self.bot_threat(h, humans=humans)):
                continue
            if best is None or d < best[0]:
                best = (d, h)
        if best is not None:
            self.engage(u, best[1].uid)
