"""Skimmer Skirmish: teams of rune-driven hover-skiffs play capture the flag in a top-down arena of walls and
low walls (docs/arcade/skimmer-skirmish.md). An original game in the genre of ARC (Attack Retrieve Capture, 1995): our own
name, ships, maps, art and sounds. Shown text is themed (arcane bolt, banner, rune trap); code ids stay generic.

V2 (owner corrections 2026-12-13, Rules v2): NO momentum. A ship moves only while a key is held (speed x input,
x 2/3 carrying a flag, + a conveyor's carry) and stops the tick the key is released. No holes: the old chasm tiles
are low walls (they block ships; shots and sight pass over them). Two tile masks (V3): `block` (ships: walls, low
walls, the platform edge) and `solid` (shots: walls only; bounce walls reflect lasers and seekers).
Step 3 (playable core): skiffs (SKIMMER_PHYS), ramparts, the arcane bolt on a mana meter,
HP / respawn / spawn shield, 2-team CTF with the Flintlock banner rules, end rules (time limit, mercy 3, sudden death),
bots by skill from the step-1 hit model, the death cause, and the end board.
Step 7 (specials): the right-mouse special picked in the Loadout (`special`, only where can_shop): bouncing beam
(`ricochet`, hitscan, <= 3 bounces, <= 640 px: T6), homing wisp (`seeker`, homes only on an enemy on the shooter's
screen with a clear line: G1), fire flask (`grenade`, lobbed, bounces, fuse, splash) and rune trap (`mine`, placement
rule, per-skiff and per-team caps, hidden from enemies beyond 3 tiles or behind a rampart: G3). Ids stay generic so a
reskin only changes CAUSES / SPECIALS text.
No fog of war (owner 2026-12-12: "no fog of war in this game"): everyone sees the whole arena. Bots still perceive
fairly (owner rule): only what a player in their seat sees on screen (BOT_SCREEN around them), computed once per view
tick and shared by all bots (T2); the DDA raycast decides line of fire (and the seeker in step 7), not visibility. Specials, map pieces and Switches follow in steps 7-12.

Numbers: the plan's "Rules" section (1 tile = 32 px, 30 Hz). Every number there comes from a formula; the tests check
the code against those formulas (no simulation)."""
import json
import math
import os

from .base import BaseGame, Sightings, circle_rect_push, clamp, dist, num, seg_circle_hit
from .skimmer_maps import (ARENA_NAMES, ARENAS, CURRENTS, LOW_WALL, NEUTRAL, OBELISK, PENS, PORTALS, SOLID, SPACE,
                           TILE, WARD)

# ------------------------------------------------------------------------------------------------ physics (T7)
# One place for every movement constant; exported to skimmer_phys.json, which the frontend's prediction reads.
# V1 (Rules v2 "Movement"): v = speed x unit(input) x (carrier if carrying) + carry x conveyor arrow; no velocity
# state, release = 0 the same tick; speed + carry <= cap = 480 px/s = 16 px a tick (half a tile: no tunnelling).
SKIMMER_PHYS = {
    "tile": TILE,
    "tick": 30,
    "speed": 240.0,  # px/s, a ship holding a key (WASD, normalised)
    "carrier": 2 / 3,  # a flag carrier's speed factor: 160 px/s
    "carry": 200.0,  # a conveyor carries whatever is on it this fast along its arrow (carrier 160 <= 200 < 240)
    "cap": 480.0,  # speed + carry never exceeds this (V1)
    "radius": 12.0,  # ship collision circle
}
TICK = SKIMMER_PHYS["tick"]
DT = 1.0 / TICK
SPEED, CARRIER, CARRY, CAP = SKIMMER_PHYS["speed"], SKIMMER_PHYS["carrier"], SKIMMER_PHYS["carry"], SKIMMER_PHYS["cap"]
R = SKIMMER_PHYS["radius"]
V_MAX = SPEED  # top speed off a conveyor
PHYS_JSON = os.path.join(os.path.dirname(__file__), "skimmer_phys.json")

# ------------------------------------------------------------------------------------------------ rules (step 1)
HP = 100
RESPAWN = 5.0  # the default Respawn wait (s) in the holding pen; the lobby picks 0-30 (respawn_wait)
RESPAWN_MAX = 30
SHIELD = 3.0  # invulnerable, may fire; ends early once you leave your base zone
BASE_ZONE = 6 * TILE  # from your banner stand: spawns, the shield, the Loadout (step 7)
# what a player's screen shows around their skiff at game zoom (skimmerLogic VIEW_TILES_H = 24 tiles tall, 16:9):
# bots perceive only this (owner rule: bots see what a player in their seat would, and there is no fog to narrow it)
BOT_SCREEN = (21 * TILE, 12 * TILE)  # half width, half height
BOLT = {"dmg": 12, "cd": 0.2, "speed": 800.0, "range": 11 * TILE, "r": 3.0, "mana": 10}
BOLT_LIFE = BOLT["range"] / BOLT["speed"]  # 0.44 s
Q_AGE = 0.25  # s: a new bolt of yours carries its firing seq this long (the first view or two; the client adopts it then)
MANA_MAX, MANA_REGEN = 100.0, 25.0
FLAG_TOUCH = R + 12  # a skiff touches a banner this close (centre to banner)
CAPTURE_R = 1.5 * TILE  # the carrier touches its own stand (own banner need not be home)
PICKUP_DELAY = 2.0  # a dropped banner can be picked up again after this (its own team returns it at once)
FLAG_RETURN = 20.0  # an untouched dropped banner goes home after this
MERCY = 3
# map pieces (step 9; Rules "Banners (CTF) and modes", "Ley currents")
PORTAL_CD = 2.0  # a skiff that came through a portal stone can't use one again for this long
NEUTRAL_RESPAWN = 10.0  # a captured neutral banner is back on its stand after this
OBELISK_R, OBELISK_GUARD, OBELISK_CLAIM = 1 * TILE, 2 * TILE, 1.0  # claim: within 1 tile for 1 s, no enemy within 2
NEUTRAL_TEAM = 2  # the neutral banner's index in Game.flags (and a carrier's `carry`)
HIT_CELL = 4 * TILE
# T3b (CTO 2026-12-12): bot path fields only for a fixed goal set chosen at map load (<= MAX_FIELDS per rule set),
# built resumably at most FIELD_POPS heap pops a tick (~1 ms on a Mac); a moving target within STRAIGHT tiles in open sight is steered
# at straight, else via the field of the fixed goal nearest it
WAYPOINT_BLOCK = 6
MAX_FIELDS = 64
FIELD_POPS = 200
STRAIGHT = 8 * TILE  # the per-tick bucket grid for bolt hits (T4)
SUDDEN_MAX = 300.0  # sudden death this long is a draw
MAX_PROJECTILES = 200  # per room (T4): the oldest bolt is dropped
INPUT_STALE = 0.35  # s without input from a human: thrust and fire stop (the client sends every 50 ms)
TEAM_NAMES = ("Red", "Green")  # owner 2026-12-13: green vs red (v2 step 7: no fantasy names)

# what killed you (the death screen: killer + cause + its counter line) and the end board's per-weapon kill columns
CAUSES = {
    "bolt": {"name": "laser", "counter": "Strafe and reverse: a laser takes time to arrive, and every shot "
                                         "costs energy."},
    "ricochet": {"name": "bouncing laser", "counter": "Keep your distance: weak past 6 tiles."},
    "seeker": {"name": "homing missile", "counter": "Close in (it turns too wide), break the line, or outrun it from "
                                                    "far off."},
    "grenade": {"name": "grenade", "counter": "Keep moving: one reversal takes you out of the blast."},
    "mine": {"name": "mine", "counter": "Don't chase straight in their wake; shoot it."},
}

# ------------------------------------------------------------------------------------------------ specials (step 7)
# Rules "Specials": right mouse, one at a time, picked in the Loadout popover; cooldown only, no mana.
RICOCHET = {"dmg": 24, "cd": 1.6, "bounces": 3, "len": 640.0, "r": 2.0}  # hit radius R + 2 = 14 px; 640 = 2 x 10 tiles (T6)
SEEKER = {"dmg": 42, "cd": 2.6, "speed": 360.0, "turn": math.radians(120), "life": 3.0, "r": 3.0, "per_ship": 2}
GRENADE = {"cd": 2.8, "range": 7 * TILE, "flight": 0.5, "rest": 0.6, "fuse": 0.5, "splash": 64.0, "max": 70, "min": 30,
           "per_ship": 2}
MINE = {"dmg": 65, "r": 20.0, "cd": 2.5, "arm": 0.5, "per_ship": 3, "per_team": 8, "see": 3 * TILE,
        "no_stand": 4 * TILE, "hit_r": 8.0}
# the hit model's constants the Rules table uses for the two specials that aren't aimed shots
P_SEEKER = 0.85  # a wisp is lost only to line-of-sight breaks at 6-9 tiles
P_TRAP = 0.5  # Rules v2: a chaser sees a trap for 96 / 240 = 0.40 s and needs 32 / 240 = 0.13 s to sidestep
SPECIALS = {
    "ricochet": {"cd": RICOCHET["cd"], "strength": "Hits at once and banks off walls (up to 3 bounces): the only "
                                                     "shot that reaches round a corner. Best within 3 tiles."},
    "seeker": {"cd": SEEKER["cd"], "strength": "A slow missile that steers toward the enemy you aim near, if they are "
                                                "on your screen in the clear. Best at 6-12 tiles."},
    "grenade": {"cd": GRENADE["cd"], "strength": "Lobbed to the cursor (up to 7 tiles) over low walls, "
                                                  "bursts 0.5 s after the throw: hits round corners and groups."},
    "mine": {"cd": MINE["cd"], "strength": "Dropped behind you, armed after 0.5 s, hidden from enemies until 3 tiles "
                                            "away: stops a chaser. Not near your own flag stand."},
}
for _k, _v in SPECIALS.items():
    _v["name"] = CAUSES[_k]["name"]
    _v["weak"] = CAUSES[_k]["counter"]
SPECIAL_IDS = list(SPECIALS)
DEFAULT_SPECIAL = "ricochet"
WEAPONS = ["bolt"] + SPECIAL_IDS

# ------------------------------------------------------------------------------------------------ bots
# Bot skill (step 1): aim error = Gaussian s.d. of the angle per shot, lead = fraction of the true lead applied from
# the target's last-seen velocity, reaction = from first sight to the first shot.
BOT_SKILL = {  # Rules v2 "Bot skill"
    "easy": {"err": 7.0, "lead": 0.7, "react": 0.6},
    "normal": {"err": 3.5, "lead": 0.9, "react": 0.35},
    "hard": {"err": 2.0, "lead": 1.0, "react": 0.2},
}
SKILLS = list(BOT_SKILL)
BOT_ROLES = ["runner", "hunter", "defender"]


def bot_roles(n: int) -> list:
    """The role split of a team's n bots (step-11 brief, the captures formula's A = runners): half run (rounded up),
    of the rest half defend (rounded up), the others hunt. 6 -> 3 runners / 1 hunter / 2 defenders, 2 -> 1 runner /
    1 defender, 1 -> a runner."""
    runners = (n + 1) // 2
    defenders = (n - runners + 1) // 2
    return ["runner"] * runners + ["hunter"] * (n - runners - defenders) + ["defender"] * defenders
