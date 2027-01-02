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
import signal
import threading
import time
import uuid
from dataclasses import dataclass, field

from .client import MatchmakerClient, MatchmakerError

log = logging.getLogger("nexin_game")

CREATOR_TIMEOUT = 60  # a new session whose creator never connects is closed as "game abandoned"
NO_SHOW_TIMEOUT = 60  # a lineup session none of whose humans connected is ended "game abandoned" (F3)
REGISTER_BACKOFF_MAX = 300  # a refused registration (400) is retried after 1x, 2x, 4x ... the heartbeat, up to this
MAX_TEAMS, MAX_SEATS = 4, 24  # launcher lobby layout bounds (matchmaker api/v2/layouts.py; 24: Skimmer 3 x 8 / 4 x 6)
LINEUP_HUMAN_KEYS = {"team", "seat", "identity_id", "name"}
LINEUP_BOT_KEYS = {"team", "seat", "bot"}
ACTIVE_SECONDS = 60  # a player counts as active this long after their last WebSocket message
CLOSED_KEEP_SECONDS = 3600  # finished sessions stay known this long (Play again, rematch, late messages)
ABANDONED = "game abandoned"
LINGER_SECONDS = 60  # after a game, a server with a capacity stays up this long for people still on the result screen
EMPTY_SECONDS = 5 * 60  # the launcher ends a match nobody is connected to after this, unless the game says otherwise
UNUSED_SECONDS = 60  # a server started for a match that never came stops after this
# Nobody of a match has done anything (a tab left open): say so, then end it (owner 2027-01-02: servers "cannot just run
# forever just in case someone wants to play"). One person who plays keeps the match for everyone.
IDLE_WARN_SECONDS, IDLE_END_SECONDS = 10 * 60, 15 * 60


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


def draining_when_exists(path: str):
    """Servers with a capacity (docs/game-servers.md): the pod's preStop hook (nexin_game.drain) creates `path`."""
    return lambda: bool(path) and os.path.exists(path)


def fleet_from_env(env=None) -> dict:
    """GameServer arguments for a pod of an autoscaled fleet (docs/game-servers.md). Nothing set: no limit, as before.
    NEXIN_CAPACITY: games this pod holds at once; NEXIN_POD_IP: its address, for the /p/<address>/ws route;
    NEXIN_DRAIN_FILE: exists once the pod was told to stop; NEXIN_START_ID: the start it was made for (on demand)."""
    env = os.environ if env is None else env
    capacity = int(env.get("NEXIN_CAPACITY") or 0)
    if not capacity:
        return {}
    return {"capacity": capacity, "start_id": env.get("NEXIN_START_ID", ""), "route": env.get("NEXIN_POD_IP", "").replace(".", "-"),
            "draining": draining_when_exists(env.get("NEXIN_DRAIN_FILE", ""))}


def start_status_writer(write, seconds: float = 5) -> threading.Thread:
    """Call `write()` (a write_status) now and every few seconds in the background. It never takes the game down."""
    def loop():
        while True:
            try:
                write()
            except Exception as e:
                log.warning("status file: %s", e)
            time.sleep(seconds)
    t = threading.Thread(target=loop, name="nexin-status", daemon=True)
    t.start()
    return t


def start_from_env(server, env=None) -> None:
    """Start a fleet game's server (registration, heartbeats) and, when NEXIN_STATUS_FILE is set, the status file its
    pod's stop hook waits on (nexin_game.drain)."""
    path = (os.environ if env is None else env).get("NEXIN_STATUS_FILE", "")
    server.start()
    if path:
        start_status_writer(lambda: write_status(path, [server], draining=server.is_draining()), seconds=2)


def write_status(path: str, servers, release: str = "", draining: bool = False, clock=time.time) -> None:
    """Write the live sessions of `servers` to a local JSON file (atomically). deploy.sh reads it with kubectl exec
    to decide whether a draining release is empty and to log which sessions a forced stop ends. A file, not an
    endpoint: nothing new is reachable over the network (CTO X3)."""
    data = {"release": release, "draining": bool(draining), "updated": clock(), "busy": any(s.busy() for s in servers),
            "sessions": [e for s in servers for e in s.status_entries()]}
    tmp = f"{path}.tmp"
    with open(tmp, "w") as f:
        json.dump(data, f)
    os.replace(tmp, path)


