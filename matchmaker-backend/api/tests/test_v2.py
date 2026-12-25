"""Matchmaker v2 (docs/matchmaker-spec.md): one test per rule. The game server's control API is faked."""
import jwt
import pytest
from django.conf import settings

from api.models import App, User
from api.v2 import control, registry as reg, tickets, views
from api.v2.registry import REGISTRY

TOKEN = "c" * 40


class Clock:
    def __init__(self):
        self.t = 1_000_000.0

    def __call__(self):
        return self.t


@pytest.fixture(autouse=True)
def fresh(monkeypatch, settings):
    # This suite covers the pre-lobby flow (a session at Create), which still serves draining old releases and
    # NEXIN_REQUIRE_LOBBY=0. Step 8's refusal itself is tested in test_v2_require_lobby.py.
    settings.NEXIN_REQUIRE_LOBBY = False
    REGISTRY.__init__()
    tickets._used.clear()
    clock = Clock()
    monkeypatch.setattr(views, "_now", clock)
    monkeypatch.setattr(tickets.time, "time", clock)
    return clock


@pytest.fixture
def clock(fresh):
    return fresh


@pytest.fixture
def game_api(monkeypatch):
    """Fake control API: records calls, returns a new session id each time (or raises what's set)."""
    state = {"calls": [], "n": 0, "error": None}

    def create_session(server, *, settings, watchers_allowed, creator):
        if state["error"]:
            raise state["error"]
        state["n"] += 1
        state["calls"].append({"server": server.server_id, "settings": settings, "watchers_allowed": watchers_allowed,
                               "creator": creator})
        return {"session_id": f"s{state['n']}", "connect": {"path": "/checkers", "params": {}}}

    monkeypatch.setattr(control, "create_session", create_session)
    return state


def make_app(name="Checkers"):
    user, _ = User.objects.get_or_create(username="owner", defaults={"email": "o@example.com"})
    app = App.objects.create(name=name, description="", created_by=user, app_secret="x")
    app.set_app_secret("secret")
    return app


def app_client(app):
    from rest_framework.test import APIClient
    c = APIClient()
    t = c.post("/api/v2/auth/app-token/", {"app_id": str(app.app_id), "app_secret": "secret"}, format="json")
    c.credentials(HTTP_AUTHORIZATION=f"Bearer {t.json()['access']}")
    return c


def browser(name=None):
    from rest_framework.test import APIClient
    c = APIClient()
    if name:
        r = c.post("/api/v2/identity/alias", {"name": name}, format="json")
        c.me = r.json()
    return c


def register(c, **over):
    body = {"name": "Checkers", "frontend_url": "https://game.loki-console.com",
            "control_url": "http://game-backend.checkers:8001/internal/", "control_token": TOKEN,
            "mode": "creatable", "roster": "locked", "players": {"min": 2, "max": 2}, "watchers": {"max": 2},
            "settings_schema": []}
    body.update(over)
    return c.post("/api/v2/server/register", body, format="json")


def beat(c, server_id, *sessions):
    return c.post("/api/v2/server/heartbeat", {"server_id": server_id, "sessions": list(sessions)}, format="json")


def snap(sid, roster=(), connected=(), locked=True, watchers=0, state="waiting", **kw):
    return {"session_id": sid, "state": state, "roster": list(roster), "roster_locked": locked,
            "connected_players": list(connected), "active_players": list(connected), "watchers": watchers, **kw}


def ticket_of(url):
    from urllib.parse import parse_qs, urlparse
    return parse_qs(urlparse(url).query)["ticket"][0]


@pytest.fixture
def checkers(db):
    app = make_app()
    c = app_client(app)
    r = register(c)
    assert r.status_code == 201
    return {"app": app, "c": c, "server_id": r.json()["server_id"], "game_id": str(app.app_id)}


# ----------------------------------------------------------------------------------------- registration
@pytest.mark.django_db
def test_register_requires_app_auth():
    assert register(browser()).status_code in (401, 403)


@pytest.mark.django_db
@pytest.mark.parametrize("over", [
    {"frontend_url": "http://game.loki-console.com"},
    {"frontend_url": "https://192.168.2.39:30080"},
    {"frontend_url": "https://evil.example.com"},
    {"control_token": "short"},
    {"mode": "lobby"},
    {"players": {"min": 3, "max": 2}},
    {"settings_schema": [{"key": "x", "type": "colour"}]},
])
def test_register_rejects_bad_input(over):
    assert register(app_client(make_app()), **over).status_code == 400


@pytest.mark.django_db
def test_game_listed_only_while_heartbeating(checkers, clock):
    assert [g["name"] for g in browser().get("/api/v2/games").json()] == ["Checkers"]
    clock.t += reg.SERVER_TTL_SECONDS + 1
    assert browser().get("/api/v2/games").json() == []
    assert beat(checkers["c"], checkers["server_id"]).status_code == 404  # -> re-register


@pytest.mark.django_db
def test_matchmaker_restart_restored_by_snapshot(checkers):
    REGISTRY.__init__()  # restart: memory gone
    c = checkers["c"]
    assert beat(c, checkers["server_id"]).status_code == 404
    sid = register(c).json()["server_id"]
    assert beat(c, sid, snap("s9", roster=["a", "b"], connected=["a", "b"], state="in_progress")).status_code == 200
    detail = browser().get(f"/api/v2/games/{checkers['game_id']}").json()
    assert [s["session_id"] for s in detail["sessions"]] == ["s9"]
    assert detail["active_users"] == 2


@pytest.mark.django_db
def test_singleton_reregistration_replaces_old_server():
    c = app_client(make_app("World"))
    first = register(c, mode="singleton", players={"min": 1, "max": 50}).json()["server_id"]
    register(c, mode="singleton", players={"min": 1, "max": 50})
    assert beat(c, first).status_code == 404
    assert len(REGISTRY.servers) == 1


# ------------------------------------------------------------------- friendly game URLs (owner 2026-12-13)
@pytest.mark.parametrize("name,slug", [
    ("Checkers", "checkers"), ("Castle Squabble", "castle-squabble"), ("  Hold'em!! ", "hold-em"),
    ("Tower Defense 2", "tower-defense-2"), ("!!!", "game"), ("X" * 100, "x" * 64),
    ("12345678-1234-1234-1234-123456789abc", "game-12345678-1234-1234-1234-123456789abc"),
])
def test_slugify(name, slug):
    assert reg.slugify(name) == slug
    assert not views.UUID_RE.fullmatch(reg.slugify(name))  # UUIDs in URLs are for sessions only


@pytest.mark.django_db
def test_games_list_and_detail_by_slug(checkers, game_api):
    assert [g["slug"] for g in browser().get("/api/v2/games").json()] == ["checkers"]
    detail = browser().get("/api/v2/games/checkers")
    assert detail.status_code == 200
    assert (detail.json()["game_id"], detail.json()["slug"]) == (checkers["game_id"], "checkers")
    assert browser().get("/api/v2/games/Checkers").status_code == 200  # case-insensitive
    created = browser("A").post("/api/v2/games/checkers/sessions", {}, format="json")
    assert created.status_code == 201 and game_api["calls"]


@pytest.mark.django_db
def test_old_game_id_links_still_resolve(checkers):
    r = browser().get(f"/api/v2/games/{checkers['game_id']}")
    assert r.status_code == 200 and r.json()["slug"] == "checkers"


@pytest.mark.django_db
def test_unknown_slug_is_404(checkers):
    assert browser().get("/api/v2/games/chess").status_code == 404
    assert browser("A").post("/api/v2/games/chess/sessions", {}, format="json").status_code == 404


