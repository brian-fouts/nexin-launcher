"""Skimmer Skirmish: teams of rune-driven hover-skiffs play capture the flag in a top-down arena of walls and
low walls (docs/arcade/skimmer-skirmish.md). An original game in the genre of ARC (Attack Retrieve Capture, 1995): our own
name, ships, maps, art and sounds. Shown text is space-themed; code ids stay generic.

V2 (owner corrections 2026-12-13, Rules v2): NO momentum. A ship moves only while a key is held (speed x input,
x 2/3 carrying a flag, + a conveyor's carry) and stops the tick the key is released. No holes: the old chasm tiles
are low walls (they block ships; shots and sight pass over them). Two tile masks (V3): `block` (ships: walls, low
walls, the platform edge) and `solid` (shots: walls only; bounce walls reflect lasers and seekers).
Step 3 (playable core): skiffs (SKIMMER_PHYS), ramparts, the arcane bolt on a mana meter,
HP / respawn / spawn shield, 2-team CTF with the Flintlock banner rules, a fixed 10-minute match (owner rule 26: most
captures wins, a tie is a draw; no mercy, no sudden death), every ship starts in its holding pen (owner rule 24),
bots by skill from the step-1 hit model, the death cause, and the end board.
Specials (Rules v2, owner rules 14-16): the ricochet (a bouncing laser projectile), the missile (`seeker`, straight,
a small wall blast) and the grenade (slow, a ring of wall-blocked shrapnel, at most 30 a ship (owner rule 28)). Owner rule 21: no
mines, no items, no shop. Ids stay generic so a reskin only changes CAUSES / SPECIALS text.
No fog of war (owner 2026-12-12: "no fog of war in this game"): everyone sees the whole arena. Bots still perceive
fairly (owner rule): only what a player in their seat sees on screen (BOT_SCREEN around them), computed once per view
tick and shared by all bots (T2); the DDA raycast decides line of fire (and the seeker in step 7), not visibility. Specials, map pieces and Switches follow in steps 7-12.

Numbers: the plan's "Rules" section (1 tile = 32 px, 30 Hz). Every number there comes from a formula; the tests check
the code against those formulas (no simulation)."""
import json
import math
import os
import random

from .base import BaseGame, Sightings, circle_rect_push, clamp, dist, num, seg_circle_hit
from .skimmer_maps import (ARENA_NAMES, ARENAS, CURRENTS, FOUR_WAY_ARENAS, GATES, LOW_WALL, NEUTRAL, OBELISK, PORTALS,
                           POWER_SPOTS, SOLID, SPACE, TEAM_PENS, TEAM_SPAWNS, TEAM_STANDS, TILE, WARD)

# ------------------------------------------------------------------------------------------------ physics (T7)
# One place for every movement constant; exported to skimmer_phys.json, which the frontend's prediction reads.
# V1 (Rules v2 "Movement"): v = speed x unit(input) x (carrier if carrying) + carry x conveyor arrow; no velocity
# state, release = 0 the same tick; speed + carry <= cap = 480 px/s = 16 px a tick (half a tile: no tunnelling).
# Owner rule 25 (2026-12-13): ships are 60% slower than v2's 240 px/s ("ships move quite slowly"), and a ship pushing
# against a conveyor keeps v2's 40 px/s ("pretty much perfect"): carry 96 - 40 = 56. A carrier still can't climb one
# (0.55 x 96 = 52.8 <= 56 < 96).
SKIMMER_PHYS = {
    "tile": TILE,
    "tick": 30,
    "speed": 96.0,  # px/s, a ship holding a key (WASD, normalised): 240 x 0.4 (owner rule 25)
    "carrier": 0.55,  # a flag carrier's speed factor: 52.8 px/s (under the carry, so it can't climb a conveyor)
    "carry": 56.0,  # a conveyor carries whatever is on it this fast along its arrow; against it a ship nets 40 px/s
    "cap": 480.0,  # speed + carry never exceeds this (V1)
    "radius": 12.0,  # ship collision circle
    # power-ups mode only (feedback 140fa5ba): the speed boost's factor, and a gravity well's pull: `pull_centre` px/s in
    # the middle falling to `pull_rim` at `pull_radius` px from it, i.e. 200 - r
    "boost": 1.6,
    "pull_radius": 160.0,
    "pull_centre": 200.0,
    "pull_rim": 40.0,
}
TICK = SKIMMER_PHYS["tick"]
DT = 1.0 / TICK
SPEED, CARRIER, CARRY, CAP = SKIMMER_PHYS["speed"], SKIMMER_PHYS["carrier"], SKIMMER_PHYS["carry"], SKIMMER_PHYS["cap"]
R = SKIMMER_PHYS["radius"]
V_MAX = SPEED  # top speed off a conveyor
PHYS_JSON = os.path.join(os.path.dirname(__file__), "skimmer_phys.json")

# ------------------------------------------------------------------------------------------------ rules (step 1)
HP = 100
RESPAWN = 5.0  # the default Respawn wait (s) in the holding pen; the lobby picks 0-30 (respawn_wait)
RESPAWN_MAX = 30
# feedback 76da95a4 (batch 1 step 3): a destroyed ship stays at its death spot ("down") for DOWN s before the pen. It
# counts inside the Respawn wait (pen time = wait - DOWN; a wait under DOWN spawns at the wait with no pen stop), so the
# captures math is unchanged. While down the ship is dead: not drawn, not hittable, not seen, no input acted on.
DOWN = 2.0
SHIELD = 3.0  # invulnerable, may fire; ends early once you leave your base zone
BASE_ZONE = 6 * TILE  # from your banner stand: spawns, the shield, the Loadout (step 7)
# owner rule 17: every screen shows VIEW_AREA world px² (the client's zoom = sqrt(w h / VIEW_AREA)). Bots perceive only
# a player's screen (owner rule: bots see what a player in their seat would; no fog to narrow it): the box of that area
# at BOT_ASPECT, the typical laptop map canvas (open-work 2026-12-14 step 6), as half extents ~ (435, 155) world px
# = 13.6 x 4.85 tiles. A bot ship's aspect is BOT_ASPECT too, so its grenade clamp and view box are the same box.
VIEW_AREA = 270000
BOT_ASPECT = 2.8
BOT_SCREEN = (math.sqrt(VIEW_AREA * BOT_ASPECT) / 2, math.sqrt(VIEW_AREA / BOT_ASPECT) / 2)  # half width, half height
# owner rules 22-23 (interest culling, S): each player's view carries full data only for what is on their screen (the
# VIEW_AREA box at their reported map aspect, clamped, centred on their ship or pen) plus VIEW_MARGIN; between that and
# the influence box (the screen grown by half a screen on every side: 2 x width, 2 x height) ships, flags, missiles and
# grenades go as minimap dots (kind, team, tile only); nothing past it is sent
ASPECT_MIN, ASPECT_MAX, ASPECT_DEFAULT = 0.5, 3.0, 16 / 9  # desktop map canvases run 2.2-2.94
VIEW_MARGIN = 96
DOT_SHIP, DOT_FLAG, DOT_MISSILE, DOT_GRENADE = 0, 1, 2, 3
# events that are news (the message line) as well as a spot: past the screen they keep the news, lose the spot
NEWS_EVENTS = ("kill", "flag", "obelisk")
ASPECT_LATCH = 5.0  # s: a ship's view box shape changes at most this often (CTO fix 1: no aspect flipping to peek)
HP_LEVELS = 4  # others' hulls go out as a 0-4 level (hp * 4 // HP), never exact (CTO fix 3)
# Owner rule 28 (2026-12-13: "insta-die by the bot ... weapons should move slow enough"): every shot flies at half
# its v2 speed (laser, ricochet, missile 400 px/s; grenade 200) over the same range, and nothing kills in one hit.
BOLT = {"dmg": 12, "cd": 0.2, "speed": 400.0, "range": 11 * TILE, "r": 3.0, "mana": 10}
BOLT_LIFE = BOLT["range"] / BOLT["speed"]  # 0.88 s
# Feedback edfd9d5d (owner: "the range of the weapons should reach the edge of the viewable play area at least"): a
# laser, missile or ricochet past its range flies on while it is on its shooter's screen (Game._on_screen), so nobody
# sees their own shot vanish in mid-air, also while flying after it. Shots older than SHOT_MAX s stop at the next wall
# they meet instead of bouncing, so none bounces for ever.
SHOT_MAX = 3.0
# Held laser marks (Game._marks): the most waiting, the ticks one stays good, the ticks a due laser waits for one, and the
# pages of one seat told apart.
MARK_MAX, MARK_AGE, MARK_WAIT, PAGES = 2, 8, 3, 4
Q_AGE = 0.25  # s: a new bolt of yours carries its firing seq this long (the first view or two; the client adopts it then)
MANA_MAX, MANA_REGEN = 100.0, 25.0
FLAG_TOUCH = R + 12  # a skiff touches a banner this close (centre to banner)
CAPTURE_R = 1.5 * TILE  # the carrier touches its own stand, and its own flag is home (owner feedback 3e65ed4f)
PICKUP_DELAY = 2.0  # a dropped banner can be picked up again after this (its own team returns it at once)
FLAG_RETURN = 10.0  # an untouched dropped banner goes home after this (while it is away its team can't score)
STAND_WAIT = 10.0  # s a bot carrier waits at its stand for its own flag before it goes for the thief itself
MATCH_MIN = 10  # owner rule 26: every match lasts 10 minutes; most captures wins, a tie is a draw
# map pieces (step 9; Rules "Banners (CTF) and modes", "Ley currents")
PORTAL_CD = 2.0  # a skiff that came through a portal stone can't use one again for this long
NEUTRAL_RESPAWN = 10.0  # a captured neutral banner is back on its stand after this
OBELISK_R, OBELISK_GUARD, OBELISK_CLAIM = 1 * TILE, 2 * TILE, 1.0  # claim: within 1 tile for 1 s, no enemy within 2
# Switches (open-work 2026-12-14 step 7 brief): holding every switch wins after the hold time T(w), long enough for a
# defender killed as the sweep completes to wait out the pen, fly the farthest trip D at SPEED and win one claim fight:
# T(w) = ceil(w + D x TILE / SPEED + OBELISK_CLAIM + SWITCH_DUEL), D per arena (switch_reach)
SWITCH_DUEL = 1.6  # s: the Normal 4-tile duel, 100 / (60 x 0.81 + 15.1) = 1.57, to clear the guard (a claim needs no foe in 2 tiles)
NEUTRAL_TEAM = 2  # the neutral banner's index in Game.flags (and a carrier's `carry`)
HIT_CELL = 4 * TILE
# T3b (CTO 2026-12-12): bot path fields only for a fixed goal set chosen at map load (<= MAX_FIELDS per rule set),
# built resumably at most FIELD_POPS heap pops a tick (~1 ms on a Mac); a moving target within STRAIGHT tiles in open sight is steered
# at straight, else via the field of the fixed goal nearest it
WAYPOINT_BLOCK = 6
MAX_FIELDS = 64
FIELD_POPS = 200
STRAIGHT = 8 * TILE  # the per-tick bucket grid for bolt hits (T4)
MAX_PROJECTILES = 200  # per room (T4): the oldest bolt is dropped
INPUT_STALE = 0.35  # s without input from a human: thrust and fire stop (the client sends every 50 ms)
# owner 2026-12-13: green vs red (v2 step 7: no fantasy names); step 9 (3-4 teams): Blue and Yellow, in quadrant order
# clockwise from NW on the 4-way arena (art brief dyes: red #e8343a, green #39e46a, blue #3b8cff, yellow #ffd23a)
TEAM_NAMES = ("Red", "Green", "Blue", "Yellow")
TEAM_COUNTS = (2, 3, 4)  # the lobby's `teams` setting (step 9 brief, OW11): anything else plays 2
# seats a team per team count (step 9 brief): 24 ships split evenly at 3-4 teams; 2 teams keep their 12 (their arenas
# are sized for 12)
SEATS_PER_TEAM = {2: 6, 3: 8, 4: 6}

# what killed you (the HUD message line: killer + cause + its counter line) and the end board's per-weapon kill columns
CAUSES = {
    "bolt": {"name": "laser", "counter": "Strafe and reverse: a laser takes time to arrive, and every shot "
                                         "costs energy."},
    "ricochet": {"name": "bouncing laser", "counter": "Keep reversing and stay out of corridors: it banks round "
                                                      "corners but has travel time."},
    "seeker": {"name": "missile", "counter": "Keep your distance and keep reversing: it is slow to reload and has "
                                             "travel time."},
    "grenade": {"name": "grenade", "counter": "A direct hit kills: watch for the slow grenade and sidestep; put a "
                                              "wall between you and the burst."},
}

# ------------------------------------------------------------------------------------------------ specials (v2)
# Rules v2 "Specials" (owner rules 14-16, 2026-12-13); owner rule 21: no mines, no items, no shop. Right mouse fires
# the selected special if it has a charge (owner rules 18-20, "Special charges"): every ship carries all of them, a
# match and every life start with none, each regenerates one charge per `regen` s up to `max` (the timer pauses at
# max), only while alive and out of the pen; death empties every charge and refill bar. `cd` is the refire gap
# between two charges of the same special: only the missile has one (owner feedback 8872185d: "grenade throws should have
# zero cooldown. exactly 0 ... no cooldown for firing bouncy either"). Without a gap one press is one shot (Skiff.taps).
# Ricochet (owner rule 16): looks and flies like the laser, three hits kill (owner 8872185d), bounces off every full wall (# and %), flies
# over low walls and space; each straight leg runs <= 352 px (the count resets at a bounce), it ends at the 11th wall
# hit (10 bounces) or after 3.0 s; never hits its shooter or teammates.
RICOCHET = {"dmg": 34, "cd": 0, "regen": 5.0, "max": 3, "speed": 400.0, "leg": 11 * TILE, "bounces": 10, "life": 3.0, "r": 3.0,
            "per_ship": 6}  # two full loads: a shot is never lost to firing fast
# Missile (`seeker`, owner rule 15): straight (no homing) at the laser's speed and range, a direct hit 50; on a plain
# wall a small blast (radius 32 px to the hull, 15 at the impact point -> 3 at 32 px, blocked by walls); a bounce
# wall reflects it like a laser (no blast); a miss in the open does nothing.
SEEKER = {"dmg": 50, "cd": 0.6, "regen": 9.0, "max": 3, "speed": 400.0, "range": 11 * TILE, "r": 3.0, "blast": 32.0, "blast_max": 15,
          "blast_min": 3, "per_ship": 3}
SEEKER_LIFE = SEEKER["range"] / SEEKER["speed"]  # 0.88 s
# Grenade (owner rule 14; rule 28's "no instant kill" reversed for direct hits by feedback 980c315a): 120 px/s (rule 33)
# straight to the aimed point (anywhere on your screen, rule 34), lobbed over every wall, low wall and space (owner rule
# 30); bursts on touching an enemy or at the aimed point. An enemy within 16 px of the burst (grenade radius 4 + hull
# 12) loses its whole hull (a direct hit kills; the spawn shield still wards). 16 shrapnel pieces fly out at once
# (evenly spaced, the first along the throw), each up to 128 px, hitting the first enemy hull it crosses for 30 -> 6
# (linear in the distance from the burst to the hull), blocked by walls (they pass over low walls, space and one-way
# walls: rule 41); never the thrower or teammates. Each ship takes at most one hit per burst (a direct-hit ship takes
# no shrapnel), so shrapnel alone never does more than 30. No arming distance (owner-accepted feedback, no exceptions).
GRENADE = {"cd": 0, "regen": 11.8,  # feedback batch 1 brief: a direct hit kills; a charge every 11.8 s keeps the
           # others' DPM (spread -1.5 .. +0.9% at L 15) and a still target <= 1.40x the ricochet
           "max": 2, "speed": 120.0, "r": 4.0, "kill": 4.0 + R, "pieces": 16, "reach": 128.0,
           "piece_max": 30, "piece_min": 6, "per_ship": 2}
SPECIALS = {
    "ricochet": {"cd": RICOCHET["cd"], "regen": RICOCHET["regen"], "max": RICOCHET["max"], "strength": "Flies like the laser and bounces off walls up to 10 times, "
                                                     "also round corners: three hits kill."},
    "seeker": {"cd": SEEKER["cd"], "regen": SEEKER["regen"], "max": SEEKER["max"], "strength": "Flies straight as fast as the laser and hits for half a hull; a near "
                                                "miss on a wall still hurts."},
    "grenade": {"cd": GRENADE["cd"], "regen": GRENADE["regen"], "max": GRENADE["max"], "strength": "Slow, lobbed over every wall to the cursor (anywhere on your screen): a direct "
                                                  "hit kills; shrapnel up to 30 in a ring, blocked by walls."},
}
for _k, _v in SPECIALS.items():
    _v["name"] = CAUSES[_k]["name"]
    _v["weak"] = CAUSES[_k]["counter"]
SPECIAL_IDS = list(SPECIALS)
DEFAULT_SPECIAL = "ricochet"
WEAPONS = ["bolt"] + SPECIAL_IDS

# ------------------------------------------------------------------------------------------------ power-ups (mode)
# Owner feedback 140fa5ba (docs/arcade/skimmer-skirmish.md "power-ups mode", tech PW1-PW25): the lobby option "Power-ups".
# Off, nothing below runs (every method of it starts with `_pw_`) and views, static and random draws are the normal game's.
# All of its time is whole ticks. A weapon from a power-up is one shot, gone after 30 s if unused, and taking a flag loses
# every power-up you have (owner feedback 4832b484). Timed weapons are not SPECIALS (those go out in `static`, size `ch` / `rf` and the
# balance math): they have this table and Powers.timed.
def _s(sec):
    return round(sec * TICK)


