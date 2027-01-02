"""Games that start on demand (docs/game-servers.md): listed with nothing running, one new server per match."""
import threading
import time
import uuid

import pytest

from api.models import Title
from api.tests.test_v2 import TOKEN, app_client, make_app, register
from api.tests.test_v2_lobby import CHECKERS, clock, ok, open_lobby, person, poll, post  # noqa: F401
from api.v2 import control, launch
from api.v2.registry import REGISTRY

SAYS = {"name": "Checkers", "frontend_url": "https://checkers.loki-console.com", "mode": "creatable", "roster": "locked",
        "players": {"min": 1, "max": 2}, "watchers": {"max": 2}, "settings_schema": [], "lobby": CHECKERS,
        "title": "checkers/game-backend"}


def announce(c, **over):
    return c.post("/api/v2/server/announce", {**SAYS, **over}, format="json")


@pytest.fixture
def title(db):
    app = make_app("Checkers")
    c = app_client(app)
    assert announce(c).status_code == 204
    return {"app": app, "c": c, "game_id": str(app.app_id)}


@pytest.fixture
def starter(monkeypatch, title):
    """A starter whose servers register as the SDK does; `error`: what it answers instead."""
    state = {"asked": [], "got": [], "error": None, "register": True}

    def ask(name):
        if state["error"]:
            raise state["error"]
        state["asked"].append(name)
        sid = f"game-backend-{len(state['asked'])}"
        if state["register"]:
            r = register(title["c"], players={"min": 1, "max": 2}, lobby=CHECKERS, capacity=1, start_id=sid,
                         control_url=f"http://10.42.1.{len(state['asked'])}:8001/internal/")
            assert r.status_code == 201, r.content
        return sid

    def create_session(server, **kw):
        state["got"].append(server.control_url)
        return {"session_id": str(uuid.uuid4()), "connect": {"path": "/checkers", "params": {"p": "10-42-1-1"}}}
    monkeypatch.setattr(launch, "ask_starter", ask)
    monkeypatch.setattr(control, "create_session", create_session)
    return state


def start(slug="checkers"):
    a, b = person("Ann"), person("Bob")
    lid = open_lobby(a, {"game_id": slug})
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    return a, lid, post(a, lid, "start")


def test_listed_with_no_server_also_after_the_launcher_restarts(title, client):
    for _ in range(2):
        games = client.get("/api/v2/games").json()
        assert [(g["slug"], g["active_sessions"]) for g in games] == [("checkers", 0)]
        assert client.get("/api/v2/games/checkers").status_code == 200
        REGISTRY.__init__()  # a restart: only the database is left


def test_a_title_never_expires(title, clock, client):  # noqa: F811
    clock.t += 10 ** 7
    assert len(client.get("/api/v2/games").json()) == 1


def test_announcing_again_replaces_it(title, client):
    assert announce(title["c"], players={"min": 1, "max": 4}).status_code == 204
    assert client.get("/api/v2/games").json()[0]["players"]["max"] == 4
    assert Title.objects.count() == 1


@pytest.mark.parametrize("over", [{"title": ""}, {"title": "../x"}, {"title": "a/b/c/d"}, {"mode": "singleton"},
                                  {"lobby": None}, {"frontend_url": "https://evil.example"}])
def test_announce_is_checked(title, over):
    assert announce(title["c"], **over).status_code == 400


def test_only_a_game_can_announce(db, client):
    assert client.post("/api/v2/server/announce", SAYS, content_type="application/json").status_code in (401, 403)


def test_every_match_gets_a_new_server_and_nothing_starts_before(starter):
    a, b = person("Cy"), person("Di")
    open_lobby(a, {"game_id": "checkers"})
    assert starter["asked"] == []  # a lobby costs nothing
    for n in (1, 2):
        ann, lid, r = start()
        ok(r)
        assert starter["asked"] == ["checkers/game-backend"] * n
        assert "ticket=" in ok(poll(ann, lid))["go"]
    assert starter["got"] == ["http://10.42.1.1:8001/internal/", "http://10.42.1.2:8001/internal/"]


def test_no_room_says_so_and_the_lobby_can_start_again(starter):
    starter["error"] = control.ControlError(launch.BUSY, 503)
    ann, lid, r = start()
    assert r.status_code == 503 and launch.BUSY in r.json()["detail"]
    assert ok(poll(ann, lid))["state"] == "open"
    starter["error"] = None
    ok(post(ann, lid, "start"))


def test_a_server_that_never_registers(starter, monkeypatch):
    monkeypatch.setattr(launch, "WAIT_SECONDS", 0.2)
    starter["register"] = False
    assert start()[2].status_code == 503


def test_it_waits_for_the_server_to_register_and_to_listen(starter, monkeypatch):
    starter["register"] = False
    title = REGISTRY.title(next(iter(REGISTRY.servers.values())).game_id)
    late = {k: getattr(title, k) for k in ("name", "frontend_url", "mode", "roster", "players_min", "players_max",
                                           "watchers_max", "settings_schema", "lobby")}

    def up():
        REGISTRY.register(game_id=title.game_id, control_url="http://10.42.1.9:8001/internal/", control_token=TOKEN,
                          now=time.time(), capacity=1, start_id="game-backend-1", **late)
    tries = []

    def create_session(server, **kw):
        tries.append(1)
        if len(tries) < 3:
            raise control.ControlError("The game server isn't responding.", elsewhere=True)
        return {"session_id": "s1", "connect": {}}
    monkeypatch.setattr(control, "create_session", create_session)
    threading.Timer(0.2, up).start()
    server, made = launch.create(title, settings={}, watchers_allowed=True, creator={})
    assert server.control_url == "http://10.42.1.9:8001/internal/" and made["session_id"] == "s1" and len(tries) == 3


def test_servers_from_before_it_was_a_title_get_no_new_match(starter):
    """The move itself: the old always-running servers still report; they finish their games and get no more."""
    title = next(s for s in REGISTRY.servers.values() if s.title)
    assert REGISTRY.serving_servers(title.game_id, time.time()) == [title]
    ok(start()[2])
    assert starter["asked"]


@pytest.mark.parametrize("empty_seconds,after,ends", [(300, 301, True), (3600, 301, False), (3600, 3601, True), (0, 10 ** 7, False)])
def test_a_game_decides_how_long_an_empty_match_stays(empty_seconds, after, ends):
    reg = type(REGISTRY)()
    s = reg.register(game_id="g", name="World", frontend_url="https://x", control_url="http://x", control_token="t",
                     mode="creatable", roster="locked", players_min=1, players_max=2, watchers_max=0, settings_schema=[],
                     now=0.0, empty_seconds=empty_seconds)
    snap = [{"session_id": "s", "state": "in_progress", "roster": ["ann"], "connected_players": []}]
    def beat(now):
        return reg.heartbeat(server_id=s.server_id, game_id="g", snapshots=snap, now=now)
    beat(1.0)
    assert bool(beat(1.0 + after)) is ends
