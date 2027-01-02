"""Nexin Siege: the numbers (docs/arcade/nexin-siege-balance.md, which wins over this file). Metres, seconds, kg. y points down the
screen. The page has the movement and shot numbers too (arcade-frontend/src/games/siegeMoveLogic.ts); the fixture keeps them alike."""
import math
from dataclasses import dataclass

TICK = 30
DT = 1 / TICK
SEND_EVERY = 2  # every viewer 15 times a second, half of them each step (tech T3)

# what the page holds down
FWD, BACK, LEFT, RIGHT, FIRE, SPRINT, RELOAD, SWAP, THROW, HEAL, KIT = 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024
KEYS = 2047
QUEUE_MAX = 6  # inputs waiting; older ones are dropped
HOLD_STEPS = 15  # no input came: the last keys count on for this long (tech P1), then the soldier stands still
WAIT_STEPS = 6  # ... but for the first of them it waits, and walks the late inputs two a step when they are here
SPARE = 2  # inputs kept in hand against a wobbly line
# A page shows the others a moment late, where they really were, and says which moment. Its shots meet them as it saw them, at most this many
# steps back: bots and creatures, and people, who must still be able to sidestep what they see coming
PAST_MOST, PAST_PEOPLE = 15, 4

# movement (balance 2)
ACCEL = 6.0  # times the top speed, a second
COAST = math.exp(-3 * DT)  # what is left of the speed after a step without keys
STOP = 0.05  # of the top speed: below it, still
BACKWARDS = 0.75

# energy (balance 2)
ENERGY, SPRINT_X = 100.0, 8.1 / 6.0  # the full bar; how much faster a sprint is
SPRINT_COST, REFILL = 20 * DT, 12.5 * DT  # a step
REST_STEPS = 30  # from the last use until it refills
FRESH = 20.0  # run dry, you sprint again from here
BUILDING = 3  # Soldier.heal: the tool has something to build or repair
GUN_UP_STEPS = 6  # from the end of a sprint until you can shoot

SAFE_HEAL = 25 * DT  # a step, in a safe area

# hands (balance 4)
SWAP_STEPS = 12  # from one gun to the next
THROW_STEPS, THROW_UP = 21, 15  # from one grenade to the next; until the gun is up again after one
# the medic's tool: health a second for a teammate and for himself, the most one body gets from several medics, its reach and what it costs
HEAL_MATE, HEAL_SELF, HEAL_MOST, HEAL_REACH, HEAL_COST, HEAL_SLOW = 8 * DT, 4 * DT, 12 * DT, 3.0, 8 * DT, 0.6
KIT_HEALTH, KIT_STEPS = 40.0, 120  # a medkit: this much health over 4 s, unless you are hit

# grenades (balance 4): they fly to where you point, lie there, and go off
LOB_REACH, LOB_NEAR, LOB_FLY, LOB_FUSE, LOB_BOUNCE = 8.0, 1.0, 24, 45, 0.5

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
    pellets: int = 1  # they fly apart evenly, over `spread` to each side
    blast: tuple = ()  # (m, damage in the middle, damage at the edge)
    name: str = ""
    who: tuple = ()  # the classes that can use it
    price: int = 0
    kg: float = 0.0
    spare_kg: float = 0.0  # a magazine, belt or rocket
    spare_price: int = 0
    free: int = 0  # so many magazines are filled up for nothing when you come back and in a safe area
    main: bool = False  # you carry one of these; the others come on top
    built: float = 1.0  # times the damage against what engineers build
    line: str = ""


@dataclass(frozen=True)
class Job:
    n: int
    name: str
    top: float
    health: float
    r: float
    limit: float  # carried weight
    gun: str  # the start kit: its gun, armour, grenades and medkits; a pistol always
    armour: str
    grenades: int = 0
    kits: int = 0
    tool: float = 0.0  # kg of the tool that E works with: a medic heals with it
    builds: int = 0  # an engineer: he builds and repairs with it, and has so many gun turrets for nothing in each life
    line: str = ""


@dataclass(frozen=True)
class Armour:
    n: int
    name: str
    lets: float  # what a hit still does
    kg: float
    price: int
    line: str


@dataclass(frozen=True)
class Item:
    name: str
    kg: float
    price: int
    line: str


