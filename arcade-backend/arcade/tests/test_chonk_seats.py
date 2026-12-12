"""Chonk Sticks team seats, host bot fill and even teams (owner 2026-12-12; plan step 4, tech C13, C20-C22, G5, D5).
Owner: "there are 2 teams. players must be able to sit on a spot on either team. the host can fill in unfilled seats
with bots before starting the game" and "teams must always be an even number of players"."""
import collections
import random
from types import SimpleNamespace

import pytest

from arcade import catalog
from arcade import room as room_mod
from arcade.games import base, chonk as ch
from arcade.games import flintlock
from arcade.room import BOT, Room

DT = 1 / 30


class FakeServer:
    def __init__(self):
        self.calls = []

    def mark_started(self, sid):
        self.calls.append(("started", sid))

    def complete(self, sid, reason):
        self.calls.append(("complete", sid, reason))

    def propose_rematch(self, sid, seat, settings, watchers_allowed, watchers):
        return {"offer_id": "o1", "expires_at": 0}

    def accept_rematch(self, offer_id, seat):
        return {"tickets": {"a": "https://x/a", "b": "https://x/b"}}


class Sock:
    def __init__(self):
        self.sent = []

    async def send_json(self, m):
        self.sent.append(m)


def seat(pid, role="player"):
    return SimpleNamespace(identity_id=pid, name=pid.upper(), role=role, kind="alias", session_id="s1")


def make(slug="chonk-sticks", sid="s1"):
    session = SimpleNamespace(session_id=sid, settings={}, watchers_allowed=True)
    return Room(catalog.GAMES[slug], session, FakeServer(), rng=random.Random(1))


@pytest.fixture(autouse=True)
def no_grace(monkeypatch):
    monkeypatch.setattr(room_mod, "START_GRACE_SECONDS", 0.0)


def errors(sock):
    return [m["message"] for m in sock.sent if m["type"] == "error"]


# ------------------------------------------------------------------------------- C13: add_bot pid reuse
def test_add_bot_after_a_removal_adds_a_new_bot():
    g = ch.Game({}, random.Random(1))
    pids = [g.add_bot() for _ in range(3)]
    assert pids == ["bot-1", "bot-2", "bot-3"]
    g.bots.discard("bot-2")
    g.chonks.pop("bot-2")
    g.names.pop("bot-2")
    new = g.add_bot()
    assert new not in pids and new in g.chonks
    assert len(g.bots) == 3 and len({*g.bots}) == 3


def test_add_bot_skips_an_id_a_player_already_has():
    g = ch.Game({}, random.Random(1))
    g.add_player("bot-1", "Odd name")
    assert g.add_bot() == "bot-2" and len(g.chonks) == 2


# ------------------------------------------------------------------------------- the seat grid
def test_chonk_has_a_five_seat_grid_on_two_banks():
    assert ch.Game.TEAM_SEATS == 5 and ch.Game.TEAM_NAMES == ("Left bank", "Right bank") and ch.Game.EVEN_TEAMS
    assert not getattr(flintlock.Game, "EVEN_TEAMS", False) and not getattr(ch.Game, "FILL_BOTS", False)
    assert not any(f["key"] == "bots" for f in catalog.GAMES["chonk-sticks"].schema)
    r = make()
    assert r.grid == [[None] * 5, [None] * 5] and r.bots == 0
    lobby = r.lobby_view()
    assert lobby["grid"]["teams"] == ["Left bank", "Right bank"] and lobby["grid"]["even"] is True
    assert "fill" not in lobby["grid"]


def test_seat_and_bot_land_on_their_team():
    g = ch.Game({}, random.Random(1))
    g.seat("a", "A", 1)
    g.seat("b", "B", 1)
    g.add_bot(0)
    g.add_bot(0)
    assert [c.team for c in g.chonks.values()] == [1, 1, 0, 0]


@pytest.mark.asyncio
@pytest.mark.parametrize("left", range(1, 6))
@pytest.mark.parametrize("right", range(1, 6))
async def test_start_only_when_both_banks_are_equal(left, right):
    r = make()
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.command(a, {"type": "sit", "team": 0, "seat": 0})
    await r.command(b, {"type": "sit", "team": 1, "seat": 0})
    for i in range(1, left):
        await r.command(a, {"type": "bot_seat", "team": 0, "seat": i})
    for i in range(1, right):
        await r.command(a, {"type": "bot_seat", "team": 1, "seat": i})
    await r.command(a, {"type": "start"})
    if left == right:
        assert r.phase == "playing"
        per = [sum(1 for c in r.game.chonks.values() if c.team == t) for t in (0, 1)]
        assert per == [left, right]
    else:
        assert r.phase == "lobby"
        low = "Left bank" if left < right else "Right bank"
        assert errors(a)[-1] == f"Teams must be even: add a bot to {low}."


