"""Checks shared by the launcher's browser writes (feedback, Approve, identity, tickets; feedback 87db9873)."""
from django.conf import settings


def foreign_origin(request) -> bool:
    """CSRF guard on launcher POSTs (docs/tech/rejoin.md R4, player-feedback.md F2): an Origin must be the launcher's;
    without one, only a same-origin (or non-browser) request passes. SameSite=Lax already keeps the cookie off
    cross-site POSTs, but game./arcade. hosts are same-site."""
    origin = request.META.get("HTTP_ORIGIN")
    if origin is not None:
        return origin not in settings.NEXIN_WRITE_ORIGINS
    return request.META.get("HTTP_SEC_FETCH_SITE", "same-origin") != "same-origin"


def json_body(request) -> bool:
    """Only `application/json` bodies: an HTML form on another site can't send one without a CORS preflight."""
    return request.META.get("CONTENT_TYPE", "").split(";")[0].strip().lower() == "application/json"


def too_big(request, limit: int) -> bool:
    try:
        length = int(request.META.get("CONTENT_LENGTH") or 0)
    except ValueError:
        length = 0
    return length > limit or len(request._request.body) > limit
