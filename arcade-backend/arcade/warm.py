"""Loads everything a room needs before the server takes one (docs/monitoring.md, cto 2026-12-27).

A game's module used to load when its first room was made, on the event loop that all rooms share: every match in the pod
stood still for it (all twelve games 2.4 s on the Mac, Fang alone 1.0 s). Now it happens at pod start: the game this
server is for (nexin.games), then one throwaway match of Fang and of Nexin Siege, whose first match works out things of the map. Only in the server
(METRICS_PORT is set in the cluster only), never in tests or manage.py."""
import gc
import logging
import os
import random
import sys
import time

from . import metrics, nexin

log = logging.getLogger(__name__)
FIRST_MATCH = ("of-fire-and-fang", "nexin-siege")  # games that work something out in their first match of a process
_done = False


def wanted() -> bool:
    return bool(os.environ.get("METRICS_PORT")) and os.path.basename(sys.argv[0]) != "manage.py"


def _match(spec) -> None:
    """One match nobody plays, up to its start; its own dice, so no other match rolls differently."""
    spec.game_class()({}, random.Random(0)).begin()


def load() -> dict:
    """{slug: seconds} of what loaded. A game that fails is logged and left out: its own rooms fail later, the others play."""
    out = {}
    for slug, spec in nexin.games().items():
        t0 = time.perf_counter()
        try:
            spec.game_class()
            if slug in FIRST_MATCH:
                _match(spec)
        except Exception:
            log.exception("%s didn't load at the start", slug)
            continue
        out[slug] = time.perf_counter() - t0
    return out


def freeze() -> int:
    """What is loaded stays for good: the garbage collector needn't look through it again (25 ms each time, for every room
    of the pod; 3.6 ms with a match running after this). The collector stays on for what the matches make. Never while a
    room exists: its match would never be freed. How many objects that is."""
    from .room import ROOMS
    if ROOMS:
        return 0
    gc.collect()  # the throwaway match goes first
    gc.freeze()
    return gc.get_freeze_count()


def start_if_configured() -> bool:
    """Once a process, before the pod registers with the matchmaker."""
    global _done
    if _done or not wanted():
        return False
    _done = True
    t0 = time.perf_counter()
    try:
        from . import room  # noqa: F401  (what every room needs, whatever the game)
        took = load()
        metrics.LOAD_SECONDS.update(took)
        frozen = freeze()
    except Exception:
        log.exception("loading at the start failed: games load with their first room")
        return False
    log.info("loaded %d of %d games in %.1f s (%s), %d objects frozen", len(took), len(nexin.games()), time.perf_counter() - t0,
             ", ".join(f"{s} {v:.1f}" for s, v in sorted(took.items(), key=lambda e: -e[1])[:3]), frozen)
    return True
