"""One asyncio Room per session: the lobby (who is here, host, bots), then the game clock. Everything runs on
daphne's one event loop and Game methods never await, so no locks are needed. Matchmaker calls go to threads.

Protocol (JSON over /ws/arcade/<slug>/?ticket=…&session_id=…)
  client -> server: start | bots {n} | side {side} | sit {team, seat} | stand | bot_seat {team, seat}
                    | input {...game specific...} | rematch | ping
  server -> client: hello {you, game, name} | state {phase, lobby, g, fx} | error {message, fatal}
                    | ended {result} | redirect {url}
"""
import asyncio
import json
import logging
import random
import time

from . import catalog

log = logging.getLogger(__name__)
match_log = logging.getLogger("arcade.matchlog")
ROOMS: dict = {}
ABANDON_SECONDS = 90  # a started game with no human connected for this long ends as "game abandoned"
LOBBY_EMPTY_SECONDS = 120  # a lobby nobody is in for this long ends as "game abandoned"
STOP_AFTER_END_SECONDS = 900
# owner (2026-12-09): "the host should start the game AFTER they have decided the correct people are in the correct
# seats". Prod logs showed each start ~1.3 s after the host's page connected (a click landing on Start as the lobby
# appeared). A start this soon after someone became host is refused; the lobby greys Start out for the same time.
START_GRACE_SECONDS = 3.0
BOT = "@bot"  # a seat the host gave to a bot (games with TEAM_SEATS)


def get_room(spec: catalog.GameSpec, session, server) -> "Room":
    r = ROOMS.get(session.session_id)
    if r is None:
        r = ROOMS[session.session_id] = Room(spec, session, server)
        r.start()
    return r