@pytest.mark.asyncio
async def test_a_team_of_nobody_is_refused_and_bots_count_as_seats():
    r = make()
    a = Sock()
    await r.connect(a, seat("a"))
    await r.command(a, {"type": "start"})
    assert r.phase == "lobby" and "Every seat is empty" in errors(a)[-1]
    await r.command(a, {"type": "sit", "team": 0, "seat": 2})
    await r.command(a, {"type": "start"})  # 1 vs 0
    assert r.phase == "lobby" and errors(a)[-1] == "Teams must be even: add a bot to Right bank."
    await r.command(a, {"type": "bot_seat", "team": 1, "seat": 4})
    await r.command(a, {"type": "start"})
    assert r.phase == "playing" and len(r.game.chonks) == 2 and len(r.game.bots) == 1


@pytest.mark.asyncio
async def test_a_seated_human_who_left_does_not_count():
    r = make()
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.command(a, {"type": "sit", "team": 0, "seat": 0})
    await r.command(b, {"type": "sit", "team": 1, "seat": 0})
    r.grid[1][1] = "ghost"  # a seat whose human is not connected
    r.grid[0][1] = BOT
    assert r.team_counts() == [2, 1]
    await r.command(a, {"type": "start"})
    assert r.phase == "lobby"


# ------------------------------------------------------------------------------- Flintlock: fill with bots
# owner 2026-12-12: "ctf should always have balanced teams. if the teams are un-balanced, the start button should say
# 'fill with bots' which will just make sure that both teams have the same minimum number of players by filling with bots"
def test_flintlock_lobby_says_even_and_fill():
    g = make("capture-the-flag").lobby_view()["grid"]
    assert g["even"] is True and g["fill"] is True


@pytest.mark.asyncio
async def test_flintlock_start_fills_the_smaller_team_with_bots_then_plays():
    r = make("capture-the-flag")
    a = Sock()
    await r.connect(a, seat("a"))
    await r.command(a, {"type": "sit", "team": 0, "seat": 0})
    await r.command(a, {"type": "bot_seat", "team": 0, "seat": 1})
    await r.command(a, {"type": "bot_seat", "team": 0, "seat": 2})
    assert r.team_counts() == [3, 0]
    await r.command(a, {"type": "start"})
    assert r.phase == "playing" and errors(a) == []
    assert r.team_counts() == [3, 3]
    assert r.grid[0][0] == "a" and r.grid[1][:3] == [BOT] * 3 and r.grid[1][3:] == [None] * 3
    teams = collections.Counter(p.team for p in r.game.gunners.values())
    assert teams[0] == teams[1] == 3


@pytest.mark.asyncio
@pytest.mark.parametrize("left", range(0, 7))
@pytest.mark.parametrize("right", range(0, 7))
async def test_flintlock_fill_balances_every_mix(left, right):
    r = make("capture-the-flag")
    a = Sock()
    await r.connect(a, seat("a"))
    for i in range(left):
        await r.command(a, {"type": "bot_seat", "team": 0, "seat": i})
    for i in range(right):
        await r.command(a, {"type": "bot_seat", "team": 1, "seat": i})
    await r.command(a, {"type": "start"})
    if left == right == 0:
        assert r.phase == "lobby" and r.grid == [[None] * 6, [None] * 6]  # nobody seated: nothing to balance
    else:
        assert r.phase == "playing" and r.team_counts() == [max(left, right)] * 2


@pytest.mark.asyncio
async def test_flintlock_fill_never_moves_seated_people():
    r = make("capture-the-flag")
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.command(a, {"type": "sit", "team": 1, "seat": 4})
    await r.command(b, {"type": "sit", "team": 1, "seat": 2})
    await r.command(a, {"type": "start"})
    assert r.phase == "playing" and r.grid[1][4] == "a" and r.grid[1][2] == "b"
    assert r.grid[0][:2] == [BOT, BOT] and r.team_counts() == [2, 2]


@pytest.mark.asyncio
async def test_rematch_lobby_passes_the_same_gate():
    """A rematch is a new session: its lobby starts from the seat grid and the same even gate refuses an uneven start."""
    r = make()
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.command(a, {"type": "sit", "team": 0, "seat": 0})
    await r.command(b, {"type": "sit", "team": 1, "seat": 0})
    await r.command(a, {"type": "start"})
    r.game.score[0] = r.game.limit
    r.tick(DT)
    assert r.phase == "ended"
    await r.command(a, {"type": "rematch"})
    await r.command(b, {"type": "rematch"})
    assert [m for m in a.sent if m["type"] == "redirect"]
    r2 = make(sid="s2")
    a2, b2 = Sock(), Sock()
    await r2.connect(a2, seat("a"))
    await r2.connect(b2, seat("b"))
    await r2.command(a2, {"type": "sit", "team": 0, "seat": 0})
    await r2.command(b2, {"type": "sit", "team": 0, "seat": 1})
    await r2.command(a2, {"type": "start"})
    assert r2.phase == "lobby" and errors(a2)[-1] == "Teams must be even: add a bot to Right bank."


