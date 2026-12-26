"""Of Fire and Fang, the first 10 minutes brief (docs/arcade/of-fire-and-fang.md, "First 10 minutes brief: vampire start
and teaching", game-designer 2026-12-20): the night-1 cues a player vampire gets (item 2: the torchlight telegraph, the
Seen row's "light", the arrow read) and the game-over coach line (item 3). Teaching only: nothing here changes what a
unit does, and bots get no tips (they never read these). Every line reads the player's own knowledge (K1): the towers
its side remembers (vrows), its own hits.

Item 2's telegraph: a player vampire within TELEGRAPH_M of a lit pool's edge (outside it) whose cells lie within TOWER_R
of a tower its side has seen gets fx "torchwarn" (n = those towers), once per pool per TELEGRAPH_EVERY x f. Pools and shadows
as its side remembers them, as its page draws them; where a shadow covers the straight way in, it stays silent.
Item 3: each death worth a line is noted as it happens (cause, place, numbers); `coach(pid)` gives the loser's player
their one line, and fx "coach" puts a vampire's own line in its hint slot the moment it dies."""
import math

from .fang_village import TOWER_R
from .perception import SECTORS, sector

DUSK_WARN_S = 60.0  # item 4: "Night in 60 s" (x f) before nightfall, every night (the client says it, fangTeach.ts)
TELEGRAPH_M = 5.0  # m from the pool's edge (1.1 s at 4.5 m/s)
TELEGRAPH_IN = 0.5  # m inside the edge on the straight way to the lamp: only if that spot is lit (LS, item 4)
TELEGRAPH_EVERY = 30.0  # s x f between two warnings for one pool
TEACH_EVERY = 5  # ticks between two telegraph checks (4 a second at 20 Hz)
TOWER_KIND = 2  # fang_village.KINDS.index("tower")
WALL_KINDS = (0, 1)  # wall, gate


def mmss(t: float) -> str:
    t = max(0, int(t))
    return f"{t // 60}:{t % 60:02d}"


