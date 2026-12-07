"""Shroom World (was Sugar Rush Funhouse; owner: "it's not about candy... everything should be psychedelic"):
walking maze, no grace off the path; magic mushrooms fill the trip meter, and 100 is a bad trip."""
from gamekit.escape import EscapeGame, Preset
from .levels import SUGAR

PRESET = Preset(name="Shroom World", levels=SUGAR, revive_touch=True, sugar=True, grace=0.0)


class Game(EscapeGame):
    PRESET = PRESET
