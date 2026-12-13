"""Checkers WebSocket on matchmaker v2, launched from the launcher lobby's lineup (docs/matchmaker-spec.md §13 step 5):
colours and the bot from the lineup, "Starting..." until the rostered humans are here, no-show abandon, no in-game
lobby, tickets, watchers, resume, win, rematch (sides swapped / launcher lobby)."""
import asyncio
import importlib.util
import pathlib

import pytest
from channels.layers import channel_layers
from channels.testing import WebsocketCommunicator

from nexin_game import MatchmakerClient
from games import checkers, consumers, nexin
from games.checkers import BLACK, EMPTY, RED

LOBBY_URL = "https://matchmaker.loki-console.com/join/0b6a1f2e-0000-4000-8000-000000000001"


def lineup(black="A", red="B"):
    """The launcher lobby's lineup: team 0 = Black, team 1 = Red; None = the bot on that side."""
    out = []
    for team, who in enumerate((black, red)):
        out.append({"team": team, "seat": 0, "bot": True} if who is None
                   else {"team": team, "seat": 0, "identity_id": who, "name": who})
    return out


def swapped(old):
    """What the matchmaker's rematch does for `rematch: swap_teams` (api/v2/layouts.rematch_seats)."""
    return [{**e, "team": 1 - e["team"]} for e in old]


class FakeMatchmaker:
    def __init__(self):
        self.tickets, self.completed, self.calls, self.registered = {}, [], [], []
        self.gs = None
        self.single = False  # rematch: only one human was in the game (a bot game): the new session comes at once

    def _create(self, old_sid, creator):
        status, created = self.gs.handle_control({"Authorization": f"Bearer {self.gs.control_token}"},
                                                 {"creator": creator, "lineup": swapped(self.gs.get(old_sid).lineup)})
        assert status == 201, created
        return created["session_id"]

    def __call__(self, method, url, body, headers):
        path = url.split("/api/v2/", 1)[1]
        self.calls.append(path)
        if path == "auth/app-token/":
            return 200, {"access": "t", "expires_in": 300}
        if path == "server/register":
            self.registered.append(body)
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
            old = path.split("/")[2]
            self.rematch_of = old
            if self.single:  # one human: launched at once with the old lineup, sides swapped
                new = self._create(old, body["proposer"])
                pid = body["proposer"]["identity_id"]
                return 201, {"session_id": new, "watcher_urls": [],
                             "tickets": {pid: f"https://game.loki-console.com/checkers?ticket={pid}-2&session_id={new}"}}
            return 201, {"offer_id": "o1", "expires_at": 9e9, "lobby_id": "l1", "lobby_url": LOBBY_URL}
        if path.endswith("/accept"):
            # everyone accepted: the matchmaker launches the rematch lobby at once (sides swapped); the accepter gets
            # a ticket here, the proposer through their lobby poll
            new = self._create(self.rematch_of, {"identity_id": "A"})
            wid = body["identity"]["identity_id"]
            return 201, {"session_id": new,
                         "tickets": {wid: f"https://game.loki-console.com/checkers?ticket={wid}-2&session_id={new}"},
                         "watcher_urls": ["https://game.loki-console.com/checkers?ticket=w-2"]}
        return 404, {}

    def ticket(self, key, session_id, role="player", identity=None):
        self.tickets[key] = {"identity_id": identity or key, "name": "ticket-" + key, "kind": "alias",
                             "session_id": session_id, "role": role, "settings": {}, "watchers_allowed": True}
        return key


@pytest.fixture
def mm():
    channel_layers.backends = {}
    fake = FakeMatchmaker()
    gs = nexin.build(MatchmakerClient("http://mm", "app", "secret", transport=fake))
    fake.gs = gs
    fake.now = [1000.0]  # server clock; tests move it with advance()
    gs.clock = lambda: fake.now[0]
    nexin.set_for_tests(gs)
    consumers._starting_timers.clear()
    yield fake
    consumers._starting_timers.clear()
    nexin.set_for_tests(None)


def new_session(mm, black="A", red="B"):
    status, body = mm.gs.handle_control({"Authorization": f"Bearer {mm.gs.control_token}"},
                                        {"creator": {"identity_id": black or red, "name": black or red},
                                         "lineup": lineup(black, red)})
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


async def next_redirect(c):
    msg = await c.receive_json_from(timeout=2)
    while msg["type"] != "redirect":
        msg = await c.receive_json_from(timeout=2)
    return msg["url"]


def run(coro):
    asyncio.run(coro)


def advance(mm, seconds=5.0):
    mm.now[0] += seconds


async def two_players_started(mm, sid):
    """A (Black) and B (Red) both connect: the game plays at once."""
    a = await connect(mm.ticket("A", sid), sid)
    b = await connect(mm.ticket("B", sid), sid)
    s = await last_state(b)
    assert s["phase"] == "playing"
    await last_state(a)
    return a, b


def test_registers_the_launcher_lobby_layout(mm):
    mm.gs.register()
    body = mm.registered[-1]
    assert body["lobby"] == {"teams": ["Black", "Red"], "seats": 2, "bots": "fill_on_start", "bots_max": 1,
                             "rematch": "swap_teams"}
    assert body["roster_locked"] is True and body["players"] == {"min": 2, "max": 2}


