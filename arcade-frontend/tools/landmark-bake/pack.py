"""Packs a landmark bake (save.py output) into the atlas the game loads: public/art-textures/castle-landmarks/
landmarks.png + landmarks.json ({id: {x, y, w, h, ax, ay, ppu}}: the image rect, the foot inside it, px a game unit).
Sprites are stored at SCALE of the bake (still ~1.5x the px a unit of a 2x-DPR game screen). References (ref-*) skipped.
Usage: python3 pack.py <bake dir> <out dir>"""
import json, os, sys
from PIL import Image
SCALE, WIDTH, PAD = 0.75, 1024, 8  # PAD: no bleed at the 1/4 mip
d, out = sys.argv[1], sys.argv[2]
meta = json.load(open(os.path.join(d, "sprites.json")))
ims = []
for k, m in meta.items():
    if k.startswith("ref-"):
        continue
    im = Image.open(os.path.join(d, f"{k}.png")).convert("RGBA")
    im = im.resize((round(im.width * SCALE), round(im.height * SCALE)), Image.LANCZOS)
    ims.append((k, im, m))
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
    res[k] = {"x": px, "y": py, "w": im.width, "h": im.height, "ax": round(m["ax"] * SCALE, 2), "ay": round(m["ay"] * SCALE, 2), "ppu": round(m["ppu"] * SCALE, 4)}
os.makedirs(out, exist_ok=True)
atlas.save(os.path.join(out, "landmarks.png"), optimize=True)
json.dump(dict(sorted(res.items())), open(os.path.join(out, "landmarks.json"), "w"), indent=1)
print(atlas.size, os.path.getsize(os.path.join(out, "landmarks.png")), "bytes")
