"""Rate limits on the launcher's public endpoints (docs/tech/sharing-links.md S4, docs/tech/player-feedback.md F3).

Per-IP limits key on `api.client_ip.client_ip`: the NUM_PROXIES-th X-Forwarded-For entry from the right, the address
our own proxy chain added, never the first (client-supplied) entry. Counts live in the default (LocMem) cache: fine for
the single matchmaker-backend replica. Rates may name a multi-unit period, e.g. "5/10m".
"""
import re

from rest_framework.throttling import SimpleRateThrottle

from ..client_ip import client_ip
from . import identity as ident

_UNITS = {"s": 1, "m": 60, "h": 3600, "d": 86400}


class _Rate(SimpleRateThrottle):
    def parse_rate(self, rate):
        """DRF's parser reads "5/10m" as 5 per minute; this one honours the count: 5 per 10 minutes."""
        if rate is None:
            return (None, None)
        m = re.fullmatch(r"(\d+)/(\d*)([smhd])[a-z]*", rate)
        if not m:
            raise ValueError(f"bad throttle rate {rate!r}")
        return int(m[1]), int(m[2] or 1) * _UNITS[m[3]]


class _PerIP(_Rate):
    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": client_ip(request)}


class _PerIdentity(_Rate):
    """Keyed on the signed identity cookie; no identity = not counted here (the per-IP throttle still is)."""

    def get_cache_key(self, request, view):
        who = ident.from_request(request)
        if not who:
            return None
        return self.cache_format % {"scope": self.scope, "ident": who["identity_id"]}


class _PerIdentityOrIP(_Rate):
    """Keyed on the identity cookie, or the client IP for visitors without one."""

    def get_cache_key(self, request, view):
        who = ident.from_request(request)
        key = f"id:{who['identity_id']}" if who else f"ip:{client_ip(request)}"
        return self.cache_format % {"scope": self.scope, "ident": key}


class LobbyIdentityThrottle(_PerIdentityOrIP):
    scope = "v2_lobby_identity"  # GET lobbies/<id>: one viewer's polls (launcher-lobby.md T6)


class LobbyIPThrottle(_PerIP):
    scope = "v2_lobby_ip"  # GET lobbies/<id>: a whole NAT (several browsers) fits under this one


class LobbyWriteThrottle(_PerIdentityOrIP):
    scope = "v2_lobby_write"  # POST lobbies/<id>/...


class SessionInfoThrottle(_PerIP):
    scope = "v2_session_info"  # GET sessions/<id> (invite page polls it)


class SessionsOpenThrottle(_PerIP):
    scope = "v2_sessions_open"  # GET sessions/open (the games page's "Join a game" strip polls it, tech L4)


class AliasThrottle(_PerIP):
    scope = "v2_identity_alias"  # POST identity/alias


class CreateSessionThrottle(_PerIP):
    scope = "v2_create_session"  # POST games/<id>/sessions


class TicketThrottle(_PerIP):
    scope = "v2_session_ticket"  # POST sessions/<id>/tickets


class TicketIdentityThrottle(_PerIdentity):
    scope = "v2_session_ticket_identity"  # POST sessions/<id>/tickets, one player (docs/tech/rejoin.md R6)


class MySessionsThrottle(_PerIdentity):
    scope = "v2_me_sessions"  # GET me/sessions ("Your games" polls every 10 s, rejoin.md R6/P3)


class _CountOnSuccess:
    """Checks the limit but records nothing: the view calls `count_success` after a 201, so rejected requests (400,
    403, 413, 415, 429, ...) never use up quota (owner 2026-12-13: feedback must not be tightly limited)."""

    def throttle_success(self):
        return True


def count_success(request, throttle_classes) -> None:
    for cls in throttle_classes:
        t = cls()
        if t.rate is None or t.get_cache_key(request, None) is None:
            continue
        t.allow_request(request, None)  # loads the current history (and drops expired entries)
        t.history.insert(0, t.now)
        t.cache.set(t.key, t.history, t.duration)


class FeedbackIPThrottle(_CountOnSuccess, _PerIP):
    scope = "v2_feedback_ip"  # POST feedback: a new alias from the same IP doesn't reset this one


class FeedbackIdentityThrottle(_CountOnSuccess, _PerIdentity):
    scope = "v2_feedback_identity"  # POST feedback: platform, game and pitch (checked in the view, by kind)


class FeedbackArtIdentityThrottle(_CountOnSuccess, _PerIdentity):
    scope = "v2_feedback_art_identity"  # POST feedback, art kind: its own bucket, never shared (§12b AF1)


class ApproveIdentityThrottle(_PerIdentity):
    scope = "v2_approve_identity"  # POST art/approve: one identity's presses (open to every visitor, owner 2026-12-20)


class ApproveIPThrottle(_PerIP):
    scope = "v2_approve_ip"  # POST art/approve: new aliases from one IP don't get a fresh bucket (feedback 87db9873)


class FeedbackQueueThrottle(_PerIP):
    scope = "v2_feedback_queue"  # GET feedback/queue: the public list of feedback not yet done (feedback d63a2560)


class UpdatesThrottle(_PerIP):
    scope = "v2_updates"  # GET updates
