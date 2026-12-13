"""Player feedback API (docs/matchmaker-spec.md §12 step 1, docs/tech/player-feedback.md F1-F7).

Requests carry X-Forwarded-For the way our chain builds it: "<client>, <traefik peer>" (NUM_PROXIES = 2).
"""
import datetime
import json

import pytest
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import Feedback
from api.v2 import feedback as fb
from api.v2.registry import REGISTRY

URL = "/api/v2/feedback"
UPDATES = "/api/v2/updates"
HOP = "10.42.1.1"
NOW = 1_000_000.0


def xff(ip, spoof=None):
    return ", ".join(([spoof] if spoof else []) + [ip, HOP])


def browser(name="Ann", ip="203.0.113.5"):
    c = APIClient(HTTP_X_FORWARDED_FOR=xff(ip))
    if name:
        assert c.post("/api/v2/identity/alias", {"name": name}, format="json").status_code == 201
    return c


def send(c, body=None, **kw):
    return c.post(URL, body if body is not None else {"kind": "platform", "body": "More games please"},
                  format="json", **kw)


@pytest.fixture(autouse=True)
def live_games(monkeypatch):
    REGISTRY.__init__()
    monkeypatch.setattr(fb, "_now", lambda: NOW)
    REGISTRY.register(game_id="g1", name="Checkers", frontend_url="https://game.loki-console.com",
                      control_url="http://x/", control_token="c" * 40, mode="creatable", roster="locked",
                      players_min=2, players_max=2, watchers_max=0, settings_schema=[], now=NOW)
    yield
    REGISTRY.__init__()


def pending(n, identity_id="alias-other", **kw):
    Feedback.objects.bulk_create([Feedback(kind="platform", body="x", identity_id=identity_id, name="Bo",
                                           identity_kind="alias", **kw) for _ in range(n)])


# ------------------------------------------------------------------------------------------------- each kind
@pytest.mark.django_db
@pytest.mark.parametrize("body,target", [
    ({"kind": "platform", "body": "Dark mode"}, "Nexin"),
    ({"kind": "game", "body": "Flying kings", "game_name": "Checkers"}, "Checkers"),
    ({"kind": "pitch", "body": "Chess but with dice", "title": "Dice Chess"}, "Nexin"),
], ids=["platform", "game", "pitch"])
def test_each_kind_is_stored_pending_with_its_target(body, target):
    c = browser("Ann")
    r = send(c, body)
    assert r.status_code == 201
    assert set(r.json()) == {"id"}
    item = Feedback.objects.get(id=r.json()["id"])
    assert (item.kind, item.body, item.target, item.status, item.name, item.identity_kind) == (
        body["kind"], body["body"], target, "pending", "Ann", "alias")
    assert item.identity_id.startswith("alias-")
    assert item.title == body.get("title", "") and item.game_name == body.get("game_name", "")


@pytest.mark.django_db
def test_identity_comes_from_the_cookie_not_the_body():
    c = browser("Ann")
    r = send(c, {"kind": "platform", "body": "hi", "name": "Admin", "identity_id": "discord-1",
                 "identity_kind": "discord", "status": "accepted", "headline": "x"})
    item = Feedback.objects.get(id=r.json()["id"])
    assert (item.name, item.identity_kind, item.status, item.headline) == ("Ann", "alias", "pending", "")
    assert item.identity_id != "discord-1"


@pytest.mark.django_db
def test_anonymous_is_401():
    r = send(browser(None))
    assert r.status_code == 401
    assert not Feedback.objects.exists()


@pytest.mark.django_db
def test_tampered_cookie_is_401():
    c = browser("Ann")
    raw = c.cookies["nexin_identity"].value
    c.cookies["nexin_identity"] = raw[:-3] + ("AAA" if not raw.endswith("AAA") else "BBB")
    assert send(c).status_code == 401


@pytest.mark.django_db
def test_anonymous_watcher_identity_is_401():
    from api.v2 import identity as ident
    c = APIClient(HTTP_X_FORWARDED_FOR=xff("203.0.113.5"))
    c.cookies[ident.COOKIE] = ident.dumps(ident.anonymous_watcher())
    assert send(c).status_code == 401


