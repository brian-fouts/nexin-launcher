"""Nexin Tanks: how the terrain pictures go together, on the real map. The page's drawing code is a port of this file.

  python terrain_preview.py <out folder> [name x y w h | all]      writes <name>-24.png and <name>-39.png (px per tile)

THE GROUND IS BAKED IN PIECES of 8 x 8 tiles (512 x 512 px at 64 px per tile). Every choice comes from hash(tile x, tile y, salt), so a
piece is the same whenever it is made, and things that cross a piece's side are drawn into both. Canvas calls per piece, in this order
(see piece()); the words in [ ] are globalCompositeOperation:

  1 ground       ground.webp, 16 x 16 tiles, by world position; and a second time swapped over, through a soft mask: see mixed().
  2 tone         a 10 x 10 px picture, one grey pixel per tile and one spare all round, enlarged 64x with smoothing [overlay].
                 128 changes nothing, lower is darker. This gives the large light and dark places and the roads.
  3 dressing     ash and ruts first, then stones, cracks and grit [source-over]. Only where all tiles within reach are ground.
  4 shore hole   lava-shore.webp layer 0 [destination-out]: the piece becomes see-through where the lava is.
  5 shore lip    lava-shore.webp layer 1 [source-over].
  6 rock shadows all of them at full black into one spare canvas, that canvas once at 45% [source-over]. So they never add up.
  7 rocks        rock slab on inner tiles, then the boulders in the order of the fill, then the ones lying on top, each with its own shadow.
  8 crust        only pieces with lava: lava_crust() goes UNDER all this [destination-over]. Its cracks stay see-through.

EACH FRAME, only behind pieces with lava: lava-melt.webp as a repeating pattern (8 x 8 tiles) moving 0.15 tile/s, a second time swapped over,
1.4 times larger (so the two never repeat together), at 50%, moving 0.1 tile/s another way, then the pieces. The breathing (15% over 6 s) belongs to the melt.

SWAPPED OVER: any of these pictures may be drawn with x and y exchanged, setTransform(0, 1, 1, 0, 0, 0). The light comes from exactly the upper
left, so it stays right, and shadows too. That is the only mirroring allowed. It doubles the boulders and hides the repeats.

Shrinking a 64 px piece to 24 px per tile in one step sparkles: bake at the screen's scale, or set imageSmoothingQuality "high".
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops

HERE = Path(__file__).resolve().parent
ART = HERE.parents[1] / "public/art-textures/tanks"
GAMES = HERE.parents[2] / "arcade-backend/arcade/games"
GROUND, LAVA, ROCK = 0, 1, 2
T, P = 64, 8  # px per tile, tiles per piece
EDGE = 32     # rock drawn beyond the map's edge, in tiles


# ---------------------------------------------------------------------------------------------- chance and noise
def hash_(x, y, salt):
    """32 bits from two whole numbers (negative too). In TypeScript: Math.imul for each product, >>> 0 at the end."""
    M = 0xFFFFFFFF
    h = ((x * 0x1F1F1F1F) ^ (y * 0x5F356495) ^ (salt * 0x2545F491)) & M
    h = ((h ^ (h >> 15)) * 0x2C1B3C6D) & M
    h = ((h ^ (h >> 12)) * 0x297A2D39) & M
    return h ^ (h >> 15)


def noise(x, y, size, salt):
    """Smooth value noise, 0 to 1, with places about `size` tiles wide."""
    fx, fy = x / size, y / size; i, j = math.floor(fx), math.floor(fy); u, v = fx - i, fy - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v); g = lambda a, b: (hash_(i + a, j + b, salt) & 1023) / 1023
    return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v


# ---------------------------------------------------------------------------------------------- the map
class World:
    """Tiles, the rock fill and the roads. Made once, when the map is known."""
    def __init__(self):
        d = json.loads((GAMES / "tanks_map.json").read_text()); import base64
        half = d["half"]; raw = np.frombuffer(base64.b64decode(d["tiles"]), np.uint8)
        q = ((raw[:, None] >> (np.arange(4) * 2)) & 3).reshape(half, half); t = np.block([[q, q[:, ::-1]], [q[::-1], q[::-1, ::-1]]])
        self.n = 2 * half; self.half = half; self.site = d["site"]
        self.t = np.pad(t, EDGE, constant_values=ROCK)
        self.roads = self.make_roads(); self.ruts = self.make_ruts(); self.rocks = self.fill()

    def at(self, x, y): return self.t[min(max(y + EDGE, 0), self.n + 2 * EDGE - 1), min(max(x + EDGE, 0), self.n + 2 * EDGE - 1)]

    def make_roads(self):
        """The open ways between the cities: the same four curves as arcade/tools/tanks_map_make.py, for the upper left quarter."""
        s, e = self.site[0], self.half + 1; out = []
        for a, b, bend in (((s + 4, s), (e, 58), 14), ((s, s + 4), (58, e), 14), ((s + 4, s + 4), (e, e), 22), ((e, 150), (150, e), 10)):
            d = math.hypot(b[0] - a[0], b[1] - a[1]); line = []
            for i in range(0, 101, 2):
                t = i / 100; w = math.sin(t * math.pi * 2) * bend
                line.append((a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / d * w, a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / d * w))
            out.append(line)
        return out

    def road(self, x, y):
        """How far the nearest road's middle is, in tiles."""
        mx, my = x > self.half, y > self.half
        qx, qy = self.n - x if mx else x, self.n - y if my else y; best = 99.0
        for line in self.roads:
            for (ax, ay), (bx, by) in zip(line, line[1:]):
                dx, dy = bx - ax, by - ay; t = min(max(((qx - ax) * dx + (qy - ay) * dy) / (dx * dx + dy * dy), 0), 1)
                d = math.hypot(ax + dx * t - qx, ay + dy * t - qy)
                if d < best: best = d
        return best

    def fill(self):
        """Boulders on every rock tile: big ones where they fit, then smaller, then whatever still shows is covered (they may overlap).
        One pass over the whole map (a few ms in the browser). -> [(x, y, kind, swapped, scale)] sorted from upper left to lower right."""
        rock = self.t == ROCK; n = rock.shape[0]; free = rock.copy(); out = []
        I = np.pad(rock.astype(np.int32), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
        solid = lambda x, y, w, h: x >= 0 and y >= 0 and x + w <= n and y + h <= n and I[y + h, x + w] - I[y, x + w] - I[y + h, x] + I[y, x] == w * h
        def put(x, y, w, h):
            ks = SIZES[w, h]; free[y:y + h, x:x + w] = False; out.append((x - EDGE, y - EDGE, *ks[hash_(x, y, 7) % len(ks)], 1))
        spots = [(int(x), int(y)) for y, x in np.argwhere(rock)]
        # `odds`: a big one is left out now and then, so large ridges don't become rows
        for (w, h), odds in (((4, 4), 55), ((4, 2), 45), ((2, 4), 60), ((3, 3), 60), ((4, 2), 100), ((2, 4), 100), ((2, 2), 100)):
            for x, y in spots:
                if free[y, x] and hash_(x, y, w * 8 + h) % 100 < odds and solid(x, y, w, h) and free[y:y + h, x:x + w].all(): put(x, y, w, h)
        for x, y in spots:
            if not free[y, x]: continue
            best = None
            for w, h in ((2, 2), (3, 3), (4, 2), (2, 4)):  # the one that lies wholly on rock and covers most of what is still open
                for a in range(w):
                    for b in range(h):
                        if solid(x - a, y - b, w, h):
                            g = int(free[y - b:y - b + h, x - a:x - a + w].sum()) * 4 - w * h
                            if best is None or g > best[0]: best = (g, x - a, y - b, w, h)
            if best: put(*best[1:])
            else: free[y, x] = False; out.append((x - EDGE, y - EDGE, *SIZES[2, 2][hash_(x, y, 7) % 4], .5))  # a lone tile (16 on this map): a small one
        # shadows and overlaps run to the lower right, so that is the drawing order
        K = INFO["rock"]["kinds"]; order = lambda r: (2 * r[0] + 2 * r[1] + (K[r[2]]["tw"] + K[r[2]]["th"]) * r[4], r[0])
        # wide ridges: more boulders lying on top, off the rows, only where rock goes on for a tile all round them
        self.tops = []; taken = np.zeros_like(rock)
        for x, y in spots:
            r = hash_(x, y, 9) % 100
            if r < 50:
                w, h = ((3, 3), (4, 2), (2, 4), (2, 2), (4, 4))[r % 5]
                if solid(x - 1, y - 1, w + 2, h + 2) and not taken[y:y + h, x:x + w].any(): taken[y:y + h, x:x + w] = True; ks = SIZES[w, h]; self.tops.append((x - EDGE, y - EDGE, *ks[hash_(x, y, 8) % len(ks)], 1))
        self.tops.sort(key=order); return sorted(out, key=order)

    def make_ruts(self):
        """Old wheel lines along the roads, a piece of 4 tiles every 2.2, left out where a noise is low. -> [(x, y, direction)]"""
        out = []
        for line in self.roads:
            left = 14.0
            for (ax, ay), (bx, by) in zip(line, line[1:]):
                d = math.hypot(bx - ax, by - ay); at = left
                while at < d:
                    x, y = ax + (bx - ax) * at / d, ay + (by - ay) * at / d; at += 2.2
                    if x < self.half and y < self.half:
                        for mx in (0, 1):
                            for my in (0, 1):
                                X, Y = self.n - x if mx else x, self.n - y if my else y
                                if noise(X, Y, 12, 6) > .5: out.append((X, Y, math.atan2((ay - by) if my else (by - ay), (ax - bx) if mx else (bx - ax))))
                left = at - d
        return out


# ---------------------------------------------------------------------------------------------- pictures
INFO = json.loads((ART / "terrain.json").read_text())
PIC = {k: Image.open(ART / v["file"]).convert("RGBA") for k, v in INFO.items()}
SIZES = {}  # footprint -> [(kind, swapped over)]
for f_ in (0, 1):
    for i_, k_ in enumerate(INFO["rock"]["kinds"]): SIZES.setdefault((k_["th"], k_["tw"]) if f_ else (k_["tw"], k_["th"]), []).append((i_, f_))


def put(canvas, im, x, y):
    """source-over, at whole pixels, cut off at the sides"""
    x, y = round(x), round(y); a = (max(-x, 0), max(-y, 0)); b = (min(im.width, canvas.width - x), min(im.height, canvas.height - y))
    if b[0] > a[0] and b[1] > a[1]: canvas.alpha_composite(im.crop((*a, *b)), (x + a[0], y + a[1]))


def cut(name, x, y, w, h): return PIC[name].crop((x, y, x + w, y + h))


def swapped(im): return im.transpose(Image.TRANSPOSE)


def with_alpha(im, k): r = im.copy(); r.putalpha(im.getchannel("A").point(lambda v: round(v * k))); return r


def spread(small):
    """10 x 10 px, one per tile and one spare all round -> 512 x 512, smoothed (canvas: drawImage 640 x 640 at -64, -64)"""
    return small.resize(((P + 2) * T,) * 2, Image.BILINEAR).crop((T, T, T + P * T, T + P * T))


# ---------------------------------------------------------------------------------------------- one piece
def tone(w, x, y):
    """The ground's lightness at a tile's middle, for [overlay]: 0.72 = the dark hex, 1 = as it is, 1.22 = the light hex."""
    v = noise(x, y, 23, 1) * .55 + noise(x, y, 10, 2) * .30 + noise(x, y, 4.5, 3) * .15
    k = 1 + max(-1, min(1, (v - .5) * 3.4)) * (.26 if v < .5 else .17)
    d = w.road(x, y); r = max(0, min(1, (6.5 + noise(x, y, 6, 4) * 3 - d) / 5))
    return k + (1.15 - k) * r * .55


def dressing(w, px, py, big):
    """What lies on the ground around this piece: (x, y in tiles, frame, turn, swapped over). big: ash, otherwise stones, cracks, grit."""
    D = INFO["ground-dressing"]; out = []; step = 5 if big else 3  # one try per block of step x step tiles
    for j in range((py * P - 4) // step, (py * P + P + 4) // step + 1):
        for i in range((px * P - 4) // step, (px * P + P + 4) // step + 1):
            h = hash_(i, j, 11 + big); x = (i + ((h >> 8) & 255) / 255) * step; y = (j + ((h >> 16) & 255) / 255) * step; roll = h & 255
            if big:
                if roll < 130: f, turn, reach = D["ash"][0] + (h >> 24) % 3, ((h >> 4) & 15) * math.pi / 8, 1.6
                else: continue
            else:  # in clusters: many where this noise is high, none where it is low
                if roll > 330 * (noise(x, y, 9, 5) - .22): continue
                kind = (h >> 24) & 7; a, b = D["stones"] if kind < 3 else D["cracks"] if kind < 5 else D["grit"]
                f, turn, reach = a + (h >> 27) % (b - a), 0, 1.3  # never turned: they are lit from the upper left
            if all(w.at(math.floor(x + a * reach), math.floor(y + b * reach)) == GROUND for a in (-1, 0, 1) for b in (-1, 0, 1)): out.append((x, y, f, turn, not big and h >> 23 & 1))
    if big: out += [(x, y, D["rut"], a, 0) for x, y, a in w.ruts if abs(x - px * P - 4) < 6.1 and abs(y - py * P - 4) < 6.1]
    return out


def boulder(k, f, s, shadow=False):
    R = INFO["rock"]; q = cut("rock", *R["kinds"][k]["shadow" if shadow else "rect"]); z = R["shadowScale"] * s if shadow else s
    if z != 1: q = q.resize((round(q.width * z), round(q.height * z)), Image.BILINEAR)
    return swapped(q) if f else q


def at_place(im, px, py):
    """A piece's part of a repeating picture (lava-crust is one piece wide, ground two)."""
    S = P * T; n = im.width // S; return im.crop((px % n * S, py % n * S, px % n * S + S, py % n * S + S))


def mask(px, py, size, salt, middle, hard):
    """A soft world-wide mask as one alpha per tile: 0 to 1 where noise(size, salt) crosses `middle`."""
    m = Image.new("L", (P + 2,) * 2)
    for j in range(P + 2):
        for i in range(P + 2): m.putpixel((i, j), round(255 * max(0, min(1, (noise(px * P + i - .5, py * P + j - .5, size, salt) - middle) * hard + .5))))
    return spread(m)


def mixed(a, b, m):
    """b where the mask is on, a elsewhere. Canvas: b in a spare canvas with the mask [destination-in], drawn over a (a is opaque: ground);
    for the crust, whose cracks must stay open, first cut the mask out of a [destination-out], then add b [lighter]."""
    return Image.composite(b, a, m)


def lava_crust(px, py):
    """The crust under one piece. lava-crust.webp repeats every 8 tiles, so it is mixed with itself swapped over. And where a wider noise is
    high a third copy lies on top of it: few cracks of both meet, so the lava there is nearly closed."""
    C = PIC["lava-crust"]; other = swapped(C); N = P * T; roll = lambda im, x, y: ImageChops.offset(im, x * T, y * T)
    a = mixed(C, roll(other, 3, 6), mask(px, py, 4, 21, .5, 12)); top = roll(other, 6, 1)
    top.putalpha(ImageChops.multiply(top.getchannel("A"), mask(px, py, 7, 22, .66, 9))); return Image.alpha_composite(a, top)


def piece(w, px, py):
    """-> 512 x 512 RGBA, see-through at the lava's cracks"""
    S = P * T; X, Y = px * P, py * P
    # 1 ground
    G = PIC["ground"]; g = mixed(at_place(G, px, py), at_place(swapped(G), px + 1, py), mask(px, py, 6, 23, .5, 6))
    g = np.asarray(g.convert("RGB"), np.float32) / 255
    # 2 tone [overlay]
    t = Image.new("L", (P + 2,) * 2)
    for j in range(P + 2):
        for i in range(P + 2): t.putpixel((i, j), min(255, round(127.5 * tone(w, X + i - .5, Y + j - .5))))
    k = np.asarray(spread(t), np.float32)[..., None] / 255; g = np.where(g < .5, 2 * g * k, 1 - 2 * (1 - g) * (1 - k))
    c = Image.fromarray((g * 255 + .5).astype(np.uint8)).convert("RGBA")
    # 3 dressing
    for big in (1, 0):
        for x, y, f, turn, swap in dressing(w, px, py, big):
            fx, fy, n = INFO["ground-dressing"]["rects"][f]; im = cut("ground-dressing", fx, fy, n, n)
            if swap: im = swapped(im)
            if turn: im = im.rotate(-math.degrees(turn), Image.BICUBIC)
            put(c, im, (x - X) * T - n / 2, (y - Y) * T - n / 2)
    # 4, 5 shore: pieces sit on the tiles' corners, x and y from 0 to 8
    cols = []; lava = False
    for y in range(P + 1):
        for x in range(P + 1):
            wx, wy = X + x, Y + y
            case = sum(1 << i for i, (a, b) in enumerate(((-1, -1), (0, -1), (-1, 0), (0, 0))) if w.at(wx + a, wy + b) == LAVA)
            if case: lava = True; cols.append((x * T - T // 2, y * T - T // 2, (hash_(wx, wy, 31) & 3) * 16 + case))
    at = lambda f: cut("lava-shore", f % 16 * T, f // 16 * T, T, T)
    if lava:
        hole = Image.new("RGBA", (S, S))
        for x, y, f in cols: put(hole, at(f), x, y)
        c.putalpha(ImageChops.subtract(c.getchannel("A"), hole.getchannel("A")))  # [destination-out]
        for x, y, f in cols: put(c, at(64 + f), x, y)
    # 6, 7 rocks
    R = INFO["rock"]; near = w.near(px, py, w.rocks)
    if near:
        sh = Image.new("RGBA", (S, S))
        for x, y, k, f, s in near:
            put(sh, boulder(k, f, s, True), (x - X) * T - R["ax"] * s, (y - Y) * T - R["ay"] * s)
        dark = Image.new("RGBA", (S, S), (0x14, 0x11, 0x0F, 255)); dark.putalpha(sh.getchannel("A").point(lambda v: round(v * .45))); c.alpha_composite(dark)
        sx, sy, _, _ = R["slab"]; n = R["slabTiles"]
        for y in range(P):
            for x in range(P):  # the slab lies only under tiles with rock all round: its straight sides stay hidden
                if all(w.at(X + x + a, Y + y + b) == ROCK for a in (-1, 0, 1) for b in (-1, 0, 1)): put(c, cut("rock", sx + (X + x) % n * T, sy + (Y + y) % n * T, T, T), x * T, y * T)
        for x, y, k, f, s in near: put(c, boulder(k, f, s), (x - X) * T - R["ax"] * s, (y - Y) * T - R["ay"] * s)
        for x, y, k, f, s in w.near(px, py, w.tops):
            put(c, with_alpha(boulder(k, f, s, True), .45), (x - X) * T - R["ax"], (y - Y) * T - R["ay"]); put(c, boulder(k, f, s), (x - X) * T - R["ax"], (y - Y) * T - R["ay"])
    # 8 crust [destination-over]
    if lava: c = Image.alpha_composite(lava_crust(px, py), c)
    return c, lava


def near(self, px, py, rocks):
    """The boulders that touch a piece, shadows included. The page keeps them sorted into pieces beforehand."""
    X, Y = px * P, py * P; return [r for r in rocks if X - 5.2 < r[0] < X + P + .3 and Y - 5.2 < r[1] < Y + P + .3]


World.near = near


# ---------------------------------------------------------------------------------------------- a screen
def melt(w, h, x0, y0, time):
    """The moving part, seen through the cracks."""
    out = Image.new("RGBA", (w, h))
    for (vx, vy), k in (((.13, .075), 1), ((-.06, .08), .5)):
        m = PIC["lava-melt"]
        if k < 1: m = with_alpha(swapped(m).resize((717, 717), Image.BILINEAR), k)
        n = m.width; ox, oy = round((vx * time - x0) * T) % n, round((vy * time - y0) * T) % n
        for y in range(oy - n, h, n):
            for x in range(ox - n, w, n): put(out, m, x, y)
    return out


def screen(w, x0, y0, tw, th, time=0.0):
    """tw x th tiles from x0, y0, at 64 px per tile"""
    out = melt(round(tw * T), round(th * T), x0, y0, time)
    for py in range(math.floor(y0 / P), math.floor((y0 + th) / P) + 1):
        for px in range(math.floor(x0 / P), math.floor((x0 + tw) / P) + 1): put(out, piece(w, px, py)[0], (px * P - x0) * T, (py * P - y0) * T)
    return out.convert("RGB")


SCREENS = {"city": (76, 82, 54, 18.5), "lava": (100, 176, 54, 18.5), "rocks": (68, 143, 54, 18.5), "road": (150, 92, 54, 18.5), "edge": (12, 14, 54, 18.5)}

if __name__ == "__main__":
    out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); w = World(); print(len(w.rocks), "boulders")
    pick = sys.argv[2:] or ["all"]
    todo = {pick[0]: tuple(map(float, pick[1:5]))} if len(pick) == 5 else {k: v for k, v in SCREENS.items() if k in pick or "all" in pick}
    for name, (cx, cy, tw, th) in todo.items():
        a = screen(w, cx - tw / 2, cy - th / 2, tw, th)
        for z in (24, 39): a.resize((round(tw * z), round(th * z)), Image.LANCZOS).save(out / f"terrain-{name}-{z}.png")
        print(name, flush=True)
