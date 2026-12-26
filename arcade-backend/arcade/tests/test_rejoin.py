"""Rejoin a fixed-roster game as the same person (docs/matchmaker-spec.md §15 step 5, docs/tech/rejoin.md state-restore
standard items 1-8 and P4), over the 5 roster-locked arcade games. Real SDK GameServer (fake matchmaker transport) and
real Room, a fake clock, no sleeps beyond letting background calls land."""
import asyncio
import copy
import json
import random
import time

import pytest

from nexin_game import MatchmakerClient, SeatError
from nexin_game import server as sdk_server

from arcade import catalog, nexin, room as room_mod
from arcade.games import een
from arcade.room import Room

from .conftest import Clock, Sock, lineup

ROSTER_GAMES = {  # slug -> (settings, lineup): A on one side, B on the other (Bling: free-for-all)
    "castle-squabble": ({"seats": 2}, lineup(["a"], ["b"])),
    "chonk-sticks": ({}, lineup(["a"], ["b"])),
    "capture-the-flag": ({}, lineup(["a"], ["b"])),
    "skimmer-skirmish": ({}, lineup(["a"], ["b"])),
    "of-fire-and-fang": ({}, lineup(["a"], ["b"])),
    "bling-my-grunt": ({"bots": 0}, lineup(["a", "b"])),
    "een": ({"bots": 0}, lineup(["a", "b"])),
}
CONTAINER = {"castle-squabble": "players", "chonk-sticks": "chonks", "capture-the-flag": "gunners",
             "skimmer-skirmish": "skiffs", "bling-my-grunt": "p", "of-fire-and-fang": "seats",
             "een": "seats"}
# per-player state that must survive a reconnect (present keys only)
STATE_KEYS = ("team", "side", "color", "gold", "coins", "kills", "deaths", "caps", "streak", "level", "up", "inv",
              "lv", "gun", "charges", "special", "built", "spent", "upgrades", "dmg", "home", "garage", "x", "y", "hp",
              "alive", "items_bought")
COUNTERS = ("kills", "deaths", "caps", "built", "spent", "upgrades")  # never go down while you're away
FOG_GAMES = ("chonk-sticks", "capture-the-flag", "bling-my-grunt", "of-fire-and-fang")
ARCADE_SNAPSHOT_BYTES = 64 * 1024  # P4
SNAPSHOT_MS = 2.0


def test_scope_is_the_roster_locked_arcade_games():
    """Bounty Hunters and the co-op mazes are not roster-locked (§13 Q1): a leaver takes a plain Join back."""
    assert sorted(s for s, g in catalog.GAMES.items() if g.roster_locked) == sorted(ROSTER_GAMES)


class FakeMM:
    """The matchmaker as the SDK sees it: tickets are single use, a used one is refused."""

    def __init__(self):
        self.tickets = {}
        self.n = 0

    def __call__(self, method, url, body, headers):
        path = url.split("/api/v2/", 1)[1]
        if path == "auth/app-token/":
            return 200, {"access": "tok", "expires_in": 300}
        if path == "server/register":
            return 201, {"server_id": "srv1", "heartbeat_seconds": 5}
        if path == "server/heartbeat":
            return 200, {"close": []}
        if path == "tickets/validate":
            t = self.tickets.pop(body["ticket"], None)
            return (200, t) if t else (401, {"detail": "Ticket already used."})
        return 204, {}

    def ticket(self, who, sid, role="player"):
        self.n += 1
        name = f"t{self.n}"
        self.tickets[name] = {"identity_id": who, "name": who.upper(), "kind": "alias", "session_id": sid,
                              "role": role, "settings": {}, "watchers_allowed": True}
        return name


