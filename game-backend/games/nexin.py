"""The checkers game server's link to the matchmaker (nexin_game SDK, docs/matchmaker-spec.md)."""
import os
import threading

from django.conf import settings

from nexin_game import GameServer, MatchmakerClient, SessionRefused, fleet_from_env, start_from_env

from .checkers import initial_board

PLAYERS = (2, 2)
WATCHERS_MAX = 10
COLORS = ("black", "red")  # lineup team 0 = Black (moves first), team 1 = Red
# The launcher lobby fills the seats (docs/matchmaker-spec.md §13): two sides, one seat each; an open seat at Start
# becomes the bot ("Start with 1 bot?"); a rematch swaps the sides.
LOBBY = {"teams": ["Black", "Red"], "seats": 2, "bots": "fill_on_start", "bots_max": 1, "rematch": "swap_teams"}

_lock = threading.Lock()
_server: GameServer | None = None


def new_state(lineup: list) -> dict:
    """A game from the launcher lobby's lineup (docs/matchmaker-spec.md §13 step 5).
    phase: starting (until the lineup's humans are here, at most consumers.STARTING_SECONDS) -> playing -> ended.
    colors: identity id -> "black"|"red" (never sent to clients); bot: the colour the bot plays, else None;
    ply: hops played so far (the bot drops a search result if it changed meanwhile, CTO B4)."""
    colors, bot = {}, None
    for e in lineup:
        color = COLORS[e["team"]]
        if e.get("bot"):
            bot = color
        else:
            colors[e["identity_id"]] = color
    return {"board": initial_board(), "current_turn": "black", "must_continue": None, "result": None,
            "rematch": None, "phase": "starting", "colors": colors, "bot": bot, "ply": 0, "start_waited": False}


def _on_create(session):
    if not session.lineup:  # Checkers only starts from the launcher lobby: the lobby picks sides and the bot
        raise SessionRefused("Checkers starts from the launcher lobby.")
    session.data.update(new_state(session.lineup))


def _on_idle(session, seconds):
    """Nobody has moved for a while (or someone is back: None): the status line says when the match ends."""
    session.data["idle"] = seconds
    from .consumers import broadcast_sync
    broadcast_sync(session.session_id)


def _on_close(session, reason):
    # The matchmaker closed it (everyone gone for 5 min), nobody moved for 15 min, or nobody of the lineup came (60 s, F3); tell anyone still watching.
    from .consumers import broadcast_sync, cancel_bot_threadsafe, cancel_starting_threadsafe
    cancel_bot_threadsafe(session.session_id)
    cancel_starting_threadsafe(session.session_id)
    broadcast_sync(session.session_id)


def build(client: MatchmakerClient) -> GameServer:
    # The roster is the lineup's humans, locked from creation (the SDK seats only them, T3).
    return GameServer(
        client, name=settings.SERVER_NAME, frontend_url=settings.GAME_FRONTEND_URL, control_url=settings.CONTROL_URL,
        players=PLAYERS, watchers_max=WATCHERS_MAX, roster="locked", connect_path="/checkers",
        on_create=_on_create, on_close=_on_close, on_idle=_on_idle, lobby=LOBBY,
        **fleet_from_env(),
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
    start_from_env(get())
