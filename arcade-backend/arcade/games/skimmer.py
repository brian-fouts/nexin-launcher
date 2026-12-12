"""Skimmer Skirmish: teams of rune-driven hover-skiffs play capture the flag in a top-down arena of stone ramparts and
chasms (docs/arcade/skimmer-skirmish.md). An original game in the genre of ARC (Attack Retrieve Capture, 1995): our own
name, ships, maps, art and sounds. Shown text is themed (arcane bolt, banner, rune trap); code ids stay generic.

Step 3 (playable core): inertia skiffs (SKIMMER_PHYS), ramparts and chasms, the arcane bolt on a mana meter,
HP / respawn / spawn shield, 2-team CTF with the Flintlock banner rules, end rules (time limit, mercy 3, sudden death),
bots by skill from the step-1 hit model, the death cause, and the end board.
No fog of war (owner 2026-12-12: "no fog of war in this game"): everyone sees the whole arena. Bots still perceive
fairly (owner rule): only what a player in their seat sees on screen (BOT_SCREEN around them), computed once per view
tick and shared by all bots (T2); the DDA raycast decides line of fire (and the seeker in step 7), not visibility. Specials, map pieces and Switches follow in steps 7-12.

Numbers: the plan's "Rules" section (1 tile = 32 px, 30 Hz). Every number there comes from a formula; the tests check
the code against those formulas (no simulation)."""
import json
import math
import os

from .base import BaseGame, Sightings, circle_rect_push, clamp, dist, num, seg_circle_hit
from .skimmer_maps import ARENA_NAMES, ARENAS, CHASM, TILE, WALL

# ------------------------------------------------------------------------------------------------ physics (T7)
# One place for every movement constant; exported to skimmer_phys.json, which the frontend's prediction (step 6) reads.
SKIMMER_PHYS = {
    "tile": TILE,
    "tick": 30,
    "thrust": 480.0,  # a, px/s^2 (WASD, normalised)
    "drag": 2.0,  # k, 1/s: v += (a * thrust + current - k * v) * dt, integrated exactly over each tick
    "max_speed": 450.0,  # px/s clamp: 15 px a tick < half a tile, so nothing tunnels (T5)
    "radius": 12.0,  # skiff collision circle
    "carrier_thrust": 0.75,  # a banner carrier's thrust factor (top speed 180)
    "current": 400.0,  # ley current push, px/s^2 (step 9)
}
TICK = SKIMMER_PHYS["tick"]
DT = 1.0 / TICK
THRUST, DRAG = SKIMMER_PHYS["thrust"], SKIMMER_PHYS["drag"]
MAX_SPEED, R = SKIMMER_PHYS["max_speed"], SKIMMER_PHYS["radius"]
CARRIER = SKIMMER_PHYS["carrier_thrust"]
V_MAX = THRUST / DRAG  # 240 px/s
PHYS_JSON = os.path.join(os.path.dirname(__file__), "skimmer_phys.json")

# ------------------------------------------------------------------------------------------------ rules (step 1)
HP = 100
RESPAWN = 5.0
SHIELD = 3.0  # invulnerable, may fire; ends early once you leave your base zone
BASE_ZONE = 6 * TILE  # from your banner stand: spawns, the shield, the Loadout (step 7)
# what a player's screen shows around their skiff at game zoom (skimmerLogic VIEW_TILES_H = 24 tiles tall, 16:9):
# bots perceive only this (owner rule: bots see what a player in their seat would, and there is no fog to narrow it)
BOT_SCREEN = (21 * TILE, 12 * TILE)  # half width, half height
FALL_TIME = 0.6
BOLT = {"dmg": 12, "cd": 0.2, "speed": 600.0, "range": 11 * TILE, "r": 3.0, "mana": 10}
BOLT_LIFE = BOLT["range"] / BOLT["speed"]  # 0.59 s
MANA_MAX, MANA_REGEN = 100.0, 25.0
FLAG_TOUCH = R + 12  # a skiff touches a banner this close (centre to banner)
CAPTURE_R = 1.5 * TILE  # the carrier touches its own stand (own banner need not be home)
PICKUP_DELAY = 2.0  # a dropped banner can be picked up again after this (its own team returns it at once)
FLAG_RETURN = 20.0  # an untouched dropped banner goes home after this
MERCY = 3
SUDDEN_MAX = 300.0  # sudden death this long is a draw
MAX_PROJECTILES = 200  # per room (T4): the oldest bolt is dropped
INPUT_STALE = 0.35  # s without input from a human: thrust and fire stop (the client sends every 50 ms)
TEAM_NAMES = ("Ember", "Verdigris")

