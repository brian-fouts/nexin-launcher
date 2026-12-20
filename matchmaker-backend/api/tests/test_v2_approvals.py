"""Approve button on flagged art and sounds (owner 2026-12-20): staff only, enforced by the endpoint."""
import io
import uuid
from importlib import import_module

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import FEEDBACK_ART_PAGES, ArtApproval, StaffIdentity, User
from api.v2 import identity as ident

APPROVE = "/api/v2/art/approve"
LIST = "/api/v2/art/approvals"
SOUND = {"art_page": "sounds", "art_item": "arcade.chonk_throw"}


def browser(name="Ann", staff=False):
    c = APIClient(HTTP_X_FORWARDED_FOR="203.0.113.5, 10.42.1.1")
    if name:
        r = c.post("/api/v2/identity/alias", {"name": name}, format="json")
        assert r.status_code == 201
        c.me = c.get("/api/v2/identity/me").json()
        if staff:
            StaffIdentity.objects.create(identity_id=c.me["identity_id"])
    return c


def run(*args):
    out = io.StringIO()
    call_command("feedback", *args, stdout=out)
    return out.getvalue()


@pytest.mark.django_db
def test_non_staff_gets_403_and_nothing_is_recorded():
    c = browser()
    assert c.post(APPROVE, SOUND, format="json").status_code == 403
    assert c.get(LIST).status_code == 403
    assert "staff" not in c.get("/api/v2/identity/me").json()
    assert not ArtApproval.objects.exists()


@pytest.mark.django_db
def test_no_identity_gets_401():
    c = browser(name=None)
    assert c.post(APPROVE, SOUND, format="json").status_code == 401
    assert c.get(LIST).status_code == 401


@pytest.mark.django_db
def test_staff_can_approve_and_sees_it_waiting():
    c = browser("Owner", staff=True)
    assert c.get("/api/v2/identity/me").json()["staff"] is True
    r = c.post(APPROVE, SOUND, format="json")
    assert r.status_code == 201 and r.json()["created"] is True
    a = ArtApproval.objects.get()
    assert (a.art_page, a.art_item, a.name, a.applied_at) == ("sounds", "arcade.chonk_throw", "Owner", None)
    assert c.get(LIST).json() == [SOUND]


@pytest.mark.django_db
def test_approving_again_does_nothing():
    c = browser("Owner", staff=True)
    first = c.post(APPROVE, SOUND, format="json").json()["id"]
    r = c.post(APPROVE, SOUND, format="json")
    assert r.status_code == 200 and r.json() == {"id": first, "created": False}
    assert ArtApproval.objects.count() == 1


@pytest.mark.django_db
def test_applied_approval_leaves_the_waiting_list():
    c = browser("Owner", staff=True)
    aid = c.post(APPROVE, SOUND, format="json").json()["id"]
    assert "unflag: node scripts/unflag-sound.mjs arcade.chonk_throw" in run("approvals")
    assert "applied" in run("approval-done", aid[:8])
    assert c.get(LIST).json() == []
    assert "No approvals waiting." in run("approvals")
    with pytest.raises(CommandError):
        run("approval-done", aid[:8])
    # flagged again later (new art): a new approval can be recorded
    assert c.post(APPROVE, SOUND, format="json").status_code == 201


@pytest.mark.django_db
@pytest.mark.parametrize("body", [
    {"art_page": "nope", "art_item": "x"}, {"art_page": "sounds", "art_item": "../x"},
    {"art_page": "sounds", "art_item": "A"}, {"art_page": "sounds"}, {},
])
def test_bad_item_is_400(body):
    c = browser("Owner", staff=True)
    assert c.post(APPROVE, body, format="json").status_code == 400
    assert not ArtApproval.objects.exists()


@pytest.mark.django_db
def test_foreign_origin_is_403():
    c = browser("Owner", staff=True)
    assert c.post(APPROVE, SOUND, format="json", HTTP_ORIGIN="https://evil.example").status_code == 403


@pytest.mark.django_db
def test_discord_user_with_is_staff_is_staff():
    u = User.objects.create_user("o@example.com", "owner", discord_id="42", is_staff=True)
    c = APIClient()
    c.cookies[ident.COOKIE] = ident.dumps(ident.for_discord_user(u))
    assert c.post(APPROVE, {"art_page": "menagerie", "art_item": "fang-vampire"}, format="json").status_code == 201
    u.is_staff = False
    u.save()
    assert c.post(APPROVE, {"art_page": "menagerie", "art_item": "fang-wraith"}, format="json").status_code == 403


@pytest.mark.django_db
def test_forged_identity_is_not_staff():
    StaffIdentity.objects.create(identity_id="alias-" + str(uuid.UUID(int=1)))
    c = APIClient()
    c.cookies[ident.COOKIE] = "not-signed"
    assert c.post(APPROVE, SOUND, format="json").status_code == 401


@pytest.mark.django_db
def test_staff_commands():
    iid = "alias-" + str(uuid.UUID(int=7))
    assert "is now staff" in run("staff-add", iid, "--note", "owner")
    assert "was already staff" in run("staff-add", iid)
    assert iid in run("staff-list")
    assert "is no longer staff" in run("staff-remove", iid)
    assert "No staff identities." in run("staff-list")
    with pytest.raises(CommandError):
        run("staff-add", "bob; rm -rf /")


@pytest.mark.django_db
def test_approvals_list_shows_link_and_applied_with_all():
    a = ArtApproval.objects.create(art_page="menagerie", art_item="fang-vampire", identity_id="alias-x", name="Owner")
    out = run("approvals")
    assert "menagerie/fang-vampire" in out and "https://matchmaker.loki-console.com/menagerie/fang-vampire" in out
    a.applied_at = timezone.now()
    a.save()
    assert "No approvals waiting." in run("approvals")
    assert "applied" in run("approvals", "--all")


def test_migration_pages_match_the_model():
    m = import_module("api.migrations.0018_staff_art_approval").Migration
    model = next(op for op in m.operations if getattr(op, "name", "") == "ArtApproval")
    check = next(c for c in model.options["constraints"] if c.name == "api_art_approval_page_valid")
    assert tuple(check.condition.children[0][1]) == FEEDBACK_ART_PAGES
