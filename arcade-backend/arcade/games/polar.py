"""Polar Pickup (docs/arcade/polar-pickup.md): about half on foot through rock mazes on packed snow, half on ice, where
you steer only with boots. Goal: anyone on the exit clears the level; the score is the clear, the time under par and
the continues left. Like every maze game, a teammate sliding over your body revives you (owner: "all maze games are
multiplayer and players revive when allies walk over their corpse"); checkpoints bring everyone back too."""
from .escape import EscapeGame, Preset
from .levels import POLAR

PRESET = Preset(name="Polar Pickup", levels=POLAR, revive_touch=True, revive_checkpoint=True, boots=True,
                grace=0.1, par_score=True)


class Game(EscapeGame):
    PRESET = PRESET
