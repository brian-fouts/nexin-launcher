"""Of Fire and Fang step 6, the vampire core, as the `VampireCore` mixin on `fang.Game` (docs/arcade/of-fire-and-fang.md
step 6, numbers N5 combat, N6 blood / levels / sun, N12 bot skill; cto S2 acts, I3 bots, CL2 reveals; art brief 6.1-6.4).

Blood is the vampire's health bar and food (N5/N6): max blood = HP = (60 + 15 L) x k_V. It drains 0.05/s awake and
0.02/s asleep; at 0 the vampire starves (damage x0.5, speed x0.75) and dies if still at 0 at the next dawn. Feeding on a
downed human: 4 s, +60 blood, +1 XP; on an animal: 3 s, +30, 0 XP. XP for L4..L8: 1, 3, 5, 8, 11 (cumulative). Sun:
dps = K / L x 2^(t / 1.5 s), K = 12, t = seconds continuously in the sun (reset after 2 s in shade); applied as the exact
integral over each tick, so a burn matches the formula at any tick length. Every time scales with the speed factor f
(and so every rate by 1/f), never the totals.

Combat both ways (N5): strikes every STRIKE_S (x f) of dps x STRIKE_S, the first one STRIKE_S after engaging, so the
kill times are the table's (L3 kills a worker in 2 s, a soldier in 3, a hero in 5). Vampire on buildings x0.25. Worker 3,
soldier 6 (melee; arrows stay in fang_village), hero 8 dps. A vampire's hit reveals it to the one it hits (CL2,
`on_vampire_hit`); a building has no eyes.

Hide (art 6.1): 3 s drag (vampire and body move 1.0 m/s backward, toward its nest) + 3 s cover (the body sinks), then
the body and its evidence are gone. In a human view a body never moves by itself: while the dragging vampire is
unseen by the humans, the body's row stays at its start spot (`body_row`).

Numbers not in the N-table (flagged for the game-designer, see the plan's step 6 Built note): STRIKE_S, MELEE_R, FEED_R,
NEST_R, NEST_PICK_R, LEASH_R, bot go-home margin."""
import copy
import math

from . import fang_creatures, fang_light, fang_maps, fang_village
from .base import Sightings, num

# --- N6 blood, levels, sun ----------------------------------------------------------------------------------------
DRAIN_AWAKE, DRAIN_ASLEEP = 0.05, 0.02  # blood per s at Normal
STARVE_DMG, STARVE_SPEED = 0.5, 0.75
FEED = {"human": (4.0, 60, 1), "animal": (3.0, 30, 0)}  # seconds, blood, XP
HIDE_COVER_S, DRAG_SPEED = 3.0, 1.0  # N16: a steered drag at 1.0 m/s, then a 3 s cover (N6 minimum: 3 m + 3 s = 6 s)
COVER_MIN_M = 3.0  # N16: H covers only once the body lies >= 3 m from where it fell
DRAG_TURN_DPS = 270.0  # the vampire turns (body swinging round it) at most this fast while dragging (not in the tables)
BOT_DRAG_MIN, BOT_DRAG_MAX, BOT_DRAG_HUMAN_R, BOT_DRAG_S = 3.0, 10.0, 8.0, 10.0  # N16 bot drag rules
BOT_DRAG_MARGIN = 0.5  # a bot covers once the body lies >= 3.5 m from its fall spot (verifier: 2.2-2.7 m refusals)
XP_FOR = {4: 1, 5: 3, 6: 5, 7: 8, 8: 11}  # cumulative XP to reach each level (N6: 1, 2, 2, 3, 3)
MAX_LEVEL = 8
SUN_K, SUN_DOUBLE_S, SUN_RESET_S = 12.0, 1.5, 2.0
# --- N5 combat ------------------------------------------------------------------------------------------------------
DPS = {"worker": 3.0, "soldier": 6.0, "hero": 8.0}
BUILDING_MULT = 0.25
STRIKE_S = 1.0  # not in N5 (it gives dps): one strike a second, the first a second after engaging (flagged)
MELEE_R = 2.0  # strike reach, centre to centre (flagged)
LEASH_R = 8.0  # an engaged target further than this is let go (flagged); a hero bot only lets go when it can't see it
PROWL_STEP = (math.radians(20), math.radians(45))  # step 5: a prowling bot's next goal this far on round the ring
PROWL_TRIES = 8  # ... tries for a goal with a dark way there
PROWL_OUT_M = 16.0  # step 5 review (game-designer): it prowls from the village's lit radius out to lit radius + 16 m
HERD_REVISIT_S = 60.0  # step 5: a hungry prowling bot looks a herd's ground over again after this (x f)
HOME_OUT_M = 6.0  # step 5: the way home round the village keeps this far past its lit radius
HOME_STUCK_M, HOME_STUCK_S = 1.0, 5.0  # on the way home it kept: no further in so long, it gives the point up
HOME_NEW = 3  # ... so often a night it looks for a new one where the path of the old one bends into the light
HOME_STEP = math.radians(40)  # ... one leg of bearing at a time
DETOUR_S = 0.25  # step 5: a hero bot with a wall between it and its target walks round it, looking again this often (x f)
REACH_BUCKET = 4.0  # cto WT1: buildings bucketed on a 4 m grid; a <= 3 m blow line touches <= 2 x 2 buckets
# N17 vampire bot threat per human within THREAT_R (bow 4, sword 6, axe 7, pike 5 by the view code it last saw; hero 8,
# worker 3); an armed soldier it never saw with a weapon counts as the old soldier (6)
THREAT_W = {6: 4.0, 10: 6.0, 11: 7.0, 12: 5.0}
THREAT_SOLDIER = 6.0
FEED_R = 2.0  # N5 melee timing: feed and hide reach 2 m
GRIP_M = 0.9  # drag (F6 anchor): the dragged body's origin lies this far from the vampire along its facing (arm's reach)
GRIP_TURNS = (0, 20, -20, 40, -40, 60, -60, 90, -90, 120, -120, 150, -150, 180)  # degrees off the ideal grip side
NEST_PICK_R = 4.0  # pick a nest spot standing this close to it (not in the tables)
NEST_R = 2.5  # asleep by day within this of its nest (not in the tables)
BOT_HOME_MARGIN = 1.3  # N12: a vampire bot heads home when night left <= 1.3 x walk home + 10 s
BOT_HIDE = {"easy": 0.0, "normal": 0.5, "hard": 1.0}  # N12 vampire hide odds
BOT_REACT = {"easy": 1.2, "normal": 0.7, "hard": 0.4}  # N12 reaction
HERO_BOT_AGGRO = 12.0  # N12: a hero bot engages a detected vampire within 12 m
VILLAGE_BRAZIER = {"easy": False, "normal": True, "hard": True}  # N12 village night spot: a starter brazier
RECALL_EARLY_S = {"easy": None, "normal": 0.0, "hard": 30.0}  # N12 village recall: s before dusk (None = nightfall)
RECALL_LATE_S = 30.0  # step 6b ruling: Easy recalls at nightfall + 30 s (x the speed factor): late villagers walk home
# TP item 7, all-bot Normal and Hard villages from this size on: this share of the workers keeps its day job at night, so
# the coven finds somebody to hunt whatever the wall leaves free round the huddle
NIGHT_SHIFT, NIGHT_SHIFT_S0 = 0.75, 16
VAMPIRE_ACTS = ("feed", "hide", "nest", "ritual", "drop", "wing", "sweep")
# N12 vampire bot engage and break-off rules (step 6 review round 2)
THREAT_R = 8.0  # humans within this of the prey count toward the threat (prey excluded)
THREAT_S = 6.0  # threat (dps) x this many seconds (kill + feed) ...
THREAT_SHARE = 0.5  # ... must be at most this share of the bot's current blood
CROWD_R = 4.0  # prefer prey with no other human this close (out of touch range of the strike spot)
CLAIM_R = 8.0  # no two vampire bots on one prey or within this of each other's prey
BIG_PREY_BLOOD = 0.75  # a soldier / hero only when alone and blood >= 75% of max
BREAK_BLOOD = 0.5  # break off under 50% blood (and feed on animals before humans)
BREAK_HITS = 2  # ... or after 2 strikes from soldiers / heroes
HIT_FORGET_S = 10.0  # strikes older than this no longer count (not in the tables)
FLEE_CLEAR = 10.0  # run to a dark / shaded spot at least this far from every human it sees
CALM_R, CALM_S = 15.0, 30.0  # then no engaging within 15 m of that spot for 30 s
ANIMAL_BLOOD = 0.6  # N12 round 3: a bot feeds on an animal only below 60% of max blood ...
HERD_MIN = 2  # ... from a herd it sees at least 2 of ...
# First 10 minutes brief item 1 (game-designer 2026-12-20): by day a vampire may feed on an animal carcass when both it
# and the carcass are out of the light (light < T_DETECT: shade, no lit pool), and not when nearly full
FULL_MARGIN = 10.0  # refused ("Not hungry") above max blood - this
NEST_BURNT = "A nest burns: its shade is gone until dusk"  # fangCreatures.nestBurnLine
FEED_NO = {"sun": "In the sun: by day you feed only in shade", "human": "By day you feed only on an animal",
           "full": "Not hungry", "carcass": "The carcass lies in the light: drag it into shade first"}

# vampire / body states in the view (fang.Unit.state; 0-24 are taken: idle, moving, grazing, dead, villager work)
FEEDING, DRAGGING, COVERING, SLEEPING = 30, 31, 32, 33
DRAINED, SINKING = 35, 36  # a body: drained (the pale look), sinking under the cover
SINKING_DRAINED = 37  # a drained body sinking (verifier round 3: only a drained body wears the pale look)
ATTACKING = 9
TEARING = 6  # breaking a gate's bar or tearing down a brazier (under CARRYING: a step turns it into a walk)

# --- N15 wings (one stage, owner 2026-12-19: S1 L3-6 `fang-vampire`, S3 L7-8 `fang-vampire-s3` with strike, sweep, guard)
WINGS_LIVE = False  # W4: real matches keep the wings off until the W3b clips land; the `wings` dev scenario turns them on
WING_LEVEL = 7
VAMPIRE_S3_CODE = 13  # the view's kind code for a vampire at S3 (row[1]; 6-12 are soldiers / creatures)
WING_R = 2.2  # one reach for strike and sweep, centre to centre (inside both wing tips)
WING_HIT = 0.5  # x the claw strike D (starving halves it like the claws: strike_dmg)
WING_LAND_S = 0.5  # the flare: a hit lands this long after the press (x f)
WING_CD = {"wing": 4.0, "sweep": 10.0}  # from the press (x f), separate
WING_ARC = 90.0  # the sweep: every foe within 90 degrees of the facing (the 180 degree front arc)
GUARD_P = 0.75  # the wing guard turns a rear melee blow three times in four (S3) ...
GUARD_REST_S = 6.0  # ... then rests (x f; only after a block)
GUARD_REAR = 120.0  # rear arc: bearing to the attacker more than this off the facing
WING_SHOW_S = 0.6  # the row shows the wing clip state this long (x f)
WING_STRIKE, WING_SWEEP, WING_GUARD_L, WING_GUARD_R = 40, 41, 42, 43  # view states (wing clips; the guard turns L / R)
WING_STATES = (WING_STRIKE, WING_SWEEP, WING_GUARD_L, WING_GUARD_R)
CHANNELS = ("ritual", "cover", "feed", "sabotage")  # owner 2026-12-19: channelling, no wings and no guard
WING_NO = {"level": "Your wings grow at level 7", "channel": "Channelling: no wings (a move stops it)",
           "busy": "Drop the body to use your wings (coming)", "reach": "Nothing in wing reach (2.2 m)"}


def wing_stage(level: int, on: bool = True) -> int:
    """N15 look stage: S1 at L1-6, S3 at L7-8 (no S2 since 2026-12-19); S1 everywhere while the wings are off."""
    return 3 if on and level >= WING_LEVEL else 1


def _ang(a: float) -> float:
    """An angle difference in degrees folded into (-180, 180]."""
    return (a + 180.0) % 360.0 - 180.0


def level_for_xp(xp: int) -> int:
    lv = 3
    for L in range(4, MAX_LEVEL + 1):
        if xp >= XP_FOR[L]:
            lv = L
    return lv


def k_v(humans: int, vampires: int) -> float:
    """N2: k_V = min(2, sqrt(H/V)) when H > V, else 1."""
    return min(2.0, math.sqrt(humans / vampires)) if vampires and humans > vampires else 1.0


def vampire_damage(level: int, kv: float = 1.0) -> float:
    """N5: (10 + 3 L) x k_V a second."""
    return (10 + 3 * level) * kv


def sun_dps(level: int, t: float) -> float:
    """N6 at Normal: K / L x 2^(t / 1.5)."""
    return SUN_K / level * 2 ** (t / SUN_DOUBLE_S)


def sun_damage(level: int, t0: float, t1: float, f: float = 1.0) -> float:
    """The integral of the sun dps over sun seconds t0..t1 (real seconds at speed factor f: the rate is x 1/f and the
    doubling time x f, so the factor cancels in the integral's scale)."""
    d = SUN_DOUBLE_S * f
    return SUN_K / level * (SUN_DOUBLE_S / math.log(2)) * (2 ** (t1 / d) - 2 ** (t0 / d))



def _seg_hits_rect(ax, ay, bx, by, x0, y0, x1, y1) -> bool:
    """Does the segment a-b touch the rect (Liang-Barsky)?"""
    t0, t1 = 0.0, 1.0
    dx, dy = bx - ax, by - ay
    for p, q in ((-dx, ax - x0), (dx, x1 - ax), (-dy, ay - y0), (dy, y1 - ay)):
        if p == 0:
            if q < 0:
                return False
            continue
        r = q / p
        if p < 0:
            if r > t1:
                return False
            t0 = max(t0, r)
        else:
            if r < t0:
                return False
            t1 = min(t1, r)
    return True

