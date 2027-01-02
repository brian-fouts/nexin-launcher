"""Draws Nexin Tanks' map: `python -m arcade.tools.tanks_map_make` writes arcade/games/tanks_map.json and the page's copy.
Nothing in it is mirrored or repeated (owner: "it should be chaotic. every city should have distinct geometry of lava and
rocks"): each city site is strewn by its own recipe, and the country between is bent noise with winding roads kept open.
Rock and lava fill whole squares of the buildings' grid (owner: "terrain needs to snap to the grid")."""
import json
import math
import random
import sys
from collections import deque
from pathlib import Path

from arcade.games.tanks_map import GROUND, LAVA, ROCK, pack

SIZE = 352
# clockwise from the top left. Even numbers, so that every city builds on the same grid: its lines are the odd tiles, square c
# covers tiles 2c - 1 and 2c, and its middle is at 2c
SITES = ((76, 76), (276, 92), (260, 280), (72, 262))
FRONT = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/tanksMap.json"
CELLS = SIZE // 2 + 1
TOWN = 50  # a site reaches this far from its centre; beyond is country
KEEP = 11.0  # round a command centre, and the street in front of its bay, nothing lies

# what is strewn on each site: pools (chains of discs), streams (a winding band of lava), rows, hooks and heaps of rock
RECIPES = ({"stream": 1, "pool": 1, "heap": 4, "row": 2},
           {"pool": 6, "heap": 2, "hook": 1},
           {"ridge": 5, "heap": 5, "pool": 1},
           {"stream": 1, "ridge": 2, "hook": 3, "pool": 1})


def noise(rng, step):
    n = SIZE // step + 4
    g = [[rng.random() for _ in range(n)] for _ in range(n)]

    def at(x, y):
        fx, fy = max(0.0, min(x, SIZE)) / step, max(0.0, min(y, SIZE)) / step
        i, j = int(fx), int(fy)
        u, v = fx - i, fy - j
        u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        return (g[j][i] * (1 - u) + g[j][i + 1] * u) * (1 - v) + (g[j + 1][i] * (1 - u) + g[j + 1][i + 1] * u) * v
    return at


def roads(rng):
    """Winding open ways between the cities, as lists of points: one to each neighbour, and one across."""
    out = []
    for a, b in ((0, 1), (1, 2), (2, 3), (3, 0), (0, 2)):
        (ax, ay), (bx, by) = SITES[a], SITES[b]
        d = math.hypot(bx - ax, by - ay)
        ux, uy = (bx - ax) / d, (by - ay) / d
        one, two, turn = rng.uniform(-22, 22), rng.uniform(-12, 12), rng.uniform(0.6, 1.5)
        line = []
        for i in range(61):
            t = i / 60
            w = math.sin(t * math.pi) * one + math.sin(t * math.pi * 2 * turn) * math.sin(t * math.pi) * two
            line.append((round(ax + (bx - ax) * t - uy * w, 1), round(ay + (by - ay) * t + ux * w, 1)))
        out.append(line)
    return out


