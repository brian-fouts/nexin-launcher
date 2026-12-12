"""The Room: lobby, host start, bots, late joiners, inputs, completion, rematch redirect."""
import asyncio
import random
from types import SimpleNamespace

import pytest

from arcade import catalog
from arcade.room import Room


class FakeServer:
    def __init__(self):
        self.calls = []

    def mark_started(self, sid):
        self.calls.append(("started", sid))

    def complete(self, sid, reason):
        self.calls.append(("complete", sid, reason))

    def propose_rematch(self, sid, seat, settings, watchers_allowed, watchers):
        self.calls.append(("propose", seat.identity_id))
        return {"offer_id": "o1", "expires_at": 0}

    def accept_rematch(self, offer_id, seat):
        return {"tickets": {"a": "https://x/a", "b": "https://x/b"}}


class Sock:
    def __init__(self):
        self.sent = []

    async def send_json(self, m):
        self.sent.append(m)


def seat(pid, role="player"):
    return SimpleNamespace(identity_id=pid, name=pid.upper(), role=role, kind="alias", session_id="s1")


def make(slug="bounty-hunters", settings=None):
    spec = catalog.GAMES[slug]
    session = SimpleNamespace(session_id="s1", settings=settings or {"bots": 2}, watchers_allowed=True)
    return Room(spec, session, FakeServer(), rng=random.Random(1))


async def settle():
    await asyncio.sleep(0.05)


@pytest.mark.asyncio
async def test_lobby_host_bots_start_and_play():
    r = make()
    a, b, w = Sock(), Sock(), Sock()
    assert await r.connect(a, seat("a")) == "player"
    await r.connect(b, seat("b"))
    await r.connect(w, seat("w", "watcher"))
    assert r.host == "a"
    await r.command(b, {"type": "start"})  # not the host
    assert r.phase == "lobby" and b.sent[-1]["type"] == "error"
    await r.command(a, {"type": "bots", "n": 99})
    assert r.bots == 7
    await r.command(a, {"type": "bots", "n": 1})
    await r.command(a, {"type": "start"})
    assert r.phase == "playing" and len(r.game.names) == 3
    await settle()
    assert ("started", "s1") in r.server.calls
    await r.command(a, {"type": "input", "mx": 1, "my": 0, "ax": 0, "ay": 0})
    await r.command(w, {"type": "input", "act": "fire"})  # watchers can't play
    for _ in range(10):
        r.tick(1 / 30)
    await r.broadcast()
    st = [m for m in a.sent if m["type"] == "state"][-1]
    assert st["phase"] == "playing" and "g" in st and "me" in st["g"]
    wst = [m for m in w.sent if m["type"] == "state"][-1]
    assert "me" not in wst["g"]


@pytest.mark.asyncio
async def test_late_joiner_plays_or_watches():
    r = make("bling-my-grunt", {"bots": 1})
    a = Sock()
    await r.connect(a, seat("a"))
    await r.command(a, {"type": "start"})
    late = Sock()
    assert await r.connect(late, seat("late")) == "watcher"  # bases are fixed at the start
    r2 = make("bounty-hunters", {"bots": 0})
    a2 = Sock()
    await r2.connect(a2, seat("a"))
    await r2.command(a2, {"type": "start"})
    late2 = Sock()
    assert await r2.connect(late2, seat("late")) == "player"


@pytest.mark.asyncio
async def test_host_moves_when_host_leaves_lobby():
    r = make()
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.disconnect(a)
    assert r.host == "b" and r.order == ["b"]


@pytest.mark.asyncio
async def test_result_completes_session_and_rematch_redirects():
    r = make()
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.command(a, {"type": "start"})
    r.game.result = "A won"
    r.tick(1 / 30)
    await settle()
    assert r.phase == "ended" and ("complete", "s1", "A won") in r.server.calls
    await r.command(a, {"type": "rematch"})
    assert r.rematch["from"] == "A"
    await r.command(b, {"type": "rematch"})
    assert {"type": "redirect", "url": "https://x/a"} in a.sent
    assert {"type": "redirect", "url": "https://x/b"} in b.sent


