"""The bot in a live session: replies, moves first as Black, wins, rematch, disconnects, stale results, and its search
never stalls other sessions. docs/checkers-design.md §1 step 2, docs/tech/checkers-lobby.md B1/B4/B5, T6, T7. The bot
is a seat of the launcher lobby's lineup (docs/matchmaker-spec.md §13 step 5)."""
import asyncio
import threading
import time

import pytest

from games import bot, consumers, nexin
from games.checkers import BLACK, EMPTY, RED
from games.tests.test_consumer_v2 import connect, last_state, mm, new_session, run  # noqa: F401

real_choose = bot.choose_move


@pytest.fixture(autouse=True)
def quick_bot(monkeypatch):
    monkeypatch.setattr(consumers, "BOT_PAUSE_SECONDS", 0.01)
    monkeypatch.setattr(consumers, "BOT_HOP_SECONDS", 0.01)
    consumers._bot_tasks.clear()
    yield
    consumers._bot_tasks.clear()


def slow_engine(monkeypatch, seconds, started=None):
    """A fake engine that holds a search thread for `seconds`, then answers like the real one."""
    def choose(board, color, must_continue, rng, **kw):
        if started is not None:
            started.append(time.perf_counter())
        time.sleep(seconds)
        return real_choose(board, color, must_continue, rng, node_cap=300)
    monkeypatch.setattr(bot, "choose_move", choose)


async def until(c, pred, timeout=3.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        msg = await c.receive_json_from(timeout=timeout)
        if msg.get("type") == "state" and pred(msg):
            return msg
    raise AssertionError("state never arrived")


def bot_session(mm, side="black", key="A"):
    """A lineup with `key` on `side` and the bot on the other one."""
    return new_session(mm, black=key, red=None) if side == "black" else new_session(mm, black=None, red=key)


async def bot_game(mm, sid, side="black", key="A"):
    """The human connects: with the bot as the only other seat the game plays at once."""
    return await connect(mm.ticket(key, sid), sid)


async def settle():
    for _ in range(100):
        if not consumers._bot_tasks:
            return
        await asyncio.sleep(0.02)
    raise AssertionError("bot task still pending")


def test_bot_replies_to_each_move(mm):
    sid = bot_session(mm)

    async def go():
        a = await bot_game(mm, sid)
        s = await until(a, lambda m: m["phase"] == "playing")
        assert s["players"] == {"black": "A", "red": "Bot"} and s["currentTurn"] == "black"
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})
        s = await until(a, lambda m: m["currentTurn"] == "black" and m["validMoves"])
        st = mm.gs.get(sid).data
        assert st["ply"] == 2 and sum(row.count(RED) for row in s["board"]) == 12
        mv = s["validMoves"][0]
        await a.send_json_to({"type": "move", "from": mv["from"], "to": mv["to"]})
        await until(a, lambda m: m["currentTurn"] == "black")
        await settle()
        assert mm.gs.get(sid).data["ply"] == 4
        await a.disconnect()
    run(go())


def test_bot_on_black_moves_first(mm):
    sid = bot_session(mm, "red")

    async def go():
        a = await bot_game(mm, sid, side="red")
        s = await until(a, lambda m: m["phase"] == "playing" and m["currentTurn"] == "red")
        assert s["players"] == {"black": "Bot", "red": "A"} and s["myColor"] == "red" and s["validMoves"]
        assert mm.gs.get(sid).data["ply"] == 1
        await a.disconnect()
    run(go())


def _bot_wins_next(gs, sid):
    board = [[EMPTY] * 8 for _ in range(8)]
    board[2][1] = BLACK  # its only move is to (3, 2), into the bot's jump
    board[3][0] = RED
    board[4][1] = RED
    gs.get(sid).data["board"] = board


def test_bot_win_reason_then_rematch_takes_single_player_path(mm):
    sid = bot_session(mm)

    async def go():
        a = await bot_game(mm, sid)
        await until(a, lambda m: m["phase"] == "playing")
        _bot_wins_next(mm.gs, sid)
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 2]})
        s = await until(a, lambda m: m["result"] is not None)
        assert s["result"] == {"reason": "Bot won", "winner": "red"} and s["phase"] == "ended"
        assert mm.completed == [(sid, "Bot won")]
        mm.single = True
        await a.send_json_to({"type": "rematch"})
        msg = await a.receive_json_from(timeout=2)
        while msg["type"] != "redirect":
            msg = await a.receive_json_from(timeout=2)
        assert "ticket=A-2" in msg["url"]
        new = msg["url"].split("session_id=")[1]
        st = mm.gs.get(new).data  # the rematch swaps sides: A on Red, the bot on Black moves first
        assert consumers.phase(mm.gs.get(new)) == "starting" and st["bot"] == "black" and st["colors"] == {"A": "red"}
        await a.disconnect()
    run(go())


