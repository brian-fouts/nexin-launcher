"""Of Fire and Fang step 9 (game-designer review round 1, "Step 9 bot numbers" in N12): the human bots' village plan
per difficulty and their nest raids.

Village plan (one shared plan for every human bot; each hero bot works one own site at a time, paid from spare stock
only, fang_bots.SPARE):
- Easy: bell, 1 tower, then rest (N12: the starter torches, 1 tower).
- Normal: bell; a closed wall ring with 1 gate on the enclosure radius (r = 10 + 0.15 S0 since step 5, nudged past the starter
  torches: walls are 2-cell segments on whole nav cells, so the ring is a 4-connected loop of cells near that circle);
  ceil(P/60) + floor(V/2) towers just inside it (ceil(P/24) when k_V = 2, step 10 A1: 3 archers in reach); the brazier; torches back up to ceil(P/18) (N13). The walls go up in
  order round the ring from the side the known evidence or the last bell points to (else the nearest nest area).
  A broken segment is the next item again (repair).
- Hard: Normal, then stone upgrades from day 3: the gate first, then the segments nearest the evidence it found.

Raids (Hard always; Normal once >= 2 evidence pieces name the same nest area, or the hero saw a vampire at a nest
spot; Easy never). The hero knows a nest only from its own K1 store (evidence it found, vampires it saw) and the map's
nest spots (public: the map is the same for everyone). Party: the hero + 2 soldiers, leaving only if home by
dusk - 30 s. At the entrance: burn when wood >= SPARE + 20 (the soldiers wait within bow range of the shade exit),
else storm when (2 best dps) x 0.5 x 15 s >= the known vampire's max blood (levels from the feeds the hero knows of),
else go home."""
import collections
import math

from . import fang_maps
from .fang_shade import DOOR_LIP

TOWER_P = 60.0  # towers: ceil(P / 60) + floor(V / 2)
TOWER_P_KV2 = 24.0  # step 10 A1: when k_V = 2 (H >= 4V), ceil(P / 24) + floor(V / 2): every ring point has >= 3 towers
# within TOWER_R (night margin M >= 1.2 at L3 wood / L8 stone needs a >= 0.6 k_V^2 archers)
KV2_MIN_TOWERS = 4  # step 5 review: 4v1-6v1 build at least 4 towers (>= 3 in reach of every ring segment)
TOWER_IN = 3.5  # towers stand this far inside the ring (the platform sees over the wall)
RING_TRY = tuple(k / 4 for k in range(-16, 17))  # radius nudges (m): the nearest at or past r wins (bot_ring)
RETRY_S = 20.0  # a plan item whose spot is blocked is tried again after this (x f)
BUSY_S = 3.0  # ... or after this when someone stands there
EV_CONE = 25.0  # an evidence piece names the nest area whose spots lie within this of its direction (N11 +-20 deg)
RAID_EVIDENCE = {"easy": None, "normal": 2, "hard": 1}  # pieces naming one area before a raid (None: never)
RAID_SOLDIERS = 2
RAID_HOME_S = 30.0  # home by dusk - 30 s (x f)
PATH_SLACK = 1.3  # path length vs the straight line
BURN_SPARE = 20  # burn when wood >= SPARE + this
STORM_S = 15.0  # storm when the 2 best dps x 0.5 x 15 s beat the known max blood
STORM_ATTACKERS = 2  # N9: the entrance admits 2 at a time
SHOOT_POST = 12.0  # soldiers wait this far out from the shade exit (bow range 25 m)
STORM_LOOK_S = 12.0  # a storm searches the nest this long (x f) for the sleeper


def _ang(a, b):
    return abs((a - b + 180.0) % 360.0 - 180.0)


FORGE_AT = (8.0, 9.5, 11.0, 6.5)  # metres from the village centre a bot looks for a forge's place
ASIDE_RINGS = (2.0, 3.0, 4.5, 6.0)  # metres a worker waiting on a planned site looks for a spot off it


