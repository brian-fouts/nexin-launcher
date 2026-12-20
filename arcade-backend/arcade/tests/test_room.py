"""The Room (docs/matchmaker-spec.md §13 step 4): no lobby in the game. A launcher-lobby lineup builds the game at once,
"Starting..." waits (<= 10 s) for the lineup's humans, a no-show room is abandoned and stops its loop (CTO F3); non-
roster-locked games play at once and take drop-ins; rematch answers go to the new session or the launcher lobby."""
import asyncio
import collections
import json

import pytest

from arcade import catalog, room as room_mod
from arcade.games import base

from .conftest import BOT, Clock, Sock, lineup, make_room, seat


async def settle():
    await asyncio.sleep(0.05)


# ------------------------------------------------------------------------------- lineup start
@pytest.mark.asyncio
async def test_lineup_builds_the_game_at_once_and_plays_when_everyone_is_here():
    r = make_room("bling-my-grunt", {"bots": 0}, lineup(["a", "b", BOT, BOT]))
    assert r.phase == "starting" and len(r.game.p) == 4 and len(r.game.bots) == 2
    assert r.order == ["p1", "p2"] and r.game.connected == {"p1": False, "p2": False}
    a, b, w = Sock(), Sock(), Sock()
    assert await r.connect(a, seat("a")) == "player"
    await r.connect(w, seat("w", "watcher"))
    assert r.phase == "starting"
    st = a.states()[-1]
    assert st["phase"] == "starting" and "g" not in st and "lobby" not in st  # a loading state, no game view
    assert await r.connect(b, seat("b")) == "player"
    assert r.phase == "playing" and r.game.started
    await settle()
    assert ("started", "s1") not in r.server.calls  # a lineup session is born in progress (SDK)
    for _ in range(5):
        r.tick(1 / 20)
    await r.broadcast()
    assert "me" in a.states()[-1]["g"] and "me" not in w.states()[-1]["g"]


@pytest.mark.asyncio
async def test_starting_waits_at_most_10_seconds_for_the_lineup():
    clock = Clock()
    r = make_room("bling-my-grunt", {"bots": 0}, lineup(["a", "b"]), clock=clock)
    await r.connect(Sock(), seat("a"))
    clock.t += room_mod.STARTING_SECONDS - 0.1
    assert not r.housekeep() and r.phase == "starting"
    clock.t += 0.2
    assert not r.housekeep() and r.phase == "playing"  # b is a disconnected seat (no stand-ins in Bling)
    assert r.game.connected["p2"] is False


@pytest.mark.asyncio
async def test_only_watchers_never_start_a_bot_only_match():
    clock = Clock()
    r = make_room("capture-the-flag", {}, lineup(["a", BOT], [BOT, BOT]), clock=clock)
    await r.connect(Sock(), seat("w", "watcher"))
    clock.t += 30
    assert not r.housekeep() and r.phase == "starting"


# Castle balance round 2 "Watch bots": the lobby creator stood up and started; every seat is a bot and they watch.
@pytest.mark.asyncio
async def test_watch_bots_lineup_starts_when_its_watcher_comes_and_logs_zero_humans(caplog):
    clock = Clock()
    r = make_room("castle-squabble", {"seats": 2}, lineup([BOT], [BOT]), clock=clock)
    assert r.watch_bots() and r.order == [] and len(r.game.bots) == 2
    assert r.phase == "starting" and not r.housekeep()
    w = Sock()
    assert await r.connect(w, seat("creator", "watcher")) == "watcher"
    assert r.phase == "playing"
    for _ in range(20):
        r.tick(1 / 20)
    await r.broadcast()
    assert "g" in w.states()[-1] and "me" not in w.states()[-1]["g"]  # a watcher's view: no seat of their own
    clock.t += room_mod.NO_SHOW_SECONDS + 5
    assert not r.housekeep() and r.phase == "playing"  # the watcher came: not a no-show
    r.game.castle[1] = 0  # end it (a castle fell): the room logs the match
    caplog.set_level("INFO", logger="arcade.matchlog")
    for _ in range(3):
        r.tick(1 / 20)
    assert r.phase == "ended"
    rec = json.loads(next(m.split("MATCHLOG ", 1)[1] for m in caplog.messages if m.startswith("MATCHLOG ")))
    assert [t["humans"] for t in rec["teams"]] == [0, 0] and [t["bots"] for t in rec["teams"]] == [1, 1]


