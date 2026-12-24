"""Player feedback (docs/matchmaker-spec.md §12, docs/tech/player-feedback.md F1-F7).

POST /api/v2/feedback: platform feedback, game feedback or a new-game pitch from a named player (alias or Discord).
GET /api/v2/updates: accepted and shipped items with their credit, merged into the launcher's What's next / What's new.
GET /api/v2/feedback/queue: the public, read-only list of feedback not yet done (pending and accepted, feedback
d63a2560): exact keys, no ids, identities, notes or art views.
There is no HTTP way to decide feedback: that is `manage.py feedback` from the owner's Mac (F11).
"""
import datetime
import logging
import re
import time

from django.core.validators import ProhibitNullCharactersValidator
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.exceptions import ParseError, Throttled
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from ..models import (FEEDBACK_ART_PAGES, FEEDBACK_ART_VIEW_MAX, FEEDBACK_BODY_MAX, FEEDBACK_GAME_NAME_MAX,
                      FEEDBACK_KINDS, FEEDBACK_NAME_MAX, FEEDBACK_TITLE_MAX, Feedback)
from . import identity as ident
from .guards import foreign_origin, json_body, too_big
from .registry import REGISTRY
from .text import clean_text  # noqa: F401 (also imported from here by approvals and tests)
from .throttles import (FeedbackArtIdentityThrottle, FeedbackIdentityThrottle, FeedbackIPThrottle,
                        FeedbackQueueThrottle, UpdatesThrottle, count_success)

# The IP bucket is shared by every kind and checked before the view runs; the identity bucket depends on the kind, so
# the view checks it after validation (§12b AF1): art and the other kinds never share one.
FEEDBACK_THROTTLES = [FeedbackIPThrottle]
IDENTITY_THROTTLE = {"art": FeedbackArtIdentityThrottle}  # every other kind: FeedbackIdentityThrottle

log = logging.getLogger(__name__)

MAX_REQUEST_BYTES = 8 * 1024
PENDING_PER_IDENTITY = 50
PENDING_ART_PER_IDENTITY = 150  # §12b AF2: an art review pass by the owner runs past 50; both count in the 1000
PENDING_TOTAL = 1000
UPDATES_DAYS = 365
UPDATES_MAX = 200
UPDATE_KEYS = ("target", "headline", "name", "status", "shipped_on")
PLATFORM = "Nexin"  # the What's new list for the launcher itself; pitches go there too

# §12b AF3: shape only (the server doesn't know the art lists). fullmatch, so a trailing newline never passes.
ART_ITEM = re.compile(r"[a-z0-9][a-z0-9._:-]{0,63}")
ART_VIEW = re.compile(r"[a-z0-9_]{1,16}=[A-Za-z0-9._:,+-]{1,48}(?: [a-z0-9_]{1,16}=[A-Za-z0-9._:,+-]{1,48})*")
ART_KEYS = ("art_page", "art_item", "art_view")


def valid_art_item(v) -> bool:
    return isinstance(v, str) and ART_ITEM.fullmatch(v) is not None and ".." not in v


