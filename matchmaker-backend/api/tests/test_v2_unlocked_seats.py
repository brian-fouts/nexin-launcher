"""Seats of a game whose roster is "unlocked" (Nexin Nebula, docs/tech/nexin-nebula.md J3-J5): people drop in and out
for the whole match, so a lobby player who never shows up, or who left, must not block a seat. Every rule is checked
for the "locked" kind too (Bounty Hunters, the mazes: registered roster="locked", roster_locked=False), which stays
exactly as it was. Pure registry tests: a fake clock, no database, no HTTP."""
import pytest

from api.v2.registry import LINEUP_HOLD_SECONDS, PENDING_TICKET_SECONDS, Registry, RuleError

SEATS = 3
LINEUP = [{"team": 0, "seat": i, "identity_id": p, "name": p.upper()} for i, p in enumerate(("ann", "bob"))]


class World:
    def __init__(self, roster, roster_locked=False):
        self.now, self.reg = 1000.0, Registry()
        self.server = self.reg.register(
            game_id="g", name="G", frontend_url="https://x", control_url="http://x", control_token="t", mode="creatable",
            roster=roster, players_min=1, players_max=SEATS, watchers_max=5, settings_schema=[], now=self.now,
            roster_locked=roster_locked, lobby={"teams": ["Players"], "seats": SEATS, "bots": "none"},
            lineup_drop_in=True)
        self.s = self.reg.add_created_session(server=self.server, session_id="s", settings={}, watchers_allowed=True,
                                              creator="ann", now=self.now, lineup=LINEUP)

    def beat(self, roster, connected, dt=5):
        self.now += dt
        self.reg.heartbeat(server_id=self.server.server_id, game_id="g", now=self.now, snapshots=[{
            "session_id": "s", "state": "in_progress", "roster": roster, "roster_locked": False,
            "connected_players": connected, "active_players": connected, "watchers": 0, "lineup": LINEUP}])
        self.s = self.reg.sessions["s"]

    def pass_time(self, seconds, roster, connected):
        for _ in range(int(seconds // 5)):
            self.beat(roster, connected)

    def taken(self):
        return self.reg.seats_taken(self.s, self.server, self.now)

    def act(self, who):
        return self.reg.actions_for(self.s, who, self.now)

    def ticket(self, who):
        """True if this person gets a player ticket now."""
        try:
            self.reg.check_player_ticket(self.s, who, self.now)
        except RuleError as e:
            assert "full" in str(e)
            return False
        return True


@pytest.mark.parametrize("roster", ["locked", "unlocked"])
def test_the_lobbys_players_hold_their_seats_while_they_load(roster):
    w = World(roster)
    w.beat(["ann", "bob"], ["ann"])
    assert w.taken() == {"ann", "bob"}
    assert w.ticket("cy") and not w.ticket("dee")
    assert w.act("bob")["join"] and w.ticket("bob")  # his own seat, though the match is full for others


def test_a_no_show_frees_the_seat_after_the_hold_when_unlocked():
    w = World("unlocked")
    w.pass_time(LINEUP_HOLD_SECONDS, ["ann", "bob"], ["ann"])
    assert w.taken() == {"ann"}
    assert w.ticket("cy") and w.ticket("dee") and not w.ticket("eve")


def test_a_no_show_keeps_the_seat_for_good_when_locked():
    w = World("locked")
    w.pass_time(600, ["ann", "bob"], ["ann"])
    assert w.taken() == {"ann", "bob"}
    assert w.ticket("cy") and not w.ticket("dee")
    assert w.act("bob")["join"] and w.ticket("bob")


def test_a_leavers_seat_frees_at_once_when_unlocked():
    w = World("unlocked")
    w.beat(["ann", "bob"], ["ann", "bob"])
    w.beat(["ann"], ["ann"])  # the SDK drops a leaver from an unlocked roster
    assert w.taken() == {"ann"}


def test_a_leaver_is_only_offered_join_while_a_seat_is_free():
    w = World("unlocked")
    w.pass_time(60, ["ann", "bob", "cy"], ["ann", "bob", "cy"])
    w.beat(["ann", "cy"], ["ann", "cy"])
    assert w.act("bob")["join"] and not w.act("bob")["full"]
    w.beat(["ann", "cy", "dee"], ["ann", "cy", "dee"])
    a = w.act("bob")
    assert not a["join"] and a["full"] and not w.ticket("bob")
    # the same for a no-show who is still on the reported roster
    w.beat(["bob", "ann", "cy", "dee"], ["ann", "cy", "dee"])
    a = w.act("bob")
    assert not a["join"] and a["full"] and not w.ticket("bob")


def test_locked_roster_leaver_still_joins_a_full_match():
    w = World("locked")
    w.pass_time(120, ["ann", "bob", "cy"], ["ann", "cy"])
    a = w.act("bob")
    assert a["join"] and not a["full"] and w.ticket("bob") and w.s.pending == {}


def test_someone_connected_may_open_another_tab_in_a_full_match():
    w = World("unlocked")
    w.beat(["ann", "bob", "cy"], ["ann", "bob", "cy"])
    assert w.ticket("ann") and w.s.pending == {}


def test_an_unlocked_ticket_holds_the_seat_past_the_lobbys_hold():
    """Bob asks for a ticket just before the lobby's hold ends: it still covers the time his browser needs."""
    w = World("unlocked")
    w.pass_time(LINEUP_HOLD_SECONDS - 5, ["ann", "bob"], ["ann"])
    assert w.ticket("bob")
    w.beat(["ann", "bob"], ["ann"], dt=10)
    assert w.taken() == {"ann", "bob"}
    w.beat(["ann", "bob"], ["ann"], dt=PENDING_TICKET_SECONDS)
    assert w.taken() == {"ann"}


def test_a_restarted_matchmaker_starts_the_hold_again():
    w = World("unlocked")
    w.pass_time(300, ["ann", "bob"], ["ann"])
    w.reg.sessions.clear()
    w.beat(["ann", "bob"], ["ann"])
    assert w.taken() == {"ann", "bob"}
    w.pass_time(LINEUP_HOLD_SECONDS, ["ann", "bob"], ["ann"])
    assert w.taken() == {"ann"}


def test_an_old_arcade_release_registers_locked_and_keeps_todays_rules():
    """J12, during the deploy: a new matchmaker with the draining release changes nothing for its matches."""
    w = World("locked")
    w.pass_time(240, ["ann", "bob"], [])  # nobody there for 5 minutes ends the match
    assert w.taken() == {"ann", "bob"}
