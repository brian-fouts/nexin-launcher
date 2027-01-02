"""
Hold'em over WebSocket (docs/holdem-architecture.md §3). Connect: /ws/holdem/?ticket=…  The ticket (from the
launcher) decides who you are and whether you play or watch. Every game comes from the launcher lobby's lineup
(docs/matchmaker-spec.md §13): no waiting table and no Start here; the SDK seats only the lineup's players and ends the
session "game abandoned" if none of them connects within 60 s. Client messages: act, sit_in, sit_out, show, chat,
tease, emote, rematch, here, ping. Server messages: hello, state, chat, tease, emote, error, notice, ended, redirect.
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
        await self.actor.connect(self, self.seat)

    async def disconnect(self, code):
        if not self.seat or not self.actor:
            return
        await self.actor.disconnect(self)
        nexin.get().disconnect(self.seat)  # locked roster: the seat stays theirs (Resume)

    async def receive_json(self, content, **kwargs):
        if not self.seat or not self.actor or not isinstance(content, dict):
            return
        nexin.get().touch(self.seat)
        if content.get("type") == "ping":
            # answered at once: the round trip shows next to the framerate (fpsMeter.ts; owner 2026-12-13: ping next to framerate in every game)
            t = content.get("t")
            if isinstance(t, int) and not isinstance(t, bool) and 0 <= t < 2 ** 53:
                await self.send_json({"type": "pong", "t": t})
            return
        nexin.get().acted(self.seat)
        if content.get("type") == "here":  # a click somewhere on the page: somebody is at the table
            await self.actor.flush()
            return
        await self.actor.command(self, content)
