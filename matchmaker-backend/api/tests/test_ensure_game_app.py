import io
import uuid

import pytest
from django.core.management import CommandError, call_command
from rest_framework.test import APIClient

from api.models import App


def run(monkeypatch, payload):
    monkeypatch.setattr("sys.stdin", io.StringIO(payload))
    out = io.StringIO()
    call_command("ensure_game_app", stdout=out)
    return out.getvalue()


@pytest.mark.django_db
def test_creates_then_updates_and_credentials_work(monkeypatch):
    app_id = str(uuid.uuid4())
    assert "created" in run(monkeypatch, f'{{"app_id": "{app_id}", "secret": "{"s" * 40}", "name": "Tower Defense"}}')
    assert "updated" in run(monkeypatch, f'{{"app_id": "{app_id}", "secret": "{"t" * 40}", "name": "TD"}}')
    assert App.objects.get(app_id=app_id).name == "TD"
    c = APIClient()
    assert c.post("/api/v2/auth/app-token/", {"app_id": app_id, "app_secret": "t" * 40}, format="json").status_code == 200
    assert c.post("/api/v2/auth/app-token/", {"app_id": app_id, "app_secret": "s" * 40}, format="json").status_code == 401


@pytest.mark.django_db
@pytest.mark.parametrize("payload", ["nope", '{"app_id": "x", "secret": "' + "s" * 40 + '", "name": "a"}',
                                     '{"app_id": "' + str(uuid.uuid4()) + '", "secret": "short", "name": "a"}'])
def test_rejects_bad_input(monkeypatch, payload):
    with pytest.raises(CommandError):
        run(monkeypatch, payload)


@pytest.mark.django_db
def test_moves_an_existing_app_to_the_system_user(monkeypatch):
    from api.models import User
    person = User.objects.create_user(email="p@example.com", username="person", password="x")
    app = App.objects.create(name="Checkers", description="", created_by=person, app_secret="x")
    run(monkeypatch, f'{{"app_id": "{app.app_id}", "secret": "{"s" * 40}", "name": "Checkers"}}')
    app.refresh_from_db()
    assert app.created_by.username == "nexin-games"

