"""Hold'em's link to the matchmaker (nexin_game SDK, docs/matchmaker-spec.md §9, §13): 2–9 players, watchers, locked
roster (a disconnected player keeps their seat; the launcher offers Resume). The table fills in the launcher lobby:
one list of `max_players` seats, no bots, at least 2 players, starts by itself when full (or when the host Starts)."""
import os
import threading

from django.conf import settings

from nexin_game import GameServer, MatchmakerClient, SessionRefused, fleet_from_env, start_from_env

from .game import Game
from .options import SCHEMA, resolve

WATCHERS_MAX = 20
LOBBY = {"teams": ["Players"], "seats_setting": "max_players", "bots": "none", "min_humans": 2,
         "auto_start_when_full": True}
_lock = threading.Lock()
_server: GameServer | None = None


def _on_create(session):
    if not session.lineup:  # Hold'em only starts from the launcher lobby: the lobby seats the players
        raise SessionRefused("Hold'em starts from the launcher lobby.")
    session.data["game"] = Game(session.session_id, resolve(session.settings), session.creator_id, session.lineup)


def _on_close(session, reason):
    """The session ended without the game deciding: nobody connected for 5 minutes, nobody did anything for 15, or
    nobody of the lineup came within 60 s (F3). The table's actor sees the game ended and stops on its own."""
    g = session.data.get("game")
    if g and g.state != "ended":
        g.state = "ended"
        g.result = {"reason": reason, "places": []}
        g.dirty = True


def _on_idle(session, seconds):
    """No person has done anything for a while (or one is back: None): the message line says when the table closes."""
    g = session.data.get("game")
    minutes = None if seconds is None else -(-seconds // 60)
    if g and g.idle != minutes:
        g.idle = minutes
        g.dirty = True


def _saving() -> bool:
    """Hands or results still on their way to the database (actor.py `_later`), or a result its table hasn't seen yet."""
    from .actor import ACTORS
    return any(a.saving() or a.owes_result() for a in list(ACTORS.values()))


def build(client: MatchmakerClient) -> GameServer:
    return GameServer(client, name=settings.SERVER_NAME, frontend_url=settings.GAME_FRONTEND_URL,
                      control_url=settings.CONTROL_URL, players=(2, 9), watchers_max=WATCHERS_MAX, roster="locked",
                      connect_path="/", on_create=_on_create, on_close=_on_close, on_idle=_on_idle, settings_schema=SCHEMA,
                      lobby=LOBBY, saving=_saving, **fleet_from_env())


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
    start_from_env(get())
