"""Every number of Nexin Nebula, from Balance v1 in docs/arcade/nexin-nebula.md (the only source of numbers): change one
there first, then here. The formulas over them are in nebula_math.py; the rules in nebula.py and nebula_station.py hold
no number of their own. Lines marked (build) are values the design left open.

`front()` is what the browser needs before the first view; `arcade-frontend/src/games/nebulaRules.json` is its copy
(NEBULA_WRITE_FIXTURES=1 pytest arcade/tests/test_nebula_balance.py rewrites it)."""
import math

from .nebula_wrap import MAP

# ------------------------------------------------------------------------------------------------ release switches
# All rules are built; what a release doesn't contain is off: the server refuses it and never sends a word about it.
#   garage: gold, bounties, the shop, engine, shield, repair bot and the upgraded guns of the hulls that are on
#   hulls: the other hulls and their guns (only with the garage): False, True for all five, or a list of the ones that are
#          on, e.g. ("dreadnought",)
SWITCHES = {"garage": True, "hulls": True}  # release 3 (2026-12-25)

# ------------------------------------------------------------------------------------------------ match
SHIPS = 12
TEAM_COUNTS = (2, 3, 4)
TEAM_NAMES = ("Blue", "Orange", "Yellow", "Green")  # art guide, "Team colors"
KILL_LIMIT = {"min": 20, "max": 300, "default": 100}
MINUTES = {"min": 5, "max": 60, "default": 30}
RESPAWN = 5.0
DOCKS_MOST, DOCKS_AFTER_FIRST = 60.0, 15.0  # s the docks stay shut at the start at most: in all, and after the first ready pilot
IDLE = 60.0  # s without a key or the mouse: a bot flies until the next input
KILL_CREDIT = 10.0  # s: a hit this recent counts for the kill or the assist
SAVED_MAX = 64  # saved ships of people who left (T9)

# ------------------------------------------------------------------------------------------------ map
STATION_X = STATION_Y = MAP / 2
DOCK_DIST = 1500.0
DOCK_R = 250.0  # nothing is shot into or out of a dock's ring
DOCK_PARK_R = 116.0  # (build) docked ships stand on this circle, just outside the cradle (radius 90), one place per seat
# directions from the station, y down: 2 = left and right; 3 = upper left, upper right and lower right, all as far off the
# horizontal, because a wide view sees less up and down; 4 = the diagonals
DOCK_ANGLES = {2: (180.0, 0.0), 3: (210.0, 330.0, 30.0), 4: (225.0, 315.0, 45.0, 135.0)}
PROTECTION = 2.0  # s after leaving a dock's ring; ends when you shoot


def docks(teams: int, angles=None) -> list:
    """One place per team. `angles`: as this match dealt them, else in the order of the table."""
    return [((STATION_X + DOCK_DIST * math.cos(math.radians(a))) % MAP,
             (STATION_Y + DOCK_DIST * math.sin(math.radians(a))) % MAP) for a in angles or DOCK_ANGLES[teams]]


# ------------------------------------------------------------------------------------------------ view (V1, N2, N3)
VIEW_AREA = 800000.0
ASPECT_MIN, ASPECT_MAX, ASPECT_DEFAULT = 0.5, 3.0, 16 / 9
ASPECT_LATCH = 5.0  # s between two changes of a view's shape
VIEW_MARGIN = 128.0
INPUT_STALE = 1.5  # s without a message: thrust and fire stop
PRESS_BUFFER = 0.25  # (build) s a click made while the gun reloads still counts
HP_LEVELS = 6  # how a hull looks from outside: scorched up to 4 (two thirds), torn open up to 2 (one third)

