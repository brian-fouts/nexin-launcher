"""Of Fire and Fang: sabotage (docs/arcade/of-fire-and-fang.md "Numbers (RP)" items 4 to 6, docs/tech RP-R3, R4, R13 to
R20; build plan step 11). Two acts, the building's kind decides: a gate's bar is broken, a brazier is torn down.

The same act for a player's vampire and a bot: at night, standing still within MELEE_R of the footprint, a channel of
SABOTAGE_S; a hit that does damage, a move or daybreak ends it and the next try starts over. The nightly limits are the
coven's bots' only.

One flag, two readings. `Building.broken` is what is so: a broken gate lets everybody and every blow through
(`nav.barred`), a fallen brazier gives no light. What each side *knows* is the 13th value of the row it remembers: the
paths and searches of vampires and beasts go by `nav.vgate` (shut unless their side saw it broken), a side's lights by
`_seen_light`. `nav.gate` stays the gates' footprints, for whoever needs open ground (building, lit spots, stands)."""
import math

from .fang_night import LIT_SPOT
from .fang_vampire import MELEE_R, TEARING
from .fang_village import BOW_R, KINDS, NAV_FREE, TOWER_R
from .perception import SECTORS, sector

SABOTAGE_S = 3.0  # x f: the channel, bar and brazier alike
SABOTAGE_KINDS = ("gate", "brazier")
SAB_NO = {"day": "Only at night", "none": "Nothing to break here", "far": "Get closer to break it"}
# bots (item 6): night -> (successes a coven, bars only); past the last row the last row; "big": with V >= BIG_COVEN
BIG_COVEN = 3
SABOTAGE = {
    "easy": ((0, True), (0, True), (1, True), (1, True), (1, False)),
    "normal": ((0, True), (1, True), (1, False), (1, False)),
    "hard": ((0, True), (1, True), (2, False)),
}
NORMAL_TWO_FROM = 4  # Normal: from this night 2 with BIG_COVEN vampires
BRAZIERS_NIGHT = 1  # at most, a coven's bots
SAB_BLOOD = 0.6
SAB_WAIT_S = 2.0  # x f past the walk in and the channel: the stage's time limit (RP-R19)
SAB_STAND_M = 1.6  # it stands this far from the footprint
NO_ENTRY_S = 10.0  # x f after a brazier falls: no bot of the coven goes in (item 5)
# item 6b: only what nobody watches
SILENT_M, SILENT_S = 28.0, 4.0  # a bot lit this near to a tower for this long (x f) and no arrow: nobody is up there
BOW_KNOWN_S = 60.0  # x f: a bow on the ground, seen or by its arrow
SAB_LOOK_N = 6  # a look weighs the 6 nearest gates and braziers it may break (cto: a look <= 1.0 ms)
SUM_REACH_M = 30.0  # how far the blood sums look for the dark past a fallen brazier's light


def sabotage_limit(skill, night, vampires):
    """(successes the coven's bots may have that night, bars only)."""
    rows = SABOTAGE[skill]
    n, bars = rows[min(max(1, night), len(rows)) - 1]
    if skill == "normal" and night >= NORMAL_TWO_FROM and vampires >= BIG_COVEN:
        n = 2
    return n, bars


