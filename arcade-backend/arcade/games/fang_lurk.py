"""Of Fire and Fang step 38, bots in the torch shadows ("Numbers (LS)" item 6 in docs/arcade/of-fire-and-fang.md; LS-R7 and
R9 in docs/tech/of-fire-and-fang.md).

- `Survey`: the torch shadows one side can work out from the lights and buildings it remembers, POINTS spots of a 1 m raster a
  tick, kept until its memory changes.
- A lurk is one more way of a vampire bot's visit (fang_visit) to make a take, from the ramp's "lurk" night on: it runs
  into a shadow in town (stage "sneak"), stands there (stage "lurk") until a worker passes, strikes him, drags him into the
  shadow and feeds. Before that night, and for every other entry, a bot takes shadows for lit (`Field.pool`).
- The human bots' one answer: in a town only bots run, by day, after a death inside the line they know of, a torch where it
  closes most of the largest shadow by the storehouse. They never ask whether somebody stands in a shadow."""
import math

from . import fang_light, fang_maps, fang_village

POINTS = 200  # raster spots looked at a tick, over the whole side (LS-R9)
LURK_M2 = 4  # a shadow this large hides one vampire (and is worth a torch)
SPOT_ROOM = 0.5  # m of open ground round a spot
EDGE_M = 0.3  # ... and of shadow
NEAR_M = 0.05  # it stops this near its spot
SPOTS_EACH, SPOT_GAP = 4, 4.0  # spots kept of one shadow, m between them
LURK_RUN_M = 18.0  # the way in: 4 s of light at 4.5 m/s
LURK_WAY_CLEAR = 8.0  # nobody it sees this near its way in, but the workers it is after (LURK_CLEAR to LURK_PREY_M from the spot)
LURK_CLEAR = 5.0  # ... nor this near the spot
LURK_PREY_M = 6.0  # a worker seen this near the spot in the last 10 s
LURK_STRIKE_M = 5.0
LURK_WAIT_S = 45.0  # x f
LURK_TWO_FROM = 4  # Hard: two lurkers at once from this many vampires on
LURK_TRIES = 3  # spots whose ways are looked at a look
# the human bots' torch
TORCH_DOOR_M = 12.0  # the shadow lies this near the storehouse door
TORCH_CLOSE_M = 7.0  # a clear torch this near closes any shadow (fang_light.CLOSE)
TORCH_MATCH = 2  # in a match, one a day
TORCH_TRIES = 2  # spots reckoned a tick


class Survey:
    """The shadows of one side's `Field` inside a box, worked out over several ticks: `shadows` = [{(i, j), ...}] sets of 1 m
    cells ((i + 0.5, j + 0.5) is the middle), the largest first; `spots` = [(x, y, its ways in (`_lurk_ways`))] when asked for."""

    def __init__(self):
        self.key = None  # what the running or finished look was made for
        self.ready = False
        self.shadows, self.spots = [], []
        self.points = 0  # looked at in the last step (tests)
        self._job = None

    def want(self, key, box, field, least, free=None, ways=None):
        """Look at `box` (x0, y0, x1, y1) again if `key` is not what the last look was for. The old answer serves until then."""
        if key == self.key:
            return
        self.key, self.ready = key, False
        self._job = self._look(box, field, least, free, ways)

    def step(self):
        self.points = 0
        if self._job is not None and next(self._job, None) is None:
            self._job, self.ready = None, True

    def _look(self, box, field, least, free, ways):
        x0, y0, x1, y1 = (int(math.floor(v)) for v in box)
        dark, n = set(), 0
        for j in range(y0, y1 + 1):
            for i in range(x0, x1 + 1):
                if n >= POINTS:
                    yield True
                    n = self.points = 0
                n += 1
                self.points = n
                x, y = i + 0.5, j + 0.5
                near = field.near(x, y)
                if near and fang_light.light(near, x, y) < least <= fang_light.pool(near, x, y)[0]:
                    dark.add((i, j))
        yield True
        out = []
        while dark:
            todo, one = [dark.pop()], set()
            while todo:
                i, j = todo.pop()
                one.add((i, j))
                for k in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                    if k in dark:
                        dark.remove(k)
                        todo.append(k)
            if len(one) >= LURK_M2:
                out.append(one)
        out.sort(key=lambda s: (-len(s), min(s)))
        spots = []
        for one in out if free is not None else ():
            yield True
            inner = sorted(((-sum((i + a, j + b) in one for a in (-1, 0, 1) for b in (-1, 0, 1)), i, j) for i, j in one))
            took = []
            for deep, i, j in inner:
                x, y, r = i + 0.5, j + 0.5, SPOT_ROOM
                if deep > -4 or len(took) >= SPOTS_EACH:
                    break
                if any(math.hypot(x - a, y - b) < SPOT_GAP for a, b in took) or not all(
                        free(x + r * a, y + r * b) and field.at(x + EDGE_M * a, y + EDGE_M * b) < least
                        for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))):
                    continue
                took.append((x, y))
            for x, y in took:
                yield True
                w = ways(x, y)
                if w:
                    spots.append((x, y, w))
        self.shadows, self.spots = out, spots