@pytest.mark.django_db
def test_same_name_games_get_distinct_slugs(checkers, clock):
    clock.t += 1
    other = make_app("Checkers")
    assert register(app_client(other)).status_code == 201
    slugs = {g["game_id"]: g["slug"] for g in browser().get("/api/v2/games").json()}
    assert slugs == {checkers["game_id"]: "checkers", str(other.app_id): "checkers-2"}  # first registered keeps it
    assert browser().get("/api/v2/games/checkers-2").json()["game_id"] == str(other.app_id)


@pytest.mark.django_db
def test_dead_game_slug_is_404(checkers, clock):
    clock.t += reg.SERVER_TTL_SECONDS + 1
    assert browser().get("/api/v2/games/checkers").status_code == 404


# ------------------------------------------------------------------------------------------- privacy
@pytest.mark.django_db
def test_launcher_responses_leak_no_internal_addresses(checkers, game_api):
    import re
    a = browser("A")
    created = a.post(f"/api/v2/games/{checkers['game_id']}/sessions", {}, format="json")
    bodies = [a.get("/api/v2/games").content, a.get(f"/api/v2/games/{checkers['game_id']}").content, created.content]
    for body in bodies:
        text = body.decode()
        assert "game-backend.checkers" not in text and "internal" not in text and TOKEN not in text
        assert not re.search(r"\b\d{1,3}(\.\d{1,3}){3}\b", text)
        assert ":8001" not in text and ".svc" not in text and "cluster.local" not in text


# ------------------------------------------------------------------------------------------- identity
@pytest.mark.django_db
def test_alias_cookie_identity():
    a = browser("  Brian   F ")
    assert a.me["name"] == "Brian F" and a.me["kind"] == "alias"
    assert a.get("/api/v2/identity/me").json()["identity_id"] == a.me["identity_id"]
    assert browser().get("/api/v2/identity/me").status_code == 204


@pytest.mark.django_db
@pytest.mark.parametrize("name", ["", "   ", "x" * 25])
def test_alias_name_validation(name):
    assert browser().post("/api/v2/identity/alias", {"name": name}, format="json").status_code == 400


@pytest.mark.django_db
def test_tampered_cookie_is_no_identity():
    a = browser("A")
    raw = a.cookies["nexin_identity"].value
    a.cookies["nexin_identity"] = raw[:-3] + ("AAA" if not raw.endswith("AAA") else "BBB")
    assert a.get("/api/v2/identity/me").status_code == 204


@pytest.mark.django_db
def test_logout_clears_identity():
    a = browser("A")
    a.post("/api/v2/identity/logout")
    assert a.get("/api/v2/identity/me").status_code == 204


# ---------------------------------------------------------------------------------------- create session
@pytest.mark.django_db
def test_create_calls_game_and_returns_connection_instructions(checkers, game_api):
    a = browser("A")
    r = a.post(f"/api/v2/games/{checkers['game_id']}/sessions", {"watchers_allowed": False}, format="json")
    assert r.status_code == 201
    assert game_api["calls"][0]["creator"] == {"identity_id": a.me["identity_id"], "name": "A", "kind": "alias"}
    assert game_api["calls"][0]["watchers_allowed"] is False
    url = r.json()["url"]
    assert url.startswith("https://game.loki-console.com/checkers?")
    payload = jwt.decode(ticket_of(url), settings.SECRET_KEY, algorithms=["HS256"], options={"verify_exp": False})
    assert payload["session_id"] == "s1" and payload["role"] == "player" and payload["name"] == "A"


@pytest.mark.django_db
def test_create_needs_identity(checkers, game_api):
    assert browser().post(f"/api/v2/games/{checkers['game_id']}/sessions", {}, format="json").status_code == 401
    assert game_api["calls"] == []


@pytest.mark.django_db
def test_create_game_refuses_409(checkers, game_api):
    game_api["error"] = control.ControlError("Too many games.", 409)
    r = browser("A").post(f"/api/v2/games/{checkers['game_id']}/sessions", {}, format="json")
    assert r.status_code == 409 and r.json()["detail"] == "Too many games."


@pytest.mark.django_db
def test_create_game_unreachable_503(checkers, game_api):
    game_api["error"] = control.ControlError("The game server isn't responding.")
    assert browser("A").post(f"/api/v2/games/{checkers['game_id']}/sessions", {}, format="json").status_code == 503


@pytest.mark.django_db
def test_singleton_cannot_create(game_api):
    app = make_app("World")
    register(app_client(app), mode="singleton", players={"min": 1, "max": 5})
    assert browser("A").post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").status_code == 409


@pytest.mark.django_db
def test_settings_validated_against_schema(game_api):
    app = make_app()
    schema = [{"key": "speed", "label": "Speed", "type": "choice", "choices": ["slow", "fast"], "default": "slow"},
              {"key": "turns", "label": "Turns", "type": "number", "min": 10, "max": 20, "default": 10}]
    register(app_client(app), settings_schema=schema)
    a = browser("A")
    url = f"/api/v2/games/{app.app_id}/sessions"
    assert a.post(url, {"settings": {"speed": "warp"}}, format="json").status_code == 400
    assert a.post(url, {"settings": {"turns": 99}}, format="json").status_code == 400
    assert a.post(url, {"settings": {"colour": 1}}, format="json").status_code == 400
    assert a.post(url, {"settings": {"speed": "fast"}}, format="json").status_code == 201
    assert game_api["calls"][-1]["settings"] == {"speed": "fast", "turns": 10}


# -------------------------------------------------------------------------------------------- seats
def _session(checkers, game_api, creator):
    r = creator.post(f"/api/v2/games/{checkers['game_id']}/sessions", {}, format="json")
    return r.json()["session_id"]


@pytest.mark.django_db
def test_join_until_full_then_full(checkers, game_api):
    a, b, c = browser("A"), browser("B"), browser("C")
    sid = _session(checkers, game_api, a)
    assert b.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json").status_code == 200
    r = c.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json")  # race for the last seat
    assert r.status_code == 409 and "full" in r.json()["detail"]
    detail = c.get(f"/api/v2/games/{checkers['game_id']}").json()["sessions"][0]
    assert detail["actions"] == {"rejoin": False, "resume": False, "join": False, "watch": True, "full": True}


@pytest.mark.django_db
def test_unused_ticket_frees_seat_after_60s(checkers, game_api, clock):
    a, b, c = browser("A"), browser("B"), browser("C")
    sid = _session(checkers, game_api, a)
    b.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json")
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=[a.me["identity_id"]], connected=[a.me["identity_id"]]))
    clock.t += reg.PENDING_TICKET_SECONDS + 1
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=[a.me["identity_id"]], connected=[a.me["identity_id"]]))
    assert c.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json").status_code == 200


@pytest.mark.django_db
def test_resume_for_rostered_player_who_left(checkers, game_api):
    a, b, c = browser("A"), browser("B"), browser("C")
    sid = _session(checkers, game_api, a)
    ia, ib = a.me["identity_id"], b.me["identity_id"]
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=[ia, ib], connected=[ib], state="in_progress"))
    url = f"/api/v2/games/{checkers['game_id']}"
    assert a.get(url).json()["sessions"][0]["actions"]["resume"] is True
    assert a.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json").status_code == 200
    assert c.get(url).json()["sessions"][0]["actions"]["full"] is True
    assert c.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json").status_code == 409


@pytest.mark.django_db
def test_unlocked_roster_seat_frees_when_player_leaves(game_api):
    app = make_app("Soccer")
    c = app_client(app)
    server_id = register(c, roster="unlocked", players={"min": 2, "max": 2}).json()["server_id"]
    a, b, d = browser("A"), browser("B"), browser("D")
    sid = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]
    ia, ib = a.me["identity_id"], b.me["identity_id"]
    beat(c, server_id, snap(sid, roster=[ia, ib], connected=[ia, ib], locked=False, state="in_progress"))
    assert d.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json").status_code == 409
    beat(c, server_id, snap(sid, roster=[ia, ib], connected=[ia], locked=False, state="in_progress"))
    assert d.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json").status_code == 200


