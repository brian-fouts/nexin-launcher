"""Bling My Grunt backend: Django + Channels on daphne, serving this one game (gamekit does the rest)."""
from gamekit.settings import *  # noqa: F401,F403
from gamekit.settings import env_url

GAME_SPEC = "bling.spec.SPEC"
FRONTEND_URL = env_url("FRONTEND_URL", "https://bling-my-grunt.loki-console.com")
CONTROL_URL = env_url("CONTROL_URL", "http://bling-my-grunt-backend.bling-my-grunt:8030/internal")