class Match:
    def __init__(self, slug):
        settings, line = ROSTER_GAMES[slug]
        self.slug, self.spec = slug, catalog.GAMES[slug]
        self.mm, self.clock = FakeMM(), Clock()
        self.gs = nexin.build(self.spec, MatchmakerClient("http://mm", "app", "secret", transport=self.mm))
        self.gs.clock = self.clock
        status, body = self.gs.handle_control({"Authorization": f"Bearer {self.gs.control_token}"},
                                              {"settings": settings, "watchers_allowed": True, "lineup": line,
                                               "creator": {"identity_id": "a", "name": "A"}})
        assert status == 201, body
        self.sid = body["session_id"]
        self.room = Room(self.spec, self.gs.get(self.sid), self.gs, clock=self.clock, rng=random.Random(3))
        self.socks: dict = {}  # sock -> seat

    async def join(self, who, role="player"):
        seat = self.gs.join(self.mm.ticket(who, self.sid, role), self.sid)
        sock = Sock()
        self.socks[sock] = seat
        assert await self.room.connect(sock, seat) == role
        await self.room.command(sock, {"type": "loaded"})  # as a browser does once the game has loaded
        return sock

    async def leave(self, sock):
        await self.room.disconnect(sock)
        self.gs.disconnect(self.socks.pop(sock))

    def ticks(self, seconds):
        dt = 1.0 / getattr(self.room.game, "TICK", 30)
        for _ in range(int(seconds / dt)):
            self.room.tick(dt)
            self.clock.t += dt

    def pid(self, who):
        return self.room.ords[who]

    def rec(self, who):
        return getattr(self.room.game, CONTAINER[self.slug])[self.pid(who)]

    def state(self, who):
        r = self.rec(who)
        d = r if isinstance(r, dict) else vars(r)
        return copy.deepcopy({k: d[k] for k in STATE_KEYS if k in d})

    def make_interesting(self, who):
        """A non-trivial seat: gold, kills, a bought level where the game has them (standard item 1)."""
        r = self.rec(who)
        d = r if isinstance(r, dict) else vars(r)
        for k, v in (("gold", 777), ("coins", 77), ("kills", 3), ("caps", 1), ("built", 2), ("spent", 50)):
            if k in d:
                d[k] = float(v) if isinstance(d[k], float) else v
        for k in ("up", "lv", "inv"):
            if isinstance(d.get(k), dict) and d[k]:
                first = next(iter(d[k]))
                if isinstance(d[k][first], int):
                    d[k][first] += 1


async def started(slug):
    m = Match(slug)
    a, b = await m.join("a"), await m.join("b")
    assert m.room.phase == "playing"
    m.ticks(3)
    m.make_interesting("a")
    m.ticks(1)
    return m, a, b


async def settle():
    await asyncio.sleep(0.02)


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", sorted(ROSTER_GAMES))
async def test_reload_restores_the_same_seat_and_state(slug):
    """Items 2-5 for a reload (no tick between): same ordinal, entity, team; every per-player value as it was; the
    first message is hello + a full state; B is unchanged but for A's connected flag."""
    m, a, b = await started(slug)
    pid, before, ent = m.pid("a"), m.state("a"), m.rec("a")
    b_before = m.state("b")
    n_entities = len(getattr(m.room.game, CONTAINER[slug]))
    await m.leave(a)
    assert m.room.game.connected[pid] is False
    a2 = await m.join("a")  # a new ticket for the same identity
    assert m.pid("a") == pid and m.rec("a") is ent and m.state("a") == before
    assert len(getattr(m.room.game, CONTAINER[slug])) == n_entities  # no duplicate entity
    assert m.room.game.connected[pid] is True and pid not in m.room.game.bots
    hello, first = a2.sent[0], a2.sent[1]
    assert hello["type"] == "hello" and hello["you"] == {"id": pid, "name": "A", "role": "player"}
    assert first["type"] == "state" and "g" in first and "room" in first
    if hasattr(m.room.game, "static"):
        assert "static" in first
    full = m.room.game.view(pid, None) if getattr(m.room.game, "view_since", False) else m.room.game.view(pid)
    assert set(full) - {"items", "items_v"} <= set(first["g"])  # the whole view, not a delta
    assert m.state("b") == b_before
    players = {p["id"]: p for p in first["room"]["players"]}
    assert players[pid]["connected"] is True


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", sorted(ROSTER_GAMES))
async def test_away_below_the_abandon_window_keeps_the_seat(slug):
    """Items 3-5 with time passing: A away for 60 s (B plays on, 10 s simulated): same entity and team, counters only
    grew, the room was not abandoned, the seat is A's again (no bot ever drove it)."""
    m, a, b = await started(slug)
    pid, before, ent = m.pid("a"), m.state("a"), m.rec("a")
    await m.leave(a)
    m.ticks(10)
    m.clock.t += 50
    assert m.room.housekeep() is False and m.room.phase == "playing" and not m.room.completed
    await m.join("a")
    after = m.state("a")
    assert m.rec("a") is ent and m.pid("a") == pid
    for k in ("team", "side", "color"):
        if k in before:
            assert after[k] == before[k], k
    for k in COUNTERS:
        if k in before:
            assert after[k] >= before[k], k
    assert pid not in m.room.game.bots


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", sorted(ROSTER_GAMES))
async def test_a_late_player_finds_their_seat_untouched(slug):
    m = Match(slug)
    await m.join("b")
    m.clock.t += room_mod.STARTING_SECONDS + 1
    m.room.housekeep()
    pid = m.pid("a")
    assert m.room.phase == "playing" and pid not in m.room.game.bots  # nobody plays A's seat meanwhile
    ent = m.rec("a")
    m.ticks(2)
    await m.join("a")
    assert m.rec("a") is ent and pid not in m.room.game.bots


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", sorted(ROSTER_GAMES))
async def test_private_state_goes_only_to_a(slug):
    """Item 6: A's own block (gold, inventory, cooldowns) reaches only A's sockets; B and watchers never get it."""
    m, a, b = await started(slug)
    w = await m.join("w", "watcher")
    await m.leave(a)
    a2 = await m.join("a")
    m.ticks(1)
    await m.room.broadcast()
    pid = m.pid("a")
    for sock in (b, w):
        for st in sock.states():
            assert (st.get("g") or {}).get("me", {}).get("id") != pid
    assert a2.states()[-1]["g"]["me"]["id"] == pid


