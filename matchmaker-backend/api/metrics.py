"""The numbers behind the "Nexin stats" dashboard, for Prometheus (docs/monitoring.md).

  nexin_daily_sessions{game}   sessions with someone playing, past 24 hours
  nexin_daily_minutes{game}    person-minutes played, past 24 hours
  nexin_daily_feedback{game}   feedback sent in the past 24 hours, whatever its status (our test players' excluded)
  nexin_daily_players          different people who played anything, past 24 hours (DAU)
  nexin_monthly_players        the same, past 30 days (MAU)

The dashboard draws them over time (owner 2026-12-26: time charts, no numbers or bars), so each point is "the day up to
then". Play counts in whole clock hours. A game stays listed for a week after it was last played, at zero.
At most MAX_ROWS different `game` values, so the lines and the legend stay readable: the least played games of the week
are added up as "Other games" when there are more. (Until 2026-12-26 these were nexin_play_* with a `window` label;
renamed because the stored samples of the first day counted our own test runs.)

Read from the database at scrape time, so they survive restarts. Served on METRICS_PORT (set only in the cluster; no
Ingress routes it)."""
import logging
import os
from datetime import timedelta

from django.db import connection
from django.db.models import Count, Sum
from django.utils import timezone

log = logging.getLogger(__name__)

WINDOWS = {"1d": timedelta(days=1), "7d": timedelta(days=7)}
PLAYER_WINDOWS = {"1d": timedelta(days=1), "30d": timedelta(days=30)}
MAX_ROWS = 8  # lines per chart (grafana/make_stats.py)
OTHERS = "Other games"
NOT_A_GAME = "Website and art"  # feedback that isn't about one game


def read_stats(now=None) -> dict:
    """{metric: {(game, window): value}}, both windows for every game: "7d" only decides which games fold() keeps."""
    from .models import Feedback, PlayHour
    from .v2.identity import TEST_NAME, TEST_PREFIX
    now = now or timezone.now()
    out = {"sessions": {}, "minutes": {}, "feedback": {}}
    for window, span in WINDOWS.items():
        plays = PlayHour.objects.filter(hour__gt=now - span, hour__lte=now).values("game_name").annotate(
            n=Count("session_id", distinct=True), s=Sum("person_seconds"))
        for r in plays:
            out["sessions"][(r["game_name"], window)] = r["n"]
            out["minutes"][(r["game_name"], window)] = r["s"] / 60
        posted = Feedback.objects.filter(created_at__gt=now - span).exclude(identity_id__startswith=TEST_PREFIX).exclude(
            name__iregex=TEST_NAME).values("kind", "game_name").annotate(n=Count("id"))
        for r in posted:
            key = (r["game_name"] if r["kind"] == "game" and r["game_name"] else NOT_A_GAME, window)
            out["feedback"][key] = out["feedback"].get(key, 0) + r["n"]
    games = {g for values in out.values() for g, _ in values}
    for values in out.values():
        for game in games:  # every chart gets the same games in the same order, so a game has one colour everywhere
            for window in WINDOWS:
                values.setdefault((game, window), 0)
    return fold(out)


def fold(stats: dict) -> dict:
    """Keep the week's most played games (then most feedback) and add the rest up, so there are at most MAX_ROWS."""
    games = {g for values in stats.values() for g, _ in values} - {NOT_A_GAME}
    room = MAX_ROWS - any(g == NOT_A_GAME for values in stats.values() for g, _ in values)
    if len(games) <= room:
        return stats
    ranked = sorted(games, key=lambda g: (-stats["minutes"].get((g, "7d"), 0), -stats["feedback"].get((g, "7d"), 0), g))
    small = set(ranked[room - 1:])
    out = {}
    for name, values in stats.items():
        out[name] = {}
        for (game, window), value in values.items():
            key = (OTHERS if game in small else game, window)
            out[name][key] = out[name].get(key, 0) + value
    return out


def read_players(now=None) -> dict:
    from .models import ActivePlayer
    now = now or timezone.now()
    return {w: ActivePlayer.objects.filter(last_played__gt=now - span).count() for w, span in PLAYER_WINDOWS.items()}


class StatsCollector:
    def collect(self):
        from prometheus_client.core import GaugeMetricFamily
        try:
            stats, players = read_stats(), read_players()
        except Exception:
            log.exception("stats: database not readable")
            return  # no numbers rather than wrong ones
        finally:
            connection.close()  # the scrape runs in a thread of its own, outside Django's request cycle
        for key, name, text in (
                ("sessions", "nexin_daily_sessions", "Sessions with someone playing, past 24 hours"),
                ("minutes", "nexin_daily_minutes", "Person-minutes played, past 24 hours"),
                ("feedback", "nexin_daily_feedback", "Feedback posted, past 24 hours")):
            family = GaugeMetricFamily(name, text, labels=["game"])
            for (game, window), value in sorted(stats[key].items()):
                if window == "1d":
                    family.add_metric([game], value)
            yield family
        yield GaugeMetricFamily("nexin_daily_players", "Different people who played, past 24 hours", players["1d"])
        yield GaugeMetricFamily("nexin_monthly_players", "Different people who played, past 30 days", players["30d"])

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
