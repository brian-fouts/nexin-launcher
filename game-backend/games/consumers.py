"""
Checkers over WebSocket, matchmaker v2 (docs/matchmaker-spec.md §6, §9).

Connect: /ws/checkers/?ticket=…&session_id=…  The ticket (from the launcher) is validated with the matchmaker and
decides who you are and whether you play or watch; the browser never sends its own identity.
First seated player is black, second red; the game starts (roster locks) when the second player joins.
Client messages: {"type": "move", "from": [r, c], "to": [r, c]}, {"type": "rematch"}, {"type": "rematch_accept"}.
Server messages: {"type": "state", …}, {"type": "error", "message"}, {"type": "redirect", "url"} (rematch).
"""
import logging
from urllib.parse import parse_qs

from asgiref.sync import async_to_sync, sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.layers import get_channel_layer

from nexin_game import MatchmakerError, SeatError

from . import nexin
from .checkers import apply_move, board_to_state, game_result, get_all_moves, get_valid_jumps

log = logging.getLogger(__name__)
COLORS = ("black", "red")

# session_id -> {channel_name: Seat}: who is connected, so rematch tickets reach the right sockets.
_channels: dict[str, dict] = {}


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
        if self.seat.role == "player" and len(session.roster) == 2 and session.state == "waiting":
            gs.lock_roster(sid)
            gs.mark_started(sid)
        await self._broadcast()

    async def disconnect(self, code):
        if not self.seat:
            return
        gs = nexin.get()
        sid = self.seat.session_id
        _channels.get(sid, {}).pop(self.channel_name, None)
        await self.channel_layer.group_discard(_group(sid), self.channel_name)
        gs.disconnect(self.seat)
        session = gs.get(sid)
        # Checkers: a session nobody is playing before it started ends at once (the first player left).
        if session and session.state == "waiting" and not session.connected_players():
            await _offthread(gs.complete, sid, "game abandoned")
        await self._broadcast()

    async def receive_json(self, content, **kwargs):
        if not self.seat or self.seat.role != "player":
            return  # watchers are read-only
        gs = nexin.get()
        gs.touch(self.seat)
        kind = content.get("type")
        if kind == "move":
            await self._move(content)
        elif kind == "rematch":
            await self._rematch()
        elif kind == "rematch_accept":
            await self._rematch_accept()

    # ------------------------------------------------------------------------------------ game
    def _color(self, session) -> str | None:
        if self.seat and self.seat.role == "player" and self.seat.identity_id in session.roster:
            i = session.roster.index(self.seat.identity_id)
            return COLORS[i] if i < 2 else None
        return None

    async def _move(self, content):
        gs = nexin.get()
        session = gs.get(self.seat.session_id)
        st = session.data
        if session.state != "in_progress" or st.get("result"):
            return
        color = self._color(session)
        if color != st["current_turn"]:
            return
        try:
            fr, fc = (int(v) for v in content.get("from"))
            tr, tc = (int(v) for v in content.get("to"))
        except (TypeError, ValueError):
            return
        if st.get("must_continue") and (fr, fc) != tuple(st["must_continue"]):
            return
        if not any(tuple(m[:4]) == (fr, fc, tr, tc) for m in get_all_moves(st["board"], color)):
            return
        st["board"], jumped = apply_move(st["board"], fr, fc, tr, tc)
        st["must_continue"] = (tr, tc) if jumped and get_valid_jumps(st["board"], tr, tc) else None
        if not st["must_continue"]:
            st["current_turn"] = "red" if color == "black" else "black"
        result = game_result(st["board"], st["current_turn"])
        if result:
            outcome, winner = result
            if outcome == "won":
                name = session.names.get(session.roster[COLORS.index(winner)], winner)
                reason = f"{name} won"
            else:
                reason = "stalemate"
            st["result"] = {"reason": reason, "winner": winner}
            await _offthread(gs.complete, session.session_id, reason)
        await self._broadcast()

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
        players = {c: session.names.get(session.roster[i]) if i < len(session.roster) else None
                   for i, c in enumerate(COLORS)}
        rematch = st.get("rematch")
        return {
            "type": "state", "role": self.seat.role, "me": self.seat.name, "myColor": color, "players": players,
            "state": session.state, "board": board_to_state(st["board"]), "currentTurn": st["current_turn"],
            "mustContinue": st.get("must_continue"), "validMoves": valid,
            "result": st.get("result") or ({"reason": session.complete_reason, "winner": None}
                                           if session.state == "complete" else None),
            "rematch": {"from": rematch["from"], "mine": rematch["from_id"] == self.seat.identity_id,
                        "expiresAt": rematch["expires_at"]} if rematch else None,
            "watchers": sum(1 for s in _channels.get(session.session_id, {}).values() if s.role == "watcher"),
        }