@dataclass(frozen=True)
class Build:
    """Something an engineer puts down and builds (balance 7)."""
    n: int  # its number on the wire
    name: str
    group: str  # what counts together for the limits
    price: int
    kg: float
    work_s: float  # for one engineer
    health: float
    cells: int  # 1 m each
    most: int  # standing at once for each engineer, and for a team
    team: int
    pay: int  # for finishing it, and for destroying it
    wreck: int
    camp: float  # m it stays away from a safe area
    gun: Weapon | None = None
    up: float = 0.0  # m its gun looks up and down the screen
    things: bool = False  # it aims at what is built (and at vehicles, step 7), never at people
    line: str = ""


ALL = ("rifleman", "heavy", "medic", "engineer")
WEAPONS = {
    "pistol": Weapon(8, 8, 3, 11, 8, 1, 12, 1.2, name="Pistol", who=ALL, kg=1, line="Never runs out"),
    "rifle": Weapon(1, 10, 5, 11, 12, 1, 30, 2.0, name="Assault rifle", who=("rifleman",), kg=5, spare_kg=0.5, spare_price=5, free=4, main=True,
                    line="Good at any range"),
    "battle": Weapon(4, 27, 2, 11, 14, 0, 15, 2.0, name="Battle rifle", who=("rifleman",), price=500, kg=6, spare_kg=0.5, spare_price=10, free=3,
                     main=True, line="Hits hard, far"),
    "smg": Weapon(5, 6.5, 7, 11, 9, 1, 35, 1.8, math.radians(3), name="Submachine gun", who=ALL, price=100, kg=3, spare_kg=0.5, spare_price=5,
                  free=4, line="Light and fast"),
    "shotgun": Weapon(6, 7, 1.1, 11, 6, 1, 6, 2.5, math.radians(8), pellets=7, name="Shotgun", who=("rifleman", "medic", "engineer"), price=300, kg=4,
                      spare_kg=0.5, spare_price=10, free=3, line="Wins up close"),
    "hmg": Weapon(2, 10, 6, 11, 12, 1, 80, 4.0, math.radians(3), 3.4 / 4.8, name="Machine gun", who=("heavy",), kg=12, spare_kg=2, spare_price=10,
                  free=3, main=True, line="80 shots, slows you"),
    "launcher": Weapon(7, 80, 0.5, 10, 14, 0, 1, 2.0, blast=(2.5, 60, 20), name="Rocket launcher", who=("heavy",), price=400, kg=10, spare_kg=2,
                       spare_price=20, free=2, built=2.5, line="Blasts a group"),
}
GRENADE = Weapon(9, 0, 1, 0, LOB_REACH, 9, 1, 0, blast=(3.0, 60, 20))
ARMOUR = {
    "vest": Armour(0, "Light vest", 0.85, 6, 100, "15% less harm"),
    "combat": Armour(1, "Combat armour", 0.75, 12, 300, "25% less harm"),
    "plate": Armour(2, "Plate armour", 0.6, 24, 700, "40% less, heavy"),
}
ITEMS = {
    "grenade": Item("Grenade", 1, 30, "G throws it"),
    "medkit": Item("Medkit", 1, 40, "F: 40 health"),
}
JOBS = {
    "rifleman": Job(1, "Rifleman", 4.5, 100, 0.4, 35, "rifle", "vest", grenades=2, line="Fast and good at everything. Best alone"),
    "heavy": Job(2, "Heavy", 3.6, 130, 0.5, 50, "hmg", "combat", line="Slow and tough. Machine gun, rockets"),
    "medic": Job(3, "Medic", 4.65, 100, 0.4, 30, "smg", "vest", kits=2, tool=3, line="Hold E to heal a teammate beside you, or yourself"),
    "engineer": Job(4, "Engineer", 4.2, 100, 0.4, 35, "smg", "vest", tool=3, builds=1, line="T puts down a turret, hold E to build it. Holds a room"),
}
STACK_MAX = 12  # of one thing you can have
# What the shop puts together for each class, one after the other: what it would buy next with one click. Nobody is over the limit with all of it.
SETS = {
    "rifleman": (("Ready to go", {"combat": 1, "grenade": 4, "medkit": 1}), ("More punch", {"battle": 1}), ("Close quarters", {"shotgun": 1})),
    "heavy": (("Ready to go", {"launcher": 1}), ("More rockets", {"rocket": 4})),
    "medic": (("Ready to go", {"combat": 1, "medkit": 3}), ("Close quarters", {"shotgun": 1})),
    "engineer": (("Ready to go", {"combat": 1, "barricade": 1}), ("Another turret", {"turret-gun": 1}), ("Close quarters", {"shotgun": 1})),
}

