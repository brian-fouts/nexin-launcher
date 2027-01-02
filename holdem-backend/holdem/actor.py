"""One asyncio "table actor" per game: feeds the Game its commands and the clock, sends every connection its own
view, and does the slow things (matchmaker calls, hand history) off the event loop. Everything runs on daphne's one
event loop, and Game methods never await, so no locks are needed."""
import asyncio
import logging
import time

from . import history, nexin
from .engine.errors import IllegalAction
from .game import Game, GameError
from .views import view_for

log = logging.getLogger(__name__)
ACTORS: dict = {}
PROTOCOL = 1
IDLE_STOP_SECONDS = 600  # an ended game with nobody connected stops its actor after this


def get_actor(session) -> "TableActor":
    a = ACTORS.get(session.session_id)
    if a is None:
        a = ACTORS[session.session_id] = TableActor(session)
        a.start()
    return a


class TableActor:
    def __init__(self, session, clock=time.time, server=None):
        self.session = session
        self.game: Game = session.data["game"]
        self.clock = clock
        self.server = server  # nexin GameServer; None = nexin.get()
        self.sockets: dict = {}  # conn id -> consumer
        self.seq = 0
        self.log_sent = 0
        self.completed = False
        self._wake = asyncio.Event()
        self._task = None
        self._background: set = set()

    @property
    def gs(self):
        return self.server or nexin.get()

    def start(self):
        self._task = asyncio.get_running_loop().create_task(self._run())

    def _later(self, fn, *args):
        """A blocking call (matchmaker HTTP, database) in a worker thread; failures are logged."""
        async def go():
            try:
                await asyncio.to_thread(fn, *args)
            except Exception as e:  # best effort
                log.warning("%s failed: %s", getattr(fn, "__name__", fn), e)
        task = asyncio.get_running_loop().create_task(go())
        self._background.add(task)
        task.add_done_callback(self._background.discard)

    def saving(self) -> bool:
        return bool(self._background)

    def owes_result(self) -> bool:
        return self.game.result is not None and not self.completed

    async def _run(self):
        idle_since = None
        while True:
            wait = self.game.next_wake(self.clock())
            self._wake.clear()
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=60 if wait is None else wait + 0.01)
            except asyncio.TimeoutError:
                pass
            try:
                self.game.tick(self.clock())
                await self.flush()
            except Exception:  # never let one bad tick kill the table
                log.exception("tick failed in %s", self.session.session_id)
            if self.game.state == "ended" and not self.sockets:
                idle_since = idle_since or self.clock()
                if self.clock() - idle_since > IDLE_STOP_SECONDS:
                    ACTORS.pop(self.session.session_id, None)
                    return
            else:
                idle_since = None

    # ------------------------------------------------------------------ connections
    async def connect(self, consumer, seat) -> str:
        g = self.game
        role = g.connect(consumer.channel_name, seat.identity_id, seat.name, seat.role, self.clock())
        self.sockets[consumer.channel_name] = consumer
        await consumer.send_json({
            "type": "hello", "protocol": PROTOCOL, "role": role, "identity": seat.identity_id, "name": seat.name,
            "host": g.host_id, "settings": g.opts.public(), "schedule": g.schedule, "menus": g.menus(),
            "log": g.log.lines[-500:], "chat": g.chat.recent(), "now": self.clock()})
        if role != seat.role:
            await consumer.send_json({"type": "notice", "message": "You're not at this table: you're watching."})
        self._wake.set()
        await self.flush()
        return role

    async def disconnect(self, consumer) -> None:
        self.sockets.pop(consumer.channel_name, None)
        self.game.disconnect(consumer.channel_name, self.clock())
        await self.flush()

    async def command(self, consumer, msg: dict):
        kind = msg.get("type") if isinstance(msg, dict) else None
        try:
            if kind == "rematch":
                await self._rematch(consumer)
            else:
                self.game.command(consumer.channel_name, msg, self.clock())
        except (GameError, IllegalAction) as e:
            await consumer.send_json({"type": "error", "message": str(e)})
        self._wake.set()
        await self.flush()

    # ------------------------------------------------------------------ output
    async def flush(self):
        g = self.game
        now = self.clock()
        sid = self.session.session_id
        if g.just_started:
            g.just_started = False
            self.gs.lock_roster(sid)
            self.gs.mark_started(sid)
            self._later(history.game_started, sid, g.opts.public(), now)
        while g.records:
            self._later(history.save_hand, sid, g.records.pop(0))
        if g.result and not self.completed:
            self.completed = True
            self._later(self.gs.complete, sid, g.result["reason"])
            self._later(history.game_ended, sid, g.result["places"], now)
        direct = g.take_direct()
        events = g.take_events()
        new_log = g.log.since(self.log_sent)
        if new_log:
            self.log_sent = new_log[-1]["n"]
        out = []
        if g.dirty or events or new_log:
            g.dirty = False
            self.seq += 1
            for cid, consumer in list(self.sockets.items()):
                conn = g.conns.get(cid)
                if not conn:
                    continue
                view = view_for(g, conn)
                view["now"] = now
                out.append((consumer, {"type": "state", "seq": self.seq, "view": view, "events": events,
                                       "log": new_log}))
        for target, msg in direct:
            for cid, consumer in list(self.sockets.items()):
                if target is None or target == cid:
                    out.append((consumer, msg))
        for consumer, msg in out:
            try:
                await consumer.send_json(msg)
            except Exception as e:  # a closed socket; its disconnect comes separately
                log.info("send failed: %s", e)

    # ------------------------------------------------------------------ rematch
    async def _rematch(self, consumer):
        g = self.game
        seat = consumer.seat
        if g.state != "ended" or seat.role != "player":
            raise GameError("A rematch can start when the game is over.")
        if seat.identity_id not in g.players:
            raise GameError("Only players of this game can start a rematch.")
        offer = g.rematch
        if offer is None:
            watchers = [(cid, c.seat) for cid, c in self.sockets.items() if getattr(c, "seat", None)
                        and g.conns.get(cid) and g.conns[cid].role == "watcher"]
            res = await asyncio.to_thread(self.gs.propose_rematch, self.session.session_id, seat,
                                          dict(self.session.settings), self.session.watchers_allowed,
                                          [s for _, s in watchers])
            if res.get("tickets"):  # the matchmaker launched it at once (old lineup): everyone here goes now
                await self._send_rematch(res, [cid for cid, _ in watchers])
                return
            if res.get("lobby_url"):  # the rematch fills in the launcher lobby: the proposer waits there (spec §13)
                await consumer.send_json({"type": "redirect", "url": res["lobby_url"]})
            g.rematch = {"offer_id": res["offer_id"], "from": seat.name, "from_id": seat.identity_id,
                         "expires_at": res["expires_at"], "accepted": [seat.identity_id],
                         "accepted_names": [seat.name], "watcher_conns": [cid for cid, _ in watchers]}
            g.dirty = True
            return
        if seat.identity_id in offer["accepted"]:
            return
        res = await asyncio.to_thread(self.gs.accept_rematch, offer["offer_id"], seat)
        offer["accepted"].append(seat.identity_id)
        offer["accepted_names"].append(seat.name)
        g.dirty = True
        if res.get("waiting"):
            if res.get("lobby_url"):  # others still to accept: wait in the rematch's launcher lobby
                await consumer.send_json({"type": "redirect", "url": res["lobby_url"]})
            return
        await self._send_rematch(res, offer["watcher_conns"])  # everyone accepted: the new game at once

    async def _send_rematch(self, res: dict, watcher_conns: list):
        """Each player here gets their own ticket URL, each watcher theirs (by connection, in proposal order)."""
        tickets = res.get("tickets") or {}
        wurls = res.get("watcher_urls") or []
        for cid, c in list(self.sockets.items()):
            url = tickets.get(getattr(c.seat, "identity_id", None)) if c.seat.role == "player" else None
            if url is None and cid in watcher_conns:
                i = watcher_conns.index(cid)
                url = wurls[i] if i < len(wurls) else None
            if url:
                await c.send_json({"type": "redirect", "url": url})
