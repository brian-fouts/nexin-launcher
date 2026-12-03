"""Arcade backend: one process hosts every arcade game (arcade/catalog.py). Game state lives in memory; no database."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "arcade-dev-secret")
DEBUG = os.environ.get("DEBUG", "true").lower() in ("1", "true", "yes")
ALLOWED_HOSTS = os.environ.get("ALLOWED_HOSTS", "*").split(",")

INSTALLED_APPS = ["daphne", "django.contrib.contenttypes", "arcade"]
MIDDLEWARE = ["django.middleware.security.SecurityMiddleware", "django.middleware.common.CommonMiddleware"]
ROOT_URLCONF = "config.urls"
TEMPLATES = []
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
USE_TZ = True

# Matchmaker (docs/matchmaker-spec.md). Each game has its own app credentials: <SLUG>_APP_ID / <SLUG>_SECRET
# (slug upper-cased, dashes -> underscores), e.g. BOUNTY_HUNTERS_APP_ID.
BACKEND_URL = os.environ.get("BACKEND_URL", "http://matchmaker-backend:8000").rstrip("/")
ARCADE_FRONTEND_URL = os.environ.get("ARCADE_FRONTEND_URL", "https://arcade.loki-console.com").rstrip("/")
CONTROL_URL = os.environ.get("CONTROL_URL", "http://arcade-backend.arcade:8030/internal/").rstrip("/")

LOGGING = {"version": 1, "disable_existing_loggers": False,
           "handlers": {"console": {"class": "logging.StreamHandler"}},
           "root": {"handlers": ["console"], "level": "INFO"}}
