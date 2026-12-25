"""The HUD's small pictures (docs/art/nexin-nebula.md "HUD, minimap and shop"). Emblems and minimap marks are beveled
enamel in dark steel rims, worked out per pixel from their exact outlines at the size they are shown, lit from the upper left
at every heading. The station and gun pictures are renders of the game's own models (nebulaArtPage.ts &sprite, saved by
scripts/nebula-shots.mjs into $NEBULA_SPRITES), scaled down here.
Out: hud_marks.webp and hud_marks2.webp (for screens with 2 px per px), hud_pics.webp (2 px per px), hud_map.webp.
src/art/nebulaHudArt.ts holds the same places."""
import math, os
import numpy as np
from kit import save, smooth, rgb, load, blur, noise
import bpy

TEAMS = ["#3d86ff", "#ff7a1a", "#fff39a", "#2fbf71"]; NEUTRAL = "#8f979c"; BONE = "#e4dac4"; STEEL = "#5b626b"
SS = 8

def poly(P, X, Y):
    """Signed distance to a closed outline, positive inside."""
    d = np.full(X.shape, 1e9); ins = np.zeros(X.shape, bool)
    for i in range(len(P)):
        (ax, ay), (bx, by) = P[i - 1], P[i]; ex, ey = bx - ax, by - ay; px, py = X - ax, Y - ay
        t = np.clip((px * ex + py * ey) / max(1e-9, ex * ex + ey * ey), 0, 1); d = np.minimum(d, np.hypot(px - ex * t, py - ey * t))
        ins ^= ((ay > Y) != (by > Y)) & (X < (bx - ax) * (Y - ay) / ((by - ay) or 1e-9) + ax)
    return np.where(ins, d, -d)

def rot(P, a): return [(x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)) for x, y in P]
def ring(R, w, gap=0.0, a=0.0):
    """A ring's distance; `gap` = half the opening, facing angle a."""
    def f(X, Y):
        r = np.hypot(X, Y); d = w / 2 - np.abs(r - R)
        if gap:
            t = np.abs(np.angle(np.exp(1j * (np.arctan2(Y, X) - a)))); d = np.minimum(d, (t - gap) * r)
        return d
    return f
def emblem(team, s):
    """The team's emblem about `s` px high: disc, triangle, square, diamond, all of about the same area."""
    if team == 0: return lambda X, Y: s * 0.5 - np.hypot(X, Y)
    if team == 1: P = [(0, -0.60 * s), (0.62 * s, 0.46 * s), (-0.62 * s, 0.46 * s)]
    elif team == 2: P = [(-0.455 * s, -0.455 * s), (0.455 * s, -0.455 * s), (0.455 * s, 0.455 * s), (-0.455 * s, 0.455 * s)]
    else: P = [(0, -0.66 * s), (0.58 * s, 0), (0, 0.66 * s), (-0.58 * s, 0)]
    return lambda X, Y: poly(P, X, Y)

class Marks:
    def __init__(self, w, h, k): self.k = k; self.img = np.zeros((h * k, w * k, 4), np.float32)
    def mark(self, x, y, cell, dist, color, rim=1.0, bevel=0.28, flat=0.35, gloss=1.0, under=None):
        """Enamel in a dark rim, in the `cell` px box at (x, y). dist(X, Y) = px inside its outline."""
        k = self.k; n = cell * k * SS; g = (np.arange(n) + 0.5) / (k * SS) - cell / 2; X, Y = np.meshgrid(g, g)
        d = dist(X, Y); cover = np.clip((d + rim) * k * SS + 0.5, 0, 1); inn = np.clip(d * k * SS + 0.5, 0, 1)
        w = max(0.9 / k, bevel * d.max()); h = w * np.sqrt(np.clip(1 - (1 - np.clip(d / w, 0, 1)) ** 2, 0, 1))
        gy, gx = np.gradient(h, 1 / (k * SS)); nz = 1 / np.sqrt(1 + gx * gx + gy * gy); nx, ny = -gx * nz, -gy * nz
        L = np.array([-0.52, -0.62, 0.59]); lit = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
        H = L + np.array([0, 0, 1]); H = H / np.linalg.norm(H); sp = np.clip(nx * H[0] + ny * H[1] + nz * H[2], 0, 1) ** 24
        c = rgb(color); c = c[None, None] * (flat + (1.08 - flat) * lit / 0.59)[..., None] + gloss * 0.5 * sp[..., None] * (lit > 0)[..., None]
        out = np.concatenate([np.clip(c, 0, 1) * inn[..., None] + rgb("#07080b") * (1 - inn[..., None]), cover[..., None]], -1)
        out[..., :3] *= out[..., 3:]; m = cell * k; out = out.reshape(m, SS, m, SS, 4).mean((1, 3))
        a, b = y * k, x * k; o = self.img[a:a + m, b:b + m]; self.img[a:a + m, b:b + m] = out + o * (1 - out[..., 3:])
    def save(self, path):
        a = self.img[..., 3:]; c = np.where(a > 1e-4, self.img[..., :3] / np.maximum(a, 1e-4), 0); save(path, c[::-1], 100, alpha=a[::-1, :, 0])

