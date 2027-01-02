"""Records runs of soldiers and shots for the page: `python -m arcade.tools.siege_move_record` writes siegeMove.fixture.json. The page's own
steps must reproduce them (siegeMoveLogic.test.ts), and test_siege.py checks that the file is up to date. It writes siegeGear.json too: the tables of
guns, armour, things, classes and ready-made sets, which the page reads from there."""
import dataclasses
import json
import math
import random
from pathlib import Path
from types import SimpleNamespace

from arcade.games import siege_data as D
from arcade.games import siege_gear, siege_map, siege_sight, siege_smoke
from arcade.games.siege_cars import Car
from arcade.games.siege_field import Soldier
from arcade.games.siege_move import FIRED, PULSED, SMOKED, THREW, aims, drive, flung, fly, lob, move, roll

FILE = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/siegeMove.fixture.json"
GEAR = FILE.with_name("siegeGear.json")


def gear() -> dict:
    """What the page knows of the tables in siege_data.py."""
    def rows(table, *without):
        return {k: {f: round(v, 12) if isinstance(v, float) else v for f, v in dataclasses.asdict(r).items() if f not in without and v not in ("", ())}
                for k, r in table.items()}
    return {"weapons": rows({**D.WEAPONS, "grenade": D.GRENADE, "smoke": D.SMOKE}), "armour": rows(D.ARMOUR), "items": rows(D.ITEMS),
            "core": {"key": D.CORE, **rows(D.CORES)[D.CORE]}, "off": sorted(D.OFF), "turrets": rows({"gun": D.TURRET_GUN, "rocket": D.TURRET_ROCKET, "car": D.CAR_GUN}), "cars": rows(D.VEHICLES, "gun"),
            "car": {"pay": D.CAR_PAY, "reach": D.CAR_REACH, "door": D.CAR_DOOR, "most": D.CARS_MAX, "team": D.CARS_TEAM, "ran": D.RAN_OVER},
            "builds": rows(D.BUILDS, "gun", "things"), "build": {"reach": D.BUILD_REACH}, "jobs": rows(D.JOBS), "sets": D.SETS,
            "ammo": siege_gear.AMMO, "stack": D.STACK_MAX,
            "pay": {"start": D.MONEY, "kill": D.KILL, "assist": D.ASSIST, "carrier": D.CARRIER, "flag": D.FLAG_TAKEN}}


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
    return {"runs": runs, "kerbs": _kerbs(rng), "shots": shots, "loads": loads, "drives": _drives(rng), "sights": _sights(), "fars": _fars(), "hands": _hands(), "lobs": _lobs(), "smoke": _smoke(), "flung": _flung(), "aims": _aims(), "works": _works(), "cars": _cars(), "packs": _packs()}


def _packs() -> list:
    """Soldiers of every class after a while in the shop and in the field: what the page is told of them, and what the shop then offers them."""
    out, rng = [], random.Random(13)
    for i in range(80):
        p = siege_gear.Pack(list(D.JOBS)[i % len(D.JOBS)])
        p.money = 5000.0
        if i % 2 and p.sells("plasma"):
            p.buy("plasma")
        for _ in range(rng.randrange(9)):
            keys = [k for k in (*D.WEAPONS, *D.ARMOUR, *siege_gear.AMMO, *D.ITEMS, *D.BUILDS) if p.sells(k)]
            rng.choice((p.buy, p.buy, p.take, p.put))(rng.choice([*keys, *p.carried, *sorted(p.bought)]))
        if i % 4 == 0:
            p.set_job(rng.choice(list(D.JOBS)))
        for k in p.carried:
            g = p.guns[k]
            g.ammo = rng.choice((0, 1, g.w.magazine))
            if g.spare > 0:
                g.spare = rng.choice((0, rng.randrange(g.spare + 1), g.spare))
        p.money = float(rng.choice((15, 90, 400, 2000)))
        keys = [k for k in (*D.WEAPONS, *D.ARMOUR, *siege_gear.AMMO, *D.ITEMS, *D.BUILDS) if p.sells(k)]
        row = {"w": p.told(), "money": p.money, "grenades": p.grenades, "smokes": p.smokes, "kits": p.kits, "kg": round(p.weight(), 6), "lacks": p.lacks(),
               "offers": [[name, want, sum(p.cost(k) for k in want if k[0] != "-")] for name, want in p.offers()], "adds": {k: round(p.adds(k), 6) for k in keys}}
        out.append({**row, "fill": p.fill()})
    return out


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
            if drive(m, s, k, faces[-1]) == FIRED:
                fired.append(i)
            if i % 10 == 9:
                at.append([round(v, 6) for v in (s.x, s.y, s.vx, s.vy, s.energy, s.cool)] + [s.rest, int(s.tired), s.up, s.reload, s.ammo])
        out.append({"start": [x, y], "cap": cap or 0, "keys": keys, "faces": faces, "at": at, "fired": fired})
    return out


