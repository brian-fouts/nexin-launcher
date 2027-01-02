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
REACH, REACH_HIT, ARC = 0.75, 1.0, math.radians(60)  # m from its middle to the edge of who it starts to attack, and of who it hits; to each side of where it aims

# senses (section 4)
SIGHT, SIGHT_UP, BEHIND, RAID_SIGHT = 12.0, 8.0, 4.0, 8.0  # the last: in a surge only who is so near makes it leave its way
CALLS, CALL_STEPS = 10.0, 30  # m within which it calls others to who it sees, and how often
SEARCH = 5 * TICK  # steps it looks about where it last saw or heard somebody
SHIMMER_STEPS = TICK // 2  # steps an invisible one near before it must be in sight
DETOUR = 15  # steps of a cell it goes round something built rather than through it
THINK = 6  # steps between two looks around
CELLS_A_STEP, NEAR_CELLS, FAR_CELLS = 200, 400, 1500  # of the searches for ways: in a step for all creatures (tech C3); for one to somebody near, and to the generator or home
SULKS = 3 * TICK  # steps it leaves somebody alone it found no way to

# strength (section 3)
ALIVE_MOST, CROWD = 40, 24  # creatures, and soldiers in this mode, bots included
AUTO = 4  # soldiers that "auto" bots fill up to
GENERATOR, REGAINS = 900, 0.25  # health for each S, and the part of it that comes back in a quiet
E = 18  # health a second that one soldier shoots away (section 6)
TIME = 1200

# money (section 8)
DAMAGE_PAY, STAGE_PAY = 0.1, 50  # for each health of a mouth or core; for a nest shut or a surge beaten, to everybody active

CRATE_M = 2.0  # m from the middle of an ammo crate
WAKES = 30  # m on foot from a mouth
CROWDED = 3.0  # m: nothing climbs out with somebody so near
PACK_S, PACK_GAP = 5.0, 6  # s from one pack to the next; steps between two out of the same hole
TWO_SIDES = 6  # S from which the first surge comes from two sides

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
    g: float = 1.0  # what shopping, turrets and cars add to a soldier
    nest: str = ""
    health: float = 0.0  # of the nest, for each S
    holes: tuple = ()  # where a surge comes from: (hole, from which S)
    mix: tuple = (("scuttler", 1.0),)  # by number

    def budget(self, s: float) -> float:
        """Health to shoot away in it, the nest's too."""
        return self.load * E * self.fight * self.g * s

    def creatures(self, s: float) -> float:
        """How many it sends."""
        return max(0.0, self.budget(s) - self.health * s) / sum(KINDS[k].cost * part for k, part in self.mix)


QUIET = Stage("quiet", "Quiet", 45)
# So far (step H1); the last stage there is ends the match with a win. Slingers are a fifth of both mixes from H2 on.
MATCH = (
    Stage("ready", "Ready", 25),
    Stage("push", "Push 1", 145, 135, 0.56, 1.0, "west", 650),
    Stage("dig", "Surge 1", 15, holes=(("west", 0), ("north", TWO_SIDES))),
    Stage("surge", "Surge 1", 60, 60, 0.59, 1.1, holes=(("west", 0), ("north", TWO_SIDES))),
)


def strength(people: int, bots: int) -> float:
    """S: how strong the squad is."""
    return max(0.8, people + 0.5 * bots - 0.2)


def alive_most(s: float) -> int:
    return min(ALIVE_MOST, math.floor(4.5 + 1.5 * s + 1e-9))


def turrets_most(s: float) -> int:
    """For the whole side, on top of what each engineer and team may have."""
    return min(10, math.floor(2 + s / 3 + 1e-9))
