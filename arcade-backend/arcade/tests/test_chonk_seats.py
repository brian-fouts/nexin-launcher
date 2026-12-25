"""Chonk Sticks team seats and even teams (owner 2026-12-12; plan step 4, tech C13, C20-C22, G5, D5). Owner: "there
are 2 teams. players must be able to sit on a spot on either team. the host can fill in unfilled seats with bots before
starting the game" and "teams must always be an even number of players". Since docs/matchmaker-spec.md §13 the seats,
bots and the even-teams / fill-with-bots rules live in the launcher lobby (matchmaker api/v2/test_v2_lobby.py); the
game is declared to it here (catalog lobby) and built from its lineup (room.py)."""
import collections
import random

import pytest

from arcade import catalog
from arcade.games import base, chonk as ch
from arcade.games import flintlock

from .conftest import BOT, Sock, lineup, make_room, seat

DT = 1 / 30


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


@pytest.mark.parametrize("slug", ["chonk-sticks", "capture-the-flag", "skimmer-skirmish", "castle-squabble"])
def test_the_launcher_lobby_grid_matches_the_game(slug):
    """The layout the matchmaker's lobby fills is the game's own seat grid with its balance rule: Chonk even teams
    ("Teams must be even: add a bot to <team>"), CTF "Fill with bots", Skimmer neither."""
    cls, lay = catalog.GAMES[slug].game_class(), catalog.GAMES[slug].lobby
    assert lay["teams"] == list(cls.TEAM_NAMES)[:2] and lay["seats"]  # Skimmer names 4 (3-4 teams: its own test) == 2 * cls.TEAM_SEATS and lay["bots"] == "seat"
    assert lay.get("even_teams", False) == getattr(cls, "EVEN_TEAMS", False)
    assert lay.get("fill_button", False) == getattr(cls, "FILL_BOTS", False)
    assert catalog.GAMES[slug].roster_locked


@pytest.mark.asyncio
@pytest.mark.parametrize("n", range(1, 6))
async def test_an_even_lineup_plays_n_v_n(n):
    r = make_room("chonk-sticks", {}, lineup(["a"] + [BOT] * (n - 1), ["b"] + [BOT] * (n - 1)))
    await r.connect(Sock(), seat("a"))
    await r.connect(Sock(), seat("b"))
    assert r.phase == "playing"
    assert collections.Counter(c.team for c in r.game.chonks.values()) == {0: n, 1: n}


@pytest.mark.asyncio
async def test_late_arrival_watches():
    r = make_room("chonk-sticks", {}, lineup(["a"], [BOT]))
    await r.connect(Sock(), seat("a"))
    assert r.phase == "playing"
    assert await r.connect(Sock(), seat("late")) == "watcher"
    assert len(r.game.chonks) == 2

def test_seat_and_bot_land_on_their_team():
    g = ch.Game({}, random.Random(1))
    g.seat("a", "A", 1)
    g.seat("b", "B", 1)
    g.add_bot(0)
    g.add_bot(0)
    assert [c.team for c in g.chonks.values()] == [1, 1, 0, 0]



# ------------------------------------------------------------------------------- C21: disconnects in play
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


def test_a_disconnected_chonk_stands_still_and_buys_nothing():
    """Owner's hard rule 2026-12-25: no bot plays for a person (was G5 / C22: bot-driven until they came back)."""
    g = seated_game()
    a = g.chonks["a"]
    a.gold = 5000
    ran = []
    real = g._bot
    g._bot = lambda c, dt: (ran.append(c.pid), real(c, dt))
    g.command("a", {"mx": 0, "my": 0, "gx": 400, "gy": 100, "ax": 900, "ay": 300})
    g.set_connected("a", False)
    for _ in range(30 * 6):
        x0, y0 = a.x, a.y
        g.step(DT)
        # only a hook, a push or a respawn moves it: never its own feet
        assert (a.mx, a.my, a.want_hook) == (0, 0, False) and a.route == []
        assert (a.x, a.y) == (x0, y0) or a.dragged_by or a.deaths
    assert set(ran) == g.bots and not any(h["o"] == "a" for h in g.hooks)
    assert a.spent == 0 and a.gold >= 5000 and sum(a.up.values()) == 0
    assert "a" not in g.bots and g.summary() is None
    g.score[0] = g.limit = 1
    g.step(DT)
    assert g.match_log()["teams"] == [{"humans": 1, "bots": 1}, {"humans": 1, "bots": 1}]
    rows = {r["n"]: r for t in g.summary()["teams"] for r in t["players"]}
    assert rows["A"]["bot"] is False


def test_reconnect_returns_control_with_no_inherited_order_or_hook():
    g = seated_game()
    a = g.chonks["a"]
    a.route.append((10.0, 10.0))
    a.mx = a.my = a.kx = a.ky = 1.0
    a.want_hook = True
    g.set_connected("a", False)
    assert a.route == [] and (a.mx, a.my, a.kx, a.ky) == (0, 0, 0, 0) and a.want_hook is False
    for _ in range(30 * 3):
        g.step(DT)
    g.set_connected("a", True)
    x, y = a.x, a.y
    g.step(DT)
    assert not any(h["o"] == "a" for h in g.hooks)  # no hook thrown for them
    assert (a.x, a.y) == (x, y) or a.dragged_by or not a.alive  # and no walking
    g.command("a", {"mx": 1 if a.team == 0 else -1, "my": 0, "ax": 900, "ay": 300})  # theirs again at once
    assert a.mx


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
