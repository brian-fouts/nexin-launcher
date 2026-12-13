"""Spec §13 step 8: creatable game servers must register a launcher `lobby`, without cutting off an old pre-lobby
release that is still draining (docs/tech/launcher-lobby.md D3)."""
import pytest

from api.tests.test_v2 import app_client, beat, browser, make_app, register, snap
from api.tests.test_v2_lobby import CHECKERS, ORIGIN  # noqa: F401
from api.v2.registry import REGISTRY


@pytest.fixture(autouse=True)
def require_lobby(settings):
    settings.NEXIN_REQUIRE_LOBBY = True  # the production default
    REGISTRY.__init__()


@pytest.fixture
def app(db):
    return make_app()


def test_creatable_server_without_lobby_is_refused_with_a_plain_message(app):
    r = register(app_client(app))
    assert r.status_code == 400
    assert "lobby is required" in r.json()["detail"]
    assert REGISTRY.servers == {}


def test_server_with_a_lobby_is_accepted(app):
    assert register(app_client(app), lobby=CHECKERS).status_code == 201


def test_layout_by_setting_alone_is_a_lobby(app):
    schema = [{"key": "mode", "type": "choice", "choices": ["a", "b"], "default": "a"}]
    layout = {"teams": ["Players"], "seats": 2, "bots": "none"}
    r = register(app_client(app), settings_schema=schema,
                 layout_by_setting={"key": "mode", "layouts": {"a": layout, "b": layout}})
    assert r.status_code == 201, r.content


def test_singleton_needs_no_lobby(app):
    assert register(app_client(app), mode="singleton").status_code == 201


def test_draining_old_release_still_registers_and_keeps_its_sessions(app):
    """A matchmaker restart while an old SDK release drains: it re-registers (draining) and its snapshot restores its
    running match; it never takes a new session, even if a later heartbeat says it stopped draining."""
    c = app_client(app)
    new = register(c, lobby=CHECKERS, release="bbbbbbbbbbbb").json()["server_id"]
    r = register(c, release="aaaaaaaaaaaa", draining=True)
    assert r.status_code == 201
    old = r.json()["server_id"]
    assert beat(c, old, snap("s0", roster=["x"], connected=["x"], state="in_progress")).status_code == 200
    assert "s0" in REGISTRY.sessions
    c.post("/api/v2/server/heartbeat", {"server_id": old, "sessions": [], "draining": False}, format="json")
    assert REGISTRY.servers[old].draining is True
    assert REGISTRY.servers[new].draining is False


def test_drained_pre_lobby_server_is_never_the_fallback(app, monkeypatch):
    """All-draining falls back to the newest server, but never to a pre-lobby one let in only to drain."""
    from api.v2 import views
    monkeypatch.setattr(views, "_now", lambda: 1_000_000.0)
    c = app_client(app)
    register(c, release="aaaaaaaaaaaa", draining=True)
    assert REGISTRY.serving_servers(str(app.app_id), 1_000_000.0) == []
    r = browser("A").post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json", HTTP_ORIGIN=ORIGIN)
    assert r.status_code in (404, 503)


def test_kill_switch_accepts_pre_lobby_servers_again(app, settings):
    settings.NEXIN_REQUIRE_LOBBY = False
    r = register(app_client(app))
    assert r.status_code == 201
    assert REGISTRY.servers[r.json()["server_id"]].draining is False
