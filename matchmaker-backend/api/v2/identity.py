"""
Identity (spec §1, D6): an alias or a Discord sign-in, carried in one signed cookie. No passwords, no database rows
for aliases. Without the cookie a visitor can only browse and watch.
"""
import uuid

from django.core import signing

from .text import clean_text

COOKIE = "nexin_identity"
_SALT = "nexin.identity.v2"
MAX_AGE = 365 * 24 * 3600
NAME_MAX = 24


class IdentityError(ValueError):
    pass


def clean_name(name) -> str:
    # Controls and bidi overrides go (the name shows in lobbies, credits and the feedback queue); markup stays as
    # inert text: the launcher renders names as text only (feedback 87db9873).
    name = " ".join(clean_text(name or "", multiline=False).split())
    if not name:
        raise IdentityError("Pick a name.")
    if len(name) > NAME_MAX:
        raise IdentityError(f"Names are at most {NAME_MAX} characters.")
    return name


def new_alias(name) -> dict:
    return {"identity_id": f"alias-{uuid.uuid4()}", "name": clean_name(name), "kind": "alias"}


def for_discord_user(user) -> dict:
    return {"identity_id": str(user.user_id), "name": user.discord_username or user.username, "kind": "discord"}


def dumps(identity: dict) -> str:
    return signing.dumps(identity, salt=_SALT, compress=True)


def from_request(request) -> dict | None:
    raw = request.COOKIES.get(COOKIE)
    if not raw:
        return None
    try:
        data = signing.loads(raw, salt=_SALT, max_age=MAX_AGE)
    except signing.BadSignature:
        return None
    if not isinstance(data, dict) or not {"identity_id", "name", "kind"} <= set(data):
        return None
    return data


def set_cookie(response, identity: dict) -> None:
    response.set_cookie(COOKIE, dumps(identity), max_age=MAX_AGE, httponly=True, secure=True, samesite="Lax")


def anonymous_watcher() -> dict:
    return {"identity_id": f"anon-{uuid.uuid4()}", "name": "Watcher", "kind": "anonymous"}
