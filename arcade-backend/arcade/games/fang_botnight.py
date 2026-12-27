"""Of Fire and Fang step 11: the vampire bot's night plan, night creatures, contact and the night's lines (the "Steps
10-11 brief: night" items 3, 4, 6 and 7 in docs/arcade/of-fire-and-fang.md; step 11 as revised 2026-12-20).

Owner 2026-12-20: no Snuff, no Relight. Step 11 adds no verb, no ability tile and no building target: bears and boars
batter walls and gates only (`batters`, as built). Only bot behaviour changes, plus readable lines for the players.

Vampire bot, each night think, first that applies (fang_vampire `vampire_bot` calls `bot_night_plan` once it has no
prey to pick off; picking off stays first, as built):
1. Pick off (as built).
2. Siege (Normal night >= 2, Hard any night, Easy never), once its prowl is done: its bears / boars go at the wall or
   gate segment with the fewest archers it remembers within SIEGE_ARCHER_R (a dark-faced one first); it waits in the
   dark (light < T_DETECT) within SIEGE_WAIT_R of that segment, for any lone human who comes out to fight.
3. Feint: no contact for FEINT_AFTER_S x f (from nightfall or the last contact): it steps into a rim pool (light
   0.4-0.5, <= FEINT_IN_M in) where it sees no human within FEINT_CLEAR_M, turns back after FEINT_TURN_S x f lit and
   is out of the light within FEINT_HOLD_S x f. At least FEINT_GAP_S x f between two, another rim point, at most
   FEINT_MAX a night.
4. Prowl (as built) until it has seen half the rim lights or PROWL_DONE_S x f, then on to 2-3.

Fair perception (K1, FV1): the lights are the ones its side remembers (the vampire static: buildings it saw, their
lit pools), lit-pool sight from SIGHT lit range (50 m); walls from `vknown`; archers and humans from its own K1 store
(archers remembered <= SIEGE_ARCHER_S x f). `bn_targets` lists them for the leak test.

Contact (the brief's metric): a vampire or its creature strikes a human or a building, or the vampire is seen by a
human, within the village lit radius + CONTACT_PAD_M. Every vampire's night keeps its first contact time (tests).
VB1 item 5 replaces it: only a blow counts (being seen, or a feint, no longer does). The nightly visit itself is in
fang_visit; it comes before 2-4, and the feints stop once a bot has gone in."""
import math
from collections import Counter

from . import fang_light, fang_maps, fang_sun, fang_village
from .perception import SECTORS, sector

FEINT_AFTER_S = 60.0  # x f: no contact this long into the night (or since the last one) -> a feint
FEINT_HOLD_S = 1.5  # x f: lit at most this long (the first arrow lands at 1.93 s)
FEINT_TURN_S = 0.6  # x f: turns back this long after the light reached it; out of sight well before the first
# arrow lands (loose 1.43 s x f + flight), and an arrow that lands on a vampire back in the dark misses: 0 blood
FEINT_GAP_S = 20.0  # x f between two feints
FEINT_HOME_S = 20.0  # x f: a feint (walk to its stand, in, out) must end this long before the walk home must start
FEINT_MAX = 4  # a night
FEINT_CLEAR_M = 8.0  # no human it sees this close to the rim point
FEINT_IN_M = 2.0  # at most this far into the pool
FEINT_LIGHT = 0.45  # the rim point's light (inside 0.4-0.5)
FEINT_OUT_M = 1.5  # the dark stand it steps in from / back to: this far past the pool's edge
FEINT_SPREAD_M = 8.0  # another rim point: this far from tonight's earlier ones
FEINT_GO_S = 25.0  # x f: gives a rim point up if it isn't at the stand by then
FEINT_IN_S = 3.0  # x f: ... or the light hasn't reached it this long after stepping in
FEINT_ANGLES = 16
PROWL_DONE_S = 40.0  # x f
PROWL_RIM_SHARE = 0.5
SIEGE_NIGHT = {"easy": None, "normal": 2, "hard": 1}  # the first night a bot sieges
SIEGE_ARCHER_R = 30.0
SIEGE_ARCHER_S = 60.0  # x f: archers it saw this recently count
SIEGE_WAIT_R = 15.0
SIEGE_RINGS = (6.0, 9.0, 12.0, SIEGE_WAIT_R - 1.0)
SHOT_M = 8.0  # shot at where it waits: the next spot is this far from there
SIEGE_RETRY_S = FEINT_GAP_S / 4  # x f: no dark wait spot now: look again this much later (cto, as the feint's next)
SIEGE_SPECIES = ("bear", "boar")
FOLLOW_STEP_M = 1.5  # a bot's creature following at night looks this far ahead for the light it knows
CONTACT_PAD_M = 8.0
PACED_SKILLS = ("normal", "hard")  # siege pacing brief: its three rules are for these bots only
DAY_BATTER_MIN = 2  # fix 1: by day a bot's bears / boars go at a wall only when it holds this many
REST_R = 12.0  # ... else they rest in shade this close to its vampire's nest
REST_RINGS = (3.0, 6.0, 9.0, 11.0)
DEN_RING_M = 45.0  # fix 3: a bear / boar den this far past its prowl ring at most
BOW_CODE = 6  # a soldier's view code with a bow (N17)


