"""Of Fire and Fang step 6a: moving shade for young vampires (cto SH5) and the per-character reveals (cto CL2), as the
`SunRules` mixin on `fang.Game`. Numbers: docs/arcade/of-fire-and-fang.md N13.

Young vampires (levels 1-2; owner Q6: "the game won't even let them path to the daylight"):
  - their paths use only cells shaded for the next window W = 3 buckets (12.5 s at Normal, x the speed factor): a path
    layer of its own in fang_path, keyed by the window's buckets and the shade version (I2)
  - a step (WASD or a path step) from shade into a sunlit point (the exact `shaded()`) is refused at the shade edge,
    like a wall (slides along it as along a wall)
  - `shade_ends_in` (own vampire only, HUD status slot) counts down from 12.5 s when the sun will reach its spot: the
    exact query sampled ahead along the sun's path (0.5 s steps x the speed factor, then bisected to 0.06 s)
  - at shade_ends_in <= RETREAT_S a bot's vampire walks to the nearest cell shaded for the whole window, along cells
    shaded now (a bounded search inside the I2 expansion budget). A person's never does: they get the warning and keep
    their keys, in the shade and in the sun (owner's hard rule 2026-12-25: nothing steers for a person)
  - GRACE_S of no sun damage after it finds itself in sun (a shading building destroyed, or a sun fleck through a gap
    between crowns shorter than the look-ahead step): covers a 9 m retreat
  - sun damage itself lands in step 6: here every vampire's burnable sun seconds add up in `u.burn` (young ones only
    past the grace), so step 6 applies its formula to that and a test can show 0 for a young vampire under moving shade

Reveals (owner 2026-12-17: "touching distance should reveal it, attacking too. but only for the character involved"):
  - a human within TOUCH_R (1.5 m, centre to centre) of a vampire sees it while there + TOUCH_REVEAL_S (3 s)
  - a vampire's attack or feed tick on a character reveals it to that character for HIT_REVEAL_S (5 s), each hit
    (`on_vampire_hit`, called by step 6's combat and feeding)
  - per observer character only: never in the side's shared sight, never to a teammate or the player's other units;
    a hero's reveal shows in its own player's view only"""
import math

from . import fang_maps, fang_sun

W_BUCKETS = 3  # N13: the young vampire's shade window
RETREAT_S = 2.0  # a bot's retreat starts at shade_ends_in <= this (before the sun arrives)
GRACE_S = 2.0  # no sun damage this long after sudden shade loss
YOUNG = 2  # levels 1-2 follow SH5
SAMPLE_S = 0.5  # shade_ends_in look-ahead step (x speed factor), bisected 3 times. Sun through a gap between two
# crowns for less than this can slip between samples: the grace (counted from entering the sun, reset in shade) covers it
TOUCH_R = 1.5
TOUCH_REVEAL_S = 3.0
HIT_REVEAL_S = 5.0
REVEAL_RANGE = 40.0  # a revealed vampire is seen this far (the day range): a survivor sees which way it went
RETREAT_EXPANSIONS = 3000  # the retreat search's bound (cto I2 budget)
RECHECK_S = 0.25  # a moving young vampire's look-ahead is recomputed at most this often
RETREAT_FAR_M = 13.0  # step 5 review (game-designer): a survival retreat walks at most this far for longer shade
RETREAT_STUCK_S = 1.5  # step 5: a retreat that gains nothing on its waypoint this long ends (x f)
LOOKS_A_TICK = 2  # step 5: ... and at most this many of them in one tick (the rest wait a tick: no p99 spike)


