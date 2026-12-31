"""Of Fire and Fang: the vampire bot visits the village every night ("The vampire bot visits every night", Numbers (VB1)
in docs/arcade/of-fire-and-fang.md; tech VB-R1 to VB-R11). Owner: "vampires can go into the torch light at night. they
just get noticed", and "the vampires will lose if they don't take risks".

One state per bot and night, `bn(u)["visit"]`:

    wait -> approach -> contact -> (drag -> feed) -> out -> approach ... -> done | skipped (reason: blood)

- `wait`: the first 40 s of the night it prowls as built (and may pick off somebody alone in the dark).
- `approach`: looks once a second for prey (or, with none, a target for the edge lunge); until it has one it goes on
  prowling, feeding on animals, sieging. With one, it walks in the dark to its entry, the dark point nearest it.
- `contact`: straight in and strike. A take strikes until the prey dies; a lunge strikes once; a deep kill (nobody a
  take can reach) strikes until the prey dies and leaves the body.
- `drag`, `feed`: the body to a dark spot it knows (picked before it enters), and only there it feeds.
- `sabotage` (fang_sabotage, instead of `contact`): once it had its contact, and with nobody to take or kill: 3 s at a
  gate's bar or a brazier, then out.
- `out`: straight back to the dark, then on to a dark point away from everybody it sees.

Every stage has a time limit and a next stage, and the walk home beats them all. Light never bars the bot: the light
it may stand in on one entry (`VISIT`), its blood (`visit_line`) and the threat (`VISIT_SHARE`) decide.

Fair perception (VB-R1): prey, bows and threats come from its own K1 store, lights and buildings from what its side
remembers. Its own light (`u.lit`), its own body in its hands and its own way being blocked are its own truth.
Vampire bots only: a player's vampire has none of this."""
import functools
import math

from . import fang_maps, fang_village

WAIT_S = 40.0  # x f: night second of the first approach
APPROACH_S = 40.0  # x f: then another entry; the second time, the edge lunge
APPROACH_MAX_S = 60.0  # ... or 1.3 x its dark walk + 6 s when that is more, up to this
NO_WAY_S, NO_WAY_M = 30.0, 4.0  # x f, m: entries that near one it found no path to are left alone so long
CONTACT_S = 2.0  # x f: no blow D / speed + this long after the light: out
DRAG_S = 10.0  # x f
FEED_S = 6.0  # x f
OUT_S = 10.0  # x f: then another point, once a second
OUT_MAX_S = 30.0  # x f: past this the entry is over wherever it stands (a blocked way never holds it)
CALM_S = 30.0  # x f after a break-off (as built); a clean take may be followed at once
CALM_FIRST_S = 8.0  # x f ... while tonight's first contact is still to come
LAST_ENTRY_S = 35.0  # x f: no entry with less than the walk home + this left
NO_PREY_S = 20.0  # x f: this long with nobody it may take: the edge lunge
LUNGE_BY_S = 72.0  # x f: no blow by this night second and no entry under way: the edge lunge (first blow <= 120 s)
LUNGE_AGAIN_S = 55.0  # x f: ... after an entry that came to nothing
SHOW_LEFT_S = 75.0  # x f before the walk home: every blow so far fell in the dark -> one lunge the town sees
LOOK_S = 1.0  # VB-R7: the entry search runs at most once a second
PREY_SEEN_S = 10.0  # x f: it sees it, or saw it this recently
ENTRY_MAX_M = 9.0  # the prey at most this far from the dark
ENTRY_GAP_M = 8.0  # between two bots' entries
ENTRY_SHARE_M = 2.0  # ... at a building, when nothing else is left for tonight's contact
STAND_M = 1.2  # it stands this far past the pool's edge: with the body GRIP_M behind it, the body is dark too
VISIT_SPEED = 4.5  # m/s x 1/f (the brief's D / 4.5)
THREAT_VISIT_S = 3.0  # item 3: it drags the body away and doesn't feed on the spot
WOUND_R = 5.0  # m: who can be on it within that second (3 m/s, a 2 m reach)
WOUND_STAY_S = 1.0  # the last-resort lunge (one blow and out): it is beside the prey for one blow, not 3 s
VISIT_SHARE = {"easy": 0.5, "normal": 0.6, "hard": 0.7}
ENTER_BLOOD, ENTER_MARGIN = 0.6, 0.15
LOST_M = 0.5  # this near to where it last saw its prey, and it still doesn't see it: gone
DEEP_RESERVE = 0.35  # item 5, the deep kill: with this left after it. More bot deaths than 1/6 a night: raise this
DEEP_STAY_S = 2.0  # x f: its two blows, beside everybody it sees within WOUND_R
PICK_FROM_S = 120.0  # x f, item 1b: with a player in the village, on Easy night 1 nobody is picked off before this
LINE_MIN = 0.5  # item 4: retreats at about half (owner)
LINE_RESERVE = 0.1  # ... with this left after the way out. More bot deaths than 1/6 a night: raise this, never the aims
ARROW_COST, BLOW_COST = 6.4, 8.0  # one arrow x 0.8 hit; one hero blow
BOW_SEEN_S = 60.0  # x f; the bows' real range: `fang_village.BOW_R`, from a tower `TOWER_R`
OPEN_SHARE = 0.7  # item 1c, the opening take: until the coven's first kill of the night, one bot's share
OPEN_LUNGE_S = 92.0  # x f, night seconds: until then the opener makes no wounding lunge
RECOVER_BLOOD = 0.8  # item 6: once its visits are over, and by day, a bot under ANIMAL_BLOOD feeds up to this
DRAG_ARMED_R = 3.0  # on a visit only a soldier or hero this close makes it drop
FEED_CLEAR_R = 8.0
OUT_CLEAR_M = 10.0
LUNGE_LIT_S = 5.0  # x f
LUNGE_MAX_M = 8.4  # in, the 1 s to its first blow and out again within those 5 s (the brief's 9 m would take 5.2 s)
FIRST_BLOW_S = 120.0  # x f, night seconds: the first blow by then at every difficulty
LUNGE_CLAW_S = 3.0  # x f at a wall or gate
LUNGE_KINDS = ("wall", "gate", "tower", "storehouse")  # never a light
RAYS = 24
# step 38, "One last blow": no bot just stays home unless it is near death ("Numbers (LS)" item 6, tuning round 1)
SENT_LEFT_S = 75.0  # x f before the walk home: a bot without a contact of its own and too weak to lunge goes for one last blow
SENT_WAIT_S = 55.0  # x f before it: until then the healthiest one may end what it is doing (it feeds, it calms down)
SENT_BLOOD = 0.25  # its floor, in place of LINE_MIN; the sum of what it is likely to lose stays
SENT_EVERY = 5.0  # x f: no spot for it now; the others look, then it looks again
SENT_LAST = 0.1  # ... and this much more for the last living vampire
SENT_DEPTH_M = 8.0
SENT_COST = 4  # bows x volleys at most
PREY_TRIES, DEEP_TRIES, BUILDING_TRIES, ROUTE_TRIES = 10, 5, 6, 3  # entry searches, and walks measured, a look (VB-R7)
WALK_SLACK = 1.1  # a walk's real length over the straight legs of its way
ENTERING = ("contact", "sabotage", "sneak", "lurk", "claw", "drag", "feed", "out")  # "sneak", "lurk": fang_lurk; "claw": fang_assault


def _night(light, each=None, coven=None, siege=False, sabotage=False, lurk=0):
    """One cell of the ramp: `each` kills x vampire seats (rounded up) or `coven` in all; `light` = seconds x f; `lurk` =
    how many of a bot's entries that night may be lurks (step 38; one new thing a night: sabotage comes first)."""
    return {"each": each, "coven": coven, "light": float(light), "lurk": lurk,
            "tools": (("siege",) if siege else ()) + (("sabotage",) if sabotage else ())}


ALL = 99  # every entry
# VB1 item 1. Nights past the last row use the last row. "sabotage": how often is `fang_sabotage.SABOTAGE`.
VISIT = {
    "easy": (_night(10, coven=1), _night(10.5, each=0.5), _night(11, each=1.5, sabotage=True),
             _night(11.5, each=3, sabotage=True, lurk=1), _night(12, each=4, sabotage=True, lurk=1),
             _night(13, each=5, sabotage=True, lurk=1)),
    "normal": (_night(10, each=1), _night(11, each=2, siege=True, sabotage=True),
               _night(12, each=3, siege=True, sabotage=True, lurk=2), _night(13, each=4, siege=True, sabotage=True, lurk=2),
               _night(14, each=5, siege=True, sabotage=True, lurk=2)),
    "hard": (_night(12, each=2, siege=True), _night(13, each=3, siege=True, sabotage=True),
             _night(14, each=4, siege=True, sabotage=True, lurk=ALL), _night(14, each=5, siege=True, sabotage=True, lurk=ALL)),
}


def visit_row(skill, night):
    rows = VISIT[skill]
    return rows[min(max(1, night), len(rows)) - 1]


def visit_aim(skill, night, vampires):
    """People the coven's bots kill that night, all together, before they stop visiting."""
    row = visit_row(skill, night)
    return row["coven"] if row["coven"] is not None else math.ceil(row["each"] * vampires)


def visit_line(bows, depth, max_blood):
    """Item 4: the blood share it breaks off below, `bows` seen near and `depth` m back to the dark."""
    return max(LINE_MIN, LINE_RESERVE + (ARROW_COST * bows * (2 + math.floor(depth / 9.0)) + BLOW_COST) / max_blood)


def visit_enter(bows, depth, max_blood):
    """Item 3.2: the blood share it needs to go in for a take."""
    return max(ENTER_BLOOD, visit_line(bows, depth, max_blood) + ENTER_MARGIN)


def lunge_volleys(depth):
    """Volleys a lunge from `depth` m deep takes: the brief's one at the edge (under 9 m), then one more for every
    4.5 m, 2 s of light in and out."""
    return max(1, math.floor(depth / VISIT_SPEED))


def lunge_blood(bows, max_blood, depth=0.0):
    """Item 5: the blood share the lunge needs."""
    return max(LINE_MIN, LINE_RESERVE + (ARROW_COST * bows * lunge_volleys(depth) + BLOW_COST) / max_blood)


