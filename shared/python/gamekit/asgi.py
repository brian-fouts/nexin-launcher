"""The ASGI app of a gamekit backend: HTTP (health, control) + the game's WebSocket at /ws/<slug>/.
A backend's config/asgi.py sets DJANGO_SETTINGS_MODULE and re-exports `application`."""
from channels.routing import ProtocolTypeRouter, URLRouter
from django.core.asgi import get_asgi_application

django_asgi_app = get_asgi_application()

from django.urls import path  # noqa: E402

from .consumer import GameConsumer  # noqa: E402
from .nexin import spec  # noqa: E402

websocket_urlpatterns = [path(f"ws/{spec().slug}/", GameConsumer.as_asgi())]

application = ProtocolTypeRouter({"http": django_asgi_app, "websocket": URLRouter(websocket_urlpatterns)})
