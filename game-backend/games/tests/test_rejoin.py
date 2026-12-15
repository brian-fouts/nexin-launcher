"""Rejoin a fixed-roster game as the same person (docs/matchmaker-spec.md §15 step 7, docs/tech/rejoin.md state-restore
standard items 1-8 and P4) for Checkers: the real ASGI app and SDK GameServer (fake matchmaker transport), a fake
clock; the only waits are the WebSocket test client's."""
import asyncio
import json
import time

import pytest
from channels.layers import channel_layers
from channels.testing import WebsocketCommunicator

from nexin_game import MatchmakerClient
from nexin_game import server as sdk_server
from games import consumers, nexin

from .test_consumer_v2 import FakeMatchmaker, last_state, new_session

SNAPSHOT_BYTES = 16 * 1024  # P4
SNAPSHOT_MS = 2.0


class ClosingMatchmaker(FakeMatchmaker):
    """`close`: sessions the next heartbeat ends (the matchmaker's 15-minute rule)."""

    def __init__(self):
        super().__init__()
        self.close = []

    def __call__(self, method, url, body, headers):
        if url.endswith("/server/heartbeat"):
            close, self.close = self.close, []
            return 200, {"close": close}
        return super().__call__(method, url, body, headers)


@pytest.fixture
def mm():
    channel_layers.backends = {}
    fake = ClosingMatchmaker()
    gs = nexin.build(MatchmakerClient("http://mm", "app", "secret", transport=fake))
    fake.gs = gs
    fake.now = [1000.0]
    gs.clock = lambda: fake.now[0]
    nexin.set_for_tests(gs)
    consumers._starting_timers.clear()
    yield fake
    consumers._starting_timers.clear()
    nexin.set_for_tests(None)


async def connect(ticket, sid):
    from config.asgi import application
    c = WebsocketCommunicator(application, f"/ws/checkers/?ticket={ticket}&session_id={sid}",
                              headers=[(b"origin", b"https://game.loki-console.com")])
    ok, _ = await c.connect()
    assert ok
    return c


async def until_playing(c):
    while True:
        s = await last_state(c)
        if s["phase"] == "playing":
            return s


async def started(mm, sid):
    """Standard item 1: A (Black) and B (Red) play 3 hops: a board that isn't the opening one, Red to move."""
    a = await connect(mm.ticket("a1", sid, identity="A"), sid)
    b = await connect(mm.ticket("b1", sid, identity="B"), sid)
    sa, sb = await until_playing(a), await until_playing(b)
    for _ in range(3):
        s, sock = (sa, a) if sa["currentTurn"] == "black" else (sb, b)
        mv = s["validMoves"][0]
        await sock.send_json_to({"type": "move", "from": mv["from"], "to": mv["to"]})
        sa, sb = await last_state(a), await last_state(b)
    assert sa["currentTurn"] == "red" and sa["phase"] == "playing" and sa["board"] == sb["board"]
    return a, b, sa, sb


def test_reload_restores_colour_board_and_host(mm):
    """Items 2-5: same colour, board, turn and host (creator); A's first message is the full state; B's view is
    unchanged."""
    sid = new_session(mm)

    async def go():
        a, b, a_before, b_before = await started(mm, sid)
        session = mm.gs.get(sid)
        data_before = json.dumps(session.data["board"])
        await a.disconnect()
        assert "A" not in session.connected_players() and session.roster == ["A", "B"]
        assert (await last_state(b))["board"] == b_before["board"]
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        first = await a2.receive_json_from(timeout=2)
        assert first["type"] == "state"
        for k in ("myColor", "board", "currentTurn", "players", "phase", "state", "mustContinue", "role", "me"):
            assert first[k] == a_before[k], k
        assert json.dumps(session.data["board"]) == data_before and session.creator_id == "A"
        assert session.data["colors"] == {"A": "black", "B": "red"} and sorted(session.connected_players()) == ["A", "B"]
        b_now = await last_state(b)
        assert {k: v for k, v in b_now.items()} == b_before  # B: nothing changed (Checkers shows no connected flag)
        # and A plays on as Black: Red moves, then A's moves come only to A
        await b.send_json_to({"type": "move", "from": b_now["validMoves"][0]["from"], "to": b_now["validMoves"][0]["to"]})
        s = await last_state(a2)
        assert s["currentTurn"] == "black" and s["validMoves"]
        for x in (a2, b):
            await x.disconnect()
    asyncio.run(go())
    assert mm.completed == []


def test_away_below_the_15_minutes_keeps_the_seat(mm):
    """Items 3-5 with time passing: 14 minutes away, heartbeats running: the session lives, A is Black again."""
    sid = new_session(mm)

    async def go():
        a, b, a_before, _ = await started(mm, sid)
        await a.disconnect()
        mm.now[0] += 14 * 60
        mm.gs.tick()
        assert mm.gs.get(sid).state == "in_progress"
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        s = await last_state(a2)
        assert s["myColor"] == "black" and s["board"] == a_before["board"] and s["phase"] == "playing"
        for x in (a2, b):
            await x.disconnect()
    asyncio.run(go())


