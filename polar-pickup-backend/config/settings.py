"""Polar Pickup backend: Django + Channels on daphne, serving this one game (gamekit does the rest)."""
from gamekit.settings import *  # noqa: F401,F403
from gamekit.settings import env_url

GAME_SPEC = "polar.spec.SPEC"
FRONTEND_URL = env_url("FRONTEND_URL", "https://polar-pickup.loki-console.com")
CONTROL_URL = env_url("CONTROL_URL", "http://polar-pickup-backend.polar-pickup:8030/internal")