ARROW = [(7.4, 0), (-5.4, 5.6), (-2.6, 0), (-5.4, -5.6)]
def marks(k, path):
    m = Marks(512, 208, k)
    for t in range(4):
        m.mark(t * 24, 0, 24, emblem(t, 16), TEAMS[t], rim=1.4, bevel=0.42)                   # beside a score
        m.mark(96 + t * 16, 0, 16, emblem(t, 11), TEAMS[t], rim=1.1, bevel=0.4)               # in the scoreboard
        m.mark(160 + t * 12, 0, 12, emblem(t, 7.4), TEAMS[t], rim=1.0, bevel=0.45)            # a ship on the minimap
        m.mark(t * 48, 128, 48, emblem(t, 36), TEAMS[t], rim=2.2, bevel=0.34)                 # loading and results
    for i in range(32): m.mark(i * 16, 24, 16, (lambda P: lambda X, Y: poly(P, X, Y))(rot(ARROW, i / 32 * math.tau)), BONE, rim=1.0, bevel=0.5)
    for t in range(4):
        for i in range(24): m.mark(i * 16, 40 + t * 16, 16, ring(4.6, 2.9, 0.86, i / 24 * math.tau), TEAMS[t], rim=1.0, bevel=0.7, gloss=0.6)
    # the station: a ring wide enough to stand round the ships over it (32 px cells), its four arms on the diagonals (12 px), its orb
    for t in range(5):
        c = (TEAMS + [NEUTRAL])[t]
        m.mark(t * 32, 176, 32, ring(10.7, 2.7), c, rim=1.0, bevel=0.75, gloss=0.6)
        for i in range(4): m.mark(160 + (t * 4 + i) * 12, 176, 12, (lambda P: lambda X, Y: poly(P, X, Y))(rot([(-2.6, -2.3), (1.9, -2.3), (3.1, 0), (1.9, 2.3), (-2.6, 2.3)], math.pi / 4 + i * math.pi / 2)), c, rim=1.0, bevel=0.7, gloss=0.6)
        m.mark(192 + t * 20, 128, 20, lambda X, Y: 2.5 - np.hypot(X, Y), c, rim=0.8, bevel=0.9)
    m.mark(292, 128, 20, lambda X, Y: 2.5 - np.hypot(X, Y), "#14161a", rim=0.8, bevel=0.9, gloss=0.1)
    # gold: three stacked bars, 24 px in the top bar and 16 px beside a sum
    for x, n, z in ((216, 24, 1.0), (240, 16, 0.70)):
        for cx, cy in ((-5.4, 4.6), (5.4, 4.6), (0, -3.6)):
            at = lambda P: [((px + cx) * z, (py + cy) * z) for px, py in P]
            for P, c in ((at([(-5.2, 3.6), (-3.9, -1.0), (3.9, -1.0), (5.2, 3.6)]), "#e2a52c"), (at([(-3.9, -1.0), (-2.9, -3.8), (2.9, -3.8), (3.9, -1.0)]), "#ffdd7a")):
                m.mark(x, 0, n, (lambda P: lambda X, Y: poly(P, X, Y))(P), c, rim=0.9, bevel=0.35, flat=0.5, gloss=0.8)
    m.save(path)

def picture(path):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color"; w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(h, w, 4)[::-1]

def shrink(a, k, gain, lamps=0.0):
    """Averages k x k blocks (straight alpha in and out) and lifts the exposure: a dark hull must still read at 100 px."""
    h, w = a.shape[0] // k, a.shape[1] // k; p = a.copy(); p[..., :3] = p[..., :3] ** 2.2
    hi, lo = p[..., :3].max(-1), p[..., :3].min(-1); lamp = smooth(0.45, 0.8, (hi - lo) / np.maximum(hi, 1e-3)) * smooth(0.10, 0.30, hi)
    p[..., :3] *= (1 + lamps * lamp)[..., None]; p[..., :3] *= p[..., 3:]  # lamps a pixel wide would drown in the steel round them
    p = p[:h * k, :w * k].reshape(h, k, w, k, 4).mean((1, 3)); c = np.where(p[..., 3:] > 1e-3, p[..., :3] / np.maximum(p[..., 3:], 1e-3), 0)
    m = np.maximum(c.max(-1, keepdims=True), 1e-4); c = c * (1 - np.exp(-m * gain)) / m; return np.concatenate([np.clip(c, 0, 1) ** (1 / 2.2), p[..., 3:]], -1)

