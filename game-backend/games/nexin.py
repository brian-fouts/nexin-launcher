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
    # phase: lobby (seats open, host picks sides, Start) -> playing -> ended (docs/checkers-design.md §1).
    # colors: identity id -> "black"|"red" (never sent to clients); bot: the colour a bot plays, else None;
    # lobby_since: server clock when the current host took the host seat (Start grace runs from it);
    # ply: hops played so far (the bot drops a search result if it changed meanwhile, CTO B4).
    return {"board": initial_board(), "current_turn": "black", "must_continue": None, "result": None,
            "rematch": None, "phase": "lobby", "host": None, "lobby_since": None, "colors": {}, "bot": None,
            "ply": 0}


def _on_create(session):
    session.data.update(new_state())


def _on_close(session, reason):
    # The matchmaker closed it (15-min rule); tell anyone still watching.
    from .consumers import broadcast_sync, cancel_bot_threadsafe
    cancel_bot_threadsafe(session.session_id)
    broadcast_sync(session.session_id)


def build(client: MatchmakerClient) -> GameServer:
    # roster "unlocked" until Start: a player leaving the lobby frees their seat (CTO L1); Start locks it for good.
    return GameServer(
        client, name=settings.SERVER_NAME, frontend_url=settings.GAME_FRONTEND_URL, control_url=settings.CONTROL_URL,
        players=PLAYERS, watchers_max=WATCHERS_MAX, roster="unlocked", connect_path="/checkers",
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
