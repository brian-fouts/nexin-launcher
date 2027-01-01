"""Joins the raw pictures of bake.sh into the game's sheets: python pack.py <raw folder> [names]
Writes <name>.webp, <name>-paint.webp and tanks.json: {name: {file, paint?, w, h, frames, cols, ax, ay, ...}}."""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[2] / "public/art-textures/tanks"
SHADOW = (0x14, 0x11, 0x0f); SHADE = 0.45
DARK, BONE = "#17181a", "#ece6d6"
TEAMS = [("red", "#cc2b30", BONE), ("blue", "#2560dc", BONE), ("green", "#72b84c", DARK), ("yellow", "#f0de2c", DARK),
         ("purple", "#b07ae2", DARK), ("cyan", "#46d8e4", DARK), ("pink", "#f28fb4", DARK), ("white", "#eceeea", DARK)]
RAW = Path(".")

def raw(name, part): return np.asarray(Image.open(RAW / f"{name}.{part}.png").convert("RGBA"), np.float32) / 255
def half(a):
    h, w = a.shape[:2]; return a.reshape(h // 2, 2, w // 2, 2, -1).mean((1, 3))
def premul(rgba): return np.concatenate([rgba[..., :3] * rgba[..., 3:], rgba[..., 3:]], -1)
def straight(p): return np.concatenate([p[..., :3] / np.maximum(p[..., 3:], 1e-4), p[..., 3:]], -1)

def frame(name, paint=True):
    """Base and paint of one frame at game size, straight alpha."""
    b = raw(name, "base"); base = straight(half(premul(b)))
    if not paint: return base, None
    m = raw(name, "mask"); m = m[..., :1] * m[..., 3:]; w = raw(name, "paint")[..., :3]
    q = half(np.concatenate([w * m, m], -1)); return base, straight(q)

def bleed(a):
    """Colour under see-through pixels = that of the nearest solid ones, so a smoothed edge has no dark fringe."""
    rgb, al = a[..., :3].copy(), a[..., 3]; known = al > 0.02; rgb[~known] = 0
    for _ in range(4):
        w = known.astype(np.float32)[..., None]; s = np.zeros_like(rgb); c = np.zeros_like(w)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1): s += np.roll(rgb * w, (dy, dx), (0, 1)); c += np.roll(w, (dy, dx), (0, 1))
        new = ~known & (c[..., 0] > 0); rgb[new] = (s / np.maximum(c, 1))[new]; known |= new
    return np.concatenate([rgb, a[..., 3:]], -1)

def over(top, under): return straight(premul(top) + premul(under) * (1 - top[..., 3:]))
def blur(a, s): return np.asarray(Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255)).filter(ImageFilter.GaussianBlur(s)), np.float32) / 255
def move(a, dx, dy):
    out = np.zeros_like(a); h, w = a.shape; out[max(dy, 0):h + min(dy, 0), max(dx, 0):w + min(dx, 0)] = a[max(-dy, 0):h - max(dy, 0), max(-dx, 0):w - max(dx, 0)]; return out
def cast(alpha, reach, soft, strength=SHADE):
    """The shadow of something standing `reach` px high x 0.5: its outline swept down-right."""
    s = np.zeros_like(alpha)
    for d in range(0, reach + 1): s = np.maximum(s, move(alpha, d, d))
    s = blur(s, soft) * strength; return np.concatenate([np.broadcast_to(np.float32(SHADOW) / 255, (*s.shape, 3)), s[..., None]], -1)

def cast_in(alpha, reach, soft):
    """The same, ending softly inside the frame, so no frame cuts it off."""
    s = cast(alpha, reach, soft); h, w = alpha.shape; y, x = np.mgrid[0:h, 0:w]; e = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / 9
    return np.concatenate([s[..., :3], s[..., 3:] * np.clip(e, 0, 1)[..., None]], -1)

def meta(name, **k):
    f = OUT / "tanks.json"; d = json.loads(f.read_text()) if f.exists() else {}
    d[name] = {"file": f"{name}.webp", **k}
    f.write_text("{\n" + ",\n".join(f"  {json.dumps(n)}: {json.dumps(v)}" for n, v in d.items()) + "\n}\n")

