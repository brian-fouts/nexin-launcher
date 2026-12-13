"""
One-time tickets (spec §5): a signed JWT that tells a game server who connects, to which session, in which role.
Valid 60 s, single use (the jti is remembered in memory until the ticket would have expired anyway).
"""
import threading
import time
import uuid

import jwt
from django.conf import settings

TICKET_SECONDS = 60
_ALG = "HS256"
_TYPE = "ticket_v2"
_used: dict[str, float] = {}
_lock = threading.Lock()


class TicketError(Exception):
    pass


def issue(*, identity: dict, game_id: str, session_id: str, role: str, settings_: dict, watchers_allowed: bool,
          now: float | None = None) -> str:
    now = time.time() if now is None else now
    payload = {
        "token_type": _TYPE,
        "jti": uuid.uuid4().hex,
        "identity_id": identity["identity_id"],
        "name": identity["name"],
        "kind": identity["kind"],
        "game_id": str(game_id),
        "session_id": str(session_id),
        "role": role,
        "settings": settings_,
        "watchers_allowed": bool(watchers_allowed),
        "iat": int(now),
        "exp": int(now) + TICKET_SECONDS,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=_ALG)


def redeem(ticket: str, *, game_id: str, now: float | None = None) -> dict:
    """Validate and consume a ticket for this game. Raises TicketError."""
    now = time.time() if now is None else now
    try:
        payload = jwt.decode(ticket or "", settings.SECRET_KEY, algorithms=[_ALG],
                             options={"verify_exp": False})
    except jwt.PyJWTError as e:
        raise TicketError("Invalid ticket.") from e
    if payload.get("token_type") != _TYPE:
        raise TicketError("Invalid ticket.")
    if payload.get("exp", 0) <= now:
        raise TicketError("Ticket expired.")
    if payload.get("game_id") != str(game_id):
        raise TicketError("Ticket is for another game.")
    with _lock:
        for jti in [j for j, exp in _used.items() if exp <= now]:
            _used.pop(jti, None)
        if payload["jti"] in _used:
            raise TicketError("Ticket already used.")
        _used[payload["jti"]] = payload["exp"]
    return {k: payload[k] for k in ("identity_id", "name", "kind", "session_id", "role", "settings",
                                    "watchers_allowed")}


def is_used(ticket: str) -> bool:
    """Was this (our own, just-issued) ticket redeemed already? Lets the lobby re-mint a used `go` at once."""
    try:
        jti = jwt.decode(ticket, settings.SECRET_KEY, algorithms=[_ALG], options={"verify_exp": False})["jti"]
    except (jwt.PyJWTError, KeyError):
        return True
    with _lock:
        return jti in _used
