"""Nexin Siege: the numbers (docs/arcade/nexin-siege-balance.md, which wins over this file). Metres, seconds, kg. y points down the
screen. The page has the movement and shot numbers too (arcade-frontend/src/games/siegeMoveLogic.ts); the fixture keeps them alike."""
import math
from dataclasses import dataclass

TICK = 30
DT = 1 / TICK
SEND_EVERY = 2  # every viewer 15 times a second, half of them each step (tech T3)

# what the page holds down
FWD, BACK, LEFT, RIGHT, FIRE, SPRINT, RELOAD, SWAP, THROW, HEAL, KIT, CLOAK, SCOPE, SMOKES, PULSE = 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384
KEYS = 32767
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

# an infiltrator (balance 8). CLOAK and SCOPE say what he wants to be, so a lost message changes nothing for long
VEIL_STEPS, VEIL_MOVING, VEIL_STILL = 15, 10 * DT, 5 * DT  # steps until nobody sees him any more; energy a step, on the move and still
SHOWN_ATTACK, SHOWN_HIT = 60, 30  # steps he is seen again after he attacked, and after a hit
SHIMMER_M, SHIMMER_STEPS, GAZE_TURN = 6.0, 6, 8 * DT  # seen so near, in front, for so many steps; how fast "in front" turns with you, a step
STAB_ARC = BACK_ARC = math.radians(60)  # to each side of where he points; of straight behind the other
SCOPE_STEPS, SCOPE_M, SCOPE_V, SCOPE_BLIND = 15, 25.0, 40 * DT, 10.0  # steps to switch it on or off; m the view goes out, m a step; m around him he doesn't see then
AIM_SLOW = 0.4  # top speed while he aims a gun that wants aiming, without its scope

# grenades (balance 4): they fly to where you point, lie there, and go off
LOB_REACH, LOB_NEAR, LOB_FLY, LOB_FUSE, LOB_BOUNCE = 10.0, 1.0, 30, 45, 1.0  # a wall is a mirror: it takes no speed
# smoke (step 6c): steps until the can opens (it has lain still for 0.15 s then); the cloud's radius, its life and how long it grows, steps; m anybody sees
# through at most; health it takes from whoever stands in it, every SMOKE_EVERY steps, whatever he wears; clouds at once
SMOKE_FUSE, SMOKE_R, SMOKE_STEPS, SMOKE_GROWS, SMOKE_SEES, SMOKE_HURTS, SMOKE_EVERY, SMOKES_MAX = 35, 3.5, 300, 30, 2.0, 4.0, 15, 8
SMOKES_EACH, SMOKE_GOES = 2, 30  # clouds of one thrower at a time; steps in which one that makes room drifts apart
# the repelling pulse (step 6c): m from his edge, all round, steps it works; steps from one to the next, and until the gun is up again after one; m/s and
# steps a grenade flies that it flings away (a shot keeps its own speed and gets its full reach again)
PULSE_R, PULSE_STEPS, PULSE_GAP, PULSE_UP, PULSE_V, PULSE_FLY = 3.0, 6, 15, 9, 12.0, 15

# view (balance 1): metres to each side of your soldier
VIEW_W, VIEW_H = 19.5, 10.0  # every window shows at least this; bots get exactly this
VIEW_W_MAX, VIEW_H_MAX = 23.0, 13.0
VIEW_MARGIN = 2.0  # what comes into view before the next update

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
    free: int = 0  # the standard spares: so many magazines come with it, once in a match, and ammo is bought up to as many
    energy: bool = False  # it has no ammo: `magazine` is its charge and `reload` the time it takes to recharge, for nothing. It wants the core
    up: float = 8.0  # m it shoots up and down the screen at most
    far: float = 0.0  # its reach through a scope, every way; 0: it has none
    aim: float = 0.0  # s to aim before each shot
    melee: bool = False  # a blade: who stands before him is hit at once
    behind: float = 0.0  # its damage from behind
    own: bool = False  # it hurts your own side and yourself in full
    main: bool = False  # you carry one of these; the others come on top
    built: float = 0.25  # times the damage against what engineers build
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
    smokes: int = 0
    kits: int = 0
    pulses: int = 1  # charges of the repelling pulse
    tool: float = 0.0  # kg of the tool that E works with: a medic heals with it
    cloak: float = 0.0  # kg of what makes him invisible
    extra: tuple = ()  # what is in the start kit besides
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
    most: int = 12  # he can have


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
    sense: float = 0.0  # m within which it finds who is invisible
    line: str = ""