class BotNight:
    """Mixin on fang.Game (needs VampireCore, CreatureRules, BotBrains, Village, DuskReturn)."""

    def _botnight_init(self):
        self.nsum = {"sent": {}, "chase": [], "broke": [], "lost": {}, "sab": [], "hurt": set(), "shadow": []}  # tonight's lines for the dawn summary
        self.night_contacts: dict = {}  # (day, vampire uid) -> first contact, seconds into the night (tests)

    # ------------------------------------------------------------------------------------------- clock and state
    def night_t(self):
        """Seconds into tonight (0 at nightfall), or None by day / dusk / dawn."""
        if not self.night():
            return None
        return fang_maps.NIGHT_S * self._f() - self.left

    def bn(self, u):
        """u's state for tonight (a fresh one each night)."""
        st = getattr(u, "bnight", None)
        if st is None or st["day"] != self.day:
            st = u.bnight = {"day": self.day, "last": None, "feints": [], "next": -math.inf, "feint": None,
                             "pts": [], "rims": set(), "siege": None, "wait": None, "lights": set(), "walls": set(),
                             "archers": set(), "wait_next": -math.inf, "den": None, "call": None, "ring": 0,
                             "seek": None, "seeks": [], "seek_t": -math.inf, "dens": set(), "shot": [], "gap": None}
        return st

    # ------------------------------------------------------------------------------------------- contact
    def _contact_r(self):
        return self.village_lit_r() + CONTACT_PAD_M  # the real lights: a server metric, no bot reads it (VB-R1)

    def _near_village(self, x, y):
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        return math.hypot(x - vx, y - vy) <= self._contact_r()

    def note_contact(self, by, x, y):
        """A strike by `by` (a vampire or its creature) on a human or building at x, y: contact for its vampire."""
        if not self.night() or by is None:
            return
        v = by if by.kind == self.VAMPIRE else self.creature_owner(by) if by.kind == self.CREATURE else None
        if v is None:
            return
        self.visit_blow(v, by)
        if self._near_village(x, y):
            self._contact(v)

    def _contact(self, v):
        nt = self.night_t()
        if nt is None:
            return
        self.bn(v)["last"] = self.t
        self.night_contacts.setdefault((self.day, v.uid), nt)
        vis = self._visit_now(v)
        if vis is not None:
            vis["contact"] = True

    # ------------------------------------------------------------------------------------------- what it knows
    def bn_lights(self):
        """The lit pools the vampire side remembers (the vampire static: the lights of buildings it saw, live)."""
        return [lt for lt in self._side_static(self.VAMPIRES_SIDE)[1]["lights"] if lt[3]]

    def bn_targets(self, u):
        """FV1 leak test: what the bot's night plan used (lights, walls, archer uids), and its visit's prey, building
        and entry point (VB-R1)."""
        st = self.bn(u)
        v = self.visit_of(u)
        return {"lights": set(st["lights"]), "walls": set(st["walls"]), "archers": set(st["archers"]),
                "prey": v["prey"], "building": v["bid"], "entry": v["stand"]}

    # ------------------------------------------------------------------------------------------- the plan
    def bot_night_plan(self, u, humans, blood):
        """Step 11 items 2-4 on a vampire bot's night think, once it has no prey. True if it acted."""
        nt = self.night_t()
        if nt is None:
            return False
        f = self._f()
        st = self.bn(u)
        lights = self.bn_lights()
        see = self.sight_range(self.VAMPIRES_SIDE, lit=True)
        for lx, ly, r, _ in lights:
            if math.hypot(lx - u.x, ly - u.y) <= see + r:
                st["rims"].add((lx, ly))
        prowled = nt >= PROWL_DONE_S * f or (lights and len(st["rims"]) >= PROWL_RIM_SHARE * len(lights))
        if st["feint"] is not None:
            return self._feint_go(u, st)
        first = SIEGE_NIGHT.get(self.bot_skill)
        if self.pairs():  # VB4: no lone bear or boar at a wall, two at one piece (fang_pair)
            if prowled and self.bot_pair(u, st, lights):
                return True
        elif prowled and first is not None and self.day >= first and self.bot_siege(u, st, lights):
            return True
        quiet = self.t - st["last"] if st["last"] is not None else nt
        if quiet >= FEINT_AFTER_S * f and self.may_feint(u) and not self.dim(u) and not self.visit_entered(u) and \
                len(st["feints"]) < FEINT_MAX and self.t >= st["next"] and \
                self.left > self.home_need_s(u) + FEINT_HOME_S * f:  # fix round 1: none it can't walk home from
            return self._feint_start(u, st, lights, humans)
        return False

    # ------------------------------------------------------------------------------------------- 2. siege
    def _siege_creatures(self, u):
        return [c for c in self.my_creatures(u.pid) if c.sub in SIEGE_SPECIES]

    def bot_siege(self, u, st, lights):
        cs = self._siege_creatures(u)
        if not cs:
            st["siege"] = None
            return False
        bid = st["siege"]
        if bid is None or bid not in self.vknown or self._known_segment(bid) is None or \
                not any(c.siege == bid for c in cs) and st["wait"] is not None:
            bid = self._siege_pick(u, st, lights)  # none yet, or its creatures gave the last one up (broken / gone)
            st["siege"], st["wait"] = bid, None
        if bid is None:
            return False
        for c in cs:
            c.siege = bid
        if st["wait"] is None and self.t >= st["wait_next"]:
            st["wait"] = self._siege_wait(u, bid)
            if st["wait"] is None:
                st["wait_next"] = self.t + SIEGE_RETRY_S * self._f()
        return self._siege_stand(u, st)

    def _siege_stand(self, u, st):
        """u waits in the dark near the piece, at `wait`; False when it knows no such spot now."""
        if st["wait"] is None:
            return False
        wx, wy = st["wait"]
        if math.hypot(wx - u.x, wy - u.y) > 1.5:
            self.bot_walk(u, wx, wy)
        else:
            self._halt(u)
        return True

    def _siege_pick(self, u, st, lights):
        """The wall or gate it knows with the fewest archers it remembers within SIEGE_ARCHER_R, a dark-faced one
        first (its outer face's light from the pools it knows < T_DETECT), then the nearest."""
        best = self._siege_best(u, st, lights, sorted(self.vknown))
        return best[1] if best else None

    def _siege_best(self, u, st, lights, bids, best=None):
        """`_siege_pick` among `bids` and the `best` so far: (score, bid) or None."""
        k = self.knowledge(u.pid)
        since = self.t - SIEGE_ARCHER_S * self._f()
        archers = [(uid, e) for uid, e in k.seen.items() if e.get("c") == BOW_CODE and e["t"] >= since]
        mem = self._mem(u)
        archers += [(uid, e) for uid, e in mem.seen.items() if e.get("c") == BOW_CODE and e["t"] >= since
                    and uid not in k.seen]
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        st["lights"].update((lx, ly) for lx, ly, _r, _ in lights)
        for bid in bids:
            seg = self._known_segment(bid)
            if seg is None:
                continue
            cx, cy = seg
            st["walls"].add(bid)
            near = [uid for uid, e in archers if math.hypot(e["x"] - cx, e["y"] - cy) <= SIEGE_ARCHER_R]
            st["archers"].update(near)
            d = math.hypot(cx - vx, cy - vy) or 1.0
            fx, fy = cx + (cx - vx) / d, cy + (cy - vy) / d  # 1 m out from the wall's middle
            dark = self.light_known().pool(fx, fy) < self.T_DETECT
            score = (not dark, len(near), math.hypot(cx - u.x, cy - u.y), bid)
            if best is None or score < best[0]:
                best = (score, bid)
        return best

    def _known_segment(self, bid):
        """A wall or gate as the vampire side last saw it (its remembered row): its middle, or None when it was not
        a standing wall / gate then (or is not remembered)."""
        snap = self.vrows.get(bid)
        if snap is None:
            return None
        row = snap[0]
        kind = fang_village.KINDS[row[1]] if 0 <= row[1] < len(fang_village.KINDS) else None
        if kind not in ("wall", "gate") or not row[11] or row[12]:  # (a broken gate is no way for a siege: it is open)
            return None
        return (row[2] + row[4]) / 2, (row[3] + row[5]) / 2

    def _siege_wait(self, u, bid, way=True, rings=SIEGE_RINGS, at=None):
        """A dark (known light < T_DETECT), walkable spot within SIEGE_WAIT_R of the segment (or of `at`), outside the village,
        with a straight dark way from where it stands (`way`); the nearest to it."""
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        bx, by = at or self._known_segment(bid)
        out = math.atan2(by - vy, bx - vx)
        best, shot = None, self.bn(u)["shot"] if u.kind == self.VAMPIRE else ()
        for r in rings:
            for i in range(-4, 5):
                a = out + i * math.pi / 12
                x, y = self._walkable(bx + r * math.cos(a), by + r * math.sin(a))
                if math.hypot(x - bx, y - by) > SIEGE_WAIT_R or math.hypot(x - vx, y - vy) <= math.hypot(bx - vx, by - vy):
                    continue
                if any(math.hypot(px - x, py - y) < SHOT_M for px, py in shot):
                    continue  # VB4: an arrow found it there tonight
                if self.light_known().pool(x, y) >= self.T_DETECT:
                    continue  # the lights it knows (K1), never the real ones
                if way and not self._dark_way(u.x, u.y, x, y):
                    continue
                d = math.hypot(x - u.x, y - u.y)
                if best is None or d < best[0]:
                    best = (d, x, y)
        return best[1:] if best else None

    def siege_creature(self, c, owner):
        """Night, a bot's bear / boar sent at a wall or gate (`c.siege`): batter it (walk up first). True if busy."""
        bid = getattr(c, "siege", None)
        st = getattr(owner, "bnight", None)
        if bid is None or st is None or st["day"] != self.day or st["siege"] != bid:
            c.siege = None
            return False
        b = self.buildings.get(bid)
        if b is None or not b.solid or not self.batters(c, b) or self._known_segment(bid) is None:
            if c.siege is not None and c.target == ("b", bid):
                c.target = None
            c.siege = None
            return False
        if c.target is not None:
            return True
        if not self.engage(c, None, bid):
            x = min(max(c.x, b.x0), b.x1)
            y = min(max(c.y, b.y0), b.y1)
            self._goto(c, x, y, layer="o", repath=2.0)
        return True

    # ------------------------------------------------------------------------------------------- siege pacing
    # "Siege pacing brief: a batterer by night 2" (game-designer 2026-12-20, math only). Normal / Hard bots only;
    # players keep full control and Easy bots stay as built.
    def _paced(self):
        return self.bot_skill in PACED_SKILLS

    def batterers(self, pid):
        return [c for c in self.my_creatures(pid) if c.sub in SIEGE_SPECIES]

    def wants_batterer(self, u):
        """A Normal / Hard bot holding no bear / boar (VB4: fewer than two) with a free creature slot."""
        return self._paced() and self.missing_batterers(u) > 0 and len(self.my_creatures(u.pid)) < self.creature_cap(u)

    def bot_hunger(self, u):
        """Fix 2 (feed first, then try): the blood share below which a bot feeds on animals (and walks to a herd). As
        built ANIMAL_BLOOD (60%); a bot that wants a batterer raises it to the ritual gate (FIGHT_BACK_BLOOD after the
        cheapest batterer it may try: 93 of 105 at L3) for the first `beast_by_s` x f of a night, the ritual's
        own cutoff. A gate over 100% (no level has one) is never raised to."""
        from .fang_bots import FIGHT_BACK_BLOOD
        from .fang_creatures import SPECIES
        from .fang_vampire import ANIMAL_BLOOD
        nt = self.night_t()
        if nt is None or nt > self.beast_by_s() * self._f() or not u.max or not self.wants_batterer(u):
            return ANIMAL_BLOOD
        costs = [SPECIES[s]["cost"] for s in SIEGE_SPECIES if SPECIES[s]["tier"] <= u.level]
        if not costs:
            return ANIMAL_BLOOD
        gate = FIGHT_BACK_BLOOD + min(costs) / u.max
        return max(ANIMAL_BLOOD, gate) if gate <= 1.0 else ANIMAL_BLOOD

    def bot_den_goal(self, u):
        """Fix 3 (go where they live): once a night, after its first contact, a bot that wants a batterer takes the
        nearest bear / boar den (map data, public like the village centre) within DEN_RING_M of its prowl ring, with a
        dark way there, as its next prowl goal. The den is where to look, not a sighting: `bot_enchant` still tries
        only a creature its side sees. None when it doesn't apply (the visit is spent only when one is taken)."""
        st = self.bn(u)
        if st["den"] is not None or (self.day, u.uid) not in self.night_contacts or not self.wants_batterer(u):
            return None
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        from .fang_vampire import PROWL_OUT_M
        ring = self.known_lit_r() + PROWL_OUT_M
        best = None
        for d in self.m.get("dens", ()):
            if d["kind"] not in SIEGE_SPECIES or math.hypot(d["x"] - vx, d["y"] - vy) - ring > DEN_RING_M:
                continue
            x, y = self._walkable(float(d["x"]), float(d["y"]))
            dist = math.hypot(x - u.x, y - u.y)
            if (best is None or dist < best[0]) and self._dark_way(u.x, u.y, x, y):
                best = (dist, (x, y), (float(d["x"]), float(d["y"])))
        if best is None:
            return None
        st["den"] = best[2]  # the map den it went to (the leak test)
        return best[1]

    def rest_lone_batterer(self, c, owner):
        """Fix 1 (a lone batterer by day is a gift): by day a Normal / Hard bot's bear / boar goes at a wall only when
        the bot holds >= DAY_BATTER_MIN batterers; otherwise it rests in shade within REST_R of its vampire's nest
        (struck, it answers as built: `bot_creature` returns while it has a target). True if it rests."""
        if not self._paced() or len(self.batterers(owner.pid)) >= DAY_BATTER_MIN and not self.pairs():
            return False  # (VB4: beside a person all of them rest by day, however many)
        nx, ny = (owner.nest or owner.home)[:2]
        if math.hypot(c.x - nx, c.y - ny) <= REST_R and self.shaded(c.x, c.y, c.uid):
            self._halt(c)
            return True
        best = None
        for r in REST_RINGS:
            for i in range(12):
                a = i * math.pi / 6
                x, y = self._walkable(nx + r * math.cos(a), ny + r * math.sin(a))
                if math.hypot(x - nx, y - ny) > REST_R or not self.shaded_known(owner, x, y):
                    continue
                d = math.hypot(x - c.x, y - c.y)
                if best is None or d < best[0]:
                    best = (d, x, y)
        x, y = (best[1], best[2]) if best else self._walkable(nx, ny)  # no shade found: beside the nest itself
        if math.hypot(x - c.x, y - c.y) > 1.0:
            self._goto(c, x, y, layer="o", repath=2.0)
        else:
            self._halt(c)
        return True

    # ------------------------------------------------------------------------------------------- 3. feint
    def _feint_start(self, u, st, lights, humans):
        """Pick a rim point (light FEINT_LIGHT on the pools it knows, <= FEINT_IN_M in, on the pool's outer side, no
        human it sees within FEINT_CLEAR_M, FEINT_SPREAD_M from tonight's earlier points) and its dark stand; the one
        nearest to it with a dark way to the stand."""
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        k = math.sqrt((1.0 - FEINT_LIGHT) / fang_sun.POOL_EDGE)  # pool(d, r) = FEINT_LIGHT at d = k r
        light_at = self.light_known().pool
        eyes = self.sight_range(self.HUMANS_SIDE, lit=True)  # a human sees a lit vampire this far (public rule)
        best = None
        for lx, ly, r, _ in lights:
            st["lights"].add((lx, ly))
            din = max(k * r, r - FEINT_IN_M)
            out_a = math.atan2(ly - vy, lx - vx)
            for i in range(FEINT_ANGLES):
                a = out_a + (i - FEINT_ANGLES // 2) * 2 * math.pi / FEINT_ANGLES
                if abs(math.remainder(a - out_a, 2 * math.pi)) > math.pi / 2:
                    continue  # the pool's outer half only: it comes from the dark outside
                px, py = lx + din * math.cos(a), ly + din * math.sin(a)
                sx, sy = lx + (r + FEINT_OUT_M) * math.cos(a), ly + (r + FEINT_OUT_M) * math.sin(a)
                lp = light_at(px, py)
                if not self.T_DETECT <= lp <= 0.5 or light_at(sx, sy) >= self.T_DETECT:
                    continue
                if not (self._free_nav(px, py, u.side) and self._free_nav(sx, sy, u.side)):
                    continue
                near = min((math.hypot(h.x - px, h.y - py) for h in humans), default=math.inf)
                if near < FEINT_CLEAR_M:
                    continue
                if any(math.hypot(qx - px, qy - py) < FEINT_SPREAD_M for qx, qy in st["pts"]):
                    continue
                score = (near > eyes, math.hypot(sx - u.x, sy - u.y))  # where a human it sees will see it first
                if best is not None and score >= best[0]:
                    continue
                if not self._dark_way(u.x, u.y, sx, sy):
                    continue
                best = (score, (px, py), (sx, sy))
        if best is None:
            st["next"] = self.t + FEINT_GAP_S * self._f() / 4  # nowhere now: look again a little later
            return False
        _, pt, stand = best
        st["feint"] = {"stage": "go", "pt": pt, "stand": stand, "t0": self.t, "lit": None, "dmg": 0.0}
        st["pts"].append(pt)
        return self._feint_go(u, st)

    def _feint_go(self, u, st):
        fe = st["feint"]
        if fe["stage"] != "go":
            return True  # `feint_step` moves it every tick
        if self.t - fe["t0"] > FEINT_GO_S * self._f():
            self._feint_end(u, st, done=False)
            return False
        sx, sy = fe["stand"]
        if math.hypot(sx - u.x, sy - u.y) > 0.8:
            self._goto(u, sx, sy, layer="o", repath=1.0)
            return True
        self._halt(u)
        fe["stage"], fe["tin"] = "in", self.t
        return True

    def feint_step(self, u):
        """Every tick while it steps in or out (not only on its think): straight to the rim point and back, so the time
        in the light never waits on a think slot. True while it handles u's move."""
        st = getattr(u, "bnight", None)
        fe = st["feint"] if st is not None and st["day"] == self.day else None
        if fe is None or fe["stage"] == "go":
            return False
        f = self._f()
        if not self.night() or u.act is not None or u.target is not None:
            self._feint_end(u, st, done=False)
            return False
        lit = self.pool_light(u.x, u.y) >= self.T_DETECT  # its own light: own-unit truth (the Seen row)
        if lit and fe["lit"] is None:
            fe["lit"] = self.t
        if fe["stage"] == "in":
            px, py = fe["pt"]
            turn = FEINT_TURN_S * f
            if (fe["lit"] is not None and self.t - fe["lit"] >= turn) or u.hits_taken or \
                    self.t - fe["tin"] > FEINT_IN_S * f:
                fe["stage"] = "back"
            else:
                self._steer(u, px, py, stop=0.2)  # stands on the rim point until it turns back
                return True
        sx, sy = fe["stand"]
        if not lit and math.hypot(sx - u.x, sy - u.y) <= 0.5:
            self._feint_end(u, st, done=fe["lit"] is not None)
            return False
        self._steer(u, sx, sy)
        if not lit and fe["lit"] is not None and "out" not in fe:
            fe["out"] = self.t  # out of the light: the feint's lit time ends here
        return True

    def _steer(self, u, x, y, stop=0.0):
        u.path, u.preq, u.dest = [], None, None
        dx, dy = x - u.x, y - u.y
        d = math.hypot(dx, dy)
        go = d > max(stop, 1e-6)
        u.mx, u.my = (dx / d, dy / d) if go else (0.0, 0.0)
        if u.state not in (3, 4):
            u.state = 1 if go else 0

    def night_follow_dark(self, c):
        """Step 11: a bot's bear / boar following its vampire at night keeps to the dark the coven knows (the
        vampire side's remembered lights, never the real ones): lit, it steps straight out of the brightest pool;
        dark, it waits rather than take a step into a pool (archers shoot what stands in the light)."""
        field = self.light_known()
        here, lamp = fang_light.pool(field.near(c.x, c.y), c.x, c.y)
        if here >= fang_sun.T_DETECT:
            lx, ly = lamp[:2]
            dx, dy = c.x - lx, c.y - ly
            d = math.hypot(dx, dy)
            c.mx, c.my = (dx / d, dy / d) if d > 1e-6 else (1.0, 0.0)
        elif (c.mx or c.my) and field.pool(c.x + c.mx * FOLLOW_STEP_M, c.y + c.my * FOLLOW_STEP_M) >= fang_sun.T_DETECT:
            c.mx = c.my = 0.0

    def feint_hurt(self, u, dmg):
        st = getattr(u, "bnight", None)
        fe = st["feint"] if st is not None and st["day"] == self.day else None
        if fe is not None and fe["stage"] != "go":
            fe["dmg"] += dmg

    def feinting(self, u):
        st = getattr(u, "bnight", None)
        return st is not None and st["day"] == self.day and st["feint"] is not None

    def feint_cancel(self, u):
        """Prey to pick off (item 4.1 first): a feint still on its way to the rim is given up."""
        st = getattr(u, "bnight", None)
        if st is not None and st["day"] == self.day and st["feint"] is not None and st["feint"]["stage"] == "go":
            st["feint"] = None

    def _feint_end(self, u, st, done):
        fe = st["feint"]
        st["feint"] = None
        st["next"] = self.t + FEINT_GAP_S * self._f()
        if done:
            end = fe.get("out", self.t)
            st["feints"].append({"lit": fe["lit"], "out": end, "s": end - fe["lit"], "blood": fe["dmg"]})
        self._halt(u)

    # ------------------------------------------------------------------------------------------- 3. creatures
    def night_creature_may_join(self, c, tg):
        """Night: a creature joins its vampire's strike on a human only if that human is lone (no other human within
        LONE_R, the wolf day rule); never a group. Buildings and beasts as built."""
        t = self.units.get(tg) if isinstance(tg, int) else None
        if t is None or t.side != self.HUMANS_SIDE:
            return True
        if c.pid in self.bots and self.aim_binds() and (self.day == 1 or self.night_kills.get(self.day, 0) >=
                                                        self.aim_tonight()):
            return False  # VB1 item 1b: Easy, nobody at all on night 1, nobody new once the aim is met
        return self.lone(t)

    # ------------------------------------------------------------------------------------------- 7. the night's lines
    def night_summary_phase(self, was, now):
        if now == "night" and was != "night":
            self.nsum = {"sent": {}, "chase": [], "broke": [], "lost": {}, "sab": [], "hurt": set(), "shadow": []}
        elif now == "dawn" and was == "night":
            self._send_night_summary()
            self._send_shadow_death()

    def _sent_to(self, u):
        """Where a night order sent u, as the line words it: "to the quarry", "to hunt", "out east of the village"."""
        job = u.job or ("hold",)
        if job[0] == "gather" and 0 <= job[1] < len(self.nodes):
            return "to " + {"stone": "the quarry", "wood": "the woods", "water": "the water",
                            "berries": "the berry bushes"}.get(self.nodes[job[1]]["kind"], "work")
        if job[0] == "hunt":
            return "to hunt"
        if job[0] == "repair":
            return "to repair"
        return "out " + self.place_name(u.x, u.y)

    def night_note_death(self, u, killer):
        """A death at night worth a summary line (own side only, at dawn)."""
        if not self.night():
            return
        self.visit_death(u, killer)  # VB1 item 1: the coven's count toward tonight's aim
        if u.side == self.HUMANS_SIDE:
            if killer is not None and killer.side == self.VAMPIRES_SIDE and u.kind in (self.VILLAGER, self.SOLDIER):
                b = self.shadow_of(u.x, u.y)
                if b is not None:
                    self.nsum["shadow"].append((u.uid, b.bid, fang_village.KINDS.index(b.kind)))
            opens = self._night_times()[0]
            by = getattr(u, "ordered_by", None)
            if u.kind in (self.VILLAGER, self.SOLDIER) and by is not None and getattr(u, "ordered_t", -math.inf) >= opens:
                to = self._sent_to(u)
                self.nsum["sent"].setdefault(by, {})[u.uid] = to
            elif u.kind == self.HERO and u.pid is not None and killer is not None and \
                    (killer.kind == self.VAMPIRE or (killer.kind == self.CREATURE and killer.side == self.VAMPIRES_SIDE)) \
                    and self.pool_light(u.x, u.y) < self.T_DETECT and self.lone(u):
                who = self.names.get(u.pid, "A hero")
                if killer.kind == self.VAMPIRE:
                    line = f"{who} was killed chasing the vampire alone"
                elif killer.uid in self.seen.get(self.HUMANS_SIDE, ()):  # K1: the species only when a human saw the beast
                    line = f"{who} was killed by a {killer.sub}, alone in the dark"
                else:
                    line = f"{who} was killed alone in the dark"
                self.nsum["chase"].append(line)
        elif u.kind == self.CREATURE and u.side == self.VAMPIRES_SIDE and u.pid is not None:
            wall = min((b for b in self.buildings.values() if b.kind in ("wall", "gate") and b.bid in self.vknown),
                       key=lambda b: math.hypot(b.cx - u.x, b.cy - u.y), default=None)
            vx, vy = self.m["village"]["x"], self.m["village"]["y"]
            if wall is not None and math.hypot(wall.cx - u.x, wall.cy - u.y) <= SIEGE_WAIT_R:
                line = f"{u.sub} lost at the {SECTORS[sector(wall.cx - vx, wall.cy - vy)]} wall"
            else:
                line = f"{u.sub} lost {self.place_name(u.x, u.y)}"
            self.nsum["lost"].setdefault(u.pid, []).append(line)

    def night_note_broken(self, b, by):
        if not self.night() or by is None or by.kind != self.CREATURE or b.kind not in ("wall", "gate"):
            return
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        where, made = f"{SECTORS[sector(b.cx - vx, b.cy - vy)]} {b.kind}", "stone" if b.stone else "wood"
        line = self.pair_line(by, where, b.stone)
        if line is not None:
            self.nsum["broke"].append(line)
        elif by.uid in self.seen.get(self.HUMANS_SIDE, ()):  # cto: the species only when a human saw the beast at the break (K1)
            self.nsum["broke"].append(f"{by.sub} broke the {where} at night ({made})")
        else:
            self.nsum["broke"].append(f"the {where} was broken at night ({made})")

    def night_summary_lines(self, pid):
        """The dawn lines for one player: their own side's only."""
        u = self.units.get(self.by_pid.get(pid))
        if u is None:
            return []
        if u.side == self.VAMPIRES_SIDE:
            return list(self.nsum["lost"].get(pid, []))
        sent = Counter(to for uid, to in self.nsum["sent"].get(pid, {}).items() if self.death_known_to(pid, uid))
        out = [f"{n} sent {to} at night {'was' if n == 1 else 'were'} killed"
               for to, n in sorted(sent.items(), key=lambda kv: (-kv[1], kv[0]))]
        n = len(self.nsum["hurt"] & {bid for _, _, bid in self.mend_list})
        hurt = [f"{n} wall{'s were' if n != 1 else ' was'} damaged"] if n else []
        return out + list(self.nsum["chase"]) + list(self.nsum["broke"]) + list(self.nsum["sab"]) + hurt

    def _send_night_summary(self):
        for pid, uid in self.by_pid.items():
            u = self.units.get(uid)
            if pid in self.bots or u is None:
                continue
            lines = self.night_summary_lines(pid)[:4]
            last = self.mend_dawn_line() if u.side == self.HUMANS_SIDE else None
            if last is not None:
                lines = lines[:3] + [last]  # RP item 7: never cut by the limit
            if lines:
                self.emit("nightsum", side=u.side, to=pid, lines=lines)

    def shadow_of(self, x, y):
        """LS-R15: the building in whose torch shadow x, y lies, by the truth: the first one in the way of the strongest light
        cut off there. None where a light reaches, or none would."""
        if not self.lights_on():
            return None
        near = self.light_real().near(x, y)
        if fang_light.light(near, x, y):
            return None
        lamp = fang_light.pool(near, x, y)[1]
        if lamp is None:
            return None
        lx, ly = lamp[:2]
        hit = [(math.hypot(b.cx - lx, b.cy - ly), b.bid) for b in self.buildings.values() for box in fang_light.boxes([b.row()])
               if not fang_light.clear(fang_light.table(lx, ly, (box,)), x - lx, y - ly, math.hypot(x - lx, y - ly))]
        return self.buildings[min(hit)[1]] if hit else None

    def _send_shadow_death(self):
        """LS-R15: at dawn each person hears of the night's first death in a torch shadow that it may be told: one it knows
        of (taken or found; one that is only missing would be given away), by a building its side remembers standing.
        Else nothing at all goes out: a line without the building would tell that one stands there."""
        for pid in self._human_pids():
            if pid in self.bots:
                continue
            for uid, bid, kind in self.nsum["shadow"]:
                row = self.hrows.get(bid)
                known = uid in self.dead_known or ("taken", uid) in self.knowledge(pid).news
                if known and row is not None and fang_light.boxes([row[0]]):
                    self.emit("inshadow", side=self.HUMANS_SIDE, to=pid, n=self.name_of(uid), b=kind)
                    break

    def sent_out_dark(self, pid):
        """Dusk start: this player's night-ordered villagers (not followers) standing outside every lit pool."""
        opens = self._night_times()[0]
        believed = [f for uid, f in self.fell.items() if not self.death_known_to(pid, uid)]
        return sum(1 for v in [*self.units.values(), *believed] if v.alive and v.side == self.HUMANS_SIDE and v.leader is None
                   and getattr(v, "ordered_by", None) == pid and getattr(v, "ordered_t", -math.inf) >= opens
                   and self.light_home().pool(v.x, v.y) < self.T_DETECT)
