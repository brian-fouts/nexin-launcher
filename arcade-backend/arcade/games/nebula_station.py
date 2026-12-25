"""The station in the middle of the Nexin Nebula map (docs/arcade/nexin-nebula.md, "Rules: stations"): four arms with
guns, then the orb, then 15 seconds alone on the deck. It holds only its own state; nebula.py moves the ships and shots
and pays the gold. Health is kept as a share of whole (0..1), so it grows with the match by itself."""
import math

from . import nebula_data as D
from . import nebula_math as M
from .nebula_wrap import diff, hit, norm

ARMS = range(len(D.ARM_ANGLES))
ORB = len(D.ARM_ANGLES)  # the orb's part number
AXES = [(math.cos(math.radians(a)), math.sin(math.radians(a))) for a in D.ARM_ANGLES]
NEVER = -1e9


def rebuild_order(nteams: int, dock: float) -> list:
    """The arms as they come back after the team whose dock lies at angle `dock` captured it: clockwise from there, so every
    dock gets the same station. (Always the same arm first gave the dock beside that arm the better station every time.)
    Three docks don't lie alike to four arms: their orders are in the table."""
    if nteams == 3:
        return [D.ARM_ANGLES.index(a) for a in D.ARM_ORDER_3[dock]]
    return sorted(ARMS, key=lambda i: (D.ARM_ANGLES[i] - dock) % 360)