@dataclass(frozen=True)
class Vehicle:
    """Something a team builds in a workshop and drives (balance 7). Its seats: who steers, and who is at the gun on top."""
    n: int  # its number on the wire
    name: str
    price: int
    work_s: float  # for one engineer, and for two; a third is no help
    pair_s: float
    health: float
    start: float  # the frame's
    half_l: float  # m
    half_w: float
    rings: tuple  # m along its length: the middles of the circles, half_w wide, that the map stops
    top: float  # m/s, and backwards
    back: float
    accel: float  # m/s a second, braking, and rolling with no key down
    brake: float
    rolls: float
    turns: float  # rad/s at most; it turns with speed / bend, so not at all while it stands
    bend: float
    bump: float  # what running somebody over does, once every BUMP_STEPS, from BUMP_V on
    gun: Weapon
    gun_at: float  # m: the middle of its gun's ring, along its length
    finish: int  # for building it, shared by work, and for destroying it, shared by damage
    wreck: int


ALL = ("rifleman", "heavy", "medic", "engineer", "infiltrator")
WEAPONS = {
    "pistol": Weapon(8, 8, 3, 11, 8, 1, 12, 1.2, name="Pistol", who=ALL, kg=1, line="Never runs out"),
    "rifle": Weapon(1, 10, 5, 11, 12, 1, 30, 2.0, name="Assault rifle", who=("rifleman",), kg=5, spare_kg=0.5, spare_price=10, free=4, main=True,
                    line="Good at any range"),
    "battle": Weapon(4, 27, 2, 11, 14, 0, 15, 2.0, name="Battle rifle", who=("rifleman",), price=500, kg=6, spare_kg=0.5, spare_price=12, free=3,
                     main=True, line="Hits hard, far"),
    "smg": Weapon(5, 6.5, 7, 11, 9, 1, 35, 1.8, math.radians(3), name="Submachine gun", who=ALL, price=100, kg=3, spare_kg=0.5, spare_price=8,
                  free=4, line="Light and fast"),
    "shotgun": Weapon(6, 7, 1.1, 11, 6, 1, 6, 2.5, math.radians(8), pellets=7, name="Shotgun", who=("rifleman", "medic", "engineer", "infiltrator"), price=300, kg=4,
                      spare_kg=0.5, spare_price=10, free=3, line="Wins up close"),
    "hmg": Weapon(2, 10, 6, 11, 12, 1, 80, 4.0, math.radians(3), 3.4 / 4.8, name="Machine gun", who=("heavy",), kg=12, spare_kg=2, spare_price=20,
                  free=3, main=True, line="80 shots, slows you"),
    "launcher": Weapon(7, 80, 0.5, 10, 14, 0, 1, 2.0, blast=(2.5, 60, 20), name="Rocket launcher", who=("heavy",), price=400, kg=10, spare_kg=2,
                       spare_price=15, free=2, built=2.5, line="Blasts a group"),
    "plasma": Weapon(11, 85, 0.4, 13, 19, 0, 5, 4.0, name="Plasma sniper", who=("infiltrator",), price=400, kg=8, energy=True, main=True,
                     up=9.5, far=35, aim=0.6, line="19 m, scope 35 m"),
    "blade": Weapon(12, 34, 1.5, 11, 1.2, 0, 1, 0.0, name="Blade", who=("infiltrator",), kg=1, melee=True, behind=85, built=1.0, line="Deadly from behind"),
    "plasma-rifle": Weapon(13, 18, 3, 11, 12, 0, 18, 2.5, name="Plasma rifle", who=("rifleman",), price=400, kg=5, energy=True, main=True, built=0.75,
                           line="Breaks turrets"),
    "plasma-carbine": Weapon(14, 9, 5, 11, 10, 0, 25, 2.5, name="Plasma carbine", who=("medic", "engineer", "infiltrator"), price=200, kg=3, energy=True,
                             built=0.75, line="Breaks turrets"),
}
# Not in the shop yet: their models and sounds aren't there. Take a name out of here and it is sold, and bots buy it (step 6b).
OFF: frozenset = frozenset()  # guns not on sale yet: none
CORE = "energy-core"  # one serves every energy gun. It is sold with the first one, and on you exactly while you carry one
GRENADE = Weapon(9, 0, 1, 0, LOB_REACH, 9, 1, 0, blast=(3.0, 60, 20), own=True, built=2.0)
SMOKE = Weapon(17, 0, 1, 0, LOB_REACH, 9, 1, 0, own=True)
ARMOUR = {
    "vest": Armour(0, "Light vest", 0.85, 6, 100, "15% less harm"),
    "combat": Armour(1, "Combat armour", 0.75, 12, 300, "25% less harm"),
    "plate": Armour(2, "Plate armour", 0.6, 24, 700, "40% less, heavy"),
}
ITEMS = {
    "grenade": Item("Frag grenade", 1, 20, "Blast, 3 m", 6),
    "smoke": Item("Smoke grenade", 1, 30, "Burns and blinds", 6),
    "medkit": Item("Medkit", 1, 40, "F: 40 health"),
}
CORES = {CORE: Item("Energy core", 5, 100, "For all energy guns")}
JOBS = {
    "rifleman": Job(1, "Rifleman", 4.5, 100, 0.4, 35, "rifle", "vest", grenades=3, line="Fast and good at everything. Best alone"),
    "heavy": Job(2, "Heavy", 3.6, 130, 0.5, 50, "hmg", "combat", grenades=2, pulses=2, line="Slow and tough. Machine gun, rockets"),
    "medic": Job(3, "Medic", 4.65, 100, 0.4, 30, "smg", "vest", grenades=1, smokes=1, kits=2, tool=3, line="Hold E to heal a teammate beside you, or yourself"),
    "engineer": Job(4, "Engineer", 4.2, 100, 0.4, 35, "smg", "vest", grenades=2, tool=3, builds=1, line="T puts down a turret, hold E to build it. Holds a room"),
    "infiltrator": Job(5, "Infiltrator", 4.95, 90, 0.4, 22, "smg", "", grenades=2, cloak=3, extra=("blade",), line="E makes you invisible. Blade from behind, or snipe"),
}
STACK_MAX = 12  # of one thing you can have
# What the shop puts together for each class, one after the other: what it would buy next with one click, after the ammo that is missing. Nobody is
# over the limit with all of it. 0: that stays behind. A third word: of the sets with the same one you choose, and have one of them.
SETS = {
    "rifleman": (("Ready to go", {"combat": 1, "grenade": 5, "medkit": 1}), ("More punch", {"battle": 1}, "gun"), ("Never runs dry", {"plasma-rifle": 1}, "gun"), ("Close quarters", {"shotgun": 1})),
    "heavy": (("Ready to go", {"launcher": 1}), ("More rockets", {"rocket": 3})),
    "medic": (("Ready to go", {"combat": 1, "medkit": 3, "smoke": 2}), ("Close quarters", {"smg": 0, "shotgun": 1})),
    "engineer": (("Ready to go", {"combat": 1, "barricade": 1}), ("Find the invisible", {"sensor": 1}, "build"), ("Another turret", {"turret-gun": 1}, "build"), ("Close quarters", {"shotgun": 1})),
    "infiltrator": (("Ready to go", {"smoke": 1, "medkit": 1}), ("Shoot from afar", {"smg": 0, "plasma": 1})),
}