BOT_THINK = 8  # ticks between a bot's decisions (0.27 s), staggered by bot index (T3)
BOT_MEMORY = 6.0
BOT_NAMES = ["Ann", "Bram", "Cora", "Dain", "Edda", "Finn", "Greta", "Hugo", "Ilse", "Joss", "Kira", "Lars"]
REF_V_PERP = SPEED  # Rules v2 hit model: the reference target strafes across the line of fire at full speed ...
REF_REVERSE = 1.0  # ... and reverses every 1.0 s (a triangle wave; no momentum, so the reversal is instant)
REF_PHASES = 200  # quadrature points over the reversal phase (closed form, evaluated numerically: no simulation)
HIT_R = R + BOLT["r"]  # 15 px

SCHEMA_DEFAULTS = {"arena": ARENA_NAMES[0], "time_limit": 10, "bot_skill": "normal", "neutral": False,
                   "respawn_wait": int(RESPAWN)}
MODES = ("ctf", "switches")  # the launcher setting arrives with Switches mode (step 12); the server takes it now


def strafe_move(t: float, r: float, v: float = REF_V_PERP, x: float = REF_REVERSE) -> float:
    """The reference target's lateral move over a flight time t when its next reversal is r away (Rules v2): v t if
    r >= t, else v (2r - t) for one reversal; further reversals every x seconds (a triangle wave)."""
    pos, sign, left, nxt = 0.0, 1.0, t, r
    while left > 0:
        step = min(left, nxt)
        pos += sign * v * step
        left -= step
        sign, nxt = -sign, x
    return pos


def _p_lateral(b: float, sigma: float, radius: float) -> float:
    if sigma <= 0:
        return 1.0 if abs(b) < radius else 0.0
    k = sigma * math.sqrt(2)
    return 0.5 * (math.erf((radius - b) / k) + math.erf((radius + b) / k))


def hit_chance(skill: str, d: float, v_perp: float = REF_V_PERP, shot_speed: float = BOLT["speed"],
               radius: float = HIT_R, path: float | None = None) -> float:
    """Closed-form laser hit chance on the Rules v2 strafing reference target: flight time t = d / shot_speed, the
    shooter leads `lead x v t`, miss b = strafe_move(t, r) - lead v t over a uniform reversal phase r, aim noise
    sigma = path tan(aim error) (`path` = a bank shot's whole length, else d),
    P = mean over r of 1/2 [erf((R-b)/(s sqrt2)) + erf((R+b)/(s sqrt2))]. Hitscan: shot_speed 0 (t = 0)."""
    s = BOT_SKILL[skill]
    sigma = (path if path is not None else d) * math.tan(math.radians(s["err"]))
    t = d / shot_speed if shot_speed else 0.0
    lead = s["lead"] * v_perp * t
    n = REF_PHASES
    return sum(_p_lateral(strafe_move(t, (k + 0.5) * REF_REVERSE / n, v_perp) - lead, sigma, radius)
               for k in range(n)) / n


def ricochet_hit(skill: str, d: float) -> float:
    """Hitscan: t = 0, no reversal saves the target; hit radius R + 2 = 14 px (Rules v2: P 0.98 at 3 tiles)."""
    return hit_chance(skill, d, shot_speed=0.0, radius=R + RICOCHET["r"])


def flask_damage(skill: str, d: float, v_perp: float = REF_V_PERP, n: int = 24, phases: int = 40) -> float:
    """Expected grenade damage at d px (closed form, evaluated by quadrature; no simulation): it bursts `fuse` after
    the throw at the aim point, thrown `lead x v x fuse` ahead of the strafing reference target, whose move over the
    fuse follows its reversal phase; the burst point is a 2D Gaussian (sigma = d tan(aim error)). Damage 70 at the
    centre down to 30 at the 64 px edge, linear."""
    s = BOT_SKILL[skill]
    sigma = d * math.tan(math.radians(s["err"]))
    t = GRENADE["fuse"]
    rr, mx, mn = GRENADE["splash"], GRENADE["max"], GRENADE["min"]
    tot = 0.0
    for k in range(phases):
        b = strafe_move(t, (k + 0.5) * REF_REVERSE / phases, v_perp) - s["lead"] * v_perp * t
        if abs(b) > rr + 5 * sigma:
            continue
        for i in range(n):
            r = (i + 0.5) * rr / n
            for j in range(n):
                th = (j + 0.5) * 2 * math.pi / n
                x, y = r * math.cos(th), r * math.sin(th)
                p = math.exp(-((x - b) ** 2 + y * y) / (2 * sigma * sigma)) / (2 * math.pi * sigma * sigma)
                tot += p * (mx - (mx - mn) * r / rr) * r * (rr / n) * (2 * math.pi / n)
    return tot / phases


def special_dps(skill: str = "normal") -> dict:
    """Each special's DPS at its best range from the module constants and the Rules v2 hit model (Normal aim)."""
    return {
        "ricochet": RICOCHET["dmg"] * ricochet_hit(skill, 3 * TILE) / RICOCHET["cd"],
        "seeker": SEEKER["dmg"] * P_SEEKER / SEEKER["cd"],
        "grenade": flask_damage(skill, 3 * TILE) / GRENADE["cd"],
        "mine": MINE["dmg"] * P_TRAP / MINE["cd"],
    }


def settings_ok(settings: dict) -> dict:
    """S3: every setting checked against the catalog schema; a bad value falls back to its default."""
    s = dict(SCHEMA_DEFAULTS)
    src = settings or {}
    a = src.get("arena")
    if a in ARENA_NAMES or a == "random":  # the launcher's arenas only (the dev arenas are for tests)
        s["arena"] = a
    try:
        tl = src.get("time_limit")
        if not isinstance(tl, bool) and float(tl) == int(float(tl)) and 5 <= int(float(tl)) <= 25:
            s["time_limit"] = int(float(tl))
    except (TypeError, ValueError, OverflowError):
        pass
    if src.get("bot_skill") in BOT_SKILL:
        s["bot_skill"] = src["bot_skill"]
    if isinstance(src.get("neutral"), bool):
        s["neutral"] = src["neutral"]
    try:  # V5 / S3: a whole number 0-30 (as time_limit: the lobby form may send "7" or 7.0), anything else 5
        rw = src.get("respawn_wait")
        if not isinstance(rw, bool) and float(rw) == int(float(rw)) and 0 <= int(float(rw)) <= RESPAWN_MAX:
            s["respawn_wait"] = int(float(rw))
    except (TypeError, ValueError, OverflowError):
        pass
    if src.get("mode") in MODES and src.get("mode") != "ctf":
        s["mode"] = src["mode"]
    return s


