"""Launcher lobby, step 2 (docs/matchmaker-spec.md §13, docs/tech/launcher-lobby.md L1, F1, T1-T3, R2): launch with
a lineup, per-viewer go tickets, rematch through the lobby. Fake clock; the game's control API is faked."""
import io
import json
import socket
import threading
import time
import urllib.error
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse

import pytest
from rest_framework.test import APIClient

from api.tests.test_v2_lobby import (CASTLE, CASTLE_SCHEMA, CHECKERS, CHONK, ORIGIN, clock, game, game_api,  # noqa: F401
                                     ok, open_lobby, person, poll, post)
from api.v2 import control, lobby as lobby_views, tickets
from api.v2.registry import REGISTRY

CHECKERS_SWAP = {**CHECKERS, "rematch": "swap_teams"}


def ticket_of(url):
    return parse_qs(urlparse(url).query)["ticket"][0]


def beat(g, *snaps):
    r = g["c"].post("/api/v2/server/heartbeat", {"server_id": g["server_id"], "sessions": list(snaps)},
                    format="json")
    assert r.status_code == 200, r.content
    return r.json()


def launched(a, b, g, lobby=None):
    """Ann (Black) and Bob (Red) start a Checkers lobby: (lobby id, session id)."""
    lid = open_lobby(a, g)
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    data = ok(post(a, lid, "start"))
    assert data["state"] == "launched"
    return lid, data["session_id"]


def ticket_url(c, sid, role="player"):
    return c.post(f"/api/v2/sessions/{sid}/tickets", {"role": role}, format="json",
                  HTTP_X_FORWARDED_FOR=f"{c.ip}, 10.42.1.1")


# --------------------------------------------------------------------------------------------- go tickets
@pytest.mark.django_db
def test_go_only_in_the_viewers_own_poll(game_api):
    a, b, cy = person("Ann"), person("Bob"), person("Cy")
    g = game(lobby=CHECKERS, watchers={"max": 5})
    lid, sid = launched(a, b, g)
    ok(poll(cy, lid))
    mine, bobs, cys = ok(poll(a, lid)), ok(poll(b, lid)), ok(poll(cy, lid))
    for viewer, data in ((a, mine), (b, bobs)):
        payload = tickets.redeem(ticket_of(data["go"]), game_id=g["game_id"])
        assert payload["identity_id"] == viewer.me["identity_id"] and payload["role"] == "player"
        assert payload["session_id"] == sid and not data["watch"]
    assert ticket_of(mine["go"]) not in json.dumps(bobs) and ticket_of(bobs["go"]) not in json.dumps(mine)
    assert cys["go"] is None and cys["watch"] is True and cys["session_id"] == sid
    anon = ok(poll(APIClient(), lid))
    assert anon["go"] is None and anon["watch"] is True


@pytest.mark.django_db
def test_go_is_lazy_reused_then_reminted_when_expired_or_used(game_api, clock):
    a, b = person("Ann"), person("Bob")
    g = game(lobby=CHECKERS)
    lid, sid = launched(a, b, g)
    ids = [a.me["identity_id"], b.me["identity_id"]]
    alive = {"session_id": sid, "state": "in_progress", "roster": ids, "roster_locked": True,
             "connected_players": [], "active_players": [], "watchers": 0}
    first = ok(poll(a, lid))["go"]
    clock.t += 10
    beat(g, alive)
    assert ok(poll(a, lid))["go"] == first  # unexpired, unused: the same URL, no new ticket per poll
    clock.t += 49.5  # 59.5 s after minting: expired (within a second) and never used -> a fresh one
    beat(g, alive)
    second = ok(poll(a, lid))["go"]
    assert second != first
    tickets.redeem(ticket_of(second), game_id=g["game_id"])  # Ann connects ...
    # ... and leaves before a heartbeat saw her: her next poll gets her straight back in (Checkers 2026-12-13)
    third = ok(poll(a, lid))["go"]
    assert third not in (first, second)
    assert tickets.redeem(ticket_of(third), game_id=g["game_id"])["identity_id"] == a.me["identity_id"]
    lineup = [{"team": 0, "seat": 0, "identity_id": a.me["identity_id"], "name": "Ann"},
              {"team": 1, "seat": 0, "identity_id": b.me["identity_id"], "name": "Bob"}]
    beat(g, {"session_id": sid, "state": "in_progress", "roster": [a.me["identity_id"], b.me["identity_id"]],
             "roster_locked": True, "connected_players": [a.me["identity_id"]], "active_players": [],
             "watchers": 0, "lineup": lineup})
    assert ok(poll(a, lid))["go"] is None  # connected: nothing to hand out
    assert ok(poll(b, lid))["go"]


