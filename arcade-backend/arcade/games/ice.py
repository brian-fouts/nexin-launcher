"""Ice Shenanigans (docs/arcade/escape-games.md): slide, steer, revive by touch."""
from .escape import EscapeGame, Preset
from .levels import ICE

# fast and mirror ice need skates; touching a snow bank kills (D10); easy slides at x0.85 (one map, every difficulty)
PRESET = Preset(name="Ice Shenanigans", levels=ICE, revive_touch=True, skates="fm", boost=True,
                milestones=True, modes=True, bank_touch=True, easy_ice=0.85)


class Game(EscapeGame):
    PRESET = PRESET
