"""Shroom World backend: Django + Channels on daphne, serving this one game (gamekit does the rest)."""
from gamekit.settings import *  # noqa: F401,F403
from gamekit.settings import env_url

GAME_SPEC = "sugar.spec.SPEC"
FRONTEND_URL = env_url("FRONTEND_URL", "https://sugar-rush.loki-console.com")
CONTROL_URL = env_url("CONTROL_URL", "http://sugar-rush-backend.sugar-rush:8030/internal")
