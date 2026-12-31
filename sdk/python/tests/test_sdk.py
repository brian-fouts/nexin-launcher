"""SDK unit tests against a fake matchmaker (no network, no Django)."""
import pytest

from nexin_game import GameServer, MatchmakerClient, SeatError, SessionRefused
from nexin_game import server as srv


class FakeMatchmaker:
    def __init__(self):
        self.calls = []
        self.servers = set()
        self.tickets = {}
        self.close = []
        self.n = 0

    def __call__(self, method, url, body, headers):
        path = url.split("/api/v2/", 1)[1]
        self.calls.append((path, body))
        if path == "auth/app-token/":
            return 200, {"access": "tok", "expires_in": 300}
        if path == "server/register":
            self.n += 1
            self.servers.add(f"srv{self.n}")
            return 201, {"server_id": f"srv{self.n}", "heartbeat_seconds": 5}
        if path == "server/heartbeat":
            if body["server_id"] not in self.servers:
                return 404, {"detail": "Unknown server"}
            close, self.close = self.close, []
            return 200, {"close": close}
        if path == "tickets/validate":
            t = self.tickets.pop(body["ticket"], None)
            return (200, t) if t else (401, {"detail": "Ticket already used."})
        if path.endswith("/complete"):
            return 204, {}
        return 404, {}

    def ticket(self, name, session_id, role="player", identity=None):
        self.tickets[name] = {"identity_id": identity or name, "name": name, "kind": "alias", "session_id": session_id,
                              "role": role, "settings": {}, "watchers_allowed": True}
        return name


class Clock:
    t = 1000.0

    def __call__(self):
        return self.t


@pytest.fixture
def env():
    mm = FakeMatchmaker()
    clock = Clock()
    gs = GameServer(MatchmakerClient("http://mm", "app", "secret", transport=mm), name="Checkers",
                    frontend_url="https://game.loki-console.com", control_url="http://game:8001/internal/",
                    players=(2, 2), watchers_max=1, connect_path="/checkers", clock=clock)
    gs.tick()
    return mm, gs, clock


def create(gs, watchers_allowed=True):
    status, body = gs.handle_control({"Authorization": f"Bearer {gs.control_token}"},
                                     {"settings": {}, "watchers_allowed": watchers_allowed,
                                      "creator": {"identity_id": "A", "name": "A"}})
    assert status == 201
    return body["session_id"]


def test_register_sends_contract(env):
    mm, gs, _ = env
    reg = next(b for p, b in mm.calls if p == "server/register")
    assert reg["control_token"] == gs.control_token and len(gs.control_token) >= 32
    assert reg["players"] == {"min": 2, "max": 2} and reg["watchers"] == {"max": 1}


def test_control_requires_token(env):
    _, gs, _ = env
    assert gs.handle_control({"Authorization": "Bearer nope"}, {})[0] == 401
    assert gs.handle_control({}, {})[0] == 401


def test_control_creates_session_and_returns_connect(env):
    _, gs, _ = env
    status, body = gs.handle_control({"authorization": f"Bearer {gs.control_token}"}, {"creator": {"identity_id": "A"}})
    assert status == 201 and body["connect"] == {"path": "/checkers", "params": {}}
    assert gs.get(body["session_id"]).creator_id == "A"


def test_control_refusal_is_409(env):
    _, gs, _ = env
    def refuse(s):
        raise SessionRefused("Too many games.")
    gs.on_create = refuse
    assert gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, {}) == (409, {"reason": "Too many games."})


def test_seating_full_and_resume(env):
    mm, gs, _ = env
    sid = create(gs)
    a = gs.join(mm.ticket("A", sid))
    b = gs.join(mm.ticket("B", sid))
    with pytest.raises(SeatError, match="full"):
        gs.join(mm.ticket("C", sid))
    gs.disconnect(a)
    again = gs.join(mm.ticket("A2", sid, identity="A"))
    assert again.resumed and gs.get(sid).connected_players() == ["A", "B"]
    assert b.role == "player"


def test_ticket_single_use_and_session_bound(env):
    mm, gs, _ = env
    sid, other = create(gs), create(gs)
    t = mm.ticket("A", sid)
    with pytest.raises(SeatError, match="another session"):
        gs.join(t, session_id=other)
    with pytest.raises(SeatError):
        gs.join(t)


