"""Play stats for the owner's dashboard: what counts as a session, how minutes add up, what Prometheus reads."""
from datetime import timedelta

import pytest
from django.db.models import Sum
from django.utils import timezone

from api import metrics, playstats
from api.models import ActivePlayer, Feedback, PlayHour
from api.playstats import PLAYSTATS, PlayStats
from api.v2.identity import is_test_id
from api.tests.test_v2 import app_client, beat, clock, fresh, make_app, register  # noqa: F401 (fixtures)

T0 = 1_800_000_000.0  # on a clock hour
pytestmark = pytest.mark.django_db


def snap(sid="s1", people=("a",), state="in_progress"):
    return {"session_id": sid, "state": state, "connected_players": list(people)}


def play(stats, start, seconds, *snaps, server="srv", game="Checkers"):
    """Heartbeats every 5 s from start to start + seconds, both included."""
    for i in range(int(seconds // 5) + 1):
        stats.heartbeat(server_id=server, game_name=game, snapshots=list(snaps), now=start + 5 * i)


def seconds(sid="s1"):
    return PlayHour.objects.filter(session_id=sid).aggregate(s=Sum("person_seconds"))["s"]


def test_minutes_are_per_person_and_written_when_the_session_ends():
    s = PlayStats()
    play(s, T0, 600, snap(people=("a", "b")))
    s.heartbeat(server_id="srv", game_name="Checkers", snapshots=[], now=T0 + 605)
    assert seconds() == 1200
    assert PlayHour.objects.get().game_name == "Checkers"


def test_a_session_counts_at_once_and_is_written_at_most_once_a_minute(django_assert_num_queries):
    s = PlayStats()
    s.heartbeat(server_id="srv", game_name="Een", snapshots=[snap()], now=T0)
    assert PlayHour.objects.count() == 1
    with django_assert_num_queries(0):
        play(s, T0 + 5, 50, snap())
    play(s, T0 + 60, 0, snap())
    assert seconds() == 60


@pytest.mark.parametrize("bad", [
    snap(people=()), snap(state="waiting"), snap(state="complete"), snap(sid=""), snap(sid="x" * 65),
    {"session_id": "s1", "state": "in_progress", "connected_players": 3}])
def test_sessions_nobody_plays_do_not_count(bad):
    play(PlayStats(), T0, 120, bad)
    assert not PlayHour.objects.exists()


def test_time_with_nobody_connected_and_long_silences_do_not_count():
    s = PlayStats()
    play(s, T0, 60, snap())
    play(s, T0 + 65, 30, snap(people=()))  # the last 5 s belong to the person who was still there
    play(s, T0 + 100, 60, snap())
    s.heartbeat(server_id="srv", game_name="Checkers", snapshots=[snap()], now=T0 + 260)  # 100 s without a heartbeat
    s.heartbeat(server_id="srv", game_name="Checkers", snapshots=[], now=T0 + 265)
    assert seconds() == 60 + 5 + 60 + playstats.GAP_MAX_SECONDS


def test_a_session_over_the_hour_has_a_row_per_hour():
    s = PlayStats()
    play(s, T0 + 3540, 120, snap())
    s.heartbeat(server_id="srv", game_name="Checkers", snapshots=[], now=T0 + 3665)
    assert PlayHour.objects.count() == 2 and seconds() == 120


def test_a_vanished_server_is_written_out_and_forgotten_by_another_servers_heartbeat():
    s = PlayStats()
    play(s, T0, 30, snap())
    s.heartbeat(server_id="other", game_name="Een", snapshots=[], now=T0 + 35)
    assert s._live  # still within the time a server may be silent
    s.heartbeat(server_id="other", game_name="Een", snapshots=[], now=T0 + 200)
    assert not s._live and seconds() == 30


def test_a_failed_write_is_kept_for_the_next_minute_and_never_raises(monkeypatch):
    s = PlayStats()
    with monkeypatch.context() as m:
        def down(*a, **k):
            raise RuntimeError("database down")
        m.setattr(PlayHour.objects, "get_or_create", down)
        play(s, T0, 60, snap())
        assert not PlayHour.objects.exists()
    play(s, T0 + 65, 60, snap())
    s.heartbeat(server_id="srv", game_name="Checkers", snapshots=[], now=T0 + 130)
    assert seconds() == 125


def test_the_heartbeat_endpoint_feeds_the_stats(clock):  # noqa: F811
    PLAYSTATS.__init__()
    c = app_client(make_app("Tower Defense"))
    server_id = register(c, name="Tower Defense").json()["server_id"]
    for _ in range(3):
        assert beat(c, server_id, snap("live-1")).status_code == 200
        clock.t += 5
    assert beat(c, server_id).status_code == 200
    row = PlayHour.objects.get()
    assert (row.session_id, row.game_name, row.person_seconds) == ("live-1", "Tower Defense", 10)


def feedback(kind, game="", age=timedelta(0), **extra):
    f = Feedback.objects.create(kind=kind, game_name=game, body="x", identity_id="i", name="n", identity_kind="alias",
                                **extra)
    Feedback.objects.filter(pk=f.pk).update(created_at=timezone.now() - age)


def test_stats_per_game_over_a_day_and_a_week():
    now = timezone.now()
    for sid, game, hours, secs in (("a", "Een", 1, 600), ("a", "Een", 2, 600), ("b", "Een", 3, 60),
                                   ("c", "Een", 50, 60), ("d", "Checkers", 100, 300), ("e", "Checkers", 200, 999)):
        PlayHour.objects.create(session_id=sid, game_name=game, hour=now - timedelta(hours=hours), person_seconds=secs)
    feedback("game", "Een")
    feedback("game", "Een", timedelta(days=3))
    feedback("platform")
    feedback("art", art_page="menagerie", age=timedelta(days=2))
    feedback("pitch", age=timedelta(days=8))
    got = metrics.read_stats(now + timedelta(seconds=1))
    zeros = {(g, w): 0 for g in ("Een", "Checkers", metrics.NOT_A_GAME) for w in ("1d", "7d")}  # one colour per game
    assert got["sessions"] == zeros | {("Een", "1d"): 2, ("Een", "7d"): 3, ("Checkers", "1d"): 0, ("Checkers", "7d"): 1}
    assert got["minutes"] == zeros | {("Een", "1d"): 21, ("Een", "7d"): 22, ("Checkers", "1d"): 0, ("Checkers", "7d"): 5}
    assert got["feedback"] == zeros | {("Een", "1d"): 1, ("Een", "7d"): 2, (metrics.NOT_A_GAME, "1d"): 1,
                                       (metrics.NOT_A_GAME, "7d"): 2}


def test_never_more_rows_than_fit_the_screen_and_totals_stay_right():
    now = timezone.now()
    for i in range(15):
        PlayHour.objects.create(session_id=f"s{i}", game_name=f"Game {i:02}", hour=now - timedelta(hours=1),
                                person_seconds=60 * (i + 1))
    feedback("platform")
    feedback("game", "Game 00")
    got = metrics.read_stats(now + timedelta(seconds=1))
    rows = {g for values in got.values() for g, _ in values}
    assert len(rows) == metrics.MAX_ROWS and {"Game 14", metrics.OTHERS, metrics.NOT_A_GAME} <= rows
    assert sum(v for (_, w), v in got["minutes"].items() if w == "7d") == 120
    assert sum(v for (_, w), v in got["sessions"].items() if w == "1d") == 15
    assert got["feedback"][(metrics.OTHERS, "7d")] == 1


def test_daily_and_monthly_players_are_different_people_across_games():
    s, now = PlayStats(), timezone.now()
    t = now.timestamp()
    play(s, t - 20 * 86400, 0, snap("old", people=("carol", "dave")))
    play(s, t - 600, 0, snap("x", people=("alice", "bob")))
    play(s, t - 300, 0, snap("y", people=("alice", "carol")), server="srv2", game="Een")
    assert metrics.read_players(now) == {"1d": 3, "30d": 4}
    assert metrics.read_players(now + timedelta(days=15)) == {"1d": 0, "30d": 3}


def test_someone_who_leaves_within_the_minute_still_counts():
    s = PlayStats()
    play(s, T0, 0, snap(people=("a",)))
    play(s, T0 + 5, 0, snap(people=("a", "b")))
    play(s, T0 + 10, 0, snap(people=("a",)))
    s.heartbeat(server_id="srv", game_name="Een", snapshots=[], now=T0 + 15)
    assert ActivePlayer.objects.count() == 2


BROWSER = "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/604.1"
AUTOMATED = [
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/156.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Claude/19.39161.7 "
    "Chrome/156.0.8078.129 Safari/537.36", "curl/8.7.1", ""]


def pick_name(agent, name="Zed"):
    from rest_framework.test import APIClient
    c = APIClient(HTTP_USER_AGENT=agent)
    return c, c.post("/api/v2/identity/alias", {"name": name}, format="json").json()["identity_id"]


@pytest.mark.parametrize("agent", AUTOMATED)
def test_automated_browsers_are_marked_and_never_counted(agent):
    _, robot = pick_name(agent)
    _, person = pick_name(BROWSER)
    s = PlayStats()
    play(s, T0, 60, snap("robots", people=(robot,)), snap("mixed", people=(robot, person)))
    assert set(PlayHour.objects.values_list("session_id", flat=True)) == {"mixed"}
    assert seconds("mixed") == 60 and ActivePlayer.objects.count() == 1


def test_a_test_name_marks_a_player_and_a_real_one_does_not():
    assert is_test_id(pick_name(BROWSER, "VerifierBot")[1]) and is_test_id(pick_name(BROWSER, "test 2")[1])
    assert not is_test_id(pick_name(BROWSER, "tps")[1]) and not is_test_id(pick_name(BROWSER, "Contest")[1])


def test_an_automated_browser_with_an_older_name_is_marked_and_a_person_keeps_their_id():
    c, person = pick_name(BROWSER)
    assert c.get("/api/v2/identity/me").json()["identity_id"] == person
    robot = c.get("/api/v2/identity/me", HTTP_USER_AGENT=AUTOMATED[1]).json()
    assert is_test_id(robot["identity_id"]) and robot["name"] == "Zed"
    assert c.get("/api/v2/identity/me", HTTP_USER_AGENT=AUTOMATED[1]).json() == robot  # once


def test_feedback_from_test_players_does_not_count():
    feedback("game", "Een")
    feedback("game", "Een")
    Feedback.objects.filter(pk=Feedback.objects.first().pk).update(name="VerifierBot")
    feedback("game", "Checkers")
    Feedback.objects.filter(game_name="Checkers").update(identity_id="alias-test-1")
    assert metrics.read_stats(timezone.now() + timedelta(seconds=1))["feedback"] == {("Een", "1d"): 1, ("Een", "7d"): 1}


def test_players_are_stored_only_as_a_hash():
    play(PlayStats(), T0, 0, snap(people=("alias:1234",)))
    row = ActivePlayer.objects.get()
    assert len(row.player) == 64 and "1234" not in row.player


def test_prometheus_output(monkeypatch):
    from prometheus_client import generate_latest
    from prometheus_client.core import CollectorRegistry
    monkeypatch.setattr(metrics, "read_stats", lambda: {
        "sessions": {("Texas Hold'em", "1d"): 2, ("Texas Hold'em", "7d"): 5}, "minutes": {}, "feedback": {}})
    monkeypatch.setattr(metrics, "read_players", lambda: {"1d": 3, "30d": 9})
    monkeypatch.setattr(metrics.connection, "close", lambda: None)
    reg = CollectorRegistry()
    reg.register(metrics.StatsCollector())
    text = generate_latest(reg).decode()
    assert [line for line in text.splitlines() if line.startswith("nexin_")] == [
        'nexin_daily_sessions{game="Texas Hold\'em"} 2.0', "nexin_daily_players 3.0", "nexin_monthly_players 9.0"]

    def down():
        raise RuntimeError("database down")
    monkeypatch.setattr(metrics, "read_stats", down)
    assert generate_latest(reg) == b""


def test_metrics_are_served_only_when_metrics_port_is_set(monkeypatch):
    import prometheus_client
    started = []
    monkeypatch.setattr(prometheus_client, "start_http_server", lambda port: started.append(port))
    monkeypatch.setattr(prometheus_client.REGISTRY, "register", lambda c: None)
    monkeypatch.setattr(metrics, "_started", False)
    monkeypatch.delenv("METRICS_PORT", raising=False)
    assert metrics.start_if_configured() is False and started == []
    monkeypatch.setenv("METRICS_PORT", "9102")
    assert metrics.start_if_configured() is True and started == [9102]
    assert metrics.start_if_configured() is False and started == [9102]
