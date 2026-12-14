"""Review shots of Castle Squabble's landmarks (art step 6) from the bench scene (?bench=1: 400 units, real client)
in the Mac's Chrome (headless, muted): the five screens at 1512x860 (game zoom), the middle at 1920x1080, a five-screen
strip, 2x crops round given landmarks, the south side with units, the whole lane at map zoom, and the middle with
landmarks off. Usage: python3 review.py <base url> <out dir>"""
import os as _hos, sys as _hsys
if __name__ == "__main__" and not _hos.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = _hos.path.join(_hos.path.dirname(_hos.path.abspath(__file__)), *('..', '..', '..', 'scripts', 'harness.sh'))
    _hos.execv(_h, [_h, "--max", "2h", "--", _hsys.executable, _hos.path.abspath(__file__), *_hsys.argv[1:]])
import json, os, sys
from playwright.sync_api import sync_playwright
from PIL import Image

base, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
SCREENS = [("1-west", 2300), ("2-west-field", 3660), ("3-middle", 6005), ("4-east-field", 8590), ("5-east", 9900)]
CROPS = [  # name, world x, y, half width, half height (units)
    ("stone-and-units", 3322, 700, 190, 110), ("ruin", 3660, 190, 360, 140), ("banners-middle", 6005, 520, 330, 300),
    ("standing-stones", 6005, 140, 190, 110), ("tree", 8590, 170, 420, 150), ("south-moss-units", 4200, 720, 200, 115),
]

def shoot(p, w, h, query, steps):
    b = p.chromium.launch(channel="chrome", headless=True, args=["--mute-audio", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=2)
    pg.on("pageerror", lambda e: print("pageerror:", str(e)[:300]))
    pg.goto(f"{base}/castle-squabble?bench=1&{query}")
    pg.wait_for_function("window.__castleCam && window.__castleCam.landmarks() >= 0", timeout=120000)
    pg.wait_for_timeout(45000)  # models, building bakes
    for name, fn in steps:
        fn(pg)
        pg.wait_for_timeout(1500)
        path = os.path.join(out, f"{name}.png")
        pg.screenshot(path=path)
        info = pg.evaluate("({ w: window.__castleCam.world(), n: window.__castleCam.landmarks(), cam: window.__castleCam.cam() })")
        print(name, json.dumps(info))
        yield name, path, info
    b.close()

with sync_playwright() as p:
    worlds = {}
    go = lambda x: (lambda pg: pg.evaluate(f"window.__castleCam.goto({x})"))
    for name, path, info in shoot(p, 1512, 860, "zoom=game&castle=1", [(f"screen-{n}", go(x)) for n, x in SCREENS]):
        worlds[name] = (path, info)
    for name, path, info in shoot(p, 1920, 1080, "zoom=game&castle=1", [("middle-1920", go(6005))]):
        pass
    for name, path, info in shoot(p, 1512, 860, "zoom=game&castle=1&landmarks=0", [("middle-landmarks-off", go(6005))]):
        pass
    for name, path, info in shoot(p, 1512, 860, "zoom=map&castle=1", [("map-zoom", lambda pg: None)]):
        pass

# the strip: the five screens side by side, small
ims = [Image.open(worlds[f"screen-{n}"][0]).convert("RGB") for n, _ in SCREENS]
sw = 760
strip = Image.new("RGB", (sw * 5 + 8 * 4, round(ims[0].height * sw / ims[0].width)), (20, 20, 20))
for i, im in enumerate(ims):
    strip.paste(im.resize((sw, strip.height), Image.LANCZOS), (i * (sw + 8), 0))
strip.save(os.path.join(out, "strip-five-screens.png"))
# 2x crops: from whichever screen shot holds the spot (device px = 2 x css px)
for name, x, y, hw, hh in CROPS:
    for key, (path, info) in worlds.items():
        w = info["w"]
        sx, sy = 2 * (w["left"] + w["ox"] + x * w["s"]), 2 * (w["top"] + w["oy"] + y * w["s"])
        im = Image.open(path)
        if 2 * hw * w["s"] < sx < im.width - 2 * hw * w["s"]:
            box = [round(v) for v in (sx - 2 * hw * w["s"], sy - 2 * hh * w["s"], sx + 2 * hw * w["s"], sy + 2 * hh * w["s"])]
            box[1] = max(0, box[1]); box[3] = min(im.height, box[3])
            c = im.crop(box)
            c.resize((c.width * 2, c.height * 2), Image.LANCZOS).save(os.path.join(out, f"crop-{name}.png"))
            break
print("done", sorted(os.listdir(out)))
