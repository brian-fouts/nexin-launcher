"""Saves the game listing pictures from the bake page (bake.ts) on a running bake server (run.sh starts one).
Usage: python3 save.py <base url> <raw dir> <out dir> <slug> [<slug> ...]
  raw dir: the 1024 px PNGs (review only; outside the repo). out dir: src/v2/listing (<slug>.webp, committed).
For each picture: headless Chrome (muted), 1024 x 1024 render -> Lanczos to 256 x 256 -> light unsharp (radius 0.6,
40 %) -> WebP, method 6, quality from 96 down until <= TARGET bytes (never below 4 KB, never over 40 KB: tech L2).
No alpha, no EXIF/XMP/ICC chunks (Pillow writes none unless asked). Needs Playwright and Pillow (with WebP)."""
import os as _hos, sys as _hsys
if __name__ == "__main__" and not _hos.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = _hos.path.join(_hos.path.dirname(_hos.path.abspath(__file__)), *('..', '..', '..', 'scripts', 'harness.sh'))
    _hos.execv(_h, [_h, "--max", "2h", "--", _hsys.executable, _hos.path.abspath(__file__), *_hsys.argv[1:]])
import base64, io, os, sys, time
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright

TARGET, CAP, FLOOR, SIZE = 30_000, 40_000, 4_096, 256


def webp(img: Image.Image) -> tuple[bytes, int]:
    for q in range(96, 34, -4):  # the best quality that fits the target (the brief's 20-30 KB)
        buf = io.BytesIO()
        img.save(buf, "WEBP", quality=q, method=6)
        b = buf.getvalue()
        if len(b) <= TARGET:
            break
    while len(b) <= FLOOR and q < 100:  # a very smooth picture: more quality so it stays a file, never inlined (L4)
        q += 4
        buf = io.BytesIO()
        img.save(buf, "WEBP", quality=min(q, 100), method=6)
        b = buf.getvalue()
    assert FLOOR < len(b) <= CAP, f"{len(b)} bytes at q{q}"
    return b, q


def vignette(img: Image.Image, strength: float) -> Image.Image:
    """Darkens toward the corners: x1 inside 28 % of the size from the centre (a little above the middle), down to
    x(1 - strength) at 72 %, smoothstep between."""
    w = img.width
    cx, cy, r0, r1 = w / 2, w * 0.46, w * 0.28, w * 0.72
    m = Image.new("L", (w, w))
    px = m.load()
    for y in range(w):
        for x in range(w):
            t = min(1.0, max(0.0, (((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 - r0) / (r1 - r0)))
            px[x, y] = round(255 * (1 - strength * t * t * (3 - 2 * t)))
    return Image.composite(img, Image.new("RGB", img.size), m)


def caption(img: Image.Image, overlay: bytes | None) -> Image.Image:
    """Lays the caption layer (bake.ts: transparent PNG, HEADSHOT / ALL IN) over the picture after the vignette, so the
    vignette never dims the letters."""
    if not overlay:
        return img
    o = Image.open(io.BytesIO(overlay)).convert("RGBA").resize(img.size, Image.Resampling.LANCZOS)
    return Image.alpha_composite(img.convert("RGBA"), o).convert("RGB")


def finish(png: bytes, strength: float, overlay: bytes | None = None) -> tuple[bytes, int]:
    big = Image.open(io.BytesIO(png)).convert("RGB")
    small = vignette(big.resize((SIZE, SIZE), Image.Resampling.LANCZOS), strength)
    small = small.filter(ImageFilter.UnsharpMask(radius=0.6, percent=40, threshold=0))
    return webp(caption(small, overlay))


def main():
    base, raw, out, slugs = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
    os.makedirs(raw, exist_ok=True)
    os.makedirs(out, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", args=["--mute-audio", "--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
        for slug in slugs:
            t0 = time.time()
            page = b.new_page(viewport={"width": 1100, "height": 1100})
            page.on("response", lambda r: r.status >= 400 and print("  http", r.status, r.url))
            page.on("console", lambda m: m.type in ("error", "warning") and print("  console:", m.text[:300]))
            page.goto(f"{base}/index.html?pic={slug}")
            page.wait_for_function("() => window.__bake", timeout=120_000)
            r = page.evaluate("() => window.__bake")
            page.close()
            if r.get("error"):
                sys.exit(f"{slug}: {r['error']}")
            png = base64.b64decode(r["png"].split(",", 1)[1])
            open(os.path.join(raw, f"{slug}.png"), "wb").write(png)
            ov = base64.b64decode(r["overlay"].split(",", 1)[1]) if r.get("overlay") else None
            data, q = finish(png, r["vignette"], ov)
            caption(vignette(Image.open(io.BytesIO(png)).convert("RGB").resize((512, 512)), r["vignette"]), ov).save(os.path.join(raw, f"{slug}-512.png"))
            open(os.path.join(out, f"{slug}.webp"), "wb").write(data)
            print(f"{slug}: {len(data)} bytes (q{q}), {time.time() - t0:.1f} s")
        b.close()


if __name__ == "__main__":
    main()
