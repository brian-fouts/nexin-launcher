"""WebSocket entry: /ws/arcade/<slug>/?ticket=…&session_id=…  The ticket (from the launcher) says who you are and
whether you play or watch; the Room does the rest."""
import asyncio
import logging
from urllib.parse import parse_qs

from channels.generic.websocket import AsyncJsonWebsocketConsumer

from nexin_game import MatchmakerError, SeatError

from . import catalog, nexin
from .room import get_room

log = logging.getLogger(__name__)


class ArcadeConsumer(AsyncJsonWebsocketConsumer):
    seat = None
    room = None
    server = None

    def _query(self, key: str) -> str:
        qs = self.scope.get("query_string") or b""
        return (parse_qs(qs.decode() if isinstance(qs, bytes) else qs).get(key) or [""])[0].strip()

    async def _fatal(self, message, code):
        await self.send_json({"type": "error", "message": message, "fatal": True})
        await self.close(code=code)

    async def connect(self):
        await self.accept()
        slug = self.scope["url_route"]["kwargs"]["slug"]
        spec = catalog.GAMES.get(slug)
        self.server = nexin.server(slug)
        if spec is None or self.server is None:
            return await self._fatal("This game isn't available.", 4004)
        try:
            self.seat = await asyncio.to_thread(self.server.join, self._query("ticket"),
                                                self._query("session_id") or None)
        except SeatError as e:
            return await self._fatal(str(e), 4001)
        except MatchmakerError:
            return await self._fatal("The matchmaker isn't reachable. Try again.", 4002)
        session = self.server.get(self.seat.session_id)
        if not session:
            return await self._fatal("This game is gone.", 4003)
        self.room = get_room(spec, session, self.server)
        await self.room.connect(self, self.seat)

    async def disconnect(self, code):
        if not self.seat or not self.room:
            return
        await self.room.disconnect(self)
        self.server.disconnect(self.seat)

    async def receive_json(self, content, **kwargs):
        if not self.seat or not self.room or not isinstance(content, dict):
            return
        self.server.touch(self.seat)
        if content.get("type") == "ping":
            return
        await self.room.command(self, content)
