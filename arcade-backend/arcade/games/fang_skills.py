"""Of Fire and Fang, villager skills (docs/arcade/of-fire-and-fang.md "Numbers (VS)" items 1, 2 and 8, docs/tech VS-R1 to
R13; build plan steps 17a and 17b).

- Nine values on every villager, each s = 1 - e^(-W / T) of the work W done in that skill. W only grows, so no skill
  ever falls. Skills change time and nothing else: the same loads, prices and HP at any skill.
- Work is credited once a load, and once a second of building, mending or forging (`credit`), never per tick for everyone.
- A soldier's skill at its weapon shortens the wait between blows, at most by a fifth. A bow's first five arrows at one
  foe keep 2.0 s, so nobody's 8 s to get out of the light grows shorter; only who stays meets faster arrows.
- Titles ("Carpenter", "Master carpenter") change in `credit` alone. Notices about a villager carry its title.
- `Unit.by_hand`: a player gave this villager its job. Only "Free" or death ends the mark. No bot moves it:
  every bot pick asks `bot_may`.
- Humans only: `skill_view` is part of `village_view`. The vampires' side reads none of this."""
import math

from .fang_village import BOW_CD, CARRY_MULT, HUNGRY_MULT, LOAD_SKILL, WEAPONS, carry_rate, stone_workers, why_

SKILLS = ("lumberjack", "mason", "hunter", "carpenter", "blacksmith", "bow", "sword", "axe", "pike")  # VS-R1: the wire's order
SKILL_T = (120.0, 90.0, 90.0, 80.0, 60.0, 40.0, 40.0, 40.0, 40.0)  # seconds of work for s = 0.63
CARPENTER = SKILLS.index("carpenter")
BLACKSMITH = SKILLS.index("blacksmith")
WEAPON_SKILL = {w: SKILLS.index(w) for w in WEAPONS}
SKILL_FASTER = 0.2  # item 3: a master's wait between blows is this share shorter
PLAIN_ARROWS = 5  # ... a bow's only after this many arrows at one foe
VOLLEY_S = 6.0  # x f: so long without an arrow at that foe and the count starts again
TITLE_AT, MASTER_AT = 30, 80  # item 5: shown percent
TITLE_LEAD = 0.05  # another skill takes the title over with this lead
MASTER = 10  # title codes: 0 none, skill + 1, and MASTER more for a master (VS-R6)
RANK_STEP = 0.1  # bots tell carpenters apart in steps of this


def skill_at(i, w):
    """The value of skill i after `w` seconds of base work in it."""
    return 1.0 - math.exp(-w / SKILL_T[i])


def shown(s):
    """A value as whole percent, as the bars show it."""
    return math.floor(100 * s + 1e-9)


def blow_wait(w, s):
    """Seconds (x f) between two blows of weapon w at skill s; a bow's from its sixth arrow at one foe on."""
    return WEAPONS[w]["every"] * (1.0 - SKILL_FASTER * s)


def arrow_wait(n, s):
    """Seconds (x f) from the nth arrow at one foe to the next one at it, at skill s."""
    return BOW_CD if n < PLAIN_ARROWS else blow_wait("bow", s)


