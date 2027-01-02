"""
Checkers over WebSocket, matchmaker v2 (docs/matchmaker-spec.md §6, §9, §13).

Connect: /ws/checkers/?ticket=…&session_id=…  The ticket (from the launcher) is validated with the matchmaker and
decides who you are and whether you play or watch; the browser never sends its own identity.
Every session comes from the launcher lobby with its lineup (§13): sides and the bot are set there, never here, and
the game has no lobby, no waiting room and no Invite. It shows "Starting..." until every rostered human has connected
(at most STARTING_SECONDS after the first one), then plays. Nobody of the lineup within 60 s: the SDK ends it
"game abandoned" (F3).
Client messages: {"type": "move", "from": [r, c], "to": [r, c]}, {"type": "rematch"}, {"type": "rematch_accept"},
{"type": "here"} (a click, at most one a minute: somebody is at the table), {"type": "ping", "t"} (answered with {"type": "pong", "t"}).
Server messages: {"type": "state", …}, {"type": "error", "message"}, {"type": "redirect", "url"} (rematch).
No identity id is ever sent: seats are named by colour (L4).
Bot (games/bot.py, CTO B1-B6): after a ~0.7 s pause its search runs on _BOT_POOL, never on the event loop. Each
session counts plies; at most one pending bot task per session, owned by no consumer, cancelled when the game ends
or closes; its move is applied only if nothing changed meanwhile, through the same rules helper as human moves.
"""
import asyncio
import logging
import random
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs

from asgiref.sync import async_to_sync, sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.layers import get_channel_layer

from nexin_game import MatchmakerError, SeatError

from . import bot, nexin
from .checkers import apply_move, board_to_state, game_result, get_all_moves, get_valid_jumps

log = logging.getLogger(__name__)
COLORS = ("black", "red")
BOT_NAME = "Bot"
STARTING_SECONDS = 10.0  # "Starting..." waits at most this long after the first human for the rest (CTO F3)

# session_id -> {channel_name: Seat}: who is connected, so rematch tickets reach the right sockets.
_channels: dict[str, dict] = {}
# session_id -> the "Starting..." timer (loop.call_later handle), at most one per session.
_starting_timers: dict[str, tuple] = {}  # session_id -> (loop, TimerHandle)
_background: set = set()  # strong refs to fire-and-forget tasks
BOT_PAUSE_SECONDS = 0.7  # the bot "thinks" this long before it searches (asyncio.sleep, not in the thread)
BOT_HOP_SECONDS = 0.35  # between the hops of a bot multi-jump, so players see each one
# The bot's search pool: its own threads, not Django's sync thread nor the matchmaker-call threads (B1). At most 2
# searches per pod at once; further bot turns queue here.
_BOT_POOL = ThreadPoolExecutor(max_workers=2, thread_name_prefix="checkers-bot")
# session_id -> the pending bot task (at most one per session, B4)
_bot_tasks: dict[str, asyncio.Task] = {}
new_rng = random.Random  # the bot's rng per turn; tests replace it with a seeded one (B6)


def _group(session_id: str) -> str:
    return f"checkers_{session_id}"


def _offthread(fn, *args, **kwargs):
    # Matchmaker HTTP calls run off Django's shared sync thread: during a rematch the matchmaker calls back into
    # this server (/internal/sessions), which needs that thread.
    return sync_to_async(fn, thread_sensitive=False)(*args, **kwargs)


def broadcast_sync(session_id: str) -> None:
    """From non-async code (heartbeat thread): push fresh state to everyone in the session."""
    try:
        async_to_sync(get_channel_layer().group_send)(_group(session_id), {"type": "checkers_state"})
    except Exception as e:  # best effort
        log.info("broadcast for %s failed: %s", session_id, e)


# ------------------------------------------------------------------------------------ starting
def phase(session) -> str:
    """starting | playing | ended. A session the matchmaker (or the game) completed is ended whatever its data says."""
    return "ended" if session.state == "complete" else session.data.get("phase", "starting")


def seat_holder(session, color: str) -> str | None:
    """Identity id on this colour (server-side only), or None (the bot's)."""
    return next((i for i, c in session.data["colors"].items() if c == color), None)


def seat_name(session, color: str) -> str | None:
    if session.data.get("bot") == color:
        return BOT_NAME
    who = seat_holder(session, color)
    return session.names.get(who, "Player") if who else None


