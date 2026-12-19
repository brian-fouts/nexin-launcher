"""Tower Defense on matchmaker v2: ticket seating, one player, read-only watchers, game over, Play again."""
import asyncio
import importlib.util
import pathlib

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
            self.rematch_watchers = body.get("watchers")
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


async def connect(ticket, sid, load=True):
    """A page that has loaded the game (it says `loaded`, as the browser does: owner 2026-12-20 loading gate)."""
    from config.asgi import application
    c = WebsocketCommunicator(application, f"/ws/tower-defense/?ticket={ticket}&session_id={sid}",
                              headers=[(b"origin", b"https://towerdefense.loki-console.com")])
    assert (await c.connect())[0]
    if load:
        await c.send_json_to({"type": "loaded"})
    return c


async def until(c, kind):
    msg = await c.receive_json_from(timeout=2)
    while msg["type"] != kind:
        msg = await c.receive_json_from(timeout=2)
    return msg


async def snap_where(c, pred, tries=60):
    for _ in range(tries):
        msg = await until(c, "snap")
        if pred(msg):
            return msg
    raise AssertionError("no matching snapshot")


def spot(game):
    """A buildable machine-gun spot; walks the character there."""
    for x in range(-140, 140, 3):
        for z in range(-140, 140, 3):
            game.player = [float(x), float(z)]
            if game.placement_error("machine_gun", x, z) is None:
                return x, z
    raise AssertionError("no spot")


