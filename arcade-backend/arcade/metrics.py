"""Game-loop timing for Prometheus (docs/monitoring.md, owner 2026-12-19: prove whether the bots' AI causes lag).

Per game (label `game` = catalog slug):
  arcade_tick_seconds        one simulation step (game.step), bots included
  arcade_bot_seconds         the part of that step spent in bot brains (_bot, _brain, creature_ai)
  arcade_broadcast_seconds   building and sending every socket's view once
  arcade_loop_lag_seconds    how late a room's loop turn woke up. All rooms of a release share one Python thread, so
                             a slow tick anywhere makes every room in that pod late: this is the lag players feel.
  arcade_life_seconds        how long a ship lived, launch to death, by class and pilot (Nexin Nebula, tech doc L1-L4)
  arcade_life_cut_total      lives that ended some other way: the match ended, or a person and a bot swapped seats
  arcade_dropped_messages_total   players' messages that raised an error and were lost. The log has only the first of
                             each connection: a count that goes on rising is a fault that goes on, maybe another one
  arcade_crashed_rooms_total matches that ended because the game raised an error: everybody in them saw "the game crashed"
  arcade_rooms / arcade_bots / arcade_humans_connected   live counts, read from room.ROOMS at scrape time
  arcade_load_seconds        how long each game took to load at the pod's start (warm.py)
  arcade_gc_seconds          one garbage collection of Python's, by generation (2 = a full one); all rooms wait for it
  arcade_gc_frozen_objects   what was loaded at the pod's start and is never looked through again (0: the freeze failed)

Served on METRICS_PORT (set only in the cluster; no Ingress routes it, Prometheus scrapes the pod directly)."""
import functools
import gc
import logging
import os
import time
from bisect import bisect_left

from prometheus_client import REGISTRY, Counter, Histogram, start_http_server
from prometheus_client.core import GaugeMetricFamily, HistogramMetricFamily

log = logging.getLogger(__name__)

# 30 ticks a second = 33 ms a tick: buckets resolve both "fine" (< 5 ms) and "the loop can't keep up" (> 33 ms)
BUCKETS = (0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.033, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5)
TICK = Histogram("arcade_tick_seconds", "Wall time of one simulation step (game.step), bots included", ["game"],
                 buckets=BUCKETS)
BOT = Histogram("arcade_bot_seconds", "Wall time bots spent thinking in one simulation step", ["game"],
                buckets=BUCKETS)
SEND = Histogram("arcade_broadcast_seconds", "Wall time to build and send every socket's view once", ["game"],
                 buckets=BUCKETS)
LAG = Histogram("arcade_loop_lag_seconds", "How late a room's loop turn started after its scheduled time", ["game"],
                buckets=BUCKETS)
LIFE = Histogram("arcade_life_seconds", "How long a ship lived, from launch to death", ["game", "ship_class", "pilot"],
                 buckets=(10, 20, 30, 45, 60, 90, 120, 180, 300, 600))
LIFE_CUT = Counter("arcade_life_cut", "Lives cut short by the match end or a change of pilot", ["game", "reason"])
DROPPED = Counter("arcade_dropped_messages", "Players' messages that raised an error and were lost", ["game"])
CRASHED = Counter("arcade_crashed_rooms", "Matches that ended because the game raised an error", ["game"])

# the methods games run their bots through (bounty, castle, bling, chonk, flintlock, skimmer, fang: _bot; een: _brain;
# fang's wild creatures: creature_ai)
BOT_METHODS = ("_bot", "_brain", "creature_ai")


class BotTimer:
    """Wraps a game instance's bot methods and adds up the time spent in them. Nested calls (a bot brain calling
    another) count once. `take()` returns the time since the last take and resets it."""

    def __init__(self, game):
        self.spent = 0.0
        self._inside = False
        for name in BOT_METHODS:
            fn = getattr(game, name, None)
            if callable(fn):
                setattr(game, name, self._wrap(fn))

    def _wrap(self, fn):
        @functools.wraps(fn)
        def timed(*args, **kwargs):
            if self._inside:
                return fn(*args, **kwargs)
            self._inside = True
            t0 = time.perf_counter()
            try:
                return fn(*args, **kwargs)
            finally:
                self.spent += time.perf_counter() - t0
                self._inside = False
        return timed

    def take(self) -> float:
        s, self.spent = self.spent, 0.0
        return s