def _cars() -> dict:
    """Cars driven about on Cinder Basin, out of both workshops, against walls and each other, and somebody who walks among parked ones."""
    m, rng, out = siege_map.load("cinder-basin").match(), random.Random(15), []

    def car(x, y, a):
        c = Car(0, "car", 0, x, y)
        c.a = a
        return c
    for x, y, a in ((6.5, 50.5, -math.pi / 2), (90.5, 50.5, -math.pi / 2), (30.0, 34.0, 0.0), (70.0, 66.0, 2.0)):
        c = car(x, y, a)
        m.cars = [c, car(30, 39.5, 0.4), car(70.0, 61.0, 0.0)]
        k, keys, at = 0, [], []
        for i in range(900):
            if i % 20 == 0:
                k = rng.choice((1, 1, 1, 2, 0)) | rng.choice((0, 0, 4, 8))
            keys.append(k)
            roll(m, c, k)
            if i % 10 == 9:
                at.append([round(v, 6) for v in (c.x, c.y, c.a, c.v)])
        out.append({"start": [x, y, a], "others": [[q.x, q.y, q.a] for q in m.cars[1:]], "keys": keys, "at": at})
    s, j = SimpleNamespace(x=33.0, y=34.0, vx=0.0, vy=0.0), D.JOBS["rifleman"]
    m.cars = [car(30, 33.8, 0.3), car(35.4, 33.8, 1.3)]
    a, k, keys, faces, at = 0.0, 0, [], [], []
    for i in range(900):
        if i % 12 == 0:
            k = rng.choice((1, 1, 1, 5, 9, 4, 8))
            a = math.atan2(33.8 - s.y, 32.7 - s.x) + rng.uniform(-1.2, 1.2)  # back to them
        keys.append(k)
        faces.append(round(a, 3))
        move(m, s, k, faces[-1], j.top, 1.0, j.r)
        if i % 10 == 9:
            at.append([round(v, 6) for v in (s.x, s.y, s.vx, s.vy)])
    return {"rolls": out, "walk": {"cars": [[q.x, q.y, q.a] for q in m.cars], "start": [33.0, 34.0], "top": j.top, "r": j.r, "keys": keys, "faces": faces, "at": at}}


