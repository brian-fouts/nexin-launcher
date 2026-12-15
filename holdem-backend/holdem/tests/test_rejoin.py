"""Rejoin a fixed-roster game as the same person (docs/matchmaker-spec.md §15 step 6, docs/tech/rejoin.md state-restore
standard items 1-8 and P4) for Hold'em. The real SDK GameServer (fake matchmaker transport), the real Game and table
actor with fake consumers and a fake clock: no sockets, no sleeps beyond letting background calls land."""
import asyncio
import functools
import json
import random
import time

import pytest

from holdem import actor as actor_mod, nexin
from holdem.actor import TableActor
from nexin_game import MatchmakerClient, SeatError
from nexin_game import server as sdk_server

pytestmark = pytest.mark.django_db(transaction=True)  # the actor saves hand history in a worker thread
SNAPSHOT_BYTES = 16 * 1024  # P4
SNAPSHOT_MS = 2.0


@pytest.fixture(autouse=True)
def _reset():
    actor_mod.ACTORS.clear()
    yield
    nexin.set_for_tests(None)
    actor_mod.ACTORS.clear()


def arun(fn):
    @functools.wraps(fn)
    def run(*a, **kw):
        asyncio.run(fn(*a, **kw))
    return run


class FakeMM:
    """The matchmaker as the SDK sees it: tickets are single use; `close` is what the next heartbeat ends."""

    def __init__(self):
        self.tickets, self.close, self.n = {}, [], 0

    def __call__(self, method, url, body, headers):
        path = url.split("/api/v2/", 1)[1]
        if path == "auth/app-token/":
            return 200, {"access": "t", "expires_in": 300}
        if path == "server/register":
            return 201, {"server_id": "srv", "heartbeat_seconds": 5}
        if path == "server/heartbeat":
            close, self.close = self.close, []
            return 200, {"close": close}
        if path == "tickets/validate":
            t = self.tickets.pop(body["ticket"], None)
            return (200, t) if t else (401, {"detail": "Ticket already used."})
        return 204, {}

    def ticket(self, who, sid, role="player"):
        self.n += 1
        name = f"t{self.n}"
        self.tickets[name] = {"identity_id": who, "name": who, "kind": "alias", "session_id": sid, "role": role,
                              "settings": {}, "watchers_allowed": True}
        return name


class Consumer:
    """What the actor needs of HoldemConsumer: a channel name, the seat, send_json."""
    n = 0

    def __init__(self, seat):
        Consumer.n += 1
        self.channel_name = f"c{Consumer.n}"
        self.seat = seat
        self.sent: list = []

    async def send_json(self, msg):
        self.sent.append(json.loads(json.dumps(msg)))

    def states(self):
        return [m for m in self.sent if m["type"] == "state"]


class Match:
    def __init__(self, people=("A", "B")):
        self.now = [1000.0]
        self.mm = FakeMM()
        self.gs = nexin.build(MatchmakerClient("http://mm", "app", "secret", transport=self.mm))
        self.gs.clock = lambda: self.now[0]
        nexin.set_for_tests(self.gs)
        status, body = self.gs.handle_control(
            {"Authorization": f"Bearer {self.gs.control_token}"},
            {"creator": {"identity_id": people[0], "name": people[0]}, "settings": {},
             "lineup": [{"team": 0, "seat": i, "identity_id": p, "name": p} for i, p in enumerate(people)]})
        assert status == 201, body
        self.sid = body["session_id"]
        self.session = self.gs.get(self.sid)
        self.game = self.session.data["game"]
        self.game.rng = random.Random(7)
        self.actor = TableActor(self.session, clock=lambda: self.now[0], server=self.gs)  # not started: we drive it

    async def join(self, who, role="player"):
        seat = self.gs.join(self.mm.ticket(who, self.sid, role), self.sid)
        c = Consumer(seat)
        await self.actor.connect(c, seat)
        return c

    async def leave(self, c):
        await self.actor.disconnect(c)
        self.gs.disconnect(c.seat)

    async def advance(self, seconds):
        end = self.now[0] + seconds
        while self.now[0] < end:
            self.now[0] = min(end, self.now[0] + 0.25)
            self.game.tick(self.now[0])
            await self.actor.flush()

    async def act(self, who, prefer=("check", "call")):
        g = self.game
        h = g.table.hand
        lg = h.legal(g.seat_of(who))
        kind = next(k for k in prefer if lg.get(k) is not None and lg.get(k) is not False)
        conn = next(cid for cid, c in g.conns.items() if c.identity_id == who)
        g.command(conn, {"type": "act", "hand_id": g.table.hand_no, "seq": h.seq, "action": kind}, self.now[0])
        await self.actor.flush()

    def to_act(self):
        h = self.game.table.hand if self.game.table else None
        if not h or h.phase != "betting":
            return None
        return self.game.table.seats[h.to_act].identity_id

    def seat(self, who):
        return self.game.seat_of(who)

    def state(self, who):
        """A's per-player state from the game's own objects (standard item 2)."""
        g, t = self.game, self.game.table
        s = self.seat(who)
        h = t.hand
        return {"seat": s, "color": g.color_of(who), "host": who == g.host_id, "stack": t.stack(s),
                "status": t.seats[s].status, "hole": list(h.hole[s]) if h and s in h.hole else None,
                "bet": h.bet.get(s) if h else None, "folded": bool(h and s in h.folded)}


