"""Of Fire and Fang step 9: full bots on both sides, the match log behind the results story, and burning a nest.

Bots (cto I3, K1; owner rules "bots perceive fairly", "fog shows last-seen"):
- every bot thinks once in SLOTS ticks on its own slot (`tick % 5 == slot`, slots dealt in seat order), so 12 bots
  spread over 5 ticks; between thinks they only steer along the path they already have
- a bot works from its own K1 store (`knowledge(pid)`: `live` = what its eyes and its creatures' eyes see, entries
  = last seen) and its side's building memory (`vknown`), never the side's whole sight or the true positions
- human hero bots by day: their difficulty's share of the town plan (fang_botplan; one site at a time,
  only from spare stock so the economy is never starved), worked by a
  follower they recruit, and nest raids (fang_botplan); by night they stand in the village light (step 6)
- human hero bots react to a missing notice only once it reached them (`k.news`): they ring a bell they know, else
  (by day) search the place the notice names; no dogs (after v1)
- vampire bots (step 6 base): feed on what they see or remember, hide kills, go home and sleep; at night they enchant
  a wild creature they see (step 8 ritual) when they have room, blood and a dark way; by day their bears and boars
  batter the nearest wall or gate the coven knows, their wolves hunt (step 8)

Match log (results screen story): `log_event` keeps the few facts the end screen tells (who was caught outside, what
broke, how a nest was found / burned); `story()` turns them into at most STORY_MAX lines.

Burning a nest (N9, game-designer round 1): a human hero within BURN_R of a nest spot pays BURN_W wood and channels
BURN_S (x the speed factor, standing still; moving or being hit breaks it, no refund). Then that spot's roofed shade
is gone until dusk: a vampire sleeping there is in the sun (the one sun test, `sunlit`), wakes and must flee."""
import math

from . import fang_maps
from .fang_skills import WEAPON_SKILL
from .fang_targets import BOW, SWORD
from .fang_village import BOT_SETTLER_S, BOT_SETTLERS, KINDS, WEAPONS, upkeep_need


def WEAPONS_COST(w):  # noqa: N802
    return WEAPONS[w]["cost"]

from .fang_shade import COVER_R, DOOR_LIP

SLOTS = 5  # cto I3: a bot thinks on tick % 5 == its slot
SPARE = {"wood": 25, "stone": 5}  # the stock a bot keeps back after paying (torch wood at dusk, repairs)
BUILD_STOP_S = 60.0  # no new site this close to dusk (x f): the Hard recall is 30 s before it
SEARCH_R = 6.0  # a search ends this close to the place the notice names
SEARCH_S = fang_maps.RADII["search_s"]  # step 5; or after this long (x f)
ENCHANT_LOOK = 30.0  # a vampire bot walks to a wild creature it sees this close
ENCHANT_BLOOD = 0.7  # ... with at least this share of its blood
FIGHTS_BACK = ("bear", "boar")  # step 5: a failed ritual on these is a fight (N7) ...
FIGHT_BACK_BLOOD = 0.65  # ... so a bot tries one only with this share of its blood left after the cost (step 11
# R2b: was 0.75, where an L3 needed 104 of 105 and no bot ever tried; worst night 25 + 30 anger + 12 drain ends >= 25%)
BEAST_RITUAL_BY_S = 120.0  # x f after nightfall: no bear / boar ritual later (R2: >= 120 s of night left to feed)
BATTER_LOOK = 80.0  # a bot's bear / boar goes for a known wall or gate this close
BURN_W = 20  # N9: wood
BURN_S = 20.0  # N9: seconds at the entrance (x f)
BURN_R = 4.0  # metres from the nest spot (the entrance and its lip)
STORY_MAX = 6
ARM_DUSK_S = 60.0  # N17 Normal: no arming this close to dusk (x f)
ARM_PIKES = 2  # N17 Hard: pikes made after the first creature blow on a wall / a bell for a bear or boar


