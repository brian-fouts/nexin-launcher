"""Of Fire and Fang step 7: per-player knowledge (cto K1-K5, H1-H3, NV1-NV2, CL2-CL6, S3, FO3).

One knowledge store per player (`Knowledge`, on top of `base.Sightings`): what that player's own eyes see now (live),
and last-known entries `{id, kind, x, y, z, t, src}` (src: sight, tower, report) that stay as last seen until a newer
sighting replaces them or they expire (owner fog rule 2026-12-18: out-of-sight things stay as last seen, both sides).

- Eyes: a human player sees through their hero, plus every manned watchtower (towers add 15 m, platform eye = box
  top + 1.6 m); a vampire player through their vampire and the creatures they own. Nothing a teammate's character
  sees is copied in: an AI townsperson's sightings reach a player only as a report, when that townsperson comes within
  REPORT_R of the player's hero or of a bell (then every human player hears it), so a report's delay is walk time (K4).
- The alarm bell gives a direction (8 sectors) and nothing else: no x/y in its payload (K4).
- Reveals by touch or attack are per character (CL2): only the touched hero's own player sees through them.
- 3D line of sight (H1/H2): one height model (the map's bilinear ground, building boxes with a top, forest canopy)
  walked in steps of <= half a heightfield cell; walls block ground-to-ground, a tower's platform sees over them.
  Cost (K5): each player's eyes are recomputed every 4th tick (5 Hz at 20 Hz, players spread over the 4 slots), LOS
  results are cached per (viewer cell, target cell, nav version) for 0.2 s, and `rays` counts the LOS walks a tick.
- The missing-person notice (CL6): an AI townsperson nobody of the village has seen for the notice delay while
  expected home is "missing"; the notice holds a name only (never the cause, the killer or a position) and spreads
  like a report: a follower's own hero notices directly (its job giver), the rest go on the storehouse board, carried
  by townspeople who pass the storehouse, read by a hero who stands there, announced by a bell a carrier reaches.
  Hiding the body delays its discovery, not the notice (UD0), and the notice never says a body was hidden.
  A returning townsperson cancels it ("<name> is back").
- Unseen deaths (UD-R1 to R8): the page shows what the village knows. A townsperson who fell unseen is kept in `fell`
  as it was at that moment, and counts as out at work (`away`) in every number, price and list until the village knows:
  its death was seen, its body found, or one living hero was told. For its own hero it stays a follower who takes orders
  until that very player knows (`fallen_followers`). Nobody gets the row of a townsperson out of earshot, living or
  fallen (`in_earshot`, the same shape that decides who hears a death)."""
import copy
import math
from array import array

from . import fang_maps
from .base import Sightings

# --- numbers (cto H1, N11, CL6; the game-designer's step 7 math check) -----------------------------------------------
EYE = {0: 1.7, 1: 1.8, 2: 1.6, 3: 1.2, 4: 1.4, 5: 1.3, 6: 1.6}  # by unit kind: hero, vampire, villager, creature, ...
TOWER_EYE = 1.6  # above the tower's box top (8.2 m)
TOWER_ADD = 15.0  # N11: towers add 15 m
FOREST_SEE = 15.0  # H2: metres of canopy a ray may cross (cto placeholder; game-designer step 7 check)
REPORT_R = 10.0  # K4: a townsperson this close to a hero or a bell tells what it saw (and its news)
SLICES = 4  # K5: a player's eyes every 4th tick (5 Hz)
LOS_TTL = 0.2  # K5: seconds a cached LOS answer holds
MAX_RAYS = 1500  # K5: LOS walks a tick at max load (asserted in T1)
TOWN_RAYS = 60  # LOS walks a tick for townspeople's memories (the rest wait for the next slice)
TOWN_EVERY = 1.0  # a townsperson re-checks a foe it already remembers at most once a second
NOTICE_S = 60.0  # CL6: unseen this long while expected home (dusk / night) = missing (x the speed factor)
NOTICE_DAY_S = fang_maps.RADII["notice_day_s"]  # step 5; by day: past a gather trip's time (x the speed factor)
SCREAM_R = 30.0  # audit 2026-12-20 #1: a hero this close hears a townsperson taken (the command radius)
EAR_PAD = 2.0  # UD-R2: metres added square to each side of the widest play view
EAR_BOX = (53.0, -10.0, 53.0)  # nothing on screen lies beyond this many metres to the side, behind, ahead (hilltops too)
STORE_R = 10.0  # standing this close to the storehouse counts as checking in with the village
MARKERS = 12  # last-known entries in a view (the nearest; the client draws 6)
SECTORS = ("north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west")
NAMES = ("Ada", "Bram", "Cora", "Dirk", "Edda", "Finn", "Greta", "Hugo", "Ilse", "Jan", "Kees", "Lotte", "Maud",
         "Nils", "Oda", "Piet", "Rosa", "Sem", "Tilde", "Ulla", "Vera", "Wim", "Ynke", "Zola", "Anke", "Bert",
         "Dora", "Egon", "Fenna", "Gijs")


def sector(dx, dy) -> int:
    """0..7 clockwise from north (+y is north, the HUD's `bearing`)."""
    a = math.degrees(math.atan2(dx, dy)) % 360
    return int(round(a / 45)) % 8


def _view_shape(cam=fang_maps.CAM, aspect=fang_maps.PLAY_VIEW_ASPECT):
    """The ground a play view of `aspect` shows on level ground, seen from the hero (UD-R2), with EAR_PAD: (the camera's up
    and back, behind, ahead,
    half width at the hero, half width gained per metre ahead). Ahead is up the screen = map +y."""
    up, back = cam["up"], cam["back"]
    n, pitch, half = math.hypot(up, back), math.atan2(up, back), math.radians(cam["fov"] / 2)
    side = math.tan(half) * aspect  # half width per metre of depth; depth = (ahead + back) cos + up sin
    gain = side * back / n
    wide = side * (back * back + up * up) / n
    return (up, back, up / math.tan(pitch + half) - back - EAR_PAD, up / math.tan(pitch - half) - back + EAR_PAD,
            wide + EAR_PAD * math.hypot(1.0, gain), gain)


