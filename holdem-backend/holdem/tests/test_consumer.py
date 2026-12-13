"""Hold'em WebSocket end to end with a fake matchmaker, launched from the launcher lobby's lineup (docs/matchmaker-spec.md
§13 step 6): layout registration, lineup seats, "starting" until the lineup is here, no-show abandon, watcher,
strangers refused, rematch through the launcher lobby."""
import asyncio
import functools
import importlib.util
import pathlib

import pytest
from channels.testing import WebsocketCommunicator

from holdem import actor, nexin
from nexin_game import MatchmakerClient

pytestmark = pytest.mark.django_db(transaction=True)
LOBBY_URL = "https://matchmaker.loki-console.com/join/0b6a1f2e-0000-4000-8000-000000000001"


def arun(fn):
    @functools.wraps(fn)
    def run(mm):
        asyncio.run(fn(mm))
    return run


def lineup(*people):
    return [{"team": 0, "seat": i, "identity_id": p, "name": f"{p}-lobby"} for i, p in enumerate(people)]


class FakeMatchmaker:
    def __init__(self):
        self.tickets, self.completed, self.registered, self.gs = {}, [], [], None
        self.accept_waits = False  # accept: others still to accept (the rematch lobby fills)

    def __call__(self, method, url, body, headers):
        path = url.split("/api/v2/", 1)[1]
        if path == "auth/app-token/":
            return 200, {"access": "t", "expires_in": 300}
        if path == "server/register":
            self.registered.append(body)
            return 201, {"server_id": "srv"}
        if path == "server/heartbeat":
            return 200, {"close": []}
        if path == "tickets/validate":
            t = self.tickets.pop(body["ticket"], None)
            return (200, t) if t else (401, {"detail": "Ticket already used."})
        if path.endswith("/complete"):
            self.completed.append(body["reason"])
            return 204, {}
        if path.endswith("/rematch"):
            return 201, {"offer_id": "o1", "expires_at": 9e9, "lobby_id": "l1", "lobby_url": LOBBY_URL}
        if path.endswith("/accept"):
            if self.accept_waits:
                return 200, {"waiting": True, "lobby_id": "l1", "lobby_url": LOBBY_URL}
            new = new_session(self, ("A", "B"))
            return 201, {"session_id": new, "tickets": {i: f"https://holdem/?ticket={i}2" for i in ("A", "B")},
                         "watcher_urls": []}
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


def control(mm, body):
    return mm.gs.handle_control({"Authorization": f"Bearer {mm.gs.control_token}"}, body)


def new_session(mm, people=("A", "B"), settings=None):
    status, body = control(mm, {"creator": {"identity_id": people[0], "name": people[0]}, "settings": settings or {},
                                "lineup": lineup(*people)})
    assert status == 201 and body["connect"]["path"] == "/", body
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


