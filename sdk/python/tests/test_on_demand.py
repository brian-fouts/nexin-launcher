"""Servers started for one match (docs/game-servers.md): they stop by themselves, also when people forget the match."""
from nexin_game import GameServer, MatchmakerClient, Seat, fleet_from_env
from nexin_game import server as sdk
from test_sdk import Clock, FakeMatchmaker, create


def on_demand(**kw):
    mm, clock, stopped = FakeMatchmaker(), Clock(), []
    gs = GameServer(MatchmakerClient("http://mm", "app", "secret", transport=mm), name="Checkers",
                    frontend_url="https://game.loki-console.com", control_url="http://10.42.1.5:8001/internal/",
                    players=(2, 2), clock=clock, capacity=1, start_id="game-backend-1a2b",
                    stop_process=lambda: stopped.append(True), **kw)
    gs.tick()
    return mm, gs, clock


def refused(gs):
    return gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, {"creator": {"identity_id": "A"}})[0] == 409


def test_the_launcher_learns_which_start_this_is():
    mm, _, _ = on_demand()
    assert next(b for p, b in mm.calls if p == "server/register")["start_id"] == "game-backend-1a2b"
    assert fleet_from_env({"NEXIN_CAPACITY": "1", "NEXIN_START_ID": "x"})["start_id"] == "x"


def test_it_stops_when_its_match_never_comes():
    _, gs, clock = on_demand()
    clock.t += sdk.UNUSED_SECONDS
    assert not gs._over()
    clock.t += 1
    assert gs._over()
    assert refused(gs)  # a match that arrives now goes to another server


def test_it_stops_after_its_match_once_people_left_or_a_minute_later():
    _, gs, clock = on_demand()
    sid = create(gs)
    clock.t += 3600
    assert not gs._over()
    gs.complete(sid, "A won")
    assert gs._over()
    _, gs, clock = on_demand()
    sid = create(gs)
    gs.sessions[sid].connections["A"] = 1
    gs.complete(sid, "A won")
    clock.t += sdk.LINGER_SECONDS - 1
    assert not gs._over()
    gs.acted(Seat(sid, "A", "A", "alias", "player"))  # asked for a rematch: a minute more to answer it
    clock.t += sdk.LINGER_SECONDS - 1
    assert not gs._over()
    clock.t += 1
    assert gs._over()


def test_a_fleet_server_never_stops_itself():
    _, gs, clock = on_demand()
    gs.start_id = ""
    clock.t += 9999
    assert not gs._over()


def test_the_process_is_stopped():
    import threading
    done = threading.Event()
    gs = GameServer(MatchmakerClient("http://mm", "app", "secret", transport=FakeMatchmaker()), name="C",
                    frontend_url="https://game.loki-console.com", control_url="http://x/", players=(2, 2), capacity=1,
                    start_id="s", stop_process=done.set)
    gs._born -= sdk.UNUSED_SECONDS + 1
    gs.start()
    assert done.wait(5)


def test_an_idle_match_is_warned_then_ended_and_anyone_playing_keeps_it():
    told, closed = [], []
    mm, gs, clock = on_demand(on_idle=lambda s, left: told.append(left), on_close=lambda s, why: closed.append(why))
    sid = create(gs)
    seat = Seat(sid, "A", "A", "alias", "player")
    gs.sessions[sid].connections["A"] = 1
    gs.sessions[sid].ever_connected = True
    clock.t += sdk.IDLE_WARN_SECONDS - 1
    gs.touch(seat)  # a ping from a forgotten tab is no playing
    gs.tick()
    assert told == []
    clock.t += 1
    gs.tick()
    assert told == [300]
    gs.acted(Seat(sid, "W", "W", "alias", "watcher"))
    assert told == [300]
    gs.acted(seat)
    assert told == [300, None]
    clock.t += sdk.IDLE_END_SECONDS - 1
    gs.tick()
    assert gs.get(sid).state == "in_progress" or gs.get(sid).state == "waiting"
    clock.t += 1
    gs.tick()
    assert gs.get(sid).state == "complete" and closed == ["game abandoned"]


