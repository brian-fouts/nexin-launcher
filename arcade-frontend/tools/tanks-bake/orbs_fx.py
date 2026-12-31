"""The rocket in flight, its hit, and the blast that ends a city: python orbs_fx.py <raw folder> [rocket hit blast]
Smoke and fire are volumes of noise, as in fx.py. Files go to orbs.json (orbs_pack.py)."""
import math, sys
from pathlib import Path
import numpy as np
import orbs_pack  # noqa: F401  (sends pack.save() to orbs.json)
import pack
from city_fx import down, grow
from fx import F, blaze, cloud, fire, lin, noise, on, plate, sample, scraps, smooth, srgb, streak
from pack import half, premul, raw, save, straight

# ------------------------------------------------------------------------------------------------------------- rocket
def rocket():
    """The model of orbs.py in front of a flame and a short grey trail; 4 frames in a loop."""
    im = raw("rocket", "base"); im[..., :3] = np.clip(im[..., :3] * 1.22 + 0.02, 0, 1); xs = np.where(im[..., 3].max(0) > 0.5)[0]; im = np.roll(im, 126 - xs.max(), 1); tail = (xs.min() + 126 - xs.max()) / 2  # the nose on px 63
    S = 8; W, H = 64 * S, 20 * S; y, x = np.mgrid[0:H, 0:W].astype(F); x = (x + 0.5) / S; y = (y + 0.5) / S - 10; out = []
    ship = np.repeat(np.repeat(im, 4, 0), 4, 1); solid = ship[..., 3] > 0.5; edge = grow(solid, S * 0.9); edge[:, -S // 2:] = False
    for i in range(4):
        back = np.clip((tail + 1.5 - x), 0, None); n = sample(noise(171), (np.arange(W) / S + 32 * i) * 1.0, np.arange(H) / S * 4.0, np.zeros(1))[:, :, 0]  # the noise runs once round its 128 cells in 4 frames
        m = sample(noise(172), (np.arange(W) / S + 32 * i) * 2.0, np.arange(H) / S * 6.0, np.zeros(1))[:, :, 0]; sway = 0.9 * np.sin(back / 34 * 9 + i * math.pi / 2) * back / 34
        b = back / (tail + 1); wide = 2.2 + 5.0 * b ** 0.7; smoke = np.clip((1 - np.abs(y - sway) / wide) * 1.6 + (n - 0.62) * 2.2, 0, 1) * (back > 0) * (1 - smooth(0.45, 1.0, b)) * 0.80 * smooth(2, 9, back)
        base = np.zeros((H, W, 4), F); tone = 0.42 + 0.30 * m - 0.10 * np.clip((y - sway) / wide, -1, 1); base[..., :3] = tone[..., None] * F([1.0, 0.98, 0.95]); base[..., 3] = smoke
        long = (12.5, 9.5, 13.5, 10.5)[i]; q = back / long; flame = (back > 0) & (np.abs(y) < 3.1 * (1 - q).clip(0) ** 0.6 * (0.75 + 0.45 * n)); core = flame & (np.abs(y) < 1.7 * (1 - q * 1.35).clip(0) ** 0.7)
        base[flame] = (0.95, 0.52, 0.16, 1); base[core] = (1, 0.95, 0.76, 1); base[edge & ~flame] = (0.055, 0.050, 0.047, 0.85); base[solid] = np.concatenate([ship[..., :3], np.ones((H, W, 1), F)], -1)[solid]; out.append(down(base, 64, 20, S))
    save("shot-rocket", out, 4, 63, 10, quality=95, fps=16)

def hit():
    """A real blast, between a shell's hit and a tank's end: a flash, a ball of fire about 1.5 tiles wide, dark smoke, splinters."""
    W = 128; c = 64; rng = np.random.default_rng(182); out = []; m = 9; A = np.arange(m) * 2.4 + rng.uniform(-0.4, 0.4, m); V = np.sqrt((np.arange(m) + 0.8) / m); Q = rng.uniform(0.7, 1.2, m)
    bits = [(rng.uniform(0, 6.3), rng.uniform(0.4, 1.0), rng.uniform(0.6, 1.2, 5), rng.uniform(1.6, 4.2), rng.uniform(-8, 8)) for _ in range(16)]; sparks = [(rng.uniform(0, 6.3), rng.uniform(0.45, 1.0), rng.uniform(7, 17)) for _ in range(28)]
    for i in range(10):
        t = (i + 0.5) / 10; go = 1 - math.exp(-4.4 * t); puffs = [(36 * go * v * math.cos(a), 36 * go * v * math.sin(a), 28 + 18 * go * q, (11 + 17 * go) * q, 1) for a, v, q in zip(A, V, Q)] + [(0, 0, 32, 15 + 18 * go, 1.1)]
        f = cloud(W, W, puffs, "#332e2a", max(0, min(1, 1.08 - 2.1 * max(0, t - 0.06))), 183, 0.5 + 0.7 * go, 0.75, 0.15 * (1 - smooth(0.4, 1.0, t)) + 0.012, 0.02 + 0.84 * smooth(0.42, 1.06, t), 1.0, depth=88); solid = []; fade = 1 - smooth(0.76, 0.98, t)
        for a, v, sh, s, w in bits: r = 58 * v * (1 - math.exp(-3.1 * t)); solid += [(p, k, fade) for p, k, _ in plate(sh, c + r * math.cos(a), c + r * math.sin(a), s, a + w * t, 0.6 + 0.4 * abs(math.cos(w * t * 2)), "#5d5752", "#15120f")]
        for a, v, ln in sparks:
            r = 9 + 50 * v * (1 - math.exp(-4.0 * t)); life = 1 - smooth(0.28 + 0.28 * v, 0.45 + 0.35 * v, t)
            if life > 0.02: solid.append(streak(c + r * math.cos(a), c + r * math.sin(a), a, ln * (1.2 - t), 1.0, "#ffe9a8" if t < 0.28 else "#ff9d38" if t < 0.5 else "#c9531a", life))
        f = on(scraps(W, W, solid), f)
        if i < 2: f = on(blaze(W, W, c, c, [(k * 0.9 + rng.uniform(-0.3, 0.3), rng.uniform(0.35, 0.8), 260) for k in range(7)] + [(0, 0.6, 0)], (52, 44)[i], 31 + i) * (1, 0.75)[i], f)
        y, x = np.mgrid[0:W, 0:W] + 0.5; out.append(straight((f * (1 - smooth(57, 63.5, np.hypot(x - c, y - c)))[..., None]).astype(F)))
    save("fx-rocket-hit", out, 5, 64, 64, quality=85, fps=20, add=2)

# -------------------------------------------------------------------------------------------------------- a city's end
def bank(W, d, puffs, grow_, thick, erode, detail, seed):
    """fx.cloud for a very wide, low bank of puffs [(x, y, z, r, weight, heat, dust 0..1)], each with its own heat and colour.
    Every puff is only worked out in its own box, or this would take an hour."""
    y = np.arange(W, dtype=F) + 0.5 - W / 2; z = np.arange(d, dtype=F) + 0.5; s = detail / grow_
    q = 0.62 * sample(noise(seed), y * s + 40, y * s + 70, z * s + 11) + 0.38 * sample(noise(seed + 1), y * s * 2.3 + 9, y * s * 2.3 + 31, z * s * 2.3 + 50)
    f = np.full((W, W, d), -9, F); heat = np.zeros_like(f); dust = np.zeros_like(f)
    for px, py, pz, r, k, h, u in puffs:
        e = r * 1.7; a = lambda p, n, o: slice(max(0, int(p - e + o)), max(0, min(n, int(p + e + o) + 1))); X, Y, Z = a(px, W, W / 2), a(py, W, W / 2), a(pz, d, 0)
        if X.start >= X.stop or Y.start >= Y.stop: continue
        v = (1 - np.sqrt((y[None, X, None] - px) ** 2 + (y[Y, None, None] - py) ** 2 + (z[None, None, Z] - pz) ** 2) / r) * k; w = v > f[Y, X, Z]
        for vol, val in ((heat, h), (dust, u), (f, v)): vol[Y, X, Z] = np.where(w, val, vol[Y, X, Z])
    f += (q - 0.62) * 1.7 - erode; den = smooth(0.0, 0.45, f) * thick * (0.5 + 0.8 * q); shade = np.zeros_like(den); step = 4
    for i in range(1, 9):
        a = i * step; up = math.ceil(a * 1.45)
        if up < d: sh = np.zeros_like(den); sh[a:, a:, :d - up] = den[:-a, :-a, up:]; shade += sh * step * 1.75
    sky = np.cumsum(den[:, :, ::-1], 2)[:, :, ::-1]; gy, gx, gz = np.gradient(f); n = np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-4; facing = np.clip((gx * 0.406 + gy * 0.406 - gz * 0.819) / n, -0.25, 1); del gx, gy, gz, n
    light = 1.05 * np.exp(-shade * 0.55) * (0.22 + 0.78 * np.clip(facing, 0, 1)) + 0.30 * np.exp(-sky * 0.35) * (0.7 + 0.3 * facing) + 0.04; del shade, sky, facing
    o = 1 - np.exp(-den * 1.6); T = np.cumprod(1 - o[:, :, ::-1], 2)[:, :, ::-1]; wgt = np.concatenate([T[:, :, 1:], np.ones((W, W, 1), F)], 2) * o; A = 1 - T[:, :, 0]; S = np.maximum(A, 1e-3)
    u = ((wgt * dust).sum(2) / S)[..., None]; col = (wgt * light).sum(2)[..., None] * (lin("#2f2a26") * (1 - u) + lin("#8a7a66") * u)
    hot = np.clip(heat * (0.30 + np.clip(f, 0, 1.2)) * (0.45 + 0.9 * q) - (1 - heat) * 0.25, 0, 1); H = (wgt * hot).sum(2) / S; m = smooth(0.12, 0.40, H)[..., None] * A[..., None]; col = col * (1 - 0.75 * m / S[..., None]) + fire(H * 1.15) * m
    A = np.clip(A * 1.02 - 0.012, 0, 1); return np.concatenate([srgb(col / S[..., None]) * A[..., None], A[..., None]], -1)

def flash(W, reach, i):
    """White light with a soft, uneven border and a few long rays; its rim is warm."""
    y, x = np.mgrid[0:W, 0:W].astype(F) + 0.5 - W / 2; r = np.hypot(x, y); a = np.arctan2(y, x); n = sample(noise(77), (x[0] + W) * 0.35, (y[:, 0] + W) * 0.35, np.zeros(1))[:, :, 0]
    ray = sum(k * np.abs(np.cos((a - t) / 2)) ** p for t, k, p in ((0.4, 0.34, 90), (1.5, 0.22, 160), (2.3, 0.38, 70), (3.4, 0.25, 140), (4.2, 0.36, 110), (5.3, 0.30, 80)))
    q = r / (reach * (0.62 + 0.30 * n + ray)); al = smooth(1.0, 0.45, q); hot = smooth(0.95, 0.55, q)[..., None]; c = F([1.0, 0.80, 0.50]) * (1 - hot) + F([1.0, 0.99, 0.965]) * hot; return np.concatenate([c * al[..., None], al[..., None]], -1).astype(F)

def blast():
    """White light at the command centre, a ball of fire, and a wave of dust with fire in it that rolls out over the city; then
    all of it thins out. 512 px = 32 tiles, so 16 px a tile. The front keeps 20 tiles a second for the first half second, then slows."""
    W = 512; c = 256; rng = np.random.default_rng(500); out = []; N = 24
    front = lambda s: 320 * s if s < 0.45 else 144 + 52 * (1 - math.exp(-(s - 0.45) * 3.6))  # px after s seconds
    lobes = [(k, rng.uniform(0, 6.3), rng.uniform(0.03, 0.055)) for k in (2, 3, 5, 7)]; edge = lambda a: 1 + sum(v * math.sin(k * a + p) for k, p, v in lobes)  # further out here, held back there
    roll = [(rng.uniform(0, 6.3), math.sqrt(rng.uniform(0.16, 1.12)), rng.uniform(0.5, 1.45), rng.uniform(0.2, 1.0), rng.random()) for _ in range(230)]; core = [(rng.uniform(0, 6.3), math.sqrt(rng.random()), rng.uniform(0.7, 1.25), rng.uniform(0.4, 1.1)) for _ in range(34)]
    bits = [(rng.uniform(0, 6.3), rng.uniform(0.35, 1.05), rng.uniform(0.6, 1.25, 5), rng.uniform(1.2, 3.4), rng.uniform(-9, 9)) for _ in range(110)]; sparks = [(rng.uniform(0, 6.3), rng.uniform(0.3, 1.0), rng.uniform(7, 20)) for _ in range(90)]
    for i in range(N):
        s = (i + 0.5) / 12; R = front(s); t = s / 2; puffs = []; clear = smooth(0.9, 2.0, s)
        big = 9 + 25 * (1 - math.exp(-2.6 * s))
        for a, v, k, z, p in roll:
            r = R * v * edge(a); hot = (1.25 - 1.45 * s) * (1 if p > 0.55 else 0.35 + 0.5 * p); puffs.append((r * math.cos(a), r * math.sin(a), 14 + 26 * z, big * (k if v < 0.85 else 0.55 + 0.35 * k) * (1 - 0.25 * clear), 1.0, max(0, min(1, hot)), 0.25 + 0.60 * smooth(0.15, 0.9, s) * (0.25 + 0.75 * z)))
        for a, v, k, z in core:
            go = 1 - math.exp(-4.0 * s); r = 126 * go * v; puffs.append((r * math.cos(a), r * math.sin(a), 30 + 34 * go * z, (15 + 31 * go) * k, 1.12, max(0, min(1, 1.10 - 1.05 * s)), 0.08 + (0.25 + 0.45 * z) * smooth(0.45, 1.3, s)))
        f = bank(W, 96, puffs, 0.55 + 0.95 * (1 - math.exp(-1.7 * s)), 0.15 * (1 - 0.85 * smooth(0.7, 1.9, s)) + 0.006, 0.66 * smooth(0.80, 2.0, s), 0.95, 501); solid = []; fade = 1 - smooth(1.3, 1.85, s)
        for a, v, sh, z, w in bits:
            r = 236 * v * (1 - math.exp(-1.9 * s)); q = 1 + 0.4 * math.sin(math.pi * min(1, s)); solid += [(p, k, fade) for p, k, _ in plate(sh, c + r * math.cos(a), c + r * math.sin(a), z * q, a + w * s, 0.55 + 0.45 * abs(math.cos(w * s * 2)), "#6b655d", "#15120f")]
        for a, v, ln in sparks:
            r = 24 + 214 * v * (1 - math.exp(-2.7 * s)); life = 1 - smooth(0.45 + 0.3 * v, 0.75 + 0.45 * v, s)
            if life > 0.02: solid.append(streak(c + r * math.cos(a), c + r * math.sin(a), a, ln * (1.2 - s * 0.6), 1.0, "#ffe9a8" if s < 0.35 else "#ff9d38" if s < 0.7 else "#c9531a", life))
        f = on(scraps(W, W, solid, 3), f) if i > 1 else f
        if i < 5: f = on(flash(W, (180, 262, 285, 262, 230)[i], i) * (1, 0.97, 0.66, 0.34, 0.13)[i], f)
        y, x = np.mgrid[0:W, 0:W] + 0.5; f = f * (1 - smooth(226, 254, np.hypot(x - c, y - c)))[..., None] * (1 - smooth(1.40, 1.99, s))
        if i == N - 1: f = f * 0
        out.append(straight(f.astype(F))); print("frame", i, round(R), flush=True)
    save("blast-city", out, 6, 256, 256, quality=80, fps=12, scale=4)

if __name__ == "__main__":
    pack.RAW = Path(sys.argv[1])
    for f in sys.argv[2:] or ["rocket", "hit", "blast"]: globals()[f](); print(f, flush=True)
