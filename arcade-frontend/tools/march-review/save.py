"""Saves the march-gait review recordings (review.ts) from a running arcade-frontend dev server with the Mac's Chrome
headless (muted): every frame as JPEG in <out>/<kind>/<zoom>/, and a 60 fps GIF per kind and zoom (Pillow:
~/nexin-art-work/motion-venv). Usage: python3 save.py <base url> <out dir> <kind,kind,...>"""
import base64, html, json, os, re, subprocess, sys
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "2h", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])
from PIL import Image

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
base, out, kinds = sys.argv[1], sys.argv[2], sys.argv[3].split(",")
for kind in kinds:
    dom = subprocess.run([CHROME, "--headless=new", "--mute-audio", "--use-gl=angle", "--use-angle=swiftshader",
                          "--enable-unsafe-swiftshader", "--virtual-time-budget=600000", "--timeout=900000", "--dump-dom",
                          f"{base}/tools/march-review/index.html?kind={kind}"], capture_output=True, text=True, timeout=1000).stdout
    m = re.search(r'<pre id="out">(.*?)</pre>', dom, re.S)
    if not m:
        print(kind, "no review output:", dom[-800:]); continue
    frames = json.loads(html.unescape(m.group(1)))
    by_zoom = {}
    os.makedirs(os.path.join(out, kind), exist_ok=True)
    with open(os.path.join(out, kind, "log.txt"), "w") as f:
        f.write(frames.pop("meta/log", ""))
    for k in sorted(frames):
        zoom, n = k.split("/")
        d = os.path.join(out, kind, zoom); os.makedirs(d, exist_ok=True)
        p = os.path.join(d, f"{n}.jpg")
        with open(p, "wb") as f:
            f.write(base64.b64decode(frames[k].split(",", 1)[1]))
        by_zoom.setdefault(zoom, []).append(p)
    for zoom, ps in by_zoom.items():
        ims = [Image.open(p).convert("RGB") for p in ps]
        gif = os.path.join(out, f"{kind}_{zoom}.gif")
        ims[0].save(gif, save_all=True, append_images=ims[1:], duration=20, loop=0)  # GIF timing is in 1/100 s: 50 fps playback of the 60 fps frames
        print(gif, len(ims), "frames")
