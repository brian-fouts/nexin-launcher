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
        # the create form is a table of short names; explanations are tooltips (feedback d22db96f)
        assert f["label"] and len(f["label"]) <= 20 and not set("():;") & set(f["label"]), f["label"]
        assert not set("()") & set(f.get("help", "")), f["help"]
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


# ------------------------------------------------------------- launcher lobby (docs/matchmaker-spec.md §13 step 4)
class _Client:
    def __init__(self):
        self.posts = []

    def post(self, path, body):
        self.posts.append((path, body))
        return {"server_id": "srv-1", "heartbeat_seconds": 5}


# owner: Ice Shenanigans, Polar Pickup, Shroom World, Bounty Hunters and Nexin Nebula are non-roster-locked; every other game waits
# for its full roster in the launcher lobby
NON_ROSTER_LOCKED = {"bounty-hunters", "ice-shenanigans", "polar-pickup", "sugar-rush", "nexin-nebula", "nexin-tanks", "nexin-siege"}


@pytest.mark.parametrize("slug", sorted(catalog.GAMES))
def test_registration_declares_the_lobby_layout_and_roster_flag(slug):
    spec = catalog.GAMES[slug]
    client = _Client()
    nexin.build(spec, client).register()
    (path, body), = client.posts
    assert path == "server/register"
    assert body["roster_locked"] is (slug not in NON_ROSTER_LOCKED)
    assert body["lobby"] == spec.lobby and body["lobby"]["teams"]
    assert body.get("layout_by_setting") == spec.layout_by_setting
    # Nebula tech doc J1: only Nexin Nebula, Nexin Tanks and Nexin Siege free a leaver's seat during a match
    assert body["roster"] == ("unlocked" if slug in ("nexin-nebula", "nexin-tanks", "nexin-siege") else "locked")


def _matchmaker_layouts():
    """The matchmaker's own validator (api/v2/layouts.py, pure Python) when the repo is checked out next to us."""
    import importlib.util
    import pathlib
    path = pathlib.Path(__file__).resolve().parents[3] / "matchmaker-backend" / "api" / "v2" / "layouts.py"
    if not path.exists():
        pytest.skip("matchmaker-backend not in this checkout (container run)")
    spec = importlib.util.spec_from_file_location("mm_layouts", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.mark.parametrize("slug", sorted(catalog.GAMES))
def test_the_matchmaker_accepts_every_layout(slug):
    """A refused registration (400) would keep the game off the launcher: validate with the matchmaker's own rules."""
    mm = _matchmaker_layouts()
    spec = catalog.GAMES[slug]
    mm.validate_layout(spec.lobby, schema=spec.schema, players_max=spec.players[1])
    mm.validate_by_setting(spec.layout_by_setting, schema=spec.schema, players_max=spec.players[1])


@pytest.mark.parametrize("slug,settings,per_team,bots", [
    ("chonk-sticks", {}, [5, 5], "seat"),
    ("capture-the-flag", {}, [6, 6], "seat"),
    ("skimmer-skirmish", {"mode": "capture the flag"}, [6, 6], "seat"),
    ("skimmer-skirmish", {"mode": "deathmatch"}, [12], "count"),
    # open work 2026-12-14 step 9: the Teams setting under the mode (3 x 8, 4 x 6, Deathmatch 24; Switches stays 2)
    ("skimmer-skirmish", {"mode": "capture the flag", "teams": "3"}, [8, 8, 8], "seat"),
    ("skimmer-skirmish", {"mode": "capture the flag", "teams": "4"}, [6, 6, 6, 6], "seat"),
    ("skimmer-skirmish", {"mode": "capture the flag", "teams": "2"}, [6, 6], "seat"),
    ("skimmer-skirmish", {"mode": "deathmatch", "teams": "4"}, [24], "count"),
    ("skimmer-skirmish", {"mode": "switches", "teams": "4"}, [6, 6], "seat"),
    ("castle-squabble", {}, [5, 5], "seat"),  # feedback 2026-12-19 step 3: the seat grid
    ("castle-squabble", {"seats": 4}, [5, 5], "seat"),  # an older room's `seats` changes nothing
    ("bling-my-grunt", {}, [8], "count"),
])
def test_layouts_resolve_per_settings(slug, settings, per_team, bots):
    srv = nexin.build(catalog.GAMES[slug], _Client())
    lay = srv.layout_for(settings)
    assert lay["per_team"] == per_team and lay["bots"] == bots


def test_bounty_create_form_bots_is_the_lobby_default():
    """Feedback 2026-12-17 step 3: Bounty opens the lobby now, so its form's Bots is the lobby's starting count."""
    bots = next(f for f in catalog.GAMES["bounty-hunters"].schema if f["key"] == "bots")
    assert "lobby" in bots["help"].lower() and bots["default"] == 3 and bots["max"] == 7
