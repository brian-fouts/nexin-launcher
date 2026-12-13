"""The one client-IP helper (docs/tech/sharing-links.md S4): NUM_PROXIES-th X-Forwarded-For entry from the right."""
import pathlib

import pytest
from django.test import RequestFactory, override_settings

from api.client_ip import client_ip
from api.models import App, Server, User
from api.serializers import AppServerCreateSerializer

rf = RequestFactory()


def req(xff=None, remote="10.42.0.9"):
    kw = {"REMOTE_ADDR": remote}
    if xff is not None:
        kw["HTTP_X_FORWARDED_FOR"] = xff
    return rf.get("/", **kw)


def test_two_hops_from_the_right():
    assert client_ip(req("203.0.113.5, 10.42.1.1")) == "203.0.113.5"


def test_spoofed_leading_entries_never_count():
    assert client_ip(req("1.2.3.4, 5.6.7.8, 203.0.113.5, 10.42.1.1")) == "203.0.113.5"


def test_no_xff_falls_back_to_remote_addr():
    assert client_ip(req()) == "10.42.0.9"


@override_settings(REST_FRAMEWORK={"NUM_PROXIES": 0})
def test_no_proxies_means_remote_addr():
    from rest_framework.settings import api_settings
    api_settings.reload()
    try:
        assert client_ip(req("203.0.113.5, 10.42.1.1")) == "10.42.0.9"
    finally:
        api_settings.reload()


def test_no_caller_reads_the_first_xff_entry_itself():
    api = pathlib.Path(__file__).resolve().parents[1]
    offenders = [p.name for p in api.rglob("*.py") if "tests" not in p.parts and p.name != "client_ip.py"
                 and ("X_FORWARDED_FOR" in p.read_text() or "_get_client_ip" in p.read_text())]
    assert offenders == []


@pytest.mark.django_db
def test_server_ip_stored_from_the_helper():
    owner = User.objects.create_user(email="o@example.com", username="owner", password="x")
    app = App.objects.create(name="Checkers", description="", created_by=owner, app_secret="x")
    request = req("6.6.6.6, 203.0.113.5, 10.42.1.1")
    request.app = app
    s = AppServerCreateSerializer(data={"server_name": "S"}, context={"request": request})
    assert s.is_valid(), s.errors
    assert s.save().ip_address == "203.0.113.5"
    assert Server.objects.count() == 1