@pytest.mark.asyncio
async def test_watch_bots_lineup_nobody_watching_is_a_no_show():
    """F3 still holds: a bot-only room nobody came to watch never plays and is abandoned at NO_SHOW_SECONDS."""
    clock = Clock()
    r = make_room("castle-squabble", {"seats": 2}, lineup([BOT], [BOT]), clock=clock)
    clock.t += room_mod.STARTING_SECONDS + 1
    assert not r.housekeep() and r.phase == "starting"
    clock.t += room_mod.NO_SHOW_SECONDS
    assert r.housekeep() is True and r.result == "game abandoned"


@pytest.mark.asyncio
async def test_a_lineup_with_humans_is_not_watch_bots():
    r = make_room("castle-squabble", {"seats": 2}, lineup(["a"], [BOT]))
    assert not r.watch_bots()
    await r.connect(Sock(), seat("w", "watcher"))
    assert r.phase == "starting"  # its human must come (test_only_watchers_never_start_a_bot_only_match)


def test_castle_layout_offers_watch_bots_and_only_castle():
    assert catalog.GAMES["castle-squabble"].lobby["watch_bots"] is True
    assert [g for g, s in catalog.GAMES.items() if (s.lobby or {}).get("watch_bots")] == ["castle-squabble"]


# CQ5 (feedback 2026-12-19 step 3): Castle seats come only from the lineup: a new grid lineup, an older room whose
# settings still carry `seats`, and an all-bot watch all start; bots sit only where the lineup put them
def castle_sides(r):
    return [(sum(1 for q, p in r.game.players.items() if p["team"] == t and q not in r.game.bots),
             sum(1 for q, p in r.game.players.items() if p["team"] == t and q in r.game.bots)) for t in (0, 1)]


@pytest.mark.asyncio
@pytest.mark.parametrize("settings", [{}, {"seats": 2}, {"seats": 10}, {"seats": "junk"}])
async def test_castle_starts_from_the_lineup_whatever_seats_says(settings):
    r = make_room("castle-squabble", settings, lineup(["a", "b", "c"], [BOT]))
    for who in ("a", "b", "c"):
        await r.connect(Sock(), seat(who))
    assert r.phase == "playing"
    assert castle_sides(r) == [(3, 0), (0, 1)]  # 3 v 1 as seated: no bot added anywhere, none taken away
    for _ in range(20):
        r.tick(1 / 20)


@pytest.mark.asyncio
async def test_castle_all_bot_watch_plays_only_the_seated_bots():
    r = make_room("castle-squabble", {}, lineup([BOT, BOT, BOT], [BOT]))
    assert r.watch_bots() and castle_sides(r) == [(0, 3), (0, 1)]
    await r.connect(Sock(), seat("creator", "watcher"))
    assert r.phase == "playing" and castle_sides(r) == [(0, 3), (0, 1)]
    for _ in range(20):
        r.tick(1 / 20)


def test_castle_lobby_is_the_seat_grid():
    lay = catalog.GAMES["castle-squabble"].lobby
    assert lay == {"teams": ["West", "East"], "seats": 10, "bots": "seat", "bots_max": 9, "every_team": True,
                   "watch_bots": True}
    assert not any(f["key"] == "seats" for f in catalog.GAMES["castle-squabble"].schema)


@pytest.mark.asyncio
async def test_no_show_abandons_and_stops_the_loop():
    """CTO F3: nobody of the lineup connected within 60 s -> "game abandoned" and the room's loop stops."""
    clock = Clock()
    r = make_room("capture-the-flag", {}, lineup(["a"], [BOT]), clock=clock)
    clock.t += room_mod.NO_SHOW_SECONDS - 1
    assert not r.housekeep()
    clock.t += 2
    assert r.housekeep() is True
    assert r.phase == "ended" and r.result == "game abandoned" and r.halted
    await settle()
    assert ("complete", "s1", "game abandoned") in r.server.calls


@pytest.mark.asyncio
async def test_the_loop_really_stops_on_a_no_show(monkeypatch):
    monkeypatch.setattr(room_mod, "NO_SHOW_SECONDS", 0.0)
    r = make_room("capture-the-flag", {}, lineup(["a"], [BOT]))
    room_mod.ROOMS["s1"] = r
    r.start()
    await asyncio.sleep(0.15)
    assert r._task.done() and "s1" not in room_mod.ROOMS and r.result == "game abandoned"


@pytest.mark.asyncio
async def test_sdk_no_show_close_halts_the_room():
    """SDK on_close(session, "game abandoned") (its own 60 s no-show) may come from the heartbeat thread: it flags."""
    r = make_room("chonk-sticks", {}, lineup(["a"], [BOT]))
    r.closed_by_matchmaker("game abandoned")
    assert r.halted and r.phase == "ended" and r.housekeep() is True