def save(name, frames, cols, ax, ay, paint=None, quality=88, **k):
    """Frames left to right, `cols` in a row."""
    OUT.mkdir(parents=True, exist_ok=True); h, w = frames[0].shape[:2]; rows = math.ceil(len(frames) / cols)
    for suffix, fs in (("", frames), ("-paint", paint)):
        if not fs: continue
        s = np.zeros((rows * h, cols * w, 4), np.float32)
        for i, f in enumerate(fs): y, x = divmod(i, cols); s[y * h:y * h + h, x * w:x * w + w] = bleed(f)
        Image.fromarray(np.uint8(np.clip(s, 0, 1) * 255 + 0.5)).save(OUT / f"{name}{suffix}.webp", quality=quality, alpha_quality=100, method=6, exact=True)
    if paint: k = {"paint": f"{name}-paint.webp", **k}
    meta(name, w=w, h=h, frames=len(frames), cols=cols, ax=ax, ay=ay, **k); print("PACKED", name, flush=True)

# ------------------------------------------------------------------------------------------------------------- tank
def hull():
    f = [frame(f"tank-hull.{i:02d}") for i in range(32)]
    save("tank-hull", [a for a, _ in f], 8, 88, 88, [p for _, p in f], turret=[-6.4, 0], track=[0, 38], emblem=[-14, 0])

def turret():
    B, P = [], []
    for i in range(32):
        b, p = frame(f"tank-turret.{i:02d}"); B.append(over(b, cast(b[..., 3], 8, 1.3))); P.append(p)
    save("tank-turret", B, 8, 56, 56, P)

def barrel():
    b, p = frame("tank-barrel.00"); save("tank-barrel", [b], 1, 0, 8, [p])

def track():
    F = [frame(f"tank-track.{i:02d}", False)[0] for i in range(4)]
    F.append(straight(np.mean([premul(frame(f"tank-trackblur.{i:02d}", False)[0]) for i in range(8)], 0)))
    save("tank-track", F, 1, 64, 13, step=4)