class Sabotage:
    """Mixin for `fang.Game` (needs Village, VampireCore, Repairs, BotVisit, BotNight)."""

    def _sabotage_init(self):
        self.sab_ver = 0  # a bar or a brazier changed (the statics; never `static_version`, which a watcher sees)
        self.sab_log: list = []  # (day, vampire uid, kind, t) (tests, never sent)
        self.sab_nights: dict = {}  # day -> the coven's bots' count tonight
        self.brazier_fell: dict = {}  # bid -> the day it fell last
        self.no_entry_until = -math.inf
        self.sab_tries: list = []  # (day, bot uid, why it left, was it hit): every bot that went in (tests, never sent)
        # item 6b, what the vampires' side learned of the towers (server only)
        self.tower_shots: dict = {}  # bid -> [when its first and last arrow at one of them left the bow]
        self.tower_spots: dict = {}  # bid -> (x, y) of a tower that shot at them
        self.bot_lit_since: dict = {}  # bot uid -> (day, since when it stands lit, the towers near it then; None: looked again)
        self.tower_quiet: dict = {}  # bid -> the day it let one of them stand lit
        self.ground_shots: list = []  # [(t, x, y)]
        self._vgate_dirty = False
        self._vsolid = (None, frozenset())  # (version of the vampires' memory, cells they know are built on)

    # ------------------------------------------------------------------------------------------- the act (R14)
    def sabotage_act(self, pid, u, msg):
        """A player's act {t: "sabotage", b: building id}. Malformed: a silent no-op; anything else that does nothing
        says why, and an unknown, unfinished, already broken or wrong building all read the same."""
        bid = msg.get("b")
        if type(bid) is not int or not self._follow_rate_ok(pid):
            return
        why = self.sabotage_no(u, bid)
        if why is None:
            self.start_sabotage(u, bid)
        elif why != "busy":
            self.emit("sabno", side=self.VAMPIRES_SIDE, to=pid, why=SAB_NO[why])

    def sabotage_no(self, u, bid):
        """Why u can't start on building `bid` now (a SAB_NO key or "busy"), or None. By what its side remembers: from
        out of reach the real building is never looked at, so the answer can't tell whether it still stands."""
        if u.kind != self.VAMPIRE or not u.alive or u.act is not None:
            return "busy"
        if not self.night():
            return "day"
        row = self._sab_row(bid)
        if row is None:
            return "none"
        if math.hypot(max(row[2] - u.x, 0.0, u.x - row[4]), max(row[3] - u.y, 0.0, u.y - row[5])) > MELEE_R:
            return "far"
        b = self.buildings.get(bid)
        return "none" if b is None or b.broken else None

    def _sab_row(self, bid):
        """The row the vampires remember of a finished, unbroken gate or brazier, else None."""
        snap = self.vrows.get(bid)
        if snap is None:
            return None
        row = snap[0]
        return row if row[7] == 3 and not row[12] and KINDS[row[1]] in SABOTAGE_KINDS else None

    def start_sabotage(self, u, bid):
        """Starts the channel (players and bots). False when it can't."""
        if self.sabotage_no(u, bid) is not None:
            return False
        u.target = None
        u.mx = u.my = 0.0
        u.path, u.preq, u.dest = [], None, None
        u.act = ("sabotage", bid, self.t + SABOTAGE_S * self._f(), (u.x, u.y))
        return True

    def sabotage_tick(self, u):
        """The channel, each tick: ended by a move, daybreak or the building's own end (a hit: `hurt`)."""
        _, bid, end, at = u.act
        b = self.buildings.get(bid)
        if b is None or b.broken or not self.night() or u.mx or u.my or math.hypot(u.x - at[0], u.y - at[1]) > 0.05:
            self.sabotage_stop(u)
            return
        u.state = TEARING
        u.a = math.degrees(math.atan2(b.cy - u.y, b.cx - u.x))
        if self.t >= end - 1e-9:
            self.sabotage_stop(u)
            self.sabotaged(b, u)

    def sabotage_stop(self, u):
        u.act = None
        if u.state == TEARING:
            u.state = 0

    def sabotaged(self, b, u):
        """The bar is broken, or the brazier is down."""
        b.broken, b.fix, b.unshown = True, 0.0, False
        b.struck_t = self.t  # RP-R11: it counts as a blow
        self.sab_log.append((self.day, u.uid, b.kind, self.t))
        self.sab_ver += 1
        lit = False
        if b.kind == "gate":
            self.nav.set_barred(b.bid, False)
        elif b.light is not None:
            lit, b.light[3] = bool(b.light[3]), 0
            self.brazier_fell[b.bid] = self.day
            self.no_entry_until = self.t + NO_ENTRY_S * self._f()
        # RP-R3: both sides at once, by their own eyes; who saw it burn sees it go out
        for side in (self.VAMPIRES_SIDE, self.HUMANS_SIDE):
            self._side_sees_buildings(side, only=[b], burning=lit)
        self.emit("sab", b=b.bid, kd=b.kind, a=u.uid)
        if u.pid in self.bots:
            st = self.sab_tonight()
            st["done"] += 1
            st["braziers"] += b.kind == "brazier"
            v = self._visit_now(u)
            if v is not None:
                v["sab"] = "done"
        if b.kind == "brazier":
            self._huddle_moves(b)

    def unsabotaged(self, b):
        """Mended (fang_repair): the gate shuts, whoever of the vampires' side or the wild stands in it is put out on
        the side away from the village; the brazier burns if tonight's wood was paid for it."""
        self.sab_ver += 1
        if b.kind == "gate":
            self.nav.set_barred(b.bid, True)
            self._shut_out(b)
        elif b.light is not None:
            b.light[3] = b.lit_if

    def _shut_out(self, b):
        nav, (vx, vy) = self.nav, (self.m["village"]["x"], self.m["village"]["y"])
        far = math.hypot(b.cx - vx, b.cy - vy)
        for u in self.units.values():
            if not u.alive or u.side == self.HUMANS_SIDE or not (b.x0 <= u.x <= b.x1 and b.y0 <= u.y <= b.y1):
                continue
            free = [(x, y) for k in nav.cells_near(u.x, u.y, 8) if not nav.gate[k] for x, y in (nav.center(k),)
                    if math.hypot(x - vx, y - vy) > far and not (b.x0 < x < b.x1 and b.y0 < y < b.y1)]
            if free:
                u.x, u.y = min(free, key=lambda p: (math.hypot(p[0] - u.x, p[1] - u.y), p))
                u.path, u.preq, u.dest, u.goal = [], None, None, None

    # ------------------------------------------------------------------------------------------- what a side knows
    def _seen_light(self, b, row):
        """RP-R4: a remembered light as a side shows it: live, unless what it remembers of a brazier's fall differs."""
        lt = list(b.light)
        lt[3] = 0 if row[12] else b.lit_if if b.broken else lt[3]
        return lt

    def _gates_known(self):
        """RP-R15: `nav.vgate` follows what the vampires' side remembers: every gate is shut but those it last saw
        broken. One nav bump, and only when a cell changed."""
        self._vgate_dirty = False
        nav = self.nav
        mask = bytearray(len(nav.vgate))
        for bid, (cells, gate) in nav.buildings.items():
            if gate and not (bid in self.vrows and self.vrows[bid][0][12]):
                for k in cells:
                    mask[k] = 1
        for bid, (row, _light) in self.vrows.items():
            if bid not in self.buildings and KINDS[row[1]] == "gate" and row[11] and not row[12]:
                for k in nav._cells_in_rect(*row[2:6]):  # gone since, as far as they know it stands
                    mask[k] = 1
        if mask != nav.vgate:
            nav.vgate = mask
            nav.nav_version += 1

    def _known_built(self):
        """The nav cells the vampires' side remembers a solid building on (RP-R17; a gate it saw broken is open)."""
        if self._vsolid[0] != self.vknown_ver:
            cells = set()
            for row, _light in self.vrows.values():
                kind = KINDS[row[1]]
                if row[11] and kind not in NAV_FREE and not (kind == "gate" and row[12]):
                    cells.update(self.nav._cells_in_rect(*row[2:6]))
            self._vsolid = (self.vknown_ver, cells)
        return self._vsolid[1]

    # ------------------------------------------------------------------------------------------- the huddle (R20)
    def _hearth(self):
        return self.m["village"]["x"], self.m["village"]["y"]

    def huddle_spot(self):
        """Where a bot village waits out the night: by its brazier, or while that is down by the hearth (Normal, Hard);
        Easy in the dark by the storehouse."""
        b = self.buildings.get(self.huddle_bid)
        return self._hearth() if b is not None and b.broken else self.huddle_at

    def _huddle_moves(self, b):
        """The brazier they huddle at fell: everybody waiting there goes round the hearth, until dawn."""
        if b.bid != self.huddle_bid or not self.night_jobs:
            return
        crew = [v for uid in self.night_jobs if (v := self.units.get(uid)) is not None and v.alive
                and v.job and v.job[0] == "hold"]
        crew.sort(key=lambda v: (v.kind == self.SOLDIER, v.uid))
        spots = [p for p in self._slots(*self._hearth(), 60, ring0=False) if self.spot_light(*p) >= LIT_SPOT]
        if not spots:
            return
        for i, v in enumerate(crew):
            v.job = ("hold", *spots[i % len(spots)])
            v.path, v.preq, v.dest = [], None, None

    # ------------------------------------------------------------------------------------------- the humans' news
    def sabotage_seen(self, row):
        """The humans first see a bar broken or a brazier down (from their memory, `mend_rebuild`): a notice to its
        players, and a line at dawn."""
        gate = KINDS[row[1]] == "gate"
        what = f"{self._sector_of(row)} gate" if gate else ""
        self.emit("sabseen", side=self.HUMANS_SIDE, c="bar" if gate else "brazier",
                  line=f"The {what}'s bar is broken." if gate else "A brazier is down.")
        if self.night():
            self.nsum["sab"].append(f"the {what}'s bar was broken" if gate else "a brazier was torn down")

    def _sector_of(self, row):
        vx, vy = self._hearth()
        return SECTORS[sector((row[2] + row[4]) / 2 - vx, (row[3] + row[5]) / 2 - vy)]

    # ------------------------------------------------------------------------------------------- bots (item 6, R19)
    def sab_tonight(self):
        """The coven's bots' count tonight: successes, tries (counted as the channel starts), braziers, and the
        buildings left alone after a hit."""
        return self.sab_nights.setdefault(self.day, {"done": 0, "tries": 0, "braziers": 0, "left": set()})

    def _sab_others(self, u, running):
        """[building kind] of the other bots of the coven on a sabotage: with their channel running, or at all."""
        out = []
        for o, v in self._visits():
            if o is u or v["kind"] != "sabotage" or v["stage"] == "out" or v["sab"] == "done":
                continue
            on = o.act is not None and o.act[0] == "sabotage"
            if (on or not running) and (row := self.vrows.get(v["bid"])) is not None:
                out.append((KINDS[row[0][1]], on))
        return out

    def sab_room(self, u, kind, running=False):
        """The coven's count leaves room for one more by bot u (`running`: at the start of its channel)."""
        limit, bars = sabotage_limit(self.bot_skill, self.day, max(1, self.vseats))
        st, others = self.sab_tonight(), self._sab_others(u, running)
        if st["done"] + len(others) >= limit or st["tries"] + sum(1 for _, on in others if not on) >= limit + 1:
            return False
        return kind == "gate" or not bars and \
            st["braziers"] + sum(1 for k, _ in others if k == "brazier") < BRAZIERS_NIGHT

    def sab_ok(self, u, humans, at, depth, bid):
        """Item 6's conditions that can change on the way: blood, no bow it remembers on the ground in reach of the spot, the threat
        (never the opener's share), the light, and the building as its side last saw it."""
        from .fang_visit import THREAT_VISIT_S, VISIT_SHARE, VISIT_SPEED, visit_row
        if self._sab_row(bid) is None or u.hp < SAB_BLOOD * u.max or self._ground_bows(u, *at):
            return False
        if self.bot_threat(None, *at, humans, bot=u) * THREAT_VISIT_S > VISIT_SHARE[self.bot_skill] * u.hp:
            return False
        return 2.0 * depth / VISIT_SPEED + SABOTAGE_S + 1.0 <= visit_row(self.bot_skill, self.day)["light"]

    # .......................................................................... item 6b: only what nobody watches
    def shot_heard(self, u, t, loose):
        """An archer looses at a unit of the vampires' side: from a tower, that tower is manned tonight, seen or not;
        from the ground, a bow stands there for a while. For sabotage only: takes and lunges don't read this."""
        if t.side != self.VAMPIRES_SIDE:
            return
        b = self.buildings.get(u.post) if u.post is not None else None
        if b is None:
            old = self.t - BOW_KNOWN_S * self._f()
            self.ground_shots = [e for e in self.ground_shots if e[0] >= old] + [(loose, u.x, u.y)]
        else:
            self.tower_shots.setdefault(b.bid, []).append(loose)
            del self.tower_shots[b.bid][1:-1]  # the first and the last one are enough
            self.tower_spots[b.bid] = (b.cx, b.cy)

    def known_towers(self):
        """[(bid, x, y)]: the finished towers the vampires' side remembers, and those whose arrows it met."""
        out = [(bid, (row[2] + row[4]) / 2, (row[3] + row[5]) / 2) for bid, (row, _) in self.vrows.items()
               if KINDS[row[1]] == "tower" and row[7] == 3]
        have = {e[0] for e in out}
        return out + [(bid, x, y) for bid, (x, y) in self.tower_spots.items()
                      if bid not in have and self.tower_shots[bid][0] <= self.t]

    def _towers_near(self, x, y, r):
        return [bid for bid, tx, ty in self.known_towers() if math.hypot(tx - x, ty - y) <= r]

    def light_clock(self, u):
        """Every tick of the night, bot u: which towers let it stand lit near them for SILENT_S on end. The towers are
        looked at twice an exposure, as it starts and at its 4th second (item 6b: nothing else a tick)."""
        if not u.lit:
            if u.uid in self.bot_lit_since:
                del self.bot_lit_since[u.uid]
            return
        e = self.bot_lit_since.get(u.uid)
        if e is None or e[0] != self.day:
            self.bot_lit_since[u.uid] = (self.day, self.t, self._towers_near(u.x, u.y, SILENT_M))
        elif e[2] is not None and self.t - e[1] >= SILENT_S * self._f() - 1e-9:
            now = self._towers_near(u.x, u.y, SILENT_M)
            self.tower_quiet.update((bid, self.day) for bid in e[2] if bid in now)
            self.bot_lit_since[u.uid] = (self.day, e[1], None)

    def tower_silent(self, bid):
        """Item 6b: tonight a bot stood lit before it for 4 s, and it never shot at the side tonight."""
        dusk = self.t - (self.night_t() or 0.0)
        return self.tower_quiet.get(bid) == self.day and \
            not any(dusk <= t <= self.t for t in self.tower_shots.get(bid, ()))

    def towers_ok(self, at):
        """Item 6b: every tower they know that reaches `at` is silent."""
        return all(self.tower_silent(bid) for bid in self._towers_near(*at, TOWER_R))

    def _ground_bows(self, u, x, y):
        """Bows on the ground it remembers within reach of x, y (its own sightings, and arrows at its side)."""
        from .fang_botnight import BOW_CODE
        since = self.t - BOW_KNOWN_S * self._f()
        return any(e.get("c") == BOW_CODE and not e.get("up") and e["t"] >= since and
                   math.hypot(e["x"] - x, e["y"] - y) <= BOW_R for e in self.knowledge(u.pid).seen.values()) or \
            any(since <= t <= self.t and math.hypot(sx - x, sy - y) <= BOW_R for t, sx, sy in self.ground_shots)

    def _sab_sides(self, row):
        """Where a vampire stands at the building, outside first."""
        x0, y0, x1, y1 = row[2:6]
        (vx, vy), cx, cy, m = self._hearth(), (x0 + x1) / 2, (y0 + y1) / 2, SAB_STAND_M
        return sorted([(x0 - m, cy), (x1 + m, cy), (cx, y0 - m), (cx, y1 + m)],
                      key=lambda p: -math.hypot(p[0] - vx, p[1] - vy))

    def _visit_sabotage(self, u, humans, v):
        """The gate or brazier bot u may sabotage now, the shallowest: {"bid", "at", "depth", "stand"} or None. Only
        after its own first contact, and only when its look found no take and no deep kill."""
        from .fang_visit import VISIT_SPEED, visit_row
        if not v["contact"] or u.hp < SAB_BLOOD * u.max:
            return None
        room = [k for k in SABOTAGE_KINDS if self.sab_room(u, k)]
        if not room:
            return None
        self._towers_gone()
        reach = (visit_row(self.bot_skill, self.day)["light"] - SABOTAGE_S - 1.0) * VISIT_SPEED / 2.0
        left, best = self.sab_tonight()["left"], None
        rows = [row for bid in self.vrows if bid not in left and (row := self._sab_row(bid)) is not None
                and KINDS[row[1]] in room]
        dark = self.vshadows.gates if self.lurk_row() else {}  # step 38: first the gate a town shadow lies near
        rows.sort(key=lambda r: (r[0] not in dark, math.hypot((r[2] + r[4]) / 2 - u.x, (r[3] + r[5]) / 2 - u.y), r[0]))
        for row in rows[:SAB_LOOK_N]:  # every side of it: the nearest dark may lie along the wall
            bid = row[0]
            for at in self._sab_sides(row):
                if not self._known_free(*at) or not self.towers_ok(at) or not self.sab_ok(u, humans, at, 0.0, bid):
                    continue
                ent = self._visit_entry(u, *at, reach, start=0.0)
                if ent is not None and (best is None or (bid not in dark, ent[0]) < (best["bid"] not in dark, best["depth"])):
                    best = {"bid": bid, "at": at, "depth": ent[0], "stand": ent[1]}
        return best

    def _towers_gone(self):
        """A tower known only by its arrows is forgotten once they see that it is gone."""
        for bid in [b for b in self.tower_spots if b not in self.buildings and b not in self.vrows]:
            x, y = self.tower_spots[bid]
            if any(u.alive and u.side == self.VAMPIRES_SIDE and
                   math.hypot(u.x - x, u.y - y) <= self.sight_range(self.VAMPIRES_SIDE) for u in self.units.values()):
                del self.tower_spots[bid]

    def _sabotage_tick_bot(self, u, v):
        """The visit's stage "sabotage", every tick: straight in, the channel, and out."""
        from .fang_visit import STAND_M, VISIT_SPEED
        f, bid, st = self._f(), v["bid"], self.sab_tonight()
        if v["sab"] == "done":
            return self._visit_out(u, v, "sabotage", clean=True)
        if u.hits_taken or v["sab"] == "run" and u.act is None:
            st["left"].add(bid)
            return self._visit_out(u, v, "hit")
        if self.t - v["t"] > ((v["depth"] + STAND_M) / VISIT_SPEED + SABOTAGE_S + SAB_WAIT_S) * f or \
                self._light_left(v) <= v["depth"] / VISIT_SPEED * f:
            return self._visit_out(u, v, "time")
        if v["sab"] == "run":
            self._halt(u)
            return None
        if self.thinks(u) and not self.sab_ok(u, self._seen_humans(self.bot_live(u)), v["at"], v["depth"], bid):
            return self._visit_out(u, v, "threat")
        if math.hypot(v["at"][0] - u.x, v["at"][1] - u.y) > 0.3:
            self._steer(u, *v["at"])
            return None
        self._halt(u)
        row = self._sab_row(bid)
        if row is None or not self.sab_room(u, KINDS[row[1]], running=True) or not self.start_sabotage(u, bid):
            return self._visit_out(u, v, "gone")
        v["sab"] = "run"
        st["tries"] += 1
        return None

    # ------------------------------------------------------------------------------------------- blood sums (item 5)
    def _fallen_pools(self):
        """The pools of the braziers the vampires' side knows fell tonight: one may burn again while a bot is inside."""
        if not self.brazier_fell:
            return ()
        return [tuple(light[:3]) for bid, (row, light) in self.vrows.items()
                if row[12] and light is not None and self.brazier_fell.get(bid) == self.day]

    def _sum_depth(self, x, y, depth):
        """The metres to the dark the blood sums take at x, y: as if tonight's fallen braziers still burned."""
        fell = self._fallen_pools()
        if not fell:
            return depth
        for d, c, s in self.dark_rays(x, y, reach=SUM_REACH_M, also=fell):
            if self._open_line(x, y, c, s, min(1.0, d), d):
                return max(depth, d)
        return max(depth, SUM_REACH_M)
