"""Ice Shenanigans: what the launcher and gamekit need to know (docs/games/ice-shenanigans.md)."""
from gamekit.spec import GameSpec
from gamekit.escape import ESCAPE_SCHEMA

SPEC = GameSpec("ice-shenanigans", "Ice Shenanigans", "ice.game", (1, 8), ESCAPE_SCHEMA + [
    {"key": "mode", "type": "choice", "label": "Mode", "default": "co-op",
     "choices": ["co-op", "2 teams", "3 teams", "4 teams", "free for all"]},
    # owner: a race is won by finishing order (first player per team ranks the team) or by being the last one standing
    {"key": "race_win", "type": "choice", "label": "Race won by", "default": "finish order",
     "choices": ["finish order", "last standing"]},
])
