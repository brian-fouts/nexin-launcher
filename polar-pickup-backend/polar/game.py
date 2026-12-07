"""Polar Pickup (docs/games/escape-games.md): steer on ice only with boots, rescue penguins, checkpoints revive."""
from gamekit.escape import EscapeGame, Preset
from .levels import POLAR

PRESET = Preset(name="Polar Pickup", levels=POLAR, revive_touch=False, revive_checkpoint=True, boots=True,
                grace=0.1)


class Game(EscapeGame):
    PRESET = PRESET
