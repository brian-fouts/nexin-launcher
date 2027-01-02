"""Nexin Siege, Bug Hunt: its numbers (docs/arcade/nexin-siege-bug-hunt.md, which wins over this file). Metres, seconds. The soldiers' are in
siege_data.py and the same on every map."""
import math
from dataclasses import dataclass

from .siege_data import DT, TICK, Build


@dataclass(frozen=True)
class Kind:
    """One kind of creature (section 4)."""
    n: int  # its number on the wire
    name: str
    health: float
    speed: float
    r: float
    apart: float  # m between the middles of two of them
    damage: float
    every: int  # steps from one attack to the next
    warning: int  # steps it stands still before it strikes
    weapon: int  # what the page is told somebody died of
    pay: int
    cost: float  # what it takes from a stage's budget


KINDS = {"scuttler": Kind(1, "Scuttler", 30, 5.25, 0.4, 0.95, 8, 36, 12, 32, 4, 30)}
CLIMB = TICK  # steps it takes to climb out of a hole; it can be hit then and can't attack
STRIKE, SETTLE = 8, 9  # steps of the strike and of getting its feet back
PUSH = 0.18  # m a step at most that they give way to each other: as fast as they run
BRAKE = 0.15  # s from full speed to a standstill
TURN = 12 * DT  # radians a step
REACH, REACH_ON, REACH_BUILT = 1.25, 2.0, 0.75  # m from its middle to the edge of who it starts to attack; of who it already had before it at its last look; of something built
LEAP_M, LEAP = 1.5, 4  # m that it leaps as it strikes, and in how many steps of the strike: then it bites
REACH_HIT, ARC = 1.0, math.radians(60)  # m from where it lands to the edge of who it hits; to each side of where it aims

# senses (section 4)
SIGHT, SIGHT_UP, BEHIND, RAID_SIGHT = 12.0, 8.0, 4.0, 8.0  # the last: in a surge only who is so near makes it leave its way
CALLS, CALL_STEPS = 10.0, 30  # m within which it calls others to who it sees, and how often
SEARCH = 5 * TICK  # steps it looks about where it last saw or heard somebody
SHIMMER_STEPS = TICK // 2  # steps an invisible one near before it must be in sight
SEAT_M, WAIT_M = 8, 4  # m from the generator at which it picks its place beside it, and waits for one if all are taken
DETOUR = 15  # steps of a cell it goes round something built rather than through it
THINK = 6  # steps between two looks around
CELLS_A_STEP, NEAR_CELLS, FAR_CELLS = 200, 400, 1500  # of the searches for ways: in a step for all creatures (tech C3); for one to somebody near, and to the generator or home
SULKS = 3 * TICK  # steps it leaves somebody alone it found no way to

# strength (section 3)
ALIVE_MOST, CROWD = 40, 24  # creatures, and soldiers in this mode, bots included
AUTO = 4  # soldiers that "auto" bots fill up to
GENERATOR, GENERATOR_S, REGAINS = 900, 12.7, 0.25  # health for each S, up to so many, and the part of it that comes back in a quiet
E = 18  # health a second that one soldier shoots away (section 6)
TIME = 1200

# money (section 8)
DAMAGE_PAY, STAGE_PAY = 0.1, 50  # for each health of a mouth or core; for a nest shut or a surge beaten, to everybody active

CRATE_M = 2.0  # m from the middle of an ammo crate
WAKES = 30  # m on foot from a mouth
CROWDED = 3.0  # m: nothing climbs out with somebody so near
PACK_S, PUSH_PACK_S, PACK_GAP = 5.0, 4.0, 6  # s from one pack to the next, in a surge and in a push; steps between two out of the same hole
SMALL = 2  # S below which a push comes in packs like a surge's
TWO_SIDES = 2  # S from which a surge comes from one side more
SWARM_S = 12.7  # S from which a surge of one kind sends no more: as many as may be alive can't fight faster. Each then pays more, so that all together pay the same
HOME_M = 14  # m from the generator: who is so near is at home

PLACES = {
    "generator": Build(20, "Generator", "", 0, 0, 1, 1, 12, 0, 0, 0, 0, 0),
    "mouth": Build(21, "Mouth", "", 0, 0, 1, 1, 4, 0, 0, 0, 0, 0),
    "core": Build(22, "Core", "", 0, 0, 1, 1, 9, 0, 0, 0, 0, 0),
}


@dataclass(frozen=True)
class Stage:
    kind: str  # "ready", "push", "dig", "surge" or "quiet"
    name: str
    time: float  # s it lasts, or is meant to (a push and a surge)
    fight: float = 0.0  # s of it that are fighting
    load: float = 0.0
    load_few: float = 0.0  # the load below S 2, where somebody alone has to be at two sides; 0: the same
    g: float = 1.0  # what shopping, turrets and cars add to a soldier
    nest: str = ""
    health: float = 0.0  # of the nest, for each S; half of it counts in the budget
    holes: tuple = ()  # where a surge comes from: (hole, from which S)
    mix: tuple = (("scuttler", 1.0),)  # by number

    def budget(self, s: float) -> float:
        """Health to shoot away in it, half of the nest's too."""
        return (self.load_few if self.load_few and s < TWO_SIDES else self.load) * E * self.fight * self.g * s

    def creatures(self, s: float) -> float:
        """How many it sends."""
        if self.kind == "surge" and len(self.mix) == 1:
            s = min(s, SWARM_S)
        return max(0.0, self.budget(s) - self.health * s / 2) / sum(KINDS[k].cost * part for k, part in self.mix)

    def worth(self, s: float) -> float:
        """How many times its ordinary pay a creature in it brings."""
        return max(1.0, s / SWARM_S) if self.kind == "surge" and len(self.mix) == 1 else 1.0


QUIET = Stage("quiet", "Quiet", 45)
# So far (step H1, without push 2 before the second surge); the last stage there is ends the match with a win. Slingers are a fifth of both mixes from H2 on.
MATCH = (
    Stage("ready", "Ready", 25),
    Stage("push", "Push 1", 145, 135, 0.75, nest="west", health=1300),
    Stage("dig", "Surge 1", 15, holes=(("west", 0), ("north", TWO_SIDES))),
    Stage("surge", "Surge 1", 60, 60, 0.59, g=1.1, holes=(("west", 0), ("north", TWO_SIDES))),
    QUIET,
    Stage("dig", "Surge 2", 15, holes=(("west", 0), ("north", 0), ("east", TWO_SIDES))),
    Stage("surge", "Surge 2", 60, 60, 0.68, g=1.25, load_few=0.54, holes=(("west", 0), ("north", 0), ("east", TWO_SIDES))),
)


def strength(people: int, bots: int) -> float:
    """S: how strong the squad is."""
    return max(0.8, people + 0.6 * bots - 0.2)


def generator(s: float) -> float:
    """Its full health."""
    return GENERATOR * min(s, GENERATOR_S)


def alive_most(s: float) -> int:
    return min(ALIVE_MOST, math.floor(2 + 3 * s + 1e-9))


def cars_most(soldiers: int) -> int:
    """One for every eight begun."""
    return min(3, math.ceil(soldiers / 8))


def turrets_most(s: float) -> int:
    """For the whole side, on top of what each engineer and team may have."""
    return min(10, math.floor(2 + s / 3 + 1e-9))
