"""Of Fire and Fang, feedback 2026-12-19 step 10: villagers stay in the lit town at night (owner 642bf563).

The "Steps 10-11 brief: night" item 1 (docs/arcade/of-fire-and-fang.md), cto FN1 / FN2:
- Lit spots (FN1): village cells (within the village lit radius, enclosure r + 8 m) whose light from the burning
  torches and braziers is >= LIT_SPOT (0.55: a 1.3 m margin inside a torch pool's 0.4 edge). One list, recomputed only
  when a light is built, destroyed, paid or left unpaid (the lights' key changes), never per villager. The same pass
  floods the nav grid from those cells once (multi-source Dijkstra), so a villager's walk home is one lookup.
- Who: every villager with no order given since the recall window opened (FN2: `ordered_t`, a per-villager
  timestamp): default jobs, orders from the day, soldiers holding outside the light. Followers stay with their hero; a
  bowman on a tower stays on it; a soldier holding a lit spot stays there.
- When: each leaves at nightfall - clamp(1.2 x walk_s + 5, 20, 45) s (x f), walk_s its walk to the light (laden if it
  carries: it delivers the load first, never drops it). Checked on its own think tick, so the re-routes are spread
  over ticks and go through the shared PathQueue budget.
- Where: workers take brazier spots first, then the brightest, nearest first; soldiers spread one per lit pool
  (round-robin), bows on the outer side, facing out.
- A light goes out: whoever stands on a cell it no longer lights gets the next lit spot in the same recompute.
- Dawn: every recalled villager goes back to its saved job, re-validated (RO4).
Bot-run villages keep their own N12 huddle (fang_vampire `village_night`): Normal / Hard unchanged, Easy late.

The recall window opens LEAVE_MAX before nightfall (25 s before dusk start at Normal). An order given after it opens
counts as a night order: an order the player just gave is never undone by the recall a second later."""
import functools
import math

from . import fang_maps, fang_sun

LIT_SPOT = 0.55  # brief item 1 (FN1): a spot counts as lit at this light or more
SPOT_SLACK_M = 1.0  # a walker halts within 1 m of its spot (`_arrive`): the spot must be lit that far out too
LEAVE_K, LEAVE_PAD, LEAVE_MIN, LEAVE_MAX = 1.2, 5.0, 20.0, 45.0  # leave = nightfall - clamp(K walk_s + PAD, MIN, MAX)


def leave_lead_s(walk_s, f=1.0):
    """Seconds before nightfall a villager with a walk of `walk_s` (at the match speed) leaves its job."""
    return min(max(LEAVE_K * walk_s + LEAVE_PAD * f, LEAVE_MIN * f), LEAVE_MAX * f)


class LitSpots:
    __slots__ = ("key", "spots", "at", "field", "pools")

    def __init__(self, key):
        self.key = key
        self.spots = []  # (cell, x, y, light, pool index, brazier), the brazier spots first, then the brightest
        self.at = {}  # cell -> its spot
        self.field = None  # per nav cell: path metres to the nearest lit spot (inf = none)
        self.pools = []  # (index into Game.lights, x, y, brazier) of the burning lights


