"""
In-memory registry of live game servers, their sessions and rematch offers (spec: docs/matchmaker-spec.md).

The game servers are the source of truth for live sessions (D3): every heartbeat carries a full snapshot, and this
registry is rebuilt from it. Nothing here survives a restart, by design: servers get 404 on their next heartbeat,
re-register, and their next snapshot restores their sessions.

All public methods take `now` (seconds, float) so tests control time. Thread-safe (one lock).
"""
from __future__ import annotations

import secrets
import threading
import uuid
from dataclasses import dataclass, field

HEARTBEAT_SECONDS = 5
SERVER_TTL_SECONDS = 3 * HEARTBEAT_SECONDS  # missed 3 heartbeats -> gone
GRACE_SECONDS = 15 * 60  # creatable session with no connected players for this long -> complete
PENDING_TICKET_SECONDS = 60  # issued, unused player tickets hold a seat this long
REMATCH_OFFER_SECONDS = 60
REMATCH_RESERVE_SECONDS = 60  # >2-player rematch: seats reserved for previous players this long
CLOSED_MEMORY_SECONDS = 60 * 60  # remember closed session ids so stale snapshots can't revive them

ABANDONED = "game abandoned"


class RuleError(Exception):
    """A request breaks a matchmaker rule. `status` is the HTTP status the API should answer with."""

    def __init__(self, message: str, status: int = 409):
        super().__init__(message)
        self.status = status


@dataclass
class GameServer:
    server_id: str
    game_id: str
    name: str
    frontend_url: str
    control_url: str
    control_token: str
    mode: str  # creatable | singleton
    roster: str  # locked | unlocked
    players_min: int
    players_max: int
    watchers_max: int
    settings_schema: list
    last_heartbeat: float
    release: str = ""  # the game's image tag (release-based deploys, feedback 2026-12-08 step 16)
    draining: bool = False  # a newer release took over: keeps its sessions, gets no new ones
    registered_at: float = 0.0


@dataclass
class Session:
    session_id: str
    game_id: str
    server_id: str
    state: str = "waiting"  # waiting | in_progress | complete
    settings: dict = field(default_factory=dict)
    watchers_allowed: bool = True
    roster: list = field(default_factory=list)
    roster_locked: bool = False
    connected_players: list = field(default_factory=list)
    active_players: list = field(default_factory=list)
    watchers: int = 0
    created_by: str | None = None
    created_at: float = 0.0
    empty_since: float | None = None
    complete_reason: str | None = None
    reserved_for: list = field(default_factory=list)  # rematch: only these may take seats ...
    reserved_until: float = 0.0  # ... until this time
    pending: dict = field(default_factory=dict)  # identity_id -> expiry of an unused player ticket
    connect: dict = field(default_factory=dict)  # {"path", "params"} from the game's create answer
    names: dict = field(default_factory=dict)  # identity_id -> display name (from their player ticket), for the roster


@dataclass
class Closed:
    session_id: str
    game_id: str
    reason: str
    roster: list
    watchers: int
    settings: dict
    watchers_allowed: bool
    at: float
    created_by: str | None = None  # the session's creator (host), copied at close: the rematch's old host


@dataclass
class RematchOffer:
    offer_id: str
    old_session_id: str
    game_id: str
    proposer: str
    eligible: list  # previous players
    settings: dict
    watchers_allowed: bool
    watchers: int  # watchers of the old session, moved along
    expires_at: float
    accepted: list = field(default_factory=list)
    new_session_id: str | None = None
    old_host: str | None = None  # from the Closed record only (never a request field)


def _ids(values) -> list:
    return [str(v) for v in (values or []) if v]


