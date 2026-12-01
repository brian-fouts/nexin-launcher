"""
Hold'em over WebSocket (docs/holdem-architecture.md §3). Connect: /ws/holdem/?ticket=…  The ticket (from the
launcher) decides who you are and whether you play or watch. Client messages: start, act, sit_in, sit_out, show,
chat, tease, emote, rematch, ping. Server messages: hello, state, chat, tease, emote, error, notice, ended, redirect.
"""
import asyncio
import logging
from urllib.parse import parse_qs

from channels.generic.websocket import AsyncJsonWebsocketConsumer

from nexin_game import MatchmakerError, SeatError

from . import nexin
from .actor import get_actor

log = logging.getLogger(__name__)


class HoldemConsumer(AsyncJsonWebsocketConsumer):
    seat = None
    actor = None

    def _query(self, key: str) -> str:
        qs = self.scope.get("query_string") or b""
        return (parse_qs(qs.decode() if isinstance(qs, bytes) else qs).get(key) or [""])[0].strip()

    async def connect(self):
        await self.accept()
        gs = nexin.get()
        try:
            self.seat = await asyncio.to_thread(gs.join, self._query("ticket"), self._query("session_id") or None)
        except SeatError as e:
            await self.send_json({"type": "error", "message": str(e), "fatal": True})
            await self.close(code=4001)
            return
        except MatchmakerError:
            await self.send_json({"type": "error", "message": "The matchmaker isn't reachable. Try again.",
                                  "fatal": True})
            await self.close(code=4002)
            return
        session = gs.get(self.seat.session_id)
        if not session or "game" not in session.data:
            await self.send_json({"type": "error", "message": "This game is gone.", "fatal": True})
            await self.close(code=4003)
            return
        self.actor = get_actor(session)
        role = await self.actor.connect(self, self.seat)
        if role != self.seat.role:  # the table was full: watching, so free the roster spot
            self._leave_roster(gs, session)

    def _leave_roster(self, gs, session):
        with gs._lock:
            who = self.seat.identity_id
            if who in session.roster and not session.roster_locked:
                session.roster.remove(who)
            session.connections.pop(who, None)

    async def disconnect(self, code):
        if not self.seat or not self.actor:
            return
        gs = nexin.get()
        freed = await self.actor.disconnect(self)
        gs.disconnect(self.seat)
        session = gs.get(self.seat.session_id)
        if freed and session:
            self._leave_roster(gs, session)
        if session and session.state == "waiting" and not session.connected_players():
            await asyncio.to_thread(gs.complete, session.session_id, "game abandoned")

    async def receive_json(self, content, **kwargs):
        if not self.seat or not self.actor or not isinstance(content, dict):
            return
        nexin.get().touch(self.seat)
        if content.get("type") == "ping":
            return
        await self.actor.command(self, content)