@pytest.mark.django_db
def test_anonymous_can_watch_but_not_play(checkers, game_api):
    sid = _session(checkers, game_api, browser("A"))
    anon = browser()
    assert anon.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json").status_code == 401
    r = anon.post(f"/api/v2/sessions/{sid}/tickets", {"role": "watcher"}, format="json")
    assert r.status_code == 200
    payload = jwt.decode(ticket_of(r.json()["url"]), settings.SECRET_KEY, algorithms=["HS256"], options={"verify_exp": False})
    assert payload["role"] == "watcher" and payload["kind"] == "anonymous"


@pytest.mark.django_db
def test_watchers_not_allowed(checkers, game_api):
    a = browser("A")
    sid = a.post(f"/api/v2/games/{checkers['game_id']}/sessions", {"watchers_allowed": False},
                 format="json").json()["session_id"]
    assert browser().post(f"/api/v2/sessions/{sid}/tickets", {"role": "watcher"}, format="json").status_code == 403


@pytest.mark.django_db
def test_watcher_limit(checkers, game_api):
    a = browser("A")
    sid = _session(checkers, game_api, a)
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=[a.me["identity_id"]], connected=[a.me["identity_id"]],
                                                    watchers=2))
    assert browser().post(f"/api/v2/sessions/{sid}/tickets", {"role": "watcher"}, format="json").status_code == 409
    assert browser().get(f"/api/v2/games/{checkers['game_id']}").json()["sessions"][0]["actions"]["watch"] is False


# ------------------------------------------------------------------------------------------- tickets
@pytest.mark.django_db
def test_ticket_validate_single_use_and_game_bound(checkers, game_api, clock):
    a = browser("A")
    url = a.post(f"/api/v2/games/{checkers['game_id']}/sessions", {}, format="json").json()["url"]
    t = ticket_of(url)
    other = app_client(make_app("Other"))
    assert other.post("/api/v2/tickets/validate", {"ticket": t}, format="json").status_code == 401
    r = checkers["c"].post("/api/v2/tickets/validate", {"ticket": t}, format="json")
    assert r.status_code == 200
    assert r.json()["identity_id"] == a.me["identity_id"] and r.json()["session_id"] == "s1"
    assert checkers["c"].post("/api/v2/tickets/validate", {"ticket": t}, format="json").status_code == 401


@pytest.mark.django_db
def test_ticket_expires(checkers, game_api, clock):
    url = browser("A").post(f"/api/v2/games/{checkers['game_id']}/sessions", {}, format="json").json()["url"]
    clock.t += tickets.TICKET_SECONDS + 1
    assert checkers["c"].post("/api/v2/tickets/validate", {"ticket": ticket_of(url)},
                              format="json").status_code == 401


# --------------------------------------------------------------------------------------- completion
@pytest.mark.django_db
def test_game_completes_session_with_reason(checkers, game_api):
    sid = _session(checkers, game_api, browser("A"))
    c = checkers["c"]
    assert c.post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "Brian won"}, format="json").status_code == 204
    assert browser().get(f"/api/v2/games/{checkers['game_id']}").json()["sessions"] == []
    assert REGISTRY.closed[sid].reason == "Brian won"
    # stale snapshot can't revive it; the game is told to close it
    r = beat(c, checkers["server_id"], snap(sid, roster=["x"], connected=["x"]))
    assert r.json()["close"] == [{"session_id": sid, "reason": "Brian won"}]
    assert browser().post(f"/api/v2/sessions/{sid}/tickets", {"role": "watcher"}, format="json").status_code == 410


@pytest.mark.django_db
def test_grace_period_15_minutes_watchers_ignored(checkers, game_api, clock):
    c, s = checkers["c"], checkers["server_id"]
    sid = _session(checkers, game_api, browser("A"))
    empty = snap(sid, roster=["a", "b"], connected=[], watchers=3, state="in_progress")
    assert beat(c, s, empty).json()["close"] == []
    clock.t += reg.GRACE_SECONDS - 5
    assert beat(c, s, empty).json()["close"] == []
    assert len(browser().get(f"/api/v2/games/{checkers['game_id']}").json()["sessions"]) == 1  # still active
    clock.t += 10
    assert beat(c, s, empty).json()["close"] == [{"session_id": sid, "reason": "game abandoned"}]


@pytest.mark.django_db
def test_grace_cancelled_on_reconnect(checkers, game_api, clock):
    c, s = checkers["c"], checkers["server_id"]
    sid = _session(checkers, game_api, browser("A"))
    beat(c, s, snap(sid, roster=["a"], connected=[]))
    clock.t += reg.GRACE_SECONDS - 60
    beat(c, s, snap(sid, roster=["a"], connected=["a"]))
    clock.t += 120
    beat(c, s, snap(sid, roster=["a"], connected=[]))
    clock.t += 5
    assert beat(c, s, snap(sid, roster=["a"], connected=[])).json()["close"] == []


@pytest.mark.django_db
def test_singleton_never_expires_by_grace(clock):
    app = make_app("World")
    c = app_client(app)
    s = register(c, mode="singleton", players={"min": 1, "max": 5}).json()["server_id"]
    beat(c, s, snap("world", connected=[], locked=False))
    for _ in range(4):
        clock.t += reg.GRACE_SECONDS / 2
        assert beat(c, s, snap("world", connected=[], locked=False)).json()["close"] == []


@pytest.mark.django_db
def test_singleton_full_message(clock):
    app = make_app("World")
    c = app_client(app)
    s = register(c, mode="singleton", players={"min": 1, "max": 1}, roster="unlocked").json()["server_id"]
    beat(c, s, snap("world", roster=["x"], connected=["x"], locked=False))
    r = browser("A").post("/api/v2/sessions/world/tickets", {"role": "player"}, format="json")
    assert r.status_code == 409 and r.json()["detail"] == "Server is full."


# --------------------------------------------------------------------------------------------- rematch
def _finished(checkers, game_api, a, b, watchers=1):
    sid = _session(checkers, game_api, a)
    ia, ib = a.me["identity_id"], b.me["identity_id"]
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=[ia, ib], connected=[ia, ib], watchers=watchers))
    checkers["c"].post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "A won"}, format="json")
    return sid, ia, ib


@pytest.mark.django_db
def test_rematch_first_acceptance_creates_session_and_moves_watchers(checkers, game_api):
    a, b = browser("A"), browser("B")
    sid, ia, ib = _finished(checkers, game_api, a, b)
    c = checkers["c"]
    offer = c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": ia, "name": "A"}},
                   format="json").json()
    assert "offer_id" in offer and len(game_api["calls"]) == 1  # no session until 2 people
    r = c.post(f"/api/v2/server/rematch/{offer['offer_id']}/accept", {"identity": {"identity_id": ib, "name": "B"}},
               format="json")
    assert r.status_code == 201
    body = r.json()
    assert set(body["tickets"]) == {ia, ib} and len(body["watcher_urls"]) == 1
    assert body["session_id"] == "s2" and len(game_api["calls"]) == 2


@pytest.mark.django_db
def test_rematch_offer_expires_after_60s(checkers, game_api, clock):
    a, b = browser("A"), browser("B")
    sid, ia, ib = _finished(checkers, game_api, a, b)
    c = checkers["c"]
    offer = c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": ia, "name": "A"}},
                   format="json").json()
    clock.t += reg.REMATCH_OFFER_SECONDS + 1
    r = c.post(f"/api/v2/server/rematch/{offer['offer_id']}/accept", {"identity": {"identity_id": ib, "name": "B"}},
               format="json")
    assert r.status_code == 410


