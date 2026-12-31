"""The city's effects, by script (no outside source): python city_fx.py [shots laserhit building chimney damage dfg]
Smoke and fire come from fx.py's volumes; files go to city.json (city_pack.py)."""
import math, sys
import numpy as np
import city_pack  # noqa: F401  (sends pack.save() to city.json)
import fx
from fx import F, cloud, fire, lin, noise, on, plate, sample, scraps, smooth, srgb, streak, blaze
from pack import premul, save, straight

def down(a, w, h, S): return straight(premul(a).reshape(h, S, w, S, 4).mean((1, 3)))
def grow(m, r):
    out = m.copy()
    for a in range(24): out |= np.roll(m, (round(r * math.sin(a * math.pi / 12)), round(r * math.cos(a * math.pi / 12))), (0, 1))
    return out

# -------------------------------------------------------------------------------------------------------------- shots
def shots():
    S = 8
    # laser: a short solid bolt. White core, thick body in the team's colour, 1 px dark edge.
    W, H = 48 * S, 12 * S; y, x = np.mgrid[0:H, 0:W].astype(F); x = (x + 0.5) / S; y = (y + 0.5) / S - 6
    r = 4.3 * np.sqrt(np.clip((46.5 - x) / 6.0, 0, 1)) * np.clip((x - 1.2) / 15.0, 0, 1) ** 0.6; body = np.abs(y) < r; core = np.abs(y) < np.where((x > 9) & (x < 43.5), 1.25 * np.clip((x - 9) / 8, 0, 1) ** 0.5 * np.clip((43.5 - x) / 3, 0, 1) ** 0.5, 0)
    base = np.zeros((H, W, 4), F); base[grow(body, S)] = (0.055, 0.050, 0.047, 0.85); base[body] = (0.72, 0.71, 0.70, 1); base[core] = (1, 0.995, 0.98, 1)
    paint = np.zeros((H, W, 4), F); paint[..., :3] = 1; paint[..., 3] = body & ~core; soft = np.exp(-((np.abs(y) - 1.2).clip(0) / 0.8) ** 2) * 0.35  # paler towards the core
    paint[..., 3] *= 1 - soft; base[body & ~core, :3] = 0.97
    save("shot-laser", [down(base, 48, 12, S)], 1, 47, 6, [down(paint, 48, 12, S)], quality=95)
    # turret bullet: a small steel slug with a short hot tail
    W, H = 24 * S, 12 * S; y, x = np.mgrid[0:H, 0:W].astype(F); x = (x + 0.5) / S; y = (y + 0.5) / S - 6
    r = np.where(x > 17.5, 2.6 * np.sqrt(np.clip(1 - ((x - 17.5) / 5.2) ** 2, 0, 1)), 2.6); slug = (x > 12.5) & (x < 22.7) & (np.abs(y) < r); t = np.clip((x - 1.5) / 11.0, 0, 1); tail = (x <= 12.5) & (np.abs(y) < 2.5 * t ** 0.8); hot = tail & (np.abs(y) < 1.4 * t)
    u = y / 2.6; g = 0.30 + 0.50 * np.exp(-((u + 0.40) / 0.32) ** 2) - 0.10 * smooth(0.2, 1, u); g = np.where((x > 13.4) & (x < 14.8), g * 0.6, g)
    base = np.zeros((H, W, 4), F); base[grow(slug | tail, S)] = (0.055, 0.050, 0.047, 0.85); base[tail] = (0.93, 0.50, 0.16, 1); base[hot] = (1, 0.93, 0.70, 1); base[slug] = np.concatenate([np.repeat(g[..., None], 3, -1), np.ones((H, W, 1), F)], -1)[slug]
    save("shot-turret", [down(base, 24, 12, S)], 1, 23, 6, quality=95)

