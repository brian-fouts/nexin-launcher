import os

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

from gamekit.asgi import application  # noqa: E402,F401
