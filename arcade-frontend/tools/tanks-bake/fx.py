"""Shell, muzzle flash, hits and the tank explosion, by script (no outside source): python fx.py [shell muzzle hit explosion]
Smoke, dust and fire are volumes of noise, one cell per pixel, lit by the game's sun from the upper left and seen from above."""
import math, sys
import numpy as np
from PIL import Image, ImageDraw
from pack import save, straight, premul, over

F = np.float32
def lin(h): c = F([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055).astype(F)
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

_noise = {}
def noise(seed, n=128, beta=2.15):
    """Periodic 3D noise like billowing smoke, about 0..1."""
    if (seed, n) not in _noise:
        r = np.random.default_rng(seed); f = np.fft.fftfreq(n) * n
        k = np.sqrt(f[:, None, None] ** 2 + f[None, :, None] ** 2 + f[None, None, :] ** 2); k[0, 0, 0] = 1
        def field(b, lo): v = np.fft.ifftn(np.fft.fftn(r.standard_normal((n, n, n))) / k ** b * (k > lo)).real; return v / v.std()
        a = 1 - np.minimum(np.abs(field(beta, 1.5)), 2) / 2  # ridged: the creases between billows
        _noise[seed, n] = (0.55 * a + 0.45 * smooth(-2.2, 2.2, field(beta + 0.1, 1.5))).astype(F)
    return _noise[seed, n]

def sample(vol, xs, ys, zs):
    """The noise at a grid of positions, linear along each axis (positions in cells of the noise)."""
    n = vol.shape[0]
    def along(a, p, axis):
        i = np.floor(p).astype(int); f = (p - i).astype(F); s = [1, 1, 1]; s[axis] = -1; f = f.reshape(s)
        return np.take(a, i % n, axis) * (1 - f) + np.take(a, (i + 1) % n, axis) * f
    return along(along(along(vol, ys, 0), xs, 1), zs, 2)

RAMP = [(0.0, "#000000"), (0.22, "#3a0d05"), (0.42, "#a8330c"), (0.62, "#ee7a1c"), (0.82, "#ffc154"), (1.0, "#fff3cf")]
def fire(h):
    h = np.clip(h, 0, 1); K = [k for k, _ in RAMP]; C = np.stack([lin(c) for _, c in RAMP]); return np.stack([np.interp(h, K, C[:, i]) for i in range(3)], -1).astype(F)

def cloud(w, h, puffs, albedo, heat=0.0, seed=1, grow=1.0, rough=0.75, thick=0.10, erode=0.0, detail=1.0, at=(0.5, 0.5), depth=None, glow=1.6):
    """Draws puffs [(x, y, z, r, weight)] in px from the picture's origin `at`; premultiplied sRGB out. grow = how far the
    billows themselves have swollen; erode = eats the smoke away from outside (fading without going glassy)."""
    d = depth or min(w, h); y = np.arange(h, dtype=F) + 0.5 - at[1] * h; x = np.arange(w, dtype=F) + 0.5 - at[0] * w; z = np.arange(d, dtype=F) + 0.5
    s = detail / grow
    q = 0.68 * sample(noise(seed), x * s + 40, y * s + 70, z * s + 11) + 0.32 * sample(noise(seed + 1), x * s * 2.7 + 9, y * s * 2.7, z * s * 2.7 + 50)
    f = np.full((h, w, d), -9, F)
    for px, py, pz, r, k in puffs:
        R = np.sqrt((x[None, :, None] - px) ** 2 + (y[:, None, None] - py) ** 2 + (z[None, None, :] - pz) ** 2); f = np.maximum(f, (1 - R / r) * k)
    f += (q - 0.62) * 2 * rough - erode; den = smooth(0.0, 0.45, f) * thick * (0.5 + 0.8 * q)
    shade = np.zeros_like(den); step = max(2, round(min(w, h) / 40))
    for i in range(1, 11):  # towards the sun: up, left and above
        a = i * step; up = math.ceil(a * 1.4 * 0.71 * 1.43); sh = np.zeros_like(den)
        if a < h and a < w and up < d: sh[a:, a:, :d - up] = den[:-a, :-a, up:]
        shade += sh * step * 1.75
    sky = np.cumsum(den[:, :, ::-1], 2)[:, :, ::-1]
    gy, gx, gz = np.gradient(f); n = np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-4  # which way each billow faces
    facing = np.clip((gx * 0.406 + gy * 0.406 - gz * 0.819) / n, -0.25, 1); del gx, gy, gz
    light = 1.05 * np.exp(-shade * 0.60) * (0.22 + 0.78 * np.clip(facing, 0, 1)) + 0.30 * np.exp(-sky * 0.35) * (0.7 + 0.3 * facing) + 0.04
    o = 1 - np.exp(-den * 1.6); T = np.cumprod(1 - o[:, :, ::-1], 2)[:, :, ::-1]; before = np.concatenate([T[:, :, 1:], np.ones((h, w, 1), F)], 2); wgt = before * o
    alb = lin(albedo); col = (wgt * light).sum(2)[..., None] * alb; A = 1 - T[:, :, 0]
    if heat > 0:
        hot = np.clip(heat * (0.30 + 1.0 * np.clip(f, 0, 1.2)) * (0.45 + 0.9 * q) - (1 - heat) * 0.25, 0, 1); H = (wgt * hot).sum(2) / np.maximum(A, 1e-3)
        e = fire(H * 1.15); m = smooth(0.12, 0.40, H)[..., None] * A[..., None]; col = col * (1 - 0.75 * m / np.maximum(A[..., None], 1e-3)) + e * m * glow / 1.6
    c = srgb(col / np.maximum(A, 1e-3)[..., None]); A = np.clip(A * 1.02 - 0.012, 0, 1); return np.concatenate([c * A[..., None], A[..., None]], -1)

def scraps(w, h, items, S=4):
    """Solid bits: [(points, colour, alpha)], drawn 4x finer."""
    out = np.zeros((h, w, 4), F)
    im = Image.new("RGBA", (w * S, h * S)); d = ImageDraw.Draw(im)
    for pts, c, a in items: d.polygon([(px * S, py * S) for px, py in pts], fill=(*[int(c[i:i + 2], 16) for i in (1, 3, 5)], int(255 * a)))
    p = premul(np.asarray(im, F) / 255); return p.reshape(h, S, w, S, 4).mean((1, 3))

def plate(rng, x, y, size, a, squash, lit="#6f6c67", dark="#1c1917"):
    """A torn plate at x, y: a crooked shape, its thickness on the shadow side."""
    n = 5; base = [(math.cos(k * 2 * math.pi / n) * size * s, math.sin(k * 2 * math.pi / n) * size * 0.7 * s * squash) for k, s in enumerate(rng)]
    c, s = math.cos(a), math.sin(a); P = [(x + u * c - v * s, y + u * s + v * c) for u, v in base]
    return [([(u + 0.9, v + 0.9) for u, v in P], dark, 1), (P, lit, 1)]

def streak(x, y, a, length, width, c, alpha):
    dx, dy = math.cos(a), math.sin(a); return ([(x, y), (x - dx * length * 0.3 - dy * width, y - dy * length * 0.3 + dx * width), (x - dx * length, y - dy * length), (x - dx * length * 0.3 + dy * width, y - dy * length * 0.3 - dx * width)], c, alpha)

def blaze(w, h, cx, cy, spikes, reach, seed, cone=None):
    """A flash: white-yellow, ragged, with rays. cone = half opening towards +x."""
    y, x = np.mgrid[0:h, 0:w].astype(F) + 0.5; X, Y = x - cx, y - cy; R = np.hypot(X, Y); A = np.arctan2(Y, X)
    n = sample(noise(seed), x[0] * 1.4, y[:, 0] * 1.4, np.zeros(1))[:, :, 0]
    ray = sum(k * np.abs(np.cos((A - a) / 2)) ** p for a, k, p in spikes); L = reach * ray * (0.70 + 0.65 * n)
    f = np.clip(1 - R / np.maximum(L, 1), 0, 1)
    if cone: f = f * smooth(cone * 1.25, cone * 0.6, np.abs(A)) * (X > 0)
    H = smooth(0.0, 0.55, f); al = smooth(0.0, 0.28, f); c = srgb(fire(0.52 + 0.55 * H)); return np.concatenate([c * al[..., None], al[..., None]], -1)

def on(top, under): return top + under * (1 - top[..., 3:])

# -------------------------------------------------------------------------------------------------------------- shell
def shell():
    S = 8; W, H = 40 * S, 16 * S; y, x = np.mgrid[0:H, 0:W].astype(F); x = (x + 0.5) / S; y = (y + 0.5) / S - 8
    t = np.clip((40 - x) / 8.5, 0, 1); r = np.where(x > 31.5, 3.6 * np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1)), 3.6); r = np.where((x > 22) & (x < 24.2), 4.0, r)  # ogive nose, driving band
    body = (x >= 20) & (x <= 39.9); u = y / np.maximum(r, 0.05)
    grey = 0.27 + 0.42 * np.exp(-((u + 0.40) / 0.30) ** 2) - 0.10 * smooth(0.2, 1.0, u); col = np.repeat(grey[..., None], 3, -1) * F([1.0, 1.01, 1.03])
    band = (x > 22) & (x < 24.2); col = np.where(band[..., None], col * F([1.45, 1.05, 0.62]), col); col = np.where(((x > 31.2) & (x < 31.8))[..., None], col * 0.55, col)
    n = sample(noise(7), np.arange(W) / S * 3.2, np.arange(H) / S * 3.2, np.zeros(1))[:, :, 0]
    b = np.clip((20.5 - x) / 19.5, 0, 1); outer = 3.7 * (1 - b) ** 0.55 * (0.80 + 0.42 * n); core = 1.9 * (1 - b * 1.25).clip(0) ** 0.8
    tail = (x < 20.5) & (np.abs(y) < outer); mid = tail & (np.abs(y) < core)
    solid = (body & (np.abs(y) < r)) | tail
    # 1 px dark edge round everything
    edge = np.zeros_like(solid); k = S
    for a in range(24): edge |= np.roll(solid, (round(k * math.sin(a * math.pi / 12)), round(k * math.cos(a * math.pi / 12))), (0, 1)) if a % 1 == 0 else edge
    edge[:, -1:] = False
    base = np.zeros((H, W, 4), F); base[edge] = (0.055, 0.050, 0.047, 0.85); base[tail] = (0.62, 0.60, 0.56, 1)
    base[mid] = (1.0, 0.965, 0.86, 1); m = body & (np.abs(y) < r); base[m] = np.concatenate([col, np.ones((H, W, 1), F)], -1)[m]
    paint = np.zeros((H, W, 4), F); paint[..., :3] = 1; paint[..., 3] = (tail & ~mid).astype(F)
    f = lambda a: straight(premul(a).reshape(16, S, 40, S, 4).mean((1, 3)))
    save("shot-cannon", [f(base)], 1, 40, 8, [f(paint)], quality=95)

