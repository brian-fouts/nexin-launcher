"""Hold'em's link to the matchmaker (nexin_game SDK, docs/matchmaker-spec.md §9): 2–9 players, watchers, locked
roster (a disconnected player keeps their seat; the launcher offers Resume)."""
import os
import threading

from django.conf import settings

from nexin_game import GameServer, MatchmakerClient

from .game import Game
from .options import SCHEMA, resolve

WATCHERS_MAX = 20
_lock = threading.Lock()
_server: GameServer | None = None


def _on_create(session):
    session.data["game"] = Game(session.session_id, resolve(session.settings), session.creator_id)


def _on_close(session, reason):
    """The matchmaker closed the session (nobody connected for 15 minutes)."""
    g = session.data.get("game")
    if g and g.state != "ended":
        g.state = "ended"
        g.result = {"reason": reason, "places": []}


def build(client: MatchmakerClient) -> GameServer:
    return GameServer(client, name=settings.SERVER_NAME, frontend_url=settings.GAME_FRONTEND_URL,
                      control_url=settings.CONTROL_URL, players=(2, 9), watchers_max=WATCHERS_MAX, roster="locked",
                      connect_path="/", on_create=_on_create, on_close=_on_close, settings_schema=SCHEMA)


def get() -> GameServer:
    global _server
    with _lock:
        if _server is None:
            _server = build(MatchmakerClient(settings.BACKEND_URL, settings.MATCHMAKING_APP_ID,
                                             settings.MATCHMAKING_SECRET))
        return _server


def set_for_tests(server):
    global _server
    _server = server


def start_if_configured() -> None:
    if os.environ.get("NEXIN_HEARTBEAT", "1") != "1" or not settings.MATCHMAKING_APP_ID:
        return
    get().start()