def observe_lives(slug: str, game) -> None:
    """Record the lives that ended since the last call. A game with `lives_ended` lists them as (class, pilot, seconds)
    or, for a life cut short, (reason,): words from the game's own tables, never client text (L2)."""
    ended = getattr(game, "lives_ended", None)
    if not ended:
        return
    game.lives_ended = []
    for e in ended:
        if len(e) == 1:
            LIFE_CUT.labels(slug, e[0]).inc()
        else:
            LIFE.labels(slug, e[0], e[1]).observe(e[2])


LOAD_SECONDS: dict = {}  # game -> how long it took to load at the pod's start (warm.py)


class GcTimes:
    """How long Python's garbage collections take, which hold up every room. The callback runs in the middle of any line of
    any thread, so it only adds to plain numbers: a metric's lock may be held just then, and `observe()` would wait for
    ever. `collect` passes them on at each scrape."""

    def __init__(self):
        self.t0 = 0.0
        self.counts = [[0] * (len(BUCKETS) + 1) for _ in range(3)]  # generation -> collections per bucket, the last: longer
        self.total = [0.0] * 3

    def __call__(self, phase, info):
        if phase == "start":
            self.t0 = time.perf_counter()
        else:
            took, gen = time.perf_counter() - self.t0, info["generation"]
            self.counts[gen][bisect_left(BUCKETS, took)] += 1
            self.total[gen] += took

    def collect(self):
        out = HistogramMetricFamily("arcade_gc_seconds", "Wall time of one garbage collection: every room waits for it",
                                    labels=["generation"])
        for gen, counts in enumerate(self.counts):
            n, rows = 0, []
            for le, c in zip([*map(str, BUCKETS), "+Inf"], list(counts)):
                n += c
                rows.append((le, n))
            out.add_metric([str(gen)], rows, self.total[gen])
        yield out
        yield GaugeMetricFamily("arcade_gc_frozen_objects", "Objects loaded at the pod's start that no collection looks at",
                                value=gc.get_freeze_count())


class LiveCollector:
    """Room, bot and human counts per game, read from the live rooms at scrape time (nothing to keep in sync)."""

    def collect(self):
        from .room import ROOMS
        rooms = GaugeMetricFamily("arcade_rooms", "Live rooms by game and phase", labels=["game", "phase"])
        bots = GaugeMetricFamily("arcade_bots", "Bots in playing rooms", labels=["game"])
        humans = GaugeMetricFamily("arcade_humans_connected", "Humans connected to playing rooms", labels=["game"])
        by_phase, nbots, nhumans = {}, {}, {}
        for r in list(ROOMS.values()):
            g = r.spec.slug
            by_phase[(g, r.phase)] = by_phase.get((g, r.phase), 0) + 1
            if r.phase == "playing":
                nbots[g] = nbots.get(g, 0) + len(getattr(r.game, "bots", ()))
                nhumans[g] = nhumans.get(g, 0) + len(r.humans_connected())
        for (g, p), n in sorted(by_phase.items()):
            rooms.add_metric([g, p], n)
        for g, n in sorted(nbots.items()):
            bots.add_metric([g], n)
        for g, n in sorted(nhumans.items()):
            humans.add_metric([g], n)
        load = GaugeMetricFamily("arcade_load_seconds", "Time to load a game at the pod's start", labels=["game"])
        for g, s in sorted(LOAD_SECONDS.items()):
            load.add_metric([g], s)
        yield load
        yield rooms
        yield bots
        yield humans


_started = False


def start_if_configured() -> bool:
    """Serve /metrics on METRICS_PORT once per process. False (and nothing served) when it isn't set (tests, local)."""
    global _started
    port = os.environ.get("METRICS_PORT")
    if _started or not port:
        return False
    REGISTRY.register(LiveCollector())
    times = GcTimes()
    REGISTRY.register(times)
    gc.callbacks.append(times)
    from .catalog import GAMES  # here, not above: it loads the games' list only where it is needed
    for slug in GAMES:  # listed at 0 from the start: a counter that first appears at 1 never counts as an increase
        CRASHED.labels(slug)
        DROPPED.labels(slug)
    start_http_server(int(port))
    _started = True
    log.info("metrics on :%s/metrics", port)
    return True