# ------------------------------------------------------------------------------------------------------------- muzzle
def muzzle():
    W, H = 96, 64; at = (0, 0.5); out = []
    cone = lambda n, x1, w, r0, r1: [(4 + (x1 - 4) * (k / (n - 1)) , w * (k / (n - 1)) * math.sin(k * 2.4), 26 + 4 * math.cos(k * 1.9), r0 + (r1 - r0) * k / (n - 1), 1) for k in range(n)]
    f0 = blaze(W, H, -3, 32, [(0, 1.0, 60), (0.40, 0.42, 160), (-0.40, 0.42, 160)], 74, 3, 0.75)
    f1 = on(blaze(W, H, -2, 32, [(0, 0.85, 50), (0.5, 0.40, 120), (-0.5, 0.45, 120)], 52, 5, 0.85), cloud(W, H, cone(7, 52, 5, 8, 14), "#1d1713", 0.92, 11, 0.7, 0.7, 0.16, 0.05, 1.1, at))
    f2 = cloud(W, H, cone(7, 56, 9, 9, 20), "#a39f99", 0.30, 11, 0.85, 0.75, 0.12, 0.10, 1.1, at)
    f3 = cloud(W, H, cone(7, 60, 12, 10, 24), "#a39f99", 0.0, 11, 1.0, 0.85, 0.06, 0.34, 1.1, at)
    X = np.arange(W) + 0.5; fade = ((1 - 0.95 * smooth(80, 95, X)) * smooth(-1, 9, X))[None, :, None]; flash = ((1 - 0.95 * smooth(80, 95, X)) * smooth(-2, 3, X))[None, :, None]
    save("fx-muzzle", [straight(f * k) for f, k in ((f0, flash), (f1, flash), (f2, fade), (f3, fade))], 4, 0, 32, fps=40, add=2)

