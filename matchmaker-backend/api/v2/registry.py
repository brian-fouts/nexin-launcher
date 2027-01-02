"""
In-memory registry of live game servers, their sessions and rematch offers (spec: docs/matchmaker-spec.md).

The game servers are the source of truth for live sessions (D3): every heartbeat carries a full snapshot, and this
registry is rebuilt from it. Nothing here survives a restart, by design: servers get 404 on their next heartbeat,
re-register, and their next snapshot restores their sessions.

All public methods take `now` (seconds, float) so tests control time. Thread-safe (one lock).
"""
from __future__ import annotations

import logging
import re
import secrets
import threading
import uuid
from dataclasses import dataclass, field

from . import layouts

log = logging.getLogger(__name__)

HEARTBEAT_SECONDS = 5
SERVER_TTL_SECONDS = 3 * HEARTBEAT_SECONDS  # missed 3 heartbeats -> gone
GRACE_SECONDS = 5 * 60  # creatable session with no connected players for this long -> complete
PENDING_TICKET_SECONDS = 60  # issued, unused player tickets hold a seat this long
# unlocked roster (Nexin Nebula): a lobby player who hasn't connected keeps their seat this long after the launch (or
# after the first heartbeat a restarted matchmaker sees); then it is free for anyone (docs/tech/nexin-nebula.md J3)
LINEUP_HOLD_SECONDS = 60
PLAYER_TICKET_SECONDS = 60  # = tickets.TICKET_SECONDS: a lobby `go` URL is re-minted after this
REMATCH_OFFER_SECONDS = 60
REMATCH_RESERVE_SECONDS = 60  # >2-player rematch: seats reserved for previous players this long
CLOSED_MEMORY_SECONDS = 60 * 60  # remember closed session ids so stale snapshots can't revive them

ABANDONED = "game abandoned"

# Launcher lobby (docs/matchmaker-spec.md §13, docs/tech/launcher-lobby.md)
LOBBY_PRESENCE_SECONDS = 30  # no poll for this long = left: frees the seat, hands host on (L5)
LOBBY_EMPTY_SECONDS = 120  # nobody present for this long -> closed
LOBBY_CREATOR_SECONDS = 60  # the creator never polled within this -> closed
LOBBY_LIFETIME_SECONDS = 30 * 60  # max age of an unlaunched lobby (L3)
LOBBY_LAUNCHED_SECONDS = 60  # a launched lobby stays readable this long, then goes (F4)
LOBBY_START_GRACE_SECONDS = 3.0  # Start refused this soon after the host changed (arcade room.py)
LOBBIES_MAX = 500  # open lobbies in total (L3)
LOBBIES_PER_CREATOR = 3  # open lobbies one identity may have (L3)
# live launched games one identity may host: a 3rd Start is refused (409) until one ends or is abandoned (CTO advisory,
# docs/tech/castle-squabble.md: one account with many tabs could otherwise run many 10-bot rooms)
LAUNCHED_PER_HOST = 2
LAUNCHED_CAP_MESSAGE = (f"You already have {LAUNCHED_PER_HOST} games running. Finish or leave one, "
                        "then start another.")
LOBBY_MEMBERS_MAX = 64  # present people tracked per lobby (bounded memory)
BOT = "@bot"  # a seat the host gave to a bot


SLUG_MAX = 64
_UUID_RE = re.compile(r"^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$", re.IGNORECASE)


def slugify(name: str) -> str:
    """A game's friendly URL name: 'Castle Squabble' -> 'castle-squabble'. UUIDs in launcher URLs are for sessions
    only (owner 2026-12-13), so a slug never looks like one."""
    slug = re.sub(r"[^a-z0-9]+", "-", str(name).lower()).strip("-")[:SLUG_MAX].strip("-") or "game"
    return f"game-{slug}"[:SLUG_MAX] if _UUID_RE.fullmatch(slug) else slug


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
    drain_only: bool = False  # pre-lobby, let in only because it drained (spec §13 step 8): never serves again
    lobby: dict | None = None  # launcher lobby layout (layouts.validate_layout); None = pre-lobby flow (D1)
    layout_by_setting: dict | None = None  # {key, layouts}: a layout per value of one choice setting
    roster_locked: bool = True  # False: players drop in mid-game (non-roster-locked, owner Q1)
    # the game's SDK plays a lobby lineup for a non-roster-locked game and still takes drop-ins (feedback 2026-12-17
    # step 3). Without it (an older SDK would lock the roster to the lineup) such a game launches at Create (R3).
    lineup_drop_in: bool = False
    capacity: int = 0  # games it holds at once (an autoscaled fleet, docs/game-servers.md); 0 = no limit
    # On demand (docs/game-servers.md): a title is no server but what the game announced about itself ("checkers/
    # game-backend": the template its servers are made from). It is always listed and never holds a session.
    title: str = ""
    empty_seconds: int = GRACE_SECONDS  # a match nobody is connected to ends after this; 0 = never
    start_id: str = ""  # a server started for one match: the start that asked for it (launch.py)

    @property
    def lobby_capable(self) -> bool:
        return self.lobby is not None or self.layout_by_setting is not None

    def layout_for(self, settings: dict) -> dict | None:
        return layouts.resolve(self.lobby, self.layout_by_setting, settings, self.players_max)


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
    played: set = field(default_factory=set)  # identities whose last ticket here was a player's (may_return)
    lineup: list = field(default_factory=list)  # launched from a lobby: the roster is exactly its humans (§13)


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
    lineup: list = field(default_factory=list)  # the lineup it launched with: the rematch keeps (or swaps) its seats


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
    old_lineup: list = field(default_factory=list)  # from the Closed record only
    lobby_id: str | None = None  # the rematch's launcher lobby (lobby games whose players haven't all accepted)


@dataclass
class Member:
    """Someone present in a lobby: their own polls keep them here (presence, L5)."""
    name: str
    last_seen: float
    joined_at: float


