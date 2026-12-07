"""Health and the control endpoint of the Castle Squabble backend."""
from gamekit.testing import http_checks, schema_ok

from castle.spec import SPEC


def test_health_and_control(monkeypatch):
    http_checks(monkeypatch)


def test_schema_defaults_valid():
    assert SPEC.slug == "castle-squabble"
    schema_ok(SPEC)