# --------------------------------------------------------------------------------------------------------------- hits
def hit():
    out = []; W = 96; c = 48
    for row, (dust, seed) in enumerate((("#2b2724", 21), ("#aaa69d", 31), ("#7d6c55", 41))):
        rng = np.random.default_rng(seed); m = 9 if row else 7; A = rng.uniform(0, 2 * math.pi, m); V = rng.uniform(0.45, 1, m); Q = rng.uniform(0.7, 1.2, m)
        bits = [(rng.uniform(0, 2 * math.pi), rng.uniform(0.35, 1.0), rng.uniform(0.6, 1.2, 5), rng.uniform(1.3, 3.0), rng.uniform(-9, 9)) for _ in range((9, 16, 9)[row])]
        sparks = [(rng.uniform(0, 2 * math.pi), rng.uniform(0.45, 1.0), rng.uniform(5, 13)) for _ in range(22 if row == 0 else 0)]
        for i in range(8):
            t = (i + 0.6) / 8; go = 1 - math.exp(-3.4 * t); size = (0.95, 1.0, 1.05)[row]
            puffs = [(26 * size * go * v * math.cos(a), 26 * size * go * v * math.sin(a), 20 + 16 * go * q, (7 + 12 * go) * q * size, 1) for a, v, q in zip(A, V, Q)] + [(0, 0, 22, (9 + 11 * go) * size, 1)]
            hot = max(0, (0.95 if row == 0 else 0.45) - t * 3.0)
            f = cloud(W, W, puffs, dust, hot, seed, 0.55 + 0.55 * go, 0.80, 0.17 * (1 - t) ** 0.7 + 0.015, 0.02 + 0.85 * t ** 1.8, 1.25)
            solid = []
            for a, v, sh, s, w in bits:
                r = 42 * v * (1 - math.exp(-3.0 * t)); fade = 1 - smooth(0.72, 0.98, t)
                q = plate(sh, c + r * math.cos(a), c + r * math.sin(a), s * (0.75 if row == 2 else 1), a + w * t, 0.6 + 0.4 * math.cos(w * t * 2), ("#55524e", "#b0ada4", "#6a5b48")[row], ("#161412", "#4c4a45", "#2a231b")[row]); solid += [(p, k, fade) for p, k, _ in q]
            for a, v, ln in sparks:
                r = 8 + 38 * v * (1 - math.exp(-3.6 * t)); life = 1 - smooth(0.35 + 0.35 * v, 0.55 + 0.4 * v, t)
                if life > 0.02: solid.append(streak(c + r * math.cos(a), c + r * math.sin(a), a, ln * (1.15 - t), 0.85, "#fff0bd" if t < 0.3 else "#ffb44a" if t < 0.55 else "#d9601c", life))
            f = on(scraps(W, W, solid), f)
            if i == 0: f = on(blaze(W, W, c, c, [(k * 0.9 + rng.uniform(-0.3, 0.3), rng.uniform(0.35, 0.75), 420) for k in range(7 if row == 0 else 0)] + [(0, 0.42 if row == 0 else 0.55, 0)], (40, 24, 18)[row], seed), f)
            y, x = np.mgrid[0:W, 0:W] + 0.5; f = f * (1 - smooth(43, 47.5, np.hypot(x - c, y - c)))[..., None]; out.append(straight(f.astype(F)))
    save("fx-hit", out, 8, 48, 48, fps=24, rows=["metal", "stone", "ground"])

