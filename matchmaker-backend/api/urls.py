from django.urls import include, path
from rest_framework_simplejwt.views import TokenRefreshView

from . import app_auth_views, auth_views, discord_oauth_views, views

urlpatterns = [
    path("discord/", include("api.discord.urls")),
    path("health/", views.health),
    path("auth/me/", auth_views.me),
    path("auth/discord/authorize/", discord_oauth_views.discord_authorize),
    path("auth/discord/exchange/", discord_oauth_views.discord_exchange),
    path("auth/discord/link/authorize/", discord_oauth_views.discord_link_authorize),
    path("auth/discord/link/exchange/", discord_oauth_views.discord_link_exchange),
    path("auth/token/refresh/", TokenRefreshView.as_view()),
    path("auth/app-token/", app_auth_views.app_token),
]