# --------------------------------------------------------------------------------------------------------- laser's hit
def laserhit():
    """A white burst, drops of molten metal, a thin quick puff. Smaller and whiter than the shell's hit."""
    W = 96; c = 48; rng = np.random.default_rng(140); out = []; A = rng.uniform(0, 6.3, 6); V = rng.uniform(0.4, 1, 6)
    drops = [(rng.uniform(0, 6.3), rng.uniform(0.3, 1.0), rng.uniform(6, 15)) for _ in range(30)]; rays = [(k * 6.283 / 9 + rng.uniform(-0.25, 0.25), rng.uniform(0.4, 0.95), 520) for k in range(9)]
    for i in range(8):
        t = (i + 0.5) / 8; go = 1 - math.exp(-3.8 * t); puffs = [(17 * go * v * math.cos(a), 17 * go * v * math.sin(a), 20 + 12 * go, 6 + 8 * go, 1) for a, v in zip(A, V)]
        f = cloud(W, W, puffs, "#8d8a86", 0, 141, 0.6 + 0.5 * go, 0.85, 0.085 * (1 - t) ** 0.8 + 0.01, 0.10 + 0.80 * t ** 1.5, 1.2) if i > 0 else np.zeros((W, W, 4), F)
        solid = []
        for a, v, ln in drops:
            r = 5 + 38 * v * (1 - math.exp(-3.4 * t)); life = 1 - smooth(0.42 + 0.35 * v, 0.68 + 0.30 * v, t)
            if life > 0.02: solid.append(streak(c + r * math.cos(a), c + r * math.sin(a), a, ln * (1.1 - t), 1.05, "#fffaf0" if t < 0.32 else "#ffd9a0" if t < 0.55 else "#e0813a", life))
        f = on(scraps(W, W, solid), f)
        if i < 3:
            b = blaze(W, W, c, c, rays + [(0, 0.62, 0)], (36, 28, 16)[i], 9 + i); k = (1.0, 0.85, 0.5)[i]; b[..., :3] = b[..., 3:] * (0.55 + 0.45 * b[..., :3] / np.maximum(b[..., 3:], 1e-3)); f = on(b * k, f)
        yy, xx = np.mgrid[0:W, 0:W] + 0.5; out.append(straight((f * (1 - smooth(43, 47.5, np.hypot(xx - c, yy - c)))[..., None]).astype(F)))
    save("fx-laser-hit", out, 8, 48, 48, fps=24, add=2)

# ---------------------------------------------------------------------------------------------------- a building falls
def building():
    """Several blasts across 6 x 6 tiles, one after the other, then one bank of black smoke that thins out over the rubble. 20 frames at 20 a second."""
    W = 384; c = W / 2; rng = np.random.default_rng(210); out = []
    B = [(-70, -60, 0.00, 1.0), (62, -28, 0.08, 1.05), (-30, 62, 0.13, 0.95), (72, 72, 0.17, 0.9), (-112, 48, 0.17, 0.9), (4, -122, 0.10, 0.9), (0, 4, 0.05, 1.15),
         (122, -112, 0.16, 0.9), (-124, -118, 0.13, 0.9), (-118, 126, 0.20, 0.95), (126, 14, 0.12, 0.9), (22, 128, 0.18, 0.9), (124, 126, 0.21, 0.95)]
    lobes = [[(rng.uniform(0, 6.3), math.sqrt(rng.uniform(0.05, 1)), rng.uniform(0.65, 1.2), rng.uniform(0.5, 1.1)) for _ in range(6)] for _ in B]
    bits = [(rng.integers(0, len(B)), rng.uniform(0, 6.3), rng.uniform(0.4, 1.0), rng.uniform(0.6, 1.25, 5), rng.uniform(3, 10), rng.uniform(-7, 7), rng.random() < 0.35) for _ in range(70)]
    sparks = [(rng.integers(0, len(B)), rng.uniform(0, 6.3), rng.uniform(0.4, 1.0), rng.uniform(9, 22)) for _ in range(60)]
    for i in range(20):
        t = (i + 0.5) / 20; puffs, hot = [], 0.0
        for (bx, by, t0, s), L in zip(B, lobes):
            q = (t - t0) / (1 - t0)
            if q <= 0: continue
            go = 1 - math.exp(-6.5 * q); hot = 1.08 - 1.9 * max(0, t - 0.21)
            puffs += [(bx + 66 * s * go * v * math.cos(a), by + 66 * s * go * v * math.sin(a), 44 + 48 * go * z, (17 + 44 * go) * k * s, 1) for a, v, k, z in L] + [(bx, by, 50 + 20 * go, (22 + 50 * go) * s, 1.15)]
        f = cloud(W, W, puffs, "#3b3530", max(0, min(1, hot)), 211, 0.60 + 0.85 * (1 - math.exp(-3 * t)), 0.60, 0.105 * (1 - smooth(0.46, 0.95, t)) + 0.008, 0.02 + 0.82 * smooth(0.46, 1.06, t), 0.95, depth=144)
        solid = []; fade = 1 - smooth(0.82, 0.99, t)
        for b, a, v, sh, s, w, brick in bits:
            q = (t - B[b][2]) / (1 - B[b][2])
            if q <= 0: continue
            r = 118 * v * (1 - math.exp(-3.0 * q)); k = 1 + 0.35 * math.sin(math.pi * min(1, q * 1.3)); solid += [(p, h, fade) for p, h, _ in plate(sh, c + B[b][0] + r * math.cos(a), c + B[b][1] + r * math.sin(a), s * k, a + w * q, 0.55 + 0.45 * abs(math.cos(w * q * 2)), "#6b4c3f" if brick else "#7c7973", "#15120f")]
        for b, a, v, ln in sparks:
            q = (t - B[b][2]) / (1 - B[b][2]); r = 12 + 105 * v * (1 - math.exp(-4.4 * max(q, 0))); life = 1 - smooth(0.25 + 0.25 * v, 0.40 + 0.35 * v, q)
            if q > 0 and life > 0.02: solid.append(streak(c + B[b][0] + r * math.cos(a), c + B[b][1] + r * math.sin(a), a, ln * (1.2 - q), 1.2, "#ffe9a8" if q < 0.25 else "#ff9d38" if q < 0.45 else "#c9531a", life))
        f = on(scraps(W, W, solid), f)
        for n, (bx, by, t0, s) in enumerate(B):
            q = (t - t0) * 20
            if 0 <= q < 2: f = on(blaze(W, W, c + bx, c + by, [(k * 0.97 + n + rng.uniform(-0.3, 0.3), rng.uniform(0.35, 0.8), 180) for k in range(6)] + [(0, 0.62, 0)], (80, 62)[int(q)] * s, 20 + n) * (1, 0.75)[int(q)], f)
        y, x = np.mgrid[0:W, 0:W] + 0.5; e = (np.abs(x - c) ** 5 + np.abs(y - c) ** 5) ** 0.2; f = f * (1 - smooth(172, 191, e))[..., None]; out.append(straight(f.astype(F))); print("frame", i, flush=True)
    save("fx-building", out, 5, 192, 192, quality=80, fps=20, rubbleAt=8)

