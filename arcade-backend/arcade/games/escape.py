"""The escape engine behind Ice Shenanigans, Polar Pickup and Sugar Rush Funhouse (docs/arcade/escape-games.md).
A co-op team crosses tile-grid levels. On ice you never stop: you only choose where you face, and you turn at a
limited rate. Off the path (#) is death. Each game is a Preset: how you revive, whether you can steer on ice, what
there is to collect.

Tiles: # deadly  . ice  m mirror ice (steering reversed)  f fast ice  u black ice (no steering, even with skates)
       T teleporter (one way; the level's "teleports" list pairs it with where it sends you)  M milestone
       b g j walking paths (bricks, grass, festive snowy path): ground, no sliding
       _ ground  S start  C checkpoint  E exit
       B boots (Polar: steer on ice)  K ice skates (Ice: steer on the preset's `skates` ice; kept for the whole game)
       p penguin to rescue (Polar)  o candy (Sugar)  * golden candy (+1 continue)
"""
import math
from dataclasses import dataclass

from .base import BaseGame, dist, num, r1

T = 32  # tile size in world units
R = 9  # player radius
ICE_SPEED, FAST, WALK, TURN = 210.0, 1.65, 150.0, 5.5
ENEMY_R = 11
READY = 1.5  # after a (re)spawn: frozen and safe for this long, so a held key can't chain-kill you
DEADLY = set("#")
ICE = set(".mfu")
UNSTEERABLE = set("u")
GROUND = "_SCEMTBKpo*bgj"  # tiles you can stand on still (spawns spread over these)
FFA_RESPAWN = 1.0  # free for all: seconds after a death until you start over at the beginning
TEAM_NAMES = ["Red team", "Blue team", "Green team", "Gold team"]
BOOST_SPEED, BOOST_TIME, BOOST_EVERY = 1.8, 2.0, 10.0  # owner: every 10 s, 2 s long, ice only, no steering  # owner: ice you can't steer on, even with skates


@dataclass(frozen=True)
class Preset:
    name: str
    levels: list
    revive_touch: bool = True  # sliding/walking over a teammate's body revives them
    revive_checkpoint: bool = False  # reaching a checkpoint revives the whole team
    boots: bool = False  # steering on ice needs boots (B)
    boost: bool = False  # Space: a burst of speed on ice (BOOST_*), no steering while it lasts
    milestones: bool = False  # M tiles: reaching one brings your living teammates there and makes it your respawn
    modes: bool = False  # co-op, 2-4 team race or free for all (the "mode" setting); revives at the team's milestone
    skates: str = ""  # ice tiles you can only steer on with ice skates (K), which you keep for the rest of the game
    sugar: bool = False  # candy (o) fills the sugar meter; 100 = crash
    grace: float = 0.1  # seconds you may hang over a deadly tile


class Player:
    def __init__(self, pid, name, color):
        self.pid, self.name, self.color = pid, name, color
        self.x = self.y = 0.0
        self.a = 0.0
        self.alive = True
        self.body = None  # where they died
        self.tx = self.ty = None  # click target
        self.kx = self.ky = 0.0  # keyboard direction
        self.on_ice = False
        self.over = 0.0  # time spent over a deadly tile
        self.boots = False
        self.boosted = 0.0  # seconds of boost left
        self.boost_cd = 0.0  # seconds until the next boost
        self.team = 0
        self.tele_cd = 0.0  # just teleported: don't bounce straight back
        self.respawn_in = 0.0  # free for all: counts down to starting over
        self.skates = False  # owner: once picked up, owned forever (dying and new levels keep them)
        self.sugar = 0.0
        self.deaths = self.saves = self.score = 0
        self.ready = 0.0


