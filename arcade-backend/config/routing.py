from django.urls import re_path

from arcade.consumers import ArcadeConsumer

# /ws/arcade/<slug>/ reaches the newest release (the shared Service); /r/<release>/ws/arcade/<slug>/ reaches one
# release's own pod (release-based deploys, feedback 2026-12-08 step 16): a draining release keeps serving its matches.
websocket_urlpatterns = [
    re_path(r"^(?:r/[0-9a-f]{7,40}/)?ws/arcade/(?P<slug>[-a-zA-Z0-9_]+)/$", ArcadeConsumer.as_asgi()),
]
