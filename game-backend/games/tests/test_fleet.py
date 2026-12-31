"""Checkers as a fleet (docs/game-servers.md): the pod's settings reach the server, and the autoscaler can ask it."""
from django.test import Client

from games import nexin
from nexin_game import MatchmakerClient


def test_the_pods_settings_reach_the_server(monkeypatch, tmp_path):
    monkeypatch.setenv("NEXIN_CAPACITY", "1")
    monkeypatch.setenv("NEXIN_POD_IP", "10.42.1.5")
    monkeypatch.setenv("NEXIN_DRAIN_FILE", str(tmp_path / "drain"))
    gs = nexin.build(MatchmakerClient("http://mm", "a", "s"))
    nexin.set_for_tests(gs)
    try:
        assert gs.route == "10-42-1-5"
        assert Client().get("/internal/load").json() == {
            "capacity": 1, "live": 0, "room": True, "busy": False, "draining": False}
        (tmp_path / "drain").touch()
        assert Client().get("/internal/load").json()["room"] is False
    finally:
        nexin.set_for_tests(None)


def test_no_settings_no_limit(monkeypatch):
    monkeypatch.delenv("NEXIN_CAPACITY", raising=False)
    assert nexin.build(MatchmakerClient("http://mm", "a", "s")).capacity == 0
