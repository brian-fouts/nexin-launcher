"""One asyncio Room per session: the game clock and the sockets. Everything runs on daphne's one event loop and Game
methods never await, so no locks are needed. Matchmaker calls go to threads.

No lobby here (owner 2026-12-13: "every game that has a multiplayer aspect will be resolved in the lobby"): seats, bots
and inviting all happen in the launcher lobby (docs/matchmaker-spec.md §13), which launches the session with its
lineup. The Room builds the game from that lineup at once and shows "Starting..." until every rostered human has
connected (at most STARTING_SECONDS), then "Loading...": the game is built and sent, its clock frozen, until every
connected player's browser says it has loaded the game (`loaded`; at most LOADING_SECONDS), then plays (owner
2026-12-20: "no one starts until everyone has finished loading", every game). Non-roster-locked games (the co-op mazes, Bounty Hunters) open the
same lobby (feedback 2026-12-17 step 3) and still take players mid-game, up to their seats; launched by an older
matchmaker without a lineup they play as soon as the first player arrives.

Protocol (JSON over /ws/arcade/<slug>/?ticket=…&session_id=…)
  client -> server: input {...game specific...} | loaded | rematch | ping
  server -> client: hello {you, game, name} | state {phase, room, g, fx} | error {message, fatal}
                    | redirect {url}
  phase: starting | loading | playing | ended

Player ids: browsers never see identity ids. Each human gets a per-room ordinal ("p1", "p2", ...: Room.ords) and the
game only ever knows that ordinal, so `you.id`, room players, game views and effects all carry ordinals. Identity ids
stay on this side (sockets, lineup, rematch tickets).
"""
import asyncio
import json
import logging
import random
import time

from nexin_game.server import layout_for

from . import catalog, metrics

log = logging.getLogger(__name__)
match_log = logging.getLogger("arcade.matchlog")
ROOMS: dict = {}
ABANDON_SECONDS = 90  # a started game with no human connected for this long ends as "game abandoned"
STARTING_SECONDS = 10.0  # "Starting..." waits at most this long for the lineup's humans, then plays (CTO F3)
LOADING_SECONDS = 60.0  # "Loading..." waits at most this long for slow browsers, then plays (a stuck one can't hold all)
NO_SHOW_SECONDS = 60.0  # nobody of the lineup came: "game abandoned" and the room stops (CTO F3; SDK NO_SHOW_TIMEOUT)
STOP_AFTER_END_SECONDS = 900
ABANDONED = "game abandoned"


def get_room(spec: catalog.GameSpec, session, server) -> "Room":
    r = ROOMS.get(session.session_id)
    if r is None:
        r = ROOMS[session.session_id] = Room(spec, session, server)
        r.start()
    return r


