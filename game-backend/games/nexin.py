"""The checkers game server's link to the matchmaker (nexin_game SDK, docs/matchmaker-spec.md)."""
import os
import threading

from django.conf import settings

from nexin_game import GameServer, MatchmakerClient

from .checkers import initial_board

PLAYERS = (2, 2)
WATCHERS_MAX = 10

_lock = threading.Lock()
_server: GameServer | None = None


def new_state() -> dict:
    return {"board": initial_board(), "current_turn": "black", "must_continue": None, "result": None,
            "rematch": None}


def _on_create(session):
    session.data.update(new_state())


def _on_close(session, reason):
    # The matchmaker closed it (15-min rule); tell anyone still watching.
    from .consumers import broadcast_sync
    broadcast_sync(session.session_id)


def build(client: MatchmakerClient) -> GameServer:
    return GameServer(
        client, name=settings.SERVER_NAME, frontend_url=settings.GAME_FRONTEND_URL, control_url=settings.CONTROL_URL,
        players=PLAYERS, watchers_max=WATCHERS_MAX, roster="locked", connect_path="/checkers",
        on_create=_on_create, on_close=_on_close,
    )


def get() -> GameServer:
    global _server
    with _lock:
        if _server is None:
            _server = build(MatchmakerClient(settings.BACKEND_URL, settings.MATCHMAKING_APP_ID,
                                             settings.MATCHMAKING_SECRET))
        return _server


def set_for_tests(server: GameServer | None) -> None:
    global _server
    _server = server


def start_if_configured() -> None:
    """Called from AppConfig.ready under daphne: register + heartbeat. Off in tests and management commands."""
    if os.environ.get("NEXIN_HEARTBEAT", "1") != "1" or not settings.MATCHMAKING_APP_ID:
        return
    get().start()