def _hide(m, who, other):
    """Put `who` where `other` can't see it (and say what `other`'s view would show of it)."""
    g, slug = m.room.game, m.slug
    if slug == "chonk-sticks":
        c, o = g.chonks[m.pid(who)], g.chonks[m.pid(other)]
        for x in range(0, 3000, 40):
            for y in range(0, 3000, 40):
                c.x, c.y = float(x), float(y)
                if not g.sees(o, c.x, c.y, c.r):
                    return lambda v: [r for r in v["chonks"] if r["id"] == c.pid]
    elif slug == "capture-the-flag":
        c, o = g.gunners[m.pid(who)], g.gunners[m.pid(other)]
        c.carry = None
        for x in range(0, g.arena.w, 16):
            for y in range(0, g.arena.h, 16):
                c.x, c.y = float(x), float(y)
                if not g._sees(o, c):
                    return lambda v: [r for r in v["p"] if r["id"] == c.pid]
    elif slug == "of-fire-and-fang":
        c, o = g.seats[m.pid(who)], g.seats[m.pid(other)]
        c.x, c.y = o.x + 60.0 if o.x < 300 else o.x - 60.0, o.y  # 60 m: past every sight range
        g._sight()
        if c.uid not in g.seen[o.side]:
            return lambda v: [v["u"][i] for i in range(0, len(v["u"]), 7) if v["u"][i] == c.uid]
    elif slug == "bling-my-grunt":
        mine = [u for u in g.units.values() if u["owner"] == m.pid(who)]
        hidden = [u["id"] for u in mine if not g._sees(m.pid(other), u["x"], u["y"])]
        if hidden:
            return lambda v: [u for u in v["units"] if u[0] in hidden]
    return None


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", FOG_GAMES)
async def test_fog_hidden_seat_stays_hidden_from_the_other_player_after_rejoin(slug):
    """Item 6, fog: what B can't see of A doesn't reach B, before or after A rejoins."""
    m, a, b = await started(slug)
    if slug == "bling-my-grunt":
        m.ticks(8)  # grunts out
    await m.leave(a)
    await m.join("a")
    shown = _hide(m, "a", "b")
    assert shown is not None, "no hidden spot found for the test"
    b.sent.clear()
    await m.room.broadcast()
    assert shown(b.states()[-1]["g"]) == []


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", sorted(ROSTER_GAMES))
async def test_a_stranger_cannot_take_the_seat(slug):
    """Item 7: C with a valid player ticket for this session is not in the lineup: the SDK refuses, and even a seat
    handed to the room would only watch."""
    m, a, b = await started(slug)
    await m.leave(a)
    with pytest.raises(SeatError):
        m.gs.join(m.mm.ticket("c", m.sid), m.sid)
    from types import SimpleNamespace
    c = SimpleNamespace(identity_id="c", name="C", role="player", kind="alias", session_id=m.sid)
    assert await m.room.connect(Sock(), c) == "watcher"
    assert "c" not in m.room.ords and m.pid("a") in m.room.game.names


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", sorted(ROSTER_GAMES))
async def test_late_ticket_after_the_end_is_refused_and_nothing_revives(slug):
    """Item 7 / R7: abandoned (everyone gone 90 s) -> A's new ticket is refused; after the SDK forgets the session a
    ticket still can't re-create it."""
    m, a, b = await started(slug)
    await m.leave(a)
    await m.leave(b)
    m.room.housekeep()  # the room notes it is empty
    m.clock.t += room_mod.ABANDON_SECONDS + 1
    m.room.housekeep()
    assert m.room.phase == "ended" and m.room.completed
    await settle()
    m.gs.complete(m.sid, room_mod.ABANDONED)  # what the room's background call does
    with pytest.raises(SeatError, match="over"):
        m.gs.join(m.mm.ticket("a", m.sid), m.sid)
    m.clock.t += sdk_server.CLOSED_KEEP_SECONDS + 1
    m.gs.tick()
    assert m.gs.get(m.sid) is None
    with pytest.raises(SeatError):
        m.gs.join(m.mm.ticket("a", m.sid), m.sid)
    assert m.gs.get(m.sid) is None and m.sid not in room_mod.ROOMS


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", sorted(ROSTER_GAMES))
async def test_a_used_ticket_is_refused(slug):
    """R3: a reload re-sends the used ticket: refused (the page then takes the launcher hop)."""
    m = Match(slug)
    t = m.mm.ticket("a", m.sid)
    m.gs.join(t, m.sid)
    with pytest.raises(SeatError, match="already used"):
        m.gs.join(t, m.sid)


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", sorted(ROSTER_GAMES))
async def test_two_sockets_for_a(slug):
    """Item 8: both of A's tabs get updates; closing one leaves A connected."""
    m, a, b = await started(slug)
    a2 = await m.join("a")
    pid = m.pid("a")
    a.sent.clear()
    a2.sent.clear()
    m.ticks(0.5)
    await m.room.broadcast()
    assert a.states() and a2.states()
    await m.leave(a)
    assert m.room.game.connected[pid] is True and pid in m.room.humans_connected()


