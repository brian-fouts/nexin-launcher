"""Castle Squabble: two teams, two castles, one lane (docs/arcade/castle-squabble.md). You never control an army:
you place buildings behind your castle, they spawn units that march and fight on their own. Read the enemy's mix and
build the counter (rock-paper-scissors damage table), grow your income, and save your one Rescue Strike for the
moment their big push reaches your gate. Destroy the enemy castle to win."""
import math
from bisect import bisect_left

from .base import BaseGame, Sightings, clamp, dist, num, r1

TICK = 20
# the big map (owner 2026-12-08: "about 4 times as big, so that the screen can only really show 1 castle or the middle
# of the map"): 2x per axis; per-unit numbers, the economy and every "near my castle" radius stay (brief: castle-squabble.md
# "Big map")
# owner 2026-12-09: "the map should not be vertically scrollable" (brief "No vertical scroll"): every screen shows the
# full height H, so H = 840 keeps the widest common view (aspect 3.08) under one castle; the castle gap stays 3040
# owner 2026-12-11 (plan "Feedback 2026-12-11" step 1): "add 2x as much space behind the castle, zoom out by 20% and then
# expand the buildable area vertically": the view shows H 1050 (was 840: 1.25x the world, units 20% smaller on screen),
# 12 x 13 slots a team (was 6 x 10), the castle gap stays 3040 (march times unchanged), so W = 5050
# owner 2026-12-12 (plan "Feedback 2026-12-12: a map five screens long, crossed in ~10 s", step 2): "it should be about 5
# screens long": the castle gap 3040 -> 10000, build areas and castles unchanged by the same formula, so W = 12010
W, H = 12010, 1050
# buildings drawn 1.25x (owner 2026-12-09: "the buildings should be about 25% larger"; art brief castle-buildings.md
# "Size"): the footprint grows with them, 60 -> 75. 12 x 13 cells = 900 x 975 behind each castle (West x 30-930,
# y 37.5-1012.5), each castle one cell in front of its area
CELL = 75
COLS, ROWS = 12, 13  # one build area per team, shared by its players: 156 slots
CASTLE_X = (30 + COLS * CELL + CELL, W - 30 - COLS * CELL - CELL)  # (1005, 11005)
CASTLE_Y = H / 2
ZONE_Y = CASTLE_Y - ROWS * CELL / 2  # top of the build area: centred on its castle
RECALL_R = 1000  # units closer than this to home turn back to defend it (absolute: doesn't scale with the map)
LANE = 90  # a unit marches up to this far off the castle line (2 * LANE < the 200 minimum aggro: streams always meet)
UNIT_CAP = 200  # per team: a spawner skips its spawn while its team has this many units (bounds the tick cost)
# the reference screen (sent as `vw`): the world width a MacBook (1512 x 860) shows at the full height H. The client
# fills any window (no cap); the bots' view (step 5) and the geometry tests use it. 5 screens make a map (plan step 2)
SCREEN_W = 2457
GRID = 40  # spatial grid cell for unit lookups (rebuilt once a tick: lookups don't grow with the map or the army)
# 4000 -> 6000 with the march (brief "Step 1 brief: march numbers" item 4: keeps ~93% of today's home edge)
CASTLE_HP = 6000
# MATCHLOG records both castles' hp at this match time (brief item 5: "the team behind at 10 min still wins >= 20%")
CASTLE10_T = 600
CASTLE_R = 60
INCOME_EVERY = 10.0
BASE_INCOME = 20
STRIKE_R, STRIKE_DMG, STRIKE_DELAY, STRIKE_REACH = 170, 450, 0.8, 420
# owner 2026-12-10: "castle fight should also have a max play time (configurable in the launch screen). probably like 20
# minutes, and after that the game ends in a draw": the `time_limit` setting (minutes); this is its default
TIME_LIMIT = 20 * 60
DRAW = "Draw (time limit)"
# owner 2026-12-10: "having ranges for attack damage instead of fixed values will help randomness encourage a swing one
# way or another": every unit, tower and castle-gun hit rolls uniform(1 - DMG_SPREAD, 1 + DMG_SPREAD) x its damage from
# the game's seeded rng (mean unchanged, so the brief's per-gold math holds)
DMG_SPREAD = 0.2

# attack type -> armor type -> multiplier
MATRIX = {
    "normal": {"light": 1.0, "medium": 1.5, "heavy": 1.0, "fort": 0.6},
    "pierce": {"light": 1.5, "medium": 0.75, "heavy": 1.0, "fort": 0.35},
    "magic": {"light": 1.25, "medium": 0.75, "heavy": 2.0, "fort": 0.35},
    "siege": {"light": 0.5, "medium": 0.6, "heavy": 1.0, "fort": 2.0},
}
# the units are monsters from the art package (owner: "castle fight needs real towers and real monsters"); the keys stay.
# Owner 2026-12-10 (brief "Roster: ground/air, melee/ranged, weapons"): every unit states its domain (`fly`), its attack
# class (melee = range <= MELEE, hits its own domain only), what it `hits` ("ground" = units on the ground, buildings and
# the castle; "air" = fliers), its damage type (`atk`, the MATRIX row) and a display-only `weapon` word for the HUD.
# vs_air multiplies the damage against fliers on top of the armour matrix; vs_fort against buildings and the castle
UNITS = {
    "footman": dict(name="Orc Grunt", hp=300, dmg=16, range=28, speed=62, cd=1.0, atk="normal", armor="heavy", bounty=6,
                    splash=0, hits=("ground",), weapon="blades"),
    "raider": dict(name="Goblin Raider", hp=160, dmg=12, range=26, speed=115, cd=0.8, atk="normal", armor="light", bounty=4,
                   splash=0, hits=("ground",), weapon="blades"),
    "knight": dict(name="Minotaur", hp=560, dmg=28, range=30, speed=92, cd=1.1, atk="normal", armor="medium", bounty=11,
                   splash=0, hits=("ground",), weapon="blades"),
    # owner: centaurs "are supposed to kick, so they are melee" (they had a 165 javelin range: the "lasers")
    "archer": dict(name="Centaur", hp=240, dmg=20, range=30, speed=85, cd=1.0, atk="pierce", armor="light", bounty=6,
                   splash=0, hits=("ground",), weapon="hooves"),
    # the archers that shoot from behind the front line (HOLD_BACK)
    "bowman": dict(name="Archer", hp=150, dmg=18, range=170, speed=60, cd=1.0, atk="pierce", armor="light", bounty=6,
                   splash=0, hits=("ground", "air"), vs_air=1.25, weapon="arrows"),
    "wizard": dict(name="Dark Shaman", hp=160, dmg=34, range=150, speed=58, cd=1.5, atk="magic", armor="light", bounty=8,
                   splash=50, hits=("ground", "air"), weapon="magic"),
    # owner: "i would like a catapult wagon, which would be ranged aoe that only attacks ground" (replaces the Troll
    # Boulder-Hurler): outranges the Arrow Tower (stands 220 + FOOT from it > 230), not the castle gun (300)
    "catapult": dict(name="Catapult Wagon", hp=320, dmg=80, range=220, speed=45, cd=3.5, atk="siege", armor="medium",
                     bounty=12, splash=60, hits=("ground",), weapon="siege"),
    # owner: "air units that attack ground units to counter players who haven't built ranged units": land only; fire
    # burns roofs (vs_fort: towers die to dragons, brief "Towers")
    "drake": dict(name="Fire Dragon", hp=560, dmg=28, range=120, speed=70, cd=2.0, atk="magic", armor="medium", bounty=14,
                  splash=70, fly=True, hits=("ground",), vs_fort=2.0, weapon="fire"),
    # owner: "melee air units that counter when the opponent has built air": the Harpy (owner 2026-12-10: "harpy would be my preference"; was the Harpy), claws, air only (it never
    # attacks ground units, buildings or the castle)
    # plan "Feedback 2026-12-11" step 3a (owner: "harpy range detection is bad. it needs to be way bigger. harpies need
    # more stuff to do"): it sees fliers 450 away (vs air only: the per-team flier lists, U3c) and, with no enemy flier
    # within that, shrieks (SHRIEK_*)
    "wyrm": dict(name="Harpy", hp=420, dmg=20, range=30, speed=95, cd=1.2, atk="normal", armor="medium", bounty=10,
                 splash=0, fly=True, hits=("air",), vs_air=1.3, weapon="claws", aggro=450, shriek=True),
    # owner 2026-12-10 (brief "The Troll returns: ground melee area"): "the troll seems like it would be melee aoe and the
    # catapult would be ranged aoe". The crowd smasher: its club sweep hits every enemy ground unit within `splash` of its
    # target (never buildings); a club smashes walls too (vs_fort, like the dragon's fire). Slowest melee: 62 > Archer 60
    "troll": dict(name="Troll", hp=650, dmg=28, range=32, speed=62, cd=1.6, atk="normal", armor="heavy", bounty=10,
                  splash=40, hits=("ground",), vs_fort=2.0, weapon="club"),
}
# plan "Feedback 2026-12-12 (a map five screens long, crossed in 10 s)" step 1 (brief "Step 1 brief: march numbers"):
# a unit with no goal near (outside `brake(spec)`, not behind its engaged front, not in a tower ring) moves at its
# MARCH speed, u/s; inside it, at its unit `speed`. Same order as the unit speeds, fastest/slowest >= 2, every one
# <= 1740 u/s and <= 87 u a tick (tech limit M1). Crossing the 10000 gap takes 7.4 s (Raider) to 13.4 s (Catapult).
# Step 2 wires it (Game._units, the march rule); the client gets the table in `static` (gait cadence, castleUnitsLogic.ts).
MARCH = {"raider": 1650, "wyrm": 1450, "knight": 1400, "archer": 1350, "drake": 1300, "footman": 1250, "troll": 1250,
         "bowman": 1200, "wizard": 1150, "catapult": 800}
