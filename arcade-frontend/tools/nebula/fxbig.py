"""The second effects sheet, 1024 x 512, for the big hulls: two strips that run once round a blast (1024 x 64 each), then
3 x 8 cells of 128 px. Own work, no outside source. Channels as in fx.py (r = heat / steel / light, g = cover); in the strips
r = how hot, g = how thick, b = how far the torn edge falls short there. src/art/nebulaFx.ts (CELLS2, blast shader) reads them.
Rows, from the top: fire (Siege gun) and gas (Shockwave shell); eight free cells; siege shell x4 rolling, shock shell x4 rolling; then the
shadows of Dreadnought, frigate, gunship, fighter, interceptor, and three torn plates."""
import numpy as np
from kit import save, smooth, blur
from fx import C, volume, up
from outlines import HULLS, closed

def ring_noise(seed, w, h, stretch, beta=1.6, low=1):
    """Noise that closes on itself both ways, drawn out `stretch` times along the radius (v)."""
    r = np.random.default_rng(seed); fu = np.fft.fftfreq(w)[None] * w; fv = np.fft.fftfreq(h)[:, None] * h * w / h * (1 / stretch) * 8
    k = np.hypot(fu, fv * stretch * stretch / 8); k[0, 0] = 1; a = np.fft.ifft2(np.fft.fft2(r.standard_normal((h, w))) / k ** beta * (k > low)).real
    return smooth(-2.1, 2.1, a / a.std()).astype(np.float32)

def shell(x, y, n2, roll, bright):
    """Seen from above, flying to +x: 56 px of world on the cell, so the body is 24 across. Lugs and seams roll round it."""
    R, tail, nose = 12 / 28, -0.30, 0.86
    t = np.clip((nose - x) / 0.52, 0, 1); w = R * np.sqrt(np.clip(1 - (1 - t) ** 2.3, 0, 1)); u = y / np.maximum(w, 1e-3); body = (x > tail) & (np.abs(y) < w)
    lit = 0.10 + 0.20 * np.exp(-((u + 0.42) / 0.30) ** 2) + 0.05 * np.exp(-((u - 0.86) / 0.12) ** 2); s = lit.copy()
    s *= 1 - 0.55 * ((x > 0.33) & (x < 0.36)); s *= 1 - 0.55 * ((x > -0.17) & (x < -0.14))
    for k in range(16):                                                            # eight seams, and a lug on every one, turning
        a = roll + k * np.pi / 4; c, v = np.cos(a), np.sin(a)
        if c <= 0.04 or k > 7: continue
        d = np.abs(u - v) * w * 28; s = np.where((d < 0.55) & (x < 0.62), s * 0.45, s)
        for x0 in (-0.22, 0.27) + (() if bright else (0.02,)):
            q = (np.abs(x - x0) * 28 < 1.7) & (np.abs(y - v * w) * 28 < 1.7 * c + 0.35); s = np.where(q, 0.16 + 0.30 * c * (0.75 - 0.5 * v), s)
    if bright:                                                                     # its waist: a wide band of light under a cage of bars
        z = np.exp(-(np.abs(x - 0.03) / 0.155) ** 6); bars = np.ones_like(x)
        for k in range(8):
            a = roll + (k + 0.5) * np.pi / 4; c = np.cos(a)
            if c > 0.04: bars = np.minimum(bars, smooth(0.45, 1.0, np.abs(y - np.sin(a) * w) * 28 / (0.4 + 0.9 * c)))
        s = np.where(z > 0.35, 0.56 + 0.44 * z * (1 - 0.5 * np.abs(u) ** 3) * (0.35 + 0.65 * bars), s)
    fb = np.clip((tail - x) / 0.70, 0, 1); fw = R * 0.98 * (1 - fb) ** 0.7 * (0.80 + 0.5 * (n2 - 0.5)) + 0.004
    fire = np.exp(-(y / fw) ** 2 * 1.5) * (x <= tail) * (1 - fb) ** 0.6; base = (x > tail - 0.02) & (x < tail + 0.075) & (np.abs(y) < w * 0.93)
    r = np.where(body, s, 0.60 + 0.40 * fire * (1 - smooth(0.05, 0.62, fb))); r = np.where(base & body, 0.98 - 0.25 * np.abs(u) ** 2, r)
    return r, np.where(body, 1.0, fire)

