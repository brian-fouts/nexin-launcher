"""Per-IP rate limits on the launcher's public endpoints (docs/matchmaker-spec.md §10 step 2, sharing-links.md S4).

Requests carry X-Forwarded-For the way our chain builds it: "<anything the client sent>, <client>, <traefik peer>"
(CloudFront appends the viewer, HAProxy passes it through, Traefik appends its peer; NUM_PROXIES = 2).
"""
import uuid

import pytest
from django.conf import settings
from rest_framework.test import APIClient

HOP = "10.42.1.1"  # Traefik's peer (kube-proxy SNAT on the pod network)
LIMITS = [  # (method, path, data, limit/min)
    ("get", lambda: f"/api/v2/sessions/{uuid.uuid4()}", None, 120),
    ("post", lambda: "/api/v2/identity/alias", {"name": "Ann"}, 10),
    ("post", lambda: "/api/v2/games/checkers/sessions", {}, 10),
    ("post", lambda: f"/api/v2/sessions/{uuid.uuid4()}/tickets", {"role": "nope"}, 60),
    ("get", lambda: "/api/v2/sessions/open", None, 30),  # feedback 2fc052ee, tech L4
]
IDS = ["session_info", "identity_alias", "create_session", "session_ticket", "sessions_open"]


def call(method, path, data, xff):
    c = APIClient()
    kw = {"HTTP_X_FORWARDED_FOR": xff}
    return c.get(path(), **kw) if method == "get" else c.post(path(), data, format="json", **kw)


def from_ip(ip, spoof=None):
    return ", ".join(([spoof] if spoof else []) + [ip, HOP])


def test_client_ip_is_two_hops_from_the_right():
    assert settings.REST_FRAMEWORK["NUM_PROXIES"] == 2


@pytest.mark.parametrize("method,path,data,limit", LIMITS, ids=IDS)
def test_429_with_retry_after_after_the_limit(method, path, data, limit):
    for i in range(limit):
        r = call(method, path, data, from_ip("203.0.113.5"))
        assert r.status_code != 429, f"request {i + 1} of {limit} throttled"
    r = call(method, path, data, from_ip("203.0.113.5"))
    assert r.status_code == 429
    assert 0 < int(r["Retry-After"]) <= 60


@pytest.mark.parametrize("method,path,data,limit", LIMITS, ids=IDS)
def test_spoofed_leading_xff_entry_does_not_reset_the_bucket(method, path, data, limit):
    for i in range(limit):
        assert call(method, path, data, from_ip("203.0.113.5", spoof=f"198.51.100.{i}")).status_code != 429
    r = call(method, path, data, from_ip("203.0.113.5", spoof="198.51.100.250"))
    assert r.status_code == 429
    assert "Retry-After" in r


@pytest.mark.parametrize("method,path,data,limit", LIMITS, ids=IDS)
def test_other_clients_have_their_own_bucket(method, path, data, limit):
    for _ in range(limit + 1):
        call(method, path, data, from_ip("203.0.113.5"))
    assert call(method, path, data, from_ip("203.0.113.6")).status_code != 429


def test_spoofing_the_client_entry_itself_needs_a_new_real_ip():
    """A client can put anything in front; it can't change what CloudFront appended after it."""
    for _ in range(10):
        call("post", LIMITS[1][1], {"name": "Ann"}, from_ip("203.0.113.5", spoof="203.0.113.99"))
    assert call("post", LIMITS[1][1], {"name": "Ann"}, from_ip("203.0.113.99")).status_code == 201
    assert call("post", LIMITS[1][1], {"name": "Ann"}, from_ip("203.0.113.5")).status_code == 429


def test_scopes_are_separate():
    for _ in range(11):
        call("post", LIMITS[1][1], {"name": "Ann"}, from_ip("203.0.113.5"))
    assert call(*LIMITS[0][:3], from_ip("203.0.113.5")).status_code == 404  # session_info: own bucket


def test_unthrottled_endpoints_stay_open():
    for _ in range(150):
        assert APIClient().get("/api/v2/games", HTTP_X_FORWARDED_FOR=from_ip("203.0.113.5")).status_code == 200


# ------------------------------------------------- per-identity limits (docs/tech/rejoin.md R6, matchmaker-spec §15)
def _named(ip="203.0.113.7"):
    c = APIClient()
    c.post("/api/v2/identity/alias", {"name": "Ann"}, format="json", HTTP_X_FORWARDED_FOR=from_ip(ip))
    return c


@pytest.mark.parametrize("method,path,data,limit", [
    ("post", lambda: f"/api/v2/sessions/{uuid.uuid4()}/tickets", {"role": "player", "intent": "rejoin"}, 30),
    ("get", lambda: "/api/v2/me/sessions", None, 60),
], ids=["session_ticket", "me_sessions"])
def test_per_identity_limit_follows_the_player_across_ips(method, path, data, limit):
    c = _named()
    for i in range(limit):
        ip = f"203.0.113.{100 + i % 50}"  # a new IP each time: the per-IP bucket never fills
        r = c.get(path(), HTTP_X_FORWARDED_FOR=from_ip(ip)) if method == "get" else \
            c.post(path(), data, format="json", HTTP_X_FORWARDED_FOR=from_ip(ip))
        assert r.status_code != 429, f"request {i + 1} of {limit} throttled"
    r = c.get(path(), HTTP_X_FORWARDED_FOR=from_ip("198.51.100.1", spoof="1.2.3.4")) if method == "get" else \
        c.post(path(), data, format="json", HTTP_X_FORWARDED_FOR=from_ip("198.51.100.1", spoof="1.2.3.4"))
    assert r.status_code == 429
    assert 0 < int(r["Retry-After"]) <= 60
    other = _named("203.0.113.8")  # another player has their own bucket
    assert (other.get(path(), HTTP_X_FORWARDED_FOR=from_ip("198.51.100.1")) if method == "get" else
            other.post(path(), data, format="json", HTTP_X_FORWARDED_FOR=from_ip("198.51.100.1"))).status_code != 429