ERRORS = {
    "kind": "Pick platform, game, pitch or art.",
    "body": f"Write between 1 and {FEEDBACK_BODY_MAX} characters.",
    "title": f"Give your game a name of 1 to {FEEDBACK_TITLE_MAX} characters.",
    "title_not_pitch": "Only a new-game pitch has a title.",
    "game_name": "Pick a game that is running right now.",
    "game_name_not_game": "Only game feedback names a game.",
    "json": "Send the feedback as a JSON object.",
    "art_page": "Pick which art page this is about.",
    "art_item": "Pick which piece of art this is about.",
    "art_view": "That description of what was showing isn't valid.",
    "art_not_art": "Only art feedback names a piece of art.",
    "art_extra": "Art feedback has no title or game.",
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
    art_page = serializers.ChoiceField(choices=FEEDBACK_ART_PAGES, required=False, default="")
    art_item = _Text(required=False, default="", max_length=MAX_REQUEST_BYTES)
    art_view = _Text(required=False, default="", max_length=MAX_REQUEST_BYTES)

    def validate_body(self, v):
        v = clean_text(v, multiline=True)
        if not 1 <= len(v) <= FEEDBACK_BODY_MAX:
            raise serializers.ValidationError(ERRORS["body"])
        return v

    def validate_title(self, v):
        return clean_text(v, multiline=False)

    def validate_game_name(self, v):
        return clean_text(v, multiline=False)

    def validate_art_item(self, v):
        if v and not valid_art_item(v):  # raw value: "pike\n", "A", "../x" are refused, not cleaned
            raise serializers.ValidationError(ERRORS["art_item"])
        return v

    def validate_art_view(self, v):
        # Checked on the raw value too: a bidi override or control inside it is refused, not silently stripped.
        cleaned = clean_text(v, multiline=False)
        if cleaned != v or len(v) > FEEDBACK_ART_VIEW_MAX or (v and not ART_VIEW.fullmatch(v)):
            raise serializers.ValidationError(ERRORS["art_view"])
        return v

    def validate(self, data):
        kind, title, game = data["kind"], data["title"], data["game_name"]
        sent = self.initial_data
        if kind == "art":
            if "title" in sent or "game_name" in sent:
                raise serializers.ValidationError({"art_extra": ERRORS["art_extra"]})
            if not data["art_page"]:
                raise serializers.ValidationError({"art_page": ERRORS["art_page"]})
            if not data["art_item"]:
                raise serializers.ValidationError({"art_item": ERRORS["art_item"]})
            return data
        if any(k in sent for k in ART_KEYS):
            raise serializers.ValidationError({"art_not_art": ERRORS["art_not_art"]})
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
    if too_big(request, MAX_REQUEST_BYTES):
        return _err("That's too long.", 413)
    if not json_body(request):
        return _err("Send the feedback as JSON.", 415)
    if foreign_origin(request):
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
    is_art = v["kind"] == "art"

    who_throttle = IDENTITY_THROTTLE.get(v["kind"], FeedbackIdentityThrottle)()
    if not who_throttle.allow_request(request, None):  # records nothing: count_success does, after the 201
        raise Throttled(wait=who_throttle.wait())

    mine = Q(identity_id=who["identity_id"]) & (Q(kind="art") if is_art else ~Q(kind="art"))
    counts = Feedback.objects.filter(status="pending").aggregate(total=Count("id"), mine=Count("id", filter=mine))
    if counts["mine"] >= (PENDING_ART_PER_IDENTITY if is_art else PENDING_PER_IDENTITY):
        return _err("You have a lot of feedback waiting for review. Try again once we've read it.", 429)
    if counts["total"] >= PENDING_TOTAL:
        log.warning("feedback full: %s pending, new feedback refused", counts["total"])
        return _err("Feedback is full, try later.", 503)

    name = clean_text(who["name"], multiline=False)[:FEEDBACK_NAME_MAX] or "Player"
    item = Feedback.objects.create(
        kind=v["kind"], body=v["body"], title=v["title"], game_name=v["game_name"],
        target=v["game_name"] if v["kind"] == "game" else PLATFORM,
        identity_id=str(who["identity_id"])[:64], name=name, identity_kind=str(who["kind"]),
        art_page=v["art_page"] if is_art else "", art_item=v["art_item"] if is_art else "",
        art_view=v["art_view"] if is_art else "",
    )
    count_success(request, [*FEEDBACK_THROTTLES, type(who_throttle)])  # only accepted submissions use up the rate limit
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


QUEUE_STATUSES = ("pending", "accepted")  # waiting for review, planned; never declined, hidden or shipped
QUEUE_KEYS = ("kind", "status", "target", "game_name", "title", "art_page", "art_item", "headline", "name", "body",
              "created_at")
QUEUE_LIMIT = 20
QUEUE_LIMIT_MAX = 50
QUEUE_OFFSET_MAX = PENDING_TOTAL + 1000  # pending is capped at 1000; accepted stays small


def _bounded_int(raw, default, lo, hi):
    if raw is None or raw == "":
        return default
    if not re.fullmatch(r"\d{1,6}", str(raw)):
        raise ValueError
    v = int(raw)
    if not lo <= v <= hi:
        raise ValueError
    return v


@api_view(["GET"])
@permission_classes([AllowAny])
@throttle_classes([FeedbackQueueThrottle])
def queue(request):
    """Feedback not yet done, newest first: what's waiting and what's planned (owner, feedback d63a2560).

    Player text is returned as stored (already cleaned of controls and bidi overrides on the way in); the launcher
    renders every field as plain text. Exact keys only (QUEUE_KEYS): no id, identity, note or art view."""
    try:
        limit = _bounded_int(request.query_params.get("limit"), QUEUE_LIMIT, 1, QUEUE_LIMIT_MAX)
        offset = _bounded_int(request.query_params.get("offset"), 0, 0, QUEUE_OFFSET_MAX)
    except ValueError:
        return _err(f"limit is 1 to {QUEUE_LIMIT_MAX} and offset 0 to {QUEUE_OFFSET_MAX}.", 400)
    qs = Feedback.objects.filter(status__in=QUEUE_STATUSES)
    total = qs.count()
    rows = qs.order_by("-created_at", "-id").values(*QUEUE_KEYS)[offset:offset + limit]
    items = []
    for r in rows:
        art = r["kind"] == "art"
        items.append({
            **r,
            # the credit name as stored at submit time; text fields re-cleaned in case of rows older than the rules
            "name": clean_text(r["name"], multiline=False) or "Player",
            "body": clean_text(r["body"], multiline=True),
            "title": clean_text(r["title"], multiline=False),
            "headline": clean_text(r["headline"], multiline=False) if r["status"] == "accepted" else "",
            "art_page": r["art_page"] if art else "",
            "art_item": r["art_item"] if art and valid_art_item(r["art_item"]) else "",
            "created_at": r["created_at"].date().isoformat(),
        })
    resp = Response({"total": total, "offset": offset, "limit": limit, "items": items})
    resp["Cache-Control"] = "public, max-age=30"
    return resp
