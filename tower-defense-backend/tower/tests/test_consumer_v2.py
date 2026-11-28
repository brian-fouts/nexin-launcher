"""Tower Defense on matchmaker v2: ticket seating, one player, read-only watchers, game over, Play again."""
import asyncio

import pytest
from channels.layers import channel_layers
from channels.testing import WebsocketCommunicator

from nexin_game import MatchmakerClient
from tower import nexin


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
        if path.endswith("/rematch"):  # single player: Play again creates at once, via the control endpoint
            _, created = self.gs.handle_control({"Authorization": f"Bearer {self.gs.control_token}"},
                                                {"creator": body["proposer"]})
            sid = created["session_id"]
            return 201, {"session_id": sid, "tickets": {body["proposer"]["identity_id"]: f"https://x/?ticket=p&session_id={sid}"},
                         "watcher_urls": [f"https://x/?ticket=w&session_id={sid}"]}
        return 200, {}

    def ticket(self, key, sid, role="player", identity=None):
        self.tickets[key] = {"identity_id": identity or key, "name": key, "kind": "alias", "session_id": sid,
                             "role": role, "settings": {}, "watchers_allowed": True}
        return key


@pytest.fixture
def mm():
    channel_layers.backends = {}
    fake = FakeMatchmaker()
    fake.gs = nexin.build(MatchmakerClient("http://mm", "app", "s", transport=fake))
    nexin.set_for_tests(fake.gs)
    yield fake
    nexin.set_for_tests(None)


def new_session(mm):
    status, body = mm.gs.handle_control({"Authorization": f"Bearer {mm.gs.control_token}"},
                                        {"creator": {"identity_id": "A", "name": "A"}})
    assert status == 201
    return body["session_id"]


async def connect(ticket, sid):
    from config.asgi import application
    c = WebsocketCommunicator(application, f"/ws/tower-defense/?ticket={ticket}&session_id={sid}",
                              headers=[(b"origin", b"https://towerdefense.loki-console.com")])
    assert (await c.connect())[0]
    return c


async def until(c, kind):
    msg = await c.receive_json_from(timeout=2)
    while msg["type"] != kind:
        msg = await c.receive_json_from(timeout=2)
    return msg


def test_one_player_then_full_watchers_read_only(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        assert (await until(a, "hello"))["role"] == "player"
        assert mm.gs.get(sid).state == "in_progress"
        b = await connect(mm.ticket("B", sid), sid)
        assert (await until(b, "error"))["message"] == "This session is full."
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        hello = await until(w, "hello")
        assert hello["role"] == "watcher" and hello["player"] == "A"
        await until(w, "state")
        await w.send_json_to({"type": "start_wave"})  # ignored
        await a.send_json_to({"type": "place_tower", "towerType": "archer", "x": 1, "z": 2})
        s = (await until(w, "state"))["state"]
        assert s["wave"] == 1 and len(s["towers"]) == 1 and s["gold"] == 200
        for c in (a, w):
            await c.disconnect()
    asyncio.run(go())


def test_game_over_reason_and_play_again_redirects(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        await until(a, "state")
        await until(w, "state")
        await a.send_json_to({"type": "game_over", "wave": 12})
        assert (await until(w, "state"))["result"] == "A reached wave 12"
        await a.send_json_to({"type": "play_again"})
        assert "ticket=p" in (await until(a, "redirect"))["url"]
        assert "ticket=w" in (await until(w, "redirect"))["url"]
        for c in (a, w):
            await c.disconnect()
    asyncio.run(go())
    assert mm.completed == ["A reached wave 12"]


def test_bad_ticket_refused(mm):
    sid = new_session(mm)

    async def go():
        c = await connect("forged", sid)
        assert (await until(c, "error"))["message"]
    asyncio.run(go())


def test_control_endpoint_requires_token(client, mm):
    assert client.post("/internal/sessions", data={}, content_type="application/json").status_code == 401
    r = client.post("/internal/sessions", data={"creator": {"identity_id": "A"}}, content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {mm.gs.control_token}")
    assert r.status_code == 201 and r.json()["connect"]["path"] == "/"


def test_production_image_is_safe():
    from pathlib import Path
    text = (Path(__file__).resolve().parents[2] / "Dockerfile").read_text()
    assert "ENV DEBUG=false" in text and "\nUSER 10001\n" in text and "COPY --from=sdk" in text