def _matchmaker_layouts():
    """The matchmaker's own validator (api/v2/layouts.py) when the repo is checked out next to us."""
    path = pathlib.Path(__file__).resolve().parents[3] / "matchmaker-backend" / "api" / "v2" / "layouts.py"
    if not path.exists():
        pytest.skip("matchmaker-backend not in this checkout (container run)")
    spec = importlib.util.spec_from_file_location("mm_layouts", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_registers_one_list_of_max_players_seats_no_bots_auto_start(mm):
    mm.gs.register()
    body = mm.registered[-1]
    assert body["lobby"] == {"teams": ["Players"], "seats_setting": "max_players", "bots": "none", "min_humans": 2,
                             "auto_start_when_full": True}
    assert body["roster_locked"] is True and body["players"] == {"min": 2, "max": 9}


def test_the_matchmaker_accepts_the_layout():
    from holdem.options import SCHEMA
    mod = _matchmaker_layouts()
    lay = mod.validate_layout(nexin.LOBBY, schema=SCHEMA, players_max=9)
    assert mod.resolve(lay, None, {"max_players": "3"}, 9)["per_team"] == [3]
    assert mod.resolve(lay, None, {}, 9)["per_team"] == [9]


def test_no_session_without_a_lineup_and_bad_lineups_refused(mm):
    status, body = control(mm, {"creator": {"identity_id": "A"}})
    assert status == 409 and "launcher lobby" in body["reason"]
    for bad in (lineup("A", "A"), [{"team": 0, "seat": 3, "identity_id": "A", "name": "A"}],
                lineup("A") + [{"team": 0, "seat": 1, "bot": True}], lineup("A", "B", "C", "D")):
        status, _ = control(mm, {"creator": {"identity_id": "A"}, "settings": {"max_players": "3"}, "lineup": bad})
        assert status == 400, bad
    assert mm.gs.sessions == {}


@arun
async def test_lineup_players_start_when_all_here_and_play_while_a_watcher_watches(mm):
    sid = new_session(mm)
    s = mm.gs.get(sid)
    assert s.state == "in_progress" and s.roster_locked and s.roster == ["A", "B"]
    a = await connect(mm.ticket("A", sid))
    hello = await a.receive_json_from()
    assert hello["type"] == "hello" and hello["role"] == "player" and hello["menus"]["emotes"]
    st = await until(a, lambda m: m["type"] == "state")
    assert st["view"]["state"] == "starting" and "game" not in st["view"]  # "Starting...", no table yet
    b = await connect(mm.ticket("B", sid))
    w = await connect(mm.ticket("W", sid, "watcher"))
    st = await until(a, lambda m: m["type"] == "state" and m["view"].get("hand"), 80)
    v = st["view"]
    assert {x["name"] for x in v["seats"]} == {"A-lobby", "B-lobby"}  # the lobby's names, seats 0 and 1
    assert {x["seat"] for x in v["seats"]} == {0, 1}
    mine = next(x for x in v["seats"] if x["you"])
    other = next(x for x in v["seats"] if not x["you"])
    assert mine["cards"] and other["cards"] is None
    ws = await until(w, lambda m: m["type"] == "state" and m["view"].get("hand"), 80)
    assert all(x["cards"] is None for x in ws["view"]["seats"])
    await w.send_json_to({"type": "act", "action": "fold"})
    err = await until(w, lambda m: m["type"] == "error")
    assert "Watchers" in err["message"]
    await w.send_json_to({"type": "chat", "text": "go on then"})
    chat = await until(a, lambda m: m["type"] == "chat")
    assert chat["text"] == "go on then" and chat["role"] == "watcher"
    for c in (a, b, w):
        await c.disconnect()


@arun
async def test_a_player_outside_the_lineup_is_refused(mm):
    sid = new_session(mm)
    c = await connect(mm.ticket("C", sid))
    m = await c.receive_json_from()
    assert m["type"] == "error" and m["fatal"] and "lineup" in m["message"]
    bad = await connect("nope")
    m = await bad.receive_json_from()
    assert m["type"] == "error" and m["fatal"]


@arun
async def test_leaving_while_starting_keeps_the_seat(mm):
    sid = new_session(mm, ("A", "B", "C"))
    a = await connect(mm.ticket("A", sid))
    await until(a, lambda m: m["type"] == "state")
    await a.disconnect()
    await asyncio.sleep(0.05)
    assert mm.gs.get(sid).roster == ["A", "B", "C"] and mm.completed == []
    assert "A" in mm.gs.get(sid).data["game"].players


def test_nobody_of_the_lineup_comes_the_game_is_abandoned(mm):
    now = [1000.0]
    mm.gs.clock = lambda: now[0]
    sid = new_session(mm)
    mm.gs.server_id = "srv"
    now[0] += 61
    mm.gs.tick()
    g = mm.gs.get(sid).data["game"]
    assert mm.completed == ["game abandoned"] and g.state == "ended" and g.next_wake(now[0]) is None


async def _ended_game(mm):
    sid = new_session(mm)
    a = await connect(mm.ticket("A", sid))
    b = await connect(mm.ticket("B", sid))
    await until(b, lambda m: m["type"] == "state" and m["view"]["state"] == "playing")
    g = mm.gs.get(sid).data["game"]
    g.state, g.result = "ended", {"reason": "A won", "places": []}  # end it without playing out the hands
    return a, b


@arun
async def test_rematch_goes_through_the_launcher_lobby(mm):
    a, b = await _ended_game(mm)
    await a.send_json_to({"type": "rematch"})
    r = await until(a, lambda m: m["type"] == "redirect")
    assert r["url"] == LOBBY_URL  # the proposer waits in the launcher lobby (old seats kept there)
    mm.accept_waits = True
    await b.send_json_to({"type": "rematch"})
    r = await until(b, lambda m: m["type"] == "redirect")
    assert r["url"] == LOBBY_URL
    for x in (a, b):
        await x.disconnect()


@arun
async def test_rematch_when_everyone_accepted_goes_straight_to_the_new_game(mm):
    a, b = await _ended_game(mm)
    await a.send_json_to({"type": "rematch"})
    await until(a, lambda m: m["type"] == "redirect")
    await b.send_json_to({"type": "rematch"})
    r = await until(b, lambda m: m["type"] == "redirect")
    assert r["url"] == "https://holdem/?ticket=B2"
    for x in (a, b):
        await x.disconnect()


@arun
async def test_ping_is_answered_with_its_t(mm):
    """Owner 2026-12-13: ping next to the framerate in every game (fpsMeter.ts watchPing)."""
    sid = new_session(mm)
    a = await connect(mm.ticket("A", sid))
    w = await connect(mm.ticket("W", sid, "watcher"))
    for c, t in ((a, 3), (w, 4)):
        await c.send_json_to({"type": "ping", "t": t})
        assert (await until(c, lambda m: m["type"] == "pong")) == {"type": "pong", "t": t}
    for c in (a, w):
        await c.disconnect()
