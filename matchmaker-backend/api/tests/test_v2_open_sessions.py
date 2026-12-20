"""GET /api/v2/sessions/open: the games page's "Join a game" strip (feedback 2fc052ee,
docs/tech/feedback-2026-12-19-b.md L4). Fake clock; the game's control API is faked."""
import time
import uuid

import pytest
from rest_framework.test import APIClient

from api.tests.test_v2_lobby import CHECKERS, CLOCK, HOP, clock, game, game_api, open_lobby, person  # noqa: F401
from api.v2.registry import REGISTRY

URL = "/api/v2/sessions/open"
SESSION_KEYS = {"session_id", "state", "settings", "players", "roster", "watchers", "watchers_allowed", "actions",
                "you_are_in", "connected"}  # the game page's row (views._session_row, S2)
LOBBY_KEYS = {"lobby_id", "state", "settings", "players", "host"}  # the game page's lobby row (lobby_row)
EXTRA = {"game_id", "game_name", "slug", "kind"}
HOSTILE = "<img src=x onerror=alert(1)>"


def get(c=None, ip="203.0.113.5"):
    return (c or APIClient()).get(URL, HTTP_X_FORWARDED_FOR=f"{ip}, {HOP}")


def rows(c=None):
    r = get(c)
    assert r.status_code == 200, r.content
    assert r["Cache-Control"] == "no-store"
    return r.json()["sessions"]


def live(g, *, created_by="alias-host", lineup=None, at=None, **over):
    """A match the game created (no heartbeat needed: the registry keeps fresh ones)."""
    s = REGISTRY.add_created_session(server=REGISTRY.servers[g["server_id"]], session_id=str(uuid.uuid4()),
                                     settings={}, watchers_allowed=True, creator=created_by,
                                     now=CLOCK[0].t if at is None else at, lineup=lineup)
    for k, v in over.items():
        setattr(s, k, v)
    return s


def dropin_game(name="Bounty Hunters"):
    return game(players_max=8, lobby={"teams": ["Players"], "seats": 8}, roster_locked=False, app_name=name, name=name)


@pytest.mark.django_db
def test_lobby_and_live_rows_have_exactly_the_game_page_keys_anonymous_and_signed_in(game_api):
    lid = open_lobby(person("Hosty"), game(lobby=CHECKERS))
    live(dropin_game())
    for c in (None, person("Viewer")):
        got = rows(c)
        assert {r["kind"] for r in got} == {"lobby", "live"}
        for r in got:
            assert set(r) == (LOBBY_KEYS if r["kind"] == "lobby" else SESSION_KEYS) | EXTRA
        lobby = next(r for r in got if r["kind"] == "lobby")
        assert lobby["lobby_id"] == lid and lobby["game_name"] == "Checkers" and lobby["slug"] == "checkers"
        assert lobby["host"] == "Hosty" and lobby["players"] == {"count": 1, "max": 2}
    body = get().content.decode()
    for leak in ("server_id", "control", "frontend_url", "created_by", "alias-", "127.0.0.1", "loki-console"):
        assert leak not in body


@pytest.mark.django_db
def test_full_and_launched_lobbies_are_left_out(game_api):
    g = game(lobby=CHECKERS)
    full = open_lobby(person("A"), g)
    REGISTRY.lobbies[full].grid[1][0] = "alias-other"  # both seats taken (a kept rematch seat, so the tick keeps it)
    REGISTRY.lobbies[full].reserved_until = CLOCK[0].t + 300
    starting = open_lobby(person("B", ip="203.0.113.6"), g)
    REGISTRY.lobbies[starting].state = "starting"
    keep = open_lobby(person("C", ip="203.0.113.7"), g)
    assert [r["lobby_id"] for r in rows()] == [keep]


@pytest.mark.django_db
def test_live_exclusions_complete_full_draining_reserved_and_roster_locked(game_api):
    d = dropin_game()
    ok = live(d)
    live(d, state="complete")
    live(d, roster=[f"alias-{i}" for i in range(8)], connected_players=[f"alias-{i}" for i in range(8)])  # full
    live(d, reserved_for=["alias-x"], reserved_until=CLOCK[0].t + 30)  # rematch seats kept for the old players
    checkers = game(lobby=CHECKERS, name="Fixed")  # roster-locked (fixed roster)
    waiting = live(checkers)  # still waiting for its second player: joinable
    live(checkers, state="in_progress", roster=["alias-a"], roster_locked=True)  # roster-locked live: no
    live(checkers, lineup=[{"identity_id": "alias-a", "name": "A"}])  # a lobby's lineup filled it: no
    drained = dropin_game("Mazes")
    live(drained)
    REGISTRY.servers[drained["server_id"]].draining = True
    assert {r["session_id"] for r in rows()} == {ok.session_id, waiting.session_id}


@pytest.mark.django_db
def test_dead_servers_rows_are_gone(game_api):
    d = dropin_game()
    live(d)
    assert len(rows()) == 1
    CLOCK[0].t += 60  # no heartbeat for a minute
    assert rows() == []


@pytest.mark.django_db
def test_newest_first_and_at_most_20_rows_no_limit_parameter(game_api):
    d = dropin_game()
    made = [live(d, at=CLOCK[0].t - 100 + i) for i in range(30)]
    got = rows()
    assert [r["session_id"] for r in got] == [s.session_id for s in reversed(made)][:20]
    r = APIClient().get(URL + "?limit=500", HTTP_X_FORWARDED_FOR=f"203.0.113.9, {HOP}")
    assert len(r.json()["sessions"]) == 20


@pytest.mark.django_db
def test_fast_at_200_sessions(game_api):
    d = dropin_game()
    for i in range(200):
        live(d, at=CLOCK[0].t - 300 + i)
    from api.v2 import views
    from rest_framework.test import APIRequestFactory
    req = APIRequestFactory().get(URL, HTTP_X_FORWARDED_FOR=f"203.0.113.10, {HOP}")
    best = min(_timed(views.open_sessions, req) for _ in range(5))
    assert best <= 0.005, f"{best * 1000:.2f} ms"


def _timed(view, req):
    t = time.perf_counter()
    view(req)
    return time.perf_counter() - t


@pytest.mark.django_db
def test_names_are_returned_as_plain_data(game_api):
    open_lobby(person(HOSTILE[:24]), game(lobby=CHECKERS))
    assert rows()[0]["host"] == HOSTILE[:24]  # the frontend renders it as text (S8 test on the strip)
