"""Build step 7: v1 is gone. No passwords, no app-secret UI, no server list with internal addresses."""
import pytest
from rest_framework_simplejwt.tokens import RefreshToken

from api.models import User


@pytest.mark.django_db
@pytest.mark.parametrize("path", ["/api/v1/auth/register/", "/api/v1/auth/login/", "/api/v1/apps/",
                                  "/api/v1/app/server/", "/api/v1/app/status/", "/api/v1/one-time-token/validate/"])
def test_v1_endpoints_are_gone(api_client, path):
    assert api_client.post(path, {}, format="json").status_code == 404
    assert api_client.get(path).status_code in (404, 405)


@pytest.mark.django_db
def test_discord_users_still_get_their_profile(api_client):
    user = User.objects.create_user(email="d@example.com", username="d", password=None, discord_id="7")
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(user).access_token}")
    r = api_client.get("/api/v1/auth/me/")
    assert r.status_code == 200 and r.json()["user"]["username"] == "d"


def test_no_websocket_routes_left():
    from config.routing import websocket_urlpatterns
    assert websocket_urlpatterns == []
