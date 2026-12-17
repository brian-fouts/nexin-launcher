"""SDK: launch with a lineup from the launcher lobby (docs/matchmaker-spec.md §13 step 2, launcher-lobby.md T2-T4,
F3, D3). Fake matchmaker, fake clock."""
import pytest

from nexin_game import GameServer, MatchmakerClient, SeatError
from nexin_game import server as srv
from tests.test_sdk import Clock, FakeMatchmaker

CHECKERS = {"teams": ["Black", "Red"], "seats": 2, "bots": "fill_on_start", "rematch": "swap_teams"}
CASTLE = {"teams": ["West", "East"], "seats_setting": "seats", "bots": "fill_on_start"}
ANN = {"team": 0, "seat": 0, "identity_id": "ann", "name": "Ann"}
BOB = {"team": 1, "seat": 0, "identity_id": "bob", "name": "Bob"}
BOT = {"team": 1, "seat": 0, "bot": True}


def make(mm=None, lobby=CHECKERS, players=(1, 2), **kw):
    mm = mm or FakeMatchmaker()
    clock = Clock()
    clock.t = 1000.0
    gs = GameServer(MatchmakerClient("http://mm", "app", "secret", transport=mm), name="Game",
                    frontend_url="https://game.loki-console.com", control_url="http://game:8001/internal/",
                    players=players, watchers_max=2, clock=clock, lobby=lobby, **kw)
    gs.tick()
    return mm, gs, clock


def control(gs, lineup, settings=None):
    body = {"settings": settings or {}, "watchers_allowed": True, "creator": {"identity_id": "ann", "name": "Ann"}}
    if lineup is not None:
        body["lineup"] = lineup
    return gs.handle_control({"Authorization": f"Bearer {gs.control_token}"}, body)


def test_register_sends_lobby_and_roster_locked():
    mm, gs, _ = make(roster_locked=True, layout_by_setting=None)
    reg = next(b for p, b in mm.calls if p == "server/register")
    assert reg["lobby"] == CHECKERS and reg["roster_locked"] is True and "layout_by_setting" not in reg


def test_lineup_create_is_born_in_progress_and_roster_locked():
    seen = {}
    mm, gs, _ = make(on_create=lambda s: seen.setdefault("lineup", list(s.lineup)))
    status, body = control(gs, [ANN, BOT])
    assert status == 201
    s = gs.get(body["session_id"])
    assert s.state == "in_progress" and s.roster_locked and s.roster == ["ann"] and s.names == {"ann": "Ann"}
    assert seen["lineup"] == [ANN, BOT]  # on_create gets the lineup
    assert gs.snapshot()[0]["lineup"] == [ANN, BOT]  # heartbeats carry it (matchmaker restart, R2)


@pytest.mark.parametrize("lineup, why", [
    ([{**ANN, "team": 2}], "outside"),
    ([{**ANN, "seat": 1}], "outside"),
    ([ANN, {**BOB, "identity_id": "ann"}], "twice"),
    ([ANN, BOB, {"team": 0, "seat": 0, "bot": True}], "more entries"),
    ([ANN, {**BOB, "team": 0}], "one seat"),
    ([{**ANN, "colour": "red"}], "unknown"),
    ([{"team": 0, "seat": 0, "bot": True, "name": "Evil"}], "unknown"),
    ([{"team": 0, "seat": 0, "bot": True}, BOT], "no players"),
    ([{**ANN, "team": True}], "outside"),
    ([], "non-empty"),
    ("ann", "non-empty"),
])
def test_bad_lineup_is_400_and_creates_nothing(lineup, why):
    _, gs, _ = make()
    status, body = control(gs, lineup)
    assert status == 400 and why in body["reason"]
    assert gs.sessions == {}


def test_watch_bots_layout_takes_a_bots_only_lineup_and_its_watcher_is_the_show():
    """Castle balance round 2 "Watch bots": the lobby creator watches a lineup of bots only. Other layouts still need a
    human (test_bad_lineup_is_400_and_creates_nothing: "no players")."""
    mm, gs, clock = make(lobby={**CASTLE, "watch_bots": True}, players=(1, 10))
    bots = [{"team": 0, "seat": 0, "bot": True}, {"team": 1, "seat": 0, "bot": True}]
    status, body = control(gs, bots, {"seats": 2})
    assert status == 201
    s = gs.get(body["session_id"])
    assert s.roster == [] and s.state == "in_progress" and not s.ever_connected
    assert gs.join(mm.ticket("Ann", s.session_id, identity="ann", role="watcher")).role == "watcher"
    assert s.ever_connected  # not a no-show: the creator came to watch
    clock.t += srv.NO_SHOW_TIMEOUT + 5
    gs.tick()
    assert s.state != "complete"
    _, gs2, _ = make(lobby=CASTLE, players=(1, 10))
    assert control(gs2, bots, {"seats": 2}) == (400, {"reason": "lineup has no players."})


