"""The real client IP (docs/tech/sharing-links.md S4, docs/tech/player-feedback.md F3).

Our chain: CloudFront appends the viewer IP to X-Forwarded-For, HAProxy on the AWS proxy passes it through, Traefik
appends its peer. So the client is the NUM_PROXIES-th entry from the right (settings.REST_FRAMEWORK["NUM_PROXIES"]);
anything a client puts in front never counts. No X-Forwarded-For (or NUM_PROXIES = 0): REMOTE_ADDR. The one helper
every caller uses: rate limits, stored server IPs.
"""
from rest_framework.throttling import BaseThrottle


def client_ip(request) -> str:
    return (BaseThrottle().get_ident(request) or "").strip()
