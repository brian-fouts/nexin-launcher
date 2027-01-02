"""Hold'em on demand (docs/game-servers.md): it announces itself, and an idle table warns and then closes."""
import asyncio

from django.core.management import call_command

from holdem import actor, nexin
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


def table(gs):
    status, made = gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, {
        "creator": {"identity_id": "A"}, "settings": {},
        "lineup": [{"team": 0, "seat": i, "identity_id": p, "name": p} for i, p in enumerate("AB")]})
    assert status == 201, made
    return gs.get(made["session_id"])


def test_announce_command():
    launcher, gs = server()
    nexin.set_for_tests(gs)
    try:
        call_command("announce", "holdem/holdem-backend")
    finally:
        nexin.set_for_tests(None)
    path, said = launcher.calls[-1]
    assert (path, said["title"], said["lobby"]) == ("server/announce", "holdem/holdem-backend", nexin.LOBBY)


def test_an_idle_table_says_when_it_closes_and_a_person_takes_it_back():
    _, gs = server()
    s = table(gs)
    g = s.data["game"]
    g.dirty = False
    gs.on_idle(s, 299)
    assert (g.idle, g.dirty) == (5, True)
    g.dirty = False
    gs.on_idle(s, 290)
    assert not g.dirty  # the same minute: nothing to send
    gs.on_idle(s, None)
    assert (g.idle, g.dirty) == (None, True)


def test_the_server_waits_for_the_result_of_a_table_that_was_closed():
    _, gs = server()
    s = table(gs)

    async def go():
        a = actor.TableActor(s, server=gs)
        actor.ACTORS[s.session_id] = a
        try:
            assert not nexin._saving()
            gs.on_close(s, "game abandoned")
            assert nexin._saving()
            a.completed = True
            assert not nexin._saving()
        finally:
            actor.ACTORS.clear()
    asyncio.run(go())
