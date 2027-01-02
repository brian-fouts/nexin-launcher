"""Joins the raw pictures of city_bake.sh into the city's sheets: python city_pack.py <raw folder> [names]
Writes <name>.webp, <name>-paint.webp and city.json: {name: {file, paint?, w, h, frames, cols, ax, ay, ...}}.
Places inside a frame (emblem, item, lamps, smoke) are px from the pivot, x right, y down."""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image
import pack
from pack import OUT, SHADOW, SHADE, TEAMS, blur, cast, frame, half, move, over, premul, raw, save, straight

T = 64
def meta(name, **k):
    f = OUT / "city.json"; d = json.loads(f.read_text()) if f.exists() else {}
    d[name] = {"file": f"{name}.webp", **k}
    f.write_text("{\n" + ",\n".join(f"  {json.dumps(n)}: {json.dumps(v)}" for n, v in d.items()) + "\n}\n")
pack.meta = meta  # pack.save() writes to city.json from here on, never to tanks.json

def height(name): return np.asarray(Image.open(pack.RAW / f"{name}.height.png"), np.float32)[..., 0] / (65535 if Image.open(pack.RAW / f"{name}.height.png").mode.startswith("I") else 255) * 4
def info(name): return json.loads((pack.RAW / f"{name}.info.json").read_text())
def px(p): return [round(p[0] * T, 1), round(-p[1] * T, 1)]
def shadow(name, floor=0.10):
    """The shadow on the ground, worked out from the heights: 0.5 x the height along both axes, 45%, 3 px soft."""
    z = height(name); a = np.asarray(Image.open(pack.RAW / f"{name}.base.png").convert("RGBA"), np.float32)[..., 3] / 255; z = z * (a > 0.5)
    s = np.zeros_like(z)
    for d in range(1, int(z.max() * T) + 2): s = np.maximum(s, move((z * T >= d) & (z > floor), d, d))  # these pictures have 2 px per game px, so 0.5 x height is the height in px
    s = half(blur(s.astype(np.float32), 3.0)[..., None])[..., 0] * SHADE
    return np.concatenate([np.broadcast_to(np.float32(SHADOW) / 255, (*s.shape, 3)), s[..., None]], -1)

def buildings(kinds=("command", "house", "research", "factory", "hospital")):
    for k in kinds:
        names = sorted({p.name.split(".base")[0] for p in pack.RAW.glob(f"b-{k}.*.base.png")}); B, P, D = [], [], []; I = [info(n) for n in names]
        deep = 392 if k in ("house", "research") else 264
        for n in names:
            b, p = frame(n); B.append(over(b, shadow(n))); P.append(p)
            lit = np.asarray(Image.open(pack.RAW / f"{n}.lit.png").convert("RGBA"), np.float32) / 255; lit = half(lit[..., :1] * lit[..., 3:])[..., 0]
            solid = np.zeros((448, 448), np.float32); solid[9:deep, 9:391] = 1; solid = blur(solid, 0.8)
            a = solid * (0.35 + 0.40 * blur(lit, 0.6)); D.append(np.concatenate([np.broadcast_to(np.float32([0x0c, 0x0d, 0x10]) / 255, (448, 448, 3)), a[..., None]], -1)[4:4 + deep, 4:396])
        i = I[0]; more = {**({"swap": 1} if k in ("house", "research") else {}), "emblem": [px(q["emblem"]) for q in I], "damage": [[px(d) for d in q["damage"]] for q in I]}
        if "bits" in i: more["bits"] = [[px(d) for d in q["bits"]] for q in I]
        if "item" in i: more["item"] = px(i["item"])
        if "smoke" in i: more["smoke"] = [px(q["smoke"]) for q in I]
        if "out" in i: more["bay"] = px(i["out"])
        save(f"b-{k}", B, len(B), 200, 200, P, **more); save(f"b-{k}-dark", D, len(D), 196, 196, quality=90)