class BotLurk:
    """Mixin on fang.Game (needs BotVisit, BotPlans, VampireCore)."""

    def _lurk_init(self):
        self.vshadows, self.hshadows = Survey(), Survey()
        self._light_all = fang_light.Field(self._light_tables)  # what the humans remember, every lamp burning (the torch)
        self.taken_at: dict = {}  # townsperson uid -> where it fell, told only to those who heard it (`death_known_to`)
        self.shadow_torches: list = []  # (day, x, y) of the human bots' torches
        self._torch = None  # the next one: {"day", "spots": still to reckon, "best": [(cells closed, -metres to the door, x, y)]}

    # ------------------------------------------------------------------------------------------- the vampires' side
    def lurk_row(self):
        """Entries of a bot's night that may be lurks, by tonight's row."""
        from .fang_visit import visit_row
        return visit_row(self.bot_skill, self.day)["lurk"]

    def _lurk_ways(self, x, y):
        """The open ways in to x, y from the dark, as its side knows them: [(metres, (stand x, y), the broken gate on the
        way or None)], the shortest first. Straight, or straight to a gate it saw broken and on from there."""
        from .fang_visit import RAYS, STAND_M
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        ring = self.known_lit_r() + 2.0
        froms = [(x, y, 0.0, None)]
        for row, _light in self.vrows.values():
            if row[12] and fang_village.KINDS[row[1]] == "gate":
                gx, gy = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
                leg = math.hypot(gx - x, gy - y)
                if 1.0 <= leg < LURK_RUN_M and self._open_line(x, y, (gx - x) / leg, (gy - y) / leg, 0.0, leg):
                    froms.append((gx, gy, leg, (gx, gy)))
        out = []
        for ax, ay, leg, via in froms:
            for d, c, s in self.dark_rays(ax, ay, RAYS, LURK_RUN_M - leg):
                sx, sy = ax + (d + STAND_M) * c, ay + (d + STAND_M) * s
                q = math.hypot(sx - vx, sy - vy) or 1.0
                if self._open_line(ax, ay, c, s, 0.0, d + STAND_M) and (
                        q >= ring or self._dark_way(vx + (sx - vx) * ring / q, vy + (sy - vy) * ring / q, sx, sy)):
                    out.append((leg + d, (sx, sy), via))
        return sorted(out, key=lambda w: w[:2])

    def lurk_tick(self):
        """Once a tick: the shadows the vampires' bots can use tonight, a few spots further (LS-R9)."""
        if not self.night() or not self.lurk_row() or not any(True for _ in self._visits()):
            return
        field = self.light_known()
        self.vshadows.want((field.state, self._known_built()), self._lit_box(self.known_lit_r()), field, self.T_DETECT,
                           free=self._known_free, ways=self._lurk_ways)
        self.vshadows.step()

    def _lit_box(self, r):
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        x0, y0, x1, y1 = self.play
        return max(vx - r, x0), max(vy - r, y0), min(vx + r, x1 - 1), min(vy + r, y1 - 1)

    def lurkers(self, but=None):
        return sum(1 for o, v in self._visits() if o is not but and v["kind"] == "lurk")

    def lurk_room(self, u, v):
        """May u's next entry be a lurk? Its night, its share of them, after its first contact, not too many at once."""
        most = 2 if self.bot_skill == "hard" and self.vseats >= LURK_TWO_FROM else 1
        return v["contact"] and v["lurks"] < self.lurk_row() and self.lurkers(u) < most

    def _known_dark(self, x, y):
        """In a shadow as far as its side knows."""
        return self.light_known().at(x, y) < self.T_DETECT

    def _lurk_pick(self, u, humans, v):
        """Item 6, a lurk: {"at", "depth", "stand", "via"} or None. The spot nearest a worker seen near it, nobody it sees near the
        spot nor near the way in."""
        from .fang_visit import ENTRY_GAP_M, PREY_SEEN_S, visit_enter
        if not self.vshadows.spots:
            return None
        since, live = self.t - PREY_SEEN_S * self._f(), self.bot_live(u)
        near = []
        for uid, e in self.knowledge(u.pid).seen.items():
            if e.get("kind") == self.VILLAGER and e["t"] >= since:
                x = self.units.get(uid) if uid in live else None
                if x is None or x.alive:
                    near.append((x.x, x.y) if x is not None else (e["x"], e["y"]))
        crowd = [(h.x, h.y, h.kind) for h in humans]
        others = [o for x, o in self._visits() if x is not u and o["stand"] is not None]
        cands = []
        for x, y, ways in self.vshadows.spots:
            d = min(((a - x) ** 2 + (b - y) ** 2 for a, b in near), default=math.inf)
            if d <= LURK_PREY_M ** 2 and not any((a - x) ** 2 + (b - y) ** 2 < LURK_CLEAR ** 2 for a, b, _k in crowd) and not any(
                    o["kind"] == "lurk" and math.hypot(o["at"][0] - x, o["at"][1] - y) < LURK_CLEAR for o in others):
                cands.append((d, x, y, ways))
        cands.sort(key=lambda e: e[:3])
        for _d, x, y, ways in cands[:LURK_TRIES]:
            if not self._known_dark(x, y):
                continue  # the list is of a moment ago
            for d, (sx, sy), via in ways:
                if any(math.hypot(o["stand"][0] - sx, o["stand"][1] - sy) < ENTRY_GAP_M for o in others) or \
                        not self._lurk_way_clear((x, y), via, (sx, sy), crowd):
                    continue
                if u.hp < visit_enter(self.bows_near(u, x, y), d, u.max) * u.max:
                    break  # further out costs more
                return {"at": (x, y), "depth": d, "stand": (sx, sy), "via": via}
        return None

    def _lurk_way_clear(self, at, via, stand, crowd):
        legs = [(at, stand)] if via is None else [(at, via), (via, stand)]
        return all(fang_maps._seg_dist(a, b, *p, *q) >= LURK_WAY_CLEAR for a, b, kind in crowd
                   if kind != self.VILLAGER or math.hypot(a - at[0], b - at[1]) > LURK_PREY_M for p, q in legs)

    def _lurk_ready(self, u, v, humans, blood):
        """At the way in, once more with what it sees and knows now."""
        from .fang_visit import visit_enter
        crowd = [(h.x, h.y, h.kind) for h in humans]
        return self.lurk_room(u, v) and self.aim_room(u) and self._known_dark(*v["at"]) and \
            self._lurk_way_clear(v["at"], v["via"], v["stand"], crowd) and \
            all(math.hypot(a - v["at"][0], b - v["at"][1]) >= LURK_CLEAR for a, b, _k in crowd) and \
            blood >= visit_enter(self.bows_near(u, *v["at"]), v["depth"], u.max)

    def _sneak_tick(self, u, v, dt):
        """The run in: straight to the spot, or through the broken gate and on."""
        from .fang_visit import CONTACT_S, VISIT_SPEED
        x, y = v["at"]
        if math.hypot(x - u.x, y - u.y) <= NEAR_M:
            self._halt(u)
            v["lit_t"], u.hits_taken = None, 0  # what it took on the way in counts in its blood
            self._visit_stage(v, "lurk")
        elif self.t - v["t"] > (v["depth"] / VISIT_SPEED + CONTACT_S) * self._f():
            self._visit_out(u, v, "blocked")
        elif v["via"] is not None and not v["thru"]:
            v["thru"] = math.hypot(v["via"][0] - u.x, v["via"][1] - u.y) <= 0.8
            self._steer(u, *v["via"])
        else:
            self._steer(u, x, y)
            step = fang_maps.unit_speed(u.base, self.speed) * u.mult * dt
            if math.hypot(x - u.x, y - u.y) < step:
                u.mx, u.my = (x - u.x) / step, (y - u.y) / step  # the last step ends on the spot

    def _lurk_exits(self, u, v):
        """Back out the way it came: its spot if it left it, the gate, the dark where it stood."""
        way = [v["via"]] if v["via"] is not None and (v["thru"] or v["blows"]) else []
        if v["prey"] is not None and math.hypot(v["at"][0] - u.x, v["at"][1] - u.y) > 0.8:
            way.insert(0, v["at"])
        return [*way, v["stand"]]

    def _lurk_think(self, u, v, humans):
        """Standing in the shadow: strikes the nearest worker in reach whom item 3 allows; else leaves when a light it knows
        closes the shadow (or it stands in light), when touched or struck, and after LURK_WAIT_S."""
        from .fang_sunrules import TOUCH_R
        why = None
        if u.lit or not self._known_dark(*v["at"]):
            why = "lit"
        elif u.hits_taken:
            why = "touched"
        if why is None:
            near = sorted((math.hypot(h.x - u.x, h.y - u.y), h.uid, h) for h in humans)
            for d, uid, h in near:
                if d > LURK_STRIKE_M:
                    break
                if h.kind != self.VILLAGER or self.reach_blocked(u, h) or self._claimed(u, uid, h.x, h.y) or not self.aim_room(u) or \
                        not self.visit_affords(u, self.bot_threat(h, humans=humans, bot=u)) or \
                        d > 0 and not self._open_line(u.x, u.y, (h.x - u.x) / d, (h.y - u.y) / d, 0.0, d):
                    continue
                v.update(prey=uid, depth=d, blows=0, engaged=None, lit_t=None)
                u.prey = uid
                self._visit_stage(v, "contact")
                return True
            if near and near[0][0] <= TOUCH_R:
                why = "touched"
            elif self.t - v["t"] >= LURK_WAIT_S * self._f():
                why = "waited"
        if why is not None:
            self._visit_out(u, v, why, clean=why == "waited")
        else:
            self._halt(u)
        return True

    def _lurk_drag_spot(self, v, b):
        """Where it ends the drag, on or round its spot: it and the body, GRIP_M behind it, both in the shadow;
        the nearest such place, or None."""
        from .fang_vampire import BOT_DRAG_MAX, GRIP_M
        x, y = v["at"]
        best = None
        for a, r in [(0.0, 0.0)] + [(k * math.pi / 4, r) for r in (GRIP_M, 2 * GRIP_M) for k in range(8)]:
            ex, ey = x + r * math.cos(a), y + r * math.sin(a)
            d = math.hypot(b.x - ex, b.y - ey)
            if not GRIP_M < d <= BOT_DRAG_MAX or best is not None and d >= best[0]:
                continue
            far = min(d, GRIP_M + 0.3)  # `_visit_drag_tick` stops up to 0.3 m short
            bx, by = ex + far * (b.x - ex) / d, ey + far * (b.y - ey) / d
            if self._known_free(ex, ey) and self._known_dark(ex, ey) and self._known_dark(bx, by):
                best = d, (ex, ey)
        return best and best[1]

    # ------------------------------------------------------------------------------------------- the human bots' torch
    def _inside_line(self, x, y):
        feet = [self._plan_foot(p) for p in self.town_lays[self.town_plan]["line"]] if self.town_plan >= 0 else []
        return bool(feet) and min(f[0] for f in feet) <= x <= max(f[2] for f in feet) and \
            min(f[1] for f in feet) <= y <= max(f[3] for f in feet)

    def _torch_due(self, u):
        """A death inside the line since the last such torch, that this bot heard of with its place (never a "missing": that
        notice names none)."""
        if len(self.shadow_torches) >= TORCH_MATCH or self.phase != "day" or any(d == self.day for d, *_ in self.shadow_torches):
            return False
        news, last = self.knowledge(u.pid).news, self.shadow_torches[-1][3] if self.shadow_torches else -math.inf
        return any(("taken", uid) in news and t > last and self._inside_line(x, y) for uid, (x, y, t) in self.taken_at.items())

    def shadow_torch(self, u):
        """The torch a hero bot of an all-bot town places now: a plan item, or None (nothing due, still reckoning, no spare stock)."""
        if not self.bot_village() or self.town_plan < 0 or not self._torch_due(u):
            return None
        store = next(iter(self._known("storehouse")), None)
        if store is None:
            return None
        lights = [[x, y, r, 1] for x, y, r, _lit in self._lights_seen(self.hrows)]
        bxs = fang_light.boxes([row for row, _ in self.hrows.values()])
        self._light_all.set(lights, bxs)
        b = self.buildings.get(store[0])
        dx, dy = b.door if b is not None and b.door else ((store[2] + store[4]) / 2, store[5])
        r = TORCH_DOOR_M
        self.hshadows.want((self._light_all.state, "torch"), (dx - r, dy - r, dx + r, dy + r), self._light_all, self.T_DETECT)
        p = self._torch
        if p is None or p["key"] != self.hshadows.key:
            self._torch = {"key": self.hshadows.key, "door": (dx, dy), "boxes": bxs, "cells": None, "spots": [], "best": []}
            return None
        if p["cells"] is None or p["spots"]:
            return None  # `torch_tick` is at it
        for n, _far, x, y in p["best"]:
            it = ("place", "torch", x, y, True)
            if self._waiting(it):
                continue
            if not self.bot_pays(it):
                return None
            return it
        return None

    def torch_tick(self):
        """Once a tick by day while a torch is due: the shadows by the storehouse, then the spots that would close the largest."""
        p = self._torch
        if p is None or self.phase != "day":
            return
        if self._light_all._todo:
            return self._light_all.step()
        self.hshadows.step()
        if not self.hshadows.ready or p["key"] != self.hshadows.key:
            return None
        if p["cells"] is None:
            dx, dy = p["door"]
            near = [[(i + 0.5, j + 0.5) for i, j in sorted(s) if math.hypot(i + 0.5 - dx, j + 0.5 - dy) <= TORCH_DOOR_M]
                    for s in self.hshadows.shadows]
            p["cells"] = max(near, key=len, default=[])
            if len(p["cells"]) < LURK_M2:
                p["cells"] = []
                return None
            cx, cy = (sum(c[k] for c in p["cells"]) / len(p["cells"]) for k in (0, 1))
            nav, r = self.nav, TORCH_CLOSE_M
            i0, j0 = int((cx - nav.x0) // nav.cell), int((cy - nav.y0) // nav.cell)
            n = int(r // nav.cell) + 1
            mids = [(nav.x0 + (i0 + i + 0.5) * nav.cell, nav.y0 + (j0 + j + 0.5) * nav.cell)
                    for i in range(-n, n + 1) for j in range(-n, n + 1)]  # where a torch can stand: a cell's middle
            p["spots"] = [(x, y) for x, y in mids if math.hypot(x - cx, y - cy) <= r]
            return None
        for _ in range(TORCH_TRIES):
            if not p["spots"]:
                break
            x, y = p["spots"].pop()
            if any(b[0] - 0.5 <= x <= b[2] + 0.5 and b[1] - 0.5 <= y <= b[3] + 0.5 for b in p["boxes"]):
                continue
            tab = fang_light.table(x, y, fang_light.in_reach(x, y, fang_village.LIGHT_R["torch"], p["boxes"]))
            shut = sum(1 for a, b in p["cells"] if (d := math.hypot(a - x, b - y)) <= TORCH_CLOSE_M and
                       fang_light.clear(tab, a - x, b - y, d))
            if shut >= LURK_M2:
                p["best"].append((shut, -math.hypot(x - p["door"][0], y - p["door"][1]), x, y))
            if not p["spots"]:
                p["best"] = sorted(p["best"], reverse=True)[:12]
        return None

    def shadow_torch_placed(self, it):
        p = self._torch
        if p is not None and it[1] == "torch" and any(it[2:4] == b[2:] for b in p["best"]):
            self.shadow_torches.append((self.day, it[2], it[3], self.t))
            self._torch = None