# what killed you (the death screen: killer + cause + its counter line) and the end board's per-weapon kill columns
CAUSES = {
    "bolt": {"name": "arcane bolt", "counter": "Keep drifting across their line: a sliding skiff is hard to hit, "
                                               "and every bolt costs mana."},
    "chasm": {"name": "chasm", "counter": "Brake early near a chasm: a skiff coasts almost 4 tiles."},
}
WEAPONS = ["bolt"]  # step 7 adds ricochet, seeker, grenade, mine

# ------------------------------------------------------------------------------------------------ bots
# Bot skill (step 1): aim error = Gaussian s.d. of the angle per shot, lead = fraction of the true lead applied from
# the target's last-seen velocity, reaction = from first sight to the first shot.
BOT_SKILL = {
    "easy": {"err": 8.0, "lead": 0.6, "react": 0.6},
    "normal": {"err": 4.8, "lead": 0.8, "react": 0.35},
    "hard": {"err": 3.0, "lead": 0.95, "react": 0.2},
}
SKILLS = list(BOT_SKILL)
BOT_ROLES = ["runner", "hunter", "defender"]
BOT_THINK = 8  # ticks between a bot's decisions (0.27 s), staggered by bot index (T3)
BOT_MEMORY = 6.0
BOT_NAMES = ["Ann", "Bram", "Cora", "Dain", "Edda", "Finn", "Greta", "Hugo", "Ilse", "Joss", "Kira", "Lars"]
REF_V_PERP = 120.0  # the hit model's reference target: drifting across at half top speed
HIT_R = R + BOLT["r"]  # 15 px

SCHEMA_DEFAULTS = {"arena": ARENA_NAMES[0], "time_limit": 10, "bot_skill": "normal"}


def hit_chance(skill: str, d: float, v_perp: float = REF_V_PERP, shot_speed: float = BOLT["speed"],
               radius: float = HIT_R) -> float:
    """Closed-form bolt hit chance (Rules, "Hit chance model"): lateral miss ~ Normal(bias, sigma) with
    sigma = d tan(aim error), bias = (1 - lead) v_perp d / shot_speed, P = 1/2 [erf((R-b)/(s sqrt2)) + erf((R+b)/(s sqrt2))]."""
    s = BOT_SKILL[skill]
    sigma = d * math.tan(math.radians(s["err"]))
    bias = (1 - s["lead"]) * v_perp * d / shot_speed
    if sigma <= 0:
        return 1.0 if bias < radius else 0.0
    k = sigma * math.sqrt(2)
    return 0.5 * (math.erf((radius - bias) / k) + math.erf((radius + bias) / k))


def stop_distances():
    """Coast and brake distances from top speed by the formulas (Rules table): coast v/k; brake
    v/k - (a/k^2) ln(1 + k v / a)."""
    v, k, a = V_MAX, DRAG, THRUST
    return {"coast": v / k, "brake": v / k - (a / k ** 2) * math.log(1 + k * v / a), "brake_t": math.log(2) / k}


def settings_ok(settings: dict) -> dict:
    """S3: every setting checked against the catalog schema; a bad value falls back to its default."""
    s = dict(SCHEMA_DEFAULTS)
    src = settings or {}
    a = src.get("arena")
    if a in ARENAS or a == "random":
        s["arena"] = a
    try:
        tl = src.get("time_limit")
        if not isinstance(tl, bool) and float(tl) == int(float(tl)) and 5 <= int(float(tl)) <= 25:
            s["time_limit"] = int(float(tl))
    except (TypeError, ValueError, OverflowError):
        pass
    if src.get("bot_skill") in BOT_SKILL:
        s["bot_skill"] = src["bot_skill"]
    return s


