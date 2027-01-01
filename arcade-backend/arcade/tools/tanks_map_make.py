"""Draws Nexin Tanks' map: `python -m arcade.tools.tanks_map_make` writes arcade/games/tanks_map.json and the page's copy.
Lava and rocks of the city site are placed by hand (after the owner's overhead pictures: lava close to one side of the
centre, short rows of rocks), the country between by smooth noise with roads kept open."""
import json
import math
import random
import sys
from collections import deque
from pathlib import Path

from arcade.games.tanks_map import GROUND, LAVA, ROCK, pack

HALF = 256
SITE = (76, 76)
FRONT = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/tanksMap.json"

# from the city's centre, in tiles. Lava: overlapping discs (x, y, r). Rocks: rows (x, y, w, h)
SITE_LAVA = [(11, -13, 4), (15, -14, 5), (20, -12, 4), (24, -15, 3), (17, -19, 3),
             (30, 14, 5), (35, 17, 5), (40, 14, 4), (34, 22, 4), (43, 20, 3),
             (-34, 24, 5), (-37, 30, 5), (-33, 35, 4), (-39, 18, 3),
             (-6, 45, 4), (0, 47, 4), (7, 46, 5), (13, 48, 3), (-44, -30, 5), (-48, -25, 4)]
SITE_ROCK = [(-30, -14, 2, 8), (-28, -14, 6, 2), (8, 24, 8, 2), (-22, 18, 2, 8), (34, -28, 2, 10), (36, -20, 6, 2),
             (-14, -36, 10, 2), (18, 38, 2, 8), (48, -4, 2, 10), (-54, 4, 2, 10), (-20, 52, 8, 2), (28, -50, 8, 2)]


def noise(rng, step):
    n = HALF // step + 3
    g = [[rng.random() for _ in range(n)] for _ in range(n)]

    def at(x, y):
        fx, fy = x / step, y / step
        i, j = int(fx), int(fy)
        u, v = fx - i, fy - j
        u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        return (g[j][i] * (1 - u) + g[j][i + 1] * u) * (1 - v) + (g[j + 1][i] * (1 - u) + g[j + 1][i + 1] * u) * v
    return at


def roads():
    """The open ways out of the site, as points: to the right neighbour, to the lower one, and across."""
    s = SITE[0]

    def curve(a, b, bend):
        out = []
        for i in range(101):
            t = i / 100
            x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            w = math.sin(t * math.pi * 2) * bend
            d = math.hypot(b[0] - a[0], b[1] - a[1])
            out.append((x - (b[1] - a[1]) / d * w, y + (b[0] - a[0]) / d * w))
        return out
    return [curve((s + 4, s), (HALF + 1, 58), 14), curve((s, s + 4), (58, HALF + 1), 14),
            curve((s + 4, s + 4), (HALF + 1, HALF + 1), 22), curve((HALF + 1, 150), (150, HALF + 1), 10)]


# Rock and lava fill whole squares of the buildings' grid (owner: "terrain needs to snap to the grid"). Its lines are the odd
# tiles at every city, so square c covers tiles 2c - 1 and 2c, its middle is at 2c, and square 128 lies across the mirror.
CELLS = HALF // 2 + 1


def make(seed=20261231) -> bytes:
    rng = random.Random(seed)
    big, mid, small = noise(rng, 26), noise(rng, 11), noise(rng, 5)
    kind = noise(rng, 34)
    way = roads()
    t = bytearray(CELLS * CELLS)
    for j in range(CELLS):
        for i in range(CELLS):
            x, y = 2 * i, 2 * j
            dx, dy = x - SITE[0], y - SITE[1]
            v = GROUND
            if max(abs(dx), abs(dy)) > 58:
                n = big(x, y) * 0.55 + mid(x, y) * 0.33 + small(x, y) * 0.12
                road = min(math.hypot(x - a, y - b) for w in way for a, b in w[::2])
                if n > 0.545 and road > 6 + small(x, y) * 3:
                    v = LAVA if kind(x, y) > 0.47 else ROCK
            else:
                wob = (small(x, y) - 0.5) * 2.4
                if any(math.hypot(dx - a, dy - b) < r + wob for a, b, r in SITE_LAVA):
                    v = LAVA
                if any(a <= dx < a + w and b <= dy < b + h for a, b, w, h in SITE_ROCK):
                    v = ROCK
            if i < 2 or j < 2:
                v = ROCK  # the edge of the world
            t[j * CELLS + i] = v
    tidy(t)
    return tiles(t)


def tiles(t) -> bytes:
    return bytes(t[(y + 1) // 2 * CELLS + (x + 1) // 2] for y in range(HALF) for x in range(HALF))


def tidy(t):
    """No crumbs: a square stands only beside another of its kind. No pockets a tank can't reach; no gap narrower than two squares."""
    def get(x, y):
        x, y = min(x, 2 * CELLS - 2 - x), min(y, 2 * CELLS - 2 - y)
        return t[y * CELLS + x] if x >= 0 and y >= 0 else ROCK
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
            if not t[y * CELLS + x] and not any(0 <= u < HALF and 0 <= v < HALF and seen[v * HALF + u] for u in range(2 * x - 2, 2 * x + 2) for v in range(2 * y - 2, 2 * y + 2)):
                t[y * CELLS + x] = LAVA


def flood(t, room, start=SITE):
    """Every tile a body with `room` free tiles around it reaches from the city's centre (the quarter mirrors outside)."""
    def free(x, y):
        return all(0 <= y + b and 0 <= x + a and not t[min(y + b, HALF - 1) * HALF + min(x + a, HALF - 1)]
                   for a in range(-room, room + 1) for b in range(-room, room + 1))
    seen = bytearray(len(t))
    q = deque([start])
    seen[start[1] * HALF + start[0]] = 1
    while q:
        x, y = q.popleft()
        for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            u, v = x + a, y + b
            if 0 <= u < HALF and 0 <= v < HALF and not seen[v * HALF + u] and free(u, v):
                seen[v * HALF + u] = 1
                q.append((u, v))
    return seen


def main():
    t = make()
    text = json.dumps({"half": HALF, "site": list(SITE), "tiles": pack(t)}) + "\n"
    from arcade.games import tanks_map
    tanks_map.FILE.write_text(text)
    FRONT.write_text(text)
    n = len(t)
    print(f"lava {t.count(LAVA) / n:.0%}, rock {t.count(ROCK) / n:.0%}, {len(text)} bytes")
    if "--picture" in sys.argv:  # a quick look: a plain PPM
        col = {GROUND: b"\x8a\x7d\x6c", LAVA: b"\xe8\x7a\x1e", ROCK: b"\x4a\x43\x30"}
        Path(sys.argv[-1]).write_bytes(b"P6 %d %d 255\n" % (HALF, HALF) + b"".join(col[v] for v in t))


if __name__ == "__main__":
    main()