def strew(t, rng, site, recipe):
    """One city site's own lava and rocks."""
    cx, cy = site

    def put(x, y, kind):
        i, j = round(x / 2), round(y / 2)
        dx, dy = 2 * i - cx, 2 * j - cy
        if 0 <= i < CELLS and 0 <= j < CELLS and math.hypot(dx, dy) > KEEP and not (abs(dx) < 8 and 0 < dy < 18):
            t[j * CELLS + i] = kind

    def disc(x, y, r, kind):
        for j in range(-5, 6):
            for i in range(-5, 6):
                if math.hypot(2 * i, 2 * j) < r + rng.uniform(-1.2, 0.8):
                    put(x + 2 * i, y + 2 * j, kind)

    spots = []

    def spot(near, far, gap):
        for _ in range(300):
            a, d = rng.uniform(0, 2 * math.pi), rng.uniform(near, far)
            x, y = cx + d * math.cos(a), cy + d * math.sin(a)
            if 8 < x < SIZE - 8 and 8 < y < SIZE - 8 and all(math.hypot(x - u, y - v) > gap for u, v in spots):
                break
        spots.append((x, y))
        return x, y

    def walk(x, y, a, n, bend, step=2.0):
        for _ in range(n):
            yield x, y
            a += rng.uniform(-bend, bend)
            x, y = x + step * math.cos(a), y + step * math.sin(a)

    for _ in range(recipe.get("stream", 0)):  # past the city on one side, with a ford
        a, side = rng.uniform(0, 2 * math.pi), rng.uniform(27, 33)
        x, y = cx + side * math.cos(a) - 46 * -math.sin(a), cy + side * math.sin(a) - 46 * math.cos(a)
        heading, ford = a + math.pi / 2, rng.randint(17, 28)
        phase = rng.uniform(0, 6)
        for k in range(46):
            w = 6.0 * math.sin(k / 5 + phase)
            px, py = x + 2 * k * math.cos(heading) + w * math.cos(a), y + 2 * k * math.sin(heading) + w * math.sin(a)
            if abs(k - ford) > 3:
                disc(px, py, rng.uniform(2.6, 5.2), LAVA)
        spots.append((cx + side * math.cos(a), cy + side * math.sin(a)))
    for _ in range(recipe.get("ridge", 0)):  # broken rock that runs out of the city
        x, y = spot(18, 40, 17)
        for k, (u, v) in enumerate(walk(x, y, rng.uniform(0, 2 * math.pi), rng.randint(10, 17), 0.45)):
            if k % 9 != 7:
                disc(u, v, rng.uniform(1.4, 3.6), ROCK)
    for _ in range(recipe.get("pool", 0)):
        x, y = spot(18, 47, 17)
        for u, v in walk(x, y, rng.uniform(0, 2 * math.pi), rng.randint(2, 6), 1.0, 3.5):
            disc(u, v, rng.uniform(2.6, 6.0), LAVA)
    for what in ("row", "hook", "heap"):
        for _ in range(recipe.get(what, 0)):
            x, y = spot(14, 46, 13)
            a, n = rng.choice((0, 1)), rng.randint(3, 6)
            if what == "heap":
                disc(x, y, rng.uniform(2.4, 4.8), ROCK)
                continue
            for k in range(n):
                put(x + 2 * k * a, y + 2 * k * (1 - a), ROCK)
            if what == "hook":
                s, end = rng.choice((-1, 1)), rng.choice((0, n - 1))
                for k in range(1, rng.randint(3, 5)):
                    put(x + 2 * end * a + 2 * k * s * (1 - a), y + 2 * end * (1 - a) + 2 * k * s * a, ROCK)


def make(seed=31):
    """(the tiles, the roads)"""
    rng = random.Random(seed)
    big, mid, small = noise(rng, 30), noise(rng, 13), noise(rng, 6)
    bx, by, kind = noise(rng, 22), noise(rng, 22), noise(rng, 26)
    way = roads(rng)
    t = bytearray(CELLS * CELLS)
    for j in range(CELLS):
        for i in range(CELLS):
            x, y = 2 * i, 2 * j
            d = min(math.hypot(x - a, y - b) for a, b in SITES)
            u, v = x + 26 * (bx(x, y) - 0.5), y + 26 * (by(x, y) - 0.5)  # bent, so that nothing runs straight
            n = big(u, v) * 0.5 + mid(u, v) * 0.34 + small(x, y) * 0.16 - 0.12 * max(0.0, 1 - (d - TOWN) / 14)
            if d > TOWN and n > 0.53 and min(math.hypot(x - a, y - b) for w in way for a, b in w) > 6 + 3 * small(x, y):
                t[j * CELLS + i] = LAVA if kind(u, v) > 0.5 else ROCK
    for site, recipe in zip(SITES, RECIPES):
        strew(t, rng, site, recipe)
    for j in range(CELLS):
        for i in range(CELLS):
            edge = min(i, j, CELLS - 1 - i, CELLS - 1 - j)
            if edge < 2 + 2.6 * max(0.0, small(2 * i, 2 * j) - 0.45):
                t[j * CELLS + i] = ROCK  # the edge of the world
    tidy(t)
    return tiles(t), way


