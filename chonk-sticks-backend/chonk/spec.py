"""Chonk Sticks: what the launcher and gamekit need to know (docs/games/chonk-sticks.md)."""
from gamekit.spec import GameSpec, bots_field

SPEC = GameSpec("chonk-sticks", "Chonk Sticks", "chonk.game", (1, 10), [
    bots_field(3, 9),
    {"key": "kill_limit", "type": "number", "label": "Team kills to win", "min": 5, "max": 50, "default": 15},
    {"key": "bounce", "type": "boolean", "label": "Hooks bounce off walls", "default": True},
])
