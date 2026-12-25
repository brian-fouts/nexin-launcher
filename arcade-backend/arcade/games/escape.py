"""The escape engine behind Ice Shenanigans, Polar Pickup and Sugar Rush Funhouse (docs/arcade/escape-games.md).
A co-op team crosses tile-grid levels. On ice you never stop: you only choose where you face, and you turn at a
limited rate. Off the path (#) is death. Each game is a Preset: how you revive, whether you can steer on ice, what
there is to collect, how a level is scored.

Tiles: # deadly  . ice  m mirror ice (steering reversed)  f fast ice  u black ice (no steering, even with skates)
       T teleporter (one way; the level's "teleports" list pairs it with where it sends you)  M milestone
       b g j walking paths (bricks, grass, festive snowy path): ground, no sliding
       r rock (Polar's land mazes): solid, you bump into it (pushed out like a wall), it never kills
       _ ground  S start  C checkpoint  E exit
       B boots (Polar: steer on ice)  K ice skates (Ice: steer on the preset's `skates` ice; kept for the whole game)
       o candy (Sugar)  * golden candy (+1 continue)
"""
import math

from . import route
from dataclasses import dataclass

from .base import BaseGame, dist, num, r1

T = 32  # tile size in world units
R = 9  # player radius
ICE_SPEED, FAST, WALK = 210.0, 1.65, 150.0
# owner: "i should be able to do an entire circle within the lanes": on ice you steer along a circle this wide (world
# units, whatever your speed): 1.5 tiles, so a full circle fits a 3-tile corridor with room to spare (was ~2.4 tiles)
TURN_DIAMETER = 1.5 * T
TURN = 2 * ICE_SPEED / TURN_DIAMETER  # rad/s at plain ice speed
# owner: a wolf pacing back and forth turns around in at most ~5 frames and doesn't run the other way until it has: a
# patrolling monster stands still this long at each end of its path while it turns (the client spins it meanwhile)
TURN_PAUSE = 0.25
ENEMY_R = 11
ITEM_R = 12  # boots, skates and shrooms: grabbed when your body touches this circle round the item
WANDER_R, WANDER_SPEED = 2.0, 42  # a chaser with nobody to chase roams: 2-tile hops, slower than its chase
# Shroom World (feedback f32e2493, dc3167f4): a shroom you walk over goes to your 6-slot inventory; you eat one when
# you choose (keys 1-6, +10 each). Each eaten shroom is active for SHROOM_TIME seconds of game time; BAD_TRIP active at
# once kills ("bad trip: 3 shrooms active"). Tripping gives no perk: the fun is the reward (owner 2026-12-13)
INV_SLOTS, SHROOM_TIME, BAD_TRIP, EAT_POINTS = 6, 60.0, 3, 10
BAD_TRIP_WHY = f"bad trip: {BAD_TRIP} shrooms active"
READY = 1.5  # after a (re)spawn: frozen and safe for this long, so a held key can't chain-kill you
DEADLY = set("#")
ICE = set(".mfu")
UNSTEERABLE = set("u")
GROUND = "_SCEMTBKo*bgj"  # tiles you can stand on still (spawns spread over these)
SOLID = set("r")  # rocks: you can't stand in them, you bump off them
PAR_BONUS, PAR_CAP, CLEAR_POINTS, CONTINUE_POINTS = 2, 100, 100, 50  # Polar's score: per second under par, its cap, ...
FFA_RESPAWN = 1.0  # free for all: seconds after a death until you start over at the beginning
TEAM_NAMES = ["Red team", "Blue team", "Green team", "Gold team"]
# owner: a race is won either by finishing order (each level ranks the teams by when their first player reaches the exit)
# or by being the last team standing (a wiped team is out of the whole race; in free for all, one death and you're out)
RACE_WINS = ("finish order", "last standing")
CLOSE_TIME = 60.0  # race: after the first team finishes, the others have this long to finish the level
BOOST_SPEED, BOOST_TIME, BOOST_EVERY = 1.8, 2.0, 10.0  # owner: every 10 s, 2 s long, ice only, no steering  # owner: ice you can't steer on, even with skates


@dataclass(frozen=True)
class Preset:
    name: str
    levels: list
    revive_touch: bool = True  # sliding/walking over a teammate's body revives them
    # reaching a checkpoint revives your dead teammates (same team only); on Shroom World's bands: crossing band k
    # revives the teammates whose bodies are behind it, on band k (owner 2026-12-13, b68f28d6)
    revive_checkpoint: bool = False
    boots: bool = False  # steering on ice needs boots (B)
    boost: bool = False  # Space: a burst of speed on ice (BOOST_*), no steering while it lasts
    milestones: bool = False  # M tiles: reaching one brings your living teammates there and makes it your respawn
    modes: bool = False  # co-op, 2-4 team race or free for all (the "mode" setting); revives at the team's milestone
    skates: str = ""  # ice tiles you can only steer on with ice skates (K), which you keep for the rest of the game
    walk: float = WALK  # walking speed off the ice (Shroom World: half, owner "the movement speed in shroom world is too fast. half it")
    sugar: bool = False  # Shroom World: shrooms (o) go to a 6-slot inventory, eaten by choice; BAD_TRIP active kills
    grace: float = 0.1  # seconds you may hang over a deadly tile (presets without bank_touch)
    # Ice (owner 1189e772, plan 2026-12-17 D10): any contact of the body with a snow bank kills at once, on every surface
    # and difficulty: no depth, no time grace, no push back. False = the time grace (Polar, Shroom World)
    bank_touch: bool = False
    # Ice easy mode (docs/arcade/ice-shenanigans.md "Easy mode"): ice speed x this on every ice surface and the boost,
    # at the same turn rate (so the turn diameter shrinks with it). One map serves every difficulty
    easy_ice: float = 1.0
    # Polar (docs/arcade/polar-pickup.md "Goal and score"): a clear is +100 plus 2 per second under the level's par (cap
    # +100); the end of the game adds 50 per continue left
    par_score: bool = False


class Player:
    def __init__(self, pid, name, color):
        self.pid, self.name, self.color = pid, name, color
        self.x = self.y = 0.0
        self.a = 0.0
        self.alive = True
        self.body = None  # where they died
        self.tx = self.ty = None  # click target (the head of the queue)
        self.route: list = []  # shift-clicked waypoints after it
        self.kx = self.ky = 0.0  # keyboard direction
        self.on_ice = False
        self.slid = False  # the last safe tile you were on was ice (a snowdrift death says how it happened)
        self.last = ""  # the last safe tile you were on (a bank death on mirror ice says so)
        self.sunk = None  # (x, y) where this tick's move first touched the snow (presets with bank_touch)
        self.over = 0.0  # time spent over a deadly tile
        self.boots = False
        self.boosted = 0.0  # seconds of boost left
        self.boost_cd = 0.0  # seconds until the next boost
        self.team = 0
        self.tele_cd = 0.0  # just teleported: don't bounce straight back
        self.respawn_in = 0.0  # free for all: counts down to starting over
        self.skates = False  # owner: once picked up, owned forever (dying and new levels keep them)
        self.inv = 0  # Shroom World: shrooms carried (<= INV_SLOTS); kept on death and on a new level
        self.act: list = []  # Shroom World: the eaten shrooms' expiry times (game time, oldest first; < BAD_TRIP)
        self.deaths = self.saves = self.score = 0
        self.ready = 0.0
        self.benched = False  # race: your team finished this level (or is out of the race): you watch
        self.crossed = 0  # Shroom World: the last checkpoint band you crossed (1-based; 0 none): no way back past it


