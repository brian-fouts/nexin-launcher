"""Rejoin a fixed-roster game as the same person (docs/matchmaker-spec.md §15 step 8, docs/tech/rejoin.md state-restore
standard items 1-8 and P4) for Tower Defense, A alone (plus a watcher): the real ASGI app, SDK GameServer (fake
matchmaker transport) and game loop. The game is paused while A is away, so nothing moves meanwhile."""
import asyncio
import json
import time

import pytest
from channels.layers import channel_layers

from nexin_game import MatchmakerClient
from nexin_game import server as sdk_server
from tower import consumers, nexin

from test_consumer_v2 import FakeMatchmaker, connect, new_session, snap_where, spot, until

SNAPSHOT_BYTES = 16 * 1024  # P4
SNAPSHOT_MS = 2.0


class ClosingMatchmaker(FakeMatchmaker):
    """Registers, and `close` lists the sessions the next heartbeat ends (the matchmaker's 15-minute rule)."""

    def __init__(self):
        super().__init__()
        self.close = []

    def __call__(self, method, url, body, headers):
        if url.endswith("/server/register"):
            return 201, {"server_id": "srv", "heartbeat_seconds": 5}
        if url.endswith("/server/heartbeat"):
            close, self.close = self.close, []
            return 200, {"close": close}
        return super().__call__(method, url, body, headers)


@pytest.fixture
def mm():
    channel_layers.backends = {}
    fake = ClosingMatchmaker()
    fake.now = [1000.0]
    fake.gs = nexin.build(MatchmakerClient("http://mm", "app", "s", transport=fake))
    fake.gs.clock = lambda: fake.now[0]
    nexin.set_for_tests(fake.gs)
    yield fake
    nexin.set_for_tests(None)


def state(game) -> dict:
    """A's per-player state from the game's own object (standard item 2)."""
    return {"level": game.level, "gold": game.gold, "lives": game.lives, "phase": game.phase, "t": round(game.t, 2),
            "player": [round(game.player[0], 2), round(game.player[1], 2)],
            "towers": sorted((t.id, t.type, t.level, t.x, t.z, t.priority) for t in game.towers.values()),
            "monsters": len(game.monsters), "speed": game.speed}


async def interesting(mm, sid, a):
    """Standard item 1: wave >= 2 with two towers, one upgraded, monsters on the road."""
    await snap_where(a, lambda s: s["pausedBy"] != "loading")  # the page has said `loaded`
    game = mm.gs.get(sid).data["game"]
    game.debug_start(3, 5000)  # straight to wave 3 with gold (the debug start: only before the first wave)
    for _ in range(2):
        x, z = spot(game)
        game.place("machine_gun", x, z)
    first = min(game.towers)
    game.upgrade(first)
    game.start_now()
    dt = 1.0 / game.rules["tickRate"]
    for i in range(int(20 / dt)):  # a few seconds into the wave, synchronously (the loop can't interleave)
        consumers.advance(game, dt)
        if i * dt >= 3 and len(game.monsters) >= 3:
            break
    assert game.level >= 2 and game.phase == "wave" and len(game.towers) == 2 and game.monsters
    return game


async def paused(game):
    for _ in range(100):
        if game.paused_by_disconnect:
            return
        await asyncio.sleep(0.01)
    raise AssertionError("the game never paused")


def test_reload_restores_the_game_and_unpauses(mm):
    """Items 2-5: A leaves -> paused, nothing moves; A's new ticket -> hello, then at once a full snapshot with the same
    wave, gold, lives, towers and position, unpaused."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("a1", sid, identity="A"), sid)
        game = await interesting(mm, sid, a)
        await a.disconnect()
        await paused(game)
        before = state(game)
        await asyncio.sleep(0.3)  # the loop keeps ticking: paused, nothing changes
        assert state(game) == before
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        hello = await a2.receive_json_from(timeout=2)
        assert hello["type"] == "hello" and hello["role"] == "player"
        first = await a2.receive_json_from(timeout=2)
        assert first["type"] == "snap" and first["paused"] is False and first["pausedBy"] is None
        assert (first["level"], first["gold"], first["lives"], first["phase"]) == \
            (before["level"], before["gold"], before["lives"], before["phase"])
        assert sorted((t[0], t[1], t[4]) for t in first["towers"]) == [(i, ty, lv) for i, ty, lv, *_ in before["towers"]]
        assert first["t"] == before["t"] and first["player"] == before["player"] and len(first["monsters"]) == before["monsters"]
        assert not game.paused and mm.gs.get(sid).roster == ["A"]
        s = await snap_where(a2, lambda s: s["t"] > before["t"])  # and it plays on
        assert s["paused"] is False
        await a2.disconnect()
    asyncio.run(go())


def test_away_below_the_15_minutes_keeps_the_game(mm):
    """Items 3-5 with time passing: 14 minutes away with heartbeats: still live, still paused, same state on return."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("a1", sid, identity="A"), sid)
        game = await interesting(mm, sid, a)
        await a.disconnect()
        await paused(game)
        before = state(game)
        mm.now[0] += 14 * 60
        mm.gs.tick()
        assert mm.gs.get(sid).state == "in_progress" and state(game) == before
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        await until(a2, "hello")
        first = await a2.receive_json_from(timeout=2)
        assert first["type"] == "snap" and not first["paused"] and first["gold"] == before["gold"]
        await a2.disconnect()
    asyncio.run(go())


