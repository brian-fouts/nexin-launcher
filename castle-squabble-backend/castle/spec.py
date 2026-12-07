"""Castle Squabble: what the launcher and gamekit need to know (docs/games/castle-squabble.md)."""
from gamekit.spec import GameSpec, bots_field

SPEC = GameSpec("castle-squabble", "Castle Squabble", "castle.game", (1, 8), [
    bots_field(1),
    {"key": "starting_gold", "type": "number", "label": "Starting gold", "min": 100, "max": 2000, "default": 300},
])
