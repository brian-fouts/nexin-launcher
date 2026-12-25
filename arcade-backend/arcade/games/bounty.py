"""Bounty Hunters: stealth arena deathmatch (docs/arcade/bounty-hunters.md).
WASD to move, mouse to aim, click to STAB with your dagger (melee: owner, "the weapons used in this game should be
melee"; "you made the dagger into a gun. thats not how daggers work"). Owner: "you stand still, attack, and then try to
run away before they attack you back. you can survive 1 hit, you die after the second hit": a stab roots you (and your
facing) for a moment and hits whoever is within arm's reach in front of you; two hits kill. Space = dash, Q = cloak,
E = decoy. Whoever is on a 3+ kill streak carries the BOUNTY: claim it for 3 points instead of 1."""
import json
import math
import os

from . import route
from .base import BaseGame, Sightings, circle_rect_push, clamp, dist, num, point_in_rect, r1, seg_circle_hit, walk_path

W, H = 1600, 1000
R = 16  # hunter radius
SPEED = 130
CLOAK_SPEED = 1.15  # cloaked hunters walk this much faster
HP = 100
# the stab: reach from your centre to the edge of the victim, the arc in front of you it covers, the lunge forward
STAB_REACH, STAB_ARC = 2 * R + 26, math.radians(55)
HITS_TO_KILL = 2
DAGGER_DMG = HP // HITS_TO_KILL  # one hit: you live; the second kills
STAB_ROOT = 0.4  # a stab: you stand still (and keep facing the same way) this long
FLEE_TIME = 0.9  # a bot runs away this long after it stabs
FIRE_CD, DASH_CD, CLOAK_CD, DECOY_CD = 0.5, 4.0, 11.0, 8.0
DASH_DIST, CLOAK_TIME, DECOY_TIME = 120, 3.0, 3.5  # owner: cloak "lasts for only a few seconds"
REVEAL_DIST = 120  # cloaked hunters closer than this are shown (faintly)
SIGHT = 520  # fog of war (owner: "assassins needs fog of war"): you see this far, and walls block your line of sight
PATH_EVERY = 1.0  # s between a bot's path re-plans (it also re-plans when its destination moves)
BOT_MEMORY = 5.0  # s a bot remembers a hunter it lost sight of (owner 2026-12-11: bots aren't omniscient)
RESPAWN, SHIELD = 3.0, 1.5
BOUNTY_STREAK, BOUNTY_POINTS = 3, 3
TIME_LIMIT = 600
WALLS = [
    (360, 180, 60, 240), (1180, 580, 60, 240), (700, 120, 200, 50), (700, 830, 200, 50),
    (760, 440, 80, 120), (220, 620, 180, 50), (1200, 330, 180, 50), (480, 470, 110, 50), (1010, 480, 110, 50),
    (1430, 120, 50, 160), (120, 720, 50, 160),
]
SPAWNS = [(100, 100), (1500, 900), (1500, 100), (100, 900), (800, 300), (800, 700), (300, 500), (1300, 500)]
# the middle pair flanks the centre block (an orb at (800, 500) sat inside it: nobody could take it, owner 2026-12-12)
ORB_SPOTS = [(680, 500), (920, 500), (200, 200), (1400, 800), (1400, 200), (200, 800)]
SEQ_MAX = 2 ** 31 - 1  # input sequence numbers (feedback 30c1ef55 BH5): ints in [0, SEQ_MAX]

# What the client's prediction of your own hunter needs (feedback 30c1ef55 BH8): one source, these constants. The
# frontend reads them from bountyRules.fixture.json, which a pytest keeps equal to this (BOUNTY_WRITE_FIXTURES=1
# rewrites it).
RULES_JSON = os.path.join(os.path.dirname(__file__), "..", "..", "..", "arcade-frontend", "src", "games",
                          "bountyRules.fixture.json")


def prediction_rules() -> dict:
    return {"W": W, "H": H, "R": R, "SPEED": SPEED, "CLOAK_SPEED": CLOAK_SPEED, "STAB_ROOT": STAB_ROOT,
            "FIRE_CD": FIRE_CD, "TICK": Game.TICK, "WALLS": [list(w) for w in WALLS]}