def test_human_disconnect_mid_think_is_safe(mm, monkeypatch):
    slow_engine(monkeypatch, 0.2)
    sid = bot_session(mm, "red")

    async def go():
        a = await bot_game(mm, sid, side="red")
        await until(a, lambda m: m["phase"] == "playing")
        await a.disconnect()  # the bot is still thinking
        await settle()
        st = mm.gs.get(sid).data
        assert st["ply"] == 1 and st["current_turn"] == "red"  # it moved, nobody was there to see it
    run(go())


def test_t6_stale_result_dropped_after_complete(mm, monkeypatch):
    started = []
    slow_engine(monkeypatch, 0.3, started)
    sid = bot_session(mm)

    async def go():
        a = await bot_game(mm, sid)
        await until(a, lambda m: m["phase"] == "playing")
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})
        while not started:
            await asyncio.sleep(0.01)
        board = [row[:] for row in mm.gs.get(sid).data["board"]]
        mm.gs.complete(sid, "game abandoned")  # ends while the search runs
        await asyncio.sleep(0.45)
        st = mm.gs.get(sid).data
        assert st["board"] == board and st["ply"] == 1 and not consumers._bot_tasks
        await a.disconnect()
    run(go())


def test_t6_stale_result_dropped_when_ply_moved_on(mm, monkeypatch):
    started = []
    slow_engine(monkeypatch, 0.3, started)
    sid = bot_session(mm)

    async def go():
        a = await bot_game(mm, sid)
        await until(a, lambda m: m["phase"] == "playing")
        await a.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})
        while not started:
            await asyncio.sleep(0.01)
        st = mm.gs.get(sid).data
        board = [row[:] for row in st["board"]]
        st["ply"] += 1  # something else moved meanwhile
        await asyncio.sleep(0.45)
        assert st["board"] == board and st["ply"] == 2 and not consumers._bot_tasks
        await a.disconnect()
    run(go())


def test_matchmaker_close_cancels_pending_bot_and_one_task_per_session(mm, monkeypatch):
    monkeypatch.setattr(consumers, "BOT_PAUSE_SECONDS", 5)  # stays pending
    monkeypatch.setattr(consumers, "broadcast_sync", lambda sid: None)
    sid = bot_session(mm, "red")

    async def go():
        a = await bot_game(mm, sid, side="red")
        await until(a, lambda m: m["phase"] == "playing")
        task = consumers._bot_tasks[sid]
        consumers.schedule_bot(mm.gs.get(sid))  # a second schedule doesn't start a second task
        assert consumers._bot_tasks[sid] is task
        session = mm.gs.get(sid)
        session.state = "complete"
        t = threading.Thread(target=nexin._on_close, args=(session, "closed"))  # the heartbeat thread
        t.start()
        t.join()
        await asyncio.sleep(0.05)
        assert task.cancelled() and not consumers._bot_tasks
        assert mm.gs.get(sid).data["ply"] == 0
        await a.disconnect()
    run(go())


def test_t7_slow_searches_dont_stall_other_sessions(mm, monkeypatch):
    started = []
    slow_engine(monkeypatch, 0.6, started)
    monkeypatch.setattr(consumers, "BOT_PAUSE_SECONDS", 0)
    s1, s2 = bot_session(mm, "red", "p1"), bot_session(mm, "red", "p2")
    s3 = new_session(mm, black="X", red="Y")

    async def go():
        b1 = await bot_game(mm, s1, side="red", key="p1")  # both bots on Black: they search at once
        b2 = await bot_game(mm, s2, side="red", key="p2")
        x = await connect(mm.ticket("x", s3, identity="X"), s3)
        y = await connect(mm.ticket("y", s3, identity="Y"), s3)
        assert (await last_state(y))["phase"] == "playing"
        await last_state(x)
        while len(started) < 2:
            await asyncio.sleep(0.01)
        assert len(consumers._bot_tasks) == 2
        t = time.perf_counter()
        await x.send_json_to({"type": "move", "from": [2, 1], "to": [3, 0]})
        await until(y, lambda m: m["currentTurn"] == "red")
        assert time.perf_counter() - t < 0.1
        assert consumers._bot_tasks  # the searches were still in flight
        for c in (b1, b2, x, y):
            await c.disconnect()
        await settle()
    run(go())
