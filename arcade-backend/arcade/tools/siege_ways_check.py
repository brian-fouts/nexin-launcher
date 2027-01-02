"""Nexin Siege: what finding ways costs and how good they are, on a map laid 2x2 as a stand-in for one of 200 x 200 m (tech C3, 7c).

    python -m arcade.tools.siege_ways_check            # about half a minute; times are this machine's, a Pi takes about 2.5 times as long"""
import heapq
import json
import math
import random
import statistics
import sys
import time
import tracemalloc

from arcade.games import siege_data as D
from arcade.games import siege_map, siege_ways
from arcade.games.siege_map import OPEN, SILL, WALL
from arcade.games.siege_ways import Floor, Walker, Ways

STEP_MS = 1000 / D.TICK


def fourfold(id_: str = siege_map.DEFAULT) -> siege_map.SiegeMap:
    """The map four times, 2x2. One flag game, as the first of the four has it."""
    d = json.loads((siege_map.FOLDER / {**siege_map.MAPS, **siege_map.YARDS}[id_]).read_text())
    n = d["size"]
    cells = siege_map.unpack(d["cells"], n * n)
    rows = [cells[y * n:y * n + n] * 2 for y in range(n)] * 2
    at = [(i * n, j * n) for j in (0, 1) for i in (0, 1)]
    out = {**d, "size": 2 * n, "cells": siege_map.pack(b"".join(rows)), "kerbs": [[x + i, y + j] for i, j in at for x, y in d.get("kerbs", ())],
           "starts": [[x + i, y + j] for i, j in at for x, y in d["starts"]], "safe": [[x + i, y + j, w, h] for i, j in at for x, y, w, h in d["safe"]],
           "places": [[x + i, y + j] for i, j in at for x, y in d["places"]], "names": {}, "props": [], "rocks": [], "bases": []}
    out.pop("floors", None)
    for k, (i, j) in enumerate(at):
        for b in d["bases"]:
            b = {**b, "id": f"{b['id']}{k}", "x": b["x"] + i, "y": b["y"] + j, "middle": [b["middle"][0] + i, b["middle"][1] + j],
                 "doors": [[x + i, y + j, w, h] for x, y, w, h in b["doors"]]}
            if "workshop" in b:
                b["workshop"] = [b["workshop"][0] + i, b["workshop"][1] + j]
            out["bases"].append(b)
    return siege_map.SiegeMap(out)


def with_yards(id_: str, count: int = 6) -> siege_map.SiegeMap:
    """A map without safe areas as today's engine can play it: until the dropship is there (7c), a few landing points as far from each other as
    they get are small safe areas, 3 x 3 m."""
    d = json.loads((siege_map.FOLDER / {**siege_map.MAPS, **siege_map.COMING}[id_]).read_text())
    at = [d["starts"][0]]
    while len(at) < count:
        at.append(max(d["starts"], key=lambda p: min(math.dist(p, q) for q in at)))
    safe = [[int(x) - 1, int(y) - 1, 3, 3] for x, y in at]
    return siege_map.SiegeMap({**d, "safe_areas": True, "safe": safe, "starts": [[x + i + 0.5, y + j + 0.5] for x, y, w, h in safe for j in range(h) for i in range(w)]})


def shortest(f: Floor, start: int) -> dict:
    """Cell -> how far it is, as short as a way from cell to cell can be."""
    d, line = {start: 0}, [(0, start)]
    while line:
        k, c = heapq.heappop(line)
        if k > d[c]:
            continue
        for o, far in f.steps[f.out[c]]:
            if k + far < d.get(c + o, 1 << 30):
                d[c + o] = k + far
                heapq.heappush(line, (k + far, c + o))
    return d


def walk(ways: Ways, start: tuple, goal: tuple, budget: int = siege_ways.CELLS_A_STEP) -> tuple:
    """From cell to cell: (the cells, how long that is in fifths of a metre), None if it doesn't get there. It fails on a step through something."""
    f, w, c, out, far = ways.floor, Walker(), start, [start], 0
    for _ in range(20 * f.n):
        if c == goal:
            return out, far
        to = ways.toward(w, goal, c[0] + 0.5, c[1] + 0.5)
        if w.lost:
            return None
        if to is not None:
            o = int(to[0]), int(to[1])
            if o != c:
                step = dict(f.steps[f.out[c[1] * f.n + c[0]]]).get((o[1] - c[1]) * f.n + o[0] - c[0])
                assert step, f"from {c} to {o} through something"
                far, c = far + step, o
                out.append(c)
        ways.work(budget)
    raise AssertionError(f"stuck from {start} to {goal} at {c}")


def old_walk(m, start: tuple, goal: tuple) -> int:
    """How far it is along the whole map's distances, as bots went before."""
    x, y, far = start[0] + 0.5, start[1] + 0.5, 0
    while (int(x), int(y)) != goal:
        u, v = m.toward(goal, x, y)
        far += 7 if u != x and v != y else 5
        x, y = u, v
    return far


