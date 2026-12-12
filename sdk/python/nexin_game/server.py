"""
Game-server side of the matchmaker contract: registration, heartbeats with full session snapshots, the control
endpoint the matchmaker calls to create sessions, ticket-based seating and completion. Framework-agnostic: the game
mounts `handle_control` on its control URL and calls `join` / `disconnect` / `touch` from its WebSocket handlers.
"""
import hmac
import json
import logging
import os
import secrets
import threading
import time
import uuid
from dataclasses import dataclass, field

from .client import MatchmakerClient, MatchmakerError

log = logging.getLogger("nexin_game")

CREATOR_TIMEOUT = 60  # a new session whose creator never connects is closed as "game abandoned"
ACTIVE_SECONDS = 60  # a player counts as active this long after their last WebSocket message
CLOSED_KEEP_SECONDS = 3600  # finished sessions stay known this long (Play again, rematch, late messages)
ABANDONED = "game abandoned"


def draining_from_file(release: str, path: str):
    """Release-based deploys (feedback 2026-12-08 step 16): `path` holds the newest release's tag (a ConfigMap
    mounted as a volume, so it changes without a restart). This release drains once the file names another release.
    Missing/empty file or no release of our own: never draining."""
    def draining() -> bool:
        if not release or not path:
            return False
        try:
            with open(path) as f:
                current = f.read().strip()
        except OSError:
            return False
        return bool(current) and current != release
    return draining


def write_status(path: str, servers, release: str = "", draining: bool = False, clock=time.time) -> None:
    """Write the live sessions of `servers` to a local JSON file (atomically). deploy.sh reads it with kubectl exec
    to decide whether a draining release is empty and to log which sessions a forced stop ends. A file, not an
    endpoint: nothing new is reachable over the network (CTO X3)."""
    data = {"release": release, "draining": bool(draining), "updated": clock(),
            "sessions": [e for s in servers for e in s.status_entries()]}
    tmp = f"{path}.tmp"
    with open(tmp, "w") as f:
        json.dump(data, f)
    os.replace(tmp, path)


class SessionRefused(Exception):
    """Raise from on_create to refuse a new session (answered as 409 with this reason)."""


class SeatError(Exception):
    """A ticket can't be seated (full, expired, wrong session, ...). The message is safe to show the user."""


@dataclass
class Session:
    session_id: str
    settings: dict
    watchers_allowed: bool
    creator_id: str
    created_at: float
    state: str = "waiting"  # waiting | in_progress | complete
    roster: list = field(default_factory=list)  # player identity ids, in seating order
    names: dict = field(default_factory=dict)  # identity id -> display name
    roster_locked: bool = False
    connections: dict = field(default_factory=dict)  # player identity id -> open connections
    last_active: dict = field(default_factory=dict)  # player identity id -> time of last message
    watchers: dict = field(default_factory=dict)  # watcher identity id -> open connections
    ever_connected: bool = False
    complete_reason: str | None = None
    completed_at: float | None = None
    data: dict = field(default_factory=dict)  # free for the game (board state, ...)

    def connected_players(self) -> list:
        return [i for i in self.roster if self.connections.get(i, 0) > 0]


@dataclass(frozen=True)
class Seat:
    session_id: str
    identity_id: str
    name: str
    kind: str
    role: str  # player | watcher
    resumed: bool = False