# ------------------------------------------------------------------------------------------------ ships
FRICTION = 0.08  # of the speed, per second, while not thrusting
# hull, armor, thrust px/s2, top speed px/s, radius px, price, the base and the upgraded gun
CLASSES = {
    "scout": {"name": "Scout", "hull": 165, "armor": 0.0, "thrust": 420, "top": 340, "r": 15, "price": 0,
              "guns": ("light", "needle")},
    "interceptor": {"name": "Interceptor", "hull": 230, "armor": 0.05, "thrust": 370, "top": 325, "r": 17, "price": 400,
                    "guns": ("laser", "focus")},
    "fighter": {"name": "Fighter", "hull": 304, "armor": 0.10, "thrust": 310, "top": 295, "r": 19, "price": 800,
                "guns": ("cannon", "rail")},
    "gunship": {"name": "Gunship", "hull": 392, "armor": 0.15, "thrust": 240, "top": 260, "r": 23, "price": 1200,
                "guns": ("plasma", "charged")},
    "frigate": {"name": "Missile frigate", "hull": 443, "armor": 0.15, "thrust": 190, "top": 235, "r": 26, "price": 1500,
                "guns": ("missile", "remote")},
    "dreadnought": {"name": "Dreadnought", "hull": 708, "armor": 0.25, "thrust": 140, "top": 205, "r": 32, "price": 2200,
                    "guns": ("siege", "shock")},
}
CLASS_IDS = tuple(CLASSES)
START_CLASS = "scout"

PART_PRICES = (200, 500, 1000)
PART_STEPS = len(PART_PRICES)
ENGINE_THRUST = (0.0, 0.2, 0.4, 0.6)
ENGINE_TOP = (0.0, 0.1, 0.2, 0.3)
SHIELD = (0.0, 0.2, 0.4, 0.6)  # extra health, of the hull
REPAIR = (0.0, 0.01, 0.02, 0.03)  # of the hull, per second
PARTS = {"engine": "Engine", "shield": "Shield", "repair": "Repair bot"}
SHIELD_WAIT, SHIELD_FILL = 6.0, 6.0  # s without a hit before it refills, and how long a refill takes
REPAIR_WAIT = 5.0
DOCK_REPAIR = 0.10  # of the hull, per second
SWAP_GAP = 0.5  # s between two hull swaps

# ------------------------------------------------------------------------------------------------ guns
# kind: bolt (flies), beam (held, instant), shell (bursts at the aimed distance), missile (speeds up).
# dmg per hit (beam: per second); rate = shots per second at full charge; r = the shot's hit circle (beam: half width).
# charge = s to full charge. `rail` fires only when full; `charged` fires at any charge, from the plasma cannon's bolt
# up: its reload is the plasma cannon's, so 1.2 s of charge gives the design's 0.5 shots a second (build).
WEAPONS = {
    "light": {"name": "Light guns", "kind": "bolt", "price": 0, "dmg": 5, "rate": 8, "speed": 800, "range": 420, "r": 3},
    "needle": {"name": "Needle gun", "kind": "bolt", "price": 500, "dmg": 6, "rate": 8, "speed": 900, "range": 460, "r": 3,
               "pierce": True, "streak": 0.20, "streak_max": 3.4},
    "laser": {"name": "Laser beam", "kind": "beam", "price": 0, "dmg": 34, "rate": 1, "speed": 0, "range": 260, "r": 4},
    "focus": {"name": "Focusing beam", "kind": "beam", "price": 600, "dmg": 38, "rate": 1, "speed": 0, "range": 300, "r": 4,
              "heat": 0.25, "heat_max": 2.0},
    "cannon": {"name": "Cannon", "kind": "bolt", "price": 0, "dmg": 31, "rate": 1.6, "speed": 800, "range": 520, "r": 5},
    "rail": {"name": "Railgun", "kind": "bolt", "price": 800, "dmg": 100, "rate": 1 / 1.5, "speed": 2400, "range": 700, "r": 5,
             "pierce": True, "through": True, "charge": 1.0, "full_only": True},
    "plasma": {"name": "Plasma cannon", "kind": "shell", "price": 0, "dmg": 40, "rate": 1.25, "speed": 520, "range": 420,
               "r": 8, "blast": 50},
    "charged": {"name": "Charged plasma", "kind": "shell", "price": 1000, "dmg": 145, "rate": 0.5, "speed": 440,
                "range": 460, "r": 16, "blast": 95, "charge": 1.2, "from": "plasma"},
    "missile": {"name": "Ballistic missiles", "kind": "missile", "price": 0, "dmg": 128, "rate": 0.6, "speed": 400,
                "top": 1000, "accel": 700, "range": 600, "r": 9, "blast": 75},
    "remote": {"name": "Remote warhead", "kind": "missile", "price": 1200, "dmg": 135, "rate": 0.6, "speed": 400,
               "top": 1000, "accel": 700, "range": 650, "r": 9, "blast": 115, "remote": True},
    "siege": {"name": "Siege gun", "kind": "shell", "price": 0, "dmg": 150, "rate": 0.4, "speed": 360, "range": 520, "r": 12,
              "blast": 110, "station": 1.25},
    "shock": {"name": "Shockwave shell", "kind": "shell", "price": 1500, "dmg": 195, "rate": 0.4, "speed": 400, "range": 560,
              "r": 12, "blast": 125, "station": 1.25, "shove": (320.0, 100.0)},
}
WEAPON_IDS = tuple(WEAPONS) + ("arm",)  # "arm": the station's guns
BLAST_NEAR, BLAST_FAR = 0.50, 0.15  # of the damage: the shot touches the hull / its center a blast radius away
SHOTS_MAX = 96  # T7
RANGE_MAX = 1000.0  # Done means 9