def waits(m, count: int, rng, same: bool = False) -> list:
    """Steps until each of so many bots that ask at once knows where to go."""
    floor = [c for c in range(m.size ** 2) if m.floor.reached[c]]
    ways, all_, goal = Ways(m.floor), [], rng.choice(floor)
    for _ in range(count):
        a, b = rng.choice(floor), goal if same else rng.choice(floor)
        all_.append((Walker(), (b % m.size, b // m.size), a % m.size + 0.5, a // m.size + 0.5))
    got: dict = {}
    for step in range(600):
        for i, q in enumerate(all_):
            if i not in got and ways.toward(*q) is not None:
                got[i] = step
        if len(got) == count:
            break
        ways.work()
    return sorted(got.values())


def size(make) -> tuple:
    tracemalloc.start()
    v = make()
    n = tracemalloc.get_traced_memory()[0]
    tracemalloc.stop()
    return n / 1e6, v


def spans(m, rng, count: int) -> tuple:
    """Of random ways, how much longer they are than the way bots took before, and than the shortest, and the worst single one
    against the way before, in parts and m."""
    floor, n = [c for c in range(m.size ** 2) if m.floor.reached[c]], m.size
    ours = theirs = best = 0
    worst = (0.0, 0.0)
    for _ in range(count // 10):
        goal = rng.choice(floor)
        d = shortest(m.floor, goal)
        ways = Ways(m.floor)
        for _ in range(10):
            a = rng.choice(floor)
            start, to = (a % n, a // n), (goal % n, goal // n)
            far = walk(ways, start, to)[1]
            old = old_walk(m, start, to)
            ours, theirs, best = ours + far, theirs + old, best + d[a]
            if old > 100:
                worst = max(worst, (far / old - 1, (far - old) / 5))
        m._ways.clear()
    return ours / theirs - 1, ours / best - 1, theirs / best - 1, *worst


def main() -> None:
    rng = random.Random(7)
    for name, m in (("today's 100 x 100", siege_map.load()), ("2x2, 200 x 200", fourfold()), ("the large Cinder Basin", siege_map.load("cinder-basin-200"))):
        t = time.process_time()
        mb, f = size(lambda: Floor(m.size, m.feet()))
        t = time.process_time()
        Floor(m.size, m.feet())
        print(f"{name}: {len(f.stands)} parts; neighbours and coarse map {mb:.2f} MB, worked out in {1000 * (time.process_time() - t):.0f} ms")
        m.match()  # the first one on a map works out its floor
        t = time.process_time()
        m.match()
        print(f"  match() {1000 * (time.process_time() - t):.2f} ms")
        one = [waits(m, 1, rng)[0] for _ in range(150)]
        print(f"  first direction: median {statistics.median(one) / D.TICK:.2f} s, worst of 150 {max(one) / D.TICK:.2f} s")
        for what, same in (("16 goals", False), ("one goal", True)):
            last = [waits(m, 16, rng, same) for _ in range(25)]
            print(f"  16 at once, {what}: the last one after {statistics.median(w[-1] for w in last) / D.TICK:.2f} s, worst of 25 {max(w[-1] for w in last) / D.TICK:.2f} s")
        over = spans(m, rng, 200)
        print(f"  200 ways: {100 * over[0]:+.1f}% against the ways before; {100 * over[1]:+.1f}% against the shortest (before: {100 * over[2]:+.1f}%), "
              f"the worst one {100 * over[3]:+.0f}% ({over[4]:+.1f} m) against before")
        # many goals, all over the map
        floor, n = [c for c in range(m.size ** 2) if m.floor.reached[c]], m.size

        def fill():
            ways = Ways(m.floor)
            for _ in range(300):
                a, b = rng.choice(floor), rng.choice(floor)
                ways.toward(Walker(), (b % n, b // n), a % n + 0.5, a // n + 0.5)
                while ways.asked:
                    ways.work()
            return ways
        print(f"  kept ways after 300 far goals: {size(fill)[0]:.2f} MB")
        cuts(m, rng)


def cuts(m, rng) -> None:
    """Every kind of place somebody could put something: how long one step's share of the answer takes, and how many steps it waits."""
    g, n, took, steps, none = m.match(), m.size, [], [], 0
    at = [(x, y) for y in range(1, n - 1) for x in range(1, n - 1) if g.at(x, y) == OPEN and g.ground >> y * (n + 1) + x & 1]
    for x, y in rng.sample(at, 300):  # a fuller map: what is built all over
        if g.cuts(((x, y),)) is False:
            g.put(x, y, siege_map.KERB)
    for x, y in rng.sample(at, 2000):
        if not g.ground >> y * (n + 1) + x & 1:
            continue
        cells, k = ((x, y), (x + 1, y)) if g.at(x + 1, y) in (OPEN, SILL) else ((x, y),), 0
        while True:
            t = time.process_time()
            if k:
                g.spread()
            got = g.cuts(cells)
            took.append(1000 * (time.process_time() - t))
            if got is not None:
                break
            k += 1
        steps.append(k)
        none += k > 0
    took.sort()
    print(f"  cuts, {len(steps)} places: median {took[len(took) // 2]:.3f} ms, worst {took[-1]:.2f} ms a step; {none} had to wait, {max(steps)} steps at most")


if __name__ == "__main__":
    sys.exit(main())
