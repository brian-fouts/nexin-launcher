"""The player of fleet.sh: opens a Checkers game against the bot through the real launcher API and the game router, and
holds it. Usage: play.py <name>. Files in /tmp, per name: <name>.json (what it sees, every second); it makes moves only
while <name>.play exists, and leaves when <name>.leave does."""
import base64
import json
import os
import random
import socket
import struct
import sys
import threading
import time
import urllib.request
from urllib.parse import parse_qs, urlencode, urlparse

MM, ROUTER = "http://matchmaker-backend.matchmaker:8000/api/v2/", ("game-router.checkers", 80)
name = sys.argv[1]
cookie = ""


def call(path, body=None):
    global cookie
    req = urllib.request.Request(MM + path, data=None if body is None else json.dumps(body).encode(), headers={
        "Content-Type": "application/json", "Origin": "https://matchmaker.loki-console.com", "Cookie": cookie,
        "X-Forwarded-For": f"203.0.113.{random.randint(1, 250)}, 10.42.0.9"})
    with urllib.request.urlopen(req, timeout=20) as r:
        for c in r.headers.get_all("Set-Cookie") or []:
            cookie = c.split(";")[0]
        return json.loads(r.read() or b"{}")


class WS:
    def __init__(self, path):
        self.s = socket.create_connection(ROUTER, 10)
        self.s.sendall((f"GET {path} HTTP/1.1\r\nHost: checkers.loki-console.com\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                        f"Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}\r\n\r\n").encode())
        self.buf, self.lock = b"", threading.Lock()
        while b"\r\n\r\n" not in self.buf:
            self._more()
        head, self.buf = self.buf.split(b"\r\n\r\n", 1)
        assert b" 101 " in head.split(b"\r\n")[0], head

    def _more(self):
        d = self.s.recv(65536)
        if not d:
            raise ConnectionError("closed")
        self.buf += d

    def _need(self, n):
        while len(self.buf) < n:
            self._more()

    def frame(self, op, data):
        mask = os.urandom(4)
        n = len(data)
        head = bytes([0x80 | op, 0x80 | n]) if n < 126 else bytes([0x80 | op, 0xFE]) + struct.pack(">H", n)
        with self.lock:
            self.s.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def send(self, obj):
        self.frame(1, json.dumps(obj).encode())

    def recv(self):
        while True:
            self._need(2)
            op, n, at = self.buf[0] & 15, self.buf[1] & 127, 2
            if n == 126:
                self._need(4)
                n, at = struct.unpack(">H", self.buf[2:4])[0], 4
            elif n == 127:
                self._need(10)
                n, at = struct.unpack(">Q", self.buf[2:10])[0], 10
            self._need(at + n)
            data, self.buf = self.buf[at:at + n], self.buf[at + n:]
            if op == 9:
                self.frame(10, data)
            elif op == 8:
                raise ConnectionError("closed by the server")
            elif op == 1:
                return json.loads(data)


def ping(ws):
    while True:
        try:
            ws.send({"type": "ping", "t": int(time.time())})
        except OSError:
            return  # the reader sees it too
        time.sleep(0.5)


def main():
    seen = {"error": None, "pongs": 0, "moves": 0, "over": None}

    def tell(**kw):
        seen.update(kw)
        with open(f"/tmp/{name}.tmp", "w") as f:
            json.dump(seen, f)
        os.replace(f"/tmp/{name}.tmp", f"/tmp/{name}.json")
    try:
        call("identity/alias", {"name": name})
        lobby = call("games/checkers/sessions", {"settings": {}})["lobby_id"]
        time.sleep(3.2)  # the host's start grace; the bot takes the open seat at Start
        call(f"lobbies/{lobby}/start", {})
        q = {k: v[0] for k, v in parse_qs(urlparse(call(f"lobbies/{lobby}")["go"]).query).items()}
        tell(server=q["p"], session=q["session_id"])
        ws = WS(f"/p/{q['p']}/ws/checkers/?" + urlencode({"ticket": q["ticket"], "session_id": q["session_id"]}))
        threading.Thread(target=ping, args=(ws,), daemon=True).start()
        state = None
        while not os.path.exists(f"/tmp/{name}.leave"):
            m = ws.recv()
            if m["type"] == "pong":
                tell(pongs=seen["pongs"] + 1)
            elif m["type"] == "error":
                raise ConnectionError(m["message"])
            elif m["type"] == "state":
                state = m
                tell(over=(m["result"] or {}).get("reason"))
            if state and os.path.exists(f"/tmp/{name}.play") and not state["result"] and state["myColor"] == state["currentTurn"] \
                    and state["validMoves"]:
                ws.send({"type": "move", **random.choice(state["validMoves"])})
                state = None
                tell(moves=seen["moves"] + 1)
        ws.s.close()
        tell(left=True)
    except Exception as e:
        detail = e.read().decode()[:300] if hasattr(e, "read") else ""
        tell(error=f"{type(e).__name__}: {e} {detail}")


main()