def _matchmaker_layouts():
    """The matchmaker's own validator (api/v2/layouts.py) when the repo is checked out next to us."""
    path = pathlib.Path(__file__).resolve().parents[3] / "matchmaker-backend" / "api" / "v2" / "layouts.py"
    if not path.exists():
        pytest.skip("matchmaker-backend not in this checkout (container run)")
    spec = importlib.util.spec_from_file_location("mm_layouts", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_the_matchmaker_accepts_the_layout_and_swaps_sides_on_rematch():
    mod = _matchmaker_layouts()
    layout = mod.resolve(mod.validate_layout(nexin.LOBBY, schema=[], players_max=2), None, {}, 2)
    assert layout["per_team"] == [1, 1]
    seats = mod.rematch_seats(lineup("A", None), layout)
    assert {e.get("identity_id", "bot"): e["team"] for e in seats} == {"A": 1, "bot": 0}


def test_no_session_without_a_lineup_and_bad_lineups_refused(mm):
    auth = {"Authorization": f"Bearer {mm.gs.control_token}"}
    status, body = mm.gs.handle_control(auth, {"creator": {"identity_id": "A"}})
    assert status == 409 and "launcher lobby" in body["reason"]
    for bad in (lineup(None, None), lineup("A", "A"), [{"team": 2, "seat": 0, "identity_id": "A", "name": "A"}],
                [{"team": 0, "seat": 1, "identity_id": "A", "name": "A"}],
                [{"team": 0, "seat": 0, "identity_id": "A", "name": "A", "color": "red"}]):
        status, _ = mm.gs.handle_control(auth, {"creator": {"identity_id": "A"}, "lineup": bad})
        assert status == 400, bad
    assert mm.gs.sessions == {}


def test_bad_ticket_gets_error_and_close(mm):
    sid = new_session(mm)

    async def go():
        c = await connect("forged", sid)
        assert (await c.receive_json_from())["type"] == "error"
        assert (await c.receive_output())["type"] == "websocket.close"
    run(go())


def test_two_humans_from_the_lineup_starting_until_both_here(mm):
    sid = new_session(mm, black="B", red="A")  # sides come from the lineup, not from who arrives first

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        s = await last_state(a)
        assert s["phase"] == "starting" and s["state"] == "in_progress" and s["myColor"] == "red"
        assert s["validMoves"] == [] and "lobby" not in s
        assert s["players"] == {"black": "B", "red": "A"}  # the lineup's names, never the ticket's
        b = await connect(mm.ticket("B", sid), sid)
        s = await last_state(b)
        assert s["phase"] == "playing" and s["myColor"] == "black" and s["validMoves"]
        assert (await last_state(a))["phase"] == "playing"
        assert sid not in consumers._starting_timers
        c = await connect(mm.ticket("C", sid), sid)  # a valid ticket, but not in the lineup (T3)
        assert (await c.receive_json_from())["message"] == "You're not in this game's lineup."
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        s = await last_state(w)
        assert s["role"] == "watcher" and s["phase"] == "playing" and s["myColor"] is None and s["validMoves"] == []
        await last_state(b)  # the watcher count changed
        await w.send_json_to({"type": "move", "from": [5, 0], "to": [4, 1]})  # ignored
        assert await b.receive_nothing(timeout=0.1)
        await b.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})
        assert (await last_state(a))["currentTurn"] == "red"
        assert mm.gs.snapshot()[0]["watchers"] == 1
        for x in (a, b, w):
            await x.disconnect()
    run(go())


def test_starting_refuses_moves_and_plays_after_the_wait_without_the_no_show(mm, monkeypatch):
    monkeypatch.setattr(consumers, "STARTING_SECONDS", 0.15)
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        assert (await last_state(a))["phase"] == "starting"
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})  # no moves while starting
        await asyncio.sleep(0.05)
        assert mm.gs.get(sid).data["ply"] == 0
        s = await last_state(a)  # the timer fires: B never came, A plays anyway
        assert s["phase"] == "playing" and s["players"] == {"black": "A", "red": "B"} and s["validMoves"]
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})
        assert (await last_state(a))["currentTurn"] == "red"
        b = await connect(mm.ticket("B", sid), sid)  # B arrives late and takes Red
        s = await last_state(b)
        assert s["myColor"] == "red" and s["phase"] == "playing" and s["validMoves"]
        await a.disconnect()
        await b.disconnect()
    run(go())


def test_timer_with_nobody_connected_waits_for_the_next_arrival(mm, monkeypatch):
    monkeypatch.setattr(consumers, "STARTING_SECONDS", 0.3)
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        await a.disconnect()
        await asyncio.sleep(0.45)
        assert sid not in consumers._starting_timers and mm.gs.get(sid).data["start_waited"]
        assert consumers.phase(mm.gs.get(sid)) == "starting"  # never a game with nobody in it
        a2 = await connect(mm.ticket("A2", sid, identity="A"), sid)
        assert (await last_state(a2))["phase"] == "playing"
        await a2.disconnect()
    run(go())