# ------------------------------------------------------------------------------------------------ validation
@pytest.mark.django_db
@pytest.mark.parametrize("body", [
    {"kind": "bug", "body": "x"},
    {"kind": "platform", "body": ""},
    {"kind": "platform", "body": "   \n "},
    {"kind": "platform", "body": "x" * 2001},
    {"kind": "platform"},
    {"kind": "platform", "body": ["x"]},
    {"kind": "game", "body": "x", "game_name": "Nope"},
    {"kind": "game", "body": "x"},
    {"kind": "game", "body": "x", "game_name": "C" * 65},
    {"kind": "platform", "body": "x", "game_name": "Checkers"},
    {"kind": "platform", "body": "x", "title": "Hi"},
    {"kind": "game", "body": "x", "game_name": "Checkers", "title": "Hi"},
    {"kind": "pitch", "body": "x"},
    {"kind": "pitch", "body": "x", "title": "T" * 81},
    ["platform"],
], ids=["bad-kind", "empty", "blank", "overlong", "no-body", "list-body", "unknown-game", "game-without-name",
        "long-game-name", "game-name-on-platform", "title-on-platform", "title-on-game", "pitch-no-title",
        "long-title", "not-an-object"])
def test_bad_input_is_400_with_a_fixed_message(body):
    r = send(browser(), body)
    assert r.status_code == 400
    detail = r.json()["detail"]
    assert detail in fb.ERRORS.values()
    assert "Nope" not in detail and "bug" not in detail
    assert not Feedback.objects.exists()


@pytest.mark.django_db
def test_body_of_exactly_2000_is_fine():
    assert send(browser(), {"kind": "platform", "body": "x" * 2000}).status_code == 201


@pytest.mark.django_db
def test_malformed_json_is_400_without_echo():
    r = browser().post(URL, data='{"kind": "platform", "body": <script>', content_type="application/json")
    assert r.status_code == 400
    assert r.json()["detail"] == fb.ERRORS["json"]


@pytest.mark.django_db
@pytest.mark.parametrize("fmt", ["multipart", None])
def test_not_json_is_415(fmt):
    c = browser()
    if fmt:
        r = c.post(URL, {"kind": "platform", "body": "hi"}, format=fmt)
    else:
        r = c.post(URL, "kind=platform&body=hi", content_type="application/x-www-form-urlencoded")
    assert r.status_code == 415
    assert not Feedback.objects.exists()


@pytest.mark.django_db
@pytest.mark.parametrize("origin", ["https://game.loki-console.com", "https://arcade.loki-console.com",
                                    "https://evil.example", "null"])
def test_other_origins_are_403(origin):
    assert send(browser(), HTTP_ORIGIN=origin).status_code == 403
    assert not Feedback.objects.exists()


@pytest.mark.django_db
def test_the_launcher_origin_and_no_origin_are_fine():
    c = browser()
    assert send(c, HTTP_ORIGIN="https://matchmaker.loki-console.com").status_code == 201
    assert send(c).status_code == 201


@pytest.mark.django_db
def test_request_over_8kb_is_413():
    r = send(browser(), {"kind": "platform", "body": "x" * 1000, "pad": "y" * 8200})
    assert r.status_code == 413
    assert not Feedback.objects.exists()


@pytest.mark.django_db
def test_control_and_bidi_characters_are_stripped():
    c = browser("Ann")
    r = send(c, {"kind": "pitch", "title": "Evil‮Game\x00\x1b[31m", "body": "a\x00b\x07c\r\nd⁦e⁩\x9b\x7ff"})
    item = Feedback.objects.get(id=r.json()["id"])
    assert item.body == "abc\ndef"
    assert item.title == "EvilGame[31m"


@pytest.mark.django_db
def test_control_and_bidi_characters_are_stripped_from_the_stored_name():
    c = browser("Ann‮\x07Bob")
    r = send(c)
    assert Feedback.objects.get(id=r.json()["id"]).name == "AnnBob"


# -------------------------------------------------------------------------------------------------- throttles
# Owner 2026-12-13: feedback must not be tightly limited. 30/hour per identity, 120/hour per IP (a household behind one
# NAT fits), and only successful submissions count.
def rates(monkeypatch, ip=None, identity=None):
    from rest_framework.throttling import SimpleRateThrottle
    if ip:
        monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "v2_feedback_ip", ip)
    if identity:
        monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "v2_feedback_identity", identity)


def test_rates_are_loose():
    assert (fb.FeedbackIPThrottle().num_requests, fb.FeedbackIPThrottle().duration) == (120, 3600)
    assert (fb.FeedbackIdentityThrottle().num_requests, fb.FeedbackIdentityThrottle().duration) == (30, 3600)
    assert fb.FeedbackIdentityThrottle().parse_rate("5/10m") == (5, 600)
    assert fb.UpdatesThrottle().parse_rate("120/min") == (120, 60)


@pytest.mark.django_db
def test_ten_posts_in_a_row_succeed():
    c = browser()
    for i in range(10):
        assert send(c, {"kind": "platform", "body": f"idea {i}"}).status_code == 201


