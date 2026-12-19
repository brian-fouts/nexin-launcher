"""Game-loop timing metrics (arcade/metrics.py, docs/monitoring.md): tick, bot and broadcast time per game, loop lag,
live counts; served only when METRICS_PORT is set."""
import asyncio
import time

import pytest
from prometheus_client import REGISTRY, generate_latest
from prometheus_client.core import CollectorRegistry

from arcade import metrics, room as room_mod

from .conftest import BOT, Sock, lineup, make_room, seat


def count(name, game):
    return REGISTRY.get_sample_value(f"{name}_count", {"game": game}) or 0.0


def total(name, game):
    return REGISTRY.get_sample_value(f"{name}_sum", {"game": game}) or 0.0


class Toy:
    def __init__(self):
        self.calls = []

    def _bot(self, x):
        self.calls.append(x)
        if x == "outer":
            self._bot("inner")  # nested: counted once
        time.sleep(0.01)
        return x

    def _brain(self, x):
        time.sleep(0.005)
        return x


def test_bot_timer_adds_up_bot_time_and_counts_nested_calls_once():
    g = Toy()
    t = metrics.BotTimer(g)
    assert g._bot("outer") == "outer" and g.calls == ["outer", "inner"]
    assert g._brain("b") == "b"
    spent = t.take()
    assert 0.025 <= spent < 0.2  # outer 10 ms + inner 10 ms + brain 5 ms, inner not counted twice
    assert t.take() == 0.0


def test_bot_timer_skips_games_without_bot_methods():
    class NoBots:
        _bot = None
    g = NoBots()
    metrics.BotTimer(g)
    assert g._bot is None


async def playing_room():
    r = make_room("bling-my-grunt", {"bots": 0}, lineup(["a", BOT, BOT]))
    a = Sock()
    await r.connect(a, seat("a"))
    assert r.phase == "playing"
    return r


@pytest.mark.asyncio
async def test_a_tick_records_tick_and_bot_time_for_its_game():
    r = await playing_room()
    ticks, bots = count("arcade_tick_seconds", "bling-my-grunt"), count("arcade_bot_seconds", "bling-my-grunt")
    calls = []
    real = r.game._bot

    def slow(*a, **k):
        calls.append(1)
        time.sleep(0.002)
        return real(*a, **k)
    r.game._bot = slow  # bling's bots really run through _bot
    r.bot_timer = metrics.BotTimer(r.game)
    before = total("arcade_bot_seconds", "bling-my-grunt")
    for _ in range(3):
        r.tick(1 / 30)
    assert count("arcade_tick_seconds", "bling-my-grunt") == ticks + 3
    assert count("arcade_bot_seconds", "bling-my-grunt") == bots + 3
    assert calls and total("arcade_bot_seconds", "bling-my-grunt") - before >= 0.002 * len(calls)
    assert total("arcade_bot_seconds", "bling-my-grunt") <= total("arcade_tick_seconds", "bling-my-grunt")


@pytest.mark.asyncio
async def test_broadcast_is_timed_only_with_someone_to_send_to():
    r = await playing_room()
    n = count("arcade_broadcast_seconds", "bling-my-grunt")
    await r.broadcast()
    assert count("arcade_broadcast_seconds", "bling-my-grunt") == n + 1
    r.sockets.clear()
    await r.broadcast()
    assert count("arcade_broadcast_seconds", "bling-my-grunt") == n + 1


@pytest.mark.asyncio
async def test_the_loop_records_how_late_each_turn_woke_up():
    r = await playing_room()
    n = count("arcade_loop_lag_seconds", "bling-my-grunt")
    r.start()
    await asyncio.sleep(0.15)
    r.stop()
    await asyncio.sleep(0)
    assert count("arcade_loop_lag_seconds", "bling-my-grunt") >= n + 2


@pytest.mark.asyncio
async def test_live_counts_come_from_the_rooms(monkeypatch):
    r = await playing_room()
    monkeypatch.setattr(room_mod, "ROOMS", {"s1": r})
    reg = CollectorRegistry()
    reg.register(metrics.LiveCollector())
    assert reg.get_sample_value("arcade_rooms", {"game": "bling-my-grunt", "phase": "playing"}) == 1
    assert reg.get_sample_value("arcade_bots", {"game": "bling-my-grunt"}) == 2
    assert reg.get_sample_value("arcade_humans_connected", {"game": "bling-my-grunt"}) == 1
    assert b"arcade_bots" in generate_latest(reg)


def test_metrics_are_served_only_when_metrics_port_is_set(monkeypatch):
    started = []
    monkeypatch.setattr(metrics, "start_http_server", lambda port: started.append(port))
    monkeypatch.setattr(metrics, "_started", False)
    monkeypatch.setattr(metrics.REGISTRY, "register", lambda c: None)
    monkeypatch.delenv("METRICS_PORT", raising=False)
    assert metrics.start_if_configured() is False and started == []
    monkeypatch.setenv("METRICS_PORT", "9102")
    assert metrics.start_if_configured() is True and started == [9102]
    assert metrics.start_if_configured() is False and started == [9102]  # once per process
