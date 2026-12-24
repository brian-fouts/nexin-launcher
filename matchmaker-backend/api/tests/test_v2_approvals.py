"""Approve button on flagged art and sounds (owner 2026-12-20): open to every visitor with a name, like art feedback.
An approval is an untrusted note; the owner accepts or declines it in session (feedback approvals)."""
import io
from importlib import import_module

import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import CommandError
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import FEEDBACK_ART_PAGES, ArtApproval, User
from api.v2 import identity as ident

APPROVE = "/api/v2/art/approve"
SOUND = {"art_page": "sounds", "art_item": "arcade.chonk_throw"}


@pytest.fixture(autouse=True)
def _fresh_throttles():
    cache.clear()
    yield
    cache.clear()


def browser(name="Ann"):
    c = APIClient(HTTP_X_FORWARDED_FOR="203.0.113.5, 10.42.1.1")
    if name:
        r = c.post("/api/v2/identity/alias", {"name": name}, format="json")
        assert r.status_code == 201
        c.me = c.get("/api/v2/identity/me").json()
    return c


def run(*args):
    out = io.StringIO()
    call_command("feedback", *args, stdout=out)
    return out.getvalue()


@pytest.mark.django_db
def test_any_identity_can_approve_201_then_200():
    c = browser("Ann")
    assert "staff" not in c.me
    r = c.post(APPROVE, SOUND, format="json")
    assert r.status_code == 201 and r.json()["created"] is True
    a = ArtApproval.objects.get()
    assert (a.art_page, a.art_item, a.name, a.identity_id, a.applied_at, a.declined_at) == (
        "sounds", "arcade.chonk_throw", "Ann", c.me["identity_id"], None, None)
    again = c.post(APPROVE, SOUND, format="json")
    assert again.status_code == 200 and again.json() == {"id": str(a.id), "created": False}
    assert ArtApproval.objects.count() == 1


@pytest.mark.django_db
def test_each_visitor_gets_their_own_note():
    assert browser("Ann").post(APPROVE, SOUND, format="json").status_code == 201
    assert browser("Bob").post(APPROVE, SOUND, format="json").status_code == 201
    assert sorted(ArtApproval.objects.values_list("name", flat=True)) == ["Ann", "Bob"]


@pytest.mark.django_db
def test_discord_sign_in_can_approve_without_is_staff():
    u = User.objects.create_user("p@example.com", "player", discord_id="42")
    assert u.is_staff is False
    c = APIClient()
    c.cookies[ident.COOKIE] = ident.dumps(ident.for_discord_user(u))
    assert c.post(APPROVE, {"art_page": "menagerie", "art_item": "fang-vampire"}, format="json").status_code == 201


@pytest.mark.django_db
def test_no_identity_gets_401():
    assert browser(name=None).post(APPROVE, SOUND, format="json").status_code == 401
    c = APIClient()
    c.cookies[ident.COOKIE] = "not-signed"
    assert c.post(APPROVE, SOUND, format="json").status_code == 401
    assert not ArtApproval.objects.exists()


@pytest.mark.django_db
def test_foreign_origin_is_403():
    c = browser()
    assert c.post(APPROVE, SOUND, format="json", HTTP_ORIGIN="https://evil.example").status_code == 403
    assert not ArtApproval.objects.exists()


@pytest.mark.django_db
def test_per_identity_throttle(monkeypatch):
    from rest_framework.throttling import SimpleRateThrottle
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "v2_approve_identity", "2/min")
    ann, bob = browser("Ann"), browser("Bob")
    assert ann.post(APPROVE, SOUND, format="json").status_code == 201
    assert ann.post(APPROVE, {**SOUND, "art_item": "arcade.anvil"}, format="json").status_code == 201
    assert ann.post(APPROVE, {**SOUND, "art_item": "arcade.horn"}, format="json").status_code == 429
    assert bob.post(APPROVE, SOUND, format="json").status_code == 201  # per identity, not shared
    assert ArtApproval.objects.count() == 3


def test_throttle_rate_is_30_per_minute():
    from django.conf import settings
    assert settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["v2_approve_identity"] == "30/min"


@pytest.mark.django_db
@pytest.mark.parametrize("body", [
    {"art_page": "nope", "art_item": "x"}, {"art_page": "sounds", "art_item": "../x"},
    {"art_page": "sounds", "art_item": "A"}, {"art_page": "sounds"}, {},
])
def test_bad_item_is_400(body):
    assert browser().post(APPROVE, body, format="json").status_code == 400
    assert not ArtApproval.objects.exists()


@pytest.mark.django_db
def test_no_public_way_to_read_approvals_and_no_staff_flag():
    c = browser()
    assert c.get("/api/v2/art/approvals").status_code == 404
    assert c.get(APPROVE).status_code == 405
    assert set(c.get("/api/v2/identity/me").json()) == {"identity_id", "name", "kind"}


@pytest.mark.django_db
def test_owner_accepts_or_declines_in_session():
    ann, bob = browser("Ann"), browser("Bob")
    aid = ann.post(APPROVE, SOUND, format="json").json()["id"]
    bid = bob.post(APPROVE, {"art_page": "menagerie", "art_item": "fang-vampire"}, format="json").json()["id"]
    out = run("approvals")
    assert "untrusted" in out and "approved by Ann (alias-" in out and "approved by Bob" in out and " UTC" in out
    assert "if the owner accepts: node scripts/unflag-sound.mjs arcade.chonk_throw" in out
    assert "https://matchmaker.loki-console.com/menagerie/fang-vampire" in out
    assert "Also 2 approvals from the site waiting" in run("list")
    assert "applied" in run("approval-done", aid[:8])
    assert "declined" in run("approval-decline", bid[:8])
    assert "No approvals waiting." in run("approvals")
    assert "approvals from the site" not in run("list")
    every = run("approvals", "--all")
    assert "applied" in every and "declined" in every
    for cmd, i in (("approval-done", aid), ("approval-decline", aid), ("approval-done", bid)):
        with pytest.raises(CommandError):
            run(cmd, i[:8])
    # Ann may note the same item again later (flagged again after new art)
    assert ann.post(APPROVE, SOUND, format="json").status_code == 201


@pytest.mark.django_db
def test_staff_commands_are_gone():
    for cmd in ("staff-list", "staff-add", "staff-remove"):
        with pytest.raises((CommandError, SystemExit)):
            run(cmd)


@pytest.mark.django_db
def test_applied_at_still_set_by_hand_shows_in_all():
    ArtApproval.objects.create(art_page="menagerie", art_item="fang-vampire", identity_id="alias-x", name="Owner",
                               applied_at=timezone.now())
    assert "No approvals waiting." in run("approvals")
    assert "applied" in run("approvals", "--all")


def test_migration_pages_match_the_model():
    m = import_module("api.migrations.0018_staff_art_approval").Migration
    model = next(op for op in m.operations if getattr(op, "name", "") == "ArtApproval")
    check = next(c for c in model.options["constraints"] if c.name == "api_art_approval_page_valid")
    assert tuple(check.condition.children[0][1]) == FEEDBACK_ART_PAGES


def test_migration_0019_drops_staff_and_opens_approve():
    from django.db import migrations as m
    ops = import_module("api.migrations.0019_open_art_approval").Migration.operations
    assert any(isinstance(o, m.DeleteModel) and o.name == "StaffIdentity" for o in ops)
    assert any(isinstance(o, m.AddField) and o.name == "declined_at" and o.field.null for o in ops)
    added = next(o for o in ops if isinstance(o, m.AddConstraint))
    assert added.constraint.fields == ("art_page", "art_item", "identity_id")