class Room:
    def __init__(self, spec, session, server, clock=time.monotonic, rng=None):
        self.spec = spec
        self.session = session
        self.server = server  # nexin GameServer
        self.clock = clock
        self.rng = rng or random.Random()
        self.sockets: dict = {}  # consumer -> seat
        self.order: list = []  # human player ids in join order
        self.names: dict = {}
        self.host: str | None = None
        self.host_since = clock()  # when the current host took the host seat (START_GRACE_SECONDS)
        settings = session.settings or {}
        default = next((f.get("default", 0) for f in spec.schema if f["key"] == "bots"), 0)
        self.bots = int(settings.get("bots", default) or 0)
        self.sides: dict = {}  # pid -> side picked in the lobby (games with SIDES)
        # games with TEAM_SEATS (Flintlock Flags). Owner 2026-12-11: "the lobby starts empty with 2 teams and slots for
        # users to sit at. players sit on whatever open seat they want or they can stand up and unseat themselves. the
        # host assigns bots to specific seats. the game starts when the host clicks start game." Each cell: None (open),
        # a player id, or BOT. Exactly these seats play; nobody is seated for them and no seat fills itself.
        cls = spec.game_class()
        per = getattr(cls, "TEAM_SEATS", 0)
        self.grid: list | None = [[None] * per for _ in range(len(getattr(cls, "TEAM_NAMES", ())) or 2)] if per else None
        if self.grid is not None:
            self.bots = 0
        self.phase = "lobby"  # lobby | playing | ended
        self.game = None
        self.result = None
        self.rematch = None
        self.completed = False
        self.dirty = True
        self.empty_since = clock()
        self.ended_at = None
        # consumer -> version of the game's static data (map, catalog) it already has; a game that changes it (a new
        # level) bumps `static_version` and everyone gets it again
        self.static_sent: dict = {}
        # consumer -> ((game, viewer), version) of the part of the view a game sends only when it changed (Castle
        # Squabble's building list, U5): a game with `view_since` gets the version back; a new socket gets it all
        self.view_sent: dict = {}
        # consumer -> the lobby block it last got. While playing, an unchanged lobby is left out of the state message
        # (Chonk Sticks tech C3: 0.4 KB a tick at 5v5); every game's client keeps the last one (main.ts keptLobby).
        # The lobby and game-over screens always get it.
        self.lobby_sent: dict = {}
        self._task = None
        self._background: set = set()

    # ------------------------------------------------------------------ plumbing
    def start(self):
        self._task = asyncio.get_running_loop().create_task(self._run())

    def stop(self):
        if self._task:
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
        return [s.identity_id for s in self.sockets.values() if s.role == "player"]

    # ------------------------------------------------------------------ connections
    async def connect(self, consumer, seat):
        self.sockets[consumer] = seat
        role = seat.role
        if role == "player":
            if seat.identity_id not in self.order:
                self.order.append(seat.identity_id)
            self.names[seat.identity_id] = seat.name
            creator = getattr(self.session, "creator_id", "") or ""
            if self.phase == "lobby" and creator and seat.identity_id == creator:
                # The session's creator (matchmaker create call; on a rematch the old host if they had already
                # accepted, see matchmaker _rematch_create) takes the host seat back in the lobby even if someone
                # connected first; START_GRACE restarts. Never mid-game. Identity is the ticket-validated seat, no
                # client message can set or claim host. (Bling My Grunt 2026-12-11 step 1, B3.)
                self._set_host(seat.identity_id)
            elif self.host is None or self.host not in self.humans_connected():
                self._set_host(seat.identity_id)
            if self.game is not None:
                ok = seat.identity_id in self.game.names or (self.grid is None and
                                                              self.game.add_player(seat.identity_id, seat.name))
                if not ok:
                    role = "watcher"
                else:
                    self.game.set_connected(seat.identity_id, True)
        self.dirty = True
        await consumer.send_json({"type": "hello", "game": self.spec.slug, "name": self.spec.name,
                                  "you": {"id": seat.identity_id, "name": seat.name, "role": role}})
        await self._send(consumer)
        return role

    async def disconnect(self, consumer):
        seat = self.sockets.pop(consumer, None)
        self.static_sent.pop(consumer, None)
        self.view_sent.pop(consumer, None)
        self.lobby_sent.pop(consumer, None)
        if not seat:
            return
        if seat.role == "player":
            still = seat.identity_id in self.humans_connected()
            if not still:
                if self.game is not None:
                    self.game.set_connected(seat.identity_id, False)
                elif seat.identity_id in self.order:  # left the lobby
                    self.order.remove(seat.identity_id)
                    self._unseat(seat.identity_id)
                if self.host == seat.identity_id:
                    rest = self.humans_connected()
                    self._set_host(rest[0] if rest else None)
        self.dirty = True

    def _set_host(self, pid):
        if pid != self.host:
            self.host, self.host_since = pid, self.clock()

    def start_wait(self) -> float:
        """Seconds until the host may start (0 = now)."""
        return max(0.0, START_GRACE_SECONDS - (self.clock() - self.host_since))

    def closed_by_matchmaker(self, reason):
        if self.phase != "ended":
            self.phase, self.result, self.completed = "ended", reason, True
            self.ended_at = self.clock()
            self.dirty = True

    # ------------------------------------------------------------------ commands
    async def command(self, consumer, msg: dict):
        seat = self.sockets.get(consumer)
        if not seat:
            return
        kind = msg.get("type")
        me = seat.identity_id
        is_player = seat.role == "player"
        if kind == "input":
            if self.phase == "playing" and is_player and self.game and me in self.game.names:
                self.game.command(me, msg)
            return
        if kind == "start":
            if self.phase != "lobby" or me != self.host:
                return await self._error(consumer, "Only the host can start the game.")
            if self.start_wait() > 0:
                return await self._error(consumer, "Give everyone a moment to join and pick a side first.")
            if self.grid is not None and getattr(self.spec.game_class(), "FILL_BOTS", False) and any(self.team_counts()):
                self.fill_bots()  # "Fill with bots" (Flintlock): balances the teams, then starts
            why = self.start_refusal()
            if why:
                return await self._error(consumer, why)
            self._begin()
        elif kind == "bots":
            if self.phase != "lobby" or me != self.host:
                return
            cls = self.spec.game_class()
            try:
                n = int(msg.get("n"))
            except (TypeError, ValueError):
                return
            self.bots = max(0, min(n, getattr(cls, "MAX_BOTS", 7)))
            self.dirty = True
        elif kind == "side":  # pick a side in the lobby (games with SIDES), if it has a free seat
            cls = self.spec.game_class()
            sides = getattr(cls, "SIDES", 0)
            try:
                t = int(msg.get("side"))
            except (TypeError, ValueError):
                return
            if self.phase != "lobby" or not is_player or not 0 <= t < sides:
                return
            if sum(1 for p in self.order if self.sides.get(p) == t and p != me) >= self._per_side()[t]:
                return await self._error(consumer, "That side is full.")
            self.sides[me] = t
            self.dirty = True
        elif kind in ("sit", "stand", "bot_seat"):
            if self.phase != "lobby" or self.grid is None or not is_player:
                return
            if kind == "stand":
                self._unseat(me)
                self.dirty = True
                return
            cell = self._cell(msg)
            if cell is None:
                return
            t, i = cell
            here = self.grid[t][i]
            if kind == "sit":
                if here is not None and here != me:
                    return await self._error(consumer, "That seat is taken.")
                self._unseat(me)
                self.grid[t][i] = me
            else:  # the host puts a bot in an open seat, or takes one out
                if me != self.host:
                    return await self._error(consumer, "Only the host can seat bots.")
                if here is None:
                    self.grid[t][i] = BOT
                elif here == BOT:
                    self.grid[t][i] = None
                else:
                    return await self._error(consumer, "A player is sitting there.")
            self.dirty = True
        elif kind == "rematch":
            await self._rematch(consumer, seat)

    def team_counts(self) -> list:
        """Filled seats per team that would play now: seated bots + seated humans who are connected (C20)."""
        humans = set(self.humans_connected())
        return [sum(1 for c in team if c == BOT or (c is not None and c in humans)) for team in self.grid or []]

    def team_humans(self) -> list:
        humans = set(self.humans_connected())
        return [sum(1 for c in team if c is not None and c != BOT and c in humans) for team in self.grid or []]

    def start_refusal(self) -> str | None:
        """Why the host can't start yet (None = OK). Seat-grid games need someone seated; games with EVEN_TEAMS (Chonk
        Sticks, owner 2026-12-12: "teams must always be an even number of players") need the same number of filled
        seats on every team, at least 1 each. The lobby greys Start out for the same reasons (lobby.ts startButton).
        A rematch is a new session with a new lobby, so it passes this same gate before it plays."""
        if self.grid is None:
            return None
        n = self.team_counts()
        if not any(n):
            return "Every seat is empty: sit down or put a bot in a seat first."
        if self._even() and (min(n) < 1 or len(set(n)) > 1):
            names = self._team_names()
            low = n.index(min(n))
            return f"Teams must be even: add a bot to {names[low]}."
        return None

    def _even(self) -> bool:
        cls = self.spec.game_class()
        return bool(getattr(cls, "EVEN_TEAMS", False) or getattr(cls, "FILL_BOTS", False))

    def fill_bots(self):
        """FILL_BOTS games (Flintlock Flags, owner 2026-12-12: "ctf should always have balanced teams. if the teams are
        un-balanced, the start button should say 'fill with bots' which will just make sure that both teams have the
        same minimum number of players by filling with bots"): bots go into open seats of the smaller teams until every
        team plays as many as the biggest (at least 1). Seated humans and bots stay where they are."""
        n = self.team_counts()
        want = max(1, max(n, default=0))
        for t, team in enumerate(self.grid or []):
            for i, c in enumerate(team):
                if n[t] >= want:
                    break
                if c is None:
                    team[i] = BOT
                    n[t] += 1
        self.dirty = True

    def _team_names(self) -> list:
        cls = self.spec.game_class()
        return list(getattr(cls, "TEAM_NAMES", ())) or [f"Team {t + 1}" for t in range(len(self.grid or []))]

    def _cell(self, msg):
        try:
            t, i = int(msg.get("team")), int(msg.get("seat"))
        except (TypeError, ValueError):
            return None
        if not (0 <= t < len(self.grid) and 0 <= i < len(self.grid[t])):
            return None
        return t, i

    def _unseat(self, pid):
        for team in self.grid or []:
            for i, c in enumerate(team):
                if c == pid:
                    team[i] = None

    async def _error(self, consumer, message):
        await consumer.send_json({"type": "error", "message": message})

    def _begin(self):
        cls = self.spec.game_class()
        self.game = cls(self.session.settings or {}, self.rng)
        self.view_sent.clear()
        if self.grid is not None:
            self._begin_seats()
            return
        for pid in self.order:
            if getattr(cls, "SIDES", 0) and hasattr(self.game, "seat"):
                self.game.seat(pid, self.names.get(pid, "Player"), self._side_of(pid))
            else:
                self.game.add_player(pid, self.names.get(pid, "Player"))
            self.game.set_connected(pid, pid in self.humans_connected())
        for _ in range(self.bots):
            self.game.add_bot()
        self.game.begin()
        self.phase = "playing"
        self.dirty = True
        self._later(self.server.mark_started, self.session.session_id)

    def _begin_seats(self):
        """Games with TEAM_SEATS: exactly the seated players and seated bots play, each on their seat's team. Anyone
        still standing watches."""
        humans = self.humans_connected()
        for t, team in enumerate(self.grid):
            for c in team:
                if c == BOT:
                    self.game.add_bot(t)
                elif c is not None:
                    self.game.seat(c, self.names.get(c, "Player"), t)
                    self.game.set_connected(c, c in humans)
        self.game.begin()
        self.phase = "playing"
        self.dirty = True
        self._later(self.server.mark_started, self.session.session_id)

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
                if res.get("tickets") or res.get("session_id"):  # single player: straight to the new session
                    await self._redirect(res)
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
        if not res.get("waiting"):
            await self._redirect(res)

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
    def _per_side(self) -> list:
        """Seats on each side (games with SIDES)."""
        cls = self.spec.game_class()
        try:
            return [int(n) for n in cls(self.session.settings or {}, self.rng).lobby_sides()]
        except Exception:  # noqa: BLE001
            return [99] * max(1, getattr(cls, "SIDES", 1))

    def _side_of(self, pid) -> int:
        """The side a player picked, else the emptier one (ties: West)."""
        cls = self.spec.game_class()
        n = getattr(cls, "SIDES", 0)
        if pid in self.sides:
            return self.sides[pid]
        per = self._per_side()
        free = [per[t] - sum(1 for p in self.order if self.sides.get(p) == t) for t in range(n)]
        t = free.index(max(free)) if free else 0
        self.sides[pid] = t
        return t

    def lobby_view(self) -> dict:
        cls = self.spec.game_class()
        connected = set(self.humans_connected())
        sides = getattr(cls, "SIDES", 0)
        side_view = None
        if sides:
            for p in self.order:
                self._side_of(p)
            side_view = {"n": sides, "per": self._per_side(), "of": {p: self.sides.get(p, 0) for p in self.order}}
        grid_view = None
        if self.grid is not None:
            grid_view = {"teams": self._team_names(),
                         "seats": [[{"bot": True} if c == BOT else {"id": c} if c else None for c in team]
                                   for team in self.grid]}
            if self._even():
                grid_view["even"] = True  # Start needs equal filled seats per team (start_refusal)
            if getattr(cls, "FILL_BOTS", False):
                grid_view["fill"] = True  # uneven: the host's button says "Fill with bots" (fill_bots, then start)
        return {"players": [{"id": p, "name": self.names.get(p, "Player"), "connected": p in connected,
                             "host": p == self.host} for p in self.order],
                "grid": grid_view,
                "host": self.host, "start_in": round(self.start_wait(), 1) if self.phase == "lobby" else 0,
                "bots": self.bots, "max_bots": 0 if self.grid is not None else getattr(cls, "MAX_BOTS", 7),
                "watchers": sorted(s.name for s in self.sockets.values() if s.role == "watcher"),
                "rematch": self.rematch and {"from": self.rematch["from"], "names": self.rematch["names"]},
                "sides": side_view,
                # can someone who arrives after the start still play? (seat games and LATE_JOIN = False: they watch)
                "late": self.grid is None and getattr(cls, "LATE_JOIN", True),
                "result": self.result,
                # a game's own end-of-game stats (Castle Squabble: winners, losers, damage...), when it has them
                "summary": self.phase == "ended" and getattr(self.game, "summary", None) and self.game.summary() or None}

    async def _send(self, consumer, fx=None):
        seat = self.sockets.get(consumer)
        if not seat:
            return
        msg = {"type": "state", "phase": self.phase}
        lobby = self.lobby_view()
        if self.phase != "playing" or self.lobby_sent.get(consumer) != lobby:
            msg["lobby"] = self.lobby_sent[consumer] = lobby
        if self.game is not None:
            pid = seat.identity_id if seat.role == "player" and seat.identity_id in self.game.names else None
            if getattr(self.game, "view_since", False):
                key = (id(self.game), pid)
                sent = self.view_sent.get(consumer)
                msg["g"] = self.game.view(pid, sent[1] if sent and sent[0] == key else None)
                self.view_sent[consumer] = (key, msg["g"].get("bv"))
            else:
                msg["g"] = self.game.view(pid)
            msg["fx"] = fx or []
            ver = getattr(self.game, "static_version", 0)
            if hasattr(self.game, "static") and self.static_sent.get(consumer) != ver:
                msg["static"] = self.game.static()
                self.static_sent[consumer] = ver
        try:
            await consumer.send_json(msg)
        except Exception as e:  # closed socket; its disconnect comes separately
            log.info("send failed: %s", e)

    async def broadcast(self):
        fx = []
        if self.game is not None:
            fx, self.game.fx = self.game.fx, []
        for consumer in list(self.sockets):
            await self._send(consumer, fx)
        self.dirty = False

    def tick(self, dt: float) -> None:
        """One simulation step (also used directly by tests)."""
        if self.phase == "playing" and self.game is not None:
            self.game.step(dt)
            if self.game.result and self.phase != "ended":
                self.phase, self.result = "ended", self.game.result
                self.ended_at = self.clock()
                self.dirty = True
                self._log_match()
                if not self.completed:
                    self.completed = True
                    self._later(self.server.complete, self.session.session_id, self.result)

    def _log_match(self):
        """A game's per-match record (Chonk Sticks' economy, plan 2026-12-08 step 5b) as one JSON log line:
        `kubectl logs -n arcade deploy/arcade-backend | grep MATCHLOG`. No names, no ids."""
        fn = getattr(self.game, "match_log", None)
        if fn is None:
            return
        try:
            match_log.info("MATCHLOG %s", json.dumps(fn(), separators=(",", ":")))
        except Exception as e:  # noqa: BLE001 - a log line never breaks a game
            log.warning("match log failed: %s", e)

    async def _run(self):
        loop = asyncio.get_running_loop()
        steps = 0
        nxt = loop.time()
        try:
            while True:
                cls_tick = getattr(self.game, "TICK", 30) if self.game else 10
                dt = 1.0 / cls_tick
                now = self.clock()
                if self.phase == "playing":
                    self.tick(dt)
                    steps += 1
                    if steps % self.game.SEND_EVERY == 0 or self.dirty:
                        await self.broadcast()
                elif self.dirty:
                    await self.broadcast()
                # housekeeping
                humans = self.humans_connected()
                if humans or self.sockets:
                    self.empty_since = None
                elif self.empty_since is None:
                    self.empty_since = now
                if self.empty_since is not None and not self.completed:
                    limit = LOBBY_EMPTY_SECONDS if self.phase == "lobby" else ABANDON_SECONDS
                    if now - self.empty_since > limit:
                        self.completed = True
                        self.phase, self.result = "ended", "game abandoned"
                        self._later(self.server.complete, self.session.session_id, "game abandoned")
                if self.phase == "ended" and not self.sockets and self.ended_at and \
                        now - self.ended_at > STOP_AFTER_END_SECONDS:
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
            self.phase, self.result = "ended", "the game crashed (sorry!)"
            await self.broadcast()
            if not self.completed:
                self.completed = True
                self._later(self.server.complete, self.session.session_id, "game abandoned")
