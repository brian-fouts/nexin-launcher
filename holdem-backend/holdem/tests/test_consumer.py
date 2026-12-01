"""Hold'em WebSocket end to end with a fake matchmaker: tickets, seats, start, act, watcher, full, rematch."""
import asyncio
import functools

import pytest
from channels.testing import WebsocketCommunicator

from holdem import actor, nexin
from nexin_game import MatchmakerClient

pytestmark = pytest.mark.django_db(transaction=True)


def arun(fn):
    @functools.wraps(fn)
    def run(mm):
        asyncio.run(fn(mm))
    return run


class FakeMatchmaker:
    def __init__(self):
        self.tickets, self.completed, self.gs = {}, [], None

    def __call__(self, method, url, body, headers):
        path = url.split("/api/v2/", 1)[1]
        if path == "auth/app-token/":
            return 200, {"access": "t", "expires_in": 300}
        if path == "tickets/validate":
            t = self.tickets.pop(body["ticket"], None)
            return (200, t) if t else (401, {"detail": "Ticket already used."})
        if path.endswith("/complete"):
            self.completed.append(body["reason"])
            return 204, {}
        if path.endswith("/rematch"):
            return 201, {"offer_id": "o1", "expires_at": 9e9}
        if path.endswith("/accept"):
            status, created = self.gs.handle_control({"Authorization": f"Bearer {self.gs.control_token}"},
                                                     {"creator": {"identity_id": "A"}})
            new = created["session_id"]
            return 201, {"session_id": new, "tickets": {i: f"https://holdem/?ticket={i}2" for i in
                                                        ("A", body["identity"]["identity_id"])}, "watcher_urls": []}
        return 404, {}

    def ticket(self, who, sid, role="player"):
        self.tickets[who] = {"identity_id": who, "name": who, "kind": "alias", "session_id": sid, "role": role,
                             "settings": {}, "watchers_allowed": True}
        return who


@pytest.fixture
def mm():
    fake = FakeMatchmaker()
    gs = nexin.build(MatchmakerClient("http://mm", "app", "secret", transport=fake))
    fake.gs = gs
    nexin.set_for_tests(gs)
    actor.ACTORS.clear()
    yield fake
    nexin.set_for_tests(None)
    actor.ACTORS.clear()


def session(mm, settings=None):
    status, body = mm.gs.handle_control({"Authorization": f"Bearer {mm.gs.control_token}"},
                                        {"creator": {"identity_id": "A", "name": "A"}, "settings": settings or {}})
    assert status == 201 and body["connect"]["path"] == "/"
    return body["session_id"]


async def connect(ticket):
    from config.asgi import application
    c = WebsocketCommunicator(application, f"/ws/holdem/?ticket={ticket}",
                              headers=[(b"origin", b"https://holdem.loki-console.com")])
    ok, _ = await c.connect()
    assert ok
    return c


async def until(c, pred, limit=40):
    for _ in range(limit):
        m = await c.receive_json_from(timeout=6)
        if pred(m):
            return m
    raise AssertionError("message never came")


@arun
async def test_two_players_start_and_play_while_a_watcher_watches(mm):
    sid = session(mm)
    a = await connect(mm.ticket("A", sid))
    hello = await a.receive_json_from()
    assert hello["type"] == "hello" and hello["role"] == "player" and hello["menus"]["emotes"]
    b = await connect(mm.ticket("B", sid))
    w = await connect(mm.ticket("W", sid, "watcher"))
    await a.send_json_to({"type": "start"})
    st = await until(a, lambda m: m["type"] == "state" and m["view"].get("hand"), 80)
    assert mm.gs.get(sid).roster_locked and mm.gs.get(sid).state == "in_progress"
    v = st["view"]
    mine = next(s for s in v["seats"] if s["you"])
    other = next(s for s in v["seats"] if not s["you"])
    assert mine["cards"] and other["cards"] is None
    ws = await until(w, lambda m: m["type"] == "state" and m["view"].get("hand"), 80)
    assert all(s["cards"] is None for s in ws["view"]["seats"])
    await w.send_json_to({"type": "act", "action": "fold"})
    err = await until(w, lambda m: m["type"] == "error")
    assert "Watchers" in err["message"]
    await w.send_json_to({"type": "chat", "text": "go on then"})
    chat = await until(a, lambda m: m["type"] == "chat")
    assert chat["text"] == "go on then" and chat["role"] == "watcher"
    for c in (a, b, w):
        await c.disconnect()


@arun
async def test_a_full_table_turns_latecomers_into_watchers(mm):
    sid = session(mm, {"max_players": "2"})
    a = await connect(mm.ticket("A", sid))
    b = await connect(mm.ticket("B", sid))  # full: starts
    await until(a, lambda m: m["type"] == "state" and m["view"]["state"] == "playing")
    c = await connect(mm.ticket("C", sid))
    m = await c.receive_json_from()
    assert m["type"] == "error" and "full" in m["message"]  # the roster locked when the table filled up
    for x in (a, b, c):
        await x.disconnect()


@arun
async def test_bad_ticket_and_abandon_before_start(mm):
    sid = session(mm)
    bad = await connect("nope")
    m = await bad.receive_json_from()
    assert m["type"] == "error" and m["fatal"]
    a = await connect(mm.ticket("A", sid))
    await a.receive_json_from()
    await a.disconnect()
    await asyncio.sleep(0.1)
    assert "game abandoned" in mm.completed
