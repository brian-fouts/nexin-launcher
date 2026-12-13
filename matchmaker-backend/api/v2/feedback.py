"""Player feedback (docs/matchmaker-spec.md §12, docs/tech/player-feedback.md F1-F7).

POST /api/v2/feedback: platform feedback, game feedback or a new-game pitch from a named player (alias or Discord).
GET /api/v2/updates: accepted and shipped items with their credit, merged into the launcher's What's next / What's new.
There is no HTTP way to read or decide feedback: that is `manage.py feedback` from the owner's Mac (F11).
"""
import datetime
import logging
import re
import time

from django.conf import settings
from django.core.validators import ProhibitNullCharactersValidator
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.exceptions import ParseError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from ..models import (FEEDBACK_BODY_MAX, FEEDBACK_GAME_NAME_MAX, FEEDBACK_KINDS, FEEDBACK_NAME_MAX,
                      FEEDBACK_TITLE_MAX, Feedback)
from . import identity as ident
from .registry import REGISTRY
from .throttles import FeedbackIdentityThrottle, FeedbackIPThrottle, UpdatesThrottle, count_success

FEEDBACK_THROTTLES = [FeedbackIPThrottle, FeedbackIdentityThrottle]

log = logging.getLogger(__name__)

MAX_REQUEST_BYTES = 8 * 1024
PENDING_PER_IDENTITY = 50
PENDING_TOTAL = 1000
UPDATES_DAYS = 365
UPDATES_MAX = 200
UPDATE_KEYS = ("target", "headline", "name", "status", "shipped_on")
PLATFORM = "Nexin"  # the What's new list for the launcher itself; pitches go there too

# Everything a player can't mean in plain text: C0 controls but newline, DEL, C1 controls, and the bidi embeddings,
# overrides and isolates that make text display in a different order than it is stored (F5).
_UNSAFE = re.compile("[\x00-\x09\x0b-\x1f\x7f-\x9f؜‎‏‪-‮⁦-⁩]")


def clean_text(value, *, multiline: bool) -> str:
    text = str(value).replace("\r\n", "\n").replace("\r", "\n")
    if not multiline:
        text = text.replace("\n", " ")
    return _UNSAFE.sub("", text).strip()


ERRORS = {
    "kind": "Pick platform, game or pitch.",
    "body": f"Write between 1 and {FEEDBACK_BODY_MAX} characters.",
    "title": f"Give your game a name of 1 to {FEEDBACK_TITLE_MAX} characters.",
    "title_not_pitch": "Only a new-game pitch has a title.",
    "game_name": "Pick a game that is running right now.",
    "game_name_not_game": "Only game feedback names a game.",
    "json": "Send the feedback as a JSON object.",
}


class _Text(serializers.CharField):
    """A string field that lets NUL through to `clean_text`, which strips it with the other controls."""

    def __init__(self, **kw):
        super().__init__(trim_whitespace=False, allow_blank=True, **kw)
        self.validators = [v for v in self.validators if not isinstance(v, ProhibitNullCharactersValidator)]


class FeedbackIn(serializers.Serializer):
    """Only these keys are read; identity keys in the body (identity_id, name, ...) are ignored (F1)."""

    kind = serializers.ChoiceField(choices=FEEDBACK_KINDS)
    body = _Text(max_length=MAX_REQUEST_BYTES)
    title = _Text(required=False, default="")
    game_name = _Text(required=False, default="")

    def validate_body(self, v):
        v = clean_text(v, multiline=True)
        if not 1 <= len(v) <= FEEDBACK_BODY_MAX:
            raise serializers.ValidationError(ERRORS["body"])
        return v

    def validate_title(self, v):
        return clean_text(v, multiline=False)

    def validate_game_name(self, v):
        return clean_text(v, multiline=False)

    def validate(self, data):
        kind, title, game = data["kind"], data["title"], data["game_name"]
        if kind == "pitch":
            if not 1 <= len(title) <= FEEDBACK_TITLE_MAX:
                raise serializers.ValidationError({"title": ERRORS["title"]})
        elif title:
            raise serializers.ValidationError({"title": ERRORS["title_not_pitch"]})
        if kind == "game":
            if not 1 <= len(game) <= FEEDBACK_GAME_NAME_MAX or game not in _live_game_names():
                raise serializers.ValidationError({"game_name": ERRORS["game_name"]})
        elif game:
            raise serializers.ValidationError({"game_name": ERRORS["game_name_not_game"]})
        return data


