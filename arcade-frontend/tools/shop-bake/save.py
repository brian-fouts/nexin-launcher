"""Saves the shop sprite bake (bake.ts) from a running arcade-frontend dev server.
Usage: python3 save.py <base url, e.g. http://localhost:5300> <out dir, e.g. ../../public/sprites/bling-my-grunt> [game]
(game: bling-my-grunt, the default, or chonk-sticks)
Needs Playwright (pip install playwright; playwright install chromium) and the private art in public/art."""
import base64, json, os, sys
from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
game = sys.argv[3] if len(sys.argv) > 3 else "bling-my-grunt"
with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page()
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.goto(f"{base}/tools/shop-bake/index.html?game={game}")
    page.wait_for_function("() => window.__bake", timeout=300000)
    r = page.evaluate("() => window.__bake")
    if r.get("error"):
        sys.exit(r["error"])
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "shop.png"), "wb") as f:
        f.write(base64.b64decode(r["png"].split(",", 1)[1]))
    with open(os.path.join(out, "shop.json"), "w") as f:
        json.dump(r["json"], f, indent=1)
        f.write("\n")
    print("saved", out, os.path.getsize(os.path.join(out, "shop.png")), "bytes")
    b.close()
