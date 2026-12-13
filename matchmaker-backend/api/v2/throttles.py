"""Per-IP rate limits on the launcher's public endpoints (docs/tech/sharing-links.md S4).

The client IP is DRF's `get_ident`, which takes the NUM_PROXIES-th X-Forwarded-For entry from the right
(settings.REST_FRAMEWORK["NUM_PROXIES"]): the address our own proxy chain added, never the first (client-supplied)
entry. Counts live in the default (LocMem) cache: fine for the single matchmaker-backend replica.
"""
from rest_framework.throttling import SimpleRateThrottle


class _PerIP(SimpleRateThrottle):
    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class SessionInfoThrottle(_PerIP):
    scope = "v2_session_info"  # GET sessions/<id> (invite page polls it)


class AliasThrottle(_PerIP):
    scope = "v2_identity_alias"  # POST identity/alias


class CreateSessionThrottle(_PerIP):
    scope = "v2_create_session"  # POST games/<id>/sessions


class TicketThrottle(_PerIP):
    scope = "v2_session_ticket"  # POST sessions/<id>/tickets