# ------------------------------------------------------------------------------------------------ the arena
class Arena:
    """The tiles (static per match): walls, chasms, stands, spawns; the DDA raycast (T2, T5) and the bot fields (T3)."""

    def __init__(self, name):
        grid = ARENAS[name]["grid"]
        self.name = name
        self.grid = grid
        self.rows, self.cols = len(grid), len(grid[0])
        self.w, self.h = self.cols * TILE, self.rows * TILE
        self.solid = bytearray(self.rows * self.cols)
        self.hole = bytearray(self.rows * self.cols)
        stands, spawns = {}, {0: [], 1: []}
        for cy, row in enumerate(grid):
            for cx, ch in enumerate(row):
                i = cy * self.cols + cx
                if ch == WALL:
                    self.solid[i] = 1
                elif ch == CHASM:
                    self.hole[i] = 1
                c = ((cx + 0.5) * TILE, (cy + 0.5) * TILE)
                if ch in "12":
                    stands[int(ch) - 1] = c
                elif ch in "st":
                    spawns["st".index(ch)].append(c)
        self.stand = [stands[0], stands[1]]
        self.spawns = [spawns[0], spawns[1]]
        # tiles next to a chasm (8-neighbourhood) cost more in the bot fields: drift near an edge is a fall
        self.edge = bytearray(self.rows * self.cols)
        for cy in range(self.rows):
            for cx in range(self.cols):
                if self.hole[cy * self.cols + cx]:
                    for ny in range(cy - 1, cy + 2):
                        for nx in range(cx - 1, cx + 2):
                            if 0 <= nx < self.cols and 0 <= ny < self.rows:
                                self.edge[ny * self.cols + nx] = 1
        self._fields: dict = {}

    def tile(self, x, y):
        return int(x // TILE), int(y // TILE)

    def wall(self, cx, cy) -> bool:
        return not (0 <= cx < self.cols and 0 <= cy < self.rows) or self.solid[cy * self.cols + cx] == 1

    def chasm_at(self, x, y) -> bool:
        cx, cy = int(x // TILE), int(y // TILE)
        return 0 <= cx < self.cols and 0 <= cy < self.rows and self.hole[cy * self.cols + cx] == 1

    def passable(self, cx, cy) -> bool:
        return 0 <= cx < self.cols and 0 <= cy < self.rows and not self.solid[cy * self.cols + cx] \
            and not self.hole[cy * self.cols + cx]

    def ray(self, x1, y1, x2, y2):
        """Amanatides-Woo DDA over the wall grid: the fraction (0..1) along the segment where it first enters a
        rampart (or leaves the arena), or None when the way is clear. The start tile never blocks (a skiff pressed
        against a wall); chasms never block."""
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

    def los(self, x1, y1, x2, y2) -> bool:
        return self.ray(x1, y1, x2, y2) is None

    def field(self, goal):
        """Bot path cost (in tiles, 8-way, no corner cutting) from every tile to the goal tile, cached per goal (T3).
        Ramparts and chasms are closed; tiles at a chasm's edge cost 3 (drift there is a fall)."""
        f = self._fields.get(goal)
        if f is not None:
            return f
        import heapq
        cols, rows = self.cols, self.rows
        far = 1e9
        f = [far] * (rows * cols)
        gx, gy = goal
        self._fields[goal] = f
        if not self.passable(gx, gy):
            return f
        f[gy * cols + gx] = 0.0
        heap = [(0.0, gx, gy)]
        steps = ((1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
                 (1, 1, 1.41421), (1, -1, 1.41421), (-1, 1, 1.41421), (-1, -1, 1.41421))
        solid, hole, edge = self.solid, self.hole, self.edge
        while heap:
            d, cx, cy = heapq.heappop(heap)
            if d > f[cy * cols + cx]:
                continue
            for ddx, ddy, w in steps:
                nx, ny = cx + ddx, cy + ddy
                if not (0 <= nx < cols and 0 <= ny < rows):
                    continue
                i = ny * cols + nx
                if solid[i] or hole[i]:
                    continue
                if ddx and ddy and (not self.passable(cx + ddx, cy) or not self.passable(cx, cy + ddy)):
                    continue  # no corner cutting past a wall or a chasm
                nd = d + w * (3.0 if edge[i] else 1.0)
                if nd < f[i]:
                    f[i] = nd
                    heapq.heappush(heap, (nd, nx, ny))
        return f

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
        self.fall = 0.0  # > 0: falling into a chasm, seconds left
        self.mana = MANA_MAX
        self.cd = 0.0
        self.carry = None  # the team whose banner I carry
        self.cause = None  # the last death: {"by": name | None, "bt": team, "w": weapon id}
        self.hinted: set = set()  # carrier hints shown this match
        self.kills = self.deaths = self.caps = self.returns = 0
        self.shots = self.hits = 0
        self.kills_by = {w: 0 for w in WEAPONS}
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
        self.skill = self.settings["bot_skill"]
        self.time_left = self.settings["time_limit"] * 60.0
        self.sudden = False
        self.sudden_t = 0.0
        self.tick = 0
        self.skiffs: dict = {}
        self.bolts: list = []
        self.pid_seq = 0
        self.score = [0, 0]
        self.flags = [self._flag_at_home(t) for t in (0, 1)]
        self.events: list = []  # (id, tick, event): positional and personal events, filtered per viewer in view()
        self.ev_id = 0
        self._sight_at = -1
        self._sight_tab: dict = {}
        self._fields_built = -1  # T3: the tick a new bot field was last built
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
            n = sum(1 for b in self.bots if self.skiffs[b].team == s.team)
            s.ai = {"role": BOT_ROLES[(n - 1) % len(BOT_ROLES)], "i": len(self.bots), "goal": None,
                    "mem": Sightings(BOT_MEMORY), "first": {}, "target": None}
        return pid

    def begin(self):
        # T3: the fields every bot needs (both banner stands) are built at map load
        for p in self.arena.stand:
            self.arena.field(self.arena.tile(*p))

    def _spawn(self, s):
        spots = self.arena.spawns[s.team]
        x, y = spots[self.rng.randrange(len(spots))]
        s.x, s.y = x + self.rng.uniform(-6, 6), y + self.rng.uniform(-6, 6)
        s.vx = s.vy = 0.0
        s.hd = 0.0 if s.team == 0 else math.pi
        s.a = s.hd
        s.hp, s.alive, s.shield, s.fall = HP, True, SHIELD, 0.0
        s.mana, s.cd = MANA_MAX, 0.0
        s.carry = None

    def in_base(self, s) -> bool:
        return s.alive and dist(s.x, s.y, *self.arena.stand[s.team]) <= BASE_ZONE

    def can_shop(self, s) -> bool:
        """The Loadout (step 7) opens at your base or while dead, and never after the end (S1)."""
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
        for pid in self.bots:
            self._bot(self.skiffs[pid])
        for s in self.skiffs.values():
            if s.ai is None and self.t - s.seen > INPUT_STALE:
                s.mx = s.my = 0.0
                s.fire = False
            self._tick_skiff(s, dt)
        self._fly(dt)
        self._flags(dt)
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
        s.mana = min(MANA_MAX, s.mana + MANA_REGEN * dt)
        if not s.alive:
            s.respawn -= dt
            if s.respawn <= 0:
                self._spawn(s)
                self._event("spawn", x=s.x, y=s.y, tm=s.team, pid=s.pid)
            return
        if s.fall > 0:
            s.fall -= dt
            if s.fall <= 0:
                s.fall = 0.0
                self._kill(s, None, "chasm")
            return
        s.shield = max(0.0, s.shield - dt)
        if s.shield > 0 and dist(s.x, s.y, *self.arena.stand[s.team]) > BASE_ZONE:
            s.shield = 0.0  # left the base zone: the shield can't be carried into an attack
        self.move(s, dt)
        if self.arena.chasm_at(s.x, s.y):
            self._start_fall(s)
            return
        if s.mx or s.my:
            want = math.atan2(s.my, s.mx)
            turn = (want - s.hd + math.pi) % (2 * math.pi) - math.pi
            s.hd += clamp(turn, -10 * dt, 10 * dt)
        s.a = math.atan2(s.ay - s.y, s.ax - s.x)
        if s.fire and s.cd <= 0 and s.mana >= BOLT["mana"]:
            self._fire(s)

    def thrust_of(self, s) -> float:
        return THRUST * (CARRIER if s.carry is not None else 1.0)

    def move(self, s, dt):
        """One tick of skiff motion: v' = a u + c - k v, integrated exactly for the tick (constant input), speed
        clamped at MAX_SPEED, then the wall slide (the velocity component into a rampart is set to 0)."""
        a = self.thrust_of(s)
        ax, ay = a * s.mx, a * s.my
        e = math.exp(-DRAG * dt)
        ix, iy = ax / DRAG, ay / DRAG  # terminal velocity for this input
        nvx, nvy = ix + (s.vx - ix) * e, iy + (s.vy - iy) * e
        dx = ix * dt + (s.vx - ix) * (1 - e) / DRAG
        dy = iy * dt + (s.vy - iy) * (1 - e) / DRAG
        sp = math.hypot(nvx, nvy)
        if sp > MAX_SPEED:
            nvx, nvy = nvx / sp * MAX_SPEED, nvy / sp * MAX_SPEED
        step = math.hypot(dx, dy)
        if step > MAX_SPEED * dt:
            dx, dy = dx / step * MAX_SPEED * dt, dy / step * MAX_SPEED * dt
        s.vx, s.vy = nvx, nvy
        self._slide(s, s.x + dx, s.y + dy)

    def _slide(self, s, nx, ny):
        ar = self.arena
        for _ in range(2):  # a corner can need two pushes
            hit = False
            tx0, ty0 = int((nx - R) // TILE), int((ny - R) // TILE)
            tx1, ty1 = int((nx + R) // TILE), int((ny + R) // TILE)
            for cy in range(ty0, ty1 + 1):
                for cx in range(tx0, tx1 + 1):
                    if not ar.wall(cx, cy):
                        continue
                    px, py, touched = circle_rect_push(nx, ny, R, (cx * TILE, cy * TILE, TILE, TILE))
                    if not touched:
                        continue
                    hit = True
                    ox, oy = px - nx, py - ny
                    d = math.hypot(ox, oy)
                    if d > 1e-9:
                        nxn, nyn = ox / d, oy / d
                        vn = s.vx * nxn + s.vy * nyn
                        if vn < 0:  # moving into the wall: that component goes
                            s.vx -= vn * nxn
                            s.vy -= vn * nyn
                    nx, ny = px, py
            if not hit:
                break
        s.x, s.y = nx, ny

    def _start_fall(self, s):
        s.fall = FALL_TIME
        s.vx = s.vy = 0.0
        s.fire = False
        if s.carry is not None:  # nobody can reach a banner over a chasm: it goes home
            f = self.flags[s.carry]
            s.carry = None
            self._home(f)
            self._event("flag", e="returned", tm=f["team"], who=None)
        self._event("fall", x=s.x, y=s.y, pid=s.pid, tm=s.team)

    # ------------------------------------------------------------ the arcane bolt
    def _fire(self, s):
        s.cd = BOLT["cd"]
        s.mana -= BOLT["mana"]
        a = s.a
        if s.ai is not None:  # a bot's aim error, one Gaussian draw per shot (Rules: bot skill)
            a += self.rng.gauss(0.0, math.radians(BOT_SKILL[self.skill]["err"]))
        ox, oy = s.x + math.cos(a) * (R + 2), s.y + math.sin(a) * (R + 2)
        if len(self.bolts) >= MAX_PROJECTILES:
            self.bolts.pop(0)  # T4: the oldest bolt goes
        self.pid_seq += 1
        self.bolts.append({"id": self.pid_seq, "o": s.pid, "tm": s.team, "x": ox, "y": oy,
                           "vx": math.cos(a) * BOLT["speed"], "vy": math.sin(a) * BOLT["speed"], "life": BOLT_LIFE})
        s.shots += 1
        self._event("shot", x=ox, y=oy, tm=s.team, pid=s.pid)

    def _fly(self, dt):
        ar = self.arena
        live = []
        for b in self.bolts:
            x1, y1 = b["x"], b["y"]
            x2, y2 = x1 + b["vx"] * dt, y1 + b["vy"] * dt
            best = ar.ray(x1, y1, x2, y2)  # T5: the DDA over this tick's segment
            best = 2.0 if best is None else best
            who = None
            lx, hx = (x1, x2) if x1 < x2 else (x2, x1)
            ly, hy = (y1, y2) if y1 < y2 else (y2, y1)
            for s in self.skiffs.values():  # N x M with a box reject (T4; the T1 test passes at the cap)
                if s.team == b["tm"] or not s.alive or s.fall > 0:
                    continue
                if s.x < lx - HIT_R or s.x > hx + HIT_R or s.y < ly - HIT_R or s.y > hy + HIT_R:
                    continue
                t = seg_circle_hit(x1, y1, x2, y2, s.x, s.y, HIT_R)
                if t is not None and t < best:
                    best, who = t, s
            if best <= 1.0:
                px, py = x1 + (x2 - x1) * best, y1 + (y2 - y1) * best
                if who is None:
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

    def damage(self, v, amount, by, weapon):
        if not v.alive or v.fall > 0 or v.shield > 0 or amount <= 0:
            return
        v.hp -= amount
        if v.hp <= 0:
            self._kill(v, by, weapon)

    def _kill(self, v, by, weapon):
        v.alive, v.hp, v.respawn, v.fall = False, 0, RESPAWN, 0.0
        v.vx = v.vy = 0.0
        v.fire = False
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

    # ------------------------------------------------------------ banners (Flintlock rules)
    def _flag_at_home(self, t):
        x, y = self.arena.stand[t]
        return {"team": t, "state": "home", "x": x, "y": y, "pid": None, "timer": 0.0, "wait": 0.0}

    def _home(self, f):
        x, y = self.arena.stand[f["team"]]
        f.update(state="home", x=x, y=y, pid=None, timer=0.0, wait=0.0)

    def _flags(self, dt):
        for f in self.flags:
            if f["state"] == "dropped":
                f["wait"] = max(0.0, f["wait"] - dt)
                f["timer"] -= dt
                if f["timer"] <= 0:
                    self._home(f)
                    self._event("flag", e="returned", tm=f["team"], who=None)
            elif f["state"] == "carried":
                c = self.skiffs.get(f["pid"])
                if c is None or not c.alive or c.carry != f["team"]:
                    self._home(f)
                else:
                    f["x"], f["y"] = c.x, c.y
        for s in self.skiffs.values():
            if not s.alive or s.fall > 0:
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
        self._home(f)
        self._event("flag", e="captured", tm=f["team"], who=s.name, by=s.team)
        t = s.team
        if self.sudden or self.score[t] - self.score[1 - t] >= MERCY:
            self._win(t)

    def carrier_hint(self, s, kind: str) -> bool:
        """A one-line hint, at most once per match per player, when a carrier rule blocks you ("portal": carriers
        can't use portal stones, "current": a carrier can't climb a ley current). The pieces arrive in step 9."""
        if kind in s.hinted or s.ai is not None:
            return False
        s.hinted.add(kind)
        self._event("hint", to=s.pid, h=kind)
        return True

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
            if not s.alive:
                continue
            p = {"id": s.pid, "tm": s.team, "x": round(s.x), "y": round(s.y), "vx": round(s.vx), "vy": round(s.vy),
                 "hd": round(s.hd, 2), "a": round(s.a, 2), "hp": s.hp}
            if s.shield > 0:
                p["sh"] = 1
            if s.carry is not None:
                p["fl"] = s.carry
            if s.fall > 0:
                p["fa"] = round(1 - s.fall / FALL_TIME, 2)
            skiffs.append(p)
        bolts = [[b["id"], round(b["x"]), round(b["y"]), round(b["vx"]), round(b["vy"]), b["tm"]]
                 for b in self.bolts]
        out = {
            "t": math.ceil(self.time_left), "sd": self.sudden, "score": self.score, "mercy": MERCY,
            "s": skiffs, "b": bolts,
            "fl": [{"tm": f["team"], "st": f["state"], "x": round(f["x"]), "y": round(f["y"]),
                    "w": round(f["wait"], 1)} for f in self.flags],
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
                 "shop": self.can_shop(me), "sh": round(me.shield, 1)}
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
                "mana_max": MANA_MAX, "bolt_mana": BOLT["mana"], "hp": HP, "respawn": RESPAWN, "fall": FALL_TIME,
                "causes": CAUSES, "skill": self.skill}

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
        if not s.alive or s.fall > 0:
            s.fire = False
            s.mx = s.my = 0.0
            ai["first"].clear()
            return
        tab = self._sight_tab if self._sight_at >= 0 else self._sight()
        seen_now = tab.get(s.pid, set())
        mem = ai["mem"]
        foes = []
        for pid in seen_now:
            e = self.skiffs.get(pid)
            if e is None or not e.alive or e.fall > 0:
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
        s.fire = False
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
        # runner: the enemy banner, or escort the teammate carrying it
        if enemy["state"] in ("home", "dropped", "carried"):
            return enemy["x"], enemy["y"]
        return ar.w / 2, ar.h / 2

    def _goal_tile(self, goal):
        ar = self.arena
        gx, gy = ar.tile(clamp(goal[0], 1, ar.w - 1), clamp(goal[1], 1, ar.h - 1))
        if ar.passable(gx, gy):
            return gx, gy
        best, bd = None, 1e9
        for ny in range(gy - 3, gy + 4):
            for nx in range(gx - 3, gx + 4):
                if ar.passable(nx, ny) and (nx - gx) ** 2 + (ny - gy) ** 2 < bd:
                    best, bd = (nx, ny), (nx - gx) ** 2 + (ny - gy) ** 2
        return best

    def _bot_steer(self, s, goal):
        """Thrust toward the next tile down the goal's field (O(1) a tick), braking for chasms ahead. T3: at most one
        new field is built a tick; a bot whose goal has no field yet heads straight for it until one is built."""
        ar = self.arena
        if goal is None:
            return 0.0, 0.0
        gt = self._goal_tile(goal)
        if gt is None:
            return 0.0, 0.0
        if gt in ar._fields:
            f = ar._fields[gt]
        elif self._fields_built != self.tick:
            self._fields_built = self.tick
            f = ar.field(gt)
        else:
            f = None
        cx, cy = ar.tile(s.x, s.y)
        tx, ty = goal
        if f is not None and (cx, cy) != gt and 0 <= cx < ar.cols and 0 <= cy < ar.rows:
            best, nxt = f[cy * ar.cols + cx], None
            for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                nx, ny = cx + ddx, cy + ddy
                if not ar.passable(nx, ny) or (ddx and ddy and (not ar.passable(cx + ddx, cy) or
                                                                not ar.passable(cx, cy + ddy))):
                    continue
                v = f[ny * ar.cols + nx]
                if v < best:
                    best, nxt = v, (nx, ny)
            if nxt is not None:
                tx, ty = (nxt[0] + 0.5) * TILE, (nxt[1] + 0.5) * TILE
        dx, dy = tx - s.x, ty - s.y
        d = math.hypot(dx, dy)
        vmax = self.thrust_of(s) / DRAG
        # slow down near the goal itself; between waypoints keep the speed up
        near = dist(s.x, s.y, *goal)
        want = min(vmax, math.sqrt(2 * self.thrust_of(s) * max(0.0, near - 8))) if near < 3 * TILE else vmax
        if d < 1:
            dvx, dvy = -s.vx, -s.vy
        else:
            dvx, dvy = dx / d * want - s.vx, dy / d * want - s.vy
        # hold the wanted velocity against drag, and correct toward it
        ux, uy = dvx * 4 + (dx / d * want if d >= 1 else 0) * DRAG, dvy * 4 + (dy / d * want if d >= 1 else 0) * DRAG
        # a chasm along the drift of the next 0.4 s: brake against the velocity
        sp = math.hypot(s.vx, s.vy)
        if sp > 30:
            for k in (0.1, 0.2, 0.3, 0.4):
                if ar.chasm_at(s.x + s.vx * k, s.y + s.vy * k):
                    return -s.vx / sp, -s.vy / sp
        m = math.hypot(ux, uy)
        if m < 25:
            return 0.0, 0.0
        return ux / m, uy / m


def phys_json() -> str:
    """SKIMMER_PHYS as the JSON fixture the frontend reads (arcade-frontend/src/games/skimmerPhys.fixture.json)."""
    return json.dumps(SKIMMER_PHYS, indent=2, sort_keys=True) + "\n"