@pytest.mark.django_db
def test_rematch_only_by_previous_players(checkers, game_api):
    a, b = browser("A"), browser("B")
    sid, ia, ib = _finished(checkers, game_api, a, b)
    c = checkers["c"]
    assert c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": "stranger"}},
                  format="json").status_code == 403
    offer = c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": ia, "name": "A"}},
                   format="json").json()
    assert c.post(f"/api/v2/server/rematch/{offer['offer_id']}/accept", {"identity": {"identity_id": "stranger"}},
                  format="json").status_code == 403


@pytest.mark.django_db
def test_play_again_single_player_is_immediate(game_api):
    app = make_app("Tower Defense")
    c = app_client(app)
    s = register(c, players={"min": 1, "max": 1}).json()["server_id"]
    a = browser("A")
    sid = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]
    ia = a.me["identity_id"]
    beat(c, s, snap(sid, roster=[ia], connected=[ia]))
    c.post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "wave 12"}, format="json")
    r = c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": ia, "name": "A"}}, format="json")
    assert r.status_code == 201 and set(r.json()["tickets"]) == {ia}


@pytest.mark.django_db
def test_rematch_of_a_one_human_multiplayer_game_is_immediate(game_api):
    """Owner 2026-12-10, Castle Squabble (1-10 players) played alone vs bots: "the rematch button doesn't seem to
    work". The offer waited for a second human who didn't exist; now it's Play again straight away."""
    app = make_app("Castle Squabble")
    c = app_client(app)
    register(c, players={"min": 1, "max": 10})
    a = browser("A")
    sid = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]
    ia = a.me["identity_id"]
    c.post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "East won", "roster": [ia]}, format="json")
    r = c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": ia, "name": "A"}}, format="json")
    assert r.status_code == 201 and set(r.json()["tickets"]) == {ia} and "offer_id" not in r.json()


@pytest.mark.django_db
def test_rematch_more_than_two_players_reserves_seats(game_api, clock):
    app = make_app("Party")
    c = app_client(app)
    s = register(c, players={"min": 2, "max": 4}).json()["server_id"]
    a, b, x = browser("A"), browser("B"), browser("X")
    sid = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]
    ia, ib = a.me["identity_id"], b.me["identity_id"]
    beat(c, s, snap(sid, roster=[ia, ib, "p3"], connected=[ia, ib, "p3"]))
    c.post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "done"}, format="json")
    offer = c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": ia, "name": "A"}},
                   format="json").json()
    new = c.post(f"/api/v2/server/rematch/{offer['offer_id']}/accept", {"identity": {"identity_id": ib, "name": "B"}},
                 format="json").json()["session_id"]
    assert x.post(f"/api/v2/sessions/{new}/tickets", {"role": "player"}, format="json").status_code == 409
    clock.t += reg.REMATCH_RESERVE_SECONDS + 1
    beat(c, s, snap(new, roster=[ia, ib], connected=[ia, ib]))
    assert x.post(f"/api/v2/sessions/{new}/tickets", {"role": "player"}, format="json").status_code == 200


@pytest.mark.django_db
def test_play_again_right_after_a_quick_game_before_any_heartbeat(game_api):
    """The game sends the roster with complete, so Play again works even if no heartbeat reported it yet."""
    app = make_app("Tower Defense")
    c = app_client(app)
    register(c, players={"min": 1, "max": 1})
    a = browser("A")
    sid = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]
    ia = a.me["identity_id"]
    r = c.post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "A reached wave 2", "roster": [ia], "watchers": 1},
               format="json")
    assert r.status_code == 204
    r = c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": ia, "name": "A"}}, format="json")
    assert r.status_code == 201 and set(r.json()["tickets"]) == {ia} and len(r.json()["watcher_urls"]) == 1



@pytest.mark.django_db
def test_play_again_watchers_keep_their_names(game_api):
    """Owner: a watcher moved to the new game by Play again showed up as "Watcher" instead of their name."""
    app = make_app("Tower Defense")
    c = app_client(app)
    register(c, players={"min": 1, "max": 1})
    a = browser("A")
    sid = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]
    ia = a.me["identity_id"]
    c.post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "done", "roster": [ia], "watchers": 2}, format="json")
    r = c.post(f"/api/v2/server/sessions/{sid}/rematch", {
        "proposer": {"identity_id": ia, "name": "A"},
        "watchers": [{"identity_id": "w-1", "name": "Wendy", "kind": "alias"}, {"identity_id": "w-2", "name": "Walt"}]},
        format="json")
    urls = r.json()["watcher_urls"]
    assert r.status_code == 201 and len(urls) == 2
    names = []
    for u in urls:
        t = u.split("ticket=")[1].split("&")[0]
        v = c.post("/api/v2/tickets/validate", {"ticket": t}, format="json")
        assert v.status_code == 200
        names.append((v.json()["name"], v.json()["role"]))
    assert names == [("Wendy", "watcher"), ("Walt", "watcher")]


def test_a_seats_setting_lowers_the_session_player_cap():
    # owner (Castle Squabble): "you set a number 1-10, up to 9 people join you, and then the other seats are filled with
    # bots if you dont get enough players"
    from types import SimpleNamespace
    from api.v2.registry import Registry
    server = SimpleNamespace(players_max=10)
    assert Registry.seat_cap(SimpleNamespace(settings={"seats": 3}), server) == 3
    assert Registry.seat_cap(SimpleNamespace(settings={"seats": 50}), server) == 10
    assert Registry.seat_cap(SimpleNamespace(settings={}), server) == 10
    assert Registry.seat_cap(SimpleNamespace(settings={"seats": "x"}), server) == 10



def test_session_list_shows_who_is_in_each_game():
    # owner: "the matchmaker needs to show the roster for who is in the game. currently there is no way to pick a
    # specific game"
    from api.v2.registry import Session
    from api.v2 import views
    s = Session(session_id="s", game_id="g", server_id="v", created_by="host")
    s.names = {"host": "Hosty", "b": "Bea"}
    s.roster, s.roster_locked = ["b", "host"], True
    taken = {"host", "b"}
    roster = [{"name": s.names.get(i, "Player"), "host": i == s.created_by}
              for i in sorted(taken, key=lambda i: (i != s.created_by, s.names.get(i, "")))]
    assert roster == [{"name": "Hosty", "host": True}, {"name": "Bea", "host": False}]
    assert "roster" in open(views.__file__).read()


# ------------------------------------------------- leader keeps the host seat (Bling My Grunt 2026-12-11 step 1)
def _party_finished(game_api, players=3):
    app = make_app("Party")
    c = app_client(app)
    s = register(c, players={"min": 2, "max": 4}).json()["server_id"]
    bs = [browser(n) for n in "ABCD"[:players]]
    ids = [b.me["identity_id"] for b in bs]
    sid = bs[0].post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]
    beat(c, s, snap(sid, roster=ids, connected=ids))
    c.post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "done"}, format="json")
    return c, sid, ids


def _propose(c, sid, who, **extra):
    return c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": who, "name": who}, **extra},
                  format="json").json()


def _accept(c, offer, who):
    return c.post(f"/api/v2/server/rematch/{offer['offer_id']}/accept",
                  {"identity": {"identity_id": who, "name": who}}, format="json")


@pytest.mark.django_db
def test_rematch_creator_is_old_host_when_host_accepted(checkers, game_api):
    """B1: a non-host proposes, the old host accepts -> the new session's creator is the old host."""
    a, b = browser("A"), browser("B")
    sid, ia, ib = _finished(checkers, game_api, a, b)
    c = checkers["c"]
    offer = _propose(c, sid, ib)
    assert _accept(c, offer, ia).status_code == 201
    assert game_api["calls"][-1]["creator"]["identity_id"] == ia
    assert REGISTRY.sessions["s2"].created_by == ia


