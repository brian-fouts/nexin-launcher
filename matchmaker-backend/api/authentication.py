"""
DRF authentication: support both user JWTs (simplejwt) and app JWTs.
When Bearer token is an app JWT, request.app is set and request.user is AnonymousUser.
"""
import threading
import time

import jwt
from django.conf import settings
from django.contrib.auth.models import AnonymousUser
from django.core.exceptions import ValidationError
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver
from rest_framework import authentication
from .models import App

APP_JWT_ALGORITHM = "HS256"
APP_JWT_TOKEN_TYPE = "app"

# Every game server heartbeats every 5 s with an app JWT: looking the App up each time was most of the matchmaker's
# and the database's CPU (docs/tech/rejoin.md P1). Cached in-process 60 s by app_id; dropped when the App is saved
# (secret regenerated, renamed) or deleted. Single replica, so per-process memory is the whole cache.
APP_CACHE_SECONDS = 60
_app_cache: dict[str, tuple[App, float]] = {}
_app_cache_lock = threading.Lock()


def _cached_app(app_id: str) -> App | None:
    now = time.monotonic()
    with _app_cache_lock:
        hit = _app_cache.get(app_id)
        if hit and hit[1] > now:
            return hit[0]
    try:
        app = App.objects.get(app_id=app_id)
    except (App.DoesNotExist, ValidationError, ValueError):  # unknown or malformed app_id
        return None
    with _app_cache_lock:
        _app_cache[app_id] = (app, now + APP_CACHE_SECONDS)
    return app


@receiver(post_save, sender=App)
@receiver(post_delete, sender=App)
def _forget_app(sender, instance, **kwargs):
    with _app_cache_lock:
        _app_cache.pop(str(instance.app_id), None)


def clear_app_cache() -> None:
    with _app_cache_lock:
        _app_cache.clear()


class AppJWTAuthentication(authentication.BaseAuthentication):
    """
    Authenticate requests that present an app JWT (token_type "app", app_id in payload).
    Sets request.app and returns (AnonymousUser(), token) so that views can check request.app.
    Returns None if the token is not an app token, so JWTAuthentication can run next.
    """

    keyword = "Bearer"
    model = None

    def authenticate(self, request):
        auth_header = authentication.get_authorization_header(request)
        if not auth_header:
            return None

        parts = auth_header.decode("utf-8").split()
        if parts[0] != self.keyword or len(parts) != 2:
            return None

        token_str = parts[1]
        try:
            payload = jwt.decode(
                token_str,
                settings.SECRET_KEY,
                algorithms=[APP_JWT_ALGORITHM],
            )
        except jwt.PyJWTError:
            return None

        if payload.get("token_type") != APP_JWT_TOKEN_TYPE:
            return None

        app_id = payload.get("app_id")
        if not app_id:
            return None

        app = _cached_app(str(app_id))
        if app is None:
            return None

        # Attach app to request so views can use request.app
        request.app = app
        return (AnonymousUser(), token_str)