class DuskReturn:
    """Mixin for `fang.Game` (needs fang_village.Village and fang_vampire.VampireCore)."""

    def _night_init(self):
        self.dusk_jobs = {}  # uid -> the job it left for the light (restored at dawn)
        self._spot_of = {}  # uid -> the lit spot's cell it holds
        self._face = {}  # uid -> facing (deg) once there: soldiers face out
        self._lit_spots = None
        self.lit_recomputes = 0  # FN1 test: one recompute per light change
        self._dusk = None  # this tick: (window open t, nightfall t) while the recall is on, else None

    # ------------------------------------------------------------------------------------------- the clock
    def _night_times(self):
        """(recall window open, nightfall, dawn) of the current day / night cycle."""
        f = fang_maps.time_factor(self.speed)
        day, cyc = fang_maps.DAY_S * f, (fang_maps.DAY_S + fang_maps.NIGHT_S) * f
        n = int(self.t // cyc)
        fall = n * cyc + day
        return fall - LEAVE_MAX * f, fall, (n + 1) * cyc

    def _dusk_tick(self):
        """Once a tick, before the villagers think: is the recall on, and did a light change (one recompute)?"""
        self._dusk = None
        if not self.started or self.bot_village():
            return
        opens, fall, dawn = self._night_times()
        if not opens <= self.t < dawn:
            return
        self._dusk = (opens, fall)
        before = self._lit_spots
        lit = self.lit_spots()
        if before is not None and lit is not before and self._spot_of:
            self._respot()

    # ------------------------------------------------------------------------------------------- lit spots (FN1)
    def lit_spots(self):
        key = tuple(tuple(lt) for lt in self.lights)
        if self._lit_spots is not None and self._lit_spots.key == key:
            return self._lit_spots
        self.lit_recomputes += 1
        out = self._lit_spots = LitSpots(key)
        kind_of = {id(b.light): b.kind for b in self.buildings.values() if b.light is not None}
        out.pools = [(i, lt[0], lt[1], kind_of.get(id(lt)) == "brazier") for i, lt in enumerate(self.lights) if lt[3]]
        nav = self.nav
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        R = fang_maps.enclosure_r(self.s0) + fang_maps.LIT_PAD_M
        posts = {nav.cell_of(x, y) for x, y in self.posts.values()}
        # cto FN-T: pool-major, each pool over the cells it can reach only (a pool is 0 past its radius, so a spot
        # SPOT_SLACK_M in needs d <= r - slack); the same first-strictly-brightest pick as a cell-major scan
        best = {}  # cell -> [light, pool index, brazier]
        edge, c, w = fang_sun.POOL_EDGE, nav.cell, nav.w
        ox, oy = nav.x0 + c / 2, nav.y0 + c / 2  # cell (i, j) centre = (ox + i c, oy + j c)
        for i, lx, ly, b in out.pools:
            r = self.lights[i][2]
            reach = r - SPOT_SLACK_M
            if reach <= 0:
                continue
            x0, x1 = max(lx - reach, vx - R), min(lx + reach + 1e-9, vx + R)
            y0, y1 = max(ly - reach, vy - R), min(ly + reach + 1e-9, vy + R)
            i0, i1 = max(0, math.ceil((x0 - nav.x0) / c - 0.5)), min(w, math.ceil((x1 - nav.x0) / c - 0.5))
            j0, j1 = max(0, math.ceil((y0 - nav.y0) / c - 0.5)), min(nav.h, math.ceil((y1 - nav.y0) / c - 0.5))
            r2, k2 = reach * reach, edge / (r * r)
            for jj in range(j0, j1):
                dy = oy + jj * c - ly
                dy2 = dy * dy
                if dy2 > r2:
                    continue
                row = jj * w
                for ii in range(i0, i1):
                    dx = ox + ii * c - lx
                    q = dx * dx + dy2
                    if q > r2:
                        continue
                    t = math.sqrt(q) + SPOT_SLACK_M
                    v = 1.0 - k2 * t * t
                    k = row + ii
                    e = best.get(k)
                    if e is None:
                        best[k] = [v, i, b and v >= LIT_SPOT]
                    else:
                        if v > e[0]:
                            e[0], e[1] = v, i
                        e[2] = e[2] or (b and v >= LIT_SPOT)
        for k in sorted(best):
            v, bi, braz = best[k]
            if v < LIT_SPOT or not nav.walk[k] or nav.gate[k] or k in posts:
                continue
            x, y = nav.center(k)
            if math.hypot(x - vx, y - vy) > R:
                continue
            out.spots.append((k, x, y, v, bi, braz))
        out.spots.sort(key=lambda s: (not s[5], -round(s[3], 1), s[0]))
        out.at = {s[0]: s for s in out.spots}
        out.field = self._lit_field([s[0] for s in out.spots])
        return out

    def _lit_field(self, sources):
        """Path metres from every walkable nav cell to the nearest lit spot (8 moves, a diagonal needs both sides).
        cto FN-T: integer costs 10 / 14 per cell side / diagonal (Dial's buckets), metres = cost x cell / 10.
        The neighbour table is the grid's alone (built once per map size); walkability is read as it is now, so a
        placed or broken building costs nothing extra (cold = warm, CTO fix round 1)."""
        nav = self.nav
        w, h, walk = nav.w, nav.h, nav.walk
        n = w * h
        big = 1 << 30
        dist = [big] * n
        cand = _grid_nbrs(w, h)
        buckets = [[] for _ in range(14 * (w + h) + 15)]  # no walk is longer than every cell side and diagonal
        nb = len(buckets)
        for k in sources:
            if dist[k]:
                dist[k] = 0
                buckets[0].append(k)
        d = 0
        while d < nb:
            for k in buckets[d]:
                if dist[k] != d:
                    continue
                for nk, cost, s1, s2 in cand[k]:
                    nd = d + cost
                    if nd < dist[nk] and walk[nk] and (s1 < 0 or walk[s1] and walk[s2]):
                        dist[nk] = nd
                        if nd >= nb:
                            buckets.extend([] for _ in range(nd - nb + 1))
                            nb = len(buckets)
                        buckets[nd].append(nk)
            d += 1
        m = nav.cell / 10.0
        inf = math.inf
        return [inf if v == big else v * m for v in dist]

    def spot_light(self, x, y):
        """The light the burning pools give at x, y whatever the hour (the lit-spot test, FN1)."""
        return max((fang_sun.pool(math.hypot(lt[0] - x, lt[1] - y), lt[2]) for lt in self.lights if lt[3]), default=0.0)

    # ------------------------------------------------------------------------------------------- who and when
    def _dusk_candidate(self, u, opens):
        if u.leader is not None or u.errand or u.post is not None or u.uid in self._arming:
            return False
        job = u.job
        if u.mend:  # RP-R10: a repairer at a well-lit building stays at work; any other goes in, whenever it was ordered
            if job and job[0] == "repair":
                return not self.mend_lit(job[1])
        elif getattr(u, "ordered_t", -1e9) >= opens:
            return False  # FN2: ordered at night: obeyed all night
        if job and job[0] in ("follow", "arm", "upgrade"):
            return False
        if job and job[0] == "hold" and self.spot_light(job[1], job[2]) >= LIT_SPOT:
            return False  # a guard already in the light stays where it was put
        return True

    def walk_home_s(self, u):
        """Seconds u needs to reach the light from where it stands (laden / hungry speed), from the FN1 field."""
        lit = self.lit_spots()
        if not lit.spots:
            return None
        k = self.nav.cell_of(u.x, u.y)
        m = lit.field[k] if k >= 0 else math.inf
        if m == math.inf:  # standing on a blocked cell (a post, a rock edge): the straight line
            m = min(math.hypot(s[1] - u.x, s[2] - u.y) for s in lit.spots)
        from .fang_village import CARRY_MULT, HUNGRY_MULT  # (fang_village imports this module's mixin via fang)
        mult = (HUNGRY_MULT if getattr(u, "hungry", False) else 1.0) * (CARRY_MULT if u.carry else 1.0)  # as of now
        v = fang_maps.unit_speed(fang_maps.WALK_SPEED, self.speed) * mult
        return m / v

    def dusk_check(self, u):
        """u's think tick while the recall is on: time to leave for the light?"""
        if u.uid in self.dusk_jobs or not self._dusk_candidate(u, self._dusk[0]):
            return
        walk = self.walk_home_s(u)
        if walk is None:
            return  # no light burns: nowhere lit to go
        f = fang_maps.time_factor(self.speed)
        if self.t < self._dusk[1] - leave_lead_s(walk, f):
            return
        spot = self._pick_spot(u)
        if spot is None:
            return
        self.dusk_jobs[u.uid] = self._mend_base_job(u) if u.job and u.job[0] == "repair" else u.job
        self._send(u, spot)

    def _send(self, u, spot):
        k, x, y = spot[0], spot[1], spot[2]
        self._spot_of[u.uid] = k
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        if u.kind == self.SOLDIER:
            self._face[u.uid] = math.degrees(math.atan2(y - vy, x - vx))  # facing out
        u.job = ("hold", x, y)
        u.path, u.preq, u.dest = [], None, None

    def _pick_spot(self, u):
        lit = self.lit_spots()
        taken = set(self._spot_of.values())
        free = [s for s in lit.spots if s[0] not in taken]
        if not free:
            return None
        if u.kind != self.SOLDIER:
            return min(free, key=lambda s: (not s[5], -round(s[3], 1), math.hypot(s[1] - u.x, s[2] - u.y), s[0]))
        # soldiers: one per lit pool round-robin (the pool with the fewest soldiers first, braziers first)
        count = {}
        for uid, k in self._spot_of.items():
            v = self.units.get(uid)
            s = lit.at.get(k)
            if v is not None and v.kind == self.SOLDIER and s is not None:
                count[s[4]] = count.get(s[4], 0) + 1
        order = {p[0]: (not p[3], n) for n, p in enumerate(lit.pools)}
        pool = min({s[4] for s in free}, key=lambda i: (count.get(i, 0), order.get(i, (True, 999))))
        mine = [s for s in free if s[4] == pool]
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        out = -1 if (u.w or "bow") == "bow" else 1  # bows on the outer side, swords and pikes inside
        return min(mine, key=lambda s: (out * math.hypot(s[1] - vx, s[2] - vy), s[0]))

    def _respot(self):
        """A light went out (or a new one burns): whoever holds a cell that is no longer a lit spot moves to the next
        lit spot, in this same recompute (brief item 1)."""
        lit = self._lit_spots
        for uid in sorted(self._spot_of):
            if self._spot_of[uid] in lit.at:
                continue
            v = self.units.get(uid)
            del self._spot_of[uid]
            if v is None or not v.alive or v.uid not in self.dusk_jobs:
                continue
            spot = self._pick_spot(v)
            if spot is not None:
                self._send(v, spot)

    def night_hold_face(self, u):
        a = self._face.get(u.uid)
        if a is not None:
            u.a = a

    # ------------------------------------------------------------------------------------------- orders and dawn
    def night_ordered(self, v):
        """FN2: an order (or a hero taking it as a follower) wins over the recall; it keeps no saved job."""
        job = self.dusk_jobs.pop(v.uid, None)
        self._spot_of.pop(v.uid, None)
        self._face.pop(v.uid, None)
        return job

    def dusk_dawn(self):
        """Dawn start: every recalled villager still on its lit spot goes back to its saved job (re-validated)."""
        for uid, job in sorted(self.dusk_jobs.items()):
            v = self.units.get(uid)
            if v is None or not v.alive or not v.job or v.job[0] != "hold":
                continue
            v.job = job if job and job[0] != "hold" and self._job_ok(job) else \
                job if job and job[0] == "hold" else ("hold", v.x, v.y)
            v.path, v.preq, v.dest = [], None, None
        self.dusk_jobs, self._spot_of, self._face = {}, {}, {}


@functools.lru_cache(maxsize=4)
def _grid_nbrs(w, h):
    """Per cell of a w x h grid: its 8 neighbours as (cell, cost 10 / 14, side a, side b); the sides are the two
    cells a diagonal passes between (-1 for a straight step). Walkability is checked by the caller."""
    out = []
    for k in range(w * h):
        j, i = divmod(k, w)
        row = []
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            ni, nj = i + di, j + dj
            if not (0 <= ni < w and 0 <= nj < h):
                continue
            if di and dj:
                row.append((nj * w + ni, 14, j * w + ni, nj * w + i))
            else:
                row.append((nj * w + ni, 10, -1, -1))
        out.append(tuple(row))
    return tuple(out)
