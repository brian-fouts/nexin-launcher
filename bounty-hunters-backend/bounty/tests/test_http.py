"""Health and the control endpoint of the Bounty Hunters backend."""
from gamekit.testing import http_checks, schema_ok

from bounty.spec import SPEC


def test_health_and_control(monkeypatch):
    http_checks(monkeypatch)


def test_schema_defaults_valid():
    assert SPEC.slug == "bounty-hunters"
    schema_ok(SPEC)
