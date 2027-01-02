"""The arcade's link to the matchmaker: one nexin_game GameServer per game in the catalog, each registered with
its own app credentials (<PREFIX>_APP_ID / <PREFIX>_SECRET). A game without credentials is simply not offered.

In the cluster a server holds one match of one game, NEXIN_GAME (its slug), and stops after it (docs/game-servers.md).
Unset (local development): every game, any number of matches."""
import logging
import os

from django.conf import settings

from nexin_game import GameServer, MatchmakerClient, fleet_from_env, start_from_env

log = logging.getLogger(__name__)

from . import catalog

WATCHERS_MAX = 10
_servers: dict = {}


def _on_close(session, reason):
    from .room import ROOMS
    room = ROOMS.get(session.session_id)
    if room:
        room.closed_by_matchmaker(reason)


def _on_idle(session, seconds):
    """Nobody has done anything for a while (or somebody is back: None): the page says when the match ends."""
    from .room import ROOMS
    room = ROOMS.get(session.session_id)
    minutes = None if seconds is None else -(-seconds // 60)
    if room and room.idle != minutes:
        room.idle = minutes
        room.dirty = True


def _saving() -> bool:
    """Something a room tells the matchmaker (its result, a rematch) is still on its way."""
    from .room import ROOMS
    return any(r._background for r in list(ROOMS.values()))


def only() -> str:
    """The one game this server was started for; empty = all of them."""
    return os.environ.get("NEXIN_GAME", "")


def games() -> dict:
    """The games this process serves. A server started for a game that doesn't exist must not stay up for nothing."""
    return {only(): catalog.GAMES[only()]} if only() else catalog.GAMES


def build(spec: catalog.GameSpec, client: MatchmakerClient) -> GameServer:
    return GameServer(client, name=spec.name, frontend_url=f"{settings.ARCADE_FRONTEND_URL}/{spec.slug}",
                      control_url=f"{settings.CONTROL_URL}/{spec.slug}/", players=spec.players,
                      watchers_max=WATCHERS_MAX, roster=spec.roster, connect_path="", on_close=_on_close,
                      settings_schema=spec.schema, on_idle=_on_idle, saving=_saving,
                      lobby=spec.lobby, layout_by_setting=spec.layout_by_setting, roster_locked=spec.roster_locked,
                      **fleet_from_env())


def credentials(spec: catalog.GameSpec) -> tuple:
    return os.environ.get(f"{spec.env_prefix}_APP_ID", ""), os.environ.get(f"{spec.env_prefix}_SECRET", "")


def server(slug: str) -> GameServer | None:
    if slug in _servers:
        return _servers[slug]
    spec = catalog.GAMES.get(slug)
    if spec is None:
        return None
    app_id, secret = credentials(spec)
    if not app_id or not secret:
        return None
    _servers[slug] = build(spec, MatchmakerClient(settings.BACKEND_URL, app_id, secret))
    return _servers[slug]


def set_for_tests(slug: str, srv) -> None:
    if srv is None:
        _servers.pop(slug, None)
    else:
        _servers[slug] = srv


def start_if_configured() -> None:
    if os.environ.get("NEXIN_HEARTBEAT", "1") != "1":
        return
    for slug in games():
        s = server(slug)
        if s is not None:
            start_from_env(s)
        elif only():
            raise RuntimeError(f"{slug}: no credentials")