class EscapeGame(BaseGame):
    PRESET: Preset = None
    MAX_BOTS = 0
    TICK = 30
    SEND_EVERY = 2

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        diff = self.settings.get("difficulty", "normal")
        self.diff = diff if diff in ("easy", "normal", "hard") else "normal"
        self.enemy_mult = {"easy": 0.7, "normal": 1.0, "hard": 1.25}[self.diff]
        self.continues = {"easy": 5, "normal": 3, "hard": 2}[self.diff]
        n = len(self.PRESET.levels)
        self.level_i = int(num(self.settings.get("start_level", 1), 1, 1, n)) - 1
        self.start_level = self.level_i
        mode = str(self.settings.get("mode", "co-op")) if self.PRESET.modes else "co-op"
        self.ffa = mode == "free for all"
        self.n_teams = {"2 teams": 2, "3 teams": 3, "4 teams": 4}.get(mode, 1)
        self.mode = mode if (self.ffa or self.n_teams > 1) else "co-op"
        self.race = self.mode != "co-op"
        self.wins: dict = {}  # team (free for all: player) -> levels won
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
        self.milestone: dict = {}  # team -> (col, row) of its milestone (its respawn point)
        # teleporters: from (col, row) -> to (col, row); a T tile without a pair does nothing
        self.teleports = {tuple(a): tuple(b) for a, b in L.get("teleports", [])}
        self.out: set = set()  # race: teams with every member down (out of this level)
        self.items = {(c, r): ch for r, row in enumerate(self.grid) for c, ch in enumerate(row) if ch in "BKpo*"}
        self.penguins = [{"home": (c, r), "x": (c + .5) * T, "y": (r + .5) * T, "lead": None, "saved": False}
                         for (c, r), ch in self.items.items() if ch == "p"]
        self.enemies = [dict(e, ph=self.rng.random()) for e in L.get("enemies", [])]
        self.level_time = 0.0
        for p in self.players.values():
            self._respawn(p, reset=True)

    def tile(self, x, y) -> str:
        c, r = int(x // T), int(y // T)
        if 0 <= r < self.rows and 0 <= c < self.cols:
            return self.grid[r][c]
        return "#"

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

    def _respawn(self, p, reset=False):
        i = list(self.players).index(p.pid)
        p.x, p.y = self._spawn_point(i, p.team)
        p.alive, p.body, p.over = True, None, 0.0
        p.respawn_in = 0.0
        p.boosted = 0.0
        p.ready = READY
        p.tx = p.ty = None
        p.on_ice = False
        p.sugar = 0.0
        if reset:
            p.boots = False
        p.a = self.L.get("face", 0.0)

    # ---------------------------------------------------------------- players
    def add_player(self, pid, name):
        if pid in self.players:
            return True
        if len(self.players) >= 8:
            return False
        p = Player(pid, name, len(self.players))
        n = len(self.players)
        p.team = n if self.ffa else n % self.n_teams
        self.players[pid] = p
        self.names[pid] = name
        self._respawn(p, reset=True)
        return True

    def command(self, pid, msg):
        p = self.players.get(pid)
        if not p:
            return
        if "tx" in msg:
            p.tx = num(msg.get("tx"), p.x, -T, self.cols * T + T)
            p.ty = num(msg.get("ty"), p.y, -T, self.rows * T + T)
        if msg.get("boost") and self.PRESET.boost and p.alive and p.ready <= 0 and p.boost_cd <= 0 \
                and self.tile(p.x, p.y) in ICE:
            p.boosted, p.boost_cd = BOOST_TIME, BOOST_EVERY
            self.emit("boost", who=p.name, x=r1(p.x), y=r1(p.y))
        if "kx" in msg:
            p.kx, p.ky = num(msg.get("kx"), 0, -1, 1), num(msg.get("ky"), 0, -1, 1)
            if p.kx or p.ky:
                p.tx = p.ty = None

    def _desired(self, p):
        """The direction the player asks for, or None."""
        if p.kx or p.ky:
            return math.atan2(p.ky, p.kx)
        if p.tx is not None:
            if dist(p.x, p.y, p.tx, p.ty) < 4:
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
            p.boost_cd = max(0.0, p.boost_cd - dt)
            p.tele_cd = max(0.0, p.tele_cd - dt)
            if self.ffa and not p.alive:  # free for all: no revives, you start over at the beginning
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
        self._penguins()
        if self.result:
            return
        living = [p for p in self.players.values() if p.alive]
        if self.race:
            self._team_wipes()
            if self.result:
                return
        elif self.players and not living:
            if self.level_i > 0:  # level 1 is a warm-up: wipes there are free
                self.continues -= 1
            if self.continues < 0:
                self.result = f"out of continues on level {self.level_i + 1}: {self.L['name']}"
                self.emit("gameover")
                return
            self.emit("continue", left=self.continues)
            for p in self.players.values():
                self._respawn(p)
            for pg in self.penguins:
                if not pg["saved"]:
                    pg["lead"] = None
        for p in living:
            if p.alive and self.tile(p.x, p.y) == "E":
                self._level_done(p)
                break

    def _move(self, p, dt):
        tile = self.tile(p.x, p.y)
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
            if want is not None and can_steer:
                if tile == "m":
                    want = p.a - (((want - p.a + math.pi) % (2 * math.pi)) - math.pi)  # mirrored turn
                diff = ((want - p.a + math.pi) % (2 * math.pi)) - math.pi
                turn = TURN * dt
                p.a += max(-turn, min(turn, diff))
            sp = ICE_SPEED * (FAST if tile == "f" else 1.0) * (BOOST_SPEED if p.boosted > 0 else 1.0)
            p.x += math.cos(p.a) * sp * dt
            p.y += math.sin(p.a) * sp * dt
            if p.tx is not None and dist(p.x, p.y, p.tx, p.ty) < 12:
                p.tx = p.ty = None  # reached the click: keep sliding, stop steering
        else:
            p.on_ice = False
            p.boosted = 0.0  # the boost only works on ice
            if want is None:
                return
            p.a = want
            sp = WALK * (1 + 0.8 * p.sugar / 100 if self.PRESET.sugar else 1.0)
            stepd = sp * dt
            if p.tx is not None:
                stepd = min(stepd, dist(p.x, p.y, p.tx, p.ty))
            p.x += math.cos(p.a) * stepd
            p.y += math.sin(p.a) * stepd

    @staticmethod
    def _along(pts, u):
        """Where you are `u` units along a ping-pong walk of the path `pts` (tiles), as world units."""
        segs = [(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
        lens = [math.hypot(b[0] - a[0], b[1] - a[1]) * T for a, b in segs]
        total = sum(lens) or 1
        s = u % (2 * total)
        s = s if s <= total else 2 * total - s
        for (a, b), ln in zip(segs, lens):
            if s <= ln:
                f = s / ln if ln else 0
                return (a[0] + (b[0] - a[0]) * f + .5) * T, (a[1] + (b[1] - a[1]) * f + .5) * T
            s -= ln
        b = pts[-1]
        return (b[0] + .5) * T, (b[1] + .5) * T

    def _enemy_pos(self, e):
        sp = e.get("speed", 1.0) * self.enemy_mult
        if e["type"] in ("patrol", "pack"):
            pts = e["path"]
            total = sum(math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) * T for i in range(len(pts) - 1)) or 1
            u = self.t * 70 * sp + e["ph"] * total * 2
            e["x"], e["y"] = self._along(pts, u)
            # goblins (pack): a few of them in single file behind the leader, `gap` tiles apart
            n = e.get("n", 3) if e["type"] == "pack" else 1
            e["pts"] = [self._along(pts, u - k * e.get("gap", 0.9) * T) for k in range(n)]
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
                if near:
                    tgt = min(near, key=lambda p: dist(p.x, p.y, hx, hy))
                    e.update(st="lunge", tx=tgt.x, ty=tgt.y, tt=0.7)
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
            e["pts"] = [(e["x"], e["y"])]

    def _deaths(self, dt):
        for p in self.players.values():
            if not p.alive or p.ready > 0:
                continue
            why = None
            if self.tile(p.x, p.y) in DEADLY:
                p.over += dt
                if p.over > self.PRESET.grace * (1.5 if self.diff == "easy" else 1.0):
                    why = self.L.get("death", "snow")
            else:
                p.over = 0.0
            for e in self.enemies:
                for ex, ey in e.get("pts", []):
                    if dist(p.x, p.y, ex, ey) < R + ENEMY_R * e.get("size", 1.0):  # trolls are wider
                        why = e.get("what", "monster")
            if self.PRESET.sugar and p.sugar >= 100:
                why = "sugar crash"
            if why:
                self._die(p, why)

    def _team_wipes(self):
        """Race: a team with every member down is out of this level; free for all never runs out."""
        if self.ffa:
            return
        teams = {p.team for p in self.players.values()}
        for t in teams - self.out:
            if all(not p.alive for p in self.players.values() if p.team == t):
                self.out.add(t)
                self.emit("team_out", team=t, name=TEAM_NAMES[t % 4])
        if teams and teams <= self.out:  # nobody left on this level: no winner, on to the next
            self.emit("all_out")
            self._level_done(None)

    def _die(self, p, why):
        p.alive = False
        p.deaths += 1
        p.respawn_in = FFA_RESPAWN
        # the body rests on the nearest safe tile so teammates can reach it
        p.body = self._safe_near(p.x, p.y)
        self.emit("die", x=r1(p.x), y=r1(p.y), who=p.name, why=why, c=p.color)
        for pg in self.penguins:
            if pg["lead"] == p.pid:
                pg["lead"] = None
                pg["x"], pg["y"] = (pg["home"][0] + .5) * T, (pg["home"][1] + .5) * T

    def _safe_near(self, x, y):
        c0, r0 = int(x // T), int(y // T)
        best, bd = (x, y), 1e9
        for r in range(r0 - 3, r0 + 4):
            for c in range(c0 - 3, c0 + 4):
                if 0 <= r < self.rows and 0 <= c < self.cols and self.grid[r][c] not in DEADLY:
                    cx, cy = (c + .5) * T, (r + .5) * T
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
                        p.sugar = 0.0
                        q.saves += 1
                        self.emit("revive", x=r1(p.x), y=r1(p.y), who=p.name, by=q.name)
                        break
        # checkpoints: remember the newest one; Polar revives the whole team there
        for q in self.players.values():
            if not q.alive or self.tile(q.x, q.y) != "C":
                continue
            c, r = int(q.x // T), int(q.y // T)
            if self.checkpoint != (c, r):
                self.checkpoint = (c, r)
                self.emit("checkpoint", x=(c + .5) * T, y=(r + .5) * T, who=q.name)
                if self.PRESET.revive_checkpoint:
                    for p in self.players.values():
                        if not p.alive:
                            self._respawn(p)
                            p.boots = q.boots or p.boots
                            self.emit("revive", x=r1(p.x), y=r1(p.y), who=p.name, by=q.name)

    def _teleports(self):
        """Step on a teleporter (T) and you come out at its pair, still heading the same way (not a milestone)."""
        for p in self.players.values():
            if not p.alive or p.tele_cd > 0:
                continue
            key = (int(p.x // T), int(p.y // T))
            to = self.teleports.get(key)
            if to is None:
                continue
            fx, fy = p.x, p.y
            p.x, p.y = (to[0] + .5) * T, (to[1] + .5) * T
            p.tx = p.ty = None
            p.tele_cd = 0.6
            self.emit("teleport", who=p.name, fx=r1(fx), fy=r1(fy), x=r1(p.x), y=r1(p.y))

    def _milestones(self):
        """Reaching a milestone (M) makes it your team's respawn point and brings your living teammates onto it."""
        for q in self.players.values():
            if not q.alive or self.tile(q.x, q.y) != "M" or self.ffa:
                continue
            key = (int(q.x // T), int(q.y // T))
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
            if self.PRESET.sugar:
                p.sugar = max(0.0, p.sugar - 7.0 / self.TICK)
            if not p.alive:
                continue
            key = (int(p.x // T), int(p.y // T))
            item = self.items.get(key)
            if item == "B":
                if not p.boots:
                    p.boots = True
                    self.emit("boots", who=p.name, x=r1(p.x), y=r1(p.y))
            elif item == "K":  # stays on the map: every player grabs their own pair
                if not p.skates:
                    p.skates = True
                    self.emit("skates", who=p.name, x=r1(p.x), y=r1(p.y))
            elif item == "o":
                del self.items[key]
                p.sugar += 34
                p.score += 10
                self.team_score += 10
                self.emit("candy", x=r1(p.x), y=r1(p.y), who=p.name)
            elif item == "*":
                del self.items[key]
                self.continues += 1
                p.score += 50
                self.team_score += 50
                self.emit("golden", x=r1(p.x), y=r1(p.y), who=p.name)

    def _penguins(self):
        followers: dict = {}
        for pg in self.penguins:
            if pg["saved"]:
                continue
            if pg["lead"] is None:
                for p in self.players.values():
                    if p.alive and dist(p.x, p.y, pg["x"], pg["y"]) < R + 14:
                        pg["lead"] = p.pid
                        self.emit("penguin", who=p.name, x=r1(pg["x"]), y=r1(pg["y"]))
                        break
            if pg["lead"] is not None:
                p = self.players[pg["lead"]]
                n = followers.get(p.pid, 0)
                followers[p.pid] = n + 1
                # trail behind the leader
                gap = 20 * (n + 1)
                tx, ty = p.x - math.cos(p.a) * gap, p.y - math.sin(p.a) * gap
                pg["x"] += (tx - pg["x"]) * 0.25
                pg["y"] += (ty - pg["y"]) * 0.25

    def _level_done(self, by=None):
        saved = 0
        for pg in self.penguins:
            if pg["lead"] is not None and not pg["saved"]:
                pg["saved"] = True
                saved += 1
        self.team_score += 100 + 50 * saved
        for p in self.players.values():
            p.score += 0
        self.times.append(round(self.level_time, 1))
        winner = None
        if self.race and by is not None:
            winner = by.team
            self.wins[winner] = self.wins.get(winner, 0) + 1
        self.emit("level", n=self.level_i + 1, name=self.L["name"], t=round(self.level_time, 1), saved=saved,
                  winner=None if winner is None else self._team_name(winner))
        if self.level_i + 1 >= len(self.PRESET.levels) and self.race:
            best = max(self.wins.values(), default=0)
            top = [t for t, w in self.wins.items() if w == best]
            played = self.level_i + 1 - self.start_level
            self.result = ("nobody won" if not top else
                           f"{' and '.join(self._team_name(t) for t in top)} won the race "
                           f"({best} of {played} levels)")
            return
        if self.level_i + 1 >= len(self.PRESET.levels):
            deaths = sum(p.deaths for p in self.players.values())
            self.result = f"escaped all {len(self.PRESET.levels)} levels! ({deaths} deaths, {self.team_score} points)"
            return
        self.level_i += 1
        if self.level_i % 2 == 0:
            self.continues += 1
        self._load()

    def _team_name(self, t):
        if self.ffa:
            return next((p.name for p in self.players.values() if p.team == t), "?")
        return TEAM_NAMES[t % 4]

    # ---------------------------------------------------------------- view
    def static_level(self):
        """The level as it changes per send (small); the map itself goes in static() once per level."""
        return {"i": self.level_i, "v": self.static_version, "name": self.L["name"], "hint": self.L.get("hint", ""),
                "t": T, "tp": [[list(a), list(b)] for a, b in self.teleports.items()],
                # ripples on the ice (looks only: they never change steering): epicenter (tiles), amp (m), freq, reach
                "rp": self.L.get("ripples", [])}

    def static(self):
        """Sent once per level to each socket (the room resends when static_version changes): the map."""
        return {"v": self.static_version, "map": ["".join(r) for r in self.grid]}

    def view(self, pid):
        me = self.players.get(pid)
        return {
            "lvl": self.static_level(), "n_levels": len(self.PRESET.levels), "cont": max(0, self.continues), "free": self.level_i == 0,
            "score": self.team_score, "lt": round(self.level_time, 1),
            "items": [[c, r, ch] for (c, r), ch in self.items.items()],
            "pl": [{"id": p.pid, "n": p.name, "c": p.color, "x": r1(p.x), "y": r1(p.y), "a": round(p.a, 2),
                    "al": p.alive, "tm": p.team, "b": p.body and [r1(p.body[0]), r1(p.body[1])], "ice": p.on_ice,
                    "bt": p.boots, "sk": p.skates, "bo": round(p.boosted, 1), "bc": round(p.boost_cd, 1), "su": round(p.sugar), "rd": round(p.ready, 1), "d": p.deaths, "sv": p.saves, "s": p.score}
                   for p in self.players.values()],
            "en": [{"k": e["type"], "w": e.get("what", ""), "p": [[r1(x), r1(y)] for x, y in e.get("pts", [])],
                    "c": [r1(e.get("x", 0)), r1(e.get("y", 0))]} for e in self.enemies],
            "pg": [[r1(pg["x"]), r1(pg["y"]), pg["lead"] is not None, pg["saved"]] for pg in self.penguins],
            "me": me and {"id": me.pid, "alive": me.alive, "tm": me.team},
            "mode": self.mode, "out": sorted(self.out), "wins": {str(k): v for k, v in self.wins.items()},
            "ms": {str(k): [c, r] for k, (c, r) in self.milestone.items()},
            "rules": {"boots": self.PRESET.boots, "skates": self.PRESET.skates, "boost": self.PRESET.boost, "sugar": self.PRESET.sugar,
                      "touch": self.PRESET.revive_touch and self.mode != "free for all", "cp": self.PRESET.revive_checkpoint,
                      "milestones": self.PRESET.milestones},
        }