VIEW_SHAPE = _view_shape()


def in_view_shape(dx, dy, h=0.0) -> bool:
    """Is a spot dx to the right and dy up the screen of the hero, on ground h metres above the hero's, inside the widest
    play view + EAR_PAD?"""
    up, back, near, far, wide, gain = VIEW_SHAPE
    if h >= up - 0.5:
        return False
    k = up / (up - h)
    ahead = (dy + back) * k - back
    return near <= ahead <= far and abs(dx * k) <= wide + gain * ahead


def nth_name(i) -> str:
    """The i-th townsperson's name in a match: the list once, then "Ada 2", "Bram 2", ... (unique to the 60 cap)."""
    n, k = NAMES[i % len(NAMES)], i // len(NAMES)
    return n if k == 0 else f"{n} {k + 1}"


class Knowledge(Sightings):
    """One player's store (K1). `seen[id]` = the last-known entry; `live` = ids its eyes see now (the last update);
    `news` = (kind, uid) -> t for missing / back notices that reached this player."""

    def __init__(self, forget):
        super().__init__(forget)
        self.live: set = set()
        self.news: dict = {}
        self.ear = None  # UD-R2: a fallen hero whose body was hidden: where its player last had it
        self.bell = None  # (t, sector or None): the last bell heard
        self.ev_out, self.ev_tick = None, 0  # what of `ev` last went out as changed, and in which tick (N1c)
        self.ev: dict = {}  # step 8: evidence id -> [id, x10, y10, body 0 / carcass 1, degrees, until] this player found

    def note(self, t, u, src):
        self.saw(u.uid, t, u.x, u.y, kind=u.kind, c=u.code(), src=src,  # N17: the weapon seen (code), K1
                 up=u.post is not None)  # VB1 item 4: on a tower when last seen


