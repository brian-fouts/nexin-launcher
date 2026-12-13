"""Packs a landmark bake (save.py output) into the atlas the game loads: public/art-textures/castle-landmarks/
landmarks.png + landmarks.json ({id: {x, y, w, h, ax, ay, ppu}}: the image rect, the foot inside it, px a game unit).
Every sprite is resampled to PPU px a game unit (~1.3x a 2x-DPR screen at game zoom; big pieces bake at fewer px a unit
than small ones). References (ref-*) skipped.
Usage: python3 pack.py <bake dir> <out dir>"""
import json, os, sys
from PIL import Image
PPU, WIDTH, PAD = 1.4, 2048, 8  # PAD: no bleed at the 1/4 mip
d, out = sys.argv[1], sys.argv[2]
meta = json.load(open(os.path.join(d, "sprites.json")))
ims = []
for k, m in meta.items():
    if k.startswith("ref-"):
        continue
    im = Image.open(os.path.join(d, f"{k}.png")).convert("RGBA")
    sc = PPU / m["ppu"]
    assert sc <= 1.02, f"{k} baked at {m['ppu']} px a unit, under {PPU}"
    im = im.resize((round(im.width * sc), round(im.height * sc)), Image.LANCZOS)
    ims.append((k, im, {**m, "sc": sc}))
ims.sort(key=lambda t: -t[1].height)
x = y = row = 0
place = {}
for k, im, m in ims:
    if x + im.width + PAD > WIDTH:
        x, y, row = 0, y + row + PAD, 0
    place[k] = (x, y)
    x += im.width + PAD
    row = max(row, im.height)
H = y + row
atlas = Image.new("RGBA", (WIDTH, H), (0, 0, 0, 0))
res = {}
for k, im, m in ims:
    px, py = place[k]
    atlas.alpha_composite(im, (px, py))
    res[k] = {"x": px, "y": py, "w": im.width, "h": im.height, "ax": round(m["ax"] * m["sc"], 2), "ay": round(m["ay"] * m["sc"], 2), "ppu": PPU}
os.makedirs(out, exist_ok=True)
atlas.save(os.path.join(out, "landmarks.png"), optimize=True)
json.dump(dict(sorted(res.items())), open(os.path.join(out, "landmarks.json"), "w"), indent=1)
print(atlas.size, os.path.getsize(os.path.join(out, "landmarks.png")), "bytes")
