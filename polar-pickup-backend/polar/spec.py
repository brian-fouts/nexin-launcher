"""Polar Pickup: what the launcher and gamekit need to know (docs/games/polar-pickup.md)."""
from gamekit.spec import GameSpec
from gamekit.escape import ESCAPE_SCHEMA

SPEC = GameSpec("polar-pickup", "Polar Pickup", "polar.game", (1, 8), ESCAPE_SCHEMA)