def test_watchers_limit_and_not_allowed(env):
    mm, gs, _ = env
    sid = create(gs)
    w = gs.join(mm.ticket("W1", sid, role="watcher"))
    assert w.role == "watcher"
    with pytest.raises(SeatError, match="No more watchers"):
        gs.join(mm.ticket("W2", sid, role="watcher"))
    closed = create(gs, watchers_allowed=False)
    with pytest.raises(SeatError, match="isn't allowed"):
        gs.join(mm.ticket("W3", closed, role="watcher"))


def test_snapshot_counts_players_and_watchers(env):
    mm, gs, clock = env
    sid = create(gs)
    gs.join(mm.ticket("A", sid))
    gs.join(mm.ticket("W", sid, role="watcher"))
    gs.lock_roster(sid)
    gs.mark_started(sid)
    snap = gs.snapshot()[0]
    assert snap["roster"] == ["A"] and snap["connected_players"] == ["A"] and snap["active_players"] == ["A"]
    assert snap["watchers"] == 1 and snap["roster_locked"] and snap["state"] == "in_progress"
    clock.t += srv.ACTIVE_SECONDS + 1
    assert gs.snapshot()[0]["active_players"] == []


def test_reregisters_after_404(env):
    mm, gs, _ = env
    sid = create(gs)
    mm.servers.clear()  # matchmaker restarted
    gs.tick()
    assert gs.server_id == "srv2"
    assert mm.calls[-1][0] == "server/heartbeat" and mm.calls[-1][1]["sessions"][0]["session_id"] == sid


def test_creator_never_connects_abandoned(env):
    mm, gs, clock = env
    sid = create(gs)
    clock.t += srv.CREATOR_TIMEOUT + 1
    gs.tick()
    assert gs.get(sid).complete_reason == "game abandoned"
    assert ("server/sessions/%s/complete" % sid, {"reason": "game abandoned", "roster": [], "watchers": 0}) in mm.calls
    assert gs.snapshot() == []


def test_matchmaker_close_calls_hook(env):
    mm, gs, _ = env
    sid = create(gs)
    gs.join(mm.ticket("A", sid))
    seen = []
    gs.on_close = lambda s, reason: seen.append((s.session_id, reason))
    mm.close = [{"session_id": sid, "reason": "game abandoned"}]
    gs.tick()
    assert seen == [(sid, "game abandoned")] and gs.get(sid).state == "complete"


def test_complete_is_final(env):
    mm, gs, _ = env
    sid = create(gs)
    gs.complete(sid, "Brian won")
    gs.complete(sid, "stalemate")
    assert gs.get(sid).complete_reason == "Brian won"
    with pytest.raises(SeatError, match="over"):
        gs.join(mm.ticket("A", sid))


def test_unlocked_roster_frees_seat(env):
    mm, _, clock = env
    gs = GameServer(MatchmakerClient("http://mm", "app", "s", transport=mm), name="Soccer",
                    frontend_url="https://x.loki-console.com", control_url="http://x/", players=(1, 1),
                    roster="unlocked", clock=clock)
    sid = create(gs)
    a = gs.join(mm.ticket("A", sid))
    with pytest.raises(SeatError):
        gs.join(mm.ticket("B", sid))
    gs.disconnect(a)
    assert gs.join(mm.ticket("B", sid)).identity_id == "B"


def test_singleton_world_and_full_message(env):
    mm, _, clock = env
    gs = GameServer(MatchmakerClient("http://mm", "app", "s", transport=mm), name="World",
                    frontend_url="https://w.loki-console.com", control_url="http://w/", players=(1, 1),
                    mode="singleton", roster="unlocked", clock=clock)
    gs.open_world()
    assert gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, {})[0] == 409
    gs.join(mm.ticket("A", "world"))
    with pytest.raises(SeatError, match="Server is full"):
        gs.join(mm.ticket("B", "world"))


def test_client_refreshes_token_once_on_401():
    calls = []

    def transport(method, url, body, headers):
        calls.append(url.rsplit("/api/v2/", 1)[1])
        if url.endswith("app-token/"):
            return 200, {"access": f"t{len(calls)}", "expires_in": 300}
        return (401, {}) if headers["Authorization"] == "Bearer t1" else (200, {"ok": True})

    assert MatchmakerClient("http://mm", "a", "s", transport=transport).post("x", {}) == {"ok": True}
    assert calls == ["auth/app-token/", "x", "auth/app-token/", "x"]


