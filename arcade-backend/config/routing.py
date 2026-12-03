from django.urls import path

from arcade.consumers import ArcadeConsumer

websocket_urlpatterns = [path("ws/arcade/<slug:slug>/", ArcadeConsumer.as_asgi())]
