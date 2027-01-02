"""Shared Room test helpers: a fake GameServer and a launcher-lobby lineup builder (docs/matchmaker-spec.md §13)."""
import json
import random
from types import SimpleNamespace

from arcade import catalog
from arcade.room import Room

BOT = "@bot"


class FakeServer:
    """The parts of nexin_game.GameServer the Room calls. absent_seats follows the room's live sockets, as the SDK's
    does from its connection counts."""

    def __init__(self):
        self.calls = []
        self.room = None
        self.propose = {"offer_id": "o1", "expires_at": 0}
        self.accept = {"tickets": {"a": "https://x/a", "b": "https://x/b"}}

    def mark_started(self, sid):
        self.calls.append(("started", sid))

    def complete(self, sid, reason):
        self.calls.append(("complete", sid, reason))

    def propose_rematch(self, sid, seat, settings, watchers_allowed, watchers):
        self.calls.append(("propose", seat.identity_id))
        return self.propose

    def accept_rematch(self, offer_id, seat):
        self.calls.append(("accept", seat.identity_id))
        return self.accept

    def absent_seats(self, sid):
        # identities with a player socket open (the SDK counts connections by identity; the game knows ordinals)
        here = {s.identity_id for s in self.room.sockets.values() if s.role == "player"} if self.room else set()
        return [dict(e) for e in self.room.lineup if not e.get("bot") and e["identity_id"] not in here]


class Sock:
    def __init__(self):
        self.sent = []

    async def send(self, text_data):  # a STAGGERED game writes its own text
        await self.send_json(json.loads(text_data))

    async def send_json(self, m):
        self.sent.append(m)

    def states(self):
        return [m for m in self.sent if m["type"] == "state"]

    def redirects(self):
        return [m["url"] for m in self.sent if m["type"] == "redirect"]


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def seat(pid, role="player"):
    return SimpleNamespace(identity_id=pid, name=pid.upper(), role=role, kind="alias", session_id="s1")


def lineup(*teams) -> list:
    """lineup(["a", BOT, None], ["b"]): per team its seats in order; a name is a human (name = id upper-cased), BOT a
    bot, None an empty seat (no entry)."""
    out = []
    for t, seats in enumerate(teams):
        for i, c in enumerate(seats):
            if c == BOT:
                out.append({"team": t, "seat": i, "bot": True})
            elif c is not None:
                out.append({"team": t, "seat": i, "identity_id": c, "name": c.upper()})
    return out


def make_room(slug, settings=None, line=None, clock=None, sid="s1", seed=1, load_gate=False):
    """A room; load_gate=False plays as soon as the game is built (no browser to say "loaded": test_room.py tests the
    gate itself with load_gate=True)."""
    server = FakeServer()
    session = SimpleNamespace(session_id=sid, settings=dict(settings or {}), watchers_allowed=True,
                              lineup=list(line or []))
    kw = {"clock": clock, "load_gate": load_gate} if clock else {"load_gate": load_gate}
    r = Room(catalog.GAMES[slug], session, server, rng=random.Random(seed), **kw)
    server.room = r
    return r


# --- simulation tests (sim_tests.txt): CI skips them (-m "not sim"); scripts/test-sims.sh runs them before a merge
_SIM_FILE = __import__("pathlib").Path(__file__).with_name("sim_tests.txt")
SIM_TESTS = {l.strip() for l in _SIM_FILE.read_text().splitlines() if l.strip() and not l.startswith("#")}


def pytest_collection_modifyitems(config, items):
    import pytest
    for item in items:
        if item.nodeid in SIM_TESTS or item.nodeid.replace("arcade-backend/", "", 1) in SIM_TESTS:
            item.add_marker(pytest.mark.sim)
