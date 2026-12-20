"""Feedback forms defend against common attacks (feedback 87db9873, docs/tech/player-feedback.md F1-F11 + FH1-FH6).

Each defense has a test here: markup and SQL fragments are stored as inert text, controls/bidi are stripped from every
stored field (names too), oversize and malformed bodies are refused, cross-site writes are refused, rate limits trip,
the review command never lets player text reach the terminal as escape sequences, and no player-text path uses raw SQL.
"""
import io
import pathlib
import re

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient
from rest_framework.throttling import SimpleRateThrottle

from api.models import ArtApproval, Feedback
from api.tests.test_v2_feedback import URL, browser, live_games, send  # noqa: F401 (live_games: autouse fixture)
from api.v2 import identity as ident
from api.v2.text import clean_text

APPROVE = "/api/v2/art/approve"
SOUND = {"art_page": "sounds", "art_item": "arcade.chonk_throw"}
XSS = '<script>alert(1)</script><img src=x onerror=alert(2)> <a href="javascript:alert(3)">hi</a>'
SQL = "'; DROP TABLE api_feedback; -- \" OR 1=1 /* ${x} %s {0}"


def run(*args):
    out = io.StringIO()
    call_command("feedback", *args, stdout=out)
    return out.getvalue()


# ---------------------------------------------------------------------------------------------- inert storage
@pytest.mark.django_db
@pytest.mark.parametrize("text", [XSS, SQL])
def test_markup_and_sql_fragments_are_stored_verbatim_as_text(text):
    c = browser()
    r = send(c, {"kind": "pitch", "title": text[:80], "body": text})
    assert r.status_code == 201
    f = Feedback.objects.get()
    assert f.body == text and f.title == text[:80].strip()
    assert Feedback.objects.count() == 1  # the table is still there and nothing else happened


@pytest.mark.django_db
def test_sql_fragment_in_name_is_just_a_name():
    c = APIClient(HTTP_X_FORWARDED_FOR="203.0.113.5, 10.42.1.1")
    assert c.post("/api/v2/identity/alias", {"name": "x'); DROP TABLE--"}, format="json").status_code == 201
    assert send(c).status_code == 201
    assert Feedback.objects.get().name == "x'); DROP TABLE--"


# ------------------------------------------------------------------------------------------- names are cleaned
@pytest.mark.django_db
def test_alias_name_drops_controls_and_bidi_overrides():
    c = APIClient(HTTP_X_FORWARDED_FOR="203.0.113.5, 10.42.1.1")
    r = c.post("/api/v2/identity/alias", {"name": "An\u202en\x1b[31m\x00 \u2066Bo"}, format="json")
    assert r.status_code == 201
    assert r.json()["name"] == "Ann[31m Bo"
    assert c.get("/api/v2/identity/me").json()["name"] == "Ann[31m Bo"


@pytest.mark.django_db
def test_alias_of_only_controls_is_refused():
    c = APIClient(HTTP_X_FORWARDED_FOR="203.0.113.5, 10.42.1.1")
    assert c.post("/api/v2/identity/alias", {"name": "\u202e\x1b\x07"}, format="json").status_code == 400


def test_clean_text_turns_unicode_line_breaks_into_newlines():
    assert clean_text("a\u2028b\u2029c", multiline=True) == "a\nb\nc"
    assert clean_text("a\u2028b", multiline=False) == "a b"
    assert ident.clean_name(" a \u2028 b ") == "a b"


# --------------------------------------------------------------------------------------------- feedback POST
@pytest.mark.django_db
def test_feedback_cross_site_fetch_without_origin_is_403():
    r = send(browser(), HTTP_SEC_FETCH_SITE="cross-site")
    assert r.status_code == 403
    assert not Feedback.objects.exists()


@pytest.mark.django_db
def test_feedback_same_site_subdomain_fetch_without_origin_is_403():
    assert send(browser(), HTTP_SEC_FETCH_SITE="same-site").status_code == 403


