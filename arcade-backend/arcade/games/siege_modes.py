"""Nexin Siege: what a match is about. The map file names its mode and carries its settings (tech M1); the game calls the hooks below and
knows no more than that, so soldiers, weapons and buildings work the same in every mode (M2). Flags are the first one; the co-op map
against aliens (Bug Hunt) will be another class here.

A hook may put tags on a soldier (no_ride, no_cloak) and cap its speed (M3)."""
import math

from . import siege_data as D
from .siege_bots import Goal
from .siege_map import OPEN, SILL
from .siege_move import gap

PUBLIC_EVERY = 15  # steps between two looks at what everybody is told: twice a second (tech V4)
HOLD_S, HOLD_MEMBER_S, SIZE_S = 30, 3, 300  # s to hold the flags: 30 and 3 for each member, by the team's largest size in the last 5 minutes

APART = 1.1  # m between two flags on the ground
CLEAR = 2.0  # m from a safe area to the nearest flag on the ground: nobody inside can touch it or stand in its way


class Mode:
    kind = ""
    bounties = False  # whether a streak of kills puts a price on a soldier's head
    CAMP_FILLS = False  # whether who steps into a safe area gets his ammo by himself, as at a crate

    def __init__(self, game, cfg: dict, settings: dict):
        self.game, self.cfg = game, cfg
        self.news = False  # something everybody should know at once

    def friends(self, team: int) -> set:
        """The teams this one can't hurt, its own included. Everything else is an enemy, creatures too (Bug Hunt E1)."""
        return {team}

    def starts(self) -> list:
        """Where soldiers come to life."""
        return self.game.map.starts

    def furnish(self, field):
        """The field is there, and empty: what the match itself puts on it."""

    def fill(self, soldiers: int) -> int:
        """How many soldiers bots fill the match up to, when the host picked this many; 0: none ever come."""
        return soldiers

    def bots(self, people: int) -> int:
        """So many bots should be here with so many people."""
        return min(self.game.fill - people, D.BOTS_MAX)

    def job(self, team) -> str | None:
        """The class of the next bot in this team, or None: as in every squad."""
        return None

    def supplies(self) -> list:
        """Where ammo can be bought besides the safe areas: (x, y, m from it)."""
        return []

    def start(self):
        """Everybody is seated; the match begins."""

    def step(self, dt: float):
        """Once a step, after everybody moved and shot."""

    def spots(self) -> list:
        """What can be touched: (key, x, y, radius)."""
        return []

    def keeps(self) -> list:
        """Where nothing may be built: (x, y, m from it)."""
        return []

    def touch(self, s, key):
        """A living soldier stands on a spot. Whether that used it up: if not, the next one there is asked."""
        return False

    def death(self, s, by):
        """This body died; `by`: the soldier who did it, or None."""

    def leave(self, s):
        """This soldier is gone from the match."""

    def view(self) -> list:
        """What everybody may know, as plain numbers. Nothing in here may give a hidden soldier away."""
        return []

    def rules(self) -> dict:
        """What a page shows of the rules."""
        return {}

    def goal(self, s):
        """Where a bot of this soldier's team wants to go: a Goal, or None."""
        return None

    def scores(self) -> dict:
        """More columns for the final table, and what each team gets in them: {"cols": [[key, name]], "teams": {team: {key: text}}}."""
        return {"cols": [], "teams": {}}

    def winner(self):
        """The team that won, or None."""
        return None

    def won(self, team) -> bool:
        return team == self.winner()

    def log(self) -> dict:
        """More for the line about this match in the log."""
        return {}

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
        self.home = x, y
        self.by = None  # the soldier who carries it
        self.team = None  # who had it last
        self.since = 0.0
        self.shown = x, y  # where everybody was last told it is
        self.den = None  # where a bot that carries it goes to stand


class Sizes:
    """How large each team was lately: a team can't shed people to need less time."""
    def __init__(self):
        self.log: dict = {}  # team -> [(since when, size)], the oldest first

    def note(self, t: float, sizes: dict) -> None:
        for team in {*sizes, *self.log}:
            log, n = self.log.setdefault(team, []), sizes.get(team, 0)
            if not log or log[-1][1] != n:
                log.append((t, n))
            while len(log) > 1 and log[1][0] <= t - SIZE_S:  # an entry counts until the next one
                del log[0]

    def most(self, team) -> int:
        return max((n for _, n in self.log.get(team, ())), default=0)


