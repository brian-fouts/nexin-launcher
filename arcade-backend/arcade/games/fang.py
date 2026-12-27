"""Of Fire and Fang (docs/arcade/of-fire-and-fang.md; cto requirements docs/tech/of-fire-and-fang.md).

Plan v1 step 4b, the skeleton: humans (one hero per human seat) against vampires (one per vampire seat) on the fixed
map `fang_maps.MAPS["fang-vale"]`. A day/night clock at the lobby's speed (Slow / Normal / Fast scale the clock and
every unit speed together, N1), WASD movement on the nav grid, the deer herds grazing, the village's starter ring of
torches (lit from dusk to dawn), per-side sight by a simple radius (N11; full per-player knowledge is step 7) and the
win check (a side with no units alive loses; vampire death is final in v1). The economy, combat, creatures and
evidence come in steps 5-9; their caps are here already (cto: caps are module constants, an act past a cap is a no-op).

The static map never goes in a snapshot (cto N2): only a static carries its `map_id` + `map_hash`; the client has its copy
(arcade-frontend/src/games/fangMap.json, written by scripts/fang-map-export.py). Units go as one flat int list (N1)."""
import math
import time

from . import fang_bots, fang_creatures, fang_dev, fang_light, fang_maps, fang_shade, fang_skills, fang_sun, fang_town, fang_vampire, fang_village
from .base import BaseGame, clamp, num
from .fang_botday import BotDay
from .fang_botnight import BotNight
from .fang_botplan import BotPlans
from .fang_walls import BotWalls
from .fang_bots import BotBrains
from .fang_build import PlanBuild
from .fang_creatures import CreatureRules
from .fang_forge import Forge
from .fang_pair import BotPair
from .fang_assault import Assault
from .fang_nightgame import NightGame
from .fang_night import LIT_SPOT, SPOT_SLACK_M, DuskReturn
from .fang_repair import Repairs
from .fang_sabotage import Sabotage
from .fang_skills import Skills
from .fang_sunrules import REVEAL_RANGE, SunRules
from .fang_targets import Targets
from .fang_teach import Teach
from .fang_bend import Bends
from .fang_town import TownPlans
from .fang_vampire import VampireCore
from .fang_dim import BotDim
from .fang_lurk import BotLurk
from .fang_visit import BotVisit
from .fang_village import Building, Village
from .perception import SCREAM_R, Perception

# --- sides, kinds, settings -------------------------------------------------------------------------------------------
HUMANS, VAMPIRES, WILD = 0, 1, 2
TEAM_NAMES = ("Humans", "Vampires")
HERO, VAMPIRE, VILLAGER, CREATURE, STAG, HIND, SOLDIER = 0, 1, 2, 3, 4, 5, 6  # unit kinds (the view's int codes);
# VILLAGER = a worker
SPEED_CHOICES = ("slow", "normal", "fast")
BOT_SKILLS = ("easy", "normal", "hard")

# --- cto max-load caps (an act past a cap is a no-op) -----------------------------------------------------------------
MAX_VILLAGERS = 60
MAX_CREATURES = 18  # 3 per vampire at most (CREATURES_PER_VAMPIRE)
CREATURES_PER_VAMPIRE = 3
MAX_WILD = 30  # wild creatures + herd animals
MAX_BUILDINGS = 200
MAX_EVIDENCE = 40  # N11: past the cap the oldest goes first
MAX_LIGHTS = 32

# --- numbers (Numbers v1) ---------------------------------------------------------------------------------------------
EDGE_S = 20.0  # dawn = the first 20 s of the day, dusk = the last 20 s (lighting only), x the speed factor
HERO_SPEED = fang_maps.WALK_SPEED  # 3.0 m/s (N1)
VAMPIRE_SPEED = 4.5
HERD_SPEED = 3.0
HERO_HP = 80
START_LEVEL = 3
# Sight per side and phase (N11 + owner 2026-12-17: "vampires have night vision ... basically as good as day light.
# humans must create light sources to see at night"): `see` = range on open ground, `lit` = range to a unit standing in a
# lit pool. One table, read by `sight_range`; the knowledge store (step 7) takes it over unchanged.
# Step 5 (small map): the radii come from the map brief's item 5 table (fang_maps.RADII), scaled to a 90 m map.
_R = fang_maps.RADII
SIGHT = {
    0: {"day": {"see": _R["human_day_see"], "lit": _R["human_day_see"]},  # humans: torches or nothing
        "night": {"see": _R["human_night_see"], "lit": _R["human_night_lit"]}},
    1: {"day": {"see": _R["vampire_day_see"], "lit": _R["vampire_day_see"]},  # vampires: night vision
        "night": {"see": _R["vampire_night_see"], "lit": _R["vampire_night_lit"]}},
}
SIGHT_WILD = _R["sight_wild"]
TORCH_R = 10.0  # a torch's lit pool (fangLogic TORCH.range)
# Light and concealment (owner 2026-12-17: "if the vampire makes it into your town, it should be able to hide in a
# shadow and go undetected ... the ai characters should not see it"). `light_level(x, y)` in 0..1 (cto CL1, N13; the
# numbers live in fang_sun, mirrored by fangSun.ts): by day sun 1.0 / shade 0.3 / deep shade 0.15 from the exact shade
# query, by night the moon 0.15, and each lit pool 1 - 0.6 (d / R)^2 inside R. Humans see a vampire only in range AND
# where light >= T_DETECT (0.4 = the drawn pool's edge), or by a touch / attack reveal to that one character
# (fang_sunrules); a concealed vampire is left out of human views entirely, and human bots ask the same `detects`.
SUN_LIGHT = fang_sun.SUN_LIGHT
SHADE_LIGHT = fang_sun.SHADE_LIGHT
DEEP_LIGHT = fang_sun.DEEP_LIGHT
MOON_LIGHT = fang_sun.MOON_LIGHT
T_DETECT = CONCEAL_LIGHT = fang_sun.T_DETECT
GRID = max(r for side in SIGHT.values() for ph in side.values() for r in ph.values()) / 2  # T2: one uniform grid, cell = the largest sight radius / 2
TORCH_SPACING = 18.0  # N4/N13: plan ceil(P / 18) torches for a ring of perimeter P (full cover of the wall face)


def starter_torches(s0: int) -> int:
    """The starter ring's torch count: ceil(P / 18) on the enclosure ring r = 10 + 0.15 S0 (step 5; 1v1 4, 6v6 7)."""
    return math.ceil(2 * math.pi * fang_maps.enclosure_r(s0) / TORCH_SPACING)


TORCH_POST_R = fang_village.TORCH_POST_R


def vampire_hp(level: int, humans: int, vampires: int) -> int:
    """N2/N5: (60 + 15 L) x k_V, k_V = min(2, sqrt(H/V)) when H > V, else 1."""
    k = min(2.0, math.sqrt(humans / vampires)) if vampires and humans > vampires else 1.0
    return round((60 + 15 * level) * k)


