"""The player of fleet.sh: starts a game through the real launcher API and the game router, and holds it.
Usage: play.py <name> [checkers|holdem|tower-defense|<an arcade game's slug>]. Checkers is against the bot; Hold'em is two people, both played here.
Files in /tmp, per name: <name>.json (what it sees); it plays the game to its end once <name>.play exists (Checkers:
random moves, Hold'em: all in, Tower Defense: gives up), and leaves when <name>.leave does."""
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

MM = "http://matchmaker-backend.matchmaker:8000/api/v2/"
NAMESPACE = {"checkers": "checkers", "holdem": "holdem", "tower-defense": "towerdefense"}
STARTED = []  # how long Start took
name, game = sys.argv[1], (sys.argv[2:] or ["checkers"])[0]
ROUTER = (f"game-router.{NAMESPACE.get(game, 'arcade')}", 80)
PATH = game if game in NAMESPACE else f"arcade/{game}"


class Person:
    def __init__(self, name):
        self.cookie = ""
        self.call("identity/alias", {"name": name})

    def call(self, path, body=None):
        req = urllib.request.Request(MM + path, data=None if body is None else json.dumps(body).encode(), headers={
            "Content-Type": "application/json", "Origin": "https://matchmaker.loki-console.com", "Cookie": self.cookie,
            "X-Forwarded-For": f"203.0.113.{random.randint(1, 250)}, 10.42.0.9"})
        with urllib.request.urlopen(req, timeout=30) as r:
            for c in r.headers.get_all("Set-Cookie") or []:
                self.cookie = c.split(";")[0]
            return json.loads(r.read() or b"{}")


class WS:
    def __init__(self, path):
        self.s = socket.create_connection(ROUTER, 10)
        self.s.sendall((f"GET {path} HTTP/1.1\r\nHost: {game.replace('-', '') if game in NAMESPACE else 'arcade'}.loki-console.com\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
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


def start() -> list:
    """The game's links, one per person playing it."""
    host = Person(name)
    slug = {"holdem": "texas-hold-em"}.get(game, game)
    made = host.call(f"games/{slug}/sessions", {"settings": {}})
    if "url" in made:  # one player: no lobby
        return [made["url"]]
    lobby, people = made["lobby_id"], [host]
    if game == "holdem":
        people.append(Person(name + "2"))
        people[1].call(f"lobbies/{lobby}/sit", {"team": 0, "seat": 1})
    time.sleep(3.2)  # the host's start grace; an open Checkers seat becomes the bot at Start
    t0 = time.monotonic()
    host.call(f"lobbies/{lobby}/start", {})
    STARTED.append(round(time.monotonic() - t0, 1))
    return [p.call(f"lobbies/{lobby}")["go"] for p in people]


def answer(m: dict, done: set):
    """What to send on this message to get the game played to its end."""
    if game == "checkers" and m["type"] == "state" and not m["result"] and m["myColor"] == m["currentTurn"] and m["validMoves"]:
        return {"type": "move", **random.choice(m["validMoves"])}
    if game == "tower-defense" and m["type"] == "snap":
        return {"type": "concede"}
    if game == "holdem" and m["type"] == "state" and (m["view"].get("to_act") or {}).get("seat") == m["view"]["you"]["seat"]:
        hand = m["view"]["hand"]
        turn = (hand["hand_no"], hand["seq"])
        if turn not in done:
            done.add(turn)
            return {"type": "act", "hand_id": turn[0], "seq": turn[1], "action": "all_in"}
    return None


def ended(m: dict):
    if m["type"] == "snap":
        return "over" if m.get("phase") == "over" else None
    if m["type"] == "state":
        return ((m["view"] if game == "holdem" else m).get("result") or {}).get("reason") if game in NAMESPACE else (m.get("room") or {}).get("result")
    return None


def main():
    seen = {"error": None, "pongs": 0, "moves": 0, "over": None}
    lock = threading.Lock()

    def tell(**kw):
        with lock:
            seen.update(kw)
            with open(f"/tmp/{name}.tmp", "w") as f:
                json.dump(seen, f)
            os.replace(f"/tmp/{name}.tmp", f"/tmp/{name}.json")

    def sit(url, first):
        try:
            q = {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}
            if first:
                tell(server=q["p"], session=q["session_id"])
            ws = WS(f"/p/{q['p']}/ws/{PATH}/?" + urlencode({"ticket": q["ticket"], "session_id": q["session_id"]}))
            threading.Thread(target=ping, args=(ws,), daemon=True).start()
            if game == "tower-defense" or game not in NAMESPACE:
                ws.send({"type": "loaded"})
            last, done = None, set()
            while not os.path.exists(f"/tmp/{name}.leave"):
                m = ws.recv()
                if m["type"] == "pong":
                    if first:
                        tell(pongs=seen["pongs"] + 1)
                elif m["type"] == "error":
                    raise ConnectionError(m["message"])
                elif m["type"] in ("state", "snap"):
                    last = m
                    if ended(m):
                        tell(over=ended(m))
                move = answer(last, done) if last and not seen["over"] and os.path.exists(f"/tmp/{name}.play") else None
                if move:
                    last = None
                    ws.send(move)
                    tell(moves=seen["moves"] + 1)
            ws.s.close()
        except Exception as e:
            tell(error=f"{type(e).__name__}: {e}")
    try:
        urls = start()
        tell(start_seconds=STARTED[0] if STARTED else None)
    except Exception as e:
        tell(error=f"{type(e).__name__}: {e} " + (e.read().decode()[:300] if hasattr(e, "read") else ""))
        return
    threads = [threading.Thread(target=sit, args=(u, i == 0)) for i, u in enumerate(urls)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()


main()
