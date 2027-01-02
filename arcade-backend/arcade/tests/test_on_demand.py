"""The arcade on demand (docs/game-servers.md): a server serves the one game it was started for, and each is announced."""
import asyncio
from types import SimpleNamespace

import pytest
from django.core.management import call_command

from arcade import catalog, nexin, room as room_mod, warm
from arcade.consumers import ArcadeConsumer
from nexin_game import MatchmakerClient


class Launcher:
    def __init__(self):
        self.calls = []

    def __call__(self, method, url, body, headers):
        self.calls.append((url.split("/api/v2/")[1], body))
        return 200, {"access": "t", "expires_in": 300, "server_id": "s", "close": []}


def server(launcher, slug):
    return nexin.build(catalog.GAMES[slug], MatchmakerClient("http://mm", "a", "s", transport=launcher))


@pytest.fixture
def clean():
    yield
    nexin._servers.clear()
    room_mod.ROOMS.clear()


def test_every_game_is_announced_with_its_own_name(clean):
    launcher = Launcher()
    for slug in catalog.GAMES:
        nexin.set_for_tests(slug, server(launcher, slug))
    call_command("announce", "arcade/arcade-backend")
    said = {b["title"]: b["name"] for p, b in launcher.calls if p == "server/announce"}
    assert said == {f"arcade/arcade-backend/{s}": g.name for s, g in catalog.GAMES.items()}


def test_a_server_serves_only_the_game_it_was_started_for(clean, monkeypatch):
    started = []
    monkeypatch.setattr(nexin, "start_from_env", lambda s: started.append(s.name))
    for slug in ("een", "chonk-sticks"):
        nexin.set_for_tests(slug, server(Launcher(), slug))
    monkeypatch.delenv("NEXIN_HEARTBEAT", raising=False)
    monkeypatch.setenv("NEXIN_GAME", "een")
    nexin.start_if_configured()
    assert started == [catalog.GAMES["een"].name]
    assert set(warm.load()) == {"een"}


@pytest.mark.parametrize("game", ["no-such-game", "een"])
def test_a_server_that_can_serve_nothing_stops(clean, monkeypatch, game):
    monkeypatch.delenv("NEXIN_HEARTBEAT", raising=False)
    monkeypatch.delenv("EEN_APP_ID", raising=False)
    monkeypatch.setenv("NEXIN_GAME", game)
    with pytest.raises((KeyError, RuntimeError)):
        nexin.start_if_configured()


def test_one_match_for_the_start_it_was_made_for(clean, monkeypatch):
    monkeypatch.setenv("NEXIN_CAPACITY", "1")
    monkeypatch.setenv("NEXIN_START_ID", "arcade-backend-1")
    monkeypatch.setenv("NEXIN_POD_IP", "10.42.1.5")
    gs = server(Launcher(), "een")
    assert (gs.capacity, gs.start_id, gs.route) == (1, "arcade-backend-1", "10-42-1-5")


def test_an_idle_match_says_when_it_ends(clean):
    r = SimpleNamespace(idle=None, dirty=False, _background=set())
    room_mod.ROOMS["s1"] = r
    s = SimpleNamespace(session_id="s1")
    nexin._on_idle(s, 299)
    assert (r.idle, r.dirty) == (5, True)
    r.dirty = False
    nexin._on_idle(s, 290)
    assert not r.dirty  # the same minute: nothing to send
    nexin._on_idle(s, None)
    assert (r.idle, r.dirty) == (None, True)
    nexin._on_idle(SimpleNamespace(session_id="gone"), 299)


def test_the_server_waits_until_the_result_is_sent(clean):
    r = SimpleNamespace(_background=set())
    room_mod.ROOMS["s1"] = r
    assert not nexin._saving()
    r._background.add("result on its way")
    assert nexin._saving()


def test_only_a_person_keeps_a_match_going_not_input_a_page_sends_by_itself():
    acted, got = [], []

    async def command(_consumer, m):
        got.append(m["type"])
    c = ArcadeConsumer()
    c.seat = "seat"
    c.room = SimpleNamespace(command=command)
    c.server = SimpleNamespace(touch=lambda s: None, acted=acted.append)

    async def go():
        for kind in ("input", "loaded", "here", "rematch"):
            await c.receive_json({"type": kind})
    asyncio.run(go())
    assert acted == ["seat", "seat"] and got == ["input", "loaded", "here", "rematch"]
