"""Chonk Sticks state message size (tech C3: a 5v5 state message <= 2.5 KB). Measured through the real Room (lobby,
fx and the game view as one JSON message, as the socket sends it), with the worst per-chonk values switched on."""
import json
import random
from types import SimpleNamespace

import pytest

from arcade import catalog
from arcade import room as room_mod
from arcade.games import chonk as ch
from arcade.room import Room

DT = 1 / 30
LIMIT = 2500


class FakeServer:
    def mark_started(self, sid):
        pass

    def complete(self, sid, reason):
        pass


class Sock:
    def __init__(self):
        self.sent = []

    async def send_json(self, m):
        self.sent.append(m)


def seat(pid, role="player"):
    return SimpleNamespace(identity_id=pid, name=pid.upper(), role=role, kind="alias", session_id="s1")


def size(m):
    return len(json.dumps(m, separators=(",", ":")))


@pytest.fixture(autouse=True)
def no_grace(monkeypatch):
    monkeypatch.setattr(room_mod, "START_GRACE_SECONDS", 0.0)


async def five_v_five():
    session = SimpleNamespace(session_id="s1", settings={}, watchers_allowed=True)
    r = Room(catalog.GAMES["chonk-sticks"], session, FakeServer(), rng=random.Random(1))
    a, b, w = Sock(), Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.command(a, {"type": "sit", "team": 0, "seat": 0})
    await r.command(b, {"type": "sit", "team": 1, "seat": 0})
    for t in (0, 1):
        for i in range(1, 5):
            await r.command(a, {"type": "bot_seat", "team": t, "seat": i})
    await r.command(a, {"type": "start"})
    assert r.phase == "playing" and len(r.game.chonks) == 10
    await r.connect(w, seat("w", "watcher"))
    return r, a, b, w


def states(sock):
    return [m for m in sock.sent if m["type"] == "state" and m["phase"] == "playing"]


@pytest.mark.asyncio
async def test_5v5_state_message_fits_2_5_kb():
    r, a, b, w = await five_v_five()
    for sock in (a, b, w):
        sock.sent.clear()
    for _ in range(int(20 / DT)):  # 20 s of bots fighting: kills, buys, hooks, snacks
        r.tick(DT)
        await r.broadcast()
    for c in r.game.chonks.values():  # worst case for the rows: everything non-default at once
        c.level, c.shield, c.buffs = ch.MAX_CHONK, 3.3, {k: 5.0 for k in ch.SNACKS}
        c.route = [(100.0 + i, 200.0 + i) for i in range(3)]
    r.tick(DT)
    await r.broadcast()
    for sock in (a, b, w):
        # the first message of the match carries the static block (shop texts) and the start's spawn burst: once
        sizes = [size(m) for m in states(sock)[1:]]
        assert len(sizes) > 500 and max(sizes) <= LIMIT, (max(sizes), sock is w)
        assert size(states(sock)[-1]) <= LIMIT  # the worst-case rows
        # the steady message (no board change, no lobby change) is far under it
        assert min(sizes) <= 1800


@pytest.mark.asyncio
async def test_board_and_lobby_go_out_only_when_they_change():
    r, a, b, w = await five_v_five()
    r.tick(DT)
    await r.broadcast()
    first = states(a)[-1]
    assert any("board" in m["g"] and "roster" in m["g"] for m in states(a))
    a.sent.clear()
    r.game._bot = lambda c, dt: None  # bots stand still and buy nothing: the board doesn't change
    r.tick(DT)
    await r.broadcast()
    m = states(a)[-1]
    assert not {"board", "roster", "rocks", "w"} & set(m["g"]) and "lobby" not in m
    r.game.chonks["a"].kills += 1  # a board change goes out once
    r.tick(DT)
    await r.broadcast()
    m = states(a)[-1]
    assert next(x for x in m["g"]["board"] if x[0] == "a")[1] == r.game.chonks["a"].kills
    assert "roster" not in m["g"] and "rocks" not in m["g"]  # the roster and map didn't change
    r.tick(DT)
    await r.broadcast()
    assert "board" not in states(a)[-1]["g"]
    # a new socket gets everything again
    a2 = Sock()
    await r.connect(a2, seat("w2", "watcher"))
    g0 = states(a2)[0]["g"]
    assert g0["board"] and g0["roster"] and g0["w"] == ch.W and g0["rocks"] and "lobby" in states(a2)[0]


def test_rows_leave_out_defaults_and_names():
    g = ch.Game({}, random.Random(3))
    g.add_player("a", "Alice")
    g.add_bot()
    g.begin()
    a = g.chonks["a"]
    a.shield, a.level, a.buffs, a.route, a.dragged_by = 0, 0, {}, [], None
    row = next(c for c in g.view("a")["chonks"] if c["id"] == "a")
    assert not {"sh", "lv", "bf", "q", "dr", "n", "c"} & set(row)
    a.shield, a.level, a.buffs, a.route = 2.0, 2, {"speed": 4.0}, [(10.0, 20.0)]
    row = next(c for c in g.view("a")["chonks"] if c["id"] == "a")
    assert row["sh"] == 2.0 and row["lv"] == 2 and row["bf"] == ["speed"] and row["q"] == [[10.0, 20.0]]
    # someone else's route stays private
    bot = next(c for c in g.view(next(iter(g.bots)))["chonks"] if c["id"] == "a")
    assert "q" not in bot
    v = g.view("a")
    assert {r[0]: r[1] for r in v["roster"]}["a"] == "Alice"
    # a view without `since` (a fresh socket) always has the blocks; with the socket's current pair, none of them
    assert g.view("a", since=None)["board"] and not {"board", "roster", "rocks"} & set(g.view("a", since=v["bv"]))
    a.kills += 1
    v2 = g.view("a", since=v["bv"])
    assert v2["board"] and "roster" not in v2 and v2["bv"][0] == v["bv"][0] and v2["bv"][1] == v["bv"][1] + 1



JOIN_LIMIT = 8000  # one-off opening messages (measured: watcher join 5.6 KB, player at start 7.5 KB): static 3.6 KB +
# roster/map/board 0.6 KB + lobby 0.45 KB + rows + the opening shop burst (every bot spends its start gold: ~20 buy fx, 1.7 KB)
OPENING = 2  # the start/join message and the first tick (the bots' opening buys land in one or the other)


@pytest.mark.asyncio
async def test_join_snapshot_is_one_off_and_bounded():
    """C3 covers the per-tick messages. A socket's opening messages in a match carry the static block (every upgrade's
    tooltip per level), the roster with the fixed map, the board, the lobby and the bots' opening buys: once per socket
    and match, bounded at JOIN_LIMIT; every later message is back under LIMIT."""
    r, a, b, w = await five_v_five()
    for _ in range(int(3 / DT)):
        r.tick(DT)
        await r.broadcast()
    for sock in (a, b, w):
        ms = states(sock)
        assert "static" in ms[0] and "roster" in ms[0]["g"]
        assert max(size(m) for m in ms[:OPENING]) <= JOIN_LIMIT
        assert all("static" not in m for m in ms[1:])
        assert max(size(m) for m in ms[OPENING:]) <= LIMIT
