from django.urls import path

from ..app_auth_views import app_token
from . import approvals, feedback, lobby, views

urlpatterns = [
    # game servers (app-authenticated)
    path("auth/app-token/", app_token),
    path("server/register", views.register),
    path("server/announce", views.announce),
    path("server/heartbeat", views.heartbeat),
    path("server/sessions/<str:session_id>/complete", views.complete),
    path("server/sessions/<str:session_id>/rematch", views.rematch),
    path("server/rematch/<str:offer_id>/accept", views.rematch_accept),
    path("tickets/validate", views.validate_ticket),
    # launcher (identity cookie)
    path("identity/alias", views.identity_alias),
    path("identity/me", views.identity_me),
    path("identity/logout", views.identity_logout),
    path("me/sessions", views.my_sessions),
    path("games", views.games),
    path("games/<str:game>", views.game_detail),  # friendly name (slug); old links: game id
    path("games/<str:game>/sessions", views.create_session),
    path("sessions/open", views.open_sessions),  # before sessions/<id>: "open" is no session id
    path("sessions/<str:session_id>", views.session_info),
    path("sessions/<str:session_id>/tickets", views.session_ticket),
    path("lobbies/<str:lobby_id>", lobby.lobby_detail),
    path("lobbies/<str:lobby_id>/sit", lobby.lobby_sit),
    path("lobbies/<str:lobby_id>/stand", lobby.lobby_stand),
    path("lobbies/<str:lobby_id>/bot", lobby.lobby_bot),
    path("lobbies/<str:lobby_id>/bots", lobby.lobby_bots),
    path("lobbies/<str:lobby_id>/start", lobby.lobby_start),
    path("feedback", feedback.feedback),
    path("feedback/queue", feedback.queue),
    path("updates", feedback.updates),
    path("art/approve", approvals.approve),
]