def ready_to_play(session) -> bool:
    """Every rostered human is here, or STARTING_SECONDS passed and someone is (never a bot-only start, F3)."""
    if not session.connected_players():
        return False
    return session.data.get("start_waited") or not nexin.get().absent_seats(session.session_id)


async def begin_if_ready(session) -> bool:
    """Starting -> playing once ready; a bot on Black moves first. True if it began now."""
    if phase(session) != "starting" or not ready_to_play(session):
        return False
    _cancel_starting_timer(session.session_id)
    session.data["phase"] = "playing"
    await broadcast(session.session_id)
    schedule_bot(session)
    return True


def _cancel_starting_timer(session_id: str) -> None:
    entry = _starting_timers.pop(session_id, None)
    if entry:
        entry[1].cancel()


def cancel_starting_threadsafe(session_id: str) -> None:
    """From the SDK heartbeat thread (no-show abandon or the matchmaker closed the session)."""
    entry = _starting_timers.get(session_id)
    if entry:
        entry[0].call_soon_threadsafe(_cancel_starting_timer, session_id)


def _start_starting_timer(session_id: str) -> None:
    """The first human arrived: play after STARTING_SECONDS even if the other one hasn't come (one timer)."""
    if session_id in _starting_timers:
        return
    loop = asyncio.get_running_loop()
    _starting_timers[session_id] = (loop, loop.call_later(STARTING_SECONDS, _starting_timer_fired, session_id))


def _starting_timer_fired(session_id: str) -> None:
    _starting_timers.pop(session_id, None)
    session = nexin.get().get(session_id)
    if not session or phase(session) != "starting":
        return
    session.data["start_waited"] = True
    task = asyncio.get_running_loop().create_task(begin_if_ready(session))  # nobody here: begins on the next connect
    _background.add(task)
    task.add_done_callback(_background.discard)


# ------------------------------------------------------------------------------------ rules (humans and the bot)
def play_hop(session, color, fr, fc, tr, tc) -> bool:
    """Apply one hop for `color` if it is legal right now; the single rules path for humans and the bot (B5)."""
    st = session.data
    if phase(session) != "playing" or session.state != "in_progress" or st.get("result"):
        return False
    if color is None or color != st["current_turn"]:
        return False
    if st.get("must_continue") and (fr, fc) != tuple(st["must_continue"]):
        return False
    if not any(tuple(m[:4]) == (fr, fc, tr, tc) for m in get_all_moves(st["board"], color)):
        return False
    st["board"], jumped = apply_move(st["board"], fr, fc, tr, tc)
    st["must_continue"] = (tr, tc) if jumped and get_valid_jumps(st["board"], tr, tc) else None
    if not st["must_continue"]:
        st["current_turn"] = "red" if color == "black" else "black"
    st["ply"] = st.get("ply", 0) + 1
    return True


async def finish_if_over(session) -> None:
    """After a hop: end the game if it is won or stalemated (completes the session, stops the bot)."""
    st = session.data
    result = game_result(st["board"], st["current_turn"])
    if not result:
        return
    outcome, winner = result
    reason = f"{seat_name(session, winner) or winner} won" if outcome == "won" else "stalemate"
    st["result"] = {"reason": reason, "winner": winner}
    st["phase"] = "ended"
    cancel_bot(session.session_id)
    await _offthread(nexin.get().complete, session.session_id, reason)


async def broadcast(session_id: str) -> None:
    await get_channel_layer().group_send(_group(session_id), {"type": "checkers_state"})


# ------------------------------------------------------------------------------------ bot
def _bot_may_move(session, ply) -> bool:
    """B4: still playing, no result, the bot's turn, and nothing moved since the task was scheduled."""
    st = session.data
    return (phase(session) == "playing" and session.state == "in_progress" and not st.get("result")
            and st.get("bot") is not None and st["current_turn"] == st["bot"] and st.get("ply", 0) == ply)


def schedule_bot(session) -> None:
    """If it is the bot's turn, start its (single) pending task. Called after Start and after every move."""
    sid = session.session_id
    if sid in _bot_tasks or not _bot_may_move(session, session.data.get("ply", 0)):
        return
    task = asyncio.get_running_loop().create_task(_bot_turn(sid, session.data.get("ply", 0)))
    _bot_tasks[sid] = task
    task.add_done_callback(lambda t: _bot_tasks.pop(sid, None) if _bot_tasks.get(sid) is t else None)


def cancel_bot(session_id: str) -> None:
    task = _bot_tasks.pop(session_id, None)
    if task and task is not asyncio.current_task():
        task.cancel()