def build(out_models, out_tex):
    W, H = 1024, 512; sheet = np.zeros((H, W, 3), np.float32)
    a = np.arange(W)
    for row, (seed, beta) in enumerate(((21, 1.35), (34, 1.75))):
        heat, thick = ring_noise(seed, W, C // 2, 1.5, beta), ring_noise(seed + 1, W, C // 2, 0.8, beta)
        r = np.random.default_rng(seed + 2); edge = np.zeros(W)                    # how far the torn edge falls short: many small tongues, few deep notches
        for k in range(3, 70): edge += np.cos(2 * np.pi * k * a / W + r.random() * 6.3) * k ** (-0.55 if row == 0 else -0.8)
        edge = (edge - edge.min()) / np.ptp(edge); edge = np.clip(np.abs(edge - 0.52) * 2.3, 0, 1) ** 1.2
        sheet[row * C // 2:row * C // 2 + C // 2] = np.stack([heat, thick, np.broadcast_to(edge, (C // 2, W))], -1)
    def put(i, r, g):
        yy, xx = divmod(i, 8); m = np.ones((C, C)); m[:2] = m[-2:] = 0; m[:, :2] = m[:, -2:] = 0
        sheet[yy * C:yy * C + C, xx * C:xx * C + C, 0] = r; sheet[yy * C:yy * C + C, xx * C:xx * C + C, 1] = np.clip(g, 0, 1) * m
    S = 4; Y, X = (np.mgrid[0:C * S, 0:C * S] + 0.5) / (C * S) * 2 - 1; n2 = np.kron(up(volume(1)[:, :, 40]), np.ones((S, S)))
    down = lambda q: q.reshape(C, S, C, S).mean((1, 3))
    for b in (0, 1):
        for f in range(4):
            r, g = shell(X, Y, n2, f * np.pi / 16 + 0.1, b); put(16 + b * 4 + f, down(r * g) / np.maximum(down(g), 1e-3), down(g))
    y, x = (np.mgrid[0:C, 0:C] + 0.5) / C * 2 - 1
    for i, n in enumerate(("dreadnought", "frigate", "gunship", "fighter", "interceptor")):   # soft shadows; the quad is SHADOW2 px wide
        P = np.array(closed(n)) / 60.0; q = np.zeros((C, C), bool)
        for A in [P] + [np.array(h) / 60.0 for h in HULLS[n]["holes"]]:
            m = np.zeros((C, C), bool)
            for k in range(len(A)):
                (x0, y0), (x1, y1) = A[k - 1], A[k]
                if y0 != y1: m ^= ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
            q ^= m
        put(24 + i, 0 * x, blur(q.astype(np.float32), 3.4))
    for i in range(3):                                                             # torn plates: bent steel with a paler broken side and rivet holes
        r = np.random.default_rng(50 + i); n = 9; ang = np.sort(r.random(n)) * 6.283; rad = 0.45 + 0.42 * r.random(n); th = np.arctan2(Y, X); R = np.interp(th % 6.283, np.r_[ang[-1] - 6.283, ang, ang[0] + 6.283], np.r_[rad[-1], rad, rad[0]])
        d = R - np.hypot(X, Y); m = d > 0; s = 0.15 + 0.10 * np.sign(X * np.cos(i * 2 + 1) + Y * np.sin(i * 2 + 1) - 0.08) + 0.20 * (d < 0.07) + 0.10 * (n2 - 0.5)
        for k in range(4): s = np.where(np.hypot(X - 0.32 * np.cos(k * 1.57 + i), Y - 0.32 * np.sin(k * 1.57 + i)) < 0.055, 0.02, s)
        put(29 + i, down(np.clip(s, 0.02, 0.49)), down(m.astype(np.float32)))
    save(out_tex + "/fx_big.webp", sheet[::-1], 86)
