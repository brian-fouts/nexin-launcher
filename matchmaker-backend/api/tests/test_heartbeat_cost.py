"""Heartbeat cost (docs/tech/rejoin.md P1, matchmaker-spec §15 step 3): 21 game servers heartbeat every 5 s, so the
app-JWT check must not hit the database each time, and connections are reused."""
import pytest
from django.conf import settings

from api import authentication
from api.models import App
from api.v2.registry import REGISTRY
from api.tests.test_v2 import app_client, beat, make_app, register


@pytest.fixture(autouse=True)
def cold_cache(settings):
    settings.NEXIN_REQUIRE_LOBBY = False  # registers without a lobby, like test_v2
    REGISTRY.__init__()
    authentication.clear_app_cache()
    yield
    authentication.clear_app_cache()


def test_no_persistent_connections_under_asgi():
    """Daphne runs each request's sync code in its own thread (Django's ThreadSensitiveContext), so CONN_MAX_AGE > 0
    would leave one open Postgres connection per request behind (Django ticket #33497). The App cache below removes
    the heartbeat's only query instead, so a heartbeat opens no connection at all."""
    assert settings.DATABASES["default"].get("CONN_MAX_AGE", 0) == 0


@pytest.mark.django_db
def test_many_heartbeats_look_the_app_up_at_most_once(django_assert_max_num_queries):
    app = make_app()
    c = app_client(app)
    server_id = register(c).json()["server_id"]
    authentication.clear_app_cache()
    with django_assert_max_num_queries(1):
        for _ in range(20):
            assert beat(c, server_id).status_code == 200


@pytest.mark.django_db
def test_cache_expires_after_60_seconds(monkeypatch, django_assert_num_queries):
    app = make_app()
    c = app_client(app)
    server_id = register(c).json()["server_id"]
    t = [1000.0]
    monkeypatch.setattr(authentication.time, "monotonic", lambda: t[0])
    authentication.clear_app_cache()
    with django_assert_num_queries(1):
        beat(c, server_id)
        t[0] += authentication.APP_CACHE_SECONDS - 1
        beat(c, server_id)
    t[0] += 2
    with django_assert_num_queries(1):
        beat(c, server_id)


@pytest.mark.django_db
def test_deleted_app_is_refused_at_once():
    app = make_app()
    c = app_client(app)
    server_id = register(c).json()["server_id"]
    assert beat(c, server_id).status_code == 200
    App.objects.filter(pk=app.pk).first().delete()
    assert beat(c, server_id).status_code in (401, 403)


@pytest.mark.django_db
def test_saved_app_is_looked_up_again(django_assert_num_queries):
    app = make_app()
    c = app_client(app)
    server_id = register(c).json()["server_id"]
    beat(c, server_id)
    app.set_app_secret("new-secret")  # regenerate: the cached copy is dropped
    with django_assert_num_queries(1):
        beat(c, server_id)
        beat(c, server_id)


@pytest.mark.django_db
def test_unknown_or_malformed_app_id_is_no_app():
    assert authentication._cached_app("00000000-0000-0000-0000-000000000000") is None
    assert authentication._cached_app("not-a-uuid") is None