async def started():
    """Standard item 1: A and B sit, the hand is dealt, both have acted, and it's B's turn."""
    m = Match()
    a, b = await m.join("A"), await m.join("B")
    assert m.game.state == "playing"
    await m.advance(4)  # the draw for the button, then the first hand
    for _ in range(12):
        who = m.to_act()
        if who is None:
            await m.advance(2)  # the next card
            continue
        if who == "B" and m.game.table.hand.street != "preflop":
            break
        await m.act(who)
    assert m.to_act() == "B" and m.game.table.hand.board, "never got to B's turn after the flop"
    return m, a, b


def a_cards_seen_by(sock, seat):
    """Every hole card a socket was ever shown for `seat`."""
    return [x["cards"] for st in sock.states() for x in st["view"]["seats"] if x["seat"] == seat and x.get("cards")]


@arun
async def test_reload_keeps_the_seat_chips_and_hole_cards():
    """Items 2-5 for a reload (no time passes): same seat, colour, host flag, stack and hole cards; back in (not
    sitting out); the first messages are hello + a full state; B's seat is unchanged but for A's connected flag."""
    m, a, b = await started()
    before, b_before = m.state("A"), m.state("B")
    await m.leave(a)
    assert m.game.table.seats[m.seat("A")].status == "sitting_out" and "A" in m.game.away  # check-fold while away
    a2 = await m.join("A")  # a new ticket for the same identity
    assert m.state("A") == before and m.state("B") == b_before
    assert "A" not in m.game.away and len(m.game.players) == 2 and list(m.session.roster) == ["A", "B"]
    hello, first = a2.sent[0], a2.sent[1]
    assert hello["type"] == "hello" and hello["role"] == "player" and hello["identity"] == "A"
    assert first["type"] == "state"
    v = first["view"]
    assert v["you"]["seat"] == before["seat"] and v["you"]["color"] == before["color"] and v["you"]["host"] is True
    mine = next(x for x in v["seats"] if x["you"])
    assert mine["cards"] == before["hole"] and mine["stack"] == before["stack"] and mine["connected"] is True
    assert v["hand"]["board"] == m.game.table.hand.board  # the whole table, not a delta


@arun
async def test_away_plays_check_fold_and_the_chips_follow_the_rules():
    """Items 3-5 with play going on: A is away while B bets; A's turn auto-folds (check-fold: it would cost chips),
    so A's stack is exactly what it was (nothing more went in); A rejoins into the same seat, sitting in again."""
    m, a, b = await started()
    before = m.state("A")
    await m.leave(a)
    g = m.game
    h = g.table.hand
    conn = next(cid for cid, c in g.conns.items() if c.identity_id == "B")
    lg = h.legal(m.seat("B"))
    g.command(conn, {"type": "act", "hand_id": g.table.hand_no, "seq": h.seq, "action": "bet",
                     "amount": lg["min_raise_to"]}, m.now[0])
    await m.actor.flush()
    assert h.phase == "done" and m.seat("A") in h.folded  # check-fold: facing a bet, A folded
    assert m.game.table.seats[m.seat("A")].stack == before["stack"]  # nothing more went in while away
    await m.advance(30)  # more hands while A is away (blinds as the rules dictate), well inside the 15 minutes
    assert m.session.state != "complete" and m.game.state == "playing"
    a2 = await m.join("A")
    after = m.state("A")
    assert (after["seat"], after["color"], after["host"]) == (before["seat"], before["color"], before["host"])
    assert after["status"] == "active" and "A" not in m.game.away
    v = a2.states()[0]["view"]
    assert v["you"]["seat"] == before["seat"] and v["you"]["sitting_out"] is False


