"""Of Fire and Fang, plan v1 step 5: the human economy (docs/arcade/of-fire-and-fang.md "Numbers v1" N2-N5, N11).

A mixin for `fang.Game`: villagers (workers + soldiers, shared by every human player), their orders (follow, gather,
build, hold), gathering and delivering to a storehouse, upkeep at dawn, the buildings (wall, gate, watchtower, torch,
brazier, alarm bell, storehouse) with costs, HP, build time, stone upgrades and the torches' nightly wood, settlers,
soldiers' arrows, and the alarm bell. Pathing goes through `fang_path.PathQueue` (cto I1/I2). Every act is checked
here before any effect (cto S2): the bad case is a no-op.

Buildings sit on the 2 m nav grid, axis-aligned (walls and gates along x or y: the server's shade boxes don't rotate,
art brief 5.3, cto SH7). Each has a nav footprint (whole cells) and, for the tall ones, a shade box from the art spec
(wall/gate 4.0 x 0.6 x 2.8, watchtower 3 x 3 x 8.2, storehouse 6 x 4 x 3.5) registered with `fang_shade` on completion.
Torches, braziers and bells are not shade casters (art 5.3)."""
import functools
import math
import operator

from . import fang_crowns, fang_maps
from .fang_path import PathQueue, simplify
from .base import num

HUMANS, VAMPIRES, WILD = 0, 1, 2

# --- N3 economy -------------------------------------------------------------------------------------------------------
# a load (step 5 review 2026-12-17: was 5; feedback 2026-12-19 step 10: 12, was 6: a village huddled in the light by
# night works ~275 of 540 s a cycle, so every gather rate doubles and income per cycle never falls; night brief item 2)
CARRY = 12
LOAD_S = 5.0  # seconds at the node per load (x the speed factor)
CARRY_MULT = 0.7  # N1: carrying a load slows a walker to 2.1 m/s
LOAD_SKILL = {"wood": 0, "stone": 1, "berries": 2, "meat": 2}  # a load's skill (fang_skills.SKILLS); water has none
AT_WORK = ("build", "repair", "forge", "plan")  # the jobs that train a skill second by second (fang_skills.worked)
HUNGRY_MULT = 0.75  # N3: unfed at dawn -> moves and gathers at x0.75
UPKEEP = {"food": 2, "water": 2}  # per human (heroes included) at each dawn
BERRY_BUSH = 5  # food per bush, refilled at dawn; ceil(1.5 S0 / 5) bushes are in fruit (N3)
SETTLER = {"food": 20, "water": 10}  # a new worker at the storehouse at the next dawn, up to the villager cap
SETTLER_MIN = {"food": 10, "water": 5}  # SD1: the comeback discount's floor (half: any lower and deaths would pay)
BOT_SETTLERS = {"easy": 1, "normal": 1, "hard": 2}  # SD1: a bot village's settlers in a whole match, per vampire seat
BOT_SETTLER_S = 1.0  # SD-R6: a bot village buys at most one this often
RESOURCES = ("food", "water", "wood", "stone")
NODE_KINDS = ("wood", "stone", "water", "berries")  # gather kinds; the view's load codes follow this order
LOADS = NODE_KINDS + ("meat",)  # what a worker carries home; the view's load codes (10+k, 20+k) follow this order
FOOD_OF = {"wood": "wood", "stone": "stone", "water": "water", "berries": "food", "meat": "food"}
# N3 herds: an animal gives 12 food (carried home at x0.7 like any load); each dawn a herd regrows ceil(0.25 x alive),
# an extinct herd never regrows. Butchering takes LOAD_S like any other load.
ANIMAL_FOOD = 12
HERD_REGROW = 0.25
SPARE_BIG, SPARE_SMALL = 5, 1  # default hunters' floor: a herd that started with 5+ is spared down to 5, else to 1
# step 5 review (game-designer): a default (unordered) hunter never takes prey within HUNT_NEST_M of a nest spot (the
# 90 m map's herds graze 30 m from the nests: it walked into the Hollow), and is home by dusk - HUNT_HOME_S (x f)
HUNT_NEST_M, HUNT_HOME_S = 8.0, 30.0
HUNT_R = 20.0  # a hunt order names the herd whose centre is this close to where the hero points (herd r 10 + slack)


def spare_floor(start):
    """N3 round 2: the animals a default hunter leaves in a herd that started the match with `start`."""
    return SPARE_BIG if start >= SPARE_BIG else SPARE_SMALL


def herd_regrowth(alive):
    """N3: new animals a herd gets at dawn; an extinct herd never regrows."""
    return math.ceil(HERD_REGROW * alive) if alive > 0 else 0

# --- N4 buildings -----------------------------------------------------------------------------------------------------
KINDS = ("wall", "gate", "tower", "torch", "brazier", "bell", "storehouse", "forge")  # the static's kind codes
COST = {"wall": {"wood": 10}, "gate": {"wood": 25}, "tower": {"wood": 30, "stone": 10}, "torch": {"wood": 3},
        "brazier": {"wood": 8, "stone": 4}, "bell": {"wood": 15, "stone": 5}, "storehouse": {"wood": 20},
        "forge": {"wood": 25, "stone": 10}}
HP = {"wall": 300, "gate": 400, "tower": 500, "torch": 60, "brazier": 150, "bell": 200, "storehouse": 400,
      "forge": 400}
UPGRADE = {"wall": (15, 900), "gate": (30, 1200)}  # stone, HP after the stone upgrade
# Build time in worker-seconds (not in the step 1 table: game-designer check). Short next to the gathering it costs:
# a 4 m wall is 10 wood = ~70 s of one worker's gathering, 4 s of building.
BUILD_S = {"wall": 4.0, "gate": 6.0, "tower": 15.0, "torch": 2.0, "brazier": 3.0, "bell": 5.0, "storehouse": 12.0,
           "forge": 10.0}
FOOT = {"wall": (2, 1), "gate": (2, 1), "tower": (2, 2), "torch": (1, 1), "brazier": (1, 1), "bell": (1, 1),
        "storehouse": (3, 2), "forge": (2, 2)}  # nav cells (2 m), along x before rotation
# shade boxes (w along x, d, h) from the art brief 5.3; None = not a shade caster
BOX = {"wall": (4.0, 0.6, 2.8), "gate": (4.0, 0.6, 2.8), "tower": (3.0, 3.0, 8.2), "storehouse": (6.0, 4.0, 3.5),
       "torch": None, "brazier": None, "bell": None, "forge": (3.5, 3.5, 2.5)}
LIGHT_R = {"torch": 10.0, "brazier": 18.0}
# step 5 "Dark >= 40% always" (owner OK 2026-12-19: "Yes, cap at 60%"): a light (finished or a site) that would make
# the union of the lit pools cover more than LIT_CAP of the play area is refused ("lit_cap"), so the night stays.
LIT_CAP = 0.60
LIT_CELL = 1.0  # m: the lit-share raster over the play area (90 x 90 cells on the step 5 map)
# a post, not a block (verifier 5-local #5): the nav cell stays walkable and walkers slide round TORCH_POST_R
NAV_FREE = ("torch",)
TORCH_POST_R = 0.5  # a torch's post (0.15 m) + a body (0.35 m)
BURN = {"torch": 2, "brazier": 4}  # wood each night, paid at dusk; unpaid = unlit tonight
# the forge (VS items 7, size note 3): where its smith stands from the footprint's centre and which way it looks, per
# facing; the one nav cell that spot lies in must be free when a forge is placed, and stays free (VS-R15)
FORGE_STAND = ((0.5, -2.2, 48.0), (2.2, 0.5, 138.0), (-0.5, 2.2, 228.0), (-2.2, -0.5, 318.0))
FORGE_S = 15.0  # worker-seconds a weapon
FORGE_NEAR = (12.0, 1.25)  # LS-R16: a forge whose middle is within so many metres of the village centre works so much faster
FORGE_COST = {"bow": {"wood": 8}, "sword": {"wood": 4, "stone": 2}, "axe": {"wood": 4, "stone": 2}, "pike": {"wood": 8}}  # 40%
COMMAND_R = fang_maps.RADII["command_r"]  # art 17 step A: 25 m (step 5; kept at the 18 m camera: its far corners sit ~30 m out); orders reach villagers this close to your hero; you build this close to your hero (S2)
NEST_CLEAR = 4.0  # nobody builds on a nest spot
# --- step 6b build mode (owner 2026-12-18; cto RO1-RO4, game-designer N4) -----------------------------------------------
MAX_SITES = 24  # unbuilt (paid) sites per player: a 22-wall ring + a gate
PLACE_RATE = 4  # place acts per player per second (refused ones counted too)
SOLID_WS = 1.0  # worker-seconds after which a paid site stops being a ghost (nav block, shade box, can be hit)
SITE_HP0 = 0.1  # a site's HP = max x (SITE_HP0 + (1 - SITE_HP0) x progress)
FACINGS = 4  # f 0-3: yaw f x 90 deg; the door / ladder side (the model's +z face) is DOOR_DIR[f]
DOOR_DIR = ((0, -1), (1, 0), (0, 1), (-1, 0))  # f 0 south, 1 east, 2 north, 3 west (map +y north)
# --- step 6c followers (owner 2026-12-18; cto FO1-FO4, RO4; game-designer N4) ------------------------------------------
MAX_FOLLOWERS = 20  # per hero
FOLLOW_RATE = 4  # follow / hold acts per player per second (refused ones counted too)
# --- feedback 2026-12-19 step 8 (owner 722856d7 / 52e4abcd / 8acc6e9c / 18f97712; cto FC1-FC4, FC8): select villagers
# and command them, Bling-style. Three acts, one per click for the whole selection: {t:"follow", v:[ids]},
# {t:"unfollow", v:[ids]}, {t:"cmd", v:[ids], c, tgt}. A commanded villager leaves the followers and repeats the
# command on that target until told otherwise. F / H / G / T / E stay as shortcuts.
CMDS = ("gather", "hunt", "build", "guard", "teardown", "repair", "free", "forge", "plan")  # FC1 allowlist (teardown: step 12, FT1;
# repair: RP-R5; free: VS-R12; forge: VS-R17; plan: TP-R14)
TEAR_SHARE = 0.5  # step 12 (owner): taken down in half its build time, half its materials back (floored, FT1)
MAX_PICK = 20  # FC1: ids per act
FOLLOW_REPATH_M = 3.0  # FO4: the group's shared path is asked again only once the hero moved this far since the last ask
FOLLOW_DDA_CELLS = 30  # FO4: the straight-line check walks at most this many nav cells (longer = blocked: use the path)
FOLLOW_RELAYOUT_M = 2.0  # FO4: the formation ring around a walking hero is laid out again each time it moved this far
LOST_REPATH_S = 1.0  # a follower that sees no point of the shared path may ask again (still 1 a hero a think) this often
AWAY_S = 10.0  # s: a person who lost the connection keeps their villagers this long
NO_FOLLOWER = "No one is following you: point at a villager and press F"
NO_WORKER = "No worker follows you"
# --- feedback 2026-12-19 step 7 (owner b110cd7a: "it cant just be no with no feedback"; cto FC5) ----------------------
# Every refusal of a human act: a code and its HUD hint-slot text, sent to that player only (fx refused / noorder /
# armno carry `c` and `why`). One list: the client test feeds each code through the HUD (fangRefusals.fixture.json).
REFUSALS = {
    "bounds": "Out of bounds",
    "far": "Too far from your hero",
    "torch": "Blocked: a torch stands there",
    "blocked": "Blocked: pick open ground",
    "occupied": "Someone is standing there",
    "sites": "Too many building sites",
    "buildings": "Building limit reached (200)",
    "lights": "Light limit reached (32)",
    "lit_cap": "Too much light: at least 40% of the land stays dark at night",
    "short": "Not enough {what}",
    "short_stone": "Not enough {what}: the quarry is {place}, about {s} s away",
    "too_fast": "Too fast: one click at a time",
    "no_follower": NO_FOLLOWER,
    "no_worker": NO_WORKER,
    "soldiers_only": "No worker follows you, only {n} {noun}: point at a worker and press F",
    "max_followers": "At most {n} villagers follow one hero",
    "no_free": "No free villager near you",
    "follow_who": "Who should follow? Click a villager first, or point at one and press F",
    "lock_day": "The gates stay open by day",
    "no_gate": "No finished gate to lock",
    "locked": "The gates are locked: open them first (L)",
    "nothing_here": "Nothing to gather here: stand by trees, rocks, water or berries",
    "no_herd": "No herd near here to hunt",
    "no_sites": "No building sites to work on",
    "busy": "Your workers are busy building",
    "carries": "{name} already carries {a} {w}",
    "no_storehouse": "No storehouse to arm at",
    "tower_bow": "Only a bowman can man a tower",
    "full": "The village is full (villager cap)",
    "no_wall": "No wooden wall or gate near your hero to turn to stone",
    "stone_done": "That wall is stone already",
    "unbuilt": "Finish building it first",
    "upgrading": "It is being turned to stone already",
    "no_bell": "No finished bell near you",
    "burn_night": "Burn nests by day",
    "no_nest": "No nest near you to burn: stand at its entrance",
    "burnt": "That nest is burning already",
    "busy_hero": "Finish what you are doing first",
    "none_ok": "Nobody can take that: too far from your hero, or another player's",  # FC2: one reply for every bad id
    "some_ok": "{n} of {m} take it: the rest are too far off or another player's",  # TP item 11: in place of the page's own line
    "some_arming": "{n} of {m} take it: the rest fetch a weapon first",
    "some_mixed": "{n} of {m} take it: others are too far, another's or fetch a weapon",
    "arming": "Fetching a weapon: takes orders once armed",  # your own, on the way to a storehouse
    "workers_only": "Only workers gather, hunt and build: soldiers guard",
    "no_site": "That building site is finished or gone",
    "not_yours": "Only your own, a bot's, the plan's or a gone player's pieces come down",
    "last_storehouse": "The village's last storehouse stays standing",
    "no_building": "Click one of your buildings to tear down",
    "forge_front": "No room to work there: turn the forge",
    "forge_yard": "The forge needs this spot: build elsewhere",
    "no_forge": "There is no finished forge",
    "plan_off": "That plan is not on offer now",
    "plan_open": "A vote is open: pick a plan there",
    "plan_far": "Stand by a storehouse to change the plan",
    "plan_night": "Plans change by day, not near nightfall",
    "plan_wait": "The next vote can start in {s} s",
    "plan_wood": "The plan waits: {n} wood stay for lights, repairs. Nearest trees: {side}",
    "plan_stone": "The plan waits: {n} stone stay for repairs. Quarry: {side}",
    "plan_short": "The plan waits: not enough {what}",
    "forge_short": "The forge waits: not enough {what}",
    "forge_lamps": "The forge waits: wood kept for the lights",
    "mend_none": "That building needs no repair",
    "mend_dark": "Too dark to repair until dawn.",
    "mend_short": "Repairs wait: not enough {what}",
    "mend_lamps": "Repairs wait: wood kept for the lights",
}


class Why(str):
    """A refusal's hint text that knows its REFUSALS code (FC5); compares and prints as the plain text."""
    code = ""


def why_(code, **a):
    w = Why(REFUSALS[code].format(**a))
    w.code = code
    return w

# --- N5 soldiers ------------------------------------------------------------------------------------------------------
WORKER_HP, SOLDIER_HP = 30, 50
BOW_DMG, BOW_CD, BOW_R, TOWER_R = 8, 2.0, 25.0, 30.0
ARROW_SPEED = 30.0  # m/s (flight time = distance / speed)
# The soldier's shoot clip (art 5.7, round 2): 2.07 s, the arrow leaves the string 1.43 s in. A shot holds state 8 for the clip
# and the arrow flies from the loose (fx "arrow" says how long to wait: lo, in ms), so the hit lands when the drawn arrow does.
SHOOT_S, LOOSE_S = 2.07, 1.43  # = fangLogic.ts SHOOT_CLIP_S, SOLDIER_LOOSE
HIT_STILL, HIT_MOVING = 0.95, {"easy": 0.6, "normal": 0.8, "hard": 0.9}  # N12
DODGE_M = 1.0  # step 11: a vampire this far off the spot it was aimed at, unseen at landing, is missed
# --- N17 soldier weapons: one weapon per soldier, one table (game-designer 2026-12-18; cto WT1/WT2). Times x f; reach,
# damage and costs not. `blow` per strike, `every` s between strikes, `first` s from engaging to the first blow,
# `reach` centre to centre, `stop` where the AI halts short of its foe, `guard` the share of a claw / bite / wing blow
# it takes, `beast` the factor on bears, boars and wolves, `window` the ATTACKING state after a blow (the clip plays),
# `code` the view's unit kind code (row[1]; 6 = today's SOLDIER code), `cost` paid at a storehouse. Bow = today's
# archer: shoots only (`_shoot`, `_man_tower`), never melees; its first arrow lands LOOSE_S + flight in.
WEAPONS = {
    "bow": {"blow": BOW_DMG, "every": BOW_CD, "first": LOOSE_S, "reach": BOW_R, "stop": None, "guard": 1.0,
            "beast": 1.0, "window": SHOOT_S, "code": 6, "cost": {"wood": 20}},
    "sword": {"blow": 6, "every": 1.0, "first": 1.0, "reach": 2.0, "stop": 2.0, "guard": 0.85, "beast": 1.0,
              "window": 0.6, "code": 10, "cost": {"wood": 10, "stone": 5}},
    "axe": {"blow": 14, "every": 2.0, "first": 2.0, "reach": 2.0, "stop": 2.0, "guard": 1.0, "beast": 1.0,
            "window": 1.2, "code": 11, "cost": {"wood": 10, "stone": 5}},
    "pike": {"blow": 5, "every": 1.0, "first": 1.0, "reach": 3.0, "stop": 2.8, "guard": 1.0, "beast": 2.0,
             "window": 0.6, "code": 12, "cost": {"wood": 20}},
}
WEAPON_OF_CODE = {w["code"]: k for k, w in WEAPONS.items()}
ARM_S = LOAD_S  # N17: taking up a weapon at the storehouse door (x f)
NO_STOREHOUSE = REFUSALS["no_storehouse"]
TOWER_BOW = REFUSALS["tower_bow"]


def article(word):
    """"a" or "an" before a word ("an axe", "a pike"): mirrored by the client's fangVillage.article."""
    return "an" if word[:1].lower() in "aeiou" else "a"


def weapon_of(u):
    """A soldier's weapon (a stand-in soldier without one carries the bow: today's code 6); None for the rest."""
    return (u.w or "bow") if u.kind == 6 else None