@pytest.mark.asyncio
async def test_static_data_sent_once_per_connection():
    r = make("castle-squabble", {"bots": 1})
    a = Sock()
    await r.connect(a, seat("a"))
    await r.command(a, {"type": "start"})
    await r.broadcast()
    await r.broadcast()
    statics = [m for m in a.sent if m.get("static")]
    assert len(statics) == 1 and "buildings" in statics[0]["static"]


@pytest.mark.asyncio
async def test_static_data_resent_when_the_game_changes_it():
    r = make("ice-shenanigans", {})
    a = Sock()
    await r.connect(a, seat("a"))
    await r.command(a, {"type": "start"})
    await r.broadcast()
    await r.broadcast()
    assert len([m for m in a.sent if m.get("static")]) == 1  # the map, once
    r.game._level_done(next(iter(r.game.players.values())))  # a new level: a new map
    await r.broadcast()
    statics = [m for m in a.sent if m.get("static")]
    assert len(statics) == 2 and statics[-1]["static"]["v"] == r.game.static_version


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def make_clocked(slug, settings, clock):
    spec = catalog.GAMES[slug]
    session = SimpleNamespace(session_id="s1", settings=settings, watchers_allowed=True)
    return Room(spec, session, FakeServer(), clock=clock, rng=random.Random(1))


@pytest.mark.asyncio
async def test_castle_lobby_waits_for_the_host_not_an_instant_start(monkeypatch):
    """Owner 2026-12-09: "i selected 4 player game and it just started immediately without giving anyone a chance to
    start. the host should start the game AFTER they have decided the correct people are in the correct seats"."""
    from arcade import room as room_mod
    monkeypatch.setattr(room_mod, "START_GRACE_SECONDS", 3.0)
    clock = Clock()
    r = make_clocked("castle-squabble", {"seats": 4}, clock)
    host, friend = Sock(), Sock()
    await r.connect(host, seat("a"))
    await r.broadcast()
    st = [m for m in host.sent if m["type"] == "state"][-1]
    assert st["phase"] == "lobby" and st["lobby"]["start_in"] == 3.0
    clock.t += 1.3  # prod: a start ~1.3 s after the page connected
    await r.command(host, {"type": "start"})
    assert r.phase == "lobby" and r.game is None and host.sent[-1]["type"] == "error"
    for _ in range(20):  # nothing starts it on its own
        r.tick(0.5)
        clock.t += 0.5
    assert r.phase == "lobby"
    await r.connect(friend, seat("b"))  # a friend joins and picks East
    await r.command(friend, {"type": "side", "side": 1})
    await r.command(friend, {"type": "start"})  # not the host
    assert r.phase == "lobby"
    await r.command(host, {"type": "start"})  # the host's own click, after the seats are sorted
    assert r.phase == "playing"
    assert {pid: p["team"] for pid, p in r.game.players.items() if pid in ("a", "b")} == {"a": 0, "b": 1}


@pytest.mark.asyncio
async def test_new_host_gets_the_grace_too(monkeypatch):
    from arcade import room as room_mod
    monkeypatch.setattr(room_mod, "START_GRACE_SECONDS", 3.0)
    clock = Clock()
    r = make_clocked("castle-squabble", {"seats": 4}, clock)
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    clock.t += 10
    await r.connect(b, seat("b"))
    await r.disconnect(a)
    assert r.host == "b" and r.lobby_view()["start_in"] == 3.0
    await r.command(b, {"type": "start"})
    assert r.phase == "lobby"
    clock.t += 3
    await r.command(b, {"type": "start"})
    assert r.phase == "playing"


@pytest.mark.asyncio
async def test_solo_vs_bots_rematch_redirects_straight_away():
    """Owner 2026-12-10: "the rematch button doesn't seem to work" (Castle Squabble alone vs bots). The matchmaker
    now answers a one-human rematch with the new session's tickets; the Room sends the player there at once."""
    r = make("castle-squabble", {"seats": 4})
    r.server.propose_rematch = lambda *a: {"session_id": "s2", "tickets": {"a": "https://x/new"}, "watcher_urls": []}
    a = Sock()
    await r.connect(a, seat("a"))
    await r.command(a, {"type": "start"})
    r.game.result = "East team won"
    r.tick(1 / 20)
    await r.command(a, {"type": "rematch"})
    assert {"type": "redirect", "url": "https://x/new"} in a.sent


