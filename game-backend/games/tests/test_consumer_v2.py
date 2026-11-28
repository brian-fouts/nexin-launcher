"""Checkers WebSocket on matchmaker v2: tickets, seating, watchers, full, resume, abandon, win, rematch."""
import asyncio

import pytest
from channels.layers import channel_layers
from channels.testing import WebsocketCommunicator

from nexin_game import GameServer, MatchmakerClient
from games import checkers, nexin
from games.checkers import BLACK, EMPTY, RED


class FakeMatchmaker:
    def __init__(self):
        self.tickets, self.completed, self.calls = {}, [], []
        self.gs = None
        self.offers = {}

    def __call__(self, method, url, body, headers):
        path = url.split("/api/v2/", 1)[1]
        self.calls.append(path)
        if path == "auth/app-token/":
            return 200, {"access": "t", "expires_in": 300}
        if path == "server/register":
            return 201, {"server_id": "srv"}
        if path == "server/heartbeat":
            return 200, {"close": []}
        if path == "tickets/validate":
            t = self.tickets.pop(body["ticket"], None)
            return (200, t) if t else (401, {"detail": "Ticket already used."})
        if path.endswith("/complete"):
            self.completed.append((path.split("/")[2], body["reason"]))
            return 204, {}
        if path.endswith("/rematch"):
            self.offers["o1"] = {"accepted": [body["proposer"]["identity_id"]]}
            return 201, {"offer_id": "o1", "expires_at": 9e9}
        if path.endswith("/accept"):
            # like the real matchmaker: create the new session through the game's control endpoint
            status, created = self.gs.handle_control({"Authorization": f"Bearer {self.gs.control_token}"},
                                                     {"creator": {"identity_id": "A"}})
            new = created["session_id"]
            return 201, {"session_id": new,
                         "tickets": {i: f"https://game.loki-console.com/checkers?ticket={i}-2&session_id={new}"
                                     for i in ("A", body["identity"]["identity_id"])},
                         "watcher_urls": ["https://game.loki-console.com/checkers?ticket=w-2"]}
        return 404, {}

    def ticket(self, key, session_id, role="player", identity=None):
        self.tickets[key] = {"identity_id": identity or key, "name": key, "kind": "alias", "session_id": session_id,
                             "role": role, "settings": {}, "watchers_allowed": True}
        return key


@pytest.fixture
def mm():
    channel_layers.backends = {}
    fake = FakeMatchmaker()
    gs = nexin.build(MatchmakerClient("http://mm", "app", "secret", transport=fake))
    fake.gs = gs
    nexin.set_for_tests(gs)
    yield fake
    nexin.set_for_tests(None)


def new_session(mm):
    status, body = mm.gs.handle_control({"Authorization": f"Bearer {mm.gs.control_token}"},
                                        {"creator": {"identity_id": "A", "name": "A"}})
    assert status == 201 and body["connect"]["path"] == "/checkers"
    return body["session_id"]


async def connect(ticket, session_id):
    from config.asgi import application
    c = WebsocketCommunicator(application, f"/ws/checkers/?ticket={ticket}&session_id={session_id}",
                              headers=[(b"origin", b"https://game.loki-console.com")])
    ok, _ = await c.connect()
    assert ok
    return c


async def last_state(c):
    """Drain messages; return the newest state."""
    msg = await c.receive_json_from(timeout=2)
    while not await c.receive_nothing(timeout=0.05):
        msg = await c.receive_json_from(timeout=2)
    return msg


def run(coro):
    asyncio.run(coro)


def test_bad_ticket_gets_error_and_close(mm):
    sid = new_session(mm)

    async def go():
        c = await connect("forged", sid)
        assert (await c.receive_json_from())["type"] == "error"
        assert (await c.receive_output())["type"] == "websocket.close"
    run(go())


def test_two_players_start_third_full_watcher_read_only(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        s = await last_state(a)
        assert s["myColor"] == "black" and s["state"] == "waiting"
        b = await connect(mm.ticket("B", sid), sid)
        s = await last_state(b)
        assert s["myColor"] == "red" and s["state"] == "in_progress"
        assert s["players"] == {"black": "A", "red": "B"}
        c = await connect(mm.ticket("C", sid), sid)
        assert (await c.receive_json_from())["message"] == "This session is full."
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        s = await last_state(w)
        assert s["role"] == "watcher" and s["myColor"] is None and s["validMoves"] == []
        await w.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})  # ignored
        await last_state(a)
        assert mm.gs.get(sid).data["current_turn"] == "black"
        assert mm.gs.snapshot()[0]["watchers"] == 1
        for x in (a, b, w):
            await x.disconnect()
    run(go())


def test_first_player_leaves_before_start_abandons(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        await last_state(a)
        await a.disconnect()
    run(go())
    assert mm.completed == [(sid, "game abandoned")]


def test_resume_after_disconnect_keeps_color(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        b = await connect(mm.ticket("B", sid), sid)
        await last_state(a)
        await a.disconnect()
        a2 = await connect(mm.ticket("A-again", sid, identity="A"), sid)
        s = await last_state(a2)
        assert s["myColor"] == "black" and s["state"] == "in_progress"
        await a2.disconnect()
        await b.disconnect()
    run(go())
    assert mm.completed == []  # started games use the matchmaker's 15-min rule


def _almost_won(gs, sid):
    board = [[EMPTY] * 8 for _ in range(8)]
    board[2][1] = BLACK
    board[3][2] = RED
    st = gs.get(sid).data
    st["board"], st["current_turn"] = board, "black"


def test_win_reports_reason_then_rematch_redirects_everyone(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        b = await connect(mm.ticket("B", sid), sid)
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        await last_state(a)
        _almost_won(mm.gs, sid)
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [4, 3]})  # black jumps the last red piece
        s = await last_state(w)
        assert s["result"]["reason"] == "A won" and s["state"] == "complete"
        assert mm.completed == [(sid, "A won")]
        await a.send_json_to({"type": "rematch"})
        s = await last_state(b)
        assert s["rematch"]["from"] == "A" and s["rematch"]["mine"] is False
        await b.send_json_to({"type": "rematch_accept"})
        got = {}
        for name, c in (("A", a), ("B", b), ("W", w)):
            msg = await c.receive_json_from(timeout=2)
            while msg["type"] != "redirect":
                msg = await c.receive_json_from(timeout=2)
            got[name] = msg["url"]
        assert "ticket=A-2" in got["A"] and "ticket=B-2" in got["B"] and "ticket=w-2" in got["W"]
        for c in (a, b, w):
            await c.disconnect()
    run(go())


def test_stalemate_reason(mm, monkeypatch):
    sid = new_session(mm)
    monkeypatch.setattr("games.consumers.game_result", lambda board, to_move: ("stalemate", None))

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        b = await connect(mm.ticket("B", sid), sid)
        await last_state(a)
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})
        assert (await last_state(b))["result"]["reason"] == "stalemate"
        await a.disconnect()
        await b.disconnect()
    run(go())


def test_control_endpoint_requires_token(client):
    nexin.set_for_tests(nexin.build(MatchmakerClient("http://mm", "a", "s", transport=FakeMatchmaker())))
    r = client.post("/internal/sessions", data={}, content_type="application/json")
    assert r.status_code == 401
    gs = nexin.get()
    r = client.post("/internal/sessions", data={"creator": {"identity_id": "A"}}, content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {gs.control_token}")
    assert r.status_code == 201 and r.json()["connect"]["path"] == "/checkers"
    nexin.set_for_tests(None)
