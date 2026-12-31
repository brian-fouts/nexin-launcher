"""Autoscaled fleets (docs/game-servers.md): a new game goes to a server with room, never to a full or stopping one."""
import uuid

import pytest

from api.tests.test_v2 import register
from api.tests.test_v2_lobby import CHECKERS, clock, game, ok, open_lobby, person, post  # noqa: F401
from api.v2 import control, placement
from api.v2.registry import REGISTRY


@pytest.fixture
def servers(monkeypatch):
    """The fake control API: which server got each game; `refuse` maps a control URL to the error it answers."""
    state = {"got": [], "refuse": {}}

    def create_session(server, **kw):
        if server.control_url in state["refuse"]:
            raise state["refuse"][server.control_url]
        state["got"].append(server.control_url)
        return {"session_id": str(uuid.uuid4()), "connect": {"path": "/checkers", "params": {"p": "10-42-1-5"}}}
    monkeypatch.setattr(control, "create_session", create_session)
    return state


def url(n):
    return f"http://10.42.1.{n}:8001/internal/"


def add(g, n, **over):
    r = register(g["c"], players={"min": 1, "max": 2}, settings_schema=[], lobby=CHECKERS, capacity=1,
                 control_url=url(n), **over)
    assert r.status_code == 201, r.content
    return r.json()["server_id"]


def fleet(n=1):
    g = game(lobby=CHECKERS, capacity=1, control_url=url(1))
    for i in range(2, n + 1):
        add(g, i)
    return g


def start(g):
    a, b = person("Ann"), person("Bob")
    lid = open_lobby(a, g)
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    return post(a, lid, "start")


FULL = control.ControlError("This server is full.", 409, elsewhere=True)


@pytest.mark.django_db
def test_every_game_gets_its_own_server(servers):
    g = fleet(3)
    for _ in range(3):
        ok(start(g))
    assert sorted(servers["got"]) == [url(1), url(2), url(3)]


@pytest.mark.django_db
def test_all_full_says_so_and_the_lobby_can_start_again(servers):
    g = fleet(1)
    ok(start(g))
    a, b = person("Cy"), person("Di")
    lid = open_lobby(a, g)  # the game is still listed and its lobby still opens
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    r = post(a, lid, "start")
    assert r.status_code == 503 and placement.NO_ROOM in r.content.decode()
    add(g, 2)  # the autoscaler's new server
    assert ok(post(a, lid, "start"))["state"] == "launched"
    assert servers["got"] == [url(1), url(2)]


@pytest.mark.django_db
@pytest.mark.parametrize("error", [FULL, control.ControlError("The game server isn't responding.", elsewhere=True)])
def test_a_full_or_vanished_server_is_skipped(servers, error):
    g = fleet(2)
    servers["refuse"][url(2)] = error  # the newest, asked first
    ok(start(g))
    assert servers["got"] == [url(1)]


@pytest.mark.django_db
def test_a_game_that_refuses_is_not_asked_elsewhere(servers):
    g = fleet(2)
    servers["refuse"][url(2)] = control.ControlError("Not these settings.", 409)
    assert start(g).status_code == 503 and servers["got"] == []


@pytest.mark.django_db
def test_an_update_keeps_the_old_server_for_its_game_only(servers):
    g = fleet(1)
    ok(start(g))
    old = g["server_id"]
    sid = next(iter(REGISTRY.sessions))
    new = add(g, 2)
    beat = {"server_id": old, "draining": True, "sessions": [{"session_id": sid, "state": "in_progress"}]}
    assert g["c"].post("/api/v2/server/heartbeat", beat, format="json").json() == {"close": []}
    ok(start(g))
    assert servers["got"] == [url(1), url(2)]
    assert REGISTRY.sessions[sid].server_id == old and REGISTRY.servers[new].capacity == 1


@pytest.mark.django_db
def test_the_fullest_server_with_room_fills_first(servers):
    g = game(lobby=CHECKERS, capacity=3, control_url=url(1))
    ok(start(g))
    r = register(g["c"], players={"min": 1, "max": 2}, settings_schema=[], lobby=CHECKERS, capacity=3, control_url=url(2))
    assert r.status_code == 201
    ok(start(g))
    assert servers["got"] == [url(1), url(1)]


@pytest.mark.django_db
def test_capacity_must_be_a_sensible_number():
    from api.tests.test_v2 import app_client, make_app
    c = app_client(make_app())
    for bad in (-1, 1001, "2", True):
        assert register(c, lobby=CHECKERS, capacity=bad).status_code == 400
