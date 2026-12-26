"""The numbers behind the "Nexin stats" dashboard, for Prometheus (docs/monitoring.md).

  nexin_play_sessions{game, window}   sessions with someone playing
  nexin_play_minutes{game, window}    person-minutes played
  nexin_feedback_posted{game, window} feedback sent, whatever its status

window is "1d" or "7d", counted back from now in whole clock hours for play. Read from the database at scrape time, so
they survive restarts. Served on METRICS_PORT (set only in the cluster; no Ingress routes it)."""
import logging
import os
from datetime import timedelta

from django.db import connection
from django.db.models import Count, Sum
from django.utils import timezone

log = logging.getLogger(__name__)

WINDOWS = {"1d": timedelta(days=1), "7d": timedelta(days=7)}
# feedback that isn't about one game
FEEDBACK_KIND_NAMES = {"platform": "Launcher", "art": "Art pages", "pitch": "New game ideas"}


def read_stats(now=None) -> dict:
    """{metric: {(game, window): value}}. A game seen in the past week also gets its zeros for the past day."""
    from .models import Feedback, PlayHour
    now = now or timezone.now()
    out = {"sessions": {}, "minutes": {}, "feedback": {}}
    for window, span in WINDOWS.items():
        plays = PlayHour.objects.filter(hour__gt=now - span, hour__lte=now).values("game_name").annotate(
            n=Count("session_id", distinct=True), s=Sum("person_seconds"))
        for r in plays:
            out["sessions"][(r["game_name"], window)] = r["n"]
            out["minutes"][(r["game_name"], window)] = r["s"] / 60
        posted = Feedback.objects.filter(created_at__gt=now - span).values("kind", "game_name").annotate(n=Count("id"))
        for r in posted:
            key = (FEEDBACK_KIND_NAMES.get(r["kind"]) or r["game_name"] or "Unknown game", window)
            out["feedback"][key] = out["feedback"].get(key, 0) + r["n"]
    for values in out.values():
        for game in {g for g, _ in values}:
            for window in WINDOWS:
                values.setdefault((game, window), 0)
    return out


class StatsCollector:
    def collect(self):
        from prometheus_client.core import GaugeMetricFamily
        try:
            stats = read_stats()
        except Exception:
            log.exception("stats: database not readable")
            return  # no numbers rather than wrong ones
        finally:
            connection.close()  # the scrape runs in a thread of its own, outside Django's request cycle
        for key, name, text in (
                ("sessions", "nexin_play_sessions", "Sessions with someone playing"),
                ("minutes", "nexin_play_minutes", "Person-minutes played"),
                ("feedback", "nexin_feedback_posted", "Feedback posted")):
            family = GaugeMetricFamily(name, text, labels=["game", "window"])
            for (game, window), value in sorted(stats[key].items()):
                family.add_metric([game, window], value)
            yield family

    def describe(self):
        return []  # registering must not query the database


_started = False


def start_if_configured() -> bool:
    """Serve /metrics on METRICS_PORT once per process. Called by config/asgi.py only: not by manage.py commands."""
    global _started
    port = os.environ.get("METRICS_PORT")
    if _started or not port:
        return False
    from prometheus_client import REGISTRY, start_http_server
    REGISTRY.register(StatsCollector())
    start_http_server(int(port))
    _started = True
    return True