class Station:
    def __init__(self, teams: int, docks=None):
        self.nteams = teams
        self.docks = docks or D.DOCK_ANGLES[teams]  # each team's, as an angle
        self.x, self.y = D.STATION_X, D.STATION_Y
        self.owner: int | None = None  # whose arms and orb these are; None = open: anyone may capture it
        self.last: int | None = None  # who held it before that
        self.held_from = 0.0
        self.held = 0.0  # how long the last owner held it (the capture reward)
        self.arms = [0.0 for _ in ARMS]
        self.orb = 0.0
        self.builds: list = []  # after a capture: (when, arm) for each arm still to be rebuilt
        self.hit_at = NEVER
        self.breakers: list = [{} for _ in range(ORB + 1)]  # per part: who -> damage since it was whole
        self.guns = [0.0 for _ in ARMS]
        self.cap_team: int | None = None
        self.cap = 0.0
        self.contested = False
        self.sitters: set = set()  # who sat on it for the running capture
        self.captures = 0

    # ------------------------------------------------------------------------------ geometry (positions from the center)
    def rel(self, x: float, y: float) -> tuple:
        return diff(self.x, x), diff(self.y, y)

    def on_deck(self, x: float, y: float) -> bool:
        rx, ry = self.rel(x, y)
        return rx * rx + ry * ry <= D.DECK_R ** 2

    def gun_at(self, i: int) -> tuple:
        ax, ay = AXES[i]
        return norm(self.x + ax * D.ARM_TO), norm(self.y + ay * D.ARM_TO)

    def standing(self) -> list:
        return [i for i in ARMS if self.arms[i] > 0]

    def first_hit(self, rx: float, ry: float, dx: float, dy: float, r: float) -> tuple | None:
        """(how far along 0..1, part) of the first standing part a shot of radius r moving from (rx, ry) touches."""
        far = D.STATION_R + r + math.hypot(dx, dy)
        if self.orb <= 0 or rx * rx + ry * ry > far * far:
            return None
        best = None
        t = hit(rx, ry, dx, dy, D.ORB_R + r)
        if t is not None:
            best = (t, ORB)
        for i in ARMS:
            if self.arms[i] > 0:
                ax, ay = AXES[i]
                t = M.capsule_hit(rx * ax + ry * ay, ry * ax - rx * ay, dx * ax + dy * ay, dy * ax - dx * ay,
                                  D.ARM_FROM, D.ARM_TO, D.ARM_HALF + r)
                if t is not None and (best is None or t < best[0]):
                    best = (t, i)
        return best

    def gap(self, part: int, rx: float, ry: float) -> float:
        if part == ORB:
            return math.hypot(rx, ry) - D.ORB_R
        ax, ay = AXES[part]
        return M.capsule_gap(rx * ax + ry * ay, ry * ax - rx * ay, D.ARM_FROM, D.ARM_TO, D.ARM_HALF)

    def exposed(self, rx: float, ry: float) -> int | None:
        """The part that takes a hit near this spot: the nearest standing arm, or the orb once all arms are gone."""
        if self.orb <= 0:
            return None
        arms = self.standing()
        return min(arms, key=lambda i: self.gap(i, rx, ry)) if arms else ORB

    # ------------------------------------------------------------------------------ rules
    @property
    def holder(self) -> int | None:
        """The team it shelters, pays and lets shop: only while the orb lives."""
        return self.owner if self.orb > 0 else None

    def quiet(self, t: float) -> bool:
        return t - self.hit_at >= D.QUIET

    def whole(self, part: int, t: float) -> float:
        arm, orb = M.station_parts(self.nteams, t)
        return orb if part == ORB else arm

    def damage(self, part: int, dmg: float, who, t: float) -> dict | None:
        """`who` hurts a part. Returns its breakers (who -> damage) if that broke it. The orb can't be hurt while an arm
        stands, but the hit still counts as one: the station isn't quiet."""
        if self.orb <= 0 or dmg <= 0:
            return None
        self.hit_at = t
        if part == ORB:
            if self.standing():
                return None
            now = self.orb
        else:
            now = self.arms[part]
        if now <= 0:
            return None
        whole = self.whole(part, t)
        done = min(dmg, now * whole)
        left = now - dmg / whole
        if left < 1e-9:
            left = 0.0
        by = self.breakers[part]
        by[who] = by.get(who, 0.0) + done
        if part == ORB:
            self.orb = left
        else:
            self.arms[part] = left
        if left > 0:
            return None
        self.breakers[part] = {}
        if part == ORB:
            self.last, self.held = self.owner, t - self.held_from
            self.owner, self.builds = None, []
            self._clear_capture()
        return by

    def _clear_capture(self) -> None:
        self.cap_team, self.cap, self.sitters, self.contested = None, 0.0, set(), False

    def _regrow(self, t: float, dt: float) -> None:
        while self.builds and t >= self.builds[0][0]:
            self.arms[self.builds.pop(0)[1]] = D.ARM_RETURN_HP
        if not self.quiet(t):
            return
        grow = D.REGEN * dt
        back = t - self.hit_at >= D.ARM_RETURN and not self.builds
        for i in ARMS:
            if self.arms[i] > 0:
                self.arms[i] = min(1.0, self.arms[i] + grow)
                if self.arms[i] == 1.0:
                    self.breakers[i] = {}
            elif back:
                self.arms[i] = D.ARM_RETURN_HP
        self.orb = min(1.0, self.orb + grow)
        if self.orb == 1.0:
            self.breakers[ORB] = {}

    def step(self, t: float, dt: float, on: dict) -> dict | None:
        """One tick. `on`: team -> who is on the deck now. Returns {team, who, held} when it is captured."""
        if self.orb > 0:
            self._regrow(t, dt)
            return None
        teams = list(on)
        self.contested = len(teams) > 1
        if self.contested:
            return None  # paused for everyone
        if not teams or (self.cap > 0 and teams[0] != self.cap_team):
            self.cap = max(0.0, self.cap - dt * (D.DRAIN_ENEMY if teams else D.DRAIN_EMPTY))
            if self.cap < 1e-9:
                self._clear_capture()
            return None
        team = teams[0]
        self.cap_team = team
        self.cap += dt
        self.sitters |= set(on[team])
        if self.cap < D.CAPTURE - 1e-9:
            return None
        got = {"team": team, "who": self.sitters, "held": self.held}
        self.owner, self.held_from, self.held = team, t, 0.0
        self.orb, self.hit_at = D.REBUILD_ORB, NEVER
        order = rebuild_order(self.nteams, self.docks[team])
        self.arms = [D.ARM_RETURN_HP if i == order[0] else 0.0 for i in ARMS]
        self.builds = [(t + D.REBUILD_EVERY * n, i) for n, i in enumerate(order) if n]
        self.breakers = [{} for _ in range(ORB + 1)]
        self.guns = [0.0 for _ in ARMS]
        self.captures += 1
        self._clear_capture()
        return got

    # ------------------------------------------------------------------------------ what someone looking at it sees
    def look(self) -> dict:
        def level(share):
            return math.ceil(share * 10)
        return {"o": -1 if self.owner is None else self.owner, "a": [level(a) for a in self.arms], "b": level(self.orb),
                "c": [-1 if self.cap_team is None else self.cap_team, round(self.cap, 1), int(self.contested)]}