class Hunter:
    def __init__(self, pid, name, color):
        self.pid, self.name, self.color = pid, name, color
        self.x = self.y = 0.0
        self.route: list = []  # move orders (route.py): right-click, shift queues
        self.kx = self.ky = 0.0  # WASD as sent
        self.a = 0.0
        self.hp = HP
        self.alive = False
        self.respawn = 0.0
        self.shield = 0.0
        self.score = self.kills = self.deaths = self.streak = 0
        self.cd = {"fire": 0.0, "dash": 0.0, "cloak": 0.0, "decoy": 0.0}
        self.cloak = 0.0
        self.mx = self.my = 0.0
        self.ax = self.ay = 0.0
        self.want: set = set()
        self.root = 0.0  # > 0: mid-stab, standing still
        self.seq = -1  # the highest input seq seen (BH5); -1: none yet
        self.seq_t = 0.0  # game time it arrived: the view says how long it has been applied (prediction replay)
        self.ai = {"t": 0.0, "strafe": 1, "wander": None, "flee": 0.0, "path": [], "dest": None, "replan": 0.0}


class Game(BaseGame):
    MAX_BOTS = 7

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.limit = int(self.settings.get("kill_limit", 15) or 15)
        self.hunters: dict = {}
        self.decoys: list = []
        self.orbs: list = []
        self.orb_timer = 8.0
        self.next_id = 0
        self.started = False  # begin() ran: a human who drops in at 8 sends a bot home

    def add_player(self, pid, name):
        """Also a mid-game drop-in (non-roster-locked, owner Q1): at 8 hunters one bot leaves to make room
        (game-designer 4). A joiner starts at 0 points with the spawn shield, so nobody loses on arrival."""
        if pid in self.hunters:
            return True
        if len(self.hunters) >= 8 and not (self.started and self._bot_leaves()):
            return False
        used = {h.color for h in self.hunters.values()}
        h = Hunter(pid, name, min(c for c in range(len(self.hunters) + 1) if c not in used))
        self.hunters[pid] = h
        self.names[pid] = name
        self._spawn(h)
        h.shield = SHIELD
        return True

    def begin(self):
        self.started = True

    def set_connected(self, pid, connected):
        """A (re)connect starts a fresh client whose input seq counts from 1 again: forget the old high mark, or the
        echo would stay on it and the client's prediction would stay off (verifier B4 fix round 1)."""
        super().set_connected(pid, connected)
        h = self.hunters.get(pid)
        if connected and h:
            h.seq, h.seq_t = -1, self.t

    def let_go(self, pid):
        h = self.hunters[pid]
        h.route.clear()
        h.kx = h.ky = h.mx = h.my = 0.0
        h.want.clear()

    def _bot_leaves(self) -> bool:
        """The newest bot goes home (its decoys with it). False if there is no bot to send."""
        bots = [pid for pid in self.hunters if pid in self.bots]
        if not bots:
            return False
        pid = bots[-1]
        del self.hunters[pid]
        self.bots.discard(pid)
        self.names.pop(pid, None)
        self.decoys = [d for d in self.decoys if d["o"] != pid]
        return True

    # ---------------------------------------------------------------- input
    def command(self, pid, msg):
        h = self.hunters.get(pid)
        if not h:
            return
        seq = msg.get("seq")
        # BH5: an int in [0, 2^31-1] above the last one counts; old, equal or junk values are ignored, silently
        if type(seq) is int and h.seq < seq <= SEQ_MAX:
            h.seq, h.seq_t = seq, self.t
        if msg.get("act") == "stop":
            # owner: "the S key should clear the command queue and make the selected units stop". Stop (X in Bounty, owner
            # 2026-12-12: WASD only moves) is never a move, whatever mx/my or gx/gy ride along: it clears and stands still
            h.route.clear()
            h.kx = h.ky = h.mx = h.my = 0.0
            h.ax, h.ay = num(msg.get("ax"), h.x, -200, W + 200), num(msg.get("ay"), h.y, -200, H + 200)
            return
        # WASD (mx/my) wins and drops the move orders; a right-click (gx/gy) orders a move, shift (queue) adds it
        h.kx, h.ky = num(msg.get("mx"), 0, -1, 1), num(msg.get("my"), 0, -1, 1)
        h.mx, h.my = h.kx, h.ky
        if h.kx or h.ky:
            h.route.clear()
        if "gx" in msg:
            route.order(h.route, num(msg.get("gx"), h.x, -200, W + 200), num(msg.get("gy"), h.y, -200, H + 200), bool(msg.get("queue")))
        h.ax, h.ay = num(msg.get("ax"), h.x, -200, W + 200), num(msg.get("ay"), h.y, -200, H + 200)
        act = msg.get("act")
        if act in ("fire", "dash", "cloak", "decoy"):
            h.want.add(act)

    # ---------------------------------------------------------------- simulation
    def _spawn(self, h):
        others = [o for o in self.hunters.values() if o.alive and o is not h]
        best = max(SPAWNS, key=lambda s: min([dist(s[0], s[1], o.x, o.y) for o in others] or [9999])
                   + self.rng.random() * 200)
        h.x, h.y = float(best[0]), float(best[1])
        h.hp, h.alive, h.shield, h.cloak = HP, True, SHIELD, 0.0

    def _move(self, x, y, r=R):
        x, y = clamp(x, r, W - r), clamp(y, r, H - r)
        for rect in WALLS:
            x, y, _ = circle_rect_push(x, y, r, rect)
        return x, y

    def _blocked(self, x1, y1, x2, y2) -> bool:
        steps = max(1, int(dist(x1, y1, x2, y2) / 12))
        for i in range(1, steps + 1):
            t = i / steps
            px, py = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
            if any(point_in_rect(px, py, rc) for rc in WALLS):
                return True
        return False

    def sees(self, viewer, x, y) -> bool:
        """Fog of war: within SIGHT of the viewer (where they stand, or where they fell) with no wall in between."""
        return dist(viewer.x, viewer.y, x, y) <= SIGHT and not self._blocked(viewer.x, viewer.y, x, y)

    def visible_to(self, viewer, h) -> bool:
        if viewer is None or viewer is h:
            return True
        if not self.sees(viewer, h.x, h.y):
            return False
        return h.cloak <= 0 or (viewer.alive and dist(viewer.x, viewer.y, h.x, h.y) < REVEAL_DIST)

    def bounty(self):
        best = max((h for h in self.hunters.values() if h.alive), key=lambda h: h.streak, default=None)
        return best if best and best.streak >= BOUNTY_STREAK else None

    def step(self, dt):
        if self.result:
            return
        self.t += dt
        for pid in self.bots:
            self._bot(self.hunters[pid], dt)
        for h in self.hunters.values():  # people's move orders (bots steer themselves)
            if h.pid not in self.bots and not (h.kx or h.ky):
                d = route.steer(h.route, h.x, h.y, 8)
                h.mx, h.my = d if d else (0.0, 0.0)
        for h in self.hunters.values():
            for k in h.cd:
                h.cd[k] = max(0.0, h.cd[k] - dt)
            h.shield = max(0.0, h.shield - dt)
            if not h.alive:
                h.respawn -= dt
                h.want.clear()
                if h.respawn <= 0:
                    self._spawn(h)
                    self.emit("spawn", x=h.x, y=h.y)
                continue
            if h.cloak > 0:
                h.cloak = max(0.0, h.cloak - dt)
            h.root = max(0.0, h.root - dt)
            m = math.hypot(h.mx, h.my)
            if m > 0 and h.root <= 0:  # mid-stab you stand still
                sp = SPEED * (CLOAK_SPEED if h.cloak > 0 else 1.0)
                h.x, h.y = self._move(h.x + h.mx / m * sp * dt, h.y + h.my / m * sp * dt)
            if h.root <= 0:  # ...and keep facing where you stabbed
                h.a = math.atan2(h.ay - h.y, h.ax - h.x)
            for act in list(h.want):
                self._act(h, act)
            h.want.clear()
        for d in self.decoys:
            d["t"] -= dt
            nx, ny = self._move(d["x"] + math.cos(d["a"]) * SPEED * dt, d["y"] + math.sin(d["a"]) * SPEED * dt)
            if abs(nx - d["x"]) + abs(ny - d["y"]) < SPEED * dt * 0.3:  # hit a wall: turn
                d["a"] += math.pi / 2
            d["x"], d["y"] = nx, ny
        for d in [d for d in self.decoys if d["t"] <= 0]:
            self.emit("poof", x=d["x"], y=d["y"])
        self.decoys = [d for d in self.decoys if d["t"] > 0]
        self.orb_timer -= dt
        if self.orb_timer <= 0 and len(self.orbs) < 3:
            self.orb_timer = 12.0
            spot = self.rng.choice(ORB_SPOTS)
            if not any(o["x"] == spot[0] and o["y"] == spot[1] for o in self.orbs):
                self.orbs.append({"x": spot[0], "y": spot[1]})
        for o in list(self.orbs):
            for h in self.hunters.values():
                if h.alive and h.hp < HP and dist(h.x, h.y, o["x"], o["y"]) < R + 14:
                    h.hp = min(HP, h.hp + DAGGER_DMG)  # heals one hit
                    self.orbs.remove(o)
                    self.emit("heal", x=o["x"], y=o["y"])
                    break
        top = max(self.hunters.values(), key=lambda h: h.score, default=None)
        if top and top.score >= self.limit:
            self.result = f"{top.name} won"
        elif self.t >= TIME_LIMIT and top:
            self.result = f"{top.name} won on time"

    def _act(self, h, act):
        if h.cd[act] > 0:
            return
        if act == "fire":
            h.cd["fire"] = FIRE_CD
            h.cloak = 0.0  # attacking breaks stealth
            self._stab(h)
        elif act == "dash":
            h.cd["dash"] = DASH_CD
            m = math.hypot(h.mx, h.my)
            dx, dy = (h.mx / m, h.my / m) if m > 0 else (math.cos(h.a), math.sin(h.a))
            sx, sy = h.x, h.y
            for i in range(1, 18):
                nx, ny = self._move(sx + dx * DASH_DIST * i / 17, sy + dy * DASH_DIST * i / 17)
                if abs(nx - (sx + dx * DASH_DIST * i / 17)) + abs(ny - (sy + dy * DASH_DIST * i / 17)) > 2:
                    break
                h.x, h.y = nx, ny
            self.emit("dash", x=sx, y=sy, x2=h.x, y2=h.y)
        elif act == "cloak":
            h.cd["cloak"] = CLOAK_CD
            h.cloak = CLOAK_TIME
            self.emit("cloak", x=h.x, y=h.y)
        elif act == "decoy":
            h.cd["decoy"] = DECOY_CD
            self.next_id += 1
            m = math.hypot(h.mx, h.my)
            a = math.atan2(h.my, h.mx) if m > 0 else h.a
            self.decoys.append({"id": f"d{self.next_id}", "o": h.pid, "x": h.x, "y": h.y, "a": a, "t": DECOY_TIME})
            # the real you slips sideways and vanishes for a moment
            h.cloak = max(h.cloak, 1.5)
            self.emit("decoy", x=h.x, y=h.y)

    def _stab(self, h):
        """A dagger stab, standing still: everyone (and every decoy) within reach in the arc in front of you is hit; not
        through walls. You stay rooted for STAB_ROOT, then it's time to run."""
        a = math.atan2(h.ay - h.y, h.ax - h.x)
        h.a, h.root = a, STAB_ROOT
        self.emit("stab", x=h.x, y=h.y, a=round(a, 2), o=h.pid)

        def in_reach(x, y):
            d = dist(h.x, h.y, x, y)
            off = abs((math.atan2(y - h.y, x - h.x) - a + math.pi) % (2 * math.pi) - math.pi)
            return d <= STAB_REACH and (off <= STAB_ARC or d < R * 1.5) and not self._blocked(h.x, h.y, x, y)

        for dc in [dc for dc in self.decoys if dc["o"] != h.pid and in_reach(dc["x"], dc["y"])]:
            self.decoys.remove(dc)
            self.emit("poof", x=dc["x"], y=dc["y"])
        for v in list(self.hunters.values()):
            # owner: "you shouldnt be able to attack someone that is cloaked": a stab goes right through them
            if v is not h and v.alive and v.cloak <= 0 and in_reach(v.x, v.y):
                self._hit(h, v)

    def _hit(self, att, h):
        if h.shield > 0:
            # ids only (OW2): the client posts the note to the HUD message line when it is the striker or the victim
            self.emit("block", x=h.x, y=h.y, by=att.pid, v=h.pid)
            return
        # every hit is one of two (owner: "you can survive 1 hit, you die after the second hit"); no instant kills
        h.hp -= DAGGER_DMG
        h.cloak = 0.0
        self.emit("hit", x=h.x, y=h.y, back=False, by=att.pid, v=h.pid)
        if h.hp <= 0:
            self._kill(att, h)

    def _kill(self, att, h):
        bounty = self.bounty()
        h.alive, h.respawn, h.deaths, h.hp = False, RESPAWN, h.deaths + 1, 0
        h.cloak = 0.0
        claimed = bounty is h and att is not None
        streak_lost = h.streak
        h.streak = 0
        if att is not None:
            att.kills += 1
            att.streak += 1
            att.score += BOUNTY_POINTS if claimed else 1
        self.emit("kill", x=h.x, y=h.y, by=att.name if att else "", v=h.name, bounty=claimed, streak=streak_lost,
                  vid=h.pid, kid=att.pid if att else "")

    # ---------------------------------------------------------------- bots
    def _bot(self, h, dt):
        if not h.alive:
            return
        ai = h.ai
        ai["t"] -= dt
        # bots play by the fog too, and can't stab the cloaked
        targets = [o for o in self.hunters.values() if o is not h and o.alive and o.cloak <= 0 and self.visible_to(h, o)]
        bounty = self.bounty()
        # owner 2026-12-11: bots remember where they last saw someone, which way they went and if they were hurt
        mem = ai.setdefault("mem", Sightings(BOT_MEMORY))
        for o in targets:
            m = math.hypot(o.mx, o.my) or 1
            mem.saw(o.pid, self.t, o.x, o.y, o.mx / m * SPEED, o.my / m * SPEED, low=o.hp <= DAGGER_DMG)
        target = None
        if targets:
            target = min(targets, key=lambda o: dist(h.x, h.y, o.x, o.y) * (0.6 if o is bounty else 1.0))
        if target is None:
            # out of sight: hunt the freshest memory (a hurt one first), forget it on arrival
            for key, m in sorted(mem.fresh(self.t), key=lambda km: not km[1]["low"]):
                o = self.hunters.get(key)
                spot = mem.guess(key, self.t, ok=self._open)  # nobody runs on through a wall
                if o is None or not o.alive or dist(h.x, h.y, *spot) < 40:
                    mem.drop(key)
                    continue
                self._walk(h, *spot, dt)
                h.ax, h.ay = spot
                return
            if ai["wander"] is None or dist(h.x, h.y, *ai["wander"]) < 40 or ai["t"] <= 0:
                ai["wander"] = self.rng.choice(SPAWNS + ORB_SPOTS)
                ai["t"] = 3.0
            wx, wy = ai["wander"]
            self._walk(h, wx, wy, dt)
            h.ax, h.ay = wx, wy
            return
        d = dist(h.x, h.y, target.x, target.y) or 1
        tx, ty = (target.x - h.x) / d, (target.y - h.y) / d
        if ai["t"] <= 0:
            ai["strafe"] = self.rng.choice((-1, 1))
            ai["t"] = self.rng.uniform(0.6, 1.6)
        # owner: "you stand still, attack, and then try to run away before they attack you back" (no circling)
        ai["flee"] = max(0.0, ai["flee"] - dt)
        h.ax, h.ay = target.x, target.y
        if ai["flee"] > 0:
            h.mx, h.my = -tx, -ty  # run straight away
        elif d > STAB_REACH * 0.8:
            self._walk(h, target.x, target.y, dt)  # step in (round a wall corner if one is in the way)
        else:
            h.mx, h.my = 0.0, 0.0  # in reach: stand
        if (ai["flee"] <= 0 and h.cd["fire"] <= 0 and d < STAB_REACH + 6 and not self._blocked(h.x, h.y, target.x, target.y)
                and self.rng.random() < 0.3):
            h.want.add("fire")
            ai["flee"] = STAB_ROOT + FLEE_TIME
        if h.hp <= HP - DAGGER_DMG and self.rng.random() < 0.02:
            h.want.add("dash")
        if self.rng.random() < 0.004:
            h.want.add("cloak")
        if h.hp <= HP - DAGGER_DMG and self.rng.random() < 0.006:
            h.want.add("decoy")
        # running away into a wall: slide along it by the strafe direction
        nx, ny = h.x + h.mx * 6, h.y + h.my * 6
        if ai["flee"] > 0 and any(point_in_rect(nx, ny, rc, R) for rc in WALLS):
            h.mx, h.my = -ty * ai["strafe"], tx * ai["strafe"]

    def _open(self, x, y) -> bool:
        """Can a hunter stand at (x, y)? (On the field, clear of every wall.)"""
        return R <= x <= W - R and R <= y <= H - R and not any(point_in_rect(x, y, rc, R - 1) for rc in WALLS)

    def _walk(self, h, x, y, dt):
        """Bot `h` heads for (x, y) round the walls (owner 2026-12-12: bots got stuck behind walls): a path through
        the walls' corners (base.walk_path), planned again when the destination moves or every PATH_EVERY s."""
        ai = h.ai
        ai["replan"] -= dt
        if ai["dest"] is None or dist(*ai["dest"], x, y) > 24 or ai["replan"] <= 0 or not ai["path"]:
            ai["path"] = walk_path(h.x, h.y, x, y, R, WALLS, W, H)
            ai["dest"], ai["replan"] = (x, y), PATH_EVERY
        d = route.steer(ai["path"], h.x, h.y, 8)
        h.mx, h.my = d if d else (0.0, 0.0)

    # ---------------------------------------------------------------- view
    def view(self, pid):
        me = self.hunters.get(pid)
        bounty = self.bounty()
        hs = []
        for h in self.hunters.values():
            if not h.alive or not self.visible_to(me, h):
                continue
            hs.append({"q": route.view(h.route, r1) if h.pid == pid else [], "id": h.pid, "n": h.name, "c": h.color, "x": r1(h.x), "y": r1(h.y), "a": round(h.a, 2), "hp": h.hp,
                       "cl": h.cloak > 0, "sh": h.shield > 0, "b": h is bounty, "st": h.root > 0})
        for d in self.decoys:
            o = self.hunters.get(d["o"])
            if not o:
                continue
            if me is not None and d["o"] != me.pid and not self.sees(me, d["x"], d["y"]):
                continue  # decoys hide in the fog too
            hs.append({"id": d["id"], "n": o.name, "c": o.color, "x": r1(d["x"]), "y": r1(d["y"]), "a": round(d["a"], 2),
                       "hp": o.hp, "cl": False, "sh": False, "b": o is bounty})
        out = {
            "w": W, "h": H, "walls": WALLS, "t": round(self.t, 1), "limit": self.limit, "tl": TIME_LIMIT,
            "hunters": hs,
            "orbs": [[o["x"], o["y"]] for o in self.orbs],
            "board": sorted(({"id": h.pid, "n": h.name, "c": h.color, "s": h.score, "k": h.kills, "d": h.deaths,
                              "st": h.streak, "b": h is bounty} for h in self.hunters.values()),
                            key=lambda r: -r["s"]),
        }
        if me:
            out["sight"] = SIGHT
            out["me"] = {"id": me.pid, "alive": me.alive, "respawn": round(max(0, me.respawn), 1), "hp": me.hp,
                         "cd": {k: round(v, 1) for k, v in me.cd.items()}, "cloak": round(me.cloak, 1),
                         "x": r1(me.x), "y": r1(me.y)}
            if me.seq >= 0:
                # your own input echo for the prediction (BH5-BH7), never in anyone else's view: the last seq applied,
                # how long it has been applied (s), your stab root and fire cooldown unrounded enough to replay from
                out["me"].update(seq=me.seq, sa=round(self.t - me.seq_t, 4), root=round(me.root, 4),
                                 fcd=round(me.cd["fire"], 4), cl=round(me.cloak, 4))
        return out
