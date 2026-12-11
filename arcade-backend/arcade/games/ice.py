"""Ice Shenanigans (docs/arcade/escape-games.md): slide, steer, revive by touch."""
from .escape import EscapeGame, Preset
from .levels import ICE

PRESET = Preset(name="Ice Shenanigans", levels=ICE, revive_touch=True, grace=0.1, skates="fm", boost=True,
                milestones=True, modes=True, bank_depth=4.0)  # fast and mirror ice need skates; bank kills at 4 u deep (6 easy)


class Game(EscapeGame):
    PRESET = PRESET
