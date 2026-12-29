"""Flintlock Flags: two teams of Gunners play timed capture-the-flag on arenas with real heights
(docs/arcade/flintlock-flags.md). The genre comes from the Warcraft III map Elimination Tournament (research in
~/Documents/elimination-tournament-research); names, guns, arenas and art are our own (black-powder fantasy).

What makes it play like that genre:
- Shots are 3D balls under gravity. They hit the first thing in their path: ground, walls, mantlets, allies (who block
  but take no damage) and enemies. A Gunner in their spawn grace is passed through. Shooting up at a cliff without a clear line hits the cliff.
- Heights: tiles have levels 0-2 joined by ramps. You see your level and below, not up a cliff (except close to it);
  walls and cliffs block sight. The server sends only what you can see (anti-cheat).
- The bounty economy: every kill pays (victim's streak + 1) x 5 coins, so a hot streak makes you a target.
- Guns are free (swap at your base armory, ready to fire at once); gadgets cost coins."""
import math
from collections import deque

from .base import BaseGame, Sightings, circle_rect_push, clamp, dist, num, r1, seg_circle_hit
from .flintlock_maps import ARENA_NAMES, ARENAS, TILE

# ------------------------------------------------------------------------------------------------ numbers (v1 guesses)
LH = 64  # height of one level, in units
WALL_H = 4 * LH
R = 18  # body radius
BODY_H = 72  # a body is hit between its feet and this
GUN_Z = 46  # shots leave the gun at this height above your feet
SPEED = 250
KNOCK_MAX = 1500  # knockback speed cap (units/s; decays 6/s: at most ~250 units of shove)
KNOCK_FAR = 0.3  # a pellet at the end of its range pushes this much of a point-blank one
INPUT_STALE = 0.35  # s without an input from a human: they stop (the client sends one every 50 ms)
# the jump (owner 2026-12-11: "they jump, usually off a ledge to another platform"): a ballistic arc, JUMP_DIST on the
# flat in JUMP_TIME with apex JUMP_H (< LH: never a full level up); it comes down only where z meets the ground, so a
# drop carries it further (jump_arc). Cooldown counts from landing (owner 3e65ed4f: about 0.25 s; never answer a balance
# worry here with a longer one).
JUMP_DIST, JUMP_TIME, JUMP_H, JUMP_CD = 230, 0.55, 48, 0.25
# a press in the air or during the cooldown is kept this long and jumps as soon as it may: up to 0.3 s before landing
JUMP_KEEP = JUMP_CD + 0.3
# a body is hit from this far below its feet: standing, and in the air (so constant hopping can't dodge: dodge_share)
FEET_SLACK, AIR_SLACK = 4, 12
VIEW = 760  # how far you see
SEE_UP = 150  # you see someone above you (up a cliff) only this close
HP = 100
RESPAWN, SHIELD = 6.0, 5.0  # SHIELD: the spawn grace (no damage, tar or knockback; see _break_shield)
START_COINS, INCOME_EVERY, PAY = 50, 2.5, 5  # kill pays (victim streak + 1) x PAY
# owner 2026-12-14: a swapped gun (and the one picked at match start) fires at once, so players can try each gun.
SWAP_LOCK = 0.0
FLAG_TOUCH, CAPTURE_R = 34, 80
# a captured flag is back on its stand at once and counts as home, but can't be stolen for NEW_FLAG s
FLAG_RETURN, NEW_FLAG = 10.0, 10.0
BASE_R = 320  # armory and gadget shop: within this of your flag base
GRACE_R = 2 * BASE_R  # the spawn grace ends past this from your own flag base (the spawn zone)
SPAWN_JITTER = 14  # _spawn lands within ±SPAWN_JITTER on x and y of a spawn spot
SHOP_MARGIN = 24  # shop_r slack past the farthest jittered spawn (OW3)
SUDDEN_MAX = 300.0  # sudden death that long ends in a draw
G_BALL = 250  # gravity on gun balls (they drop a little)
G_LOB = 1400  # gravity on shells and thrown gadgets
MAX_SHOTS = 400
TEAM_NAMES = ["Red", "Green"]

# fire kinds: single (one ball), spread (pellets), burst (held: a ball every `every` s), lob (a shell that bursts)
# Numbers: docs/arcade/flintlock-flags.md "Gun cooldown brief" (every reload <= 2 s; one best-TTK band per gun,
# `best` = that band: (from, to) in units, None = open, or a word for the mortar). The desc is built from these.
# Bands and volley spread: "Owner feedback 3e65ed4f" (the musket's band starts where a player can still see: 450).
# `role`: the short label on the gun tile and the Armory card.
GUNS = {
    "musket": {"name": "Long musket", "kind": "single", "dmg": 50, "speed": 2600, "range": 3400, "reload": 2.0,
               "best": (450, None), "role": "Sniper: far", "about": "One heavy ball, {dmg} damage, across the whole map."},
    "blunderbuss": {"name": "Blunderbuss", "kind": "spread", "dmg": 12, "pellets": 8, "spread": 7, "speed": 1500,
                    "range": 390, "reload": 1.2, "knock": 110, "best": (None, 250),
                    "role": "Shotgun: close",
                    "about": "{pellets} pellets x {dmg} in a {cone}-degree cone, short range, knocks back."},
    "volley": {"name": "Volley gun", "kind": "burst", "dmg": 11, "every": 0.2, "balls": 15, "speed": 1900,
               "range": 1000, "reload": 2.0, "reload0": 0.2, "spread": 2.5, "slow": 0.5, "best": (250, 450),
               "role": "Rapid fire: mid",
               "about": "Hold to fire: {dmg} damage every {every} s (up to {balls} balls), walking slowly."},
    "mortar": {"name": "Mortar gun", "kind": "lob", "dmg": 35, "frag": 8, "r": 90, "frag_r": 190, "range": 650,
               "reload": 2.0, "best": "over walls and groups", "role": "Lobs over walls",
               "about": "Lobs a shell to the cursor: {dmg} where it lands, {frag} around it."},
}


def _num(v):
    return f"{v:g}"


def reload_time(gun, balls):
    """Seconds to reload after a burst of `balls`: a short burst reloads faster, a full crank takes `reload`. The other
    guns always take `reload`."""
    if gun["kind"] != "burst":
        return gun["reload"]
    return min(gun["reload"], gun["reload0"] + gun["reload"] * balls / gun["balls"])


def gun_desc(gun):
    """The Armory/tooltip text, all from GUNS (FR1: the reload and best range can't drift from the numbers)."""
    lo, hi = gun["best"] if isinstance(gun["best"], tuple) else (None, None)
    best = (gun["best"] if isinstance(gun["best"], str) else f"best up to {hi}" if lo is None
            else f"best past {lo}" if hi is None else f"best {lo}-{hi}")
    about = gun["about"].format(**{k: _num(v) if isinstance(v, (int, float)) else v for k, v in gun.items()},
                                cone=_num(2 * gun.get("spread", 0)))
    reload = f"{_num(gun['reload'])} s to reload"
    if gun["kind"] == "burst":
        reload = (f"{_num(round(reload_time(gun, 1), 1))} to {_num(gun['reload'])} s to reload, "
                  "by balls fired")
    return f"{about} {reload}; {best}."


for _g in GUNS.values():
    _g["desc"] = gun_desc(_g)
GUN_IDS = list(GUNS)
START_GUN = "volley"  # hold to fire, and the best gun at most distances you can see (owner 3e65ed4f)

GADGETS = {
    "bomb": {"name": "Powder bomb", "cost": 15, "range": 620,
             "desc": "Thrown to the cursor; bursts on landing: up to 120 damage, 220 radius."},
    "tar": {"name": "Tar bomb", "cost": 10, "range": 620,
            "desc": "Thrown; enemies within 160 are stuck for 1 s and slowed for 2.5 s."},
    "keg": {"name": "Powder keg", "cost": 30,
            "desc": "At your feet; blows in 10 s or if shot: up to 200 damage, 260 radius."},
    "mantlet": {"name": "Mantlet", "cost": 10,
                "desc": "A wooden shield wall in front of you ({hp} HP, {life} s). Blocks shots and feet."},
    "tonic": {"name": "Healing tonic", "cost": 15, "desc": "Heals 50 over 7 s."},
}
GADGET_IDS = list(GADGETS)
SLOTS = 6  # gadget slots (feedback d0cc4645 FS1, da285863: 3 x 2): at most 6 different gadgets held; copies stack
BOMB = (120, 20, 220)  # damage at the centre, at the edge, radius
TAR_R, TAR_STUCK, TAR_SLOW = 160, 1.0, 2.5
KEG = (200, 40, 260)
KEG_FUSE = 10.0
BARREL = (100, 20, 180)  # barrels hurt everyone, friend and foe
BARREL_BACK = 60.0
MANTLET_HP, MANTLET_LIFE, MANTLET_H, MANTLET_MAX = 200, 60.0, 80, 2
GADGETS["mantlet"]["desc"] = GADGETS["mantlet"]["desc"].format(hp=MANTLET_HP, life=_num(MANTLET_LIFE))
TONIC = (50, 7.0)
POWERUPS = {"ward": 45.0, "fury": 30.0, "haste": 20.0}  # seconds each lasts
WARD_HP, HASTE = 50, 1.4
POWER_BACK = 45.0

BOT_ROLES = ["runner", "hunter", "defender"]
BOT_GUN = {"runner": "blunderbuss", "hunter": "volley", "defender": "musket"}
# The lobby's bot skill (owner 3e65ed4f). err: units of aim error at the target; react: s from first sight to first shot
# (never under 0.3, a good player online: owner 2026-12-29);
# lead: share of the true lead; bomb: chance per tick to throw one; hop: jumps along straight level ground while
# carrying a flag or chasing a carrier.
BOT_SKILL = {
    "easy": {"err": 60, "react": 0.7, "lead": 0.4, "bomb": 0.01, "hop": False},
    "normal": {"err": 34, "react": 0.3, "lead": 0.7, "bomb": 0.03, "hop": True},
    "hard": {"err": 22, "react": 0.3, "lead": 0.9, "bomb": 0.05, "hop": True},
}
BOT_WAIT = 10.0  # s a bot carrier waits at its stand for its own stolen flag before it goes after the thief
HOP_TILES = 4  # clear straight level tiles ahead that a bot hop needs (a flat jump covers 3.6)
# owner 2026-12-11: "I've seen bots attack me from off screen". A bot sees what a player in its seat sees: the fog
# (VIEW, walls, cliffs) AND the screen, which is smaller than VIEW. Player camera (flintlockScene.ts CAM up 820,
# back 430, fov 45, 16:9): +-680 across, 554 up the screen (-y), 355 down it (+y).
BOT_SCREEN = (680, 554, 355)
BOT_MEMORY = 6.0  # s a bot remembers an enemy it lost sight of