MAX_MARCH = max(MARCH.values())
MELEE = 60  # a unit with a reach up to this fights hand to hand: it hits its own domain only
DEFEND_R = 520  # enemies this close to your castle draw every unit still on your half
# an air-only unit (the Harpy) with no flier to fight escorts its army: ESCORT_BEHIND behind its frontmost ground unit,
# never closer to the enemy castle than KEEP_OUT; ESCORT_HOME in front of its own castle when it has no ground units
ESCORT_BEHIND, KEEP_OUT, ESCORT_HOME = 60, DEFEND_R + 100, 150
# the front line forms in front of the archers (brief "Front line"): a ranged ground unit never moves past HOLD_BACK
# behind its team's frontmost melee ground unit
HOLD_BACK = 80
# ... but only behind a melee unit that is with it: a front more than HOLD_REACH behind the ranged unit (a lone melee
# unit just spawned at home) is no front line. Without this a fresh Goblin at home pulled a 150-archer army in the middle
# back to the castle every spawn, and the army walked to and fro for 25 min without a fight (2026-12-10, seeded bot game)
HOLD_REACH = 300
# plan "Feedback 2026-12-12" step 1 (owner: "monsters never go backwards only forwards"): a unit whose x step is clamped
# (it would go back) or that is held (HOLD_BACK, the Harpy escort) slides sideways at most Y_HELD u/s (the Harpy escort
# reached 95 u/s side-on); a unit's body radius (targets, the front-edge spawn)
Y_HELD = 37.5
UNIT_R = 10
# M2 (plan "Feedback 2026-12-12: a map five screens long" step 2): a step ends at most this far inside the unit's range
CONTACT_SLACK = 1.0
# ... and no unit ever crabs (verifier 2026-12-12): a move more than CONE (60 degrees) off forward is cut to Y_HELD u/s
# sideways (|dy| <= max(Y_HELD dt, tan 60 x the x step)); the friends' push never makes it faster than its speed
TAN_CONE = math.tan(math.radians(60))
# the Harpy's shriek (brief "Step 3a: Harpy aggro + shriek", flat numbers: no level scaling, no damage, no bounty, no
# move): every SHRIEK_CD s (first one at a random phase after spawn), a Harpy with no enemy flier within its aggro and an
# enemy ground unit within SHRIEK_R slows the SHRIEK_N nearest of them (not-yet-slowed first): their attack interval is
# cd / (1 - SHRIEK_SLOW) for SHRIEK_DUR s; a re-shriek refreshes the slow, never stacks. With nothing to shriek at it
# looks again SHRIEK_RETRY s later
SHRIEK_R, SHRIEK_N, SHRIEK_SLOW, SHRIEK_DUR, SHRIEK_CD, SHRIEK_RETRY = 180, 5, 0.20, 3.0, 4.0, 0.25


class BotEye:
    """What one bot looks at and remembers (server-only, never sent: M10). `units` / `blds`: Sightings of enemy units
    and buildings, each memory carrying its kind."""
    __slots__ = ("look", "until", "scan_t", "hp", "units", "blds", "scans")

    def __init__(self, t, i, hp):
        self.look = 0  # index into BOT_LOOKS: the enemy castle first (scouting)
        self.until = t + BOT_LOOKS[0][1] + (i * BOT_LOOK_STAGGER) % sum(d for _, d in BOT_LOOKS)
        self.scan_t = t + (i / TICK) % BOT_SCAN_EVERY  # bots scan on different ticks
        self.hp = hp  # its castle's hp at the last tick (a drop = the castle alert)
        self.units = Sightings(BOT_FORGET_UNIT)
        self.blds = Sightings(BOT_FORGET_BUILDING)
        self.scans = 0

    def size(self):
        return len(self.units.seen) + len(self.blds.seen)


def domain(spec):
    return "air" if spec.get("fly") else "ground"


def is_melee(spec):
    return spec["range"] <= MELEE


def can_hit(spec, target_kind):
    """The unit's `hits` decides: ground (units on the ground, buildings, the castle) and/or air (fliers)."""
    return domain(UNITS[target_kind]) in spec["hits"]


def hits_structures(spec):
    return "ground" in spec["hits"]


def air_mult(spec, target_kind):
    return spec.get("vs_air", 1.0) if UNITS[target_kind].get("fly") else 1.0


BUILDINGS = {
    "barracks": dict(cost=100, unit="footman", every=14, hp=500, income=2, label="Orc War Camp"),
    "kennel": dict(cost=90, unit="raider", every=12, hp=400, income=2, label="Goblin Den"),
    "stable": dict(cost=160, unit="knight", every=16, hp=600, income=3, label="Minotaur Pen"),
    "quarry": dict(cost=160, unit="troll", every=18, hp=600, income=3, label="Troll Quarry"),
    "range": dict(cost=110, unit="archer", every=14, hp=450, income=2, label="Centaur Grove"),
    "archery": dict(cost=100, unit="bowman", every=14, hp=450, income=2, label="Archery Range"),
    "mage": dict(cost=140, unit="wizard", every=15, hp=450, income=3, label="Shaman Hut"),
    "workshop": dict(cost=200, unit="catapult", every=24, hp=550, income=4, label="Siege Workshop"),
    "roost": dict(cost=240, unit="drake", every=22, hp=550, income=4, label="Dragon Roost"),
    "aerie": dict(cost=160, unit="wyrm", every=18, hp=500, income=3, label="Harpy Eyrie"),
    # owner 2026-12-10 (brief "Towers: a short-term defense"): no income, and each tower you own makes the next one
    # TOWER["step"] dearer (cost here is the first one's price: Game.price)
    "tower": dict(cost=150, unit=None, every=0, hp=800, income=0, label="Arrow Tower"),
    "shrine": dict(cost=160, unit=None, every=0, hp=450, income=1, label="Healing Shrine"),
    "bank": dict(cost=150, unit=None, every=0, hp=400, income=10, label="Bank"),
}
TOWER = dict(dmg=24, range=230, cd=1.0, atk="pierce", vs_air=0.5, step=50)
# owner 2026-12-11: "all placed buildings should be upgradable. lets say up to level 10. the same amount of gold should
# produce a more useful army with upgraded buildings compared to un-upgraded buildings". Each level costs UPGRADE_FRAC of
# the building's base cost and adds LEVEL_STEP of its level-1 hp and damage to the building and to every unit it spawns
# (towers shoot harder, shrines heal more: STRUCT_STEP for those two); its income grows with the gold in it (income per gold as a new building).
# Per gold, by the brief's square-law edge (dps x hp / price^2): mult(L) / invested(L) > 1 at every level and rising,
# (1 + 0.5 k) / (1 + 0.4 k): 1.07 at L2, 1.20 at L10. Spawn timers, speed and range don't change.
MAX_LEVEL = 10
UPGRADE_FRAC = 0.4
LEVEL_STEP = 0.5


def level_mult(lvl):
    """hp and damage at level `lvl`, in level-1 units (spawners, the units they spawn, Banks)."""
    return 1 + LEVEL_STEP * (lvl - 1)


# brief "level curve, tower and shrine levels" (castle-squabble-levels.md section 2, step 3b): towers and shrines grow
# STRUCT_STEP a level (L10 3.25x), not LEVEL_STEP: a level is 0.25 tower per 60 gold, less per gold than the 2nd tower
# (1 per 200), so upgrading doesn't bypass the rising tower price. Costs unchanged.
STRUCT_STEP = 0.25
STRUCT_KINDS = ("tower", "shrine")


def level_step(kind):
    """What one level adds to a building of `kind`, in level-1 units."""
    return STRUCT_STEP if kind in STRUCT_KINDS else LEVEL_STEP


def building_mult(kind, lvl):
    """A building's hp (and a tower's damage, a shrine's healing) at `lvl`, in level-1 units."""
    return 1 + level_step(kind) * (lvl - 1)


def upgrade_cost(kind):
    """What one level costs: UPGRADE_FRAC of the base cost (an Arrow Tower's first price, never its risen one)."""
    return int(BUILDINGS[kind]["cost"] * UPGRADE_FRAC)


def level_income(kind, lvl):
    """A building's income at `lvl`: its base income x the gold in it over its base cost (rounded)."""
    return int(BUILDINGS[kind]["income"] * (1 + UPGRADE_FRAC * (lvl - 1)) + 0.5)


# "Towers first": a unit inside an enemy tower's range (+ this) goes for the tower before other buildings or the castle
TOWER_NOTICE = 40
# bots (brief "The Troll returns", "Bots: placement and spending"): candidate spots on a LATTICE grid (divides CELL);
# when the area is full a bot with >= price + SWAP_MARGIN gold sells a duplicate spawner to build its choice
LATTICE = CELL  # owner 2026-12-11 "snap all towers to a grid": the lattice is the 156 slot centres
SWAP_MARGIN = 100
# bots level up (owner 2026-12-11 "all placed buildings should be upgradable"): once they own BOT_UPGRADE_MIN
# buildings, BOT_UPGRADE of their decisions upgrade one (bot_upgrade_pick), and a full area upgrades before it swaps
BOT_UPGRADE, BOT_UPGRADE_MIN = 0.35, 4
BOT_RICH, BOT_RICH_EVERY = 800, 0.25
# bots see one screen (plan "Feedback 2026-12-12: a map five screens long" step 5; brief "Step 1 brief" item 9, G4,
# tech M5; memory "bots perceive fairly"): a bot's view is SCREEN_W x H, the screen a player gets, and it looks where a
# player would, in a cycle: the enemy castle (E: its buildings and towers) 2 s -> home (its gate) 3 s -> its army's
# front 4 s. Its first look is the enemy castle; bot i's first look lasts i x BOT_LOOK_STAGGER s longer, so bots don't
# switch together. Its own castle taking a hit (the alert a player gets) sends it home at once, the cycle restarting
# there. It scans what is on screen at 2 Hz (staggered a tick apart across bots, never every tick) and decides only
# from what it saw: an enemy unit counts for BOT_FORGET_UNIT s after last seen (~2 spawn intervals), a building for
# BOT_FORGET_BUILDING s or until it is seen gone. Own-team state and the scoreboard are public to it
BOT_LOOKS = (("enemy", 2.0), ("home", 3.0), ("front", 4.0))
BOT_LOOK_STAGGER = 0.9
BOT_LOOK_AHEAD = 900  # home = its castle + this toward the enemy (the gate and its approach show)
BOT_SCAN_EVERY = 0.5  # 2 Hz (M5a)
BOT_FORGET_UNIT, BOT_FORGET_BUILDING = 30.0, 120.0
SHRINE = dict(range=150, heal=10)
# balance fix round 1 (docs/arcade/castle-squabble.md "Balance fix brief, round 1": match length): the castle's kill
# capacity at its gate is what stops a small surplus from snowballing into a 45 s siege. 30 dmg / 1.2 s single target
# (25 dps, 0.08 Grunts/s) -> 120 dmg / 1.0 s with a 60 splash on the target's domain (~360 hp/s at a 3-unit clump)
CASTLE_GUN = dict(dmg=120, range=300, cd=1.0, atk="normal", splash=60)
# its kills pay this share of the bounty (x level_mult) to the castle's team, split evenly (remainder to the first
# seat): the side being pushed earns from failed pushes (the comeback lever)
GUN_BOUNTY = 0.5
# balance round 3 (final; docs/arcade/castle-squabble.md "Balance round 3 (final)"): the snowball is the bounty. A unit
# kill pays round(bounty x level_mult x BOUNTY_SCALE): bounty/base income 1.22 -> 0.56, so a small lead grows ~2x
# slower (median ~13-15 min, was 7.3). The gun's GUN_BOUNTY formula is unchanged, so its kills now pay the same.
BOUNTY_SCALE = 0.5
# the game-over coach line for a player whose castle fell when it was still full at CASTLE10_T (brief item 4)
COACH_OUTGREW = "Their push outgrew your gun: build counters or towers before it does"