@dataclass
class Lobby:
    """A launcher lobby (spec §13): seats fill here; the game session is created only at Start, with the lineup.
    States: open -> starting (one start token) -> launched, or back to open (L1)."""
    lobby_id: str
    game_id: str
    game_name: str
    settings: dict
    watchers_allowed: bool
    layout: dict  # layouts.resolve() result: teams, per_team, seats, bots, bots_max, rules
    creator: str
    created_at: float
    grid: list  # per team, per seat: None (open), an identity id, or BOT
    bots_count: int = 0  # bots: count layouts (the host's bots count; bots take the open seats at Start)
    members: dict = field(default_factory=dict)  # identity_id -> Member
    host: str | None = None
    host_since: float = 0.0
    creator_seen: bool = False
    empty_since: float | None = None
    state: str = "open"  # open | starting | launched
    start_token: str | None = None
    launched_at: float = 0.0
    session_id: str | None = None
    message: str | None = None  # last start failure, shown in the lobby
    names: dict = field(default_factory=dict)  # identity_id -> name for seats held by people not present (rematch)
    reserved_until: float = 0.0  # rematch: seats of previous players who aren't here yet are kept until then
    drop_in: bool = False  # a non-roster-locked game: once launched, people not in the lineup may still join it
    launched_lineup: list = field(default_factory=list)  # the lineup sent to the game (go tickets go to its humans)
    go: dict = field(default_factory=dict)  # identity_id -> (player URL, expiry): minted on that viewer's own poll

    def seated(self) -> list:
        return [c for team in self.grid for c in team if c is not None and c != BOT]

    def name_of(self, pid: str) -> str:
        m = self.members.get(pid)
        return m.name if m else self.names.get(pid, "Player")

    def seat_of(self, identity_id: str) -> tuple | None:
        for t, team in enumerate(self.grid):
            for i, c in enumerate(team):
                if c == identity_id:
                    return t, i
        return None

    def team_counts(self) -> list:
        """Filled seats per team that would play if Start were pressed now (bots included)."""
        if self.layout["bots"] == "fill_on_start":
            return list(self.layout["per_team"])
        n = [sum(1 for c in team if c is not None) for team in self.grid]
        if self.layout["bots"] == "count":
            n[0] += self.bots_count
        return n

    def bots_limit(self) -> int:
        """Most bots the host may have now: the layout's cap and the seats humans don't hold (Bling: 8 - humans)."""
        lay = self.layout
        if lay["bots"] in ("none", "fill_on_start"):
            return 0
        return max(0, min(lay["bots_max"], lay["seats"] - len(self.seated())))

    def bots_now(self) -> int:
        if self.layout["bots"] == "count":
            return self.bots_count
        return sum(1 for team in self.grid for c in team if c == BOT)

    def uneven(self) -> bool:
        n = self.team_counts()
        return len(n) > 1 and (min(n) < 1 or len(set(n)) > 1)

    def watch_bots(self) -> bool:
        """"Watch bots" (Castle balance round 2): nobody is seated and the creator, still here as host, may start a
        bot-only match to watch. Only layouts that say watch_bots (the game plays and logs a lineup of bots only)."""
        return (bool(self.layout.get("watch_bots")) and self.watchers_allowed and not self.seated()
                and self.host is not None and self.host == self.creator and self.creator in self.members)

    def refusal(self) -> str | None:
        """Why Start can't go now (None = OK); the lobby page shows the same text (ported from arcade room.py)."""
        lay = self.layout
        humans = len(self.seated())
        if humans == 0 and not self.watch_bots():
            return "Every seat is empty: sit down first."
        if lay.get("every_team"):  # Castle: a side with nobody on it can't play (a player or a bot each)
            n = self.team_counts()
            if min(n) < 1:
                return f"Put a player or a bot on {lay['teams'][n.index(0)]}."
        if humans == 0:
            return None
        if humans < lay["min_humans"]:
            return f"Needs at least {lay['min_humans']} players."
        if lay["even_teams"] and not lay["fill_button"] and self.uneven():
            n = self.team_counts()
            return f"Teams must be even: add a bot to {lay['teams'][n.index(min(n))]}."
        return None

    def full(self) -> bool:
        """Every seat holds a human or a bot now (fill_on_start's bots come only at Start)."""
        taken = sum(1 for team in self.grid for c in team if c is not None)
        return taken + (self.bots_count if self.layout["bots"] == "count" else 0) >= self.layout["seats"]


def _ids(values) -> list:
    return [str(v) for v in (values or []) if v]


def _clean_lineup(raw) -> list:
    """A lineup as a game reports it in its heartbeat (after a matchmaker restart, R2): only the known keys."""
    out = []
    for e in (raw if isinstance(raw, list) else [])[:layouts.MAX_SEATS]:
        if not isinstance(e, dict) or any(isinstance(e.get(k), bool) or not isinstance(e.get(k), int)
                                          for k in ("team", "seat")):
            continue
        if e.get("bot") is True:
            out.append({"team": e["team"], "seat": e["seat"], "bot": True})
        elif e.get("identity_id"):
            out.append({"team": e["team"], "seat": e["seat"], "identity_id": str(e["identity_id"])[:100],
                        "name": (str(e.get("name") or "Player").strip() or "Player")[:40]})
    return out


def lineup_humans(lineup) -> list:
    return [e["identity_id"] for e in lineup or [] if not e.get("bot") and e.get("identity_id")]