@pytest.mark.django_db
def test_launched_session_is_roster_locked_to_the_lineup(game_api):
    a, b, cy = person("Ann"), person("Bob"), person("Cy")
    g = game(players_max=10, schema=CASTLE_SCHEMA, lobby=CASTLE)
    lid = open_lobby(a, g, {"seats": 4})
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    sid = ok(post(a, lid, "start"))["session_id"]
    session = REGISTRY.sessions[sid]
    assert session.state == "in_progress" and session.roster_locked
    assert session.roster == [a.me["identity_id"], b.me["identity_id"]] and len(session.lineup) == 4
    assert ticket_url(cy, sid).status_code == 409  # 2 humans + 2 bots: no free seat for anyone else (T3)
    assert ticket_url(b, sid).status_code == 200  # a rostered player may always (re)enter
    row = ok(cy.get(f"/api/v2/games/{g['game_id']}"))["sessions"][0]
    assert row["actions"]["join"] is False


@pytest.mark.django_db
def test_heartbeat_after_a_matchmaker_restart_keeps_the_lineup_roster_locked(game_api):
    """R2: the registry rebuilt from the game's heartbeat keeps the lineup and refuses a 3rd player."""
    a, b, cy = person("Ann"), person("Bob"), person("Cy")
    g = game(players_max=10, schema=CASTLE_SCHEMA, lobby=CASTLE)
    lid = open_lobby(a, g, {"seats": 4})
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    sid = ok(post(a, lid, "start"))["session_id"]
    lineup = REGISTRY.sessions[sid].lineup
    REGISTRY.__init__()  # restart: everything in memory is gone
    assert g["c"].post("/api/v2/server/heartbeat", {"server_id": g["server_id"], "sessions": []},
                       format="json").status_code == 404
    from api.tests.test_v2 import register
    g["server_id"] = register(g["c"], players={"min": 1, "max": 10}, settings_schema=CASTLE_SCHEMA,
                              lobby=CASTLE).json()["server_id"]
    ids = [a.me["identity_id"], b.me["identity_id"]]
    beat(g, {"session_id": sid, "state": "in_progress", "settings": {"seats": 4}, "roster": ids,
             "roster_locked": True, "connected_players": ids, "active_players": ids, "watchers": 0,
             "lineup": lineup})
    session = REGISTRY.sessions[sid]
    assert session.roster_locked and session.lineup == lineup
    r = ticket_url(cy, sid)
    assert r.status_code == 409 and "taken" in r.json()["detail"]