class Room:
    def __init__(self, spec, session, server, clock=time.monotonic, rng=None, load_gate=True):
        self.spec = spec
        self.session = session
        self.server = server  # nexin GameServer
        self.clock = clock
        self.rng = rng or random.Random()
        self.sockets: dict = {}  # consumer -> seat
        self.ords: dict = {}  # identity_id -> per-room ordinal "p1", "p2"...: the only player id the game and browsers see
        self.order: list = []  # human player ids (ordinals) in arrival (lineup: seat) order
        self.names: dict = {}
        self.ever: set = set()  # humans who have connected at least once (lineup no-shows are the rest)
        self.watched = False  # a bot-only lineup ("Watch bots"): its creator has come to watch
        self.phase = "starting"  # starting | loading | playing | ended
        self.load_gate = load_gate  # False: play as soon as the game is built (unit tests of game rules only)
        self.dropped: set = set()  # sockets a message of which raised an error: logged once each
        self.loaded: set = set()  # sockets whose browser has loaded the game (Loading...)
        self.loading_since = None
        self.result = None
        self.rematch = None
        self.completed = False
        self.halted = False  # the room stops its loop (a no-show "game abandoned": no session keeps ticking, F3)
        self.dirty = True
        self.idle = None  # minutes until the match ends because nobody does anything (nexin._on_idle)
        self.created = clock()
        self.empty_since = None
        self.ended_at = None
        # consumer -> version of the game's static data (map, catalog) it already has; a game that changes it (a new
        # level) bumps `static_version` and everyone gets it again
        self.static_sent: dict = {}
        self.static_at: dict = {}  # consumer -> clock of its last static (STATIC_MIN_S)
        self.static_has: dict = {}  # consumer -> what it got of it: a game with `static_since` leaves that out next time
        # consumer -> ((game, viewer), version) of the part of the view a game sends only when it changed (Castle
        # Squabble's building list, U5): a game with `view_since` gets the version back; a new socket gets it all
        self.view_sent: dict = {}
        # consumer -> the room block it last got. While playing, an unchanged block is left out of the state message
        # (Chonk Sticks tech C3: 0.4 KB a tick at 5v5); the client keeps the last one (main.ts keptRoom).
        self.room_sent: dict = {}
        # a game with STAGGERED (Nexin Siege): socket -> [its share of the steps, the game's record of what it has]
        self.viewers: dict = {}
        self._task = None
        self._background: set = set()
        # the launcher lobby's lineup: [{team, seat, identity_id, name} | {team, seat, bot: true}] (SDK Session.lineup)
        self.lineup = list(getattr(session, "lineup", None) or [])
        self.game = spec.game_class()(session.settings or {}, self.rng)
        self.bot_timer = metrics.BotTimer(self.game)  # before seating: bots added from here on are timed too
        if self.lineup:
            self._seat_lineup()

    # ------------------------------------------------------------------ plumbing
    def start(self):
        self._task = asyncio.get_running_loop().create_task(self._run())

    def stop(self):
        if self._task and self._task is not asyncio.current_task():
            self._task.cancel()
        ROOMS.pop(self.session.session_id, None)

    def _later(self, fn, *args):
        async def go():
            try:
                return await asyncio.to_thread(fn, *args)
            except Exception as e:  # best effort
                log.warning("%s failed: %s", getattr(fn, "__name__", fn), e)
        task = asyncio.get_running_loop().create_task(go())
        self._background.add(task)
        task.add_done_callback(self._background.discard)

    def humans_connected(self) -> list:
        """Ordinals of the seated humans with a socket open."""
        return [self.ords[s.identity_id] for s in self.sockets.values()
                if s.role == "player" and s.identity_id in self.ords]

    def _ordinal(self, identity_id) -> str:
        """This identity's ordinal in this room, assigned on first use (lineup order, then drop-ins)."""
        p = self.ords.get(identity_id)
        if p is None:
            p = self.ords[identity_id] = f"p{len(self.ords) + 1}"
        return p

    # ------------------------------------------------------------------ building the game
    def _teams(self) -> int:
        """Teams in the launcher lobby's layout for these settings (1 = a plain list: the game places people)."""
        layout = layout_for(self.spec.lobby, self.spec.layout_by_setting, self.session.settings or {},
                            self.spec.players[1])
        return len(layout["teams"]) if layout else 1

    def _seat_lineup(self):
        """The lobby's lineup, seat by seat: humans on their seat's team (not connected yet), bots on theirs. Seats come
        only from the lineup, never from ticket data (CTO T3)."""
        teams = self._teams() > 1 and hasattr(self.game, "seat")
        for e in sorted(self.lineup, key=lambda e: (e["team"], e["seat"])):
            t = e["team"]
            if e.get("bot"):
                self.game.add_bot(t) if teams else self.game.add_bot()
                continue
            pid, name = self._ordinal(e["identity_id"]), e["name"]
            self.game.seat(pid, name, t) if teams else self.game.add_player(pid, name)
            self.names[pid] = name
            self.order.append(pid)
            self.game.set_connected(pid, False)

    def _open_bots(self) -> int:
        """Non-roster-locked games: the create form's bots (Bounty Hunters), within the game's cap."""
        default = next((f.get("default", 0) for f in self.spec.schema if f["key"] == "bots"), 0)
        try:
            n = int((self.session.settings or {}).get("bots", default) or 0)
        except (TypeError, ValueError):
            n = 0
        return max(0, min(n, getattr(self.game, "MAX_BOTS", 7)))

    def _play(self):
        """Starting -> loading (-> playing once everyone has loaded: _go). A lineup
        seat whose player hasn't come stays theirs, disconnected and unplayed: a bot never plays for a person (owner's
        hard rule, 2026-12-25)."""
        if not self.lineup:
            for _ in range(self._open_bots()):
                self.game.add_bot()
        self.game.begin()
        if self.unlocked():  # J7: a lobby player who hasn't come holds no place in the room's list
            here = set(self.humans_connected())
            self.order = [p for p in self.order if p in here]
        self.phase = "loading"
        self.loading_since = self.clock()
        self.dirty = True
        self.view_sent.clear()
        if not self.lineup:  # a lineup session is born in progress (SDK handle_control)
            self._later(self.server.mark_started, self.session.session_id)
        if not self.load_gate or self._all_loaded():
            self._go()

    def _go(self):
        """Loading -> playing: the game clock runs."""
        self.phase = "playing"
        self.dirty = True

    def _still_loading(self) -> list:
        """Ordinals of the connected players whose browser hasn't loaded the game yet (any of their sockets will do)."""
        done = {self.ords.get(s.identity_id) for c, s in self.sockets.items() if c in self.loaded and s.role == "player"}
        return [p for p in dict.fromkeys(self.humans_connected()) if p not in done]

    def _all_loaded(self) -> bool:
        """Everyone connected has loaded. A bot-only lineup waits for a watcher to load; with nobody here it waits."""
        if self.watch_bots():
            return any(c in self.loaded for c, s in self.sockets.items() if s.role == "watcher")
        return bool(self.humans_connected()) and not self._still_loading()

    def drop_ins(self) -> bool:
        """Players not in the lineup may join mid-game: every non-roster-locked game (with or without a lineup), and
        any game launched without one (the pre-lobby flow)."""
        return not self.lineup or not self.spec.roster_locked

    def unlocked(self) -> bool:
        """People come and go all match and a leaver's place frees up (GameSpec.roster; Nexin Nebula)."""
        return self.spec.roster == "unlocked"

    def watch_bots(self) -> bool:
        """A lineup of bots only (the lobby's "Watch bots", Castle balance round 2): a watcher stands in for the humans
        who must come (F3: still no bot match ticks with nobody there)."""
        return bool(self.lineup) and not self.order and all(e.get("bot") for e in self.lineup)

    def _ready(self) -> bool:
        """Everyone of the lineup is here, or STARTING_SECONDS passed and someone is (no bot-only match: F3). A bot-only
        lineup starts when its watcher is here."""
        if self.watch_bots():
            return any(s.role == "watcher" for s in self.sockets.values())
        here = set(self.humans_connected())
        if not here:
            return False
        return set(self.order) <= here or self.clock() - self.created >= STARTING_SECONDS

    # ------------------------------------------------------------------ connections
    async def connect(self, consumer, seat):
        self.sockets[consumer] = seat
        role = seat.role
        pid = ""
        if role == "player":
            pid = self.ords.get(seat.identity_id) or f"p{len(self.ords) + 1}"
            if pid in self.game.names:
                self.game.set_connected(pid, True)
            elif self.drop_ins() and self.game.add_player(pid, seat.name):  # drop in (non-roster-locked)
                self.ords[seat.identity_id] = pid
                if pid not in self.order:
                    self.order.append(pid)
                self.game.set_connected(pid, True)
            else:
                role, pid = "watcher", ""
            if role == "player":
                if self.unlocked() and pid not in self.order:  # they left and came back (J7)
                    self.order.append(pid)
                self.names.setdefault(pid, seat.name)
                self.ever.add(pid)
                if self.phase == "starting" and self._ready():
                    self._play()
        elif self.watch_bots():
            self.watched = True
            if self.phase == "starting" and self._ready():
                self._play()
        if role == "player" and self.game.ONE_PAGE:
            await self._retire(consumer, seat)
        self.dirty = True
        await consumer.send_json({"type": "hello", "game": self.spec.slug, "name": self.spec.name,
                                  "you": {"id": pid, "name": seat.name, "role": role}})
        if self.game.STAGGERED:
            room = self.room_view()
            await self._send_text(consumer, room, json.dumps(room, separators=(",", ":")))
        else:
            await self._send(consumer)
        return role

    async def _retire(self, consumer, seat):
        """The same player opened the game again: their older pages end, and say why."""
        for old in [c for c, s in self.sockets.items() if c is not consumer and s.role == "player" and s.identity_id == seat.identity_id]:
            await self.disconnect(old)
            try:
                await old.send_json({"type": "replaced"})
                await old.close()
            except Exception as e:  # closed meanwhile
                log.info("send failed: %s", e)

    async def disconnect(self, consumer):
        seat = self.sockets.pop(consumer, None)
        self.static_sent.pop(consumer, None)
        self.static_at.pop(consumer, None)
        self.static_has.pop(consumer, None)
        self.view_sent.pop(consumer, None)
        self.room_sent.pop(consumer, None)
        self.viewers.pop(consumer, None)
        self.loaded.discard(consumer)
        self.dropped.discard(consumer)
        if not seat:
            return
        pid = self.ords.get(seat.identity_id)
        if seat.role == "player" and pid not in self.humans_connected() and pid in self.game.names:
            self.game.set_connected(pid, False)
            # J7: `order` never outgrows the seats, however many people take turns. After the end it stays, for the
            # results and the rematch
            if self.unlocked() and self.phase in ("loading", "playing") and pid in self.order:
                self.order.remove(pid)
        self.dirty = True

    def closed_by_matchmaker(self, reason):
        """The session ended without the game deciding (SDK on_close: the matchmaker's 15-min rule, or nobody of the
        lineup came). May run on the SDK's heartbeat thread: only flags here; the loop stops itself (F3)."""
        if self.phase != "ended":
            self.phase, self.result, self.completed = "ended", reason, True
            self.ended_at = self.clock()
            self.dirty = True
        if reason == ABANDONED:
            self.halted = True

    # ------------------------------------------------------------------ commands
    async def command(self, consumer, msg: dict):
        seat = self.sockets.get(consumer)
        if not seat:
            return
        kind = msg.get("type")
        me = self.ords.get(seat.identity_id)
        if kind == "loaded":
            if consumer not in self.loaded:
                self.loaded.add(consumer)
                self.dirty = True
                if self.phase == "loading" and self._all_loaded():
                    self._go()
        elif kind == "input":
            if "c" in msg and consumer in self.viewers:  # the last update this page got
                self.viewers[consumer][1].confirm(msg["c"])
            # while loading only a game's data requests pass (LOADING_ACTS, e.g. Chonk's item catalog: verifier
            # 2026-12-20, a catalog asked for during loading was dropped and the shop stayed "Loading"); moves wait, but for
            # a game that takes held keys then (LOADING_KEYS)
            ok = self.phase == "playing" or (self.phase == "loading" and (
                msg.get("act") in self.game.LOADING_ACTS or self.game.LOADING_KEYS and "act" not in msg))
            if ok and seat.role == "player" and me in self.game.names:
                try:
                    self.game.command(me, msg)
                except Exception:  # an error here would end the connection without its `disconnect`: only this message is lost
                    metrics.DROPPED.labels(self.spec.slug).inc()
                    if consumer not in self.dropped:
                        self.dropped.add(consumer)
                        log.exception("dropped a message (%s)", self.spec.slug)
        elif kind == "rematch":
            await self._rematch(consumer, seat)

    # ------------------------------------------------------------------ rematch (SDK; see holdem actor)
    async def _rematch(self, consumer, seat):
        if self.phase != "ended" or seat.role != "player":
            return await self._error(consumer, "A rematch can start when the game is over.")
        offer = self.rematch
        try:
            if offer is None:
                watchers = [s for s in self.sockets.values() if s.role == "watcher"]
                res = await asyncio.to_thread(self.server.propose_rematch, self.session.session_id, seat,
                                              dict(self.session.settings), self.session.watchers_allowed, watchers)
                self.rematch = {"offer_id": res.get("offer_id"), "from": seat.name, "accepted": [seat.identity_id],
                                "names": [seat.name]}
                await self._follow(res, seat)
                self.dirty = True
                return
            if seat.identity_id in offer["accepted"]:
                return
            res = await asyncio.to_thread(self.server.accept_rematch, offer["offer_id"], seat)
        except Exception as e:
            log.warning("rematch failed: %s", e)
            return await self._error(consumer, "Couldn't start a rematch. Try again from the launcher.")
        offer["accepted"].append(seat.identity_id)
        offer["names"].append(seat.name)
        self.dirty = True
        await self._follow(res, seat)

    async def _follow(self, res, seat):
        """Where a rematch answer sends people (spec §13 Rematch): the new session's tickets when it launched at once
        (one human, everyone accepted, Play again, or a non-roster-locked game), else the launcher lobby it fills in
        (`lobby_url`), for this player only: the others go when they accept."""
        if res.get("tickets") or res.get("session_id"):
            await self._redirect(res)
        elif res.get("lobby_url"):
            await self._send_to(seat.identity_id, res["lobby_url"])

    async def _send_to(self, pid, url):
        for consumer, s in list(self.sockets.items()):
            if s.role == "player" and s.identity_id == pid:
                try:
                    await consumer.send_json({"type": "redirect", "url": url})
                except Exception:
                    pass

    async def _error(self, consumer, message):
        await consumer.send_json({"type": "error", "message": message})

    async def _redirect(self, res):
        tickets = res.get("tickets") or {}
        wurls = list(res.get("watcher_urls") or [])
        for consumer, seat in list(self.sockets.items()):
            url = tickets.get(seat.identity_id) if seat.role == "player" else (wurls.pop(0) if wurls else None)
            if url:
                try:
                    await consumer.send_json({"type": "redirect", "url": url})
                except Exception:
                    pass

    # ------------------------------------------------------------------ the clock
    def room_view(self) -> dict:
        """Who is here and how it ended: the players (lineup or drop-ins), watchers, the rematch offer, the result and
        the game's own end-of-game stats. No seats, host or bots to manage: that was the launcher lobby."""
        connected = set(self.humans_connected())
        loading = set(self._still_loading()) if self.phase == "loading" else set()
        return {"players": [{"id": p, "name": self.names.get(p, "Player"), "connected": p in connected,
                             **({"loading": True} if p in loading else {})} for p in self.order],
                "watchers": sorted(s.name for s in self.sockets.values() if s.role == "watcher"),
                "rematch": self.rematch and {"from": self.rematch["from"], "names": self.rematch["names"]},
                "result": self.result, **({} if self.idle is None else {"idle": self.idle}),
                # a game's own end-of-game stats (Castle Squabble: winners, losers, damage...), when it has them
                "summary": self.phase == "ended" and getattr(self.game, "summary", None) and self.game.summary() or None}

    async def _send(self, consumer, fx=None):
        seat = self.sockets.get(consumer)
        if not seat:
            return
        msg = {"type": "state", "phase": self.phase}
        room = self.room_view()
        coach = getattr(self.game, "coach", None)  # a game's own line for this player under the result (Of Fire and
        if room.get("summary") and coach and seat.role == "player":  # Fang: the loser's coach), to that player only
            line = coach(self.ords.get(seat.identity_id))
            if line:
                room = {**room, "summary": {**room["summary"], "coach": line}}
        if self.phase != "playing" or self.room_sent.get(consumer) != room:
            msg["room"] = self.room_sent[consumer] = room
        if self.phase != "starting":  # "Starting..." is a loading state: no game view yet
            pid = self.ords.get(seat.identity_id) if seat.role == "player" else None
            pid = pid if pid in self.game.names else None
            if getattr(self.game, "view_since", False):
                key = (id(self.game), pid)
                sent = self.view_sent.get(consumer)
                msg["g"] = self.game.view(pid, sent[1] if sent and sent[0] == key else None)
                self.view_sent[consumer] = (key, msg["g"].get("bv"))
            else:
                msg["g"] = self.game.view(pid)
            # an event with "to" is private (e.g. Flintlock's "slots full" refusal): only that player gets it
            # and the game may hide an event the viewer couldn't see (fog: Chonk Sticks C47) or strip parts of it
            msg["fx"] = [self.game.fx_strip(pid, e) for e in fx or []
                         if ("to" not in e or e["to"] == pid) and self.game.fx_visible(pid, e)]
            # a game with `static_key(pid)` sends each viewer its own static (fog: Of Fire and Fang K2), keyed by what
            # that viewer may know; the others send one static to all, keyed by `static_version`
            per = hasattr(self.game, "static_key")
            ver = self.game.static_key(pid) if per else getattr(self.game, "static_version", 0)
            # a game's STATIC_MIN_S spaces a viewer's static resends (Of Fire and Fang RO4: placement bursts, at most
            # 2 a second, latest wins: a change held back goes out with the next send after the gap)
            gap = getattr(self.game, "STATIC_MIN_S", 0.0)
            now = self.clock()
            if hasattr(self.game, "static") and self.static_sent.get(consumer) != ver and \
                    (consumer not in self.static_sent or now - self.static_at.get(consumer, -1e9) >= gap):
                if hasattr(self.game, "static_since"):
                    msg["static"], self.static_has[consumer] = self.game.static_since(pid, self.static_has.get(consumer))
                else:
                    msg["static"] = self.game.static(pid) if per else self.game.static()
                self.static_sent[consumer] = ver
                self.static_at[consumer] = now
        try:
            await consumer.send_json(msg)
        except Exception as e:  # closed socket; its disconnect comes separately
            log.info("send failed: %s", e)

    async def _send_text(self, consumer, room, room_text):
        """As `_send`, for a STAGGERED game: it writes its part as text, which several people's updates share, and remembers
        per page what that page has. None from the game: nothing for this page now."""
        seat = self.sockets.get(consumer)
        if not seat:
            return
        head = f'{{"type":"state","phase":"{self.phase}"'
        if self.phase != "starting":
            had = self.viewers.get(consumer)
            pid = self.ords.get(seat.identity_id) if seat.role == "player" else None
            pid = pid if pid in self.game.names else None
            if had is None or had[1].pid != pid:
                shares = [v[0] for v in self.viewers.values()]
                share = had[0] if had else min(range(self.game.SEND_EVERY), key=shares.count)
                had = self.viewers[consumer] = [share, self.game.viewer(pid)]
            g = self.game.view_text(had[1], self.phase != "playing")  # the next update replaces one left out; the end has no next
            if g is None:
                return
            if self.static_sent.get(consumer) != self.game.static_version:
                self.static_sent[consumer] = self.game.static_version
                head += ',"static":' + json.dumps(self.game.static(), separators=(",", ":"))
            head += ',"g":' + g
        if self.phase != "playing" or self.room_sent.get(consumer) != room:
            self.room_sent[consumer] = room
            head += ',"room":' + room_text
        try:
            await consumer.send(text_data=head + "}")
        except Exception as e:  # closed socket; its disconnect comes separately
            log.info("send failed: %s", e)

    async def _broadcast_share(self, steps: int | None):
        """Sends this step's share of the pages theirs (None: everybody), so that one step never carries them all."""
        t0 = time.perf_counter()
        room = self.room_view()
        text = json.dumps(room, separators=(",", ":"))
        turn = None if steps is None else steps % self.game.SEND_EVERY
        for consumer in list(self.sockets):
            had = self.viewers.get(consumer)
            if turn is None or had is None or had[0] == turn:
                await self._send_text(consumer, room, text)
        if self.sockets:
            metrics.SEND.labels(self.spec.slug).observe(time.perf_counter() - t0)
        self.dirty = False

    async def broadcast(self):
        if self.game.STAGGERED:
            return await self._broadcast_share(None)
        fx, self.game.fx = self.game.fx, []
        t0 = time.perf_counter()
        for consumer in list(self.sockets):
            await self._send(consumer, fx)
        if self.sockets:
            metrics.SEND.labels(self.spec.slug).observe(time.perf_counter() - t0)
        self.dirty = False

    def tick(self, dt: float) -> None:
        """One simulation step (also used directly by tests)."""
        if self.phase == "playing":
            t0 = time.perf_counter()
            self.game.step(dt)
            metrics.TICK.labels(self.spec.slug).observe(time.perf_counter() - t0)
            metrics.BOT.labels(self.spec.slug).observe(self.bot_timer.take())
            metrics.observe_lives(self.spec.slug, self.game)
            if self.game.result and self.phase != "ended":
                self.phase, self.result = "ended", self.game.result
                self.ended_at = self.clock()
                self.dirty = True
                self._log_match()
                if not self.completed:
                    self.completed = True
                    self._later(self.server.complete, self.session.session_id, self.result)

    def _log_match(self, end: str | None = None):
        """A game's per-match record (Chonk Sticks' economy, plan 2026-12-08 step 5b) as one JSON log line:
        `kubectl logs -n arcade deploy/arcade-backend | grep MATCHLOG`. No names, no ids. `end`: why it stopped, for a
        match nobody won (only games with LOG_ABANDONED log those)."""
        fn = getattr(self.game, "match_log", None)
        if fn is None:
            return
        try:
            match_log.info("MATCHLOG %s", json.dumps({**fn(), "end": end} if end else fn(), separators=(",", ":")))
        except Exception as e:  # noqa: BLE001 - a log line never breaks a game
            log.warning("match log failed: %s", e)

    def _abandon(self):
        if not self.completed:
            self.completed = True
            self._later(self.server.complete, self.session.session_id, ABANDONED)
        if self.phase != "ended":
            if self.phase == "playing" and getattr(self.game, "LOG_ABANDONED", False):  # opt-in: other games' logs stay
                self.game.abandon()
                metrics.observe_lives(self.spec.slug, self.game)
                self._log_match("abandoned")
            self.phase, self.result, self.ended_at = "ended", ABANDONED, self.clock()
        self.dirty = True

    def housekeep(self) -> bool:
        """Once per loop turn: start when ready, abandon empty or no-show rooms. True = stop the loop now."""
        now = self.clock()
        if self.phase == "loading" and (self._all_loaded() or now - self.loading_since >= LOADING_SECONDS):
            self._go()  # someone left mid-load, or a browser is stuck: the others don't wait forever
        if self.phase == "starting":
            if self._ready():
                self._play()
            elif not self.ever and not self.watched and now - self.created > NO_SHOW_SECONDS:
                self._abandon()  # nobody of the lineup came: no session keeps ticking (F3)
                self.halted = True
        if self.humans_connected() or self.sockets:
            self.empty_since = None
        elif self.empty_since is None:
            self.empty_since = now
        if self.empty_since is not None and not self.completed and self.phase != "starting" \
                and now - self.empty_since > ABANDON_SECONDS:
            self._abandon()
        if self.halted:
            return True
        return self.phase == "ended" and not self.sockets and bool(self.ended_at) and \
            now - self.ended_at > STOP_AFTER_END_SECONDS

    async def _run(self):
        loop = asyncio.get_running_loop()
        steps = 0
        nxt = loop.time()
        try:
            while True:
                # how late this turn woke up: the event loop was busy (this or another room's tick, a send)
                metrics.LAG.labels(self.spec.slug).observe(max(0.0, loop.time() - nxt))
                dt = 1.0 / getattr(self.game, "TICK", 30)
                if self.phase == "playing":
                    self.tick(dt)
                    steps += 1
                    if self.game.STAGGERED and self.phase == "playing":
                        await self._broadcast_share(steps)
                    elif steps % self.game.SEND_EVERY == 0 or self.dirty:
                        await self.broadcast()
                elif self.dirty:
                    await self.broadcast()
                if self.housekeep():
                    if self.dirty:
                        await self.broadcast()  # the last word ("game abandoned") before the loop stops
                    self.stop()
                    return
                nxt += dt
                delay = nxt - loop.time()
                if delay < -0.5:  # fell far behind (slow Pi): don't try to catch up
                    nxt = loop.time()
                    delay = 0
                await asyncio.sleep(max(0.0, delay))
        except asyncio.CancelledError:
            pass
        except Exception:
            log.exception("room %s crashed", self.session.session_id)
            metrics.CRASHED.labels(self.spec.slug).inc()
            self.phase, self.result = "ended", "the game crashed (sorry!)"
            await self.broadcast()
            if not self.completed:
                self.completed = True
                self._later(self.server.complete, self.session.session_id, ABANDONED)
