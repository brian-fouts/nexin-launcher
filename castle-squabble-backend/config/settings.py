"""Castle Squabble backend: Django + Channels on daphne, serving this one game (gamekit does the rest)."""
from gamekit.settings import *  # noqa: F401,F403
from gamekit.settings import env_url

GAME_SPEC = "castle.spec.SPEC"
FRONTEND_URL = env_url("FRONTEND_URL", "https://castle-squabble.loki-console.com")
CONTROL_URL = env_url("CONTROL_URL", "http://castle-squabble-backend.castle-squabble:8030/internal")