@pytest.mark.asyncio
async def test_late_arrival_watches():
    r = make()
    a = Sock()
    await r.connect(a, seat("a"))
    await r.command(a, {"type": "sit", "team": 0, "seat": 0})
    await r.command(a, {"type": "bot_seat", "team": 1, "seat": 0})
    await r.command(a, {"type": "start"})
    assert r.phase == "playing"
    assert await r.connect(Sock(), seat("late")) == "watcher"
    assert len(r.game.chonks) == 2


@pytest.mark.parametrize("slug,late", [("chonk-sticks", False), ("capture-the-flag", False), ("bling-my-grunt", False),
                                       ("bounty-hunters", True)])
def test_lobby_says_whether_late_arrivals_play(slug, late):
    # the lobby footer (lobby.ts joinNote) reads this: in Chonk late arrivals watch (owner follow-up 4)
    assert make(slug).lobby_view()["late"] is late


# ------------------------------------------------------------------------------- C21/C22: disconnects in play
def seated_game(seed=4):
    g = ch.Game({"kill_limit": 99}, random.Random(seed))
    g.seat("a", "A", 0)
    g.seat("b", "B", 1)
    g.add_bot(0)
    g.add_bot(1)
    for pid in "ab":
        g.set_connected(pid, True)
    g.begin()
    return g


def test_a_disconnected_chonk_is_bot_driven_and_drops_its_shield_like_a_bot():
    g = seated_game()
    a = g.chonks["a"]
    assert a not in g.driven()
    calls = []
    real = g._break_shield
    g._break_shield = lambda c: (calls.append(c.pid), real(c))
    g.set_connected("a", False)
    assert a in g.driven()
    x0, y0 = a.x, a.y
    for _ in range(30 * 6):
        g.step(DT)
    assert (a.x, a.y) != (x0, y0) or a.deaths  # the bot code moved it
    assert "a" in calls  # through _break_shield (C22)
    assert "a" not in g.bots and g.summary() is None
    g.score[0] = g.limit = 1
    g.step(DT)
    assert g.match_log()["teams"] == [{"humans": 1, "bots": 1}, {"humans": 1, "bots": 1}]
    rows = {r["n"]: r for t in g.summary()["teams"] for r in t["players"]}
    assert rows["A"]["bot"] is False


def test_reconnect_returns_control_with_no_inherited_order_or_hook():
    g = seated_game()
    a = g.chonks["a"]
    g.set_connected("a", False)
    for _ in range(30 * 3):
        g.step(DT)
    a.route.append((10.0, 10.0))
    a.mx = a.my = a.kx = a.ky = 1.0
    a.want_hook = True
    a.ai["goal"] = (5.0, 5.0)
    g.set_connected("a", True)
    assert a not in g.driven()
    assert a.route == [] and (a.mx, a.my, a.kx, a.ky) == (0, 0, 0, 0) and a.want_hook is False
    assert a.ai["goal"] is None and a.ai["path"] == [] and "mem" not in a.ai
    hooks = len([h for h in g.hooks if h["o"] == "a"])
    x, y = a.x, a.y
    g.step(DT)
    assert len([h for h in g.hooks if h["o"] == "a"]) <= hooks  # no hook thrown for them
    assert (a.x, a.y) == (x, y) or a.dragged_by or not a.alive  # and no walking on a bot's order


def test_team_counts_never_change_over_a_match_with_disconnects():
    g = seated_game(seed=9)
    rng = random.Random(3)
    for i in range(30 * 60):
        if i % 90 == 0:
            g.set_connected(rng.choice("ab"), rng.random() < 0.5)
        g.step(DT)
        per = [sum(1 for c in g.chonks.values() if c.team == t) for t in (0, 1)]
        assert per == [2, 2] and len(g.bots) == 2
        if g.result:
            break


def test_base_add_bot_is_monotonic_for_every_game():
    g = base.BaseGame({}, random.Random(1))
    seen = set()
    g.add_player = lambda pid, name: (seen.add(pid), True)[1]
    for _ in range(3):
        g.add_bot()
    g.bots.discard("bot-1")
    assert g.add_bot() == "bot-4" and seen == {"bot-1", "bot-2", "bot-3", "bot-4"}
