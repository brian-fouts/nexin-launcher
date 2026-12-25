"""The effects sheet: 8 x 8 cells of 128 px. Fire and smoke are small volumes of noise lit from the upper left and seen
from above, 16 steps each; shots, flashes, sparks and exhaust are painted from noise. Own work, no outside source.
Channels: r = heat / white core / light, g = cover, b = unused. src/art/nebulaFx.ts CELLS names the cells."""
import numpy as np
from kit import save, smooth, blur

C = 128
def volume(seed, n=96, beta=1.9):
    """Periodic 3D noise with a cloud-like spectrum, about 0..1."""
    r = np.random.default_rng(seed); f = np.fft.fftfreq(n) * n
    k = np.sqrt(f[:, None, None] ** 2 + f[None, :, None] ** 2 + f[None, None, :] ** 2); k[0, 0, 0] = 1
    v = np.fft.ifftn(np.fft.fftn(r.standard_normal((n, n, n))) / k ** beta * (k > 1.5)).real
    return smooth(-2.2, 2.2, v / v.std())

def puff(vol, t, rad, rough, shift, soft):
    """One step of a billowing ball: returns light (0..1), cover, and how deep the view goes into it."""
    n = vol.shape[0]; g = (np.arange(n) + 0.5) / n * 2 - 1
    Y, X, Z = np.meshgrid(g, g, g, indexing="ij"); R = np.sqrt(X * X + Y * Y + Z * Z)
    q = np.roll(vol, (int(shift * 9), int(-shift * 5), int(shift * 23)), (0, 1, 2)) if shift else vol
    d = smooth(0, soft, rad - R + (q - 0.5) * rough) * (0.35 + 0.65 * q)
    d *= smooth(1.0, 0.86, R)
    shade = np.zeros_like(d)
    for s in range(1, 9): shade += np.roll(d, (s * 2, s * 2, -s * 2), (0, 1, 2))  # towards the light: up, left, above
    light = np.exp(-shade * 0.55); T = np.ones((n, n)); L = np.zeros((n, n)); H = np.zeros((n, n)); a = 7.0 / n
    for z in range(n - 1, -1, -1):
        o = 1 - np.exp(-d[:, :, z] * a * 3.2); L += T * o * light[:, :, z]; H += T * o * np.clip(d[:, :, z] * q[:, :, z] * 1.5, 0, 1); T *= 1 - o
    A = 1 - T; k = np.maximum(A, 1e-3)
    return L / k, A, H / k

def up(a):
    n = a.shape[0]; i = (np.arange(C) + 0.5) / C * n - 0.5; j = np.clip(np.floor(i).astype(int), 0, n - 2); f = np.clip(i - j, 0, 1)
    b = a[j] * (1 - f[:, None]) + a[j + 1] * f[:, None]; return b[:, j] * (1 - f) + b[:, j + 1] * f

