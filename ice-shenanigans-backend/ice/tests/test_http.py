"""Health and the control endpoint of the Ice Shenanigans backend."""
from gamekit.testing import http_checks, schema_ok

from ice.spec import SPEC


def test_health_and_control(monkeypatch):
    http_checks(monkeypatch)


def test_schema_defaults_valid():
    assert SPEC.slug == "ice-shenanigans"
    schema_ok(SPEC)
