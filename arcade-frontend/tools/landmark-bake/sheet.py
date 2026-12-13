"""Contact sheet of a bake: every sprite on the game's grass tone, labelled, at the same scale (px a game unit), with
the Arrow Tower and Barracks references. Usage: python3 sheet.py <bake dir> <out.png> [scale]"""
import json, os, sys
from PIL import Image, ImageDraw
d, outp = sys.argv[1], sys.argv[2]
k = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
meta = json.load(open(os.path.join(d, "sprites.json")))
ims = []
for name, m in meta.items():
    im = Image.open(os.path.join(d, f"{name}.png")).convert("RGBA")
    s = k * (2.46 / m["ppu"])  # every sprite at 2.46 px a unit x k
    im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
    ims.append((name, im))
W = sum(im.width for _, im in ims) + 12 * len(ims) + 12
H = max(im.height for _, im in ims) + 40
sheet = Image.new("RGBA", (W, H), (88, 110, 52, 255))
dr = ImageDraw.Draw(sheet)
x = 12
for name, im in ims:
    sheet.alpha_composite(im, (x, H - 10 - im.height))
    dr.text((x, 4), name, fill=(255, 255, 255, 255))
    x += im.width + 12
sheet.convert("RGB").save(outp)
print(outp, sheet.size)