class VampireCore:
    """Mixin: works on `fang.Game`'s units, clock, sight and the village (fang_village)."""

    def _vampire_init(self):
        self.bodies: list = []  # uids of dead units that are bodies (not hidden), oldest first
        # CL3 (cto step 6 review): bodies hidden by a vampire humans did not see, kept in human views as last seen
        # (uid -> row) until no human sees the spot
        self.ghosts: dict = {}
        self.guards: set = set()  # soldiers standing guard at a lit bot-village huddle tonight (N12)
        self.closers: set = set()  # N17: a Hard bot village's pikes, closing in on beasts within the 8 m leash
        self.kv = 1.0
        self.vdeaths: dict = {}  # vampire uid -> cause ("burned", "starved", "slain")
        self._kill_ranged = False  # hurt -> kill: an arrow dealt the last blow (the coach line)
        self.memory: dict = {}  # bot uid -> Sightings (fair perception: what it saw, remembered a while)
        self.night_jobs: dict = {}  # villager uid -> day job, while a bot-run village sits inside at night

    def _vampire_begin(self, h, v):
        self.kv = k_v(h, v)
        for u in self.units.values():
            if u.kind == self.VAMPIRE:
                u.nest = (u.home[0], u.home[1], self._spot_area(u.home[0], u.home[1]))
        sx, sy = self.m["village"]["storehouse"]
        self.huddle_at = (sx, sy - 4.0)  # Easy: before the storehouse door, unlit
        self.huddle_bid = None  # the brazier they huddle at (fang_sabotage: it may fall)
        if self.bot_village() and VILLAGE_BRAZIER[self.bot_skill]:
            b = self._starter_brazier()
            if b is not None:
                self.huddle_at, self.huddle_bid = (b.cx, b.cy), b.bid

    def _starter_brazier(self):
        """N12 (step 6 review): a Normal / Hard bot village gets a brazier by its storehouse (R 18 m) to huddle in."""
        sx, sy = self.m["village"]["storehouse"]
        for r in (5.0, 6.0, 7.0, 8.0, 9.0):
            for k in range(16):
                a = 2 * math.pi * k / 16 - math.pi / 2  # south first (the storehouse door side)
                x, y = sx + r * math.cos(a), sy + r * math.sin(a)
                if self.can_place("brazier", x, y) is None:
                    return self.place_building("brazier", x, y, done=True)
        return None
    # ------------------------------------------------------------------------------------------- helpers
    def _f(self):
        return fang_maps.time_factor(self.speed)

    def _spot_area(self, x, y):
        for a in self.m["nest_areas"]:
            for s in a["spots"]:
                if math.hypot(s["x"] - x, s["y"] - y) < 0.5:
                    return a["name"]
        return ""

    def vampire_max(self, level):
        return round((60 + 15 * level) * self.kv)

    def strike_every(self, u):
        """Seconds between u's blows (x f): a soldier's weapon (N17) and its skill at it, else STRIKE_S."""
        return self.blow_every(u) if u.kind == self.SOLDIER else STRIKE_S

    def strike_first(self, u):
        """Seconds from engaging to u's first blow (x f): an axe winds up 2 s (N17), the rest STRIKE_S."""
        return fang_village.WEAPONS[u.w or "bow"]["first"] if u.kind == self.SOLDIER else STRIKE_S

    def strike_reach(self, u):
        """Blow reach centre to centre: a pike 3 m (N17 per-weapon data, never a wider MELEE_R), the rest 2 m."""
        return fang_village.WEAPONS[u.w]["reach"] if u.kind == self.SOLDIER and u.w in ("sword", "axe", "pike") else MELEE_R

    def strike_stop(self, u):
        """Where an AI striker halts short of its foe: a pike 2.8 m (outside claws and wings), the rest its reach."""
        return fang_village.WEAPONS[u.w]["stop"] if u.kind == self.SOLDIER and u.w in ("sword", "axe", "pike") else MELEE_R

    def blow_dmg(self, u, t):
        """One blow of u on t: the strike, a pike x2 on a bear, boar or wolf (N17 "set against a charge")."""
        dmg = self.strike_dmg(u)
        if u.kind == self.SOLDIER and t.kind == self.CREATURE:
            dmg *= fang_village.WEAPONS[u.w or "bow"]["beast"]
        return dmg

    def strike_dmg(self, u):
        if u.kind == self.SOLDIER:
            return fang_village.WEAPONS[u.w or "bow"]["blow"]  # N17: per blow (sword 6 = the old 6 dps x 1 s)
        if u.kind == self.VAMPIRE:
            return vampire_damage(u.level, self.kv) * (STARVE_DMG if u.hp <= 0 else 1.0) * STRIKE_S
        if u.kind == self.HERO:
            return DPS["hero"] * STRIKE_S
        if u.kind == self.VILLAGER:
            return DPS["worker"] * STRIKE_S
        if u.kind == self.CREATURE:
            return self.creature_dmg(u) * STRIKE_S  # step 8: N5 bear 10, boar 8, wolf 7 dps
        return 0.0

    def is_body(self, b, kinds=None):
        """A dead human or herd animal a vampire may feed on / hide (not hidden; `kinds` "human" / "animal")."""
        if b is None or b.alive or b.hidden:
            return False
        k = self.body_kind(b)
        return k is not None and (kinds is None or k in kinds)

    def body_kind(self, b):
        if b.kind in (self.HERO, self.VILLAGER, self.SOLDIER):
            return "human"
        if b.kind in (self.STAG, self.HIND):
            return "animal"
        return None

    # ------------------------------------------------------------------------------------------- death and bodies
    def kill(self, uid, by=None, cause="slain"):
        u = self.units.get(uid)
        if not u or not u.alive:
            return
        if u.act is not None and u.act[0] in ("drag", "cover"):
            self.drop_body(u)  # N16: death drops the body
        folk = u.side == self.HUMANS_SIDE and u.pid is None and u.kind in (self.VILLAGER, self.SOLDIER)
        was = copy.copy(u) if folk else None  # UD-R5: what the village believes until it knows
        if was is not None:
            was.errands, was.act, was.target = list(u.errands), None, None
        u.alive, u.hp, u.mx, u.my, u.state = False, 0, 0.0, 0.0, 4
        u.target = None
        u.act = None
        self.log_death(u, self.units.get(by) if by is not None else None, cause)  # step 9: the results story
        self.note_death(u, self.units.get(by) if by is not None else None, cause, self._kill_ranged)  # the coach
        self.night_note_death(u, self.units.get(by) if by is not None else None)  # step 11: the night's lines
        self.day_prey_death(u, self.units.get(by) if by is not None else None)  # VB4: one worker a day from the bots' hides
        if u.kind == self.VAMPIRE:
            self.vdeaths[u.uid] = cause
            return
        if u.kind == self.HERO:
            self._fell_free = True
        self.on_town_death(u, was)  # step 7 (CL6, FO3): a death no other human sees is noticed later, as missing
        if folk and u.uid not in self.fell:  # known to all at once; else its orders end when the village knows (_village_learns)
            self._place_empties(u)
            self._unhand(u)
        if self.body_kind(u) is None:
            return
        u.body = (u.x, u.y)  # where it fell (a human view's body spot while an unseen vampire drags it)
        self.bodies.append(u.uid)
        killer = self.units.get(by) if by is not None else None
        if killer is not None and killer.kind == self.CREATURE:
            if killer.sub == "wolf" and killer.side == self.VAMPIRES_SIDE and not self.night():
                killer.kill_day = self.day  # game-designer: one day-hunt kill per wolf per day
            killer = self.creature_owner(killer)  # step 8: an enchanted creature's kill points to its vampire's nest
        if killer is not None and killer.kind == self.VAMPIRE:
            self._evidence_for(u, killer)

    def _trim_bodies(self):
        """Past the cap (40, like evidence) the oldest bodies go that nobody is busy with. Once a tick, after everything that kills and before anybody
        looks, never in `kill`: that comes in the middle of loops over `units`, and a unit taken out there ended the match."""
        over = len(self.bodies) - self.MAX_EVIDENCE
        if over <= 0:
            return
        busy = {v.act[1] for v in self.units.values() if v.alive and v.act is not None and v.act[0] in ("feed", "drag", "cover")}
        busy |= {v.job[3] for h in self.carcasses.values() if (v := self.units.get(h)) is not None and v.alive and self.butchers(v)}
        for uid in [uid for uid in self.bodies if uid not in busy][:over]:
            self._remove_body(self.units.get(uid))
            if uid in self.bodies:
                self.bodies.remove(uid)  # (its unit is gone already)

    def _evidence_for(self, body, vampire):
        if any(e.get("b") == body.uid for e in self.evidence):
            return
        nx, ny = vampire.nest[:2] if vampire.nest else (vampire.x, vampire.y)
        self.add_evidence(body.x, body.y, "body" if self.body_kind(body) == "human" else "carcass")
        e = self.evidence[-1]
        e["b"] = body.uid
        e["v"] = vampire.uid  # step 9: the killer knows it left this one (bot day plans)
        # N11: toward the nest at the time of the kill, +-20 degrees (step 8: fixed per body, never the match rng)
        e["dir"] = fang_creatures.evidence_dir(math.degrees(math.atan2(ny - body.y, nx - body.x)), body.uid)
        e["nest"] = (nx, ny)  # N16: a dropped body's bearing is recomputed toward this (server-side only)
        e["until"] = self.t + (fang_maps.DAY_S + fang_maps.NIGHT_S) * self._f()  # N11: <= one cycle

    def _remove_body(self, b):
        if b is None:
            return
        if b.uid in self.bodies:
            self.bodies.remove(b.uid)
        b.hidden = True
        self.evidence[:] = [e for e in self.evidence if e.get("b") != b.uid]
        self.carcasses.pop(b.uid, None)
        if b.pid is None:
            self.units.pop(b.uid, None)
        elif b.side == self.HUMANS_SIDE:
            self.knowledge(b.pid).ear = self._body_spot(b)  # UD-R2: its player's camera stays there
        if b.hrow:
            self.ghosts[b.uid] = b.hrow  # humans saw it lying there: it leaves their view once nobody sees the spot

    def _mask(self, u, b):
        """CL3: a vampire the humans don't see works on a body: humans keep the row they last saw of it untouched
        (place, state); once they see the vampire at it, the truth shows. `hrow == []` (N16): humans found the
        last-seen spot empty; nothing is re-captured (the new spot shows only to one who sees the body there)."""
        if u.uid in self.seen[self.HUMANS_SIDE]:
            b.hrow = None
        elif b.hrow is None:
            b.hrow = b.row()

    def _unmask_bodies(self):
        """A human within 2 m of where humans last saw a masked body (N16: the last-seen spot, never the real body):
        a body still lying there nobody works on shows as it is (drained); a body moved off it shows gone."""
        working = {v.act[1] for v in self.units.values() if v.kind == self.VAMPIRE and v.alive and v.act is not None}
        for uid in self.bodies:
            b = self.units.get(uid)
            if b is None or not b.hrow:
                continue
            sx, sy = b.hrow[2] / 10, b.hrow[3] / 10
            if not any(h.alive and h.side == self.HUMANS_SIDE and math.hypot(h.x - sx, h.y - sy) <= FEED_R
                       for h in self.near(sx, sy, FEED_R)):
                continue
            if math.hypot(b.x - sx, b.y - sy) > 0.5:
                b.hrow = []  # gone from where they saw it; where it went, only seeing it there tells
            elif uid not in working:
                b.hrow = None

    def _expire_evidence(self):
        if self.evidence:
            self.evidence[:] = [e for e in self.evidence if e.get("until", math.inf) > self.t]

    # ------------------------------------------------------------------------------------------- acts (cto S2)
    def vampire_act(self, pid, u, t, msg):
        """attack (both sides), feed / hide / nest (vampires). Every bad case is a no-op, unknown ids included (S3)."""
        dragging = u.act is not None and u.act[0] in ("drag", "cover")
        if t == "attack":
            if dragging:
                self.drop_body(u)  # N16: claws need the hands (X drops first)
            if not self.engage(u, msg.get("tg"), msg.get("b")) and msg.get("tg") is None and msg.get("b") is None:
                self.claw_nearest(u)  # X names nothing: people first, then the building it stands at
            return
        if u.kind != self.VAMPIRE:
            return
        if t in ("wing", "sweep"):
            self.wing_press(u, t, msg.get("tg"))  # N15: never drops a body (W8: wings past the body)
            return
        if dragging:
            if t == "drop":
                self.drop_body(u)
            elif t == "feed":
                b = self.drop_body(u)  # N16: F drops the dragged body and feeds on it there
                if b is not None and not b.drained:
                    self.start_feed(u, b)
            elif t == "hide" and u.act[0] == "drag":
                self.start_cover(u)
            return  # E / N do nothing while dragging (the client's hint: "Drop the body first (V)")
        if t == "drop":
            return
        if t == "nest":
            self.pick_nest(u)
        elif t == "ritual":
            self.start_ritual(u, msg.get("tg"))  # step 8 (S2 ritual)
        elif t in ("feed", "hide"):
            b = self._body_in_reach(u, msg.get("tg"))
            if t == "feed":
                self.start_feed(u, b)
            else:
                self.start_hide(u, b)

    def _visible_to(self, u, uid):
        """uid is a unit u's side sees now (or u itself sees by a reveal): an attack / feed target must be (S2, S3)."""
        return uid in self.seen.get(u.side, ()) or uid in self.private.get(u.uid, ())

    def _body_in_reach(self, u, tg=None, kinds=None):
        if tg is not None:
            if not isinstance(tg, int) or isinstance(tg, bool) or not self._visible_to(u, tg) and \
                    not (tg in self.units and self.units[tg].side == u.side):
                return None
            b = self.units.get(tg)
            return b if self.is_body(b, kinds) and math.hypot(b.x - u.x, b.y - u.y) <= FEED_R else None
        best = None  # bodies are few (<= 40) and not in the living's grid: a plain scan
        for uid in self.bodies:
            b = self.units.get(uid)
            if not self.is_body(b, kinds) or not (self._visible_to(u, uid) or b.side == u.side):
                continue
            d = math.hypot(b.x - u.x, b.y - u.y)
            if d <= FEED_R and (best is None or d < best[0]):
                best = (d, b)
        return best[1] if best else None

    def engage(self, u, tg=None, bid=None):
        """Attack: a named target u sees (or the nearest it sees within reach), or (vampires) a building it knows."""
        f = self._f()
        if bid is not None:
            if u.side != self.VAMPIRES_SIDE or not isinstance(bid, int) or isinstance(bid, bool) or bid not in self.vknown:
                return False
            b = self.buildings.get(bid)
            if b is None or self._rect_dist(b, u.x, u.y) > MELEE_R:
                return False
            if u.kind != self.VAMPIRE and not self.batters(u, b):
                return False  # step 8: of the creatures only bears / boars, on walls / gates
            u.target, u.act = ("b", bid), None
            u.next_strike = self.t + self.strike_first(u) * f
            return True
        foes = self._foes(u)
        if tg is not None:
            if not isinstance(tg, int) or isinstance(tg, bool):
                return False
            t = next((x for x in foes if x.uid == tg), None)
            if t is None or math.hypot(t.x - u.x, t.y - u.y) > LEASH_R:
                return False
        else:
            reach = self.strike_reach(u)
            near = [x for x in foes if math.hypot(x.x - u.x, x.y - u.y) <= reach  # N5: strike reach 2 m (pike 3, N17)
                    and not self.reach_blocked(u, x)]  # N15: not through a wall or gate
            if not near:
                return False
            t = min(near, key=lambda x: math.hypot(x.x - u.x, x.y - u.y))
        if u.target != t.uid:  # cto WT2: a re-pick of the same target never resets an axe's wind-up
            u.next_strike = self.t + self.strike_first(u) * f
        u.target, u.act = t.uid, None
        return True

    def claw_nearest(self, u):
        """A person's vampire pressed X with no foe to strike: it claws the nearest solid building its side knows within
        reach. A press never breaks off a feed, a ritual or a sabotage for a wall, nor restarts the claws' wind-up."""
        if u.kind != self.VAMPIRE or u.act is not None:
            return
        near = [(self._rect_dist(b, u.x, u.y), b.bid) for b in map(self.buildings.get, self.vknown)
                if b is not None and b.solid]
        d, bid = min(near, default=(math.inf, None))
        if d <= MELEE_R and u.target != ("b", bid):
            self.engage(u, None, bid)

    def _foes(self, u):
        """Living enemies u may strike: ones it sees (humans: by `detects`, so never a concealed vampire), plus herd
        animals for a vampire (its food)."""
        out = []
        for x in self.near(u.x, u.y, LEASH_R):
            if not x.alive or x.side == u.side or x is u:
                continue
            if x.side == self.WILD_SIDE and not (u.kind == self.VAMPIRE and x.kind in (self.STAG, self.HIND)) and \
                    not (u.side == self.HUMANS_SIDE and x.kind == self.CREATURE):  # humans fight wild beasts too
                continue
            if x.post is not None:
                continue  # N15 (claws too): a posted archer stands 8 m up its tower, out of any blow's reach
            if self.sees(u, x) or self.revealed(u, x):
                out.append(x)
        return out

    def reach_blocked(self, u, t) -> bool:
        """N15 (wings and claws, no number changes): a blow never reaches a posted archer (or comes from one), nor
        goes through a solid building on the line between the two centres; a gate is open (no block) while a human
        stands in its passage (its footprint)."""
        if t.post is not None or u.post is not None:
            return True
        ax, ay, bx, by = u.x, u.y, t.x, t.y
        lx, hx, ly, hy = min(ax, bx), max(ax, bx), min(ay, by), max(ay, by)
        B, idx = REACH_BUCKET, self._bidx  # cto WT1: the <= 4 buckets the blow line's box touches, never all buildings
        for i in range(int(lx // B), int(hx // B) + 1):
            for j in range(int(ly // B), int(hy // B) + 1):
                for b in idx.get((i, j), ()):
                    if b.x0 > hx or b.x1 < lx or b.y0 > hy or b.y1 < ly or not b.solid or \
                            not _seg_hits_rect(ax, ay, bx, by, b.x0, b.y0, b.x1, b.y1):
                        continue
                    if b.kind == "gate" and self._gate_open(b):
                        continue
                    return True
        return False

    # cto WT1: buildings bucketed by REACH_BUCKET cells (kept by place / destroy / add_building), so a blow's wall check
    # reads the <= 4 buckets its <= 3 m line's box touches
    def _bkeys(self, x0, y0, x1, y1):
        B = REACH_BUCKET
        return [(i, j) for i in range(int(x0 // B), int(x1 // B) + 1) for j in range(int(y0 // B), int(y1 // B) + 1)]

    def bucket_add(self, b):
        for k in self._bkeys(b.x0, b.y0, b.x1, b.y1):
            self._bidx.setdefault(k, []).append(b)

    def bucket_remove(self, b):
        for k in self._bkeys(b.x0, b.y0, b.x1, b.y1):
            lst = self._bidx.get(k)
            if lst and b in lst:
                lst.remove(b)
                if not lst:
                    del self._bidx[k]

    def buildings_near(self, x0, y0, x1, y1):
        B, idx = REACH_BUCKET, self._bidx
        i0, i1, j0, j1 = int(x0 // B), int(x1 // B), int(y0 // B), int(y1 // B)
        if i0 == i1 and j0 == j1:
            return idx.get((i0, j0), ())
        out = []
        for i in range(i0, i1 + 1):
            for j in range(j0, j1 + 1):
                out += idx.get((i, j), ())
        return out

    def _gate_open(self, b) -> bool:
        if b.broken:
            return True  # its bar is broken: the leaves hang open
        for h in self.near(b.cx, b.cy, max(b.x1 - b.x0, b.y1 - b.y0)):
            if h.alive and h.side == self.HUMANS_SIDE and b.x0 <= h.x <= b.x1 and b.y0 <= h.y <= b.y1:
                return True
        return False

    @staticmethod
    def _rect_dist(b, x, y):
        dx = max(b.x0 - x, 0.0, x - b.x1)
        dy = max(b.y0 - y, 0.0, y - b.y1)
        return math.hypot(dx, dy)

    def start_feed(self, u, b):
        """S2 feed: vampire; a body within reach; not drained or hidden. Night: any body. Day (first 10 minutes item
        1): an animal only, the vampire and the carcass both out of the light (< T_DETECT), and not when blood is
        above max - FULL_MARGIN ("Not hungry"). A refusal tells the player why (fx feedno, the hint slot)."""
        if b is None or b.drained or b.hidden or u.act is not None:
            return False
        if not self.night():
            why = self.day_feed_no(u, b)
            if why is not None:
                if u.pid is not None:
                    self.emit("feedno", side=self.VAMPIRES_SIDE, to=u.pid, why=FEED_NO[why])
                return False
        secs = FEED[self.body_kind(b)][0] * self._f()
        u.act = ("feed", b.uid, self.t + secs)
        u.target = None
        u.mx = u.my = 0.0
        u.a = math.degrees(math.atan2(b.y - u.y, b.x - u.x))
        return True

    def day_feed_no(self, u, b):
        """Why a day feed on body b is refused (a FEED_NO key), or None when it may go ahead."""
        if self.body_kind(b) != "animal":
            return "human"
        if self.sunlit(u) or u.light >= self.T_DETECT:
            return "sun"
        if self.light_level(b.x, b.y) >= self.T_DETECT:
            return "carcass"
        if u.hp > u.max - FULL_MARGIN:
            return "full"
        return None

    def start_hide(self, u, b):
        """N16 start (H): the body is taken to be hidden (`start_grip`)."""
        return self.start_grip(u, b)

    def start_grip(self, u, b):
        """Takes a body by the grip: vampire; night; a body within reach; not hidden; hands free. It takes the body and stands
        facing it at the grip (GRIP_M from the body, the facing nearest its own bearing to the body whose spot is
        nav-walkable); the body stays where it fell (a body on a cell no path leaves first moves to the nearest
        walkable one). No walkable stand round it: no-op."""
        if b is None or not self.night() or b.hidden or u.act is not None or b.drag is not None:
            return False
        bx, by = b.x, b.y
        if not self._free_nav(bx, by, u.side):
            bx, by = self._near_walk(bx, by, 4.0)
            if not self._free_nav(bx, by, u.side):
                return False
        face0 = math.atan2(by - u.y, bx - u.x)
        for turn in GRIP_TURNS:
            a = face0 + math.radians(turn)
            vx, vy = bx - GRIP_M * math.cos(a), by - GRIP_M * math.sin(a)
            if self._free_nav(vx, vy, u.side) and self.step_ok(u, vx, vy):
                break
        else:
            return False
        u.act = ("drag", b.uid, self.t)
        u.target = None
        u.mx = u.my = 0.0
        u.x, u.y, u.a = vx, vy, math.degrees(a) % 360.0
        u.drag_v = 0.0
        self._mask(u, b)  # K1/CL3 first: humans who don't see the vampire keep the body where it lay (no move shown)
        self._grip(u, b)
        b.drag = u.uid
        u.state = DRAGGING
        return True

    def _grip(self, u, b):
        """The F6 anchor: body at the vampire + GRIP_M along the vampire's facing, its own facing back at the hands."""
        r = math.radians(u.a)
        b.x, b.y = u.x + GRIP_M * math.cos(r), u.y + GRIP_M * math.sin(r)
        b.a = (u.a + 180.0) % 360.0

    def _drag_tick(self, u, b, dt, f):
        """N16 steer: the move input (u.mx, u.my) walks the vampire backward with the body at DRAG_SPEED (x f). It
        turns toward facing away from the move (at most DRAG_TURN_DPS, only onto a walkable grip spot), then steps,
        sliding along a wall like _move; vampire and body both stay on nav-walkable cells (_free_nav), the young
        vampire out of the sun. A blocked step just doesn't move: the next input can steer another way."""
        u.drag_v = 0.0
        if not (u.mx or u.my):
            return
        want = math.degrees(math.atan2(-u.my, -u.mx))
        da = ((want - u.a + 540.0) % 360.0) - 180.0
        lim = DRAG_TURN_DPS * dt / f
        na = u.a + max(-lim, min(lim, da))
        r = math.radians(na)
        if self._free_nav(u.x + GRIP_M * math.cos(r), u.y + GRIP_M * math.sin(r), u.side):
            u.a = na % 360.0
            self._grip(u, b)
        r = math.radians(u.a)
        ox, oy = GRIP_M * math.cos(r), GRIP_M * math.sin(r)
        step = DRAG_SPEED / f * dt
        sx, sy = u.mx * step, u.my * step
        for dx, dy in ((sx, sy), (sx, 0.0), (0.0, sy)):
            if not (dx or dy):
                continue
            nx, ny = u.x + dx, u.y + dy
            if self._free_nav(nx, ny, u.side) and self._free_nav(nx + ox, ny + oy, u.side) and \
                    self.step_ok(u, nx, ny):
                u.x, u.y = nx, ny
                self._grip(u, b)
                u.drag_v = math.hypot(dx, dy) / dt if dt > 0 else 0.0
                return

    def drag_dist(self, b):
        """How far the body lies from where it fell (N16: H covers from COVER_MIN_M)."""
        fx, fy = b.body if b.body else (b.x, b.y)
        return math.hypot(b.x - fx, b.y - fy)

    def start_cover(self, u):
        """N16 cover (H while dragging): only with the body >= 3 m from its fall spot; 3 s standing still."""
        if u.act is None or u.act[0] != "drag":
            return False
        b = self.units.get(u.act[1])
        if b is None or self.drag_dist(b) < COVER_MIN_M - 1e-6:
            return False
        u.act = ("cover", b.uid, self.t + HIDE_COVER_S * self._f())
        u.cover_in = (u.mx, u.my)  # a held key doesn't break it; a new one does (fang.command)
        u.mx = u.my = 0.0
        u.drag_v = 0.0
        u.state = COVERING
        b.state = SINKING_DRAINED if b.drained else SINKING
        return True

    def resume_drag(self, u):
        """N16: a move key during the cover stops it (not hidden) and the vampire drags again."""
        b = self.units.get(u.act[1])
        if b is not None:
            b.state = DRAINED if b.drained else 4
        u.act = ("drag", u.act[1], self.t)
        u.state = DRAGGING

    def drop_body(self, u):
        """N16 drop (V; also X, F, dawn, death, a bot's break-off): the body stays where it lies, not hidden. Moved, its
        evidence moves with it as a new piece (a human who knew the old spot learns nothing of the new one), the
        bearing recomputed from here to the nest at the kill, the same +-20 degree per-body offset."""
        if u.act is None or u.act[0] not in ("drag", "cover"):
            return None
        b = self.units.get(u.act[1])
        u.act = None
        u.drag_v = 0.0
        if u.state in (DRAGGING, COVERING):
            u.state = 0
        if b is None:
            return None
        b.drag = None
        if b.state in (SINKING, SINKING_DRAINED):
            b.state = DRAINED if b.drained else 4
        old = next((e for e in self.evidence if e.get("b") == b.uid), None)
        if old is not None and math.hypot(old["x"] - b.x, old["y"] - b.y) > 0.05:
            self.evidence.remove(old)
            self.add_evidence(b.x, b.y, old["k"])
            e = self.evidence[-1]
            for k in ("b", "v", "until", "nest"):
                if k in old:
                    e[k] = old[k]
            if "nest" in old:
                nx, ny = old["nest"]
                e["dir"] = fang_creatures.evidence_dir(math.degrees(math.atan2(ny - b.y, nx - b.x)), b.uid)
            elif "dir" in old:
                e["dir"] = old["dir"]
        return b

    def pick_nest(self, u):
        """S2 nest pick: a map nest spot (shaded all day: the validator) within reach, not another vampire's; one per
        vampire (the new one replaces the old)."""
        best = None
        for a in self.m["nest_areas"]:
            for s in a["spots"]:
                d = math.hypot(s["x"] - u.x, s["y"] - u.y)
                if d <= NEST_PICK_R and (best is None or d < best[0]):
                    best = (d, s, a["name"])
        if best is None:
            return False
        _, s, name = best
        if self.burnt_at(s["x"], s["y"]):  # no nest until dusk; the page's own words for it, as an answer it shows
            self.learn_fires(u, s["x"], s["y"])
            if u.pid is not None:
                self.emit("feedno", side=self.VAMPIRES_SIDE, to=u.pid, why=NEST_BURNT)
            return False
        if not self.shaded(s["x"], s["y"]):
            return False
        for o in self.units.values():
            if o is not u and o.kind == self.VAMPIRE and o.alive and o.nest and \
                    math.hypot(o.nest[0] - s["x"], o.nest[1] - s["y"]) < 0.5:
                return False
        u.nest = (float(s["x"]), float(s["y"]), name)
        if u.pid is not None:
            self.emit("nest", side=self.VAMPIRES_SIDE, to=u.pid, n=name)
        return True

    def cancel_act(self, u):
        """A move by the player breaks a feed or a hide (the body stays where it got to)."""
        if u.act is not None and u.act[0] == "ritual":
            self.break_ritual(u)  # step 8: moving rolls on the share of the channel done
            return
        if u.act is not None and u.act[0] == "burn":
            u.act = None  # step 9: walking off or a blow breaks the burn (the wood is spent)
            return
        if u.act is not None and u.act[0] == "sabotage":
            self.sabotage_stop(u)
            return
        if u.act is not None and u.act[0] in ("drag", "cover"):
            self.drop_body(u)  # N16: a break-off drops the body where it lies
            return
        if u.act is not None:
            u.act = None

    # ------------------------------------------------------------------------------------------- N15 wings
    def facing(self, u) -> float:
        """N15 facing (degrees): toward the held body while feeding, dragging or covering; else toward the claw target;
        else the last move direction (u.a, set by the move); else unchanged."""
        act, tg = u.act, u.target
        if act is not None and act[0] in ("feed", "drag", "cover"):
            b = self.units.get(act[1])
            if b is not None and (b.x != u.x or b.y != u.y):
                return math.degrees(math.atan2(b.y - u.y, b.x - u.x))
        elif isinstance(tg, int) and not isinstance(tg, bool):
            t = self.units.get(tg)
            if t is not None and t.alive and (t.x != u.x or t.y != u.y):
                return math.degrees(math.atan2(t.y - u.y, t.x - u.x))
        elif isinstance(tg, tuple):
            b = self.buildings.get(tg[1])
            if b is not None:
                return math.degrees(math.atan2(b.cy - u.y, b.cx - u.x))
        return u.a

    def channelling(self, u) -> bool:
        return u.act is not None and u.act[0] in CHANNELS

    def claws_busy(self, u) -> bool:
        """A living claw target (a unit) or a building it batters: the guard is off (N15, not a fight buff)."""
        tg = u.target
        if isinstance(tg, tuple):
            return tg[1] in self.buildings
        t = self.units.get(tg) if tg is not None else None
        return t is not None and t.alive

    def guard_on(self, v) -> bool:
        """The wing guard is up (every condition but the blow's own: rear arc, melee, the roll)."""
        return self.wings and v.kind == self.VAMPIRE and v.alive and v.level >= WING_LEVEL and \
            v.state != SLEEPING and not self.channelling(v) and not self.claws_busy(v) and self.t >= v.guard_t

    def _wing_no(self, u, why):
        if u.pid is not None:
            self.emit("wingno", side=self.VAMPIRES_SIDE, to=u.pid, why=WING_NO[why])  # the hint slot (to you only)
        return False

    def wing_foes(self, u, arc=False):
        """Foes a wing may hit now: `_foes` (seen / revealed humans, herd animals; never a posted archer, an own
        creature or a building) within WING_R, not through a wall or shut gate; `arc`: in the 180 degree front arc."""
        out = []
        face = self.facing(u) if arc else 0.0
        for x in self._foes(u):
            dx, dy = x.x - u.x, x.y - u.y
            if dx * dx + dy * dy > WING_R * WING_R:
                continue
            if arc and (dx or dy) and abs(_ang(math.degrees(math.atan2(dy, dx)) - face)) > WING_ARC:
                continue
            if not self.reach_blocked(u, x):
                out.append(x)
        return out

    def wing_press(self, u, t, tg=None) -> bool:
        """Q (wing strike) / G (wing sweep), N15. Every press that does nothing starts no cooldown: dead, asleep, wings
        off, below L7 (hint), channelling (hint), hands on a body (hint, until W8), cooling, nothing in reach (hint), a
        spoofed target (silent). A good press: cooldown from now, the hit lands WING_LAND_S later (x f)."""
        if not self.wings or u.kind != self.VAMPIRE or not u.alive or u.state == SLEEPING:
            return False
        if u.level < WING_LEVEL:
            return self._wing_no(u, "level")
        if self.channelling(u):
            return self._wing_no(u, "channel")
        if u.act is not None and u.act[0] == "drag":
            return self._wing_no(u, "busy")
        if self.t < (u.wing_next if t == "wing" else u.sweep_next):
            return False
        uid = None
        if t == "wing":
            near = self.wing_foes(u)
            if tg is not None:
                if not isinstance(tg, int) or isinstance(tg, bool):
                    return False
                hit = next((x for x in near if x.uid == tg), None)
                if hit is None:
                    return False  # spoofed, unseen or out of reach: silent (S2)
            else:
                if not near:
                    return self._wing_no(u, "reach")
                ctg = u.target if isinstance(u.target, int) else None
                hit = next((x for x in near if x.uid == ctg), None) or \
                    min(near, key=lambda x: (x.x - u.x) ** 2 + (x.y - u.y) ** 2)
            uid = hit.uid
        elif not self.wing_foes(u, arc=True):
            return self._wing_no(u, "reach")
        f = self._f()
        if t == "wing":
            u.wing_next = self.t + WING_CD["wing"] * f
        else:
            u.sweep_next = self.t + WING_CD["sweep"] * f
        u.wing_due.append((self.t + WING_LAND_S * f, t, uid))
        u.wing_state, u.wing_end = (WING_STRIKE if t == "wing" else WING_SWEEP), self.t + WING_SHOW_S * f
        return True

    def _wing_land(self, u):
        """The hits due now: a strike on its foe if still a foe in reach, a sweep on every foe in the arc now. Each
        through hurt() (reveal to the one hit, count, kill credit, dmg_log, burn break; a sword's x0.85)."""
        due = [d for d in u.wing_due if d[0] <= self.t]
        if not due:
            return
        u.wing_due = [d for d in u.wing_due if d[0] > self.t]
        if self.channelling(u) or u.state == SLEEPING:
            return
        for _t, kind, uid in due:
            if kind == "wing":
                x = self.units.get(uid)
                hits = [x] if x is not None and x in self.wing_foes(u) else []
            else:
                hits = self.wing_foes(u, arc=True)
            for x in hits:
                if not x.alive:
                    continue
                self.hurt(x, WING_HIT * self.strike_dmg(u), u)
                if not x.alive:
                    u.wing_kills += 1
            if not u.alive:
                return

    def _wing_tick(self, u):
        """Hits due, and the wing clip state in the row (only over idle / moving / attacking)."""
        if u.wing_due:
            self._wing_land(u)
        if self.t < u.wing_end:
            if u.state < 10 or u.state in WING_STATES:
                u.state = u.wing_state
        elif u.state in WING_STATES:
            u.state = 0

    def _guard_turns(self, v, by) -> bool:
        """N15 hurt() step (1): a melee blow on v from its rear arc while the guard is up; the roll last (seeded match
        RNG, drawn only when every other condition holds)."""
        if not self.guard_on(v) or by.post is not None:
            return False
        dx, dy = by.x - v.x, by.y - v.y
        if not (dx or dy) or abs(_ang(math.degrees(math.atan2(dy, dx)) - self.facing(v))) <= GUARD_REAR:
            return False
        return self.rng.random() < GUARD_P

    def _parry(self, v, by):
        """A turned blow: 0 damage and nothing else (block only: no count_hit, on_hurt, burn break or reveal)."""
        f = self._f()
        v.guard_t = self.t + GUARD_REST_S * f
        v.parried += 1
        rel = _ang(math.degrees(math.atan2(by.y - v.y, by.x - v.x)) - self.facing(v))
        v.wing_state, v.wing_end = (WING_GUARD_L if rel > 0 else WING_GUARD_R), self.t + WING_SHOW_S * f
        if self.dmg_log is not None:
            self.dmg_log.append((self.t, by.uid, by.kind, getattr(by, "post", None) is not None, v.uid, 0.0))
        if v.pid is not None:
            self.emit("parry", side=self.VAMPIRES_SIDE, to=v.pid, n=self._blow_name(by))
        if v.uid in self.seen.get(self.HUMANS_SIDE, ()):  # K1: the attacker's player learns it only seeing the vampire
            lead = by if by.kind == self.HERO else self.units.get(by.leader) if by.leader is not None else None
            if lead is not None and lead.pid is not None and lead.side == self.HUMANS_SIDE:
                self.emit("parried", side=self.HUMANS_SIDE, to=lead.pid)

    def _blow_name(self, by):
        if by.kind == self.HERO:
            return self.names.get(by.pid, "a hero")
        if by.kind == self.CREATURE:
            return f"the {by.sub}"
        if by.side == self.HUMANS_SIDE:
            return self.name_of(by.uid)
        return "a foe"

    def wing_me(self, me):
        """The own vampire's wing tiles (HUD): seconds until strike and sweep are ready, and the guard up (1) or not."""
        return [round(max(0.0, me.wing_next - self.t), 1), round(max(0.0, me.sweep_next - self.t), 1),
                int(self.guard_on(me))]

    def wing_note(self) -> str:
        """The vampires' summary note: wing kills, blows turned (N15)."""
        vs = [u for u in self.units.values() if u.kind == self.VAMPIRE and u.pid is not None]
        k, p = sum(u.wing_kills for u in vs), sum(u.parried for u in vs)
        return (f" · {k} taken with your wings" if k else "") + \
            (f" · {p} blow{'s' if p != 1 else ''} turned by your wings" if p else "")

    def wing_coach(self) -> list:
        """The humans' coach line when the wings turned >= 2 blows (N15)."""
        p = sum(u.parried for u in self.units.values() if u.kind == self.VAMPIRE)
        return [f"{p} blows from behind were turned by its wings"] if p >= 2 else []

    # ------------------------------------------------------------------------------------------- the tick
    def vampire_step(self, dt):
        """After the sight pass and the sun rules: blood, sun damage, channels, strikes, sleep, villager melee."""
        f = self._f()
        day = self._sun_up()
        for u in list(self.units.values()):
            if not u.alive:
                continue
            if u.kind == self.VAMPIRE:
                self._blood(u, dt, f, day)
                if not u.alive:
                    continue
                self._channel(u, dt, f)
                u.stage = wing_stage(u.level, self.wings)  # N15: the look (S1 everywhere while the wings are off)
                if self.wings:
                    self._wing_tick(u)  # N15: stage, wing hits due, the wing clip state
                    if not u.alive:
                        continue
            elif u.act is not None and u.act[0] == "burn":
                self.burn_tick(u)  # step 9 (N9): a hero burning a nest
            elif u.side == self.HUMANS_SIDE and u.kind in (self.VILLAGER, self.SOLDIER) and u.target is None and \
                    (self.tick_no + u.uid) % 5 == 0:
                self._villager_melee(u)
            if u.target is not None:
                self._strike(u, f)
        self._trim_bodies()
        self._expire_evidence()
        if self.tick_no % 5 == 0:
            self.village_recall()
        if self.tick_no % 5 == 0 and self.bodies:
            self._unmask_bodies()

    def _blood(self, u, dt, f, day):
        # the sun (N6): the burnable seconds fang_sunrules counted this tick (young vampires only past the grace)
        exposure = u.burn - u.burn_seen
        u.burn_seen = u.burn
        if exposure > 0:
            t0 = u.sun_t
            u.sun_t += exposure
            u.shade_t = 0.0
            dmg = sun_damage(max(1, u.level), t0, u.sun_t, f)
            if u.hp - dmg <= 0:
                self.kill(u.uid, cause="burned")
                self.emit("vdeath", side=self.VAMPIRES_SIDE, c="burned")
                return
            u.hp -= dmg
        else:
            u.shade_t += dt
            if u.shade_t >= SUN_RESET_S * f:
                u.sun_t = 0.0
        # blood drain (N6)
        asleep = u.state == SLEEPING
        if u.hp > 0:
            u.hp = max(0.0, u.hp - (DRAIN_ASLEEP if asleep else DRAIN_AWAKE) * dt / f)
        u.mult = STARVE_SPEED if u.hp <= 0 else 1.0
        # sleep by day at its nest, standing still with nothing to do
        if day and u.nest and not (u.mx or u.my) and u.act is None and u.target is None and u.retreat is None and \
                math.hypot(u.nest[0] - u.x, u.nest[1] - u.y) <= NEST_R and not self.nest_burnt(u) and not (u.waker is not None and self.raider_near(u)):
            u.state = SLEEPING
        elif u.state == SLEEPING:
            u.state = 0

    def _channel(self, u, dt, f):
        if u.act is None:
            return
        if u.act[0] == "ritual":
            self.ritual_tick(u)  # step 8
            return
        if u.act[0] == "sabotage":
            self.sabotage_tick(u)
            return
        kind, buid = u.act[0], u.act[1]
        b = self.units.get(buid)
        if b is None or b.hidden or b.alive:
            u.act, u.state, u.drag_v = None, 0, 0.0  # no feeding or dragging pose without a body
            return
        if kind != "drag":
            u.mx = u.my = 0.0
        self._mask(u, b)
        if kind == "feed":
            u.state = FEEDING
            if self.t >= u.act[2]:
                secs, gain, xp = FEED[self.body_kind(b)]
                b.drained, b.state = True, DRAINED
                if self.body_kind(b) == "animal":
                    self._evidence_for(b, u)  # a drained carcass is evidence (a human body already is, from the kill)
                u.hp = min(u.max, u.hp + gain)
                u.xp += xp
                u.act = None
                u.state = 0
                lv = min(MAX_LEVEL, level_for_xp(u.xp))
                if lv > u.level:
                    old = u.max
                    u.level = lv
                    u.max = self.vampire_max(lv)
                    u.hp += u.max - old
                if u.pid is not None:
                    self.emit("fed", side=self.VAMPIRES_SIDE, to=u.pid, g=gain, h=int(self.body_kind(b) == "human"),
                              lv=u.level)
        elif kind == "drag":
            u.state = DRAGGING
            self._drag_tick(u, b, dt, f)  # the move input steers it (N16); _move leaves a dragging vampire alone
        elif kind == "cover":
            u.mx = u.my = 0.0
            u.state = COVERING
            if self.t >= u.act[2]:
                b.drag = None
                self._remove_body(b)
                u.act = None
                u.state = 0
                if u.pid is not None:
                    self.emit("hidden", side=self.VAMPIRES_SIDE, to=u.pid)

    def _strike(self, u, f):
        tg = u.target
        if isinstance(tg, tuple):  # a building (vampires: x0.25)
            b = self.buildings.get(tg[1])
            if b is None or not b.solid or self._rect_dist(b, u.x, u.y) > LEASH_R:  # a ghost site can't be hit (N4)
                u.target = None
                return
            if self._rect_dist(b, u.x, u.y) > MELEE_R:
                if u.kind == self.VAMPIRE and u.pid is not None and u.pid not in self.bots:
                    u.target = None  # a person walked off: the claws never start again without a new press
                return
            if self.t >= u.next_strike:
                if self.aim_stops_blow(u, None):  # VB1 item 1b
                    u.target = None
                    return
                u.next_strike = self.t + self.strike_every(u) * f
                u.strike_end = self.t + 0.6 * f
                u.a = math.degrees(math.atan2(b.cy - u.y, b.cx - u.x))
                b.hp -= self.strike_dmg(u) * self.building_mult(u)  # vampires x0.25, bear x1.0, boar x1.5 (N5)
                b.struck_t = self.t  # RP-R11: no repair for 10 s
                self.emit("bhit", b=b.bid, a=u.uid)  # step 8 re-check: the wall shakes (art: a shake only), K1 in fx_visible
                self.note_contact(u, b.cx, b.cy)  # step 11: the contact metric
                if u.kind == self.CREATURE:
                    self.on_beast_blow(u)  # N17 Hard bots: the first creature blow on a wall calls for pikes (event)
                if b.hp <= 0:
                    self.log_broken(b, u)  # step 9: the results story
                    self.night_note_broken(b, u)  # step 11: the night's lines
                    self.note_broken(b)  # first 10 minutes item 3: the humans' coach
                    self.destroy_building(b.bid)
                    u.target = None
            if self.t < getattr(u, "strike_end", 0):
                u.state = ATTACKING
            return
        t = self.units.get(tg)
        ai = u.pid is None or u.pid in self.bots or u.kind == self.CREATURE  # creatures close in by themselves
        hero_bot = ai and u.kind == self.HERO  # step 5 (game-designer): keeps its target till it dies or is unseen
        if t is None or not t.alive or (not hero_bot and math.hypot(t.x - u.x, t.y - u.y) > LEASH_R) or \
                not (self.sees(u, t) or self.revealed(u, t)) or \
                (ai and u.kind == self.VAMPIRE and tg not in self.bot_live(u)):  # VB-R1: a bot never follows what a
            u.target = None                                                     # wall or a rock hides from it
            u.detour = None
            if u.state == ATTACKING:
                u.state = 0
            return
        d = math.hypot(t.x - u.x, t.y - u.y)
        if hero_bot and getattr(u, "detour", None) == tg and self.t < u.next_strike:
            self._goto(u, t.x, t.y, repath=1.0)  # a wall between: walk round it (rechecked every DETOUR_S)
            return
        reach = self.strike_reach(u)
        stop = self.strike_stop(u)
        if d > stop:
            if ai and not (u.kind == self.VAMPIRE and self.holds_nest(u, t.x, t.y)):
                dx, dy = t.x - u.x, t.y - u.y  # AI and bots close in (a pike to 2.8 m); a player closes in with WASD
                u.mx, u.my = dx / d, dy / d
            elif ai:
                u.mx = u.my = 0.0  # N9: a vampire in its nest by day never follows a foe out of the shade
            if d > reach:
                return
        elif ai:
            u.mx = u.my = 0.0
        if self.t >= u.next_strike:
            # cto WT1: the wall check runs only on the blow tick (a posted archer, or a wall / shut gate between: N15)
            every = self.strike_every(u)
            u.next_strike = self.t + every * f
            if self.reach_blocked(u, t):
                if hero_bot:  # step 5: never gives the target up for a wall; walks round it and looks again
                    u.next_strike = self.t + DETOUR_S * f
                    u.detour = tg
                    self._goto(u, t.x, t.y, repath=1.0)
                    return
                if ai:
                    u.target = None  # bots and beasts give it up and pick again (never claw at the wall)
                    u.mx = u.my = 0.0
                    if u.state == ATTACKING:
                        u.state = 0
                return
            if self.aim_stops_blow(u, t):  # VB1 item 1b: the coven's bots have enough for tonight
                u.target = u.prey = None
                u.mx = u.my = 0.0
                if u.state == ATTACKING:
                    u.state = 0
                return
            if getattr(u, "detour", None) is not None:
                u.detour, u.path, u.dest = None, [], None
            u.strike_end = self.t + self.strike_window(u) * f
            u.a = math.degrees(math.atan2(t.y - u.y, t.x - u.x))
            self.hurt(t, self.blow_dmg(u, t), u)
        if self.t < getattr(u, "strike_end", 0) and u.state < 10:
            u.state = ATTACKING

    def strike_window(self, u):
        """Seconds u shows ATTACKING after a blow: a soldier's weapon window (N17 clip), else 0.6."""
        return fang_village.WEAPONS[u.w or "bow"]["window"] if u.kind == self.SOLDIER else 0.6

    def hurt(self, t, dmg, by, ranged=False):
        """Damage `t` by `dmg` from unit `by`: a vampire's hit reveals it to the one it hits (CL2). N15: a melee blow
        (not `ranged`: arrows) from an L7+ vampire's rear arc may be turned by its wing guard first (block only)."""
        if t.kind == self.VAMPIRE and by is not None and not ranged and self.wings and self._guard_turns(t, by):
            self._parry(t, by)
            return
        if by is not None and by.kind == self.VAMPIRE:
            self.on_vampire_hit(by, t)
        if by is not None and t.side == self.HUMANS_SIDE and by.kind in (self.VAMPIRE, self.CREATURE):
            self.note_contact(by, t.x, t.y)  # step 11: the contact metric
        if t.kind == self.SOLDIER and by is not None and by.kind in (self.VAMPIRE, self.CREATURE):
            dmg *= fang_village.WEAPONS[t.w or "bow"]["guard"]  # N17: a sword takes x0.85 from claws and bites
        if t.kind == self.VAMPIRE and by is not None and by.uid in self.guards and by.w == "sword":
            self.huddle_hits += 1  # N17 summary: the swords held the huddle
        if t.kind == self.VAMPIRE and by is not None and by.kind in (self.SOLDIER, self.HERO):
            self.count_hit(t, ranged)
        if t.kind == self.VAMPIRE and by is not None and by.kind in (self.VILLAGER, self.SOLDIER, self.HERO):
            t.struck[by.uid] = self.t  # step 38: by day its bot answers him (`day_answer`)
        if by is not None and not ranged:
            self.fought(by, t)  # VS-R2: a blow that landed (an arrow counted as it was loosed)
        if t.act is not None and t.act[0] == "burn":
            t.act = None  # step 9: a blow breaks a nest burn
        dmg = self.on_hurt(t, by, dmg)  # step 8: nest raids (x0.5, wake), a broken ritual, beasts answer a blow
        if dmg > 0 and t.act is not None and t.act[0] == "sabotage":
            self.sabotage_stop(t)  # RP-R14: any hit that does damage; the next try starts over
        t.hp -= dmg
        if t.kind == self.VAMPIRE:
            self.feint_hurt(t, dmg)  # step 11: blood lost to a feint (the test reads it; the brief says 0)
        if self.dmg_log is not None and by is not None:  # step 10 B1 (verify8 only)
            self.dmg_log.append((self.t, by.uid, by.kind, getattr(by, "post", None) is not None, t.uid, dmg))
        if ranged and by is not None:
            self.shot_note(t, by, dmg)  # first 10 minutes item 2: the arrow read (player vampires only)
        if t.hp <= 0:
            self._kill_ranged = ranged
            self.kill(t.uid, by=by.uid if by is not None else None)
            self._kill_ranged = False
            if t.kind == self.VAMPIRE:
                self.emit("vdeath", side=self.VAMPIRES_SIDE, c="slain")

    def count_hit(self, v, ranged=False):
        """A strike (blow or arrow) from a soldier or hero on vampire v: N12 bots break off after 2 recent ones; on a
        visit (VB1 item 4) only the blows count, arrows already cost blood."""
        if self.t - v.last_hit > HIT_FORGET_S * self._f():
            v.hits_taken = v.blows_taken = 0
        v.hits_taken, v.last_hit = v.hits_taken + 1, self.t
        v.blows_taken += not ranged

    def _villager_melee(self, u):
        """An AI worker or soldier strikes a vampire it sees (or that struck it) within reach (N5 melee); a soldier
        standing guard at a lit bot-village huddle closes in on one within the 8 m leash (N12 review: 2 soldiers + hero
        in melee, 20 dps). N17: a bowman never melees (it keeps shooting); a pike strikes from 3 m; a Hard bot's pikes
        (`closers`) close in on beasts within the 8 m leash."""
        if u.kind == self.SOLDIER and (u.w or "bow") == "bow":
            return
        reach = self.strike_reach(u)
        guard, closer = u.uid in self.guards, u.kind == self.SOLDIER and u.uid in self.closers
        r = LEASH_R if guard or closer else reach
        for v in self.near(u.x, u.y, r):
            foe = v.kind == self.VAMPIRE or (v.kind == self.CREATURE and (v.side == self.VAMPIRES_SIDE or v.target is not None))
            lim = r if guard or (closer and v.kind == self.CREATURE) else reach
            if v.alive and foe and math.hypot(v.x - u.x, v.y - u.y) <= lim and not self.leaves_beast(u, v) and \
                    (self.sees(u, v) or self.revealed(u, v)):
                u.target = v.uid
                u.next_strike = self.t + self.strike_first(u) * self._f()
                return

    def leaves_beast(self, u, v) -> bool:
        """VB4, "After the last count" b: beside a person a worker starts no fight with a bear or boar by day; he strikes
        one that has a target, like a wild one. Whoever follows a person's hero fights at his side as before."""
        if u.kind != self.VILLAGER or v.kind != self.CREATURE or v.sub not in ("bear", "boar") or v.target is not None or \
                self.night() or not self.beside_person():
            return False
        lead = self.units.get(u.leader) if u.leader is not None else None
        return lead is None or lead.pid is None or lead.pid in self.bots

    def at_dawn_starve(self):
        """N6: a vampire still at 0 blood at dawn dies (the summary says starved)."""
        for u in list(self.units.values()):
            if u.alive and u.kind == self.VAMPIRE and u.hp <= 0:
                self.kill(u.uid, cause="starved")
                self.emit("vdeath", side=self.VAMPIRES_SIDE, c="starved")

    # ------------------------------------------------------------------------------------------- view helpers
    def body_row(self, b, viewer_side):
        """A body's row; in a human view a body an unseen vampire worked on is the one they last saw (CL3, art 6.3)."""
        if viewer_side == self.HUMANS_SIDE and b.hrow:
            return list(b.hrow)
        return b.row()

    def drag_rows(self, rows_uids, viewer_side):
        """F6 anchor: [vampire uid, body uid, actual drag speed in m per game second x 10] for every drag whose
        vampire and true body row this view shows (K1: a masked body is not tied to a vampire the viewer can't see)."""
        out = []
        for v in self.units.values():
            if v.kind != self.VAMPIRE or not v.alive or v.act is None or v.act[0] != "drag" or v.uid not in rows_uids:
                continue
            b = self.units.get(v.act[1])
            if b is None or b.uid not in rows_uids or (viewer_side == self.HUMANS_SIDE and b.hrow):
                continue
            out.append([v.uid, b.uid, round(v.drag_v * 10)])
        return out

    def ghost_rows(self):
        """Human views: bodies hidden unseen, still lying where the humans see them (CL3)."""
        return [x for r in self.ghosts.values() for x in r]

    def _side_sees_spot(self, grid, side, x, y):
        r = self.sight_range(side, self.torch_light(x, y) >= self.T_DETECT)
        n = int(r // self.GRID) + 1
        cx, cy = int(x // self.GRID), int(y // self.GRID)
        for i in range(cx - n, cx + n + 1):
            for j in range(cy - n, cy + n + 1):
                for v in grid.get((i, j), ()):
                    if v.side == side and (v.x - x) ** 2 + (v.y - y) ** 2 <= r * r:
                        return True
        return False

    def bodies_seen(self, grid):
        """Bodies each side sees this pass: within its sight range of a living unit (lit range in a pool). Humans
        look for a masked body where they last saw it (CL3); a ghost goes once no human sees its spot."""
        out = {self.HUMANS_SIDE: set(), self.VAMPIRES_SIDE: set()}
        for uid in self.bodies:
            b = self.units.get(uid)
            if b is None or b.hidden:
                continue
            for side in out:
                x, y = (b.hrow[2] / 10, b.hrow[3] / 10) if side == self.HUMANS_SIDE and b.hrow else (b.x, b.y)
                if b.side == side or self._side_sees_spot(grid, side, x, y):
                    out[side].add(uid)
        for uid, r in list(self.ghosts.items()):
            if not self._side_sees_spot(grid, self.HUMANS_SIDE, r[2] / 10, r[3] / 10):
                del self.ghosts[uid]
        return out

    def vampire_me(self, me):
        """The own vampire's HUD values (blood = hp, level, XP to next, nest, act)."""
        nxt = XP_FOR.get(me.level + 1)
        prev = XP_FOR.get(me.level, 0)
        out = {"xp": me.xp - prev if nxt else 0, "xp_need": (nxt - prev) if nxt else 0,
               "starving": me.alive and me.hp <= 0, "sun_t": round(me.sun_t, 1)}
        if me.nest:
            out["nest"] = [round(me.nest[0], 1), round(me.nest[1], 1), me.nest[2]]
        if me.act is not None:
            out["act"] = me.act[0]
            if me.act[0] in ("drag", "cover"):
                b = self.units.get(me.act[1])
                if b is not None:  # N16 HUD: [body uid, metres from where it fell x 10]; H covers from 30
                    out["drag"] = [b.uid, round(self.drag_dist(b) * 10)]
        if self.wings:
            out["wings"] = self.wing_me(me)  # N15: the Q / G / guard tiles (cooling, guard up)
        return out

    def sun_rows(self, seen):
        """Flat [uid, sun seconds x 10] for vampires burning that this viewer sees (smoke + burn layer, art 6.2)."""
        out = []
        for u in self.units.values():
            if u.alive and u.kind == self.VAMPIRE and u.sun_t > 0 and u.shade_t < 0.05 and (u.uid in seen):
                out += [u.uid, round(u.sun_t * 10)]
        return out

    # ------------------------------------------------------------------------------------------- bots (step 6 minimal)
    def _mem(self, u):
        m = self.memory.get(u.uid)
        if m is None:
            m = self.memory[u.uid] = Sightings(forget=6.0)
        return m

    def _dps_of(self, x, known=None):
        """N12/N17 threat weight of one human: a soldier by the weapon code the bot last saw on him (cto WK1: read from
        its own knowledge, never the live unit's weapon), hero 8, worker 3."""
        if x.kind == self.SOLDIER:
            e = known.get(x.uid) if known is not None else self._vampire_side_saw(x.uid)
            return THREAT_W.get(e.get("c") if e else None, THREAT_SOLDIER)
        return {self.HERO: DPS["hero"], self.VILLAGER: DPS["worker"]}.get(x.kind, 0.0)

    def _vampire_side_saw(self, uid):
        """The newest sighting of uid in the vampire players' own stores (no bot named: tests, the checked engage)."""
        best = None
        for pid, puid in self.by_pid.items():
            p = self.units.get(puid)
            if p is None or p.side != self.VAMPIRES_SIDE:
                continue
            for e in (self.knowledge(pid).seen.get(uid), self.memory.get(puid) and self.memory[puid].seen.get(uid)):
                if e and "c" in e and (best is None or e["t"] > best["t"]):
                    best = e
        return best

    def _seen_humans(self, seen=None):
        """The living humans the vampires' side (or a bot's own K1 `seen`) sees now (fair perception)."""
        out = []
        for uid in (self.seen[self.VAMPIRES_SIDE] if seen is None else seen):
            x = self.units.get(uid)
            if x is not None and x.alive and x.side == self.HUMANS_SIDE:
                out.append(x)
        return out

    def bot_threat(self, prey, px=None, py=None, humans=None, bot=None):
        """N12: the summed threat of every human the bot's side sees within THREAT_R of the prey, the prey left out
        (N17 weights from what `bot` last saw: its own memory)."""
        px = prey.x if px is None else px
        py = prey.y if py is None else py
        known = self._mem(bot).seen if bot is not None else None
        return sum(self._dps_of(h, known) for h in (self._seen_humans() if humans is None else humans)
                   if h is not prey and math.hypot(h.x - px, h.y - py) <= THREAT_R)

    def bot_affords(self, u, threat):
        """N12: engage only if threat x 6 s <= 0.5 x current blood."""
        return threat * THREAT_S <= THREAT_SHARE * max(0.0, u.hp)

    def _flee_spot(self, u, humans):
        """The nearest dark (outside every lit pool its side knows, VB-R1) or shaded (by day) walkable spot >=
        FLEE_CLEAR from every human the bot sees; failing that, 20 m straight away from them. Never past the edge
        of the map (VB2a: no way leads there, and the bot stood at the edge for the rest of its night)."""
        best = None
        x0, y0, x1, y1 = self.m["play"]

        def spot(x, y):
            return self._walkable(min(max(x, x0 + 3), x1 - 3), min(max(y, y0 + 3), y1 - 3))
        for r in (10.0, 15.0, 20.0, 25.0, 30.0):
            for i in range(12):
                a = i * math.pi / 6
                x, y = spot(u.x + r * math.cos(a), u.y + r * math.sin(a))
                if self.bot_light(x, y) >= self.T_DETECT or (not self.night() and not self.shaded_known(u, x, y)):
                    continue
                if any(math.hypot(h.x - x, h.y - y) < FLEE_CLEAR for h in humans):
                    continue
                d = math.hypot(x - u.x, y - u.y)
                if best is None or d < best[0]:
                    best = (d, x, y)
            if best is not None:
                return best[1:]
        if not humans:
            return u.x, u.y
        cx = sum(h.x for h in humans) / len(humans)
        cy = sum(h.y for h in humans) / len(humans)
        d = math.hypot(u.x - cx, u.y - cy) or 1.0
        return spot(u.x + 20 * (u.x - cx) / d, u.y + 20 * (u.y - cy) / d)

    def bot_drag_spot(self, u, b, humans):
        """N16 bot: a nav-walkable spot 3-10 m from the fall spot, unlit by the lights its side knows (< T_DETECT,
        VB-R1), >= 8 m from every human it sees, the farthest from them (no humans: the one toward its nest); none:
        6 m toward its nest."""
        fx, fy = b.body if b.body else (b.x, b.y)
        nx, ny = u.nest[:2] if u.nest else u.home[:2]
        toward = math.atan2(ny - fy, nx - fx)
        best, best_s = None, -math.inf
        for r in (5.0, 6.5, 8.0, BOT_DRAG_MAX):  # >= 5: the body trails GRIP_M, and needs 3 m + margin
            for i in range(16):
                a = toward + i * math.pi / 8
                x, y = fx + r * math.cos(a), fy + r * math.sin(a)
                if not self._free_nav(x, y, u.side) or self.bot_light(x, y) >= self.T_DETECT:
                    continue
                d = min((math.hypot(h.x - x, h.y - y) for h in humans), default=math.inf)
                if d < BOT_DRAG_HUMAN_R:
                    continue
                score = (min(d, 1e6), -abs(((i * 22.5 + 180) % 360) - 180), -r)
                if best is None or score > best_s:
                    best, best_s = (x, y), score
        if best is None:
            best = self._walkable(fx + 6 * math.cos(toward), fy + 6 * math.sin(toward))
        return best

    def bot_drag(self, u, humans):
        """N16 bot: drag along a nav path to its spot (<= 10 s), then cover; a seen human within 8 m: drop and
        break off (N12)."""
        b = self.units.get(u.act[1])
        if b is None or any(math.hypot(h.x - u.x, h.y - u.y) < BOT_DRAG_HUMAN_R for h in humans):
            self._break_off(u, humans)  # cancel_act drops it
            return
        if u.act[0] == "cover":
            self._halt(u)
            return
        to = u.drag_to or (b.x, b.y)
        far = self.drag_dist(b) >= COVER_MIN_M + BOT_DRAG_MARGIN  # arrival judged by the body, not the vampire
        if far and math.hypot(to[0] - u.x, to[1] - u.y) <= 1.0 or self.t - u.act[2] >= BOT_DRAG_S * self._f():
            self._halt(u)
            if not self.start_cover(u):
                self.drop_body(u)  # short of 3 m after 10 s (walled in): leave it
            return
        if not far and math.hypot(to[0] - u.x, to[1] - u.y) <= 1.0:
            fx, fy = b.body if b.body else (b.x, b.y)  # there, the path bent: on 2 m further from the fall spot
            d = math.hypot(to[0] - fx, to[1] - fy) or 1.0
            u.drag_to = to = self._walkable(to[0] + 2 * (to[0] - fx) / d, to[1] + 2 * (to[1] - fy) / d)
        self._goto(u, to[0], to[1], layer="o")

    def _break_off(self, u, humans):
        if u.act is not None:
            self.cancel_act(u)
        u.target, u.prey, u.hits_taken, u.blows_taken = None, None, 0, 0
        u.flee = self._flee_spot(u, humans)
        u.calm = (u.flee[0], u.flee[1], self.t + CALM_S * self._f())
        if u.state == ATTACKING:
            u.state = 0

    def _claimed(self, u, uid, x, y):
        """Another vampire bot hunts this prey or one within CLAIM_R of it (its side's own bots: no perception)."""
        for o in self.units.values():
            if o is u or not o.alive or o.kind != self.VAMPIRE or o.pid not in self.bots or o.prey is None:
                continue
            if o.prey == uid:
                return True
            m = self._mem(o).last(o.prey, self.t)  # where that bot last saw its prey
            if m is not None and math.hypot(m["x"] - x, m["y"] - y) <= CLAIM_R:
                return True
        return False

    def vampire_bot(self, u, dt):
        """Feeds on what it sees (its side's sight pass: fair) or remembers, goes home by dawn and sleeps (N12 hides).
        N12 round 2: picks prey it can afford (threat), never two bots on one prey, breaks off when hurt."""
        f = self._f()
        mem = self._mem(u)
        if self.night():
            self.light_clock(u)  # RP item 6b
            if self.feint_step(u):
                return  # step 11: stepping into the rim light and back, every tick (never waits on a think slot)
            if self.visit_tick(u, dt) and not self.thinks(u):
                return  # VB: in and out of the village light, every tick
        if not self.thinks(u):  # cto I3: its own slot
            if u.path and u.dest is not None and (u.act is None or u.act[0] == "drag") and u.target is None:
                self._goto(u, *u.dest, repath=math.inf, layer="o")  # steers every tick, never re-plans (no overshoot ping-pong)
            elif u.dest is not None and u.preq is None and not u.path and u.act is None and u.target is None and self.beside_person():
                u.mx = u.my = 0.0  # there: it doesn't run on until its next think (it went to and fro over a feint's stand)
            return  # cto I3: thinks at 4 Hz
        seen = self.bot_live(u)  # step 9 (K1): its own eyes and its creatures', not the whole coven's sight
        humans = self._seen_humans(seen)
        for uid in seen:
            x = self.units.get(uid)
            if x is not None and x.alive and (x.side == self.HUMANS_SIDE or x.kind in (self.STAG, self.HIND)):
                mem.saw(uid, self.t, x.x, x.y, lit=x.in_pool, c=x.code())  # N17: the weapon it sees him carry
        for uid in list(mem.seen):  # VB-R1: a body it can see takes somebody off its mind, an unseen death doesn't
            x = self.units.get(uid)
            if x is not None and not x.alive and self.sees(u, x) and self.unit_los(u, x):
                del mem.seen[uid]
        mem.prune(self.t)
        if u.calm is not None and self.t >= u.calm[2]:
            u.calm = None
        blood = u.hp / u.max if u.max else 0.0
        if self.visit_think(u, humans, blood):
            return  # VB (fang_visit): on its nightly visit, by the visit's own rules
        self.aim_let_go(u)
        # break off: 2 strikes from soldiers / heroes (fresh ones), or blood under 50% in a fight with a human
        if isinstance(u.target, int) and u.target not in seen:
            u.target = None  # VB-R1: out of its view; `_bot_prey` goes on from where it last saw it
        if not self.night() and self.day_answer(u, humans):
            return  # step 38: struck by day it strikes back or runs (the break-off below doesn't count here)
        tg = self.units.get(u.target) if isinstance(u.target, int) else None
        hunting = u.prey is not None or u.target is not None or (u.act is not None and u.act[0] == "feed")
        if u.hits_taken and self.t - u.last_hit > HIT_FORGET_S * f:
            u.hits_taken = u.blows_taken = 0
        if not hunting:
            u.engage_blood = blood
        elif u.hits_taken >= BREAK_HITS or blood < BREAK_BLOOD <= u.engage_blood or (u.in_pool and self.lights_on()):
            self._break_off(u, humans)  # hurt, bled under half since the hunt began, or caught in a lit pool
        if not hunting and u.hits_taken and self.night() and u.act is None:
            # step 5: shot at while prowling (an archer it can't see): straight out past the prowl ring, then on
            vx, vy = self.m["village"]["x"], self.m["village"]["y"]
            a = math.atan2(u.y - vy, u.x - vx)
            d = self.known_lit_r() + PROWL_OUT_M
            x0, y0, x1, y1 = self.m["play"]
            u.flee = self._walkable(min(max(vx + d * math.cos(a), x0 + 3), x1 - 3),
                                    min(max(vy + d * math.sin(a), y0 + 3), y1 - 3))
            u.hits_taken, u.goal = 0, None
            self.shot_waiting(u)
        if u.act is not None and u.act[0] in ("drag", "cover"):
            self.bot_drag(u, humans)
            return
        if u.act is not None:
            return
        if not self.night():
            self.vampire_bot_day(u, humans, blood)  # step 9 round 1 (fang_botday): shade moves, the day hide
            return
        nx, ny = u.nest[:2] if u.nest else u.home[:2]
        speed = fang_maps.unit_speed(u.base, self.speed)
        far = math.hypot(nx - u.x, ny - u.y) + (math.pi + 2) * (self.known_lit_r() + HOME_OUT_M)  # >= any way home
        kept = self.home_kept(u)
        wx, wy, home_d = kept or (self._home_way(u, nx, ny) if self.left <= self.home_need_s(u) else
                                  (nx, ny, far))  # cto: the way round is only worked out once dawn is near
        if kept or self.left <= home_d / speed * BOT_HOME_MARGIN + 10 * f:
            u.target, u.prey, u.flee = None, None, None
            self.feint_cancel(u)  # step 11 fix round 1: a feint still on its way to the rim is given up for home
            if home_d > 1.0:
                if not self.dim(u) or self.dim_way(u, nx, ny, entry=True) is None or not self.bot_walk(u, nx, ny, entry=True):
                    if kept is None:
                        wx, wy = self.home_keep(u, nx, ny, wx, wy)
                    self._goto(u, wx, wy, layer="o")  # (no dark way at all: the sun is worse)
            else:
                self._halt(u)
            return
        dim = self.dim(u)
        if (dim or self.visit_of(u)["stage"] == "wait") and u.act is None and u.target is None and u.lit and \
                (u.flee is None or not self.beside_person()) and self.leave_light(u):  # (on the run it runs on)
            if self.beside_person() and self.lit_again(u):
                self.bn(u)["seek"] = u.goal = None  # what it was on its way to leads through this light: not there again
            return  # step 38 round 1: the lamps went on round it, or it is too weak to stand in the light
        if u.flee is not None:
            if math.hypot(u.flee[0] - u.x, u.flee[1] - u.y) > 1.5:
                self._goto(u, *u.flee, layer="o", repath=2.0)
                return
            u.flee = None
            self._halt(u)
        # a body it sees in reach: feed, then (skill) hide
        # siege pacing fix 2: 60%, or the ritual gate while it wants a batterer; VB1 item 6: or what its visit needs
        # (VB1 item 6 again: its visits over, a bot that fell under 60% feeds on to 80%)
        gap = self.gap_waits(u, blood)  # VB4: an open gap goes before herds and dens
        hunger = 0.0 if gap else max(self.bot_hunger(u), self.visit_hunger(u), self.recover_hunger(u), self.pair_hunger(u))
        left = self.visit_of(u)["dropped"]  # what it had to leave on a visit stays left
        b = self._body_in_reach(u)
        if b is not None and b.uid in left:
            b = None
        if b is not None and self.body_kind(b) == "animal" and blood >= hunger:
            b = None  # N12 round 3: animals only below 60% blood
        if b is not None:
            if not b.drained and self.start_feed(u, b):
                u.prey = None
                return
            if b.drained and b.uid not in u.left_bodies:
                u.left_bodies.add(b.uid)  # one hide-or-leave choice per body (N12: hides 0 / 50% / all)
                near = any(math.hypot(h.x - u.x, h.y - u.y) < BOT_DRAG_HUMAN_R for h in humans)
                if not near and self.rng.random() < BOT_HIDE.get(self.bot_skill, 0.5) and self.start_hide(u, b):
                    u.drag_to = self.bot_drag_spot(u, b, humans)
                    return
        if u.target is not None:
            if tg is not None and tg.alive and not self.bot_affords(u, self.bot_threat(tg, humans=humans, bot=u)):
                u.target, u.prey = None, None  # the threat grew past what it can afford: let go
                if u.state == ATTACKING:
                    u.state = 0
            else:
                return
        if u.target is None and u.prey is None and self.bot_enchant(u, seen, blood):
            return  # step 9: walking to / enchanting a creature it sees (step 8 ritual)
        prey = self._bot_prey(u, mem, humans, blood, hunger)
        u.prey = prey[1].uid if prey else None
        if prey is not None:
            self.feint_cancel(u)  # step 11: picking off comes first
        fresh_bodies = [self.units[b] for b in self.bodies if b in seen and b in self.units and
                        self.is_body(self.units[b]) and not self.units[b].drained and b not in left and
                        self.bot_light(self.units[b].x, self.units[b].y) < self.T_DETECT and  # never back into the light
                        (blood < hunger or self.body_kind(self.units[b]) != "animal") and
                        (not dim or self.dim_food(u, self.units[b].x, self.units[b].y))]
        if fresh_bodies:
            fb = min(fresh_bodies, key=lambda b: math.hypot(b.x - u.x, b.y - u.y))
            if prey is None or math.hypot(fb.x - u.x, fb.y - u.y) < prey[0][-1]:
                self.bot_walk(u, fb.x, fb.y)
                return
        if prey is not None:
            _, x, e = prey
            if x.uid in seen and math.hypot(x.x - u.x, x.y - u.y) <= MELEE_R:
                if self.bot_affords(u, self.bot_threat(x, humans=humans, bot=u)):
                    self.engage(u, x.uid)
                self._halt(u)
            else:
                if e.get("way"):
                    self.round_go(u, e["way"])  # VB4 item 7: a deer behind the light
                else:
                    self.bot_walk(u, e["x"], e["y"])
            return
        u.prey = None
        if self.bot_night_plan(u, humans, blood):
            return  # step 11 (fang_botnight): siege with its bears / boars, or a feint at the rim
        if gap and self.gap_stand(u):
            return
        seeks = self.beside_person() and not dim
        if seeks and self.bot_seek(u, blood, hunger):
            return  # VB4 items 7 to 9 (fang_nightgame): to a herd or a den, round the light
        # nothing to hunt: prowl the dark ring round the lit village (step 4b; step 5 review, game-designer: from the
        # lit radius out to lit radius + 16 m, all the way round, so it reaches the humans left out in the dark, not
        # only the side toward its nest); each goal walks on round the ring (one way per bot), never into a lit pool
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        if u.goal is not None and getattr(u, "prowl_goal", None) == u.goal and self.lights_on() and \
                (self.dim_way(u, *u.goal) is None if dim else not self._dark_way(u.x, u.y, *u.goal)):
            u.goal = None  # step 11 fix round 1: picked before the lights came on (dusk), its way now crosses a pool
        if u.goal is None or getattr(u, "prowl_goal", None) != u.goal:  # a goal from something else: pick a ring one
            lo = self.known_lit_r()
            hi = lo + PROWL_OUT_M
            x0, y0, x1, y1 = self.m["play"]
            a0 = math.atan2(u.y - vy, u.x - vx)
            way = 1 if u.uid % 2 else -1
            g = None
            for k in range(PROWL_TRIES):
                a = a0 + way * self.rng.uniform(*PROWL_STEP)
                d = self.rng.uniform(lo + 1, hi)
                c = self._walkable(min(max(vx + d * math.cos(a), x0 + 3), x1 - 3),
                                   min(max(vy + d * math.sin(a), y0 + 3), y1 - 3))  # never a goal in a rock or trunk
                if self.dim_way(u, *c) is not None if dim else self._dark_way(u.x, u.y, *c):  # the way there stays out of every lit pool
                    g = c
                    break
                way = -way  # blocked one way round: try the other
            if g is None:  # boxed in by light: straight out from the village
                d = hi
                g = self._walkable(min(max(vx + d * math.cos(a0), x0 + 3), x1 - 3),
                                   min(max(vy + d * math.sin(a0), y0 + 3), y1 - 3))
            herd = None
            if blood < hunger and not seeks:  # step 5: hungry, it walks to a herd's grazing ground (the map's, public) it
                # hasn't looked over for a while, the nearest with a dark way there, instead of the next ring point
                been = getattr(u, "herds_seen", None)
                if been is None:
                    been = u.herds_seen = {}
                herds = [(math.hypot(h["x"] - u.x, h["y"] - u.y), i, h) for i, h in enumerate(self.m["herds"])
                         if self.t - been.get(i, -1e9) > HERD_REVISIT_S * f]
                for _d, i, h in sorted(herds, key=lambda e: e[0]):
                    if self.dim_food(u, h["x"], h["y"]) if dim else self._dark_way(u.x, u.y, h["x"], h["y"]):
                        g = herd = self._walkable(h["x"], h["y"])
                        been[i] = self.t
                        break
            if herd is None:  # siege pacing fix 3: fed, after first contact: a bear / boar den, once a night
                g = not dim and not seeks and self.bot_den_goal(u) or g
            u.goal = u.prowl_goal = g
        if math.hypot(u.goal[0] - u.x, u.goal[1] - u.y) < 1.5:
            u.goal = None
            self._halt(u)
        elif not self.bot_walk(u, *u.goal):
            u.goal = None  # under half blood, and no dark way there

    def home_need_s(self, u):
        """Seconds of night a bot keeps for the walk home: 1.3 x the longest way home (straight to the nest plus half
        way round the village and out again) + 10 s, x f. Below it, the way home is worked out (and taken)."""
        nx, ny = u.nest[:2] if u.nest else u.home[:2]
        speed = fang_maps.unit_speed(u.base, self.speed)
        far = math.hypot(nx - u.x, ny - u.y) + (math.pi + 2) * (self.known_lit_r() + HOME_OUT_M)
        return far / speed * BOT_HOME_MARGIN + 10 * fang_maps.time_factor(self.speed)

    def _home_way(self, u, nx, ny):
        """Step 5: (x, y, metres) of the way home at dawn. The prowl ring reaches the far side of the village, and the
        straight way home from there crosses its lit pools (archers): it goes round the lit radius + HOME_OUT_M
        instead, HOME_STEP of bearing a leg, the way round whose legs (and last leg home) are all dark, the shorter
        first (a side where the light reaches the play edge has no dark way round)."""
        d = math.hypot(nx - u.x, ny - u.y)
        if self._dark_way(u.x, u.y, nx, ny):
            return nx, ny, d
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        r = self.known_lit_r() + HOME_OUT_M
        x0, y0, x1, y1 = self.m["play"]
        a0 = math.atan2(u.y - vy, u.x - vx)
        turn = math.remainder(math.atan2(ny - vy, nx - vx) - a0, 2 * math.pi)
        best = None
        # step 11 fix round 1: inside the ring (a late feint leaves it on the rim, in or near the light) it first goes
        # straight out to the ring on its own bearing, the shortest way out of the light, and round from there; before,
        # its first leg was never dark, so it fell back to the straight way home through the lit village
        out = None
        # (VB2a: "inside" is further in than a leg itself cuts the ring, or it steps in, back out and in again till dawn)
        if math.hypot(u.x - vx, u.y - vy) < r * math.cos(HOME_STEP / 2) - 1.0:
            out = self._walkable(min(max(vx + r * math.cos(a0), x0 + 2), x1 - 2),
                                 min(max(vy + r * math.sin(a0), y0 + 2), y1 - 2))
            if self._dark_way(out[0], out[1], nx, ny):
                return out[0], out[1], math.hypot(out[0] - u.x, out[1] - u.y) + math.hypot(nx - out[0], ny - out[1])
            if math.hypot(out[0] - u.x, out[1] - u.y) <= 2.0 and self.beside_person():
                out = None  # there, on the play's edge: on round (VB4; it stood there till dawn. All-bot matches stay equal)
        for way in sorted((turn, turn - math.copysign(2 * math.pi, turn)), key=abs):
            n = max(1, math.ceil(abs(way) / HOME_STEP))
            px, py, total, first, ok = u.x, u.y, 0.0, None, True
            if out is not None:
                px, py, total, first = out[0], out[1], math.hypot(out[0] - u.x, out[1] - u.y), out
            for k in range(1, n + 1):
                a = a0 + way * k / n
                wx, wy = self._walkable(min(max(vx + r * math.cos(a), x0 + 2), x1 - 2),
                                        min(max(vy + r * math.sin(a), y0 + 2), y1 - 2))
                if not self._dark_way(px, py, wx, wy):
                    ok = False
                    break
                total += math.hypot(wx - px, wy - py)
                first = first or (wx, wy)
                px, py = wx, wy
            if ok and self._dark_way(px, py, nx, ny):
                return first[0], first[1], total + math.hypot(nx - px, ny - py)
            if best is None:
                best = (first or out or (nx, ny), r * abs(way))
        (fx, fy), arc = best  # no dark way round either side: the shorter way, as far as it is dark
        return fx, fy, max(d, arc)

    def home_keep(self, u, nx, ny, wx, wy):
        """It sets out for home: the way it takes now is the one it keeps (beside a person). Worked out anew from every spot,
        the way round one side and then the other came out shorter, and it stood till dawn. Returns the first point."""
        if self.beside_person():
            way = self.round_way(u, nx, ny) or [(wx, wy)]
            while len(way) > 1 and self._dark_way(u.x, u.y, *way[1]):
                way.pop(0)
            u.homing = {"day": self.day, "way": way, "lights": self.known_pools(), "at": (u.x, u.y), "since": self.t}
            if getattr(u, "home_new", (None,))[0] != self.day:
                u.home_new = self.day, 0, self.t
            return way[0]
        return wx, wy

    def home_kept(self, u):
        """(x, y, metres) of the way home it is on, or None: none yet, its end reached, or its side knows other lights now."""
        h = getattr(u, "homing", None)
        if h is None:
            return None
        way = h["way"]
        while len(way) > 1 and math.hypot(way[0][0] - u.x, way[0][1] - u.y) <= 2.0:
            way.pop(0)
        nx, ny = u.nest[:2] if u.nest else u.home[:2]
        paused, h["asked"] = self.t - h.get("asked", self.t) > 1.0, self.t  # it fed or fought in between
        if paused or math.dist(h["at"], (u.x, u.y)) > HOME_STUCK_M or math.hypot(nx - u.x, ny - u.y) <= 2.0:
            h.update(at=(u.x, u.y), since=self.t)
        elif self.t - h["since"] >= HOME_STUCK_S:  # it gets no nearer (walls all round the point): on to the next, or a new way
            way.pop(0)
            h["since"] = self.t
            if not way:
                u.homing = None
                return None
        # the path to its next point bends round rocks: where the straight way there is dark no more, it takes another,
        # if one is dark all along: without, it turned back a few steps from its nest and dawn found it outside. Only
        # HOME_NEW times a night, 1 s apart: every think, it went to and fro between two ways till dawn
        _day, n, last = getattr(u, "home_new", (self.day, 0, -math.inf))
        bends = n < HOME_NEW and self.t - last >= 1.0 and not self._dark_way(u.x, u.y, *way[0]) and \
            self.round_way(u, nx, ny) is not None
        if bends:
            u.home_new = self.day, n + 1, self.t
        if bends or h["day"] != self.day or h["lights"] != self.known_pools() or way[-1] != (nx, ny) and \
                math.hypot(way[-1][0] - u.x, way[-1][1] - u.y) <= 2.0:
            u.homing = None
            return None
        pts = [(u.x, u.y), *way]
        return *way[0], sum(math.dist(a, b) for a, b in zip(pts, way))

    def _bot_may_take_animal(self, x, blood, seen=None, hunger=ANIMAL_BLOOD):
        """N12 round 3: below 60% blood (`hunger`: the ritual gate while a bot wants a batterer, siege pacing fix 2),
        from a herd the bot's side sees >= 2 of. Never a herd's last one, at any blood (RP item 6c)."""
        if blood >= hunger:
            return False
        if x.herd is None:
            return True
        seen = self.seen[self.VAMPIRES_SIDE] if seen is None else seen
        herd = sum(1 for uid in seen if (a := self.units.get(uid)) is not None and a.alive and a.herd is not None
                   and a.herd == x.herd)
        return herd >= HERD_MIN

    def _dark_way(self, x0, y0, x1, y1):
        """The straight way from x0, y0 to x1, y1 stays out of every lit pool the vampires remember (sampled every 2 m;
        VB-R1: `bn_lights`, never the real ones): archers see a lit vampire at range."""
        if not self.lights_on():
            return True
        # cto T1 (6b round 3): only the lit pools that reach the segment can light a sample (a pool is 0 past its R),
        # so the same samples are tested against those few with the same formula; the far end (the prey) first
        bx0, bx1, by0, by1 = min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1)
        near = [(lx, ly, r, e) for (lx, ly, r), e in zip(self.known_pools(), self.light_known().entries)
                if bx0 - r <= lx <= bx1 + r and by0 - r <= ly <= by1 + r
                and (fang_maps._seg_dist(lx, ly, x0, y0, x1, y1) if (x0, y0) != (x1, y1) else math.hypot(lx - x0, ly - y0)) <= r + 1e-6]
        if not near:
            return True
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) / 2))
        pool, entries, t = fang_light.pool, [p[3] for p in near], self.T_DETECT
        # only the samples a near pool can reach (|a + (b - a) i/n - light| <= r, solved for i, one sample of slack)
        ex, ey = (x1 - x0) / n, (y1 - y0) / n
        aa = ex * ex + ey * ey
        idx = set(range(n + 1)) if aa == 0 else set()
        for lx, ly, r, _ in (near if aa else ()):
            fx, fy = x0 - lx, y0 - ly
            bb, cc = 2 * (fx * ex + fy * ey), fx * fx + fy * fy - r * r
            disc = bb * bb - 4 * aa * cc
            if disc < 0:
                disc = 0.0
            q = math.sqrt(disc)
            lo, hi = (-bb - q) / (2 * aa), (-bb + q) / (2 * aa)
            idx.update(range(max(0, math.floor(lo) - 1), min(n, math.ceil(hi) + 1) + 1))
        for i in sorted(idx, reverse=True):
            x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n
            if pool(entries, x, y)[0] >= t:
                return False
        return True

    def village_lit_r(self):
        """The village's lit radius now: the farthest edge of a lit pool within LIT_R_MAX + its radius of the village
        centre (LIT_R_MAX when nothing is lit), worked out when a light changes."""
        key = self.light_real().state
        if getattr(self, "_vlit_key", None) != key:
            vx, vy = self.m["village"]["x"], self.m["village"]["y"]
            far = [math.hypot(lx - vx, ly - vy) + r for lx, ly, r, lit in self.lights if lit]
            far = [d for d in far if d <= 2 * fang_maps.LIT_R_MAX]
            self._vlit_key, self._vlit = key, (max(far) if far else fang_maps.LIT_R_MAX)
        return self._vlit

    def known_pools(self):
        """The lit pools the vampire side remembers, [(x, y, r)] (VB-R1), listed once per version of its static."""
        known = self._side_static(self.VAMPIRES_SIDE)[1]
        if getattr(self, "_kpool_key", None) is not known:
            self._kpool_key, self._klit_r = known, None
            self._kpools = [(lx, ly, r) for lx, ly, r, lit in known["lights"] if lit]
            self._light_known.set(known["lights"], fang_light.boxes(known["buildings"]))
        return self._kpools

    def light_known(self):
        """The lights and buildings as the vampire side remembers them (VB-R1, LS-R7). Its bots ask `pool`, shadows counted
        as lit, for everything but a lurk (step 38, fang_lurk); `at` counts them."""
        self.known_pools()
        return self._light_known

    def bot_light(self, x, y) -> float:
        """The torch light at x, y as the vampire side knows it (dusk to dawn): what a bot goes by for any place but its
        own (its own light is what it stands in: `u.lit`)."""
        return self.light_known().pool(x, y) if self.lights_on() else 0.0

    def known_lit_r(self):
        """`village_lit_r` by the lights the vampire side remembers: every bot's idea of how far the village's light
        reaches (VB-R1)."""
        pools = self.known_pools()
        if self._klit_r is None:
            vx, vy = self.m["village"]["x"], self.m["village"]["y"]
            far = [math.hypot(lx - vx, ly - vy) + r for lx, ly, r in pools]
            self._klit_r = max((d for d in far if d <= 2 * fang_maps.LIT_R_MAX), default=fang_maps.LIT_R_MAX)
        return self._klit_r

    def _bot_prey(self, u, mem, humans, blood, hunger=ANIMAL_BLOOD):
        """N12 prey choice from what it sees or remembers: never lit prey (a kill in a pool is seen at once), never a
        soldier / hero unless alone and blood >= 75%, only prey it can afford, none another bot hunts or near it, none
        near its calm spot; below 50% blood animals first; then prey with nobody within 4 m first, then the nearest.
        Returns ((tier, crowded, distance), unit, sighting) or None."""
        live = self.bot_live(u)  # step 9 (K1)
        best = None
        people = self.pick_ok(u)  # VB1 item 1b
        rounds, behind = self.beside_person(), None  # VB4 item 7: the nearest animal behind the light
        dim = self.dim(u)
        for key, e in mem.fresh(self.t):
            x = self.units.get(key)
            # VB-R1: one that died out of its view is still where it last saw it, as far as it knows
            if x is None or key in live and not x.alive or e.get("lit") or not people and x.side == self.HUMANS_SIDE:
                continue
            px, py = (x.x, x.y) if key in live else (e["x"], e["y"])
            if u.calm is not None and math.hypot(px - u.calm[0], py - u.calm[1]) <= CALM_R:
                continue
            others = [h for h in humans if h is not x and math.hypot(h.x - px, h.y - py) <= THREAT_R]
            if x.kind in (self.SOLDIER, self.HERO) and (others or blood < BIG_PREY_BLOOD):
                continue
            if not self.bot_affords(u, self.bot_threat(x, px, py, humans, bot=u)):
                continue
            if self._claimed(u, x.uid, px, py):
                continue
            human = x.side == self.HUMANS_SIDE
            if not dim and not self._dark_way(u.x, u.y, px, py):
                d = math.hypot(px - u.x, py - u.y)
                if rounds and not human and (behind is None or d < behind[0]) and self._bot_may_take_animal(x, blood, live, hunger):
                    behind = (d, x, px, py)
                continue
            if not human and not self._bot_may_take_animal(x, blood, live, hunger):
                continue
            crowded = any(math.hypot(h.x - px, h.y - py) <= CROWD_R for h in others)
            score = (1 if human and blood < BREAK_BLOOD else 0, 1 if crowded else 0, math.hypot(px - u.x, py - u.y))
            if (best is None or score < best[0]) and (not dim or (self.dim_way(u, px, py) is not None if human else
                                                                  self.dim_food(u, px, py))):
                best = (score, x, {"x": px, "y": py})
        if best is None and behind is not None:
            d, x, px, py = behind
            way = self.deer_way(u, x.uid, px, py)
            if way:
                return (0, 0, d), x, {"x": px, "y": py, "way": way}
        return best

    def hero_bot(self, u, dt):
        """A human hero bot: by day it walks the village and its work; by dusk it is inside the torch ring; it strikes a
        vampire only once it detects it (CL2 `detects`, or revealed to him by its touch / attack, as `_villager_melee`)."""
        if not self.thinks(u):  # cto I3: its own slot
            if u.path and u.dest is not None and u.target is None:
                self._goto(u, *u.dest, repath=math.inf)  # steer along the path it has, never re-plan
            return
        self.bot_settle()  # SD-R6: day and night
        self.bot_mend()  # RP item 3: an all-bot village's repairers
        self.bot_smith()  # VS item 8: ... and its smith
        self.raid_look(u)
        if u.target is not None or u.act is not None:
            return
        for v in self.near(u.x, u.y, HERO_BOT_AGGRO):
            if v.alive and v.kind == self.VAMPIRE and math.hypot(v.x - u.x, v.y - u.y) <= HERO_BOT_AGGRO and \
                    (self.sees(u, v) or self.revealed(u, v)):  # an attack / touch reveals it to him (CL2)
                u.target = v.uid
                u.next_strike = self.t + STRIKE_S * self._f()
                return
        if self.hero_bot_day(u):  # step 9: missing notices it knows, then the day build plan (fang_bots)
            return
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        r = 8.0 if self.phase in ("dusk", "night") else u.home[2]
        if u.goal is None or math.hypot(u.goal[0] - vx, u.goal[1] - vy) > r + 1:
            a, d = self.rng.uniform(0, 2 * math.pi), self.rng.uniform(2, max(3.0, r))
            u.goal = self._walkable(vx + d * math.cos(a), vy + d * math.sin(a))
        if math.hypot(u.goal[0] - u.x, u.goal[1] - u.y) < 1.0:
            u.goal = None
            self._halt(u)
        else:
            self._goto(u, *u.goal, repath=2.0)

    def bot_village(self) -> bool:
        """Nobody real plays the humans: the bots run the village's day and night routine."""
        return all(u.pid in self.bots for u in self._players() if u.side == self.HUMANS_SIDE)

    def village_night(self, now):
        """A bot-run village (N12): the workers leave their jobs and wait at the huddle spot (Normal / Hard: in the
        starter brazier's light; Easy: by the dark storehouse), recalled at nightfall + 30 s (Easy, `village_recall`),
        dusk start (Normal) or 30 s before it (Hard, `village_recall`); at dawn they go back to them."""
        if not self.bot_village():
            return
        early = RECALL_EARLY_S[self.bot_skill]
        if now == "dusk" and early is not None:
            self._recall()
        elif now == "dawn":
            self._release()

    def village_recall(self):
        """Per tick: Hard recalls the village `early` seconds before dusk, Easy RECALL_LATE_S after nightfall (x the
        speed factor)."""
        early = RECALL_EARLY_S[self.bot_skill]
        if early and self.phase == "day" and not self.night_jobs and self.left <= early * self._f() and \
                self.bot_village():
            self._recall()
        elif early is None and self.phase == "night" and not self.night_jobs and self.bot_village() and \
                fang_maps.NIGHT_S * self._f() - self.left >= RECALL_LATE_S * self._f():
            self._recall()

    def _recall(self):
        if self.night_jobs:
            return
        hx, hy = self.huddle_spot()
        crew = [v for v in self.units.values() if v.alive and v.side == self.HUMANS_SIDE and
                v.kind == self.VILLAGER and v.job and v.job[0] in ("gather", "hunt", "repair", "forge", "plan")]
        crew = crew[:len(crew) - self._night_shift(len(crew))]
        spots = self._slots(hx, hy, len(crew), ring0=False) if crew else []
        spots += self._lit_inside(len(crew) - len(spots), hx, hy, spots)
        for v, (x, y) in zip(crew, spots):
            self.night_jobs[v.uid] = self._mend_base_job(v) if v.job[0] in ("repair", "forge", "plan") else v.job  # RP-R10
            v.carry = None if v.carry and v.carry[0] == "meat" else v.carry
            v.job = ("hold", x, y)
            v.path = []
        if VILLAGE_BRAZIER[self.bot_skill]:  # the soldiers stand with them in the brazier's light (N12 math: 20 dps)
            sold = [v for v in self.units.values() if v.alive and v.side == self.HUMANS_SIDE and v.kind == self.SOLDIER]
            sold.sort(key=lambda v: v.post is not None)  # an archer up a tower stays there: the others get the spots
            ring = self._slots(hx, hy, len(spots) + len(sold), ring0=False)[len(spots):]
            ring += self._lit_inside(sum(v.post is None for v in sold) - len(ring), hx, hy, spots + ring)
            for v, (x, y) in zip(sold, ring):
                self.night_jobs[v.uid] = v.job
                v.job, v.path = ("hold", x, y), []
                self.guards.add(v.uid)

    def _night_shift(self, n):
        """How many of the n workers a bot village would call in stay at their day job."""
        if self.bot_skill == "easy" or self.s0 < NIGHT_SHIFT_S0:
            return 0
        return int(n * NIGHT_SHIFT + 0.5)

    def _release(self):
        swords = [self.units.get(uid) for uid in self.guards]
        swords = [v for v in swords if v is not None and v.kind == self.SOLDIER and v.w == "sword"]
        if self.huddle_hits and swords and all(v.alive for v in swords):
            self.log_event("huddle", f"{len(swords)} swords held the huddle")
        self.huddle_hits = 0
        self.guards = set()
        for uid, job in self.night_jobs.items():
            v = self.units.get(uid)
            if v is not None and v.alive and v.job and v.job[0] == "hold":
                v.job = job
            elif v is not None and v.alive and v.job and v.job[0] == "repair":
                v.mend_base = job  # it finishes the bar or brazier, then its day job
        self.night_jobs = {}
