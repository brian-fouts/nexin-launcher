from django.urls import include, path

from tower.views import control_sessions

urlpatterns = [
    path("api/", include("tower.urls")),
    # Internal control API, called by the matchmaker in-cluster. The public Ingress routes only /api and /ws here.
    path("internal/sessions", control_sessions),
]