def _hands() -> list:
    """Whole inputs of every class with a full pack: every gun emptied and changed for the next, grenades, healing, and too much weight."""
    m, out, rng = siege_map.load("cinder-basin"), [], random.Random(12)
    for job, more, cap in (("rifleman", ("battle", "shotgun"), None), ("heavy", ("launcher",), None), ("medic", ("shotgun",), None),
                           ("rifleman", ("battle", "shotgun", "smg", "plate"), None), ("heavy", ("smg",), 5.5),
                           ("engineer", ("shotgun", "barricade"), None), ("infiltrator", ("plasma", "shotgun"), None), ("infiltrator", ("plasma",), 5.5)):
        s = Soldier(1, "p1", "Ann", 0, job)
        s.pack.money = 9999
        for k in (*more, "grenade", "grenade", "smoke", "smoke"):
            assert s.pack.buy(k)
        s.dress()
        s.x, s.y, s.alive, s.hp = 48.0, 56.5, True, 50.0
        if cap:
            s.cap = cap
        start = [[g.w.n, g.ammo, g.spare] for g in s.guns]
        a, k, keys, faces, at, did, heal, load = 0.0, 0, [], [], [], [], [], s.load
        for i in range(1500):
            if i % 15 == 0:
                k = rng.choice((17, 16, 16, 20, 24, 128, 256, 16 | 256, 8192, 16384, 64, 1 | 512, 512, 4 | 512, 33, 0))
                if s.j.cloak:  # what he wants to be, and long enough on one gun to aim it
                    k = rng.choice((k, k, 16, 16, 17)) | rng.choice((0, 0, D.CLOAK, D.CLOAK, D.SCOPE))
                s.heal = rng.choice((0, D.BUILDING) if s.j.builds else (0, 1, 2)) if s.j.tool else 0
            if i in (400, 900):
                s.guns[1].spare = s.guns[1].ammo = 0  # the next one is empty
            if i % 5 == 0:
                a += rng.uniform(-0.5, 0.5)
            keys.append(k)
            faces.append(round(a, 3))
            heal.append(s.heal)
            r = drive(m, s, k, faces[-1])
            if r:
                did.append([i, r])
            if i % 10 == 9:
                at.append([round(v, 6) for v in (s.x, s.y, s.vx, s.vy, s.energy, s.cool)]
                          + [s.rest, int(s.tired), s.up, s.reload, s.ammo, s.spare, s.hold, s.grenades, s.smokes, s.pulses, s.pushed, s.thrown, s.firing, s.scope, s.veil, s.shown, s.aim])
        out.append({"job": s.j.n, "start": [48.0, 56.5], "guns": start, "grenades": s.j.grenades + 2, "smokes": s.j.smokes + 2, "pulses": s.j.pulses, "load": round(load, 9), "cap": cap or 0, "keys": keys,
                    "faces": faces, "heal": heal, "at": at, "did": did})
        assert {r for _, r in did} == {FIRED, THREW, SMOKED, PULSED}
    return out


def _works() -> dict:
    """In the southern hall of Cinder Basin with turrets and barricades in it: somebody who runs about, and shots from all over it."""
    m, rng, j = siege_map.load("cinder-basin").match(), random.Random(14), D.JOBS["engineer"]
    cells = [[46, 60, siege_map.KERB], [52, 61, siege_map.KERB], [44, 59, siege_map.WORKS], [44, 60, siege_map.WORKS], [49, 59, siege_map.WORKS],
             [50, 59, siege_map.WORKS], [55, 60, siege_map.WORKS], [55, 61, siege_map.WORKS]]
    for c in cells:
        assert m.at(*c[:2]) == siege_map.OPEN
        m.put(*c)
    s = SimpleNamespace(x=47.5, y=61.5, vx=0.0, vy=0.0)
    a, k, keys, faces, at, shots = 0.0, 0, [], [], [], []
    for i in range(1200):
        if i % 12 == 0:
            k = rng.choice((0, 1, 1, 1, 2, 4, 8, 5, 9))
        if i % 5 == 0:
            a += rng.uniform(-0.8, 0.8)
        keys.append(k)
        faces.append(round(a, 3))
        move(m, s, k, faces[-1], j.top, 1.0, j.r)
        if i % 10 == 9:
            at.append([round(v, 6) for v in (s.x, s.y, s.vx, s.vy)])
    for i in range(80):
        x, y = rng.uniform(42.1, 57.9), rng.uniform(58.1, 62.9)
        if m.at(int(x), int(y)) != siege_map.OPEN:
            continue
        a = rng.uniform(-math.pi, math.pi)
        q = SimpleNamespace(x=x, y=y, vx=math.cos(a) * 11, vy=math.sin(a) * 11, bounces=1, over=rng.choice((0, 5)))
        start, n = [q.x, q.y, q.vx, q.vy, 1, q.over], 0
        while n < 33 and fly(m, q):
            n += 1
        shots.append([start, [round(q.x, 6), round(q.y, 6)], n, int(m.at(int(q.x + math.copysign(1e-4, q.vx)), int(q.y + math.copysign(1e-4, q.vy))) == siege_map.WORKS)])
    assert sum(q[3] for q in shots) > 5
    return {"cells": cells, "start": [47.5, 61.5], "top": j.top, "r": j.r, "keys": keys, "faces": faces, "at": at, "shots": shots}


