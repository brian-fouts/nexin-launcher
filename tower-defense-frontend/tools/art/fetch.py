"""Download the realistic (photo-scanned, CC0) textures + sky light into public/textures.

Sources: Poly Haven (https://polyhaven.com, CC0) and ambientCG (https://ambientcg.com, CC0).
Run: python3 tools/art/fetch.py   (needs Pillow; rewrites public/textures and its CREDITS.txt)
"""
import io
import json
import pathlib
import sys
import urllib.request
import zipfile

from PIL import Image

OUT = pathlib.Path(__file__).resolve().parents[2] / "public" / "textures"
UA = {"User-Agent": "nexin-td-art"}

# name in the game -> (source, asset id, size)
TEXTURES = {
    "grass": ("ambientcg", "Grass004", 1024),
    "road": ("polyhaven", "brown_mud_dry", 1024),
    "bank": ("polyhaven", "coast_sand_01", 1024),
    "forest": ("polyhaven", "forest_leaves_02", 1024),
    "rock": ("polyhaven", "mossy_rock", 1024),  # the monster cave's hillside and boulders
}
HDRI = "kloofendal_48d_partly_cloudy_puresky"


def get(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()


def save(img: Image.Image, path: pathlib.Path, size: int, quality=88):
    img.convert("RGB").resize((size, size), Image.LANCZOS).save(path, "JPEG", quality=quality, optimize=True)


def polyhaven(asset: str):
    files = json.loads(get(f"https://api.polyhaven.com/files/{asset}"))
    pick = lambda k: Image.open(io.BytesIO(get(files[k]["1k"]["jpg"]["url"])))
    return pick("Diffuse"), pick("nor_gl")


def ambientcg(asset: str):
    z = zipfile.ZipFile(io.BytesIO(get(f"https://ambientcg.com/get?file={asset}_1K-JPG.zip")))
    find = lambda suffix: Image.open(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(suffix)))))
    return find("_Color.jpg"), find("_NormalGL.jpg")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    credits = ["Photo-scanned textures and sky light, all CC0 (public domain): no credit required, credited anyway.", ""]
    for name, (src, asset, size) in TEXTURES.items():
        color, normal = (polyhaven if src == "polyhaven" else ambientcg)(asset)
        save(color, OUT / f"{name}_color.jpg", size)
        save(normal, OUT / f"{name}_normal.jpg", size, quality=92)
        url = f"https://polyhaven.com/a/{asset}" if src == "polyhaven" else f"https://ambientcg.com/view?id={asset}"
        credits.append(f"{name}: {asset} ({'Poly Haven' if src == 'polyhaven' else 'ambientCG'}, CC0) {url}")
        print("ok", name, asset)
    files = json.loads(get(f"https://api.polyhaven.com/files/{HDRI}"))
    (OUT / "sky.hdr").write_bytes(get(files["hdri"]["1k"]["hdr"]["url"]))
    credits.append(f"sky light: {HDRI} (Poly Haven, CC0) https://polyhaven.com/a/{HDRI}")
    (OUT / "CREDITS.txt").write_text("\n".join(credits) + "\n")
    print("ok sky")


if __name__ == "__main__":
    sys.exit(main())