class BotPlans:
    """Mixin on fang.Game (step 9 round 1)."""

    def _plans_init(self):
        self._ring = None  # the village ring plan, made once
        self.plan_wait: dict = {}  # item key -> not before
        self.bot_raids: dict = {}  # hero bot pid -> raid state
        self.bot_raided: set = set()  # (spot, day) raided or given up

    # ------------------------------------------------------------------------------------------- the ring
    def enclosure_r(self):
        return fang_maps.enclosure_r(self.s0)

    def bot_ring(self):
        """{"R", "items": [{"k", "x", "y", "ax", "a", "fp"}]}: the wall ring (with its gate) nearest the enclosure
        radius that the starter village leaves room for; items empty when none fits."""
        if self._ring is None:
            r = self.enclosure_r()
            self._ring = {"R": r, "items": []}
            best = None
            for d in RING_TRY:
                items = self._ring_at(r + d)
                # step 5: the nearest radius at or past the enclosure (the starter torches stand on it); inward only
                # when nothing outside fits (fewest segments first shrank the 5v1 / 6v1 ring to ~11 m, onto the
                # storehouse, with no room for the towers)
                if items and (best is None or (d < 0, abs(d), len(items)) < best[0]):
                    best = ((d < 0, abs(d), len(items)), r + d, items)
            if best is not None:
                self._ring = {"R": best[1], "items": best[2]}
        return self._ring

    @staticmethod
    def _ring_round(cells, posts, R, off):
        """Step 5: the starter torches stand on the enclosure radius. Each run of ring cells on a torch post is
        replaced by the shortest 4-connected way round the post's outside (cells no nearer the centre than the circle
        less one cell, none on the ring already), so the ring keeps the brief's radius. None if no way round."""
        bad = [k in posts for k in cells]
        if not any(bad):
            return cells
        if all(bad):
            return None
        m = len(cells)
        start = next(i for i in range(m) if not bad[i] and bad[(i + 1) % m])
        order = [(start + q) % m for q in range(m)]
        out, q = [], 0
        while q < m:
            i = order[q]
            if not bad[i]:
                out.append(cells[i])
                q += 1
                continue
            e = q
            while e < m and bad[order[e]]:
                e += 1
            a, b = out[-1], cells[order[e % m]]
            taken = set(cells) | set(out)
            prev = {a: None}
            frontier = collections.deque([a])
            while frontier and b not in prev:
                k = frontier.popleft()
                for dk in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nk = (k[0] + dk[0], k[1] + dk[1])
                    if nk in prev or nk in posts or (nk in taken and nk != b) or off(nk) > 3.0 or \
                            off(nk) > 1.0 and off.inside(nk):
                        continue
                    prev[nk] = k
                    frontier.append(nk)
            if b not in prev:
                return None
            way, k = [], prev[b]
            while k != a:
                way.append(k)
                k = prev[k]
            out.extend(reversed(way))
            q = e
        return out

    def _ring_at(self, R):
        nav, c = self.nav, self.nav.cell
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]

        def cell(x, y):
            return int((x - nav.x0) // c), int((y - nav.y0) // c)

        def off(k):
            return abs(math.hypot(nav.x0 + (k[0] + 0.5) * c - vx, nav.y0 + (k[1] + 0.5) * c - vy) - R)

        off.inside = lambda k: math.hypot(nav.x0 + (k[0] + 0.5) * c - vx, nav.y0 + (k[1] + 0.5) * c - vy) < R

        cells = []
        n = int(2 * math.pi * R / (c / 4)) + 1
        for s in range(n + 1):
            a = 2 * math.pi * s / n
            k = cell(vx + R * math.cos(a), vy + R * math.sin(a))
            if cells and k == cells[-1]:
                continue
            if cells and abs(k[0] - cells[-1][0]) == 1 and abs(k[1] - cells[-1][1]) == 1:
                p = cells[-1]
                cells.append(min(((k[0], p[1]), (p[0], k[1])), key=off))  # 4-connected: closed for every walker
            cells.append(k)
        if len(cells) > 1 and cells[-1] == cells[0]:
            cells.pop()
        if len(set(cells)) != len(cells) or len(cells) < 8:
            return None
        torch = set()
        for b in self.buildings.values():
            if b.kind == "torch":
                torch.update(nav._cells_in_rect(b.x0, b.y0, b.x1, b.y1))
        cells = self._ring_round(cells, {(k % nav.w, k // nav.w) for k in torch}, R, off)
        if cells is None:
            return None
        idx = [j * nav.w + i for i, j in cells]
        if any(k < 0 or k >= len(nav.walk) or k in torch for k in idx):
            return None  # a torch post stands on it (a gap a body passes): another radius
        closed = [not nav.walk[k] for k in idx]  # a building or rock already closes that cell
        if all(closed):
            return None
        first = next((i for i in range(len(cells)) if closed[i]), None)
        order = list(range(len(cells))) if first is None else [(first + 1 + i) % len(cells) for i in range(len(cells))]
        runs, run = [], []
        for i in order:
            if closed[i]:
                if run:
                    runs.append(run)
                run = []
            else:
                run.append(i)
        if run:
            runs.append(run)
        items = []
        for run in runs:
            if len(run) % 2:
                return None
            for p in range(0, len(run), 2):
                (i0, j0), (i1, j1) = cells[run[p]], cells[run[p + 1]]
                if j0 == j1:
                    ax, x, y = True, nav.x0 + (min(i0, i1) + 1) * c, nav.y0 + (j0 + 0.5) * c
                else:
                    ax, x, y = False, nav.x0 + (i0 + 0.5) * c, nav.y0 + (min(j0, j1) + 1) * c
                why = self.can_place("wall", x, y, along_x=ax)
                if why is not None and not why.startswith("Not enough") and why not in (
                        "Someone is standing there", "Too many building sites"):
                    return None
                items.append({"k": "wall", "x": x, "y": y, "ax": ax, "a": math.degrees(math.atan2(y - vy, x - vx)),
                              "fp": self.footprint("wall", x, y, ax)})
        if not items:
            return None
        # the gate: the segment facing the village's nearest gathering spot (the most walked way out)
        sx, sy = self.m["village"]["storehouse"]
        node = min(self.nodes, key=lambda n: math.hypot(n["x"] - sx, n["y"] - sy), default=None)
        ga = math.degrees(math.atan2(node["y"] - vy, node["x"] - vx)) if node else 0.0
        def open_both_sides(it):  # a gate must lead somewhere: walkable on both faces (not into the storehouse)
            x0, y0, x1, y1 = it["fp"]
            if it["ax"]:
                sides = [((x0 + x1) / 2 + dx, y) for y in (y0 - c / 2, y1 + c / 2) for dx in (-c / 2, c / 2)]
            else:
                sides = [(x, (y0 + y1) / 2 + dy) for x in (x0 - c / 2, x1 + c / 2) for dy in (-c / 2, c / 2)]
            return all((k := nav.cell_of(x, y)) >= 0 and nav.walk[k] for x, y in sides)
        ok = [it for it in items if open_both_sides(it)]
        if not ok:
            return None
        min(ok, key=lambda it: _ang(it["a"], ga))["k"] = "gate"
        return items

    # ------------------------------------------------------------------------------------------- the plan
    def threat_bearing(self, u):
        """Degrees from the village centre toward the side the hero's own knowledge points to: the newest evidence it
        found (where its trail leads), else the last bell it heard, else the nearest nest area (map: public)."""
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        k = self.knowledge(u.pid)
        if k.ev:
            r = k.ev[max(k.ev)]
            ex, ey, d = r[1] / 10, r[2] / 10, math.radians(r[4])
            return math.degrees(math.atan2(ey + 60 * math.sin(d) - vy, ex + 60 * math.cos(d) - vx))
        if k.bell is not None and k.bell[1] is not None:
            return 90.0 - 45.0 * k.bell[1]  # sector 0 = north, clockwise
        best = None
        for a in self.m["nest_areas"]:
            ax = sum(s["x"] for s in a["spots"]) / len(a["spots"])
            ay = sum(s["y"] for s in a["spots"]) / len(a["spots"])
            d = math.hypot(ax - vx, ay - vy)
            if best is None or d < best[0]:
                best = (d, math.degrees(math.atan2(ay - vy, ax - vx)))
        return best[1] if best else 0.0

    def plan_stages(self):
        if self.bot_skill == "easy":
            return ("bell", "tower1")
        out = ("bell", "ring", "towers", "brazier", "torches")
        return out + ("stone", "forge") if self.bot_skill == "hard" else out + ("forge",)

    def _plan_forge(self, u):
        """VS item 8: last of all, once: a village only bots run, 24 starting villagers or more, from day 2, with nothing
        of the plan left or waiting for its spot, and 20 wood beyond what a bot keeps back."""
        from .fang_bots import SPARE
        from .fang_forge import BOT_S0, BOT_SPARE_WOOD
        from .fang_village import COST
        if self.day < 2 or self.s0 < BOT_S0 or self._has("forge") or not self.bot_village():
            return None
        if any(self.res[k] - n < SPARE[k] + (BOT_SPARE_WOOD if k == "wood" else 0) for k, n in COST["forge"].items()):
            return None
        if any(t > self.t for t in self.plan_wait.values()):
            return None
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        for r in FORGE_AT:
            for k in range(16):
                a = math.radians(135.0 + 22.5 * k)
                x, y = vx + r * math.cos(a), vy + r * math.sin(a)
                for f in range(4):  # the smith's side may be blocked: any facing will do
                    if self.can_place("forge", x, y, f=f) is None:
                        return ("place", "forge", x, y, f % 2 == 0, f)
        self.plan_wait["forge"] = self.t + RETRY_S * self._f()
        return None

    def _waiting(self, key):
        return self.plan_wait.get(key, -1.0) > self.t or self.bot_leaves_out(key)

    def plan_next(self, u):
        """The next village plan item for this hero: ("place", kind, x, y, along_x) or ("upgrade", bid); None when
        everything is done (or waiting on a blocked spot)."""
        for st in self.plan_stages():
            it = getattr(self, "_plan_" + st)(u)
            if it is not None:
                return it
        return None

    def _has(self, kind):
        return any(b.kind == kind for b in self.buildings.values())

    def _spot_item(self, kind, r, i):
        spot = self._plan_spot(kind, r, i)
        if spot is None:
            return None
        x, y, f = spot
        it = ("place", kind, x, y, f % 2 == 0)
        return None if self._waiting(it) else it

    def _plan_bell(self, u):
        return None if self._has("bell") else self._spot_item("bell", 9.0, 0)

    def _plan_tower1(self, u):
        return None if self._has("tower") else self._spot_item("tower", 16.0, 1)

    def ring_built(self, it):
        x0, y0, x1, y1 = it["fp"]
        return any(b.kind in ("wall", "gate") and abs(b.x0 - x0) < 1e-6 and abs(b.y0 - y0) < 1e-6 and
                   abs(b.x1 - x1) < 1e-6 and abs(b.y1 - y1) < 1e-6 for b in self.buildings.values())

    def _plan_ring(self, u):
        ring = self.bot_ring()["items"]
        if not ring:
            return None
        tb = self.threat_bearing(u)
        for it in sorted(ring, key=lambda it: _ang(it["a"], tb)):  # the threatened side first
            item = ("place", it["k"], it["x"], it["y"], it["ax"])
            if not self.ring_built(it) and not self._waiting(item):
                return item
        return None

    def tower_count(self):
        from .fang_vampire import k_v
        ps = list(self._players())
        v = sum(1 for p in ps if p.side == self.VAMPIRES_SIDE)
        h = sum(1 for p in ps if p.side == self.HUMANS_SIDE)
        kv2 = k_v(h, v) >= 2.0
        per = TOWER_P_KV2 if kv2 else TOWER_P
        n = math.ceil(2 * math.pi * self.enclosure_r() / per) + v // 2
        return max(KV2_MIN_TOWERS, n) if kv2 else n

    def _plan_towers(self, u):
        have = sum(1 for b in self.buildings.values() if b.kind == "tower")
        n = self.tower_count()
        if have >= n:
            return None
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        r = self.bot_ring()["R"] - TOWER_IN  # just inside the wall: the platform sees over it
        base = math.radians(self.threat_bearing(u) + 360.0 * have / n)
        for k in range(16):
            a = base + math.radians(11.25 * ((k + 1) // 2) * (1 if k % 2 else -1))
            x, y = vx + r * math.cos(a), vy + r * math.sin(a)
            for ax in (True, False):
                why = self.can_place("tower", x, y, along_x=ax)
                if why is None or why.startswith("Not enough"):
                    it = ("place", "tower", x, y, ax)
                    if not self._waiting(it):
                        return it
        return None

    def _plan_brazier(self, u):
        return None if self._has("brazier") else self._spot_item("brazier", 6.0, 5)

    def _plan_torches(self, u):
        from .fang import starter_torches
        want = starter_torches(self.s0)
        torches = [b for b in self.buildings.values() if b.kind == "torch" and not self.is_hearth(b)]  # the ring's
        if len(torches) >= want:
            return None
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        r = self.enclosure_r()
        for k in range(want):  # the starter places (N13: no dark metre on the wall face)
            a = 2 * math.pi * (k + 0.5) / want
            x, y = vx + r * math.cos(a), vy + r * math.sin(a)
            if any(math.hypot(b.cx - x, b.cy - y) <= 2.0 for b in torches):
                continue
            it = ("place", "torch", x, y, True)
            if not self._waiting(it):
                return it
        return None

    def _plan_stone(self, u):
        if self.day < 3:
            return None
        from .fang_village import UPGRADE
        segs = [b for b in self.buildings.values() if b.kind in UPGRADE and b.done and not b.stone
                and b.bid not in self._upgrading]
        if not segs:
            return None
        k = self.knowledge(u.pid)
        pts = [(r[1] / 10, r[2] / 10) for r in k.ev.values()]
        tb = math.radians(self.threat_bearing(u))
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        if not pts:
            pts = [(vx + 60 * math.cos(tb), vy + 60 * math.sin(tb))]

        def key(b):
            return (0 if b.kind == "gate" else 1, min(math.hypot(b.cx - x, b.cy - y) for x, y in pts))
        for b in sorted(segs, key=key):  # the gate first, then the segments nearest the evidence
            it = ("upgrade", b.bid)
            if not self._waiting(it):
                return it
        return None

    def plan_cost(self, it):
        from .fang_village import COST, UPGRADE
        if it[0] == "upgrade":
            b = self.buildings.get(it[1])
            return {"stone": UPGRADE[b.kind][0]} if b is not None else {}
        return COST[it[1]]

    def plan_pos(self, it):
        if it[0] == "upgrade":
            b = self.buildings[it[1]]
            return b.cx, b.cy
        return it[2], it[3]

    def plan_do(self, u, it) -> bool:
        """Place (or upgrade) the item now; a refused spot waits (BUSY_S when someone stands there, else RETRY_S)."""
        f = self._f()
        if it[0] == "upgrade":
            b = self.buildings.get(it[1])
            if b is None:
                return False
            self.village_act(u.pid, u, "upgrade", {"t": "upgrade", "b": b.bid})
            if b.bid not in self._upgrading and not b.stone:
                self.plan_wait[it] = self.t + RETRY_S * f
                return False
            return True
        _, kind, x, y, ax, *turn = it
        f_ = turn[0] if turn else None
        why = self.can_place(kind, x, y, along_x=ax, hero=u, owner=u.pid, f=f_)
        if why == "Someone is standing there":
            self._clear_spot(kind, x, y, ax)  # a villager holding on the line steps inside
        if why is not None:
            self.plan_wait[it] = self.t + (BUSY_S if why == "Someone is standing there" else RETRY_S) * f
            return False
        b = self.place_building(kind, x, y, along_x=ax, pay=True, hero=u, owner=u.pid, f=f_)
        if b is None:
            self.plan_wait[it] = self.t + RETRY_S * f
            return False
        self._assign(u, ("build", b.bid), b.cx, b.cy)
        return True

    def _clear_spot(self, kind, x, y, ax, may=None, pads=None):
        """Who only waits on that spot steps off it: those `may` allows (a bot asks: `bot_may`). `pads`:
        where they don't wait either (else the ring's unbuilt pieces)."""
        may = may or self.bot_may
        x0, y0, x1, y1 = self.footprint(kind, x, y, ax)
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        for v in self.units.values():
            if not may(v):
                continue  # one a player posted there stays: the plan takes another spot or waits
            if v.job and v.job[0] == "hold" and x0 - 1.0 <= v.job[1] <= x1 + 1.0 and \
                    y0 - 1.0 <= v.job[2] <= y1 + 1.0:
                d = math.hypot(v.job[1] - vx, v.job[2] - vy) or 1.0
                v.job = ("hold", *self._walkable(v.job[1] + 3.0 * (vx - v.job[1]) / d, v.job[2] + 3.0 * (vy - v.job[2]) / d))
                if v.post is not None:
                    self._leave_post(v)
            elif v.kind == self.VILLAGER and not v.carry and not v.path and v.mx == 0.0 and v.my == 0.0 and \
                    x0 - 0.5 <= v.x <= x1 + 0.5 and y0 - 0.5 <= v.y <= y1 + 0.5:
                # a worker waiting on the site (bushes picked bare: it waits where it stood) steps off it and waits
                # there; never onto another site the plan still needs (siege pacing fix: the ring closed on 23 of 24)
                v.aside = self._aside_spot(v, (x0, y0, x1, y1), pads)

    def _aside_spot(self, v, fp, pads=None):
        """The nearest walkable spot >= 1 m off the footprint fp and off every one of `pads` (else every unbuilt ring piece's), near v."""
        pads = [fp] + (pads if pads is not None else [it["fp"] for it in self.bot_ring()["items"] if not self.ring_built(it)])

        def clear(x, y):
            return all(not (a - 1.0 <= x <= c + 1.0 and b - 1.0 <= y <= d + 1.0) for a, b, c, d in pads)

        best = None
        for r in ASIDE_RINGS:
            for i in range(16):
                a = i * math.pi / 8
                x, y = self._walkable(v.x + r * math.cos(a), v.y + r * math.sin(a))
                if clear(x, y):
                    d = math.hypot(x - v.x, y - v.y)
                    if best is None or d < best[0]:
                        best = (d, x, y)
            if best is not None:
                break
        return best[1:] if best else None

    # ------------------------------------------------------------------------------------------- raids
    def nest_known(self, u):
        """(spot, pieces) of the nest this hero knows best from its own K1 store: a vampire it saw within the nest
        hold radius of a spot (counts as 2: it saw where), else the nest area most evidence pieces it found point at
        (within EV_CONE) and that area's spot the pieces point at best. Spots burnt or raided today are skipped."""
        from .fang_creatures import NEST_HOLD_R
        k = self.knowledge(u.pid)
        spots = [(a_i, (float(s["x"]), float(s["y"]))) for a_i, a in enumerate(self.m["nest_areas"]) for s in a["spots"]]
        spots = [(a, s) for a, s in spots if self.burnt.get(s, -1) <= self.t and (s, self.day) not in self.bot_raided]
        if not spots:
            return None
        best = None
        for key, e in k.seen.items():
            if e.get("kind") != self.VAMPIRE:
                continue
            for _, s in spots:
                d = math.hypot(e["x"] - s[0], e["y"] - s[1])
                if d <= NEST_HOLD_R and (best is None or d < best[0]):
                    best = (d, s)
        if best is not None:
            return best[1], 2
        count, miss = {}, {}
        for r in k.ev.values():
            ex, ey, deg = r[1] / 10, r[2] / 10, r[4]
            fit = []
            for a, s in spots:
                diff = _ang(math.degrees(math.atan2(s[1] - ey, s[0] - ex)), deg)
                if diff <= EV_CONE:
                    fit.append((diff, a, s))
            if not fit:
                continue
            _, area, _ = min(fit)
            count[area] = count.get(area, 0) + 1
            for diff, a, s in fit:
                if a == area:
                    miss[s] = miss.get(s, 0.0) + diff
        if not count:
            return None
        area = max(count, key=lambda a: (count[a], -a))
        s = min((s for a, s in spots if a == area and s in miss), key=lambda s: miss[s])
        return s, count[area]

    def known_vampire_blood(self, u):
        """The max blood of the vampire as this hero can know it: level from the feeds it knows of (bodies it found,
        missing notices it heard; each feed is 1 XP, N6)."""
        from .fang_vampire import level_for_xp
        k = self.knowledge(u.pid)
        feeds = sum(1 for r in k.ev.values() if r[3] == 0) + len({uid for kind, uid in k.news if kind == "missing"})
        return self.vampire_max(level_for_xp(feeds))

    def storm_ok(self, u, party):
        """N12/N17: the 2 best at-the-door totals over STORM_S (hero 120, a soldier its weapon's: axe 98, sword 90,
        pike 75, bow 53.2) x 0.5 in the nest beat the known max blood."""
        from .fang_vampire import DPS
        from .fang_village import storm_total
        tot = sorted((DPS["hero"] * STORM_S if v.kind == self.HERO else storm_total(v.w or "bow", STORM_S) for v in party),
                     reverse=True)
        return sum(tot[:STORM_ATTACKERS]) * 0.5 >= self.known_vampire_blood(u)

    def _raid_time(self, u, spot):
        """Seconds the whole raid needs (there, 20 s burn, back) and the time left before dusk - 30 s."""
        from .fang_bots import BURN_S
        f = self._f()
        spd = self.speed_of(u)
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        need = PATH_SLACK * (math.hypot(spot[0] - u.x, spot[1] - u.y) + math.hypot(spot[0] - vx, spot[1] - vy)) / spd
        return need + BURN_S * f, self.left - RAID_HOME_S * f

    def speed_of(self, u):
        from . import fang_maps
        return fang_maps.unit_speed(u.base, self.speed)

    def bot_raid(self, u) -> bool:
        """The hero bot's raid on a think tick; True while it is busy with one."""
        r = self.bot_raids.get(u.pid)
        if r is None:
            r = self._raid_start(u)
            if r is None:
                return False
        return self._raid_step(u, r)

    def _raid_start(self, u):
        need = RAID_EVIDENCE.get(self.bot_skill)
        if need is None or self.phase != "day":
            return None
        known = self.nest_known(u)
        if known is None or known[1] < need:
            return None
        spot = known[0]
        t_need, t_left = self._raid_time(u, spot)
        if t_need > t_left:
            return None  # not home by dusk - 30 s: another day
        from .fang_village import COMMAND_R
        free = sorted((v for v in self.units.values() if v.kind == self.SOLDIER and self.bot_may(v) and v.post is None
                       and math.hypot(v.x - u.x, v.y - u.y) <= COMMAND_R),
                      key=lambda v: (v.w != "axe", math.hypot(v.x - u.x, v.y - u.y), v.uid))  # N17: axes first
        if self.bot_skill == "hard" and self.raid_axes(u, free):
            return None  # N17 Hard: 2 axes are being made from workers first (the raid decision is the event)
        if len(free) < RAID_SOLDIERS:
            return None
        if any(v.leader == u.uid for v in self.units.values()):
            self.hold(u)  # its builders go back to work
        party = free[:RAID_SOLDIERS]
        r = {"spot": spot, "soldiers": [v.uid for v in party], "jobs": {v.uid: v.job for v in party}, "mode": "go",
             "t": self.t}
        self.follow_act(u, {"v": [v.uid for v in party]})  # FC8: the players' act and checks
        self.bot_raids[u.pid] = r
        self.log_event("raid", f"{self.names.get(u.pid, 'A hero')} set out to raid a nest {self.place_name(*spot)}")
        return r

    def _raid_end(self, u, r):
        for uid in r["soldiers"]:
            v = self.units.get(uid)
            if v is None or not v.alive or v.by_hand or v.leader not in (None, u.uid):
                continue  # a player gave it a job or took it along since
            v.leader, v.errand, v.errands, v.fsteer = None, False, [], None
            v.path, v.preq, v.dest = [], None, None
            job = r["jobs"].get(uid)
            v.job = job if job and job[0] == "hold" else ("hold", v.x, v.y)
            if job and job[0] != "hold" and self._job_ok(job):
                v.job = job
        self.bot_raided.add((r["spot"], self.day))
        self.bot_raids.pop(u.pid, None)

    def _raid_step(self, u, r) -> bool:
        from .fang_bots import BURN_R, BURN_W, SPARE
        f = self._f()
        sx, sy = r["spot"]
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        home = PATH_SLACK * math.hypot(u.x - vx, u.y - vy) / self.speed_of(u)
        party = [v for i in r["soldiers"] if (v := self.units.get(i)) is not None and v.alive and not v.by_hand
                 and v.leader in (None, u.uid)]  # (one a player gave a job or took along is theirs now)
        if self.phase != "day" or self.left - RAID_HOME_S * f < home or not party:
            self._raid_end(u, r)  # home by dusk - 30 s (or the party is gone)
            return False
        lip = self._walkable(sx, sy - DOOR_LIP - 1.0)
        mode = r["mode"]
        if mode == "go":
            if math.hypot(lip[0] - u.x, lip[1] - u.y) > BURN_R - 1.0:
                self._goto(u, *lip, repath=2.0)
                return True
            self._halt(u)
            if self.res["wood"] >= SPARE["wood"] + BURN_SPARE:
                for i, v in enumerate(party):  # within bow range of the shade exit, out in the open
                    v.leader, v.errand, v.fsteer = None, False, None
                    v.path, v.preq, v.dest = [], None, None
                    v.job = ("hold", *self._walkable(lip[0] + (4.0 if i % 2 else -4.0), lip[1] - SHOOT_POST))
                if self.start_burn(u):
                    r["mode"] = "burn"
                    return True
            if self.storm_ok(u, [u] + party):
                r["mode"], r["t"], r["vd"] = "storm", self.t, len(self.vdeaths)
                return True
            self._raid_end(u, r)  # neither: home
            return False
        if mode == "burn":
            if u.act is not None and u.act[0] == "burn":
                return True  # 20 s at the fire (x f)
            if self.burnt.get((sx, sy), -1) > self.t:
                r["mode"], r["t"] = "watch", self.t
                return True
            self._raid_end(u, r)  # the burn broke off
            return False
        if mode == "watch":  # the sleeper is out in the sun: the soldiers shoot, the hero engages what it detects
            if self.t - r["t"] < STORM_LOOK_S * f:
                return True
            self._raid_end(u, r)
            return False
        if mode == "storm":  # into the nest: the touch reveals the sleeper, the hero bot's own aggro strikes
            if self.t - r["t"] >= STORM_LOOK_S * f:
                if len(self.vdeaths) == r.get("vd", len(self.vdeaths)) and party and \
                        all((v.w or "bow") == "bow" for v in party):
                    self.log_event("storm", "storm failed: hero + bowman at the door (an axe or sword holds an L3)")
                self._raid_end(u, r)
                return False
            k = int((self.t - r["t"]) / (2.0 * f)) % 4
            a = math.pi / 2 * k
            self._goto(u, *self._walkable(sx + 1.2 * math.cos(a), sy + 1.2 * math.sin(a)), repath=0.5)
            return True
        self._raid_end(u, r)
        return False