def build(out_models, out_tex):
    sheet = np.zeros((8 * C, 8 * C, 3), np.float32)
    def put(i, r, g):
        y, x = divmod(i, 8); m = np.ones((C, C)); m[:2] = m[-2:] = 0; m[:, :2] = m[:, -2:] = 0
        sheet[y * C:y * C + C, x * C:x * C + C, 0] = r; sheet[y * C:y * C + C, x * C:x * C + C, 1] = np.clip(g, 0, 1) * m
    y, x = (np.mgrid[0:C, 0:C] + 0.5) / C * 2 - 1; r = np.hypot(x, y); a = np.arctan2(y, x)
    v1, v2 = volume(1), volume(2); n2 = up(v1[:, :, 40]); n3 = up(v2[:, :, 11])
    # 0 light slug, 1 arm-gun shell (both fly to +x)
    # the slug: a small hot head that cools into a thin ragged tail
    back = np.clip((0.86 - x) / 1.74, 0, 1)                                      # 0 at the nose .. 1 at the tail's end
    w = 0.40 * np.sqrt(np.clip(back / 0.10, 0, 1)) * (1 - smooth(0.10, 0.50, back) * 0.72) * (1 - 0.6 * back) + 0.004
    core = np.exp(-(y / w) ** 2 * 1.4) * (x < 0.86)
    ragged = 1 - smooth(0.2, 0.9, back) * (0.35 + 0.9 * n2)
    put(0, np.clip(core * (1.25 - 3.0 * back), 0, 1), core * np.clip(ragged, 0, 1) * (1 - back) ** 0.55 * (0.75 + 0.25 * smooth(0.45, 0.1, back)))
    # the shell: a dark steel body with a driving band (r below 0.5 = steel), a glowing base, a short flame behind it
    nose = np.clip((0.82 - x) / 0.40, 0, 1); bw = 0.33 * np.sqrt(np.clip(1 - (1 - nose) ** 2.2, 0, 1))
    body = (x > -0.12) & (np.abs(y) < bw); u = y / np.maximum(bw, 1e-3)
    steel = 0.10 + 0.26 * np.exp(-((u + 0.35) / 0.28) ** 2) + 0.05 * np.exp(-((u - 0.8) / 0.15) ** 2)
    steel = np.where((x > 0.02) & (x < 0.10), 0.03, steel); steel = np.where((x > 0.34) & (x < 0.37), 0.05, steel)
    fb = np.clip((-0.12 - x) / 0.78, 0, 1); fw = 0.30 * (1 - fb) ** 0.8 * (0.85 + 0.35 * (n2 - 0.5)) + 0.004
    flame = np.exp(-(y / fw) ** 2 * 1.2) * (x <= -0.10) * (1 - fb) ** 0.7
    put(1, np.where(body, steel, np.where(x > -0.09, 0.12, 0.62 + 0.38 * flame * (1 - smooth(0.0, 0.5, fb)))), np.where(body, 1.0, flame))
    # 2, 3 muzzle flash (leaves to +x from the cell's left third); 4, 5 impact burst; 6 spark streak; 7 soft glow
    for k, s in ((2, 3), (3, 8)):
        X = x + 0.62; R = np.hypot(X, y); A = np.arctan2(y, X); rays = 0.30 + 0.75 * np.abs(np.cos(A * 1.5 + 0.2 * np.sin(A * s))) ** 7 + 0.22 * np.abs(np.cos(A * 4.5 + s)) ** 5
        reach = rays * (0.55 + 0.95 * np.clip(np.cos(A), 0, 1)) * (0.75 + 0.5 * n2)
        f = smooth(1.0, 0.0, R / np.maximum(reach, 0.05)); put(k, smooth(0.35, 0.9, f), f ** 0.8 * smooth(1.0, 0.85, np.abs(y)))
    for k, s in ((4, 5), (5, 7)):
        ray = 0.26 + 0.5 * np.abs(np.sin(a * s / 2 + n3 * 3)) ** 9 + 0.32 * np.abs(np.sin(a * (s + 4) / 2 + 1.7)) ** 14
        f = smooth(1.0, 0.0, r / (ray * (0.8 + 0.5 * n2))); put(k, smooth(0.3, 0.8, f), f)
    put(6, smooth(0.5, 0.0, np.abs(y) / 0.16) * smooth(-0.4, 0.7, x), smooth(1, 0, np.abs(y) / (0.05 + 0.13 * smooth(-1, 0.8, x))) * smooth(-0.95, 0.6, x) * smooth(0.95, 0.75, x))
    put(7, smooth(0.6, 0, r), np.clip(np.exp(-r * r * 4.5) - 0.012, 0, 1))
    # 8-11 exhaust, four flickering steps: leaves the nozzle at the left edge towards +x
    for k in range(4):
        N = up(np.roll(v2, (k * 23, -k * 31), (0, 1))[:, :, 20 + k * 9]); X = (x + 1) / 2
        w = (0.60 * (1 - X ** 1.5) * (1 - 0.35 * X) + 0.03) * (0.88 + 0.45 * (N - 0.5)); b = np.abs(y) / np.maximum(w, 0.02)
        body = smooth(1.0, 0.25, b) * smooth(1.0, 0.25 + 0.35 * N, X)
        cells = 0.75 + 0.25 * np.cos(X * 26 - k)  # faint standing waves in the jet
        put(8 + k, smooth(0.75, 0.0, b * (0.6 + 1.7 * X)) * cells, body * (0.55 + 0.45 * smooth(0.9, 0, X)))
    # 12 the Scout's soft shadow, 13 round soft shadow
    from outlines import closed
    P = np.array(closed("scout")) / 26.0; inside = np.zeros((C, C), bool)
    for i in range(len(P)):
        (x0, y0), (x1, y1) = P[i - 1], P[i]; c = ((y0 > y) != (y1 > y)); inside ^= c & (x < (x1 - x0) * (y - y0) / np.where(y1 == y0, 1e-9, y1 - y0) + x0)
    put(12, 0 * x, blur(inside.astype(np.float32), 5.5)); put(13, 0 * x, smooth(1, 0.15, r))
    # 14 scorch blot, 15 a short arc of rippling shield (used where shots stop at a dock's ring)
    put(14, 0 * x, smooth(1, 0.2, r + (n2 - 0.5) * 1.1) * smooth(1, 0.8, r)); 
    X = x + 1.2; R = np.hypot(X, y * 0.9); f = np.exp(-((R - 1.25) / 0.05) ** 2) + 0.55 * np.exp(-((R - 1.08) / 0.07) ** 2) + 0.25 * np.exp(-((R - 0.9) / 0.08) ** 2)
    put(15, np.exp(-((R - 1.25) / 0.03) ** 2), f * smooth(0.95, 0.1, np.abs(y)) * (0.55 + 0.7 * n3))
    # 16-31 smoke, 32-47 fireball, 48-63 a flame seen from above (loops)
    for k in range(16):
        t = k / 15
        L, A, H = puff(v1, t, 0.34 + 0.38 * t ** 0.6, 0.55 + 0.5 * t, t * 1.1, 0.34 + 0.25 * t); put(16 + k, up(L), up(A) * (1 - 0.5 * t) )
        L, A, H = puff(v2, t, 0.20 + 0.52 * t ** 0.45, 0.35 + 0.75 * t, t * 0.8, 0.22); put(32 + k, np.clip(up(H) * 1.5 * (1.25 - 1.15 * t), 0, 1), up(A) * smooth(1.05, 0.72, t))
        s = np.roll(v1, (k * 6, 0, 0), (0, 1, 2)); L, A, H = puff(s, 0, 0.30, 0.85, 0, 0.35); put(48 + k, np.clip(up(H) * 1.7 - 0.12, 0, 1), up(A))
    save(out_tex + "/fx.webp", sheet[::-1], 92)
