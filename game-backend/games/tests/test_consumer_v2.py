"""Checkers WebSocket on matchmaker v2: tickets, lobby (host, sides, Start, empty-lobby timer), seating, watchers,
full, resume, win, rematch. docs/checkers-design.md §1, docs/tech/checkers-lobby.md."""
import asyncio

import pytest
from channels.layers import channel_layers
from channels.testing import WebsocketCommunicator

from nexin_game import GameServer, MatchmakerClient
from games import checkers, consumers, nexin
from games.checkers import BLACK, EMPTY, RED


class FakeMatchmaker:
    def __init__(self):
        self.tickets, self.completed, self.calls = {}, [], []
        self.gs = None
        self.offers = {}
        self.single = False  # rematch: only one human was in the game (a bot game): the new session comes at once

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
        if path.endswith("/rematch") and self.single:
            status, created = self.gs.handle_control({"Authorization": f"Bearer {self.gs.control_token}"},
                                                     {"creator": body["proposer"]})
            new = created["session_id"]
            pid = body["proposer"]["identity_id"]
            return 201, {"session_id": new, "watcher_urls": [],
                         "tickets": {pid: f"https://game.loki-console.com/checkers?ticket={pid}-2&session_id={new}"}}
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
    fake.now = [1000.0]  # server clock (Start grace); tests move it with advance()
    gs.clock = lambda: fake.now[0]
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


def advance(mm, seconds=5.0):
    mm.now[0] += seconds


async def start(mm, host):
    """The host clicks Start after the grace; returns the host's newest state."""
    advance(mm)
    await host.send_json_to({"type": "start"})
    return await last_state(host)


async def two_players_started(mm, sid):
    a = await connect(mm.ticket("A", sid), sid)
    b = await connect(mm.ticket("B", sid), sid)
    await last_state(b)
    s = await start(mm, a)
    assert s["phase"] == "playing"
    await last_state(b)
    return a, b


def test_bad_ticket_gets_error_and_close(mm):
    sid = new_session(mm)

    async def go():
        c = await connect("forged", sid)
        assert (await c.receive_json_from())["type"] == "error"
        assert (await c.receive_output())["type"] == "websocket.close"
    run(go())


def test_second_join_stays_in_lobby_until_host_starts_third_full_watcher_read_only(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        s = await last_state(a)
        assert s["myColor"] == "black" and s["state"] == "waiting" and s["phase"] == "lobby"
        assert s["lobby"]["host"] is True and s["lobby"]["seats"]["red"] is None
        b = await connect(mm.ticket("B", sid), sid)
        s = await last_state(b)
        assert s["myColor"] == "red" and s["state"] == "waiting" and s["phase"] == "lobby"  # no auto-start
        assert s["lobby"]["host"] is False
        assert s["lobby"]["seats"]["black"] == {"name": "A", "you": False, "host": True}
        assert s["lobby"]["seats"]["red"] == {"name": "B", "you": True, "host": False}
        c = await connect(mm.ticket("C", sid), sid)
        assert (await c.receive_json_from())["message"] == "This session is full."
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        s = await last_state(w)
        assert s["role"] == "watcher" and s["phase"] == "lobby" and s["lobby"]["host"] is False
        assert s["lobby"]["seats"]["black"]["name"] == "A"
        await last_state(a)
        s = await start(mm, a)
        assert s["phase"] == "playing" and s["state"] == "in_progress" and s["lobby"] is None
        assert s["players"] == {"black": "A", "red": "B"}
        s = await last_state(w)
        assert s["phase"] == "playing" and s["myColor"] is None and s["validMoves"] == []
        await w.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})  # ignored
        assert await a.receive_nothing(timeout=0.1)
        assert mm.gs.get(sid).data["current_turn"] == "black"
        assert mm.gs.snapshot()[0]["watchers"] == 1
        for x in (a, b, w):
            await x.disconnect()
    run(go())


def test_start_refused_for_non_host_during_grace_and_second_start_is_noop(mm, monkeypatch):
    sid = new_session(mm)
    locks = []
    real_lock = mm.gs.lock_roster
    monkeypatch.setattr(mm.gs, "lock_roster", lambda s: (locks.append(s), real_lock(s)))

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        b = await connect(mm.ticket("B", sid), sid)
        await last_state(a)
        await last_state(b)
        await b.send_json_to({"type": "start"})  # not the host
        assert (await b.receive_json_from())["message"] == "Only the host can start the game."
        await a.send_json_to({"type": "start"})  # within the 3 s grace on the server clock
        assert (await a.receive_json_from())["type"] == "error"
        assert consumers.phase(mm.gs.get(sid)) == "lobby"
        advance(mm, 2.9)
        assert 0 < consumers.start_wait(mm.gs.get(sid), mm.gs.clock) < 0.2
        await a.send_json_to({"type": "start"})
        assert (await a.receive_json_from())["type"] == "error"
        s = await start(mm, a)
        assert s["phase"] == "playing"
        await a.send_json_to({"type": "start"})  # second Start: nothing happens
        await b.send_json_to({"type": "start"})
        assert await a.receive_nothing(timeout=0.1)
        assert mm.gs.get(sid).roster_locked and mm.gs.get(sid).state == "in_progress"
        await a.disconnect()
        await b.disconnect()
    run(go())
    assert locks == [sid]  # locked exactly once


