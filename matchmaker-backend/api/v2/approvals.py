"""Approve button on the art pages and the Sounds page (owner 2026-12-20: "if the asset is in review mode there should
be an approve button").

POST /api/v2/art/approve {art_page, art_item}: staff only (403 otherwise, enforced here, not just hidden in the UI).
Records an ArtApproval; a second press on an item already waiting records nothing (200). The flag itself lives in the
frontend's data on main: the owner's feedback flow (`manage.py feedback approvals`, docs/feedback-workflow.md) clears
it there and marks the approval applied. GET /api/v2/art/approvals: staff only, the approvals still waiting.
"""
import uuid

from django.conf import settings
from django.db import IntegrityError, transaction
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from ..models import FEEDBACK_ART_PAGES, FEEDBACK_NAME_MAX, ArtApproval, StaffIdentity, User
from . import identity as ident
from .feedback import clean_text, valid_art_item


def is_staff(who) -> bool:
    """A signed identity the owner made staff (StaffIdentity), or a Discord sign-in whose User is_staff."""
    if not who or who.get("kind") not in ("alias", "discord"):
        return False
    iid = str(who.get("identity_id", ""))[:64]
    if StaffIdentity.objects.filter(identity_id=iid).exists():
        return True
    if who["kind"] != "discord":
        return False
    try:
        uid = uuid.UUID(iid)
    except ValueError:
        return False
    return User.objects.filter(user_id=uid, is_staff=True, is_active=True).exists()


def _err(message, code):
    return Response({"detail": message}, status=code)


def _staff_or_error(request):
    who = ident.from_request(request)
    if not who or who.get("kind") not in ("alias", "discord"):
        return None, _err("Pick a name first.", 401)
    if not is_staff(who):
        return None, _err("Only staff can approve.", 403)
    return who, None


@api_view(["POST"])
@permission_classes([AllowAny])
def approve(request):
    origin = request.META.get("HTTP_ORIGIN")
    if origin is not None and origin not in settings.NEXIN_WRITE_ORIGINS:
        return _err("Approve only from the launcher.", 403)
    who, err = _staff_or_error(request)
    if err:
        return err
    data = request.data if isinstance(request.data, dict) else {}
    page, item = data.get("art_page"), data.get("art_item")
    if page not in FEEDBACK_ART_PAGES:
        return _err("Pick which art page this is about.", 400)
    if not valid_art_item(item):
        return _err("Pick which piece of art this is about.", 400)
    waiting = ArtApproval.objects.filter(art_page=page, art_item=item, applied_at__isnull=True).first()
    if waiting:
        return Response({"id": str(waiting.id), "created": False}, status=200)
    name = clean_text(who.get("name", ""), multiline=False)[:FEEDBACK_NAME_MAX] or "Staff"
    try:
        with transaction.atomic():
            a = ArtApproval.objects.create(art_page=page, art_item=item, identity_id=str(who["identity_id"])[:64], name=name)
    except IntegrityError:  # a double click raced past the check above
        a = ArtApproval.objects.get(art_page=page, art_item=item, applied_at__isnull=True)
        return Response({"id": str(a.id), "created": False}, status=200)
    return Response({"id": str(a.id), "created": True}, status=201)


@api_view(["GET"])
@permission_classes([AllowAny])
def approvals(request):
    _, err = _staff_or_error(request)
    if err:
        return err
    rows = ArtApproval.objects.filter(applied_at__isnull=True).order_by("created_at").values("art_page", "art_item")
    resp = Response(list(rows))
    resp["Cache-Control"] = "no-store"
    return resp