def layout_for(lobby, layout_by_setting, settings: dict, players_max: int):
    """The concrete lobby layout for these settings, as the matchmaker resolves it (api/v2/layouts.resolve): teams,
    per_team seat counts, seats, bots, bots_max. None if the game declared no lobby."""
    layout, by, depth = lobby, layout_by_setting, 0
    while by:  # a value's entry is a layout, or (one level down) another {key, layouts} (Skimmer: mode, then teams)
        opts = by.get("layouts") or {}
        v = opts.get(str((settings or {}).get(by["key"])))
        if v is None and depth and opts:  # a missing or unknown second value: that setting's first layout
            v = next(iter(opts.values()))
        by, depth = (v if isinstance(v, dict) and "layouts" in v else None), depth + 1
        if v is None:
            layout = lobby
        elif by is None:
            layout = v
    if layout is None:
        return None
    teams = list(layout.get("teams") or ["Players"])
    if "seats_setting" in layout:
        try:
            total = int((settings or {}).get(layout["seats_setting"]))
        except (TypeError, ValueError):
            total = players_max
    else:
        total = int(layout.get("seats") or players_max)
    total = max(1, min(total, players_max, MAX_SEATS))
    bots = layout.get("bots", "none")
    return {"teams": teams, "per_team": [total // len(teams) + (1 if t < total % len(teams) else 0)
                                         for t in range(len(teams))],
            "seats": total, "bots": bots, "bots_max": 0 if bots == "none" else int(layout.get("bots_max", MAX_SEATS)),
            "watch_bots": layout.get("watch_bots") is True}


def check_lineup(lineup, layout) -> str | None:
    """Why the matchmaker's lineup can't be played (None = fine). The game re-validates what it is told (T2/T4): seats
    inside the layout, one seat per entry, one entry per identity, no more entries than seats or bots than bots_max,
    no unknown keys, at least one human (or, for a `watch_bots` layout, bots only: the creator watches them)."""
    if layout is None:
        return "This game takes no lineup."
    if not isinstance(lineup, list) or not lineup:
        return "lineup must be a non-empty list."
    if len(lineup) > layout["seats"]:
        return "lineup has more entries than seats."
    seats, people, bots = set(), set(), 0
    for e in lineup:
        if not isinstance(e, dict):
            return "lineup entries must be objects."
        is_bot = e.get("bot") is True
        if set(e) != (LINEUP_BOT_KEYS if is_bot else LINEUP_HUMAN_KEYS):
            return "lineup entry has unknown or missing keys."
        t, i = e["team"], e["seat"]
        if any(isinstance(v, bool) or not isinstance(v, int) for v in (t, i)) \
                or not (0 <= t < len(layout["per_team"]) and 0 <= i < layout["per_team"][t]):
            return "lineup seat is outside the layout."
        if (t, i) in seats:
            return "lineup puts two entries in one seat."
        seats.add((t, i))
        if is_bot:
            bots += 1
            continue
        who, name = e["identity_id"], e["name"]
        if not isinstance(who, str) or not 0 < len(who) <= 100 or not isinstance(name, str) or len(name) > 40:
            return "lineup identity or name is invalid."
        if who in people:
            return "lineup has the same player twice."
        people.add(who)
    if bots > layout["bots_max"]:
        return "lineup has too many bots."
    if not people and not (layout.get("watch_bots") and bots):
        return "lineup has no players."
    return None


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
    last_acted: float = 0.0  # when a player last did something (acted)
    idle_warned: bool = False
    data: dict = field(default_factory=dict)  # free for the game (board state, ...)
    lineup: list = field(default_factory=list)  # launched from the launcher lobby: [{team, seat, identity_id, name} |
    #                                             {team, seat, bot: true}]; the roster is exactly its humans (§13)

    def connected_players(self) -> list:
        return [i for i in self.roster if self.connections.get(i, 0) > 0]

    def lineup_entry(self, identity_id: str) -> dict | None:
        return next((e for e in self.lineup if not e.get("bot") and e.get("identity_id") == identity_id), None)


