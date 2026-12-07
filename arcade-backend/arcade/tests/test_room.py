"""The Room: lobby, host start, bots, late joiners, inputs, completion, rematch redirect."""
import asyncio
import random
from types import SimpleNamespace

import pytest

from arcade import catalog
from arcade.room import Room


class FakeServer:
    def __init__(self):
        self.calls = []

    def mark_started(self, sid):
        self.calls.append(("started", sid))

    def complete(self, sid, reason):
        self.calls.append(("complete", sid, reason))

    def propose_rematch(self, sid, seat, settings, watchers_allowed, watchers):
        self.calls.append(("propose", seat.identity_id))
        return {"offer_id": "o1", "expires_at": 0}

    def accept_rematch(self, offer_id, seat):
        return {"tickets": {"a": "https://x/a", "b": "https://x/b"}}


class Sock:
    def __init__(self):
        self.sent = []

    async def send_json(self, m):
        self.sent.append(m)


def seat(pid, role="player"):
    return SimpleNamespace(identity_id=pid, name=pid.upper(), role=role, kind="alias", session_id="s1")


def make(slug="bounty-hunters", settings=None):
    spec = catalog.GAMES[slug]
    session = SimpleNamespace(session_id="s1", settings=settings or {"bots": 2}, watchers_allowed=True)
    return Room(spec, session, FakeServer(), rng=random.Random(1))


async def settle():
    await asyncio.sleep(0.05)


@pytest.mark.asyncio
async def test_lobby_host_bots_start_and_play():
    r = make()
    a, b, w = Sock(), Sock(), Sock()
    assert await r.connect(a, seat("a")) == "player"
    await r.connect(b, seat("b"))
    await r.connect(w, seat("w", "watcher"))
    assert r.host == "a"
    await r.command(b, {"type": "start"})  # not the host
    assert r.phase == "lobby" and b.sent[-1]["type"] == "error"
    await r.command(a, {"type": "bots", "n": 99})
    assert r.bots == 7
    await r.command(a, {"type": "bots", "n": 1})
    await r.command(a, {"type": "start"})
    assert r.phase == "playing" and len(r.game.names) == 3
    await settle()
    assert ("started", "s1") in r.server.calls
    await r.command(a, {"type": "input", "mx": 1, "my": 0, "ax": 0, "ay": 0})
    await r.command(w, {"type": "input", "act": "fire"})  # watchers can't play
    for _ in range(10):
        r.tick(1 / 30)
    await r.broadcast()
    st = [m for m in a.sent if m["type"] == "state"][-1]
    assert st["phase"] == "playing" and "g" in st and "me" in st["g"]
    wst = [m for m in w.sent if m["type"] == "state"][-1]
    assert "me" not in wst["g"]


@pytest.mark.asyncio
async def test_late_joiner_plays_or_watches():
    r = make("bling-my-grunt", {"bots": 1})
    a = Sock()
    await r.connect(a, seat("a"))
    await r.command(a, {"type": "start"})
    late = Sock()
    assert await r.connect(late, seat("late")) == "watcher"  # bases are fixed at the start
    r2 = make("bounty-hunters", {"bots": 0})
    a2 = Sock()
    await r2.connect(a2, seat("a"))
    await r2.command(a2, {"type": "start"})
    late2 = Sock()
    assert await r2.connect(late2, seat("late")) == "player"


@pytest.mark.asyncio
async def test_host_moves_when_host_leaves_lobby():
    r = make()
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.disconnect(a)
    assert r.host == "b" and r.order == ["b"]


@pytest.mark.asyncio
async def test_result_completes_session_and_rematch_redirects():
    r = make()
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.command(a, {"type": "start"})
    r.game.result = "A won"
    r.tick(1 / 30)
    await settle()
    assert r.phase == "ended" and ("complete", "s1", "A won") in r.server.calls
    await r.command(a, {"type": "rematch"})
    assert r.rematch["from"] == "A"
    await r.command(b, {"type": "rematch"})
    assert {"type": "redirect", "url": "https://x/a"} in a.sent
    assert {"type": "redirect", "url": "https://x/b"} in b.sent


@pytest.mark.asyncio
async def test_static_data_sent_once_per_connection():
    r = make("castle-squabble", {"bots": 1})
    a = Sock()
    await r.connect(a, seat("a"))
    await r.command(a, {"type": "start"})
    await r.broadcast()
    await r.broadcast()
    statics = [m for m in a.sent if m.get("static")]
    assert len(statics) == 1 and "buildings" in statics[0]["static"]


@pytest.mark.asyncio
async def test_static_data_resent_when_the_game_changes_it():
    r = make("ice-shenanigans", {})
    a = Sock()
    await r.connect(a, seat("a"))
    await r.command(a, {"type": "start"})
    await r.broadcast()
    await r.broadcast()
    assert len([m for m in a.sent if m.get("static")]) == 1  # the map, once
    r.game._level_done(next(iter(r.game.players.values())))  # a new level: a new map
    await r.broadcast()
    statics = [m for m in a.sent if m.get("static")]
    assert len(statics) == 2 and statics[-1]["static"]["v"] == r.game.static_version