# money (balance 6)
MONEY = 400
PAY, IDLE_S = 1.25, 30  # a second; it stops for who touches nothing for this long
KILL, ASSIST, ASSIST_PART, CARRIER = 100, 50, 0.25, 50  # a kill, a part in one (this much of the health), on top for who carried a flag
FLAG_TAKEN, FLAG_AGAIN_S = 50, 60  # a flag that others had, at most so often
HOLDS, HOLDS_NEAR, NEAR_M = 2, 1, 20  # a second while you carry a flag, and for teammates so near to it
HEALED = 0.8  # for each health of a teammate that an enemy had taken
BODY_MAX = max(j.r for j in JOBS.values())
FASTEST = max(j.top for j in JOBS.values()) * SPRINT_X

# what engineers build (balance 7)
TURRET_GUN = Weapon(3, 8, 5, 11, 10, 1, 1 << 30, 0.0, name="Gun turret")
TURRET_ROCKET = Weapon(10, 200, 0.4, 10, 13, 0, 1 << 30, 0.0, name="Rocket turret", built=1.0)
FASTEST_SHOT = max(w.speed for w in (*WEAPONS.values(), TURRET_GUN, TURRET_ROCKET))  # m/s
TURRET_LOCK, TURRET_LOOK = 0.5, 6  # s to lock on, steps between looks
POST_R = 0.45  # m: a turret, for who shoots at it
BUILDS = {
    "turret-gun": Build(1, "Gun turret", "turret", 120, 10, 8, 250, 1, 2, 4, 30, 60, 12.0, TURRET_GUN, 7.0, line="Hits people, 10 m"),
    "turret-rocket": Build(2, "Rocket turret", "turret", 200, 14, 12, 250, 1, 2, 4, 30, 60, 12.0, TURRET_ROCKET, 8.0, True, line="Breaks turrets, 13 m"),
    "barricade": Build(3, "Barricade", "barricade", 30, 2, 3, 150, 2, 3, 6, 5, 10, 4.0, line="Stops people, shots"),
    "sensor": Build(4, "Sensor", "sensor", 100, 6, 5, 80, 1, 1, 2, 25, 40, 8.0, sense=7.5, line="Finds the invisible"),
}
CAR_GUN = Weapon(15, 12, 6, 11, 12, 1, 1 << 30, 0.0, name="Car gun")
VEHICLES = {"car": Vehicle(1, "Armoured car", 800, 45, 28, 600, 150, 2.3, 1.1, (1.2, 0.0, -1.2), 8.25, 3.0, 5.5, 11.0, 2.5, 1.6, 4.0, 50, CAR_GUN, -0.25, 150, 200)}
RAN_OVER = 16  # the number of that weapon, for the news of a kill
CARS_MAX, CARS_TEAM = 4, 1  # in a match, and of one team
CAR_PAY = 200  # one press puts in so much at most
CAR_LEFT_M, CAR_LEFT_S = 10.0, 10  # an unfinished one is anybody's once no engineer of its team was so near for so long
CAR_REACH, CAR_DOOR, CAR_STEPS = 2.0, 1.5, 15  # m from its side: to work on it or pay for it, and to get in; steps from one seat to another, or out again
BUMP_V, BUMP_STEPS = 4.0, 30
ON_CAR = 0.25  # what is left of a bullet or a plasma shot; rockets and blasts do as much as to what engineers build
BUILD_REACH, BUILD_NEAR, BUILD_FAR, BUILD_START = 2.6, 1.1, 2.2, 0.2  # m the tool reaches; m from him it is put down; its health at first, a part
REPAIR, REPAIR_MOST, REPAIRED, ORPHAN_S = 20 * DT, 30 * DT, 0.5, 60  # health a step, and from several engineers together; money for each that an enemy took; s it stands once its engineer is gone
WORKS_MAX = 120  # in a match (tech B2); far more than the rules of play come to
SEARCHES = 2  # ways round something built that bots look for in one step, all of them together
PLACE_STEPS = 8  # from one try to put something down to the next
TEAM_MAX = 10
RESPAWN_S = 10.0
AWAY_S = 10.0  # a person who is gone this long has left the match
PEOPLE_MAX, BOTS_MAX, BOT_TEAM = 24, 16, 3
RESTOCK = 3  # a bot without ammo goes to a safe area for it when it can pay so many magazines; else it fights on with its pistol