# money (balance 6)
MONEY = 400
PAY, IDLE_S = 1, 30  # a second; it stops for who touches nothing for this long
KILL, ASSIST, ASSIST_PART, CARRIER = 100, 50, 0.25, 50  # a kill, a part in one (this much of the health), on top for who carried a flag
FLAG_TAKEN, FLAG_AGAIN_S = 50, 60  # a flag that others had, at most so often
HOLDS, HOLDS_NEAR, NEAR_M = 2, 1, 20  # a second while you carry a flag, and for teammates so near to it
HEALED = 0.8  # for each health of a teammate that an enemy had taken
BODY_MAX = max(j.r for j in JOBS.values())
FASTEST = max(j.top for j in JOBS.values()) * SPRINT_X

# what engineers build (balance 7)
TURRET_GUN = Weapon(3, 8, 5, 11, 10, 1, 1 << 30, 0.0, name="Gun turret")
TURRET_ROCKET = Weapon(10, 200, 0.4, 10, 13, 0, 1 << 30, 0.0, name="Rocket turret", built=1.0)
TURRET_LOCK, TURRET_LOOK = 0.5, 6  # s to lock on, steps between looks
POST_R = 0.45  # m: a turret, for who shoots at it
BUILDS = {
    "turret-gun": Build(1, "Gun turret", "turret", 120, 10, 8, 250, 1, 2, 4, 30, 60, 12.0, TURRET_GUN, 7.0, line="Hits people, 10 m"),
    "turret-rocket": Build(2, "Rocket turret", "turret", 200, 14, 12, 250, 1, 2, 4, 30, 60, 12.0, TURRET_ROCKET, 8.0, True, line="Breaks turrets, 13 m"),
    "barricade": Build(3, "Barricade", "barricade", 30, 4, 3, 250, 2, 3, 6, 5, 10, 4.0, line="Stops people, shots"),
}
BUILD_REACH, BUILD_NEAR, BUILD_FAR, BUILD_START = 2.6, 1.1, 2.2, 0.2  # m the tool reaches; m from him it is put down; its health at first, a part
REPAIR, REPAIR_MOST, REPAIRED, ORPHAN_S = 20 * DT, 30 * DT, 0.5, 60  # health a step, and from several engineers together; money for each that an enemy took; s it stands once its engineer is gone
WORKS_MAX = 120  # in a match (tech B2); far more than the rules of play come to
PLACE_STEPS = 8  # from one try to put something down to the next
TEAM_MAX = 10
RESPAWN_S = 10.0
AWAY_S = 10.0  # a person who is gone this long has left the match
PEOPLE_MAX, BOTS_MAX, BOT_TEAM = 24, 16, 3

# Bots (only what a person could do): `react` s from first sight to the first shot, never under 0.3 (test_bot_reaction.py), `aim` the usual
# miss in radians, `turn` radians a second, `on` and `off` s of firing and pausing, `dodge` s between changes of the strafe,
# `throws` how likely a grenade is at each look (5 a second) at somebody in reach.
BOT_SKILL = {
    "easy": {"react": 0.65, "aim": 0.16, "turn": 3.5, "on": (0.4, 0.9), "off": (0.5, 1.1), "dodge": (0.9, 1.9), "throws": 0.02},
    "normal": {"react": 0.45, "aim": 0.10, "turn": 5.0, "on": (0.6, 1.3), "off": (0.3, 0.8), "dodge": (0.5, 1.2), "throws": 0.05},
    "hard": {"react": 0.32, "aim": 0.06, "turn": 7.0, "on": (0.9, 1.8), "off": (0.2, 0.5), "dodge": (0.35, 0.9), "throws": 0.08},
}


def load_factor(weight: float, limit: float) -> float:
    """How much of your speed the weight you carry leaves (balance 5): 1 up to the limit, half just over it, 0 from 50% over."""
    over = (weight - limit) / limit
    return 1.0 if over <= 0 else max(0.0, 0.5 - over)


def reach(w: Weapon, uy: float) -> float:
    """How far this weapon shoots in a direction: its range, and never more than REACH_UP up or down."""
    return min(w.reach, REACH_UP / abs(uy)) if uy else w.reach


def peak_shots(soldiers: int, turrets: int) -> int:
    """The most shots that can be in the air at once: everyone firing the weapon that fills the air most."""
    a = max(w.rate * w.pellets * w.reach / w.speed for w in WEAPONS.values())
    return math.ceil(soldiers * a + turrets * TURRET_GUN.rate * TURRET_GUN.reach / TURRET_GUN.speed)
