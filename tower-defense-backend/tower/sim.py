"""Server-authoritative Tower Defense simulation (docs/tower-defense-design.md).

Pure Python, no Django: Game(map, config).step(dt) advances one tick; commands (move / place / upgrade / sell /
pause) come from the player's socket; snapshot() is what the player and every watcher render.
"""
from __future__ import annotations

import json
import math
import random
from dataclasses import dataclass, field
from pathlib import Path as FsPath

from .geometry import Path, dist, dist_to_polyline

DATA = FsPath(__file__).resolve().parent / "data"


def load_map() -> dict:
    return json.loads((DATA / "map.json").read_text())


def load_config() -> dict:
    return json.loads((DATA / "game.json").read_text())


# Who gets credit for each kind of damage in the game-over summary.
DAMAGE_SOURCE = {"bullet": "machine_gun", "beam": "laser", "fire": "flamethrower", "burn": "flamethrower",
                 "shell": "cannon", "rocket": "rocket", "ice": "ice", "slime": "slime", "corrode": "slime",
                 "plague": "plague", "tesla": "tesla", "shatter": "ice"}


def _tower_stats() -> dict:
    return {"built": 0, "bestLevel": 1, "gold": 0, "damage": 0.0, "armorBlocked": 0.0, "dodged": 0, "beamLost": 0.0}


def _monster_stats() -> dict:
    return {"killed": 0, "through": 0, "lives": 0}


# Discrete hits: armor blunts each one, and a fast Runner can dodge it. Continuous damage (beam, fire, dots, plague) goes through armor.
HIT_KINDS = {"bullet", "ice", "slime", "shell", "rocket", "tesla"}
# Evasion (owner, 2026-11-29): moving fast lets a monster dodge precise single-target hits (bullets; a laser beam
# can't stay on it, so it loses some damage). Slowed monsters dodge less, in proportion to their speed. Area effects
# never miss: blasts, lightning chains, fire, oil, slime, plague, damage over time. Ice and slime bolts always land:
# slowing is the intended answer to fast monsters.
DEFAULT_DODGES = ("bullet",)
ARMOR_MIN_THROUGH = 0.15  # even a tiny bullet scratches a little

# Status bits in snapshots (the client tints / decorates monsters with them).
SLOWED, CHILLED, FROZEN, BURNING, CORRODED, PLAGUED, OILED, MARKED = (1 << i for i in range(8))


class CommandError(Exception):
    """A player command that isn't allowed; the message is shown to the player."""


@dataclass
class Monster:
    id: int
    kind: str
    s: float
    lat: float
    lane: float
    hp: float
    max_hp: float
    gold: int
    speed: float
    radius: float
    armor: float = 0.0  # flat reduction per discrete hit (bullets, shells, bolts...); beams, fire and toxins ignore it
    evasion: float = 0.0  # chance a bullet misses while it runs at full speed (any slow, chill or freeze cancels it)
    evasion_beam: float = 0.0  # damage a laser beam loses while it runs at full speed
    dodges: tuple = DEFAULT_DODGES  # which hit kinds the evasion applies to
    x: float = 0.0
    z: float = 0.0
    slow_until: float = 0.0
    slow_factor: float = 1.0
    chill_until: float = 0.0
    chill_factor: float = 1.0
    chill_hits: list = field(default_factory=list)
    frozen_until: float = 0.0
    frozen_level: int = 0  # level of the ice tower that froze it (level 10+: it shatters when it dies)
    freeze_immune_until: float = 0.0
    oiled_until: float = 0.0
    oil_slow: float = 1.0
    oil_level: int = 1  # level of the oil tower whose puddle it walked through (sets how hot it burns)
    burn_oil_share: float = 0.0  # share of its burn that's thanks to oil (credited to oil in the summary)
    marked_until: float = 0.0
    marked_bonus: float = 0.0
    dots: dict = field(default_factory=dict)  # name -> [dps, until]
    plague: list | None = None  # [dps, until, potency, next_spread]
    alive: bool = True

    def frozen(self, t):
        return t < self.frozen_until

    def oiled(self, t):
        return t < self.oiled_until

    def speed_factor(self, t) -> float:
        if self.frozen(t):
            return 0.0
        f = 1.0
        if t < self.slow_until:
            f = min(f, self.slow_factor)
        if t < self.chill_until:
            f = min(f, self.chill_factor)
        if self.oiled(t):
            f = min(f, self.oil_slow)
        return f

    def status(self, t) -> int:
        bits = 0
        if t < self.slow_until:
            bits |= SLOWED
        if t < self.chill_until:
            bits |= CHILLED
        if self.frozen(t):
            bits |= FROZEN
        if self.dots.get("burn", [0, 0])[1] > t:
            bits |= BURNING
        if self.dots.get("corrode", [0, 0])[1] > t:
            bits |= CORRODED
        if self.plague and self.plague[1] > t:
            bits |= PLAGUED
        if self.oiled(t):
            bits |= OILED
        if t < self.marked_until:
            bits |= MARKED
        return bits


@dataclass
class Tower:
    id: int
    type: str
    x: float
    z: float
    level: int = 1
    spent: int = 0
    cooldown: float = 0.0
    aim: float = 0.0
    target: int | None = None
    ramp: float = 0.0  # laser heat on the same target
    phase: float = 0.0  # flamethrower duty cycle clock
    firing: bool = False
    # From level 5 a tower has 2 (level 10: 4) weapons that aim and fire on their own, each with its own priority.
    weapons: list = field(default_factory=list)  # [{"cd", "aim", "target"}]
    priority: str | None = None  # the player's choice (owner); None = the default (first; weapons mixed)


HOMING_CATCHUP = 1.5  # a homing shot flies at least this many times its target's current speed


@dataclass
class Projectile:
    id: int
    kind: str
    tower: int
    x: float
    z: float
    tx: float
    tz: float
    target: int | None
    speed: float
    damage: float
    level: int


@dataclass
class Puddle:
    id: int
    x: float
    z: float
    r: float
    until: float
    tower: int
    level: int = 1
    fire: list | None = None  # set alight by a flamethrower: [burn dps, burn seconds] for everything inside