def test_watchers_get_the_same_board_and_nothing_of_a_alone(mm):
    """Item 6: Tower Defense has no hidden state (one player, watchers see the board); what is A's alone (replies to
    A's commands) goes only to A; watchers can't command, before or after the rejoin."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("a1", sid, identity="A"), sid)
        game = await interesting(mm, sid, a)
        w = await connect(mm.ticket("w1", sid, role="watcher", identity="W"), sid)
        await until(w, "snap")
        await a.disconnect()
        await paused(game)
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        await until(a2, "snap")
        await a2.send_json_to({"type": "upgrade", "id": 999999})
        assert (await until(a2, "error"))["message"]
        gold = game.gold
        await w.send_json_to({"type": "sell", "id": min(game.towers)})  # ignored: watcher
        for _ in range(8):
            assert (await w.receive_json_from(timeout=2))["type"] != "error"
        assert game.gold == gold and len(game.towers) == 2
        for c in (a2, w):
            await c.disconnect()
    asyncio.run(go())


def test_a_stranger_cannot_take_the_seat(mm):
    """Item 7: C with a valid player ticket: the one seat is A's ("This session is full."), A's game unchanged."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("a1", sid, identity="A"), sid)
        game = await interesting(mm, sid, a)
        await a.disconnect()
        await paused(game)
        c = await connect(mm.ticket("c1", sid, identity="C"), sid)
        assert (await until(c, "error"))["message"] == "This session is full."
        assert mm.gs.get(sid).roster == ["A"] and game.paused_by_disconnect
    asyncio.run(go())


def test_late_ticket_after_the_end_is_refused_and_nothing_revives(mm):
    """Item 7 / R7: A gone 15 minutes, the matchmaker ends the session: A's new ticket is refused ("This session is
    over."); after the SDK forgets it a ticket still can't re-create it."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("a1", sid, identity="A"), sid)
        game = await interesting(mm, sid, a)
        await a.disconnect()
        await paused(game)
        mm.now[0] += 15 * 60 + 1
        mm.close = [{"session_id": sid, "reason": "game abandoned"}]
        await asyncio.to_thread(mm.gs.tick)
        assert mm.gs.get(sid).state == "complete"
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        assert (await until(a2, "error"))["message"] == "This session is over."
        mm.now[0] += sdk_server.CLOSED_KEEP_SECONDS + 1
        mm.gs.tick()
        assert mm.gs.get(sid) is None
        a3 = await connect(mm.ticket("a3", sid, identity="A"), sid)
        assert (await until(a3, "error"))["message"]
        assert mm.gs.get(sid) is None
        for _ in range(50):  # the game loop stops once the session is gone
            if sid not in consumers._loops:
                break
            await asyncio.sleep(0.02)
        assert sid not in consumers._loops
    asyncio.run(go())


def test_a_used_ticket_is_refused(mm):
    """R3: a reload re-sends the used ticket: refused (the page then takes the launcher hop)."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("a1", sid, identity="A"), sid)
        await until(a, "hello")
        again = await connect("a1", sid)
        assert (await until(again, "error"))["message"] == "Ticket already used."
        await a.disconnect()
    asyncio.run(go())


def test_two_sockets_for_a(mm):
    """Item 8: both of A's tabs get snapshots; closing one doesn't pause the game."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("a1", sid, identity="A"), sid)
        game = await interesting(mm, sid, a)
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        await until(a2, "snap")
        s1, s2 = await until(a, "snap"), await until(a2, "snap")
        assert s1["level"] == s2["level"] >= 2
        await a.disconnect()
        await asyncio.sleep(0.2)
        assert not game.paused_by_disconnect and "A" in mm.gs.get(sid).connected_players()
        t = (await until(a2, "snap"))["t"]
        assert (await snap_where(a2, lambda s: s["t"] > t))["paused"] is False
        await a2.disconnect()
    asyncio.run(go())


def test_rejoin_snapshot_size_and_cost(mm):
    """P4: the full state a rejoining socket gets is <= 16 KB of JSON and built in <= 2 ms (best of 5, CPU time),
    mid-wave with towers and monsters on the road."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("a1", sid, identity="A"), sid)
        game = await interesting(mm, sid, a)
        await a.disconnect()
        await paused(game)
        a2 = await connect(mm.ticket("a2", sid, identity="A"), sid)
        await until(a2, "hello")
        first = await a2.receive_json_from(timeout=2)
        assert first["type"] == "snap" and len(json.dumps(first, separators=(",", ":"))) <= SNAPSHOT_BYTES

        def build():
            t0 = time.thread_time()
            consumers.full_snapshot(game, [])
            return (time.thread_time() - t0) * 1000

        assert min(build() for _ in range(5)) <= SNAPSHOT_MS
        await a2.disconnect()
    asyncio.run(go())


def test_the_full_snapshot_leaves_pending_events_for_everyone():
    """The rejoin snapshot doesn't take the one-shot events (a wave banner, a kill) from the next broadcast."""
    class G:
        events = [["wave", 2, None, None]]

        def snapshot(self, spectators):
            ev, self.events = self.events, []
            return {"type": "snap", "events": ev}

    g = G()
    assert consumers.full_snapshot(g, []) == {"type": "snap", "events": []}
    assert g.events == [["wave", 2, None, None]]
