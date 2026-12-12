"""Pastes freshly baked cells into a game's shipped shop atlas without touching the other frames' pixels
(docs/art/chonk-shop.md Part D: "copy, don't re-render"). The cells' positions come from bake.ts (CHONK_CELLS).
Usage: python3 compose.py <sprites dir, e.g. ../../public/sprites/chonk-sticks> <width> <height> key=x,y=cell.png ...
       [--colors N]  (quantise the new cells to N colours first, to keep the atlas's growth small)
The atlas is written as shop-<content hash>.png (and shop.json points at it): /sprites/ is cached for an hour
(nginx.conf), so a new shop.json must never be paired with a stale image of another size. The old image is removed.
Needs Pillow. Fails if any old frame's pixels would change."""
import hashlib, io, json, os, sys
from PIL import Image

d, W, H = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
args = sys.argv[4:]
colors = 0
if "--colors" in args:
    i = args.index("--colors"); colors = int(args[i + 1]); del args[i:i + 2]
meta = json.load(open(os.path.join(d, "shop.json")))
old = Image.open(os.path.join(d, meta["image"])).convert("RGBA")
atlas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
atlas.paste(old, (0, 0))
for a in args:
    key, rest = a.split("=", 1)
    xy, path = rest.split("=", 1)
    x, y = (int(v) for v in xy.split(","))
    cell = Image.open(path).convert("RGBA")
    if colors:
        cell = cell.quantize(colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).convert("RGBA")
    assert all(not (x < f["x"] + f["w"] and f["x"] < x + cell.width and y < f["y"] + f["h"] and f["y"] < y + cell.height)
               for k, f in meta["frames"].items() if k != key), f"{key} overlaps a shipped frame"
    atlas.paste(cell, (x, y))
    meta["frames"][key] = {"x": x, "y": y, "w": cell.width, "h": cell.height}
for k, f in meta["frames"].items():  # every old frame pixel for pixel
    if any(a.split("=", 1)[0] == k for a in args): continue
    box = (f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"])
    assert atlas.crop(box).tobytes() == old.crop(box).tobytes(), f"{k} changed"
meta["width"], meta["height"] = W, H
buf = io.BytesIO(); atlas.save(buf, "PNG", optimize=True)
name = f"shop-{hashlib.sha256(buf.getvalue()).hexdigest()[:8]}.png"
if meta["image"] != name and os.path.exists(os.path.join(d, meta["image"])): os.remove(os.path.join(d, meta["image"]))
meta["image"] = name
open(os.path.join(d, name), "wb").write(buf.getvalue())
with open(os.path.join(d, "shop.json"), "w") as f:
    json.dump(meta, f, indent=1); f.write("\n")
print("atlas", W, "x", H, os.path.getsize(os.path.join(d, meta["image"])), "bytes")