def test_somebody_watching_bots_keeps_the_match_going():
    told = []
    _, gs, clock = on_demand(on_idle=lambda s, left: told.append(left))
    sid = create(gs)
    gs.sessions[sid].watchers["W"] = 1
    gs.sessions[sid].ever_connected = True
    clock.t += sdk.IDLE_WARN_SECONDS
    gs.tick()
    gs.acted(Seat(sid, "W", "W", "alias", "watcher"))
    assert told == [300, None]


def test_without_on_idle_nothing_is_ended():
    _, gs, clock = on_demand()
    sid = create(gs)
    gs.sessions[sid].ever_connected = True
    clock.t += 99999
    gs.tick()
    assert gs.get(sid).state != "complete"


def test_announce_says_what_the_game_is_without_a_server():
    class Launcher(FakeMatchmaker):
        def __call__(self, method, url, body, headers):
            if url.endswith("server/announce"):
                self.calls.append(("server/announce", body))
                return 204, {}
            return super().__call__(method, url, body, headers)
    mm = Launcher()
    gs = GameServer(MatchmakerClient("http://mm", "app", "secret", transport=mm), name="Checkers",
                    frontend_url="https://game.loki-console.com", control_url="http://x/", players=(2, 2),
                    settings_schema=[{"key": "mode"}], lobby={"seats": 2})
    gs.announce("checkers/game-backend")
    said = next(b for p, b in mm.calls if p == "server/announce")
    assert said["title"] == "checkers/game-backend" and said["settings_schema"] == [{"key": "mode"}] and said["lobby"] == {"seats": 2}
    assert "control_token" not in said and "control_url" not in said


def test_a_game_may_last_for_days():
    """Owner 2027-01-02: long games are not the default, but never impossible."""
    ended = []
    mm, gs, clock = on_demand(on_idle=lambda s, left: ended.append(left), empty_seconds=None, idle_seconds=(600, 900))
    sid = create(gs)
    gs.sessions[sid].connections["A"] = 1
    gs.sessions[sid].ever_connected = True
    for _ in range(3 * 24 * 12):  # three days of somebody doing something every 5 minutes
        clock.t += 300
        gs.acted(Seat(sid, "A", "A", "alias", "player"))
        gs.tick()
    assert gs.get(sid).state != "complete" and ended == [] and not gs._over()
    assert gs.declaration()["empty_seconds"] == 0  # and this one stays when everyone leaves


def test_an_always_on_server_never_stops():
    gs = GameServer(MatchmakerClient("http://mm", "app", "secret", transport=FakeMatchmaker()), name="World",
                    frontend_url="https://game.loki-console.com", control_url="http://x/", players=(1, 50),
                    mode="singleton", clock=(clock := Clock()))
    gs.tick()
    clock.t += 365 * 86400
    gs.tick()
    assert not gs._over() and gs.has_room()


def test_announcing_waits_for_a_launcher_that_restarts_but_not_for_a_refusal():
    import pytest
    from nexin_game import MatchmakerError
    answers, clock = [], Clock()

    def mm(method, url, body, headers):
        if url.endswith("app-token/"):
            return 200, {"access": "t", "expires_in": 300}
        answer = answers.pop(0) if len(answers) > 1 else answers[0]
        if isinstance(answer, Exception):
            raise answer
        return answer
    gs = GameServer(MatchmakerClient("http://mm", "app", "secret", transport=mm), name="C", clock=clock,
                    frontend_url="https://game.loki-console.com", control_url="http://x/", players=(2, 2))

    def sleep(s):
        clock.t += s
    answers[:] = [ConnectionRefusedError(), (503, {}), (404, {}), (204, {})]
    gs.announce("a/b", sleep=sleep)
    answers[:] = [(400, {"detail": "no"}), (204, {})]
    with pytest.raises(MatchmakerError):
        gs.announce("a/b", sleep=sleep)
    answers[:] = [(503, {})]
    t = clock.t
    with pytest.raises(MatchmakerError):
        gs.announce("a/b", sleep=sleep)
    assert clock.t - t >= 90