def test_too_many_bots_is_400():
    _, gs, _ = make(lobby={"teams": ["P"], "seats": 3, "bots": "count", "bots_max": 1}, players=(1, 3))
    lineup = [{**ANN}, {"team": 0, "seat": 1, "bot": True}, {"team": 0, "seat": 2, "bot": True}]
    status, body = control(gs, lineup)
    assert status == 400 and "too many bots" in body["reason"]


def test_lineup_seats_follow_the_seats_setting():
    _, gs, _ = make(lobby=CASTLE, players=(1, 10))
    lineup = [ANN, {"team": 1, "seat": 1, "bot": True}]
    assert control(gs, lineup, {"seats": 4})[0] == 201  # 2 + 2
    assert control(gs, lineup, {"seats": 3})[0] == 400  # West 2, East 1: East has no seat 1


def test_game_without_a_lobby_refuses_a_lineup():
    _, gs, _ = make(lobby=None)
    assert control(gs, [ANN]) == (400, {"reason": "This game takes no lineup."})


def test_old_create_body_still_works():
    _, gs, _ = make()
    status, body = control(gs, None)
    s = gs.get(body["session_id"])
    assert status == 201 and s.state == "waiting" and not s.roster_locked and s.lineup == []


def test_seats_come_from_the_lineup_not_the_ticket():
    mm, gs, _ = make()
    sid = control(gs, [ANN, BOB])[1]["session_id"]
    mm.ticket("Mallory", sid, identity="bob")  # the ticket's name differs from the lineup's
    seat = gs.join("Mallory")
    assert (seat.name, seat.team, seat.slot) == ("Bob", 1, 0) and gs.get(sid).names["bob"] == "Bob"


def test_valid_ticket_for_a_non_rostered_identity_is_refused():
    mm, gs, _ = make()
    sid = control(gs, [ANN, BOT])[1]["session_id"]
    with pytest.raises(SeatError, match="lineup"):
        gs.join(mm.ticket("cy", sid))
    assert gs.get(sid).roster == ["ann"]


def test_absent_seats_hook_for_team_games():
    mm, gs, _ = make()
    sid = control(gs, [ANN, BOB])[1]["session_id"]
    assert [e["identity_id"] for e in gs.absent_seats(sid)] == ["ann", "bob"]
    seat = gs.join(mm.ticket("ann", sid))
    assert [e["identity_id"] for e in gs.absent_seats(sid)] == ["bob"]
    gs.disconnect(seat)
    assert [e["identity_id"] for e in gs.absent_seats(sid)] == ["ann", "bob"]


def test_no_show_ends_the_session_abandoned_and_calls_the_stop_hook():
    closed = []
    mm, gs, clock = make(on_close=lambda s, reason: closed.append((s.session_id, reason)))
    sid = control(gs, [ANN, BOT])[1]["session_id"]
    other = control(gs, [ANN, BOT])[1]["session_id"]
    gs.join(mm.ticket("ann", other))
    clock.t += 59
    gs.tick()
    assert gs.get(sid).state == "in_progress" and closed == []
    clock.t += 2
    gs.tick()
    assert gs.get(sid).state == "complete" and gs.get(sid).complete_reason == srv.ABANDONED
    assert closed == [(sid, srv.ABANDONED)]  # the game stops its sim loop here
    assert any(p == f"server/sessions/{sid}/complete" for p, _ in mm.calls)
    assert gs.get(other).state == "in_progress"  # someone came: it plays on


class RefusingMatchmaker(FakeMatchmaker):
    refuse = True

    def __call__(self, method, url, body, headers):
        if url.endswith("server/register") and self.refuse:
            self.calls.append(("server/register", body))
            return 400, {"detail": "Register a lobby."}
        return super().__call__(method, url, body, headers)


def test_refused_registration_backs_off():
    mm = RefusingMatchmaker()
    _, gs, clock = make(mm)  # first tick: refused
    registers = lambda: sum(1 for p, _ in mm.calls if p == "server/register")  # noqa: E731
    assert registers() == 1 and gs.server_id is None
    for _ in range(4):  # the loop ticks every 5 s: no retry within the 5 s back-off ...
        clock.t += 1
        gs.tick()
    assert registers() == 1
    clock.t += 1
    gs.tick()
    assert registers() == 2  # ... then 10 s, 20 s ...
    clock.t += 9
    gs.tick()
    assert registers() == 2
    clock.t += 1
    mm.refuse = False
    gs.tick()
    assert registers() == 3 and gs.server_id
    assert gs._register_failures == 0


def test_refused_reregistration_after_a_404_backs_off_too():
    mm = RefusingMatchmaker()
    mm.refuse = False
    _, gs, clock = make(mm)
    mm.servers.clear()  # the matchmaker restarted ...
    mm.refuse = True  # ... and refuses this release
    gs.tick()
    gs.tick()
    assert sum(1 for p, _ in mm.calls if p == "server/register") == 2 and gs.server_id is None


