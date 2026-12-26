"""
Identity (spec §1, D6): an alias or a Discord sign-in, carried in one signed cookie. No passwords, no database rows
for aliases. Without the cookie a visitor can only browse and watch.
"""
import re
import uuid

from django.core import signing

from .text import clean_text

COOKIE = "nexin_identity"
_SALT = "nexin.identity.v2"
MAX_AGE = 365 * 24 * 3600
NAME_MAX = 24

# Our own automated players (agents and scripts on the live site) are marked in their identity id when they pick a name,
# so the stats dashboard can leave them out (owner 2026-12-26: "these are clearly counting automated tests"). They play
# like anyone else. Known by their browser (headless Chrome, Claude's browser pane, anything that isn't a browser) or,
# where the browser can't tell, by a name starting with "Test" or "Verif".
TEST_PREFIX = "alias-test-"
TEST_NAME = r"^(test|verif)"
_TEST_AGENT = re.compile(r"HeadlessChrome|\bClaude/|\bElectron/")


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


def is_test_browser(request) -> bool:
    agent = request.META.get("HTTP_USER_AGENT", "")
    return not agent.startswith("Mozilla/") or bool(_TEST_AGENT.search(agent))


def is_test_id(identity_id) -> bool:
    return str(identity_id).startswith(TEST_PREFIX)


def new_alias(name, *, test: bool = False) -> dict:
    name = clean_name(name)
    test = test or bool(re.match(TEST_NAME, name, re.IGNORECASE))
    return {"identity_id": f"{TEST_PREFIX if test else 'alias-'}{uuid.uuid4()}", "name": name, "kind": "alias"}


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
