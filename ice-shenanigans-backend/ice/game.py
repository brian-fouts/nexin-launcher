"""Ice Shenanigans (docs/games/escape-games.md): slide, steer, revive by touch."""
from gamekit.escape import EscapeGame, Preset
from .levels import ICE

PRESET = Preset(name="Ice Shenanigans", levels=ICE, revive_touch=True, grace=0.1, skates="fm", boost=True,
                milestones=True, modes=True)  # fast and mirror ice need skates


class Game(EscapeGame):
    PRESET = PRESET