def test_moves_go_only_to_the_player_whose_turn_it_is(mm):
    """Item 6: Checkers has no hidden information; what is A's alone (the legal moves on A's turn) reaches only A's
    sockets, before and after a rejoin; B and watchers get none."""
    sid = new_session(mm)

    async def go():
        a, b, _, b_state = await started(mm, sid)
        w = await connect(mm.ticket("w1", sid, role="watcher", identity="W"), sid)
        await a.disconnect()
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        await last_state(a2)
        mv = (await last_state(b))["validMoves"][0]
        await b.send_json_to({"type": "move", "from": mv["from"], "to": mv["to"]})
        s_a, s_b, s_w = await last_state(a2), await last_state(b), await last_state(w)
        assert s_a["currentTurn"] == "black" and s_a["validMoves"]
        assert s_b["validMoves"] == [] and s_w["validMoves"] == [] and s_w["myColor"] is None
        for x in (a2, b, w):
            await x.disconnect()
    asyncio.run(go())


def test_a_stranger_cannot_take_the_seat(mm):
    """Item 7: C with a valid player ticket isn't in the lineup: refused, A's colour stays A's."""
    sid = new_session(mm)

    async def go():
        a, b, _, _ = await started(mm, sid)
        await a.disconnect()
        c = await connect(mm.ticket("c1", sid, identity="C"), sid)
        assert (await c.receive_json_from())["message"] == "You're not in this game's lineup."
        assert mm.gs.get(sid).data["colors"] == {"A": "black", "B": "red"}
        await b.disconnect()
    asyncio.run(go())


def test_late_ticket_after_the_end_is_refused_and_nothing_revives(mm):
    """Item 7 / R7: everyone gone, the matchmaker ends the session (15-minute rule): A's new ticket is refused
    ("This session is over."); after the SDK forgets it a ticket still can't re-create it."""
    sid = new_session(mm)

    async def go():
        a, b, _, _ = await started(mm, sid)
        await a.disconnect()
        await b.disconnect()
        mm.now[0] += 15 * 60 + 1
        mm.close = [{"session_id": sid, "reason": "game abandoned"}]
        await asyncio.to_thread(mm.gs.tick)
        assert mm.gs.get(sid).state == "complete"
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        assert (await a2.receive_json_from())["message"] == "This session is over."
        assert (await a2.receive_output())["type"] == "websocket.close"
        mm.now[0] += sdk_server.CLOSED_KEEP_SECONDS + 1
        mm.gs.tick()
        assert mm.gs.get(sid) is None
        a3 = await connect(mm.ticket("a3", sid, identity="A"), sid)
        assert (await a3.receive_json_from())["type"] == "error"
        assert mm.gs.get(sid) is None
    asyncio.run(go())


def test_a_used_ticket_is_refused(mm):
    """R3: a reload re-sends the used ticket: refused with an error and a close (the page then takes the hop)."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("a1", sid, identity="A"), sid)
        await last_state(a)
        again = await connect("a1", sid)
        assert (await again.receive_json_from()) == {"type": "error", "message": "Ticket already used."}
        assert (await again.receive_output())["type"] == "websocket.close"
        await a.disconnect()
    asyncio.run(go())


def test_two_sockets_for_a(mm):
    """Item 8: both of A's tabs get updates; closing one leaves A connected."""
    sid = new_session(mm)

    async def go():
        a, b, _, b_state = await started(mm, sid)
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        await last_state(a2)
        await last_state(a)
        mv = b_state["validMoves"][0]
        await b.send_json_to({"type": "move", "from": mv["from"], "to": mv["to"]})
        s1, s2 = await last_state(a), await last_state(a2)
        assert s1["board"] == s2["board"] and s1["currentTurn"] == "black"
        await a.disconnect()
        session = mm.gs.get(sid)
        assert "A" in session.connected_players() and session.connections["A"] == 1
        for x in (a2, b):
            await x.disconnect()
    asyncio.run(go())


def test_rejoin_snapshot_size_and_cost(mm):
    """P4: the full state a rejoining socket gets is <= 16 KB of JSON and built in <= 2 ms (best of 5, CPU time)."""
    sid = new_session(mm)

    async def go():
        a, b, _, _ = await started(mm, sid)
        await a.disconnect()
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        first = await a2.receive_json_from(timeout=2)
        assert first["type"] == "state" and len(json.dumps(first, separators=(",", ":"))) <= SNAPSHOT_BYTES
        c = object.__new__(consumers.CheckersConsumer)
        c.seat = next(s for s in consumers._channels[sid].values() if s.identity_id == "A")
        session = mm.gs.get(sid)

        def build():
            t0 = time.thread_time()
            c.view(session)
            return (time.thread_time() - t0) * 1000

        assert min(build() for _ in range(5)) <= SNAPSHOT_MS
        for x in (a2, b):
            await x.disconnect()
    asyncio.run(go())