# ------------------------------------------------------------------------------------------------------- smoke in a loop
def plume(W, at, wind, frames, count, r0, r1, albedo, thick, erode, flame=0.0, seed=300, z0=20, sway=5.0):
    """Smoke that rises towards the camera and drifts with the wind, the same after `frames` frames. Every puff takes the same way, one
    behind the other, and the noise in it travels exactly once round its 128 cells, so the last frame runs into the first."""
    d = W // 2 + 30; out = []; v = noise(seed); v2 = noise(seed + 1); y = np.arange(W, dtype=F) + 0.5; z = np.arange(d, dtype=F) + 0.5; L = math.hypot(*wind); ux, uy = wind[0] / L, wind[1] / L
    X, Y = np.meshgrid(y - at[0], y - at[1]); along = X * ux + Y * uy; across = -X * uy + Y * ux
    for i in range(frames):
        p = i / frames; f = np.full((W, W, d), -9, F)
        for k in range(count):
            q = (k + p) / count; r = r0 + (r1 - r0) * q ** 0.8; px, py = at[0] + wind[0] * q, at[1] + wind[1] * q; s = sway * q * math.sin(q * 7.0); px += -uy * s; py += ux * s
            R = np.sqrt((X + at[0] - px)[..., None] ** 2 + (Y + at[1] - py)[..., None] ** 2 + (z[None, None, :] - z0 - 34 * q) ** 2); fade = smooth(1.0, 0.72, q) * smooth(-0.02, 0.10, q); f = np.maximum(f, (1 - R / r) * 1.0 - (1 - fade) * 0.9)
        # noise that moves with the wind: 128 cells in one loop
        sx, sy = 1.15, 1.15; ox, oy = -128 * p * round(ux * 1.0), -128 * p * round(uy * 1.0)
        n = 0.66 * sample(v, y * sx + ox, y * sy + oy, z * 1.1) + 0.34 * sample(v2, y * 2.9 + 2 * ox, y * 2.9 + 2 * oy, z * 2.7)
        f += (n - 0.62) * 1.9 - erode - 0.22 * smooth(0.55, 1.0, along / L)[..., None]; den = smooth(0.0, 0.7, f) * thick * (1 - 0.72 * np.clip(along / L, 0, 1) ** 0.7)[..., None] * (0.5 + 0.8 * n); shade = np.zeros_like(den); step = 3
        for j in range(1, 11):
            a = j * step; up = math.ceil(a * 1.42)
            if up < d: sh = np.zeros_like(den); sh[a:, a:, :d - up] = den[:-a, :-a, up:]; shade += sh * step * 1.75
        sky = np.cumsum(den[:, :, ::-1], 2)[:, :, ::-1]; light = 0.85 * np.exp(-shade * 0.6) + 0.30 * np.exp(-sky * 0.35) + 0.05
        o = 1 - np.exp(-den * 1.6); T = np.cumprod(1 - o[:, :, ::-1], 2)[:, :, ::-1]; before = np.concatenate([T[:, :, 1:], np.ones((W, W, 1), F)], 2); w = before * o; A = 1 - T[:, :, 0]; col = (w * light).sum(2)[..., None] * lin(albedo)
        if flame:
            g = along / (r0 * 2.0); h = np.clip(1.25 - np.hypot(g - 0.40, across / (r0 * (1.0 - 0.45 * np.clip(g, 0, 1)))), 0, 1) * (0.10 + 1.25 * sample(v, y * 1.9 + 2 * ox, y * 1.9 + 2 * oy, F([20]))[:, :, 0]) * flame; m = smooth(0.22, 0.42, h)[..., None]; col = col * (1 - 0.9 * m) + fire(0.30 + h * 0.62) * m * 0.75; A = np.maximum(A, m[..., 0])
        c = srgb(col / np.maximum(A, 1e-3)[..., None]); e = np.minimum.reduce([y, W - y]); edge = np.minimum(smooth(0, 9, e)[None, :], smooth(0, 9, e)[:, None]); A = np.clip(A * 1.02 - 0.012, 0, 1) * edge; out.append(np.concatenate([c, A[..., None]], -1).astype(F))
    return out