class BotBrains:
    """Mixin on fang.Game (step 9)."""

    def _bots_init(self):
        self.slots: dict = {}
        self.story_log: list = []  # (t, kind, text)
        self._found: set = set()  # (vampire uid, day) raids already told
        self.burnt: dict = {}  # nest spot (x, y) -> burnt until (dusk)
        self.fire_no: dict = {}  # nest spot -> which fire burnt it last (the time it was to be done)
        self.bot_handled: dict = {}  # hero bot pid -> missing uids it already acted on
        self.bot_search: dict = {}  # hero bot pid -> (uid, x, y, give up at)

    # ------------------------------------------------------------------------------------------- I3 stagger
    def bot_slot(self, u) -> int:
        if u.pid not in self.slots:
            self.slots = {pid: i % SLOTS for i, pid in enumerate(sorted(p for p in self.by_pid if p in self.bots))}
        return self.slots.get(u.pid, 0)

    def thinks(self, u) -> bool:
        return self.tick_no % SLOTS == self.bot_slot(u)

    # ------------------------------------------------------------------------------------------- K1 for bots
    def bot_live(self, u) -> set:
        """What this bot's player sees now (its own K1 store's live set: its eyes and its creatures')."""
        return self.knowledge(u.pid).live if u.pid is not None else set()

    # ------------------------------------------------------------------------------------------- vampire bots
    def bot_enchant(self, u, live, blood) -> bool:
        """Night: walk to a wild creature it sees and enchant it (room under the cap, blood, a dark way). True while
        it is busy with that."""
        if not self.night() or self.t < u.ritual_cd or blood < ENCHANT_BLOOD or self.easy_first_night():
            return False
        if len(self.my_creatures(u.pid)) >= self.creature_cap(u):
            return False
        from .fang_creatures import RITUAL_R, SPECIES
        nt = self.night_t()
        late = nt is not None and nt > self.beast_by_s() * fang_maps.time_factor(self.speed)
        # R2b batterer first (Normal / Hard): with no bear / boar of its own, one it sees (and may try) beats any wolf;
        # a wolf only once it holds a batterer or sees none it may try. Fair: only what its side sees (`live`)
        # (VB4: where the pair's rules hold, until it holds two)
        first = self.bot_skill in ("normal", "hard") and self.missing_batterers(u) > 0
        # siege pacing S1 (game-designer review): while a batterer is still possible tonight (before the cutoff, none
        # held, a free slot) a wolf takes only the second slot; after the cutoff or with a batterer, any slot
        wolf_wait = (first and not late or not self.wolf_room(u)) if self.pairs() else first and not late and not self.my_creatures(u.pid)
        best = None
        for uid in live:
            c = self.units.get(uid)
            if c is None or not c.alive or c.kind != self.CREATURE or c.side != self.WILD_SIDE or c.held > self.t:
                continue
            sp = SPECIES.get(c.sub)
            if sp is None or sp["tier"] > u.level or u.hp - sp["cost"] < ENCHANT_BLOOD * u.max * 0.5:
                continue
            if c.sub not in FIGHTS_BACK and wolf_wait:
                continue
            if c.sub in FIGHTS_BACK and first and self.pairs() and self.pair_hurt == self.day and c.sub in self.held_kinds(u):
                continue  # VB4 item 13: in place of a hurt one, of its kind
            if c.sub in FIGHTS_BACK and (u.hp - sp["cost"] < FIGHT_BACK_BLOOD * u.max or late):
                continue  # step 5: a failed bear / boar ritual is a fight it can't strike back in: only with blood to spare
            if not (first and c.sub in FIGHTS_BACK and self.pairs()) and self.visit_first(u, u.hp - sp["cost"]):
                continue  # VB1 item 9: the visit comes first, the ritual's blood would keep it out tonight (VB4 item 8: not before a bear or boar)
            d = math.hypot(c.x - u.x, c.y - u.y)
            rank = (not (first and c.sub in FIGHTS_BACK), d)
            if d <= ENCHANT_LOOK and (best is None or rank < best[0]) and self._dark_way(u.x, u.y, c.x, c.y):
                best = (rank, c)
        if best is None:
            return False
        (_, d), c = best
        if d <= RITUAL_R - 0.3:
            self._halt(u)
            return self.start_ritual(u, c.uid)
        self._goto(u, c.x, c.y, layer="o", repath=2.0)
        return True

    def bot_creature(self, c, owner):
        """Day, a bot's bear or boar on its owner's think tick: batter the nearest wall or gate the coven knows (Normal /
        Hard: only with 2 batterers, else it rests in shade by its vampire's nest; siege pacing fix 1)."""
        if c.target is not None:
            return
        if not self.thinks(owner):
            if c.path and c.dest is not None:
                self._goto(c, *c.dest, layer="o", repath=math.inf)  # steer along the path it has
            return
        if self.rest_lone_batterer(c, owner):
            return
        best = None
        for bid in self.vknown:
            b = self.buildings.get(bid)
            if b is None or not self.batters(c, b) or bid in self.vrows and self.vrows[bid][0][12]:
                continue
            d = math.hypot(b.cx - c.x, b.cy - c.y)
            if d <= BATTER_LOOK and (best is None or d < best[0]):
                best = (d, b)
        if best is None:
            self._halt(c)
        elif not self.engage(c, None, best[1].bid):  # out of reach: walk up to it first
            b = best[1]
            x = min(max(c.x, b.x0), b.x1)
            y = min(max(c.y, b.y0), b.y1)
            self._goto(c, x, y, layer="o", repath=2.0)

    # ------------------------------------------------------------------------------------------- human bots
    def hero_bot_day(self, u) -> bool:
        """A hero bot's day on a think tick: a missing notice it knows first, then a raid (fang_botplan), then the
        village plan. True if busy. Late in the day, or with nothing it can build now, it lets its followers go back
        to their jobs, so they gather meanwhile and the village's dusk recall (step 6 huddle) finds everyone at work."""
        self.bot_arm(u)
        if self.hands_on():
            self.hands_free(u)
            return self.bot_missing(u) or self.bot_raid(u) or self.hands_build(u)
        late = self.phase != "day" or self.left <= BUILD_STOP_S * self._f()
        if any(v.leader == u.uid for v in self.units.values()) and u.pid not in self.bot_raids and \
                not any(b.owner == u.pid and not b.done for b in self.buildings.values()) and \
                (late or not self._plan_ready(u)):
            self.hold(u)
        return self.bot_missing(u) or self.bot_raid(u) or \
            (not late and not self.bot_mends_first() and self.bot_build(u))

    # ------------------------------------------------------------------------------------------- N17 arming (WB1)
    def bot_arm(self, u):
        """N17 human bots, in the hero bot's think slot (at most one village decision a second): Easy never arms.
        Normal keeps every done tower manned: a free bow walks up, else a sword re-arms to a bow (refunded), else a
        worker arms a bow, if the stock keeps SPARE and dusk is over ARM_DUSK_S away. Hard also makes ARM_PIKES pikes
        once a creature struck a wall or a bell rang for a bear / boar (`beast_alarm`, set by the event). Beside people
        (ST item 10f) a bot makes no soldiers of its own, but a bowman for an empty tower: `_bot_man_known`."""
        if self.bot_skill == "easy" or self.phase != "day" or self.t < self._arm_next:
            return
        self._arm_next = self.t + 1.0
        if not self.bot_village():
            self._bot_man_known()
            return
        if self.bot_skill == "hard" and self.beast_alarm and not self.arm_plans.get("pikes"):
            self.arm_plans["pikes"] = True
            for v in self._arm_workers(u.x, u.y)[:ARM_PIKES]:
                if self._arm_ok("pike") and self.arm_unit(v, "pike", None):
                    self.closers.add(v.uid)
        self._bot_man_towers()

    def _bot_man_known(self):
        """Beside people, by what the village knows (ST-R9): the first finished tower without a bowman gets a free bow, also
        one a target made. Else, while no target for bows is set, a sword (unless a target holds those) or a worker the
        targets' own pick would spare (`_keeps`) arms for it, one worker a tower and day."""
        gone = {f.uid for f in self.away}
        for bid in sorted(r[0] for r, _ in self.hrows.values() if KINDS[r[1]] == "tower" and r[7] == 3):
            b = self.buildings.get(bid) or self.lost_known(bid)
            if b is not None and b.post is None and not self._crew_coming(self.tower_crew.get(bid), gone):
                break
        else:
            return
        dx, dy = b.door
        crew = set(self.tower_crew.values())
        near = lambda v: (math.hypot(v.x - dx, v.y - dy), v.uid)  # noqa: E731
        mine = sorted((v for v in self._townspeople() if v.kind == self.SOLDIER and self.bot_may(v) and v.post is None
                       and v.uid not in crew), key=near)
        v = next((v for v in mine if (v.w or "bow") == "bow"), None)
        if v is not None:  # (one who fell unseen: they think he is on his way)
            self.tower_crew[bid] = v.uid
            if v.uid not in gone:
                v.job, v.path, v.preq, v.dest = ("hold", dx, dy), [], None, None
            return
        if BOW in self.targets or self.left <= ARM_DUSK_S * self._f() or not self._arm_ok("bow"):
            return
        p = self._town_count()
        if not p.house:
            return
        v = None
        if SWORD not in self.targets:
            v = next((v for v in mine if v.w == "sword" and v.uid not in self.guards and v.uid not in gone), None)
        if v is None:
            if self.tower_armed.get(bid) == self.day:
                return  # one new soldier a tower and day, whatever became of him
            p.may = [w for w in p.may if w.aim is None]  # never one a person's target holds
            v, _ = self._pick(p, BOW, WEAPON_SKILL["bow"], dx, dy)
            if v is not None:
                self.tower_armed[bid] = self.day
        if v is not None:
            self._start_arm(v, "bow", None, self._arm_take("bow"), then=("hold", dx, dy))
            self.tower_crew[bid] = v.uid

    def _crew_coming(self, uid, gone):
        """Is the bowman sent to a tower still on his way, as far as they know?"""
        v = self.units.get(uid) if uid is not None else None
        return uid in gone or v is not None and v.alive and v.post is None and bool(
            v.w == "bow" and v.job and v.job[0] == "hold" or self._arming.get(uid, ("",))[0] == "bow")

    def _bot_man_towers(self):
        free_tower = None
        for b in self.buildings.values():
            if b.kind == "tower" and b.done and b.post is None:
                c = self.tower_crew.get(b.bid)
                v = self.units.get(c) if c is not None else None
                if v is not None and v.alive and v.post is None and \
                        ((v.w == "bow" and v.job and v.job[0] == "hold") or self._arming.get(v.uid, ("",))[0] == "bow"):
                    continue  # on its way up
                free_tower = b
                break
        if free_tower is None:
            return
        b = free_tower
        dx, dy = b.door
        mine = [v for v in self.units.values() if self.bot_may(v) and v.post is None
                and v.uid not in self.tower_crew.values()]
        near = lambda v: (math.hypot(v.x - dx, v.y - dy), v.uid)  # noqa: E731
        bows = [v for v in mine if v.kind == self.SOLDIER and (v.w or "bow") == "bow"]
        if bows:
            v = min(bows, key=near)
            v.job, v.path, v.preq, v.dest = ("hold", dx, dy), [], None, None
            self.tower_crew[b.bid] = v.uid
            return
        if self.left <= ARM_DUSK_S * self._f() or not self._arm_ok("bow"):
            return
        swords = [v for v in mine if v.kind == self.SOLDIER and v.w == "sword" and v.uid not in self.guards]
        pick = min(swords, key=near) if swords else next(iter(self._arm_workers(dx, dy)), None)
        if pick is not None and self.arm_unit(pick, "bow", None, then=("hold", dx, dy)):
            self.tower_crew[b.bid] = pick.uid

    def _arm_workers(self, x, y):
        """Workers at a job a bot may take off it (`bot_may`), nearest to (x, y) first. Beside a person one over an
        animal he killed comes last: its meat would be lost."""
        alone = self.bot_village()
        ws = [v for v in self.units.values() if v.kind == self.VILLAGER and self.bot_may(v) and v.job and v.job[0] != "hold"]
        return sorted(ws, key=lambda v: (not alone and self.butchers(v), math.hypot(v.x - x, v.y - y), v.uid))

    def raid_axes(self, u, free):
        """N17 Hard: before a raid, 2 axes made from workers (the posted bows stay home); once a day. True while the
        raid waits for them. Beside people none are made (ST item 10f): it goes with the soldiers there are, or not."""
        if not self.bot_village():
            return False
        from .fang_botplan import RAID_SOLDIERS
        if sum(1 for v in free if v.w == "axe") >= RAID_SOLDIERS:
            return False
        if any(w == "axe" and pid is None for w, pid, *_ in self._arming.values()):
            return True
        if self.arm_plans.get(("axes", u.pid)) == self.day:
            return False
        self.arm_plans[("axes", u.pid)] = self.day
        need = RAID_SOLDIERS - sum(1 for v in free if v.w == "axe")
        made = 0
        for v in self._arm_workers(u.x, u.y)[:need]:
            if self._arm_ok("axe") and self.arm_unit(v, "axe", None):
                made += 1
        return made > 0

    def bot_settle(self):
        """SD-R6: a village only bots run buys back what it lost, in a hero bot's think slot, at most one a second and
        BOT_SETTLERS a vampire seat a match, never past its starting size, and only while the stock still covers the
        next dawn's upkeep after paying (`_spare_ok` guards wood and stone only). Who fell unseen counts until the
        village knows, as for people (UD-R5)."""
        if self.t < self._settler_next or self.bot_settlers >= BOT_SETTLERS[self.bot_skill] * self.vseats:
            return
        self._settler_next = self.t + BOT_SETTLER_S
        if not self.bot_village():
            return
        strength = self.townsfolk_known() + self.settlers
        if strength >= self.s0:
            return
        people = sum(1 for v in self.units.values() if v.alive and v.side == self.HUMANS_SIDE) + len(self.away)
        if self.buy_settler(strength, keep=upkeep_need(people)) is None:
            self.bot_settlers += 1

    def _plan_ready(self, u):
        it = self.plan_next(u)
        return it is not None and self.bot_pays(it)

    def _arm_ok(self, w):
        """One lies on the rack, or the stock can spare the price."""
        return self.rack[w] > 0 or self._spare_ok(WEAPONS_COST(w))

    def _spare_ok(self, cost):
        """Can the stock spare a weapon's price? Beside a person a bot leaves as much as for a building."""
        keep = SPARE if self.bot_village() else self.bot_keep()
        return all(self.res[k] - n >= keep.get(k, 0) for k, n in cost.items())

    def bot_missing(self, u) -> bool:
        """React to missing notices this player knows (K1 news only): by night ring a known bell in reach, by day search
        (a bell by day is for danger alone)."""
        k = self.knowledge(u.pid)
        done = self.bot_handled.setdefault(u.pid, set())
        s = self.bot_search.get(u.pid)
        if s is not None:
            uid, x, y, until = s
            if math.hypot(x - u.x, y - u.y) <= SEARCH_R or self.t >= until or self.night():
                self.bot_search.pop(u.pid, None)
                self._halt(u)
                return False
            self._goto(u, x, y, repath=2.0)
            return True
        fresh = [uid for kind, uid in k.news if kind == "missing" and uid not in done]
        if not fresh:
            return False
        uid = min(fresh)
        done.add(uid)
        bell = min((b for b in self.buildings.values() if b.kind == "bell" and b.done),  # the village's own
                   key=lambda b: math.hypot(b.cx - u.x, b.cy - u.y), default=None)
        from .fang_village import BELL_EAR
        if bell is not None and self.night() and math.hypot(bell.cx - u.x, bell.cy - u.y) <= BELL_EAR:
            self.ring(bell, force=True)
            self.log_event("bell", f"{self.names.get(u.pid, 'A hero')} rang the bell for {self.name_of(uid)}")
            return False
        at = self.vseen_at.get(uid)  # the place the notice names (where the village last saw them)
        if at is not None and not self.night():
            self.bot_search[u.pid] = (uid, at[0], at[1], self.t + SEARCH_S * self._f())
            self._goto(u, at[0], at[1], repath=2.0)
            return True
        return False

    def bot_build(self, u) -> bool:
        """Its share of the town plan (fang_botplan), one own site at a time, paid only from spare stock, built by a
        worker follower it takes. A site whose builder died or got another job gets a new one. Beside a person: fang_walls."""
        if self.hands_on():
            self._hands_see(u)
            return self.hands_build(u)
        site = next((b for b in self.buildings.values() if b.owner == u.pid and not b.done), None)
        if site is not None:
            job = ("build", site.bid)
            if any(v.alive and (v.job == job or job in v.errands) or self.night_jobs.get(uid) == job
                   for uid, v in self.units.items()):
                return False  # it is being built
            x, y = site.cx, site.cy
        else:
            it = self.plan_next(u)
            if it is None or not self.bot_pays(it):
                return False  # never starve the economy: wait for spare stock
            x, y = self.plan_pos(it)
        from .fang_village import COMMAND_R
        if math.hypot(x - u.x, y - u.y) > COMMAND_R - 4:
            self._goto(u, x, y, repath=2.0)
            return True
        if self._no_worker(u) is not None:
            free = [v for v in self._crew(u) if v.kind == self.VILLAGER and self.bot_may(v)]  # a worker, not a soldier
            if not free:
                return False
            self.follow_act(u, {"v": [min(free, key=self._builder_rank).uid]})  # FC8: the players' act and checks
            if self._no_worker(u) is not None:
                return False
        if site is not None:
            self._assign(u, job, x, y)
        else:
            self.plan_do(u, it)
        return False

    def _builder_rank(self, v):
        """Which worker a hero bot takes to build: the best Carpenter (so the same one builds each time), then by what
        it does now: never the wood gatherers first (the plan runs on wood), then the
        water carrier; a hunter or berry picker first (food has the herds and the bushes' slack). The quarry worker
        goes after the water carrier (audit item 10: a lone stone worker isn't pulled off on day 1)."""
        job = v.job or ("hold",)
        kind = self.nodes[job[1]]["kind"] if job[0] == "gather" and 0 <= job[1] < len(self.nodes) else job[0]
        return -self.carpenter_steps(v), {"hunt": 0, "hold": 0, "berries": 1, "water": 3, "stone": 3.5, "wood": 4}.get(kind, 2)

    def _plan_spot(self, kind, r, i):
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        for k in range(16):
            a = math.radians(45.0 * i + 22.5 * k)
            x, y = vx + r * math.cos(a), vy + r * math.sin(a)
            f = 0 if abs(math.sin(a)) > abs(math.cos(a)) else 1
            if self.can_place(kind, x, y, along_x=f % 2 == 0) is None:
                return x, y, f
        return None

    # ------------------------------------------------------------------------------------------- burning a nest (N9)
    def nest_spot_near(self, x, y, r=BURN_R):
        best = None
        for a in self.m.get("nest_areas", ()):
            for s in a["spots"]:
                for px, py in ((s["x"], s["y"]), (s["x"], s["y"] - DOOR_LIP)):  # the spot or its doorway's lip
                    d = math.hypot(px - x, py - y)
                    if d <= r and (best is None or d < best[0]):
                        best = (d, (float(s["x"]), float(s["y"])))
        return best[1] if best else None

    def start_burn(self, u) -> bool:
        """N9 burn: a human hero by day, within BURN_R of a nest spot not burnt yet, BURN_W wood; no-op otherwise."""
        if u.kind != self.HERO or u.act is not None or self.night():
            return False
        spot = self.nest_spot_near(u.x, u.y)
        if spot is None or self.burnt.get(spot, -1) > self.t or self.res["wood"] < BURN_W:
            return False
        self.res["wood"] -= BURN_W
        u.act = ("burn", spot, self.t + BURN_S * self._f())
        u.mx = u.my = 0.0
        return True

    def burn_tick(self, u):
        _, spot, end = u.act
        u.mx = u.my = 0.0
        if self.t < end:
            return
        u.act = None
        until = self.t + max(0.0, self.left) if self.phase == "day" else self.t
        if self.burnt.get(spot, -1) <= self.t:  # (a second hero's fire at a nest already burnt is the same fire)
            self.fire_no[spot] = end
        self.burnt[spot] = until
        if u.pid in self.bots:
            self.bot_fires.add((spot, self.fire_no[spot]))
        self.emit("nestburn", side=self.HUMANS_SIDE)  # the humans' own news (K2: no place in it)
        who = self.names.get(u.pid, "A hero")
        for v in self.units.values():
            if v.alive and v.kind == self.VAMPIRE and self.in_burnt(v):
                v.state = 0  # woken: its nest is burning
                v.raided = self.day
                self.learn_fires(v, v.x, v.y)
                if v.pid is not None:
                    self.emit("raid", side=self.VAMPIRES_SIDE, to=v.pid, burn=1)
        self.log_event("nest", f"{who} burned a nest {self.place_name(*spot)}")

    def in_burnt(self, u) -> bool:
        """Where a burnt nest's shade was (`burnt_at`)."""
        return bool(self.burnt) and self.burnt_at(u.x, u.y)

    def nest_burnt(self, u, known=False) -> bool:
        """Its own nest is burnt: until dusk no nest (whole damage, no sleep; "Numbers (ST)" item 10g). `known`: and it knows."""
        fires = self.known_fires(u) if known else self.burnt
        return bool(fires) and u.nest is not None and self.burnt_at(*u.nest[:2], fires=fires)

    # What a vampire knows of nest fires (owner: bots know only what a player could). It learns of one by seeing the nest
    # burn or burnt with its own eyes or its creatures' (`_see_fires`), by standing in it, by being kept out of it as a young
    # one, by a refused nest pick, by its sleep broken there. Its choices go by these alone; sight, burn and damage by the truth.
    def known_fires(self, u) -> dict:
        """The burnt nests u knows of, as in `burnt`: spot -> until."""
        if not self.burnt or not u.fires:
            return {}
        return {s: until for s, until in self.burnt.items() if until > self.t and (s, self.fire_no.get(s)) in u.fires}

    def shaded_known(self, u, x, y) -> bool:
        """`shaded` for a place u isn't at: a fire it knows nothing of doesn't count."""
        return self.night() or self.shade.depth(x, y, self.sun, 1) > 0 and not self.burnt_at(x, y, fires=self.known_fires(u))

    def learn_fires(self, u, x, y):
        """u is at x, y, or was kept from it: a burnt nest there it knows of from now on."""
        if self.burnt and u.kind == self.VAMPIRE:
            for s, until in self.burnt.items():
                if until > self.t and self.burnt_at(x, y, fires={s: until}):
                    self._learn(u, s, self.fire_no.get(s))

    def _learn(self, u, spot, no):
        if u.fires is None:
            u.fires = set()
        if (spot, no) in u.fires:
            return
        u.fires.add((spot, no))
        if u.kind != self.VAMPIRE or u.pid not in self.bots or spot not in self.known_fires(u):
            return
        fire = {spot: self.burnt[spot]}  # a way it laid through it before it knew: it thinks again
        if u.retreat and any(self.burnt_at(x, y, fires=fire) for x, y in u.retreat):
            u.retreat = None
        if u.dest is not None and any(self.burnt_at(x, y, fires=fire) for x, y in (u.dest, *u.path)):
            u.path, u.preq, u.dest = [], None, None

    def _see_fires(self, eyes):
        """A vampire player's eyes, or a hero bot's beside people: every nest in their range and line of sight (its spot or
        its doorway) that burns now, or is burnt. `eyes[0]` is the vampire or hero. (The bots' own fires all of them know.)"""
        me = eyes[0]
        there = [(s, self.fire_no.get(s)) for s, until in self.burnt.items() if until > self.t]
        there += [h.act[1:3] for h in self.units.values() if h.alive and h.act is not None and h.act[0] == "burn"
                  and (me.kind == self.VAMPIRE or h.pid not in self.bots)]
        for s, no in there:
            if (s, no) not in (me.fires or ()) and any(self.spot_seen(e, x, y) for e in eyes for x, y in (s, (s[0], s[1] - DOOR_LIP))):
                self._learn(me, s, no)

    # ------------------------------------------------------------------------------------------- the match log
    def log_event(self, kind, text):
        if len(self.story_log) < 200:
            self.story_log.append((round(self.t, 1), kind, text))

    def story(self):
        """The results screen's few lines: first of each kind, in match order, then counts."""
        out, seen = [], set()
        for _, kind, text in self.story_log:
            if kind in seen and kind != "nest":
                continue
            seen.add(kind)
            out.append(text)
        n_caught = sum(1 for _, k, _ in self.story_log if k == "caught")
        n_broke = sum(1 for _, k, _ in self.story_log if k == "broke")
        if n_caught > 1:
            out.append(f"{n_caught} caught outside in all")
        if n_broke > 1:
            out.append(f"{n_broke} buildings broken in all")
        return out[:STORY_MAX]

    def log_death(self, u, killer, cause):
        """A death worth telling: someone caught outside (a human out of the light at night, a vampire in the sun)."""
        name = self.names.get(u.pid) if u.pid is not None else (self.name_of(u.uid) if u.side == self.HUMANS_SIDE else None)
        if u.kind == self.CREATURE and u.sub == "bear" and killer is not None and killer.kind == self.SOLDIER and \
                killer.w == "pike":
            from .perception import SECTORS, sector
            vx, vy = self.m["village"]["x"], self.m["village"]["y"]
            self.log_event("pikes", f"bear killed by pikes at the {SECTORS[sector(u.x - vx, u.y - vy)]} wall")
            return
        if name is None:
            return
        if u.kind != self.VAMPIRE and killer is not None and killer.kind == self.VAMPIRE and any(
                v.alive and v is not u and v.kind == self.SOLDIER and (v.w or "bow") == "bow" and v.post is None
                and math.hypot(v.x - u.x, v.y - u.y) <= 8.0 for v in self.near(u.x, u.y, 8.0)):
            self.log_event("bowman", f"{name} taken beside a bowman: bows are weak up close")
        if u.kind == self.VAMPIRE:
            if cause == "burned":
                self.log_event("caught", f"{name} was caught in the sun {self.place_name(u.x, u.y)}")
            return
        if self.night() and self.pool_light(u.x, u.y) < self.T_DETECT:
            self.log_event("caught", f"{name} was caught outside at night {self.place_name(u.x, u.y)}")

    def log_broken(self, b, by):
        who = None
        if by is not None:
            who = by.sub if by.kind == self.CREATURE else ("a vampire" if by.kind == self.VAMPIRE else None)
        self.log_event("broke", f"A {b.kind} broke" + (f" to a {who}" if who and who != "a vampire" else
                                                         " to a vampire" if who else ""))

    def log_nest_found(self, v, by):
        key = (v.uid, self.day)
        if key in self._found:
            return
        self._found.add(key)
        self.log_event("nest", f"{self.names.get(by.pid, 'The humans')} found {self.names.get(v.pid, 'a vampire')}'s "
                               f"nest {self.place_name(v.x, v.y)}")