# ------------------------------------------------------------------------------------------------ station
STATION_HP = 400  # per ship of a team
STATION_GROWTH, STATION_GROWTH_MAX = 0.05, 2.0  # a minute, up to double
DECK_R = 160.0  # shelter and capture: the ship's center
ORB_R = 44.0
ARM_ANGLES = (45.0, 135.0, 225.0, 315.0)
# with 3 teams, by the owner's dock: the order the arms come back in (2 and 4 teams: clockwise from the dock)
ARM_ORDER_3 = {210.0: (225.0, 135.0, 315.0, 45.0), 330.0: (315.0, 135.0, 45.0, 225.0), 30.0: (45.0, 135.0, 225.0, 315.0)}
ARM_FROM, ARM_TO, ARM_HALF = 160.0, 217.0, 23.0  # a capsule along its center line, tip at 240
STATION_R = ARM_TO + ARM_HALF
# 12 damage a second, as two shots of 6 (build)
ARM_GUN = {"dmg": 6, "rate": 2, "speed": 500, "range": 320, "r": 4}
SHELTER_STRAIN = 2.0  # a shot that would have hit a sheltering ship hurts the station this much more
QUIET = 12.0  # s without a hit: regeneration, docked repair and the shop
REGEN = 0.015  # of each part, per second
ARM_RETURN, ARM_RETURN_HP = 45.0, 0.5
REBUILD_EVERY, REBUILD_ORB = 5.0, 0.5  # after a capture: an arm at once, then one every 5 s
CAPTURE = 15.0
DRAIN_EMPTY, DRAIN_ENEMY = 1.0, 2.0  # s of progress lost per second

# ------------------------------------------------------------------------------------------------ gold
GOLD_START = 150
INCOME = 4.0  # a second
HOLD_INCOME = 3.0  # a second, to each player of the holding team
BEHIND_KILLS, BEHIND_MAX = 4, 3  # a second more for every so many kills a team is behind the leaders, and the most of it
BEHIND_KILLS_HULLS, BEHIND_MAX_HULLS = 2, 5  # the same with all hulls on: a hull's price makes a lead last longer
KILL_BASE, KILL_BASE_REPEAT = 100, 25
REPEAT_AFTER, REPEAT_WINDOW = 2, 180.0  # from the third kill of the same victim in 3 minutes
KILL_STREAK, KILL_STREAK_MAX = 25, 300
KILL_SURVIVED_FREE, KILL_SURVIVED_MAX = 30, 300  # 1 gold a second past the first 30
ASSIST = 50
BREAK_ARM, BREAK_ORB = 25, 100
CAPTURE_GOLD, CAPTURE_PER_MIN, CAPTURE_MAX = 150, 50, 500
DEATH_KEEP = 0.5

# ------------------------------------------------------------------------------------------------ bots
AIM_SPREAD = 3.5  # degrees: the Normal bot, and the spread every balance table assumes
BOT_SKILL = {"easy": {"err": 7.0, "lead": 0.7, "react": 0.6}, "normal": {"err": AIM_SPREAD, "lead": 0.9, "react": 0.35},
             "hard": {"err": 2.0, "lead": 1.0, "react": 0.2}}  # Skimmer's skills
