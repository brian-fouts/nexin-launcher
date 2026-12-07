"""Django settings every gamekit backend shares. A backend's config/settings.py star-imports this, then sets
GAME_SPEC, FRONTEND_URL and CONTROL_URL for its own game. Game state lives in memory; no database."""
import os


def env_url(key: str, default: str) -> str:
    return os.environ.get(key, default).rstrip("/")


SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "gamekit-dev-secret")
DEBUG = os.environ.get("DEBUG", "true").lower() in ("1", "true", "yes")
ALLOWED_HOSTS = os.environ.get("ALLOWED_HOSTS", "*").split(",")

INSTALLED_APPS = ["daphne", "django.contrib.contenttypes", "gamekit"]
MIDDLEWARE = ["django.middleware.security.SecurityMiddleware", "django.middleware.common.CommonMiddleware"]
ROOT_URLCONF = "gamekit.urls"
TEMPLATES = []
ASGI_APPLICATION = "config.asgi.application"
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
USE_TZ = True

# Matchmaker (docs/matchmaker-spec.md). Credentials: MATCHMAKING_APP_ID / MATCHMAKING_SECRET (gamekit/nexin.py).
BACKEND_URL = env_url("BACKEND_URL", "http://matchmaker-backend:8000")

LOGGING = {"version": 1, "disable_existing_loggers": False,
           "handlers": {"console": {"class": "logging.StreamHandler"}},
           "root": {"handlers": ["console"], "level": "INFO"}}