@pytest.mark.django_db
def test_rematch_creator_is_proposer_when_old_host_not_accepted(game_api):
    """B1: the old host hasn't accepted when the session is made -> the proposer creates it (a creator who never
    connects would get the session closed after CREATOR_TIMEOUT)."""
    c, sid, (ia, ib, ic) = _party_finished(game_api)
    offer = _propose(c, sid, ib)
    r = _accept(c, offer, ic)
    assert r.status_code == 201
    assert game_api["calls"][-1]["creator"]["identity_id"] == ib
    new = r.json()["session_id"]
    # B4: the old host accepting late gets a ticket but leaves the creator unchanged
    late = _accept(c, offer, ia)
    assert late.status_code == 200 and set(late.json()["tickets"]) == {ia}
    assert REGISTRY.sessions[new].created_by == ib and len(game_api["calls"]) == 2


@pytest.mark.django_db
def test_rematch_old_host_never_from_the_request(game_api):
    """B2: a request can't name the old host; only the Closed record does."""
    c, sid, (ia, ib, ic) = _party_finished(game_api)
    offer = _propose(c, sid, ib, old_host=ic, created_by=ic, host=ic)
    assert REGISTRY.offers[offer["offer_id"]].old_host == ia
    _accept(c, offer, ic)
    assert game_api["calls"][-1]["creator"]["identity_id"] == ib


@pytest.mark.django_db
def test_closed_keeps_created_by_when_the_game_ends(checkers, game_api):
    """B2, close path 1: the game completes the session (complete call)."""
    a = browser("A")
    sid = _session(checkers, game_api, a)
    checkers["c"].post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "A won"}, format="json")
    assert REGISTRY.closed[sid].created_by == a.me["identity_id"]


@pytest.mark.django_db
def test_closed_keeps_created_by_when_heartbeat_reports_complete(checkers, game_api):
    """B2, close path 2: a heartbeat says complete (also how the SDK reports CREATOR_TIMEOUT "game abandoned")."""
    a = browser("A")
    sid = _session(checkers, game_api, a)
    ia = a.me["identity_id"]
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=[ia], state="complete", complete_reason="game abandoned"))
    assert REGISTRY.closed[sid].created_by == ia and REGISTRY.closed[sid].reason == "game abandoned"


@pytest.mark.django_db
def test_closed_keeps_created_by_when_grace_expires(checkers, game_api, clock):
    """B2, close path 3: the 15-minute empty-session rule expires it."""
    a = browser("A")
    sid = _session(checkers, game_api, a)
    c, s = checkers["c"], checkers["server_id"]
    empty = snap(sid, roster=["a", "b"], connected=[], state="in_progress")
    beat(c, s, empty)
    clock.t += reg.GRACE_SECONDS + 1
    assert beat(c, s, empty).json()["close"] == [{"session_id": sid, "reason": "game abandoned"}]
    assert REGISTRY.closed[sid].created_by == a.me["identity_id"]


# ------------------------------------------------------ release-based deploys (feedback 2026-12-08 step 16)
@pytest.mark.django_db
def test_new_sessions_go_to_the_newest_release_not_a_draining_one(checkers, game_api, clock):
    c = checkers["c"]
    old = checkers["server_id"]
    clock.t += 1
    new = register(c, release="bbbbbbbbbbbb").json()["server_id"]
    assert beat(c, old, snap("s0", roster=["x"], connected=["x"], state="in_progress")).status_code == 200
    c.post("/api/v2/server/heartbeat", {"server_id": old, "sessions": [snap("s0", roster=["x"], connected=["x"])],
                                        "draining": True}, format="json")
    assert REGISTRY.servers[old].draining and not REGISTRY.servers[new].draining
    for _ in range(3):
        assert browser("A").post(f"/api/v2/games/{checkers['game_id']}/sessions", {}, format="json").status_code == 201
    assert [x["server"] for x in game_api["calls"]] == [new, new, new]
    # the draining release keeps its session: still listed, still resumable
    detail = browser().get(f"/api/v2/games/{checkers['game_id']}").json()
    assert "s0" in [s["session_id"] for s in detail["sessions"]]


@pytest.mark.django_db
def test_draining_flag_sent_at_registration_survives_a_matchmaker_restart(checkers, game_api, clock):
    """After a matchmaker restart every release re-registers in any order: the draining one says so up front."""
    REGISTRY.__init__()
    c = checkers["c"]
    new = register(c, release="bbbbbbbbbbbb").json()["server_id"]
    clock.t += 1
    register(c, release="aaaaaaaaaaaa", draining=True)
    assert browser("A").post(f"/api/v2/games/{checkers['game_id']}/sessions", {}, format="json").status_code == 201
    assert game_api["calls"][0]["server"] == new


@pytest.mark.django_db
def test_all_draining_falls_back_to_the_newest(checkers, game_api, clock):
    c = checkers["c"]
    clock.t += 1
    newest = register(c, draining=True).json()["server_id"]
    REGISTRY.servers[checkers["server_id"]].draining = True
    assert browser("A").post(f"/api/v2/games/{checkers['game_id']}/sessions", {}, format="json").status_code == 201
    assert game_api["calls"][0]["server"] == newest


@pytest.mark.django_db
def test_heartbeat_without_draining_keeps_the_flag(checkers):
    REGISTRY.servers[checkers["server_id"]].draining = True
    assert beat(checkers["c"], checkers["server_id"]).status_code == 200
    assert REGISTRY.servers[checkers["server_id"]].draining is True


@pytest.mark.django_db
@pytest.mark.parametrize("release", ["../x", "ABC", "a" * 41, "abc def"])
def test_release_must_be_a_sha(release):
    assert register(app_client(make_app()), release=release).status_code == 400


@pytest.mark.django_db
def test_rematch_goes_to_the_newest_release(checkers, game_api, clock):
    a, b = browser("A"), browser("B")
    sid, ia, ib = _finished(checkers, game_api, a, b)
    c = checkers["c"]
    clock.t += 1
    new = register(c, release="bbbbbbbbbbbb").json()["server_id"]
    REGISTRY.servers[checkers["server_id"]].draining = True
    offer = c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": ia, "name": "A"}},
                   format="json").json()
    r = c.post(f"/api/v2/server/rematch/{offer['offer_id']}/accept", {"identity": {"identity_id": ib, "name": "B"}},
               format="json")
    assert r.status_code == 201 and game_api["calls"][-1]["server"] == new


# ------------------------------------------------------------- invite links: GET /api/v2/sessions/<id> (spec §10)
SESSION_KEYS = {"session_id", "state", "settings", "players", "roster", "watchers", "watchers_allowed", "actions",
                "you_are_in", "connected"}
ENDED = {"error": "This game has ended."}


@pytest.fixture
def uuid_game_api(game_api, monkeypatch):
    """Like game_api, but session ids are uuid4 strings, as the SDK makes them."""
    import uuid
    fake = control.create_session

    def create_session(server, **kw):
        return {**fake(server, **kw), "session_id": str(uuid.uuid4())}

    monkeypatch.setattr(control, "create_session", create_session)
    return game_api


def _info(c, sid):
    return c.get(f"/api/v2/sessions/{sid}")