def lunge_line(bows, depth, max_blood):
    """A lunge breaks off before its one blow only once it lost what the lunge was reckoned to cost."""
    return lunge_blood(bows, max_blood, depth) - (ARROW_COST * bows + BLOW_COST) / max_blood


def sent_volleys(depth):
    """Volleys the last one out takes at `depth` m: one up to 3.5 m, two up to 8 m."""
    return 1 if depth <= 3.5 else 2


def sent_blood(bows, max_blood, depth):
    """The blood share the last one out needs for its one blow."""
    return max(SENT_BLOOD, LINE_RESERVE + (ARROW_COST * bows * sent_volleys(depth) + BLOW_COST) / max_blood)


def deep_volleys(seconds):
    """Volleys a deep kill takes in `seconds` of light: the first at 0.6 s, then one every 2 s."""
    return max(0, 1 + math.floor((seconds - 0.6) / 2.0))


def deep_kill_m(skill, night):
    """Item 5: how deep a deep kill goes, in, two blows (2 s) and out again within the night's light."""
    return (visit_row(skill, night)["light"] - DEEP_STAY_S) * VISIT_SPEED / 2.0


@functools.lru_cache(maxsize=4)
def _bearings(n):
    return [(math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)) for i in range(n)]


def take_s(depth):
    """Seconds of light a full take needs from `depth` m deep: in, two blows, the drag out at 1 m/s."""
    return depth / VISIT_SPEED + CONTACT_S + depth


