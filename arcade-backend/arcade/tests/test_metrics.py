"""Game-loop timing metrics (arcade/metrics.py, docs/monitoring.md): tick, bot and broadcast time per game, loop lag,
live counts; served only when METRICS_PORT is set."""
import asyncio
import gc
import time

import pytest
from prometheus_client import REGISTRY, generate_latest
from prometheus_client.core import CollectorRegistry

from arcade import metrics, room as room_mod
from arcade.catalog import GAMES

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
    monkeypatch.setattr(gc, "callbacks", [])
    monkeypatch.delenv("METRICS_PORT", raising=False)
    assert metrics.start_if_configured() is False and started == []
    monkeypatch.setenv("METRICS_PORT", "9102")
    assert metrics.start_if_configured() is True and started == [9102]
    assert metrics.start_if_configured() is False and started == [9102]  # once per process
    assert [type(c) for c in gc.callbacks] == [metrics.GcTimes]
    listed = generate_latest(metrics.REGISTRY).decode()
    for slug in GAMES:  # every game is there before its first crash, or Grafana would miss that one
        assert f'arcade_crashed_rooms_total{{game="{slug}"}}' in listed
        assert f'arcade_dropped_messages_total{{game="{slug}"}}' in listed


def test_garbage_collections_are_timed_by_generation(monkeypatch):
    times = metrics.GcTimes()
    clock = [0.0]
    monkeypatch.setattr(metrics.time, "perf_counter", lambda: clock[0])
    for gen, took in ((0, 0.0001), (2, 0.03), (2, 0.05), (2, 9.0)):
        times("start", {"generation": gen})
        clock[0] += took
        times("stop", {"generation": gen})
    reg = CollectorRegistry()
    reg.register(times)

    def get(name, **labels):
        return reg.get_sample_value(name, labels)
    assert get("arcade_gc_seconds_count", generation="0") == 1 and get("arcade_gc_seconds_count", generation="2") == 3
    assert get("arcade_gc_seconds_bucket", generation="2", le="0.02") == 0
    assert get("arcade_gc_seconds_bucket", generation="2", le="0.033") == 1
    assert get("arcade_gc_seconds_bucket", generation="2", le="2.5") == 2
    assert get("arcade_gc_seconds_sum", generation="2") == pytest.approx(9.08)
    assert get("arcade_gc_frozen_objects") == gc.get_freeze_count()
    assert b'arcade_gc_seconds_bucket{generation="2",le="+Inf"} 3.0' in generate_latest(reg)


def test_a_real_collection_reaches_the_timer_and_it_takes_no_lock(monkeypatch):
    times = metrics.GcTimes()
    monkeypatch.setattr(metrics.Histogram, "observe", lambda *a: pytest.fail("a metric's lock in a collection"))
    gc.callbacks.append(times)
    try:
        gc.collect()
    finally:
        gc.callbacks.remove(times)
    assert sum(times.counts[2]) >= 1 and times.total[2] > 0


def test_the_load_times_are_served(monkeypatch):
    monkeypatch.setattr(metrics, "LOAD_SECONDS", {"een": 0.5})
    reg = CollectorRegistry()
    reg.register(metrics.LiveCollector())
    assert reg.get_sample_value("arcade_load_seconds", {"game": "een"}) == 0.5