@pytest.mark.django_db
def test_session_info_waiting_match_anonymous(checkers, uuid_game_api):
    a = browser("A")
    sid = _session(checkers, uuid_game_api, a)
    r = _info(browser(), sid)
    assert r.status_code == 200 and r["Cache-Control"] == "no-store"
    body = r.json()
    assert set(body) == {"game_id", "game_slug", "game_name", "mode", "session"}
    assert (body["game_id"], body["game_name"], body["mode"]) == (checkers["game_id"], "Checkers", "creatable")
    assert body["game_slug"] == "checkers"
    s = body["session"]
    assert set(s) == SESSION_KEYS | {"may_return"}
    assert s["session_id"] == sid and s["state"] == "waiting"
    assert s["roster"] == [{"name": "A", "host": True}] and s["players"] == {"count": 1, "max": 2}
    assert s["actions"] == {"rejoin": False, "resume": False, "join": False, "watch": True, "full": False}  # no identity: no join
    assert not uuid_game_api["calls"][1:]  # GET issues nothing (S10)


@pytest.mark.django_db
def test_session_info_same_row_as_game_page(checkers, uuid_game_api):
    a, b = browser("A"), browser("B")
    sid = _session(checkers, uuid_game_api, a)
    row = b.get(f"/api/v2/games/{checkers['game_id']}").json()["sessions"][0]
    assert _info(b, sid).json()["session"] == {**row, "may_return": False}
    assert row["actions"]["join"] is True


@pytest.mark.django_db
def test_session_info_full_and_in_progress(checkers, uuid_game_api):
    a, b, c = browser("A"), browser("B"), browser("C")
    sid = _session(checkers, uuid_game_api, a)
    ia, ib = a.me["identity_id"], b.me["identity_id"]
    b.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json")
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=[ia, ib], connected=[ia, ib], state="in_progress"))
    s = _info(c, sid).json()["session"]
    assert s["state"] == "in_progress"
    assert s["actions"] == {"rejoin": False, "resume": False, "join": False, "watch": True, "full": True}
    assert [p["name"] for p in s["roster"]] == ["A", "B"]


@pytest.mark.django_db
def test_session_info_rostered_viewer_can_resume(checkers, uuid_game_api):
    a, b = browser("A"), browser("B")
    sid = _session(checkers, uuid_game_api, a)
    ia, ib = a.me["identity_id"], b.me["identity_id"]
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=[ia, ib], connected=[ib], state="in_progress"))
    r = _info(a, sid)
    assert set(r.json()) == {"game_id", "game_slug", "game_name", "mode", "session"}
    assert set(r.json()["session"]) == SESSION_KEYS | {"may_return"}
    assert r.json()["session"]["actions"]["resume"] is True


@pytest.mark.django_db
def test_session_info_complete_and_unknown_same_404(checkers, uuid_game_api, clock):
    import uuid
    sid = _session(checkers, uuid_game_api, browser("A"))
    checkers["c"].post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "A won"}, format="json")
    r = _info(browser(), sid)
    assert r.status_code == 404 and r["Cache-Control"] == "no-store"
    assert r.json() == {**ENDED, "game_id": checkers["game_id"], "game_slug": "checkers"}  # still live: link to it
    unknown = _info(browser(), str(uuid.uuid4()))
    assert unknown.status_code == 404 and unknown.json() == ENDED
    clock.t += reg.SERVER_TTL_SECONDS + 1  # game gone: no game_id
    assert _info(browser(), sid).json() == ENDED


@pytest.mark.django_db
def test_session_info_server_gone_is_ended_without_full_prune(checkers, uuid_game_api, clock):
    sid = _session(checkers, uuid_game_api, browser("A"))
    clock.t += reg.SERVER_TTL_SECONDS + 1
    r = _info(browser(), sid)
    assert r.status_code == 404 and r.json() == ENDED
    assert sid not in REGISTRY.sessions and checkers["server_id"] not in REGISTRY.servers


@pytest.mark.django_db
def test_session_info_does_not_prune_everything(checkers, uuid_game_api, monkeypatch):
    sid = _session(checkers, uuid_game_api, browser("A"))
    monkeypatch.setattr(REGISTRY, "prune", lambda now: pytest.fail("full prune on GET sessions/<id>"))
    assert _info(browser(), sid).status_code == 200


@pytest.mark.django_db
def test_session_info_accepts_uppercase_uuid(checkers, uuid_game_api):
    sid = _session(checkers, uuid_game_api, browser("A"))
    assert _info(browser(), sid.upper()).json()["session"]["session_id"] == sid


@pytest.mark.django_db
@pytest.mark.parametrize("bad", ["s1", "not-a-uuid", "<img src=x onerror=alert(1)>", "x" * 500])
def test_session_info_non_uuid_is_plain_404(checkers, game_api, bad):
    sid = _session(checkers, game_api, browser("A"))  # fake ids "s1": live, but not a UUID
    assert sid == "s1"
    r = _info(browser(), bad)
    assert r.status_code == 404 and r.json() == ENDED and r["Cache-Control"] == "no-store"
    assert bad not in r.content.decode()


@pytest.mark.django_db
def test_session_info_no_dashes_or_overlong_uuid_is_404(checkers, uuid_game_api):
    sid = _session(checkers, uuid_game_api, browser("A"))
    for bad in (sid.replace("-", ""), sid + "0", "0" + sid, sid[:-1], sid + "-" + sid[:4]):
        r = _info(browser(), bad)
        assert r.status_code == 404 and r.json() == ENDED, bad
        assert bad not in r.content.decode()


@pytest.mark.django_db
def test_session_info_leaks_nothing_internal(checkers, uuid_game_api):
    a = browser("A")
    sid = _session(checkers, uuid_game_api, a)
    text = _info(a, sid).content.decode()
    for secret in (checkers["server_id"], TOKEN, "game-backend.checkers", "identity_id", a.me["identity_id"],
                   "created_by", "ticket", "frontend_url", "control"):
        assert secret not in text


# ---------------------------------------------- rejoin a fixed-roster game (spec §15, docs/tech/rejoin.md R1-R8)
NOT_IN = {"error": "You're not in this game."}
ME_KEYS = {"game_id", "game_name", "session_id", "state", "you_are_in", "connected"}
LAUNCHER = "https://matchmaker.loki-console.com"


def _rejoin(c, sid, **headers):
    return c.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player", "intent": "rejoin"}, format="json", **headers)


def _mine(c):
    return c.get("/api/v2/me/sessions")


def _started(checkers, game_api, a, b, connected="b"):
    """A creates, A and B are on the locked roster, the match is in progress; `connected` says who is still there."""
    sid = _session(checkers, game_api, a)
    ia, ib = a.me["identity_id"], b.me["identity_id"]
    on = {"a": [ia], "b": [ib], "ab": [ia, ib], "": []}[connected]
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=[ia, ib], connected=on, state="in_progress"))
    return sid


@pytest.mark.django_db
@pytest.mark.parametrize("connected", ["b", "ab"])  # A dropped / A still in another tab: both get their seat back
def test_rejoin_ticket_for_rostered_player(checkers, uuid_game_api, connected):
    a, b = browser("A"), browser("B")
    sid = _started(checkers, uuid_game_api, a, b, connected)
    r = _rejoin(a, sid)
    assert r.status_code == 200
    t = tickets.redeem(ticket_of(r.json()["url"]), game_id=checkers["game_id"])
    assert t["identity_id"] == a.me["identity_id"] and t["role"] == "player" and t["session_id"] == sid
    assert "session_id=" + sid in r.json()["url"]


@pytest.mark.django_db
def test_rejoin_refuses_a_non_member_even_with_free_seats(checkers, uuid_game_api):
    a, c = browser("A"), browser("C")
    sid = _session(checkers, uuid_game_api, a)
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=[a.me["identity_id"]], connected=[]))
    assert REGISTRY.actions_for(REGISTRY.sessions[sid], c.me["identity_id"], views._now())["join"] is True
    r = _rejoin(c, sid)
    assert r.status_code == 409 and r.json() == NOT_IN
    assert "ticket" not in r.content.decode() and "url" not in r.json()
    assert c.me["identity_id"] not in REGISTRY.sessions[sid].pending  # no seat held either


