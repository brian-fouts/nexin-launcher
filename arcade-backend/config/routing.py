from django.urls import re_path

from arcade.consumers import ArcadeConsumer

websocket_urlpatterns = [
    re_path(r"^ws/arcade/(?P<slug>[-a-zA-Z0-9_]+)/$", ArcadeConsumer.as_asgi()),
]