@pytest.mark.asyncio
async def test_matchmaker_close_for_another_reason_keeps_the_room_for_its_watchers():
    r = make_room("chonk-sticks", {}, lineup(["a"], [BOT]))
    await r.connect(Sock(), seat("a"))
    r.closed_by_matchmaker("closed: nobody played for 15 minutes")
    assert r.phase == "ended" and not r.halted and r.housekeep() is False


@pytest.mark.asyncio
async def test_seats_come_from_the_lineup_never_from_the_ticket():
    """CTO T3: the SDK refuses identities outside the lineup; even so the Room never seats one."""
    r = make_room("bling-my-grunt", {"bots": 0}, lineup(["a", "b"]))
    assert await r.connect(Sock(), seat("x")) == "watcher"
    assert "x" not in r.game.p


@pytest.mark.asyncio
async def test_no_lobby_commands_any_more():
    r = make_room("capture-the-flag", {}, lineup(["a", None], [BOT]))
    a = Sock()
    await r.connect(a, seat("a"))
    before = dict(r.game.names)
    for msg in ({"type": "start"}, {"type": "bots", "n": 5}, {"type": "sit", "team": 1, "seat": 1},
                {"type": "bot_seat", "team": 0, "seat": 1}, {"type": "stand"}, {"type": "side", "side": 1}):
        await r.command(a, msg)
    assert r.game.names == before and r.phase == "playing"
    assert not hasattr(r, "grid") and not hasattr(r, "host")


# ------------------------------------------------------------------------------- non-roster-locked
@pytest.mark.asyncio
async def test_non_roster_locked_plays_at_once_with_the_form_bots_and_takes_drop_ins():
    r = make_room("bounty-hunters", {"bots": 2})
    assert r.phase == "starting" and not r.game.hunters
    a = Sock()
    assert await r.connect(a, seat("a")) == "player"
    assert r.phase == "playing" and len(r.game.hunters) == 3 and len(r.game.bots) == 2
    await settle()
    assert ("started", "s1") in r.server.calls  # the session was created waiting: now it runs
    assert await r.connect(Sock(), seat("late")) == "player" and "p2" in r.game.hunters


@pytest.mark.asyncio
async def test_bounty_drop_in_at_8_sends_a_bot_home_and_starts_at_0():
    """Game-designer 4/5: a human dropping in makes one bot leave when the game is at 8; the joiner starts at 0."""
    r = make_room("bounty-hunters", {"bots": 7})
    await r.connect(Sock(), seat("a"))
    assert len(r.game.hunters) == 8 and len(r.game.bots) == 7
    for h in r.game.hunters.values():
        h.score = 4
    assert await r.connect(Sock(), seat("b")) == "player"
    assert len(r.game.hunters) == 8 and len(r.game.bots) == 6
    b = r.game.hunters["p2"]
    assert b.score == 0 and b.kills == 0 and b.shield > 0  # spawn shield: nobody loses on arrival
    assert len({h.color for h in r.game.hunters.values()}) == 8
    for i in range(6):
        await r.connect(Sock(), seat(f"p{i}"))
    assert not r.game.bots and len(r.game.hunters) == 8
    assert await r.connect(Sock(), seat("ninth")) == "watcher"
    for _ in range(30):
        r.tick(1 / 30)


@pytest.mark.asyncio
async def test_bounty_from_the_lobby_seats_the_lineup_bots_and_a_second_human_drops_in_mid_game():
    """Feedback 2026-12-17 step 3: Bounty opens the launcher lobby; its lineup's bots play (not the form's), and a 2nd
    human still drops in mid-game, sending a bot home at 8."""
    r = make_room("bounty-hunters", {"bots": 1}, line=lineup(["a", BOT, BOT, BOT, BOT, BOT, BOT, BOT]))
    assert len(r.game.hunters) == 8 and len(r.game.bots) == 7  # the lineup's 7 bots, not the form's 1
    await r.connect(Sock(), seat("a"))
    assert r.phase == "playing" and len(r.game.bots) == 7
    for _ in range(10):
        r.tick(1 / 30)
    assert await r.connect(Sock(), seat("b")) == "player"  # not in the lineup: a drop-in
    assert len(r.game.hunters) == 8 and len(r.game.bots) == 6 and r.game.hunters["p2"].score == 0


@pytest.mark.asyncio
async def test_maze_from_the_lobby_takes_drop_ins():
    r = make_room("ice-shenanigans", {"seats": 4}, line=lineup(["a"]))
    await r.connect(Sock(), seat("a"))
    assert r.phase == "playing"
    assert await r.connect(Sock(), seat("late")) == "player" and "p2" in r.game.players


