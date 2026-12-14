"""Saves the baked stall frames (docs/art/shop-stall.md).

Usage: python3 save.py <base url, e.g. http://localhost:5300> <out dir, e.g. ../../public/sprites/chonk-sticks>
Opens tools/stall-bake/index.html, waits for window.__bake = {frames: {name: png data url}}, writes stall-<name>.png,
the unlit ones quantized to a 256-colour palette with alpha (the brief's budget is 250 KB for all four). Needs playwright + pillow.
"""
import base64, io, os, sys
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "2h", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])
from PIL import Image
from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page()
    page.on("console", lambda m: print("console:", m.text) if m.type == "error" else None)
    page.goto(f"{base}/tools/stall-bake/index.html")
    page.wait_for_function("window.__bake", timeout=180000)
    frames = page.evaluate("window.__bake.frames")
    total = 0
    for name, url in frames.items():
        im = Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGBA")
        buf = io.BytesIO()
        if name.endswith("-on"):  # the lantern's light pool is a soft alpha gradient: a palette would band it into rings
            im.save(buf, "PNG", optimize=True)
        else:
            im.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(buf, "PNG", optimize=True)
        data = buf.getvalue()
        with open(os.path.join(out, f"stall-{name}.png"), "wb") as f:
            f.write(data)
        total += len(data)
    print("saved", len(frames), "frames", total, "bytes")
    if "--shot" in sys.argv:
        page.screenshot(path=sys.argv[sys.argv.index("--shot") + 1], full_page=True)
    b.close()