@dataclass(frozen=True)
class Seat:
    session_id: str
    identity_id: str
    name: str
    kind: str
    role: str  # player | watcher
    resumed: bool = False
    team: int | None = None  # lineup sessions: the seat the lobby gave this player (never from the ticket, T3)
    slot: int | None = None


class GameServer:
    def __init__(self, client: MatchmakerClient, *, name: str, frontend_url: str, control_url: str,
                 players: tuple, watchers_max: int = 0, mode: str = "creatable", roster: str = "locked",
                 settings_schema=None, connect_path: str = "", on_create=None, on_close=None, clock=time.time,
                 release: str = "", draining=None, lobby: dict | None = None, layout_by_setting: dict | None = None,
                 roster_locked: bool = True, capacity: int = 0, route: str = "", saving=None,
                 start_id: str = "", on_idle=None, stop_process=None,
                 empty_seconds: int | None = EMPTY_SECONDS, idle_seconds: tuple = (IDLE_WARN_SECONDS, IDLE_END_SECONDS)):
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
        # (session, reason) -> None; the session ended without the game deciding: the matchmaker closed it (15-min
        # rule), or nobody of its lineup connected within NO_SHOW_TIMEOUT. Stop the session's sim loop here (F3).
        self.on_close = on_close
        # launcher lobby (spec §13): the layout the matchmaker's lobby fills, and whether players may drop in mid-game
        self.lobby = lobby
        self.layout_by_setting = layout_by_setting
        self.roster_locked = roster_locked
        self._register_failures = 0
        self._register_retry_at = 0.0
        self.clock = clock
        if release and mode == "singleton":
            # The matchmaker's Registry.register drops every other server of a singleton game on registration (one
            # world per game), so a new release would erase the draining release's world. Fix that before opting in.
            raise ValueError("singleton games can't use release-based deploys yet (matchmaker Registry.register)")
        self.release = release  # image tag: new sessions' connect URLs carry it (?r=<tag>) so players reach this pod
        self._draining = draining  # () -> bool, e.g. draining_from_file(...); None = never drains
        # Autoscaled fleets (docs/game-servers.md): games held at once, 0 = no limit. A server with a capacity is
        # ephemeral: once its games are over it takes no more and is removed, so every game starts on a fresh pod.
        self.capacity = capacity
        self.route = route  # connect URLs carry it (?p=<address>) so players reach this very pod
        self._saving = saving  # () -> bool: results still being written in the background; stopping now would lose them
        # On demand: started by the launcher for one match (its `start_id`). It stops by itself when that is over.
        self.start_id = start_id
        self._born = clock()
        self._closing = False
        self._stop_process = stop_process or (lambda: os.kill(os.getpid(), signal.SIGTERM))
        # (session, seconds left or None) -> None: tell the players that the match ends because nobody plays (None: one
        # of them is back). Giving it switches the idle rule on, so the game must call `acted` on every real input.
        self.on_idle = on_idle
        self.idle_warn_seconds, self.idle_end_seconds = idle_seconds
        # A match may last for days: no rule here has a maximum length. A game whose world must go on without players
        # says so with None, and gives no on_idle (docs/game-servers.md "Long games").
        self.empty_seconds = empty_seconds
        self._starting = 0  # sessions being created right now: they already hold their place
        self._hosted = False
        self.control_token = secrets.token_urlsafe(32)
        self.server_id = None
        self.heartbeat_seconds = 5
        self.sessions: dict[str, Session] = {}
        self._lock = threading.RLock()
        self._stop = threading.Event()
        self._thread = None

    # ------------------------------------------------------------------ registration + heartbeat
    def is_draining(self) -> bool:
        """A newer release took over, the pod was told to stop, or (with a capacity) its games are over: keep serving
        the sessions we have, take no new ones."""
        if self._closing or self.retired():
            return True
        try:
            return bool(self._draining and self._draining())
        except Exception:  # a broken drain check must never stop a live game
            return False

    def retired(self) -> bool:
        """A server with a capacity that has hosted its games: none left, and it takes no more."""
        with self._lock:
            return bool(self.capacity and self._hosted and not self._starting and not self.live_sessions())

    def has_room(self) -> bool:
        with self._lock:
            return not self.capacity or (not self.is_draining()
                                         and len(self.live_sessions()) + self._starting < self.capacity)

    def busy(self) -> bool:
        """Stopping this server now would end a game, lose its last saves, or cut off people still looking at a result."""
        if self._saving and self._saving():
            return True
        now = self.clock()
        with self._lock:
            return bool(self._starting or self.live_sessions()) or any(
                now - max(s.completed_at or 0, s.last_acted) < LINGER_SECONDS
                and any(n > 0 for n in [*s.connections.values(), *s.watchers.values()])
                for s in self.sessions.values() if s.state == "complete")

    def _over(self) -> bool:
        """On demand: nothing left to stay up for. From here on it takes no match (one may be on its way)."""
        with self._lock:
            unused = not self._hosted and not self._starting and self.clock() - self._born > UNUSED_SECONDS
            self._closing = self._closing or bool(self.start_id) and not self.busy() and (unused or self.retired())
            return self._closing

    def load(self) -> dict:
        """For the autoscaler (infra/k8s/fleet/scaler.py), served in-cluster only. Counts, never names."""
        with self._lock:
            return {"capacity": self.capacity, "live": len(self.live_sessions()), "room": self.has_room(),
                    "busy": self.busy(), "draining": self.is_draining()}

    def live_sessions(self) -> list:
        with self._lock:
            return [s for s in self.sessions.values() if s.state != "complete"]

    def status_entries(self) -> list:
        """Live sessions for write_status: game, id, state and the players' names."""
        return [{"game": self.name, "session_id": s.session_id, "state": s.state,
                 "players": [s.names.get(i, "Player") for i in s.roster], "connected": len(s.connected_players())}
                for s in self.live_sessions()]

    def declaration(self) -> dict:
        """What the launcher must know to offer this game: its name, players, modes (settings) and lobby."""
        body = {
            "name": self.name, "frontend_url": self.frontend_url, "mode": self.mode, "roster": self.roster_mode,
            "players": {"min": self.players_min, "max": self.players_max}, "watchers": {"max": self.watchers_max},
            "settings_schema": self.settings_schema, "roster_locked": self.roster_locked,
            # this SDK takes a lobby lineup for a non-roster-locked game and still lets players drop in (spec §13 Q1,
            # feedback 2026-12-17 step 3): the matchmaker opens a lobby for such a game only when this says so (R3)
            "lineup_drop_in": True,
            "empty_seconds": self.empty_seconds or 0,
        }
        if self.lobby is not None:
            body["lobby"] = self.lobby
        if self.layout_by_setting is not None:
            body["layout_by_setting"] = self.layout_by_setting
        return body

    def announce(self, title: str, wait: float = 90, sleep=time.sleep) -> None:
        """Once per deploy, by a short job (docs/game-servers.md): "I'm a game, these are my modes". The launcher keeps
        it, offers the game with no server running, and has one started (`title` names its template) for each match."""
        end = self.clock() + wait
        while True:
            try:
                self.client.post("server/announce", {**self.declaration(), "title": title})
                return
            except (MatchmakerError, OSError) as e:  # the launcher restarts in the same deploy; a refusal (400) is final
                if getattr(e, "status", 0) == 400 or self.clock() >= end:
                    raise
                log.warning("announce: %s; trying again", e)
                sleep(2)

    def register(self) -> None:
        body = self.client.post("server/register", {
            **self.declaration(), "control_url": self.control_url, "control_token": self.control_token,
            "release": self.release, "draining": self.is_draining(), "capacity": self.capacity,
            "start_id": self.start_id})
        self.server_id = body["server_id"]
        self.heartbeat_seconds = int(body.get("heartbeat_seconds") or 5)

    def _try_register(self) -> bool:
        """Register unless a refusal (400) is backing us off. A refusal is logged and retried after 1x, 2x, 4x ... the
        heartbeat (at most REGISTER_BACKOFF_MAX), never in a tight loop (D3). Other errors propagate."""
        now = self.clock()
        if now < self._register_retry_at:
            return False
        try:
            self.register()
        except MatchmakerError as e:
            if e.status != 400:
                raise
            wait = min(REGISTER_BACKOFF_MAX, self.heartbeat_seconds * 2 ** self._register_failures)
            self._register_failures += 1
            self._register_retry_at = now + wait
            log.warning("registration refused (%s); retrying in %ss", e.detail, wait)
            return False
        self._register_failures, self._register_retry_at = 0, 0.0
        return True

    def layout_for(self, settings: dict):
        return layout_for(self.lobby, self.layout_by_setting, settings, self.players_max)

    def snapshot(self) -> list:
        now = self.clock()
        with self._lock:
            return [{
                "session_id": s.session_id, "state": s.state, "settings": s.settings,
                "watchers_allowed": s.watchers_allowed, "roster": list(s.roster), "roster_locked": s.roster_locked,
                "connected_players": s.connected_players(),
                "active_players": [i for i in s.connected_players() if now - s.last_active.get(i, 0) < ACTIVE_SECONDS],
                "watchers": sum(1 for n in s.watchers.values() if n > 0),
                **({"lineup": [dict(e) for e in s.lineup]} if s.lineup else {}),
            } for s in self.sessions.values() if s.state != "complete"]

    def tick(self) -> None:
        """One heartbeat: housekeeping, then send the snapshot (re-registering if the matchmaker forgot us)."""
        now = self.clock()
        no_shows = []
        with self._lock:
            for s in list(self.sessions.values()):
                if s.state == "complete" and now - (s.completed_at or now) > CLOSED_KEEP_SECONDS:
                    self.sessions.pop(s.session_id, None)
                elif s.state == "waiting" and not s.ever_connected and now - s.created_at > CREATOR_TIMEOUT:
                    self._finish(s, ABANDONED)
                elif s.lineup and s.state != "complete" and not s.ever_connected \
                        and now - s.created_at > NO_SHOW_TIMEOUT:
                    self._finish(s, ABANDONED)  # nobody of the lineup came: no bot-only session keeps ticking (F3)
                    no_shows.append(s)
        for s in no_shows:
            if self.on_close:
                self.on_close(s, ABANDONED)
        self._end_idle(now)
        if not self.server_id and not self._try_register():
            return

        def beat():
            return self.client.post("server/heartbeat", {"server_id": self.server_id, "sessions": self.snapshot(),
                                                         "draining": self.is_draining()})
        try:
            reply = beat()
        except MatchmakerError as e:
            if e.status != 404:
                raise
            self.server_id = None
            if not self._try_register():
                return
            reply = beat()
        for item in reply.get("close") or []:
            with self._lock:
                s = self.sessions.get(item.get("session_id"))
                if s and s.state != "complete":
                    s.state, s.complete_reason, s.completed_at = "complete", item.get("reason") or ABANDONED, now
                    if self.on_close:
                        self.on_close(s, s.complete_reason)

    def _end_idle(self, now: float) -> None:
        """Warn, then end, matches in which nobody has done anything for a while. Never plays for anyone."""
        if not self.on_idle:
            return
        for s in self.live_sessions():
            quiet = now - max(s.last_acted, s.created_at)
            if quiet >= self.idle_end_seconds:
                with self._lock:
                    self._finish(s, ABANDONED)
                if self.on_close:
                    self.on_close(s, ABANDONED)
            elif quiet >= self.idle_warn_seconds:
                s.idle_warned = True
                self.on_idle(s, int(self.idle_end_seconds - quiet))

    def start(self) -> None:
        """Register and heartbeat in a background thread until stop(). Errors are logged and retried."""
        def loop():
            while not self._stop.is_set():
                try:
                    self.tick()
                except Exception as e:  # keep going: the matchmaker may be restarting
                    log.warning("heartbeat failed: %s", e)
                if self._over():
                    log.info("no match left: stopping")
                    self._stop_process()
                    return
                # an on-demand server has players waiting for it: no 5 s until the next try
                self._stop.wait(0.2 if self.start_id and not self.server_id else self.heartbeat_seconds)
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
        if "lineup" in body:
            # launched from the launcher lobby: born in progress, roster = the lineup's humans (spec §13). Locked to
            # them for roster-locked games; a non-roster-locked game (Bounty, the mazes) still takes drop-ins up to
            # its seats (feedback 2026-12-17 step 3, CTO L2/L3)
            bad = check_lineup(body["lineup"], self.layout_for(s.settings))
            if bad:
                return 400, {"reason": bad}
            s.lineup = [dict(e) for e in body["lineup"]]
            s.roster = [e["identity_id"] for e in s.lineup if not e.get("bot")]
            s.names = {e["identity_id"]: e["name"] for e in s.lineup if not e.get("bot")}
            s.state, s.roster_locked = "in_progress", self.roster_locked
        with self._lock:  # two starts at once: only one gets the last place, the matchmaker takes the other elsewhere
            if not self.has_room():
                return 409, {"reason": "This server is full.", "full": True}
            self._starting += 1
        try:
            if self.on_create:
                self.on_create(s)
            with self._lock:
                self.sessions[s.session_id] = s
                self._hosted = True
        except SessionRefused as e:
            return 409, {"reason": str(e) or "The game can't start a session right now."}
        finally:
            with self._lock:
                self._starting -= 1
        params = {**({"r": self.release} if self.release else {}), **({"p": self.route} if self.route else {})}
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
                if s.lineup and not s.roster:
                    s.ever_connected = True  # a bot-only lineup ("Watch bots"): its watcher is who had to come (F3)
                return Seat(sid, who, name, t.get("kind", ""), "watcher")
            entry = s.lineup_entry(who) if s.lineup else None
            if s.lineup and entry is None and self.roster_locked:  # a valid ticket, not one of the lobby's (T3)
                raise SeatError("You're not in this game's lineup.")
            resumed = who in s.roster and (not s.lineup or s.ever_connected and who in s.last_active)
            if who not in s.roster:
                if s.roster_locked or len(self._seated(s)) >= self.seat_cap(s):
                    raise SeatError("Server is full." if self.mode == "singleton" else "This session is full.")
                s.roster.append(who)
            if entry is None:
                s.names[who] = name  # lineup sessions keep the lineup's name, never the ticket's
            s.connections[who] = s.connections.get(who, 0) + 1
            s.last_active[who] = now
            s.ever_connected = True
            return Seat(sid, who, s.names.get(who, name), t.get("kind", ""), "player", resumed,
                        entry["team"] if entry else None, entry["seat"] if entry else None)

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

    def acted(self, seat: Seat) -> None:
        """Call when a player really does something (a move, a click, a key), not on pings: keeps an idle match going."""
        s = self.sessions.get(seat.session_id)
        if s is None or seat.role != "player":
            return
        s.last_acted = self.clock()
        if s.idle_warned:
            s.idle_warned = False
            self.on_idle(s, None)

    # ------------------------------------------------------------------------------ game control
    def get(self, session_id: str) -> Session | None:
        return self.sessions.get(session_id)

    def absent_seats(self, session_id: str) -> list:
        """No-show hook for team games (step 4): the lineup's human seats whose player isn't connected now. A bot may
        play such a seat until its player joins (join returns their Seat with team/slot), then hands it back."""
        with self._lock:
            s = self.sessions.get(session_id)
            if not s:
                return []
            return [dict(e) for e in s.lineup if not e.get("bot") and s.connections.get(e["identity_id"], 0) <= 0]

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
        """Multiplayer: returns {offer_id, expires_at}; lobby games add {lobby_id, lobby_url}: send the players there
        (old seats kept, the host Starts). Single-player (Play again), one human, everyone accepted, or a
        non-roster-locked game: {session_id, tickets, watcher_urls} at once (lobby games: old seats, Checkers swapped).
        `watchers` (the Seats watching now, in order) get tickets in their own names, as watcher_urls in that order."""
        body = {"proposer": {"identity_id": seat.identity_id, "name": seat.name}, "settings": settings or {},
                "watchers_allowed": watchers_allowed}
        if watchers is not None:
            body["watchers"] = [{"identity_id": w.identity_id, "name": w.name, "kind": w.kind} for w in watchers]
        return self.client.post(f"server/sessions/{session_id}/rematch", body)

    def accept_rematch(self, offer_id: str, seat: Seat) -> dict:
        """Returns {waiting: true} until 2 people accepted, then {session_id, tickets: {id: url}, watcher_urls}. Lobby
        games: {waiting, lobby_id, lobby_url} until the last previous player accepts, then the session at once."""
        return self.client.post(f"server/rematch/{offer_id}/accept",
                                {"identity": {"identity_id": seat.identity_id, "name": seat.name}})