class Band:
    """A Shroom World checkpoint band, from the level's route order (SW15): the forward normal (fx, fy) (axis-aligned,
    along the route), the near and far edge lines as s = fx*x + fy*y (world units), and its lateral span lo..hi along
    l = -fy*x + fx*y. Once your centre reaches `far` you have crossed it; then your body can't go back past `near`."""
    __slots__ = ("fx", "fy", "near", "far", "lo", "hi", "spawn")

    def __init__(self, tiles, route_i):
        on = sorted(route_i[t] for t in tiles if t in route_i)
        (ax, ay), (bx, by) = route_i.order[on[0]], route_i.order[on[-1]]
        dx, dy = bx - ax, by - ay
        self.fx, self.fy = (float((dx > 0) - (dx < 0)), 0.0) if abs(dx) >= abs(dy) else (0.0, float((dy > 0) - (dy < 0)))
        ss, ls = [], []
        for c, r in tiles:
            for x, y in ((c * T, r * T), ((c + 1) * T, (r + 1) * T)):
                ss.append(self.s(x, y))
                ls.append(self.l(x, y))
        self.near, self.far, self.lo, self.hi = min(ss), max(ss), min(ls), max(ls)
        # respawn spots: the band's tiles, the far row first (already past it, facing on)
        self.spawn = sorted(tiles, key=lambda t: (-self.s((t[0] + .5) * T, (t[1] + .5) * T), self.l((t[0] + .5) * T, (t[1] + .5) * T)))

    def s(self, x, y):
        return self.fx * x + self.fy * y

    def l(self, x, y):
        return -self.fy * x + self.fx * y

    def at(self, s, l):
        """World (x, y) of the point s along the normal, l across it."""
        return self.fx * s - self.fy * l, self.fy * s + self.fx * l

    def view(self):
        return [self.fx, self.fy, r1(self.near), r1(self.far), r1(self.lo), r1(self.hi)]


class _RouteIndex(dict):
    """Route tile -> its index along the route, keeping the order."""
    def __init__(self, route):
        self.order = [tuple(t) for t in route]
        super().__init__((t, i) for i, t in enumerate(self.order))


