"""Servers with a capacity: a pod for one match (docs/game-servers.md)."""
import json
import threading

from nexin_game import GameServer, MatchmakerClient, SessionRefused, drain, fleet_from_env, start_from_env, write_status
from test_sdk import Clock, FakeMatchmaker, create


def fleet(capacity=1, draining=None, **kw):
    mm, clock = FakeMatchmaker(), Clock()
    gs = GameServer(MatchmakerClient("http://mm", "app", "secret", transport=mm), name="Checkers",
                    frontend_url="https://game.loki-console.com", control_url="http://10.42.1.5:8001/internal/",
                    players=(2, 2), clock=clock, capacity=capacity, route="10-42-1-5", draining=draining, **kw)
    gs.tick()
    return mm, gs, clock


def load(gs):
    return {"live": len(gs.live_sessions()), "room": gs.has_room(), "busy": gs.busy(), "draining": gs.is_draining()}


def ask(gs):
    return gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, {"creator": {"identity_id": "A"}})


def test_one_game_then_full_then_over_for_good():
    mm, gs, _ = fleet()
    assert load(gs) == {"live": 0, "room": True, "busy": False, "draining": False}
    sid = create(gs)
    assert ask(gs) == (409, {"reason": "This server is full.", "full": True})
    assert load(gs) == {"live": 1, "room": False, "busy": True, "draining": False}
    gs.complete(sid, "A won")
    assert load(gs) == {"live": 0, "room": False, "busy": False, "draining": True}
    assert ask(gs)[0] == 409  # the next game gets a fresh server
    gs.tick()
    assert [b["draining"] for p, b in mm.calls if p == "server/heartbeat"][-1] is True


def test_players_reach_this_very_server_and_the_matchmaker_knows_its_capacity():
    mm, gs, _ = fleet()
    assert ask(gs)[1]["connect"]["params"] == {"p": "10-42-1-5"}
    assert next(b for p, b in mm.calls if p == "server/register")["capacity"] == 1


def test_a_server_can_hold_more_games():
    _, gs, _ = fleet(capacity=2)
    first, second = create(gs), create(gs)
    assert ask(gs)[1]["full"] is True
    gs.complete(first, "x")
    assert load(gs)["room"] is True  # still one game here: its other place is free again
    gs.complete(second, "x")
    assert load(gs)["draining"] is True


def test_two_starts_at_once_only_one_gets_the_last_place():
    inside, go = threading.Event(), threading.Event()

    def slow(_):
        inside.set()
        go.wait(5)
    _, gs, _ = fleet(on_create=slow)
    out = []
    t = threading.Thread(target=lambda: out.append(ask(gs)[0]))
    t.start()
    inside.wait(5)
    assert ask(gs)[1]["full"] is True and gs.busy() and not gs.retired()
    go.set()
    t.join(5)
    assert out == [201]


def test_a_refused_game_gives_its_place_back():
    def refuse(_):
        raise SessionRefused("no")
    _, gs, _ = fleet(on_create=refuse)
    assert ask(gs) == (409, {"reason": "no"}) and gs.has_room()


def test_draining_refuses_new_games_and_keeps_the_running_one():
    stop = []
    _, gs, _ = fleet(capacity=5, draining=lambda: bool(stop))
    create(gs)
    stop.append(1)
    assert ask(gs)[1]["full"] is True and gs.busy() and len(gs.live_sessions()) == 1


def test_people_on_the_result_screen_keep_it_up_for_a_minute():
    mm, gs, clock = fleet()
    sid = create(gs)
    seat = gs.join(mm.ticket("A", sid))
    gs.complete(sid, "A won")
    assert gs.busy()
    clock.t += 59
    assert gs.busy()
    clock.t += 2
    assert not gs.busy()
    clock.t -= 30
    gs.disconnect(seat)
    assert not gs.busy()


def test_saves_still_being_written_keep_it_up():
    saving = [1]
    _, gs, _ = fleet(saving=lambda: bool(saving))
    gs.complete(create(gs), "A won")
    assert gs.busy() and load(gs)["draining"] is True
    saving.clear()
    assert not gs.busy()


def test_start_from_env_writes_the_status_the_stop_hook_reads(tmp_path):
    _, gs, _ = fleet()
    started = []
    gs.start = lambda: started.append(1)
    start_from_env(gs, {})
    path = tmp_path / "s"
    start_from_env(gs, {"NEXIN_STATUS_FILE": str(path)})
    for _i in range(100):
        if path.exists():
            break
        threading.Event().wait(0.05)
    assert len(started) == 2 and json.loads(path.read_text())["busy"] is False


def test_without_a_capacity_nothing_changes():
    _, gs, _ = fleet(capacity=0)
    for _i in range(3):
        gs.complete(create(gs), "x")
    assert gs.has_room() and not gs.is_draining() and ask(gs)[0] == 201


def test_fleet_from_env(tmp_path):
    assert fleet_from_env({}) == {}
    marker = tmp_path / "drain"
    f = fleet_from_env({"NEXIN_CAPACITY": "1", "NEXIN_POD_IP": "10.42.1.5", "NEXIN_DRAIN_FILE": str(marker)})
    assert (f["capacity"], f["route"], f["draining"]()) == (1, "10-42-1-5", False)
    marker.touch()
    assert f["draining"]() is True


# ------------------------------------------------------------------------------------------------ the stop hook
class Drain:
    """Runs drain.wait on a fake clock; `script` is called on every sleep and may write the server's status."""

    def __init__(self, tmp_path, script):
        self.t, self.n, self.script = 1000.0, 0, script
        self.marker, self.status = tmp_path / "drain", tmp_path / "status.json"

    def put(self, **kw):
        self.status.write_text(json.dumps({"updated": self.t, "draining": True, "busy": False, **kw}))

    def sleep(self, s):
        self.t += s
        self.n += 1
        assert self.n < 100000, "waits forever"
        self.script(self)

    def run(self):
        return drain.wait(str(self.marker), str(self.status), clock=lambda: self.t, sleep=self.sleep)


def test_stop_hook_waits_for_the_game_however_long(tmp_path):
    day = 86400
    d = Drain(tmp_path, lambda d: d.put(busy=d.t < 1000 + day))
    d.put(draining=False)
    assert d.run() == "empty" and d.t >= 1000 + day and d.marker.exists()


def test_stop_hook_never_trusts_a_status_from_before_it_asked(tmp_path):
    def script(d):  # an old "empty" on disk, then a game that slipped in just before the marker
        d.put(busy=d.n < 10)
    d = Drain(tmp_path, script)
    d.put()
    assert d.run() == "empty" and d.n >= 10


def test_stop_hook_gives_up_on_a_dead_server(tmp_path):
    assert Drain(tmp_path, lambda d: None).run() == "dead"
    d = Drain(tmp_path, lambda d: d.put(busy=True) if d.n < 5 else None)
    assert d.run() == "dead" and 60 < d.t - 1000 < 70


def test_the_status_file_says_busy(tmp_path):
    _, gs, _ = fleet()
    create(gs)
    write_status(str(tmp_path / "s"), [gs], draining=gs.is_draining())
    assert json.loads((tmp_path / "s").read_text())["busy"] is True
