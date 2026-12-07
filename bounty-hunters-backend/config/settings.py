"""Bounty Hunters backend: Django + Channels on daphne, serving this one game (gamekit does the rest)."""
from gamekit.settings import *  # noqa: F401,F403
from gamekit.settings import env_url

GAME_SPEC = "bounty.spec.SPEC"
FRONTEND_URL = env_url("FRONTEND_URL", "https://bounty-hunters.loki-console.com")
CONTROL_URL = env_url("CONTROL_URL", "http://bounty-hunters-backend.bounty-hunters:8030/internal")