def storm_total(w, secs=15.0):
    """N12/N17 storm rule: what one soldier of weapon w lands at a nest door in `secs` s from engaging (whole blows;
    the bow's arrows at HIT_STILL from LOOSE_S + 0.5 s flight): axe 98, sword 90, pike 75, bow 53.2."""
    s = WEAPONS[w]
    first = s["first"] + (0.5 if w == "bow" else 0.0)
    blows = int((secs - first) // s["every"] + 1e-9) + 1 if secs >= first else 0
    return blows * s["blow"] * (HIT_STILL if w == "bow" else 1.0)
# formation slots (verifier 5-local #2): followers, builders and gatherers of one job stand on their own spots, rings
# SLOT_M apart around the hero / door / stand spot (6 k spots on ring k, SLOT_RINGS rings = 60 spots), within SLOT_NEAR
SLOT_M, SLOT_RINGS, SLOT_NEAR = 2.0, 4, 0.5
# Wood stands (F4 server fix): a woodcutter's gather slot is a stand at a map tree, CHOP_REACH ahead + the trunk's radius
# at the axe's height from the trunk centre, facing it, so the drawn axe lands on the bark (the client may shift a
# chopper at most 1.5 m, K1). Mirrors arcade-frontend fangLogic.ts CHOP_REACH / TRUNK / TREE_SINK / modelName (the
# worker model per uid); test_fang_village pins both sides. Stands are CHOP_SEP apart (whichever model stands on
# each), on _free_nav spots, out of every other trunk; a tree's sides turn round it in CHOP_TURN steps from the one
# facing the node. Trees count out to CHOP_TREE_NEAR past the node's outermost formation ring (as chopTrees lists).
CHOP_REACH = {"fang-worker": (1.35, 0.75), "fang-worker-girl": (0.9, 0.84)}  # model -> (ahead m, up m)
# (r0 at the foot, r1 at the top, len): the trunk limb from y -0.3 at instance scale 1; trees sit TREE_SINK m deep
TRUNK = {"spruce": (17 * 0.019, 17 * 0.002, 17 * 0.97 + 0.3), "oak": (0.5, 0.36, 4.3), "birch": (0.17, 0.12, 5.8)}
TREE_SINK = 0.2
CHOP_SEP, CHOP_TURN, CHOP_TREE_NEAR, CHOP_TRUNK_GAP, WOOD_STANDS = 0.8, math.pi / 6, 10.0, 0.3, 60


def trunk_radius(kind, scale, h):
    """A tree's trunk radius h m above the ground at instance scale `scale` (fangLogic.ts trunkRadius)."""
    r0, r1, ln = TRUNK[kind]
    f = min(1.0, max(0.0, ((h + TREE_SINK) / scale + 0.3) / ln))
    return (r0 + (r1 - r0) * f) * scale


# step 7 (owner 5015f617 / 18f97712: "gathering resources doesn't work even when standing next to trees"): every drawn
# tree is wood. The map's wood points are a few; a G whose nearest thing is a tree (not a node) opens that tree's grove:
# a wood node at the GROVE_M cell's anchor tree, made on that G (never in a tick), chopped from its GROVE_TREES nearest
# trees. Default jobs, bots and the static view keep the map's own nodes (made at begin; groves come later).
GROVE_M = 12.0
GROVE_TREES = 3
_WOOD_SIDES = {}  # (map hash, wood node x, y, walk spot) -> its trees' sides: map only, so built once per process


def worker_model(uid):
    """The worker model the client draws for villager `uid` (fangLogic.ts modelName)."""
    return "fang-worker-girl" if uid % 2 == 1 else "fang-worker"


STUCK_S, STUCK_M = 1.0, 0.3  # I2b: a walker that got less than STUCK_M closer to its next waypoint in STUCK_S
# (and passed none) asks for a new path
POST_R = 6.0  # a holding soldier this close to a free watchtower mans it

# --- N11 alarm bell ---------------------------------------------------------------------------------------------------
BELL_SEE = 20.0  # a villager this close to the bell who sees a vampire or creature rings it
BELL_HEAR = fang_maps.RADII["bell_hear"]  # step 5: half the 90 m map
BELL_EAR = 20.0  # a hero this close rings it by hand
BELL_CD = 10.0

# unit states in the view (fang.Unit.state): 0 idle, 1 moving, 3 grazing, 4 dead, then
CARRYING = 10  # + the LOADS index of the load: walking home with it
WORKING = 20  # + the LOADS index: chopping, mining, filling, picking, butchering
BUILDING, SHOOTING = 7, 8
REPAIRING = 5  # at a damaged building (6: fang_vampire.TEARING)
FORGING = 25  # the smith at the anvil



class _Shooter:
    """A shooter no longer in the match when its arrow lands (step 10 review R2): what hurt and the logs read."""

    def __init__(self, uid, kind, post, x, y):
        self.uid, self.kind, self.x, self.y = uid, kind, x, y
        self.post = 0 if post else None
        self.alive = False  # gone: nothing answers it (no wake target, no flee from it)
        self.side = HUMANS

class Building:
    __slots__ = ("bid", "kind", "x0", "y0", "x1", "y1", "cx", "cy", "along_x", "stone", "hp", "max", "work", "done",
                 "light", "bell_at", "post", "door", "box", "f", "owner", "owner_uid", "solid", "tear", "struck_t", "broken",
                 "fix", "owe", "mend_paid", "risen", "unshown", "lit_if", "at", "since")

    def __init__(self, bid, kind, x0, y0, x1, y1, f=0, owner=None, owner_uid=0):
        self.bid, self.kind = bid, kind
        self.x0, self.y0, self.x1, self.y1 = x0, y0, x1, y1
        self.cx, self.cy = (x0 + x1) / 2, (y0 + y1) / 2
        self.f = self.at = f  # at: the side a forge is worked from: its front, until a bot's wall takes that ground
        self.along_x = f % 2 == 0  # RO1: the footprint, shade box and occluder come from the swapped (w, d)
        self.since = -1e9  # when it was placed
        self.owner, self.owner_uid = owner, owner_uid  # the player who paid for it (cap, cancel)
        self.solid = False  # a ghost until its first worker-second (N4): no nav block, no shade, can't be hit
        self.tear = 0.0  # step 12: worker-seconds of teardown so far (kept if the workers are called off)
        self.stone = False
        # repairs (fang_repair, RP-R11 / R12): the last blow; a broken bar / fallen brazier (step 11 sets it) and the
        # share of it mended; the fraction owed and the units paid in this repair, per good; mended HP / flag not on
        # the wire yet (RP-R2: shown on a 1 s beat)
        self.struck_t = -1e9
        self.broken = False
        self.fix = 0.0
        self.owe, self.mend_paid = {}, {}
        self.risen = 0.0
        self.unshown = False
        self.lit_if = 1  # would its light burn now if it hadn't fallen (paid at dusk)
        self.hp = self.max = HP.get(kind, 300)
        self.work = 0.0
        self.done = False
        self.light = None  # the torch/brazier's entry in Game.lights ([x, y, r, lit])
        self.bell_at = -1e9
        self.post = None  # the soldier manning a watchtower
        self.door = None  # where workers stand to build / deliver
        self.box = None  # the shade box, once built

    def stage(self):
        """0..3: a site in 3 visible stages (art 5.3), 3 = built."""
        if self.done:
            return 3
        return min(2, int(3 * self.work / BUILD_S.get(self.kind, 1.0)))

    def progress(self):
        return 1.0 if self.done else min(1.0, self.work / BUILD_S.get(self.kind, 1.0))

    def hp_pct(self):
        """RP-R2: the HP on the wire: 100 only when whole, else 5% steps rounded up (never 0, never 100)."""
        hp = self.hp - self.risen
        return 100 if hp >= self.max - 1e-6 else max(5, min(95, 5 * math.ceil(20 * hp / self.max - 1e-9)))

    def row(self):
        """[bid, kind, x0, y0, x1, y1, stone, stage, hp %, f, owner's hero uid (0 none), solid, bar broken / fallen]."""
        return [self.bid, KINDS.index(self.kind) if self.kind in KINDS else 0, round(self.x0, 1), round(self.y0, 1),
                round(self.x1, 1), round(self.y1, 1), int(self.stone), self.stage(), self.hp_pct(),
                self.f, self.owner_uid, int(self.solid), int(self.broken or self.unshown)]


COMPASS = ("east", "north-east", "north", "north-west", "west", "south-west", "south", "south-east")


def stone_workers(workers: int) -> int:
    """Audit item 10 (stone early): ceil(workers / 12) start on the quarry (1v1 1, 2v2 1, 6v6 3)."""
    return -(-workers // 12) if workers > 0 else 0


def stone_slots(s0: int, soldiers: int, n_jobs: int = 4) -> set:
    """The villager indices (0..s0-1, the first `soldiers` are soldiers) that start on the quarry: the round robin's
    berry slots (job 1) beyond the first, then its hunt slots (job 3) beyond the first (R1: only 1v1 needs those; it
    gives up its 2nd hunter, the herds bind hunting, not labour). Water and wood slots are never touched."""
    workers = range(soldiers, s0)
    spare = [i for i in workers if i % n_jobs == 1][1:] + [i for i in workers if i % n_jobs == 3][1:]
    return set(spare[:stone_workers(s0 - soldiers)])


@functools.lru_cache(maxsize=None)
def paid_cost(kind, stone):
    """What was paid for a building: its cost, plus the stone of its upgrade (read only: one dict a kind and tier)."""
    paid = dict(COST.get(kind, {}))
    if stone and kind in UPGRADE:
        paid["stone"] = paid.get("stone", 0) + UPGRADE[kind][0]
    return paid


def shade_box(kind, cx, cy, along_x):
    b = BOX.get(kind)
    if not b:
        return None
    w, d, h = b if along_x else (b[1], b[0], b[2])
    return cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2, h


def carry_rate(s):
    """How a load slows the walk of a villager with skill s (0..1) at it: x0.7 at 0, x1 at 1 (VS-R4)."""
    return CARRY_MULT + (1.0 - CARRY_MULT) * s


def gather_trip_s(d_m, speed="normal", s=0.0):
    """Seconds for one load at a node d metres from the storehouse, at skill s: out at 3 m/s, LOAD_S / (1 + s) at the
    node, back carrying at 2.1 m/s (N1 x0.7; `carry_rate`). The N3 table's 5 / (2d/3 + 5) leaves the carry slowdown
    out; this is what the game does."""
    f = fang_maps.time_factor(speed)
    v = fang_maps.unit_speed(fang_maps.WALK_SPEED, speed)
    return d_m / v + LOAD_S * f / (1.0 + s) + d_m / (v * carry_rate(s))


def upkeep_need(humans):
    return {k: n * humans for k, n in UPKEEP.items()}


def settler_price(strength, s0):
    """SD-R1, the comeback discount: a settler's price in a village of `strength` (living workers + soldiers + settlers
    bought) that started with `s0`. Full price at s0 or more, below it in proportion, rounded up, never under the
    floor. Whole-number arithmetic. Human players only may learn it: it gives the head count away."""
    if s0 <= 0 or strength >= s0:
        return dict(SETTLER)
    return {k: max(SETTLER_MIN[k], -(-n * strength // s0)) for k, n in SETTLER.items()}


def forge_stand(x, y, f):
    """(x, y, degrees): the smith's spot of a forge centred on x, y facing f, and the way it looks. The one place on
    the server that knows it; the client's copy is checked against a shared fixture."""
    dx, dy, a = FORGE_STAND[f]
    return x + dx, y + dy, a


class Village:
    """Mixin: everything here works on `fang.Game`'s units, nav and clock."""

    # ------------------------------------------------------------------------------------------- setup
    def _village_init(self):
        self._groups, self._slot_cache = {}, {}
        self._wood_geo, self._wood_stand_cache = {}, {}  # wood node i -> its trees' sides (static) / (nav_version, stands)
        self._wood_cells = {}  # wood node i -> reads its stand cells' walk bytes (step 5: a bump elsewhere keeps the pick)
        self._groves = {}  # step 7: grove cell -> its wood node's index (made on a G)
        self._fast_said = {}  # step 7: pid -> when "too fast" was last said
        self._site_list = None  # step 8 (FC4): (tick, unfinished sites)
        self._by_kind = None  # step 8 (FC4): (nodes list, its length, kind -> nodes)
        self.posts = {}  # bid -> (x, y): torches, a post to walk round, not a nav block (NAV_FREE)
        self.res = {"food": 0, "water": 0, "wood": 0, "stone": 0}
        self.paths = PathQueue(self.nav)
        self._vc, self._vc_t, self._vc_sent, self._vc_tick = None, -1e9, 0, -1  # `vc`: last out, when, in which tick, counted in
        self._vc_first = set()  # players whose next view has it
        self._vc_lights = (None, 0)
        self.bush_out, self.bush_tick = None, 0  # what of `bush` last went out as changed, and in which tick (N1c)
        self.nodes = []  # {"i", "kind", "x", "y", "amt" (bushes only), "patch"}
        self.settlers = 0
        self.vseats = 0  # vampire seats at the start (SD1: the bot village's settler limit)
        self.bot_settlers = 0  # settlers a bot village bought this match
        self._settler_next = 0.0  # the next second a bot village may buy one
        self.arrows = []  # in flight: [land_t, target uid, hit, dmg, shooter kind, shooter uid, from a tower post, x, y,
        # the target's spot at the draw (step 11)]
        self.tick_no = 0
        self.vcap = 0
        self.bot_plan_day = 0
        self.meat_day = 0  # meat brought home since dawn (rule D of the targets)
        self._no_game = False  # a default hunter found every herd at its floor today: what the targets know of the game
        self.herd_floor = []  # per herd: what default hunters leave (spare_floor of its size at match start)
        self.carcasses = {}
        self._herds = None  # (tick_no, per-herd animal lists): T2, built once a tick
        self._hunters = None  # dead animal uid -> the hunter butchering it
        self._place_t = {}  # pid -> the times of its place acts in the last second (PLACE_RATE)
        self._to_solid = []  # sites that reached their first worker-second this tick (one nav bump for all, RO4)
        self._gone_t = {}  # pid -> when it last lost the connection (`_person`)
        self._follow_t = {}  # pid -> the times of its follow / hold acts in the last second (FOLLOW_RATE)
        self._follow_lay = {}  # (("follow", hero uid), group size) -> (x, y, slots) laid out around the hero there
        self._fpaths = {}  # hero uid -> the group's shared follow path (FO4): {"at", "req", "path", "tick", "t"}
        self._upgrading = {}  # bid -> uid of the follower walking there to upgrade it (paid at the click, FO2)
        self._arming = {}  # N17: uid -> (weapon, paying pid, then-job or None, "rack" | "paid"): walking to a storehouse to arm
        # (VS-R19: what it took, and gets back)
        self._fol_seq = 0  # N17: follow order (the Arm row arms the newest follower)
        self._bidx = {}  # cto WT1: (i, j) 4 m bucket -> buildings touching it (fang_vampire.reach_blocked)
        self.beast_alarm = False  # N17 Hard: a creature struck a wall or a bell rang for a bear / boar (event flag)
        self.arm_plans = {}  # N17 bots: what a bot village planned (("axes", pid) -> day, "pikes") so it is made once
        self._arm_next = 0.0  # N17 bots: the next second a bot village may arm
        self.tower_crew = {}  # N17 Normal+: tower bid -> the bow sent to man it
        self.tower_armed = {}  # beside people: tower bid -> the day a bot armed a worker for it
        self.huddle_hits = 0  # N17: blows the huddle's sword guards landed on a vampire tonight (the summary line)

    def _village_begin(self, h, v):
        s0 = 4 * h + 4 * v  # N2
        self.s0 = s0
        self.vseats = v
        self.vcap = min(self.MAX_VILLAGERS, s0 + 12)
        humans = s0 + h
        self.res = {"food": 2 * humans, "water": 2 * humans, "wood": 200, "stone": 20}  # N3 starting stock
        self._make_nodes()
        self._refill_berries()
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        sx, sy = self.m["village"]["storehouse"]
        self.place_building("storehouse", sx, sy, along_x=True, done=True)
        # the starter ring of torches on the enclosure radius (4b look), as torch buildings (they burn wood at dusk)
        r = fang_maps.enclosure_r(s0)
        n = self.starter_torches(s0)  # ceil(P / 18): no dark metres on the wall face (N13)
        for k in range(n):
            a = 2 * math.pi * (k + 0.5) / n
            self.place_building("torch", vx + r * math.cos(a), vy + r * math.sin(a), done=True)
        # first-10-minutes audit item 7 (2026-12-20): the ring torches stand r = 10 + 0.15 S0 out, past their own 10 m
        # reach of the centre, so the village centre, where the heroes start and the night huddle gathers, was a dark
        # gap between the discs. The hearth torch at the centre makes it the brightest spot (a plain torch: it burns
        # its 2 wood a night and can go out like the others).
        self.place_building("torch", vx, vy, done=True)
        # villagers: round(S0/4) soldiers, the rest workers, around the storehouse; workers start on water, berries,
        # wood and hunting (round robin) so a village nobody orders still eats (berries alone give 15 food a day at 1v1
        # against 18 needed: N3 hunting gap). The default hunter spares each herd down to its floor (spare_floor) so the herds regrow;
        # soldiers hold by the storehouse
        soldiers = round(s0 / 4)
        bows = self.tower_count()  # N17 start kit: a bow for every planned tower, swords for the rest
        jobs = [self._nearest_node("water", sx, sy), self._nearest_node("berries", sx, sy),
                self._nearest_node("wood", sx, sy), "hunt"]
        quarry = self.quarry_node()  # audit item 10 (stone early): ceil(workers / 12) start on the quarry
        stoners = stone_slots(s0, soldiers, len(jobs)) if quarry is not None else set()
        for i in range(s0):
            a = 2 * math.pi * i / max(1, s0)
            x, y = self._walkable(sx + 9 * math.cos(a), sy + 9 * math.sin(a))
            u = self.spawn(self.SOLDIER if i < soldiers else self.VILLAGER, HUMANS, x, y)
            if u is None:
                break
            if u.kind == self.SOLDIER:
                u.job = ("hold", x, y)
                u.w = "bow" if i < bows else "sword"
            else:
                n = quarry if i in stoners else jobs[i % len(jobs)]
                u.job = ("hunt", None, True) if n == "hunt" else ("gather", n["i"]) if n else None

    def quarry_node(self):
        """The quarry: the map's stone node that is not the small face (audit item 10)."""
        return next((n for n in self._node_index().get("stone", ()) if not n.get("face")), None)

    def quarry_place(self):
        """Where the quarry is, as a player reads it: (compass side of the village, walk seconds from the storehouse
        at this speed). The refusal for stone names it (audit item 10)."""
        q = self.quarry_node()
        return self._node_place(q) if q is not None else None

    def woods_place(self):
        """The same for the wood nearest the storehouse."""
        n = self._nearest_node("wood", *self.m["village"]["storehouse"])
        return self._node_place(n) if n is not None else None

    def _node_place(self, q):
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        sx, sy = self.m["village"]["storehouse"]
        a = math.degrees(math.atan2(q["sy"] - vy, q["sx"] - vx)) % 360  # map y runs north
        side = COMPASS[int((a + 22.5) // 45) % 8]
        walk = math.hypot(q["sx"] - sx, q["sy"] - sy) / fang_maps.unit_speed(fang_maps.WALK_SPEED, self.speed)
        return f"{side} of the village", round(walk)

    def _short(self, what):
        """The "not enough" refusal; short of stone, it says where the quarry is (audit item 10)."""
        place = self.quarry_place() if "stone" in what else None
        if place is None:
            return why_("short", what=what)
        return why_("short_stone", what=what, place=place[0], s=place[1])

    def _make_nodes(self):
        self.nodes = []
        for r in self.m["resources"]:
            if r["kind"] == "berries":
                for bx, by in r["bushes"]:
                    self._add_node("berries", bx, by, patch=(r["x"], r["y"]))
            else:
                self._add_node(r["kind"], r["x"], r["y"])
                self.nodes[-1]["face"] = bool(r.get("face"))  # the small stone face (the quarry is the other)
        sx, sy = self.m["village"]["storehouse"]
        best = None
        for k in self.nav._cells_in_rect(sx - 50, sy - 50, sx + 50, sy + 50):
            if not self.nav.walk[k]:
                continue
            j, i = divmod(k, self.nav.w)
            if not any(0 <= i + di < self.nav.w and 0 <= j + dj < self.nav.h and self.nav.water[(j + dj) * self.nav.w + i + di]
                       for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                continue
            cx, cy = self.nav.center(k)
            d = math.hypot(cx - sx, cy - sy)
            if best is None or d < best[0]:
                best = (d, cx, cy)
        if best:
            self._add_node("water", best[1], best[2])
        self._wood_geo = {}
        for n in self.nodes:  # cto RV6: the trees' sides (map only) at begin, never in a play tick (T1 p99)
            if n["kind"] == "wood":
                self._wood_sides(n)

    def _node_index(self):
        """FC4: nodes by kind, rebuilt only when the node list grew (a grove on a G) or was replaced."""
        if self._by_kind is None or self._by_kind[0] is not self.nodes or self._by_kind[1] != len(self.nodes):
            idx = {}
            for n in self.nodes:
                idx.setdefault(n["kind"], []).append(n)
            self._by_kind = (self.nodes, len(self.nodes), idx)
        return self._by_kind[2]

    def _add_node(self, kind, x, y, patch=None):
        sx, sy = self._near_walk(x, y)
        self.nodes.append({"i": len(self.nodes), "kind": kind, "x": float(x), "y": float(y), "sx": sx, "sy": sy,
                           "amt": 0 if kind == "berries" else None, "patch": patch})

    def _near_walk(self, x, y, r=8.0):
        """The walkable cell centre nearest x, y (or x, y itself when it is walkable)."""
        k = self.nav.cell_of(x, y)
        if k >= 0 and self.nav.walk[k]:
            return float(x), float(y)
        best = None
        for c in self.nav.cells_near(x, y, r):
            cx, cy = self.nav.center(c)
            d = (cx - x) ** 2 + (cy - y) ** 2
            if best is None or d < best[0]:
                best = (d, cx, cy)
        return (best[1], best[2]) if best else (float(x), float(y))

    def _nearest_node(self, kind, x, y, near=None, within=math.inf):
        best = None
        for n in self._node_index().get(kind, ()):  # FC4: a per-kind index, not a scan of every node
            if kind == "berries" and n["amt"] <= 0:
                continue
            if near is not None and n["patch"] != near:
                continue
            d = math.hypot(n["x"] - x, n["y"] - y)
            if d <= within and (best is None or d < best[0]):
                best = (d, n)
        return best[1] if best else None

    def _refill_berries(self):
        bushes = [n for n in self.nodes if n["kind"] == "berries"]
        # spread the bushes in fruit over the patches (round robin), so every patch has some
        patches = {}
        for n in bushes:
            patches.setdefault(n["patch"], []).append(n)
        order = [p[i] for i in range(max((len(p) for p in patches.values()), default=0)) for p in patches.values()
                 if i < len(p)]
        fruit = min(len(order), math.ceil(1.5 * self.s0 / BERRY_BUSH)) if order else 0
        for i, n in enumerate(order):
            n["amt"] = BERRY_BUSH if i < fruit else 0

    # ------------------------------------------------------------------------------------------- buildings
    def footprint(self, kind, x, y, along_x=True):
        """The nav rect (x0, y0, x1, y1) of `kind` centred near x, y, snapped to whole 2 m cells."""
        w, d = FOOT[kind] if along_x else FOOT[kind][::-1]
        c, ox, oy = self.nav.cell, self.nav.x0, self.nav.y0
        i0 = round((x - ox) / c - w / 2)
        j0 = round((y - oy) / c - d / 2)
        return ox + i0 * c, oy + j0 * c, ox + (i0 + w) * c, oy + (j0 + d) * c

    def can_place(self, kind, x, y, along_x=True, hero=None, owner=None, f=None):
        """None when `kind` may stand there now, else the reason (the HUD hint slot shows it). Order (RO4 S2): the
        spot, then the caps (MAX_SITES for `owner`, buildings, lights), then the stock. `f` (0-3) the facing (default:
        0 along x, 1 across): a forge needs room for its smith on that side."""
        if kind not in COST:
            return "unknown"
        f = (0 if along_x else 1) if f is None else f
        along_x = f % 2 == 0
        x0, y0, x1, y1 = self.footprint(kind, x, y, along_x)
        px0, py0, px1, py1 = self.play
        if not (px0 + 2 <= x0 and x1 <= px1 - 2 and py0 + 2 <= y0 and y1 <= py1 - 2):
            return why_("bounds")
        if hero is not None and math.hypot((x0 + x1) / 2 - hero.x, (y0 + y1) / 2 - hero.y) > COMMAND_R:
            return why_("far")
        cells = self.nav._cells_in_rect(x0, y0, x1, y1)
        there = [b.kind for b in self.buildings.values() if b.x0 < x1 and x0 < b.x1 and b.y0 < y1 and y0 < b.y1]
        if there:  # a ghost site blocks no nav, but nothing is built on top of it
            return why_("torch" if any(k in NAV_FREE for k in there) else "blocked")
        if not cells or any(not self.nav.walk[k] or self.nav.gate[k] or self.nav.water[k] for k in cells):
            return why_("blocked")
        for a in self.m["nest_areas"]:
            for s in a["spots"]:
                if x0 - NEST_CLEAR <= s["x"] <= x1 + NEST_CLEAR and y0 - NEST_CLEAR <= s["y"] <= y1 + NEST_CLEAR:
                    return why_("blocked")
        yards = self._yards(cells)
        if any(self._yard_gives(b, cells, kind, owner) is None for b in yards):
            return why_("forge_yard")
        walks = {self.smithies[b.bid].smith for b in yards if b.bid in self.smithies}  # at work there: it walks over to the side
        if kind == "forge" and not self._smith_room(x0, y0, x1, y1, f):
            return why_("forge_front")
        seen = self.seen[HUMANS]
        for u in self.units.values():  # CL3/S3: only your own side and what your side sees block a spot; a hidden
            # vampire or animal never does (the answer is the same as on empty ground), it is pushed out on placing
            if u.alive and (u.side == HUMANS or u.uid in seen) and not (u.uid in walks and u.job and u.job[0] == "forge") and \
                    x0 - 0.5 <= u.x <= x1 + 0.5 and y0 - 0.5 <= u.y <= y1 + 0.5:
                return why_("occupied")
        if owner is not None and sum(1 for b in self.buildings.values() if b.owner == owner and not b.done and
                                     b.bid not in self.plan_sites and b.bid not in self.light_sites) >= MAX_SITES:
            return why_("sites")
        if len(self.buildings) >= self.MAX_BUILDINGS:
            return why_("buildings")
        if kind in LIGHT_R and len(self.lights) >= self.MAX_LIGHTS:
            return why_("lights")
        if kind in LIGHT_R and self.lit_share((x0 + x1) / 2, (y0 + y1) / 2, LIGHT_R[kind]) > LIT_CAP + 1e-9:
            return why_("lit_cap")
        if not self._afford(COST[kind]):
            return self._short(" and ".join(k for k, n in COST[kind].items() if self.res[k] < n))
        return None

    def _smith_cell(self, cx, cy, f):
        """The nav cell a forge's smith stands in."""
        return self.nav.cell_of(*forge_stand(cx, cy, f)[:2])

    def _yard_gives(self, forge, cells, kind, owner):
        """The side (0-3) the work at this forge moves to when `kind` takes the ground before it, or None: it stays, and the
        piece is refused. Only a bot's wall or gate has that right, over a person's forge ("Numbers (TP)" item 13): the
        forge itself stays as it is, front and all. Left or right of the front, the nearer to the village's middle, then the
        back; a front built over before is no side to go back to."""
        if kind not in ("wall", "gate") or owner not in self.bots or forge.owner is None or forge.owner in self.bots:
            return None
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]

        def rank(f):
            x, y, _ = forge_stand(forge.cx, forge.cy, f)
            return f == (forge.f + 2) % 4, math.hypot(x - vx, y - vy)
        return min((f for f in range(4) if f != forge.f and self._smith_cell(forge.cx, forge.cy, f) not in cells and
                    self._smith_room(forge.x0, forge.y0, forge.x1, forge.y1, f, forge)), key=rank, default=None)

    def _yards(self, cells):
        """The forges, sites too, whose work is done on one of these cells."""
        return [b for b in self.buildings.values() if b.kind == "forge" and self._smith_cell(b.cx, b.cy, b.at) in cells]

    def _smith_room(self, x0, y0, x1, y1, f, but=None):
        """VS-R15: the smith's cell of a forge on this footprint is open ground in the play area, with nothing on it: no
        building, site or post, and no other smith's cell (`but`: that forge's own doesn't count). Who stands there doesn't matter (CL3)."""
        nav, c = self.nav, self.nav.cell / 2
        k = self._smith_cell((x0 + x1) / 2, (y0 + y1) / 2, f)
        if k < 0 or not nav.walk[k] or nav.gate[k] or nav.water[k]:
            return False
        x, y = nav.center(k)
        px0, py0, px1, py1 = self.play
        return px0 <= x - c and x + c <= px1 and py0 <= y - c and y + c <= py1 and not any(
            b.x0 < x + c and x - c < b.x1 and b.y0 < y + c and y - c < b.y1 or
            b.kind == "forge" and b is not but and self._smith_cell(b.cx, b.cy, b.at) == k for b in self.buildings.values())

    def _lit_pools(self):
        """(x, y, r) of every light, built or a site (a site will burn once built: the cap counts it now)."""
        out = [(lx, ly, r) for lx, ly, r, _lit in self.lights]
        out += [(b.cx, b.cy, LIGHT_R[b.kind]) for b in self.buildings.values() if b.kind in LIGHT_R and b.light is None]
        return out

    def lit_share(self, x=None, y=None, r=None):
        """The share of the play area inside the union of the lit pools (LIT_CELL raster, cell centres), with one more
        pool at x, y of radius r when given. The mask of today's pools is cached until they change."""
        px0, py0, px1, py1 = self.play
        w, h = int(round((px1 - px0) / LIT_CELL)), int(round((py1 - py0) / LIT_CELL))
        pools = self._lit_pools()
        key = tuple(sorted(pools))
        cache = getattr(self, "_lit_mask", None)
        if cache is None or cache[0] != key:
            mask = bytearray(w * h)
            for lx, ly, lr in pools:
                self._lit_disc(mask, w, h, lx, ly, lr, True)
            cache = self._lit_mask = (key, mask, sum(mask))
        lit = cache[2]
        if r is not None:
            lit += self._lit_disc(cache[1], w, h, x, y, r, False)
        return lit / (w * h)

    def _lit_disc(self, mask, w, h, x, y, r, mark):
        """Cells of the disc not yet lit in `mask` (set them when `mark`)."""
        px0, py0 = self.play[0], self.play[1]
        c = LIT_CELL
        n = 0
        j0, j1 = max(0, int((y - r - py0) / c)), min(h - 1, int((y + r - py0) / c))
        r2 = r * r
        for j in range(j0, j1 + 1):
            dy = py0 + (j + 0.5) * c - y
            rest = r2 - dy * dy
            if rest < 0:
                continue
            half = math.sqrt(rest)
            i0 = max(0, math.ceil((x - half - px0) / c - 0.5))
            i1 = min(w - 1, math.floor((x + half - px0) / c - 0.5))
            row = j * w
            for i in range(i0, i1 + 1):
                if not mask[row + i]:
                    n += 1
                    if mark:
                        mask[row + i] = 1
        return n

    def _afford(self, cost):
        return all(self.res[k] >= n for k, n in cost.items())

    def townsfolk(self):
        """Living workers + soldiers. With `self.settlers` it is the village's strength (SD-R2): the cap, the settler
        price and the bot count this; a person's price and view count `townsfolk_known`."""
        return sum(1 for v in self.units.values() if v.alive and v.kind in (self.VILLAGER, self.SOLDIER))

    def townsfolk_known(self):
        """`townsfolk` as far as the village knows (UD-R5): who fell unseen is one of them until it learns of it."""
        return self.townsfolk() + len(self.away)

    def buy_settler(self, strength, keep=None):
        """Buys one settler at the price of this moment; None, or why not (nothing paid). `keep`: goods that must be
        left after paying (the bot's reserve)."""
        if strength >= self.vcap:
            return why_("full")
        price = settler_price(strength, self.s0)
        short = [k for k, n in price.items() if self.res[k] - n < (keep or {}).get(k, 0)]
        if short:
            return self._short(" and ".join(short))
        self._pay(price)
        self.settlers += 1
        return None

    def _pay(self, cost):
        for k, n in cost.items():
            self.res[k] -= n

    def is_hearth(self, b) -> bool:
        """The starter hearth torch at the village centre (audit item 7), not one of the ring's."""
        return b.kind == "torch" and math.hypot(b.cx - self.m["village"]["x"], b.cy - self.m["village"]["y"]) < 1.5

    def place_building(self, kind, x, y, along_x=True, done=False, pay=False, hero=None, f=None, owner=None,
                       plan=False, light=False):
        """Put a building (a site, or `done`) on the grid; None past a cap or where it can't stand. `f` (0-3) the
        facing (default: 0 along x, 1 across); a site is a ghost (no nav, no shade) until its first worker-second. `plan`: a
        plan builder's site for person `owner`, whose own MAX_SITES it leaves alone (TP-R16); `light`: the lights
        target's, the same (ST-R7)."""
        f = (0 if along_x else 1) if f is None else f
        along_x = f % 2 == 0
        if (pay or hero is not None) and self.can_place(kind, x, y, along_x, hero, None if plan or light else owner, f) is not None:
            return None
        if len(self.buildings) >= self.MAX_BUILDINGS or (kind in LIGHT_R and len(self.lights) >= self.MAX_LIGHTS):
            return None
        if pay:
            self._pay(COST[kind])
        x0, y0, x1, y1 = self.footprint(kind, x, y, along_x)
        cells = self.nav._cells_in_rect(x0, y0, x1, y1)
        gives = [(o, at) for o in self._yards(cells) if (at := self._yard_gives(o, cells, kind, owner)) is not None]
        bid = self._new_bid()
        b = Building(bid, kind, x0, y0, x1, y1, f, owner, hero.uid if hero is not None else self.by_pid.get(owner, 0) if plan else 0)
        b.since = self.t
        if plan:
            self.plan_sites.add(bid)
        if light:
            self.light_sites.add(bid)
        self.buildings[bid] = b
        self.bucket_add(b)
        b.hp = b.max * SITE_HP0
        b.door = self._door(b)
        for o, at in gives:
            o.at = at
            self.forge_moved(o)
        self.static_version += 1
        if done:
            self._complete(b, quiet=True)
        if self.started:
            self._side_sees_buildings(VAMPIRES, only=[b])
            self._side_sees_buildings(HUMANS, only=[b], force=hero is not None or plan or light)  # the placer sees its own site
        return b

    def _solidify(self, b, bump=True):
        """A ghost site turns solid (N4, RO4): nav block (posts for torches), units in the footprint step out, its
        SH2 shade box (SH4 dynamic layer). `bump`: one nav_version bump (a batch bumps once for all)."""
        if b.solid:
            return
        b.solid = True
        if b.kind in NAV_FREE:
            self.posts[b.bid] = (b.cx, b.cy)
        else:
            self.nav.add_building(b.bid, b.x0, b.y0, b.x1, b.y1, 0.0, gate=b.kind == "gate", bump=bump)
        self._push_out(b)
        box = shade_box(b.kind, b.cx, b.cy, b.along_x)
        if box:
            b.box = box
            self.shade.add_box(("b", b.bid), *box)
        self.static_version += 1

    def _solidify_batch(self):
        """RO4: every site that reached its first worker-second this tick, with one nav_version bump."""
        if not self._to_solid:
            return
        batch, self._to_solid = self._to_solid, []
        for b in batch:
            if b.bid in self.buildings:
                self._solidify(b, bump=False)
        self.nav.nav_version += 1

    def cancel_site(self, pid, bid):
        """N4: a player's own unbuilt site goes; 100% of its cost back before work starts, else floor((1 - progress)
        x cost) per good. A person may cancel a bot's and any plan piece too (TP-R17). Anything else (built, another
        player's, unknown) is a no-op (S2). True when cancelled."""
        b = self.buildings.get(bid) or self.lost_known(bid)  # one gone unseen: as if it stood, refund and all
        if b is None or b.done or b.owner != pid and not self.may_undo(pid, b):
            return False
        if pid not in self.bots:
            self._person_removed(b)
        left = 1.0 - b.progress() if b.work > 0 else 1.0
        for k, n in COST[b.kind].items():
            self.res[k] += math.floor(left * n + 1e-9)
        self.destroy_building(bid)
        if self.hrows.pop(bid, None) is not None:  # they took it away themselves: a second cancel finds nothing
            self.lost_builds.pop(bid, None)
            self.hknown_ver += 1
            self.mend_rebuild()
        return True

    def _place_rate_ok(self, pid):
        """PLACE_RATE place acts per player per second; every act counts, refused or not (RO4)."""
        ts = [t for t in self._place_t.get(pid, ()) if self.t - t < 1.0]
        ok = len(ts) < PLACE_RATE
        ts.append(self.t)
        self._place_t[pid] = ts[-PLACE_RATE * 2:]
        return ok

    def _push_out(self, b):
        """Units the new footprint covers (hidden ones: can_place doesn't see them) step to the nearest free cell
        outside it; a gate only pushes those it shuts out (non-humans)."""
        nav = self.nav
        if b.kind in NAV_FREE:  # a post: only who stands on it steps off
            for u in self.units.values():
                if u.alive and math.hypot(u.x - b.cx, u.y - b.cy) < TORCH_POST_R:
                    a = math.atan2(u.y - b.cy, u.x - b.cx) if (u.x, u.y) != (b.cx, b.cy) else 0.0
                    u.x, u.y = b.cx + math.cos(a) * TORCH_POST_R, b.cy + math.sin(a) * TORCH_POST_R
            return
        for u in self.units.values():
            if not u.alive or not (b.x0 - 0.5 <= u.x <= b.x1 + 0.5 and b.y0 - 0.5 <= u.y <= b.y1 + 0.5):
                continue
            if b.kind == "gate" and u.side == HUMANS:
                continue
            free = [k for k in nav.cells_near(u.x, u.y, 8) if not nav.gate[k]
                    and not (b.x0 - 0.5 <= nav.center(k)[0] <= b.x1 + 0.5 and b.y0 - 0.5 <= nav.center(k)[1] <= b.y1 + 0.5)]
            if free:
                u.x, u.y = nav.center(min(free, key=lambda k: math.hypot(nav.center(k)[0] - u.x, nav.center(k)[1] - u.y)))
                u.path, u.dest, u.goal = [], None, None

    def _new_bid(self):
        self.bid_seq = getattr(self, "bid_seq", 0) + 1
        return self.bid_seq

    def _door(self, b, walk=None, side=None, fits=None):
        """A walkable spot next to the footprint on its door / ladder side (RO1: DOOR_DIR[f], the model's +z face);
        another side only when that one is blocked. `walk`: another walk grid than the real one;
        `side`: another side than its front. `fits(x, y)`: only spots it allows, None when there is none."""
        walk = self.nav.walk if walk is None else walk
        dx, dy = DOOR_DIR[b.f if side is None else side]
        best = None
        for k in self.nav._cells_in_rect(b.x0 - 3, b.y0 - 3, b.x1 + 3, b.y1 + 3):
            if not walk[k]:
                continue
            cx, cy = self.nav.center(k)
            if b.x0 < cx < b.x1 and b.y0 < cy < b.y1:
                continue
            if fits is not None and not fits(cx, cy):
                continue
            out = (cx - b.cx) * dx + (cy - b.cy) * dy  # how far out on the door side
            off = (b.x1 - b.x0) / 2 if dx else (b.y1 - b.y0) / 2
            d = math.hypot(cx - b.cx, cy - b.cy) + (0 if out > off else 100)
            if best is None or d < best[0]:
                best = (d, cx, cy)
        return (best[1], best[2]) if best else None if fits is not None else (b.cx, b.cy)

    def _complete(self, b, quiet=False):
        b.done = True
        b.work = BUILD_S.get(b.kind, 0.0)
        self._to_solid = [x for x in self._to_solid if x is not b]
        self._solidify(b)  # a caster from now on (6a's moving shade sees it, SH7), if not since its first worker-second
        if quiet:  # set down finished (the starter storehouse and torches, a bot brazier)
            b.hp = b.max
        if b.kind in LIGHT_R:
            b.light = [round(b.cx, 1), round(b.cy, 1), LIGHT_R[b.kind], 1]
            self.lights.append(b.light)
        if b.kind == "forge":
            self.forge_built(b)
        self.static_version += 1
        if not quiet:
            self.emit("built", b=b.bid, kd=b.kind, side=HUMANS)

    def destroy_building(self, bid):
        b = self.buildings.pop(bid, None)
        if b is None:
            return
        if bid in self.hrows:
            self.lost_builds[bid] = b
        self.bucket_remove(b)
        if self.posts.pop(bid, None) is None and bid in self.nav.buildings:
            self.nav.remove_building(bid)
            if b.kind == "gate":
                self._vgate_dirty = True  # RP-R15: shut on their paths until they see it gone
        if b.box:
            self.shade.remove(("b", bid))
        if b.light is not None and b.light in self.lights:
            self.lights.remove(b.light)
        if b.post is not None and b.post in self.units:
            self.units[b.post].post = None
        if b.kind == "forge":
            self.forge_check()
        self.static_version += 1

    def lost_known(self, bid):
        """A building that is gone while the humans, who haven't seen it, still remember it; else None. An order on it
        goes as if it stood until one of them sees the gap."""
        return self.lost_builds.get(bid) if bid in self.hrows else None

    def upgrade(self, b):
        st, hp = UPGRADE[b.kind]
        if b.stone or not b.done or self.res["stone"] < st:
            return False
        self.res["stone"] -= st
        self._apply_upgrade(b)
        return True

    def _apply_upgrade(self, b):
        hp = UPGRADE[b.kind][1]
        b.stone = True
        b.hp = round(b.hp * hp / b.max)
        b.max = hp
        self.static_version += 1

    def storehouses(self):
        return [b for b in self.buildings.values() if b.kind == "storehouse" and b.done]

    # ------------------------------------------------------------------------------------------- acts (cto S1/S2)
    def refuse(self, pid, why, k="noorder"):
        """FC5: a refused act's reason (a Why: REFUSALS code + text) to that player's HUD hint slot, to them only."""
        if pid is None or pid in self.bots:
            return
        if getattr(why, "code", "") == "too_fast":  # a flood of dropped acts says so once a second, not per act
            if self._fast_said.get(pid, -9.0) > self.t - 1.0:
                return
            self._fast_said[pid] = self.t
        self.emit(k, side=HUMANS, to=pid, why=str(why), c=getattr(why, "code", "") or "")

    def burn_refusal(self, u, wood_needed):
        """Why I (burn a nest) did nothing for hero u, in start_burn's order (step 7, FC5)."""
        if u.act is not None:
            return why_("busy_hero")
        if self.night():
            return why_("burn_night")
        spot = self.nest_spot_near(u.x, u.y)
        if spot is None:
            return why_("no_nest")
        if self.burnt.get(spot, -1) > self.t:
            return why_("burnt")
        return why_("short", what="wood") if self.res["wood"] < wood_needed else None

    def village_act(self, pid, u, t, msg):
        """A human player's economy act; `u` is their living hero. A malformed act is a silent no-op (S2); every act a
        real client sends that does nothing says why (step 7, FC5: `refuse`, the hint slot, to that player only)."""
        if u.side != HUMANS:
            return
        if t in ("follow", "unfollow", "cmd"):  # step 8 (FC1); FC3: one limiter with F / H / G / T / E
            if not self._follow_rate_ok(pid):
                self.refuse(pid, why_("too_fast"))
                return
            why = self.follow_act(u, msg) if t == "follow" else self.unfollow_act(u, msg) if t == "unfollow" else \
                self.cmd_act(u, msg)
            if why:
                self.refuse(pid, why)
        elif t == "order":
            o = msg.get("o")
            if o not in ("follow", "gather", "build", "hold", "hunt", "lock"):
                return
            if not self._follow_rate_ok(pid):  # FC3: every order shares the limiter (refused ones count)
                self.refuse(pid, why_("too_fast"))
                return
            if o in ("follow", "hold"):
                why = self.follow(u, msg) if o == "follow" else self.hold(u)
            elif o == "lock":
                why = self.lock_act()
            else:
                x, y = num(msg.get("x"), u.x, -1e4, 1e4), num(msg.get("y"), u.y, -1e4, 1e4)
                why = self.order(u, o, x, y)
            if why:  # verifier 5-local #4 / FO2: nothing done says why (step 7: in the hint slot)
                self.refuse(pid, why)
        elif t == "place":  # RO4 S2 order: rate, f / kind / position, caps, stock; any refusal pays nothing
            if not self._place_rate_ok(pid):
                self.refuse(pid, why_("too_fast"), "refused")
                return
            kind, f = msg.get("k"), msg.get("f")
            if not isinstance(kind, str) or kind not in COST or type(f) is not int or not 0 <= f < FACINGS:  # RO1: `r` is gone, not aliased
                return
            x, y = num(msg.get("x"), math.nan, 0, 2000), num(msg.get("y"), math.nan, 0, 2000)
            if math.isnan(x) or math.isnan(y):
                return
            why = self.can_place(kind, x, y, hero=u, owner=pid, f=f)
            if why is not None:  # verifier 5-local #3: the reason goes to the HUD hint slot of whoever tried
                self.refuse(pid, why, "refused")
                return
            # step 8 (planner call 3): a site no longer needs a follower; with no worker following it waits for a
            # builder (a worker told to Build it, or E later)
            b = self.place_building(kind, x, y, f=f, pay=True, hero=u, owner=pid)
            if b is not None and self._no_worker(u) is None:  # FO2: the follower is chosen in the call that paid
                self._assign(u, ("build", b.bid), b.cx, b.cy)
        elif t == "cancel":
            if isinstance(msg.get("b"), int) and not isinstance(msg.get("b"), bool):
                self.cancel_site(pid, msg["b"])
        elif t == "upgrade":
            b = self.buildings.get(msg.get("b")) if isinstance(msg.get("b"), int) else None
            if b is None or b.kind not in UPGRADE or math.hypot(b.cx - u.x, b.cy - u.y) > COMMAND_R:
                self.refuse(pid, why_("no_wall"))
                return
            why = why_("stone_done") if b.stone else why_("unbuilt") if not b.done else \
                why_("upgrading") if b.bid in self._upgrading else \
                self._short("stone") if self.res["stone"] < UPGRADE[b.kind][0] else self._no_worker(u)
            if why:
                self.refuse(pid, why)
                return
            self.res["stone"] -= UPGRADE[b.kind][0]  # FO2: paid in the call that picks the follower
            v = self._assign(u, ("upgrade", b.bid), b.cx, b.cy)
            self._upgrading[b.bid] = v.uid  # it walks there, then the upgrade happens
        elif t == "settler":
            why = self.buy_settler(self.townsfolk_known() + self.settlers)  # SD-R3: whatever else the message says is ignored
            if why:
                self.refuse(pid, why)
        elif t == "arm":
            self.arm_act(pid, u, msg)
        elif t == "forge":  # VS-R18, R20: the orders' limiter
            why = self.forge_act(pid, msg) if self._follow_rate_ok(pid) else why_("too_fast")
            if why:
                self.refuse(pid, why)
        elif t == "plan":  # TP-R9: a vote on the town plan, or a proposal
            why = self.plan_act(pid, u, msg)
            if why:
                self.refuse(pid, why)
        elif t == "ring":
            bell = min((b for b in self.buildings.values() if b.kind == "bell" and b.done),
                       key=lambda b: math.hypot(b.cx - u.x, b.cy - u.y), default=None)
            if bell is None or math.hypot(bell.cx - u.x, bell.cy - u.y) > BELL_EAR:
                self.refuse(pid, why_("no_bell"))
                return
            self.ring(bell, force=True)

    # ------------------------------------------------------------------------------------------- N17 arming (cto WS1)
    def arm_act(self, pid, hero, msg):
        """The Arm row's click: your newest follower (no unit id from the client) walks to the nearest storehouse door
        and takes up weapon `w` there (ARM_S x f). Checks in order, all before paying: rate, weapon, follower (a worker
        or a soldier with another weapon), a done storehouse, stock. A second click while it walks replaces the order:
        the first price back exactly once, the new one paid in the same call; too little stock even with that refund
        leaves the first order standing. Every refusal pays nothing and says why in the hint slot (to=pid)."""
        if not self._follow_rate_ok(pid):
            self.refuse(pid, why_("too_fast"), "armno")
            return
        w = msg.get("w")
        if type(w) is not str or w not in WEAPONS:
            return
        why = self._arm_check(hero, w)
        if isinstance(why, str):
            self.refuse(pid, why, "armno")
            return
        v = why
        old = self._arming.get(v.uid)
        if old is not None and old[0] == w:
            return  # the same weapon again: nothing changes
        back = WEAPONS[old[0]]["cost"] if old is not None and old[3] == "paid" else {}
        cost = WEAPONS[w]["cost"]
        short = {k: n - self.res[k] - back.get(k, 0) for k, n in cost.items() if self.res[k] + back.get(k, 0) < n}
        if short and not self.rack[w]:
            self.refuse(pid, self._short(" and ".join(f"{k} ({n} more)" for k, n in short.items())), "armno")
            return
        if old is not None:
            self._arm_back(self._arming.pop(v.uid))  # the replaced order's price or weapon, once
        src = self._arm_take(w)
        self.give_by_hand(pid, v)
        self._start_arm(v, w, pid, src, again=old is not None)
        self.emit("arm", side=HUMANS, to=pid, n=self.name_of(v.uid), w=w, s=0, **({"r": 1} if src == "rack" else {}))

    def _arm_take(self, w):
        """VS-R19: weapon w for an arm order: off the rack for nothing, else its price now. "rack", "paid", or None when
        neither is there."""
        if self.rack_take(w):
            return "rack"
        if not self._afford(WEAPONS[w]["cost"]):
            return None
        self._pay(WEAPONS[w]["cost"])
        return "paid"

    def _arm_back(self, order):
        """An arm order that ends before the weapon is taken up gives back what it took. Whoever calls it has removed the
        order first: replaced, let go, fallen, and nobody else."""
        if order[3] == "rack":
            self.rack_put(order[0])
            return
        for k, n in WEAPONS[order[0]]["cost"].items():
            self.res[k] += n

    def _arm_check(self, hero, w):
        """The follower an Arm click arms, or the hint's reason."""
        fol = self.followers(hero)
        if not fol:
            return why_("no_follower")
        v = max(fol, key=lambda x: (x.fol_n, x.uid))
        if v.kind not in (self.VILLAGER, self.SOLDIER):
            return why_("no_follower")
        if v.kind == self.SOLDIER and (v.w or "bow") == w:
            return why_("carries", name=self.name_of(v.uid), a=article(w), w=w)
        if not self.storehouses():
            return why_("no_storehouse")
        return v

    def _start_arm(self, v, w, pid, src, then=None, again=False):
        """v walks to the nearest storehouse door to take up w, got from `src` (`_arm_take`). A building errand it was on
        waits in its queue (`again`: it was on its way to arm already)."""
        if not again and v.errand and v.job and v.job[0] in ("build", "upgrade"):
            v.errands.insert(0, v.job)
        self._mend_clear(v)
        self._arming[v.uid] = (w, pid, then, src)
        homes = self.storehouses() or [b for k in self.hrows if (b := self.lost_known(k)) is not None and b.kind == "storehouse"]
        sh = min(homes, key=lambda b: (math.hypot(b.cx - v.x, b.cy - v.y), b.bid))
        v.errand, v.fsteer = True, None
        v.job = ("arm", w, sh.bid, None)
        v.path, v.preq, v.dest = [], None, None

    def arm_unit(self, v, w, pid, then=None):
        """A bot village arms its own villager v (N12/N17 bot rules): from the rack or paid now, as the act."""
        if v.uid in self._arming or not self.storehouses():
            return False
        src = self._arm_take(w)
        if src is None:
            return False
        self._start_arm(v, w, pid, src, then)
        return True

    def _arm_step(self, v, think):
        """The arm errand: walk to the storehouse door, ARM_S there, then the weapon (a worker becomes a soldier,
        max HP 30 -> 50 and hp + 20; a soldier's old weapon: its full price back, or once the village had a forge the
        weapon itself onto the rack)."""
        _, w, sid, until = v.job
        b = self.buildings.get(sid)
        pend = self._arming.get(v.uid)
        if pend is None or pend[0] != w:
            self._next_errand(v)
            return
        if b is None or not b.done:
            lost = None if self.bot_village() else self.lost_known(sid)
            if lost is not None:  # gone, and nobody saw it: he goes to look, and sees the gap
                if self._arrive(v, *self._slot(v, *lost.door, lost=lost), think, near=SLOT_NEAR):
                    self._halt(v)
                return
            if not self.storehouses():
                return  # waits: the refund comes when it is let go or falls (the order still stands)
            b = min(self.storehouses(), key=lambda s: (math.hypot(s.cx - v.x, s.cy - v.y), s.bid))
            v.job = ("arm", w, b.bid, None)
            return
        if until is None:
            if self._arrive(v, *self._slot(v, *b.door), think, near=SLOT_NEAR):
                self._halt(v)
                v.job = ("arm", w, sid, self.t + ARM_S * fang_maps.time_factor(self.speed))
            return
        self._halt(v)
        if self.t < until:
            return
        del self._arming[v.uid]
        v.aim = None  # (a target's: it carries the weapon now)
        if v.kind == self.VILLAGER:
            v.kind, v.max, v.hp = self.SOLDIER, SOLDIER_HP, v.hp + (SOLDIER_HP - WORKER_HP)
            if v.carry and not self.bot_village():  # it stands at the door: the load goes in first
                self._put_down(v)
            v.carry, v.prev = None, None
        elif self.rack_on:
            self.rack_put(v.w or "bow")
        else:
            for k, n in WEAPONS[v.w or "bow"]["cost"].items():
                self.res[k] += n  # N17 ruling: the old weapon's full price back (start kits too)
        v.w = w
        if pend[1] is not None and pend[1] not in self.bots:
            self.emit("arm", side=HUMANS, to=pend[1], n=self.name_of(v.uid), w=w, s=1)
        then = pend[2]
        if then is not None:
            v.errands, v.leader = [], None
            v.errand, v.fsteer = False, None
            v.job = then
            v.path, v.preq, v.dest = [], None, None
        else:
            self._next_errand(v)

    def _arm_refunds(self):
        """An arm order whose walker fell or was let go before arming: what it took comes back once (FO3: a fallen
        one's once the paying player learns it is gone; until then neither the stock nor the rack tells)."""
        for uid, order in list(self._arming.items()):
            v = self.believed(uid)
            if v is None and order[1] is None and uid in self.fell and not self.fell[uid].told and not self.bot_village():
                continue  # ST-R7: a target's recruit has no payer: once the village knows
            if v is None:
                self._arm_back(self._arming.pop(uid))  # fallen
            elif not (v.job and v.job[0] == "arm" and v.job[1] == order[0]):
                self._arm_back(self._arming.pop(uid))  # let go

    def _crew(self, hero):
        """The step 5 crew rule (Shift+F): human workers and soldiers within COMMAND_R of the hero, nearest first."""
        out = [v for v in self.units.values() if v.alive and v.side == HUMANS and v.kind in (self.VILLAGER, self.SOLDIER)
               and math.hypot(v.x - hero.x, v.y - hero.y) <= COMMAND_R]
        return sorted(out, key=lambda v: (math.hypot(v.x - hero.x, v.y - hero.y), v.uid))

    def followers(self, hero):
        """FO3: this hero's followers, own units only (alive, on the hero's side), building errands included. For a person
        also who fell unseen, until that player knows (UD-R6): orders and limits answer as if they lived."""
        out = [v for v in self.units.values() if v.alive and v.leader == hero.uid and v.side == hero.side]
        if self.fell and hero.pid not in self.bots and (fallen := self.fallen_followers(hero)):
            out = sorted(out + fallen, key=lambda v: v.uid)
        return out

    def _in_view(self, hero, v):
        """FO1: in this player's current view (today own-side rows; from step 7 the K1 rule)."""
        return not v.hidden and (v.side == hero.side or v.uid in self.seen.get(hero.side, ()))

    def _follow_rate_ok(self, pid):
        """FOLLOW_RATE follow / hold acts per player per second; every act counts, refused or not (FO1)."""
        ts = [t for t in self._follow_t.get(pid, ()) if self.t - t < 1.0]
        ok = len(ts) < FOLLOW_RATE
        ts.append(self.t)
        self._follow_t[pid] = ts[-FOLLOW_RATE * 2:]
        return ok

    def _take(self, hero, v):
        """v follows hero; the job it leaves (gather, hunt, build) is remembered for H (game-designer N4)."""
        self._leave_post(v)
        self.aim_off(v)
        saved = self.night_ordered(v)  # step 10: taken from the light: the day job is what H goes back to
        if saved is not None:
            v.job = saved
        self._mend_off(v)  # RP-R5: a repairer taken along goes back to the job before "Repair"
        if v.job and v.job[0] in ("gather", "build"):
            v.prev = v.job[:2]
        elif v.job and v.job[0] == "hunt":
            v.prev = v.job[:3]
            if self.butchers(v) and not self.bot_village():
                v.prev = v.job  # back to the animal he killed, or its meat is lost
        v.leader, v.errands, v.errand = hero.uid, [], False
        self._fol_seq += 1
        v.fol_n = self._fol_seq
        v.job = ("follow", hero.uid)
        v.path, v.preq, v.dest, v.fsteer = [], None, None, None

    def follow(self, hero, msg):
        """F (FO1): the villager `v` (an id) follows you; Shift+F (`all`) the step 5 crew rule. With neither nobody comes and
        the answer asks who (owner 2026-12-31: a command to a chosen unit, never "random people"). Never another player's follower (`_held_from`); a bot's only when nobody free is left, or named.
        Bad ids: the same silent no-op as an unknown one (S3). Returns the message line's text, or None."""
        mine = len(self.followers(hero))
        if mine >= MAX_FOLLOWERS:
            return why_("max_followers", n=MAX_FOLLOWERS)
        if msg.get("all") is True:
            free = self._free_crew(hero)
            if not free:
                return why_("no_free")
            for v in free[:MAX_FOLLOWERS - mine]:
                self._take(hero, v)
            return None
        vid = msg.get("v")
        if vid is not None:
            v = self.units.get(vid) if type(vid) is int else None
            if v is None or not v.alive or v.side != HUMANS or v.kind not in (self.VILLAGER, self.SOLDIER) or \
                    v.leader == hero.uid or self._held_from(hero, v) or math.hypot(v.x - hero.x, v.y - hero.y) > COMMAND_R or \
                    not self._in_view(hero, v):
                return None
            self._take(hero, v)
            return None
        return why_("follow_who")

    def hold(self, hero):
        """H: only this hero's followers are let go: each goes back to the job F took it off if that job is still valid
        (RO4), else holds where it stands; one on a building errand finishes its queue first."""
        fol = self.followers(hero)
        if not fol:
            return why_("no_follower")
        self._let_go(hero, fol)
        return None

    def _let_go(self, hero, vs):
        """H / Unfollow (step 8): these followers leave the hero, each back to the job F took it off (RO4) or holding
        where it stands; one on a building errand finishes its queue first."""
        tower = False
        for v in vs:
            v.leader = None
            if v.uid in self._arming:  # N17 (FO3): let go before arming: the order ends, its price comes back
                v.errands = [e for e in v.errands if e[0] != "arm"]
                v.job = ("hold", v.x, v.y)
                self._arm_refunds()
                if v.errands:
                    self._next_errand(v)
                    if v.job[0] == "hold":
                        v.stand = v.job, hero.pid
                    continue
                v.errand = False
            if not v.errand:
                self._unfollow(v)
                if v.job[0] == "hold":
                    v.stand = v.job, hero.pid  # led there: that person chose the place
                if v.kind == self.SOLDIER and (v.w or "bow") != "bow" and self._tower_near(v):
                    tower = True
        if tower and hero.pid is not None and hero.pid not in self.bots:
            self.refuse(hero.pid, why_("tower_bow"), "armno")  # it stands at the tower's foot

    # ------------------------------------------------------------------ step 8: select and command (FC1-FC4, FC8)
    @staticmethod
    def _ids(msg):
        """FC1: `v` is a list of 1-20 ints (bools rejected), deduplicated in order; anything else None."""
        v = msg.get("v")
        if type(v) is not list or not 1 <= len(v) <= MAX_PICK or any(type(i) is not int for i in v):
            return None
        return list(dict.fromkeys(v))

    def _person(self, pid):
        """Is pid a person who is here? An idle one is, and one who lost the connection less than AWAY_S ago (a page being
        reloaded); one gone for longer is not, nor is a bot."""
        return pid is not None and pid not in self.bots and \
            (self.connected.get(pid, True) or self.t - self._gone_t.get(pid, -math.inf) < AWAY_S)

    def set_connected(self, pid, connected):
        if self.connected.get(pid, True) and not connected:
            self._gone_t[pid] = self.t
        super().set_connected(pid, connected)

    def _held_from(self, hero, v):
        """TP item 11: does somebody else's order keep v from this hero? A person who is here keeps the villagers that
        follow them or fetch a weapon for them. A bot, or somebody gone, keeps nobody from a person; from a bot, anyone does."""
        lead = self.units.get(v.leader) if v.leader is not None and v.leader != hero.uid else None
        payer = self._arming[v.uid][1] if v.uid in self._arming else hero.pid
        if hero.pid is None or hero.pid in self.bots:
            return lead is not None or v.uid in self._arming
        return lead is not None and self._person(lead.pid) or payer != hero.pid and self._person(payer)

    def _free_crew(self, hero):
        """Who F and Shift+F may take, nearest first: the free ones, then (for a person) the bots'."""
        crew = self._crew(hero)
        free = [v for v in crew if v.leader is None and v.uid not in self._arming]
        return free + [v for v in crew if v not in free and v.leader != hero.uid and not self._held_from(hero, v)]

    def _pickable(self, hero, ids, arming=False):
        """FC2: the ids this player may command: a living human worker or soldier in their view that is their own
        follower, or one nobody holds from them (`_held_from`) within COMMAND_R of their hero, not being armed on their
        own order (unless `arming`). Every other id (unknown, dead, another player's follower, too far, a vampire) is
        skipped alike: one reply for all of them."""
        fallen = {f.uid: f for f in self.fallen_followers(hero)}  # UD-R6: to this player they follow still
        vs = [fallen.get(i) or self.units.get(i) for i in ids]
        return [v for v in vs if v is not None and v.alive and self._may_order(hero, v, arming)]

    def _may_order(self, hero, v, arming=False):
        if v.side != HUMANS or hero.side != HUMANS or v.kind not in (self.VILLAGER, self.SOLDIER) or not self._in_view(hero, v):
            return False
        if self._busy_arming(hero, v) and not arming:
            return False
        return v.leader == hero.uid or \
            not self._held_from(hero, v) and math.hypot(v.x - hero.x, v.y - hero.y) <= COMMAND_R

    def _busy_arming(self, hero, v):
        """v fetches a weapon on this hero's own order: it goes on with that."""
        return v.uid in self._arming and (v.leader == hero.uid or self._arming[v.uid][1] == hero.pid)

    def _order_answer(self, hero, ids, vs, worker=False):
        """TP item 11, the answer tells the truth: `vs` of the picked `ids` take the order. None: all who can do this work
        (`worker`: soldiers can't) take it, and the page's own line stands; else the Why that replaces it. One who fell
        unseen is counted as he was (UD-R6), body or no body: only the village's own news says he is gone. Who fetches a
        weapon for this player doesn't take it, and the answer says so: he comes later."""
        if hero.pid is None or hero.pid in self.bots:
            return None if vs else why_("none_ok")
        n, m, arming, took = len(vs), 0, 0, {v.uid for v in vs}
        for i in ids:
            fell = self.fell.get(i)
            v = fell or self.units.get(i)
            if v is not None and v.side == HUMANS:
                if worker and v.kind == self.SOLDIER:
                    continue
                if v.alive and i not in took and self._busy_arming(hero, v):
                    arming += 1
                    m += 1
                    continue
            m += 1
            n += fell is not None and i not in took and not self.death_known_to(hero.pid, i) and self._may_order(hero, fell)
        if not n:
            return why_("arming" if arming and arming == m else "none_ok")
        return None if n == m else why_("some_ok" if not arming else "some_arming" if n + arming == m else "some_mixed", n=n, m=m)

    def follow_act(self, hero, msg):
        """{t:"follow", v:[ids]}: the free ones among them follow you (up to MAX_FOLLOWERS); a refusal's text or None."""
        ids = self._ids(msg)
        if ids is None:
            return None  # S2: malformed, silent
        vs = self._pickable(hero, ids)
        free = [v for v in vs if v.leader != hero.uid]
        room = MAX_FOLLOWERS - len(self.followers(hero))
        why = self._order_answer(hero, ids, vs)
        for v in free[:max(0, room)]:
            self._take(hero, v)
        return why_("max_followers", n=MAX_FOLLOWERS) if len(free) > room else why

    def unfollow_act(self, hero, msg):
        """{t:"unfollow", v:[ids]}: those of your followers leave you, back to their last job or holding (8acc6e9c)."""
        ids = self._ids(msg)
        if ids is None:
            return None
        mine = [v for v in self._pickable(hero, ids) if v.leader == hero.uid]
        if not mine:
            return self._order_answer(hero, ids, mine) or why_("none_ok")
        self._let_go(hero, mine)
        return None

    def _cmd_target(self, c, tgt):
        """FC1/FC2: the job a command's target names, or a refusal (Why). gather: {id} a node or {x, y} the node or
        grove there (step 7: a drawn tree names its grove); hunt: {id} a herd or {x, y}; build: {id} an unfinished
        site; guard: {x, y} clamped to the play area; repair: {id} a damaged building first, or nothing (the order);
        forge: {id} a finished forge; plan: none."""
        if c == "repair":
            return self._mend_target(tgt)
        if c == "forge":
            return self._forge_target(tgt)
        if c == "plan":
            return ("plan",)  # it names no target
        if not isinstance(tgt, dict):
            return None
        tid = tgt.get("id")
        tid = tid if type(tid) is int else None
        x, y = num(tgt.get("x"), math.nan, -1e4, 1e4), num(tgt.get("y"), math.nan, -1e4, 1e4)
        at = not (math.isnan(x) or math.isnan(y))
        if c == "gather":
            node = self.nodes[tid] if tid is not None and 0 <= tid < len(self.nodes) else \
                self.node_at(x, y) if at and tid is None else None
            return ("gather", node["i"]) if node else why_("nothing_here")
        if c == "hunt":
            herd = tid if tid is not None and 0 <= tid < len(self.m["herds"]) and self.herd_alive(tid) else \
                self.herd_at(x, y) if at and tid is None else None
            return ("hunt", herd, False) if herd is not None else why_("no_herd")
        if c == "build":  # one that is gone unseen: as if it stood
            b = (self.buildings.get(tid) or self.lost_known(tid)) if tid is not None else None
            return ("build", b.bid) if b is not None and not b.done else why_("no_site")
        if c == "teardown":  # one that is gone unseen: as if it stood
            b = (self.buildings.get(tid) or self.lost_known(tid)) if tid is not None else None
            return ("teardown", b.bid) if b is not None else why_("no_building")
        if c == "guard" and at:
            x0, y0, x1, y1 = self.play
            return ("hold", min(max(x, x0), x1), min(max(y, y0), y1))
        return None

    def cmd_act(self, hero, msg):
        """{t:"cmd", v:[ids], c, tgt} (18f97712): each picked villager leaves the followers and repeats the command
        on that target until told otherwise: gather trips (an emptied bush: the nearest in fruit), hunt the herd, build
        the site then the next one near it, guard a spot (a bowman mans a tower there). Workers only for gather /
        hunt / build; anyone guards."""
        ids, c = self._ids(msg), msg.get("c")
        if ids is None or c not in CMDS:
            return None
        if c == "free":
            return self.free_act(hero, ids)
        job = self._cmd_target(c, msg.get("tgt"))
        if job is None:
            return None  # S2: a malformed target, silent
        crew, worker = self._pickable(hero, ids, arming=True), c != "guard"
        vs = [v for v in crew if not self._busy_arming(hero, v)]
        if worker:  # who first: soldiers told to gather hear why, not what the spot lacks
            vs = [v for v in vs if v.kind == self.VILLAGER]
        why = self._order_answer(hero, ids, vs, worker)
        if not vs and why:
            return why_("workers_only") if worker and crew and all(
                (u := self.fell.get(i) or self.units.get(i)) is not None and u.kind == self.SOLDIER for i in ids) else why
        if isinstance(job, Why):
            return job
        if not vs:
            return None  # they all fell unseen
        if self.gates_locked and (at := self._job_at(job)) is not None and self.locked_out(*at):
            return why_("locked")
        if c == "repair":
            return self.order_mend(hero.pid, vs, job[1]) or why
        if c == "forge":
            return self.order_forge(hero.pid, vs, job[1])  # one of them is all it takes
        if c == "plan":
            self.order_plan(hero.pid, vs)
            return why
        if c == "teardown":
            b = self.buildings.get(job[1]) or self.lost_known(job[1])
            no = self.tear_refusal(hero.pid, b)
            if no:
                return no
            if not b.done:  # an unfinished site of yours: the N4 cancel, at once (its refund rule)
                self.cancel_site(hero.pid, b.bid)
                return None
            self.plan_tears.add(b.bid)
        for v in vs:
            other = v.leader not in (None, hero.uid)
            self.give_by_hand(hero.pid, v)
            self._command(v, job)
            if c == "guard":
                v.stand = v.job, hero.pid
            if other:
                v.ordered_by = hero.pid
        return why

    def _job_at(self, job):
        """Where the job is done, None: nowhere in particular."""
        if job[0] == "gather":
            return self.nodes[job[1]]["x"], self.nodes[job[1]]["y"]
        if job[0] == "hunt" and job[1] is not None:
            return self.m["herds"][job[1]]["x"], self.m["herds"][job[1]]["y"]
        if job[0] == "hold":
            return job[1], job[2]
        b = (self.buildings.get(job[1]) or self.lost_known(job[1])) if job[0] in ("build", "teardown", "repair") and job[1] is not None else None
        return None if b is None else b.door

    def tear_refusal(self, pid, b):
        """FT1: why player pid may not tear building b down, else None. Only what pid placed, what a player who has
        left placed (gone for AWAY_S: not a page being reloaded), a bot's work or a piece of the plan (TP-R17); never the village's last storehouse."""
        owner = b.owner
        left = owner is not None and owner != pid and self.connected.get(owner) is False and not self._person(owner)
        if (owner != pid and not left or owner is None) and not self.may_undo(pid, b):
            return why_("not_yours")
        if b.kind == "storehouse" and b.done and \
                len(self.storehouses()) + sum(x.kind == "storehouse" and x.done and self.lost_known(k) is not None
                                              for k, x in self.lost_builds.items()) <= 1:  # as far as they know
            return why_("last_storehouse")
        return None

    def tear_refund(self, b):
        """FT1: floor(half of what was paid): its cost, plus the stone of a stone upgrade."""
        return {k: math.floor(n * TEAR_SHARE + 1e-9) for k, n in paid_cost(b.kind, b.stone).items()}

    def _command(self, v, job):
        """v leaves its hero (and any errand queue) and takes the job until told otherwise."""
        lead = self.units.get(v.leader) if v.leader is not None else None
        v.ordered_by = lead.pid if lead is not None else None  # step 11: whose order (the night's lines)
        self._leave_post(v)
        self._mend_clear(v)
        v.leader, v.prev, v.errands, v.errand, v.fsteer = None, None, [], False, None
        v.job = job
        load = {"gather": self.nodes[job[1]]["kind"] if job[0] == "gather" else None, "hunt": "meat"}.get(job[0])
        if v.carry and v.carry[0] != load:
            v.carry = None
        v.path, v.preq, v.dest = [], None, None
        v.ordered_t = self.t  # step 10 reads it: an order given after dusk is obeyed
        self.night_ordered(v)

    def _post_free(self, v):
        """v fell and they know: another bowman may man its tower."""
        b = self.buildings.get(v.post)
        if b is not None and b.post == v.uid:
            b.post = None

    def _tower_near(self, v):
        x, y = (v.job[1], v.job[2]) if v.job and v.job[0] == "hold" else (v.x, v.y)
        return any(b.kind == "tower" and b.done and math.hypot(b.cx - x, b.cy - y) <= POST_R for b in self.buildings.values())

    def _job_ok(self, job):
        """RO4: a remembered job is still valid: the node exists, the herd is alive, the site unfinished."""
        if job[0] == "gather":
            return 0 <= job[1] < len(self.nodes)
        if job[0] == "hunt":
            return any(self.herd_alive(i) for i in range(len(self.m["herds"]))) if job[1] is None else \
                self.herd_alive(job[1]) > 0
        if job[0] == "build":
            b = self.buildings.get(job[1]) or self.lost_known(job[1])
            return b is not None and not b.done
        if job[0] == "teardown":
            return job[1] in self.buildings or self.lost_known(job[1]) is not None
        if job[0] == "repair":
            return self.mend_known(job[1]) is not None  # as the humans remember it (RP-R5)
        return False

    def _unfollow(self, v):
        job, v.prev = v.prev, None
        v.leader, v.errand, v.fsteer = None, False, None
        v.path, v.preq, v.dest = [], None, None
        v.job = job if job and self._job_ok(job) else ("hold", v.x, v.y)

    def _no_worker(self, hero):
        """FO2: why an economy act can't happen (no follower at all / soldiers only), else None. Own units only."""
        fol = self.followers(hero)
        if not fol:
            return why_("no_follower")
        if not any(v.kind == self.VILLAGER for v in fol):  # owner 5da1c411: say they are soldiers, not "no one"
            return why_("soldiers_only", n=len(fol), noun="soldier" if len(fol) == 1 else "soldiers") if all(v.kind == self.SOLDIER for v in fol) else why_("no_worker")
        return None

    def _assign(self, hero, errand, x, y):
        """One follower per action (6c): a free worker follower (nearest to x, y) starts it now, else it goes to the end
        of the worker follower with the shortest queue; a builder works its errands in click order, then follows."""
        ws = [v for v in self.followers(hero) if v.kind == self.VILLAGER]
        idle = [v for v in ws if not v.errand]
        if idle:
            v = min(idle, key=lambda v: (math.hypot(v.x - x, v.y - y), v.uid))
            self._start_errand(v, errand)
        else:
            v = min(ws, key=lambda v: (len(v.errands), math.hypot(v.x - x, v.y - y), v.uid))
            v.errands.append(errand)
        self.give_by_hand(hero.pid, v)
        return v

    def _start_errand(self, v, errand):
        v.errand, v.fsteer = True, None
        v.job = errand
        v.path, v.preq, v.dest = [], None, None

    def _next_errand(self, v):
        """The errand is done (or gone): the next queued one in click order, else follow the hero again (H pressed
        meanwhile or the hero fallen: back to the remembered job / hold)."""
        while v.errands:
            e = v.errands.pop(0)
            b = self.buildings.get(e[1]) or e[0] == "build" and self.lost_known(e[1]) or None
            if b is not None and (not b.done if e[0] == "build" else self._upgrading.get(b.bid) == v.uid):
                self._start_errand(v, e)
                return
        hero = self.units.get(v.leader) if v.leader is not None else None
        if hero is not None and hero.alive:
            v.errand, v.fsteer = False, None
            v.job = ("follow", hero.uid)
            v.path, v.preq, v.dest = [], None, None
        else:
            self._unfollow(v)
            if v.job[0] == "hold":
                v.stand = v.job, None

    def order(self, hero, o, x, y):
        """G gather / T hunt / E build sites (6c): the nearest suitable follower does it (FO2), a worker for these
        economy acts. Gather / hunt: it takes the job and leaves your group. Returns the message line's text, or None."""
        if o == "gather":
            node = self.node_at(x, y)
            if node is None:
                return why_("nothing_here")
            if self.locked_out(node["x"], node["y"]):
                return why_("locked")
            v = self._free_worker(hero, node["x"], node["y"])
            if isinstance(v, str):
                return v
            self.give_by_hand(hero.pid, v)
            v.leader, v.prev = None, None
            v.job = ("gather", node["i"])
            v.ordered_t = self.t  # FN2
            v.ordered_by = hero.pid  # step 11: whose order (the night's lines)
            self.night_ordered(v)
            v.carry = None if v.carry and v.carry[0] != node["kind"] else v.carry
            v.path, v.preq, v.dest, v.fsteer = [], None, None, None
            return None
        if o == "hunt":
            herd = self.herd_at(x, y)
            if herd is None:
                return why_("no_herd")
            hd = self.m["herds"][herd]
            if self.locked_out(hd["x"], hd["y"]):
                return why_("locked")
            v = self._free_worker(hero, hd["x"], hd["y"])
            if isinstance(v, str):
                return v
            self.give_by_hand(hero.pid, v)
            v.leader, v.prev = None, None
            v.job = ("hunt", herd, False)
            v.ordered_t = self.t  # FN2
            v.ordered_by = hero.pid  # step 11: whose order (the night's lines)
            self.night_ordered(v)
            v.carry = None if v.carry and v.carry[0] != "meat" else v.carry
            v.path, v.preq, v.dest, v.fsteer = [], None, None, None
            return None
        if o == "build":
            gone = [b for bid, b in self.lost_builds.items() if bid in self.hrows]  # unseen: as if they stood
            sites = [b for b in [*self.buildings.values(), *gone] if not b.done and math.hypot(b.cx - hero.x, b.cy - hero.y) <= COMMAND_R]
            if not sites:
                return why_("no_sites")
            why = self._no_worker(hero)
            if why:
                return why
            s = min(sites, key=lambda b: (math.hypot(b.cx - hero.x, b.cy - hero.y), b.bid))
            self._assign(hero, ("build", s.bid), s.cx, s.cy)
            return None

    def _free_worker(self, hero, x, y):
        """The worker follower nearest x, y that isn't on a building errand, or the message line's reason."""
        why = self._no_worker(hero)
        if why:
            return why
        idle = [v for v in self.followers(hero) if v.kind == self.VILLAGER and not v.errand]
        if not idle:
            return why_("busy")
        return min(idle, key=lambda v: (math.hypot(v.x - x, v.y - y), v.uid))

    def herd_at(self, x, y, r=HUNT_R):
        """The herd a point names: the nearest herd centre within r that still has animals; None otherwise."""
        best, bd = None, r
        for i, hd in enumerate(self.m["herds"]):
            d = math.hypot(hd["x"] - x, hd["y"] - y)
            if d <= bd and self.herd_alive(i):
                best, bd = i, d
        return best

    def herds(self):
        """T2: each herd's animals, listed once per tick (one pass over the units); readers filter on `alive`, spawns
        append (fang._herd_animal)."""
        if self._herds is None or self._herds[0] != self.tick_no:
            lists = [[] for _ in self.m["herds"]]
            for a in self.units.values():
                if a.alive and a.herd is not None:
                    lists[a.herd].append(a)
            self._herds = (self.tick_no, lists)
        return self._herds[1]

    def herd_alive(self, i):
        return sum(1 for a in self.herds()[i] if a.alive)

    def _spare_game(self):
        """Is any herd above what default hunters leave? The truth, for the one who is out there looking."""
        return any(self.herd_alive(i) > self.herd_floor[i] for i in range(len(self.herd_floor)))

    def node_at(self, x, y, r=14.0):
        """The resource node a point names: the nearest node within r, or (step 7) the grove of a drawn tree nearer
        than any node (water: the river bank point near it)."""
        best = None
        for n in self.nodes:
            d = math.hypot(n["x"] - x, n["y"] - y)
            if n["kind"] == "berries" and n["amt"] <= 0:
                d += 0.5  # an empty bush still names its patch, but a full one wins
            if best is None or d < best[0]:
                best = (d, n)
        wood = best is not None and best[0] <= r and best[1]["kind"] == "wood"  # the map's own wood point covers its patch
        tree = None if wood else self._tree_near(x, y, min(r, best[0]) if best else r)
        if tree is not None:
            return self._grove(tree)
        if best and best[0] <= r:
            return best[1]
        k = self.nav.cell_of(x, y)
        if k >= 0 and self.nav.water[k]:
            return next((n for n in self.nodes if n["kind"] == "water"), None)
        return None

    def _tree_near(self, x, y, r):
        """The drawn tree (x, y) nearest x, y if it is under r away, else None. 890 trees: ~0.3 ms, on a G only."""
        best, x0, y0, x1, y1 = None, *self.play
        for tx, ty, _ in self.m["trees"]:
            if abs(tx - x) < r and abs(ty - y) < r and x0 <= tx <= x1 and y0 <= ty <= y1:
                d = math.hypot(tx - x, ty - y)
                if d < r and (best is None or d < best[0]):
                    best = (d, tx, ty)
        return best[1:] if best else None

    def _grove(self, tree):
        """The wood node of the tree's GROVE_M cell (made on first use: at the cell's tree nearest its trees' middle,
        its sides from its GROVE_TREES nearest trees, cached per process like the map's own)."""
        cell = (int(tree[0] // GROVE_M), int(tree[1] // GROVE_M))
        i = self._groves.get(cell)
        if i is not None:
            return self.nodes[i]
        x0, y0, x1, y1 = self.play
        ts = [(tx, ty) for tx, ty, _ in self.m["trees"] if (int(tx // GROVE_M), int(ty // GROVE_M)) == cell
              and x0 <= tx <= x1 and y0 <= ty <= y1] or [tree]
        mx, my = sum(t[0] for t in ts) / len(ts), sum(t[1] for t in ts) / len(ts)
        ax, ay = min(ts, key=lambda t: (t[0] - mx) ** 2 + (t[1] - my) ** 2)
        self._add_node("wood", ax, ay)
        n = self.nodes[-1]
        n["grove"] = True
        self._groves[cell] = n["i"]
        self._wood_sides(n)
        return n

    def _leave_post(self, v):
        if v.post is not None:
            b = self.buildings.get(v.post)
            if b is not None and b.post == v.uid:
                b.post = None
                v.x, v.y = b.door
            v.post = None

    # ------------------------------------------------------------------------------------------- the day's turns
    def on_phase(self, was, now):
        if now == "dusk" and was != "dusk":
            self._burn()
            self._dusk_followers()
        if now == "dawn" and was == "night":
            self._dawn()
            self.dusk_dawn()  # step 10: back to the saved jobs

    def _dusk_followers(self):
        """Dusk start (game-designer 6c): each human player whose followers (building errands included) stand outside
        every lit pool hears how many, alone (fx `to`, the HUD hint slot), and (step 11 item 7, `o`) how many of the
        villagers it sent out with a night order do. Own units only."""
        for pid, uid in self.by_pid.items():
            hero = self.units.get(uid)
            if hero is None or not hero.alive or hero.side != HUMANS or pid in self.bots:
                continue
            n = sum(1 for v in self.followers(hero) if self.light_home().pool(v.x, v.y) < self.T_DETECT)
            o = self.sent_out_dark(pid)  # step 11 item 7: villagers this player sent out at night, in the dark
            if n or o:
                self.emit("dark", side=HUMANS, to=pid, n=n, o=o)

    def _burn(self):
        """N4: each torch burns 2 wood a night, each brazier 4, paid at dusk; one that can't be paid stays dark."""
        self._burn_paid_day = self.day  # RP-R13: from here until dawn repairs may use every wood
        dark = 0
        for b in sorted(self.buildings.values(), key=lambda b: b.bid):
            if b.kind in BURN and b.done and b.light is not None:
                if b.broken and b.bid in self.hrows and self.hrows[b.bid][0][12]:
                    b.lit_if = 0  # RP-R13: the humans know it is down: no wood, and not one of the unlit
                    continue
                # one that fell unseen is charged and counted as if it stood, else the stock would tell them
                paid = self.res["wood"] >= BURN[b.kind]
                b.lit_if = int(paid)
                if paid:
                    self.res["wood"] -= BURN[b.kind]
                else:
                    dark += 1
                b.light[3] = 0 if b.broken else b.lit_if
        self.static_version += 1
        self.emit("burn", dark=dark, side=HUMANS)

    def _dawn(self):
        """N3 upkeep: 2 food + 2 water per human; unfed = Hungry (x0.75), unfed two dawns running = starved. Then the
        berries refill and the settlers bought yesterday arrive. The village feeds the people it believes in: who fell
        unseen eats, goes hungry and starves as if it lived (UD-R5), so the dawn's line tells nothing."""
        people = [u for u in (*self.units.values(), *self.away) if u.alive and u.side == HUMANS]
        people.sort(key=lambda u: (u.kind != self.HERO, u.kind != self.SOLDIER, u.uid))  # heroes, soldiers, workers
        fed = hungry = starved = 0
        for u in people:
            if self.res["food"] >= UPKEEP["food"] and self.res["water"] >= UPKEEP["water"]:
                self.res["food"] -= UPKEEP["food"]
                self.res["water"] -= UPKEEP["water"]
                u.hungry = 0
                fed += 1
            elif u.hungry:
                self.starve(u)
                self.starved += 1
                starved += 1
            else:
                u.hungry = 1
                hungry += 1
        self._refill_berries()
        self.regrow_herds()
        self._no_game, self.meat_day = False, 0
        came = 0
        sx, sy = self.storehouses()[0].door if self.storehouses() else self.m["village"]["storehouse"]
        while self.settlers > 0:
            self.settlers -= 1
            u = self.spawn(self.VILLAGER, HUMANS, *self._walkable(sx, sy))
            if u is None:
                break
            u.job = self.default_job(u)
            came += 1
        self.settlers = 0
        self.emit("dawn", fed=fed, hungry=hungry, starved=starved, came=came, side=HUMANS)

    # ------------------------------------------------------------------------------------------- villagers each tick
    def villagers_step(self, dt):
        self.tick_no += 1
        self.paths.run()
        self._dusk_tick()  # step 10: the recall window and the one lit-spot recompute (fang_night)
        self._mend_tick()  # who repairs what (fang_repair)
        self._forge_tick()  # who has a weapon to make (fang_forge)
        self._plan_tick()  # who builds what of the town plan (fang_build)
        if self._edit_wait:
            self._edits_told()
        if self._tg_on:
            self._targets_tick()  # what a person wants kept (fang_targets)
        f = fang_maps.time_factor(self.speed)
        if self._fell_free:
            self._fell_heroless()
        self._groups, self._slot_cache = {}, {}  # verifier 5-local #2: formation slots, built once per tick
        beside = not self.bot_village()
        for u in self.units.values():
            if u.alive and u.side == HUMANS and u.kind in (self.VILLAGER, self.SOLDIER) and u.job and u.post is None:
                if u.job[0] in ("follow", "build", "gather", "plan"):
                    self._groups.setdefault(u.job[:2], []).append(u.uid)
        for v in self.fell.values():  # UD: the others leave its place in a person's ring free until that player knows
            if v.job and v.job[0] == "follow" and self.believed(v.uid) is v and self.units[v.leader].pid not in self.bots:
                self._groups.setdefault(v.job[:2], []).append(v.uid)  # (`_slot` sorts them)
        for u in self.units.values():
            if u.alive and u.side == HUMANS and u.kind in (self.VILLAGER, self.SOLDIER):
                think = (self.tick_no + u.uid) % 5 == 0  # cto I3: job choice at 4 Hz, spread over 5 ticks
                if think and self._dusk is not None:
                    self.dusk_check(u)  # step 10: leave for the light at its own time
                if beside:
                    self._villager_beside(u, dt, f, think)  # it waits on no piece of the wall that is due (fang_walls)
                else:
                    self._villager(u, dt, f, think)
        self._solidify_batch()
        if self._upgrading:  # a paid upgrade whose follower fell or was let go of it: the stone comes back
            for bid, uid in list(self._upgrading.items()):
                v, b = self.believed(uid), self.buildings.get(bid)  # FO3: a fallen one's stone comes back once its player knows
                if b is None or v is None or not (v.job == ("upgrade", bid) or ("upgrade", bid) in v.errands):
                    del self._upgrading[bid]
                    if b is not None and not b.stone:
                        self.res["stone"] += UPGRADE[b.kind][0]
        if self._arming:
            self._arm_refunds()
        self._arrows()
        if self.tick_no % 5 == 0:
            self._bells()
        if beside and self.tick_no % 20 == 7:
            self._archers_up()

    def _villager(self, u, dt, f, think):
        u.mult = self.walk_mult(u)
        if u.sk_due and (u.job is None or u.job[0] not in AT_WORK):
            self._settle(u)  # it left the site or the repair: the part of a second it still had
        if u.post is not None:
            u.mx = u.my = 0.0
            b = self.buildings.get(u.post)
            if b is None or not b.done:
                u.post = None
            elif think or self.t >= u.look_t:
                self._shoot(u, TOWER_R, think)
            return
        if getattr(u, "target", None) is not None:
            return  # in melee (fang_vampire `_strike` closes in and strikes); the job waits
        if u.kind == self.SOLDIER and (think or self.t >= u.look_t) and (u.w or "bow") == "bow":
            self._shoot(u, BOW_R, think)  # N17: only bows shoot (they never melee)
        job = u.job
        kind = job[0] if job else None
        if kind == "follow":
            hero = self.units.get(job[1])
            if hero is None or not hero.alive:
                u.leader, u.errands, u.fsteer = None, [], None
                u.job = ("hold", u.x, u.y)
                u.stand = u.job, hero.pid if hero is not None else ""  # led there
                return
            sx, sy = self._slot(u, hero.x, hero.y, ring0=False)
            near = SLOT_NEAR
            if (sx, sy) == (hero.x, hero.y):  # no free spot around the hero (a gate): wait 4 m off, as before
                near = 4.0
            if math.hypot(sx - u.x, sy - u.y) > near:
                self._follow_steer(u, hero, sx, sy, think)
            else:
                self._halt(u)
                u.fsteer = None
        elif kind == "upgrade":
            b = self.buildings.get(job[1])
            if b is None or b.stone or self._upgrading.get(b.bid) != u.uid:
                self._next_errand(u)
            elif self._arrive(u, *self._slot(u, *b.door), think, near=SLOT_NEAR):
                self._halt(u)
                del self._upgrading[b.bid]
                self._apply_upgrade(b)  # it walked there, then the upgrade happens (6c)
                self._next_errand(u)
        elif kind == "arm":
            self._arm_step(u, think)
        elif kind == "teardown":
            self._tear_step(u, dt, f, think)
        elif kind == "repair":
            self._mend_step(u, dt, f, think)
        elif kind == "forge":
            self._forge_step(u, dt, f)
        elif kind == "plan":
            self._plan_step(u, dt, f, think)
        elif kind == "hold":
            if u.carry and u.uid in self.dusk_jobs:
                self._deliver(u, think)  # step 10: the load goes home first, never dropped
            elif self._arrive(u, job[1], job[2], think):
                self._halt(u)
                if u.uid in self._face:
                    self.night_hold_face(u)
                if u.kind == self.SOLDIER and think and (u.w or "bow") == "bow":
                    self._man_tower(u)  # N17: only a bowman mans a tower; the rest stand at its foot
        elif kind == "gather":
            self._gather(u, dt, f, think)
        elif kind == "hunt":
            self._hunt(u, dt, f, think)
        elif kind == "build":
            b = self.buildings.get(job[1])
            if u.aim == 0 and self.light_built(u, b, think):
                return
            lost = self.lost_known(job[1]) if b is None else None
            if lost is not None and not lost.done:  # gone, and nobody saw it: he walks there and stands till they know
                if self._arrive(u, *self._slot(u, *lost.door, lost=lost), think, near=SLOT_NEAR):
                    self._halt(u)
                return
            if (b is None or b.done) and u.errand:  # a follower's errand: the next in click order, then follow
                self._next_errand(u)
                return
            if b is None or b.done:
                self.order_done(u)
                if not think:  # FC4: the next site is picked on the job timer, so a crew re-picks over 5 ticks
                    self._halt(u)
                    return
                nxt = [s for s in self._sites() if math.hypot(s.cx - u.x, s.cy - u.y) <= COMMAND_R]
                if nxt:
                    u.job = ("build", min(nxt, key=lambda s: math.hypot(s.cx - u.x, s.cy - u.y)).bid)
                else:
                    u.job = ("hold", *self.off_the_line(u.x, u.y))
                    u.stand = u.job, None
                return
            if self._arrive(u, *self._slot(u, *b.door), think, near=SLOT_NEAR):
                self._halt(u)
                self._build_at(u, b, dt, f)
        else:
            self._halt(u)

    def _build_at(self, u, b, dt, f):
        """One tick of u's work at site b."""
        u.state = BUILDING
        u.a = math.degrees(math.atan2(b.cy - u.y, b.cx - u.x))
        st = b.stage()
        was = b.progress()
        ws = dt / f * (HUNGRY_MULT if u.hungry else 1.0) * (1.0 + self.carpenter(u))
        if u.aim == 0:
            ws *= self.light_rate()  # ST: a light built again goes by the repairs' rule
        self.worked(u, min(ws, BUILD_S[b.kind] - b.work))  # VS-R2: the progress it made
        b.work += ws
        b.hp = min(b.max, b.hp + b.max * (1 - SITE_HP0) * (b.progress() - was))  # N4: max x (0.1 + 0.9 p)
        if not b.solid and b.work >= min(SOLID_WS, BUILD_S[b.kind]) and b not in self._to_solid:
            self._to_solid.append(b)
        if b.work >= BUILD_S[b.kind]:
            self._complete(b)
        elif b.stage() != st:
            self.static_version += 1  # the next of the 3 visible stages (art 5.3)

    def _tear_step(self, u, dt, f, think):
        """Step 12: workers take a building down in TEAR_SHARE of its build time, together; the refund is paid when
        it comes down (FT1), then they stand there (a teardown never moves on to the next building)."""
        b = self.buildings.get(u.job[1])
        lost = self.lost_known(u.job[1]) if b is None else None
        if b is None and lost is None:
            u.job = ("hold", u.x, u.y)
            u.stand = u.job, None
            return
        if self._arrive(u, *self._slot(u, *(b or lost).door, lost=lost), think, near=SLOT_NEAR):
            self._halt(u)
            if b is None:
                return  # they see the gap at the next look
            if b.kind == "storehouse" and b.done and len(self.storehouses()) <= 1:
                u.job = ("hold", u.x, u.y)  # FT1: two storehouses torn at once never leave the village with none
                u.stand = u.job, None
                return
            u.state = BUILDING  # the build clip, unchanged
            u.a = math.degrees(math.atan2(b.cy - u.y, b.cx - u.x))
            b.tear += dt / f * (HUNGRY_MULT if u.hungry else 1.0)
            if b.tear >= BUILD_S[b.kind] * TEAR_SHARE:
                for k, n in self.tear_refund(b).items():
                    self.res[k] += n
                if b.bid in self.plan_tears:
                    self._person_removed(b)
                self.destroy_building(b.bid)  # nav: the footprint cells only (Nav.remove_building)
                self.emit("razed", b=b.bid, kd=b.kind, side=HUMANS)
                self.order_done(u)
                u.job = ("hold", *self.off_the_line(u.x, u.y))
                u.stand = u.job, None

    def _sites(self):
        """FC4: the unfinished sites, listed once per tick (<= 200 buildings) for every builder that needs a next one."""
        if self._site_list is None or self._site_list[0] != self.tick_no:
            self._site_list = (self.tick_no, [b for b in self.buildings.values() if not b.done])
        return self._site_list[1]

    def _gather(self, u, dt, f, think):
        node = self.nodes[u.job[1]] if 0 <= u.job[1] < len(self.nodes) else None
        if node is None:
            u.job = None
            return
        if u.carry:
            self._deliver(u, think)
            return
        if node["kind"] == "berries" and node["amt"] <= 0:
            if not think:
                return
            nxt = (self._nearest_node("berries", u.x, u.y, near=node["patch"])
                   or self._nearest_node("berries", u.x, u.y))  # this patch bare: the next bush in fruit anywhere
            if nxt is None:
                aside = getattr(u, "aside", None)  # asked off a planned building site (fang_botplan `_clear_spot`)
                if aside is not None and math.hypot(aside[0] - u.x, aside[1] - u.y) > 0.5:
                    self._goto(u, *aside, repath=2.0)
                    return
                self._halt(u)  # every bush is picked bare: wait here for the dawn refill, still on the job
                return
            u.aside = None
            u.job = ("gather", nxt["i"])
            node = nxt
        stand = self._wood_stand(u, node) if node["kind"] == "wood" else None
        spot = stand[:2] if stand else self._slot(u, node["sx"], node["sy"])
        fx, fy = stand[2:] if stand else (node["x"], node["y"])  # a woodcutter faces his trunk
        if self._arrive(u, *spot, think, near=SLOT_NEAR):
            self._halt(u)
            u.state = WORKING + LOADS.index(node["kind"])
            u.a = math.degrees(math.atan2(fy - u.y, fx - u.x)) if (fx, fy) != (u.x, u.y) else u.a
            u.work += dt * (HUNGRY_MULT if u.hungry else 1.0)
            if u.work >= LOAD_S * f / (1.0 + self.load_skill(u, node["kind"])):
                u.work = 0.0
                if node["kind"] in LOAD_SKILL:
                    self.credit(u, LOAD_SKILL[node["kind"]], LOAD_S)  # VS-R2: a load counts 5 s at any speed
                n = CARRY
                if node["kind"] == "berries":
                    n = min(CARRY, node["amt"])
                    node["amt"] -= n
                u.carry = (node["kind"], n)

    def _put_down(self, u):
        """u's load goes into the store."""
        k, n = u.carry
        self.res[FOOD_OF[k]] += n
        if k == "meat":
            self.meat_day += n
        u.carry = None
        self.order_done(u)

    def _deliver(self, u, think):
        """Walks the load home to the nearest storehouse (at `carry_mult`) and adds it to the stock."""
        homes = self.storehouses()
        if not homes:
            self._halt(u)
            return
        home = min(homes, key=lambda b: math.hypot(b.cx - u.x, b.cy - u.y))
        if self._arrive(u, *home.door, think, near=1.5):
            self._put_down(u)
            u.work = 0.0
            u.state = 1  # the load is down: it walks back to work empty (a carry state always has a load)
        else:
            u.state = CARRYING + LOADS.index(u.carry[0])

    def _hunt(self, u, dt, f, think):
        """job ("hunt", herd, spare[, prey uid]): walk to an animal of the herd, kill and butcher it (LOAD_S), carry
        ANIMAL_FOOD home. An ordered hunt takes the named herd to the last animal (over-hunting is the player's
        choice, N3); the default hunter (spare) picks the nearest herd above its floor (spare_floor of its size at match start) each
        trip and waits when none is."""
        if u.carry:
            self._deliver(u, think)
            return
        herd, spare = u.job[1], u.job[2]
        prey = self.units.get(u.job[3]) if len(u.job) > 3 else None
        if spare and self._hunt_home(u, f):  # step 5: home by dusk - 30 s, back out at dawn
            if prey is not None and self.carcasses.get(prey.uid) == u.uid:
                self.carcasses.pop(prey.uid, None)
            u.job = ("hunt", herd, spare)
            homes = self.storehouses()
            if homes and think:
                home = min(homes, key=lambda b: math.hypot(b.cx - u.x, b.cy - u.y))
                if self._arrive(u, *self.off_the_line(*self._slot(u, *home.door)), think, near=SLOT_NEAR):
                    self._halt(u)
            return
        if spare and prey is not None and prey.alive and self._near_nest(prey.x, prey.y):
            prey = None  # it grazed up to a nest: leave it (step 5)
        if prey is None or not ((prey.alive and prey.herd == herd) or self.carcasses.get(prey.uid) == u.uid):
            if not think:
                return
            taken = self._prey_taken(u)
            herds = self.herds()
            if spare:
                ok = [i for i in range(len(herds))
                      if sum(1 for a in herds[i] if a.alive and a.uid not in taken) > self.herd_floor[i]
                      and any(a.alive and a.uid not in taken and not self._near_nest(a.x, a.y) for a in herds[i])]
                herd = min(ok, key=lambda i: math.hypot(self.m["herds"][i]["x"] - u.x, self.m["herds"][i]["y"] - u.y),
                           default=None)
                if herd is None:
                    if not self._no_game and not self._spare_game():  # (all taken, or too near a nest: there is game)
                        self._no_game = True
                    self._halt(u)  # every herd is down to its last animal: wait for dawn
                    return
            elif herd is None or not self.herd_alive(herd):
                self.order_done(u)
                u.job = ("hold", u.x, u.y)  # the herd is gone
                u.stand = u.job, None
                return
            pool = [a for a in herds[herd] if a.alive and not (spare and self._near_nest(a.x, a.y))]
            if not pool:
                self._halt(u)
                return
            prey = min(pool, key=lambda a: (a.uid in taken, math.hypot(a.x - u.x, a.y - u.y)))  # an untaken one first
            u.job = ("hunt", herd, spare, prey.uid)
        if prey.drained or prey.hidden:  # step 6: a vampire drained (or hid) it: no food left in it
            self.carcasses.pop(prey.uid, None)
            u.job = ("hunt", herd, spare)
            return
        if prey.alive:
            if not self._arrive(u, prey.x, prey.y, think, near=1.5):
                return
            self.kill(prey.uid)  # the kill; butchering the carcass (this hunter's only) takes a load's time
            self.carcasses[prey.uid] = u.uid
            u.work = 0.0
        if not self._arrive(u, prey.x, prey.y, think, near=1.5):
            return
        self._halt(u)
        u.state = WORKING + LOADS.index("meat")
        u.a = math.degrees(math.atan2(prey.y - u.y, prey.x - u.x)) if (prey.x, prey.y) != (u.x, u.y) else u.a
        u.work += dt * (HUNGRY_MULT if u.hungry else 1.0)
        if u.work >= LOAD_S * f / (1.0 + self.load_skill(u, "meat")):
            u.work = 0.0
            self.credit(u, LOAD_SKILL["meat"], LOAD_S)
            u.carry = ("meat", ANIMAL_FOOD)
            self.carcasses.pop(prey.uid, None)  # the carcass is used up
            u.job = ("hunt", herd, spare)

    def _near_nest(self, x, y):
        """Within HUNT_NEST_M of a nest spot (step 5: a default hunter leaves that prey)."""
        r2 = HUNT_NEST_M * HUNT_NEST_M
        return any((s["x"] - x) ** 2 + (s["y"] - y) ** 2 <= r2 for a in self.m["nest_areas"] for s in a["spots"])

    def _hunt_home(self, u, f):
        """Step 5: a default hunter is home (at the storehouse) by dusk - HUNT_HOME_S x f: from then on until dawn it
        starts no trip. The walk home counts, so it turns back in time."""
        if self.phase in ("dusk", "night"):
            return True
        if self.phase != "day":
            return False
        homes = self.storehouses()
        speed = fang_maps.unit_speed(u.base, self.speed)
        walk = min((math.hypot(b.cx - u.x, b.cy - u.y) for b in homes), default=0.0) / max(0.1, speed)
        return self.left <= HUNT_HOME_S * f + walk + LOAD_S * f / (1.0 + self.load_skill(u, "meat"))

    def _prey_taken(self, u):
        """Prey uids other hunters have picked (T2: the hunters are listed once per tick)."""
        if self._hunters is None or self._hunters[0] != self.tick_no:
            self._hunters = (self.tick_no, [v for v in self.units.values()
                                            if v.alive and v.job and v.job[0] == "hunt"])
        return {v.job[3] for v in self._hunters[1] if v is not u and v.alive and v.job and v.job[0] == "hunt"
                and len(v.job) > 3}

    def _wood_stand(self, u, node):
        """u's tree stand at wood node `node` (x, y, trunk x, trunk y): the group's members in uid order take the
        node's stands in turn (as _slot); None when the node has no tree stand (then the formation slot)."""
        g = self._groups.setdefault(u.job[:2], [])
        if u.uid not in g:
            g.append(u.uid)
        stands = self.wood_stands(node)
        if not stands:
            return None
        tx, ty, a, d = stands[sorted(g).index(u.uid) % len(stands)]
        r = d[worker_model(u.uid)]
        return tx + r * math.cos(a), ty + r * math.sin(a), tx, ty

    def wood_stands(self, node):
        """The node's tree stands (at most WOOD_STANDS), nearest its walk spot first: (trunk x, trunk y, angle trunk ->
        stand, {model: distance from the trunk centre}). The trees' sides, their static checks and which sides crowd
        which are laid out at begin (map only, cto RV6); the pick (both stand cells nav-walkable, none crowding a side
        already taken: CHOP_SEP apart whichever model stands on each) is made once per nav_version, so a wall on a
        stand drops it. Cell lookups only (~0.1 ms a node)."""
        nav = self.nav
        hit = self._wood_stand_cache.get(node["i"])
        if hit is not None and hit[0] == nav.nav_version:
            return hit[1]
        # step 5 (RV6 p99, the denser map's many sides): a nav bump that changed none of this node's stand cells
        # keeps its pick (the cells' walk bytes read in one C call and compared)
        mine = self._wood_cells.get(node["i"])
        if mine is None:
            cells = sorted({c for side in self._wood_sides(node) for c in side[4]})
            mine = self._wood_cells[node["i"]] = (operator.itemgetter(*cells) if len(cells) > 1 else
                                                  (lambda w, c=cells: tuple(w[k] for k in c)))
        used = mine(nav.walk)
        if hit is not None and hit[2] == used:
            self._wood_stand_cache[node["i"]] = (nav.nav_version, hit[1], used)
            return hit[1]
        at = self.nav.walk.__getitem__
        out, taken = [], set()
        for i, (tx, ty, a, d, cells, crowd) in enumerate(self._wood_sides(node)):
            if all(map(at, cells)) and taken.isdisjoint(crowd):  # walk is 0 / 1 (step 5: map, not a genexpr)
                out.append((tx, ty, a, d))
                taken.add(i)
                if len(out) >= WOOD_STANDS:
                    break
        self._wood_stand_cache[node["i"]] = (self.nav.nav_version, out, used)
        return out

    def _wood_sides(self, node):
        """Every side of every tree near wood node `node` (static, built at begin): (trunk x, trunk y, angle, {model:
        distance}, the nav cells of both models' stands, the earlier sides it crowds), cheapest first (the farther
        model's stand from the node's walk spot, then the turn from the side facing it). Kept: in the play area, out
        of the boulders and of every other trunk (the static half of _free_nav; walkability is checked at the pick)."""
        sides = self._wood_geo.get(node["i"])
        if sides is not None:
            return sides  # built at begin for every wood node (_make_nodes, cto RV6): never in a play tick
        key = (getattr(self, "map_hash", None), node["x"], node["y"], node["sx"], node["sy"], bool(node.get("grove")))
        sides = _WOOD_SIDES.get(key) if key[0] else None
        if sides is not None:
            self._wood_geo[node["i"]] = sides
            return sides
        nav, (x0, y0, x1, y1) = self.nav, self.play
        near = SLOT_M * SLOT_RINGS + CHOP_TREE_NEAR + 4.0
        trees = [(x, y, s, fang_crowns.tree_kind(x, y)) for x, y, s in self.m["trees"]
                 if math.hypot(x - node["x"], y - node["y"]) <= near + 3.0]
        if node.get("grove"):  # step 7: a grove is chopped from its few nearest trees (~3 ms, once per process)
            near = min(near, sorted(math.hypot(x - node["x"], y - node["y"]) for x, y, _, _ in trees)[:GROVE_TREES][-1] + 0.01)
        cands = []
        for tx, ty, s, kind in trees:
            if math.hypot(tx - node["x"], ty - node["y"]) > near:
                continue
            others = [(ox, oy, trunk_radius(ok, os_, 0.0) + CHOP_TRUNK_GAP) for ox, oy, os_, ok in trees
                      if (ox, oy) != (tx, ty) and math.hypot(ox - tx, oy - ty) < 4.0]
            d = {m: ah + trunk_radius(kind, s, up) for m, (ah, up) in CHOP_REACH.items()}
            a0 = math.atan2(node["sy"] - ty, node["sx"] - tx)
            for k in range(int(round(2 * math.pi / CHOP_TURN))):
                a = a0 + (k + 1) // 2 * CHOP_TURN * (1 if k % 2 else -1)
                pts = [(tx + r * math.cos(a), ty + r * math.sin(a)) for r in d.values()]
                if not all(x0 + 1 <= px <= x1 - 1 and y0 + 1 <= py <= y1 - 1 and nav.cell_of(px, py) >= 0
                           and nav.in_rock(px, py) is None for px, py in pts):
                    continue
                if any(math.hypot(px - ox, py - oy) < orr for ox, oy, orr in others for px, py in pts):
                    continue  # inside (or against) another trunk
                cost = max(math.hypot(px - node["sx"], py - node["sy"]) for px, py in pts)
                cands.append((cost, k, tx, ty, a, d, pts))
        cands.sort(key=lambda c: c[:2])
        sides, grid = [], {}
        for i, (_, _, tx, ty, a, d, pts) in enumerate(cands):
            crowd = set()
            for px, py in pts:
                gx, gy = int(px // CHOP_SEP), int(py // CHOP_SEP)
                for cell in ((gx + di, gy + dj) for di in (-1, 0, 1) for dj in (-1, 0, 1)):
                    for j, qx, qy in grid.get(cell, ()):
                        if math.hypot(px - qx, py - qy) < CHOP_SEP:
                            crowd.add(j)
            for px, py in pts:
                grid.setdefault((int(px // CHOP_SEP), int(py // CHOP_SEP)), []).append((i, px, py))
            sides.append((tx, ty, a, d, tuple(nav.cell_of(px, py) for px, py in pts), frozenset(crowd)))
        self._wood_geo[node["i"]] = sides
        if key[0]:
            _WOOD_SIDES[key] = sides
        return sides

    def _slot(self, u, x, y, ring0=True, lost=None):
        """u's own spot in its group (same follow / build / gather job) around x, y: the group's members in uid
        order take the spots of `_slots` in turn, so no two villagers stand on one spot (verifier 5-local #2). `lost`: a
        building gone unseen, whose ground they still take for blocked."""
        if not u.job:
            return x, y
        g = self._groups.setdefault(u.job[:2], [])
        if u.uid not in g:  # its job changed this tick (the next bush, the next site)
            g.append(u.uid)
        if u.job[0] == "follow":  # FO4: a walking hero's ring is laid out again only every FOLLOW_RELAYOUT_M, else
            # moved along with the hero (the slots' clear lines are checked again at each re-layout)
            fkey = (u.job[:2], len(g))
            lay = self._follow_lay.get(fkey)
            if lay is None or math.hypot(x - lay[0], y - lay[1]) >= FOLLOW_RELAYOUT_M:
                lay = self._follow_lay[fkey] = (x, y, self._slots(x, y, len(g), ring0))
            spots = lay[2]
            i = sorted(g).index(u.uid)
            if not spots:
                return x, y
            sx, sy = spots[i % len(spots)]
            return sx + x - lay[0], sy + y - lay[1]
        key = (u.job[:2], len(g), round(x * 2), round(y * 2))
        spots = self._slot_cache.get(key)
        if spots is None:
            shut = self.nav._cells_in_rect(lost.x0, lost.y0, lost.x1, lost.y1) \
                if lost is not None and lost.solid and lost.kind != "gate" and lost.kind not in NAV_FREE else ()
            spots = self._slot_cache[key] = self._slots(x, y, len(g), ring0, shut)
        i = sorted(g).index(u.uid)
        return spots[i % len(spots)] if spots else (x, y)  # a crowd past SLOT_RINGS (never at 20 villagers) shares

    def _slots(self, x, y, n, ring0=True, shut=()):
        """n walkable spots around x, y, at least SLOT_M apart: x, y itself (ring0), then rings SLOT_M, 2 SLOT_M, ...
        with 6 k spots on ring k, each in a clear straight line from x, y (never behind a wall). `shut`: more
        blocked cells."""
        nav, out = self.nav, []
        k0 = nav.cell_of(x, y)
        if ring0 and k0 >= 0 and nav.walk[k0] and not self.near_post(x, y, 1.0):
            out.append((float(x), float(y)))
        k = 1
        while len(out) < n and k <= SLOT_RINGS:
            m = 6 * k
            for j in range(m):
                a = 2 * math.pi * (j + 0.5 * (k % 2)) / m
                px, py = x + SLOT_M * k * math.cos(a), y + SLOT_M * k * math.sin(a)
                c = nav.cell_of(px, py)
                if c >= 0 and nav.walk[c] and c not in shut and not self.near_post(px, py, 1.0) and self._line_clear(x, y, px, py, shut):
                    out.append((px, py))
                    if len(out) >= n:
                        break
            k += 1
        return out

    def _line_clear(self, ax, ay, bx, by, shut=()):
        """Every nav cell on the segment is walkable (the start's own cell excepted: a door may touch its site)."""
        nav = self.nav
        d = math.hypot(bx - ax, by - ay)
        m = max(1, int(d / (nav.cell / 2)))
        for i in range(1, m + 1):
            c = nav.cell_of(ax + (bx - ax) * i / m, ay + (by - ay) * i / m)
            if c >= 0 and (not nav.walk[c] or c in shut):
                return False
        return True

    def _dda_clear(self, ax, ay, bx, by, cap=FOLLOW_DDA_CELLS):
        """FO4: every nav cell the segment crosses is walkable (grid traversal, the start cell excepted), walking at
        most `cap` cells; a longer line counts as blocked (the follower takes the shared path)."""
        nav = self.nav
        c = nav.cell
        fx, fy = (ax - nav.x0) / c, (ay - nav.y0) / c
        tx, ty = (bx - nav.x0) / c, (by - nav.y0) / c
        i, j, ti, tj = int(fx // 1), int(fy // 1), int(tx // 1), int(ty // 1)
        di, dj = (1 if tx > fx else -1), (1 if ty > fy else -1)
        dx, dy = abs(tx - fx), abs(ty - fy)
        tdx = 1 / dx if dx else math.inf
        tdy = 1 / dy if dy else math.inf
        mx = ((i + 1 - fx) if di > 0 else (fx - i)) * tdx if dx else math.inf
        my = ((j + 1 - fy) if dj > 0 else (fy - j)) * tdy if dy else math.inf
        w, h, walk = nav.w, nav.h, nav.walk
        for _ in range(cap):
            if i == ti and j == tj:
                return True
            if mx < my:
                mx += tdx
                i += di
            else:
                my += tdy
                j += dj
            if not (0 <= i < w and 0 <= j < h) or not walk[j * w + i]:
                return False
        return i == ti and j == tj

    def _follow_steer(self, u, hero, sx, sy, think):
        """FO4: a follower steers straight to its formation slot while the line is clear; behind a wall it walks the
        group's one shared path (hero's), from the farthest point of it it can see, then on to its own slot. The path
        is asked again only when the hero moved >= FOLLOW_REPATH_M since the last ask, at most once a hero a think."""
        if think or u.fsteer is None:
            if self._dda_clear(u.x, u.y, sx, sy):
                u.fsteer = "direct"
            else:
                u.fsteer = self._shared_wp(u, hero)
        if u.fsteer == "direct" or u.fsteer is None:
            tx, ty = sx, sy
            if u.fsteer is None:  # the shared path is on its way: wait
                u.mx = u.my = 0.0
                return
        else:
            gp = self._fpaths.get(hero.uid)
            path = gp["path"] if gp else None
            if not path:
                u.fsteer = None
                u.mx = u.my = 0.0
                return
            k = min(u.fsteer, len(path) - 1)
            tx, ty = path[k]
            if math.hypot(tx - u.x, ty - u.y) < 0.6:
                if k + 1 < len(path):
                    u.fsteer = k + 1
                    tx, ty = path[k + 1]
                else:
                    u.fsteer = "direct"  # the path's end (where the hero stood): on to the slot
                    tx, ty = sx, sy
        u.path, u.preq, u.dest = [], None, None
        dx, dy = tx - u.x, ty - u.y
        d = math.hypot(dx, dy)
        if d < 1e-6:
            u.mx = u.my = 0.0
            return
        u.mx, u.my = dx / d, dy / d
        if u.state < CARRYING or u.state >= WORKING:
            u.state = 1

    def _shared_wp(self, u, hero):
        """The index of the farthest point of the group's shared path this follower sees in a straight line, asking for
        the path when there is none, or the hero moved FOLLOW_REPATH_M since the last ask, or (LOST_REPATH_S) this
        follower sees none of it; never more than one ask a hero a tick. None = no path yet."""
        gp = self._fpaths.get(hero.uid)
        if gp and gp["req"] is not None and gp["req"].done:
            cells = gp["req"].path
            gp["req"] = None
            gp["path"] = (simplify(self.nav, cells) if cells and len(cells) > 1 else []) + [gp["at"]] if cells else []
        best = None
        if gp and gp["path"]:
            for k in range(len(gp["path"]) - 1, -1, -1):
                if self._dda_clear(u.x, u.y, *gp["path"][k]):
                    best = k
                    break
        moved = gp is None or math.hypot(hero.x - gp["at"][0], hero.y - gp["at"][1]) >= FOLLOW_REPATH_M
        lost = best is None and (gp is None or self.t - gp["t"] >= LOST_REPATH_S)
        if (moved or lost) and (gp is None or (gp["req"] is None and gp["tick"] != self.tick_no)):
            s, g = self.nav.cell_of(u.x, u.y), self.nav.cell_of(*self._near_walk(hero.x, hero.y))
            if s >= 0 and g >= 0:
                req = self.paths.request(s, g, "h")
                gp = {"at": (hero.x, hero.y), "req": req, "path": gp["path"] if gp else [], "tick": self.tick_no, "t": self.t}
                self._fpaths[hero.uid] = gp
                self.follow_asks = getattr(self, "follow_asks", 0) + 1
        return best

    def _halt(self, u):
        u.mx = u.my = 0.0
        u.path = []
        u.preq = None
        u.dest = None
        if u.state not in (3, 4) and not (u.state == SHOOTING and self.t < u.shoot_end):
            u.state = 0

    def _arrive(self, u, x, y, think, near=1.0):
        """Walks u toward x, y along a path; True once there."""
        if math.hypot(x - u.x, y - u.y) <= near:
            return True
        self._goto(u, x, y)
        return False

    def _goto(self, u, x, y, repath=0.5, layer="h"):
        """Walk u to x, y on a path; `layer` "h" (humans: gates open) or "o" (others: gates shut; a young vampire's
        shade window layer instead, SH5)."""
        if layer != "h" and self.young(u):
            layer = self.young_layer(u)
        if u.dest is None or math.hypot(u.dest[0] - x, u.dest[1] - y) > repath or (not u.path and u.preq is None):
            u.dest = (x, y)
            u.path = []
            s, g = self.nav.cell_of(u.x, u.y), self.nav.cell_of(*self._near_walk(x, y))
            u.preq = self.paths.request(s, g, layer) if s >= 0 and g >= 0 else None
        if u.preq is not None:
            if not u.preq.done:
                u.mx = u.my = 0.0
                return
            cells = u.preq.path
            u.preq = None
            if cells is None:
                pid = self.posted_by(u)  # on a walk order: still that person's choice; from any other work nobody chose the place
                u.job = ("hold", u.x, u.y)  # walled off: stand and wait for orders
                u.stand = u.job, pid
                return
            u.path = (simplify(self.nav, cells) if len(cells) > 1 else []) + [(x, y)]  # simplify drops the start cell
            u.navv = self.nav.nav_version
            u.stuck = (self.t, len(u.path), math.inf)
        if not u.path:
            return
        if u.navv != self.nav.nav_version:  # I2b lazy repair, once per nav_version: a leg built across
            u.navv = self.nav.nav_version
            if not self._legs_clear(u, layer):
                u.path, u.dest = [], None
                return
        wx, wy = u.path[0]
        if self.t - u.stuck[0] >= STUCK_S:  # I2b: no progress toward the next waypoint for 1 s -> a new request
            left = math.hypot(wx - u.x, wy - u.y)
            if len(u.path) == u.stuck[1] and u.stuck[2] - left < STUCK_M:
                u.path, u.dest = [], None
                return
            u.stuck = (self.t, len(u.path), left)
        dx, dy = wx - u.x, wy - u.y
        d = math.hypot(dx, dy)
        if d < 0.4 or (len(u.path) > 1 and d < 1.0 and self.near_post(wx, wy, 0.9)):  # a cell centre on a torch post
            u.path.pop(0)
            return
        u.mx, u.my = dx / d, dy / d
        if u.state < CARRYING or u.state >= WORKING:
            u.state = 1

    def _legs_clear(self, u, layer="h"):
        """Every cell along the remaining legs (from u through its waypoints) is still walkable, on the walker's `layer`
        (RP-R16: anything but "h" stops at a gate its side doesn't know to be broken). The last leg stops
        short of its end: the target itself (a door, a bush) may stand in a blocked cell next to the walk cell."""
        nav = self.nav
        pts = [(u.x, u.y)] + u.path
        c = nav.cell
        step = c / 2
        x0, y0, w, h, walk = nav.x0, nav.y0, nav.w, nav.h, nav.walk
        shut = nav.vgate if layer != "h" else None
        for n, ((ax, ay), (bx, by)) in enumerate(zip(pts, pts[1:])):
            full = math.hypot(bx - ax, by - ay)
            d = full - c * 0.75 if n == len(pts) - 2 else full
            m = int(d / step)
            if m < 1:
                continue
            sx, sy = (bx - ax) * step / max(1e-9, full), (by - ay) * step / max(1e-9, full)
            for i in range(1, m + 1):  # nav.cell_of inlined (step 5: the tick after a nav bump, RV6)
                ci, cj = int((ax + sx * i - x0) // c), int((ay + sy * i - y0) // c)
                if 0 <= ci < w and 0 <= cj < h and (not walk[cj * w + ci] or shut is not None and shut[cj * w + ci]):
                    return False
        return True

    # ------------------------------------------------------------------------------------------- soldiers and bells
    def _man_tower(self, u):
        for b in self.buildings.values():
            if b.kind == "tower" and b.done and b.post is None and math.hypot(b.cx - u.x, b.cy - u.y) <= POST_R:
                b.post = u.uid
                u.post = b.bid
                u.x, u.y = b.cx, b.cy
                return

    def going_up(self, u):
        """u walks to a tower that is kept for it."""
        return any(uid == u.uid and (b := self.buildings.get(bid)) is not None and b.done and b.post is None and
                   u.job == ("hold", *b.door) for bid, uid in self.tower_crew.items())

    def _archers_up(self):
        """Beside a person, once a second: a finished tower nobody stands on gets the nearest free bowman (owner 2026-12-31:
        "archers should be in the watchtowers not under them"). Never one who follows a hero, fetches a weapon, or stands
        where a person put him (`is_posted`)."""
        towers = [b for b in self.buildings.values() if b.kind == "tower" and b.done and b.post is None]
        towers = [b for b in towers if not ((v := self.units.get(self.tower_crew.get(b.bid))) is not None and v.alive and
                                            (self.going_up(v) or v.uid in self._arming))]
        if not towers:
            return
        bows = [v for v in self.units.values() if v.alive and v.side == HUMANS and v.kind == self.SOLDIER and (v.w or "bow") == "bow"
                and v.leader is None and v.post is None and v.uid not in self._arming and v.job and v.job[0] == "hold"
                and not self.is_posted(v) and not self.going_up(v)]
        for b in towers:
            if not bows:
                return
            v = min(bows, key=lambda v: (math.hypot(v.x - b.cx, v.y - b.cy), v.uid))
            bows.remove(v)
            self.night_ordered(v)
            v.job, v.path, v.preq, v.dest = ("hold", *b.door), [], None, None
            v.stand = v.job, None
            self.tower_crew[b.bid] = v.uid

    def _shoot(self, u, reach, think=True):
        """`think`: its think slot; else the one look at the end of a skilled archer's shorter wait (VS-R5)."""
        if self.t < u.cd:
            return
        u.look_t = math.inf
        seen = self.seen[HUMANS]
        best = None
        for uid in seen:
            t = self.units.get(uid)
            if t is None or not t.alive or t.side == HUMANS:
                continue
            if t.side == WILD and (t.kind != self.CREATURE or t.target is None):
                continue  # herds are food, not foes; a wild beast only once it attacks (step 8: dens near the herds)
            d = math.hypot(t.x - u.x, t.y - u.y)
            if d <= reach and self.sees(u, t) and (best is None or d < best[0]):
                best = (d, t)
        if best is None:
            return
        d, t = best
        if not self.may_loose(u, t.uid, think):
            return
        f = fang_maps.time_factor(self.speed)
        self.loosed(u, t)
        moving = bool(t.mx or t.my)
        hit = self.rng.random() < (HIT_MOVING[self.bot_skill] if moving else HIT_STILL)
        fly = d / fang_maps.unit_speed(ARROW_SPEED, self.speed)
        u.a = math.degrees(math.atan2(t.y - u.y, t.x - u.x))
        u.state = SHOOTING
        u.shoot_end = self.t + SHOOT_S * f
        tx, ty = (t.x, t.y) if hit else (t.x + self.rng.uniform(-2, 2), t.y + self.rng.uniform(-2, 2))
        lo = LOOSE_S * f
        self.shot_heard(u, t, self.t + lo)
        self.arrows.append([self.t + lo + fly, t.uid, hit, BOW_DMG, u.kind, u.uid, u.post is not None, u.x, u.y,
                            t.x, t.y])
        self.emit("arrow", a=u.uid, x0=u.x, y0=u.y, x1=tx, y1=ty, tg=t.uid, fl=fly, h=int(hit),
                  tw=int(u.post is not None), lo=round(lo * 1000))  # ms (fx floats keep 1 decimal)

    def _arrows(self):
        if not self.arrows:
            return
        keep = []
        for a in self.arrows:
            if a[0] > self.t:
                keep.append(a)
                continue
            t = self.units.get(a[1])
            if a[2] and t is not None and t.alive and t.kind == self.VAMPIRE and len(a) > 9 and \
                    t.uid not in self.seen[HUMANS] and math.hypot(t.x - a[9], t.y - a[10]) > DODGE_M:
                # step 11 (brief: "the first arrow comes at 1.93 s, so a feint costs 0 blood"): an arrow that lands
                # after its vampire walked off the spot back into the dark (no human sees it now) misses. Fix 1b: the
                # arrow fx's audience is told, so every client sticks it in the ground at its aim spot, not the body.
                self.emit("arrowmiss", a=a[5], tg=t.uid, x=a[9], y=a[10])
                continue
            if a[2] and t is not None and t.alive:
                # step 10 review R1: a hit goes through hurt like a blow (N12 count, nest x0.5 and wake, a spoilt
                # ritual, beasts answer, one dmg_log row, kill credit). R2: a shooter gone since it loosed (removed)
                # still lands it, from a stand-in with its uid / kind / post; a dead one in units is used as is.
                by = self.units.get(a[5]) or _Shooter(a[5], a[4], a[6], a[7], a[8])
                self.hurt(t, a[3], by, ranged=True)  # N15: an arrow is never turned by the wing guard
        self.arrows = keep

    def _bells(self):
        """N11: a bell rings when a villager near it sees a vampire or creature (and by hand: the "ring" act)."""
        bells = [b for b in self.buildings.values() if b.kind == "bell" and b.done]
        if not bells:
            return
        foes = [self.units[uid] for uid in self.seen[HUMANS] if uid in self.units and self.units[uid].side == VAMPIRES]
        if not foes:
            return
        for b in bells:
            ears = [v for v in self.near(b.cx, b.cy, BELL_SEE) if v.alive and v.side == HUMANS
                    and math.hypot(v.x - b.cx, v.y - b.cy) <= BELL_SEE]  # T2: from the sight grid
            if not ears:
                continue
            for e in foes:
                if not self.night() and self.phase != "dusk" and not self._means_harm(e, b):
                    continue
                if math.hypot(e.x - b.cx, e.y - b.cy) <= BELL_SEE + 40.0 and any(self.sees(v, e) for v in ears):
                    self.ring(b, foe=e)
                    break

    def _means_harm(self, e, b):
        """By day (owner 2026-12-31: "someone is ringing the bell during the day time"): only for a foe that goes for
        somebody or stands in the town, not for one that sleeps in the shade or is led about far off."""
        return e.target is not None or math.hypot(e.x - b.cx, e.y - b.cy) <= BELL_SEE

    def ring(self, b, force=False, foe=None):
        """Step 7 (K4): heard by the human players in earshot as a direction toward `foe` only (perception)."""
        if not force and self.t - b.bell_at < BELL_CD * fang_maps.time_factor(self.speed):
            return
        b.bell_at = self.t
        if foe is not None and foe.kind == self.CREATURE and foe.sub in ("bear", "boar"):
            self.beast_alarm = True  # N17 Hard: pikes (bot_arm reads the flag on its think)
        self.bell_heard(b, foe)

    def on_beast_blow(self, u):
        """A creature struck a wall or gate (the `bhit` event): N17 Hard bot villages make pikes."""
        self.beast_alarm = True
        self.pair_blow(u)

    # ------------------------------------------------------------------------------------------- the human view
    def bush_view(self):
        """`bush` (N1c): what is left on each berry bush, at once on a change and every 2 s. A client keeps the last."""
        now = [n["amt"] for n in self.nodes if n["kind"] == "berries"]
        if now != self.bush_out:
            self.bush_out, self.bush_tick = now, self.tick_no
        return {"bush": now} if self.tick_no - self.bush_tick < self.SEND_EVERY or 34 <= self.tick_no % 40 < 34 + self.SEND_EVERY else {}

    def count_view(self, pid):
        """`vc` (UD-R8): [free workers, bows, swords, axes, pikes, lights] as the village knows them, in the first view of a
        connection, on a change (at most once a second) and every 4 s. A client keeps the last one. Free: those who
        can be spared (`spare_count`). Lights: those they know to stand whole by day, to burn at night."""
        if self._vc_tick != self.tick_no:
            self._vc_tick = self.tick_no
            at = {w: k for k, w in enumerate(WEAPONS, 1)}
            now = [0] * 6
            for v in self._townspeople():
                if v.kind == self.SOLDIER:
                    now[at[v.w or "bow"]] += 1
            now[0] = self.spare_count()
            now[5] = self._lights_known()
            if now != self._vc and self.t - self._vc_t >= 1.0:
                self._vc, self._vc_t, self._vc_sent = now, self.t, self.tick_no
        if pid in self._vc_first or self.tick_no - self._vc_sent < self.SEND_EVERY or 60 <= self.tick_no % 80 < 60 + self.SEND_EVERY:
            self._vc_first.discard(pid)
            return {"vc": self._vc}
        return {}

    def _lights_known(self):
        night = self.night()
        key = (self.static_version, self.hknown_ver, self.sab_ver, night)
        if self._vc_lights[0] != key:
            n = 0
            for bid, (row, light) in self.hrows.items():
                if row[7] == 3 and light is not None and not row[12] and (night or self.light_whole(row)):
                    b = self.buildings.get(bid)
                    lt = self._seen_light(b, row) if b is not None and b.light is not None else light
                    n += 1 if lt[3] or not night else 0
            self._vc_lights = (key, n)
        return self._vc_lights[1]

    def village_view(self):
        """`r`: the stock, then what the village believes (UD-R5): who fell unseen counts until it knows."""
        people = alive = hungry = 0
        for v in [*self.units.values(), *self.away]:
            if v.alive and v.side == HUMANS:
                people += 1
                if v.kind != self.HERO:
                    alive += 1
                if v.hungry:
                    hungry += 1
        price = settler_price(alive + self.settlers, self.s0)  # SD-R4: r[9], r[10]; never in a static (WB2)
        return {"r": [int(self.res[k]) for k in RESOURCES] + [alive, self.vcap, self.settlers, hungry, people,
                                                                price["food"], price["water"]],
                **self.bush_view(), **self.mend_view(), **self.skill_view(),
                **self.forge_view(), **self.plan_view(), **({"lock": 1} if self.gates_locked else {})}
