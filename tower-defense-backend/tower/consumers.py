"""
Tower Defense over WebSocket, matchmaker v2. Connect: /ws/tower-defense/?ticket=…&session_id=…

The server runs the game (tower/sim.py) at a fixed tick and streams snapshots; the player and up to 10 watchers all
draw the same state (docs/tower-defense-design.md, "Watchers"). Only the player sends commands:
  {"type": "input", "dx", "dz"}            movement direction (WASD), normalized server-side
  {"type": "place", "tower", "x", "z"}     build; if the character is too far it walks there first
  {"type": "upgrade", "id"} / {"type": "sell", "id"}
  {"type": "priority", "id", "priority"}: what the tower shoots first (first/last/closest/furthest/strongest/weakest,
    or "default")
  {"type": "pause", "paused": bool}
  {"type": "start_now"}                    skip the rest of the countdown to the next wave
  {"type": "speed", "speed": 1|2|4}        fast forward (more of the same game steps per tick)
  {"type": "concede"}                      give up: the game ends at once
  {"type": "play_again"}                   after game over
  {"type": "here"}                         a click or key on the page, at most one a minute: the player is there
  {"type": "loaded"}                       the page has loaded the game: a new game's clock starts (sim.paused_by_loading)
Server messages: hello (map + rules, once), snap (every ~100 ms), error (to the sender), redirect (Play again).
If the player disconnects the game pauses until they come back.
"""
import asyncio
import json
import logging
import time
from urllib.parse import parse_qs

from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from channels.layers import get_channel_layer

from nexin_game import MatchmakerError, SeatError

from . import analytics, coach, nexin
from .sim import CommandError

log = logging.getLogger(__name__)
GROUP_PREFIX = "tower_defense_"
_loops: dict[str, asyncio.Task] = {}
_saves: set[asyncio.Task] = set()  # analytics writes in flight (kept so they aren't garbage-collected)


def advance(game, dt: float) -> None:
    """One tick of the loop: `game.speed` ordinary steps of dt (fast forward plays the same game, just sooner)."""
    for _ in range(game.speed):
        game.step(dt)


def _save_play(game, sid: str, session) -> asyncio.Task | None:
    """Analytics, off the game loop: copy now, write in the background (tower/analytics.py). Debug starts aren't
    real play, so they're never saved."""
    if not session.roster or not game.playlog or game.debug:
        return None
    fields = analytics.play_fields(game, sid, session.roster[0])
    task = asyncio.get_running_loop().create_task(_offthread(analytics.save_fields, fields))
    _saves.add(task)
    task.add_done_callback(_saves.discard)
    return task


def _offthread(fn, *args, **kwargs):
    # Play again makes the matchmaker call back into /internal/sessions, which needs Django's sync thread.
    return sync_to_async(fn, thread_sensitive=False)(*args, **kwargs)


def _group(sid: str) -> str:
    return f"{GROUP_PREFIX}{sid}"


def _spectators(session) -> list:
    return sorted(session.data.get("watchers", {}).values(), key=str.lower)


def snapshot(game, session) -> dict:
    """What everyone sees now; `idle`: minutes until the game ends because the player does nothing (nexin.py)."""
    return {**game.snapshot(_spectators(session)), "idle": session.data.get("idle") if game.phase != "over" else None}


def abandon(game) -> None:
    """The session ended because nobody was there or did anything; analytics keeps it as a game walked away from. Here, not
    in sim.py: the tuning tables belong to that file's exact text (tuning.py `signature`)."""
    if game.phase != "over":
        game.phase = "over"
        game.result = f"Nobody was playing: the game ended at {'the endless wave' if game.endless else f'wave {game.level}'}"
        game.events.append(["over", game.result])


