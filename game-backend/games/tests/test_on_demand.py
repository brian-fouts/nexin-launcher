"""Checkers on demand (docs/game-servers.md): it announces itself, and says when an idle match ends."""
from django.core.management import call_command

from games import nexin
from nexin_game import MatchmakerClient


class Launcher:
    def __init__(self):
        self.calls = []

    def __call__(self, method, url, body, headers):
        self.calls.append((url.split("/api/v2/")[1], body))
        return 200, {"access": "t", "expires_in": 300, "server_id": "s", "close": []}


def server():
    launcher = Launcher()
    return launcher, nexin.build(MatchmakerClient("http://mm", "a", "s", transport=launcher))


def test_announce_command():
    launcher, gs = server()
    nexin.set_for_tests(gs)
    try:
        call_command("announce", "checkers/game-backend")
    finally:
        nexin.set_for_tests(None)
    path, said = launcher.calls[-1]
    assert path == "server/announce"
    assert (said["title"], said["name"], said["lobby"]) == ("checkers/game-backend", "Checkers", nexin.LOBBY)


def test_an_idle_match_shows_when_it_ends(monkeypatch):
    from games import consumers
    sent = []
    monkeypatch.setattr(consumers, "broadcast_sync", sent.append)
    _, gs = server()
    status, made = gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, {
        "creator": {"identity_id": "A"},
        "lineup": [{"team": 0, "seat": 0, "identity_id": "A", "name": "A"}, {"team": 1, "seat": 0, "bot": True}]})
    assert status == 201
    s = gs.get(made["session_id"])
    gs.on_idle(s, 300)
    assert s.data["idle"] == 300 and sent == [s.session_id]
    gs.on_idle(s, None)
    assert s.data["idle"] is None
