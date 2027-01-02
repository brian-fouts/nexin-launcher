"""Tower Defense on demand (docs/game-servers.md): it announces itself, and an idle game warns and then ends."""
from django.core.management import call_command

from nexin_game import MatchmakerClient
from tower import analytics, consumers, nexin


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
        call_command("announce", "towerdefense/tower-defense-backend")
    finally:
        nexin.set_for_tests(None)
    path, said = launcher.calls[-1]
    assert (path, said["title"]) == ("server/announce", "towerdefense/tower-defense-backend")
    assert [s["key"] for s in said["settings_schema"]] == ["start_wave", "start_gold"]


def test_an_idle_game_says_when_it_ends():
    _, gs = server()
    status, made = gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, {
        "creator": {"identity_id": "A"}, "settings": {}, "lineup": [{"team": 0, "seat": 0, "identity_id": "A", "name": "A"}]})
    assert status == 201, made
    s = gs.get(made["session_id"])
    game = s.data["game"]
    assert consumers.snapshot(game, s)["idle"] is None
    gs.on_idle(s, 299)
    assert consumers.snapshot(game, s)["idle"] == 5
    gs.on_idle(s, None)
    assert consumers.snapshot(game, s)["idle"] is None


def test_a_game_nobody_played_ends_and_counts_as_walked_away():
    game = nexin.new_game(None)
    game.player_name = "A"
    consumers.abandon(game)
    assert game.phase == "over" and game.result == "Nobody was playing: the game ended at wave 1"
    assert game.snapshot([])["result"] == game.result
    assert analytics.play_fields(game, "s", "A")["outcome"] == "playing"
    before = game.result
    consumers.abandon(game)
    assert game.result == before