class Teach:
    """Mixin on fang.Game."""

    def _teach_init(self):
        self._warned: dict = {}  # (vampire uid, the pool's x, y) -> t of the last torchlight warning
        self.lit_since: dict = {}  # player vampire uid -> t its light rose to T_DETECT (this exposure)
        self.shooters: dict = {}  # player vampire uid -> shooter uids that hit it this exposure
        self.ends: dict = {}  # pid -> (cause, line) of a player vampire's death
        self.hloss = {"night": [], "breach": []}  # humans' losses: night deaths' places, broken walls (dir, t, words)
        self.named: dict = {}  # pid -> villager uids it was told the name of (review V4: "Remember <name> at <place>")

    def _player_vampires(self):
        return [u for u in self._players() if u.kind == self.VAMPIRE and u.alive and u.pid not in self.bots]

    # ------------------------------------------------------------------------------------- item 2: night-1 cues
    def teach_tick(self):
        """After the sight pass: each player vampire's light exposure (for the arrow coach) and, every TEACH_EVERY
        ticks with the lights on, the torchlight telegraph."""
        vs = self._player_vampires()
        if not vs:
            return
        for u in vs:
            if u.light >= self.T_DETECT:
                self.lit_since.setdefault(u.uid, self.t)
            else:
                self.lit_since.pop(u.uid, None)
                self.shooters.pop(u.uid, None)
        if self.tick_no % TEACH_EVERY:
            return
        self._name_prey(vs)
        if not self.lights_on():
            return
        towers = [((r[2] + r[4]) / 2, (r[3] + r[5]) / 2) for r, _ in self.vrows.values() if r[1] == TOWER_KIND]
        if not towers:
            return
        every = TELEGRAPH_EVERY * self._f()
        field = self.light_known()  # never the real lights: a silence would tell of a building it hasn't seen
        for u in vs:
            for lx, ly, r in self.known_pools():
                d = math.hypot(lx - u.x, ly - u.y)
                if d <= r or d - r > TELEGRAPH_M:
                    continue  # inside the pool already (the Seen row says so) or not near it
                k = sum(1 for tx, ty in towers if math.hypot(tx - lx, ty - ly) - r <= TOWER_R)
                key, on = (u.uid, lx, ly), (r - TELEGRAPH_IN) / d
                if k and self.t - self._warned.get(key, -math.inf) >= every and \
                        field.at(lx + (u.x - lx) * on, ly + (u.y - ly) * on) >= self.T_DETECT:  # a shadow there: silent, and no 30 s
                    self._warned[key] = self.t
                    self.emit("torchwarn", side=self.VAMPIRES_SIDE, to=u.pid, n=k)

    def _name_prey(self, vs):
        """Review V4 (game-designer d1a7a8f6): on day 1 by day, each villager a player vampire's side sees now gets its
        name and place sent to that player once (fx "named": uid, n, at), so the goal tip can say "Remember <name> at
        <place>". Only what the side sees (K1): the village's own name for the villager and the place words a report uses."""
        if self.day != 1 or self.phase == "night":
            return
        sees = [self.units[i] for i in self.seen.get(self.VAMPIRES_SIDE, ()) if i in self.units]
        for u in vs:
            done = self.named.setdefault(u.pid, set())
            for v in sees:
                if v.kind == self.VILLAGER and v.alive and v.uid not in done:
                    done.add(v.uid)
                    self.emit("named", side=self.VAMPIRES_SIDE, to=u.pid, uid=v.uid, n=self.name_of(v.uid),
                              at=self.place_name(v.x, v.y))

    def seen_by(self, me) -> str | None:
        """Own vampire only (CL4): "light" while it stands lit (>= T_DETECT) and a human detects it now (the side's
        sight pass), "touch" while a reveal to one character holds, else None."""
        if me.light >= self.T_DETECT and me.uid in self.seen.get(self.HUMANS_SIDE, ()):
            return "light"
        if any(me.uid in r for r in self.private.values()):
            return "touch"
        return None

    def shot_note(self, t, by, dmg):
        """An arrow hit a player vampire: fx "shot" to it (the damage, the shooter's tower by its side of the village,
        or a foot archer), and the shooter counted for the coach."""
        if t.kind != self.VAMPIRE or t.pid is None or t.pid in self.bots:
            return
        self.shooters.setdefault(t.uid, set()).add(by.uid)
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        tower = getattr(by, "post", None) is not None
        self.emit("shot", side=self.VAMPIRES_SIDE, to=t.pid, d=round(dmg),
                  dir=SECTORS[sector(by.x - vx, by.y - vy)] if tower else "")

    # ------------------------------------------------------------------------------------- item 3: the coach
    def note_death(self, u, killer, cause, ranged=False):
        """Called from kill: a player vampire's end (line + fx "coach" now) or a human's loss worth counting."""
        place = self.place_name(u.x, u.y)
        if u.kind == self.VAMPIRE:
            if u.pid is None or u.pid in self.bots:
                return
            line = self._vampire_line(u, killer, cause, ranged, place)
            self.ends[u.pid] = line
            self.emit("coach", side=self.VAMPIRES_SIDE, to=u.pid, line=line)
            return
        if u.side == self.HUMANS_SIDE and self.night() and self.pool_light(u.x, u.y) < self.T_DETECT:
            self.hloss["night"].append(place)

    def _vampire_line(self, u, killer, cause, ranged, place):
        if cause == "burned":
            return f"Burned: {u.sun_t:.0f} s in the sun {place}. Keep to the shade (watch In shade / the countdown)."
        if cause == "starved":
            return "Starved: 0 blood at dawn. Feed on an animal in shade by day, or a villager at night."
        if not self.night() and u.nest and math.hypot(u.nest[0] - u.x, u.nest[1] - u.y) <= 6.0:
            ev = sum(1 for e in self.evidence if e.get("v") == u.uid)
            found = f"{ev} kill{'s' if ev != 1 else ''} you left in the open" if ev else "a sighting"
            return f"Cornered in your nest {place}: they found it from {found}. Hide kills (H)."
        if ranged:
            n = len(self.shooters.get(u.uid, ())) or 1
            lit = self.t - self.lit_since.get(u.uid, self.t)
            return (f"Shot by {n} archer{'s' if n != 1 else ''} in the torchlight {place} ({lit:.0f} s in the light). "
                    "Stay in the dark; a pool's edge is where they see you.")
        who = "the humans"
        if killer is not None:
            who = (self.names.get(killer.pid) if killer.pid is not None else None) or \
                {self.HERO: "a hero", self.SOLDIER: "a soldier", self.VILLAGER: "a worker"}.get(
                    killer.kind, f"a {getattr(killer, 'sub', None) or 'beast'}")
        return f"Killed by {who} {place}: strike only villagers working alone."

    def note_broken(self, b):
        if b.kind not in ("wall", "gate"):
            return
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        words = [w for w, on in (("unlit", self.pool_light(b.cx, b.cy) < self.T_DETECT), ("wood", not b.stone)) if on]
        self.hloss["breach"].append((SECTORS[sector(b.cx - vx, b.cy - vy)], self.t, words))

    def human_line(self) -> str | None:
        """The humans' coach line: the biggest cause by count (night losses outside the light, starved, breaches)."""
        night, breach, starved = self.hloss["night"], self.hloss["breach"], self.starved
        best = max((len(night), 0), (starved, 1), (len(breach), 2))
        if best[0] == 0:
            return None
        if best[1] == 0:
            most = max(set(night), key=night.count)
            return f"{len(night)} of your people were killed outside the light at night (most {most})."
        if best[1] == 1:
            return f"Your people starved: {starved}. Keep food and water for every dawn."
        d, t, words = breach[0]
        return f"The {d} wall broke at {mmss(t)}" + (f" ({' / '.join(words)})." if words else ".")

    def coach(self, pid) -> str | None:
        """The one coach line for this player under the result: the loser's own players only (a draw: everyone)."""
        if not self.result or pid not in self.by_pid:
            return None
        u = self.units.get(self.by_pid[pid])
        if u is None:
            return None
        won = None if self.result == "Draw" else self.HUMANS_SIDE if self.result.startswith("Humans") else self.VAMPIRES_SIDE
        if won == u.side:
            return None
        if u.side == self.VAMPIRES_SIDE:
            return self.ends.get(pid)
        return self.human_line()

