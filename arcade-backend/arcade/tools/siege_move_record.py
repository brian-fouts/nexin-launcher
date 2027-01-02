"""Records runs of soldiers and shots for the page: `python -m arcade.tools.siege_move_record` writes siegeMove.fixture.json. The page's own
steps must reproduce them (siegeMoveLogic.test.ts), and test_siege.py checks that the file is up to date."""
import json
import math
import random
from pathlib import Path
from types import SimpleNamespace

from arcade.games import siege_data as D
from arcade.games import siege_map, siege_sight
from arcade.games.siege_field import Soldier
from arcade.games.siege_move import drive, fly, move

FILE = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/siegeMove.fixture.json"


def record() -> dict:
    m, rng = siege_map.load("twin-ridge"), random.Random(11)
    runs = []
    # through a hall with crates, doorways, the open with rocks, a safe area, the edge of the map; light, overloaded, stuck
    for (x, y), job, weight in (((50, 50), "rifleman", 16), ((43, 50), "heavy", 31), ((36.5, 50), "rifleman", 30), ((63, 42), "heavy", 52),
                                ((20, 19), "rifleman", 16), ((1, 1), "heavy", 40), ((30, 34), "rifleman", 38.5), ((50, 21), "rifleman", 60),
                                ((7, 50), "heavy", 70), ((98.5, 60), "rifleman", 16)):
        j = D.JOBS[job]
        load = D.load_factor(weight, j.limit)
        s = SimpleNamespace(x=float(x), y=float(y), vx=0.0, vy=0.0)
        a, k, keys, faces, at = rng.uniform(-3, 3), 0, [], [], []
        for i in range(300):
            if i % 12 == 0:
                k = rng.choice((0, 1, 1, 1, 2, 4, 8, 5, 9, 6, 10, 3, 12))
            if i % 5 == 0:
                a += rng.uniform(-0.6, 0.6)
            keys.append(k)
            faces.append(round(a, 3))
            move(m, s, k, faces[-1], j.top, load, j.r)
            if i % 10 == 9:
                at.append([round(v, 6) for v in (s.x, s.y, s.vx, s.vy)])
        runs.append({"start": [x, y], "top": j.top, "load": load, "r": j.r, "keys": keys, "faces": faces, "at": at})
    shots = []
    for i in range(240):
        if i < 200:
            while True:
                x, y = rng.uniform(1, 99), rng.uniform(1, 99)
                if m.at(int(x), int(y)) in (siege_map.OPEN, siege_map.SILL) and not m.is_haven(x, y):
                    break
            a, n = rng.uniform(-math.pi, math.pi), rng.randrange(4)
        else:  # exactly into corners, along walls, through doorways
            x, y = rng.choice(((36.5, 40.5), (40.5, 47.5), (50.0, 41.0), (64.5, 50.0), (42.5, 59.5)))
            a, n = rng.randrange(8) * math.pi / 4, rng.randrange(4)
        s = SimpleNamespace(x=x, y=y, vx=math.cos(a) * 11, vy=math.sin(a) * 11, bounces=n, over=rng.choice((0, 5)))
        start, at, lives = [x, y, s.vx, s.vy, n, s.over], [], True
        for step in range(33):
            lives = fly(m, s)
            if step % 4 == 3 or not lives:
                at.append([round(v, 6) for v in (s.x, s.y, s.vx, s.vy)] + [s.bounces, int(lives)])
            if not lives:
                break
        shots.append({"start": start, "at": at})
    loads = [[w, limit, D.load_factor(w, limit)] for limit in (22, 30, 35, 50) for w in (0, limit, limit + 0.5, limit * 1.1, limit * 1.49, limit * 1.5, 99)]
    return {"runs": runs, "kerbs": _kerbs(rng), "shots": shots, "loads": loads, "drives": _drives(rng), "sights": _sights()}


def _drives(rng) -> list:
    """Whole inputs of a rifleman on Cinder Basin: sprinting until dry, firing a magazine, reloading, through a safe area, and with the
    capped speed of who carries a flag."""
    m, out = siege_map.load("cinder-basin"), []
    for (x, y), cap in (((30.5, 30.5), None), ((19, 19), None), ((50, 50), None), ((50, 30.5), 5.5)):
        s = Soldier(1, "p1", "Ann", 0, "rifleman")
        s.x, s.y, s.alive = float(x), float(y), True
        if cap:
            s.cap = cap
        a, k, keys, faces, at, fired = rng.uniform(-3, 3), 0, [], [], [], []
        for i in range(600):
            if i % 15 == 0:
                k = rng.choice((33, 33, 33, 49, 16, 17, 20, 24, 41, 34, 64, 1, 0))
                if i < 170:
                    k = 33  # until dry
                if 200 <= i < 400:
                    k = (16, 20, 24)[i // 45 % 3]  # long enough to empty the magazine
            if i % 5 == 0:
                a += rng.uniform(-0.5, 0.5)
            keys.append(k)
            faces.append(round(a, 3))
            if drive(m, s, k, faces[-1]):
                fired.append(i)
            if i % 10 == 9:
                at.append([round(v, 6) for v in (s.x, s.y, s.vx, s.vy, s.energy, s.cool)] + [s.rest, int(s.tired), s.up, s.reload, s.ammo])
        out.append({"start": [x, y], "cap": cap or 0, "keys": keys, "faces": faces, "at": at, "fired": fired})
    return out


def _sights() -> list:
    """What is seen from places all over Cinder Basin: [x, y of the cell, a field (siege_sight.py) as bits, in hex]."""
    m = siege_map.load("cinder-basin")
    look, out = siege_sight.Sight(m), []
    for i in range(0, m.size * m.size, 377):
        x, y = i % m.size, i // m.size
        if m.at(x, y) not in (siege_map.WALL, siege_map.LOW):
            bits = "".join("1" if c else "0" for c in look.field(x, y, False))
            out.append([x, y, f"{int(bits, 2):x}"])
    return out


def _kerbs(rng) -> list:
    """On Cinder Basin: soldiers that walk at a kerb from its open side and along it. A kerb stops feet, and a shot flies over it."""
    m, out, j = siege_map.load("cinder-basin"), [], D.JOBS["rifleman"]
    cells = [(i % m.size, i // m.size) for i, c in enumerate(m.cells) if c == siege_map.KERB]
    for cx, cy in cells[::max(1, len(cells) // 6)]:
        s = SimpleNamespace(x=cx + 0.5, y=cy - 0.5, vx=0.0, vy=0.0)  # in the doorway, just north of it
        start, keys, faces, at = [s.x, s.y], [D.FWD] * 60, [round(math.pi / 2 + rng.uniform(-0.9, 0.9), 3)] * 60, []
        for i, k in enumerate(keys):
            move(m, s, k, faces[i], j.top, 1.0, j.r)
            if i % 10 == 9:
                at.append([round(v, 6) for v in (s.x, s.y, s.vx, s.vy)])
        q = SimpleNamespace(x=cx + 0.5, y=cy - 0.5, vx=0.0, vy=11.0, bounces=0, over=0)
        flew = 0
        while flew < 6 and fly(m, q):
            flew += 1
        out.append({"start": start, "top": j.top, "load": 1.0, "r": j.r, "keys": keys, "faces": faces, "at": at, "shot": [round(q.y, 6), flew]})
    return out


if __name__ == "__main__":
    FILE.write_text(json.dumps(record(), separators=(",", ":")) + "\n")
