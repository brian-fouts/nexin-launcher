"""Launcher lobby API (docs/matchmaker-spec.md §13 step 1, docs/tech/launcher-lobby.md).

GET  lobbies/<id>          poll: presence for the viewer (cookie identity), per-viewer `you`, `host`, `start_in`
POST lobbies/<id>/sit      {team, seat}
POST lobbies/<id>/stand    {}
POST lobbies/<id>/bot      {team, seat, on}   host, bots: seat layouts
POST lobbies/<id>/bots     {count}            host, bots: count layouts
POST lobbies/<id>/start    {}                 host

Once launched, each rostered viewer's own poll carries their `go` URL (a player ticket minted lazily, re-minted when it
expired unused; never anyone else's, T3); others get `watch` + `session_id` (step 2).

Writes need the identity cookie, a JSON body and Origin = the launcher (else 403, T5). Unknown, closed and malformed
ids all get the same 404 (L4); the id of a live or recently ended match gets 200 `{"not_lobby": true}`
(an invite link to the match: the launcher shows the invite page without a failing request). The game is called outside the registry lock with the start token (L1).
"""
import time
from urllib.parse import parse_qs, urlparse
from functools import wraps

from django.conf import settings
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.exceptions import ParseError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from . import control, identity as ident, tickets
from .launch import BUSY
from .placement import NO_ROOM, NoRoom, place
from .registry import REGISTRY, RuleError
from .throttles import LobbyIdentityThrottle, LobbyIPThrottle, LobbyWriteThrottle
from .views import UUID_RE, _connect_url

CLOSED = "This lobby closed."
START_FAILED = "Couldn't start, try again."
NO_SERVER = "No game server available, try again."


def _now():
    return time.time()


def _no_store(resp):
    resp["Cache-Control"] = "no-store"
    return resp


def _err(message, code):
    return _no_store(Response({"detail": str(message)}, status=code))


def _closed():
    return _no_store(Response({"error": CLOSED}, status=404))


@api_view(["GET"])
@permission_classes([AllowAny])
@throttle_classes([LobbyIdentityThrottle, LobbyIPThrottle])
def lobby_detail(request, lobby_id):
    lid = str(lobby_id)
    if not UUID_RE.fullmatch(lid):
        return _closed()
    now = _now()
    try:
        data = REGISTRY.lobby_view(lid.lower(), ident.from_request(request), now, mint=mint_player_url, used=go_used)
    except RuleError:
        # an invite link to a match (`/join/<session_id>`): say so, so joining makes no failing request
        if REGISTRY.is_session(lid.lower(), now):
            return _no_store(Response({"not_lobby": True}))
        return _closed()
    return _no_store(Response(data))


def _write(view):
    """POST guard (T5): launcher Origin, JSON object body, identity cookie, a well-formed lobby id."""

    @api_view(["POST"])
    @permission_classes([AllowAny])
    @throttle_classes([LobbyWriteThrottle])
    @wraps(view)
    def wrapped(request, lobby_id):
        if request.META.get("HTTP_ORIGIN") not in settings.NEXIN_WRITE_ORIGINS:
            return _err("Lobby changes can only come from the launcher.", 403)
        if request.META.get("CONTENT_TYPE", "").split(";")[0].strip().lower() != "application/json":
            return _err("Send JSON.", 403)
        try:
            body = request.data
        except ParseError:
            return _err("Send JSON.", 403)
        if not isinstance(body, dict):
            return _err("Send a JSON object.", 403)
        who = ident.from_request(request)
        if not who:
            return _err("Pick a name first.", 401)
        lid = str(lobby_id)
        if not UUID_RE.fullmatch(lid):
            return _closed()
        try:
            return _no_store(Response(view(lid.lower(), who, body, _now())))
        except RuleError as e:
            return _closed() if e.status == 404 else _err(e, e.status)

    return wrapped


def mint_player_url(server, session, who) -> str:
    """A player URL for a rostered human (called under the registry lock: no I/O, just signing)."""
    t = tickets.issue(identity=who, game_id=server.game_id, session_id=session.session_id, role="player",
                      settings_=session.settings, watchers_allowed=session.watchers_allowed, now=_now())
    return _connect_url(server, session, t)


def go_used(url: str) -> bool:
    ticket = parse_qs(urlparse(url).query).get("ticket", [""])[0]
    return tickets.is_used(ticket)


def _launch(lobby_id: str, token: str, now: float) -> str | None:
    """The start token holder calls the game, outside the registry lock (L1), then records the outcome. Only live,
    non-draining servers that registered a lobby take it (F2). Failures reopen the lobby with a generic message, which
    is returned (None = launched)."""
    info = REGISTRY.lobby_launch_info(lobby_id, token)
    if info is None:
        return None
    # a non-roster-locked game's lineup only goes to an SDK that keeps drop-ins open (R3: mixed releases mid-rollout)
    servers = [s for s in REGISTRY.serving_servers(info["game_id"], now) if s.lobby_capable and not s.draining
               and (s.roster_locked or s.lineup_drop_in)]
    if not servers:
        REGISTRY.finish_lobby_start(lobby_id, token, now, message=NO_SERVER)
        return NO_SERVER
    try:
        server, created = place(servers[0], now, settings=info["settings"], watchers_allowed=info["watchers_allowed"],
                                creator=info["creator"], lineup=info["lineup"])
    except NoRoom:
        REGISTRY.finish_lobby_start(lobby_id, token, _now(), message=NO_ROOM)
        return NO_ROOM
    except control.ControlError as e:
        message = BUSY if str(e) == BUSY else START_FAILED
        REGISTRY.finish_lobby_start(lobby_id, token, _now(), message=message)
        return message
    done = _now()
    REGISTRY.add_created_session(server=server, session_id=created["session_id"], settings=info["settings"],
                                 watchers_allowed=info["watchers_allowed"], creator=info["creator"]["identity_id"],
                                 now=done, connect=created["connect"], lineup=info["lineup"])
    REGISTRY.finish_lobby_start(lobby_id, token, done, session_id=created["session_id"])
    return None


def _payload(lid, who, now):
    return REGISTRY.lobby_view(lid, who, now, mint=mint_player_url, used=go_used)


@_write
def lobby_sit(lid, who, body, now):
    _, token = REGISTRY.lobby_sit(lid, who, body.get("team"), body.get("seat"), now)
    if token:  # auto-start when full (Hold'em): the sitter holds the start token; a failure shows in `message`
        _launch(lid, token, now)
    return _payload(lid, who, _now())


@_write
def lobby_stand(lid, who, body, now):
    return REGISTRY.lobby_stand(lid, who, now)


@_write
def lobby_bot(lid, who, body, now):
    return REGISTRY.lobby_bot(lid, who, body.get("team"), body.get("seat"), body.get("on", True), now)


@_write
def lobby_bots(lid, who, body, now):
    return REGISTRY.lobby_bots(lid, who, body.get("count"), now)


@_write
def lobby_start(lid, who, body, now):
    token = REGISTRY.lobby_start(lid, who, now)
    failed = _launch(lid, token, now)
    if failed:
        raise RuleError(failed, 503)
    return _payload(lid, who, _now())