@pytest.mark.asyncio
async def test_een_turn_stays_when_the_old_line_closes_after_the_new_one_came():
    """A quick reload: the new connection is there before the old one's end arrives. They were never away: their turn runs its
    full clock, with the same hand. Only when the last line closes does the away clock start."""
    m, a, b = await started("een")
    g, pid = m.room.game, m.pid("a")
    while g.cur != pid:  # b's own turn first (their clock passes it)
        m.ticks(0.5)
    m.ticks(0.1)
    hand, deadline = list(g.seats[pid]["hand"]), g.deadline
    a2 = await m.join("a")
    m.ticks(0.2)
    await m.leave(a)
    assert pid in m.room.humans_connected() and g.connected[pid] is True and not g.away(pid)
    assert m.gs.get(m.sid).connected_players().count("a") == 1
    assert g.passes_at() == g.deadline == deadline
    m.ticks(een.AWAY_SECONDS + 1)
    assert g.cur == pid and list(g.seats[pid]["hand"]) == hand
    await m.leave(a2)
    assert g.away(pid) and g.passes_at() < deadline + een.AWAY_SECONDS


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", sorted(ROSTER_GAMES))
async def test_rejoin_snapshot_size_and_cost(slug):
    """P4: the full state a rejoining socket gets is <= 64 KB of JSON and built in <= 2 ms (best of 5, CPU time)."""
    m, a, b = await started(slug)
    await m.leave(a)
    a2 = await m.join("a")
    first = a2.sent[1]
    assert len(json.dumps(first, separators=(",", ":"))) <= ARCADE_SNAPSHOT_BYTES
    pid = m.pid("a")
    g = m.room.game
    view = (lambda: g.view(pid, None)) if getattr(g, "view_since", False) else (lambda: g.view(pid))

    def build():
        t0 = time.thread_time()
        view()
        return (time.thread_time() - t0) * 1000

    best = min(build() for _ in range(5))
    if best > SNAPSHOT_MS:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: rejoin snapshot ms {best} over its SNAPSHOT_MS budget (cto I2b)")
    assert best <= 2 * SNAPSHOT_MS
