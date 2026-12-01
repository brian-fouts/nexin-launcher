from django.urls import path

from holdem.consumers import HoldemConsumer

websocket_urlpatterns = [
    path("ws/holdem/", HoldemConsumer.as_asgi()),
]
