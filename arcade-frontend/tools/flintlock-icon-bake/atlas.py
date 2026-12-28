"""Packs the renders of bake.py into the game's one atlas: guns 160 x 112, the rest 128 x 128, 512 x 480 in all.
  python3 atlas.py <renders> <public/sprites/capture-the-flag> <review folder>     (needs Pillow and numpy)
Writes shop-<hash>.webp + shop.json and the review strips at the bar's real size (guns 52 x 36, the rest 36 x 36; 1x and 2x)."""
import glob, hashlib, io, json, os, sys
import numpy as np
from PIL import Image
raw, out, rev = sys.argv[1:4]
GUNS = ["musket", "blunderbuss", "volley", "mortar"]; REST = ["bomb", "tar", "keg", "mantlet", "tonic", "jump", "supplies", "armory"]
CELLS = {**{n: (i * 128, j * 128, 128, 128) for j in (0, 1) for i, n in enumerate(REST[j * 4:j * 4 + 4])}, **{n: (i % 3 * 160, 256 + i // 3 * 112, 160, 112) for i, n in enumerate(GUNS)}}
STONE = (58, 56, 54)

def scaled(im, w, h):  # with the alpha multiplied in, so no dark or light edge appears
    a = np.asarray(im.convert("RGBA")).astype(np.float32) / 255; a[..., :3] *= a[..., 3:]
    b = np.clip(np.stack([np.asarray(Image.fromarray(a[..., i]).resize((w, h), Image.LANCZOS)) for i in range(4)], -1), 0, 1)
    b[..., :3] = np.where(b[..., 3:] > 0.004, b[..., :3] / np.maximum(b[..., 3:], 1e-4), 0); b[b[..., 3] <= 0.004] = 0
    return Image.fromarray((np.clip(b, 0, 1) * 255 + 0.5).astype(np.uint8))

atlas = Image.new("RGBA", (512, 480))
for n, (x, y, w, h) in CELLS.items(): atlas.paste(scaled(Image.open(os.path.join(raw, n + ".png")), w, h), (x, y))
b = io.BytesIO(); atlas.save(b, "WEBP", quality=92, alpha_quality=100, method=6, exact=False); data = b.getvalue(); assert len(data) <= 200_000, len(data)
os.makedirs(out, exist_ok=True); os.makedirs(rev, exist_ok=True)
for f in glob.glob(os.path.join(out, "shop-*")): os.remove(f)
name = f"shop-{hashlib.sha256(data).hexdigest()[:8]}.webp"; open(os.path.join(out, name), "wb").write(data)
with open(os.path.join(out, "shop.json"), "w") as f: json.dump({"image": name, "width": 512, "height": 480, "frames": {n: dict(zip("xywh", CELLS[n])) for n in GUNS + REST}}, f, indent=1); f.write("\n")

shipped = Image.open(os.path.join(out, name)).convert("RGBA")
def strip(k, mode):
    s = Image.new("RGBA", ((8 + 4 * 60 + 8 * 44) * k, 52 * k), (150, 148, 144, 255) if mode == "outline" else (*STONE, 255)); x = 8 * k
    for n in GUNS + REST:
        cx, cy, cw, ch = CELLS[n]; w = 52 if n in GUNS else 36; im = scaled(shipped.crop((cx, cy, cx + cw, cy + ch)), w * k, 36 * k)
        if mode == "outline": a = np.asarray(im).copy(); a[..., :3] = 0; im = Image.fromarray(a)
        s.alpha_composite(im, (x, 8 * k)); x += (w + 8) * k
    return s.convert("L").convert("RGB") if mode == "grey" else s.convert("RGB")
for k in (1, 2):
    S = [strip(k, m) for m in ("colour", "grey")]; o = Image.new("RGB", (S[0].width, 104 * k)); [o.paste(i, (0, j * 52 * k)) for j, i in enumerate(S)]; o.save(os.path.join(rev, f"ctf-pictures-hud-{k}x.png")); strip(k, "outline").save(os.path.join(rev, f"ctf-pictures-outline-{k}x.png"))
big = shipped.resize((1024, 960), Image.LANCZOS); two = Image.new("RGBA", (2048, 960), (0, 0, 0, 255)); two.paste((128, 128, 128, 255), (1024, 0, 2048, 960)); two.alpha_composite(big, (0, 0)); two.alpha_composite(big, (1024, 0)); two.convert("RGB").save(os.path.join(rev, "ctf-pictures-atlas-2x.png"))
for n in GUNS:  # the brief: barrel iron at least 105 of 255 on average (its grey, unsaturated pixels, bores left out)
    x, y, w, h = CELLS[n]; a = np.asarray(shipped.crop((x, y, x + w, y + h))).astype(float); c = a[..., :3]; m = (a[..., 3] > 250) & (c.max(-1) - c.min(-1) < 32) & (c.max(-1) > 45); print(n, "iron", round(c[m].mean()), "width", int(np.ptp(np.where(a[..., 3].max(0) > 40)[0])) + 1)
print(name, len(data), "bytes")
