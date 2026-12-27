"""Of Fire and Fang, the forge and the weapon rack (docs/arcade/of-fire-and-fang.md "Numbers (VS)" items 7 and 8,
docs/tech VS-R14 to VS-R22; build plan step 18).

- A smith makes one weapon at a time at the anvil, by day, for 40% of what arming costs, until a few of the kind the
  village chose lie ready. "Work the forge" is a standing order like Repair and shares its code: with nothing to make,
  the smith does the job it had before (`Unit.mend_base`).
- The rack is the village's. `rack_put` and `rack_take` are its only writers. An arm order remembers whether it took a
  weapon or paid the price, and gives exactly that back (fang_village `_arm_take`, `_arm_back`).
- `smithies` is what the humans know of their forges. One that broke unseen stays in it, with its last begun weapon,
  until somebody sees the spot (VS-R16); the weapon itself is gone with the building.
- A player's order replaces a smith; a bot only fills an empty place, and only in a village without players.
- Humans only: `forge_view` is part of `village_view`. The vampires' side reads none of this."""
import math

from .fang_skills import BLACKSMITH, RANK_STEP
from .fang_village import FORGE_COST, FORGE_NEAR, FORGE_S, FORGING, HUNGRY_MULT, KINDS, WEAPONS, forge_stand, why_

FORGE = KINDS.index("forge")
ORDER = tuple(WEAPONS)  # the wire's weapon numbers: bow, sword, axe, pike
READY_PER = 12  # so many starting villagers a ready weapon, READY_MIN at least
READY_MIN = 2
LOOK_S = 1.0  # is there work for the smith: looked at this often a forge
AGAIN_S = 10.0  # x f: sent home for want of stock, room or a way there, it is not called again before this
ANVIL_M = math.hypot(0.45, 0.5)  # from who works to the middle of the anvil (art/fangBuildings.ts FORGE_STAND)
STAND_M = 0.2  # the smith stands this close to its spot
CHANGE_S = 0.2  # a change goes out for so long, beside once a second
BOT_S0 = 24  # bots: a forge pays in a village that started with this many
BOT_SPARE_WOOD = 20  # ... and only from wood beyond SPARE
BOT_PIKES = 2  # Hard: pikes kept ready once a beast struck a wall


class Smithy:
    """One finished forge, as the humans know it."""
    __slots__ = ("bid", "x", "y", "a", "pace", "smith", "by", "begun", "look", "hold")

    def __init__(self, b, centre):
        self.bid = b.bid
        self.place(b)
        near, faster = FORGE_NEAR
        self.pace = faster if math.hypot(b.cx - centre["x"], b.cy - centre["y"]) <= near + 1e-6 else 1.0
        self.smith = 0  # uid; also while it is home for the night or has nothing to do
        self.by = None  # the player who ordered it (None: a bot)
        self.begun = None  # [weapon, seconds of work in it], paid when begun
        self.look = self.hold = -1e9

    def place(self, b):
        """Where its worker stands: before the anvil, or at the side its front gave way to, turned to the anvil."""
        self.x, self.y, self.a = forge_stand(b.cx, b.cy, b.at)
        if b.at != b.f:
            x, y, a = forge_stand(b.cx, b.cy, b.f)
            a = math.radians(a)
            self.a = math.degrees(math.atan2(y + ANVIL_M * math.sin(a) - self.y, x + ANVIL_M * math.cos(a) - self.x)) % 360


