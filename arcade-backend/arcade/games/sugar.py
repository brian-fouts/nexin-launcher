"""Shroom World (was Sugar Rush Funhouse; owner: "it's not about candy... everything should be psychedelic"):
walking maze, no grace off the path. Magic mushrooms go to a 6-slot inventory; you eat one when you choose (keys 1-6,
+10 each). Each lasts a minute of game time and makes the world sway; three active at once is a bad trip.
Checkpoint bands are one way; crossing one revives the dead teammates behind it there (escape.Band)."""
from .escape import WALK, EscapeGame, Preset
from .levels import SUGAR

PRESET = Preset(name="Shroom World", levels=SUGAR, revive_touch=True, revive_checkpoint=True, sugar=True, grace=0.0, walk=WALK / 2)


class Game(EscapeGame):
    PRESET = PRESET
