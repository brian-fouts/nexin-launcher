"""Review pictures of the finished game files, put together the way the page does it: python look.py <what> <out.png>"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image
from pack import OUT, TEAMS
META = lambda: json.loads((OUT / "tanks.json").read_text())
_im = {}
def cut(name, i=0, suffix=""):
    m = META()[name]; k = name + suffix
    if k not in _im: _im[k] = Image.open(OUT / f"{k}.webp").convert("RGBA")
    y, x = divmod(i, m["cols"]); return _im[k].crop((x * m["w"], y * m["h"], (x + 1) * m["w"], (y + 1) * m["h"]))
def team(name, i, hexa):
    b = cut(name, i)
    if hexa is None: return b
    p = np.asarray(cut(name, i, "-paint"), np.float32).copy(); p[..., :3] *= np.float32([int(hexa[j:j + 2], 16) for j in (1, 3, 5)]) / 255
    return Image.alpha_composite(b, Image.fromarray(np.uint8(p + 0.5)))
def put(dst, im, ax, ay, x, y, turn=0.0, alpha=1.0):
    """Draw with pivot ax, ay at x, y, turned clockwise by `turn` radians."""
    c, s = math.cos(turn), math.sin(turn); r = math.hypot(im.width, im.height) + 2; x0, y0 = int(x - r), int(y - r); n = int(2 * r) + 2
    # output pixel -> source: undo the shift and the turn
    u, v = x0 - x, y0 - y; t = im.transform((n, n), Image.AFFINE, (c, s, c * u + s * v + ax, -s, c, -s * u + c * v + ay), Image.BICUBIC)
    if alpha < 1: a = np.asarray(t).copy(); a[..., 3] = a[..., 3] * alpha; t = Image.fromarray(a)
    dst.alpha_composite(t, (max(x0, 0), max(y0, 0)), (max(-x0, 0), max(-y0, 0)))
def tank(dst, x, y, a, hexa, emblem=None, ta=None, turret=True, step=0, recoil=0):
    m = META(); ta = a if ta is None else ta; c, s = math.cos(a), math.sin(a); H, T = m["tank-hull"], m["tank-turret"]; at = lambda u, v: (x + u * c - v * s, y + u * s + v * c)
    put(dst, cut("tank-shadow", 0), 72, 59, x + 14, y + 14, a)
    for v in (-38, 38): put(dst, cut("tank-track", step), 64, 13, *at(0, v), a)
    def near(name, ang):
        i = round(ang / (2 * math.pi) * 32) % 32; return i, (ang - i * 2 * math.pi / 32 + math.pi) % (2 * math.pi) - math.pi
    i, r = near("tank-hull", a); put(dst, team("tank-hull", i, hexa), 88, 88, x, y, r)
    if not turret: return
    px, py = at(*H["turret"]); put(dst, cut("tank-shadow", 2), 24, 59, px + 5, py + 5, ta); cc, ss = math.cos(ta), math.sin(ta)
    put(dst, team("tank-barrel", 0, hexa), 0, 8, px - recoil * cc, py - recoil * ss, ta)
    i, r = near("tank-turret", ta); put(dst, team("tank-turret", i, hexa), 56, 56, px, py, r)
    if emblem is not None: ex = H["emblem"][0]; put(dst, cut("emblems", emblem), 16, 16, px + ex * cc, py + ex * ss, ta)
def ground(w, h, seed=1):
    f = OUT / "ground.webp"
    if f.exists():
        g = Image.open(f).convert("RGBA"); d = Image.new("RGBA", (w, h))
        for y in range(0, h, g.height):
            for x in range(0, w, g.width): d.paste(g, (x, y))
        return d
    r = np.random.default_rng(seed); k = np.hypot(np.fft.fftfreq(h)[:, None] * h, np.fft.fftfreq(w)[None] * w); k[0, 0] = 1
    n = np.fft.ifft2(np.fft.fft2(r.standard_normal((h, w))) / k ** 0.7).real; n = n / n.std(); g = np.float32([0x43, 0x3f, 0x3a]) + n[..., None] * 7
    return Image.fromarray(np.uint8(np.clip(np.concatenate([g, np.full((h, w, 1), 255)], -1), 0, 255)), "RGBA")
def size(im, ppt): return im.resize((round(im.width * ppt / 64), round(im.height * ppt / 64)), Image.LANCZOS)
def stack(ims, bg=(20, 20, 20, 255)):
    d = Image.new("RGBA", (max(i.width for i in ims), sum(i.height + 8 for i in ims)), bg); y = 0
    for i in ims: d.paste(i, (0, y)); y += i.height + 8
    return d

def close(angles=(0, 1, 2, 3), hexa=TEAMS[0][1], e=0):
    d = ground(220 * len(angles), 440)
    for k, a in enumerate(angles): tank(d, 110 + 220 * k, 110, a * math.pi / 2, hexa, turret=False); tank(d, 110 + 220 * k, 330, a * math.pi / 2, hexa, e)
    return d.resize((d.width * 2, d.height * 2), Image.LANCZOS)
def wheel(ppt, turret):
    d = ground(190 * 16, 380)
    for i in range(32): tank(d, 95 + 190 * (i % 16), 95 + 190 * (i // 16), i * math.pi / 16, TEAMS[1][1], 1, turret=turret)
    return size(d, ppt)
def teams(ppt):
    d = ground(190 * 8, 380)
    for i, (n, h, _) in enumerate(TEAMS): tank(d, 95 + 190 * i, 95, 0, h, i); tank(d, 95 + 190 * i, 285, 2.4 + 0.3 * i, h, i)
    return size(d, ppt)
def effects():
    """Each effect over a patch of ground, every frame at master size; first `add` frames as light."""
    rows = []; m = META()
    def lay(d, name, i, x, y):
        im = cut(name, i)
        if i % m[name]["cols"] < m[name].get("add", 0) and i < 4 or name == "fx-explosion" and i < 2:
            a = np.asarray(d, np.float32).copy(); q = np.asarray(im, np.float32); h, w = q.shape[:2]; a[y:y + h, x:x + w, :3] = np.minimum(255, a[y:y + h, x:x + w, :3] + q[..., :3] * q[..., 3:] / 255); return Image.fromarray(np.uint8(a))
        d.alpha_composite(im, (x, y)); return d
    d = ground(96 * 8, 64 + 288)
    for i in range(4): d = lay(d, "fx-muzzle", i, 100 * i, 0)
    for k, (_, h, _) in enumerate(TEAMS[:7]): put(d, team("shot-cannon", 0, h), 40, 8, 450 + 45 * k, 32, 0)
    for i in range(24): d.alpha_composite(cut("fx-hit", i), (96 * (i % 8), 64 + 96 * (i // 8)))
    rows.append(d.resize((d.width * 2, d.height * 2), Image.LANCZOS)); e = ground(256 * 8, 512)
    for i in range(16):
        x, y = 256 * (i % 8), 256 * (i // 8)
        if i < 4: tank(e, x + 128, y + 128, 0.4, TEAMS[1][1], 1)
        elif "tank-wreck" in m: put(e, cut("tank-wreck", 0), 96, 96, x + 128, y + 128, 0.4)
        e = lay(e, "fx-explosion", i, x, y)
    return stack(rows + [e])
if __name__ == "__main__":
    what, out = sys.argv[1:3]
    if what == "close": im = close()
    if what == "wheel": big = stack([wheel(39, False), wheel(39, True), wheel(24, False), wheel(24, False).convert("L").convert("RGBA")]); im = big
    if what == "teams": im = stack([teams(64), teams(39), teams(24)])
    if what == "wreck":
        d = ground(200 * 9, 200); tank(d, 100, 100, 0, TEAMS[4][1], 4)
        for i in range(8): put(d, cut("tank-wreck", i), 96, 96, 300 + 200 * i, 100)
        im = stack([d, size(d, 39), size(d, 24)])
    if what == "cell":
        d = ground(1340, 540); m = META()
        for k in (0, 1):
            x, y = 40 + 650 * k, 46; h = TEAMS[(1, 3)[k]][1]; d.alpha_composite(team("cell", k, h), (x - 32, y - 32)); gx, gy = m["cell"]["gate"][k]
            d.alpha_composite(team("cell-gate", (0, 4)[k], h), (x + gx - 16, y + gy - 96))
            if "driver" in m:
                for j in range(8): put(d, team("driver", j * 12 + 4 + j, h), m["driver"]["ax"], m["driver"]["ay"], x + 110 + 100 * (j % 4), y + 150 + 130 * (j // 4))
        im = stack([d, size(d, 39), size(d, 24)])
    if what == "driver":
        d = ground(80 * 12, 80 * 8)
        for i in range(96): d.alpha_composite(team("driver", i, TEAMS[i // 12][1]), (80 * (i % 12), 80 * (i // 12)))
        im = stack([d.resize((d.width * 2, d.height * 2), Image.LANCZOS), size(d, 39), size(d, 24)])
    if what == "effects": im = effects()
    if what == "angles":
        d = ground(230 * 6, 230)
        for i, t in enumerate((0, 45, 90, 135, 180, 270)): tank(d, 115 + 230 * i, 115, 0.3, TEAMS[4][1], 4, ta=0.3 + math.radians(t))
        im = d
    im.convert("RGB").save(out)