# ------------------------------------------------------------------------------------- start, concurrency
@pytest.mark.django_db
def test_double_start_host_click_vs_auto_start_makes_exactly_one_session(monkeypatch):
    """L1: the host's Start and the auto-start of the sitter who fills the lobby race; one session."""
    calls = []

    def slow_create(server, *, settings, watchers_allowed, creator, lineup=None):
        calls.append(lineup)
        time.sleep(0.2)  # the control call runs outside the lock: the other thread gets in meanwhile
        return {"session_id": f"s{len(calls)}", "connect": {"path": "/", "params": {}}}

    monkeypatch.setattr(control, "create_session", slow_create)
    lay = {"teams": ["Players"], "seats": 2, "bots": "none", "auto_start_when_full": True}
    a, b = person("Ann"), person("Bob")
    g = game(lobby=lay)
    lid = open_lobby(a, g)
    ann, bob = a.me, b.me
    now = lobby_views._now()
    barrier = threading.Barrier(2)
    results = []

    def host_start():
        barrier.wait()
        try:
            token = REGISTRY.lobby_start(lid, ann, now)
        except Exception as e:  # noqa: BLE001
            results.append(("start", e))
            return
        results.append(("start", lobby_views._launch(lid, token, now)))

    def sit_fills():
        barrier.wait()
        try:
            _, token = REGISTRY.lobby_sit(lid, bob, 0, 1, now)
        except Exception as e:  # noqa: BLE001
            results.append(("sit", e))
            return
        if token:
            results.append(("sit", lobby_views._launch(lid, token, now)))

    threads = [threading.Thread(target=f) for f in (host_start, sit_fills)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert len(calls) == 1
    assert REGISTRY.lobbies[lid].state == "launched"
    assert len([s for s in REGISTRY.sessions.values() if s.game_id == g["game_id"]]) == 1


@pytest.mark.parametrize("failure", ["timeout", "500"])
@pytest.mark.django_db
def test_control_timeout_or_500_reopens_the_lobby(monkeypatch, failure):
    seen = {}

    def urlopen(req, timeout):
        seen["timeout"] = timeout
        if failure == "timeout":
            raise socket.timeout("timed out")
        raise urllib.error.HTTPError(req.full_url, 500, "boom", {}, io.BytesIO(b"secret upstream text"))

    monkeypatch.setattr(control.urllib.request, "urlopen", urlopen)
    a = person("Ann")
    lid = open_lobby(a, game(lobby=CHECKERS))
    r = post(a, lid, "start")
    assert seen["timeout"] == 5 and control.TIMEOUT == 5
    assert r.status_code == 503 and r.json()["detail"] == "Couldn't start, try again."
    data = ok(poll(a, lid))
    assert data["state"] == "open" and data["message"] == "Couldn't start, try again."
    assert "upstream" not in json.dumps(data)


def test_control_call_carries_the_lineup(monkeypatch):
    sent = {}

    class Resp(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def urlopen(req, timeout):
        sent.update(json.loads(req.data))
        return Resp(b'{"session_id": "x", "connect": {"path": "/"}}')

    monkeypatch.setattr(control.urllib.request, "urlopen", urlopen)
    lineup = [{"team": 0, "seat": 0, "identity_id": "alias-a", "name": "Ann"}, {"team": 1, "seat": 0, "bot": True}]
    server = SimpleNamespace(control_url="http://g/internal/", control_token="t" * 32)
    control.create_session(server, settings={}, watchers_allowed=True,
                           creator={"identity_id": "alias-a", "name": "Ann"}, lineup=lineup)
    assert sent["lineup"] == lineup


# ---------------------------------------------------------------------------------------------- rematch
def _finish(g, sid):
    r = g["c"].post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "Ann won"}, format="json")
    assert r.status_code == 204


def _propose(g, sid, who):
    return g["c"].post(f"/api/v2/server/sessions/{sid}/rematch",
                       {"proposer": {"identity_id": who.me["identity_id"], "name": who.me["name"]}}, format="json")


def _accept(g, offer, who):
    return g["c"].post(f"/api/v2/server/rematch/{offer['offer_id']}/accept",
                       {"identity": {"identity_id": who.me["identity_id"], "name": who.me["name"]}}, format="json")


def _grid(data):
    return [[(s["name"], s["bot"]) for s in team] for team in data["seats"]]


@pytest.mark.django_db
def test_rematch_goes_to_a_lobby_then_launches_when_all_accepted_checkers_swaps(game_api):
    a, b = person("Ann"), person("Bob")
    g = game(lobby=CHECKERS_SWAP)
    _, sid = launched(a, b, g)
    _finish(g, sid)
    offer = ok(_propose(g, sid, a), 201)
    assert offer["lobby_url"] == f"{ORIGIN}/join/{offer['lobby_id']}" and len(game_api["calls"]) == 1
    data = ok(poll(a, offer["lobby_id"]))
    assert _grid(data) == [[("Bob", False)], [("Ann", False)]]  # colours swapped, Bob's seat kept for him
    r = _accept(g, offer, b)  # the last previous player: the roster is full, it launches at once
    body = ok(r, 201)
    assert game_api["calls"][1]["lineup"] == [
        {"team": 0, "seat": 0, "identity_id": b.me["identity_id"], "name": "Bob"},
        {"team": 1, "seat": 0, "identity_id": a.me["identity_id"], "name": "Ann"}]
    assert set(body["tickets"]) == {b.me["identity_id"]}
    go = ok(poll(a, offer["lobby_id"]))["go"]  # Ann, on the lobby page, gets hers from her own poll
    assert tickets.redeem(ticket_of(go), game_id=g["game_id"])["session_id"] == body["session_id"]


@pytest.mark.django_db
def test_rematch_against_a_bot_launches_directly_with_sides_swapped(game_api):
    a = person("Ann")
    g = game(lobby=CHECKERS_SWAP)
    lid = open_lobby(a, g)
    sid = ok(post(a, lid, "start"))["session_id"]
    _finish(g, sid)
    body = ok(_propose(g, sid, a), 201)
    assert set(body["tickets"]) == {a.me["identity_id"]}
    assert game_api["calls"][1]["lineup"] == [{"team": 0, "seat": 0, "bot": True},
                                              {"team": 1, "seat": 0, "identity_id": a.me["identity_id"],
                                               "name": "Ann"}]