class Registry:
    load_titles = None  # titles.py: () -> the announced titles in the database, read once (they survive a restart)

    def __init__(self):
        self._titles_loaded = False
        self._lock = threading.RLock()
        self.servers: dict[str, GameServer] = {}
        self.sessions: dict[str, Session] = {}
        self.closed: dict[str, Closed] = {}
        self.offers: dict[str, RematchOffer] = {}
        self.lobbies: dict[str, Lobby] = {}

    # ---------------------------------------------------------------- servers
    def register(self, *, game_id, name, frontend_url, control_url, control_token, mode, roster, players_min,
                 players_max, watchers_max, settings_schema, now, release="", draining=False, lobby=None,
                 layout_by_setting=None, roster_locked=True, drain_only=False, lineup_drop_in=False,
                 capacity=0, start_id="", empty_seconds=GRACE_SECONDS) -> GameServer:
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
                registered_at=now, lobby=lobby, layout_by_setting=layout_by_setting, roster_locked=roster_locked,
                drain_only=bool(drain_only), lineup_drop_in=bool(lineup_drop_in),
                capacity=capacity, start_id=start_id, empty_seconds=empty_seconds,
            )
            self.servers[server.server_id] = server
            return server

    def put_title(self, *, game_id, title, now, **declared) -> GameServer:
        """A game announced itself (once per deploy): replaces what it said before."""
        with self._lock:
            sid = f"title-{game_id}"
            old = self.servers.get(sid)
            t = GameServer(server_id=sid, game_id=str(game_id), title=title, control_url="", control_token="", capacity=1,
                           last_heartbeat=float("inf"), registered_at=old.registered_at if old else now, **declared)
            self.servers[sid] = t
            return t

    def title(self, game_id: str) -> GameServer | None:
        self._ensure_titles()
        return self.servers.get(f"title-{game_id}")

    def started(self, start_id: str) -> GameServer | None:
        """The server that start made, once it has registered."""
        return next((s for s in list(self.servers.values()) if s.start_id == start_id), None)

    def _ensure_titles(self) -> None:
        if self._titles_loaded or self.load_titles is None:
            return
        try:
            rows = self.load_titles()
        except Exception as e:  # the database isn't there yet: the next request tries again
            log.warning("titles not loaded: %s", e)
            return
        with self._lock:
            self._titles_loaded = True
            for row in rows:
                if f"title-{row['game_id']}" not in self.servers:  # announced again meanwhile: newer
                    self.put_title(**row)

    def _drop_server(self, server_id: str) -> None:
        self.servers.pop(server_id, None)
        for sid in [s.session_id for s in self.sessions.values() if s.server_id == server_id]:
            self.sessions.pop(sid, None)

    def prune(self, now: float) -> None:
        """Forget servers that stopped heartbeating, expired tickets, offers and old closed-session memory."""
        self._ensure_titles()
        with self._lock:
            for sid in [s.server_id for s in self.servers.values() if now - s.last_heartbeat > SERVER_TTL_SECONDS]:
                self._drop_server(sid)
            for s in self.sessions.values():
                s.pending = {i: exp for i, exp in s.pending.items() if exp > now}
            self.offers = {k: o for k, o in self.offers.items() if o.expires_at > now or o.new_session_id}
            self.closed = {k: c for k, c in self.closed.items() if now - c.at < CLOSED_MEMORY_SECONDS}
            for lobby in list(self.lobbies.values()):  # lobby expiry runs here, never as a scan per poll (L3)
                self._lobby_tick(lobby, now)

    def server(self, server_id: str, game_id: str | None = None) -> GameServer:
        s = self.servers.get(str(server_id))
        if not s or (game_id is not None and s.game_id != str(game_id)):
            raise RuleError("Unknown server: register again.", 404)
        return s

    def live_servers(self, game_id: str, now: float) -> list[GameServer]:
        self.prune(now)
        mine = [s for s in self.servers.values() if s.game_id == str(game_id)]
        return sorted(mine, key=lambda s: bool(s.title))  # the title last: callers describe the game by the last one

    def serving_servers(self, game_id: str, now: float) -> list[GameServer]:
        """Servers that take new sessions, newest first: every live one that isn't draining. If all are draining
        (a new release that crashed), the newest of them, so the game stays playable; never a pre-lobby server that was
        only let in to drain (spec §13 step 8). An on-demand game: its title, which starts a server per match."""
        title = self.title(game_id)
        if title:
            return [title]
        live = [s for _, s in sorted(enumerate(self.live_servers(game_id, now)),
                                     key=lambda p: (p[1].registered_at, p[0]), reverse=True)]
        return [s for s in live if not s.draining] or [s for s in live if not s.drain_only][:1]

    def with_room(self, game_id: str, now: float) -> list[GameServer]:
        """The fleet servers that can take another game: the fullest first (so the others empty and can go), then the
        newest. Empty when every one is full: the autoscaler is adding one."""
        with self._lock:
            servers = [s for s in self.serving_servers(game_id, now) if s.capacity and not s.draining]
            live = {s.server_id: 0 for s in servers}
            for x in self.sessions.values():
                if x.server_id in live:
                    live[x.server_id] += 1
            return sorted((s for s in servers if live[s.server_id] < s.capacity), key=lambda s: -live[s.server_id])

    def game_slugs(self, now: float) -> dict[str, str]:
        """{game_id: slug} for every live game. The slug is the newest server's name, slugified; two games with the
        same slug: the one registered first keeps it, the next gets '-2' and so on. No full prune (cheap enough
        for the invite page): dead servers are skipped."""
        self._ensure_titles()
        first: dict[str, float] = {}
        newest: dict[str, GameServer] = {}
        for s in [s for s in list(self.servers.values()) if self._alive(s, now)]:
            first[s.game_id] = min(first.get(s.game_id, s.registered_at), s.registered_at)
            if s.game_id not in newest or s.registered_at >= newest[s.game_id].registered_at:
                newest[s.game_id] = s
        out: dict[str, str] = {}
        taken: set[str] = set()
        for game_id in sorted(first, key=lambda g: (first[g], g)):
            base = slugify(newest[game_id].name)
            slug, n = base, 1
            while slug in taken:
                n += 1
                slug = f"{base[:SLUG_MAX - len(str(n)) - 1]}-{n}"
            taken.add(slug)
            out[game_id] = slug
        return out

    def resolve_game(self, key: str, now: float) -> str | None:
        """The live game a launcher URL names: its slug, or (old links) its game id. None if no such live game."""
        key = str(key)
        slugs = self.game_slugs(now)
        if key in slugs:
            return key
        return next((g for g, slug in slugs.items() if slug == key.lower()), None)

    # --------------------------------------------------------------- heartbeat
    def heartbeat(self, *, server_id, game_id, snapshots: list[dict], now, draining=None) -> list[dict]:
        """Apply a full snapshot of the server's sessions. Returns sessions the game must close [{id, reason}]."""
        with self._lock:
            server = self.server(server_id, game_id)
            server.last_heartbeat = now
            if draining is not None:
                # A pre-lobby server was only let in because it drained (step 8): it never takes new sessions again.
                server.draining = bool(draining) or server.drain_only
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
                if snap.get("lineup"):  # rebuilt after a restart: the lineup keeps the roster locked (R2) ...
                    session.lineup = _clean_lineup(snap["lineup"])
                    session.roster_locked = session.roster_locked or server.roster_locked  # ... if the game is
                session.connected_players = _ids(snap.get("connected_players"))
                session.active_players = _ids(snap.get("active_players"))
                session.watchers = max(0, int(snap.get("watchers") or 0))
                for identity in session.connected_players:
                    session.pending.pop(identity, None)
                if session.state == "complete":
                    self._close(session, snap.get("complete_reason") or ABANDONED, now)
                    close.append({"session_id": sid, "reason": self.closed[sid].reason})
                    continue
                # 5-minute rule, unless the game says otherwise: creatable sessions only; watchers never count.
                if server.mode == "creatable" and server.empty_seconds and not session.connected_players:
                    if session.empty_since is None:
                        session.empty_since = now
                    elif now - session.empty_since >= server.empty_seconds:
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
            at=now, created_by=session.created_by, lineup=list(session.lineup),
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
                            reserve_seconds: float = 0.0, lineup: list | None = None) -> Session:
        """A session the game just created. With a `lineup` (launched from a lobby) it is born in progress with the
        roster = the lineup's humans, like the game holds it (spec §13): locked to them unless the game is
        non-roster-locked (drop-ins still join, feedback 2026-12-17 step 3)."""
        with self._lock:
            session = Session(
                session_id=str(session_id), game_id=server.game_id, server_id=server.server_id,
                settings=dict(settings), watchers_allowed=watchers_allowed, created_by=creator, created_at=now,
                reserved_for=list(reserved_for or []), reserved_until=now + reserve_seconds if reserved_for else 0.0,
                connect=dict(connect or {}),
            )
            if lineup:
                session.lineup = _clean_lineup(lineup)
                session.roster = lineup_humans(session.lineup)
                session.roster_locked, session.state = server.roster_locked, "in_progress"
                session.played.update(session.roster)
                session.names.update({e["identity_id"]: e["name"] for e in session.lineup if not e.get("bot")})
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

    def is_session(self, session_id: str, now: float) -> bool:
        """A live match or one that ended recently: `/join/<id>` links to it are invite links, not lobbies."""
        if self.live_session(session_id, now) is not None:
            return True
        closed = self.closed.get(session_id)
        return closed is not None and now - closed.at < CLOSED_MEMORY_SECONDS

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
        if server.roster != "unlocked":
            held |= set(lineup_humans(session.lineup))  # a lobby's players keep their seats (non-roster-locked: L3)
        elif now - session.created_at < LINEUP_HOLD_SECONDS:  # J3: a no-show's seat frees up, a leaver's at once
            held |= set(lineup_humans(session.lineup)) & set(session.roster)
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

    def is_rostered_live(self, session: Session, identity_id: str | None, now: float) -> bool:
        """The one "you're in this game" predicate (docs/tech/rejoin.md R1): behind `actions.rejoin`, `you_are_in`,
        `GET me/sessions` and `POST tickets {intent: rejoin}`. True while the session is live (still registered, not
        complete, its server heartbeating) and the identity holds a seat on its reported roster. Only fixed-roster games
        count: not the non-roster-locked ones (registered `roster_locked: false`, e.g. Bounty Hunters; a leaver takes a
        plain Join back, §13 Q1), and an unlocked roster frees a leaver's seat (the SDK drops them), so there only a
        locked session counts. O(1)."""
        if not identity_id or self.sessions.get(session.session_id) is not session or session.state == "complete":
            return False
        server = self.servers.get(session.server_id)
        if not self._alive(server, now) or identity_id not in session.roster or not server.roster_locked:
            return False
        return session.roster_locked or server.roster == "locked"

    def may_return(self, session: Session, identity_id: str | None, now: float) -> bool:
        """A reload of an unlocked-roster game (Nexin Nebula): leaving frees the seat at once, so nobody is "in" the match,
        but someone who came here as a player may come straight back while a seat is free (check_player_ticket still
        decides). Only for `/rejoin/<id>`: no chip, no "Your games". Never for someone who only has the link."""
        if not identity_id or self.sessions.get(session.session_id) is not session or session.state == "complete":
            return False
        server = self.servers.get(session.server_id)
        return self._alive(server, now) and server.roster == "unlocked" and identity_id in session.played

    def my_sessions(self, identity_id: str, now: float) -> list[tuple[Session, GameServer]]:
        """The live sessions this identity is rostered in: one pass over the live sessions, no prune (rejoin.md P2)."""
        with self._lock:
            out = [(s, self.servers[s.server_id]) for s in list(self.sessions.values())
                   if identity_id in s.roster and self.is_rostered_live(s, identity_id, now)]
        return sorted(out, key=lambda x: -x[0].created_at)

    def actions_for(self, session: Session, identity_id: str | None, now: float) -> dict:
        """What the launcher offers this viewer: rejoin / join / watch, and whether the session is full. `resume` is
        the old name of `rejoin`, kept through one deploy (spec §15)."""
        server = self.servers.get(session.server_id)
        if not server:
            return {"rejoin": False, "resume": False, "join": False, "watch": False, "full": True}
        taken = self.seats_taken(session, server, now)
        is_rostered = bool(identity_id) and identity_id in session.roster
        # Rejoin only while they're not connected (owner: "if you disconnect, ... offer a rejoin button"), as the old
        # Resume did, by the heartbeat's connected players. The ticket itself (intent=rejoin) isn't gated on this: a
        # reload hops before the next heartbeat sees the drop. `mine`: they hold the seat (chip, never "full").
        mine = self.is_rostered_live(session, identity_id, now)
        resume = mine and not self.is_connected(session, identity_id)
        free = len(taken) < self.seat_cap(session, server)
        reserved = bool(session.reserved_for) and now < session.reserved_until
        # their own ticket's seat hold (they left before a heartbeat saw them) must not lock them out of their own
        # seat (Checkers 2026-12-13: a host who left could only Watch for 60 s)
        own_hold = bool(identity_id) and session.pending.get(identity_id, 0) > now
        free = free or own_hold
        # a non-roster-locked game keeps a leaver's seat but offers no Rejoin: they take it back with a plain Join
        # ... if one is left: an unlocked roster gives their seat away (J4)
        drop_in_leaver = (is_rostered and not server.roster_locked
                          and identity_id not in session.connected_players
                          and (server.roster != "unlocked" or free or identity_id in taken))
        can_join = drop_in_leaver or (
            free and bool(identity_id) and not is_rostered and (identity_id not in taken or own_hold)
            and (not session.lineup or not server.roster_locked)
            and (not reserved or identity_id in session.reserved_for))
        watch = server.watchers_max > 0 and session.watchers_allowed and session.watchers < server.watchers_max
        return {"rejoin": resume, "resume": resume, "join": can_join, "watch": watch,
                "full": not free and not mine and not drop_in_leaver}

    @staticmethod
    def is_connected(session: Session, identity_id: str | None) -> bool:
        """The last heartbeat saw this identity connected to the session (a socket open in the game)."""
        return bool(identity_id) and identity_id in session.connected_players

    def check_player_ticket(self, session: Session, identity_id: str, now: float) -> None:
        """Raise RuleError unless this identity may take (or resume) a player seat now; then hold the seat."""
        with self._lock:
            server = self.server(session.server_id)
            # an unlocked roster keeps no seat for someone who isn't there: they go through the seat count (J5)
            if identity_id in session.roster and (server.roster != "unlocked" or session.roster_locked
                                                  or self.is_connected(session, identity_id)):
                return  # resume (or another tab of the same player): the game decides
            taken = self.seats_taken(session, server, now)
            if identity_id in taken:
                if server.roster == "unlocked" and not self.is_connected(session, identity_id):
                    session.pending[identity_id] = now + PENDING_TICKET_SECONDS  # the lobby's hold may end first
                return
            if session.lineup and server.roster_locked:  # the lobby filled every seat: nobody else plays (T3)
                raise RuleError("This game's seats are all taken.")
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
                accepted=[proposer], old_host=old.created_by, old_lineup=list(old.lineup),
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

    # ------------------------------------------------------------------- lobbies
    def create_lobby(self, *, server: GameServer, layout: dict, settings: dict, watchers_allowed: bool,
                     creator: dict, now: float) -> Lobby:
        """A new open lobby; the creator is host and takes the first seat. Caps: LOBBIES_MAX in total (429) and
        LOBBIES_PER_CREATOR open per identity (409) (L3)."""
        with self._lock:
            self.prune(now)
            open_ = [lb for lb in self.lobbies.values() if lb.state != "launched"]
            if len(open_) >= LOBBIES_MAX:
                raise RuleError("Too many games are waiting for players right now. Try again in a few minutes.", 429)
            cid = creator["identity_id"]
            if sum(1 for lb in open_ if lb.creator == cid) >= LOBBIES_PER_CREATOR:
                raise RuleError(f"You already have {LOBBIES_PER_CREATOR} games waiting for players.", 409)
            lobby = Lobby(
                lobby_id=str(uuid.uuid4()), game_id=server.game_id, game_name=server.name, settings=dict(settings),
                watchers_allowed=watchers_allowed, layout=layout, creator=cid, created_at=now,
                grid=[[None] * n for n in layout["per_team"]], host=cid, host_since=now,
                drop_in=not server.roster_locked,
            )
            lobby.members[cid] = Member(name=_name(creator), last_seen=now, joined_at=now)
            lobby.grid[0][0] = cid
            if layout["bots"] == "count":  # the create form's "Bots" value, within the cap
                try:
                    want = int(settings.get("bots") or 0)
                except (TypeError, ValueError):
                    want = 0
                lobby.bots_count = max(0, min(want, lobby.bots_limit()))
            self.lobbies[lobby.lobby_id] = lobby
            return lobby

    def lobbies_for_game(self, game_id: str, now: float) -> list[Lobby]:
        self.prune(now)
        return [lb for lb in self.lobbies.values() if lb.game_id == str(game_id) and lb.state != "launched"]

    def _close_lobby(self, lobby: Lobby) -> None:
        self.lobbies.pop(lobby.lobby_id, None)

    def _lobby_tick(self, lobby: Lobby, now: float) -> bool:
        """Apply time: lifetime, presence timeouts, host handover, empty and no-show-creator closes. False = closed."""
        if lobby.state == "launched":
            if now - lobby.launched_at >= LOBBY_LAUNCHED_SECONDS:
                self._close_lobby(lobby)
                return False
            return True
        if now - lobby.created_at >= LOBBY_LIFETIME_SECONDS:
            self._close_lobby(lobby)
            return False
        if lobby.state == "starting":
            return True  # the roster is frozen while the game is called
        if not lobby.creator_seen and now - lobby.created_at >= LOBBY_CREATOR_SECONDS:
            self._close_lobby(lobby)
            return False
        left_at = []
        for pid, m in list(lobby.members.items()):
            if pid == lobby.creator and not lobby.creator_seen:
                continue  # covered by the creator rule above
            if now - m.last_seen > LOBBY_PRESENCE_SECONDS:
                self._lobby_leave(lobby, pid)
                left_at.append(m.last_seen + LOBBY_PRESENCE_SECONDS)
        if now >= lobby.reserved_until:  # rematch: previous players who never came lose their kept seat
            for team in lobby.grid:
                for i, c in enumerate(team):
                    if c is not None and c != BOT and c not in lobby.members:
                        team[i] = None
        if lobby.host not in lobby.members:
            seated = set(lobby.seated())
            nxt = sorted(lobby.members, key=lambda p: (p not in seated, lobby.members[p].joined_at))
            self._set_lobby_host(lobby, nxt[0] if nxt else None, now)
        if lobby.members:
            lobby.empty_since = None
        else:
            if lobby.empty_since is None:  # since the last one left, not since this tick noticed
                lobby.empty_since = max(left_at) if left_at else now
            if now - lobby.empty_since >= LOBBY_EMPTY_SECONDS:
                self._close_lobby(lobby)
                return False
        return True

    @staticmethod
    def _set_lobby_host(lobby: Lobby, pid, now: float) -> None:
        if pid != lobby.host:
            lobby.host, lobby.host_since = pid, now

    @staticmethod
    def _lobby_leave(lobby: Lobby, pid: str) -> None:
        lobby.members.pop(pid, None)
        seat = lobby.seat_of(pid)
        if seat:
            lobby.grid[seat[0]][seat[1]] = None

    def _lobby(self, lobby_id: str, now: float) -> Lobby:
        lobby = self.lobbies.get(lobby_id)
        if lobby is None or not self._lobby_tick(lobby, now):
            raise RuleError("This lobby closed.", 404)
        return lobby

    def _touch(self, lobby: Lobby, who: dict | None, now: float) -> None:
        """A viewer's own poll (or write) = presence. Identity only from the cookie (the caller passes it)."""
        if not who or lobby.state == "launched":
            return
        pid = who["identity_id"]
        m = lobby.members.get(pid)
        if m is None:
            if len(lobby.members) >= LOBBY_MEMBERS_MAX:
                return
            m = lobby.members[pid] = Member(name=_name(who), last_seen=now, joined_at=now)
        m.last_seen = now
        if pid == lobby.creator:
            lobby.creator_seen = True
        lobby.empty_since = None
        if lobby.host is None:
            self._set_lobby_host(lobby, pid, now)

    def lobby_view(self, lobby_id: str, who: dict | None, now: float, mint=None, used=None) -> dict:
        """One viewer's poll. Once launched, a rostered viewer gets their own `go` URL, minted here on their own poll
        by `mint(server, session, identity)` (no I/O, T3); everyone else gets `watch` if watching is allowed."""
        with self._lock:
            lobby = self._lobby(lobby_id, now)
            self._touch(lobby, who, now)
            data = self._lobby_payload(lobby, who["identity_id"] if who else None, now)
            data["go"] = self._lobby_go(lobby, who, now, mint, used) if who and mint else None
            return data

    def _lobby_go(self, lobby: Lobby, who: dict, now: float, mint, used=None) -> str | None:
        """The viewer's player URL: reused while unexpired and unused, re-minted when it expired or was used (a
        rostered player who left gets straight back into their own seat); none while they are connected or once the
        session is gone. `used(url)` says whether a URL's ticket was redeemed."""
        pid = who["identity_id"]
        if lobby.state != "launched" or pid not in lineup_humans(lobby.launched_lineup):
            return None
        session = self.sessions.get(lobby.session_id or "")
        server = self.servers.get(session.server_id) if session else None
        if session is None or server is None or pid in session.connected_players:
            return None
        url, exp = lobby.go.get(pid, (None, 0.0))
        if url is None or exp <= now + 1 or (used is not None and used(url)):
            name = lobby.name_of(pid)
            url = mint(server, session, {"identity_id": pid, "name": name, "kind": who.get("kind") or "alias"})
            exp = now + PLAYER_TICKET_SECONDS
            lobby.go[pid] = (url, exp)
        return url

    def _writable(self, lobby_id: str, who: dict, now: float) -> Lobby:
        lobby = self._lobby(lobby_id, now)
        if lobby.state != "open":
            raise RuleError("The game is starting.", 409)
        self._touch(lobby, who, now)
        if who["identity_id"] not in lobby.members:
            raise RuleError("This lobby is full of people.", 409)
        return lobby

    def _host_only(self, lobby: Lobby, who: dict, what: str) -> None:
        if lobby.host != who["identity_id"]:
            raise RuleError(f"Only the host can {what}.", 403)

    def lobby_sit(self, lobby_id: str, who: dict, team, seat, now: float) -> tuple[dict, str | None]:
        """Take a seat (moving from your old one) in one locked step (L2). Returns (payload, start token if the lobby
        auto-starts now that it is full)."""
        with self._lock:
            lobby = self._writable(lobby_id, who, now)
            pid = who["identity_id"]
            t, i = self._cell(lobby, team, seat)
            cell = lobby.grid[t][i]
            if cell == pid:
                return self._lobby_payload(lobby, pid, now), None
            if cell == BOT:
                raise RuleError("A bot is in that seat.", 409)
            if cell is not None:
                raise RuleError("Someone is sitting there.", 409)
            old = lobby.seat_of(pid)
            if lobby.layout["bots"] == "count" and old is None and lobby.full():
                if lobby.bots_count <= 0:
                    raise RuleError("Every seat is taken.", 409)
                lobby.bots_count -= 1  # a human sitting in a full lobby sends one bot home (Bling)
            if old:
                lobby.grid[old[0]][old[1]] = None
            lobby.grid[t][i] = pid
            token = None
            if lobby.layout["auto_start_when_full"] and lobby.full() and lobby.refusal() is None:
                token = self._begin_start(lobby)
            return self._lobby_payload(lobby, pid, now), token

    def lobby_stand(self, lobby_id: str, who: dict, now: float) -> dict:
        with self._lock:
            lobby = self._writable(lobby_id, who, now)
            seat = lobby.seat_of(who["identity_id"])
            if seat:
                lobby.grid[seat[0]][seat[1]] = None
            return self._lobby_payload(lobby, who["identity_id"], now)

    def lobby_bot(self, lobby_id: str, who: dict, team, seat, on, now: float) -> dict:
        """bots: seat layouts. The host puts a bot in an open seat (on=True) or takes one out."""
        with self._lock:
            lobby = self._writable(lobby_id, who, now)
            self._host_only(lobby, who, "seat bots")
            if lobby.layout["bots"] != "seat":
                raise RuleError("This game doesn't take bots in seats.", 400)
            if not isinstance(on, bool):
                raise RuleError("on must be true or false.", 400)
            t, i = self._cell(lobby, team, seat)
            cell = lobby.grid[t][i]
            if on:
                if cell == BOT:
                    pass
                elif cell is not None:
                    raise RuleError("Someone is sitting there.", 409)
                elif lobby.bots_now() >= lobby.layout["bots_max"]:
                    raise RuleError("No more bots fit.", 409)
                else:
                    lobby.grid[t][i] = BOT
            elif cell == BOT:
                lobby.grid[t][i] = None
            elif cell is not None:
                raise RuleError("A player is sitting there.", 409)
            return self._lobby_payload(lobby, who["identity_id"], now)

    def lobby_bots(self, lobby_id: str, who: dict, count, now: float) -> dict:
        """bots: count layouts. The host sets how many bots play (at most bots_max and the seats humans leave)."""
        with self._lock:
            lobby = self._writable(lobby_id, who, now)
            self._host_only(lobby, who, "change the bots")
            if lobby.layout["bots"] != "count":
                raise RuleError("This game doesn't take a bots count.", 400)
            if isinstance(count, bool) or not isinstance(count, int) or count < 0:
                raise RuleError("count must be a whole number.", 400)
            if count > lobby.bots_limit():
                raise RuleError(f"At most {lobby.bots_limit()} bots fit.", 409)
            lobby.bots_count = count
            return self._lobby_payload(lobby, who["identity_id"], now)

    def lobby_start(self, lobby_id: str, who: dict, now: float) -> str:
        """The host's Start: checks the start rule and takes the start token (open -> starting). The caller calls the
        game outside the lock, then finish_lobby_start (L1)."""
        with self._lock:
            lobby = self._writable(lobby_id, who, now)
            self._host_only(lobby, who, "start the game")
            wait = LOBBY_START_GRACE_SECONDS - (now - lobby.host_since)
            if wait > 0:
                raise RuleError("You just became host: check the seats, then press Start.", 409)
            reason = lobby.refusal()
            if reason:
                raise RuleError(reason, 409)
            if self._launched_by(who["identity_id"], now) >= LAUNCHED_PER_HOST:
                raise RuleError(LAUNCHED_CAP_MESSAGE, 409)
            if lobby.layout["fill_button"] and lobby.uneven():
                self._fill_bots(lobby)
            return self._begin_start(lobby)

    def _launched_by(self, pid: str, now: float) -> int:
        """Live games `pid` launched from a lobby as host: sessions not yet complete on a live server, plus lobbies of
        theirs being started right now. Ended and abandoned sessions are gone from `sessions` (closed)."""
        live = sum(1 for s in self.sessions.values()
                   if s.created_by == pid and s.lineup and s.state != "complete"
                   and self._alive(self.servers.get(s.server_id), now))
        return live + sum(1 for lb in self.lobbies.values() if lb.state == "starting" and lb.host == pid)

    @staticmethod
    def _fill_bots(lobby: Lobby) -> None:
        """Fill with bots (CTF, arcade room.fill_bots): bots go into open seats of the smaller teams until every team
        plays as many as the biggest (at least 1). Seated humans and bots stay where they are."""
        n = lobby.team_counts()
        want = max(1, max(n, default=0))
        for t, team in enumerate(lobby.grid):
            for i, c in enumerate(team):
                if n[t] >= want:
                    break
                if c is None:
                    team[i] = BOT
                    n[t] += 1

    def _begin_start(self, lobby: Lobby) -> str:
        lobby.state = "starting"
        lobby.start_token = secrets.token_urlsafe(16)
        lobby.message = None
        return lobby.start_token

    def lobby_launch_info(self, lobby_id: str, token: str) -> dict | None:
        """What the token holder needs to call the game: lineup, host, settings. None if the token is stale."""
        with self._lock:
            lobby = self.lobbies.get(lobby_id)
            if lobby is None or lobby.state != "starting" or lobby.start_token != token:
                return None
            lobby.launched_lineup = self.lineup(lobby)
            host = lobby.host if lobby.host in lobby.members else (lobby.seated() or [lobby.creator])[0]
            m = lobby.members.get(host)
            return {"game_id": lobby.game_id, "settings": dict(lobby.settings),
                    "watchers_allowed": lobby.watchers_allowed, "lineup": lobby.launched_lineup,
                    "creator": {"identity_id": host, "name": m.name if m else lobby.name_of(host)}}

    def lineup(self, lobby: Lobby) -> list:
        """[{team, seat, identity_id, name} | {team, seat, bot: true}] for the control call (T1): seated humans, plus
        bots per the layout (seat: placed bots; count: the open seats in order; fill_on_start: every open seat)."""
        mode = lobby.layout["bots"]
        bots_left = lobby.bots_count if mode == "count" else 0
        out = []
        for t, team in enumerate(lobby.grid):
            for i, c in enumerate(team):
                if c == BOT:
                    out.append({"team": t, "seat": i, "bot": True})
                elif c is not None:
                    out.append({"team": t, "seat": i, "identity_id": c, "name": lobby.name_of(c)})
                elif mode == "fill_on_start" or bots_left > 0:
                    bots_left -= 1
                    out.append({"team": t, "seat": i, "bot": True})
        return out

    def finish_lobby_start(self, lobby_id: str, token: str, now: float, *, session_id: str | None = None,
                           message: str = "Couldn't start, try again.") -> bool:
        """starting -> launched (session_id given) or back to open with a generic message. Only the token holder."""
        with self._lock:
            lobby = self.lobbies.get(lobby_id)
            if lobby is None or lobby.state != "starting" or lobby.start_token != token:
                return False
            lobby.start_token = None
            if session_id:
                lobby.state, lobby.session_id, lobby.launched_at = "launched", str(session_id), now
            else:
                lobby.state, lobby.message = "open", message
                for m in lobby.members.values():  # the call took a while: nobody counts as gone for it
                    m.last_seen = max(m.last_seen, now - LOBBY_PRESENCE_SECONDS / 2)
            return True

    # ----------------------------------------------------------- rematch lobbies
    def rematch_lobby(self, *, server: GameServer, layout: dict, offer: RematchOffer, names: dict,
                      now: float, store: bool) -> Lobby:
        """The rematch's lobby, old seats and bots pre-filled (Checkers swaps sides: layout `rematch: swap_teams`),
        seats of previous players kept REMATCH_RESERVE_SECONDS. `store=False`: a throwaway lobby for a direct launch
        (everyone accepted), whose lineup() is the new lineup. Caps: only the total (a rematch isn't a new create)."""
        with self._lock:
            if store and sum(1 for lb in self.lobbies.values() if lb.state != "launched") >= LOBBIES_MAX:
                raise RuleError("Too many games are waiting for players right now. Try again in a few minutes.", 429)
            cid = offer.proposer
            lobby = Lobby(
                lobby_id=str(uuid.uuid4()), game_id=server.game_id, game_name=server.name,
                settings=dict(offer.settings), watchers_allowed=offer.watchers_allowed, layout=layout, creator=cid,
                created_at=now, grid=[[None] * n for n in layout["per_team"]], host=cid, host_since=now,
                reserved_until=now + REMATCH_RESERVE_SECONDS, drop_in=not server.roster_locked,
            )
            old = offer.old_lineup or [{"team": 0, "seat": i, "identity_id": p} for i, p in enumerate(offer.eligible)]
            placed = layouts.rematch_seats(old, layout)
            for e in placed:
                if e.get("bot"):
                    if layout["bots"] == "seat":
                        lobby.grid[e["team"]][e["seat"]] = BOT
                    elif layout["bots"] == "count":
                        lobby.bots_count += 1
                elif e["identity_id"] in offer.eligible:
                    lobby.grid[e["team"]][e["seat"]] = e["identity_id"]
                    lobby.names[e["identity_id"]] = _name({"name": names.get(e["identity_id"]) or e.get("name")})
            if lobby.drop_in:  # who dropped in mid-game (not in the old lineup) keeps a seat too, while seats last
                open_ = [(t, i) for t, team in enumerate(lobby.grid) for i, c in enumerate(team) if c is None]
                for pid in [p for p in offer.eligible if lobby.seat_of(p) is None][:len(open_)]:
                    t, i = open_.pop(0)
                    lobby.grid[t][i] = pid
                    if names.get(pid):
                        lobby.names[pid] = _name({"name": names[pid]})
            if layout["bots"] == "count":
                lobby.bots_count = min(lobby.bots_count, lobby.bots_limit())
            lobby.members[cid] = Member(name=lobby.names.get(cid) or _name({"name": names.get(cid)}), last_seen=now,
                                        joined_at=now)
            if store:
                self.lobbies[lobby.lobby_id] = lobby
            return lobby

    def rematch_lobby_name(self, lobby_id: str, identity_id: str, name, now: float) -> None:
        """Someone who dropped in mid-game accepts: only now is their name known, and without it they would play the
        rematch as "Player". Only for games with an unlocked roster (Nexin Nebula): the others stay as they were."""
        with self._lock:
            lobby = self.lobbies.get(lobby_id)
            server = next(iter(self.serving_servers(lobby.game_id, now)), None) if lobby else None
            if server is not None and server.roster == "unlocked" and lobby.names.get(identity_id, "Player") == "Player":
                lobby.names[identity_id] = _name({"name": name})

    def rematch_lobby_start(self, lobby_id: str, now: float) -> str | None:
        """Everyone accepted: the roster is already full, so the rematch lobby starts without waiting for the host
        (no grace, no host check). None if it isn't open or its start rule fails (the host starts it then)."""
        with self._lock:
            lobby = self.lobbies.get(lobby_id)
            if lobby is None or not self._lobby_tick(lobby, now) or lobby.state != "open" or lobby.refusal():
                return None
            if lobby.layout["fill_button"] and lobby.uneven():
                self._fill_bots(lobby)
            return self._begin_start(lobby)

    def lobby_go(self, lobby_id: str, who: dict, now: float, mint, used=None) -> str | None:
        with self._lock:
            lobby = self.lobbies.get(lobby_id)
            return self._lobby_go(lobby, who, now, mint, used) if lobby else None

    @staticmethod
    def _cell(lobby: Lobby, team, seat) -> tuple:
        if any(isinstance(v, bool) or not isinstance(v, int) for v in (team, seat)):
            raise RuleError("team and seat must be numbers.", 400)
        if not (0 <= team < len(lobby.grid) and 0 <= seat < len(lobby.grid[team])):
            raise RuleError("No such seat.", 400)
        return team, seat

    def _lobby_payload(self, lobby: Lobby, me: str | None, now: float) -> dict:
        """What one viewer sees (T4): per seat only {team, seat, name, host, bot, you}; never identity ids, server,
        URLs, tickets or the start token."""
        lay = lobby.layout
        name = lobby.name_of
        seats = [[{"team": t, "seat": i, "name": None if c is None else ("Bot" if c == BOT else name(c)),
                   "host": c is not None and c == lobby.host, "bot": c == BOT, "you": me is not None and c == me}
                  for i, c in enumerate(team)] for t, team in enumerate(lobby.grid)]
        seated = set(lobby.seated())
        standing = [m.name for pid, m in sorted(lobby.members.items(), key=lambda p: p[1].joined_at)
                    if pid not in seated]
        is_host = me is not None and me == lobby.host
        return {
            "lobby_id": lobby.lobby_id, "game_id": lobby.game_id, "game_name": lobby.game_name, "state": lobby.state,
            "settings": dict(lobby.settings), "watchers_allowed": lobby.watchers_allowed,
            "layout": {**{k: lay[k] for k in ("teams", "per_team", "seats", "bots", "bots_max", "min_humans",
                                              "even_teams", "fill_button", "auto_start_when_full")},
                       "watch_bots": bool(lay.get("watch_bots"))},
            # Start now plays bots only, for the creator to watch (open); or it did (launched: the creator's Watch)
            "watch_bots": (lobby.watch_bots() if lobby.state == "open"
                           else lobby.state == "launched" and bool(lobby.launched_lineup)
                           and not lineup_humans(lobby.launched_lineup)),
            "seats": seats, "standing": standing, "bots": lobby.bots_now(), "bots_limit": lobby.bots_limit(),
            "host": name(lobby.host) if lobby.host else None,
            "you": None if me is None else {"host": is_host, "seated": me in seated},
            "start_in": round(max(0.0, LOBBY_START_GRACE_SECONDS - (now - lobby.host_since)), 1),
            "refusal": lobby.refusal(), "fill": lay["fill_button"] and lobby.uneven(), "full": lobby.full(),
            "message": lobby.message,
            # launched: the session (for Watch); `go` is added per viewer by lobby_view
            "session_id": lobby.session_id if lobby.state == "launched" else None,
            "watch": (lobby.state == "launched" and lobby.watchers_allowed
                      and (me is None or me not in lineup_humans(lobby.launched_lineup))),
            # launched non-roster-locked game: someone not in the lineup may still drop in (the match's Join)
            "drop_in": (lobby.state == "launched" and lobby.drop_in
                        and (me is None or me not in lineup_humans(lobby.launched_lineup))),
            "go": None,
        }

    def lobby_row(self, lobby: Lobby) -> dict:
        """A waiting lobby on the game page ("Lobby n/m")."""
        host = lobby.members.get(lobby.host) if lobby.host else None
        return {"lobby_id": lobby.lobby_id, "state": lobby.state, "settings": dict(lobby.settings),
                "players": {"count": len(lobby.seated()), "max": lobby.layout["seats"]},
                "host": host.name if host else None}


def _name(who: dict) -> str:
    return (" ".join(str(who.get("name") or "").split()) or "Player")[:24]


REGISTRY = Registry()