def test_no_show_abandons_the_session(mm, monkeypatch):
    sent = []
    monkeypatch.setattr(consumers, "broadcast_sync", lambda sid: sent.append(sid))
    sid = new_session(mm, black=None, red="A")  # a bot game nobody opened: the bot never plays alone
    mm.gs.tick()
    assert mm.completed == []
    advance(mm, 61)
    mm.gs.tick()
    assert mm.completed == [(sid, "game abandoned")] and sent == [sid]
    assert consumers.phase(mm.gs.get(sid)) == "ended" and mm.gs.get(sid).data["ply"] == 0


def test_lobby_messages_are_gone_and_malformed_messages_ignored(mm):
    sid = new_session(mm)

    async def go():
        a, b = await two_players_started(mm, sid)
        for msg in ({}, {"type": "side", "side": "red"}, {"type": "start"}, {"type": "nope"}, {"type": ["start"]},
                    {"type": "move", "from": "x", "to": None}, {"type": "move", "from": [2, 1, 9], "to": [3, 0]},
                    {"type": "move", "from": {"a": 1}, "to": [3, 0]}, {"type": "move", "from": [99, 99], "to": [3, 0]}):
            await a.send_json_to(msg)
        await a.send_json_to([1, 2])
        await a.send_json_to("start")
        assert await a.receive_nothing(timeout=0.1)
        st = mm.gs.get(sid).data
        assert st["colors"] == {"A": "black", "B": "red"} and st["board"] == checkers.initial_board()
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})  # the socket still works
        assert (await last_state(a))["currentTurn"] == "red"
        await a.disconnect()
        await b.disconnect()
    run(go())


def test_t4_no_identity_ids_on_the_wire(mm):
    secret_ids = ("id-alice-123", "id-bob-456", "id-watch-789")
    status, body = mm.gs.handle_control(
        {"Authorization": f"Bearer {mm.gs.control_token}"},
        {"creator": {"identity_id": "id-alice-123"},
         "lineup": [{"team": 0, "seat": 0, "identity_id": "id-alice-123", "name": "Alice"},
                    {"team": 1, "seat": 0, "identity_id": "id-bob-456", "name": "Bob"}]})
    sid = body["session_id"]

    async def go():
        a = await connect(mm.ticket("Alice", sid, identity="id-alice-123"), sid)
        w = await connect(mm.ticket("Wat", sid, role="watcher", identity="id-watch-789"), sid)
        msgs = []

        async def drain(c):
            while not await c.receive_nothing(timeout=0.05):
                msgs.append(await c.receive_json_from())
        for c in (a, w):
            await drain(c)
        b = await connect(mm.ticket("Bob", sid, identity="id-bob-456"), sid)
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})
        await asyncio.sleep(0.1)
        for c in (a, b, w):
            await drain(c)
        assert any(m.get("phase") == "starting" for m in msgs) and any(m.get("phase") == "playing" for m in msgs)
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


def test_win_then_rematch_proposer_waits_in_the_launcher_lobby_and_accept_swaps_colours(mm):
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
        assert await next_redirect(a) == LOBBY_URL  # the proposer waits in the rematch's launcher lobby
        s = await last_state(b)
        assert s["rematch"]["from"] == "A" and s["rematch"]["mine"] is False
        await b.send_json_to({"type": "rematch_accept"})
        got_b, got_w = await next_redirect(b), await next_redirect(w)
        assert "ticket=B-2" in got_b and "ticket=w-2" in got_w
        new = got_b.split("session_id=")[1]
        st = mm.gs.get(new).data
        assert st["colors"] == {"A": "red", "B": "black"} and st["bot"] is None  # sides swapped
        assert consumers.phase(mm.gs.get(new)) == "starting"  # no lobby in the game: straight to Starting...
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
    r = client.post("/internal/sessions", data={"creator": {"identity_id": "A"}, "lineup": lineup("A", None)},
                    content_type="application/json", HTTP_AUTHORIZATION=f"Bearer {gs.control_token}")
    assert r.status_code == 201 and r.json()["connect"]["path"] == "/checkers"
    nexin.set_for_tests(None)


def test_ping_is_answered_with_its_t_for_players_and_watchers(mm):
    """Owner 2026-12-13: ping next to the framerate in every game (fpsMeter.ts watchPing)."""
    sid = new_session(mm)

    async def go():
        a, b = await two_players_started(mm, sid)
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        await last_state(w)
        for c, t in ((a, 7), (w, 8)):
            await c.send_json_to({"type": "ping", "t": t})
            msg = await c.receive_json_from(timeout=2)
            while msg["type"] == "state":  # the watcher joining re-sends the board
                msg = await c.receive_json_from(timeout=2)
            assert msg == {"type": "pong", "t": t}
        while not await a.receive_nothing(timeout=0.1):  # drain any late state
            await a.receive_json_from(timeout=2)
        await a.send_json_to({"type": "ping", "t": "x"})  # not a ping id: no answer
        assert await a.receive_nothing(timeout=0.2)
        for c in (a, b, w):
            await c.disconnect()
    run(go())
