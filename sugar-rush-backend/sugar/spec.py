"""Shroom World: what the launcher and gamekit need to know (docs/games/sugar-rush.md)."""
from gamekit.spec import GameSpec
from gamekit.escape import ESCAPE_SCHEMA

SPEC = GameSpec("sugar-rush", "Shroom World", "sugar.game", (1, 8), ESCAPE_SCHEMA)
