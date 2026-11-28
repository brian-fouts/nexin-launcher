"""
Tower Defense over WebSocket, matchmaker v2. Connect: /ws/tower-defense/?ticket=…&session_id=…
One player per session (the simulation runs in the player's browser); watchers get the shared state read-only.
Player messages: start_wave, place_tower, game_over {wave}, play_again. Server: hello, state, error, redirect.
"""
import json
from urllib.parse import parse_qs

from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer

from nexin_game import MatchmakerError, SeatError

from . import nexin

GROUP_PREFIX = "tower_defense_"
_watchers: dict[str, list] = {}  # session_id -> watcher channel names (for Play again redirects)


def _offthread(fn, *args, **kwargs):
    # Play again makes the matchmaker call back into /internal/sessions, which needs Django's sync thread.
    return sync_to_async(fn, thread_sensitive=False)(*args, **kwargs)


class TowerDefenseConsumer(AsyncWebsocketConsumer):
    seat = None

    def _query(self, key):
        qs = self.scope.get("query_string") or b""
        return (parse_qs(qs.decode() if isinstance(qs, bytes) else qs).get(key) or [""])[0].strip()

    async def _send(self, payload):
        await self.send(text_data=json.dumps(payload))

    async def connect(self):
        await self.accept()
        gs = nexin.get()
        try:
            self.seat = await _offthread(gs.join, self._query("ticket"), self._query("session_id") or None)
        except SeatError as e:
            await self._send({"type": "error", "message": str(e)})
            await self.close(code=4001)
            return
        except MatchmakerError:
            await self._send({"type": "error", "message": "The matchmaker isn't reachable. Try again."})
            await self.close(code=4002)
            return
        sid = self.seat.session_id
        self.group_name = f"{GROUP_PREFIX}{sid}"
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        session = gs.get(sid)
        if self.seat.role == "player" and session.state == "waiting":
            gs.lock_roster(sid)
            gs.mark_started(sid)
        if self.seat.role == "watcher":
            _watchers.setdefault(sid, []).append(self.channel_name)
        await self._send({"type": "hello", "role": self.seat.role, "me": self.seat.name,
                          "player": session.names.get(session.roster[0]) if session.roster else None})
        await self._send({"type": "state", "state": session.data["state"], "result": session.complete_reason})

    async def disconnect(self, _code):
        if not self.seat:
            return
        await self.channel_layer.group_discard(self.group_name, self.channel_name)
        if self.channel_name in _watchers.get(self.seat.session_id, []):
            _watchers[self.seat.session_id].remove(self.channel_name)
        nexin.get().disconnect(self.seat)

    async def receive(self, text_data=None, bytes_data=None):
        if not text_data or not self.seat or self.seat.role != "player":
            return  # watchers are read-only
        try:
            payload = json.loads(text_data)
        except json.JSONDecodeError:
            return
        gs = nexin.get()
        gs.touch(self.seat)
        session = gs.get(self.seat.session_id)
        state = session.data["state"]
        kind = payload.get("type")
        if kind == "ping":
            await self._send({"type": "pong"})
            return
        if kind == "play_again":
            await self._play_again(session)
            return
        if session.state == "complete":
            return
        if kind == "start_wave":
            state["wave"] += 1
            state["enemies"] = [{"id": f"wave-{state['wave']}-enemy-{i}", "progress": 0} for i in range(5)]
        elif kind == "place_tower":
            tower_type = payload.get("towerType", "archer")
            try:
                x, z = float(payload.get("x", 0)), float(payload.get("z", payload.get("y", 0)))
            except (TypeError, ValueError):
                return
            cost = 100 if tower_type == "archer" else 175
            if state["gold"] >= cost:
                state["gold"] -= cost
                state["towers"].append({"id": f"tower-{len(state['towers']) + 1}", "towerType": tower_type,
                                        "x": x, "z": z})
        elif kind == "game_over":
            try:
                wave = max(1, int(payload.get("wave") or state["wave"]))
            except (TypeError, ValueError):
                wave = state["wave"]
            state["lives"] = 0
            await _offthread(gs.complete, session.session_id, f"{self.seat.name} reached wave {wave}")
        else:
            return
        await self.channel_layer.group_send(self.group_name, {"type": "broadcast_state"})

    async def _play_again(self, session):
        if session.state != "complete":
            return
        gs = nexin.get()
        try:
            result = await _offthread(gs.propose_rematch, session.session_id, self.seat,
                                      watchers_allowed=session.watchers_allowed)
        except MatchmakerError as e:
            await self._send({"type": "error", "message": e.detail or "Play again isn't possible right now."})
            return
        await self.channel_layer.group_send(self.group_name, {
            "type": "play_again_ready", "tickets": result.get("tickets") or {},
            "watcher_urls": result.get("watcher_urls") or [],
            "watcher_channels": list(_watchers.get(session.session_id, []))})

    async def play_again_ready(self, event):
        url = None
        if self.seat.role == "player":
            url = event["tickets"].get(self.seat.identity_id)
        elif self.channel_name in event["watcher_channels"]:
            i = event["watcher_channels"].index(self.channel_name)
            url = event["watcher_urls"][i] if i < len(event["watcher_urls"]) else None
        if url:
            await self._send({"type": "redirect", "url": url})

    async def broadcast_state(self, _event):
        session = nexin.get().get(self.seat.session_id)
        if session:
            await self._send({"type": "state", "state": session.data["state"], "result": session.complete_reason})