@pytest.mark.asyncio
async def test_roster_locked_lineup_still_turns_outsiders_into_watchers():
    r = make_room("chonk-sticks", line=lineup(["a"], [BOT]))
    await r.connect(Sock(), seat("a"))
    assert await r.connect(Sock(), seat("x")) == "watcher"


def test_non_roster_locked_games_declare_their_lobby():
    bounty = catalog.GAMES["bounty-hunters"]
    assert bounty.lobby == {"teams": ["Hunters"], "seats": 8, "bots": "count", "bots_max": 7}
    assert not bounty.roster_locked
    for slug in ("ice-shenanigans", "polar-pickup", "sugar-rush"):
        spec = catalog.GAMES[slug]
        assert spec.lobby == {"teams": ["Players"], "seats_setting": "seats", "bots": "none"} and not spec.roster_locked


@pytest.mark.asyncio
async def test_ice_two_teams_drop_in_goes_to_the_empty_team():
    r = make_room("ice-shenanigans", {"mode": "2 teams"})
    await r.connect(Sock(), seat("a"))
    assert r.phase == "playing" and r.game.waiting_rival()
    await r.connect(Sock(), seat("b"))
    assert {p.pid: p.team for p in r.game.players.values()} == {"p1": 0, "p2": 1} and not r.game.waiting_rival()


# ------------------------------------------------------------------------------- per-game lineups
@pytest.mark.asyncio
async def test_castle_lineup_puts_each_player_on_their_side_and_bots_fill():
    r = make_room("castle-squabble", {"seats": 4}, lineup(["a", BOT], ["b", BOT]))
    await r.connect(Sock(), seat("a"))
    await r.connect(Sock(), seat("b"))
    assert r.phase == "playing"
    teams = collections.Counter(p["team"] for p in r.game.players.values())
    assert teams == {0: 2, 1: 2}
    assert r.game.players["p1"]["team"] == 0 and r.game.players["p2"]["team"] == 1 and len(r.game.bots) == 2


@pytest.mark.asyncio
async def test_chonk_lineup_seats_banks():
    r = make_room("chonk-sticks", {}, lineup(["a", BOT, BOT], [BOT, "b", BOT]))
    await r.connect(Sock(), seat("a"))
    await r.connect(Sock(), seat("b"))
    assert r.phase == "playing"
    assert r.game.chonks["p1"].team == 0 and r.game.chonks["p2"].team == 1
    assert collections.Counter(c.team for c in r.game.chonks.values()) == {0: 3, 1: 3}


@pytest.mark.asyncio
async def test_ctf_lineup_seats_teams():
    r = make_room("capture-the-flag", {}, lineup([BOT, "a", BOT], ["b", BOT, BOT]))
    await r.connect(Sock(), seat("a"))
    await r.connect(Sock(), seat("b"))
    teams = {pid: g.team for pid, g in r.game.gunners.items()}
    assert teams["p1"] == 0 and teams["p2"] == 1 and collections.Counter(teams.values()) == {0: 3, 1: 3}


@pytest.mark.asyncio
async def test_skimmer_capture_the_flag_lineup_is_the_grid():
    r = make_room("skimmer-skirmish", {"mode": "capture the flag"}, lineup(["a", BOT], [BOT, "b"]))
    await r.connect(Sock(), seat("a"))
    await r.connect(Sock(), seat("b"))
    assert {p: s.team for p, s in r.game.skiffs.items() if p in ("p1", "p2")} == {"p1": 0, "p2": 1}
    assert collections.Counter(s.team for s in r.game.skiffs.values()) == {0: 2, 1: 2}


@pytest.mark.asyncio
async def test_skimmer_deathmatch_lineup_is_one_list_and_ships_spread_over_the_pens():
    r = make_room("skimmer-skirmish", {"mode": "deathmatch"}, lineup(["a", "b", BOT, BOT, BOT]))
    await r.connect(Sock(), seat("a"))
    await r.connect(Sock(), seat("b"))
    assert r.phase == "playing" and len(r.game.skiffs) == 5 and len(r.game.bots) == 3
    assert collections.Counter(s.team for s in r.game.skiffs.values()) == {0: 3, 1: 2}  # every ship for itself
    assert len({s.side for s in r.game.skiffs.values()}) == 5