@pytest.mark.django_db
def test_feedback_errors_never_echo_the_input():
    c = browser()
    r = c.post(URL, {"kind": "<script>x</script>", "body": "y"}, format="json")
    assert r.status_code == 400 and "<script>" not in r.content.decode()
    r = c.post(URL, "{not json <script>", content_type="application/json")
    assert r.status_code == 400 and "<script>" not in r.content.decode()


# ------------------------------------------------------------------------------------------------ Approve POST
def approver(name="Ann"):
    c = APIClient(HTTP_X_FORWARDED_FOR="203.0.113.5, 10.42.1.1")
    assert c.post("/api/v2/identity/alias", {"name": name}, format="json").status_code == 201
    return c


@pytest.mark.django_db
def test_approve_form_encoded_is_415():
    assert approver().post(APPROVE, SOUND).status_code == 415  # multipart, what a cross-site form could send
    assert approver().post(APPROVE, "art_page=sounds", content_type="text/plain").status_code == 415
    assert not ArtApproval.objects.exists()


@pytest.mark.django_db
def test_approve_oversize_is_413():
    r = approver().post(APPROVE, {**SOUND, "pad": "x" * 2000}, format="json")
    assert r.status_code == 413
    assert not ArtApproval.objects.exists()


@pytest.mark.django_db
def test_approve_cross_site_fetch_without_origin_is_403():
    assert approver().post(APPROVE, SOUND, format="json", HTTP_SEC_FETCH_SITE="cross-site").status_code == 403


@pytest.mark.django_db
def test_approve_malformed_json_is_400_without_echo():
    r = approver().post(APPROVE, "{<script>", content_type="application/json")
    assert r.status_code == 400 and "<script>" not in r.content.decode()


@pytest.mark.django_db
def test_approve_per_ip_throttle_covers_fresh_aliases(monkeypatch):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "v2_approve_ip", "3/min")
    codes = [approver(f"P{i}").post(APPROVE, SOUND, format="json").status_code for i in range(4)]
    assert codes == [201, 201, 201, 429]


def test_approve_ip_rate_is_set():
    from django.conf import settings
    assert settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["v2_approve_ip"] == "120/min"


@pytest.mark.django_db
def test_feedback_rate_limit_trips_with_retry_after(monkeypatch):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "v2_feedback_identity", "2/h")
    c = browser()
    assert [send(c).status_code for _ in range(3)] == [201, 201, 429]
    assert send(c).has_header("Retry-After")


# --------------------------------------------------------------------------------------------- review command
@pytest.mark.django_db
def test_command_output_has_no_terminal_escapes_from_any_player_field():
    hostile = "\x1b]52;c;ZWNobyBoaQ==\x07\x1b[2J\u2028\u202e"
    Feedback.objects.create(kind="pitch", title="T" + hostile, body="B" + hostile, identity_id="alias-1",
                            name="N" + hostile[:20], identity_kind="alias", target="Nexin")
    f = Feedback.objects.get()
    out = run("list") + run("show", str(f.id)[:8])
    for ch in ("\x1b", "\x07", "\u2028", "\u202e"):
        assert ch not in out


# ---------------------------------------------------------------------------------------------- no raw SQL
def test_no_raw_sql_with_interpolation_anywhere():
    """ORM only: the few RawSQL expressions (Discord LFG end time) are constant strings with an empty params list."""
    root = pathlib.Path(__file__).resolve().parents[1]
    offenders = []
    for p in root.rglob("*.py"):
        if "tests" in p.parts or "migrations" in p.parts:
            continue
        src = p.read_text()
        if re.search(r"\.raw\(|\.extra\(|cursor\(\)|\.execute\(", src):
            offenders.append(str(p))
        for m in re.finditer(r"RawSQL\(\s*([^,]+),\s*([^,]+),", src):
            if not m.group(1).strip().startswith('"') or "{" in m.group(1) or "%" in m.group(1) \
                    or m.group(2).strip() != "[]":
                offenders.append(f"{p}: {m.group(0)}")
    assert offenders == []