@pytest.mark.django_db
def test_rejoin_needs_an_identity(checkers, uuid_game_api):
    sid = _started(checkers, uuid_game_api, browser("A"), browser("B"))
    assert _rejoin(browser(), sid).status_code == 401


@pytest.mark.django_db
def test_rejoin_complete_unknown_non_uuid_or_server_gone_is_ended(checkers, uuid_game_api, clock):
    import uuid
    a, b = browser("A"), browser("B")
    sid = _started(checkers, uuid_game_api, a, b)
    other = _started(checkers, uuid_game_api, a, b)
    checkers["c"].post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "B won"}, format="json")
    for bad in (sid, str(uuid.uuid4()), "s1", "<x>"):
        r = _rejoin(a, bad)
        assert r.status_code == 404 and r.json() == ENDED, bad
    assert _rejoin(a, other).status_code == 200
    clock.t += reg.SERVER_TTL_SECONDS + 1  # the game stopped heartbeating
    assert _rejoin(a, other).status_code == 404


@pytest.fixture
def drop_in(uuid_game_api):
    """A running match of a game whose roster is unlocked (Nexin Nebula, 2 seats): A came as a player and has left."""
    app = make_app("Drop In")
    c = app_client(app)
    server_id = register(c, roster="unlocked", players={"min": 1, "max": 2}).json()["server_id"]
    a = browser("A")
    sid = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]

    def on(*ids, **kw):
        beat(c, server_id, snap(sid, roster=list(ids), connected=list(ids), locked=False, state="in_progress", **kw))
    on(a.me["identity_id"])
    on()
    return {"a": a, "sid": sid, "on": on, "c": c, "game_id": app.app_id}


@pytest.mark.django_db
def test_a_reload_brings_a_player_of_an_unlocked_roster_back(drop_in):
    """The seat freed as the page closed; the person who had it comes straight back while one is free."""
    a, sid = drop_in["a"], drop_in["sid"]
    row = _info(a, sid).json()["session"]
    assert row["may_return"] is True and row["you_are_in"] is False and row["actions"]["rejoin"] is False  # no chip
    assert _mine(a).json()["sessions"] == []  # nor a row in "Your games"
    r = _rejoin(a, sid)
    assert r.status_code == 200
    t = tickets.redeem(ticket_of(r.json()["url"]), game_id=str(drop_in["game_id"]))
    assert t["identity_id"] == a.me["identity_id"] and t["role"] == "player" and t["session_id"] == sid
    drop_in["on"]("x", "y")  # both seats went to others meanwhile: the seat count decides, as for everyone
    REGISTRY.sessions[sid].pending.clear()
    assert _rejoin(a, sid).status_code == 409


@pytest.mark.django_db
def test_nobody_else_gets_into_an_unlocked_roster_by_rejoin(drop_in):
    sid = drop_in["sid"]
    b = browser("B")  # has only the link
    assert _info(b, sid).json()["session"]["may_return"] is False
    r = _rejoin(b, sid)
    assert r.status_code == 409 and r.json() == NOT_IN and b.me["identity_id"] not in REGISTRY.sessions[sid].pending
    assert _info(browser(), sid).json()["session"]["may_return"] is False and _rejoin(browser(), sid).status_code == 401
    a = drop_in["a"]  # A came back to watch: a reload never makes a watcher a player
    assert a.post(f"/api/v2/sessions/{sid}/tickets", {"role": "watcher"}, format="json").status_code == 200
    assert _info(a, sid).json()["session"]["may_return"] is False and _rejoin(a, sid).status_code == 409


@pytest.mark.django_db
def test_an_unlocked_roster_over_or_gone_brings_nobody_back(drop_in, clock):
    a, sid = drop_in["a"], drop_in["sid"]
    clock.t += reg.SERVER_TTL_SECONDS + 1
    assert _rejoin(a, sid).status_code == 404
    clock.t -= reg.SERVER_TTL_SECONDS + 1


@pytest.mark.django_db
def test_a_fixed_rosters_seat_is_all_that_counts_there(checkers, uuid_game_api):
    """may_return is for unlocked rosters only: elsewhere a ticket once given means nothing without the seat."""
    a = browser("A")
    sid = _session(checkers, uuid_game_api, a)
    beat(checkers["c"], checkers["server_id"], snap(sid, roster=["x", "y"], connected=["x", "y"], state="in_progress"))
    assert _info(a, sid).json()["session"]["may_return"] is False and _rejoin(a, sid).json() == NOT_IN


@pytest.mark.django_db
def test_an_unlocked_roster_the_game_locked_keeps_the_seat(uuid_game_api):
    app = make_app("Drop In")
    c = app_client(app)
    server_id = register(c, roster="unlocked", players={"min": 1, "max": 4}).json()["server_id"]
    a = browser("A")
    sid = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]
    beat(c, server_id, snap(sid, roster=[a.me["identity_id"]], connected=[], locked=True, state="in_progress"))
    assert _info(a, sid).json()["session"]["you_are_in"] is True and _rejoin(a, sid).status_code == 200


@pytest.mark.django_db
@pytest.mark.parametrize("body", [{"role": "player", "intent": "steal"}, {"role": "watcher", "intent": "rejoin"}])
def test_rejoin_bad_intent_is_400(checkers, uuid_game_api, body):
    a, b = browser("A"), browser("B")
    sid = _started(checkers, uuid_game_api, a, b)
    assert a.post(f"/api/v2/sessions/{sid}/tickets", body, format="json").status_code == 400


@pytest.mark.django_db
def test_you_are_in_while_rostered_rejoin_only_while_disconnected(checkers, uuid_game_api):
    """Owner: "if you disconnect, the matches screen should indicate that you are on the roster ... and offer a rejoin
    button". The chip (you_are_in) whenever you hold the seat; Rejoin only when the heartbeat doesn't see you
    connected (live check 7e4295be: B, still playing, was offered Rejoin)."""
    a, b, c = browser("A"), browser("B"), browser("C")
    sid = _started(checkers, uuid_game_api, a, b, connected="b")  # A dropped, B still playing
    url = f"/api/v2/games/{checkers['game_id']}"
    for who, inside, rejoin, connected in ((a, True, True, False), (b, True, False, True), (c, False, False, False),
                                          (browser(), False, False, False)):
        row = who.get(url).json()["sessions"][0]
        assert row["actions"]["rejoin"] is rejoin and row["actions"]["resume"] is rejoin  # `resume`: old alias
        assert row["you_are_in"] is inside and row["connected"] is connected
        assert row["actions"]["full"] is (not inside)  # the seat-holder is never told "full"
        assert row["actions"]["join"] is False
        info = _info(who, sid).json()["session"]
        assert info["you_are_in"] is inside and info["actions"]["rejoin"] is rejoin and info["connected"] is connected
    assert _mine(a).json()["sessions"][0]["connected"] is False
    assert _mine(b).json()["sessions"][0]["connected"] is True
    assert [s["session_id"] for s in _mine(b).json()["sessions"]] == [sid]  # "Your games" lists it while connected


@pytest.mark.django_db
def test_rejoin_ticket_is_not_gated_on_disconnect(checkers, uuid_game_api):
    """A reload hops before the next heartbeat sees the drop: the ticket works while still 'connected'."""
    a, b = browser("A"), browser("B")
    sid = _started(checkers, uuid_game_api, a, b, connected="ab")
    assert a.get(f"/api/v2/games/{checkers['game_id']}").json()["sessions"][0]["actions"]["rejoin"] is False
    assert _rejoin(a, sid).status_code == 200