class GameServer:
    def __init__(self, client: MatchmakerClient, *, name: str, frontend_url: str, control_url: str,
                 players: tuple, watchers_max: int = 0, mode: str = "creatable", roster: str = "locked",
                 settings_schema=None, connect_path: str = "", on_create=None, on_close=None, clock=time.time,
                 release: str = "", draining=None):
        self.client = client
        self.name = name
        self.frontend_url = frontend_url
        self.control_url = control_url
        self.players_min, self.players_max = players
        self.watchers_max = watchers_max
        self.mode = mode
        self.roster_mode = roster
        self.settings_schema = settings_schema or []
        self.connect_path = connect_path
        self.on_create = on_create  # (session) -> None; may raise SessionRefused
        self.on_close = on_close  # (session, reason) -> None; the matchmaker closed it (15-min rule)
        self.clock = clock
        if release and mode == "singleton":
            # The matchmaker's Registry.register drops every other server of a singleton game on registration (one
            # world per game), so a new release would erase the draining release's world. Fix that before opting in.
            raise ValueError("singleton games can't use release-based deploys yet (matchmaker Registry.register)")
        self.release = release  # image tag: new sessions' connect URLs carry it (?r=<tag>) so players reach this pod
        self._draining = draining  # () -> bool, e.g. draining_from_file(...); None = never drains
        self.control_token = secrets.token_urlsafe(32)
        self.server_id = None
        self.heartbeat_seconds = 5
        self.sessions: dict[str, Session] = {}
        self._lock = threading.RLock()
        self._stop = threading.Event()
        self._thread = None

    # ------------------------------------------------------------------ registration + heartbeat
    def is_draining(self) -> bool:
        """A newer release took over: keep serving the sessions we have, take no new ones."""
        try:
            return bool(self._draining and self._draining())
        except Exception:  # a broken drain check must never stop a live game
            return False

    def live_sessions(self) -> list:
        with self._lock:
            return [s for s in self.sessions.values() if s.state != "complete"]

    def status_entries(self) -> list:
        """Live sessions for write_status: game, id, state and the players' names."""
        return [{"game": self.name, "session_id": s.session_id, "state": s.state,
                 "players": [s.names.get(i, "Player") for i in s.roster], "connected": len(s.connected_players())}
                for s in self.live_sessions()]

    def register(self) -> None:
        body = self.client.post("server/register", {
            "name": self.name, "frontend_url": self.frontend_url, "control_url": self.control_url,
            "control_token": self.control_token, "mode": self.mode, "roster": self.roster_mode,
            "players": {"min": self.players_min, "max": self.players_max}, "watchers": {"max": self.watchers_max},
            "settings_schema": self.settings_schema, "release": self.release, "draining": self.is_draining(),
        })
        self.server_id = body["server_id"]
        self.heartbeat_seconds = int(body.get("heartbeat_seconds") or 5)

    def snapshot(self) -> list:
        now = self.clock()
        with self._lock:
            return [{
                "session_id": s.session_id, "state": s.state, "settings": s.settings,
                "watchers_allowed": s.watchers_allowed, "roster": list(s.roster), "roster_locked": s.roster_locked,
                "connected_players": s.connected_players(),
                "active_players": [i for i in s.connected_players() if now - s.last_active.get(i, 0) < ACTIVE_SECONDS],
                "watchers": sum(1 for n in s.watchers.values() if n > 0),
            } for s in self.sessions.values() if s.state != "complete"]

    def tick(self) -> None:
        """One heartbeat: housekeeping, then send the snapshot (re-registering if the matchmaker forgot us)."""
        now = self.clock()
        with self._lock:
            for s in list(self.sessions.values()):
                if s.state == "complete" and now - (s.completed_at or now) > CLOSED_KEEP_SECONDS:
                    self.sessions.pop(s.session_id, None)
                elif s.state == "waiting" and not s.ever_connected and now - s.created_at > CREATOR_TIMEOUT:
                    self._finish(s, ABANDONED)
        if not self.server_id:
            self.register()

        def beat():
            return self.client.post("server/heartbeat", {"server_id": self.server_id, "sessions": self.snapshot(),
                                                         "draining": self.is_draining()})
        try:
            reply = beat()
        except MatchmakerError as e:
            if e.status != 404:
                raise
            self.register()
            reply = beat()
        for item in reply.get("close") or []:
            with self._lock:
                s = self.sessions.get(item.get("session_id"))
                if s and s.state != "complete":
                    s.state, s.complete_reason, s.completed_at = "complete", item.get("reason") or ABANDONED, now
                    if self.on_close:
                        self.on_close(s, s.complete_reason)

    def start(self) -> None:
        """Register and heartbeat in a background thread until stop(). Errors are logged and retried."""
        def loop():
            while not self._stop.is_set():
                try:
                    self.tick()
                except Exception as e:  # keep going: the matchmaker may be restarting
                    log.warning("heartbeat failed: %s", e)
                self._stop.wait(self.heartbeat_seconds)
        self._thread = threading.Thread(target=loop, name="nexin-heartbeat", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    # ------------------------------------------------------------------------- control endpoint
    def handle_control(self, headers: dict, body) -> tuple:
        """The matchmaker's `POST <control_url>sessions`. Returns (status, json body)."""
        auth = next((v for k, v in (headers or {}).items() if k.lower() == "authorization"), "")
        if not hmac.compare_digest(str(auth), f"Bearer {self.control_token}"):
            return 401, {"reason": "unauthorized"}
        if self.mode != "creatable":
            return 409, {"reason": "This game doesn't take new sessions."}
        body = body if isinstance(body, dict) else {}
        creator = body.get("creator") or {}
        s = Session(session_id=str(uuid.uuid4()), settings=dict(body.get("settings") or {}),
                    watchers_allowed=bool(body.get("watchers_allowed", True)) and self.watchers_max > 0,
                    creator_id=str(creator.get("identity_id") or ""), created_at=self.clock())
        try:
            if self.on_create:
                self.on_create(s)
        except SessionRefused as e:
            return 409, {"reason": str(e) or "The game can't start a session right now."}
        with self._lock:
            self.sessions[s.session_id] = s
        params = {"r": self.release} if self.release else {}
        return 201, {"session_id": s.session_id, "connect": {"path": self.connect_path, "params": params}}

    def open_world(self, session_id: str = "world") -> Session:
        """Singleton games: the one persistent session, created at startup."""
        with self._lock:
            if session_id not in self.sessions:
                self.sessions[session_id] = Session(session_id=session_id, settings={},
                                                    watchers_allowed=self.watchers_max > 0, creator_id="",
                                                    created_at=self.clock(), state="in_progress")
            return self.sessions[session_id]

    # ---------------------------------------------------------------------------------- seating
    def redeem(self, ticket: str) -> dict:
        try:
            return self.client.post("tickets/validate", {"ticket": ticket})
        except MatchmakerError as e:
            if e.status == 401:
                raise SeatError(e.detail or "Invalid ticket.") from e
            raise

    def join(self, ticket: str, session_id: str | None = None) -> Seat:
        """Validate a ticket and seat its identity. Re-checks capacity (race for the last seat)."""
        t = self.redeem(ticket)
        sid = t["session_id"]
        if session_id and session_id != sid:
            raise SeatError("This ticket is for another session.")
        now = self.clock()
        with self._lock:
            s = self.sessions.get(sid)
            if not s or s.state == "complete":
                raise SeatError("This session is over.")
            who, name = t["identity_id"], t.get("name") or "Player"
            if t["role"] == "watcher":
                if not s.watchers_allowed or self.watchers_max <= 0:
                    raise SeatError("Watching isn't allowed for this session.")
                if who not in s.watchers and sum(1 for n in s.watchers.values() if n > 0) >= self.watchers_max:
                    raise SeatError("No more watchers fit in this session.")
                s.watchers[who] = s.watchers.get(who, 0) + 1
                return Seat(sid, who, name, t.get("kind", ""), "watcher")
            resumed = who in s.roster
            if not resumed:
                if s.roster_locked or len(self._seated(s)) >= self.seat_cap(s):
                    raise SeatError("Server is full." if self.mode == "singleton" else "This session is full.")
                s.roster.append(who)
            s.names[who] = name
            s.connections[who] = s.connections.get(who, 0) + 1
            s.last_active[who] = now
            s.ever_connected = True
            return Seat(sid, who, name, t.get("kind", ""), "player", resumed)

    def _seated(self, s: Session) -> list:
        # unlocked roster: a seat frees up when its player leaves
        return list(s.roster) if (s.roster_locked or self.roster_mode == "locked") else s.connected_players()

    def disconnect(self, seat: Seat) -> None:
        with self._lock:
            s = self.sessions.get(seat.session_id)
            if not s:
                return
            pool = s.connections if seat.role == "player" else s.watchers
            pool[seat.identity_id] = max(0, pool.get(seat.identity_id, 0) - 1)
            if seat.role == "player" and self.roster_mode == "unlocked" and not s.roster_locked \
                    and pool[seat.identity_id] == 0:
                s.roster.remove(seat.identity_id)

    def touch(self, seat: Seat) -> None:
        """Call on every message from a player: drives the launcher's "active users" count."""
        if seat.role == "player":
            with self._lock:
                s = self.sessions.get(seat.session_id)
                if s:
                    s.last_active[seat.identity_id] = self.clock()

    # ------------------------------------------------------------------------------ game control
    def get(self, session_id: str) -> Session | None:
        return self.sessions.get(session_id)

    def lock_roster(self, session_id: str) -> None:
        with self._lock:
            self.sessions[session_id].roster_locked = True

    def mark_started(self, session_id: str) -> None:
        with self._lock:
            self.sessions[session_id].state = "in_progress"

    def _finish(self, s: Session, reason: str) -> None:
        s.state, s.complete_reason, s.completed_at = "complete", reason, self.clock()
        try:
            self.client.post(f"server/sessions/{s.session_id}/complete", {
                "reason": reason, "roster": list(s.roster),
                "watchers": sum(1 for n in s.watchers.values() if n > 0)})
        except MatchmakerError as e:
            log.warning("complete %s failed: %s (the next heartbeat leaves it out)", s.session_id, e)

    def complete(self, session_id: str, reason: str) -> None:
        """The game ended the session ("Brian won", "stalemate", "game abandoned"). Final."""
        with self._lock:
            s = self.sessions.get(session_id)
            if s and s.state != "complete":
                self._finish(s, reason)

    # ----------------------------------------------------------------------------------- rematch
    def seat_cap(self, s) -> int:
        """Players a session takes: players_max, lowered by a `seats` setting if the game has one."""
        try:
            n = int((s.settings or {}).get("seats"))
        except (TypeError, ValueError):
            return self.players_max
        return max(1, min(self.players_max, n))

    def propose_rematch(self, session_id: str, seat: Seat, settings=None, watchers_allowed=True,
                        watchers: list | None = None) -> dict:
        """Multiplayer: returns {offer_id, expires_at}. Single-player (Play again): {session_id, tickets, ...}.
        `watchers` (the Seats watching now, in order) get tickets in their own names, as watcher_urls in that order."""
        body = {"proposer": {"identity_id": seat.identity_id, "name": seat.name}, "settings": settings or {},
                "watchers_allowed": watchers_allowed}
        if watchers is not None:
            body["watchers"] = [{"identity_id": w.identity_id, "name": w.name, "kind": w.kind} for w in watchers]
        return self.client.post(f"server/sessions/{session_id}/rematch", body)

    def accept_rematch(self, offer_id: str, seat: Seat) -> dict:
        """Returns {waiting: true} until 2 people accepted, then {session_id, tickets: {id: url}, watcher_urls}."""
        return self.client.post(f"server/rematch/{offer_id}/accept",
                                {"identity": {"identity_id": seat.identity_id, "name": seat.name}})