def zone_x0(team):
    return 30 if team == 0 else W - 30 - COLS * CELL  # behind the castle: West left of it, East right of it


def cell_center(team, cx, cy):
    """The centre of slot (column cx, row cy) of the team's build area."""
    return zone_x0(team) + cx * CELL + CELL / 2, ZONE_Y + cy * CELL + CELL / 2


# owner 2026-12-11: "snap all towers to a grid so they are easier to place efficiently" (supersedes "none of the games
# should be on a grid system" for Castle Squabble only): every building stands on the centre of one CELL slot
FOOT = CELL / 2


def slot_at(team, x, y):
    """The slot (column, row) of the team's build area under (x, y), or None outside the area."""
    cx, cy = int((x - zone_x0(team)) // CELL), int((y - ZONE_Y) // CELL)
    return (cx, cy) if 0 <= cx < COLS and 0 <= cy < ROWS else None


def aggro(spec):
    """How far a unit looks for enemies."""
    return spec.get("aggro") or max(200, spec["range"] + 60)


def brake(spec):
    """How near its goal a marching unit drops from MARCH to its unit speed: today's aggro without the Harpy's 450
    sight override (brief "Step 1 brief: march numbers", rule 1a)."""
    return max(200, spec["range"] + 60)


def within(xs, x, r):
    """Is any value of the sorted list `xs` within r of x? One bisect."""
    i = bisect_left(xs, x - r)
    return i < len(xs) and xs[i] <= x + r


def fwd(team):
    """+1 if the team marches toward larger x (West), -1 if toward smaller x (East)."""
    return 1 if team == 0 else -1


def not_behind(team, ux, tx, rad=0.0):
    """owner 2026-12-11: "under no circumstances can monsters in castle fight go backwards. ever. they move towards the
    enemy castle, and engage in combat with obstacles between them and the castle": a target counts only if it is ahead
    of the unit (or level with it, within the target's own radius)."""
    return (tx - ux) * fwd(team) >= -rad


# brief step 3b section 3 (CTO input): a unit hits a target at most min(own range, BEHIND_REACH) behind it, so melee keeps
# its reach (26-32) and ranged units never shoot backwards. BEHIND_REACH = the Troll's reach.
BEHIND_REACH = 32


def behind_reach(spec):
    """How far behind it a unit may still hit a target."""
    return min(spec["range"], BEHIND_REACH)


def spawn_x(team, bx):
    """Where a building's units appear (plan "Feedback 2026-12-12" step 1, CTO L2): its front edge, a unit radius inside
    its own slot (so inside its own zone and never in another building's slot)."""
    return bx + fwd(team) * (FOOT - UNIT_R)


def in_zone(team, x, y):
    x0 = zone_x0(team)
    return x0 + FOOT <= x <= x0 + COLS * CELL - FOOT and ZONE_Y + FOOT <= y <= ZONE_Y + ROWS * CELL - FOOT


UKIND = {k: i for i, k in enumerate(UNITS)}  # a unit kind's index in the snapshot (`wire_units`)
NKINDS = len(UNITS)


class Game(BaseGame):
    TICK = TICK
    SEND_EVERY = 2  # 10 Hz
    view_since = True  # view(pid, since): the room passes the building-list version this socket holds (U5)
    MAX_BOTS = 0  # the seats decide the bots (team_size): no separate bot count in the lobby
    TEAM_SIZE = 5

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.start_gold = int(self.settings.get("starting_gold", 300) or 300)
        self.time_limit = 60 * num(self.settings.get("time_limit"), TIME_LIMIT // 60, 5, 60)
        seats = int(num(self.settings.get("seats"), 4, 2, 2 * self.TEAM_SIZE))
        self.side_seats = [(seats + 1) // 2, seats // 2]  # West takes an odd seat
        self.per_side = self.side_seats[0]
        self._seat_team = None  # set while begin() seats a bot on a given side
        self.players: dict = {}  # pid -> {team, gold, strike, color, kills, built}
        self.castle = [CASTLE_HP, CASTLE_HP]
        self.castle_cd = [0.0, 0.0]
        self.buildings: dict = {}  # id -> dict
        # U2: (team, col, row) -> building id, kept on build / sell / raze; `occupied` is one lookup
        self.slots: dict = {}
        # U3a: the buildings by CELL bucket (team, bx, by) -> [buildings], rebuilt once a tick in _index (towers apart),
        # with each team's bucket box: target search looks only round the unit
        self.bidx: dict = {}
        self.tidx: dict = {}
        self.bbox: list = [None, None]
        self.bchecks = 0  # buildings looked at by target searches (the call-count test reads it)
        self.bver = 0  # bumped whenever a building is built or leaves
        self._bkey = None
        self.units: dict = {}
        self.strikes: list = []
        self.income_t = INCOME_EVERY
        self.nid = 0
        self.ai_t: dict = {}
        self.eyes: dict = {}  # bot pid -> BotEye (step 5: bots see one screen)
        self.grid: dict = {}  # (cx, cy) -> units in that GRID cell, rebuilt at the start of each tick
        self.threats: list = [[], []]  # per team: enemy units within DEFEND_R of its castle (this tick)
        self.fliers: list = [[], []]  # per team: its flying units (this tick): what air-only units scan (U3c)
        self.team_units = [0, 0]
        self.front: list = [None, None]  # per team: the x of its frontmost ground unit (this tick), for escorts
        self.front_melee: list = [None, None]  # per team: the x of its frontmost melee ground unit (HOLD_BACK)
        # the march rule (plan "Feedback 2026-12-12" step 2), all rebuilt in _index: per team and domain (0 ground,
        # 1 air) the x of its frontmost unit that is fighting or braking on a target (G3: units behind it slow down)
        self.engaged: list = [[None, None], [None, None]]
        # M1: per team and domain its units' x, sorted (a marcher's contact gate is one bisect); per team its towers'
        # x, sorted, and its buildings' x range (rebuilt when a building comes or goes)
        self.xs: list = [[[], []], [[], []]]
        self.txs: list = [[], []]
        self.bxr: list = [None, None]
        self.lookups = 0  # _find_target calls (the M1 counter test reads it)
        self.castle10 = None  # both castles' hp at CASTLE10_T (MATCHLOG)

    def add_player(self, pid, name):
        if pid in self.players:
            return True
        sizes = [sum(1 for p in self.players.values() if p["team"] == t) for t in (0, 1)]
        if self._seat_team is not None:  # begin() filling an empty seat, or the side the player picked in the lobby
            team = self._seat_team
            if sizes[team] >= self.TEAM_SIZE:
                return False
        else:
            if min(sizes) >= self.TEAM_SIZE:
                return False
            team = 0 if sizes[0] <= sizes[1] else 1
        self.players[pid] = {"team": team, "gold": self.start_gold, "strike": True, "color": len(self.players),
                             "kills": 0, "built": 0, "dmg": 0.0, "castle_dmg": 0.0, "spent": 0, "spawned": 0, "lost": 0,
                             "razed": 0, "binc": 0, "towers": 0, "tower_gold": 0, "upgrades": 0,
                             "acts": 0}  # builds + upgrades + sells + strikes (MATCHLOG: was the seat playing?)
        self.names[pid] = name
        return True

    SIDES = 2  # two sides (West, East): the launcher lobby's teams
    STAND_INS = True

    def add_bot(self, team=None):
        """A bot on `team` (the launcher lobby's seat), else on the smaller side."""
        self._seat_team = team if team in (0, 1) else None
        try:
            return super().add_bot()
        finally:
            self._seat_team = None

    def stand_in_changed(self, pid, on):
        self.ai_t.pop(pid, None)  # a fresh think timer either way
        self.eyes.pop(pid, None)  # ... and a stand-in starts with no memory of its own

    def summary(self):
        """The game-over screen (owner: "should show a summary. the players on the winning team, the players on the
        losing team. how much damage they did, basic stats"): each team, winners first, every seat's stats."""
        if not self.result:
            return None
        draw = self.result == DRAW
        won = 0 if draw or self.result.startswith("West") else 1
        teams = []
        for t in (won, 1 - won):
            rows = [{"n": self.names.get(q, "?"), "bot": q in self.bots, "dmg": round(p["dmg"]), "castle": round(p["castle_dmg"]),
                     "kills": p["kills"], "built": p["built"], "spent": p["spent"], "spawned": p["spawned"], "lost": p["lost"],
                     "razed": p["razed"]} for q, p in self.players.items() if p["team"] == t]
            rows.sort(key=lambda r: -r["dmg"])
            teams.append({"name": "West" if t == 0 else "East", "won": not draw and t == won, "draw": draw,
                          "castle": round(self.castle[t]), "players": rows})
        return {"teams": teams, "fell": self._coach(),
                "cols": [["dmg", "Damage"], ["castle", "To castle"], ["kills", "Kills"], ["lost", "Units lost"],
                         ["spawned", "Units"], ["built", "Built"], ["razed", "Razed"], ["spent", "Gold spent"]]}

    def _coach(self):
        """pid -> the game-over coach line, for each human whose castle fell after it was still full at CASTLE10_T
        (brief item 4: the push outgrew the gun). main.ts shows it under the result."""
        if not self.result or self.result == DRAW or self.castle10 is None:
            return {}
        lost = 0 if self.castle[0] <= 0 else 1 if self.castle[1] <= 0 else None
        if lost is None or self.castle10[lost] < CASTLE_HP:
            return {}
        return {q: COACH_OUTGREW for q, p in self.players.items() if p["team"] == lost and q not in self.bots}

    def match_log(self):
        """One record per finished match for the big-map live review (brief "Big map", Done means 8/10: median length
        12-20 min, <= 20% on time). The room logs it as one JSON line (`MATCHLOG {...}`); no names, no ids."""
        return {"game": "castle-squabble", "result": self.result, "duration": round(self.t, 1),
                "win": "draw" if self.result == DRAW else "castle" if self.result else None,
                "castle": [round(c) for c in self.castle], "castle10": self.castle10, "limit": self.time_limit,
                # the launch settings (brief round 1: a valid sample is starting gold 300, 20 min)
                "settings": {"starting_gold": self.start_gold, "seats": sum(self.side_seats),
                             "time_limit": self.time_limit // 60},
                "teams": [{"humans": sum(1 for q, p in self.players.items() if p["team"] == t and q not in self.bots),
                           "bots": sum(1 for q, p in self.players.items() if p["team"] == t and q in self.bots)} for t in (0, 1)],
                "players": [{"bot": q in self.bots, "team": p["team"], "spent": p["spent"], "built": p["built"],
                             "spawned": p["spawned"], "lost": p["lost"], "kills": p["kills"], "razed": p["razed"],
                             "tower_gold": p["tower_gold"], "upgrades": p["upgrades"],
                             **({} if q in self.bots else {"acts": p["acts"]})}
                            for q, p in self.players.items()]}

    def lobby_sides(self) -> list:
        """Seats on each side, for the lobby."""
        return list(self.side_seats)

    def seat(self, pid, name, side) -> bool:
        """Add a player on the side they picked in the lobby."""
        self._seat_team = side if side in (0, 1) else None
        try:
            return self.add_player(pid, name)
        finally:
            self._seat_team = None

    def begin(self):
        """Seat everyone (owner: "all players sit down, and then the remainder of the seats are filled with bots"): each
        team has `team_size` seats (more if more players came than fit); players sit (all West in players vs bots,
        balanced otherwise); every empty seat on both sides becomes a bot."""
        super().begin()
        for q in [q for q in self.bots if q not in self.standins]:  # bots added before: the seats decide instead
            self.bots.discard(q)
            self.players.pop(q, None)
            self.names.pop(q, None)
        for t in (0, 1):  # every empty seat on each side is a bot (a side that took more players keeps them)
            self._seat_team = t
            while sum(1 for p in self.players.values() if p["team"] == t) < self.side_seats[t] and self.add_bot():
                pass
        self._seat_team = None

    def _id(self):
        self.nid += 1
        return self.nid

    # ---------------------------------------------------------------- input
    def command(self, pid, msg):
        p = self.players.get(pid)
        if not p or self.result:
            return
        act = msg.get("act")
        if act == "build":
            if "x" in msg:
                self.build(pid, str(msg.get("kind")), num(msg.get("x"), -1, -1, W), num(msg.get("y"), -1, -1, H))
            else:  # an old client: column/row
                team = p["team"]
                cx, cy = int(num(msg.get("cx"), -1)), int(num(msg.get("cy"), -1))
                if 0 <= cx < COLS and 0 <= cy < ROWS:
                    self.build(pid, str(msg.get("kind")), *cell_center(team, cx, cy))
        elif act == "strike":
            self.strike(pid, num(msg.get("x"), 0, 0, W), num(msg.get("y"), 0, 0, H))
        elif act == "sell":
            self.sell(pid, int(num(msg.get("id"), -1)))
        elif act == "upgrade":
            self.upgrade(pid, int(num(msg.get("id"), -1)))

    def upgrade(self, pid, bid) -> bool:
        """One more level for one of your buildings (MAX_LEVEL at most) for upgrade_cost: its hp and max grow by
        LEVEL_STEP of the level-1 hp (the damage it has taken stays), its income to level_income; units it spawns from
        now on come at its level. Selling refunds half of everything paid for it."""
        b = self.buildings.get(bid)
        p = self.players.get(pid)
        if not b or not p or b["owner"] != pid or b.get("lvl", 1) >= MAX_LEVEL:
            return False
        cost = upgrade_cost(b["kind"])
        if p["gold"] < cost:
            return False
        p["gold"] -= cost
        p["spent"] += cost
        p["upgrades"] += 1
        p["acts"] += 1
        if b["kind"] == "tower":
            p["tower_gold"] += cost
        b["paid"] = b.get("paid", BUILDINGS[b["kind"]]["cost"]) + cost
        b["lvl"] = lvl = b.get("lvl", 1) + 1
        grow = BUILDINGS[b["kind"]]["hp"] * building_mult(b["kind"], lvl) - b["max"]
        b["max"] += grow
        b["hp"] += grow
        inc = level_income(b["kind"], lvl)
        if b.get("slot") is not None:  # counted in its owner's income (_drop takes it off again)
            p["binc"] += inc - b.get("inc", BUILDINGS[b["kind"]]["income"])
        b["inc"] = inc
        self.bver += 1
        self.emit("upgrade", x=b["x"], y=b["y"], kind=b["kind"], lvl=lvl)
        return True

    def sell(self, pid, bid):
        """Sell one of your buildings: half of what it cost back (towers rise). Returns the building, or None."""
        b = self.buildings.get(bid)
        if not b or b["owner"] != pid:
            return None
        self.players[pid]["gold"] += b.get("paid", BUILDINGS[b["kind"]]["cost"]) // 2
        self.players[pid]["acts"] += 1
        self._drop(b)
        self.emit("sell", x=b["x"], y=b["y"])
        return b

    def _drop(self, b):
        """A building leaves (sold or razed): out of the buildings, its slot and its owner's counters."""
        self.buildings.pop(b["id"], None)
        self.bver += 1
        slot = b.get("slot")
        if slot is None:  # placed directly (interaction tests): in no slot, not counted
            return
        if self.slots.get(slot) == b["id"]:
            del self.slots[slot]
        p = self.players.get(b["owner"])
        if p:
            p["binc"] -= b.get("inc", BUILDINGS[b["kind"]]["income"])
            p["towers"] -= b["kind"] == "tower"

    def occupied(self, team, x, y):
        """True when the slot under (x, y) holds a building, or (x, y) is outside the team's area."""
        s = slot_at(team, x, y)
        return s is None or (team, *s) in self.slots

    def price(self, pid, kind) -> int:
        """What `kind` costs this player now: the table's cost; an Arrow Tower costs TOWER["step"] more for every
        tower the player already owns (brief "Towers": 150, 200, 250, ...): a running count (U2)."""
        cost = BUILDINGS[kind]["cost"]
        if kind == "tower":
            cost += TOWER["step"] * self.players[pid]["towers"]
        return cost

    def build(self, pid, kind, x, y) -> bool:
        """Build `kind` on the slot under (x, y), at the slot's centre (owner 2026-12-11: "snap all towers to a grid").
        An occupied slot or one outside the area fails and costs nothing."""
        p = self.players[pid]
        spec = BUILDINGS.get(kind)
        s = slot_at(p["team"], x, y)
        if not spec or s is None:
            return False
        slot = (p["team"], *s)
        if slot in self.slots:
            return False
        cost = self.price(pid, kind)
        if p["gold"] < cost:
            return False
        p["gold"] -= cost
        p["built"] += 1
        p["acts"] += 1
        p["spent"] += cost
        p["binc"] += spec["income"]
        p["towers"] += kind == "tower"
        if kind == "tower":
            p["tower_gold"] += cost
        x, y = cell_center(p["team"], *s)
        bid = self._id()
        self.buildings[bid] = {"id": bid, "kind": kind, "team": p["team"], "owner": pid,
                               "x": x, "y": y, "hp": spec["hp"], "max": spec["hp"],
                               "spawn": spec["every"] * 0.5, "cd": 0.0, "paid": cost, "slot": slot, "lvl": 1,
                               "inc": spec["income"]}
        self.slots[slot] = bid
        self.bver += 1
        self.emit("build", x=x, y=y, kind=kind)
        return True

    def strike(self, pid, x, y) -> bool:
        p = self.players[pid]
        if not p["strike"] or dist(x, y, CASTLE_X[p["team"]], CASTLE_Y) > STRIKE_REACH:
            return False
        p["strike"] = False
        p["acts"] += 1
        self.strikes.append({"x": x, "y": y, "t": STRIKE_DELAY, "team": p["team"], "owner": pid})
        self.emit("strike_call", x=x, y=y, who=self.names[pid])
        return True

    # ---------------------------------------------------------------- simulation
    def step(self, dt):
        if self.result:
            return
        self.t += dt
        if self.castle10 is None and self.t >= CASTLE10_T:
            self.castle10 = [round(c) for c in self.castle]
        self._index()
        for pid in [q for q in self.players if q in self.bots]:  # seat order (a set's order changes per process)
            self._bot(pid, dt)
        self.income_t -= dt
        if self.income_t <= 0:
            self.income_t += INCOME_EVERY
            for pid, p in self.players.items():
                p["gold"] += self.income(pid)
        self._buildings(dt)
        self._units(dt)
        self._castles(dt)
        for s in list(self.strikes):
            s["t"] -= dt
            if s["t"] <= 0:
                self.strikes.remove(s)
                self.emit("strike", x=s["x"], y=s["y"], r=STRIKE_R)
                for u in self._near(s["x"], s["y"], STRIKE_R):
                    if u["team"] != s["team"] and dist(u["x"], u["y"], s["x"], s["y"]) <= STRIKE_R:
                        self._hurt_unit(u, STRIKE_DMG, s["owner"])
        for t in (0, 1):
            if self.castle[t] <= 0:
                self.result = f"{'West' if t == 1 else 'East'} team won (castle destroyed)"
                self.emit("castle_fall", team=t)
                return
        if self.t >= self.time_limit - 1e-6:  # t is a float sum of dt: never miss the limit by a rounding error
            self.result = DRAW
            self.emit("draw")

    def roll(self, dmg):
        """One hit's damage: `dmg` +- DMG_SPREAD, uniform, from the game's seeded rng (mean = dmg)."""
        return dmg * self.rng.uniform(1 - DMG_SPREAD, 1 + DMG_SPREAD)

    # ---------------------------------------------------------------- spatial index (tech S1/S5)
    def _index(self):
        """Once a tick: the units by GRID cell, each team's unit count and the enemies at each castle. Positions are
        the tick's start (a unit moves < 6 units a tick); dead units are skipped by _near."""
        grid: dict = {}
        counts = [0, 0]
        threats: list = [[], []]
        fliers: list = [[], []]
        front: list = [None, None]
        front_melee: list = [None, None]
        engaged: list = [[None, None], [None, None]]
        xs: list = [[[], []], [[], []]]
        for u in self.units.values():
            grid.setdefault((int(u["x"] // GRID), int(u["y"] // GRID)), []).append(u)
            t = u["team"]
            counts[t] += 1
            spec = UNITS[u["kind"]]
            air = 1 if spec.get("fly") else 0
            xs[t][air].append(u["x"])
            if u.get("near"):
                e = engaged[t][air]
                if e is None or (u["x"] > e if t == 0 else u["x"] < e):
                    engaged[t][air] = u["x"]
            if air:
                fliers[t].append(u)
            else:
                if front[t] is None or (u["x"] > front[t] if t == 0 else u["x"] < front[t]):
                    front[t] = u["x"]
                if is_melee(spec) and (front_melee[t] is None or (u["x"] > front_melee[t] if t == 0 else u["x"] < front_melee[t])):
                    front_melee[t] = u["x"]
            home = 1 - t
            if dist(u["x"], u["y"], CASTLE_X[home], CASTLE_Y) < DEFEND_R:
                threats[home].append(u)
        self.grid, self.team_units, self.threats, self.front, self.front_melee = grid, counts, threats, front, front_melee
        self.fliers = fliers
        for per in xs:
            per[0].sort()
            per[1].sort()
        self.xs, self.engaged = xs, engaged
        # the buildings by CELL bucket (U3a), rebuilt when a building came or went (build / sell / raze bump `bver`;
        # the dict's identity and size catch a building placed directly, as interaction tests do)
        key = (self.bver, id(self.buildings), len(self.buildings))
        if key == self._bkey:
            return
        self._bkey = key
        bidx: dict = {}
        tidx: dict = {}
        box: list = [None, None]
        txs: list = [[], []]
        bxr: list = [None, None]
        for b in self.buildings.values():
            t, bx, by = b["team"], int(b["x"] // CELL), int(b["y"] // CELL)
            key = (t, bx, by)
            bidx.setdefault(key, []).append(b)
            r = bxr[t]
            bxr[t] = (b["x"], b["x"]) if r is None else (min(r[0], b["x"]), max(r[1], b["x"]))
            if b["kind"] == "tower":
                tidx.setdefault(key, []).append(b)
                txs[t].append(b["x"])
            k = box[t]
            if k is None:
                box[t] = [bx, by, bx, by]
            else:
                k[0], k[1], k[2], k[3] = min(k[0], bx), min(k[1], by), max(k[2], bx), max(k[3], by)
        self.bidx, self.tidx, self.bbox = bidx, tidx, box
        txs[0].sort()
        txs[1].sort()
        self.txs, self.bxr = txs, bxr

    def _contact(self, u, spec, dt):
        """M1 (docs/tech/castle-squabble.md): may a unit with no target find one this tick? True when anything it could
        pick is within reach along x (both it and the other may move a march step this tick, so the reach grows by
        2 x MAX_MARCH x dt): an enemy unit of a domain it hits, an enemy tower's notice ring, an enemy building, the enemy
        castle, a threat at home while it is near home, or its structure lock. A few bisects, no unit or building looked
        at: a marcher with nothing near makes no `_find_target` call."""
        t, ux = u["team"], u["x"]
        if u.get("lock") is not None:
            return True
        if self.threats[t] and abs(ux - CASTLE_X[t]) < RECALL_R:
            return True
        foe, pad = 1 - t, 2 * MAX_MARCH * dt
        r = aggro(spec) + pad
        hits = spec["hits"]
        if "air" in hits and within(self.xs[foe][1], ux, r):
            return True
        if "ground" not in hits:
            return False
        if within(self.xs[foe][0], ux, r) or within(self.txs[foe], ux, TOWER["range"] + TOWER_NOTICE + pad):
            return True
        b = self.bxr[foe]
        if b is not None and b[0] - r - FOOT <= ux <= b[1] + r + FOOT:
            return True
        return abs(CASTLE_X[foe] - ux) <= r + CASTLE_R

    def _nearest_building(self, index, team, x, y, bd, pad, ahead=0):
        """The live building of `team` in `index` (bidx or tidx) nearest (x, y) with dist - pad < bd, and that
        distance; (None, bd) if none. Ring search over the CELL buckets round (x, y), clipped to the team's bucket box,
        stopping once a ring can't hold anything nearer (a building k rings out is >= (k - 1) CELL away): a unit only
        looks at the buildings round it (U3a). With `ahead` (+1/-1, the asker's marching direction) a building behind
        (x) by more than half a cell is skipped (not_behind)."""
        box = self.bbox[team]
        if box is None:
            return None, bd
        x0, y0, x1, y1 = box
        cx, cy = int(x // CELL), int(y // CELL)
        best = None
        buildings = self.buildings
        for k in range(max(cx - x0, x1 - cx, cy - y0, y1 - cy) + 1):
            if (k - 1) * CELL - pad >= bd:
                break
            for bx in range(max(x0, cx - k), min(x1, cx + k) + 1):
                rows = range(max(y0, cy - k), min(y1, cy + k) + 1) if abs(bx - cx) == k else (cy - k, cy + k)
                for by in rows:
                    for b in index.get((team, bx, by), ()):
                        if b["id"] not in buildings or (ahead and (b["x"] - x) * ahead < -CELL / 2):
                            continue
                        self.bchecks += 1
                        d = dist(x, y, b["x"], b["y"]) - pad
                        if d < bd:
                            best, bd = b, d
        return best, bd

    def _near(self, x, y, r):
        """Live units in the GRID cells that touch the square of half-width r around (x, y) (callers check distance)."""
        out = []
        units, grid = self.units, self.grid
        for cx in range(int((x - r) // GRID), int((x + r) // GRID) + 1):
            for cy in range(int((y - r) // GRID), int((y + r) // GRID) + 1):
                for u in grid.get((cx, cy), ()):
                    if u["id"] in units:
                        out.append(u)
        return out

    def income(self, pid):
        return BASE_INCOME + self.players[pid]["binc"]  # a running sum (U2)

    def _buildings(self, dt):
        heal = {}  # shrines don't stack (brief step 3b): unit id -> (unit, the strongest shrine's hp/s in range)
        for b in list(self.buildings.values()):
            spec = BUILDINGS[b["kind"]]
            if spec["unit"]:
                b["spawn"] -= dt
                if b["spawn"] <= 0:
                    b["spawn"] += spec["every"]
                    self._spawn_unit(b)
            elif b["kind"] == "tower":
                b["cd"] -= dt
                if b["cd"] <= 0:
                    tgt = self._nearest_unit(b["team"], b["x"], b["y"], TOWER["range"])
                    if tgt:
                        b["cd"] = TOWER["cd"]
                        self.emit("shot", x=b["x"], y=b["y"], x2=tgt["x"], y2=tgt["y"], a="pierce")
                        self._hurt_unit(tgt, self.roll(TOWER["dmg"]) * building_mult("tower", b.get("lvl", 1)) * MATRIX[TOWER["atk"]][UNITS[tgt["kind"]]["armor"]]
                                        * air_mult(TOWER, tgt["kind"]), b["owner"])
            elif b["kind"] == "shrine":
                rate = SHRINE["heal"] * building_mult("shrine", b.get("lvl", 1))
                for u in self._near(b["x"], b["y"], SHRINE["range"]):
                    if u["team"] == b["team"] and dist(u["x"], u["y"], b["x"], b["y"]) <= SHRINE["range"]:
                        if rate > heal.get(u["id"], (None, 0.0))[1]:
                            heal[u["id"]] = (u, rate)
        for u, rate in heal.values():
            u["hp"] = min(u["max"], u["hp"] + rate * dt)

    def _spawn_unit(self, b):
        if self.team_units[b["team"]] >= UNIT_CAP:  # the timer fired, but the team is at its cap: no unit this time
            return
        self.team_units[b["team"]] += 1
        kind = BUILDINGS[b["kind"]]["unit"]
        spec = UNITS[kind]
        uid = self._id()
        if b["owner"] in self.players:
            self.players[b["owner"]]["spawned"] += 1
        lvl = b.get("lvl", 1)  # the building's level: hp and damage x level_mult, drawn bigger (castleLevel.ts)
        hp = spec["hp"] * level_mult(lvl)
        self.units[uid] = {"id": uid, "kind": kind, "team": b["team"], "owner": b["owner"],
                           "x": spawn_x(b["team"], b["x"]), "y": b["y"],
                           "hp": hp, "max": hp, "cd": 0.0, "tgt": None, "retarget": 0.0,
                           "lane": self.rng.uniform(-LANE, LANE), "lvl": lvl}
        if spec.get("shriek"):  # the first shriek at a random phase (brief step 3a)
            self.units[uid]["shriek"] = self.rng.uniform(0, SHRIEK_CD)

    def _nearest_unit(self, team, x, y, rng):
        best, bd = None, rng
        for u in self._near(x, y, rng):
            if u["team"] != team:
                d = dist(x, y, u["x"], u["y"])
                if d <= bd:
                    best, bd = u, d
        return best

    def _find_target(self, u):
        self.lookups += 1
        spec = UNITS[u["kind"]]
        # owner: "the monsters should walk to defend your castle before they go on to the other side": while enemies
        # are near your castle, units still on your half go and fight them first
        home = CASTLE_X[u["team"]]
        if abs(u["x"] - home) < RECALL_R:
            threats = [v for v in self.threats[u["team"]] if v["id"] in self.units and can_hit(spec, v["kind"])
                       and not_behind(u["team"], u["x"], v["x"], behind_reach(spec))]
            if threats:
                v = min(threats, key=lambda v: dist(u["x"], u["y"], v["x"], v["y"]))
                return ("u", v["id"])
        reach = aggro(spec)
        best, bd = None, reach
        if "ground" not in spec["hits"]:  # air only (the Harpy): its team's enemy flier list, no grid walk (U3c)
            return self._nearest_flier(u, reach)
        prefer_buildings = spec["atk"] == "siege"
        # the nearest enemy unit it can hit within its aggro: _near's cells walked inline (the tick's hottest loop: no
        # list, no per-unit calls; same cells, same order, same result)
        ux, uy, team, units, grid, hypot = u["x"], u["y"], u["team"], self.units, self.grid, math.hypot
        hits_air, hits_ground = "air" in spec["hits"], "ground" in spec["hits"]
        aa, mult = spec.get("vs_air", 1.0) > 1.0, 1.6 if prefer_buildings else 1.0
        ahead, behind = fwd(team), -behind_reach(spec)
        for cx in range(int((ux - reach) // GRID), int((ux + reach) // GRID) + 1):
            for cy in range(int((uy - reach) // GRID), int((uy + reach) // GRID) + 1):
                for v in grid.get((cx, cy), ()):
                    if v["team"] == team:
                        continue
                    fly = UNITS[v["kind"]].get("fly")
                    if not (hits_air if fly else hits_ground) or v["id"] not in units:
                        continue
                    # behind it by more than behind_reach: never turn back (not_behind, inline); within it, it hits it
                    # where it stands (design call 3 of 2026-12-11)
                    if (v["x"] - ux) * ahead < behind:
                        continue
                    d = hypot(ux - v["x"], uy - v["y"]) * mult
                    if aa and fly:
                        d *= 0.5  # an anti-air unit goes for fliers first
                    if d < bd:
                        best, bd = ("u", v["id"]), d
        if not hits_structures(spec):  # the Harpy: never buildings or the castle
            return best
        # structure lock (brief "Towers", targeting rule 2): once it has hit a structure it stays on it until it falls;
        # it may turn to fight an enemy unit in its aggro (a siege unit only one clearly nearer) and comes back after
        lock = u.get("lock")
        if lock is not None:
            pos = self._target_pos(lock)
            if pos is not None and not_behind(u["team"], u["x"], pos[0], pos[2]):
                if best is None:
                    return lock
                if prefer_buildings and bd >= dist(u["x"], u["y"], pos[0], pos[1]) - pos[2]:
                    return lock
                return best
            u["lock"] = None
        # towers first (rule 1): an enemy Arrow Tower whose range covers it, before any other building or the castle;
        # enemy units in its aggro still come first
        foe = 1 - u["team"]
        tower, _ = self._nearest_building(self.tidx, foe, u["x"], u["y"], TOWER["range"] + TOWER_NOTICE + 1e-9, 0,
                                          fwd(u["team"]))
        if tower is not None:
            return best or ("b", tower["id"])
        b, d = self._nearest_building(self.bidx, foe, u["x"], u["y"], bd, CELL / 2, fwd(u["team"]))
        if b is not None:
            best, bd = ("b", b["id"]), d
        ex = CASTLE_X[1 - u["team"]]
        if dist(u["x"], u["y"], ex, CASTLE_Y) - CASTLE_R < bd and not_behind(u["team"], u["x"], ex, CASTLE_R):
            best = ("c", 1 - u["team"])
        return best

    def _nearest_flier(self, u, reach):
        """("u", id) of the live enemy flier nearest u within reach, or None: scans only the enemy's flier list (U3c),
        so a retarget with no enemy fliers looks at no unit at all."""
        best, bd, units, ux, uy, hypot = None, reach, self.units, u["x"], u["y"], math.hypot
        for v in self.fliers[1 - u["team"]]:
            if v["id"] in units:
                d = hypot(ux - v["x"], uy - v["y"])
                if d <= bd:
                    best, bd = ("u", v["id"]), d
        return best

    def _shriek(self, u):
        """The Harpy's shriek (brief step 3a), when its timer is up: none while an enemy flier is within its aggro (it
        fights that); else the SHRIEK_N enemy ground units within SHRIEK_R nearest first, not-yet-slowed before slowed,
        get `slow` = max(slow, now + SHRIEK_DUR) (refresh, never stack). One `_near` a shriek. True if it shrieked."""
        if self._nearest_flier(u, aggro(UNITS[u["kind"]])) is not None:
            u["shriek"] = SHRIEK_RETRY
            return False
        foe, ux, uy, now = 1 - u["team"], u["x"], u["y"], self.t
        cands = []
        for v in self._near(ux, uy, SHRIEK_R):
            if v["team"] == foe and not UNITS[v["kind"]].get("fly"):
                d = dist(ux, uy, v["x"], v["y"])
                if d <= SHRIEK_R:
                    cands.append((v.get("slow", 0.0) > now, d, v["id"], v))
        if not cands:
            u["shriek"] = SHRIEK_RETRY
            return False
        cands.sort(key=lambda c: c[:3])
        until = now + SHRIEK_DUR
        for c in cands[:SHRIEK_N]:
            c[3]["slow"] = max(c[3].get("slow", 0.0), until)
        u["shriek"] = SHRIEK_CD
        self.emit("shriek", id=u["id"], x=ux, y=uy, r=SHRIEK_R)
        return True

    def _target_pos(self, tgt):
        kind, ref = tgt
        if kind == "u":
            v = self.units.get(ref)
            return (v["x"], v["y"], UNIT_R) if v else None
        if kind == "b":
            b = self.buildings.get(ref)
            return (b["x"], b["y"], CELL / 2) if b else None
        return (CASTLE_X[ref], CASTLE_Y, CASTLE_R) if self.castle[ref] > 0 else None

    def _units(self, dt):
        for u in list(self.units.values()):
            if u["id"] not in self.units:
                continue
            spec = UNITS[u["kind"]]
            u["cd"] = max(0.0, u["cd"] - dt)
            u["retarget"] -= dt
            tgt = u["tgt"]
            # with a target: the 0.5-0.8 s look as before; without one (marching): every tick, but only when the contact
            # gate says something is near (M1)
            if (self._contact(u, spec, dt) if tgt is None
                    else u["retarget"] <= 0 or self._target_pos(tgt) is None):
                u["tgt"] = self._find_target(u)
                u["retarget"] = 0.5 + self.rng.random() * 0.3
            if "shriek" in u:  # a Harpy: shrieks from where it stands when its timer is up (no move)
                u["shriek"] -= dt
                if u["shriek"] <= 0:
                    self._shriek(u)
            pos = self._target_pos(u["tgt"]) if u["tgt"] else None
            if pos is not None and u["tgt"][0] == "u" and (pos[0] - u["x"]) * fwd(u["team"]) < -behind_reach(spec):
                # its target slipped more than behind_reach behind it since the last look: never hit back past it
                # (brief step 3b section 3), look again now (one compare a unit; a search only when it happens)
                u["tgt"] = self._find_target(u)
                u["retarget"] = 0.5 + self.rng.random() * 0.3
                pos = self._target_pos(u["tgt"]) if u["tgt"] else None
            escort = False
            if pos is None and not hits_structures(spec):  # nothing in the air to fight: escort the army
                tx, ty, rad = self._escort(u), CASTLE_Y + u["lane"], 0
                escort = True
            elif pos is None:  # march down the lane
                ex = CASTLE_X[1 - u["team"]]
                tx, ty, rad = ex, CASTLE_Y + u["lane"], 0
            else:
                tx, ty, rad = pos
            d = dist(u["x"], u["y"], tx, ty)
            u["fight"] = pos is not None and d - rad <= spec["range"]
            br = brake(spec)
            u["near"] = pos is not None and d - rad <= br  # fighting or braking on its target: the engaged front (G3)
            if u["fight"]:
                if u["cd"] <= 0:  # a shrieked unit attacks SHRIEK_SLOW slower: cd x 1.25 (move speed unchanged)
                    u["cd"] = spec["cd"] / (1 - SHRIEK_SLOW) if u.get("slow", 0.0) > self.t else spec["cd"]
                    self._attack(u, spec, pos)
                continue
            held = escort
            if not is_melee(spec) and not spec.get("fly"):  # HOLD_BACK: ranged ground units stay behind the front
                f = self.front_melee[u["team"]]
                ahead = 1 if u["team"] == 0 else -1
                if f is not None and (u["x"] - f) * ahead <= HOLD_REACH:
                    limit = f - ahead * HOLD_BACK
                    if (tx - limit) * ahead > 0:  # its goal is past the line: go only as far as the line
                        tx, held = limit, True
                        d = dist(u["x"], u["y"], tx, ty)
            ahead, ycap = fwd(u["team"]), Y_HELD * dt
            tgt_g = None if pos is None else dist(u["x"], u["y"], pos[0], pos[1]) - pos[2]
            if held:
                goal_g = d
            elif pos is None:  # marching down the lane: its goal is the enemy castle's edge (brakes at it, brief item 2)
                goal_g = dist(u["x"], u["y"], CASTLE_X[1 - u["team"]], CASTLE_Y) - CASTLE_R
            else:
                goal_g = tgt_g
            step_len = self._step_len(u, spec, dt, goal_g, tgt_g, br, ahead)
            if (pos is None or held) and d <= step_len:  # at its escort spot or the line: stand there
                step = max(0.0, (tx - u["x"]) * ahead)
                if step > 0:  # never a step back (not_behind)
                    u["x"] = tx
                lim = ycap if held else max(ycap, TAN_CONE * step)
                u["y"] += clamp(ty - u["y"], -lim, lim)
                continue
            # move, with a little push away from friends so they don't stack
            mx, my = (tx - u["x"]) / (d or 1), (ty - u["y"]) / (d or 1)
            sx = sy = 0.0
            for v in self._near(u["x"], u["y"], 18):
                if v is not u and v["team"] == u["team"] and bool(UNITS[v["kind"]].get("fly")) == bool(spec.get("fly")):
                    dd = abs(v["x"] - u["x"]) + abs(v["y"] - u["y"])
                    if dd < 18:
                        sx += (u["x"] - v["x"]) or self.rng.uniform(-1, 1)
                        sy += (u["y"] - v["y"]) or self.rng.uniform(-1, 1)
            vx, vy = mx + sx * 0.05, my + sy * 0.05
            vn = math.hypot(vx, vy)
            if vn > 1:  # the push bends the step, never speeds it up
                vx, vy, vn = vx / vn, vy / vn, 1.0
            if not held and vx * ahead > 0 and abs(vy) > TAN_CONE * vx * ahead:  # off the cone, ahead: the cone's edge
                vx, vy = ahead * 0.5 * vn, math.copysign(0.8660254037844386 * vn, vy)
            nx = clamp(u["x"] + vx * step_len, 10, W - 10)
            step = (nx - u["x"]) * ahead
            if step > 0:  # never a step back, whatever the goal or the push (not_behind)
                u["x"] = nx
            # sideways: held, x clamped (step 0) or off the 60 degree cone, at most Y_HELD u/s (no crabbing)
            lim = ycap if held else max(ycap, TAN_CONE * max(0.0, step))
            u["y"] = clamp(u["y"] + clamp(vy * step_len, -lim, lim), 20, H - 20)

    def _step_len(self, u, spec, dt, g, tgt_g, br, ahead):
        """How far a unit moves this tick: the march rule (brief "Step 1 brief: march numbers", rule 1; plan step 2).
        MARCH[kind] u/s unless (a) its goal (target edge, HOLD_BACK line or escort spot: distance g) is within
        brake(spec), (b) it is behind its team's engaged front by at most brake(spec) (G3), or (c) it is inside an enemy
        Arrow Tower's notice ring (G6): then its unit speed. A march step ends at the brake line, the front's brake line
        or the ring's edge (M2: never more than a unit step past one), and no step ends closer than its range to its
        target (distance tgt_g, None without one). O(1) but for the ring test (one bisect, a tower search only near
        towers)."""
        walk = spec["speed"] * dt
        if g <= br:
            room = 0.0
        else:
            room = g - br
            e = self.engaged[u["team"]][1 if spec.get("fly") else 0]
            if e is not None:
                gap = (e - u["x"]) * ahead
                if gap >= 0:
                    room = min(room, gap - br)
            if room > 0:
                ring = TOWER["range"] + TOWER_NOTICE
                foe = 1 - u["team"]
                if within(self.txs[foe], u["x"], ring + MAX_MARCH * dt):
                    _, td = self._nearest_building(self.tidx, foe, u["x"], u["y"], ring + MAX_MARCH * dt, 0, ahead)
                    room = min(room, td - ring)
        step = walk if room <= 0 else min(MARCH[u["kind"]] * dt, max(walk, room))
        if tgt_g is not None:  # M2: never more than CONTACT_SLACK inside its own range of its target (the slack lets a
            # step bent by the friends' push still reach contact, not creep up on it tick after tick)
            step = min(step, max(0.0, tgt_g - spec["range"] + CONTACT_SLACK))
        return step

    def _escort(self, u):
        """Where an air-only unit with no flier to fight goes (brief "Gargoyle", now the Harpy): ESCORT_BEHIND behind its team's
        frontmost ground unit, never within KEEP_OUT of the enemy castle; ESCORT_HOME in front of its own castle when
        the team has no ground units. (Without it, it flies to the enemy gate and dies doing nothing.)"""
        t = u["team"]
        ahead = 1 if t == 0 else -1
        f = self.front[t]
        x = CASTLE_X[t] + ahead * ESCORT_HOME if f is None else f - ahead * ESCORT_BEHIND
        limit = CASTLE_X[1 - t] - ahead * KEEP_OUT
        return min(x, limit) if t == 0 else max(x, limit)

    def _attack(self, u, spec, pos):
        kind, ref = u["tgt"]
        if kind in ("b", "c") and u.get("lock") is None:
            u["lock"] = u["tgt"]  # the first structure it hits: it stays on it (brief "Towers", rule 2)
        if not is_melee(spec):  # ranged: a shot (the Fire Dragon breathes); melee, the Harpy's claws too, swings
            self.emit("shot", x=u["x"], y=u["y"], x2=pos[0], y2=pos[1], a="fire" if u["kind"] == "drake" else spec["atk"])
        elif spec["splash"]:  # the Troll's club sweeps through everyone round its target (the client draws the arc)
            self.emit("swing", x=u["x"], y=u["y"], x2=pos[0], y2=pos[1], r=spec["splash"])
        else:
            self.emit("swing", x=u["x"], y=u["y"])
        dmg = self.roll(spec["dmg"]) * level_mult(u.get("lvl", 1))  # one roll per attack: a splash hits all for it
        if spec["splash"] and kind == "u":
            tx, ty = pos[0], pos[1]
            for v in self._near(tx, ty, spec["splash"]):
                if v["team"] != u["team"] and dist(v["x"], v["y"], tx, ty) <= spec["splash"] and can_hit(spec, v["kind"]):
                    self._hurt_unit(v, dmg * MATRIX[spec["atk"]][UNITS[v["kind"]]["armor"]] * air_mult(spec, v["kind"]),
                                    u["owner"])
            return
        if kind == "u":
            v = self.units.get(ref)
            if v:
                self._hurt_unit(v, dmg * MATRIX[spec["atk"]][UNITS[v["kind"]]["armor"]] * air_mult(spec, v["kind"]),
                                u["owner"])
        elif kind == "b":
            b = self.buildings.get(ref)
            if b:
                hit = min(b["hp"], dmg * MATRIX[spec["atk"]]["fort"] * spec.get("vs_fort", 1.0))
                b["hp"] -= hit
                self._credit(u["owner"], "dmg", hit)
                if b["hp"] <= 0:
                    self._drop(b)
                    if u["owner"] in self.players:
                        loot = b.get("paid", BUILDINGS[b["kind"]]["cost"]) // 4  # upgrades too
                        self.players[u["owner"]]["gold"] += loot
                        self.players[u["owner"]]["razed"] += 1
                        # `by` + `g`: the earner's client floats "+g" over the rubble (castleGold.ts)
                        self.emit("rubble", x=b["x"], y=b["y"], by=u["owner"], g=loot)
                    else:
                        self.emit("rubble", x=b["x"], y=b["y"])
        else:
            hit = min(self.castle[ref], dmg * MATRIX[spec["atk"]]["fort"] * spec.get("vs_fort", 1.0))
            self.castle[ref] -= hit
            self._credit(u["owner"], "dmg", hit)
            self._credit(u["owner"], "castle_dmg", hit)
            self.emit("castle_hit", team=ref)

    def _credit(self, pid, stat, amount):
        if pid in self.players:
            self.players[pid][stat] += amount

    def _hurt_unit(self, v, dmg, by, gun=None):
        """`gun`: the team whose castle gun hit it (by is None): a kill pays that team GUN_BOUNTY of the bounty."""
        self._credit(by, "dmg", min(max(v["hp"], 0), dmg))
        v["hp"] -= dmg
        if v["hp"] <= 0 and v["id"] in self.units:
            del self.units[v["id"]]
            self._credit(v["owner"], "lost", 1)
            if by in self.players:
                bounty = round(UNITS[v["kind"]]["bounty"] * level_mult(v.get("lvl", 1)) * BOUNTY_SCALE)
                self.players[by]["gold"] += bounty
                self.players[by]["kills"] += 1
                # `by` + `g`: the killer's client floats "+g" gold over the body (castleGold.ts)
                self.emit("die", id=v["id"], x=v["x"], y=v["y"], kind=v["kind"], by=by, g=bounty)
            elif gun is not None:  # the castle gun: GUN_BOUNTY of the bounty to the castle's team, split evenly
                share = round(UNITS[v["kind"]]["bounty"] * level_mult(v.get("lvl", 1)) * GUN_BOUNTY)
                team = [p for p in self.players.values() if p["team"] == gun]
                each, extra = divmod(share, len(team)) if team else (0, 0)
                for i, p in enumerate(team):
                    p["gold"] += each + (extra if i == 0 else 0)
                # `gt` + `g`: each castle-team client floats "+g" over the body (castleGold.ts)
                self.emit("die", id=v["id"], x=v["x"], y=v["y"], kind=v["kind"], gt=gun, g=each)
            else:
                self.emit("die", id=v["id"], x=v["x"], y=v["y"], kind=v["kind"])

    def _castles(self, dt):
        for t in (0, 1):
            self.castle_cd[t] -= dt
            if self.castle_cd[t] <= 0:
                tgt = self._nearest_unit(t, CASTLE_X[t], CASTLE_Y, CASTLE_GUN["range"])
                if tgt:
                    self.castle_cd[t] = CASTLE_GUN["cd"]
                    self._gun_shot(t, tgt)

    def _gun_shot(self, t, tgt):
        """Team t's castle gun fires at `tgt`: one roll, and every enemy unit of the target's domain (ground or air)
        within CASTLE_GUN splash of the impact takes it (one _near of the tick's grid: no full scan)."""
        tx, ty, r = tgt["x"], tgt["y"], CASTLE_GUN["splash"]
        self.emit("shot", x=CASTLE_X[t], y=CASTLE_Y, x2=tx, y2=ty, a=CASTLE_GUN["atk"], r=r)
        dmg = self.roll(CASTLE_GUN["dmg"])
        row = MATRIX[CASTLE_GUN["atk"]]
        air = domain(UNITS[tgt["kind"]])
        for v in self._near(tx, ty, r):
            spec = UNITS[v["kind"]]
            if v["team"] != t and domain(spec) == air and dist(v["x"], v["y"], tx, ty) <= r:
                self._hurt_unit(v, dmg * row[spec["armor"]], None, gun=t)

    # ---------------------------------------------------------------- bots
    def _bot(self, pid, dt):
        self.ai_t[pid] = self.ai_t.get(pid, self.rng.uniform(0.5, 2.0)) - dt
        p = self.players[pid]
        team = p["team"]
        eye = self._bot_eye(pid)
        # Rescue Strike on a big push at the gate: only while it looks home (a player sees its gate only there)
        if p["strike"] and BOT_LOOKS[eye.look][0] == "home":
            near = [u for u in self._near(CASTLE_X[team], CASTLE_Y, 330) if u["team"] != team
                    and dist(u["x"], u["y"], CASTLE_X[team], CASTLE_Y) < 330]
            if len(near) >= 6:
                cx = sum(u["x"] for u in near) / len(near)
                cy = sum(u["y"] for u in near) / len(near)
                self.strike(pid, cx, cy)
        if self.ai_t[pid] > 0:
            return
        # a rich bot (bounties for levelled kills add up) decides again soon, so its gold is spent, not banked
        self.ai_t[pid] = BOT_RICH_EVERY if p["gold"] > BOT_RICH else self.rng.uniform(2.0, 4.0)
        # upgrades (owner 2026-12-11): a bot with a few buildings sometimes levels one up instead of building
        up = self.bot_upgrade_pick(pid)
        if up is not None and self.rng.random() < BOT_UPGRADE and self.upgrade(pid, up):
            return
        choice = self._bot_choice(pid)
        price = self.price(pid, choice)
        if p["gold"] < price:
            return
        spot = self.bot_spot(team, choice)
        if spot is None:
            # the area is full: level a building up before selling one (an upgrade is worth more per gold)
            if up is not None and self.upgrade(pid, up):
                return
            # the area is full (brief "Bots: placement and spending" rule 2): keep spending, one swap a decision
            if p["gold"] < price + SWAP_MARGIN:
                return
            old = self.swap_out(pid, choice)
            if old is None:
                return
            self.sell(pid, old)
            spot = self.bot_spot(team, choice)
            if spot is None:
                return
        self.build(pid, choice, *spot)

    def _bot_eye(self, pid):
        """Once a tick per bot, a few comparisons: switch the look when its time is up (or go home on a castle hit),
        and scan the screen when its 2 Hz turn comes (M5a). Returns the bot's BotEye."""
        t = self.t
        team = self.players[pid]["team"]
        eye = self.eyes.get(pid)
        if eye is None:
            i = sum(1 for q in self.players if q in self.bots and q in self.eyes)
            eye = self.eyes[pid] = BotEye(t, i, self.castle[team])
        if self.castle[team] < eye.hp:  # the castle alert: look home now, the cycle restarts there
            eye.look, eye.until = 1, t + BOT_LOOKS[1][1]
        elif t >= eye.until - 1e-6:  # t is a float sum of dt
            eye.look = (eye.look + 1) % len(BOT_LOOKS)
            eye.until = t + BOT_LOOKS[eye.look][1]
        eye.hp = self.castle[team]
        if t >= eye.scan_t - 1e-6:
            eye.scan_t += BOT_SCAN_EVERY
            if eye.scan_t <= t:  # a long dt (or a stand-in seated late): never catch up by scanning twice
                eye.scan_t = t + BOT_SCAN_EVERY
            self._bot_scan(pid, eye)
        return eye

    def bot_look_x(self, team, look):
        """The x the bot's screen is centred on (clamped to the map, as a player's camera is)."""
        if look == "home":
            x = CASTLE_X[team] + fwd(team) * BOT_LOOK_AHEAD
        elif look == "front":
            x = self.front[team] if self.front[team] is not None else W / 2
        else:  # the enemy castle with its whole build area, as the E jump shows it
            x = CASTLE_X[1 - team] + fwd(team) * BOT_LOOK_AHEAD
        return clamp(x, SCREEN_W / 2, W - SCREEN_W / 2)

    def _bot_scan(self, pid, eye):
        """What is on the bot's screen now goes into its memory: one pass over the units and one over the buildings
        (M5a). A remembered building whose spot is on screen and that is not there is seen gone. Memories of units and
        buildings that no longer exist are dropped (M5b: the dict stays <= UNIT_CAP + 156)."""
        t = self.t
        team = self.players[pid]["team"]
        cx = self.bot_look_x(team, BOT_LOOKS[eye.look][0])
        x0, x1 = cx - SCREEN_W / 2, cx + SCREEN_W / 2
        eye.scans += 1
        for u in self.units.values():
            if u["team"] != team and x0 <= u["x"] <= x1:
                eye.units.saw(u["id"], t, u["x"], u["y"], kind=u["kind"])
        on = set()
        for b in self.buildings.values():
            if b["team"] != team and x0 <= b["x"] <= x1:
                eye.blds.saw(b["id"], t, b["x"], b["y"], kind=b["kind"])
                on.add(b["id"])
        for k in [k for k, m in eye.blds.seen.items() if k not in on and x0 <= m["x"] <= x1]:
            eye.blds.drop(k)  # seen gone
        eye.units.prune(t, self.units)
        eye.blds.prune(t, self.buildings)

    def bot_seen(self, pid):
        """The kinds of the enemy units and buildings the bot remembers (not yet faded): all `_bot_choice` knows of
        the enemy (M5c)."""
        eye = self._bot_eye_now(pid)
        t = self.t
        units = [m["kind"] for m in eye.units.seen.values() if t - m["t"] <= BOT_FORGET_UNIT]
        blds = [m["kind"] for m in eye.blds.seen.values() if t - m["t"] <= BOT_FORGET_BUILDING]
        return units, blds

    def _bot_eye_now(self, pid):
        """The bot's eye without advancing it (made on first use)."""
        eye = self.eyes.get(pid)
        return eye if eye is not None else self._bot_eye(pid)

    def bot_upgrade_pick(self, pid):
        """The bot's building to level up: with >= BOT_UPGRADE_MIN buildings, its lowest-level spawner (else its
        lowest-level building) below MAX_LEVEL; ties: the oldest. None = nothing to upgrade."""
        mine = [b for b in self.buildings.values() if b["owner"] == pid and b.get("lvl", 1) < MAX_LEVEL]
        if sum(1 for b in self.buildings.values() if b["owner"] == pid) < BOT_UPGRADE_MIN or not mine:
            return None
        return min(mine, key=lambda b: (not BUILDINGS[b["kind"]]["unit"], b.get("lvl", 1), b["id"]))["id"]

    def lattice(self, team, from_back):
        """The bot's candidate spots (brief "Bots" rule 1): the 156 slot centres (LATTICE = CELL), column by column
        from the back edge (far from the enemy) or the front edge, each column top to bottom."""
        x0 = zone_x0(team)
        xs = [x0 + FOOT + LATTICE * i for i in range(int((COLS - 1) * CELL / LATTICE) + 1)]
        ys = [ZONE_Y + FOOT + LATTICE * j for j in range(int((ROWS - 1) * CELL / LATTICE) + 1)]
        back_first = (team == 0) == from_back  # West's back edge is its smallest x
        for x in (xs if back_first else xs[::-1]):
            for y in ys:
                yield x, y

    def bot_spot(self, team, choice):
        """The first free slot centre: spawners and the Bank from the back edge, towers and shrines from the front.
        O(slots): one dict lookup a slot."""
        front = choice in ("tower", "shrine")
        return next(((x, y) for x, y in self.lattice(team, from_back=not front) if not self.occupied(team, x, y)), None)

    def swap_out(self, pid, choice):
        """Which of the bot's buildings it sells to make room (rule 2): its cheapest spawner of a kind it owns >= 2 of,
        never a Bank, a tower or the choice's kind; ties: the oldest. None = nothing to sell."""
        mine = [b for b in self.buildings.values() if b["owner"] == pid]
        count: dict = {}
        for b in mine:
            count[b["kind"]] = count.get(b["kind"], 0) + 1
        sellable = [b for b in mine if BUILDINGS[b["kind"]]["unit"] and b["kind"] != choice and count[b["kind"]] >= 2]
        if not sellable:
            return None
        return min(sellable, key=lambda b: (BUILDINGS[b["kind"]]["cost"], b["id"]))["id"]

    MELEE_SPAWNERS = ("barracks", "kennel", "stable", "range", "quarry")
    RANGED_SPAWNERS = ("archery", "mage", "workshop")
    ANY = ("barracks", "range", "kennel", "stable", "mage", "archery", "workshop", "roost", "tower", "shrine", "stable",
           "mage", "archery", "quarry")

    def _bot_choice(self, pid):
        """What a bot builds next (brief "Bots"): counter what the enemy fields. Enemy fliers >= 2: Archery Range /
        Shaman Hut / Harpy Eyrie (the Spire never otherwise); heavy -> Shaman; light -> Archery Range / Centaur
        Grove; medium -> War Camp / Goblin Den; a melee-only enemy (>= 4 units) -> Dragon Roost; >= 2 enemy Arrow
        Towers -> Siege Workshop; >= 4 enemy Goblins -> Troll Quarry (its own roll, before the melee-only and armor
        counters). A bot with spawners but no melee spawner builds one before a second ranged spawner. The enemy's
        units and towers are the ones the bot remembers seeing (step 5): no sightings, no counter."""
        team = self.players[pid]["team"]
        # its own buildings through its team's slots (own-team state is public), the enemy only from memory (M5c)
        mine = [self.buildings[b]["kind"] for (tm, _, _), b in self.slots.items()
                if tm == team and self.buildings[b]["owner"] == pid]
        seen_units, seen_blds = self.bot_seen(pid)
        foes = [UNITS[k] for k in seen_units]
        fliers = sum(1 for s in foes if s.get("fly"))
        armor = {"light": 0, "medium": 0, "heavy": 0}
        for s in foes:
            armor[s["armor"]] += 1
        top = max(armor, key=armor.get)
        counter = {"light": ["archery", "range"], "medium": ["barracks", "kennel"], "heavy": ["mage"]}
        melee_only = len(foes) >= 4 and not any(s.get("fly") or not is_melee(s) for s in foes)
        enemy_towers = seen_blds.count("tower")
        goblins = seen_units.count("raider")
        r = self.rng.random()
        if len(mine) < 2:
            choice = self.rng.choice(["barracks", "range", "kennel"])
        elif fliers >= 2 and r < 0.8:
            choice = self.rng.choice(["archery", "mage", "aerie"])
        elif mine.count("bank") < 1 and len(mine) >= 3 and r < 0.4:
            choice = "bank"
        elif enemy_towers >= 2 and r < 0.6:
            choice = "workshop"
        elif goblins >= 4 and self.rng.random() < 0.6:  # the crowd smasher vs the swarm (brief "The Troll returns")
            choice = "quarry"
        elif melee_only and r < 0.6:
            choice = "roost"
        elif armor[top] >= 3 and r < 0.8:
            choice = self.rng.choice(counter[top])
        else:
            choice = self.rng.choice(self.ANY)
        if choice in self.RANGED_SPAWNERS and not any(k in self.MELEE_SPAWNERS for k in mine) \
                and any(k in self.RANGED_SPAWNERS for k in mine):
            choice = self.rng.choice(["barracks", "kennel", "stable"])  # keep a front line before more archers
        return choice

    # ---------------------------------------------------------------- view
    def view(self, pid, since=None):
        """One viewer's snapshot (U5, docs/tech/castle-squabble.md). `since` is the building-list version (`bv`) this
        viewer already holds (the room keeps it per socket): the list `b` is sent only when it changed (build / sell /
        raze bump `bver`), so a new socket (join, reconnect) gets it in full. Building hp goes every time as the small
        `bh` list of the damaged ones only ([id, hp 0..1]; absent = all whole). Units go as one flat int list
        (`wire_units`)."""
        me = self.players.get(pid)
        out = {
            "w": W, "h": H, "vw": SCREEN_W, "cell": CELL, "cols": COLS, "rows": ROWS, "zy": ZONE_Y, "zx": [zone_x0(0), zone_x0(1)],
            "cx": CASTLE_X, "cyy": CASTLE_Y, "cr": CASTLE_R, "castle": [round(c) for c in self.castle],
            "cmax": CASTLE_HP, "t": round(self.t), "tl": self.time_limit, "income_in": round(self.income_t, 1),
            "bv": self.bver,
            "u": self.wire_units(),
            "strikes": [[r1(s["x"]), r1(s["y"]), round(s["t"], 2)] for s in self.strikes],
            "board": [{"id": q, "n": self.names[q], "tm": p["team"], "c": p["color"], "k": p["kills"],
                       "inc": self.income(q), "rs": p["strike"]} for q, p in self.players.items()],
        }
        if since != self.bver:
            out["b"] = [[b["id"], b["kind"], b["team"], self.players.get(b["owner"], {}).get("color", 0), b["x"], b["y"],
                         round(b["hp"] / b["max"], 2), b["owner"] == pid] + ([b["lvl"]] if b.get("lvl", 1) > 1 else [])
                        for b in self.buildings.values()]  # a level only past 1 (castleLayer.ts reads r[8] ?? 1)
        bh = [[b["id"], round(b["hp"] / b["max"], 2)] for b in self.buildings.values() if b["hp"] < b["max"]]
        if bh:
            out["bh"] = bh
        if me:
            out["me"] = {"id": pid, "tm": me["team"], "gold": me["gold"], "inc": self.income(pid),
                         "strike": me["strike"], "reach": STRIKE_REACH, "prices": {"tower": self.price(pid, "tower")}}
        return out

    def wire_units(self) -> list:
        """The units as one flat int list, 5 numbers a unit (U5: 400 units in ~9 KB, not 15): id minus the previous
        id, code = ((((level - 1) x len(UNITS) + kind index) x 2 + team) x 2 + fighting) x 2 + slowed (kind index into
        static `ukinds`; level 1-MAX_LEVEL: a level-1 unit's code is < 80, two digits; slowed = under a Harpy's shriek,
        step 3a), x, y (whole world units) and hp in percent. castleSnap.ts decodes it."""
        out, prev, now = [], 0, self.t
        for u in self.units.values():
            lvl = min(MAX_LEVEL, max(1, int(u.get("lvl", 1))))
            out += (u["id"] - prev, ((((lvl - 1) * NKINDS + UKIND[u["kind"]]) * 2 + u["team"]) * 2 + (1 if u.get("fight") else 0)) * 2
                    + (1 if u.get("slow", 0.0) > now else 0),
                    round(u["x"]), round(u["y"]), max(0, min(100, round(100 * u["hp"] / u["max"]))))
            prev = u["id"]
        return out

    def static(self):
        return {"buildings": BUILDINGS, "units": UNITS, "matrix": MATRIX, "tower": TOWER, "gun": CASTLE_GUN, "gun_bounty": GUN_BOUNTY, "bounty_scale": BOUNTY_SCALE, "ukinds": list(UNITS), "march": MARCH,
                "upgrade": {"max": MAX_LEVEL, "frac": UPGRADE_FRAC, "step": LEVEL_STEP,
                            "steps": {k: level_step(k) for k in BUILDINGS},
                            "cost": {k: upgrade_cost(k) for k in BUILDINGS}}}
