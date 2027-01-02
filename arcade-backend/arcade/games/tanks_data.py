"""Nexin Tanks: every number of the game in one place (docs/arcade/nexin-tanks.md "Rules and numbers"). Lengths are in
tiles, times in seconds, angles in radians (0 = right, clockwise on screen). The page gets what it needs of these in the
game's static data, so a number lives here only."""
import math

TICK = 30
DT = 1.0 / TICK

# --- map
CITIES = 4
PER_CITY = 4
# Everyone sees the same area, 42 x 24 tiles, in the shape of their own window (docs/art/nexin-tanks.md "Open points")
VIEW_AREA = 1008
ASPECT_MIN, ASPECT_MAX, ASPECT_DEFAULT = 1.0, 3.0, 2.4
VIEW_PAD = 3.0  # sent beyond the edge of it, so things are in place as they come in

# --- tank
TANK_R = 0.95  # it is 2 tiles wide
SPEED = 6.0
REVERSE = 4.5
ACCEL = 12.0  # to full speed, or to a stop, in half a second
BRAKE = 24.0  # against the way it rolls, and backing up: a shot at a turret, then out again (owner)
TURN = math.pi  # half a circle a second
HEALTH = 100

# --- on foot, in the holding cell
WALK_R = 0.35
WALK = 2.5
CELL_SECONDS = 15.0
CELL = (-2.5, -2.5, 3.0, 3.0)  # x, y, w, h from the city's centre: an open yard inside the command centre, its gate at the bay
SPAWN = (0.0, 2.0)  # a tank arrives here, from the city's centre, facing down: on its bay, where orbs are dropped too
PLAN_SECONDS = 2.5  # bots keep off the ground a mayor is about to build on, this long after the page last named it
SPAWN_GAP = 2.0  # from there to the other places on the bay

# --- weapons. A tank has no gun of its own: it fires only the lasers and rockets it picked up (owner: "you start off defenseless")
MUZZLE = 1.5  # the shot appears this far ahead of the tank's middle
SHOT_HIT_R = 1.0  # a shot whose path comes this close to a tank's middle hits it

GONE_SECONDS = 60.0  # a disconnected player's tank stands still this long, then their place is free

# --- keys, as bits of one step's input
FWD, BACK, LEFT, RIGHT, FIRE, ROCKET = 1, 2, 4, 8, 16, 64  # a page sends both for its one fire key: a rocket if you carry one, else the laser
KEYS = 127
QUEUE_MAX = 5  # steps waiting before the oldest are skipped
HOLD_STEPS = 6  # steps without word from the page during which the last keys still count

TEAMS = ("Red", "Blue", "Green", "Yellow", "Purple", "Cyan", "Pink", "White")

# ---------------------------------------------------------------- cities (build 2)
ITEMS = ("laser", "medkit", "dfg", "bomb", "orb", "rocket", "base", "plasma", "sleeper", "wall", "mine")
TURRETS = ("base", "plasma", "sleeper")
# the tech tree: two lines, each research opening the next (owner): what it takes to orb a city, and what defends one
ATTACK = ("laser", "bomb", "medkit", "orb", "rocket", "dfg")
DEFENCE = ("base", "mine", "plasma", "wall", "sleeper")
NEEDS = {item: before for line in (ATTACK, DEFENCE) for before, item in zip((None, *line), line)}
CARRY = {"laser": 1, "medkit": 2, "bomb": 2, "orb": 1, "rocket": 1, "base": 2, "plasma": 1, "sleeper": 2, "wall": 5,
         "mine": 3, "dfg": 2}
MAKE = {"laser": 10.0, "medkit": 15.0, "bomb": 20.0, "orb": 60.0, "rocket": 10.0, "base": 20.0, "plasma": 40.0,
        "sleeper": 20.0, "wall": 8.0, "mine": 15.0, "dfg": 15.0}
