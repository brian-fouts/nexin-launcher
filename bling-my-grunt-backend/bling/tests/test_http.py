"""Health and the control endpoint of the Bling My Grunt backend."""
from gamekit.testing import http_checks, schema_ok

from bling.spec import SPEC


def test_health_and_control(monkeypatch):
    http_checks(monkeypatch)


def test_schema_defaults_valid():
    assert SPEC.slug == "bling-my-grunt"
    schema_ok(SPEC)