# ---------------------------------------------------------------------------------------------------------- explosion
def explosion():
    W = 256; c = 128; rng = np.random.default_rng(77); m = 15; out = []
    A = np.arange(m) * 2.4 + rng.uniform(-0.4, 0.4, m); V = np.sqrt((np.arange(m) + 0.7) / m) * rng.uniform(0.8, 1.15, m); Q = rng.uniform(0.65, 1.25, m); Z = rng.uniform(0.5, 1.2, m)
    bits = [(rng.uniform(0, 6.3), rng.uniform(0.45, 1.0), rng.uniform(0.6, 1.25, 5), rng.uniform(2.5, 7.5), rng.uniform(-8, 8)) for _ in range(20)]
    sparks = [(rng.uniform(0, 6.3), rng.uniform(0.5, 1.0), rng.uniform(8, 20)) for _ in range(34)]
    jets = [(rng.uniform(0, 6.3), rng.uniform(0.9, 1.15)) for _ in range(4)]
    for i in range(16):
        t = (i + 0.5) / 16; go = 1 - math.exp(-5.2 * t)
        puffs = [(80 * go * v * math.cos(a), 80 * go * v * math.sin(a), 46 + 44 * go * z, (18 + 33 * go) * q, 1) for a, v, q, z in zip(A, V, Q, Z)] + [(0, 0, 56 + 16 * go, 26 + 42 * go, 1.15)]
        for a, v in jets:  # a few arms thrown further out than the rest
            for k in range(3): r = (62 + 17 * k) * go * v; puffs.append((r * math.cos(a), r * math.sin(a), 44 + 10 * k, (20 - 4.5 * k) * (0.4 + go), 0.95))
        heat = 1.08 - 1.75 * max(0, t - 0.05); dark = "#35302c" if t < 0.55 else "#2b2724"
        f = cloud(W, W, puffs, dark, max(0, min(1, heat)), 91, 0.55 + 0.85 * go, 0.72, 0.125 * (1 - smooth(0.45, 1.0, t)) + 0.012, 0.02 + 0.80 * smooth(0.45, 1.08, t), 0.62, depth=144)
        solid = []; fade = 1 - smooth(0.80, 0.99, t)
        for a, v, sh, s, w in bits:
            r = 120 * v * (1 - math.exp(-3.2 * t)); lift = 1 + 0.35 * math.sin(math.pi * min(1, t * 1.3)); q = plate(sh, c + r * math.cos(a), c + r * math.sin(a), s * lift, a + w * t, 0.55 + 0.45 * abs(math.cos(w * t * 2.2)), "#5d5752", "#15120f"); solid += [(p, k, fade) for p, k, _ in q]
        for a, v, ln in sparks:
            r = 14 + 108 * v * (1 - math.exp(-4.4 * t)); life = 1 - smooth(0.25 + 0.25 * v, 0.40 + 0.35 * v, t)
            if life > 0.02: solid.append(streak(c + r * math.cos(a), c + r * math.sin(a), a, ln * (1.2 - t), 1.1, "#ffe9a8" if t < 0.25 else "#ff9d38" if t < 0.45 else "#c9531a", life))
        f = on(scraps(W, W, solid), f) if i > 1 else on(f, scraps(W, W, solid))
        if i < 2: f = on(blaze(W, W, c, c, [(a, k, p) for a, k, p in ((0.5, 0.75, 200), (1.2, 0.35, 300), (1.9, 0.55, 120), (2.9, 0.30, 90), (3.5, 0.80, 260), (4.4, 0.45, 160), (5.1, 0.25, 300), (5.7, 0.60, 110))] + [(0, 0.62, 0)], (92, 84)[i], 5 + i) * (1, 0.8)[i], f)
        y, x = np.mgrid[0:W, 0:W] + 0.5; f = f * (1 - smooth(118, 127, np.hypot(x - c, y - c)))[..., None]; out.append(straight(f.astype(F))); print("frame", i, flush=True)
    save("fx-explosion", out, 4, 128, 128, fps=20, add=2, wreckAt=4)

if __name__ == "__main__":
    for f in sys.argv[1:] or ["shell", "muzzle", "hit", "explosion"]: globals()[f]()
