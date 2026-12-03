"""Sugar Rush Funhouse (docs/arcade/escape-games.md): walking maze, no grace off the path, candy sugar meter."""
from .escape import EscapeGame, Preset
from .levels import SUGAR

PRESET = Preset(name="Sugar Rush Funhouse", levels=SUGAR, revive_touch=True, sugar=True, grace=0.0)


class Game(EscapeGame):
    PRESET = PRESET