@pytest.mark.asyncio
async def test_bling_lineup_bots_count():
    r = make_room("bling-my-grunt", {"bots": 3}, lineup(["a", "b", BOT, BOT, BOT]))
    await r.connect(Sock(), seat("a"))
    await r.connect(Sock(), seat("b"))
    assert r.phase == "playing" and len(r.game.p) == 5 and len(r.game.bots) == 3


# ------------------------------------------------------------------------------- no-show seats in team games
async def _no_show(slug, settings, line, clock):
    r = make_room(slug, settings, line, clock=clock)
    await r.connect(Sock(), seat("a"))
    clock.t += room_mod.STARTING_SECONDS
    r.housekeep()
    assert r.phase == "playing"
    return r


@pytest.mark.asyncio
async def test_ctf_no_show_seat_is_played_by_a_bot_until_they_connect():
    clock = Clock()
    r = await _no_show("capture-the-flag", {}, lineup(["a", BOT], ["b", BOT]), clock)
    g = r.game.gunners["p2"]
    assert "p2" in r.game.bots and "p2" in r.game.standins and g.ai["role"] is not None
    for _ in range(60):
        r.tick(1 / 30)
    assert g.mx or g.my or g.fire or g.ai["goal"] is not None  # the bot brain is driving it
    assert await r.connect(Sock(), seat("b")) == "player"
    assert "p2" not in r.game.bots and not r.game.standins and g.ai["role"] is None and g.goal is None
    assert r.game.names["p2"] == "B" and len(r.game.gunners) == 4  # same seat, same team, no new bot


@pytest.mark.asyncio
async def test_castle_no_show_seat_is_played_by_a_bot_until_they_connect():
    clock = Clock()
    r = await _no_show("castle-squabble", {"seats": 4}, lineup(["a", BOT], ["b", BOT]), clock)
    assert "p2" in r.game.bots and r.game.players["p2"]["team"] == 1
    assert len(r.game.players) == 4  # begin() kept the stand-in's seat (no extra bot for it)
    r.game.players["p2"]["gold"] = 5000
    for _ in range(200):
        r.tick(1 / 20)
    assert r.game.players["p2"]["spent"] > 0  # the bot spends the seat's gold
    await r.connect(Sock(), seat("b"))
    assert "p2" not in r.game.bots and len(r.game.players) == 4


@pytest.mark.asyncio
async def test_skimmer_no_show_seat_is_played_by_a_bot_until_they_connect():
    clock = Clock()
    r = await _no_show("skimmer-skirmish", {"mode": "capture the flag"}, lineup(["a", BOT], ["b", BOT]), clock)
    s = r.game.skiffs["p2"]
    assert s.ai is not None and "p2" in r.game.bot_order
    for _ in range(40):
        r.tick(1 / 30)
    await r.connect(Sock(), seat("b"))
    assert s.ai is None and "p2" not in r.game.bot_order and "p2" not in r.game.bots
    for _ in range(10):
        r.tick(1 / 30)


@pytest.mark.asyncio
async def test_chonk_no_show_seat_is_bot_driven_until_they_connect():
    clock = Clock()
    r = await _no_show("chonk-sticks", {}, lineup(["a"], ["b"]), clock)
    b = r.game.chonks["p2"]
    assert b in r.game.driven() and "p2" not in r.game.bots  # Chonk: disconnected people are bot-driven (C22)
    await r.connect(Sock(), seat("b"))
    assert b not in r.game.driven()


@pytest.mark.asyncio
async def test_no_stand_ins_outside_team_games():
    clock = Clock()
    r = await _no_show("bling-my-grunt", {"bots": 0}, lineup(["a", "b"]), clock)
    assert "p2" not in r.game.bots and not r.game.standins


def test_stand_in_games_are_the_team_games():
    games = {slug for slug, spec in catalog.GAMES.items() if spec.game_class().STAND_INS}
    assert games == {"capture-the-flag", "castle-squabble", "skimmer-skirmish"}  # + Chonk via set_connected
    assert base.BaseGame.STAND_INS is False


# ------------------------------------------------------------------------------- end, rematch
@pytest.mark.asyncio
async def test_result_completes_session_and_rematch_redirects():
    r = make_room("bling-my-grunt", {"bots": 0}, lineup(["a", "b"]))
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    r.game.result = "A won"
    r.tick(1 / 20)
    await settle()
    assert r.phase == "ended" and ("complete", "s1", "A won") in r.server.calls
    await r.command(a, {"type": "rematch"})
    assert r.rematch["from"] == "A" and a.redirects() == []
    await r.command(b, {"type": "rematch"})
    assert a.redirects() == ["https://x/a"] and b.redirects() == ["https://x/b"]


