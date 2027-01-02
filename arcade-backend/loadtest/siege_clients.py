"""Nexin Siege under load, the players' side (tech G1): one real WebSocket connection per person. Each plays from what its own updates say:
it walks, strafes, aims at the nearest enemy it sees, shoots, throws grenades, changes guns, heals, builds and repairs, uses medkits, shops every few seconds, sends its held keys 15 times a second and confirms every update.

  python -m loadtest.siege_clients --host 127.0.0.1 --port 8040 --people 24 --scene base

Runs until the server closes, then prints one line of JSON (CLIENTS {...}). Keep it off the server's machine."""
import argparse
import asyncio
import base64
import json
import math
import multiprocessing
import os
import random
import struct
import time
from collections import deque

from arcade.games import siege_data as D
from arcade.games import siege_map
from arcade.games.siege_gear import AMMO
from arcade.games.siege_bots import keys_toward


def frame(op: int, data: bytes) -> bytes:
    """A client's frame: masked, as the protocol wants."""
    mask, n = os.urandom(4), len(data)
    head = bytes((0x80 | op, 0x80 | n)) if n < 126 else bytes((0x80 | op, 0x80 | 126)) + struct.pack(">H", n)
    key = int.from_bytes((mask * (n // 4 + 1))[:n], "big")
    return head + mask + (int.from_bytes(data, "big") ^ key).to_bytes(n, "big")


JOBS = {j.n: k for k, j in D.JOBS.items()}
GUNS = {w.n: k for k, w in D.WEAPONS.items()}
AMMO_OF = {k: a for a, k in AMMO.items()}
WANTS = {"rifleman": ("combat", "shotgun", "battle"), "heavy": ("launcher", "plate", "smg"), "medic": ("shotgun", "combat", "smg"), "engineer": ("combat", "shotgun"),
         "infiltrator": ("plasma", "shotgun")}


def roads(m, room: int = 1) -> set:
    """Cells with so many free cells to each side: 1, a car can pass; 2, it can turn round."""
    n = m.size
    free = {(x, y) for x in range(n) for y in range(n) if not m.at(x, y) and not m.is_haven(x + 0.5, y + 0.5)}
    return {(x, y) for x, y in free if all((x + i, y + j) in free for i in range(-room, room + 1) for j in range(-room, room + 1))}


def open_ground(m, size: int = 40) -> list:
    """The part of the map with the most room to drive: its cells that are connected."""
    left, wide, n = roads(m, 2), set(), m.size
    while left:
        piece, todo = set(), [left.pop()]
        while todo:
            x, y = todo.pop()
            piece.add((x, y))
            more = {(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)} & left
            left -= more
            todo += more
        wide = max(wide, piece, key=len)
    return max((sorted(c for c in wide if x <= c[0] < x + size and y <= c[1] < y + size) for x in range(0, n - size + 1, 4) for y in range(0, n - size + 1, 4)), key=len)


class Player:
    def __init__(self, i, args, m):
        self.i, self.args, self.m, self.rng = i, args, m, random.Random(i)
        self.n = self.u = 0
        self.me = None
        self.foes: list = []
        self.ride = None  # the vehicle it sits in
        self.cars: list = []  # others' in view
        self.path: list = []  # cells it drives along
        self.wide = args.wide
        self.wide_list = [] if not self.wide else open_ground(m) if args.scene == "open" else sorted(self.wide)
        self.stuck = self.backs_until = self.cloak_at = 0.0
        self.works: dict = {}  # enemy turrets it knows of: id -> (x, y)
        self.tool_until = self.place_at = 0.0
        self.goal, self.goal_until = None, 0.0
        self.side, self.turn_at = D.LEFT, 0.0
        self.bytes = self.updates = 0
        self.gaps: list = []
        self.trips: list = []
        self.last = 0.0
        self.late: list = []
        self.error = ""
        self.far = 0.0
        self.pack = None  # [class, armour, gun in hand, guns, bought]
        self.swap_at = self.throw_at = self.shop_at = 0.0
        self.job = None  # the class it goes back to after trying another

    async def run(self):
        try:
            self.r, self.w = await asyncio.open_connection(self.args.host, self.args.port)
            key = base64.b64encode(os.urandom(16)).decode()
            self.w.write((f"GET /ws/arcade/nexin-siege/?ticket=load-{self.i} HTTP/1.1\r\nHost: {self.args.host}\r\nUpgrade: websocket\r\n"
                          f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
            head = await self.r.readuntil(b"\r\n\r\n")
            if b" 101 " not in head.split(b"\r\n")[0]:
                raise ConnectionError(head[:60])
            self.say({"type": "loaded"})
            hands = asyncio.create_task(self.play())
            try:
                await self.listen()
            finally:
                hands.cancel()
        except (ConnectionError, asyncio.IncompleteReadError, OSError) as e:
            self.error = type(e).__name__
        return self

    def say(self, msg):
        self.w.write(frame(1, json.dumps(msg, separators=(",", ":")).encode()))

    async def listen(self):
        while True:
            a, b = await self.r.readexactly(2)
            n = b & 127
            size = 2
            if n == 126:
                n, size = struct.unpack(">H", await self.r.readexactly(2))[0], 4
            elif n == 127:
                n, size = struct.unpack(">Q", await self.r.readexactly(8))[0], 10
            data = await self.r.readexactly(n)
            if a & 15 == 9:
                self.w.write(frame(10, data))
            elif a & 15 == 8:
                return
            elif a & 15 == 1:
                self.hear(json.loads(data), n + size)

    def hear(self, msg, size):
        now = time.monotonic()
        if msg["type"] == "pong":
            self.trips.append(now * 1000 - msg["t"])
        g = msg.get("g")
        if not g or "me" not in g:
            return
        self.u, self.me, self.foes = g["u"], g["me"], g.get("e", []) + g.get("z", [])
        self.ride = g.get("r")
        self.cars = [c for c in g.get("c", ()) if not c[6]]
        self.pack = g.get("w", self.pack)
        for q in g.get("q", ()):
            if q[1] < 3 and not q[5]:
                self.works[q[0]] = q[2] / 100, q[3] / 100
        for y in g.get("y", ()):
            self.works.pop(y[0], None)
        self.bytes += size
        self.updates += 1
        if self.last:
            self.gaps.append(now - self.last)
        self.last = now

    async def play(self):
        await asyncio.sleep(self.rng.random() / 15)
        nxt = time.monotonic()
        while True:
            nxt += 1 / 15
            await asyncio.sleep(max(0, nxt - time.monotonic()))
            self.late.append(time.monotonic() - nxt)
            if self.me is None:
                continue
            k, a = self.decide(time.monotonic())
            msg = {"type": "input", "n": self.n, "k": [k, k], "a": [a, a], "c": self.u}
            if self.n == 0:
                msg["aspect"] = self.rng.choice((1.6, 1.78, 2.1, 2.3))
            if self.far:
                msg["d"] = round(self.far, 2)
            self.n += 2
            self.say(msg)
            self.shop(time.monotonic())
            self.place(time.monotonic())
            if self.n % 60 == 0:
                self.say({"type": "ping", "t": int(time.monotonic() * 1000)})

    def place(self, now):
        """An engineer puts down what he carries, somewhere beside him."""
        if self.pack is None or self.ride or now < self.place_at or not self.me[1] or not any(self.pack[5]):
            return
        self.place_at = now + self.rng.uniform(1.5, 4)
        a, key = self.rng.uniform(-math.pi, math.pi), self.rng.choice([k for k, n in zip(D.BUILDS, self.pack[5]) if n])
        self.say({"type": "input", "act": "place", "what": key, "x": round(self.me[2] / 1000 + 2 * math.cos(a), 2), "y": round(self.me[3] / 1000 + 2 * math.sin(a), 2)})

    def shop(self, now):
        """Every 3 to 7 s it buys what its class lacks, as far as the money goes; now and then it is another class for one round."""
        if self.pack is None or now < self.shop_at:
            return
        first, self.shop_at = not self.shop_at, now + self.rng.uniform(3, 7)
        job = JOBS[self.pack[0]]
        if self.job:
            self.say({"type": "input", "act": "job", "what": self.job})
            self.job = None
            return
        if not first and self.rng.random() < 0.1:
            self.job = job
            self.say({"type": "input", "act": "job", "what": self.rng.choice([j for j in D.JOBS if j != job])})
            return
        bought = set(self.pack[4])
        want = [g for g in WANTS[job] if g not in bought][:1]
        for n, _, spare in self.pack[3]:
            k = GUNS[n]
            if k in AMMO_OF and 0 <= spare < 3 * D.WEAPONS[k].magazine:
                want += [AMMO_OF[k]] * 2
        want += ["grenade"] * max(0, 4 - self.me[20]) + ["medkit"] * max(0, 2 - self.me[21])
        if job == "engineer":
            want = [k for k, n in zip(D.BUILDS, self.pack[5]) if not n] + want
        if want:
            self.say({"type": "input", "act": "buy", "what": want[:D.STACK_MAX]})

    def hands(self, keys, now, d):
        """Grenades at whoever is in reach, guns in turn, a medkit when hurt, and the medic's tool."""
        if d is not None and 2 < d < D.LOB_REACH and self.me[20] and now >= self.throw_at:
            self.throw_at = now + self.rng.uniform(1.5, 4)
            return keys | D.THROW
        if now >= self.swap_at:
            self.swap_at = now + self.rng.uniform(2, 5)
            return keys | D.SWAP
        if self.pack and JOBS[self.pack[0]] == "infiltrator" and now >= self.cloak_at:
            self.cloak_at = now + self.rng.uniform(4, 9)
            return keys & ~D.FIRE | D.CLOAK
        if self.pack and self.me[1]:
            j = D.JOBS[JOBS[self.pack[0]]]
            if self.me[7] < 0.5 * j.health and self.me[21] and not self.me[22]:
                keys |= D.KIT
            if j.tool:  # only while he holds E is he told whether there is something to do: he tries, and goes on for as long as there is
                if self.me[25] == D.BUILDING or self.me[25] and self.rng.random() < 0.9:
                    self.tool_until = now + 0.3
                elif now >= self.tool_until + 1:
                    self.tool_until = now + 0.3
                if now < self.tool_until:
                    keys = keys & ~(D.FIRE | D.FWD | D.BACK | D.LEFT | D.RIGHT) | D.HEAL
        return keys

    def road(self, a, to) -> list:
        """Every third cell of a way for the car, from the road nearest to it."""
        if a not in self.wide:
            a = min(self.wide_list, key=lambda c: (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2)
        back, todo = {a: None}, deque([a])
        while todo and to not in back:
            c = todo.popleft()
            for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                o = c[0] + i, c[1] + j
                if o in self.wide and o not in back:
                    back[o] = c
                    todo.append(o)
        out, c = [], to if to in back else a
        while c is not None:
            out.append(c)
            c = back[c]
        return out[::-3]

    def steer(self, now, x, y):
        """In a car: one drives to its goal, and backs off from what stops it; the other has the gun."""
        _, seat, _, _, a, v = self.ride
        a, v = a / 10000, v / 1000
        if seat == 1:
            near = [((ox - x) ** 2 + (oy - y) ** 2, ox, oy) for ox, oy in [(f[1] / 100, f[2] / 100) for f in self.foes] + [(c[2] / 100, c[3] / 100) for c in self.cars]]
            if not near:
                return D.FIRE if self.args.scene != "spread" else 0, round(now % math.tau - math.pi, 3)
            _, tx, ty = min(near)
            return D.FIRE, round(math.atan2(ty - y, tx - x), 3)
        tx, ty = self.goal[0] + 0.5, self.goal[1] + 0.5
        if self.wide:
            while len(self.path) > 1 and math.hypot(self.path[0][0] + 0.5 - x, self.path[0][1] + 0.5 - y) < 5:
                self.path.pop(0)
            if len(self.path) < 2:
                self.path = self.road((int(x), int(y)), self.rng.choice(self.wide_list))
            if self.path:
                tx, ty = self.path[0][0] + 0.5, self.path[0][1] + 0.5
        if abs(v) > 0.5:
            self.stuck = now
        elif now > self.stuck + 0.7:
            self.stuck, self.backs_until, self.path = now + 1, now + 1.2, []
        off = math.remainder(math.atan2(ty - y, tx - x) - a, math.tau)
        if now < self.backs_until:
            return D.BACK | (D.LEFT if off > 0 else D.RIGHT), 0.0
        return D.FWD | (D.RIGHT if off > 0.15 else D.LEFT if off < -0.15 else 0), 0.0

    def decide(self, now):
        x, y, alive = self.me[2] / 1000, self.me[3] / 1000, self.me[1]
        if now >= self.turn_at:
            self.side ^= D.LEFT | D.RIGHT
            self.turn_at = now + self.rng.uniform(0.25, 0.9)
        if now >= self.goal_until:
            self.goal_until = now + self.rng.uniform(4, 12)
            if self.args.scene == "hunt":  # round the generator
                (x0, y0), c = self.m.marks["generator"], (0, 0)
                while self.m.at(*c) or c == (0, 0):
                    c = x0 + self.rng.randrange(-12, 13), y0 + self.rng.randrange(-12, 13)
                self.goal = c
            elif self.args.scene == "spread":
                self.goal = self.rng.choice(list(self.m.names.values()))
            else:
                b = self.m.bases[0]
                while self.args.scene != "open":
                    c = self.rng.randrange(b["x"] + 1, b["x"] + b["w"] - 1), self.rng.randrange(b["y"] + 1, b["y"] + b["h"] - 1)
                    if not self.m.at(*c):
                        break
                self.goal = c if self.args.scene != "open" else self.rng.choice(self.wide_list)
        if self.ride:
            self.far = 0.0
            return self.steer(now, x, y)
        always = self.args.scene not in ("spread", "hunt")
        d = None
        near = [((f[1] / 100 - x) ** 2 + (f[2] / 100 - y) ** 2, f[1] / 100, f[2] / 100) for f in self.foes]
        near += [(1.7 * d, tx, ty) for tx, ty in self.works.values() if (d := (tx - x) ** 2 + (ty - y) ** 2) < 100]  # turrets too, people first
        near += [((c[2] / 100 - x) ** 2 + (c[3] / 100 - y) ** 2, c[2] / 100, c[3] / 100) for c in self.cars]
        if near:
            _, tx, ty = min(near)
            dx, dy = tx - x, ty - y
            a, d = math.atan2(dy, dx), math.hypot(dx, dy)
            self.far = d
            keys = self.side | (D.FWD if d > 9 else D.BACK if d < 4 else 0)
            if always or d < 12:
                keys |= D.FIRE
        elif alive:
            # in one base: along the straight line (walls turn them); over the map: the known way
            tx, ty = self.m.toward(self.goal, x, y) if not always else (self.goal[0] + 0.5, self.goal[1] + 0.5)
            a = math.atan2(ty - y, tx - x)
            keys = (keys_toward(tx - x, ty - y, a) if math.hypot(tx - x, ty - y) > 0.4 else self.side) | (D.FIRE if always else 0)
        else:
            a, keys = 0.0, 0
        return self.hands(keys, now, d), round(a, 3)


def q(values, p):
    v = sorted(values)
    return v[min(len(v) - 1, int(len(v) * p))] if v else 0


async def crowd(first, count, args):
    m = siege_map.load(args.map)
    args.wide = set(open_ground(m)) if args.scene == "open" else roads(m) if args.scene == "spread" else None
    players = [Player(first + i, args, m) for i in range(count)]

    async def later(i, p):
        await asyncio.sleep(i * 0.05)
        return await p.run()
    await asyncio.gather(*(later(i, p) for i, p in enumerate(players)))
    return [(p.bytes, p.updates, p.gaps, p.trips, p.late, p.error) for p in players]


def process(job):
    return asyncio.run(crowd(*job))


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8040)
    p.add_argument("--people", type=int, default=24)
    p.add_argument("--map", default="cinder-basin", help="twin-ridge: the layout the engine is tested on")
    p.add_argument("--scene", choices=("base", "hall", "spread", "open", "hunt", "walkers"), default="base")
    p.add_argument("--matches", type=int, default=1, help="--people for each of them")
    p.add_argument("--procs", type=int, default=2)
    args = p.parse_args()
    args.people *= args.matches
    each = [len(range(i, args.people, args.procs)) for i in range(args.procs)]
    jobs = [(sum(each[:i]), n, args) for i, n in enumerate(each) if n]
    with multiprocessing.get_context("spawn").Pool(len(jobs)) as pool:
        rows = [r for part in pool.map(process, jobs) for r in part]
    gaps, trips, late = ([v for r in rows for v in r[i]] for i in (2, 3, 4))
    print("CLIENTS " + json.dumps({
        "people": len(rows), "updates": sum(r[1] for r in rows), "bytes_per_update": round(sum(r[0] for r in rows) / max(1, sum(r[1] for r in rows))),
        "gap_ms": {"median": round(1000 * q(gaps, 0.5), 1), "p95": round(1000 * q(gaps, 0.95), 1), "p99": round(1000 * q(gaps, 0.99), 1),
                   "max": round(1000 * q(gaps, 1), 1)},
        "round_trip_ms": {"median": round(q(trips, 0.5), 1), "p95": round(q(trips, 0.95), 1), "max": round(q(trips, 1), 1)},
        "client_late_ms": {"p95": round(1000 * q(late, 0.95), 1), "max": round(1000 * q(late, 1), 1)},
        "ended_by": sorted({r[5] for r in rows})}), flush=True)


if __name__ == "__main__":
    main()
