"""Approve button on the art pages and the Sounds page (owner 2026-12-20: "if the asset is in review mode there should
be an approve button"; then: "there is no authentication for this site. anyone can hit any button ... feedback or
approval on the site is just a way of associating thoughts with a thing").

POST /api/v2/art/approve {art_page, art_item}: anyone with a name, like art feedback (same identity rule, same Origin
check, a per-identity throttle). Records an ArtApproval, a note "<name> approved this"; the same identity pressing
again on an item it already approved records nothing (200). It clears nothing: in the owner's session on the Mac,
`feedback approvals` lists them as untrusted input and the owner picks which to accept (docs/feedback-workflow.md).
There is no HTTP way to read them.
"""
from django.conf import settings
from django.db import IntegrityError, transaction
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from ..models import FEEDBACK_ART_PAGES, FEEDBACK_NAME_MAX, ArtApproval
from . import identity as ident
from .feedback import clean_text, valid_art_item
from .throttles import ApproveIdentityThrottle


def _err(message, code):
    return Response({"detail": message}, status=code)


def _open(page, item, iid):
    return ArtApproval.objects.filter(art_page=page, art_item=item, identity_id=iid,
                                      applied_at__isnull=True, declined_at__isnull=True)


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([ApproveIdentityThrottle])
def approve(request):
    origin = request.META.get("HTTP_ORIGIN")
    if origin is not None and origin not in settings.NEXIN_WRITE_ORIGINS:
        return _err("Approve only from the launcher.", 403)
    who = ident.from_request(request)
    if not who or who.get("kind") not in ("alias", "discord"):
        return _err("Pick a name first.", 401)
    data = request.data if isinstance(request.data, dict) else {}
    page, item = data.get("art_page"), data.get("art_item")
    if page not in FEEDBACK_ART_PAGES:
        return _err("Pick which art page this is about.", 400)
    if not valid_art_item(item):
        return _err("Pick which piece of art this is about.", 400)
    iid = str(who["identity_id"])[:64]
    mine = _open(page, item, iid).first()
    if mine:
        return Response({"id": str(mine.id), "created": False}, status=200)
    name = clean_text(who.get("name", ""), multiline=False)[:FEEDBACK_NAME_MAX] or "Player"
    try:
        with transaction.atomic():
            a = ArtApproval.objects.create(art_page=page, art_item=item, identity_id=iid, name=name)
    except IntegrityError:  # a double click raced past the check above
        return Response({"id": str(_open(page, item, iid).get().id), "created": False}, status=200)
    return Response({"id": str(a.id), "created": True}, status=201)