# Bots (only what a person could do): `react` s from first sight to the first shot, never under 0.3 (test_bot_reaction.py), `aim` the usual
# miss in radians, `turn` radians a second, `on` and `off` s of firing and pausing, `dodge` s between changes of the strafe,
# `throws` how likely a grenade is at each look (5 a second) at somebody in reach, `pulse` how likely it answers a grenade or rocket with its pulse at all,
# `corners` how likely it thinks of throwing off a wall.
BOT_SKILL = {
    "easy": {"react": 0.65, "aim": 0.16, "turn": 3.5, "on": (0.4, 0.9), "off": (0.5, 1.1), "dodge": (0.9, 1.9), "throws": 0.04, "pulse": 0.25, "corners": 0.0},
    "normal": {"react": 0.45, "aim": 0.10, "turn": 5.0, "on": (0.6, 1.3), "off": (0.3, 0.8), "dodge": (0.5, 1.2), "throws": 0.09, "pulse": 0.5, "corners": 0.25},
    "hard": {"react": 0.32, "aim": 0.06, "turn": 7.0, "on": (0.9, 1.8), "off": (0.2, 0.5), "dodge": (0.35, 0.9), "throws": 0.14, "pulse": 0.75, "corners": 0.5},
}


def on_car(w: Weapon) -> float:
    return 1.0 if w is GRENADE else w.built if w.blast or w is TURRET_ROCKET else ON_CAR


def load_factor(weight: float, limit: float) -> float:
    """How much of your speed the weight you carry leaves (balance 5): 1 up to the limit, half just over it, 0 from 50% over."""
    over = (weight - limit) / limit
    return 1.0 if over <= 0 else max(0.0, 0.5 - over)


def reach(w: Weapon, uy: float, far: bool = False) -> float:
    """How far this weapon shoots in a direction: its range, and never more than `up` m up or down. `far`: through its scope."""
    return w.far if far else min(w.reach, w.up / abs(uy)) if uy else w.reach


def glint(d: float) -> int:
    """How strong the shimmer is from so near: 1 to 3."""
    return 3 if d < 2 else 2 if d < 4 else 1


def peak_shots(soldiers: int, turrets: int) -> int:
    """The most shots that can be in the air at once: everyone firing the weapon that fills the air most."""
    a = max(w.rate * w.pellets * w.reach / w.speed for w in WEAPONS.values())
    return math.ceil(soldiers * a + turrets * TURRET_GUN.rate * TURRET_GUN.reach / TURRET_GUN.speed)