class Perception:
    """Mixin for fang.Game: the K1 stores, the LOS model and the CL6 notices."""

    def _perception_init(self):
        f = fang_maps.time_factor(self.speed)
        self.know: dict = {}  # pid -> Knowledge
        self.tmem: dict = {}  # AI townsperson uid -> Sightings of foes it saw (reports)
        self.tower_live: set = set()
        self.los_cache: dict = {}
        self.rays = 0  # LOS walks this tick (K5 counter)
        self.rays_peak = 0
        self.los_hits = 0
        self._pt = 0  # perception ticks
        self._hgrid = None  # nav-cell ground heights (H1), built once
        self._forest = None  # nav cells under canopy
        self._blockers = {}  # nav cell -> trunks, tall props and kit rocks that stop a ray (FM5)
        self._tops = (None, None)  # (key, cell -> top height) of solid buildings
        self.los_ver = 0  # bumps when a box top changes: the LOS cache's version (was the nav version)
        self.vseen: dict = {}  # townsperson uid -> when the village last saw it (CL6)
        self.vseen_at: dict = {}  # townsperson uid -> where the village last saw it (the missing notice's place)
        self.tnames: dict = {}  # townsperson uid -> its name, unique in the match (nth_name, in the order first named)
        self.missing: dict = {}  # uid -> {"t", "x", "y"}: noticed missing (the cause is never stored)
        self.dead_known: set = set()  # townspeople whose death a human saw (no notice: they are known dead)
        # UD-R5: uid -> a copy of the townsperson as it was when it fell unseen. `alive` there: it is what the humans
        # still believe, and orders to it change only this copy. It outlives the body, and goes when all who may ask know.
        self.fell: dict = {}
        self.away: tuple = ()  # those of `fell` the village doesn't know of yet, by uid
        self._spots = (-1, {})  # (the sight pass, body and spot -> does somebody of the village see it)
        self._fell_free = False  # a hero fell: its followers in `fell` are let go with the living ones
        self.board: dict = {}  # (kind, uid) -> t: the storehouse board's news
        self.news_carry: dict = {}  # townsperson uid -> {(kind, uid): t} news it carries
        self.know_forget = (fang_maps.DAY_S + fang_maps.NIGHT_S) * f

    def knowledge(self, pid):
        k = self.know.get(pid)
        if k is None:
            k = self.know[pid] = Knowledge(self.know_forget)
        return k

    # ------------------------------------------------------------ heights and line of sight (H1, H2)
    def _los_model(self):
        nav = self.nav
        if self._hgrid is None:
            g = array("f", [0.0]) * (nav.w * nav.h)
            for j in range(nav.h):
                y = nav.y0 + (j + 0.5) * nav.cell
                for i in range(nav.w):
                    g[j * nav.w + i] = fang_maps.ground(self.m, nav.x0 + (i + 0.5) * nav.cell, y)
            self._hgrid = g
            forest = set()
            for cx, cy, r in self.m.get("canopy", ()):
                i0, i1 = int((cx - r - nav.x0) // nav.cell), int((cx + r - nav.x0) // nav.cell)
                j0, j1 = int((cy - r - nav.y0) // nav.cell), int((cy + r - nav.y0) // nav.cell)
                for j in range(max(0, j0), min(nav.h, j1 + 1)):
                    for i in range(max(0, i0), min(nav.w, i1 + 1)):
                        if math.hypot(nav.x0 + (i + 0.5) * nav.cell - cx, nav.y0 + (j + 0.5) * nav.cell - cy) <= r:
                            forest.add(j * nav.w + i)
            self._forest = forest
            self._blockers = self._sight_blockers()
        key = (nav.nav_version, self.static_version)
        if self._tops[0] != key:
            from .fang_village import BOX
            tops = {}
            for b in self.buildings.values():
                box = BOX.get(b.kind)
                if box is None or not b.done:
                    continue
                i0, i1 = int((b.x0 - nav.x0) // nav.cell), int((b.x1 - 1e-6 - nav.x0) // nav.cell)
                j0, j1 = int((b.y0 - nav.y0) // nav.cell), int((b.y1 - 1e-6 - nav.y0) // nav.cell)
                for j in range(max(0, j0), min(nav.h, j1 + 1)):
                    for i in range(max(0, i0), min(nav.w, i1 + 1)):
                        k = j * nav.w + i
                        top = self._hgrid[k] + box[2]
                        if tops.get(k, -1e9) < top:
                            tops[k] = top
            if tops != self._tops[1]:  # step 5: a nav bump that moved no box keeps the cached answers (RV6 p99)
                self.los_ver += 1
                self.los_cache.clear()
            self._tops = (key, tops)
        return self._hgrid, self._tops[1], self._forest

    def _sight_blockers(self):
        """FM5: nav cell -> the solid things in it that stop a ray, from the scenery table (fang_scenery.blocks_sight:
        boulder / ruin stub over 1.6 m, round bush over 1.2 m), the code-built trees' trunks (full height, the
        foot radius fang_village.trunk_radius) and the kit rocks / ruin (the map's rock / ruin occluders, the fitted
        ellipse up to their h). Entries: ("c", x, y, r, top) a circle, ("p", row, top) a prop's footprint,
        ("e", x, y, rx, ry, top) an ellipse; top = metres above the ground there."""
        from . import fang_crowns, fang_scenery
        from .fang_village import TRUNK, TREE_SINK, trunk_radius
        nav = self.nav
        out: dict = {}

        def add(x0, y0, x1, y1, entry):
            i0, i1 = int((x0 - nav.x0) // nav.cell), int((x1 - nav.x0) // nav.cell)
            j0, j1 = int((y0 - nav.y0) // nav.cell), int((y1 - nav.y0) // nav.cell)
            for j in range(max(0, j0), min(nav.h, j1 + 1)):
                for i in range(max(0, i0), min(nav.w, i1 + 1)):
                    out.setdefault(j * nav.w + i, []).append(entry)

        for x, y, sc in self.m.get("trees", ()):
            kind = fang_crowns.tree_kind(x, y)
            r = trunk_radius(kind, sc, 0.0)
            top = TRUNK[kind][2] * sc - TREE_SINK
            add(x - r, y - r, x + r, y + r, ("c", x, y, r, top))
        for row in self.m.get("scenery", ()):
            if not fang_scenery.blocks_sight(row):
                continue
            f = fang_scenery.footprint(row)
            top = fang_scenery.height(row)
            if f[0] == "circle":
                add(f[1] - f[3], f[2] - f[3], f[1] + f[3], f[2] + f[3], ("c", f[1], f[2], f[3], top))
            else:
                rr = math.hypot(f[3], f[4])
                add(f[1] - rr, f[2] - rr, f[1] + rr, f[2] + rr, ("p", row, top))
        for i, o in enumerate(self.m.get("occluders", ())):
            if o["kind"] in ("rock", "ruin"):
                if o["kind"] == "rock":
                    ex, ey, rx, ry = fang_crowns.rock_footprint(i, o)
                else:
                    ex, ey = (o["x0"] + o["x1"]) / 2, (o["y0"] + o["y1"]) / 2
                    rx, ry = (o["x1"] - o["x0"]) / 2, (o["y1"] - o["y0"]) / 2
                add(ex - rx, ey - ry, ex + rx, ey + ry, ("e", ex, ey, rx, ry, o["h"]))
        return {k: tuple(v) for k, v in out.items()}

    @staticmethod
    def _blocker_hits(b, ax, ay, az, dx, dy, dz, d, skip_a, skip_b, ground):
        """Does the ray (a + t (dx, dy, dz), t in 0..1, length d in plan) pass through blocker `b` below its top?"""
        if b[0] == "c":
            _, cx, cy, r, top = b
            # the plan segment's closest approach to the circle's centre; the chord's z range against ground + top
            dd = dx * dx + dy * dy
            t = max(0.0, min(1.0, ((cx - ax) * dx + (cy - ay) * dy) / dd)) if dd else 0.0
            px, py = ax + dx * t, ay + dy * t
            miss2 = (px - cx) ** 2 + (py - cy) ** 2
            if miss2 > r * r:
                return False
            half = math.sqrt(max(0.0, r * r - miss2)) / d if d else 0.0
            lo, hi = max(t - half, skip_a / d), min(t + half, 1.0 - skip_b / d)
            if lo > hi:
                return False
            zt = ground(cx, cy) + top
            return min(az + dz * lo, az + dz * hi) < zt
        # a prop box or a rock ellipse: samples every 0.25 m across its extent
        if b[0] == "p":
            from . import fang_scenery
            row, top = b[1], b[2]
            f = fang_scenery.footprint(row)
            cx, cy, rr = f[1], f[2], math.hypot(f[3], f[4])
            inside = lambda x, y: fang_scenery.covers(row, x, y)
        else:
            _, cx, cy, rx, ry, top = b
            rr = max(rx, ry)
            inside = lambda x, y: ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0
        dd = dx * dx + dy * dy
        t = max(0.0, min(1.0, ((cx - ax) * dx + (cy - ay) * dy) / dd)) if dd else 0.0
        span = rr / d if d else 0.0
        lo, hi = max(t - span, skip_a / d), min(t + span, 1.0 - skip_b / d)
        if lo > hi:
            return False
        n = max(1, int((hi - lo) * d / 0.25))
        zt = ground(cx, cy) + top
        for s in range(n + 1):
            f = lo + (hi - lo) * s / n
            if inside(ax + dx * f, ay + dy * f) and az + dz * f < zt:
                return True
        return False

    def ground_at(self, x, y):
        return fang_maps.ground(self.m, x, y)

    def los(self, ax, ay, az, bx, by, bz, skip_a=0.75, skip_b=0.75):
        """H2: is the segment from (ax, ay, az) to (bx, by, bz) clear? Walked in steps <= half a heightfield cell;
        blocked by ground above it, a building box whose top is above it, or more than FOREST_SEE m of canopy. The
        first `skip_a` and last `skip_b` metres are the viewer's and target's own spots."""
        hg, tops, forest = self._los_model()
        self.rays += 1
        nav = self.nav
        dx, dy = bx - ax, by - ay
        d = math.hypot(dx, dy)
        if d <= skip_a + skip_b:
            return True
        hf = self.m["height"]
        step = min(nav.cell, self.m["world"][0] / (hf["n"] - 1)) / 2  # <= half a heightfield cell (and a nav cell)
        n = int(d / step) + 1
        inv = 1.0 / n
        x0, y0, c, w, h = nav.x0, nav.y0, nav.cell, nav.w, nav.h
        wood = 0.0
        seg = d * inv
        blockers = self._blockers
        tested = None
        # step 5: the samples between the skips only, positions stepped, and a sample in the same nav cell as the one
        # before reuses that cell's ground / top / canopy (every test is per nav cell; same answers, fewer lookups)
        s0 = max(1, math.ceil(skip_a / seg - 1e-9))
        s1 = min(n - 1, math.floor((d - skip_b) / seg + 1e-9))
        ddx, ddy, ddz = dx * inv, dy * inv, (bz - az) * inv
        px, py, z = ax - x0 + ddx * (s0 - 1), ay - y0 + ddy * (s0 - 1), az + ddz * (s0 - 1)
        last = -2
        hk = topk = None
        fk = False
        for _s in range(s0, s1 + 1):
            px += ddx
            py += ddy
            z += ddz
            i = int(px // c)
            j = int(py // c)
            if i < 0 or j < 0 or i >= w or j >= h:
                last = -2
                continue
            k = j * w + i
            if k != last:
                last = k
                hk = hg[k]
                topk = tops.get(k)
                fk = k in forest
                bl = blockers.get(k)
                if bl is not None:
                    if tested is None:
                        tested = set()
                    for b in bl:
                        if id(b) in tested:
                            continue
                        tested.add(id(b))
                        if self._blocker_hits(b, ax, ay, az, dx, dy, bz - az, d, skip_a, skip_b, self._ground_fn):
                            return False
            if hk > z or (topk is not None and topk > z):
                return False
            if fk:
                wood += seg
                if wood > FOREST_SEE:
                    return False
        return True

    def _ground_fn(self, x, y):
        return self._hgrid_at(x, y)

    def eye_z(self, u):
        return self._hgrid_at(u.x, u.y) + EYE.get(u.kind, 1.6)

    def _hgrid_at(self, x, y):
        hg = self._los_model()[0]
        nav = self.nav
        i = min(nav.w - 1, max(0, int((x - nav.x0) // nav.cell)))
        j = min(nav.h - 1, max(0, int((y - nav.y0) // nav.cell)))
        return hg[j * nav.w + i]

    def _los_cached(self, key, ax, ay, az, bx, by, bz, skip_a=0.75):
        """K5: LOS per (viewer cell, target cell, nav version) for LOS_TTL s."""
        hit = self.los_cache.get(key)
        if hit is not None and self.t - hit[0] <= LOS_TTL:
            self.los_hits += 1
            return hit[1]
        ok = self.los(ax, ay, az, bx, by, bz, skip_a)
        self.los_cache[key] = (self.t, ok)
        return ok

    def unit_los(self, eye, t):
        nav = self.nav
        self._los_model()  # los_ver up to date
        key = (nav.cell_of(eye.x, eye.y), nav.cell_of(t.x, t.y), self.los_ver, eye.kind == self.VAMPIRE)
        bz = self._hgrid_at(t.x, t.y) + EYE.get(t.kind, 1.6) / 2  # eye to the target's centre (H2)
        return self._los_cached(key, eye.x, eye.y, self.eye_z(eye), t.x, t.y, bz)

    def spot_seen(self, eye, x, y) -> bool:
        """The ground at x, y is in this unit's range and line of sight."""
        r = self.creature_sight(eye) if eye.kind == self.CREATURE else self.sight_range(eye.side)
        if (eye.x - x) ** 2 + (eye.y - y) ** 2 > r * r:
            return False
        self._los_model()
        key = (self.nav.cell_of(eye.x, eye.y), ("spot", x, y), self.los_ver, eye.kind == self.VAMPIRE)
        return self._los_cached(key, eye.x, eye.y, self.eye_z(eye), x, y, self._hgrid_at(x, y) + 0.8)

    def tower_los(self, b, t):
        self._los_model()
        key = (("tower", b.bid), self.nav.cell_of(t.x, t.y), self.los_ver)
        from .fang_village import BOX
        az = self._hgrid_at(b.cx, b.cy) + BOX["tower"][2] + TOWER_EYE
        bz = self._hgrid_at(t.x, t.y) + EYE.get(t.kind, 1.6) / 2
        return self._los_cached(key, b.cx, b.cy, az, t.x, t.y, bz, skip_a=3.2)  # out of its own 3 x 3 m box (its 2 m nav cells)

    # ------------------------------------------------------------ who sees what (NV1, CL2, H3)
    def _reach_ok(self, side, x, y, t, add=0.0):
        """The range + light rule from a spot of `side` (no LOS): humans see a vampire only lit enough (CL2)."""
        d2 = (x - t.x) ** 2 + (y - t.y) ** 2
        if side == self.HUMANS_SIDE and t.kind == self.VAMPIRE and t.light < self.T_DETECT:
            return False
        r = max(self.sight_range(side), self.sight_range(side, t.lit)) + add
        return d2 <= r * r

    def eyes(self, pid):
        """The units a player sees through: their hero / vampire, and (vampires) the creatures they own."""
        uid = self.by_pid.get(pid)
        me = self.units.get(uid) if uid is not None else None
        if me is None or not me.alive:
            return []
        out = [me]
        if me.side == self.VAMPIRES_SIDE:
            out += [c for c in self.units.values() if c.alive and c.kind == self.CREATURE and c.pid == pid]
        return out

    def towers(self):
        return [b for b in self.buildings.values() if b.kind == "tower" and b.done and b.post is not None
                and (p := self.units.get(b.post)) is not None and p.alive]

    def _eye_sees(self, eye, t):
        """Unit eye -> target, range/light/reveal only (the per-tick recheck; LOS comes from the last update)."""
        return self.sees(eye, t) or (self.revealed(eye, t) and
                                     (eye.x - t.x) ** 2 + (eye.y - t.y) ** 2 <= self.REVEAL_RANGE ** 2)

    def _update_player(self, pid):
        k = self.knowledge(pid)
        eyes = self.eyes(pid)
        live = set()
        if eyes:
            side = eyes[0].side
            for eye in eyes:
                reach = max(self.sight_range(side), self.sight_range(side, True))
                if eye.kind == self.CREATURE:
                    reach = max(reach, self.creature_sight(eye))
                if side == self.HUMANS_SIDE and self.reveals.get(eye.uid):  # CL2: only while it holds a reveal
                    reach = max(reach, self.REVEAL_RANGE)
                ex, ey, r2 = eye.x, eye.y, reach * reach
                for t in self.near(ex, ey, reach):
                    if t.side == side or not t.alive or t.uid in live or (t.x - ex) ** 2 + (t.y - ey) ** 2 > r2:
                        continue
                    if self._eye_sees(eye, t) and self.unit_los(eye, t):
                        live.add(t.uid)
                        k.note(self.t, t, "sight")
        k.live = live
        if eyes and (side == self.VAMPIRES_SIDE or pid in self.bots and not self.bot_village()):
            self._see_fires(eyes)
        if eyes and self.evidence:
            self.find_evidence(pid, k, eyes)  # step 8 (N11, K2)

    def _update_towers(self):
        live = set()
        side = self.HUMANS_SIDE
        towers = self.towers()
        for b in towers:
            reach = max(self.sight_range(side), self.sight_range(side, True)) + TOWER_ADD
            for t in self.near(b.cx, b.cy, reach):
                if t.side == side or not t.alive or t.uid in live:
                    continue
                if self._reach_ok(side, b.cx, b.cy, t, TOWER_ADD) and self.tower_los(b, t):
                    live.add(t.uid)
        self.tower_live = live
        if live:
            for pid, uid in self.by_pid.items():
                u = self.units.get(uid)
                if u is not None and u.side == side:
                    k = self.knowledge(pid)
                    for i in live:
                        k.note(self.t, self.units[i], "tower")

    def live_ids(self, pid):
        """Ids a player's view holds live now: the last update's sightings that still pass the range / light rule
        from one of its eyes (or a manned tower) this tick, so a target that just stepped out of sight is gone."""
        uid = self.by_pid.get(pid)
        me = self.units.get(uid) if uid is not None else None
        if me is None:
            return set()
        k = self.knowledge(pid)
        eyes = self.eyes(pid)
        out = set()
        for i in k.live:
            t = self.units.get(i)
            if t is not None and t.alive and any(self._eye_sees(e, t) for e in eyes):
                out.add(i)
        for i, until in self.reveals.get(me.uid, {}).items():  # CL2: touched / attacked: this hero, now, no slice wait
            t = self.units.get(i)
            if until > self.t and t is not None and t.alive and \
                    (t.x - me.x) ** 2 + (t.y - me.y) ** 2 <= self.REVEAL_RANGE ** 2:
                out.add(i)
        if me.side == self.HUMANS_SIDE and self.tower_live:
            towers = self.towers()
            for i in self.tower_live:
                t = self.units.get(i)
                if t is not None and t.alive and any(self._reach_ok(me.side, b.cx, b.cy, t, TOWER_ADD) for b in towers):
                    out.add(i)
        return out

    def markers(self, pid, live):
        """Last-known entries (K1) for the view: enemy vampires for humans, heroes / townspeople for vampires; the
        nearest MARKERS, [id, kind, x, y, seconds ago]. Never one for a live id."""
        uid = self.by_pid.get(pid)
        me = self.units.get(uid) if uid is not None else None
        if me is None:
            return []
        want = (self.VAMPIRE,) if me.side == self.HUMANS_SIDE else (self.HERO, self.VILLAGER, self.SOLDIER)
        k = self.knowledge(pid)
        rows = []
        for i, m in k.fresh(self.t):
            if i in live or m["kind"] not in want:
                continue
            rows.append((math.hypot(m["x"] - me.x, m["y"] - me.y), [i, m["kind"], round(m["x"], 1), round(m["y"], 1),
                                                                     round(self.t - m["t"], 1)]))
        rows.sort(key=lambda r: r[0])
        return [r for _, r in rows[:MARKERS]]

    # ------------------------------------------------------------ townspeople: memories, reports, notices (K4, CL6)
    def _townsfolk(self):
        return [u for u in self.units.values() if u.side == self.HUMANS_SIDE and u.pid is None
                and u.kind in (self.VILLAGER, self.SOLDIER)]

    def _town_sightings(self, slot):
        """Townspeople remember the foes they see (sight rule + LOS), a slice of the foes a tick, each pair at most
        once a TOWN_EVERY s, at most TOWN_RAYS LOS walks a tick."""
        H = self.HUMANS_SIDE
        cand = set(self.seen[H])
        for o, ids in self.private.items():
            cand |= ids
        budget = self.rays + TOWN_RAYS
        for i in cand:
            if i % SLICES != slot:
                continue
            t = self.units.get(i)
            if t is None or not t.alive or t.side == H or t.kind not in (self.VAMPIRE, self.CREATURE):
                continue
            for v in self.near(t.x, t.y, max(self.sight_range(H), self.sight_range(H, True), self.REVEAL_RANGE)):
                if v.side != H or v.pid is not None or not v.alive:
                    continue
                mem = self.tmem.get(v.uid)
                m = mem.seen.get(i) if mem is not None else None
                if m is not None and self.t - m["t"] < TOWN_EVERY * self._f():
                    continue
                if not self._eye_sees(v, t):
                    continue
                if self.rays >= budget:
                    return
                if self.unit_los(v, t):
                    if mem is None:
                        mem = self.tmem[v.uid] = Sightings(self.know_forget)
                    mem.saw(i, self.t, t.x, t.y, kind=t.kind, src="report")

    def _report_to(self, v, pids):
        """Townsperson v tells what it remembers and its news to these players (a report: K4)."""
        mem = self.tmem.get(v.uid)
        news = self.news_carry.get(v.uid)
        for pid in pids:
            k = self.knowledge(pid)
            if mem is not None:
                for i, m in list(mem.seen.items()):
                    if self.t - m["t"] > self.know_forget:
                        del mem.seen[i]
                        continue
                    have = k.seen.get(i)
                    if have is not None and have["t"] >= m["t"]:
                        continue
                    k.saw(i, m["t"], m["x"], m["y"], kind=m["kind"], src="report")
                    if i not in k.live:
                        self.emit("report", to=pid, n=self.name_of(v.uid), kind=m["kind"], u=i,
                                  ago=round(self.t - m["t"]), at=self.place_name(m["x"], m["y"]))
            if news:
                self._tell(pid, news)

    def name_of(self, uid) -> str:
        n = self.tnames.get(uid)
        if n is None:
            n = self.tnames[uid] = nth_name(len(self.tnames))
        return n

    def place_name(self, x, y):
        """A report's place words (game-designer wording): near a nest area, in the village, or a bearing from it."""
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        # step 5 (90 m map): the lit village (fang_maps.LIT_R_MAX) first, then 15 m round a nest spot (were 45 / 40 m)
        if math.hypot(x - vx, y - vy) <= fang_maps.LIT_R_MAX:
            return "in the village"
        best = None
        for a in self.m.get("nest_areas", ()):
            for s in a["spots"]:
                d = math.hypot(s["x"] - x, s["y"] - y)
                if d <= 15 and (best is None or d < best[0]):
                    best = (d, a["name"])
        if best is not None:
            return f"near the {best[1]}"
        return f"{SECTORS[sector(x - vx, y - vy)]} of the village"

    def _tell(self, pid, news):
        k = self.knowledge(pid)
        for (kind, uid), t in sorted(news.items(), key=lambda kv: kv[1]):
            if k.news.get((kind, uid), -1e18) >= t:
                continue
            if kind == "missing":
                back = k.news.get(("back", uid))
                if back is not None and back >= t:
                    continue
                k.news[(kind, uid)] = t
                if ("taken", uid) in k.news:
                    continue  # #1: this player already heard it was taken (no "missing" after "taken")
                at = self.missing.get(uid, {}).get("at")
                self.emit("missing", to=pid, n=self.name_of(uid), **({"at": at} if at else {}), **self._titled(uid))
                if uid in self.fell and t < self.fell[uid].fell_t:
                    continue  # an old notice, from when it lived: it would have come all the same
                if self._any_up((pid,)):
                    self._village_learns(uid)
                else:
                    self._fell_drop(uid)
            else:  # back: only to someone who heard it was missing
                k.news[(kind, uid)] = t
                if ("missing", uid) in k.news:
                    self.emit("back", to=pid, n=self.name_of(uid))

    def _store(self):
        """The village's storehouse spot (the nearest done one to the village; else the village), cached per static version."""
        c = getattr(self, "_store_c", None)
        if c is not None and c[0] == self.static_version:
            return c[1]
        best = None
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        for b in self.buildings.values():
            if b.kind == "storehouse" and b.done:
                d = math.hypot(b.cx - vx, b.cy - vy)
                if best is None or d < best[0]:
                    best = (d, b)
        spot = (best[1].cx, best[1].cy) if best else (vx, vy)
        self._store_c = (self.static_version, spot)
        return spot

    def _human_pids(self):
        return [pid for pid, uid in self.by_pid.items()
                if (u := self.units.get(uid)) is not None and u.side == self.HUMANS_SIDE]

    def _reports(self, slot):
        """K4: townspeople within REPORT_R of a hero (that player) or a bell (every human player) report; a hero at
        the storehouse reads its board; townspeople passing it pick the board's news up."""
        H = self.HUMANS_SIDE
        sx, sy = self._store()
        if self.board:
            for v in self.near(sx, sy, STORE_R):
                if v.side == H and v.pid is None and v.alive and math.hypot(v.x - sx, v.y - sy) <= STORE_R:
                    c = self.news_carry.setdefault(v.uid, {})
                    for key, t in self.board.items():
                        if c.get(key, -1e18) < t:
                            c[key] = t
        for i, (pid, uid) in enumerate(sorted(self.by_pid.items())):
            if i % SLICES != slot:
                continue
            hero = self.units.get(uid)
            if hero is None or not hero.alive or hero.side != H:
                continue
            for v in self.near(hero.x, hero.y, REPORT_R):
                if v.side == H and v.pid is None and v.alive and (v.uid in self.tmem or v.uid in self.news_carry) \
                        and math.hypot(v.x - hero.x, v.y - hero.y) <= REPORT_R:
                    self._report_to(v, [pid])
            if self.board and math.hypot(hero.x - sx, hero.y - sy) <= STORE_R:
                self._tell(pid, self.board)
        if slot == 0:
            bells = [b for b in self.buildings.values() if b.kind == "bell" and b.done]
            if bells and (self.tmem or self.news_carry):
                pids = self._human_pids()
                for b in bells:
                    for v in self.near(b.cx, b.cy, REPORT_R):
                        if v.side == H and v.pid is None and v.alive and (v.uid in self.tmem or v.uid in self.news_carry) \
                                and math.hypot(v.x - b.cx, v.y - b.cy) <= REPORT_R:
                            self._report_to(v, pids)

    def _village_sees(self, u, store=True):
        """CL6: does anyone of the village see townsperson u now (another human in sight, or u at the storehouse)?"""
        sx, sy = self._store()
        if store and (u.x - sx) ** 2 + (u.y - sy) ** 2 <= STORE_R ** 2:
            return True
        for o in self.near(u.x, u.y, max(self.sight_range(self.HUMANS_SIDE), self.sight_range(self.HUMANS_SIDE, True))):
            if o is not u and o.alive and o.side == self.HUMANS_SIDE and self.sees(o, u):
                return True
        return False

    def _notices(self):
        """CL6, once every SLICES ticks: last seen by the village, missing after the delay, back when seen again."""
        f = self._f()
        home = self.phase != "day"
        delay = (NOTICE_S if home else NOTICE_DAY_S) * f
        folk = [u for u in self._townsfolk() if u.alive]
        if self.fell:  # UD0: hiding a body delays its discovery, never the notice; by uid, so the order tells nothing
            folk = sorted(folk + list(self.fell.values()), key=lambda u: u.uid)
        for u in folk:
            self.name_of(u.uid)  # named in the order the village first counts them
            last = self.vseen.get(u.uid)
            if u.uid not in self.fell:
                if last is None or self._village_sees(u):
                    self.vseen[u.uid] = self.t
                    # where the village saw it; a townsperson first counted out of sight counts from the storehouse
                    self.vseen_at[u.uid] = (u.x, u.y) if last is not None or self._village_sees(u) else self._store()
                    if u.uid in self.missing:
                        self._news(u, "back")
                    continue
            if self._missed(u.uid) or u.uid in self.dead_known:
                continue
            if u.uid in self.missing:  # it was missed while it lived and fell since: that is news again, in its time
                last = max(last, u.fell_t)
            body = self.units.get(u.uid) if u.uid in self.fell else None
            if body is not None and self._village_sees(body, store=False):  # its body found: known dead, not missing
                self.dead_known.add(u.uid)
                self._taken(body, self._human_pids(), found=True)  # #1: every human player hears it was found
                self._village_learns(u.uid)
                continue
            if self.t - last >= delay:
                self._news(u, "missing")
                self._fell_drop(u.uid)
        # a body cleaned up: what was known stays known
        for uid in [i for i in self.vseen if i not in self.units and (i not in self.fell or self._missed(i))]:
            del self.vseen[uid]
            if uid not in self.missing:  # a hero bot told later still searches the place the notice names
                self.vseen_at.pop(uid, None)

    def _missed(self, uid) -> bool:
        """Is there a missing notice of uid that still counts: for who fell unseen since, one from then or later?"""
        m, f = self.missing.get(uid), self.fell.get(uid)
        return m is not None and (f is None or m["t"] >= f.fell_t)

    def _news(self, u, kind):
        """A notice is born: a follower's hero notices it (its job giver), else the storehouse board holds it."""
        key = (kind, u.uid)
        if kind == "missing":
            seen = self.vseen_at.get(u.uid)  # where the village last saw it, never where it is (K2)
            self.missing[u.uid] = {"t": self.t, "at": self.place_name(*seen) if seen else None}
            self.board.pop(("back", u.uid), None)
        else:
            self.missing.pop(u.uid, None)
            self.board.pop(("missing", u.uid), None)
            self.news_carry.setdefault(u.uid, {})[key] = self.t  # it tells of its own return
        hero = self.units.get(u.leader) if u.leader is not None else None
        if kind == "missing" and hero is not None and hero.pid is not None and hero.alive:
            self._tell(hero.pid, {key: self.t})
        self.board[key] = self.t

    def on_town_death(self, u, was=None):
        """kill() calls this for a townsperson: a death some other human sees is known at once (no notice). `was`: u as it
        was a moment before (UD-R5)."""
        if u.side != self.HUMANS_SIDE or u.pid is not None:
            return
        for o in self.near(u.x, u.y, max(self.sight_range(self.HUMANS_SIDE), self.sight_range(self.HUMANS_SIDE, True))):
            if o is not u and o.alive and o.side == self.HUMANS_SIDE and self.sees(o, u):
                self.dead_known.add(u.uid)
                self._taken(u, self._human_pids())  # seen: the village knows at once, every human player hears
                return
        if was is not None and not self.result:
            self.fell[u.uid] = was
            was.fell_t = self.t
            self.vseen.setdefault(u.uid, self.t)  # fallen before it was ever counted: it is missed as well
            self.vseen_at.setdefault(u.uid, self._store())
            self._fell_changed()
        # audit 2026-12-20 #1: nobody saw it, but a hero in earshot hears the scream (that player only, K1)
        self._taken(u, [pid for pid in self._human_pids() if self._hears(pid, u.x, u.y)])

    # ------------------------------------------------------------ unseen deaths (UD-R1 to R6)
    def in_earshot(self, cx, cy, x, y) -> bool:
        """UD-R2: is x, y within SCREAM_R of a hero at cx, cy, or inside the widest play view + EAR_PAD there, ground heights
        counted? The one answer to who hears a townsperson fall and whose row a player gets."""
        dx, dy = x - cx, y - cy
        if dx * dx + dy * dy <= SCREAM_R * SCREAM_R:
            return True
        side, behind, ahead = EAR_BOX
        if not (-side <= dx <= side and behind <= dy <= ahead):
            return False
        hg, nav = self._hgrid or self._los_model()[0], self.nav
        c, w, x0, y0 = nav.cell, nav.w, nav.x0, nav.y0
        i, j = min(w - 1, max(0, int((x - x0) // c))), min(nav.h - 1, max(0, int((y - y0) // c)))
        ci, cj = min(w - 1, max(0, int((cx - x0) // c))), min(nav.h - 1, max(0, int((cy - y0) // c)))
        return in_view_shape(dx, dy, hg[j * w + i] - hg[cj * w + ci])

    def ear_of(self, me):
        """Where hero `me` hears from: itself; once fallen the last spot of its body its player was sent, where that
        player's camera stands. Never the body's true place: a vampire may have dragged it since."""
        if me.alive:
            return me.x, me.y
        if me.hidden:
            return self.knowledge(me.pid).ear or (me.x, me.y)
        return self._body_spot(me)

    @staticmethod
    def _body_spot(b):
        """Where the humans have body b: where they last saw it while an unseen vampire works on it."""
        return (b.hrow[2] / 10, b.hrow[3] / 10) if b.hrow else (round(b.x, 1), round(b.y, 1))

    def _hears(self, pid, x, y) -> bool:
        """Does this human player hear a townsperson taken at x, y? A fallen person too, for its page and line alone."""
        h = self.units.get(self.by_pid.get(pid))
        if h is None or pid in self.bots and not h.alive:
            return False
        return self.in_earshot(*self.ear_of(h), x, y)

    def body_shown(self, pid, b) -> bool:
        """UD-R3: may this player's page show the fallen townsperson b? It heard it fall or was told it was found, or
        somebody of the village sees the spot now. Never for a missing notice."""
        if b.hrow != [] and ("taken", b.uid) in self.knowledge(pid).news:
            return True
        if self._spots[0] != self.sight_no:  # one look a sight pass for all the players
            self._spots = (self.sight_no, {})
        at = b.uid, *self._body_spot(b)
        seen = self._spots[1].get(at)
        if seen is None:
            seen = self._spots[1][at] = self._side_sees_spot(self.ugrid, self.HUMANS_SIDE, at[1], at[2])
        return seen

    def _fell_changed(self):
        self.away = tuple(f for uid, f in sorted(self.fell.items())
                          if uid not in self.dead_known and not f.told) if self.fell else ()

    def _village_learns(self, uid):
        """The village knows now that uid is gone: it leaves every count and list, and its orders end, on every page in the
        same view (UD-R5)."""
        f = self.fell.get(uid)
        if f is not None and not f.told:
            f.told = True
            self._place_empties(f)
            self._lists_lose(f)
            self._fell_changed()
        self._fell_drop(uid)

    def starve(self, u):
        """Human or copy u starves at dawn. The dawn's line counts it, so the village knows who; the notice comes in its
        time, the same for one who lay dead already."""
        f = self.fell.get(u.uid)
        if f is None:
            self.kill(u.uid)
        else:
            if not self._missed(u.uid):
                f.fell_t = self.t
            self._taken(f, [pid for pid in self._human_pids() if self._hears(pid, f.x, f.y)])
        self._village_learns(u.uid)

    def _fell_drop(self, uid):
        """Forget the copy of uid once nobody can ask for it: found, or missed with the village and its own hero told."""
        f = self.fell.get(uid)
        if f is None:
            return
        if uid not in self.dead_known:
            hero = self.units.get(f.leader) if f.leader is not None else None
            if not self._missed(uid) or not f.told or \
                    hero is not None and hero.pid is not None and not self.death_known_to(hero.pid, uid):
                return
        del self.fell[uid]
        self._fell_changed()

    def fallen_followers(self, hero):
        """The followers of `hero` who fell and whose player hasn't learned of it: to that player they follow still."""
        if not self.fell or hero.pid is None:
            return []
        return [f for uid, f in sorted(self.fell.items()) if f.leader == hero.uid and not self.death_known_to(hero.pid, uid)]

    def believed(self, uid):
        """Townsperson uid as the player it follows believes it: the living one, the copy of a fallen one until that
        player knows, else None."""
        v = self.units.get(uid)
        if v is not None and v.alive:
            return v
        f = self.fell.get(uid)
        hero = self.units.get(f.leader) if f is not None and f.leader is not None else None
        if hero is None or hero.pid is None or self.death_known_to(hero.pid, uid):
            return None
        return f

    def _fell_heroless(self):
        """A hero fell: who only follows it stands still from the next tick on, as the living ones do (`_villager`)."""
        self._fell_free = False
        for uid, f in list(self.fell.items()):
            hero = self.units.get(f.leader) if f.leader is not None else None
            if f.job and f.job[0] == "follow" and (hero is None or not hero.alive):
                f.leader, f.errands, f.fsteer = None, [], None
                f.job = ("hold", f.x, f.y)
                self._fell_drop(uid)

    def _taken(self, u, pids, found=False):
        """Audit 2026-12-20 #1: tell these players that townsperson u is dead (fx "taken": its name, the place word of
        where it fell, `f` 1 when its body was found later), once per player. A player told this never gets its
        missing notice (death_known_to holds)."""
        if not pids:
            return
        at = self.place_name(u.x, u.y)
        self.taken_at[u.uid] = (u.x, u.y, self.t)
        for pid in pids:
            k = self.knowledge(pid)
            if ("taken", u.uid) in k.news:
                continue
            k.news[("taken", u.uid)] = self.t
            self.emit("taken", to=pid, n=self.name_of(u.uid), at=at, **({"f": 1} if found else {}), **self._titled(u.uid))
        if self._any_up(pids):
            self._village_learns(u.uid)

    def _any_up(self, pids):
        """Is one of these players' heroes alive? What a fallen one alone hears, the village doesn't know."""
        return any((h := self.units.get(self.by_pid.get(pid))) is not None and h.alive for pid in pids)

    def _titled(self, uid):
        """VS-R11: `c`, the title code of the townsperson a notice names, if it has one. Every
        human player was sent it (`ti`) while it lived."""
        c = self.titles.get(uid)
        return {"c": c} if c else {}

    def death_known_to(self, pid, uid) -> bool:
        """FO3: has this player learned that townsperson uid is gone (seen dead, or the missing notice reached them)?"""
        if uid in self.dead_known:
            return True
        k = self.know.get(pid)
        if k is None:
            return False
        t, f = k.news.get(("missing", uid)), self.fell.get(uid)
        return ("taken", uid) in k.news or t is not None and (f is None or t >= f.fell_t)

    def lost_count(self, hero):
        """FO3: fallen followers of this hero its player has not learned of yet (still counted)."""
        if hero.pid is None:
            return 0
        return len(self.fallen_followers(hero))

    # ------------------------------------------------------------ the bell (K4: direction only)
    def bell_heard(self, b, foe=None):
        """Every human player whose hero is within BELL_HEAR hears it: the bell's id (the village's own building) and
        a sector toward the foe, never a position."""
        from .fang_village import BELL_HEAR
        d = sector(foe.x - b.cx, foe.y - b.cy) if foe is not None else None
        for pid in self._human_pids():
            hero = self.units[self.by_pid[pid]]
            if not hero.alive or math.hypot(hero.x - b.cx, hero.y - b.cy) > BELL_HEAR:
                continue
            self.knowledge(pid).bell = (self.t, d)
            self.emit("bell", to=pid, b=b.bid, d=d)

    # ------------------------------------------------------------ the tick
    def look_now(self):
        """Every player's eyes and the towers at once (a match start or a test; the tick runs them in slices)."""
        for pid in self.by_pid:
            self._update_player(pid)
        self._update_towers()

    def perceive(self):
        """After the sight pass: one slice of players' eyes, towers, townspeople's memories, reports and notices."""
        if not self.started:
            return
        self._pt += 1
        slot = self._pt % SLICES
        self.rays = 0
        for i, pid in enumerate(sorted(self.by_pid)):
            if i % SLICES == slot:
                self._update_player(pid)
        if slot == 0:
            self._update_towers()
        self._town_sightings(slot)
        self._reports(slot)
        if slot == 1:
            self._notices()
        if len(self.los_cache) > 20000:
            self.los_cache = {k: v for k, v in self.los_cache.items() if self.t - v[0] <= LOS_TTL}
        self.rays_peak = max(self.rays_peak, self.rays)