@arun
async def test_hole_cards_go_only_to_a_before_and_after_a_rejoin():
    """Item 6: A's hole cards reach only A's sockets; B and watchers never see them (no showdown happens here)."""
    m, a, b = await started()
    w = await m.join("W", "watcher")
    seat = m.seat("A")
    hole = list(m.game.table.hand.hole[seat])
    await m.leave(a)
    a2 = await m.join("A")
    await m.act("B")
    for sock in (b, w):
        assert a_cards_seen_by(sock, seat) == []
        for msg in sock.sent:  # not in events or the log either
            if msg["type"] == "state":
                assert all(e.get("e") != "hole" for e in msg["events"])
    assert a_cards_seen_by(a2, seat)[0] == hole


@arun
async def test_a_stranger_cannot_take_the_seat():
    """Item 7: C with a valid player ticket isn't in the lineup: refused by the SDK; the game would only seat C to
    watch, never in A's seat."""
    m, a, b = await started()
    await m.leave(a)
    with pytest.raises(SeatError, match="lineup"):
        m.gs.join(m.mm.ticket("C", m.sid), m.sid)
    from nexin_game import Seat
    c = Consumer(Seat(m.sid, "C", "C", "alias", "player"))
    assert await m.actor.connect(c, c.seat) == "watcher"
    assert m.game.table.seats[m.seat("A")].identity_id == "A" and "C" not in m.game.players


@arun
async def test_late_ticket_after_the_end_is_refused_and_nothing_revives():
    """Item 7 / R7: everyone gone, the matchmaker ends the session (15-minute rule) -> the game ends, A's new ticket
    is refused; after the SDK forgets the session a ticket still can't re-create it."""
    m, a, b = await started()
    await m.leave(a)
    await m.leave(b)
    m.now[0] += 15 * 60 + 1
    m.mm.close = [{"session_id": m.sid, "reason": "game abandoned"}]
    m.gs.tick()
    assert m.session.state == "complete" and m.game.state == "ended"
    with pytest.raises(SeatError, match="over"):
        m.gs.join(m.mm.ticket("A", m.sid), m.sid)
    m.now[0] += sdk_server.CLOSED_KEEP_SECONDS + 1
    m.gs.tick()
    assert m.gs.get(m.sid) is None
    with pytest.raises(SeatError):
        m.gs.join(m.mm.ticket("A", m.sid), m.sid)
    assert m.gs.get(m.sid) is None and m.sid not in actor_mod.ACTORS


def test_a_used_ticket_is_refused():
    """R3: a reload re-sends the used ticket: refused (the page then takes the launcher hop)."""
    m = Match()
    t = m.mm.ticket("A", m.sid)
    m.gs.join(t, m.sid)
    with pytest.raises(SeatError, match="already used"):
        m.gs.join(t, m.sid)


@arun
async def test_two_sockets_for_a():
    """Item 8: both of A's tabs get updates; closing one leaves A at the table (not sitting out)."""
    m, a, b = await started()
    a2 = await m.join("A")
    a.sent.clear()
    a2.sent.clear()
    await m.act("B")
    assert a.states() and a2.states()
    await m.leave(a)
    assert m.game.table.seats[m.seat("A")].status == "active" and "A" not in m.game.away
    assert m.session.connections["A"] == 1


@arun
async def test_rejoin_snapshot_size_and_cost_at_a_full_table():
    """P4: the full state a rejoining socket gets is <= 16 KB of JSON and built in <= 2 ms (best of 5, CPU time), at
    9 players with chat and a watcher."""
    from holdem.views import view_for
    people = tuple("ABCDEFGHI")
    m = Match(people)
    socks = {p: await m.join(p) for p in people}
    await m.join("W", "watcher")
    await m.advance(4)
    for _ in range(5):
        if m.to_act():
            await m.act(m.to_act())
    await m.leave(socks["A"])
    a2 = await m.join("A")
    first = next(x for x in a2.sent if x["type"] == "state")
    assert len(json.dumps(first, separators=(",", ":"))) <= SNAPSHOT_BYTES
    conn = next(c for c in m.game.conns.values() if c.identity_id == "A")

    def build():
        t0 = time.thread_time()
        view_for(m.game, conn)
        return (time.thread_time() - t0) * 1000

    assert min(build() for _ in range(5)) <= SNAPSHOT_MS