class Skills:
    """Mixin for `fang.Game` (needs fang_village.Village, fang_night.DuskReturn and fang_repair.Repairs)."""

    def _skills_init(self):
        self.hand_changed = -1e9  # when a mark last came or went (the view)
        self.titles = {}  # uid -> its title code, also when its body is gone (the notices)
        self.title_changed = -1e9
        self.skill_changed = -1e9  # when the village last learned of a death: every list goes out
        self._skill_out = (-1, [])  # (tick, the `sk` list): one list a tick for every human player

    # ------------------------------------------------------------------------------------------- growth (VS-R1 to R3)
    def credit(self, u, i, w):
        """`w` more seconds of base work in skill i: the one place a skill changes."""
        u.sk_w[i] += w
        u.sk[i] = skill_at(i, u.sk_w[i])
        mask, out = 0, []
        for k, s in enumerate(u.sk):
            p = shown(s)
            if p:
                mask |= 1 << k
                out.append(p)
        u.sk_out = [u.uid, mask, *out] if mask else None
        self._retitle(u, i)

    def _retitle(self, u, i):
        """Skill i of u grew: the one place a title changes. It names the highest skill, the one it named before
        until another leads by TITLE_LEAD."""
        if shown(u.sk[i]) < TITLE_AT:
            return
        held = u.title % MASTER - 1 if u.title else i
        if u.sk[i] - u.sk[held] >= TITLE_LEAD - 1e-9:
            held = i
        code = held + 1 + (MASTER if shown(u.sk[held]) >= MASTER_AT else 0)
        if code != u.title:
            if not self.titles:  # the match's first: one line for the humans (item 9), with the name the view can't send
                self.emit("title", side=self.HUMANS_SIDE, n=self.name_of(u.uid), c=code)
            u.title = self.titles[u.uid] = code
            self.title_changed = self.t

    def worked(self, u, w, i=CARPENTER):
        """`w` seconds of progress made on a site or a repair, or on a weapon (`i` its skill); credited once for each
        second of its own time."""
        if i != u.sk_on:
            self._settle(u)
            u.sk_on = i
        u.sk_due += w
        if u.sk_due >= 1.0 + u.sk[i]:
            self._settle(u)

    def _settle(self, u):
        w, u.sk_due = u.sk_due, 0.0
        if w:
            self.credit(u, u.sk_on, w)

    # ------------------------------------------------------------------------------------------- speed (VS-R4)
    @staticmethod
    def load_skill(u, kind):
        """u's skill 0..1 at a load of `kind` (water: 0)."""
        i = LOAD_SKILL.get(kind)
        return u.sk[i] if i is not None else 0.0

    def carry_mult(self, u):
        """How the load in u's hands slows its walk: x0.7 for a beginner and for water, x1 for a master."""
        i = LOAD_SKILL.get(u.carry[0])
        return CARRY_MULT if i is None else carry_rate(u.sk[i])

    def walk_mult(self, u):
        """A villager's walking speed as of now: hunger and the load. The tick and the estimates of the way home."""
        m = HUNGRY_MULT if u.hungry else 1.0
        return m * self.carry_mult(u) if u.carry else m

    # ------------------------------------------------------------------------------------------- weapons (VS-R4, R5)
    def blow_every(self, u):
        """Seconds (x f) between soldier u's blows."""
        w = u.w or "bow"
        return blow_wait(w, u.sk[WEAPON_SKILL[w]])

    def fought(self, by, t):
        """Soldier `by` landed a blow on t, or loosed an arrow at it: work for a vampire or a beast only (VS-R3), its
        weapon's own interval at any skill."""
        if by.kind == self.SOLDIER and t.kind in (self.VAMPIRE, self.CREATURE):
            w = by.w or "bow"
            self.credit(by, WEAPON_SKILL[w], WEAPONS[w]["every"])

    def may_loose(self, u, foe, think):
        """The short wait holds for the foe it was earned at. Anybody else: in a think slot, and not sooner than
        BOW_CD after the last arrow."""
        if u.volley is None or u.volley[0] == foe:
            return True
        return think and self.t >= u.volley[2] + BOW_CD * self._f()

    def loosed(self, u, t):
        """u looses an arrow at t now: count it, and set when the next may go."""
        f = self._f()
        self.fought(u, t)
        v = u.volley
        n = v[1] + 1 if v is not None and v[0] == t.uid and self.t - v[2] < VOLLEY_S * f else 1
        u.volley = (t.uid, n, self.t)
        u.cd = self.t + arrow_wait(n, u.sk[WEAPON_SKILL["bow"]]) * f - 1e-6  # (the clock's last digit made 2.0 s 2.25)
        if n >= PLAIN_ARROWS:
            u.look_t = u.cd  # looked at on that tick too: the think slots are 0.25 s apart

    # ------------------------------------------------------------------------------------------- by hand (VS-R12, R13)
    def give_by_hand(self, pid, v):
        """v got an order of player `pid`; a bot's order (or None) marks nobody."""
        if pid is None or pid in self.bots:
            return
        v.hand = pid
        if v.by_hand:
            return
        self.aim_off(v)  # ST-R6: no target holds it any more
        v.by_hand = True
        self.hand_changed = self.t

    def _unhand(self, v):
        if v.by_hand:
            v.by_hand = False
            self.hand_changed = self.t

    def _lists_lose(self, v):
        """The village learned that v is gone: every list goes out again, without it."""
        self._unhand(v)
        self.skill_changed = self.t
        if v.title:
            self.title_changed = self.t

    def bot_may(self, v):
        """May a bot give villager v something to do? The one question every bot pick asks. Never one a person's target
        holds (ST-R6), else as `may_aim`."""
        return v.aim is None and self.may_aim(v)

    def may_aim(self, v):
        """Is v free for the village's own use (a bot's order, a target)? Never one a player gave a
        job, leads or is arming, no repairer at its work, no plan builder, no smith, also one with nothing to make,
        and nobody a person placed where it stands (`posted_by`: also led there and let go with H)."""
        return v.alive and v.side == self.HUMANS_SIDE and v.pid is None and v.leader is None and not v.errand and \
            not v.by_hand and v.uid not in self._arming and v.forge is None and not v.plan and not self.player_mender(v) and \
            not self.is_posted(v)

    def carpenter_steps(self, v):
        """The Carpenter value as a bot ranks it: whole steps of RANK_STEP."""
        return int(self.carpenter(v) / RANK_STEP + 1e-9)

    def free_act(self, hero, ids):
        """{t:"cmd", c:"free", v:[ids]}: the marked ones among them are nobody's again: their orders end (a paid one's
        price comes back once) and they take the village's default work; so do a bot's. Any other unmarked one: nothing."""
        vs = self._pickable(hero, ids, arming=True)
        why = self._order_answer(hero, ids, vs)
        for v in vs:
            if self._frees(hero, v):
                self._free_hand(v)
                self.hand_changed = self.t  # a bot's had no mark: the counts change all the same
        self._arm_refunds()
        return why

    def _frees(self, hero, v):
        """Does this hero's Free change anything for v, who may be ordered?"""
        return v.by_hand or self.is_posted(v) or v.leader not in (None, hero.uid) or v.uid in self._arming and not self._busy_arming(hero, v)

    def free_view(self, hero):
        """`me.fr`, twice a second and for half a second after a change: who Free (Z) would set free for this player now,
        sorted: the tile's number. Followers as the player believes them (`followers`, UD-R6), everybody else living and in
        reach, so with a row on the page: one who fell unseen is in neither, as a living one out of sight."""
        if self.t - self.hand_changed > 0.5 and self.tick_no % 10 >= 2:
            return {}
        if not hero.alive:
            return {"fr": []}
        own = {v.uid: v for v in self.followers(hero)}
        near = (v for v in self.units.values() if v.alive and v.uid not in own and self._may_order(hero, v, True))
        return {"fr": sorted(v.uid for v in (*own.values(), *near) if self._frees(hero, v))}

    def _free_hand(self, v):
        self._unhand(v)
        self._leave_post(v)
        self._mend_clear(v)
        v.leader, v.prev, v.errands, v.errand, v.fsteer = None, None, [], False, None
        v.ordered_t, v.ordered_by = -1e9, None  # nobody's night order: it goes in with the rest
        v.path, v.preq, v.dest = [], None, None
        job = self.default_job(v)
        if v.uid in self.dusk_jobs:
            self.dusk_jobs[v.uid] = job  # it waits in the light until dawn
            return
        v.job = job
        if self._dusk is not None:
            self.dusk_check(v)

    def _work_of(self, v):
        """The kind of v's day job ("wood", "hunt", ...), also while it is in for the night or stands by to repair or forge."""
        job = self.dusk_jobs.get(v.uid) or self.night_jobs.get(v.uid) or \
            (v.mend_base if v.mend or v.job and v.job[0] in ("forge", "plan", "repair") else None) or v.job
        return self._job_work(job)

    def _job_work(self, job):
        if job and job[0] == "gather" and 0 <= job[1] < len(self.nodes):
            return self.nodes[job[1]]["kind"]
        return job[0] if job else None

    def default_job(self, v, on=None):
        """The village's default work, for a settler and for one set free: a soldier holds by the storehouse; a worker
        goes to the quarry while fewer than the starting share are there, else to the starting job (water, berries,
        wood, hunting) with the fewest on it. `on`: {work: how many others} when the caller has counted (ST-R5)."""
        if v.kind == self.SOLDIER:
            return self._by_storehouse(v)
        if on is None:
            on = {}
            for o in self.units.values():
                if o is not v and o.alive and o.kind == self.VILLAGER:
                    k = self._work_of(o)
                    on[k] = on.get(k, 0) + 1
        n = 1 + sum(on.values())
        quarry = self.quarry_node()
        if quarry is not None and on.get("stone", 0) < stone_workers(n):
            return ("gather", quarry["i"])
        homes = self.storehouses()
        x, y = homes[0].door if homes else self.m["village"]["storehouse"]
        nodes = {k: self._nearest_node(k, x, y) for k in ("water", "berries", "wood")}  # (no berries: all picked bare)
        kinds = [k for k in ("water", "berries", "wood", "hunt") if k == "hunt" or nodes[k] is not None]
        k = min(kinds, key=lambda k: on.get(k, 0))
        return ("hunt", None, True) if k == "hunt" else ("gather", nodes[k]["i"])

    def _by_storehouse(self, v):
        """A spot of v's own by the nearest storehouse's door."""
        homes = self.storehouses()
        if not homes:
            return ("hold", v.x, v.y)
        x, y = min(homes, key=lambda b: (math.hypot(b.cx - v.x, b.cy - v.y), b.bid)).door
        spots = self._slots(x, y, 12, ring0=False)
        return ("hold", *(spots[v.uid % len(spots)] if spots else (x, y)))

    # ------------------------------------------------------------------------------------------- the human view (VS-R7)
    def _townspeople(self):
        """The villagers of the village as far as it knows: the living, and who fell unseen (UD-R5), by uid."""
        out = [v for v in self.units.values()
               if v.sk is not None and v.alive and not v.hidden and v.side == self.HUMANS_SIDE]
        return sorted(out + list(self.away), key=lambda v: v.uid) if self.away else out

    def skill_view(self):
        """`sk`, once a second: [uid, mask, percent, ...] flat, bit i of mask = skill i shows 1% or more, its percents
        in that order. `ti`, for half a second after a title changed and every 4 s: [uid, code, ...] flat, who has one.
        `bh`, for half a second after a change and every 2 s: the uids given by hand. A client keeps the
        last of each. The village's own as far as it knows (`_townspeople`); all three also when it learns of a death."""
        out = {}
        learned = self.t - self.skill_changed <= 0.2
        if learned or 10 <= self.tick_no % 20 < 12:
            if self._skill_out[0] != self.tick_no:
                sk = []
                for v in self._townspeople():
                    if v.sk_out is not None:
                        sk += v.sk_out
                self._skill_out = (self.tick_no, sk)
            out["sk"] = self._skill_out[1]
        if learned or self.t - self.title_changed <= 0.5 or 24 <= self.tick_no % 80 < 26:
            out["ti"] = [x for v in self._townspeople() if v.title for x in (v.uid, v.title)]
        if learned or self.t - self.hand_changed <= 0.5 or 4 <= self.tick_no % 40 < 6:
            out["bh"] = [v.uid for v in self._townspeople() if v.by_hand]
        return out