def cancel_bot_threadsafe(session_id: str) -> None:
    """From the SDK heartbeat thread (the matchmaker closed the session)."""
    task = _bot_tasks.get(session_id)
    if task:
        task.get_loop().call_soon_threadsafe(cancel_bot, session_id)


async def _bot_turn(session_id: str, ply: int) -> None:
    try:
        await asyncio.sleep(BOT_PAUSE_SECONDS)
        session = nexin.get().get(session_id)
        if not session or not _bot_may_move(session, ply):
            return
        st = session.data
        board = [row[:] for row in st["board"]]
        path = await asyncio.get_running_loop().run_in_executor(
            _BOT_POOL, bot.choose_move, board, st["bot"], st.get("must_continue"), new_rng())
        for i, hop in enumerate(path or []):
            session = nexin.get().get(session_id)
            if not session or not _bot_may_move(session, ply):
                return  # stale: the game ended, closed or moved on meanwhile (B4)
            if not play_hop(session, st["bot"], *hop):
                log.warning("bot move %r refused in %s", hop, session_id)
                return
            ply = st["ply"]
            await finish_if_over(session)
            await broadcast(session_id)
            if i + 1 < len(path):
                await asyncio.sleep(BOT_HOP_SECONDS)
    except asyncio.CancelledError:
        raise
    except Exception:  # never let the bot take the loop down
        log.exception("bot turn in %s failed", session_id)