@pytest.mark.asyncio
async def test_rematch_that_fills_in_the_launcher_lobby_sends_each_accepter_there():
    """Spec §13 Rematch: not everyone accepted yet -> the proposer, then each accepter, goes to the launcher lobby
    (`lobby_url`); the last acceptance launches it (tickets)."""
    r = make_room("capture-the-flag", {}, lineup(["a", BOT], ["b", "c"]))
    a, b, c = Sock(), Sock(), Sock()
    for s, pid in ((a, "a"), (b, "b"), (c, "c")):
        await r.connect(s, seat(pid))
    r.game.result = "Red won"
    r.tick(1 / 30)
    lobby = "https://matchmaker.x/join/L1"
    r.server.propose = {"offer_id": "o1", "expires_at": 0, "lobby_id": "L1", "lobby_url": lobby}
    await r.command(a, {"type": "rematch"})
    assert a.redirects() == [lobby] and b.redirects() == [] and c.redirects() == []
    r.server.accept = {"waiting": True, "expires_at": 0, "lobby_id": "L1", "lobby_url": lobby}
    await r.command(b, {"type": "rematch"})
    assert b.redirects() == [lobby] and c.redirects() == []
    r.server.accept = {"session_id": "s2", "tickets": {"c": "https://arcade.x/ctf?ticket=t"}, "watcher_urls": []}
    await r.command(c, {"type": "rematch"})
    assert c.redirects() == ["https://arcade.x/ctf?ticket=t"] and a.redirects() == [lobby]


@pytest.mark.asyncio
async def test_solo_vs_bots_rematch_redirects_straight_away():
    """Owner 2026-12-10 (Castle alone vs bots): a one-human rematch launches at once with its tickets."""
    r = make_room("castle-squabble", {"seats": 4}, lineup(["a", BOT], [BOT, BOT]))
    r.server.propose = {"session_id": "s2", "tickets": {"a": "https://x/new"}, "watcher_urls": []}
    a = Sock()
    await r.connect(a, seat("a"))
    r.game.result = "East team won"
    r.tick(1 / 20)
    await r.command(a, {"type": "rematch"})
    assert a.redirects() == ["https://x/new"]


@pytest.mark.asyncio
async def test_non_roster_locked_rematch_starts_at_once_and_others_follow():
    r = make_room("polar-pickup", {})
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    r.game.result = "escaped"
    r.tick(1 / 30)
    r.server.propose = {"session_id": "s2", "tickets": {"a": "https://x/a2"}, "watcher_urls": []}
    await r.command(a, {"type": "rematch"})
    assert a.redirects() == ["https://x/a2"] and b.redirects() == []
    r.server.accept = {"session_id": "s2", "tickets": {"b": "https://x/b2"}, "watcher_urls": []}
    await r.command(b, {"type": "rematch"})
    assert b.redirects() == ["https://x/b2"]


@pytest.mark.asyncio
async def test_room_block_has_no_lobby_controls():
    r = make_room("capture-the-flag", {}, lineup(["a"], [BOT]))
    a = Sock()
    await r.connect(a, seat("a"))
    block = a.states()[-1]["room"]
    assert set(block) == {"players", "watchers", "rematch", "result", "summary"}
    assert block["players"] == [{"id": "p1", "name": "A", "connected": True}]  # a per-room ordinal, never the identity


@pytest.mark.asyncio
async def test_private_events_reach_only_their_player():
    """FS1: an event with "to" (Flintlock's "slots full") goes to that player only, never to others or watchers."""
    r = make_room("capture-the-flag", {}, lineup(["a"], ["b"]))
    a, b, w = Sock(), Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.connect(w, seat("w", "watcher"))
    r.game.emit("full", to="p1")
    r.game.emit("buy", pid="p1", item="bomb")
    await r.broadcast()
    kinds = {name: [e["k"] for e in s.states()[-1]["fx"]] for name, s in (("a", a), ("b", b), ("w", w))}
    assert kinds == {"a": ["full", "buy"], "b": ["buy"], "w": ["buy"]}


# ------------------------------------------------------------------------------- static data
@pytest.mark.asyncio
async def test_static_data_sent_once_per_connection():
    r = make_room("castle-squabble", {"seats": 2}, lineup(["a"], [BOT]))
    a = Sock()
    await r.connect(a, seat("a"))
    await r.broadcast()
    await r.broadcast()
    statics = [m for m in a.sent if m.get("static")]
    assert len(statics) == 1 and "buildings" in statics[0]["static"]


