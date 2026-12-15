"""End to end, in-process: the game-server SDK (sdk/python) against the real v2 matchmaker (build step 3)."""
import json
from urllib.parse import parse_qs, urlparse

import pytest
from rest_framework.test import APIClient

from api.models import App, User
from api.v2 import control, tickets
from api.v2.registry import REGISTRY

nexin_game = pytest.importorskip("nexin_game")


def django_transport(method, url, body, headers):
    c = APIClient()
    if headers.get("Authorization"):
        c.credentials(HTTP_AUTHORIZATION=headers["Authorization"])
    r = c.post(urlparse(url).path, body or {}, format="json")
    return r.status_code, (json.loads(r.content) if r.content else {})


@pytest.mark.django_db
def test_sdk_game_hosts_a_session_end_to_end(monkeypatch, settings):
    settings.NEXIN_REQUIRE_LOBBY = False  # the pre-lobby create path (draining releases / kill switch)
    REGISTRY.__init__()
    tickets._used.clear()
    user = User.objects.create_user(email="o@example.com", username="o", password="p")
    app = App.objects.create(name="Checkers", description="", created_by=user, app_secret="x")
    app.set_app_secret("secret")
    gs = nexin_game.GameServer(
        nexin_game.MatchmakerClient("http://matchmaker", str(app.app_id), "secret", transport=django_transport),
        name="Checkers", frontend_url="https://game.loki-console.com",
        control_url="http://game-backend.checkers:8001/internal/", players=(2, 2), watchers_max=10,
        connect_path="/checkers")
    gs.tick()  # register + first heartbeat

    def create_session(server, *, settings, watchers_allowed, creator):  # the matchmaker's call into the game
        status, body = gs.handle_control({"Authorization": f"Bearer {server.control_token}"},
                                         {"settings": settings, "watchers_allowed": watchers_allowed,
                                          "creator": creator})
        assert status == 201
        return body
    monkeypatch.setattr(control, "create_session", create_session)

    def browser(name=None):
        c = APIClient()
        if name:
            c.post("/api/v2/identity/alias", {"name": name}, format="json")
        return c

    def ticket(url):
        return parse_qs(urlparse(url).query)["ticket"][0]

    a, b, w = browser("A"), browser("B"), browser()
    created = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()
    sid = created["session_id"]
    assert gs.join(ticket(created["url"])).name == "A"
    b_url = b.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json").json()["url"]
    assert gs.join(ticket(b_url)).name == "B"
    w_url = w.post(f"/api/v2/sessions/{sid}/tickets", {"role": "watcher"}, format="json").json()["url"]
    assert gs.join(ticket(w_url)).role == "watcher"
    gs.lock_roster(sid)
    gs.mark_started(sid)
    gs.tick()

    detail = browser("C").get(f"/api/v2/games/{app.app_id}").json()
    assert detail["active_users"] == 2
    s = detail["sessions"][0]
    assert s["state"] == "in_progress" and s["players"]["count"] == 2 and s["watchers"]["count"] == 1
    assert s["actions"] == {"rejoin": False, "resume": False, "join": False, "watch": True, "full": True}

    gs.complete(sid, "A won")
    assert browser().get(f"/api/v2/games/{app.app_id}").json()["sessions"] == []

    # matchmaker restart: the SDK re-registers and its snapshot restores live sessions
    sid2 = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]
    REGISTRY.__init__()
    gs.tick()
    assert [x["session_id"] for x in browser().get(f"/api/v2/games/{app.app_id}").json()["sessions"]] == [sid2]
