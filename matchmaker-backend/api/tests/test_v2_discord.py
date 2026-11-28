"""Discord sign-in ends in the same v2 identity cookie as an alias (spec D6)."""
from types import SimpleNamespace

import pytest

from api import discord_oauth_views as d
from api.models import User


@pytest.mark.django_db
def test_discord_exchange_sets_v2_identity_cookie(api_client, monkeypatch, settings):
    settings.DISCORD_CLIENT_ID = "id"
    settings.DISCORD_CLIENT_SECRET = "secret"
    settings.DISCORD_FRONTEND_REDIRECT = "https://matchmaker.loki-console.com/auth/discord/callback"
    monkeypatch.setattr(d, "_verify_state", lambda s: True)
    monkeypatch.setattr(d.requests, "post", lambda *a, **k: SimpleNamespace(status_code=200,
                                                                           json=lambda: {"access_token": "t"}))
    monkeypatch.setattr(d.requests, "get", lambda *a, **k: SimpleNamespace(
        status_code=200, json=lambda: {"id": "42", "username": "brian", "global_name": "Brian"}))
    r = api_client.post("/api/v1/auth/discord/exchange/", {"code": "c", "state": "s"}, format="json")
    assert r.status_code == 200
    user = User.objects.get(discord_id="42")
    me = api_client.get("/api/v2/identity/me").json()
    assert me == {"identity_id": str(user.user_id), "name": "Brian", "kind": "discord"}