BOT_SHOPS_EVERY = 1.0  # s between two looks into the shop (T5)
BOT_SPENDS_AFTER = 180.0  # s after a person left before a bot spends the gold on their ship
# bots with the other hulls on (Balance v1, section 4, "Bots and hulls")
BOT_MOST = {"scout": 3, "dreadnought": 1}  # of a hull in a team, flown or saved for; two of any other
BOT_LIGHT = ("scout", "interceptor")  # one of these always stays
BOT_HEAVY = ("gunship", "frigate", "dreadnought")  # whoever saves for one flies a needle Scout first; light ships that met one skirmish
BOT_ONE_OF_EACH = 6  # a team of this many flies one of each hull
BOT_BEAM_RING = 0.9  # of its range: how far from its target a beam ship circles
BOT_INCOME, BOT_FLIES = 7.7, 300.0  # gold a second it reckons with; s it wants to fly a hull it saved for
BOT_SETTLES = ("gunship", "fighter", "interceptor")  # the next goal when it can pay nothing
BOT_LIGHT_BREAKS_OFF = 0.85  # the share of hull left at which an Interceptor, or a light ship that met a big one, goes home from a fight; the others 0.66
BOT_LATE = 180.0  # s before the end: no more saving
BOT_NEXT_GOAL = 300.0  # s after buying a hull before it thinks of another
# what its team needs, on the scale of the duel model's logarithms, 0.7 = twice as good (build):
BOT_NEEDS = 0.5  # how much the station counts against fighting ships
BOT_SAME_HULL = 0.5  # less for each teammate in the same hull
BOT_SWAPS = 0.15  # so much better another hull must be before it changes
BOT_WAITS = 10.0  # s a bot leaves the ship in its dock when the person left it there (a reload), so they can still shop
BOT_THINK = 6  # ticks between two decisions (T5)
BOT_ASPECT = 2.4  # the canvas a bot "sees": Balance v1, section 6
BOT_FORGET = 6.0


def class_on(cls: str, switches: dict) -> bool:
    hulls = switches["hulls"]
    return cls == START_CLASS or bool(switches["garage"] and hulls and cls in CLASSES and (hulls is True or cls in hulls))


def weapon_on(w: str, switches: dict) -> bool:
    for cls, c in CLASSES.items():
        if w in c["guns"]:
            return class_on(cls, switches) and (w == c["guns"][0] or bool(switches["garage"]))
    return w == "arm"


def _gun(w: str, switches: dict) -> dict:
    d = {k: v for k, v in WEAPONS[w].items() if k not in ("price", "from")}
    if switches["garage"]:
        d["price"] = WEAPONS[w]["price"]
    return d


def front(switches: dict | None = None) -> dict:
    """What the browser knows from the start: only what this release contains."""
    sw = switches or SWITCHES
    classes = {}
    for cls, c in CLASSES.items():
        if class_on(cls, sw):
            row = {k: c[k] for k in ("name", "hull", "armor", "thrust", "top", "r")}
            row["guns"] = [w for w in c["guns"] if weapon_on(w, sw)]
            if sw["garage"]:
                row["price"] = c["price"]
            classes[cls] = row
    out = {"map": MAP, "friction": FRICTION, "teams": list(TEAM_NAMES), "respawn": RESPAWN,
           "protection": PROTECTION, "hpLevels": HP_LEVELS, "viewArea": VIEW_AREA, "aspect": [ASPECT_MIN, ASPECT_MAX],
           "dock": {"r": DOCK_R, "at": {str(n): [[round(x, 2), round(y, 2)] for x, y in docks(n)] for n in TEAM_COUNTS}},
           "station": {"x": STATION_X, "y": STATION_Y, "deck": DECK_R, "orb": ORB_R, "arms": list(ARM_ANGLES),
                       "armFrom": ARM_FROM, "armTo": ARM_TO, "armHalf": ARM_HALF, "capture": CAPTURE},
           "classes": classes, "weapons": {w: _gun(w, sw) for w in WEAPONS if weapon_on(w, sw)},
           "armGun": dict(ARM_GUN)}
    if sw["garage"]:
        out["parts"] = {"names": dict(PARTS), "prices": list(PART_PRICES), "thrust": list(ENGINE_THRUST),
                        "top": list(ENGINE_TOP), "shield": list(SHIELD), "repair": list(REPAIR)}
    return out
