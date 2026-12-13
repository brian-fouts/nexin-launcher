"""Contact sheet at one px a unit for every sprite (sprites baked at differing px a unit). Usage: sheet2.py <dir> <out> [px per unit]"""
import json, os, sys
from PIL import Image, ImageDraw
d, outp = sys.argv[1], sys.argv[2]; k = float(sys.argv[3]) if len(sys.argv) > 3 else 1.4
meta = json.load(open(os.path.join(d, "sprites.json"))); ims = []
for n, m in meta.items():
    im = Image.open(os.path.join(d, f"{n}.png")).convert("RGBA"); s = k / m["ppu"]
    ims.append((n, im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)))
W = sum(i.width for _, i in ims) + 12 * len(ims) + 12; H = max(i.height for _, i in ims) + 30
sh = Image.new("RGBA", (W, H), (88, 110, 52, 255)); dr = ImageDraw.Draw(sh); x = 12
for n, im in ims:
    sh.alpha_composite(im, (x, H - 6 - im.height)); dr.text((x, 4), n, fill=(255, 255, 255, 255)); x += im.width + 12
sh.convert("RGB").save(outp); print(outp, sh.size)