def test_start_with_open_seat_gives_it_to_the_bot(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        await last_state(a)
        s = await start(mm, a)
        assert s["phase"] == "playing" and s["players"] == {"black": "A", "red": "Bot"}
        assert mm.gs.get(sid).data["bot"] == "red" and mm.gs.get(sid).roster_locked
        await a.disconnect()
    run(go())


def test_side_swap_changes_who_moves_first(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        await last_state(a)
        await a.send_json_to({"type": "side", "side": "red"})
        s = await last_state(a)
        assert s["myColor"] == "red" and s["lobby"]["seats"]["black"] is None
        b = await connect(mm.ticket("B", sid), sid)
        s = await last_state(b)
        assert s["myColor"] == "black"
        await b.send_json_to({"type": "side", "side": "red"})  # taken: ignored
        await a.send_json_to({"type": "side", "side": "red"})  # already there: ignored
        assert await b.receive_nothing(timeout=0.1)
        await last_state(a)
        s = await start(mm, a)
        assert s["myColor"] == "red" and s["validMoves"] == []
        s = await last_state(b)
        assert s["myColor"] == "black" and s["currentTurn"] == "black" and s["validMoves"]
        await a.send_json_to({"type": "side", "side": "black"})  # after Start: ignored
        assert await a.receive_nothing(timeout=0.1)
        await a.disconnect()
        await b.disconnect()
    run(go())


def test_host_passes_to_other_player_and_creator_takes_it_back(mm):
    sid = new_session(mm)  # creator "A"

    async def go():
        b = await connect(mm.ticket("B", sid), sid)
        s = await last_state(b)
        assert s["lobby"]["host"] is True and s["myColor"] == "black"
        a = await connect(mm.ticket("A", sid), sid)
        s = await last_state(a)
        assert s["lobby"]["host"] is True and s["myColor"] == "red"  # creator is host, B keeps Black
        assert (await last_state(b))["lobby"]["host"] is False
        await a.disconnect()
        s = await last_state(b)
        assert s["lobby"]["host"] is True and s["lobby"]["seats"]["red"] is None
        assert s["lobby"]["startIn"] == 3.0  # grace restarts for the new host
        await b.disconnect()
    run(go())


def test_t1_empty_lobby_waits_120s_then_abandons(mm, monkeypatch):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        await last_state(a)
        loop = asyncio.get_running_loop()
        await a.disconnect()
        await asyncio.sleep(0.05)
        handle = consumers._lobby_timers[sid]
        assert 119 < handle.when() - loop.time() <= 120  # real constant, one call_later per session
        assert mm.completed == []
        handle.cancel()
        consumers._lobby_timers.pop(sid)
    run(go())

    monkeypatch.setattr(consumers, "LOBBY_EMPTY_SECONDS", 0.3)  # scale: 0.3 s stands for 120 s

    async def rejoin():
        a = await connect(mm.ticket("A", sid), sid)
        await last_state(a)
        await a.disconnect()
        await asyncio.sleep(0.15)  # "60 s" later the host is back with a fresh ticket
        a2 = await connect(mm.ticket("A-again", sid, identity="A"), sid)
        s = await last_state(a2)
        assert s["phase"] == "lobby" and s["lobby"]["host"] is True and s["myColor"] == "black"
        assert sid not in consumers._lobby_timers
        await asyncio.sleep(0.4)
        assert mm.completed == []
        await a2.disconnect()
        await asyncio.sleep(0.45)  # "121 s" empty
        assert mm.completed == [(sid, "game abandoned")]
        assert consumers.phase(mm.gs.get(sid)) == "ended"
    run(rejoin())


def test_t1_leaving_after_start_keeps_the_session(mm, monkeypatch):
    monkeypatch.setattr(consumers, "LOBBY_EMPTY_SECONDS", 0.1)
    sid = new_session(mm)

    async def go():
        a, b = await two_players_started(mm, sid)
        await a.disconnect()
        await b.disconnect()
        await asyncio.sleep(0.25)
        assert sid not in consumers._lobby_timers
    run(go())
    assert mm.completed == [] and mm.gs.get(sid).state == "in_progress"


def test_t2_lobby_leaver_frees_seat(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        b = await connect(mm.ticket("B", sid), sid)
        await last_state(b)
        await b.disconnect()
        s = await last_state(a)
        assert s["lobby"]["seats"]["red"] is None and mm.gs.get(sid).roster == ["A"]
        c = await connect(mm.ticket("C", sid), sid)
        s = await last_state(c)
        assert s["myColor"] == "red" and s["lobby"]["seats"]["red"]["you"] is True
        s = await start(mm, a)
        assert s["players"] == {"black": "A", "red": "C"} and mm.gs.get(sid).data["bot"] is None
        await a.disconnect()
        await c.disconnect()
    run(go())


def test_t3_malformed_messages_are_ignored(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        await last_state(a)
        advance(mm)
        for msg in ({}, {"type": "side", "side": 5}, {"type": "side", "side": ["red"]}, {"type": "side"},
                    {"type": "nope"}, {"type": ["start"]}, {"type": "move", "from": "x", "to": None},
                    {"type": "move", "from": [2, 1], "to": [3, 0]}):  # move only while playing
            await a.send_json_to(msg)
        await a.send_json_to([1, 2])
        await a.send_json_to("start")
        assert await a.receive_nothing(timeout=0.1)
        st = mm.gs.get(sid).data
        assert st["phase"] == "lobby" and st["colors"] == {"A": "black"} and st["board"] == checkers.initial_board()
        await a.send_json_to({"type": "start", "x": []})  # extra keys don't matter: a valid Start
        s = await last_state(a)
        assert s["phase"] == "playing"
        for msg in ({"type": "move", "from": [2, 1, 9], "to": [3, 0]}, {"type": "move", "from": {"a": 1}, "to": [3, 0]},
                    {"type": "move", "from": [99, 99], "to": [3, 0]}):
            await a.send_json_to(msg)
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})  # the socket still works
        assert (await last_state(a))["currentTurn"] == "red"
        await a.disconnect()
    run(go())


def test_t4_no_identity_ids_on_the_wire(mm):
    sid = new_session(mm)
    mm.gs.get(sid).creator_id = "id-alice-123"
    secret_ids = ("id-alice-123", "id-bob-456", "id-watch-789")

    async def go():
        a = await connect(mm.ticket("Alice", sid, identity="id-alice-123"), sid)
        b = await connect(mm.ticket("Bob", sid, identity="id-bob-456"), sid)
        w = await connect(mm.ticket("Wat", sid, role="watcher", identity="id-watch-789"), sid)
        msgs = []

        async def drain(c):
            while not await c.receive_nothing(timeout=0.05):
                msgs.append(await c.receive_json_from())
        for c in (a, b, w):
            await drain(c)
        await b.send_json_to({"type": "side", "side": "black"})  # taken by Alice: ignored
        advance(mm)
        await a.send_json_to({"type": "start"})
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})
        await asyncio.sleep(0.1)
        for c in (a, b, w):
            await drain(c)
        assert any(m.get("phase") == "lobby" for m in msgs) and any(m.get("phase") == "playing" for m in msgs)
        text = repr(msgs)
        assert not any(i in text for i in secret_ids)
        for c in (a, b, w):
            await c.disconnect()
    run(go())


def test_resume_after_disconnect_keeps_color(mm):
    sid = new_session(mm)

    async def go():
        a, b = await two_players_started(mm, sid)
        await a.disconnect()
        a2 = await connect(mm.ticket("A-again", sid, identity="A"), sid)
        s = await last_state(a2)
        assert s["myColor"] == "black" and s["state"] == "in_progress" and s["phase"] == "playing"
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
        a, b = await two_players_started(mm, sid)
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        await last_state(a)
        _almost_won(mm.gs, sid)
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [4, 3]})  # black jumps the last red piece
        s = await last_state(w)
        assert s["result"]["reason"] == "A won" and s["state"] == "complete" and s["phase"] == "ended"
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
        new = got["A"].split("session_id=")[1]
        assert consumers.phase(mm.gs.get(new)) == "lobby"  # the rematch opens in the lobby again
        for c in (a, b, w):
            await c.disconnect()
    run(go())


def test_stalemate_reason(mm, monkeypatch):
    sid = new_session(mm)
    monkeypatch.setattr("games.consumers.game_result", lambda board, to_move: ("stalemate", None))

    async def go():
        a, b = await two_players_started(mm, sid)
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
