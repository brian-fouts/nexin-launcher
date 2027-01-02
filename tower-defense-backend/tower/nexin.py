"""Tower Defense's link to the matchmaker (nexin_game SDK, docs/matchmaker-spec.md §9): one player, watchers."""
import os
import threading

from django.conf import settings

from nexin_game import GameServer, MatchmakerClient, fleet_from_env, start_from_env

from .sim import Game, load_config

WATCHERS_MAX = 10
# Launcher lobby layout (docs/matchmaker-spec.md §13 step 7): one seat, so the roster is full at Create and the
# matchmaker opens no lobby; Create returns the game URL at once, as before.
LOBBY = {"teams": ["Player"], "seats": 1, "bots": "none"}
_lock = threading.Lock()
_server: GameServer | None = None


def settings_schema() -> list:
    """Options on the launcher's create form (owner, 2026-11-30: the debug start is a parameter for starting the
    game, not a menu in it). Defaults are a normal game."""
    rules = load_config()["rules"]
    return [
        {"key": "start_wave", "type": "number", "label": "Starting wave", "min": 1, "max": rules["endlessLevel"],
         "default": 1},
        {"key": "start_gold", "type": "number", "label": "Starting gold", "min": 0, "max": 10 ** 9,
         "default": rules["startingGold"]},
    ]


def new_game(chosen: dict | None) -> Game:
    """A game for a new session; a start other than the normal one is a debug start (not saved for analytics)."""
    game = Game()
    chosen = chosen or {}
    wave = int(round(chosen.get("start_wave", 1)))
    gold = int(round(chosen.get("start_gold", game.rules["startingGold"])))
    if wave != 1 or gold != game.rules["startingGold"]:
        game.debug_start(wave, gold)
    return game


def _on_create(session):
    session.data["game"] = new_game(session.settings)
    session.data["watchers"] = {}  # channel name -> watcher name (shown as "spectating")


def _on_idle(session, seconds):
    """The player hasn't done anything for a while (or is back: None): the message line says when the game ends."""
    session.data["idle"] = None if seconds is None else -(-seconds // 60)


def _saving() -> bool:
    """Plays still on their way to the database (consumers.py `_save_play`)."""
    from .consumers import _saves
    return bool(_saves)


def build(client: MatchmakerClient) -> GameServer:
    return GameServer(client, name=settings.SERVER_NAME, frontend_url=settings.GAME_FRONTEND_URL,
                      control_url=settings.CONTROL_URL, players=(1, 1), watchers_max=WATCHERS_MAX, roster="locked",
                      connect_path="/", on_create=_on_create, on_idle=_on_idle, settings_schema=settings_schema(), lobby=LOBBY,
                      saving=_saving, **fleet_from_env())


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