def shadow(who="tank", tracks=38):
    W, H = 144, 118; out = []
    def put(a, ax, ay, cx, cy, c):
        y, x = cy - ay, cx - ax; h, w = a.shape; y0, x0 = max(y, 0), max(x, 0)
        c[y0:min(y + h, H), x0:min(x + w, W)] = np.maximum(c[y0:min(y + h, H), x0:min(x + w, W)], a[y0 - y:H - y, x0 - x:W - x])
    hullc = np.zeros((H, W), np.float32); put(frame(f"{who}-hull.00", False)[0][..., 3], 88, 88, 72, 59, hullc)
    t = frame("tank-track.00", False)[0][..., 3]
    for s in (-tracks, tracks): put(t, 64, 13, 72, 59 + s, hullc)
    tur = np.zeros((H, W), np.float32); put(frame(f"{who}-turret.00", False)[0][..., 3], 56, 56, 72, 59, tur)
    bar = np.zeros((H, W), np.float32); gun = frame(f"{who}-barrel.00", False)[0][..., 3]; put(gun, 0, gun.shape[0] // 2, 24, 59, bar)
    for a, s in ((hullc, 2.2), (tur, 2.0), (bar, 1.6)):
        out.append(np.concatenate([np.broadcast_to(np.float32(SHADOW) / 255, (H, W, 3)), (blur(a, s) * SHADE)[..., None]], -1))
    save(f"{who}-shadow", out, 3, 72, 59, parts=["hull", "turret", "barrel"], pivots=[[72, 59], [72, 59], [24, 59]])

def emblems():
    S = 16; n = 32 * S; c = n / 2; R = 14 * S; rng = np.random.default_rng(5); out = []
    k = np.fft.fftfreq(n) * n; k = np.hypot(k[:, None], k[None]); k[0, 0] = 1
    grain = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) / k ** 1.3 * (k > 6)).real; grain /= grain.std()
    P = lambda r, a: (c + r * math.cos(a), c + r * math.sin(a))
    for i, (team, _, ink) in enumerate(TEAMS):
        im = Image.new("L", (n, n), 0); d = ImageDraw.Draw(im); poly = lambda q: d.polygon([(c + x * R, c + y * R) for x, y in q], fill=255)
        if team == "red": poly([(0, -1), (0.82, 0), (0, 1), (-0.82, 0)])
        if team == "blue": d.ellipse([c - R, c - R, c + R, c + R], fill=255); d.ellipse([c - 0.5 * R, c - 0.5 * R, c + 0.5 * R, c + 0.5 * R], fill=0)
        if team == "green":
            for a in (-90, 30, 150):
                x, y = P(0.50 * R, math.radians(a)); d.ellipse([x - 0.47 * R, y - 0.47 * R, x + 0.47 * R, y + 0.47 * R], fill=255)
            for a in (-30, 90, 210): d.line([(c, c), P(0.62 * R, math.radians(a))], fill=0, width=int(0.12 * R))
            d.ellipse([c - 0.17 * R, c - 0.17 * R, c + 0.17 * R, c + 0.17 * R], fill=255)
        if team == "yellow": poly([(0.30, -1), (-0.62, 0.16), (-0.08, 0.16), (-0.34, 1), (0.64, -0.24), (0.08, -0.24)])
        if team == "purple": poly([(-0.78, -0.95), (0.78, -0.95), (0.16, 0), (0.78, 0.95), (-0.78, 0.95), (-0.16, 0)])
        if team == "cyan": poly([(-0.78, -0.78), (0.78, -0.78), (0.78, 0.78), (-0.78, 0.78)])
        if team == "pink": poly([(-0.80, -0.88), (-0.22, -0.88), (-0.22, 0.88), (-0.80, 0.88)]); poly([(0.22, -0.88), (0.80, -0.88), (0.80, 0.88), (0.22, 0.88)])
        if team == "white": poly([((1.0 if k % 2 == 0 else 0.45) * math.cos(math.radians(-90 + 36 * k)), (1.0 if k % 2 == 0 else 0.45) * math.sin(math.radians(-90 + 36 * k))) for k in range(10)])
        a = np.asarray(im, np.float32) / 255 * (1 - np.clip((np.roll(grain, i * 61, 1) - 1.75) * 4, 0, 0.8)); a = a.reshape(32, S, 32, S).mean((1, 3)) * 0.94
        rgb = np.float32([int(ink[j:j + 2], 16) for j in (1, 3, 5)]) / 255
        out.append(np.concatenate([np.broadcast_to(rgb, (32, 32, 3)), a[..., None]], -1))
    save("emblems", out, 8, 16, 16, quality=95, teams=[t for t, _, _ in TEAMS])

def wreck():
    F = [frame(f"tank-wreck.{i:02d}", False)[0] for i in range(8)]
    save("tank-wreck", [over(f, cast_in(f[..., 3], 13, 2.2)) for f in F], 4, 96, 96)

def gate():
    F = [frame(f"cell-gate.{i:02d}") for i in range(6)]
    save("cell-gate", [over(b, cast(b[..., 3], 14, 1.4)) for b, _ in F], 6, 64, 16, [p for _, p in F], quality=92)

def driver():
    F = [frame(f"driver.{h}.{i:02d}") for h in range(8) for i in range(12)]
    n = F[0][0].shape[0]  # 80: room for the shadow, which would be cut off at 64
    save("driver", [over(b, cast_in(b[..., 3], 8, 1.6)) for b, _ in F], 12, n // 2, n // 2, [p for _, p in F], quality=90, perHeading=12, stand=[0, 4], walk=[4, 8], stride=1.3)

def mayor():
    """The mayor's tank (mayor.py), its parts as the other tanks'; the same tracks run under its skirts."""
    f = [frame(f"mayor-hull.{i:02d}") for i in range(32)]; save("mayor-hull", [a for a, _ in f], 8, 88, 88, [p for _, p in f])
    f = [frame(f"mayor-turret.{i:02d}") for i in range(32)]; save("mayor-turret", [over(a, cast(a[..., 3], 9, 1.3)) for a, _ in f], 8, 56, 56, [p for _, p in f])
    b, p = frame("mayor-barrel.00"); save("mayor-barrel", [b], 1, 0, 24, [p]); shadow("mayor")

ALL = [hull, turret, barrel, track, shadow, emblems, wreck, gate, driver, mayor]
if __name__ == "__main__":
    RAW = Path(sys.argv[1]); want = sys.argv[2:]
    for f in ALL:
        if not want or f.__name__ in want: f()
