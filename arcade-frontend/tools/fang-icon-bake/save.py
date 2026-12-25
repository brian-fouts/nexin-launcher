"""Saves the Of Fire and Fang icon bake (bake.ts) from a running arcade-frontend dev server.
Usage: python3 save.py <base url, e.g. http://localhost:5300> <out dir, e.g. ../../public/sprites/of-fire-and-fang-build>
Writes shop-<content hash>.png and shop.json pointing at it (the old shop-*.png is removed: /sprites/ is cached).
With --add=repair as third argument it bakes only the repair frames and pastes them into a column right of the atlas (or
over their old cells); every other pixel stays as it is. That needs Pillow.
Needs Playwright and the private art at /art (not for --add)."""
import base64, hashlib, json, os, sys, glob
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "30m", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])
from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
add = sys.argv[3].removeprefix("--add=") if len(sys.argv) > 3 else ""
with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get("BAKE_CHANNEL") or None, args=["--mute-audio"])
    page = b.new_page()
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.goto(f"{base}/tools/fang-icon-bake/index.html{'?add=' + add if add else ''}")
    page.wait_for_function("() => window.__bake", timeout=300000)
    r = page.evaluate("() => window.__bake")
    b.close()
if r.get("error"):
    sys.exit(r["error"])
png = base64.b64decode(r["png"].split(",", 1)[1])
os.makedirs(out, exist_ok=True)
if add:
    import io
    from PIL import Image
    old = json.load(open(os.path.join(out, "shop.json"))); F = r["frame"]
    strip, atlas = Image.open(io.BytesIO(png)).convert("RGBA"), Image.open(os.path.join(out, old["image"])).convert("RGBA")
    frames = old["frames"]; x = max(f["x"] + f["w"] for k, f in frames.items() if k not in r["add"])
    for i, k in enumerate(r["add"]): frames[k] = {"x": x, "y": i * F, "w": F, "h": F}
    size = (max(f["x"] + f["w"] for f in frames.values()), max(f["y"] + f["h"] for f in frames.values()))
    new = Image.new("RGBA", size); new.paste(atlas, (0, 0))
    for i, k in enumerate(r["add"]): new.paste(strip.crop((i * F, 0, (i + 1) * F, F)), (x, i * F))
    b = io.BytesIO(); new.save(b, "PNG", optimize=True); png = b.getvalue()
    r["json"] = {"width": size[0], "height": size[1], "frames": frames}
for old in glob.glob(os.path.join(out, "shop-*.png")): os.remove(old)
name = f"shop-{hashlib.sha256(png).hexdigest()[:8]}.png"
open(os.path.join(out, name), "wb").write(png)
json.dump({"image": name, **r["json"]}, open(os.path.join(out, "shop.json"), "w"), indent=1)
print("saved", os.path.join(out, name), r["json"]["width"], r["json"]["height"], len(r["json"]["frames"]), "frames")
