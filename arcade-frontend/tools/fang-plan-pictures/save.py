"""Saves Of Fire and Fang's three plan pictures (bake.ts) from a running arcade-frontend dev server.
Usage: python3 save.py <base url> <out dir, e.g. public/sprites/of-fire-and-fang-plans> [a second folder for a copy]
Writes <plan>-<content hash>.webp (256 x 256, at most 60 KB) and plans.json naming them; older ones are removed. Needs
Playwright and Pillow."""
import base64, glob, hashlib, io, json, os, sys
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "30m", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])
from PIL import Image
from playwright.sync_api import sync_playwright

base, outs = sys.argv[1], sys.argv[2:]
with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get("BAKE_CHANNEL") or None, args=["--mute-audio"])
    page = b.new_page()
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.goto(f"{base}/tools/fang-plan-pictures/index.html")
    page.wait_for_function("() => window.__bake", timeout=300000)
    r = page.evaluate("() => window.__bake")
    b.close()
if r.get("error"):
    sys.exit(r["error"])
made = {}
for plan, url in r["out"].items():
    im = Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB").resize((256, 256), Image.LANCZOS)
    for q in range(92, 40, -4):
        f = io.BytesIO(); im.save(f, "WEBP", quality=q, method=6)
        if f.tell() <= 60 * 1024:
            break
    data = f.getvalue()
    made[plan] = (f"{plan}-{hashlib.sha256(data).hexdigest()[:8]}.webp", data)
for out in outs:
    os.makedirs(out, exist_ok=True)
    for plan, (name, data) in made.items():
        for old in glob.glob(os.path.join(out, f"{plan}-*.webp")): os.remove(old)
        open(os.path.join(out, name), "wb").write(data)
    json.dump({"size": 256, "pictures": {plan: name for plan, (name, _) in made.items()}}, open(os.path.join(out, "plans.json"), "w"), indent=1)
print({name: len(data) for name, data in made.values()})