class Forge:
    """Mixin for `fang.Game` (needs fang_village.Village, fang_repair.Repairs and fang_skills.Skills)."""

    def _forge_init(self):
        self.smithies = {}  # bid -> Smithy
        self.rack = dict.fromkeys(WEAPONS, 0)
        self.rack_on = False  # a forge was finished once: old weapons go to the rack from then on
        self.forge_make = ORDER[0]  # the village's one choice
        self.forge_changed = -1e9
        self._bot_smith_next = 0.0
        self.forges_told: dict = {}  # forge worked from its side -> does its owner know

    # ------------------------------------------------------------------------------------------- the rack
    def rack_put(self, w):
        self.rack[w] += 1
        self.forge_changed = self.t

    def rack_take(self, w):
        """One weapon w off the rack; False when none lies there."""
        if self.rack[w] <= 0:
            return False
        self.rack[w] -= 1
        self.forge_changed = self.t
        return True

    def forge_cap(self):
        """How many of the chosen kind the smiths keep ready: 2 / 2 / 4 at 1v1 / 3v3 / 6v6."""
        return max(READY_MIN, math.ceil(self.s0 / READY_PER))

    # ------------------------------------------------------------------------------------------- the building
    def forge_built(self, b):
        self.smithies[b.bid] = Smithy(b, self.m["village"])
        self.rack_on = True
        self.forge_changed = self.t

    def forge_moved(self, b):
        """b is worked from another side now (`at`): whoever works there walks over and goes on. Its owner is told."""
        s, b.door = self.smithies.get(b.bid), self._door(b, side=b.at)
        if s is not None:
            s.place(b)
        self.forges_told.setdefault(b.bid, False)
        self.forges_tell()

    def forges_tell(self):
        """The owner of a forge worked from its side hears of it once: at once, or when they are back (once a second)."""
        for bid in [k for k, told in self.forges_told.items() if not told]:
            b = self.buildings.get(bid) or self.lost_known(bid)
            if b is None:
                del self.forges_told[bid]  # gone, and known to be
            elif b.owner not in self.bots and self._present(b.owner):
                self.forges_told[bid] = True
                self.emit("word", side=self.HUMANS_SIDE, to=b.owner, line="The wall stands before your forge: work goes on at its side.")

    def forge_check(self):
        """The humans' memory or the buildings changed: a forge that is gone, and known to be, is forgotten. Its smith
        goes back to the job before."""
        for bid in [k for k in self.smithies if k not in self.hrows and k not in self.buildings]:
            v = self._smith_known(self.smithies[bid])
            if v is not None:
                self._mend_off(v)
            del self.smithies[bid]
            self.forge_changed = self.t

    def forge_known(self, bid):
        """A finished forge, as the humans remember it."""
        snap = self.hrows.get(bid)
        return bid in self.smithies and snap is not None and snap[0][1] == FORGE and snap[0][7] == 3

    # ------------------------------------------------------------------------------------------- the order (VS-R17)
    def _smith(self, s):
        """The living smith of forge s, else None."""
        v = self.units.get(s.smith)
        return v if v is not None and v.alive and v.forge == s.bid else None

    def _smith_known(self, s):
        """Who works forge s as far as the village knows: the living one, or one who fell unseen until they learn of it."""
        f = self.fell.get(s.smith)
        return f if f is not None and not f.told and f.forge == s.bid else self._smith(s)

    def _unsmith(self, v):
        """v's forge order is over (its job is untouched)."""
        s = self.smithies.get(v.forge)
        v.forge = None
        if s is not None and s.smith == v.uid:
            s.smith, s.by = 0, None
            self.forge_changed = self.t

    def _forge_target(self, tgt):
        """The act's target: ("forge", bid), a Why for anything but a finished forge they know, None when malformed."""
        bid = tgt.get("id") if isinstance(tgt, dict) else None
        if type(bid) is not int:
            return None
        return ("forge", bid) if self.forge_known(bid) else why_("no_forge")

    def order_forge(self, pid, vs, bid):
        """The nearest of these workers works forge `bid` until told otherwise (`pid` None: a bot's order); the smith it
        had goes back to its old job."""
        s = self.smithies[bid]
        v = min(vs, key=lambda v: (math.hypot(v.x - s.x, v.y - s.y), v.uid))
        old = self._smith_known(s)
        if old is v:
            self.give_by_hand(pid, v)
            s.by = pid
            return
        self._mend_off(v)
        self._standing_order(pid, v)
        if v.job is None:
            self._mend_home(v)
        if old is not None:
            self._mend_off(old)
        v.forge, s.smith, s.by, s.look, s.hold = bid, v.uid, pid, -1e9, -1e9
        self.forge_changed = self.t
        if old is not None and pid is not None and pid not in self.bots:
            self.emit("smith", side=self.HUMANS_SIDE, to=pid, n=self.name_of(v.uid), o=self.name_of(old.uid))

    def forge_act(self, pid, msg):
        """{t:"forge", w}: what the village's forges make from the next weapon on. One choice for all, any player's."""
        w = msg.get("w")
        if type(w) is not str or w not in WEAPONS:
            return None
        if not self.rack_on:
            return why_("no_forge")
        self._choose(w)
        return None

    def _choose(self, w):
        if w != self.forge_make:
            self.forge_make = w
            self.forge_changed = self.t
            for s in self.smithies.values():
                s.look = s.hold = -1e9  # there may be work again

    # ------------------------------------------------------------------------------------------- the work (VS-R18)
    def _forge_can(self, s):
        """May a weapon be begun at s: fewer than the cap of that kind ready or on an anvil, and its whole price there
        beyond tonight's lamp wood."""
        return self._forge_room() and all(self._mend_stock(k) >= n for k, n in FORGE_COST[self.forge_make].items())

    def _forge_room(self):
        w = self.forge_make
        return self.rack[w] + sum(1 for o in self.smithies.values() if o.begun is not None and o.begun[0] == w) < \
            self.forge_cap()

    def _forge_say(self, s):
        """The smith has room to forge and may not: why, to the player who ordered it, once a day for each good that is
        short and for the wood kept for tonight's lights. A full rack needs no line."""
        if s.by is None or not self._forge_room():
            return
        cost = FORGE_COST[self.forge_make]
        short = next((k for k, n in cost.items() if self.res[k] < n), None)
        if short is not None:
            self._mend_say(s.by, why_("forge_short", what=short), "forge_short_" + short)
        elif self._mend_stock("wood") < cost.get("wood", 0):
            self._mend_say(s.by, why_("forge_lamps"))

    def _forge_tick(self):
        """Once a tick, before the villagers: each forge looks once a second whether its smith has work."""
        for s in list(self.smithies.values()):
            if self.t < s.look:
                continue
            s.look = self.t + LOOK_S
            v = self._smith(s)
            if v is None:
                continue
            if s.by is None and not self.bot_village():
                self._mend_off(v)  # a player is here: the bots' smith goes back to work, as their repairers do
                continue
            if v.job and v.job[0] == "forge" or self.t < s.hold or self.night() or v.uid in self.dusk_jobs or \
                    v.uid in self.night_jobs or not self._mend_free(v):
                continue
            if s.begun is not None or self._forge_can(s):
                self._mend_send(v, s.bid, "forge")
            else:
                self._forge_say(s)

    def _forge_home(self, u, s):
        s.hold = self.t + AGAIN_S * self._f()
        self._mend_home(u)

    def _forge_step(self, u, dt, f):
        """job ("forge", bid): walk to the smith's one spot, and work there."""
        bid = u.job[1]
        s = self.smithies.get(bid)
        if s is None or s.smith != u.uid or self.night():
            self._mend_home(u)
            return
        d = math.hypot(s.x - u.x, s.y - u.y)
        if d > STAND_M:
            if d <= 1.0 and self._line_clear(u.x, u.y, s.x, s.y):  # paths end 0.4 m short
                k = min(1.0, 4.0 * d) / d
                u.path, u.preq, u.dest = [], None, None
                u.mx, u.my, u.state = (s.x - u.x) * k, (s.y - u.y) * k, 1
                return
            self._goto(u, s.x, s.y)
            if u.job[0] != "forge":  # no way there: back later
                u.job = ("forge", bid)
                self._forge_home(u, s)
            return
        self._halt(u)
        if bid not in self.buildings:
            return  # gone: they see it now, and the memory follows at the next look
        if s.begun is None:
            if not self._forge_can(s):
                self._forge_say(s)
                self._forge_home(u, s)
                return
            self._pay(FORGE_COST[self.forge_make])
            s.begun = [self.forge_make, 0.0]
            self.forge_changed = self.t
        u.state, u.a = FORGING, s.a
        # the work, not the clock, is what a weapon takes and teaches: near the centre too it is FORGE_S
        w = min(dt / f * s.pace * (HUNGRY_MULT if u.hungry else 1.0) * (1.0 + u.sk[BLACKSMITH]), FORGE_S - s.begun[1])
        self.worked(u, w, BLACKSMITH)
        s.begun[1] += w
        if s.begun[1] >= FORGE_S - 1e-6:
            self.rack_put(s.begun[0])
            s.begun = None

    # ------------------------------------------------------------------------------------------- bots (item 8)
    def bot_smith(self):
        """In a hero bot's think slot, at most once a second, in a village only bots run (Normal, Hard): a forge without
        anybody at it, as far as the village knows, gets the best free worker. They make bows; Hard also keeps pikes once a beast struck a wall."""
        if not self.smithies or self.t < self._bot_smith_next:
            return
        self._bot_smith_next = self.t + LOOK_S
        if self.bot_skill == "easy" or self.night() or not self.bot_village():
            return
        pikes = self.bot_skill == "hard" and self.beast_alarm and self.rack["pike"] < BOT_PIKES and \
            self.rack["bow"] >= self.forge_cap()
        self._choose("pike" if pikes else "bow")
        for s in self.smithies.values():
            if self.forge_known(s.bid) and self._smith_known(s) is None:
                free = [v for v in self.units.values() if v.kind == self.VILLAGER and self.bot_may(v) and not v.mend
                        and v.job and v.job[0] != "hold"]
                if free:
                    self.order_forge(None, [min(free, key=lambda v: self._smith_rank(v, s))], s.bid)

    def _smith_rank(self, v, s):
        """The best Blacksmith in steps, then who is missed least at its job (as for a builder), then the nearest."""
        return (-int(v.sk[BLACKSMITH] / RANK_STEP + 1e-9), self._builder_rank(v)[1],
                math.hypot(v.x - s.x, v.y - s.y), v.uid)

    # ------------------------------------------------------------------------------------------- what the humans get
    def forge_view(self):
        """`fo` (VS-R7), once a second and on a change, once a forge was ever finished: [choice, bow, sword, axe, pike,
        ready at most, weapon on the anvil or -1, its percent in tens, smith uid or 0]. With several forges the last
        three are of the first one that has a smith."""
        if not self.rack_on or not (self.t - self.forge_changed <= CHANGE_S or 14 <= self.tick_no % 20 < 16):
            return {}
        s = min(self.smithies.values(), key=lambda s: (self._smith_known(s) is None, s.begun is None, s.bid), default=None)
        v = self._smith_known(s) if s is not None else None
        kind, pct = (ORDER.index(s.begun[0]), int(10 * s.begun[1] / FORGE_S + 1e-9) * 10) if s and s.begun else (-1, 0)
        return {"fo": [ORDER.index(self.forge_make), *(self.rack[w] for w in ORDER), self.forge_cap(), kind, pct,
                       v.uid if v is not None and not v.hidden else 0]}
