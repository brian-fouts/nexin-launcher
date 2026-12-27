"""Messages with odd values are dropped: each of Of Fire and Fang's with every field wrong, and a room whose game raises."""
import json
import logging
import math

import pytest
from prometheus_client import REGISTRY

from arcade.games import base, fang
from arcade.games.fang_creatures import CreatureRules

from . import test_fang_repair as rp
from .conftest import Clock, Sock, lineup, make_room, seat

HUGE = 10 ** 400
ODD = {"list": ["wall"], "nested": [[1], {}], "dict": {"id": 1}, "null": None, "nan": math.nan, "inf": math.inf, "-inf": -math.inf,
       "huge": HUGE, "-huge": -HUGE, "true": True, "false": False, "long": "x" * 3000, "text": "wall", "fraction": 1.5, "minus": -1}


def messages(g):
    """Each message a page sends, as it should be: (who, message)."""
    h, v = (g.units[g.by_pid[p]] for p in ("h0", "v0"))
    w = rp.workers(g)[0]
    house = next(b for b in g.buildings.values() if b.kind == "storehouse")
    at = {"x": h.x + 2, "y": h.y + 2}
    human = [{"t": "move", "u": h.uid, "dx": 1, "dy": 0}, {"t": "stop", "u": h.uid}, {"t": "order", "o": "gather", "v": w.uid, "all": False, **at},
             {"t": "place", "k": "torch", "f": 0, **at}, {"t": "cancel", "b": house.bid}, {"t": "upgrade", "b": house.bid}, {"t": "settler"},
             {"t": "ring"}, {"t": "arm", "w": "bow"}, {"t": "forge", "w": "bow", "b": house.bid}, {"t": "follow", "v": [w.uid]}, {"t": "unfollow", "v": [w.uid]},
             {"t": "plan", "a": "vote", "p": 0, "r": 0}, {"t": "plan", "a": "ask", "k": "tower", "f": 0, **at}, {"t": "target", "k": "bow", "n": 2}, {"t": "burn"}]
    human += [{"t": "cmd", "v": [w.uid], "c": c, "tgt": t} for c in ("guard", "build", "gather", "forge", "attack", "follow", "free", "plan", "repair", "hunt")
              for t in ({"id": house.bid}, dict(at))]
    vamp = [{"t": "attack", "tg": h.uid, "b": None}, {"t": "attack", "tg": None, "b": house.bid}, {"t": "sabotage", "b": house.bid}, {"t": "move", "u": v.uid, "dx": 1, "dy": 0}]
    vamp += [{"t": t, "tg": h.uid} for t in ("feed", "hide", "nest", "ritual", "drop", "wing", "sweep")]
    return [("h0", m) for m in human] + [("v0", m) for m in vamp]


def odd(g, name):
    """Every message with one field odd at a time; of `tgt` and `v` also what is in them."""
    x = ODD[name]
    for pid, m in messages(g):
        yield pid, {**m, "u": x}
        for k in m:
            yield pid, {**m, k: x}
        if "tgt" in m:
            for k in m["tgt"]:
                yield pid, {**m, "tgt": {**m["tgt"], k: x}}
        if isinstance(m.get("v"), list):
            yield pid, {**m, "v": [x]}
            yield pid, {**m, "v": m["v"] + [x]}


@pytest.mark.parametrize("name", ODD)
@pytest.mark.parametrize("night", [False, True])
def test_no_odd_value_in_any_field_raises_or_breaks_a_tick(name, night):
    g = rp.game(vampires=1)
    if night:
        rp.clock(g, g._night_times()[1] + 5)
    n = 0
    for pid, m in odd(g, name):
        g._follow_t.clear()  # the orders' limiter
        g._ask_t.clear()
        g.command(pid, m)
        n += 1
    assert n > 200
    for _ in range(g.TICK):
        g.step(1 / g.TICK)
    for pid in ("h0", "v0"):
        json.dumps([g.view(pid), g.static(pid)], allow_nan=False)


def test_numbers_no_float_can_hold():
    assert base.num(HUGE, 3.0) == base.num(-HUGE, 3.0) == 3.0
    assert CreatureRules._num(HUGE) == CreatureRules._num(-HUGE) == 0.0


@pytest.mark.asyncio
async def test_a_message_that_raises_is_lost_and_nothing_else(caplog):
    r = make_room("of-fire-and-fang", {}, lineup(["a"], ["b"]), clock=Clock())
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    assert r.phase == "playing"
    real, got = r.game.command, []

    def command(pid, msg):
        if msg.get("t") == "bad":
            raise TypeError("unhashable type")
        got.append((pid, msg["t"]))
        real(pid, msg)
    r.game.command = command

    def lost():
        return REGISTRY.get_sample_value("arcade_dropped_messages_total", {"game": r.spec.slug}) or 0.0
    before = lost()
    pa, pb = r.ords["a"], r.ords["b"]
    with caplog.at_level(logging.ERROR, logger="arcade.room"):
        for _ in range(3):
            await r.command(a, {"type": "input", "t": "bad"})
        await r.command(a, {"type": "input", "t": "stop"})
        await r.command(b, {"type": "input", "t": "stop"})
    assert got == [(pa, "stop"), (pb, "stop")]
    assert len([x for x in caplog.records if "dropped a message" in x.message]) == 1  # once a connection
    assert lost() == before + 3  # but every one is counted, for its game
    t = r.game.t
    r.tick(0.05)
    assert r.game.t > t and {pa, pb} <= set(r.humans_connected())
    await r.disconnect(a)
    assert pa not in r.humans_connected() and pb in r.humans_connected() and a not in r.dropped