def jump_arc(drop=0.0):
    """The jump in closed form, the one source for the server step, the bot jump edges and the map tests (J4).
    `drop`: how many levels below the takeoff ground you come down. g = 8H/T^2, vz = 4H/T, ground speed v = D/T;
    reach(drop) = v * (vz + sqrt(vz^2 + 2 g drop)) / g (230 u flat, ~291 off one level, ~335 off two)."""
    g = 8 * JUMP_H / JUMP_TIME ** 2
    vz = 4 * JUMP_H / JUMP_TIME
    v = JUMP_DIST / JUMP_TIME
    air = (vz + math.sqrt(vz * vz + 2 * g * max(0.0, drop) * LH)) / g
    return {"g": g, "vz": vz, "v": v, "apex": vz * vz / (2 * g), "air": air, "reach": v * air}


def reach(drop=0.0):
    """How far (units) a jump carries you when you land `drop` levels below where you took off."""
    return jump_arc(drop)["reach"]


def dodge_window(above):
    """Seconds per jump with the feet more than `above` units over the takeoff ground (G3: a ball at that height
    passes under a jumper only this long)."""
    a = jump_arc()
    disc = a["vz"] ** 2 - 2 * a["g"] * above
    return 2 * math.sqrt(disc) / a["g"] if disc > 0 else 0.0


def dodge_share(z):
    """The share of the time a ball `z` units over the ground passes under someone who hops without a pause."""
    return dodge_window(z + AIR_SLACK) / (JUMP_TIME + JUMP_CD)


JUMP = jump_arc()


def tile_height(ch):
    if ch == "#":
        return None
    if ch == "a":
        return 0.5
    if ch == "b":
        return 1.5
    return float(ch)


