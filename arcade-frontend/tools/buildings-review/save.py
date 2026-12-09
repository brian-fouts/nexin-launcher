"""Saves the buildings review images (review.ts) from a running arcade-frontend dev server.
Usage: python3 save.py <base url, e.g. http://localhost:5300> <out dir>
Needs Playwright (pip install playwright; playwright install chromium). Prints the stats (triangles, footprints,
alpha faults) as JSON."""
import base64, json, os, sys
from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio"])
    page = b.new_page()
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.goto(f"{base}/tools/buildings-review/index.html")
    page.wait_for_function("() => window.__review", timeout=600000)
    r = page.evaluate("() => window.__review")
    if r.get("error"):
        sys.exit(r["error"])
    os.makedirs(out, exist_ok=True)
    for k, v in r.items():
        if isinstance(v, str) and v.startswith("data:image/png"):
            with open(os.path.join(out, f"{k}.png"), "wb") as f:
                f.write(base64.b64decode(v.split(",", 1)[1]))
    print(json.dumps({k: v for k, v in r.items() if not (isinstance(v, str) and v.startswith("data:"))}, indent=1))
    b.close()
