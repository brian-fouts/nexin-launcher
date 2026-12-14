"""Saves the shop sprite bake (bake.ts) from a running arcade-frontend dev server.
Usage: python3 save.py <base url, e.g. http://localhost:5300> <out dir, e.g. ../../public/sprites/bling-my-grunt> [game] [only]
(game: bling-my-grunt, the default, or chonk-sticks; only: comma-separated keys -> just those cells as cell-<key>.png
in <out dir>, for compose.py to paste into the shipped atlas; never write those straight into public/)
Needs Playwright (pip install playwright; playwright install chromium) and the private art in public/art."""
import base64, json, os, sys
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "2h", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])
from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
game = sys.argv[3] if len(sys.argv) > 3 else "bling-my-grunt"
only = sys.argv[4] if len(sys.argv) > 4 else ""
with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page()
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.goto(f"{base}/tools/shop-bake/index.html?game={game}" + (f"&only={only}" if only else ""))
    page.wait_for_function("() => window.__bake", timeout=300000)
    r = page.evaluate("() => window.__bake")
    if r.get("error"):
        sys.exit(r["error"])
    os.makedirs(out, exist_ok=True)
    if "cells" in r:
        for k, url in r["cells"].items():
            with open(os.path.join(out, f"cell-{k}.png"), "wb") as f:
                f.write(base64.b64decode(url.split(",", 1)[1]))
            print("saved", os.path.join(out, f"cell-{k}.png"), r["json"]["frames"][k])
        b.close()
        sys.exit(0)
    with open(os.path.join(out, "shop.png"), "wb") as f:
        f.write(base64.b64decode(r["png"].split(",", 1)[1]))
    with open(os.path.join(out, "shop.json"), "w") as f:
        json.dump(r["json"], f, indent=1)
        f.write("\n")
    print("saved", out, os.path.getsize(os.path.join(out, "shop.png")), "bytes")
    b.close()
