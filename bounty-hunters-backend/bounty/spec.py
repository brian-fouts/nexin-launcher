"""Bounty Hunters: what the launcher and gamekit need to know (docs/games/bounty-hunters.md)."""
from gamekit.spec import GameSpec, bots_field

SPEC = GameSpec("bounty-hunters", "Bounty Hunters", "bounty.game", (1, 8), [
    bots_field(3),
    {"key": "kill_limit", "type": "number", "label": "Points to win", "min": 5, "max": 50, "default": 15},
])