class Flags(Mode):
    """Hold every flag at once for `need` s, on the move or not (the map's `hold_s` is the most it can be); at the time limit the one with more flags wins, then whoever held them
    longest (docs/arcade/nexin-siege.md, Rules: carrying a flag, winning)."""
    kind = "flags"
    bounties = True

    def __init__(self, game, cfg, settings):
        super().__init__(game, cfg, settings)
        places = game.map.places
        n = whole(settings.get("flags"), cfg["flags"], 1, len(places))
        self.flags = [Flag(x, y) for x, y in places[:n]]
        self.hold, self.time = cfg["hold_s"], cfg["time_s"]
        self.sizes, self.sized = Sizes(), -1.0
        own = cfg["settings"]
        self.unlock, self.late, self.top = own["unlock_s"], own["late_s"], own["carrier_top"]
        self.count = 0.0  # s the same team has held them all
        self.holder = None
        self.held: dict = {}  # team -> s it held flags, added up
        self.paid: dict = {}  # soldier -> when it was last paid for taking a flag from others
        self.over = None

    def need(self, team) -> float:
        """How long this team has to hold them."""
        return min(self.hold, HOLD_S + HOLD_MEMBER_S * max(1, self.sizes.most(team)))

    def spots(self):
        """Where a flag can be taken, and from how far: under a car from beside it, since the car keeps everybody out."""
        if self.game.t < self.unlock:
            return []
        over = lambda f: max((c.hw + 0.6 for c in self.game.field.cars.all if gap(c, f.x, f.y) <= 0), default=0.9)  # noqa: E731
        return [(i, f.x, f.y, over(f)) for i, f in enumerate(self.flags) if f.by is None]

    def keeps(self):
        return [(*f.home, 1.0) for f in self.flags] + [(f.x, f.y, 1.0) for f in self.flags if f.by is None]

    def touch(self, s, key):
        f = self.flags[key]
        if f.by is not None or self.game.map.is_haven(s.x, s.y):
            return False
        if f.team != s.team:
            f.since = self.game.t
            if f.team is not None and self.game.t - self.paid.get(s.n, -1e9) >= D.FLAG_AGAIN_S:
                self.paid[s.n] = self.game.t
                self.game.pay(s, "flag", D.FLAG_TAKEN)
        other = next((o for o in self.flags if o.by is s), None)
        f.by, f.team = s, s.team
        f.den = other.den if other else self.game.rng.choice(self.game.map.places)
        self.news = True
        s.tags |= {"no_ride", "no_cloak"}
        s.cap = self.top
        return True

    def _drop(self, s):
        """All that this soldier carries comes to rest around him."""
        for f in self.flags:
            if f.by is s:
                f.by = None
                f.x, f.y = self._rest(s.x, s.y, [(o.x, o.y) for o in self.flags if o is not f and o.by is None], f)
                self.news = True
                s.tags -= {"no_ride", "no_cloak"}
                s.cap = math.inf

    def _rest(self, x, y, others, f) -> tuple:
        """The nearest place to (x, y) for a flag: in the open, a step away from the other flags, and too far from a safe area to be reached
        or guarded from inside. Nothing solid lies between, nor two corners that touch, so it never ends up behind a wall or in a cell that only
        has corners in common with where anybody can walk (a turret stood in a nook behind a barricade, say)."""
        m = self.game.map

        def free(px, py):
            return m.at(math.floor(px), math.floor(py)) in (OPEN, SILL)  # int() would count just outside as inside

        def good(px, py):
            return free(px, py) and all((px - ox) ** 2 + (py - oy) ** 2 >= APART ** 2 for ox, oy in others) and not any(
                a - CLEAR < px < a + w + CLEAR and b - CLEAR < py < b + h + CLEAR for a, b, w, h in m.safe)
        def walks(px, py, steps):
            cx, cy = math.floor(x), math.floor(y)
            for k in range(1, steps + 1):
                qx, qy = math.floor(x + (px - x) * k / steps), math.floor(y + (py - y) * k / steps)
                if not free(qx, qy) or qx != cx and qy != cy and not (free(qx, cy) or free(cx, qy)):
                    return False
                cx, cy = qx, qy
            return True
        if good(x, y):
            return x, y
        for r in range(1, 31):
            for i in range(24):
                dx, dy = math.cos(i * math.tau / 24) * r * 0.25, math.sin(i * math.tau / 24) * r * 0.25
                if good(x + dx, y + dy) and walks(x + dx, y + dy, 2 * r):
                    return x + dx, y + dy
        return f.home

    def death(self, s, by):
        if by is not None and by is not s and any(f.by is s for f in self.flags):
            self.game.pay(by, "carrier", D.CARRIER)
        self._drop(s)

    def leave(self, s):
        self._drop(s)

    def step(self, dt):
        m = self.game.map
        if self.game.t >= self.sized + 1:
            self.sized = self.game.t
            self.sizes.note(self.game.t, self.game.team_sizes())
        for f in self.flags:
            if f.by is not None:
                if m.is_haven(f.by.x, f.by.y):  # they can't be taken into a safe area: they stay outside
                    self._drop(f.by)
                    continue
                f.x, f.y = f.by.x, f.by.y
                self.held[f.team] = self.held.get(f.team, 0.0) + dt
        self._pay(dt)
        team = self.flags[0].team
        if team is None or any(f.team != team for f in self.flags):
            self.count, self.holder = 0.0, None
        else:
            if team != self.holder:
                self.count, self.holder = 0.0, team
            if all(f.by is not None for f in self.flags):
                self.count += dt
            if self.count >= self.need(team) - 1e-9:
                self.over = team
        if self.over is None and self.game.t >= self.time - 1e-9:
            self._time_out()

    def _pay(self, dt):
        """Holding a flag pays who carries it, and those of his team who stay near."""
        men = {f.by.n: f.by for f in self.flags if f.by is not None}
        if not men:
            return
        for s in men.values():
            s.pack.money += D.HOLDS * dt
        r = D.NEAR_M
        near = {o.n: o for s in men.values() for o in self.game.field.grid.near(s.x - r, s.y - r, s.x + r, s.y + r)
                if o.n not in men and o.team == s.team and o.alive and (o.x - s.x) ** 2 + (o.y - s.y) ** 2 <= r * r}
        for o in near.values():
            o.pack.money += D.HOLDS_NEAR * dt

    def _time_out(self):
        have: dict = {}
        for f in self.flags:
            if f.by is not None and self.game.t - f.since >= self.late:
                have[f.team] = have.get(f.team, 0) + 1
        rank = sorted(((have.get(t, 0), self.held.get(t, 0.0), t) for t in {*have, *self.held}), reverse=True)
        self.over = -1 if not rank or len(rank) > 1 and rank[0][:2] == rank[1][:2] else rank[0][2]

    def view(self):
        """[[x, y, team that has it, who carries it (0: it lies there)] of each flag], the team that has them all (-1: none), s it has
        held them, s it needs. Where a flag is, everybody knows: to the metre while it is carried."""
        for f in self.flags:
            f.shown = (round(f.x), round(f.y)) if f.by is not None else (round(f.x, 2), round(f.y, 2))
        h = self.holder
        return [[[*f.shown, -1 if f.team is None else f.team, 0 if f.by is None else f.by.n] for f in self.flags],
                -1 if h is None else h, int(self.count), 0 if h is None else round(self.need(h))]

    def goal(self, s):
        """A team that has them all goes to a base with them and stands there; until then everybody goes where the nearest flag it lacks was
        last told to be, carriers too."""
        mine = next((f for f in self.flags if f.by is s), None)
        if mine is not None and all(f.by is not None and f.team == s.team for f in self.flags):
            den = self.flags[0].den  # the same one for all of them
            return Goal(den[0], den[1], 4.0, True)
        foreign = [f for f in self.flags if f.by is None or f.team != s.team]
        if not foreign:
            f = self.flags[s.n % len(self.flags)]
            return Goal(*f.shown, 6.0)
        f = min(foreign, key=lambda f: (f.shown[0] - s.x) ** 2 + (f.shown[1] - s.y) ** 2)
        if f.by is not None:
            return Goal(*f.shown, 3.0, True)  # before his time is up
        return Goal(*f.shown, 0.0, True) if self.game.t >= self.unlock else Goal(*f.shown, 5.0)

    def rules(self):
        return {"time": self.time, "unlock": self.unlock}

    def winner(self):
        return None if self.over is None or self.over < 0 else self.over

    def scores(self):
        return {"cols": [["held", "Flag held" if len(self.flags) == 1 else "Flags held"]], "teams": {s.team: {"held": _clock(self.held.get(s.team, 0))}
                                                           for s in [*self.game.soldiers.values(), *self.game.saved.values()]}}

    def result(self):
        if self.over is None:
            return None
        return "Draw" if self.over < 0 else f"{self.game.team_name(self.over)} won"


def _clock(s: float) -> str:
    return f"{int(s) // 60}:{int(s) % 60:02d}"


MODES = {"flags": Flags}


def _mode(m) -> type:
    from . import siege_hunt  # it needs what is above
    return {**MODES, "hunt": siege_hunt.Hunt}[m.mode["kind"]]


def ground(m):
    """This map as its mode plays it: with what the mode puts there for good. The same one for every match."""
    lay = getattr(_mode(m), "lay", None)
    return lay(m) if lay else m


def build(game, settings: dict) -> Mode:
    return _mode(game.map)(game, game.map.mode, settings)