def chimney(): save("fx-chimney", plume(128, (18, 110), (100, -84), 24, 8, 7, 24, "#b9b5ae", 0.034, 0.04), 8, 18, 110, quality=80, fps=10)
def damage(): save("fx-damage", plume(128, (24, 104), (92, -80), 24, 9, 12, 27, "#2b2724", 0.24, -0.06, flame=0.95, seed=320), 8, 24, 104, quality=80, fps=12)

# ----------------------------------------------------------------------------------------------------------- frozen tank
def dfg():
    """Thin blue-white arcs that crawl over a tank, 2 x 1.6 tiles, for as long as it is frozen. 12 frames in a loop."""
    from PIL import Image, ImageDraw, ImageFilter
    W = 160; S = 4; out = []; rng = np.random.default_rng(400)
    def bolt(p, q, r, n=5):
        P = [p, q]; amp = math.dist(p, q) * 0.20
        for _ in range(n):
            P = [b for a, c in zip(P, P[1:]) for b in (a, ((a[0] + c[0]) / 2 + r.normal(0, amp) * 0.6, (a[1] + c[1]) / 2 + r.normal(0, amp) * 0.6))] + [P[-1]]; amp *= 0.52
        return P
    ends = [(k * 2 * math.pi / 7, rng.uniform(1.4, 3.0) * (-1, 1)[k % 2], rng.uniform(0.6, 1.0)) for k in range(7)]
    for i in range(12):
        core = Image.new("L", (W * S, W * S)); d = ImageDraw.Draw(core); p = 2 * math.pi * i / 12
        for k, (a, w, v) in enumerate(ends):
            if (i + k * 5) % 12 in (3, 4, 9): continue  # each arc goes out now and then
            r = np.random.default_rng(1000 * k + i); a0 = a + 0.5 * math.sin(p + k); a1 = a0 + w * 0.62; q = lambda t, s: (W / 2 * S + 62 * S * s * math.cos(t), W / 2 * S + 54 * S * s * math.sin(t))
            P = bolt(q(a0, 0.98), q(a1, v), r); d.line(P, fill=255, width=int(2.1 * S), joint="curve"); j = r.integers(8, 22); e = P[j]; b = bolt(e, (e[0] + r.normal(0, 26) * S, e[1] + r.normal(0, 26) * S), r, 4); d.line(b, fill=230, width=int(1.2 * S))
            for u in (P[0], P[-1]): d.ellipse([u[0] - 1.6 * S, u[1] - 1.6 * S, u[0] + 1.6 * S, u[1] + 1.6 * S], fill=255)
        f = lambda im: np.asarray(im, F).reshape(W, S, W, S).mean((1, 3)) / 255
        c = f(core); halo = f(core.filter(ImageFilter.GaussianBlur(2.2 * S))); dark = f(core.filter(ImageFilter.GaussianBlur(1.0 * S))); a = np.clip(np.maximum(c, np.maximum(halo * 0.85, dark * 0.8)), 0, 1)
        col = F([0x3f, 0x7c, 0xe8]) / 255 * (1 - c[..., None]) + F([0xee, 0xf6, 0xff]) / 255 * c[..., None]; y, x = np.mgrid[0:W, 0:W] + 0.5; a = a * (1 - smooth(72, 79, np.hypot(x - 80, y - 80))); out.append(np.concatenate([col, a[..., None]], -1).astype(F))
    save("fx-dfg", out, 6, 80, 80, quality=90, fps=14)

if __name__ == "__main__":
    for f in sys.argv[1:] or ["shots", "laserhit", "building", "chimney", "damage", "dfg"]: globals()[f](); print(f, flush=True)