def test_one_player_then_full_watchers_read_only(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        hello = await until(a, "hello")
        assert hello["role"] == "player" and hello["map"]["path"]["points"] and hello["config"]["towers"]
        assert mm.gs.get(sid).state == "in_progress"
        b = await connect(mm.ticket("B", sid), sid)
        assert (await until(b, "error"))["message"] == "This session is full."
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        hello = await until(w, "hello")
        assert hello["role"] == "watcher" and hello["player"] == "A"
        await snap_where(w, lambda s: s["spectators"] == ["W"])
        game = mm.gs.get(sid).data["game"]
        x, z = spot(game)
        await w.send_json_to({"type": "place", "tower": "machine_gun", "x": x, "z": z})  # ignored: watcher
        await a.send_json_to({"type": "place", "tower": "machine_gun", "x": x, "z": z})
        s = await snap_where(w, lambda s: s["towers"])
        assert s["gold"] == 0 and s["towers"][0][1] == "machine_gun" and s["lives"] == 20
        await a.send_json_to({"type": "place", "tower": "machine_gun", "x": x, "z": z})
        assert (await until(a, "error"))["message"] in ("Towers can't overlap.", "Not enough gold.")
        await a.send_json_to({"type": "input", "dx": 1, "dz": 0})
        p0 = (await until(w, "snap"))["player"][0]
        p1 = (await snap_where(w, lambda s: s["player"][0] > p0 + 3))["player"][0]
        assert p1 > p0
        for c in (a, w):
            await c.disconnect()
    asyncio.run(go())


def test_player_disconnect_pauses_until_they_return(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        await until(w, "snap")
        await a.disconnect()
        s = await snap_where(w, lambda s: s["paused"])
        assert s["pausedBy"] == "disconnect"
        t = s["t"]
        assert (await snap_where(w, lambda s: True))["t"] == t
        a2 = await connect(mm.ticket("A2", sid, identity="A"), sid)
        await snap_where(w, lambda s: not s["paused"] and s["t"] > t)
        await a2.send_json_to({"type": "pause", "paused": True})
        assert (await snap_where(w, lambda s: s["paused"]))["pausedBy"] == "player"
        for c in (a2, w):
            await c.disconnect()
    asyncio.run(go())


def test_game_over_reason_and_play_again_redirects(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        await until(a, "snap")
        game = mm.gs.get(sid).data["game"]
        game.lives = 1
        m = game._spawn_monster("grunt", {})
        m.s = game.path.length - 0.01
        assert (await snap_where(w, lambda s: s["result"]))["result"] == "A reached wave 1"
        for _ in range(50):
            if mm.completed:
                break
            await asyncio.sleep(0.02)
        await a.send_json_to({"type": "play_again"})
        assert "ticket=p" in (await until(a, "redirect"))["url"]
        assert "ticket=w" in (await until(w, "redirect"))["url"]
        assert [x["name"] for x in mm.rematch_watchers] == ["W"]  # so the watcher keeps their name
        for c in (a, w):
            await c.disconnect()
    asyncio.run(go())
    assert mm.completed == ["A reached wave 1"]


def test_play_again_always_answers(mm):
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        await until(a, "snap")
        await a.send_json_to({"type": "play_again"})  # too early: says so instead of staying silent
        assert (await until(a, "error"))["message"] == "The game isn't over yet."
        mm.gs.sessions.pop(sid)  # forgotten (an old finished game): tell the page to start over at the launcher
        await a.send_json_to({"type": "play_again"})
        assert (await until(a, "error"))["relaunch"] is True
        await a.disconnect()
    asyncio.run(go())


def test_bad_ticket_refused(mm):
    sid = new_session(mm)

    async def go():
        c = await connect("forged", sid, load=False)
        assert (await until(c, "error"))["message"]
    asyncio.run(go())


def test_control_endpoint_requires_token(client, mm):
    assert client.post("/internal/sessions", data={}, content_type="application/json").status_code == 401
    r = client.post("/internal/sessions", data={"creator": {"identity_id": "A"}}, content_type="application/json",
                    HTTP_AUTHORIZATION=f"Bearer {mm.gs.control_token}")
    assert r.status_code == 201 and r.json()["connect"]["path"] == "/"


def _matchmaker_layouts():
    """The matchmaker's own validator (api/v2/layouts.py) when the repo is checked out next to us."""
    path = pathlib.Path(__file__).resolve().parents[3] / "matchmaker-backend" / "api" / "v2" / "layouts.py"
    if not path.exists():
        pytest.skip("matchmaker-backend not in this checkout (container run)")
    spec = importlib.util.spec_from_file_location("mm_layouts", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_registers_a_one_seat_lobby_the_matchmaker_accepts():
    """Spec §13 step 7: TD declares a 1-seat layout; the matchmaker opens a lobby only for layouts of more than one
    seat (views._lobby_layout), so Create still returns the game URL at once."""
    sent = []

    def transport(method, url, body, headers):
        path = url.split("/api/v2/", 1)[1]
        if path == "auth/app-token/":
            return 200, {"access": "t", "expires_in": 300}
        sent.append((path, body))
        return 200, {"server_id": "s1", "heartbeat_seconds": 5}

    gs = nexin.build(MatchmakerClient("http://mm", "app", "s", transport=transport))
    gs.register()
    body = dict(sent)["server/register"]
    assert body["lobby"] == nexin.LOBBY and body["roster_locked"] is True
    assert body["players"] == {"min": 1, "max": 1} and "layout_by_setting" not in body
    mod = _matchmaker_layouts()
    layout = mod.resolve(mod.validate_layout(body["lobby"], schema=body["settings_schema"], players_max=1), None,
                         {}, 1)
    assert layout["seats"] == 1 and layout["per_team"] == [1] and layout["bots"] == "none"


def test_create_without_a_lineup_starts_at_once(mm):
    """The matchmaker's Create for a 1-seat game calls the control endpoint without a lineup: the session exists
    straight away and the creator's ticket seats them (no lobby, no waiting)."""
    sid = new_session(mm)
    s = mm.gs.get(sid)
    assert s.lineup == [] and "game" in s.data

    async def go():
        c = await connect(mm.ticket("A", sid), sid)
        assert (await until(c, "snap"))
        await c.disconnect()
    asyncio.run(go())


def test_production_image_is_safe():
    from pathlib import Path
    text = (Path(__file__).resolve().parents[2] / "Dockerfile").read_text()
    assert "ENV DEBUG=false" in text and "\nUSER 10001\n" in text and "COPY --from=sdk" in text


def test_ping_is_answered_with_its_t_for_players_and_watchers(mm):
    """Owner 2026-12-13: ping next to the framerate in every game (fpsMeter.ts watchPing)."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid)
        await until(a, "hello")
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        await until(w, "hello")
        for c, t in ((a, 5), (w, 6)):
            await c.send_json_to({"type": "ping", "t": t})
            assert await until(c, "pong") == {"type": "pong", "t": t}
        for c in (a, w):
            await c.disconnect()
    asyncio.run(go())


def test_a_new_game_waits_for_the_page_to_load(mm):
    """Owner 2026-12-20: "no one starts until everyone has finished loading", every game."""
    sid = new_session(mm)

    async def go():
        a = await connect(mm.ticket("A", sid), sid, load=False)
        w = await connect(mm.ticket("W", sid, role="watcher"), sid)
        s = await snap_where(w, lambda s: s["paused"])
        assert s["pausedBy"] == "loading" and s["t"] == 0
        assert (await snap_where(w, lambda s: True))["t"] == 0  # the countdown doesn't move
        await a.send_json_to({"type": "loaded"})
        await snap_where(w, lambda s: not s["paused"] and s["t"] > 0)
        for c in (a, w):
            await c.disconnect()
    asyncio.run(go())