@pytest.mark.django_db
def test_rejected_requests_never_use_up_quota():
    c = browser()
    for _ in range(8):  # 40 rejections: more than the 30/hour identity quota
        assert send(c, {"kind": "bug", "body": "x"}).status_code == 400
        assert c.post(URL, {"kind": "platform", "body": "x"}, format="multipart").status_code == 415
        assert send(c, HTTP_ORIGIN="https://game.loki-console.com").status_code == 403
        assert send(c, {"kind": "platform", "body": "x", "pad": "y" * 9000}).status_code == 413
        assert send(browser(None)).status_code == 401
    for _ in range(30):
        assert send(c).status_code == 201


@pytest.mark.django_db
def test_31st_post_in_an_hour_from_one_identity_is_429_with_retry_after():
    c = browser()
    for _ in range(30):
        assert send(c).status_code == 201
    r = send(c)
    assert r.status_code == 429
    assert 0 < int(r["Retry-After"]) <= 3600
    assert Feedback.objects.count() == 30


@pytest.mark.django_db
def test_new_aliases_from_the_same_ip_stop_at_120_an_hour():
    for name in ("A", "B", "C", "D"):
        c = browser(name)
        for _ in range(30):
            assert send(c).status_code == 201
    r = send(browser("E"))  # new identity, same real IP
    assert r.status_code == 429
    assert "Retry-After" in r


@pytest.mark.django_db
def test_changing_the_leading_xff_entry_does_not_reset(monkeypatch):
    rates(monkeypatch, ip="3/h")
    for i in range(3):
        c = browser(f"P{i}")
        assert send(c, HTTP_X_FORWARDED_FOR=xff("203.0.113.5", spoof=f"198.51.100.{i}")).status_code == 201
    c = browser("Q")
    assert send(c, HTTP_X_FORWARDED_FOR=xff("203.0.113.5", spoof="198.51.100.99")).status_code == 429


@pytest.mark.django_db
def test_same_identity_from_a_new_ip_is_still_limited(monkeypatch):
    rates(monkeypatch, identity="3/h")
    c = browser("Ann", ip="203.0.113.5")
    for _ in range(3):
        assert send(c).status_code == 201
    assert send(c, HTTP_X_FORWARDED_FOR=xff("203.0.113.77")).status_code == 429


@pytest.mark.django_db
def test_other_players_have_their_own_buckets(monkeypatch):
    rates(monkeypatch, ip="3/h", identity="3/h")
    c = browser("Ann")
    for _ in range(4):
        send(c)
    assert send(browser("Bo", ip="203.0.113.6")).status_code == 201


@pytest.mark.django_db
def test_alias_creation_is_limited_to_ten_a_minute_per_ip():
    c = APIClient(HTTP_X_FORWARDED_FOR=xff("203.0.113.5"))
    for _ in range(10):
        assert c.post("/api/v2/identity/alias", {"name": "A"}, format="json").status_code == 201
    assert c.post("/api/v2/identity/alias", {"name": "A"}, format="json").status_code == 429


# ------------------------------------------------------------------------------------------------------ caps
@pytest.mark.django_db
def test_fifty_pending_per_identity():
    c = browser("Ann")
    me = Feedback.objects.get(id=send(c).json()["id"]).identity_id
    pending(49, identity_id=me)
    from django.core.cache import cache
    cache.clear()  # the cap, not the rate limit
    r = send(c)
    assert r.status_code == 429
    assert Feedback.objects.filter(identity_id=me).count() == 50
    Feedback.objects.filter(identity_id=me).update(status="declined")  # decided items don't count
    assert send(c).status_code == 201


@pytest.mark.django_db
def test_thousand_pending_in_total_is_503(caplog):
    pending(999)
    pending(5, status="accepted")
    c = browser("Ann")
    assert send(c).status_code == 201
    r = send(c)
    assert r.status_code == 503
    assert r.json()["detail"] == "Feedback is full, try later."
    assert "feedback full" in caplog.text
    assert Feedback.objects.filter(status="pending").count() == 1000


# -------------------------------------------------------------------------------------------------- database
@pytest.mark.django_db
@pytest.mark.parametrize("field,value", [("kind", "bug"), ("status", "maybe"), ("body", "x" * 2001)])
def test_database_refuses_what_the_api_would(field, value):
    item = Feedback(kind="platform", body="x", identity_id="a", name="A", identity_kind="alias")
    setattr(item, field, value)
    with pytest.raises(IntegrityError), transaction.atomic():
        item.save()


@pytest.mark.django_db
def test_indexes_exist():
    with connection.cursor() as cur:
        cur.execute("select indexname, indexdef from pg_indexes where tablename = 'api_feedback'")
        defs = dict(cur.fetchall())
    assert "(status, created_at)" in defs["api_feedback_status_created"]
    assert "(identity_id, status)" in defs["api_feedback_identity_status"]


