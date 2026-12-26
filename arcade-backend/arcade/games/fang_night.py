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
- Behind a finished wall (`WallInside`): the lit spots inside it first, and the walk is measured to those, round by the
  gate. Whether it is closed goes by the buildings the humans remember, never by the real grid: a wall broken unseen
  still counts until somebody sees the gap.
Bot-run villages keep their own N12 huddle (fang_vampire `village_night`): Normal / Hard unchanged, Easy late.

The recall window opens LEAVE_MAX before nightfall (25 s before dusk start at Normal). An order given after it opens
counts as a night order: an order the player just gave is never undone by the recall a second later."""
import functools
import math
from types import SimpleNamespace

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


class WallInside:
    """The ground inside a closed wall, by the humans' memory."""
    __slots__ = ("cells", "walk", "gates", "lit", "spots", "beyond", "field")

    def __init__(self, cells, walk, gates):
        self.cells = cells  # the cells reached from the storehouse door
        self.walk = walk  # the walk grid as they remember it, its gates open
        self.gates = gates
        self.lit = None  # the LitSpots `spots`, `beyond` and `field` belong to
        self.spots = self.beyond = ()
        self.field = None  # path metres to the nearest of `spots`, worked out when first asked for


class DuskReturn:
    """Mixin for `fang.Game` (needs fang_village.Village and fang_vampire.VampireCore)."""

    def _night_init(self):
        self.dusk_jobs = {}  # uid -> the job it left for the light (restored at dawn)
        self._spot_of = {}  # uid -> the lit spot's cell it holds
        self._face = {}  # uid -> facing (deg) once there: soldiers face out
        self._lit_spots = None
        self.lit_recomputes = 0  # FN1 test: one recompute per light change
        self._inside = None  # `WallInside`, None: not closed
        self._inside_key = None  # (hknown_ver, the remembered solid buildings) it was worked out from
        self._inside_n = 0  # tests: how often
        self._field_tick = -1  # the tick of the last costly step: the next one waits for another tick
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
        # cto FN-T: pool-major, each pool over the cells it lights enough only (LIT_SPOT, SPOT_SLACK_M past the
        # cell's middle); the same first-strictly-brightest pick as a cell-major scan
        w, n = nav.w, nav.w * nav.h
        light, by, brazier = [0.0] * n, [-1] * n, bytearray(n)  # per cell: the most light (from LIT_SPOT up), whose, a brazier's
        edge, c = fang_sun.POOL_EDGE, nav.cell
        ox, oy = nav.x0 + c / 2, nav.y0 + c / 2  # cell (i, j) centre = (ox + i c, oy + j c)
        sqrt = math.sqrt
        far = sqrt((1.0 - LIT_SPOT) / edge)  # of a pool's radius: past it the pool gives less than LIT_SPOT
        for i, lx, ly, b in out.pools:
            r = self.lights[i][2]
            reach = min(r, r * far + 1e-6) - SPOT_SLACK_M
            if reach <= 0:
                continue
            x0, x1 = max(lx - reach, vx - R), min(lx + reach + 1e-9, vx + R)
            y0, y1 = max(ly - reach, vy - R), min(ly + reach + 1e-9, vy + R)
            i0, i1 = max(0, math.ceil((x0 - nav.x0) / c - 0.5)), min(w, math.ceil((x1 - nav.x0) / c - 0.5))
            j0, j1 = max(0, math.ceil((y0 - nav.y0) / c - 0.5)), min(nav.h, math.ceil((y1 - nav.y0) / c - 0.5))
            r2, k2 = reach * reach, edge / (r * r)
            cols = [(ii, dx * dx) for ii in range(i0, i1) for dx in (ox + ii * c - lx,)]
            for jj in range(j0, j1):
                dy = oy + jj * c - ly
                dy2 = dy * dy
                row = jj * w
                for ii, dx2 in cols:
                    q = dx2 + dy2
                    if q > r2:
                        continue
                    t = sqrt(q) + SPOT_SLACK_M
                    v = 1.0 - k2 * t * t
                    k = row + ii
                    if v > light[k]:
                        light[k], by[k] = v, i
                    if b and v >= LIT_SPOT:
                        brazier[k] = 1
        walk, gate = nav.walk, nav.gate
        found = []  # (sort key, spot): braziers first, then the brighter, then the cell number
        for k, v in enumerate(light):
            if v < LIT_SPOT or not walk[k] or gate[k] or k in posts:
                continue
            x, y = nav.x0 + (k % w + 0.5) * c, nav.y0 + (k // w + 0.5) * c  # nav.center
            if math.hypot(x - vx, y - vy) > R:
                continue
            found.append((not brazier[k], -round(v, 1), k, (k, x, y, v, by[k], brazier[k] == 1)))
        found.sort()  # no two cells are the same, so it never compares the spots
        out.spots = [f[3] for f in found]
        out.at = {s[0]: s for s in out.spots}
        out.field = self._lit_field([s[0] for s in out.spots])
        self._field_tick = self.tick_no
        return out

    # ------------------------------------------------------------------------------------------- behind the wall
    def wall_inside(self):
        """`WallInside` with its spots for the lights as they are, or None while the wall isn't closed. Closed: from the
        storehouse door, over ground that every finished building the humans remember shuts (gates too), nobody comes
        to the edge of the play area. Worked out again only when those buildings or the lights change."""
        if self._inside_key is None or self._inside_key[0] != self.hknown_ver:
            from .fang_village import KINDS, NAV_FREE
            solid = {(KINDS[r[1]], *r[2:6], r[9]) for r, _ in self.hrows.values() if r[7] >= 3 and KINDS[r[1]] not in NAV_FREE}
            if self._inside_key is None or self._inside_key[1] != solid:
                self._inside = self._flood_inside(solid)
            self._inside_key = (self.hknown_ver, solid)
        town = self._inside
        if town is not None:
            lit = self.lit_spots()
            if town.lit is not lit:
                town.lit, town.field = lit, None
                town.spots = [s for s in lit.spots if s[0] in town.cells]
                town.beyond = [s for s in lit.spots if s[0] not in town.cells and town.walk[s[0]] and s[0] not in town.gates]
        return town

    def _flood_inside(self, solid):
        self._inside_n += 1
        nav = self.nav
        w, h = nav.w, nav.h
        walk, gates, house = bytearray(nav.static_walk), set(), None
        for kind, x0, y0, x1, y1, f in sorted(solid):
            foot = nav._cells_in_rect(x0, y0, x1, y1)
            if kind == "gate":
                gates.update(foot)
            for k in foot:
                walk[k] = 0
            if kind == "storehouse" and house is None:
                house = SimpleNamespace(x0=x0, y0=y0, x1=x1, y1=y1, cx=(x0 + x1) / 2, cy=(y0 + y1) / 2, f=f)
        if house is None:
            return None
        k = nav.cell_of(*self._door(house, walk))
        if k < 0 or not walk[k]:
            return None
        seen, todo = {k}, [k]
        while todo:
            k = todo.pop()
            i, j = k % w, k // w
            if i in (0, w - 1) or j in (0, h - 1):
                return None
            for n in (k - 1, k + 1, k - w, k + w):  # a diagonal step needs both sides, so four ways reach the same cells
                if walk[n] and n not in seen:
                    seen.add(n)
                    todo.append(n)
        for k in gates:
            walk[k] = 1
        return WallInside(seen, walk, gates)

    def _room_inside(self, town):
        taken = set(self._spot_of.values())
        return any(s[0] not in taken for s in town.spots)

    def _free_inside(self, town):
        taken = set(self._spot_of.values())
        return [s for s in town.spots if s[0] not in taken]

    def _lit_field(self, sources, walk=None):
        """Path metres from every walkable nav cell to the nearest lit spot (8 moves, a diagonal needs both sides).
        cto FN-T: integer costs 10 / 14 per cell side / diagonal (Dial's buckets), metres = cost x cell / 10.
        The neighbour table is the grid's alone (built once per map size); walkability is read as it is now, so a
        placed or broken building costs nothing extra (cold = warm, CTO fix round 1). `walk`: another grid than the real one."""
        nav = self.nav
        w, h, walk = nav.w, nav.h, nav.walk if walk is None else walk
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
        if self.at_light(u):
            return not self.light_work_lit(job)  # ST: a target's villager at a light, by the repairs' rule
        if u.mend or u.forge is not None or u.plan:  # RP-R10: a repairer at a well-lit building stays at work; any other, and a
            # smith or a plan builder, goes in, whenever it was ordered
            if u.mend and job and job[0] == "repair":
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
        spots, field = lit.spots, lit.field
        town = self.wall_inside()
        if town is not None and self._room_inside(town):
            if town.field is None:
                if self._field_tick == self.tick_no:
                    return None  # one costly step a tick: it is asked again on the next think tick
                self._field_tick = self.tick_no
                town.field = self._lit_field([s[0] for s in town.spots], town.walk)
            spots, field = town.spots, town.field
        k = self.nav.cell_of(u.x, u.y)
        m = field[k] if k >= 0 else math.inf
        if m == math.inf:  # standing on a blocked cell (a post, a rock edge): the straight line
            m = min(math.hypot(s[1] - u.x, s[2] - u.y) for s in spots)
        v = fang_maps.unit_speed(fang_maps.WALK_SPEED, self.speed) * self.walk_mult(u)  # as of now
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
        self.aim_off(u, light=True)
        self.dusk_jobs[u.uid] = self._mend_base_job(u) if u.job and u.job[0] in ("repair", "forge", "plan") else u.job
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
        town = self.wall_inside()
        free = town and self._free_inside(town) or [s for s in (town.beyond if town else lit.spots) if s[0] not in taken]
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