async def run_session(sid: str) -> None:
    """Fixed-tick loop for one session: step the game, broadcast snapshots, report game over to the matchmaker."""
    gs, layer = nexin.get(), get_channel_layer()
    session = gs.get(sid)
    if not session:
        return
    game = session.data["game"]
    rate = game.rules["tickRate"]
    every = game.rules["snapshotEvery"]
    dt = 1.0 / rate
    loop = asyncio.get_running_loop()
    next_tick, tick = loop.time(), 0
    saved_level = game.level
    try:
        while True:
            session = gs.get(sid)
            if not session or session.data.get("game") is not game:
                return
            if game.loading_timed_out(time.monotonic()):
                game.loaded()
            if session.state == "complete":  # the matchmaker or the idle rule ended it
                abandon(game)
            advance(game, dt)
            tick += 1
            if game.level != saved_level:  # a wave was cleared: save progress (people often just close the tab)
                saved_level = game.level
                _save_play(game, sid, session)
            over = game.phase == "over"
            if over or tick % (every if not game.paused else every * 3) == 0:
                text = json.dumps(snapshot(game, session), separators=(",", ":"))
                await layer.group_send(_group(sid), {"type": "snap.text", "text": text})
            if over:
                try:  # game-over advice from the rules (tower/coach.py): ~0.1 s, off the loop
                    game.coach = await _offthread(coach.for_game, game, sid)
                except Exception:  # noqa: BLE001 - the canned tips on the screen still work
                    log.exception("coach failed for %s", sid)
                if game.coach:
                    text = json.dumps(snapshot(game, session), separators=(",", ":"))
                    await layer.group_send(_group(sid), {"type": "snap.text", "text": text})
                save = _save_play(game, sid, session)
                if save:
                    await save
                await _offthread(gs.complete, sid, game.result)
                return
            next_tick += dt
            delay = next_tick - loop.time()
            if delay < -1.0:  # fell far behind (debugger, overload): don't try to catch up
                next_tick = loop.time()
                delay = 0
            await asyncio.sleep(max(0.0, delay))
    except asyncio.CancelledError:
        raise
    except Exception:
        log.exception("tower defense loop for %s crashed", sid)
    finally:
        _loops.pop(sid, None)


def full_snapshot(game, spectators: list) -> dict:
    """The whole state for one socket that just joined (a rejoin after a reload or a closed tab: docs/tech/rejoin.md
    item 5, P4), without taking the pending one-shot events from the next broadcast; those still go to everyone."""
    pending, game.events = game.events, []
    try:
        snap = game.snapshot(spectators)
    finally:
        game.events = pending
    snap["events"] = []
    return snap


def ensure_loop(sid: str) -> None:
    task = _loops.get(sid)
    if task is None or task.done():
        _loops[sid] = asyncio.get_running_loop().create_task(run_session(sid))