@pytest.mark.asyncio
async def test_static_data_resent_when_the_game_changes_it():
    r = make_room("ice-shenanigans", {})
    a = Sock()
    await r.connect(a, seat("a"))
    await r.broadcast()
    await r.broadcast()
    assert len([m for m in a.sent if m.get("static")]) == 1  # the map, once
    r.game._level_done(next(iter(r.game.players.values())))  # a new level: a new map
    await r.broadcast()
    statics = [m for m in a.sent if m.get("static")]
    assert len(statics) == 2 and statics[-1]["static"]["v"] == r.game.static_version


# ------------------------------------------------------------------------------- no identity ids in the browser
IDS = ["0b6a1f2e-aaaa-4000-8000-000000000001", "0b6a1f2e-bbbb-4000-8000-000000000002",
       "0b6a1f2e-cccc-4000-8000-000000000003"]


def _leaks(*socks) -> list:
    text = json.dumps([m for s in socks for m in s.sent])
    return [i for i in IDS if i in text]


@pytest.mark.asyncio
@pytest.mark.parametrize("slug,settings,teams", [
    ("capture-the-flag", {}, ([IDS[0], BOT], [IDS[1], BOT])),
    ("castle-squabble", {"seats": 4}, ([IDS[0], BOT], [IDS[1], BOT])),
    ("chonk-sticks", {}, ([IDS[0], BOT], [IDS[1], BOT])),
    ("skimmer-skirmish", {"mode": "capture the flag"}, ([IDS[0], BOT], [IDS[1], BOT])),
    ("bling-my-grunt", {"bots": 1}, ([IDS[0], IDS[1], BOT],)),
])
async def test_no_identity_id_in_any_message_lineup_games(slug, settings, teams):
    """Browsers get per-room ordinals: hello you.id, room players[].id, game views and effects. Never identity ids."""
    r = make_room(slug, settings, lineup(*teams))
    a, b, w = Sock(), Sock(), Sock()
    await r.connect(a, seat(IDS[0]))
    await r.connect(b, seat(IDS[1]))
    await r.connect(w, seat(IDS[2], "watcher"))
    assert r.phase == "playing"
    for i in range(90):
        r.tick(1 / 30)
        if i % 10 == 0:
            await r.broadcast()
    await r.command(a, {"type": "input", "mx": 1, "my": 0})
    r.game.result = "done"
    r.tick(1 / 30)
    await r.broadcast()
    hello = [m for m in a.sent if m["type"] == "hello"][0]
    assert hello["you"]["id"] == "p1" and [m for m in b.sent if m["type"] == "hello"][0]["you"]["id"] == "p2"
    assert [m for m in w.sent if m["type"] == "hello"][0]["you"]["id"] == ""
    assert [p["id"] for p in a.states()[-1]["room"]["players"]] == ["p1", "p2"]
    assert "me" in a.states()[-1]["g"] or a.states()[-1]["g"]  # the player's own view still comes
    assert _leaks(a, b, w) == []


@pytest.mark.asyncio
async def test_no_identity_id_for_drop_ins_and_a_reconnect_keeps_the_ordinal():
    r = make_room("bounty-hunters", {"bots": 2})
    a, b = Sock(), Sock()
    await r.connect(a, seat(IDS[0]))
    await r.connect(b, seat(IDS[1]))
    for _ in range(30):
        r.tick(1 / 30)
    await r.broadcast()
    await r.disconnect(b)
    b2 = Sock()
    assert await r.connect(b2, seat(IDS[1])) == "player"
    assert [m for m in b2.sent if m["type"] == "hello"][0]["you"]["id"] == "p2"
    assert set(r.ords.values()) == {"p1", "p2"} and "p2" in r.game.hunters
    await r.broadcast()
    assert _leaks(a, b, b2) == []



# ------------------------------------------------------------------------------- loading gate (owner 2026-12-20)
# "no one starts until everyone has finished loading", every game: the game is built and sent, its clock frozen,
# until every connected player's browser says `loaded` (or LOADING_SECONDS passes).
@pytest.mark.asyncio
@pytest.mark.parametrize("slug", sorted(catalog.GAMES))
async def test_every_game_waits_for_everyone_to_load(slug):
    spec = catalog.GAMES[slug]
    clock = Clock()
    line = lineup(["a"], ["b"]) if spec.roster_locked and slug not in ("bling-my-grunt", "een") else lineup(["a", "b"])
    r = make_room(slug, {"bots": 0}, line, clock=clock, load_gate=True)
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    assert r.phase == "loading"
    await r.broadcast()
    st = a.states()[-1]
    assert st["phase"] == "loading" and "g" in st  # the game is sent so the browser can load it
    assert [p.get("loading") for p in st["room"]["players"]] == [True, True]
    before = json.dumps(r.game.view(None), sort_keys=True, default=str)
    for _ in range(60):  # the loop doesn't tick a loading game; a direct tick must not move it either
        r.tick(1 / 20)
    assert json.dumps(r.game.view(None), sort_keys=True, default=str) == before
    await r.command(a, {"type": "loaded"})
    assert r.phase == "loading"  # B is still loading: nobody starts
    await r.broadcast()
    assert [p.get("loading") for p in a.states()[-1]["room"]["players"]] == [None, True]
    await r.command(b, {"type": "loaded"})
    assert r.phase == "playing"