# ------------------------------------------------------------------------------------------------ the arena
class Arena:
    """The tiles (static per match): walls, low walls, stands, spawns; the DDA raycast (T2, T5) and the bot fields
    (T3). Two masks (V3): `solid` blocks shots and sight (walls; bounce walls too, which reflect), `block` blocks ships
    (walls, low walls, the platform edge). Raycasts read `solid`; movement, fields and spawns read `block`."""

    def __init__(self, name):
        grid = ARENAS[name]["grid"]
        self.name = name
        self.grid = grid
        self.rows, self.cols = len(grid), len(grid[0])
        self.w, self.h = self.cols * TILE, self.rows * TILE
        self.solid = bytearray(self.rows * self.cols)
        self.low = bytearray(self.rows * self.cols)  # low walls (the old chasms): ships no, shots yes
        self.space = bytearray(self.rows * self.cols)  # space beyond and inside the platform (v2 step 4): as low walls
        self.ward = bytearray(self.rows * self.cols)  # warded ramparts (also solid)
        self.cur: list = [None] * (self.rows * self.cols)  # ley current direction per tile, or None
        self.pen_of = bytearray(self.rows * self.cols)  # holding pen tiles: 0 none, else 1 + the team (V5)
        self.pens: list = [[], []]  # the pen tile centres per team
        self.portal: dict = {}  # tile index -> the partner stone's tile index
        stands, spawns = {}, {0: [], 1: []}
        stones: dict = {}
        neutral, self.obelisks = [], []
        for cy, row in enumerate(grid):
            for cx, ch in enumerate(row):
                i = cy * self.cols + cx
                if ch in SOLID:
                    self.solid[i] = 1
                    if ch == WARD:
                        self.ward[i] = 1
                elif ch == LOW_WALL:
                    self.low[i] = 1
                elif ch == SPACE:  # the low-wall masks: ships no, shots and sight yes; nothing falls
                    self.low[i] = 1
                    self.space[i] = 1
                elif ch in PENS:
                    self.pen_of[i] = 1 + PENS.index(ch)
                    self.pens[PENS.index(ch)].append(((cx + 0.5) * TILE, (cy + 0.5) * TILE))
                elif ch in CURRENTS:
                    self.cur[i] = CURRENTS[ch]
                elif ch in PORTALS:
                    stones.setdefault(ch, []).append(i)
                elif ch == NEUTRAL:
                    neutral.append(((cx + 0.5) * TILE, (cy + 0.5) * TILE))
                elif ch == OBELISK:
                    half = self.cols // 2
                    if cx == half and row[cx - 1] == OBELISK:
                        pass  # the mirror half of the one below: a single obelisk on the mirror line
                    elif cx == half - 1 and row[cx + 1] == OBELISK:
                        self.obelisks.append((half * TILE, (cy + 0.5) * TILE))
                    else:
                        self.obelisks.append(((cx + 0.5) * TILE, (cy + 0.5) * TILE))
                c = ((cx + 0.5) * TILE, (cy + 0.5) * TILE)
                if ch in "12":
                    stands[int(ch) - 1] = c
                elif ch in "st":
                    spawns["st".index(ch)].append(c)
        self.stand = [stands[0], stands[1]]
        self.spawns = [spawns[0], spawns[1]]
        for ch, pair in stones.items():
            if len(pair) != 2:
                raise ValueError(f"portal stone {ch!r} needs exactly 2 tiles in {name}, has {len(pair)}")
            self.portal[pair[0]], self.portal[pair[1]] = pair[1], pair[0]
        # the neutral stand: the middle of its tiles (one on each side of the mirror line)
        self.neutral = (sum(p[0] for p in neutral) / len(neutral), sum(p[1] for p in neutral) / len(neutral)) \
            if neutral else None
        # the ship mask (V3): walls, low walls and the holding pens (nobody alive drives into a pen, V5)
        self.block = bytearray(1 if a or b or c else 0 for a, b, c in zip(self.solid, self.low, self.pen_of))
        self._fields: dict = {}
        self._pending: list = []  # T3b: fields queued for the resumable build, (goal, carrier)
        self._build = None  # (key, generator) of the field being built
        self.goals = self._fixed_goals()
        self._goal_set = set(self.goals)

    def _fixed_goals(self) -> list:
        """T3b: the only tiles bots get a path field for, chosen at map load: the banner stands, the neutral stand,
        the obelisks, and one waypoint per WAYPOINT_BLOCK x WAYPOINT_BLOCK block (its open tile nearest the block's
        middle). A moving target follows the field of the goal nearest it."""
        goals = []

        def add(t):
            if t is not None and t not in goals:
                goals.append(t)
        for p in [*self.stand, *([self.neutral] if self.neutral else []), *self.obelisks]:
            add(self.open_near(*self.tile(*p)))
        b = WAYPOINT_BLOCK
        for by in range(0, self.rows, b):
            for bx in range(0, self.cols, b):
                mx, my = bx + (b - 1) / 2, by + (b - 1) / 2
                cands = [(x, y) for y in range(by, min(by + b, self.rows)) for x in range(bx, min(bx + b, self.cols))
                         if self.passable(x, y) and (y * self.cols + x) not in self.portal]
                if cands:
                    add(min(cands, key=lambda t: (t[0] - mx) ** 2 + (t[1] - my) ** 2))
        assert len(goals) <= MAX_FIELDS, (self.name, len(goals))
        return goals

    def open_near(self, gx, gy):
        """The open tile nearest (gx, gy) within 3 tiles (itself when open), or None."""
        if self.passable(gx, gy):
            return gx, gy
        best, bd = None, 1e9
        for ny in range(gy - 3, gy + 4):
            for nx in range(gx - 3, gx + 4):
                if self.passable(nx, ny) and (nx - gx) ** 2 + (ny - gy) ** 2 < bd:
                    best, bd = (nx, ny), (nx - gx) ** 2 + (ny - gy) ** 2
        return best

    def nearest_goal(self, x, y):
        """The fixed goal for a moving target at (x, y): of the three nearest goals, the first in open sight of it
        (no wall or low wall between), else the nearest."""
        near = sorted(self.goals, key=lambda t: ((t[0] + 0.5) * TILE - x) ** 2 + ((t[1] + 0.5) * TILE - y) ** 2)[:3]
        for t in near:
            if self.clear_line(x, y, (t[0] + 0.5) * TILE, (t[1] + 0.5) * TILE):
                return t
        return near[0]

    def clear_line(self, x1, y1, x2, y2) -> bool:
        """No wall and no low wall on the straight line (sampled every half tile): a ship can drive straight."""
        if not self.los(x1, y1, x2, y2):
            return False
        n = int(math.hypot(x2 - x1, y2 - y1) / (TILE / 2)) + 1
        for k in range(n + 1):
            if self.low_at(x1 + (x2 - x1) * k / n, y1 + (y2 - y1) * k / n):
                return False
        return True

    def ready(self, goal, carrier=False):
        """T3b: the field for a fixed goal if it is built; else queue it for the resumable build and return None."""
        key = (goal, carrier)
        f = self._fields.get(key)
        if f is None and goal in self._goal_set and key not in self._pending and \
                (self._build is None or self._build[0] != key):
            self._pending.append(key)
        return f

    def pump(self, pops=FIELD_POPS):
        """T3b: advance the queued field builds by at most `pops` heap pops (called once a tick)."""
        while pops > 0 and (self._build or self._pending):
            if self._build is None:
                key = self._pending.pop(0)
                if key in self._fields:
                    continue
                f = [1e9] * (self.rows * self.cols)
                self._build = (key, f, self._dijkstra(key[0], key[1], f))
            key, f, gen = self._build
            for _ in gen:
                pops -= 1
                if pops <= 0:
                    break
            else:
                self._fields[key] = f
                self._build = None

    def tile(self, x, y):
        return int(x // TILE), int(y // TILE)

    def wall(self, cx, cy) -> bool:
        """The shot mask (V3): walls and bounce walls, and beyond the platform."""
        return not (0 <= cx < self.cols and 0 <= cy < self.rows) or self.solid[cy * self.cols + cx] == 1

    def blocks_ship(self, cx, cy) -> bool:
        """The ship mask (V3): walls, low walls, space, holding pens, and beyond the platform."""
        return not (0 <= cx < self.cols and 0 <= cy < self.rows) or self.block[cy * self.cols + cx] == 1

    def low_at(self, x, y) -> bool:
        cx, cy = int(x // TILE), int(y // TILE)
        return 0 <= cx < self.cols and 0 <= cy < self.rows and self.low[cy * self.cols + cx] == 1

    def current_at(self, x, y):
        """The ley current (unit direction) under a skiff's centre, or None."""
        cx, cy = int(x // TILE), int(y // TILE)
        if 0 <= cx < self.cols and 0 <= cy < self.rows:
            return self.cur[cy * self.cols + cx]
        return None

    def portal_at(self, x, y):
        """The partner stone's centre when (x, y) is on a portal stone, else None."""
        cx, cy = int(x // TILE), int(y // TILE)
        if not (0 <= cx < self.cols and 0 <= cy < self.rows):
            return None
        j = self.portal.get(cy * self.cols + cx)
        if j is None:
            return None
        return ((j % self.cols) + 0.5) * TILE, ((j // self.cols) + 0.5) * TILE

    def against(self, i, mx, my) -> bool:
        """Is a move (mx, my) against the current on tile i (an up-current: a carrier can't climb it)?"""
        c = self.cur[i]
        return c is not None and c[0] * mx + c[1] * my < 0

    def passable(self, cx, cy) -> bool:
        return 0 <= cx < self.cols and 0 <= cy < self.rows and not self.block[cy * self.cols + cx]

    def ray(self, x1, y1, x2, y2):
        """Amanatides-Woo DDA over the wall grid: the fraction (0..1) along the segment where it first enters a
        rampart (or leaves the arena), or None when the way is clear. The start tile never blocks (a skiff pressed
        against a wall); low walls never block (the shot mask, V3)."""
        dx, dy = x2 - x1, y2 - y1
        cx, cy = int(x1 // TILE), int(y1 // TILE)
        ex, ey = int(x2 // TILE), int(y2 // TILE)
        if cx == ex and cy == ey:
            return None
        inf = math.inf
        if dx > 0:
            sx, tdx, tmx = 1, TILE / dx, ((cx + 1) * TILE - x1) / dx
        elif dx < 0:
            sx, tdx, tmx = -1, -TILE / dx, (cx * TILE - x1) / dx
        else:
            sx, tdx, tmx = 0, inf, inf
        if dy > 0:
            sy, tdy, tmy = 1, TILE / dy, ((cy + 1) * TILE - y1) / dy
        elif dy < 0:
            sy, tdy, tmy = -1, -TILE / dy, (cy * TILE - y1) / dy
        else:
            sy, tdy, tmy = 0, inf, inf
        cols, rows, solid = self.cols, self.rows, self.solid
        n = abs(ex - cx) + abs(ey - cy)
        for _ in range(n):
            if tmx < tmy:
                t = tmx
                tmx += tdx
                cx += sx
            else:
                t = tmy
                tmy += tdy
                cy += sy
            if t > 1:
                return None
            if not (0 <= cx < cols and 0 <= cy < rows) or solid[cy * cols + cx]:
                return max(0.0, t)
        return None

    def ray_n(self, x1, y1, x2, y2):
        """The DDA of ray() that also says which face was hit: (t, nx, ny) with the wall's normal (-step on the axis
        crossed), or None when clear. A corner crossing (both axes at once, T5) whose diagonal tile is solid, or
        whose two side tiles both are, reflects both components."""
        dx, dy = x2 - x1, y2 - y1
        cx, cy = int(x1 // TILE), int(y1 // TILE)
        ex, ey = int(x2 // TILE), int(y2 // TILE)
        if cx == ex and cy == ey:
            return None
        inf = math.inf
        if dx > 0:
            sx, tdx, tmx = 1, TILE / dx, ((cx + 1) * TILE - x1) / dx
        elif dx < 0:
            sx, tdx, tmx = -1, -TILE / dx, (cx * TILE - x1) / dx
        else:
            sx, tdx, tmx = 0, inf, inf
        if dy > 0:
            sy, tdy, tmy = 1, TILE / dy, ((cy + 1) * TILE - y1) / dy
        elif dy < 0:
            sy, tdy, tmy = -1, -TILE / dy, (cy * TILE - y1) / dy
        else:
            sy, tdy, tmy = 0, inf, inf
        n = abs(ex - cx) + abs(ey - cy)
        for _ in range(n + 1):
            if abs(tmx - tmy) < 1e-9 and tmx < inf:  # through a tile corner
                t = tmx
                if t > 1:
                    return None
                wx, wy = self.wall(cx + sx, cy), self.wall(cx, cy + sy)
                if wx and wy or (not wx and not wy and self.wall(cx + sx, cy + sy)):
                    return max(0.0, t), -sx, -sy
                if wx:
                    return max(0.0, t), -sx, 0
                if wy:
                    return max(0.0, t), 0, -sy
                cx, cy = cx + sx, cy + sy
                tmx += tdx
                tmy += tdy
                continue
            if tmx < tmy:
                t = tmx
                tmx += tdx
                cx += sx
                nx, ny = -sx, 0
            else:
                t = tmy
                tmy += tdy
                cy += sy
                nx, ny = 0, -sy
            if t > 1:
                return None
            if self.wall(cx, cy):
                return max(0.0, t), nx, ny
        return None

    def los(self, x1, y1, x2, y2) -> bool:
        return self.ray(x1, y1, x2, y2) is None

    def field(self, goal, carrier=False):
        """Bot path cost (in tiles, 8-way, no corner cutting) from every tile to the goal tile, cached per goal and
        rule set (T3). Walls and low walls are closed (the ship mask).
        Normal: a move against a ley current costs 3x (a crawl), and a portal stone is worth its partner's cost.
        Carrier (`carrier=True`): no portals (a carrier can't use them) and no move against a current (it can't
        climb one: pushed back)."""
        key = (goal, carrier)
        f = self._fields.get(key)
        if f is not None:
            return f
        f = [1e9] * (self.rows * self.cols)
        for _ in self._dijkstra(goal, carrier, f):
            pass
        self._fields[key] = f
        return f

    def _dijkstra(self, goal, carrier, f):
        """The field's build, one yield per heap pop (T3b: resumable across ticks)."""
        import heapq
        cols, rows = self.cols, self.rows
        gx, gy = goal
        if not self.passable(gx, gy):
            return
        cur, portal = self.cur, self.portal
        into = {j: i for i, j in portal.items()} if not carrier else {}  # landing tile -> the stone that sends there
        f[gy * cols + gx] = 0.0
        heap = [(0.0, gx, gy)]
        steps = ((1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
                 (1, 1, 1.41421), (1, -1, 1.41421), (-1, 1, 1.41421), (-1, -1, 1.41421))
        block = self.block
        while heap:
            d, cx, cy = heapq.heappop(heap)
            if d > f[cy * cols + cx]:
                continue
            yield
            for ddx, ddy, w in steps:
                nx, ny = cx + ddx, cy + ddy
                if not (0 <= nx < cols and 0 <= ny < rows):
                    continue
                i = ny * cols + nx
                if block[i]:
                    continue
                if ddx and ddy and (block[cy * cols + nx] or block[ny * cols + cx]):
                    continue  # no corner cutting past a wall or a low wall
                cost = w
                # the bot moves from (nx, ny) to (cx, cy): direction (-ddx, -ddy)
                if (cur[i] is not None or cur[cy * cols + cx] is not None) and \
                        (self.against(i, -ddx, -ddy) or self.against(cy * cols + cx, -ddx, -ddy)):
                    if carrier:
                        continue
                    cost *= 3.0
                nd = d + cost
                if nd < f[i]:
                    f[i] = nd
                    heapq.heappush(heap, (nd, nx, ny))
            if into:  # driving onto the stone that lands here costs about half a tile
                p = into.get(cy * cols + cx)
                if p is not None and d + 0.5 < f[p]:
                    f[p] = d + 0.5
                    heapq.heappush(heap, (d + 0.5, p % cols, p // cols))

    def route(self, a, b) -> float:
        """The shortest open route between two points, in tiles (8-way, edge costs ignored): the captures formula's L."""
        cols, rows = self.cols, self.rows
        import heapq
        ga, gb = self.tile(*a), self.tile(*b)
        best = {ga: 0.0}
        heap = [(0.0, ga)]
        while heap:
            d, (cx, cy) = heapq.heappop(heap)
            if (cx, cy) == gb:
                return d
            if d > best.get((cx, cy), 1e9):
                continue
            for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                nx, ny = cx + ddx, cy + ddy
                if not self.passable(nx, ny) or (ddx and ddy and (not self.passable(cx + ddx, cy) or
                                                                  not self.passable(cx, cy + ddy))):
                    continue
                nd = d + (1.41421 if ddx and ddy else 1.0)
                if nd < best.get((nx, ny), 1e9):
                    best[(nx, ny)] = nd
                    heapq.heappush(heap, (nd, (nx, ny)))
        return math.inf


# ------------------------------------------------------------------------------------------------ a skiff
class Skiff:
    def __init__(self, pid, name, team):
        self.pid, self.name, self.team = pid, name, team
        self.x = self.y = 0.0
        self.vx = self.vy = 0.0
        self.hd = 0.0  # hull heading (turns toward the thrust)
        self.a = 0.0  # aim (the prow crystal), from the mouse
        self.mx = self.my = 0.0  # thrust input, -1..1
        self.ax = self.ay = 0.0  # aim point
        self.fire = False
        self.seq = 0  # the last input seq processed (N4)
        self.seen = 0.0  # game time of the last input
        self.hp, self.alive, self.respawn, self.shield = HP, False, 0.0, 0.0
        self.pen = False  # dead and waiting in the team's holding pen (V5)
        self.mana = MANA_MAX
        self.cd = 0.0
        self.carry = None  # the team whose banner I carry
        self.cause = None  # the last death: {"by": name | None, "bt": team, "w": weapon id}
        self.hinted: set = set()  # carrier hints shown this match
        self.kills = self.deaths = self.caps = self.returns = 0
        self.shots = self.hits = 0
        self.kills_by = {w: 0 for w in WEAPONS}
        self.special = DEFAULT_SPECIAL  # the Loadout pick (step 7)
        self.fire2 = False  # right mouse held
        self.sp_cd = 0.0
        self.nope_t = -9.0  # last "refused" notice (a held right click near your stand doesn't spam)
        self.port_cd = 0.0  # step 9: portal re-entry cooldown
        self.ai = None  # bots: role, goal, memory, ...


class Game(BaseGame):
    TICK = TICK
    SEND_EVERY = 2  # views at 15 Hz
    MAX_BOTS = 11
    TEAM_SEATS = 6  # the lobby is the Flintlock seat grid: 2 teams x 6 seats, the host seats bots
    TEAM_NAMES = TEAM_NAMES
    BOT_NAMES = BOT_NAMES
    view_since = True  # room passes the previous view's `bv`: each socket gets each event once (fog-filtered)
    _seat_team = None

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.settings = settings_ok(settings)
        name = self.settings["arena"]
        if name not in ARENAS:
            name = self.rng.choice(ARENA_NAMES)
        self.arena = Arena(name)
        self.bot_order: list = []  # bot pids in the order they joined (deterministic, unlike the base set)
        self.skill = self.settings["bot_skill"]
        self.time_left = self.settings["time_limit"] * 60.0
        self.sudden = False
        self.sudden_t = 0.0
        self.tick = 0
        self.skiffs: dict = {}
        self.bolts: list = []
        self.wisps: list = []  # homing wisps (seeker)
        self.flasks: list = []  # fire flasks (grenade)
        self.mines: list = []  # rune traps
        self.pid_seq = 0
        self.score = [0, 0]
        self.mode = self.settings.get("mode", "ctf")
        nteams = 3 if self.settings["neutral"] and self.arena.neutral else 2  # index 2: the neutral banner
        self.flags = [self._flag_at_home(t) for t in range(nteams)]
        # rune obelisks (Switches mode only): owner team (-1 none), the claiming team and its claim time
        self.obelisks = [{"x": x, "y": y, "own": -1, "by": -1, "hold": 0.0} for x, y in self.arena.obelisks] \
            if self.mode == "switches" else []
        self._hit_grid: dict = {}  # per tick: bucket cell -> enemy-candidate skiffs / traps (T4)
        self.events: list = []  # (id, tick, event): positional and personal events, filtered per viewer in view()
        self.ev_id = 0
        self._sight_at = -1
        self._sight_tab: dict = {}
        self.sight_tests = 0  # pair tests done (T2: <= 66 per view tick at 12 skiffs)

    # ------------------------------------------------------------ players
    def add_player(self, pid, name):
        if pid in self.skiffs:
            return True
        if len(self.skiffs) >= 2 * self.TEAM_SEATS:
            return False
        sizes = [sum(1 for s in self.skiffs.values() if s.team == t) for t in (0, 1)]
        team = self._seat_team if self._seat_team in (0, 1) else (0 if sizes[0] <= sizes[1] else 1)
        s = Skiff(pid, name, team)
        self.skiffs[pid] = s
        self.names[pid] = name
        self._spawn(s)
        return True

    def seat(self, pid, name, team) -> bool:
        self._seat_team = team
        try:
            return self.add_player(pid, name)
        finally:
            self._seat_team = None

    def add_bot(self, team=None):
        self._seat_team = team
        try:
            pid = super().add_bot()
        finally:
            self._seat_team = None
        if pid:
            s = self.skiffs[pid]
            self.bot_order.append(pid)  # Game.bots is a set: this keeps the bots' order (and a seeded match) fixed
            s.special = SPECIAL_IDS[(len(self.bots) - 1) % len(SPECIAL_IDS)]  # bots carry a mix of specials
            s.ai = {"role": "runner", "i": len(self.bots), "goal": None,
                    "mem": Sightings(BOT_MEMORY), "first": {}, "target": None}
            team = [self.skiffs[b] for b in self.bot_order if b in self.bots and self.skiffs[b].team == s.team]
            for b, role in zip(team, bot_roles(len(team))):
                b.ai["role"] = role
        return pid

    def begin(self):
        # T3b: the stand fields are queued first (every bot needs them); the build runs FIELD_POPS pops a tick
        if self.bots:
            for p in self.arena.stand:
                self.arena.ready(self.arena.open_near(*self.arena.tile(*p)))

    def _spawn(self, s):
        spots = self.arena.spawns[s.team]
        x, y = spots[self.rng.randrange(len(spots))]
        s.x, s.y = x + self.rng.uniform(-6, 6), y + self.rng.uniform(-6, 6)
        s.vx = s.vy = 0.0
        s.hd = 0.0 if s.team == 0 else math.pi
        s.a = s.hd
        s.hp, s.alive, s.shield = HP, True, SHIELD  # the 3 s spawn shield from leaving the pen (Rules v2)
        s.pen = False
        s.mana, s.cd = MANA_MAX, 0.0
        s.carry = None

    def in_base(self, s) -> bool:
        return s.alive and dist(s.x, s.y, *self.arena.stand[s.team]) <= BASE_ZONE

    def can_shop(self, s) -> bool:
        """A special may be picked at your base or in the holding pen (dead), never after the end (S1)."""
        return not self.result and (not s.alive or self.in_base(s))

    # ------------------------------------------------------------ input (never trusted: S1, S2)
    def command(self, pid, msg):
        s = self.skiffs.get(pid)
        if s is None or not isinstance(msg, dict):
            return
        s.seen = self.t
        mx, my = num(msg.get("mx"), 0.0, -1, 1), num(msg.get("my"), 0.0, -1, 1)
        m = math.hypot(mx, my)
        s.mx, s.my = (mx / m, my / m) if m > 1 else (mx, my)
        if "ax" in msg or "ay" in msg:
            ar = self.arena
            s.ax = num(msg.get("ax"), s.x, -500, ar.w + 500)
            s.ay = num(msg.get("ay"), s.y, -500, ar.h + 500)
        s.fire = bool(msg.get("fire"))  # a held state: the cooldown and mana decide when it fires (S2)
        s.fire2 = bool(msg.get("fire2"))  # the special, held: its cooldown decides (S2)
        if "special" in msg:  # a Loadout pick: a known id, and only at your base or while dead (S1, G2)
            sp = msg.get("special")
            if isinstance(sp, str) and sp in SPECIALS and self.can_shop(s):
                s.special = sp
        if "seq" in msg:
            s.seq = int(num(msg.get("seq"), s.seq, 0, 2 ** 31 - 1))

    # ------------------------------------------------------------ simulation
    def step(self, dt):
        if self.result:
            return
        self.t += dt
        self.tick += 1
        self._clock(dt)
        if self.result:
            return
        if self.bots and (self.arena._pending or self.arena._build):
            self.arena.pump()
        if len(self.bot_order) != len(self.bots):
            self.bot_order = [b for b in self.bot_order if b in self.bots]
        for pid in self.bot_order:
            self._bot(self.skiffs[pid])
        for s in self.skiffs.values():
            if s.ai is None and self.t - s.seen > INPUT_STALE:
                s.mx = s.my = 0.0
                s.fire = s.fire2 = False
            self._tick_skiff(s, dt)
        self._fly(dt)
        self._fly_wisps(dt)
        self._fly_flasks(dt)
        self._traps(dt)
        self._flags(dt)
        if self.obelisks:
            self._obelisks(dt)
        keep = self.tick - TICK  # events live 1 s: every socket's next view picks them up
        if self.events and self.events[0][1] < keep:
            self.events = [e for e in self.events if e[1] >= keep]
        if self.tick % self.SEND_EVERY == 0:
            self._sight()  # T2: once per view tick, fresh for this tick's views and the bots until the next

    def _clock(self, dt):
        if self.sudden:
            self.sudden_t += dt
            if self.sudden_t >= SUDDEN_MAX:
                self.result = f"Draw {self.score[0]}-{self.score[1]}"
            return
        self.time_left -= dt
        if self.time_left <= 0:
            self.time_left = 0.0
            if self.score[0] != self.score[1]:
                self._win(0 if self.score[0] > self.score[1] else 1)
            else:
                self.sudden = True
                self._event("sudden")

    def _win(self, t):
        self.result = f"{TEAM_NAMES[t]} won {self.score[t]}-{self.score[1 - t]}"

    def _tick_skiff(self, s, dt):
        s.cd = max(0.0, s.cd - dt)
        s.sp_cd = max(0.0, s.sp_cd - dt)
        s.mana = min(MANA_MAX, s.mana + MANA_REGEN * dt)
        if not s.alive:
            s.respawn -= dt
            if s.respawn <= 0:  # only the timer takes you out of the pen, to a spawn (V5)
                self._spawn(s)
                self._event("spawn", x=s.x, y=s.y, tm=s.team, pid=s.pid)
            elif s.pen:  # moving inside the pen only; never fires or casts (V5: server-side)
                self.move(s, dt)
                if s.mx or s.my:
                    s.hd = math.atan2(s.my, s.mx)
            return
        s.shield = max(0.0, s.shield - dt)
        if s.shield > 0 and dist(s.x, s.y, *self.arena.stand[s.team]) > BASE_ZONE:
            s.shield = 0.0  # left the base zone: the shield can't be carried into an attack
        self.move(s, dt)
        self._pieces(s, dt)
        if s.mx or s.my:
            want = math.atan2(s.my, s.mx)
            turn = (want - s.hd + math.pi) % (2 * math.pi) - math.pi
            s.hd += clamp(turn, -10 * dt, 10 * dt)
        s.a = math.atan2(s.ay - s.y, s.ax - s.x)
        if s.fire and s.cd <= 0 and s.mana >= BOLT["mana"]:
            self._fire(s)
        if s.fire2 and s.sp_cd <= 0:
            self._special(s)

    def _pieces(self, s, dt):
        """Portal stones and the carrier hints (step 9). A skiff on a stone comes out of its partner, then can't use a
        stone for PORTAL_CD s (parked on one, it jumps once per cooldown, never back and forth every tick). A carrier
        never jumps; it gets the hint once a match, as it does when it thrusts against a current."""
        ar = self.arena
        s.port_cd = max(0.0, s.port_cd - dt)
        to = ar.portal_at(s.x, s.y) if ar.portal else None
        if to is not None:
            if s.carry is not None:
                self.carrier_hint(s, "portal")
            elif s.port_cd <= 0:
                self._event("portal", x=s.x, y=s.y, pid=s.pid, tx=round(to[0]), ty=round(to[1]))
                s.x, s.y = to
                s.port_cd = PORTAL_CD
        if s.carry is not None and (s.mx or s.my):
            c = ar.current_at(s.x, s.y)
            if c is not None and c[0] * s.mx + c[1] * s.my < -0.5:
                self.carrier_hint(s, "current")

    def speed_of(self, s) -> float:
        return SPEED * (CARRIER if s.carry is not None else 1.0)

    def move(self, s, dt):
        """One tick of ship motion, no momentum (V1): v = speed x input (x carrier) + the conveyor's carry under the
        ship's centre, capped at CAP; then the wall slide on the ship mask (the component into a wall is dropped).
        No input = no motion the same tick (except what a conveyor carries)."""
        sp = self.speed_of(s)
        vx, vy = sp * s.mx, sp * s.my
        c = self.arena.current_at(s.x, s.y)
        if c is not None:
            vx += CARRY * c[0]
            vy += CARRY * c[1]
        m = math.hypot(vx, vy)
        if m > CAP:
            vx, vy = vx / m * CAP, vy / m * CAP
        s.vx, s.vy = vx, vy
        self._slide(s, s.x + vx * dt, s.y + vy * dt)

    def _slide(self, s, nx, ny):
        ar = self.arena
        own = 1 + s.team
        blocks = (lambda cx, cy: ar.wall(cx, cy) or ar.pen_of[cy * ar.cols + cx] != own) if s.pen else ar.blocks_ship
        for _ in range(2):  # a corner can need two pushes
            hit = False
            tx0, ty0 = int((nx - R) // TILE), int((ny - R) // TILE)
            tx1, ty1 = int((nx + R) // TILE), int((ny + R) // TILE)
            near = []
            for cy in range(ty0, ty1 + 1):
                for cx in range(tx0, tx1 + 1):
                    if blocks(cx, cy):
                        qx = min(max(nx, cx * TILE), cx * TILE + TILE) - nx
                        qy = min(max(ny, cy * TILE), cy * TILE + TILE) - ny
                        near.append((qx * qx + qy * qy, cy, cx))
            near.sort()  # the nearest face first: a flat run of wall never snags on the seam between two tiles
            for _d2, cy, cx in near:
                px, py, touched = circle_rect_push(nx, ny, R, (cx * TILE, cy * TILE, TILE, TILE))
                if not touched:
                    continue
                hit = True
                ox, oy = px - nx, py - ny
                d = math.hypot(ox, oy)
                if d > 1e-9:
                    nxn, nyn = ox / d, oy / d
                    vn = s.vx * nxn + s.vy * nyn
                    if vn < 0:  # moving into the wall: that component goes (bounce walls stop ships too)
                        s.vx -= vn * nxn
                        s.vy -= vn * nyn
                nx, ny = px, py
            if not hit:
                break
        s.x, s.y = nx, ny

    # ------------------------------------------------------------ the arcane bolt
    def _fire(self, s):
        s.cd = BOLT["cd"]
        s.mana -= BOLT["mana"]
        a = s.a
        if s.ai is not None:  # a bot's aim error, one Gaussian draw per shot (Rules: bot skill)
            a += self.rng.gauss(0.0, math.radians(BOT_SKILL[self.skill]["err"]))
        ox, oy = s.x + math.cos(a) * (R + 2), s.y + math.sin(a) * (R + 2)
        if self.bolts and len(self.bolts) + len(self.wisps) + len(self.flasks) >= MAX_PROJECTILES:
            self.bolts.pop(0)  # T4: the room's live projectiles stay <= 200; the oldest bolt goes
        self.pid_seq += 1
        # q: the seq of the input that fired it (V4: the shooter's client adopts it for its predicted bolt)
        self.bolts.append({"id": self.pid_seq, "o": s.pid, "tm": s.team, "x": ox, "y": oy, "q": s.seq,
                           "vx": math.cos(a) * BOLT["speed"], "vy": math.sin(a) * BOLT["speed"], "life": BOLT_LIFE})
        s.shots += 1
        self._event("shot", pid=s.pid)  # N2: the client only plays a sound for it

    def _buckets(self):
        """T4: the bolt-hit candidates by HIT_CELL cell, built once a tick: live skiffs and the
        traps. A bolt's swept box only visits the cells it overlaps (the box reject and the hit test are unchanged)."""
        grid: dict = {}
        for s in self.skiffs.values():
            if s.alive:
                grid.setdefault((int(s.x // HIT_CELL), int(s.y // HIT_CELL)), [[], []])[0].append(s)
        for m in self.mines:
            grid.setdefault((int(m["x"] // HIT_CELL), int(m["y"] // HIT_CELL)), [[], []])[1].append(m)
        return grid

    def _fly(self, dt):
        ar = self.arena
        live = []
        grid = self._buckets() if self.bolts else None
        pad = max(HIT_R, MINE["hit_r"])
        for b in self.bolts:
            x1, y1 = b["x"], b["y"]
            x2, y2 = x1 + b["vx"] * dt, y1 + b["vy"] * dt
            best = ar.ray(x1, y1, x2, y2)  # T5: the DDA over this tick's segment
            best = 2.0 if best is None else best
            who = None
            lx, hx = (x1, x2) if x1 < x2 else (x2, x1)
            ly, hy = (y1, y2) if y1 < y2 else (y2, y1)
            trap = None
            ms, ss = [], []
            for gy in range(int((ly - pad) // HIT_CELL), int((hy + pad) // HIT_CELL) + 1):
                for gx in range(int((lx - pad) // HIT_CELL), int((hx + pad) // HIT_CELL) + 1):
                    c = grid.get((gx, gy))
                    if c is not None:
                        ss += c[0]
                        ms += c[1]
            for m in ms:  # one bolt breaks an enemy rune trap (box reject, then the swept-circle test)
                if m["tm"] == b["tm"] or m.get("gone") or m["x"] < lx - MINE["hit_r"] or m["x"] > hx + MINE["hit_r"] \
                        or m["y"] < ly - MINE["hit_r"] or m["y"] > hy + MINE["hit_r"]:
                    continue
                t = seg_circle_hit(x1, y1, x2, y2, m["x"], m["y"], MINE["hit_r"] + BOLT["r"])
                if t is not None and t < best:
                    best, trap = t, m
            for s in ss:
                if s.team == b["tm"] or not s.alive:
                    continue
                if s.x < lx - HIT_R or s.x > hx + HIT_R or s.y < ly - HIT_R or s.y > hy + HIT_R:
                    continue
                t = seg_circle_hit(x1, y1, x2, y2, s.x, s.y, HIT_R)
                if t is not None and t < best:
                    best, who, trap = t, s, None
            if best <= 1.0 and who is None and trap is None and self._reflect(b, x1, y1, x2, y2):
                b["life"] -= dt  # off a bounce wall: it flies on (within its range)
                if b["life"] > 0:
                    live.append(b)
                continue
            if best <= 1.0:
                px, py = x1 + (x2 - x1) * best, y1 + (y2 - y1) * best
                if trap is not None:
                    trap["gone"] = True  # still in this tick's buckets: no second bolt breaks it again
                    self.mines.remove(trap)
                    self._event("trapgone", x=trap["x"], y=trap["y"], tm=trap["tm"], id=trap["id"])
                elif who is None:
                    self._event("puff", x=px, y=py, tm=b["tm"])
                elif who.shield > 0:
                    self._event("ward", x=px, y=py, tm=b["tm"], pid=who.pid)
                else:
                    o = self.skiffs.get(b["o"])
                    if o is not None:
                        o.hits += 1
                    self._event("hit", x=px, y=py, tm=b["tm"], pid=who.pid)
                    self.damage(who, BOLT["dmg"], o, "bolt")
                continue
            b["x"], b["y"] = x2, y2
            b["life"] -= dt
            if b["life"] > 0:
                live.append(b)
        self.bolts = live

    def _reflect(self, p, x1, y1, x2, y2, vx="vx", vy="vy") -> bool:
        """Rules v2: a laser (or seeker) that meets a bounce wall reflects (angle of reflection) and flies on; a plain
        wall stops it. Moves p to the face and turns it; False when the wall hit is not a bounce wall."""
        ar = self.arena
        w = ar.ray_n(x1, y1, x2, y2)
        if w is None:
            return False
        t, nx, ny = w
        px, py = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
        cx, cy = int((px - nx * 0.5) // TILE), int((py - ny * 0.5) // TILE)
        if not (0 <= cx < ar.cols and 0 <= cy < ar.rows) or not ar.ward[cy * ar.cols + cx]:
            return False
        p["x"], p["y"] = px + nx * 0.01, py + ny * 0.01
        if vx is not None:
            if nx:
                p[vx] = -p[vx]
            if ny:
                p[vy] = -p[vy]
        else:  # a seeker: its heading
            dx, dy = math.cos(p["a"]), math.sin(p["a"])
            p["a"] = math.atan2(-dy if ny else dy, -dx if nx else dx)
        return True

    # ------------------------------------------------------------ specials (step 7)
    def _special(self, s):
        sp = s.special
        a = s.a
        if s.ai is not None and sp in ("ricochet", "seeker"):
            a += self.rng.gauss(0.0, math.radians(BOT_SKILL[self.skill]["err"]))
        if sp == "ricochet":
            self._beam(s, a)
        elif sp == "seeker":
            self._launch_wisp(s, a)
        elif sp == "grenade":
            self._throw(s)
        elif sp == "mine":
            if not self._lay(s):
                return  # refused: no cooldown spent
        s.sp_cd = SPECIALS[sp]["cd"]

    def _beam(self, s, a):
        """Bouncing beam: hitscan along the aim, reflecting off ramparts (angle of reflection, both components at a
        corner: T5), at most 3 bounces and 640 px in all (T6: <= 4 DDA segments). Stops at the first enemy."""
        ar = self.arena
        x, y = s.x, s.y
        dx, dy = math.cos(a), math.sin(a)
        left = RICOCHET["len"]
        pts = [round(x), round(y)]
        hr = R + RICOCHET["r"]
        for bounce in range(RICOCHET["bounces"] + 1):
            x2, y2 = x + dx * left, y + dy * left
            w = ar.ray_n(x, y, x2, y2)
            best = w[0] if w is not None else 1.0
            who = None
            for e in self.skiffs.values():
                if e.team == s.team or not e.alive:
                    continue
                t = seg_circle_hit(x, y, x2, y2, e.x, e.y, hr)
                if t is not None and t < best:
                    best, who = t, e
            px, py = x + (x2 - x) * best, y + (y2 - y) * best
            pts += [round(px), round(py)]
            if who is not None:
                if who.shield > 0:
                    self._event("ward", x=px, y=py, tm=s.team, pid=who.pid)
                else:
                    self._event("hit", x=px, y=py, tm=s.team, pid=who.pid)
                    self.damage(who, RICOCHET["dmg"], s, "ricochet")
                break
            if w is None or bounce == RICOCHET["bounces"]:
                break
            _t, nx, ny = w
            left -= left * best
            if nx:
                dx = -dx
            if ny:
                dy = -dy
            x, y = px + nx * 0.01, py + ny * 0.01  # off the face, so the next segment starts outside the rampart
        self._event("beam", tm=s.team, pid=s.pid, pts=pts)
        return pts

    def _wisp_target(self, s, a):
        """G1: the enemy a wisp homes on: inside the shooter's screen box (BOT_SCREEN) with a clear DDA line at
        launch, the one nearest the aim direction; None means it flies straight."""
        hw, hh = BOT_SCREEN
        best, bd = None, math.inf
        for e in self.skiffs.values():
            if e.team == s.team or not e.alive:
                continue
            if abs(e.x - s.x) > hw or abs(e.y - s.y) > hh or not self.arena.los(s.x, s.y, e.x, e.y):
                continue
            off = abs((math.atan2(e.y - s.y, e.x - s.x) - a + math.pi) % (2 * math.pi) - math.pi)
            if off < bd:
                best, bd = e, off
        return best

    def _launch_wisp(self, s, a):
        mine = [w for w in self.wisps if w["o"] == s.pid]
        if len(mine) >= SEEKER["per_ship"]:
            self.wisps.remove(mine[0])  # T4: <= 2 a skiff, the oldest goes
        self._room_cap()
        tgt = self._wisp_target(s, a)
        self.pid_seq += 1
        ox, oy = s.x + math.cos(a) * (R + 4), s.y + math.sin(a) * (R + 4)
        self.wisps.append({"id": self.pid_seq, "o": s.pid, "tm": s.team, "x": ox, "y": oy, "a": a,
                           "tgt": tgt.pid if tgt is not None else None, "life": SEEKER["life"]})
        self._event("wisp", pid=s.pid)

    def _room_cap(self):
        """T4: a new wisp or flask may push the room past 200 live projectiles: the oldest bolt goes."""
        if self.bolts and len(self.bolts) + len(self.wisps) + len(self.flasks) >= MAX_PROJECTILES:
            self.bolts.pop(0)

    def _fly_wisps(self, dt):
        ar = self.arena
        check = self.tick % self.SEND_EVERY == 0  # G1: the line is re-checked at 15 Hz, not every tick
        live = []
        for w in self.wisps:
            t = self.skiffs.get(w["tgt"]) if w["tgt"] is not None else None
            if t is not None and (not t.alive):
                w["tgt"], t = None, None
            if t is not None and check and not ar.los(w["x"], w["y"], t.x, t.y):
                w["tgt"], t = None, None  # lost behind a rampart: it flies on straight
            if t is not None:
                want = math.atan2(t.y - w["y"], t.x - w["x"])
                turn = (want - w["a"] + math.pi) % (2 * math.pi) - math.pi
                w["a"] += clamp(turn, -SEEKER["turn"] * dt, SEEKER["turn"] * dt)
            x1, y1 = w["x"], w["y"]
            x2, y2 = x1 + math.cos(w["a"]) * SEEKER["speed"] * dt, y1 + math.sin(w["a"]) * SEEKER["speed"] * dt
            best = ar.ray(x1, y1, x2, y2)
            best = 2.0 if best is None else best
            who = None
            for e in self.skiffs.values():
                if e.team == w["tm"] or not e.alive:
                    continue
                h = seg_circle_hit(x1, y1, x2, y2, e.x, e.y, R + SEEKER["r"])
                if h is not None and h < best:
                    best, who = h, e
            if best <= 1.0 and who is None and self._reflect(w, x1, y1, x2, y2, None, None):
                w["life"] -= dt
                if w["life"] > 0:
                    live.append(w)
                continue
            if best <= 1.0:
                px, py = x1 + (x2 - x1) * best, y1 + (y2 - y1) * best
                if who is None:
                    self._event("puff", x=px, y=py, tm=w["tm"])
                elif who.shield > 0:
                    self._event("ward", x=px, y=py, tm=w["tm"], pid=who.pid)
                else:
                    self._event("hit", x=px, y=py, tm=w["tm"], pid=who.pid)
                    self.damage(who, SEEKER["dmg"], self.skiffs.get(w["o"]), "seeker")
                continue
            w["x"], w["y"] = x2, y2
            w["life"] -= dt
            if w["life"] > 0:
                live.append(w)
        self.wisps = live

    def _throw(self, s):
        """Fire flask: lobbed toward the aim point (at most 7 tiles) over low walls, landing there after 0.5 s unless a
        wall bounces it (restitution 0.6); it bursts 0.5 s after the throw (Rules v2)."""
        mine = [f for f in self.flasks if f["o"] == s.pid]
        if len(mine) >= GRENADE["per_ship"]:
            self.flasks.remove(mine[0])  # T4: <= 2 a skiff
        self._room_cap()
        tx, ty = s.ax, s.ay
        if s.ai is not None:  # a bot's throw error (the same Gaussian aim error as its shots)
            d0 = dist(s.x, s.y, tx, ty)
            er = self.rng.gauss(0.0, math.radians(BOT_SKILL[self.skill]["err"])) * d0
            a0 = math.atan2(ty - s.y, tx - s.x) + math.pi / 2
            tx, ty = tx + math.cos(a0) * er, ty + math.sin(a0) * er
        d = dist(s.x, s.y, tx, ty)
        if d > GRENADE["range"]:
            tx, ty = s.x + (tx - s.x) / d * GRENADE["range"], s.y + (ty - s.y) / d * GRENADE["range"]
        fl = GRENADE["flight"]
        self.pid_seq += 1
        self.flasks.append({"id": self.pid_seq, "o": s.pid, "tm": s.team, "x": s.x, "y": s.y, "vx": (tx - s.x) / fl,
                            "vy": (ty - s.y) / fl, "fly": fl, "fuse": GRENADE["fuse"]})
        self._event("toss", pid=s.pid)

    def _fly_flasks(self, dt):
        ar = self.arena
        live = []
        for f in self.flasks:
            if f["fly"] > 0:
                step = min(dt, f["fly"])
                x2, y2 = f["x"] + f["vx"] * step, f["y"] + f["vy"] * step
                w = ar.ray_n(f["x"], f["y"], x2, y2)
                if w is not None:  # bounce off the rampart's face, losing 40% of the speed
                    t, nx, ny = w
                    f["x"] += (x2 - f["x"]) * t + nx * 0.5
                    f["y"] += (y2 - f["y"]) * t + ny * 0.5
                    if nx:
                        f["vx"] = -f["vx"]
                    if ny:
                        f["vy"] = -f["vy"]
                    f["vx"] *= GRENADE["rest"]
                    f["vy"] *= GRENADE["rest"]
                else:
                    f["x"], f["y"] = x2, y2
                f["fly"] -= dt
            f["fuse"] -= dt
            if f["fuse"] <= 1e-6:  # float steps: 30 x (1/30) must burst on the 30th tick
                self._burst(f)
            else:
                live.append(f)
        self.flasks = live

    def splash(self, d) -> float:
        """Fire flask damage at d px from the burst: 70 at the centre down to 30 at 64 px, none beyond."""
        g = GRENADE
        return 0.0 if d > g["splash"] else g["max"] - (g["max"] - g["min"]) * d / g["splash"]

    def _burst(self, f):
        o = self.skiffs.get(f["o"])
        self._event("burst", x=f["x"], y=f["y"], tm=f["tm"], pid=f["o"])
        for e in self.skiffs.values():
            if not e.alive or (e.team == f["tm"] and e.pid != f["o"]):
                continue  # enemies and the thrower (your own flask hurts you), never teammates
            d = dist(f["x"], f["y"], e.x, e.y)
            if d > GRENADE["splash"] or not self.arena.los(f["x"], f["y"], e.x, e.y):
                continue
            self.damage(e, self.splash(d), o, "grenade")

    def trap_refused(self, team, x, y) -> bool:
        """Rules: no trap within 4 tiles of your own banner stand or inside your own base zone (6 tiles from it):
        defence can't ring the grab spot."""
        return dist(x, y, *self.arena.stand[team]) <= max(MINE["no_stand"], BASE_ZONE)

    @staticmethod
    def _trap_spot(s):
        return s.x - math.cos(s.hd) * (R + 8), s.y - math.sin(s.hd) * (R + 8)

    def _lay(self, s) -> bool:
        if self.trap_refused(s.team, *self._trap_spot(s)):
            if s.ai is None and self.t - s.nope_t > 1.5:
                s.nope_t = self.t
                self._event("msg", to=s.pid, m="trap")  # v2 step 6: a message-line line, never a popup
            return False
        x, y = self._trap_spot(s)
        mine = [m for m in self.mines if m["o"] == s.pid]
        if len(mine) >= MINE["per_ship"]:
            self.mines.remove(mine[0])  # T4: <= 3 a skiff, the oldest goes
        team = [m for m in self.mines if m["tm"] == s.team]
        if len(team) >= MINE["per_team"]:
            self.mines.remove(team[0])  # <= 8 a team (Rules: defence can't ring a stand)
        self.pid_seq += 1
        self.mines.append({"id": self.pid_seq, "o": s.pid, "tm": s.team, "x": x, "y": y, "arm": MINE["arm"]})
        self._event("lay", to=s.pid, tm=s.team, pid=s.pid)  # only the layer hears it (G3: no tell to enemies)
        return True

    def _traps(self, dt):
        if not self.mines:
            return
        reach = MINE["r"] + R
        live = []
        for m in self.mines:
            if m["arm"] > 0:
                m["arm"] -= dt
                live.append(m)
                continue
            who = None
            for e in self.skiffs.values():
                if e.team != m["tm"] and e.alive and abs(e.x - m["x"]) <= reach \
                        and abs(e.y - m["y"]) <= reach and dist(e.x, e.y, m["x"], m["y"]) <= reach:
                    who = e
                    break
            if who is None:
                live.append(m)
                continue
            self._event("trap", x=m["x"], y=m["y"], tm=m["tm"], id=m["id"])
            self.damage(who, MINE["dmg"], self.skiffs.get(m["o"]), "mine")
        self.mines = live

    def traps_for(self, me):
        """G3: what a viewer may see of the traps: their own team's always; an enemy trap only within 3 tiles with a
        clear line (the one exception to "no fog"). A spectator sees them all."""
        out = []
        for m in self.mines:
            if me is not None and m["tm"] != me.team:
                if not me.alive or abs(m["x"] - me.x) > MINE["see"] or abs(m["y"] - me.y) > MINE["see"] \
                        or dist(m["x"], m["y"], me.x, me.y) > MINE["see"] \
                        or not self.arena.los(me.x, me.y, m["x"], m["y"]):
                    continue
            out.append([m["id"], round(m["x"]), round(m["y"]), m["tm"], 1 if m["arm"] <= 0 else 0])
        return out

    def damage(self, v, amount, by, weapon):
        if not v.alive or v.shield > 0 or amount <= 0:
            return
        v.hp -= amount
        if v.hp <= 0:
            self._kill(v, by, weapon)

    def _kill(self, v, by, weapon):
        v.alive, v.hp, v.respawn = False, 0, float(self.settings["respawn_wait"])
        v.vx = v.vy = 0.0
        v.fire = v.fire2 = False
        v.deaths += 1
        if v.carry is not None:
            f = self.flags[v.carry]
            v.carry = None
            f.update(state="dropped", x=v.x, y=v.y, pid=None, timer=FLAG_RETURN, wait=PICKUP_DELAY)
            self._event("flag", e="dropped", tm=f["team"], who=v.name)
        if by is not None and by.team != v.team:
            by.kills += 1
            by.kills_by[weapon] = by.kills_by.get(weapon, 0) + 1
        v.cause = {"by": by.name if by is not None else None, "bt": by.team if by is not None else -1, "w": weapon,
                   "own": by is v}
        self._event("kill", x=v.x, y=v.y, tm=v.team, v=v.name, vt=v.team, vid=v.pid,
                    by=by.name if by is not None else None, bt=by.team if by is not None else -1,
                    kid=by.pid if by is not None else None, w=weapon)
        self._to_pen(v)

    def _to_pen(self, v):
        """V5: the dead ship goes to its team's holding pen until the Respawn wait is up (only death puts you in)."""
        spots = self.arena.pens[v.team]
        if not spots:
            return
        x, y = spots[self.rng.randrange(len(spots))]
        v.x, v.y = x + self.rng.uniform(-4, 4), y + self.rng.uniform(-4, 4)
        v.mx = v.my = v.vx = v.vy = 0.0
        v.pen = True

    # ------------------------------------------------------------ banners (Flintlock rules)
    def stand_of(self, t):
        """A banner's stand: a team's, or (t == NEUTRAL_TEAM) the neutral one."""
        return self.arena.neutral if t == NEUTRAL_TEAM else self.arena.stand[t]

    def _flag_at_home(self, t):
        x, y = self.stand_of(t)
        return {"team": t, "state": "home", "x": x, "y": y, "pid": None, "timer": 0.0, "wait": 0.0}

    def _home(self, f):
        x, y = self.stand_of(f["team"])
        f.update(state="home", x=x, y=y, pid=None, timer=0.0, wait=0.0)

    def _flags(self, dt):
        for f in self.flags:
            if f["state"] == "dropped":
                f["wait"] = max(0.0, f["wait"] - dt)
                if f["team"] == NEUTRAL_TEAM:
                    continue  # the neutral banner never goes home on its own
                f["timer"] -= dt
                if f["timer"] <= 0:
                    self._home(f)
                    self._event("flag", e="returned", tm=f["team"], who=None)
            elif f["state"] == "gone":  # a captured neutral banner: back on its stand after NEUTRAL_RESPAWN
                f["timer"] -= dt
                if f["timer"] <= 0:
                    self._home(f)
                    self._event("flag", e="back", tm=f["team"], who=None)
            elif f["state"] == "carried":
                c = self.skiffs.get(f["pid"])
                if c is None or not c.alive or c.carry != f["team"]:
                    self._home(f)
                else:
                    f["x"], f["y"] = c.x, c.y
        for s in self.skiffs.values():
            if not s.alive:
                continue
            for f in self.flags:
                if f["state"] not in ("home", "dropped") or dist(s.x, s.y, f["x"], f["y"]) > FLAG_TOUCH:
                    continue
                if f["team"] != s.team and s.carry is None and (f["state"] == "home" or f["wait"] <= 0):
                    f.update(state="carried", pid=s.pid)
                    s.carry = f["team"]
                    self._event("flag", e="taken", tm=f["team"], who=s.name, pid=s.pid)
                elif f["team"] == s.team and f["state"] == "dropped":
                    self._home(f)
                    s.returns += 1
                    self._event("flag", e="returned", tm=f["team"], who=s.name)
            if s.carry is not None and dist(s.x, s.y, *self.arena.stand[s.team]) <= CAPTURE_R:
                self._capture(s)

    def _capture(self, s):
        f = self.flags[s.carry]
        s.carry = None
        s.caps += 1
        self.score[s.team] += 1
        if f["team"] == NEUTRAL_TEAM:  # scores 1, then is gone for NEUTRAL_RESPAWN s
            f.update(state="gone", pid=None, timer=NEUTRAL_RESPAWN, wait=0.0)
            f["x"], f["y"] = self.arena.neutral
        else:
            self._home(f)
        self._event("flag", e="captured", tm=f["team"], who=s.name, by=s.team)
        t = s.team
        if self.sudden or self.score[t] - self.score[1 - t] >= MERCY:
            self._win(t)

    def carrier_hint(self, s, kind: str) -> bool:
        """A one-line hint, at most once per match per player, when a carrier rule blocks you ("portal": carriers
        can't use portal stones, "current": a carrier can't climb a ley current)."""
        if kind in s.hinted or s.ai is not None:
            return False
        s.hinted.add(kind)
        self._event("msg", to=s.pid, m=kind)  # v2 step 6: shown on the HUD's message line
        return True

    # ------------------------------------------------------------ rune obelisks (Switches mode)
    def _obelisks(self, dt):
        """Claim: a team's skiff within 1 tile for 1.0 s with no enemy within 2 tiles (Rules). The team holding every
        obelisk wins."""
        for ob in self.obelisks:
            near, guard = set(), set()
            for s in self.skiffs.values():
                if not s.alive:
                    continue
                d = dist(s.x, s.y, ob["x"], ob["y"])
                if d <= OBELISK_GUARD:
                    guard.add(s.team)
                    if d <= OBELISK_R:
                        near.add(s.team)
            t = next(iter(near)) if len(near) == 1 else -1
            if t < 0 or t == ob["own"] or (guard - {t}):
                ob["hold"], ob["by"] = 0.0, -1
                continue
            if ob["by"] != t:
                ob["hold"], ob["by"] = 0.0, t
            ob["hold"] += dt
            if ob["hold"] >= OBELISK_CLAIM - 1e-9:
                ob["own"], ob["hold"], ob["by"] = t, 0.0, -1
                self._event("obelisk", x=ob["x"], y=ob["y"], tm=t)
        owners = {ob["own"] for ob in self.obelisks}
        if len(owners) == 1 and -1 not in owners:
            self._win(owners.pop())

    # ------------------------------------------------------------ bot perception (T2) and events
    def _sight(self):
        """The bots' perception table for this view tick: pid -> set of enemy pids on that skiff's screen (BOT_SCREEN
        around it; walls hide nothing: no fog). Symmetric, one box test per enemy pair (<= 36 at 6 v 6), computed once
        per view tick and shared by every bot (T2)."""
        if self._sight_at == self.tick:
            return self._sight_tab
        tab = {pid: set() for pid in self.skiffs}
        alive = [s for s in self.skiffs.values() if s.alive]
        hw, hh = BOT_SCREEN
        for i, a in enumerate(alive):
            for b in alive[i + 1:]:
                if a.team == b.team:
                    continue
                self.sight_tests += 1
                if abs(a.x - b.x) <= hw and abs(a.y - b.y) <= hh:
                    tab[a.pid].add(b.pid)
                    tab[b.pid].add(a.pid)
        self._sight_tab, self._sight_at = tab, self.tick
        return tab

    def line_of_fire(self, s, x, y) -> bool:
        """No rampart between skiff `s` and (x, y) (the DDA raycast): bots fire only along a clear line."""
        return self.arena.ray(s.x, s.y, x, y) is None

    def _event(self, k, x=None, y=None, tm=None, to=None, **data):
        """An event for the views (sounds, flashes, news). `to`: only that player gets it (a hint)."""
        self.ev_id += 1
        e = {"k": k, **{kk: (round(v, 2) if isinstance(v, float) else v) for kk, v in data.items()}}
        if x is not None:
            e["x"], e["y"] = round(x), round(y)
        if tm is not None:
            e["tm"] = tm
        self.events.append((self.ev_id, self.tick, e, to))

    def _events_for(self, me, since):
        """The events since this socket's last view (`since` = its last `bv`; a new socket starts from now)."""
        if since is None:
            return []
        return [e for eid, _tick, e, to in self.events
                if eid > since and (to is None or (me is not None and to == me.pid))]

    # ------------------------------------------------------------ views
    def view(self, pid, since=None):
        me = self.skiffs.get(pid)
        skiffs = []
        for s in self.skiffs.values():  # no fog (owner 2026-12-12): everyone sees every skiff
            if not s.alive and not s.pen:
                continue
            # no aim angle (owner 2026-12-13: "do not give aim queues ... that other players would see")
            p = {"id": s.pid, "tm": s.team, "x": round(s.x), "y": round(s.y), "vx": round(s.vx), "vy": round(s.vy),
                 "hd": round(s.hd, 2), "hp": s.hp}
            if s.shield > 0:
                p["sh"] = 1
            if s.carry is not None:
                p["fl"] = s.carry
            if s.pen:
                p["pn"] = 1  # waiting in the holding pen (V5)
            skiffs.append(p)
        mine_pid = me.pid if me is not None else None
        bolts = [[b["id"], round(b["x"]), round(b["y"]), round(b["vx"]), round(b["vy"]), b["tm"]]
                 + ([b.get("q", 0)] if b["o"] == mine_pid and BOLT_LIFE - b["life"] < Q_AGE else [])
                 for b in self.bolts]  # your own new ones carry their seq (V4; N2: only while young)
        wisps = [[w["id"], round(w["x"]), round(w["y"]), round(w["a"], 2), w["tm"]] for w in self.wisps]
        flasks = [[f["id"], round(f["x"]), round(f["y"]), round(max(0.0, f["fly"]) / GRENADE["flight"], 2),
                   round(f["fuse"], 1), f["tm"]] for f in self.flasks]
        out = {
            "t": math.ceil(self.time_left), "sd": self.sudden, "score": self.score, "mercy": MERCY,
            "s": skiffs, "b": bolts, "w": wisps, "g": flasks, "m": self.traps_for(me),
            "fl": [{"tm": f["team"], "st": f["state"], "x": round(f["x"]), "y": round(f["y"]),
                    "w": round(f["wait"], 1)} for f in self.flags],
            **({"ob": [[o["own"], o["by"], round(o["hold"], 1)] for o in self.obelisks]} if self.obelisks else {}),
            "board": [{"id": s.pid, "n": s.name, "tm": s.team, "k": s.kills, "d": s.deaths, "c": s.caps,
                       "bot": s.ai is not None} for s in self.skiffs.values()],
            "ev": self._events_for(me, since),
            "bv": self.ev_id,
        }
        if me is not None:
            m = {"id": me.pid, "tm": me.team, "alive": me.alive, "rs": round(max(0.0, me.respawn), 1),
                 "hp": me.hp, "mana": int(me.mana), "k": me.kills, "d": me.deaths, "c": me.caps,
                 "fl": -1 if me.carry is None else me.carry, "seq": me.seq, "vx": round(me.vx, 1),
                 "vy": round(me.vy, 1), "x": round(me.x, 1), "y": round(me.y, 1), "base": self.in_base(me),
                 "shop": self.can_shop(me), "sh": round(me.shield, 1), "sp": me.special,
                 "spcd": round(me.sp_cd, 1)}
            if not me.alive and me.cause:
                m["cause"] = me.cause
            out["me"] = m
        return out

    def static(self):
        """Sent once per connection (N1): the arena and the fixed numbers. Never in the per-tick view."""
        ar = self.arena
        return {"arena": ar.name, "blurb": ARENAS[ar.name]["blurb"], "tile": TILE, "grid": ar.grid, "w": ar.w,
                "h": ar.h, "stands": [[round(x), round(y)] for x, y in ar.stand], "base_zone": BASE_ZONE,
                "capture_r": CAPTURE_R, "screen": list(BOT_SCREEN), "teams": list(TEAM_NAMES), "phys": SKIMMER_PHYS,
                "mana_max": MANA_MAX, "bolt_mana": BOLT["mana"], "bolt_cd": BOLT["cd"], "bolt_speed": BOLT["speed"], "hp": HP, "respawn": self.settings["respawn_wait"],
                "causes": CAUSES, "skill": self.skill, "specials": SPECIALS,
                "special_ids": SPECIAL_IDS, "flask_flight": GRENADE["flight"], "fuse": GRENADE["fuse"],
                "splash": GRENADE["splash"], "trap_r": MINE["r"], "mode": self.mode,
                "neutral": [round(v) for v in ar.neutral] if len(self.flags) > 2 else None,
                "obelisks": [[round(o["x"]), round(o["y"])] for o in self.obelisks], "portal_cd": PORTAL_CD}

    # ------------------------------------------------------------ end of game
    def summary(self):
        """The end board: per player captures, returns, kills (and kills per weapon), deaths. Only after the end."""
        if not self.result:
            return None
        if self.result.startswith("Draw"):
            order, won = (0, 1), None
        else:
            won = 0 if self.result.startswith(TEAM_NAMES[0]) else 1
            order = (won, 1 - won)
        teams = []
        for t in order:
            rows = []
            for s in self.skiffs.values():
                if s.team != t:
                    continue
                row = {"n": s.name, "bot": s.ai is not None, "c": s.caps, "r": s.returns, "k": s.kills,
                       "d": s.deaths, "acc": round(100 * s.hits / s.shots) if s.shots else 0}
                for w in WEAPONS:
                    row["k_" + w] = s.kills_by.get(w, 0)
                rows.append(row)
            rows.sort(key=lambda r: (-r["c"], -r["k"]))
            teams.append({"name": TEAM_NAMES[t], "won": won == t, "draw": won is None,
                          "note": f"{self.score[t]} captures", "players": rows})
        cols = [["c", "Captures"], ["r", "Returns"], ["k", "Kills"], ["d", "Deaths"]]
        cols += [["k_" + w, f"{CAUSES[w]['name'].capitalize()} kills"] for w in WEAPONS]
        cols += [["acc", "Bolt accuracy %"]]
        return {"teams": teams, "cols": cols}

    # ------------------------------------------------------------ bots (fair perception: the T2 screen table only)
    def _bot(self, s):
        ai = s.ai
        if not s.alive:
            s.fire = s.fire2 = False
            s.mx = s.my = 0.0
            ai["first"].clear()
            return
        tab = self._sight_tab if self._sight_at >= 0 else self._sight()
        seen_now = tab.get(s.pid, set())
        mem = ai["mem"]
        foes = []
        for pid in sorted(seen_now):  # a set of pid strings: sorted so a seeded match replays
            e = self.skiffs.get(pid)
            if e is None or not e.alive:
                continue
            ai["first"].setdefault(pid, self.t)
            mem.saw(pid, self.t, e.x, e.y, e.vx, e.vy, carry=e.carry is not None, low=e.hp < 50)
            foes.append(e)
        for pid in list(ai["first"]):
            if pid not in seen_now:
                del ai["first"][pid]  # lost sight: the next sighting needs a new reaction time
        if (self.tick + ai["i"]) % BOT_THINK == 0 or ai["goal"] is None:
            ai["goal"] = self._bot_goal(s, foes)
        s.mx, s.my = self._bot_steer(s, ai["goal"])
        # fight: the carrier first, else the nearest enemy in sight that the shield doesn't protect
        targets = [e for e in foes if e.shield <= 0]
        s.fire = s.fire2 = False
        if not targets:
            ai["target"] = None
            sp = math.hypot(s.vx, s.vy)
            if sp > 20:
                s.ax, s.ay = s.x + s.vx, s.y + s.vy
            return
        e = min(targets, key=lambda e: (e.carry is None, dist(s.x, s.y, e.x, e.y)))
        ai["target"] = e.pid
        s.ax, s.ay = self.bot_aim(s, e.x, e.y, e.vx, e.vy)
        d = dist(s.x, s.y, e.x, e.y)
        if d <= BOLT["range"] * 0.95 and self.t - ai["first"].get(e.pid, self.t) >= BOT_SKILL[self.skill]["react"] \
                and s.mana >= BOLT["mana"] and self.line_of_fire(s, e.x, e.y):
            s.fire = True
        if s.sp_cd <= 0 and self.t - ai["first"].get(e.pid, self.t) >= BOT_SKILL[self.skill]["react"]:
            s.fire2 = self._bot_special(s, e, d)

    def _bot_special(self, s, e, d) -> bool:
        """When a bot uses its special: each at its best range (Rules table), on an enemy it sees."""
        sp = s.special
        if sp == "ricochet":
            return d <= 5 * TILE and self.line_of_fire(s, e.x, e.y)
        if sp == "seeker":
            return 4 * TILE <= d <= 12 * TILE
        if sp == "grenade":
            return 2 * TILE <= d <= GRENADE["range"]
        if sp == "mine":  # dropped in its wake when chased (the enemy behind it, close)
            behind = math.cos(math.atan2(e.y - s.y, e.x - s.x) - s.hd) < 0
            return behind and d <= 6 * TILE and not self.trap_refused(s.team, *self._trap_spot(s))
        return False

    def bot_aim(self, s, tx, ty, tvx, tvy):
        """Where a bot aims: the target's last-seen spot plus `lead` x the true lead (from its last-seen velocity).
        The per-shot angle error is drawn when the bolt leaves (_fire)."""
        lead = BOT_SKILL[self.skill]["lead"]
        tf = dist(s.x, s.y, tx, ty) / BOLT["speed"]
        return tx + tvx * tf * lead, ty + tvy * tf * lead

    def _bot_goal(self, s, foes):
        ar = self.arena
        me, them = s.team, 1 - s.team
        own, enemy = self.flags[me], self.flags[them]
        role = s.ai["role"]
        if s.carry is not None:
            return ar.stand[me]
        if own["state"] in ("dropped", "carried") and role != "runner":
            return own["x"], own["y"]  # carriers and dropped banners are public: chase / return it
        if role == "defender":
            fx, fy = ar.stand[me]
            return fx + self.rng.uniform(-96, 96), fy + self.rng.uniform(-96, 96)
        if role == "hunter":
            if foes:
                e = min(foes, key=lambda e: dist(s.x, s.y, e.x, e.y))
                return e.x, e.y
            mem = s.ai["mem"]
            for key, _m in mem.fresh(self.t):
                spot = mem.guess(key, self.t, ok=lambda x, y: ar.passable(*ar.tile(x, y)))
                if spot is None or dist(s.x, s.y, *spot) < 2 * TILE:
                    mem.drop(key)
                    continue
                return spot
            return ar.w / 2 + self.rng.uniform(-160, 160), self.rng.uniform(TILE * 3, ar.h - TILE * 3)
        # runner: the enemy banner (or the neutral one when it is nearer and free), or escort its carrier
        if len(self.flags) > 2:
            nb = self.flags[NEUTRAL_TEAM]
            if nb["state"] in ("home", "dropped") and (enemy["state"] not in ("home", "dropped") or
                                                         dist(s.x, s.y, nb["x"], nb["y"]) <
                                                         dist(s.x, s.y, enemy["x"], enemy["y"])):
                return nb["x"], nb["y"]
        if enemy["state"] in ("home", "dropped", "carried"):
            return enemy["x"], enemy["y"]
        return ar.w / 2, ar.h / 2

    def _goal_tile(self, goal):
        ar = self.arena
        return ar.open_near(*ar.tile(clamp(goal[0], 1, ar.w - 1), clamp(goal[1], 1, ar.h - 1)))

    def _bot_steer(self, s, goal):
        """Thrust toward the next tile down a fixed goal's field (O(1) a tick), T3b: a goal
        on a fixed tile (stands, obelisks) uses its own field; a moving target (a foe, a dropped banner, a random
        spot) is steered at straight when it is within STRAIGHT in open sight, else via the field of the fixed goal
        nearest it. A field still being built: head straight for the target meanwhile."""
        ar = self.arena
        if goal is None:
            return 0.0, 0.0
        gt = self._goal_tile(goal)
        if gt is None:
            return 0.0, 0.0
        carrier = s.carry is not None  # T3: carriers path on their own fields (no portals, no up-currents)
        if gt not in ar._goal_set:
            if dist(s.x, s.y, *goal) <= STRAIGHT and ar.clear_line(s.x, s.y, *goal):
                gt = None
            else:
                memo = s.ai.get("wp")
                if memo is None or memo[0] != gt:
                    memo = s.ai["wp"] = (gt, ar.nearest_goal(*goal))
                gt = memo[1]
        f = ar.ready(gt, carrier) if gt is not None else None
        cx, cy = ar.tile(s.x, s.y)
        tx, ty = goal
        if f is not None and (cx, cy) != gt and 0 <= cx < ar.cols and 0 <= cy < ar.rows:
            best, nxt = f[cy * ar.cols + cx], None
            for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                nx, ny = cx + ddx, cy + ddy
                if not ar.passable(nx, ny) or (ddx and ddy and (not ar.passable(cx + ddx, cy) or
                                                                not ar.passable(cx, cy + ddy))):
                    continue
                if carrier and (ar.against(cy * ar.cols + cx, ddx, ddy) or ar.against(ny * ar.cols + nx, ddx, ddy)):
                    continue
                v = f[ny * ar.cols + nx]
                if v < best:
                    best, nxt = v, (nx, ny)
            if nxt is not None:
                tx, ty = (nxt[0] + 0.5) * TILE, (nxt[1] + 0.5) * TILE
        dx, dy = tx - s.x, ty - s.y
        d = math.hypot(dx, dy)
        # no momentum (V1): the same rule as a player, full speed toward the next tile, stop on the goal itself
        if d < 2 or dist(s.x, s.y, *goal) < 4:
            return 0.0, 0.0
        ux, uy = dx / d, dy / d
        c = ar.current_at(s.x, s.y)
        if c is not None:  # on a conveyor: the input that makes speed x input + carry point along the way
            sp = self.speed_of(s)
            cx_, cy_ = CARRY * c[0], CARRY * c[1]
            dc = ux * cx_ + uy * cy_
            disc = dc * dc - CARRY * CARRY + sp * sp
            k = dc + math.sqrt(disc) if disc >= 0 else sp
            vx, vy = k * ux - cx_, k * uy - cy_
            m = math.hypot(vx, vy)
            if m > 1e-9:
                return vx / m, vy / m
        return ux, uy


def phys_json() -> str:
    """SKIMMER_PHYS as the JSON fixture the frontend reads (arcade-frontend/src/games/skimmerPhys.fixture.json)."""
    return json.dumps(SKIMMER_PHYS, indent=2, sort_keys=True) + "\n"
