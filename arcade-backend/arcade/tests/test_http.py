"""Health, the per-game control endpoint and credentials."""
import json

import pytest
from django.test import Client

from arcade import catalog, nexin


def test_health_lists_games():
    r = Client().get("/api/health/")
    assert r.status_code == 200 and set(r.json()["games"]) == set(catalog.GAMES)


def test_control_unknown_or_unconfigured_game_404():
    assert Client().post("/internal/nope/sessions", "{}", content_type="application/json").status_code == 404
    nexin.set_for_tests("chonk-sticks", None)
    assert Client().post("/internal/chonk-sticks/sessions", "{}",
                         content_type="application/json").status_code == 404


def test_control_creates_session_with_token(monkeypatch):
    monkeypatch.setenv("CHONK_STICKS_APP_ID", "id")
    monkeypatch.setenv("CHONK_STICKS_SECRET", "s" * 40)
    nexin._servers.pop("chonk-sticks", None)
    srv = nexin.server("chonk-sticks")
    assert srv.frontend_url.endswith("/chonk-sticks") and srv.control_url.endswith("/chonk-sticks/")
    c = Client()
    bad = c.post("/internal/chonk-sticks/sessions", "{}", content_type="application/json")
    assert bad.status_code == 401
    ok = c.post("/internal/chonk-sticks/sessions", json.dumps({"settings": {"bots": 2}, "creator": {"identity_id": "x"}}),
                content_type="application/json", HTTP_AUTHORIZATION=f"Bearer {srv.control_token}")
    assert ok.status_code == 201 and ok.json()["session_id"]
    nexin.set_for_tests("chonk-sticks", None)


@pytest.mark.parametrize("slug", sorted(catalog.GAMES))
def test_schema_defaults_valid(slug):
    spec = catalog.GAMES[slug]
    for f in spec.schema:
        assert "default" in f and f["key"]
    assert spec.env_prefix.replace("_", "").isalnum()


# ------------------------------------------------------------- release-based deploys (feedback 2026-12-08 step 16)
def test_ws_routes_plain_and_per_release():
    from config.routing import websocket_urlpatterns
    pat = websocket_urlpatterns[0].pattern
    assert pat.match("ws/arcade/chonk-sticks/")[2]["slug"] == "chonk-sticks"
    assert pat.match("r/0123456789ab/ws/arcade/castle-squabble/")[2]["slug"] == "castle-squabble"
    assert pat.match("r/../ws/arcade/x/") is None and pat.match("r/XYZ/ws/arcade/x/") is None
    assert pat.match("internal/x/sessions") is None


def test_release_env_reaches_the_game_server(monkeypatch, tmp_path):
    current = tmp_path / "current"
    current.write_text("0123456789ab")
    monkeypatch.setenv("NEXIN_RELEASE", "0123456789ab")
    monkeypatch.setenv("NEXIN_RELEASE_FILE", str(current))
    monkeypatch.setenv("CHONK_STICKS_APP_ID", "id")
    monkeypatch.setenv("CHONK_STICKS_SECRET", "s" * 40)
    nexin._servers.pop("chonk-sticks", None)
    try:
        srv = nexin.server("chonk-sticks")
        st, body = srv.handle_control({"Authorization": f"Bearer {srv.control_token}"}, {"creator": {"identity_id": "x"}})
        assert st == 201 and body["connect"]["params"] == {"r": "0123456789ab"}
        assert srv.is_draining() is False
        current.write_text("ba9876543210")
        assert srv.is_draining() is True
        out = tmp_path / "status.json"
        nexin.write_status_once(str(out))
        data = json.loads(out.read_text())
        assert data["release"] == "0123456789ab" and data["draining"] is True
        assert [s["session_id"] for s in data["sessions"] if s["game"] == "Chonk Sticks"] == [body["session_id"]]
    finally:
        nexin.set_for_tests("chonk-sticks", None)