def test_layout_for_resolves_a_nested_second_setting():
    """Open work 2026-12-14 step 9 (Skimmer teams): a mode's entry may hold a second {key, layouts} (teams), resolved
    as the matchmaker does (api/v2/layouts.resolve); 24 seats fit (MAX_SEATS); a missing value takes that setting's first layout."""
    grid = lambda names, per: {"teams": list(names), "seats": len(names) * per, "bots": "seat"}  # noqa: E731
    lobby = grid(("Red", "Green"), 6)
    by = {"key": "mode", "layouts": {
        "capture the flag": {"key": "teams", "layouts": {"2": lobby, "3": grid(("Red", "Green", "Blue"), 8),
                                                          "4": grid(("Red", "Green", "Blue", "Yellow"), 6)}},
        "deathmatch": {"teams": ["Ships"], "seats": 12, "bots": "count"}}}
    assert srv.MAX_SEATS == 24
    lay = lambda s: srv.layout_for(lobby, by, s, 24)  # noqa: E731
    assert lay({"mode": "capture the flag", "teams": "3"})["per_team"] == [8, 8, 8]
    assert lay({"mode": "capture the flag", "teams": 4})["per_team"] == [6, 6, 6, 6]
    assert lay({"mode": "capture the flag"})["per_team"] == [6, 6]  # no teams: its first layout (the default)
    assert lay({"mode": "capture the flag", "teams": "9"})["teams"] == ["Red", "Green"]
    assert lay({"mode": "deathmatch", "teams": "4"})["per_team"] == [12]
    assert lay({"mode": "chaos"})["teams"] == ["Red", "Green"]


# ---- non-roster-locked games launched from the lobby (feedback 2026-12-17 step 3, CTO L2/L3, R3) ----
BOUNTY = {"teams": ["Hunters"], "seats": 8, "bots": "count", "bots_max": 7}


def _hunters(n_humans, n_bots):
    return ([{"team": 0, "seat": i, "identity_id": f"h{i}", "name": f"H{i}"} for i in range(n_humans)]
            + [{"team": 0, "seat": n_humans + i, "bot": True} for i in range(n_bots)])


def test_register_says_this_sdk_takes_a_lineup_with_drop_ins():
    mm, _, _ = make(lobby=BOUNTY, players=(1, 8), roster_locked=False)
    reg = next(b for p, b in mm.calls if p == "server/register")
    assert reg["lineup_drop_in"] is True and reg["roster_locked"] is False


def test_new_matchmaker_lineup_for_a_non_roster_locked_game_is_accepted_and_stays_open():
    """New matchmaker -> new game: the lobby's lineup is played and players still drop in up to the seats."""
    mm, gs, _ = make(lobby=BOUNTY, players=(1, 8), roster_locked=False)
    status, body = control(gs, _hunters(2, 5))
    assert status == 201
    s = gs.get(body["session_id"])
    assert s.state == "in_progress" and not s.roster_locked and s.roster == ["h0", "h1"]
    assert gs.snapshot()[0]["roster_locked"] is False
    seat = gs.join(mm.ticket("Cy", body["session_id"], identity="cy"))  # a drop-in, not in the lineup
    assert seat.role == "player" and seat.team is None and gs.get(body["session_id"]).roster == ["h0", "h1", "cy"]
    assert gs.join(mm.ticket("H0", body["session_id"], identity="h0")).slot == 0  # lineup seat still comes from it


def test_ninth_drop_in_gets_full_not_a_crash():
    mm, gs, _ = make(lobby=BOUNTY, players=(1, 8), roster_locked=False)
    sid = control(gs, _hunters(1, 7))[1]["session_id"]
    for i in range(7):  # 7 drop-ins: each sends a bot home in the game; 8 humans now
        gs.join(mm.ticket(f"d{i}", sid))
    with pytest.raises(SeatError, match="full"):
        gs.join(mm.ticket("ninth", sid))
    assert len(gs.get(sid).roster) == 8


def test_too_many_bots_for_the_seats_is_still_refused():
    """The game re-validates: 1 human + 8 bots don't fit 8 seats (bots <= seats - humans, L2)."""
    _, gs, _ = make(lobby={**BOUNTY, "bots_max": 8}, players=(1, 8), roster_locked=False)
    assert control(gs, _hunters(1, 8))[0] == 400
    assert control(gs, _hunters(1, 7))[0] == 201


def test_old_matchmaker_without_lineup_still_launches_at_once():
    """Old matchmaker -> new game (R3): no lineup, today's non-roster-locked flow (waiting, first player starts)."""
    mm, gs, _ = make(lobby=BOUNTY, players=(1, 8), roster_locked=False)
    status, body = control(gs, None)
    s = gs.get(body["session_id"])
    assert status == 201 and s.state == "waiting" and not s.roster_locked and s.lineup == []
    assert gs.join(mm.ticket("Ann", s.session_id, identity="ann")).role == "player"


def test_roster_locked_game_still_refuses_drop_ins_after_a_lineup():
    mm, gs, _ = make()
    sid = control(gs, [ANN, BOB])[1]["session_id"]
    assert gs.get(sid).roster_locked
    with pytest.raises(SeatError, match="lineup"):
        gs.join(mm.ticket("cy", sid))
