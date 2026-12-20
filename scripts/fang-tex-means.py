#!/usr/bin/env python3
"""Bakes TEX_MEAN in arcade-frontend/src/art/fangMaterials.ts (art brief 15 fix 1): each Fang texture's mean colour,
the 1x1 stand-in TexCache shows until the file arrives (never black). The mean of the sRGB bytes, as the brief's
table (oak bark #433c35, pine bark #4b4036, planks #5c5248); cut-out cards (PNG with alpha) average their opaque
texels only. macOS: `sips` converts to BMP, read here without any image library.

Usage: python3 scripts/fang-tex-means.py            prints the table
       python3 scripts/fang-tex-means.py --check    exits 1 if the table in fangMaterials.ts is stale"""
import os
import re
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX = os.path.join(ROOT, "arcade-frontend", "public", "art-textures", "fang")
TS = os.path.join(ROOT, "arcade-frontend", "src", "art", "fangMaterials.ts")


def bmp_pixels(path):
    data = open(path, "rb").read()
    off, = struct.unpack_from("<I", data, 10)
    w, h, _planes, bpp = struct.unpack_from("<iiHH", data, 18)
    h = abs(h)
    step = bpp // 8
    stride = (w * step + 3) & ~3
    for y in range(0, h, 2):  # every other row and column: the mean of 0.25 M texels is plenty
        row = off + y * stride
        for x in range(0, w, 2):
            p = row + x * step
            b, g, r = data[p], data[p + 1], data[p + 2]
            a = data[p + 3] if step == 4 else 255
            yield r, g, b, a


def mean_of(name):
    with tempfile.TemporaryDirectory() as d:
        out = os.path.join(d, "t.bmp")
        subprocess.run(["sips", "-s", "format", "bmp", os.path.join(TEX, name), "--out", out], check=True,
                       capture_output=True)
        s = [0.0, 0.0, 0.0]
        n = 0
        for r, g, b, a in bmp_pixels(out):
            if a < 128:
                continue
            s[0] += r
            s[1] += g
            s[2] += b
            n += 1
    return "#" + "".join(f"{round(v / max(1, n)):02x}" for v in s)


def table():
    names = sorted(n for n in os.listdir(TEX) if n.endswith((".jpg", ".png")) and "_nor" not in n)
    return {n: mean_of(n) for n in names}


def ts_table():
    src = open(TS).read()
    block = re.search(r"export const TEX_MEAN: Record<string, string> = \{(.*?)\}", src, re.S).group(1)
    return dict(re.findall(r"'([^']+)': '(#[0-9a-f]{6})'", block))


if __name__ == "__main__":
    t = table()
    if "--check" in sys.argv:
        sys.exit(0 if ts_table() == t else 1)
    print("export const TEX_MEAN: Record<string, string> = {")
    for k, v in t.items():
        print(f"  '{k}': '{v}',")
    print("}")