def _lobs() -> list:
    """Grenades thrown in and around the halls."""
    m, out, rng = siege_map.load("cinder-basin"), [], random.Random(13)
    for x, y in ((48, 56.5), (50.5, 50.5), (36.5, 50.5), (30.5, 30.5), (19, 25), (14.5, 47.5)) * 6:
        a, v = rng.uniform(-math.pi, math.pi), rng.uniform(1, D.LOB_REACH) / (D.LOB_FLY * D.DT)
        q = SimpleNamespace(x=x, y=y, vx=math.cos(a) * v, vy=math.sin(a) * v, bounces=D.GRENADE.bounces, over=D.LOB_FLY, left=D.LOB_FUSE)
        start, at = [x, y, q.vx, q.vy], []
        while lob(m, q):
            if q.left % 4 == 0:
                at.append([round(n, 6) for n in (q.x, q.y, q.vx, q.vy)])
        out.append({"start": start, "at": at})
    return out


def _smoke() -> list:
    """Clouds among the halls: their outline, and lines of sight through them."""
    m, out, rng = siege_map.load("cinder-basin"), [], random.Random(16)
    for x, y in ((48, 56.5), (50.5, 50.5), (36.5, 50.5), (30.5, 30.5)):
        for age in (1, 12, 30, 299):
            c = siege_smoke.Cloud(1, x, y, m)
            c.age = age
            c.r = c.size()
            lines = []
            for _ in range(40):
                p = [round(v + rng.uniform(-6, 6), 2) for v in (x, y, x, y)]
                lines.append([p, int(c.holds(*p[:2])), round(c.between(*p), 6), int(siege_smoke.hidden([c], *p))])
            out.append({"at": [x, y], "age": age, "r": round(c.r, 6), "ways": [round(w, 6) for w in c.ways], "lines": lines})
    return out


def _flung() -> list:
    """What a pulse does to what flies: [its speed, where it is from who pulsed, the way he looks, how fast it flies then, its new speed]."""
    rng, out = random.Random(17), []
    for i in range(30):
        v, d, a = (0.0, 0.0) if i % 5 == 0 else (rng.uniform(-11, 11), rng.uniform(-11, 11)), rng.uniform(-3, 3) if i % 4 else 0.1, rng.uniform(-3, 3)
        e = rng.uniform(-3, 3) if i % 4 else 0.1
        out.append([list(v), [d, e], a, D.PULSE_V, [round(n, 6) for n in flung(SimpleNamespace(vx=v[0], vy=v[1]), d, e, a, D.PULSE_V)]])
    return out


def _aims() -> list:
    return [[k, n, [round(a, 9) for a in aims(w, 0.5, n)]] for k, w in D.WEAPONS.items() for n in (0, 7, 1234)]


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


def _fars() -> list:
    """The same through a scope, over the whole map."""
    m = siege_map.load("cinder-basin")
    look, n = siege_sight.Sight(m), m.size * m.size
    return [[x, y, f"{int(''.join('1' if look.far(x, y)[i] else '0' for i in range(n)), 2):0{n // 4}x}"] for x, y in ((40, 31), (50, 56), (20, 50))]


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
    GEAR.write_text(json.dumps(gear(), indent=1) + "\n")