POWER = {
    "speed": {"name": "speed boost", "time": _s(30), "factor": SKIMMER_PHYS["boost"]},
    "armor": {"name": "armor boost", "time": _s(30), "hull": HP // 2},  # takes the first 50 damage; not a direct grenade
    "health": {"name": "health boost", "time": _s(30), "hull": HP // 2, "every": 3},  # 1 point every 3 ticks: 10 a second
    # flies like the missile; disables enemies whose hull is within `radius` px of where it hits, for `off` ticks
    "emp": {"name": "EMP", "time": _s(30), "max": 1, "radius": 64.0, "off": _s(5), "speed": SEEKER["speed"],
            "per_ship": 2},
    # both thrown like the grenade. Gas: `dmg` every `every` ticks (25 hits = 100 in 5 s, at most 9 = 36 flying through)
    "gas": {"name": "gas grenade", "time": _s(30), "max": 1, "radius": 80.0, "life": _s(5), "dmg": 4, "every": 6,
            "per_ship": 2},
    # shows for `arm` ticks, then pulls for `life` (SKIMMER_PHYS pull_*)
    "gravity": {"name": "gravity grenade", "time": _s(30), "max": 1, "radius": SKIMMER_PHYS["pull_radius"], "arm": 8,
                "life": _s(3), "per_ship": 2},
}
POWER_IDS = list(POWER)
TIMED = ("emp", "gas", "gravity")
POWER_FIRST, POWER_AGAIN, POWER_AGAIN_ONE = _s(10), _s(20), _s(10)  # the first one; after a pick-up; ... with one spot
POWER_FEW = 4  # ships at Start, or fewer: one waits at a time, the spots taking turns
POWER_TOUCH, POWER_TOUCH_POST = R + 12, 36.0  # px to a spot; to one inside a wall post (a hull stops 15-16 px from it)
POWER_ZONES = 8  # clouds a room, and wells
POWER_HUSH = _s(0.5)  # after the selected timed weapon was used or ran out: presses on their way are forgotten
POWER_CAUSES = {"gas": {"name": "gas", "counter": "Leave the cloud: it lasts 5\u00a0s and stops at walls."}}
PULL_R, PULL_C = SKIMMER_PHYS["pull_radius"], SKIMMER_PHYS["pull_centre"]
PULL_K = (PULL_C - SKIMMER_PHYS["pull_rim"]) / PULL_R


# Bots in this mode (step 5)
POWER_MAYBE = 45  # points of the job "power" at a spot it has not seen lately
POWER_LOB = (2 * TILE, 5 * TILE)  # px: the distance a bot throws a canister, as its grenade
POWER_READY = 0.6  # s a bot stays on a timed weapon it changed to, for another chance, before it takes its own specials again
POWER_BALL = _s(1.5)  # a grenade into a well lands no sooner than this into its pull: most are in the middle by then
POWER_AVOID = 48.0  # px ahead a bot looks for the edge of a cloud or a well


class Powers:
    """What a ship has from power-ups (Skiff.pw; None with the option off). Times are ticks still to come."""

    def __init__(self):
        self.gas_at = 0  # the first tick gas may hurt it again (one hit per POWER gas `every`, whatever it is in)
        self.held = -1  # the last tick a well pulled it
        self.lock = 0  # presses before this tick are forgotten (POWER_HUSH)
        self.mute = False  # the button was held when its weapon ran out: it repeats nothing until let go
        self.back = DEFAULT_SPECIAL  # the special to return to
        self.clear()

    def clear(self):
        self.boost = 0
        self.armor = self.armor_t = 0  # hull points it still takes, ticks
        self.heal = self.heal_t = self.heal_in = 0  # points still to give, ticks, ticks to the next point
        self.off = 0  # weapons disabled
        self.timed = {}  # weapon -> ticks left; one shot each


# ------------------------------------------------------------------------------------------------ bots
# Bot skill (step 1): aim error = Gaussian s.d. of the angle per shot, lead = fraction of the true lead applied from
# the target's last-seen velocity, reaction = from first sight to the first shot
# (never under 0.3 s, a good player online: owner 2026-12-29).
# Owner 2026-12-26 ("good examples of what would be considered skill. lets scale that with bot difficulty"; "depending on
# their difficulty rating, they will do more or less to avoid getting hit"):
#   swap    s to change the selected special before it can fire (a player's wheel or Q)
#   waste   s it keeps firing its laser after losing the clear line to its target (energy thrown at a wall)
#   settle  s its laser pauses after a special (0: both at once)
#   allies  holds fire while an allied ship is in the way (allies block shots)
#   dodge   the share of incoming shots it sidesteps, each `reflex` s after it came on its screen
#   weave   the share of a duel it spends strafing across its target's line of fire: close up a shot lands before anyone
#           can react to it, so not flying straight is what makes it miss
#   think   s between two looks at whether another job has become more useful (`_bot_job`)
#   again   s between two presses of a bouncing laser or grenade (they have no cooldown; a person's finger is the limit)
#   wave    2 teams of six: ships that attack together (`_wave_goal`); escorts: how many fly with a flag carrier
#   slip    s.d. of the error in how useful it judges each job (points): easy bots sometimes pick the wrong one
BOT_SKILL = {  # Rules v2 "Bot skill"
    "easy": {"err": 7.0, "lead": 0.7, "react": 0.6, "swap": 1.2, "waste": 1.0, "settle": 0.8, "allies": False,
             "dodge": 0.35, "reflex": 0.4, "weave": 0.0, "think": 1.5, "slip": 10.0, "again": 1.5,
             "wave": 3, "escorts": 1},
    "normal": {"err": 3.5, "lead": 0.9, "react": 0.35, "swap": 0.6, "waste": 0.3, "settle": 0.4, "allies": True,
               "dodge": 0.65, "reflex": 0.22, "weave": 0.5, "think": 0.6, "slip": 4.0, "again": 0.8,
               "wave": 4, "escorts": 2},
    "hard": {"err": 2.0, "lead": 1.0, "react": 0.3, "swap": 0.2, "waste": 0.0, "settle": 0.0, "allies": True,
             "dodge": 0.95, "reflex": 0.15, "weave": 0.85, "think": 0.25, "slip": 0.0, "again": 0.3,
             "wave": 4, "escorts": 3},
}
DODGE_THINK = 3  # ticks between a bot's looks at the shots around it (0.1 s), staggered by bot index
WEAVE_R, WEAVE_FREE = 8 * TILE, 3 * TILE  # it weaves with a target this near, never this near its goal (a flag, a switch)
DODGE_AHEAD = 1.2  # s: it only minds shots that would reach it within this
DODGE_CLEAR, DODGE_CLEAR_GRENADE = R + BOLT["r"] + 3, 48.0  # px it wants between its centre and the line of a shot / a grenade
SKILLS = list(BOT_SKILL)

# Bot jobs (owner 2026-12-26: "roles shouldn't be fixed per bot either. everything should be fluid and flexible"). No bot
# has a role. Every `think` s each one scores every job there is right now, in points, and takes the best: what the job
# is worth, less the way there (points per tile), less what the team-mates already on it leave to do.
#   job: (worth, points per tile, how many it takes); None: team_shape says how many
JOBS = {
    "chase": (90, 0.8, 2),  # our flag is carried off or lies loose (that it is, is on every HUD; where, `_flag_seen`)
    "take": (95, 1.0, 1),  # an enemy flag within reach: whoever is nearest, whatever it was doing
    "intruder": (85, 1.0, 2),  # an enemy it sees in our base
    "escort": (62, 0.5, 3),  # our flag carrier
    "claim": (75, 1.0, 2),  # Switches: one that isn't ours
    "grab": (55, 0.3, None),  # go for an enemy flag
    "guard": (50, 0.3, None),  # stay at our stand (Switches: at one of ours, one bot each)
    "fight": (45, 1.0, 2),  # an enemy it sees anywhere else
    "hunt": (30, 0.0, 99),  # look for one
    "power": (70, 1.0, 1),  # power-ups mode: one it sees or remembers (`_pw_bot_worth`: POWER_MAYBE when it can't know)
}
JOB_MATE, JOB_FULL = 3, 60  # points off for each mate already on the job, and for a job that has all it takes
JOB_STICK = 8  # points a bot's own job is worth extra: another one must be clearly better
JOB_EMPTY = 15  # points extra for the guard of a base nobody is in
JOB_LATE = 120.0  # s: from here on the score counts: behind, one more attacks; ahead, one more stays home
TAKE_R = 6 * TILE  # a flag this near is within reach even with enemies about


def team_shape(n: int) -> tuple:
    """(attackers, guards) a team of n finds useful before other jobs are worth more: half attack (rounded up), of the
    rest half guard (rounded up), and whoever is left attacks too: 6 -> 4 and 2, 4 -> 3 and 1, 2 -> 1 and 1, 1 -> 1 and
    0. Any bot may be any of them at any moment."""
    guard = (n - (n + 1) // 2 + 1) // 2
    return n - guard, guard


BOT_THINK = 8  # ticks between a bot's decisions (0.27 s), staggered by bot index (T3)
BOT_STUCK = 0.5  # FB4: s with no BOT_PROGRESS px of progress while driving = stuck (the watchdog)
BOT_PROGRESS = 4.0  # px
BOT_UNSTICK = 1.0  # s on the anchor field after the watchdog fires
BOT_MEMORY = 6.0
# Step 9 fix round 1 (game-designer Q8, 3-4 teams): runners rally out of laser range, then attack as a pack
RALLY_R = 12  # tiles from the target stand: the rally spot is the last route tile farther than this
RALLY_AT = 1.5  # tiles: a runner this close to the spot is there
RALLY_WAIT = 10.0  # s after the first runner arrived, the pack goes in with whoever is there
# 2 teams (game-designer 2027-01-02, "Bots attack together"): attackers gather on their own side and cross together
GATHER_R = 12  # tiles from their own stand: the first tile of the way past this (or its twin in the other lane)
GATHER_AT = 3  # tiles: a ship this close to the spot is there
GATHER_MORE, GATHER_MAX = 6.0, 16.0  # s: the wait for a full wave is the Respawn wait + this, at most that
WAVE_BACK = 16  # tiles from the enemy stand: the last one left of a wave turns back while farther out than this
WAVE_FIGHT = 11  # tiles from the flag: one of the wave grabs, the others fight whoever is within this
HUNT_HOME = 18  # tiles from their own stand: as far as hunters go
STAND_WAIT_2 = 20.0  # s: STAND_WAIT with 2 teams: a chaser crosses in 12 and needs some 5 to win the fight
NEST_GRENADE = (2, 7)  # tiles: a bot grenades a seen enemy it has no laser line to (a ship behind a slit)
# one name per seat (24 at 3-4 teams): plain first names, no real people
BOT_NAMES = ["Ann", "Bram", "Cora", "Dain", "Edda", "Finn", "Greta", "Hugo", "Ilse", "Joss", "Kira", "Lars",
             "Mira", "Nils", "Oona", "Pim", "Quill", "Rhea", "Sten", "Tova", "Ulla", "Vik", "Wren", "Yara"]
TAP_MAX = 3  # presses of the special that can wait for their tick (one shot a tick)
REF_V_PERP = SPEED  # Rules v2 hit model: the reference target strafes across the line of fire at full speed ...
REF_REVERSE = 1.0  # ... and reverses every 1.0 s (a triangle wave; no momentum, so the reversal is instant)
REF_PHASES = 200  # quadrature points over the reversal phase (closed form, evaluated numerically: no simulation)
HIT_R = R + BOLT["r"]  # 15 px

SCHEMA_DEFAULTS = {"arena": ARENA_NAMES[0], "bot_skill": "normal", "neutral": False,
                   "respawn_wait": int(RESPAWN), "teams": 2}
MODES = ("ctf", "switches", "deathmatch")  # the lobby choices; anything else falls back to "ctf" (G5)
DM = "deathmatch"  # owner What's next 2026-12-13: every ship for itself, first to the kill limit (kill_limit)


def finite(v):
    """A client-sent angle as a float, or None for anything that isn't a finite number (text, true, NaN, null)."""
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not abs(v) < 1e9:
        return None
    return float(v)


def strafe_move(t: float, r: float, v: float = REF_V_PERP, x: float = REF_REVERSE) -> float:
    """The reference target's lateral move over a flight time t when its next reversal is r away (Rules v2): v t if
    r >= t, else v (2r - t) for one reversal; further reversals every x seconds (a triangle wave)."""
    pos, sign, left, nxt = 0.0, 1.0, t, r
    while left > 0:
        step = min(left, nxt)
        pos += sign * v * step
        left -= step
        sign, nxt = -sign, x
    return pos


def _p_lateral(b: float, sigma: float, radius: float) -> float:
    if sigma <= 0:
        return 1.0 if abs(b) < radius else 0.0
    k = sigma * math.sqrt(2)
    return 0.5 * (math.erf((radius - b) / k) + math.erf((radius + b) / k))


def hit_chance(skill: str, d: float, v_perp: float = REF_V_PERP, shot_speed: float = BOLT["speed"],
               radius: float = HIT_R, path: float | None = None) -> float:
    """Closed-form laser hit chance on the Rules v2 strafing reference target: flight time t = d / shot_speed, the
    shooter leads `lead x v t`, miss b = strafe_move(t, r) - lead v t over a uniform reversal phase r, aim noise
    sigma = path tan(aim error) (`path` = a bank shot's whole length, else d),
    P = mean over r of 1/2 [erf((R-b)/(s sqrt2)) + erf((R+b)/(s sqrt2))]. Hitscan: shot_speed 0 (t = 0)."""
    s = BOT_SKILL[skill]
    sigma = (path if path is not None else d) * math.tan(math.radians(s["err"]))
    t = d / shot_speed if shot_speed else 0.0
    lead = s["lead"] * v_perp * t
    n = REF_PHASES
    return sum(_p_lateral(strafe_move(t, (k + 0.5) * REF_REVERSE / n, v_perp) - lead, sigma, radius)
               for k in range(n)) / n


def shrapnel(r: float) -> float:
    """Expected shrapnel damage to a hull whose centre is r px from a burst (Rules v2 grenade, closed form): the hull
    spans 2 asin(12 / r) of the ring, so 16 x 2 asin(12/r) / 2pi pieces would cross it; it takes one hit at most (rule
    28), so P(hit) = min(1, that), for 30 - 24 x (r - 12) / 128. 0 past the reach."""
    g = GRENADE
    if r - R > g["reach"]:
        return 0.0
    pieces = min(1.0, g["pieces"] * 2 * math.asin(min(1.0, R / max(r, R))) / (2 * math.pi))
    return pieces * (g["piece_max"] - (g["piece_max"] - g["piece_min"]) * max(0.0, r - R) / g["reach"])


def grenade_damage(skill: str, d: float, n: int = 40, phases: int = 100, v_perp: float = REF_V_PERP) -> float:
    """Expected grenade damage at d px (closed form, evaluated by quadrature; no simulation): thrown at the led point
    (t = d / 120) of the strafing reference target (lateral speed v_perp; 0 = a still target), the burst lands at a 2D
    Gaussian around it (sigma = d tan(aim error)), offset by the target's miss b over its reversal phase; a hull within
    16 px takes a whole hull (HP: a direct hit kills, feedback 980c315a), else shrapnel(r)."""
    s = BOT_SKILL[skill]
    sigma = d * math.tan(math.radians(s["err"]))
    t = d / GRENADE["speed"]
    span = 8 * sigma
    cell = (span / n) ** 2
    # the burst grid around the led point is the same for every phase: precompute damage x weight-free terms once
    xs = [-4 * sigma + (i + 0.5) * span / n for i in range(n)]
    ys = [-4 * sigma + (j + 0.5) * span / n for j in range(n)]
    gy = [math.exp(-y * y / (2 * sigma * sigma)) for y in ys]
    norm = cell / (2 * math.pi * sigma * sigma)
    tot = 0.0
    for k in range(phases):
        b = strafe_move(t, (k + 0.5) * REF_REVERSE / phases, v_perp) - s["lead"] * v_perp * t
        acc = 0.0
        for x0 in xs:
            x = b + x0
            gx = math.exp(-x0 * x0 / (2 * sigma * sigma))
            for y, wy in zip(ys, gy):
                r = math.hypot(x, y)
                acc += gx * wy * (HP if r <= GRENADE["kill"] else shrapnel(r))
        tot += acc * norm
    return tot / phases


BEST_RANGE = 2 * TILE  # Rules v2: every special's best use is at 2 tiles (P 0.955 for the laser-speed shots)


def damage_per_use(skill: str = "normal") -> dict:
    """Each special's expected damage per shot at its best use (Rules v2, Normal aim, strafing reference target):
    ricochet and missile share the laser's flight (400 px/s, R 15), the grenade is grenade_damage."""
    p = hit_chance(skill, BEST_RANGE)
    return {"ricochet": RICOCHET["dmg"] * p, "seeker": SEEKER["dmg"] * p,
            "grenade": grenade_damage(skill, BEST_RANGE)}


LIFE_L = 15.0  # Rules v2 (rule 20 re-check): the mean life out of the pen, exponential


def charges_per_second(regen: float, life: float = LIFE_L) -> float:
    """Charges earned per alive second when a life of mean `life` s (exponential) starts from empty and regen takes
    `regen` s a charge (owner rule 20: charges die with the ship): 1 / (L (e^(r/L) - 1))."""
    return 1.0 / (life * (math.exp(regen / life) - 1.0))


def special_dpm(skill: str = "normal", life: float = LIFE_L) -> dict:
    """The balance axis (Rules v2 "Special charges"): damage per alive minute from each special's charges = charges
    per alive minute x expected damage per charge at its best use."""
    d = damage_per_use(skill)
    return {k: 60 * charges_per_second(SPECIALS[k]["regen"], life) * d[k] for k in SPECIAL_IDS}


def special_dps(skill: str = "normal", life: float = LIFE_L) -> dict:
    """Each special's DPS per alive second from its charges (what the captures formula adds per defender)."""
    return {k: v / 60 for k, v in special_dpm(skill, life).items()}


def settings_ok(settings: dict) -> dict:
    """S3: every setting checked against the catalog schema; a bad value falls back to its default."""
    s = dict(SCHEMA_DEFAULTS)
    src = settings or {}
    a = src.get("arena")
    if a in ARENA_NAMES or a == "random":  # the launcher's arenas only (the dev arenas are for tests)
        s["arena"] = a
    if src.get("bot_skill") in BOT_SKILL:
        s["bot_skill"] = src["bot_skill"]
    if isinstance(src.get("neutral"), bool):
        s["neutral"] = src["neutral"]
    if src.get("powerups") is True:  # PW14: a real true only; the key is there only when on, as `mode`
        s["powerups"] = True
    try:  # V5 / S3: a whole number 0-30 (as time_limit: the lobby form may send "7" or 7.0), anything else 5
        rw = src.get("respawn_wait")
        if not isinstance(rw, bool) and float(rw) == int(float(rw)) and 0 <= int(float(rw)) <= RESPAWN_MAX:
            s["respawn_wait"] = int(float(rw))
    except (TypeError, ValueError, OverflowError):
        pass
    m = src.get("mode")
    m = MODE_CHOICES.get(m, m) if isinstance(m, str) else None  # the lobby's words, or the mode ids
    if m in MODES and m != "ctf":
        s["mode"] = m
    s["teams"] = team_count(src.get("teams"), s.get("mode", "ctf"))
    return s


def team_count(v, mode="ctf") -> int:
    """Step 9 / OW11: the `teams` setting, a whole number in TEAM_COUNTS (as respawn_wait: 3, 3.0 and "3" are 3),
    anything else 2; Switches always 2 (its arenas and hold time are 2-team)."""
    if mode == "switches" or isinstance(v, bool):
        return 2
    try:
        f = float(v)
        n = int(f)
    except (TypeError, ValueError, OverflowError):
        return 2
    return n if f == n and n in TEAM_COUNTS else 2


MODE_CHOICES = {"capture the flag": "ctf", "switches": "switches", "deathmatch": DM}  # the lobby choice -> the mode id


_SWITCH_D: dict = {}  # arena name -> D (tiles): computed once per process, never per tick (OW7)


def switch_reach(ar) -> float:
    """D for the Switches hold time (tiles): the farthest trip from any spawn spot of either team to any switch, each
    trip the longer of the geometric route and the normal field cost (a portal may be shorter, the ship may not take
    it). Two Dijkstras per switch, once per arena name per process (cached)."""
    d = _SWITCH_D.get(ar.name)
    if d is None:
        d = 0.0
        for o in ar.obelisks:
            g = ar.open_near(*ar.tile(*o))
            geo, f = ar.geo_from(g), ar.field(g, False)
            for t in (0, 1):
                for p in ar.spawns[t]:
                    i = ar.tile(*p)
                    j = i[1] * ar.cols + i[0]
                    d = max(d, min(geo[j], 1e9), min(f[j], 1e9))
        _SWITCH_D[ar.name] = d
    return d


def switch_hold_time(arena, w) -> int:
    """T(w), whole seconds: w + D x TILE / SPEED + OBELISK_CLAIM + SWITCH_DUEL, rounded up (Switches brief)."""
    ar = arena if isinstance(arena, Arena) else Arena(arena)
    return math.ceil(w + switch_reach(ar) * TILE / SPEED + OBELISK_CLAIM + SWITCH_DUEL - 1e-9)


def switch_name(x, y, w, h) -> str:
    """A switch's name in the news ("north", "south-west"): its half of the map, and its side when off the middle."""
    ns = "north" if y < h / 2 else "south"
    if abs(x - w / 2) <= TILE:
        return ns
    return f"{ns}-{'west' if x < w / 2 else 'east'}"


def kill_limit(respawn_wait: float) -> int:
    """Deathmatch's kill limit (by formula, for the 10-minute match): the kills an average ship makes in MATCH_MIN
    when it kills as often as it dies, one per life cycle (LIFE_L out of the pen + the respawn wait). The best player
    is above average, so they reach it before the clock (the backstop)."""
    return max(5, round(MATCH_MIN * 60 / (LIFE_L + respawn_wait)))


# ------------------------------------------------------------------------------------------------ the arena
SUBSTEP = 8.0  # px: the most a ship moves between wall checks (16 px a tick at the cap = 2 steps)
WALL_W = 6.0  # owner rule 37 ("walls ... should basically only be a few pixels wide"): a wall bar's thickness, px


def wall_bars(grid, cx, cy):
    """A wall tile's bars (x, y, w, h): a WALL_W post at the tile's centre, stretched to each edge whose orthogonal
    neighbour is a wall too, so wall tiles join into thin lines. At most 2 rects (one across,
    one down); a lone tile is a post."""
    rows, cols = len(grid), len(grid[0])

    def solid(x, y):  # past the platform's edge is no neighbour: nothing reaches a bar from there (a one-way wall
        return 0 <= x < cols and 0 <= y < rows and (grid[y][x] in SOLID or grid[y][x] in GATES)  # joins the line)
    h = WALL_W / 2
    mx, my = (cx + 0.5) * TILE, (cy + 0.5) * TILE
    x0 = cx * TILE if solid(cx - 1, cy) else mx - h
    x1 = (cx + 1) * TILE if solid(cx + 1, cy) else mx + h
    y0 = cy * TILE if solid(cx, cy - 1) else my - h
    y1 = (cy + 1) * TILE if solid(cx, cy + 1) else my + h
    across, down = x1 - x0 > WALL_W, y1 - y0 > WALL_W
    out = []
    if across or not down:  # (the centre post alone sits inside the down bar: no second rect, no false corner)
        out.append((x0, my - h, x1 - x0, WALL_W))
    if down:
        out.append((mx - h, y0, WALL_W, y1 - y0))
    return out


def gate_bar(cx, cy, d):
    """A one-way wall's bar: WALL_W thin, across the whole tile, at right angles to its way d."""
    h = WALL_W / 2
    if d[0]:
        return ((cx + 0.5) * TILE - h, cy * TILE, WALL_W, TILE)
    return (cx * TILE, (cy + 0.5) * TILE - h, TILE, WALL_W)


def seg_rect_entry(x1, y1, dx, dy, rect):
    """Where segment (x1, y1) + t (dx, dy), t in 0..1, enters rect (x, y, w, h): (t, nx, ny) with the entered face's
    outward normal (both components at an exact corner), or None. Starting inside: (0, the face it is nearest to
    leaving against)."""
    rx, ry, rw, rh = rect
    t0, t1 = -math.inf, math.inf
    ax = ay = -math.inf
    for p, d, lo, hi, axis in ((x1, dx, rx, rx + rw, 0), (y1, dy, ry, ry + rh, 1)):
        if abs(d) < 1e-12:
            if p < lo or p > hi:
                return None
            continue
        a, b = (lo - p) / d, (hi - p) / d
        if a > b:
            a, b = b, a
        if axis == 0:
            ax = a
        else:
            ay = a
        t0, t1 = max(t0, a), min(t1, b)
        if t0 > t1:
            return None
    if t1 < 0 or t0 > 1:
        return None
    sx = 1 if dx > 0 else -1 if dx < 0 else 0
    sy = 1 if dy > 0 else -1 if dy < 0 else 0
    if t0 < 0:  # inside at the start
        return 0.0, (-sx if abs(dx) >= abs(dy) else 0), (-sy if abs(dy) > abs(dx) else 0)
    if abs(ax - ay) < 1e-9:
        return t0, -sx, -sy
    return (t0, -sx, 0) if ax > ay else (t0, 0, -sy)


class Arena:
    """The tiles (static per match): walls, low walls, stands, spawns; the DDA raycast (T2, T5) and the bot fields
    (T3). Two masks (V3): `solid` blocks shots and sight (walls; bounce walls too, which reflect), `block` blocks ships
    (walls, low walls, the platform edge). Raycasts read `solid`; movement, fields and spawns read `block`."""

    def __init__(self, name):
        grid = ARENAS[name]["grid"]
        self.name = name
        self.grid = grid
        self.rows, self.cols = len(grid), len(grid[0])
        self.w, self.h = self.cols * TILE, self.rows * TILE
        self.solid = bytearray(self.rows * self.cols)
        self.low = bytearray(self.rows * self.cols)  # low walls (the old chasms): ships no, shots yes
        self.space = bytearray(self.rows * self.cols)  # space beyond and inside the platform (v2 step 4): as low walls
        self.ward = bytearray(self.rows * self.cols)  # warded ramparts (also solid)
        self.cur: list = [None] * (self.rows * self.cols)  # ley current direction per tile, or None
        self.pen_of = bytearray(self.rows * self.cols)  # holding pen tiles: 0 none, else 1 + the team (V5)
        self.pens: list = [[] for _ in TEAM_PENS]  # the pen tile centres per team (4 lists: [ ] { })
        self.portal: dict = {}  # tile index -> the partner stone's tile index
        self.gate: dict = {}  # one-way walls: tile index -> (its way (dx, dy), its bar)
        stands, spawns = {}, {t: [] for t in range(len(TEAM_SPAWNS))}
        stones: dict = {}
        neutral, self.obelisks = [], []
        for cy, row in enumerate(grid):
            for cx, ch in enumerate(row):
                i = cy * self.cols + cx
                if ch in SOLID:
                    self.solid[i] = 1
                    if ch == WARD:
                        self.ward[i] = 1
                elif ch == LOW_WALL:
                    self.low[i] = 1
                elif ch == SPACE:  # the low-wall masks: ships no, shots and sight yes; nothing falls
                    self.low[i] = 1
                    self.space[i] = 1
                elif ch in TEAM_PENS:  # [ ] { }: teams 0-3 (step 9: the 4-way arena)
                    self.pen_of[i] = 1 + TEAM_PENS.index(ch)
                    self.pens[TEAM_PENS.index(ch)].append(((cx + 0.5) * TILE, (cy + 0.5) * TILE))
                elif ch in CURRENTS:
                    self.cur[i] = CURRENTS[ch]
                elif ch in GATES:
                    self.gate[i] = (GATES[ch], gate_bar(cx, cy, GATES[ch]))
                elif ch in PORTALS:
                    stones.setdefault(ch, []).append(i)
                elif ch == NEUTRAL:
                    neutral.append(((cx + 0.5) * TILE, (cy + 0.5) * TILE))
                elif ch == OBELISK:
                    half = self.cols // 2
                    if cx == half and row[cx - 1] == OBELISK:
                        pass  # the mirror half of the one below: a single obelisk on the mirror line
                    elif cx == half - 1 and row[cx + 1] == OBELISK:
                        self.obelisks.append((half * TILE, (cy + 0.5) * TILE))
                    else:
                        self.obelisks.append(((cx + 0.5) * TILE, (cy + 0.5) * TILE))
                c = ((cx + 0.5) * TILE, (cy + 0.5) * TILE)
                if ch in TEAM_STANDS:  # stands 1-4, spawns s t u y (step 9: teams 2-3 on the 4-way arena)
                    stands[TEAM_STANDS.index(ch)] = c
                elif ch in TEAM_SPAWNS:
                    spawns[TEAM_SPAWNS.index(ch)].append(c)
        self.stand = [stands[t] for t in range(len(stands))]  # the live teams' stands (3 on the 3-team arena)
        self.spawns = [spawns[t] for t in range(len(self.stand))]
        # owner rule 37: every wall tile is a thin bar along its centre, joined to its wall neighbours
        self.bars = {i: wall_bars(grid, i % self.cols, i // self.cols) for i in range(self.rows * self.cols)
                     if self.solid[i]}
        for ch, pair in stones.items():
            if len(pair) != 2:
                raise ValueError(f"portal stone {ch!r} needs exactly 2 tiles in {name}, has {len(pair)}")
            self.portal[pair[0]], self.portal[pair[1]] = pair[1], pair[0]
        # the neutral stand: the middle of its tiles (one on each side of the mirror line)
        self.neutral = (sum(p[0] for p in neutral) / len(neutral), sum(p[1] for p in neutral) / len(neutral)) \
            if neutral else None
        # the ship mask (V3): walls, low walls and the holding pens (nobody alive drives into a pen, V5), and the
        # one-way walls (owner rule 40: they let shots through one way; no ship ever crosses one)
        self.block = bytearray(1 if a or b or c else 0 for a, b, c in zip(self.solid, self.low, self.pen_of))
        for i in self.gate:
            self.block[i] = 1
        self._fields: dict = {}
        self._pending: list = []  # T3b: fields queued for the resumable build, (goal, carrier)
        self._build = None  # (key, generator) of the field being built
        self.reach = self._reachable()
        self.goals = self._fixed_goals()
        self._goal_set = set(self.goals)

    def _reachable(self) -> bytearray:
        """Tiles a ship can reach from the first stand (4-way flood over the ship mask): the 3-team arena's sealed
        Yellow base is floor nobody reaches, so no waypoint, spawn or random goal goes there (field >= 1e9)."""
        out = bytearray(self.rows * self.cols)
        if not self.stand:
            return bytearray(b"\x01" * (self.rows * self.cols))
        sx, sy = self.tile(*self.stand[0])
        stack = [(sx, sy)]
        out[sy * self.cols + sx] = 1
        while stack:
            x, y = stack.pop()
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < self.cols and 0 <= ny < self.rows and not out[ny * self.cols + nx] \
                        and not self.block[ny * self.cols + nx]:
                    out[ny * self.cols + nx] = 1
                    stack.append((nx, ny))
            j = self.portal.get(y * self.cols + x)  # a teleporter's partner pad is reachable too
            if j is not None and not out[j]:
                out[j] = 1
                stack.append((j % self.cols, j // self.cols))
        return out

    def reachable(self, cx, cy) -> bool:
        return 0 <= cx < self.cols and 0 <= cy < self.rows and self.reach[cy * self.cols + cx] == 1

    def _fixed_goals(self) -> list:
        """T3b: the only tiles bots get a path field for, chosen at map load: the banner stands, the neutral stand,
        the obelisks, and one waypoint per WAYPOINT_BLOCK x WAYPOINT_BLOCK block (its open tile nearest the block's
        middle). A moving target follows the field of the goal nearest it."""
        goals = []

        def add(t):
            if t is not None and t not in goals:
                goals.append(t)
        for p in [*self.stand, *([self.neutral] if self.neutral else []), *self.obelisks]:
            add(self.open_near(*self.tile(*p)))
        b = WAYPOINT_BLOCK
        for by in range(0, self.rows, b):
            for bx in range(0, self.cols, b):
                mx, my = bx + (b - 1) / 2, by + (b - 1) / 2
                cands = [(x, y) for y in range(by, min(by + b, self.rows)) for x in range(bx, min(bx + b, self.cols))
                         if self.passable(x, y) and self.reach[y * self.cols + x] and (y * self.cols + x) not in self.portal]
                if cands:
                    add(min(cands, key=lambda t: (t[0] - mx) ** 2 + (t[1] - my) ** 2))
        assert len(goals) <= MAX_FIELDS, (self.name, len(goals))
        return goals

    def open_near(self, gx, gy):
        """The open tile nearest (gx, gy) within 3 tiles (itself when open), or None."""
        if self.passable(gx, gy):
            return gx, gy
        best, bd = None, 1e9
        for ny in range(gy - 3, gy + 4):
            for nx in range(gx - 3, gx + 4):
                if self.passable(nx, ny) and (nx - gx) ** 2 + (ny - gy) ** 2 < bd:
                    best, bd = (nx, ny), (nx - gx) ** 2 + (ny - gy) ** 2
        return best

    def nearest_goal(self, x, y):
        """The fixed goal for a moving target at (x, y): of the three nearest goals, the first in open sight of it
        (no wall or low wall between), else the nearest."""
        near = sorted(self.goals, key=lambda t: ((t[0] + 0.5) * TILE - x) ** 2 + ((t[1] + 0.5) * TILE - y) ** 2)[:3]
        for t in near:
            if self.clear_line(x, y, (t[0] + 0.5) * TILE, (t[1] + 0.5) * TILE):
                return t
        return near[0]

    def clear_line(self, x1, y1, x2, y2) -> bool:
        """No wall, no low wall and no one-way wall on the straight line (sampled every half tile): a ship can drive
        straight (owner rule 40: no ship crosses a one-way wall either way)."""
        if self.ray(x1, y1, x2, y2) is not None:
            return False
        n = int(math.hypot(x2 - x1, y2 - y1) / (TILE / 2)) + 1
        for k in range(n + 1):
            if self.low_at(x1 + (x2 - x1) * k / n, y1 + (y2 - y1) * k / n):
                return False
        return True

    def hull_line(self, x1, y1, x2, y2) -> bool:
        """FB4: clear_line for a whole hull: the centre line and both edge lines (R + 1 px either side) clear. The
        centre line alone lets a hull catch a wall's end (or squeeze for a gap under its width) and push on it."""
        if not self.clear_line(x1, y1, x2, y2):
            return False
        dx, dy = x2 - x1, y2 - y1
        d = math.hypot(dx, dy)
        if d < 1e-9:
            return True
        ox, oy = -dy / d * (R + 1), dx / d * (R + 1)
        return self.clear_line(x1 + ox, y1 + oy, x2 + ox, y2 + oy) and \
            self.clear_line(x1 - ox, y1 - oy, x2 - ox, y2 - oy)

    def ready(self, goal, carrier=False):
        """T3b: the field for a fixed goal if it is built; else queue it for the resumable build and return None."""
        key = (goal, carrier)
        f = self._fields.get(key)
        if f is None and goal in self._goal_set and key not in self._pending and \
                (self._build is None or self._build[0] != key):
            self._pending.append(key)
        return f

    def pump(self, pops=FIELD_POPS):
        """T3b: advance the queued field builds by at most `pops` heap pops (called once a tick)."""
        while pops > 0 and (self._build or self._pending):
            if self._build is None:
                key = self._pending.pop(0)
                if key in self._fields:
                    continue
                f = [1e9] * (self.rows * self.cols)
                self._build = (key, f, self._dijkstra(key[0], key[1], f))
            key, f, gen = self._build
            for _ in gen:
                pops -= 1
                if pops <= 0:
                    break
            else:
                self._fields[key] = f
                self._build = None

    def tile(self, x, y):
        return int(x // TILE), int(y // TILE)

    def wall(self, cx, cy) -> bool:
        """The shot mask (V3): walls and bounce walls, and beyond the platform."""
        return not (0 <= cx < self.cols and 0 <= cy < self.rows) or self.solid[cy * self.cols + cx] == 1

    def blocks_ship(self, cx, cy) -> bool:
        """The ship mask (V3): walls, low walls, space, holding pens, one-way walls, and beyond the platform."""
        return not (0 <= cx < self.cols and 0 <= cy < self.rows) or self.block[cy * self.cols + cx] == 1

    def low_at(self, x, y) -> bool:
        cx, cy = int(x // TILE), int(y // TILE)
        return 0 <= cx < self.cols and 0 <= cy < self.rows and self.low[cy * self.cols + cx] == 1

    def current_at(self, x, y):
        """The ley current (unit direction) under a skiff's centre, or None."""
        cx, cy = int(x // TILE), int(y // TILE)
        if 0 <= cx < self.cols and 0 <= cy < self.rows:
            return self.cur[cy * self.cols + cx]
        return None

    def portal_at(self, x, y):
        """The partner stone's centre when (x, y) is on a portal stone, else None."""
        cx, cy = int(x // TILE), int(y // TILE)
        if not (0 <= cx < self.cols and 0 <= cy < self.rows):
            return None
        j = self.portal.get(cy * self.cols + cx)
        if j is None:
            return None
        return ((j % self.cols) + 0.5) * TILE, ((j // self.cols) + 0.5) * TILE

    def against(self, i, mx, my) -> bool:
        """Is a move (mx, my) against the current on tile i (an up-current: a carrier can't climb it)?"""
        c = self.cur[i]
        return c is not None and c[0] * mx + c[1] * my < 0

    def gate_against(self, i, mx, my) -> bool:
        """Is a move (mx, my) into or out of tile i against its one-way wall?"""
        g = self.gate.get(i)
        return g is not None and g[0][0] * mx + g[0][1] * my < 0

    def passable(self, cx, cy) -> bool:
        return 0 <= cx < self.cols and 0 <= cy < self.rows and not self.block[cy * self.cols + cx]

    def in_wall(self, x, y) -> bool:
        """Is the point inside a wall's bar (or off the platform)? (Owner rule 37: walls are WALL_W px thin.)"""
        cx, cy = int(x // TILE), int(y // TILE)
        if not (0 <= cx < self.cols and 0 <= cy < self.rows):
            return True
        g = self.gate.get(cy * self.cols + cx)
        for rx, ry, rw, rh in self.bars.get(cy * self.cols + cx, ()) if g is None else (g[1],):
            if rx <= x <= rx + rw and ry <= y <= ry + rh:
                return True
        return False

    def trace(self, x1, y1, x2, y2, shot=False, blast=False):
        """Amanatides-Woo DDA over the tiles the segment crosses (its start tile included); in each wall tile the
        segment is tested against that tile's bars (owner rule 37: thin walls). (t, nx, ny): the fraction (0..1)
        where it first meets a bar, or leaves the arena, and the face's normal; None when the way is clear. A
        segment that starts inside a bar hits at 0. Low walls never block (the shot mask, V3). A one-way wall's bar
        stops sight and blasts; with `shot`, only a segment going against its way. With `blast` (rule 41: grenade
        shrapnel only) a one-way wall reads as open: the burst passes a firing slit either way."""
        dx, dy = x2 - x1, y2 - y1
        cx, cy = int(x1 // TILE), int(y1 // TILE)
        ex, ey = int(x2 // TILE), int(y2 // TILE)
        inf = math.inf
        if dx > 0:
            sx, tdx, tmx = 1, TILE / dx, ((cx + 1) * TILE - x1) / dx
        elif dx < 0:
            sx, tdx, tmx = -1, -TILE / dx, (cx * TILE - x1) / dx
        else:
            sx, tdx, tmx = 0, inf, inf
        if dy > 0:
            sy, tdy, tmy = 1, TILE / dy, ((cy + 1) * TILE - y1) / dy
        elif dy < 0:
            sy, tdy, tmy = -1, -TILE / dy, (cy * TILE - y1) / dy
        else:
            sy, tdy, tmy = 0, inf, inf
        cols, rows, bars = self.cols, self.rows, self.bars
        gates = self.gate
        n = abs(ex - cx) + abs(ey - cy)
        t_in, last = 0.0, -1  # where the segment entered the current tile, and across which axis (-1: it starts here)
        for k in range(n + 1):
            if not (0 <= cx < cols and 0 <= cy < rows):  # off the platform: a wall at its edge
                return t_in, (-sx if last == 0 else 0), (-sy if last == 1 else 0)
            br = bars.get(cy * cols + cx)
            if gates and not blast:
                g = gates.get(cy * cols + cx)
                if g is not None and not (shot and g[0][0] * dx + g[0][1] * dy >= 0):
                    br = [g[1]]  # a rail to sight and blasts; to a shot only against its way
            if br:
                best = None
                for rect in br:
                    h = seg_rect_entry(x1, y1, dx, dy, rect)
                    if h is not None and (best is None or h[0] < best[0]):
                        best = h
                if best is not None and best[0] <= 1:
                    return best
            if k == n:
                break
            if tmx < tmy:
                t_in, last = tmx, 0
                tmx += tdx
                cx += sx
            else:
                t_in, last = tmy, 1
                tmy += tdy
                cy += sy
            if t_in > 1:
                return None
        return None

    def ray(self, x1, y1, x2, y2, shot=False, blast=False):
        """The fraction (0..1) along the segment where it first meets a wall's bar (or leaves the arena), or None."""
        h = self.trace(x1, y1, x2, y2, shot, blast)
        return None if h is None else h[0]

    def ray_n(self, x1, y1, x2, y2, shot=False):
        """ray() and the face it hit: (t, nx, ny) with the face's outward normal (both components at a corner)."""
        return self.trace(x1, y1, x2, y2, shot)

    def los(self, x1, y1, x2, y2) -> bool:
        return self.ray(x1, y1, x2, y2) is None

    def field(self, goal, carrier=False):
        """Bot path cost (in tiles, 8-way, no corner cutting) from every tile to the goal tile, cached per goal and
        rule set (T3). Walls and low walls are closed (the ship mask).
        Normal: a move against a ley current costs 3x (a crawl), and a portal stone is worth its partner's cost.
        Carrier (`carrier=True`): no portals (a carrier can't use them) and no move against a current (it can't
        climb one: pushed back)."""
        key = (goal, carrier)
        f = self._fields.get(key)
        if f is not None:
            return f
        f = [1e9] * (self.rows * self.cols)
        for _ in self._dijkstra(goal, carrier, f):
            pass
        self._fields[key] = f
        return f

    def _dijkstra(self, goal, carrier, f):
        """The field's build, one yield per heap pop (T3b: resumable across ticks)."""
        import heapq
        cols, rows = self.cols, self.rows
        gx, gy = goal
        if not self.passable(gx, gy):
            return
        cur, portal = self.cur, self.portal
        into = {j: i for i, j in portal.items()} if not carrier else {}  # landing tile -> the stone that sends there
        f[gy * cols + gx] = 0.0
        heap = [(0.0, gx, gy)]
        steps = ((1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
                 (1, 1, 1.41421), (1, -1, 1.41421), (-1, 1, 1.41421), (-1, -1, 1.41421))
        block, gate = self.block, self.gate
        # Q7 (fields <= 50 ms): the gate / current lookups only where a tile has one; same costs as before
        gdir = {i: g[0] for i, g in gate.items()}
        pop, push = heapq.heappop, heapq.heappush
        while heap:
            d, cx, cy = pop(heap)
            c = cy * cols + cx
            if d > f[c]:
                continue
            yield
            gc, cc = gdir.get(c), cur[c]
            for ddx, ddy, w in steps:
                nx, ny = cx + ddx, cy + ddy
                if not (0 <= nx < cols and 0 <= ny < rows):
                    continue
                i = ny * cols + nx
                if block[i]:
                    continue
                if ddx and ddy and (block[cy * cols + nx] or block[ny * cols + cx]):
                    continue  # no corner cutting past a wall or a low wall
                cost = w
                # the bot moves from (nx, ny) to (cx, cy): direction (-ddx, -ddy); a dot product < 0 is "against"
                if gdir:
                    gi = gdir.get(i)
                    if (gi is not None and gi[0] * ddx + gi[1] * ddy > 0) or \
                            (gc is not None and gc[0] * ddx + gc[1] * ddy > 0):
                        continue  # never through a one-way wall the wrong way
                ci = cur[i]
                if (ci is not None and ci[0] * ddx + ci[1] * ddy > 0) or \
                        (cc is not None and cc[0] * ddx + cc[1] * ddy > 0):
                    if carrier:
                        continue
                    cost *= 3.0
                nd = d + cost
                if nd < f[i]:
                    f[i] = nd
                    push(heap, (nd, nx, ny))
            if into:  # driving onto the stone that lands here costs about half a tile
                p = into.get(c)
                if p is not None and d + 0.5 < f[p]:
                    f[p] = d + 0.5
                    heapq.heappush(heap, (d + 0.5, p % cols, p // cols))

    def geo_from(self, goal) -> list:
        """Geometric distance (tiles, 8-way, no corner cutting, no portals, one-way walls their way only) from every
        tile to the goal tile (1e9 = unreachable). Used once per arena (switch_reach), never per tick."""
        import heapq
        cols, rows = self.cols, self.rows
        f = [1e9] * (rows * cols)
        gx, gy = goal
        f[gy * cols + gx] = 0.0
        heap = [(0.0, gx, gy)]
        r2 = math.sqrt(2)
        while heap:
            d, cx, cy = heapq.heappop(heap)
            if d > f[cy * cols + cx]:
                continue
            for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                nx, ny = cx + ddx, cy + ddy
                if not self.passable(nx, ny) or (ddx and ddy and (not self.passable(cx + ddx, cy) or
                                                                  not self.passable(cx, cy + ddy))):
                    continue
                # the ship moves from (nx, ny) to (cx, cy)
                if self.gate_against(ny * cols + nx, -ddx, -ddy) or self.gate_against(cy * cols + cx, -ddx, -ddy):
                    continue
                nd = d + (r2 if ddx and ddy else 1.0)
                if nd < f[ny * cols + nx] - 1e-12:
                    f[ny * cols + nx] = nd
                    heapq.heappush(heap, (nd, nx, ny))
        return f

    def route(self, a, b) -> float:
        """The shortest open route between two points, in tiles (8-way, edge costs ignored): the captures formula's L."""
        cols, rows = self.cols, self.rows
        import heapq
        ga, gb = self.tile(*a), self.tile(*b)
        best = {ga: 0.0}
        heap = [(0.0, ga)]
        while heap:
            d, (cx, cy) = heapq.heappop(heap)
            if (cx, cy) == gb:
                return d
            if d > best.get((cx, cy), 1e9):
                continue
            for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                nx, ny = cx + ddx, cy + ddy
                if not self.passable(nx, ny) or (ddx and ddy and (not self.passable(cx + ddx, cy) or
                                                                  not self.passable(cx, cy + ddy))):
                    continue
                if self.gate_against(cy * cols + cx, ddx, ddy) or self.gate_against(ny * cols + nx, ddx, ddy):
                    continue
                nd = d + (1.41421 if ddx and ddy else 1.0)
                if nd < best.get((nx, ny), 1e9):
                    best[(nx, ny)] = nd
                    heapq.heappush(heap, (nd, (nx, ny)))
        return math.inf


def nears(x1, y1, x2, y2, t, s) -> bool:
    """Is a shot on (x1, y1)-(x2, y2) still heading for ship `s`'s centre at `t`? One that starts inside an allied hull
    (stacked ships) and flies out of it isn't blocked by it."""
    dx, dy = x2 - x1, y2 - y1
    return (s.x - x1 - dx * t) * dx + (s.y - y1 - dy * t) * dy > 0


# ------------------------------------------------------------------------------------------------ a skiff
class Skiff:
    def __init__(self, pid, name, team):
        self.pid, self.name, self.team = pid, name, team
        self.side = team  # friend or foe: the team, or in Deathmatch the ship's own number (team = its pen)
        self.home = (0.0, 0.0)  # Deathmatch: where it last spawned (its base zone: the shield and the Loadout)
        self.x = self.y = 0.0
        self.vx = self.vy = 0.0
        self.hd = 0.0  # hull heading (turns toward the thrust)
        self.a = 0.0  # aim (the prow crystal), from the mouse
        self.mx = self.my = 0.0  # thrust input, -1..1
        self.ax = self.ay = 0.0  # aim point
        self.fire = False
        self.seq = 0  # the last input seq processed (N4)
        self.seen = 0.0  # game time of the last input
        self.hp, self.alive, self.respawn, self.shield = HP, False, 0.0, 0.0
        self.pen = False  # dead and waiting in the team's holding pen (V5)
        self.down = 0.0  # s left at the death spot before the pen (DOWN; 0 = not down)
        self.mana = MANA_MAX
        self.cd = 0.0
        self.carry = None  # the team whose banner I carry
        self.cause = None  # the last death: {"by": name | None, "bt": team, "w": weapon id}
        self.hinted: set = set()  # carrier hints shown this match
        self.kills = self.deaths = self.caps = self.returns = 0
        self.claims = 0  # Switches: switches this ship helped claim (the end board)
        self.shots = self.hits = 0
        self.kills_by = {w: 0 for w in WEAPONS}
        self.special = DEFAULT_SPECIAL  # the selected special (wheel / Q / a HUD tile; owner rule 18)
        self.aa = None  # the angle its player saw when it aimed (feedback 8872185d); None: from here to the aim point
        self.fire2 = False  # right mouse held (repeats the missile only)
        self.held2 = False  # ... as the last packet said it (a page without `n2`: going down is a press)
        self.pages = {}  # per page of this seat: its running counts [n1, n2] (`_rise`)
        self.marks = []  # lasers its page has drawn and the server has not fired yet: (angle, input seq, tick)
        self.marking = self.more = False  # its page marks its lasers; ... and says the next one is on its way
        self.click = None  # a press no laser has gone for yet, however short: (angle, aim x, aim y, seq)
        self.wait = 0  # ticks the due laser has waited for its mark
        self.owed = False  # the last laser went without a mark: a mark that comes before the next is due was that one
        self.taps = []  # presses waiting for their tick, oldest first: (special, angle, aim x, aim y)
        self.drop = False  # FB5: F pressed while carrying, acted on by the next tick (a latch, not a queue)
        self.charges = {k: 0 for k in SPECIAL_IDS}  # owner rules 18-20: a match starts with none
        self.refill = {k: 0.0 for k in SPECIAL_IDS}  # s toward the next charge (paused at max, 0 while dead)
        self.gap = {k: 0.0 for k in SPECIAL_IDS}  # the refire gap left per special
        self.port_cd = 0.0  # step 9: portal re-entry cooldown
        self.aspect = ASPECT_DEFAULT  # the player's map canvas w / h (owner rule 22: sets the shape of their view box)
        self.aspect_t = -1e9  # game time the aspect was last accepted (ASPECT_LATCH)
        self.ai = None  # bots: role, goal, memory, ...
        self.pw = None  # Powers, in power-ups mode only


class Game(BaseGame):
    TICK = TICK
    SEND_EVERY = 2  # views at 15 Hz
    MAX_BOTS = 23  # step 9: 24 seats at 3-4 teams, someone has to play
    TEAM_SEATS = 6  # the lobby is the Flintlock seat grid: 2 teams x 6 seats (3 x 8, 4 x 6: SEATS_PER_TEAM)
    TEAM_NAMES = TEAM_NAMES
    BOT_NAMES = BOT_NAMES
    view_since = True  # room passes the previous view's `bv`: each socket gets each event once (fog-filtered)
    _seat_team = None

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.settings = settings_ok(settings)
        self.nteams = self.settings["teams"]  # step 9: 2-4; capped by the seated ships at begin()
        self.winner = None  # the winning team once the match is over (None: a draw, or Deathmatch)
        self.arena = Arena(self._arena_name(self.nteams))
        self.bot_order: list = []  # bot pids in the order they joined (deterministic, unlike the base set)
        self.skill = self.settings["bot_skill"]
        self.time_left = MATCH_MIN * 60.0  # owner rule 26: fixed, no lobby setting
        self.tick = 0
        self.skiffs: dict = {}
        self.bolts: list = []
        self.rics: list = []  # ricochet shots (bouncing lasers)
        self.wisps: list = []  # missiles (seeker)
        self.flasks: list = []  # grenades
        self.pid_seq = 0
        # power-ups mode: EMP shots, gas and gravity canisters in flight, clouds, wells (oldest first), the spots
        self.power = self.settings.get("powerups", False)
        self.emps, self.cans, self.clouds, self.wells, self.pads = [], [], [], [], []
        self.causes = {**CAUSES, **POWER_CAUSES} if self.power else CAUSES
        self.weapons = [*WEAPONS, *POWER_CAUSES] if self.power else WEAPONS
        if self.power:
            self._pw_rng, self._pw_bag = random.Random(self.rng.getrandbits(64)), []
        self.mode = self.settings.get("mode", "ctf")
        self.dm = self.mode == DM
        self.sw = self.mode == "switches"
        self._team_setup()
        self.kill_limit = kill_limit(self.settings["respawn_wait"]) if self.dm else 0
        # rune obelisks (Switches mode only): owner team (-1 none), the claiming team and its claim time
        ar = self.arena
        self.obelisks = [{"x": x, "y": y, "own": -1, "by": -1, "hold": 0.0, "nm": switch_name(x, y, ar.w, ar.h)}
                         for x, y in ar.obelisks] if self.sw else []
        # Switches: the hold time T for this lobby's Respawn wait, and the running countdown (team -1: none)
        self.hold_need = switch_hold_time(ar, self.settings["respawn_wait"]) if self.obelisks else 0
        self.hold_team, self.hold_left = -1, 0.0
        self._hit_grid = None  # per tick: bucket cell -> enemy-candidate skiffs (T4)
        self._hit_tick = -1
        self.events: list = []  # (id, tick, event): positional and personal events, filtered per viewer in view()
        self.ev_id = 0
        self._sight_at = -1
        self._sight_tab: dict = {}
        self.sight_tests = 0  # pair tests done (T2: <= 66 per view tick at 12 skiffs)

    def _arena_name(self, n) -> str:
        """Step 9: 3-4 teams play the 4-way arena (the Arena and Neutral settings are ignored there); 2 teams the
        lobby's arena (random: one of ARENA_NAMES)."""
        if n >= 3:
            return FOUR_WAY_ARENAS[n]
        name = self.settings["arena"]
        return name if name in ARENAS else self.rng.choice(ARENA_NAMES)

    def _team_setup(self):
        """Score, banners and the end board's "flags lost to" table for self.nteams teams on self.arena. The neutral
        banner (index NEUTRAL_TEAM) only with 2 teams, on an arena with a neutral stand; Deathmatch and Switches have
        no banners (Switches ignores the Neutral setting: the switches are the only rule)."""
        n = self.nteams
        self.score = [0] * n
        self.lost = [[0] * n for _ in range(n)]  # lost[team][by]: that team's flags captured by `by`
        self.has_neutral = bool(n == 2 and self.settings["neutral"] and self.arena.neutral and not (self.dm or self.sw))
        self.flags = [] if self.dm or self.sw else [self._flag_at_home(t) for t in range(n + self.has_neutral)]
        if self.power:
            self._pw_setup()

    def seats(self) -> int:
        """Ships the room seats (step 9): 2 x 6, 3 x 8 or 4 x 6; anyone past them watches (rule 31)."""
        return SEATS_PER_TEAM[self.nteams] * self.nteams

    def _neutral(self, t) -> bool:
        return self.has_neutral and t == NEUTRAL_TEAM

    # ------------------------------------------------------------ players
    def add_player(self, pid, name):
        if pid in self.skiffs:
            return True
        if len(self.skiffs) >= self.seats():
            return False
        sizes = [sum(1 for s in self.skiffs.values() if s.team == t) for t in range(self.nteams)]
        team = self._seat_team if self._seat_team in range(self.nteams) else sizes.index(min(sizes))
        s = Skiff(pid, name, team)
        if self.dm:  # its own side: the lowest number no ship holds
            used = {o.side for o in self.skiffs.values()}
            s.side = next(i for i in range(len(self.skiffs) + 1) if i not in used)
        if self.power:
            s.pw = Powers()
        self.skiffs[pid] = s
        self.names[pid] = name
        self._enter(s)
        return True

    def seat(self, pid, name, team) -> bool:
        self._seat_team = team
        try:
            return self.add_player(pid, name)
        finally:
            self._seat_team = None

    def add_bot(self, team=None):
        self._seat_team = team
        try:
            pid = super().add_bot()
        finally:
            self._seat_team = None
        if pid:
            s = self.skiffs[pid]
            self.bot_order.append(pid)  # Game.bots is a set: this keeps the bots' order (and a seeded match) fixed
            s.ai = {"job": None, "i": len(self.bots), "goal": None,
                    "mem": Sightings(BOT_MEMORY), "first": {}, "target": None}
            s.aspect = BOT_ASPECT  # its view box and grenade clamp = its perception box (BOT_SCREEN)
        return pid

    def let_go(self, pid):
        s = self.skiffs[pid]
        s.mx = s.my = 0.0
        s.fire = s.fire2 = s.drop = False
        s.taps.clear()
        s.pages.clear()  # what was pressed while nobody could hear it is never fired
        self._unmark(s)

    def cap_teams(self):
        """Step 9 (OW11): at Start the team count is capped by the seated ships (teams = min(teams, ships), at least
        2). A smaller count re-picks the arena (3 teams: the 4-way arena with Yellow's base sealed; 2: the lobby's
        arena), and ships seated on a team past the count move to the smallest live team, in seat order."""
        n = max(2, min(self.nteams, len(self.skiffs)))
        if n == self.nteams:
            return
        self.nteams = n
        self.arena = Arena(self._arena_name(n))
        self._team_setup()
        for s in self.skiffs.values():
            if s.team >= n:
                sizes = [sum(1 for o in self.skiffs.values() if o.team == t) for t in range(n)]
                s.team = sizes.index(min(sizes))
                if not self.dm:
                    s.side = s.team
            self._enter(s)

    def begin(self):
        self.cap_teams()
        if self.power:
            self._pw_begin()
        # T3b: the stand fields are queued first (every bot needs them); the build runs FIELD_POPS pops a tick
        if self.bots:
            for p in self.arena.stand:
                self.arena.ready(self.arena.open_near(*self.arena.tile(*p)))

    def _enter(self, s):
        """Owner rule 24: every ship starts in its team's holding pen and leaves after the Respawn wait, as after a
        death (not counted as one). An arena without pens (dev arenas) spawns at once."""
        if not self.arena.pens[s.team]:
            self._spawn(s)
            return
        s.alive, s.respawn, s.shield = False, float(self.settings["respawn_wait"]), 0.0
        self._to_pen(s)

    def dm_spots(self):
        """Deathmatch spawn spots: both bases' spawn spots, both stands and the 3 switch spots (spread over the map)."""
        ar = self.arena
        return [p for sp in ar.spawns for p in sp] + [tuple(p) for p in ar.stand] + [tuple(o) for o in ar.obelisks]

    def safe_spot(self, s):
        """Deathmatch spawn (safe from spawn-camping, by sightlines): the spot no living enemy has a clear line to,
        farthest from its nearest living enemy; if every spot is seen, the farthest one. Ties go to the rng."""
        foes = [e for e in self.skiffs.values() if e.alive and e is not s]
        best, pick = None, []
        for p in self.dm_spots():
            seen = any(self.arena.los(e.x, e.y, *p) for e in foes)
            near = min((dist(e.x, e.y, *p) for e in foes), default=0.0)
            key = (not seen, round(near))
            if best is None or key > best:
                best, pick = key, [p]
            elif key == best:
                pick.append(p)
        return pick[self.rng.randrange(len(pick))]

    def _spawn(self, s):
        if self.dm:
            x, y = self.safe_spot(s)
        else:
            spots = self.arena.spawns[s.team]
            x, y = spots[self.rng.randrange(len(spots))]
        s.home = (x, y)
        s.x, s.y = x + self.rng.uniform(-6, 6), y + self.rng.uniform(-6, 6)
        s.vx = s.vy = 0.0
        # facing the enemy: across the 2-team arenas, toward the hub on the 4-way one
        s.hd = (0.0 if s.team == 0 else math.pi) if self.nteams == 2 else \
            math.atan2(self.arena.h / 2 - y, self.arena.w / 2 - x)
        s.a = s.hd
        s.hp, s.alive, s.shield = HP, True, SHIELD  # the 3 s spawn shield from leaving the pen (Rules v2)
        s.pen, s.down = False, 0.0
        s.mana, s.cd = MANA_MAX, 0.0
        self._unmark(s)  # (a pen laser's)
        s.carry = None

    def base_of(self, s):
        """The centre of a ship's base zone: its banner stand, or in Deathmatch where it spawned."""
        return s.home if self.dm else self.arena.stand[s.team]

    def in_base(self, s) -> bool:
        return s.alive and dist(s.x, s.y, *self.base_of(s)) <= BASE_ZONE

    # ------------------------------------------------------------ input (never trusted: S1, S2)
    def command(self, pid, msg):
        s = self.skiffs.get(pid)
        if s is None or not isinstance(msg, dict):
            return
        s.seen = self.t
        mx, my = num(msg.get("mx"), 0.0, -1, 1), num(msg.get("my"), 0.0, -1, 1)
        m = math.hypot(mx, my)
        s.mx, s.my = (mx / m, my / m) if m > 1 else (mx, my)
        if "ax" in msg or "ay" in msg:
            ar = self.arena
            s.ax = num(msg.get("ax"), s.x, -500, ar.w + 500)
            s.ay = num(msg.get("ay"), s.y, -500, ar.h + 500)
        aa = finite(msg.get("aa"))
        s.aa = None if aa is None else math.remainder(aa, 2 * math.pi)
        held, s.fire = s.fire, bool(msg.get("fire"))  # a held state: the cooldown and mana decide when it fires (S2)
        page = self._page(s, msg)
        waiting = len(s.taps)
        self._presses(s, msg, page)  # before a new selection: they were made with the old one
        if s.pw is not None:
            self._pw_hush(s, msg, waiting)
        if bool(msg.get("drop")) and s.carry is not None and s.alive:  # FB5: F, latched (any number = one drop)
            s.drop = True
        if "special" in msg:  # a selection: a known id, anywhere, alive or in the pen (owner rule 18; G2)
            sp = msg.get("special")
            if isinstance(sp, str) and sp in SPECIALS:
                s.special = sp
                if s.pw is not None:
                    s.pw.back, s.pw.lock, s.pw.mute = sp, 0, False
            elif s.pw is not None and isinstance(sp, str) and sp in TIMED:
                self._pw_select(s, sp)
        if "seq" in msg:
            s.seq = int(num(msg.get("seq"), s.seq, 0, 2 ** 31 - 1))
        self._marks(s, msg, page, held)
        if "aspect" in msg and self.t - s.aspect_t >= ASPECT_LATCH:
            # owner rule 22: clamped, so no shape of window shows more than VIEW_AREA allows a side; latched for
            # ASPECT_LATCH s so flipping it can't sweep a wider area than one box (CTO fix 1)
            a = num(msg.get("aspect"), s.aspect, ASPECT_MIN, ASPECT_MAX)
            if a != s.aspect:
                s.aspect, s.aspect_t = a, self.t

    @staticmethod
    def _page(s, msg):
        """The counts [n1, n2] this packet's page had before it. Two pages can be open on one seat, each with its own
        count and a random id (`pg`): told apart, one's packets are never the other's presses. The last PAGES are kept."""
        pg = msg.get("pg")
        if not isinstance(pg, int) or isinstance(pg, bool) or not 0 <= pg < 2 ** 31:
            pg = None
        page = s.pages[pg] = s.pages.pop(pg, [None, None])  # the newest last
        if len(s.pages) > PAGES:
            del s.pages[next(iter(s.pages))]
        return page

    @staticmethod
    def _rise(msg, key, page, i) -> int:
        """How much the page's running count `key` went up since its last packet. The first one heard only sets it, and one
        that went back is a page starting over."""
        n = msg.get(key)
        if not isinstance(n, int) or isinstance(n, bool) or not 0 <= n < 2 ** 31:
            return 0
        was, page[i] = page[i], n
        return 0 if was is None else max(0, n - was)

    @staticmethod
    def _unmark(s):
        s.marks.clear()
        s.wait, s.owed, s.click = 0, False, None

    def _marks(self, s, msg, page, held):
        """Held laser (CTO review 2026-12-28): the page draws your laser at once, along the angle you see. `n1` counts those:
        a packet in which it went up is that laser's mark, and the server's next laser flies along the mark's angle, not
        a later packet's, so the drawn one never turns. A mark is only a direction: the cooldown and the energy decide
        when a laser goes. `more`: the page holds fire and will mark the next one when it is due.
        A press let go before its laser went (pressed and released inside one tick, or while the cooldown ran) is kept
        as `click`, one at most: it goes when the next laser is due, or not at all if there is no energy then."""
        s.marking = "n1" in msg
        s.more = s.marking and bool(msg.get("more"))
        new = self._rise(msg, "n1", page, 0)
        if not s.fire:
            if s.marks:
                a, seq, _ = s.marks[-1]
                s.click = (a, s.ax, s.ay, seq)
                s.marks.clear()
        elif not new:
            if not held:
                s.click = (s.aa, s.ax, s.ay, 0 if s.marking else s.seq)
        elif s.owed:
            s.owed = False
        elif s.aa is not None:
            s.marks.append((s.aa, s.seq, self.tick))
            del s.marks[:-MARK_MAX]

    @staticmethod
    def _presses(s, msg, page):
        """The special's button. Every press is one shot (owner feedback 8872185d), also two between packets: `n2`
        counts them on the page. A page without it: the button going down is one press. A count that went back is a
        reloaded page: it starts over."""
        was, s.held2 = s.held2, bool(msg.get("fire2"))
        s.fire2 = s.held2
        new = Game._rise(msg, "n2", page, 1) if "n2" in msg else int(s.held2 and not was)
        for _ in range(min(new, TAP_MAX - len(s.taps))):
            s.taps.append((s.special, s.aa, s.ax, s.ay))

    # ------------------------------------------------------------ simulation
    def step(self, dt):
        if self.result:
            return
        self.t += dt
        self.tick += 1
        self._clock(dt)
        if self.result:
            return
        if self.bots and (self.arena._pending or self.arena._build):
            self.arena.pump()
        if len(self.bot_order) != len(self.bots):
            self.bot_order = [b for b in self.bot_order if b in self.bots]
        for pid in self.bot_order:
            self._bot(self.skiffs[pid])
        for s in self.skiffs.values():
            if s.ai is None and self.t - s.seen > INPUT_STALE:
                s.mx = s.my = 0.0
                s.fire = s.fire2 = False
                self._unmark(s)
            self._tick_skiff(s, dt)
        if self.power:
            self._pw_tick()
        self._fly(dt)
        self._fly_rics(dt)
        self._fly_wisps(dt)
        self._fly_flasks(dt)
        if self.power:
            self._pw_fly(dt)
        self._flags(dt)
        if self.obelisks:
            self._obelisks(dt)
        keep = self.tick - TICK  # events live 1 s: every socket's next view picks them up
        if self.events and self.events[0][1] < keep:
            self.events = [e for e in self.events if e[1] >= keep]
        if self.tick % self.SEND_EVERY == 0:
            self._sight()  # T2: once per view tick, fresh for this tick's views and the bots until the next

    def _clock(self, dt):
        """Owner rule 26: the match ends only when the 10 minutes run out; most captures wins, a tie is a draw."""
        self.time_left -= dt
        if self.time_left <= 0:
            self.time_left = 0.0
            if self.dm:  # the clock is the backstop: most kills wins, a tie at the top is a draw
                ks = sorted((s.kills for s in self.skiffs.values()), reverse=True) + [0, 0]
                top = [s for s in self.skiffs.values() if s.kills == ks[0]]
                self.result = f"{top[0].name} won with {ks[0]} kills" if ks[0] > ks[1] else f"Draw at {ks[0]} kills"
            elif self.sw and self._count() != 0:  # most switches held wins (kills never score)
                t = 0 if self.score[0] > self.score[1] else 1
                self.winner = t
                self.result = f"{TEAM_NAMES[t]} won {self.score[t]}-{self.score[1 - t]} on switches"
            else:  # most captures wins; a tie at the top is a draw (owner rule 26, every team count)
                top = max(self.score)
                best = [t for t, v in enumerate(self.score) if v == top]
                if len(best) == 1:
                    self._win(best[0])
                elif self.nteams == 2:
                    self.result = f"Draw {self.score[0]}-{self.score[1]}"
                else:  # "Draw: Red and Blue 3 each" (step 9 brief)
                    names = [TEAM_NAMES[t] for t in best]
                    self.result = f"Draw: {', '.join(names[:-1])} and {names[-1]} {top} each"

    def _win(self, t):
        self.winner = t
        if self.nteams == 2:
            self.result = f"{TEAM_NAMES[t]} won {self.score[t]}-{self.score[1 - t]}"
        else:
            self.result = f"{TEAM_NAMES[t]} won with {self.score[t]} captures"

    def _tick_skiff(self, s, dt):
        s.cd = max(0.0, s.cd - dt)
        for k in SPECIAL_IDS:
            if s.gap[k] > 0:
                s.gap[k] = s.gap[k] - dt if s.gap[k] - dt > 1e-9 else 0.0  # float ticks: 12 x 1/30 = 0.4
        s.mana = min(MANA_MAX, s.mana + MANA_REGEN * dt)
        if not s.alive:
            s.taps.clear()
        if s.drop and (not s.alive or s.carry is None):
            s.drop = False  # FB5: an old F never fires later (dead, or not carrying)
        if not s.alive:
            s.respawn = max(0.0, s.respawn - dt)
            # owner 2026-12-26: "you do not spawn until you move. this prevents people from being camped while afk": the
            # timer opens the pen, a player's own move takes them out (bots go at once)
            out = s.respawn <= 0 and (s.ai is not None or bool(s.mx or s.my) or not self.arena.pens[s.team])
            if s.respawn <= 0 and not out and not s.pen:
                self._to_pen(s)  # a wait shorter than DOWN: nobody idle spawns, they wait in the pen
            elif out:
                self._spawn(s)
                self._event("spawn", x=s.x, y=s.y, tm=s.side, pid=s.pid)
            elif s.down > 0:  # FB2: at the death spot; no move, fire, special or drop (inputs are only stored)
                s.down -= dt
                if s.down <= 1e-9:
                    s.down = 0.0
                    self._to_pen(s)
            elif s.pen:  # moving inside the pen only; its laser is harmless (owner 2026-12-26), no specials
                self.move(s, dt)
                if s.mx or s.my:
                    s.hd = math.atan2(s.my, s.mx)
                s.a = self._aim(s, s.aa, s.ax, s.ay)
                if self.projectiles() < MAX_PROJECTILES:
                    self._laser(s)
            return
        if s.drop:  # FB5: F while carrying (alive, not down, not in the pen: only live ships get here)
            s.drop = False
            self._drop_flag(s)
        self._regen(s, dt)
        s.shield = max(0.0, s.shield - dt)
        if s.shield > 0 and dist(s.x, s.y, *self.base_of(s)) > BASE_ZONE:
            s.shield = 0.0  # left the base zone: the shield can't be carried into an attack
        elif s.pw is not None and s.shield < 1e-6:
            s.shield = 0.0  # (30 x 1/30 s leaves a crumb: the view's tick count must be exact, PW5)
        self.move(s, dt)
        self._pieces(s, dt)
        if s.mx or s.my:
            want = math.atan2(s.my, s.mx)
            turn = (want - s.hd + math.pi) % (2 * math.pi) - math.pi
            s.hd += clamp(turn, -10 * dt, 10 * dt)
        s.a = self._aim(s, s.aa, s.ax, s.ay)
        if s.pw is not None and s.pw.off > 0:  # disabled by an EMP: nothing fires, presses are forgotten (PW16)
            s.taps.clear()
            self._unmark(s)
            return
        self._laser(s)
        if s.taps:  # a press: one shot, now or never (no charge: forgotten, not saved)
            sp, aa, ax, ay = s.taps.pop(0)
            if sp not in SPECIALS:
                self._pw_shoot(s, sp, self._aim(s, aa, ax, ay), ax, ay)
            elif s.charges[sp] > 0 and s.gap[sp] <= 0:
                self._special(s, sp, self._aim(s, aa, ax, ay), ax, ay)
        elif s.fire2 and s.special in SPECIALS and not (s.pw is not None and s.pw.mute) and \
                s.charges[s.special] > 0 and s.gap[s.special] <= 0 and \
                (s.ai is not None or SPECIALS[s.special]["cd"] > 0):  # held: only the missile repeats
            self._special(s, s.special, s.a, s.ax, s.ay)

    def _laser(self, s):
        """The held laser, when it is due: along its page's mark (`_marks`), else the last packet's angle. If the page says
        its mark is on the way, it waits for it, MARK_WAIT ticks at most, and the wait comes off the next cooldown: a
        held button gives the same number of lasers as ever, never one more."""
        if s.cd > 0:
            return
        s.owed = False
        if not s.fire and s.click is None:
            s.wait = 0
            return
        while s.marks and self.tick - s.marks[0][2] > MARK_AGE:
            s.marks.pop(0)
        if s.mana < BOLT["mana"]:
            s.click = None
            return
        if not s.marks and s.more and s.wait < MARK_WAIT:
            s.wait += 1
            return
        if s.marks:
            a, seq, _ = s.marks.pop(0)
            late = s.wait
        elif not s.fire:
            aa, ax, ay, seq = s.click
            a, late = self._aim(s, aa, ax, ay), 0
        else:  # (q 0: none of the lasers its page has drawn)
            a, seq, late = s.a, 0 if s.marking else s.seq, 0
        self._fire(s, a, seq)
        s.click = None
        if late:
            s.cd -= late / TICK - 1e-9
        s.owed, s.wait = s.marking and seq == 0, 0

    @staticmethod
    def _aim(s, aa, ax, ay) -> float:
        """Where a shot goes: along the angle the player saw (`aa`), else from the ship's place here to the aim point.
        The screen is ahead of this place by the round trip, so with the cursor close by the two differ by 16 degrees
        and more (feedback 8872185d: "lasers fired the wrong direction")."""
        return math.atan2(ay - s.y, ax - s.x) if aa is None else aa

    @staticmethod
    def _regen(s, dt):
        """Owner rules 18-20: each special below its max gains a charge every `regen` s of alive time; the timer pauses
        at max (no banking past it). Called only for live ships out of the pen: nothing regenerates while dead."""
        for k in SPECIAL_IDS:
            sp = SPECIALS[k]
            if s.charges[k] >= sp["max"]:
                s.refill[k] = 0.0
                continue
            s.refill[k] += dt
            if s.refill[k] >= sp["regen"] - 1e-9:
                s.charges[k] += 1
                s.refill[k] = 0.0 if s.charges[k] >= sp["max"] else s.refill[k] - sp["regen"]

    @staticmethod
    def _empty(s):
        """Owner rule 20: on death every charge and refill bar goes to 0 (charges are used, not hoarded)."""
        for k in SPECIAL_IDS:
            s.charges[k] = 0
            s.refill[k] = 0.0
            s.gap[k] = 0.0

    def _pieces(self, s, dt):
        """Portal stones and the carrier hints (step 9). A skiff on a stone comes out of its partner, then can't use a
        stone for PORTAL_CD s (parked on one, it jumps once per cooldown, never back and forth every tick). A carrier
        never jumps; it gets the hint once a match, as it does when it thrusts against a current."""
        ar = self.arena
        s.port_cd = max(0.0, s.port_cd - dt)
        to = ar.portal_at(s.x, s.y) if ar.portal else None
        if to is not None:
            if s.carry is not None:
                self.carrier_hint(s, "portal")
            elif s.port_cd <= 0:
                self._event("portal", x=s.x, y=s.y, pid=s.pid, tx=round(to[0]), ty=round(to[1]))
                s.x, s.y = to
                s.port_cd = PORTAL_CD
        if s.carry is not None and (s.mx or s.my):
            c = ar.current_at(s.x, s.y)
            if c is not None and c[0] * s.mx + c[1] * s.my < -0.5 and not (s.pw is not None and s.pw.boost > 0):
                self.carrier_hint(s, "current")

    def speed_of(self, s) -> float:
        v = SPEED * (CARRIER if s.carry is not None else 1.0)
        return v * SKIMMER_PHYS["boost"] if s.pw is not None and s.pw.boost > 0 else v

    def move(self, s, dt):
        """One tick of ship motion, no momentum (V1): v = speed x input (x carrier, x boost) + the conveyor's carry under
        the ship's centre (+ a gravity well's pull, PW1), capped at CAP;
        then the wall slide on the ship mask (the component into a wall is dropped).
        No input = no motion the same tick (except what a conveyor carries)."""
        sp = self.speed_of(s)
        vx, vy = sp * s.mx, sp * s.my
        c = self.arena.current_at(s.x, s.y)
        if c is not None:
            vx += CARRY * c[0]
            vy += CARRY * c[1]
        if self.wells and s.alive and s.shield <= 0:
            px, py = self._pw_pull(s)
            vx += px / dt
            vy += py / dt
        m = math.hypot(vx, vy)
        if m > CAP:
            vx, vy = vx / m * CAP, vy / m * CAP
        s.vx, s.vy = vx, vy
        self._slide(s, s.x + vx * dt, s.y + vy * dt)

    def _slide(self, s, tx, ty):
        """Move to (tx, ty) with the wall slide, in sub-steps of at most SUBSTEP px (owner rule 37: a 6 px wall bar
        must never be crossed in one step; a step under R + WALL_W / 2 can't put the centre past a bar's middle)."""
        ar = self.arena
        own = 1 + s.team
        blocks = (lambda cx, cy: ar.wall(cx, cy) or ar.pen_of[cy * ar.cols + cx] != own) if s.pen else ar.blocks_ship
        n = max(1, math.ceil(math.hypot(tx - s.x, ty - s.y) / SUBSTEP))
        sx, sy = (tx - s.x) / n, (ty - s.y) / n
        for _ in range(n):
            self._slide_step(s, s.x + sx, s.y + sy, blocks)

    def _slide_step(self, s, nx, ny, blocks):
        ar = self.arena
        for _ in range(2):  # a corner can need two pushes
            hit = False
            tx0, ty0 = int((nx - R) // TILE), int((ny - R) // TILE)
            tx1, ty1 = int((nx + R) // TILE), int((ny + R) // TILE)
            near = []
            for cy in range(ty0, ty1 + 1):
                for cx in range(tx0, tx1 + 1):
                    if blocks(cx, cy):
                        inside = 0 <= cx < ar.cols and 0 <= cy < ar.rows
                        g = ar.gate.get(cy * ar.cols + cx) if inside else None
                        rects = ((g[1],) if g is not None else ar.bars.get(cy * ar.cols + cx)) if inside else None
                        for k, rc in enumerate(rects or [(cx * TILE, cy * TILE, TILE, TILE)]):  # walls: thin bars
                            qx = min(max(nx, rc[0]), rc[0] + rc[2]) - nx
                            qy = min(max(ny, rc[1]), rc[1] + rc[3]) - ny
                            near.append((qx * qx + qy * qy, cy, cx, k, rc))
            near.sort(key=lambda e: e[:4])  # the nearest face first: a flat run never snags on a seam
            for _d2, cy, cx, _k, rc in near:
                px, py, touched = circle_rect_push(nx, ny, R, rc)
                if not touched:
                    continue
                hit = True
                ox, oy = px - nx, py - ny
                d = math.hypot(ox, oy)
                if d > 1e-9:
                    nxn, nyn = ox / d, oy / d
                    vn = s.vx * nxn + s.vy * nyn
                    if vn < 0:  # moving into the wall: that component goes (bounce walls stop ships too)
                        s.vx -= vn * nxn
                        s.vy -= vn * nyn
                nx, ny = px, py
            if not hit:
                break
        s.x, s.y = nx, ny

    # ------------------------------------------------------------ the arcane bolt
    def _muzzle(self, s, a):
        """Where a shot leaves the hull: R + 2 px out toward a. Owner 2026-12-13 ("laser collision is bad. it sometimes
        goes through walls"): walls are 6 px thin, so that point can lie past a wall the hull is against (a bar's corner,
        a one-way wall); then the shot starts at that wall's face, just outside it, and meets it on its first step."""
        ex, ey = s.x + math.cos(a) * (R + 2), s.y + math.sin(a) * (R + 2)
        w = self.arena.ray_n(s.x, s.y, ex, ey, True)
        if w is None:
            return ex, ey
        t, nx, ny = w
        return s.x + (ex - s.x) * t + nx * 0.01, s.y + (ey - s.y) * t + ny * 0.01

    def _fire(self, s, a=None, seq=None):
        a, seq = s.a if a is None else a, s.seq if seq is None else seq
        s.cd = BOLT["cd"]
        s.mana -= BOLT["mana"]
        if s.ai is not None:  # a bot's aim error, one Gaussian draw per shot (Rules: bot skill)
            a += self.rng.gauss(0.0, math.radians(BOT_SKILL[self.skill]["err"]))
        ox, oy = self._muzzle(s, a)
        if self.bolts and self.projectiles() >= MAX_PROJECTILES:
            self.bolts.pop(0)  # T4: the room's live projectiles stay <= 200; the oldest bolt goes
        s.shots += not s.pen  # the end board's accuracy: a harmless pen shot doesn't count
        self._event("shot", pid=s.pid)  # N2: the client only plays a sound for it
        if self._ally_at_muzzle(s, a, ox, oy):
            self._event("puff", x=ox, y=oy, tm=s.side)
            if s.ai is None:  # its client has drawn the laser already: take it back
                self._event("blocked", to=s.pid, q=seq)
            return
        self.pid_seq += 1
        # q: the seq of the input that fired it (V4: the shooter's client adopts it for its predicted bolt)
        self.bolts.append({"id": self.pid_seq, "o": s.pid, "tm": s.side, "x": ox, "y": oy, "q": seq,
                           "vx": math.cos(a) * BOLT["speed"], "vy": math.sin(a) * BOLT["speed"], "life": BOLT_LIFE,
                           **({"pn": 1} if s.pen else {})})  # pn: fired in the pen, touches no ship

    def _ally_at_muzzle(self, s, a, x, y) -> bool:
        """Allied ships block allied shots (owner 2026-12-26: "it just acts like a wall"). Is the muzzle (x, y) inside
        an ally that is ahead of the shooter? Of ships stacked on one spot the front one fires (exactly level: the one
        that joined first), so a stack never fires more than one ship's shots."""
        if s.pen:
            return False
        ca, sa, first = math.cos(a), math.sin(a), True
        for o in self.skiffs.values():
            if o is s:
                first = False
                continue
            if o.side != s.side or not o.alive or (o.x - x) ** 2 + (o.y - y) ** 2 >= HIT_R * HIT_R:
                continue
            along = (o.x - s.x) * ca + (o.y - s.y) * sa
            if along > 1e-6 or (first and along >= -1e-6):
                return True
        return False

    def _buckets(self):
        """T4: the bolt-hit candidates (live skiffs) by HIT_CELL cell, built once a tick. A bolt's swept box only visits
        the cells it overlaps (the box reject and the hit test are unchanged)."""
        grid: dict = {}
        for s in self.skiffs.values():
            if s.alive:
                grid.setdefault((int(s.x // HIT_CELL), int(s.y // HIT_CELL)), []).append(s)
        return grid

    def _fly(self, dt):
        ar = self.arena
        live = []
        grid = self._buckets() if self.bolts else None
        self._hit_grid, self._hit_tick = grid, self.tick  # Switches reuses it this tick (OW7)
        for b in self.bolts:
            x1, y1 = b["x"], b["y"]
            x2, y2 = x1 + b["vx"] * dt, y1 + b["vy"] * dt
            if ar.gate and not b.get("sl") and self._through_slit(x1, y1, x2, y2):
                b["sl"] = 1  # rule 41: this bolt came through a firing slit (the victim's death text says so)
            best = ar.ray(x1, y1, x2, y2, True)  # T5: the DDA over this tick's segment
            best = 2.0 if best is None else best
            who = None
            lx, hx = (x1, x2) if x1 < x2 else (x2, x1)
            ly, hy = (y1, y2) if y1 < y2 else (y2, y1)
            ss = []
            for gy in range(int((ly - HIT_R) // HIT_CELL), int((hy + HIT_R) // HIT_CELL) + 1):
                for gx in range(int((lx - HIT_R) // HIT_CELL), int((hx + HIT_R) // HIT_CELL) + 1):
                    c = grid.get((gx, gy))
                    if c is not None:
                        ss += c
            for s in () if b.get("pn") else ss:
                if s.pid == b["o"] or not s.alive:
                    continue
                if s.x < lx - HIT_R or s.x > hx + HIT_R or s.y < ly - HIT_R or s.y > hy + HIT_R:
                    continue
                t = seg_circle_hit(x1, y1, x2, y2, s.x, s.y, HIT_R)
                if t is not None and t < best and (s.side != b["tm"] or nears(x1, y1, x2, y2, t, s)):
                    best, who = t, s
            if best <= 1.0 and who is None and b["life"] > BOLT_LIFE - SHOT_MAX and self._reflect(b, x1, y1, x2, y2):
                b["life"] -= dt  # off a bounce wall: it flies on
                if b["life"] > 0 or self._on_screen(b):
                    live.append(b)
                continue
            if best <= 1.0:
                px, py = x1 + (x2 - x1) * best, y1 + (y2 - y1) * best
                if who is None or who.side == b["tm"]:  # a wall, or an allied ship in the way
                    self._event("puff", x=px, y=py, tm=b["tm"])
                elif who.shield > 0:
                    self._event("ward", x=px, y=py, tm=b["tm"], pid=who.pid)
                else:
                    o = self.skiffs.get(b["o"])
                    if o is not None:
                        o.hits += 1
                    self._event("hit", x=px, y=py, tm=b["tm"], pid=who.pid)
                    self.damage(who, BOLT["dmg"], o, "bolt", slit=bool(b.get("sl")))
                continue
            b["x"], b["y"] = x2, y2
            b["life"] -= dt
            if b["life"] > 0 or self._on_screen(b):
                live.append(b)
        self.bolts = live

    def _on_screen(self, p) -> bool:
        """Is shot `p` inside its shooter's full-data box (their screen + VIEW_MARGIN, view_boxes)? A shot past its
        range ends only outside it. A shooter in the pen or gone no longer watches it."""
        s = self.skiffs.get(p["o"])
        if s is None or s.pen:
            return False
        cx, cy, fw, fh = self.view_boxes(s)[:4]
        return abs(p["x"] - cx) <= fw and abs(p["y"] - cy) <= fh

    def _through_slit(self, x1, y1, x2, y2) -> bool:
        """Does this step of a shot cross a firing slit's (one-way wall's) bar going its way (rule 41: shots pass a slit
        one way only)? A shot moves < half a tile a step, so the end points and the two corners of its box cover every
        tile it crosses. Sight rules are untouched (los)."""
        ar = self.arena
        dx, dy = x2 - x1, y2 - y1
        for x, y in ((x1, y1), (x2, y2), (x1, y2), (x2, y1)):
            cx, cy = int(x // TILE), int(y // TILE)
            g = ar.gate.get(cy * ar.cols + cx) if 0 <= cx < ar.cols and 0 <= cy < ar.rows else None
            if g is not None and g[0][0] * dx + g[0][1] * dy > 0:
                h = seg_rect_entry(x1, y1, dx, dy, g[1])
                if h is not None and h[0] <= 1:
                    return True
        return False

    def _reflect(self, p, x1, y1, x2, y2, vx="vx", vy="vy") -> bool:
        """Rules v2: a laser (or seeker) that meets a bounce wall reflects (angle of reflection) and flies on; a plain
        wall stops it. Moves p to the face and turns it; False when the wall hit is not a bounce wall."""
        ar = self.arena
        w = ar.ray_n(x1, y1, x2, y2, True)
        if w is None:
            return False
        t, nx, ny = w
        px, py = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
        cx, cy = int((px - nx * 0.5) // TILE), int((py - ny * 0.5) // TILE)
        if not (0 <= cx < ar.cols and 0 <= cy < ar.rows) or not ar.ward[cy * ar.cols + cx]:
            return False
        p["x"], p["y"] = px + nx * 0.01, py + ny * 0.01
        if vx is not None:
            if nx:
                p[vx] = -p[vx]
            if ny:
                p[vy] = -p[vy]
        else:  # a seeker: its heading
            dx, dy = math.cos(p["a"]), math.sin(p["a"])
            p["a"] = math.atan2(-dy if ny else dy, -dx if nx else dx)
        return True

    # ------------------------------------------------------------ specials (Rules v2, owner rules 14-16)
    def _special(self, s, sp, a, ax, ay):
        if s.ai is not None and sp in ("ricochet", "seeker"):
            a += self.rng.gauss(0.0, math.radians(BOT_SKILL[self.skill]["err"]))
        if sp == "ricochet":
            self._launch_ric(s, a)
        elif sp == "seeker":
            self._launch_wisp(s, a)
        elif sp == "grenade":
            self._throw(s, ax, ay)
        s.charges[sp] -= 1
        s.gap[sp] = SPECIALS[sp]["cd"]

    def _enemy_hit(self, team, x1, y1, x2, y2, radius, best=2.0):
        """The first live enemy of `team` whose hull (+ radius) the segment crosses before `best`: (t, skiff) or
        (best, None). Grenades and shrapnel: they pass allied ships."""
        return self._hull_hit({"tm": team}, x1, y1, x2, y2, radius, best)

    def _hull_hit(self, p, x1, y1, x2, y2, radius, best=2.0):
        """The first live ship whose hull (+ radius) shot `p` crosses before `best`: (t, skiff) or (best, None). An
        enemy, or, for a shot with a shooter `o`, an ally other than it (allied ships block allied shots)."""
        team, by = p["tm"], p.get("o")
        who = None
        lx, hx = (x1, x2) if x1 < x2 else (x2, x1)
        ly, hy = (y1, y2) if y1 < y2 else (y2, y1)
        for e in self.skiffs.values():
            if e.pid == by or (by is None and e.side == team) or not e.alive or e.x < lx - radius or e.x > hx + radius or e.y < ly - radius \
                    or e.y > hy + radius:
                continue
            t = seg_circle_hit(x1, y1, x2, y2, e.x, e.y, radius)
            if t is not None and t < best and (e.side != team or nears(x1, y1, x2, y2, t, e)):
                best, who = t, e
        return best, who

    def _strike(self, who, px, py, tm, dmg, by, weapon, slit=False):
        """A shot reached an enemy hull: the shield wards it, else damage (`slit`: it came through a firing slit)."""
        if who.shield > 0:
            self._event("ward", x=px, y=py, tm=tm, pid=who.pid)
        else:
            self._event("hit", x=px, y=py, tm=tm, pid=who.pid)
            self.damage(who, dmg, by, weapon, slit)

    def _cap(self, lst, s, n, kind=None):
        """T4: at most n of a skiff's shots of one kind (the oldest goes), and the room stays <= 200 projectiles."""
        mine = [p for p in lst if p["o"] == s.pid and p.get("k") == kind]
        if len(mine) >= n:
            lst.remove(mine[0])
        if self.bolts and self.projectiles() >= MAX_PROJECTILES:
            self.bolts.pop(0)

    def projectiles(self) -> int:
        return len(self.bolts) + len(self.rics) + len(self.wisps) + len(self.flasks) + \
            len(self.emps) + len(self.cans)

    def _launch_ric(self, s, a):
        self._cap(self.rics, s, RICOCHET["per_ship"])
        self.pid_seq += 1
        sp = RICOCHET["speed"]
        ox, oy = self._muzzle(s, a)
        self._event("ric", pid=s.pid)  # N2: sound only
        if self._ally_at_muzzle(s, a, ox, oy):
            self._event("puff", x=ox, y=oy, tm=s.side)
            return
        self.rics.append({"id": self.pid_seq, "o": s.pid, "tm": s.side, "x": ox,
                          "y": oy, "vx": math.cos(a) * sp, "vy": math.sin(a) * sp,
                          "leg": 0.0, "n": 0, "life": RICOCHET["life"]})

    def _fly_rics(self, dt):
        """Ricochet shots (owner rule 16): 400 px/s; every full wall (# and %, the shot mask) reflects them (angle of
        reflection, both components at a corner: T5); low walls and space are flown over. A leg may run 352 px (reset
        at each bounce) and the shot 3.0 s in all, both longer while it is on the shooter's screen; the 11th wall hit,
        or any wall after 3.0 s, ends it. Never the shooter's team."""
        ar = self.arena
        hr = R + RICOCHET["r"]
        live = []
        for p in self.rics:
            left = RICOCHET["speed"] * dt
            alive = True
            for _ in range(4):  # a tick's path may meet a few walls in a corner
                if left <= 1e-6:
                    break
                sp = math.hypot(p["vx"], p["vy"])
                ux, uy = p["vx"] / sp, p["vy"] / sp
                run = left
                x1, y1 = p["x"], p["y"]
                x2, y2 = x1 + ux * run, y1 + uy * run
                if ar.gate and not p.get("sl") and self._through_slit(x1, y1, x2, y2):
                    p["sl"] = 1  # rule 41: through a firing slit
                w = ar.ray_n(x1, y1, x2, y2, True)
                wt = w[0] if w is not None else 2.0
                t, who = self._hull_hit(p, x1, y1, x2, y2, hr, wt)
                if who is not None and who.side == p["tm"]:  # an ally: a wall, so it bounces off the hull
                    px, py = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
                    p["n"] += 1
                    if p["n"] > RICOCHET["bounces"] or p["life"] <= 1e-9:
                        self._event("puff", x=px, y=py, tm=p["tm"])
                        alive = False
                        break
                    left -= run * t
                    p["leg"] = 0.0
                    d = dist(px, py, who.x, who.y) or 1.0
                    nx, ny = (px - who.x) / d, (py - who.y) / d
                    k = 2 * (p["vx"] * nx + p["vy"] * ny)
                    p["vx"], p["vy"] = p["vx"] - k * nx, p["vy"] - k * ny
                    p["x"], p["y"] = px + nx * 0.01, py + ny * 0.01
                    continue
                if who is not None:
                    px, py = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
                    o = self.skiffs.get(p["o"])
                    self._strike(who, px, py, p["tm"], RICOCHET["dmg"], o, "ricochet", bool(p.get("sl")))
                    alive = False
                    break
                if w is None:
                    p["x"], p["y"] = x2, y2
                    p["leg"] += run
                    left -= run
                    break
                _t, nx, ny = w
                px, py = x1 + (x2 - x1) * wt, y1 + (y2 - y1) * wt
                p["n"] += 1
                if p["n"] > RICOCHET["bounces"] or p["life"] <= 1e-9:  # the 11th wall hit, or its time is up
                    self._event("puff", x=px, y=py, tm=p["tm"])
                    alive = False
                    break
                left -= run * wt
                p["leg"] = 0.0
                if nx:
                    p["vx"] = -p["vx"]
                if ny:
                    p["vy"] = -p["vy"]
                p["x"], p["y"] = px + nx * 0.01, py + ny * 0.01
            p["life"] -= dt
            spent = p["life"] <= 1e-9 or p["leg"] >= RICOCHET["leg"] - 1e-6
            if alive and (not spent or self._on_screen(p)):
                live.append(p)
        self.rics = live

    def _launch_wisp(self, s, a):
        self._cap(self.wisps, s, SEEKER["per_ship"])
        self.pid_seq += 1
        ox, oy = self._muzzle(s, a)
        self._event("wisp", pid=s.pid)
        if self._ally_at_muzzle(s, a, ox, oy):
            self._blast(ox, oy, s.side, s)
            return
        self.wisps.append({"id": self.pid_seq, "o": s.pid, "tm": s.side, "x": ox, "y": oy, "a": a,
                           "life": SEEKER_LIFE})

    def _fly_wisps(self, dt):
        """Missiles (owner rule 15): straight at 400 px/s for 11 tiles (or to the edge of the shooter's screen); a direct hit 50; a bounce wall reflects them
        (no blast); a plain wall: the small blast; out of range in the open: nothing."""
        self.wisps = self._fly_straight(self.wisps, dt, self._wisp_end)

    def _wisp_end(self, w, x, y, who, by):
        """A missile met an enemy (`who`), or a wall or an allied ship (None)."""
        if who is None:
            self._blast(x, y, w["tm"], by, bool(w.get("sl")))
        else:
            self._strike(who, x, y, w["tm"], SEEKER["dmg"], by, "seeker", bool(w.get("sl")))

    def _fly_straight(self, shots, dt, end) -> list:
        """The missile's flight, for missiles and EMP shots; `end(shot, x, y, enemy or None, shooter)` where one stops."""
        ar = self.arena
        live = []
        for w in shots:
            x1, y1 = w["x"], w["y"]
            sp = SEEKER["speed"] * dt
            x2, y2 = x1 + math.cos(w["a"]) * sp, y1 + math.sin(w["a"]) * sp
            if ar.gate and not w.get("sl") and self._through_slit(x1, y1, x2, y2):
                w["sl"] = 1  # rule 41: through a firing slit
            best = ar.ray(x1, y1, x2, y2, True)
            best = 2.0 if best is None else best
            best, who = self._hull_hit(w, x1, y1, x2, y2, R + SEEKER["r"], best)
            o = self.skiffs.get(w["o"])
            if best <= 1.0 and who is None and w["life"] > SEEKER_LIFE - SHOT_MAX \
                    and self._reflect(w, x1, y1, x2, y2, None, None):
                w["life"] -= dt
                if w["life"] > 0 or self._on_screen(w):
                    live.append(w)
                continue
            if best <= 1.0:
                px, py = x1 + (x2 - x1) * best, y1 + (y2 - y1) * best
                if who is None or who.side == w["tm"]:  # a wall, or an allied ship in the way
                    end(w, px - math.cos(w["a"]) * 0.5, py - math.sin(w["a"]) * 0.5, None, o)
                else:
                    end(w, px, py, who, o)
                continue
            w["x"], w["y"] = x2, y2
            w["life"] -= dt
            if w["life"] > 1e-9 or self._on_screen(w):
                live.append(w)
        return live

    @staticmethod
    def blast_damage(d_hull: float) -> float:
        """A missile's wall blast at d_hull px from the impact point to a hull: 15 -> 3 linear over 32 px, none past."""
        g = SEEKER
        if d_hull > g["blast"]:
            return 0.0
        return g["blast_max"] - (g["blast_max"] - g["blast_min"]) * max(0.0, d_hull) / g["blast"]

    def _blast(self, x, y, tm, by, slit=False):
        """The missile's small wall blast: enemies whose hull is within 32 px, with no wall between."""
        self._event("blast", x=x, y=y, tm=tm)
        for e in self.skiffs.values():
            if e.side == tm or not e.alive:
                continue
            dh = dist(x, y, e.x, e.y) - R
            if dh > SEEKER["blast"] or not self.arena.los(x, y, e.x, e.y):
                continue
            self.damage(e, self.blast_damage(dh), by, "seeker", slit)

    def _throw(self, s, tx=None, ty=None, kind=None):
        """Grenade (owner rule 14): straight at 120 px/s (rule 33) toward the aim point (anywhere on the thrower's screen, rule 34), over walls (rule 30).
        `kind`: a gas or gravity canister, thrown the same way."""
        lobs = self.flasks if kind is None else self.cans
        self._cap(lobs, s, GRENADE["per_ship"] if kind is None else POWER[kind]["per_ship"], kind)
        tx = s.ax if tx is None else tx
        ty = s.ay if ty is None else ty
        if s.ai is not None:  # a bot's throw error (the same Gaussian aim error as its shots)
            d0 = dist(s.x, s.y, tx, ty)
            er = self.rng.gauss(0.0, math.radians(BOT_SKILL[self.skill]["err"])) * d0
            a0 = math.atan2(ty - s.y, tx - s.x) + math.pi / 2
            tx, ty = tx + math.cos(a0) * er, ty + math.sin(a0) * er
        # owner rule 34 ("grenades need to be launchable to anything you can see"; feedback 2dfc95d4: "they go to where
        # you click on. period"): the aim point is kept inside the thrower's view box, along the throw line. The box is
        # the server's own (VIEW_AREA at the latched, clamped aspect: never a client-reported size, CTO G6) plus
        # VIEW_MARGIN, which covers the predicted-vs-server ship offset (240 px/s x <= 250 ms = 60 px); the client never
        # draws map past that box, so every click on the visible map is reached. A bot keeps BOT_SCREEN (no margin).
        asp = s.aspect if s.aspect else ASPECT_DEFAULT
        hw, hh = math.sqrt(VIEW_AREA * asp) / 2, math.sqrt(VIEW_AREA / asp) / 2
        if s.ai is None:
            hw, hh = hw + VIEW_MARGIN, hh + VIEW_MARGIN
        dx, dy = tx - s.x, ty - s.y
        k = min(1.0, hw / abs(dx) if dx else 1.0, hh / abs(dy) if dy else 1.0)
        tx, ty = s.x + dx * k, s.y + dy * k
        d = dist(s.x, s.y, tx, ty)
        a = math.atan2(ty - s.y, tx - s.x) if d > 1e-9 else s.a
        self.pid_seq += 1
        lobs.append({"id": self.pid_seq, "o": s.pid, "tm": s.side, "x": s.x, "y": s.y, "a": a,
                     "vx": math.cos(a) * GRENADE["speed"], "vy": math.sin(a) * GRENADE["speed"],
                     "left": d, "tx": tx, "ty": ty, **({} if kind is None else {"k": kind})})
        self._event("toss", pid=s.pid)

    def _fly_flasks(self, dt):
        """Owner rule 30 ("grenades should be able to go through walls when throwing them"): a grenade is lobbed over
        every wall; it bursts on touching an enemy or at the aimed point. Aimed into a wall, it lands on the side of
        the wall nearer the aim point (rule 33: _wall_side)."""
        self.flasks = self._fly_lobs(self.flasks, dt, self._burst)

    def _fly_lobs(self, lobs, dt, burst) -> list:
        """The grenade's flight, for grenades and canisters; `burst(lob, x, y)` where one lands."""
        ar = self.arena
        live = []
        for f in lobs:
            step = min(GRENADE["speed"] * dt, f["left"])
            x1, y1 = f["x"], f["y"]
            x2, y2 = x1 + math.cos(f["a"]) * step, y1 + math.sin(f["a"]) * step
            t, who = self._enemy_hit(f["tm"], x1, y1, x2, y2, GRENADE["kill"], 1.0 + 1e-9)
            if who is not None:  # touched an enemy
                burst(f, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)
                continue
            f["x"], f["y"] = x2, y2
            f["left"] -= step
            if f["left"] <= 1e-6:
                if ar.in_wall(x2, y2):
                    burst(f, *self._wall_side(x2, y2, f["a"]))
                else:
                    burst(f, x2, y2)  # at the aimed point
                continue
            live.append(f)
        return live

    def _wall_side(self, x, y, a):
        """Owner rule 33 ("walls shouldn't really have much thickness ... they should basically only be a few pixels
        wide so they land on one side or the other"): a grenade aimed inside a wall lands just off whichever face of
        that wall (along the throw) is nearer the aim point: the near face if the aim is short of the wall's middle,
        the far face if past it. Never inside, so the burst's shrapnel (wall-blocked) always works."""
        ar = self.arena
        co, si = math.cos(a), math.sin(a)
        out = []
        for sgn in (-1.0, 1.0):  # back toward the thrower, then on past the aim point
            d = 0.0
            while d < 4 * TILE and ar.in_wall(x + sgn * co * d, y + sgn * si * d):
                d += 1.0
            if d < 4 * TILE:
                out.append((d, sgn))
        if not out:
            return x, y
        d, sgn = min(out)  # the nearer face (a tie lands on the thrower's side)
        d += 1.0  # just off the face
        return x + sgn * co * d, y + sgn * si * d

    @staticmethod
    def piece_damage(d_hull: float) -> float:
        """A shrapnel piece: 30 at the burst down to 6 at 128 px from the burst to the hull, none past."""
        g = GRENADE
        if d_hull > g["reach"]:
            return 0.0
        return g["piece_max"] - (g["piece_max"] - g["piece_min"]) * max(0.0, d_hull) / g["reach"]

    def _burst(self, f, x, y):
        """The burst: every enemy within 16 px loses its whole hull (feedback 980c315a: a direct hit kills; it goes
        through damage(), so the spawn shield wards it there); then 16 pieces in a ring (the first along the throw) each
        hit the first enemy hull they cross within 128 px, blocked by walls but not by one-way walls (rule 41: a grenade
        empties a firing slit's nest). One hit per ship per burst: a direct-hit ship takes no shrapnel, and shrapnel
        alone never does more than 30. Returns the piece reach list."""
        o = self.skiffs.get(f["o"])
        ar = self.arena
        killed = set()  # ships this burst already hit
        for e in list(self.skiffs.values()):
            if e.alive and e.side != f["tm"] and dist(x, y, e.x, e.y) <= GRENADE["kill"] + 1e-6:  # a touch in flight is exactly 16 px
                killed.add(e.pid)
                if e.shield > 0:
                    self._event("ward", x=e.x, y=e.y, tm=f["tm"], pid=e.pid)  # the look only; damage() gates it
                self.damage(e, e.hp, o, "grenade", **({"direct": True} if self.power else {}))
        n, reach = GRENADE["pieces"], GRENADE["reach"] + R  # a piece reaches a hull 128 px away
        ends = []
        for k in range(n):
            a = f["a"] + 2 * math.pi * k / n
            x2, y2 = x + math.cos(a) * reach, y + math.sin(a) * reach
            wt = ar.ray(x, y, x2, y2, blast=True)  # rule 41: shrapnel passes firing slits (one-way walls)
            wt = 1.0 if wt is None else wt
            t, who = self._enemy_hit(f["tm"], x, y, x2, y2, R, wt + 1e-9)
            if who is not None and who.pid in killed:
                who = None
            if who is not None:
                d_hull = t * reach
                ends.append(round(d_hull))
                killed.add(who.pid)
                if who.shield > 0:
                    continue
                self.damage(who, self.piece_damage(d_hull), o, "grenade")
            else:
                ends.append(round(min(wt * reach, GRENADE["reach"])))
        # sent short (N2: many bursts in one view): 0 = the full reach, most pieces' case; a real length is at least 1
        self._event("burst", x=x, y=y, tm=f["tm"], pid=f["o"], a=round(f["a"], 2),
                    r=[0 if r >= GRENADE["reach"] else max(1, r) for r in ends])
        return ends

    def damage(self, v, amount, by, weapon, slit=False, direct=False):
        """`direct`: a grenade's direct hit, which no armor boost stops."""
        if not v.alive or v.shield > 0 or amount <= 0:
            return
        if v.pw is not None and v.pw.armor > 0 and not direct:
            amount = self._pw_armor(v, amount)
            if amount <= 0:
                return
        v.hp -= amount
        if v.hp <= 0:
            self._kill(v, by, weapon, slit)

    def _kill(self, v, by, weapon, slit=False):
        v.alive, v.hp, v.respawn = False, 0, float(self.settings["respawn_wait"])
        v.vx = v.vy = 0.0
        v.fire = v.fire2 = False
        v.taps.clear()
        self._unmark(v)
        self._empty(v)
        if v.pw is not None:
            self._pw_lose(v)
        v.deaths += 1
        v.drop = False
        if v.carry is not None:
            self._drop_flag(v)
        if by is not None and by.side != v.side:
            by.kills += 1
            by.kills_by[weapon] = by.kills_by.get(weapon, 0) + 1
        v.cause = {"by": by.name if by is not None else None, "bt": by.side if by is not None else -1, "w": weapon,
                   "own": by is v}
        if slit:
            v.cause["sl"] = 1  # a laser through a firing slit (the kill still counts as "bolt" in the stats)
        if weapon == "grenade" and v.pw is not None and v.pw.held == self.tick:
            v.cause["gv"] = 1  # a gravity well held it (your own view's cause only)
        self._event("kill", x=v.x, y=v.y, tm=v.side, v=v.name, vt=v.side, vid=v.pid,
                    by=by.name if by is not None else None, bt=by.side if by is not None else -1,
                    kid=by.pid if by is not None else None, w=weapon, **({"sl": 1} if slit else {}))
        v.down = DOWN  # FB2: the death spot for DOWN s (inside the Respawn wait), then _tick_skiff puts it in the pen
        v.mx = v.my = 0.0
        if self.dm and by is not None and by is not v and by.kills >= self.kill_limit and not self.result:
            self.result = f"{by.name} won with {by.kills} kills"  # first to the kill limit

    def _drop_flag(self, v):
        """The carried flag goes down where the ship is: a death drop, or F (FB5, 8d570529). PICKUP_DELAY s before
        anyone takes it (its own team returns it at once), home after FLAG_RETURN s untouched."""
        f = self.flags[v.carry]
        v.carry = None
        f.update(state="dropped", x=v.x, y=v.y, pid=None, timer=FLAG_RETURN, wait=PICKUP_DELAY)
        self._event("flag", e="dropped", tm=f["team"], who=v.name, by=v.team)

    def _to_pen(self, v):
        """V5: the dead ship goes to its team's holding pen until the Respawn wait is up (only death puts you in)."""
        spots = self.arena.pens[v.team]
        if not spots:
            return
        x, y = spots[self.rng.randrange(len(spots))]
        v.x, v.y = x + self.rng.uniform(-4, 4), y + self.rng.uniform(-4, 4)
        v.mx = v.my = v.vx = v.vy = 0.0
        v.pen, v.down = True, 0.0
        v.hp = HP  # owner rule 27: a ship in the pen shows an undamaged hull (it gets a fresh one at spawn anyway)

    # ------------------------------------------------------------ power-ups mode (every method here: only when on)
    def _pw_setup(self):
        """The arena's spots (called again when the team count changes it)."""
        wall = self.arena.in_wall
        self.pads = [{"x": x, "y": y, "r": POWER_TOUCH_POST if wall(x, y) else POWER_TOUCH, "kind": None, "at": None}
                     for x, y in POWER_SPOTS.get(self.arena.name, ())]

    def _pw_begin(self):
        """The first ones come POWER_FIRST ticks from now: one at every spot, or with few ships one in all."""
        self._pw_few = len(self.skiffs) <= POWER_FEW
        for p in self.pads[:1] if self._pw_few else self.pads:
            p["at"] = self.tick + POWER_FIRST

    def _pw_deal(self) -> str:
        """From a shuffled bag of the six, one bag for every spot: each comes once before any repeats."""
        if not self._pw_bag:
            self._pw_bag = POWER_IDS[:]
            self._pw_rng.shuffle(self._pw_bag)
        return self._pw_bag.pop()

    def _pw_tick(self):
        """After every ship has moved: what they hold runs on, zones act and age, then pick-ups and refills. What starts
        in tick T is whole after it: "ticks left" counts the moves still to come (PW3)."""
        for s in self.skiffs.values():
            if s.alive:
                self._pw_run(s)
        if self.clouds:
            self._pw_gas()
        for w in self.wells:
            if w["arm"] > 0:
                w["arm"] -= 1
            else:
                w["left"] -= 1
        if self.wells:
            self.wells = [w for w in self.wells if w["left"] > 0]
        for i, p in enumerate(self.pads):
            if p["kind"] is not None:
                near = [(d, s.pid) for s in self.skiffs.values() if s.alive and (d := dist(s.x, s.y, p["x"], p["y"])) <= p["r"]]
                if near:
                    self._pw_take(self.skiffs[min(near)[1]], p, i)
            elif p["at"] is not None and self.tick >= p["at"]:
                p["kind"], p["at"] = self._pw_deal(), None

    def _pw_run(self, s):
        """One tick of a living ship's power-ups."""
        q = s.pw
        q.boost = max(0, q.boost - 1)
        q.off = max(0, q.off - 1)
        if q.armor_t > 0:
            q.armor_t -= 1
            if q.armor_t == 0:
                q.armor = 0
        if q.heal_t > 0:
            q.heal_in = max(0, q.heal_in - 1)
            if q.heal_in == 0 and s.hp < HP:  # whole points, never above a full hull; at a full hull it waits
                s.hp = min(HP, s.hp + 1)
                q.heal -= 1
                q.heal_in = POWER["health"]["every"]
            q.heal_t -= 1
            if q.heal <= 0 or q.heal_t == 0:
                q.heal = q.heal_t = 0
        for k in list(q.timed):
            q.timed[k] -= 1
            if q.timed[k] <= 0:
                self._pw_spent(s, k)

    def _pw_spent(self, s, k):
        """Timed weapon `k` was fired, or its time is up."""
        del s.pw.timed[k]
        if s.special == k:
            self._pw_back(s)

    def _pw_back(self, s):
        """The selected timed weapon is gone: back to the special before it. Presses made with it, waiting here or still
        on their way, are never that special's; nor is a button held on (PW15)."""
        q = s.pw
        s.special = q.back
        s.taps = [tap for tap in s.taps if tap[0] in SPECIALS]
        q.lock, q.mute = self.tick + POWER_HUSH, s.fire2

    def _pw_hush(self, s, msg, waiting):
        """After a packet's presses: forget the new ones while the lock lasts (`waiting`: how many were there before)."""
        if self.tick < s.pw.lock:
            del s.taps[waiting:]
            s.pw.mute = s.pw.mute or s.held2
        if "fire2" in msg and not s.held2:
            s.pw.mute = False

    def _pw_select(self, s, sp):
        """Select a timed weapon: only one it has. Asked for one that has just run out, the presses that follow were meant
        for that one: forgotten too."""
        if sp in s.pw.timed:
            s.special = sp
            s.pw.lock, s.pw.mute = 0, False
        else:
            s.pw.lock = self.tick + POWER_HUSH

    def _pw_lose(self, v):
        """Death takes all of them, and the disabled time too."""
        v.pw.clear()
        if v.special not in SPECIALS:
            self._pw_back(v)

    def _pw_flag(self, s):
        """Owner feedback 4832b484: "if you pick up the enemy flag, you lose all powerups". An EMP's hold on it stays."""
        off = s.pw.off
        self._pw_lose(s)
        s.pw.off = off

    def _pw_take(self, s, p, i):
        """Ship `s` gets what waits at spot `i`; the same one again starts over."""
        kind, q = p["kind"], s.pw
        n = POWER[kind]
        if kind == "speed":
            q.boost = n["time"]
        elif kind == "armor":
            q.armor, q.armor_t = n["hull"], n["time"]
        elif kind == "health":
            q.heal, q.heal_t, q.heal_in = n["hull"], n["time"], 0
        else:
            q.timed[kind] = n["time"]
        # everyone near sees and hears it go; only the taker is told what it was (PW18)
        self._event("pick", x=p["x"], y=p["y"], pid=s.pid)
        self._event("got", to=s.pid, p=kind)
        p["kind"] = None
        nxt = self.pads[(i + 1) % len(self.pads)] if self._pw_few else p
        nxt["at"] = self.tick + (POWER_AGAIN if self._pw_few or len(self.pads) > 1 else POWER_AGAIN_ONE)

    def _pw_armor(self, v, amount) -> float:
        """The armor boost takes what it can; returns what is left for the hull."""
        q = v.pw
        took = min(q.armor, amount)
        q.armor -= took
        if q.armor <= 1e-9:
            q.armor = q.armor_t = 0
        return amount - took

    def _pw_pull(self, s) -> tuple:
        """PW1: this tick's pull (px) on `s` where it is now, by the one nearest pulling well of the other side (equally
        near: the oldest). No line of sight: it presses a ship against a wall, and the wall slide holds it there."""
        best, bd = None, PULL_R * PULL_R
        for w in self.wells:
            if w["arm"] > 0 or w["tm"] == s.side:
                continue
            dx, dy = w["x"] - s.x, w["y"] - s.y
            d2 = dx * dx + dy * dy
            if d2 < bd:
                best, bd = (dx, dy), d2
        if best is None:
            return 0.0, 0.0
        s.pw.held = self.tick
        r = math.sqrt(bd)
        if r < 1e-9:
            return 0.0, 0.0
        k = min((PULL_C - PULL_K * r) * DT, r) / r
        return best[0] * k, best[1] * k

    def _pw_gas(self):
        """PW9: 4 damage to an enemy whose centre is in a cloud with a clear line to its middle, one hit per 6 ticks from
        all clouds together, the oldest first. No event: the view shows the cloud and your own hull."""
        n = POWER["gas"]
        r2 = n["radius"] ** 2
        for s in self.skiffs.values():
            if not s.alive or s.shield > 0 or self.tick < s.pw.gas_at:
                continue
            for c in self.clouds:
                if c["tm"] != s.side and (s.x - c["x"]) ** 2 + (s.y - c["y"]) ** 2 <= r2 and \
                        self.arena.los(c["x"], c["y"], s.x, s.y):
                    s.pw.gas_at = self.tick + n["every"]
                    self.damage(s, n["dmg"], self.skiffs.get(c["o"]), "gas")
                    break
        for c in self.clouds:
            c["left"] -= 1
        self.clouds = [c for c in self.clouds if c["left"] > 0]

    def _pw_shoot(self, s, sp, a, ax, ay):
        """A press of a timed weapon: its one shot, if it still has it."""
        if sp not in s.pw.timed:
            return
        self._pw_spent(s, sp)
        if sp == "emp":
            if s.ai is not None:
                a += self.rng.gauss(0.0, math.radians(BOT_SKILL[self.skill]["err"]))
            self._pw_emp(s, a)
        else:
            self._throw(s, ax, ay, sp)

    def _pw_emp(self, s, a):
        """An EMP shot leaves as a missile does."""
        self._cap(self.emps, s, POWER["emp"]["per_ship"])
        self.pid_seq += 1
        ox, oy = self._muzzle(s, a)
        self._event("emp", pid=s.pid)
        w = {"id": self.pid_seq, "o": s.pid, "tm": s.side, "x": ox, "y": oy, "a": a, "life": SEEKER_LIFE}
        if self._ally_at_muzzle(s, a, ox, oy):
            self._pw_burst(w, ox, oy, None, s)
        else:
            self.emps.append(w)

    def _pw_fly(self, dt):
        if self.emps:
            self.emps = self._fly_straight(self.emps, dt, self._pw_burst)
        if self.cans:
            self.cans = self._fly_lobs(self.cans, dt, self._pw_open)

    def _pw_burst(self, w, x, y, who, _by):
        """An EMP shot met something: the ship it hit and every enemy whose hull is within 64 px in sight is disabled."""
        n = POWER["emp"]
        self._event("emph", x=x, y=y, tm=w["tm"], pid=w["o"])
        for e in self.skiffs.values():
            if not e.alive or e.side == w["tm"]:
                continue
            if e is not who and (dist(x, y, e.x, e.y) - R > n["radius"] or not self.arena.los(x, y, e.x, e.y)):
                continue
            if e.shield > 0:
                self._event("ward", x=e.x, y=e.y, tm=w["tm"], pid=e.pid)
            else:
                e.pw.off = n["off"]

    def _pw_open(self, f, x, y):
        """A canister lands: a cloud or a well, its centre on a whole px that is not inside a wall (PW2)."""
        spots = [(cx, cy) for cx in (math.floor(x), math.ceil(x)) for cy in (math.floor(y), math.ceil(y))
                 if not self.arena.in_wall(cx, cy)] or [(round(x), round(y))]
        cx, cy = min(spots, key=lambda q: dist(*q, x, y))
        kind, n = f["k"], POWER[f["k"]]
        zones = self.clouds if kind == "gas" else self.wells
        mine = [z for z in zones if z["o"] == f["o"]]
        if len(mine) >= n["per_ship"]:
            zones.remove(mine[0])
        if len(zones) >= POWER_ZONES:
            zones.pop(0)
        self.pid_seq += 1
        zones.append({"id": self.pid_seq, "o": f["o"], "tm": f["tm"], "x": cx, "y": cy, "left": n["life"],
                      **({"arm": n["arm"]} if kind == "gravity" else {})})
        self._event("gas" if kind == "gas" else "well", x=cx, y=cy, tm=f["tm"], pid=f["o"])

    # ---- bots in this mode (step 5; fair: only what its own screen shows or showed it, PW22)
    def _pw_bot_look(self, s):
        """What it knows of the spots, from its own screen (BOT_SCREEN) only: what lies there, once it has seen it for
        `react` s; off its screen what it saw last. It never reads a spot's timer: one it saw go, or found empty, it
        counts as empty for the time everyone knows a refill takes."""
        ai, t = s.ai, self.t
        if (self.tick + ai["i"]) % DODGE_THINK:
            return
        know = ai.get("pads")
        if know is None or len(know) != len(self.pads):
            know = ai["pads"] = [{"raw": None, "since": t, "went": False, "kind": None, "t": t, "until": t} for _ in self.pads]
        again = POWER_AGAIN if self._pw_few or len(self.pads) > 1 else POWER_AGAIN_ONE
        hw, hh = BOT_SCREEN
        for p, k in zip(self.pads, know):
            raw = (p["kind"] or "") if abs(p["x"] - s.x) <= hw and abs(p["y"] - s.y) <= hh else None
            if raw != k["raw"]:
                k["raw"], k["since"], k["went"] = raw, t, bool(k["raw"]) and raw == ""
            if raw is not None and t - k["since"] >= BOT_SKILL[self.skill]["react"]:
                k["kind"], k["t"] = raw, t  # "" = empty
                k["until"] = (k["since"] if k["went"] else t) + again / TICK

    def _pw_bot_worth(self, s, i) -> int:
        """What going to spot `i` is worth to this bot, by what it knows: 0 = as far as it knows nothing is there."""
        know = s.ai.get("pads")
        if know is None or know[i]["kind"] is None:
            return POWER_MAYBE  # never seen
        k = know[i]
        if k["kind"]:
            return JOBS["power"][0] if self.t - k["t"] <= BOT_MEMORY else POWER_MAYBE
        return 0 if k["raw"] == "" or self.t < k["until"] else POWER_MAYBE

    def _pw_bot_spot(self, s, i):
        """Where to fly for spot `i`: the spot, or for one inside a wall post the nearest open corner tile round it."""
        ar, x, y = self.arena, self.pads[i]["x"], self.pads[i]["y"]
        if not ar.in_wall(x, y):
            return x, y
        cx, cy = ar.tile(x, y)
        return min((((cx + a + 0.5) * TILE, (cy + b + 0.5) * TILE) for a, b in ((-1, -1), (-1, 1), (1, -1), (1, 1))
                    if ar.passable(cx + a, cy + b)), key=lambda q: dist(s.x, s.y, *q), default=(x, y))

    def _pw_bot_post(self, s):
        """At the corner beside the post its power-up is on: on, straight at the post, until it touches it."""
        kind, i = s.ai["job"] or (None, None)
        if kind == "power" and s.carry is None and self.pads[i]["r"] == POWER_TOUCH_POST:
            dx, dy = self.pads[i]["x"] - s.x, self.pads[i]["y"] - s.y
            d = math.hypot(dx, dy)
            if 1 < d <= TILE * math.sqrt(2) + 6:  # (a corner tile's centre is 45 px from it)
                s.mx, s.my = dx / d, dy / d

    def _pw_bot_lone(self, s, foes):
        """Deathmatch, no jobs: a spot when that is worth more than the nearest fight or looking for one; None: hunt."""
        ai, sk = s.ai, BOT_SKILL[self.skill]
        if self.t >= ai.get("judge", 0.0) or (ai["job"] and self._job_spot(s, foes) is None):
            ai["judge"] = self.t + sk["think"]
            top, best = JOBS["hunt"][0], None
            if foes and s.pw.off <= 0:
                near = min(dist(s.x, s.y, e.x, e.y) for e in foes)
                top = max(top, JOBS["fight"][0] - near / TILE + 10 * any(s.charges.values()))
            for i, p in enumerate(self.pads):
                worth = self._pw_bot_worth(s, i)
                v = worth - dist(s.x, s.y, p["x"], p["y"]) / TILE + JOB_STICK * (ai["job"] == ("power", i))
                if worth and v + self.rng.gauss(0, sk["slip"]) > top:
                    top, best = v, ("power", i)
            ai["job"] = best
        return self._pw_bot_spot(s, ai["job"][1]) if ai["job"] else None

    def _pw_bot_away(self, s, e):
        """Disabled, with an enemy in sight and nothing else to do: keep away from it."""
        d = max(1.0, dist(s.x, s.y, e.x, e.y))
        return (clamp(s.x + (s.x - e.x) / d * 6 * TILE, TILE, self.arena.w - TILE),
                clamp(s.y + (s.y - e.y) / d * 6 * TILE, TILE, self.arena.h - TILE))

    def _pw_bot_zones(self, s):
        """Out of enemy gas and wells, and round them. Each one `reflex` s after its edge came on the bot's screen, and only
        the share `dodge` of them (drawn once each), as with shots. The way is decided at most every BOT_THINK ticks."""
        ai = s.ai
        if not self.clouds and not self.wells:
            ai["zones"] = ai["flee"] = None
            return
        if (self.tick + ai["i"]) % DODGE_THINK == 0:
            sk, old, seen = BOT_SKILL[self.skill], ai.get("zones") or {}, {}
            for lst, r in ((self.clouds, POWER["gas"]["radius"]), (self.wells, PULL_R)):
                for z in lst:
                    if abs(z["x"] - s.x) <= BOT_SCREEN[0] + r and abs(z["y"] - s.y) <= BOT_SCREEN[1] + r:
                        seen[z["id"]] = old.get(z["id"]) or (self.t, math.inf if z["tm"] == s.side or
                                                             self.rng.random() >= sk["dodge"] else self.t + sk["reflex"])
            ai["zones"] = seen
        out = ai.get("flee")
        if out is None or self.tick >= out[0]:
            due = {i for i, (_t, at) in (ai.get("zones") or {}).items() if self.t >= at}
            way = self._pw_bot_way(s, due) if due and s.shield <= 0 else None
            ai["flee"] = out = (self.tick + BOT_THINK, way)
        if out[1] is not None:
            inside, mx, my = out[1]
            d = ai.get("dodge")
            if inside or d is None or self.t >= d[0]:
                s.mx, s.my = mx, my

    def _pw_bot_way(self, s, due):
        """(inside, mx, my) for the zones in `due`, or None when none of them is in the way. In a well: outward, as straight
        as the walls let it. In gas: the shortest open way out. Outside: round the edge, or wait there."""
        ar = self.arena
        zones = [(dist(s.x, s.y, z["x"], z["y"]), z["id"], z, r, w) for lst, r, w in
                 ((self.wells, PULL_R, True), (self.clouds, POWER["gas"]["radius"], False)) for z in lst if z["id"] in due]
        zones.sort(key=lambda q: (not q[4], q[0], q[1]))  # a well first: it decides whether anything else can be left
        for d, _i, z, r, well in zones:
            r += 4
            if d >= r or not well and not ar.los(z["x"], z["y"], s.x, s.y):
                continue
            a = math.atan2(s.y - z["y"], s.x - z["x"]) if d > 1 else math.atan2(s.my, s.mx) if s.mx or s.my else s.hd
            ways = []
            for k in range(-2, 3) if well else range(-3, 5):
                b = k * math.pi / 4
                ways.append((max(4.0, math.sqrt(max(0.0, r * r - (d * math.sin(b)) ** 2)) - d * math.cos(b)), abs(k), k))
            for far, _k, k in sorted(ways):
                ux, uy = math.cos(a + k * math.pi / 4), math.sin(a + k * math.pi / 4)
                if ar.hull_line(s.x, s.y, s.x + ux * far, s.y + uy * far):
                    return True, ux, uy
            return True, math.cos(a), math.sin(a)
        if not s.mx and not s.my:
            return None
        goal = s.ai["goal"]
        for d, i, z, r, well in sorted(zones, key=lambda q: q[:2]):
            r += R
            dx, dy = z["x"] - s.x, z["y"] - s.y
            along = clamp(dx * s.mx + dy * s.my, 0.0, POWER_AVOID)
            px, py = s.x + s.mx * along, s.y + s.my * along
            if along <= 0 or d < 1 or dist(px, py, z["x"], z["y"]) >= r or not well and not ar.los(z["x"], z["y"], px, py):
                continue
            if goal is None or dist(*goal, z["x"], z["y"]) > r:
                was = s.ai.get("round")  # keeps to one side of a zone
                side = was[1] if was is not None and was[0] == i else 1 if dx * s.my - dy * s.mx >= 0 else -1
                for k in (side, -side):
                    ux, uy = -dy / d * k - 0.2 * dx / d, dx / d * k - 0.2 * dy / d
                    m = math.hypot(ux, uy)
                    if ar.hull_line(s.x, s.y, s.x + ux / m * TILE, s.y + uy / m * TILE):
                        s.ai["round"] = (i, k)
                        return False, ux / m, uy / m
            return False, 0.0, 0.0
        return None

    def _pw_bot_spare(self, s, x, y) -> bool:
        """Easy bots never follow a well with a grenade: would one thrown at (x, y) pass or land in a well of their side, or
        in one whose canister is on its way?"""
        if self.skill != "easy":
            return False
        dx, dy = x - s.x, y - s.y
        d2 = dx * dx + dy * dy
        for wx, wy in [(w["x"], w["y"]) for w in self.wells if w["tm"] == s.side] + \
                [(f["tx"], f["ty"]) for f in self.cans if f["k"] == "gravity" and f["tm"] == s.side]:
            k = clamp(((wx - s.x) * dx + (wy - s.y) * dy) / d2, 0.0, 1.0) if d2 else 0.0
            if dist(s.x + dx * k, s.y + dy * k, wx, wy) <= PULL_R + TILE:
                return True
        return False

    def _pw_bot_use(self, s, foes):
        """Its timed weapons, and a grenade into a well, with the `swap`, `again` and aim error of its other specials. None:
        nothing for them to do; "": it is still changing to one; else what it fires now."""
        plan, ai = self._pw_bot_plan(s, foes), s.ai
        if plan is None:
            return "" if s.special in s.pw.timed and self.t < ai.get("ready", 0.0) else None
        sp, x, y = plan
        if s.special != sp and self.t < ai.get("swap", 0.0):
            return None  # changing to another one
        if not (self._bot_select(s, sp) if sp == "grenade" else self._pw_bot_select(s, sp)):
            return ""
        s.ax, s.ay = x, y
        if sp != "grenade":
            s.taps.append((sp, None, x, y))  # a press: one shot
        return sp

    def _pw_bot_select(self, s, sp) -> bool:
        """`_bot_select` for a timed weapon: it takes `swap` s too, and what it had selected comes back when this runs out."""
        ai = s.ai
        if s.special != sp:
            if s.special in SPECIALS:
                s.pw.back = s.special
            self._pw_select(s, sp)
            ai["picked"], ai["swap"] = None, self.t + BOT_SKILL[self.skill]["swap"]
            ai["ready"] = ai["swap"] + POWER_READY
        return self.t >= ai.get("swap", 0.0)

    def _pw_bot_arm(self, s):
        """Nobody to shoot at: it gets a loaded timed weapon ready for the next enemy, as a player would."""
        sp = next((k for k in ("gravity", "emp", "gas") if k in s.pw.timed), None)
        if sp is not None and s.pw.off <= 0 and self.t >= s.ai.get("swap", 0.0):
            self._pw_bot_select(s, sp)
            s.ai["ready"] = max(s.ai.get("ready", 0.0), self.t + BOT_SKILL[self.skill]["react"] + 2 * POWER_READY)

    def _pw_bot_plan(self, s, foes):
        """(weapon, x, y) for what is worth it now, or None. `foes`: the enemies it sees that no spawn shield protects; each
        counts once it has seen it for `react` s, and so does a well."""
        ai, q, react = s.ai, s.pw, BOT_SKILL[self.skill]["react"]
        if self.t < ai.get("again", 0.0):
            return None
        have = set(q.timed)
        ours = [w for w in self.wells if w["tm"] == s.side]
        if not have and not ours:
            return None
        foes = [e for e in foes if self.t - ai["first"].get(e.pid, self.t) >= react]
        lo, hi = POWER_LOB
        lob = lambda x, y: lo <= dist(s.x, s.y, x, y) <= hi  # noqa: E731
        aim = lambda e, v: self.bot_aim(s, e.x, e.y, e.vx, e.vy, v)  # noqa: E731
        inside = lambda zones, r, x, y: any(dist(z["x"], z["y"], x, y) <= r for z in zones)  # noqa: E731
        gassed = [c for c in self.clouds if c["tm"] == s.side]
        known = ai.get("zones") or {}
        for w in ours:  # enemies held in a well of its side
            x, y = w["x"], w["y"]
            if w["id"] not in known or self.t - known[w["id"]][0] < react or not lob(x, y) or \
                    not any(dist(e.x, e.y, x, y) <= PULL_R for e in foes):
                continue
            lands = dist(s.x, s.y, x, y) / GRENADE["speed"] * TICK - w["arm"]  # ticks of its pull from now until a throw lands
            if lands > w["left"]:
                continue
            if "gas" in have and not inside(gassed, POWER["gas"]["radius"], x, y):
                return "gas", x, y
            if self.skill != "easy" and s.charges["grenade"] > 0 and s.gap["grenade"] <= 0 and \
                    POWER["gravity"]["life"] - w["left"] + lands >= POWER_BALL:
                return "grenade", x, y
        lone = None
        if "gravity" in have:
            n, _d, _pid, e = max(((sum(dist(o.x, o.y, e.x, e.y) <= PULL_R for o in foes), -dist(s.x, s.y, e.x, e.y), e.pid, e)
                                  for e in foes if lob(e.x, e.y) and not inside(ours, PULL_R, e.x, e.y)),
                                 default=(0, 0, "", None))
            if n >= 2:
                return "gravity", *aim(e, GRENADE["speed"])
            lone = e
        if "emp" in have:
            for e in sorted(foes, key=lambda e: (e.carry is None, dist(s.x, s.y, e.x, e.y))):
                if e.pw.off <= 0 and dist(s.x, s.y, e.x, e.y) <= 6 * TILE and self.line_of_fire(s, e.x, e.y) and \
                        not self._bot_ally_ahead(s, e.x, e.y):
                    return "emp", *aim(e, POWER["emp"]["speed"])
        if "gas" in have:
            for e in sorted(foes, key=lambda e: e.carry is None):  # one use: at anyone, a flag carrier first
                if lob(e.x, e.y) and not inside(gassed, POWER["gas"]["radius"], e.x, e.y):
                    return "gas", *aim(e, GRENADE["speed"])
        return None if lone is None else ("gravity", *aim(lone, GRENADE["speed"]))

    def _pw_view(self, out, me, box, near, dot):
        """PW17-PW21: the mode's part of one view (`box` None: a watcher, who sees everything).
        pw  waiting power-ups: [spot, id] with the spot on their screen, [spot] inside the minimap's range
        em  EMP shots [id, x, y, angle, side]; cn canisters [id, x, y, vx, vy, side, landing x, y, 0 gas / 1 gravity]
        gz  clouds [id, x, y, side, ticks left]; gw wells [id, x, y, side, ticks of warning, ticks of pull]
        me.pw  your own, only what you have: b boost ticks, a [armor, ticks], h [points to give, ticks],
               w [[id, 1, 0, ticks], ...], ds disabled ticks, sh ticks your spawn shield still keeps wells off"""
        cx, cy, fw, fh = box[:4] if box is not None else (0, 0, math.inf, math.inf)

        def seen(x, y, r=0):
            grow = max(0, r - VIEW_MARGIN)  # a zone counts by its edge (PW20): fw, fh hold VIEW_MARGIN already
            return abs(x - cx) <= fw + grow and abs(y - cy) <= fh + grow
        out["pw"] = [[i, POWER_IDS.index(p["kind"])] if seen(p["x"], p["y"]) else [i] for i, p in enumerate(self.pads)
                     if p["kind"] is not None and (seen(p["x"], p["y"]) or near(p["x"], p["y"]))]
        em, cn = out["em"], out["cn"] = [], []
        for w in self.emps:
            if seen(w["x"], w["y"]):
                em.append([w["id"], round(w["x"]), round(w["y"]), round(w["a"], 2), w["tm"]])
            elif near(w["x"], w["y"]):
                out["d"].append(dot(DOT_MISSILE, w["tm"], w["x"], w["y"]))
        for f in self.cans:
            if seen(f["x"], f["y"]):
                cn.append([f["id"], round(f["x"]), round(f["y"]), round(f["vx"]), round(f["vy"]), f["tm"],
                           round(f["tx"]), round(f["ty"]), int(f["k"] == "gravity")])
            elif near(f["x"], f["y"]):
                out["d"].append(dot(DOT_GRENADE, f["tm"], f["x"], f["y"]))
        gas, pull = POWER["gas"]["radius"], POWER["gravity"]["radius"]
        out["gz"] = [[c["id"], c["x"], c["y"], c["tm"], c["left"]] for c in self.clouds if seen(c["x"], c["y"], gas)]
        out["gw"] = [[w["id"], w["x"], w["y"], w["tm"], w["arm"], w["left"]] for w in self.wells
                     if seen(w["x"], w["y"], pull)]
        if me is None:
            return
        q, m = me.pw, {}
        if q.boost:
            m["b"] = q.boost
        if q.armor > 0:
            m["a"] = [math.ceil(q.armor), q.armor_t]
        if q.heal:
            m["h"] = [q.heal, q.heal_t]
        if q.timed:
            m["w"] = [[POWER_IDS.index(k), 1, 0, left] for k, left in q.timed.items()]  # (1, 0: shots, refill)
        if q.off:
            m["ds"] = q.off
        if me.alive and me.shield > 0:
            m["sh"] = max(0, round(me.shield * TICK) - 1)
        out["me"]["pw"] = m

    # ------------------------------------------------------------ banners (Flintlock rules)
    def stand_of(self, t):
        """A banner's stand: a team's, or (t == NEUTRAL_TEAM) the neutral one."""
        return self.arena.neutral if self._neutral(t) else self.arena.stand[t]

    def _flag_at_home(self, t):
        x, y = self.stand_of(t)
        return {"team": t, "state": "home", "x": x, "y": y, "pid": None, "timer": 0.0, "wait": 0.0}

    def _home(self, f):
        x, y = self.stand_of(f["team"])
        f.update(state="home", x=x, y=y, pid=None, timer=0.0, wait=0.0)

    def _flags(self, dt):
        for f in self.flags:
            if f["state"] == "dropped":
                f["wait"] = max(0.0, f["wait"] - dt)
                if self._neutral(f["team"]):
                    continue  # the neutral banner never goes home on its own
                f["timer"] -= dt
                if f["timer"] <= 0:
                    self._home(f)
                    self._event("flag", e="returned", tm=f["team"], who=None)
            elif f["state"] == "gone":  # a captured neutral banner: back on its stand after NEUTRAL_RESPAWN
                f["timer"] -= dt
                if f["timer"] <= 0:
                    self._home(f)
                    self._event("flag", e="back", tm=f["team"], who=None)
            elif f["state"] == "carried":
                c = self.skiffs.get(f["pid"])
                if c is None or not c.alive or c.carry != f["team"]:
                    self._home(f)
                else:
                    f["x"], f["y"] = c.x, c.y
        for s in self.skiffs.values():
            if not s.alive:
                continue
            for f in self.flags:
                if f["state"] not in ("home", "dropped") or dist(s.x, s.y, f["x"], f["y"]) > FLAG_TOUCH:
                    continue
                if f["team"] != s.team and s.carry is None and (f["state"] == "home" or f["wait"] <= 0):
                    f.update(state="carried", pid=s.pid, by=s.team)
                    s.carry = f["team"]
                    if s.pw is not None:
                        self._pw_flag(s)
                    self._event("flag", e="taken", tm=f["team"], who=s.name, pid=s.pid, by=s.team)
                elif f["team"] == s.team and f["state"] == "dropped":
                    self._home(f)
                    s.returns += 1
                    self._event("flag", e="returned", tm=f["team"], who=s.name, by=s.team)
            # owner feedback 3e65ed4f: "you shouldn't be able to score if you dont have your own flag"; a carrier waiting
            # at its stand scores as its flag comes home
            if s.carry is not None and self.flags[s.team]["state"] == "home" and \
                    dist(s.x, s.y, *self.arena.stand[s.team]) <= CAPTURE_R:
                self._capture(s)

    def _capture(self, s):
        f = self.flags[s.carry]
        s.carry = None
        s.caps += 1
        self.score[s.team] += 1
        if self._neutral(f["team"]):  # scores 1, then is gone for NEUTRAL_RESPAWN s
            f.update(state="gone", pid=None, timer=NEUTRAL_RESPAWN, wait=0.0)
            f["x"], f["y"] = self.arena.neutral
        else:
            self.lost[f["team"]][s.team] += 1  # the end board's "flags lost to" (step 9)
            self._home(f)
        self._event("flag", e="captured", tm=f["team"], who=s.name, by=s.team)  # no early end (owner rule 26)

    def carrier_hint(self, s, kind: str) -> bool:
        """A one-line hint, at most once per match per player, when a carrier rule blocks you ("portal": carriers
        can't use portal stones, "current": a carrier can't climb a ley current)."""
        if kind in s.hinted or s.ai is not None:
            return False
        s.hinted.add(kind)
        self._event("msg", to=s.pid, m=kind)  # v2 step 6: shown on the HUD's message line
        return True

    # ------------------------------------------------------------ rune obelisks (Switches mode)
    def _count(self) -> int:
        """Switches at the clock: the board's held counts, fresh; their difference."""
        self.score = self._held()
        return self.score[0] - self.score[1]

    def _held(self) -> list:
        """Switches: how many switches each team owns."""
        return [sum(1 for o in self.obelisks if o["own"] == t) for t in (0, 1)]

    def _obelisks(self, dt):
        """Claim: a team's ship within 1 tile for 1.0 s with no enemy within 2 tiles (Rules). Ships come from the
        tick's hit grid (O(switches x ships in radius), OW7). Holding every switch starts the hold-time countdown; a
        claim by the other team resets it (not pauses); it running out wins (Switches brief)."""
        grid = self._hit_grid if self._hit_tick == self.tick and self._hit_grid is not None else self._buckets()
        for ob in self.obelisks:
            near, guard = {}, set()
            cx, cy = int(ob["x"] // HIT_CELL), int(ob["y"] // HIT_CELL)
            for gx in (cx - 1, cx, cx + 1):
                for gy in (cy - 1, cy, cy + 1):
                    for s in grid.get((gx, gy), ()):
                        if not s.alive:
                            continue
                        d = dist(s.x, s.y, ob["x"], ob["y"])
                        if d <= OBELISK_GUARD:
                            guard.add(s.team)
                            if d <= OBELISK_R:
                                near.setdefault(s.team, []).append(s)
            t = next(iter(near)) if len(near) == 1 else -1
            if t < 0 or t == ob["own"] or (guard - {t}):
                ob["hold"], ob["by"] = 0.0, -1
                continue
            if ob["by"] != t:
                ob["hold"], ob["by"] = 0.0, t
            ob["hold"] += dt
            if ob["hold"] >= OBELISK_CLAIM - 1e-9:
                ob["own"], ob["hold"], ob["by"] = t, 0.0, -1
                for s in near[t]:
                    s.claims += 1
                stop = self.hold_team >= 0 and self.hold_team != t
                self._event("obelisk", x=ob["x"], y=ob["y"], tm=t, nm=ob["nm"], stop=stop)
        self.score = self._held()  # the board: switches held
        owners = {ob["own"] for ob in self.obelisks}
        if len(owners) != 1 or -1 in owners:
            self.hold_team, self.hold_left = -1, 0.0  # reset: re-holding all needs a full T again
            return
        t = next(iter(owners))
        if self.hold_team != t:
            self.hold_team, self.hold_left = t, float(self.hold_need)
            self._event("hold", tm=t, T=self.hold_need)
            return
        self.hold_left -= dt
        if self.hold_left <= 1e-6:
            self.hold_left = 0.0
            self.winner = t
            self.result = f"{TEAM_NAMES[t]} held all {len(self.obelisks)} switches"

    # ------------------------------------------------------------ bot perception (T2) and events
    def _sight(self):
        """The bots' perception table for this view tick: pid -> set of enemy pids on that skiff's screen (BOT_SCREEN
        around it; walls hide nothing: no fog). Symmetric, one box test per enemy pair (<= 36 at 6 v 6), computed once
        per view tick and shared by every bot (T2)."""
        if self._sight_at == self.tick:
            return self._sight_tab
        tab = {pid: set() for pid in self.skiffs}
        alive = [s for s in self.skiffs.values() if s.alive]
        hw, hh = BOT_SCREEN
        for i, a in enumerate(alive):
            for b in alive[i + 1:]:
                if a.side == b.side:
                    continue
                self.sight_tests += 1
                if abs(a.x - b.x) <= hw and abs(a.y - b.y) <= hh:
                    tab[a.pid].add(b.pid)
                    tab[b.pid].add(a.pid)
        self._sight_tab, self._sight_at = tab, self.tick
        return tab

    def line_of_fire(self, s, x, y) -> bool:
        """No wall between skiff `s` and (x, y) for a shot (the DDA raycast, shot mask): bots fire only along a clear
        line, through a firing slit its way and never against it (rule 41; laser, ricochet, missile). Sight (los) is
        not changed."""
        return self.arena.ray(s.x, s.y, x, y, True) is None

    def _event(self, k, x=None, y=None, tm=None, to=None, **data):
        """An event for the views (sounds, flashes, news). `to`: only that player gets it (a hint)."""
        self.ev_id += 1
        e = {"k": k, **{kk: (round(v, 2) if isinstance(v, float) else v) for kk, v in data.items()}}
        if x is not None:
            e["x"], e["y"] = round(x), round(y)
        if tm is not None:
            e["tm"] = tm
        self.events.append((self.ev_id, self.tick, e, to))

    def view_boxes(self, me):
        """Owner rules 22-23: (cx, cy, half width, half height) of the recipient's screen and (same centre) its half
        extents grown by VIEW_MARGIN (full data) and doubled (the influence box: minimap dots). Centred on their ship
        (in the pen: where it waits there); a spectator (no ship) gets the arena's centre at 16:9."""
        asp = me.aspect if me is not None else ASPECT_DEFAULT
        hw, hh = math.sqrt(VIEW_AREA * asp) / 2, math.sqrt(VIEW_AREA / asp) / 2
        cx, cy = (me.x, me.y) if me is not None else (self.arena.w / 2, self.arena.h / 2)
        return cx, cy, hw + VIEW_MARGIN, hh + VIEW_MARGIN, 2 * hw, 2 * hh

    def _events_for(self, me, since, box=None):
        """The events since this socket's last view (`since` = its last `bv`; a new socket starts from now). With `box`
        (view_boxes) only what the recipient may know (owner rule 22): an event at a spot past their full-data box is
        dropped (news keeps its text, loses the spot); a ship's sound (`pid`) only while that ship is in the box."""
        if since is None:
            return []
        out = []
        for eid, _tick, e, to in self.events:
            if eid <= since or not (to is None or (me is not None and to == me.pid)):
                continue
            if box is not None and not (me is not None and e["k"] == "portal" and e.get("pid") == me.pid):  # your own jump
                cx, cy, fw, fh = box[:4]
                news = e["k"] in NEWS_EVENTS
                seen = "x" in e and abs(e["x"] - cx) <= fw and abs(e["y"] - cy) <= fh  # its spot is on screen
                if "x" in e and not seen:
                    if not news:
                        continue
                    e = {k: v for k, v in e.items() if k not in ("x", "y")}
                if "tx" in e and not (abs(e["tx"] - cx) <= fw and abs(e["ty"] - cy) <= fh):
                    e = {k: v for k, v in e.items() if k not in ("tx", "ty")}  # a portal exit off screen (CTO fix 2)
                pid = e.get("pid")
                if pid is not None and not seen and (me is None or pid != me.pid):  # a sound or news without a spot
                    o = self.skiffs.get(pid)
                    if o is None or not (abs(o.x - cx) <= fw and abs(o.y - cy) <= fh):
                        if not news:
                            continue
                        # news about someone off screen: the text only (CTO fix 4)
                        e = {k: v for k, v in e.items() if k not in ("pid", "x", "y", "tx", "ty")}
            if e["k"] == "kill":
                e = {**e, "i": eid}  # FB6: the kill feed dedupes by event id (a kill seen in two views is one row)
            out.append(e)
        return out

    # ------------------------------------------------------------ views
    def view(self, pid, since=None):
        """What `pid` may see. A watcher (no ship: stood in the lobby, or arrived late) sees the whole map (owner
        2026-12-13: "watchers can see the entire map"): every ship, shot and flag at full detail, every event."""
        me = self.skiffs.get(pid)
        tv = self._side_view(me)
        box = self.view_boxes(me)
        cx, cy, fw, fh, iw, ih = box
        if me is None:
            box = None
            full = lambda x, y: True  # noqa: E731
        else:
            full = lambda x, y: abs(x - cx) <= fw and abs(y - cy) <= fh  # noqa: E731
        near = lambda x, y: abs(x - cx) <= iw and abs(y - cy) <= ih  # noqa: E731
        dot = lambda kind, tm, x, y: [kind, tm, int(x // TILE), int(y // TILE)]  # noqa: E731 (no hull/energy/velocity)
        dots = []
        skiffs = []
        for s in self.skiffs.values():
            if not s.alive and not s.pen:
                continue
            if s is not me and not full(s.x, s.y):  # owner rules 22-23: off screen, a minimap dot at most
                if near(s.x, s.y):
                    dots.append(dot(DOT_SHIP, s.side, s.x, s.y))
                continue
            # no aim angle (owner 2026-12-13: "do not give aim queues ... that other players would see")
            p = {"id": s.pid, "tm": s.side, "x": round(s.x), "y": round(s.y), "vx": round(s.vx), "vy": round(s.vy),
                 "hd": round(s.hd, 2)}
            if s is me:
                p["hp"] = s.hp
            else:  # others: a 0-4 level only (CTO fix 3: no exact hull to read off the wire)
                p["hl"] = max(0, min(HP_LEVELS, s.hp * HP_LEVELS // HP))
            if s.shield > 0:
                p["sh"] = 1
            if s.carry is not None:
                p["fl"] = s.carry
            if s.pen:
                p["pn"] = 1  # waiting in the holding pen (V5)
            if s.pw is not None:  # PW18: what anyone can see on a ship, no more
                if s.pw.armor > 0:
                    p["ar"] = 1
                if s.pw.off > 0:
                    p["ds"] = 1
            skiffs.append(p)
        mine_pid = me.pid if me is not None else None
        bolts = [[b["id"], round(b["x"]), round(b["y"]), round(b["vx"]), round(b["vy"]), b["tm"]]
                 + ([b.get("q", 0)] if b["o"] == mine_pid and BOLT_LIFE - b["life"] < Q_AGE else [])
                 for b in self.bolts if full(b["x"], b["y"])]  # your own new ones carry their seq (V4; N2: only young)
        rics = [[p["id"], round(p["x"]), round(p["y"]), round(p["vx"]), round(p["vy"]), p["tm"]] for p in self.rics
                if full(p["x"], p["y"])]
        wisps, flasks = [], []
        for w in self.wisps:
            if full(w["x"], w["y"]):
                wisps.append([w["id"], round(w["x"]), round(w["y"]), round(w["a"], 2), w["tm"]])
            elif near(w["x"], w["y"]):
                dots.append(dot(DOT_MISSILE, w["tm"], w["x"], w["y"]))
        for f in self.flasks:
            if full(f["x"], f["y"]):
                # + its landing point: the client never draws it past there (owner 2026-12-13: "snapping back")
                flasks.append([f["id"], round(f["x"]), round(f["y"]), round(f["vx"]), round(f["vy"]), f["tm"],
                               round(f["tx"]), round(f["ty"])])
            elif near(f["x"], f["y"]):
                dots.append(dot(DOT_GRENADE, f["tm"], f["x"], f["y"]))
        flags = []
        for f in self.flags:  # the stand state is global; a flag away from home shows only where you could see it
            row = {"tm": f["team"], "st": f["state"], "w": round(f["wait"], 1)}
            if f["state"] == "home" or full(f["x"], f["y"]):
                row["x"], row["y"] = round(f["x"]), round(f["y"])
            elif near(f["x"], f["y"]):
                dots.append(dot(DOT_FLAG, f["team"], f["x"], f["y"]))
            flags.append(row)
        out = {
            "t": math.ceil(self.time_left), "score": self.score,
            "s": skiffs, "b": bolts, "r": rics, "w": wisps, "g": flasks, "d": dots, "fl": flags,
            **({"ob": [[o["own"], o["by"], round(o["hold"], 1)] for o in self.obelisks]} if self.obelisks else {}),
            # Switches: the hold countdown while one team holds every switch, [team, seconds left]
            **({"ht": [self.hold_team, round(self.hold_left, 1)]} if self.hold_team >= 0 else {}),
            # "c": captures, or in Switches the claims (the board's first number)
            "board": [{"id": s.pid, "n": s.name, "tm": s.side, "k": s.kills, "d": s.deaths,
                       "c": s.claims if self.sw else s.caps} for s in self.skiffs.values()],
            "ev": self._events_for(me, since, box),
            "bv": self.ev_id,
        }
        if me is not None:
            m = {"id": me.pid, "tm": me.side, "alive": me.alive, "rs": round(max(0.0, me.respawn), 1),
                 "hp": me.hp, "mana": int(me.mana), "k": me.kills, "d": me.deaths, "c": me.caps,
                 "fl": -1 if me.carry is None else me.carry, "seq": me.seq, "vx": round(me.vx, 1),
                 "vy": round(me.vy, 1), "x": round(me.x, 1), "y": round(me.y, 1), "base": self.in_base(me),
                 "sh": round(me.shield, 1), "sp": me.special,
                 # per special in SPECIAL_IDS order: charges and the refill bar (0..1) toward the next one
                 "ch": [me.charges[k] for k in SPECIAL_IDS],
                 "rf": [round(me.refill[k] / SPECIALS[k]["regen"], 2) for k in SPECIAL_IDS]}
            if not me.alive and me.cause:
                m["cause"] = me.cause
            if me.down > 0:
                m["dn"] = 1  # FB2: down at the death spot (x, y above); your own view only
            out["me"] = m
        if self.power:
            self._pw_view(out, me, box, near, dot)
        if tv is not None:
            self._remap(out, tv, me)
        return out

    def _side_view(self, me):
        """Deathmatch: the side -> shown colour map for one viewer (None in the team modes, where side = team): you
        are 0 and everyone else 1 (every other ship is your enemy); a watcher sees each ship in its pen team's dye."""
        if not self.dm:
            return None
        if me is not None:
            return lambda t: t if t < 0 else (0 if t == me.side else 1)
        dye = {s.side: s.team for s in self.skiffs.values()}
        return lambda t: t if t < 0 else dye.get(t, t % 2)

    def _remap(self, out, tv, me):
        """Deathmatch: every side in a view shown as tv(side); the score is [your kills, the best of the rest]."""
        for p in out["s"]:
            p["tm"] = tv(p["tm"])
        for row in out["board"]:
            row["tm"] = tv(row["tm"])
        for d in out["d"]:
            d[1] = tv(d[1])
        for key, i in (("b", 5), ("r", 5), ("w", 4), ("g", 5), ("em", 4), ("cn", 5), ("gz", 3), ("gw", 3)):
            for row in out.get(key, ()):
                row[i] = tv(row[i])
        out["ev"] = [{**e, **{k: tv(e[k]) for k in ("tm", "vt", "bt") if isinstance(e.get(k), int)}} for e in out["ev"]]
        ks = sorted(((s.kills, s is me) for s in self.skiffs.values()), reverse=True)
        mine = me.kills if me is not None else (ks[0][0] if ks else 0)
        rest = [k for k, is_me in ks if not is_me]
        out["score"] = [mine, rest[1] if me is None and len(rest) > 1 else (rest[0] if rest and me is not None else 0)]
        out["kl"] = self.kill_limit
        if "me" in out:
            out["me"]["tm"] = 0
            c = out["me"].get("cause")
            if c:
                out["me"]["cause"] = {**c, "bt": tv(c["bt"])}

    def static(self):
        """Sent once per connection (N1): the arena and the fixed numbers. Never in the per-tick view."""
        ar = self.arena
        return {"arena": ar.name, "blurb": ARENAS[ar.name]["blurb"], "tile": TILE, "grid": ar.grid, "w": ar.w,
                "h": ar.h, "stands": [[round(x), round(y)] for x, y in ar.stand], "base_zone": BASE_ZONE,
                "capture_r": CAPTURE_R, "screen": list(BOT_SCREEN), "teams": list(TEAM_NAMES[:self.nteams]), "phys": SKIMMER_PHYS,
                "mana_max": MANA_MAX, "bolt_mana": BOLT["mana"], "bolt_cd": BOLT["cd"], "bolt_speed": BOLT["speed"], "shot_marks": 1, "hp": HP, "respawn": self.settings["respawn_wait"],
                "causes": self.causes, "skill": self.skill, "specials": SPECIALS,
                "special_ids": SPECIAL_IDS, "ric_speed": RICOCHET["speed"], "seeker_speed": SEEKER["speed"],
                "grenade_speed": GRENADE["speed"], "mode": self.mode, "kill_limit": self.kill_limit,
                "neutral": [round(v) for v in ar.neutral] if self.has_neutral else None,
                "obelisks": [[round(o["x"]), round(o["y"])] for o in self.obelisks], "portal_cd": PORTAL_CD,
                **({"hold_t": self.hold_need, "switch_names": [o["nm"] for o in self.obelisks]} if self.obelisks else {}),
                # power-ups mode: the spots [x, y, touch radius] px, the ids the views number, and their numbers
                **({"pw": {"spots": [[p["x"], p["y"], p["r"]] for p in self.pads], "ids": POWER_IDS, "n": POWER}}
                   if self.power else {})}

    # ------------------------------------------------------------ end of game
    def summary(self):
        """The end board: per player captures, returns, kills (and kills per weapon), deaths. Only after the end."""
        if not self.result:
            return None
        if self.dm:
            return self._dm_summary()
        won = self.winner
        top = max(self.score) if self.score else 0
        order = sorted(range(self.nteams), key=lambda t: (t != won, -self.score[t], t))  # the winner, then by score
        teams = []
        for t in order:
            rows = []
            for s in self.skiffs.values():
                if s.team != t:
                    continue
                row = {"n": s.name, "bot": s.ai is not None, "c": s.caps, "r": s.returns, "k": s.kills,
                       "d": s.deaths, "acc": round(100 * s.hits / s.shots) if s.shots else 0}
                for w in self.weapons:
                    row["k_" + w] = s.kills_by.get(w, 0)
                rows.append(row)
                if self.sw:
                    row["cl"] = s.claims
            rows.sort(key=lambda r: (-r.get("cl", r["c"]), -r["k"]))
            note = f"{self.score[t]} switches held" if self.sw else f"{self.score[t]} captures"
            if self.nteams > 2:  # step 9: who robbed this team (which side to fort up next time)
                by = [f"{TEAM_NAMES[k]} {self.lost[t][k]}" for k in range(self.nteams) if self.lost[t][k]]
                note += f" · flags lost to {', '.join(by)}" if by else " · no flags lost"
            draw = won is None and (self.nteams == 2 or self.score[t] == top)
            teams.append({"name": TEAM_NAMES[t], "won": won == t, "draw": draw, "note": note, "players": rows})
        # Switches: claims and kills per player (no flags: no captures or returns)
        cols = [["cl", "Claims"], ["k", "Kills"], ["d", "Deaths"]] if self.sw else \
            [["c", "Captures"], ["r", "Returns"], ["k", "Kills"], ["d", "Deaths"]]
        cols += [["k_" + w, f"{self.causes[w]['name'].capitalize()} kills"] for w in self.weapons]
        cols += [["acc", "Bolt accuracy %"]]
        return {"teams": teams, "cols": cols}

    def _dm_summary(self):
        """Deathmatch's end board: one list, most kills first (the winner on top)."""
        rows = []
        for s in self.skiffs.values():
            row = {"n": s.name, "bot": s.ai is not None, "k": s.kills, "d": s.deaths,
                   "acc": round(100 * s.hits / s.shots) if s.shots else 0}
            for w in self.weapons:
                row["k_" + w] = s.kills_by.get(w, 0)
            rows.append(row)
        rows.sort(key=lambda r: (-r["k"], r["d"]))
        draw = self.result.startswith("Draw")
        cols = [["k", "Kills"], ["d", "Deaths"]] + [["k_" + w, f"{self.causes[w]['name'].capitalize()} kills"]
                                                    for w in self.weapons] + [["acc", "Bolt accuracy %"]]
        return {"teams": [{"name": "Deathmatch", "won": not draw, "draw": draw,
                           "note": f"first to {self.kill_limit} kills", "players": rows}], "cols": cols}

    # ------------------------------------------------------------ bots (fair perception: the T2 screen table only)
    def _bot(self, s):
        ai = s.ai
        if not s.alive:
            s.fire = s.fire2 = False
            s.mx = s.my = 0.0
            self._wave_leave(s, fell=True)
            ai["first"].clear()
            ai["shots"], ai["dodge"], ai["picked"], ai["job"] = {}, None, None, None
            if self.power:
                ai["zones"] = ai["flee"] = None
                for k in ai.get("pads") or ():
                    k["raw"] = None  # it sees none of them now: the next look starts over
            return
        tab = self._sight_tab if self._sight_at >= 0 else self._sight()
        seen_now = tab.get(s.pid, set())
        mem = ai["mem"]
        foes = []
        for pid in sorted(seen_now):  # a set of pid strings: sorted so a seeded match replays
            e = self.skiffs.get(pid)
            if e is None or not e.alive:
                continue
            ai["first"].setdefault(pid, self.t)
            mem.saw(pid, self.t, e.x, e.y, e.vx, e.vy, carry=e.carry is not None, low=e.hp < 50)
            foes.append(e)
        for pid in list(ai["first"]):
            if pid not in seen_now:
                del ai["first"][pid]  # lost sight: the next sighting needs a new reaction time
        if self.power:
            self._pw_bot_look(s)
        if (self.tick + ai["i"]) % BOT_THINK == 0 or ai["goal"] is None:
            ai["goal"] = self._bot_goal(s, foes)
        s.mx, s.my = self._bot_steer(s, ai["goal"])
        if self.power:
            self._pw_bot_post(s)
        self._bot_dodge(s)
        if self.power:
            self._pw_bot_zones(s)
        if self.flags and self.nteams > 2:
            self._bot_hold(s)
        # fight: the carrier first, else the nearest enemy in sight that the shield doesn't protect
        targets = [e for e in foes if e.shield <= 0]
        s.fire = s.fire2 = False
        if not targets:
            ai["target"] = None
            if self.power:
                self._pw_bot_arm(s)
            sp = math.hypot(s.vx, s.vy)
            if sp > 20:
                s.ax, s.ay = s.x + s.vx, s.y + s.vy
            return
        e = min(targets, key=lambda e: (e.carry is None, dist(s.x, s.y, e.x, e.y)))
        ai["target"] = e.pid
        s.ax, s.ay = self.bot_aim(s, e.x, e.y, e.vx, e.vy)
        d = dist(s.x, s.y, e.x, e.y)
        sk = BOT_SKILL[self.skill]
        if self.t - ai["first"].get(e.pid, self.t) < sk["react"]:
            return
        if self.power and s.pw.off > 0:
            return  # disabled: it presses nothing
        if d <= BOLT["range"] * 0.95 and self.line_of_fire(s, e.x, e.y) and not self._bot_ally_ahead(s, e.x, e.y):
            ai["line"] = (e.pid, self.t)
        pid, at = ai.get("line") or (None, 0.0)
        s.fire = s.mana >= BOLT["mana"] and pid == e.pid and self.t - at <= sk["waste"] and self.t >= ai.get("calm", 0.0)
        if self.power:
            used = self._pw_bot_use(s, targets)
            if used is not None:  # a timed weapon, or a grenade into a well
                if used:
                    s.fire2 = used == "grenade"
                    s.fire = False  # it aims at that now, not along the laser's line
                    ai["again"], ai["calm"] = self.t + sk["again"], self.t + sk["settle"]
                return
        s.fire2 = self._bot_pick(s, e, d)
        if not s.fire2 and self.nteams > 2:
            s.fire2 = self._nest_grenade(s, e, d)
        if s.fire2 and SPECIALS[s.special]["cd"] <= 0:
            ai["again"] = self.t + sk["again"]
        if s.fire2 and sk["settle"] > 0:
            s.fire = False
            ai["calm"] = self.t + sk["settle"]

    def _bot_ally_ahead(self, s, x, y) -> bool:
        """Would an allied ship block a shot from `s` at (x, y)? Bots that don't mind their allies (easy) never ask."""
        if not BOT_SKILL[self.skill]["allies"]:
            return False
        d = dist(s.x, s.y, x, y)
        if d < 1e-9:
            return False
        ux, uy = (x - s.x) / d, (y - s.y) / d
        for o in self.skiffs.values():
            if o is s or o.side != s.side or not o.alive:
                continue
            rx, ry = o.x - s.x, o.y - s.y
            if 0 < rx * ux + ry * uy < d and abs(ux * ry - uy * rx) < HIT_R:
                return True
        return False

    def _incoming(self) -> list:
        """This tick's shots as the bots' dodging reads them, built once a tick for every bot:
        (id, side, x, y, unit direction, speed, the clearance wanted)."""
        memo = self.__dict__.get("_incoming_at")
        if memo is not None and memo[0] == self.tick:
            return memo[1]
        out = []
        for lst, clear in ((self.bolts, DODGE_CLEAR), (self.rics, DODGE_CLEAR), (self.wisps, DODGE_CLEAR),
                           (self.flasks, DODGE_CLEAR_GRENADE), (self.emps, DODGE_CLEAR), (self.cans, DODGE_CLEAR_GRENADE)):
            for p in lst:
                if p.get("pn"):
                    continue
                vx, vy = (p["vx"], p["vy"]) if "vx" in p else \
                    (math.cos(p["a"]) * SEEKER["speed"], math.sin(p["a"]) * SEEKER["speed"])
                v = math.hypot(vx, vy)
                if v > 1e-9:
                    out.append((p["id"], p["tm"], p["x"], p["y"], vx / v, vy / v, v, clear))
        self._incoming_at = (self.tick, out)
        return out

    def _bot_dodge(self, s):
        """Sidestep incoming enemy shots (owner 2026-12-26). Fair: only shots on the bot's own screen, each `reflex` s
        after it came into view, and only the share `dodge` of them (drawn once a shot). It steps off the soonest
        shot's line to the nearer side, or the other when a wall is there; its aim and fire go on meanwhile."""
        ai = s.ai
        if (self.tick + ai["i"]) % DODGE_THINK == 0:
            sk = BOT_SKILL[self.skill]
            hw, hh = BOT_SCREEN
            old, seen, soon = ai.get("shots") or {}, {}, []
            for i, side, x, y, ux, uy, v, clear in self._incoming():
                rx, ry = s.x - x, s.y - y
                if side == s.side or abs(rx) > hw or abs(ry) > hh:
                    continue
                due = old[i] if i in old else (self.t + sk["reflex"] if self.rng.random() < sk["dodge"] else math.inf)
                seen[i] = due
                along, off = rx * ux + ry * uy, ux * ry - uy * rx
                if self.t >= due and 0 < along < v * DODGE_AHEAD and abs(off) < clear:
                    soon.append((along / v, i, x, y, ux, uy, off, clear))
            ai["shots"], ai["dodge"] = seen, None
            if s.shield <= 0:
                for _tta, i, x, y, ux, uy, off, clear in sorted(soon):
                    if self.arena.ray(x, y, s.x, s.y, True) is not None:
                        continue  # a wall takes that one
                    near = (1 if off > 0 else -1) if abs(off) > 1e-6 else (1 if i % 2 else -1)
                    for k in (near, -near):
                        need = clear - k * off + 1
                        ring = ai.get("wait")  # waiting for its pack: never into the base it waits outside of
                        if ring and dist(s.x - uy * k * need, s.y + ux * k * need, *ring) <= RALLY_R * TILE:
                            continue
                        if self.arena.hull_line(s.x, s.y, s.x - uy * k * need, s.y + ux * k * need):
                            ai["dodge"] = (self.t + need / self.speed_of(s), -uy * k, ux * k)
                            break
                    break
        d = ai.get("dodge")
        if d is not None and self.t < d[0]:
            s.mx, s.my = d[1], d[2]
        else:
            self._bot_weave(s)

    def _bot_weave(self, s):
        """Strafe across a near target's line of fire on the way to the goal, a new side (or straight on) every 0.25 to
        0.6 s. Not with the flag, near the goal, or into a wall."""
        ai, share = s.ai, BOT_SKILL[self.skill]["weave"]
        e = self.skiffs.get(ai.get("target"))
        goal = ai["goal"]
        if not share or e is None or not e.alive or s.carry is not None or goal is None or ai.get("wait") or \
                dist(s.x, s.y, *goal) < WEAVE_FREE and dist(e.x, e.y, *goal) > TILE:
            return
        d = dist(s.x, s.y, e.x, e.y)
        if not 1 < d <= WEAVE_R:
            return
        w = ai.get("weave")
        if w is None or self.t >= w[0]:
            side = 0 if self.rng.random() >= share else 1 if self.rng.random() < 0.5 else -1
            w = ai["weave"] = (self.t + self.rng.uniform(0.25, 0.6), side)
        if not w[1]:
            return
        # sideways first, half of the way it was going
        mx = -(e.y - s.y) / d * w[1] + 0.5 * s.mx
        my = (e.x - s.x) / d * w[1] + 0.5 * s.my
        m = math.hypot(mx, my)
        if m > 1e-9 and self.arena.hull_line(s.x, s.y, s.x + mx / m * R, s.y + my / m * R):
            s.mx, s.my = mx / m, my / m
        else:
            ai["weave"] = (w[0], -w[1])  # a wall there: the other side

    def _bot_select(self, s, sp) -> bool:
        """The bot changes its selected special the way a player does: it takes `swap` s. True once `sp` may fire."""
        ai = s.ai
        if s.special != sp:
            s.special, ai["picked"] = sp, sp
            ai["swap"] = self.t + BOT_SKILL[self.skill]["swap"]
        return self.t >= ai.get("swap", 0.0)

    def _nest_grenade(self, s, e, d) -> bool:
        """Step 9 fix round 1 (3-4 teams): a seen enemy NEST_GRENADE tiles off with no laser line (a defender behind
        a firing slit) gets a charged grenade thrown at its tile (fair: the bot sees it; the throw clamp applies)."""
        lo, hi = NEST_GRENADE
        if not (lo * TILE <= d <= hi * TILE) or s.charges.get("grenade", 0) <= 0 or self.t < s.ai.get("again", 0.0):
            return False
        if self.line_of_fire(s, e.x, e.y) or self.arena.ray(s.x, s.y, e.x, e.y, blast=True) is not None:
            return False  # a clear laser line, or a solid wall (not a slit) between them
        if self.power and self._pw_bot_spare(s, e.x, e.y):
            return False
        if self.t < s.ai.get("swap", 0.0) and s.special != "grenade":
            return False  # changing to another special
        if not self._bot_select(s, "grenade"):
            return False
        cx, cy = self.arena.tile(e.x, e.y)
        s.ax, s.ay = (cx + 0.5) * TILE, (cy + 0.5) * TILE
        return True

    def _bot_pick(self, s, e, d) -> bool:
        """Rules v2 "Bot use": the best charged special for the situation (most damage per charge first: grenade,
        missile, ricochet), selected the way a player does (`swap` s to change it; it fires the one it changed to
        before looking for a better one); no hoarding (fire when charged), but `again` s between two presses of a special
        without a cooldown."""
        ai = s.ai
        if self.t < ai.get("swap", 0.0):
            return False
        aim, held = (s.ax, s.ay), s.special
        order = ("grenade", "seeker", "ricochet")
        if ai.get("picked") == held:
            order = (held, *(sp for sp in order if sp != held))
        ai["picked"] = None
        for sp in order:
            if s.charges[sp] <= 0 or s.gap[sp] > 0 or (SPECIALS[sp]["cd"] <= 0 and self.t < ai.get("again", 0.0)):
                continue
            s.special = sp
            ok = self._bot_special(s, e, d)
            s.special = held
            if ok:
                if self._bot_select(s, sp):
                    return True
                s.ax, s.ay = aim  # still changing: the laser keeps its own aim
                return False
        return False

    def _bot_special(self, s, e, d) -> bool:
        """When a bot uses its special (Rules v2 "Bot use"), on an enemy it sees with a clear line: the ricochet and
        the missile at <= 6 tiles (led like a laser, direct fire only), the grenade at 2-5 tiles at the led point
        (t = d / 400)."""
        sp = s.special
        if not self.line_of_fire(s, e.x, e.y):
            return False
        if sp in ("ricochet", "seeker"):
            return d <= 6 * TILE and not self._bot_ally_ahead(s, e.x, e.y)
        if sp == "grenade" and 2 * TILE <= d <= 5 * TILE:
            x, y = self.bot_aim(s, e.x, e.y, e.vx, e.vy, GRENADE["speed"])
            if self.power and self._pw_bot_spare(s, x, y):
                return False
            s.ax, s.ay = x, y
            return True
        return False

    def bot_aim(self, s, tx, ty, tvx, tvy, speed=BOLT["speed"]):
        """Where a bot aims: the target's last-seen spot plus `lead` x the true lead (from its last-seen velocity) for a
        shot at `speed` px/s. The per-shot angle error is drawn when the shot leaves (_fire / _special)."""
        lead = BOT_SKILL[self.skill]["lead"]
        tf = dist(s.x, s.y, tx, ty) / speed
        return tx + tvx * tf * lead, ty + tvy * tf * lead

    def _bot_goal(self, s, foes):
        """Where the bot heads: its job's place. The job is looked at again every `think` s, or at once when it is over
        (`_job_spot` finds nothing to do any more)."""
        ai = s.ai
        ai["wait"] = None
        if self.dm:  # Deathmatch: no flags and no team, every bot hunts
            return (self._pw_bot_lone(s, foes) if self.power else None) or self._bot_hunt(s, foes)
        if s.carry is not None:
            ai["job"] = ("carry", s.carry)
            return self._carry_goal(s)
        ai["stood"] = None
        if ai["job"] is None or ai["job"][0] != "chase":
            ai["seek"] = None
        spot = self._job_spot(s, foes)
        if spot is None or self.t >= ai.get("judge", 0.0):
            ai["judge"] = self.t + BOT_SKILL[self.skill]["think"]
            ai["job"] = self._bot_job(s, foes)
            spot = self._job_spot(s, foes)
        kind, key = ai["job"]
        if kind == "grab" and self.nteams > 2:
            return self._pack_goal(s)
        if kind == "grab" and not self._neutral(key):
            return self._wave_goal(s, key, foes)
        if kind == "chase":
            return self._seek_flag(s, self.flags[key])
        if kind == "escort" and self.nteams == 2:
            return self._escort_goal(s, self.skiffs[key], foes)
        if kind == "guard" and not self.obelisks:
            return spot[0] + self.rng.uniform(-96, 96), spot[1] + self.rng.uniform(-96, 96)
        if kind == "power":
            return self._pw_bot_spot(s, key)
        return self._bot_hunt(s, foes) if kind == "hunt" else spot

    def _carry_goal(self, s):
        """A bot carrier brings its flag home. While its own flag is away it can't score: it waits at its stand at most
        STAND_WAIT s, or not at all when no other living bot on its team is free to chase (a person may, but nothing
        is assumed of people), then goes for its own flag itself, still carrying, until that is home. It knows what a
        player's screen shows: the flag's place only inside its minimap box; else it looks at the thief's stand, and
        from there back at its own (the thief may have come the other way)."""
        ai, own = s.ai, self.flags[s.team]
        home = self.arena.stand[s.team]
        if own["state"] == "home":
            ai["stood"] = ai["seek"] = None
            return home
        if ai.get("seek") is None:
            if ai.get("stood") is None and dist(s.x, s.y, *home) <= CAPTURE_R:
                ai["stood"] = self.t
            free = any(o is not s and o.team == s.team and o.ai is not None and o.alive and o.carry is None
                       for o in self.skiffs.values())
            if free and (ai.get("stood") is None or
                         self.t - ai["stood"] < (STAND_WAIT if self.nteams > 2 else STAND_WAIT_2)):
                return home
        return self._seek_flag(s, own)

    def _flag_seen(self, s, f) -> bool:
        """Would a player in its seat see where that flag is: at home, or inside the minimap box?"""
        cx, cy, _fw, _fh, iw, ih = self.view_boxes(s)
        return f["state"] == "home" or (abs(f["x"] - cx) <= iw and abs(f["y"] - cy) <= ih)

    def _seek_spots(self, s, own) -> dict:
        return {"thief": self.arena.stand[own.get("by", (s.team + 1) % self.nteams)], "home": self.arena.stand[s.team]}

    def _seek_flag(self, s, own):
        """After its own team's flag: where it is when it sees it, else toward the thief's stand, and from there back
        toward its own (the thief may have come the other way)."""
        ai = s.ai
        if ai.get("seek") is None:
            ai["seek"] = "thief"
        if self._flag_seen(s, own):
            return own["x"], own["y"]
        spots = self._seek_spots(s, own)
        if dist(s.x, s.y, *spots[ai["seek"]]) <= CAPTURE_R:
            ai["seek"] = "home" if ai["seek"] == "thief" else "thief"
        return spots[ai["seek"]]

    def _escort_goal(self, s, c, foes):
        """Places round our carrier (2 teams): the first escort between it and the nearest enemy it knows of (ships block
        shots; none: behind it), the second at whoever is near the carrier, the third ahead of it."""
        ar = self.arena
        team = [o for o in (self.skiffs.get(b) for b in self.bot_order)
                if o is not None and o.alive and o.ai is not None and o.ai["job"] == ("escort", c.pid)]
        i = team.index(s) if s in team else len(team)
        known = [(e.x, e.y) for e in foes] or [(m["x"], m["y"]) for _k, m in s.ai["mem"].fresh(self.t)]
        known = [q for q in known if dist(*q, c.x, c.y) <= WAVE_FIGHT * TILE]
        near = min(known, key=lambda q: dist(*q, c.x, c.y)) if known else None
        hx, hy = ar.stand[c.team]
        if i == 1 and near is not None:
            to, far = near, min(8 * TILE, dist(*near, c.x, c.y))
        elif i == 2:
            to, far = (hx, hy), 3 * TILE
        else:
            to, far = near or (2 * c.x - hx, 2 * c.y - hy), 2 * TILE
        d = dist(*to, c.x, c.y)
        if d < 1:
            return c.x, c.y
        x, y = c.x + (to[0] - c.x) / d * far, c.y + (to[1] - c.y) / d * far
        return (x, y) if ar.passable(*ar.tile(x, y)) and ar.clear_line(c.x, c.y, x, y) else (c.x, c.y)

    def _job_spot(self, s, foes, job=None):
        """Where a job is done, or None when there is nothing (left) to do. Flags, switches and team-mates are on every
        player's HUD and minimap; an enemy counts only while the bot sees it, or remembers where it went."""
        kind, key = job or s.ai["job"] or (None, None)
        if kind in ("chase", "take", "grab"):
            f = self.flags[key]
            if f["state"] not in (("dropped", "carried") if kind == "chase" else ("home", "dropped")):
                return None
            if kind == "chase" and not self._flag_seen(s, f):
                return self._seek_spots(s, f)[s.ai.get("seek") or "thief"]
            if kind == "grab" and self.nteams == 2 and not self._neutral(key) and not self._in_wave(s):
                return self.gather_spot(s.team, key) or self.arena.stand[key]
            return f["x"], f["y"]
        if kind == "escort":
            c = self.skiffs.get(key)
            return (c.x, c.y) if c is not None and c.alive and c.carry is not None else None
        if kind in ("fight", "intruder"):
            e = next((e for e in foes if e.pid == key), None)
            if e is not None:
                x, y = e.x, e.y
            else:
                mem, ar = s.ai["mem"], self.arena
                spot = mem.guess(key, self.t, ok=lambda a, b: ar.passable(*ar.tile(a, b)))
                if spot is None or dist(s.x, s.y, *spot) < 2 * TILE:
                    return None
                x, y = spot
            return (x, y) if kind == "fight" or self._at_home(s.team, x, y) else None
        if kind == "claim":
            o = self.obelisks[key]
            return (o["x"], o["y"]) if o["own"] != s.team else None
        if kind == "guard":
            if not self.obelisks:
                return self.arena.stand[s.team]
            o = self.obelisks[key]
            return (o["x"], o["y"]) if o["own"] == s.team else None
        if kind == "power":
            return (self.pads[key]["x"], self.pads[key]["y"]) if self._pw_bot_worth(s, key) else None
        return (s.x, s.y) if kind == "hunt" else None

    def _at_home(self, team, x, y) -> bool:
        """In the team's base (Switches: next to a switch it owns)."""
        if self.obelisks:
            return any(o["own"] == team and dist(x, y, o["x"], o["y"]) <= BASE_ZONE / 2 for o in self.obelisks)
        return dist(x, y, *self.arena.stand[team]) <= BASE_ZONE

    def _jobs(self, s, foes) -> list:
        """Every job there is for this bot right now."""
        me, out = s.team, [("hunt", None)]
        if self._in_wave(s):  # on its way with the others: it shoots, but nothing calls it off
            t = self._pack(me)["t"]
            on_way = [("power", i) for i, k in enumerate(self.pads) if self.power and self._pw_bot_worth(s, i)
                      and dist(s.x, s.y, k["x"], k["y"]) <= TAKE_R]
            return [("grab", t)] + ([("take", t)] if self._in_reach(s, self.flags[t]) else []) + on_way
        if self.obelisks:
            out += [("guard" if o["own"] == me else "claim", i) for i, o in enumerate(self.obelisks)]
        elif self.flags:
            out.append(("guard", me))
            if self.flags[me]["state"] in ("dropped", "carried"):
                out.append(("chase", me))
            go = self.clockwise_target(me) if self.nteams > 2 else None
            for f in self.flags:
                t = f["team"]
                if t == me:
                    continue
                if f["state"] in ("home", "dropped"):
                    if go is None or t == go:
                        out.append(("grab", t))
                    if self._in_reach(s, f):
                        out.append(("take", t))
                elif f["state"] == "carried":
                    c = self.skiffs.get(f["pid"])
                    if c is not None and c.team == me and c is not s:
                        out.append(("escort", c.pid))
        if self.power:
            out += [("power", i) for i in range(len(self.pads)) if self._pw_bot_worth(s, i)]
            if s.pw.off > 0:
                return out  # disabled: it starts no fight
        for e in foes:
            if e.shield <= 0:
                out.append(("intruder" if self._at_home(me, e.x, e.y) else "fight", e.pid))
        return out

    def _in_reach(self, s, f) -> bool:
        """An enemy flag it could simply take: on its screen and close by, or (2 teams) with no enemy it knows of near.
        At 3-4 teams the pack waits within sight of the flag, so there only a close or loose one counts."""
        dx, dy = abs(s.x - f["x"]), abs(s.y - f["y"])
        if dx > BOT_SCREEN[0] or dy > BOT_SCREEN[1]:
            return False
        if math.hypot(dx, dy) <= TAKE_R or f["state"] == "dropped":
            return True
        return self.nteams == 2 and not any(dist(m["x"], m["y"], f["x"], f["y"]) <= BASE_ZONE
                                            for _k, m in s.ai["mem"].fresh(self.t))

    def _shape(self, team) -> tuple:
        """(attackers, guards) the team wants now: team_shape, no more in a 2-team wave than its skill sends; late in
        the match one more attacks when behind, one more stays home when ahead."""
        size = sum(1 for o in self.skiffs.values() if o.team == team)
        attack, guard = team_shape(size)
        if self.nteams == 2:
            attack = min(attack, BOT_SKILL[self.skill]["wave"])
        if self.flags and self.time_left <= JOB_LATE and size > 1:
            lead = self.score[team] - max(v for t, v in enumerate(self.score) if t != team)
            shift = (lead < 0) - (lead > 0)
            attack, guard = max(1, attack + shift), max(0, guard - shift)
        return attack, guard

    def _bot_job(self, s, foes):
        """The most useful job for this bot now (JOBS)."""
        sk, mates = BOT_SKILL[self.skill], [o for o in self.skiffs.values()
                                            if o.team == s.team and o is not s and o.alive]
        attack, guard = self._shape(s.team)
        both = self.nteams == 2 and self.flags and all(f["state"] in ("carried", "dropped") for f in self.flags[:2])
        mine, best, top = s.ai["job"], None, -math.inf
        for job in self._jobs(s, foes):
            kind, key = job
            worth, step, need = JOBS[kind]
            if kind == "power":
                worth = self._pw_bot_worth(s, key)
            x, y = self._job_spot(s, foes, job)
            d = dist(s.x, s.y, x, y)
            need = {"grab": attack, "guard": 1 if self.obelisks else guard}.get(kind, need)
            if self.nteams == 2 and kind == "escort":
                need = 1 if both else sk["escorts"]
            elif both and kind == "chase":
                need = 4  # nobody can score until one of the flags is home: everyone else is after ours
            # who is on it: mates nearer than this bot (a mate that has the job keeps it unless this one is clearly nearer)
            slack = 0 if job == mine else 2 * TILE
            on = 0
            for o in mates:
                if o.ai is None:  # a person: only what the minimap shows
                    has = kind == "guard" and not self.obelisks and self._at_home(s.team, o.x, o.y)
                else:
                    j = o.ai["job"]
                    has = j is not None and (j[0] == kind and (kind in ("grab", "hunt") or j[1] == key)
                                             or kind in ("fight", "intruder") and j[0] in ("fight", "intruder") and j[1] == key)
                on += has and (dist(o.x, o.y, x, y) <= d + slack)
            v = worth - step * d / TILE - (JOB_MATE * on if kind != "hunt" else 0) - (JOB_FULL if on >= need else 0)
            if kind == "guard" and not self.obelisks and guard and not on and \
                    not any(self._at_home(s.team, o.x, o.y) for o in mates):
                v += JOB_EMPTY
            if kind in ("fight", "intruder"):
                e = self.skiffs[key]
                v += 10 * any(s.charges.values()) + 10 * (e.hp < 50)
                v -= 25 * (s.hp < 40 and kind == "fight")  # badly hit: don't start one
                v += 10 * (self.power and e.pw.off > 0)  # its lights are out: it can't shoot back
            if job == mine:
                v += JOB_STICK + sk["slip"]
            if sk["slip"]:
                v += self.rng.gauss(0, sk["slip"])
            if v > top:
                best, top = job, v
        return best

    # ---- step 9 fix round 1 (game-designer Q8): runners attack as one pack per team (3-4 teams only)
    def _team_runners(self, team) -> list:
        """The team's pack: its live bots whose job right now is to go for the flag, in join order."""
        return [self.skiffs[b] for b in self.bot_order if b in self.skiffs and self.skiffs[b].team == team
                and self.skiffs[b].alive and self.skiffs[b].ai is not None and (self.skiffs[b].ai["job"] or ("",))[0] == "grab"]

    def _pack(self, team) -> dict:
        packs = self.__dict__.setdefault("_packs", {})
        return packs.setdefault(team, {"t": None, "first": None, "go": False, "wave": (), "lane": None, "grab": None,
                                       "sent": 0, "out": False, "avoid": None})

    def clockwise_target(self, team):
        """Q8 decision (a): the next live team clockwise (Red -> Green -> Blue -> Yellow -> Red), or, while that flag
        is carried, the next clockwise flag that is home or dropped. A team with no ships counts only when no live
        team's flag is free. None: no such flag."""
        n = self.nteams
        live = {q.team for q in self.skiffs.values()}
        order = [(team + k) % n for k in range(1, n)]
        free = [t for t in order if self.flags[t]["state"] in ("home", "dropped")]
        return next((t for t in free if t in live), free[0] if free else None)

    def team_target(self, team):
        """One target a team, shared by all its runners: the clockwise target (clockwise_target)."""
        runners = self._team_runners(team)
        if not runners:
            return None
        t = self.clockwise_target(team)
        for r in runners:
            r.ai["flag"] = t
        p = self._pack(team)
        if t != p["t"]:
            p.update(t=t, first=None, go=False, wave=())
        return t

    def rally_spot(self, team, t):
        """Where a team's runners gather before attacking team t's stand: on the route from their own stand, the
        last tile more than RALLY_R tiles from the target stand (out of laser range). None while the field builds."""
        spots = self.__dict__.setdefault("_rally_spots", {})
        key = (self.arena.name, team, t)
        if key in spots:
            return spots[key]
        ar = self.arena
        f = ar.ready(self._goal_tile(ar.stand[t]))
        if f is None:
            return None
        sx, sy = ar.stand[t]
        cx, cy = ar.tile(*ar.stand[team])
        cx, cy = ar.open_near(cx, cy) or (cx, cy)
        far = lambda x, y: dist((x + 0.5) * TILE, (y + 0.5) * TILE, sx, sy) > RALLY_R * TILE  # noqa: E731
        spot = None
        for _ in range(ar.cols * ar.rows):
            if f[cy * ar.cols + cx] <= 0 or not far(cx, cy):
                break
            spot = (cx, cy)
            nxt = min(((cx + dx, cy + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if (dx or dy)
                       and 0 <= cx + dx < ar.cols and 0 <= cy + dy < ar.rows),
                      key=lambda q: f[q[1] * ar.cols + q[0]])
            if f[nxt[1] * ar.cols + nxt[0]] >= f[cy * ar.cols + cx]:
                break
            cx, cy = nxt
        spots[key] = None if spot is None else ((spot[0] + 0.5) * TILE, (spot[1] + 0.5) * TILE)
        return spots[key]

    def _pack_goal(self, s):
        """A runner's goal at 3-4 teams: the team's one target, after the rally (every live runner at the rally spot,
        or RALLY_WAIT s after the first got there); then the pack flies in together."""
        ar, me = self.arena, s.team
        t = self.team_target(me)
        if t is None:
            return ar.w / 2, ar.h / 2
        f, p = self.flags[t], self._pack(me)
        runners = self._team_runners(me)
        if p["go"] and not any(r.pid in p["wave"] for r in runners):
            p.update(first=None, go=False, wave=())  # nobody of the wave is at it any more: the next one rallies again
        if f["state"] == "dropped" or (p["go"] and s.pid in p["wave"]) or dist(s.x, s.y, *ar.stand[t]) <= RALLY_R * TILE:
            return f["x"], f["y"]  # (or in there already, after a fight: no flying back out to wait)
        spot = self.rally_spot(me, t)
        if spot is None:
            return f["x"], f["y"]
        there = [r for r in runners if self._at_rally(r, spot, ar.stand[t])]
        if not there:
            p["first"] = None  # whoever waited there is gone: the wait starts over with the next one
        elif p["first"] is None:
            p["first"] = self.t
        # one alone waits for company, unless its team has no other attacker to send
        bots = sum(1 for o in self.skiffs.values() if o.team == me and o.ai is not None)
        least = min(2, bots, self._shape(me)[0])
        if there and (len(there) == len(runners) >= least or self.t - p["first"] >= RALLY_WAIT):
            p.update(go=True, wave=tuple(r.pid for r in there))
            if s.pid in p["wave"]:
                return f["x"], f["y"]
        s.ai["wait"] = ar.stand[t]
        if s in there:
            return s.x, s.y  # also from another side of the base: crossing it to the spot would be going in alone
        return spot

    @staticmethod
    def _at_rally(r, spot, stand) -> bool:
        """At the rally spot, or held up at the edge of the base on another side of it (`_bot_hold`)."""
        return dist(r.x, r.y, *spot) <= RALLY_AT * TILE or \
            RALLY_R * TILE < dist(r.x, r.y, *stand) <= (RALLY_R + RALLY_AT) * TILE

    def _bot_hold(self, s):
        """A runner whose wave hasn't gone stops at the edge of the base, whatever moved it: the way to the rally spot, a
        dodge, a flag that went home while it was after it. Every tick, O(1)."""
        ai = s.ai
        if (ai["job"] or ("",))[0] != "grab" or s.carry is not None:
            return
        p = self._pack(s.team)
        t = p["t"]
        if t is None or self.flags[t]["state"] != "home" or (p["go"] and s.pid in p["wave"]):
            return
        stand, edge = self.arena.stand[t], RALLY_R * TILE
        step = 2 * V_MAX * DT
        d = dist(s.x, s.y, *stand)
        if d > edge and dist(s.x + s.mx * step, s.y + s.my * step, *stand) <= edge + 1:
            s.mx, s.my = 0.0, 0.0

    # ---- 2 teams (game-designer 2027-01-02): gather on our side, cross together
    def _in_wave(self, s) -> bool:
        if self.nteams != 2 or not self.flags:
            return False
        p = self._pack(s.team)
        if not p["go"]:
            return False
        state = self.flags[p["t"]]["state"]
        if state != "home":
            p["out"] = True
        elif p["out"] or not any(b in self.skiffs for b in p["wave"]):
            self._wave_over(p)  # it took the flag, and that is home again (or people took its seats): a new wave gathers
            return False
        return s.pid in p["wave"] and state in ("home", "dropped")

    def _wave_leave(self, s, fell=False):
        """A bot that was destroyed or turned back is no longer in the wave; the last one ends it."""
        if self.nteams != 2 or not self.flags:
            return
        p = self._pack(s.team)
        if s.pid in p["wave"]:
            p["wave"] = tuple(b for b in p["wave"] if b != s.pid)
            if not p["wave"]:
                self._wave_over(p, p["lane"] if fell else None)

    @staticmethod
    def _wave_over(p, avoid=None):
        p.update(first=None, go=False, wave=(), lane=None, grab=None, out=False, avoid=avoid)

    def gather_spot(self, team, t):
        """Where a team's attackers gather: on the way from their own stand to team t's flag, the first tile more than
        GATHER_R from their stand, or its twin below the centre row (the lane of this wave). None while the field
        builds."""
        spots, ar = self.__dict__.setdefault("_gather_spots", {}), self.arena
        key = (ar.name, team, t)
        if key not in spots:
            f = ar.ready(self._goal_tile(ar.stand[t]))
            if f is None:
                return None
            cx, cy = ar.tile(*ar.stand[team])
            cx, cy = ar.open_near(cx, cy) or (cx, cy)
            mid = lambda x, y: ((x + 0.5) * TILE, (y + 0.5) * TILE)  # noqa: E731
            while f[cy * ar.cols + cx] > 0 and dist(*mid(cx, cy), *ar.stand[team]) <= GATHER_R * TILE:
                nxt = min(((cx + dx, cy + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if (dx or dy)
                           and ar.passable(cx + dx, cy + dy) and ar.passable(cx + dx, cy) and ar.passable(cx, cy + dy)),
                          key=lambda q: f[q[1] * ar.cols + q[0]])
                if f[nxt[1] * ar.cols + nxt[0]] >= f[cy * ar.cols + cx]:
                    break
                cx, cy = nxt
            lanes = [mid(cx, cy)]
            twin = (cx, ar.rows - 1 - cy)
            if twin != (cx, cy) and ar.passable(*twin) and ar.reachable(*twin):
                lanes.append(mid(*twin))
            spots[key] = sorted(lanes, key=lambda q: q[1])
        lanes, p = spots[key], self._pack(team)
        if p["lane"] is None:
            sk = self.skill
            pick = [i for i in range(len(lanes)) if sk != "hard" or i != p["avoid"] or len(lanes) == 1]
            # easy: always the same one, the other team's easy bots the other (both in one lane only ever met each other)
            p["lane"] = team % len(lanes) if sk == "easy" else pick[self.rng.randrange(len(pick))]
        return lanes[p["lane"] % len(lanes)]

    def _wave_goal(self, s, t, foes):
        """An attacker's goal with 2 teams: the gather spot until the wave goes (at once when full; after the wait with
        one more than the enemy's guards; after twice the wait with whoever is there), then the flag. A person at the spot
        counts as one of the wave, but nobody waits for a person."""
        f, p, me = self.flags[t], self._pack(s.team), s.team
        if p["t"] != t:
            self._wave_over(p)
            p["t"] = t
        stand = self.arena.stand[t]
        if not self._in_wave(s):
            spot = self.gather_spot(me, t)
            if spot is None:
                return s.x, s.y
            if p["go"] or f["state"] not in ("home", "dropped"):
                return spot  # it left without this one: it gathers for the next
            there = [r for r in self._team_runners(me) if dist(r.x, r.y, *spot) <= GATHER_AT * TILE]
            if not there:
                p["first"] = None
                return spot
            if p["first"] is None:
                p["first"] = self.t
            people = sum(1 for o in self.skiffs.values() if o.team == me and o.ai is None and o.alive
                         and dist(o.x, o.y, *spot) <= GATHER_AT * TILE)
            attack, _guard = self._shape(me)
            n, waited = len(there) + people, self.t - p["first"]
            wait = min(GATHER_MAX, self.settings["respawn_wait"] + GATHER_MORE)
            theirs = team_shape(sum(1 for o in self.skiffs.values() if o.team == t))[1]
            least = min(attack, theirs + 1, 2 if self.skill == "easy" else attack)
            if not (n >= attack or waited >= wait and n >= least or waited >= 2 * wait):
                return spot
            p.update(go=True, wave=tuple(r.pid for r in there), sent=n, grab=None)
            if s not in there:
                return spot
        if len(p["wave"]) == 1 < p["sent"] and dist(s.x, s.y, *stand) > WAVE_BACK * TILE:
            self._wave_leave(s, fell=True)
            return self.gather_spot(me, t) or (s.x, s.y)
        x, y = (f["x"], f["y"]) if self._flag_seen(s, f) else stand
        near = [o for o in (self.skiffs[b] for b in p["wave"] if b in self.skiffs)
                if dist(o.x, o.y, x, y) <= WAVE_FIGHT * TILE]
        if s in near:
            if p["grab"] not in [o.pid for o in near]:
                p["grab"] = min(near, key=lambda o: (-o.hp, dist(o.x, o.y, x, y))).pid
            if p["grab"] != s.pid:
                e = min((e for e in foes if dist(e.x, e.y, x, y) <= WAVE_FIGHT * TILE),
                        key=lambda e: dist(s.x, s.y, e.x, e.y), default=None)
                if e is not None:
                    return e.x, e.y
        return x, y

    def flag_cost(self, s, t) -> float:
        """A runner's cost (tiles) for team t's flag (step 9 brief "Bots"): the normal field cost from its tile to a
        flag at home (the straight distance while that field is still being built, or for a dropped one), plus 4
        tiles per enemy ship it remembers near that stand (seen within BOT_MEMORY s: fair perception, its own
        sightings only), so runners spread out and avoid a fortified base."""
        ar, f = self.arena, self.flags[t]
        d = dist(s.x, s.y, f["x"], f["y"]) / TILE
        if f["state"] == "home":
            fld = ar.ready(self._goal_tile(ar.stand[t]))
            cx, cy = ar.tile(s.x, s.y)
            if fld is not None and 0 <= cx < ar.cols and 0 <= cy < ar.rows and fld[cy * ar.cols + cx] < 1e9:
                d = fld[cy * ar.cols + cx]
        sx, sy = ar.stand[t]
        near = sum(1 for _k, m in s.ai["mem"].fresh(self.t) if dist(m["x"], m["y"], sx, sy) <= BASE_ZONE)
        return d + 4 * near

    def _runner_flag(self, s):
        """The enemy flag a runner goes for: the cheapest at home or dropped (flag_cost), kept unless another is 4+
        tiles cheaper (no dithering between two equal bases)."""
        cands = {t: self.flag_cost(s, t) for t in range(self.nteams)
                 if t != s.team and self.flags[t]["state"] in ("home", "dropped")}
        if not cands:
            s.ai["flag"] = None
            return None
        best = min(cands, key=lambda t: (cands[t], t))
        cur = s.ai.get("flag")
        if cur in cands and cands[cur] <= cands[best] + 4:
            best = cur
        s.ai["flag"] = best
        return self.flags[best]

    def _bot_hunt(self, s, foes):
        """Hunt: the nearest enemy in sight, else the freshest remembered sighting, else a random mid-field spot."""
        ar = self.arena
        home = ar.stand[s.team] if self.flags and self.nteams == 2 else None  # nobody crosses midfield alone
        if self.power and s.pw.off > 0 and foes:
            return self._pw_bot_away(s, min(foes, key=lambda e: dist(s.x, s.y, e.x, e.y)))
        if home:
            foes = [e for e in foes if dist(e.x, e.y, *home) <= HUNT_HOME * TILE]
        if foes:
            e = min(foes, key=lambda e: dist(s.x, s.y, e.x, e.y))
            return e.x, e.y
        mem = s.ai["mem"]
        for key, _m in mem.fresh(self.t):
            spot = mem.guess(key, self.t, ok=lambda x, y: ar.passable(*ar.tile(x, y)))
            if spot is None or dist(s.x, s.y, *spot) < 2 * TILE:
                mem.drop(key)
                continue
            if home and dist(*spot, *home) > HUNT_HOME * TILE:
                continue
            return spot
        if home:
            side = 1 if home[0] < ar.w / 2 else -1
            return home[0] + side * self.rng.uniform(8, 14) * TILE, home[1] + self.rng.uniform(-8, 8) * TILE
        return ar.w / 2 + self.rng.uniform(-160, 160), self.rng.uniform(TILE * 3, ar.h - TILE * 3)

    def _goal_tile(self, goal):
        ar = self.arena
        return ar.open_near(*ar.tile(clamp(goal[0], 1, ar.w - 1), clamp(goal[1], 1, ar.h - 1)))

    def _bot_near(self, s, goal, gt):
        """FB4 (feedback 004cd114: bots stuck on walls), a moving target within STRAIGHT: (clear, step).
        `clear`: the whole hull can drive straight at it (the centre line and both hull-edge lines, R + 1 px either
        side, all clear); the centre line alone let the hull catch a wall's end and push on it forever. Else `step`:
        the neighbour tile (8-way, no corner cutting) nearest the target's tile, if nearer than this one (round the
        corner), or None (the anchor field then). Cached in s.ai, redone once per BOT_THINK decision or when the
        bot's tile or the target's tile changes: never 3 rays per bot per tick."""
        ar = self.arena
        cx, cy = ar.tile(s.x, s.y)
        epoch = (self.tick + s.ai.get("i", 0)) // BOT_THINK
        memo = s.ai.get("hull")
        if memo is not None and memo[0] == (cx, cy) and memo[1] == gt and memo[2] == epoch:
            return memo[3], memo[4]
        ok = ar.hull_line(s.x, s.y, *goal)
        step = None
        if not ok:
            def octile(x, y):
                a, b = abs(x - gt[0]), abs(y - gt[1])
                return max(a, b) + 0.41421 * min(a, b)
            best = octile(cx, cy)
            inside = not ar.passable(cx, cy)  # rule 37's thin walls: a centre in a wall tile's open part
            for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                nx, ny = cx + ddx, cy + ddy
                if not ar.passable(nx, ny) or (ar.cols * ny + nx) in ar.portal:
                    continue
                if inside:
                    if not ar.hull_line(s.x, s.y, (nx + 0.5) * TILE, (ny + 0.5) * TILE):
                        continue
                elif ddx and ddy and (not ar.passable(cx + ddx, cy) or not ar.passable(cx, cy + ddy)):
                    continue
                v = octile(nx, ny)
                if v < best - 1e-9:
                    best, step = v, (nx, ny)
        s.ai["hull"] = ((cx, cy), gt, epoch, ok, step)
        return ok, step

    def _bot_way_out(self, s, f, cx, cy):
        """Step 9 (a bot wedged in a wall tile's open part): the open neighbour lowest on the field that the whole
        hull can drive to straight (FB4: the centre line alone chose a gap narrower than the hull), or None."""
        ar = self.arena
        for line in (ar.hull_line, ar.clear_line):  # none fits the hull: the centre line's pick, as before
            best, nxt = f[cy * ar.cols + cx], None
            for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                nx, ny = cx + ddx, cy + ddy
                if ar.passable(nx, ny) and f[ny * ar.cols + nx] < best and \
                        line(s.x, s.y, (nx + 0.5) * TILE, (ny + 0.5) * TILE):
                    best, nxt = f[ny * ar.cols + nx], (nx, ny)
            if nxt is not None:
                return nxt
        return None

    def _bot_watchdog(self, s, goal) -> bool:
        """FB4: no progress for BOT_STUCK s while driving = stuck on something the steering didn't see. O(1) a tick:
        a reference point and its time in s.ai. Stuck, the bot drives by the anchor field (nearest_goal's, the
        existing field set: no new field) instead of straight at a moving target. Never within R + 4 px of the target
        (it is there), and not when another ship is against the hull (it moves on; only walls need the way round:
        a rallying runner jostled by its wave must not be sent past its rally spot). That ship check runs only when
        the timer runs out, never every tick."""
        ai = s.ai
        w = ai.get("wd")
        if w is None or s.mx == s.my == 0 or (s.x - w[0]) ** 2 + (s.y - w[1]) ** 2 > BOT_PROGRESS ** 2:
            ai["wd"] = w = (s.x, s.y, self.t, w[3] if w is not None else -1.0)
        elif self.t - w[2] >= BOT_STUCK:
            touch = 2 * R + BOT_PROGRESS
            free = dist(s.x, s.y, *goal) > R + BOT_PROGRESS and not any(
                o is not s and o.alive and dist(s.x, s.y, o.x, o.y) <= touch for o in self.skiffs.values())
            ai["wd"] = w = (s.x, s.y, self.t, self.t + BOT_UNSTICK if free else w[3])
        return self.t < w[3]

    def _bot_steer(self, s, goal):
        """Thrust toward the next tile down a fixed goal's field (O(1) a tick), T3b: a goal
        on a fixed tile (stands, obelisks) uses its own field; a moving target (a foe, a dropped banner, a random
        spot) is steered at straight when it is within STRAIGHT in open sight, else via the field of the fixed goal
        nearest it. A field still being built: head straight for the target meanwhile."""
        ar = self.arena
        if goal is None:
            return 0.0, 0.0
        gt = self._goal_tile(goal)
        if gt is None:
            return 0.0, 0.0
        carrier = s.carry is not None  # T3: carriers path on their own fields (no portals, no up-currents)
        stuck = self._bot_watchdog(s, goal)
        step = None
        if gt not in ar._goal_set:
            # the anchor: the fixed goal nearest the target (its field is the way round). FB4: committed to it
            # (memo[2]) when there is no way round from here; that ends on a clear hull line, never a greedy step
            # (no ping-pong), or at the anchor. The watchdog's `stuck` window uses the anchor field too, 1 s only.
            memo = s.ai.get("wp")
            if memo is None or memo[0] != gt:
                memo = s.ai["wp"] = (gt, ar.nearest_goal(*goal), False)
            if memo[2] and ar.tile(s.x, s.y) == memo[1]:
                memo = s.ai["wp"] = (gt, memo[1], False)  # at the anchor: look at the target again
            clear = False
            near = dist(s.x, s.y, *goal) <= STRAIGHT
            if near and not stuck:
                clear, step = self._bot_near(s, goal, gt)
                if memo[2]:
                    step = None
                    if clear:
                        memo = s.ai["wp"] = (gt, memo[1], False)
            if clear or step is not None:  # straight at it, or round the corner first
                gt = None
            else:
                if near and not stuck and not memo[2]:
                    memo = s.ai["wp"] = (gt, memo[1], True)
                gt = memo[1]
        f = ar.ready(gt, carrier) if gt is not None else None
        cx, cy = ar.tile(s.x, s.y)
        tx, ty = goal if step is None else ((step[0] + 0.5) * TILE, (step[1] + 0.5) * TILE)
        if f is not None and (cx, cy) != gt and 0 <= cx < ar.cols and 0 <= cy < ar.rows:
            best, nxt = f[cy * ar.cols + cx], None
            inside = not ar.passable(cx, cy)  # owner rule 37's thin walls: a centre can sit in a wall tile's open part
            if inside:  # FB4: the whole hull must fit the way out; picked once per BOT_THINK or tile, kept in s.ai
                epoch = (self.tick + s.ai.get("i", 0)) // BOT_THINK
                out = s.ai.get("out")
                if out is None or out[:3] != ((cx, cy), gt, epoch):
                    out = s.ai["out"] = ((cx, cy), gt, epoch, self._bot_way_out(s, f, cx, cy))
                nxt = out[3]
            for ddx, ddy in () if inside else ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                nx, ny = cx + ddx, cy + ddy
                if not ar.passable(nx, ny) or (ddx and ddy and (not ar.passable(cx + ddx, cy) or
                                                                not ar.passable(cx, cy + ddy))):
                    continue
                if carrier and (ar.against(cy * ar.cols + cx, ddx, ddy) or ar.against(ny * ar.cols + nx, ddx, ddy)):
                    continue
                v = f[ny * ar.cols + nx]
                if v < best:
                    best, nxt = v, (nx, ny)
            if nxt is not None:
                tx, ty = (nxt[0] + 0.5) * TILE, (nxt[1] + 0.5) * TILE
        dx, dy = tx - s.x, ty - s.y
        d = math.hypot(dx, dy)
        # no momentum (V1): the same rule as a player, full speed toward the next tile, stop on the goal itself
        if d < 2 or dist(s.x, s.y, *goal) < 4:
            return 0.0, 0.0
        ux, uy = dx / d, dy / d
        c = ar.current_at(s.x, s.y)
        if c is not None:  # on a conveyor: the input that makes speed x input + carry point along the way
            sp = self.speed_of(s)
            cx_, cy_ = CARRY * c[0], CARRY * c[1]
            dc = ux * cx_ + uy * cy_
            disc = dc * dc - CARRY * CARRY + sp * sp
            k = dc + math.sqrt(disc) if disc >= 0 else sp
            vx, vy = k * ux - cx_, k * uy - cy_
            m = math.hypot(vx, vy)
            if m > 1e-9:
                return vx / m, vy / m
        return ux, uy


def phys_json() -> str:
    """SKIMMER_PHYS as the JSON fixture the frontend reads (arcade-frontend/src/games/skimmerPhys.fixture.json)."""
    return json.dumps(SKIMMER_PHYS, indent=2, sort_keys=True) + "\n"