class CheckersConsumer(AsyncJsonWebsocketConsumer):
    seat = None

    def _query(self, key: str) -> str:
        qs = self.scope.get("query_string") or b""
        return (parse_qs(qs.decode() if isinstance(qs, bytes) else qs).get(key) or [""])[0].strip()

    async def connect(self):
        await self.accept()
        gs = nexin.get()
        try:
            self.seat = await _offthread(gs.join, self._query("ticket"), self._query("session_id") or None)
        except SeatError as e:
            await self.send_json({"type": "error", "message": str(e)})
            await self.close(code=4001)
            return
        except MatchmakerError:
            await self.send_json({"type": "error", "message": "The matchmaker isn't reachable. Try again."})
            await self.close(code=4002)
            return
        sid = self.seat.session_id
        _channels.setdefault(sid, {})[self.channel_name] = self.seat
        await self.channel_layer.group_add(_group(sid), self.channel_name)
        session = gs.get(sid)
        if self.seat.role == "player" and phase(session) == "starting":
            _start_starting_timer(sid)
            if await begin_if_ready(session):
                return  # begin_if_ready broadcast the board
        await self._broadcast()

    async def disconnect(self, code):
        if not self.seat:
            return
        gs = nexin.get()
        sid = self.seat.session_id
        _channels.get(sid, {}).pop(self.channel_name, None)
        await self.channel_layer.group_discard(_group(sid), self.channel_name)
        gs.disconnect(self.seat)  # locked roster: the seat stays yours (Resume); the matchmaker ends it after 5 min with nobody
        await self._broadcast()

    async def receive_json(self, content, **kwargs):
        if not self.seat or not isinstance(content, dict):
            return
        gs = nexin.get()
        if self.seat.role == "player":
            gs.touch(self.seat)
        if content.get("type") == "ping":
            # answered at once, to players and watchers: the round trip shows next to the framerate (fpsMeter.ts; owner 2026-12-13: ping next to framerate in every game)
            t = content.get("t")
            if isinstance(t, int) and not isinstance(t, bool) and 0 <= t < 2 ** 53:
                await self.send_json({"type": "pong", "t": t})
            return
        if self.seat.role != "player":
            return  # watchers are read-only
        kind = content.get("type")
        if kind in ("move", "rematch", "rematch_accept", "here"):  # a person did something ("here": a click on the page)
            await _offthread(gs.acted, self.seat)
        try:
            if kind == "move":
                await self._move(content)
            elif kind == "rematch":
                await self._rematch()
            elif kind == "rematch_accept":
                await self._rematch_accept()
        except Exception:  # L3: malformed input never takes the socket down
            log.exception("checkers message %r failed", kind)

    # ------------------------------------------------------------------------------------ game
    def _color(self, session) -> str | None:
        if self.seat and self.seat.role == "player":
            return session.data["colors"].get(self.seat.identity_id)
        return None

    async def _move(self, content):
        session = nexin.get().get(self.seat.session_id)
        try:
            fr, fc = (int(v) for v in content.get("from"))
            tr, tc = (int(v) for v in content.get("to"))
        except (TypeError, ValueError):
            return
        if not play_hop(session, self._color(session), fr, fc, tr, tc):
            return
        await finish_if_over(session)
        await self._broadcast()
        schedule_bot(session)

    # --------------------------------------------------------------------------------- rematch
    async def _rematch(self):
        gs = nexin.get()
        session = gs.get(self.seat.session_id)
        if session.state != "complete" or session.data.get("rematch"):
            return
        try:
            offer = await _offthread(gs.propose_rematch, session.session_id, self.seat,
                                     watchers_allowed=session.watchers_allowed)
        except MatchmakerError as e:
            await self.send_json({"type": "error", "message": e.detail or "Rematch isn't possible right now."})
            return
        cancel_bot(session.session_id)
        if offer.get("tickets"):  # one human (a bot game): the matchmaker made the new session at once (sides swapped)
            await self._send_rematch(session, offer)
            return
        if offer.get("lobby_url"):  # the rematch fills in the launcher lobby: the proposer waits there (spec §13)
            await self.send_json({"type": "redirect", "url": offer["lobby_url"]})
        session.data["rematch"] = {"offer_id": offer["offer_id"], "from_id": self.seat.identity_id,
                                   "from": self.seat.name, "expires_at": offer["expires_at"]}
        await self._broadcast()

    async def _rematch_accept(self):
        gs = nexin.get()
        session = gs.get(self.seat.session_id)
        offer = session.data.get("rematch")
        if not offer or offer["from_id"] == self.seat.identity_id:
            return
        try:
            result = await _offthread(gs.accept_rematch, offer["offer_id"], self.seat)
        except MatchmakerError as e:
            session.data["rematch"] = None
            await self.send_json({"type": "error", "message": e.detail or "The rematch offer expired."})
            await self._broadcast()
            return
        if result.get("waiting"):
            if result.get("lobby_url"):  # others still to accept: wait in the rematch's launcher lobby
                await self.send_json({"type": "redirect", "url": result["lobby_url"]})
            return
        await self._send_rematch(session, result)  # everyone accepted: the new game at once, sides swapped

    async def _send_rematch(self, session, result):
        watchers = [ch for ch, seat in _channels.get(session.session_id, {}).items() if seat.role == "watcher"]
        await self.channel_layer.group_send(_group(session.session_id), {
            "type": "checkers_rematch", "tickets": result.get("tickets") or {},
            "watcher_urls": result.get("watcher_urls") or [], "watcher_channels": watchers})

    async def checkers_rematch(self, event):
        url = None
        if self.seat.role == "player":
            url = event["tickets"].get(self.seat.identity_id)
        elif self.channel_name in event["watcher_channels"]:
            i = event["watcher_channels"].index(self.channel_name)
            url = event["watcher_urls"][i] if i < len(event["watcher_urls"]) else None
        if url:
            await self.send_json({"type": "redirect", "url": url})

    # ----------------------------------------------------------------------------------- state
    async def _broadcast(self):
        await self.channel_layer.group_send(_group(self.seat.session_id), {"type": "checkers_state"})

    async def checkers_state(self, event):
        session = nexin.get().get(self.seat.session_id) if self.seat else None
        if session:
            await self.send_json(self.view(session))

    def view(self, session) -> dict:
        st = session.data
        color = self._color(session)
        valid = []
        if color and color == st["current_turn"] and phase(session) == "playing" and session.state == "in_progress" \
                and not st.get("result"):
            for fr, fc, tr, tc, _ in get_all_moves(st["board"], color):
                if st.get("must_continue") and (fr, fc) != tuple(st["must_continue"]):
                    continue
                valid.append({"from": [fr, fc], "to": [tr, tc]})
        players = {c: seat_name(session, c) for c in COLORS}
        rematch = st.get("rematch")
        return {
            "type": "state", "role": self.seat.role, "me": self.seat.name, "myColor": color, "players": players,
            "phase": phase(session),
            "state": session.state, "board": board_to_state(st["board"]), "currentTurn": st["current_turn"],
            "mustContinue": st.get("must_continue"), "validMoves": valid,
            "result": st.get("result") or ({"reason": session.complete_reason, "winner": None}
                                           if session.state == "complete" else None),
            "rematch": {"from": rematch["from"], "mine": rematch["from_id"] == self.seat.identity_id,
                        "expiresAt": rematch["expires_at"]} if rematch else None,
            "idle": st.get("idle") if session.state != "complete" else None,
            "watchers": sum(1 for s in _channels.get(session.session_id, {}).values() if s.role == "watcher"),
        }
