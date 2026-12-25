"""The bots of Nexin Nebula. A bot knows what a person in its seat would: the enemies on its own screen, where it last saw
the others (Sightings), the station as its seat last saw it, its own ship and its teammates. It flies and shoots through
the same controls as a person, with human-like aim (nebula_data.BOT_SKILL).

`think` decides, 5 times a second (T5); `drive` steers and aims every tick from what `think` left in the Brain. Both run
inside Game._bot. Step 1 of the plan: they launch, fight, break, hold and shelter on the station and go home to repair.
They don't shop yet (step 8)."""
import math

from . import nebula_data as D
from . import nebula_math as M
from .base import Sightings
from .nebula_station import AXES
from .nebula_wrap import diff, norm

HURT, WELL = 0.35, 0.9  # share of the hull: go home below, come back above
SIT = 90.0  # px from the station's center: well on the deck
CHASE = 1.4  # x the gun's range: how far a bot goes for an enemy it sees


class Brain:
    __slots__ = ("memory", "goal", "stop", "foe", "aim_at", "err", "home", "spotted", "side")

    def __init__(self):
        self.memory = Sightings(D.BOT_FORGET)
        self.goal: tuple | None = None  # where to fly
        self.stop = False  # slow down there, instead of passing through
        self.foe: int | None = None  # the enemy ship it shoots at
        self.aim_at: tuple | None = None  # or a spot: a part of the station
        self.err = 0.0
        self.home = False
        self.spotted = 0.0  # when it first saw `foe`
        self.side = 0.0


def think(g, s) -> None:
    b = s.brain
    skill = D.BOT_SKILL[g.skill]
    b.err = s.rng.gauss(0.0, math.radians(skill["err"]))
    b.side = s.rng.random() * math.tau
    if s.state == "dead":
        b.foe = b.goal = b.aim_at = None
        return
    # what is on its screen (the shared table has the view's margin too: not for a bot)
    _, _, hw, hh = g.box_of(s)
    seen = []
    for i, dx, dy in g.near()[s.i]:
        if abs(dx) <= hw and abs(dy) <= hh:
            o = g.ships[i]
            b.memory.saw((i, o.life), g.t, o.x, o.y, o.vx, o.vy)
            if g.target_ok(o, s.team) and not g.protected(o):
                seen.append((math.hypot(dx, dy), i))
    b.memory.prune(g.t)
    share = s.hull / s.hull_max
    b.home = share < (WELL if b.home else HURT)
    reach = D.WEAPONS[s.gun]["range"]
    foe = min(seen)[1] if seen and min(seen)[0] < reach * CHASE else None
    if foe != b.foe:
        b.foe, b.spotted = foe, g.t
    look, sx, sy = s.station or {"o": -1, "a": [0] * len(AXES), "b": 0, "c": [-1, 0, 0]}, D.STATION_X, D.STATION_Y
    b.aim_at, b.stop = None, False
    held = look["o"] if look["b"] else -1
    if held not in (-1, s.team):  # something of theirs to break: the nearest arm, then the orb
        arms = [i for i, a in enumerate(look["a"]) if a]
        spots = [(sx + AXES[i][0] * D.ARM_TO, sy + AXES[i][1] * D.ARM_TO) for i in arms] or [(sx, sy)]
        b.aim_at = min(spots, key=lambda p: math.hypot(diff(s.x, p[0]), diff(s.y, p[1])))
    if b.home and not (held == s.team and g.station.on_deck(s.x, s.y)):
        b.goal, b.stop = g.docks[s.team], True
    elif b.aim_at:  # stand off at the gun's working range
        ax, ay = b.aim_at
        dx, dy = diff(ax, s.x), diff(ay, s.y)
        d = math.hypot(dx, dy) or 1.0
        k = reach * M.WORKING / d
        b.goal, b.stop = (norm(ax + dx * k), norm(ay + dy * k)), True
    elif held == s.team and s.place % 3 == 2:  # one in three hunts instead of sitting at home
        last = b.memory.fresh(g.t)
        b.goal = (last[0][1]["x"], last[0][1]["y"]) if last else _on(sx, sy, b.side, 3 * SIT)
    else:
        b.goal, b.stop = _on(sx, sy, s.place * math.tau / g.per_team, SIT), True


def _on(x: float, y: float, a: float, r: float) -> tuple:
    return norm(x + math.cos(a) * r), norm(y + math.sin(a) * r)


def drive(g, s) -> None:
    b = s.brain
    if s.state == "dead" or b.goal is None:
        s.mx = s.my = 0.0
        s.fire = False
        return
    # steer: thrust along the difference between the speed it wants and the speed it has
    gx, gy = diff(s.x, b.goal[0]), diff(s.y, b.goal[1])
    d = math.hypot(gx, gy) or 1.0
    want = min(s.top, math.sqrt(s.thrust * d)) if b.stop else s.top
    dvx, dvy = gx / d * want - s.vx, gy / d * want - s.vy
    n = math.hypot(dvx, dvy)
    if n < 25 and s.state != "docked":
        s.mx = s.my = 0.0
    elif s.state == "docked" and s.hull < s.hull_max:
        s.mx = s.my = 0.0
    else:
        s.mx, s.my = dvx / (n or 1.0), dvy / (n or 1.0)
    _aim(g, s, b)


def _aim(g, s, b) -> None:
    w = D.WEAPONS[s.gun]
    s.fire = False
    if s.state == "docked":
        s.aim = math.atan2(diff(s.y, b.goal[1]), diff(s.x, b.goal[0]))
        return
    foe = g.ships[b.foe] if b.foe is not None else None
    if foe is not None and g.target_ok(foe, s.team):
        tx, ty = diff(s.x, foe.x), diff(s.y, foe.y)
        t = M.flight_time(s.gun, math.hypot(tx, ty)) * D.BOT_SKILL[g.skill]["lead"]
        tx, ty = tx + foe.vx * t, ty + foe.vy * t
        size = foe.r
        waiting = g.t - b.spotted < D.BOT_SKILL[g.skill]["react"]
    elif b.aim_at is not None:
        tx, ty = diff(s.x, b.aim_at[0]), diff(s.y, b.aim_at[1])
        size, waiting = D.ARM_HALF, False
    else:
        return
    d = math.hypot(tx, ty)
    s.aim, s.dist = math.atan2(ty, tx) + b.err, d
    near = d <= w["range"] + size and not waiting and s.ring is None
    if "charge" in w:  # hold until it is full, let go when something is in reach
        s.fire = not (near and s.charge >= w["charge"] - 1e-9)
        return
    s.fire = near
    if w.get("remote") and foe is not None:  # set it off next to the ship it was meant for
        for shot in g.shots:
            if shot.who == s.who and math.hypot(diff(shot.x, foe.x), diff(shot.y, foe.y)) < w["blast"] * 0.5 + foe.r:
                s.click_at = g.t
                break
