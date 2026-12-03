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
