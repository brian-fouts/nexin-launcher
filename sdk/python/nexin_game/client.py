"""HTTP client for the matchmaker's app-authenticated v2 API. `transport` is replaceable for tests."""
import json
import threading
import time
import urllib.error
import urllib.request


class MatchmakerError(Exception):
    def __init__(self, status: int, detail: str = ""):
        super().__init__(f"matchmaker answered {status}: {detail}")
        self.status = status
        self.detail = detail


def urllib_transport(method, url, body, headers, timeout=10):
    if "/rematch" in url:  # a rematch waits for its new server to start
        timeout = 40
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode()
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, (json.loads(raw) if raw else {})
        except ValueError:
            return e.code, {"detail": raw[:200]}


class MatchmakerClient:
    def __init__(self, base_url: str, app_id: str, app_secret: str, transport=urllib_transport):
        self.base = base_url.rstrip("/") + "/api/v2"
        self.app_id = str(app_id)
        self.app_secret = app_secret
        self.transport = transport
        self._token = None
        self._token_until = 0.0
        self._lock = threading.Lock()

    def _auth(self, force=False) -> str:
        with self._lock:
            if force or not self._token or time.time() > self._token_until - 60:
                status, body = self.transport("POST", f"{self.base}/auth/app-token/",
                                              {"app_id": self.app_id, "app_secret": self.app_secret}, {})
                if status != 200:
                    raise MatchmakerError(status, str(body.get("detail", "")))
                self._token = body["access"]
                self._token_until = time.time() + int(body.get("expires_in") or 300)
            return self._token

    def post(self, path: str, body: dict) -> dict:
        for attempt in (0, 1):
            token = self._auth(force=attempt == 1)
            status, data = self.transport("POST", f"{self.base}/{path.lstrip('/')}", body,
                                          {"Authorization": f"Bearer {token}"})
            if status in (401, 403) and attempt == 0:
                continue  # token expired or rotated: get a fresh one once
            if status >= 400:
                raise MatchmakerError(status, str((data or {}).get("detail", "")))
            return data or {}
        raise MatchmakerError(401, "unauthorized")
