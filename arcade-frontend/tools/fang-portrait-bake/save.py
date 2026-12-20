"""Saves the Of Fire and Fang portrait bake (bake.ts: the Build atlas with the portrait-* frames appended) from a running arcade-frontend dev server.
Usage: python3 save.py <base url, e.g. http://localhost:5300> <out dir, e.g. ../../public/sprites/of-fire-and-fang-build>
Writes shop-<content hash>.png and shop.json pointing at it (the old shop-*.png is removed: /sprites/ is cached).
Needs Playwright and the private art at /art."""
import base64, hashlib, json, os, sys, glob
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "30m", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])
from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
query = sys.argv[3] if len(sys.argv) > 3 else ""  # e.g. "?only=portrait-worker,portrait-worker-girl"
with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get("BAKE_CHANNEL") or None, args=["--mute-audio"])
    page = b.new_page()
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.goto(f"{base}/tools/fang-portrait-bake/index.html{query}")
    page.wait_for_function("() => window.__bake", timeout=1800000)
    r = page.evaluate("() => window.__bake")
    b.close()
if r.get("error"):
    sys.exit(r["error"])
png = base64.b64decode(r["png"].split(",", 1)[1])
os.makedirs(out, exist_ok=True)
for old in glob.glob(os.path.join(out, "shop-*.png")): os.remove(old)
name = f"shop-{hashlib.sha256(png).hexdigest()[:8]}.png"
open(os.path.join(out, name), "wb").write(png)
json.dump({"image": name, **r["json"]}, open(os.path.join(out, "shop.json"), "w"), indent=1)
print("saved", os.path.join(out, name), r["json"]["width"], r["json"]["height"], len(r["json"]["frames"]), "frames")
