"""Saves the Catapult Wagon review images (review.ts) from a running arcade-frontend dev server, with the Mac's Chrome
headless (muted).
Usage: python3 save.py <base url, e.g. http://localhost:5300> <out dir> [page: index (default) or look]"""
import base64, html, json, os, re, subprocess, sys
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "2h", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
base, out = sys.argv[1], sys.argv[2]
page = sys.argv[3] if len(sys.argv) > 3 else "index"
dom = subprocess.run([CHROME, "--headless=new", "--mute-audio", "--use-gl=angle", "--use-angle=swiftshader",
                      "--enable-unsafe-swiftshader", "--virtual-time-budget=240000", "--timeout=300000", "--dump-dom",
                      f"{base}/tools/wagon-review/{page}.html"], capture_output=True, text=True, timeout=400).stdout
m = re.search(r'<pre id="out">(.*?)</pre>', dom, re.S)
if not m:
    sys.exit("no review output:\n" + dom[-2000:])
r = json.loads(html.unescape(m.group(1)))
os.makedirs(out, exist_ok=True)
for k, v in r.items():
    with open(os.path.join(out, f"{k}.png"), "wb") as f:
        f.write(base64.b64decode(v.split(",", 1)[1]))
    print(os.path.join(out, f"{k}.png"))
