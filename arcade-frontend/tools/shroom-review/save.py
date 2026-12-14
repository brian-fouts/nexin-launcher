"""Saves the Shroom World ground-marks review shots (review.ts) from a running arcade-frontend dev server, with the
Mac's Chrome headless (always muted: headless Chrome plays game sounds otherwise).
Usage: python3 save.py <base url, e.g. http://localhost:5300> <out dir> <rec: L2 | L5>"""
import base64, html, json, os, re, subprocess, sys
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "2h", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
base, out, rec = sys.argv[1], sys.argv[2], sys.argv[3]
dom = subprocess.run([CHROME, "--headless=new", "--mute-audio", "--use-angle=metal", "--ignore-gpu-blocklist",
                      "--window-size=1280,720", "--force-device-scale-factor=1", "--virtual-time-budget=900000",
                      "--timeout=900000", "--dump-dom", f"{base}/tools/shroom-review/index.html?rec={rec}"],
                     capture_output=True, text=True, timeout=1000).stdout
m = re.search(r'<pre id="out">(.*?)</pre>', dom, re.S)
if not m:
    sys.exit("no review output:\n" + dom[-2000:])
r = json.loads(html.unescape(m.group(1)))
if "error" in r:
    sys.exit(r["error"])
os.makedirs(out, exist_ok=True)
for k, v in r.items():
    with open(os.path.join(out, f"{k}.png"), "wb") as f:
        f.write(base64.b64decode(v.split(",", 1)[1]))
    print(os.path.join(out, f"{k}.png"))