def make_created(slug, settings, creator, clock):
    spec = catalog.GAMES[slug]
    session = SimpleNamespace(session_id="s1", settings=settings, watchers_allowed=True, creator_id=creator)
    return Room(spec, session, FakeServer(), clock=clock, rng=random.Random(1))


@pytest.mark.asyncio
async def test_creator_reclaims_host_in_lobby(monkeypatch):
    """Bling 2026-12-11 step 1 (B3): the leader keeps the host seat through a rematch. The session's creator takes the
    host seat on connect in the lobby even if someone else connected first; the start grace restarts."""
    from arcade import room as room_mod
    monkeypatch.setattr(room_mod, "START_GRACE_SECONDS", 3.0)
    clock = Clock()
    r = make_created("bling-my-grunt", {"bots": 0}, "lead", clock)
    b, lead = Sock(), Sock()
    await r.connect(b, seat("b"))
    assert r.host == "b"
    clock.t += 10
    await r.connect(lead, seat("lead"))
    assert r.host == "lead" and r.lobby_view()["start_in"] == 3.0
    await r.command(b, {"type": "start"})
    assert r.phase == "lobby"
    # creator leaves -> next human; creator reconnects in the lobby -> host again
    await r.disconnect(lead)
    assert r.host == "b"
    lead2 = Sock()
    await r.connect(lead2, seat("lead"))
    assert r.host == "lead"


@pytest.mark.asyncio
async def test_creator_does_not_take_host_mid_game():
    clock = Clock()
    r = make_created("bounty-hunters", {"bots": 0}, "lead", clock)
    lead, b = Sock(), Sock()
    await r.connect(lead, seat("lead"))
    await r.connect(b, seat("b"))
    await r.command(lead, {"type": "start"})
    assert r.phase == "playing"
    await r.disconnect(lead)
    assert r.host == "b"
    lead2 = Sock()
    await r.connect(lead2, seat("lead"))
    assert r.host == "b"  # host does not move during a game


@pytest.mark.asyncio
async def test_no_client_message_sets_host():
    clock = Clock()
    r = make_created("bling-my-grunt", {"bots": 0}, "lead", clock)
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    for msg in ({"type": "host", "id": "b"}, {"type": "claim_host"}, {"type": "side", "side": 0, "host": "b"},
                {"type": "bots", "n": 1, "host": True}):
        await r.command(b, msg)
    assert r.host == "a"
    # a non-creator seat claiming to be "creator" in a message changes nothing either
    await r.command(b, {"type": "start", "creator_id": "b"})
    assert r.phase == "lobby" and r.host == "a"


@pytest.mark.asyncio
async def test_no_creator_keeps_first_come_host():
    clock = Clock()
    r = make_created("bling-my-grunt", {"bots": 0}, "", clock)
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    assert r.host == "a"


# ------------------------------------------------------------------------------- seat grid (Flintlock Flags)
# Owner 2026-12-11: "the lobby starts empty with 2 teams and slots for users to sit at. players sit on whatever open
# seat they want or they can stand up and unseat themselves. the host assigns bots to specific seats. the game starts
# when the host clicks start game."

def make_flags(clock):
    return make_clocked("capture-the-flag", {"bots": 5}, clock)


def grid_of(sock):
    return [m for m in sock.sent if m["type"] == "state"][-1]["lobby"]["grid"]


@pytest.mark.asyncio
async def test_seat_grid_starts_empty_two_teams(monkeypatch):
    from arcade import room as room_mod
    monkeypatch.setattr(room_mod, "START_GRACE_SECONDS", 0.0)
    r = make_flags(Clock())
    a = Sock()
    await r.connect(a, seat("a"))
    await r.broadcast()
    g = grid_of(a)
    assert g["teams"] == ["Red", "Green"]
    assert g["seats"] == [[None] * 6, [None] * 6]  # nobody seated, no bots, whatever the old bots setting says
    lobby = [m for m in a.sent if m["type"] == "state"][-1]["lobby"]
    assert lobby["max_bots"] == 0 and r.bots == 0
    await r.command(a, {"type": "start"})  # nothing to play with
    assert r.phase == "lobby" and a.sent[-1]["type"] == "error"