def fire(out, fx, x, y, size, step):
    """A small fire with its smoke (cells of the game's effects sheet, fx.py), centred at (x, y)."""
    C = 128
    def cell(i, n):
        r, c = divmod(i, 8); a = fx[r * C:r * C + C, c * C:c * C + C]; k = C // n; return a[:k * n, :k * n].reshape(n, k, n, k, -1).mean((1, 3))
    def over(px, py, col, al):
        n = al.shape[0]; a, b = int(py - n / 2), int(px - n / 2); a0, b0, a1, b1 = max(0, a), max(0, b), min(out.shape[0], a + n), min(out.shape[1], b + n)
        S = (slice(a0 - a, a1 - a), slice(b0 - b, b1 - b)); o = out[a0:a1, b0:b1]; al = al[S][..., None]
        A = al + o[..., 3:] * (1 - al); o[..., :3] = (col[S] * al + o[..., :3] * o[..., 3:] * (1 - al)) / np.maximum(A, 1e-3); o[..., 3:] = A
    s = cell(16 + 5 + step, size * 2); over(x + size * 0.45, y - size * 0.5, 0.16 + 0.34 * s[..., :1] * np.ones(3), s[..., 1] * 0.75)
    f = cell(48 + step * 4, int(size * 1.5)); h = f[..., :1]
    over(x, y, np.clip(smooth(0.0, 0.45, h) * np.array([1.0, 0.20, 0.04]) + smooth(0.45, 1.0, h) * np.array([0.0, 0.50, 0.14]), 0, 1), np.clip(f[..., 1] * 1.3, 0, 1))

def pics(src, path, fx):
    """832 x 784: 208 x 112 station pictures, one row a team (whole, hurt, gone), nobody's and the burnt-out one in the
    last column; then the four gun tiles, 168 x 168, and under them the needle gun's."""
    out = np.zeros((784, 832, 4), np.float32)
    def put(x, y, a): out[y:y + a.shape[0], x:x + a.shape[1]] = a
    for t in range(4):
        for i, n in enumerate(("whole", "hurt", "gone")):
            a = shrink(picture(f"{src}/{n}{t}.png"), 4, 1.9, 1.8)
            if n == "hurt":
                for j, (x, y) in enumerate(((32, 16), (176, 16), (32, 88), (176, 88))): fire(a, fx, x, y, 16, j)
            put(i * 208, t * 112, a)
        put(t * 168, 448, shrink(picture(f"{src}/gun{t}.png"), 5, 1.5)[:168, :168]); put(t * 168, 616, shrink(picture(f"{src}/needle{t}.png"), 5, 1.5)[:168, :168])
    put(624, 0, shrink(picture(f"{src}/neutral.png"), 4, 2.4)); put(624, 112, shrink(picture(f"{src}/dead.png"), 4, 2.4))
    save(path, out[::-1, :, :3], 92, alpha=out[::-1, :, 3])

def plate(path, tex):
    """The minimap's plate, 2 px per px (292 square): dark steel, engraved round the edge, a faint print of the nebula."""
    n = 292; g = (np.arange(n) + 0.5) - n / 2; X, Y = np.meshgrid(g, g); e = n / 2 - np.maximum(np.abs(X), np.abs(Y))
    neb = load(tex + "/space_nebula.webp", 512)[::-1][100:100 + n, 60:60 + n]; neb = blur(neb, 1.2)
    metal = noise(1024, 256, 5, 2)[:n, :n] * 0.5 + blur(np.random.default_rng(3).random((n, n)).astype(np.float32), 0.8) * 0.5
    brushed = np.random.default_rng(8).random((n, 1)).astype(np.float32) * 0.5 + metal * 0.5
    c = rgb("#14171d") * (0.80 + 0.38 * brushed[..., None]) + neb * np.array([0.9, 0.9, 1.0]) * 0.42
    c = c * (0.72 + 0.28 * smooth(0, 60, e))[..., None]
    def groove(at, w):
        s = smooth(w, 0, np.abs(e - at)); return s
    side = np.where(np.abs(X) > np.abs(Y), np.sign(X), 0) + np.where(np.abs(Y) >= np.abs(X), np.sign(Y), 0)  # -1: upper and left edges
    for at, w in ((9, 1.6), (13, 1.1)):
        c = c * (1 - 0.75 * groove(at, w))[..., None]; c = c + (np.where(side > 0, 0.10, 0.045) * groove(at - 1.7 * side, 1.2))[..., None]
    for sx in (-1, 1):  # engraved corner angles
        for sy in (-1, 1):
            u, v = n / 2 - sx * X, n / 2 - sy * Y; cut = smooth(1.3, 0, np.abs(u + v - 46)) * (u > 13) * (v > 13); c = c * (1 - 0.6 * cut)[..., None]
    f = smooth(5, 3.4, e)[..., None]; up = np.where(side < 0, 0.44, 0.17)[..., None] * (0.8 + 0.4 * metal[..., None]); c = c * (1 - f) + f * up * np.array([0.92, 0.96, 1.0])
    c = c * smooth(-0.4, 1.2, e)[..., None]
    save(path, np.clip(c, 0, 1)[::-1], 90)

def build(out_models, out_tex):
    marks(1, out_tex + "/hud_marks.webp"); marks(2, out_tex + "/hud_marks2.webp")
    plate(out_tex + "/hud_map.webp", out_tex)
    if os.environ.get("NEBULA_SPRITES"): pics(os.environ["NEBULA_SPRITES"], out_tex + "/hud_pics.webp", picture(out_tex + "/fx.webp"))
