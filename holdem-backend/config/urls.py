from django.urls import path

from holdem.views_http import control_sessions, health, load

urlpatterns = [
    path("api/health/", health),
    # Internal control API, called by the matchmaker in-cluster. The public Ingress routes only /api and /ws here.
    path("internal/sessions", control_sessions),
    path("internal/load", load),
]