# ------------------------------------------------------------- release-based deploys (feedback 2026-12-08 step 16)
def release_env(tmp_path, release="abc123def456"):
    mm = FakeMatchmaker()
    current = tmp_path / "current"
    gs = GameServer(MatchmakerClient("http://mm", "app", "secret", transport=mm), name="Chonk Sticks",
                    frontend_url="https://arcade.loki-console.com/chonk-sticks", control_url="http://a:8030/internal/x/",
                    players=(1, 4), clock=Clock(), release=release,
                    draining=srv.draining_from_file(release, str(current)))
    return mm, gs, current


def test_draining_from_file(tmp_path):
    f = tmp_path / "current"
    d = srv.draining_from_file("aaa", str(f))
    assert d() is False  # no file yet: serve
    f.write_text("aaa\n")
    assert d() is False  # we are the newest
    f.write_text("bbb")
    assert d() is True  # a newer release took over
    f.write_text("")
    assert d() is False
    assert srv.draining_from_file("", str(f))() is False  # no release of our own: never drains


def test_release_rides_in_the_connect_params(tmp_path):
    _, gs, _ = release_env(tmp_path)
    status, body = gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, {"creator": {"identity_id": "A"}})
    assert status == 201 and body["connect"]["params"] == {"r": "abc123def456"}


def test_no_release_no_params(env):
    _, gs, _ = env
    status, body = gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, {"creator": {"identity_id": "A"}})
    assert body["connect"]["params"] == {}


def test_register_and_heartbeat_report_draining(tmp_path):
    mm, gs, current = release_env(tmp_path)
    current.write_text("abc123def456")
    gs.tick()
    reg = next(b for p, b in mm.calls if p == "server/register")
    assert reg["release"] == "abc123def456" and reg["draining"] is False
    assert [b["draining"] for p, b in mm.calls if p == "server/heartbeat"] == [False]
    current.write_text("fff000fff000")
    gs.tick()
    assert [b["draining"] for p, b in mm.calls if p == "server/heartbeat"] == [False, True]


def test_draining_server_keeps_its_sessions(tmp_path):
    mm, gs, current = release_env(tmp_path)
    gs.tick()
    sid = create(gs)
    current.write_text("fff000fff000")
    gs.tick()
    assert gs.is_draining() and [s.session_id for s in gs.live_sessions()] == [sid]
    assert [s["session_id"] for s in gs.snapshot()] == [sid]


def test_broken_drain_check_never_stops_the_game(env):
    _, gs, _ = env
    gs._draining = lambda: 1 / 0
    assert gs.is_draining() is False


def test_write_status_lists_live_sessions(tmp_path):
    mm, gs, _ = release_env(tmp_path)
    gs.tick()
    sid = create(gs)
    gs.join(mm.ticket("Ann", sid))
    done = create(gs)
    gs.complete(done, "x")
    out = tmp_path / "status.json"
    srv.write_status(str(out), [gs], release="abc123def456", draining=True, clock=lambda: 5.0)
    import json
    data = json.loads(out.read_text())
    assert data == {"release": "abc123def456", "draining": True, "updated": 5.0, "busy": True, "sessions": [
        {"game": "Chonk Sticks", "session_id": sid, "state": "waiting", "players": ["Ann"], "connected": 1}]}
    assert not (tmp_path / "status.json.tmp").exists()


def test_singleton_games_cannot_opt_in_to_releases():
    """CTO A3: the matchmaker replaces a singleton game's other servers on registration (it would drop a draining
    release's world), so release-based deploys are refused for singletons until that changes."""
    with pytest.raises(ValueError):
        GameServer(MatchmakerClient("http://mm", "a", "s", transport=FakeMatchmaker()), name="World",
                   frontend_url="https://x.loki-console.com", control_url="http://x/", players=(1, 50),
                   mode="singleton", release="abc123def456")
    GameServer(MatchmakerClient("http://mm", "a", "s", transport=FakeMatchmaker()), name="World",
               frontend_url="https://x.loki-console.com", control_url="http://x/", players=(1, 50), mode="singleton")