class EscapeGame(BaseGame):
    PRESET: Preset = None
    MAX_BOTS = 0
    TICK = 30
    SEND_EVERY = 1  # owner: controls must answer at once: a view every step (30 Hz), not every other

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        diff = self.settings.get("difficulty", "normal")
        self.diff = diff if diff in ("easy", "normal", "hard") else "normal"
        self.enemy_mult = {"easy": 0.7, "normal": 1.0, "hard": 1.25}[self.diff]
        self.continues = {"easy": 5, "normal": 3, "hard": 2}[self.diff]
        self.ice_mult = self.PRESET.easy_ice if self.diff == "easy" else 1.0
        n = len(self.PRESET.levels)
        self.level_i = int(num(self.settings.get("start_level", 1), 1, 1, n)) - 1
        self.start_level = self.level_i
        mode = str(self.settings.get("mode", "co-op")) if self.PRESET.modes else "co-op"
        self.ffa = mode == "free for all"
        self.n_teams = {"2 teams": 2, "3 teams": 3, "4 teams": 4}.get(mode, 1)
        self.mode = mode if (self.ffa or self.n_teams > 1) else "co-op"
        self.race = self.mode != "co-op"
        rw = str(self.settings.get("race_win", RACE_WINS[0]))
        self.race_win = rw if rw in RACE_WINS else RACE_WINS[0]
        self.wins: dict = {}  # team (free for all: player) -> levels won
        self.points: dict = {}  # finish order: team -> points (1st of n teams gets n, 2nd n-1, ...; out of the level 0)
        self.eliminated: list = []  # last standing: teams out of the race, in the order they went out
        self.players: dict = {}
        self.team_score = 0
        self.level_time = 0.0
        self.times: list = []
        self._load()

    def add_bot(self):  # co-op puzzle: no bots
        return None

    # ---------------------------------------------------------------- levels
    def _load(self):
        self.static_version = getattr(self, "static_version", 0) + 1
        L = self.PRESET.levels[self.level_i]
        self.L = L
        width = max(len(row) for row in L["map"])
        self.grid = [list(row.ljust(width, "#")) for row in L["map"]]
        self.rows, self.cols = len(self.grid), len(self.grid[0])
        self.starts = [(c, r) for r, row in enumerate(self.grid) for c, ch in enumerate(row) if ch == "S"]
        self.checkpoint = None  # (col, row) of the last reached checkpoint
        # Shroom World's checkpoints are bands across the road (owner: "like the checkpoint on a racing game"): each C
        # tile -> its band number; a band counts once, in order, and the toast says "Checkpoint k/n"
        self.band_of = {tuple(t): k + 1 for k, b in enumerate(L.get("bands", [])) for t in b}
        self.bands_n, self.band_at = len(L.get("bands", [])), 0
        # SW15: each band's forward normal and edge lines, once per level (the one-way clamp is O(1) per player per tick)
        ri = _RouteIndex(L.get("route", []))
        self.bands = ([Band([tuple(t) for t in b], ri) for b in L.get("bands", [])]
                      if ri and all(any(tuple(t) in ri for t in b) for b in L.get("bands", [])) else [])
        self.milestone: dict = {}  # team -> (col, row) of its milestone (its respawn point)
        # teleporters: from (col, row) -> to (col, row); a T tile without a pair does nothing
        self.teleports = {tuple(a): tuple(b) for a, b in L.get("teleports", [])}
        self.out: set = set()  # race: teams with every member down (out of this level)
        self.finished: list = []  # race: teams in the order they reached the exit this level
        self.close_in = None  # race: seconds left for the others once the first team finished
        self.items = {(c, r): ch for r, row in enumerate(self.grid) for c, ch in enumerate(row) if ch in "BKo*"}
        self.enemies = [dict(e, ph=self.rng.random()) for e in L.get("enemies", [])]
        self.level_time = 0.0
        for p in self.players.values():
            p.act.clear()  # a new level: the trip ends, the inventory stays (SW9)
            self._respawn(p, reset=True)
            if p.team in self.eliminated:
                self._bench(p)

    def _bench(self, p):
        """Off the ice for the rest of the level (finished, or out of the race): safe, still, nothing to revive."""
        p.alive, p.body, p.benched, p.respawn_in = False, None, True, 0.0

    def _teams(self):
        return {p.team for p in self.players.values()}

    def tile(self, x, y) -> str:
        c, r = int(x // T), int(y // T)
        if 0 <= r < self.rows and 0 <= c < self.cols:
            return self.grid[r][c]
        return "#"

    def touching(self, x, y, kinds, r=R):
        """Every tile of one of `kinds` that a body of radius `r` at (x, y) overlaps, nearest first. Owner: "it is not a
        grid. a player can be at locations that are tiny fractions between 2 tiles ... none of the games should be on a
        grid system": standing across two tiles touches both, it isn't rounded to the tile under your centre."""
        c0, r0 = int(x // T), int(y // T)
        out = []
        for rr in range(r0 - 1, r0 + 2):
            for cc in range(c0 - 1, c0 + 2):
                if not (0 <= rr < self.rows and 0 <= cc < self.cols) or (kinds is not None and self.grid[rr][cc] not in kinds):
                    continue
                nx, ny = min(max(x, cc * T), (cc + 1) * T), min(max(y, rr * T), (rr + 1) * T)
                d = dist(x, y, nx, ny)
                if d < r:
                    out.append((d, dist(x, y, (cc + .5) * T, (rr + .5) * T), (cc, rr)))
        return [k for _, _, k in sorted(out)]

    def _spawn_point(self, i, team=None):
        if self.PRESET.milestones:
            spot = None if self.ffa else self.milestone.get(team)
            spots = [spot] if spot else self.starts
        else:
            spots = [self.checkpoint] if self.checkpoint else self.starts
        c, r = spots[i % len(spots)]
        # spread the team around the spot on safe tiles
        offs = [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)]
        for dc, dr in offs[i % len(offs):] + offs:
            if self.tile((c + dc + .5) * T, (r + dr + .5) * T) in GROUND:
                return (c + dc + .5) * T, (r + dr + .5) * T
        return (c + .5) * T, (r + .5) * T

    def _respawn(self, p, reset=False, band=None):
        """Back on your feet at the team's respawn point. On Shroom World's bands: on band `band` (default the
        furthest one reached), already past it (crossed = that band) and facing forward."""
        i = list(self.players).index(p.pid)
        band = self.band_at if band is None else band
        if self.bands and band:
            b = self.bands[band - 1]
            c, r = b.spawn[i % len(b.spawn)]
            p.x, p.y = (c + .5) * T, (r + .5) * T
        else:
            p.x, p.y = self._spawn_point(i, p.team)
        p.crossed = band if self.bands else 0
        p.alive, p.body, p.over, p.sunk = True, None, 0.0, None
        p.benched = False
        p.respawn_in = 0.0
        p.boosted = 0.0
        p.ready = READY
        p.tx = p.ty = None
        p.route.clear()
        p.on_ice = False
        if reset:
            p.boots = False
        p.a = math.atan2(self.bands[band - 1].fy, self.bands[band - 1].fx) if self.bands and band else self.L.get("face", 0.0)

    # ---------------------------------------------------------------- players
    def add_player(self, pid, name):
        if pid in self.players:
            return True
        if len(self.players) >= 8:
            return False
        p = Player(pid, name, len(self.players))
        n = len(self.players)
        if self.ffa:
            p.team = n
        else:  # a joiner (also mid-game: non-roster-locked) goes to the smallest team, lowest first (game-designer 6)
            sizes = [sum(1 for q in self.players.values() if q.team == t) for t in range(self.n_teams)]
            p.team = sizes.index(min(sizes))
        self.players[pid] = p
        self.names[pid] = name
        self._respawn(p, reset=True)
        return True

    def command(self, pid, msg):
        p = self.players.get(pid)
        if not p:
            return
        if "tx" in msg:
            x, y = num(msg.get("tx"), p.x, -T, self.cols * T + T), num(msg.get("ty"), p.y, -T, self.rows * T + T)
            if msg.get("queue") and p.tx is not None:
                route.order(p.route, x, y, True)  # shift+click: after everything already ordered
            else:
                p.route.clear()
                p.tx, p.ty = x, y
        if "eat" in msg:
            self._eat(p, msg["eat"])
        if msg.get("stop"):  # owner: "the S key should clear the command queue and make the selected units stop moving"
            p.tx = p.ty = None
            p.route.clear()
        if msg.get("boost") and self.PRESET.boost and p.alive and p.ready <= 0 and p.boost_cd <= 0 \
                and self.tile(p.x, p.y) in ICE:
            p.boosted, p.boost_cd = BOOST_TIME, BOOST_EVERY
            self.emit("boost", who=p.name, x=r1(p.x), y=r1(p.y))
        if "kx" in msg:
            p.kx, p.ky = num(msg.get("kx"), 0, -1, 1), num(msg.get("ky"), 0, -1, 1)
            if p.kx or p.ky:
                p.tx = p.ty = None
                p.route.clear()

    def let_go(self, pid):
        p = self.players[pid]
        p.tx = p.ty = None
        p.route.clear()
        p.kx = p.ky = 0.0

    def _eat(self, p, slot):
        """Shroom World: eat the shroom in inventory slot `slot` (an int 0-5 that holds one, from a living player);
        anything else is ignored. Shrooms are all alike, so slot k holds one while k < inv."""
        if (not self.PRESET.sugar or type(slot) is not int or not 0 <= slot < INV_SLOTS or slot >= p.inv
                or not p.alive or p.benched):
            return
        p.inv -= 1
        p.act.append(self.t + SHROOM_TIME)
        p.score += EAT_POINTS
        self.team_score += EAT_POINTS
        self.emit("eat", who=p.name, x=r1(p.x), y=r1(p.y), n=len(p.act))
        if len(p.act) >= BAD_TRIP:
            self._die(p, BAD_TRIP_WHY)

    @staticmethod
    def _next(p):
        """The current move order is done: the next queued waypoint, if any."""
        if p.route:
            p.tx, p.ty = p.route.pop(0)
        else:
            p.tx = p.ty = None

    def _desired(self, p):
        """The direction the player asks for, or None."""
        if p.kx or p.ky:
            return math.atan2(p.ky, p.kx)
        if p.tx is not None and p.crossed:
            self._clamp_target(p)
        if p.tx is not None:
            if dist(p.x, p.y, p.tx, p.ty) < 4:
                self._next(p)
                if p.tx is None:
                    return None
            return math.atan2(p.ty - p.y, p.tx - p.x)
        return None

    # ---------------------------------------------------------------- simulation
    def step(self, dt):
        if self.result:
            return
        self.t += dt
        self.level_time += dt
        for e in self.enemies:
            self._enemy_pos(e)
        for p in self.players.values():
            act = p.act
            while act and act[0] <= self.t:  # worn off (sim time; oldest first, so O(active))
                act.pop(0)
            p.boost_cd = max(0.0, p.boost_cd - dt)
            p.tele_cd = max(0.0, p.tele_cd - dt)
            if self.ffa and not p.alive and not p.benched and p.team not in self.eliminated:
                # free for all: no revives, you start over at the beginning
                p.respawn_in -= dt
                if p.respawn_in <= 0:
                    self._respawn(p)
                    self.emit("restart", who=p.name, x=r1(p.x), y=r1(p.y))
            if p.ready > 0:
                p.ready = max(0.0, p.ready - dt)
            elif p.alive:
                self._move(p, dt)
        self._teleports()
        self._pickups()
        self._revives()
        self._deaths(dt)
        if self.result:
            return
        living = [p for p in self.players.values() if p.alive]
        if self.race and self.waiting_rival():
            self._practice(living)
            return
        if self.race:
            for p in living:
                if p.alive and self.touching(p.x, p.y, "E"):
                    self._finish(p)
            self._team_wipes()
            self._race_check(dt)
            return
        if self.players and not living:
            if self.level_i > 0:  # level 1 is a warm-up: wipes there are free
                self.continues -= 1
            if self.continues < 0:
                self.result = f"out of continues on level {self.level_i + 1}: {self.L['name']}" + \
                    (f" ({self.team_score} points, no continues left: +0)" if self.PRESET.par_score else "")
                self.emit("gameover")
                return
            self.emit("continue", left=self.continues)
            for p in self.players.values():
                self._respawn(p)
        for p in living:
            if p.alive and self.touching(p.x, p.y, "E"):
                self._level_done(p)
                break

    def _move(self, p, dt):
        x0, y0 = p.x, p.y
        self._step(p, dt)
        if self.bands:
            self._one_way(p, x0, y0)
        if self.PRESET.bank_touch:
            p.sunk = self._sweep(x0, y0, p.x, p.y)

    def contact(self, x, y):
        """True when a body (radius R) at (x, y) touches a snow bank (any deadly tile, or off the map)."""
        if not (R <= x <= self.cols * T - R and R <= y <= self.rows * T - R):
            return True
        return bool(self.touching(x, y, DEADLY))

    def _sweep(self, x0, y0, x1, y1):
        """CTO I1: where the tick's move first touches the snow, or None. Sub-steps of <= 8 u (at 624 u/s a tick moves
        20.8 u: checking only the end point could slide past a corner), then halved 5 times between the last free and
        the first touching point, so the body lies where it touched (within 0.25 u)."""
        n = max(1, math.ceil(dist(x0, y0, x1, y1) / 8.0))
        prev = 0.0
        for i in range(1, n + 1):
            f = i / n
            if self.contact(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f):
                lo, hi = prev, f
                for _ in range(5):
                    mid = (lo + hi) / 2
                    if self.contact(x0 + (x1 - x0) * mid, y0 + (y1 - y0) * mid):
                        hi = mid
                    else:
                        lo = mid
                return x0 + (x1 - x0) * hi, y0 + (y1 - y0) * hi
            prev = f
        return None

    def _step(self, p, dt):
        tile = self.tile(p.x, p.y)
        if tile not in DEADLY:
            p.slid = tile in ICE
            p.last = tile
        want = self._desired(p)
        if tile in ICE:
            p.boosted = max(0.0, p.boosted - dt)
            if p.boosted > 0:
                want = None  # boosted: straight ahead, no steering
            if not p.on_ice and want is not None:
                p.a = want  # stepping onto ice: you slide the way you were heading
            p.on_ice = True
            can_steer = ((not self.PRESET.boots or p.boots) and (tile not in self.PRESET.skates or p.skates)
                         and tile not in UNSTEERABLE)
            sp = ICE_SPEED * (FAST if tile == "f" else 1.0) * (BOOST_SPEED if p.boosted > 0 else 1.0)
            turn = 2 * sp / TURN_DIAMETER * dt  # the turn rate at full speed; easy slides slower at the same rate
            sp *= self.ice_mult
            if want is not None and can_steer:
                if tile == "m":
                    want = p.a - (((want - p.a + math.pi) % (2 * math.pi)) - math.pi)  # mirrored turn
                diff = ((want - p.a + math.pi) % (2 * math.pi)) - math.pi
                p.a += max(-turn, min(turn, diff))
            p.x += math.cos(p.a) * sp * dt
            p.y += math.sin(p.a) * sp * dt
            if p.tx is not None and dist(p.x, p.y, p.tx, p.ty) < 12:
                self._next(p)  # reached the click: on to the next queued one, or keep sliding and stop steering
        else:
            p.on_ice = False
            p.boosted = 0.0  # the boost only works on ice
            if want is None:
                return
            p.a = want
            sp = self.PRESET.walk
            stepd = sp * dt
            if p.tx is not None:
                stepd = min(stepd, dist(p.x, p.y, p.tx, p.ty))
            p.x += math.cos(p.a) * stepd
            p.y += math.sin(p.a) * stepd
        self._bump(p)

    def _one_way(self, p, x0, y0):
        """SW15: the bands are one way. Only two bands matter to a player: the last one crossed (a wall at its near
        edge, minus your radius, that only pushes you forward and never kills) and the next one (crossing its far edge).
        Both are exact segment-against-line tests on this tick's move, so no speed can skip an edge. O(1)."""
        k = p.crossed
        if k:
            b = self.bands[k - 1]
            wall = b.near + R
            s1 = b.s(p.x, p.y)
            if s1 < wall:
                s0 = b.s(x0, y0)
                l1 = b.l(p.x, p.y)
                if s0 >= wall - 1e-6 and b.lo - R <= l1 <= b.hi + R:
                    p.x, p.y = b.at(wall, l1)
        if k < len(self.bands):
            b = self.bands[k]
            s0, s1 = b.s(x0, y0), b.s(p.x, p.y)
            if s0 < b.far <= s1:
                lc = b.l(x0, y0) + (b.l(p.x, p.y) - b.l(x0, y0)) * (b.far - s0) / (s1 - s0)
                if b.lo - R <= lc <= b.hi + R:
                    p.crossed = k + 1
                    self._band_crossed(p, k + 1)

    def _clamp_target(self, p):
        """SW16: a click or waypoint behind the last band you crossed is moved to its far side (where you stop),
        so you never push into the wall for ever."""
        b = self.bands[p.crossed - 1]
        wall = b.near + R
        st = b.s(p.tx, p.ty)
        if st >= wall:
            return
        s0, l0, lt = b.s(p.x, p.y), b.l(p.x, p.y), b.l(p.tx, p.ty)
        lc = l0 + (lt - l0) * (s0 - wall) / (s0 - st) if s0 > wall else lt  # where the walk would meet the wall
        if not b.lo - R <= lc <= b.hi + R:
            return  # the walk misses the band (off the road anyway)
        s = b.far if s0 >= b.far else max(s0, wall)
        p.tx, p.ty = b.at(s, min(max(lt, b.lo + R), b.hi - R))

    def _band_crossed(self, q, k):
        """Living player q just crossed band k: the team's checkpoint moves on (first time), and every dead teammate
        whose body is behind band k (they never crossed it) comes back on it, past it (owner 2026-12-13)."""
        if k > self.band_at:
            self.band_at = k
            c, r = self.bands[k - 1].spawn[0]
            self.checkpoint = (c, r)
            self.emit("checkpoint", x=(c + .5) * T, y=(r + .5) * T, who=q.name, band=k, of=self.bands_n)
        if not self.PRESET.revive_checkpoint or self.ffa:
            return
        for p in self.players.values():
            if not p.alive and not p.benched and p.body is not None and p.team == q.team and p.crossed < k:
                self._respawn(p, band=k)
                q.saves += 1
                self.emit("revive", x=r1(p.x), y=r1(p.y), who=p.name, by=q.name, band=k)

    def _bump(self, p):
        """Rocks are solid: a body overlapping one is pushed back out along the shortest way (you slide along it)."""
        for _ in range(2):  # a corner between two rocks can need a second push
            hit = self.touching(p.x, p.y, SOLID)
            if not hit:
                return
            for c, r in hit:
                x0, y0 = c * T, r * T
                nx, ny = min(max(p.x, x0), x0 + T), min(max(p.y, y0), y0 + T)
                d = dist(p.x, p.y, nx, ny)
                if d >= R:
                    continue
                if d > 1e-6:
                    k = (R - d) / d
                    p.x, p.y = p.x + (p.x - nx) * k, p.y + (p.y - ny) * k
                else:  # the centre is inside the rock: out through the nearest side
                    out = min(((p.x - x0, -1, 0), (x0 + T - p.x, 1, 0), (p.y - y0, 0, -1), (y0 + T - p.y, 0, 1)))
                    p.x += out[1] * (out[0] + R)
                    p.y += out[2] * (out[0] + R)

    @staticmethod
    def _length(pts):
        """A path's length (`pts` in tiles) in world units."""
        return sum(math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) * T for i in range(len(pts) - 1))

    @staticmethod
    def _pingpong(total, u, pause=0.0):
        """`u` units into a ping-pong walk over a span `total` units long that stands still `pause` units at each end
        (already facing back): (how far along the span, walking back?)."""
        total = total or 1
        s = u % (2 * (total + pause))
        if s <= total:
            return s, False
        if s <= total + pause:
            return total, True  # at the far end: turned around, not moving yet
        if s <= 2 * total + pause:
            return 2 * total + pause - s, True
        return 0.0, False  # back at the start: turned around again

    @staticmethod
    def _at(pts, s, back=False):
        """The point `s` units along the path `pts` (tiles), as world units, and the way you face there (radians)."""
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            ln = math.hypot(b[0] - a[0], b[1] - a[1]) * T
            if s <= ln or i == len(pts) - 2:
                f = min(1.0, s / ln) if ln else 0
                face = math.atan2(b[1] - a[1], b[0] - a[0]) + (math.pi if back else 0)
                return (a[0] + (b[0] - a[0]) * f + .5) * T, (a[1] + (b[1] - a[1]) * f + .5) * T, face
            s -= ln
        b = pts[-1]
        return (b[0] + .5) * T, (b[1] + .5) * T, 0.0

    @classmethod
    def _along(cls, pts, u, pause=0.0):
        """Where you are `u` units along a ping-pong walk of the path `pts` (tiles), as world units, and which way you
        face (radians, world x/y). At each end you stand still for `pause` units of the walk, already facing back."""
        s, back = cls._pingpong(cls._length(pts), u, pause)
        return cls._at(pts, s, back)

    @staticmethod
    def pack_size(e, total):
        """Goblins in a pack: its `n`, fewer if the path is shorter than the file plus 2 tiles (brief step 1)."""
        n, gap = e.get("n", 3), e.get("gap", 0.9) * T
        while n > 1 and (n - 1) * gap + 2 * T > total:
            n -= 1
        return n

    def _enemy_pos(self, e):
        sp = e.get("speed", 1.0) * self.enemy_mult
        if e["type"] in ("patrol", "pack"):
            pts = e["path"]
            total = self._length(pts) or 1
            pause = 70 * sp * TURN_PAUSE
            # goblins (pack): a few in single file, `gap` tiles apart along the path. Owner: "there is no reason for 3
            # monsters to be pacing on top of each other": the file turns as a group (brief step 1). The rear goblin
            # ping-pongs over the path shortened by the file's length; at each end they all stop and face back, and
            # the last one leads the way back. Still a pure formula of self.t (tech I4); a wolf is a file of one.
            n = self.pack_size(e, total) if e["type"] == "pack" else 1
            gap = e.get("gap", 0.9) * T
            span = total - (n - 1) * gap
            u = self.t * 70 * sp + e["ph"] * (span + pause) * 2
            s, back = self._pingpong(span, u, pause)
            at = [self._at(pts, s + (n - 1 - k) * gap, back) for k in range(n)]  # k = 0 heads the file going out
            e["x"], e["y"] = at[0][0], at[0][1]
            e["pts"] = [(x, y) for x, y, _ in at]
            e["face"] = [f for _, _, f in at]
        elif e["type"] == "guard":
            # a troll guards its spot and lunges at whoever comes within `reach` tiles, then lumbers back
            hx, hy = (e["c"][0] + .5) * T, (e["c"][1] + .5) * T
            if "x" not in e:
                e.update(x=hx, y=hy, st="idle", tt=0.0)
            dt = 1 / self.TICK
            e["tt"] = max(0.0, e["tt"] - dt)
            reach = e.get("reach", 2.5) * T
            if e["st"] == "idle" and e["tt"] <= 0:
                near = [p for p in self.players.values() if p.alive and dist(p.x, p.y, hx, hy) < reach]
                if near:  # it aims where you are now, rears up for `windup` s (the tell), then lunges there
                    tgt = min(near, key=lambda p: dist(p.x, p.y, hx, hy))
                    e.update(st="windup", tx=tgt.x, ty=tgt.y, tt=e.get("windup", 0.0))
            if e["st"] == "windup" and e["tt"] <= 0:
                e.update(st="lunge", tt=0.7)
            if e["st"] == "lunge":
                d = dist(e["tx"], e["ty"], e["x"], e["y"])
                stepd = 260 * sp * dt
                if d <= stepd or e["tt"] <= 0:
                    e.update(st="back")
                else:
                    e["x"] += (e["tx"] - e["x"]) / d * stepd
                    e["y"] += (e["ty"] - e["y"]) / d * stepd
            elif e["st"] == "back":
                d = dist(hx, hy, e["x"], e["y"])
                stepd = 60 * sp * dt
                if d <= stepd:
                    e.update(x=hx, y=hy, st="idle", tt=1.2)
                else:
                    e["x"] += (hx - e["x"]) / d * stepd
                    e["y"] += (hy - e["y"]) / d * stepd
            e["pts"] = [(e["x"], e["y"])]
        elif e["type"] == "charge":
            # a centaur gallops in a straight line from a to b, stops and turns, and charges back
            (ac, ar), (bc, br) = e["a"], e["b"]
            ln = math.hypot(bc - ac, br - ar) * T or 1
            run, rest = ln / (200 * sp), e.get("rest", 1.0)
            k = (self.t + e["ph"] * 2 * (run + rest)) % (2 * (run + rest))
            f = min(1.0, k / run) if k < run + rest else 1 - min(1.0, (k - run - rest) / run)
            e["x"], e["y"] = (ac + (bc - ac) * f + .5) * T, (ar + (br - ar) * f + .5) * T
            e["pts"] = [(e["x"], e["y"])]
        elif e["type"] == "spin":
            cx, cy = (e["c"][0] + .5) * T, (e["c"][1] + .5) * T
            arms, rad = e.get("arms", 1), e["radius"] * T
            balls = e.get("balls", 1)
            ang = self.t * 1.6 * sp * e.get("dir", 1)
            pts = []
            for k in range(arms):
                a = ang + 2 * math.pi * k / arms
                for j in range(1, balls + 1):
                    pts.append((cx + math.cos(a) * rad * j / balls, cy + math.sin(a) * rad * j / balls))
            e["pts"] = pts
            e["x"], e["y"] = cx, cy
        elif e["type"] == "chase":
            c0, r0, c1, r1_ = e["zone"]
            if "x" not in e:
                e["x"], e["y"] = (c0 + c1 + 1) / 2 * T, (r0 + r1_ + 1) / 2 * T
            inside = [p for p in self.players.values() if p.alive and c0 * T <= p.x <= (c1 + 1) * T
                      and r0 * T <= p.y <= (r1_ + 1) * T]
            if inside:
                tgt = min(inside, key=lambda p: dist(p.x, p.y, e["x"], e["y"]))
                d = dist(tgt.x, tgt.y, e["x"], e["y"]) or 1
                stepd = 60 * sp / self.TICK
                e["x"] += (tgt.x - e["x"]) / d * stepd
                e["y"] += (tgt.y - e["y"]) / d * stepd
                e["hd"], e["wt"] = math.atan2(tgt.y - e["y"], tgt.x - e["x"]), None
            else:
                self._wander(e, sp)
            # game-designer: it never leaves its zone (centre kept in the zone box minus its body radius), so its reach
            # stays within zone + 0.63 tiles and can't spill onto a band's run-out or another hazard's reach
            e["x"], e["y"] = self._in_zone(e, e["x"], e["y"])
            e["pts"] = [(e["x"], e["y"])]
        elif e["type"] == "boom":
            # a volley on a spot (owner: "all hazards must be either monsters themselves or created by monsters (firing
            # arrows at a spot, dragon shooting fire at a spot)"): an archer (or a dragon, `by`) at its post off the path
            # takes aim for `fuse` s (the marked ring fills up), then everything within `radius` tiles is hit for
            # `blast` s; once every `every` s, each on its own phase. Always drawn: nothing invisible kills.
            if "src" not in e:
                e["src"] = self._post_for(e["c"])
            every, fuse, blast = e.get("every", 3.5), e.get("fuse", 1.5), e.get("blast", 0.35)
            k = (self.t + e["ph"] * every) % every
            was = e.get("live", False)
            e["live"] = k >= every - blast
            e["fz"] = 1.0 if e["live"] else max(0.0, (k - (every - blast - fuse)) / fuse)
            e["x"], e["y"] = (e["c"][0] + .5) * T, (e["c"][1] + .5) * T
            e["pts"] = [(e["x"], e["y"])]
            if e["live"] and not was:
                self.emit("boom", x=r1(e["x"]), y=r1(e["y"]), r=r1(e.get("radius", 1.2) * T), by=e.get("by", "archer"))

    def _post_for(self, c):
        """Where a shooter stands for a target tile: the nearest wall/void tile 2-4 tiles away (off the path), world units."""
        best, bd = None, 1e9
        for r in range(c[1] - 4, c[1] + 5):
            for cc in range(c[0] - 4, c[0] + 5):
                d = math.hypot(cc - c[0], r - c[1])
                if 2 <= d <= 4 and not (0 <= r < self.rows and 0 <= cc < self.cols and self.grid[r][cc] not in DEADLY):
                    if abs(d - 2.5) < bd:
                        best, bd = (cc, r), abs(d - 2.5)
        cc, r = best or (c[0], c[1] - 3)
        return ((cc + .5) * T, (r + .5) * T)

    def _clear_line(self, x0, y0, x1, y1):
        """True when the straight walk from (x0, y0) to (x1, y1) never touches a wall tile (any real position, not cells)."""
        n = max(1, int(dist(x0, y0, x1, y1) / (T / 4)))
        return all(self.tile(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) not in DEADLY for i in range(n + 1))

    @staticmethod
    def _in_zone(e, x, y):
        """(x, y) clamped to a chaser's zone box (world units) shrunk by its body radius (less if the zone is narrower)."""
        c0, r0, c1, r1_ = e["zone"]
        pad = ENEMY_R * e.get("size", 1.0)
        px, py = min(pad, (c1 + 1 - c0) * T / 2), min(pad, (r1_ + 1 - r0) * T / 2)
        return (min(max(x, c0 * T + px), (c1 + 1) * T - px), min(max(y, r0 * T + py), (r1_ + 1) * T - py))

    def _wander(self, e, sp):
        """Owner: a chaser that isn't tracking anyone must "roam around randomly ... pick a random point on a circle in
        front of them and walk that way unless its into a wall" (it used to stand still and block the path forever)."""
        stepd = WANDER_SPEED * sp / self.TICK
        h = e.get("hd")
        if h is None:
            h = e["hd"] = self.rng.uniform(-math.pi, math.pi)
        wt = e.get("wt")
        if not wt or dist(wt[0], wt[1], e["x"], e["y"]) <= stepd:
            wt = None
            for k in range(16):
                # first try ahead (within 60 degrees of the heading); boxed in, widen until it turns around
                a = h + self.rng.uniform(-1, 1) * (math.pi / 3 if k < 10 else math.pi)
                tx, ty = e["x"] + math.cos(a) * WANDER_R * T, e["y"] + math.sin(a) * WANDER_R * T
                if "zone" in e:  # stay in the zone: a hop that the zone's edge cuts short to under half a tile is no hop
                    tx, ty = self._in_zone(e, tx, ty)
                    if dist(tx, ty, e["x"], e["y"]) < T / 2:
                        continue
                if self._clear_line(e["x"], e["y"], tx, ty):
                    wt = (tx, ty)
                    break
            e["wt"] = wt
            if not wt:
                return
        d = dist(wt[0], wt[1], e["x"], e["y"]) or 1
        e["hd"] = math.atan2(wt[1] - e["y"], wt[0] - e["x"])
        e["x"] += (wt[0] - e["x"]) / d * min(stepd, d)
        e["y"] += (wt[1] - e["y"]) / d * min(stepd, d)

    def _deaths(self, dt):
        for p in self.players.values():
            if not p.alive or p.ready > 0:
                continue
            why = None
            sunk, p.sunk = p.sunk, None
            if sunk:  # this tick's move touched the snow bank: dead where it touched
                p.x, p.y = sunk
                why = self._snow_death(p)
            elif self.PRESET.bank_touch:
                if self.contact(p.x, p.y):  # touching without moving there (e.g. put there): dead all the same
                    why = self._snow_death(p)
                p.over = 0.0
            elif self.tile(p.x, p.y) in DEADLY:
                p.over += dt
                if p.over > self.PRESET.grace * (1.5 if self.diff == "easy" else 1.0):
                    why = self._snow_death(p)
            else:
                p.over = 0.0
            # owner: "the checkpoints are safe areas with bricks that no monsters can attack you on"
            safe = self.PRESET.sugar and self.touching(p.x, p.y, "C") and self.tile(p.x, p.y) == "C"
            for e in ([] if safe else self.enemies):
                if e["type"] == "boom":  # only the blast kills, and only inside its (always drawn) ring
                    if e.get("live") and dist(p.x, p.y, e["x"], e["y"]) < R + e.get("radius", 1.2) * T:
                        why = e.get("what", "a volley of arrows")
                    continue
                for ex, ey in e.get("pts", []):
                    if dist(p.x, p.y, ex, ey) < R + ENEMY_R * e.get("size", 1.0):  # trolls are wider
                        why = e.get("what", "monster")
            if why:
                self._die(p, why)

    def _snow_death(self, p):
        """What the death toast says when the snow got you."""
        if self.PRESET.boots and p.slid:  # Polar: say what went wrong on the ice
            return "slid into a snowdrift" + ("" if p.boots else " (no boots: aim from the snow)")
        if self.PRESET.bank_touch and p.last == "m" and p.skates and "m" in self.PRESET.skates:
            # brief step 1: purple ice sends people into the bank; say why, so the failure is readable
            return "steered into the bank on mirror ice (purple flips your steering)"
        return self.L.get("death", "snow")

    def _team_wipes(self):
        """Race: a team with every member down is out of this level (last standing: out of the race). In free for all
        by finish order you start over instead, so nobody runs out."""
        if self.ffa and self.race_win != "last standing":
            return
        for t in sorted(self._teams() - self.out - set(self.finished) - set(self.eliminated)):
            if all(not p.alive for p in self.players.values() if p.team == t):
                self._knock_out(t, "team_out")

    def _knock_out(self, t, why):
        self.out.add(t)
        if self.race_win == "last standing":
            self.eliminated.append(t)
            for p in self.players.values():
                if p.team == t:
                    self._bench(p)
            self.emit("eliminated", team=t, name=self._team_name(t), why=why)
        else:
            self.emit(why, team=t, name=self._team_name(t))

    def waiting_rival(self) -> bool:
        """A race with one team present isn't scored (game-designer 6: non-roster-locked, a rival may drop in): the
        maze stays playable and the HUD says "Waiting for a rival"."""
        return self.race and len(self._teams()) < 2

    def _practice(self, living):
        """Racing alone: the exit or a wipe sends the team back to the start of the level, nothing is scored."""
        if any(self.touching(p.x, p.y, "E") for p in living) or (self.players and not living):
            for p in self.players.values():
                self._respawn(p)
            self.level_time = 0.0
            self.emit("practice")

    def _finish(self, p):
        """Race: the first player of a team to reach the exit finishes the level for the team; the team watches."""
        t = p.team
        self.finished.append(t)
        for q in self.players.values():
            if q.team == t:
                self._bench(q)
        if self.close_in is None:
            self.close_in = CLOSE_TIME
        self.emit("finish", team=t, name=self._team_name(t), place=len(self.finished), who=p.name,
                  close=self.close_in)

    def _race_check(self, dt):
        """Race: the level ends when every team still in has finished or is out; last standing ends at one team."""
        if self.close_in is not None:
            self.close_in -= dt
            if self.close_in <= 0:  # too slow: out of the level (last standing: out of the race)
                for t in sorted(self._teams() - self.out - set(self.finished) - set(self.eliminated)):
                    self._knock_out(t, "too_slow")
                self.close_in = 0.0
        teams = self._teams()
        alive = teams - set(self.eliminated)
        if self.race_win == "last standing" and len(teams) >= 2 and len(alive) <= 1:
            self._race_over(sorted(alive))
            return
        if teams and not (alive - self.out - set(self.finished)):
            if not self.finished:
                self.emit("all_out")
            self._level_done(None)

    def _die(self, p, why):
        p.alive = False
        p.act.clear()  # death ends the trip (at death, not at revive); the inventory stays (SW9)
        p.deaths += 1
        p.respawn_in = FFA_RESPAWN
        # the body rests on the nearest safe tile so teammates can reach it
        p.body = self._safe_near(p.x, p.y)
        self.emit("die", x=r1(p.x), y=r1(p.y), who=p.name, why=why, c=p.color)

    def _safe_near(self, x, y):
        """The nearest point where a body lies fully on safe ground (any point, not a tile centre)."""
        if self.tile(x, y) not in DEADLY:
            return x, y
        c0, r0 = int(x // T), int(y // T)
        best, bd = (x, y), 1e9
        for r in range(r0 - 3, r0 + 4):
            for c in range(c0 - 3, c0 + 4):
                if 0 <= r < self.rows and 0 <= c < self.cols and self.grid[r][c] not in DEADLY | SOLID:
                    cx = min(max(x, c * T + R), (c + 1) * T - R)
                    cy = min(max(y, r * T + R), (r + 1) * T - R)
                    d = dist(x, y, cx, cy)
                    if d < bd:
                        best, bd = (cx, cy), d
        return best

    def _revives(self):
        if self.PRESET.milestones:
            self._milestones()
        if self.PRESET.revive_touch and not self.ffa:
            for p in self.players.values():
                if p.alive or p.body is None or p.team in self.out:
                    continue
                for q in self.players.values():
                    if q.alive and q.team == p.team and dist(q.x, q.y, *p.body) < R * 2 + 8:
                        if self.PRESET.milestones:  # owner: you come back at your team's milestone
                            self._respawn(p)
                            q.saves += 1
                            self.emit("revive", x=r1(p.x), y=r1(p.y), who=p.name, by=q.name)
                            break
                        p.alive, p.over = True, 0.0
                        p.x, p.y = p.body
                        p.body = None
                        p.a, p.tx, p.ty = q.a, None, None
                        q.saves += 1
                        self.emit("revive", x=r1(p.x), y=r1(p.y), who=p.name, by=q.name)
                        break
        # checkpoints: remember the newest one; Polar revives the whole team there
        for q in self.players.values():
            hit = q.alive and self.touching(q.x, q.y, "C")
            if not hit:
                continue
            c, r = hit[0]
            band = self.band_of.get((c, r))
            if band is not None and self.bands:
                continue  # a band counts when you cross it (_one_way), not when you touch it
            if band is not None:  # a band: only the next one along counts (a band behind you doesn't move you back)
                if band <= self.band_at:
                    continue
                self.band_at = band
            if self.checkpoint != (c, r):
                self.checkpoint = (c, r)
                self.emit("checkpoint", x=(c + .5) * T, y=(r + .5) * T, who=q.name,
                          **({"band": band, "of": self.bands_n} if band else {}))
                if self.PRESET.revive_checkpoint:
                    for p in self.players.values():
                        if not p.alive and p.team == q.team and not p.benched:
                            self._respawn(p)
                            p.boots = q.boots or p.boots
                            self.emit("revive", x=r1(p.x), y=r1(p.y), who=p.name, by=q.name)

    def _teleports(self):
        """Step on a teleporter (T) and you come out at its pair, still heading the same way (not a milestone)."""
        for p in self.players.values():
            if not p.alive or p.tele_cd > 0:
                continue
            to = next((self.teleports[k] for k in self.touching(p.x, p.y, None) if k in self.teleports), None)
            if to is None:
                continue
            fx, fy = p.x, p.y
            p.x, p.y = (to[0] + .5) * T, (to[1] + .5) * T
            self._next(p)  # through a teleporter: on with the queue (the old click is behind)
            p.tele_cd = 0.6
            self.emit("teleport", who=p.name, fx=r1(fx), fy=r1(fy), x=r1(p.x), y=r1(p.y))

    def _milestones(self):
        """Reaching a milestone (M) makes it your team's respawn point and brings your living teammates onto it."""
        for q in self.players.values():
            hit = q.alive and not self.ffa and self.touching(q.x, q.y, "M")
            if not hit:
                continue
            key = hit[0]
            if self.milestone.get(q.team) == key:
                continue
            self.milestone[q.team] = key
            mates = [p for p in self.players.values() if p.team == q.team and p.alive and p is not q]
            for i, p in enumerate(mates):
                p.x, p.y = self._spawn_point(i + 1, q.team)
                p.on_ice, p.tx, p.ty, p.boosted = False, None, None, 0.0
            self.emit("milestone", x=(key[0] + .5) * T, y=(key[1] + .5) * T, who=q.name, team=q.team,
                      brought=[p.name for p in mates])

    def _pickups(self):
        for p in self.players.values():
            if not p.alive:
                continue
            # an item is a small thing lying at its spot: you grab it when your body touches it, from any side
            near = [k for k, ch in self.items.items() if dist(p.x, p.y, (k[0] + .5) * T, (k[1] + .5) * T) < R + ITEM_R]
            for key in near:
                self._grab(p, key, self.items[key])

    def _grab(self, p, key, item):
        if item == "B":
            if not p.boots:
                p.boots = True
                self.emit("boots", who=p.name, x=r1(p.x), y=r1(p.y))
        elif item == "K":  # stays on the map: every player grabs their own pair
            if not p.skates:
                p.skates = True
                self.emit("skates", who=p.name, x=r1(p.x), y=r1(p.y))
        elif item == "o":  # into the inventory (points come when you eat it); a full inventory leaves it lying there
            if p.inv < INV_SLOTS:
                del self.items[key]
                p.inv += 1
                self.emit("candy", x=r1(p.x), y=r1(p.y), who=p.name)
        elif item == "*":
            del self.items[key]
            self.continues += 1
            p.score += 50
            self.team_score += 50
            self.emit("golden", x=r1(p.x), y=r1(p.y), who=p.name)

    def time_bonus(self):
        """Polar: 2 points per second under the level's par, at most PAR_CAP."""
        par = self.L.get("par")
        if not self.PRESET.par_score or not par:
            return 0
        return int(min(PAR_CAP, max(0.0, PAR_BONUS * (par - self.level_time))))

    def continues_bonus(self):
        """Polar, at the end of the game: 50 points per continue left."""
        return CONTINUE_POINTS * max(0, self.continues) if self.PRESET.par_score else 0

    def _level_done(self, by=None):
        bonus = self.time_bonus()
        self.team_score += CLEAR_POINTS + bonus
        self.times.append(round(self.level_time, 1))
        winner = None
        if self.race:
            n = len(self._teams())
            for place, t in enumerate(self.finished):
                self.points[t] = self.points.get(t, 0) + max(1, n - place)
            winner = self.finished[0] if self.finished else None
            if winner is not None:
                self.wins[winner] = self.wins.get(winner, 0) + 1
        self.emit("level", n=self.level_i + 1, name=self.L["name"], t=round(self.level_time, 1),
                  **({"clear": CLEAR_POINTS, "bonus": bonus, "par": self.L.get("par")} if self.PRESET.par_score else {}),
                  winner=None if winner is None else self._team_name(winner),
                  order=[self._team_name(t) for t in self.finished])
        if self.level_i + 1 >= len(self.PRESET.levels) and self.race:
            if self.race_win == "last standing":  # several teams survived every level: first of them out of the last
                alive = [t for t in self.finished if t not in self.eliminated]
                rest = sorted(set(self._teams()) - set(self.eliminated) - set(alive))
                self._race_over(alive + rest)
                return
            standings = sorted(self.points.items(), key=lambda kv: -kv[1])
            best = standings[0][1] if standings else 0
            top = [t for t, v in standings if v == best]
            others = ", ".join(f"{self._team_name(t)} {v}" for t, v in standings if v != best)
            self.result = ("nobody finished a level" if not top else
                           f"{' and '.join(self._team_name(t) for t in top)} won the race with {best} points"
                           + (f" ({others})" if others else ""))
            return
        if self.level_i + 1 >= len(self.PRESET.levels):
            deaths = sum(p.deaths for p in self.players.values())
            extra = self.continues_bonus()
            self.team_score += extra
            left = max(0, self.continues)
            tail = f", +{extra} for {left} continue{'s' if left != 1 else ''} left" if self.PRESET.par_score else ""
            self.result = f"escaped all {len(self.PRESET.levels)} levels! ({deaths} deaths, {self.team_score} points{tail})"
            return
        self.level_i += 1
        if self.level_i % 2 == 0:
            self.continues += 1
        self._load()

    def _race_over(self, order):
        """Last standing: `order` = the teams still in, best first (usually just one)."""
        if not order:
            last = self.eliminated[-1:] or []
            self.result = ("nobody is left standing" if not last else
                           f"nobody is left standing ({self._team_name(last[0])} went out last)")
        else:
            them = "the last one standing" if self.ffa else "the last team standing"
            self.result = (f"{self._team_name(order[0])} is {them}" if len(order) == 1 else
                           f"{self._team_name(order[0])} won the race: first of the {len(order)} still standing")
        self.emit("gameover")

    def _team_name(self, t):
        if self.ffa:
            return next((p.name for p in self.players.values() if p.team == t), "?")
        return TEAM_NAMES[t % 4]

    # ---------------------------------------------------------------- view
    def static_level(self):
        """The level as it changes per send (small); the map itself goes in static() once per level."""
        return {"i": self.level_i, "v": self.static_version, "name": self.L["name"], "hint": self.L.get("hint", ""),
                "t": T, "tp": [[list(a), list(b)] for a, b in self.teleports.items()],
                # ripples on the ice (looks only: they never change steering): epicenter (tiles), amp (m),
                # freq (rings per tile), reach; the ice is shaped in frozen rings
                "rp": self.L.get("ripples", []),
                # Shroom World: each shroom branch's junction tile (the L1 "a side path: a shroom" tip's moment)
                **({"br": [b["junction"] for b in self.L["branches"]]} if self.L.get("branches") else {})}

    def static(self):
        """Sent once per level to each socket (the room resends when static_version changes): the map."""
        return {"v": self.static_version, "map": ["".join(r) for r in self.grid],
                # Shroom World's bands (SW15), in order: [fx, fy, near, far, lo, hi] (forward normal, edge lines
                # s = fx*x + fy*y, lateral span l = -fy*x + fx*y; world units) for the art's chevrons and the HUD
                **({"bd": [b.view() for b in self.bands]} if self.bands else {})}

    def view(self, pid):
        me = self.players.get(pid)
        return {
            "lvl": self.static_level(), "n_levels": len(self.PRESET.levels), "cont": max(0, self.continues), "free": self.level_i == 0,
            "score": self.team_score, "lt": round(self.level_time, 1),
            "items": [[c, r, ch] for (c, r), ch in self.items.items()],
            "pl": [{"id": p.pid, "n": p.name, "c": p.color, "x": r1(p.x), "y": r1(p.y), "a": round(p.a, 2),
                    "al": p.alive, "bn": p.benched, "tm": p.team, "b": p.body and [r1(p.body[0]), r1(p.body[1])], "ice": p.on_ice,
                    "bt": p.boots, "sk": p.skates, "bo": round(p.boosted, 1), "bc": round(p.boost_cd, 1), "su": len(p.act), "rd": round(p.ready, 1), "d": p.deaths, "sv": p.saves, "s": p.score,
                    "q": ([[r1(p.tx), r1(p.ty)]] if p.tx is not None else []) + route.view(p.route, r1),
                    # Shroom World (SW8): only your own entry carries your inventory and the seconds left on each
                    # active shroom; everyone sees the active count (su: trip visuals)
                    **({"inv": p.inv, "act": [max(0, round(e - self.t)) for e in p.act], "cr": p.crossed}
                       if p is me and self.PRESET.sugar else {})}
                   for p in self.players.values()],
            "en": [{"k": e["type"], "w": e.get("what", ""), "p": [[r1(x), r1(y)] for x, y in e.get("pts", [])],
                    "c": [r1(e.get("x", 0)), r1(e.get("y", 0))], **({"f": [round(f, 2) for f in e["face"]]} if "face" in e else {}),
                    # a troll's lunge: how far, from where (drawn as a dashed ring so the danger is never hidden)
                    **({"r": r1(e.get("reach", 2.5) * T), "h": [r1((e["c"][0] + .5) * T), r1((e["c"][1] + .5) * T)],
                        "wu": e.get("st") == "windup"} if e["type"] == "guard" else {}),
                    # a puffball: blast radius, how far its fuse has burnt (0..1) and whether it's blasting right now
                    **({"r": r1(e.get("radius", 1.2) * T), "h": [r1((e["c"][0] + .5) * T), r1((e["c"][1] + .5) * T)], "fz": round(e.get("fz", 0), 2),
                        "bl": e.get("live", False), "by": e.get("by", "archer"),
                        "s": [r1(e["src"][0]), r1(e["src"][1])] if "src" in e else None} if e["type"] == "boom" else {})}
                   for e in self.enemies],
            "me": me and {"id": me.pid, "alive": me.alive, "tm": me.team},
            "mode": self.mode, "wr": self.waiting_rival(), "out": sorted(self.out), "wins": {str(k): v for k, v in self.wins.items()},
            "rw": self.race_win, "fin": self.finished, "elim": self.eliminated,
            "pts": {str(k): v for k, v in self.points.items()},
            "close": None if self.close_in is None else round(max(0.0, self.close_in), 1),
            "ms": {str(k): [c, r] for k, (c, r) in self.milestone.items()},
            "rules": {"boots": self.PRESET.boots, "skates": self.PRESET.skates, "boost": self.PRESET.boost, "sugar": self.PRESET.sugar,
                      "touch": self.PRESET.revive_touch and self.mode != "free for all", "cp": self.PRESET.revive_checkpoint,
                      "milestones": self.PRESET.milestones},
        }
