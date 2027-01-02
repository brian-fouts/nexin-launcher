"""Nexin Siege: what a match is about. The map file names its mode and carries its settings (tech M1); the game calls the hooks below and
knows no more than that, so soldiers, weapons and buildings work the same in every mode (M2). Flags are the first one; the co-op map
against aliens (Bug Hunt) will be another class here.

A hook may put tags on a soldier (no_ride, no_cloak) and cap its speed (M3)."""
import math

PUBLIC_EVERY = 15  # steps between two looks at what everybody is told: twice a second (tech V4)


class Mode:
    kind = ""

    def __init__(self, game, cfg: dict, settings: dict):
        self.game, self.cfg = game, cfg

    def friends(self, team: int) -> set:
        """The teams this one can't hurt, its own included. Everything else is an enemy, creatures too (Bug Hunt E1)."""
        return {team}

    def starts(self) -> list:
        """Where soldiers come to life."""
        return self.game.map.starts

    def start(self):
        """Everybody is seated; the match begins."""

    def step(self, dt: float):
        """Once a step, after everybody moved and shot."""

    def spots(self) -> list:
        """What can be touched: (key, x, y, radius)."""
        return []

    def touch(self, s, key):
        """A living soldier stands on a spot."""

    def death(self, s, by):
        """This body died; `by`: the soldier who did it, or None."""

    def leave(self, s):
        """This soldier is gone from the match."""

    def view(self) -> list:
        """What everybody may know, as plain numbers. Nothing in here may give a hidden soldier away."""
        return []

    def goal(self, s):
        """Where a bot of this soldier's team wants to go: a cell (x, y)."""
        return None

    def result(self) -> str | None:
        """How it ended, once it has."""
        return None


def whole(v, default: int, lo: int, hi: int) -> int:
    """A setting from the create form, made safe (tech M5)."""
    if isinstance(v, str) and v.isascii() and v.isdigit() and len(v) < 6:
        v = int(v)
    return min(hi, max(lo, v)) if type(v) is int else default


class Flag:
    def __init__(self, x, y):
        self.x, self.y = x, y
        self.by = None  # the soldier who carries it
        self.team = None  # who had it last
        self.since = 0.0


class Flags(Mode):
    """Hold every flag at once for `hold_s`, on the move or not; at the time limit the one with more flags wins, then whoever held them
    longest (docs/arcade/nexin-siege.md, Rules: carrying a flag, winning)."""
    kind = "flags"

    def __init__(self, game, cfg, settings):
        super().__init__(game, cfg, settings)
        places = game.map.places
        n = whole(settings.get("flags"), cfg["flags"], 1, len(places))
        self.flags = [Flag(x, y) for x, y in places[:n]]
        self.hold, self.time = cfg["hold_s"], cfg["time_s"]
        own = cfg["settings"]
        self.unlock, self.late, self.top = own["unlock_s"], own["late_s"], own["carrier_top"]
        self.count = 0.0  # s the same team has held them all
        self.holder = None
        self.held: dict = {}  # team -> s it held flags, added up
        self.over = None

    def spots(self):
        return [] if self.game.t < self.unlock else [(i, f.x, f.y, 0.9) for i, f in enumerate(self.flags) if f.by is None]

    def touch(self, s, key):
        f = self.flags[key]
        if f.by is not None or any(o.by is s for o in self.flags):
            return
        if f.team != s.team:
            f.since = self.game.t
        f.by, f.team = s, s.team
        s.tags |= {"no_ride", "no_cloak"}
        s.cap = self.top

    def _drop(self, s):
        for f in self.flags:
            if f.by is s:
                f.by, f.x, f.y = None, s.x, s.y
                s.tags -= {"no_ride", "no_cloak"}
                s.cap = math.inf

    def death(self, s, by):
        self._drop(s)

    def leave(self, s):
        self._drop(s)

    def step(self, dt):
        m = self.game.map
        for f in self.flags:
            if f.by is not None:
                if m.is_haven(f.by.x, f.by.y):  # it can't be taken into a safe area: it stays at the door
                    s, f.by = f.by, None
                    s.tags -= {"no_ride", "no_cloak"}
                    s.cap = math.inf
                    continue
                f.x, f.y = f.by.x, f.by.y
                self.held[f.team] = self.held.get(f.team, 0.0) + dt
        team = self.flags[0].team
        if team is None or any(f.team != team for f in self.flags):
            self.count, self.holder = 0.0, None
        else:
            if team != self.holder:
                self.count, self.holder = 0.0, team
            if all(f.by is not None for f in self.flags):
                self.count += dt
            if self.count >= self.hold - 1e-9:
                self.over = team
        if self.over is None and self.game.t >= self.time - 1e-9:
            self._time_out()

    def _time_out(self):
        have: dict = {}
        for f in self.flags:
            if f.by is not None and self.game.t - f.since >= self.late:
                have[f.team] = have.get(f.team, 0) + 1
        rank = sorted(((have.get(t, 0), self.held.get(t, 0.0), t) for t in {*have, *self.held}), reverse=True)
        self.over = -1 if not rank or len(rank) > 1 and rank[0][:2] == rank[1][:2] else rank[0][2]

    def view(self):
        return [[[round(f.x), round(f.y), -1 if f.team is None else f.team, int(f.by is not None)] for f in self.flags],
                -1 if self.holder is None else self.holder, int(self.count)]

    def goal(self, s):
        f = min(self.flags, key=lambda f: (f.team == s.team, (f.x - s.x) ** 2 + (f.y - s.y) ** 2))
        return int(f.x), int(f.y)

    def result(self):
        if self.over is None:
            return None
        return "Draw" if self.over < 0 else f"Team {self.over + 1} won"


MODES = {"flags": Flags}


def build(game, settings: dict) -> Mode:
    cfg = game.map.mode
    return MODES[cfg["kind"]](game, cfg, settings)
