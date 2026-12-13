"""
Checkers over WebSocket, matchmaker v2 (docs/matchmaker-spec.md §6, §9; lobby: docs/checkers-design.md §1).

Connect: /ws/checkers/?ticket=…&session_id=…  The ticket (from the launcher) is validated with the matchmaker and
decides who you are and whether you play or watch; the browser never sends its own identity.
A session opens in the lobby: the creator (else the first player in) is host and sits on Black, the next player on
the open side. The host clicks Start (server-checked, docs/tech/checkers-lobby.md L2); an open seat then gets the
bot. Start locks the roster. Before Start, a leaver frees their seat; an empty lobby ends after LOBBY_EMPTY_SECONDS.
Client messages: {"type": "side", "side": "black"|"red"}, {"type": "start"} (lobby);
{"type": "move", "from": [r, c], "to": [r, c]}, {"type": "rematch"}, {"type": "rematch_accept"}.
Server messages: {"type": "state", …}, {"type": "error", "message"}, {"type": "redirect", "url"} (rematch).
No identity id is ever sent: the lobby names seats by colour, with `you`/`host` flags (L4).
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
START_GRACE_SECONDS = 3.0  # Start is refused this soon after the host took the host seat (arcade START_GRACE_SECONDS)
LOBBY_EMPTY_SECONDS = 120  # a lobby nobody is in for this long ends as "game abandoned" (arcade, CTO D1)

# session_id -> {channel_name: Seat}: who is connected, so rematch tickets reach the right sockets.
_channels: dict[str, dict] = {}
# session_id -> the empty-lobby timer (loop.call_later handle), at most one per session (CTO D1).
_lobby_timers: dict[str, asyncio.TimerHandle] = {}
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


# ------------------------------------------------------------------------------------ lobby helpers
def phase(session) -> str:
    """lobby | playing | ended. A session the matchmaker (or the game) completed is ended whatever its data says."""
    return "ended" if session.state == "complete" else session.data.get("phase", "lobby")


def seat_holder(session, color: str) -> str | None:
    """Identity id on this colour (server-side only), or None (open, or the bot's)."""
    return next((i for i, c in session.data["colors"].items() if c == color), None)


def seat_name(session, color: str) -> str | None:
    if session.data.get("bot") == color:
        return BOT_NAME
    who = seat_holder(session, color)
    return session.names.get(who, "Player") if who else None


def _set_host(session, identity_id, clock) -> None:
    st = session.data
    if identity_id != st["host"]:
        st["host"], st["lobby_since"] = identity_id, clock()


def start_wait(session, clock) -> float:
    """Seconds until the host may start (0 = now), on the server clock."""
    since = session.data.get("lobby_since")
    return START_GRACE_SECONDS if since is None else max(0.0, START_GRACE_SECONDS - (clock() - since))


def seat_bot(session, color: str) -> None:
    """An open seat at Start gets the bot; schedule_bot (after Start and after every move) makes it play."""
    session.data["bot"] = color


def _cancel_lobby_timer(session_id: str) -> None:
    handle = _lobby_timers.pop(session_id, None)
    if handle:
        handle.cancel()


def _start_lobby_timer(session_id: str) -> None:
    _cancel_lobby_timer(session_id)
    loop = asyncio.get_running_loop()
    _lobby_timers[session_id] = loop.call_later(LOBBY_EMPTY_SECONDS, _lobby_timer_fired, session_id)


def _lobby_timer_fired(session_id: str) -> None:
    _lobby_timers.pop(session_id, None)
    task = asyncio.get_running_loop().create_task(_expire_lobby(session_id))
    _background.add(task)
    task.add_done_callback(_background.discard)


async def _expire_lobby(session_id: str) -> None:
    gs = nexin.get()
    session = gs.get(session_id)
    # re-check: someone may have come back, or the session ended another way
    if not session or phase(session) != "lobby" or session.connected_players():
        return
    session.data["phase"] = "ended"
    try:
        await _offthread(gs.complete, session_id, "game abandoned")
        await get_channel_layer().group_send(_group(session_id), {"type": "checkers_state"})  # watchers
    except Exception as e:  # never let a timer task blow up the loop
        log.warning("empty lobby %s: %s", session_id, e)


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
        if self.seat.role == "player":
            _cancel_lobby_timer(sid)
            if phase(session) == "lobby":
                self._lobby_join(session, gs.clock)
        await self._broadcast()

    def _lobby_join(self, session, clock) -> None:
        st, me = session.data, self.seat.identity_id
        if me not in st["colors"]:
            taken = set(st["colors"].values())
            free = [c for c in COLORS if c not in taken]
            if free:  # the SDK caps players at 2, so there always is one
                st["colors"][me] = free[0]
        if session.creator_id and me == session.creator_id:
            _set_host(session, me, clock)  # the creator takes the host seat back (arcade room.py rule)
        elif st["host"] is None or st["host"] not in session.connected_players():
            _set_host(session, me, clock)

    async def disconnect(self, code):
        if not self.seat:
            return
        gs = nexin.get()
        sid = self.seat.session_id
        _channels.get(sid, {}).pop(self.channel_name, None)
        await self.channel_layer.group_discard(_group(sid), self.channel_name)
        gs.disconnect(self.seat)  # unlocked roster: a lobby leaver's last socket frees their roster seat (L1)
        session = gs.get(sid)
        if session and self.seat.role == "player" and phase(session) == "lobby":
            st, me = session.data, self.seat.identity_id
            if me not in session.roster:
                st["colors"].pop(me, None)
            connected = session.connected_players()
            if st["host"] == me and me not in connected:
                _set_host(session, connected[0] if connected else None, gs.clock)
            if not connected:
                _start_lobby_timer(sid)  # D1: wait for a reload / the host coming back
        # After Start, leaving changes nothing: started games use the matchmaker's 15-min rule.
        await self._broadcast()

    async def receive_json(self, content, **kwargs):
        if not self.seat or self.seat.role != "player":
            return  # watchers are read-only
        if not isinstance(content, dict):
            return
        gs = nexin.get()
        gs.touch(self.seat)
        kind = content.get("type")
        try:
            if kind == "side":
                await self._side(content.get("side"))
            elif kind == "start":
                await self._start()
            elif kind == "move":
                await self._move(content)
            elif kind == "rematch":
                await self._rematch()
            elif kind == "rematch_accept":
                await self._rematch_accept()
        except Exception:  # L3: malformed input never takes the socket down
            log.exception("checkers message %r failed", kind)

    # ------------------------------------------------------------------------------------ lobby
    async def _side(self, side):
        session = nexin.get().get(self.seat.session_id)
        if not session or phase(session) != "lobby" or not isinstance(side, str) or side not in COLORS:
            return
        st, me = session.data, self.seat.identity_id
        if me not in st["colors"] or st["colors"][me] == side or seat_holder(session, side) is not None:
            return
        st["colors"][me] = side
        await self._broadcast()

    async def _start(self):
        gs = nexin.get()
        session = gs.get(self.seat.session_id)
        if not session or phase(session) != "lobby":
            return  # a second Start is a no-op (L5)
        st, me = session.data, self.seat.identity_id
        if st["host"] != me or me not in session.connected_players():
            await self.send_json({"type": "error", "message": "Only the host can start the game."})
            return
        if start_wait(session, gs.clock) > 0:
            await self.send_json({"type": "error", "message": "Wait a moment, then start."})
            return
        for color in COLORS:
            if seat_holder(session, color) is None:
                seat_bot(session, color)
        gs.lock_roster(session.session_id)
        gs.mark_started(session.session_id)
        st["phase"] = "playing"
        await self._broadcast()
        schedule_bot(session)  # a bot on Black moves first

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
        if offer.get("tickets"):  # one human (a bot game): the matchmaker made the new session at once
            await self._send_rematch(session, offer)
            return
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
            return
        await self._send_rematch(session, result)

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
        if color and color == st["current_turn"] and session.state == "in_progress" and not st.get("result"):
            for fr, fc, tr, tc, _ in get_all_moves(st["board"], color):
                if st.get("must_continue") and (fr, fc) != tuple(st["must_continue"]):
                    continue
                valid.append({"from": [fr, fc], "to": [tr, tc]})
        players = {c: seat_name(session, c) for c in COLORS}
        rematch = st.get("rematch")
        return {
            "type": "state", "role": self.seat.role, "me": self.seat.name, "myColor": color, "players": players,
            "phase": phase(session), "lobby": self.lobby_view(session) if phase(session) == "lobby" else None,
            "state": session.state, "board": board_to_state(st["board"]), "currentTurn": st["current_turn"],
            "mustContinue": st.get("must_continue"), "validMoves": valid,
            "result": st.get("result") or ({"reason": session.complete_reason, "winner": None}
                                           if session.state == "complete" else None),
            "rematch": {"from": rematch["from"], "mine": rematch["from_id"] == self.seat.identity_id,
                        "expiresAt": rematch["expires_at"]} if rematch else None,
            "watchers": sum(1 for s in _channels.get(session.session_id, {}).values() if s.role == "watcher"),
        }

    def lobby_view(self, session) -> dict:
        """Seats by colour, names and flags only: no identity ids on the wire (L4)."""
        st, gs = session.data, nexin.get()
        me = self.seat.identity_id if self.seat.role == "player" else None
        seats = {}
        for c in COLORS:
            who = seat_holder(session, c)
            seats[c] = {"name": session.names.get(who, "Player"), "you": who == me, "host": who == st["host"]} \
                if who else None
        return {"seats": seats, "host": me is not None and st["host"] == me,
                "startIn": round(start_wait(session, gs.clock), 1)}