class Game:
    def __init__(self, game_map: dict | None = None, config: dict | None = None, player_name: str = "Player"):
        self.map = game_map or load_map()
        self.cfg = config or load_config()
        self.rules = self.cfg["rules"]
        self.path = Path(self.map["path"]["points"])
        self.path_half = self.map["path"]["halfWidth"]
        self.player_name = player_name
        self.t = 0.0  # running time (excludes pauses): "time survived"
        self.lives = self.rules["startingLives"]
        self.gold = self.rules["startingGold"]
        self.level = 1
        self.phase = "countdown"  # countdown | wave | over
        self.countdown = float(self.rules["firstCountdown"])
        self.paused_by_player = False
        self.paused_by_disconnect = False
        # the player's page is still loading the game (models, textures): nothing runs until it says `loaded`, at most
        # LOADING_SECONDS (owner 2026-12-20: "no one starts until everyone has finished loading", every game)
        self.paused_by_loading = False
        self.loading_since: float | None = None
        self.speed = 1  # fast forward (owner): 1, 2 or 4 game steps per tick; each step is the same, so the game is too
        self.debug: dict | None = None  # debug start (owner): {"level", "gold"}; such games aren't saved for analytics
        self.result: str | None = None
        # For the game-over summary (what to do better next time).
        self.stats = {"damage": 0.0, "goldEarned": 0, "monsters": {}, "towers": {}, "waves": {}}
        # How the player played (owner: production analytics to balance for real play styles; tower/models.py Play).
        self.playlog: list[dict] = []
        self._wave_damage0: dict[str, float] = {}  # damage per tower type when the wave started
        self.coach: list[str] = []  # game-over advice from tower/coach.py (filled in by the consumer after game over)
        self.monsters: dict[int, Monster] = {}
        self.towers: dict[int, Tower] = {}
        self.projectiles: dict[int, Projectile] = {}
        self.puddles: dict[int, Puddle] = {}
        self.queue: list = []  # monsters still to spawn this wave, latest first: [offset s, wait s, monster_id, mods]
        self.spawn_timer = 0.0  # seconds until the next monster in the queue spawns
        self.events: list = []  # since the last snapshot
        self.beams: list = []  # this tick: [tower_id, [monster ids]]
        self._next_id = 1
        self.rng = random.Random(self.rules.get("seed", 1))  # dodges; seeded so tests repeat
        self._lane_seed = 0
        ch = self.cfg["character"]
        spawn = self.map["spawn"]
        castle = self.map["castle"]
        self.player_dir = (0.0, 0.0)
        self.build_order: tuple[str, float, float] | None = None  # walk to a spot, then build there
        self.player_speed, self.player_radius = ch["speed"], ch["radius"]
        self.spawn_point = spawn
        self.player = self._start_spot(castle)

    # ------------------------------------------------------------------------------------ helpers
    def _id(self) -> int:
        self._next_id += 1
        return self._next_id

    @property
    def paused(self) -> bool:
        return self.paused_by_player or self.paused_by_disconnect or self.paused_by_loading

    LOADING_SECONDS = 60.0

    def hold_for_loading(self, now: float) -> None:
        """A new game waits for the player's page to load it (the first countdown hasn't moved yet)."""
        if self.phase != "over" and not self.playlog:
            self.paused_by_loading, self.loading_since = True, now

    def loaded(self) -> None:
        self.paused_by_loading, self.loading_since = False, None

    def loading_timed_out(self, now: float) -> bool:
        """A page stuck loading doesn't hold the game forever: it starts after LOADING_SECONDS anyway."""
        return self.paused_by_loading and self.loading_since is not None and now - self.loading_since >= self.LOADING_SECONDS

    @property
    def endless(self) -> bool:
        return self.level >= self.rules["endlessLevel"]

    def level_config(self, n: int) -> dict:
        levels = self.cfg["levels"]
        return levels[min(n, len(levels)) - 1]

    def wave_size(self, n: int) -> int:
        return sum(e.get("count", 1) for e in self.level_config(n)["monsters"])

    def tower_cfg(self, ttype: str) -> dict:
        return self.cfg["towers"][ttype]

    def _upgrade(self, ttype: str) -> dict:
        return {**self.cfg["upgrade"], **self.tower_cfg(ttype).get("upgrade", {})}

    def upgrade_cost(self, tower: Tower) -> int | None:
        """Gold to go from tower.level to tower.level + 1, or None at the max level."""
        u = self._upgrade(tower.type)
        if u.get("maxLevel") and tower.level >= u["maxLevel"]:
            return None
        override = self.tower_cfg(tower.type).get("levels", {}).get(str(tower.level + 1), {})
        if "cost" in override:
            return int(override["cost"])
        raw = self.tower_cfg(tower.type)["cost"] * u["costGrowth"] ** (tower.level - 1)  # 1 -> 2 costs one more tower
        step = u.get("roundTo") or 1
        return int(round(raw / step) * step)

    def level_power(self, ttype: str, level: int) -> float:
        """Damage multiplier at a level (owner, 2026-11-29: a few upgraded towers beat many basic ones). It equals the
        gold put into the tower in units of its price (what the same gold buys in level-1 towers), times a premium
        of valuePerLevel per level, so upgrading is always the better deal and more so the higher it goes."""
        u = self._upgrade(ttype)
        g = u["costGrowth"]
        spent = 1 + sum(g ** k for k in range(level - 1))
        return spent * (1 + u["valuePerLevel"] * (level - 1))

    def twins(self, ttype: str, level: int) -> int:
        """Owner: level 5 doubles a tower (two barrels, two flames...), level 10 doubles it again: 1, 2 or 4."""
        return 2 ** sum(1 for at in self._upgrade(ttype).get("doubleAt", [5, 10]) if level >= at)

    # Towers that double by putting out twice the stream (dps); the rest fire twice as often.
    STREAM_ATTACKS = ("flame",)  # the laser doubles differently: it pierces (beam_pierce)
    # Who each weapon of a multi-weapon tower shoots at (owner): the 1st the monster closest to the castle, the 2nd the
    # one closest to the tower, then the strongest, then the weakest.
    PRIORITIES = ("first", "closest", "strongest", "weakest")
    # What the player can pick per tower (owner, 2026-11-30): first/last along the road, closest/furthest from the tower,
    # strongest/weakest. The default (None) is unchanged, so tuning (which uses the default) is unaffected.
    CHOOSABLE = ("first", "last", "closest", "furthest", "strongest", "weakest")
    WEAPON_ATTACKS = ("hitscan", "shell", "rocket", "ice", "slime", "plague", "tesla", "oil", "flame")

    def pick(self, tower: "Tower", targets: list, priority: str):
        if not targets:
            return None
        if priority == "closest":
            return min(targets, key=lambda m: dist((m.x, m.z), (tower.x, tower.z)))
        if priority == "furthest":
            return max(targets, key=lambda m: dist((m.x, m.z), (tower.x, tower.z)))
        if priority == "last":
            return min(targets, key=lambda m: m.s)
        if priority == "strongest":
            return max(targets, key=lambda m: (m.hp, m.s))
        if priority == "weakest":
            return min(targets, key=lambda m: (m.hp, -m.s))
        return max(targets, key=lambda m: m.s)

    def beam_pierce(self, level: int) -> int | None:
        """Owner: the laser goes through 1 enemy at level 5 and through all of them at level 10 (None = all)."""
        k = self.twins("laser", level)
        return 0 if k == 1 else 1 if k == 2 else None

    def _ignite(self, m: Monster, dps: float, secs: float, oil_mult: float = 1.0):
        cur = m.dots.get("burn")
        if not cur or cur[1] < self.t + secs or cur[0] < dps:
            m.dots["burn"] = [max(dps, cur[0] if cur and cur[1] > self.t else 0), self.t + secs]
            m.burn_oil_share = 1 - 1 / oil_mult

    def _oil_aim(self, tower: Tower, m: Monster, rng: float) -> tuple[float, float]:
        """Where the slick lands: about 1 s ahead of the monster along the road, but never outside the tower's range
        (fast monsters on a winding road would otherwise put it far away)."""
        lead = m.speed * m.speed_factor(self.t) * 1.0
        steps = 12
        for k in range(steps, -1, -1):
            s_ahead = min(self.path.length, m.s + lead * k / steps)
            px, pz = self.path.point(s_ahead)
            if dist((tower.x, tower.z), (px, pz)) <= rng:
                return px, pz
        d = dist((tower.x, tower.z), (m.x, m.z)) or 1.0  # at the edge: the nearest point of the range circle
        k = min(1.0, rng / d)
        return tower.x + (m.x - tower.x) * k, tower.z + (m.z - tower.z) * k

    def oil_ignite(self, level: int) -> tuple[float, float]:
        """Oil (owner, 2026-11-29): fire on an oily monster multiplies the fire's burn damage over time and makes it
        last longer; both grow with the oil tower's level. Returns (burn multiplier, burn seconds)."""
        c = self.tower_cfg("oil")
        k = level - 1
        return c["igniteMultiplier"] + c["igniteMultiplierPerLevel"] * k, c["igniteSeconds"] + c["igniteSecondsPerLevel"] * k

    def oil_puddle_radius(self, level: int) -> float:
        c = self.tower_cfg("oil")
        return c["puddleRadius"] + c["puddleRadiusPerLevel"] * (level - 1)

    def _ice_progress(self, level: int) -> float:
        top = self.tower_cfg("ice").get("growthLevel") or self._upgrade("ice").get("maxLevel") or 1
        return 0.0 if top <= 1 else min(1.0, (level - 1) / (top - 1))

    def ice_splash(self, level: int) -> float:
        """Frost burst radius: `splash` at level 1 (reaches the next monster in line), `splashMax` at max level."""
        c = self.tower_cfg("ice")
        return c["splash"] + (c.get("splashMax", c["splash"]) - c["splash"]) * self._ice_progress(level)

    def chill_seconds(self, level: int) -> float:
        """How long an ice hit slows: chillSeconds at level 1, growing to chillSecondsMax at the ice tower's max level."""
        c = self.tower_cfg("ice")
        return c["chillSeconds"] + (c.get("chillSecondsMax", c["chillSeconds"]) - c["chillSeconds"]) * self._ice_progress(level)

    def sell_value(self, tower: Tower) -> int:
        return int(math.floor(tower.spent * self.rules["sellRefund"]))

    def _stat(self, tower: Tower, key: str, buff: tuple = (0.0, 0.0)) -> float:
        c = self.tower_cfg(tower.type)
        override = c.get("levels", {}).get(str(tower.level), {})
        if key in override:
            return float(override[key])
        u = self._upgrade(tower.type)
        base = float(c[key])
        if key == "range":
            return base * (1 + u["rangePerLevel"] * (tower.level - 1)) * (1 + buff[1])
        if key in ("damage", "dps", "dotDps", "burnDps"):
            v = base * self.level_power(tower.type, tower.level) * (1 + buff[0])
            if key in ("dps", "burnDps") and c.get("attack") in self.STREAM_ATTACKS:
                v *= self.twins(tower.type, tower.level)
            return v
        if key == "interval" and c.get("attack") not in self.STREAM_ATTACKS + ("marker",):
            return base / self.twins(tower.type, tower.level)
        return base

    def _buffs(self) -> dict:
        """Beacon auras: tower id -> (damage bonus, range bonus). Beacons don't stack: the strongest counts."""
        beacons = [b for b in self.towers.values() if b.type == "beacon"]
        out: dict = {}
        for b in beacons:
            c = self.tower_cfg("beacon")
            r = self._stat(b, "range")
            extra = c["bonusPerLevel"] * (b.level - 1)
            k = self.twins("beacon", b.level)
            for t in self.towers.values():
                if t.type == "beacon" or dist((t.x, t.z), (b.x, b.z)) > r:
                    continue
                d0, r0 = out.get(t.id, (0.0, 0.0))
                out[t.id] = (max(d0, (c["damageBonus"] + extra) * k), max(r0, c["rangeBonus"] * k))
        return out

    def _start_spot(self, castle: dict) -> list:
        """Start beside the castle on open ground where a tower can be built right away."""
        cheapest = min(self.cfg["towers"], key=lambda k: self.cfg["towers"][k]["cost"])
        gold, self.gold = self.gold, 10 ** 9
        try:
            for r in range(int(castle["r"]) + 8, 120, 3):
                for k in range(36):
                    a = -math.pi / 2 + (k // 2) * (math.tau / 36) * (1 if k % 2 else -1)
                    self.player = [castle["x"] + math.cos(a) * r, castle["z"] + math.sin(a) * r]
                    if self.placement_error(cheapest, *self.player) is None:
                        return [round(self.player[0], 2), round(self.player[1], 2)]
            return [castle["x"], castle["z"] - castle["r"] - 10]
        finally:
            self.gold = gold

    # ------------------------------------------------------------------------------- placement
    def placement_error(self, ttype: str, x: float, z: float, reach: bool = True) -> str | None:
        if ttype not in self.cfg["towers"]:
            return "Unknown tower."
        c = self.tower_cfg(ttype)
        r = c["radius"]
        b = self.map["bounds"]
        if not (b["minX"] + r <= x <= b["maxX"] - r and b["minZ"] + r <= z <= b["maxZ"] - r):
            return "That's off the map."
        p = (x, z)
        if dist_to_polyline(p, self.map["path"]["points"]) < self.path_half + r:
            return "Towers can't go on the path."
        river = self.map["river"]
        if dist_to_polyline(p, river["points"]) < river["halfWidth"] + r:
            return "Towers can't go in the water."
        for lx, lz, lr in self.map["lakes"]:
            if dist(p, (lx, lz)) < lr + r:
                return "Towers can't go in the water."
        castle = self.map["castle"]
        if dist(p, (castle["x"], castle["z"])) < castle["r"] + r:
            return "Towers can't go on the castle."
        if dist(p, (self.spawn_point["x"], self.spawn_point["z"])) < 10 + r:
            return "Too close to the monster gate."
        for tx, tz, tr, *_ in self.map["trees"]:
            if dist(p, (tx, tz)) < tr + r:
                return "A tree is in the way."
        for rx, rz, rr in self.map["rocks"]:
            if dist(p, (rx, rz)) < rr + r:
                return "A rock is in the way."
        for t in self.towers.values():
            if dist(p, (t.x, t.z)) < self.tower_cfg(t.type)["radius"] + r:
                return "Towers can't overlap."
        if reach and dist(p, tuple(self.player)) > r + self.player_radius:
            return "Walk closer to build there."
        if self.gold < c["cost"]:
            return "Not enough gold."
        return None

    # -------------------------------------------------------------------------------- commands
    def _require_running(self):
        if self.phase == "over":
            raise CommandError("The game is over.")
        if self.paused:
            raise CommandError("The game is paused.")

    def set_input(self, dx: float, dz: float) -> None:
        n = math.hypot(dx, dz)
        self.player_dir = (0.0, 0.0) if n < 1e-6 else (dx / n, dz / n)
        if n >= 1e-6:
            self.build_order = None  # steering by hand cancels a walk-to-build

    def place(self, ttype: str, x: float, z: float) -> Tower | None:
        """Build now if the character touches the spot; otherwise walk there and build on arrival (returns None)."""
        self._require_running()
        err = self.placement_error(ttype, x, z)
        if err == "Walk closer to build there." and self.placement_error(ttype, x, z, reach=False) is None:
            self.build_order = (ttype, float(x), float(z))
            self.player_dir = (0.0, 0.0)
            return None
        if err:
            raise CommandError(err)
        return self._build(ttype, x, z)

    def _wave_damage(self) -> dict:
        """Damage per tower type during this wave (how well each part of the build worked)."""
        out = {k: round(v["damage"] - self._wave_damage0.get(k, 0.0)) for k, v in self.stats["towers"].items()}
        return {k: v for k, v in out.items() if v > 0}

    def _note(self, do: str, **fields) -> None:
        self.playlog.append({"do": do, "level": self.level, "phase": self.phase, "t": round(self.t, 1), **fields})

    def _build(self, ttype: str, x: float, z: float) -> Tower:
        cost = self.tower_cfg(ttype)["cost"]
        self.gold -= cost
        t = Tower(self._id(), ttype, round(x, 2), round(z, 2), spent=cost)
        self.towers[t.id] = t
        self._note("build", tower=ttype, id=t.id, x=t.x, z=t.z, gold=self.gold)
        st = self.stats["towers"].setdefault(ttype, _tower_stats())
        st["built"] += 1
        st["gold"] += cost
        self.events.append(["built", t.id])
        return t

    def upgrade(self, tower_id: int) -> Tower:
        self._require_running()
        t = self.towers.get(tower_id)
        if not t:
            raise CommandError("That tower is gone.")
        cost = self.upgrade_cost(t)
        if cost is None:
            raise CommandError("That tower is at its max level.")
        if self.gold < cost:
            raise CommandError("Not enough gold.")
        self.gold -= cost
        t.level += 1
        t.spent += cost
        self._note("upgrade", tower=t.type, id=t.id, to=t.level, gold=self.gold)
        st = self.stats["towers"].setdefault(t.type, _tower_stats())
        st["gold"] += cost
        st["bestLevel"] = max(st["bestLevel"], t.level)
        self.events.append(["upgraded", t.id, t.level])
        return t

    def set_priority(self, tower_id: int, priority: str | None) -> None:
        """The player picks what a tower shoots at first (None or "default" = the default)."""
        t = self.towers.get(tower_id)
        if not t:
            raise CommandError("That tower is gone.")
        if priority in (None, "default"):
            t.priority = None
        elif priority in self.CHOOSABLE:
            t.priority = priority
        else:
            raise CommandError("Unknown priority.")
        self._note("priority", tower=t.type, id=t.id, to=t.priority)

    def sell(self, tower_id: int) -> int:
        self._require_running()
        t = self.towers.pop(tower_id, None)
        if not t:
            raise CommandError("That tower is gone.")
        value = self.sell_value(t)
        self.gold += value
        self._note("sell", tower=t.type, id=t.id, levelOf=t.level, gold=self.gold)
        self.events.append(["sold", t.id, t.x, t.z, value])
        return value

    def set_paused(self, paused: bool) -> None:
        if self.phase != "over":
            self.paused_by_player = bool(paused)

    SPEEDS = (1, 2, 4)

    @property
    def can_debug(self) -> bool:
        """The debug start is open until the first wave starts."""
        return self.phase == "countdown" and not any(e["do"] == "wave" for e in self.playlog)

    def set_speed(self, speed: int) -> None:
        """Fast forward: the loop runs `speed` normal steps per tick (tower/consumers.py advance())."""
        if speed not in self.SPEEDS:
            raise CommandError("Speed must be 1, 2 or 4.")
        if speed != self.speed:
            self._note("speed", speed=speed)
        self.speed = speed

    def debug_start(self, level: int, gold: int) -> None:
        """Debug menu (owner: see late-game content without playing 20 minutes): start at `level` with `gold`.
        Only before the first wave; the countdown starts over."""
        self._require_running()
        if not self.can_debug:
            raise CommandError("The debug start is only possible before the first wave.")
        if not 1 <= level <= self.rules["endlessLevel"]:
            raise CommandError(f"Starting level must be 1 to {self.rules['endlessLevel']}.")
        if not 0 <= gold <= 10 ** 9:
            raise CommandError("Starting gold must be 0 to 1,000,000,000.")
        self.level, self.gold = int(level), int(gold)
        self.debug = {"level": self.level, "gold": self.gold}
        self.countdown = float(self.rules["firstCountdown"])
        self._note("debug", gold=self.gold)
        self.events.append(["debug", self.level, self.gold])

    def start_now(self) -> None:
        """Skip the rest of the countdown: the next wave starts on the next tick."""
        if self.paused:
            raise CommandError("The game is paused.")
        if self.phase != "countdown":
            raise CommandError("A wave is already on.")
        self._note("start_now", skipped=round(self.countdown, 1))
        self.countdown = 0.0

    # ------------------------------------------------------------------------------------ waves
    def _start_wave(self):
        conf = self.level_config(self.level)
        self.queue = self.wave_queue(conf)
        self.queue.reverse()  # pop() from the end = first entry first
        self.spawn_timer = self.queue[-1][1] if self.queue else 0.0
        self._wave_damage0 = {k: v["damage"] for k, v in self.stats["towers"].items()}
        self._note("wave", gold=self.gold, lives=self.lives,
                   towers=[[t.type, t.level, t.x, t.z, t.spent] for t in self.towers.values()])
        self.phase = "wave"
        self.events.append(["wave", self.level, conf.get("title"), conf.get("hint")])

    @staticmethod
    def wave_queue(conf: dict) -> list:
        """Every monster of the wave with its spawn offset (seconds after the wave starts), earliest first:
        [[offset, wait, monster_id, mods], ...]; wait = seconds after the monster before it (the sim counts these
        down, so the default schedule spawns on exactly the ticks it always has).

        A group may give its own "offsets" (one per monster, e.g. bosses spread out). The other groups share the
        default schedule: the first of them is the main body, the rest are spread evenly through it, and they come
        one every spawnInterval seconds from the start of the wave."""
        interval = float(conf.get("spawnInterval", 0.5))  # the swarm comes at 10 a second
        timed, slots = [], []
        for k, e in enumerate(conf["monsters"]):
            n = int(e.get("count", 1))
            entry = [e["monster"], e.get("mods", {})]
            if "offsets" in e:
                offsets = [float(o) for o in e["offsets"]]
                if len(offsets) != n or any(o < 0 for o in offsets):
                    raise ValueError(f"{e['monster']}: offsets must be {n} values >= 0")
                timed += [(o, k, False, entry) for o in offsets]
                continue
            main = not slots  # the first group on the default schedule
            for i in range(n):
                pos = i / n if main else (i + 0.5) / n
                slots.append((pos, k, entry))
        slots.sort(key=lambda s: (s[0], s[1]))
        timed += [(i * interval, k, True, entry) for i, (_, k, entry) in enumerate(slots)]
        timed.sort(key=lambda s: (s[0], s[1]))
        out, prev = [], None
        for o, _, default, entry in timed:
            wait = o if prev is None else interval if default and prev[1] else o - prev[0]
            out.append([o, wait] + entry)
            prev = (o, default)
        return out

    def _spawn_monster(self, kind: str, mods: dict, max_hp: float | None = None, gold: int | None = None):
        mc = self.cfg["monsters"][kind]
        hp = max_hp if max_hp is not None else mc["health"] * mods.get("health", 1.0)
        lane_room = self.path_half - mc["radius"]
        self._lane_seed += 1
        lane = math.sin(self._lane_seed * 2.399963) * lane_room * 0.7  # golden-angle spread across the path
        m = Monster(self._id(), kind, 0.0, lane, lane, hp, hp, int(gold if gold is not None else mods.get("gold", mc["gold"])),
                    mc["speed"] * mods.get("speed", 1.0), mc["radius"],
                    # armorShare: each hit loses that share of the monster's max health, so armor keeps its bite
                    # as towers are upgraded (owner: bullets barely scratch a Brute, at any level)
                    armor=(mc.get("armor", 0.0) + mc.get("armorShare", 0.0) * hp) * mods.get("armor", 1.0),
                    evasion=mc.get("evasion", 0.0),
                    evasion_beam=mc.get("beamEvasion", 0.0),
                    dodges=tuple(mc.get("dodges", DEFAULT_DODGES)))
        m.x, m.z = self.path.at(0.0, lane)
        self.monsters[m.id] = m
        return m

    # ------------------------------------------------------------------------------------- damage
    def hurt(self, m: Monster, amount: float, kind: str, dot: str | None = None) -> None:
        if not m.alive or amount <= 0:
            return
        source = DAMAGE_SOURCE.get(dot or kind, kind)
        st = self.stats["towers"].setdefault(source, _tower_stats())
        if m.armor and kind in HIT_KINDS:
            through = max(amount * ARMOR_MIN_THROUGH, amount - m.armor)
            st["armorBlocked"] += amount - through
            amount = through
        speed = m.speed_factor(self.t)
        if m.evasion and speed > 0:
            # Evasion scales with how fast it's moving (owner): half speed dodges half as often, frozen never.
            evasion = m.evasion * min(1.0, speed)
            if kind in m.dodges:  # one hit: it either lands or misses
                if self.rng.random() < evasion:
                    self.events.append(["miss", m.id, round(m.x, 1), round(m.z, 1)])
                    st["dodged"] += 1
                    return
            elif kind == "beam" and m.evasion_beam:  # a beam can't miss, but it can't stay on target either
                lost = amount * m.evasion_beam * min(1.0, speed)
                st["beamLost"] += lost
                amount -= lost
        mult = 1.0
        if self.t < m.marked_until:
            mult += m.marked_bonus
        if kind in ("shell", "rocket") and m.frozen(self.t):
            mult *= 2.0  # shatter
            m.frozen_until = self.t
        oil_mult = 1.0
        if kind == "fire" and m.oiled(self.t):
            oil_mult = 1 + self.tower_cfg("oil")["fireBonus"]
            mult *= oil_mult
        dealt = min(amount * mult, max(0.0, m.hp))  # overkill doesn't count
        m.hp -= amount * mult
        # Credit: oil and marker get the extra damage they caused; the rest goes to the tower type that did it.
        oil = dealt * (1 - 1 / oil_mult) + (dealt / oil_mult * m.burn_oil_share if dot == "burn" else 0.0)
        rest = dealt - oil
        marker = rest * (m.marked_bonus / (1 + m.marked_bonus)) if self.t < m.marked_until else 0.0
        st["damage"] += rest - marker
        if oil:
            self.stats["towers"].setdefault("oil", _tower_stats())["damage"] += oil
        if marker:
            self.stats["towers"].setdefault("marker", _tower_stats())["damage"] += marker
        self.stats["damage"] += dealt
        if m.hp <= 0:
            self._kill(m)

    def shatter_share(self, level: int) -> float:
        """Share of a frozen monster's max health that explodes onto its neighbours when it dies (0 below level 10)."""
        c = self.tower_cfg("ice")
        at = c.get("shatterAtLevel", 10)
        return 0.0 if level < at else c["shatterShare"] + c["shatterSharePerLevel"] * (level - at)

    def _kill(self, m: Monster) -> None:
        m.alive = False
        self.monsters.pop(m.id, None)
        share = self.shatter_share(m.frozen_level) if m.frozen_until >= self.t else 0.0
        if share > 0:  # owner: at level 10 frozen monsters explode when they die (the ice credits the damage)
            r = self.tower_cfg("ice")["shatterRadius"]
            self.events.append(["shatter", round(m.x, 1), round(m.z, 1), r])
            for o in list(self.monsters.values()):
                if dist((o.x, o.z), (m.x, m.z)) <= r + o.radius:
                    self.hurt(o, m.max_hp * share, "shatter")
        self.gold += m.gold
        self.events.append(["kill", m.id, round(m.x, 1), round(m.z, 1), m.gold])
        self.stats["monsters"].setdefault(m.kind, _monster_stats())["killed"] += 1
        self.stats["goldEarned"] += m.gold
        if self.endless and self.phase == "wave":
            twin = self._spawn_monster(m.kind, {}, max_hp=m.max_hp * self.rules["endlessRespawnHealth"], gold=m.gold)
            twin.speed, twin.armor = m.speed, m.armor

    # --------------------------------------------------------------------------------------- tick
    def step(self, dt: float) -> None:
        self.beams = []
        if self.phase == "over" or self.paused:
            return
        self.t += dt
        self._move_player(dt)
        if self.phase == "countdown":
            self.countdown -= dt
            if self.countdown <= 0:
                self.countdown = 0.0
                self._start_wave()
        if self.phase == "wave":
            self._spawn(dt)
        self._move_monsters(dt)
        self._effects(dt)
        buffs = self._buffs()
        for tower in list(self.towers.values()):
            self._tower(tower, dt, buffs.get(tower.id, (0.0, 0.0)))
        self._projectiles(dt)
        self._puddles()
        if self.phase == "wave" and not self.queue and not self.monsters and not self.endless:
            bonus = int(self.level_config(self.level).get("clearBonus", 0))  # survival payout (owner: 100 x level)
            self.gold += bonus
            self._note("cleared", lives=self.lives, leaks=self.stats["waves"].get(str(self.level), {}),
                       damage=self._wave_damage())
            self.level += 1
            self.phase = "countdown"
            self.countdown = float(self.rules["betweenWaves"])
            self.events.append(["cleared", self.level - 1, bonus])

    def _move_player(self, dt):
        dx, dz = self.player_dir
        if self.build_order and not (dx or dz):
            ttype, bx, bz = self.build_order
            reach = self.tower_cfg(ttype)["radius"] + self.player_radius - 0.25
            gap = dist((bx, bz), tuple(self.player)) - reach
            if gap > 0:
                step = min(gap, self.player_speed * dt)
                ux, uz = bx - self.player[0], bz - self.player[1]
                n = math.hypot(ux, uz)
                self.player[0] += ux / n * step
                self.player[1] += uz / n * step
            if gap <= self.player_speed * dt:
                self.build_order = None
                err = self.placement_error(ttype, bx, bz)
                if err:
                    self.events.append(["refused", err])
                else:
                    self._build(ttype, bx, bz)
            return
        if dx or dz:
            b, r = self.map["bounds"], self.player_radius
            self.player[0] = max(b["minX"] + r, min(b["maxX"] - r, self.player[0] + dx * self.player_speed * dt))
            self.player[1] = max(b["minZ"] + r, min(b["maxZ"] - r, self.player[1] + dz * self.player_speed * dt))

    def _spawn(self, dt):
        if not self.queue:
            return
        self.spawn_timer -= dt
        while self.queue and self.spawn_timer <= 0:
            _, _, kind, mods = self.queue.pop()
            self._spawn_monster(kind, mods)
            if self.queue:
                self.spawn_timer += self.queue[-1][1]

    def _move_monsters(self, dt):
        t = self.t
        for m in self.monsters.values():
            m.s += m.speed * m.speed_factor(t) * dt
            m.lat += (m.lane - m.lat) * min(1.0, dt * 0.8)  # drift back to its lane
        # Overtaking: monsters that touch slide sideways around each other (never block).
        ordered = sorted(self.monsters.values(), key=lambda m: m.s)
        for i, a in enumerate(ordered):
            for b in ordered[i + 1:]:
                if b.s - a.s > a.radius + b.radius:
                    break
                gap = a.radius + b.radius
                dlat = b.lat - a.lat
                ds = b.s - a.s
                if ds * ds + dlat * dlat >= gap * gap:
                    continue
                push = (gap - math.hypot(ds, dlat)) * 0.5 + 0.05
                sign = 1.0 if (dlat > 0 or (dlat == 0 and b.id > a.id)) else -1.0
                a.lat -= push * sign
                b.lat += push * sign
        for m in list(self.monsters.values()):
            room = self.path_half - m.radius
            m.lat = max(-room, min(room, m.lat))
            if m.s >= self.path.length:
                self.monsters.pop(m.id, None)
                cost = int(self.cfg["monsters"][m.kind].get("lives", 1))
                lost = min(cost, self.lives)
                self.lives = max(0, self.lives - cost)
                ms = self.stats["monsters"].setdefault(m.kind, _monster_stats())
                ms["through"] += 1
                ms["lives"] += lost
                w = self.stats["waves"].setdefault(str(self.level), {})
                w[m.kind] = w.get(m.kind, 0) + lost
                self.events.append(["leak", m.id, self.lives])
                if self.lives <= 0:
                    self._game_over()
                    return
                continue
            m.x, m.z = self.path.at(m.s, m.lat)

    def concede(self) -> None:
        """The player gives up: the game ends at once (works while paused too)."""
        if self.phase == "over":
            return
        self.phase = "over"
        self.paused_by_player = False
        wave = "the endless wave" if self.endless else f"wave {self.level}"
        self.result = f"{self.player_name} gave up at {wave}"
        self._note("over", result=f"gave up at {wave}", conceded=True, lives=self.lives)  # no names in analytics
        self.events.append(["over", self.result])

    def _game_over(self):
        self.lives = 0
        self.phase = "over"
        wave = "the endless wave" if self.endless else f"wave {self.level}"
        self.result = f"{self.player_name} reached {wave}"
        self._note("over", result=f"reached {wave}", conceded=False, lives=0,
                   leaks=self.stats["waves"].get(str(self.level), {}), damage=self._wave_damage())
        self.events.append(["over", self.result])

    def _effects(self, dt):
        t = self.t
        for m in list(self.monsters.values()):
            for name, (dps, until) in list(m.dots.items()):
                if until <= t:
                    del m.dots[name]
                    continue
                self.hurt(m, dps * dt, "fire" if name == "burn" else "dot", dot=name)
                if not m.alive:
                    break
            if not m.alive or not m.plague:
                continue
            dps, until, potency, next_spread = m.plague
            if until <= t:
                m.plague = None
                continue
            self.hurt(m, dps * dt, "plague")
            if m.alive and t >= next_spread:
                m.plague[3] = t + self.tower_cfg("plague")["spreadEvery"]
                self._spread_plague(m)

    def _spread_plague(self, src: Monster):
        c = self.tower_cfg("plague")
        potency = src.plague[2] * c["spreadPotency"]
        if potency < c["minPotency"]:
            return
        near = [m for m in self.monsters.values()
                if m is not src and not m.plague and dist((m.x, m.z), (src.x, src.z)) <= c["spreadRadius"]]
        if not near:
            return
        tgt = min(near, key=lambda m: dist((m.x, m.z), (src.x, src.z)))
        base_dps = src.plague[0] / src.plague[2]
        tgt.plague = [base_dps * potency, self.t + c["seconds"], potency, self.t + c["spreadEvery"]]
        self.events.append(["spread", src.id, tgt.id])

    # ------------------------------------------------------------------------------------ towers
    def _in_range(self, tower: Tower, rng: float) -> list:
        return [m for m in self.monsters.values() if dist((m.x, m.z), (tower.x, tower.z)) <= rng + m.radius]

    @staticmethod
    def _first(ms: list):
        return max(ms, key=lambda m: m.s) if ms else None

    def _aim(self, tower: Tower, m: Monster):
        tower.aim = math.atan2(m.z - tower.z, m.x - tower.x)
        tower.target = m.id

    def _tower(self, tower: Tower, dt: float, buff: tuple):
        c = self.tower_cfg(tower.type)
        attack = c["attack"]
        tower.cooldown = max(0.0, tower.cooldown - dt)
        rng = self._stat(tower, "range", buff)
        tower.firing = False
        if attack == "beacon":
            return
        if attack == "flame":
            tower.phase = (tower.phase + dt) % (c["onSeconds"] + c["offSeconds"])
            if tower.phase >= c["onSeconds"]:
                return
        targets = self._in_range(tower, rng)
        first = self.pick(tower, targets, tower.priority) if tower.priority else self._first(targets)
        if not first:
            tower.target, tower.ramp = None, 0.0
            return
        if attack == "beam":
            tower.ramp = tower.ramp + dt if tower.target == first.id else 0.0
            self._aim(tower, first)
            heat = 1 + (c["rampMax"] - 1) * min(1.0, tower.ramp / c["rampSeconds"])
            tower.firing = True
            hit = [first]
            pierce = self.beam_pierce(tower.level)
            reach = None
            if pierce != 0:  # everything in line behind the target, out to the tower's range
                rng = self._stat(tower, "range", buff)
                dx, dz = first.x - tower.x, first.z - tower.z
                d0 = math.hypot(dx, dz) or 1.0
                ux, uz = dx / d0, dz / d0
                behind = []
                for m in self.monsters.values():
                    if m is first or m.hp <= 0:
                        continue
                    along = (m.x - tower.x) * ux + (m.z - tower.z) * uz
                    off = abs((m.z - tower.z) * ux - (m.x - tower.x) * uz)
                    if d0 < along <= rng and off <= m.radius + 1.0:
                        behind.append((along, m))
                behind.sort(key=lambda p: p[0])
                hit += [m for _, m in (behind if pierce is None else behind[:pierce])]
                if pierce is None:
                    reach = round(rng, 1)
            self.beams.append([tower.id, [m.id for m in hit]] + ([reach] if reach else []))
            fall = c.get("pierceFalloff", 0.75)  # each monster further down the beam takes less (balance)
            for k, m in enumerate(hit):
                self.hurt(m, self._stat(tower, "dps", buff) * heat * dt * fall ** k, "beam")
            return
        n = self.twins(tower.type, tower.level) if attack in self.WEAPON_ATTACKS else 1
        if n > 1:
            return self._weapons(tower, n, targets, c, buff, rng, dt)
        tower.weapons = []
        if attack == "flame":
            self._aim(tower, first)
            self._flame(tower, tower.aim, targets, c, buff, dt, 1)
            return
        if attack == "marker":
            self._aim(tower, first)
            if tower.cooldown > 0:
                return
            tower.cooldown = c["interval"]
            bonus = c["bonus"] + c["bonusPerLevel"] * (tower.level - 1)
            marked = sorted(targets, key=lambda m: -m.s)[: int(c["marks"]) * self.twins(tower.type, tower.level)]
            for m in marked:
                m.marked_bonus = max(m.marked_bonus if self.t < m.marked_until else 0.0, bonus)
                m.marked_until = self.t + c["linger"]
            if marked:  # the radar ping the player sees (owner: show when the marker did something)
                self.events.append(["mark", tower.id, [m.id for m in marked], round(self._stat(tower, "range"), 1)])
            tower.firing = True
            return
        if tower.cooldown > 0:
            self._aim(tower, first)
            return
        tower.cooldown = self._stat(tower, "interval")
        self._aim(tower, first)
        self._shoot(tower, first, c, buff, rng)

    def _weapons(self, tower: Tower, n: int, targets: list, c: dict, buff: tuple, rng: float, dt: float):
        """A tower with n weapons: each picks its own target by its priority, aims and fires on its own clock."""
        while len(tower.weapons) < n:
            tower.weapons.append({"cd": len(tower.weapons) * 0.25 * c.get("interval", 0), "aim": tower.aim, "target": None})
        del tower.weapons[n:]
        interval = self._stat(tower, "interval") * n if "interval" in c else 0.0  # each weapon at the base rate
        # sharedTarget (machine gun, owner 2026-12-01): one mount, every barrel fires at the first weapon's target
        shared = self.pick(tower, targets, tower.priority or self.PRIORITIES[0]) if c.get("sharedTarget") else None
        for i, w in enumerate(tower.weapons):
            w["cd"] = max(0.0, w["cd"] - dt)
            m = shared if c.get("sharedTarget") else self.pick(tower, targets, tower.priority or self.PRIORITIES[i % len(self.PRIORITIES)])
            w["target"] = m.id if m else None
            if not m:
                continue
            w["aim"] = math.atan2(m.z - tower.z, m.x - tower.x)
            if i == 0:
                self._aim(tower, m)
            if c["attack"] == "flame":
                self._flame(tower, w["aim"], targets, c, buff, dt, n)
                continue
            if w["cd"] > 0:
                continue
            w["cd"] = interval
            self._shoot(tower, m, c, buff, rng, i)

    def _flame(self, tower: Tower, aim: float, targets: list, c: dict, buff: tuple, dt: float, jets: int):
        """One flame jet along `aim` (a tower with several jets calls this once per jet, each with its share)."""
        tower.firing = True
        half = math.radians(c["coneDegrees"]) / 2
        burn = self._stat(tower, "burnDps", buff) / jets
        for m in targets:
            ang = math.atan2(m.z - tower.z, m.x - tower.x) - aim
            if abs((ang + math.pi) % math.tau - math.pi) > half:
                continue
            if m.oiled(self.t):  # oil: the fire's burn is multiplied and lasts longer (both grow with the oil's level)
                mult, secs = self.oil_ignite(m.oil_level)
                self._ignite(m, burn * mult, secs, mult)
                for pd in self.puddles.values():  # ...and the puddle it stands in catches fire
                    if dist((m.x, m.z), (pd.x, pd.z)) <= pd.r + m.radius:
                        # The burning slick lights whoever walks through with the flame's normal burn; the oil-boosted
                        # burn is only for monsters the flame itself hits (owner, 2026-11-30: lit oil was "OP": the
                        # boosted burn spread over the whole slick, a wave-wide burn from one tower).
                        if not pd.fire or pd.fire[0] < burn:
                            if not pd.fire:
                                self.events.append(["blaze", pd.id])
                            pd.fire = [burn, c["burnSeconds"], 1.0]
            elif m.dots.get("burn", [0, 0])[1] < self.t + c["burnSeconds"]:
                m.dots["burn"] = [burn, self.t + c["burnSeconds"]]
                m.burn_oil_share = 0.0
            self.hurt(m, self._stat(tower, "dps", buff) / jets * dt, "fire")

    def _shoot(self, tower: Tower, first: Monster, c: dict, buff: tuple, rng: float, weapon: int = 0):
        """One shot from one weapon at `first`."""
        attack = c["attack"]
        tower.firing = True
        if attack == "hitscan":
            self.events.append(["shot", tower.id, first.id, weapon])
            self.hurt(first, self._stat(tower, "damage", buff), "bullet")
        elif attack == "tesla":
            self._tesla(tower, first, c, buff, weapon)
        elif attack == "oil":
            px, pz = self._oil_aim(tower, first, rng)
            pid = self._id()
            r = self.oil_puddle_radius(tower.level)
            self.puddles[pid] = Puddle(pid, round(px, 2), round(pz, 2), r, self.t + c["puddleSeconds"], tower.id, tower.level)
            self.events.append(["lob", tower.id, round(px, 1), round(pz, 1), weapon])
        else:
            speed = c["projectileSpeed"]
            tx, tz = first.x, first.z
            if attack == "shell":  # lead the target: the first point on its path a shell can reach in time (owner,
                # 2026-11-29: cannons couldn't hit Runners; a one-step guess landed far off on fast monsters)
                v = first.speed * first.speed_factor(self.t)
                for k in range(1, 81):
                    eta = k * 0.025
                    tx, tz = self.path.at(first.s + v * eta, first.lat)
                    if dist((tower.x, tower.z), (tx, tz)) <= speed * eta:
                        break
            dmg = self._stat(tower, "damage", buff) if "damage" in c else self._stat(tower, "dps", buff)
            pid = self._id()
            self.projectiles[pid] = Projectile(pid, attack, tower.id, tower.x, tower.z, tx, tz,
                                               None if attack == "shell" else first.id, speed, dmg, tower.level)

    def _tesla(self, tower: Tower, first: Monster, c: dict, buff: tuple, weapon: int = 0):
        jumps = int(c["jumps"]) + (int(c["oilJumps"]) if first.oiled(self.t) else 0)
        chain, cur = [first], first
        while len(chain) <= jumps:
            near = [m for m in self.monsters.values() if m not in chain
                    and dist((m.x, m.z), (cur.x, cur.z)) <= c["jumpRange"]]
            if not near:
                break
            cur = min(near, key=lambda m: dist((m.x, m.z), (cur.x, cur.z)))
            chain.append(cur)
        dmg = self._stat(tower, "damage", buff)
        self.events.append(["chain", tower.id, [m.id for m in chain], [[round(m.x, 1), round(m.z, 1)] for m in chain], weapon])
        for k, m in enumerate(chain):
            self.hurt(m, dmg * (1 - c["falloff"]) ** k, "tesla")

    def _projectiles(self, dt):
        for p in list(self.projectiles.values()):
            tgt = self.monsters.get(p.target) if p.target else None
            speed = p.speed
            if tgt:
                p.tx, p.tz = tgt.x, tgt.z
                # Homing shots always outrun their target (owner: plague balls couldn't catch Runners at 110 vs 70).
                speed = max(speed, HOMING_CATCHUP * tgt.speed * tgt.speed_factor(self.t))
            d = dist((p.x, p.z), (p.tx, p.tz))
            step = speed * dt
            if d > step:
                p.x += (p.tx - p.x) / d * step
                p.z += (p.tz - p.z) / d * step
                continue
            p.x, p.z = p.tx, p.tz
            del self.projectiles[p.id]
            self._impact(p, tgt)

    def _impact(self, p: Projectile, tgt: Monster | None):
        c = self.tower_cfg(p.kind if p.kind in self.cfg["towers"] else self._type_of_attack(p.kind))
        if p.kind in ("shell", "rocket"):
            self.events.append(["boom", round(p.x, 1), round(p.z, 1), c["splash"]])
            for m in list(self.monsters.values()):
                if dist((m.x, m.z), (p.x, p.z)) <= c["splash"] + m.radius:
                    self.hurt(m, p.damage, p.kind)
            return
        if p.kind == "ice":  # a big frost ball: chills (and can freeze) everything in the burst
            splash = self.ice_splash(p.level)
            self.events.append(["frost", round(p.x, 1), round(p.z, 1), round(splash, 1)])
            t = self.t
            chill = self.chill_seconds(p.level)
            for m in list(self.monsters.values()):
                if dist((m.x, m.z), (p.x, p.z)) > splash + m.radius:
                    continue
                m.chill_until, m.chill_factor = t + chill, c["chillFactor"]
                m.chill_hits = [h for h in m.chill_hits if h > t - c["freezeWindow"]] + [t]
                if len(m.chill_hits) >= c["freezeHits"] and t >= m.freeze_immune_until and not m.frozen(t):
                    m.frozen_until = t + c["freezeSeconds"]
                    m.frozen_level = p.level
                    m.freeze_immune_until = m.frozen_until + c["freezeImmune"]
                    m.chill_hits = []
                    self.events.append(["freeze", m.id])
                self.hurt(m, p.damage, "ice")
            return
        if not tgt or not tgt.alive:
            self.events.append(["fizzle", p.kind, round(p.x, 1), round(p.z, 1)])
            return
        t = self.t
        self.events.append(["hit", p.kind, tgt.id])
        if p.kind == "slime":
            tgt.slow_until, tgt.slow_factor = t + c["slowSeconds"], c["slowFactor"]
            mult = self.level_power("slime", p.level)
            tgt.dots["corrode"] = [c["dotDps"] * mult, t + c["dotSeconds"]]
            self.hurt(tgt, p.damage, "slime")
        elif p.kind == "plague":
            if not tgt.plague or tgt.plague[2] < 1.0:
                tgt.plague = [p.damage, t + c["seconds"], 1.0, t + c["spreadEvery"]]
            else:
                tgt.plague[1] = t + c["seconds"]

    def _type_of_attack(self, attack: str) -> str:
        for k, v in self.cfg["towers"].items():
            if v["attack"] == attack:
                return k
        raise KeyError(attack)

    def _puddles(self):
        for pd in list(self.puddles.values()):
            if pd.until <= self.t:
                del self.puddles[pd.id]
                continue
            c = self.tower_cfg("oil")
            for m in self.monsters.values():
                if dist((m.x, m.z), (pd.x, pd.z)) <= pd.r + m.radius:
                    if not m.oiled(self.t) or pd.level >= m.oil_level:
                        m.oil_level = pd.level
                    m.oiled_until, m.oil_slow = self.t + c["oiledSeconds"], c["oilSlow"]
                    if pd.fire:  # a burning puddle sets everything that walks through it alight
                        self._ignite(m, pd.fire[0], pd.fire[1], pd.fire[2])

    def _dot_dps(self, m: "Monster", t: float) -> float:
        total = sum(dps for dps, until in m.dots.values() if until > t)
        if m.plague and m.plague[1] > t:
            total += m.plague[0]
        return total

    def summary(self) -> dict:
        """End-of-game numbers (rounded), enough to see what worked and what to change next time."""
        st = self.stats
        towers = {}
        for k, v in st["towers"].items():
            if not (v["built"] or v["damage"]):
                continue
            towers[k] = {**{x: round(y) if isinstance(y, float) else y for x, y in v.items()},
                         "per100Gold": round(v["damage"] / v["gold"] * 100) if v["gold"] else 0}
        return {"coach": self.coach, "level": self.level, "time": round(self.t), "damage": round(st["damage"]), "goldEarned": st["goldEarned"],
                "monsters": st["monsters"], "towers": towers, "waves": st["waves"]}

    # -------------------------------------------------------------------------------- snapshots
    def snapshot(self, spectators: list | None = None) -> dict:
        t = self.t
        events, self.events = self.events, []
        towers = []
        buffs = self._buffs()
        for tw in self.towers.values():
            b = buffs.get(tw.id)
            towers.append([tw.id, tw.type, tw.x, tw.z, tw.level, round(tw.aim, 3), 1 if tw.firing else 0,
                           self.upgrade_cost(tw), self.sell_value(tw),
                           [round(b[0], 3), round(b[1], 3)] if b else None,  # beacon boost: [damage, range]
                           [round(w["aim"], 3) for w in tw.weapons] if tw.weapons else None,  # each weapon's aim
                           tw.priority])  # the player's target priority (None = default)
        return {
            "type": "snap",
            "t": round(t, 2),
            "phase": self.phase,
            "paused": self.paused,
            "pausedBy": "disconnect" if self.paused_by_disconnect else ("loading" if self.paused_by_loading else
                                                                        ("player" if self.paused_by_player else None)),
            "level": self.level,
            "speed": self.speed,
            "debug": self.debug,
            "endless": self.endless,
            "countdown": round(self.countdown, 2) if self.phase == "countdown" else None,
            "nextWaveSize": self.wave_size(self.level) if self.phase == "countdown" else None,
            "remaining": len(self.queue) + len(self.monsters) if self.phase == "wave" else None,
            "lives": self.lives,
            "gold": self.gold,
            "result": self.result,
            "summary": self.summary() if self.phase == "over" else None,
            "player": [round(self.player[0], 2), round(self.player[1], 2)],
            "buildOrder": [self.build_order[0], round(self.build_order[1], 2), round(self.build_order[2], 2)]
            if self.build_order else None,
            "towers": towers,
            # ... kind, speed now (share of normal), share of the road done, damage over time per second
            "monsters": [[m.id, round(m.x, 2), round(m.z, 2), round(max(0.0, m.hp), 1), round(m.max_hp, 1), m.status(t),
                          m.gold, m.kind, round(m.speed_factor(t), 2), round(m.s / self.path.length, 3),
                          round(self._dot_dps(m, t))] for m in self.monsters.values()],
            "projectiles": [[p.id, p.kind, round(p.x, 2), round(p.z, 2), p.level] for p in self.projectiles.values()],
            "puddles": [[pd.id, pd.x, pd.z, round(pd.r, 2), round(pd.until - t, 2), 1 if pd.fire else 0]
                        for pd in self.puddles.values()],
            "beams": self.beams,
            "events": events,
            "spectators": spectators or [],
        }
