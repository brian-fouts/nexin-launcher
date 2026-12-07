"""Bling My Grunt: what the launcher and gamekit need to know (docs/games/bling-my-grunt.md)."""
from gamekit.spec import GameSpec, bots_field

SPEC = GameSpec("bling-my-grunt", "Bling My Grunt", "bling.game", (1, 8), [
    bots_field(3),
    {"key": "time_limit", "type": "number", "label": "Time limit (minutes; then most kills wins)", "min": 5,
     "max": 60, "default": 20},
])