class SunRules:
    def _sun_init(self):
        self.reveals: dict = {}  # observer uid -> {vampire uid: reveal ends at t}
        self.private: dict = {}  # observer uid -> vampire uids it sees by a reveal only (this sight pass)
        self._live = None
        self.shade_ms = 0.0  # shade work in the last tick (rays + layer slices), ms: the T1 counter (SH4 <= 1 ms Pi)

    # --- buckets and the window
    def bucket_len(self) -> float:
        return fang_maps.DAY_S * fang_maps.time_factor(self.speed) / fang_sun.BUCKETS

    def bucket_at(self, t: float):
        """The day bucket at match time t, or None at night (all shade)."""
        u = fang_sun.day_progress(t, self.speed)
        return None if u is None else fang_sun.bucket_of(u)

    def window_buckets(self, t=None):
        """The day buckets the window [t, t + W bucket lengths] touches (night parts add none)."""
        t = self.t if t is None else t
        bl = self.bucket_len()
        out = []
        for j in range(W_BUCKETS + 1):
            b = self.bucket_at(t + j * bl if j < W_BUCKETS else t + W_BUCKETS * bl - 1e-6)
            if b is not None and b not in out:
                out.append(b)
        return out

    def window_shaded(self, k, t=None) -> bool:
        return all(self.shade.cell_shaded(b, k) for b in self.window_buckets(t))

    def window_mask(self, t=None, burnt=()) -> bytes:
        """1 = nav cell shaded for the whole window (the young vampire's path layer), without the `burnt` cells it knows of."""
        n = self.nav.w * self.nav.h
        acc = (1 << (8 * n)) - 1
        for b in self.window_buckets(t):
            acc &= int.from_bytes(self.shade.layer(b), "big")
        out = bytearray(acc.to_bytes(n, "big"))
        for k in burnt:
            out[k] = 0
        return bytes(out)

    def _advance_layers(self):
        """Keep the current bucket and the window's coming ones live in the dynamic layer; slice the next one. RV2:
        live far enough for the vampire bots' day-hide window too (fang_botday.HIDE_SLICES), so their checks never
        build a bucket in a play tick (one new bucket enters per bucket length, time-sliced, as before)."""
        from .fang_botday import HIDE_SLICES
        bl = self.bucket_len()
        live = []
        for j in range(max(W_BUCKETS + 2, HIDE_SLICES + 1)):
            b = self.bucket_at(self.t + j * bl)
            if b is not None and b not in live:
                live.append(b)
        key = tuple(live)
        if key != self._live:
            self._live = key
            self.shade.dyn.advance(live)
        self.shade.dyn.step()

    # --- young vampires (SH5)
    def young(self, u) -> bool:
        return u.kind == self.VAMPIRE and u.level <= YOUNG

    def _sun_up(self, t=None) -> bool:
        return fang_sun.day_progress(self.t if t is None else t, self.speed) is not None

    def shaded_at(self, x, y, t) -> bool:
        """The exact shade at x, y at match time t (night = shade; a burnt nest's is gone, as in `shade_depth`)."""
        az, el = fang_sun.sun_at(t, self.speed)
        return el <= 0 or not (self.burnt and self.burnt_at(x, y, t)) and self.shade.in_shade(x, y, (az, el))

    def shade_ends_in(self, u):
        """Seconds until the sun reaches the young vampire's spot within the window (0 = in sun now), or None."""
        if self.in_burnt(u):
            u.sunmemo = None  # (nor after dusk, for one that never moved)
            return 0.0  # the fire took its shade, wherever the sun stands: what it looked ahead before doesn't count
        f = fang_maps.time_factor(self.speed)
        horizon, step = W_BUCKETS * self.bucket_len(), SAMPLE_S * f
        m = u.sunmemo
        moved = m is None or abs(m[0] - u.x) >= 0.05 or abs(m[1] - u.y) >= 0.05 or m[2] != self.shade.version
        if moved and m is not None and m[2] == self.shade.version and \
                (self.t - m[5] < RECHECK_S or not self._look_slot()):
            end = m[4]  # moving: keep the last look-ahead a moment (cost), it is re-taken within RECHECK_S
            return None if end is None else max(0.0, end - self.t)
        if moved:
            if not self.shaded_at(u.x, u.y, self.t):
                u.sunmemo = (u.x, u.y, self.shade.version, self.t, self.t, self.t)
                return 0.0
            m = u.sunmemo = (u.x, u.y, self.shade.version, self.t, None, self.t)
        x, y, ver, checked, end, t0 = m
        if end is None:
            ts = checked
            while ts < self.t + horizon:
                nxt = ts + step
                if not self.shaded_at(x, y, nxt):
                    lo, hi = ts, nxt
                    for _ in range(3):
                        mid = (lo + hi) / 2
                        lo, hi = (mid, hi) if self.shaded_at(x, y, mid) else (lo, mid)
                    end = hi
                    break
                ts = nxt
            u.sunmemo = (x, y, ver, ts if end is None else checked, end, t0)
        if end is None:
            return None
        return max(0.0, end - self.t) if end - self.t <= horizon else None

    def _look_slot(self) -> bool:
        """Step 5 (shade work p99 on the denser map): at most LOOKS_A_TICK moving vampires re-take their look-ahead in
        one tick; the rest keep theirs a tick longer (their sun test, `sunlit`, is the sight pass's, never delayed)."""
        if getattr(self, "_looks", (None,))[0] != self.tick_no:
            self._looks = (self.tick_no, 0)
        if self._looks[1] >= LOOKS_A_TICK:
            return False
        self._looks = (self.tick_no, self._looks[1] + 1)
        return True

    def young_layer(self, u):
        """The young vampires' path layer now (SH5): its key carries the window's buckets, the shade version and the burnt nests
        u knows of, so a cached path never outlives the shade it was planned on. One for all who know the same fires."""
        key = ("y", tuple(self.window_buckets()), self.shade.version, tuple(sorted(self.known_fires(u))))
        if key not in self.paths.masks:
            self.paths.add_mask(key, self.window_mask(burnt=self._burnt_cells(u)), beside=3)
        return key

    def young_path(self, u, x, y):
        """A path request for a young vampire to x, y on cells shaded for the whole window (fang_path, time-sliced)."""
        s, g = self.nav.cell_of(u.x, u.y), self.nav.cell_of(x, y)
        return self.paths.request(s, g, self.young_layer(u)) if s >= 0 and g >= 0 else None

    def step_ok(self, u, nx, ny) -> bool:
        """SH5: a young vampire in shade never steps into the sun by day (refused like a wall)."""
        if not self.young(u) or not self._sun_up() or not u.in_shade:
            return True
        if self.shaded_at(nx, ny, self.t):
            return True
        self.learn_fires(u, nx, ny)  # kept out by a fire, it knows of it
        return False

    def _retreat_target(self, u):
        """Cells from the vampire's to the nearest cell shaded for the whole window, over walkable cells shaded now
        (bounded search); falls back to any walkable cells when shade alone does not reach one. None if nothing.
        Never into a burnt nest it knows of; on the way out of one its cells count as walkable shade."""
        nav, burnt = self.nav, self._burnt_cells(u)
        start = nav.cell_of(u.x, u.y)
        if start < 0:
            return None
        b_now = self.bucket_at(self.t)
        win = self.window_buckets()
        # step 5: first a cell that stays shaded a bucket past the window, within RETREAT_FAR_M (a hop that buys one
        # window only lands on the moving edge again); then the window's, as before
        ext = [b for b in dict.fromkeys(win + self.window_buckets(self.t + self.bucket_len())) if self.shade.dyn.ready(b)]
        far = RETREAT_FAR_M / nav.cell
        for strict, win in ((True, ext), (True, win), (False, win)):
            prev = {start: None}
            frontier = [start]
            n, level = 0, 0
            while frontier and n < RETREAT_EXPANSIONS:
                if win is ext and level > far:
                    break  # the longer-lasting shade is too far: the window's nearest instead
                level += 1
                nxt = []
                for k in frontier:
                    n += 1
                    if k != start and all(self.shade.cell_shaded(b, k) for b in win) and k not in burnt:
                        path = []
                        while k is not None:
                            path.append(k)
                            k = prev[k]
                        return path[::-1]
                    j, i = divmod(k, nav.w)
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                        ni, nj = i + dx, j + dy
                        if not (0 <= ni < nav.w and 0 <= nj < nav.h):
                            continue
                        nk = nj * nav.w + ni
                        if nk in prev or not nav.walk[nk] or nav.vgate[nk]:
                            continue
                        if dx and dy and not (nav.walk[j * nav.w + ni] and nav.walk[nj * nav.w + i]):
                            continue
                        if strict and b_now is not None and not self.shade.cell_shaded(b_now, nk):
                            continue
                        prev[nk] = k
                        nxt.append(nk)
                frontier = nxt
        return None

    def _steer_retreat(self, u):
        """Walk a bot's retreat path until it stands in window shade (never a person's vampire)."""
        while u.retreat and math.hypot(u.retreat[0][0] - u.x, u.retreat[0][1] - u.y) < 0.3:
            u.retreat.pop(0)
        if not u.retreat:
            u.retreat = None
            u.mx = u.my = 0.0
            return
        wx, wy = u.retreat[0]
        d = math.hypot(wx - u.x, wy - u.y)
        # step 5: no progress on the waypoint for RETREAT_STUCK_S (a wall or post the small map put on the way): the
        # retreat ends, so the bot thinks again
        prog = getattr(u, "rprog", None)
        if prog is None or prog[0] != (wx, wy) or d < prog[1] - 0.2:
            u.rprog = ((wx, wy), d, self.t)
        elif self.t - prog[2] >= RETREAT_STUCK_S * fang_maps.time_factor(self.speed):
            u.retreat, u.rprog = None, None
            u.mx = u.my = 0.0
            return
        u.mx, u.my = (wx - u.x) / d, (wy - u.y) / d

    def _sun_units(self, dt):
        """Per tick, after the sight pass: young vampires' look-ahead, retreat and grace; every vampire's burnable sun
        seconds (step 6 turns them into damage); touch reveals."""
        day = self._sun_up()
        soon = day or self._sun_up(self.t + W_BUCKETS * self.bucket_len())
        for u in self.units.values():
            if not u.alive or u.kind != self.VAMPIRE:
                continue
            self.learn_fires(u, u.x, u.y)
            in_sun = self.sunlit(u)
            # the HUD warning for every vampire (live 7: an L3 burned with none): the same centre-point test as the burn
            u.shade_end = self.shade_ends_in(u) if soon else None
            if self.young(u):
                if in_sun:
                    if u.sun_since is None:
                        u.sun_since = self.t
                    if self.t - u.sun_since > GRACE_S - 1e-9:
                        u.burn += dt
                else:
                    u.sun_since = None
                # owner's hard rule 2026-12-25: only a bot's vampire is walked to shade; a person has the keys throughout
                if u.pid in self.bots and u.retreat is None and u.shade_end is not None and u.shade_end <= RETREAT_S:
                    cells = self._retreat_target(u)
                    if cells:
                        u.retreat = [self.nav.center(c) for c in cells[1:]]
            elif in_sun:
                u.burn += dt

    def sunlit(self, u) -> bool:
        """THE sun test for a vampire, one rule everywhere (burn, HUD Sun row, warning, bots): its centre point (no body
        radius), by day, outside shade and roofed covers (a burnt nest has none). u.in_shade is that point's exact depth from the
        sight pass, so whoever burns is also lit."""
        return self._sun_up() and not u.in_shade

    # --- reveals (CL2)
    def reveal(self, observer, vampire, secs):
        """Only `observer` (one character) sees `vampire` for `secs` from now."""
        r = self.reveals.setdefault(observer.uid, {})
        r[vampire.uid] = max(r.get(vampire.uid, -math.inf), self.t + secs)

    def on_vampire_hit(self, vampire, target):
        """A vampire's attack or feed tick on a character (step 6 calls this): the target sees it for 5 s."""
        if target.side == self.HUMANS_SIDE:
            self.reveal(target, vampire, HIT_REVEAL_S)

    def _touch_reveals(self):
        for v in self.units.values():
            if not v.alive or v.kind != self.VAMPIRE:
                continue
            for h in self.near(v.x, v.y, TOUCH_R):
                if h.alive and h.side == self.HUMANS_SIDE and (h.x - v.x) ** 2 + (h.y - v.y) ** 2 <= TOUCH_R ** 2:
                    self.reveal(h, v, TOUCH_REVEAL_S)
        for o in [o for o, r in self.reveals.items() if all(t <= self.t for t in r.values())]:
            del self.reveals[o]

    def revealed(self, observer, vampire) -> bool:
        return self.reveals.get(observer.uid, {}).get(vampire.uid, -math.inf) > self.t
