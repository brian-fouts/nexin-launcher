"""The arcade's link to the matchmaker: one nexin_game GameServer per game in the catalog, each registered with
its own app credentials (<PREFIX>_APP_ID / <PREFIX>_SECRET). A game without credentials is simply not offered.

Release-based deploys (docs/deploys.md): NEXIN_RELEASE is this pod's image tag, NEXIN_RELEASE_FILE the mounted
ConfigMap naming the newest release (another tag = this release drains), NEXIN_STATUS_FILE where the live sessions
are written for deploy.sh. All unset = the old single-Deployment behaviour."""
import logging
import os
import threading

from django.conf import settings

from nexin_game import GameServer, MatchmakerClient, draining_from_file, write_status

log = logging.getLogger(__name__)
STATUS_SECONDS = 5

from . import catalog

WATCHERS_MAX = 10
_servers: dict = {}


def _on_close(session, reason):
    from .room import ROOMS
    room = ROOMS.get(session.session_id)
    if room:
        room.closed_by_matchmaker(reason)


def release() -> str:
    return os.environ.get("NEXIN_RELEASE", "")


def draining():
    return draining_from_file(release(), os.environ.get("NEXIN_RELEASE_FILE", ""))


def build(spec: catalog.GameSpec, client: MatchmakerClient) -> GameServer:
    return GameServer(client, name=spec.name, frontend_url=f"{settings.ARCADE_FRONTEND_URL}/{spec.slug}",
                      control_url=f"{settings.CONTROL_URL}/{spec.slug}/", players=spec.players,
                      watchers_max=WATCHERS_MAX, roster=spec.roster, connect_path="", on_close=_on_close,
                      settings_schema=spec.schema, release=release(), draining=draining(),
                      lobby=spec.lobby, layout_by_setting=spec.layout_by_setting, roster_locked=spec.roster_locked)


def write_status_once(path: str) -> None:
    write_status(path, list(_servers.values()), release=release(), draining=draining()())


def _status_loop(path: str, stop: threading.Event) -> None:
    while not stop.is_set():
        try:
            write_status_once(path)
        except Exception as e:  # never let the status file take the game down
            log.warning("status file: %s", e)
        stop.wait(STATUS_SECONDS)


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
    for slug in catalog.GAMES:
        s = server(slug)
        if s is not None:
            s.start()
    path = os.environ.get("NEXIN_STATUS_FILE", "")
    if path:
        threading.Thread(target=_status_loop, args=(path, threading.Event()), name="nexin-status", daemon=True).start()
