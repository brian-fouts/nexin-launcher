"""A game backend's link to the matchmaker: one nexin_game GameServer for the one game this process serves
(settings.GAME_SPEC), registered with its own app credentials (MATCHMAKING_APP_ID / MATCHMAKING_SECRET, the same names
every game backend uses). Without credentials the game is simply not offered."""
import os

from django.conf import settings
from django.utils.module_loading import import_string

from nexin_game import GameServer, MatchmakerClient

from .spec import GameSpec

WATCHERS_MAX = 10
_server: list = []  # [] = not built yet, [None] = no credentials, [GameServer]


def spec() -> GameSpec:
    return import_string(settings.GAME_SPEC)


def _on_close(session, reason):
    from .room import ROOMS
    room = ROOMS.get(session.session_id)
    if room:
        room.closed_by_matchmaker(reason)


def build(s: GameSpec, client: MatchmakerClient) -> GameServer:
    return GameServer(client, name=s.name, frontend_url=settings.FRONTEND_URL, control_url=f"{settings.CONTROL_URL}/",
                      players=s.players, watchers_max=WATCHERS_MAX, roster="locked", connect_path="",
                      on_close=_on_close, settings_schema=s.schema)


def credentials() -> tuple:
    return os.environ.get("MATCHMAKING_APP_ID", ""), os.environ.get("MATCHMAKING_SECRET", "")


def server() -> GameServer | None:
    if not _server:
        app_id, secret = credentials()
        _server.append(build(spec(), MatchmakerClient(settings.BACKEND_URL, app_id, secret))
                       if app_id and secret else None)
    return _server[0]


def set_for_tests(srv) -> None:
    """srv: a GameServer (or fake); None = no server; ... = forget, so the next server() call builds again."""
    _server.clear()
    if srv is not ...:
        _server.append(srv)


def start_if_configured() -> None:
    if os.environ.get("NEXIN_HEARTBEAT", "1") != "1":
        return
    s = server()
    if s is not None:
        s.start()