def _now():
    return time.time()


def _live_game_names() -> set:
    REGISTRY.prune(_now())
    return {s.name for s in REGISTRY.servers.values()}


def _err(message, code):
    return Response({"detail": message}, status=code)


def _first_error(errors) -> str:
    field, messages = next(iter(errors.items()))
    own = {str(m) for m in ERRORS.values()}
    msg = str(messages[0]) if messages else ""
    return msg if msg in own else ERRORS.get(field, ERRORS["json"])  # never echo DRF's or the input's text


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes(FEEDBACK_THROTTLES)
def feedback(request):
    try:
        length = int(request.META.get("CONTENT_LENGTH") or 0)
    except ValueError:
        length = 0
    if length > MAX_REQUEST_BYTES or len(request._request.body) > MAX_REQUEST_BYTES:
        return _err("That's too long.", 413)
    if request.META.get("CONTENT_TYPE", "").split(";")[0].strip().lower() != "application/json":
        return _err("Send the feedback as JSON.", 415)
    origin = request.META.get("HTTP_ORIGIN")
    if origin is not None and origin not in settings.NEXIN_WRITE_ORIGINS:
        return _err("Feedback can only be sent from the launcher.", 403)
    who = ident.from_request(request)
    if not who or who.get("kind") not in ("alias", "discord"):
        return _err("Pick a name first.", 401)
    try:
        data = request.data
    except ParseError:
        return _err(ERRORS["json"], 400)
    if not isinstance(data, dict):
        return _err(ERRORS["json"], 400)
    s = FeedbackIn(data=data)
    if not s.is_valid():
        return _err(_first_error(s.errors), 400)
    v = s.validated_data

    counts = Feedback.objects.filter(status="pending").aggregate(
        total=Count("id"), mine=Count("id", filter=Q(identity_id=who["identity_id"])))
    if counts["mine"] >= PENDING_PER_IDENTITY:
        return _err("You have a lot of feedback waiting for review. Try again once we've read it.", 429)
    if counts["total"] >= PENDING_TOTAL:
        log.warning("feedback full: %s pending, new feedback refused", counts["total"])
        return _err("Feedback is full, try later.", 503)

    name = clean_text(who["name"], multiline=False)[:FEEDBACK_NAME_MAX] or "Player"
    item = Feedback.objects.create(
        kind=v["kind"], body=v["body"], title=v["title"], game_name=v["game_name"],
        target=v["game_name"] if v["kind"] == "game" else PLATFORM,
        identity_id=str(who["identity_id"])[:64], name=name, identity_kind=str(who["kind"]),
    )
    count_success(request, FEEDBACK_THROTTLES)  # only accepted submissions use up the rate limit
    return Response({"id": str(item.id)}, status=201)


@api_view(["GET"])
@permission_classes([AllowAny])
@throttle_classes([UpdatesThrottle])
def updates(request):
    """Accepted and shipped feedback, newest decision first. Exact keys only: no ids, bodies, notes or identities (F7)."""
    since = timezone.now() - datetime.timedelta(days=UPDATES_DAYS)
    rows = (Feedback.objects.filter(status__in=("accepted", "shipped"), decided_at__gte=since)
            .exclude(headline="").order_by("-decided_at").values(*UPDATE_KEYS)[:UPDATES_MAX])
    items = [{**r, "shipped_on": r["shipped_on"].isoformat() if r["shipped_on"] else None} for r in rows]
    resp = Response(items)
    resp["Cache-Control"] = "public, max-age=30"
    return resp
