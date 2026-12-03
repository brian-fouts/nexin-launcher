from django.urls import path

from arcade.views_http import control_sessions, health

urlpatterns = [
    path("api/health/", health),
    # Internal control API, called by the matchmaker in-cluster. The public Ingress routes only /api and /ws here.
    path("internal/<slug:slug>/sessions", control_sessions),
]