class Arena:
    """The ground: tile heights, walking rules, sight and paths (all static per game)."""

    def __init__(self, name):
        spec = ARENAS[name]
        self.name = name
        self.grid = spec["grid"]
        self.rows, self.cols = len(self.grid), len(self.grid[0])
        self.w, self.h = self.cols * TILE, self.rows * TILE
        self.hgt = [[tile_height(c) for c in row] for row in self.grid]  # None = wall
        mx = lambda p: (self.cols - p[0], p[1])  # noqa: E731 (mirror a left-half spot to the right half)
        self.flag = [self._pt(spec["flag"]), self._pt(mx(spec["flag"]))]
        self.spawns = [[self._pt(s) for s in spec["spawns"]], [self._pt(mx(s)) for s in spec["spawns"]]]
        self.powerups = [self._pt(p) for p in spec["powerups"]]
        self.barrels = [self._pt(b) for b in spec["barrels"]] + [self._pt(mx(b)) for b in spec["barrels"]]
        # OW3: Supplies/Armory reach covers every spawn (incl. diagonal jitter), so B always opens at spawn. Once per
        # arena load; only can_shop uses it (in_base, GRACE_R and the spawn shield keep BASE_R). Both teams mirror.
        far = max(dist(sx, sy, *self.flag[t]) for t in (0, 1) for sx, sy in self.spawns[t])
        self.shop_r = max(BASE_R, far + SPAWN_JITTER * math.sqrt(2) + SHOP_MARGIN)
        self._fields: dict = {}
        # J6: the jump edges are built once per arena layout (module cache) and shared by every game and every field()
        key = tuple(self.grid)
        if key not in _JUMP_EDGES:
            _JUMP_EDGES[key] = self._jump_edges()
        self.jumps, self.jumps_in = _JUMP_EDGES[key]

    def _jump_edges(self):
        """Bot jump edges (step 2, the G2 gap rule). A jump is taken only off a ledge (the neighbour that way is a cliff
        down), from where walking stops: R back from the edge, on the tile's centre line. Its landing is where the arc
        really comes down (`_jump_landing`, the server's air rule along the line), and the edge is kept only when the
        G2 rule holds for that landing: `reach(drop) >= gap + 3R`, the gap being the lower ground before the run of
        tiles at the landing's height (take off R back, come down at least R onto it, R to spare). Returns (forward:
        tile -> [(landing, (dx, dy), tiles)], reverse: landing -> [(from, tiles)]); a jump costs the tiles it crosses."""
        fwd, rev = {}, {}
        reach_of = {}
        hgt, cols, rows = self.hgt, self.cols, self.rows
        for cy in range(rows):
            for cx in range(cols):
                lv = hgt[cy][cx]
                if lv is None:
                    continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if not (0 <= nx < cols and 0 <= ny < rows) or hgt[ny][nx] is None or hgt[ny][nx] >= lv - 0.51:
                        continue  # not a ledge this way: walk (or it's a wall / higher ground)
                    k = self._jump_landing(cx, cy, dx, dy)
                    if not k:
                        continue
                    to = hgt[cy + dy * k][cx + dx * k]
                    j = k  # the first tile of the run at the landing's height: the gap ends before it
                    while j > 1 and hgt[cy + dy * (j - 1)][cx + dx * (j - 1)] == to:
                        j -= 1
                    drop = lv - to
                    if drop < 0:
                        continue
                    if drop not in reach_of:
                        reach_of[drop] = reach(drop)
                    if reach_of[drop] >= (j - 1) * TILE + 3 * R:
                        land = (cx + dx * k, cy + dy * k)
                        fwd.setdefault((cx, cy), []).append((land, (dx, dy), k))
                        rev.setdefault(land, []).append(((cx, cy), k))
        return fwd, rev

    def _jump_landing(self, cx, cy, dx, dy):
        """How many tiles along (dx, dy) a jump off tile (cx, cy) comes down, taking off R back from its edge on the
        centre line (where walking stops), or None. The same arc and air rule as `Game._air`, in one dimension (on the
        centre line the body overlaps no side tile): a tile ahead whose ground is above max(feet, the ground under you
        + a half step), or a wall, stops the forward motion; you land where the feet meet the ground under you."""
        hgt, cols, rows = self.hgt, self.cols, self.rows

        def lv_at(k):
            x, y = cx + dx * k, cy + dy * k
            return hgt[y][x] if 0 <= x < cols and 0 <= y < rows else None

        a = JUMP
        h = (R / 2) / a["v"]
        p, z, vz = TILE - R, hgt[cy][cx] * LH, a["vz"]  # p: along the line from the takeoff tile's back edge
        moving = True
        for _ in range(1000):
            z += vz * h - 0.5 * a["g"] * h * h
            vz -= a["g"] * h
            if moving:
                lo = max(z / LH, lv_at(int(p // TILE)) + 0.51) + 1e-6 / LH
                p2 = p + a["v"] * h
                for kk in range(int((p + R) // TILE), int((p2 + R) // TILE) + 1):
                    t = lv_at(kk)
                    if t is None or t > lo:
                        p2, moving = kk * TILE - R, False
                        break
                p = max(p, p2)
            k = int(p // TILE)
            if z <= lv_at(k) * LH:
                return k or None
        return None

    @staticmethod
    def _pt(p):
        return (p[0] * TILE, p[1] * TILE)

    def tile(self, x, y):
        return int(x // TILE), int(y // TILE)

    def level(self, x, y):
        """The ground level under a point (None = wall or outside)."""
        cx, cy = self.tile(x, y)
        if not (0 <= cx < self.cols and 0 <= cy < self.rows):
            return None
        return self.hgt[cy][cx]

    def ground(self, x, y):
        lv = self.level(x, y)
        return WALL_H if lv is None else lv * LH

    def can_walk(self, from_lv, cx, cy, drop=False):
        """May someone standing at level `from_lv` step onto tile (cx, cy)? Ramps are half steps; a knockback (`drop`)
        may shove you down a cliff, nothing climbs one."""
        if not (0 <= cx < self.cols and 0 <= cy < self.rows):
            return False
        to = self.hgt[cy][cx]
        if to is None:
            return False
        if abs(to - from_lv) <= 0.51:
            return True
        return drop and to < from_lv

    def sees(self, x1, y1, lv1, x2, y2, lv2, revealed=False):
        """Sight from a body at level lv1 to one at lv2: within VIEW, not up a cliff (unless close or revealed by
        firing), and no wall or higher ground in between."""
        d = math.hypot(x2 - x1, y2 - y1)
        if d > VIEW:
            return False
        if lv2 > lv1 + 0.51 and d > SEE_UP and not revealed:
            return False
        top = max(lv1, lv2) + 0.51
        n = int(d // 24) + 1
        for i in range(1, n):
            t = i / n
            lv = self.level(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)
            if lv is None or (lv > top and not revealed):
                return False
        return True

    def wall_between(self, x1, y1, x2, y2):
        n = int(math.hypot(x2 - x1, y2 - y1) // 24) + 1
        return any(self.level(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n) is None for i in range(1, n))

    def open_near(self, cx, cy):
        """The open (non-wall) tile nearest tile (cx, cy): itself when open (owner 2026-12-12: a bot sent to a wall
        tile stood still at the wall)."""
        cx, cy = clamp(cx, 0, self.cols - 1), clamp(cy, 0, self.rows - 1)
        if self.hgt[cy][cx] is not None:
            return cx, cy
        seen, q = {(cx, cy)}, deque([(cx, cy)])
        while q:
            x, y = q.popleft()
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < self.cols and 0 <= ny < self.rows and (nx, ny) not in seen:
                    if self.hgt[ny][nx] is not None:
                        return nx, ny
                    seen.add((nx, ny))
                    q.append((nx, ny))
        return cx, cy

    def field(self, goal, jumps=False):
        """Distance (in tiles) from every tile to `goal` (a tile), by the walking rules plus, with `jumps`, the jump
        edges (a jump costs the tiles it crosses); cached per goal. Without jumps it is a BFS; with them a bucketed
        Dijkstra over the same grid plus the reverse jump adjacency (J6: no per-call edge search)."""
        key = (goal, jumps)
        if key in self._fields:
            return self._fields[key]
        far = 10 ** 6
        f = [[far] * self.cols for _ in range(self.rows)]
        gx, gy = goal
        self._fields[key] = f
        if self.hgt[gy][gx] is None:
            return f
        f[gy][gx] = 0
        hgt, cols, rows, can_walk = self.hgt, self.cols, self.rows, self.can_walk
        if not jumps:
            q = deque([goal])
            while q:
                cx, cy = q.popleft()
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    # the field runs backwards: I can come from (nx, ny) to (cx, cy) if walking that way is allowed
                    if 0 <= nx < cols and 0 <= ny < rows and f[ny][nx] == far and hgt[ny][nx] is not None \
                            and can_walk(hgt[ny][nx], cx, cy):
                        f[ny][nx] = f[cy][cx] + 1
                        q.append((nx, ny))
            return f
        # Dial's algorithm (costs are small whole tiles): one bucket per distance, no heap
        rev = self.jumps_in
        buckets = [[goal]]
        d = 0
        while d < len(buckets):
            for cx, cy in buckets[d]:
                if f[cy][cx] != d:
                    continue  # reached cheaper since it was queued
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < cols and 0 <= ny < rows and d + 1 < f[ny][nx] and hgt[ny][nx] is not None \
                            and can_walk(hgt[ny][nx], cx, cy):
                        f[ny][nx] = d + 1
                        if len(buckets) <= d + 1:
                            buckets.append([])
                        buckets[d + 1].append((nx, ny))
                if (cx, cy) in rev:
                    for (nx, ny), k in rev[(cx, cy)]:
                        if d + k < f[ny][nx]:
                            f[ny][nx] = d + k
                            while len(buckets) <= d + k:
                                buckets.append([])
                            buckets[d + k].append((nx, ny))
            d += 1
        return f


_JUMP_EDGES: dict = {}  # grid -> (forward, reverse) jump edges (J6: built once per arena layout)


class Gunner:
    def __init__(self, pid, name, team):
        self.pid, self.name, self.team = pid, name, team
        self.x = self.y = 0.0
        self.a = 0.0
        self.mx = self.my = 0.0
        self.ax = self.ay = 0.0
        self.fire = False
        self.tap = False  # a fire:1 came since the last tick: fires once even if let go before it (CTO 2026-12-14)
        self.seen = 0.0  # game time of the last input (Game.command)
        self.goal = None  # right-click walk target (x, y), walked by the bots' path steering; WASD cancels it
        self.hp, self.alive, self.respawn, self.shield = HP, False, 0.0, 0.0
        self.gun = START_GUN
        self.cd = 0.0  # reload left
        self.rl = GUNS[START_GUN]["reload"]  # how long the reload now running takes (a short volley burst: less)
        self.lock = 0.0  # gun swap lockout left
        self.burst = 0  # volley balls fired this crank
        self.burst_t = 0.0
        self.firing = 99.0  # seconds since the last shot (for the volley gun's slow walk and the reveal)
        self.air = False  # jumping: feet at z (absolute), rising at vz, carried along jdir; jlv = takeoff level
        self.z = self.vz = 0.0
        self.jdir = (1.0, 0.0)
        self.jlv = 0.0
        self.jump_cd = 0.0  # counts from landing
        self.jump_at = None  # game time of a jump press still waiting for the landing or the cooldown (JUMP_KEEP)
        self.cliff_told = False  # G4: the "too high" event once per life
        self.kx = self.ky = 0.0  # knockback velocity
        self.coins = float(START_COINS)
        self.inv = {g: 0 for g in GADGET_IDS}
        self.ward = 0.0
        self.buffs: dict = {}  # fury / haste / ward -> seconds left
        self.stuck = self.slow = 0.0
        self.heal = 0.0  # tonic seconds left
        self.carry = None  # enemy team whose flag I carry
        # stats
        self.kills = self.deaths = self.streak = self.best = 0
        self.caps = self.returns = 0
        self.shots = self.hits = 0
        self.gun_kills = {g: 0 for g in GUN_IDS}
        self.gun_kills["gadgets"] = 0
        self.ai = {"role": None, "t": 0.0, "goal": None, "throw": 0.0,
                   "wait": 0.0,  # s a carrier has waited at its stand for its own flag (inf: it has gone after it)
                   "chase": False,  # the goal is whoever carries our flag
                   "first": {}}  # enemy on screen -> game time it came into sight (the reaction clock)

    @property
    def speed(self):
        s = SPEED * (HASTE if self.buffs.get("haste") else 1.0)
        if self.slow > 0:
            s *= 0.5
        if self.gun == "volley" and self.firing < 0.3:
            s *= GUNS["volley"]["slow"]
        return 0.0 if self.stuck > 0 else s


class Game(BaseGame):
    MAX_BOTS = 11
    # the lobby is a seat grid (room.py): 2 teams of 6 seats; players sit, the host seats bots, Start plays those seats
    TEAM_SEATS = 6
    TEAM_NAMES = ("Red", "Green")
    # owner 2026-12-12: "ctf should always have balanced teams": uneven teams start through "Fill with bots" (room.py)
    FILL_BOTS = True
    _seat_team = None

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        name = self.settings.get("arena", "Quarry")
        if name not in ARENAS:
            name = self.rng.choice(ARENA_NAMES)
        self.arena = Arena(name)
        skill = self.settings.get("bot_skill")
        self.skill = skill if isinstance(skill, str) and skill in BOT_SKILL else "normal"
        minutes = int(num(self.settings.get("time_limit", 10), 10, 2, 60))
        self.time_left = minutes * 60.0
        self.sudden = False
        self.sudden_t = 0.0
        self.gunners: dict = {}
        self.shots: list = []
        self.sid = 0
        self.score = [0, 0]
        self.flags = [{"team": t, "state": "home", "x": self.arena.flag[t][0], "y": self.arena.flag[t][1],
                       "pid": None, "timer": 0.0, "lock": 0.0} for t in (0, 1)]
        self.power = [{"x": x, "y": y, "k": None, "timer": 0.0} for x, y in self.arena.powerups]
        self.barrels = [{"x": x, "y": y, "timer": 0.0} for x, y in self.arena.barrels]
        self.mantlets: list = []
        self.kegs: list = []
        self.pending: list = []  # chain explosions waiting a moment: (delay, fn)
        self.income = 0.0
        self.mid = 0

    # ------------------------------------------------------------ players
    def add_player(self, pid, name):
        if pid in self.gunners:
            return True
        if len(self.gunners) >= 12:
            return False
        sizes = [sum(1 for g in self.gunners.values() if g.team == t) for t in (0, 1)]
        team = self._seat_team if self._seat_team in (0, 1) else 0 if sizes[0] <= sizes[1] else 1
        g = Gunner(pid, name, team)
        self.gunners[pid] = g
        self.names[pid] = name
        self._spawn(g)
        return True

    def seat(self, pid, name, team) -> bool:
        """A player from the lobby's seat on `team` (0 Red, 1 Green)."""
        self._seat_team = team
        try:
            return self.add_player(pid, name)
        finally:
            self._seat_team = None

    def add_bot(self, team=None):
        """A bot, on `team` when the host seated it there in the lobby, else on the smaller team."""
        self._seat_team = team
        try:
            pid = super().add_bot()
        finally:
            self._seat_team = None
        if pid:
            g = self.gunners[pid]
            n = sum(1 for b in self.bots if self.gunners[b].team == g.team)
            g.ai["role"] = BOT_ROLES[(n - 1) % len(BOT_ROLES)]
            self._set_gun(g, BOT_GUN[g.ai["role"]], lock=False)
        return pid

    def let_go(self, pid):
        g = self.gunners[pid]
        g.goal, g.mx, g.my, g.fire, g.tap = None, 0.0, 0.0, False, False
        g.jump_at = None

    def begin(self):
        for p in self.power:
            p["k"] = self.rng.choice(list(POWERUPS))

    def _spawn(self, g):
        spots = self.arena.spawns[g.team]
        x, y = spots[self.rng.randrange(len(spots))]
        g.x, g.y = x + self.rng.uniform(-SPAWN_JITTER, SPAWN_JITTER), y + self.rng.uniform(-SPAWN_JITTER, SPAWN_JITTER)
        g.hp, g.alive, g.shield, g.ward = HP, True, SHIELD, 0.0
        g.kx = g.ky = 0.0
        g.tap = False  # a tap from the last life never fires on the spawn
        g.stuck = g.slow = g.heal = 0.0
        g.air, g.vz, g.cliff_told = False, 0.0, False
        g.buffs.clear()
        g.cd = 0.0
        g.burst = 0
        g.carry = None

    def in_base(self, g):
        fx, fy = self.arena.flag[g.team]
        return g.alive and dist(g.x, g.y, fx, fy) <= BASE_R

    def can_shop(self, g):
        """Supplies and the Armory are open near your base (within the arena's shop_r, which covers every spawn) or
        while dead (pick next life's gun on the respawn screen)."""
        if not g.alive:
            return True
        fx, fy = self.arena.flag[g.team]
        return dist(g.x, g.y, fx, fy) <= self.arena.shop_r

    def lv(self, g):
        lv = self.arena.level(g.x, g.y)
        return 0.0 if lv is None else lv

    # J1: the body's height has one source. feet_z for shots, the muzzle, lobs and blast reach; sight_lv (the takeoff
    # level while in the air) for sight and fog only.
    def feet_z(self, g):
        return g.z if g.air else self.arena.ground(g.x, g.y)

    def jz(self, g):
        """Feet above the ground under you (0 on the ground): the view's `jz`."""
        return max(0.0, g.z - self.arena.ground(g.x, g.y)) if g.air else 0.0

    def sight_lv(self, g):
        return g.jlv if g.air else self.lv(g)

    # ------------------------------------------------------------ input (never trusted)
    def command(self, pid, msg):
        g = self.gunners.get(pid)
        if not g or not isinstance(msg, dict):
            return
        g.seen = self.t
        if not g.alive:
            # FD3: a body is inert: no move, aim, fire, jump or use; only the respawn screen's gun pick and the shop
            g.mx = g.my = 0.0
            g.fire = False
            g.goal = None
            act = msg.get("act")
            if act == "buy":
                self.buy(pid, msg.get("item"))
            elif act == "gun":
                self.swap(pid, msg.get("gun"))
            return
        g.mx, g.my = num(msg.get("mx"), 0, -1, 1), num(msg.get("my"), 0, -1, 1)
        if "ax" in msg:
            g.ax = num(msg.get("ax"), g.x, -500, self.arena.w + 500)
            g.ay = num(msg.get("ay"), g.y, -500, self.arena.h + 500)
        g.fire = bool(msg.get("fire"))
        g.tap = g.tap or g.fire  # a press and release between two ticks still fires once
        go = msg.get("go")
        if g.mx or g.my:
            g.goal = None  # keys take over from a right-click walk
        elif isinstance(go, (list, tuple)) and len(go) == 2:
            g.goal = (num(go[0], g.x, 0, self.arena.w), num(go[1], g.y, 0, self.arena.h))
        act = msg.get("act")
        if act == "jump":
            g.jump_at = self.t if g.air or g.jump_cd > 0 else None  # too early: kept for JUMP_KEEP (_tick_gunner)
            self._jump(g)
        elif act == "use":
            self.use(g, msg.get("item"))
        elif act == "buy":
            self.buy(pid, msg.get("item"))
        elif act == "gun":
            self.swap(pid, msg.get("gun"))
        elif act == "stop":
            g.mx = g.my = 0.0
            g.fire = g.tap = False
            g.goal = g.jump_at = None

    def buy(self, pid, item) -> bool:
        g = self.gunners.get(pid)
        if g is None or self.result or not isinstance(item, str) or item not in GADGETS:
            return False
        cost = GADGETS[item]["cost"]
        if g.coins < cost or not self.can_shop(g):
            return False
        if not g.inv.get(item) and sum(1 for n in g.inv.values() if n > 0) >= SLOTS:
            self.emit("full", to=pid)  # FS1: a fixed code, to the buyer only (room.py drops it for everyone else)
            return False
        g.coins -= cost
        g.inv[item] += 1
        self.emit("buy", pid=pid, item=item)
        return True

    def swap(self, pid, gun) -> bool:
        g = self.gunners.get(pid)
        if g is None or self.result or not isinstance(gun, str) or gun not in GUNS or gun == g.gun:
            return False
        if not self.can_shop(g):
            return False
        if not g.alive:
            self._set_gun(g, gun, lock=False)  # picked on the respawn screen: no unpack wait, no effect at the corpse
            return True
        self._set_gun(g, gun)
        self.emit("swap", pid=pid, gun=gun)
        return True

    @staticmethod
    def _set_gun(g, gun, lock=True):
        g.gun = gun
        g.lock = SWAP_LOCK if lock else 0.0
        g.cd = 0.0
        g.rl = GUNS[gun]["reload"]
        g.burst = 0

    def _jump(self, g):
        """J7: only alive, on the ground, off cooldown, not stuck, game on. The way comes from the server's own WASD
        state, else the facing; it is fixed until you land (no steering in the air)."""
        if self.result or not g.alive or g.air or g.jump_cd > 0 or g.stuck > 0:
            return
        m = math.hypot(g.mx, g.my)
        g.jdir = (g.mx / m, g.my / m) if m else (math.cos(g.a), math.sin(g.a))
        g.z, g.jlv = self.feet_z(g), self.lv(g)
        g.air, g.vz, g.jump_at = True, JUMP["vz"], None
        self.emit("jump", pid=g.pid, x=g.x, y=g.y)

    # ------------------------------------------------------------ simulation
    def step(self, dt):
        if self.result:
            return
        self.t += dt
        self._clock(dt)
        self.income += dt
        while self.income >= INCOME_EVERY:
            self.income -= INCOME_EVERY
            for g in self.gunners.values():
                g.coins += 1
        # bots think in seat order (gunners is a dict), never in set order: self.bots is a set of strings, so its
        # order follows PYTHONHASHSEED and bots draw from the shared rng in a different order per process
        for g in [g for g in self.gunners.values() if g.pid in self.bots]:
            self._bot(g, dt)
        for g in self.gunners.values():
            # a human whose inputs stopped coming (lag, a dropped connection) stops and holds fire, instead of
            # running blind on the last keys and turning up somewhere else when the link comes back
            if g.pid not in self.bots and self.t - g.seen > INPUT_STALE:
                g.mx = g.my = 0.0
                g.fire = g.tap = False
            if g.goal is not None and g.pid not in self.bots:
                if not g.alive:
                    g.goal = None
                else:
                    g.mx, g.my = self._bot_steer(g, g.goal)
                    if not (g.mx or g.my):
                        g.goal = None  # there (or no way there)
            self._tick_gunner(g, dt)
        self._shots(dt)
        self._flags(dt)
        self._things(dt)
        if self.pending:  # chain blasts: the ones due now go off (and may queue more)
            due = [(d - dt, fn) for d, fn in self.pending]
            self.pending = [p for p in due if p[0] > 0]
            for d, fn in due:
                if d <= 0:
                    fn()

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
                self.emit("sudden")

    def _win(self, t):
        self.result = f"{TEAM_NAMES[t]} won {self.score[t]}-{self.score[1 - t]}"

    def _tick_gunner(self, g, dt):
        for k in list(g.buffs):
            g.buffs[k] -= dt
            if g.buffs[k] <= 0:
                del g.buffs[k]
                if k == "ward":
                    g.ward = 0.0
        g.shield = max(0.0, g.shield - dt)
        if not g.air:
            g.jump_cd = max(0.0, g.jump_cd - dt)
        g.stuck = max(0.0, g.stuck - dt)
        g.slow = max(0.0, g.slow - dt)
        g.firing += dt
        if not g.alive:
            g.respawn -= dt
            if g.respawn <= 0:
                self._spawn(g)
                self.emit("spawn", pid=g.pid, x=g.x, y=g.y)
            return
        if g.heal > 0:
            step = min(dt, g.heal)
            g.hp = min(HP, g.hp + TONIC[0] / TONIC[1] * step)
            g.heal -= step
        if g.jump_at is not None:  # a press that came too early: jump now if that is allowed, or let it lapse
            if self.t - g.jump_at > JUMP_KEEP + 1e-6:
                g.jump_at = None
            else:
                self._jump(g)
        # move: in the air the jump's arc (plus any knock), else WASD plus knockback by the walking rules
        if g.air:
            self._air(g, dt)
        else:
            m = math.hypot(g.mx, g.my)
            if m > 0:
                self._move(g, g.mx / m * g.speed * dt, g.my / m * g.speed * dt)
            if g.kx or g.ky:
                # knocked: may go off a ledge, never up one or through a wall, in short steps so a hard shove can't
                # skip a wall tile
                dx, dy = g.kx * dt, g.ky * dt
                n = max(1, math.ceil(math.hypot(dx, dy) / (R / 2)))
                for _ in range(n):
                    self._move(g, dx / n, dy / n, drop=True)
        if g.kx or g.ky:
            decay = max(0.0, 1 - 6 * dt)
            g.kx, g.ky = g.kx * decay, g.ky * decay
            if abs(g.kx) + abs(g.ky) < 5:
                g.kx = g.ky = 0.0
        g.a = math.atan2(g.ay - g.y, g.ax - g.x)
        if g.shield > 0 and dist(g.x, g.y, *self.arena.flag[g.team]) > GRACE_R:
            self._break_shield(g)  # left the spawn zone
        self._gun(g, dt)
        self._pickups(g)

    @staticmethod
    def _break_shield(g):
        """The one way the spawn grace ends early: firing, a gadget, touching any flag, taking a power-up, or leaving
        the spawn zone. Moving, walking to, jumping, buying, swapping and aiming keep it."""
        g.shield = 0.0

    @staticmethod
    def _knock(v, kx, ky):
        """Every knockback on a Gunner goes through here: none while in the spawn grace; capped at KNOCK_MAX."""
        if v.shield > 0:
            return
        v.kx += kx
        v.ky += ky
        sp = math.hypot(v.kx, v.ky)
        if sp > KNOCK_MAX:
            v.kx, v.ky = v.kx / sp * KNOCK_MAX, v.ky / sp * KNOCK_MAX

    def _air(self, g, dt):
        """One tick of a jump: the arc in sub-steps of at most R/2 (J2, jump + knock), each a move by the air rule;
        a wall, mantlet or higher ground ahead stops the forward motion (you drop where you are); you land where z
        meets the ground under you, never inside anything (J3). Tar stops the forward motion too."""
        if g.stuck > 0:
            g.jdir = (0.0, 0.0)
        a = JUMP
        vx, vy = g.jdir[0] * a["v"] + g.kx, g.jdir[1] * a["v"] + g.ky
        n = max(1, math.ceil(math.hypot(vx, vy) * dt / (R / 2)))
        h = dt / n
        for _ in range(n):
            g.z += g.vz * h - 0.5 * a["g"] * h * h
            g.vz -= a["g"] * h
            x0, y0 = g.x, g.y
            hit = self._move(g, vx * h, vy * h, air_z=g.z)
            fwd = vx * g.jdir[0] + vy * g.jdir[1]
            if hit and fwd > 0 and ((g.x - x0) * g.jdir[0] + (g.y - y0) * g.jdir[1]) < 0.5 * fwd * h:
                g.jdir = (0.0, 0.0)  # blocked: no more forward motion, fall here
                vx, vy = g.kx, g.ky
                if hit == "cliff" and not g.cliff_told:
                    g.cliff_told = True
                    self.emit("cliff", pid=g.pid)
            if self.jz(g) <= 0:  # z met the ground under you
                g.air, g.vz = False, 0.0
                g.jump_cd = JUMP_CD
                self.emit("land", pid=g.pid, x=g.x, y=g.y)
                return

    def _move(self, g, dx, dy, drop=False, air_z=None):
        """Move by (dx, dy) with collisions. On the ground by the walking rules (`drop`: may go down a cliff); in the
        air (`air_z` = the feet) every tile under the body circle whose ground is above max(z, the ground under you
        + a half step) blocks like a wall. Returns what pushed it ("cliff", "wall", "mantlet") or None."""
        ar = self.arena
        hgt, cols, rows = ar.hgt, ar.cols, ar.rows
        lv = self.lv(g)
        # a tile at or below `lo` and at or above `hi` levels is open (None = no bound); walls and outside never are
        if air_z is None:
            lo, hi = lv + 0.51, (None if drop else lv - 0.51)
        else:
            lo, hi = max(air_z / LH, lv + 0.51) + 1e-6 / LH, None

        def blocked(cx, cy):
            if not (0 <= cx < cols and 0 <= cy < rows):
                return True
            to = hgt[cy][cx]
            return to is None or to > lo or (hi is not None and to < hi)

        hit = None
        nx = clamp(g.x + dx, R, ar.w - R)
        ny = clamp(g.y + dy, R, ar.h - R)
        tx0, ty0 = int((nx - R) // TILE), int((ny - R) // TILE)
        tx1, ty1 = int((nx + R) // TILE), int((ny + R) // TILE)
        for cy in range(ty0, ty1 + 1):
            for cx in range(tx0, tx1 + 1):
                if blocked(cx, cy):
                    nx, ny, t = circle_rect_push(nx, ny, R, (cx * TILE, cy * TILE, TILE, TILE))
                    if t:
                        wall = not (0 <= cx < cols and 0 <= cy < rows) or hgt[cy][cx] is None
                        hit = (hit or "wall") if wall else "cliff"
        for m in self.mantlets:
            nx, ny, t = circle_rect_push(nx, ny, R, m["rect"])
            if t:
                hit = hit or "mantlet"
        # never end up inside a tile we may not stand on (a corner push can do that): then don't move
        if blocked(int(nx // TILE), int(ny // TILE)):
            return hit or "wall"
        g.x, g.y = nx, ny
        return hit

    # ------------------------------------------------------------ guns and shots
    def _gun(self, g, dt):
        g.lock = max(0.0, g.lock - dt)
        gun = GUNS[g.gun]
        # the trigger this tick: held, or tapped since the last tick (the latch is spent by this tick, fired or not:
        # a tap during a reload is not saved up for later)
        fire, g.tap = g.fire or g.tap, False
        if gun["kind"] == "burst":
            if g.burst and (not fire or g.burst >= gun["balls"]):  # let go (or out of balls): crank back
                g.cd = g.rl = reload_time(gun, g.burst)
                g.burst = 0
            g.cd = max(0.0, g.cd - dt)
            g.burst_t = max(0.0, g.burst_t - dt)
            if fire and g.cd <= 0 and g.lock <= 0 and g.burst_t <= 0:
                g.burst_t = gun["every"]
                g.burst += 1
                self._fire(g, gun)
            return
        g.cd = max(0.0, g.cd - dt)
        if fire and g.cd <= 0 and g.lock <= 0:
            g.cd = gun["reload"]
            self._fire(g, gun)

    def _origin(self, g):
        return g.x + math.cos(g.a) * (R + 6), g.y + math.sin(g.a) * (R + 6), self.feet_z(g) + GUN_Z

    def _fire(self, g, gun):
        self._break_shield(g)
        g.firing = 0.0
        self.sid += 1
        grp = {"hit": False}
        ox, oy, oz = self._origin(g)
        kind = gun["kind"]
        if kind == "lob":
            self._lob(g, "shell", ox, oy, oz, gun["range"], gun=g.gun, grp=grp)
        else:
            tz = self.arena.ground(g.ax, g.ay) + BODY_H * 0.5
            n = gun.get("pellets", 1)
            for i in range(n):
                spread = math.radians(gun.get("spread", 0))
                off = 0.0 if n == 1 and kind == "single" else self.rng.uniform(-spread, spread)
                if n > 1:
                    off = -spread + 2 * spread * (i + self.rng.random()) / n
                a = g.a + off
                d = max(40.0, dist(ox, oy, g.ax, g.ay))
                horiz = gun["speed"]
                tflight = d / horiz
                vz = (tz - oz) / tflight + 0.5 * G_BALL * tflight
                vz = clamp(vz, -horiz * 0.6, horiz * 0.6)
                self._add_shot(g, "pellet" if kind == "spread" else "ball", ox, oy, oz, math.cos(a) * horiz,
                               math.sin(a) * horiz, vz, G_BALL, gun=g.gun, dmg=gun["dmg"], rng=gun["range"],
                               knock=gun.get("knock", 0), grp=grp)
        g.shots += 1
        self.emit("shot", pid=g.pid, gun=g.gun, x=ox, y=oy, a=round(g.a, 2))

    def _lob(self, g, kind, ox, oy, oz, rng, gun=None, grp=None):
        tx, ty = g.ax, g.ay
        d = dist(ox, oy, tx, ty)
        if d > rng:
            tx, ty = ox + (tx - ox) / d * rng, oy + (ty - oy) / d * rng
            d = rng
        tz = self.arena.ground(tx, ty)
        tflight = clamp(1.0 + d / 900, 1.0, 2.0)  # high arcs: a shell clears a wall between you and the target
        vx, vy = (tx - ox) / tflight, (ty - oy) / tflight
        vz = (tz - oz + 0.5 * G_LOB * tflight * tflight) / tflight
        self._add_shot(g, kind, ox, oy, oz, vx, vy, vz, G_LOB, gun=gun, dmg=0, rng=99999, knock=0, grp=grp)

    def _add_shot(self, g, kind, x, y, z, vx, vy, vz, grav, gun, dmg, rng, knock, grp=None):
        if len(self.shots) >= MAX_SHOTS:
            self.shots.pop(0)
        self.mid += 1
        mult = 2.0 if g.buffs.get("fury") else 1.0
        self.shots.append({"id": self.mid, "sid": self.sid, "o": g.pid, "tm": g.team, "k": kind, "x": x, "y": y, "z": z,
                           "vx": vx, "vy": vy, "vz": vz, "g": grav, "gun": gun, "dmg": dmg * mult, "left": rng,
                           "knock": knock, "rng0": rng, "mult": mult, "grp": grp if grp is not None else {"hit": False}})

    def _shots(self, dt):
        self.shots = [s for s in self.shots if self._fly(s, dt)]

    def _fly(self, s, dt):
        """Move one shot one tick in sub-steps; False when it is gone (hit something or flew its range)."""
        ar = self.arena
        speed = math.sqrt(s["vx"] ** 2 + s["vy"] ** 2 + s["vz"] ** 2)
        n = max(1, int(speed * dt // 24) + 1)
        h = dt / n
        for _ in range(n):
            x1, y1, z1 = s["x"], s["y"], s["z"]
            s["vz"] -= s["g"] * h
            x2, y2, z2 = x1 + s["vx"] * h, y1 + s["vy"] * h, z1 + s["vz"] * h
            moved = math.hypot(x2 - x1, y2 - y1)
            # bodies (enemies take the hit; allies block it; the owner's own shot never hits the owner)
            # a Gunner in their spawn grace is passed through (enemy or ally): the shot flies on
            best, who, ghost = 2.0, None, None
            for g in self.gunners.values():
                if not g.alive or g.pid == s["o"]:
                    continue
                t = seg_circle_hit(x1, y1, x2, y2, g.x, g.y, R)
                if t is not None and t < best:
                    zt = z1 + (z2 - z1) * t
                    gz = self.feet_z(g)  # J1: an airborne body is hit at its real height
                    if gz - (AIR_SLACK if g.air else FEET_SLACK) <= zt <= gz + BODY_H:
                        if g.shield > 0:
                            if ghost is None or t < ghost[0]:
                                ghost = (t, g)
                        else:
                            best, who = t, g
            # mantlets, kegs, barrels
            thing = None
            for m in self.mantlets:
                t = _seg_rect_t(x1, y1, x2, y2, m["rect"])
                if t is not None and t < best and z1 + (z2 - z1) * t <= ar.ground(*_rect_mid(m["rect"])) + MANTLET_H:
                    best, who, thing = t, None, ("mantlet", m)
            for kg in self.kegs:
                t = seg_circle_hit(x1, y1, x2, y2, kg["x"], kg["y"], 16)
                if t is not None and t < best and z1 + (z2 - z1) * t <= ar.ground(kg["x"], kg["y"]) + 40 \
                        and kg["tm"] != s["tm"]:
                    best, who, thing = t, None, ("keg", kg)
            for b in self.barrels:
                if b["timer"] > 0:
                    continue
                t = seg_circle_hit(x1, y1, x2, y2, b["x"], b["y"], 20)
                if t is not None and t < best and z1 + (z2 - z1) * t <= ar.ground(b["x"], b["y"]) + 48:
                    best, who, thing = t, None, ("barrel", b)
            # the ground and walls: first sample along the sub-step below the ground
            gt = None
            for i in range(1, 5):
                t = i / 4
                if z1 + (z2 - z1) * t < ar.ground(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t):
                    gt = t
                    break
            if gt is not None and gt < best:
                best, who, thing = gt, None, ("ground", None)
            if ghost is not None and ghost[0] <= best and not s["grp"].get("bk"):
                s["grp"]["bk"] = True  # once per trigger pull, however many pellets pass through
                self.emit("blocked", x=r1(ghost[1].x), y=r1(ghost[1].y), pid=ghost[1].pid)
            if best <= 1.0:
                px, py, pz = x1 + (x2 - x1) * best, y1 + (y2 - y1) * best, z1 + (z2 - z1) * best
                self._impact(s, px, py, pz, who, thing)
                return False
            s["x"], s["y"], s["z"] = x2, y2, z2
            s["left"] -= moved
            if s["left"] <= 0 or not (-200 < x2 < ar.w + 200 and -200 < y2 < ar.h + 200) or z2 < -400:
                return False
        return True

    def _impact(self, s, x, y, z, who, thing):
        o = self.gunners.get(s["o"])
        lob = s["k"] in ("shell", "bomb", "tar")
        if lob:
            self._burst(s, x, y, z)
            return
        if who is not None:
            if who.team != s["tm"] and o is not None:
                self._credit(s, o)
                self.damage(who, s["dmg"], o, s["gun"])
                if s["knock"] and who.alive:
                    # owner 2026-12-11: a close blast knocks the target back, off a ledge too (never through a
                    # wall): harder the closer it was fired, capped so it shoves rather than flings
                    d = math.hypot(s["vx"], s["vy"]) or 1
                    rng0 = s.get("rng0") or 1
                    close = max(KNOCK_FAR, 1 - (rng0 - s["left"]) / rng0)
                    self._knock(who, s["vx"] / d * s["knock"] * 4 * close, s["vy"] / d * s["knock"] * 4 * close)
                self.emit("hit", x=who.x, y=who.y, pid=who.pid)
            else:
                self.emit("block", x=x, y=y)
            return
        kind = thing[0] if thing else "ground"
        if kind == "mantlet":
            m = thing[1]
            m["hp"] -= s["dmg"]
            self.emit("thunk", x=x, y=y)
            if m["hp"] <= 0:
                self.mantlets.remove(m)
                self.emit("splinter", x=x, y=y)
        elif kind == "keg":
            self._keg_blow(thing[1])
        elif kind == "barrel":
            self._barrel_blow(thing[1], o)
        else:
            self.emit("puff", x=x, y=y, z=z)

    def _burst(self, s, x, y, z):
        o = self.gunners.get(s["o"])
        if s["k"] == "shell":
            gun = GUNS["mortar"]
            mult = s["mult"]
            if self.explode(x, y, z, gun["frag_r"], gun["frag"] * mult, gun["frag"] * mult, o, s["tm"], "mortar",
                            inner=(gun["r"], gun["dmg"] * mult)) and o is not None:
                self._credit(s, o)
        elif s["k"] == "bomb":
            self.explode(x, y, z, BOMB[2], BOMB[0] * s["mult"], BOMB[1] * s["mult"], o, s["tm"], "bomb")
        elif s["k"] == "tar":
            for g in self.gunners.values():
                if g.alive and g.team != s["tm"] and dist(g.x, g.y, x, y) <= TAR_R and g.shield <= 0:
                    g.stuck, g.slow = TAR_STUCK, TAR_SLOW
            self.emit("tar", x=x, y=y, r=TAR_R)

    @staticmethod
    def _credit(s, o):
        """Accuracy: a trigger pull that hits an enemy counts once, however many pellets land."""
        if not s["grp"]["hit"]:
            s["grp"]["hit"] = True
            o.hits += 1

    def explode(self, x, y, z, radius, dmg_c, dmg_e, owner, team, gun, everyone=False, inner=None):
        """A blast: damage falls from dmg_c at the centre to dmg_e at the edge; walls shelter. Allies of the owner
        are safe unless `everyone` (barrels). Kegs and barrels in reach go off too, a moment later."""
        hit_any = False
        for g in self.gunners.values():
            if not g.alive or (not everyone and g.team == team):
                continue
            d = dist(g.x, g.y, x, y)
            if d > radius + R or abs(self.feet_z(g) - z) > 2 * LH:
                continue
            if self.arena.wall_between(x, y, g.x, g.y):
                continue
            f = clamp(d / radius, 0, 1)
            dmg = dmg_c + (dmg_e - dmg_c) * f
            if inner and d <= inner[0] + R:
                dmg = inner[1]
            if owner is not None and owner.team != g.team:
                hit_any = True
            self.damage(g, dmg, owner if owner is not None and (owner.team != g.team) else None, gun)
        for m in list(self.mantlets):
            if dist(*_rect_mid(m["rect"]), x, y) <= radius:
                m["hp"] -= dmg_c * 0.6
                if m["hp"] <= 0:
                    self.mantlets.remove(m)
                    self.emit("splinter", x=_rect_mid(m["rect"])[0], y=_rect_mid(m["rect"])[1])
        for kg in list(self.kegs):
            if dist(kg["x"], kg["y"], x, y) <= radius and not kg.get("lit"):
                kg["lit"] = True
                self.pending.append((0.15, lambda kg=kg: self._keg_blow(kg)))
        for b in self.barrels:
            if b["timer"] <= 0 and dist(b["x"], b["y"], x, y) <= radius and not b.get("lit"):
                b["lit"] = True
                self.pending.append((0.15, lambda b=b, o=owner: self._barrel_blow(b, o)))
        self.emit("boom", x=x, y=y, z=round(z), r=radius)
        return hit_any

    def _keg_blow(self, kg):
        if kg not in self.kegs:
            return
        self.kegs.remove(kg)
        o = self.gunners.get(kg["o"])
        self.explode(kg["x"], kg["y"], self.arena.ground(kg["x"], kg["y"]) + 20, KEG[2], KEG[0], KEG[1], o, kg["tm"],
                     "keg")

    def _barrel_blow(self, b, owner):
        if b["timer"] > 0:
            return
        b["timer"], b["lit"] = BARREL_BACK, False
        self.explode(b["x"], b["y"], self.arena.ground(b["x"], b["y"]) + 24, BARREL[2], BARREL[0], BARREL[1],
                     owner, -1, "barrel", everyone=True)

    def damage(self, v, amount, by, gun):
        if not v.alive or v.shield > 0 or amount <= 0:
            return
        if v.ward > 0:
            soak = min(v.ward, amount)
            v.ward -= soak
            amount -= soak
            if v.ward <= 0:
                v.buffs.pop("ward", None)
        v.hp -= amount
        if v.hp <= 0:
            self._kill(v, by, gun)

    def _kill(self, v, by, gun):
        v.alive, v.hp, v.respawn = False, 0, RESPAWN
        v.air, v.jump_at = False, None  # death ends a jump
        v.deaths += 1
        bounty = v.streak
        v.streak = 0
        if v.carry is not None:
            f = self.flags[v.carry]
            f.update(state="dropped", x=v.x, y=v.y, pid=None, timer=FLAG_RETURN)
            v.carry = None
            self.emit("flag", e="dropped", tm=f["team"], who=v.name, x=v.x, y=v.y)
        pay = 0
        if by is not None and by.team != v.team:
            pay = (bounty + 1) * PAY
            by.coins += pay
            by.kills += 1
            by.streak += 1
            by.best = max(by.best, by.streak)
            by.gun_kills[gun if gun in by.gun_kills else "gadgets"] += 1
        self.emit("kill", by=by.name if by else None, kt=by.team if by else -1, kid=by.pid if by else None,
                  v=v.name, vt=v.team, vid=v.pid, b=bounty, pay=pay, gun=gun, x=v.x, y=v.y)

    # ------------------------------------------------------------ gadgets and pickups
    def use(self, g, item) -> bool:
        if not isinstance(item, str) or item not in GADGETS or not g.alive or g.inv.get(item, 0) <= 0:
            return False
        ox, oy, oz = self._origin(g)
        if item in ("bomb", "tar"):
            self.sid += 1
            self._lob(g, item, ox, oy, oz, GADGETS[item]["range"])
        elif item == "keg":
            self.mid += 1
            self.kegs.append({"id": self.mid, "x": g.x, "y": g.y, "fuse": KEG_FUSE, "o": g.pid, "tm": g.team})
        elif item == "mantlet":
            mine = [m for m in self.mantlets if m["o"] == g.pid]
            if len(mine) >= MANTLET_MAX:
                self.mantlets.remove(mine[0])
            cx, cy = g.x + math.cos(g.a) * 52, g.y + math.sin(g.a) * 52
            w, h = (24, 96) if abs(math.cos(g.a)) >= abs(math.sin(g.a)) else (96, 24)
            if self.arena.level(cx, cy) is None:
                return False
            self.mid += 1
            self.mantlets.append({"id": self.mid, "rect": (cx - w / 2, cy - h / 2, w, h), "hp": MANTLET_HP,
                                  "t": MANTLET_LIFE, "o": g.pid, "tm": g.team})
        elif item == "tonic":
            g.heal = TONIC[1]
        g.inv[item] -= 1
        self._break_shield(g)
        self.emit("use", pid=g.pid, item=item, x=g.x, y=g.y)
        return True

    def _pickups(self, g):
        lv = self.lv(g)
        for p in self.power:
            if p["k"] and dist(g.x, g.y, p["x"], p["y"]) <= R + 16 and abs(self.arena.level(p["x"], p["y"]) - lv) <= 0.51:
                if p["k"] == "ward" and g.carry is not None:
                    continue  # no ward for flag carriers
                self._break_shield(g)
                g.buffs[p["k"]] = POWERUPS[p["k"]]
                if p["k"] == "ward":
                    g.ward = WARD_HP
                self.emit("power", pid=g.pid, who=g.name, kind=p["k"], x=p["x"], y=p["y"])
                p["k"], p["timer"] = None, POWER_BACK

    def _things(self, dt):
        for p in self.power:
            if p["k"] is None:
                p["timer"] -= dt
                if p["timer"] <= 0:
                    p["k"] = self.rng.choice(list(POWERUPS))
        for b in self.barrels:
            if b["timer"] > 0:
                b["timer"] = max(0.0, b["timer"] - dt)
        for m in list(self.mantlets):
            m["t"] -= dt
            if m["t"] <= 0:
                self.mantlets.remove(m)
        for kg in list(self.kegs):
            kg["fuse"] -= dt
            if kg["fuse"] <= 0:
                self._keg_blow(kg)

    # ------------------------------------------------------------ flags
    def _flags(self, dt):
        ar = self.arena
        for f in self.flags:
            if f["state"] == "dropped":
                f["timer"] -= dt
                if f["timer"] <= 0:
                    self._flag_home(f)
                    self.emit("flag", e="returned", tm=f["team"], who=None, x=f["x"], y=f["y"])
            elif f["lock"] > 0:  # home again after a capture: it can be stolen once the lock ends
                f["lock"] = max(0.0, f["lock"] - dt)
                if f["lock"] <= 0:
                    self.emit("flag", e="new", tm=f["team"], who=None, x=f["x"], y=f["y"])
            elif f["state"] == "carried":
                c = self.gunners.get(f["pid"])
                if c is None or not c.alive or c.carry != f["team"]:
                    self._flag_home(f)
                else:
                    f["x"], f["y"] = c.x, c.y
        for g in self.gunners.values():
            if not g.alive:
                continue
            lv = self.lv(g)
            for f in self.flags:
                if f["state"] == "carried" or f["lock"] > 0:
                    continue
                flv = ar.level(f["x"], f["y"]) or 0.0
                if dist(g.x, g.y, f["x"], f["y"]) > FLAG_TOUCH or abs(flv - lv) > 0.51:
                    continue
                if f["team"] != g.team and g.carry is None:
                    self._break_shield(g)
                    f.update(state="carried", pid=g.pid)
                    g.carry = f["team"]
                    g.buffs.pop("ward", None)
                    g.ward = 0.0
                    self.emit("flag", e="taken", tm=f["team"], who=g.name, pid=g.pid, x=g.x, y=g.y)
                elif f["team"] == g.team and f["state"] == "dropped":
                    self._break_shield(g)
                    self._flag_home(f)
                    g.returns += 1
                    self.emit("flag", e="returned", tm=f["team"], who=g.name, x=f["x"], y=f["y"])
        # captures come after every touch, so a waiting carrier scores in the tick its own flag gets home, wherever it
        # and the returner sit in `gunners` (CF4). Owner 3e65ed4f: no capture while your own flag is carried or dropped.
        for g in self.gunners.values():
            if g.alive and g.carry is not None and self.flags[g.team]["state"] == "home" \
                    and dist(g.x, g.y, *ar.flag[g.team]) <= CAPTURE_R:
                self._capture(g)

    def _flag_home(self, f):
        x, y = self.arena.flag[f["team"]]
        f.update(state="home", x=x, y=y, pid=None, timer=0.0)

    def _capture(self, g):
        f = self.flags[g.carry]
        g.carry = None
        g.caps += 1
        self.score[g.team] += 1
        self._flag_home(f)
        f["lock"] = NEW_FLAG
        self.emit("flag", e="captured", tm=f["team"], who=g.name, by=g.team, x=g.x, y=g.y)
        if self.sudden:
            self._win(g.team)

    # ------------------------------------------------------------ bots
    def _bot(self, g, dt):
        ai, skill = g.ai, BOT_SKILL[self.skill]
        if not g.alive:
            g.fire = False
            ai["first"] = {}
            return
        self._bot_wait(g, dt)
        ai["t"] -= dt
        ai["throw"] = max(0.0, ai["throw"] - dt)
        if ai["t"] <= 0 or ai["goal"] is None:
            ai["t"] = 0.5
            ai["goal"] = self._bot_goal(g)
        if self.in_base(g):
            if g.gun != BOT_GUN[ai["role"]] and g.lock <= 0:
                self._set_gun(g, BOT_GUN[ai["role"]])
            if g.inv["bomb"] < 2:
                self.buy(g.pid, "bomb")
            if g.inv["tonic"] < 1 and g.coins >= 40:
                self.buy(g.pid, "tonic")
        if g.hp < 50 and g.inv["tonic"] and g.heal <= 0:
            self.use(g, "tonic")
        # walk the distance field toward the goal tile
        g.mx, g.my = self._bot_steer(g, ai["goal"], jumps=True)
        if skill["hop"] and (g.carry is not None or ai["chase"]):
            self._bot_hop(g, ai["goal"])
        # fight: the nearest enemy on my screen, in my gun's reach (carriers first)
        foes = [e for e in self._bot_look(g) if e.shield <= 0]  # never a target in their spawn grace
        g.fire = False
        if not foes:
            g.ax, g.ay = g.x + g.mx * 200, g.y + g.my * 200
            return
        # one it has had time to react to, else it only turns to the first
        ready = [e for e in foes if self.t - ai["first"].get(e.pid, self.t) >= skill["react"] - 1e-6]
        e = (ready or foes)[0]
        d = dist(g.x, g.y, e.x, e.y)
        gun = GUNS[g.gun]
        reach = gun["range"] if gun["kind"] != "single" else VIEW
        lead = d / gun.get("speed", 650)
        vx, vy = self._heading(e)
        err = skill["err"] * (0.5 + d / VIEW)
        g.ax = e.x + vx * lead * skill["lead"] + self.rng.gauss(0, err)
        g.ay = e.y + vy * lead * skill["lead"] + self.rng.gauss(0, err)
        if not ready:
            return
        if d <= reach * 0.95:
            g.fire = True
        if g.inv["bomb"] and ai["throw"] <= 0 and 220 < d < GADGETS["bomb"]["range"] and self.rng.random() < skill["bomb"]:
            ai["throw"] = 4.0
            g.ax, g.ay = e.x, e.y
            self.use(g, "bomb")

    @staticmethod
    def _heading(e):
        """How `e` is seen to move (units/s): along its jump in the air, else the way it walks."""
        if e.air:
            return e.jdir[0] * JUMP["v"], e.jdir[1] * JUMP["v"]
        m = math.hypot(e.mx, e.my) or 1
        return e.mx / m * e.speed, e.my / m * e.speed

    def _bot_wait(self, g, dt):
        """The stand-off (both flags stolen): count how long a bot carrier has waited at its stand. It leaves after
        BOT_WAIT, or at once when no other living bot on its team can chase (a person is never counted on), and then
        stays after the thief until its flag is dropped or home."""
        ai = g.ai
        if g.carry is None or self.flags[g.team]["state"] != "carried":
            ai["wait"] = 0.0
            return
        if ai["wait"] >= BOT_WAIT:
            return
        if not any(b.alive and b.team == g.team and b is not g and b.pid in self.bots for b in self.gunners.values()):
            ai["wait"] = BOT_WAIT
        elif dist(g.x, g.y, *self.arena.flag[g.team]) <= CAPTURE_R:
            ai["wait"] += dt
        if ai["wait"] >= BOT_WAIT:
            ai["t"] = 0.0  # pick the new goal now

    def _bot_hop(self, g, goal):
        """Jump along the way to `goal` when it runs straight over HOP_TILES level tiles with nothing in the way (bots
        only: nobody hops for a person)."""
        if g.air or g.jump_cd > 0 or g.stuck > 0 or not (g.mx or g.my):
            return
        ar = self.arena
        f = ar.field(ar.open_near(*ar.tile(clamp(goal[0], 1, ar.w - 1), clamp(goal[1], 1, ar.h - 1))), True)
        cx, cy = ar.tile(g.x, g.y)
        dx, dy = (1 if g.mx > 0 else -1, 0) if abs(g.mx) >= abs(g.my) else (0, 1 if g.my > 0 else -1)
        lv, here = ar.hgt[cy][cx], f[cy][cx]
        ox, oy = g.x - (cx + 0.5) * TILE, g.y - (cy + 0.5) * TILE
        if abs(ox * dy + oy * dx) > TILE / 2 - R:
            return  # the body would brush the tiles beside the line
        for k in range(1, HOP_TILES + 1):
            tx, ty = cx + dx * k, cy + dy * k
            if not (0 <= tx < ar.cols and 0 <= ty < ar.rows) or ar.hgt[ty][tx] != lv or f[ty][tx] != here - k:
                return
        x2, y2 = g.x + dx * JUMP_DIST, g.y + dy * JUMP_DIST
        for m in self.mantlets:
            x, y, w, h = m["rect"]
            if _seg_rect_t(g.x, g.y, x2, y2, (x - R, y - R, w + 2 * R, h + 2 * R)) is not None:
                return
        g.mx, g.my = float(dx), float(dy)
        self._jump(g)
        if g.air:
            land = ar.tile(x2, y2)
            g.ai["jump"] = ((cx, cy), (land, (dx, dy), abs(land[0] - cx) + abs(land[1] - cy)))

    def _bot_goal(self, g):
        goal = self._bot_pick(g)
        own = self.flags[g.team]
        g.ai["chase"] = own["state"] == "carried" and goal == (own["x"], own["y"])
        return goal

    def _bot_pick(self, g):
        ar = self.arena
        me, them = g.team, 1 - g.team
        own, enemy = self.flags[me], self.flags[them]
        role = g.ai["role"]
        if g.carry is not None:
            # my own flag must be home to score: touch it when dropped; stolen, wait for it or go after it (_bot_wait)
            if own["state"] == "dropped" or (own["state"] == "carried" and g.ai["wait"] >= BOT_WAIT):
                return own["x"], own["y"]
            return ar.flag[me]
        if role == "defender":
            if own["state"] == "dropped":
                return own["x"], own["y"]
            if own["state"] == "carried":
                return own["x"], own["y"]
            fx, fy = ar.flag[me]
            return fx + self.rng.uniform(-150, 150), fy + self.rng.uniform(-150, 150)
        if role == "hunter":
            seen = self._bot_look(g)
            if own["state"] == "carried":
                return own["x"], own["y"]
            if seen:
                e = min(seen, key=lambda e: dist(g.x, g.y, e.x, e.y))
                return e.x, e.y
            # nobody on screen: go where one was last seen, carried on along its heading (a low-health one first);
            # got there and nobody: forget it
            # (the guess stops where the ground does: nobody runs on through a wall or up a cliff; a spot this bot
            # can't reach at all is forgotten, not stood at: owner 2026-12-12, bots stuck behind walls)
            mem = g.ai["mem"]
            here = ar.tile(g.x, g.y)
            for key, m in sorted(mem.fresh(self.t), key=lambda km: not km[1]["low"]):
                spot = mem.guess(key, self.t, ok=self._walkable_from(m["x"], m["y"]))
                sx, sy = ar.open_near(*ar.tile(*spot))
                if dist(g.x, g.y, *spot) < 2 * TILE or ar.field((sx, sy), True)[here[1]][here[0]] >= 10 ** 6:
                    mem.drop(key)
                    continue
                return spot
            if own["state"] == "dropped":
                return own["x"], own["y"]
            return ar.w / 2 + self.rng.uniform(-300, 300), self.rng.uniform(100, ar.h - 100)
        # runner
        if enemy["lock"] > 0:
            return ar.w / 2, ar.h / 2  # just captured: it can't be taken yet
        return enemy["x"], enemy["y"]  # take it, or escort the carrier

    def _bot_steer(self, g, goal, jumps=False):
        """The way to walk toward `goal` down the distance field. `jumps` (bots only; a right-click walk never jumps
        for you): the field includes the jump edges, and when the best way on from this tile is a jump, walk to the
        ledge on the tile's centre line and jump straight off it (J6: an O(1) read of this tile's edges)."""
        ar = self.arena
        gx, gy = ar.tile(clamp(goal[0], 1, ar.w - 1), clamp(goal[1], 1, ar.h - 1))
        if ar.hgt[gy][gx] is None:  # a goal on a wall: the open tile nearest it
            gx, gy = ar.open_near(gx, gy)
            goal = ((gx + 0.5) * TILE, (gy + 0.5) * TILE)
        f = ar.field((gx, gy), jumps)
        cx, cy = ar.tile(g.x, g.y)
        here = f[cy][cx]
        if here == 0:
            d = dist(g.x, g.y, *goal)
            return ((goal[0] - g.x) / d, (goal[1] - g.y) / d) if d > 12 else (0.0, 0.0)
        best, nxt = here, None
        lv = self.lv(g)
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < ar.cols and 0 <= ny < ar.rows and f[ny][nx] < best and ar.can_walk(lv, nx, ny):
                best, nxt = f[ny][nx], (nx, ny)
        if jumps and not g.air:
            walk = best + 1 if nxt else here + 1  # what walking on costs (ties walk: no cooldown spent)
            way, top = None, walk
            for edge in ar.jumps.get((cx, cy), ()):
                (tx, ty), _, k = edge
                if f[ty][tx] + k < top:  # strictly better than walking on: jump
                    way, top = edge, f[ty][tx] + k
            if way is not None:
                return self._bot_jump(g, cx, cy, way)
        if nxt is None:
            return 0.0, 0.0
        tx, ty = (nxt[0] + 0.5) * TILE, (nxt[1] + 0.5) * TILE
        # cut the corner a little: aim between the next tile's centre and the one after when it's straight on
        d = dist(g.x, g.y, tx, ty) or 1
        return (tx - g.x) / d, (ty - g.y) / d

    def _bot_jump(self, g, cx, cy, edge):
        """Walk to the ledge of tile (cx, cy) on its centre line (walking stops R short of a cliff down) and, once
        there, square to the edge and off cooldown, jump straight along the edge (its planned landing is kept in
        g.ai["jump"])."""
        dx, dy = edge[1]
        ox, oy = (cx + 0.5) * TILE, (cy + 0.5) * TILE
        along = (g.x - ox) * dx + (g.y - oy) * dy
        side = (g.x - ox) * -dy + (g.y - oy) * dx
        if along >= TILE / 2 - R - 3 and abs(side) <= 6:
            if g.jump_cd <= 0 and g.stuck <= 0:
                g.mx, g.my = float(dx), float(dy)
                self._jump(g)
                if g.air and g.ai is not None:
                    g.ai["jump"] = ((cx, cy), edge)
            return float(dx), float(dy)
        tx, ty = ox + dx * (TILE / 2 - R), oy + dy * (TILE / 2 - R)
        d = dist(g.x, g.y, tx, ty)
        if d < 1:
            return float(dx), float(dy)
        return (tx - g.x) / d, (ty - g.y) / d

    def _walkable_from(self, x, y):
        """`ok(x, y)` for Sightings.guess: points along a heading from (x, y), asked in order; a step onto a wall,
        out of the arena or up a cliff is blocked (down one is fine: they may have jumped)."""
        ar = self.arena
        st = {"tile": ar.tile(x, y), "lv": ar.level(x, y)}

        def ok(px, py):
            t = ar.tile(px, py)
            if t == st["tile"]:
                return True
            if st["lv"] is None or not ar.can_walk(st["lv"], *t, drop=True):
                return False
            st["tile"], st["lv"] = t, ar.hgt[t[1]][t[0]]
            return True
        return ok

    def _bot_look(self, g):
        """The enemies bot `g` perceives now, as a player in its seat would (fog + screen), remembered in g.ai["mem"]
        with their heading and what showed (carrying a flag, low health). Flag carriers first, then nearest."""
        mem = g.ai.setdefault("mem", Sightings(BOT_MEMORY))
        hw, up, down = BOT_SCREEN
        out = []
        for e in self.gunners.values():
            if e.team == g.team:
                continue
            if not e.alive:
                mem.drop(e.pid)
                continue
            dx, dy = e.x - g.x, e.y - g.y
            if abs(dx) <= hw and -up <= dy <= down and self._sees(g, e):
                mem.saw(e.pid, self.t, e.x, e.y, *self._heading(e),
                        carry=e.carry is not None, low=e.hp < 50)
                out.append(e)
        out.sort(key=lambda e: (e.carry is None, dist(g.x, g.y, e.x, e.y)))
        # reaction clocks: kept only while the enemy stays in sight, so at most one per enemy seat (CF6)
        first = g.ai["first"]
        g.ai["first"] = {e.pid: first.get(e.pid, self.t) for e in out[:self.TEAM_SEATS]}
        return out

    # ------------------------------------------------------------ sight and views
    def _sees(self, a, b):
        if a.team == b.team:
            return True
        if b.carry is not None:
            return True  # a flag carrier's flag shows them to everyone
        return self.arena.sees(a.x, a.y, self.sight_lv(a), b.x, b.y, self.sight_lv(b), revealed=b.firing < 1.0)

    def view(self, pid):
        me = self.gunners.get(pid)
        fog = me is not None

        # 88f19bce/FD1: a dead viewer keeps the living rules from where its body lies (x, y stay put until _spawn,
        # _kill clears `air`, so the sight level is the ground under the body); no separate sight path
        def seen_g(g):
            return not fog or g.team == me.team or self._sees(me, g) or g.carry is not None

        def near(x, y, tm=None):
            if not fog or tm == me.team:
                return True
            return dist(me.x, me.y, x, y) <= VIEW and not self.arena.wall_between(me.x, me.y, x, y)

        out = {
            "t": round(self.time_left), "sd": self.sudden, "score": self.score,
            # d09785f7: bodies stay in `p` (dead: 1, FD2 minimal keys) under the same fog until respawn
            "p": [self._pview(g) if g.alive else self._body(g) for g in self.gunners.values() if seen_g(g)],
            "pr": [[s["id"], r1(s["x"]), r1(s["y"]), r1(s["z"]), round(s["vx"]), round(s["vy"]), round(s["vz"]),
                    s["k"], s["tm"]] for s in self.shots if near(s["x"], s["y"], s["tm"])],
            "fl": [{"tm": f["team"], "st": f["state"], "x": r1(f["x"]), "y": r1(f["y"]),
                    "tm_left": round(f["timer"], 1),
                    # home but can't be stolen yet: seconds left (missing = it can)
                    **({"lk": math.ceil(f["lock"] * 10) / 10} if f["lock"] > 0 else {})} for f in self.flags],
            "pu": [{"x": p["x"], "y": p["y"], "k": p["k"]} for p in self.power],
            "m": [{"id": m["id"], "r": [r1(v) for v in m["rect"]], "hp": round(m["hp"]), "tm": m["tm"]}
                  for m in self.mantlets if near(*_rect_mid(m["rect"]), m["tm"])],
            "kg": [{"id": k["id"], "x": r1(k["x"]), "y": r1(k["y"]), "fuse": round(k["fuse"], 1), "tm": k["tm"]}
                   for k in self.kegs if near(k["x"], k["y"], k["tm"])],
            "br": [[b["x"], b["y"]] for b in self.barrels if b["timer"] <= 0],
            "board": [{"id": g.pid, "n": g.name, "tm": g.team, "k": g.kills, "d": g.deaths, "st": g.streak,
                       "c": g.caps, "a": int(g.alive), "f": int(g.carry is not None)} for g in self.gunners.values()],
        }
        if me:
            out["me"] = {"id": me.pid, "tm": me.team, "alive": me.alive, "rs": round(max(0.0, me.respawn), 1),
                         "hp": round(me.hp), "wd": round(me.ward), "coins": int(me.coins), "gun": me.gun,
                         "cd": round(me.cd, 1), "rl": round(me.rl, 2), "lock": round(me.lock, 1),
                         "burst": me.burst, "inv": me.inv, "base": self.in_base(me), "shop": self.can_shop(me),
                         "jump": JUMP_CD if me.air else round(me.jump_cd, 2),
                         "bf": {k: round(v) for k, v in me.buffs.items()}, "tar": me.stuck > 0 or me.slow > 0,
                         "heal": me.heal > 0, "k": me.kills, "d": me.deaths, "st": me.streak, "fl": me.carry}
        return out

    def _pview(self, g):
        p = {"id": g.pid, "n": g.name, "tm": g.team, "x": r1(g.x), "y": r1(g.y), "a": round(g.a, 2),
             "hp": round(g.hp), "wd": round(g.ward), "gun": g.gun, "st": g.streak,
             "fl": -1 if g.carry is None else g.carry, "sh": math.ceil(g.shield * 10),
             "bf": sorted(g.buffs), "tar": g.stuck > 0 or g.slow > 0, "f": g.firing < 0.25}
        jz = round(self.jz(g))
        if jz:  # J8: only in the air (a missing jz is 0 on the client)
            p["jz"] = jz
        return p

    @staticmethod
    def _body(g):
        """FD2: a body shows only who and where it fell (no hp, ward, gun, buffs, shield, flag or firing)."""
        return {"id": g.pid, "n": g.name, "tm": g.team, "x": r1(g.x), "y": r1(g.y), "a": round(g.a, 2), "dead": 1}

    def static(self):
        """Sent once per connection: the arena, the bases, and the guns and gadgets (tooltips come from here)."""
        ar = self.arena
        return {"arena": ar.name, "blurb": ARENAS[ar.name]["blurb"], "tile": TILE, "lh": LH, "wall_h": WALL_H,
                "grid": ar.grid, "w": ar.w, "h": ar.h, "bases": [list(p) for p in ar.flag], "base_r": BASE_R,
                "capture_r": CAPTURE_R, "view": VIEW, "teams": TEAM_NAMES,
                "guns": {k: {"name": v["name"], "role": v["role"], "desc": v["desc"], "kind": v["kind"], "reload": v["reload"],
                             "range": v["range"]} for k, v in GUNS.items()},
                "gadgets": {k: {"name": v["name"], "desc": v["desc"], "cost": v["cost"]} for k, v in GADGETS.items()},
                "slots": SLOTS, "swap_lock": SWAP_LOCK, "jump_cd": JUMP_CD}

    # ------------------------------------------------------------ end of game
    def summary(self):
        """The end-of-game statistics board (as the genre's): per player kills, deaths, captures, returns, best streak,
        shots, accuracy and favourite gun."""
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
            for g in self.gunners.values():
                if g.team != t:
                    continue
                fav = max(g.gun_kills, key=lambda k: g.gun_kills[k])
                rows.append({"n": g.name, "bot": g.pid in self.bots, "k": g.kills, "d": g.deaths, "c": g.caps,
                             "r": g.returns, "best": g.best, "shots": g.shots,
                             "acc": round(100 * g.hits / g.shots) if g.shots else 0,
                             "fav": (GUNS[fav]["name"] if fav in GUNS else "Gadgets") if g.gun_kills[fav] else "-"})
            rows.sort(key=lambda r: (-r["c"], -r["k"]))
            teams.append({"name": TEAM_NAMES[t], "won": won == t, "draw": won is None,
                          "note": f"{self.score[t]} captures", "players": rows})
        return {"teams": teams,
                "cols": [["k", "Kills"], ["d", "Deaths"], ["c", "Captures"], ["r", "Returns"], ["best", "Best streak"],
                         ["shots", "Shots"], ["acc", "Accuracy %"], ["fav", "Favourite gun"]]}


def _rect_mid(rect):
    x, y, w, h = rect
    return x + w / 2, y + h / 2


def _seg_rect_t(x1, y1, x2, y2, rect):
    """Where (0..1) the segment enters the rectangle, or None (Liang-Barsky)."""
    rx, ry, rw, rh = rect
    t0, t1 = 0.0, 1.0
    dx, dy = x2 - x1, y2 - y1
    for p, q in ((-dx, x1 - rx), (dx, rx + rw - x1), (-dy, y1 - ry), (dy, ry + rh - y1)):
        if p == 0:
            if q < 0:
                return None
        else:
            t = q / p
            if p < 0:
                t0 = max(t0, t)
            else:
                t1 = min(t1, t)
            if t0 > t1:
                return None
    return t0
