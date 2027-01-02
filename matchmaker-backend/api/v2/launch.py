"""Start a server for one match (docs/game-servers.md): ask the starter (infra/k8s/fleet/starter.py) for one made from
the title's template, and wait until it has registered here."""
import json
import time
import urllib.error
import urllib.request

from django.conf import settings

from . import control
from .registry import REGISTRY

WAIT_SECONDS = 25  # under CloudFront's 30 s
BUSY = "All game servers are busy right now. Try again when a game has ended."


def ask_starter(title: str) -> str:
    """The start's id. ControlError with BUSY when the cluster has no room for another server."""
    req = urllib.request.Request(settings.NEXIN_STARTER_URL + "/start", data=json.dumps({"title": title}).encode(),
                                 method="POST", headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return str(json.load(r)["start_id"])
    except urllib.error.HTTPError as e:
        if e.code == 503:
            raise control.ControlError(BUSY, 503) from e
        raise control.ControlError("The game server didn't start.") from e
    except (OSError, ValueError, KeyError) as e:
        raise control.ControlError("The game server didn't start.") from e


def start(title) -> object:
    end = time.monotonic() + WAIT_SECONDS
    start_id = ask_starter(title.title)
    while time.monotonic() < end:
        server = REGISTRY.started(start_id)
        if server:
            return server
        time.sleep(0.05)
    raise control.ControlError("The game server didn't start in time.")  # it stops by itself: nobody uses it


def create(title, **kwargs) -> tuple:
    """(the new server, its answer). It registers a moment before it listens: a refused connection is tried again."""
    server = start(title)
    end = time.monotonic() + 5
    while True:
        try:
            return server, control.create_session(server, **kwargs)
        except control.ControlError as e:
            if e.status == 409 or time.monotonic() > end:
                raise
            time.sleep(0.05)