def clock_at(t: float, speed: str):
    """(phase, seconds left in it, day number) at `t` seconds into the match; the match starts at dawn of day 1."""
    f = fang_maps.time_factor(speed)
    day, night, edge = fang_maps.DAY_S * f, fang_maps.NIGHT_S * f, EDGE_S * f
    cyc = day + night
    n = int(t // cyc)
    p = t - n * cyc
    if p < edge:
        return "dawn", edge - p, n + 1
    if p < day - edge:
        return "day", day - edge - p, n + 1
    if p < day:
        return "dusk", day - p, n + 1
    return "night", cyc - p, n + 1


class Unit:
    def __init__(self, uid, kind, side, x, y, hp, base, pid=None):
        self.uid, self.kind, self.side = uid, kind, side
        self.x, self.y, self.a = float(x), float(y), 90.0
        self.hp = self.max = hp
        self.pid = pid
        self.mx = self.my = 0.0
        self.state = 0  # 0 idle, 1 moving, 3 grazing, 4 dead (the view's codes)
        self.alive = True
        self.home = (float(x), float(y), 0.0)  # wander centre and radius (herds, bots, stand-ins)
        self.goal = None
        self.wait = 0.0
        self.base = base  # speed at Normal, m/s
        self.lit = False  # torchlight reaches it (set by the sight pass)
        self.in_pool = False  # as `lit`, shadows counted as lit: how the vampire bots plan everything but a lurk
        self.light = 1.0  # light_level at its feet (set by the sight pass)
        self.level = START_LEVEL if kind == VAMPIRE else 0  # vampires: levels 1-2 follow the shade rules (SH5)
        self.in_shade = True  # vampires: out of the sun now (exact, set by the sight pass)
        self.sun_since = None  # young vampires: when it found itself in sun (the grace)
        self.burn = 0.0  # vampires: burnable sun seconds (step 6 turns them into damage)
        self.shade_end = None  # young vampires: seconds until the sun reaches its spot (None = not within the window)
        self.struck = {}  # who struck it lately {uid: match second}, and a vampire bot's answers by day (step 38)
        self.answer_t = self.run_t = self.run_next = -math.inf
        self.lamp_day, self.lamp_next = 0, -math.inf  # fang_dim: the lamp it left at dusk
        self.retreat = None  # a vampire bot's way to shade (waypoints); always None for a person's vampire
        self.sunmemo = None  # young vampires: the look-ahead memo
        self.fires = None  # vampires and hero bots: the nest fires it knows of, {(spot, which fire)} (fang_bots.known_fires, fang_botplan.fire_known)
        self.mult = 1.0  # speed multiplier (hungry x0.75, carrying x0.7 to x1: fang_skills.walk_mult)
        # villagers (fang_village): order, load, path, work timer, hunger, watchtower post, bow cooldown
        self.job = None
        self.carry = None
        self.stand = None  # (its hold job, how it came to stand just there: the pid whose order it was, None: a job ended there) (fang_walls)
        self.hand = None  # the pid whose order it got last
        self.aside = None  # a waiting worker asked off a planned building site waits here (fang_botplan)
        self.path = []
        self.preq = None
        self.dest = None
        self.work = 0.0
        self.hungry = 0
        self.post = None
        # step 6c followers: the hero followed (uid), errands queued in click order, the job F took it off (N4), on an
        # errand (a build / upgrade for its hero), the follow steering (FO4: "direct" or a shared-path waypoint index)
        self.leader = None
        self.errands = []
        self.prev = None
        self.told = False  # a copy in Perception.fell: the village has learned that it fell
        self.fell_t = None  # ... and when it fell: a notice from before that tells nothing of it
        # repairs (fang_repair, RP-R5): the standing order, who gave it (None: a bot), the job before it, the building
        # it was pointed at first
        self.mend = False
        self.mend_by = self.mend_base = self.mend_tgt = None
        self.forge = None  # the other standing order: the forge it is the smith of (fang_forge; the job before: mend_base)
        self.plan = False  # the third: it builds the town plan (fang_build; who gave it: mend_by)
        self.errand = False
        self.fsteer = None
        # villager skills (fang_skills, VS-R1, R12), None for everybody else: base work and value per skill, progress not
        # credited yet, the skills as the human view sends them; a player gave it its job
        n = len(fang_skills.SKILLS) if kind in (VILLAGER, SOLDIER) else 0
        self.sk_w, self.sk = ([0.0] * n, [0.0] * n) if n else (None, None)
        self.sk_due, self.sk_on = 0.0, fang_skills.CARPENTER  # ... and whose skill that is
        self.sk_out = None
        self.title = 0  # fang_skills title code
        self.volley = None  # archers: (foe uid, arrows at it, when the last went)
        self.look_t = math.inf  # ... one look outside the think slot, on the tick a short wait ends
        self.by_hand = False
        self.aim = None  # ST-R6: the target it works for (fang_targets' kinds); a person's order ends it
        self.aim_t = -1e9  # ... and when a target last placed it or let it go
        self.cd = 0.0
        self.shoot_end = 0.0
        self.navv = -1  # fang_village: the nav_version its path legs were last checked against (I2b)
        self.stuck = (0.0, 0, math.inf)  # (t, waypoints left, distance to the next) at the last progress check
        self.herd = None  # herd animals: the index of their herd in the map (N3 regrowth, hunting)
        # step 6 (fang_vampire): XP, sun seconds (the formula's t) and shade seconds (its reset), the burn seconds
        # already turned into damage, a channel (feed / drag / cover), a strike target, the nest; bodies: drained,
        # hidden, who drags it, where it fell
        self.xp = 0
        self.sun_t = 0.0
        self.shade_t = 0.0
        self.burn_seen = 0.0
        self.act = None
        self.target = None
        self.waker = None  # a person's vampire: who woke it in its nest (uid); it stays awake while they are near
        self.next_strike = 0.0
        self.strike_end = 0.0
        self.nest = None
        self.drained = False
        self.hidden = False
        self.drag = None
        self.body = None
        self.left_bodies = set()
        self.hits_taken, self.last_hit = 0, -1e9  # vampire bots: strikes taken from soldiers / heroes (N12 break off)
        self.blows_taken = 0  # ... the melee ones among them (VB1 item 4: only these count on a visit)
        self.prey = None  # vampire bots: the prey it hunts (no two bots on one prey)
        self.engage_blood = 1.0  # vampire bots: blood share when the hunt began (break off when it falls under 50%)
        self.flee = None  # vampire bots: the dark / shaded spot it runs to after breaking off
        self.flee_until = 0.0  # wild creatures: a flee is given up after this (fang_creatures.flee_from)
        self.calm = None  # vampire bots: (x, y, until): no engaging within CALM_R of x, y before until
        self.hide = None  # step 9 vampire bots by day: the hide cell near humans (fang_botday)
        self.hide_route = None  # ... the cells from its nest to it (its way back)
        self.hide_prey = None  # the worker it struck from its day hide (VB4: one a day)
        self.hide_t = 0.0  # ... no new hide search before this
        self.trail = None  # ... nav cell -> when it last saw a human walk there
        self.sub = None  # creatures (step 8): bear / boar / wolf
        self.held = 0.0  # creatures: held still by a ritual until this time
        self.ritual_cd = 0.0  # vampires: no ritual before this time (S2 cooldown)
        self.kill_day = -1  # wolves: the day of its day-hunt kill (game-designer: at most 1 a day)
        self.cover_in = (0.0, 0.0)  # vampires: the move input held when the cover began (N16)
        self.drag_to = None  # vampire bots: where it drags the body (N16)
        self.drag_v = 0.0  # vampires: actual drag speed last tick, m per game second (F6 clip rate)
        self.hrow = None  # CL3: the row humans last saw of this body untouched (a concealed vampire works on it)
        self.w = "bow" if kind == SOLDIER else None  # N17: a soldier's one weapon (fang_village.WEAPONS)
        self.fol_n = 0  # N17: when it last began to follow (the Arm row arms the newest follower)
        # N15 wings (vampires, W4): look stage (1 = S1, 3 = S3 at L7+), the strike / sweep cooldown ends, the hits due
        # [(land t, "wing" | "sweep", target uid)], the wing clip shown until wing_end, the guard's rest end, counts
        self.stage = 1
        self.wing_next = self.sweep_next = 0.0
        self.wing_due = []
        self.wing_state, self.wing_end = 0, 0.0
        self.guard_t = 0.0
        self.wing_kills = self.parried = 0
        self.slide = 1  # audit 2026-12-20 #9: the side a blocked WASD step last slid to (+1 left, -1 right)

    def code(self):
        """The view's kind code (row[1]): creatures by species (7-9), soldiers by weapon (N17: 6 bow, 10 sword, 11 axe,
        12 pike; cto WN1: the weapon rides in the code, the row stays 7 ints); N15: a vampire at S3 13."""
        if self.kind == CREATURE:
            return fang_creatures.VIEW_KIND.get(self.sub, self.kind)
        if self.kind == SOLDIER:
            return fang_village.WEAPONS[self.w or "bow"]["code"]
        if self.kind == VAMPIRE and self.stage == 3:
            return fang_vampire.VAMPIRE_S3_CODE  # N15: the winged look (S3, L7+), only in the rows of who sees it
        return self.kind

    def row(self):
        dead = self.state if self.state in (fang_vampire.DRAINED, fang_vampire.SINKING, fang_vampire.SINKING_DRAINED) else 4
        return [self.uid, self.code(), round(self.x * 10), round(self.y * 10), round(self.a) % 360,
                dead if not self.alive else self.state, max(0, round(100 * self.hp / self.max)) if self.max else 0]


class Game(Teach, Targets, BotPlans, BotWalls, BotDay, BotDim, BotLurk, BotVisit, BotPair, Assault, NightGame, BotNight, BotBrains, CreatureRules, Perception, VampireCore, SunRules, DuskReturn, Skills, Forge, PlanBuild, Bends, TownPlans, Repairs,
           Sabotage, Village, BaseGame):
    TICK = 20  # cto T1
    STATIC_MIN_S = 0.5  # RO4: a viewer's static (buildings, lights) is resent at most twice a second (room.py)
    SEND_EVERY = 2
    MAX_BOTS = 11
    TEAM_SEATS = 6
    TEAM_NAMES = TEAM_NAMES
    _seat_team = None
    HERO, VILLAGER, SOLDIER, CREATURE, VAMPIRE = HERO, VILLAGER, SOLDIER, CREATURE, VAMPIRE  # for the mixins
    HUMANS_SIDE, VAMPIRES_SIDE, WILD_SIDE = HUMANS, VAMPIRES, WILD
    STAG, HIND = STAG, HIND
    MAX_EVIDENCE = MAX_EVIDENCE
    MAX_WILD = MAX_WILD
    T_DETECT, GRID = T_DETECT, GRID
    REVEAL_RANGE = REVEAL_RANGE
    starter_torches = staticmethod(starter_torches)
    MAX_VILLAGERS, MAX_BUILDINGS, MAX_LIGHTS = MAX_VILLAGERS, MAX_BUILDINGS, MAX_LIGHTS

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        sp = self.settings.get("speed")
        self.speed = sp if sp in SPEED_CHOICES else "normal"  # S2: enums fall back to the defaults
        sk = self.settings.get("bot_skill")
        self.bot_skill = sk if sk in BOT_SKILLS else "normal"
        self.scenario = fang_dev.pick(self.settings)  # local-only verification setups (off in production)
        # step 10 B1: verify8 logs every damage event (t, attacker uid, kind, posted, target uid, amount); None elsewhere
        self.dmg_log = [] if self.scenario == "verify8" else None
        # N15 wings (W4): off in real matches until the W3b clips land; the `wings` dev scenario turns them on
        self.wings = fang_vampire.WINGS_LIVE or self.scenario == "wings"
        self.map_id = fang_maps.DEFAULT_MAP
        self.m = fang_maps.MAPS[self.map_id]
        self.map_hash = MAP_HASH
        self.nav = fang_maps.build_nav(self.m)
        self.shade = fang_shade.Shade(self.m)  # exact shade from the casters the client draws (cto SH7)
        x0, y0, x1, y1 = self.m["play"]
        self.play = (float(x0), float(y0), float(x1), float(y1))
        self.units: dict = {}  # uid -> Unit
        self.by_pid: dict = {}  # player id -> their unit's uid
        self.uid = 0
        self.lights: list = []  # [x, y, r, lit] torches and braziers (lit from dusk to dawn when paid: fang_village)
        tables = fang_light.Tables()
        self._light_tables, self._light_boxes = tables, (None, ())  # (the version of the buildings, those in the light's way)
        self._light_real, self._light_known = fang_light.Field(tables), fang_light.Field(tables)
        nav = self.nav
        self._light_home = fang_light.Field(tables, ((nav.x0, nav.y0, nav.cell, nav.w, nav.h), LIT_SPOT, SPOT_SLACK_M))
        self._home_key = None  # what `light_home` was made from
        self.buildings: dict = {}  # bid -> fang_village.Building
        self.starved = 0
        self.s0 = 0
        self.evidence: list = []
        self.ev_seq = 0  # evidence ids (step 8: a player's found pieces, K2)
        self.hv_ratio = 1.0  # H / V seats (N2 creature cap), set at begin
        self.static_version = 0
        self.seen = {HUMANS: set(), VAMPIRES: set()}  # uids each side sees (the last sight pass)
        # K2 + the owner's fog rule (2026-12-18): "if you can't see something anymore due to fog of war, whatever your
        # local state looks like should represent how it was the last time you saw it. this is true for humans and
        # vamps." Per side: bid -> (its row as that side last saw it, its light then), refreshed on every re-sight;
        # a building gone since stays until that side sees its spot again.
        self.vknown: set = set()  # building ids the vampire side has seen and still remembers (attack targets, S3)
        self.vknown_ver = 0
        self.vrows: dict = {}  # vampires' memory (owner uid 0 in every row)
        self.hrows: dict = {}  # humans' memory
        self.lost_builds: dict = {}  # buildings gone that the humans may still remember: bid -> Building as it was (`lost_known`)
        self.hknown_ver = 0
        self._mstatic = {}  # side -> ((static_version, memory version, light count), key, payload)
        self.sight_no = 0
        self.ugrid: dict = {}  # the last sight pass's uniform grid (T2): (cell i, j) -> units
        self.phase, self.left, self.day = clock_at(0.0, self.speed)
        self.sun = fang_sun.sun_at(0.0, self.speed)  # (azimuth, elevation): the renderer mirrors it (fangSun.ts)
        self.pair_checks = 0  # T2: sight pair checks in the last pass (a counting test reads it)
        self.started = False
        self._village_init()
        self._sun_init()
        self._vampire_init()
        self._night_init()  # step 10: dusk return (fang_night)
        self._skills_init()  # step 17a: villager skills, "given by hand" (fang_skills)
        self._repair_init()  # the villagers' Repair job (fang_repair)
        self._forge_init()  # step 18 (VS): the forge and the weapon rack (fang_forge)
        self._bends_init()
        self._town_init()  # step 26 (TP): the town plan, its offer and votes (fang_town)
        self._build_init()  # step 27a: who builds it (fang_build)
        self._targets_init()  # step 32 (ST): the village's standing targets (fang_targets)
        self._sabotage_init()  # step 11 (RP): a gate's bar, a brazier
        self._perception_init()  # step 7: per-player knowledge (perception.py)
        self._bots_init()  # step 9 (fang_bots)
        self._botnight_init()  # step 11 (fang_botnight)
        self._pair_init()  # VB4 (fang_pair)
        self._visit_init()  # VB: the vampire bot's nightly visit (fang_visit)
        self._dim_init()  # step 38, round 1: the wounded and the light (fang_dim)
        self._lurk_init()  # step 38 (LS): bots in the torch shadows (fang_lurk)
        self._plans_init()  # step 9 round 1 (fang_botplan)
        self._teach_init()  # first 10 minutes brief (fang_teach): night-1 cues, the coach

    # ------------------------------------------------------------ players (room.py: seat / add_bot(team) / add_player)
    def add_player(self, pid, name):
        if pid in self.by_pid:
            return True
        if len(self.by_pid) >= 12:
            return False
        side = self._seat_team if self._seat_team in (HUMANS, VAMPIRES) else self._smaller_side()
        if sum(1 for u in self._players() if u.side == side) >= self.TEAM_SEATS:
            side = 1 - side
            if sum(1 for u in self._players() if u.side == side) >= self.TEAM_SEATS:
                return False
        self.names[pid] = name
        if side == HUMANS:
            spots = self.m["spawns"]["heroes"]
            x, y = spots[sum(1 for u in self._players() if u.side == HUMANS) % len(spots)]
            u = self._unit(HERO, HUMANS, x, y, HERO_HP, HERO_SPEED, pid)
            u.home = (self.m["village"]["x"], self.m["village"]["y"], 25.0)
        else:
            # one vampire per nest area first (A, B, C), then the second spots: spread over the map
            areas = [[s for s in a["spots"] if not s["night_exit_only"]] for a in self.m["nest_areas"]]
            spots = [a[i] for i in range(max(len(a) for a in areas)) for a in areas if i < len(a)]
            sp = spots[sum(1 for u in self._players() if u.side == VAMPIRES) % len(spots)]
            x, y = sp["x"], sp["y"]
            u = self._unit(VAMPIRE, VAMPIRES, x, y, 1, VAMPIRE_SPEED, pid)
            u.home = (x, y, 0.0)
        self.by_pid[pid] = u.uid
        return True

    def seat(self, pid, name, team) -> bool:
        """A player from the lobby's seat on `team` (0 Humans, 1 Vampires)."""
        self._seat_team = team
        try:
            return self.add_player(pid, name)
        finally:
            self._seat_team = None

    def add_bot(self, team=None):
        self._seat_team = team
        try:
            return super().add_bot()
        finally:
            self._seat_team = None

    @property
    def seats(self):
        """Player id -> their hero / vampire (the rejoin suite's per-seat record)."""
        return {pid: self.units[uid] for pid, uid in self.by_pid.items()}

    def _players(self):
        return (self.units[u] for u in self.by_pid.values())

    def _smaller_side(self):
        h = sum(1 for u in self._players() if u.side == HUMANS)
        v = sum(1 for u in self._players() if u.side == VAMPIRES)
        return HUMANS if h <= v else VAMPIRES

    def _unit(self, kind, side, x, y, hp, base, pid=None):
        self.uid += 1
        u = Unit(self.uid, kind, side, x, y, hp, base, pid)
        self.units[u.uid] = u
        return u

    # ------------------------------------------------------------ spawns past a cap are no-ops (cto)
    def spawn(self, kind, side, x, y, owner=None, sub=None):
        """A villager, creature or herd animal (steps 5-9 grow these); None when its cap is reached."""
        units = self.units.values()
        if kind in (VILLAGER, SOLDIER):
            if sum(1 for u in units if u.kind in (VILLAGER, SOLDIER) and u.alive) >= MAX_VILLAGERS:
                return None
            hp = fang_village.SOLDIER_HP if kind == SOLDIER else fang_village.WORKER_HP
            return self._unit(kind, HUMANS, x, y, hp, HERO_SPEED)
        if kind == CREATURE and side == VAMPIRES:
            mine = sum(1 for u in units if u.kind == CREATURE and u.side == VAMPIRES and u.alive and u.pid == owner)
            if mine >= CREATURES_PER_VAMPIRE or sum(1 for u in units if u.kind == CREATURE and u.side == VAMPIRES
                                                    and u.alive) >= MAX_CREATURES:
                return None
            return self._creature(VAMPIRES, x, y, sub, owner)
        if kind in (CREATURE, STAG, HIND):
            if sum(1 for u in units if u.side == WILD and u.alive) >= MAX_WILD:
                return None
            if kind == CREATURE:
                return self._creature(WILD, x, y, sub, None)
            return self._unit(kind, WILD, x, y, 60, HERD_SPEED)
        return None

    def _creature(self, side, x, y, sub, owner):
        sp = fang_creatures.SPECIES.get(sub) or fang_creatures.SPECIES["wolf"]
        u = self._unit(CREATURE, side, x, y, sp["hp"], sp["speed"])
        u.sub = sub if sub in fang_creatures.SPECIES else "wolf"
        u.pid = owner
        return u

    def _herd_animal(self, i, kind):
        """A stag or hind grazing in herd i; None past the wild cap."""
        hd = self.m["herds"][i]
        a, d = self.rng.uniform(0, 2 * math.pi), self.rng.uniform(0, hd["r"])
        x, y = self._walkable(hd["x"] + d * math.cos(a), hd["y"] + d * math.sin(a))
        u = self.spawn(kind, WILD, x, y)
        if u:
            u.home = (hd["x"], hd["y"], hd["r"])
            u.wait = self.rng.uniform(0, 6)
            u.herd = i
            if self._herds is not None:
                self._herds[1][i].append(u)
        return u

    def regrow_herds(self):
        """N3, at dawn: each herd gains ceil(0.25 x alive) (fang_village.herd_regrowth); an extinct herd never
        regrows; the wild cap still holds."""
        for i in range(len(self.m["herds"])):
            for _ in range(fang_village.herd_regrowth(self.herd_alive(i))):
                if self._herd_animal(i, STAG if self.rng.random() < 0.25 else HIND) is None:
                    return

    def add_light(self, x, y, r=TORCH_R):
        """A bare lit light (tests and the max-load state); torches and braziers add theirs when built."""
        if len(self.lights) >= MAX_LIGHTS:
            return False
        self.lights.append([round(float(x), 1), round(float(y), 1), r, 1])
        self.static_version += 1
        return True

    def add_building(self, x0, y0, x1, y1, h, kind="wall"):
        """A finished building on exactly this rect with this shade box (tests and the max-load state); players build
        through `place_building` (fang_village), which snaps to the grid, charges and checks."""
        if len(self.buildings) >= MAX_BUILDINGS:
            return None
        bid = self._new_bid()
        b = Building(bid, kind, x0, y0, x1, y1, f=0 if (x1 - x0) >= (y1 - y0) else 1)
        b.done, b.solid, b.box = True, True, (x0, y0, x1, y1, h)
        b.door = (b.cx, b.y1 + 1.0)
        self.buildings[bid] = b
        self.bucket_add(b)
        self.nav.add_building(bid, x0, y0, x1, y1, h)
        self.shade.add_box(("b", bid), x0, y0, x1, y1, h)
        self.static_version += 1
        return bid

    def add_evidence(self, x, y, kind="carcass"):
        """N11: past the cap the oldest piece goes first."""
        self.ev_seq += 1
        self.evidence.append({"id": self.ev_seq, "x": x, "y": y, "k": kind, "t": self.t})
        del self.evidence[:-MAX_EVIDENCE]

    # ------------------------------------------------------------ start
    def begin(self):
        if self.started:
            return
        self.started = True
        # a side nobody sat on gets one bot (open seats are bots: a match always has both sides)
        for side in (HUMANS, VAMPIRES):
            if not any(u.side == side for u in self._players()):
                self.add_bot(side)
        h = sum(1 for u in self._players() if u.side == HUMANS)
        v = sum(1 for u in self._players() if u.side == VAMPIRES)
        hp = vampire_hp(START_LEVEL, h, v)
        for u in self._players():
            if u.kind == VAMPIRE:
                u.hp = u.max = hp
        self._vc_first |= set(self.by_pid)
        self._tg_first |= set(self.by_pid)
        self._village_begin(h, v)  # storehouse, starter torches, villagers, stock, berries (fang_village)
        self._vampire_begin(h, v)  # k_V, nests (fang_vampire)
        self.vknown = set(self.buildings)  # the starter village is known to everyone
        self.vrows = {bid: (self._vrow(b), self._light_of(b)) for bid, b in self.buildings.items()}
        self.hrows = {bid: (b.row(), self._light_of(b)) for bid, b in self.buildings.items()}
        s0 = self.s0
        # herd animals: clamp(ceil(S0/3), 6, 16) in the map's herds (N2), stags and hinds
        n = max(6, min(16, math.ceil(s0 / 3)))
        for i in range(n):
            self._herd_animal(i % len(self.m["herds"]), STAG if i % 4 == 0 else HIND)
        self.herd_floor = [fang_village.spare_floor(self.herd_alive(i)) for i in range(len(self.m["herds"]))]
        self._creatures_begin(h, v)  # step 8: wild bears, boars, wolves at the dens (N2)
        if self.scenario:
            fang_dev.apply(self, self.scenario)
        self._town_begin()
        self._sight()

    def _walkable(self, x, y):
        k = self.nav.cell_of(x, y)
        if k >= 0 and self.nav.walk[k]:
            return x, y
        near = self.nav.cells_near(x, y, 6)
        return self.nav.center(near[0]) if near else (x, y)

    # ------------------------------------------------------------ input (never trusted: cto S1/S2)
    ACTS = ("move", "stop", "order", "place", "cancel", "upgrade", "settler", "ring", "attack", "feed", "hide", "nest",
            "ritual", "burn", "drop", "arm", "wing", "sweep", "follow", "unfollow", "cmd", "sabotage", "forge", "plan", "target")

    def command(self, pid, msg):
        if not isinstance(msg, dict) or self.result:
            return
        t = msg.get("t")
        if t not in self.ACTS:
            return
        uid = self.by_pid.get(pid)
        u = self.units.get(uid) if uid is not None else None
        if u is None or pid in self.bots:
            return
        if t == "target":  # ST-R1: the one act a fallen player still has
            self.target_act(pid, u, msg)
            return
        if not u.alive:
            return
        if "u" in msg and msg.get("u") != u.uid:
            # S2: move only your own hero / vampire, or (step 8) your own enchanted creature by day
            c = self.controlled(pid, u, msg.get("u")) if t in ("move", "stop", "attack") else None
            if c is not None:
                self.creature_command(c, t, msg)
            return
        if t == "stop":
            u.mx = u.my = 0.0
            return
        if t == "burn":  # step 9 (N9): a hero at a nest's entrance by day; a refusal says why (step 7, FC5)
            if not self.start_burn(u) and u.kind == HERO:
                why = self.burn_refusal(u, fang_bots.BURN_W)
                if why:
                    self.refuse(pid, why)
            return
        if t == "sabotage":  # RP-R14: break a gate's bar, tear down a brazier
            if u.kind == VAMPIRE:
                self.sabotage_act(pid, u, msg)
            return
        if t in ("attack",) + fang_vampire.VAMPIRE_ACTS:
            self.vampire_act(pid, u, t, msg)  # step 6; every bad case a no-op (S2/S3)
            return
        if t != "move":
            self.village_act(pid, u, t, msg)  # humans only; every bad case a no-op (S2)
            return
        dx, dy = num(msg.get("dx"), 0, -1, 1), num(msg.get("dy"), 0, -1, 1)
        n = math.hypot(dx, dy)
        if n > 1:
            dx, dy = dx / n, dy / n
        if u.act is not None and u.act[0] == "cover":
            # N16: only a move begun after H breaks the cover (held keys re-send twice a second): an input other
            # than the one held when it began; letting go re-arms it
            if (dx, dy) == u.cover_in:
                return
            u.cover_in = (dx, dy)
            if not (dx or dy):
                return
            self.resume_drag(u)  # a new move during the cover drags again, not hidden
        elif (dx or dy) and u.act is not None:
            if u.act[0] == "drag":
                pass  # N16: the move keys steer the drag (fang_vampire._drag_tick)
            else:
                self.cancel_act(u)  # walking away breaks a feed (or a ritual, a burn)
        u.mx, u.my = dx, dy

    def let_go(self, pid):
        """An away player's hero or vampire stands still: no held keys, no attack order, for it or for the creatures it
        was steering. What it was doing on the spot (a feed, a ritual, a burn, a sabotage) runs its course,
        and villagers keep the orders they were given."""
        u = self.units.get(self.by_pid.get(pid))
        if u is None:
            return
        for o in [u] + self.my_creatures(pid):
            o.mx = o.my = 0.0
            o.target = None

    # ------------------------------------------------------------ simulation
    def step(self, dt):
        if self.result:
            return
        self.t += dt
        was = self.phase
        self.phase, self.left, self.day = clock_at(self.t, self.speed)
        self.sun = fang_sun.sun_at(self.t, self.speed)
        self._light_tick()
        t0 = time.perf_counter()
        self._advance_layers()  # SH4: live buckets, the coming one time-sliced
        shade_s = time.perf_counter() - t0
        if (self.phase == "night") != (was == "night"):
            self.emit("phase", p=self.phase)  # global: everyone knows night falls
        if self.phase != was and self.started:
            self.on_phase(was, self.phase)  # torches burn at dusk, upkeep at dawn (fang_village)
        if self.started:
            self.villagers_step(dt)
            self._town_tick()
            self.pair_tick()  # VB4
            self._gap_tick()
            self.asks_tick()
        for u in self.units.values():
            if not u.alive:
                continue
            if u.retreat is not None and not self.struck_on_way(u):
                self._steer_retreat(u)
            elif u.kind == CREATURE:
                if self.started:
                    self.creature_ai(u, dt)  # step 8: wild, ritual-held, following, the player's or hunting
                else:
                    self._wander(u, dt)
            elif u.pid is not None and u.pid in self.bots:
                self._bot(u, dt)
            elif u.pid is None and u.kind not in (VILLAGER, SOLDIER):
                self._wander(u, dt)
            if u.post is None:
                self._move(u, dt)
        if self.started:
            # blood, last tick's sun seconds as damage, feed / hide, strikes, sleep (fang_vampire); before the sight
            # pass, so a unit that dies this tick sees nothing this tick
            self.vampire_step(dt)
        spent = self.shade.spent
        self._sight()
        if self._vgate_dirty:
            self._gates_known()  # RP-R15: once a tick at most
        if self.started:
            self.teach_tick()  # first 10 minutes item 2: player vampires' light exposure, the torchlight telegraph
        self.perceive()  # step 7: one slice of the players' eyes, towers, reports, notices (K1/K4/K5, CL6)
        t0 = time.perf_counter()
        self._sun_units(dt)  # SH5 look-ahead / retreat / grace, burn seconds (fang_sunrules)
        self.shade_ms = 1000 * (shade_s + time.perf_counter() - t0 + self.shade.spent - spent)
        self._win()

    def _move(self, u, dt):
        if u.act is not None and u.act[0] == "drag":
            return  # N16: a dragging vampire moves with its body in fang_vampire._drag_tick
        carrying = fang_village.CARRYING <= u.state < fang_village.WORKING
        if not (u.mx or u.my):
            if u.state == 1 or carrying:
                u.state = 0  # standing (a path request's wait too): idle, never a carry walk in place
            return
        v = fang_maps.unit_speed(u.base, self.speed) * u.mult * dt
        nx, ny = u.x + u.mx * v, u.y + u.my * v
        u.a = math.degrees(math.atan2(u.my, u.mx))
        if (u.state not in (3,) and u.state < fang_village.CARRYING) or (carrying and not u.carry):
            u.state = 1  # a carry state always has a load (an empty walker walks)
        if self.posts:
            nx, ny = self._round_posts(u.x, u.y, nx, ny)
        if self.nav.rocks:
            nx, ny = self._round_rocks(u.x, u.y, nx, ny, u.slide if u.pid is not None and u.pid not in self.bots else 0)
        s = u.side
        young = self.young(u)  # SH5: a young vampire's step into the sun is refused like a wall
        # a creature stays on cells a path can start from, and so does a vampire bot (VB2a: it wedged in its Hollow)
        free = self._free_nav if u.kind == CREATURE or u.kind == VAMPIRE and u.pid in self.bots else self._free
        player = u.pid is not None and u.pid not in self.bots  # #9: a player's own WASD (bots and AI keep their moves)
        if free(nx, ny, s) and (not young or self.step_ok(u, nx, ny)):
            u.x, u.y = nx, ny
        elif (nx != u.x or not player) and free(nx, u.y, s) and (not young or self.step_ok(u, nx, u.y)):
            u.x = nx  # (a player's axis try must move: a straight key's other axis is no step, so the slide below runs)
        elif (ny != u.y or not player) and free(u.x, ny, s) and (not young or self.step_ok(u, u.x, ny)):
            u.y = ny
        elif player and not (young and free(nx, ny, s)) and self._slide(u, v, free, s, young):  # the sun's edge: no slide
            pass  # audit 2026-12-20 #9: WASD into a corner, a trunk or a rock seam slides along it
        else:
            u.goal = None  # blocked: a wanderer picks a new goal
            if carrying:
                u.state = 0  # stuck in place: idle, not a carry walk

    SLIDE_REACH = (0.3, 0.6, 0.9, 1.2)  # audit 2026-12-20 #9: how far aside (m) a blocked WASD step looks for a way past

    def _slide(self, u, v, free, s, young) -> bool:
        """A player's WASD step blocked straight on, that neither the rock rounding nor the axis tries could move (a
        straight key into a trunk's or a corner's face, a stair-stepped edge): if the way ahead is open from a spot up
        to 1.2 m aside, the walker steps sideways toward it (the nearer side; on a tie the side it slid to last, so it
        never flips a tick). Pressing flat into a straight wall finds no open way within reach and stays put, as it
        should; so does a notch with rock on both sides."""
        n = math.hypot(u.mx, u.my) or 1.0
        fx, fy = u.mx / n, u.my / n
        for reach in self.SLIDE_REACH:
            for sg in (u.slide, -u.slide):
                px, py = -fy * sg, fx * sg  # sg +1: to the left of the heading
                ax, ay = u.x + px * reach, u.y + py * reach
                if not free(ax, ay, s) or not free(ax + fx * v, ay + fy * v, s) or (young and not self.step_ok(u, ax, ay)):
                    continue
                d = min(v, reach)
                nx, ny = u.x + px * d, u.y + py * d
                if self.nav.rocks and self.nav.in_rock(nx, ny) is not None:
                    continue
                if free(nx, ny, s) and (not young or self.step_ok(u, nx, ny)):
                    u.x, u.y, u.slide = nx, ny, sg
                    return True
        return False

    def on_phase(self, was, now):
        """Torches at dusk, upkeep at dawn (fang_village); a starving vampire dies at dawn, a bot-run village goes in
        at dusk and back out at dawn (fang_vampire)."""
        super().on_phase(was, now)
        if now == "dawn":
            for v in self.units.values():
                if v.kind == VAMPIRE and v.alive and v.act is not None and v.act[0] in ("drag", "cover"):
                    self.drop_body(v)  # N16: hide is night only; dawn drops the body
            self.at_dawn_starve()
        self.creatures_phase(was, now)  # step 8: the day / night control switch
        if now == "dawn" and was == "night":
            self.town_dawn()
            self.creatures_dawn()  # step 8 review: after the herds' regrowth (fang_village._dawn), dens refill
        self.village_night(now)
        if now == "night":
            self.night_game()  # VB4 item 6 (fang_nightgame)
        self.night_summary_phase(was, now)  # step 11: the night's lines at dawn (own side only)

    def _round_posts(self, x, y, nx, ny):
        """A step from x, y to nx, ny that would end inside a torch post's circle slides along it instead (head-on:
        round its left side), so a post never stops a walker the way a blocked cell does."""
        for px, py in self.posts.values():
            dx, dy = nx - px, ny - py
            if abs(dx) >= TORCH_POST_R or abs(dy) >= TORCH_POST_R:
                continue
            d = math.hypot(dx, dy)
            if d >= TORCH_POST_R:
                continue
            mx, my = nx - x, ny - y
            step = math.hypot(mx, my)
            ox, oy = x - px, y - py
            o = math.hypot(ox, oy) or 1e-9
            n = (ox / o, oy / o)  # from the post to the walker
            inward = mx * n[0] + my * n[1]
            tx, ty = (mx - inward * n[0], my - inward * n[1]) if inward < 0 else (mx, my)
            if math.hypot(tx, ty) < 0.2 * step:  # straight at it: go round
                tx, ty = -n[1] * step, n[0] * step
            nx, ny = x + tx, y + ty
            dx, dy = nx - px, ny - py
            d = math.hypot(dx, dy) or 1e-9
            if d < TORCH_POST_R:
                nx, ny = px + dx / d * TORCH_POST_R, py + dy / d * TORCH_POST_R
        return nx, ny

    ROUND_HEAD_ON = 0.2  # a tangent under this share of the step counts as head-on (as the torch posts)
    ROUND_EASE = 0.5  # audit 2026-12-20 #9: a player pressing head-on eases round the rock at this share of the step

    def _round_rocks(self, x, y, nx, ny, side=0):
        """A step that would end inside a boulder's walk ellipse keeps only its part along the rock (live 6a: WASD
        slides round a round rock instead of wedging). Straight at it: an AI walker stops at its surface; a player
        (`side` +1 / -1, the side it last slid to) eases round it at half the step (audit 2026-12-20 #9)."""
        r = self.nav.in_rock(nx, ny)
        if r is None:
            return nx, ny
        ex, ey, rx, ry = r
        gx, gy = (x - ex) / (rx * rx), (y - ey) / (ry * ry)  # outward normal at the walker
        g = math.hypot(gx, gy) or 1e-9
        gx, gy = gx / g, gy / g
        mx, my = nx - x, ny - y
        inward = mx * gx + my * gy
        tx, ty = (mx - inward * gx, my - inward * gy) if inward < 0 else (mx, my)
        step = math.hypot(mx, my)
        if side and math.hypot(tx, ty) < self.ROUND_HEAD_ON * step:
            tx, ty = -gy * side * step * self.ROUND_EASE, gx * side * step * self.ROUND_EASE
        nx, ny = x + tx, y + ty
        q = math.hypot((nx - ex) / rx, (ny - ey) / ry)
        if q < 1.0:  # still inside (the surface curves): back out along the radius onto it
            nx, ny = ex + (nx - ex) / q * 1.0001, ey + (ny - ey) / q * 1.0001
        return nx, ny

    def near_post(self, x, y, r=TORCH_POST_R):
        return any(math.hypot(x - px, y - py) < r for px, py in self.posts.values())

    def _free(self, x, y, side=HUMANS):
        """Walkable for `side`: gates pass humans only (S2 gate)."""
        x0, y0, x1, y1 = self.play
        if not (x0 + 1 <= x <= x1 - 1 and y0 + 1 <= y <= y1 - 1):
            return False
        k = self.nav.cell_of(x, y)
        if k < 0 or self.nav.in_rock(x, y) is not None:
            return False
        if k in self.nav.rock_cells:  # a boulder's cell: walkable wherever outside its ellipse
            return True
        return self.nav.walk[k] == 1 and (side == HUMANS or not self.nav.barred[k])

    def _free_nav(self, x, y, side=HUMANS):
        """As _free, and on a nav-walkable cell: a creature (wild or a vampire's) never steps onto a boulder's cell
        outside its ellipse, where no path starts, so its pathed moves (flee, home) can always leave (verify8 wolf)."""
        if not self._free(x, y, side):
            return False
        k = self.nav.cell_of(x, y)
        return self.nav.walk[k] == 1

    def _wander(self, u, dt):
        """Herds graze around their herd centre: amble to a spot, graze a while, amble on (stand-ins do the same)."""
        if u.wait > 0:
            u.wait -= dt
            u.mx = u.my = 0.0
            u.state = 3 if u.kind in (STAG, HIND) else 0
            return
        if u.goal is None:
            hx, hy, hr = u.home
            a, d = self.rng.uniform(0, 2 * math.pi), self.rng.uniform(0, max(hr, 1.0))
            u.goal = (hx + d * math.cos(a), hy + d * math.sin(a))
        gx, gy = u.goal
        dx, dy = gx - u.x, gy - u.y
        d = math.hypot(dx, dy)
        if d < 0.6:
            u.goal = None
            u.wait = self.rng.uniform(3, 9) * fang_maps.time_factor(self.speed)
            u.mx = u.my = 0.0
            return
        if self.wander_stuck(u, d):
            u.goal = None  # a rock in its way: another spot (fang_nightgame)
            u.mx = u.my = 0.0
            return
        u.state = 1
        u.mx, u.my = dx / d, dy / d

    def _bot(self, u, dt):
        """Step 6 (fang_vampire): a vampire bot feeds on what its side sees, goes home by dawn and sleeps; a hero bot
        walks the village by day, is inside the torch ring by night and strikes only a vampire it detects. Before
        `begin` (no village yet) the 4b wander below."""
        if self.started:
            if u.kind == VAMPIRE:
                self.vampire_bot(u, dt)
            else:
                self.hero_bot(u, dt)
            return
        if u.kind == VAMPIRE:
            vx, vy = self.m["village"]["x"], self.m["village"]["y"]
            nx, ny, _ = u.home
            if self.night():
                a = math.atan2(ny - vy, nx - vx)
                cx, cy, r = vx + 60 * math.cos(a), vy + 60 * math.sin(a), 15.0
            else:
                cx, cy, r = nx, ny, 0.0
            if u.goal is None or math.hypot(u.goal[0] - cx, u.goal[1] - cy) > r + 1:
                a, d = self.rng.uniform(0, 2 * math.pi), self.rng.uniform(0, r)
                u.goal = (cx + d * math.cos(a), cy + d * math.sin(a))
                u.wait = 0.0
        elif u.goal is None:
            hx, hy, hr = u.home
            a, d = self.rng.uniform(0, 2 * math.pi), self.rng.uniform(4, hr)
            u.goal = (hx + d * math.cos(a), hy + d * math.sin(a))
        self._seek(u, dt)

    def _seek(self, u, dt):
        if u.wait > 0:
            u.wait -= dt
            u.mx = u.my = 0.0
            return
        if u.goal is None:
            return
        dx, dy = u.goal[0] - u.x, u.goal[1] - u.y
        d = math.hypot(dx, dy)
        if d < 0.8:
            u.goal = None
            u.wait = self.rng.uniform(2, 6)
            u.mx = u.my = 0.0
            return
        u.mx, u.my = dx / d, dy / d

    # ------------------------------------------------------------ sight (N11, simple radius; cto T2 grid, K2)
    def night(self):
        return self.phase == "night"

    def shaded(self, x, y, who=None) -> bool:
        """Out of the sun at x, y now (cto SH3 `shaded()`: the vampire sun check and hiding in shadow): asks with the
        sun. `who` (a unit id) lets a unit that stands still under a slowly turning sun keep its answer (gate)."""
        return self.shade_depth(x, y, who, 1) > 0

    def shade_depth(self, x, y, who=None, need=2) -> int:
        """Casters between x, y and the sun now, up to `need` (CL1: 0 sun, 1 shade, 2 deep). Night: `need`. In a burnt nest
        0: its shade is gone until dusk (N9). Sight, the burn, a vampire's own status and the bots all ask here."""
        if self.sun[1] <= 0:
            return need
        if self.burnt and self.burnt_at(x, y):
            return 0
        if who is not None:
            return self.shade.gated(who, x, y, self.sun, need)
        return self.shade.depth(x, y, self.sun, need)

    def shade_layer(self, b):
        """cto SH3: bucket b's layer on the nav cells (1 = shaded), static + buildings."""
        return self.shade.layer(b)

    def lights_on(self):
        return self.phase != "day"  # torches burn from dusk to dawn

    def sight_range(self, side, lit=False) -> float:
        """How far `side` sees now: its range on open ground, or to a unit in a lit pool (lights burn dusk to dawn)."""
        r = SIGHT[side]["night" if self.night() else "day"]
        return r["lit"] if lit and self.lights_on() else r["see"]

    def light_real(self):
        """The lights and buildings as they are now (LS-R6: the one place that answers how light a spot is,
        `fang_light.light`). For what is seen and hit, never for a side's choices: `light_home`, `light_known`."""
        ver = (self.static_version, len(self.buildings))
        if self._light_boxes[0] != ver:
            self._light_boxes = (ver, fang_light.boxes([b.row() for b in self.buildings.values()]))
        self._light_real.set(self.lights, self._light_boxes[1])
        return self._light_real

    def light_home(self):
        """The lights and buildings as the humans remember them (LS-R7): the recall, waiting spots, repairs, targets."""
        real = self.light_real()
        key = (self.static_version, self.sab_ver, self.hknown_ver, real.lights)
        if self._home_key != key:
            self._home_key = key
            self._light_home.set(self._lights_seen(self.hrows), fang_light.boxes([row for row, _ in self.hrows.values()]))
        return self._light_home

    def _light_tick(self):
        """LS-R5: the tables still to be made, a few a tick over all three views; by day too, so dusk has them."""
        self._light_tables.tick()
        self.light_home()
        for field in (self._light_real, self._light_home, self._light_known):
            field.step()
        if self.started:
            self.lurk_tick()
            self.torch_tick()

    def torch_light(self, x, y) -> float:
        """The brightest lit pool at x, y (N13: 1 - 0.6 (d / R)^2 inside R), from dusk to dawn."""
        return self.light_real().at(x, y) if self.lights_on() else 0.0

    def pool_light(self, x, y) -> float:
        """`torch_light` with every shadow counted as lit: what the losses are told by ("outside the light": a shadow in
        town would give a building away) and how the vampire bots plan everything but a lurk (step 38, fang_lurk)."""
        return self.light_real().pool(x, y) if self.lights_on() else 0.0

    def light_level(self, x, y, torch=None, exact=True, who=None) -> float:
        """CL1: 0..1 light at x, y now: sun / shade / deep shade by day (the exact query, `exact`), the moon by night,
        the brightest pool from dusk to dawn. `torch` = a precomputed torch_light (the sight pass)."""
        night = self.night()
        depth = 0 if night or not exact else self.shade_depth(x, y, who)
        return fang_sun.light(night, depth, (self.torch_light(x, y) if torch is None else torch,))

    def detects(self, observer, vampire) -> bool:
        """CL2, the one detection rule for human players' views and human bots: in range and lit enough (light >=
        T_DETECT), or revealed to this one character by touch or attack (fang_sunrules)."""
        d2 = (observer.x - vampire.x) ** 2 + (observer.y - vampire.y) ** 2
        if vampire.light >= T_DETECT and d2 <= max(self.sight_range(HUMANS), self.sight_range(HUMANS, vampire.lit)) ** 2:
            return True
        return self.revealed(observer, vampire) and d2 <= REVEAL_RANGE ** 2

    def sees(self, viewer, target) -> bool:
        """Does `viewer` (a unit) see `target` right now? The one rule the sight pass, the views, the bots (step 7) and
        the tests share. Humans see a vampire only by `detects` (dark = hidden at any range)."""
        d2 = (viewer.x - target.x) ** 2 + (viewer.y - target.y) ** 2
        if viewer.side not in SIGHT:
            return d2 <= SIGHT_WILD ** 2
        if viewer.kind == CREATURE:  # N11: an enchanted creature's eyes (bear 25, boar 20, wolf 35 m)
            return d2 <= self.creature_sight(viewer) ** 2
        if viewer.side == HUMANS and target.kind == VAMPIRE:
            return self.detects(viewer, target)
        return d2 <= max(self.sight_range(viewer.side), self.sight_range(viewer.side, target.lit)) ** 2

    def _sight(self):
        """Who each side sees, through one uniform grid rebuilt once a pass (T2): a viewer checks only the cells within
        its largest radius, so a lone unit with nothing near costs 0 pair checks."""
        grid: dict = {}
        on = self.lights_on()
        field = self.light_real()  # step 5: a unit asks only the lights of its own square
        light_at, pool_at = field.at, field.pool
        # per viewing side: (x, y, u) of the units it could see, out of every pool / in one (the pair filter below;
        # the step 5 play area is under 2 GRID cells across, so one list per side beats any cell walk)
        dark = {HUMANS: [], VAMPIRES: []}
        litg = {HUMANS: [], VAMPIRES: []}
        for u in self.units.values():
            if not u.alive:
                continue
            ux, uy = u.x, u.y
            cx, cy = int(ux // GRID), int(uy // GRID)
            grid.setdefault((cx, cy), []).append(u)
            torch = light_at(ux, uy) if on else 0.0
            u.lit = torch >= T_DETECT  # inside a drawn pool (its edge is exactly T_DETECT) and in no shadow
            u.in_pool = u.lit or on and pool_at(ux, uy) >= T_DETECT
            if u.kind == VAMPIRE:  # shade rays for vampires only (SH7)
                depth = 0 if self.night() else self.shade_depth(u.x, u.y, u.uid)
                u.in_shade = depth > 0
                u.light = fang_sun.light(self.night(), depth, (torch,))
            else:
                u.light = fang_sun.light(self.night(), 0, (torch,))
            e = (ux, uy, u)
            to = litg if u.lit else dark
            if u.side != HUMANS:
                to[HUMANS].append(e)
            if u.side != VAMPIRES:
                to[VAMPIRES].append(e)
        self.ugrid = grid
        self._touch_reveals()  # CL2: a touch this tick reveals in this tick's sight (on this pass's grid)
        checks = 0
        seen = {HUMANS: set(), VAMPIRES: set()}
        private: dict = {}  # observer uid -> vampires it sees by a reveal only (never the side's, CL2)
        # step 5 (90 m map: every unit was in a viewer's 5 x 5 GRID reach): pairs come from two lists per side, units
        # out of every pool and units in one, each read out to the farthest the viewer could see that kind of target
        # (`sees` / `detects` decide the rest, unchanged): unlit to the side's open-ground range, lit to its lit
        # range, a vampire-side creature to its eyes, a human holding a reveal to REVEAL_RANGE (CL2).
        rng = {side: (self.sight_range(side), max(self.sight_range(side), self.sight_range(side, True)))
               for side in (HUMANS, VAMPIRES)}
        reveals = self.reveals
        for v in self.units.values():
            if not v.alive or v.side not in (HUMANS, VAMPIRES):
                continue
            out = seen[v.side]
            vx, vy, vs = v.x, v.y, v.side
            if v.kind == CREATURE:
                rs = rl = self.creature_sight(v)
            elif vs == HUMANS and reveals.get(v.uid):
                rs = rl = max(rng[vs][1], REVEAL_RANGE)
            else:
                rs, rl = rng[vs]
            rs2, rl2 = rs * rs, rl * rl
            cand = [t for x, y, t in dark[vs] if (vx - x) ** 2 + (vy - y) ** 2 <= rs2]
            if litg[vs]:
                cand += [t for x, y, t in litg[vs] if (vx - x) ** 2 + (vy - y) ** 2 <= rl2]
            for t in cand:
                if t.uid in out:
                    continue
                checks += 1
                if v.side == HUMANS and t.kind == VAMPIRE:
                    if self.detects(v, t):
                        if t.light >= T_DETECT and self._lit_seen(v, t):
                            out.add(t.uid)
                        else:
                            private.setdefault(v.uid, set()).add(t.uid)
                elif self.sees(v, t):
                    out.add(t.uid)
        self.pair_checks = checks
        if self.bodies or self.ghosts:
            for side, ids in self.bodies_seen(grid).items():
                seen[side] |= ids  # step 6: bodies in sight (feed / hide targets, evidence)
        self.seen = seen
        self.private = private
        self.ugrid = grid
        self.sight_no += 1
        if self.sight_no % 5 == 0:  # cto T1: the two sides on different passes
            self._side_sees_buildings(VAMPIRES)
        elif self.sight_no % 5 == 2:
            self._side_sees_buildings(HUMANS)

    def _lit_seen(self, v, t):
        d2 = (v.x - t.x) ** 2 + (v.y - t.y) ** 2
        return d2 <= max(self.sight_range(HUMANS), self.sight_range(HUMANS, t.lit)) ** 2

    def near(self, x, y, r):
        """Units within the grid cells around x, y that a radius r can reach (T2; the last sight pass's grid)."""
        out = []
        n = int(r // GRID) + 1
        cx, cy = int(x // GRID), int(y // GRID)
        for i in range(cx - n, cx + n + 1):
            for j in range(cy - n, cy + n + 1):
                out.extend(self.ugrid.get((i, j), ()))
        return out

    @staticmethod
    def _vrow(b):
        """The vampire side's snapshot of a building row: as seen, never whose it is (owner uid 0)."""
        r = b.row()
        if len(r) > 10:
            r[10] = 0
        return r

    @staticmethod
    def _light_of(b):
        return list(b.light) if b.light is not None else None

    def _vampires_see_buildings(self, only=None):
        self._side_sees_buildings(VAMPIRES, only)

    def _side_sees_buildings(self, side, only=None, force=False, burning=False):
        """The fog rule (K2, owner 2026-12-18): a building (or site) is in a side's static as that side last saw it.
        One of its units sees it within its sight radius (a lit light reaches the lit radius at night): its row (and
        light) is snapshotted, refreshed on every re-sight; unseen, stage, HP, solid and stone changes don't show. A
        building gone since stays until one of that side's units sees its spot. Checked every 5th sight pass for every
        building, and once for a new one as it is placed (`only`; `force`: the placer's own site, always in sight;
        `burning`: a light that goes out now is seen from as far as it was)."""
        mem = self.vrows if side == VAMPIRES else self.hrows
        check = only if only is not None else list(self.buildings.values())
        r = SIGHT[side]["night" if self.night() else "day"]
        if only is None:  # the sight pass: its unit grid (T2) folded to this side's occupied cells, so a building
            # skips every cell out of its reach and looks only at that side's units in the rest
            cells = []
            for (i, j), us in self.ugrid.items():
                pts = [(u.x, u.y) for u in us if u.side == side and u.alive]
                if pts:
                    cells.append((i * GRID, j * GRID, (i + 1) * GRID, (j + 1) * GRID, pts))

            def eyes_near(x, y, reach):
                r2 = reach * reach
                for x0, y0, x1, y1, pts in cells:
                    dx = x0 - x if x < x0 else x - x1 if x > x1 else 0.0
                    dy = y0 - y if y < y0 else y - y1 if y > y1 else 0.0
                    if dx * dx + dy * dy > r2:
                        continue
                    for ux, uy in pts:
                        if math.hypot(ux - x, uy - y) <= reach:
                            return True
                return False
        else:
            eyes = [u for u in self.units.values() if u.alive and u.side == side]

            def eyes_near(x, y, reach):
                return any(math.hypot(u.x - x, u.y - y) <= reach for u in eyes)
        changed = False
        for b in check:
            reach = r["lit"] if burning or b.light is not None and b.light[3] and self.phase != "day" else r["see"]
            reach += math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2
            if force or eyes_near(b.cx, b.cy, reach):
                snap = (self._vrow(b) if side == VAMPIRES else b.row(), self._light_of(b))
                if mem.get(b.bid) != snap:
                    mem[b.bid] = snap
                    changed = True
        if only is None:  # gone buildings: forgotten once that side sees the spot again
            for bid in [k for k in mem if k not in self.buildings]:
                row = mem[bid][0]
                cx, cy = (row[2] + row[4]) / 2, (row[3] + row[5]) / 2
                reach = r["see"] + math.hypot(row[4] - row[2], row[5] - row[3]) / 2
                if eyes_near(cx, cy, reach):
                    if side == HUMANS:
                        self.light_gone(bid, row)  # ST-R7: a light the lights target builds again
                    else:
                        self.gap_seen(row)  # VB4: a way in
                    del mem[bid]
                    if side == HUMANS:
                        self.lost_builds.pop(bid, None)
                    changed = True
        if changed:
            if side == VAMPIRES:
                self.vknown = set(mem)
                self.vknown_ver += 1
                self._vgate_dirty = True
            else:
                self.hknown_ver += 1
                self.mend_rebuild()  # RP-R1: the repair list follows the humans' memory
                self.forge_check()

    # ------------------------------------------------------------ the end
    def _win(self):
        if not self.started:
            return
        humans = any(u.alive for u in self.units.values() if u.side == HUMANS)
        vamps = any(u.alive for u in self.units.values() if u.side == VAMPIRES and u.kind == VAMPIRE)
        if humans and vamps:
            return
        self.result = "Draw" if not humans and not vamps else "Humans won" if humans else "Vampires won"
        self.fell.clear()  # it is over: everybody gets everything (UD-R1)
        self._fell_changed()
        self.emit("end", r=self.result)

    def summary(self):
        if not self.result:
            return None
        won = None if self.result == "Draw" else HUMANS if self.result.startswith("Humans") else VAMPIRES
        teams = []
        for side in ((won, 1 - won) if won is not None else (HUMANS, VAMPIRES)):
            rows = [{"n": self.names.get(u.pid, "?"), "bot": u.pid in self.bots, "st": "alive" if u.alive else "fell"}
                    for u in self._players() if u.side == side]
            note = f"{sum(1 for r in rows if r['st'] == 'alive')} of {len(rows)} standing"
            if side == HUMANS and self.starved:
                note += f" · starved: {self.starved}"  # N13
            if side == VAMPIRES:  # N14: "burned", "starved"
                for cause in ("burned", "starved"):
                    n = sum(1 for c in self.vdeaths.values() if c == cause)
                    if n:
                        note += f" · {cause}: {n}"
                note += self.wing_note()  # N15: taken with the wings, blows the wings turned
            teams.append({"name": TEAM_NAMES[side], "won": won == side, "draw": won is None, "note": note, "players": rows})
        return {"teams": teams, "cols": [["st", "At the end"]], "story": self.story() + self.wing_coach()}  # step 9

    # ------------------------------------------------------------ views (cto N1/N2/N3, K2)
    def fx_visible(self, pid, e):
        """K2: global events for all; a side's own news (upkeep, bells, builds) to that side; an arrow to the humans
        and to a vampire who sees the archer or is the target. A watcher gets side events only when nothing can leak."""
        k = e.get("k")
        if k in ("phase", "end"):
            return True
        uid = self.by_pid.get(pid)
        me = self.units.get(uid) if uid is not None else None
        if k in ("plan", "title"):  # TP-R8, VS-R8: the humans' alone, and no watcher's, not even of a bots-only room or after the end
            return me is not None and me.side == HUMANS
        if k in ("tgset", "tgwait", "word", "wallask"):  # ST-R10: as those; the others are for one player
            return me is not None and me.side == HUMANS and e.get("to", pid) == pid
        if me is None:
            return bool(self.result) or self.bots_only()
        if "to" in e:  # one player's own answer (a refused placement's reason)
            return e["to"] == pid
        if k in ("arrow", "arrowmiss"):  # fix 1b: a dodge goes to the arrow's own audience
            return me.side == HUMANS or e.get("a") in self.live_ids(pid) or e.get("tg") == me.uid
        if k in ("bhit", "sab"):
            return self.bhit_seen(pid, e)
        if "side" in e:
            return e["side"] == me.side
        return False

    def fx_strip(self, pid, e):
        """RV1 (K2): an event carries only what its receiver may know. A wall hit goes as {k, b}: the attacker's id
        stays on the server (bhit_seen reads it before the strip)."""
        if e.get("k") == "bhit":
            return {"k": "bhit", "b": e["b"]}
        if e.get("k") == "sab":
            return {"k": "sab", "b": e["b"], "kd": e["kd"]}
        if e.get("k") in ("missing", "taken") and "c" in e and pid not in self.by_pid:
            return {k: x for k, x in e.items() if k != "c"}  # VS-R8: a watcher learns no title
        return e

    def bhit_seen(self, pid, e) -> bool:
        """A building hit (the wall shake) reaches a player who sees that building now (K1: within their eyes' sight
        range, or a manned tower's for the humans), or who sees the attacker, or whose own unit or creature it is."""
        from .perception import TOWER_ADD
        b = self.buildings.get(e.get("b"))
        a = self.units.get(e.get("a"))
        if b is None:
            return False
        if a is not None and (a.pid == pid or a.uid in self.live_ids(pid)):
            return True
        eyes = self.eyes(pid)
        if not eyes:
            return False
        side = eyes[0].side
        r = self.sight_range(side)
        if any(self._rect_dist(b, u.x, u.y) <= r for u in eyes):
            return True
        return side == HUMANS and any(self._rect_dist(b, t.cx, t.cy) <= r + TOWER_ADD for t in self.towers())

    def bots_only(self) -> bool:
        """No human holds a seat (an away player still holds theirs)."""
        return bool(self.names) and all(p in self.bots for p in self.names)

    def view(self, pid):
        uid = self.by_pid.get(pid)
        me = self.units.get(uid) if uid is not None else None
        if me is None:
            # K2/CL3: a watcher (no unit) sees the units only when nobody's hiding can be given away: a bots-only room
            # ("Watch bots") or a match that is over; else the clock alone (a second account must not spot vampires)
            rows = [x for u in self.units.values() if not u.hidden for x in u.row()] if self.result or self.bots_only() else []
        else:
            # step 7 (K1): enemies only as this player's own eyes see them now (hero / vampire + its creatures, manned
            # towers; a reveal to my own character only, CL2), never a teammate's or a townsperson's sight; bodies
            # as the side sees them (evidence, step 8)
            live = self.live_ids(pid)
            bodies = self.seen[me.side]
            if me.side == HUMANS and not self.result:
                rows = self._human_rows(pid, me, live, bodies)
            else:
                rows = [x for u in self.units.values() if not u.hidden and (u.side == me.side or (
                        u.uid in live if u.alive else u.uid in bodies))
                        for x in (self.body_row(u, me.side) if not u.alive else u.row())]
                if me.side == HUMANS and self.ghosts:
                    rows += self.ghost_rows()

        # the map's id and hash and the speed: in the static (N1c)
        out = {"phase": self.phase, "clock": round(self.t, 1), "day": self.day, "u": rows}
        dr = self.drag_rows(set(rows[0::7]), me.side if me is not None else None)
        if dr:
            out["dr"] = dr  # F6: [vampire uid, body uid, drag m/s x 10]; the body row is the grip point (fang_vampire)
        if me is not None:
            out["k"] = self.markers(pid, live)  # last-known entries (greyed edge plaques), nearest first
            out["en"] = self.enchanted_seen(pid, me, live)  # step 8 (K2): the enchanted look, up close or own side's
            out["me"] = {"id": me.pid, "u": me.uid, "side": me.side, "hp": round(me.hp), "max": me.max, "alive": me.alive}
            if me.side == HUMANS:
                out.update(self.village_view())  # stock, villagers, berry bushes (humans only)
                out.update(self.town_view(pid))  # an open vote on the town plan
                # 6c: the status slot's follower count (own units); step 7 FO3: one who fell out of every human's
                # sight still counts until this player learns of it (`followers` has them)
                fol = self.followers(me)
                out["me"]["fol"] = len(fol)
                out.update(self.count_view(pid))
                out.update(self.target_view(pid))
                out["me"]["fw"] = sum(1 for v in fol if v.kind == VILLAGER)  # step 7 (5da1c411): the workers among them
                # step 9 (18f97712): the Ready tiles: own followers in the order they joined, 1 = on a building errand, and
                # (UD-R4) the kind code, for one out of earshot who has no row
                out["me"]["fl"] = [[v.uid, 1 if v.errand else 0, v.code()] for v in sorted(fol, key=lambda v: v.fol_n)]
                out["me"].update(self.free_view(me))  # who the Free tile's number counts
                out.update(self.evidence_view(self.knowledge(pid)))  # step 8 (K2): only the evidence this player found
                # step 14 (FE2, owner-asked exception to K1): where the other human heroes are, for the edge arrows:
                # ids + x, y only, to human players only (vampire views never carry it)
                out["al"] = [[u.uid, round(u.x * 10), round(u.y * 10)] for uid in self.by_pid.values()
                             if (u := self.units.get(uid)) is not None  # a player with no unit (gone) is skipped
                             and u.side == HUMANS and u.kind == HERO and u.alive and u.uid != me.uid]
            if me.kind == VAMPIRE:  # own vampire only (CL4, SH7): the HUD's status slot reads these server values
                revealed = any(me.uid in r for r in self.private.values())
                out["me"]["hidden"] = me.alive and me.light < T_DETECT and not revealed  # art 1.4b draws it darker
                out["me"]["seen_by"] = self.seen_by(me)  # item 2: "light" (lit and detected), "touch" (a reveal), None
                out["me"]["shade"] = None if self.night() else not self.sunlit(me)  # the burn's own test (night: None)
                out["me"]["light"] = round(me.light, 2)
                out["me"]["level"] = me.level
                out["me"].update(self.vampire_me(me))  # step 6: XP, starving, sun seconds, nest, channel
                out["me"]["cr"] = [c.uid for c in self.my_creatures(pid)]  # step 8: the creatures this player controls by day
                out["me"]["cap"] = self.creature_cap(me)
                if me.shade_end is not None:
                    out["me"]["shade_end"] = round(me.shade_end, 1)  # every vampire in shade, within the window
        if me is not None:
            sun = self.sun_rows(live if me.side == HUMANS else  # (vampires alone burn)
                                live | {me.uid} | {u.uid for u in self.units.values() if u.side == me.side})
            if sun:
                out["sun"] = sun  # step 6: burning vampires in view, [uid, sun seconds x 10] (art 6.2 smoke)
        return out

    def _human_rows(self, pid, me, live, bodies):
        """The rows of a person of the village: heroes always, townspeople only in earshot (UD-R1), a fallen one only when
        this player may see it (UD-R3), everybody else as its own eyes see them."""
        cx, cy = self.ear_of(me)
        near, r2 = self.in_earshot, SCREAM_R * SCREAM_R
        rows = []
        for uid, u in self.units.items():
            if u.alive:
                if u.side != HUMANS:
                    if uid in live:
                        rows += u.row()
                elif (u.x - cx) ** 2 + (u.y - cy) ** 2 <= r2 or u.pid is not None or near(cx, cy, u.x, u.y):
                    rows += u.row()
            elif not u.hidden and (uid in bodies if u.side != HUMANS else u.pid is not None or
                                   near(cx, cy, *self._body_spot(u)) and self.body_shown(pid, u)):
                rows += self.body_row(u, HUMANS)
        for r in self.ghosts.values():
            if near(cx, cy, r[2] / 10, r[3] / 10):
                rows += r
        return rows

    def set_connected(self, pid, connected):
        super().set_connected(pid, connected)
        if connected:
            self._vc_first.add(pid)  # UD-R8: the next view of this player has `vc`, whichever tab it is for
            self._tg_first.add(pid)  # ST-R11: ... and `tg`

    def _side_of(self, pid):
        uid = self.by_pid.get(pid)
        return self.units[uid].side if uid is not None else None

    def _vampire_side(self, pid):
        return self._side_of(pid) == VAMPIRES

    def static_key(self, pid):
        """What a viewer's static depends on (room.py resends on change): for a player, the content of their side's
        remembered buildings, so a change nobody on that side saw never even triggers a resend (K2, fog rule)."""
        side = self._side_of(pid)
        if side not in (HUMANS, VAMPIRES):
            open_ = self.result or self.bots_only()  # (else a watcher gets no damage, repairs or sabotage)
            return (self.static_version, self.sab_ver) if open_ and self.sab_ver else self.static_version
        return self._side_static(side)[0]

    def _vampire_static(self):
        return self._side_static(VAMPIRES)

    def _lights_seen(self, mem):
        """The lights by the memory `mem` (`vrows`, `hrows`)."""
        out = []
        for bid, (row, light) in mem.items():  # in the memory's order: one that falls unseen keeps its place
            b = self.buildings.get(bid)
            if b is None and light is not None:
                out.append(list(light))
            elif b is not None and b.light is not None:
                out.append(self._seen_light(b, row))
        owned = {id(b.light) for b in self.buildings.values() if b.light is not None}
        return out + [list(lt) for lt in self.lights if id(lt) not in owned]

    def _side_static(self, side):
        """A side's buildings as it last saw them (memory snapshots, gone ones included until seen) and their lights:
        a remembered building still standing shows its light live (it is the map's lit pool, cto ruling), a gone one
        the light it had; lights without a building (tests, max load) are live."""
        mem = self.vrows if side == VAMPIRES else self.hrows
        ver = (self.static_version, self.sab_ver, self.vknown_ver if side == VAMPIRES else self.hknown_ver, len(self.lights),
               self.town_ver if side == HUMANS else 0)
        hit = self._mstatic.get(side)
        if hit is None or hit[0] != ver:
            payload = {"buildings": [list(row) for row, _ in mem.values()], "lights": self._lights_seen(mem), **(self.town_static() if side == HUMANS else {})}
            hit = (ver, ("v" if side == VAMPIRES else "h", hash(repr(payload))), payload)
            self._mstatic[side] = hit
        return hit[1], hit[2]

    def static(self, pid=None):
        """Sent once per connection and again when the viewer's `static_key` changes (a light or a building). A
        player gets the buildings its side remembers, as last seen (K2, the owner's fog rule); a watcher all."""
        out = self._static_all()
        side = self._side_of(pid)
        if side in (HUMANS, VAMPIRES):
            out.update(self._side_static(side)[1])
        elif not (self.result or self.bots_only()):  # RP-R21: a watcher of a running match gets no damage or repairs
            for row in out["buildings"]:
                row[8], row[12] = 100, 0
            fell = {id(b.light): b for b in self.buildings.values() if b.broken and b.light is not None}
            if fell:
                out["lights"] = [[*lt[:3], fell[id(lt)].lit_if] if id(lt) in fell else lt for lt in self.lights]
        return out

    def static_since(self, pid, had=None):
        """What room.py sends (N1d): (the static for a connection that got `had`, what it has then). Without `had`, or
        for another viewer than it was for, a complete one. Else a partial one: the lights and buildings, and what
        changed of the rest. The client replaces its own with one that has `kinds` and lays any other over it."""
        out = self.static(pid)
        has = {k: hash(repr(v)) for k, v in out.items() if k not in ("lights", "buildings")}
        if had is not None and had[0] == pid and had[1]["kinds"] == has["kinds"] and had[1].keys() <= has.keys():
            out = {k: v for k, v in out.items() if had[1].get(k) != has.get(k, 0)}
        return out, (pid, has)

    def _static_all(self):
        f = fang_maps.time_factor(self.speed)
        return {"map_id": self.map_id, "map_hash": self.map_hash, "teams": list(TEAM_NAMES), "speed": self.speed,
                "day_s": fang_maps.DAY_S * f, "night_s": fang_maps.NIGHT_S * f, "edge_s": EDGE_S * f,
                "players": [[u.uid, self.names.get(u.pid, ""), u.side, u.kind] for u in self._players()],
                "lights": self.lights, "buildings": [b.row() for b in self.buildings.values()], "torch_r": TORCH_R,
                "kinds": list(fang_village.KINDS), "cost": fang_village.COST, "upgrade": fang_village.UPGRADE,
                "arms": {k: w["cost"] for k, w in fang_village.WEAPONS.items()},  # N17: the Arm row's prices
                "settler": fang_village.SETTLER, "nodes": [[n["kind"][0], n["x"], n["y"]] for n in self.nodes],
                "command_r": fang_village.COMMAND_R, **({"wings": 1} if self.wings else {}),  # N15: wing tiles shown
                "torch_shadows": 1,  # LS-R19: buildings stand in the way of torchlight; a page draws them only with it
                "quarry": self.quarry_place()}  # audit 10 / verifier 9: a greyed tile short of stone names the quarry


MAP_HASH = fang_maps.map_hash(fang_maps.MAPS[fang_maps.DEFAULT_MAP])
fang_town.walks(fang_maps.MAPS[fang_maps.DEFAULT_MAP], MAP_HASH)  # 20 ms: when the server starts, not in a match