class TowerDefenseConsumer(AsyncWebsocketConsumer):
    seat = None

    def _query(self, key):
        qs = self.scope.get("query_string") or b""
        return (parse_qs(qs.decode() if isinstance(qs, bytes) else qs).get(key) or [""])[0].strip()

    async def _pong(self, msg):
        """{type: "ping", t} -> {type: "pong", t} at once: the round trip shows next to the framerate (fpsMeter.ts; owner 2026-12-13: ping next to framerate in every game)."""
        if isinstance(msg, str):
            try:
                msg = json.loads(msg)
            except json.JSONDecodeError:
                return
        if not isinstance(msg, dict) or msg.get("type") != "ping":
            return
        t = msg.get("t")
        await self._send({"type": "pong", "t": t} if isinstance(t, int) and not isinstance(t, bool) and 0 <= t < 2 ** 53 else {"type": "pong"})

    async def _send(self, payload):
        await self.send(text_data=json.dumps(payload, separators=(",", ":")))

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
        self.group_name = _group(sid)
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        session = gs.get(sid)
        game = session.data["game"]
        if self.seat.role == "player":
            if session.state == "waiting":
                gs.lock_roster(sid)
                gs.mark_started(sid)
                game.hold_for_loading(time.monotonic())  # nothing moves until the page has loaded the game
            game.player_name = self.seat.name
            game.paused_by_disconnect = False
        else:
            session.data.setdefault("watchers", {})[self.channel_name] = self.seat.name
            session.data.setdefault("watcher_seats", {})[self.channel_name] = self.seat  # Play again keeps their names
        player = session.names.get(session.roster[0]) if session.roster else None
        await self._send({"type": "hello", "role": self.seat.role, "me": self.seat.name, "player": player,
                          "map": game.map, "config": game.cfg})
        # the full state at once, outside the tick loop (rejoin P4): a rejoining player sees their towers, gold and wave
        # straight away, unpaused
        await self._send(full_snapshot(game, _spectators(session)))
        if session.state != "complete":
            ensure_loop(sid)

    async def disconnect(self, _code):
        if not self.seat:
            return
        await self.channel_layer.group_discard(self.group_name, self.channel_name)
        gs = nexin.get()
        gs.disconnect(self.seat)
        session = gs.get(self.seat.session_id)
        if not session:
            return
        session.data.get("watchers", {}).pop(self.channel_name, None)
        session.data.get("watcher_seats", {}).pop(self.channel_name, None)
        if self.seat.role == "player" and not session.connected_players():
            game = session.data["game"]
            game.paused_by_disconnect = True
            game.set_input(0, 0)
            _save_play(game, self.seat.session_id, session)  # they may not come back

    async def receive(self, text_data=None, bytes_data=None):
        if not text_data or not self.seat:
            return
        if self.seat.role != "player":
            await self._pong(text_data)  # watchers are read-only, but see their ping too
            return
        try:
            msg = json.loads(text_data)
        except json.JSONDecodeError:
            return
        if not isinstance(msg, dict):
            return
        gs = nexin.get()
        gs.touch(self.seat)
        if msg.get("type") not in ("ping", "loaded"):  # the page sends those by itself
            await _offthread(gs.acted, self.seat)
        session = gs.get(self.seat.session_id)
        if not session:
            if msg.get("type") == "play_again":
                await self._send({"type": "error", "message": "This game is too old to replay. Start a new one.",
                                  "relaunch": True})
            return
        game = session.data["game"]
        kind = msg.get("type")
        try:
            if kind == "input":
                game.set_input(float(msg.get("dx") or 0), float(msg.get("dz") or 0))
            elif kind == "place":
                game.place(str(msg.get("tower")), float(msg["x"]), float(msg["z"]))
            elif kind == "upgrade":
                game.upgrade(int(msg["id"]))
            elif kind == "sell":
                game.sell(int(msg["id"]))
            elif kind == "priority":
                game.set_priority(int(msg["id"]), msg.get("priority"))
            elif kind == "pause":
                game.set_paused(bool(msg.get("paused")))
            elif kind == "start_now":
                game.start_now()
            elif kind == "speed":
                game.set_speed(int(msg["speed"]))
            elif kind == "concede":
                game.concede()
            elif kind == "loaded":
                if game.paused_by_loading:
                    game.loaded()
            elif kind == "play_again":
                await self._play_again(session)
            elif kind == "ping":
                await self._pong(msg)
        except CommandError as e:
            await self._send({"type": "error", "message": str(e)})
        except (KeyError, TypeError, ValueError):
            await self._send({"type": "error", "message": "Bad command."})

    async def _play_again(self, session):
        if session.state != "complete":
            await self._send({"type": "error", "message": "The game isn't over yet."})
            return
        gs = nexin.get()
        channels = [c for c in session.data.get("watchers", {}) if c in session.data.get("watcher_seats", {})]
        try:
            result = await _offthread(gs.propose_rematch, session.session_id, self.seat, settings=session.settings,
                                      watchers_allowed=session.watchers_allowed,
                                      watchers=[session.data["watcher_seats"][c] for c in channels])
        except MatchmakerError as e:
            await self._send({"type": "error", "message": e.detail or "Play again isn't possible right now.",
                              "relaunch": True})
            return
        await self.channel_layer.group_send(self.group_name, {
            "type": "play_again_ready", "tickets": result.get("tickets") or {},
            "watcher_urls": result.get("watcher_urls") or [],
            "watcher_channels": channels})

    async def play_again_ready(self, event):
        url = None
        if self.seat.role == "player":
            url = event["tickets"].get(self.seat.identity_id)
        elif self.channel_name in event["watcher_channels"]:
            i = event["watcher_channels"].index(self.channel_name)
            url = event["watcher_urls"][i] if i < len(event["watcher_urls"]) else None
        if url:
            await self._send({"type": "redirect", "url": url})

    async def snap_text(self, event):
        await self.send(text_data=event["text"])