@pytest.mark.django_db
def test_rematch_seat_grid_keeps_every_seat_and_host_starts(game_api, clock):
    a, b = person("Ann"), person("Bob")
    g = game(players_max=10, lobby=CHONK)
    lid = open_lobby(a, g)
    ok(post(b, lid, "sit", {"team": 1, "seat": 2}))
    ok(post(a, lid, "bot", {"team": 0, "seat": 1, "on": True}))
    ok(post(a, lid, "bot", {"team": 1, "seat": 0, "on": True}))
    first = ok(post(a, lid, "start"))
    _finish(g, first["session_id"])
    offer = ok(_propose(g, first["session_id"], a), 201)
    new = offer["lobby_id"]
    ok(poll(a, new))  # Ann is on the lobby page
    data = ok(poll(b, new))
    expected = [[("Ann", False), ("Bot", True)] + [(None, False)] * 3,
                [("Bot", True), (None, False), ("Bob", False)] + [(None, False)] * 2]
    assert _grid(data) == expected
    clock.t += 3  # past the host's start grace
    ok(post(a, new, "start"))
    assert game_api["calls"][-1]["lineup"] == game_api["calls"][0]["lineup"]


@pytest.mark.django_db
def test_rematch_seat_kept_only_60s_for_a_previous_player(game_api, clock):
    a, b = person("Ann"), person("Bob")
    g = game(lobby=CHECKERS)
    _, sid = launched(a, b, g)
    _finish(g, sid)
    offer = ok(_propose(g, sid, a), 201)
    for _ in range(4):  # Ann waits; Bob never comes
        clock.t += 15
        beat(g)  # keeps the server alive (the finished session is gone)
        data = ok(poll(a, offer["lobby_id"]))
    assert _grid(data) == [[("Ann", False)], [(None, False)]]


@pytest.mark.django_db
def test_non_roster_locked_rematch_starts_at_once_and_others_follow(game_api):
    a, b = person("Ann"), person("Bob")
    g = game(players_max=4, lobby={"teams": ["Players"], "seats": 4}, roster_locked=False)
    r = a.post(f"/api/v2/games/{g['game_id']}/sessions", {}, format="json", HTTP_X_FORWARDED_FOR=f"{a.ip}, 10.0.0.1")
    sid = ok(r, 201)["session_id"]  # non-roster-locked: no lobby, plays at once
    ids = [a.me["identity_id"], b.me["identity_id"]]
    beat(g, {"session_id": sid, "state": "in_progress", "roster": ids, "roster_locked": False,
             "connected_players": ids, "active_players": ids, "watchers": 0})
    _finish(g, sid)
    body = ok(_propose(g, sid, a), 201)  # two players, but no waiting for Bob
    assert set(body["tickets"]) == {a.me["identity_id"]} and "lobby_id" not in body
    late = ok(_accept(g, {"offer_id": REGISTRY.offers and next(iter(REGISTRY.offers))}, b))
    assert set(late["tickets"]) == {b.me["identity_id"]} and late["session_id"] == body["session_id"]


@pytest.mark.django_db
def test_player_who_left_before_a_heartbeat_can_rejoin_their_seat_at_once(game_api, settings):
    """Checkers 2026-12-13: the host left their game and for 60 s could only Watch (their own used ticket still held
    the seat). Their own hold must let them straight back in."""
    settings.NEXIN_REQUIRE_LOBBY = False  # the pre-lobby create path (draining releases / kill switch)
    a, b = person("Ann"), person("Bob")
    g = game(players_max=2, watchers={"max": 5})
    r = a.post(f"/api/v2/games/{g['game_id']}/sessions", {}, format="json", HTTP_X_FORWARDED_FOR=f"{a.ip}, 10.0.0.1")
    body = ok(r, 201)
    tickets.redeem(ticket_of(body["url"]), game_id=g["game_id"])  # Ann connected, then closed the tab
    beat(g, {"session_id": body["session_id"], "state": "waiting", "roster": [], "roster_locked": False,
             "connected_players": [], "active_players": [], "watchers": 0})
    rows = ok(a.get(f"/api/v2/games/{g['game_id']}"))["sessions"]
    assert rows[0]["actions"]["join"] is True
    assert ticket_url(a, body["session_id"]).status_code == 200
    assert ok(b.get(f"/api/v2/games/{g['game_id']}"))["sessions"][0]["actions"]["join"] is True  # 1 of 2 seats held