@pytest.mark.django_db(transaction=True)
def test_migration_applies_on_0014_data_and_reverses():
    ex = MigrationExecutor(connection)
    ex.migrate([("api", "0014_add_app_supported_modes")])
    apps = ex.loader.project_state([("api", "0014_add_app_supported_modes")]).apps
    User = apps.get_model("api", "User")
    App = apps.get_model("api", "App")
    owner = User.objects.create(email="o@example.com", username="owner", password="x")
    App.objects.create(name="Checkers", description="", created_by=owner, app_secret="x")
    assert "api_feedback" not in connection.introspection.table_names()

    ex = MigrationExecutor(connection)
    ex.loader.build_graph()
    ex.migrate([("api", "0015_feedback")])
    assert "api_feedback" in connection.introspection.table_names()
    apps = ex.loader.project_state([("api", "0015_feedback")]).apps
    assert apps.get_model("api", "App").objects.filter(name="Checkers").exists()
    apps.get_model("api", "Feedback").objects.create(kind="game", body="x", identity_id="a", name="A",
                                                     identity_kind="alias", game_name="Checkers")

    ex = MigrationExecutor(connection)
    ex.loader.build_graph()
    ex.migrate([("api", "0014_add_app_supported_modes")])  # reversible
    assert "api_feedback" not in connection.introspection.table_names()
    ex = MigrationExecutor(connection)
    ex.loader.build_graph()
    ex.migrate(ex.loader.graph.leaf_nodes())


# --------------------------------------------------------------------------------------------------- updates
def decided(status="accepted", days_ago=1, headline="Flying kings", shipped_on=None, **kw):
    return Feedback.objects.create(
        kind="game", game_name="Checkers", target="Checkers", body="secret body", title="", identity_id="alias-x",
        name="Ann", identity_kind="alias", status=status, headline=headline, note="private note",
        decided_at=timezone.now() - datetime.timedelta(days=days_ago), shipped_on=shipped_on, **kw)


@pytest.mark.django_db
def test_updates_exact_keys_and_values():
    decided("accepted")
    decided("shipped", headline="Undo button", shipped_on=datetime.date(2026, 12, 13))
    r = APIClient().get(UPDATES)
    assert r.status_code == 200
    assert r["Cache-Control"] == "public, max-age=30"
    items = r.json()
    assert all(set(i) == {"target", "headline", "name", "status", "shipped_on"} for i in items)
    assert sorted((i["status"], i["headline"], i["shipped_on"], i["target"], i["name"]) for i in items) == [
        ("accepted", "Flying kings", None, "Checkers", "Ann"),
        ("shipped", "Undo button", "2026-12-13", "Checkers", "Ann")]
    raw = json.dumps(items)
    for secret in ("secret body", "private note", "alias-x", "alias"):
        assert secret not in raw.replace('"name"', "")


@pytest.mark.django_db
def test_updates_hide_pending_declined_and_hidden():
    for s in ("pending", "declined", "hidden"):
        decided(s)
    assert APIClient().get(UPDATES).json() == []


@pytest.mark.django_db
def test_updates_are_bounded_to_365_days_and_200_items():
    decided(days_ago=366, headline="Too old")
    decided(days_ago=364, headline="Still here")
    for i in range(205):
        decided(days_ago=2, headline=f"Item {i}")
    items = APIClient().get(UPDATES).json()
    assert len(items) == 200
    assert "Too old" not in {i["headline"] for i in items}
    assert items[0]["headline"].startswith("Item")  # newest decision first


@pytest.mark.django_db
def test_updates_throttled_at_120_a_minute():
    c = APIClient(HTTP_X_FORWARDED_FOR=xff("203.0.113.5"))
    for _ in range(120):
        assert c.get(UPDATES).status_code == 200
    r = c.get(UPDATES)
    assert r.status_code == 429 and "Retry-After" in r


@pytest.mark.django_db
def test_no_http_way_to_change_feedback():
    item = decided("pending")
    for method in ("put", "patch", "delete"):
        assert getattr(APIClient(), method)(URL).status_code == 405
    assert APIClient().post(UPDATES, {}, format="json").status_code == 405
    item.refresh_from_db()
    assert item.status == "pending"


# ---------------------------------------------------------------------------------------------------- cost (P2)
@pytest.mark.django_db
def test_post_is_one_count_and_one_insert(django_assert_num_queries):
    c = browser()
    with django_assert_num_queries(2):
        assert send(c).status_code == 201


@pytest.mark.django_db
def test_updates_is_one_query(django_assert_num_queries):
    decided("accepted")
    with django_assert_num_queries(1):
        assert APIClient().get(UPDATES).status_code == 200
