"""Tower Defense's link to the matchmaker (nexin_game SDK, docs/matchmaker-spec.md §9): one player, watchers."""
import os
import threading

from django.conf import settings

from nexin_game import GameServer, MatchmakerClient

from .sim import Game

WATCHERS_MAX = 10
_lock = threading.Lock()
_server: GameServer | None = None


def _on_create(session):
    session.data["game"] = Game()
    session.data["watchers"] = {}  # channel name -> watcher name (shown as "spectating")


def build(client: MatchmakerClient) -> GameServer:
    return GameServer(client, name=settings.SERVER_NAME, frontend_url=settings.GAME_FRONTEND_URL,
                      control_url=settings.CONTROL_URL, players=(1, 1), watchers_max=WATCHERS_MAX, roster="locked",
                      connect_path="/", on_create=_on_create)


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