@pytest.mark.asyncio
async def test_players_sit_move_and_stand(monkeypatch):
    r = make_flags(Clock())
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.command(a, {"type": "sit", "team": 1, "seat": 3})
    assert r.grid[1][3] == "a"
    await r.command(b, {"type": "sit", "team": 1, "seat": 3})  # taken
    assert r.grid[1][3] == "a" and b.sent[-1]["type"] == "error"
    await r.command(a, {"type": "sit", "team": 0, "seat": 0})  # moving frees the old seat
    assert r.grid[0][0] == "a" and r.grid[1][3] is None
    await r.command(a, {"type": "stand"})
    assert all(c is None for team in r.grid for c in team)
    for bad in ({"team": 2, "seat": 0}, {"team": 0, "seat": 6}, {"team": "x", "seat": 0}, {"team": -1, "seat": 0}):
        await r.command(a, {"type": "sit", **bad})
    assert all(c is None for team in r.grid for c in team)
    await r.command(b, {"type": "sit", "team": 0, "seat": 2})
    await r.disconnect(b)  # leaving the lobby frees the seat
    assert r.grid[0][2] is None


@pytest.mark.asyncio
async def test_only_the_host_seats_bots_and_not_on_players(monkeypatch):
    r = make_flags(Clock())
    a, b, w = Sock(), Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.connect(w, seat("w", "watcher"))
    await r.command(b, {"type": "bot_seat", "team": 0, "seat": 1})
    await r.command(w, {"type": "bot_seat", "team": 0, "seat": 1})
    await r.command(w, {"type": "sit", "team": 0, "seat": 1})  # watchers don't sit
    assert r.grid[0][1] is None
    await r.command(a, {"type": "bot_seat", "team": 0, "seat": 1})
    assert r.grid[0][1] == "@bot"
    await r.command(b, {"type": "sit", "team": 0, "seat": 1})  # a bot's seat is taken
    assert r.grid[0][1] == "@bot"
    await r.command(a, {"type": "bot_seat", "team": 0, "seat": 1})  # the host takes the bot out again
    assert r.grid[0][1] is None
    await r.command(b, {"type": "sit", "team": 0, "seat": 1})
    await r.command(a, {"type": "bot_seat", "team": 0, "seat": 1})  # not on a player
    assert r.grid[0][1] == "b"
    await r.broadcast()
    assert grid_of(a)["seats"][0][1] == {"id": "b"}


@pytest.mark.asyncio
async def test_host_start_plays_exactly_the_seats(monkeypatch):
    from arcade import room as room_mod
    monkeypatch.setattr(room_mod, "START_GRACE_SECONDS", 3.0)
    clock = Clock()
    r = make_flags(clock)
    a, b, c = Sock(), Sock(), Sock()
    for s, pid in ((a, "a"), (b, "b"), (c, "c")):
        await r.connect(s, seat(pid))
    await r.command(a, {"type": "sit", "team": 1, "seat": 0})
    await r.command(b, {"type": "sit", "team": 1, "seat": 5})  # both humans on Green
    for i in (0, 2):
        await r.command(a, {"type": "bot_seat", "team": 0, "seat": i})
    await r.command(a, {"type": "bot_seat", "team": 1, "seat": 3})
    for _ in range(20):  # nothing starts it on its own
        r.tick(0.5)
        clock.t += 0.5
    assert r.phase == "lobby"
    await r.command(b, {"type": "start"})  # not the host
    assert r.phase == "lobby"
    await r.command(a, {"type": "start"})
    assert r.phase == "playing"
    teams = {pid: g.team for pid, g in r.game.gunners.items()}
    assert teams["a"] == 1 and teams["b"] == 1 and "c" not in teams  # c stood: c watches
    bots = [pid for pid in teams if pid in r.game.bots]
    # 2 Red vs 3 Green: Start fills Red with one more bot (owner 2026-12-12: "ctf should always have balanced teams")
    assert sorted(teams[p] for p in bots) == [0, 0, 0, 1] and len(teams) == 6
    late = Sock()
    assert await r.connect(late, seat("late")) == "watcher"  # seats were fixed at the start
    c2 = Sock()
    assert await r.connect(c2, seat("c")) == "watcher"
    a2 = Sock()
    assert await r.connect(a2, seat("a")) == "player"  # a seated player coming back keeps playing
