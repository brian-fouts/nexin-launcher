"""Nexin Siege: the numbers (docs/arcade/nexin-siege-balance.md, which wins over this file). Metres, seconds, kg. y points down the
screen. The page has the movement and shot numbers too (arcade-frontend/src/games/siegeMoveLogic.ts); the fixture keeps them alike."""
import math
from dataclasses import dataclass

TICK = 30
DT = 1 / TICK
SEND_EVERY = 2  # every viewer 15 times a second, half of them each step (tech T3)

# what the page holds down
FWD, BACK, LEFT, RIGHT, FIRE = 1, 2, 4, 8, 16
KEYS = FWD | BACK | LEFT | RIGHT | FIRE
QUEUE_MAX = 6  # inputs waiting; older ones are dropped
HOLD_STEPS = 15  # no input came: the last keys count on for this long (tech P1), then the soldier stands still

# movement (balance 2)
ACCEL = 6.0  # times the top speed, a second
COAST = math.exp(-3 * DT)  # what is left of the speed after a step without keys
STOP = 0.05  # of the top speed: below it, still
BACKWARDS = 0.75

# view (balance 1): metres to each side of your soldier
VIEW_W, VIEW_H = 19.5, 10.0  # every window shows at least this; bots get exactly this
VIEW_W_MAX, VIEW_H_MAX = 23.0, 13.0
VIEW_MARGIN = 2.0  # what comes into view before the next update

REACH_UP = 8.0  # no shot goes further up or down the screen
SHOT_R = 0.1
LOW_OVER = 1.5  # a shot crosses low cover within this distance of where it was fired
BOUNCES_A_STEP = 3
SHOTS_MAX = 300  # live in a room of 40 soldiers (tech T6)


@dataclass(frozen=True)
class Weapon:
    n: int  # its number on the wire
    damage: float
    rate: float  # shots a second
    speed: float
    reach: float  # sideways, over all bounces
    bounces: int
    magazine: int
    reload: float
    spread: float = 0.0  # radians to each side
    slows: float = 1.0  # top speed while firing


@dataclass(frozen=True)
class Job:
    n: int
    top: float
    health: float
    r: float
    limit: float  # carried weight
    kit: float  # weight of the start kit
    armour: float  # what a hit still does
    weapon: str


WEAPONS = {
    "rifle": Weapon(1, 10, 5, 11, 12, 1, 30, 2.0),
    "machine gun": Weapon(2, 10, 6, 11, 12, 1, 80, 4.0, math.radians(3), 3.4 / 4.8),
}
JOBS = {
    "rifleman": Job(1, 6.0, 100, 0.4, 35, 16, 0.85, "rifle"),
    "heavy": Job(2, 4.8, 130, 0.5, 50, 31, 0.75, "machine gun"),
}
BODY_MAX = max(j.r for j in JOBS.values())
TURRET_GUN = Weapon(3, 8, 5, 11, 10, 1, 1 << 30, 0.0)
TURRET_UP, TURRET_LOCK, TURRET_LOOK, TURRET_HEALTH = 7.0, 0.5, 6, 250  # reach up and down, s to lock on, steps between looks
TEAM_MAX = 10
RESPAWN_S = 10.0
PEOPLE_MAX, BOTS_MAX = 24, 16


def load_factor(weight: float, limit: float) -> float:
    """How much of your speed the weight you carry leaves (balance 5): 1 up to the limit, half just over it, 0 from 50% over."""
    over = (weight - limit) / limit
    return 1.0 if over <= 0 else max(0.0, 0.5 - over)


def reach(w: Weapon, uy: float) -> float:
    """How far this weapon shoots in a direction: its range, and never more than REACH_UP up or down."""
    return min(w.reach, REACH_UP / abs(uy)) if uy else w.reach


def peak_shots(soldiers: int, turrets: int) -> int:
    """The most shots that can be in the air at once: everyone firing the weapon that fills the air most."""
    a = max(w.rate * w.reach / w.speed for w in WEAPONS.values())
    return math.ceil(soldiers * a + turrets * TURRET_GUN.rate * TURRET_GUN.reach / TURRET_GUN.speed)
