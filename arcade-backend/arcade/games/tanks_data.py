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
REVERSE = 3.0
ACCEL = 12.0  # to full speed, or to a stop, in half a second
TURN = math.pi  # half a circle a second
HEALTH = 100

# --- on foot, in the holding cell
WALK_R = 0.35
WALK = 2.5
CELL_SECONDS = 15.0
CELL = (-14.0, -3.0, 8.0, 6.0)  # x, y, w, h from the city's centre: the yard inside its walls
CELL_WALL = 0.5
SPAWN = (0.0, 6.0)  # a tank arrives here, from the city's centre, facing down
SPAWN_GAP = 3.0  # teammates arrive side by side

# --- weapons: damage, seconds between two shots, range, tiles/s
CANNON = {"dmg": 20, "every": 0.5, "range": 12.0, "speed": 20.0}
MUZZLE = 1.5  # the shot appears this far ahead of the tank's middle
SHOT_HIT_R = 1.0  # a shot whose path comes this close to a tank's middle hits it

GONE_SECONDS = 60.0  # a disconnected player's tank stands still this long, then their place is free

# --- keys, as bits of one step's input
FWD, BACK, LEFT, RIGHT, FIRE = 1, 2, 4, 8, 16
KEYS = 31
QUEUE_MAX = 5  # steps waiting before the oldest are skipped
HOLD_STEPS = 6  # steps without word from the page during which the last keys still count

TEAMS = ("Red", "Blue", "Green", "Yellow", "Purple", "Cyan", "Pink", "White")