def emblems():
    """The teams' emblems again, large enough for a roof: the shapes of pack.py's sheet, drawn afresh at their size."""
    for name, size in (("emblems-roof", 64), ("emblems-command", 112)):
        got = []
        src = Path(pack.__file__).read_text().split("def emblems():")[1].split("\ndef ")[0]
        code = "def big():" + src.replace("S = 16; n = 32 * S", f"S = 8; n = {size} * S").replace("R = 14 * S", f"R = {size * 14 / 32} * S").replace("reshape(32, S, 32, S)", f"reshape({size}, S, {size}, S)").replace("(32, 32, 3)", f"({size}, {size}, 3)")
        space = {**vars(pack), "save": lambda n, frames, *a, **k: got.append(frames)}; exec(code, space); space["big"]()
        save(name, got[0], 8, size // 2, size // 2, quality=92, teams=[t for t, _, _ in TEAMS])

ITEMS = ["laser", "medkit", "dfg", "bomb", "orb", "rocket", "turret-base", "turret-plasma", "turret-sleeper", "wall", "mine"]
def lying(n): b, _ = frame(n, False); return over(b, shadow(n, 0.03))
def items():
    save("items-roof", [lying(f"items-roof.{i:02d}") for i in range(11)], 4, 72, 72, items=ITEMS)
    save("items-bay", [lying(f"items-bay.{i:02d}") for i in range(11)], 11, 29, 29, quality=92, items=ITEMS)
    for n in ("mine", "dfg"): on, off = (lying(f"{n}.{i:02d}") for i in range(2)); save(n, [on, dim(off)], 2, 29, 29, quality=92)
    save("bomb", [lying(f"bomb.{i:02d}") for i in range(10)], 10, 29, 29, quality=92, at=[0, 0.8, 1.1, 1.8, 2.1, 2.65, 2.95, 3.4, 3.7, 4.15], blink="from the last frame, go between 8 and 9 every 0.1 s until 5 s")
def bits(): save("roof-bits", [lying(f"b-bits.{i:02d}") for i in range(8)], 8, 28, 28, quality=92)
def dim(a, k=0.60, grey=0.5):
    """Switched off: 40% darker and greyer."""
    y = (a[..., :3] @ np.float32([0.30, 0.59, 0.11]))[..., None]; return np.concatenate([(a[..., :3] * (1 - grey) + y * grey) * k, a[..., 3:]], -1)

def turrets():
    B, P = zip(*(frame(f"turret-base.{t:02d}") for t in range(3))); save("turret-base", [over(b, shadow(f"turret-base.{t:02d}", 0.02)) for t, b in enumerate(B)], 3, 66, 66, P, types=["base", "plasma", "sleeper"])
    H, Q = [], []
    for t in range(3):
        for i in range(16): b, p = frame(f"turret-head.{t}.{i:02d}"); H.append(over(b, cast(b[..., 3], (9, 11, 3)[t], 1.4))); Q.append(p)
    save("turret-head", H, 8, 56, 56, Q, headings=16)
    R, S = [], []
    for t in range(3):
        b, _ = frame(f"turret-barrel.{t:02d}", False); x = np.arange(80)[None, :, None] / 64.0; end = 0.99; heat = np.clip(1 - (end - x) / 0.55, 0, 1) ** 1.6 * (x <= end + 0.02)
        hot = b.copy(); lum = b[..., :3].mean(-1, keepdims=True); glow = np.float32([1.0, 0.42, 0.14]) * (0.45 + 1.1 * lum) + np.float32([0.10, 0.22, 0.12]) * heat ** 2; hot[..., :3] = np.clip(b[..., :3] * (1 - 0.85 * heat) + glow * 0.85 * heat, 0, 1); R += [b, hot]
        a = np.pad(b[..., 3], ((6, 6), (0, 8))); S.append(np.concatenate([np.broadcast_to(np.float32(SHADOW) / 255, (*a.shape, 3)), (blur(a, 1.5) * SHADE)[..., None]], -1))
    save("turret-barrel", R, 2, 0, 12, quality=92, hot=1); save("turret-barrel-shadow", S, 1, 0, 18, fall=[8, 10, 3])
    O, U = [], []
    for t in range(3):
        n = f"turret-off.{t:02d}"; b, p = frame(n); O.append(over(dim(b), cast(b[..., 3], (8, 10, 3)[t], 1.4))); p = p.copy(); p[..., :3] *= 0.62; p[..., 3] *= 0.62; U.append(p)
    save("turret-off", O, 3, 80, 80, U)

def walls():
    F = [frame(f"wall.{s:02d}") for s in range(3)]; inside = np.zeros((160, 160), np.float32); inside[4:132, 4:132] = 1  # loose stones end at the square's edge
    for pair in F:
        for a in pair: a[..., 3] *= inside
    save("wall", [over(b, shadow(f"wall.{s:02d}", 0.02)) for s, (b, _) in enumerate(F)], 3, 68, 68, [p for _, p in F], states=["whole", "cracked", "breaking"])

def sooty(a, seed):
    r = np.random.default_rng(60 + seed); n = a.shape[0]; k = np.hypot(np.fft.fftfreq(n)[:, None] * n, np.fft.fftfreq(n)[None] * n); k[0, 0] = 1; f = np.fft.ifft2(np.fft.fft2(r.standard_normal((n, n))) / k ** 1.4).real; f = np.clip(0.66 + 0.17 * f / f.std(), 0.32, 0.98)[..., None].astype(np.float32)
    return np.concatenate([a[..., :3] * f, a[..., 3:]], -1)
def rubble():
    save("b-rubble", [over(sooty(frame(f"b-rubble.{v:02d}", False)[0], v), shadow(f"b-rubble.{v:02d}", 0.03)) for v in range(2)], 2, 200, 200, quality=85, kinds=["house and research", "command, factory and hospital"])

def grime():
    """Soot and dust to lay over a roof (4 patches), so no two are alike."""
    out = []
    for i in range(4):
        r = np.random.default_rng(90 + i); n = 128; k = np.hypot(np.fft.fftfreq(n)[:, None] * n, np.fft.fftfreq(n)[None] * n); k[0, 0] = 1; f = np.fft.ifft2(np.fft.fft2(r.standard_normal((n, n))) / k ** 1.5).real; f /= f.std()
        y, x = (np.mgrid[0:n, 0:n] - 63.5) / 63.5; R = np.hypot(x, y); a = np.clip((f * 0.42 + 0.62 - R * 1.05) * 1.5, 0, 1) * np.clip((0.98 - R) * 5, 0, 1); c = np.float32([(0x18, 0x15, 0x13), (0x6e, 0x66, 0x58)][i % 2]) / 255
        out.append(np.concatenate([np.broadcast_to(c, (n, n, 3)), (a * (0.42, 0.30)[i % 2])[..., None].astype(np.float32)], -1))
    save("roof-grime", out, 4, 64, 64, quality=85)

ALL = {"buildings": buildings, "emblems": emblems, "items": items, "bits": bits, "turrets": turrets, "walls": walls, "rubble": rubble, "grime": grime}
if __name__ == "__main__":
    pack.RAW = Path(sys.argv[1]); want = sys.argv[2:]
    for n in want or ALL:
        n, _, only = n.partition(":"); ALL[n](*([[only]] if only else []))