class Registry:
    def __init__(self):
        self._lock = threading.RLock()
        self.servers: dict[str, GameServer] = {}
        self.sessions: dict[str, Session] = {}
        self.closed: dict[str, Closed] = {}
        self.offers: dict[str, RematchOffer] = {}

    # ---------------------------------------------------------------- servers
    def register(self, *, game_id, name, frontend_url, control_url, control_token, mode, roster, players_min,
                 players_max, watchers_max, settings_schema, now, release="", draining=False) -> GameServer:
        with self._lock:
            if mode == "singleton":
                # One world per singleton game: a new registration replaces the old server (covers restarts).
                # Not release-aware: a new release would drop a draining release's world. The SDK refuses release=
                # for singleton games until this keeps draining servers (feedback 2026-12-08 step 16, CTO A3).
                for sid in [s.server_id for s in self.servers.values() if s.game_id == game_id]:
                    self._drop_server(sid)
            server = GameServer(
                server_id=str(uuid.uuid4()), game_id=str(game_id), name=name, frontend_url=frontend_url,
                control_url=control_url, control_token=control_token, mode=mode, roster=roster,
                players_min=players_min, players_max=players_max, watchers_max=watchers_max,
                settings_schema=settings_schema, last_heartbeat=now, release=release, draining=bool(draining),
                registered_at=now,
            )
            self.servers[server.server_id] = server
            return server

    def _drop_server(self, server_id: str) -> None:
        self.servers.pop(server_id, None)
        for sid in [s.session_id for s in self.sessions.values() if s.server_id == server_id]:
            self.sessions.pop(sid, None)

    def prune(self, now: float) -> None:
        """Forget servers that stopped heartbeating, expired tickets, offers and old closed-session memory."""
        with self._lock:
            for sid in [s.server_id for s in self.servers.values() if now - s.last_heartbeat > SERVER_TTL_SECONDS]:
                self._drop_server(sid)
            for s in self.sessions.values():
                s.pending = {i: exp for i, exp in s.pending.items() if exp > now}
            self.offers = {k: o for k, o in self.offers.items() if o.expires_at > now or o.new_session_id}
            self.closed = {k: c for k, c in self.closed.items() if now - c.at < CLOSED_MEMORY_SECONDS}

    def server(self, server_id: str, game_id: str | None = None) -> GameServer:
        s = self.servers.get(str(server_id))
        if not s or (game_id is not None and s.game_id != str(game_id)):
            raise RuleError("Unknown server: register again.", 404)
        return s

    def live_servers(self, game_id: str, now: float) -> list[GameServer]:
        self.prune(now)
        return [s for s in self.servers.values() if s.game_id == str(game_id)]

    def serving_servers(self, game_id: str, now: float) -> list[GameServer]:
        """Servers that take new sessions, newest first: every live one that isn't draining. If all are draining
        (a new release that crashed), the newest of them, so the game stays playable."""
        live = [s for _, s in sorted(enumerate(self.live_servers(game_id, now)),
                                     key=lambda p: (p[1].registered_at, p[0]), reverse=True)]
        return [s for s in live if not s.draining] or live[:1]

    # --------------------------------------------------------------- heartbeat
    def heartbeat(self, *, server_id, game_id, snapshots: list[dict], now, draining=None) -> list[dict]:
        """Apply a full snapshot of the server's sessions. Returns sessions the game must close [{id, reason}]."""
        with self._lock:
            server = self.server(server_id, game_id)
            server.last_heartbeat = now
            if draining is not None:
                server.draining = bool(draining)
            seen = set()
            close = []
            for snap in snapshots or []:
                sid = str(snap.get("session_id") or "")
                if not sid:
                    continue
                if sid in self.closed:
                    close.append({"session_id": sid, "reason": self.closed[sid].reason})
                    continue
                seen.add(sid)
                session = self.sessions.get(sid)
                if session is None or session.server_id != server.server_id:
                    session = Session(session_id=sid, game_id=server.game_id, server_id=server.server_id, created_at=now)
                    self.sessions[sid] = session
                session.state = snap.get("state") or session.state
                session.settings = snap.get("settings") or session.settings
                if "watchers_allowed" in snap:
                    session.watchers_allowed = bool(snap["watchers_allowed"])
                session.roster = _ids(snap.get("roster"))
                session.roster_locked = bool(snap.get("roster_locked"))
                session.connected_players = _ids(snap.get("connected_players"))
                session.active_players = _ids(snap.get("active_players"))
                session.watchers = max(0, int(snap.get("watchers") or 0))
                for identity in session.connected_players:
                    session.pending.pop(identity, None)
                if session.state == "complete":
                    self._close(session, snap.get("complete_reason") or ABANDONED, now)
                    close.append({"session_id": sid, "reason": self.closed[sid].reason})
                    continue
                # 15-minute rule: creatable sessions only; watchers never count.
                if server.mode == "creatable" and not session.connected_players:
                    if session.empty_since is None:
                        session.empty_since = now
                    elif now - session.empty_since >= GRACE_SECONDS:
                        self._close(session, ABANDONED, now)
                        close.append({"session_id": sid, "reason": ABANDONED})
                        continue
                else:
                    session.empty_since = None
            # Sessions the game no longer reports are gone (the game ended them). Keep ones created a moment ago
            # that the game hasn't reported yet.
            for s in [s for s in self.sessions.values() if s.server_id == server.server_id and s.session_id not in seen]:
                if now - s.created_at > HEARTBEAT_SECONDS * 2 and not s.pending:
                    self.sessions.pop(s.session_id, None)
            return close

    def _close(self, session: Session, reason: str, now: float) -> None:
        self.sessions.pop(session.session_id, None)
        self.closed[session.session_id] = Closed(
            session_id=session.session_id, game_id=session.game_id, reason=reason, roster=list(session.roster),
            watchers=session.watchers, settings=dict(session.settings), watchers_allowed=session.watchers_allowed,
            at=now, created_by=session.created_by,
        )

    def complete(self, *, session_id, game_id, reason, now, roster=None, watchers=None) -> None:
        """The game ended the session. It may send the final roster and watcher count, so a rematch right after a
        quick game doesn't depend on a heartbeat having reported them first."""
        with self._lock:
            session = self.sessions.get(str(session_id))
            if not session or session.game_id != str(game_id):
                if str(session_id) in self.closed:
                    return  # already complete: idempotent
                raise RuleError("Unknown session.", 404)
            if roster is not None:
                session.roster = _ids(roster)
            if watchers is not None:
                session.watchers = max(0, int(watchers))
            self._close(session, (reason or ABANDONED).strip()[:200], now)

    # ---------------------------------------------------------------- sessions
    def add_created_session(self, *, server: GameServer, session_id: str, settings: dict, watchers_allowed: bool,
                            creator: str, now: float, connect=None, reserved_for=None,
                            reserve_seconds: float = 0.0) -> Session:
        with self._lock:
            session = Session(
                session_id=str(session_id), game_id=server.game_id, server_id=server.server_id,
                settings=dict(settings), watchers_allowed=watchers_allowed, created_by=creator, created_at=now,
                reserved_for=list(reserved_for or []), reserved_until=now + reserve_seconds if reserved_for else 0.0,
                connect=dict(connect or {}),
            )
            self.sessions[session.session_id] = session
            return session

    def session(self, session_id: str) -> Session:
        s = self.sessions.get(str(session_id))
        if not s:
            if str(session_id) in self.closed:
                raise RuleError("This session is over.", 410)
            raise RuleError("Unknown session.", 404)
        return s

    def _alive(self, server: GameServer | None, now: float) -> bool:
        return server is not None and now - server.last_heartbeat <= SERVER_TTL_SECONDS

    def live_session(self, session_id: str, now: float) -> tuple[Session, GameServer] | None:
        """O(1) lookup for one live session and its server (invite links, docs/tech/sharing-links.md P1): a dict get,
        no full prune. A session whose server stopped heartbeating is gone: drop just that server."""
        with self._lock:
            session = self.sessions.get(session_id)
            if session is None:
                return None
            server = self.servers.get(session.server_id)
            if not self._alive(server, now):
                if server is not None:
                    self._drop_server(server.server_id)
                else:
                    self.sessions.pop(session_id, None)
                return None
            return session, server

    def ended_game_id(self, session_id: str, now: float) -> str | None:
        """The game of a finished/unknown session, only if that game still has a live server (else None)."""
        closed = self.closed.get(session_id)
        if closed is None or now - closed.at >= CLOSED_MEMORY_SECONDS:
            return None
        live = any(s.game_id == closed.game_id and self._alive(s, now) for s in list(self.servers.values()))
        return closed.game_id if live else None

    def sessions_for_game(self, game_id: str, now: float) -> list[Session]:
        self.prune(now)
        return [s for s in self.sessions.values() if s.game_id == str(game_id)]

    def seats_taken(self, session: Session, server: GameServer, now: float) -> set:
        """Identities holding a seat: rostered players (locked roster) or connected players (unlocked), plus anyone
        holding an unused player ticket."""
        held = set(session.roster) if session.roster_locked else set(session.connected_players)
        held |= {i for i, exp in session.pending.items() if exp > now}
        return held

    @staticmethod
    def seat_cap(session: Session, server) -> int:
        """Players this session takes: the server's maximum, lowered by a `seats` setting if the game has one (owner,
        Castle Squabble: "you set a number 1-10, up to 9 people join you, and then the other seats are filled with bots")."""
        try:
            n = int((session.settings or {}).get("seats"))
        except (TypeError, ValueError):
            return server.players_max
        return max(1, min(server.players_max, n))

    def actions_for(self, session: Session, identity_id: str | None, now: float) -> dict:
        """What the launcher offers this viewer: resume / join / watch, and whether the session is full."""
        server = self.servers.get(session.server_id)
        if not server:
            return {"resume": False, "join": False, "watch": False, "full": True}
        taken = self.seats_taken(session, server, now)
        is_rostered = bool(identity_id) and identity_id in session.roster
        resume = is_rostered and identity_id not in session.connected_players
        free = len(taken) < self.seat_cap(session, server)
        reserved = bool(session.reserved_for) and now < session.reserved_until
        can_join = (free and bool(identity_id) and not is_rostered and identity_id not in taken
                    and (not reserved or identity_id in session.reserved_for))
        watch = server.watchers_max > 0 and session.watchers_allowed and session.watchers < server.watchers_max
        return {"resume": resume, "join": can_join, "watch": watch, "full": not free and not resume}

    def check_player_ticket(self, session: Session, identity_id: str, now: float) -> None:
        """Raise RuleError unless this identity may take (or resume) a player seat now; then hold the seat."""
        with self._lock:
            server = self.server(session.server_id)
            if identity_id in session.roster:
                return  # resume (or another tab of the same player): the game decides
            taken = self.seats_taken(session, server, now)
            if identity_id in taken:
                return
            if session.reserved_for and now < session.reserved_until and identity_id not in session.reserved_for:
                raise RuleError("Seats are reserved for the previous players for a moment.")
            if len(taken) >= self.seat_cap(session, server):
                raise RuleError("Server is full." if server.mode == "singleton" else "This session is full.")
            session.pending[identity_id] = now + PENDING_TICKET_SECONDS

    def check_watcher_ticket(self, session: Session) -> None:
        server = self.server(session.server_id)
        if server.watchers_max <= 0 or not session.watchers_allowed:
            raise RuleError("Watching isn't allowed for this session.", 403)
        if session.watchers >= server.watchers_max:
            raise RuleError("No more watchers fit in this session.")

    # ------------------------------------------------------------------ rematch
    def propose_rematch(self, *, old_session_id, game_id, proposer, settings, watchers_allowed, now) -> RematchOffer:
        with self._lock:
            old = self.closed.get(str(old_session_id))
            if not old or old.game_id != str(game_id):
                raise RuleError("Only a finished session can be rematched.")
            if proposer not in old.roster:
                raise RuleError("Only a player of the finished session can propose a rematch.", 403)
            offer = RematchOffer(
                offer_id=secrets.token_urlsafe(16), old_session_id=old.session_id, game_id=old.game_id,
                proposer=proposer, eligible=list(old.roster), settings=dict(settings),
                watchers_allowed=watchers_allowed, watchers=old.watchers, expires_at=now + REMATCH_OFFER_SECONDS,
                accepted=[proposer], old_host=old.created_by,
            )
            self.offers[offer.offer_id] = offer
            return offer

    def accept_rematch(self, *, offer_id, game_id, identity_id, now) -> RematchOffer:
        """Record an acceptance. Returns the offer; the caller creates the session once 2 people accepted."""
        with self._lock:
            offer = self.offers.get(offer_id)
            if not offer or offer.game_id != str(game_id):
                raise RuleError("Unknown rematch offer.", 404)
            if offer.new_session_id is None and now >= offer.expires_at:
                self.offers.pop(offer_id, None)
                raise RuleError("The rematch offer expired.", 410)
            if identity_id not in offer.eligible:
                raise RuleError("Only previous players can accept.", 403)
            if identity_id not in offer.accepted:
                offer.accepted.append(identity_id)
            return offer


REGISTRY = Registry()