STOCK = 2  # a bay holds this many full loads of its item
# of these a city has no more than this many at once: on the bay, carried and placed together. A lost one is made again
EXIST = {"orb": 1, "laser": PER_CITY, "rocket": PER_CITY, "base": 10, "plasma": 10, "sleeper": 10}

GRID = 2  # buildings stand on a grid of squares this many tiles wide, lined up with the city's command centre
BUILD = 3 * GRID  # a building is 3 x 3 of them. Nothing else snaps: tanks and what they put down stand anywhere
BAY = 2  # its bay: the bottom rows
REACH = 60.0  # a city is built within this of its command centre, along each axis
START_COINS = 700  # a house, and research and a factory for the laser
COST = {"house": 100, "research": 300, "factory": 300, "hospital": 500}
ORB_COST = {"research": 1800, "factory": 2700}
INCOME, EARNS, UPKEEP = 10.0, 4.0, 0.5  # command centre, a working factory, a research facility: coins a second
RESEARCH_SECONDS, ORB_RESEARCH_SECONDS = 30.0, 60.0
HOUSES_PER_BUILDING = 0.5  # the owner's multiplier; may go up to 3
HOUSE_RANGE = 30.0
HOUSES_MAX = 20
ORBABLE = 11  # a city with this many buildings beside its command centre can be orbed; one with an orb factory always (owner)
WHOLE_CITY = 36  # buildings in a complete city
REARM = 20.0  # what a lost factory made works again this long after it is rebuilt
RAID = {"kill": 50, "building": 100}
HEAL = 20.0  # a hospital's bay, health a second

# damage, health. Every type: a shot per half second, 20 tiles/s. They reach further than any tank gun (owner: "it should not be
# possible to stand outside of the range and attack it"): the longest is 11 + MUZZLE + 1.42, to the corner of a turret. Someone who
# comes into range has WAKES seconds while it aims: time to drive in, fire one shot and back out
TURRET = {"base": (10, 200), "plasma": (20, 400), "sleeper": (5, 100)}
TURRET_RANGE, TURRET_EVERY, TURRET_SPEED, TURRET_WAKES = 14.0, 0.5, 20.0, 1.0
TURRET_NEAR = 12.0  # of the middle of one of your own buildings
WALLS_MAX, MINES_MAX, DFGS_MAX = 60, 20, 10  # the turrets: see EXIST
SLEEPER_SHOWS = 3.0
WALL_HP = 300
BUILDING_HP = 600  # a gun takes its time over one (24 lasers, 12 s), a bomb doesn't; without housing a rival's first hit is enough
LIES_R = 0.6  # a shot that passes this close to the middle of a bomb, mine or DFG hits it
BLOCK = 2  # turrets and walls are square, this many tiles wide: one square of the buildings' grid, though they stand on none
LASER = {"dmg": 25, "every": 0.5, "range": 11.0, "speed": 28.0}
ROCKETS = {"dmg": 40, "every": 0.6, "range": 11.0, "speed": 24.0}
ORB_SLOW = 0.75  # a tank that carries the orb drives this fast, forwards and backwards
ORB_R = 0.9
ORB_HITS = 3  # rival hits that destroy an orb waiting on its bay
MINE_DMG, MINE_R = 60, 1.2
FREEZE, FREEZE_FREE = 3.0, 3.0
BOMB_FUSE, BOMB_HITS, BOMB_REACH = 5.0, 3, 1.5

# --- people
REQUEST_SECONDS = 60.0  # an unanswered request to join ends
ASK_AGAIN = 120.0  # after being declined or fired
AWAY_SECONDS, AWAY_WARNING = 600.0, 540.0

# --- score: every player keeps their own, for as long as they are in the game
CITY_SCORE = 185  # a complete city's, times the square of how complete it was at its biggest
WIPE_SHARE = 0.25
SCORE = {"building": 5, "kill": 2, "bot": 1}
SAME_VICTIM = 300.0  # destroying the same player again scores nothing for this long
