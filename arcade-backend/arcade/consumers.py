"""WebSocket entry: /ws/arcade/<slug>/?ticket=…&session_id=…  The ticket (from the launcher) says who you are and
whether you play or watch; the Room does the rest."""
import asyncio
import json
import logging
from urllib.parse import parse_qs

from channels.generic.websocket import AsyncJsonWebsocketConsumer

from nexin_game import MatchmakerError, SeatError

from . import catalog, nexin, ratelimit
from .room import get_room

log = logging.getLogger(__name__)


class ArcadeConsumer(AsyncJsonWebsocketConsumer):
    seat = None
    room = None
    server = None
    limiter = None

    @classmethod
    async def encode_json(cls, content):
        """Without the spaces `json.dumps` puts after every comma and colon (docs/tech/of-fire-and-fang.md N1b)."""
        return json.dumps(content, separators=(",", ":"))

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

    async def receive(self, text_data=None, bytes_data=None, **kwargs):
        """Rate and size cap before anything is decoded (tech X1: 30 msg/s, burst 60, 4 KB; excess dropped, sustained
        abuse closes with 4008). See ratelimit.py."""
        if self.limiter is None:
            self.limiter = ratelimit.InputLimiter()
        data = text_data if text_data is not None else bytes_data
        size = len(data.encode() if isinstance(data, str) else data or b"")
        verdict = self.limiter.check(size)
        if verdict == ratelimit.CLOSE:
            log.warning("closing a connection that keeps flooding (%s)", getattr(self.seat, "identity_id", "?"))
            await self.close(code=ratelimit.CLOSE_CODE)
            return
        if verdict == ratelimit.DROP or not text_data:
            return
        try:
            content = await self.decode_json(text_data)
        except (ValueError, RecursionError):  # RecursionError: thousands of brackets
            return
        await self.receive_json(content, **kwargs)

    async def receive_json(self, content, **kwargs):
        if not self.seat or not self.room or not isinstance(content, dict):
            return
        self.server.touch(self.seat)
        if content.get("type") == "ping":
            # answered at once, outside the game clock, so the client can show its round trip (netMeter.ts)
            t = content.get("t")
            if isinstance(t, int) and not isinstance(t, bool) and 0 <= t < 2 ** 53:
                await self.send_json({"type": "pong", "t": t})
            return
        if content.get("type") in ("here", "rematch"):  # a click or key on the page (`input` may come by itself: held aim)
            self.server.acted(self.seat)
        await self.room.command(self, content)