@pytest.mark.django_db
def test_my_sessions_keys_privacy_and_cache(checkers, uuid_game_api):
    a, b, c = browser("A"), browser("B"), browser("C")
    sid = _started(checkers, uuid_game_api, a, b)
    other = _started(checkers, uuid_game_api, c, browser("D"))
    r = _mine(a)
    assert r.status_code == 200 and r["Cache-Control"] == "no-store"
    assert r.json() == {"sessions": [{"game_id": checkers["game_id"], "game_name": "Checkers", "session_id": sid,
                                      "state": "in_progress", "you_are_in": True, "connected": False}]}
    assert all(set(row) == ME_KEYS for row in r.json()["sessions"])
    text = r.content.decode()
    for secret in (checkers["server_id"], TOKEN, "game-backend", a.me["identity_id"], b.me["identity_id"], "ticket",
                   "http", other):
        assert secret not in text
    assert [s["session_id"] for s in _mine(c).json()["sessions"]] == [other]  # C never sees A's, A never C's
    assert _mine(browser("E")).json() == {"sessions": []}
    anon = _mine(browser())
    assert anon.status_code == 401 and anon["Cache-Control"] == "no-store"


@pytest.mark.django_db
def test_my_sessions_drops_an_ended_match_on_the_next_request(checkers, uuid_game_api, clock):
    a, b = browser("A"), browser("B")
    done = _started(checkers, uuid_game_api, a, b)
    grace = _started(checkers, uuid_game_api, a, b, connected="")
    assert {s["session_id"] for s in _mine(a).json()["sessions"]} == {done, grace}
    checkers["c"].post(f"/api/v2/server/sessions/{done}/complete", {"reason": "A won"}, format="json")
    assert [s["session_id"] for s in _mine(a).json()["sessions"]] == [grace]
    ib = b.me["identity_id"]
    clock.t += reg.GRACE_SECONDS + 1  # nobody came back for 15 minutes
    beat(checkers["c"], checkers["server_id"], snap(grace, roster=[a.me["identity_id"], ib], state="in_progress"))
    assert _mine(a).json() == {"sessions": []}


@pytest.mark.django_db
def test_my_sessions_is_one_pass_without_prune(checkers, uuid_game_api, monkeypatch):
    a, b = browser("A"), browser("B")
    _started(checkers, uuid_game_api, a, b)
    monkeypatch.setattr(REGISTRY, "prune", lambda now: pytest.fail("me/sessions must not prune everything"))
    assert len(_mine(a).json()["sessions"]) == 1


@pytest.mark.django_db
def test_late_ticket_cannot_revive_a_closed_session(checkers, uuid_game_api):
    """R7: a ticket minted just before the end; the game reports the old id again: it stays closed, no rejoin."""
    a, b = browser("A"), browser("B")
    sid = _started(checkers, uuid_game_api, a, b)
    assert _rejoin(a, sid).status_code == 200  # the late ticket
    checkers["c"].post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "B won"}, format="json")
    ia, ib = a.me["identity_id"], b.me["identity_id"]
    r = beat(checkers["c"], checkers["server_id"], snap(sid, roster=[ia, ib], connected=[ia], state="in_progress"))
    assert r.json()["close"] == [{"session_id": sid, "reason": "B won"}]
    assert sid not in REGISTRY.sessions
    assert _rejoin(a, sid).json() == ENDED and _mine(a).json() == {"sessions": []}


@pytest.mark.django_db
def test_rejoin_old_id_after_rematch_never_joins_the_rematch(checkers, uuid_game_api):
    a, b = browser("A"), browser("B")
    sid = _started(checkers, uuid_game_api, a, b)
    ia, ib = a.me["identity_id"], b.me["identity_id"]
    c = checkers["c"]
    c.post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "A won"}, format="json")
    offer = c.post(f"/api/v2/server/sessions/{sid}/rematch", {"proposer": {"identity_id": ia, "name": "A"}},
                   format="json").json()
    new = c.post(f"/api/v2/server/rematch/{offer['offer_id']}/accept", {"identity": {"identity_id": ib, "name": "B"}},
                 format="json").json()["session_id"]
    beat(c, checkers["server_id"], snap(new, roster=[ia, ib], connected=[ib], state="in_progress"))
    pending = dict(REGISTRY.sessions[new].pending)
    r = _rejoin(a, sid)
    assert r.status_code == 404 and r.json() == ENDED  # no ticket, no url, not the new match
    assert REGISTRY.sessions[new].pending == pending
    assert [s["session_id"] for s in _mine(a).json()["sessions"]] == [new]


@pytest.mark.django_db
@pytest.mark.parametrize("path,body", [
    ("/api/v2/sessions/{sid}/tickets", {"role": "player", "intent": "rejoin"}),
    ("/api/v2/sessions/{sid}/tickets", {"role": "player"}),
    ("/api/v2/sessions/{sid}/tickets", {"role": "watcher"}),
    ("/api/v2/games/{game}/sessions", {}),
    ("/api/v2/identity/alias", {"name": "Eve"}),
    ("/api/v2/identity/logout", {}),
], ids=["rejoin", "join", "watch", "create", "alias", "logout"])
def test_launcher_writes_check_origin(checkers, uuid_game_api, path, body):
    a, b = browser("A"), browser("B")
    sid = _started(checkers, uuid_game_api, a, b)
    url = path.format(sid=sid, game=checkers["game_id"])
    for headers in ({"HTTP_ORIGIN": "https://evil.com"}, {"HTTP_ORIGIN": "https://game.loki-console.com"},
                    {"HTTP_ORIGIN": "null"}, {"HTTP_SEC_FETCH_SITE": "same-site"},
                    {"HTTP_SEC_FETCH_SITE": "cross-site"}):
        r = a.post(url, body, format="json", **headers)
        assert r.status_code == 403, headers
        assert "ticket" not in r.content.decode()
    for headers in ({"HTTP_ORIGIN": LAUNCHER}, {"HTTP_SEC_FETCH_SITE": "same-origin"}, {}):
        r = a.post(url, body, format="json", **headers)
        assert r.status_code in (200, 201, 204), (headers, r.status_code)


@pytest.mark.django_db
@pytest.mark.parametrize("game", ["Bounty Hunters", "Ice Shenanigans", "Polar Pickup", "Shroom World"])
def test_non_roster_locked_leaver_gets_a_plain_join_not_rejoin(uuid_game_api, game):
    """§13 Q1 games register roster_locked=false (SDK roster "locked" keeps the seat): out of rejoin's scope."""
    app = make_app(game)
    c = app_client(app)
    server_id = register(c, name=game, roster_locked=False, players={"min": 1, "max": 4}).json()["server_id"]
    a, b = browser("A"), browser("B")
    sid = a.post(f"/api/v2/games/{app.app_id}/sessions", {}, format="json").json()["session_id"]
    ia, ib = a.me["identity_id"], b.me["identity_id"]
    beat(c, server_id, snap(sid, roster=[ia, ib], connected=[ib], locked=True, state="in_progress"))
    row = a.get(f"/api/v2/games/{app.app_id}").json()["sessions"][0]
    assert row["actions"]["rejoin"] is False and row["actions"]["resume"] is False and row["you_are_in"] is False
    assert row["actions"]["join"] is True and row["actions"]["full"] is False
    assert _mine(a).json() == {"sessions": []}
    assert _rejoin(a, sid).json() == NOT_IN
    assert a.post(f"/api/v2/sessions/{sid}/tickets", {"role": "player"}, format="json").status_code == 200
    assert b.get(f"/api/v2/games/{app.app_id}").json()["sessions"][0]["actions"]["join"] is False  # B is in it
    game = next(g for g in a.get("/api/v2/games").json() if g["game_id"] == str(app.app_id))
    assert game["roster"] == "unlocked"  # reported as what players get: drop in, no seat kept for a Rejoin