@pytest.mark.asyncio
async def test_inputs_are_ignored_while_loading():
    r = make_room("chonk-sticks", {}, lineup(["a"], ["b"]), load_gate=True)
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    seen = []
    r.game.command = lambda pid, msg: seen.append(pid)
    await r.command(a, {"type": "input", "k": "x"})
    assert r.phase == "loading" and not seen


@pytest.mark.asyncio
async def test_chonk_catalog_asked_while_loading_arrives():
    """Verifier 2026-12-20: a fresh browser (no cached catalog) asks for it while the match loads; the request must not
    be dropped by the loading gate, or every shop item stays "Loading" (free, greyed out) for the whole match."""
    from arcade.games import chonk
    r = make_room("chonk-sticks", {}, lineup(["a"], ["b"]), load_gate=True)
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    assert r.phase == "loading"
    await r.command(a, {"type": "input", "act": "items"})
    await r.command(a, {"type": "input", "act": "buy", "item": "flare"})  # not a data request: still dropped
    await r.broadcast()
    g = a.states()[-1]["g"]
    assert g["items"] == chonk.ITEM_CATALOG and g["items_v"] == chonk.ITEMS_VERSION
    assert all(cell.get("price", 0) > 0 for cell in g["items"].values())  # buyable: real prices, not "free"
    assert "items" not in b.states()[-1]["g"]  # only the one who asked
    assert not r.game.chonks[r.ords["a"]].items_bought


@pytest.mark.asyncio
async def test_a_stuck_browser_holds_the_others_at_most_loading_seconds():
    clock = Clock()
    r = make_room("chonk-sticks", {}, lineup(["a"], ["b"]), clock=clock, load_gate=True)
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.command(a, {"type": "loaded"})
    clock.t += room_mod.LOADING_SECONDS - 0.1
    assert not r.housekeep() and r.phase == "loading"
    clock.t += 0.2
    assert not r.housekeep() and r.phase == "playing"


@pytest.mark.asyncio
async def test_a_player_who_leaves_mid_load_is_not_waited_for():
    r = make_room("chonk-sticks", {}, lineup(["a"], ["b"]), load_gate=True)
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.command(a, {"type": "loaded"})
    await r.disconnect(b)
    assert not r.housekeep() and r.phase == "playing"


@pytest.mark.asyncio
async def test_a_reconnect_must_load_again_and_watchers_are_not_waited_for():
    r = make_room("chonk-sticks", {}, lineup(["a"], ["b"]), load_gate=True)
    a, b, w = Sock(), Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(w, seat("w", "watcher"))
    await r.connect(b, seat("b"))
    await r.command(b, {"type": "loaded"})
    await r.disconnect(b)  # B's page reloads: its new socket has loaded nothing yet
    b2 = Sock()
    await r.connect(b2, seat("b"))
    await r.command(a, {"type": "loaded"})
    assert r.phase == "loading"
    await r.command(b2, {"type": "loaded"})
    assert r.phase == "playing"  # the watcher never said loaded


@pytest.mark.asyncio
async def test_watch_bots_starts_when_its_watcher_has_loaded():
    r = make_room("castle-squabble", {"seats": 2}, lineup([BOT], [BOT]), load_gate=True)
    w = Sock()
    await r.connect(w, seat("w", "watcher"))
    assert r.phase == "loading"
    await r.command(w, {"type": "loaded"})
    assert r.phase == "playing"


@pytest.mark.asyncio
async def test_the_loop_does_not_tick_a_loading_game(monkeypatch):
    r = make_room("chonk-sticks", {}, lineup(["a"], ["b"]), load_gate=True)
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    steps = []
    monkeypatch.setattr(r.game, "step", lambda dt: steps.append(dt))
    r.start()
    await asyncio.sleep(0.2)
    assert r.phase == "loading" and not steps
    await r.command(a, {"type": "loaded"})
    await r.command(b, {"type": "loaded"})
    await asyncio.sleep(0.2)
    r.stop()
    assert steps
