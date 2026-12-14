"""Saves the landmark bake (bake.ts) from a running arcade-frontend dev server with the Mac's Chrome headless (muted, GPU
by SwiftShader): one PNG per sprite in <out>/, sprites.json (anchor and px a game unit per sprite) and log.txt.
Usage: python3 save.py <base url> <out dir> [only ids, comma-separated]"""
import base64, json, os, sys
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "2h", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])

from playwright.sync_api import sync_playwright

base, out = sys.argv[1], sys.argv[2]
only = f"?only={sys.argv[3]}" if len(sys.argv) > 3 and sys.argv[3] else ""
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True, args=["--mute-audio", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = b.new_page()
    page.on("console", lambda m: print("console:", m.text[:300]) if m.type in ("error", "warning") or "ERROR" in m.text else None)
    page.on("pageerror", lambda e: print("pageerror:", str(e)[:500]))
    page.goto(f"{base}/tools/landmark-bake/index.html{only}")
    page.wait_for_selector("#out", state="attached", timeout=900000)
    text = page.inner_text("#out")
    b.close()
res = json.loads(text)
os.makedirs(out, exist_ok=True)
with open(os.path.join(out, "log.txt"), "w") as f:
    f.write(res.pop("meta/log", ""))
meta = {}
for k, v in res.items():
    with open(os.path.join(out, f"{k}.png"), "wb") as f:
        f.write(base64.b64decode(v["png"].split(",", 1)[1]))
    meta[k] = {"ax": v["ax"], "ay": v["ay"], "ppu": v["ppu"]}
with open(os.path.join(out, "sprites.json"), "w") as f:
    json.dump(meta, f, indent=1)
print(open(os.path.join(out, "log.txt")).read())
