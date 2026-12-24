"""GET /api/v2/feedback/queue: the public list of feedback not yet done (owner, feedback d63a2560)."""
import datetime

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework.throttling import SimpleRateThrottle

from api.models import Feedback
from api.v2 import feedback as fb

QUEUE = "/api/v2/feedback/queue"
KEYS = {"kind", "status", "target", "game_name", "title", "art_page", "art_item", "headline", "name", "body",
        "created_at"}


def client():
    return APIClient(HTTP_X_FORWARDED_FOR="203.0.113.5, 10.42.1.1")


def item(body="Dark mode please", status="pending", **kw):
    d = dict(kind="platform", target="Nexin", identity_id="alias-secret-1", name="Ann", identity_kind="alias")
    d.update(kw)
    return Feedback.objects.create(body=body, status=status, **d)


@pytest.mark.django_db
def test_lists_pending_and_accepted_only():
    for s in ("pending", "accepted", "declined", "shipped", "hidden"):
        item(f"text {s}", status=s, headline="Planned thing" if s in ("accepted", "shipped") else "")
    r = client().get(QUEUE)
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 2
    assert sorted(i["status"] for i in body["items"]) == ["accepted", "pending"]
    assert {i["body"] for i in body["items"]} == {"text pending", "text accepted"}


@pytest.mark.django_db
def test_exact_keys_no_private_data():
    item(note="private note", kind="art", art_page="menagerie", art_item="fang-wolf", art_view="clip=run",
         target="Nexin")
    r = client().get(QUEUE)
    (i,) = r.json()["items"]
    assert set(i) == KEYS
    raw = r.content.decode()
    for secret in ("alias-secret-1", "private note", "clip=run", "identity", "203.0.113.5"):
        assert secret not in raw
    assert str(Feedback.objects.get().id) not in raw
    assert i["art_page"] == "menagerie" and i["art_item"] == "fang-wolf"


@pytest.mark.django_db
def test_shows_headline_target_date_and_title():
    f = item("Kings fly", kind="game", game_name="Checkers", target="Checkers", status="accepted",
             headline="Flying kings", decided_at=timezone.now())
    item("idea", kind="pitch", title="Dice Chess")
    items = {i["kind"]: i for i in client().get(QUEUE).json()["items"]}
    g = items["game"]
    assert (g["headline"], g["target"], g["game_name"]) == ("Flying kings", "Checkers", "Checkers")
    assert g["created_at"] == f.created_at.date().isoformat()
    assert items["pitch"]["title"] == "Dice Chess" and items["pitch"]["headline"] == ""


@pytest.mark.django_db
def test_newest_first_and_paged():
    for n in range(5):
        f = item(f"n{n}")
        Feedback.objects.filter(pk=f.pk).update(created_at=timezone.now() - datetime.timedelta(days=10 - n))
    c = client()
    first = c.get(QUEUE, {"limit": 2}).json()
    assert [i["body"] for i in first["items"]] == ["n4", "n3"]
    assert (first["total"], first["offset"], first["limit"]) == (5, 0, 2)
    rest = c.get(QUEUE, {"limit": 2, "offset": 4}).json()
    assert [i["body"] for i in rest["items"]] == ["n0"]


@pytest.mark.django_db
@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 51}, {"limit": "x"}, {"offset": -1},
                                    {"offset": "1e3"}, {"limit": "<script>"}, {"offset": 999999}])
def test_bad_paging_is_400_without_echo(params):
    r = client().get(QUEUE, params)
    assert r.status_code == 400
    assert "<script>" not in r.content.decode()


@pytest.mark.django_db
def test_default_limit_and_cache_header():
    for _ in range(fb.QUEUE_LIMIT + 3):
        item()
    r = client().get(QUEUE)
    assert len(r.json()["items"]) == fb.QUEUE_LIMIT
    assert r["Cache-Control"] == "public, max-age=30"


@pytest.mark.django_db
def test_markup_is_returned_as_plain_json_text():
    item('<script>alert(1)</script><img src=x onerror=alert(2)>', name="<b>Ann</b>")
    r = client().get(QUEUE)
    assert r["Content-Type"].startswith("application/json")
    (i,) = r.json()["items"]
    assert i["body"] == '<script>alert(1)</script><img src=x onerror=alert(2)>'
    assert i["name"] == "<b>Ann</b>"


@pytest.mark.django_db
def test_old_rows_with_controls_are_cleaned_on_the_way_out():
    item("a\x1bb\u202ec", name="N\u202ea", title="")
    (i,) = client().get(QUEUE).json()["items"]
    assert i["body"] == "abc" and i["name"] == "Na"


@pytest.mark.django_db
def test_two_queries():
    item()
    with CaptureQueriesContext(connection) as q:
        assert client().get(QUEUE).status_code == 200
    assert len(q) == 2


@pytest.mark.django_db
def test_rate_limited_per_ip(monkeypatch):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "v2_feedback_queue", "2/min")
    c = client()
    assert [c.get(QUEUE).status_code for _ in range(3)] == [200, 200, 429]


def test_queue_rate_is_set():
    from django.conf import settings
    assert settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["v2_feedback_queue"] == "60/min"


@pytest.mark.django_db
def test_read_only():
    c = client()
    assert c.post(QUEUE, {}, format="json").status_code == 405
    assert c.delete(QUEUE).status_code == 405
