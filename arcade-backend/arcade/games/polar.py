"""Polar Pickup (docs/arcade/escape-games.md): steer on ice only with boots, rescue penguins. Like every maze game, a
teammate sliding over your body revives you (owner: "all maze games are multiplayer and players revive when allies walk
over their corpse"); checkpoints still bring everyone back too."""
from .escape import EscapeGame, Preset
from .levels import POLAR

PRESET = Preset(name="Polar Pickup", levels=POLAR, revive_touch=True, revive_checkpoint=True, boots=True,
                grace=0.1)


class Game(EscapeGame):
    PRESET = PRESET
