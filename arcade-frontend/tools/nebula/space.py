"""The nebula far below the map: one 1024 x 1024 tile that joins itself without a seam (periodic noise), drawn 2,000 px
wide at a third of the camera's speed. Own work, no outside source. Same recipe as Skimmer's painter
(src/games/skimmerArt/galaxy.ts): warped periodic noise, clouds in purple and blue, dark dust lanes. Darker, cooler
and stringier than Skimmer's. Stored GAIN times too bright, so its dark tones keep their steps; the shader undoes it."""
import numpy as np
from kit import save, smooth, rgb

GAIN, CAP = 2.5, 0.21

def pnoise(u, v, P, seed):
    """Periodic gradient noise, about -0.7..0.7; u, v in lattice cells, period P."""
    r = np.random.default_rng(seed); a = r.random((P, P)) * 2 * np.pi; gx, gy = np.cos(a), np.sin(a)
    i, j = np.floor(u).astype(int), np.floor(v).astype(int); x, y = u - i, v - j
    f = lambda t: t * t * t * (t * (t * 6 - 15) + 10); fx, fy = f(x), f(y)
    g = lambda di, dj: gx[(j + dj) % P, (i + di) % P] * (x - di) + gy[(j + dj) % P, (i + di) % P] * (y - dj)
    return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy

def fbm(u, v, P, seed, octaves=6, gain=0.5, ridged=False):
    s, a, t = 0, 1.0, 0
    for o in range(octaves):
        n = pnoise(u * 2 ** o, v * 2 ** o, P * 2 ** o, seed + o * 17) * 1.4
        s = s + a * ((1 - np.abs(n)) * 2 - 1 if ridged else n); t += a; a *= gain
    return s / t

def paint(R=1024, P=3):
    y, x = np.mgrid[0:R, 0:R] / R; u, v = x * P, y * P
    wx, wy = fbm(u, v, P, 101, 5), fbm(u, v, P, 202, 5)
    u1, v1 = u + wx * 0.55, v + wy * 0.55
    w2x, w2y = fbm(u1, v1, P, 303, 5), fbm(u1, v1, P, 404, 5)
    u2, v2 = u1 + w2x * 0.22, v1 + w2y * 0.22
    cloud = fbm(u2, v2, P, 505, 7, 0.52)
    strings = fbm(u2 * 2, v2 * 2, P * 2, 606, 6, 0.55, True)
    lanes = fbm(u1 * 2 + 0.3, v1 * 2, P * 2, 707, 6, 0.55, True)
    dens = smooth(-0.16, 0.62, cloud)
    fil = smooth(0.25, 0.95, strings) * smooth(0.0, 0.5, cloud)
    dust = smooth(0.30, 0.85, lanes) * smooth(-0.25, 0.25, cloud)
    hue = smooth(-0.22, 0.26, fbm(u1, v1, P, 808, 3))[..., None]
    violet, blue, mauve, ice = rgb("#5a35a0"), rgb("#2b4f9c"), rgb("#7b4796"), rgb("#7f9fd0")
    c = violet * (1 - hue) + blue * hue
    c = c + (mauve - c) * (smooth(0.12, 0.45, fbm(u1 * 2, v1 * 2, P * 2, 909, 3)) * 0.45)[..., None]
    c = c + (ice - c) * (fil * 0.35)[..., None]
    L = 0.022 + 0.24 * dens ** 1.7 + 0.10 * fil * dens
    L = L * (1 - 0.62 * dust)
    lum = (c * np.array([0.2126, 0.7152, 0.0722])).sum(-1)
    out = c * (L / np.maximum(lum, 1e-3))[..., None] * 0.62 + rgb("#05040d")
    l2 = (out * np.array([0.2126, 0.7152, 0.0722])).sum(-1)
    return out * np.minimum(np.minimum(1, CAP / np.maximum(l2, 1e-6)), 0.99 / GAIN / out.max(-1))[..., None]  # no channel clips, so no hue shifts

def build(out_models, out_tex):
    a = paint(); l = (a * np.array([0.2126, 0.7152, 0.0722])).sum(-1)
    print(f"  nebula: brightness mean {l.mean():.3f} max {l.max():.3f}")
    save(out_tex + "/space_nebula.webp", a[::-1] * GAIN, 93)