def tiles(t) -> bytes:
    return bytes(t[(y + 1) // 2 * CELLS + (x + 1) // 2] for y in range(SIZE) for x in range(SIZE))


def tidy(t):
    """No crumbs: a square stands only beside another of its kind. No pockets a tank can't reach; no gap narrower than two squares."""
    def get(x, y):
        return t[y * CELLS + x] if 0 <= x < CELLS and 0 <= y < CELLS else ROCK
    for _ in range(3):
        keep = bytearray(len(t))
        for y in range(CELLS):
            for x in range(CELLS):
                k = get(x, y)
                if k and any(get(x + a, y + b) == k for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    keep[y * CELLS + x] = k
        t[:] = keep
        # open ground stands only where a block of 2 x 2 squares fits (a tank is one wide), the rest is filled
        fill = {}
        for y in range(CELLS):
            for x in range(CELLS):
                if not get(x, y) and not any(all(not get(x + a + i, y + b + j) for i in (0, 1) for j in (0, 1)) for a in (0, -1) for b in (0, -1)):
                    near = [get(x + a, y + b) for a in (-1, 0, 1) for b in (-1, 0, 1)]
                    fill[y * CELLS + x] = LAVA if near.count(LAVA) >= near.count(ROCK) else ROCK
        for k, v in fill.items():
            t[k] = v
    seen = flood(tiles(t), 1)
    for y in range(CELLS):
        for x in range(CELLS):
            if not t[y * CELLS + x] and not any(0 <= u < SIZE and 0 <= v < SIZE and seen[v * SIZE + u] for u in range(2 * x - 2, 2 * x + 2) for v in range(2 * y - 2, 2 * y + 2)):
                near = [get(x + a, y + b) for a in (-1, 0, 1) for b in (-1, 0, 1)]
                t[y * CELLS + x] = ROCK if near.count(ROCK) > near.count(LAVA) else LAVA


def flood(t, room, start=SITES[0]):
    """Every tile a body with `room` free tiles around it reaches from the first city's centre."""
    def free(x, y):
        return all(0 <= y + b < SIZE and 0 <= x + a < SIZE and not t[(y + b) * SIZE + x + a] for a in range(-room, room + 1) for b in range(-room, room + 1))
    seen = bytearray(len(t))
    q = deque([start])
    seen[start[1] * SIZE + start[0]] = 1
    while q:
        x, y = q.popleft()
        for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            u, v = x + a, y + b
            if 0 <= u < SIZE and 0 <= v < SIZE and not seen[v * SIZE + u] and free(u, v):
                seen[v * SIZE + u] = 1
                q.append((u, v))
    return seen


def main():
    seed = next((int(a) for a in sys.argv[1:] if a.isdigit()), None)
    t, way = make(seed) if seed else make()
    n = len(t)
    print(f"lava {t.count(LAVA) / n:.0%}, rock {t.count(ROCK) / n:.0%}")
    if "--picture" in sys.argv:  # only a quick look: a plain PPM
        col = {GROUND: b"\x8a\x7d\x6c", LAVA: b"\xe8\x7a\x1e", ROCK: b"\x4a\x43\x30"}
        Path(sys.argv[-1]).write_bytes(b"P6 %d %d 255\n" % (SIZE, SIZE) + b"".join(col[v] for v in t))
        return
    # the roads are there for the ground's picture: ruts and lighter earth
    text = json.dumps({"size": SIZE, "sites": [list(s) for s in SITES], "roads": [[list(p) for p in w] for w in way], "tiles": pack(t)}) + "\n"
    from arcade.games import tanks_map
    tanks_map.FILE.write_text(text)
    FRONT.write_text(text)


if __name__ == "__main__":
    main()
