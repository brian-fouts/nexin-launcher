from django.urls import include, path

from games import views

urlpatterns = [
    path("api/v1/", include("games.urls")),
    # Internal control API, called by the matchmaker in-cluster. The public Ingress routes only /api and /ws here.
    path("internal/sessions", views.control_sessions),
    path("internal/load", views.load),
]
