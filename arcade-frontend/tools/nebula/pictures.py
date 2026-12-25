"""The two pictures made of the game itself (renders of our own models through the game's camera, nothing else in them):
  screens.webp        1220 x 360, the banner of the loading and results screens (public/art-textures/nebula)
  nexin-nebula.webp   256 x 256, the launcher's picture (matchmaker-frontend/src/v2/listing)
First render them (views "banner" and "picture" of src/games/nebulaArtPage.ts), then run this on the folder:
  node scripts/nebula-shots.mjs <dir> "banner|view=banner&t=1&zoom=1.25|1280x430@2" "picture|view=picture&t=1&zoom=9.5|1024x1080"
  blender -b --factory-startup -P tools/nebula/pictures.py -- <dir>"""
import os, sys
import bpy, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import save, blur
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "../../..")

def picture(path):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color"; w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(h, w, 4)[::-1, :, :3].copy()
def shrink(a, k):  # by a whole number, in linear light, then a light unsharp mask
    h, w = a.shape[0] // k, a.shape[1] // k; b = (a[:h * k, :w * k] ** 2.2).reshape(h, k, w, k, 3).mean((1, 3)) ** (1 / 2.2)
    return np.clip(b + 0.4 * (b - np.stack([blur(b[..., i], 0.6) for i in range(3)], -1)), 0, 1)
def corners(a, k):  # the set's dark corners
    h, w = a.shape[:2]; y, x = np.mgrid[0:h, 0:w]; r = np.hypot((x + 0.5) / w * 2 - 1, (y + 0.5) / h * 2 - 1); return a * (1 - k * np.clip((r - 0.85) / 0.5, 0, 1) ** 1.5)[..., None]

src = sys.argv[sys.argv.index("--") + 1]
b = shrink(picture(os.path.join(src, "banner.png"))[70:790, 0:2440], 2); save(os.path.join(ROOT, "arcade-frontend/public/art-textures/nebula/screens.webp"), b[::-1], 84)
p = corners(shrink(picture(os.path.join(src, "picture.png"))[0:1024, 0:1024], 4), 0.55); out = os.path.join(ROOT, "matchmaker-frontend/src/v2/listing/nexin-nebula.webp")
save(out, p[::-1], 95); print("banner", b.shape, "picture", p.shape, os.path.getsize(out))