class BotVisit:
    """Mixin on fang.Game (needs VampireCore, BotNight, BotBrains, Perception)."""

    def _visit_init(self):
        self.night_kills: dict = {}  # night -> people killed by the coven's bots (one shared count)
        # (day, vampire uid, "done" | "skipped", reason, the first contact's time or None): for tests, never sent
        self.visit_log: list = []
        self.sent_out: dict = {}  # night -> the vampire uids that set out for their last blow, in order

    # ------------------------------------------------------------------------------------------- state
    def visit_of(self, u):
        """u's visit tonight."""
        st = self.bn(u)
        v = st.get("visit")
        if v is None:
            v = st["visit"] = {
                "stage": "wait", "t": self.t, "reason": None, "since": None, "next": -math.inf, "look": -math.inf,
                # the entry it is on: a take or a lunge at somebody (`prey`) or a building (`bid`)
                "kind": None, "prey": None, "bid": None, "claim": False, "wound": False, "at": None, "stand": None,
                "depth": 0.0, "sum": 0.0, "via": None, "thru": False, "exit2": None, "exits": [], "sab": None, "walk": 0.0, "way": None, "way_t": -math.inf, "lit": 0.0, "lit_t": None, "blows": 0,
                "engaged": None, "spot": None, "exit": None, "clean": False, "hide": False, "point_t": -math.inf,
                # the whole night
                "contact": False, "shown": False, "tries": 0, "entries": 0, "off": 0, "last": False,
                "deep": False, "open": False, "low": False, "gave": [], "hungry": False, "dropped": set(),
                "lurks": 0, "lurk_off": False, "run": 0.0, "log": None,  # lurks so far; the last pick for one came to nothing; its way in, m
                "slow": False,  # called off once for time: the shortest walk next
                "sent": False, "blow_next": -math.inf, "spots": None, "nowhere": False,
                "edge": None, "home": 0.0, "home_t": -math.inf, "fell": None, "gap": None, "hunt": None}  # its last blow, the search for it so far, a search in vain
        return v

    def _visit_now(self, u):
        """u's visit if one is running tonight, without making one."""
        st = getattr(u, "bnight", None)
        if st is None or st["day"] != self.day or not self.night():
            return None
        return st.get("visit")

    def on_visit(self, u):
        """From the moment it has an entry until it is out again: the visit's rules hold, not the prowl's."""
        v = self._visit_now(u)
        return v is not None and (v["stage"] in ENTERING or v["stage"] == "approach" and v["kind"] is not None)

    def visit_entered(self, u):
        """It went in at least once tonight (the feints stop)."""
        v = self._visit_now(u)
        return v is not None and v["entries"] > 0

    def _visit_stage(self, v, stage):
        v["stage"], v["t"] = stage, self.t

    # ------------------------------------------------------------------------------------------- aim and claims
    def aim_tonight(self):
        return visit_aim(self.bot_skill, self.day, max(1, self.vseats))

    def _visits(self):
        for o in self.units.values():
            if o.kind == self.VAMPIRE and o.alive and o.pid in self.bots:
                v = self._visit_now(o)
                if v is not None:
                    yield o, v

    def aim_binds(self):
        """Item 1b: on Easy the aim also stops the pick-offs in the dark and the bots' creatures."""
        return self.bot_skill == "easy"

    def easy_first_night(self):
        """Item 1b's Easy night 1 column (nightfall to dawn)."""
        return self.aim_binds() and self.day == 1 and self.night()

    def _hunting(self, u):
        """The person u is picking off in the dark (outside a visit), or None."""
        for uid in (u.target, u.prey):
            x = self.units.get(uid) if isinstance(uid, int) else None
            if x is not None and x.alive and x.side == self.HUMANS_SIDE:
                return x
        return None

    def _claims(self, but=None):
        """Open claims of the coven's bots (without `but`'s): their visits', and on Easy their pick-offs'."""
        return sum(1 for o, v in self._visits() if o is not but and (
            v["claim"] or self.aim_binds() and not self.on_visit(o) and self._hunting(o) is not None))

    def aim_room(self, u):
        """Kills tonight + the other bots' open claims leave room for one of u's (the coven's plan, no perception)."""
        return self.night_kills.get(self.day, 0) + self._claims(u) < self.aim_tonight()

    def pick_ok(self, u):
        """Item 1b: may bot u pick somebody off in the dark now? Normal and Hard: always."""
        if not self.night() or not self.aim_binds():
            return True
        wait = self.day == 1 and self.night_t() < PICK_FROM_S * self._f() and not self.bot_village()
        return not wait and self.aim_room(u)

    def aim_let_go(self, u):
        """A bot that may not pick anybody off (any more) lets go of the person it hunts."""
        if self._hunting(u) is None or self.pick_ok(u):
            return
        u.target = u.prey = None
        self._halt(u)

    def aim_stops_blow(self, by, t):
        """Item 1b at the blow itself: True when `by` (a coven's bot or its creature) must not land it on t (a person;
        None: a building). So no order of thinks, nightfall or blows in one tick ever takes the coven past its aim."""
        if not self.night() or by.side != self.VAMPIRES_SIDE or by.pid not in self.bots:
            return False
        beast = by.kind == self.CREATURE
        if beast and self.easy_first_night() and (t is None or t.side == self.HUMANS_SIDE):
            return True
        if t is None or t.side != self.HUMANS_SIDE:
            return False
        kills, aim = self.night_kills.get(self.day, 0), self.aim_tonight()
        owner = self.creature_owner(by) if beast else by
        v = self._visit_now(owner) if owner is not None else None
        visit = not beast and v is not None and self.on_visit(by)
        if not visit:
            if beast and self.pair_stops_blow(by):
                return True
            if not self.aim_binds():
                return False  # Normal, Hard: pick-offs and creatures go on
            if kills >= aim or not beast and not self.pick_ok(by):
                return True
        if t.hp > self.blow_dmg(by, t) + 0.5:
            return False  # it only wounds
        if v is not None and v["claim"] and v["prey"] == t.uid:
            return kills >= aim
        mine = owner if not beast or self._hunting(owner) is t else None  # its own pick-off is the kill it claims
        return kills + self._claims(mine) >= aim

    def visit_death(self, dead, killer):
        """A death at night: one of the people killed by a bot of the coven (or its creature) counts toward the aim."""
        if not self.night() or dead.side != self.HUMANS_SIDE or killer is None:
            return
        by = killer if killer.kind == self.VAMPIRE else self.creature_owner(killer) \
            if killer.kind == self.CREATURE and killer.side == self.VAMPIRES_SIDE else None
        if by is None or by.pid not in self.bots:
            return
        self.night_kills[self.day] = self.night_kills.get(self.day, 0) + 1
        v = self._visit_now(by)
        if v is not None and v["prey"] == dead.uid:
            v["claim"] = False  # the claim became a kill
            if v["kind"] == "lurk":
                v["log"]["kill"] = True

    def visit_blow(self, v, by):
        """Vampire bot v (or its creature `by`) struck a person or a building tonight."""
        vis = self._visit_now(v)
        if vis is None or v.pid not in self.bots:
            return
        vis["shown"] = vis["shown"] or by.lit or vis["bid"] is not None and self.beside_person()  # VB4 item 10: once a night
        if by is v:
            vis["blows"] += 1

    # ------------------------------------------------------------------------------------------- what it knows
    def bows_near(self, u, x, y):
        """Bowmen it saw in the last 60 s x f that can shoot at x, y from where it last saw them: within 25 m, or 30 m
        if that was on a tower (its own K1 store)."""
        from .fang_botnight import BOW_CODE
        since = self.t - BOW_SEEN_S * self._f()
        return sum(1 for e in self.knowledge(u.pid).seen.values() if e.get("c") == BOW_CODE and e["t"] >= since
                   and math.hypot(e["x"] - x, e["y"] - y) <= (
                       fang_village.TOWER_R if e.get("up") else fang_village.BOW_R))

    def _known_free(self, x, y):
        """Walkable for a vampire as far as its side knows (RP-R17): the ground alone from the map, the buildings from what
        it remembers: one it never saw isn't in the way, one gone since is until it sees that; a gate it saw broken is open."""
        x0, y0, x1, y1 = self.play
        if not (x0 + 1 <= x <= x1 - 1 and y0 + 1 <= y <= y1 - 1):
            return False
        nav = self.nav
        k = nav.cell_of(x, y)
        return k >= 0 and nav.static_walk[k] == 1 and k not in self._known_built() and nav.in_rock(x, y) is None

    def _open_line(self, x, y, c, s, a, b):
        """From x, y along (c, s), every metre from `a` to `b` is walkable as far as it knows (straight in and out)."""
        n = max(1, math.ceil(b - a))
        return all(self._known_free(x + (a + (b - a) * i / n) * c, y + (a + (b - a) * i / n) * s) for i in range(n + 1))

    def dark_rays(self, x, y, n=RAYS, reach=None, also=()):
        """[(metres to the dark, cos, sin)] along n bearings from x, y, the nearest first, by the pools its side
        knows: the first point from where STAND_M further on is dark as well. A pool's edge is exactly T_DETECT.
        `also`: more pools to count as lit."""
        reach = ENTRY_MAX_M if reach is None else reach
        pools = [(lx - x, ly - y, r) for lx, ly, r in (*self.known_pools(), *also)
                 if math.hypot(lx - x, ly - y) <= r + reach + STAND_M] if self.lights_on() else []
        pools = [(px, py, r * r - (px * px + py * py)) for px, py, r in pools]
        out = []
        for c, s in _bearings(n):
            lit = []  # the stretches of this bearing that lie in a pool, from the nearest on
            for px, py, k in pools:
                along = px * c + py * s
                h2 = k + along * along
                if h2 > 0:
                    h = math.sqrt(h2)
                    if along + h > 0:
                        lit.append((along - h, along + h))
            lit.sort()
            d = 0.0
            for a, b in lit:
                if a > d + STAND_M:
                    break  # dark from d, the stand past it as well
                if b > d:
                    d = b + 1e-6
            if d <= reach:
                out.append((d, c, s))
        out.sort(key=lambda e: e[0])
        return out

    def _visit_entry(self, u, x, y, reach=ENTRY_MAX_M, n=RAYS, start=1.0, cost=None, gap=ENTRY_GAP_M):
        """(depth, (stand x, y)): the dark point nearest x, y with a straight open way in, a dark way there from
        outside, `gap` m from the other bots' entries. None when there is none within `reach` m. `cost`: the one
        with the least cost(depth, stand x, stand y) instead of the nearest."""
        others = [v["stand"] for o, v in self._visits() if o is not u and v["stand"] is not None]
        own = self._visit_now(u)
        shut = [q for q, until in own.get("no_way", ()) if until > self.t] if own is not None else ()
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        ring = self.known_lit_r() + 2.0
        rays, dim = self.dark_rays(x, y, n, reach), self.dim(u)
        if cost is not None:
            rays.sort(key=lambda e: cost(e[0], x + (e[0] + STAND_M) * e[1], y + (e[0] + STAND_M) * e[2]))
        for d, c, s in rays:
            sx, sy = x + (d + STAND_M) * c, y + (d + STAND_M) * s
            if any(math.hypot(ox - sx, oy - sy) < gap for ox, oy in others) or any(math.hypot(ox - sx, oy - sy) < NO_WAY_M for ox, oy in shut):
                continue
            if not self._open_line(x, y, c, s, min(start, d + STAND_M), d + STAND_M):
                continue
            q = math.hypot(sx - vx, sy - vy) or 1.0
            if q < ring and not self._dark_way(vx + (sx - vx) * ring / q, vy + (sy - vy) * ring / q, sx, sy) and \
                    not self._dark_way(u.x, u.y, sx, sy):
                continue  # a dark gap between pools it could only reach through the light
            if dim and self.dim_way(u, sx, sy, entry=True) is None:
                continue  # step 38 round 1: nor does a wounded one walk through light to get there
            return d, (sx, sy)
        return None

    def _gate_entry(self, u, x, y, reach):
        """RP item 6, a broken gate is a way in: (walked metres to the dark, (stand x, y), (gate x, y)) for a deep kill or
        the last-resort lunge at x, y through a gate its side saw broken, or None. The nearest one."""
        best = None
        ways = [((row[2] + row[4]) / 2, (row[3] + row[5]) / 2) for row, _light in self.vrows.values()
                if row[12] and fang_village.KINDS[row[1]] == "gate"]
        for gx, gy in (*ways, *self.known_gaps()):  # VB4: a fallen piece its side knows of, just so
            leg = math.hypot(gx - x, gy - y)
            if leg < 1.0 or leg >= (reach if best is None else best[0]) or \
                    not self._open_line(x, y, (gx - x) / leg, (gy - y) / leg, 1.0, leg):
                continue
            ent = self._visit_entry(u, gx, gy, reach - leg, start=0.0)
            if ent is not None and (best is None or leg + ent[0] < best[0]):
                best = (leg + ent[0], ent[1], (gx, gy))
        return best

    def _walk_s(self, u, x, y):
        """Seconds (x f) of its dark walk to an entry at x, y."""
        px, py, d = u.x, u.y, 0.0
        for wx, wy in self._dark_route(u, x, y):
            d += math.hypot(wx - px, wy - py)
            px, py = wx, wy
        return d / VISIT_SPEED

    def _in_time(self, u, v, x, y):
        """(seconds of walk to an entry at x, y, whether that still gives tonight's first blow by second 120)."""
        if v["contact"]:
            return 0.0, True
        walk = self._walk_s(u, x, y)
        return walk, self.night_t() / self._f() + walk * WALK_SLACK + 4.0 <= FIRST_BLOW_S

    def visit_affords(self, u, threat):
        """Item 3.1, inside the lit village: threat x 3 s within the skill's share of its blood (item 1c: the opener's,
        at the look, at the entry and on the way in)."""
        share = VISIT_SHARE[self.bot_skill]
        v = self._visit_now(u)
        if v is not None and v["open"] and not self.night_kills.get(self.day, 0):
            share = max(share, OPEN_SHARE)
        return threat * THREAT_VISIT_S <= share * max(0.0, u.hp)

    def _opens(self, u):
        """Item 1c: is u, at its look, the coven's opener? Nobody killed yet tonight, no other opener under way, room in
        the aim, and the most blood of the bots with no entry under way that could look now (the coven's plan: no
        perception). One still without its contact at second 92 lunges first."""
        if self.night_kills.get(self.day, 0) or not self.aim_room(u):
            return False
        late = self.night_t() >= OPEN_LUNGE_S * self._f()
        best = None
        for o, v in self._visits():
            if v["open"] and v["kind"] is not None and v["stage"] != "out":
                if o is not u:
                    return False
                continue
            if v["stage"] not in ("wait", "approach") or v["kind"] is not None or self.t < v["next"] or \
                    late and not v["contact"] or o is not u and (o.act is not None or o.target is not None or
                                                                 o.flee is not None or self._hunting(o) is not None):
                continue
            if best is None or (-o.hp, o.uid) < best[0]:
                best = (-o.hp, o.uid), o
        return best is not None and best[1] is u

    def deep_reach(self):
        """How deep the last-resort lunge goes: in, its one blow and out again within the light of the night's row."""
        return (visit_row(self.bot_skill, self.day)["light"] - 1.0) * VISIT_SPEED / 2.0

    def _melee_at(self, u, x, px, py, humans):
        """dps of everybody it sees within WOUND_R of px, py, x left out; the bows are the volleys."""
        close = [h for h in humans if math.hypot(h.x - px, h.y - py) <= WOUND_R and not (
            h.kind == self.SOLDIER and (h.w or "bow") == "bow")]
        return self.bot_threat(x, px, py, close, bot=u)

    def deep_affords(self, u, x, px, py, humans, seconds):
        """Item 5: a deep kill of x (two blows) with `seconds` of light walk still ahead leaves DEEP_RESERVE of its
        blood: two seconds beside everybody it sees within 5 m, the volleys and a hero's blow. x None: it is out of
        u's view, so its HP isn't read."""
        if x is not None and x.hp > DEEP_STAY_S * self.blow_dmg(u, x):
            return False
        bows, stay = self.bows_near(u, px, py), DEEP_STAY_S
        if self.beasts_inside(u):  # VB4 item 15: they draw half the arrows, and one blow is enough for most
            bows, stay = math.ceil(bows / 2), WOUND_STAY_S if x is None or x.hp <= self.blow_dmg(u, x) else DEEP_STAY_S
        lost = self._melee_at(u, x, px, py, humans) * stay + BLOW_COST + ARROW_COST * bows * deep_volleys(seconds)
        return lost <= u.hp - DEEP_RESERVE * u.max

    def wound_affords(self, u, x, px, py, humans, depth):
        """The last-resort lunge at x (seen at px, py; None: a building struck from there): one second beside
        everybody it sees close enough to reach it there, the volleys of the way in and out, and a hero's blow still
        leave it the reserve. That is the owner's only bar, the risk of death."""
        lost = self._melee_at(u, x, px, py, humans) * WOUND_STAY_S + BLOW_COST + \
            ARROW_COST * self.bows_near(u, px, py) * lunge_volleys(depth)
        return lost <= u.hp - LINE_RESERVE * u.max

    def _in_lit_village(self, x, y):
        return math.hypot(x - self.m["village"]["x"], y - self.m["village"]["y"]) <= self.known_lit_r()

    def _reach(self, kind, wound):
        """How far from the dark the prey of such an entry may stand."""
        from .fang_vampire import BOT_DRAG_MAX
        if kind == "deep":
            return deep_kill_m(self.bot_skill, self.day)
        if kind == "lunge":
            return self.deep_reach() if wound else LUNGE_MAX_M
        return min(ENTRY_MAX_M, BOT_DRAG_MAX - STAND_M)

    def _visit_deep(self, u, humans):
        """Item 5's deep kill: a worker it sees in the lit village, too deep for a take, that `deep_affords` allows; the
        lowest threat first, then the nearest. As `_visit_prey`, or None."""
        reach = self._reach("deep", False)
        v, cands = self.visit_of(u), []
        if u.hp < LINE_MIN * u.max:
            return None
        vx, vy, lit_r = self.m["village"]["x"], self.m["village"]["y"], self.known_lit_r()
        known = self._mem(u).seen
        dps = [(h, h.x, h.y, self._dps_of(h, known)) for h in humans if not (
            h.kind == self.SOLDIER and (h.w or "bow") == "bow")]  # `_melee_at`, reckoned once a look
        most = (u.hp - DEEP_RESERVE * u.max - BLOW_COST) / DEEP_STAY_S  # the threat it can pay with no bow in reach
        for uid in self.bot_live(u):
            x = self.units.get(uid)
            if x is None or not x.alive or x.kind != self.VILLAGER or math.hypot(x.x - vx, x.y - vy) > lit_r:
                continue
            threat = sum(p for h, hx, hy, p in dps if h is not x and math.hypot(hx - x.x, hy - x.y) <= WOUND_R)
            if threat <= most and not self._claimed(u, uid, x.x, x.y):
                cands.append((threat, math.hypot(x.x - u.x, x.y - u.y), uid, x))
        cands.sort(key=lambda e: e[:3])
        far = None
        for _t, _d, uid, x in cands[:DEEP_TRIES]:
            ent = self._visit_entry(u, x.x, x.y, reach) or self._gate_entry(u, x.x, x.y, reach)
            if ent is None:
                continue
            far_in = self._sum_depth(x.x, x.y, ent[0])
            if not self.deep_affords(u, x, x.x, x.y, humans, 2.0 * far_in / VISIT_SPEED):
                continue
            out = {"uid": uid, "at": (x.x, x.y), "depth": ent[0], "stand": ent[1], "sum": far_in,
                   "via": ent[2] if len(ent) > 2 else None}
            walk, soon = self._in_time(u, v, *ent[1])
            if soon:
                return out
            if walk * WALK_SLACK < APPROACH_S:
                far = min(far, (walk, uid, out)) if far else (walk, uid, out)
        return far and far[2]

    def _visit_prey(self, u, humans, lunge=False, wound=False):
        """Item 2's prey, or None: {"uid", "at", "depth", "stand"}. Workers it sees or saw <= 10 s ago inside the lit
        village, at most 9 m from the dark (a take: with a dark spot within the 10 m drag), under item 3's threat rule;
        a soldier or hero only by today's rule (alone, blood >= 0.75). A full take that fits tonight's light first, then
        the lowest threat, then the nearest. `wound`: the last-resort lunge's
        (`wound_affords`, `_may_strike`; the HP it reads is what a player sees too)."""
        from .fang_vampire import BIG_PREY_BLOOD, THREAT_R
        since = self.t - PREY_SEEN_S * self._f()
        live = self.bot_live(u)
        blood = u.hp / u.max if u.max else 0.0
        light = visit_row(self.bot_skill, self.day)["light"]
        cands = []
        vx, vy, lit_r = self.m["village"]["x"], self.m["village"]["y"], self.known_lit_r()
        known = self._mem(u).seen
        dps = [(h, h.x, h.y, self._dps_of(h, known)) for h in humans]  # `bot_threat`, summed once a look
        hunted = {o.prey for o, _ in self._visits() if o is not u} if wound else ()  # never two lunges at one person
        for uid, e in self.knowledge(u.pid).seen.items():
            kind = e.get("kind")
            if e["t"] < since or kind not in (self.VILLAGER, self.SOLDIER, self.HERO):
                continue
            x = self.units.get(uid)
            if uid in live:
                if x is None or not x.alive or x.post is not None or \
                        wound and (uid in hunted or not self._may_strike(u, x)):
                    continue
                px, py = x.x, x.y
            elif wound:
                continue
            else:
                px, py = e["x"], e["y"]
            if math.hypot(px - vx, py - vy) > lit_r:
                continue  # out in the dark today's rule holds (`_bot_prey`)
            if kind != self.VILLAGER and (blood < BIG_PREY_BLOOD or any(
                    h is not x and math.hypot(h.x - px, h.y - py) <= THREAT_R for h in humans)):
                continue
            threat = sum(p for h, hx, hy, p in dps if h is not x and math.hypot(hx - px, hy - py) <= THREAT_R)
            if not wound and (not self.visit_affords(u, threat) or self._claimed(u, uid, px, py)):
                continue
            cands.append((threat, math.hypot(px - u.x, py - u.y), uid, px, py))
        if lunge:  # any of them does: the one with the shortest way round the village first
            vx, vy = self.m["village"]["x"], self.m["village"]["y"]
            a0 = math.atan2(u.y - vy, u.x - vx)
            cands.sort(key=lambda e: (abs(math.remainder(math.atan2(e[4] - vy, e[3] - vx) - a0, 2 * math.pi)), e[2]))
        else:
            cands.sort()
        reach = self._reach("lunge" if lunge else "take", wound)
        deep, far, routes = None, None, 0
        v = self.visit_of(u)
        near = (lambda d, x, y: math.hypot(x - u.x, y - u.y)) if v["slow"] else None  # step 38: called off for time
        for _t, _d, uid, px, py in cands[:DEEP_TRIES if wound else PREY_TRIES]:
            ent = self._visit_entry(u, px, py, reach, cost=self._deep_cost(u) if wound else near) or \
                wound and self._gate_entry(u, px, py, reach)
            if not ent:
                continue
            depth, stand, *via = ent
            bows, far_in = self.bows_near(u, px, py), depth if lunge else self._sum_depth(px, py, depth)
            need = lunge_blood(bows, u.max, depth) if lunge else visit_enter(bows, far_in, u.max)
            if blood < need or wound and not self.wound_affords(u, self.units[uid], px, py, humans, depth):
                continue
            out = {"uid": uid, "at": (px, py), "depth": depth, "stand": stand, "sum": far_in, "via": via[0] if via else None}
            walk, soon = self._in_time(u, v, *stand) if near is None else (self._walk_s(u, *stand), False)
            if not soon:
                if walk * WALK_SLACK < APPROACH_S:
                    far = min(far, (walk, uid, out)) if far else (walk, uid, out)
                routes += 1
                if routes >= ROUTE_TRIES:
                    break
                continue
            if lunge or take_s(depth) <= light:
                return out
            deep = deep or out
        return deep or far and far[2]

    @staticmethod
    def _deep_cost(u):
        """The last-resort lunge's entry: every metre of light counts twice (in and out), the walk there once."""
        return lambda d, x, y: 2.0 * d + math.hypot(x - u.x, y - u.y)

    def _only_wounds(self, u, x):
        return x.hp > self.blow_dmg(u, x) + 0.5

    def _may_strike(self, u, x):
        """The last-resort lunge at x: one blow only wounds it, or the coven's aim has room for the kill."""
        return self._only_wounds(u, x) or self.aim_room(u)

    def _visit_building(self, u, humans, v, show, reach=LUNGE_MAX_M):
        """Item 5's other target: the wall, gate, tower or storehouse it knows with the least threat near it, the
        nearest first, struck from a spot near the dark. {"bid", "at", "depth", "stand"} or None. When every one in
        reach is behind another bot's entry and this bot has had no contact tonight, it goes in beside it
        (ENTRY_SHARE_M): a village has few buildings at the edge of its light."""
        from .fang_vampire import THREAT_R
        rows = []
        known = self._mem(u).seen
        dps = [(h.x, h.y, self._dps_of(h, known)) for h in humans]
        for bid, snap in self.vrows.items():
            row = snap[0]
            kind = fang_village.KINDS[row[1]] if 0 <= row[1] < len(fang_village.KINDS) else None
            if kind not in LUNGE_KINDS or not row[11]:
                continue
            cx, cy = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
            threat = sum(p for hx, hy, p in dps if math.hypot(hx - cx, hy - cy) <= THREAT_R)
            rows.append((threat, math.hypot(cx - u.x, cy - u.y), bid, row))
        rows.sort(key=lambda r: r[:3])
        blood = u.hp / u.max if u.max else 0.0
        off = v["off"] if v["off"] < len(rows) else 0
        dim = far = beside = None
        others = [o["stand"] for x, o in self._visits() if x is not u and o["stand"] is not None]
        gap = ENTRY_GAP_M if v["contact"] else ENTRY_SHARE_M
        near = (lambda d, x, y: math.hypot(x - u.x, y - u.y)) if v["slow"] else None  # step 38: called off for time
        wound = reach > LUNGE_MAX_M  # the last resort's: its sum counts who stands there, as for a person
        for _t, _d, bid, row in rows[off:off + BUILDING_TRIES]:
            x0, y0, x1, y1 = row[2:6]
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            best = None
            for px, py in ((x0 - 1.6, cy), (x1 + 1.6, cy), (cx, y0 - 1.6), (cx, y1 + 1.6)):
                if not self._known_free(px, py):
                    continue
                ent = self._visit_entry(u, px, py, reach, n=12, start=0.0, gap=gap,
                                        cost=self._deep_cost(u) if wound else near)
                if ent is None or blood < lunge_blood(self.bows_near(u, px, py), u.max, ent[0]):
                    continue
                if wound and not self.wound_affords(u, None, px, py, humans, ent[0]):
                    continue
                if best is None or ent[0] < best["depth"]:
                    best = {"bid": bid, "at": (px, py), "depth": ent[0], "stand": ent[1]}
            if best is not None and any(math.hypot(x - best["stand"][0], y - best["stand"][1]) < ENTRY_GAP_M
                                        for x, y in others):
                beside = beside or best
                continue
            if best is not None and (best["depth"] > 0 or not show):
                walk, soon = self._in_time(u, v, *best["stand"]) if near is None else (self._walk_s(u, *best["stand"]), False)
                if soon:
                    return best
                if walk * WALK_SLACK < APPROACH_S:
                    far = min(far, (walk, bid, best)) if far else (walk, bid, best)
                continue
            dim = dim or best  # struck from the dark: the town only hears it
        dim = dim or far and far[2] or beside
        v["off"] = off + BUILDING_TRIES if dim is None else 0  # the next look goes on where this one stopped
        return dim

    # --- one last blow (step 38)
    def _blow_due(self, u, left):
        """u goes for its one last blow now: no contact of its own tonight, not the blood for the edge lunge, not sent yet, and
        the most blood of the coven's bots of whom that holds. One at a time; near the end of the window the next sets out while
        the one before still walks (and one busy with something else is passed over). (The coven's plan: no perception.)"""
        f = self._f()
        out = self.sent_out.get(self.day, ())
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]

        def weak(o):
            return o.hp < self.blow_need(o, self.bows_near(o, vx, vy)) * o.max
        if left > SENT_LEFT_S * f or u.uid in out or self.t < self.visit_of(u)["blow_next"] or not weak(u):
            return False
        late = left <= SENT_WAIT_S * f
        for o, v in self._visits():
            if o is u:
                continue
            if v["sent"] and v["kind"] is not None and (v["stage"] == "contact" or v["stage"] == "approach" and not late):
                return False
            if v["contact"] or o.uid in out or self.t < v["blow_next"] or v["stage"] not in ("wait", "approach") or v["kind"] is not None or not weak(o) or late and (
                    o.act is not None or o.target is not None or o.flee is not None or self.t < v["next"]):
                continue
            if (-o.hp, o.uid) < (-u.hp, u.uid):
                return False
        return True

    def _sent_need(self, u, bows, depth):
        """The blood its last blow takes; the last living vampire of its side needs SENT_LAST more: its death ends the match."""
        last = sum(o.kind == self.VAMPIRE and o.alive for o in self.units.values()) < 2
        return sent_blood(bows, u.max, depth) + (SENT_LAST if last else 0.0)

    def _sent_ok(self, u, humans, x, y, depth):
        """Bows x volleys at x, y, or None: no blow there (a soldier or hero it sees too near, too many bows, its blood)."""
        n = self.bows_near(u, x, y)
        cost = n * sent_volleys(depth)
        if any(h.kind in (self.SOLDIER, self.HERO) and math.hypot(h.x - x, h.y - y) <= FEED_CLEAR_R for h in humans):
            return None
        return cost if cost <= SENT_COST and u.hp >= self._sent_need(u, n, depth) * u.max else None

    def _sent_building(self, u, humans, v, left):
        """The last blow's wall, gate, tower or storehouse of those its side remembers: the fewest arrows, then the
        nearest. BUILDING_TRIES of them a look (VB-R7). (True when the search is over, the pick as `_visit_building`'s or
        None). It must have the time to walk there, strike and come out before the walk home."""
        if v["spots"] is None:
            rows = []
            for bid, (row, _light) in self.vrows.items():
                if (fang_village.KINDS[row[1]] if 0 <= row[1] < len(fang_village.KINDS) else None) in LUNGE_KINDS and row[11]:
                    cx, cy = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
                    n = self.bows_near(u, cx, cy)
                    if n <= SENT_COST:
                        rows.append((n, math.hypot(cx - u.x, cy - u.y), bid, row[2:6]))
            v["spots"] = [sorted(rows), None]
        rows, best = v["spots"]
        for _ in range(BUILDING_TRIES):
            if not rows or best is not None and best[:2] <= rows[0][:2]:
                return True, best and best[-1]
            _n, dist, bid, (x0, y0, x1, y1) = rows.pop(0)
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            for px, py in ((x0 - 1.6, cy), (x1 + 1.6, cy), (cx, y0 - 1.6), (cx, y1 + 1.6)):
                ent = self._visit_entry(u, px, py, SENT_DEPTH_M, n=12, start=0.0, gap=0.0) if self._known_free(px, py) else None
                cost = self._sent_ok(u, humans, px, py, ent[0]) if ent is not None else None
                if cost is None or best is not None and best[:3] <= (cost, dist, ent[0]):
                    continue
                walk = self._walk_s(u, *ent[1]) * WALK_SLACK
                if walk < APPROACH_S and (walk + 2 * ent[0] / VISIT_SPEED + CONTACT_S) * self._f() < left:
                    best = (cost, dist, ent[0], {"bid": bid, "at": (px, py), "depth": ent[0], "stand": ent[1]})
        v["spots"][1] = best
        return False, None

    def _drag_spot(self, u, b, humans, left_s):
        """The dark spot it drags the body to: the nearest one it knows within BOT_DRAG_MAX of it, straight and open,
        within the light it has left, where nobody it sees stands within 8 m of the body if there is one. None: no
        dark spot in reach (it never drags "toward the nest" on a visit)."""
        from .fang_vampire import BOT_DRAG_MAX, GRIP_M
        reach = BOT_DRAG_MAX - STAND_M
        near = [h for h in humans if math.hypot(h.x - b.x, h.y - b.y) <= BOT_DRAG_MAX + FEED_CLEAR_R]
        best = nearest = None
        for d, c, s in self.dark_rays(b.x, b.y, RAYS, reach):
            if best is not None and d + STAND_M >= best[0]:
                break
            if not self._open_line(b.x, b.y, c, s, 0.0, d + STAND_M):
                continue
            if nearest is None:
                nearest = (b.x + (d + STAND_M) * c, b.y + (d + STAND_M) * s)
            if d > left_s:
                break  # further out than its light lasts: so are the rest
            r = d + STAND_M
            while r <= BOT_DRAG_MAX and (best is None or r < best[0]):
                bx, by = b.x + (r - GRIP_M) * c, b.y + (r - GRIP_M) * s
                sx, sy = b.x + r * c, b.y + r * s
                if not self._known_free(sx, sy) or self.bot_light(bx, by) >= self.T_DETECT:
                    break
                if all(math.hypot(h.x - bx, h.y - by) > FEED_CLEAR_R + 0.3 for h in near):
                    best = (r, (sx, sy))
                    break
                r += 1.0
        return best[1] if best is not None else nearest

    def bot_take_choice(self, u, b):
        """What the bot does with somebody it dragged into the dark: "feed", or "enchant" once possession is built.
        It always feeds for now (any later choice uses `self.rng` only: VB-R9)."""
        return "feed"

    # ------------------------------------------------------------------------------------------- blood
    def visit_hunger(self, u):
        """Item 6: while tonight's visit is still ahead, the blood share below which it feeds on animals first. It
        starts only where it feeds on animals anyway (under 60%, N12), and then goes on until its blood lets it in."""
        v = self._visit_now(u)
        if v is None or v["stage"] not in ("wait", "approach") or not u.max or not self.aim_room(u):
            return 0.0
        bows = self.bows_near(u, self.m["village"]["x"], self.m["village"]["y"])
        need = visit_enter(bows, 0.0, u.max)
        need = need if need <= 1.0 else lunge_blood(bows, u.max)  # too many bows for any take: the lunge's
        blood = u.hp / u.max
        v["hungry"] = blood < need and (v["hungry"] or blood < ENTER_BLOOD)
        return need if v["hungry"] else 0.0

    def recover_hunger(self, u):
        """Item 6, recover before the next night: once tonight's visits are over, and by day, a bot that fell under
        the built 60% goes on feeding on animals until 80%. The blood share it feeds below, or 0."""
        from .fang_vampire import ANIMAL_BLOOD
        v = self._visit_now(u)
        if u.pid not in self.bots or not u.max or self.night() and (
                v is None or v["stage"] not in ("done", "skipped") and not (v["contact"] and self.beside_person())):
            return 0.0
        blood = u.hp / u.max
        if self.beside_person() and self.night():
            return RECOVER_BLOOD if blood < RECOVER_BLOOD else 0.0  # VB4 item 11: from any blood below that
        u.recovers = blood < ANIMAL_BLOOD or blood < RECOVER_BLOOD and getattr(u, "recovers", False)
        return RECOVER_BLOOD if u.recovers else 0.0

    def visit_first(self, u, hp):
        """Tonight's first contact is still to come, and with only `hp` blood left it couldn't go in for a take."""
        v = self._visit_now(u)
        if v is None or v["contact"] or v["stage"] not in ("wait", "approach") or u.pid not in self.bots:
            return False
        need = visit_enter(self.bows_near(u, self.m["village"]["x"], self.m["village"]["y"]), 0.0, u.max)
        return hp / u.max < need <= u.hp / u.max

    # ------------------------------------------------------------------------------------------- every tick
    def visit_tick(self, u, dt):
        """Between thinks: the light clock, and the straight moves of an entry. True while the visit moves u."""
        v = self._visit_now(u)
        if v is None or not self.on_visit(u):
            return False
        if u.lit if v["kind"] == "lurk" else u.in_pool:  # a lurk alone knows shadows: waiting there costs no light
            v["lit"] += dt
            if v["lit_t"] is None:
                v["lit_t"] = self.t
        stage = v["stage"]
        if stage == "approach":
            if math.hypot(v["stand"][0] - u.x, v["stand"][1] - u.y) > 1.0:
                return False  # walks its path as any bot
            self._halt(u)  # there: stands until its next think takes it in (no overshoot between two thinks)
            return True
        if stage == "contact":
            self._contact_tick(u, v)
        elif stage == "sneak":
            self._sneak_tick(u, v, dt)
        elif stage == "lurk":
            pass  # it stands still; `_lurk_think` ends it
        elif stage == "sabotage":
            self._sabotage_tick_bot(u, v)
        elif stage == "claw":
            self._claw_tick(u, v)
        elif stage == "drag":
            self._visit_drag_tick(u, v)
        elif stage == "feed":
            self._visit_feed_tick(u, v)
        elif stage == "out" and v["exit2"] is not None and math.hypot(v["exit"][0] - u.x, v["exit"][1] - u.y) <= 0.8:
            v["exit"], v["exit2"] = v["exit2"], v["exits"].pop(0) if v["exits"] else None  # through the broken gate, and on
            self._steer(u, *v["exit"])
        elif stage == "out" and v["exit"] is not None:
            if not u.in_pool and math.hypot(v["exit"][0] - u.x, v["exit"][1] - u.y) <= 0.8 or \
                    self.t - v["t"] > (v["depth"] / VISIT_SPEED + CONTACT_S) * self._f():
                v["exit"], v["exit2"], v["point_t"] = None, None, -math.inf  # in the dark (or the way is blocked): walk on from here
                self._halt(u)
            else:
                self._steer(u, *v["exit"])
        else:
            return False
        return True

    def _light_left(self, v):
        edge = v["kind"] == "lunge" and not v["wound"]
        limit = LUNGE_LIT_S if edge else visit_row(self.bot_skill, self.day)["light"]
        return limit * self._f() - v["lit"]

    def _contact_tick(self, u, v):
        f = self._f()
        back = v["depth"] / VISIT_SPEED * f
        lunge, deep = v["kind"] == "lunge", v["kind"] == "deep"
        # a lunge must be out again within its 5 s of light, so it leaves with the way back still in hand
        if self._light_left(v) <= (back if lunge else back - 0.5 * f if deep else 0.0):
            return self._visit_out(u, v, "light", clean=lunge and v["blows"] > 0)
        start = v["lit_t"] if v["lit_t"] is not None else v["t"] + STAND_M / VISIT_SPEED * f
        if not v["blows"] and self.t - start > back + CONTACT_S * f:
            return self._visit_out(u, v, "no blow")
        if self.t - v["t"] > (visit_row(self.bot_skill, self.day)["light"] + CONTACT_S) * f:
            return self._visit_out(u, v, "time")  # a fight in a dark gap ends too
        if v["sent"] and v["blows"]:
            return self._visit_out(u, v, "lunge", clean=True)  # step 38: one blow, and home
        if v["bid"] is not None:
            return self._contact_building(u, v, f)
        if v["via"] is not None and not v["thru"]:  # in through a broken gate first
            v["thru"] = math.hypot(v["via"][0] - u.x, v["via"][1] - u.y) <= 0.8
            return self._steer(u, *v["via"])
        x = self.units.get(v["prey"])
        if lunge and v["blows"]:
            return self._visit_out(u, v, "lunge", clean=True)
        if x is not None and not x.alive and v["blows"] and math.hypot(x.x - u.x, x.y - u.y) <= 2.5:  # dead at its feet
            if deep:
                return self._visit_out(u, v, "killed")  # the body stays where it fell
            return self._visit_grip(u, v, x)
        seen = x is not None and x.uid in self.bot_live(u)
        if seen and not x.alive:
            return self._visit_out(u, v, "prey gone")
        if seen and v["wound"] and not v["claim"] and not self._only_wounds(u, x):
            return self._visit_out(u, v, "lunge", clean=True)
        if v["engaged"] is not None:
            if seen:
                if u.target != x.uid:
                    self._visit_out(u, v, "lost")  # a wall between: `_strike` let it go
                return None
            u.target, v["engaged"] = None, None
        # VB-R1: out of its view, only where it last saw it (nothing else of x is read), and out if it isn't there
        px, py = (x.x, x.y) if seen else self._last_seen(u, v)
        d = math.hypot(px - u.x, py - u.y)
        if not seen and d <= LOST_M:
            return self._visit_out(u, v, "lost")
        if d <= 7.5 and (seen or self.thinks(u)):
            humans = self._seen_humans(self.bot_live(u))
            if not (self.wound_affords(u, x, px, py, humans, v["depth"]) if v["wound"] else
                    self.deep_affords(u, x if seen else None, px, py, humans,
                                      2.0 * v["sum"] / VISIT_SPEED - v["lit"] / self._f())
                    if deep else
                    self.visit_affords(u, self.bot_threat(x, px, py, humans, bot=u))):
                return self._visit_out(u, v, "threat")
            if seen and self.engage(u, x.uid):
                v["engaged"] = self.t  # from here `_strike` closes in, straight
                return None
        self._steer(u, px, py)
        return None

    def _last_seen(self, u, v):
        """Where u last saw its visit's prey (its own K1 store)."""
        e = self.knowledge(u.pid).seen.get(v["prey"])
        return (e["x"], e["y"]) if e is not None else v["at"]

    def _contact_building(self, u, v, f):
        b = self.buildings.get(v["bid"])
        if v["engaged"] is not None:
            claw = b is not None and b.kind in ("wall", "gate") and not self.beside_person()  # VB4 item 10: one blow
            if u.target is None or v["blows"] and (not claw or self.t - v["engaged"] >= LUNGE_CLAW_S * f):
                self._visit_out(u, v, "lunge", clean=v["blows"] > 0)
            return
        if v["wound"] and math.hypot(v["at"][0] - u.x, v["at"][1] - u.y) <= 7.5 and not self.wound_affords(
                u, None, *v["at"], self._seen_humans(self.bot_live(u)), v["depth"]):
            self._visit_out(u, v, "threat")
        elif self.engage(u, None, v["bid"]):  # within the 2 m reach
            v["engaged"] = self.t
            self._halt(u)
        elif math.hypot(v["at"][0] - u.x, v["at"][1] - u.y) <= 0.3:
            self._visit_out(u, v, "gone")  # nothing there any more
        else:
            self._steer(u, *v["at"])

    def _visit_grip(self, u, v, b):
        """The prey is dead at its feet: grip at once, unless it already lies in the dark with nobody near."""
        humans = self._seen_humans(self.bot_live(u))
        lurk = v["kind"] == "lurk"  # step 38: into the shadow it came from, dark by the light the body lies in
        if (self.torch_light if lurk else self.pool_light)(b.x, b.y) < self.T_DETECT and self._feed_clear(b, humans):
            return self._visit_feed(u, v, b)
        spot = self._lurk_drag_spot(v, b) if lurk else self._drag_spot(u, b, humans, self._light_left(v) / self._f())
        if spot is None or not self.start_grip(u, b):  # to a dark spot to feed at, not a hide (N16)
            v["dropped"].add(b.uid)
            return self._visit_out(u, v, "no spot")
        v["spot"] = u.drag_to = spot
        self._visit_stage(v, "drag")
        return None

    @staticmethod
    def _feed_clear(b, humans):
        return not any(math.hypot(h.x - b.x, h.y - b.y) <= FEED_CLEAR_R for h in humans)

    def _visit_drag_tick(self, u, v):
        b = self.units.get(u.act[1]) if u.act is not None and u.act[0] == "drag" else None
        if b is None:
            return self._visit_out(u, v, "dropped")
        dark = (self.torch_light if v["kind"] == "lurk" else self.pool_light)(b.x, b.y) < self.T_DETECT  # the body in its own hands
        there = math.hypot(v["spot"][0] - u.x, v["spot"][1] - u.y) <= 0.3
        if dark and (there or self.thinks(u)):
            if self._feed_clear(b, self._seen_humans(self.bot_live(u))):
                self.drop_body(u)
                return self._visit_feed(u, v, b)
        if there or self._light_left(v) <= 0 or self.t - v["t"] >= DRAG_S * self._f():
            return self._visit_out(u, v, "drag")
        dx, dy = v["spot"][0] - u.x, v["spot"][1] - u.y
        d = math.hypot(dx, dy) or 1.0
        u.path, u.preq, u.dest = [], None, None
        u.mx, u.my = dx / d, dy / d  # `_drag_tick` walks it backward with the body
        return None

    def _visit_feed(self, u, v, b):
        self._halt(u)
        if self.bot_take_choice(u, b) != "feed" or not self.start_feed(u, b):
            v["dropped"].add(b.uid)
            return self._visit_out(u, v, "feed")
        self._visit_stage(v, "feed")
        return None

    def _visit_feed_tick(self, u, v):
        from .fang_vampire import BOT_HIDE
        b = self.units.get(v["prey"])
        if u.act is None or u.act[0] != "feed":
            fed = b is not None and b.drained
            self._visit_out(u, v, "fed" if fed else "feed", clean=fed)
            if fed and v["kind"] == "lurk":
                u.left_bodies.add(b.uid)  # it stays in the shadow: no drag through the town to hide it
            elif fed and b.uid not in u.left_bodies:  # N12: the one hide-or-leave choice a drained body gets, as built
                u.left_bodies.add(b.uid)
                humans = self._seen_humans(self.bot_live(u))
                if self._feed_clear(b, humans) and self.rng.random() < BOT_HIDE.get(self.bot_skill, 0.5) and \
                        self.start_hide(u, b):
                    u.drag_to = self.bot_drag_spot(u, b, humans)
                    v["hide"], v["exit"] = True, None
        elif self.t - v["t"] >= FEED_S * self._f():
            self._visit_out(u, v, "feed")

    # ------------------------------------------------------------------------------------------- each think
    def visit_think(self, u, humans, blood):
        """The visit's think (4 Hz). True when it decided what u does; False leaves u to its other plans."""
        if not self.night():
            return False
        v = self.visit_of(u)
        if v["stage"] in ("done", "skipped"):
            return False
        self.lurk_passers(u)
        f = self._f()
        need = self.blow_home_s(u, v, self.home_need_s(u))
        if self.left <= need:  # the walk home beats every stage
            self._visit_end(u, v, blood)
            return False
        if v["stage"] == "wait":
            if self.night_t() < WAIT_S * f and not self.known_gaps():  # VB4: an open gap is no wall to settle behind
                return False
            self._visit_stage(v, "approach")
            bows = self.bows_near(u, self.m["village"]["x"], self.m["village"]["y"])
            v["low"] = blood < min(1.0, visit_enter(bows, 0.0, u.max))  # item 2: this one may come by second 155
        if v["stage"] == "approach":
            if v["kind"] is None:
                return self._visit_look(u, v, humans, blood, need)
            return self._visit_approach(u, v, humans, blood)
        if v["stage"] != "out" and self._visit_hurt(u, v, humans, blood):
            return True
        if v["stage"] == "out":
            return self._visit_out_think(u, v, humans, blood)
        if v["stage"] == "lurk":
            return self._lurk_think(u, v, humans)
        return True

    def _visit_hurt(self, u, v, humans, blood):
        """Item 4: breaks off after two melee blows, under the line (while it can still be shot), or with a soldier or
        hero on it as it drags; a feed ends when anybody it sees comes near."""
        from .fang_assault import CLAW_BLOOD
        from .fang_vampire import BREAK_HITS
        b = self.units.get(v["prey"])
        why = None
        if u.blows_taken >= BREAK_HITS:
            why = "blows"
        elif v["kind"] == "claw":
            why = "blood" if blood < CLAW_BLOOD else None  # VB4 item 12
        elif v["stage"] == "feed":
            if b is not None and not self._feed_clear(b, humans):
                why = "seen"
        elif v["sent"] and v["bid"] is not None:
            bows = self.bows_near(u, *v["at"])
            if not v["blows"] and blood < sent_blood(bows, u.max, v["depth"]) - (ARROW_COST * bows + BLOW_COST) / u.max:
                why = "blood"
        elif v["bid"] is not None and v["kind"] == "lunge" and self.beside_person():
            if blood < self.blow_line(u, v):
                why = "blood"
        elif blood < (LINE_MIN if v["kind"] == "deep" else (lunge_line if v["kind"] == "lunge" else visit_line)(
                self.bows_near(u, u.x, u.y), v["depth"] if v["kind"] == "lunge" else v["sum"], u.max)):
            why = "blood"
        elif v["stage"] == "drag" and any(h.kind in (self.SOLDIER, self.HERO) and
                                          math.hypot(h.x - u.x, h.y - u.y) <= DRAG_ARMED_R for h in humans):
            why = "armed"
        if why is None:
            return False
        self._visit_out(u, v, why)
        return True

    def _visit_look(self, u, v, humans, blood, need):
        """No entry yet: once a second a look for prey, or for the edge lunge when it is due."""
        f = self._f()
        left = self.left - need
        if left <= LAST_ENTRY_S * f:
            self._visit_end(u, v, blood)
            return False
        if u.act is not None or u.target is not None or u.flee is not None or self.t < v["next"] or self.t < v["look"]:
            return False
        if u.prey is not None and (p := self.units.get(u.prey)) is not None and p.side == self.HUMANS_SIDE:
            return False  # picking somebody off in the dark: that first
        v["look"] = self.t + LOOK_S
        if v["since"] is None:
            v["since"] = self.t
        if self.pair_holds(u):
            return False  # VB4 item 8: its beasts are at the wall, it waits in the dark
        room = self.aim_room(u)
        first = not v["contact"]
        wait = first and self.lunge_waits(u)  # VB4 item 8: beasts before the blow
        v["last"] = v["last"] and first and not wait
        full = self.night_kills.get(self.day, 0) >= self.aim_tonight()
        # beside a person (Normal, Hard) it keeps coming back all night (owner 2026-12-31: "isn't aggressive enough"): with the
        # aim met or claimed it strikes the town's buildings, so the people it kills stay the aim's
        again = self.pairs() and not first
        show = not first and (not v["shown"] and (full or left <= SHOW_LEFT_S * f) or again and not room)
        if not room and not first and not show:
            if full:
                self._visit_end(u, v, blood)  # the coven has enough for tonight, and the town saw it
            return False  # another bot only claims the last one: it prowls on, and goes in if that one fails
        v["open"] = opens = self._opens(u)
        if opens and first:
            v["last"] = False  # item 1c: no lunge before second 92 (from then on one without its contact never opens)
        lunge = show or first and not opens and not wait and (not room or v["tries"] >= 2 or self.night_t() >=
                                                 (LUNGE_AGAIN_S if v["tries"] else LUNGE_BY_S) * f)
        pick, kind, wound = None, "take", False
        v["sent"] = False
        if first and self._blow_due(u, left):  # step 38: it hasn't the blood for the rest below, so this search alone
            over, pick = self._sent_building(u, humans, v, left)
            if over:
                v["sent"] = pick is not None
                if pick is not None:
                    self.sent_out.setdefault(self.day, []).append(u.uid)  # once a night, whatever comes of it
                else:
                    v["nowhere"] = True
                    v["spots"], v["blow_next"] = None, self.t + SENT_EVERY * f
            kind = "lunge"
        elif room and not lunge and not v["last"]:
            if not v["deep"] and self.lurk_room(u, v):  # step 38: from the lurks' night on, first
                pick = self._lurk_pick(u, humans, v)
                kind = "lurk" if pick is not None else kind
            if pick is not None:
                pass
            elif v["deep"]:  # VB-R7: one search a look, so the deep kill's comes a look after the take's found nobody
                pick = self._visit_deep(u, humans)
                kind = "deep" if pick is not None else kind
                if pick is None and (pick := self._visit_sabotage(u, humans, v)) is not None:
                    kind = "sabotage"  # RP item 6: nobody it may take or kill (this look and the one before)
            else:
                pick = self._visit_prey(u, humans)
            v["deep"] = pick is None and not v["deep"]
        if kind == "lunge":
            pass
        elif pick is None and v["last"]:
            # nobody it may take, no building near the dark either (a village round its brazier stands 12-17 m deep):
            # contact every night is the owner's rule, so the last resort: the night's whole light for one blow and
            # out again, that only wounds or has room in the aim
            kind, v["last"] = "lunge", False
            pick = self._visit_prey(u, humans, lunge=True, wound=True)
            if pick is None and not self.beside_person():  # (VB4 item 10: `edge_blow` looked that deep already)
                pick = self._visit_building(u, humans, v, False, self.deep_reach())
            wound = pick is not None
        elif pick is None and (lunge or (again or first and not opens and not wait) and self.t - v["since"] >= NO_PREY_S * f) and self.beside_person():
            kind = "lunge"  # VB4 item 10: somebody at the edge, else one blow where the dark is nearest
            if v["edge"] is None and room and not show:
                pick = self._visit_prey(u, humans, lunge=True)
            if pick is None:
                over, pick = self.edge_blow(u, humans, v, show)
                if not over:
                    v["look"] = self.t  # one side of a building a think
                    return False
                wound = pick is not None and pick["depth"] > LUNGE_MAX_M
            v["last"] = pick is None and first
        elif pick is None and not self.beside_person() and (lunge or first and not opens and self.t - v["since"] >= NO_PREY_S * f):
            kind = "lunge"
            failed = first and v["tries"] >= 1  # people it couldn't get at once already: now what doesn't walk away
            if failed:
                pick = self._visit_building(u, humans, v, show)
            if pick is None and room and not show:
                pick = self._visit_prey(u, humans, lunge=True)
            if pick is None and not failed:
                pick = self._visit_building(u, humans, v, show)
            v["last"] = pick is None and first  # VB-R7: that search is the next look's, never on top of this one
        if pick is None:
            return False
        self.feint_cancel(u)
        if u.prey is not None:
            u.prey = None
        v["walk"] = self._walk_s(u, *pick["stand"])
        v["open"] = opens and kind not in ("lunge", "sabotage", "lurk")
        v.update(sum=pick.get("sum", pick["depth"]), run=pick["depth"], slow=False, via=pick.get("via"), thru=False, exit2=None, sab=None)
        v.update(kind=kind, prey=pick.get("uid"), bid=pick.get("bid"),
                 claim=kind == "lurk" or "uid" in pick and not (wound and self._only_wounds(u, self.units[pick["uid"]])),
                 wound=wound, at=pick["at"], depth=pick["depth"], stand=pick["stand"], lit=0.0, lit_t=None,
                 blows=0, engaged=None, clean=False,
                 way=None, way_t=-math.inf, spot=None, hide=False)
        u.prey, u.goal = v["prey"], None
        self.bn(u)["wait"] = None  # a siege goes on without it; it looks for a new wait spot after
        self._visit_stage(v, "approach")
        return self._visit_approach(u, v, humans, blood)

    def _visit_give_up(self, u, v, why, tried=True):
        """The way in came to nothing (`why`, for the tests' log): drop the entry (and the claim) and look again."""
        v["gave"].append((round(self.night_t() / self._f()), v["kind"], why))
        v["lurk_off"], v["slow"] = v["kind"] == "lurk", why == "walk"
        v.update(kind=None, prey=None, bid=None, claim=False, stand=None, since=self.t, open=False)
        v["tries"] += tried
        u.prey = None
        self._halt(u)

    def _visit_approach(self, u, v, humans, blood):
        f = self._f()
        late = not v["contact"] and v["kind"] == "take" and self.night_t() > (LUNGE_BY_S + 20.0) * f and not self.lunge_waits(u)
        limit = max(APPROACH_S, min(APPROACH_MAX_S, v["walk"] * 1.3 + 6.0))
        if self.t - v["t"] > limit * f or late:
            self._visit_give_up(u, v, "late" if late else "walk")
            return False
        if v["prey"] is not None and self.t >= v["look"]:
            v["look"] = self.t + LOOK_S
            if not self._visit_follow(u, v):
                self._visit_give_up(u, v, "moved off", tried=False)
                return False
        sx, sy = v["stand"]
        if math.hypot(sx - u.x, sy - u.y) <= 1.0:
            if self.t < self.no_entry_until:  # RP item 5: a brazier just fell, nobody goes in for 10 s
                self._halt(u)
                return True
            if v["kind"] == "sabotage":
                row = self._sab_row(v["bid"])
                if row is None or not self.sab_room(u, fang_village.KINDS[row[1]]) or \
                        not self.towers_ok(v["at"]) or not self.sab_ok(u, humans, v["at"], v["depth"], v["bid"]):
                    self._visit_give_up(u, v, "threat, blood or limit")
                    return False
            if v["kind"] == "lurk":
                if not self._lurk_ready(u, v, humans, blood):
                    self._visit_give_up(u, v, "seen, lit, blood or aim")
                    return False
                v["lurks"] += 1
                self.lurk_begins(u, v)
            if v["prey"] is not None and not self._visit_ready(u, v, humans, blood):
                self._visit_give_up(u, v, "threat, blood or aim")
                return False
            if v["sent"] and v["bid"] is not None:
                if any(o is not u and w["sent"] and w["stage"] == "contact" for o, w in self._visits()):
                    self._halt(u)  # one at a time
                    return True
                if self._sent_ok(u, humans, *v["at"], v["depth"]) is None:
                    self._visit_give_up(u, v, "threat or blood")
                    return False
            elif v["bid"] is not None and v["kind"] == "lunge" and (
                    blood < self.blow_need(u, self.bows_near(u, *v["at"]), v["depth"]) or
                    v["wound"] and not self.wound_affords(u, None, *v["at"], humans, v["depth"])):
                self._visit_give_up(u, v, "threat or blood")
                return False
            v["entries"] += 1
            v["lurk_off"] = False
            u.hits_taken = u.blows_taken = 0
            v["lit"], v["lit_t"], v["blows"] = 0.0, None, 0
            self._halt(u)
            self._visit_stage(v, {"sabotage": "sabotage", "lurk": "sneak"}.get(v["kind"], "contact"))
            return True
        if self.dim(u):  # step 38 round 1: under half blood it stays 2 m clear of the light, whatever stands in its way
            v["way"] = None
            if not self.bot_walk(u, sx, sy, entry=True):
                return self._visit_no_way(u, v, "dark")
            return True
        if v["way"] is None:
            v["way"] = self._dark_route(u, sx, sy)
        way = v["way"]
        while len(way) > 1 and math.hypot(way[0][0] - u.x, way[0][1] - u.y) <= 2.0:
            way.pop(0)
        if len(way) > 1 and self.t >= v["way_t"]:  # once a second: straight there as soon as that is dark
            v["way_t"] = self.t + LOOK_S
            if self._dark_way(u.x, u.y, sx, sy):
                del way[:-1]
        self._goto(u, *way[0], layer="o", repath=1.0)
        if self.beside_person() and self.no_path(u):
            return self._visit_no_way(u, v, "no way")
        return True

    def _visit_no_way(self, u, v, why):
        """No path leads to its entry: it gives that up at once, and beside a person leaves the entries about there alone
        for NO_WAY_S (it stood till its limit ran out, then picked the same one again)."""
        if self.beside_person():
            v["no_way"] = [q for q in v.get("no_way", ()) if q[1] > self.t] + [(v["stand"], self.t + NO_WAY_S * self._f())]
        self._visit_give_up(u, v, why)
        return False

    def _dark_route(self, u, x, y):
        """The way to its entry at x, y in the dark it knows: straight, else out to the ring round the lit village and
        round it (as the walk home), a list of points kept for the whole walk. No dark way round: the shorter one."""
        if self._dark_way(u.x, u.y, x, y):
            return [(x, y)]
        ways = []
        for pts in self._ways_round(u, x, y):
            if all(self._dark_way(*a, *b) for a, b in zip(pts, pts[1:])):
                return pts
            ways.append(pts)
        return ways[0]

    def _ways_round(self, u, x, y):
        """The two ways round the lit village to x, y, the shorter one first."""
        from .fang_vampire import HOME_OUT_M, HOME_STEP
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        r = self.known_lit_r() + HOME_OUT_M
        x0, y0, x1, y1 = self.m["play"]
        a0 = math.atan2(u.y - vy, u.x - vx)
        turn = math.remainder(math.atan2(y - vy, x - vx) - a0, 2 * math.pi)
        for way in sorted((turn, turn - math.copysign(2 * math.pi, turn)), key=abs):
            n = max(1, math.ceil(abs(way) / HOME_STEP))
            pts = []
            for k in range(0 if math.hypot(u.x - vx, u.y - vy) < r - 1.0 else 1, n + 1):  # inside the ring: out first
                a = a0 + way * k / n
                pts.append(self._walkable(min(max(vx + r * math.cos(a), x0 + 2), x1 - 2),
                                          min(max(vy + r * math.sin(a), y0 + 2), y1 - 2)))
            pts.append((x, y))
            yield pts

    def _visit_follow(self, u, v):
        """The prey moved: its entry moves with it. False when it lost it, or no entry is left."""
        e = self.knowledge(u.pid).seen.get(v["prey"])
        if e is None or e["t"] < self.t - PREY_SEEN_S * self._f() or not self._in_lit_village(e["x"], e["y"]):
            return False
        if math.hypot(e["x"] - v["at"][0], e["y"] - v["at"][1]) <= 1.0:
            return True
        reach = self._reach(v["kind"], v["wound"])
        ox, oy = v["stand"]  # it moves along, never to the other side of the village
        ent = self._visit_entry(u, e["x"], e["y"], reach, cost=lambda d, x, y: math.hypot(x - ox, y - oy)) or \
            v["via"] is not None and self._gate_entry(u, e["x"], e["y"], reach)
        if not ent:
            return False
        v["at"], v["depth"], v["stand"], v["way"] = (e["x"], e["y"]), ent[0], ent[1], None
        v["via"] = ent[2] if len(ent) > 2 else None
        v["sum"] = ent[0] if v["kind"] == "lunge" else self._sum_depth(e["x"], e["y"], ent[0])
        return True

    def _visit_ready(self, u, v, humans, blood):
        """At the entry, item 3 once more with what it sees now."""
        x = self.units.get(v["prey"])
        if x is None or not x.alive or x.uid not in self.bot_live(u):
            return False
        threat, bows = self.bot_threat(x, humans=humans, bot=u), self.bows_near(u, x.x, x.y)
        if v["kind"] == "deep":
            ok = self.deep_affords(u, x, x.x, x.y, humans, 2.0 * v["sum"] / VISIT_SPEED)
        else:
            ok = v["wound"] or self.visit_affords(u, threat)
        if not v["wound"] and not (ok and self.aim_room(u)):
            # more of them round it than it saw from afar: before tonight's first contact it still strikes once
            if v["contact"] or v["open"] and self.night_t() < OPEN_LUNGE_S * self._f() or not self._may_strike(u, x) or self.lunge_waits(u):
                return False
            v.update(kind="lunge", wound=True, claim=not self._only_wounds(u, x))
        if v["wound"] and not self.wound_affords(u, x, x.x, x.y, humans, v["depth"]):
            return False
        need = lunge_blood(bows, u.max, v["depth"]) if v["kind"] == "lunge" else LINE_MIN if v["kind"] == "deep" else \
            visit_enter(bows, v["sum"], u.max)
        return blood >= need

    # ------------------------------------------------------------------------------------------- out
    def _visit_out(self, u, v, why, clean=False):
        """Leaves: whatever it holds is dropped, and straight back to the nearest dark."""
        from .fang_vampire import ATTACKING
        if v["stage"] == "sabotage":
            self.sab_tries.append((self.day, u.uid, why, u.hits_taken > 0))
        if u.act is not None:
            if v["stage"] in ("drag", "feed"):
                v["dropped"].add(u.act[1])
            self.cancel_act(u)
        b = self.units.get(v["prey"])
        if b is not None and not b.alive and not b.drained and (v["blows"] or b.uid in self.bot_live(u)):
            v["dropped"].add(b.uid)  # what it had to leave stays left: no walk back into the light for it
        u.target, u.prey = None, None
        if u.state == ATTACKING:
            u.state = 0
        if not clean and v["kind"] is not None:
            v["gave"].append((round((self.night_t() or 0.0) / self._f()), v["kind"], why))
        v.update(claim=False, clean=clean, reason=why, exit=None, exit2=None, exits=[], point_t=-math.inf, open=False)
        if v["kind"] == "lurk":
            self.lurk_ends(u, v, why)
            v["depth"] = v["run"] + math.hypot(v["at"][0] - u.x, v["at"][1] - u.y)
        if u.in_pool:
            v["exit"] = v["stand"]
            if v["kind"] == "lurk":
                v["exit"], *rest = self._lurk_exits(u, v)
                v["exit2"], v["exits"] = (*rest, None)[0], rest[1:]
            elif v["via"] is not None and v["thru"]:  # back the way it came, unless the dark is straight ahead
                v["exit"], v["exit2"] = v["via"], v["stand"]
            for d, c, s in self.dark_rays(u.x, u.y, RAYS, ENTRY_MAX_M + STAND_M):
                if self._open_line(u.x, u.y, c, s, min(1.0, d), d + STAND_M):
                    v["exit"], v["exit2"], v["depth"] = (u.x + (d + STAND_M) * c, u.y + (d + STAND_M) * s), None, d
                    break
        self._halt(u)
        self._visit_stage(v, "out")

    def _visit_out_think(self, u, v, humans, blood):
        if v["hide"] and u.act is not None:
            return False  # N16: hiding the drained body in the dark, as built (`bot_drag`)
        if v["exit"] is not None:
            return True  # `visit_tick` walks it straight out
        f = self._f()
        clear = not u.in_pool and all(math.hypot(h.x - u.x, h.y - u.y) >= OUT_CLEAR_M for h in humans)
        if clear or self.t - v["t"] >= OUT_MAX_S * f:
            self._visit_over(u, v, blood)
            return False
        there = u.flee is not None and math.hypot(u.flee[0] - u.x, u.flee[1] - u.y) <= 1.0
        if u.flee is None or (there or self.t - v["t"] >= OUT_S * f) and self.t >= v["point_t"]:
            u.flee = self._flee_spot(u, humans)
            v["point_t"] = self.t + LOOK_S
        self._goto(u, *u.flee, layer="o", repath=2.0)
        return True

    def _visit_over(self, u, v, blood):
        """Out in the dark: the next entry, at once after a clean one, else after the calm (as built)."""
        f = self._f()
        u.flee, u.goal, u.hits_taken, u.blows_taken, u.engage_blood = None, None, 0, 0, blood
        self._halt(u)
        if not v["clean"] or v["kind"] == "lunge" and v["bid"] is not None and self.pairs():  # (one blow at a building, then a breath)
            calm = CALM_S if v["contact"] else CALM_FIRST_S
            u.calm = (u.x, u.y, self.t + calm * f)
            v["next"] = self.t + calm * f
        v.update(kind=None, prey=None, bid=None, stand=None, since=None, hide=False, look=-math.inf)
        self._visit_stage(v, "approach")

    def _visit_end(self, u, v, blood):
        """Tonight's visits are over: `done`, or `skipped` because its blood never let it near (the only reason)."""
        if self.on_visit(u):
            self._visit_out(u, v, "home")  # drops what it holds; the walk home takes over from here
        u.hits_taken, u.blows_taken, u.flee, u.engage_blood = 0, 0, None, blood
        v.update(kind=None, prey=None, bid=None, claim=False, stand=None, exit=None)
        at = self.night_contacts.get((self.day, u.uid))
        # near death is the only excuse: no blood for its last blow, or no spot it could afford one at (tuning round 1)
        skipped = not v["contact"] and not v["blows"] and (v["nowhere"] or blood < self._sent_need(u, 0, 0.0))
        self._visit_stage(v, "skipped" if skipped else "done")
        v["reason"] = "blood" if skipped else v["reason"]
        self.visit_log.append((self.day, u.uid, v["stage"], v["reason"], at))
