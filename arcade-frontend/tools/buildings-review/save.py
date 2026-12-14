"""Saves the buildings review images (review.ts, or new.ts with page "new") from a running arcade-frontend dev server.
Usage: python3 save.py <base url, e.g. http://localhost:5300> <out dir> [page: index (default) | new] [query, e.g. only=3x]
Needs Playwright (pip install playwright; playwright install chromium). Prints the stats (triangles, footprints,
alpha faults) as JSON. Audio is always muted (headless Chrome plays game sounds otherwise)."""
import base64, json, os, sys
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "2h", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])
from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
page_name = sys.argv[3] if len(sys.argv) > 3 else "index"
query = ("?" + sys.argv[4]) if len(sys.argv) > 4 else ""
with sync_playwright() as p:
    try:  # the Mac's own Chrome draws WebGL on the GPU (fast); else Playwright's Chromium in software
        b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--ignore-gpu-blocklist", "--mute-audio"])
    except Exception:
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio"])
    page = b.new_page()
    page.on("console", lambda m: m.type == "error" and print("console:", m.text))
    page.on("pageerror", lambda e: print("pageerror:", e))
    page.goto(f"{base}/tools/buildings-review/{page_name}.html{query}")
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
