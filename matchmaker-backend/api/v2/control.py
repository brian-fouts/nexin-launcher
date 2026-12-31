"""
Calls from the matchmaker to a game server's internal control API (spec §4, D4). In-cluster only; authenticated
with the control token the server sent at registration. Tests replace `create_session`.
"""
import json
import urllib.error
import urllib.request

TIMEOUT = 5


class ControlError(Exception):
    """`elsewhere`: this server can't take the game, another server of its fleet may (placement.py)."""

    def __init__(self, message: str, status: int = 503, elsewhere: bool = False):
        super().__init__(message)
        self.status = status
        self.elsewhere = elsewhere


def create_session(server, *, settings: dict, watchers_allowed: bool, creator: dict, lineup: list | None = None) -> dict:
    """POST <control_url>sessions. Returns {"session_id", "connect": {"path", "params"}}. `lineup` (launcher lobby
    Start, spec §13) travels only here, server to server (docs/tech/launcher-lobby.md T1)."""
    payload = {"settings": settings, "watchers_allowed": watchers_allowed,
               "creator": {"identity_id": creator["identity_id"], "name": creator["name"]}}
    if lineup is not None:
        payload["lineup"] = lineup
    body = json.dumps(payload).encode()
    req = urllib.request.Request(
        server.control_url.rstrip("/") + "/sessions", data=body, method="POST",
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {server.control_token}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            data = json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            answer = json.loads(e.read().decode() or "{}")
            reason, full = answer.get("reason"), answer.get("full") is True
        except (ValueError, AttributeError):
            reason, full = None, False
        if e.code == 409:
            raise ControlError(reason or "The game can't start a session right now.", 409, elsewhere=full) from e
        raise ControlError("The game server isn't responding.", elsewhere=True) from e
    except (urllib.error.URLError, OSError, ValueError) as e:
        raise ControlError("The game server isn't responding.", elsewhere=True) from e
    if not data.get("session_id"):
        raise ControlError("The game server gave no session id.")
    connect = data.get("connect") or {}
    return {"session_id": str(data["session_id"]), "connect": {"path": connect.get("path") or "",
                                                               "params": connect.get("params") or {}}}
